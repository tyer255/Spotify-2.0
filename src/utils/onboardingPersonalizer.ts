// Personalized First-Time Onboarding Storage, Real Artist Discovery & 90/10 Recommendation Engine
// Strictly reuses existing HeadPhonix backend endpoints (/api/home, /api/search, /api/artist/:id) without modifying backend logic.

export const ONBOARDING_COMPLETED_KEY = "headphonix_onboarding_completed_v1";
export const ONBOARDING_PROFILE_KEY = "headphonix_onboarding_profile_v1";
export const PERSONALIZED_HOME_CACHE_KEY = "headphonix_personalized_home_v1";

export interface OnboardingArtist {
  id: string;
  name: string;
  image: string;
  followers?: number;
  monthlyListeners?: number;
  genres?: string[];
  verified?: boolean;
}

export interface OnboardingProfile {
  name: string;
  artists: OnboardingArtist[];
  artistIds: string[];
  completedAt: number;
}

export interface PersonalizedHomeBundle {
  version: 1;
  generatedAt: number;
  userName: string;
  selectedArtists: OnboardingArtist[];
  relatedArtists: OnboardingArtist[];
  startListening: any[];
  recommendedForToday: any[];
  becauseYouListenToArtist: OnboardingArtist | null;
  becauseYouListenToTracks: any[];
  personalizedAlbums: any[];
  discoveryTrending: any[];
  heroTracks: any[];
}

// Graceful in-memory fallback when browser storage is blocked or full (private browsing / strict iframe)
const memoryStorage = new Map<string, string>();

const DISPOSABLE_CACHE_KEYS = [
  "spotiz_home_feed",
  "spotiz_instant_stream_cache_v10",
  "spotiz_instant_stream_cache_v9",
  "spotiz_instant_stream_cache_v8",
  "spotiz_instant_stream_cache_v7",
  "spotiz_instant_stream_cache_v6",
  "spotiz_instant_stream_cache_v5",
  "spotiz_instant_stream_cache_v4",
  "spotiz_instant_stream_cache_v3",
  "spotiz_instant_stream_cache_v2",
  "spotify_instant_stream_cache",
];

// Lightweight IndexedDB backup so personalization survives even aggressive localStorage quota pressure
const IDB_NAME = "headphonix_personalization_idb";
const IDB_STORE = "kv";
const IDB_VERSION = 1;

function openPersonalizationIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        } catch {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: any): Promise<void> {
  const db = await openPersonalizationIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet<T = any>(key: string): Promise<T | null> {
  const db = await openPersonalizationIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openPersonalizationIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearPersonalizationIdb(): void {
  void idbDelete(ONBOARDING_PROFILE_KEY);
  void idbDelete(PERSONALIZED_HOME_CACHE_KEY);
  void idbDelete(ONBOARDING_COMPLETED_KEY);
}

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // ignore storage access error
  }
  return memoryStorage.has(key) ? memoryStorage.get(key)! : null;
}

export function safeStorageSet(key: string, value: string, isCritical = false): boolean {
  memoryStorage.set(key, value);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // If quota exceeded on a critical onboarding key, evict disposable stream/feed caches and retry once
    if (isCritical && typeof window !== "undefined" && window.localStorage) {
      try {
        for (const k of DISPOSABLE_CACHE_KEYS) {
          try {
            window.localStorage.removeItem(k);
          } catch {}
        }
        window.localStorage.setItem(key, value);
        return true;
      } catch {
        // still failed — IndexedDB & memory fallback will handle it
      }
    }
  }
  return false;
}

export function safeStorageRemove(key: string): void {
  memoryStorage.delete(key);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function isOnboardingCompleted(): boolean {
  return safeStorageGet(ONBOARDING_COMPLETED_KEY) === "true";
}

export function getOnboardingProfile(): OnboardingProfile | null {
  const raw = safeStorageGet(ONBOARDING_PROFILE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === "string" && parsed.name.trim()) {
      return {
        name: parsed.name.trim(),
        artists: Array.isArray(parsed.artists) ? parsed.artists : [],
        artistIds: Array.isArray(parsed.artistIds)
          ? parsed.artistIds
          : Array.isArray(parsed.artists)
          ? parsed.artists.map((a: any) => a?.id).filter(Boolean)
          : [],
        completedAt: Number(parsed.completedAt) || Date.now(),
      };
    }
  } catch {
    // ignore malformed profile
  }
  return null;
}

function isPopulatedBundle(bundle: any): bundle is PersonalizedHomeBundle {
  return Boolean(
    bundle &&
      bundle.version === 1 &&
      Array.isArray(bundle.selectedArtists) &&
      bundle.selectedArtists.length > 0 &&
      ((Array.isArray(bundle.startListening) && bundle.startListening.length > 0) ||
        (Array.isArray(bundle.recommendedForToday) && bundle.recommendedForToday.length > 0) ||
        (Array.isArray(bundle.heroTracks) && bundle.heroTracks.length > 0))
  );
}

