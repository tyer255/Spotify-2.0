export interface PodcastChapter {
  index: number;
  title: string;
  startTimeSec: number;
  endTimeSec?: number;
  formattedTime: string;
}

/**
 * Formats seconds into MM:SS or HH:MM:SS
 */
export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses genuine chapter timestamps (MM:SS or HH:MM:SS) from an episode description.
 * Never fabricates chapters: returns an empty array if fewer than 2 valid timestamps exist.
 */
export function parseChaptersFromDescription(
  description: string | undefined | null,
  durationSec?: number
): PodcastChapter[] {
  if (!description || typeof description !== 'string') return [];

  // Normalize HTML line breaks and strip tags if HTML description is passed
  const normalized = description
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const lines = normalized.split(/\r?\n/);
  const rawChapters: { startTimeSec: number; title: string; formattedTime: string }[] = [];
  const seenTimes = new Set<number>();

  // Match patterns like:
  // (00:00) Intro, [01:23:45] - Topic, 04:15 Topic Name, Topic Name - 12:30
  const leadingTimeRegex = /^\s*(?:[-•*#]|\d+[.)])?\s*[[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*(?:[-–—:|•]\s*|\s+)(.+)$/;
  const trailingTimeRegex = /^\s*(?:[-•*#]\s*)?(.+?)\s*(?:[-–—:|•]|\()\s*(\d{1,2}:\d{2}(?::\d{2})?)\)?\s*$/;

  const parseTimeStr = (timeStr: string): number | null => {
    const parts = timeStr.split(':').map((p) => parseInt(p, 10));
    if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
    if (parts.length === 2) {
      const [m, s] = parts;
      if (s >= 60) return null;
      return m * 60 + s;
    }
    if (parts.length === 3) {
      const [h, m, s] = parts;
      if (m >= 60 || s >= 60) return null;
      return h * 3600 + m * 60 + s;
    }
    return null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 220) continue;

    let timeStr: string | null = null;
    let rawTitle: string | null = null;

    const leadingMatch = line.match(leadingTimeRegex);
    if (leadingMatch) {
      timeStr = leadingMatch[1];
      rawTitle = leadingMatch[2];
    } else {
      const trailingMatch = line.match(trailingTimeRegex);
      if (trailingMatch) {
        rawTitle = trailingMatch[1];
        timeStr = trailingMatch[2];
      }
    }

    if (!timeStr || !rawTitle) continue;

    const sec = parseTimeStr(timeStr);
    if (sec === null || sec < 0) continue;

    // Validate against episode duration when available
    if (durationSec && durationSec > 0 && sec >= durationSec) continue;

    // Clean title
    const cleanTitle = rawTitle
      .replace(/^[-–—:|•\s]+/, '')
      .replace(/[-–—:|•\s]+$/, '')
      .trim();

    if (!cleanTitle || cleanTitle.length < 2) continue;
    // Ignore URLs masquerading as chapters
    if (/^https?:\/\//i.test(cleanTitle)) continue;

    if (seenTimes.has(sec)) continue;
    seenTimes.add(sec);

    rawChapters.push({
      startTimeSec: sec,
      title: cleanTitle,
      formattedTime: formatTimestamp(sec),
    });
  }

  // Require at least 2 valid timestamps to form a real chapter list
  if (rawChapters.length < 2) return [];

  rawChapters.sort((a, b) => a.startTimeSec - b.startTimeSec);

  return rawChapters.map((ch, idx) => {
    const next = rawChapters[idx + 1];
    const endTimeSec = next
      ? next.startTimeSec
      : durationSec && durationSec > ch.startTimeSec
      ? durationSec
      : undefined;
    return {
      index: idx,
      title: ch.title,
      startTimeSec: ch.startTimeSec,
      endTimeSec,
      formattedTime: ch.formattedTime,
    };
  });
}
