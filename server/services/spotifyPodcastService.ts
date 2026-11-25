import ytSearch from 'yt-search';

export interface PodcastShow {
  id: string;
  uri: string;
  title: string;
  publisher: string;
  description: string;
  htmlDescription?: string;
  artworkUrl: string;
  mediaType: 'AUDIO' | 'VIDEO' | 'MIXED';
  hasVideo: boolean;
  totalEpisodes?: number;
  rating?: {
    average: number;
    totalRatings: number;
  };
  explicit?: boolean;
  accentColor?: string;
  shareUrl?: string;
  latestEpisode?: PodcastEpisode | null;
}

export interface PodcastEpisode {
  id: string;
  spotifyId: string;
  uri: string;
  title: string;
  description: string;
  htmlDescription?: string;
  durationSec: number;
  releaseDate: string;
  hasVideo: boolean;
  artworkUrl: string;
  squareArtworkUrl?: string;
  showId?: string;
  showTitle?: string;
  showPublisher?: string;
  explicit?: boolean;
  audioPreviewUrl?: string | null;
}

export interface ResolvedEpisodeStream {
  episodeId: string;
  spotifyEpisodeId: string;
  manifestId: string | null;
  videoUrl: string | null;
  audioUrl: string | null;
  passthroughUrl: string | null;
  directCdnAudioUrl: string | null;
  requiresWidevine: boolean;
  hasVideo: boolean;
}

const PATHFINDER_HASHES = {
  searchDesktop: 'fcad5a3e0d5af727fb76966f06971c19cfa2275e6ff7671196753e008611873c',
  queryShowMetadataV2: 'b475447846f37cc426add800b995a7859c169c53c72b62de6338c0c40a5dacea',
  queryPodcastEpisodes: '3539d746cf882f3909660de40b4ef472b3f5893a0761d617c282541de5d412c5',
};

let cachedSpotifyToken: { token: string; expiresAt: number } | null = null;
let inflightTokenPromise: Promise<string | null> | null = null;

// Caches for fast response & avoiding redundant requests
const showMetadataCache = new Map<string, { data: PodcastShow & { episodes: PodcastEpisode[] }; expiresAt: number }>();
const searchCache = new Map<string, { data: { podcasts: PodcastShow[]; episodes: PodcastEpisode[] }; expiresAt: number }>();
const manifestCache = new Map<string, { data: any; expiresAt: number }>();
const streamResolveCache = new Map<string, { data: ResolvedEpisodeStream; expiresAt: number }>();
let discoveryCache: { data: any; expiresAt: number } | null = null;

export async function getSpotifyAccessToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedSpotifyToken && cachedSpotifyToken.expiresAt > Date.now()) {
    return cachedSpotifyToken.token;
  }
  if (!forceRefresh && inflightTokenPromise) {
    return inflightTokenPromise;
  }

  inflightTokenPromise = (async () => {
    const seedPaths = [
      'show/2vhxApfLLtI8yCd7hqPokR',
      'show/4rOoJ6Egrf8K2IrywzwOMk',
      'show/6ZcvVBPQ2ToLXEWVbaw59P',
      'show/79CkJF3UJTHFV8Dse3Oy0P',
      'track/11dFghVXANMlKmJXsNCbNl',
    ].sort(() => Math.random() - 0.5);

    const fetchSingleSeed = async (embedPath: string): Promise<string> => {
      const res = await fetch(`https://open.spotify.com/embed/${embedPath}`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const match = html.match(
        /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
      );
      if (!match) throw new Error('No __NEXT_DATA__');
      const json = JSON.parse(match[1]);
      const token: string | undefined =
        json?.props?.pageProps?.state?.settings?.session?.accessToken;
      if (!token) throw new Error('No accessToken');
      return token;
    };

    try {
      const token = await Promise.any(seedPaths.slice(0, 3).map((p) => fetchSingleSeed(p)));
      if (token) {
        cachedSpotifyToken = {
          token,
          expiresAt: Date.now() + 20 * 60 * 1000,
        };
        return token;
      }
    } catch {
      for (const path of seedPaths.slice(3)) {
        try {
          const token = await fetchSingleSeed(path);
          if (token) {
            cachedSpotifyToken = {
              token,
              expiresAt: Date.now() + 20 * 60 * 1000,
            };
            return token;
          }
        } catch {
          // continue
        }
      }
    }
    return cachedSpotifyToken?.token || null;
  })().finally(() => {
    inflightTokenPromise = null;
  });

  return inflightTokenPromise;
}

