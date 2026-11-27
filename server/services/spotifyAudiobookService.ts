import ytSearch from "yt-search";
import { querySpotifyPathfinder } from "./spotifyPodcastService.ts";

// Verified Spotify Pathfinder persisted query hashes for Audiobooks & Official Chapters
const SEARCH_DESKTOP_HASH = "fcad5a3e0d5af727fb76966f06971c19cfa2275e6ff7671196753e008611873c";
const SHOW_METADATA_V2_HASH = "b475447846f37cc426add800b995a7859c169c53c72b62de6338c0c40a5dacea";
const BOOK_CHAPTERS_HASH = "8f342d1c624755901657fa65cbb80dd3bacbcca2f6d802f570ae3269d59a403e";

export const SPOTIFY_AUDIOBOOK_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;

export const DUB_LANGUAGE_MAP: Record<string, { code: string; label: string; nativeLabel: string; searchTerms: string[] }> = {
  original: { code: "original", label: "Original", nativeLabel: "Original", searchTerms: [] },
  hi: { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", searchTerms: ["Hindi", "in Hindi"] },
  en: { code: "en", label: "English", nativeLabel: "English", searchTerms: ["English", "in English"] },
  kn: { code: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ", searchTerms: ["Kannada", "in Kannada"] },
  ml: { code: "ml", label: "Malayalam", nativeLabel: "മലയാളം", searchTerms: ["Malayalam", "in Malayalam"] },
  ta: { code: "ta", label: "Tamil", nativeLabel: "தமிழ்", searchTerms: ["Tamil", "in Tamil"] },
  te: { code: "te", label: "Telugu", nativeLabel: "తెలుగు", searchTerms: ["Telugu", "in Telugu"] },
  mr: { code: "mr", label: "Marathi", nativeLabel: "मराठी", searchTerms: ["Marathi", "in Marathi"] },
  bn: { code: "bn", label: "Bengali", nativeLabel: "বাংলা", searchTerms: ["Bengali", "Bangla"] },
  es: { code: "es", label: "Spanish", nativeLabel: "Español", searchTerms: ["Spanish", "en Español", "audiolibro"] },
  fr: { code: "fr", label: "French", nativeLabel: "Français", searchTerms: ["French", "en Français", "livre audio"] },
  de: { code: "de", label: "German", nativeLabel: "Deutsch", searchTerms: ["German", "Deutsch", "Hörbuch"] },
  pt: { code: "pt", label: "Portuguese", nativeLabel: "Português", searchTerms: ["Portuguese", "Português", "audiolivro"] },
  ar: { code: "ar", label: "Arabic", nativeLabel: "العربية", searchTerms: ["Arabic", "بالعربية"] },
};

export interface SpotifyBookChapter {
  index: number;
  id: string;
  title: string;
  durationSec: number;
  startOffsetSec: number;
}

export interface SpotifyAudiobook {
  id: string;
  uri: string;
  title: string;
  authors: string[];
  narrators: string[];
  publisher: string;
  description: string;
  artworkUrl: string;
  accentColor: string;
  durationSec: number;
  publishDate: string;
  rating: { average: number; totalRatings: number } | null;
  genres: string[];
  shareUrl: string;
  isExplicit: boolean;
  chapterCount?: number;
  chapters?: SpotifyBookChapter[];
  copyrightText?: string;
  edition?: string;
  sampleDurationSec?: number;
  spotifyEditions?: Array<{ id: string; title: string; authors: string[]; artworkUrl: string; durationSec: number }>;
  moreLikeThis?: Array<{
    id: string;
    title: string;
    authors: string[];
    artworkUrl: string;
    durationSec: number;
    rating: { average: number; totalRatings: number } | null;
    accentColor: string;
  }>;
}

export interface AudiobookDiscoveryFeed {
  greatFirst: SpotifyAudiobook[];
  newTrending: SpotifyAudiobook[];
  listenBeforeWatch: SpotifyAudiobook[];
  forYou: SpotifyAudiobook[];
  featured: SpotifyAudiobook[];
  selfHelp: SpotifyAudiobook[];
  fiction: SpotifyAudiobook[];
  business: SpotifyAudiobook[];
  classics: SpotifyAudiobook[];
  totalAvailable: number;
}

export interface ResolvedAudiobookChapter {
  index: number;
  title: string;
  durationSec: number;
  streamUrl: string;
  upstreamUrl: string;
}

export interface ResolvedAudiobookStream {
  id: string;
  lang: string;
  langLabel: string;
  title: string;
  author: string;
  audioUrl: string;
  fullAudioUrl: string | null;
  directMp3Url: string | null;
  youtubeVideoId: string | null;
  youtubeStreamUrl: string | null;
  sampleAudioUrl: string | null;
  fallbackUrls: string[];
  source: "youtube" | "archive" | "librivox" | "itunes" | "spotify_sample";
  isFullBook: boolean;
  durationSec: number;
  chapters: Array<{
    index: number;
    title: string;
    durationSec: number;
    streamUrl: string;
  }>;
}

interface InternalResolvedEntry {
  publicData: ResolvedAudiobookStream;
  sampleUpstreamUrl: string | null;
  chaptersInternal: ResolvedAudiobookChapter[];
  expiresAt: number;
}

const searchCache = new Map<string, { data: { audiobooks: SpotifyAudiobook[]; totalCount: number }; expiresAt: number }>();
const detailCache = new Map<string, { data: SpotifyAudiobook; expiresAt: number }>();
const chaptersCache = new Map<string, { data: { chapters: SpotifyBookChapter[]; totalCount: number }; expiresAt: number }>();
const resolveCache = new Map<string, InternalResolvedEntry>();
const inflightResolves = new Map<string, Promise<InternalResolvedEntry | null>>();
let discoveryCache: { data: AudiobookDiscoveryFeed; expiresAt: number } | null = null;
let inflightDiscovery: Promise<AudiobookDiscoveryFeed> | null = null;

export function sanitizeAudiobookId(rawId: unknown): string | null {
  if (typeof rawId !== "string") return null;
  const cleaned = rawId
    .trim()
    .replace(/^ab_sp_/, "")
    .replace(/^spotify:show:/, "")
    .replace(/^spotify:audiobook:/, "");
  return SPOTIFY_AUDIOBOOK_ID_REGEX.test(cleaned) ? cleaned : null;
}

export function sanitizeDubLang(rawLang: unknown): string {
  const key = String(rawLang || "original").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(DUB_LANGUAGE_MAP, key) ? key : "original";
}

function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function pickBestImage(
  sources?: Array<{ url?: string; width?: number; height?: number; maxWidth?: number; maxHeight?: number }>
): string {
  if (!Array.isArray(sources) || sources.length === 0) return "";
  const valid = sources.filter((s) => isSafeHttpUrl(s?.url));
  if (valid.length === 0) return "";
  valid.sort((a, b) => (b.width || b.maxWidth || 0) - (a.width || a.maxWidth || 0));
  return valid[0].url || "";
}

function rgbToHex(r?: number, g?: number, b?: number): string {
  if (typeof r !== "number" || typeof g !== "number" || typeof b !== "number") return "";
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function extractAccentColor(data: any): string {
  const hex =
    data?.coverArt?.extractedColors?.colorDark?.hex ||
    data?.coverArt?.extractedColors?.colorRaw?.hex ||
    "";
  if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex)) {
    return hex;
  }
  const bg =
    data?.visualIdentity?.squareCoverImage?.extractedColorSet?.higherContrast?.backgroundBase ||
    data?.visualIdentity?.squareCoverImage?.extractedColorSet?.minContrast?.backgroundBase;
  if (bg && typeof bg.red === "number") {
    return rgbToHex(bg.red, bg.green, bg.blue) || "#1db954";
  }
  return "#1f2937";
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>\s*<br\s*\/?>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#8217;|&#x2019;/gi, "'")
    .replace(/&#8220;|&#8221;/gi, '"')
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function parsePeopleFromDescription(desc: string, label: "Author" | "Narrator"): string[] {
  const regex = new RegExp(`${label}\\(s\\):\\s*([^\\n]+)`, "i");
  const match = desc.match(regex);
  if (!match || !match[1]) return [];
  return match[1]
    .split(/,|&|\band\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 80);
}

function extractCopyrightAndCleanSynopsis(rawHtmlPlain: string, rawFallbackDesc: string): {
  synopsis: string;
  copyrightText: string;
} {
  const preferred = rawHtmlPlain && rawHtmlPlain.trim().length > 10 ? rawHtmlPlain : rawFallbackDesc;
  let plain = stripHtmlTags(preferred || "");
  plain = plain
    .replace(/^Author\(s\):[^\n]*\n?/im, "")
    .replace(/^Narrator\(s\):[^\n]*\n?/im, "")
    .trim();

  let copyrightText = "";
  const copyMatch = plain.match(/((?:©|\(c\)|℗|\(p\))[^\n]{4,240})$/i);
  if (copyMatch && copyMatch[1]) {
    copyrightText = copyMatch[1].trim();
    plain = plain.slice(0, copyMatch.index).trim();
  }
  return { synopsis: plain, copyrightText };
}

function normalizeSpotifyAudiobook(raw: any): SpotifyAudiobook | null {
  if (!raw || typeof raw !== "object") return null;
  const uri = String(raw.uri || "");
  const id = sanitizeAudiobookId(raw.id || uri);
  const title = String(raw.name || raw.title || "").trim();
  if (!id || !title) return null;

  const rawHtmlPlain = String(raw.htmlDescriptionPlain || "");
  const rawDescription = String(raw.description || raw.htmlDescription || "");
  const authorsArr: string[] = Array.isArray(raw.authorsV2)
    ? raw.authorsV2.map((a: any) => String(a?.name || "").trim()).filter(Boolean)
    : Array.isArray(raw.authors)
    ? raw.authors.map((a: any) => String(a?.name || a || "").trim()).filter(Boolean)
    : [];
  const authors = authorsArr.length > 0 ? authorsArr : parsePeopleFromDescription(rawDescription, "Author");

  const narratorsArr: string[] = Array.isArray(raw.narrators)
    ? raw.narrators.map((n: any) => String(n?.name || n || "").trim()).filter(Boolean)
    : [];
  const narrators = narratorsArr.length > 0 ? narratorsArr : parsePeopleFromDescription(rawDescription, "Narrator");

  const publisher = String(raw?.publisher?.name || raw?.publisher || "").trim();

  const coverSources =
    raw?.coverArt?.sources ||
    raw?.visualIdentity?.squareCoverImage?.image?.data?.sources ||
    [];
  const artworkUrl = pickBestImage(coverSources);

  const durationMs =
    Number(raw?.audiobookDuration?.totalMilliseconds) ||
    Number(raw?.duration?.totalMilliseconds) ||
    0;
  const durationSec = durationMs > 0 ? Math.round(durationMs / 1000) : 0;

  const sampleMs = Number(raw?.trailerV2?.duration?.totalMilliseconds || 0);
  const sampleDurationSec = sampleMs > 0 ? Math.round(sampleMs / 1000) : 0;

  const avg = raw?.rating?.averageRating?.average;
  const totalRatings = raw?.rating?.averageRating?.totalRatings;
  const rating =
    typeof avg === "number" && avg > 0
      ? { average: Math.round(avg * 10) / 10, totalRatings: Number(totalRatings || 0) }
      : null;

  const genres: string[] = Array.isArray(raw.genres)
    ? raw.genres
        .map((g: any) => String(g?.shortName || g?.contextualName || g?.name || "").trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];

  const publishDate = String(raw?.publishDate?.isoString || raw?.releaseDate?.isoString || "").trim();
  const shareUrl = isSafeHttpUrl(raw?.sharingInfo?.shareUrl)
    ? raw.sharingInfo.shareUrl
    : `https://open.spotify.com/show/${id}`;

  const { synopsis, copyrightText: parsedCopy } = extractCopyrightAndCleanSynopsis(
    rawHtmlPlain,
    rawDescription
  );
  const apiCopyItems: string[] = Array.isArray(raw?.copyrights?.items)
    ? raw.copyrights.items.map((c: any) => String(c?.text || "").trim()).filter(Boolean)
    : [];
  const copyrightText = apiCopyItems.length > 0 ? apiCopyItems.join(" · ") : parsedCopy;

  const editionRaw = String(raw?.edition || "");
  const edition =
    editionRaw ||
    (/\babridged\b/i.test(`${title} ${synopsis}`) && !/\bunabridged\b/i.test(`${title} ${synopsis}`)
      ? "Abridged"
      : "Unabridged");

  return {
    id,
    uri: uri || `spotify:show:${id}`,
    title,
    authors: authors.length > 0 ? authors : publisher ? [publisher] : ["Spotify Audiobook"],
    narrators,
    publisher: publisher || "Spotify Audiobooks",
    description: synopsis || stripHtmlTags(rawDescription),
    copyrightText,
    edition,
    sampleDurationSec: sampleDurationSec || undefined,
    artworkUrl,
    accentColor: extractAccentColor(raw),
    durationSec,
    publishDate,
    rating,
    genres,
    shareUrl,
    isExplicit: Boolean(raw?.contentRating?.label === "EXPLICIT" || raw?.contentRatingV2?.label === "EXPLICIT"),
  };
}

export async function getSpotifyAudiobookChapters(
  rawId: string,
  limit = 100,
  offset = 0
): Promise<{ chapters: SpotifyBookChapter[]; totalCount: number }> {
  const id = sanitizeAudiobookId(rawId);
  if (!id) return { chapters: [], totalCount: 0 };

  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit) || 100));
  const safeOffset = Math.min(500, Math.max(0, Math.floor(offset) || 0));
  const cacheKey = `${id}::${safeLimit}::${safeOffset}`;

  const cached = chaptersCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const res = await querySpotifyPathfinder("queryBookChapters", BOOK_CHAPTERS_HASH, {
    uri: `spotify:show:${id}`,
    offset: safeOffset,
    limit: safeLimit,
  });

  const chPage = res?.data?.podcastUnionV2?.chaptersV2;
  const rawItems: any[] = Array.isArray(chPage?.items) ? chPage.items : [];
  const totalCount = Number(chPage?.totalCount || rawItems.length || 0);

  let cumulativeSec = 0;
  const chapters: SpotifyBookChapter[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const d = rawItems[i]?.entity?.data || rawItems[i]?.data || rawItems[i];
    if (!d) continue;
    const chId = String(d.id || d.uri || `ch_${i}`).replace(/^spotify:episode:/, "");
    const title = String(d.name || `Chapter ${i + 1}`).trim();
    const durMs = Number(d?.duration?.totalMilliseconds || 0);
    const durationSec = durMs > 0 ? Math.round(durMs / 1000) : 0;

    chapters.push({
      index: safeOffset + i,
      id: chId,
      title,
      durationSec,
      startOffsetSec: cumulativeSec,
    });
    cumulativeSec += durationSec;
  }

  const out = { chapters, totalCount };
  if (chapters.length > 0) {
    chaptersCache.set(cacheKey, { data: out, expiresAt: Date.now() + 20 * 60 * 1000 });
  }
  return out;
}

