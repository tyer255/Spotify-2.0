import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  Plus,
  Star,
  Volume2,
  X,
} from "lucide-react";

export interface ShowcaseAudiobook {
  id: string;
  title: string;
  authors: string[];
  narrators: string[];
  publisher: string;
  description: string;
  artworkUrl: string;
  accentColor: string;
  durationSec: number;
  publishDate: string;
  rating: { average: number; totalRatings: number } | null;
  chapterCount?: number;
  chapters?: Array<{ index: number; title: string; durationSec: number }>;
}

export interface Audiobook3DShowcaseProps {
  books: ShowcaseAudiobook[];
  activeBookId: string | null;
  activeBookMode: "full" | "mp3" | "sample" | null;
  isPlayingGlobal: boolean;
  resolvingPlayId: string | null;
  isSaved: (id: string) => boolean;
  onPlayBook: (book: ShowcaseAudiobook) => void;
  onPreviewBook: (book: ShowcaseAudiobook) => void;
  onToggleSave: (book: ShowcaseAudiobook) => void;
  onOpenFullDetails?: (book: ShowcaseAudiobook) => void;
  onPrewarmBook?: (book: ShowcaseAudiobook) => void;
  className?: string;
}

const FALLBACK_TINTS = [
  "#173b4d",
  "#1c3630",
  "#2f2738",
  "#4c1f27",
  "#1e2d48",
  "#3b2a1e",
];

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

interface DynamicTintPalette {
  stageGradient: string;
  detailGradient: string;
  glowRgba: string;
  spineBg: string;
  backBg: string;
  edgeHex: string;
  accentRgb: [number, number, number];
}

function buildDynamicBookPalette(hex?: string, seedId = ""): DynamicTintPalette {
  const fallback = FALLBACK_TINTS[hashString(seedId) % FALLBACK_TINTS.length];
  const validHex = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;

  const r = parseInt(validHex.slice(1, 3), 16);
  const g = parseInt(validHex.slice(3, 5), 16);
  const b = parseInt(validHex.slice(5, 7), 16);

  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  let sr = 38;
  let sg = 40;
  let sb = 48;

  if (sat >= 0.08) {
    const targetLum = 0.22;
    const scale = lum > 0.04 ? Math.min(1.15, Math.max(0.3, targetLum / lum)) : 1;
    sr = Math.min(126, Math.max(18, Math.round(r * scale)));
    sg = Math.min(110, Math.max(18, Math.round(g * scale)));
    sb = Math.min(128, Math.max(22, Math.round(b * scale)));
  }

  const deepR = Math.max(10, Math.round(sr * 0.42));
  const deepG = Math.max(10, Math.round(sg * 0.42));
  const deepB = Math.max(13, Math.round(sb * 0.46));

  const spineR = Math.max(16, Math.round(sr * 0.78));
  const spineG = Math.max(16, Math.round(sg * 0.78));
  const spineB = Math.max(20, Math.round(sb * 0.82));

  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  const spineBg = `#${toHex(spineR)}${toHex(spineG)}${toHex(spineB)}`;
  const backBg = `#${toHex(Math.max(14, Math.round(sr * 0.58)))}${toHex(
    Math.max(14, Math.round(sg * 0.58))
  )}${toHex(Math.max(17, Math.round(sb * 0.62)))}`;

  return {
    stageGradient: `radial-gradient(115% 95% at 50% 18%, rgba(${sr}, ${sg}, ${sb}, 0.58) 0%, rgba(${deepR}, ${deepG}, ${deepB}, 0.88) 54%, #101014 100%)`,
    detailGradient: `radial-gradient(110% 100% at 28% 44%, rgba(${sr}, ${sg}, ${sb}, 0.68) 0%, rgba(${deepR}, ${deepG}, ${deepB}, 0.94) 56%, #0c0c10 100%)`,
    glowRgba: `rgba(${Math.min(220, sr + 45)}, ${Math.min(220, sg + 45)}, ${Math.min(230, sb + 50)}, 0.24)`,
    spineBg,
    backBg,
    edgeHex: "#e8dfd0",
    accentRgb: [sr, sg, sb],
  };
}

function formatDurationLabel(sec?: number): string {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  if (total <= 0) return "";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) {
    return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
  }
  return `${Math.max(1, mins)} min`;
}

function extractYear(dateStr?: string): string {
  if (!dateStr) return "";
  const match = String(dateStr).match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : "";
}

