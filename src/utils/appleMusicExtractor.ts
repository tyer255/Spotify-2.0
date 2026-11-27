// Client-Side Apple Music Playlist, Album & Song Extractor
// Strictly extracts the exact tracks inside an Apple Music playlist, album, or song link
// without modifying any backend files.

export interface AppleExtractedTrack {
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

export interface AppleExtractedPlaylist {
  source: 'apple';
  sourceId: string;
  title: string;
  description: string;
  coverImage: string;
  owner: string;
  trackCount: number;
  tracks: AppleExtractedTrack[];
}

const DEFAULT_ARTWORK =
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80';

export function upgradeAppleArtwork(url?: string, size = 600): string {
  if (!url || typeof url !== 'string') return DEFAULT_ARTWORK;
  let cleaned = url.trim();
  if (cleaned.startsWith('//')) cleaned = `https:${cleaned}`;
  return cleaned
    .replace(/\{w\}x\{h\}[a-z]*\.\{f\}/gi, `${size}x${size}bb.jpg`)
    .replace(/\{w\}x\{h\}([a-z]*)/gi, `${size}x${size}bb`)
    .replace(/\.\{f\}/gi, '.jpg')
    .replace(
      /\/\d+x\d+[a-zA-Z0-9._-]*\.(jpg|jpeg|png|webp)(?:\?.*)?$/i,
      `/${size}x${size}bb.jpg`
    );
}

function slugToTitle(slug: string): string {
  if (!slug) return '';
  try {
    return decodeURIComponent(slug)
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return slug.replace(/[-_]+/g, ' ').trim();
  }
}

function parseIsoDurationToSec(iso?: string): number {
  if (!iso || typeof iso !== 'string') return 210;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!match) return 210;
  const hrs = parseInt(match[1] || '0', 10);
  const mins = parseInt(match[2] || '0', 10);
  const secs = parseInt(match[3] || '0', 10);
  const total = hrs * 3600 + mins * 60 + secs;
  return total > 0 ? total : 210;
}

export function isAppleMusicInput(rawInput: string): boolean {
  const input = String(rawInput || '').trim();
  if (!input) return false;
  if (/(?:music|itunes|embed\.music)\.apple\.com\//i.test(input)) return true;
  if (/^pl\.(?:u-)?[a-zA-Z0-9_-]{5,}$/i.test(input)) return true;
  return false;
}

export interface ParsedAppleUrl {
  storefront: string;
  entityType: 'playlist' | 'album' | 'song';
  slug: string;
  entityId: string;
  trackAdamId?: string;
  canonicalUrl: string;
}

export function parseAppleMusicInput(rawInput: string): ParsedAppleUrl | null {
  let input = String(rawInput || '').trim();
  if (!input) return null;

  // Extract embedded URL if user pasted share text like "Listen on Apple Music: https://music.apple.com/..."
  const urlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    input = urlMatch[0];
  }

  // Bare Apple Music playlist ID: pl.xxxx or pl.u-xxxx
  if (/^pl\.(?:u-)?[a-zA-Z0-9_-]{5,}$/i.test(input)) {
    const entityId = input;
    return {
      storefront: 'in',
      entityType: 'playlist',
      slug: '',
      entityId,
      canonicalUrl: `https://music.apple.com/in/playlist/${entityId}`,
    };
  }

  try {
    const parsed = new URL(input.startsWith('http') ? input : `https://${input}`);
    if (!/apple\.com$/i.test(parsed.hostname)) return null;

    const trackParam = parsed.searchParams.get('i') || undefined;
    const segments = parsed.pathname.split('/').filter(Boolean);

    // Detect storefront (2-letter country code like us, in, gb)
    let storefront = 'us';
    let idx = 0;
    if (segments[0] && /^[a-z]{2}(?:-[a-z]{2})?$/i.test(segments[0])) {
      storefront = segments[0].slice(0, 2).toLowerCase();
      idx = 1;
    }

    const rawType = (segments[idx] || '').toLowerCase();
    let entityType: 'playlist' | 'album' | 'song' = 'playlist';
    if (rawType === 'album') entityType = 'album';
    else if (rawType === 'song' || rawType === 'music-video') entityType = 'song';
    else if (rawType === 'playlist') entityType = 'playlist';
    else {
      const plSeg = segments.find((s) => /^pl\./i.test(s));
      if (plSeg) {
        return {
          storefront,
          entityType: 'playlist',
          slug: '',
          entityId: plSeg,
          canonicalUrl: `https://music.apple.com/${storefront}/playlist/${plSeg}`,
        };
      }
      return null;
    }

    const remaining = segments.slice(idx + 1);
    if (remaining.length === 0) return null;

    const entityId = remaining[remaining.length - 1];
    const slug = remaining.length > 1 ? remaining[0] : '';

    const pathWithSlug = slug
      ? `/${storefront}/${entityType}/${slug}/${entityId}`
      : `/${storefront}/${entityType}/${entityId}`;

    return {
      storefront,
      entityType,
      slug,
      entityId,
      trackAdamId: trackParam,
      canonicalUrl: `https://music.apple.com${pathWithSlug}`,
    };
  } catch {
    return null;
  }
}

