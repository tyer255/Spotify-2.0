var __defProp=Object.defineProperty;var __name=(target,value)=>__defProp(target,"name",{value,configurable:true});import { resolveArtist, isArtistAliasMatch } from "../../src/utils/artistAliases.ts";
import { getArtistPortrait } from "../../src/utils/artistPortraits.ts";
import { SPOTIFY_CDN_THUMBNAIL_MAP, KNOWN_SPOTIFY_IDS } from "./spotifyThumbnailExtractor.ts";

const spotifyMemCache = new Map<string, { data: any; expiresAt: number }>();
function getFromCache(key: string): any {
  const item = spotifyMemCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    spotifyMemCache.delete(key);
    return null;
  }
  return item.data;
}
function setToCache(key: string, data: any, ttlSeconds = 30): void {
  spotifyMemCache.set(key, { data, expiresAt: Date.now() + ttlSeconds * 1000 });
}

const PATHFINDER_URL = "https://api-partner.spotify.com/pathfinder/v1/query";
const SEARCH_DESKTOP_HASH = "eff59fa0a3d026b88b56fddbcf4bdfa16a186b8175a5c1a358c072e053c2e5b0";
const SEARCH_DESKTOP_FALLBACK_HASH = "75bbf6bfcfdf85b8fc828417bfad92b7cd66bf7f556d85670f4da8292373ebec";
let preferredSearchHash = SEARCH_DESKTOP_HASH;
const GET_TRACK_HASH = "612585ae06ba435ad26369870deaae23b5c8800a256cd8a57e08eddc25a37294";

const BOOTSTRAP_EMBED_PATHS = [
  "album/2TLjtqTPVTq1GScKF7rAJR",
  "playlist/37i9dQZF1DXcBWIGoYBM5M",
  "track/11dFghVXANMlKmJXsNCbNl",
  "track/57bgtoPSgt236HzfBOd8kj",
  "track/0VjIjW4GlUZAMYd2vXMi3b",
  "track/6habFhsOp2NvshLv26DqMb",
  "playlist/37i9dQZF1DX0XUsuxWHRQd",
  "album/4eLPsYPBmXABThSJ821sqY",
  "track/4uLU6hMCjMI75M1A2tKUQC"
];

class SpotifyTokenManager {
  static { __name(this, "SpotifyTokenManager"); }
  accessToken: string | null = null;
  expiresAt = 0;
  refreshPromise: Promise<string> | null = null;

  async getAccessToken(): Promise<string> {
    if (this.accessToken && Date.now() < this.expiresAt - 60000) {
      return this.accessToken;
    }
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    this.refreshPromise = this.fetchToken().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  invalidateToken() {
    this.accessToken = null;
    this.expiresAt = 0;
  }

  async fetchSingleEmbedToken(embedPath: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`https://open.spotify.com/embed/${embedPath}`, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error("Bad status");
      const html = await res.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (!match || !match[1]) throw new Error("No next data");
      const data = JSON.parse(match[1]);
      const session = data?.props?.pageProps?.state?.settings?.session;
      if (session && session.accessToken) {
        this.accessToken = session.accessToken;
        this.expiresAt = session.accessTokenExpirationTimestampMs || Date.now() + 3600 * 1000;
        return this.accessToken;
      }
      throw new Error("No token");
    } catch (e) {
      clearTimeout(timeout);
      throw e;
    }
  }

  async fetchToken(): Promise<string> {
    const paths = [...BOOTSTRAP_EMBED_PATHS].sort(() => Math.random() - 0.5);
    try {
      return await Promise.any(paths.slice(0, 5).map(p => this.fetchSingleEmbedToken(p)));
    } catch {}
    for (const embedPath of paths.slice(5)) {
      try {
        return await this.fetchSingleEmbedToken(embedPath);
      } catch {}
    }
    throw new Error("Failed to bootstrap Spotify search token from embed pages");
  }
}

const tokenManager = new SpotifyTokenManager();

async function warmSpotifyV1Connection() {
  try {
    const tok = await tokenManager.getAccessToken();
    if (!tok) return;
    fetch("https://api.spotify.com/v1/search?q=a&type=track&market=IN&limit=1", {
      headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" },
      signal: AbortSignal.timeout(2000)
    }).catch(() => {});
  } catch {}
}

warmSpotifyV1Connection();
const refreshInterval = setInterval(() => {
  tokenManager.getAccessToken().catch(() => {});
}, 25 * 60 * 1000);
if (refreshInterval.unref) refreshInterval.unref();

function idFromUri(uri: any): string {
  if (!uri || typeof uri !== "string") return "";
  const parts = uri.split(":");
  return parts[parts.length - 1] || "";
}
__name(idFromUri, "idFromUri");

