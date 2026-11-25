// Search Accelerator: Sub-millisecond client-side search engine & stream cache powered by Aura Unified Music API v1
import { resolveArtist, isArtistAliasMatch } from "./artistAliases.ts";
import { getArtistPortrait } from "./artistPortraits.ts";
import { encryptLocalCache, decryptLocalCache } from "./networkSecurityShield.ts";

export interface FastTrack {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album: string;
  albumId?: string;
  duration: number;
  provider: string;
  playbackAvailability: boolean;
  streamUrl: string;
  mimeType: string;
  images: { small: string; medium: string; large: string };
  isOriginal?: boolean;
  isSpotifyResult?: boolean;
  popularity?: number;
}

export interface FastArtist {
  id: string;
  name: string;
  image: string;
  followers?: number;
  verified?: boolean;
}

export interface InstantSearchResult {
  topResult: { type: "track" | "artist" | "album" | "playlist"; data: any } | null;
  songs: FastTrack[];
  artists: FastArtist[];
  albums: any[];
  playlists: any[];
  _settledForQuery: string;
  isInstant: boolean;
  isExactSpotifyOrder?: boolean;
}

const AURA_V1_BASE = "/api/v1";
const makeImgs = (url: string) => ({ small: url, medium: url, large: url });

// Empty seed catalog — all tracks & streams resolve live from Echo Music Engine
const SEED_CATALOG: FastTrack[] = [];

const SEED_ARTISTS: FastArtist[] = [];

const FALLBACK_TRACK_ARTWORK =
  "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80";
const resolvedArtworkCache = new Map<string, string>();
const inflightArtworkFetches = new Map<string, Promise<string>>();

function toAuraTrackIdOrQuery(track: any): string {
  const rawId = String(track?.id || "").trim();
  if (
    (rawId.startsWith("trk-") && !rawId.startsWith("trk-itunes-")) ||
    rawId.startsWith("lossless-")
  ) {
    return rawId;
  }
  const title = (track?.title || track?.name || "").trim();
  const artist = (track?.artist || "").trim();
  if (title) return `${title} ${artist}`.trim();
  return rawId;
}

// Self-healing thumbnail resolver powered by Aura Unified Music API v1
export function handleTrackImageError(imgEl: HTMLImageElement | null, track: any) {
  if (!imgEl) return;
  imgEl.onerror = null;
  imgEl.style.display = "block";

  const title = (track?.title || track?.name || "").trim();
  const artist = (track?.artist || "").trim();
  const lookupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;

  const cachedArt = resolvedArtworkCache.get(lookupKey);
  if (cachedArt && imgEl.src !== cachedArt) {
    imgEl.src = cachedArt;
    return;
  }

  if (!imgEl.src.includes("unsplash.com")) {
    imgEl.src = FALLBACK_TRACK_ARTWORK;
  }

  const auraParam = toAuraTrackIdOrQuery(track);
  if (!auraParam) return;

  let fetchPromise = inflightArtworkFetches.get(lookupKey);
  if (!fetchPromise) {
    fetchPromise = (async () => {
      try {
        const res = await fetch(
          `${AURA_V1_BASE}/track/${encodeURIComponent(auraParam)}/thumbnail?format=json`,
          { signal: AbortSignal.timeout(3500) }
        );
        if (res.ok) {
          const json = await res.json();
          const url =
            json?.data?.thumbnail?.sizes?.high ||
            json?.data?.thumbnail?.url ||
            json?.data?.thumbnail?.endpoint;
          if (url && typeof url === "string" && url.startsWith("http")) {
            resolvedArtworkCache.set(lookupKey, url);
            return url;
          }
        }
      } catch {}
      return FALLBACK_TRACK_ARTWORK;
    })().finally(() => {
      inflightArtworkFetches.delete(lookupKey);
    });
    inflightArtworkFetches.set(lookupKey, fetchPromise);
  }

  fetchPromise.then((validUrl) => {
    if (validUrl && imgEl) {
      imgEl.style.display = "block";
      imgEl.src = validUrl;
      if (track && track.images) {
        track.images.small = validUrl;
        track.images.medium = validUrl;
        track.images.large = validUrl;
      }
    }
  });
}