function buildAppleTrack(raw: {
  id?: string | number;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
  isrc?: string;
}): AppleExtractedTrack {
  const cleanTitle = String(raw.title || 'Unknown Title').trim();
  const cleanArtist = String(raw.artist || 'Apple Music').trim();
  const cleanAlbum = String(raw.album || cleanTitle || 'Single').trim();
  const largeArt = upgradeAppleArtwork(raw.artworkUrl, 600);
  const mediumArt = upgradeAppleArtwork(raw.artworkUrl, 300);
  const smallArt = upgradeAppleArtwork(raw.artworkUrl, 150);
  const id = raw.id
    ? `apple-${String(raw.id).replace(/^apple-/, '')}`
    : `apple-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    title: cleanTitle,
    artist: cleanArtist,
    artistId: `artist-${cleanArtist.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    album: cleanAlbum,
    albumId: `album-${cleanAlbum.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    duration:
      raw.durationSec && raw.durationSec > 0 ? Math.round(raw.durationSec) : 210,
    artworkUrl: largeArt,
    images: {
      small: smallArt,
      medium: mediumArt,
      large: largeArt,
    },
    playbackAvailability: true,
    streamUrl: '',
    mimeType: 'audio/mp4',
    provider: 'apple',
    isrc: raw.isrc,
  };
}

/**
 * Fetches iTunes Lookup JSON with automatic JSONP fallback if fetch is blocked
 */
async function fetchItunesJson(url: string, timeoutMs = 6000): Promise<any> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      return await res.json();
    }
  } catch {}

  if (typeof document !== 'undefined') {
    return new Promise((resolve) => {
      const cbName = `__hpxItunesCb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const script = document.createElement('script');
      let settled = false;

      const cleanup = () => {
        try {
          delete (window as any)[cbName];
          if (script.parentNode) script.parentNode.removeChild(script);
        } catch {}
      };

      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(null);
      }, timeoutMs);

      (window as any)[cbName] = (data: any) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cleanup();
        resolve(data);
      };

      const sep = url.includes('?') ? '&' : '?';
      script.src = `${url}${sep}callback=${cbName}`;
      script.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cleanup();
        resolve(null);
      };
      document.head.appendChild(script);
    });
  }

  return null;
}

/**
 * Batch lookup Apple Music Adam IDs via official iTunes Lookup API
 */