export function getStoredPersonalizedHome(): PersonalizedHomeBundle | null {
  if (typeof window !== "undefined" && (window as any).__headphonixPersonalizedHome) {
    return (window as any).__headphonixPersonalizedHome as PersonalizedHomeBundle;
  }
  const raw = safeStorageGet(PERSONALIZED_HOME_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 1) {
      const sanitized = buildCompactBundle(parsed);
      if (typeof window !== "undefined") {
        (window as any).__headphonixPersonalizedHome = sanitized;
      }
      return sanitized;
    }
  } catch {
    // ignore
  }
  return null;
}

// Strip heavy redundant stream arrays & nested track lists so the full personalized home fits in ~18-25KB
function shrinkTrackForStorage(t: any): any {
  if (!t || !t.id || !t.title) return null;
  const imgLarge = t.images?.large || t.images?.medium || t.images?.small || t.artworkUrl || t.image || "";
  const imgMed = t.images?.medium || imgLarge;
  const imgSmall = t.images?.small || imgMed;
  const compact: any = {
    id: String(t.id),
    title: String(t.title),
    artist: String(t.artist || "Unknown Artist"),
    album: String(t.album || t.title),
    duration: Number(t.duration) || 0,
    images: {
      small: imgSmall,
      medium: imgMed,
      large: imgLarge,
    },
    provider: t.provider || "echo_320kbps_saavn",
    playbackAvailability: t.playbackAvailability !== false,
    spotifyId: String(t.spotifyId || t.id),
  };
  if (t.artistId) compact.artistId = String(t.artistId);
  if (t.albumId) compact.albumId = String(t.albumId);
  if (t.color) compact.color = String(t.color);
  if (t.explicit) compact.explicit = true;
  if (t.mimeType) compact.mimeType = String(t.mimeType);
  if (t.spotifyUri) compact.spotifyUri = String(t.spotifyUri);
  if (typeof t.streamUrl === "string" && t.streamUrl.length > 0 && t.streamUrl.length <= 220) {
    compact.streamUrl = t.streamUrl;
  }
  return compact;
}

function shrinkAlbumForStorage(a: any): any {
  if (!a || !a.id) return null;
  const title = String(a.title || a.name || "").trim();
  if (!title) return null;
  const imgLarge = a.images?.large || a.images?.medium || a.images?.small || a.image || a.cover || "";
  const compact: any = {
    id: String(a.id),
    title,
    name: title,
    artist: String(a.artist || ""),
    image: imgLarge,
    images: {
      small: a.images?.small || imgLarge,
      medium: a.images?.medium || imgLarge,
      large: imgLarge,
    },
  };
  if (a.artistId) compact.artistId = String(a.artistId);
  if (a.year || a.releaseYear) compact.year = a.year || a.releaseYear;
  if (a.type) compact.type = String(a.type);
  return compact;
}

function shrinkArtistForStorage(a: any): OnboardingArtist | null {
  if (!a || !a.name) return null;
  const name = String(a.name).trim();
  if (!name) return null;
  const id = String(a.id || `art-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`).trim();
  return {
    id,
    name,
    image: String(a.image || ""),
    followers: Number(a.followers) || 0,
    monthlyListeners: Number(a.monthlyListeners) || 0,
    genres: Array.isArray(a.genres) ? a.genres.slice(0, 3) : undefined,
    verified: a.verified ?? true,
  };
}

export function buildCompactBundle(bundle: PersonalizedHomeBundle): PersonalizedHomeBundle {
  return {
    version: 1,
    generatedAt: Number(bundle?.generatedAt) || Date.now(),
    userName: String(bundle?.userName || "").trim(),
    selectedArtists: (Array.isArray(bundle?.selectedArtists) ? bundle.selectedArtists : [])
      .slice(0, 15)
      .map(shrinkArtistForStorage)
      .filter((a): a is OnboardingArtist => Boolean(a)),
    relatedArtists: (Array.isArray(bundle?.relatedArtists) ? bundle.relatedArtists : [])
      .slice(0, 8)
      .map(shrinkArtistForStorage)
      .filter((a): a is OnboardingArtist => Boolean(a)),
    startListening: (Array.isArray(bundle?.startListening) ? bundle.startListening : [])
      .slice(0, 10)
      .map(shrinkTrackForStorage)
      .filter(Boolean),
    recommendedForToday: (Array.isArray(bundle?.recommendedForToday) ? bundle.recommendedForToday : [])
      .slice(0, 14)
      .map(shrinkTrackForStorage)
      .filter(Boolean),
    becauseYouListenToArtist: bundle?.becauseYouListenToArtist
      ? shrinkArtistForStorage(bundle.becauseYouListenToArtist)
      : null,
    becauseYouListenToTracks: (Array.isArray(bundle?.becauseYouListenToTracks) ? bundle.becauseYouListenToTracks : [])
      .slice(0, 10)
      .map(shrinkTrackForStorage)
      .filter(Boolean),
    personalizedAlbums: (Array.isArray(bundle?.personalizedAlbums) ? bundle.personalizedAlbums : [])
      .slice(0, 10)
      .map(shrinkAlbumForStorage)
      .filter(Boolean),
    discoveryTrending: (Array.isArray(bundle?.discoveryTrending) ? bundle.discoveryTrending : [])
      .slice(0, 10)
      .map(shrinkTrackForStorage)
      .filter(Boolean),
    heroTracks: (Array.isArray(bundle?.heroTracks) ? bundle.heroTracks : [])
      .slice(0, 8)
      .map(shrinkTrackForStorage)
      .filter(Boolean),
  };
}

