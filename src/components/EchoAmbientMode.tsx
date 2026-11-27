import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import {
  Menu,
  ArrowLeft,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Volume1,
  VolumeX,
  Image as ImageIcon,
  Film,
  Sparkles,
  Music,
  User,
  FileText,
  Type,
  AlignJustify,
  Sliders,
  Maximize2,
  MoveHorizontal,
  Clock,
  Moon,
  Sun,
  X,
  RotateCcw,
} from "lucide-react";

export type LyricsAnimationStyle =
  | "echomusic_1"
  | "APPLE"
  | "GLOW"
  | "KARAOKE"
  | "SLIDE"
  | "FADE";

export interface EchoAmbientSettings {
  showArt: boolean;
  artScale: number; // 0.30 to 1.00 (default 0.85)
  spacing: number; // 0 to 100 dp (default 32)
  showTitle: boolean;
  showArtist: boolean;
  showLyrics: boolean;
  showClock: boolean;
  oledDim: boolean;
  showCanvas: boolean;
  lyricsFontSize: number; // 12 to 48 sp (default 24)
  lyricsLineSpacing: number; // 0.8 to 2.5 (default 1.3)
  animationStyle: LyricsAnimationStyle;
  lyricsAppleEffect: boolean;
}

const DEFAULT_SETTINGS: EchoAmbientSettings = {
  showArt: true,
  artScale: 0.85,
  spacing: 32,
  showTitle: true,
  showArtist: true,
  showLyrics: true,
  showClock: true,
  oledDim: false,
  showCanvas: true,
  lyricsFontSize: 24,
  lyricsLineSpacing: 1.3,
  animationStyle: "echomusic_1",
  lyricsAppleEffect: true,
};

const STORAGE_KEY = "hpx_echo_ambient_settings_v1";

function loadAmbientSettings(): EchoAmbientSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveAmbientSettings(settings: EchoAmbientSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

const FALLBACK_PALETTE: RGB[] = [
  { r: 229, g: 57, b: 53 },
  { r: 142, g: 36, b: 170 },
  { r: 57, g: 73, b: 171 },
  { r: 0, g: 137, b: 123 },
  { r: 251, g: 140, b: 0 },
  { r: 216, g: 27, b: 96 },
];

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  };
}

/**
 * Extracts a 6-swatch Echo-Music palette (Vibrant, LightVibrant, DarkVibrant,
 * Muted, LightMuted, DarkMuted) from artwork URL with an in-memory cache.
 */
const paletteCache = new Map<string, RGB[]>();

async function extractEchoPalette(imageUrl: string): Promise<RGB[]> {
  if (!imageUrl) return FALLBACK_PALETTE;
  const cached = paletteCache.get(imageUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.referrerPolicy = "no-referrer";

    const finalize = (colors: RGB[]) => {
      paletteCache.set(imageUrl, colors);
      resolve(colors);
    };

    const timer = setTimeout(() => finalize(FALLBACK_PALETTE), 3500);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        const size = 48;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finalize(FALLBACK_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const buckets: {
          r: number;
          g: number;
          b: number;
          h: number;
          s: number;
          l: number;
          weight: number;
        }[] = [];

        for (let i = 0; i < data.length; i += 16) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;
          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.94) continue;
          buckets.push({
            r,
            g,
            b,
            h,
            s,
            l,
            weight: (s + 0.25) * (1 - Math.abs(l - 0.5)),
          });
        }

        if (buckets.length === 0) {
          finalize(FALLBACK_PALETTE);
          return;
        }

        buckets.sort((a, b) => b.weight - a.weight);

        const picked: RGB[] = [];
        for (const item of buckets) {
          const boostS = Math.min(1, Math.max(0.45, item.s * 1.25));
          const boostL = Math.min(0.68, Math.max(0.28, item.l));
          const candidate = hslToRgb(item.h, boostS, boostL);
          const isTooClose = picked.some(
            (p) =>
              Math.abs(p.r - candidate.r) +
                Math.abs(p.g - candidate.g) +
                Math.abs(p.b - candidate.b) <
              85
          );
          if (!isTooClose) {
            picked.push(candidate);
          }
          if (picked.length >= 6) break;
        }

        // Fill remaining up to 6 using hue/lightness variations of the dominant swatch
        const base = picked[0] || FALLBACK_PALETTE[0];
        const [bh, bs, bl] = rgbToHsl(base.r, base.g, base.b);
        const offsets = [
          [0.08, 0.85, 0.55],
          [-0.08, 0.75, 0.35],
          [0.16, 0.65, 0.48],
          [-0.15, 0.55, 0.38],
          [0.25, 0.7, 0.42],
        ];
        let idx = 0;
        while (picked.length < 6 && idx < offsets.length) {
          const [dh, ts, tl] = offsets[idx++];
          picked.push(
            hslToRgb((bh + dh + 1) % 1, Math.max(bs, ts), Math.min(0.65, Math.max(0.25, (bl + tl) / 2)))
          );
        }

        finalize(picked.slice(0, 6));
      } catch {
        finalize(FALLBACK_PALETTE);
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      finalize(FALLBACK_PALETTE);
    };

    img.src = imageUrl;
  });
}