const STREAM_STORAGE_KEY = "spotiz_instant_stream_cache_v10";
const inflightWarmRequests = new Map<string, Promise<any>>();
const warmedAudioUrls = new Set<string>();
const preconnectedOrigins = new Set<string>();

function normalizeStreamKey(title?: string, artist?: string): string {
  const cleanT = (title || "")
    .toLowerCase()
    .replace(/\([^)]*(?:from|feat\.?|ft\.?|with|motion picture|original|soundtrack|official)[^)]*\)/gi, "")
    .replace(/\[[^\]]*(?:from|feat\.?|ft\.?|with|motion picture|original|soundtrack|official)[^\]]*\]/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  const fullA = (artist || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (cleanT.length < 2) return "";
  return `${cleanT}::${fullA}`;
}

export function forceHttpsStreamUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  return url.trim().replace(/^http:\/\//i, "https://");
}

export function toCorsProxiedStreamUrl(url: string | null | undefined): string {
  const httpsUrl = forceHttpsStreamUrl(url);
  if (!httpsUrl) return "";
  if (httpsUrl.startsWith("/api/") || httpsUrl.startsWith("youtube:") || httpsUrl.startsWith("blob:")) {
    return httpsUrl;
  }
  return `/api/playback/stream?url=${encodeURIComponent(httpsUrl)}`;
}

export function isVerifiedYouTubeStream(url: string | null | undefined): boolean {
  return typeof url === "string" && /^youtube:[A-Za-z0-9_-]{11}$/.test(url.trim());
}

export function isDirectAudioUrl(url: string | null | undefined): boolean {
  const normalized = forceHttpsStreamUrl(url);
  return (
    typeof normalized === "string" &&
    (normalized.startsWith("https://") ||
      normalized.startsWith("/api/lossless/") ||
      normalized.startsWith("/api/playback/stream?url=")) &&
    !isInvalidOrPreviewStream(normalized)
  );
}

export function isPlayableStreamUrl(url: string | null | undefined): boolean {
  const normalized = forceHttpsStreamUrl(url);
  return isDirectAudioUrl(normalized) || isVerifiedYouTubeStream(normalized);
}

export function isInvalidOrPreviewStream(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string" || url.length < 8) return true;
  if (isVerifiedYouTubeStream(url)) return false;
  if (url.startsWith("youtube:")) return true;
  const lower = url.toLowerCase();
  return (
    lower.includes("tracks.monochrome.st") ||
    lower.includes("headphonix2.vercel.app") ||
    lower.endsWith("/stream") ||
    lower.includes("/api/v1/track/") ||
    lower.includes("/api/track/") ||
    lower.includes("preview") ||
    lower.includes("scdn.co/mp3-preview") ||
    lower.includes("audio-ssl.itunes.apple.com") ||
    lower.includes("itunes.apple.com") ||
    lower.includes("apple.com/audio") ||
    (lower.includes("dzcdn.net") && lower.includes("preview"))
  );
}

export function initPersistentStreamCache(): Map<string, any> {
  if (typeof window === "undefined") return new Map();
  const win = window as any;
  if (!win.__instantStreamCacheV3) {
    Object.defineProperty(win, "__instantStreamCacheV3", {
      value: new Map<string, any>(),
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }
  const map: Map<string, any> = win.__instantStreamCacheV3;
  if (!(map as any).__spotizHydrated) {
    (map as any).__spotizHydrated = true;
    try {
      const raw = decryptLocalCache(localStorage.getItem(STREAM_STORAGE_KEY));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          for (const [k, v] of Object.entries(parsed)) {
            if (
              k &&
              !k.startsWith("::") &&
              !k.startsWith("title::") &&
              v &&
              (v as any).stream?.url &&
              !isInvalidOrPreviewStream((v as any).stream.url)
            ) {
              (v as any).stream.url = forceHttpsStreamUrl((v as any).stream.url);
              if (Array.isArray((v as any).stream.fallbackUrls)) {
                (v as any).stream.fallbackUrls = (v as any).stream.fallbackUrls.map((u: string) => forceHttpsStreamUrl(u));
              }
              map.set(k, v);
            }
          }
        }
      }
    } catch {}
  }
  return map;
}

