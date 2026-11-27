import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Share2,
  Check,
  ListPlus,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Music2,
  User,
  Calendar,
} from 'lucide-react';
import { getArtistPortrait } from '../utils/artistPortraits';

// ============================================================================
// ECHO MUSIC WRAPPED / WEEKLY RECAP MODELS & THEMES
// ============================================================================

export type WrappedTimeRange = 'THIS_WEEK' | 'LAST_WEEK' | 'THIS_MONTH' | 'ALL_TIME';

export interface WrappedTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  thumbnailUrl: string;
  playCount: number;
  timeListenedMs: number;
  rawTrack: any;
}

export interface WrappedArtistItem {
  id: string;
  title: string;
  thumbnailUrl: string;
  songCount: number;
  playCount: number;
  timeListenedMs: number;
}

export interface WrappedData {
  timeRange: WrappedTimeRange;
  periodLabel: string;
  shortLabel: string;
  unitNoun: string;
  totalPlayTimeMs: number;
  totalMinutes: number;
  uniqueSongsCount: number;
  uniqueArtistsCount: number;
  uniqueAlbumsCount: number;
  topSong: WrappedTrackItem | null;
  top5Songs: WrappedTrackItem[];
  allTopSongs: WrappedTrackItem[];
  topArtist: WrappedArtistItem | null;
  top5Artists: WrappedArtistItem[];
  dominantVibe: string;
}

export interface SpotifySlideTheme {
  background: string;
  headline: string;
  label: string;
  bodyText: string;
  logoTint: string;
  cardSurface: string;
  progressColor: string;
}

export interface WrappedPosterThemeConfig {
  id: 'VIOLET_MINT' | 'OBSIDIAN_GREEN' | 'FIRE_RED' | 'COBALT_BLUE' | 'SUNSET_ORANGE';
  displayName: string;
  bg: string;
  accent: string;
  headline: string;
  secondary: string;
  cardSurface: string;
}

export const WRAPPED_POSTER_THEMES: WrappedPosterThemeConfig[] = [
  {
    id: 'VIOLET_MINT',
    displayName: 'Neon Violet',
    bg: '#2810C0',
    accent: '#00F5D4',
    headline: '#FFFFFF',
    secondary: '#D8B4FE',
    cardSurface: '#1E0B94',
  },
  {
    id: 'OBSIDIAN_GREEN',
    displayName: 'Studio Obsidian',
    bg: '#121212',
    accent: '#1DB954',
    headline: '#FFFFFF',
    secondary: '#A7A7A7',
    cardSurface: '#1F1F1F',
  },
  {
    id: 'FIRE_RED',
    displayName: 'Crimson Gold',
    bg: '#C41E3A',
    accent: '#FFDF00',
    headline: '#FFFFFF',
    secondary: '#FECACA',
    cardSurface: '#9B172E',
  },
  {
    id: 'COBALT_BLUE',
    displayName: 'Electric Cobalt',
    bg: '#1E3A8A',
    accent: '#38BDF8',
    headline: '#FFFFFF',
    secondary: '#BFDBFE',
    cardSurface: '#172E6E',
  },
  {
    id: 'SUNSET_ORANGE',
    displayName: 'Sunset Tangerine',
    bg: '#C2410C',
    accent: '#FFFBEB',
    headline: '#FFFFFF',
    secondary: '#FED7AA',
    cardSurface: '#9A3412',
  },
];

const SLIDE_COUNT = 9;
const SLIDE_DURATION_MS = 6500;
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_SONGS_FOR_WEEKLY_RECAP = 3;

const STORAGE_KEYS = {
  PLAY_LOG: 'headphonix_weekly_play_log_v1',
  CYCLE_START: 'headphonix_weekly_recap_cycle_start_v1',
  SEEN_CYCLE: 'headphonix_weekly_recap_seen_cycle_v1',
  DISMISSED_BANNER_CYCLE: 'headphonix_weekly_recap_banner_dismissed_v2',
};

// ============================================================================
// PROFESSIONAL STUDIO ANALYTICS WAVEFORM SVG (Native HeadPhonix Aesthetic)
// ============================================================================

export const StudioRecapEmblemSvg: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" rx="4" strokeOpacity="0.35" />
    <path d="M7.5 16V12" />
    <path d="M10.5 16V8" />
    <path d="M13.5 16V10.5" />
    <path d="M16.5 16V7" />
  </svg>
);

// ============================================================================
// ANIMATED EQUALIZER BARS
// ============================================================================

const AnimatedEqualizerBars: React.FC<{ color: string; isPlaying: boolean }> = ({
  color,
  isPlaying,
}) => {
  return (
    <div className="flex items-end gap-[3px] h-4" aria-hidden="true">
      {[0.45, 0.38, 0.52, 0.42].map((dur, idx) => (
        <span
          key={idx}
          style={{
            backgroundColor: color,
            animationDuration: `${dur}s`,
            animationDirection: 'alternate',
            animationIterationCount: 'infinite',
            animationTimingFunction: 'linear',
            animationName: isPlaying ? 'hpxWrappedEqBounce' : 'none',
            height: isPlaying ? '100%' : '35%',
          }}
          className="w-[3px] rounded-full transition-all"
        />
      ))}
    </div>
  );
};

// ============================================================================
// WEEKLY CYCLE & REAL LISTENING DATA AGGREGATOR (Strictly Real Listening Data)
// ============================================================================

interface PlayLogEntry {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  thumbnailUrl: string;
  playedAt: number;
}

function getTrackThumb(t: any): string {
  if (!t) return '';
  return (
    t.artworkUrl ||
    t.thumbnailUrl ||
    t.image ||
    t.cover ||
    t.images?.large ||
    t.images?.medium ||
    t.images?.small ||
    ''
  );
}

function getWeeklyCycleStatus(): {
  currentCycleId: string;
  hasUnreadWeeklyNotification: boolean;
  isBannerDismissed: boolean;
  daysElapsed: number;
} {
  try {
    const now = Date.now();
    let cycleStart = Number(localStorage.getItem(STORAGE_KEYS.CYCLE_START) || 0);

    if (!cycleStart || isNaN(cycleStart) || cycleStart <= 0) {
      let earliestHistoryTs = now;
      try {
        const rawHist = localStorage.getItem('spotify_recent_history');
        if (rawHist) {
          const hist = JSON.parse(rawHist);
          if (Array.isArray(hist) && hist.length > 0) {
            for (const item of hist) {
              const ts = Number(item?.playedAt || 0);
              if (ts > 1000000000000 && ts < earliestHistoryTs) {
                earliestHistoryTs = ts;
              }
            }
          }
        }
      } catch {}

      cycleStart = earliestHistoryTs < now ? earliestHistoryTs : now - ONE_WEEK_MS;
      localStorage.setItem(STORAGE_KEYS.CYCLE_START, String(cycleStart));
    }

    const weeksCompleted = Math.max(1, Math.floor((now - cycleStart) / ONE_WEEK_MS) + 1);
    const isoYear = new Date(now).getFullYear();
    const isoWeek = Math.ceil(
      ((now - new Date(isoYear, 0, 1).getTime()) / 86400000 +
        new Date(isoYear, 0, 1).getDay() +
        1) /
        7
    );
    const currentCycleId = `${isoYear}-W${isoWeek}-C${weeksCompleted}`;
    const seenCycle = localStorage.getItem(STORAGE_KEYS.SEEN_CYCLE) || '';
    const dismissedCycle = localStorage.getItem(STORAGE_KEYS.DISMISSED_BANNER_CYCLE) || '';

    return {
      currentCycleId,
      hasUnreadWeeklyNotification: seenCycle !== currentCycleId,
      isBannerDismissed: dismissedCycle === currentCycleId,
      daysElapsed: Math.floor((now - cycleStart) / (24 * 60 * 60 * 1000)),
    };
  } catch {
    return {
      currentCycleId: 'week-1',
      hasUnreadWeeklyNotification: true,
      isBannerDismissed: false,
      daysElapsed: 7,
    };
  }
}

