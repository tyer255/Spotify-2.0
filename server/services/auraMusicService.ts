import dns from "node:dns";
import {
  AURA_API_BASE,
  AudioStreamResolver,
  cleanDisplayArtistName,
  createEchoSaavnDownloadLinks,
  decodeHtmlEntities,
  fetchJioSaavnApi,
  isDirectPlayableCdnUrl,
  selectBestEchoMatch,
  toAuraTrackParam,
  tokenizeEcho
} from "./AudioStreamResolver.ts";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {}

const embeddedLyricsCache = new Map<string, any>();

export function extractVideoId(rawId?: string): string | null {
  if (!rawId || typeof rawId !== "string") return null;
  const cleaned = rawId
    .trim()
    .replace(/^(yt-track-|yt-album-|yt-artist-|yt-playlist-|yt-|jin-track-|jin-|youtube:|ytm-)/, "");
  return cleaned || null;
}

const FALLBACK_ARTWORK =
  "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80";

function parseMetricCount(val: any, fallback: number): number {
  if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.round(val));
  if (typeof val === "string") {
    const m = val.trim().match(/^([\d.,]+)\s*([kmb])?/i);
    if (m && m[1]) {
      const base = parseFloat(m[1].replace(/,/g, ""));
      if (Number.isFinite(base)) {
        const unit = (m[2] || "").toUpperCase();
        const mult = unit === "B" ? 1e9 : unit === "M" ? 1e6 : unit === "K" ? 1e3 : 1;
        return Math.max(0, Math.round(base * mult));
      }
    }
  }
  return fallback;
}