async function lookupTracksByAdamIds(
  adamIds: string[],
  storefront = 'us'
): Promise<Map<string, AppleExtractedTrack>> {
  const uniqueIds = Array.from(
    new Set(adamIds.map((id) => String(id).trim()).filter((id) => /^\d+$/.test(id)))
  );
  const tracksById = new Map<string, AppleExtractedTrack>();
  if (uniqueIds.length === 0) return tracksById;

  const CHUNK_SIZE = 45;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const countries = Array.from(new Set([storefront, 'us', 'in']));

    for (const country of countries) {
      const missingIds = chunk.filter((id) => !tracksById.has(id));
      if (missingIds.length === 0) break;

      const url = `https://itunes.apple.com/lookup?id=${missingIds.join(',')}&country=${country}&entity=song`;
      const data = await fetchItunesJson(url, 6000);
      if (data && Array.isArray(data.results)) {
        for (const item of data.results) {
          if (
            (item.wrapperType === 'track' || item.kind === 'song') &&
            item.trackId &&
            item.trackName
          ) {
            const idStr = String(item.trackId);
            if (!tracksById.has(idStr)) {
              tracksById.set(
                idStr,
                buildAppleTrack({
                  id: idStr,
                  title: item.trackName,
                  artist: item.artistName || 'Unknown Artist',
                  album: item.collectionName || item.trackName,
                  durationSec: item.trackTimeMillis
                    ? Math.round(item.trackTimeMillis / 1000)
                    : 210,
                  artworkUrl: item.artworkUrl100 || item.artworkUrl60,
                })
              );
            }
          }
        }
      }
    }
  }

  return tracksById;
}

/**
 * Fetches the full Apple Music page HTML using the existing /api/image-proxy gateway
 * (which returns the complete, untruncated Apple Music SSR HTML with serialized-server-data).
 */