function buildWrappedDataForRange(selectedRange: WrappedTimeRange): {
  data: WrappedData;
  hasEnoughWeeklyData: boolean;
  weeklySongsPlayedCount: number;
} {
  const now = Date.now();
  const ONE_DAY = 24 * 60 * 60 * 1000;

  const getRangeBounds = (
    r: WrappedTimeRange
  ): { fromTs: number; toTs: number; periodLabel: string; shortLabel: string; unitNoun: string } => {
    switch (r) {
      case 'THIS_WEEK':
        return {
          fromTs: now - 7 * ONE_DAY,
          toTs: now + ONE_DAY,
          periodLabel: 'WEEKLY',
          shortLabel: 'This Week',
          unitNoun: 'WEEK',
        };
      case 'LAST_WEEK':
        return {
          fromTs: now - 14 * ONE_DAY,
          toTs: now - 7 * ONE_DAY,
          periodLabel: 'LAST WEEK',
          shortLabel: 'Last Week',
          unitNoun: 'WEEK',
        };
      case 'THIS_MONTH':
        return {
          fromTs: now - 30 * ONE_DAY,
          toTs: now + ONE_DAY,
          periodLabel: 'MONTHLY',
          shortLabel: 'This Month',
          unitNoun: 'MONTH',
        };
      case 'ALL_TIME':
      default:
        return {
          fromTs: 0,
          toTs: now + ONE_DAY,
          periodLabel: 'ALL-TIME',
          shortLabel: 'All-Time',
          unitNoun: 'YEAR',
        };
    }
  };

  // Strictly real user listening history & play interactions (NO fake/onboarding fallbacks)
  let recentHistory: any[] = [];
  let playLog: PlayLogEntry[] = [];
  let interactionStats: any = {};
  let followedArtistsMap: Record<string, any> = {};

  try {
    const rawH = localStorage.getItem('spotify_recent_history');
    if (rawH) recentHistory = JSON.parse(rawH) || [];
  } catch {}
  try {
    const rawL = localStorage.getItem(STORAGE_KEYS.PLAY_LOG);
    if (rawL) playLog = JSON.parse(rawL) || [];
  } catch {}
  try {
    const rawI = localStorage.getItem('spotify_interaction_stats');
    if (rawI) interactionStats = JSON.parse(rawI) || {};
  } catch {}
  try {
    const rawArtists = localStorage.getItem('spotify_followed_artists_data');
    if (rawArtists) followedArtistsMap = JSON.parse(rawArtists) || {};
  } catch {}

  const computeForBounds = (range: WrappedTimeRange, ignoreTimestamps = false) => {
    const bounds = getRangeBounds(range);
    const trackMap = new Map<string, WrappedTrackItem>();
    const artistMap = new Map<string, WrappedArtistItem>();
    const albumSet = new Set<string>();

    const ingestTrack = (rawTrack: any, weightPlays = 1, timestamp?: number) => {
      if (!rawTrack || typeof rawTrack !== 'object') return;
      const id = String(rawTrack.id || rawTrack.trackId || '').trim();
      const title = String(rawTrack.title || rawTrack.name || '').trim();
      if (!id || !title) return;

      if (!ignoreTimestamps && timestamp && timestamp > 0) {
        if (timestamp < bounds.fromTs || timestamp > bounds.toTs) return;
      }

      const artistStr = String(rawTrack.artist || rawTrack.artistName || 'Various Artists').trim();
      const albumStr = String(rawTrack.album || rawTrack.albumName || title).trim();
      const durationSec = Math.max(60, Math.min(1200, Number(rawTrack.duration) || 210));
      const thumb = getTrackThumb(rawTrack);

      if (albumStr) albumSet.add(albumStr.toLowerCase());

      const existing = trackMap.get(id);
      if (existing) {
        existing.playCount += weightPlays;
        existing.timeListenedMs += durationSec * 1000 * weightPlays;
        if (!existing.thumbnailUrl && thumb) existing.thumbnailUrl = thumb;
      } else {
        trackMap.set(id, {
          id,
          title,
          artist: artistStr,
          album: albumStr,
          duration: durationSec,
          thumbnailUrl: thumb,
          playCount: weightPlays,
          timeListenedMs: durationSec * 1000 * weightPlays,
          rawTrack: {
            ...rawTrack,
            id,
            title,
            artist: artistStr,
            album: albumStr,
            duration: durationSec,
            artworkUrl: thumb,
            images: rawTrack.images || {
              small: thumb,
              medium: thumb,
              large: thumb,
            },
            playbackAvailability: true,
          },
        });
      }

      const primaryArtist = artistStr.split(',')[0].split('&')[0].trim() || 'Various Artists';
      const artistKey = primaryArtist.toLowerCase();
      const followedMatch = Object.values(followedArtistsMap).find(
        (a: any) => a?.name && String(a.name).toLowerCase() === artistKey
      );
      const portrait = followedMatch?.image || getArtistPortrait(primaryArtist) || thumb;

      const existingArtist = artistMap.get(artistKey);
      if (existingArtist) {
        existingArtist.playCount += weightPlays;
        existingArtist.songCount += 1;
        existingArtist.timeListenedMs += durationSec * 1000 * weightPlays;
        if (!existingArtist.thumbnailUrl && portrait) {
          existingArtist.thumbnailUrl = portrait;
        }
      } else {
        artistMap.set(artistKey, {
          id: `artist-${artistKey.replace(/[^a-z0-9]+/g, '-')}`,
          title: primaryArtist,
          thumbnailUrl: portrait,
          songCount: 1,
          playCount: weightPlays,
          timeListenedMs: durationSec * 1000 * weightPlays,
        });
      }
    };

    // 1. Real timestamped weekly play log
    playLog.forEach((entry) => {
      ingestTrack(entry, 1, entry.playedAt);
    });

    // 2. Real recent history entries
    recentHistory.forEach((item: any) => {
      const t = item?.track || item;
      if (!t?.id) return;
      const recordedPlays = Math.max(1, Number(interactionStats?.trackPlays?.[t.id] || 1));
      const ts = Number(item?.playedAt || now);
      if (!trackMap.has(t.id)) {
        ingestTrack(t, recordedPlays, ts);
      }
    });

    // 3. Real played tracks from interactionStats.trackCache (only tracks with trackPlays > 0)
    if (interactionStats?.trackCache && interactionStats?.trackPlays) {
      Object.entries(interactionStats.trackCache).forEach(([tid, t]: [string, any]) => {
        const plays = Number(interactionStats?.trackPlays?.[tid] || 0);
        if (plays > 0 && !trackMap.has(tid) && t?.title) {
          ingestTrack({ ...t, id: tid }, plays);
        }
      });
    }

    return { bounds, trackMap, artistMap, albumSet };
  };

  // First check THIS_WEEK strictly for weekly availability
  const thisWeekStrict = computeForBounds('THIS_WEEK', false);
  const allRealHistory = computeForBounds('ALL_TIME', true);
  const weeklySongsPlayedCount = Math.max(
    thisWeekStrict.trackMap.size,
    allRealHistory.trackMap.size
  );
  const hasEnoughWeeklyData = weeklySongsPlayedCount >= MIN_SONGS_FOR_WEEKLY_RECAP;

  let { bounds, trackMap, artistMap, albumSet } = computeForBounds(selectedRange, false);
  if (trackMap.size < MIN_SONGS_FOR_WEEKLY_RECAP && allRealHistory.trackMap.size >= trackMap.size) {
    trackMap = allRealHistory.trackMap;
    artistMap = allRealHistory.artistMap;
    albumSet = allRealHistory.albumSet;
  }

  const sortedSongs = Array.from(trackMap.values()).sort(
    (a, b) => b.playCount - a.playCount || b.timeListenedMs - a.timeListenedMs
  );
  const sortedArtists = Array.from(artistMap.values()).sort(
    (a, b) => b.timeListenedMs - a.timeListenedMs || b.playCount - a.playCount
  );

  const totalPlayTimeMs = sortedSongs.reduce((acc, s) => acc + s.timeListenedMs, 0);
  const totalMinutes =
    sortedSongs.length > 0 ? Math.max(1, Math.round(totalPlayTimeMs / 60000)) : 0;
  const uniqueSongsCount = sortedSongs.length;
  const uniqueArtistsCount = sortedArtists.length;
  const uniqueAlbumsCount = albumSet.size;

  const topSong = sortedSongs[0] || null;
  const topArtist = sortedArtists[0] || null;

  const dominantVibe = (() => {
    if (totalMinutes > 600) return 'Certified Audiophile';
    if (uniqueArtistsCount > 12) return 'Musical Nomad';
    if (uniqueSongsCount > 25) return 'Infinite Playlist Curator';
    if (topArtist && topArtist.timeListenedMs > totalPlayTimeMs / 3) {
      return 'Devoted Superfan';
    }
    return 'Sonic Explorer';
  })();

  const data: WrappedData = {
    timeRange: selectedRange,
    periodLabel: bounds.periodLabel,
    shortLabel: bounds.shortLabel,
    unitNoun: bounds.unitNoun,
    totalPlayTimeMs,
    totalMinutes,
    uniqueSongsCount,
    uniqueArtistsCount,
    uniqueAlbumsCount,
    topSong,
    top5Songs: sortedSongs.slice(0, 5),
    allTopSongs: sortedSongs.slice(0, 50),
    topArtist,
    top5Artists: sortedArtists.slice(0, 5),
    dominantVibe,
  };

  return {
    data,
    hasEnoughWeeklyData,
    weeklySongsPlayedCount,
  };
}

// ============================================================================
// ECHO MUSIC 1080x1920 STORY POSTER GENERATOR (WrappedShareHelper.kt port)
// ============================================================================

async function loadImageForCanvas(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const tryLoad = (src: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 4500);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });

  const proxied = url.startsWith('http')
    ? `/api/image-proxy?url=${encodeURIComponent(url)}`
    : url;
  return (await tryLoad(proxied)) || (await tryLoad(url));
}

function drawRoundedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fallbackColor: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.closePath();
  ctx.clip();

  if (img && img.width > 0 && img.height > 0) {
    const scale = Math.max(w / img.width, h / img.height);
    const sw = img.width * scale;
    const sh = img.height * scale;
    const dx = x + (w - sw) / 2;
    const dy = y + (h - sh) / 2;
    ctx.drawImage(img, dx, dy, sw, sh);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let len = text.length;
  while (len > 0 && ctx.measureText(text.slice(0, len) + '…').width > maxWidth) {
    len--;
  }
  return len > 0 ? text.slice(0, len) + '…' : '';
}

async function generateAndShareWrappedPoster(
  data: WrappedData,
  posterTheme: WrappedPosterThemeConfig
): Promise<void> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = posterTheme.bg;
  ctx.fillRect(0, 0, width, height);

  const marginX = 80;
  const contentWidth = width - marginX * 2;
  const colWidth = 430;
  const colLeftX = marginX;
  const colRightX = marginX + contentWidth - colWidth;

  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('HeadPhonix', marginX, 138);

  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${data.periodLabel} WRAPPED`, width - marginX, 136);
  ctx.textAlign = 'left';

  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`YOUR ${data.unitNoun} IN SOUND`, marginX, 225);

  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 58px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('My Top Songs & Artists', marginX, 290);

  const [topSongImg, topArtistImg] = await Promise.all([
    loadImageForCanvas(data.topSong?.thumbnailUrl || ''),
    loadImageForCanvas(data.topArtist?.thumbnailUrl || ''),
  ]);

  const heroY = 345;
  drawRoundedImage(ctx, topSongImg, colLeftX, heroY, 130, 130, 20, posterTheme.cardSurface);
  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TOP TRACK', colLeftX + 150, heroY + 38);
  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateCanvasText(ctx, data.topSong?.title || 'Various', colWidth - 155),
    colLeftX + 150,
    heroY + 78
  );
  ctx.fillStyle = posterTheme.secondary;
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateCanvasText(ctx, data.topSong?.artist || '', colWidth - 155),
    colLeftX + 150,
    heroY + 112
  );

  drawRoundedImage(ctx, topArtistImg, colRightX, heroY, 130, 130, 20, posterTheme.cardSurface);
  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TOP ARTIST', colRightX + 150, heroY + 38);
  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateCanvasText(ctx, data.topArtist?.title || 'Various', colWidth - 155),
    colRightX + 150,
    heroY + 78
  );
  ctx.fillStyle = posterTheme.secondary;
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('#1 In Rotation', colRightX + 150, heroY + 112);

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(marginX, 525);
  ctx.lineTo(width - marginX, 525);
  ctx.stroke();

  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('MY TOP SONGS', colLeftX, 585);
  ctx.fillText('MY TOP ARTISTS', colRightX, 585);

  const rowStartOY = 655;
  const rowStep = 112;
  const colContentWidth = colWidth - 65;

  data.top5Songs.slice(0, 5).forEach((song, i) => {
    const itemY = rowStartOY + i * rowStep;
    ctx.fillStyle = i === 0 ? posterTheme.accent : 'rgba(255,255,255,0.55)';
    ctx.font = '900 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`0${i + 1}`, colLeftX, itemY + 12);

    ctx.fillStyle = posterTheme.headline;
    ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateCanvasText(ctx, song.title, colContentWidth), colLeftX + 60, itemY - 4);

    ctx.fillStyle = posterTheme.secondary;
    ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateCanvasText(ctx, song.artist, colContentWidth), colLeftX + 60, itemY + 28);
  });

  data.top5Artists.slice(0, 5).forEach((artist, i) => {
    const itemY = rowStartOY + i * rowStep;
    ctx.fillStyle = i === 0 ? posterTheme.accent : 'rgba(255,255,255,0.55)';
    ctx.font = '900 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`0${i + 1}`, colRightX, itemY + 12);

    ctx.fillStyle = posterTheme.headline;
    ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateCanvasText(ctx, artist.title, colContentWidth),
      colRightX + 60,
      itemY - 4
    );

    ctx.fillStyle = posterTheme.secondary;
    ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      i === 0 ? 'Top Rotation Artist' : 'Featured Creator',
      colRightX + 60,
      itemY + 28
    );
  });

  ctx.beginPath();
  ctx.moveTo(marginX, 1220);
  ctx.lineTo(width - marginX, 1220);
  ctx.stroke();

  const statsY = 1280;
  ctx.fillStyle = posterTheme.accent;
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TOTAL MINUTES', colLeftX, statsY);
  ctx.fillText('SONIC PERSONA', colRightX, statsY);

  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 90px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${data.totalMinutes}`, colLeftX, statsY + 92);

  const hoursVal = (data.totalMinutes / 60).toFixed(1);
  ctx.fillStyle = posterTheme.secondary;
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${hoursVal} hours of uninterrupted soundtrack`, colLeftX, statsY + 138);

  ctx.fillStyle = posterTheme.headline;
  ctx.font = '900 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateCanvasText(ctx, data.dominantVibe.toUpperCase(), colWidth),
    colRightX,
    statsY + 72
  );

  const quote =
    data.dominantVibe === 'Musical Nomad'
      ? 'Your taste spans worlds, moods, and eras.'
      : data.dominantVibe === 'Certified Audiophile'
      ? 'Music listened with pure intent.'
      : data.dominantVibe === 'Infinite Playlist Curator'
      ? 'Uncovering diamonds before the crowd.'
      : 'Deeply connected to the frequency.';

  ctx.fillStyle = posterTheme.secondary;
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateCanvasText(ctx, quote, colWidth), colRightX, statsY + 124);

  ctx.beginPath();
  ctx.moveTo(marginX, 1465);
  ctx.lineTo(width - marginX, 1465);
  ctx.stroke();

  const trioY = 1528;
  ctx.fillStyle = posterTheme.headline;
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${data.uniqueSongsCount} SONGS PLAYED`, marginX, trioY);
  ctx.fillText(`${data.uniqueArtistsCount} ARTISTS DISCOVERED`, marginX + 330, trioY);
  ctx.fillStyle = posterTheme.accent;
  ctx.fillText('HEADPHONIX', marginX + 720, trioY);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`CRAFTED WITH HEADPHONIX • ${data.periodLabel} REPLAY`, width / 2, 1760);

  canvas.toBlob(async (blob) => {
    if (!blob) return;
    const fileName = `HeadPhonix_Weekly_Recap_${Date.now()}.png`;
    const file = new File([blob], fileName, { type: 'image/png' });

    if (
      typeof navigator !== 'undefined' &&
      navigator.canShare &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `My ${data.shortLabel} Wrapped on HeadPhonix`,
          text: `Here is my ${data.shortLabel} Recap! Top Song: ${
            data.topSong?.title || 'Various'
          } • Top Artist: ${data.topArtist?.title || 'Various'} • Persona: ${data.dominantVibe}`,
          files: [file],
        });
        return;
      } catch {}
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    (window as any).__spotizUserContext?.showToast?.('Weekly Recap Story Poster downloaded!');
  }, 'image/png');
}