export async function searchSpotifyAudiobooks(
  rawQuery: string,
  limit = 24,
  offset = 0
): Promise<{ audiobooks: SpotifyAudiobook[]; totalCount: number }> {
  const q = String(rawQuery || "").trim().slice(0, 150);
  if (!q) return { audiobooks: [], totalCount: 0 };

  const safeLimit = Math.min(40, Math.max(1, Math.floor(limit) || 24));
  const safeOffset = Math.min(200, Math.max(0, Math.floor(offset) || 0));
  const cacheKey = `${q.toLowerCase()}::${safeLimit}::${safeOffset}`;

  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const json = await querySpotifyPathfinder("searchDesktop", SEARCH_DESKTOP_HASH, {
    searchTerm: q,
    offset: safeOffset,
    limit: safeLimit,
    numberOfTopResults: 5,
    includeAudiobooks: true,
  });

  const rawItems: any[] = json?.data?.searchV2?.audiobooks?.items || [];
  const totalCount = Number(json?.data?.searchV2?.audiobooks?.totalCount || rawItems.length || 0);

  const seen = new Set<string>();
  const audiobooks: SpotifyAudiobook[] = [];
  for (const wrapper of rawItems) {
    const entity = wrapper?.data || wrapper;
    if (!entity || (entity.__typename && entity.__typename !== "Audiobook")) continue;
    const normalized = normalizeSpotifyAudiobook(entity);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    audiobooks.push(normalized);
  }

  const result = { audiobooks, totalCount };
  if (audiobooks.length > 0) {
    searchCache.set(cacheKey, { data: result, expiresAt: Date.now() + 5 * 60 * 1000 });
  }
  return result;
}