function upgradeSaavnImage(imgUrl?: string): { small: string; medium: string; large: string } {
  if (
    !imgUrl ||
    typeof imgUrl !== "string" ||
    !imgUrl.startsWith("http") ||
    imgUrl.includes("jiosaavn.com/_i/") ||
    imgUrl.includes("artist-default-")
  ) {
    return { small: FALLBACK_ARTWORK, medium: FALLBACK_ARTWORK, large: FALLBACK_ARTWORK };
  }
  const httpsImg = imgUrl.replace(/^http:\/\//i, "https://");
  return {
    small: httpsImg.replace(/150x150|500x500/, "50x50"),
    medium: httpsImg.replace(/50x50|500x500/, "150x150"),
    large: httpsImg.replace(/50x50|150x150/, "500x500")
  };
}

export function normalizeSaavnRawSong(song: any): any {
  if (!song || (!song.id && !song.title && !song.name)) return null;
  const rawId = String(song.id || "").trim();
  const id = rawId.startsWith("trk-") ? rawId : `trk-${rawId}`;
  const title = decodeHtmlEntities(song.title || song.name || song.song || "Unknown Title");
  const primaryArtistsArr =
    song.more_info?.artistMap?.primary_artists ||
    song.artists?.primary ||
    song.more_info?.artistMap?.artists ||
    [];
  const artist =
    Array.isArray(primaryArtistsArr) && primaryArtistsArr.length > 0
      ? primaryArtistsArr
          .map((a: any) => decodeHtmlEntities(a.name || ""))
          .filter(Boolean)
          .join(", ")
      : decodeHtmlEntities(
          song.primaryArtists ||
            song.more_info?.music ||
            song.more_info?.singers ||
            song.subtitle ||
            "Unknown Artist"
        );
  const firstArtistId = primaryArtistsArr[0]?.id
    ? `art-${primaryArtistsArr[0].id}`
    : `art-${encodeURIComponent(artist.split(",")[0].trim().toLowerCase().replace(/\s+/g, "-"))}`;

  const album = decodeHtmlEntities(
    song.more_info?.album || song.album?.name || song.album || "Single"
  );
  const rawAlbId = song.more_info?.album_id || song.album?.id || "";
  const albumId = rawAlbId ? `alb-${rawAlbId}` : `alb-${rawId}`;
  const duration = Number(song.more_info?.duration || song.duration || 210);
  const releaseYear = Number(song.year || 2024);

  const encryptedMediaUrl = song.more_info?.encrypted_media_url || song.encrypted_media_url || "";
  const downloadLinks = encryptedMediaUrl
    ? createEchoSaavnDownloadLinks(encryptedMediaUrl, song.more_info?.["320kbps"] !== "false")
    : Array.isArray(song.downloadUrl)
      ? song.downloadUrl
          .filter((d: any) => d && typeof d.url === "string")
          .map((d: any) => ({
            quality: String(d.quality || "320kbps"),
            kbps: parseInt(String(d.quality || "320"), 10) || 320,
            url: d.url.replace(/^http:\/\//i, "https://")
          }))
          .sort((a: any, b: any) => b.kbps - a.kbps)
      : [];

  const directUrls = downloadLinks.map((d: any) => d.url).filter(Boolean);
  const primaryStream =
    directUrls[0] || `${AURA_API_BASE}/track/${encodeURIComponent(id)}/stream`;
  const imgs = upgradeSaavnImage(
    typeof song.image === "string"
      ? song.image
      : Array.isArray(song.image)
        ? song.image[song.image.length - 1]?.url
        : ""
  );

  if (directUrls.length > 0) {
    AudioStreamResolver.rememberTrackMeta(id, title, artist, duration);
  }

  return {
    id,
    title,
    artist,
    artistId: firstArtistId,
    album,
    albumId,
    duration,
    releaseYear,
    releaseDate: song.more_info?.release_date || `${releaseYear}-01-01`,
    language: song.language
      ? String(song.language).charAt(0).toUpperCase() + String(song.language).slice(1)
      : "Music",
    quality: "320 kbps AAC",
    images: imgs,
    provider: "echo_320kbps_saavn",
    playbackAvailability: true,
    streamUrl: primaryStream,
    directSourceUrl: directUrls[0] || undefined,
    fallbackUrls: directUrls.length > 0 ? directUrls : [primaryStream],
    mimeType: "audio/mp4",
    explicit: song.explicit_content === "1" || Boolean(song.explicitContent),
    genre: song.language || "Music",
    plays: Number(song.play_count || song.playCount || 5000000),
    color: "#1DB954",
    dna: {
      summary: `${title} by ${artist} (${releaseYear})`,
      source: "Echo 320kbps Engine",
      keyInsight: decodeHtmlEntities(song.more_info?.label || song.label || "Official 320kbps Master")
    },
    lyrics: undefined,
    _verifiedOfficialStream: directUrls.length > 0
  };
}

export function normalizeAuraTrack(item: any): any {
  if (!item) return null;
  if (item.more_info?.encrypted_media_url || item.encrypted_media_url || Array.isArray(item.downloadUrl)) {
    return normalizeSaavnRawSong(item);
  }
  const id = String(item.id || `trk-${Date.now()}`);
  const title = String(item.title || item.name || "Unknown Title").trim();
  const artist = String(item.artist || "Unknown Artist").trim();
  const artistId = String(
    item.artistId ||
      `art-${encodeURIComponent(artist.split(",")[0].trim().toLowerCase().replace(/\s+/g, "-"))}`
  );
  const album = String(item.album || "Single").trim();
  const albumId = String(item.albumId || `alb-${id.replace(/^(trk-|lossless-|ytm-)/, "")}`);
  const duration = Number(item.duration || 210);
  const releaseYear = Number(item.releaseYear || 2024);

  const highImg =
    item.images?.large ||
    item.thumbnail?.sizes?.high ||
    item.thumbnail?.url ||
    item.artworkURL ||
    item.image ||
    FALLBACK_ARTWORK;
  const medImg = item.images?.medium || item.thumbnail?.sizes?.medium || highImg;
  const smallImg = item.images?.small || item.thumbnail?.sizes?.small || medImg;

  const streamEndpoint =
    item.endpoints?.stream || `${AURA_API_BASE}/track/${encodeURIComponent(id)}/stream`;
  const rawDirect =
    typeof item.directSourceUrl === "string" && isDirectPlayableCdnUrl(item.directSourceUrl)
      ? item.directSourceUrl.trim()
      : "";
  const rawStream = typeof item.streamUrl === "string" ? item.streamUrl.trim() : "";
  const directStreamProp = isDirectPlayableCdnUrl(rawStream) ? rawStream : "";

  const primaryStream = rawDirect || directStreamProp || streamEndpoint;
  const fallbackUrls =
    Array.isArray(item.fallbackUrls) && item.fallbackUrls.length > 0
      ? item.fallbackUrls.filter(
          (u: any) =>
            typeof u === "string" &&
            (u.startsWith("http") || u.startsWith("/api/lossless/") || u.startsWith("youtube:"))
        )
      : [rawDirect, directStreamProp, primaryStream].filter(
          (u) =>
            typeof u === "string" &&
            (u.startsWith("http") || u.startsWith("/api/lossless/") || u.startsWith("youtube:"))
        );

  const mimeType =
    item.mimeType ||
    (primaryStream.includes("/api/lossless/")
      ? "audio/mpeg"
      : id.startsWith("lossless-") || primaryStream.includes("tracks.monochrome.st")
        ? "audio/flac"
        : "audio/mp4");

  AudioStreamResolver.rememberTrackMeta(id, title, artist, duration);
  if (rawDirect || directStreamProp) {
    AudioStreamResolver.primeCache(
      id,
      title,
      artist,
      id,
      [rawDirect || directStreamProp, ...fallbackUrls],
      duration,
      mimeType
    );
  }

  let plainLyricsStr: string | undefined;
  if (typeof item.lyrics === "string" && item.lyrics.trim().length > 0) {
    plainLyricsStr = item.lyrics.trim();
  } else if (Array.isArray(item.lyrics) && item.lyrics.length > 0) {
    const parsedLines = item.lyrics
      .filter((l: any) => l && (typeof l === "string" || typeof l.text === "string"))
      .map((l: any) => {
        if (typeof l === "string") {
          return { time: -1, startTimeMs: -1, text: l.trim() };
        }
        const sec = Number(l.timeSec ?? l.time ?? 0);
        return {
          time: Number(sec.toFixed(3)),
          startTimeMs: Math.round(sec * 1000),
          text: String(l.text || "").trim()
        };
      })
      .filter((l: any) => l.text.length > 0);
    if (parsedLines.length > 0) {
      plainLyricsStr = parsedLines.map((l: any) => l.text).join("\n");
      embeddedLyricsCache.set(id, {
        trackId: id,
        title,
        artist,
        synced: parsedLines.some((l: any) => l.time > 0),
        unavailable: false,
        plainLyrics: plainLyricsStr,
        lines: parsedLines
      });
    }
  }

  return {
    id,
    title,
    artist,
    artistId,
    album,
    albumId,
    duration,
    releaseYear,
    releaseDate: `${releaseYear}-01-01`,
    language: item.language || "Music",
    quality: item.quality || (mimeType === "audio/flac" ? "Lossless FLAC" : "320 kbps AAC"),
    images: {
      small: smallImg || FALLBACK_ARTWORK,
      medium: medImg || FALLBACK_ARTWORK,
      large: highImg || FALLBACK_ARTWORK
    },
    provider: item.provider || "echo_engine",
    playbackAvailability: true,
    streamUrl: primaryStream,
    directSourceUrl: rawDirect || directStreamProp || undefined,
    fallbackUrls,
    mimeType,
    explicit: Boolean(item.explicit),
    genre: item.language || "Music",
    plays: Number(item.plays || 5000000),
    color: "#1DB954",
    dna: item.dna || null,
    lyrics: plainLyricsStr,
    _verifiedOfficialStream: Boolean(rawDirect || directStreamProp)
  };
}

function parseDurationString(str?: string): number {
  if (!str || typeof str !== "string") return 210;
  const parts = str
    .trim()
    .split(":")
    .map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 210;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 210;
}

// ============================================================================
// ECHO MUSIC INNERTUBE (WEB_REMIX) SEARCH ENGINE
// Ported from Echo-Music: YouTube.kt, SearchPage.kt, SearchSummaryPage.kt, Runs.kt
// ============================================================================
const ECHO_WEB_REMIX_VERSION = "1.20260213.01.00";
const ECHO_WEB_REMIX_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
const ECHO_FILTER_SONG = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";

function splitRunsBySeparator(runs?: any[]): any[][] {
  if (!Array.isArray(runs) || runs.length === 0) return [];
  const res: any[][] = [];
  let tmp: any[] = [];
  for (const run of runs) {
    if (run?.text === " • " || String(run?.text || "").trim() === "•") {
      res.push(tmp);
      tmp = [];
    } else {
      tmp.push(run);
    }
  }
  res.push(tmp);
  return res.filter((g) => g.length > 0);
}

function cleanSplitRuns(groups: any[][]): any[][] {
  if (groups.length === 0) return groups;
  const firstRun = groups[0]?.[0];
  const firstText = String(firstRun?.text || "").trim();
  const hasNav = Boolean(firstRun?.navigationEndpoint);
  const hasSep = /[&,]/.test(firstText);
  if (hasNav || hasSep) {
    return groups;
  }
  return groups.slice(1);
}

function oddElementRuns(runs?: any[]): any[] {
  if (!Array.isArray(runs)) return [];
  return runs.filter((_, idx) => idx % 2 === 0);
}

function upgradeYtMusicThumbnail(thumbs?: any[]): { small: string; medium: string; large: string } {
  if (!Array.isArray(thumbs) || thumbs.length === 0) {
    return { small: FALLBACK_ARTWORK, medium: FALLBACK_ARTWORK, large: FALLBACK_ARTWORK };
  }
  const rawThumb = String(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url || FALLBACK_ARTWORK);
  if (rawThumb.includes("googleusercontent.com") || rawThumb.includes("ggpht.com")) {
    const small = rawThumb.replace(/=w\d+-h\d+.*$|=s\d+.*$/, "=w226-h226-l90-rj");
    const high = rawThumb.replace(/=w\d+-h\d+.*$|=s\d+.*$/, "=w544-h544-l90-rj");
    return { small, medium: high, large: high };
  }
  return { small: rawThumb, medium: rawThumb, large: rawThumb };
}

function parseEchoResponsiveRenderer(
  r: any,
  isFilteredSongSearch = false
): { kind: "song" | "video" | "artist" | "album" | "playlist"; item: any } | null {
  if (!r) return null;
  const titleRuns =
    r?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const title = String(titleRuns[0]?.text || "").trim();
  if (!title) return null;

  const secondaryRuns =
    r?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const thirdRuns =
    r?.flexColumns?.[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];

  const secondaryLine = splitRunsBySeparator(secondaryRuns);
  const thirdLine = splitRunsBySeparator(thirdRuns);

  const pageType =
    r?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType || "";
  const browseId = String(r?.navigationEndpoint?.browseEndpoint?.browseId || "").trim();

  const firstLabel = String(secondaryLine[0]?.[0]?.text || "")
    .trim()
    .toLowerCase();
  if (firstLabel === "episode" || firstLabel === "podcast") {
    return null;
  }

  const thumbs = r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
  const images = upgradeYtMusicThumbnail(thumbs);
  const explicit = Array.isArray(r?.badges)
    ? r.badges.some(
        (b: any) => b?.musicInlineBadgeRenderer?.icon?.iconType === "MUSIC_EXPLICIT_BADGE"
      )
    : false;

  // 1. Artist Item (Echo Music: renderer.isArtist)
  if (
    pageType === "MUSIC_PAGE_TYPE_ARTIST" ||
    pageType === "MUSIC_PAGE_TYPE_LIBRARY_ARTIST"
  ) {
    if (!browseId) return null;
    const subText = secondaryRuns.map((x: any) => String(x?.text || "")).join("");
    const audienceCount = parseMetricCount(subText, 6200000);
    return {
      kind: "artist",
      item: {
        id: `art-${encodeURIComponent(title.toLowerCase().replace(/\s+/g, "-"))}`,
        browseId,
        name: cleanDisplayArtistName(title),
        image: images.large,
        followers: Math.round(audienceCount * 0.5),
        monthlyListeners: audienceCount,
        genres: ["Music"],
        bio: `${title} on HeadPhonix.`,
        verified: true,
        topTracks: [],
        albums: [],
        singles: []
      }
    };
  }

  // 2. Album Item (Echo Music: renderer.isAlbum)
  if (
    pageType === "MUSIC_PAGE_TYPE_ALBUM" ||
    pageType === "MUSIC_PAGE_TYPE_AUDIOBOOK"
  ) {
    if (!browseId) return null;
    const artistGroup = isFilteredSongSearch ? secondaryLine[0] : secondaryLine[1] || secondaryLine[0];
    const artistNames = oddElementRuns(artistGroup)
      .map((x: any) => cleanDisplayArtistName(String(x?.text || "").trim()))
      .filter(Boolean);
    const albArtist = artistNames.join(", ") || "Artist";
    const yearStr = String(
      (isFilteredSongSearch ? secondaryLine[1] : secondaryLine[2])?.[0]?.text || ""
    ).trim();
    const year = /^\d{4}$/.test(yearStr) ? parseInt(yearStr, 10) : 2024;
    return {
      kind: "album",
      item: {
        id: `alb-${browseId}`,
        browseId,
        name: title,
        title,
        artist: albArtist,
        artistId: `art-${encodeURIComponent(albArtist.split(",")[0].trim().toLowerCase().replace(/\s+/g, "-"))}`,
        year,
        images,
        tracks: [],
        totalDuration: 1260,
        label: "Official Release",
        explicit,
        color: "#1DB954"
      }
    };
  }

  // 3. Playlist Item (Echo Music: renderer.isPlaylist)
  if (pageType === "MUSIC_PAGE_TYPE_PLAYLIST") {
    const cleanPlId = browseId.replace(/^VL/, "");
    if (!cleanPlId) return null;
    const authorGroup = isFilteredSongSearch ? secondaryLine[0] : secondaryLine[1] || secondaryLine[0];
    const curator =
      String(authorGroup?.[0]?.text || "YouTube Music").trim() || "YouTube Music";
    const countText = String(secondaryRuns[secondaryRuns.length - 1]?.text || "25 songs");
    const countMatch = countText.match(/(\d+)/);
    const trackCount = countMatch ? parseInt(countMatch[1], 10) : 25;
    return {
      kind: "playlist",
      item: {
        id: `pl-${cleanPlId}`,
        browseId,
        title,
        name: title,
        description: `${curator} • ${countText}`,
        coverImage: images.large,
        images,
        trackCount,
        curator,
        userId: "headphonix",
        isPublic: true,
        tracks: []
      }
    };
  }

  // 4. Song / Video Item (Echo Music: renderer.isSong)
  const videoId =
    r?.playlistItemData?.videoId ||
    r?.navigationEndpoint?.watchEndpoint?.videoId ||
    r?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    titleRuns[0]?.navigationEndpoint?.watchEndpoint?.videoId;
  if (!videoId) return null;

  const musicVideoType =
    r?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ||
    r?.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ||
    titleRuns[0]?.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
      ?.watchEndpointMusicConfig?.musicVideoType ||
    "";

  const isVideoSong =
    firstLabel === "video" ||
    (Boolean(musicVideoType) && musicVideoType !== "MUSIC_VIDEO_TYPE_ATV");

  const listRun = isFilteredSongSearch
    ? [...secondaryLine, ...thirdLine]
    : cleanSplitRuns([...secondaryLine, ...thirdLine]);

  const artistRuns = oddElementRuns(listRun[0] || secondaryLine[0] || []);
  const artistsList = artistRuns
    .map((ar: any) => cleanDisplayArtistName(String(ar?.text || "").trim()))
    .filter((name: string) => name && !/^(song|video|episode)$/i.test(name));
  const artist = artistsList.join(", ") || "Unknown Artist";
  const primaryArtistName = artistsList[0] || "Unknown Artist";

  let album = "Single";
  let albumId = `alb-ytm-${videoId}`;
  const candidateAlbumGroup = listRun[1];
  if (candidateAlbumGroup && candidateAlbumGroup[0]) {
    const candText = String(candidateAlbumGroup[0]?.text || "").trim();
    const candBrowseId =
      candidateAlbumGroup[0]?.navigationEndpoint?.browseEndpoint?.browseId;
    if (
      candText &&
      !/^\d+:\d+(?::\d+)?$/.test(candText) &&
      !/plays|views|listeners|subscribers/i.test(candText)
    ) {
      album = candText;
      if (candBrowseId) {
        albumId = `alb-${candBrowseId}`;
      }
    }
  }

  let duration = 210;
  for (let i = secondaryLine.length - 1; i >= 0; i--) {
    const txt = String(secondaryLine[i]?.[0]?.text || "").trim();
    if (/^\d+:\d+(?::\d+)?$/.test(txt)) {
      duration = parseDurationString(txt);
      break;
    }
  }

  const playsText =
    thirdRuns.map((x: any) => String(x?.text || "")).join(" ") ||
    secondaryRuns.map((x: any) => String(x?.text || "")).join(" ");
  const plays = parseMetricCount(playsText, 5000000);

  return {
    kind: isVideoSong ? "video" : "song",
    item: {
      id: `ytm-${videoId}`,
      videoId,
      title,
      artist,
      artistId: `art-${encodeURIComponent(primaryArtistName.toLowerCase().replace(/\s+/g, "-"))}`,
      album,
      albumId,
      duration,
      releaseYear: 2024,
      explicit,
      plays,
      isVideoSong,
      images,
      fallbackUrls: [`youtube:${videoId}`],
      provider: "echo_innertube"
    }
  };
}

function parseEchoCardShelfRenderer(
  card: any
): { topItem: { kind: string; item: any } | null; subItems: { kind: string; item: any }[] } {
  if (!card) return { topItem: null, subItems: [] };
  const subItems: { kind: string; item: any }[] = [];
  if (Array.isArray(card.contents)) {
    for (const c of card.contents) {
      if (c?.musicResponsiveListItemRenderer) {
        const parsed = parseEchoResponsiveRenderer(c.musicResponsiveListItemRenderer, false);
        if (parsed) subItems.push(parsed);
      }
    }
  }

  const title = String(card?.title?.runs?.[0]?.text || "").trim();
  if (!title) return { topItem: null, subItems };

  const subtitleGroups = splitRunsBySeparator(card?.subtitle?.runs || []);
  const firstLabel = String(subtitleGroups[0]?.[0]?.text || "")
    .trim()
    .toLowerCase();
  if (firstLabel === "episode" || firstLabel === "podcast") {
    return { topItem: null, subItems };
  }

  const thumbs = card?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
  const images = upgradeYtMusicThumbnail(thumbs);

  const watchVideoId = card?.onTap?.watchEndpoint?.videoId;
  if (watchVideoId) {
    const artistRuns = oddElementRuns(subtitleGroups[1] || subtitleGroups[0] || []);
    const artistsList = artistRuns
      .map((ar: any) => cleanDisplayArtistName(String(ar?.text || "").trim()))
      .filter((n: string) => n && !/^(song|video)$/i.test(n));
    const artist = artistsList.join(", ") || "Unknown Artist";
    const durTxt = String(subtitleGroups[subtitleGroups.length - 1]?.[0]?.text || "");
    const duration = /^\d+:\d+(?::\d+)?$/.test(durTxt) ? parseDurationString(durTxt) : 210;
    return {
      topItem: {
        kind: firstLabel === "video" ? "video" : "song",
        item: {
          id: `ytm-${watchVideoId}`,
          videoId: watchVideoId,
          title,
          artist,
          artistId: `art-${encodeURIComponent((artistsList[0] || artist).toLowerCase().replace(/\s+/g, "-"))}`,
          album: title,
          albumId: `alb-ytm-${watchVideoId}`,
          duration,
          releaseYear: 2024,
          explicit: false,
          plays: 10000000,
          isVideoSong: firstLabel === "video",
          images,
          fallbackUrls: [`youtube:${watchVideoId}`],
          provider: "echo_innertube"
        }
      },
      subItems
    };
  }

  const browseId = String(card?.onTap?.browseEndpoint?.browseId || "").trim();
  const pageType =
    card?.onTap?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType || "";
  if (browseId && pageType === "MUSIC_PAGE_TYPE_ARTIST") {
    const subText = (card?.subtitle?.runs || []).map((x: any) => String(x?.text || "")).join("");
    const audienceCount = parseMetricCount(subText, 8500000);
    return {
      topItem: {
        kind: "artist",
        item: {
          id: `art-${encodeURIComponent(title.toLowerCase().replace(/\s+/g, "-"))}`,
          browseId,
          name: cleanDisplayArtistName(title),
          image: images.large,
          followers: Math.round(audienceCount * 0.5),
          monthlyListeners: audienceCount,
          genres: ["Music"],
          bio: `${title} on HeadPhonix.`,
          verified: true,
          topTracks: [],
          albums: [],
          singles: []
        }
      },
      subItems
    };
  }

  return { topItem: null, subItems };
}

async function fetchEchoInnerTubeSearchRaw(
  query: string,
  params?: string,
  timeoutMs = 3800
): Promise<any | null> {
  try {
    const body: Record<string, any> = {
      context: {
        client: {
          clientName: "WEB_REMIX",
          clientVersion: ECHO_WEB_REMIX_VERSION,
          hl: "en",
          gl: "IN"
        }
      },
      query
    };
    if (params) body.params = params;

    const res = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": ECHO_WEB_REMIX_UA,
        "X-Goog-Api-Format-Version": "1",
        "X-YouTube-Client-Name": "67",
        "X-YouTube-Client-Version": ECHO_WEB_REMIX_VERSION,
        "X-Origin": "https://music.youtube.com",
        Origin: "https://music.youtube.com",
        Referer: "https://music.youtube.com/"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs) as any
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Echo Music YouTube.search(query, FILTER_SONG)
async function searchEchoInnerTubeSongs(query: string, limit = 20): Promise<any[]> {
  const json = await fetchEchoInnerTubeSearchRaw(query, ECHO_FILTER_SONG, 3800);
  if (!json) return [];
  const sections: any[] =
    json?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content
      ?.sectionListRenderer?.contents || [];
  const out: any[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const items: any[] =
      sec?.musicShelfRenderer?.contents || sec?.itemSectionRenderer?.contents || [];
    for (const entry of items) {
      const r = entry?.musicResponsiveListItemRenderer;
      const parsed = parseEchoResponsiveRenderer(r, true);
      if (!parsed || (parsed.kind !== "song" && parsed.kind !== "video")) continue;
      if (seen.has(parsed.item.videoId)) continue;
      seen.add(parsed.item.videoId);
      out.push(parsed.item);
      if (out.length >= limit) break;
    }
    if (out.length >= limit) break;
  }
  return out;
}

// Echo Music YouTube.searchSummary(query)
async function searchEchoInnerTubeSummary(query: string): Promise<{
  topItem: { kind: string; item: any } | null;
  songs: any[];
  videos: any[];
  artists: any[];
  albums: any[];
  playlists: any[];
}> {
  const json = await fetchEchoInnerTubeSearchRaw(query, undefined, 3500);
  const empty = { topItem: null, songs: [], videos: [], artists: [], albums: [], playlists: [] };
  if (!json) return empty;

  const sections: any[] =
    json?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content
      ?.sectionListRenderer?.contents || [];

  let topItem: { kind: string; item: any } | null = null;
  const songs: any[] = [];
  const videos: any[] = [];
  const artists: any[] = [];
  const albums: any[] = [];
  const playlists: any[] = [];
  const seenIds = new Set<string>();

  const pushParsed = (parsed: { kind: string; item: any } | null) => {
    if (!parsed || !parsed.item) return;
    const uid = `${parsed.kind}:${parsed.item.videoId || parsed.item.browseId || parsed.item.id}`;
    if (seenIds.has(uid)) return;
    seenIds.add(uid);
    if (parsed.kind === "song") songs.push(parsed.item);
    else if (parsed.kind === "video") videos.push(parsed.item);
    else if (parsed.kind === "artist") artists.push(parsed.item);
    else if (parsed.kind === "album") albums.push(parsed.item);
    else if (parsed.kind === "playlist") playlists.push(parsed.item);
  };

  for (const sec of sections) {
    if (sec?.musicCardShelfRenderer) {
      const cardParsed = parseEchoCardShelfRenderer(sec.musicCardShelfRenderer);
      if (cardParsed.topItem) {
        topItem = cardParsed.topItem;
        pushParsed(cardParsed.topItem);
      }
      for (const sub of cardParsed.subItems) {
        pushParsed(sub);
      }
      continue;
    }
    const items: any[] =
      sec?.musicShelfRenderer?.contents || sec?.itemSectionRenderer?.contents || [];
    for (const entry of items) {
      if (entry?.musicResponsiveListItemRenderer) {
        pushParsed(parseEchoResponsiveRenderer(entry.musicResponsiveListItemRenderer, false));
      }
    }
  }

  return { topItem, songs, videos, artists, albums, playlists };
}

// Echo Music Lossless Search Engine (Monochrome FLAC 24-bit/16-bit)
async function searchEchoLosslessSongs(query: string, limit = 10): Promise<any[]> {
  try {
    const rawTracks: any[] = await AudioStreamResolver.searchMonochromeTracksCached(query, limit);
    if (!Array.isArray(rawTracks) || rawTracks.length === 0) return [];
    const out: any[] = [];
    for (const t of rawTracks) {
      const rawId = String(t?.id ?? t?.trackId ?? "").trim();
      if (!rawId || !/^[A-Za-z0-9_-]+$/.test(rawId) || t?.playable === false) continue;
      const title = String(t.title || "").trim();
      if (!title) continue;
      const artist = cleanDisplayArtistName(
        Array.isArray(t.artistNames) && t.artistNames.length > 0
          ? t.artistNames.map((a: any) => cleanDisplayArtistName(String(a || ""))).join(", ")
          : String(t.artist || "Unknown Artist")
      );
      const duration =
        typeof t.duration === "number" && t.duration > 1000
          ? Math.round(t.duration / 1000)
          : Number(t.duration || 210);
      const artUrl =
        typeof t.artwork === "string" && t.artwork.startsWith("http")
          ? t.artwork
          : FALLBACK_ARTWORK;
      const proxyMp3Url = `/api/lossless/${encodeURIComponent(rawId)}.mp3`;
      const proxyFlacUrl = `/api/lossless/${encodeURIComponent(rawId)}.flac`;
      const id = `lossless-${rawId}`;
      const normalized = normalizeAuraTrack({
        id,
        title,
        artist,
        artistId: `art-${encodeURIComponent(artist.split(",")[0].trim().toLowerCase().replace(/\s+/g, "-"))}`,
        album: title,
        albumId: t.releaseId ? `alb-lossless-${t.releaseId}` : `alb-${rawId}`,
        duration,
        releaseYear: 2024,
        quality: "Lossless FLAC",
        images: { small: artUrl, medium: artUrl, large: artUrl },
        provider: "echo_lossless_flac",
        streamUrl: proxyMp3Url,
        directSourceUrl: proxyMp3Url,
        fallbackUrls: [proxyMp3Url, proxyFlacUrl],
        mimeType: "audio/mpeg",
        explicit: Boolean(t.explicit)
      });
      if (normalized) {
        normalized.kbps = 1411;
        out.push(normalized);
      }
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

function scoreTrackAgainstQuery(track: any, query: string, wantsRemix: boolean): number {
  const qTokens = tokenizeEcho(query);
  if (qTokens.length === 0) return 0;
  const titleTokens = tokenizeEcho(track?.title || "");
  const artistTokens = tokenizeEcho(track?.artist || "");
  const combinedTokens = [...titleTokens, ...artistTokens];

  const qNorm = qTokens.join(" ");
  const titleNorm = titleTokens.join(" ");

  let matchedInTitle = 0;
  let matchedInCombined = 0;
  for (const qt of qTokens) {
    const inTitle = titleTokens.some(
      (tt) => tt === qt || (qt.length >= 3 && (tt.startsWith(qt) || qt.startsWith(tt)))
    );
    const inCombined =
      inTitle ||
      artistTokens.some(
        (at) => at === qt || (qt.length >= 3 && (at.startsWith(qt) || qt.startsWith(at)))
      );
    if (inTitle) matchedInTitle++;
    if (inCombined) matchedInCombined++;
  }

  if (matchedInCombined === 0 && combinedTokens.length > 0) {
    return -200;
  }

  let score = 0;
  if (titleNorm === qNorm) {
    score += 240;
  } else if (titleNorm.startsWith(qNorm)) {
    score += 170;
  } else if (matchedInTitle === qTokens.length) {
    score += 140;
  } else if (matchedInCombined === qTokens.length) {
    score += 120;
  }

  score += matchedInTitle * 40 + (matchedInCombined - matchedInTitle) * 28;

  // Echo Music tracksBeforeVideos: official album tracks rank above music videos
  if (track?.isVideoSong) {
    score -= 22;
  }

  const isRemix = /remix|mashup|lofi|slowed|reverb/i.test(track?.title || "");
  if (!wantsRemix && isRemix) {
    score -= 35;
  } else if (wantsRemix && isRemix) {
    score += 25;
  }

  return score;
}

function parseLrcLines(lrcText: string): { time: number; startTimeMs: number; text: string }[] {
  const lines: { time: number; startTimeMs: number; text: string }[] = [];
  const rawLines = lrcText.split(/\r?\n/);
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const raw of rawLines) {
    const matches = Array.from(raw.matchAll(timeRegex));
    const cleanText = raw
      .replace(/\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]/g, "")
      .replace(/<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g, "")
      .replace(/\{bg\}/g, "")
      .trim();
    if (!cleanText) continue;
    if (matches.length > 0) {
      for (const m of matches) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const msStr = (m[3] || "0").padEnd(3, "0").slice(0, 3);
        const ms = parseInt(msStr, 10);
        const totalSec = min * 60 + sec + ms / 1000;
        lines.push({
          time: Number(totalSec.toFixed(3)),
          startTimeMs: Math.round(totalSec * 1000),
          text: cleanText
        });
      }
    } else if (!/^\[(ar|ti|al|by|offset|length):/i.test(raw.trim())) {
      lines.push({ time: -1, startTimeMs: -1, text: cleanText });
    }
  }
  return lines.sort((a, b) => (a.time >= 0 && b.time >= 0 ? a.time - b.time : 0));
}

class AuraMusicService {
  private trackMetaMap = new Map<string, { title?: string; artist?: string; duration?: number }>();
  private homeFeedCache: { timestamp: number; data: any } | null = null;
  private inflightHomeFeed: Promise<any> | null = null;
  private static HOME_FEED_TTL = 10 * 60 * 1000;

  constructor() {
    setTimeout(() => {
      this.getHomeFeed().catch(() => {});
    }, 100);
  }

  public rememberTrackMetadata(track: any): void {
    if (!track || !track.id) return;
    this.trackMetaMap.set(String(track.id), {
      title: track.title,
      artist: track.artist,
      duration: track.duration
    });
    AudioStreamResolver.rememberTrackMeta(
      String(track.id),
      track.title,
      track.artist,
      track.duration
    );
  }

  public getRememberedMetadata(trackId: string) {
    return this.trackMetaMap.get(trackId) || null;
  }

  public async search(query: string, limit = 25) {
    const q = (query || "").trim();
    if (!q) {
      return { topResult: null, songs: [], tracks: [], albums: [], artists: [], playlists: [] };
    }
    try {
      // Echo Music Search Architecture (OnlineSearchViewModel.kt + YouTube.kt + ExtensionManager.kt):
      // 1. Primary search results & ranking come directly from YouTube Music InnerTube (WEB_REMIX):
      //    - YouTube.search(query, FILTER_SONG)
      //    - YouTube.searchSummary(query) (Top Result card, Songs, Albums, Artists, Playlists)
      // 2. The 320kbps addon (Saavn) & Monochrome Lossless run in parallel ONLY to attach instant
      //    high-bitrate direct audio streams to matching YouTube Music songs (never replacing the
      //    search list with raw JioSaavn search results).
      const [ytFilteredSongs, ytSummary, saavnSongsRes] = await Promise.all([
        searchEchoInnerTubeSongs(q, Math.max(limit, 20)).catch(() => []),
        searchEchoInnerTubeSummary(q).catch(() => ({
          topItem: null,
          songs: [],
          videos: [],
          artists: [],
          albums: [],
          playlists: []
        })),
        fetchJioSaavnApi("search.getResults", { q, p: 1, n: Math.min(limit, 20) }, 2200).catch(
          () => null
        )
      ]);

      const rawSaavnSongs: any[] = Array.isArray(saavnSongsRes?.results)
        ? saavnSongsRes.results
        : [];
      const saavnAddonPool = rawSaavnSongs.map(normalizeSaavnRawSong).filter(Boolean);

      // Build the canonical Echo Music (YouTube Music InnerTube) song list:
      // Merge FILTER_SONG (which has full album, duration, and play count metadata) with
      // searchSummary songs (which captures YouTube Music's top summary ranking & videos).
      const filteredByVideoId = new Map<string, any>();
      for (const fs of ytFilteredSongs) {
        if (fs?.videoId) filteredByVideoId.set(fs.videoId, fs);
      }

      const rawEchoYtSongs: any[] = [];
      const seenVideoIds = new Set<string>();

      const addEchoYtCandidate = (candidate: any) => {
        if (!candidate || !candidate.videoId || seenVideoIds.has(candidate.videoId)) return;
        seenVideoIds.add(candidate.videoId);
        const enriched = filteredByVideoId.get(candidate.videoId);
        if (enriched) {
          rawEchoYtSongs.push({
            ...candidate,
            ...enriched,
            isVideoSong: Boolean(candidate.isVideoSong && enriched.isVideoSong)
          });
        } else {
          rawEchoYtSongs.push(candidate);
        }
      };

      // 1A. If summary Top Result is a Song (or has song sub-items), place official track first (Echo's withTrackOnTop)
      if (ytSummary.topItem && ytSummary.topItem.kind === "song") {
        addEchoYtCandidate(ytSummary.topItem.item);
      }
      // 1B. Add summary official songs in YouTube Music's exact summary order
      for (const s of ytSummary.songs) {
        addEchoYtCandidate(s);
      }
      // 1C. Add all FILTER_SONG results in YouTube Music's exact song ranking order
      for (const fs of ytFilteredSongs) {
        addEchoYtCandidate(fs);
      }
      // 1D. Add summary music videos after official album tracks (Echo's tracksBeforeVideos)
      for (const v of ytSummary.videos) {
        addEchoYtCandidate(v);
      }

      // Attach instant 320kbps streams to Echo Music (YouTube Music) songs
      // via Echo's ExtensionManager matching logic (selectBestEchoMatch)
      const echoSongs: any[] = [];
      for (const yt of rawEchoYtSongs) {
        const addonMatch = selectBestEchoMatch(
          saavnAddonPool,
          yt.title,
          yt.artist,
          yt.duration
        );

        if (addonMatch && addonMatch.directSourceUrl) {
          const ytEmbed = yt.videoId ? `youtube:${yt.videoId}` : "";
          const mergedFallbacks = Array.from(
            new Set([
              ...(addonMatch.fallbackUrls || [addonMatch.directSourceUrl]),
              ...(ytEmbed ? [ytEmbed] : [])
            ])
          );
          const normalized = normalizeAuraTrack({
            ...yt,
            album:
              yt.album && yt.album !== "Single"
                ? yt.album
                : addonMatch.album || yt.title,
            releaseYear: addonMatch.releaseYear || yt.releaseYear || 2024,
            quality: addonMatch.quality || "320 kbps AAC",
            streamUrl: addonMatch.directSourceUrl,
            directSourceUrl: addonMatch.directSourceUrl,
            fallbackUrls: mergedFallbacks,
            mimeType: addonMatch.mimeType || "audio/mp4",
            provider: "echo_innertube"
          });
          if (normalized) {
            normalized.kbps = addonMatch.kbps || 320;
            normalized.plays = yt.plays || addonMatch.plays || 5000000;
            AudioStreamResolver.primeCache(
              normalized.id,
              normalized.title,
              normalized.artist,
              addonMatch.id,
              mergedFallbacks,
              normalized.duration,
              normalized.mimeType || "audio/mp4",
              true
            );
            echoSongs.push(normalized);
          }
        } else {
          const normalized = normalizeAuraTrack(yt);
          if (normalized) {
            echoSongs.push(normalized);
          }
        }
      }

      // Fallback ONLY if YouTube Music InnerTube was unreachable and returned 0 songs
      if (echoSongs.length === 0) {
        for (const st of [...saavnAddonPool, ...losslessAddonPool]) {
          echoSongs.push(st);
        }
      }

      const songs = echoSongs.slice(0, limit);

      const artistsMap = new Map<string, any>();
      const albumsMap = new Map<string, any>();

      // Populate Artists from Echo Music's YouTube Music searchSummary first
      for (const a of ytSummary.artists) {
        const key = String(a?.name || "").toLowerCase();
        if (!key || artistsMap.has(key)) continue;
        artistsMap.set(key, {
          ...a,
          topTracks: songs.filter((t: any) => t.artist.toLowerCase().includes(key)).slice(0, 5)
        });
      }

      // Populate Albums from Echo Music's YouTube Music searchSummary first
      for (const alb of ytSummary.albums) {
        if (!alb?.id || albumsMap.has(alb.id)) continue;
        albumsMap.set(alb.id, {
          ...alb,
          tracks: songs.filter((t: any) => t.albumId === alb.id)
        });
      }

      // Ensure every song's metadata is remembered and fill any remaining artists/albums from the Echo Music songs
      for (const s of songs) {
        this.rememberTrackMetadata(s);
        const primaryArtist = (s.artist || "").split(",")[0].trim();
        if (primaryArtist && !artistsMap.has(primaryArtist.toLowerCase())) {
          artistsMap.set(primaryArtist.toLowerCase(), {
            id:
              s.artistId ||
              `art-${encodeURIComponent(primaryArtist.toLowerCase().replace(/\s+/g, "-"))}`,
            name: primaryArtist,
            image: s.images?.large || FALLBACK_ARTWORK,
            followers: 5800000,
            monthlyListeners: 14500000,
            genres: [s.genre || "Music"],
            bio: `${primaryArtist} on HeadPhonix.`,
            verified: true,
            topTracks: songs
              .filter((t: any) => t.artist.toLowerCase().includes(primaryArtist.toLowerCase()))
              .slice(0, 5),
            albums: [],
            singles: []
          });
        }
        if (s.album && s.albumId && !albumsMap.has(s.albumId)) {
          albumsMap.set(s.albumId, {
            id: s.albumId,
            name: s.album,
            title: s.album,
            artist: primaryArtist || s.artist,
            artistId: s.artistId,
            year: s.releaseYear || 2024,
            images: s.images,
            tracks: songs.filter((t: any) => t.albumId === s.albumId),
            totalDuration: s.duration || 210,
            label: s.dna?.keyInsight || "Official Release",
            color: "#1DB954"
          });
        }
      }

      const playlists = ytSummary.playlists;

      let topResult: any = songs.length > 0 ? { type: "track", data: songs[0] } : null;
      if (ytSummary.topItem?.kind === "artist") {
        const artKey = String(ytSummary.topItem.item?.name || "").toLowerCase();
        const topArt = artistsMap.get(artKey) || ytSummary.topItem.item;
        if (topArt && songs.length > 0) {
          topResult = { type: "track", data: songs[0], artistTopResult: topArt };
        }
      }

      return {
        topResult,
        songs,
        tracks: songs,
        albums: Array.from(albumsMap.values()),
        artists: Array.from(artistsMap.values()),
        playlists
      };
    } catch (err) {
      console.warn("[EchoSongEngine] Search error:", err);
      return { topResult: null, songs: [], tracks: [], albums: [], artists: [], playlists: [] };
    }
  }

  public async getSongSuggestions(query: string): Promise<any[]> {
    const res = await this.search(query, 8);
    return (res.songs || []).slice(0, 8).map((s: any) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      artistId: s.artistId,
      album: s.album,
      albumId: s.albumId,
      duration: s.duration || 210,
      image: s.images?.large || s.images?.medium || "",
      images: s.images,
      streamUrl: s.streamUrl,
      directSourceUrl: s.directSourceUrl || s.streamUrl,
      fallbackUrls: s.fallbackUrls || [s.streamUrl],
      mimeType: s.mimeType || "audio/mp4",
      kbps: s.kbps,
      releaseYear: s.releaseYear,
      type: "song"
    }));
  }

  public async getTrack(id: string): Promise<any | null> {
    if (!id) return null;
    try {
      const cleanId = id.replace(/^(trk-|saavn-|addon_saavn_)/, "").trim();
      if (/^[A-Za-z0-9_-]{6,12}$/.test(cleanId) && !id.startsWith("ytm-") && !id.startsWith("lossless-")) {
        const data = await fetchJioSaavnApi("song.getDetails", { pids: cleanId }, 4000);
        const list = Array.isArray(data?.songs)
          ? data.songs
          : data?.[cleanId]
            ? [data[cleanId]]
            : [];
        if (list[0]) {
          const track = normalizeSaavnRawSong(list[0]);
          if (track) {
            this.rememberTrackMetadata(track);
            return track;
          }
        }
      }
      const meta = this.getRememberedMetadata(id);
      const searchQ = meta?.title ? `${meta.title} ${meta.artist || ""}`.trim() : cleanId;
      const searchRes = await this.search(searchQ, 5);
      return searchRes.songs?.[0] || null;
    } catch {
      return null;
    }
  }

  public async getAlbum(id: string): Promise<any | null> {
    if (!id) return null;
    try {
      const cleanId = id
        .replace(/^(spotify-album-|saavn-album-|yt-album-|jin-album-|album-|alb-)/, "")
        .trim();

      if (cleanId.startsWith("MPREb_")) {
        try {
          const res = await fetch("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": ECHO_WEB_REMIX_UA,
              "X-Goog-Api-Format-Version": "1",
              "X-YouTube-Client-Name": "67",
              "X-YouTube-Client-Version": ECHO_WEB_REMIX_VERSION,
              "X-Origin": "https://music.youtube.com",
              Origin: "https://music.youtube.com",
              Referer: "https://music.youtube.com/"
            },
            body: JSON.stringify({
              context: {
                client: {
                  clientName: "WEB_REMIX",
                  clientVersion: ECHO_WEB_REMIX_VERSION,
                  hl: "en",
                  gl: "IN"
                }
              },
              browseId: cleanId
            }),
            signal: AbortSignal.timeout(4000) as any
          });
          if (res.ok) {
            const data: any = await res.json();
            const header =
              data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
                ?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer;
            const albTitle =
              String(header?.title?.runs?.[0]?.text || "").trim() || "Album";
            const albArtist =
              cleanDisplayArtistName(
                String(header?.straplineTextOne?.runs?.[0]?.text || "Artist").trim()
              ) || "Artist";
            const yearTxt = String(header?.subtitle?.runs?.slice(-1)?.[0]?.text || "");
            const year = /^\d{4}$/.test(yearTxt) ? parseInt(yearTxt, 10) : 2024;
            const thumbs =
              header?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
            const imgs = upgradeYtMusicThumbnail(thumbs);

            const shelfItems: any[] =
              data?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer
                ?.contents?.[0]?.musicShelfRenderer?.contents || [];
            const rawTracks: any[] = [];
            for (const entry of shelfItems) {
              const r = entry?.musicResponsiveListItemRenderer;
              const videoId =
                r?.playlistItemData?.videoId ||
                r?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
                  ?.playNavigationEndpoint?.watchEndpoint?.videoId;
              const trkTitle = String(
                r?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]
                  ?.text || ""
              ).trim();
              if (!videoId || !trkTitle) continue;
              const durTxt = String(
                r?.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs?.[0]
                  ?.text || "3:30"
              ).trim();
              const trk = normalizeAuraTrack({
                id: `ytm-${videoId}`,
                videoId,
                title: trkTitle,
                artist: albArtist,
                artistId: `art-${encodeURIComponent(albArtist.toLowerCase().replace(/\s+/g, "-"))}`,
                album: albTitle,
                albumId: `alb-${cleanId}`,
                duration: parseDurationString(durTxt),
                releaseYear: year,
                images: imgs,
                fallbackUrls: [`youtube:${videoId}`],
                provider: "echo_innertube"
              });
              if (trk) {
                this.rememberTrackMetadata(trk);
                rawTracks.push(trk);
              }
            }
            if (rawTracks.length > 0) {
              return {
                id: `alb-${cleanId}`,
                name: albTitle,
                title: albTitle,
                artist: albArtist,
                artistId: `art-${encodeURIComponent(albArtist.toLowerCase().replace(/\s+/g, "-"))}`,
                year,
                images: imgs,
                tracks: rawTracks,
                totalDuration: rawTracks.reduce((sum, t) => sum + (t.duration || 210), 0),
                label: "Official Release",
                color: "#1DB954"
              };
            }
          }
        } catch {}
      }

      if (/^\d+$/.test(cleanId)) {
        const data = await fetchJioSaavnApi("content.getAlbumDetails", { albumid: cleanId }, 4500);
        if (data && (data.title || data.name || Array.isArray(data.list))) {
          const tracks = Array.isArray(data.list)
            ? data.list.map(normalizeSaavnRawSong).filter(Boolean)
            : [];
          tracks.forEach((t: any) => this.rememberTrackMetadata(t));
          const imgs = upgradeSaavnImage(data.image || tracks[0]?.images?.large);
          const albArtist = decodeHtmlEntities(
            data.more_info?.artistMap?.primary_artists?.map((a: any) => a.name).join(", ") ||
              data.primary_artists ||
              tracks[0]?.artist ||
              "Artist"
          );
          return {
            id: `alb-${data.id || cleanId}`,
            name: decodeHtmlEntities(data.title || data.name || "Album"),
            title: decodeHtmlEntities(data.title || data.name || "Album"),
            artist: albArtist,
            artistId: tracks[0]?.artistId || `art-${encodeURIComponent(albArtist)}`,
            year: Number(data.year || 2024),
            images: imgs,
            tracks,
            totalDuration: tracks.reduce((sum: number, t: any) => sum + (t.duration || 210), 0),
            label: decodeHtmlEntities(data.header_desc || "Official Release"),
            color: "#1DB954"
          };
        }
      }

      const searchRes = await this.search(decodeURIComponent(cleanId).replace(/[-_]+/g, " "), 15);
      if (searchRes.songs.length > 0) {
        const first = searchRes.songs[0];
        return {
          id,
          name: first.album || "Album",
          title: first.album || "Album",
          artist: first.artist,
          artistId: first.artistId,
          year: first.releaseYear || 2024,
          images: first.images,
          tracks: searchRes.songs,
          totalDuration: searchRes.songs.reduce((s: number, t: any) => s + (t.duration || 210), 0),
          label: "Official Release",
          color: "#1DB954"
        };
      }
    } catch {}
    return null;
  }

  public async getArtist(id: string): Promise<any | null> {
    if (!id) return null;
    try {
      const cleanId = id
        .replace(/^(spotify-artist-|saavn-artist-|yt-artist-|jin-artist-|artist-|art-)/, "")
        .trim();

      if (/^\d+$/.test(cleanId)) {
        const data = await fetchJioSaavnApi(
          "artist.getArtistPageDetails",
          { artistId: cleanId, n_song: 15, n_album: 10, page: 0, sort_order: "desc", category: "popularity" },
          4500
        );
        if (data && (data.name || data.artistId)) {
          const topTracks = Array.isArray(data.topSongs)
            ? data.topSongs.map(normalizeSaavnRawSong).filter(Boolean)
            : [];
          topTracks.forEach((t: any) => this.rememberTrackMetadata(t));
          const albums = Array.isArray(data.topAlbums)
            ? data.topAlbums.map((alb: any) => {
                const imgs = upgradeSaavnImage(alb.image);
                return {
                  id: `alb-${alb.id || Date.now()}`,
                  name: decodeHtmlEntities(alb.title || alb.name || "Album"),
                  artist: decodeHtmlEntities(data.name || "Artist"),
                  artistId: `art-${data.artistId || cleanId}`,
                  year: Number(alb.year || 2024),
                  images: imgs,
                  tracks: [],
                  totalDuration: 2100,
                  label: "Official Release",
                  color: "#1DB954"
                };
              })
            : [];
          const imgs = upgradeSaavnImage(data.image || topTracks[0]?.images?.large);
          const followers = parseMetricCount(data.follower_count, 5000000);
          return {
            id: `art-${data.artistId || cleanId}`,
            name: decodeHtmlEntities(data.name || cleanId),
            image: imgs.large,
            headerImage: imgs.large,
            followers,
            monthlyListeners: followers * 2,
            genres: [data.dominantLanguage || "Music"],
            bio: decodeHtmlEntities(data.subtitle || `${data.name} on HeadPhonix.`),
            verified: Boolean(data.isVerified ?? true),
            topTracks,
            albums,
            singles: topTracks.slice(0, 5)
          };
        }
      }

      const artistQuery = decodeURIComponent(cleanId).replace(/[-_]+/g, " ").trim();
      const searchRes = await this.search(artistQuery, 20);
      if (searchRes.songs.length > 0) {
        const matchedArtist = searchRes.artists[0];
        const displayName =
          matchedArtist?.name ||
          artistQuery.replace(/\b\w/g, (c) => c.toUpperCase());
        const portrait =
          matchedArtist?.image || searchRes.songs[0]?.images?.large || FALLBACK_ARTWORK;
        return {
          id,
          name: displayName,
          image: portrait,
          headerImage: portrait,
          followers: matchedArtist?.followers || 6200000,
          monthlyListeners: (matchedArtist?.followers || 6200000) * 2,
          genres: ["Music"],
          bio: `${displayName} on HeadPhonix.`,
          verified: true,
          topTracks: searchRes.songs.slice(0, 12),
          albums: searchRes.albums.slice(0, 8),
          singles: searchRes.songs.slice(0, 5)
        };
      }
    } catch {}
    return null;
  }

  public async getPlaylist(id: string): Promise<any | null> {
    if (!id) return null;
    const rawId = String(id).trim();
    if (
      rawId.startsWith("spotify-playlist-") ||
      /^(VL|PL|OLAK5uy_|UU|FL|RD)[a-zA-Z0-9_-]{8,}$/.test(rawId) ||
      /^[0-9A-Za-z]{22}$/.test(rawId)
    ) {
      return null;
    }
    const cleanId = rawId
      .replace(/^(yt-playlist-|jin-playlist-|spotify-playlist-|playlist-|pl-)/, "")
      .trim();

    if (/^\d+$/.test(cleanId)) {
      try {
        const data = await fetchJioSaavnApi(
          "playlist.getDetails",
          { listid: cleanId, p: 1, n: 35 },
          4500
        );
        if (data && (data.title || Array.isArray(data.list))) {
          const tracks = Array.isArray(data.list)
            ? data.list.map(normalizeSaavnRawSong).filter(Boolean)
            : [];
          tracks.forEach((t: any) => this.rememberTrackMetadata(t));
          const imgs = upgradeSaavnImage(data.image || tracks[0]?.images?.large);
          return {
            id: `pl-${data.id || cleanId}`,
            title: decodeHtmlEntities(data.title || data.listname || "Curated Playlist"),
            description: decodeHtmlEntities(
              data.header_desc || data.subtitle || "Curated Playlist • HeadPhonix"
            ),
            coverImage: imgs.large,
            userId: "headphonix",
            isPublic: true,
            tracks,
            createdAt: "2026-01-01",
            updatedAt: new Date().toISOString().split("T")[0],
            likesCount: 250000,
            color: "#10B981"
          };
        }
      } catch {}
    }

    if (
      /^(VL|PL|OLAK5uy_|UU|FL|RD)[a-zA-Z0-9_-]{8,}$/.test(cleanId) ||
      /^[0-9A-Za-z]{22}$/.test(cleanId)
    ) {
      return null;
    }

    const cleanQuery = decodeURIComponent(cleanId).replace(/[-_]+/g, " ").trim();
    if (!cleanQuery) return null;
    const searchRes = await this.search(cleanQuery, 20);
    if (!searchRes.songs || searchRes.songs.length === 0) return null;
    return {
      id: rawId,
      title: cleanQuery.replace(/\b\w/g, (c) => c.toUpperCase()),
      description: "Curated Playlist • HeadPhonix",
      coverImage: searchRes.songs[0]?.images?.large || FALLBACK_ARTWORK,
      userId: "headphonix",
      isPublic: true,
      tracks: searchRes.songs,
      createdAt: "2026-01-01",
      updatedAt: new Date().toISOString().split("T")[0],
      likesCount: 250000,
      color: "#10B981"
    };
  }

  public async getRelatedAndRecommendations(
    seedId?: string,
    genreOrQuery?: string,
    limit = 20
  ): Promise<any[]> {
    try {
      const meta = seedId ? this.getRememberedMetadata(seedId) : null;
      const q =
        genreOrQuery ||
        (meta?.artist ? `${meta.artist} hits` : meta?.title || "Bollywood Trending Hits");
      const searchRes = await this.search(q, limit);
      if (searchRes.songs.length > 0) {
        return searchRes.songs.filter((s: any) => s.id !== seedId);
      }
    } catch {}
    return [];
  }

  // Echo Music Lyrics Engine: LrcLib + YouLyPlus + JioSaavn Lyrics
  public async getLyrics(id: string, title?: string, artist?: string): Promise<any | null> {
    if (id && embeddedLyricsCache.has(id)) {
      return embeddedLyricsCache.get(id);
    }
    const meta = id ? this.getRememberedMetadata(id) : null;
    const cleanTitle = (title || meta?.title || "").replace(/\([^)]*\)/g, "").trim();
    const cleanArtist = (artist || meta?.artist || "").split(",")[0].trim();
    if (!cleanTitle) return null;

    try {
      // 1. Race LrcLib & YouLyPlus (Echo Music's primary synced lyrics engines)
      const lrcLibTask = (async () => {
        const q = `${cleanTitle} ${cleanArtist}`.trim();
        const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
          headers: { "User-Agent": "EchoMusic/1.0 (https://echomusic.fun)" },
          signal: AbortSignal.timeout(4000) as any
        });
        if (!res.ok) throw new Error("lrclib failed");
        const arr: any[] = await res.json();
        if (!Array.isArray(arr) || arr.length === 0) throw new Error("no lrclib results");
        const withSynced = arr.find((item) => typeof item?.syncedLyrics === "string" && item.syncedLyrics.trim().length > 0);
        const chosen = withSynced || arr.find((item) => typeof item?.plainLyrics === "string" && item.plainLyrics.trim().length > 0);
        if (!chosen) throw new Error("empty lrclib");
        if (chosen.syncedLyrics) {
          const lines = parseLrcLines(chosen.syncedLyrics);
          if (lines.length > 0) {
            return {
              trackId: id,
              title: chosen.trackName || cleanTitle,
              artist: chosen.artistName || cleanArtist,
              synced: lines.some((l) => l.time > 0),
              unavailable: false,
              plainLyrics: lines.map((l) => l.text).join("\n"),
              lines
            };
          }
        }
        const plain = String(chosen.plainLyrics || "").trim();
        const plainLines = plain
          .split(/\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text) => ({ time: -1, startTimeMs: -1, text }));
        return {
          trackId: id,
          title: chosen.trackName || cleanTitle,
          artist: chosen.artistName || cleanArtist,
          synced: false,
          unavailable: false,
          plainLyrics: plain,
          lines: plainLines
        };
      })();

      const youLyPlusTask = (async () => {
        const url = `https://lyricsplus.prjktla.my.id/v2/lyrics/get?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&duration=${meta?.duration || 210}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4000) as any });
        if (!res.ok) throw new Error("youlyplus failed");
        const json: any = await res.json();
        if (typeof json?.syncedLyrics === "string" && json.syncedLyrics.trim()) {
          const lines = parseLrcLines(json.syncedLyrics);
          if (lines.length > 0) {
            return {
              trackId: id,
              title: cleanTitle,
              artist: cleanArtist,
              synced: true,
              unavailable: false,
              plainLyrics: lines.map((l) => l.text).join("\n"),
              lines
            };
          }
        }
        if (Array.isArray(json?.lyrics) && json.lyrics.length > 0) {
          const lines = json.lyrics
            .filter((l: any) => l && typeof l.text === "string" && l.text.trim())
            .map((l: any) => {
              const ms = Number(l.time || 0);
              return {
                time: Number((ms / 1000).toFixed(3)),
                startTimeMs: Math.round(ms),
                text: String(l.text).trim()
              };
            });
          if (lines.length > 0) {
            return {
              trackId: id,
              title: cleanTitle,
              artist: cleanArtist,
              synced: lines.some((l: any) => l.time > 0),
              unavailable: false,
              plainLyrics: lines.map((l: any) => l.text).join("\n"),
              lines
            };
          }
        }
        throw new Error("no youlyplus lyrics");
      })();

      const winner = await Promise.any([lrcLibTask, youLyPlusTask]);
      if (winner && winner.lines && winner.lines.length > 0) {
        if (id) embeddedLyricsCache.set(id, winner);
        return winner;
      }
    } catch {}
    return null;
  }

  public async getHomeFeed(): Promise<any> {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

    if (
      this.homeFeedCache &&
      Date.now() - this.homeFeedCache.timestamp < AuraMusicService.HOME_FEED_TTL &&
      this.homeFeedCache.data?.quickPicks?.length > 0
    ) {
      return { ...this.homeFeedCache.data, greeting };
    }

    if (this.inflightHomeFeed) {
      return this.inflightHomeFeed;
    }

    this.inflightHomeFeed = (async () => {
      try {
        const emptyRes = { topResult: null, songs: [], tracks: [], albums: [], artists: [], playlists: [] };
        const fetchResilientFeedSection = async (qStr: string, lim: number) => {
          const [auraRes, saavnRes] = await Promise.all([
            this.search(qStr, lim).catch(() => emptyRes),
            fetchJioSaavnApi("search.getResults", { q: qStr, p: 1, n: lim }, 4000).catch(() => null)
          ]);
          const rawSaavn = Array.isArray(saavnRes?.results) ? saavnRes.results : [];
          const saavnSongs = rawSaavn.map(normalizeSaavnRawSong).filter(Boolean);
          const auraSongs = (Array.isArray(auraRes?.songs) ? auraRes.songs : []).filter(
            (s: any) => s && s.artist && s.artist !== "Unknown Artist" && !/^\d+:\d+$/.test(s.artist)
          );
          if (auraSongs.length >= 4) {
            return { ...auraRes, songs: auraSongs, tracks: auraSongs };
          }
          if (saavnSongs.length > 0) {
            const combined = [...auraSongs, ...saavnSongs];
            return {
              topResult: { type: "track", data: combined[0] },
              songs: combined,
              tracks: combined,
              albums: auraRes?.albums || [],
              artists: auraRes?.artists || [],
              playlists: auraRes?.playlists || []
            };
          }
          return auraRes && Array.isArray(auraRes.songs) && auraRes.songs.length > 0 ? auraRes : emptyRes;
        };
        const [bollywood, punjabi, indie] = await Promise.race([
          Promise.all([
            fetchResilientFeedSection("Arijit Singh Pritam Hits", 14),
            fetchResilientFeedSection("Karan Aujla Diljit Dosanjh", 12),
            fetchResilientFeedSection("Anuv Jain Vishal Mishra", 12)
          ]),
          new Promise<[any, any, any]>((resolve) =>
            setTimeout(() => resolve([emptyRes, emptyRes, emptyRes]), 8500)
          )
        ]);

        const dedupeTracks = (list: any[]) => {
          const seen = new Set<string>();
          const out: any[] = [];
          for (const t of list) {
            if (!t || !t.id || seen.has(t.id)) continue;
            seen.add(t.id);
            out.push(t);
          }
          return out;
        };

        const quickPicks = dedupeTracks([
          ...bollywood.songs.slice(0, 4),
          ...punjabi.songs.slice(0, 2),
          ...indie.songs.slice(0, 2)
        ]).slice(0, 8);

        const trending = dedupeTracks([
          ...punjabi.songs.slice(0, 5),
          ...bollywood.songs.slice(4, 9)
        ]).slice(0, 8);

        const popularSongs = dedupeTracks([
          ...indie.songs.slice(0, 5),
          ...bollywood.songs.slice(2, 7),
          ...punjabi.songs.slice(2, 6)
        ]).slice(0, 10);

        const recentlyPlayed = dedupeTracks([
          ...indie.songs.slice(2, 6),
          ...bollywood.songs.slice(0, 4)
        ]).slice(0, 8);

        const allArtistsMap = new Map<string, any>();
        for (const a of [...bollywood.artists, ...punjabi.artists, ...indie.artists]) {
          if (a && a.name && !allArtistsMap.has(a.name.toLowerCase())) {
            allArtistsMap.set(a.name.toLowerCase(), a);
          }
        }

        const allAlbumsMap = new Map<string, any>();
        for (const alb of [...bollywood.albums, ...punjabi.albums, ...indie.albums]) {
          if (alb && alb.id && !allAlbumsMap.has(alb.id)) {
            allAlbumsMap.set(alb.id, alb);
          }
        }

        const allAlbums = Array.from(allAlbumsMap.values());

        const feedData = {
          greeting,
          quickPicks,
          recentlyPlayed,
          madeForYou: [],
          trending,
          popularSongs,
          popularArtists: Array.from(allArtistsMap.values()).slice(0, 10),
          newReleases: allAlbums.slice(0, 8),
          recommendedAlbums:
            allAlbums.slice(4, 12).length > 0 ? allAlbums.slice(4, 12) : allAlbums.slice(0, 8),
          moods: [
            { id: "bollywood-romance", name: "Bollywood Romance", color: "from-rose-600 to-pink-900" },
            { id: "punjabi-fire", name: "Punjabi Hits", color: "from-amber-500 to-orange-900" },
            { id: "indie-chill", name: "Indie Chill", color: "from-emerald-600 to-teal-900" },
            { id: "late-night-lofi", name: "Late Night Vibes", color: "from-indigo-600 to-slate-900" }
          ]
        };

        if (quickPicks.length > 0) {
          this.homeFeedCache = { timestamp: Date.now(), data: feedData };
        }
        return feedData;
      } catch {
        return {
          greeting,
          quickPicks: [],
          recentlyPlayed: [],
          madeForYou: [],
          trending: [],
          popularSongs: [],
          popularArtists: [],
          newReleases: [],
          recommendedAlbums: [],
          moods: []
        };
      } finally {
        this.inflightHomeFeed = null;
      }
    })();

    return this.inflightHomeFeed;
  }
}

export const auraMusicService = new AuraMusicService();