function lerpColor(a: RGB | undefined, b: RGB | undefined, t: number): RGB {
  const cA = a || FALLBACK_PALETTE[0];
  const cB = b || cA;
  const clampedT = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return {
    r: Math.round(cA.r + (cB.r - cA.r) * clampedT),
    g: Math.round(cA.g + (cB.g - cA.g) * clampedT),
    b: Math.round(cA.b + (cB.b - cA.b) * clampedT),
  };
}

/**
 * Echo-Music's exact `AmbientGlowBackground.kt` port:
 * - 6 radial gradient brushes orbiting over `#050505` base on a 20-second linear cycle
 * - Sinusoidal `oscillate(min, max, phase, speed = 1)` trajectories
 * - Smooth `rotatedColorAt(index)` color rotation + 1200ms palette cross-fade on track changes
 */
const EchoAmbientGlowBackground: React.FC<{
  artworkUrl: string;
  isDimmed: boolean;
}> = React.memo(({ artworkUrl, isDimmed }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentPaletteRef = useRef<RGB[]>(FALLBACK_PALETTE);
  const prevPaletteRef = useRef<RGB[]>(FALLBACK_PALETTE);
  const transitionStartRef = useRef<number>(performance.now());

  useEffect(() => {
    let active = true;
    extractEchoPalette(artworkUrl).then((newColors) => {
      if (!active) return;
      prevPaletteRef.current =
        currentPaletteRef.current.length > 0
          ? currentPaletteRef.current
          : FALLBACK_PALETTE;
      currentPaletteRef.current =
        newColors && newColors.length > 0 ? newColors : FALLBACK_PALETTE;
      transitionStartRef.current = performance.now();
    });
    return () => {
      active = false;
    };
  }, [artworkUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const resize = () => {
      // Render at modest internal resolution (e.g. max 640px) since radial gradients are naturally ultra-smooth
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const scale = 0.45 * dpr;
      canvas.width = Math.max(320, Math.floor(window.innerWidth * scale));
      canvas.height = Math.max(240, Math.floor(window.innerHeight * scale));
    };

    resize();
    window.addEventListener("resize", resize);

    const drawBrush = (
      x: number,
      y: number,
      radius: number,
      color: RGB,
      a0: number,
      a1: number
    ) => {
      if (radius <= 0 || !color) return;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${a0})`);
      grad.addColorStop(0.5, `rgba(${color.r}, ${color.g}, ${color.b}, ${a1})`);
      grad.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };

    const render = (now: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const maxDim = Math.max(w, h);

      // 20-second linear cycle exactly like InfiniteRepeatableSpec(tween(20000, LinearEasing))
      const elapsed = Math.max(0, now - startTime);
      const progress = (elapsed % 20000) / 20000;

      // Crossfade factor (1200ms tween on track change)
      const fadeT = Math.min(
        1,
        Math.max(0, (now - transitionStartRef.current) / 1200)
      );
      const prevPalette =
        prevPaletteRef.current.length > 0
          ? prevPaletteRef.current
          : FALLBACK_PALETTE;
      const currPalette =
        currentPaletteRef.current.length > 0
          ? currentPaletteRef.current
          : FALLBACK_PALETTE;

      const activeColors = currPalette.map((col, idx) =>
        fadeT < 1
          ? lerpColor(prevPalette[idx % prevPalette.length], col, fadeT)
          : col
      );

      const rotatedColorAt = (index: number): RGB => {
        if (activeColors.length === 0) return FALLBACK_PALETTE[0];
        const total = activeColors.length;
        const shifted = (((index + progress * total) % total) + total) % total;
        const fromIdx = ((Math.floor(shifted) % total) + total) % total;
        const toIdx = (fromIdx + 1) % total;
        const frac = Math.max(0, Math.min(1, shifted - Math.floor(shifted)));
        return lerpColor(activeColors[fromIdx], activeColors[toIdx], frac);
      };

      const oscillate = (
        min: number,
        max: number,
        phase: number,
        speed = 1
      ): number => {
        const s = (Math.sin(2 * Math.PI * (progress * speed + phase)) + 1) * 0.5;
        return min + (max - min) * s;
      };

      const c1 = rotatedColorAt(0);
      const c2 = rotatedColorAt(1);
      const c3 = rotatedColorAt(2);
      const c4 = rotatedColorAt(3);
      const c5 = rotatedColorAt(4);
      const c6 = rotatedColorAt(5);

      const o1x = oscillate(0.0, 1.0, 0.0);
      const o1y = oscillate(0.0, 0.5, 0.07);
      const r1 = oscillate(0.8, 1.6, 0.12);

      const o2x = oscillate(1.0, 0.0, 0.2);
      const o2y = oscillate(0.5, 1.0, 0.25);
      const r2 = oscillate(0.7, 1.5, 0.18);

      const o3x = oscillate(0.2, 0.8, 0.33);
      const o3y = oscillate(0.8, 0.2, 0.36);
      const r3 = oscillate(0.6, 1.4, 0.29);

      const o4x = oscillate(0.3, 0.7, 0.44);
      const o4y = oscillate(0.2, 0.8, 0.41);
      const r4 = oscillate(0.9, 1.7, 0.47);

      const o5x = oscillate(0.4, 0.6, 0.55);
      const o5y = oscillate(0.0, 1.0, 0.51);
      const r5 = oscillate(0.7, 1.5, 0.58);

      const o6x = oscillate(0.0, 1.0, 0.66);
      const o6y = oscillate(0.5, 0.7, 0.62);
      const r6 = oscillate(0.8, 1.8, 0.69);

      // Base fill #050505
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#050505";
      ctx.fillRect(0, 0, w, h);

      // 6 radial brushes from Echo-Music AmbientGlowBackground.kt
      drawBrush(w * o1x, h * o1y, maxDim * r1, c1, 0.85, 0.5);
      drawBrush(w * o2x, h * o2y, maxDim * r2, c2, 0.8, 0.45);
      drawBrush(w * o3x, h * o3y, maxDim * r3, c3, 0.75, 0.4);
      drawBrush(w * o4x, h * o4y, maxDim * r4, c4, 0.7, 0.35);
      drawBrush(w * o5x, h * o5y, maxDim * r5, c5, 0.65, 0.3);
      drawBrush(w * o6x, h * o6y, maxDim * r6, c6, 0.6, 0.25);

      // Echo-Music 0.25f dark overlay (or deeper if OLED Dim is enabled)
      ctx.fillStyle = isDimmed
        ? "rgba(0, 0, 0, 0.62)"
        : "rgba(0, 0, 0, 0.25)";
      ctx.fillRect(0, 0, w, h);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [isDimmed]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none select-none z-0"
    />
  );
});

export interface EchoAmbientModeProps {
  track: any;
  isPlaying: boolean;
  volume: number;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  nextTrack: () => void;
  previousTrack: () => void;
  setVolume: (vol: number) => void;
  lyricsData: any;
  isAmbientModeOpen: boolean;
  setIsAmbientModeOpen: (open: boolean) => void;
  fetchLyrics: (
    id: string,
    title: string,
    artist: string,
    duration?: number
  ) => void;
  position: number;
  duration: number;
  activeLyricIndex: number;
  getCanvasForTrack?: (track: any) => Promise<any>;
}

const ANIMATION_STYLES: { id: LyricsAnimationStyle; label: string }[] = [
  { id: "echomusic_1", label: "EchoMusic" },
  { id: "APPLE", label: "Apple" },
  { id: "GLOW", label: "Glow" },
  { id: "KARAOKE", label: "Karaoke" },
  { id: "SLIDE", label: "Slide" },
  { id: "FADE", label: "Fade" },
];

export const EchoAmbientMode: React.FC<EchoAmbientModeProps> = ({
  track,
  isPlaying,
  volume,
  togglePlay,
  seek,
  nextTrack,
  previousTrack,
  setVolume,
  lyricsData,
  isAmbientModeOpen,
  setIsAmbientModeOpen,
  fetchLyrics,
  position,
  duration,
  activeLyricIndex,
  getCanvasForTrack,
}) => {
  const [settings, setSettings] = useState<EchoAmbientSettings>(() =>
    loadAmbientSettings()
  );
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [clockString, setClockString] = useState("");
  const [canvasUrl, setCanvasUrl] = useState<string | null>(null);
  const [pixelShift, setPixelShift] = useState({ x: 0, y: 0 });
  const [hudToast, setHudToast] = useState<{
    icon: "play" | "pause" | "next" | "prev" | "vol-up" | "vol-down" | "mute";
    text: string;
    sub?: string;
    volumeLevel?: number;
  } | null>(null);

  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    startVol: number;
    mode: "none" | "horizontal" | "vertical";
    deltaX: number;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  const updateSetting = useCallback(
    <K extends keyof EchoAmbientSettings>(
      key: K,
      value: EchoAmbientSettings[K]
    ) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        saveAmbientSettings(next);
        return next;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveAmbientSettings(DEFAULT_SETTINGS);
  }, []);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 4200);
  }, []);

  const showHud = useCallback(
    (
      icon: "play" | "pause" | "next" | "prev" | "vol-up" | "vol-down" | "mute",
      text: string,
      sub?: string,
      volumeLevel?: number
    ) => {
      setHudToast({ icon, text, sub, volumeLevel });
      if (hudTimerRef.current) {
        window.clearTimeout(hudTimerRef.current);
      }
      hudTimerRef.current = window.setTimeout(() => {
        setHudToast(null);
      }, 1350);
    },
    []
  );

  // Screen Wake Lock (Keep Screen On like Echo-Music FLAG_KEEP_SCREEN_ON)
  useEffect(() => {
    if (!isAmbientModeOpen) return;
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        if ("wakeLock" in navigator && (navigator as any).wakeLock?.request) {
          wakeLock = await (navigator as any).wakeLock.request("screen");
        }
      } catch {}
    };
    requestWakeLock();
    wakeControls();
    return () => {
      try {
        wakeLock?.release?.();
      } catch {}
    };
  }, [isAmbientModeOpen, wakeControls]);

  // Live StandBy Clock
  useEffect(() => {
    if (!isAmbientModeOpen) return;
    const updateClock = () => {
      setClockString(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [isAmbientModeOpen]);

  // Subtle OLED burn-in pixel shift every 35s
  useEffect(() => {
    if (!isAmbientModeOpen) return;
    const id = window.setInterval(() => {
      setPixelShift({
        x: Math.round((Math.random() - 0.5) * 6),
        y: Math.round((Math.random() - 0.5) * 6),
      });
    }, 35000);
    return () => window.clearInterval(id);
  }, [isAmbientModeOpen]);

  // Fetch verified Canvas video when track changes
  useEffect(() => {
    if (!isAmbientModeOpen || !track?.id || !getCanvasForTrack) {
      setCanvasUrl(null);
      return;
    }
    let active = true;
    getCanvasForTrack(track)
      .then((res) => {
        if (!active) return;
        if (res?.verified && res?.canvasUrl) {
          setCanvasUrl(res.canvasUrl);
        } else {
          setCanvasUrl(null);
        }
      })
      .catch(() => {
        if (active) setCanvasUrl(null);
      });
    return () => {
      active = false;
    };
  }, [isAmbientModeOpen, track, getCanvasForTrack]);

  // Fetch lyrics if not yet loaded
  useEffect(() => {
    if (
      isAmbientModeOpen &&
      track?.id &&
      !track?.isPodcastEpisode &&
      (!lyricsData || lyricsData.trackId !== track.id)
    ) {
      fetchLyrics(track.id, track.title, track.artist, track.duration);
    }
  }, [isAmbientModeOpen, track, lyricsData, fetchLyrics]);

  // Smoothly center active lyric line inside InlineLyricsView
  useEffect(() => {
    if (!isAmbientModeOpen || activeLyricIndex < 0 || !lyricsContainerRef.current)
      return;
    const container = lyricsContainerRef.current;
    const activeEl = container.querySelector(
      `[data-echo-lyric-idx="${activeLyricIndex}"]`
    ) as HTMLElement | null;
    if (activeEl) {
      const containerHeight = container.clientHeight;
      const targetScroll =
        activeEl.offsetTop - containerHeight / 2 + activeEl.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetScroll),
        behavior: "smooth",
      });
    }
  }, [isAmbientModeOpen, activeLyricIndex, settings.showLyrics]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isAmbientModeOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      wakeControls();
      if (e.key === "Escape") {
        if (showSettingsDrawer) {
          setShowSettingsDrawer(false);
        } else {
          setIsAmbientModeOpen(false);
        }
      } else if (e.key === " ") {
        e.preventDefault();
        togglePlay();
        showHud(
          isPlaying ? "pause" : "play",
          isPlaying ? "Paused" : "Playing"
        );
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nextTrack();
        showHud("next", "Next Song");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        previousTrack();
        showHud("prev", "Previous Song");
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextVol = Math.min(1, (volume ?? 1) + 0.08);
        setVolume(nextVol);
        showHud(
          "vol-up",
          `${Math.round(nextVol * 100)}%`,
          "Volume",
          nextVol
        );
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextVol = Math.max(0, (volume ?? 1) - 0.08);
        setVolume(nextVol);
        showHud(
          nextVol === 0 ? "mute" : "vol-down",
          `${Math.round(nextVol * 100)}%`,
          "Volume",
          nextVol
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isAmbientModeOpen,
    showSettingsDrawer,
    isPlaying,
    volume,
    togglePlay,
    nextTrack,
    previousTrack,
    setVolume,
    setIsAmbientModeOpen,
    wakeControls,
    showHud,
  ]);

  // Touch gestures (Echo-Music horizontal drag > 90px skips song, vertical drag adjusts volume, double-tap toggles play/pause)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (showSettingsDrawer || e.touches.length !== 1) return;
    const t = e.touches[0];
    dragStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      startVol: typeof volume === "number" ? volume : 1,
      mode: "none",
      deltaX: 0,
    };
    wakeControls();
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!dragStateRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - dragStateRef.current.startX;
    const dy = t.clientY - dragStateRef.current.startY;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    if (dragStateRef.current.mode === "none") {
      if (adx > 10 && adx > ady * 1.15) {
        dragStateRef.current.mode = "horizontal";
      } else if (ady > 10 && ady > adx * 1.15) {
        dragStateRef.current.mode = "vertical";
      }
    }

    if (dragStateRef.current.mode === "horizontal") {
      dragStateRef.current.deltaX = dx;
    } else if (dragStateRef.current.mode === "vertical") {
      const volDelta = -dy / 230;
      const nextVol = Math.max(
        0,
        Math.min(1, dragStateRef.current.startVol + volDelta)
      );
      setVolume(nextVol);
      showHud(
        nextVol === 0 ? "mute" : volDelta >= 0 ? "vol-up" : "vol-down",
        `${Math.round(nextVol * 100)}%`,
        "Volume",
        nextVol
      );
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!dragStateRef.current) return;
    const state = dragStateRef.current;
    dragStateRef.current = null;
    const t = e.changedTouches[0];
    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;

    if (state.mode === "horizontal") {
      if (dx > 90) {
        previousTrack();
        showHud("prev", "Previous Song");
      } else if (dx < -90) {
        nextTrack();
        showHud("next", "Next Song");
      }
      return;
    }

    if (state.mode === "none" && Math.abs(dx) < 14 && Math.abs(dy) < 14) {
      const now = Date.now();
      if (now - lastTapRef.current < 320) {
        lastTapRef.current = 0;
        togglePlay();
        showHud(
          isPlaying ? "pause" : "play",
          isPlaying ? "Paused" : "Playing"
        );
      } else {
        lastTapRef.current = now;
        wakeControls();
      }
    }
  };

  const parsedLyrics = useMemo(() => {
    if (lyricsData?.lines && lyricsData.lines.length > 0) {
      return lyricsData.lines as { time: number; text: string }[];
    }
    if (typeof lyricsData?.plainLyrics === "string" && lyricsData.plainLyrics.trim()) {
      return lyricsData.plainLyrics
        .split("\n")
        .map((line: string) => line.trim())
        .filter(Boolean)
        .map((text: string) => ({ time: -1, text }));
    }
    if (Array.isArray(track?.lyrics)) {
      return track.lyrics
        .map((l: any) =>
          typeof l === "string"
            ? { time: -1, text: l.trim() }
            : { time: typeof l?.time === "number" ? l.time : -1, text: String(l?.text || "").trim() }
        )
        .filter((l: any) => l.text.length > 0);
    }
    return [];
  }, [lyricsData, track]);

  if (!isAmbientModeOpen || !track) return null;

  const artworkUrl =
    track?.images?.large ||
    track?.images?.medium ||
    track?.images?.small ||
    track?.artworkUrl ||
    track?.coverUrl ||
    track?.image ||
    "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80";

  const effectiveDuration =
    duration > 0 && Number.isFinite(duration)
      ? duration
      : track?.duration > 0
      ? track.duration
      : 210;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (position / effectiveDuration) * 100))
      : 0;

  const formatTime = (sec: number) => {
    if (!sec || Number.isNaN(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // Current line karaoke fill progress (0..1)
  const getLineProgress = (idx: number): number => {
    if (idx !== activeLyricIndex || parsedLyrics.length === 0) return 0;
    const current = parsedLyrics[idx];
    const next = parsedLyrics[idx + 1];
    if (!current || current.time < 0) return 1;
    const end =
      next && next.time > current.time
        ? next.time
        : Math.max(current.time + 4, effectiveDuration);
    const span = Math.max(0.5, end - current.time);
    return Math.min(1, Math.max(0, (position - current.time) / span));
  };

  return (
    <div
      id="ambient-mode-overlay"
      onMouseMove={wakeControls}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-[100] bg-black text-white select-none overflow-hidden flex flex-col justify-between"
    >
      {/* Echo-Music 6-Brush Live Orbiting Multi-Color Canvas Glow Background */}
      <EchoAmbientGlowBackground
        artworkUrl={artworkUrl}
        isDimmed={settings.oledDim}
      />

      {/* Main Content Container with OLED burn-in pixel shift */}
      <div
        className="relative z-10 flex-1 w-full h-full flex flex-col md:flex-row items-center justify-center px-6 sm:px-10 md:px-16 lg:px-24 py-14 overflow-hidden transition-transform duration-700"
        style={{
          transform: `translate(${pixelShift.x}px, ${pixelShift.y}px)`,
          gap:
            settings.showArt && settings.showLyrics
              ? `${Math.max(16, settings.spacing)}px`
              : "0px",
        }}
      >
        {/* Music Art & Track Info Section (Echo-Music showArt pane) */}
        {settings.showArt && (
          <div
            className={`flex flex-col items-center justify-center shrink-0 transition-all duration-300 ${
              settings.showLyrics
                ? "w-full md:w-[42%] max-w-[420px]"
                : "w-full max-w-[480px]"
            }`}
          >
            <div
              onDoubleClick={(e) => {
                e.stopPropagation();
                togglePlay();
                showHud(
                  isPlaying ? "pause" : "play",
                  isPlaying ? "Paused" : "Playing"
                );
              }}
              style={{
                width: `${Math.round(settings.artScale * 100)}%`,
                maxWidth: settings.showLyrics ? "340px" : "420px",
                minWidth: "140px",
              }}
              className="aspect-square rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)] border border-white/10 bg-neutral-900/80 relative cursor-pointer transition-all duration-300 group"
              title="Double-click / double-tap to Play or Pause"
            >
              {settings.showCanvas && canvasUrl ? (
                <video
                  src={canvasUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  disableRemotePlayback
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={artworkUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="w-full h-full object-cover pointer-events-none transition-transform duration-500 group-hover:scale-[1.02]"
                />
              )}
            </div>

            {(settings.showTitle || settings.showArtist) && (
              <div className="mt-5 w-full text-center px-2">
                {settings.showTitle && (
                  <h2 className="text-xl sm:text-2xl md:text-[26px] font-bold text-white tracking-tight truncate drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
                    {track.title}
                  </h2>
                )}
                {settings.showArtist && (
                  <p
                    className={`text-sm sm:text-base md:text-lg text-white/70 font-medium truncate ${
                      settings.showTitle ? "mt-1" : ""
                    }`}
                  >
                    {track.artist}
                  </p>
                )}
              </div>
            )}

            {/* StandBy Clock & Subtle Live Progress Bar */}
            {settings.showClock && (
              <div className="mt-4 w-full max-w-[270px] flex flex-col items-center gap-2">
                <div className="w-full h-1 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-white/90 rounded-full transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="w-full flex items-center justify-between text-[11px] font-mono text-white/45 tracking-wider">
                  <span>{formatTime(position)}</span>
                  {clockString && (
                    <span className="text-white/60 font-semibold">
                      {clockString}
                    </span>
                  )}
                  <span>{formatTime(effectiveDuration)}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* InlineLyricsView Section (Echo-Music showLyrics pane) */}
        {settings.showLyrics && (
          <div
            className={`flex-1 w-full flex flex-col justify-center overflow-hidden ${
              settings.showArt
                ? "h-[36vh] sm:h-[44vh] md:h-[72vh] max-w-2xl"
                : "h-[68vh] md:h-[78vh] max-w-3xl mx-auto"
            }`}
          >
            {parsedLyrics.length > 0 ? (
              <div
                ref={lyricsContainerRef}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="w-full h-full overflow-y-auto no-scrollbar scroll-smooth py-[22vh] px-3 sm:px-6 touch-pan-y"
                style={{
                  maskImage:
                    "linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)",
                }}
              >
                <div
                  className={`flex flex-col ${
                    settings.showArt ? "text-center md:text-left" : "text-center"
                  }`}
                  style={{
                    gap: `${Math.round(
                      settings.lyricsFontSize * settings.lyricsLineSpacing * 0.55
                    )}px`,
                  }}
                >
                  {parsedLyrics.map((line, idx) => {
                    const isSynced = line.time >= 0;
                    const isActive = isSynced
                      ? idx === activeLyricIndex
                      : false;
                    const distance =
                      activeLyricIndex >= 0
                        ? Math.abs(idx - activeLyricIndex)
                        : 0;

                    // Apple Music progressive distance blur
                    const blurPx =
                      settings.lyricsAppleEffect &&
                      isSynced &&
                      !isActive &&
                      activeLyricIndex >= 0
                        ? Math.min(5, distance * 1.15)
                        : 0;

                    // Style variations matching Echo-Music's 6 LyricsAnimationStyle modes
                    let scaleVal = isActive ? 1.04 : 0.97;
                    let opacityVal = !isSynced
                      ? 0.85
                      : isActive
                      ? 1
                      : Math.max(0.18, 0.48 - distance * 0.06);
                    let translateX = 0;
                    let textShadow = "none";

                    if (settings.animationStyle === "APPLE") {
                      scaleVal = isActive ? 1.07 : 0.95;
                      opacityVal = !isSynced
                        ? 0.88
                        : isActive
                        ? 1
                        : Math.max(0.15, 0.42 - distance * 0.07);
                    } else if (settings.animationStyle === "GLOW") {
                      scaleVal = isActive ? 1.05 : 0.96;
                      if (isActive) {
                        textShadow =
                          "0 0 22px rgba(255,255,255,0.85), 0 0 42px rgba(255,255,255,0.45)";
                      }
                    } else if (settings.animationStyle === "SLIDE") {
                      scaleVal = isActive ? 1.03 : 0.97;
                      translateX = isActive ? 10 : 0;
                    } else if (settings.animationStyle === "FADE") {
                      scaleVal = 1.0;
                      opacityVal = !isSynced
                        ? 0.85
                        : isActive
                        ? 1
                        : distance === 1
                        ? 0.32
                        : 0.14;
                    }

                    const karaokeProgress =
                      settings.animationStyle === "KARAOKE" && isActive
                        ? Math.round(getLineProgress(idx) * 100)
                        : null;

                    return (
                      <div
                        key={idx}
                        data-echo-lyric-idx={idx}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (line.time >= 0) {
                            seek(line.time);
                          }
                        }}
                        style={{
                          fontSize: `${settings.lyricsFontSize}px`,
                          lineHeight: settings.lyricsLineSpacing,
                          opacity: opacityVal,
                          transform: `scale(${scaleVal}) translateX(${translateX}px)`,
                          transformOrigin: settings.showArt
                            ? "left center"
                            : "center center",
                          filter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : "none",
                          textShadow,
                          ...(karaokeProgress !== null
                            ? {
                                backgroundImage: `linear-gradient(90deg, #ffffff ${karaokeProgress}%, rgba(255,255,255,0.35) ${
                                  karaokeProgress + 8
                                }%)`,
                                WebkitBackgroundClip: "text",
                                WebkitTextFillColor: "transparent",
                              }
                            : {}),
                        }}
                        className={`font-extrabold tracking-tight transition-all duration-300 ${
                          line.time >= 0
                            ? "cursor-pointer hover:opacity-90"
                            : "cursor-default"
                        } ${isActive ? "text-white" : "text-white/75"}`}
                      >
                        {line.text || "♪ ♪ ♪"}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-white/45 gap-3 h-full">
                <Music className="w-9 h-9 opacity-45 animate-pulse" />
                <p className="text-sm sm:text-base font-medium tracking-wide">
                  Ambient StandBy • Instrumental / No Synced Lyrics
                </p>
              </div>
            )}
          </div>
        )}

        {/* Fallback if user turned off both Art and Lyrics in settings */}
        {!settings.showArt && !settings.showLyrics && (
          <div className="flex flex-col items-center justify-center text-center gap-2">
            {clockString && (
              <div className="text-6xl sm:text-7xl md:text-8xl font-black tracking-tighter text-white/85 drop-shadow-2xl">
                {clockString}
              </div>
            )}
            {settings.showTitle && (
              <h2 className="text-2xl font-bold text-white/90 mt-2">
                {track.title}
              </h2>
            )}
            {settings.showArtist && (
              <p className="text-base text-white/60">{track.artist}</p>
            )}
          </div>
        )}
      </div>

      {/* Top Controls Bar (Echo-Music top-left menu trigger + quick Standby actions) */}
      <div
        className={`fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-4 sm:px-6 pt-4 pb-2 transition-opacity duration-300 ${
          controlsVisible || showSettingsDrawer
            ? "opacity-100"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            id="echo-ambient-settings-trigger"
            onClick={(e) => {
              e.stopPropagation();
              setShowSettingsDrawer(true);
            }}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 backdrop-blur-md text-white/85 hover:text-white transition-all cursor-pointer flex items-center gap-2"
            title="Ambient Mode Settings"
          >
            <Menu className="w-5 h-5" />
            <span className="text-xs font-semibold tracking-wide pr-1 hidden sm:inline">
              Ambient Settings
            </span>
          </button>

          {canvasUrl && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                updateSetting("showCanvas", !settings.showCanvas);
              }}
              className={`p-2.5 rounded-full border backdrop-blur-md transition-all cursor-pointer ${
                settings.showCanvas
                  ? "bg-white/20 border-white/30 text-white"
                  : "bg-white/10 border-white/10 text-white/70 hover:text-white"
              }`}
              title={
                settings.showCanvas
                  ? "Showing Canvas Loop (Click for Artwork)"
                  : "Switch to Canvas Video"
              }
            >
              {settings.showCanvas ? (
                <Film className="w-4 h-4" />
              ) : (
                <ImageIcon className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              updateSetting("oledDim", !settings.oledDim);
            }}
            className={`p-2.5 rounded-full border backdrop-blur-md transition-all cursor-pointer ${
              settings.oledDim
                ? "bg-amber-500/20 border-amber-400/40 text-amber-300"
                : "bg-white/10 border-white/10 text-white/75 hover:text-white"
            }`}
            title={settings.oledDim ? "Normal Brightness" : "OLED Night Dim"}
          >
            {settings.oledDim ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <button
            id="ambient-exit-btn"
            onClick={(e) => {
              e.stopPropagation();
              setIsAmbientModeOpen(false);
            }}
            className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white/85 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
            title="Exit Ambient Mode (Esc)"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {/* Subtle Bottom Gesture Hint Pill (auto-fades on idle) */}
      <div
        className={`relative z-20 flex items-center justify-center pb-5 px-4 transition-opacity duration-300 pointer-events-none ${
          controlsVisible ? "opacity-80" : "opacity-0"
        }`}
      >
        <div className="px-4 py-1.5 rounded-full bg-black/40 border border-white/10 backdrop-blur-md text-[11px] font-medium text-white/60 tracking-wide">
          Swipe ↔ Skip Song • Swipe ↕ Volume • 2× Tap Play/Pause
        </div>
      </div>

      {/* Live Gesture / Action HUD Toast */}
      {hudToast && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center">
          <div className="px-6 py-4 rounded-3xl bg-neutral-950/85 border border-white/15 backdrop-blur-xl shadow-2xl flex flex-col items-center gap-2 min-w-[148px] animate-in fade-in zoom-in-95 duration-150">
            {hudToast.icon === "play" && <Play className="w-7 h-7 text-white fill-white" />}
            {hudToast.icon === "pause" && <Pause className="w-7 h-7 text-white fill-white" />}
            {hudToast.icon === "next" && <SkipForward className="w-7 h-7 text-white fill-white" />}
            {hudToast.icon === "prev" && <SkipBack className="w-7 h-7 text-white fill-white" />}
            {hudToast.icon === "vol-up" && <Volume2 className="w-7 h-7 text-white" />}
            {hudToast.icon === "vol-down" && <Volume1 className="w-7 h-7 text-white" />}
            {hudToast.icon === "mute" && <VolumeX className="w-7 h-7 text-red-400" />}
            <span className="text-lg font-bold text-white tracking-wide">
              {hudToast.text}
            </span>
            {typeof hudToast.volumeLevel === "number" && (
              <div className="w-28 h-1.5 bg-white/20 rounded-full overflow-hidden">
                <div
                  className="h-full bg-white rounded-full transition-all duration-75"
                  style={{ width: `${Math.round(hudToast.volumeLevel * 100)}%` }}
                />
              </div>
            )}
            {hudToast.sub && (
              <span className="text-[11px] font-semibold uppercase tracking-widest text-white/55">
                {hudToast.sub}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Echo-Music Slide-Over Right Ambient Settings Drawer (AmbientSettingsContent) */}
      {showSettingsDrawer && (
        <div
          onClick={() => setShowSettingsDrawer(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[390px] sm:w-[375px] h-full bg-[#111216]/95 backdrop-blur-2xl border-l border-white/10 rounded-l-3xl shadow-[0_0_60px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden animate-in slide-in-from-right duration-250"
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setShowSettingsDrawer(false)}
                  className="p-2 -ml-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors cursor-pointer"
                  title="Close Settings"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Ambient Mode Settings
                </h3>
              </div>
              <button
                onClick={resetSettings}
                className="p-2 rounded-full hover:bg-white/10 text-white/60 hover:text-white transition-colors cursor-pointer"
                title="Reset to Echo-Music Defaults"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Echo-Music AmbientSettingsContent */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
              {/* Section 1: Display Options */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-widest text-white/50">
                  Display Options
                </h4>

                {/* Show Music Art */}
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <ImageIcon className="w-4 h-4 text-white/65" />
                    <span className="text-sm font-medium text-white">
                      Show Music Art
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showArt}
                    onChange={(e) => updateSetting("showArt", e.target.checked)}
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </label>

                {settings.showArt && (
                  <div className="space-y-4 pl-1 pt-1">
                    {/* Music Art Size (30% - 100%) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-white/80 font-medium">
                          <Maximize2 className="w-3.5 h-3.5 text-white/55" />
                          Music Art Size
                        </span>
                        <span className="font-mono text-white/60">
                          {Math.round(settings.artScale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={1.0}
                        step={0.01}
                        value={settings.artScale}
                        onChange={(e) =>
                          updateSetting("artScale", parseFloat(e.target.value))
                        }
                        className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                      />
                    </div>

                    {/* Spacing Between Art and Lyrics (0 - 100 dp) */}
                    {settings.showLyrics && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 text-white/80 font-medium">
                            <MoveHorizontal className="w-3.5 h-3.5 text-white/55" />
                            Spacing Between Art and Lyrics
                          </span>
                          <span className="font-mono text-white/60">
                            {Math.round(settings.spacing)} dp
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={2}
                          value={settings.spacing}
                          onChange={(e) =>
                            updateSetting("spacing", parseInt(e.target.value, 10))
                          }
                          className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Show Song Name */}
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <Music className="w-4 h-4 text-white/65" />
                    <span className="text-sm font-medium text-white">
                      Show Song Name
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showTitle}
                    onChange={(e) =>
                      updateSetting("showTitle", e.target.checked)
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </label>

                {/* Show Artist Name */}
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <User className="w-4 h-4 text-white/65" />
                    <span className="text-sm font-medium text-white">
                      Show Artist Name
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showArtist}
                    onChange={(e) =>
                      updateSetting("showArtist", e.target.checked)
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </label>

                {/* Show Lyrics */}
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <FileText className="w-4 h-4 text-white/65" />
                    <span className="text-sm font-medium text-white">
                      Show Lyrics
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showLyrics}
                    onChange={(e) =>
                      updateSetting("showLyrics", e.target.checked)
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </label>

                {/* Show StandBy Clock & Progress */}
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <Clock className="w-4 h-4 text-white/65" />
                    <span className="text-sm font-medium text-white">
                      Show StandBy Clock & Progress
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showClock}
                    onChange={(e) =>
                      updateSetting("showClock", e.target.checked)
                    }
                    className="w-4 h-4 accent-white rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* Section 2: Lyrics Customization (Echo-Music AmbientSettingsScreen) */}
              {settings.showLyrics && (
                <div className="pt-4 border-t border-white/10 space-y-5">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-white/50">
                    Lyrics Customization
                  </h4>

                  {/* Lyrics Font Size (12 - 48 sp) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-white/85 font-medium">
                        <Type className="w-3.5 h-3.5 text-white/55" />
                        Lyrics Font Size
                      </span>
                      <span className="font-mono text-white/60">
                        {Math.round(settings.lyricsFontSize)} sp
                      </span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={46}
                      step={1}
                      value={settings.lyricsFontSize}
                      onChange={(e) =>
                        updateSetting(
                          "lyricsFontSize",
                          parseInt(e.target.value, 10)
                        )
                      }
                      className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                    />
                  </div>

                  {/* Lyrics Line Spacing (0.8 - 2.5) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-white/85 font-medium">
                        <AlignJustify className="w-3.5 h-3.5 text-white/55" />
                        Lyrics Line Spacing
                      </span>
                      <span className="font-mono text-white/60">
                        {settings.lyricsLineSpacing.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={2.4}
                      step={0.1}
                      value={settings.lyricsLineSpacing}
                      onChange={(e) =>
                        updateSetting(
                          "lyricsLineSpacing",
                          parseFloat(e.target.value)
                        )
                      }
                      className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                    />
                  </div>

                  {/* Lyrics Animation Style (echomusic_1, APPLE, GLOW, KARAOKE, SLIDE, FADE) */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-white/85 font-medium">
                      <Sliders className="w-3.5 h-3.5 text-white/55" />
                      <span>Lyrics Animation Style</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {ANIMATION_STYLES.map((st) => {
                        const active = settings.animationStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            onClick={() =>
                              updateSetting("animationStyle", st.id)
                            }
                            className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                              active
                                ? "bg-white text-black border-white shadow-md"
                                : "bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Apple Music Lyrics Blur */}
                  <label className="flex items-center justify-between gap-3 cursor-pointer pt-1">
                    <div className="flex items-start gap-3">
                      <Sparkles className="w-4 h-4 text-white/65 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-sm font-medium text-white">
                          Apple Music Lyrics Blur
                        </div>
                        <div className="text-xs text-white/50">
                          Progressive depth blur on inactive lines
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.lyricsAppleEffect}
                      onChange={(e) =>
                        updateSetting("lyricsAppleEffect", e.target.checked)
                      }
                      className="w-4 h-4 accent-white rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

type Listener = (props: EchoAmbientModeProps | null) => void;
let currentAmbientProps: EchoAmbientModeProps | null = null;
const ambientListeners = new Set<Listener>();

export function updateEchoAmbientState(props: EchoAmbientModeProps | null) {
  currentAmbientProps = props;
  ambientListeners.forEach((fn) => fn(props));
}

export const EchoAmbientModeHost: React.FC = () => {
  const [props, setProps] = useState<EchoAmbientModeProps | null>(
    () => currentAmbientProps
  );

  useEffect(() => {
    const listener: Listener = (next) => {
      setProps(next ? { ...next } : null);
    };
    ambientListeners.add(listener);
    if (currentAmbientProps) {
      setProps({ ...currentAmbientProps });
    }
    return () => {
      ambientListeners.delete(listener);
    };
  }, []);

  if (!props || !props.isAmbientModeOpen || !props.track) return null;
  return <EchoAmbientMode {...props} />;
};

if (typeof window !== "undefined") {
  (window as any).__updateEchoAmbientState = updateEchoAmbientState;
}

