export interface AmbientPalette {
  c1: string;
  c2: string;
  c3: string;
  isFallback?: boolean;
  isMonochrome?: boolean;
  source?: "canvas" | "proxy" | "fallback";
}

export const NEUTRAL_DARK_PALETTE: AmbientPalette = {
  c1: "#242424",
  c2: "#161616",
  c3: "#0e0e0e",
  isFallback: true,
};

export const MONOCHROME_SLATE_PALETTE: AmbientPalette = {
  c1: "#2a2d32",
  c2: "#17191c",
  c3: "#0c0d0f",
  isFallback: false,
  isMonochrome: true,
};

interface ClientCacheEntry {
  palette: AmbientPalette;
  expiresAt: number;
  isNegative: boolean;
}

const MAX_CLIENT_LRU = 500;
const POSITIVE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const NEGATIVE_TTL_MS = 1000 * 60; // 60 seconds

const clientPaletteCache = new Map<string, ClientCacheEntry>();
const inFlightRequests = new Map<string, Promise<AmbientPalette>>();

function getClientCache(key: string): ClientCacheEntry | null {
  if (!key) return null;
  const entry = clientPaletteCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    clientPaletteCache.delete(key);
    return null;
  }
  clientPaletteCache.delete(key);
  clientPaletteCache.set(key, entry);
  return entry;
}

