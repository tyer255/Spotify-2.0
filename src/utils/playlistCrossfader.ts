/**
 * HeadPhonix Playlist Crossfade & Gapless Orchestrator
 *
 * Acoustic Mechanics:
 * 1. Crossfade (0–12s user-configurable):
 *    - Seamlessly blends the outgoing track into the incoming track using equal-power sinusoidal curves:
 *      outVol = masterVol * cos(progress * PI / 2)
 *      inVol  = masterVol * sin(progress * PI / 2)
 *    - Guarantees constant perceived loudness with zero volume drop or sudden spikes
 *    - Supports Direct Audio -> Direct Audio, Direct Audio -> YouTube, YouTube -> Direct Audio,
 *      and smooth two-phase YouTube -> YouTube transitions
 *    - Tags detached outgoing <audio> elements so playTrack cleanup never destroys active fade-outs
 *
 * 2. Gapless Playback:
 *    - Pre-buffers next queue track stream 5.5s before the current track finishes
 *    - When Crossfade is Off (0s) and Gapless is On, transitions within 0.15s of end without silence
 */

export class PlaylistCrossfader {
  private crossfadeDuration: number = 3;
  private gaplessEnabled: boolean = true;
  private isCrossfading: boolean = false;
  private fadeAnimationId: number | null = null;
  private outgoingAudio: HTMLAudioElement | null = null;
  private activePrimaryAudio: HTMLAudioElement | null = null;
  private activeYtApiGetter: (() => any) | null = null;
  private activeOutgoingType: 'audio' | 'youtube' | null = null;
  private activeFadeMode: 'dual' | 'yt-twophase' = 'dual';
  private currentProgress: number = 0;
  private currentMasterVolume: number = 0.85;
  private crossfadeInitiatedUntil: number = 0;
  private lastTriggeredTrackId: string | null = null;
  private preloadedNextTrackId: string | null = null;
  private preloadedAudio: HTMLAudioElement | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const storedCrossfade =
          localStorage.getItem('headphonix_crossfade') ??
          localStorage.getItem('spotify_crossfade');
        if (storedCrossfade !== null) {
          const parsed = parseInt(storedCrossfade, 10);
          this.crossfadeDuration = isNaN(parsed) ? 3 : Math.max(0, Math.min(12, parsed));
        }
        const storedGapless = localStorage.getItem('spotify_gapless');
        if (storedGapless !== null) {
          this.gaplessEnabled = storedGapless !== 'false';
        }
      } catch {}
    }
  }

  public getDuration(): number {
    if (typeof window === 'undefined') return this.crossfadeDuration;
    try {
      const stored =
        localStorage.getItem('headphonix_crossfade') ??
        localStorage.getItem('spotify_crossfade');
      if (stored !== null) {
        const val = parseInt(stored, 10);
        if (!isNaN(val)) {
          this.crossfadeDuration = Math.max(0, Math.min(12, val));
        }
      }
    } catch {}
    return this.crossfadeDuration;
  }

  public setDuration(seconds: number): void {
    const clamped = Math.max(0, Math.min(12, Math.round(Number(seconds) || 0)));
    this.crossfadeDuration = clamped;
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('headphonix_crossfade', clamped.toString());
      localStorage.setItem('spotify_crossfade', clamped.toString());
      window.dispatchEvent(
        new CustomEvent('spotiz_crossfade_change', { detail: { duration: clamped } })
      );
    } catch {}
  }

  public isGaplessEnabled(): boolean {
    if (typeof window === 'undefined') return this.gaplessEnabled;
    try {
      const stored = localStorage.getItem('spotify_gapless');
      if (stored !== null) {
        this.gaplessEnabled = stored !== 'false';
      }
    } catch {}
    return this.gaplessEnabled;
  }

  public setGapless(enabled: boolean): void {
    this.gaplessEnabled = Boolean(enabled);
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('spotify_gapless', enabled ? 'true' : 'false');
      window.dispatchEvent(
        new CustomEvent('spotiz_gapless_change', { detail: { enabled: this.gaplessEnabled } })
      );
    } catch {}
  }

  public isTransitioning(): boolean {
    return this.isCrossfading;
  }

  public isYouTubeOutgoingActive(): boolean {
    return this.isCrossfading && this.activeOutgoingType === 'youtube' && this.activeFadeMode === 'dual';
  }

  public consumeCrossfadeInitiatedNext(): boolean {
    if (this.crossfadeInitiatedUntil > performance.now()) {
      this.crossfadeInitiatedUntil = 0;
      return true;
    }
    return false;
  }

  public getCurrentIncomingVolume(targetMasterVol: number): number {
    const master = Math.max(0, Math.min(1, Number(targetMasterVol) || 0));
    if (!this.isCrossfading) return master;
    if (this.activeFadeMode === 'yt-twophase') {
      if (this.currentProgress < 0.5) return 0;
      const inProgress = Math.min(1, Math.max(0, (this.currentProgress - 0.5) * 2));
      return Math.max(0, Math.min(1, master * Math.sin(inProgress * Math.PI * 0.5)));
    }
    return Math.max(0, Math.min(1, master * Math.sin(this.currentProgress * Math.PI * 0.5)));
  }

  public updateMasterVolume(vol: number): void {
    this.currentMasterVolume = Math.max(0, Math.min(1, Number(vol) || 0));
  }

  public resetTriggerIfBeforeWindow(currentTime: number, duration: number, trackId: string): void {
    if (!trackId || this.lastTriggeredTrackId !== trackId) return;
    const crossfadeSec = this.getDuration();
    if (duration > 0 && duration - currentTime > crossfadeSec + 2.5) {
      this.lastTriggeredTrackId = null;
    }
  }

  /**
   * Checks if crossfade transition should trigger for the active track
   */
  public checkShouldTrigger(
    currentTime: number,
    duration: number,
    currentTrackId: string,
    queueLength: number,
    queueIndex: number,
    repeatMode: string,
    autoPlaySimilar: boolean = false
  ): boolean {
    const crossfadeSec = this.getDuration();
    if (crossfadeSec <= 0) return false;
    if (this.isCrossfading) return false;
    if (this.lastTriggeredTrackId === currentTrackId) return false;
    // Require track to be meaningfully longer than the crossfade window
    const minDuration = Math.max(crossfadeSec + 6, crossfadeSec * 1.5);
    if (!duration || !isFinite(duration) || duration <= minDuration || currentTime < 3) return false;

    const hasNextTrack =
      repeatMode === 'one' ||
      (queueLength > 1 && (repeatMode === 'all' || queueIndex < queueLength - 1)) ||
      (autoPlaySimilar && queueLength >= 1);
    if (!hasNextTrack) return false;

    const remainingTime = duration - currentTime;
    return remainingTime <= crossfadeSec && remainingTime > 0.15;
  }

  /**
   * Checks if gapless playback should trigger immediate next track transition
   */
  public checkShouldGaplessTrigger(
    currentTime: number,
    duration: number,
    currentTrackId: string,
    queueLength: number,
    queueIndex: number,
    repeatMode: string,
    autoPlaySimilar: boolean = false
  ): boolean {
    if (this.getDuration() > 0) return false; // Crossfade takes priority when > 0s
    if (!this.isGaplessEnabled()) return false;
    if (this.isCrossfading) return false;
    if (this.lastTriggeredTrackId === currentTrackId) return false;
    if (!duration || duration < 5 || currentTime < 3) return false;

    const hasNextTrack =
      repeatMode === 'one' ||
      (queueLength > 1 && (repeatMode === 'all' || queueIndex < queueLength - 1)) ||
      (autoPlaySimilar && queueLength >= 1);
    if (!hasNextTrack) return false;

    const remainingTime = duration - currentTime;
    return remainingTime <= 0.15 && remainingTime >= 0;
  }

  private cleanupOutgoingAudio(): void {
    if (this.outgoingAudio) {
      try {
        this.outgoingAudio.pause();
        this.outgoingAudio.volume = 0;
        this.outgoingAudio.removeAttribute('src');
        if (this.outgoingAudio.parentNode) {
          this.outgoingAudio.parentNode.removeChild(this.outgoingAudio);
        }
      } catch {}
      this.outgoingAudio = null;
    }
  }

  private isRealAudioActive(audio: HTMLAudioElement | null): boolean {
    if (!audio) return false;
    const src = audio.src || '';
    return Boolean(src && !src.includes('silent.wav') && !src.startsWith('data:') && !audio.paused);
  }

  /**
   * Starts seamless equal-power audio crossfade transition when outgoing track is HTML5 <audio>
   */
  public startCrossfadeTransition(
    currentAudio: HTMLAudioElement,
    currentTrackId: string,
    targetMasterVolume: number,
    onTriggerNextTrack: () => void,
    ytApiGetter?: () => any
  ): void {
    const crossfadeSec = this.getDuration();
    if (crossfadeSec <= 0) {
      this.lastTriggeredTrackId = currentTrackId;
      onTriggerNextTrack();
      return;
    }

    if (this.isCrossfading || this.lastTriggeredTrackId === currentTrackId) {
      return;
    }

    this.isCrossfading = true;
    this.activeOutgoingType = 'audio';
    this.activeFadeMode = 'dual';
    this.activePrimaryAudio = currentAudio;
    this.activeYtApiGetter = ytApiGetter || null;
    this.currentProgress = 0;
    this.lastTriggeredTrackId = currentTrackId;
    this.currentMasterVolume = Math.max(0, Math.min(1, targetMasterVolume));
    const durationMs = crossfadeSec * 1000;

    this.cleanupOutgoingAudio();

    // Clone current audio stream into detached secondary element to play out the fade-down
    try {
      if (
        currentAudio &&
        currentAudio.src &&
        !currentAudio.src.includes('silent.wav') &&
        !currentAudio.src.startsWith('data:')
      ) {
        const outgoing = new Audio();
        outgoing.dataset.spotizCrossfadeOutgoing = 'true';
        outgoing.src = currentAudio.src;
        outgoing.currentTime = Math.max(0, currentAudio.currentTime);
        outgoing.volume = Math.max(0, Math.min(1, currentAudio.volume));
        outgoing.playbackRate = currentAudio.playbackRate || 1;
        outgoing.style.display = 'none';
        document.body.appendChild(outgoing);
        const p = outgoing.play();
        if (p !== undefined) {
          p.catch(() => {});
        }
        this.outgoingAudio = outgoing;
      }
    } catch (e) {
      console.warn('[PlaylistCrossfader] Outgoing audio clone note:', e);
    }

    // Pre-set primary audio volume to 0 so incoming track fades up smoothly from silence
    try {
      if (currentAudio) {
        currentAudio.volume = 0;
      }
    } catch {}

    // Mark next track invocation as crossfade-initiated so playTrack preserves the fade
    this.crossfadeInitiatedUntil = performance.now() + 4000;
    onTriggerNextTrack();

    const startTime = performance.now();
    const step = (now: number) => {
      if (!this.isCrossfading) return;

      const elapsed = now - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / durationMs));
      this.currentProgress = progress;

      const master = this.currentMasterVolume;
      const outVol = Math.max(0, Math.min(1, master * Math.cos(progress * Math.PI * 0.5)));
      const inVol = Math.max(0, Math.min(1, master * Math.sin(progress * Math.PI * 0.5)));

      if (this.outgoingAudio) {
        try {
          this.outgoingAudio.volume = outVol;
        } catch {}
      }

      if (this.isRealAudioActive(currentAudio)) {
        try {
          currentAudio.volume = inVol;
        } catch {}
      } else if (this.activeYtApiGetter) {
        try {
          const ytApi = this.activeYtApiGetter();
          if (ytApi && typeof ytApi.setVolume === 'function') {
            ytApi.setVolume(Math.round(inVol * 100));
          }
        } catch {}
      }

      if (progress < 1 && this.isCrossfading) {
        this.fadeAnimationId = requestAnimationFrame(step);
      } else {
        this.completeCrossfade(currentAudio, this.currentMasterVolume);
      }
    };

    if (this.fadeAnimationId !== null) {
      cancelAnimationFrame(this.fadeAnimationId);
    }
    this.fadeAnimationId = requestAnimationFrame(step);
  }

  /**
   * Starts seamless equal-power crossfade transition when outgoing track is YouTube YT.Player
   */
  public startYouTubeCrossfadeTransition(
    ytApiGetter: () => any,
    primaryAudio: HTMLAudioElement | null,
    currentTrackId: string,
    targetMasterVolume: number,
    nextTrackIsDirectAudio: boolean,
    onTriggerNextTrack: () => void
  ): void {
    const crossfadeSec = this.getDuration();
    if (crossfadeSec <= 0) {
      this.lastTriggeredTrackId = currentTrackId;
      onTriggerNextTrack();
      return;
    }

    if (this.isCrossfading || this.lastTriggeredTrackId === currentTrackId) {
      return;
    }

    this.isCrossfading = true;
    this.activeOutgoingType = 'youtube';
    this.activeFadeMode = nextTrackIsDirectAudio ? 'dual' : 'yt-twophase';
    this.activePrimaryAudio = primaryAudio;
    this.activeYtApiGetter = ytApiGetter;
    this.currentProgress = 0;
    this.lastTriggeredTrackId = currentTrackId;
    this.currentMasterVolume = Math.max(0, Math.min(1, targetMasterVolume));
    const durationMs = crossfadeSec * 1000;

    this.cleanupOutgoingAudio();

    let triggeredNext = false;
    if (nextTrackIsDirectAudio) {
      // True dual-deck overlap: outgoing YouTube fades down while incoming HTML5 <audio> fades up
      try {
        if (primaryAudio) primaryAudio.volume = 0;
      } catch {}
      this.crossfadeInitiatedUntil = performance.now() + 4000;
      triggeredNext = true;
      onTriggerNextTrack();
    }

    const startTime = performance.now();
    const step = (now: number) => {
      if (!this.isCrossfading) return;

      const elapsed = now - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / durationMs));
      this.currentProgress = progress;
      const master = this.currentMasterVolume;
      const ytApi = this.activeYtApiGetter ? this.activeYtApiGetter() : null;

      if (this.activeFadeMode === 'dual') {
        const outVol = Math.max(0, Math.min(1, master * Math.cos(progress * Math.PI * 0.5)));
        const inVol = Math.max(0, Math.min(1, master * Math.sin(progress * Math.PI * 0.5)));

        if (ytApi && typeof ytApi.setVolume === 'function') {
          try {
            ytApi.setVolume(Math.round(outVol * 100));
          } catch {}
        }
        if (this.isRealAudioActive(primaryAudio)) {
          try {
            primaryAudio!.volume = inVol;
          } catch {}
        }
      } else {
        // Two-phase smooth YouTube -> YouTube transition:
        // Phase 1 (0..0.5): smooth cosine fade-out of outgoing YT track
        // Midpoint (0.5): switch to incoming track at 0 volume
        // Phase 2 (0.5..1): smooth sine fade-in of incoming track
        if (progress < 0.5) {
          const outPhase = progress * 2;
          const outVol = Math.max(0, Math.min(1, master * Math.cos(outPhase * Math.PI * 0.5)));
          if (ytApi && typeof ytApi.setVolume === 'function') {
            try {
              ytApi.setVolume(Math.round(outVol * 100));
            } catch {}
          }
        } else {
          if (!triggeredNext) {
            triggeredNext = true;
            if (ytApi && typeof ytApi.setVolume === 'function') {
              try {
                ytApi.setVolume(0);
              } catch {}
            }
            if (primaryAudio) {
              try {
                primaryAudio.volume = 0;
              } catch {}
            }
            this.crossfadeInitiatedUntil = performance.now() + 4000;
            onTriggerNextTrack();
          }
          const inPhase = Math.min(1, Math.max(0, (progress - 0.5) * 2));
          const inVol = Math.max(0, Math.min(1, master * Math.sin(inPhase * Math.PI * 0.5)));
          if (this.isRealAudioActive(primaryAudio)) {
            try {
              primaryAudio!.volume = inVol;
            } catch {}
          } else if (ytApi && typeof ytApi.setVolume === 'function') {
            try {
              ytApi.setVolume(Math.round(inVol * 100));
            } catch {}
          }
        }
      }

      if (progress < 1 && this.isCrossfading) {
        this.fadeAnimationId = requestAnimationFrame(step);
      } else {
        // In dual YT -> Direct Audio mode, pause the faded-out YouTube player cleanly
        if (this.activeFadeMode === 'dual' && ytApi && typeof ytApi.pauseVideo === 'function') {
          try {
            ytApi.pauseVideo();
          } catch {}
        }
        this.completeCrossfade(primaryAudio, this.currentMasterVolume);
      }
    };

    if (this.fadeAnimationId !== null) {
      cancelAnimationFrame(this.fadeAnimationId);
    }
    this.fadeAnimationId = requestAnimationFrame(step);
  }

  public completeCrossfade(primaryAudio: HTMLAudioElement | null, targetVolume: number): void {
    if (this.fadeAnimationId !== null) {
      cancelAnimationFrame(this.fadeAnimationId);
      this.fadeAnimationId = null;
    }
    const wasDualYtToAudio =
      this.activeOutgoingType === 'youtube' && this.activeFadeMode === 'dual';
    const ytApi = this.activeYtApiGetter ? this.activeYtApiGetter() : null;

    this.cleanupOutgoingAudio();

    const safeVol = Math.max(0, Math.min(1, targetVolume));
    try {
      if (primaryAudio) {
        primaryAudio.volume = safeVol;
      }
    } catch {}
    if (!wasDualYtToAudio && ytApi && typeof ytApi.setVolume === 'function') {
      try {
        ytApi.setVolume(Math.round(safeVol * 100));
      } catch {}
    }

    this.isCrossfading = false;
    this.activeOutgoingType = null;
    this.activePrimaryAudio = null;
    this.activeYtApiGetter = null;
    this.currentProgress = 0;
    this.crossfadeInitiatedUntil = 0;
  }

  public cancelCrossfade(
    primaryAudio?: HTMLAudioElement | null,
    ytApi?: any,
    targetVolume?: number
  ): void {
    const wasActive = this.isCrossfading || this.outgoingAudio !== null;
    if (this.fadeAnimationId !== null) {
      cancelAnimationFrame(this.fadeAnimationId);
      this.fadeAnimationId = null;
    }
    const wasDualYtToAudio =
      this.activeOutgoingType === 'youtube' && this.activeFadeMode === 'dual';
    const resolvedYt = ytApi || (this.activeYtApiGetter ? this.activeYtApiGetter() : null);
    const resolvedAudio = primaryAudio || this.activePrimaryAudio;

    this.cleanupOutgoingAudio();

    if (wasDualYtToAudio && resolvedYt && typeof resolvedYt.pauseVideo === 'function') {
      try {
        resolvedYt.pauseVideo();
      } catch {}
    }

    if (wasActive && typeof targetVolume === 'number') {
      const safeVol = Math.max(0, Math.min(1, targetVolume));
      try {
        if (resolvedAudio) resolvedAudio.volume = safeVol;
      } catch {}
      if (!wasDualYtToAudio && resolvedYt && typeof resolvedYt.setVolume === 'function') {
        try {
          resolvedYt.setVolume(Math.round(safeVol * 100));
        } catch {}
      }
    }

    this.isCrossfading = false;
    this.activeOutgoingType = null;
    this.activePrimaryAudio = null;
    this.activeYtApiGetter = null;
    this.currentProgress = 0;
    this.crossfadeInitiatedUntil = 0;
  }

  public resetForNewTrack(trackId: string): void {
    if (this.lastTriggeredTrackId !== trackId) {
      this.lastTriggeredTrackId = null;
    }
    if (!this.isCrossfading && this.outgoingAudio) {
      this.cleanupOutgoingAudio();
    }
  }

  /**
   * Pre-buffer next track stream in background for zero-latency gapless/crossfade playback
   */
  public prewarmNextTrack(track: any): void {
    if (!track || !track.streamUrl || track.streamUrl.startsWith('youtube:')) return;
    try {
      if (!this.preloadedAudio) {
        this.preloadedAudio = new Audio();
        this.preloadedAudio.dataset.spotizCrossfadePreload = 'true';
        this.preloadedAudio.preload = 'auto';
        this.preloadedAudio.style.display = 'none';
        document.body.appendChild(this.preloadedAudio);
      }
      if (this.preloadedNextTrackId !== track.id) {
        this.preloadedNextTrackId = track.id;
        this.preloadedAudio.src = track.streamUrl;
      }
    } catch {}
  }
}

export const playlistCrossfader = new PlaylistCrossfader();

if (typeof window !== 'undefined') {
  (window as any).__playlistCrossfader = playlistCrossfader;
}