async function fetchApplePageHtml(targetUrl: string, timeoutMs = 9000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(targetUrl)}`;
    const res = await fetch(proxyUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    if (text && text.length > 500) {
      return text;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts ONLY the exact playlist/album/song tracks from Apple Music's SSR HTML.
 * Never includes "Featured Artists", "More by Artist", or "You Might Also Like" sections.
 */
export async function parseAppleMusicHtml(
  html: string,
  parsedUrl: ParsedAppleUrl
): Promise<AppleExtractedPlaylist | null> {
  if (!html || html.length < 500) return null;

  const extractMeta = (attrName: string, attrVal: string): string => {
    const re1 = new RegExp(
      `<meta[^>]+${attrName}=["']${attrVal}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrVal}["']`,
      'i'
    );
    return (html.match(re1)?.[1] || html.match(re2)?.[1] || '').trim();
  };

  let title =
    extractMeta('name', 'apple:title') ||
    extractMeta('property', 'og:title') ||
    extractMeta('name', 'twitter:title') ||
    '';
  title = title
    .replace(/\s+on\s+Apple\s+Music\s*$/i, '')
    .replace(/\s+-\s+Apple\s+Music\s*$/i, '')
    .trim();

  let description =
    extractMeta('name', 'apple:description') ||
    extractMeta('property', 'og:description') ||
    extractMeta('name', 'description') ||
    '';

  let coverImage =
    extractMeta('property', 'og:image:secure_url') ||
    extractMeta('property', 'og:image') ||
    extractMeta('name', 'twitter:image') ||
    '';

  let owner = 'Apple Music';
  const extractedTracks: AppleExtractedTrack[] = [];

  // 1. Primary Extraction: <script id="serialized-server-data" type="application/json">
  const serverDataMatch = html.match(
    /<script[^>]*id=["']?serialized-server-data["']?[^>]*>([\s\S]*?)<\/script>/i
  );

  if (serverDataMatch?.[1]) {
    try {
      const rawJson = JSON.parse(serverDataMatch[1]);
      const dataEntries = Array.isArray(rawJson)
        ? rawJson
        : Array.isArray(rawJson?.data)
        ? rawJson.data
        : [rawJson];

      for (const entry of dataEntries) {
        const sections: any[] = entry?.data?.sections || entry?.sections || [];
        if (!Array.isArray(sections) || sections.length === 0) continue;

        // 1a. Extract Header Metadata from containerDetailHeaderLockup / songDetailHeader
        for (const sec of sections) {
          const itemKind = String(sec?.itemKind || '');
          const secId = String(sec?.id || '');
          if (
            itemKind === 'containerDetailHeaderLockup' ||
            itemKind === 'songDetailHeader' ||
            secId.includes('detail-header')
          ) {
            const headerItem = sec?.items?.[0];
            if (headerItem) {
              if (typeof headerItem.title === 'string' && headerItem.title.trim()) {
                title = headerItem.title.trim();
              }
              const artUrl =
                headerItem.artwork?.dictionary?.url ||
                headerItem.artwork?.url ||
                headerItem.tallArtwork?.dictionary?.url ||
                '';
              if (artUrl) {
                coverImage = upgradeAppleArtwork(artUrl, 600);
              }
              if (
                typeof headerItem.curatorName === 'string' &&
                headerItem.curatorName.trim()
              ) {
                owner = headerItem.curatorName.trim();
              } else if (
                Array.isArray(headerItem.subtitleLinks) &&
                headerItem.subtitleLinks.length > 0
              ) {
                const subTitles = headerItem.subtitleLinks
                  .map((s: any) => s?.title)
                  .filter(Boolean)
                  .join(', ');
                if (subTitles) owner = subTitles;
              } else if (
                typeof headerItem.artists === 'string' &&
                headerItem.artists.trim()
              ) {
                owner = headerItem.artists.trim();
              }
            }
          }
        }

        // 1b. Extract Tracks STRICTLY from trackLockup / track-list sections
        // (Excludes featured-artists, more-by-artist, appears-on, you-might-also-like, related-videos)
        for (const sec of sections) {
          const itemKind = String(sec?.itemKind || '');
          const secId = String(sec?.id || '');
          const isStrictTrackListSection =
            itemKind === 'trackLockup' ||
            (secId.startsWith('track-list') &&
              !secId.includes('footer') &&
              itemKind !== 'containerDetailTracklistFooterLockup');

          if (!isStrictTrackListSection || !Array.isArray(sec?.items)) continue;

          for (const item of sec.items) {
            if (!item || typeof item !== 'object') continue;
            const trackTitle =
              typeof item.title === 'string' ? item.title.trim() : '';
            if (!trackTitle) continue;

            const artistName =
              typeof item.artistName === 'string' && item.artistName.trim()
                ? item.artistName.trim()
                : Array.isArray(item.subtitleLinks) && item.subtitleLinks.length > 0
                ? item.subtitleLinks
                    .map((s: any) => s?.title)
                    .filter(Boolean)
                    .join(', ')
                : typeof item.composer === 'string' && item.composer.trim()
                ? item.composer.trim()
                : owner || 'Apple Music';

            const albumName =
              typeof item.albumName === 'string' && item.albumName.trim()
                ? item.albumName.trim()
                : Array.isArray(item.tertiaryLinks) && item.tertiaryLinks[0]?.title
                ? String(item.tertiaryLinks[0].title).trim()
                : title || 'Apple Music';

            const adamId =
              item.contentDescriptor?.identifiers?.storeAdamID ||
              item.id ||
              `${extractedTracks.length + 1}`;

            const durationMs = Number(item.duration) || 0;
            const durationSec =
              durationMs > 1000
                ? Math.round(durationMs / 1000)
                : durationMs > 0
                ? durationMs
                : 210;

            const trackArt =
              item.artwork?.dictionary?.url ||
              item.artwork?.url ||
              coverImage;

            // If user pasted an album link with ?i=<trackAdamId>, still import the full album or prioritize the track
            extractedTracks.push(
              buildAppleTrack({
                id: adamId,
                title: trackTitle,
                artist: artistName,
                album: albumName,
                durationSec,
                artworkUrl: trackArt,
              })
            );
          }
        }

        // 1c. Single Song Page (/song/<slug>/<id>): Extract the single song from songDetailHeader
        if (extractedTracks.length === 0) {
          for (const sec of sections) {
            if (String(sec?.itemKind || '') === 'songDetailHeader') {
              const songItem = sec?.items?.[0];
              if (songItem && typeof songItem.title === 'string') {
                const artistName =
                  (typeof songItem.artists === 'string' && songItem.artists.trim()) ||
                  (Array.isArray(songItem.artistLinks)
                    ? songItem.artistLinks
                        .map((a: any) => a?.title)
                        .filter(Boolean)
                        .join(', ')
                    : '') ||
                  owner ||
                  'Apple Music';
                const albumName =
                  (typeof songItem.album === 'string' && songItem.album.trim()) ||
                  (Array.isArray(songItem.albumLinks) &&
                    songItem.albumLinks[0]?.title) ||
                  songItem.title;
                const adamId =
                  songItem.contentDescriptor?.identifiers?.storeAdamID ||
                  parsedUrl.entityId;
                const artUrl =
                  songItem.artwork?.dictionary?.url ||
                  songItem.artwork?.url ||
                  coverImage;

                extractedTracks.push(
                  buildAppleTrack({
                    id: adamId,
                    title: songItem.title.trim(),
                    artist: artistName,
                    album: albumName,
                    durationSec: 210,
                    artworkUrl: artUrl,
                  })
                );
              }
            }
          }
        }
      }
    } catch {}
  }

  // 2. Secondary Schema Extraction: <script id=schema:music-playlist type="application/ld+json">
  if (extractedTracks.length === 0) {
    const ldMatches = Array.from(
      html.matchAll(
        /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
      )
    );
    for (const m of ldMatches) {
      try {
        const ld = JSON.parse(m[1]);
        const entries = Array.isArray(ld) ? ld : [ld];
        for (const entry of entries) {
          if (
            entry?.['@type'] === 'MusicPlaylist' ||
            entry?.['@type'] === 'MusicAlbum'
          ) {
            if (entry.name && !title) title = String(entry.name).trim();
            if (entry.description && !description) {
              description = String(entry.description).trim();
            }
            if (entry.author?.name && owner === 'Apple Music') {
              owner = String(entry.author.name).trim();
            }
            const rawTracks = Array.isArray(entry.track) ? entry.track : [];
            const adamIds = rawTracks
              .map((tr: any) => {
                const u = String(tr?.url || '');
                return u.match(/\/(\d+)(?:\?|$)/)?.[1] || '';
              })
              .filter(Boolean);

            const hydratedMap = await lookupTracksByAdamIds(
              adamIds,
              parsedUrl.storefront
            );

            for (const tr of rawTracks) {
              const u = String(tr?.url || '');
              const id = u.match(/\/(\d+)(?:\?|$)/)?.[1] || '';
              const hydrated = id ? hydratedMap.get(id) : undefined;
              if (hydrated) {
                extractedTracks.push(hydrated);
              } else if (tr?.name) {
                extractedTracks.push(
                  buildAppleTrack({
                    id: id || `${extractedTracks.length + 1}`,
                    title: String(tr.name),
                    artist: String(tr.byArtist?.name || owner || 'Apple Music'),
                    album: title || 'Apple Music',
                    durationSec: parseIsoDurationToSec(tr.duration),
                    artworkUrl: tr.audio?.thumbnailUrl || coverImage,
                  })
                );
              }
            }
          }
        }
      } catch {}
    }
  }

  if (extractedTracks.length === 0) return null;

  const finalTitle =
    title || slugToTitle(parsedUrl.slug) || 'Apple Music Playlist';
  const finalCover = coverImage
    ? upgradeAppleArtwork(coverImage, 600)
    : extractedTracks[0]?.artworkUrl || DEFAULT_ARTWORK;

  return {
    source: 'apple',
    sourceId: parsedUrl.entityId,
    title: finalTitle,
    description:
      description || `Imported from Apple Music • ${extractedTracks.length} songs`,
    coverImage: finalCover,
    owner: owner || 'Apple Music',
    trackCount: extractedTracks.length,
    tracks: extractedTracks,
  };
}

