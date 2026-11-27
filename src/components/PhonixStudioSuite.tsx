import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sliders,
  Dna,
  Flame,
  BarChart3,
  X,
  Play,
  Pause,
  Heart,
  SkipForward,
  SkipBack,
  Download,
  Check,
  Clock,
  Volume2,
  Gauge,
  Sparkles,
  Music2,
  Disc3,
  Radio,
  Copy,
  ExternalLink,
  RefreshCw,
  FileDown,
  FileUp,
  ChevronUp,
  ChevronDown,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
  WifiOff,
  HardDrive,
  FileAudio,
  Activity,
} from 'lucide-react';

export type EchoSuiteTab = 'dsp' | 'dna' | 'flow' | 'stats';

interface EQPreset {
  id: string;
  name: string;
  gains: number[]; // 10 bands: 31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k
  preamp: number;
  bassBoost: number;
  stereoWidth: number;
}

const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

const ECHO_EQ_PRESETS: EQPreset[] = [
  { id: 'flat', name: 'Flat Studio', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], preamp: 0, bassBoost: 0, stereoWidth: 1.0 },
  { id: 'bass_boost', name: 'Bass Punch', gains: [6.5, 5.5, 4.0, 1.5, 0, -0.5, 0.5, 1.5, 2.0, 2.5], preamp: -1.5, bassBoost: 45, stereoWidth: 1.15 },
  { id: 'punjabi_hiphop', name: 'Punjabi / Hip-Hop', gains: [7.0, 6.0, 3.5, 1.0, -1.0, 0, 1.5, 3.0, 4.0, 4.5], preamp: -2.0, bassBoost: 55, stereoWidth: 1.25 },
  { id: 'electronic', name: 'Electronic / EDM', gains: [5.5, 4.5, 2.0, 0, -1.5, 0.5, 2.0, 3.5, 4.5, 5.0], preamp: -1.5, bassBoost: 40, stereoWidth: 1.35 },
  { id: 'vocal', name: 'Vocal & Lyrics', gains: [-2.0, -1.5, -0.5, 1.5, 4.0, 5.0, 4.5, 2.5, 1.0, 0], preamp: 0, bassBoost: 0, stereoWidth: 1.05 },
  { id: 'acoustic', name: 'Acoustic / Lofi', gains: [2.5, 2.0, 1.5, 0.5, 1.0, 1.5, 2.5, 3.0, 2.5, 1.5], preamp: 0, bassBoost: 15, stereoWidth: 1.2 },
  { id: 'rock', name: 'Rock & Live', gains: [4.5, 3.5, 2.0, -0.5, -1.5, 0.5, 2.5, 4.0, 4.5, 4.0], preamp: -1.0, bassBoost: 25, stereoWidth: 1.2 },
  { id: 'night', name: 'Late Night', gains: [-3.5, -2.0, 0, 1.5, 2.0, 1.5, 0.5, -1.0, -2.0, -3.0], preamp: 1.0, bassBoost: 10, stereoWidth: 1.1 },
];

interface WikiSummary {
  title: string;
  extract: string;
  thumbnail?: string;
  pageUrl?: string;
}