let persistTimer: any = null;
function schedulePersistStreamCache() {
  if (typeof window === "undefined") return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const map = initPersistentStreamCache();
      const obj: Record<string, any> = {};
      const entries = Array.from(map.entries()).slice(-350);
      for (const [k, v] of entries) {
        if (
          k &&
          !k.startsWith("::") &&
          !k.startsWith("title::") &&
          v &&
          v.stream?.url &&
          !isInvalidOrPreviewStream(v.stream.url) &&
          !isVerifiedYouTubeStream(v.stream.url)
        ) {
          obj[k] = v;
        }
      }
      localStorage.setItem(STREAM_STORAGE_KEY, encryptLocalCache(JSON.stringify(obj)));
    } catch {}
  }, 400);
}

function sanitizeHighQualityFallbacks(primaryUrl: string, fallbackUrls?: string[]): { primary: string; fb: string[] } {
  const safePrimary = forceHttpsStreamUrl(primaryUrl);
  const safeFallbacks = (Array.isArray(fallbackUrls) ? fallbackUrls : []).map((u) => forceHttpsStreamUrl(u));
  const rawSet = Array.from(new Set([safePrimary, ...safeFallbacks]));
  const all = rawSet.filter(
    (u) => isDirectAudioUrl(u) && !u.includes("_96.") && !u.includes("_48.") && !u.includes("_12.")
  );
  const ytFallbacks = rawSet.filter((u) => isVerifiedYouTubeStream(u));
  // If a direct 320kbps AAC CDN URL is available, always promote it to primary for instant start & instant timeline seek.
  // Otherwise respect server's chosen safePrimary (e.g. instant verified youtube:<id> when lossless is still cold).
  const direct320 = all.find((u) => u.includes("saavncdn.com") && u.includes("_320."));
  const bestPrimary = direct320 || (isPlayableStreamUrl(safePrimary) ? safePrimary : all[0] || ytFallbacks[0] || safePrimary);
  const corsProxiedPrimary = bestPrimary.startsWith("https://") ? toCorsProxiedStreamUrl(bestPrimary) : "";
  const bestFallbacks = Array.from(
    new Set(
      [
        bestPrimary,
        ...all.filter((u) => u !== bestPrimary && !u.includes("tracks.monochrome.st") && !(u.endsWith(".flac") && all.some((x) => x.endsWith(".mp3")))),
        corsProxiedPrimary,
        ...ytFallbacks.filter((u) => u !== bestPrimary)
      ].filter(Boolean)
    )
  );
  return { primary: bestPrimary, fb: bestFallbacks };
}

export function registerResolvedStream(track: any, streamUrl: string, fallbackUrls?: string[], duration?: number) {
  const httpsStreamUrl = forceHttpsStreamUrl(streamUrl);
  if (!httpsStreamUrl || typeof httpsStreamUrl !== "string" || isInvalidOrPreviewStream(httpsStreamUrl)) return;
  const map = initPersistentStreamCache();
  const { primary, fb } = sanitizeHighQualityFallbacks(httpsStreamUrl, fallbackUrls);

  const entry = {
    stream: { url: primary, fallbackUrls: fb },
    duration: duration || track?.duration || 210,
    cachedAt: Date.now()
  };

  if (track?.id) {
    map.set(String(track.id), entry);
  }
  const title = (track?.title || "").trim();
  const artist = (track?.artist || "").trim();
  if (title && artist) {
    const exactKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    map.set(exactKey, entry);
    const fuzzyKey = normalizeStreamKey(title, artist);
    if (fuzzyKey && !fuzzyKey.startsWith("::") && !fuzzyKey.endsWith("::")) {
      map.set(fuzzyKey, entry);
    }
  }
  if (track && typeof track === "object") {
    track.streamUrl = primary;
    track.fallbackUrls = fb;
    track._verifiedOfficialStream = true;
  }
  schedulePersistStreamCache();
}