function stripHtml(text?: string): string {
  if (!text) return "";
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

const OPEN_TAG_OFF = ["opacity-0", "scale-[0.92]"];
const OPEN_TAG_ON = ["opacity-100", "scale-100"];

export const Audiobook3DShowcase: React.FC<Audiobook3DShowcaseProps> = ({
  books,
  activeBookId,
  activeBookMode,
  isPlayingGlobal,
  resolvingPlayId,
  isSaved,
  onPlayBook,
  onPreviewBook,
  onToggleSave,
  onOpenFullDetails,
  onPrewarmBook,
  className = "",
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const openTagRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dpRef = useRef<HTMLDivElement | null>(null);
  const shiftCarouselRef = useRef<(dir: 1 | -1) => void>(() => {});
  const closeBookRef = useRef<() => void>(() => {});

  const booksRef = useRef<ShowcaseAudiobook[]>(books);
  booksRef.current = books;

  const onPrewarmRef = useRef(onPrewarmBook);
  onPrewarmRef.current = onPrewarmBook;

  const [uiMode, setUiMode] = useState<"hero" | "opening" | "detail" | "closing">("hero");
  const [selectedBook, setSelectedBook] = useState<ShowcaseAudiobook | null>(null);
  const [centerIndex, setCenterIndex] = useState<number>(books.length > 1 ? 1 : 0);
  const [mounted, setMounted] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const booksSignature = useMemo(() => books.map((b) => b.id).join("|"), [books]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    setSelectedBook(null);
    setUiMode("hero");
    setCenterIndex(booksRef.current.length > 1 ? 1 : 0);
  }, [booksSignature]);

  useEffect(() => {
    const root = rootRef.current;
    const canvasEl = canvasRef.current;
    const currentBooks = booksRef.current;
    if (!root || !canvasEl || currentBooks.length === 0) return;

    let cancelled = false;
    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const setT = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timeouts.push(id);
      return id;
    };

    const RM = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isNarrowViewport = window.matchMedia("(max-width: 900px)").matches;
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

    class Spring {
      v: number;
      t: number;
      vel: number;
      k: number;
      d: number;
      constructor(v: number, k?: number, d?: number) {
        this.v = v;
        this.t = v;
        this.vel = 0;
        this.k = k || 120;
        this.d = d || 14;
      }
      set(v: number) {
        this.v = v;
        this.t = v;
        this.vel = 0;
        return this;
      }
      update(dt: number) {
        const a = this.k * (this.t - this.v) - this.d * this.vel;
        this.vel += a * dt;
        this.v += this.vel * dt;
        return this.v;
      }
    }

    function mkCanvas(w: number, h: number) {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    }

    function drawSpaced(
      ctx: CanvasRenderingContext2D,
      text: string,
      cx: number,
      y: number,
      ls: number
    ) {
      const prev = ctx.textAlign;
      ctx.textAlign = "left";
      const chars = [...text];
      let tot = 0;
      const ws = chars.map((ch) => {
        const w = ctx.measureText(ch).width;
        tot += w;
        return w;
      });
      tot += ls * Math.max(0, chars.length - 1);
      let px = cx - tot / 2;
      chars.forEach((ch, i) => {
        ctx.fillText(ch, px, y);
        px += ws[i] + ls;
      });
      ctx.textAlign = prev;
    }

    function roundRectPath(
      ctx: CanvasRenderingContext2D,
      px: number,
      py: number,
      w: number,
      h: number,
      r: number
    ) {
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.arcTo(px + w, py, px + w, py + h, r);
      ctx.arcTo(px + w, py + h, px, py + h, r);
      ctx.arcTo(px, py + h, px, py, r);
      ctx.arcTo(px, py, px + w, py, r);
      ctx.closePath();
    }

    function wrapLines(
      ctx: CanvasRenderingContext2D,
      text: string,
      maxW: number,
      maxLines: number
    ): string[] {
      const words = text.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let line = "";
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = word;
          if (lines.length === maxLines - 1) break;
        } else {
          line = test;
        }
      }
      if (line) {
        let finalLine = line;
        if (lines.length === maxLines - 1 && words.length > 0) {
          while (finalLine.length > 1 && ctx.measureText(finalLine + "…").width > maxW) {
            finalLine = finalLine.slice(0, -1);
          }
          if (finalLine !== line) finalLine += "…";
        }
        lines.push(finalLine);
      }
      return lines.slice(0, maxLines);
    }

    function trimToWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
      if (ctx.measureText(text).width <= maxW) return text;
      let t = text;
      while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
      return t + "…";
    }

    // Detect software WebGL cleanly before configuring renderer
    let isSoftwareGl = false;
    try {
      const probe = document.createElement("canvas");
      const glProbe =
        probe.getContext("webgl2") ||
        probe.getContext("webgl") ||
        (probe.getContext("experimental-webgl") as WebGLRenderingContext | null);
      if (glProbe) {
        const dbg = glProbe.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const rendererStr = String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
          if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr)) {
            isSoftwareGl = true;
          }
        }
      }
    } catch {}

    const lowPowerDevice =
      RM || isSoftwareGl || isNarrowViewport || (navigator.hardwareConcurrency ?? 8) <= 4;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: !lowPowerDevice,
        alpha: true,
        powerPreference: isSoftwareGl ? "low-power" : "high-performance",
      });
      setWebglFailed(false);
    } catch {
      setWebglFailed(true);
      return;
    }

    const glCtx = renderer.getContext();
    let contextLost = false;

    const dims = { w: 1, h: 1 };
    const maxPixelRatio = isSoftwareGl ? 1 : lowPowerDevice ? 1.25 : Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(maxPixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = !lowPowerDevice;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const ANISO = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    camera.position.set(0, 0.1, 9.6);

    // Studio procedural environment reflection map
    function envBlob(
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      r: number,
      rgb: string,
      a: number
    ) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    {
      const c = mkCanvas(512, 256);
      const x = c.getContext("2d")!;
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#5c6478");
      g.addColorStop(0.55, "#232630");
      g.addColorStop(1, "#090a0f");
      x.fillStyle = g;
      x.fillRect(0, 0, 512, 256);
      envBlob(x, 145, 62, 105, "255,255,255", 0.92);
      envBlob(x, 400, 88, 65, "255,232,205", 0.45);
      envBlob(x, 256, 165, 110, "195,212,245", 0.22);
      const tx = new THREE.CanvasTexture(c);
      tx.mapping = THREE.EquirectangularReflectionMapping;
      tx.colorSpace = THREE.SRGBColorSpace;
      const pmrem = new THREE.PMREMGenerator(renderer);
      envRenderTarget = pmrem.fromEquirectangular(tx);
      scene.environment = envRenderTarget.texture;
      tx.dispose();
      pmrem.dispose();
    }

    // Three-point studio lighting (calibrated to preserve vibrant covers without glare)
    const hemi = new THREE.HemisphereLight(0xcbd5f0, 0x0e1018, 0.38);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffaf2, 0.88);
    key.position.set(3.5, 5, 6);
    if (!lowPowerDevice) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -4.2;
      key.shadow.camera.right = 4.2;
      key.shadow.camera.top = 4.2;
      key.shadow.camera.bottom = -4.2;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 20;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.02;
    }
    scene.add(key);

    const fillLight = new THREE.DirectionalLight(0xb8c8f5, 0.24);
    fillLight.position.set(-4.2, 1.2, 4.2);
    scene.add(fillLight);

    const rim = new THREE.DirectionalLight(0xffe4d6, 0.28);
    rim.position.set(-2, 3.2, -5.2);
    scene.add(rim);

    const bookRoot = new THREE.Group();
    scene.add(bookRoot);

    const allocatedTextures: THREE.Texture[] = [];
    function registerTex(t: THREE.Texture) {
      allocatedTextures.push(t);
      return t;
    }

    function tex(c: HTMLCanvasElement) {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = ANISO;
      return registerTex(t);
    }

    function noiseTexture(base: number, amp: number, scratches: boolean) {
      const s = 256;
      const c = mkCanvas(s, s);
      const x = c.getContext("2d")!;
      const img = x.createImageData(s, s);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = base + (Math.random() - 0.5) * 2 * amp;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      if (scratches) {
        x.strokeStyle = "rgba(200,200,200,.22)";
        x.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          x.beginPath();
          const y = Math.random() * s;
          x.moveTo(0, y);
          x.lineTo(s, y + (Math.random() - 0.5) * 20);
          x.stroke();
        }
      }
      return registerTex(new THREE.CanvasTexture(c));
    }

    const laminateBump = noiseTexture(128, 10, true);
    const clothBump = (() => {
      const s = 128;
      const c = mkCanvas(s, s);
      const x = c.getContext("2d")!;
      x.fillStyle = "#808080";
      x.fillRect(0, 0, s, s);
      for (let i = 0; i < s; i += 2) {
        x.fillStyle = i % 4 === 0 ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.22)";
        x.fillRect(i, 0, 1, s);
        x.fillRect(0, i, s, 1);
      }
      return registerTex(new THREE.CanvasTexture(c));
    })();

    function striationTexture(vertical: boolean) {
      const s = 512;
      const c = mkCanvas(s, s);
      const x = c.getContext("2d")!;
      x.fillStyle = "#ece4d2";
      x.fillRect(0, 0, s, s);
      let p = 0;
      while (p < s) {
        const w = 1 + Math.random() * 2.4;
        const tone = Math.random();
        x.fillStyle =
          tone < 0.12
            ? "rgba(140,125,95,.5)"
            : tone < 0.5
            ? "rgba(255,255,252,.55)"
            : "rgba(190,178,150,.45)";
        if (vertical) x.fillRect(p, 0, w, s);
        else x.fillRect(0, p, s, w);
        p += w + 0.6 + Math.random() * 1.6;
      }
      for (let i = 0; i < 2000; i++) {
        x.fillStyle = `rgba(120,108,84,${(Math.random() * 0.1).toFixed(3)})`;
        x.fillRect(Math.random() * s, Math.random() * s, 1.2, 1.2);
      }
      return tex(c);
    }

    const striV = striationTexture(true);
    const striH = striationTexture(false);

    const endpaperTex = (() => {
      const s = 512;
      const c = mkCanvas(s, s);
      const x = c.getContext("2d")!;
      x.fillStyle = "#f3edde";
      x.fillRect(0, 0, s, s);
      for (let i = 0; i < 1200; i++) {
        x.fillStyle = `rgba(120,105,70,${(0.04 + Math.random() * 0.08).toFixed(3)})`;
        x.fillRect(Math.random() * s, Math.random() * s, 1.4, 1.4);
      }
      const g = x.createLinearGradient(0, 0, s, 0);
      g.addColorStop(0, "rgba(0,0,0,.07)");
      g.addColorStop(0.12, "rgba(0,0,0,0)");
      g.addColorStop(0.88, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,.07)");
      x.fillStyle = g;
      x.fillRect(0, 0, s, s);
      return tex(c);
    })();

    const blobTex = (() => {
      const s = 256;
      const c = mkCanvas(s, s);
      const x = c.getContext("2d")!;
      const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(0,0,0,.82)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, s, s);
      return registerTex(new THREE.CanvasTexture(c));
    })();

    // Editorial Hardcover Front Jacket — frames square Spotify covers cleanly with ZERO distortion
    function paintHardcoverJacket(
      book: ShowcaseAudiobook,
      palette: DynamicTintPalette,
      artImg?: HTMLImageElement | null
    ): HTMLCanvasElement {
      const w = 1024;
      const h = 1536;
      const c = mkCanvas(w, h);
      const x = c.getContext("2d")!;

      const [ar, ag, ab] = palette.accentRgb;
      const grad = x.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgb(${Math.min(255, Math.round(ar * 1.15))}, ${Math.min(255, Math.round(ag * 1.15))}, ${Math.min(255, Math.round(ab * 1.15))})`);
      grad.addColorStop(0.58, palette.spineBg);
      grad.addColorStop(1, palette.backBg);
      x.fillStyle = grad;
      x.fillRect(0, 0, w, h);

      // Subtle tactile book-cloth weave highlights
      x.fillStyle = "rgba(255,255,255,0.035)";
      for (let i = 0; i < 650; i++) {
        x.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }

      // Spine crease shadow on the left edge of the front hardcover
      const crease = x.createLinearGradient(0, 0, 56, 0);
      crease.addColorStop(0, "rgba(0,0,0,0.42)");
      crease.addColorStop(0.35, "rgba(255,255,255,0.08)");
      crease.addColorStop(0.55, "rgba(0,0,0,0.18)");
      crease.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = crease;
      x.fillRect(0, 0, 56, h);

      const authorText = book.authors[0] || book.publisher || "Audiobook";

      if (artImg && artImg.naturalWidth > 0) {
        // Framed square Spotify artwork in upper showcase area (100% undistorted 1:1)
        const padX = 82;
        const artSize = w - padX * 2; // 860x860
        const artY = 92;

        // Soft recessed jacket shadow behind square cover
        x.save();
        x.shadowColor = "rgba(0,0,0,0.55)";
        x.shadowBlur = 42;
        x.shadowOffsetY = 18;
        roundRectPath(x, padX, artY, artSize, artSize, 24);
        x.fillStyle = "#111";
        x.fill();
        x.restore();

        // Draw crisp square artwork clipped cleanly
        x.save();
        roundRectPath(x, padX, artY, artSize, artSize, 24);
        x.clip();
        const imgAspect = artImg.naturalWidth / Math.max(1, artImg.naturalHeight);
        let sx = 0;
        let sy = 0;
        let sw = artImg.naturalWidth;
        let sh = artImg.naturalHeight;
        if (imgAspect > 1) {
          sw = sh;
          sx = (artImg.naturalWidth - sw) / 2;
        } else if (imgAspect < 1) {
          sh = sw;
          sy = (artImg.naturalHeight - sh) / 2;
        }
        x.drawImage(artImg, sx, sy, sw, sh, padX, artY, artSize, artSize);
        x.restore();

        // Hairline specular frame around cover art
        roundRectPath(x, padX, artY, artSize, artSize, 24);
        x.strokeStyle = "rgba(255,255,255,0.22)";
        x.lineWidth = 3;
        x.stroke();

        // Editorial typography block below artwork
        x.textAlign = "left";
        x.fillStyle = "rgba(255,255,255,0.96)";
        x.font = '700 54px system-ui, -apple-system, "Segoe UI", sans-serif';
        const titleLines = wrapLines(x, book.title, artSize, 2);
        let textY = artY + artSize + 92;
        titleLines.forEach((ln) => {
          x.fillText(ln, padX, textY);
          textY += 66;
        });

        x.fillStyle = "rgba(255,255,255,0.72)";
        x.font = '500 36px system-ui, -apple-system, "Segoe UI", sans-serif';
        x.fillText(trimToWidth(x, authorText, artSize), padX, textY + 14);

        // Bottom edition hairline + duration seal
        const sealY = h - 98;
        x.fillStyle = "rgba(255,255,255,0.18)";
        x.fillRect(padX, sealY - 46, artSize, 2);

        x.fillStyle = "rgba(255,255,255,0.58)";
        x.font = '700 24px system-ui, -apple-system, "Segoe UI", sans-serif';
        x.fillText("AUDIOBOOK EDITION", padX, sealY);

        const dur = formatDurationLabel(book.durationSec);
        if (dur) {
          x.textAlign = "right";
          x.fillStyle = "rgba(255,255,255,0.72)";
          x.font = '600 26px system-ui, -apple-system, "Segoe UI", sans-serif';
          x.fillText(dur.toUpperCase(), padX + artSize, sealY);
        }
        x.textAlign = "left";
      } else {
        // Immediate refined typographic hardcover fallback while artwork loads
        x.strokeStyle = "rgba(255,255,255,0.22)";
        x.lineWidth = 3;
        x.strokeRect(72, 72, w - 144, h - 144);

        x.fillStyle = "#ffffff";
        x.textAlign = "center";
        x.font = "700 72px Georgia, serif";
        const lines = wrapLines(x, book.title, w * 0.76, 4);
        const startY = h * 0.43 - ((lines.length - 1) * 86) / 2;
        lines.forEach((l, idx) => x.fillText(l, w / 2, startY + idx * 86));

        x.fillStyle = "rgba(255,255,255,0.78)";
        x.font = "italic 38px Georgia, serif";
        x.fillText(trimToWidth(x, authorText, w * 0.74), w / 2, startY + lines.length * 86 + 64);
      }

      return c;
    }

    function paintBack(book: ShowcaseAudiobook, palette: DynamicTintPalette): HTMLCanvasElement {
      const w = 1024;
      const h = 1536;
      const c = mkCanvas(w, h);
      const x = c.getContext("2d")!;
      x.fillStyle = palette.backBg;
      x.fillRect(0, 0, w, h);

      x.fillStyle = "rgba(255,255,255,0.75)";
      x.font = '700 32px system-ui, -apple-system, "Segoe UI", sans-serif';
      x.fillText(trimToWidth(x, book.title.toUpperCase(), w - 260), 130, 210);

      const cleanDesc = stripHtml(book.description) || "Listen to the full unabridged audiobook on Headphonix.";
      x.fillStyle = "rgba(255,255,255,0.52)";
      x.font = '400 30px Georgia, serif';
      const blurbLines = wrapLines(x, cleanDesc, w - 260, 10);
      blurbLines.forEach((ln, idx) => {
        x.fillText(ln, 130, 310 + idx * 54);
      });

      // Publisher & barcode block at bottom
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.beginPath();
      x.arc(166, h - 186, 24, 0, Math.PI * 2);
      x.fill();

      x.fillStyle = "#ffffff";
      roundRectPath(x, w - 330, h - 262, 236, 152, 8);
      x.fill();
      x.fillStyle = "#111111";
      let bx = w - 310;
      const seed = hashString(book.id);
      let step = 0;
      while (bx < w - 118) {
        const bw = 2 + ((seed + step * 17) % 5);
        if ((seed + step * 7) % 3 !== 0) x.fillRect(bx, h - 242, bw, 96);
        bx += bw + 3;
        step++;
      }
      x.font = "500 21px Arial";
      x.textAlign = "center";
      x.fillText("HEADPHONIX AUDIO", w - 212, h - 124);
      x.textAlign = "left";
      return c;
    }

    function paintSpine(book: ShowcaseAudiobook, palette: DynamicTintPalette): HTMLCanvasElement {
      const w = 220;
      const h = 1536;
      const c = mkCanvas(w, h);
      const x = c.getContext("2d")!;
      x.fillStyle = palette.spineBg;
      x.fillRect(0, 0, w, h);

      x.save();
      x.translate(w / 2, h / 2);
      x.rotate(Math.PI / 2);
      x.fillStyle = "#f5f3ef";
      x.font = '700 40px system-ui, -apple-system, "Segoe UI", sans-serif';
      const spineTitle = trimToWidth(x, book.title.toUpperCase(), h * 0.56);
      drawSpaced(x, spineTitle, -h * 0.1, 14, 4);

      x.globalAlpha = 0.78;
      x.font = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
      const authorShort = trimToWidth(x, (book.authors[0] || "").toUpperCase(), h * 0.25);
      if (authorShort) drawSpaced(x, authorShort, h * 0.34, 8, 3);
      x.globalAlpha = 1;
      x.restore();

      x.fillStyle = "rgba(255,255,255,0.45)";
      x.fillRect(w / 2 - 26, 92, 52, 3);
      x.fillRect(w / 2 - 26, h - 95, 52, 3);
      return c;
    }

    function makeIndexPageTex(book: ShowcaseAudiobook) {
      const w = 1024;
      const h = 1536;
      const c = mkCanvas(w, h);
      const x = c.getContext("2d")!;
      x.fillStyle = "#f4efdf";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "rgba(130,110,80,0.07)";
      for (let i = 0; i < 1200; i++) x.fillRect(Math.random() * w, Math.random() * h, 1.1, 1.1);

      x.fillStyle = "#2b2620";
      x.textAlign = "center";
      x.font = "700 76px Georgia, serif";
      x.fillText("CHAPTERS", w / 2, 185);
      x.globalAlpha = 0.26;
      x.fillRect(210, 222, w - 420, 3);
      x.globalAlpha = 1;

      const list =
        book.chapters && book.chapters.length > 0
          ? book.chapters.slice(0, 9).map((ch) => ch.title)
          : [
              "Opening Credits",
              "Part I — The Beginning",
              "Chapter 1",
              "Chapter 2",
              "Chapter 3",
              "Chapter 4",
              "Chapter 5",
              "Closing Notes",
            ];

      x.textAlign = "left";
      x.font = "500 42px Georgia, serif";
      let y = 324;
      for (let i = 0; i < list.length; i++) {
        const n = String(i + 1).padStart(2, "0");
        const chDur = book.chapters?.[i]?.durationSec;
        const rightLabel = chDur ? formatDurationLabel(chDur) : `${String(7 + i * 14).padStart(2, "0")}m`;
        const left = `${n}. ${trimToWidth(x, list[i], 580)}`;
        x.fillStyle = "#2b2620";
        x.fillText(left, 130, y);
        x.textAlign = "right";
        x.fillStyle = "#695c4e";
        x.font = "400 34px Georgia, serif";
        x.fillText(rightLabel, w - 130, y);
        x.font = "500 42px Georgia, serif";
        x.textAlign = "left";
        x.globalAlpha = 0.2;
        x.fillRect(130, y + 18, w - 260, 2);
        x.globalAlpha = 1;
        y += 116;
      }
      return tex(c);
    }

    // Book geometry & shared materials (exact dimensions from pasted showcase)
    const N = currentBooks.length;
    const VISIBLE = Math.min(3, N);

    const W = 1.42;
    const H = 2.14;
    const T = 0.34;
    const CT = 0.032;
    const OV = 0.05;
    const PAGE_N = lowPowerDevice ? 6 : 10;
    const BACK_PAGE_N = lowPowerDevice ? 3 : 5;
    const PW = W - 0.02;
    const PH = H - 0.02;
    const BLOCK_D = 0.245;
    const BLOCK_Z = -0.0205;
    const PIVOT_Z = T / 2 + CT / 2;
    const BPIVOT_Z = -(T / 2 + CT / 2);
    const HINGE_OVERLAP = 0.05;

    const coverGeo = new THREE.BoxGeometry(W + OV, H + OV * 2, CT);
    const blockGeo = new THREE.BoxGeometry(W - 0.015, H, BLOCK_D);
    const pageGeo = new THREE.PlaneGeometry(PW, PH);
    const spineGeo = new THREE.BoxGeometry(0.028, H + OV * 2, T + CT * 2 + 0.006);
    const hitGeo = new THREE.BoxGeometry(1.8, 2.5, 1.15);
    const blobGeo = new THREE.PlaneGeometry(1, 1);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    function std(o: THREE.MeshStandardMaterialParameters) {
      return new THREE.MeshStandardMaterial(Object.assign({ metalness: 0.02 }, o));
    }

    const paperFlat = std({ color: 0xf2ecdd, roughness: 0.95, envMapIntensity: 0.2 });
    const striMatV = std({ map: striV, bumpMap: striV, bumpScale: 0.0025, roughness: 0.95, envMapIntensity: 0.2 });
    const striMatH = std({ map: striH, bumpMap: striH, bumpScale: 0.0025, roughness: 0.95, envMapIntensity: 0.2 });
    const endpaperMat = std({ map: endpaperTex, roughness: 0.9, envMapIntensity: 0.25 });
    const pageMats = [0xf4eee0, 0xf1ebdb, 0xf6f0e3].map((c) =>
      std({ color: c, roughness: 0.92, envMapIntensity: 0.22, side: THREE.DoubleSide })
    );

    type ExitSeg = {
      d: number;
      from: number;
      to: number;
      ease: (t: number) => number;
      end?: () => void;
    };

    type Book3D = {
      book: ShowcaseAudiobook;
      index: number;
      root: THREE.Group;
      float: THREE.Group;
      pivot: THREE.Group;
      backPivot: THREE.Group;
      frontMesh: THREE.Mesh;
      spine: THREE.Mesh;
      block: THREE.Mesh;
      pages: THREE.Group[];
      pageF: number[];
      pagesB: THREE.Group[];
      pageFB: number[];
      hit: THREE.Mesh;
      springs: Record<string, Spring>;
      phase: number;
      slotScale: number;
      hitEdge: number | null;
      scr: { x: number; y: number };
      orbY: number;
      orbYv: number;
      orbPhase: string;
      orbTarget: number;
      orbXs: Spring;
      exit: { segs: ExitSeg[]; i: number; t: number } | null;
    };

    const bookInstances: Book3D[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    function loadCoverJacket(
      material: THREE.MeshStandardMaterial,
      book: ShowcaseAudiobook,
      palette: DynamicTintPalette
    ) {
      const initialTex = tex(paintHardcoverJacket(book, palette, null));
      material.map = initialTex;
      material.needsUpdate = true;

      if (!book.artworkUrl) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        if (cancelled) return;
        const compositedTex = tex(paintHardcoverJacket(book, palette, img));
        const prevMap = material.map;
        material.map = compositedTex;
        material.needsUpdate = true;
        if (prevMap && prevMap !== compositedTex) {
          prevMap.dispose();
        }
      };
      img.src = book.artworkUrl;
    }

    function buildBook(book: ShowcaseAudiobook, index: number): Book3D {
      const palette = buildDynamicBookPalette(book.accentColor, book.id);
      const bRoot = new THREE.Group();
      const bFloat = new THREE.Group();
      bRoot.add(bFloat);
      bookRoot.add(bRoot);

      const indexPageMat = std({
        map: makeIndexPageTex(book),
        roughness: 0.92,
        envMapIntensity: 0.2,
        side: THREE.DoubleSide,
      });

      const mEdge = std({
        color: palette.edgeHex,
        bumpMap: laminateBump,
        bumpScale: 0.0035,
        roughness: 0.68,
        envMapIntensity: 0.3,
      });
      const mFront = std({
        bumpMap: laminateBump,
        bumpScale: 0.003,
        roughness: 0.5,
        envMapIntensity: 0.28,
      });
      const mBack = std({
        map: tex(paintBack(book, palette)),
        bumpMap: laminateBump,
        bumpScale: 0.0035,
        roughness: 0.58,
        envMapIntensity: 0.26,
      });
      const mSpine = std({
        map: tex(paintSpine(book, palette)),
        bumpMap: clothBump,
        bumpScale: 0.006,
        roughness: 0.78,
        envMapIntensity: 0.22,
      });

      loadCoverJacket(mFront, book, palette);

      const backPivot = new THREE.Group();
      backPivot.position.set(-W / 2 - HINGE_OVERLAP, 0, BPIVOT_Z);
      const backMesh = new THREE.Mesh(coverGeo, [mEdge, mEdge, mEdge, mEdge, endpaperMat, mBack]);
      backMesh.position.x = (W + OV) / 2;
      backMesh.castShadow = backMesh.receiveShadow = !lowPowerDevice;
      backPivot.add(backMesh);
      bFloat.add(backPivot);

      const pivot = new THREE.Group();
      pivot.position.set(-W / 2 - HINGE_OVERLAP, 0, PIVOT_Z);
      const frontMesh = new THREE.Mesh(coverGeo, [mEdge, mEdge, mEdge, mEdge, mFront, endpaperMat]);
      frontMesh.position.x = (W + OV) / 2;
      frontMesh.castShadow = frontMesh.receiveShadow = !lowPowerDevice;
      pivot.add(frontMesh);
      bFloat.add(pivot);

      const spine = new THREE.Mesh(spineGeo, mSpine);
      spine.position.set(-W / 2 - 0.013, 0, 0);
      spine.castShadow = !lowPowerDevice;
      bFloat.add(spine);

      const block = new THREE.Mesh(blockGeo, [
        striMatV,
        paperFlat,
        striMatH,
        striMatH,
        paperFlat,
        paperFlat,
      ]);
      block.position.set(-0.0075, 0, BLOCK_Z);
      block.castShadow = block.receiveShadow = !lowPowerDevice;
      bFloat.add(block);

      const pages: THREE.Group[] = [];
      const pageF: number[] = [];
      for (let i = 0; i < PAGE_N; i++) {
        const pp = new THREE.Group();
        pp.position.set(-W / 2 + 0.01, (Math.random() - 0.5) * 0.006, 0.166 - i * 0.0042);
        const pm = new THREE.Mesh(pageGeo, i === 0 ? indexPageMat : pageMats[i % 3]);
        pm.position.x = PW / 2;
        pm.rotation.z = (Math.random() - 0.5) * 0.006;
        pp.add(pm);
        bFloat.add(pp);
        pages.push(pp);
        pageF.push(0.3 * Math.pow(1 - i / PAGE_N, 2.6));
      }

      const pagesB: THREE.Group[] = [];
      const pageFB: number[] = [];
      for (let i = 0; i < BACK_PAGE_N; i++) {
        const pp = new THREE.Group();
        pp.position.set(-W / 2 + 0.01, (Math.random() - 0.5) * 0.006, -0.166 + i * 0.0042);
        const pm = new THREE.Mesh(pageGeo, pageMats[i % 3]);
        pm.position.x = PW / 2;
        pm.rotation.z = (Math.random() - 0.5) * 0.006;
        pp.add(pm);
        bFloat.add(pp);
        pagesB.push(pp);
        pageFB.push(0.3 * Math.pow(1 - i / BACK_PAGE_N, 2.6));
      }

      const blob = new THREE.Mesh(
        blobGeo,
        new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.42, depthWrite: false })
      );
      blob.scale.set(3.1, 3.9, 1);
      blob.position.set(0.1, -0.3, -0.85);
      blob.renderOrder = -5;
      bRoot.add(blob);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      bFloat.add(hit);

      const springs: Record<string, Spring> = {
        px: new Spring(0, 17, 6.8),
        py: new Spring(0, 17, 6.8),
        pz: new Spring(0, 17, 6.8),
        rx: new Spring(0, 17, 6.8),
        ry: new Spring(0, 17, 6.8),
        rz: new Spring(0, 17, 6.8),
        sc: new Spring(1, 17, 6.8),
        tiltX: new Spring(0, 120, 13),
        tiltY: new Spring(0, 120, 13),
        lift: new Spring(0, 120, 13),
        cover: new Spring(0, 90, 12),
        coverB: new Spring(0, 90, 12),
        drag: new Spring(0, 160, 16),
      };

      const instance: Book3D = {
        book,
        index,
        root: bRoot,
        float: bFloat,
        pivot,
        backPivot,
        frontMesh,
        spine,
        block,
        pages,
        pageF,
        pagesB,
        pageFB,
        hit,
        springs,
        phase: Math.random() * Math.PI * 2,
        slotScale: 1,
        hitEdge: null,
        scr: { x: 0, y: 0 },
        orbY: 0,
        orbYv: 0,
        orbPhase: "idle",
        orbTarget: 0,
        orbXs: new Spring(0, 60, 12),
        exit: null,
      };
      bookInstances.push(instance);
      return instance;
    }

    currentBooks.forEach(buildBook);
    const bookByHit = (m: THREE.Object3D) => bookInstances.find((b) => b.hit === m) || null;

    // State machine & slots (preserving exact 3-slot geometry & open-book framing)
    const state: {
      mode: "hero" | "opening" | "detail" | "closing";
      selected: Book3D | null;
      hovered: Book3D | null;
      pillLock: Book3D | null;
      kbIndex: number;
    } = { mode: "hero", selected: null, hovered: null, pillLock: null, kbIndex: -1 };

    type Slot = { p: [number, number, number]; r: [number, number, number]; s: number };
    const SLOTS: { hero: Slot[]; detail: Slot | null; portrait: boolean } = {
      hero: [],
      detail: null,
      portrait: false,
    };

    function computeSlots() {
      const a = dims.w / Math.max(1, dims.h);
      const portrait = a < 0.88;
      const fit = portrait ? clamp(a / 1.02, 0.42, 0.78) : clamp(a / 1.62, 0.56, 1.02);
      bookRoot.scale.setScalar(fit);
      bookRoot.position.y = -(1 - fit) * 0.22;
      SLOTS.portrait = portrait;

      if (VISIBLE === 1) {
        SLOTS.hero = [{ p: [0, -0.24, 0.6], r: [-0.05, -0.1, -0.025], s: 1.32 }];
      } else if (VISIBLE === 2) {
        SLOTS.hero = [
          { p: [-1.1, -0.35, 0.2], r: [-0.045, 0.25, 0.1], s: 1.24 },
          { p: [1.1, -0.35, 0.2], r: [-0.045, -0.25, -0.1], s: 1.24 },
        ];
      } else {
        SLOTS.hero = SLOTS.portrait
          ? [
              { p: [-1.34, -0.52, -0.12], r: [-0.045, 0.4, 0.185], s: 1.22 },
              { p: [0.16, -0.18, 0.6], r: [-0.05, -0.1, -0.035], s: 1.34 },
              { p: [1.58, -0.56, -0.34], r: [-0.045, -0.42, -0.17], s: 1.22 },
            ]
          : [
              { p: [-2.05, -0.52, -0.12], r: [-0.045, 0.4, 0.185], s: 1.22 },
              { p: [0.22, -0.3, 0.6], r: [-0.05, -0.1, -0.035], s: 1.32 },
              { p: [2.35, -0.58, -0.34], r: [-0.045, -0.42, -0.17], s: 1.22 },
            ];
      }

      if (SLOTS.portrait) {
        const el = dpRef.current;
        const panelH = el && el.offsetHeight > 40 ? el.offsetHeight : dims.h * 0.46;
        const gap = dims.h * 0.03;
        const navB = dims.h * 0.08;
        const freeTop = navB;
        const freeBot = Math.max(dims.h - panelH - gap, freeTop + 145);
        const midPx = (freeTop + freeBot) / 2;
        const T13 = 0.23087;
        const camZp = 9.9;
        const zw = 0.8 * fit;
        const rootY = -(1 - fit) * 0.22;
        const yw = 0.1 + (1 - (2 * midPx) / dims.h) * T13 * (camZp - zw);
        const availW = (((freeBot - freeTop) * 0.9) / dims.h) * 2 * T13 * (camZp - zw);
        const s = clamp(availW / fit / 2.65, 0.44, 0.92);
        SLOTS.detail = { p: [0, (yw - rootY) / fit, 0.8], r: [-0.02, -0.4, 0.06], s };
      } else {
        SLOTS.detail = { p: [-1.72, 0.0, 0.85], r: [0.02, -0.44, 0.08], s: 1.06 };
      }
    }

    function setTargets(b: Book3D, slot: Slot) {
      const s = b.springs;
      s.px.t = slot.p[0];
      s.py.t = slot.p[1];
      s.pz.t = slot.p[2];
      s.rx.t = slot.r[0];
      s.ry.t = slot.r[1];
      s.rz.t = slot.r[2];
      b.slotScale = slot.s;
    }

    const EASE = {
      hold: () => 1,
      outQuad: (t: number) => 1 - (1 - t) * (1 - t),
      outQuint: (t: number) => 1 - Math.pow(1 - t, 5),
      inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
    };
    const LIFT = 0.38;
    const CLEAR = 4.2;

    function playY(b: Book3D, segs: ExitSeg[]) {
      b.exit = { segs, i: 0, t: 0 };
    }

    function stepY(b: Book3D, dt: number) {
      const ex = b.exit!;
      const s = b.springs;
      ex.t += dt;
      let seg = ex.segs[ex.i];
      while (seg && ex.t >= seg.d) {
        ex.t -= seg.d;
        s.py.v = seg.to;
        if (seg.end) seg.end();
        seg = ex.segs[++ex.i];
      }
      if (seg) s.py.v = seg.from + (seg.to - seg.from) * seg.ease(ex.t / seg.d);
      else b.exit = null;
      s.py.t = s.py.v;
      s.py.vel = 0;
    }

    function pinInPlace(b: Book3D) {
      const s = b.springs;
      s.px.t = s.px.v;
      s.pz.t = s.pz.v;
      s.rx.t = s.rx.v;
      s.ry.t = s.ry.v;
      s.rz.t = s.rz.v;
    }

    function sendOut(b: Book3D, i: number, delay: number) {
      const y0 = SLOTS.hero[i].p[1];
      const here = b.springs.py.v;
      const apex = y0 + LIFT;
      b.root.visible = true;
      pinInPlace(b);
      playY(b, [
        { d: delay, from: here, to: here, ease: EASE.hold },
        { d: 0.28, from: here, to: apex, ease: EASE.outQuad },
        {
          d: 0.9,
          from: apex,
          to: y0 - CLEAR,
          ease: EASE.inOutSine,
          end: () => {
            b.root.visible = false;
          },
        },
      ]);
    }

    function bringBack(b: Book3D, i: number, delay: number) {
      const here = b.springs.py.v;
      b.root.visible = true;
      pinInPlace(b);
      playY(b, [
        { d: delay, from: here, to: here, ease: EASE.hold },
        { d: 1.0, from: here, to: SLOTS.hero[i].p[1], ease: EASE.outQuint },
      ]);
    }

    function windowIndices(start: number, total: number, count: number) {
      const arr: number[] = [];
      for (let i = 0; i < count; i++) arr.push((start + i) % total);
      return arr;
    }

    let carouselStart = 0;
    let currentWindow: number[] = windowIndices(0, N, VISIBLE);
    let carouselBusy = false;

    function syncCenterTint(win: number[]) {
      const centerIdx = win.length >= 2 ? win[1] : win[0] ?? 0;
      setCenterIndex(centerIdx);
    }

    function rebuildHitMeshes() {
      hitMeshes.length = 0;
      currentWindow.forEach((bi) => hitMeshes.push(bookInstances[bi].hit));
    }

    function applyMode() {
      if (state.mode === "hero" || state.mode === "closing") {
        currentWindow.forEach((bi, i) => {
          const slot = SLOTS.hero[i];
          if (slot) setTargets(bookInstances[bi], slot);
        });
      } else if (state.selected && SLOTS.detail) {
        setTargets(state.selected, SLOTS.detail);
      }
    }

    function shiftCarousel(dir: 1 | -1) {
      if (carouselBusy || state.mode !== "hero" || N <= VISIBLE) return;
      carouselBusy = true;
      const outgoing = currentWindow;
      carouselStart = (((carouselStart + dir) % N) + N) % N;
      const incoming = windowIndices(carouselStart, N, VISIBLE);
      const toHide = outgoing.filter((bi) => !incoming.includes(bi));

      toHide.forEach((bi) => {
        const oldIdx = outgoing.indexOf(bi);
        const slot = SLOTS.hero[oldIdx];
        const b = bookInstances[bi];
        if (slot) b.springs.px.t = slot.p[0] - dir * 6.5;
      });
      setT(
        () =>
          toHide.forEach((bi) => {
            bookInstances[bi].root.visible = false;
          }),
        650
      );

      incoming.forEach((bi, i) => {
        const slot = SLOTS.hero[i];
        if (!slot) return;
        const b = bookInstances[bi];
        const alreadyOnScreen = outgoing.includes(bi);
        b.root.visible = true;
        if (!alreadyOnScreen) {
          b.springs.px.set(slot.p[0] + dir * 6.5);
          b.springs.py.set(slot.p[1]);
          b.springs.pz.set(slot.p[2]);
          b.springs.rx.set(slot.r[0]);
          b.springs.ry.set(slot.r[1]);
          b.springs.rz.set(slot.r[2]);
          b.springs.sc.set(slot.s * 0.92);
        }
        setTargets(b, slot);
      });

      currentWindow = incoming;
      syncCenterTint(incoming);
      rebuildHitMeshes();
      setT(() => {
        carouselBusy = false;
      }, 680);
    }

    shiftCarouselRef.current = shiftCarousel;

    const camX = new Spring(0, 13, 6.5);
    const camY = new Spring(0.1, 13, 6.5);
    const camZ = new Spring(9.6, 13, 6.5);
    const lookX = new Spring(0, 13, 6.5);
    const lookY = new Spring(0, 13, 6.5);
    const parX = new Spring(0, 60, 10);
    const parY = new Spring(0, 60, 10);

    function camTo(mode: string) {
      if (mode === "detail") {
        camX.t = SLOTS.portrait ? 0 : -0.25;
        camZ.t = SLOTS.portrait ? 10.4 : 9.6;
        lookX.t = SLOTS.portrait ? 0 : -0.35;
        lookY.t = SLOTS.portrait ? 0 : 0.12;
      } else {
        camX.t = 0;
        camZ.t = 9.6;
        lookX.t = 0;
        lookY.t = 0;
      }
    }

    const tagX = new Spring(0, 190, 23);
    const tagY = new Spring(0, 190, 23);
    let tagOn = false;
    function showTag() {
      const el = openTagRef.current;
      if (!el) return;
      el.classList.remove(...OPEN_TAG_OFF);
      el.classList.add(...OPEN_TAG_ON);
      tagOn = true;
    }
    function hideTag() {
      const el = openTagRef.current;
      if (el) {
        el.classList.remove(...OPEN_TAG_ON);
        el.classList.add(...OPEN_TAG_OFF);
      }
      tagOn = false;
    }

    function open(book: Book3D | null) {
      if (state.mode !== "hero" || !book) return;
      state.mode = "opening";
      setUiMode("opening");
      state.selected = book;
      state.pillLock = null;
      state.kbIndex = -1;
      hideTag();
      book.exit = null;
      setSelectedBook(book.book);
      onPrewarmRef.current?.(book.book);
      computeSlots();

      let out = 0;
      currentWindow.forEach((bi, i) => {
        const b = bookInstances[bi];
        if (b !== book) sendOut(b, i, out++ * 0.08);
      });

      setT(() => {
        if (state.mode !== "opening" && state.mode !== "detail") return;
        book.orbY = RM ? 0 : -Math.PI * 2;
        book.orbYv = RM ? 0 : 3;
        book.orbPhase = "return";
        book.orbTarget = 0;
        book.orbXs.set(0);
        applyMode();
        camTo("detail");
      }, 740);

      setT(() => {
        if (state.mode === "opening") {
          currentWindow.forEach((bi) => {
            const sibling = bookInstances[bi];
            if (sibling !== book) {
              sibling.exit = null;
              sibling.root.visible = false;
            }
          });
          state.mode = "detail";
          setUiMode("detail");
        }
      }, 1360);
    }

    function close() {
      if (state.mode !== "detail") return;
      state.mode = "closing";
      setUiMode("closing");
      orbit.drag = false;
      const b = state.selected;
      if (b) {
        b.orbTarget = Math.round(b.orbY / (Math.PI * 2)) * (Math.PI * 2) + Math.PI * 2;
        b.orbYv = Math.max(b.orbYv, 3);
        b.orbPhase = "return";
        b.orbXs.t = 0;
      }
      setT(() => {
        applyMode();
        camTo("hero");
        let back = 0;
        currentWindow.forEach((bi, i) => {
          const bk = bookInstances[bi];
          if (bk !== b) bringBack(bk, i, 0.82 + back++ * 0.1);
        });
      }, 240);
      setT(() => {
        if (state.mode === "closing") {
          state.mode = "hero";
          setUiMode("hero");
          state.selected = null;
          setSelectedBook(null);
        }
      }, 1540);
    }

    closeBookRef.current = close;
    const onCloseClick = () => close();
    closeBtnRef.current?.addEventListener("click", onCloseClick);

    // Pointer, drag-to-orbit, touch-swipe carousel & keyboard controls
    const ptr = {
      ndcX: 0,
      ndcY: 0,
      cx: 0,
      cy: 0,
      lastX: 0,
      lastY: 0,
      down: false,
      downX: 0,
      downY: 0,
      moved: 0,
      t0: 0,
      type: "mouse",
      seen: false,
      id: null as number | null,
      swipeCandidate: false,
    };
    const isTouch = () => ptr.type === "touch" || ptr.type === "pen";
    let dragBook: Book3D | null = null;
    let rayBook: Book3D | null = null;
    const orbit = { drag: false, dxAcc: 0, dyAcc: 0 };
    const ray = new THREE.Raycaster();
    const rayPointer = new THREE.Vector2();
    const tmpV = new THREE.Vector3();

    const canvas = canvasEl;
    const onContextMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener("contextmenu", onContextMenu);

    const onPointerLeave = () => {
      rayBook = null;
      state.pillLock = null;
      state.kbIndex = -1;
    };
    canvas.addEventListener("pointerleave", onPointerLeave);

    const localXY = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    function castRay() {
      rayPointer.set(ptr.ndcX, ptr.ndcY);
      ray.setFromCamera(rayPointer, camera);
      const hits = ray.intersectObjects(hitMeshes, false);
      if (hits.length) {
        const hitBook = bookByHit(hits[0].object);
        rayBook = hitBook;
        if (hitBook) {
          tmpV.copy(hits[0].point);
          hitBook.hit.worldToLocal(tmpV);
          hitBook.hitEdge = clamp((tmpV.x / 0.9) * 0.5 + 0.5, 0, 1);
        }
      } else {
        rayBook = null;
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (ptr.id !== null && e.pointerId !== ptr.id) return;
      const { x: cx, y: cy } = localXY(e);
      const dxN = (cx - ptr.lastX) / Math.max(1, dims.w);
      const dyN = (cy - ptr.lastY) / Math.max(1, dims.h);
      ptr.lastX = cx;
      ptr.lastY = cy;
      ptr.cx = cx;
      ptr.cy = cy;
      ptr.ndcX = (cx / Math.max(1, dims.w)) * 2 - 1;
      ptr.ndcY = -(cy / Math.max(1, dims.h)) * 2 + 1;
      ptr.type = e.pointerType || "mouse";
      ptr.seen = true;

      if (ptr.down && dragBook) {
        ptr.moved += Math.abs(dxN * dims.w) + Math.abs(dyN * dims.h);
        if (!isTouch()) {
          dragBook.springs.drag.t = clamp(((ptr.downX - cx) / Math.max(1, dims.w)) * 3.4, 0, 1.0);
        }
      } else if (ptr.down && ptr.swipeCandidate) {
        ptr.moved += Math.abs(dxN * dims.w) + Math.abs(dyN * dims.h);
      }

      if (ptr.down && orbit.drag) {
        orbit.dxAcc += dxN;
        orbit.dyAcc += dyN;
        ptr.moved += Math.abs(dxN * dims.w) + Math.abs(dyN * dims.h);
      }
    };
    canvas.addEventListener("pointermove", onPointerMove);

    const onPointerDown = (e: PointerEvent) => {
      if (ptr.id !== null) return;
      root.focus({ preventScroll: true });
      ptr.id = e.pointerId;
      const { x: cx, y: cy } = localXY(e);
      ptr.cx = cx;
      ptr.cy = cy;
      ptr.lastX = cx;
      ptr.lastY = cy;
      ptr.ndcX = (cx / Math.max(1, dims.w)) * 2 - 1;
      ptr.ndcY = -(cy / Math.max(1, dims.h)) * 2 + 1;
      ptr.type = e.pointerType || "mouse";
      ptr.seen = true;
      ptr.downX = cx;
      ptr.downY = cy;
      ptr.moved = 0;
      ptr.t0 = performance.now();
      ptr.swipeCandidate = false;
      castRay();

      if (state.mode === "hero" && rayBook) {
        ptr.down = true;
        dragBook = rayBook;
        ptr.swipeCandidate = isTouch() && N > VISIBLE;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {}
      } else if (state.mode === "hero" && N > VISIBLE) {
        ptr.down = true;
        ptr.swipeCandidate = true;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {}
      } else if (state.mode === "detail" && rayBook === state.selected) {
        ptr.down = true;
        orbit.drag = true;
        orbit.dxAcc = 0;
        orbit.dyAcc = 0;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {}
      } else {
        state.pillLock = null;
        state.kbIndex = -1;
      }
    };
    canvas.addEventListener("pointerdown", onPointerDown);

    const onPointerUp = (e: PointerEvent) => {
      if (ptr.id !== null && e.pointerId !== ptr.id) return;
      const deltaX = ptr.cx - ptr.downX;
      const deltaY = ptr.cy - ptr.downY;
      ptr.id = null;
      orbit.drag = false;

      if (ptr.swipeCandidate && state.mode === "hero" && Math.abs(deltaX) > 48 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) {
        if (dragBook) {
          dragBook.springs.drag.t = 0;
          dragBook = null;
        }
        shiftCarousel(deltaX < 0 ? 1 : -1);
        ptr.down = false;
        ptr.swipeCandidate = false;
        if (isTouch()) rayBook = null;
        return;
      }

      if (dragBook) {
        const slop = isTouch() ? 26 : 14;
        const limit = isTouch() ? 650 : 450;
        const wasDrag = ptr.moved > slop;
        dragBook.springs.drag.t = 0;
        if (!wasDrag && state.mode === "hero" && performance.now() - ptr.t0 < limit) {
          open(dragBook);
        }
        dragBook = null;
      }

      ptr.down = false;
      ptr.swipeCandidate = false;
      if (isTouch()) rayBook = null;
    };
    window.addEventListener("pointerup", onPointerUp);

    const cancelPointer = (e?: PointerEvent) => {
      if (e && ptr.id !== null && e.pointerId !== ptr.id) return;
      ptr.id = null;
      ptr.down = false;
      ptr.swipeCandidate = false;
      orbit.drag = false;
      if (dragBook) {
        dragBook.springs.drag.t = 0;
        dragBook = null;
      }
      if (isTouch()) rayBook = null;
    };
    window.addEventListener("pointercancel", cancelPointer as EventListener);
    canvas.addEventListener("lostpointercapture", cancelPointer as EventListener);

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        return;
      }
      if (state.mode !== "hero") return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        shiftCarousel(e.key === "ArrowRight" ? 1 : -1);
        e.preventDefault();
      }
      if (e.key === "Enter" && state.hovered) open(state.hovered);
    };
    root.addEventListener("keydown", onKeydown);

    // WebGL context lost / restored resilience
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    const onContextRestored = () => {
      contextLost = false;
      resumeAnimation();
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    // Frame loop (using safe clamped performance.now() delta + software-GL pacing)
    const idle = RM ? 0 : 1;
    const DETAIL_OPEN_ANGLE = 0.88;
    const DETAIL_OPEN_SWAY = 0.035;

    function screenPos(b: Book3D) {
      b.root.getWorldPosition(tmpV).project(camera);
      b.scr.x = (tmpV.x * 0.5 + 0.5) * dims.w;
      b.scr.y = (-tmpV.y * 0.5 + 0.5) * dims.h;
    }

    function tickBook(b: Book3D, dt: number, t: number) {
      const s = b.springs;
      const isHov = state.hovered === b;
      const inDetail = state.mode === "detail" && state.selected === b;
      const orbitActive = state.selected === b && state.mode !== "hero";

      let activity = 0;
      if (orbitActive) {
        if (orbit.drag && inDetail) {
          const step = orbit.dxAcc * 6.5;
          orbit.dxAcc = 0;
          b.orbY += step;
          b.orbYv = clamp(b.orbYv * 0.5 + (step / Math.max(dt, 0.001)) * 0.5, -14, 14);
          b.orbXs.t = clamp(b.orbXs.t + orbit.dyAcc * 3.2, -0.55, 0.55);
          orbit.dyAcc = 0;
          b.orbPhase = "drag";
        } else {
          b.orbXs.t = 0;
          if (b.orbPhase === "drag") {
            if (Math.abs(b.orbYv) > 0.6) b.orbPhase = "spin";
            else {
              b.orbPhase = "return";
              b.orbTarget = Math.round((b.orbY + b.orbYv * 1.2) / Math.PI) * Math.PI;
            }
          }
          if (b.orbPhase === "spin") {
            b.orbYv *= Math.exp(-0.9 * dt);
            b.orbY += b.orbYv * dt;
            if (Math.abs(b.orbYv) < 0.5) {
              b.orbPhase = "return";
              b.orbTarget = Math.round((b.orbY + b.orbYv * 1.2) / Math.PI) * Math.PI;
            }
          } else if (b.orbPhase === "return") {
            const acc = 16 * (b.orbTarget - b.orbY) - 8 * b.orbYv;
            b.orbYv += acc * dt;
            b.orbY += b.orbYv * dt;
            if (Math.abs(b.orbTarget - b.orbY) < 0.002 && Math.abs(b.orbYv) < 0.01) {
              b.orbY = b.orbTarget;
              b.orbYv = 0;
              b.orbPhase = "idle";
            }
          }
        }
        const distRest = Math.abs(b.orbY - Math.round(b.orbY / (Math.PI * 2)) * (Math.PI * 2));
        activity = clamp(Math.abs(b.orbYv) * 1.5 + (orbit.drag ? 1 : 0) + distRest * 2, 0, 1);
      }
      b.orbXs.update(dt);

      let coverBase = 0;
      if (inDetail) coverBase = DETAIL_OPEN_ANGLE + Math.sin(t * 0.8 + b.phase) * DETAIL_OPEN_SWAY * idle;
      const fan = orbitActive ? clamp(b.orbYv * 0.16, 0, 0.75) : 0;
      const fanB = orbitActive ? clamp(-b.orbYv * 0.16, 0, 0.75) : 0;
      let coverBBase = 0;
      if (inDetail) coverBBase = 0.2 + Math.sin(t * 0.8 + b.phase + 1.7) * 0.02 * idle;

      if (isHov && ptr.seen && state.mode === "hero") {
        const dxN = (ptr.cx - b.scr.x) / (dims.w * 0.25);
        const dyN = (b.scr.y - ptr.cy) / (dims.h * 0.3);
        s.tiltY.t = clamp(dxN * 0.28, -0.15, 0.15);
        s.tiltX.t = clamp(-dyN * 0.1, -0.09, 0.1);
        s.lift.t = 0.3;
        coverBase = 0;
      } else {
        s.tiltY.t = 0;
        s.tiltX.t = 0;
        s.lift.t = 0;
      }

      s.cover.t = coverBase + fan;
      s.coverB.t = coverBBase + fanB;
      s.sc.t = b.slotScale * (isHov && state.mode === "hero" ? 1.09 : 1);

      s.px.update(dt);
      if (b.exit) stepY(b, dt);
      else s.py.update(dt);
      s.pz.update(dt);
      s.rx.update(dt);
      s.ry.update(dt);
      s.rz.update(dt);
      s.sc.update(dt);
      s.tiltX.update(dt);
      s.tiltY.update(dt);
      s.lift.update(dt);
      s.cover.update(dt);
      s.coverB.update(dt);
      s.drag.update(dt);

      b.float.position.y = Math.sin(t * 0.7 + b.phase) * 0.035 * idle;
      b.float.rotation.z = Math.sin(t * 0.9 + b.phase * 1.7) * 0.006 * idle;

      b.root.position.set(s.px.v, s.py.v, s.pz.v + s.lift.v);
      const sway = inDetail ? Math.sin(t * 0.45 + b.phase) * 0.035 * idle * (1 - activity) : 0;
      const swing = clamp(-s.px.vel * 0.12, -0.5, 0.5);
      b.root.rotation.set(
        s.rx.v + s.tiltX.v + b.orbXs.v,
        s.ry.v + s.tiltY.v + b.orbY + sway + swing,
        s.rz.v
      );
      b.root.scale.setScalar(Math.max(s.sc.v, 0.001));

      const ang = Math.max(0, s.cover.v + s.drag.v);
      const angB = Math.max(0, s.coverB.v);
      b.pivot.rotation.y = -ang;
      b.pivot.position.z = PIVOT_Z + ang * 0.022;
      b.backPivot.rotation.y = angB;
      b.backPivot.position.z = BPIVOT_Z - angB * 0.022;
      b.spine.rotation.y = -ang * 0.16 + angB * 0.16;
      b.block.scale.z = 1 - (ang + angB) * 0.05;
      b.block.position.z = BLOCK_Z - ang * 0.006 + angB * 0.006;
      for (let i = 0; i < PAGE_N; i++) {
        const fl = idle * Math.sin(t * 1.15 + b.phase + i * 0.6) * 0.006 * (1 - i / PAGE_N);
        b.pages[i].rotation.y = -(ang * b.pageF[i] + Math.max(0, fl));
      }
      for (let i = 0; i < BACK_PAGE_N; i++) {
        b.pagesB[i].rotation.y = angB * b.pageFB[i];
      }
    }

    let rafId = 0;
    let paceTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let isInViewport = true;
    let prevNow = performance.now();
    let elapsedSec = 0;

    function afterDraw(cb: () => void) {
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(cb);
        return;
      }
      const gl2 = glCtx as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === "function") {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (cancelled || !isInViewport || document.hidden || contextLost) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          if (sync && gl2.clientWaitSync(sync, 0, 0) === gl2.TIMEOUT_EXPIRED) {
            paceTimeoutId = setTimeout(poll, 16);
          } else {
            if (sync) gl2.deleteSync(sync);
            rafId = requestAnimationFrame(cb);
          }
        };
        paceTimeoutId = setTimeout(poll, 24);
      } else {
        paceTimeoutId = setTimeout(() => {
          rafId = requestAnimationFrame(cb);
        }, 36);
      }
    }

    function animate() {
      rafId = 0;
      if (cancelled || !isInViewport || document.hidden || contextLost) return;

      const now = performance.now();
      const dt = Math.min(Math.max((now - prevNow) / 1000, 0.001), 0.05);
      prevNow = now;
      elapsedSec += dt;

      if (ptr.seen && (ptr.type === "mouse" || ptr.down)) castRay();
      let hov: Book3D | null = null;
      if (state.mode === "hero") {
        const kb = state.kbIndex >= 0 ? bookInstances[currentWindow[state.kbIndex]] : null;
        hov = rayBook || state.pillLock || kb || null;
      } else if (state.mode === "detail") {
        hov = rayBook === state.selected ? rayBook : null;
      }
      state.hovered = hov;

      let cur = "default";
      if (state.mode === "hero" && hov) cur = "pointer";
      else if (state.mode === "detail" && state.selected) {
        if (orbit.drag) cur = "grabbing";
        else if (rayBook === state.selected) cur = "grab";
      }
      canvas.style.cursor = cur;

      for (let i = 0; i < bookInstances.length; i++) {
        screenPos(bookInstances[i]);
        tickBook(bookInstances[i], dt, elapsedSec);
      }

      parX.t = RM ? 0 : ptr.ndcX * 0.02;
      parY.t = RM ? 0 : -ptr.ndcY * 0.012;
      bookRoot.rotation.y = parX.update(dt);
      bookRoot.rotation.x = parY.update(dt);

      camera.position.set(camX.update(dt), camY.update(dt), camZ.update(dt));
      camera.lookAt(lookX.update(dt), lookY.update(dt), 0);

      if (
        state.mode === "hero" &&
        state.hovered &&
        ptr.seen &&
        !isTouch() &&
        !(ptr.down && ptr.moved > 14)
      ) {
        const tx = ptr.cx;
        const ty = ptr.cy + 34;
        if (!tagOn) {
          tagX.set(tx);
          tagY.set(ty);
        }
        tagX.t = tx;
        tagY.t = ty;
        if (openTagRef.current) {
          openTagRef.current.style.left = `${tagX.update(dt)}px`;
          openTagRef.current.style.top = `${tagY.update(dt)}px`;
        }
        if (!tagOn) showTag();
      } else {
        hideTag();
      }

      renderer.render(scene, camera);
      afterDraw(animate);
    }

    function resumeAnimation() {
      if (!rafId && !cancelled && isInViewport && !document.hidden && !contextLost) {
        prevNow = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    }

    function relayout() {
      const r = root!.getBoundingClientRect();
      dims.w = Math.max(1, Math.round(r.width));
      dims.h = Math.max(1, Math.round(r.height));
      renderer.setPixelRatio(maxPixelRatio);
      renderer.setSize(dims.w, dims.h, false);
      camera.aspect = dims.w / dims.h;
      camera.updateProjectionMatrix();
      computeSlots();
      applyMode();
      camTo(state.mode === "detail" || state.mode === "opening" ? "detail" : "hero");
    }

    relayout();
    currentWindow.forEach((bi, i) => {
      const b = bookInstances[bi];
      const slot = SLOTS.hero[i];
      if (!slot) return;
      const s = b.springs;
      s.px.set(slot.p[0]);
      s.py.set(slot.p[1] - 3.6);
      s.pz.set(slot.p[2]);
      s.rx.set(slot.r[0]);
      s.ry.set(slot.r[1]);
      s.rz.set(slot.r[2] + 0.32 * (i === 1 ? -1 : Math.sign(slot.p[0] || 1)));
      s.sc.set(slot.s);
      b.slotScale = slot.s;
      setT(() => setTargets(b, slot), 200 + i * 140);
    });

    bookInstances.forEach((b, idx) => {
      if (!currentWindow.includes(idx)) b.root.visible = false;
    });
    syncCenterTint(currentWindow);
    rebuildHitMeshes();
    camTo("hero");
    resumeAnimation();

    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        isInViewport = entry.isIntersecting;
        if (isInViewport) resumeAnimation();
        else {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          if (paceTimeoutId) {
            clearTimeout(paceTimeoutId);
            paceTimeoutId = null;
          }
        }
      },
      { rootMargin: "160px" }
    );
    visibilityObserver.observe(root);

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (paceTimeoutId) {
          clearTimeout(paceTimeoutId);
          paceTimeoutId = null;
        }
      } else {
        resumeAnimation();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const onWindowResize = () => relayout();
    const ro = new ResizeObserver(() => relayout());
    ro.observe(root);
    window.addEventListener("resize", onWindowResize);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (paceTimeoutId) clearTimeout(paceTimeoutId);
      timeouts.forEach((id) => clearTimeout(id));
      visibilityObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      ro.disconnect();
      window.removeEventListener("resize", onWindowResize);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", cancelPointer as EventListener);
      root.removeEventListener("keydown", onKeydown);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("lostpointercapture", cancelPointer as EventListener);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      closeBtnRef.current?.removeEventListener("click", onCloseClick);

      scene.traverse((obj: THREE.Object3D) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            const matRecord = m as unknown as Record<string, unknown>;
            Object.values(matRecord).forEach((v) => {
              if (v && typeof v === "object" && "isTexture" in v && typeof (v as THREE.Texture).dispose === "function") {
                (v as THREE.Texture).dispose();
              }
            });
            m.dispose();
          });
        }
      });
      allocatedTextures.forEach((t) => t.dispose());
      envRenderTarget?.dispose();
      scene.environment = null;
      renderer.dispose();
    };
  }, [booksSignature]);

  const activeTintBook = selectedBook || books[centerIndex] || books[0] || null;
  const activePalette = useMemo(
    () => buildDynamicBookPalette(activeTintBook?.accentColor, activeTintBook?.id || "default"),
    [activeTintBook?.accentColor, activeTintBook?.id]
  );

  const panelVisible = uiMode === "detail" && Boolean(selectedBook);
  const heroWordVisible = mounted && uiMode === "hero";
  const canCarousel = books.length > 3;

  const isSelectedPlayingFull = Boolean(
    selectedBook &&
      activeBookId === selectedBook.id &&
      activeBookMode !== "sample" &&
      isPlayingGlobal
  );
  const isSelectedPreviewing = Boolean(
    selectedBook &&
      activeBookId === selectedBook.id &&
      activeBookMode === "sample" &&
      isPlayingGlobal
  );
  const isSelectedResolving = Boolean(selectedBook && resolvingPlayId === selectedBook.id);
  const isSelectedSaved = Boolean(selectedBook && isSaved(selectedBook.id));

  const dpReveal = useCallback(
    (delayClass: string) =>
      panelVisible
        ? `opacity-100 translate-y-0 transition-[opacity,transform] duration-[560ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${delayClass}`
        : "opacity-0 translate-y-6 transition-[opacity,transform] duration-200 ease-out",
    [panelVisible]
  );

  if (books.length === 0) return null;

  // Graceful 2D fallback if browser blocks WebGL
  if (webglFailed) {
    const fallbackBook = books[centerIndex] || books[0];
    return (
      <section
        className={`relative overflow-hidden rounded-2xl border border-white/[0.08] p-6 sm:p-8 ${className}`}
        style={{ background: activePalette.stageGradient }}
      >
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <img
            src={fallbackBook.artworkUrl}
            alt={fallbackBook.title}
            className="w-40 h-40 sm:w-48 sm:h-48 rounded-xl object-cover shadow-2xl shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-3 text-center sm:text-left">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">
              Featured Audiobook
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {fallbackBook.title}
            </h2>
            <p className="text-sm text-white/75 line-clamp-2">
              {stripHtml(fallbackBook.description)}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onPlayBook(fallbackBook)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-black hover:bg-neutral-200 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Audiobook</span>
              </button>
              <button
                type="button"
                onClick={() => onPreviewBook(fallbackBook)}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/[0.08] px-5 text-sm font-semibold text-white hover:bg-white/[0.15] transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>Preview</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const cleanSelectedDesc =
    stripHtml(selectedBook?.description) ||
    "Listen to this unabridged audiobook with full chapter navigation and multi-language playback.";
  const selectedDuration = formatDurationLabel(selectedBook?.durationSec);
  const selectedYear = extractYear(selectedBook?.publishDate);

  return (
    <section
      ref={rootRef}
      tabIndex={0}
      role="region"
      aria-label="Interactive 3D Audiobooks Showcase"
      data-state={uiMode}
      className={`relative isolate w-full h-[500px] sm:h-[540px] lg:h-[580px] rounded-2xl overflow-hidden border border-white/[0.08] shadow-[0_24px_70px_rgba(0,0,0,0.55)] outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-white/30 ${className}`}
      style={{
        background: uiMode === "hero" ? activePalette.stageGradient : activePalette.detailGradient,
        transition: "background 550ms ease",
      }}
    >
      {/* Subtle ambient cover-matched glow behind the 3D books */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at ${uiMode === "hero" ? "50% 42%" : "30% 48%"}, ${activePalette.glowRgba} 0%, transparent 62%)`,
        }}
      />

      {/* Top minimal showcase bar */}
      <div
        aria-hidden={uiMode !== "hero"}
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 sm:px-7 pt-4 sm:pt-5 transition-opacity duration-300 ${
          uiMode === "hero" ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-white/70">
            Featured Shelf
          </span>
          {activeTintBook && (
            <span className="hidden sm:inline-block text-xs text-white/45 truncate max-w-[260px]">
              · {activeTintBook.title}
            </span>
          )}
        </div>
        <span className="text-[11px] font-medium text-white/50 tabular-nums">
          {String(((centerIndex % books.length) + books.length) % books.length + 1).padStart(2, "0")} /{" "}
          {String(books.length).padStart(2, "0")}
        </span>
      </div>

      {/* Subtle architectural display wordmark behind the 3D books */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-[13%] sm:top-[11%] z-[1] -translate-x-1/2 transition-all duration-500 ease-out ${
          heroWordVisible
            ? "translate-y-0 opacity-100"
            : uiMode === "hero"
            ? "translate-y-12 opacity-0"
            : "-translate-y-10 opacity-0"
        }`}
      >
        <span className="block whitespace-nowrap text-[clamp(3.2rem,14vw,9.5rem)] font-black leading-[0.88] tracking-[-0.04em] text-white/[0.12]">
          Audiobooks
        </span>
      </div>

      {/* Three.js WebGL Stage */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 z-[2] block h-full w-full touch-pan-y"
      />

      {/* Bottom subtle interaction cue in hero mode */}
      <div
        aria-hidden={uiMode !== "hero"}
        className={`pointer-events-none absolute inset-x-0 bottom-3.5 z-20 flex items-center justify-center transition-opacity duration-300 ${
          uiMode === "hero" ? "opacity-100" : "opacity-0"
        }`}
      >
        <span className="text-[11px] sm:text-xs font-medium tracking-wide text-white/50">
          Click any book to open · Slide to browse
        </span>
      </div>

      {/* Prev / Next Carousel Arrows (exact single-step 3D slide) */}
      {canCarousel && (
        <>
          <button
            type="button"
            aria-label="Previous audiobooks"
            onClick={() => shiftCarouselRef.current(-1)}
            className={`absolute left-3 sm:left-5 top-1/2 z-30 -translate-y-1/2 inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/15 bg-[#111216]/85 text-white shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-all duration-200 hover:scale-105 hover:bg-white hover:text-black cursor-pointer ${
              uiMode === "hero" ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next audiobooks"
            onClick={() => shiftCarouselRef.current(1)}
            className={`absolute right-3 sm:right-5 top-1/2 z-30 -translate-y-1/2 inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/15 bg-[#111216]/85 text-white shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-all duration-200 hover:scale-105 hover:bg-white hover:text-black cursor-pointer ${
              uiMode === "hero" ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      {/* Sleek translucent dark-glass "Open" cursor pill (no backdrop-filter over WebGL for smooth FPS) */}
      <div
        ref={openTagRef}
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-0 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-[#0d0e12]/90 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-white shadow-[0_12px_28px_rgba(0,0,0,0.5)] transition-[opacity,transform] duration-200 ease-out will-change-[left,top,opacity,transform] ${OPEN_TAG_OFF.join(
          " "
        )}`}
      >
        Open
      </div>

      {/* Close opened 3D book button */}
      <button
        ref={closeBtnRef}
        type="button"
        aria-label="Close opened audiobook"
        className={`absolute right-4 top-4 sm:left-1/2 sm:right-auto sm:top-5 sm:-translate-x-1/2 z-40 inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/25 bg-[#101116]/80 text-white/90 transition-all duration-300 hover:border-white hover:bg-white hover:text-black cursor-pointer ${
          uiMode === "detail"
            ? "pointer-events-auto opacity-100 delay-150"
            : "pointer-events-none opacity-0"
        }`}
      >
        <X className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>

      {/* Compact Opened Audiobook Info + Play / Preview / Save Overlay */}
      <div
        ref={dpRef}
        aria-live="polite"
        className={`absolute z-20 pointer-events-none left-1/2 bottom-4 w-[min(520px,92%)] -translate-x-1/2 sm:left-auto sm:right-[6%] sm:top-1/2 sm:bottom-auto sm:w-[min(480px,46%)] sm:translate-x-0 sm:-translate-y-1/2 ${
          panelVisible ? "visible" : "invisible delay-[380ms]"
        }`}
      >
        <div className="rounded-2xl border border-white/[0.1] bg-[#0e0f14]/80 sm:border-0 sm:bg-transparent p-4 sm:p-0 space-y-2.5 sm:space-y-4">
          <div className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60 ${dpReveal("delay-[30ms]")}`}>
            <span>Audiobook</span>
            {selectedBook?.authors?.[0] && (
              <>
                <span className="text-white/30">·</span>
                <span className="truncate text-white/80 normal-case tracking-normal text-xs font-medium">
                  {selectedBook.authors.join(", ")}
                </span>
              </>
            )}
          </div>

          <h2
            className={`m-0 text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-[-0.025em] leading-[1.08] text-white line-clamp-2 ${dpReveal(
              "delay-[80ms]"
            )}`}
          >
            {selectedBook?.title}
          </h2>

          {/* Compact rating + duration + year strip */}
          <div
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] text-white/75 tabular-nums ${dpReveal(
              "delay-[130ms]"
            )}`}
          >
            {selectedBook?.rating && selectedBook.rating.average > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-white">
                <Star className="h-3.5 w-3.5 fill-white text-white" />
                <span>{selectedBook.rating.average.toFixed(1)}</span>
              </span>
            )}
            {selectedDuration && (
              <span className="text-white/80 font-medium">{selectedDuration}</span>
            )}
            {selectedYear && <span className="text-white/50">{selectedYear}</span>}
          </div>

          <p
            className={`text-xs sm:text-sm leading-relaxed text-white/72 line-clamp-2 sm:line-clamp-3 max-w-[48ch] ${dpReveal(
              "delay-[180ms]"
            )}`}
          >
            {cleanSelectedDesc}
          </p>

          {/* Compact Studio Action Dock: Play (Auto-Opens Full Player) + Preview Sample + Save */}
          <div
            className={`pointer-events-auto pt-1 sm:pt-2 flex flex-wrap items-center gap-2.5 ${dpReveal(
              "delay-[240ms]"
            )}`}
          >
            <button
              type="button"
              disabled={!selectedBook || isSelectedResolving}
              onClick={() => {
                if (selectedBook) onPlayBook(selectedBook);
              }}
              className="inline-flex h-11 sm:h-12 items-center gap-2 rounded-full bg-white px-5 sm:px-6 text-xs sm:text-sm font-bold text-black shadow-[0_12px_30px_rgba(0,0,0,0.45)] transition-all duration-200 hover:scale-[1.03] hover:bg-neutral-100 active:scale-[0.98] disabled:opacity-65 cursor-pointer"
            >
              {isSelectedResolving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isSelectedPlayingFull ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
              <span>
                {isSelectedResolving
                  ? "Loading..."
                  : isSelectedPlayingFull
                  ? "Pause"
                  : "Play Audiobook"}
              </span>
            </button>

            <button
              type="button"
              disabled={!selectedBook || isSelectedResolving}
              onClick={() => {
                if (selectedBook) onPreviewBook(selectedBook);
              }}
              className={`inline-flex h-11 sm:h-12 items-center gap-2 rounded-full border px-4 sm:px-5 text-xs sm:text-sm font-semibold transition-all duration-200 cursor-pointer disabled:opacity-60 ${
                isSelectedPreviewing
                  ? "border-white/60 bg-white/18 text-white"
                  : "border-white/20 bg-[#14151c]/85 text-white/90 hover:border-white/45 hover:bg-white/[0.14]"
              }`}
            >
              {isSelectedPreviewing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Volume2 className="h-4 w-4 text-white/75" />
              )}
              <span>{isSelectedPreviewing ? "Pause preview" : "Preview"}</span>
            </button>

            <button
              type="button"
              disabled={!selectedBook}
              aria-label={isSelectedSaved ? "Remove from Library" : "Save Audiobook"}
              title={isSelectedSaved ? "Saved in Your Library" : "Save to Your Library"}
              onClick={() => {
                if (selectedBook) onToggleSave(selectedBook);
              }}
              className={`inline-flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer shrink-0 ${
                isSelectedSaved
                  ? "border-white bg-white text-black hover:bg-neutral-200"
                  : "border-white/20 bg-[#14151c]/85 text-white/85 hover:border-white/50 hover:text-white"
              }`}
            >
              {isSelectedSaved ? (
                <Check className="h-4 w-4 stroke-[2.6]" />
              ) : (
                <Plus className="h-4 w-4 stroke-[2.2]" />
              )}
            </button>
          </div>

          {onOpenFullDetails && selectedBook && (
            <div className={`pointer-events-auto pt-0.5 ${dpReveal("delay-[280ms]")}`}>
              <button
                type="button"
                onClick={() => onOpenFullDetails(selectedBook)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>View chapters &amp; full details</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default Audiobook3DShowcase;
