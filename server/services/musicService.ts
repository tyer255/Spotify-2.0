import { transliterateIndicToLatin } from "../../src/utils/searchRanker.ts";
import {
  AudioStreamResolver,
  cleanDisplayArtistName,
  fetchJioSaavnApi,
  selectBestEchoMatch,
  selectRelaxedEchoMatch
} from "./AudioStreamResolver.ts";
import { auraMusicService, normalizeSaavnRawSong } from "./auraMusicService.ts";
import { SpotifySearchService } from "./spotifySearchService.ts";

const searchResultCache = new Map<string, { timestamp: number; results: any }>();
const SEARCH_CACHE_TTL = 10 * 60 * 1000;
const inflightSearches = new Map<string, Promise<any>>();

function isSpotifyEntityId(id?: string): boolean {
  if (!id || typeof id !== "string") return false;
  return id.startsWith("spotify-") || /^[0-9A-Za-z]{22}$/.test(id.trim());
}

async function enrichTracksWithCachedOrBackgroundStreams(
  tracks: any[],
  immediateWaitCount = 0
): Promise<void> {
  if (!Array.isArray(tracks) || tracks.length === 0) return;

  for (const track of tracks) {
    if (!track) continue;
    auraMusicService.rememberTrackMetadata(track);
    const cached =
      AudioStreamResolver.getCachedById(track.id) ||
      AudioStreamResolver.getCachedByTitleArtist(track.title, track.artist);
    if (cached && cached.url) {
      let chosenUrl = cached.url;
      let chosenFallbacks = cached.fallbackUrls || [cached.url];
      let chosenMime = cached.mimeType || track.mimeType || "audio/mp4";
      let chosenKbps = cached.kbps || track.kbps || 320;
      if (chosenUrl.startsWith("/api/lossless/")) {
        const lId = chosenUrl.replace(/^\/api\/lossless\//, "").replace(/\.(?:mp3|flac).*$/i, "").trim();
        const sess = lId ? AudioStreamResolver.getLosslessStreamSession(lId) : null;
        const isWarm = Boolean(sess && (sess.status === "complete" || sess.downloadedBytes >= 8192));
        if (!isWarm) {
          const ytFb = chosenFallbacks.find((u: string) => typeof u === "string" && u.startsWith("youtube:"));
          if (ytFb) {
            chosenUrl = ytFb;
            chosenFallbacks = Array.from(new Set([ytFb, ...chosenFallbacks]));
            chosenMime = "video/mp4";
            chosenKbps = 160;
          }
        }
      }
      track.streamUrl = chosenUrl;
      track.directSourceUrl = chosenUrl;
      track.fallbackUrls = chosenFallbacks;
      track.mimeType = chosenMime;
      track.kbps = chosenKbps;
      track._verifiedOfficialStream = true;
    }
  }

  const topSlice = tracks.slice(0, Math.max(0, immediateWaitCount));
  if (topSlice.length > 0) {
    await Promise.all(
      topSlice.map(async (track) => {
        if (!track) return;
        try {
          const resolved = await AudioStreamResolver.resolveFullTrack(
            track.id,
            track.title,
            track.artist,
            track.duration
          );
          if (resolved && resolved.url) {
            track.streamUrl = resolved.url;
            track.directSourceUrl = resolved.url;
            track.fallbackUrls = resolved.fallbackUrls;
            track.mimeType = resolved.mimeType || track.mimeType || "audio/mp4";
            track.kbps = resolved.kbps || track.kbps || 320;
            track._verifiedOfficialStream = true;
          }
        } catch {}
      })
    );
  }
}

class MusicService {
  static async getHomeFeed() {
    const feed = await auraMusicService.getHomeFeed();
    if (feed && feed.quickPicks && feed.quickPicks.length > 0) {
      enrichTracksWithCachedOrBackgroundStreams(feed.quickPicks || [], 0).catch(() => {});
      enrichTracksWithCachedOrBackgroundStreams(feed.trending || [], 0).catch(() => {});
      enrichTracksWithCachedOrBackgroundStreams(feed.popularSongs || [], 0).catch(() => {});
    }
    return feed;
  }

  static async search(query: string, _userId?: string) {
    const trimmed = (query || "").trim();
    if (!trimmed) {
      return { topResult: null, songs: [], artists: [], albums: [], playlists: [], isExactSpotifyOrder: true };
    }
    const cacheKey = `sp-only::${trimmed.toLowerCase()}`;
      const cached = searchResultCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
      if (cached.results.songs.length > 0 || cached.results.artists.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(cached.results.songs, 0);
        if (cached.results.topResult?.type === "track" && cached.results.topResult?.data) {
          await enrichTracksWithCachedOrBackgroundStreams([cached.results.topResult.data], 0);
        }
        return cached.results;
      }
    }
    const existingInflight = inflightSearches.get(cacheKey);
    if (existingInflight) {
      return existingInflight;
    }

    const searchPromise = (async () => {
      const hasIndic = /[\u0900-\u097F]/.test(trimmed);
      const latinQuery = hasIndic ? transliterateIndicToLatin(trimmed) : trimmed;

      // Primary search engine: Spotify Search Engine (SpotifySearchService.search)
      // In parallel at t=0, fetch 320kbps direct Saavn CDN pool AND YouTube Music InnerTube official pool
      // so both mainstream AND rare/unique songs get pre-resolved with 0ms extra wait!
      const [spotifyData, saavnSongsRes, ytmAddonPool] = await Promise.all([
        SpotifySearchService.search(latinQuery, 25).catch(() => ({
          topResult: null,
          songs: [],
          artists: [],
          albums: [],
          playlists: [],
          isExactSpotifyOrder: true
        })),
        fetchJioSaavnApi("search.getResults", { q: latinQuery, p: 1, n: 20 }, 1600).catch(
          () => null
        ),
        AudioStreamResolver.searchEchoInnerTubePool(latinQuery, 1400).catch(() => [])
      ]);

      const rawSaavnSongs: any[] = Array.isArray(saavnSongsRes?.results)
        ? saavnSongsRes.results
        : [];
      const saavnAddonPool = rawSaavnSongs.map(normalizeSaavnRawSong).filter(Boolean);

      let sourceSongs: any[] = Array.isArray(spotifyData.songs) ? spotifyData.songs : [];
      let fallbackAuraData: any = null;

      // Multi-Provider Cloud Run Fallback: if Spotify embed token scraping is blocked/empty on Cloud Run,
      // fall back to Aura (YouTube Music InnerTube + JioSaavn 320kbps + Monochrome Lossless) so songs ALWAYS load!
      if (sourceSongs.length === 0) {
        fallbackAuraData = await auraMusicService.search(latinQuery, 25).catch(() => null);
        if (fallbackAuraData && Array.isArray(fallbackAuraData.songs) && fallbackAuraData.songs.length > 0) {
          sourceSongs = fallbackAuraData.songs;
        } else if (saavnAddonPool.length > 0) {
          sourceSongs = saavnAddonPool;
        }
      }

      const mergedSongs: any[] = [];
      const seenTrackIds = new Set<string>();

      for (const spSong of sourceSongs) {
        if (!spSong || !spSong.id || seenTrackIds.has(spSong.id)) continue;
        seenTrackIds.add(spSong.id);

        const trackCopy = {
          ...spSong,
          isSpotifyResult: true
        };
        auraMusicService.rememberTrackMetadata(trackCopy);

        // 1. Check in-memory pre-seeded / previously verified cache (e.g. "Kabhi Kabhi" by AUR)
        const cachedStream =
          AudioStreamResolver.getCachedById(trackCopy.id) ||
          AudioStreamResolver.getCachedByTitleArtist(trackCopy.title, trackCopy.artist);

        if (cachedStream && cachedStream.url) {
          trackCopy.streamUrl = cachedStream.url;
          trackCopy.directSourceUrl = cachedStream.url;
          trackCopy.fallbackUrls = cachedStream.fallbackUrls || [cachedStream.url];
          trackCopy.mimeType = cachedStream.mimeType || "audio/mp4";
          trackCopy.kbps = cachedStream.kbps || 320;
          trackCopy._verifiedOfficialStream = true;
        } else if (!trackCopy._verifiedOfficialStream || !trackCopy.directSourceUrl) {
          // 2. Attach instant 320kbps direct AAC stream ONLY if a strict official/variant match exists in the parallel Saavn pool
          const matchedStream = selectBestEchoMatch(
            saavnAddonPool,
            trackCopy.title,
            trackCopy.artist,
            trackCopy.duration
          );
          if (matchedStream && matchedStream.directSourceUrl) {
            trackCopy.streamUrl = matchedStream.directSourceUrl;
            trackCopy.directSourceUrl = matchedStream.directSourceUrl;
            trackCopy.fallbackUrls = matchedStream.fallbackUrls || [matchedStream.directSourceUrl];
            trackCopy.mimeType = matchedStream.mimeType || "audio/mp4";
            trackCopy.kbps = matchedStream.kbps || 320;
            trackCopy._verifiedOfficialStream = true;
            AudioStreamResolver.primeCache(
              trackCopy.id,
              trackCopy.title,
              trackCopy.artist,
              matchedStream.id,
              trackCopy.fallbackUrls,
              trackCopy.duration,
              trackCopy.mimeType,
              true
            );
          } else if (ytmAddonPool.length > 0) {
            // 3. Instant 0ms match from parallel YouTube Music InnerTube pool for non-Saavn / rare / unique tracks!
            const matchedYt =
              selectBestEchoMatch(
                ytmAddonPool,
                trackCopy.title,
                trackCopy.artist,
                trackCopy.duration
              ) ||
              selectRelaxedEchoMatch(
                ytmAddonPool,
                trackCopy.title,
                trackCopy.artist,
                trackCopy.duration
              );
            if (matchedYt && matchedYt.videoId) {
              const ytUrl = `youtube:${matchedYt.videoId}`;
              trackCopy.streamUrl = ytUrl;
              trackCopy.directSourceUrl = ytUrl;
              trackCopy.fallbackUrls = [ytUrl];
              trackCopy.mimeType = "video/mp4";
              trackCopy.kbps = 320;
              trackCopy._verifiedOfficialStream = true;
              trackCopy._resolvedFromYtmPool = true;
              AudioStreamResolver.primeCache(
                trackCopy.id,
                trackCopy.title,
                trackCopy.artist,
                matchedYt.videoId,
                [ytUrl],
                trackCopy.duration,
                "video/mp4",
                false
              );
            }
          }
        }

        mergedSongs.push(trackCopy);
      }

      // Fast-path Search Resolution:
      // 1. Only block synchronously if the #1 top result (mergedSongs[0]) is still missing a stream after parallel Saavn + YTM pool matching (capped at 380ms).
      // 2. Background-resolve & upgrade top 5 songs (mergedSongs[0..4]) without delaying the /api/search response!
      if (mergedSongs.length > 0) {
        const topSong = mergedSongs[0];
        if (topSong && !topSong._verifiedOfficialStream) {
          await Promise.race([
            (async () => {
              try {
                const resolved = await AudioStreamResolver.resolveFullTrack(
                  topSong.id,
                  topSong.title,
                  topSong.artist,
                  topSong.duration,
                  { skipLosslessPrewarm: true }
                );
                if (resolved && resolved.url) {
                  topSong.streamUrl = resolved.url;
                  topSong.directSourceUrl = resolved.url;
                  topSong.fallbackUrls = resolved.fallbackUrls;
                  topSong.mimeType = resolved.mimeType || "audio/mp4";
                  topSong.kbps = resolved.kbps || 320;
                  topSong._verifiedOfficialStream = true;
                }
              } catch {}
            })(),
            new Promise<void>((r) => setTimeout(r, 380))
          ]);
        }

        // Background-resolve only the top 2 tracks if still missing a verified stream (never flood outbound sockets)
        const backgroundTop = mergedSongs
          .slice(0, 2)
          .filter((s: any) => s && !s._verifiedOfficialStream);
        if (backgroundTop.length > 0) {
          Promise.all(
            backgroundTop.map(async (song: any) => {
              try {
                const resolved = await AudioStreamResolver.resolveFullTrack(
                  song.id,
                  song.title,
                  song.artist,
                  song.duration,
                  { skipLosslessPrewarm: true }
                );
                if (resolved && resolved.url) {
                  song.streamUrl = resolved.url;
                  song.directSourceUrl = resolved.url;
                  song.fallbackUrls = resolved.fallbackUrls;
                  song.mimeType = resolved.mimeType || "audio/mp4";
                  song.kbps = resolved.kbps || 320;
                  song._verifiedOfficialStream = true;
                }
              } catch {}
            })
          ).catch(() => {});
        }
      }

      const mergedArtists =
        (spotifyData.artists && spotifyData.artists.length > 0)
          ? [...spotifyData.artists]
          : [...(fallbackAuraData?.artists || [])];
      const mergedAlbums =
        (spotifyData.albums && spotifyData.albums.length > 0)
          ? [...spotifyData.albums]
          : [...(fallbackAuraData?.albums || [])];
      const mergedPlaylists =
        (spotifyData.playlists && spotifyData.playlists.length > 0)
          ? [...spotifyData.playlists]
          : [...(fallbackAuraData?.playlists || [])];

      let topRes = spotifyData.topResult || fallbackAuraData?.topResult || null;
      if (topRes && topRes.type === "track" && topRes.data) {
        const matchInSongs = mergedSongs.find((s: any) => s.id === topRes.data.id) || mergedSongs[0];
        if (matchInSongs) {
          topRes = { type: "track", data: matchInSongs };
        }
      } else if (!topRes) {
        topRes =
          mergedSongs.length > 0
            ? { type: "track", data: mergedSongs[0] }
            : mergedArtists.length > 0
              ? { type: "artist", data: mergedArtists[0] }
              : null;
      }

      const results: any = {
        topResult: topRes,
        songs: mergedSongs,
        artists: mergedArtists,
        albums: mergedAlbums,
        playlists: mergedPlaylists,
        isExactSpotifyOrder: true
      };

      if (results.songs && results.songs.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(results.songs, 0);
        if (results.topResult && results.topResult.type === "track" && results.topResult.data) {
          const matchInSongs = results.songs.find((s: any) => s.id === results.topResult.data.id);
          if (matchInSongs && matchInSongs.streamUrl) {
            results.topResult.data.streamUrl = matchInSongs.streamUrl;
            results.topResult.data.directSourceUrl =
              matchInSongs.directSourceUrl || matchInSongs.streamUrl;
            results.topResult.data.fallbackUrls = matchInSongs.fallbackUrls;
            results.topResult.data.mimeType =
              matchInSongs.mimeType || results.topResult.data.mimeType;
            results.topResult.data.kbps = matchInSongs.kbps || results.topResult.data.kbps;
            results.topResult.data._verifiedOfficialStream = true;
          }
        }
      }

      if (results.songs.length > 0 || results.artists.length > 0) {
        searchResultCache.set(cacheKey, { timestamp: Date.now(), results });
        if (searchResultCache.size > 200) {
          const oldestKey = searchResultCache.keys().next().value;
          if (oldestKey) searchResultCache.delete(oldestKey);
        }
      }
      return results;
    })();

    inflightSearches.set(cacheKey, searchPromise);
    try {
      return await searchPromise;
    } finally {
      inflightSearches.delete(cacheKey);
    }
  }

  static async getSongSuggestions(query: string) {
    const trimmed = (query || "").trim();
    if (!trimmed) return [];
    const hasIndic = /[\u0900-\u097F]/.test(trimmed);
    const latinQuery = hasIndic ? transliterateIndicToLatin(trimmed) : trimmed;

    try {
      const [spSugs, saavnRes, ytmPool] = await Promise.all([
        SpotifySearchService.getSongSuggestions(latinQuery).catch(() => []),
        fetchJioSaavnApi("search.getResults", { q: latinQuery, n: "8" }, 1100).catch(() => null),
        AudioStreamResolver.searchEchoInnerTubePool(latinQuery, 1200).catch(() => [])
      ]);
      const saavnPool = (Array.isArray(saavnRes?.results) ? saavnRes.results : [])
        .map(normalizeSaavnRawSong)
        .filter(Boolean);
      const ytmAddonPool = Array.isArray(ytmPool) ? ytmPool : [];

      if (spSugs && spSugs.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(spSugs, 0);
        for (const sug of spSugs) {
          if (!sug || sug.streamUrl) continue;
          const matchedSaavn = selectBestEchoMatch(saavnPool, sug.title, sug.artist, sug.duration);
          if (matchedSaavn && matchedSaavn.directSourceUrl) {
            sug.streamUrl = matchedSaavn.directSourceUrl;
            sug.directSourceUrl = matchedSaavn.directSourceUrl;
            sug.fallbackUrls = matchedSaavn.fallbackUrls || [matchedSaavn.directSourceUrl];
            sug.mimeType = matchedSaavn.mimeType || "audio/mp4";
            sug.kbps = matchedSaavn.kbps || 320;
            sug._verifiedOfficialStream = true;
            AudioStreamResolver.primeCache(
              sug.id,
              sug.title,
              sug.artist,
              matchedSaavn.id,
              sug.fallbackUrls,
              sug.duration,
              sug.mimeType,
              true
            );
          } else if (ytmAddonPool.length > 0) {
            const matchedYt =
              selectBestEchoMatch(ytmAddonPool, sug.title, sug.artist, sug.duration) ||
              selectRelaxedEchoMatch(ytmAddonPool, sug.title, sug.artist, sug.duration);
            if (matchedYt && matchedYt.videoId) {
              const ytUrl = `youtube:${matchedYt.videoId}`;
              sug.streamUrl = ytUrl;
              sug.directSourceUrl = ytUrl;
              sug.fallbackUrls = [ytUrl];
              sug.mimeType = "video/mp4";
              sug.kbps = 320;
              sug._verifiedOfficialStream = true;
              AudioStreamResolver.primeCache(
                sug.id,
                sug.title,
                sug.artist,
                matchedYt.videoId,
                [ytUrl],
                sug.duration,
                "video/mp4",
                false
              );
            }
          }
        }
        const topSug = spSugs[0];
        if (topSug && !topSug.streamUrl) {
          AudioStreamResolver.resolveFullTrack(
            topSug.id,
            topSug.title,
            topSug.artist,
            topSug.duration,
            { skipLosslessPrewarm: true }
          ).catch(() => {});
        }
        return spSugs;
      }
    } catch {}

    try {
      const auraSugs = await auraMusicService.getSongSuggestions(latinQuery);
      if (auraSugs && auraSugs.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(auraSugs, 0);
        return auraSugs;
      }
    } catch {}

    return [];
  }

  static async getTrack(id: string) {
    if (isSpotifyEntityId(id)) {
      const spTrack = await SpotifySearchService.getTrack(id).catch(() => null);
      if (spTrack) {
        await enrichTracksWithCachedOrBackgroundStreams([spTrack], 1);
        return spTrack;
      }
    }
    const auraTrack = await auraMusicService.getTrack(id);
    if (auraTrack) {
      const hasDirect = auraTrack._verifiedOfficialStream || Boolean(auraTrack.directSourceUrl);
      await enrichTracksWithCachedOrBackgroundStreams([auraTrack], hasDirect ? 0 : 1);
      return auraTrack;
    }
    return null;
  }

  static async getArtist(id: string) {
    if (isSpotifyEntityId(id)) {
      const spArtist = await SpotifySearchService.getArtist(id).catch(() => null);
      if (spArtist && spArtist.topTracks && spArtist.topTracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(spArtist.topTracks, 0);
        return spArtist;
      }
    }
    const auraArtist = await auraMusicService.getArtist(id).catch(() => null);
    if (auraArtist) {
      if (auraArtist.topTracks && auraArtist.topTracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(auraArtist.topTracks, 0);
      }
      return auraArtist;
    }
    return null;
  }

  static async getAlbum(id: string) {
    if (isSpotifyEntityId(id)) {
      const spAlbum = await SpotifySearchService.getAlbum(id).catch(() => null);
      if (spAlbum && spAlbum.tracks && spAlbum.tracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(spAlbum.tracks, 0);
        return spAlbum;
      }
    }
    const auraAlbum = await auraMusicService.getAlbum(id).catch(() => null);
    if (auraAlbum) {
      if (auraAlbum.tracks && auraAlbum.tracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(auraAlbum.tracks, 0);
      }
      return auraAlbum;
    }
    return null;
  }

  static async getPlaylist(id: string) {
    if (isSpotifyEntityId(id)) {
      const spPlaylist = await SpotifySearchService.getPlaylist(id).catch(() => null);
      if (spPlaylist && spPlaylist.tracks && spPlaylist.tracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(spPlaylist.tracks, 0);
        return spPlaylist;
      }
    }
    const auraPlaylist = await auraMusicService.getPlaylist(id).catch(() => null);
    if (auraPlaylist) {
      if (auraPlaylist.tracks && auraPlaylist.tracks.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(auraPlaylist.tracks, 0);
      }
      return auraPlaylist;
    }
    return null;
  }

  static async getLyrics(id: string, trackTitle?: string, artistName?: string, _duration?: number) {
    const auraLyrics = await auraMusicService.getLyrics(id, trackTitle, artistName).catch(() => null);
    if (auraLyrics && auraLyrics.lines && auraLyrics.lines.length > 0) {
      return auraLyrics;
    }
    return {
      trackId: id,
      title: trackTitle || "Unknown Title",
      artist: artistName || "Unknown Artist",
      synced: false,
      unavailable: true,
      plainLyrics: "",
      lines: []
    };
  }

  static async resolvePlayback(
    trackId: string,
    title?: string,
    artist?: string,
    duration?: number,
    options?: any
  ) {
    const resolved = await AudioStreamResolver.resolveFullTrack(
      trackId,
      title,
      artist,
      duration,
      options
    );
    if (resolved && resolved.url) {
      const kbps = resolved.kbps || AudioStreamResolver.inferNominalKbpsFromUrl(resolved.url);
      return {
        trackId,
        stream: {
          url: resolved.url,
          fallbackUrls: resolved.fallbackUrls,
          mimeType: resolved.mimeType || "audio/mp4",
          kbps
        },
        kbps,
        duration: resolved.duration || duration || 210
      };
    }
    return null;
  }

  static async getRecommendations(seedTrackId?: string, genre?: string) {
    try {
      const auraRecs = await auraMusicService.getRelatedAndRecommendations(
        seedTrackId,
        genre || "Trending Hits",
        18
      );
      if (auraRecs && auraRecs.length > 0) {
        await enrichTracksWithCachedOrBackgroundStreams(auraRecs, 0);
        return auraRecs;
      }
    } catch {}
    return [];
  }
}

export { MusicService };