export function lookupCachedStream(track: any): { url: string; fallbackUrls: string[]; duration?: number } | null {
  if (!track) return null;
  const map = initPersistentStreamCache();
  const id = track.id ? String(track.id) : "";
  const title = (track.title || "").trim();
  const artist = (track.artist || "").trim();
  const exactKey = title && artist ? `${title.toLowerCase()}::${artist.toLowerCase()}` : "";
  const fuzzyKey = normalizeStreamKey(title, artist);

  const hit =
    (id && map.get(id)) ||
    (exactKey && map.get(exactKey)) ||
    (fuzzyKey && !fuzzyKey.startsWith("::") && !fuzzyKey.endsWith("::") && map.get(fuzzyKey));

  if (hit && hit.stream?.url && !isInvalidOrPreviewStream(hit.stream.url)) {
    const { primary, fb } = sanitizeHighQualityFallbacks(hit.stream.url, hit.stream.fallbackUrls);
    return {
      url: primary,
      fallbackUrls: fb,
      duration: hit.duration || track.duration
    };
  }

  if (
    track.streamUrl &&
    typeof track.streamUrl === "string" &&
    isPlayableStreamUrl(track.streamUrl)
  ) {
    registerResolvedStream(track, track.streamUrl, track.fallbackUrls, track.duration);
    return {
      url: track.streamUrl,
      fallbackUrls: track.fallbackUrls || [track.streamUrl],
      duration: track.duration
    };
  }

  return null;
}

export function warmAudioConnection(streamUrl: string) {
  if (typeof window === "undefined" || !streamUrl || isInvalidOrPreviewStream(streamUrl)) return;
  // Record streamUrl as warmed without firing network HEAD requests to /api/lossless/,
  // because cold lossless tracks can hold a browser socket open for 2-4s and delay click-to-play.
  try {
    if (warmedAudioUrls.size < 100) {
      warmedAudioUrls.add(streamUrl);
    }
  } catch {}
}

export function getInflightWarmPromise(track: any): Promise<string> | null {
  if (!track) return null;
  const key = normalizeStreamKey(track.title, track.artist) || String(track.id || "");
  if (!key) return null;
  return inflightWarmRequests.get(key) || null;
}