export const PhonixStudioSuite: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<EchoSuiteTab>('dsp');
  const [flowFullScreen, setFlowFullScreen] = useState(false);

  // Player state snapshot
  const [currentTrack, setCurrentTrack] = useState<any>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(210);

  // 1. Echo Audio DSP & Equalizer state
  const [dspEnabled, setDspEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('echo_dsp_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [activePresetId, setActivePresetId] = useState<string>(() => {
    try {
      return localStorage.getItem('echo_dsp_preset') || 'flat';
    } catch {
      return 'flat';
    }
  });
  const [eqGains, setEqGains] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('echo_dsp_gains');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 10) return parsed;
      }
    } catch {}
    return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  });
  const [preampDb, setPreampDb] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('echo_dsp_preamp') || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [bassBoostPct, setBassBoostPct] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('echo_dsp_bass') || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [stereoWidth, setStereoWidth] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('echo_dsp_stereo') || 1.0) || 1.0;
    } catch {
      return 1.0;
    }
  });
  const [spatial8D, setSpatial8D] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [preservePitch, setPreservePitch] = useState<boolean>(true);
  const [crossfadeSeconds, setCrossfadeSeconds] = useState<number>(() => {
    try {
      const cf = (window as any).__playlistCrossfader;
      if (cf && typeof cf.getDuration === 'function') {
        return Math.max(0, Math.min(12, Number(cf.getDuration()) || 0));
      }
      const saved = localStorage.getItem('headphonix_crossfade') ?? localStorage.getItem('spotify_crossfade');
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed)) return Math.max(0, Math.min(12, parsed));
      }
    } catch {}
    return 3;
  });

  useEffect(() => {
    const onCrossfadeChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && typeof detail.duration === 'number') {
        setCrossfadeSeconds(Math.max(0, Math.min(12, Math.round(detail.duration))));
      }
    };
    window.addEventListener('spotiz_crossfade_change', onCrossfadeChange);
    return () => window.removeEventListener('spotiz_crossfade_change', onCrossfadeChange);
  }, []);

  const handleCrossfadeChange = useCallback((seconds: number) => {
    const clamped = Math.max(0, Math.min(12, Math.round(seconds)));
    setCrossfadeSeconds(clamped);
    try {
      localStorage.setItem('headphonix_crossfade', clamped.toString());
      localStorage.setItem('spotify_crossfade', clamped.toString());
      (window as any).__playlistCrossfader?.setDuration?.(clamped);
      (window as any).__spotizPlayerContext?.setCrossfadeSeconds?.(clamped);
      (window as any).__spotizUserContext?.updateSettings?.({ crossfadeDuration: clamped });
    } catch {}
  }, []);

  // Sleep Timer state
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState<boolean>(false);
  const sleepTrackIdRef = useRef<string | null>(null);

  // 2. Music DNA & Stream Inspector state
  const [songWiki, setSongWiki] = useState<WikiSummary | null>(null);
  const [artistWiki, setArtistWiki] = useState<WikiSummary | null>(null);
  const [dnaLoading, setDnaLoading] = useState(false);
  const [offlineStatus, setOfflineStatus] = useState<{
    isOfflineSaved: boolean;
    sizeBytes: number;
    downloading: boolean;
  }>({ isOfflineSaved: false, sizeBytes: 0, downloading: false });
  const [streamTelemetry, setStreamTelemetry] = useState<{
    codec: string;
    kbps: number;
    sampleRate: string;
    channels: string;
    sourceUrl: string;
  }>({
    codec: 'AAC-LC Hi-Fi',
    kbps: 320,
    sampleRate: '44.1 kHz',
    channels: '2.0 Stereo',
    sourceUrl: '',
  });
  const [copiedId, setCopiedId] = useState(false);

  // 3. Music Flow (Vertical Swipe Discovery) state
  const [flowQueue, setFlowQueue] = useState<any[]>([]);
  const [flowIndex, setFlowIndex] = useState(0);
  const [flowLoading, setFlowLoading] = useState(false);
  const [flowShowLyrics, setFlowShowLyrics] = useState(false);
  const [flowLyricsLines, setFlowLyricsLines] = useState<{ time: number; text: string }[]>([]);
  const [heartBurst, setHeartBurst] = useState(false);
  const savedQueueBeforeFlowRef = useRef<{ track: any; queue: any[] } | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const touchStartYRef = useRef<number | null>(null);

  // 4. Echo Stats & Wrapped state
  const [offlineVaultMetrics, setOfflineVaultMetrics] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  // Web Audio DSP Graph Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeMapRef = useRef<WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>>(new WeakMap());
  const preampNodeRef = useRef<GainNode | null>(null);
  const bassNodeRef = useRef<BiquadFilterNode | null>(null);
  const eqNodesRef = useRef<BiquadFilterNode[]>([]);
  const widenerGainsRef = useRef<{ ll: GainNode; lr: GainNode; rl: GainNode; rr: GainNode } | null>(null);
  const pannerNodeRef = useRef<StereoPannerNode | null>(null);
  const pannerTimerRef = useRef<number | null>(null);
  const [dspGraphConnected, setDspGraphConnected] = useState<boolean>(false);

  // Floating "Phonix Studio" Draggable & 3-Second Idle Mini-Dock State
  const FULL_BTN_W = 148;
  const MINI_BTN_W = 40;
  const BTN_H = 42;
  const launcherRef = useRef<HTMLDivElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const justDraggedRef = useRef<boolean>(false);
  const fullWidthRef = useRef<number>(FULL_BTN_W);

  const [launcherPos, setLauncherPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 16, y: 120 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const defaultX = Math.max(8, vw - FULL_BTN_W - (vw >= 640 ? 16 : 12));
    const defaultY = Math.max(16, vh - (vw >= 768 ? 148 : 182));
    try {
      const saved = localStorage.getItem('phonix_studio_launcher_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return {
            x: Math.min(Math.max(4, parsed.x), Math.max(4, vw - FULL_BTN_W - 4)),
            y: Math.min(Math.max(12, parsed.y), Math.max(12, vh - BTN_H - 12)),
          };
        }
      }
    } catch {}
    return { x: defaultX, y: defaultY };
  });
  const launcherPosRef = useRef(launcherPos);
  useEffect(() => {
    launcherPosRef.current = launcherPos;
  }, [launcherPos]);

  const [isDraggingLauncher, setIsDraggingLauncher] = useState(false);
  const [isLauncherMini, setIsLauncherMini] = useState(false);
  const [dockSide, setDockSide] = useState<'none' | 'left' | 'right' | 'center'>('none');
  const isMiniRef = useRef(false);
  const dockSideRef = useRef<'none' | 'left' | 'right' | 'center'>('none');
  const lastMiniAtRef = useRef<number>(0);
  useEffect(() => {
    isMiniRef.current = isLauncherMini;
    dockSideRef.current = dockSide;
  }, [isLauncherMini, dockSide]);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleIdleMini = useCallback(() => {
    clearIdleTimer();
    idleTimerRef.current = window.setTimeout(() => {
      if (typeof window === 'undefined') return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = launcherRef.current?.getBoundingClientRect();
      const curW = rect && rect.width > 50 ? rect.width : fullWidthRef.current;
      if (rect && rect.width > 50) fullWidthRef.current = rect.width;
      const pos = launcherPosRef.current;
      const centerX = pos.x + curW / 2;
      const clampedY = Math.min(Math.max(12, pos.y), Math.max(12, vh - BTN_H - 12));

      const leftGap = pos.x;
      const rightGap = vw - (pos.x + curW);
      const isLeftZone = centerX < vw * 0.3 || (vw <= 520 && leftGap <= Math.max(46, vw * 0.14));
      const isRightZone = centerX > vw * 0.7 || (vw <= 520 && rightGap <= Math.max(46, vw * 0.14));

      lastMiniAtRef.current = Date.now();
      if (isLeftZone && !isRightZone) {
        // Left side -> snap smoothly to left screen boundary, shrink to mini & dim
        setDockSide('left');
        setIsLauncherMini(true);
        setLauncherPos({ x: 2, y: clampedY });
      } else if (isRightZone && !isLeftZone) {
        // Right side -> snap smoothly to right screen boundary, shrink to mini & dim
        setDockSide('right');
        setIsLauncherMini(true);
        setLauncherPos({ x: Math.max(2, vw - MINI_BTN_W - 2), y: clampedY });
      } else {
        // Center zone -> stays right in the center (does NOT snap to left/right edge!)
        const centeredMiniX = Math.min(
          Math.max(8, centerX - MINI_BTN_W / 2),
          Math.max(8, vw - MINI_BTN_W - 8)
        );
        setDockSide('center');
        setIsLauncherMini(true);
        setLauncherPos({ x: centeredMiniX, y: clampedY });
      }
    }, 3000);
  }, [clearIdleTimer]);

  const wakeLauncher = useCallback(() => {
    clearIdleTimer();
    if (!isMiniRef.current) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 360;
    const fullW = fullWidthRef.current || FULL_BTN_W;
    const pos = launcherPosRef.current;
    const side = dockSideRef.current;
    let nextX = pos.x;
    if (side === 'left') {
      nextX = 10;
    } else if (side === 'right') {
      nextX = Math.max(8, vw - fullW - 10);
    } else if (side === 'center') {
      nextX = Math.min(Math.max(8, pos.x - (fullW - MINI_BTN_W) / 2), Math.max(8, vw - fullW - 8));
    }
    setIsLauncherMini(false);
    setDockSide('none');
    setLauncherPos({ x: nextX, y: pos.y });
  }, [clearIdleTimer]);

  // Trigger 3-second idle countdown whenever launcher is awake, idle, and modal is closed
  useEffect(() => {
    if (isDraggingLauncher || isOpen || flowFullScreen) {
      clearIdleTimer();
      return;
    }
    if (!isLauncherMini) {
      scheduleIdleMini();
    }
    return () => clearIdleTimer();
  }, [isDraggingLauncher, isOpen, flowFullScreen, isLauncherMini, scheduleIdleMini, clearIdleTimer]);

  // Keep launcher cleanly within viewport bounds on window resize / rotation
  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const curW = isMiniRef.current ? MINI_BTN_W : fullWidthRef.current;
      setLauncherPos((prev) => {
        const y = Math.min(Math.max(12, prev.y), Math.max(12, vh - BTN_H - 12));
        if (isMiniRef.current && dockSideRef.current === 'left') return { x: 2, y };
        if (isMiniRef.current && dockSideRef.current === 'right') return { x: Math.max(2, vw - MINI_BTN_W - 2), y };
        return { x: Math.min(Math.max(4, prev.x), Math.max(4, vw - curW - 4)), y };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleLauncherPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      clearIdleTimer();
      const vw = window.innerWidth;
      const wasMini = isMiniRef.current;
      const side = dockSideRef.current;
      const fullW = fullWidthRef.current || FULL_BTN_W;

      let startPosX = launcherPosRef.current.x;
      const startPosY = launcherPosRef.current.y;

      if (wasMini) {
        if (side === 'left') startPosX = 10;
        else if (side === 'right') startPosX = Math.max(8, vw - fullW - 10);
        else if (side === 'center') {
          startPosX = Math.min(Math.max(8, startPosX - (fullW - MINI_BTN_W) / 2), Math.max(8, vw - fullW - 8));
        }
        setIsLauncherMini(false);
        setDockSide('none');
        setLauncherPos({ x: startPosX, y: startPosY });
      }

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const grabOffsetX = wasMini ? fullW / 2 : startClientX - startPosX;
      const grabOffsetY = wasMini ? BTN_H / 2 : startClientY - startPosY;
      let hasMoved = false;
      let latestX = startPosX;
      let latestY = startPosY;

      const onPointerMove = (moveEv: PointerEvent) => {
        const dx = moveEv.clientX - startClientX;
        const dy = moveEv.clientY - startClientY;
        if (!hasMoved && Math.hypot(dx, dy) > 6) {
          hasMoved = true;
          setIsDraggingLauncher(true);
        }
        if (hasMoved) {
          const rect = launcherRef.current?.getBoundingClientRect();
          const elW = rect && rect.width > 40 ? rect.width : fullW;
          const elH = rect && rect.height > 24 ? rect.height : BTN_H;
          latestX = Math.min(Math.max(2, moveEv.clientX - grabOffsetX), Math.max(2, window.innerWidth - elW - 2));
          latestY = Math.min(Math.max(8, moveEv.clientY - grabOffsetY), Math.max(8, window.innerHeight - elH - 8));
          setLauncherPos({ x: latestX, y: latestY });
        }
      };

      const finishDrag = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);
        setIsDraggingLauncher(false);
        if (hasMoved) {
          justDraggedRef.current = true;
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 140);
          try {
            localStorage.setItem('phonix_studio_launcher_pos', JSON.stringify({ x: latestX, y: latestY }));
          } catch {}
        }
        scheduleIdleMini();
      };

      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    },
    [clearIdleTimer, scheduleIdleMini]
  );

  // Poll active player state
  useEffect(() => {
    const syncPlayer = () => {
      const pCtx = (window as any).__spotizPlayerContext;
      const tStore = (window as any).__spotizTimeStore?.getState?.();
      if (pCtx?.track) {
        setCurrentTrack((prev: any) => (prev?.id !== pCtx.track.id ? pCtx.track : prev));
        setIsPlaying(Boolean(pCtx.isPlaying));
      }
      if (tStore) {
        setPositionSec(Number(tStore.position || 0));
        setDurationSec(Number(tStore.duration || pCtx?.track?.duration || 210));
      }
    };
    syncPlayer();
    const interval = window.setInterval(syncPlayer, 450);
    return () => window.clearInterval(interval);
  }, []);

  // Apply playbackSpeed & preservePitch directly to all active player HTMLAudioElements
  useEffect(() => {
    const applyRate = () => {
      const audios: HTMLAudioElement[] = [];
      const primary: HTMLAudioElement | null = (window as any).__spotizAudioElement || null;
      if (primary) audios.push(primary);
      document.querySelectorAll('audio').forEach((el) => {
        if (!audios.includes(el)) audios.push(el);
      });
      audios.forEach((audio) => {
        try {
          if (Math.abs(audio.playbackRate - playbackSpeed) > 0.01) {
            audio.playbackRate = playbackSpeed;
          }
          if ('preservesPitch' in audio && (audio as any).preservesPitch !== preservePitch) {
            (audio as any).preservesPitch = preservePitch;
          } else if ('mozPreservesPitch' in audio && (audio as any).mozPreservesPitch !== preservePitch) {
            (audio as any).mozPreservesPitch = preservePitch;
          } else if ('webkitPreservesPitch' in audio && (audio as any).webkitPreservesPitch !== preservePitch) {
            (audio as any).webkitPreservesPitch = preservePitch;
          }
        } catch {}
      });
    };
    applyRate();
    const id = window.setInterval(applyRate, 600);
    return () => window.clearInterval(id);
  }, [playbackSpeed, preservePitch]);

  // Safely initialize / update Web Audio DSP graph on all active player elements
  const syncAndConnectDspGraph = useCallback(
    (fromUserGesture = false) => {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;

        // Gather all candidate audio elements (primary player + any crossfader or DOM audio elements)
        const candidateAudios: HTMLAudioElement[] = [];
        const primaryAudio: HTMLAudioElement | null = (window as any).__spotizAudioElement || null;
        if (primaryAudio) candidateAudios.push(primaryAudio);
        document.querySelectorAll('audio').forEach((el) => {
          if (!candidateAudios.includes(el)) candidateAudios.push(el);
        });

        candidateAudios.forEach((audioEl) => {
          try {
            const pCtx = (window as any).__spotizPlayerContext;
            if (!pCtx?.isMuted && audioEl.muted) {
              audioEl.muted = false;
            }
          } catch {}
        });

        // Create AudioContext on any user gesture (even before a track is loaded) so it is unlocked
        if (!audioCtxRef.current) {
          if (!fromUserGesture) return;
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          (window as any).__echoAudioCtx = ctx;

          const preamp = ctx.createGain();
          const bass = ctx.createBiquadFilter();
          bass.type = 'lowshelf';
          bass.frequency.value = 95;

          const bands = EQ_FREQUENCIES.map((freq, idx) => {
            const f = ctx.createBiquadFilter();
            f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
            f.frequency.value = freq;
            f.Q.value = 1.15;
            return f;
          });

          // True Mid/Side Stereo Widener matrix using ChannelSplitter & ChannelMerger
          let widenerIn: AudioNode | null = null;
          let widenerOut: AudioNode | null = null;
          if (ctx.createChannelSplitter && ctx.createChannelMerger) {
            const splitter = ctx.createChannelSplitter(2);
            const merger = ctx.createChannelMerger(2);
            const ll = ctx.createGain();
            const lr = ctx.createGain();
            const rl = ctx.createGain();
            const rr = ctx.createGain();

            splitter.connect(ll, 0);
            splitter.connect(rl, 1);
            ll.connect(merger, 0, 0);
            rl.connect(merger, 0, 0);

            splitter.connect(lr, 0);
            splitter.connect(rr, 1);
            lr.connect(merger, 0, 1);
            rr.connect(merger, 0, 1);

            widenerGainsRef.current = { ll, lr, rl, rr };
            widenerIn = splitter;
            widenerOut = merger;
          }

          const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
          const analyser = ctx.createAnalyser ? ctx.createAnalyser() : null;
          if (analyser) {
            analyser.fftSize = 256;
            (window as any).__echoAudioAnalyser = analyser;
          }

          // Chain: preamp -> bass -> band[0..9] -> widener -> panner -> analyser -> destination
          preamp.connect(bass);
          let prevNode: AudioNode = bass;
          bands.forEach((b) => {
            prevNode.connect(b);
            prevNode = b;
          });
          if (widenerIn && widenerOut) {
            prevNode.connect(widenerIn);
            prevNode = widenerOut;
          }
          if (panner) {
            prevNode.connect(panner);
            prevNode = panner;
          }
          if (analyser) {
            prevNode.connect(analyser);
            analyser.connect(ctx.destination);
          } else {
            prevNode.connect(ctx.destination);
          }

          preampNodeRef.current = preamp;
          bassNodeRef.current = bass;
          eqNodesRef.current = bands;
          pannerNodeRef.current = panner;
        }

        const ctx = audioCtxRef.current;
        if (!ctx) return;

        const anyPlaying = candidateAudios.some((a) => !a.paused) || isPlaying;
        if ((fromUserGesture || anyPlaying) && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        // Attach MediaElementAudioSourceNode to every eligible player audio element
        let connectedAny = false;
        candidateAudios.forEach((audioEl) => {
          if (sourceNodeMapRef.current.has(audioEl) || (audioEl as any).__echoWebAudioConnected) {
            connectedAny = true;
            return;
          }

          const src = audioEl.currentSrc || audioEl.src || '';
          const isRealTrackStream =
            Boolean(src) &&
            !src.includes('silent.wav') &&
            !src.startsWith('data:');

          const isSameOriginOrBlob =
            src.startsWith('blob:') ||
            src.startsWith('/') ||
            (typeof window !== 'undefined' && src.startsWith(window.location.origin));

          if (!audioEl.crossOrigin && !src) {
            try {
              audioEl.crossOrigin = 'anonymous';
            } catch {}
          }

          const isSafeForWebAudio =
            isRealTrackStream && (isSameOriginOrBlob || audioEl.crossOrigin === 'anonymous');

          if (isSafeForWebAudio && preconnectedCheck(audioEl)) {
            try {
              const mediaSource = ctx.createMediaElementSource(audioEl);
              sourceNodeMapRef.current.set(audioEl, mediaSource);
              if (preampNodeRef.current) {
                mediaSource.connect(preampNodeRef.current);
              }
              connectedAny = true;
              const onAudioResumeCtx = () => {
                if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
                  audioCtxRef.current.resume().catch(() => {});
                }
              };
              audioEl.addEventListener('play', onAudioResumeCtx);
              audioEl.addEventListener('playing', onAudioResumeCtx);
            } catch {}
          }
        });

        if (connectedAny && !dspGraphConnected) {
          setDspGraphConnected(true);
        }

        // Apply current DSP values immediately
        const now = ctx.currentTime || 0;
        if (preampNodeRef.current) {
          const db = dspEnabled ? preampDb : 0;
          const linearGain = Math.pow(10, db / 20);
          preampNodeRef.current.gain.setTargetAtTime(linearGain, now, 0.015);
          preampNodeRef.current.gain.value = linearGain;
        }
        if (bassNodeRef.current) {
          const bassDb = dspEnabled ? (bassBoostPct / 100) * 12 : 0;
          bassNodeRef.current.gain.setTargetAtTime(bassDb, now, 0.015);
          bassNodeRef.current.gain.value = bassDb;
        }
        eqNodesRef.current.forEach((node, idx) => {
          const targetDb = dspEnabled ? eqGains[idx] || 0 : 0;
          node.gain.setTargetAtTime(targetDb, now, 0.015);
          node.gain.value = targetDb;
        });
        if (widenerGainsRef.current) {
          const w = dspEnabled ? Math.max(0.5, Math.min(1.8, stereoWidth)) : 1.0;
          const same = (1 + w) / 2;
          const cross = (1 - w) / 2;
          widenerGainsRef.current.ll.gain.value = same;
          widenerGainsRef.current.rr.gain.value = same;
          widenerGainsRef.current.lr.gain.value = cross;
          widenerGainsRef.current.rl.gain.value = cross;
        }
      } catch {}
    },
    [dspEnabled, eqGains, preampDb, bassBoostPct, stereoWidth, isPlaying, dspGraphConnected]
  );

  // Unlock & connect Web Audio DSP graph automatically on first user tap/click anywhere or when track starts playing
  useEffect(() => {
    const onUserInteraction = () => {
      syncAndConnectDspGraph(true);
    };
    window.addEventListener('pointerdown', onUserInteraction, { passive: true });
    window.addEventListener('touchstart', onUserInteraction, { passive: true });
    window.addEventListener('keydown', onUserInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onUserInteraction);
      window.removeEventListener('touchstart', onUserInteraction);
      window.removeEventListener('keydown', onUserInteraction);
    };
  }, [syncAndConnectDspGraph]);

  // Persist DSP settings and update live filter gains whenever parameters change
  useEffect(() => {
    try {
      localStorage.setItem('echo_dsp_enabled', String(dspEnabled));
      localStorage.setItem('echo_dsp_preset', activePresetId);
      localStorage.setItem('echo_dsp_gains', JSON.stringify(eqGains));
      localStorage.setItem('echo_dsp_preamp', String(preampDb));
      localStorage.setItem('echo_dsp_bass', String(bassBoostPct));
      localStorage.setItem('echo_dsp_stereo', String(stereoWidth));
    } catch {}

    syncAndConnectDspGraph(false);
  }, [dspEnabled, activePresetId, eqGains, preampDb, bassBoostPct, stereoWidth, isPlaying, currentTrack?.id, syncAndConnectDspGraph]);

  // 8D Spatial Audio Auto-Panning oscillator
  useEffect(() => {
    if (pannerTimerRef.current) {
      window.clearInterval(pannerTimerRef.current);
      pannerTimerRef.current = null;
    }
    if (!spatial8D || !dspEnabled) {
      if (pannerNodeRef.current) {
        pannerNodeRef.current.pan.value = 0;
      }
      return;
    }
    let phase = 0;
    pannerTimerRef.current = window.setInterval(() => {
      phase += 0.06;
      if (pannerNodeRef.current) {
        pannerNodeRef.current.pan.value = Math.sin(phase) * 0.78;
      }
    }, 60);
    return () => {
      if (pannerTimerRef.current) window.clearInterval(pannerTimerRef.current);
    };
  }, [spatial8D, dspEnabled]);

  // Sleep Timer countdown & end-of-track watcher
  useEffect(() => {
    if (sleepEndOfTrack && currentTrack?.id) {
      if (!sleepTrackIdRef.current) {
        sleepTrackIdRef.current = currentTrack.id;
      } else if (sleepTrackIdRef.current !== currentTrack.id) {
        // Track finished and switched — pause immediately
        const pCtx = (window as any).__spotizPlayerContext;
        pCtx?.pause?.();
        setSleepEndOfTrack(false);
        sleepTrackIdRef.current = null;
        (window as any).__spotizUserContext?.showToast?.('Sleep Timer: Paused at end of track');
      }
    } else if (!sleepEndOfTrack) {
      sleepTrackIdRef.current = null;
    }
  }, [sleepEndOfTrack, currentTrack?.id]);

  useEffect(() => {
    if (sleepTimerRemainingSec === null) return;
    if (sleepTimerRemainingSec <= 0) {
      const pCtx = (window as any).__spotizPlayerContext;
      pCtx?.pause?.();
      setSleepTimerRemainingSec(null);
      (window as any).__spotizUserContext?.showToast?.('Sleep Timer ended — Playback paused');
      return;
    }
    const timer = window.setTimeout(() => {
      setSleepTimerRemainingSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sleepTimerRemainingSec]);

  // Inject quick-access Echo Studio buttons into Player Bar & Mobile/Desktop Navigation
  useEffect(() => {
    const onOpenEchoSuite = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab) setActiveTab(detail.tab);
      if (detail?.flowFullScreen) {
        setFlowFullScreen(true);
      } else {
        setIsOpen(true);
      }
    };
    window.addEventListener('headphonix:open_echo_suite', onOpenEchoSuite);
    (window as any).__openEchoMusicSuite = (tab: EchoSuiteTab = 'dsp') => {
      setActiveTab(tab);
      setIsOpen(true);
    };
    return () => window.removeEventListener('headphonix:open_echo_suite', onOpenEchoSuite);
  }, []);

  // Fetch Music DNA (Wikipedia Song + Artist backstory + Live Stream Codec & Offline Vault check)
  const loadMusicDna = useCallback(async (track: any) => {
    if (!track) return;
    setDnaLoading(true);
    setSongWiki(null);
    setArtistWiki(null);

    const cleanTitle = String(track.title || track.name || '')
      .replace(/\(.*?\)|\[.*?\]/g, '')
      .replace(/feat\..*$/i, '')
      .trim();
    const primaryArtist = String(track.artist || '')
      .split(',')[0]
      .split('&')[0]
      .trim();

    // 1. Check Offline IndexedDB Status
    try {
      const storage = (window as any).__spotizOfflineStorage;
      if (storage && track.id) {
        const blob = await storage.getOfflineAudioBlob(track.id);
        setOfflineStatus({
          isOfflineSaved: Boolean(blob && blob.size > 0),
          sizeBytes: blob ? blob.size : 0,
          downloading: false,
        });
      }
    } catch {}

    // 2. Detect active stream codec & bitrate
    try {
      const audios = Array.from(document.querySelectorAll('audio'));
      const activeAudio = audios.find((a) => a.currentSrc) || audios[0];
      const src = activeAudio?.currentSrc || track.streamUrl || '';
      const isFlac = src.includes('/api/lossless/') || src.includes('.flac') || src.includes('monochrome');
      const isBlob = src.startsWith('blob:');
      setStreamTelemetry({
        codec: isFlac
          ? 'FLAC Lossless (16-bit)'
          : isBlob
          ? 'Offline IndexedDB Audio Blob (AAC/MP4)'
          : 'AAC-LC High-Efficiency 320 kbps',
        kbps: isFlac ? 1411 : 320,
        sampleRate: isFlac ? '48.0 kHz / 24-bit' : '44.1 kHz / 16-bit',
        channels: '2.0 Stereo (Mid/Side Ready)',
        sourceUrl: src,
      });
    } catch {}

    // 3. Query Wikipedia API (Non-AI Encyclopedia Extraction, identical to Echo Music's Wikipedia.kt)
    const fetchWikiExtract = async (query: string): Promise<WikiSummary | null> => {
      if (!query) return null;
      try {
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&utf8=&format=json&origin=*&srlimit=1`;
        const sRes = await fetch(searchUrl, { signal: AbortSignal.timeout(4000) });
        if (!sRes.ok) return null;
        const sJson = await sRes.json();
        const firstTitle = sJson?.query?.search?.[0]?.title;
        if (!firstTitle) return null;

        const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          firstTitle.replace(/ /g, '_')
        )}`;
        const sumRes = await fetch(sumUrl, { signal: AbortSignal.timeout(4000) });
        if (!sumRes.ok) return null;
        const sumJson = await sumRes.json();
        if (sumJson?.extract) {
          return {
            title: sumJson.title || firstTitle,
            extract: sumJson.extract,
            thumbnail: sumJson.thumbnail?.source,
            pageUrl: sumJson.content_urls?.desktop?.page,
          };
        }
      } catch {}
      return null;
    };

    try {
      const [sWiki, aWiki] = await Promise.all([
        fetchWikiExtract(`${cleanTitle} ${primaryArtist} song`),
        primaryArtist ? fetchWikiExtract(`${primaryArtist} musician singer`) : Promise.resolve(null),
      ]);
      setSongWiki(sWiki);
      setArtistWiki(aWiki);
    } finally {
      setDnaLoading(false);
    }
  }, []);

  useEffect(() => {
    if ((isOpen && activeTab === 'dna') && currentTrack) {
      loadMusicDna(currentTrack);
    }
  }, [isOpen, activeTab, currentTrack?.id, loadMusicDna]);

  // Refresh Offline Vault metrics when opening Stats or DNA tab
  const refreshOfflineMetrics = useCallback(async () => {
    try {
      const storage = (window as any).__spotizOfflineStorage;
      if (storage?.getOfflineStorageMetrics) {
        const m = await storage.getOfflineStorageMetrics();
        setOfflineVaultMetrics(m || { count: 0, totalBytes: 0 });
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (isOpen && (activeTab === 'stats' || activeTab === 'dna')) {
      refreshOfflineMetrics();
    }
  }, [isOpen, activeTab, refreshOfflineMetrics]);

  // Download current track into Offline IndexedDB Vault
  const handleDownloadCurrentTrackOffline = async () => {
    if (!currentTrack) return;
    setOfflineStatus((prev) => ({ ...prev, downloading: true }));
    try {
      const uCtx = (window as any).__spotizUserContext;
      if (uCtx?.downloadTrack) {
        const ok = await uCtx.downloadTrack(currentTrack);
        if (ok) {
          const storage = (window as any).__spotizOfflineStorage;
          const blob = await storage?.getOfflineAudioBlob?.(currentTrack.id);
          setOfflineStatus({
            isOfflineSaved: true,
            sizeBytes: blob?.size || 3850000,
            downloading: false,
          });
          refreshOfflineMetrics();
          uCtx?.showToast?.(`Downloaded "${currentTrack.title}" for zero-data offline playback`);
          return;
        }
      }
    } catch {}
    setOfflineStatus((prev) => ({ ...prev, downloading: false }));
  };

  // Build Music Flow Personalized Queue using Local Taste Engine + Offline Downloaded Songs fallback
  const loadMusicFlowFeed = useCallback(async () => {
    setFlowLoading(true);
    try {
      const seen = new Set<string>();
      const list: any[] = [];
      const addUnique = (t: any) => {
        if (!t || !t.id || seen.has(t.id)) return;
        seen.add(t.id);
        list.push(t);
      };

      // 1. Include currently playing track first if available
      const pCtx = (window as any).__spotizPlayerContext;
      if (pCtx?.track) addUnique(pCtx.track);

      // 2. Include Offline Downloaded Songs from IndexedDB so Music Flow works 100% offline too!
      const storage = (window as any).__spotizOfflineStorage;
      if (storage?.getAllOfflineTracks) {
        const offlineTracks = await storage.getAllOfflineTracks();
        if (Array.isArray(offlineTracks)) {
          offlineTracks.forEach(addUnique);
        }
      }

      // 3. Extract user's top artists & recent history from LocalStorage (Echo Local Taste Engine)
      let topArtistQuery = 'Trending Hindi & Punjabi Hits';
      try {
        const rawHist = localStorage.getItem('spotify_recent_history');
        if (rawHist) {
          const parsed = JSON.parse(rawHist);
          if (Array.isArray(parsed)) {
            parsed.slice(0, 10).forEach((item: any) => addUnique(item?.track || item));
            const firstArtist = parsed[0]?.track?.artist || parsed[0]?.artist;
            if (firstArtist) {
              topArtistQuery = `${String(firstArtist).split(',')[0].trim()} Top Songs`;
            }
          }
        }
      } catch {}

      // 4. If online, fetch fresh tracks aligned with Local Taste Engine
      if (navigator.onLine) {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(topArtistQuery)}`);
          if (res.ok) {
            const json = await res.json();
            const songs = json?.data?.songs || json?.songs || [];
            songs.forEach(addUnique);
          }
        } catch {}
      }

      if (list.length > 0) {
        setFlowQueue(list);
        setFlowIndex(0);
      }
    } finally {
      setFlowLoading(false);
    }
  }, []);

  useEffect(() => {
    if ((isOpen && activeTab === 'flow') || flowFullScreen) {
      if (flowQueue.length === 0) {
        loadMusicFlowFeed();
      }
    }
  }, [isOpen, activeTab, flowFullScreen, flowQueue.length, loadMusicFlowFeed]);

  // Play track when scrolling through Music Flow
  const playFlowIndex = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0 || nextIdx >= flowQueue.length) return;
      const pCtx = (window as any).__spotizPlayerContext;
      if (!savedQueueBeforeFlowRef.current && pCtx?.track) {
        savedQueueBeforeFlowRef.current = {
          track: pCtx.track,
          queue: Array.isArray(pCtx.queue) ? [...pCtx.queue] : [pCtx.track],
        };
      }
      setFlowIndex(nextIdx);
      const targetTrack = flowQueue[nextIdx];
      if (targetTrack && pCtx?.playTrack) {
        pCtx.playTrack(targetTrack, flowQueue.slice(nextIdx));
      }
    },
    [flowQueue]
  );

  // Load synced lyrics for active Music Flow track
  const activeFlowTrack = flowQueue[flowIndex] || currentTrack;
  useEffect(() => {
    if (!flowShowLyrics || !activeFlowTrack?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({
          title: String(activeFlowTrack.title || ''),
          artist: String(activeFlowTrack.artist || ''),
          duration: String(activeFlowTrack.duration || 210),
        });
        const res = await fetch(`/api/lyrics/${encodeURIComponent(activeFlowTrack.id)}?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const lines = json?.data?.lines || json?.lines || [];
        if (!cancelled && Array.isArray(lines)) {
          setFlowLyricsLines(
            lines.map((l: any) => ({
              time: Number(l.startTimeMs ? l.startTimeMs / 1000 : l.time || 0),
              text: String(l.words || l.text || ''),
            }))
          );
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [flowShowLyrics, activeFlowTrack?.id, activeFlowTrack?.title, activeFlowTrack?.artist, activeFlowTrack?.duration]);

  // Compute Echo Stats from local history & interactions
  const echoStats = useMemo(() => {
    let historyItems: any[] = [];
    let interactionStats: any = {};
    let likedIds: string[] = [];
    try {
      const rawH = localStorage.getItem('spotify_recent_history');
      if (rawH) historyItems = JSON.parse(rawH) || [];
      const rawI = localStorage.getItem('spotify_interaction_stats');
      if (rawI) interactionStats = JSON.parse(rawI) || {};
      const rawL = localStorage.getItem('spotify_liked_tracks');
      if (rawL) likedIds = JSON.parse(rawL) || [];
    } catch {}

    const trackPlayCounts: Record<string, { track: any; count: number }> = {};
    const artistPlayCounts: Record<string, { name: string; image: string; count: number }> = {};
    let totalSeconds = 0;

    historyItems.forEach((entry: any) => {
      const t = entry?.track || entry;
      if (!t || !t.id) return;
      const plays = Math.max(1, Number(interactionStats?.trackPlays?.[t.id] || 1));
      if (!trackPlayCounts[t.id]) {
        trackPlayCounts[t.id] = { track: t, count: plays };
        totalSeconds += (Number(t.duration) || 210) * plays;
      }
      const primaryArtist = String(t.artist || 'Unknown Artist')
        .split(',')[0]
        .trim();
      const artImg = t.images?.medium || t.images?.large || t.images?.small || '';
      if (!artistPlayCounts[primaryArtist]) {
        artistPlayCounts[primaryArtist] = { name: primaryArtist, image: artImg, count: 0 };
      }
      artistPlayCounts[primaryArtist].count += plays;
    });

    const topTracks = Object.values(trackPlayCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const topArtists = Object.values(artistPlayCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalMinutes: Math.max(1, Math.round(totalSeconds / 60)),
      uniqueSongs: Object.keys(trackPlayCounts).length,
      uniqueArtists: Object.keys(artistPlayCounts).length,
      likedCount: likedIds.length,
      topTracks,
      topArtists,
    };
  }, [isOpen, activeTab, currentTrack?.id]);

  // Apply EQ Preset
  const handleSelectPreset = (preset: EQPreset) => {
    syncAndConnectDspGraph(true);
    setActivePresetId(preset.id);
    setEqGains([...preset.gains]);
    setPreampDb(preset.preamp);
    setBassBoostPct(preset.bassBoost);
    setStereoWidth(preset.stereoWidth);
  };

  // Export & Import Local Backup JSON (Echo Music BackupAndRestore.kt equivalent)
  const handleExportBackup = () => {
    try {
      const backup = {
        app: 'HeadPhonix Echo Suite',
        exportedAt: new Date().toISOString(),
        playlists: JSON.parse(localStorage.getItem('spotify_user_playlists') || '[]'),
        guestPlaylists: JSON.parse(localStorage.getItem('spotiz_guest_playlists') || '[]'),
        likedTracks: JSON.parse(localStorage.getItem('spotify_liked_tracks') || '[]'),
        followedArtists: JSON.parse(localStorage.getItem('spotify_followed_artists') || '[]'),
        recentHistory: JSON.parse(localStorage.getItem('spotify_recent_history') || '[]'),
        dspProfile: {
          preset: activePresetId,
          gains: eqGains,
          preamp: preampDb,
          bassBoost: bassBoostPct,
          stereoWidth,
        },
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `headphonix-echo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      (window as any).__spotizUserContext?.showToast?.('Library & DSP Backup exported!');
    } catch {}
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (Array.isArray(data.playlists)) {
          localStorage.setItem('spotify_user_playlists', JSON.stringify(data.playlists));
        }
        if (Array.isArray(data.likedTracks)) {
          localStorage.setItem('spotify_liked_tracks', JSON.stringify(data.likedTracks));
        }
        if (data.dspProfile?.gains && Array.isArray(data.dspProfile.gains)) {
          setEqGains(data.dspProfile.gains);
          setActivePresetId(data.dspProfile.preset || 'custom');
        }
        (window as any).__spotizUserContext?.showToast?.('Backup restored successfully! Reloading library...');
        setTimeout(() => window.location.reload(), 900);
      } catch {
        (window as any).__spotizUserContext?.showToast?.('Invalid backup file format');
      }
    };
    reader.readAsText(file);
  };

  // Generate SVG path for the 10-band EQ curve
  const eqSvgPath = useMemo(() => {
    const width = 360;
    const height = 84;
    const midY = height / 2;
    const pts = eqGains.map((g, i) => {
      const x = (i / (eqGains.length - 1)) * (width - 24) + 12;
      const y = midY - (g / 12) * (midY - 10);
      return [x, y];
    });
    if (pts.length === 0) return '';
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2;
      const yc = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q ${pts[i][0]} ${pts[i][1]}, ${xc} ${yc}`;
    }
    const last = pts[pts.length - 1];
    d += ` T ${last[0]} ${last[1]}`;
    return d;
  }, [eqGains]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const trackArtwork =
    currentTrack?.artworkUrl ||
    currentTrack?.images?.large ||
    currentTrack?.images?.medium ||
    currentTrack?.images?.small ||
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80';

  const flowArtwork =
    activeFlowTrack?.artworkUrl ||
    activeFlowTrack?.images?.large ||
    activeFlowTrack?.images?.medium ||
    activeFlowTrack?.images?.small ||
    trackArtwork;

  const isFlowTrackLiked = useMemo(() => {
    if (!activeFlowTrack?.id) return false;
    try {
      return Boolean((window as any).__spotizUserContext?.isTrackLiked?.(activeFlowTrack.id));
    } catch {
      return false;
    }
  }, [activeFlowTrack?.id, heartBurst]);

  return (
    <>
      {/* Floating Draggable "Phonix Studio" Pill — 3s Idle Auto-Dock (Left/Right Boundary) & Center Stay */}
      <div
        ref={launcherRef}
        id="echo-studio-floating-launcher"
        data-mini={isLauncherMini ? 'true' : 'false'}
        data-dock={dockSide}
        onPointerDown={handleLauncherPointerDown}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse' && isMiniRef.current && Date.now() - lastMiniAtRef.current > 650) {
            wakeLauncher();
          }
        }}
        style={{
          left: `${Math.round(launcherPos.x)}px`,
          top: `${Math.round(launcherPos.y)}px`,
          touchAction: 'none',
          opacity: isLauncherMini ? (dockSide === 'center' ? 0.48 : 0.42) : 1,
          transition: isDraggingLauncher
            ? 'none'
            : 'left 380ms cubic-bezier(0.22, 1, 0.36, 1), top 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 380ms ease',
        }}
        className={`fixed z-[84] flex items-center gap-1.5 select-none ${
          isDraggingLauncher ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {sleepTimerRemainingSec !== null && !isLauncherMini && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (justDraggedRef.current) return;
              setActiveTab('dsp');
              setIsOpen(true);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#12141d]/95 backdrop-blur-xl border border-white/20 text-white text-[11px] font-mono font-bold shadow-lg hover:bg-white/15 transition-all cursor-pointer"
            title="Active Sleep Timer"
          >
            <Clock className="w-3.5 h-3.5 text-white animate-pulse" />
            <span>{formatTimer(sleepTimerRemainingSec)}</span>
          </button>
        )}

        <button
          type="button"
          id="echo-studio-open-btn"
          onClick={() => {
            if (justDraggedRef.current) return;
            syncAndConnectDspGraph(true);
            wakeLauncher();
            setIsOpen(true);
          }}
          className={`group flex items-center justify-center bg-[#12141d]/95 hover:bg-[#191c28] backdrop-blur-2xl border border-white/20 hover:border-white/40 text-white shadow-[0_10px_30px_rgba(0,0,0,0.75)] transition-all duration-300 ${
            isDraggingLauncher ? 'scale-105 cursor-grabbing' : 'hover:scale-105 active:scale-95 cursor-pointer'
          } ${
            isLauncherMini
              ? dockSide === 'left'
                ? 'w-10 h-10 p-0 rounded-r-full rounded-l-xl'
                : dockSide === 'right'
                ? 'w-10 h-10 p-0 rounded-l-full rounded-r-xl'
                : 'w-10 h-10 p-0 rounded-full'
              : 'py-2 px-3.5 rounded-full'
          }`}
          title="Open Phonix Studio (Drag anywhere to reposition)"
        >
          <span
            className={`rounded-full bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black flex items-center justify-center shadow-sm flex-shrink-0 transition-all duration-300 ${
              isLauncherMini ? 'w-6 h-6' : 'w-6 h-6'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
          <span
            className={`text-xs font-extrabold tracking-tight text-white whitespace-nowrap overflow-hidden transition-all duration-300 ${
              isLauncherMini ? 'max-w-0 opacity-0 ml-0' : 'max-w-[120px] opacity-100 ml-2'
            }`}
          >
            Phonix Studio
          </span>
          {!isLauncherMini && (playbackSpeed !== 1 || activePresetId !== 'flat' || spatial8D) && (
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping ml-1.5 flex-shrink-0" />
          )}
        </button>
      </div>

      {/* Full-Screen Vertical Swipe "Music Flow" Experience (Echo Music FlowScreen) */}
      <AnimatePresence>
      {flowFullScreen && activeFlowTrack && (
        <motion.div
          key="echo-music-flow-fullscreen"
          id="echo-music-flow-fullscreen"
          initial={{ opacity: 0, y: '100%', scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: '100%', scale: 0.96 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[120] bg-black text-white flex flex-col justify-between overflow-hidden select-none will-change-transform"
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartYRef.current === null) return;
            const deltaY = (e.changedTouches[0]?.clientY ?? 0) - touchStartYRef.current;
            touchStartYRef.current = null;
            if (deltaY < -55 && flowIndex < flowQueue.length - 1) {
              playFlowIndex(flowIndex + 1);
            } else if (deltaY > 55 && flowIndex > 0) {
              playFlowIndex(flowIndex - 1);
            }
          }}
        >
          {/* Blurred Ambient Backdrop */}
          <img
            src={flowArtwork}
            alt=""
            className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-45 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/35 to-black/90 pointer-events-none" />

          {/* Top Bar */}
          <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-4 pb-2">
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-xs font-extrabold tracking-wide text-white flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-white fill-white" />
                Echo Music Flow
              </span>
              <span className="text-xs text-neutral-300 font-mono">
                {flowIndex + 1} / {Math.max(1, flowQueue.length)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {savedQueueBeforeFlowRef.current && (
                <button
                  type="button"
                  onClick={() => {
                    const prev = savedQueueBeforeFlowRef.current;
                    if (prev) {
                      (window as any).__spotizPlayerContext?.playTrack?.(prev.track, prev.queue);
                      savedQueueBeforeFlowRef.current = null;
                      (window as any).__spotizUserContext?.showToast?.('Restored previous queue');
                    }
                    setFlowFullScreen(false);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Restore Queue</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlowFullScreen(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer"
                aria-label="Close Music Flow"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center Artwork / Double-Tap Heart Burst / Live Synced Lyrics Overlay */}
          <div
            className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 cursor-pointer"
            onClick={() => {
              const now = Date.now();
              if (now - lastTapTimeRef.current < 280) {
                // Double tap -> Like + Heart Burst!
                (window as any).__spotizUserContext?.toggleLikeTrack?.(activeFlowTrack);
                setHeartBurst(true);
                setTimeout(() => setHeartBurst(false), 800);
              } else {
                (window as any).__spotizPlayerContext?.togglePlay?.();
              }
              lastTapTimeRef.current = now;
            }}
          >
            <div className="relative w-64 h-64 sm:w-80 sm:h-80 rounded-3xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.85)] border border-white/20 group">
              <img src={flowArtwork} alt={activeFlowTrack.title} className="w-full h-full object-cover" />

              {/* Translucent Play icon when paused (Echo Music Flow rule) */}
              {!isPlaying && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md border border-white/40 flex items-center justify-center text-white">
                    <Play className="w-8 h-8 fill-white ml-1" />
                  </div>
                </div>
              )}

              {/* Double-tap Heart Burst */}
              {heartBurst && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none animate-ping">
                  <Heart className="w-24 h-24 text-white fill-white drop-shadow-[0_0_25px_rgba(255,255,255,0.9)]" />
                </div>
              )}

              {/* Live Synced Lyrics Overlay inside Flow Card */}
              {flowShowLyrics && (
                <div className="absolute inset-0 bg-black/75 backdrop-blur-md p-5 flex flex-col justify-center overflow-y-auto text-center space-y-2.5">
                  {flowLyricsLines.length > 0 ? (
                    flowLyricsLines.slice(0, 12).map((line, i) => {
                      const isCurrent =
                        positionSec >= line.time &&
                        (i === flowLyricsLines.length - 1 || positionSec < flowLyricsLines[i + 1]?.time);
                      return (
                        <p
                          key={i}
                          className={`transition-all ${
                            isCurrent ? 'text-white font-extrabold text-base scale-105' : 'text-white/45 text-xs'
                          }`}
                        >
                          {line.text}
                        </p>
                      );
                    })
                  ) : (
                    <p className="text-xs text-neutral-300">Tap lyrics button or enjoy instrumental vibe</p>
                  )}
                </div>
              )}
            </div>

            <p className="text-[11px] text-neutral-400 mt-3">
              Tap artwork to Play/Pause • Double-tap to Like • Swipe Up/Down for Next/Prev
            </p>
          </div>

          {/* Bottom Track Info, Taste Feedback & Vertical Navigation Controls */}
          <div className="relative z-10 px-5 sm:px-8 pb-7 pt-3 max-w-xl mx-auto w-full space-y-4">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl sm:text-2xl font-black text-white truncate">{activeFlowTrack.title}</h2>
                <p className="text-sm text-neutral-300 truncate mt-0.5">{activeFlowTrack.artist}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    (window as any).__spotizUserContext?.toggleLikeTrack?.(activeFlowTrack);
                    setHeartBurst((v) => !v);
                  }}
                  className={`w-10 h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
                    isFlowTrackLiked
                      ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                  title="Like Song"
                >
                  <Heart className={`w-5 h-5 ${isFlowTrackLiked ? 'fill-black' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setFlowShowLyrics((v) => !v)}
                  className={`px-3.5 h-10 rounded-full border text-xs font-bold transition-all cursor-pointer ${
                    flowShowLyrics
                      ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                >
                  Lyrics
                </button>
              </div>
            </div>

            {/* Progress Seekbar */}
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={Math.max(1, durationSec)}
                value={Math.min(durationSec, positionSec)}
                onChange={(e) => (window as any).__spotizPlayerContext?.seek?.(Number(e.target.value))}
                className="w-full accent-white h-1 bg-white/20 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-neutral-400">
                <span>{formatTimer(Math.floor(positionSec))}</span>
                <span>{formatTimer(Math.floor(durationSec))}</span>
              </div>
            </div>

            {/* Flow Actions: Transport & Taste Engine Feedback (Mobile & Desktop Responsive) */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              <div className="flex items-center justify-center gap-4 order-1 sm:order-2">
                <button
                  type="button"
                  disabled={flowIndex <= 0}
                  onClick={() => playFlowIndex(flowIndex - 1)}
                  className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/15 flex items-center justify-center text-white cursor-pointer"
                  title="Previous Flow Song"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => (window as any).__spotizPlayerContext?.togglePlay?.()}
                  className="w-14 h-14 rounded-full bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black flex items-center justify-center shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-6 h-6 fill-black" /> : <Play className="w-6 h-6 fill-black ml-0.5" />}
                </button>

                <button
                  type="button"
                  disabled={flowIndex >= flowQueue.length - 1}
                  onClick={() => playFlowIndex(flowIndex + 1)}
                  className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/15 flex items-center justify-center text-white cursor-pointer"
                  title="Next Flow Song"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:contents gap-2.5 w-full sm:w-auto order-2 sm:order-none">
                <button
                  type="button"
                  onClick={() => {
                    (window as any).__spotizUserContext?.showToast?.('Taste Engine: Less like this noted');
                    if (flowIndex < flowQueue.length - 1) playFlowIndex(flowIndex + 1);
                  }}
                  className="sm:order-1 px-3.5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-neutral-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ThumbsDown className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Less like this</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    (window as any).__spotizUserContext?.showToast?.('Taste Engine: Boosted similar tracks');
                  }}
                  className="sm:order-3 px-3.5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>More like this</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Main Phonix Studio Modal */}
      <AnimatePresence>
      {isOpen && (
        <motion.div
          key="echo-music-suite-modal-backdrop"
          id="echo-music-suite-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md select-none"
        >
          <motion.div
            key="echo-music-suite-modal-sheet"
            initial={{ opacity: 0, y: 56, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 56, scale: 0.96 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-3xl max-h-[92dvh] sm:max-h-[86vh] bg-[#11131a] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl shadow-[0_25px_70px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden text-white will-change-transform"
          >
            {/* Mobile Bottom-Sheet Pull Handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 bg-[#151822]/90">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex items-start sm:items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-4 border-b border-white/10 bg-[#151822]/90">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black flex items-center justify-center shadow flex-shrink-0">
                  <Sliders className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-base sm:text-lg font-black tracking-tight text-white leading-tight">
                      Phonix Studio
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white whitespace-nowrap">
                      {dspEnabled ? 'Pure DSP Active' : 'DSP Bypassed'}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-neutral-400 leading-snug mt-0.5">
                    10-Band Parametric EQ, Music DNA, Vertical Flow & Listening Stats
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-neutral-300 hover:text-white transition-colors cursor-pointer flex-shrink-0"
                aria-label="Close Phonix Studio"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Navigation Tabs — Zero Truncation on Mobile & Desktop */}
            <div className="grid grid-cols-4 gap-1.5 p-2 sm:p-2.5 bg-[#0d0f15] border-b border-white/10">
              {[
                { id: 'dsp', mobileLabel: 'DSP & EQ', fullLabel: 'Audio DSP & EQ', icon: Sliders },
                { id: 'dna', mobileLabel: 'Music DNA', fullLabel: 'Music DNA & Info', icon: Dna },
                { id: 'flow', mobileLabel: 'Music Flow', fullLabel: 'Music Flow', icon: Flame },
                { id: 'stats', mobileLabel: 'Stats', fullLabel: 'Stats & Backup', icon: BarChart3 },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      syncAndConnectDspGraph(true);
                      setActiveTab(t.id as EchoSuiteTab);
                    }}
                    className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1 sm:py-2.5 sm:px-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black shadow-md'
                        : 'text-neutral-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                    <span className="sm:hidden leading-tight text-center whitespace-nowrap">{t.mobileLabel}</span>
                    <span className="hidden sm:inline leading-tight text-center whitespace-nowrap">{t.fullLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Body Content */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 pb-8 sm:pb-6 space-y-4 sm:space-y-5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 10, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.99 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* TAB 1: ECHO AUDIO DSP & 10-BAND EQUALIZER */}
                  {activeTab === 'dsp' && (
                    <div className="space-y-4 sm:space-y-5">
                      {/* Top Master Toggle & Reset Bar */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs sm:text-sm font-extrabold text-white">
                              10-Band Biquad Parametric Equalizer
                            </p>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                dspEnabled
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                                  : 'bg-white/5 text-neutral-400 border-white/10'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  dspEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-500'
                                }`}
                              />
                              {dspEnabled ? 'Live Audio DSP' : 'Bypassed'}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-400 leading-snug">
                            Drag any frequency bar vertically to boost or cut (-12 dB to +12 dB). Double-tap a band to reset to 0 dB.
                          </p>
                        </div>

                        <div className="flex items-center gap-2 self-stretch sm:self-center">
                          <button
                            type="button"
                            onClick={() => {
                              syncAndConnectDspGraph(true);
                              setDspEnabled((v) => !v);
                            }}
                            className={`flex-1 sm:flex-initial px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs font-extrabold transition-all cursor-pointer border text-center ${
                              dspEnabled
                                ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white shadow'
                                : 'bg-white/5 text-neutral-300 border-white/15'
                            }`}
                          >
                            {dspEnabled ? 'DSP Engine ON' : 'Turn DSP ON'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectPreset(ECHO_EQ_PRESETS[0])}
                            className="px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                          >
                            Reset Flat
                          </button>
                        </div>
                      </div>

                      {/* Preset Pills */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between px-0.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                            Acoustic Presets
                          </span>
                          <span className="text-[11px] font-mono text-neutral-400">
                            Active:{' '}
                            <strong className="text-white">
                              {ECHO_EQ_PRESETS.find((p) => p.id === activePresetId)?.name || 'Custom Tuning'}
                            </strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                          {ECHO_EQ_PRESETS.map((preset) => {
                            const isSelected = activePresetId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => handleSelectPreset(preset)}
                                className={`px-3.5 py-2 sm:py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                                  isSelected
                                    ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white shadow'
                                    : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                                }`}
                              >
                                {preset.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* SVG Frequency Response Spline Curve + Custom Touch-Engineered 10-Band Vertical Faders */}
                      <div className="bg-[#0b0d13] border border-white/10 rounded-2xl p-3 sm:p-4 space-y-3.5">
                        <div className="relative h-20 w-full overflow-hidden rounded-xl bg-white/[0.02] border border-white/5">
                          <svg viewBox="0 0 360 84" preserveAspectRatio="none" className="w-full h-full">
                            <line
                              x1="0"
                              y1="42"
                              x2="360"
                              y2="42"
                              stroke="rgba(255,255,255,0.14)"
                              strokeDasharray="4 4"
                            />
                            <path
                              d={eqSvgPath}
                              fill="none"
                              stroke={dspEnabled ? '#ffffff' : 'rgba(255,255,255,0.35)'}
                              strokeWidth="2.5"
                              strokeLinecap="round"
                            />
                          </svg>
                          <div className="absolute top-2 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                            <span className="text-[10px] font-mono text-neutral-400">
                              Sub: +{Math.round((bassBoostPct / 100) * 12)} dB • Width: {Math.round(stereoWidth * 100)}%
                            </span>
                            <span className="text-[10px] font-mono text-neutral-300">
                              Preamp: {preampDb > 0 ? `+${preampDb}` : preampDb} dB
                            </span>
                          </div>
                        </div>

                        {/* 10 Custom Touch-Captured Vertical Band Faders — Zero Rotated Input Overlap */}
                        <div className="grid grid-cols-10 gap-1 sm:gap-2 pt-1 select-none">
                          {eqGains.map((gain, idx) => {
                            // Normalized 0..1 where 0 is -12dB (bottom), 0.5 is 0dB (center), 1 is +12dB (top)
                            const norm = Math.max(0, Math.min(1, (gain + 12) / 24));
                            const thumbTopPct = (1 - norm) * 100;
                            const fillTopPct = gain >= 0 ? (1 - norm) * 100 : 50;
                            const fillHeightPct = Math.abs(norm - 0.5) * 100;

                            const updateGainFromClientY = (clientY: number, trackEl: HTMLElement) => {
                              const rect = trackEl.getBoundingClientRect();
                              if (!rect.height) return;
                              const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
                              const rawDb = ratio * 24 - 12;
                              const steppedDb = Math.max(-12, Math.min(12, Math.round(rawDb * 2) / 2));
                              syncAndConnectDspGraph(true);
                              if (!dspEnabled) setDspEnabled(true);
                              setActivePresetId('custom');
                              setEqGains((prev) => prev.map((g, i) => (i === idx ? steppedDb : g)));
                            };

                            return (
                              <div key={EQ_FREQUENCIES[idx]} className="flex flex-col items-center">
                                <span
                                  className={`text-[10px] font-mono font-bold tabular-nums leading-none mb-1.5 ${
                                    Math.abs(gain) > 0.1 ? 'text-white' : 'text-neutral-500'
                                  }`}
                                >
                                  {gain > 0 ? `+${gain.toFixed(0)}` : gain.toFixed(0)}
                                </span>

                                {/* Vertical Touch Fader Track */}
                                <div
                                  role="slider"
                                  aria-label={`${EQ_LABELS[idx]} Hz EQ Band`}
                                  aria-valuemin={-12}
                                  aria-valuemax={12}
                                  aria-valuenow={gain}
                                  tabIndex={0}
                                  style={{ touchAction: 'none' }}
                                  onDoubleClick={() => {
                                    syncAndConnectDspGraph(true);
                                    setActivePresetId('custom');
                                    setEqGains((prev) => prev.map((g, i) => (i === idx ? 0 : g)));
                                  }}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    try {
                                      e.currentTarget.setPointerCapture(e.pointerId);
                                    } catch {}
                                    updateGainFromClientY(e.clientY, e.currentTarget);
                                  }}
                                  onPointerMove={(e) => {
                                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                                    e.stopPropagation();
                                    updateGainFromClientY(e.clientY, e.currentTarget);
                                  }}
                                  onPointerUp={(e) => {
                                    try {
                                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                        e.currentTarget.releasePointerCapture(e.pointerId);
                                      }
                                    } catch {}
                                  }}
                                  className="relative w-full h-32 sm:h-36 flex items-center justify-center cursor-ns-resize py-1 group"
                                >
                                  {/* Background Groove */}
                                  <div className="relative w-1.5 sm:w-2 h-full rounded-full bg-white/10 overflow-hidden">
                                    {/* Center 0 dB Tick Line */}
                                    <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-white/30" />

                                    {/* Bipolar Active Fill from Center 0 dB */}
                                    <div
                                      style={{
                                        top: `${fillTopPct}%`,
                                        height: `${Math.max(2, fillHeightPct)}%`,
                                      }}
                                      className={`absolute left-0 right-0 rounded-full transition-colors ${
                                        dspEnabled ? 'bg-white' : 'bg-white/40'
                                      }`}
                                    />
                                  </div>

                                  {/* Draggable Thumb Handle */}
                                  <div
                                    style={{ top: `calc(${thumbTopPct}% - 7px)` }}
                                    className={`absolute w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 transition-transform group-active:scale-125 shadow-[0_2px_8px_rgba(0,0,0,0.8)] pointer-events-none ${
                                      dspEnabled
                                        ? 'bg-white border-black'
                                        : 'bg-neutral-400 border-neutral-800'
                                    }`}
                                  />
                                </div>

                                <span className="text-[10px] font-mono text-neutral-400 leading-none mt-1.5">
                                  {EQ_LABELS[idx]}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Spatial Stereo Widener, Sub-Bass & Speed / Pitch Studio */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                        <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white flex items-center gap-1.5">
                              <Volume2 className="w-4 h-4 text-white flex-shrink-0" />
                              <span>Sub-Bass & Spatial Stereo</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                syncAndConnectDspGraph(true);
                                if (!dspEnabled) setDspEnabled(true);
                                setSpatial8D((v) => !v);
                              }}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                                spatial8D
                                  ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white'
                                  : 'bg-white/5 text-neutral-300 border-white/15'
                              }`}
                            >
                              {spatial8D ? '8D Spatial ON' : '8D Spatial OFF'}
                            </button>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-neutral-300">Sub-Bass Punch (95 Hz)</span>
                              <span className="font-mono font-bold text-white">
                                {bassBoostPct}% (+{((bassBoostPct / 100) * 12).toFixed(1)} dB)
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={bassBoostPct}
                              onPointerDown={() => syncAndConnectDspGraph(true)}
                              onChange={(e) => {
                                syncAndConnectDspGraph(true);
                                if (!dspEnabled) setDspEnabled(true);
                                setActivePresetId('custom');
                                setBassBoostPct(Number(e.target.value));
                              }}
                              className="w-full accent-white h-2 bg-white/15 rounded-lg cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-neutral-300">Stereo Width (Mid/Side)</span>
                              <span className="font-mono font-bold text-white">
                                {Math.round(stereoWidth * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.8}
                              max={1.6}
                              step={0.05}
                              value={stereoWidth}
                              onPointerDown={() => syncAndConnectDspGraph(true)}
                              onChange={(e) => {
                                syncAndConnectDspGraph(true);
                                if (!dspEnabled) setDspEnabled(true);
                                setActivePresetId('custom');
                                setStereoWidth(Number(e.target.value));
                              }}
                              className="w-full accent-white h-2 bg-white/15 rounded-lg cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-neutral-300">Preamp Gain</span>
                              <span className="font-mono font-bold text-white">
                                {preampDb > 0 ? `+${preampDb}` : preampDb} dB
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-6}
                              max={6}
                              step={0.5}
                              value={preampDb}
                              onPointerDown={() => syncAndConnectDspGraph(true)}
                              onChange={(e) => {
                                syncAndConnectDspGraph(true);
                                if (!dspEnabled) setDspEnabled(true);
                                setActivePresetId('custom');
                                setPreampDb(Number(e.target.value));
                              }}
                              className="w-full accent-white h-2 bg-white/15 rounded-lg cursor-pointer"
                            />
                          </div>
                        </div>

                        {/* Speed & Pitch Studio */}
                        <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3.5 flex flex-col justify-between">
                          <div className="space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                                <Gauge className="w-4 h-4 text-white flex-shrink-0" />
                                <span>Speed & Pitch FX</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreservePitch((v) => !v)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                                  !preservePitch
                                    ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white'
                                    : 'bg-white/5 text-neutral-300 border-white/15'
                                }`}
                                title="When Tape Pitch is ON, slowing down also lowers vocal pitch (Slowed + Reverb style)"
                              >
                                {!preservePitch ? 'Tape Pitch ON' : 'Natural Pitch'}
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center text-xs">
                                <span className="text-neutral-300">Playback Speed</span>
                                <span className="font-mono font-bold text-white">{playbackSpeed.toFixed(2)}x</span>
                              </div>
                              <input
                                type="range"
                                min={0.5}
                                max={1.75}
                                step={0.05}
                                value={playbackSpeed}
                                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                                className="w-full accent-white h-2 bg-white/15 rounded-lg cursor-pointer"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 pt-1">
                            {[
                              { label: '0.85x Slowed', speed: 0.85, pitch: false },
                              { label: '1.0x Normal', speed: 1.0, pitch: true },
                              { label: '1.15x Nightcore', speed: 1.15, pitch: false },
                              { label: '1.25x Fast', speed: 1.25, pitch: true },
                            ].map((mode) => (
                              <button
                                key={mode.label}
                                type="button"
                                onClick={() => {
                                  setPlaybackSpeed(mode.speed);
                                  setPreservePitch(mode.pitch);
                                }}
                                className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer text-center whitespace-nowrap ${
                                  Math.abs(playbackSpeed - mode.speed) < 0.02 && preservePitch === mode.pitch
                                    ? 'bg-white text-black border-white shadow'
                                    : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                                }`}
                              >
                                {mode.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Crossfade Transitions (0-12s) */}
                      <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                        <div className="flex items-start sm:items-center justify-between gap-3">
                          <div className="flex items-start sm:items-center gap-2.5">
                            <Activity className="w-4 h-4 text-white flex-shrink-0 mt-0.5 sm:mt-0" />
                            <div>
                              <p className="text-xs font-bold text-white">Crossfade Transitions</p>
                              <p className="text-[11px] text-neutral-400 leading-snug">
                                Smoothly blend the end of one song into the start of the next
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 font-mono text-xs font-bold text-white flex-shrink-0">
                            {crossfadeSeconds === 0 ? 'Off' : `${crossfadeSeconds}s`}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <input
                            type="range"
                            min={0}
                            max={12}
                            step={1}
                            value={crossfadeSeconds}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => handleCrossfadeChange(Number(e.target.value))}
                            aria-label="Crossfade duration in seconds"
                            className="w-full accent-white h-2 bg-white/15 rounded-lg cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-neutral-500 font-mono px-0.5">
                            <span>0s (Off)</span>
                            <span>3s</span>
                            <span>6s</span>
                            <span>9s</span>
                            <span>12s</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-5 gap-1.5 pt-0.5">
                          {[0, 3, 5, 8, 12].map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => handleCrossfadeChange(sec)}
                              className={`py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer text-center ${
                                crossfadeSeconds === sec
                                  ? 'bg-white text-black border-white shadow'
                                  : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              {sec === 0 ? 'Off' : `${sec}s`}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Smart Sleep Timer */}
                      <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5">
                            <Clock className="w-4 h-4 text-white flex-shrink-0 mt-0.5" />
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-bold text-white">Smart Sleep Timer</p>
                                {sleepTimerRemainingSec !== null && (
                                  <span className="px-2 py-0.5 rounded-full bg-white/15 font-mono text-[10px] font-bold text-white">
                                    {formatTimer(sleepTimerRemainingSec)} left
                                  </span>
                                )}
                                {sleepEndOfTrack && (
                                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold text-white">
                                    Pauses after song
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-neutral-400 leading-snug mt-0.5">
                                Automatically pauses playback when your timer completes
                              </p>
                            </div>
                          </div>

                          {(sleepTimerRemainingSec !== null || sleepEndOfTrack) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSleepTimerRemainingSec(null);
                                setSleepEndOfTrack(false);
                              }}
                              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold text-neutral-200 cursor-pointer flex-shrink-0"
                            >
                              Cancel
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5">
                          {[
                            { label: '15m', sec: 15 * 60 },
                            { label: '30m', sec: 30 * 60 },
                            { label: '45m', sec: 45 * 60 },
                            { label: '60m', sec: 60 * 60 },
                          ].map((t) => (
                            <button
                              key={t.label}
                              type="button"
                              onClick={() => {
                                setSleepEndOfTrack(false);
                                setSleepTimerRemainingSec(t.sec);
                                (window as any).__spotizUserContext?.showToast?.(`Sleep Timer set for ${t.label}`);
                              }}
                              className="px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white cursor-pointer text-center"
                            >
                              {t.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setSleepTimerRemainingSec(null);
                              setSleepEndOfTrack((v) => !v);
                              (window as any).__spotizUserContext?.showToast?.(
                                !sleepEndOfTrack ? 'Sleep Timer: Will pause after current track' : 'Sleep Timer off'
                              );
                            }}
                            className={`col-span-2 sm:col-span-1 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full border text-xs font-bold cursor-pointer text-center ${
                              sleepEndOfTrack
                                ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white'
                                : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
                            }`}
                          >
                            End of Track
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: MUSIC DNA & STREAM CODEC INSPECTOR */}
                  {activeTab === 'dna' && (
                    <div className="space-y-4 sm:space-y-5">
                      {currentTrack ? (
                        <>
                          {/* Active Track Banner + 1-Tap Offline IndexedDB Vault Button */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4">
                            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                              <img
                                src={trackArtwork}
                                alt={currentTrack.title}
                                className="w-16 h-16 rounded-2xl object-cover border border-white/15 flex-shrink-0"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <span className="inline-block px-2 py-0.5 rounded-md bg-white/15 text-[10px] font-mono font-bold text-white uppercase leading-tight break-words">
                                  {streamTelemetry.codec}
                                </span>
                                <h3 className="text-sm sm:text-base font-black text-white leading-snug break-words line-clamp-2">
                                  {currentTrack.title}
                                </h3>
                                <p className="text-xs text-neutral-300 leading-snug break-words line-clamp-2">
                                  {currentTrack.artist}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={offlineStatus.downloading}
                                onClick={handleDownloadCurrentTrackOffline}
                                className={`flex-1 sm:flex-initial px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                                  offlineStatus.isOfflineSaved
                                    ? 'bg-white/15 text-white border-white/30'
                                    : 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black border-white shadow'
                                }`}
                              >
                                {offlineStatus.isOfflineSaved ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 flex-shrink-0" />
                                    <span>
                                      Saved Offline ({(offlineStatus.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-3.5 h-3.5 flex-shrink-0" />
                                    <span>{offlineStatus.downloading ? 'Saving...' : 'Download Offline'}</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(String(currentTrack.id || ''));
                                  setCopiedId(true);
                                  setTimeout(() => setCopiedId(false), 1800);
                                }}
                                className="p-2.5 sm:p-2 rounded-xl sm:rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer flex-shrink-0"
                                title="Copy Track ID"
                              >
                                {copiedId ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          {/* Technical Stream Telemetry Grid — Zero Cut-off Text on Mobile */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {[
                              { label: 'Bitrate', value: `${streamTelemetry.kbps} kbps`, icon: Activity },
                              { label: 'Sample Rate', value: streamTelemetry.sampleRate, icon: FileAudio },
                              { label: 'Channel Layout', value: '2.0 Stereo Mid/Side', icon: Radio },
                              {
                                label: 'Offline Vault',
                                value: offlineStatus.isOfflineSaved ? 'IndexedDB Cached' : 'Online Stream',
                                icon: HardDrive,
                              },
                            ].map((item) => {
                              const Icon = item.icon;
                              return (
                                <div
                                  key={item.label}
                                  className="bg-white/[0.03] border border-white/10 rounded-xl p-3 space-y-1"
                                >
                                  <div className="flex items-center gap-1.5 text-neutral-400 text-[11px]">
                                    <Icon className="w-3.5 h-3.5 text-white flex-shrink-0" />
                                    <span>{item.label}</span>
                                  </div>
                                  <p className="text-xs font-mono font-bold text-white leading-snug break-words">
                                    {item.value}
                                  </p>
                                </div>
                              );
                            })}
                          </div>

                          {/* Wikipedia Encyclopedia Song & Artist DNA Backstory */}
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                                <Dna className="w-4 h-4 text-white flex-shrink-0" />
                                <span>Music DNA Encyclopedia</span>
                              </h4>
                              <button
                                type="button"
                                onClick={() => loadMusicDna(currentTrack)}
                                className="text-xs text-neutral-300 hover:text-white flex items-center gap-1 cursor-pointer flex-shrink-0"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${dnaLoading ? 'animate-spin' : ''}`} />
                                <span>Refresh</span>
                              </button>
                            </div>

                            {dnaLoading ? (
                              <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 text-center text-xs text-neutral-400">
                                Fetching verified encyclopedia annotations for "{currentTrack.title}"...
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-xs font-bold text-white leading-snug break-words">
                                      {songWiki?.title || currentTrack.title}
                                    </span>
                                    {songWiki?.pageUrl && (
                                      <a
                                        href={songWiki.pageUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-neutral-300 hover:text-white flex-shrink-0"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </a>
                                    )}
                                  </div>
                                  <p className="text-xs text-neutral-300 leading-relaxed break-words">
                                    {songWiki?.extract ||
                                      `"${currentTrack.title}" by ${currentTrack.artist} (${
                                        currentTrack.album || 'Single Release'
                                      }) is streamed in high-fidelity ${
                                        streamTelemetry.kbps
                                      } kbps stereo through the Direct Audio Engine.`}
                                  </p>
                                </div>

                                <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-xs font-bold text-white leading-snug break-words">
                                      Artist Profile: {artistWiki?.title || currentTrack.artist}
                                    </span>
                                    {artistWiki?.pageUrl && (
                                      <a
                                        href={artistWiki.pageUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-neutral-300 hover:text-white flex-shrink-0"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </a>
                                    )}
                                  </div>
                                  <p className="text-xs text-neutral-300 leading-relaxed break-words">
                                    {artistWiki?.extract ||
                                      `${currentTrack.artist} is a featured recording artist in your library. Follow this artist to prioritize their releases in Local Taste mixes and Music Flow.`}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="p-8 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                          <Disc3 className="w-8 h-8 text-white mx-auto animate-spin" />
                          <p className="text-sm font-bold text-white">Play any song to inspect its Music DNA</p>
                          <p className="text-xs text-neutral-400">
                            Uncover verified track backstories, codec bitrate telemetry, and offline IndexedDB status.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: ECHO MUSIC FLOW (VERTICAL SWIPE DISCOVERY & LOCAL TASTE ENGINE) */}
                  {activeTab === 'flow' && (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 sm:p-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-white text-black text-[10px] font-black uppercase">
                              Music Flow
                            </span>
                            <span className="text-xs font-bold text-white">
                              Full-Screen Vertical Swipe Discovery
                            </span>
                          </div>
                          <p className="text-xs text-neutral-400 leading-snug">
                            Curated from your Local Taste Engine & Offline Vault — with double-tap Heart Burst & live synced lyrics.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 sm:flex items-center gap-2">
                          <button
                            type="button"
                            onClick={loadMusicFlowFeed}
                            className="px-3 py-2.5 sm:py-2 rounded-xl sm:rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 flex-shrink-0 ${flowLoading ? 'animate-spin' : ''}`} />
                            <span>Refresh Mix</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setIsOpen(false);
                              setFlowFullScreen(true);
                              if (flowQueue.length > 0) {
                                playFlowIndex(flowIndex);
                              }
                            }}
                            className="px-3.5 py-2.5 sm:py-2 rounded-xl sm:rounded-full bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg hover:scale-105 active:scale-95 transition-all cursor-pointer"
                          >
                            <Flame className="w-3.5 h-3.5 fill-black flex-shrink-0" />
                            <span>Launch Flow</span>
                          </button>
                        </div>
                      </div>

                      {/* Preview Feed List */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {flowQueue.slice(0, 8).map((item, idx) => {
                          const art =
                            item.artworkUrl || item.images?.medium || item.images?.large || item.images?.small || '';
                          const isCurrent = activeFlowTrack?.id === item.id;
                          return (
                            <div
                              key={item.id || idx}
                              onClick={() => {
                                playFlowIndex(idx);
                                setIsOpen(false);
                                setFlowFullScreen(true);
                              }}
                              className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all cursor-pointer ${
                                isCurrent
                                  ? 'bg-white/15 border-white/40'
                                  : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <img
                                  src={art}
                                  alt={item.title}
                                  className="w-11 h-11 rounded-xl object-cover flex-shrink-0 border border-white/10"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-white leading-snug line-clamp-2 break-words">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] text-neutral-400 leading-snug line-clamp-1 break-words mt-0.5">
                                    {item.artist}
                                  </p>
                                </div>
                              </div>
                              <span className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center flex-shrink-0">
                                <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: ECHO STATS, WRAPPED & LOCAL BACKUP/RESTORE */}
                  {activeTab === 'stats' && (
                    <div className="space-y-4 sm:space-y-5">
                      {/* Top Summary Metrics */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                          <p className="text-[11px] text-neutral-400">Listening Time</p>
                          <p className="text-lg sm:text-xl font-black text-white mt-1">{echoStats.totalMinutes} min</p>
                        </div>
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                          <p className="text-[11px] text-neutral-400">Unique Songs</p>
                          <p className="text-lg sm:text-xl font-black text-white mt-1">{echoStats.uniqueSongs}</p>
                        </div>
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                          <p className="text-[11px] text-neutral-400">Artists Explored</p>
                          <p className="text-lg sm:text-xl font-black text-white mt-1">{echoStats.uniqueArtists}</p>
                        </div>
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                          <p className="text-[11px] text-neutral-400 flex items-center gap-1">
                            <WifiOff className="w-3 h-3 text-white flex-shrink-0" />
                            <span>Offline Vault</span>
                          </p>
                          <p className="text-lg sm:text-xl font-black text-white mt-1">
                            {offlineVaultMetrics.count} songs
                          </p>
                          <p className="text-[10px] font-mono text-neutral-400 mt-0.5">
                            {(offlineVaultMetrics.totalBytes / (1024 * 1024)).toFixed(1)} MB cached
                          </p>
                        </div>
                      </div>

                      {/* Top Tracks & Top Artists */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5">
                            <Music2 className="w-4 h-4 text-white flex-shrink-0" />
                            <span>Most Played Tracks</span>
                          </h4>
                          {echoStats.topTracks.length > 0 ? (
                            <div className="space-y-2">
                              {echoStats.topTracks.map((item, idx) => (
                                <div
                                  key={item.track.id || idx}
                                  onClick={() =>
                                    (window as any).__spotizPlayerContext?.playTrack?.(
                                      item.track,
                                      echoStats.topTracks.map((x) => x.track)
                                    )
                                  }
                                  className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className="text-xs font-mono font-bold text-neutral-400 w-5 flex-shrink-0">
                                      #{idx + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-bold text-white leading-snug line-clamp-2 break-words">
                                        {item.track.title}
                                      </p>
                                      <p className="text-[11px] text-neutral-400 leading-snug line-clamp-1 break-words">
                                        {item.track.artist}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-white flex-shrink-0">
                                    {item.count}x
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-neutral-400 py-4">
                              Play songs to build your local listening leaderboard.
                            </p>
                          )}
                        </div>

                        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-white flex-shrink-0" />
                            <span>Top Artists & Local Backup</span>
                          </h4>
                          {echoStats.topArtists.length > 0 ? (
                            <div className="space-y-2">
                              {echoStats.topArtists.map((artist, idx) => (
                                <div
                                  key={artist.name}
                                  className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/[0.02]"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className="text-xs font-mono font-bold text-neutral-400 w-5 flex-shrink-0">
                                      #{idx + 1}
                                    </span>
                                    <span className="text-xs font-bold text-white leading-snug break-words">
                                      {artist.name}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-mono text-neutral-300 flex-shrink-0">
                                    {artist.count} plays
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-neutral-400 py-2">
                              Your most-played artists will appear here automatically.
                            </p>
                          )}

                          {/* Local Backup & Restore */}
                          <div className="pt-2.5 border-t border-white/10 space-y-2.5">
                            <p className="text-[11px] text-neutral-400 leading-snug">
                              Backup or restore your playlists, likes, history & EQ profiles (.json)
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={handleExportBackup}
                                className="py-2.5 px-3 rounded-xl bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>Export Backup</span>
                              </button>
                              <input
                                ref={backupInputRef}
                                type="file"
                                accept=".json,application/json"
                                onChange={handleImportBackup}
                                className="hidden"
                              />
                              <button
                                type="button"
                                onClick={() => backupInputRef.current?.click()}
                                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <FileUp className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>Restore JSON</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </>
  );
};

function preconnectedCheck(el: HTMLMediaElement): boolean {
  if ((el as any).__echoWebAudioConnected) return false;
  (el as any).__echoWebAudioConnected = true;
  return true;
}