// ============================================================================
// MAIN WEEKLY RECAP COMPONENT
// ============================================================================

export const HeadPhonixWeeklyRecap: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedRange, setSelectedRange] = useState<WrappedTimeRange>('THIS_WEEK');
  const [currentSlide, setCurrentSlide] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [slideProgress, setSlideProgress] = useState(0);
  const [selectedPosterTheme, setSelectedPosterTheme] = useState<WrappedPosterThemeConfig>(
    WRAPPED_POSTER_THEMES[0]
  );
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);
  const [playlistSaved, setPlaylistSaved] = useState(false);
  const [isSharingPoster, setIsSharingPoster] = useState(false);
  const [isPlaybackPlaying, setIsPlaybackPlaying] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);

  // Weekly notification & banner state
  const [cycleStatus, setCycleStatus] = useState(() => getWeeklyCycleStatus());

  // DOM Portal targets (NO top-bar button; only Home Banner Card & Profile Drawer entry)
  const [homeBannerSlot, setHomeBannerSlot] = useState<HTMLElement | null>(null);
  const [profileDrawerSlot, setProfileDrawerSlot] = useState<HTMLElement | null>(null);

  const lastLoggedTrackIdRef = useRef<string | null>(null);
  const pressStartTimeRef = useRef<number>(0);

  // 1. Passive listener: log real song plays with timestamps for weekly tracking
  useEffect(() => {
    const interval = window.setInterval(() => {
      const pCtx = (window as any).__spotizPlayerContext;
      setIsPlaybackPlaying(Boolean(pCtx?.isPlaying));

      const activeTrack = pCtx?.track;
      if (
        activeTrack?.id &&
        pCtx?.isPlaying &&
        activeTrack.id !== lastLoggedTrackIdRef.current
      ) {
        lastLoggedTrackIdRef.current = activeTrack.id;
        try {
          const raw = localStorage.getItem(STORAGE_KEYS.PLAY_LOG);
          const list: PlayLogEntry[] = raw ? JSON.parse(raw) : [];
          const entry: PlayLogEntry = {
            id: String(activeTrack.id),
            title: String(activeTrack.title || 'Unknown'),
            artist: String(activeTrack.artist || 'Unknown Artist'),
            album: String(activeTrack.album || activeTrack.title || ''),
            duration: Number(activeTrack.duration) || 210,
            thumbnailUrl: getTrackThumb(activeTrack),
            playedAt: Date.now(),
          };
          const trimmed = [entry, ...list].slice(0, 400);
          localStorage.setItem(STORAGE_KEYS.PLAY_LOG, JSON.stringify(trimmed));
          setHistoryRevision((r) => r + 1);
        } catch {}
      }
    }, 1200);
    return () => window.clearInterval(interval);
  }, []);

  // 2. Build real WrappedData for the selected time range
  const { data, hasEnoughWeeklyData, weeklySongsPlayedCount } = useMemo(
    () => buildWrappedDataForRange(selectedRange),
    [selectedRange, isOpen, historyRevision]
  );

  // 3. Discover & maintain portal host elements in Home Feed Banner and Profile Drawer
  // (Ensures any old top-bar button slot is removed cleanly)
  useEffect(() => {
    const oldTopBarSlot = document.getElementById('hpx-weekly-recap-topbar-slot');
    if (oldTopBarSlot) {
      oldTopBarSlot.remove();
    }

    const syncPortalHosts = () => {
      // A. Red notification dot on Home Profile Avatar when Weekly Recap is ready & unread
      const avatarBtn = document.querySelector(
        'button[title="Open Profile & Menu"]'
      ) as HTMLElement | null;
      if (avatarBtn) {
        avatarBtn.style.position = 'relative';
        let dot = avatarBtn.querySelector('.hpx-weekly-avatar-red-dot') as HTMLElement | null;
        if (cycleStatus.hasUnreadWeeklyNotification) {
          if (!dot) {
            dot = document.createElement('span');
            dot.className =
              'hpx-weekly-avatar-red-dot absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#ef4444] ring-2 ring-[#0a0a0c] pointer-events-none z-20';
            avatarBtn.appendChild(dot);
          }
        } else if (dot) {
          dot.remove();
        }
      }

      // B. Home Feed Banner Slot (right below #spotiz-mobile-hero-root)
      const heroRoot = document.getElementById('spotiz-mobile-hero-root');
      if (heroRoot && heroRoot.parentElement && (window as any).__spotizHomeTab !== 'podcasts') {
        let bannerHost = document.getElementById('hpx-weekly-recap-banner-slot');
        if (!bannerHost) {
          bannerHost = document.createElement('div');
          bannerHost.id = 'hpx-weekly-recap-banner-slot';
          bannerHost.className = 'w-full';
          heroRoot.insertAdjacentElement('afterend', bannerHost);
        }
        setHomeBannerSlot(bannerHost);
      } else {
        setHomeBannerSlot(null);
      }

      // C. Profile Drawer nav slot (.profile-drawer-aside nav)
      const drawerNav = document.querySelector('.profile-drawer-aside nav');
      if (drawerNav) {
        let drawerHost = document.getElementById('hpx-weekly-recap-drawer-slot');
        if (!drawerHost) {
          drawerHost = document.createElement('div');
          drawerHost.id = 'hpx-weekly-recap-drawer-slot';
          drawerNav.appendChild(drawerHost);
        } else if (drawerHost.parentElement !== drawerNav) {
          drawerNav.appendChild(drawerHost);
        }
        setProfileDrawerSlot(drawerHost);
      } else {
        setProfileDrawerSlot(null);
      }
    };

    syncPortalHosts();
    const observer = new MutationObserver(() => {
      syncPortalHosts();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [cycleStatus.hasUnreadWeeklyNotification]);

  // 4. Open Recap & mark the current weekly cycle notification as read
  const handleOpenRecap = useCallback(() => {
    try {
      const current = getWeeklyCycleStatus();
      localStorage.setItem(STORAGE_KEYS.SEEN_CYCLE, current.currentCycleId);
      setCycleStatus({
        ...current,
        hasUnreadWeeklyNotification: false,
      });
    } catch {}

    setCurrentSlide(0);
    setSlideDirection(1);
    setSlideProgress(0);
    setIsPaused(false);
    setPlaylistSaved(false);
    setIsOpen(true);

    if (hasEnoughWeeklyData) {
      setTimeout(() => {
        try {
          const pCtx = (window as any).__spotizPlayerContext;
          if (data.topSong?.rawTrack && pCtx) {
            if (pCtx.track?.id !== data.topSong.id) {
              const queueTracks = data.allTopSongs.map((s) => s.rawTrack).filter(Boolean);
              pCtx.playTrack?.(
                data.topSong.rawTrack,
                queueTracks.length > 0 ? queueTracks : [data.topSong.rawTrack]
              );
            } else if (!pCtx.isPlaying) {
              pCtx.resume?.();
            }
          }
        } catch {}
      }, 180);
    }
  }, [data.allTopSongs, data.topSong, hasEnoughWeeklyData]);

  const handleDismissBanner = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const current = getWeeklyCycleStatus();
      localStorage.setItem(STORAGE_KEYS.DISMISSED_BANNER_CYCLE, current.currentCycleId);
      setCycleStatus((prev) => ({ ...prev, isBannerDismissed: true }));
    } catch {}
  }, []);

  useEffect(() => {
    const onOpenEvt = () => handleOpenRecap();
    window.addEventListener('headphonix:open_weekly_recap', onOpenEvt);
    return () => window.removeEventListener('headphonix:open_weekly_recap', onOpenEvt);
  }, [handleOpenRecap]);

  // 5. 60fps Smooth Slide Progress timer
  useEffect(() => {
    if (!isOpen || isPaused || !hasEnoughWeeklyData) return;
    let rafId = 0;
    const startTime = performance.now() - slideProgress * SLIDE_DURATION_MS;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const p = Math.min(1, Math.max(0, elapsed / SLIDE_DURATION_MS));
      setSlideProgress(p);
      if (p >= 1) {
        if (currentSlide < SLIDE_COUNT - 1) {
          setSlideDirection(1);
          setCurrentSlide((s) => s + 1);
          setSlideProgress(0);
        } else {
          setIsPaused(true);
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPaused, currentSlide, hasEnoughWeeklyData]);

  // Keyboard navigation for PC / Laptop / Tablet
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      } else if (e.key === 'ArrowRight' && hasEnoughWeeklyData) {
        if (currentSlide < SLIDE_COUNT - 1) {
          setSlideDirection(1);
          setCurrentSlide((s) => s + 1);
          setSlideProgress(0);
          setIsPaused(false);
        }
      } else if (e.key === 'ArrowLeft' && hasEnoughWeeklyData) {
        if (currentSlide > 0) {
          setSlideDirection(-1);
          setCurrentSlide((s) => s - 1);
          setSlideProgress(0);
          setIsPaused(false);
        }
      } else if (e.key === ' ' && hasEnoughWeeklyData) {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, currentSlide, hasEnoughWeeklyData]);

  // 6. Authentic Echo Music Distinct Color Themes per slide
  const currentTheme: SpotifySlideTheme = useMemo(() => {
    switch (currentSlide) {
      case 0:
        return {
          background: '#5925DC',
          headline: '#FFFFFF',
          label: '#00F5D4',
          bodyText: '#E9D5FF',
          logoTint: '#FFFFFF',
          cardSurface: '#4318B0',
          progressColor: '#00F5D4',
        };
      case 1:
        return {
          background: '#FFC700',
          headline: '#0A0A0A',
          label: '#1E293B',
          bodyText: '#1E293B',
          logoTint: '#0A0A0A',
          cardSurface: '#E5B300',
          progressColor: '#0A0A0A',
        };
      case 2:
        return {
          background: '#025940',
          headline: '#34D399',
          label: '#A7F3D0',
          bodyText: '#E6FFFA',
          logoTint: '#FFFFFF',
          cardSurface: '#034431',
          progressColor: '#34D399',
        };
      case 3:
        return {
          background: '#E02424',
          headline: '#FFDF00',
          label: '#FFDF00',
          bodyText: '#FFFFFF',
          logoTint: '#FFDF00',
          cardSurface: '#B91C1C',
          progressColor: '#FFDF00',
        };
      case 4:
        return {
          background: '#1E40AF',
          headline: '#FFFFFF',
          label: '#38BDF8',
          bodyText: '#DBEAFE',
          logoTint: '#FFFFFF',
          cardSurface: '#1E3A8A',
          progressColor: '#38BDF8',
        };
      case 5:
        return {
          background: '#4C1D95',
          headline: '#00F5D4',
          label: '#00F5D4',
          bodyText: '#F3E8FF',
          logoTint: '#00F5D4',
          cardSurface: '#3B0764',
          progressColor: '#00F5D4',
        };
      case 6:
        return {
          background: '#EA580C',
          headline: '#FFFBEB',
          label: '#FEF3C7',
          bodyText: '#FFEDD5',
          logoTint: '#FFFBEB',
          cardSurface: '#C2410C',
          progressColor: '#FFFBEB',
        };
      case 7:
        return {
          background: '#701A75',
          headline: '#A3E635',
          label: '#A3E635',
          bodyText: '#FDF4FF',
          logoTint: '#A3E635',
          cardSurface: '#4A044E',
          progressColor: '#A3E635',
        };
      case 8:
      default:
        return {
          background: selectedPosterTheme.bg,
          headline: selectedPosterTheme.headline,
          label: selectedPosterTheme.accent,
          bodyText: selectedPosterTheme.secondary,
          logoTint: selectedPosterTheme.headline,
          cardSurface: selectedPosterTheme.cardSurface,
          progressColor: selectedPosterTheme.accent,
        };
    }
  }, [currentSlide, selectedPosterTheme]);

  const isLightSlide = currentSlide === 1;

  const goNextSlide = useCallback(() => {
    if (currentSlide < SLIDE_COUNT - 1) {
      setSlideDirection(1);
      setCurrentSlide((s) => s + 1);
      setSlideProgress(0);
      setIsPaused(false);
    }
  }, [currentSlide]);

  const goPrevSlide = useCallback(() => {
    if (currentSlide > 0) {
      setSlideDirection(-1);
      setCurrentSlide((s) => s - 1);
      setSlideProgress(0);
      setIsPaused(false);
    }
  }, [currentSlide]);

  const handleTogglePlayback = useCallback(() => {
    const pCtx = (window as any).__spotizPlayerContext;
    if (!pCtx) return;
    if (pCtx.isPlaying) {
      pCtx.pause?.();
      setIsPlaybackPlaying(false);
    } else {
      if (data.topSong?.rawTrack && pCtx.track?.id !== data.topSong.id) {
        pCtx.playTrack?.(data.topSong.rawTrack, [data.topSong.rawTrack]);
      } else {
        pCtx.resume?.();
      }
      setIsPlaybackPlaying(true);
    }
  }, [data.topSong]);

  const handleSelectTimeRange = useCallback((next: WrappedTimeRange, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSelectedRange(next);
    setCurrentSlide(0);
    setSlideProgress(0);
    setIsPaused(false);
    setPlaylistSaved(false);
  }, []);

  const handleCycleTimeRange = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      const order: WrappedTimeRange[] = ['THIS_WEEK', 'LAST_WEEK', 'THIS_MONTH', 'ALL_TIME'];
      const next = order[(order.indexOf(selectedRange) + 1) % order.length];
      handleSelectTimeRange(next);
    },
    [selectedRange, handleSelectTimeRange]
  );

  // Save Wrapped Playlist to user's Library
  const handleSaveWrappedPlaylist = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isSavingPlaylist || playlistSaved) return;
      setIsSavingPlaylist(true);
      try {
        const playlistName = `Your ${data.shortLabel} Wrapped`;
        const tracksToSave = data.allTopSongs.map((s) => s.rawTrack).filter(Boolean);
        const newPlaylist = {
          id: `wrapped-${data.timeRange.toLowerCase()}-${Date.now()}`,
          name: playlistName,
          description: `Your top songs & rotation from ${data.shortLabel} on HeadPhonix (${data.totalMinutes} mins listened).`,
          coverUrl: data.topSong?.thumbnailUrl || data.topArtist?.thumbnailUrl || '',
          tracks: tracksToSave,
          trackIds: tracksToSave.map((t: any) => t.id),
          createdAt: new Date().toISOString(),
          isLocal: true,
        };

        const existing = JSON.parse(localStorage.getItem('spotify_user_playlists') || '[]');
        const filtered = Array.isArray(existing)
          ? existing.filter((p: any) => p?.name !== playlistName)
          : [];
        const updated = [newPlaylist, ...filtered];
        localStorage.setItem('spotify_user_playlists', JSON.stringify(updated));

        const guestExisting = JSON.parse(localStorage.getItem('spotiz_guest_playlists') || '[]');
        const guestFiltered = Array.isArray(guestExisting)
          ? guestExisting.filter((p: any) => p?.name !== playlistName)
          : [];
        localStorage.setItem(
          'spotiz_guest_playlists',
          JSON.stringify([newPlaylist, ...guestFiltered])
        );

        window.dispatchEvent(new Event('storage'));
        setPlaylistSaved(true);
        (window as any).__spotizUserContext?.showToast?.(
          `Saved '${playlistName}' to Your Library!`
        );
      } catch {
        (window as any).__spotizUserContext?.showToast?.('Failed to save Wrapped playlist');
      } finally {
        setIsSavingPlaylist(false);
      }
    },
    [data, isSavingPlaylist, playlistSaved]
  );

  const handleShareStory = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isSharingPoster) return;
      setIsSharingPoster(true);
      try {
        await generateAndShareWrappedPoster(data, selectedPosterTheme);
      } finally {
        setIsSharingPoster(false);
      }
    },
    [data, isSharingPoster, selectedPosterTheme]
  );

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [data-no-stage-tap="true"]')) return;
    pressStartTimeRef.current = Date.now();
    setIsPaused(true);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [data-no-stage-tap="true"]')) return;
    const heldMs = Date.now() - pressStartTimeRef.current;
    setIsPaused(false);
    if (heldMs > 260) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (relX < rect.width * 0.35) {
      goPrevSlide();
    } else {
      goNextSlide();
    }
  };

  const personaExplanation = useMemo(() => {
    switch (data.dominantVibe) {
      case 'Certified Audiophile':
        return "Music is your fuel, sanctuary, and frequency. You don't just listen—you live inside the sound.";
      case 'Musical Nomad':
        return 'You cross sonic borders effortlessly. Your taste spans worlds, moods, and eras without missing a beat.';
      case 'Infinite Playlist Curator':
        return 'Your queue is bottomless. You unearth diamonds before the rest of the world catches on.';
      case 'Devoted Superfan':
        return 'When an artist clicks with your soul, you stand by their discography faithfully on repeat.';
      default:
        return 'You move with the rhythm, always listening deeply to whatever moves your spirit.';
    }
  }, [data.dominantVibe]);

  return (
    <>
      <style>{`
        @keyframes hpxWrappedEqBounce {
          0% { height: 25%; }
          100% { height: 100%; }
        }
      `}</style>

      {/* PORTAL 1: HOME BANNER CARD (Native HeadPhonix Studio Glass Aesthetic — NO AI purple/cyan) */}
      {homeBannerSlot &&
        !cycleStatus.isBannerDismissed &&
        createPortal(
          <div className="mb-3 animate-fadeIn">
            {hasEnoughWeeklyData ? (
              /* READY STATE: User has weekly listening data */
              <div
                onClick={handleOpenRecap}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleOpenRecap();
                }}
                className="w-full rounded-2xl md:rounded-3xl bg-[#121214]/95 hover:bg-[#17171b] border border-white/10 hover:border-white/20 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3.5 cursor-pointer transition-all shadow-xl group"
              >
                {/* Left Visual Anchor: Real Top Track Artwork or Monochrome Studio Emblem */}
                <div className="relative w-12 h-12 sm:w-13 sm:h-13 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-white flex-shrink-0 overflow-hidden shadow-md">
                  {data.topSong?.thumbnailUrl ? (
                    <img
                      src={data.topSong.thumbnailUrl}
                      alt={data.topSong.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <StudioRecapEmblemSvg className="w-6 h-6 text-white" />
                  )}
                  {cycleStatus.hasUnreadWeeklyNotification && (
                    <span
                      className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#ef4444] ring-2 ring-[#121214]"
                      title="New Weekly Recap Ready"
                    />
                  )}
                </div>

                {/* Center Editorial Metadata */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-neutral-400">
                    <span className="text-neutral-200 font-bold tracking-wide uppercase">
                      Weekly Recap
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {data.totalMinutes} min · {data.uniqueSongsCount} songs
                    </span>
                    {cycleStatus.hasUnreadWeeklyNotification && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#ef4444] font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
                          New
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate mt-0.5">
                    Your Week in Music is Ready
                  </h3>
                  <p className="text-xs text-neutral-400 truncate mt-0.5">
                    Top track: {data.topSong?.title || 'Various'} by{' '}
                    {data.topSong?.artist || 'Various Artists'} — tap to view full recap
                  </p>
                </div>

                {/* Right Controls: Open CTA on Desktop + Dismiss Cross Button */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="hidden sm:inline-flex items-center px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold group-hover:brightness-95 transition-all">
                    Open Recap
                  </span>
                  <button
                    type="button"
                    onClick={handleDismissBanner}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex-shrink-0"
                    title="Dismiss Weekly Recap banner"
                    aria-label="Dismiss Weekly Recap banner"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              /* NO WEEKLY DATA YET STATE: User can read & dismiss with cross button */
              <div
                onClick={handleOpenRecap}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleOpenRecap();
                }}
                className="w-full rounded-2xl md:rounded-3xl bg-[#121214]/95 hover:bg-[#16161a] border border-white/10 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3.5 cursor-pointer transition-all shadow-xl"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-neutral-300 flex-shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-neutral-400">
                    <span className="text-neutral-200 font-bold tracking-wide uppercase">
                      Weekly Recap
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {weeklySongsPlayedCount} / {MIN_SONGS_FOR_WEEKLY_RECAP} songs played
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate mt-0.5">
                    Your weekly data is not available yet — come back next week
                  </h3>
                  <p className="text-xs text-neutral-400 truncate mt-0.5">
                    We don&apos;t have enough weekly listening data yet. Listen to at least{' '}
                    {MIN_SONGS_FOR_WEEKLY_RECAP} songs and check back next week.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDismissBanner}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex-shrink-0"
                  title="Dismiss message"
                  aria-label="Dismiss Weekly Recap message"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>,
          homeBannerSlot
        )}

      {/* PORTAL 2: PROFILE DRAWER ROW (Inside .profile-drawer-aside nav) */}
      {profileDrawerSlot &&
        createPortal(
          <button
            type="button"
            onClick={handleOpenRecap}
            className="w-full flex items-center justify-between px-3.5 py-3.5 rounded-2xl text-left text-white bg-white/[0.04] hover:bg-white/[0.09] active:bg-white/[0.14] active:scale-[0.98] border border-white/10 hover:border-white/20 transition-all duration-150 group cursor-pointer shadow-xs mt-2"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative flex-shrink-0 text-neutral-300 group-hover:text-white">
                <StudioRecapEmblemSvg className="w-5 h-5" />
                {cycleStatus.hasUnreadWeeklyNotification && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-[#ef4444] rounded-full ring-2 ring-[#13141c]" />
                )}
              </div>
              <span className="text-base font-semibold text-neutral-100 group-hover:text-white tracking-wide truncate">
                Weekly Recap
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {cycleStatus.hasUnreadWeeklyNotification && (
                <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
              )}
              <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-white" />
            </div>
          </button>,
          profileDrawerSlot
        )}

      {/* PORTAL 3: FULL-VIEWPORT WEEKLY RECAP EXPERIENCE (Mobile Story + Native Widescreen Laptop/Tablet) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                key="echo-weekly-recap-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                style={{
                  backgroundColor: hasEnoughWeeklyData ? currentTheme.background : '#0b0c10',
                  transition: 'background-color 450ms cubic-bezier(0.4, 0, 0.2, 1)',
                }}
                className="fixed inset-0 z-[10000] flex flex-col justify-between select-none overflow-hidden"
              >
                {!hasEnoughWeeklyData ? (
                  /* ============================================================
                     EMPTY / INSUFFICIENT WEEKLY DATA STATE (With Cross Button)
                     ============================================================ */
                  <div className="w-full h-full flex items-center justify-center p-4 sm:p-8">
                    <div className="relative w-full max-w-lg rounded-3xl bg-[#13141a] border border-white/15 p-6 sm:p-8 shadow-2xl text-white space-y-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-white">
                            <Calendar className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                              HeadPhonix Weekly Recap
                            </p>
                            <h2 className="text-lg sm:text-xl font-bold text-white">
                              Weekly Data Not Ready Yet
                            </h2>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setIsOpen(false)}
                          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer"
                          title="Close"
                          aria-label="Close Weekly Recap"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                        <p className="text-sm sm:text-base font-semibold text-white leading-snug">
                          Your weekly data is not available right now — please come back next
                          week!
                        </p>
                        <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                          Listen to at least {MIN_SONGS_FOR_WEEKLY_RECAP} songs on HeadPhonix
                          during the week to unlock your personalized Weekly Recap story, top
                          artists, sonic persona, and shareable poster.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-neutral-300">
                          <span>Weekly Listening Progress</span>
                          <span className="tabular-nums font-bold text-white">
                            {weeklySongsPlayedCount} / {MIN_SONGS_FOR_WEEKLY_RECAP} songs
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (weeklySongsPlayedCount / MIN_SONGS_FOR_WEEKLY_RECAP) * 100
                                )
                              )}%`,
                            }}
                            className="h-full rounded-full bg-white transition-all duration-300"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsOpen(false)}
                          className="px-5 py-2.5 rounded-full bg-white text-black text-xs sm:text-sm font-bold hover:brightness-95 active:scale-95 transition-all cursor-pointer"
                        >
                          Got It, Close
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* ============================================================
                     READY STATE: FULL-VIEWPORT RESPONSIVE MOBILE + LAPTOP/TABLET
                     ============================================================ */
                  <div
                    onPointerDown={handleStagePointerDown}
                    onPointerUp={handleStagePointerUp}
                    style={{
                      color: currentTheme.headline,
                    }}
                    className="w-full h-full flex flex-col justify-between max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-14 py-3 sm:py-5 lg:py-7 overflow-hidden"
                  >
                    {/* 1. TOP WIDESCREEN HEADER & SEGMENTED STORY PROGRESS BAR */}
                    <div
                      data-no-stage-tap="true"
                      className="w-full space-y-3 sm:space-y-4 z-20 flex-shrink-0"
                    >
                      {/* Segmented Progress Bar */}
                      <div className="flex items-center gap-1.5 sm:gap-2 w-full">
                        {Array.from({ length: SLIDE_COUNT }).map((_, i) => {
                          const fillPct =
                            i < currentSlide
                              ? 100
                              : i === currentSlide
                              ? Math.round(slideProgress * 100)
                              : 0;
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSlideDirection(i > currentSlide ? 1 : -1);
                                setCurrentSlide(i);
                                setSlideProgress(0);
                                setIsPaused(false);
                              }}
                              style={{
                                backgroundColor: isLightSlide
                                  ? 'rgba(10,10,10,0.22)'
                                  : 'rgba(255,255,255,0.25)',
                              }}
                              className="flex-1 h-1 sm:h-1.5 rounded-full overflow-hidden cursor-pointer"
                              aria-label={`Go to slide ${i + 1}`}
                            >
                              <div
                                style={{
                                  width: `${fillPct}%`,
                                  backgroundColor: currentTheme.progressColor,
                                }}
                                className="h-full rounded-full"
                              />
                            </button>
                          );
                        })}
                      </div>

                      {/* Header Row: Brand + Time Period Tabs (Desktop/Tablet) + Mobile Pill + Navigation Controls */}
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            style={{ color: currentTheme.logoTint }}
                            className="flex items-center gap-2 flex-shrink-0"
                          >
                            <StudioRecapEmblemSvg className="w-5 h-5 sm:w-6 sm:h-6" />
                            <span className="font-black text-base sm:text-lg lg:text-xl tracking-tight">
                              HeadPhonix
                            </span>
                          </div>

                          {/* Mobile Period Cycle Button */}
                          <button
                            type="button"
                            onClick={handleCycleTimeRange}
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.14)'
                                : 'rgba(255,255,255,0.16)',
                              color: currentTheme.headline,
                            }}
                            className="md:hidden px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider cursor-pointer"
                          >
                            {data.shortLabel}
                          </button>

                          {/* Tablet & Laptop Direct Segmented Time Period Bar */}
                          <div
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.1)'
                                : 'rgba(255,255,255,0.12)',
                            }}
                            className="hidden md:flex items-center gap-1 p-1 rounded-xl ml-2"
                          >
                            {(
                              [
                                { id: 'THIS_WEEK', label: 'This Week' },
                                { id: 'LAST_WEEK', label: 'Last Week' },
                                { id: 'THIS_MONTH', label: 'This Month' },
                                { id: 'ALL_TIME', label: 'All-Time' },
                              ] as { id: WrappedTimeRange; label: string }[]
                            ).map((tab) => {
                              const active = selectedRange === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={(e) => handleSelectTimeRange(tab.id, e)}
                                  style={{
                                    backgroundColor: active
                                      ? currentTheme.headline
                                      : 'transparent',
                                    color: active
                                      ? currentTheme.background
                                      : currentTheme.headline,
                                  }}
                                  className="px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap"
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Right Controls: Slide Counter + Prev/Next Buttons (Tablet/Desktop) + Audio Toggle + Close */}
                        <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
                          <span
                            style={{ color: currentTheme.headline }}
                            className="hidden sm:inline-block text-xs font-mono font-bold opacity-75 tabular-nums mr-1"
                          >
                            0{currentSlide + 1} / 0{SLIDE_COUNT}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              goPrevSlide();
                            }}
                            disabled={currentSlide === 0}
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.12)'
                                : 'rgba(255,255,255,0.15)',
                              color: currentTheme.headline,
                            }}
                            className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition-transform cursor-pointer ${
                              currentSlide === 0
                                ? 'opacity-30 pointer-events-none'
                                : 'hover:scale-105 active:scale-95'
                            }`}
                            title="Previous Slide"
                            aria-label="Previous slide"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              goNextSlide();
                            }}
                            disabled={currentSlide === SLIDE_COUNT - 1}
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.12)'
                                : 'rgba(255,255,255,0.15)',
                              color: currentTheme.headline,
                            }}
                            className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition-transform cursor-pointer ${
                              currentSlide === SLIDE_COUNT - 1
                                ? 'opacity-30 pointer-events-none'
                                : 'hover:scale-105 active:scale-95'
                            }`}
                            title="Next Slide"
                            aria-label="Next slide"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePlayback();
                            }}
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.14)'
                                : 'rgba(255,255,255,0.16)',
                              color: currentTheme.headline,
                            }}
                            className="w-9 h-9 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                            title={
                              isPlaybackPlaying
                                ? 'Pause Background Music'
                                : 'Play Background Music'
                            }
                            aria-label="Toggle background music"
                          >
                            {isPlaybackPlaying ? (
                              <Volume2 className="w-4 h-4" />
                            ) : (
                              <VolumeX className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsOpen(false);
                            }}
                            style={{
                              backgroundColor: isLightSlide
                                ? 'rgba(10,10,10,0.14)'
                                : 'rgba(255,255,255,0.16)',
                              color: currentTheme.headline,
                            }}
                            className="w-9 h-9 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                            title="Close Weekly Recap"
                            aria-label="Close Weekly Recap"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 2. MAIN WIDESCREEN + MOBILE ADAPTIVE STAGE */}
                    <div className="flex-1 w-full min-h-0 py-3 sm:py-6 flex items-center overflow-y-auto no-scrollbar">
                      <AnimatePresence mode="wait" custom={slideDirection}>
                        <motion.div
                          key={`${currentSlide}-${selectedRange}`}
                          custom={slideDirection}
                          initial={{ opacity: 0, y: slideDirection > 0 ? 36 : -36 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: slideDirection > 0 ? -28 : 28 }}
                          transition={{
                            type: 'spring',
                            stiffness: 260,
                            damping: 25,
                          }}
                          className="w-full h-full flex flex-col justify-between"
                        >
                          {/* ========================================================
                              SLIDE 0: INTRO POSTER (Responsive Mobile + Widescreen 2-Col Desktop)
                              ======================================================== */}
                          {currentSlide === 0 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              {/* Left Editorial Column on Desktop/Tablet */}
                              <div className="md:col-span-7 flex flex-col justify-between space-y-4 lg:space-y-6">
                                <div>
                                  <p
                                    style={{ color: currentTheme.label }}
                                    className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                  >
                                    YOUR {data.periodLabel} WRAPPED
                                  </p>
                                  <h1
                                    style={{ color: currentTheme.headline }}
                                    className="mt-2 sm:mt-3 text-[38px] sm:text-5xl lg:text-7xl font-black leading-[1.02] tracking-[-2px] uppercase"
                                  >
                                    THE MUSIC
                                    <br />
                                    THAT DEFINED
                                    <br />
                                    YOUR {data.unitNoun}.
                                  </h1>
                                </div>

                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="hidden md:block text-base lg:text-xl font-medium max-w-xl leading-relaxed"
                                >
                                  Every beat, replay, and late-night obsession that soundtracked
                                  your life on HeadPhonix.
                                </p>

                                {/* Desktop/Tablet Stat Blocks & CTA */}
                                <div className="hidden md:flex flex-col space-y-5 pt-2 max-w-lg">
                                  <div className="grid grid-cols-3 gap-3">
                                    {[
                                      { val: data.totalMinutes, label: 'MINUTES' },
                                      { val: data.uniqueSongsCount, label: 'SONGS' },
                                      { val: data.uniqueArtistsCount, label: 'ARTISTS' },
                                    ].map((st) => (
                                      <div
                                        key={st.label}
                                        style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                                        className="rounded-2xl p-3.5"
                                      >
                                        <div
                                          style={{ color: currentTheme.headline }}
                                          className="text-2xl lg:text-3xl font-black tabular-nums"
                                        >
                                          {st.val}
                                        </div>
                                        <div
                                          style={{ color: currentTheme.label }}
                                          className="text-[11px] font-extrabold tracking-wider mt-0.5"
                                        >
                                          {st.label}
                                        </div>
                                      </div>
                                    ))}
                                  </div>

                                  <button
                                    type="button"
                                    data-no-stage-tap="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      goNextSlide();
                                    }}
                                    style={{
                                      backgroundColor: currentTheme.label,
                                      color: currentTheme.background,
                                    }}
                                    className="w-fit px-8 h-13 rounded-full font-black text-sm tracking-[1.2px] uppercase shadow-xl hover:brightness-105 active:scale-95 transition-all cursor-pointer"
                                  >
                                    START YOUR REPLAY
                                  </button>
                                </div>
                              </div>

                              {/* Right Geometric Album Art Showcase */}
                              <div className="md:col-span-5 flex items-center justify-center my-1">
                                <div className="relative w-48 h-48 sm:w-64 sm:h-64 lg:w-88 lg:h-88">
                                  <div
                                    style={{ backgroundColor: currentTheme.label }}
                                    className="absolute inset-0 translate-x-3.5 translate-y-3.5 lg:translate-x-5 lg:translate-y-5 rounded-2xl lg:rounded-3xl"
                                  />
                                  <div
                                    style={{ backgroundColor: currentTheme.cardSurface }}
                                    className="relative w-full h-full rounded-2xl lg:rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center"
                                  >
                                    {data.topSong?.thumbnailUrl ? (
                                      <img
                                        src={data.topSong.thumbnailUrl}
                                        alt={data.topSong.title}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <StudioRecapEmblemSvg className="w-20 h-20 opacity-80" />
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Mobile Bottom Section */}
                              <div className="md:hidden space-y-3.5">
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-sm font-medium leading-snug"
                                >
                                  Every beat, replay, and late-night obsession that soundtracked
                                  your life on HeadPhonix.
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  {[
                                    `${data.totalMinutes} MINS`,
                                    `${data.uniqueSongsCount} SONGS`,
                                    `${data.uniqueArtistsCount} ARTISTS`,
                                  ].map((pill) => (
                                    <span
                                      key={pill}
                                      style={{
                                        backgroundColor: 'rgba(255,255,255,0.12)',
                                        color: currentTheme.headline,
                                      }}
                                      className="px-3 py-1.5 rounded-xl text-xs font-extrabold tabular-nums"
                                    >
                                      {pill}
                                    </span>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  data-no-stage-tap="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    goNextSlide();
                                  }}
                                  style={{
                                    backgroundColor: currentTheme.label,
                                    color: currentTheme.background,
                                  }}
                                  className="w-full h-12 rounded-full font-black text-xs tracking-[1.2px] uppercase shadow-lg cursor-pointer"
                                >
                                  START YOUR REPLAY
                                </button>
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 1: TOTAL MINUTES (Sunny Yellow Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 1 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              <div className="md:col-span-7 space-y-4">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                >
                                  TOTAL LISTENING TIME
                                </p>
                                <div
                                  style={{ color: currentTheme.headline }}
                                  className="text-[72px] sm:text-[96px] lg:text-[128px] font-black leading-none tracking-[-4px] tabular-nums"
                                >
                                  {data.totalMinutes}
                                </div>
                                <div
                                  style={{ color: currentTheme.headline }}
                                  className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-[3px] uppercase"
                                >
                                  MINUTES
                                </div>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-base sm:text-xl lg:text-2xl font-semibold leading-relaxed max-w-xl pt-2"
                                >
                                  You spent {data.totalMinutes} minutes listening to music this{' '}
                                  {data.unitNoun.toLowerCase()}. That&apos;s{' '}
                                  {(data.totalMinutes / 60).toFixed(1)} hours of soundtracking
                                  your everyday life.
                                </p>
                              </div>

                              <div className="md:col-span-5 grid grid-cols-2 gap-3.5 lg:gap-4">
                                {[
                                  {
                                    title: `${(data.totalMinutes / 60).toFixed(1)} HOURS`,
                                    sub: 'Total Airtime',
                                  },
                                  {
                                    title: data.totalMinutes > 300 ? 'Top 5%' : 'Explorer',
                                    sub: 'Listener Tier',
                                  },
                                  {
                                    title: `${data.uniqueSongsCount} TRACKS`,
                                    sub: 'In Rotation',
                                  },
                                  {
                                    title: `${Math.max(1, Math.round(data.totalMinutes / 7))} MIN/DAY`,
                                    sub: 'Daily Average',
                                  },
                                ].map((card, idx) => (
                                  <div
                                    key={card.sub}
                                    style={{ backgroundColor: 'rgba(10,10,10,0.08)' }}
                                    className={`rounded-2xl lg:rounded-3xl p-4 lg:p-6 ${
                                      idx >= 2 ? 'hidden md:block' : ''
                                    }`}
                                  >
                                    <div
                                      style={{ color: currentTheme.headline }}
                                      className="text-lg sm:text-2xl lg:text-3xl font-black tabular-nums"
                                    >
                                      {card.title}
                                    </div>
                                    <div
                                      style={{ color: currentTheme.bodyText }}
                                      className="text-xs sm:text-sm font-medium mt-1"
                                    >
                                      {card.sub}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 2: EXPLORATION (Forest Emerald Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 2 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              <div className="md:col-span-6 space-y-4">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                >
                                  HORIZONS EXPLORED
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-4xl sm:text-5xl lg:text-7xl font-black leading-[1.04] tracking-[-2px]"
                                >
                                  You couldn&apos;t
                                  <br />
                                  be fenced in.
                                </h2>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-sm sm:text-lg lg:text-xl font-medium leading-relaxed max-w-md pt-2"
                                >
                                  From familiar favorites to fresh discoveries, your ears stayed
                                  curious all {data.unitNoun.toLowerCase()}.
                                </p>
                              </div>

                              <div className="md:col-span-6 space-y-4">
                                <div
                                  style={{ backgroundColor: currentTheme.cardSurface }}
                                  className="w-full rounded-2xl lg:rounded-3xl p-5 lg:p-7"
                                >
                                  <div
                                    style={{ color: currentTheme.headline }}
                                    className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight tabular-nums"
                                  >
                                    {data.uniqueSongsCount}
                                  </div>
                                  <div
                                    style={{ color: currentTheme.bodyText }}
                                    className="text-sm sm:text-lg font-bold mt-1"
                                  >
                                    Different Songs Played
                                  </div>
                                </div>

                                <div
                                  style={{ backgroundColor: currentTheme.cardSurface }}
                                  className="w-full rounded-2xl lg:rounded-3xl p-5 lg:p-7"
                                >
                                  <div
                                    style={{ color: currentTheme.headline }}
                                    className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight tabular-nums"
                                  >
                                    {data.uniqueArtistsCount}
                                  </div>
                                  <div
                                    style={{ color: currentTheme.bodyText }}
                                    className="text-sm sm:text-lg font-bold mt-1"
                                  >
                                    Unique Artists Discovered
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 3: TOP SONG (Crimson & Yellow Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 3 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              <div className="md:col-span-7 space-y-3 lg:space-y-5">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-lg sm:text-2xl font-bold tracking-[-0.5px]"
                                >
                                  Top Track
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-3xl sm:text-5xl lg:text-6xl font-black leading-[1.05] tracking-[-1.5px] line-clamp-2"
                                >
                                  {data.topSong?.title || 'No Song Found'}
                                </h2>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-base sm:text-2xl font-semibold truncate"
                                >
                                  {data.topSong?.artist || 'Various Artists'}
                                </p>

                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="hidden md:block text-lg lg:text-xl font-medium leading-relaxed max-w-xl pt-2"
                                >
                                  You spent {(data.topSong?.playCount || 1) * 4} minutes with
                                  your favorite track, playing it {data.topSong?.playCount || 1}{' '}
                                  times, and the pleasure is all theirs.
                                </p>

                                <div className="hidden md:block pt-2">
                                  <button
                                    type="button"
                                    data-no-stage-tap="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleTogglePlayback();
                                    }}
                                    style={{
                                      backgroundColor: currentTheme.headline,
                                      color: currentTheme.background,
                                    }}
                                    className="inline-flex items-center gap-3 px-6 py-3 rounded-full font-black text-xs tracking-[1px] uppercase shadow-xl hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                                  >
                                    <AnimatedEqualizerBars
                                      color={currentTheme.background}
                                      isPlaying={isPlaybackPlaying}
                                    />
                                    <span>SOUNDTRACKING WRAPPED</span>
                                    {isPlaybackPlaying ? (
                                      <Pause className="w-4 h-4 fill-current" />
                                    ) : (
                                      <Play className="w-4 h-4 fill-current" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <div className="md:col-span-5 flex items-center justify-center my-2">
                                <div
                                  style={{ backgroundColor: currentTheme.cardSurface }}
                                  className="w-48 h-48 sm:w-64 sm:h-64 lg:w-88 lg:h-88 rounded-2xl lg:rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center"
                                >
                                  {data.topSong?.thumbnailUrl ? (
                                    <img
                                      src={data.topSong.thumbnailUrl}
                                      alt={data.topSong.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Music2 className="w-16 h-16 opacity-80" />
                                  )}
                                </div>
                              </div>

                              <div className="md:hidden space-y-3">
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-sm font-medium leading-snug"
                                >
                                  You spent {(data.topSong?.playCount || 1) * 4} minutes with
                                  your favorite track, playing it {data.topSong?.playCount || 1}{' '}
                                  times, and the pleasure is all theirs.
                                </p>
                                <button
                                  type="button"
                                  data-no-stage-tap="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTogglePlayback();
                                  }}
                                  style={{
                                    backgroundColor: currentTheme.headline,
                                    color: currentTheme.background,
                                  }}
                                  className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full font-black text-[10px] tracking-[1px] uppercase shadow-md cursor-pointer"
                                >
                                  <AnimatedEqualizerBars
                                    color={currentTheme.background}
                                    isPlaying={isPlaybackPlaying}
                                  />
                                  <span>SOUNDTRACKING WRAPPED</span>
                                  {isPlaybackPlaying ? (
                                    <Pause className="w-3.5 h-3.5 fill-current" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                  )}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 4: TOP 5 SONGS (Royal Cobalt Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 4 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-4 lg:gap-12">
                              <div className="md:col-span-5 space-y-3 lg:space-y-5">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                >
                                  HEAVY ROTATION
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-3xl sm:text-5xl lg:text-6xl font-black leading-tight tracking-[-1.5px]"
                                >
                                  Your Top 5 Songs
                                </h2>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="hidden md:block text-base lg:text-lg font-medium leading-relaxed"
                                >
                                  Out of everything in your rotation, these five tracks never
                                  missed. Click any track to play it immediately.
                                </p>
                              </div>

                              <div className="md:col-span-7 space-y-2 sm:space-y-3 my-1">
                                {data.top5Songs.slice(0, 5).map((song, index) => (
                                  <div
                                    key={song.id || index}
                                    data-no-stage-tap="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const pCtx = (window as any).__spotizPlayerContext;
                                      if (song.rawTrack && pCtx?.playTrack) {
                                        pCtx.playTrack(
                                          song.rawTrack,
                                          data.top5Songs.map((s) => s.rawTrack)
                                        );
                                        setIsPlaybackPlaying(true);
                                      }
                                    }}
                                    style={{
                                      backgroundColor:
                                        index === 0
                                          ? currentTheme.cardSurface
                                          : 'rgba(255,255,255,0.06)',
                                    }}
                                    className="flex items-center gap-3.5 px-3.5 py-2.5 sm:py-3 rounded-2xl hover:bg-white/15 transition-colors cursor-pointer"
                                  >
                                    <span
                                      style={{
                                        color:
                                          index === 0
                                            ? currentTheme.headline
                                            : currentTheme.label,
                                      }}
                                      className="text-xl sm:text-2xl lg:text-3xl font-black tracking-[-1px] tabular-nums w-9 flex-shrink-0"
                                    >
                                      0{index + 1}
                                    </span>
                                    <div
                                      style={{ backgroundColor: currentTheme.cardSurface }}
                                      className="w-11 h-11 sm:w-13 sm:h-13 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center"
                                    >
                                      {song.thumbnailUrl ? (
                                        <img
                                          src={song.thumbnailUrl}
                                          alt={song.title}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Music2 className="w-5 h-5 opacity-70" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        style={{ color: currentTheme.headline }}
                                        className="text-sm sm:text-base lg:text-lg font-bold truncate"
                                      >
                                        {song.title}
                                      </p>
                                      <p
                                        style={{ color: currentTheme.bodyText }}
                                        className="text-xs sm:text-sm truncate"
                                      >
                                        {song.artist}
                                      </p>
                                    </div>
                                    <span
                                      style={{ color: currentTheme.label }}
                                      className="hidden sm:inline-block text-xs font-mono font-bold tabular-nums"
                                    >
                                      {song.playCount}x
                                    </span>
                                  </div>
                                ))}
                              </div>

                              <p
                                style={{ color: currentTheme.bodyText }}
                                className="md:hidden text-sm font-medium"
                              >
                                Out of everything in your rotation, these five never missed.
                              </p>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 5: TOP ARTIST (Deep Violet & Cyan Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 5 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              <div className="md:col-span-7 space-y-3 lg:space-y-5">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-lg sm:text-2xl font-bold tracking-[-0.5px]"
                                >
                                  Top Artist
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-3xl sm:text-5xl lg:text-7xl font-black leading-[1.04] tracking-[-2px] line-clamp-2"
                                >
                                  {data.topArtist?.title || 'No Artist Found'}
                                </h2>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-sm sm:text-xl lg:text-2xl font-medium leading-relaxed max-w-xl pt-2"
                                >
                                  You spent{' '}
                                  {Math.max(
                                    1,
                                    Math.round(
                                      (data.topArtist?.timeListenedMs || data.totalPlayTimeMs) /
                                        60000
                                    )
                                  )}{' '}
                                  minutes with your favorite artist{' '}
                                  {data.topArtist?.title || 'Various Artists'}, and the pleasure
                                  is all theirs.
                                </p>
                              </div>

                              <div className="md:col-span-5 flex items-center justify-center my-2">
                                <div
                                  style={{ backgroundColor: currentTheme.cardSurface }}
                                  className="w-48 h-48 sm:w-64 sm:h-64 lg:w-88 lg:h-88 rounded-2xl lg:rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center"
                                >
                                  {data.topArtist?.thumbnailUrl ? (
                                    <img
                                      src={data.topArtist.thumbnailUrl}
                                      alt={data.topArtist.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <User className="w-16 h-16 opacity-80" />
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 6: TOP 5 ARTISTS (Sunset Tangerine Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 6 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-4 lg:gap-12">
                              <div className="md:col-span-5 space-y-3 lg:space-y-5">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                >
                                  THE SOUND ARCHITECTS
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-3xl sm:text-5xl lg:text-6xl font-black leading-tight tracking-[-1.5px]"
                                >
                                  Your Top 5 Artists
                                </h2>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="hidden md:block text-base lg:text-lg font-medium leading-relaxed"
                                >
                                  These creators shaped the sound of your{' '}
                                  {data.unitNoun.toLowerCase()}.
                                </p>
                              </div>

                              <div className="md:col-span-7 space-y-2 sm:space-y-3 my-1">
                                {data.top5Artists.slice(0, 5).map((artist, index) => (
                                  <div
                                    key={artist.id || index}
                                    style={{
                                      backgroundColor:
                                        index === 0
                                          ? currentTheme.cardSurface
                                          : 'rgba(255,255,255,0.06)',
                                    }}
                                    className="flex items-center gap-3.5 px-3.5 py-2.5 sm:py-3 rounded-2xl"
                                  >
                                    <span
                                      style={{
                                        color:
                                          index === 0
                                            ? currentTheme.headline
                                            : currentTheme.label,
                                      }}
                                      className="text-xl sm:text-2xl lg:text-3xl font-black tracking-[-1px] tabular-nums w-9 flex-shrink-0"
                                    >
                                      0{index + 1}
                                    </span>
                                    <div
                                      style={{ backgroundColor: currentTheme.cardSurface }}
                                      className="w-11 h-11 sm:w-13 sm:h-13 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center"
                                    >
                                      {artist.thumbnailUrl ? (
                                        <img
                                          src={artist.thumbnailUrl}
                                          alt={artist.title}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <User className="w-5 h-5 opacity-70" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        style={{ color: currentTheme.headline }}
                                        className="text-sm sm:text-base lg:text-lg font-bold truncate"
                                      >
                                        {artist.title}
                                      </p>
                                      <p
                                        style={{ color: currentTheme.bodyText }}
                                        className="text-xs sm:text-sm truncate"
                                      >
                                        {artist.songCount}{' '}
                                        {artist.songCount === 1 ? 'song' : 'songs'} in rotation
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <p
                                style={{ color: currentTheme.bodyText }}
                                className="md:hidden text-sm font-medium"
                              >
                                These creators shaped the sound of your{' '}
                                {data.unitNoun.toLowerCase()}.
                              </p>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 7: MUSICAL PERSONA (Plum & Acid Lime Widescreen + Mobile)
                              ======================================================== */}
                          {currentSlide === 7 && (
                            <div className="w-full h-full flex flex-col md:grid md:grid-cols-12 md:items-center justify-between gap-6 lg:gap-12">
                              <div className="md:col-span-6 space-y-4">
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs sm:text-sm font-black tracking-[2px] uppercase"
                                >
                                  LISTENING PERSONA
                                </p>
                                <h2
                                  style={{ color: currentTheme.headline }}
                                  className="text-3xl sm:text-5xl lg:text-6xl font-black leading-[1.04] tracking-[-1.5px] uppercase"
                                >
                                  {data.dominantVibe}
                                </h2>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {['✦ Genre Defier', '✦ Deep Cuts', '✦ High Replay'].map(
                                    (trait) => (
                                      <span
                                        key={trait}
                                        style={{
                                          backgroundColor: 'rgba(255,255,255,0.15)',
                                          color: currentTheme.headline,
                                        }}
                                        className="px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black"
                                      >
                                        {trait}
                                      </span>
                                    )
                                  )}
                                </div>
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-base sm:text-xl font-medium leading-relaxed max-w-xl pt-2"
                                >
                                  {personaExplanation}
                                </p>
                              </div>

                              <div
                                style={{ backgroundColor: currentTheme.cardSurface }}
                                className="md:col-span-6 rounded-2xl lg:rounded-3xl p-5 sm:p-7 space-y-4"
                              >
                                <p
                                  style={{ color: currentTheme.label }}
                                  className="text-xs font-black tracking-[1.5px] uppercase"
                                >
                                  SONIC FINGERPRINT
                                </p>
                                {[
                                  { name: 'Exploration', ratio: 0.98 },
                                  { name: 'Diversity', ratio: 0.92 },
                                  { name: 'Loyalty', ratio: 0.85 },
                                ].map((bar) => (
                                  <div key={bar.name} className="w-full">
                                    <div className="flex items-center justify-between text-xs sm:text-sm font-bold mb-1.5">
                                      <span style={{ color: currentTheme.headline }}>
                                        {bar.name}
                                      </span>
                                      <span
                                        style={{ color: currentTheme.headline }}
                                        className="font-black tabular-nums"
                                      >
                                        {Math.round(bar.ratio * 100)}%
                                      </span>
                                    </div>
                                    <div
                                      style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}
                                      className="w-full h-2.5 rounded-full overflow-hidden"
                                    >
                                      <div
                                        style={{
                                          width: `${bar.ratio * 100}%`,
                                          backgroundColor: currentTheme.headline,
                                        }}
                                        className="h-full rounded-full"
                                      />
                                    </div>
                                  </div>
                                ))}
                                <p
                                  style={{ color: currentTheme.bodyText }}
                                  className="text-xs sm:text-sm font-medium pt-1"
                                >
                                  Your listening fingerprint was completely unique.
                                </p>
                              </div>
                            </div>
                          )}

                          {/* ========================================================
                              SLIDE 8: COMPLETE RECAP STUDIO (Widescreen 2-Col Desktop + Mobile)
                              ======================================================== */}
                          {currentSlide === 8 && (
                            <div className="w-full h-full flex flex-col lg:grid lg:grid-cols-12 lg:items-center justify-between gap-4 lg:gap-10">
                              {/* Left / Center Recap Summary Canvas (8 cols on Desktop) */}
                              <div className="lg:col-span-8 flex-1 flex flex-col justify-between gap-3 sm:gap-4 min-h-0">
                                <div>
                                  <p
                                    style={{ color: currentTheme.label }}
                                    className="text-[10px] sm:text-xs font-black tracking-[2px] uppercase"
                                  >
                                    YOUR {data.unitNoun} IN SOUND
                                  </p>
                                  <h2
                                    style={{ color: currentTheme.headline }}
                                    className="text-xl sm:text-3xl lg:text-4xl font-black leading-tight tracking-[-0.8px]"
                                  >
                                    My Top Songs &amp; Artists
                                  </h2>
                                </div>

                                {/* Dual Hero Highlights Row (Top Track & Top Artist) */}
                                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 p-2 sm:p-3 rounded-2xl bg-white/[0.06]">
                                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-white/15 flex-shrink-0 flex items-center justify-center">
                                      {data.topSong?.thumbnailUrl ? (
                                        <img
                                          src={data.topSong.thumbnailUrl}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Music2 className="w-5 h-5" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        style={{ color: currentTheme.label }}
                                        className="text-[9px] sm:text-[10px] font-black tracking-[1px] uppercase"
                                      >
                                        TOP TRACK
                                      </p>
                                      <p
                                        style={{ color: currentTheme.headline }}
                                        className="text-xs sm:text-base font-black truncate"
                                      >
                                        {data.topSong?.title || 'Various'}
                                      </p>
                                      <p
                                        style={{ color: currentTheme.bodyText }}
                                        className="text-[10px] sm:text-xs truncate"
                                      >
                                        {data.topSong?.artist || ''}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 p-2 sm:p-3 rounded-2xl bg-white/[0.06]">
                                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-white/15 flex-shrink-0 flex items-center justify-center">
                                      {data.topArtist?.thumbnailUrl ? (
                                        <img
                                          src={data.topArtist.thumbnailUrl}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <User className="w-5 h-5" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        style={{ color: currentTheme.label }}
                                        className="text-[9px] sm:text-[10px] font-black tracking-[1px] uppercase"
                                      >
                                        TOP ARTIST
                                      </p>
                                      <p
                                        style={{ color: currentTheme.headline }}
                                        className="text-xs sm:text-base font-black truncate"
                                      >
                                        {data.topArtist?.title || 'Various'}
                                      </p>
                                      <p
                                        style={{ color: currentTheme.bodyText }}
                                        className="text-[10px] sm:text-xs truncate"
                                      >
                                        #1 In Rotation
                                      </p>
                                    </div>
                                  </div>
                                </div>

                                <div className="h-[1px] bg-white/15 w-full" />

                                {/* Two-Column Countdown: MY TOP SONGS & MY TOP ARTISTS */}
                                <div className="grid grid-cols-2 gap-4 sm:gap-6">
                                  <div className="space-y-1.5 sm:space-y-2 min-w-0">
                                    <p
                                      style={{ color: currentTheme.label }}
                                      className="text-[10px] sm:text-xs font-black tracking-[1.2px] uppercase"
                                    >
                                      MY TOP SONGS
                                    </p>
                                    {data.top5Songs.slice(0, 5).map((song, idx) => (
                                      <div
                                        key={song.id || idx}
                                        className="flex items-center gap-2 min-w-0"
                                      >
                                        <span
                                          style={{
                                            color:
                                              idx === 0
                                                ? currentTheme.label
                                                : 'rgba(255,255,255,0.6)',
                                          }}
                                          className="text-xs sm:text-sm font-black tabular-nums flex-shrink-0 w-5"
                                        >
                                          0{idx + 1}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p
                                            style={{ color: currentTheme.headline }}
                                            className="text-xs sm:text-sm font-bold truncate leading-tight"
                                          >
                                            {song.title}
                                          </p>
                                          <p
                                            style={{ color: currentTheme.bodyText }}
                                            className="text-[10px] sm:text-xs truncate leading-tight"
                                          >
                                            {song.artist}
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>

                                  <div className="space-y-1.5 sm:space-y-2 min-w-0">
                                    <p
                                      style={{ color: currentTheme.label }}
                                      className="text-[10px] sm:text-xs font-black tracking-[1.2px] uppercase"
                                    >
                                      MY TOP ARTISTS
                                    </p>
                                    {data.top5Artists.slice(0, 5).map((artist, idx) => (
                                      <div
                                        key={artist.id || idx}
                                        className="flex items-center gap-2 min-w-0"
                                      >
                                        <span
                                          style={{
                                            color:
                                              idx === 0
                                                ? currentTheme.label
                                                : 'rgba(255,255,255,0.6)',
                                          }}
                                          className="text-xs sm:text-sm font-black tabular-nums flex-shrink-0 w-5"
                                        >
                                          0{idx + 1}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p
                                            style={{ color: currentTheme.headline }}
                                            className="text-xs sm:text-sm font-bold truncate leading-tight"
                                          >
                                            {artist.title}
                                          </p>
                                          <p
                                            style={{ color: currentTheme.bodyText }}
                                            className="text-[10px] sm:text-xs truncate leading-tight"
                                          >
                                            {idx === 0 ? 'Top Rotation' : 'Featured'}
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="h-[1px] bg-white/15 w-full" />

                                {/* Bottom Dual Showcase: TOTAL MINUTES & SONIC PERSONA */}
                                <div className="flex items-end justify-between gap-4">
                                  <div>
                                    <p
                                      style={{ color: currentTheme.label }}
                                      className="text-[9px] sm:text-[10px] font-black tracking-[1.2px] uppercase"
                                    >
                                      TOTAL MINUTES
                                    </p>
                                    <p
                                      style={{ color: currentTheme.headline }}
                                      className="text-2xl sm:text-4xl font-black leading-none tracking-tight tabular-nums mt-0.5"
                                    >
                                      {data.totalMinutes}
                                    </p>
                                    <p
                                      style={{ color: currentTheme.bodyText }}
                                      className="text-[10px] sm:text-xs mt-0.5"
                                    >
                                      {(data.totalMinutes / 60).toFixed(1)} hours listened
                                    </p>
                                  </div>

                                  <div className="text-right">
                                    <p
                                      style={{ color: currentTheme.label }}
                                      className="text-[9px] sm:text-[10px] font-black tracking-[1.2px] uppercase"
                                    >
                                      SONIC PERSONA
                                    </p>
                                    <p
                                      style={{ color: currentTheme.headline }}
                                      className="text-sm sm:text-xl font-black uppercase mt-0.5"
                                    >
                                      {data.dominantVibe}
                                    </p>
                                    <p
                                      style={{ color: currentTheme.bodyText }}
                                      className="text-[10px] sm:text-xs mt-0.5 tabular-nums"
                                    >
                                      {data.uniqueSongsCount} tracks • {data.uniqueArtistsCount}{' '}
                                      artists
                                    </p>
                                  </div>
                                </div>
                              </div>

                              {/* Right / Bottom Action Studio Panel (4 cols on Desktop) */}
                              <div
                                data-no-stage-tap="true"
                                className="lg:col-span-4 space-y-2.5 sm:space-y-3.5 pt-1.5 lg:p-6 lg:rounded-3xl lg:bg-black/20 lg:border lg:border-white/15 flex-shrink-0"
                              >
                                <div className="flex lg:flex-col items-center lg:items-start justify-center gap-2">
                                  <span className="text-[9px] sm:text-xs font-black tracking-[1px] text-white/70 mr-1">
                                    POSTER THEME
                                  </span>
                                  <div className="flex items-center gap-2">
                                    {WRAPPED_POSTER_THEMES.map((pTheme) => {
                                      const isSelected = pTheme.id === selectedPosterTheme.id;
                                      return (
                                        <button
                                          key={pTheme.id}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedPosterTheme(pTheme);
                                          }}
                                          style={{ backgroundColor: pTheme.bg }}
                                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                                            isSelected
                                              ? 'ring-2 ring-white scale-110'
                                              : 'ring-1 ring-white/30 hover:scale-105'
                                          }`}
                                          title={pTheme.displayName}
                                          aria-label={`Select ${pTheme.displayName} poster theme`}
                                        >
                                          <span
                                            style={{ backgroundColor: pTheme.accent }}
                                            className="w-2.5 h-2.5 rounded-full"
                                          />
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={handleShareStory}
                                  style={{
                                    backgroundColor: currentTheme.label,
                                    color: '#0A0A0A',
                                  }}
                                  className="w-full h-11 sm:h-12 rounded-full font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                                >
                                  <Share2 className="w-4 h-4 stroke-[2.5]" />
                                  <span>
                                    {isSharingPoster ? 'Crafting Poster…' : 'Share Your Story'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={handleSaveWrappedPlaylist}
                                  className="w-full h-10 sm:h-11 rounded-full border border-white/35 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
                                >
                                  {playlistSaved ? (
                                    <Check
                                      style={{ color: currentTheme.label }}
                                      className="w-4 h-4 stroke-[2.5]"
                                    />
                                  ) : (
                                    <ListPlus className="w-4 h-4" />
                                  )}
                                  <span>
                                    {isSavingPlaylist
                                      ? 'Saving Playlist…'
                                      : playlistSaved
                                      ? 'Saved to Library'
                                      : 'Save Wrapped Playlist'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSlideDirection(-1);
                                    setCurrentSlide(0);
                                    setSlideProgress(0);
                                    setIsPaused(false);
                                  }}
                                  className="w-full h-8 text-white/75 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Replay Experience</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