export async function getSpotifyAudiobookById(rawId: string): Promise<SpotifyAudiobook | null> {
  const id = sanitizeAudiobookId(rawId);
  if (!id) return null;

  const cached = detailCache.get(id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Fetch official Spotify metadata + official Spotify chapters in parallel!
  const [meta, chaptersData] = await Promise.all([
    querySpotifyPathfinder("queryShowMetadataV2", SHOW_METADATA_V2_HASH, {
      uri: `spotify:show:${id}`,
      includeContentCapabilityTrait: false,
      includeEpisodeContentRatingsV2: false,
    }),
    getSpotifyAudiobookChapters(id, 100, 0).catch(() => ({ chapters: [], totalCount: 0 })),
  ]);

  const show = meta?.data?.podcastUnionV2;
  let normalized = normalizeSpotifyAudiobook(show);

  if (!normalized) {
    const embed = await fetchSpotifyEmbedAudiobook(id);
    if (embed?.title) {
      normalized = {
        id,
        uri: `spotify:show:${id}`,
        title: embed.title,
        authors: embed.subtitle ? [embed.subtitle] : ["Spotify Audiobook"],
        narrators: [],
        publisher: embed.subtitle || "Spotify Audiobooks",
        description: "",
        artworkUrl: embed.artworkUrl || "",
        accentColor: "#1f2937",
        durationSec: embed.durationSec || 0,
        publishDate: "",
        rating: null,
        genres: [],
        shareUrl: `https://open.spotify.com/show/${id}`,
        isExplicit: false,
      };
    }
  }

  if (!normalized) return null;

  // Attach official Spotify chapters
  normalized.chapters = chaptersData.chapters;
  normalized.chapterCount = chaptersData.totalCount || chaptersData.chapters.length;
  if (!normalized.durationSec && chaptersData.chapters.length > 0) {
    const last = chaptersData.chapters[chaptersData.chapters.length - 1];
    normalized.durationSec = last.startOffsetSec + last.durationSec;
  }

  // Look up alternate Spotify editions + Spotify "More like this" recommendations in parallel (non-blocking, short timeout)
  try {
    const core = cleanBookTitleForLookup(normalized.title);
    const recQuery =
      normalized.genres[0] ||
      (normalized.authors[0] && normalized.authors[0] !== "Spotify Audiobook" ? normalized.authors[0] : core);

    const [edRes, recRes] = await Promise.all([
      core.length >= 3
        ? Promise.race([
            searchSpotifyAudiobooks(core, 8, 0),
            new Promise<null>((r) => setTimeout(() => r(null), 1300)),
          ])
        : Promise.resolve(null),
      recQuery && recQuery.length >= 2
        ? Promise.race([
            searchSpotifyAudiobooks(recQuery, 12, 0),
            new Promise<null>((r) => setTimeout(() => r(null), 1300)),
          ])
        : Promise.resolve(null),
    ]);

    if (edRes && edRes.audiobooks.length > 1) {
      normalized.spotifyEditions = edRes.audiobooks
        .filter((b) => b.id !== normalized!.id && b.durationSec > 1800)
        .slice(0, 5)
        .map((b) => ({
          id: b.id,
          title: b.title,
          authors: b.authors,
          artworkUrl: b.artworkUrl,
          durationSec: b.durationSec,
        }));
    }

    const moreSeen = new Set<string>([normalized.id]);
    const recCandidates = [
      ...(recRes?.audiobooks || []),
      ...(edRes?.audiobooks || []),
    ];
    normalized.moreLikeThis = recCandidates
      .filter((b) => {
        if (!b.id || !b.artworkUrl || moreSeen.has(b.id)) return false;
        moreSeen.add(b.id);
        return true;
      })
      .slice(0, 10)
      .map((b) => ({
        id: b.id,
        title: b.title,
        authors: b.authors,
        artworkUrl: b.artworkUrl,
        durationSec: b.durationSec,
        rating: b.rating,
        accentColor: b.accentColor,
      }));
  } catch {}

  detailCache.set(id, { data: normalized, expiresAt: Date.now() + 15 * 60 * 1000 });
  return normalized;
}

export async function getSpotifyAudiobooksDiscoveryFeed(): Promise<AudiobookDiscoveryFeed> {
  if (discoveryCache && discoveryCache.expiresAt > Date.now()) {
    return discoveryCache.data;
  }
  if (inflightDiscovery) {
    return inflightDiscovery;
  }

  inflightDiscovery = (async () => {
    const queries = {
      greatFirst: "Fourth Wing A Court of Thorns and Roses Atomic Habits The Alchemist",
      newTrending: "Freida McFadden Housemaid Twisted Love Ana Huang Onyx Storm",
      listenBeforeWatch: "The Thursday Murder Club Dune Bridgerton Harry Potter Silent Patient",
      forYou: "101 Essays That Will Change The Way You Think Little Women Psychology of Money Ikigai",
      selfHelp: "Rich Dad Poor Dad Think and Grow Rich 7 Habits Subtle Art Deep Work",
      fiction: "Agatha Christie Colleen Hoover Project Hail Mary Percy Jackson Fantasy",
      business: "Steve Jobs Shoe Dog Zero to One Elon Musk Can't Hurt Me",
      classics: "Sherlock Holmes Bhagavad Gita Pride and Prejudice Art of War Meditations",
    };

    const [gf, nt, lbw, fy, sh, fic, biz, cls] = await Promise.all([
      searchSpotifyAudiobooks(queries.greatFirst, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.newTrending, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.listenBeforeWatch, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.forYou, 16, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.selfHelp, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.fiction, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.business, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
      searchSpotifyAudiobooks(queries.classics, 14, 0).catch(() => ({ audiobooks: [], totalCount: 0 })),
    ]);

    const dedupe = (items: SpotifyAudiobook[], max: number, excludeIds?: Set<string>) => {
      const seen = new Set<string>();
      const out: SpotifyAudiobook[] = [];
      for (const b of items) {
        if (!b.id || !b.artworkUrl || seen.has(b.id)) continue;
        if (excludeIds && excludeIds.has(b.id)) continue;
        seen.add(b.id);
        out.push(b);
        if (out.length >= max) break;
      }
      return out;
    };

    const greatFirst = dedupe(gf.audiobooks, 14);
    const usedTop = new Set(greatFirst.map((b) => b.id));

    const newTrending = dedupe(nt.audiobooks, 12, usedTop);
    newTrending.forEach((b) => usedTop.add(b.id));

    const listenBeforeWatch = dedupe(lbw.audiobooks, 12, usedTop);
    listenBeforeWatch.forEach((b) => usedTop.add(b.id));

    const forYou = dedupe([...fy.audiobooks, ...sh.audiobooks.slice(0, 6), ...cls.audiobooks.slice(0, 4)], 14, usedTop);

    const featured = dedupe([...greatFirst, ...forYou, ...newTrending], 16);
    const featuredIds = new Set(greatFirst.slice(0, 6).map((b) => b.id));

    const selfHelp = dedupe(sh.audiobooks, 14, featuredIds);
    const fiction = dedupe([...fic.audiobooks, ...newTrending], 14, featuredIds);
    const business = dedupe(biz.audiobooks, 14, featuredIds);
    const classics = dedupe(cls.audiobooks, 14, featuredIds);

    const allUnique = new Set<string>([
      ...greatFirst.map((b) => b.id),
      ...newTrending.map((b) => b.id),
      ...listenBeforeWatch.map((b) => b.id),
      ...forYou.map((b) => b.id),
      ...selfHelp.map((b) => b.id),
      ...fiction.map((b) => b.id),
      ...business.map((b) => b.id),
      ...classics.map((b) => b.id),
    ]);

    const feed: AudiobookDiscoveryFeed = {
      greatFirst: greatFirst.length > 0 ? greatFirst : featured.slice(0, 10),
      newTrending: newTrending.length > 0 ? newTrending : fiction.slice(0, 8),
      listenBeforeWatch: listenBeforeWatch.length > 0 ? listenBeforeWatch : fiction.slice(0, 8),
      forYou: forYou.length > 0 ? forYou : featured.slice(0, 10),
      featured,
      selfHelp: selfHelp.length > 0 ? selfHelp : featured.slice(0, 8),
      fiction,
      business,
      classics,
      totalAvailable: allUnique.size,
    };

    if (allUnique.size > 0) {
      discoveryCache = { data: feed, expiresAt: Date.now() + 15 * 60 * 1000 };
      // Silently pre-warm top 8 featured audiobooks in background so clicking Play is 0ms instant!
      void prewarmTopAudiobooks(featured.slice(0, 8));
    }
    return feed;
  })().finally(() => {
    inflightDiscovery = null;
  });

  return inflightDiscovery;
}

async function prewarmTopAudiobooks(books: SpotifyAudiobook[]): Promise<void> {
  // Warm 2 at a time so server stays snappy
  for (let i = 0; i < books.length; i += 2) {
    const batch = books.slice(i, i + 2);
    await Promise.all(
      batch.map((b) =>
        resolveInternal(b.id, {
          title: b.title,
          author: b.authors[0] || "",
          duration: b.durationSec,
          lang: "original",
        }).catch(() => null)
      )
    );
  }
}

async function fetchSpotifyEmbedAudiobook(id: string): Promise<{
  title: string;
  subtitle: string;
  artworkUrl: string;
  durationSec: number;
  sampleUrl: string | null;
} | null> {
  try {
    const res = await fetch(`https://open.spotify.com/embed/show/${encodeURIComponent(id)}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
    if (!match?.[1]) return null;
    const nextData = JSON.parse(match[1]);
    const stateData = nextData?.props?.pageProps?.state?.data;
    const entity = stateData?.entity;
    const audioFile = stateData?.defaultAudioFileObject;

    const rawSample = audioFile?.passthroughUrl || entity?.audioPreview?.url || null;
    const sampleUrl = isSafeHttpUrl(rawSample) ? rawSample : null;
    const coverSources = entity?.visualIdentity?.image || entity?.relatedEntityCoverArt || [];
    const artworkUrl = pickBestImage(coverSources);
    const durationMs = Number(entity?.duration || 0);

    return {
      title: String(entity?.title || entity?.name || "").trim(),
      subtitle: String(entity?.subtitle || "").trim(),
      artworkUrl,
      durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : 0,
      sampleUrl,
    };
  } catch {
    return null;
  }
}

function cleanBookTitleForLookup(rawTitle: string): string {
  return rawTitle
    .split(/[:|–—]/)[0]
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(
      /\b(the\s+complete|complete|collection|volume\s*\d*|vol\.?\s*\d*|edition|anniversary|unabridged|abridged|audiobook|audio\s*book|book\s*\d+|box\s*set|series|illustrated|original|bestseller|million-copy)\b/gi,
      " "
    )
    .replace(/[^a-zA-Z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        ![
          "the",
          "and",
          "for",
          "with",
          "audiobook",
          "book",
          "by",
          "of",
          "in",
          "to",
          "a",
          "an",
          "full",
          "complete",
          "collection",
        ].includes(w)
    );
}

function titleMatchScore(candidate: string, targetTitle: string, targetAuthor: string): number {
  const candLower = candidate.toLowerCase();
  const titleTokens = tokenize(targetTitle);
  if (titleTokens.length === 0) return 0;

  let matched = 0;
  for (const tok of titleTokens) {
    if (candLower.includes(tok)) matched++;
  }
  const ratio = matched / titleTokens.length;
  // Require at least 50% core title words (or >= 2 matching words for long titles)
  if (ratio < 0.5 && matched < 2) return 0;

  let score = ratio * 100 + Math.min(20, matched * 6);
  const authorTokens = tokenize(targetAuthor);
  for (const aTok of authorTokens) {
    if (candLower.includes(aTok)) score += 16;
  }
  if (/\bsummary\b|\breview\b|\btrailer\b|\bteaser\b|\bpreview\b|\breaction\b|\bshort\b/i.test(candLower)) {
    score -= 40;
  }
  return score;
}

function parseArchiveLength(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return Math.round(val);
  const str = String(val || "").trim();
  if (!str) return 0;
  if (/^\d+(\.\d+)?$/.test(str)) return Math.round(parseFloat(str));
  const parts = str.split(":").map((p) => parseFloat(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  return 0;
}

async function resolveFromYouTubeAudiobookMulti(
  cleanTitle: string,
  author: string,
  targetDurationSec: number,
  lang: string
): Promise<Array<{ videoId: string; title: string; durationSec: number }>> {
  try {
    const langMeta = DUB_LANGUAGE_MAP[lang] || DUB_LANGUAGE_MAP.original;
    const isDub = lang !== "original";
    const langTag = isDub ? langMeta.searchTerms[0] : "";

    const primaryQuery = isDub
      ? `${cleanTitle} ${author} full audiobook in ${langTag}`.trim()
      : `${cleanTitle} ${author} full audiobook`.trim();

    const secondaryQuery = isDub
      ? `${cleanTitle} ${langTag} audiobook`.trim()
      : `${cleanTitle} full audiobook`.trim();

    const runSearch = async (q: string): Promise<any[]> => {
      try {
        const res = await Promise.race([
          ytSearch(q),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1900)),
        ]);
        return Array.isArray((res as any)?.videos) ? (res as any).videos : [];
      } catch {
        return [];
      }
    };

    let videos = await runSearch(primaryQuery);
    if (videos.length === 0 || (isDub && videos.filter((v) => Number(v.seconds || 0) >= 600).length === 0)) {
      const more = await runSearch(secondaryQuery);
      videos = [...videos, ...more];
    }
    if (videos.length === 0) return [];

    const seen = new Set<string>();
    const scored = videos
      .filter((v) => {
        if (typeof v?.videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) return false;
        if (seen.has(v.videoId)) return false;
        seen.add(v.videoId);
        return true;
      })
      .map((v) => {
        const vTitle = String(v.title || "");
        const vLower = vTitle.toLowerCase();
        const vSec = Number(v.seconds || 0);
        let score = titleMatchScore(`${vTitle} ${v?.author?.name || ""}`, cleanTitle, author);
        if (score <= 0) return { v, score: 0, vSec };

        if (/full\s*audiobook|complete\s*audiobook|unabridged|full\s*book/i.test(vTitle)) score += 30;
        if (isDub) {
          const matchesLang = langMeta.searchTerms.some((t) => vLower.includes(t.toLowerCase()));
          score += matchesLang ? 45 : -30;
        }

        if (vSec >= 3600) score += 40; // 1h+ full audiobook
        else if (vSec >= 1800) score += 28; // 30m+
        else if (vSec >= 600) score += 12; // 10m+
        else if (vSec > 0 && vSec < 180) score -= 50;

        if (targetDurationSec > 600 && vSec > 300) {
          const ratio = Math.min(vSec, targetDurationSec) / Math.max(vSec, targetDurationSec);
          score += Math.round(ratio * 40);
        }
        return { v, score, vSec };
      })
      .filter((x) => x.score >= 40 && x.vSec >= 180)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return scored.map((x) => ({
      videoId: x.v.videoId,
      title: String(x.v.title || cleanTitle),
      durationSec: x.vSec,
    }));
  } catch {
    return [];
  }
}

async function resolveFromLibriVoxFast(
  spotifyId: string,
  cleanTitle: string,
  author: string
): Promise<{ chapters: ResolvedAudiobookChapter[]; totalDurationSec: number } | null> {
  try {
    const url = `https://librivox.org/api/feed/audiobooks/?title=${encodeURIComponent(
      `^${cleanTitle}`
    )}&extended=1&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": "HeadPhonix/2.5" },
      signal: AbortSignal.timeout(1700),
    });
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    const books: any[] = Array.isArray(json?.books) ? json.books : [];
    if (books.length === 0) return null;

    const best = books
      .map((b) => {
        const bAuthors = Array.isArray(b.authors)
          ? b.authors.map((a: any) => `${a.first_name || ""} ${a.last_name || ""}`).join(" ")
          : "";
        return {
          book: b,
          score: titleMatchScore(`${b.title || ""} ${bAuthors}`, cleanTitle, author),
        };
      })
      .filter((x) => x.score >= 55 && Array.isArray(x.book?.sections) && x.book.sections.length > 0)
      .sort((a, b) => b.score - a.score)[0];

    if (!best) return null;

    const sections: any[] = best.book.sections
      .filter((s: any) => isSafeHttpUrl(s?.listen_url))
      .slice(0, 80);
    if (sections.length === 0) return null;

    const chapters: ResolvedAudiobookChapter[] = sections.map((s, idx) => ({
      index: idx,
      title: String(s.title || `Chapter ${idx + 1}`).trim(),
      durationSec: Number(s.playtime || 0) || 0,
      streamUrl: `/api/audiobooks/${encodeURIComponent(spotifyId)}/stream?mode=full&ch=${idx}`,
      upstreamUrl: String(s.listen_url),
    }));

    const totalDurationSec = chapters.reduce((acc, c) => acc + c.durationSec, 0);
    return { chapters, totalDurationSec };
  } catch {
    return null;
  }
}