/**
 * Pre-warms the top 3 tracks in HeadPhonix's local stream resolver for instant playback
 */
function prewarmExtractedTracks(tracks: AppleExtractedTrack[]): void {
  if (typeof window === 'undefined' || !Array.isArray(tracks)) return;
  const warmFn = (window as any).__spotizWarmTrack;
  if (typeof warmFn === 'function') {
    tracks.slice(0, 3).forEach((t) => {
      try {
        warmFn(t, false).catch?.(() => {});
      } catch {}
    });
  }
}

/**
 * Main client-side Apple Music Playlist / Album / Song extractor.
 * Strictly returns the exact tracks contained in the Apple Music playlist or album.
 */
export async function extractAppleMusicPlaylistClient(
  rawInput: string
): Promise<AppleExtractedPlaylist> {
  const parsed = parseAppleMusicInput(rawInput);
  if (!parsed) {
    throw new Error(
      'Invalid Apple Music link. Please paste a valid Apple Music playlist or album URL (e.g. music.apple.com/.../playlist/...).'
    );
  }

  // 1. Primary path for ALL Apple Music Playlists, Albums & Songs:
  // Fetch the official Apple Music SSR page via /api/image-proxy across storefronts and parse exact trackLockup items.
  const storefrontsToTry = Array.from(
    new Set([parsed.storefront, 'in', 'us', 'gb'])
  );

  for (const sf of storefrontsToTry) {
    const pathWithSlug = parsed.slug
      ? `/${sf}/${parsed.entityType}/${parsed.slug}/${parsed.entityId}`
      : `/${sf}/${parsed.entityType}/${parsed.entityId}`;
    const candidateUrl = `https://music.apple.com${pathWithSlug}`;

    const html = await fetchApplePageHtml(candidateUrl);
    if (html) {
      const extracted = await parseAppleMusicHtml(html, {
        ...parsed,
        storefront: sf,
        canonicalUrl: candidateUrl,
      });
      if (extracted && extracted.tracks.length > 0) {
        prewarmExtractedTracks(extracted.tracks);
        return extracted;
      }
    }
  }

  // 2. Official iTunes Lookup API fallback for numeric Album / Song Adam IDs
  if (parsed.entityType === 'album' || parsed.entityType === 'song') {
    const lookupIds = [parsed.entityId, parsed.trackAdamId].filter(
      (id): id is string => Boolean(id && /^\d+$/.test(id))
    );

    if (lookupIds.length > 0) {
      for (const country of storefrontsToTry) {
        const url = `https://itunes.apple.com/lookup?id=${lookupIds[0]}&entity=song&country=${country}&limit=200`;
        const data = await fetchItunesJson(url, 6000);
        if (data && Array.isArray(data.results) && data.results.length > 0) {
          const collection = data.results.find(
            (r: any) => r.wrapperType === 'collection'
          );
          const rawTracks = data.results.filter(
            (r: any) =>
              (r.wrapperType === 'track' || r.kind === 'song') && r.trackName
          );

          if (rawTracks.length > 0) {
            const tracks = rawTracks.map((item: any) =>
              buildAppleTrack({
                id: item.trackId,
                title: item.trackName,
                artist:
                  item.artistName || collection?.artistName || 'Apple Music',
                album:
                  item.collectionName ||
                  collection?.collectionName ||
                  item.trackName,
                durationSec: item.trackTimeMillis
                  ? Math.round(item.trackTimeMillis / 1000)
                  : 210,
                artworkUrl:
                  item.artworkUrl100 ||
                  collection?.artworkUrl100 ||
                  item.artworkUrl60,
              })
            );

            const title =
              collection?.collectionName ||
              rawTracks[0]?.collectionName ||
              rawTracks[0]?.trackName ||
              slugToTitle(parsed.slug) ||
              'Apple Music Album';
            const owner =
              collection?.artistName ||
              rawTracks[0]?.artistName ||
              'Apple Music';
            const coverImage = upgradeAppleArtwork(
              collection?.artworkUrl100 || rawTracks[0]?.artworkUrl100,
              600
            );

            prewarmExtractedTracks(tracks);
            return {
              source: 'apple',
              sourceId: parsed.entityId,
              title,
              description: `Imported from Apple Music • ${owner}`,
              coverImage,
              owner,
              trackCount: tracks.length,
              tracks,
            };
          }
        }
      }
    }
  }

  throw new Error(
    'Could not extract tracks from this Apple Music link. Please make sure the playlist or album link is valid and public.'
  );
}