function inferSourceWidth(s: any, index: number, total: number): number {
  if (typeof s.width === "number" && s.width > 0) return s.width;
  if (typeof s.height === "number" && s.height > 0) return s.height;
  const url = s.url || "";
  if (url.includes("ab67616d0000b273") || url.includes("ab6761610000e5eb")) return 640;
  if (url.includes("ab67616d00001e02") || url.includes("ab67616100005174")) return 300;
  if (url.includes("ab67616d00004851") || url.includes("ab6761610000f68d")) return 64;
  const m1 = url.match(/\/(\d{2,4})\//);
  if (m1) return parseInt(m1[1], 10);
  const m2 = url.match(/(\d{2,4})x(\d{2,4})/);
  if (m2) return parseInt(m2[1], 10);
  return (total - index) * 100;
}
__name(inferSourceWidth, "inferSourceWidth");

function parseImagesFromSources(sources: any): { small: string; medium: string; large: string } {
  const fallback = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80";
  if (!sources || !Array.isArray(sources) || sources.length === 0) {
    return { small: fallback, medium: fallback, large: fallback };
  }
  const valid = sources.filter(s => s && s.url);
  if (valid.length === 0) {
    return { small: fallback, medium: fallback, large: fallback };
  }
  const withWidths = valid.map((s, idx) => ({ url: s.url, width: inferSourceWidth(s, idx, valid.length) }));
  withWidths.sort((a, b) => a.width - b.width);
  const small = withWidths[0]?.url || fallback;
  const medium = withWidths[Math.floor(withWidths.length / 2)]?.url || small;
  let large = withWidths[withWidths.length - 1]?.url || medium;
  large = large
    .replace("ab67616d00004851", "ab67616d0000b273")
    .replace("ab67616d00001e02", "ab67616d0000b273")
    .replace("ab6761610000f68d", "ab6761610000e5eb")
    .replace("ab67616100005174", "ab6761610000e5eb")
    .replace(/(50x50|150x150|250x250)/g, "500x500")
    .replace(/\/\d+x\d+bb\.jpg/g, "/600x600bb.jpg");
  return { small, medium, large };
}
__name(parseImagesFromSources, "parseImagesFromSources");

function parseTrack(data: any): any {
  if (!data || (!data.name && !data.title)) return null;
  const id = data.id || idFromUri(data.uri);
  if (!id) return null;
  const title = data.name || data.title || "Unknown Title";

  const rawArtists = Array.isArray(data.artists)
    ? data.artists
    : (data.artists?.items || []);
  const artistNames = rawArtists
    .map((a: any) => a?.profile?.name || a?.name)
    .filter(Boolean);
  const artist = artistNames.length > 0 ? artistNames.join(", ") : "Unknown Artist";
  const firstArtistObj = rawArtists[0];
  const artistId = firstArtistObj?.id || idFromUri(firstArtistObj?.uri);

  const albumName = data.albumOfTrack?.name || data.album?.name || "Single";
  const albumId = data.album?.id || idFromUri(data.albumOfTrack?.uri || data.album?.uri);

  const sources =
    data.albumOfTrack?.coverArt?.sources ||
    data.album?.coverArt?.sources ||
    (Array.isArray(data.album?.images) ? data.album.images : undefined) ||
    data.coverArt?.sources ||
    data.images?.items?.[0]?.sources ||
    data.images?.sources ||
    (Array.isArray(data.images) ? data.images : undefined);
  const images = parseImagesFromSources(sources);

  const durationMs = data.duration?.totalMilliseconds || (data.duration_ms ? data.duration_ms : 0);
  const durationSec = durationMs > 0 ? Math.round(durationMs / 1000) : 210;

  const color =
    data.albumOfTrack?.coverArt?.extractedColors?.colorDark?.hex ||
    data.album?.coverArt?.extractedColors?.colorDark?.hex ||
    data.coverArt?.extractedColors?.colorDark?.hex ||
    "#1DB954";

  let releaseYear =
    data.albumOfTrack?.date?.year ||
    data.album?.date?.year ||
    (data.date?.year ? data.date.year : undefined);
  if (!releaseYear && typeof data.album?.release_date === "string") {
    const yr = parseInt(data.album.release_date.slice(0, 4), 10);
    if (!isNaN(yr)) releaseYear = yr;
  }

  const isExplicit =
    typeof data.explicit === "boolean"
      ? data.explicit
      : data.contentRating?.label === "EXPLICIT";

  const popularity = typeof data.popularity === "number" ? data.popularity : undefined;

  return {
    id,
    title,
    artist,
    artistId: artistId ? `spotify-artist-${artistId}` : `artist-${encodeURIComponent(artist.toLowerCase())}`,
    album: albumName,
    albumId: albumId ? `spotify-album-${albumId}` : `album-${encodeURIComponent(albumName.toLowerCase())}`,
    duration: durationSec,
    images,
    provider: "spotify",
    playbackAvailability: true,
    streamUrl: "",
    mimeType: "audio/mp4",
    explicit: isExplicit,
    releaseYear,
    color,
    popularity,
    spotifyId: id,
    spotifyUri: data.uri || `spotify:track:${id}`,
    isSpotifyResult: true
  };
}
__name(parseTrack, "parseTrack");

function parseArtist(data: any): any {
  if (!data) return null;
  const id = data.id || idFromUri(data.uri);
  const name = data.profile?.name || data.name;
  if (!name || !id) return null;
  const sources =
    data.visuals?.avatarImage?.sources ||
    data.avatar?.sources ||
    data.images?.sources ||
    (Array.isArray(data.images) ? data.images : undefined);
  const images = parseImagesFromSources(sources);
  const isVerified = data.onPlatformReputationTrait?.verification?.isVerified ?? true;
  const followers = typeof data.followers?.total === "number" && data.followers.total > 0 ? data.followers.total : 10000000;
  const genres = Array.isArray(data.genres) && data.genres.length > 0 ? data.genres : ["Pop"];
  return {
    id: `spotify-artist-${id}`,
    name,
    image: images.large,
    headerImage: images.large,
    images,
    followers,
    monthlyListeners: Math.round(followers * 2.5),
    genres,
    bio: `${name} on HeadPhonix.`,
    verified: isVerified,
    topTracks: [],
    albums: [],
    singles: []
  };
}
__name(parseArtist, "parseArtist");

function parseAlbum(data: any): any {
  if (!data) return null;
  const id = data.id || idFromUri(data.uri);
  const name = data.name;
  if (!name || !id) return null;
  const rawArtists = Array.isArray(data.artists)
    ? data.artists
    : (data.artists?.items || []);
  const artistNames = rawArtists
    .map((a: any) => a?.profile?.name || a?.name)
    .filter(Boolean);
  const artist = artistNames.length > 0 ? artistNames.join(", ") : "Unknown Artist";
  const firstArtistObj = rawArtists[0];
  const artistId = firstArtistObj?.id || idFromUri(firstArtistObj?.uri);
  const sources =
    data.coverArt?.sources ||
    data.images?.items?.[0]?.sources ||
    data.images?.sources ||
    (Array.isArray(data.images) ? data.images : undefined);
  const images = parseImagesFromSources(sources);
  let year = data.date?.year;
  if (!year && typeof data.release_date === "string") {
    const yr = parseInt(data.release_date.slice(0, 4), 10);
    if (!isNaN(yr)) year = yr;
  }
  if (!year) year = 2024;
  const color = data.coverArt?.extractedColors?.colorDark?.hex || "#1DB954";
  return {
    id: `spotify-album-${id}`,
    name,
    artist,
    artistId: artistId ? `spotify-artist-${artistId}` : `artist-${encodeURIComponent(artist.toLowerCase())}`,
    year,
    images,
    image: images.large,
    tracks: [],
    totalDuration: 10 * 210,
    label: "Official Release",
    color
  };
}
__name(parseAlbum, "parseAlbum");

function parsePlaylist(data: any): any {
  if (!data) return null;
  const id = data.id || idFromUri(data.uri);
  const title = data.name;
  if (!title || !id) return null;
  const sources =
    data.images?.items?.[0]?.sources ||
    data.images?.sources ||
    (Array.isArray(data.images) ? data.images : undefined);
  const images = parseImagesFromSources(sources);
  const color = data.images?.items?.[0]?.extractedColors?.colorDark?.hex || "#1DB954";
  const ownerName =
    data.ownerV2?.data?.name ||
    data.ownerV2?.data?.username ||
    data.owner?.display_name ||
    data.owner?.name ||
    "";
  const description = data.description || (ownerName ? `By ${ownerName}` : "");
  return {
    id: `spotify-playlist-${id}`,
    title,
    description,
    coverImage: images.large,
    image: images.large,
    images,
    userId: ownerName || "spotify",
    isPublic: true,
    tracks: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    likesCount: 0,
    color
  };
}
__name(parsePlaylist, "parsePlaylist");

function parseSearchResults(payload: any): any {
  const searchContainer = payload?.data?.searchV2 || payload?.data?.search;
  if (!searchContainer) return null;
  let topResult: any = null;
  let topTrackId: string | null = null;
  const topItems = searchContainer.topResultsV2?.itemsV2 || searchContainer.topResults?.itemsV2 || searchContainer.topResults?.items || [];
  const topTracksFromTopResults: any[] = [];
  if (topItems.length > 0) {
    for (let i = 0; i < topItems.length; i++) {
      const itemObj = topItems[i]?.item?.data || topItems[i]?.data || topItems[i];
      if (!itemObj) continue;
      const typeName = itemObj.__typename;
      const uri = itemObj.uri || "";
      if (typeName === "Track" || uri.includes(":track:") || itemObj.track) {
        const t = parseTrack(itemObj.track || itemObj);
        if (t) {
          t.isOfficial = true;
          if (!topTrackId) {
            t.isSpotifyTopResult = true;
            t.isOriginal = true;
            t.spotifyRank = 1;
            t.popularity = 100;
            t.playCount = 120000000;
            topTrackId = t.id;
          }
          topTracksFromTopResults.push(t);
          if (!topResult) topResult = { type: "track", data: t };
        }
      } else if (i === 0 && (typeName === "Artist" || uri.includes(":artist:") || itemObj.artist)) {
        const a = parseArtist(itemObj.artist || itemObj);
        if (a) topResult = { type: "artist", data: a };
      }
    }
  }
  const songs: any[] = [];
  const seenSongIds = new Set<string>();
  const rawTrackItems = searchContainer.tracksV2?.items || searchContainer.tracks?.items || [];
  let trackIdx = 0;
  for (const wrapper of rawTrackItems) {
    const itemData = wrapper?.item?.data || wrapper?.track || wrapper?.data || wrapper;
    const track = parseTrack(itemData);
    if (track && !seenSongIds.has(track.id)) {
      seenSongIds.add(track.id);
      track.spotifyRank = trackIdx + 1;
      track.popularity = Math.max(30, Math.round(100 - trackIdx * 4));
      track.playCount = Math.max(500000, Math.round(80000000 * Math.pow(0.85, trackIdx)));
      track.isOfficial = true;
      if (trackIdx === 0 || (topTrackId && track.id === topTrackId)) {
        track.isSpotifyTopResult = true;
        track.isOriginal = true;
        track.popularity = 100;
        track.playCount = 120000000;
      }
      songs.push(track);
      setToCache(`track-${track.id}`, track, 86400);
      setToCache(`track-spotify-${track.id}`, track, 86400);
      trackIdx++;
    }
  }
  for (let i = topTracksFromTopResults.length - 1; i >= 0; i--) {
    const tt = topTracksFromTopResults[i];
    if (!seenSongIds.has(tt.id)) {
      seenSongIds.add(tt.id);
      songs.unshift(tt);
      setToCache(`track-${tt.id}`, tt, 86400);
      setToCache(`track-spotify-${tt.id}`, tt, 86400);
    }
  }
  const artists: any[] = [];
  const rawArtistItems = searchContainer.artists?.items || [];
  for (const wrapper of rawArtistItems) {
    const artistData = wrapper?.data || wrapper?.artist || wrapper;
    const artist = parseArtist(artistData);
    if (artist) {
      artists.push(artist);
      setToCache(`artist-${artist.id}`, artist, 86400);
    }
  }
  const albums: any[] = [];
  const rawAlbumItems = searchContainer.albumsV2?.items || searchContainer.albums?.items || [];
  for (const wrapper of rawAlbumItems) {
    const albumData = wrapper?.data || wrapper?.album || wrapper;
    const album = parseAlbum(albumData);
    if (album) {
      albums.push(album);
    }
  }
  const playlists: any[] = [];
  const rawPlaylistItems = searchContainer.playlists?.items || [];
  for (const wrapper of rawPlaylistItems) {
    const playlistData = wrapper?.data || wrapper?.playlist || wrapper;
    const playlist = parsePlaylist(playlistData);
    if (playlist) {
      playlists.push(playlist);
    }
  }
  if (!topResult || (topResult.type !== "track" && topResult.type !== "artist")) {
    if (songs.length > 0) {
      songs[0].isSpotifyTopResult = true;
      songs[0].isOriginal = true;
      topResult = { type: "track", data: songs[0] };
    } else if (artists.length > 0) {
      topResult = { type: "artist", data: artists[0] };
    } else if (albums.length > 0) {
      topResult = { type: "album", data: albums[0] };
    }
  }
  return { topResult, songs, artists, albums, playlists };
}
__name(parseSearchResults, "parseSearchResults");

function exactNorm(str: string): string {
  return (str || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isVariantTrackTitle(str: string): boolean {
  return /\b(live|remix|version|cover|karaoke|instrumental|slowed|sped up|8d|tribute|reprise|lofi|lo-fi|mashup|unplugged)\b/i.test(str || "");
}

class SpotifySearchService {
  static { __name(this, "SpotifySearchService"); }

  static async search(query: string, limit = 20) {
    const trimmed = (query || "").trim();
    if (!trimmed) {
      return { topResult: null, songs: [], artists: [], albums: [], playlists: [] };
    }
    const qNorm = exactNorm(trimmed);
    const cacheKey = `search-spotify-v5-in-${trimmed.toLowerCase()}-${limit}`;
    const cached = getFromCache(cacheKey);
    if (cached) {
      return cached;
    }

    const fetchV1Search = async (tokenStr: string, qStr: string, typesStr: string, lim: number) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3200);
      try {
        const url = `https://api.spotify.com/v1/search?q=${encodeURIComponent(qStr)}&type=${typesStr}&market=IN&limit=${lim}`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${tokenStr}`,
            Accept: "application/json",
            "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
          }
        });
        clearTimeout(timeout);
        return res;
      } catch {
        clearTimeout(timeout);
        return null;
      }
    };

    const runPathfinderQuery = async (token2: string, sha256Hash: string) => {
      const isV2Hash = sha256Hash === SEARCH_DESKTOP_HASH;
      const variables = isV2Hash
        ? {
            searchTerm: trimmed,
            offset: 0,
            limit,
            numberOfTopResults: 5,
            includeAudiobooks: false,
            includePreReleases: true,
            includeAlbumPreReleases: false,
            includeAuthors: false,
            includeEpisodeContentRatingsV2: false
          }
        : { searchTerm: trimmed, offset: 0, limit, numberOfTopResults: 5 };
      const params = new URLSearchParams({
        operationName: "searchDesktop",
        variables: JSON.stringify(variables),
        extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash } })
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2800);
      try {
        const res = await fetch(`${PATHFINDER_URL}?${params.toString()}`, {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${token2}`,
            "app-platform": "WebPlayer",
            "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
          }
        });
        clearTimeout(timeout);
        return res;
      } catch {
        clearTimeout(timeout);
        return null;
      }
    };

    const fetchPathfinderParsed = async (tokenStr: string) => {
      for (const hash of [preferredSearchHash, preferredSearchHash === SEARCH_DESKTOP_HASH ? SEARCH_DESKTOP_FALLBACK_HASH : SEARCH_DESKTOP_HASH]) {
        try {
          const pfRes = await runPathfinderQuery(tokenStr, hash);
          if (pfRes && pfRes.ok) {
            const pfJson = await pfRes.json();
            const parsed = parseSearchResults(pfJson);
            if (parsed && (parsed.songs.length > 0 || parsed.artists.length > 0)) {
              preferredSearchHash = hash;
              return parsed;
            }
          }
        } catch {}
      }
      return null;
    };

    let token = "";
    try {
      token = await tokenManager.getAccessToken();
    } catch {}

    const v1Lim = Math.min(Math.max(limit, 18), 22);

    // Run Spotify v1/search (market=IN) and Spotify Pathfinder WebPlayer searchDesktop in parallel
    let [v1GenRes, pfParsed] = token
      ? await Promise.all([
          fetchV1Search(token, trimmed, "track,artist,album,playlist", v1Lim),
          fetchPathfinderParsed(token)
        ])
      : [null, null];

    if (v1GenRes && (v1GenRes.status === 401 || v1GenRes.status === 403)) {
      try {
        tokenManager.invalidateToken();
        token = await tokenManager.getAccessToken();
        [v1GenRes, pfParsed] = await Promise.all([
          fetchV1Search(token, trimmed, "track,artist,album,playlist", v1Lim),
          pfParsed ? Promise.resolve(pfParsed) : fetchPathfinderParsed(token)
        ]);
      } catch {}
    }

    let v1GenData: any = null;
    if (v1GenRes && v1GenRes.ok) {
      try { v1GenData = await v1GenRes.json(); } catch {}
    }

    if (v1GenData || pfParsed) {
      const v1GenTracksRaw = (v1GenData?.tracks?.items || []).filter(Boolean);
      const v1GenTracks = v1GenTracksRaw.map((item: any) => parseTrack(item)).filter(Boolean);
      const pfSongs: any[] = pfParsed?.songs || [];

      const mergedSongs: any[] = [];
      const seenSongIds = new Set<string>();

      const pushSong = (track: any) => {
        if (!track || !track.id || seenSongIds.has(track.id)) return;
        seenSongIds.add(track.id);
        const idx = mergedSongs.length;
        track.spotifyRank = idx + 1;
        track.isOfficial = true;
        if (typeof track.popularity !== "number" || track.popularity <= 0) {
          track.popularity = Math.max(35, Math.round(95 - idx * 3));
        }
        track.playCount = Math.max(500000, Math.round(90000000 * Math.pow(0.86, idx)));
        if (idx === 0) {
          track.isSpotifyTopResult = true;
          track.isOriginal = true;
          track.popularity = Math.max(track.popularity || 0, 98);
          track.playCount = 120000000;
        }
        mergedSongs.push(track);
        setToCache(`track-${track.id}`, track, 86400);
        setToCache(`track-spotify-${track.id}`, track, 86400);
      };

      // Decide whether v1/search (market=IN) #1 or Pathfinder searchDesktop #1 should lead:
      // - v1/search (market=IN) has India-market relevance and real popularity scores (0..100).
      // - However, if the top track in v1/search (market=IN) has low popularity (< 52, e.g. regional cover when original isn't tagged for IN in v1 like Pasoori)
      //   OR is a Slowed/Remix variant when the query didn't ask for one and Pathfinder's top track is a studio original,
      //   put Pathfinder's #1 track first.
      const v1Top = v1GenTracks[0];
      const pfTop = pfSongs[0];
      const wantsVariant = isVariantTrackTitle(trimmed);

      if (
        pfTop &&
        (!v1Top ||
          (v1Top.popularity || 0) < 52 ||
          (!wantsVariant && isVariantTrackTitle(v1Top.title) && !isVariantTrackTitle(pfTop.title)))
      ) {
        pushSong(pfTop);
      }

      // Preserve Spotify's natural track order without artificial title-matching reorder
      for (const t of v1GenTracks) pushSong(t);
      for (const t of pfSongs) pushSong(t);

      // Merge artists (market=IN first, then Pathfinder)
      const mergedArtists: any[] = [];
      const seenArtistIds = new Set<string>();
      for (const rawA of v1GenData?.artists?.items || []) {
        const a = parseArtist(rawA);
        if (a && !seenArtistIds.has(a.id)) {
          seenArtistIds.add(a.id);
          mergedArtists.push(a);
          setToCache(`artist-${a.id}`, a, 86400);
        }
      }
      for (const a of pfParsed?.artists || []) {
        if (a && !seenArtistIds.has(a.id)) {
          seenArtistIds.add(a.id);
          mergedArtists.push(a);
        }
      }

      // Merge albums
      const mergedAlbums: any[] = [];
      const seenAlbumIds = new Set<string>();
      for (const rawAl of v1GenData?.albums?.items || []) {
        const al = parseAlbum(rawAl);
        if (al && !seenAlbumIds.has(al.id)) {
          seenAlbumIds.add(al.id);
          mergedAlbums.push(al);
        }
      }
      for (const al of pfParsed?.albums || []) {
        if (al && !seenAlbumIds.has(al.id)) {
          seenAlbumIds.add(al.id);
          mergedAlbums.push(al);
        }
      }

      // Merge playlists
      const mergedPlaylists: any[] = [];
      const seenPlaylistIds = new Set<string>();
      for (const rawPl of v1GenData?.playlists?.items || []) {
        const pl = parsePlaylist(rawPl);
        if (pl && !seenPlaylistIds.has(pl.id)) {
          seenPlaylistIds.add(pl.id);
          mergedPlaylists.push(pl);
        }
      }
      for (const pl of pfParsed?.playlists || []) {
        if (pl && !seenPlaylistIds.has(pl.id)) {
          seenPlaylistIds.add(pl.id);
          mergedPlaylists.push(pl);
        }
      }

      if (mergedPlaylists.length > 0) {
        for (const pl of mergedPlaylists.slice(0, 5)) {
          const cleanId = pl.id.replace(/^spotify-(playlist-)?/, "").replace(/^playlist-/, "");
          const cachedPl = getFromCache(`playlist-spotify-${cleanId}`);
          if (cachedPl && cachedPl.tracks && cachedPl.tracks.length > 0) {
            pl.tracks = cachedPl.tracks;
            pl.totalTracks = cachedPl.tracks.length;
            if (cachedPl.coverImage) pl.coverImage = cachedPl.coverImage;
            if (cachedPl.images) pl.images = cachedPl.images;
          }
        }
      }

      let topResult: any = null;
      const topArtistMatch =
        mergedArtists[0] &&
        exactNorm(mergedArtists[0].name) === qNorm &&
        (!mergedSongs[0] || exactNorm(mergedSongs[0].title) !== qNorm);

      if (topArtistMatch) {
        topResult = { type: "artist", data: mergedArtists[0] };
      } else if (pfParsed?.topResult?.type === "artist" && exactNorm(pfParsed.topResult.data?.name || "") === qNorm) {
        topResult = pfParsed.topResult;
      } else if (mergedSongs.length > 0) {
        topResult = { type: "track", data: mergedSongs[0] };
      } else if (mergedArtists.length > 0) {
        topResult = { type: "artist", data: mergedArtists[0] };
      } else if (mergedAlbums.length > 0) {
        topResult = { type: "album", data: mergedAlbums[0] };
      }

      const finalResult = {
        topResult,
        songs: mergedSongs.slice(0, Math.max(limit, 25)),
        artists: mergedArtists,
        albums: mergedAlbums,
        playlists: mergedPlaylists,
        isExactSpotifyOrder: true
      };

      if (finalResult.songs.length > 0 || finalResult.artists.length > 0) {
        setToCache(cacheKey, finalResult, 600);
        return finalResult;
      }
    }

    return { topResult: null, songs: [], artists: [], albums: [], playlists: [], isExactSpotifyOrder: true };
  }

  static async getSongSuggestions(query: string) {
    const trimmed = (query || "").trim();
    if (!trimmed) return [];
    const cacheKey = `suggestions-spotify-v3-in-${trimmed.toLowerCase()}`;
    const cached = getFromCache(cacheKey);
    if (cached) return cached;
    try {
      const searchRes = await this.search(trimmed, 8);
      const suggestions: any[] = [];
      const seen = new Set<string>();
      if (searchRes.topResult && searchRes.topResult.type === "track") {
        const t = searchRes.topResult.data;
        const key = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ id: t.id, title: t.title, artist: t.artist, album: t.album, type: "song", image: t.images?.small || t.images?.medium });
        }
      }
      for (const t of searchRes.songs) {
        if (suggestions.length >= 8) break;
        const key = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ id: t.id, title: t.title, artist: t.artist, album: t.album, type: "song", image: t.images?.small || t.images?.medium });
        }
      }
      for (const a of searchRes.artists) {
        if (suggestions.length >= 8) break;
        const key = `artist::${a.name.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ id: a.id, title: a.name, artist: "Artist", type: "artist", image: a.image });
        }
      }
      setToCache(cacheKey, suggestions, 300);
      return suggestions;
    } catch {
      return [];
    }
  }

  static async getTrack(id: string) {
    const cleanId = id.replace(/^spotify-(track-)?/, "");
    const cacheKey = `track-${cleanId}`;
    const cached = getFromCache(cacheKey);
    if (cached) return cached;
    try {
      let token = await tokenManager.getAccessToken();
      const params = new URLSearchParams({
        operationName: "getTrack",
        variables: JSON.stringify({ uri: `spotify:track:${cleanId}` }),
        extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: GET_TRACK_HASH } })
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      let res = await fetch(`${PATHFINDER_URL}?${params.toString()}`, {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          "app-platform": "WebPlayer",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        }
      });
      clearTimeout(timeout);
      if (res.status === 401 || res.status === 403) {
        tokenManager.invalidateToken();
        token = await tokenManager.getAccessToken();
        res = await fetch(`${PATHFINDER_URL}?${params.toString()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "app-platform": "WebPlayer",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
          }
        });
      }
      if (!res.ok) return null;
      const payload = await res.json();
      const trackUnion = payload?.data?.trackUnion;
      if (!trackUnion) return null;
      const artists = [...(trackUnion.firstArtist?.items || []), ...(trackUnion.otherArtists?.items || [])];
      const track = parseTrack({
        id: cleanId,
        uri: `spotify:track:${cleanId}`,
        name: trackUnion.name,
        artists: { items: artists },
        albumOfTrack: trackUnion.albumOfTrack,
        duration: trackUnion.duration,
        contentRating: trackUnion.contentRating
      });
      if (track) {
        setToCache(cacheKey, track, 86400);
        setToCache(`track-${id}`, track, 86400);
        return track;
      }
    } catch {}
    return null;
  }

  static async getAlbum(id: string) {
    const cleanId = id.replace(/^spotify-(album-)?/, "").replace(/^album-/, "");
    const cacheKey = `album-spotify-${cleanId}`;
    const cached = getFromCache(cacheKey);
    if (cached && cached.tracks && cached.tracks.length > 0) return cached;
    try {
      const res = await fetch(`https://open.spotify.com/embed/album/${encodeURIComponent(cleanId)}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });
      if (!res.ok) return null;
      const html = await res.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (!match || !match[1]) return null;
      const data = JSON.parse(match[1]);
      const entity = data?.props?.pageProps?.state?.data?.entity;
      if (!entity) return null;
      const albumName = entity.title || entity.name || "Album";
      const artistName = entity.subtitle || "Unknown Artist";
      const rawImages = entity.visualIdentity?.image || [];
      const images = parseImagesFromSources(rawImages.map((img: any) => ({ url: img.url, width: img.maxWidth, height: img.maxHeight })));
      const tracks = (entity.trackList || []).map((t: any, idx: number) => {
        const trackId = (t.uri || "").split(":").pop() || t.id || `track-${idx}`;
        const trackTitle = t.title || `Track ${idx + 1}`;
        const trackArtist = t.subtitle || artistName;
        const durSec = t.duration ? Math.round(t.duration / 1000) : 210;
        const trackObj = {
          id: `spotify-track-${trackId}`,
          title: trackTitle,
          artist: trackArtist,
          artistId: `artist-${encodeURIComponent(trackArtist.toLowerCase())}`,
          album: albumName,
          albumId: `spotify-album-${cleanId}`,
          duration: durSec,
          images,
          provider: "spotify",
          playbackAvailability: true,
          streamUrl: "",
          mimeType: "audio/mp4",
          explicit: !!t.isExplicit,
          spotifyId: trackId,
          spotifyUri: t.uri || `spotify:track:${trackId}`
        };
        setToCache(`track-${trackObj.id}`, trackObj, 86400);
        setToCache(`track-spotify-${trackId}`, trackObj, 86400);
        return trackObj;
      });
      const totalDuration = tracks.reduce((acc: number, t: any) => acc + t.duration, 0);
      const year = entity.releaseDate ? new Date(entity.releaseDate).getFullYear() : 2024;
      const album = {
        id: `spotify-album-${cleanId}`,
        name: albumName,
        artist: artistName,
        artistId: `artist-${encodeURIComponent(artistName.toLowerCase())}`,
        year,
        images,
        image: images.large,
        tracks,
        totalDuration,
        label: "Official Release",
        color: "#1DB954"
      };
      setToCache(cacheKey, album, 86400);
      setToCache(`album-${id}`, album, 86400);
      setToCache(`album-spotify-album-${cleanId}`, album, 86400);
      return album;
    } catch {
      return null;
    }
  }

  static async fetchFullSpotifyPlaylistViaPathfinder(cleanId: string) {
    try {
      const tok = await tokenManager.getAccessToken();
      if (!tok) return null;

      const hash = "7982b11e21535cd2594badc40030b745671b61a1fa66766e569d45e6364f3422";
      let offset = 0;
      let totalCount = 0;
      let playlistTitle = "Spotify Playlist";
      let playlistDesc = "";
      let ownerName = "Spotify";
      let coverImage = "";
      const rawAllItems: any[] = [];
      let pageCount = 0;
      const MAX_PAGES = 30; // allows up to 3000 tracks

      while (pageCount < MAX_PAGES) {
        pageCount++;
        const payload = {
          variables: {
            uri: `spotify:playlist:${cleanId}`,
            offset,
            limit: 100,
            enableWatchFeedEntrypoint: false,
          },
          operationName: "fetchPlaylist",
          extensions: {
            persistedQuery: {
              version: 1,
              sha256Hash: hash,
            },
          },
        };

        const res = await fetch("https://api-partner.spotify.com/pathfinder/v1/query", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tok}`,
            "Content-Type": "application/json",
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "app-platform": "WebPlayer",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(12000),
        });

        if (!res.ok) break;
        const data: any = await res.json();
        const pl = data?.data?.playlistV2;
        if (!pl) break;

        if (pageCount === 1) {
          playlistTitle = pl.name || playlistTitle;
          playlistDesc = pl.description || "";
          ownerName = pl.ownerV2?.data?.name || ownerName;
          const coverSources =
            pl.images?.items?.[0]?.sources ||
            pl.visualIdentity?.squareCoverImage?.image?.data?.sources ||
            [];
          if (Array.isArray(coverSources) && coverSources.length > 0) {
            coverImage = coverSources[coverSources.length - 1]?.url || coverSources[0]?.url;
          }
          totalCount = Number(pl.content?.totalCount) || 0;
        }

        const items = pl.content?.items || [];
        if (!Array.isArray(items) || items.length === 0) break;

        rawAllItems.push(...items);
        offset += items.length;

        if (totalCount > 0 && offset >= totalCount) {
          break;
        }
      }

      if (rawAllItems.length === 0) return null;

      const tracks = rawAllItems.map((item: any, idx: number) => {
        const d = item?.itemV2?.data || {};
        const trackUri = String(d.uri || "");
        const trackId = trackUri.replace(/^spotify:track:/, "") || `track-${idx}`;
        const trackTitle = d.name || `Track ${idx + 1}`;
        const artistsList = d.artists?.items?.map((a: any) => a?.profile?.name).filter(Boolean) || [];
        const trackArtist = artistsList.join(", ") || ownerName;
        const albumName = d.albumOfTrack?.name || playlistTitle;
        const durMs = d.trackDuration?.totalMilliseconds || 0;
        const durSec = durMs > 0 ? Math.round(durMs / 1000) : 210;

        const coverSources = d.albumOfTrack?.coverArt?.sources || [];
        let largeArt = coverSources.find((s: any) => s.width >= 600)?.url || coverSources[0]?.url || coverImage;
        let mediumArt = coverSources.find((s: any) => s.width >= 250 && s.width < 600)?.url || largeArt;
        let smallArt = coverSources.find((s: any) => s.width < 250)?.url || mediumArt;

        if (!largeArt) {
          const fallbackArt = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&auto=format&fit=crop&q=80";
          largeArt = fallbackArt;
          mediumArt = fallbackArt;
          smallArt = fallbackArt;
        }

        const trackImages = { small: smallArt, medium: mediumArt, large: largeArt };

        const trackObj = {
          id: `spotify-track-${trackId}`,
          title: trackTitle,
          artist: trackArtist,
          artistId: `artist-${encodeURIComponent(trackArtist.toLowerCase())}`,
          album: albumName,
          albumId: `spotify-playlist-${cleanId}`,
          duration: durSec,
          images: trackImages,
          provider: "spotify",
          playbackAvailability: true,
          streamUrl: "",
          mimeType: "audio/mp4",
          explicit: d.contentRating?.label === "EXPLICIT",
          spotifyId: trackId,
          spotifyUri: trackUri || `spotify:track:${trackId}`,
        };

        setToCache(`track-${trackObj.id}`, trackObj, 86400);
        setToCache(`track-spotify-${trackId}`, trackObj, 86400);
        return trackObj;
      });

      if (!coverImage && tracks.length > 0) {
        coverImage = tracks[0].images?.large || tracks[0].images?.medium || "";
      }

      return {
        id: `spotify-playlist-${cleanId}`,
        title: playlistTitle,
        description: playlistDesc || `Playlist • ${ownerName} • ${tracks.length} songs`,
        coverImage,
        image: coverImage,
        images: { small: coverImage, medium: coverImage, large: coverImage },
        userId: ownerName,
        isPublic: true,
        tracks,
        totalTracks: tracks.length,
        createdAt: "2024-01-01",
        updatedAt: new Date().toISOString().split("T")[0],
        likesCount: 10000,
        color: "#1DB954",
      };
    } catch (err: any) {
      console.warn(`[SpotifySearchService] Pathfinder full playlist fetch failed for ${cleanId}:`, err?.message || err);
      return null;
    }
  }

  static async getPlaylist(id: string) {
    const cleanId = id.replace(/^spotify-(playlist-)?/, "").replace(/^playlist-/, "");
    const cacheKey = `playlist-spotify-${cleanId}`;
    const cached = getFromCache(cacheKey);
    if (cached && cached.tracks && cached.tracks.length > 0) {
      const isArtworkLeaked =
        cached.tracks.length > 1 &&
        cached.tracks[0]?.images?.large === cached.images?.large &&
        cached.tracks[1]?.images?.large === cached.images?.large;
      if (!isArtworkLeaked) {
        return cached;
      }
    }

    // 1. Try full Pathfinder GraphQL extractor first (extracts all 100+, 200+, 1000+ tracks!)
    const fullPlaylist = await this.fetchFullSpotifyPlaylistViaPathfinder(cleanId);
    if (fullPlaylist && fullPlaylist.tracks && fullPlaylist.tracks.length > 0) {
      setToCache(cacheKey, fullPlaylist, 86400);
      setToCache(`playlist-${id}`, fullPlaylist, 86400);
      setToCache(`playlist-resolved-${id}`, fullPlaylist, 86400);
      setToCache(`playlist-spotify-playlist-${cleanId}`, fullPlaylist, 86400);
      setToCache(`playlist-resolved-spotify-playlist-${cleanId}`, fullPlaylist, 86400);
      return fullPlaylist;
    }

    try {
      const res = await fetch(`https://open.spotify.com/embed/playlist/${encodeURIComponent(cleanId)}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });
      if (!res.ok) return null;
      const html = await res.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (!match || !match[1]) return null;
      const data = JSON.parse(match[1]);
      if (data?.props?.pageProps?.status === 404) return null;
      const entity = data?.props?.pageProps?.state?.data?.entity;
      if (!entity) return null;
      const playlistTitle = entity.title || entity.name || "Playlist";
      const ownerName = entity.subtitle || "Spotify";
      const rawImages = entity.visualIdentity?.image || [];
      const playlistImages = parseImagesFromSources(rawImages.map((img: any) => ({ url: img.url, width: img.maxWidth, height: img.maxHeight })));
      const rawTrackList = entity.trackList || [];
      const trackImagesMap = new Map<string, any>();
      const missingArtworkIds: string[] = [];
      for (const t of rawTrackList) {
        const trackId = (t.uri || "").split(":").pop() || t.id;
        if (!trackId) continue;
        const cachedArt = getFromCache(`artwork-spotify-track-${trackId}`);
        if (cachedArt && cachedArt.large && cachedArt.large !== playlistImages.large) {
          trackImagesMap.set(trackId, cachedArt);
          continue;
        }
        const cachedTrack = getFromCache(`track-spotify-${trackId}`) || getFromCache(`track-${trackId}`);
        if (cachedTrack?.images?.large && cachedTrack.images.large !== playlistImages.large) {
          trackImagesMap.set(trackId, cachedTrack.images);
          continue;
        }
        missingArtworkIds.push(trackId);
      }
      const BATCH_SIZE = 25;
      const cappedMissingIds = missingArtworkIds.slice(0, 50);
      for (let i = 0; i < cappedMissingIds.length; i += BATCH_SIZE) {
        const batch = cappedMissingIds.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          batch.map(async tid => {
            try {
              const oRes = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/track/${encodeURIComponent(tid)}`, {
                signal: AbortSignal.timeout(2500),
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                  Accept: "application/json"
                }
              });
              if (oRes.ok) {
                const oData = await oRes.json();
                const rawThumb = oData.thumbnail_url;
                if (rawThumb) {
                  const trackImages = {
                    small: rawThumb.replace("ab67616d00001e02", "ab67616d00004851"),
                    medium: rawThumb,
                    large: rawThumb.replace("ab67616d00001e02", "ab67616d0000b273")
                  };
                  trackImagesMap.set(tid, trackImages);
                  setToCache(`artwork-spotify-track-${tid}`, trackImages, 86400 * 7);
                }
              }
            } catch {}
          })
        );
      }
      const tracks = rawTrackList.map((t: any, idx: number) => {
        const trackId = (t.uri || "").split(":").pop() || t.id || `track-${idx}`;
        const trackTitle = t.title || `Track ${idx + 1}`;
        const trackArtist = t.subtitle || ownerName;
        const durSec = t.duration ? Math.round(t.duration / 1000) : 210;
        let trackImages = trackImagesMap.get(trackId);
        if (!trackImages) {
          const firstArtistName = trackArtist.split(/,\s*|\s*&\s*|\s*feat\.?\s*/i)[0]?.trim().toLowerCase();
          const artistThumb = firstArtistName ? SPOTIFY_CDN_THUMBNAIL_MAP[firstArtistName] : undefined;
          if (artistThumb) {
            trackImages = { small: artistThumb, medium: artistThumb, large: artistThumb };
          } else if (playlistImages.large) {
            trackImages = playlistImages;
          } else {
            const fallbackArt = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&auto=format&fit=crop&q=80";
            trackImages = { small: fallbackArt, medium: fallbackArt, large: fallbackArt };
          }
        }
        const trackObj = {
          id: `spotify-track-${trackId}`,
          title: trackTitle,
          artist: trackArtist,
          artistId: `artist-${encodeURIComponent(trackArtist.toLowerCase())}`,
          album: playlistTitle,
          albumId: `spotify-playlist-${cleanId}`,
          duration: durSec,
          images: trackImages,
          provider: "spotify",
          playbackAvailability: true,
          streamUrl: "",
          mimeType: "audio/mp4",
          explicit: !!t.isExplicit,
          spotifyId: trackId,
          spotifyUri: t.uri || `spotify:track:${trackId}`
        };
        setToCache(`track-${trackObj.id}`, trackObj, 86400);
        setToCache(`track-spotify-${trackId}`, trackObj, 86400);
        return trackObj;
      });
      const likesCount = 10000;
      const desc = entity.description || `Playlist \u2022 ${ownerName}`;
      const color = entity.visualIdentity?.squareCoverImage?.extractedColorSet?.highContrast?.backgroundTintedBase
        ? `#${Math.abs(entity.visualIdentity.squareCoverImage.extractedColorSet.highContrast.backgroundTintedBase.red).toString(16).padStart(2, "0")}${Math.abs(entity.visualIdentity.squareCoverImage.extractedColorSet.highContrast.backgroundTintedBase.green).toString(16).padStart(2, "0")}${Math.abs(entity.visualIdentity.squareCoverImage.extractedColorSet.highContrast.backgroundTintedBase.blue).toString(16).padStart(2, "0")}`
        : "#1DB954";
      const playlist = {
        id: `spotify-playlist-${cleanId}`,
        title: playlistTitle,
        description: desc,
        coverImage: playlistImages.large,
        image: playlistImages.large,
        images: playlistImages,
        userId: ownerName,
        isPublic: true,
        tracks,
        totalTracks: tracks.length,
        createdAt: "2024-01-01",
        updatedAt: new Date().toISOString().split("T")[0],
        likesCount,
        color
      };
      setToCache(cacheKey, playlist, 86400);
      setToCache(`playlist-${id}`, playlist, 86400);
      setToCache(`playlist-resolved-${id}`, playlist, 86400);
      setToCache(`playlist-spotify-playlist-${cleanId}`, playlist, 86400);
      setToCache(`playlist-resolved-spotify-playlist-${cleanId}`, playlist, 86400);
      return playlist;
    } catch (e) {
      console.warn(`[SpotifySearchService] Failed to load playlist ${cleanId}:`, e);
      return null;
    }
  }

      static async getArtist(id: string) {
    if (!id || typeof id !== "string") return null;
    const rawClean = id.replace(/^spotify-(artist-)?/i, "").replace(/^artist-/i, "").trim();
    if (!rawClean) return null;
    const cacheKey = `artist-spotify-resolved-v3-${rawClean.toLowerCase()}`;
    const cached = getFromCache(cacheKey);
    if (cached && cached.topTracks && cached.topTracks.length > 0) return cached;

    const aliasMatch = resolveArtist(rawClean);
    const canonicalName = aliasMatch ? aliasMatch.entry.canonicalName : decodeURIComponent(rawClean).replace(/[-_]/g, " ").trim();
    
    // Check if rawClean is a 22-char Spotify ID or if aliasMatch has a 22-char Spotify ID
    let spotifyId = /^[0-9A-Za-z]{22}$/.test(rawClean) ? rawClean : "";
    if (!spotifyId && aliasMatch) {
      const foundId = aliasMatch.entry.aliases.find(a => /^[0-9A-Za-z]{22}$/.test(a));
      if (foundId) spotifyId = foundId;
    }
    if (!spotifyId && (KNOWN_SPOTIFY_IDS as any)[canonicalName.toLowerCase()]) {
      const knownId = (KNOWN_SPOTIFY_IDS as any)[canonicalName.toLowerCase()]?.id;
      if (knownId && /^[0-9A-Za-z]{22}$/.test(knownId)) spotifyId = knownId;
    }

    let artistName = canonicalName;
    let artistImage = (aliasMatch && aliasMatch.entry.portraitUrl) || getArtistPortrait(canonicalName) || "";
    let followers = (aliasMatch && aliasMatch.entry.followers) || 5800000;
    let genres = (aliasMatch && aliasMatch.entry.genres) || ["Pop", "Music"];
    let bio = (aliasMatch && aliasMatch.entry.bio) || `${canonicalName} is featured on HeadPhonix with official chart-topping releases and authentic Spotify tracks.`;
    let topTracks: any[] = [];
    let albums: any[] = [];

    // Helper to verify track association with artist
    const isTrackAssociated = (trackArtist: string, trackTitle: string) => {
      const tArt = (trackArtist || "").toLowerCase();
      const target = (artistName || canonicalName).toLowerCase();
      const words = target.split(" ").filter(w => w.length > 2);
      
      const isDirectMatch = tArt.includes(target) || isArtistAliasMatch(tArt, target);
      const isWordMatch = words.length > 0 && words.some(w => tArt.includes(w));
      const isAliasMatch = aliasMatch ? aliasMatch.entry.aliases.some(al => tArt.includes(al.toLowerCase())) : false;
      
      const tTitle = (trackTitle || "").toLowerCase();
      const isGarbage = tTitle.includes("how to") || tTitle.includes("tutorial") || tTitle.includes("create spotify") || tTitle.includes("claim your") || tTitle.includes("everything you need to know");

      return !isGarbage && (isDirectMatch || isWordMatch || isAliasMatch);
    };

    // 1. If we have a 22-char Spotify ID, fetch official Spotify Embed tracks with authentic song album art
    if (spotifyId) {
      try {
        const embedRes = await fetch(`https://open.spotify.com/embed/artist/${encodeURIComponent(spotifyId)}`, {
          signal: AbortSignal.timeout(4500),
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
          }
        });
        if (embedRes.ok) {
          const html = await embedRes.text();
          const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
          if (match && match[1]) {
            const data = JSON.parse(match[1]);
            const entity = data?.props?.pageProps?.state?.data?.entity;
            if (entity && (entity.name || entity.title)) {
              if (!artistName || artistName === spotifyId) {
                artistName = entity.name || entity.title;
              }
              const rawImages = entity.visualIdentity?.image || [];
              if (rawImages.length > 0) {
                const parsedImgs = parseImagesFromSources(rawImages.map((img: any) => ({ url: img.url, width: img.maxWidth, height: img.maxHeight })));
                if (parsedImgs.large && !parsedImgs.large.includes("unsplash")) {
                  artistImage = parsedImgs.large;
                }
              }
              const rawTrackList = entity.trackList || [];
              if (rawTrackList.length > 0) {
                // Fetch authentic album covers for every track
                const trackImagesMap = new Map<string, any>();
                const missingArtworkIds: string[] = [];

                for (const t of rawTrackList) {
                  const trackId = (t.uri || "").split(":").pop() || t.id;
                  if (!trackId) continue;
                  const cachedArt = getFromCache(`artwork-spotify-track-${trackId}`);
                  if (cachedArt && cachedArt.large && !cachedArt.large.includes("ab676161")) {
                    trackImagesMap.set(trackId, cachedArt);
                    continue;
                  }
                  const cachedTrack = getFromCache(`track-spotify-${trackId}`) || getFromCache(`track-${trackId}`);
                  if (cachedTrack?.images?.large && !cachedTrack.images.large.includes("ab676161")) {
                    trackImagesMap.set(trackId, cachedTrack.images);
                    continue;
                  }
                  missingArtworkIds.push(trackId);
                }

                if (missingArtworkIds.length > 0) {
                  await Promise.allSettled(missingArtworkIds.map(async (tid) => {
                    try {
                      const oRes = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/track/${encodeURIComponent(tid)}`, {
                        signal: AbortSignal.timeout(3500),
                        headers: {
                          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                          Accept: "application/json"
                        }
                      });
                      if (oRes.ok) {
                        const oData = await oRes.json();
                        const rawThumb = oData.thumbnail_url;
                        if (rawThumb) {
                          const trackImages = {
                            small: rawThumb.replace("ab67616d00001e02", "ab67616d00004851"),
                            medium: rawThumb,
                            large: rawThumb.replace("ab67616d00001e02", "ab67616d0000b273")
                          };
                          trackImagesMap.set(tid, trackImages);
                          setToCache(`artwork-spotify-track-${tid}`, trackImages, 86400 * 7);
                        }
                      }
                    } catch {}
                  }));
                }

                topTracks = rawTrackList
                  .filter((t: any) => isTrackAssociated(t.subtitle || artistName, t.title || ""))
                  .map((t: any, idx: number) => {
                    const trackId = (t.uri || "").split(":").pop() || t.id || `track-${idx}`;
                    const trackTitle = t.title || `Track ${idx + 1}`;
                    const trackArtist = t.subtitle || artistName;
                    const durSec = t.duration ? Math.round(t.duration / 1000) : 210;
                    const trackImages = trackImagesMap.get(trackId) || parseImagesFromSources([]);
                    return {
                      id: `spotify-track-${trackId}`,
                      title: trackTitle,
                      artist: trackArtist,
                      artistId: `spotify-artist-${spotifyId}`,
                      album: `${trackTitle} - Single`,
                      albumId: `spotify-album-${trackId}`,
                      duration: durSec,
                      images: trackImages,
                      provider: "spotify",
                      playbackAvailability: true,
                      streamUrl: "",
                      mimeType: "audio/mp4",
                      explicit: !!t.isExplicit,
                      spotifyId: trackId,
                      spotifyUri: t.uri || `spotify:track:${trackId}`,
                      isOfficial: true
                    };
                  });
              }
            }
          }
        }
      } catch (e) {
        // Embed fallback
      }
      if (!artistName || artistName === spotifyId) {
        try {
          const oRes = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/artist/${encodeURIComponent(spotifyId)}`, {
            signal: AbortSignal.timeout(3500),
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
              Accept: "application/json"
            }
          });
          if (oRes.ok) {
            const oData = await oRes.json();
            if (oData?.title) artistName = oData.title;
            if (!artistImage && oData?.thumbnail_url) {
              artistImage = oData.thumbnail_url.replace("ab67616100005174", "ab6761610000e5eb");
            }
          }
        } catch {}
      }
    }

    // 2. If topTracks has fewer than 5 tracks, search Spotify catalog for verified tracks
    if (topTracks.length < 5) {
      try {
        const searchTarget = artistName || canonicalName;
        const searchRes = await SpotifySearchService.search(searchTarget, 30);
        
        if (searchRes.artists && searchRes.artists.length > 0) {
          const exactArtist = searchRes.artists.find(a => 
            a.name.toLowerCase() === searchTarget.toLowerCase() || 
            isArtistAliasMatch(a.name, searchTarget) ||
            (aliasMatch && aliasMatch.entry.aliases.some(al => a.name.toLowerCase().includes(al.toLowerCase())))
          ) || searchRes.artists[0];

          if (exactArtist) {
            if (!artistName || artistName === rawClean) artistName = exactArtist.name;
            if (!artistImage && exactArtist.image && !exactArtist.image.includes("unsplash")) {
              artistImage = exactArtist.image;
            }
          }
        }

        if (searchRes.songs && searchRes.songs.length > 0) {
          const filteredSongs = searchRes.songs.filter(s => isTrackAssociated(s.artist || "", s.title || ""));

          if (filteredSongs.length > 0) {
            const existingTitles = new Set(topTracks.map(t => t.title.toLowerCase()));
            for (const s of filteredSongs) {
              if (!existingTitles.has(s.title.toLowerCase())) {
                existingTitles.add(s.title.toLowerCase());
                topTracks.push(s);
              }
              if (topTracks.length >= 25) break;
            }
          }
        }

        if (searchRes.albums && searchRes.albums.length > 0) {
          albums = searchRes.albums.filter(al => isTrackAssociated(al.artist || "", al.name || "")).slice(0, 10);
        }
      } catch (e) {
        console.warn("[SpotifySearchService] Search fallback for artist failed:", e);
      }
    }

    // 3. Fallback to JioSaavn if still empty
    if (topTracks.length === 0) {
      try {
        const saavnRes = await fetch(`https://www.jiosaavn.com/api.php?__call=autocomplete.get&query=${encodeURIComponent(canonicalName)}&_format=json&_marker=0&ctx=web6dot0`, {
          signal: AbortSignal.timeout(3000)
        });
        if (saavnRes.ok) {
          const sData = await saavnRes.json();
          if (sData?.topquery?.data?.[0]) {
            const topItem = sData.topquery.data[0];
            if (topItem.type === "artist" && topItem.id) {
              const detailsRes = await fetch(`https://www.jiosaavn.com/api.php?__call=artist.getArtistPageDetails&artistId=${topItem.id}&_format=json&_marker=0&api_version=4&ctx=web6dot0`, {
                signal: AbortSignal.timeout(4000)
              });
              if (detailsRes.ok) {
                const dData = await detailsRes.json();
                if (dData.topSongs && Array.isArray(dData.topSongs)) {
                  topTracks = dData.topSongs
                    .filter((item: any) => isTrackAssociated(item.more_info?.primary_artists || artistName, item.title || ""))
                    .slice(0, 20)
                    .map((item: any, idx: number) => {
                      const songImg = item.image ? item.image.replace(/(50x50|150x150)/g, "500x500") : "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80";
                      return {
                        id: `saavn-${item.id || idx}`,
                        title: item.title ? item.title.replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, "&") : "Song",
                        artist: item.more_info?.primary_artists || artistName,
                        artistId: `spotify-artist-${spotifyId || rawClean}`,
                        album: item.more_info?.album || `${item.title} - Single`,
                        albumId: `album-${item.more_info?.album_id || item.id}`,
                        duration: parseInt(item.more_info?.duration || "210", 10),
                        images: {
                          small: songImg,
                          medium: songImg,
                          large: songImg
                        },
                        provider: "open-authorized-music",
                        playbackAvailability: true,
                        streamUrl: "",
                        mimeType: "audio/mp4",
                        explicit: item.explicit_content === "1",
                        isOfficial: true
                      };
                    });
                }
              }
            }
          }
        }
      } catch (e) {}
    }

    if (!artistImage || artistImage.includes("unsplash")) {
      artistImage = SPOTIFY_CDN_THUMBNAIL_MAP[artistName.toLowerCase()] || 
                    SPOTIFY_CDN_THUMBNAIL_MAP[canonicalName.toLowerCase()] || 
                    getArtistPortrait(artistName) || 
                    getArtistPortrait(canonicalName) || 
                    "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80";
    }

    const finalArtist = {
      id: spotifyId ? `spotify-artist-${spotifyId}` : (id.startsWith("spotify-") ? id : `spotify-artist-${rawClean}`),
      name: artistName,
      image: artistImage,
      followers,
      monthlyListeners: Math.round(followers * 2.8),
      genres,
      bio,
      verified: true,
      topTracks,
      albums,
      singles: topTracks.filter(t => (t.album || "").toLowerCase().includes("single"))
    };

    setToCache(cacheKey, finalArtist, 86400);
    setToCache(`artist-${id}`, finalArtist, 86400);
    if (spotifyId) {
      setToCache(`artist-spotify-artist-${spotifyId}`, finalArtist, 86400);
    }

    return finalArtist;
  }

}

export { SpotifySearchService };