async function resolveFromArchiveOrgFast(
  spotifyId: string,
  cleanTitle: string,
  author: string
): Promise<{ chapters: ResolvedAudiobookChapter[]; totalDurationSec: number } | null> {
  try {
    const safeTitleQuery = cleanTitle.replace(/["():]/g, " ").trim();
    if (safeTitleQuery.length < 2) return null;

    const q = `title:("${safeTitleQuery}") AND mediatype:(audio)`;
    const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
      q
    )}&fl[]=identifier,title,creator&rows=5&output=json`;

    const res = await fetch(searchUrl, {
      headers: { "User-Agent": "HeadPhonix/2.5" },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    const docs: any[] = json?.response?.docs || [];
    if (docs.length === 0) return null;

    const best = docs
      .map((d) => ({
        identifier: String(d?.identifier || "").trim(),
        score: titleMatchScore(
          `${d?.title || ""} ${Array.isArray(d?.creator) ? d.creator.join(" ") : d?.creator || ""}`,
          cleanTitle,
          author
        ),
      }))
      .filter((d) => d.identifier && /^[A-Za-z0-9._-]+$/.test(d.identifier) && d.score >= 55)
      .sort((a, b) => b.score - a.score)[0];

    if (!best) return null;

    const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(best.identifier)}`, {
      headers: { "User-Agent": "HeadPhonix/2.5" },
      signal: AbortSignal.timeout(1500),
    }).catch(() => null);
    if (!metaRes || !metaRes.ok) return null;
    const meta: any = await metaRes.json().catch(() => null);
    if (meta?.is_dark || meta?.metadata?.["access-restricted-item"] === "true") return null;

    const files: any[] = Array.isArray(meta?.files) ? meta.files : [];
    const audioFiles = files.filter((f) => {
      const name = String(f?.name || "");
      const size = Number(f?.size || 0);
      const isPrivate = f?.private === "true" || f?.private === true;
      return !isPrivate && /\.(mp3|m4a|m4b)$/i.test(name) && !/_64kb\.mp3$/i.test(name) && size > 500_000;
    });
    if (audioFiles.length === 0) return null;

    audioFiles.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true, sensitivity: "base" })
    );

    const selected = audioFiles.slice(0, 60);
    const chapters: ResolvedAudiobookChapter[] = selected.map((f, idx) => {
      const fileName = String(f.name);
      const encodedFile = fileName
        .split("/")
        .map((seg) => encodeURIComponent(seg))
        .join("/");
      const upstreamUrl = `https://archive.org/download/${encodeURIComponent(best.identifier)}/${encodedFile}`;
      const rawLabel = String(f.title || fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")).trim();
      return {
        index: idx,
        title: selected.length === 1 ? cleanTitle : rawLabel || `Chapter ${idx + 1}`,
        durationSec: parseArchiveLength(f.length),
        streamUrl: `/api/audiobooks/${encodeURIComponent(spotifyId)}/stream?mode=full&ch=${idx}`,
        upstreamUrl,
      };
    });

    const totalDurationSec = chapters.reduce((acc, c) => acc + c.durationSec, 0);
    return { chapters, totalDurationSec };
  } catch {
    return null;
  }
}

