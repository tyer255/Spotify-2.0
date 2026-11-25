import Hls from 'hls.js';

export interface ResolvedEpisodeStreams {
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

export interface AttachMediaOptions {
  startTime?: number;
  playbackRate?: number;
  autoPlay?: boolean;
}

const activeHlsMap = new WeakMap<HTMLMediaElement, Hls>();
const clientEpisodeCache = new Map<string, { data: ResolvedEpisodeStreams; expiresAt: number }>();
const inflightResolveMap = new Map<string, Promise<ResolvedEpisodeStreams | null>>();

export function detachHlsFromMedia(mediaEl: HTMLMediaElement | null | undefined): void {
  if (!mediaEl) return;
  try {
    const existing = activeHlsMap.get(mediaEl) || (mediaEl as any).__spotizHlsInstance;
    if (existing) {
      try {
        existing.stopLoad();
        existing.detachMedia();
        existing.destroy();
      } catch {}
      activeHlsMap.delete(mediaEl);
      delete (mediaEl as any).__spotizHlsInstance;
    }
  } catch {}
}

export async function attachHlsOrDirectMedia(
  mediaEl: HTMLMediaElement,
  srcUrl: string,
  options?: AttachMediaOptions | (() => void),
  onError?: (err: any) => void
): Promise<boolean> {
  if (!mediaEl || !srcUrl) return false;

  const opts: AttachMediaOptions =
    typeof options === 'object' && options !== null ? options : {};
  const onSuccessCallback = typeof options === 'function' ? options : undefined;

  const startTime = typeof opts.startTime === 'number' && opts.startTime > 0 ? opts.startTime : 0;
  const playbackRate =
    typeof opts.playbackRate === 'number' && opts.playbackRate > 0 ? opts.playbackRate : 1;
  const autoPlay = opts.autoPlay !== false;

  detachHlsFromMedia(mediaEl);

  const isHlsStream = srcUrl.includes('.m3u8');

  if (isHlsStream) {
    if (Hls.isSupported()) {
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (!settled) {
            settled = true;
            resolve(ok);
          }
        };

        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
          maxBufferLength: 30,
          startPosition: startTime > 0 ? startTime : -1,
        });

        activeHlsMap.set(mediaEl, hls);
        (mediaEl as any).__spotizHlsInstance = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          try {
            mediaEl.playbackRate = playbackRate;
            if (startTime > 0 && Math.abs((mediaEl.currentTime || 0) - startTime) > 1.5) {
              mediaEl.currentTime = startTime;
            }
          } catch {}

          if (onSuccessCallback) {
            try {
              onSuccessCallback();
            } catch {}
          }

          if (autoPlay) {
            const p = mediaEl.play();
            if (p !== undefined) {
              p.then(() => finish(true)).catch(() => finish(true));
            } else {
              finish(true);
            }
          } else {
            finish(true);
          }
        });

        let mediaRecoveryAttempts = 0;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              try {
                hls.startLoad();
              } catch {
                if (onError) onError(data);
                finish(false);
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              if (mediaRecoveryAttempts < 2) {
                mediaRecoveryAttempts++;
                try {
                  hls.recoverMediaError();
                } catch {
                  if (onError) onError(data);
                  finish(false);
                }
              } else {
                if (onError) onError(data);
                finish(false);
              }
              break;
            default:
              detachHlsFromMedia(mediaEl);
              if (onError) onError(data);
              finish(false);
              break;
          }
        });

        hls.loadSource(srcUrl);
        hls.attachMedia(mediaEl);
      });
    } else if (mediaEl.canPlayType('application/vnd.apple.mpegurl')) {
      try {
        mediaEl.src = srcUrl;
        mediaEl.playbackRate = playbackRate;
        const onLoadedMeta = () => {
          mediaEl.removeEventListener('loadedmetadata', onLoadedMeta);
          try {
            mediaEl.playbackRate = playbackRate;
            if (startTime > 0) mediaEl.currentTime = startTime;
          } catch {}
          if (onSuccessCallback) onSuccessCallback();
          if (autoPlay) {
            mediaEl.play().catch(() => {});
          }
        };
        mediaEl.addEventListener('loadedmetadata', onLoadedMeta);
        if (autoPlay) {
          await mediaEl.play().catch(() => {});
        }
        return true;
      } catch (err) {
        if (onError) onError(err);
        return false;
      }
    }
  }

  // Direct stream (MP3, MP4, M4A, passthrough URL, or /api/stream/yt)
  try {
    if (mediaEl.src !== srcUrl) {
      mediaEl.src = srcUrl;
    }
    mediaEl.playbackRate = playbackRate;

    const applySeekAndRate = () => {
      mediaEl.removeEventListener('loadedmetadata', applySeekAndRate);
      try {
        mediaEl.playbackRate = playbackRate;
        if (startTime > 0 && Math.abs((mediaEl.currentTime || 0) - startTime) > 1.5) {
          mediaEl.currentTime = startTime;
        }
      } catch {}
    };

    if (mediaEl.readyState >= 1) {
      applySeekAndRate();
    } else {
      mediaEl.addEventListener('loadedmetadata', applySeekAndRate);
    }

    if (onSuccessCallback) {
      try {
        onSuccessCallback();
      } catch {}
    }

    if (autoPlay) {
      await mediaEl.play().catch(() => {});
    }
    return true;
  } catch (err) {
    if (onError) onError(err);
    return false;
  }
}

export async function resolveSpotifyEpisodeOnDemand(
  rawEpisodeId: string
): Promise<ResolvedEpisodeStreams | null> {
  if (!rawEpisodeId) return null;
  const cleanId = rawEpisodeId
    .replace(/^ep_sp_/, '')
    .replace(/^spotify:episode:/, '')
    .trim();
  if (!cleanId) return null;

  const cached = clientEpisodeCache.get(cleanId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const existingInflight = inflightResolveMap.get(cleanId);
  if (existingInflight) {
    return existingInflight;
  }

  const promise = (async (): Promise<ResolvedEpisodeStreams | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`/api/episodes/${encodeURIComponent(cleanId)}/resolve`);
        if (!res.ok) continue;
        const json = await res.json();
        const data: ResolvedEpisodeStreams | undefined = json?.data || json;
        if (data && (data.audioUrl || data.videoUrl)) {
          const normalized: ResolvedEpisodeStreams = {
            episodeId: data.episodeId || `ep_sp_${cleanId}`,
            spotifyEpisodeId: data.spotifyEpisodeId || cleanId,
            manifestId: data.manifestId || null,
            videoUrl: data.videoUrl || null,
            audioUrl: data.audioUrl || data.videoUrl || null,
            passthroughUrl: data.passthroughUrl || null,
            directCdnAudioUrl: data.directCdnAudioUrl || null,
            requiresWidevine: Boolean(data.requiresWidevine),
            hasVideo: Boolean(data.hasVideo || data.videoUrl),
          };
          clientEpisodeCache.set(cleanId, {
            data: normalized,
            expiresAt: Date.now() + 15 * 60 * 1000,
          });
          return normalized;
        }
      } catch {
        // retry once
      }
    }
    return null;
  })().finally(() => {
    inflightResolveMap.delete(cleanId);
  });

  inflightResolveMap.set(cleanId, promise);
  return promise;
}

export const resolveFullSpotifyEpisodeStreams = resolveSpotifyEpisodeOnDemand;

if (typeof window !== 'undefined') {
  (window as any).__spotizHlsEngine = {
    attachHlsOrDirectMedia,
    detachHlsFromMedia,
    resolveSpotifyEpisodeOnDemand,
    resolveFullSpotifyEpisodeStreams,
  };
}