export async function warmTrackStream(track: any, warmAudioBuffer = true): Promise<string> {
  if (!track || (!track.title && !track.id)) return "";
  const existing = lookupCachedStream(track);
  if (existing && existing.url && !isInvalidOrPreviewStream(existing.url)) {
    if (warmAudioBuffer) warmAudioConnection(existing.url);
    return existing.url;
  }

  const key = normalizeStreamKey(track.title, track.artist) || String(track.id || "");
  if (!key) return "";

  const inflight = inflightWarmRequests.get(key);
  if (inflight) return inflight;

  if (!track?.title && !track?.id) return "";

  const warmPromise = (async () => {
    try {
      const res = await fetch(
        `/api/playback/resolve?id=${encodeURIComponent(track?.id || "")}&title=${encodeURIComponent(track?.title || "")}&artist=${encodeURIComponent(track?.artist || "")}&duration=${encodeURIComponent(track?.duration || 210)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (!res.ok) return existing?.url || "";
      const json = await res.json();
      const streamData = json?.data?.stream;
      if (streamData?.url && !isInvalidOrPreviewStream(streamData.url)) {
        const fallbacks = streamData.fallbackUrls || [streamData.url];
        registerResolvedStream(track, streamData.url, fallbacks, track.duration || 210);
        if (warmAudioBuffer) warmAudioConnection(streamData.url);
        return streamData.url;
      }
    } catch {}
    return existing?.url || "";
  })().finally(() => {
    inflightWarmRequests.delete(key);
  });

  inflightWarmRequests.set(key, warmPromise);
  return warmPromise;
}

export function warmTrackOnHover(track: any) {
  if (!track) return;
  warmTrackStream(track, true).catch(() => {});
}

export function warmTrackBatch(tracks: any[], maxCount = 2, warmFirstAudio = true) {
  if (!Array.isArray(tracks) || tracks.length === 0) return;
  // Cap prewarming to at most the top 2 tracks so background resolves for tracks #3-#5
  // never compete with the user clicking Play on a search result.
  const slice = tracks.slice(0, Math.min(maxCount, 2));
  for (let i = 0; i < slice.length; i++) {
    const t = slice[i];
    if (!t) continue;
    const cached = lookupCachedStream(t);
    if (cached && cached.url && !isInvalidOrPreviewStream(cached.url)) {
      if (warmFirstAudio && i === 0) {
        warmAudioConnection(cached.url);
      }
    } else {
      warmTrackStream(t, warmFirstAudio && i === 0).catch(() => {});
    }
  }
}

class SearchAccelerator {
  private catalogMap = new Map<string, FastTrack>();
  private artistMap = new Map<string, FastArtist>();
  private fastPreviewCache = new Map<string, InstantSearchResult>();

  constructor() {
    for (const t of SEED_CATALOG) {
      this.catalogMap.set(t.id, t);
      registerResolvedStream(t, t.streamUrl, [t.streamUrl], t.duration);
    }
    for (const a of SEED_ARTISTS) {
      this.artistMap.set(a.id, a);
    }
  }

  public addToCatalog(tracks: any[]) {
    if (!Array.isArray(tracks)) return;
    for (const t of tracks) {
      if (!t || !t.id || !t.title) continue;
      const id = String(t.id);
      if (t.streamUrl && !t.streamUrl.includes("scdn.co/mp3-preview")) {
        registerResolvedStream(t, t.streamUrl, t.fallbackUrls, t.duration);
      } else {
        const cached = lookupCachedStream(t);
        if (cached && cached.url) {
          t.streamUrl = cached.url;
          t.fallbackUrls = cached.fallbackUrls;
          t._verifiedOfficialStream = true;
        }
      }
      const largeImg =
        t.images?.large ||
        t.images?.medium ||
        t.images?.small ||
        t.image ||
        `${AURA_V1_BASE}/track/${encodeURIComponent(id)}/thumbnail`;
      this.catalogMap.set(id, {
        id,
        title: t.title,
        artist: t.artist || "Unknown Artist",
        artistId: t.artistId,
        album: t.album || "Single",
        albumId: t.albumId,
        duration: t.duration || 210,
        provider: t.provider || "aura_v1",
        playbackAvailability: true,
        streamUrl: t.streamUrl && !isInvalidOrPreviewStream(t.streamUrl) ? forceHttpsStreamUrl(t.streamUrl) : "",
        mimeType: t.mimeType || (id.startsWith("lossless-") ? "audio/mpeg" : "audio/mp4"),
        images: {
          small: t.images?.small || largeImg,
          medium: t.images?.medium || largeImg,
          large: largeImg
        },
        isOriginal: t.isOriginal ?? true,
        isSpotifyResult: t.isSpotifyResult ?? true,
        popularity: t.popularity || 80
      });
    }
  }

  // Only return synchronous cache hit if we already fetched full Aura v1 search results for this exact query
  public instantSearch(query: string): InstantSearchResult | null {
    const trimmed = (query || "").trim().replace(/\s+/g, " ");
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();

    const cachedPreview = this.fastPreviewCache.get(lower);
    if (cachedPreview && cachedPreview.songs.length > 0) {
      for (const s of cachedPreview.songs) {
        const hit = lookupCachedStream(s);
        if (hit && hit.url) {
          s.streamUrl = hit.url;
          (s as any).fallbackUrls = hit.fallbackUrls;
          (s as any)._verifiedOfficialStream = true;
        }
      }
      return cachedPreview;
    }

    return null;
  }

  // Direct client-side Aura API v1 search for instant live results
  public async hybridFastSearch(query: string): Promise<InstantSearchResult | null> {
    const trimmed = (query || "").trim().replace(/\s+/g, " ");
    if (!trimmed || trimmed.length < 2) return null;
    const lower = trimmed.toLowerCase();

    const syncHit = this.instantSearch(trimmed);
    if (syncHit && syncHit.songs.length >= 2) {
      warmTrackBatch(syncHit.songs, 2, true);
      return syncHit;
    }

    try {
      let rawItems: any[] = [];
      let fullSearchData: any = null;
      try {
        const win = typeof window !== "undefined" ? (window as any) : null;
        if (win) {
          win.__spotizSharedSearchJsonMap = win.__spotizSharedSearchJsonMap || new Map();
        }
        let jsonPromise = win?.__spotizSharedSearchJsonMap?.get(lower);
        if (!jsonPromise) {
          try {
            if (win?.__spotizActiveFastSearchCtrl && win?.__spotizActiveFastSearchKey !== lower) {
              win.__spotizActiveFastSearchCtrl.abort();
            }
          } catch {}
          const ctrl = new AbortController();
          const timeoutId = setTimeout(() => {
            try { ctrl.abort(); } catch {}
          }, 4500);
          if (win) {
            win.__spotizActiveFastSearchCtrl = ctrl;
            win.__spotizActiveFastSearchKey = lower;
          }
          jsonPromise = fetch(`/api/search?q=${encodeURIComponent(lower)}`, {
            signal: ctrl.signal
          })
            .then(async (res) => (res.ok ? await res.json() : null))
            .catch(() => null)
            .finally(() => {
              clearTimeout(timeoutId);
              setTimeout(() => win?.__spotizSharedSearchJsonMap?.delete(lower), 1500);
            });
          win?.__spotizSharedSearchJsonMap?.set(lower, jsonPromise);
        }
        const json = await jsonPromise;
        fullSearchData = json?.data || null;
        rawItems = Array.isArray(fullSearchData?.songs) ? fullSearchData.songs : [];
      } catch {}

      if (rawItems.length === 0) return syncHit;

      const fastSongs: FastTrack[] = [];
      const seenIds = new Set<string>();

      // Preserve the exact Echo Music InnerTube search ranking order returned by /api/search
      for (let i = 0; i < rawItems.length; i++) {
        const item = rawItems[i];
        const title = String(item.title || "").trim();
        const artist = String(item.artist || "").trim();
        if (!title || !artist) continue;

        const trackId = String(item.id || `trk-${i}`);
        if (seenIds.has(trackId)) continue;
        seenIds.add(trackId);

        const art =
          item.images?.large ||
          item.images?.medium ||
          item.images?.small ||
          item.thumbnail?.sizes?.high ||
          item.thumbnail?.url ||
          item.image ||
          `${AURA_V1_BASE}/track/${encodeURIComponent(trackId)}/thumbnail`;
        const rawStreamUrl = forceHttpsStreamUrl(
          typeof item.directSourceUrl === "string" && isPlayableStreamUrl(item.directSourceUrl)
            ? item.directSourceUrl
            : typeof item.streamUrl === "string" && isPlayableStreamUrl(item.streamUrl)
              ? item.streamUrl
              : ""
        );
        const directStream =
          rawStreamUrl && !isInvalidOrPreviewStream(rawStreamUrl) ? rawStreamUrl : "";
        const durSec = Number(item.duration || 210);

        const trackObj: FastTrack = {
          ...item,
          id: trackId,
          title,
          artist,
          artistId: String(item.artistId || `art-${encodeURIComponent(artist.toLowerCase())}`),
          album: String(item.album || "Single"),
          albumId: String(item.albumId || `alb-${i}`),
          duration: durSec,
          provider: String(item.provider || "echo_innertube"),
          playbackAvailability: true,
          streamUrl: directStream,
          mimeType: item.mimeType || (trackId.startsWith("lossless-") ? "audio/mpeg" : "audio/mp4"),
          images: item.images?.large ? item.images : makeImgs(art),
          isOriginal: i === 0,
          isSpotifyResult: true,
          popularity: Math.max(65, 98 - i * 2)
        };

        if (directStream) {
          const rawFallbacks = (Array.isArray(item.fallbackUrls) ? item.fallbackUrls : [directStream]).map((u: string) =>
            forceHttpsStreamUrl(u)
          );
          const proxiedFallback = directStream.startsWith("https://") ? toCorsProxiedStreamUrl(directStream) : "";
          const fallbacks = Array.from(new Set([...rawFallbacks, proxiedFallback].filter(Boolean)));
          trackObj.streamUrl = directStream;
          (trackObj as any).fallbackUrls = fallbacks;
          (trackObj as any)._verifiedOfficialStream = true;
          registerResolvedStream(trackObj, directStream, fallbacks, durSec);
        } else {
          const cached = lookupCachedStream(trackObj);
          if (cached && cached.url) {
            trackObj.streamUrl = forceHttpsStreamUrl(cached.url);
            (trackObj as any).fallbackUrls = cached.fallbackUrls;
            (trackObj as any)._verifiedOfficialStream = true;
          }
        }
        fastSongs.push(trackObj);
      }

      if (fastSongs.length === 0) return syncHit;

      this.addToCatalog(fastSongs);
      warmTrackBatch(fastSongs, 2, true);

      const previewResult: InstantSearchResult = {
        topResult: fullSearchData?.topResult || { type: "track", data: fastSongs[0] },
        songs: fastSongs,
        artists: Array.isArray(fullSearchData?.artists) ? fullSearchData.artists : [],
        albums: Array.isArray(fullSearchData?.albums) ? fullSearchData.albums : [],
        playlists: Array.isArray(fullSearchData?.playlists) ? fullSearchData.playlists : [],
        _settledForQuery: lower,
        isInstant: true,
        isExactSpotifyOrder: true
      };
      this.fastPreviewCache.set(lower, previewResult);
      return previewResult;
    } catch {
      return syncHit;
    }
  }
}

export const searchAccelerator = new SearchAccelerator();

// Expose globally for instant dispatch, pre-warming & self-healing thumbnails (non-enumerable for DevTools cloaking)
if (typeof window !== "undefined") {
  initPersistentStreamCache();
  const defineHidden = (prop: string, val: any) => {
    try {
      Object.defineProperty(window, prop, {
        value: val,
        enumerable: false,
        configurable: true,
        writable: true,
      });
    } catch {
      (window as any)[prop] = val;
    }
  };
  defineHidden("__spotizSearchAccelerator", searchAccelerator);
  defineHidden("__spotizInstantSearch", (q: string) => searchAccelerator.instantSearch(q));
  defineHidden("__spotizHybridFastSearch", (q: string) => searchAccelerator.hybridFastSearch(q));
  defineHidden("__spotizAddToCatalog", (tracks: any[]) => searchAccelerator.addToCatalog(tracks));
  defineHidden("__spotizHandleTrackImgError", handleTrackImageError);
  defineHidden("__spotizWarmTrack", (track: any) => warmTrackStream(track, true));
  defineHidden("__spotizGetInflightWarm", (track: any) => getInflightWarmPromise(track));
  defineHidden("__spotizWarmTrackHover", (track: any) => warmTrackOnHover(track));
  defineHidden("__spotizWarmTrackBatch", (tracks: any[], max = 2) => warmTrackBatch(tracks, max, true));
  defineHidden("__spotizLookupStreamCache", (track: any) => lookupCachedStream(track));
  defineHidden("__spotizRegisterResolvedStream", (track: any, url: string, fb?: string[], dur?: number) =>
    registerResolvedStream(track, url, fb, dur)
  );
  defineHidden("__spotizResolveArtist", resolveArtist);
  defineHidden("__spotizIsArtistAliasMatch", isArtistAliasMatch);
  defineHidden("__spotizGetArtistPortrait", getArtistPortrait);
}