export async function querySpotifyPathfinder(
  operationName: string,
  sha256Hash: string,
  variables: Record<string, unknown>
): Promise<any | null> {
  try {
    let token = await getSpotifyAccessToken();
    if (!token) return null;

    const extensions = { persistedQuery: { version: 1, sha256Hash } };
    const url = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=${encodeURIComponent(
      operationName
    )}&variables=${encodeURIComponent(JSON.stringify(variables))}&extensions=${encodeURIComponent(
      JSON.stringify(extensions)
    )}`;

    const doFetch = async (authTok: string, timeoutMs = 6500) => {
      try {
        return await fetch(url, {
          headers: {
            Authorization: `Bearer ${authTok}`,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'app-platform': 'WebPlayer',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        return null;
      }
    };

    let res = await doFetch(token, 6500);

    if (!res || res.status === 401 || res.status === 429 || res.status >= 500) {
      if (res && (res.status === 401 || res.status === 429)) {
        cachedSpotifyToken = null;
        token = await getSpotifyAccessToken(true);
      }
      if (token) {
        res = await doFetch(token, 7000);
      }
    }
    return res && res.ok ? await res.json().catch(() => null) : null;
  } catch {
    return null;
  }
}

function pickBestImage(sources?: Array<{ url: string; width?: number; height?: number; maxWidth?: number; maxHeight?: number }>): string {
  if (!Array.isArray(sources) || sources.length === 0) return '';
  const sorted = [...sources].sort((a, b) => {
    const wA = a.width || a.maxWidth || 0;
    const wB = b.width || b.maxWidth || 0;
    return wB - wA;
  });
  return sorted[0]?.url || sources[0]?.url || '';
}

function extractShowId(uriOrId: string): string {
  if (!uriOrId) return '';
  const clean = uriOrId.replace(/^show_sp_/, '').replace(/^spotify:show:/, '').trim();
  return clean;
}

export function extractEpisodeId(uriOrId: string): string {
  if (!uriOrId) return '';
  const clean = uriOrId.replace(/^ep_sp_/, '').replace(/^spotify:episode:/, '').trim();
  return clean;
}

function extractSpotifyImageHash(url?: string): string {
  if (!url) return '';
  const clean = url.split('?')[0];
  const parts = clean.split('/');
  const last = parts[parts.length - 1] || '';
  return last.length >= 16 ? last.slice(-16) : last;
}

function normalizeEpisodeEntity(epData: any, fallbackShow?: { id?: string; title?: string; publisher?: string; artworkUrl?: string }): PodcastEpisode | null {
  if (!epData || (!epData.id && !epData.uri) || !epData.name) return null;
  const spotifyId = epData.id || extractEpisodeId(epData.uri || '');
  if (!spotifyId) return null;

  const sixteenByNineSources =
    epData?.visualIdentity?.sixteenByNineCoverImage?.image?.data?.sources ||
    epData?.videoPreviewThumbnail?.imagePreview?.data?.sources ||
    [];
  const epCoverSources = epData?.coverArt?.sources || [];
  const showCoverSources = epData?.podcastV2?.data?.coverArt?.sources || [];

  const wideArt = pickBestImage(sixteenByNineSources);
  const epCoverArt = pickBestImage(epCoverSources);
  const showCoverArt = pickBestImage(showCoverSources) || fallbackShow?.artworkUrl || '';

  const isEpCoverUnique =
    Boolean(epCoverArt) &&
    (!showCoverArt || extractSpotifyImageHash(epCoverArt) !== extractSpotifyImageHash(showCoverArt));

  const uniqueEpisodeThumbnail = wideArt || (isEpCoverUnique ? epCoverArt : '');
  const artworkUrl = uniqueEpisodeThumbnail || epCoverArt || showCoverArt;
  const squareArtworkUrl = uniqueEpisodeThumbnail || (isEpCoverUnique ? epCoverArt : '') || epCoverArt || showCoverArt;

  const mediaTypes: string[] = Array.isArray(epData.mediaTypes) ? epData.mediaTypes : [];
  const hasVideo = mediaTypes.includes('VIDEO') || Boolean(wideArt);

  const durationMs = epData?.duration?.totalMilliseconds || 0;
  const durationSec = Math.max(1, Math.round(durationMs / 1000));
  const releaseDate = epData?.releaseDate?.isoString || '';

  const showUri = epData?.podcastV2?.data?.uri || '';
  const showId = showUri ? extractShowId(showUri) : fallbackShow?.id || '';
  const showTitle = epData?.podcastV2?.data?.name || fallbackShow?.title || '';
  const showPublisher = epData?.podcastV2?.data?.publisher?.name || fallbackShow?.publisher || '';

  const audioPreviewUrl =
    epData?.previewPlayback?.audioPreview?.cdnUrl ||
    epData?.audio?.items?.[0]?.url ||
    null;

  return {
    id: `ep_sp_${spotifyId}`,
    spotifyId,
    uri: `spotify:episode:${spotifyId}`,
    title: epData.name || 'Untitled Episode',
    description: epData.description || '',
    htmlDescription: epData.htmlDescription || epData.description || '',
    durationSec,
    releaseDate,
    hasVideo,
    artworkUrl,
    squareArtworkUrl,
    showId,
    showTitle,
    showPublisher,
    explicit:
      epData?.contentRating?.label === 'EXPLICIT' ||
      (Array.isArray(epData?.contentRatingV2?.labels) && epData.contentRatingV2.labels.includes('EXPLICIT')),
    audioPreviewUrl,
  };
}

export async function searchPodcastsAndEpisodes(
  query: string,
  limit = 12,
  offset = 0
): Promise<{ podcasts: PodcastShow[]; episodes: PodcastEpisode[] }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return { podcasts: [], episodes: [] };

  const cacheKey = `${cleanQuery.toLowerCase()}:${limit}:${offset}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const json = await querySpotifyPathfinder(
    'searchDesktop',
    PATHFINDER_HASHES.searchDesktop,
    {
      searchTerm: cleanQuery,
      offset,
      limit,
      numberOfTopResults: 5,
      includeAudiobooks: false,
    }
  );

  const podcastItems: any[] = json?.data?.searchV2?.podcasts?.items || [];
  const episodeItems: any[] = json?.data?.searchV2?.episodes?.items || [];

  const podcasts: PodcastShow[] = [];
  for (const item of podcastItems) {
    const d = item?.data;
    if (!d || !d.uri) continue;
    const id = extractShowId(d.uri);
    if (!id) continue;
    const mediaType = d.mediaType === 'VIDEO' || d.mediaType === 'MIXED' ? d.mediaType : 'AUDIO';
    podcasts.push({
      id,
      uri: d.uri,
      title: d.name || 'Untitled Show',
      publisher: d.publisher?.name || 'Spotify Studios',
      description: d.description || '',
      artworkUrl: pickBestImage(d.coverArt?.sources),
      mediaType,
      hasVideo: mediaType === 'MIXED' || mediaType === 'VIDEO',
    });
  }

  const episodes: PodcastEpisode[] = [];
  for (const item of episodeItems) {
    const d = item?.data;
    if (!d) continue;
    const normalized = normalizeEpisodeEntity(d);
    if (normalized) {
      episodes.push(normalized);
    }
  }

  const result = { podcasts, episodes };
  searchCache.set(cacheKey, { data: result, expiresAt: Date.now() + 5 * 60 * 1000 });
  return result;
}

export async function getPodcastEpisodesPaginated(
  rawShowId: string,
  offset = 0,
  limit = 100,
  fallbackShow?: { id?: string; title?: string; publisher?: string; artworkUrl?: string }
): Promise<{ episodes: PodcastEpisode[]; totalCount: number }> {
  const showId = extractShowId(rawShowId);
  if (!showId) return { episodes: [], totalCount: 0 };

  const pageSize = 50;
  const numPages = Math.max(1, Math.ceil(limit / pageSize));
  const pageOffsets: number[] = [];
  for (let i = 0; i < numPages; i++) {
    pageOffsets.push(offset + i * pageSize);
  }

  const responses = await Promise.all(
    pageOffsets.map((pageOffset) =>
      querySpotifyPathfinder('queryPodcastEpisodes', PATHFINDER_HASHES.queryPodcastEpisodes, {
        uri: `spotify:show:${showId}`,
        offset: pageOffset,
        limit: pageSize,
        includeEpisodeContentRatingsV2: false,
      })
    )
  );

  let totalCount = 0;
  const episodes: PodcastEpisode[] = [];
  const seenIds = new Set<string>();

  for (const res of responses) {
    const epV2 = res?.data?.podcastUnionV2?.episodesV2;
    if (!epV2) continue;
    if (typeof epV2.totalCount === 'number' && epV2.totalCount > totalCount) {
      totalCount = epV2.totalCount;
    }
    const items: any[] = epV2.items || [];
    for (const item of items) {
      const epData = item?.entity?.data;
      const ep = normalizeEpisodeEntity(epData, fallbackShow);
      if (ep && !seenIds.has(ep.id)) {
        seenIds.add(ep.id);
        episodes.push(ep);
      }
    }
  }

  return { episodes: episodes.slice(0, limit), totalCount };
}

export async function getPodcastShowWithAllEpisodes(
  rawShowId: string
): Promise<(PodcastShow & { episodes: PodcastEpisode[] }) | null> {
  const showId = extractShowId(rawShowId);
  if (!showId) return null;

  const cached = showMetadataCache.get(showId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    // Step 1 & Step 2: Fetch Show Metadata and First Episode Page (offset = 0, limit = 50) in parallel
    let [metaJson, firstPageJson] = await Promise.all([
      querySpotifyPathfinder('queryShowMetadataV2', PATHFINDER_HASHES.queryShowMetadataV2, {
        uri: `spotify:show:${showId}`,
        includeContentCapabilityTrait: false,
        includeEpisodeContentRatingsV2: false,
      }),
      querySpotifyPathfinder('queryPodcastEpisodes', PATHFINDER_HASHES.queryPodcastEpisodes, {
        uri: `spotify:show:${showId}`,
        offset: 0,
        limit: 50,
        includeEpisodeContentRatingsV2: false,
      }),
    ]);

    // If firstPageJson timed out on first try, retry once so we get Pathfinder's sixteenByNineCoverImage episode thumbnails
    if (!firstPageJson?.data?.podcastUnionV2?.episodesV2?.items?.length) {
      firstPageJson = await querySpotifyPathfinder(
        'queryPodcastEpisodes',
        PATHFINDER_HASHES.queryPodcastEpisodes,
        {
          uri: `spotify:show:${showId}`,
          offset: 0,
          limit: 50,
          includeEpisodeContentRatingsV2: false,
        }
      );
    }

    let showUnion = metaJson?.data?.podcastUnionV2;
    const firstEpPodcastData =
      firstPageJson?.data?.podcastUnionV2?.episodesV2?.items?.[0]?.entity?.data?.podcastV2?.data;

    // If showUnion metadata failed, synthesize showUnion from firstEpPodcastData or v1/shows/:id while keeping Pathfinder episodes
    if ((!showUnion || !showUnion.name) && firstEpPodcastData?.name) {
      showUnion = {
        name: firstEpPodcastData.name,
        publisher: firstEpPodcastData.publisher || { name: 'Spotify Studios' },
        coverArt: firstEpPodcastData.coverArt,
        mediaType: firstEpPodcastData.mediaType || 'MIXED',
        description: '',
      };
    }

    // Fallback to Spotify Web API v1/shows/:id only if both Pathfinder metadata and episode podcastV2 failed
    if (!showUnion || !showUnion.name) {
      const token = await getSpotifyAccessToken();
      if (token) {
        try {
          const v1Res = await fetch(
            `https://api.spotify.com/v1/shows/${encodeURIComponent(showId)}?market=IN`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(6000),
            }
          );
          if (v1Res.ok) {
            const v1Data = await v1Res.json();
            if (v1Data && v1Data.name) {
              const artworkUrl = pickBestImage(v1Data.images);
              const publisher = v1Data.publisher || 'Spotify Studios';
              const title = v1Data.name;
              const mediaType: 'AUDIO' | 'VIDEO' | 'MIXED' =
                v1Data.media_type === 'video' || v1Data.media_type === 'mixed'
                  ? (v1Data.media_type.toUpperCase() as 'VIDEO' | 'MIXED')
                  : 'AUDIO';
              const fallbackEpisodes: PodcastEpisode[] = (v1Data.episodes?.items || [])
                .filter(Boolean)
                .map((ep: any) => ({
                  id: `ep_sp_${ep.id}`,
                  spotifyId: ep.id,
                  uri: ep.uri || `spotify:episode:${ep.id}`,
                  title: ep.name || 'Untitled Episode',
                  description: ep.description || '',
                  htmlDescription: ep.html_description || ep.description || '',
                  durationSec: Math.max(1, Math.round((ep.duration_ms || 60000) / 1000)),
                  releaseDate: ep.release_date || '',
                  hasVideo: mediaType !== 'AUDIO',
                  artworkUrl: pickBestImage(ep.images) || artworkUrl,
                  squareArtworkUrl: pickBestImage(ep.images) || artworkUrl,
                  showId,
                  showTitle: title,
                  showPublisher: publisher,
                  explicit: Boolean(ep.explicit),
                  audioPreviewUrl: ep.audio_preview_url || null,
                }));

              const fallbackResult: PodcastShow & { episodes: PodcastEpisode[] } = {
                id: showId,
                uri: `spotify:show:${showId}`,
                title,
                publisher,
                description: v1Data.description || '',
                htmlDescription: v1Data.html_description || v1Data.description || '',
                artworkUrl,
                mediaType,
                hasVideo: mediaType !== 'AUDIO',
                totalEpisodes: v1Data.total_episodes || fallbackEpisodes.length,
                explicit: Boolean(v1Data.explicit),
                latestEpisode: fallbackEpisodes[0] || null,
                episodes: fallbackEpisodes,
              };
              return fallbackResult;
            }
          }
        } catch {
          // ignore v1 fallback error
        }
      }
      return null;
    }

    const artworkUrl = pickBestImage(showUnion.coverArt?.sources);
    const publisher = showUnion.publisher?.name || 'Spotify Studios';
    const title = showUnion.name;
    const mediaType =
      showUnion.mediaType === 'VIDEO' || showUnion.mediaType === 'MIXED'
        ? showUnion.mediaType
        : 'AUDIO';

    // Extract accent color from Spotify's visualIdentity
    const colorObj =
      showUnion.visualIdentity?.squareCoverImage?.extractedColorSet?.higherContrast?.backgroundBase ||
      showUnion.visualIdentity?.squareCoverImage?.extractedColorSet?.highContrast?.backgroundBase;
    const accentColor = colorObj
      ? `rgb(${colorObj.red ?? 28}, ${colorObj.green ?? 45}, ${colorObj.blue ?? 68})`
      : undefined;

    // Step 3: Read Total Episode Count
    const firstEpV2 = firstPageJson?.data?.podcastUnionV2?.episodesV2;
    const totalCount: number = firstEpV2?.totalCount || 0;

    const fallbackShow = { id: showId, title, publisher, artworkUrl };
    const allEpisodes: PodcastEpisode[] = [];
    const seenIds = new Set<string>();

    for (const item of firstEpV2?.items || []) {
      const ep = normalizeEpisodeEntity(item?.entity?.data, fallbackShow);
      if (ep && !seenIds.has(ep.id)) {
        seenIds.add(ep.id);
        allEpisodes.push(ep);
      }
    }

    // Step 4: Fetch up to 2 additional pages (offsets 50, 100) using allSettled so extra pages never fail or block the show
    const remainingOffsets = [50, 100].filter((off) => off < totalCount);
    if (remainingOffsets.length > 0) {
      const settledPages = await Promise.allSettled(
        remainingOffsets.map((offset) =>
          querySpotifyPathfinder('queryPodcastEpisodes', PATHFINDER_HASHES.queryPodcastEpisodes, {
            uri: `spotify:show:${showId}`,
            offset,
            limit: 50,
            includeEpisodeContentRatingsV2: false,
          })
        )
      );

      for (const settled of settledPages) {
        if (settled.status !== 'fulfilled' || !settled.value) continue;
        const items = settled.value?.data?.podcastUnionV2?.episodesV2?.items || [];
        for (const item of items) {
          const ep = normalizeEpisodeEntity(item?.entity?.data, fallbackShow);
          if (ep && !seenIds.has(ep.id)) {
            seenIds.add(ep.id);
            allEpisodes.push(ep);
          }
        }
      }
    }

    const hasVideo =
      mediaType === 'MIXED' ||
      mediaType === 'VIDEO' ||
      allEpisodes.some((e) => e.hasVideo);

    const result: PodcastShow & { episodes: PodcastEpisode[] } = {
      id: showId,
      uri: `spotify:show:${showId}`,
      title,
      publisher,
      description: showUnion.description || '',
      htmlDescription: showUnion.htmlDescription || showUnion.description || '',
      artworkUrl,
      mediaType,
      hasVideo,
      totalEpisodes: totalCount || allEpisodes.length,
      rating: showUnion.rating?.averageRating?.average
        ? {
            average: Number(showUnion.rating.averageRating.average.toFixed(1)),
            totalRatings: showUnion.rating.averageRating.totalRatings || 0,
          }
        : undefined,
      explicit:
        Array.isArray(showUnion.contentRatingV2?.labels) &&
        showUnion.contentRatingV2.labels.includes('EXPLICIT'),
      accentColor,
      shareUrl: showUnion.sharingInfo?.shareUrl,
      latestEpisode: allEpisodes[0] || null,
      episodes: allEpisodes,
    };

    showMetadataCache.set(showId, {
      data: result,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    return result;
  } catch {
    return null;
  }
}

export async function resolveFullSpotifyEpisodeStreams(
  rawEpisodeId: string
): Promise<ResolvedEpisodeStream | null> {
  const spotifyEpisodeId = extractEpisodeId(rawEpisodeId);
  if (!spotifyEpisodeId) return null;

  const cached = streamResolveCache.get(spotifyEpisodeId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const buildResolvedFromSf = (sf: any, fallbackPreviewUrl?: string | null): ResolvedEpisodeStream | null => {
    if (!sf && !fallbackPreviewUrl) return null;
    const manifestId: string | null = sf?.video?.[0]?.manifestId || null;
    const videoRequiresDrm = Boolean(sf?.video?.[0]?.requiresDRM);

    const passthroughUrl =
      sf?.passthrough === 'ALLOWED' && sf?.passthroughUrl ? String(sf.passthroughUrl) : null;

    const directCdnAudioUrl: string | null = sf?.url?.[0] || fallbackPreviewUrl || null;

    const hasUnencryptedVideoManifest = Boolean(manifestId && !videoRequiresDrm);
    const videoUrl = hasUnencryptedVideoManifest
      ? `/api/spotify/hls/${manifestId}/master.m3u8`
      : null;
    const audioUrl = passthroughUrl
      ? passthroughUrl
      : hasUnencryptedVideoManifest
      ? `/api/spotify/hls/${manifestId}/audio.m3u8`
      : directCdnAudioUrl;

    if (!audioUrl && !videoUrl) return null;

    const requiresWidevine = Boolean(
      !passthroughUrl &&
        !hasUnencryptedVideoManifest &&
        sf?.url?.[0] &&
        directCdnAudioUrl === sf?.url?.[0]
    );

    return {
      episodeId: `ep_sp_${spotifyEpisodeId}`,
      spotifyEpisodeId,
      manifestId,
      videoUrl,
      audioUrl,
      passthroughUrl,
      directCdnAudioUrl,
      requiresWidevine,
      hasVideo: Boolean(videoUrl),
    };
  };

  try {
    let token = await getSpotifyAccessToken();
    const sfUrl = `https://spclient.wg.spotify.com/soundfinder/v1/unauth/episode/${encodeURIComponent(
      spotifyEpisodeId
    )}/com.widevine.alpha?market=IN`;

    const fetchSoundfinder = async (authTok: string, timeoutMs = 5500) => {
      try {
        return await fetch(sfUrl, {
          headers: {
            Authorization: `Bearer ${authTok}`,
            Accept: 'application/json',
            'App-Platform': 'WebPlayer',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        return null;
      }
    };

    let sfData: any = null;
    if (token) {
      let res = await fetchSoundfinder(token, 5500);
      if (!res || res.status === 401 || res.status === 429 || res.status >= 500) {
        if (res && (res.status === 401 || res.status === 429)) {
          token = await getSpotifyAccessToken(true);
        }
        if (token) {
          res = await fetchSoundfinder(token, 6000);
        }
      }
      if (res && res.ok) {
        sfData = await res.json().catch(() => null);
      }
    }

    let candidateResolved: ResolvedEpisodeStream | null = null;
    let episodeTitleHint = '';
    let episodeSubtitleHint = '';

    if (sfData) {
      const resolved = buildResolvedFromSf(sfData);
      if (resolved && !resolved.requiresWidevine) {
        streamResolveCache.set(spotifyEpisodeId, {
          data: resolved,
          expiresAt: Date.now() + 15 * 60 * 1000,
        });
        return resolved;
      }
      candidateResolved = resolved;
    }

    // Fallback: Extract defaultAudioFileObject, title, & audioPreview directly from Spotify Episode Embed page
    try {
      const embedRes = await fetch(
        `https://open.spotify.com/embed/episode/${encodeURIComponent(spotifyEpisodeId)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (embedRes.ok) {
        const html = await embedRes.text();
        const match = html.match(
          /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
        );
        if (match && match[1]) {
          const json = JSON.parse(match[1]);
          const sessionToken = json?.props?.pageProps?.state?.settings?.session?.accessToken;
          if (sessionToken) {
            cachedSpotifyToken = {
              token: sessionToken,
              expiresAt: Date.now() + 20 * 60 * 1000,
            };
          }
          const entity = json?.props?.pageProps?.state?.data?.entity;
          episodeTitleHint = entity?.title || entity?.name || '';
          episodeSubtitleHint = entity?.subtitle || '';
          const defaultAudio = json?.props?.pageProps?.state?.data?.defaultAudioFileObject;
          const previewUrl = entity?.audioPreview?.url || null;
          const resolved = buildResolvedFromSf(defaultAudio, previewUrl);
          if (resolved && !resolved.requiresWidevine) {
            streamResolveCache.set(spotifyEpisodeId, {
              data: resolved,
              expiresAt: Date.now() + 15 * 60 * 1000,
            });
            return resolved;
          }
          if (!candidateResolved && resolved) {
            candidateResolved = resolved;
          }
        }
      }
    } catch {
      // ignore embed fallback error
    }

    // If the episode only has a Widevine-encrypted CDN file (no HLS manifest and no RSS passthrough),
    // resolve an unencrypted stream via ytSearch using the episode's title & show name
    if (episodeTitleHint) {
      try {
        const searchQuery = `${episodeTitleHint} ${episodeSubtitleHint}`.trim();
        const ytRes = await ytSearch(searchQuery);
        const topVideo = ytRes?.videos?.[0];
        if (topVideo?.videoId) {
          const ytStreamUrl = `/api/stream/yt?id=${encodeURIComponent(
            topVideo.videoId
          )}&title=${encodeURIComponent(episodeTitleHint)}&artist=${encodeURIComponent(
            episodeSubtitleHint || 'Podcast'
          )}`;
          const ytResolved: ResolvedEpisodeStream = {
            episodeId: `ep_sp_${spotifyEpisodeId}`,
            spotifyEpisodeId,
            manifestId: null,
            videoUrl: null,
            audioUrl: ytStreamUrl,
            passthroughUrl: ytStreamUrl,
            directCdnAudioUrl: candidateResolved?.directCdnAudioUrl || null,
            requiresWidevine: false,
            hasVideo: false,
          };
          streamResolveCache.set(spotifyEpisodeId, {
            data: ytResolved,
            expiresAt: Date.now() + 15 * 60 * 1000,
          });
          return ytResolved;
        }
      } catch {
        // ignore ytSearch error
      }
    }

    if (candidateResolved) {
      streamResolveCache.set(spotifyEpisodeId, {
        data: candidateResolved,
        expiresAt: Date.now() + 15 * 60 * 1000,
      });
      return candidateResolved;
    }

    return null;
  } catch {
    return null;
  }
}

export async function fetchSpotifyVideoManifest(manifestId: string): Promise<any | null> {
  const cached = manifestCache.get(manifestId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = `https://spclient.wg.spotify.com/manifests/v9/unauth/json/sources/${encodeURIComponent(
    manifestId
  )}/options/supports_drm`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6500),
      });

      if (!res.ok) continue;
      const data = await res.json();
      manifestCache.set(manifestId, {
        data,
        expiresAt: Date.now() + 20 * 60 * 1000,
      });
      return data;
    } catch {
      // retry once on timeout
    }
  }
  return null;
}

export async function generateMasterM3u8(manifestId: string): Promise<string | null> {
  const manifest = await fetchSpotifyVideoManifest(manifestId);
  if (!manifest) return null;

  const content = manifest.contents?.[0];
  if (!content || !Array.isArray(content.profiles)) return null;

  const profiles: any[] = content.profiles;

  // Find audio profile (prefer ID 13 or mp4a.40.2 mp4)
  const audioProfile =
    profiles.find((p) => p.id === 13 && p.file_type === 'mp4') ||
    profiles.find((p) => p.file_type === 'mp4' && String(p.audio_codec || '').startsWith('mp4a'));
  const audioProfileId = audioProfile ? audioProfile.id : 13;
  const audioCodec = audioProfile?.audio_codec || 'mp4a.40.2';

  // Filter strictly for MP4 / AVC1 video profiles (exclude VP9/WebM)
  const videoProfiles = profiles
    .filter(
      (p) =>
        p.file_type === 'mp4' &&
        typeof p.video_codec === 'string' &&
        p.video_codec.startsWith('avc1')
    )
    .sort((a, b) => (b.video_height || 0) - (a.video_height || 0));

  const lines: string[] = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    '#EXT-X-INDEPENDENT-SEGMENTS',
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Original Audio",DEFAULT=YES,AUTOSELECT=YES,LANGUAGE="en",URI="/api/spotify/hls/${manifestId}/profile/${audioProfileId}.m3u8"`,
  ];

  for (const vp of videoProfiles) {
    const bw = vp.max_bitrate || (vp.video_bitrate || 500000) + 128000;
    const avgBw = (vp.video_bitrate || 400000) + (audioProfile?.audio_bitrate || 96000);
    const width = vp.video_width || 1280;
    const height = vp.video_height || 720;
    const codecs = `${vp.video_codec},${audioCodec}`;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${bw},AVERAGE-BANDWIDTH=${avgBw},RESOLUTION=${width}x${height},CODECS="${codecs}",AUDIO="audio"`
    );
    lines.push(`/api/spotify/hls/${manifestId}/profile/${vp.id}.m3u8`);
  }

  return lines.join('\n') + '\n';
}

export async function generateProfileM3u8(
  manifestId: string,
  profileId: string | number
): Promise<string | null> {
  const manifest = await fetchSpotifyVideoManifest(manifestId);
  if (!manifest) return null;

  const content = manifest.contents?.[0];
  if (!content) return null;

  const baseUrl: string =
    manifest.base_urls?.[0] || 'https://video-fa.scdn.co/segments/';
  const initTemplate: string = manifest.initialization_template || '';
  const segTemplate: string = manifest.segment_template || '';

  if (!initTemplate || !segTemplate) return null;

  const profiles: any[] = content.profiles || [];
  const profile = profiles.find((p) => String(p.id) === String(profileId));
  const fileType = profile?.file_type || 'mp4';

  const segLen: number = Number(content.segment_length) || 4;
  const endTimeMillis: number = Number(content.end_time_millis) || 0;
  const durationSec = endTimeMillis / 1000;
  if (durationSec <= 0) return null;

  const buildUrl = (template: string, timestamp?: number) => {
    let path = template
      .replace(/\{\{profile_id\}\}/g, String(profileId))
      .replace(/\{\{file_type\}\}/g, fileType);
    if (timestamp !== undefined) {
      path = path.replace(/\{\{segment_timestamp\}\}/g, String(timestamp));
    }
    return baseUrl.endsWith('/') && path.startsWith('/')
      ? baseUrl + path.slice(1)
      : !baseUrl.endsWith('/') && !path.startsWith('/')
      ? `${baseUrl}/${path}`
      : baseUrl + path;
  };

  const initUrl = buildUrl(initTemplate);
  const lines: string[] = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    `#EXT-X-TARGETDURATION:${Math.ceil(segLen)}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    `#EXT-X-MAP:URI="${initUrl}"`,
  ];

  // Note: Spotify's segment_timestamp uses segment index (0, 1, 2, ...) or seconds?
  // Let's check whether Spotify video-fa.scdn.co expects t in seconds (0, 4, 8...) or index (0, 1, 2...) or let's verify!
  for (let t = 0; t < durationSec; t += segLen) {
    const segDur = Math.min(segLen, durationSec - t);
    if (segDur <= 0.001) break;
    lines.push(`#EXTINF:${segDur.toFixed(3)},`);
    lines.push(buildUrl(segTemplate, t));
  }

  lines.push('#EXT-X-ENDLIST');
  return lines.join('\n') + '\n';
}

export async function generateAudioM3u8(manifestId: string): Promise<string | null> {
  const manifest = await fetchSpotifyVideoManifest(manifestId);
  if (!manifest) return null;
  const profiles: any[] = manifest.contents?.[0]?.profiles || [];
  const audioProfile =
    profiles.find((p) => p.id === 13 && p.file_type === 'mp4') ||
    profiles.find((p) => p.file_type === 'mp4' && String(p.audio_codec || '').startsWith('mp4a')) ||
    profiles.find((p) => p.file_type === 'mp4' && !p.video_codec);
  const audioProfileId = audioProfile ? audioProfile.id : 11;
  return generateProfileM3u8(manifestId, audioProfileId);
}

// Curated seed show IDs (inspired by jaimebarran/spotify-latest-episodes + regional & global top shows)
const CURATED_PODCAST_IDS = [
  '3ptiw7nOKh5vsMoar79YGc', // The Ranveer Show हिंदी
  '736rhmW7vilNgkFFo8aDz4', // Figuring Out with Raj Shamani
  '6ZcvVBPQ2ToLXEWVbaw59P', // The Ranveer Show (BeerBiceps)
  '70vrbHeSvrcXyOeISTyBSy', // Dostcast
  '2vhxApfLLtI8yCd7hqPokR', // The Horror Show by Khooni Monday - Scary Stories in Hindi
  '4rOoJ6Egrf8K2IrywzwOMk', // The Joe Rogan Experience
  '79CkJF3UJTHFV8Dse3Oy0P', // Huberman Lab
  '4wgaUiSz7Gh2FJrBYfn0GM', // The Desi Crime Podcast
];

export async function getPodcastDiscoveryFeed(customShowIds?: string[]): Promise<{
  featuredShows: PodcastShow[];
  latestEpisodes: PodcastEpisode[];
  videoEpisodes: PodcastEpisode[];
  popularAudioShows: PodcastShow[];
  videoShows: PodcastShow[];
}> {
  const showIdsToFetch = Array.isArray(customShowIds) && customShowIds.length > 0
    ? Array.from(new Set([...customShowIds, ...CURATED_PODCAST_IDS])).slice(0, 10)
    : CURATED_PODCAST_IDS;

  if (!customShowIds && discoveryCache && discoveryCache.expiresAt > Date.now()) {
    return discoveryCache.data;
  }

  // Fetch show metadata + top episodes for each curated show, plus a general search for trending Indian & global shows
  const [showsResults, searchTrending] = await Promise.all([
    Promise.all(
      showIdsToFetch.map(async (id) => {
        try {
          const [metaJson, epJson] = await Promise.all([
            querySpotifyPathfinder('queryShowMetadataV2', PATHFINDER_HASHES.queryShowMetadataV2, {
              uri: `spotify:show:${id}`,
              includeContentCapabilityTrait: false,
              includeEpisodeContentRatingsV2: false,
            }),
            querySpotifyPathfinder('queryPodcastEpisodes', PATHFINDER_HASHES.queryPodcastEpisodes, {
              uri: `spotify:show:${id}`,
              offset: 0,
              limit: 6,
              includeEpisodeContentRatingsV2: false,
            }),
          ]);
          const u = metaJson?.data?.podcastUnionV2;
          if (!u || !u.name) return null;

          const artworkUrl = pickBestImage(u.coverArt?.sources);
          const publisher = u.publisher?.name || 'Spotify Studios';
          const title = u.name;
          const epV2 = epJson?.data?.podcastUnionV2?.episodesV2;
          const totalEpisodes = epV2?.totalCount || 0;
          const fallbackShow = { id, title, publisher, artworkUrl };

          const episodes: PodcastEpisode[] = [];
          for (const item of epV2?.items || []) {
            const ep = normalizeEpisodeEntity(item?.entity?.data, fallbackShow);
            if (ep) episodes.push(ep);
          }

          const mediaType =
            u.mediaType === 'VIDEO' || u.mediaType === 'MIXED' ? u.mediaType : 'AUDIO';
          const hasVideo = mediaType !== 'AUDIO' || episodes.some((e) => e.hasVideo);

          const colorObj =
            u.visualIdentity?.squareCoverImage?.extractedColorSet?.higherContrast?.backgroundBase;
          const accentColor = colorObj
            ? `rgb(${colorObj.red ?? 28}, ${colorObj.green ?? 45}, ${colorObj.blue ?? 68})`
            : undefined;

          const show: PodcastShow = {
            id,
            uri: `spotify:show:${id}`,
            title,
            publisher,
            description: u.description || '',
            artworkUrl,
            mediaType,
            hasVideo,
            totalEpisodes,
            rating: u.rating?.averageRating?.average
              ? {
                  average: Number(u.rating.averageRating.average.toFixed(1)),
                  totalRatings: u.rating.averageRating.totalRatings || 0,
                }
              : undefined,
            accentColor,
            latestEpisode: episodes[0] || null,
          };

          return { show, episodes };
        } catch {
          return null;
        }
      })
    ),
    searchPodcastsAndEpisodes('top podcast video india stories', 12, 0).catch(() => ({
      podcasts: [],
      episodes: [],
    })),
  ]);

  const validShows: PodcastShow[] = [];
  const allRecentEpisodes: PodcastEpisode[] = [];
  const seenShowIds = new Set<string>();
  const seenEpIds = new Set<string>();

  for (const item of showsResults) {
    if (!item) continue;
    if (!seenShowIds.has(item.show.id)) {
      seenShowIds.add(item.show.id);
      validShows.push(item.show);
    }
    for (const ep of item.episodes.slice(0, 3)) {
      if (!seenEpIds.has(ep.id)) {
        seenEpIds.add(ep.id);
        allRecentEpisodes.push(ep);
      }
    }
  }

  for (const p of searchTrending.podcasts) {
    if (!seenShowIds.has(p.id)) {
      seenShowIds.add(p.id);
      validShows.push(p);
    }
  }
  for (const ep of searchTrending.episodes) {
    if (!seenEpIds.has(ep.id)) {
      seenEpIds.add(ep.id);
      allRecentEpisodes.push(ep);
    }
  }

  // Sort latest episodes chronologically (spotify-latest-episodes repository logic)
  allRecentEpisodes.sort((a, b) => {
    const tA = a.releaseDate ? new Date(a.releaseDate).getTime() : 0;
    const tB = b.releaseDate ? new Date(b.releaseDate).getTime() : 0;
    return tB - tA;
  });

  const videoEpisodes = allRecentEpisodes.filter((e) => e.hasVideo);
  const videoShows = validShows.filter((s) => s.hasVideo);
  const popularAudioShows = validShows;

  const data = {
    featuredShows: validShows.slice(0, 12),
    latestEpisodes: allRecentEpisodes.slice(0, 20),
    videoEpisodes: videoEpisodes.slice(0, 12),
    popularAudioShows: popularAudioShows.slice(0, 12),
    videoShows: videoShows.slice(0, 10),
  };

  if (!customShowIds) {
    discoveryCache = {
      data,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
  }

  return data;
}