function setClientCache(
  key: string,
  palette: AmbientPalette,
  isNegative: boolean
): void {
  if (!key) return;
  if (clientPaletteCache.has(key)) {
    clientPaletteCache.delete(key);
  } else if (clientPaletteCache.size >= MAX_CLIENT_LRU) {
    const oldest = clientPaletteCache.keys().next().value;
    if (oldest !== undefined) {
      clientPaletteCache.delete(oldest);
    }
  }
  clientPaletteCache.set(key, {
    palette,
    isNegative,
    expiresAt: Date.now() + (isNegative ? NEGATIVE_TTL_MS : POSITIVE_TTL_MS),
  });
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = String(hex || "").replace(/^#/, "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (![r, g, b].some(Number.isNaN)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (![r, g, b].some(Number.isNaN)) return [r, g, b];
  }
  return [36, 36, 36];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0,
    g1 = 0,
    b1 = 0;
  if (hp >= 0 && hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp >= 1 && hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp >= 2 && hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp >= 3 && hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp >= 4 && hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return [
    Math.round(Math.min(255, Math.max(0, (r1 + m) * 255))),
    Math.round(Math.min(255, Math.max(0, (g1 + m) * 255))),
    Math.round(Math.min(255, Math.max(0, (b1 + m) * 255))),
  ];
}

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function computeCompositedContrastStats(c1Hex: string): {
  pureWhiteContrast: number;
  secondaryWhite80Contrast: number;
  compositedBgHex: string;
} {
  const [r1, g1, b1] = hexToRgb(c1Hex);
  const glassAlpha = 0.45;
  const bgR = glassAlpha * 18 + (1 - glassAlpha) * r1;
  const bgG = glassAlpha * 18 + (1 - glassAlpha) * g1;
  const bgB = glassAlpha * 18 + (1 - glassAlpha) * b1;

  const lBg = relativeLuminance(bgR, bgG, bgB);
  const pureWhiteContrast = (1.0 + 0.05) / (lBg + 0.05);

  const secR = 0.8 * 255 + 0.2 * bgR;
  const secG = 0.8 * 255 + 0.2 * bgG;
  const secB = 0.8 * 255 + 0.2 * bgB;
  const lSec = relativeLuminance(secR, secG, secB);
  const secondaryWhite80Contrast = (lSec + 0.05) / (lBg + 0.05);

  return {
    pureWhiteContrast: Number(pureWhiteContrast.toFixed(2)),
    secondaryWhite80Contrast: Number(secondaryWhite80Contrast.toFixed(2)),
    compositedBgHex: rgbToHex(bgR, bgG, bgB),
  };
}

export function enforceCompositedContrast(
  h: number,
  s1: number,
  initialL1: number,
  s2: number,
  s3: number
): AmbientPalette {
  const glassAlpha = 0.45;
  let l1 = Math.min(0.48, Math.max(0.14, initialL1));

  while (l1 > 0.10) {
    const [r1, g1, b1] = hslToRgb(h, s1, l1);
    const bgR = glassAlpha * 18 + (1 - glassAlpha) * r1;
    const bgG = glassAlpha * 18 + (1 - glassAlpha) * g1;
    const bgB = glassAlpha * 18 + (1 - glassAlpha) * b1;

    const lBg = relativeLuminance(bgR, bgG, bgB);
    const pureWhiteContrast = (1.0 + 0.05) / (lBg + 0.05);

    const secR = 0.8 * 255 + 0.2 * bgR;
    const secG = 0.8 * 255 + 0.2 * bgG;
    const secB = 0.8 * 255 + 0.2 * bgB;
    const lSec = relativeLuminance(secR, secG, secB);
    const secTextContrast = (lSec + 0.05) / (lBg + 0.05);

    if (pureWhiteContrast >= 6.5 && secTextContrast >= 4.5) {
      break;
    }
    l1 -= 0.01;
  }

  const l2 = Math.min(0.32, Math.max(0.16, l1 * 0.72));
  const l3 = Math.min(0.15, Math.max(0.08, l2 * 0.46));

  const [r1, g1, b1] = hslToRgb(h, s1, l1);
  const [r2, g2, b2] = hslToRgb(h, s2, l2);
  const [r3, g3, b3] = hslToRgb(h, s3, l3);

  return {
    c1: rgbToHex(r1, g1, b1),
    c2: rgbToHex(r2, g2, b2),
    c3: rgbToHex(r3, g3, b3),
    isFallback: false,
  };
}

export function derivePaletteFromHex(hexColor: string): AmbientPalette {
  const [r, g, b] = hexToRgb(hexColor);
  const [h, s, l] = rgbToHsl(r, g, b);
  if (l < 0.12 || l > 0.90 || s < 0.10) {
    return MONOCHROME_SLATE_PALETTE;
  }
  const s1 = Math.min(0.48, Math.max(0.26, s * 0.85));
  const s2 = Math.min(0.40, Math.max(0.20, s * 0.72));
  const s3 = Math.min(0.28, Math.max(0.16, s * 0.55));
  const initialL1 = Math.min(0.48, Math.max(0.32, l));
  return enforceCompositedContrast(h, s1, initialL1, s2, s3);
}

export function extractPaletteFromRgbaPixels(
  rgbaData: Uint8ClampedArray | Uint8Array
): AmbientPalette {
  const totalPixels = Math.floor(rgbaData.length / 4);
  if (totalPixels === 0) return NEUTRAL_DARK_PALETTE;

  const minValidPixels = Math.ceil(totalPixels * 0.08); // >= 8% (~185 of 2304)
  let validLumaPixels = 0;
  let colorfulPixels = 0;
  let totalSatSum = 0;

  interface Bucket {
    weight: number;
    hueSin: number;
    hueCos: number;
    satSum: number;
    lightSum: number;
    count: number;
  }

  const NUM_BUCKETS = 24;
  const buckets: Bucket[] = Array.from({ length: NUM_BUCKETS }, () => ({
    weight: 0,
    hueSin: 0,
    hueCos: 0,
    satSum: 0,
    lightSum: 0,
    count: 0,
  }));

  for (let i = 0; i < rgbaData.length; i += 4) {
    if (rgbaData[i + 3] < 128) continue;
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];

    const [h, s, l] = rgbToHsl(r, g, b);

    // Luma cutoff on HSL Lightness: ignore < 12% or > 90%
    if (l < 0.12 || l > 0.90) continue;

    validLumaPixels++;
    totalSatSum += s;

    if (s < 0.10) continue;
    colorfulPixels++;

    const bucketIdx = Math.floor(h / (360 / NUM_BUCKETS)) % NUM_BUCKETS;
    const midLightWeight = Math.max(0.15, 1 - Math.abs(l - 0.5) * 1.2);
    const weight = (s * s * 0.85 + s * 0.15) * midLightWeight;

    const rad = (h * Math.PI) / 180;
    const bucket = buckets[bucketIdx];
    bucket.weight += weight;
    bucket.hueSin += Math.sin(rad) * weight;
    bucket.hueCos += Math.cos(rad) * weight;
    bucket.satSum += s * weight;
    bucket.lightSum += l * weight;
    bucket.count += 1;
  }

  if (validLumaPixels < minValidPixels) {
    return MONOCHROME_SLATE_PALETTE;
  }

  const avgValidSat = totalSatSum / validLumaPixels;
  if (avgValidSat < 0.10 || colorfulPixels < minValidPixels) {
    return MONOCHROME_SLATE_PALETTE;
  }

  let bestBucket = buckets[0];
  for (let i = 1; i < NUM_BUCKETS; i++) {
    if (buckets[i].weight > bestBucket.weight) {
      bestBucket = buckets[i];
    }
  }

  if (bestBucket.weight <= 0 || bestBucket.count === 0) {
    return MONOCHROME_SLATE_PALETTE;
  }

  let dominantHue =
    (Math.atan2(bestBucket.hueSin, bestBucket.hueCos) * 180) / Math.PI;
  if (dominantHue < 0) dominantHue += 360;

  const avgSat = bestBucket.satSum / bestBucket.weight;
  const avgLight = bestBucket.lightSum / bestBucket.weight;

  const s1 = Math.min(0.48, Math.max(0.26, avgSat * 0.85));
  const s2 = Math.min(0.40, Math.max(0.20, avgSat * 0.72));
  const s3 = Math.min(0.28, Math.max(0.16, avgSat * 0.55));
  const initialL1 = Math.min(0.48, Math.max(0.32, avgLight));

  return enforceCompositedContrast(dominantHue, s1, initialL1, s2, s3);
}

