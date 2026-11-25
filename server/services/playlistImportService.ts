import { SpotifySearchService } from './spotifySearchService.ts';
import { auraMusicService } from './auraMusicService.ts';
import { AudioStreamResolver, isDirectPlayableCdnUrl } from './AudioStreamResolver.ts';

let sharedInnertubePromise: Promise<any> | null = null;
function getSharedInnertube(): Promise<any> {
  if (!sharedInnertubePromise) {
    const dynamicImport = new Function('specifier', 'return import(specifier)');
    sharedInnertubePromise = dynamicImport('youtubei.js')
      .then((mod: any) => {
        if (mod?.Log?.setLevel && mod?.Log?.Level) {
          mod.Log.setLevel(mod.Log.Level.NONE);
        }
        return mod.Innertube.create({ retrieve_player: false });
      })
      .catch((err: any) => {
        sharedInnertubePromise = null;
        throw err;
      });
  }
  return sharedInnertubePromise;
}

export interface ImportedTrackItem {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album: string;
  albumId: string;
  duration: number;
  artworkUrl: string;
  images: {
    small: string;
    medium: string;
    large: string;
  };
  playbackAvailability: boolean;
  streamUrl: string;
  mimeType: string;
  provider: string;
  isrc?: string;
}

export interface ImportedPlaylistResult {
  source: 'spotify' | 'youtube';
  sourceId: string;
  title: string;
  description: string;
  coverImage: string;
  owner: string;
  trackCount: number;
  tracks: ImportedTrackItem[];
}

function parseDurationTextToSec(text?: string): number {
  if (!text || typeof text !== 'string') return 210;
  const parts = text
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.some(isNaN)) return 210;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 210;
}

function cleanTrackTitle(rawTitle: string, rawArtist: string): { title: string; artist: string } {
  let title = String(rawTitle || '').trim();
  let artist = String(rawArtist || '')
    .trim()
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  // Remove common YouTube noise suffixes
  title = title
    .replace(
      /\s*\((?:Official\s*(?:Music\s*)?(?:Video|Audio|Lyric\s*Video|Visualizer)|Full\s*(?:Video|Song|Audio)|Lyric\s*Video|Lyrics|Audio|HD|4K|HQ)\)/gi,
      ''
    )
    .replace(
      /\s*\[(?:Official\s*(?:Music\s*)?(?:Video|Audio|Lyric\s*Video|Visualizer)|Full\s*(?:Video|Song|Audio)|Lyric\s*Video|Lyrics|Audio|HD|4K|HQ)\]/gi,
      ''
    )
    .replace(/\s*\|\s*(?:Official\s*(?:Music\s*)?(?:Video|Audio)|Full\s*Video).*$/i, '')
    .trim();

  const hadPipeCredits = title.includes('|');
  if (hadPipeCredits) {
    const pipeParts = title
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    if (pipeParts.length >= 1) {
      title = pipeParts[0];
    }
  }

  // Handle "First - Second" titles carefully
  if (title.includes(' - ')) {
    const parts = title
      .split(' - ')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0];
      const second = parts.slice(1).join(' - ');
      if (artist && artist.toLowerCase() === first.toLowerCase()) {
        // Channel matches first segment: "The Weeknd - Blinding Lights"
        artist = first;
        title = second;
      } else if (hadPipeCredits) {
        // Indian/Bollywood label format with pipes: "Song Title - Artist/Movie | Credits"
        title = first;
        if (
          !artist ||
          /t-series|zee music|sony music|tips|saregama|yrf|speed records|desi melodies/i.test(artist)
        ) {
          artist = second;
        }
      } else if (!artist) {
        artist = first;
        title = second;
      }
    }
  }

  return {
    title: title || 'Unknown Track',
    artist: artist || 'Unknown Artist',
  };
}