export function savePersonalizedHomeBundle(bundle: PersonalizedHomeBundle): void {
  const compact = buildCompactBundle(bundle);
  if (typeof window !== "undefined") {
    (window as any).__headphonixPersonalizedHome = compact;
  }
  try {
    const serialized = JSON.stringify(compact);
    safeStorageSet(PERSONALIZED_HOME_CACHE_KEY, serialized, true);
  } catch {
    // memory copy on window still active
  }
  // Mirror into IndexedDB so refresh always recovers even if localStorage was constrained
  void idbSet(PERSONALIZED_HOME_CACHE_KEY, compact);
}

export function getTimeOfDayGreeting(name?: string | null): string {
  const hour = new Date().getHours();
  let prefix = "Good evening";
  if (hour >= 5 && hour < 12) prefix = "Good morning";
  else if (hour >= 12 && hour < 17) prefix = "Good afternoon";
  else if (hour >= 17 && hour < 22) prefix = "Good evening";
  else prefix = "Good night";

  const clean = typeof name === "string" ? name.trim() : "";
  if (
    clean &&
    clean.toLowerCase() !== "guest" &&
    clean.toLowerCase() !== "guest user" &&
    clean.toLowerCase() !== "your name"
  ) {
    return `${prefix}, ${clean}`;
  }
  return prefix;
}

function normalizeName(str: string): string {
  return String(str || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeTrackKey(track: any): string {
  const title = normalizeName(track?.title || "");
  const artist = normalizeName((track?.artist || "").split(",")[0] || "");
  return title && artist ? `${title}::${artist}` : String(track?.id || "");
}

function isUsableImageUrl(url: any): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes("ui-avatars.com") || trimmed.includes("images.unsplash.com")) return false;
  return trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/");
}