let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;

function getOffscreenCanvas48(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") return null;
  if (!sharedCanvas) {
    sharedCanvas = document.createElement("canvas");
    sharedCanvas.width = 48;
    sharedCanvas.height = 48;
    sharedCtx = sharedCanvas.getContext("2d", { willReadFrequently: true });
  }
  if (!sharedCanvas || !sharedCtx) return null;
  return { canvas: sharedCanvas, ctx: sharedCtx };
}

async function fetchPaletteViaServerProxy(artworkUrl: string): Promise<AmbientPalette> {
  const res = await fetch(
    `/api/ambient-color?url=${encodeURIComponent(artworkUrl)}`,
    { method: "GET" }
  );
  if (!res.ok) {
    throw new Error(`PROXY_STATUS_${res.status}`);
  }
  const data = await res.json();
  if (data && data.success && data.c1 && data.c2 && data.c3) {
    return {
      c1: String(data.c1),
      c2: String(data.c2),
      c3: String(data.c3),
      isFallback: Boolean(data.isFallback),
      isMonochrome: Boolean(data.isMonochrome),
      source: "proxy",
    };
  }
  throw new Error("INVALID_PROXY_RESPONSE");
}

function extractViaClientCanvasOrProxy(artworkUrl: string): Promise<AmbientPalette> {
  return new Promise((resolve) => {
    const fallbackToProxy = async () => {
      try {
        const proxyPalette = await fetchPaletteViaServerProxy(artworkUrl);
        setClientCache(artworkUrl, proxyPalette, false);
        resolve(proxyPalette);
      } catch {
        const fallbackPalette: AmbientPalette = {
          ...NEUTRAL_DARK_PALETTE,
          source: "fallback",
        };
        // Negatively cache on the client for 60s when proxy fails
        setClientCache(artworkUrl, fallbackPalette, true);
        resolve(fallbackPalette);
      }
    };

    if (typeof Image === "undefined") {
      fallbackToProxy();
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";

    let handled = false;
    const timer = setTimeout(() => {
      if (handled) return;
      handled = true;
      fallbackToProxy();
    }, 4500);

    img.onload = () => {
      if (handled) return;
      handled = true;
      clearTimeout(timer);

      try {
        const surface = getOffscreenCanvas48();
        if (!surface) {
          fallbackToProxy();
          return;
        }
        const { ctx } = surface;
        ctx.clearRect(0, 0, 48, 48);
        ctx.drawImage(img, 0, 0, 48, 48);
        const imageData = ctx.getImageData(0, 0, 48, 48);
        const palette: AmbientPalette = {
          ...extractPaletteFromRgbaPixels(imageData.data),
          source: "canvas",
        };
        setClientCache(artworkUrl, palette, false);
        resolve(palette);
      } catch {
        // SecurityError (tainted canvas) or decode error -> ALWAYS delegate to server proxy
        fallbackToProxy();
      }
    };

    img.onerror = () => {
      if (handled) return;
      handled = true;
      clearTimeout(timer);
      // img.onerror cannot distinguish missing CORS headers from HTTP 404 -> ALWAYS call /api/ambient-color
      fallbackToProxy();
    };

    img.src = artworkUrl;
  });
}

export async function resolveTrackAmbientPalette(options: {
  trackId?: string;
  artworkUrl?: string;
  dominantColorHex?: string;
}): Promise<AmbientPalette> {
  const urlKey = options.artworkUrl ? options.artworkUrl.trim() : "";
  const compositeCacheKey =
    options.trackId && urlKey
      ? `track:${options.trackId}::${urlKey}`
      : options.trackId
        ? `track:${options.trackId}`
        : "";

  if (compositeCacheKey) {
    const cachedByComposite = getClientCache(compositeCacheKey);
    if (cachedByComposite) {
      return cachedByComposite.palette;
    }
  }

  // Always extract from the actual thumbnail image when artworkUrl is present
  if (urlKey) {
    const cachedByUrl = getClientCache(urlKey);
    if (cachedByUrl) {
      if (compositeCacheKey && !cachedByUrl.isNegative) {
        setClientCache(compositeCacheKey, cachedByUrl.palette, false);
      }
      return cachedByUrl.palette;
    }

    const existingPromise = inFlightRequests.get(urlKey);
    if (existingPromise) {
      const palette = await existingPromise;
      if (compositeCacheKey && !palette.isFallback) {
        setClientCache(compositeCacheKey, palette, false);
      }
      return palette;
    }

    const reqPromise = extractViaClientCanvasOrProxy(urlKey).finally(() => {
      inFlightRequests.delete(urlKey);
    });
    inFlightRequests.set(urlKey, reqPromise);

    const resolvedPalette = await reqPromise;
    if (compositeCacheKey) {
      setClientCache(
        compositeCacheKey,
        resolvedPalette,
        Boolean(resolvedPalette.isFallback)
      );
    }
    return resolvedPalette;
  }

  // Only if no artworkUrl exists at all, allow an explicit non-default hex color
  if (
    options.dominantColorHex &&
    /^#?[0-9a-fA-F]{3,6}$/.test(options.dominantColorHex.trim()) &&
    options.dominantColorHex.trim().toLowerCase() !== "#1db954"
  ) {
    const palette = derivePaletteFromHex(options.dominantColorHex.trim());
    if (compositeCacheKey) setClientCache(compositeCacheKey, palette, false);
    return palette;
  }

  return { ...NEUTRAL_DARK_PALETTE, source: "fallback" };
}

function interpolateHexColor(hex1: string, hex2: string, t: number): string {
  const clampedT = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const [r1, g1, b1] = hexToRgb(hex1);
  const [r2, g2, b2] = hexToRgb(hex2);
  const r = r1 + (r2 - r1) * clampedT;
  const g = g1 + (g2 - g1) * clampedT;
  const b = b1 + (b2 - b1) * clampedT;
  return rgbToHex(r, g, b);
}

export function interpolatePaletteRGB(
  p1: AmbientPalette,
  p2: AmbientPalette,
  t: number
): AmbientPalette {
  return {
    c1: interpolateHexColor(p1.c1, p2.c1, t),
    c2: interpolateHexColor(p1.c2, p2.c2, t),
    c3: interpolateHexColor(p1.c3, p2.c3, t),
    isFallback: false,
  };
}

export function formatAmbientGradient(palette: AmbientPalette): string {
  return `radial-gradient(120% 65% at 50% 0%, ${palette.c1} 0%, transparent 70%), linear-gradient(180deg, ${palette.c1} 0%, ${palette.c2} 45%, ${palette.c3} 100%)`;
}