async function resolveInternal(
  rawId: string,
  hints?: { title?: string; author?: string; duration?: number; lang?: string }
): Promise<InternalResolvedEntry | null> {
  const id = sanitizeAudiobookId(rawId);
  if (!id) return null;

  const lang = sanitizeDubLang(hints?.lang);
  const cacheKey = `${id}::${lang}`;

  const cached = resolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const inflight = inflightResolves.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async (): Promise<InternalResolvedEntry | null> => {
    const [embed, bookMeta] = await Promise.all([
      fetchSpotifyEmbedAudiobook(id),
      hints?.title ? Promise.resolve(null) : getSpotifyAudiobookById(id),
    ]);

    const title = String(hints?.title || bookMeta?.title || embed?.title || "").trim();
    const author = String(hints?.author || bookMeta?.authors?.[0] || embed?.subtitle || "").trim();
    const durationHint = Number(hints?.duration || bookMeta?.durationSec || embed?.durationSec || 0);
    const sampleUpstreamUrl = embed?.sampleUrl || null;
    const cleanTitle = cleanBookTitleForLookup(title);

    let chaptersInternal: ResolvedAudiobookChapter[] = [];
    let ytMatches: Array<{ videoId: string; title: string; durationSec: number }> = [];
    let directSource: "librivox" | "archive" | null = null;
    let directDurationSec = 0;

    if (cleanTitle.length >= 2) {
      // Fast parallel resolution capped at ~2s total!
      if (lang !== "original") {
        // Dubbed language mode: fast YouTube multi-match in chosen language
        ytMatches = await resolveFromYouTubeAudiobookMulti(cleanTitle, author, durationHint, lang);
      } else {
        const [ytRes, libriRes, archRes] = await Promise.all([
          resolveFromYouTubeAudiobookMulti(cleanTitle, author, durationHint, "original"),
          resolveFromLibriVoxFast(id, cleanTitle, author),
          resolveFromArchiveOrgFast(id, cleanTitle, author),
        ]);
        ytMatches = ytRes;
        if (libriRes && libriRes.chapters.length > 0) {
          chaptersInternal = libriRes.chapters;
          directSource = "librivox";
          directDurationSec = libriRes.totalDurationSec;
        } else if (archRes && archRes.chapters.length > 0) {
          chaptersInternal = archRes.chapters;
          directSource = "archive";
          directDurationSec = archRes.totalDurationSec;
        }
      }
    }

    const ytUrls = ytMatches.map((m) => `youtube:${m.videoId}`);
    const youtubeVideoId = ytMatches[0]?.videoId || null;
    const youtubeStreamUrl = ytUrls[0] || null;
    const directMp3Url = chaptersInternal.length > 0 ? chaptersInternal[0].streamUrl : null;
    const sampleAudioUrl = sampleUpstreamUrl
      ? `/api/audiobooks/${encodeURIComponent(id)}/stream?mode=sample`
      : null;

    // Fast-Start Primary Stream Selection:
    // 1. Prefer YouTube full audiobook (starts in <0.8s in browser, zero 800MB MP3 buffering, instant chapter seeking!)
    //    unless LibriVox returned fast multi-chapter public-domain MP3s and YouTube didn't match.
    // 2. Fallback to Direct MP3 (LibriVox / Archive) -> Secondary YouTube matches -> Official Spotify Sample.
    let primaryAudioUrl: string | null = null;
    let source: ResolvedAudiobookStream["source"] = "spotify_sample";
    let resolvedDuration = durationHint;

    if (youtubeStreamUrl) {
      primaryAudioUrl = youtubeStreamUrl;
      source = "youtube";
      if (ytMatches[0]?.durationSec > 0) {
        resolvedDuration = durationHint > 0 ? durationHint : ytMatches[0].durationSec;
      }
    } else if (directMp3Url && directSource) {
      primaryAudioUrl = directMp3Url;
      source = directSource;
      if (directDurationSec > 0) resolvedDuration = directDurationSec;
    } else if (sampleAudioUrl) {
      primaryAudioUrl = sampleAudioUrl;
      source = "spotify_sample";
    }

    if (!primaryAudioUrl) return null;

    const fallbackUrls = Array.from(
      new Set([primaryAudioUrl, ...ytUrls, directMp3Url, sampleAudioUrl].filter((u): u is string => Boolean(u)))
    );

    const langMeta = DUB_LANGUAGE_MAP[lang] || DUB_LANGUAGE_MAP.original;

    const entry: InternalResolvedEntry = {
      publicData: {
        id,
        lang,
        langLabel: langMeta.label,
        title: title || "Spotify Audiobook",
        author: author || "Spotify Audiobooks",
        audioUrl: primaryAudioUrl,
        fullAudioUrl: youtubeStreamUrl || directMp3Url,
        directMp3Url,
        youtubeVideoId,
        youtubeStreamUrl,
        sampleAudioUrl,
        fallbackUrls,
        source,
        isFullBook: Boolean(youtubeStreamUrl || directMp3Url),
        durationSec: resolvedDuration,
        chapters: chaptersInternal.map((c) => ({
          index: c.index,
          title: c.title,
          durationSec: c.durationSec,
          streamUrl: c.streamUrl,
        })),
      },
      sampleUpstreamUrl,
      chaptersInternal,
      expiresAt: Date.now() + 25 * 60 * 1000,
    };

    resolveCache.set(cacheKey, entry);
    return entry;
  })().finally(() => {
    inflightResolves.delete(cacheKey);
  });

  inflightResolves.set(cacheKey, promise);
  return promise;
}