function toOnboardingArtist(raw: any): OnboardingArtist | null {
  if (!raw) return null;
  const name = String(raw.name || raw.title || "").trim();
  if (!name || name.length < 2) return null;
  // Filter out obviously generic/non-artist labels
  const norm = normalizeName(name);
  if (!norm || norm === "various artists" || norm === "unknown artist" || norm === "artist") {
    return null;
  }

  const rawImg =
    raw.image ||
    raw.headerImage ||
    raw?.thumbnail?.sizes?.high ||
    raw?.thumbnail?.url ||
    raw?.images?.large ||
    raw?.images?.medium ||
    "";
  const image = isUsableImageUrl(rawImg)
    ? String(rawImg).replace(/^http:\/\//i, "https://")
    : "";

  const id = String(raw.id || `art-${norm.replace(/\s+/g, "-")}`).trim();
  return {
    id,
    name,
    image,
    followers: Number(raw.followers) || 0,
    monthlyListeners: Number(raw.monthlyListeners) || 0,
    genres: Array.isArray(raw.genres) ? raw.genres : undefined,
    verified: raw.verified ?? true,
  };
}

function mergeArtistsUnique(lists: OnboardingArtist[][]): OnboardingArtist[] {
  const byNorm = new Map<string, OnboardingArtist>();
  for (const list of lists) {
    for (const item of list) {
      if (!item || !item.name) continue;
      const key = normalizeName(item.name);
      if (!key) continue;
      const existing = byNorm.get(key);
      if (!existing) {
        byNorm.set(key, item);
      } else {
        // Prefer the entry that has a real image and a canonical spotify-artist ID
        const existingHasImg = isUsableImageUrl(existing.image);
        const newHasImg = isUsableImageUrl(item.image);
        const newIsSpotify = item.id.startsWith("spotify-artist-");
        const existingIsSpotify = existing.id.startsWith("spotify-artist-");

        if ((!existingHasImg && newHasImg) || (newHasImg && newIsSpotify && !existingIsSpotify)) {
          byNorm.set(key, {
            ...existing,
            ...item,
            image: newHasImg ? item.image : existing.image,
          });
        }
      }
    }
  }
  return Array.from(byNorm.values());
}

async function fetchJsonSafe(url: string, signal?: AbortSignal, timeoutMs = 8000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      return null;
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}

// Cache initial discovery artists in-session so switching back from search is instant
let cachedDiscoveryArtists: OnboardingArtist[] | null = null;
let inflightDiscoveryPromise: Promise<OnboardingArtist[]> | null = null;

/**
 * Fetches real popular artists with real profile images from the existing HeadPhonix music APIs.
 * Zero hardcoded fake artists or placeholder images.
 */
export async function fetchInitialDiscoveryArtists(forceRefresh = false): Promise<OnboardingArtist[]> {
  if (!forceRefresh && cachedDiscoveryArtists && cachedDiscoveryArtists.length >= 12) {
    return cachedDiscoveryArtists;
  }
  if (!forceRefresh && inflightDiscoveryPromise) {
    return inflightDiscoveryPromise;
  }

  inflightDiscoveryPromise = (async () => {
    const discoveryQueries = [
      "/api/home",
      "/api/search?q=top+bollywood+singers+india",
      "/api/search?q=punjabi+pop+artists",
      "/api/search?q=global+pop+artists",
      "/api/search?q=indian+indie+artists",
    ];

    const responses = await Promise.allSettled(
      discoveryQueries.map((endpoint) => fetchJsonSafe(endpoint, undefined, 7500))
    );

    const collectedLists: OnboardingArtist[][] = [];
    responses.forEach((res) => {
      if (res.status !== "fulfilled" || !res.value?.success || !res.value?.data) return;
      const d = res.value.data;
      const rawArtists: any[] = [];
      if (Array.isArray(d.popularArtists)) rawArtists.push(...d.popularArtists);
      if (Array.isArray(d.artists)) rawArtists.push(...d.artists);
      const mapped = rawArtists
        .map(toOnboardingArtist)
        .filter((a): a is OnboardingArtist => Boolean(a));
      if (mapped.length > 0) collectedLists.push(mapped);
    });

    const merged = mergeArtistsUnique(collectedLists);
    // Prioritize artists that have real loaded profile images first
    merged.sort((a, b) => {
      const aImg = isUsableImageUrl(a.image) ? 1 : 0;
      const bImg = isUsableImageUrl(b.image) ? 1 : 0;
      if (aImg !== bImg) return bImg - aImg;
      return (b.followers || 0) - (a.followers || 0);
    });

    if (merged.length > 0) {
      cachedDiscoveryArtists = merged.slice(0, 36);
      return cachedDiscoveryArtists;
    }
    return [];
  })().finally(() => {
    inflightDiscoveryPromise = null;
  });

  return inflightDiscoveryPromise;
}

/**
 * Real-time artist search using the existing HeadPhonix /api/search endpoint.
 */
export async function searchRealArtists(
  query: string,
  signal?: AbortSignal
): Promise<{ artists: OnboardingArtist[]; error: boolean }> {
  const clean = query.trim();
  if (!clean) {
    const initial = await fetchInitialDiscoveryArtists();
    return { artists: initial, error: false };
  }

  const res = await fetchJsonSafe(`/api/search?q=${encodeURIComponent(clean)}`, signal, 7500);
  if (signal?.aborted) {
    return { artists: [], error: false };
  }
  if (!res) {
    return { artists: [], error: true };
  }

  const rawArtists: any[] = [];
  if (res.data?.topResult?.type === "artist" && res.data.topResult.data) {
    rawArtists.push(res.data.topResult.data);
  }
  if (Array.isArray(res.data?.artists)) {
    rawArtists.push(...res.data.artists);
  }

  const mapped = rawArtists
    .map(toOnboardingArtist)
    .filter((a): a is OnboardingArtist => Boolean(a));

  const unique = mergeArtistsUnique([mapped]);
  const normQ = normalizeName(clean);
  // Rank exact/prefix matches highest, followed by entries with real profile photos
  unique.sort((a, b) => {
    const an = normalizeName(a.name);
    const bn = normalizeName(b.name);
    const aExact = an === normQ ? 3 : an.startsWith(normQ) ? 2 : an.includes(normQ) ? 1 : 0;
    const bExact = bn === normQ ? 3 : bn.startsWith(normQ) ? 2 : bn.includes(normQ) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    const aImg = isUsableImageUrl(a.image) ? 1 : 0;
    const bImg = isUsableImageUrl(b.image) ? 1 : 0;
    if (aImg !== bImg) return bImg - aImg;
    return (b.followers || 0) - (a.followers || 0);
  });

  return { artists: unique.slice(0, 24), error: false };
}

function dedupeTracks(tracks: any[], maxCount?: number): any[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const out: any[] = [];
  for (const t of tracks) {
    if (!t || !t.id || !t.title) continue;
    const id = String(t.id);
    const key = normalizeTrackKey(t);
    if (seenIds.has(id) || (key && seenKeys.has(key))) continue;
    seenIds.add(id);
    if (key) seenKeys.add(key);
    out.push(t);
    if (maxCount && out.length >= maxCount) break;
  }
  return out;
}

function dedupeAlbums(albums: any[], maxCount?: number): any[] {
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const out: any[] = [];
  for (const a of albums) {
    if (!a || !a.id) continue;
    const title = String(a.title || a.name || "").trim();
    if (!title) continue;
    const id = String(a.id);
    const norm = `${normalizeName(title)}::${normalizeName(a.artist || "")}`;
    if (seenIds.has(id) || seenTitles.has(norm)) continue;
    seenIds.add(id);
    seenTitles.add(norm);
    out.push({
      ...a,
      title,
      name: title,
    });
    if (maxCount && out.length >= maxCount) break;
  }
  return out;
}

/**
 * Interleaves tracks from multiple artists round-robin so no single selected artist dominates everything,
 * then blends in ~90% personalized + ~10% discovery trending tracks (internal ratio only).
 */
function blendPersonalizedAndDiscoveryTracks(
  perArtistTrackBuckets: any[][],
  relatedTracks: any[],
  discoveryTracks: any[],
  totalTarget: number
): any[] {
  // Round-robin pick from selected artists' catalogues
  const roundRobinPrimary: any[] = [];
  const maxDepth = Math.max(0, ...perArtistTrackBuckets.map((b) => b.length));
  for (let depth = 0; depth < maxDepth; depth++) {
    for (const bucket of perArtistTrackBuckets) {
      if (bucket[depth]) roundRobinPrimary.push(bucket[depth]);
    }
  }

  const personalizedPool = dedupeTracks([...roundRobinPrimary, ...relatedTracks]);
  const personalizedTarget = Math.max(1, Math.round(totalTarget * 0.9));
  const discoveryTarget = Math.max(1, totalTarget - personalizedTarget);

  const chosenPersonalized = personalizedPool.slice(0, personalizedTarget);
  const usedIds = new Set(chosenPersonalized.map((t) => String(t.id)));
  const usedKeys = new Set(chosenPersonalized.map(normalizeTrackKey));

  const cleanDiscovery = dedupeTracks(discoveryTracks).filter((t) => {
    const id = String(t.id);
    const key = normalizeTrackKey(t);
    return !usedIds.has(id) && (!key || !usedKeys.has(key));
  });

  const chosenDiscovery = cleanDiscovery.slice(0, discoveryTarget);

  // If personalized pool had fewer tracks than target (e.g. niche artists with small catalogues), top up cleanly with discovery
  const combined = [...chosenPersonalized];
  if (chosenDiscovery.length > 0) {
    // Insert discovery items near the tail (~90/10 blend) rather than burying top artist picks
    const insertIdx = Math.min(combined.length, Math.max(4, Math.floor(combined.length * 0.85)));
    combined.splice(insertIdx, 0, ...chosenDiscovery);
  }
  if (combined.length < totalTarget) {
    const remaining = cleanDiscovery.slice(chosenDiscovery.length);
    for (const t of remaining) {
      if (combined.length >= totalTarget) break;
      combined.push(t);
    }
  }

  return dedupeTracks(combined, totalTarget);
}

export interface PreparationProgress {
  percent: number;
  message: string;
}

const PREPARATION_MESSAGES = [
  "Getting to know your music taste...",
  "Finding your favorite artists...",
  "Discovering songs you'll love...",
  "Personalizing your music experience...",
  "Designing your HeadPhonix Home...",
];

/**
 * Fetches real tracks, albums, and related artists for all selected artists via existing backend APIs,
 * blends them with real trending discovery content (90% personalized / 10% discovery),
 * and caches the personalized home bundle.
 */
export async function preparePersonalizedHome(
  userName: string,
  selectedArtists: OnboardingArtist[],
  onProgress?: (progress: PreparationProgress) => void
): Promise<PersonalizedHomeBundle> {
  const emit = (percent: number, stageIndex: number) => {
    if (onProgress) {
      onProgress({
        percent: Math.max(0, Math.min(100, Math.round(percent))),
        message: PREPARATION_MESSAGES[Math.min(stageIndex, PREPARATION_MESSAGES.length - 1)],
      });
    }
  };

  emit(8, 0);

  // Cap concurrent API fan-out to a sensible number of selected artists while still honoring large selections
  const artistsToFetch = selectedArtists.slice(0, 10);
  const selectedNormNames = new Set(selectedArtists.map((a) => normalizeName(a.name)));

  const perArtistBuckets: any[][] = [];
  const relatedTracks: any[] = [];
  const personalizedAlbumsRaw: any[] = [];
  const relatedArtistsRaw: OnboardingArtist[] = [];

  // Stage 1: Fetch real home feed (discovery pool) alongside selected artists' catalogues
  emit(18, 1);

  const homeFeedPromise = fetchJsonSafe("/api/home", undefined, 9000);

  // Fetch selected artists in parallel batches of 3 to keep latency snappy without overloading upstream
  const BATCH_SIZE = 3;
  let completedArtists = 0;

  for (let i = 0; i < artistsToFetch.length; i += BATCH_SIZE) {
    const batch = artistsToFetch.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.allSettled(
      batch.map(async (artist) => {
        const [searchRes, artistDetailRes] = await Promise.allSettled([
          fetchJsonSafe(`/api/search?q=${encodeURIComponent(artist.name)}`, undefined, 8000),
          artist.id && !artist.id.startsWith("art-fallback")
            ? fetchJsonSafe(`/api/artist/${encodeURIComponent(artist.id)}`, undefined, 7000)
            : Promise.resolve(null),
        ]);

        const artistSongs: any[] = [];
        const artistRelatedSongs: any[] = [];
        const artistAlbums: any[] = [];
        const artistRelated: OnboardingArtist[] = [];

        const artistNorm = normalizeName(artist.name);
        const artistCompact = artistNorm.replace(/\s+/g, "");

        const pushSong = (song: any) => {
          if (!song || !song.id || !song.title) return;
          const songArtistNorm = normalizeName(song.artist || "");
          const songArtistCompact = songArtistNorm.replace(/\s+/g, "");
          const firstToken = songArtistNorm.split(" ")[0] || "___";
          if (
            songArtistNorm.includes(artistNorm) ||
            (artistCompact.length >= 2 && songArtistCompact.includes(artistCompact)) ||
            (firstToken.length >= 3 && artistNorm.includes(firstToken))
          ) {
            artistSongs.push(song);
          } else {
            artistRelatedSongs.push(song);
          }
        };

        if (artistDetailRes.status === "fulfilled" && artistDetailRes.value?.success && artistDetailRes.value?.data) {
          const ad = artistDetailRes.value.data;
          if (Array.isArray(ad.topTracks)) ad.topTracks.forEach(pushSong);
          if (Array.isArray(ad.albums)) artistAlbums.push(...ad.albums);
          if (Array.isArray(ad.singles)) artistAlbums.push(...ad.singles);
          if (Array.isArray(ad.relatedArtists)) {
            ad.relatedArtists
              .map(toOnboardingArtist)
              .filter((a: any): a is OnboardingArtist => Boolean(a))
              .forEach((ra: OnboardingArtist) => {
                if (!selectedNormNames.has(normalizeName(ra.name))) artistRelated.push(ra);
              });
          }
        }

        if (searchRes.status === "fulfilled" && searchRes.value?.success && searchRes.value?.data) {
          const sd = searchRes.value.data;
          if (Array.isArray(sd.songs)) sd.songs.forEach(pushSong);
          if (Array.isArray(sd.albums)) artistAlbums.push(...sd.albums);
          if (Array.isArray(sd.artists)) {
            sd.artists
              .map(toOnboardingArtist)
              .filter((a: any): a is OnboardingArtist => Boolean(a))
              .forEach((ra: OnboardingArtist) => {
                if (!selectedNormNames.has(normalizeName(ra.name))) {
                  artistRelated.push(ra);
                }
              });
          }
        }

        return {
          artist,
          songs: dedupeTracks(artistSongs, 12),
          relatedSongs: dedupeTracks(artistRelatedSongs, 6),
          albums: dedupeAlbums(artistAlbums, 6),
          relatedArtists: artistRelated.slice(0, 4),
        };
      })
    );

    batchResults.forEach((r) => {
      if (r.status === "fulfilled" && r.value) {
        if (r.value.songs.length > 0) perArtistBuckets.push(r.value.songs);
        if (r.value.relatedSongs.length > 0) relatedTracks.push(...r.value.relatedSongs);
        if (r.value.albums.length > 0) personalizedAlbumsRaw.push(...r.value.albums);
        if (r.value.relatedArtists.length > 0) relatedArtistsRaw.push(...r.value.relatedArtists);
      }
    });

    completedArtists += batch.length;
    const ratio = artistsToFetch.length > 0 ? completedArtists / artistsToFetch.length : 1;
    emit(22 + ratio * 48, ratio < 0.5 ? 1 : 2);
  }

  emit(76, 3);

  const homeRes = await homeFeedPromise;
  const homeData = homeRes?.success ? homeRes.data : null;

  const discoveryTracks = dedupeTracks([
    ...(Array.isArray(homeData?.trending) ? homeData.trending : []),
    ...(Array.isArray(homeData?.popularSongs) ? homeData.popularSongs : []),
    ...(Array.isArray(homeData?.quickPicks) ? homeData.quickPicks : []),
  ]);

  const discoveryAlbums = dedupeAlbums([
    ...(Array.isArray(homeData?.recommendedAlbums) ? homeData.recommendedAlbums : []),
    ...(Array.isArray(homeData?.newReleases) ? homeData.newReleases : []),
  ]);

  emit(88, 4);

  // Build deduplicated, 90/10 blended sections
  const startListening = blendPersonalizedAndDiscoveryTracks(
    perArtistBuckets,
    relatedTracks,
    discoveryTracks,
    9
  );

  // Build "Recommended for today" prioritizing fresh tracks not already at the top of Start Listening
  const startIds = new Set(startListening.slice(0, 6).map((t) => String(t.id)));
  const remainingArtistBuckets = perArtistBuckets.map((bucket) =>
    bucket.filter((t) => !startIds.has(String(t.id)))
  );
  const recommendedForToday = blendPersonalizedAndDiscoveryTracks(
    remainingArtistBuckets.some((b) => b.length > 0) ? remainingArtistBuckets : perArtistBuckets,
    relatedTracks,
    discoveryTracks,
    14
  );

  // "Because you listen to <Primary Selected Artist>"
  const primaryBucketIdx = perArtistBuckets.findIndex((b) => b.length > 0);
  const primaryArtist =
    primaryBucketIdx >= 0 && artistsToFetch[primaryBucketIdx]
      ? artistsToFetch[primaryBucketIdx]
      : selectedArtists[0] || null;
  const primaryTracks = dedupeTracks(
    [
      ...(primaryBucketIdx >= 0 ? perArtistBuckets[primaryBucketIdx] : []),
      ...relatedTracks,
      ...startListening,
    ],
    10
  );

  // Albums: 90% selected artists' albums + 10% discovery albums
  const uniquePersonalAlbums = dedupeAlbums(personalizedAlbumsRaw, 10);
  const personalAlbumIds = new Set(uniquePersonalAlbums.map((a) => String(a.id)));
  const extraDiscoveryAlbums = discoveryAlbums.filter((a) => !personalAlbumIds.has(String(a.id)));
  const albumPersonalTarget = Math.max(1, Math.round(10 * 0.9));
  const personalizedAlbums = dedupeAlbums(
    [
      ...uniquePersonalAlbums.slice(0, albumPersonalTarget),
      ...extraDiscoveryAlbums.slice(0, Math.max(1, 10 - Math.min(uniquePersonalAlbums.length, albumPersonalTarget))),
    ],
    10
  );

  // Hero carousel tracks (top visual picks with artwork)
  const heroCandidates = blendPersonalizedAndDiscoveryTracks(
    perArtistBuckets,
    relatedTracks,
    discoveryTracks,
    8
  ).filter((t) => isUsableImageUrl(t?.images?.large || t?.images?.medium || t?.images?.small));

  const uniqueRelatedArtists = mergeArtistsUnique([relatedArtistsRaw])
    .filter((a) => !selectedNormNames.has(normalizeName(a.name)))
    .slice(0, 8);

  const bundle: PersonalizedHomeBundle = {
    version: 1,
    generatedAt: Date.now(),
    userName: userName.trim(),
    selectedArtists,
    relatedArtists: uniqueRelatedArtists,
    startListening,
    recommendedForToday,
    becauseYouListenToArtist: primaryArtist,
    becauseYouListenToTracks: primaryTracks,
    personalizedAlbums,
    discoveryTrending: discoveryTracks.slice(0, 12),
    heroTracks: heroCandidates,
  };

  // Warm stream resolver catalog if available
  try {
    const win = window as any;
    const warmBatch = dedupeTracks([...startListening, ...heroCandidates, ...recommendedForToday], 16);
    if (warmBatch.length > 0) {
      win.__spotizAddToCatalog && win.__spotizAddToCatalog(warmBatch);
      win.__spotizWarmTrackBatch && win.__spotizWarmTrackBatch(warmBatch, 8);
    }
  } catch {
    // ignore
  }

  savePersonalizedHomeBundle(bundle);
  emit(100, 4);
  return bundle;
}

/**
 * Persists user profile + selected artists, syncs with HeadPhonix UserContext,
 * marks versioned onboarding completion flag ONLY AFTER everything is ready,
 * and dispatches live update event for the Home Screen.
 */
export function finalizeOnboardingProfile(
  name: string,
  selectedArtists: OnboardingArtist[],
  bundle: PersonalizedHomeBundle
): OnboardingProfile {
  const cleanName = name.trim();
  const compactArtists = (Array.isArray(selectedArtists) ? selectedArtists : [])
    .map(shrinkArtistForStorage)
    .filter((a): a is OnboardingArtist => Boolean(a));
  const profile: OnboardingProfile = {
    name: cleanName,
    artists: compactArtists,
    artistIds: compactArtists.map((a) => a.id),
    completedAt: Date.now(),
  };

  // Persist the compact personalized bundle first to BOTH localStorage (with quota recovery) & IndexedDB
  if (isPopulatedBundle(bundle)) {
    savePersonalizedHomeBundle(bundle);
  } else {
    const existing = getStoredPersonalizedHome();
    if (!isPopulatedBundle(existing)) {
      savePersonalizedHomeBundle(bundle);
    }
  }

  // Save onboarding profile & sync with existing guest name keys (critical storage writes + IndexedDB mirror)
  safeStorageSet(ONBOARDING_PROFILE_KEY, JSON.stringify(profile), true);
  safeStorageSet("spotify_guest_name", cleanName, true);
  safeStorageSet("spotify_profile_name", cleanName, true);
  void idbSet(ONBOARDING_PROFILE_KEY, profile);

  // Sync followed artists into existing localStorage keys so Library & Artist pages recognize them immediately
  try {
    const existingIdsRaw = safeStorageGet("spotify_followed_artists");
    const existingDataRaw = safeStorageGet("spotify_followed_artists_data");
    const idsSet = new Set<string>(existingIdsRaw ? JSON.parse(existingIdsRaw) : []);
    const dataMap: Record<string, any> = existingDataRaw ? JSON.parse(existingDataRaw) : {};

    compactArtists.forEach((artist) => {
      const safeId = artist.id.trim().replace(/[\/\s#?\[\]]/g, "_").slice(0, 120) || artist.id;
      const artistObj = {
        id: artist.id,
        name: artist.name,
        image: artist.image || "",
        followers: Number(artist.followers) || 0,
        monthlyListeners: Number(artist.monthlyListeners) || 0,
        genres: Array.isArray(artist.genres) && artist.genres.length > 0 ? artist.genres : ["Pop"],
        verified: artist.verified ?? true,
      };
      idsSet.add(artist.id);
      idsSet.add(safeId);
      dataMap[artist.id] = artistObj;
    });

    safeStorageSet("spotify_followed_artists", JSON.stringify(Array.from(idsSet)));
    safeStorageSet("spotify_followed_artists_data", JSON.stringify(dataMap));
  } catch {
    // ignore storage errors
  }

  // Live-sync with mounted UserContext if present (without triggering noisy individual toasts)
  try {
    const ctx = (window as any).__spotizUserContext;
    if (ctx && typeof ctx.applyOnboardingProfile === "function") {
      ctx.applyOnboardingProfile(cleanName, compactArtists);
    } else if (ctx && typeof ctx.updateProfileName === "function") {
      ctx.updateProfileName(cleanName);
    }
  } catch {
    // ignore
  }

  // Mark versioned onboarding completed ONLY NOW (after preparation & profile save succeeded)
  safeStorageSet(ONBOARDING_COMPLETED_KEY, "true", true);
  safeStorageSet("headphonix_onboarded", "true", true);
  void idbSet(ONBOARDING_COMPLETED_KEY, "true");

  const finalBundle = getStoredPersonalizedHome() || bundle;

  // Notify Home Screen & Hero Carousel to immediately render personalized state
  try {
    window.dispatchEvent(
      new CustomEvent("headphonix:onboarding-completed", {
        detail: { profile, bundle: finalBundle },
      })
    );
    window.dispatchEvent(
      new CustomEvent("headphonix:personalized-home-updated", {
        detail: { bundle: finalBundle },
      })
    );
  } catch {
    // ignore
  }

  return profile;
}

let bootHydrationStarted = false;

/**
 * Called synchronously at app startup BEFORE the bundle renders.
 * 1) Hydrates window.__headphonixPersonalizedHome immediately from localStorage if present.
 * 2) If localStorage missed/evicted the bundle on reload, restores it from IndexedDB OR
 *    immediately rebuilds from the saved onboarding profile so selected-artist songs NEVER disappear on refresh.
 */
export function hydratePersonalizedHomeOnBoot(): void {
  if (typeof window === "undefined") return;

  const existingLocal = getStoredPersonalizedHome();
  if (isPopulatedBundle(existingLocal)) {
    (window as any).__headphonixPersonalizedHome = existingLocal;
    // Also ensure IndexedDB mirror is up-to-date
    void idbSet(PERSONALIZED_HOME_CACHE_KEY, existingLocal);
  }

  if (bootHydrationStarted) return;
  bootHydrationStarted = true;

  if (!isOnboardingCompleted()) return;

  // If localStorage already had a valid populated bundle, we're ready immediately!
  if (isPopulatedBundle(existingLocal)) {
    return;
  }

  // Otherwise recover immediately from IndexedDB, or rebuild from saved onboarding profile
  void (async () => {
    try {
      const idbBundle = await idbGet<PersonalizedHomeBundle>(PERSONALIZED_HOME_CACHE_KEY);
      if (isPopulatedBundle(idbBundle)) {
        savePersonalizedHomeBundle(idbBundle);
        window.dispatchEvent(
          new CustomEvent("headphonix:personalized-home-updated", { detail: { bundle: idbBundle } })
        );
        return;
      }

      let profile = getOnboardingProfile();
      if (!profile || !profile.artists || profile.artists.length === 0) {
        const idbProfile = await idbGet<OnboardingProfile>(ONBOARDING_PROFILE_KEY);
        if (idbProfile && Array.isArray(idbProfile.artists) && idbProfile.artists.length > 0) {
          profile = idbProfile;
          safeStorageSet(ONBOARDING_PROFILE_KEY, JSON.stringify(idbProfile), true);
        }
      }

      if (profile && Array.isArray(profile.artists) && profile.artists.length > 0) {
        const rebuilt = await preparePersonalizedHome(profile.name, profile.artists);
        if (isPopulatedBundle(rebuilt)) {
          window.dispatchEvent(
            new CustomEvent("headphonix:personalized-home-updated", { detail: { bundle: rebuilt } })
          );
        }
      }
    } catch {
      // ignore recovery errors gracefully
    }
  })();
}

/**
 * For returning users who already completed onboarding:
 * Only refreshes their personalized recommendation cache quietly if missing or genuinely stale (> 6 hours),
 * and NEVER overwrites a populated personalized bundle with an empty/failed result.
 */
export function refreshPersonalizedHomeInBackground(): void {
  if (!isOnboardingCompleted()) return;
  const profile = getOnboardingProfile();
  if (!profile || !profile.artists || profile.artists.length === 0) {
    hydratePersonalizedHomeOnBoot();
    return;
  }

  const existing = getStoredPersonalizedHome();
  const STALE_MS = 6 * 60 * 60 * 1000;
  if (isPopulatedBundle(existing) && existing.generatedAt && Date.now() - existing.generatedAt < STALE_MS) {
    return;
  }

  void preparePersonalizedHome(profile.name, profile.artists)
    .then((bundle) => {
      if (!isPopulatedBundle(bundle)) return;
      try {
        window.dispatchEvent(
          new CustomEvent("headphonix:personalized-home-updated", { detail: { bundle } })
        );
      } catch {
        // ignore
      }
    })
    .catch(() => {
      // keep cached bundle gracefully
    });
}