function formatNormalizedTrack(raw: any, fallbackAlbum = ''): ImportedTrackItem {
  const art =
    raw.images?.large ||
    raw.images?.medium ||
    raw.images?.small ||
    raw.artworkUrl ||
    raw.coverUrl ||
    raw.image ||
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&auto=format&fit=crop&q=80';

  const id = String(raw.id || `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const title = String(raw.title || 'Unknown Title');
  const artist = String(raw.artist || 'Unknown Artist');
  const duration = Number(raw.duration) > 0 ? Math.round(Number(raw.duration)) : 210;

  // Never keep non-HTTP pseudo-URLs ("youtube:...") or 30s Spotify previews ("p.scdn.co")
  const rawStream = String(raw.streamUrl || '').trim();
  let streamUrl =
    isDirectPlayableCdnUrl(rawStream) && !rawStream.includes('p.scdn.co') ? rawStream : '';
  let mimeType = raw.mimeType || 'audio/mp4';

  const cached =
    AudioStreamResolver.getCachedById(id) ||
    AudioStreamResolver.getCachedByTitleArtist(title, artist);
  if (cached && cached.url) {
    streamUrl = cached.url;
    mimeType = cached.mimeType || mimeType;
  }

  return {
    id,
    title,
    artist,
    artistId: String(
      raw.artistId ||
        `artist-${String(artist || 'unknown')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}`
    ),
    album: String(raw.album || fallbackAlbum || 'Single'),
    albumId: String(raw.albumId || 'imported-album'),
    duration,
    artworkUrl: art,
    images: {
      small: raw.images?.small || art,
      medium: raw.images?.medium || art,
      large: raw.images?.large || art,
    },
    playbackAvailability: true,
    streamUrl,
    mimeType,
    provider: String(raw.provider || 'spotify'),
    isrc: raw.isrc ? String(raw.isrc) : undefined,
  };
}

async function prewarmImportedPlaylistTracks(result: ImportedPlaylistResult): Promise<ImportedPlaylistResult> {
  if (!result || !Array.isArray(result.tracks) || result.tracks.length === 0) {
    return result;
  }

  for (const t of result.tracks) {
    auraMusicService.rememberTrackMetadata(t);
  }

  // Pre-resolve the first 2 tracks with a strict 1.8s budget so "Play Now" is instant without slowing down extraction
  const topTracks = result.tracks.slice(0, 2);
  await Promise.race([
    Promise.allSettled(
      topTracks.map(async (track) => {
        const resolved = await AudioStreamResolver.resolveFullTrack(
          track.id,
          track.title,
          track.artist,
          track.duration
        );
        if (resolved && resolved.url) {
          track.streamUrl = resolved.url;
          track.mimeType = resolved.mimeType || track.mimeType || 'audio/mp4';
        }
      })
    ),
    new Promise((r) => setTimeout(r, 1800)),
  ]);

  // Background resolve tracks 3..6 without blocking response
  result.tracks.slice(2, 6).forEach((track) => {
    AudioStreamResolver.resolveFullTrack(
      track.id,
      track.title,
      track.artist,
      track.duration
    ).catch(() => {});
  });

  return result;
}

async function scrapeSpotifyEmbed(
  entityType: 'playlist' | 'album' | 'track',
  spotifyId: string
): Promise<ImportedPlaylistResult | null> {
  if (entityType === 'playlist') {
    try {
      const fullPl = await SpotifySearchService.fetchFullSpotifyPlaylistViaPathfinder(spotifyId);
      if (fullPl && Array.isArray(fullPl.tracks) && fullPl.tracks.length > 0) {
        const normalizedTracks = fullPl.tracks.map((t: any) =>
          formatNormalizedTrack(t, fullPl.title)
        );
        return {
          source: 'spotify',
          sourceId: spotifyId,
          title: fullPl.title || 'Spotify Playlist',
          description:
            fullPl.description || `Imported from Spotify • ${normalizedTracks.length} songs`,
          coverImage: fullPl.coverImage || normalizedTracks[0]?.artworkUrl || '',
          owner: fullPl.userId || 'Spotify',
          trackCount: normalizedTracks.length,
          tracks: normalizedTracks,
        };
      }
    } catch (pErr) {
      console.warn('[PlaylistImport] Pathfinder direct fetch fallback notice:', pErr);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const embedUrl = `https://open.spotify.com/embed/${entityType}/${spotifyId}`;
    const res = await fetch(embedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (!match?.[1]) return null;

    const json = JSON.parse(match[1]);
    const entity = json?.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;

    const title = entity.name || entity.title || 'Imported Spotify Playlist';
    const owner = entity.subtitle || entity.authors?.[0]?.name || 'Spotify';
    const coverImage =
      entity.coverArt?.sources?.[0]?.url ||
      entity.visualIdentity?.image?.[0]?.url ||
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80';

    if (entityType === 'track') {
      const durationSec = entity.duration ? Math.round(entity.duration / 1000) : 210;
      const track = formatNormalizedTrack({
        id: `spotify-track-${spotifyId}`,
        title,
        artist: owner,
        album: title,
        duration: durationSec,
        images: { small: coverImage, medium: coverImage, large: coverImage },
        provider: 'spotify',
      });
      return {
        source: 'spotify',
        sourceId: spotifyId,
        title: `${title} Mix`,
        description: `Imported from Spotify (${owner})`,
        coverImage,
        owner,
        trackCount: 1,
        tracks: [track],
      };
    }

    const rawList: any[] = entity.trackList || [];
    const tracks: ImportedTrackItem[] = rawList
      .map((item: any, idx: number) => {
        const uri = String(item.uri || '');
        const trackSpotifyId = uri.includes(':track:')
          ? uri.split(':track:')[1]
          : `${spotifyId}_${idx}`;
        const durationSec = item.duration ? Math.round(Number(item.duration) / 1000) : 210;
        return formatNormalizedTrack(
          {
            id: `spotify-track-${trackSpotifyId}`,
            title: item.title || 'Unknown Title',
            artist: item.subtitle || owner || 'Unknown Artist',
            album: entityType === 'album' ? title : '',
            duration: durationSec,
            images: { small: coverImage, medium: coverImage, large: coverImage },
            provider: 'spotify',
          },
          title
        );
      })
      .filter((t) => Boolean(t.title));

    if (tracks.length === 0) return null;

    return {
      source: 'spotify',
      sourceId: spotifyId,
      title,
      description: `Imported from Spotify • ${tracks.length} songs`,
      coverImage,
      owner,
      trackCount: tracks.length,
      tracks,
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function importFromSpotify(
  entityType: 'playlist' | 'album' | 'track',
  spotifyId: string
): Promise<ImportedPlaylistResult> {
  if (entityType === 'playlist') {
    try {
      const pl = await SpotifySearchService.getPlaylist(`spotify-playlist-${spotifyId}`);
      if (pl && Array.isArray(pl.tracks) && pl.tracks.length > 0) {
        const normalizedTracks = pl.tracks.map((t: any) => formatNormalizedTrack(t, pl.title));
        const cover =
          pl.coverImage ||
          normalizedTracks[0]?.artworkUrl ||
          'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80';
        return prewarmImportedPlaylistTracks({
          source: 'spotify',
          sourceId: spotifyId,
          title: pl.title || 'Spotify Playlist',
          description:
            pl.description || `Imported from Spotify • ${normalizedTracks.length} songs`,
          coverImage: cover,
          owner: pl.userId || 'Spotify',
          trackCount: normalizedTracks.length,
          tracks: normalizedTracks,
        });
      }
    } catch {}
  } else if (entityType === 'album') {
    try {
      const alb = await SpotifySearchService.getAlbum(`spotify-album-${spotifyId}`);
      if (alb && Array.isArray(alb.tracks) && alb.tracks.length > 0) {
        const normalizedTracks = alb.tracks.map((t: any) => formatNormalizedTrack(t, alb.name || alb.title));
        const cover =
          alb.images?.large ||
          alb.images?.medium ||
          normalizedTracks[0]?.artworkUrl ||
          'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80';
        return prewarmImportedPlaylistTracks({
          source: 'spotify',
          sourceId: spotifyId,
          title: alb.name || alb.title || 'Spotify Album',
          description: `Album by ${alb.artist || 'Spotify'} • ${normalizedTracks.length} songs`,
          coverImage: cover,
          owner: alb.artist || 'Spotify',
          trackCount: normalizedTracks.length,
          tracks: normalizedTracks,
        });
      }
    } catch {}
  } else if (entityType === 'track') {
    try {
      const tr = await SpotifySearchService.getTrack(`spotify-track-${spotifyId}`);
      if (tr) {
        const norm = formatNormalizedTrack(tr, tr.album);
        return prewarmImportedPlaylistTracks({
          source: 'spotify',
          sourceId: spotifyId,
          title: `${norm.title} - Single`,
          description: `Imported from Spotify • ${norm.artist}`,
          coverImage: norm.artworkUrl,
          owner: norm.artist,
          trackCount: 1,
          tracks: [norm],
        });
      }
    } catch {}
  }

  // Fallback to direct embed scraping
  const embedResult = await scrapeSpotifyEmbed(entityType, spotifyId);
  if (embedResult && embedResult.tracks.length > 0) {
    return prewarmImportedPlaylistTracks(embedResult);
  }

  throw new Error(
    'Could not extract tracks from this Spotify link. Make sure the playlist is public and the URL is valid.'
  );
}

function findDeepObjectsByKey(obj: any, targetKey: string, results: any[] = []): any[] {
  if (!obj || typeof obj !== 'object') return results;
  if (targetKey in obj && obj[targetKey]) {
    results.push(obj[targetKey]);
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      findDeepObjectsByKey(item, targetKey, results);
    }
  } else {
    for (const key of Object.keys(obj)) {
      findDeepObjectsByKey(obj[key], targetKey, results);
    }
  }
  return results;
}

async function importFromYouTubePlaylist(
  listId: string,
  seedVideoId?: string
): Promise<ImportedPlaylistResult> {
  const cleanListId = String(listId || '')
    .trim()
    .replace(/^VL/, '');

  // Strategy 1: Use Innertube Web `yt.getPlaylist(cleanListId)` (handles both LockupView and PlaylistVideo items up to 2500 tracks)
  try {
    const yt = await getSharedInnertube();
    const pl: any = await yt.getPlaylist(cleanListId);
    if (pl && Array.isArray(pl.items) && pl.items.length > 0) {
      let page: any = pl;
      const allItems: any[] = [...(pl.items || [])];
      let continuations = 0;
      while (page && page.has_continuation && allItems.length < 2500 && continuations < 25) {
        try {
          page = await page.getContinuation();
          continuations++;
          if (page && Array.isArray(page.items) && page.items.length > 0) {
            allItems.push(...page.items);
          } else {
            break;
          }
        } catch {
          break;
        }
      }

      const plTitle =
        pl.info?.title ||
        pl.page?.header?.page_header_view_model?.title?.dynamic_text_view_model?.text?.content ||
        'YouTube Playlist';
      const plOwner =
        pl.info?.author?.name ||
        pl.page?.header?.page_header_view_model?.metadata?.content_metadata_view_model
          ?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.content ||
        'YouTube';

      const tracks: ImportedTrackItem[] = [];
      const seenIds = new Set<string>();

      for (const item of allItems as any[]) {
        const videoId =
          item.id ||
          item.content_id ||
          item.video_id ||
          item.renderer_context?.command_context?.on_tap?.payload?.videoId;
        if (!videoId || typeof videoId !== 'string' || seenIds.has(videoId)) continue;
        seenIds.add(videoId);

        const rawTitle =
          item.metadata?.title?.text ||
          item.title?.text ||
          item.title?.toString?.() ||
          '';
        if (!rawTitle || rawTitle === '[Deleted video]' || rawTitle === '[Private video]') {
          continue;
        }

        const rawAuthor =
          item.author?.name ||
          item.short_byline?.text ||
          item.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.text ||
          plOwner ||
          'YouTube';

        let durationSec = Number(item.duration?.seconds) || 0;
        if (!durationSec) {
          const badgeText =
            item.duration?.text ||
            item.content_image?.overlays?.[0]?.badges?.[0]?.text ||
            '';
          durationSec = parseDurationTextToSec(badgeText);
        }

        const { title, artist } = cleanTrackTitle(rawTitle, rawAuthor);
        const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        tracks.push(
          formatNormalizedTrack({
            id: `yt-track-${videoId}`,
            title,
            artist,
            album: plTitle,
            duration: durationSec || 210,
            artworkUrl: thumb,
            images: { small: thumb, medium: thumb, large: thumb },
            streamUrl: '',
            provider: 'youtube',
          })
        );
      }

      if (tracks.length > 0) {
        const cover =
          pl.info?.thumbnails?.[0]?.url ||
          tracks[0].artworkUrl;
        return prewarmImportedPlaylistTracks({
          source: 'youtube',
          sourceId: cleanListId,
          title: plTitle,
          description: `Imported from YouTube • ${tracks.length} tracks`,
          coverImage: cover,
          owner: plOwner,
          trackCount: tracks.length,
          tracks,
        });
      }
    }
  } catch {}

  // Strategy 2: Scrape YouTube playlist browse page for ytInitialData (handles both playlistVideoRenderer & lockupViewModel)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(cleanListId)}&hl=en`;
    const res = await fetch(ytUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+417',
      },
    });
    clearTimeout(timer);

    if (res.ok) {
      const html = await res.text();
      const match =
        html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/) ||
        html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);

      if (match?.[1]) {
        const data = JSON.parse(match[1]);
        const metaTitle =
          data?.metadata?.playlistMetadataRenderer?.title ||
          data?.header?.playlistHeaderRenderer?.title?.simpleText ||
          data?.header?.pageHeaderRenderer?.pageTitle ||
          'YouTube Playlist';
        const owner =
          data?.header?.playlistHeaderRenderer?.ownerText?.runs?.[0]?.text ||
          'YouTube';

        const videoRenderers = findDeepObjectsByKey(data, 'playlistVideoRenderer');
        const lockupModels = findDeepObjectsByKey(data, 'lockupViewModel');
        const tracks: ImportedTrackItem[] = [];
        const seenIds = new Set<string>();

        for (const vr of videoRenderers) {
          const videoId = vr?.videoId;
          if (!videoId || seenIds.has(videoId)) continue;
          seenIds.add(videoId);

          const rawTitle = vr?.title?.runs?.[0]?.text || vr?.title?.simpleText || '';
          const rawAuthor =
            vr?.shortBylineText?.runs?.[0]?.text ||
            vr?.longBylineText?.runs?.[0]?.text ||
            owner;

          if (!rawTitle || rawTitle === '[Deleted video]' || rawTitle === '[Private video]') {
            continue;
          }

          const { title, artist } = cleanTrackTitle(rawTitle, rawAuthor);
          const durationSec = Number(vr?.lengthSeconds) || 210;
          const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          tracks.push(
            formatNormalizedTrack({
              id: `yt-track-${videoId}`,
              title,
              artist,
              album: metaTitle,
              duration: durationSec,
              artworkUrl: thumb,
              images: { small: thumb, medium: thumb, large: thumb },
              streamUrl: '',
              provider: 'youtube',
            })
          );
        }

        for (const lm of lockupModels) {
          const videoId = lm?.contentId;
          if (!videoId || typeof videoId !== 'string' || videoId.length !== 11 || seenIds.has(videoId)) {
            continue;
          }
          seenIds.add(videoId);

          const rawTitle = lm?.metadata?.lockupMetadataViewModel?.title?.content || '';
          if (!rawTitle || rawTitle === '[Deleted video]' || rawTitle === '[Private video]') {
            continue;
          }
          const rawAuthor =
            lm?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel
              ?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || owner;
          const badgeText =
            lm?.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel
              ?.badges?.[0]?.thumbnailBadgeViewModel?.text || '';

          const { title, artist } = cleanTrackTitle(rawTitle, rawAuthor);
          const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          tracks.push(
            formatNormalizedTrack({
              id: `yt-track-${videoId}`,
              title,
              artist,
              album: metaTitle,
              duration: parseDurationTextToSec(badgeText),
              artworkUrl: thumb,
              images: { small: thumb, medium: thumb, large: thumb },
              streamUrl: '',
              provider: 'youtube',
            })
          );
        }

        if (tracks.length > 0) {
          const coverImage =
            data?.microformat?.microformatDataRenderer?.thumbnail?.thumbnails?.slice(-1)?.[0]
              ?.url || tracks[0].artworkUrl;
          return prewarmImportedPlaylistTracks({
            source: 'youtube',
            sourceId: cleanListId,
            title: metaTitle,
            description: `Imported from YouTube • ${tracks.length} tracks`,
            coverImage,
            owner,
            trackCount: tracks.length,
            tracks,
          });
        }
      }
    }
  } catch {
    clearTimeout(timer);
  }

  // Strategy 3: YouTube Music InnerTube browse endpoint (handles YT Music & OLAK5uy_ album/playlist links)
  try {
    const browseId = cleanListId.startsWith('VL') ? cleanListId : `VL${cleanListId}`;
    const ytmRes = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
        'X-YouTube-Client-Name': '67',
        'X-YouTube-Client-Version': '1.20240801.01.00',
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20240801.01.00',
            hl: 'en',
            gl: 'IN',
          },
        },
        browseId,
      }),
      signal: AbortSignal.timeout(6000) as any,
    });

    if (ytmRes.ok) {
      const ytmJson: any = await ytmRes.json();
      const responsiveItems = findDeepObjectsByKey(ytmJson, 'musicResponsiveListItemRenderer');
      const tracks: ImportedTrackItem[] = [];
      const seenIds = new Set<string>();

      const headerRenderers = [
        ...findDeepObjectsByKey(ytmJson, 'musicDetailHeaderRenderer'),
        ...findDeepObjectsByKey(ytmJson, 'musicResponsiveHeaderRenderer'),
      ];
      const plTitle =
        headerRenderers[0]?.title?.runs?.[0]?.text || 'YouTube Music Playlist';
      const plOwner =
        headerRenderers[0]?.subtitle?.runs?.[2]?.text ||
        headerRenderers[0]?.straplineTextOne?.runs?.[0]?.text ||
        'YouTube Music';

      for (const r of responsiveItems) {
        const videoId =
          r?.playlistItemData?.videoId ||
          r?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
            ?.playNavigationEndpoint?.watchEndpoint?.videoId;
        if (!videoId || seenIds.has(videoId)) continue;
        seenIds.add(videoId);

        const rawTitle =
          r?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text ||
          '';
        if (!rawTitle) continue;
        const metaRuns: any[] =
          r?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
        const rawAuthor = metaRuns[0]?.text || plOwner;
        const durText =
          r?.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs?.[0]?.text ||
          '3:30';

        const { title, artist } = cleanTrackTitle(rawTitle, rawAuthor);
        const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        tracks.push(
          formatNormalizedTrack({
            id: `yt-track-${videoId}`,
            title,
            artist,
            album: plTitle,
            duration: parseDurationTextToSec(durText),
            artworkUrl: thumb,
            images: { small: thumb, medium: thumb, large: thumb },
            streamUrl: '',
            provider: 'youtube',
          })
        );
      }

      if (tracks.length > 0) {
        return prewarmImportedPlaylistTracks({
          source: 'youtube',
          sourceId: cleanListId,
          title: plTitle,
          description: `Imported from YouTube Music • ${tracks.length} tracks`,
          coverImage: tracks[0].artworkUrl,
          owner: plOwner,
          trackCount: tracks.length,
          tracks,
        });
      }
    }
  } catch {}

  // Strategy 4: If it's a watch URL with a Mix/Radio list (e.g. RD...) or if a seedVideoId was present
  if (seedVideoId || cleanListId.startsWith('RD')) {
    const vid = seedVideoId || cleanListId.replace(/^RD(?:AMVM|EM|CLAK5uy_)?/, '');
    if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid)) {
      return importFromYouTubeSingleVideo(vid);
    }
  }

  // Strategy 5: Piped API fallback
  const pipedInstances = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.adminforge.de',
  ];
  for (const instance of pipedInstances) {
    try {
      const res = await fetch(`${instance}/playlists/${encodeURIComponent(cleanListId)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      if (json && Array.isArray(json.relatedStreams) && json.relatedStreams.length > 0) {
        const title = json.name || 'YouTube Playlist';
        const owner = json.uploader || 'YouTube';
        const tracks: ImportedTrackItem[] = json.relatedStreams
          .map((item: any) => {
            const urlStr = String(item.url || '');
            const vMatch = urlStr.match(/v=([a-zA-Z0-9_-]{11})/);
            const videoId = vMatch?.[1];
            if (!videoId) return null;
            const cleaned = cleanTrackTitle(item.title || '', item.uploaderName || owner);
            const thumb = item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
            return formatNormalizedTrack({
              id: `yt-track-${videoId}`,
              title: cleaned.title,
              artist: cleaned.artist,
              album: title,
              duration: Number(item.duration) || 210,
              artworkUrl: thumb,
              images: { small: thumb, medium: thumb, large: thumb },
              streamUrl: '',
              provider: 'youtube',
            });
          })
          .filter(Boolean) as ImportedTrackItem[];

        if (tracks.length > 0) {
          return prewarmImportedPlaylistTracks({
            source: 'youtube',
            sourceId: cleanListId,
            title,
            description: `Imported from YouTube • ${tracks.length} tracks`,
            coverImage: json.thumbnailUrl || tracks[0].artworkUrl,
            owner,
            trackCount: tracks.length,
            tracks,
          });
        }
      }
    } catch {}
  }

  throw new Error(
    'Could not extract tracks from this YouTube playlist. Make sure the playlist is set to Public or Unlisted (not Private).'
  );
}

async function importFromYouTubeSingleVideo(videoId: string): Promise<ImportedPlaylistResult> {
  // Fetch oembed for video title & author, then build a track + related mix via auraMusicService
  const oembedRes = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
  ).catch(() => null);

  let rawTitle = 'YouTube Track';
  let rawAuthor = 'YouTube';
  if (oembedRes && oembedRes.ok) {
    const oembed: any = await oembedRes.json().catch(() => null);
    if (oembed) {
      rawTitle = oembed.title || rawTitle;
      rawAuthor = oembed.author_name || rawAuthor;
    }
  }

  const { title, artist } = cleanTrackTitle(rawTitle, rawAuthor);
  const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const primaryTrack = formatNormalizedTrack({
    id: `yt-track-${videoId}`,
    title,
    artist,
    album: title,
    duration: 215,
    artworkUrl: thumb,
    images: { small: thumb, medium: thumb, large: thumb },
    streamUrl: '',
    provider: 'youtube',
  });

  const extraTracks: ImportedTrackItem[] = [];
  try {
    const related = await auraMusicService.getRelatedAndRecommendations(
      videoId,
      `${title} ${artist}`,
      14
    );
    for (const s of related || []) {
      const norm = formatNormalizedTrack(
        {
          ...s,
          artworkUrl: s.coverUrl || s.image || s.images?.large,
          streamUrl: s.directSourceUrl || s.streamUrl || '',
          provider: 'youtube',
        },
        title
      );
      if (norm.id !== primaryTrack.id) {
        extraTracks.push(norm);
      }
    }
  } catch {}

  const allTracks = [primaryTrack, ...extraTracks];
  return prewarmImportedPlaylistTracks({
    source: 'youtube',
    sourceId: videoId,
    title: extraTracks.length > 0 ? `${title} Mix` : title,
    description: `Imported from YouTube • ${artist}`,
    coverImage: thumb,
    owner: artist,
    trackCount: allTracks.length,
    tracks: allTracks,
  });
}

export async function importExternalPlaylistByUrl(
  rawInput: string
): Promise<ImportedPlaylistResult> {
  let input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('Please paste a Spotify or YouTube playlist link.');
  }

  // Extract URL if user pasted share text like "Check out my playlist on Spotify: https://open.spotify.com/..."
  const embeddedUrlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  if (embeddedUrlMatch) {
    input = embeddedUrlMatch[0];
  }

  // Resolve shortened Spotify share links (spotify.link / spoti.fi)
  if (/^https?:\/\/(?:spotify\.link|spoti\.fi)\//i.test(input)) {
    try {
      const redirRes = await fetch(input, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(5000) as any,
      });
      if (redirRes.url && redirRes.url.includes('spotify.com')) {
        input = redirRes.url;
      }
    } catch {}
  }

  // 1. Check Spotify URI formats: spotify:playlist:ID, spotify:album:ID, spotify:track:ID
  const spotifyUriMatch = input.match(/^spotify:(playlist|album|track):([a-zA-Z0-9]+)/i);
  if (spotifyUriMatch) {
    const entityType = spotifyUriMatch[1].toLowerCase() as 'playlist' | 'album' | 'track';
    const id = spotifyUriMatch[2];
    return importFromSpotify(entityType, id);
  }

  // 2. Check Spotify Web URLs: https://open.spotify.com/(intl-xx/)?(playlist|album|track)/<id>
  const spotifyUrlMatch = input.match(
    /spotify\.com\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?(playlist|album|track)\/([a-zA-Z0-9]+)/i
  );
  if (spotifyUrlMatch) {
    const entityType = spotifyUrlMatch[1].toLowerCase() as 'playlist' | 'album' | 'track';
    const id = spotifyUrlMatch[2];
    return importFromSpotify(entityType, id);
  }

  // 3. Check YouTube URLs: youtube.com/playlist?list=..., watch?v=...&list=..., music.youtube.com/playlist?list=..., youtu.be/...
  if (input.includes('youtube.com') || input.includes('youtu.be')) {
    try {
      const parsed = new URL(input.startsWith('http') ? input : `https://${input}`);
      const listId = parsed.searchParams.get('list');
      const vId =
        parsed.searchParams.get('v') ||
        (parsed.hostname.includes('youtu.be')
          ? parsed.pathname.replace(/^\//, '').split('/')[0]
          : parsed.pathname.startsWith('/shorts/')
          ? parsed.pathname.replace(/^\/shorts\//, '').split('/')[0]
          : '');

      if (listId) {
        return importFromYouTubePlaylist(listId, vId || undefined);
      }
      if (vId && /^[a-zA-Z0-9_-]{11}$/.test(vId)) {
        return importFromYouTubeSingleVideo(vId);
      }
    } catch {}
  }

  // 4. Bare Spotify 22-char ID fallback
  if (/^[a-zA-Z0-9]{22}$/.test(input)) {
    return importFromSpotify('playlist', input);
  }

  // 5. Bare YouTube PL... / VL... / OLAK5uy_... / RD... playlist ID fallback
  if (/^(VL|PL|OLAK5uy_|UU|FL|RD)[a-zA-Z0-9_-]{8,}$/.test(input)) {
    return importFromYouTubePlaylist(input);
  }

  throw new Error(
    'Unsupported link format. Please paste a valid Spotify Playlist/Album URL (open.spotify.com/playlist/...) or YouTube Playlist URL (youtube.com/playlist?list=...).'
  );
}