export async function resolveSpotifyAudiobookStream(
  rawId: string,
  hints?: { title?: string; author?: string; duration?: number; lang?: string }
): Promise<ResolvedAudiobookStream | null> {
  const entry = await resolveInternal(rawId, hints);
  return entry ? entry.publicData : null;
}

export async function getAudiobookStreamUpstreamUrl(
  rawId: string,
  mode: "full" | "sample",
  chapterIndex = 0
): Promise<string | null> {
  const id = sanitizeAudiobookId(rawId);
  if (!id) return null;

  let entry = resolveCache.get(`${id}::original`);
  if (!entry || entry.expiresAt <= Date.now()) {
    entry = (await resolveInternal(id, { lang: "original" })) || undefined;
  }
  if (!entry) return null;

  if (mode === "sample") {
    return entry.sampleUpstreamUrl && isSafeHttpUrl(entry.sampleUpstreamUrl)
      ? entry.sampleUpstreamUrl
      : null;
  }

  const safeIdx = Math.max(0, Math.min(entry.chaptersInternal.length - 1, Math.floor(chapterIndex) || 0));
  const chapterUrl = entry.chaptersInternal[safeIdx]?.upstreamUrl;
  if (chapterUrl && isSafeHttpUrl(chapterUrl)) {
    return chapterUrl;
  }

  return entry.sampleUpstreamUrl && isSafeHttpUrl(entry.sampleUpstreamUrl)
    ? entry.sampleUpstreamUrl
    : null;
}

export interface ResolvedDubbedEpisode {
  id: string;
  lang: string;
  langLabel: string;
  title: string;
  audioUrl: string;
  youtubeVideoId: string;
  fallbackUrls: string[];
  durationSec: number;
}

const episodeDubCache = new Map<string, { data: ResolvedDubbedEpisode | null; expiresAt: number }>();

export async function resolveDubbedPodcastEpisode(
  rawId: string,
  rawTitle: string,
  rawShowTitle: string,
  rawLang: string
): Promise<ResolvedDubbedEpisode | null> {
  const id = sanitizeAudiobookId(rawId);
  const lang = sanitizeDubLang(rawLang);
  if (!id || lang === "original") return null;

  const title = cleanBookTitleForLookup(String(rawTitle || "").slice(0, 160));
  const showTitle = cleanBookTitleForLookup(String(rawShowTitle || "").slice(0, 100));
  if (title.length < 2) return null;

  const cacheKey = `${id}::${lang}`;
  const cached = episodeDubCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const langMeta = DUB_LANGUAGE_MAP[lang];
  const langTag = langMeta.searchTerms[0] || langMeta.label;
  const query = `${title} ${showTitle} ${langTag} podcast`.trim();

  try {
    const res = await Promise.race([
      ytSearch(query),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);
    const videos: any[] = Array.isArray((res as any)?.videos) ? (res as any).videos : [];
    const seen = new Set<string>();
    const matches = videos
      .filter((v) => {
        if (typeof v?.videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(v.videoId)) return false;
        if (seen.has(v.videoId)) return false;
        seen.add(v.videoId);
        return true;
      })
      .map((v) => {
        const vTitle = String(v.title || "");
        const vLower = vTitle.toLowerCase();
        const vSec = Number(v.seconds || 0);
        let score = titleMatchScore(`${vTitle} ${v?.author?.name || ""}`, title, showTitle);
        if (score <= 0) return { v, score: 0, vSec };
        const hasLang = langMeta.searchTerms.some((t) => vLower.includes(t.toLowerCase()));
        score += hasLang ? 50 : -45;
        if (vSec >= 600) score += 20;
        else if (vSec < 120) score -= 40;
        return { v, score, vSec };
      })
      .filter((x) => x.score >= 55 && x.vSec >= 120)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    if (matches.length === 0) {
      episodeDubCache.set(cacheKey, { data: null, expiresAt: Date.now() + 10 * 60 * 1000 });
      return null;
    }

    const urls = matches.map((m) => `youtube:${m.v.videoId}`);
    const out: ResolvedDubbedEpisode = {
      id,
      lang,
      langLabel: langMeta.label,
      title: String(matches[0].v.title || rawTitle),
      audioUrl: urls[0],
      youtubeVideoId: matches[0].v.videoId,
      fallbackUrls: urls,
      durationSec: matches[0].vSec,
    };
    episodeDubCache.set(cacheKey, { data: out, expiresAt: Date.now() + 20 * 60 * 1000 });
    return out;
  } catch {
    return null;
  }
}

