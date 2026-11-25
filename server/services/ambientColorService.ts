import https from "https";
import dns from "dns";
import net from "net";
import { spawn } from "child_process";

function decodeImageToRgb48x48(imageBuffer: Buffer): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-vf",
      "scale=48:48",
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "pipe:1",
    ]);
    const chunks: Buffer[] = [];
    ff.stdin?.on("error", () => {});
    ff.stdout?.on("error", () => {});
    ff.stderr?.on("error", () => {});
    ff.stdout.on("data", (c: Buffer) => chunks.push(c));
    ff.on("error", reject);
    ff.on("close", (code) => {
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length >= 48 * 48 * 3) {
        resolve(new Uint8Array(out.buffer, out.byteOffset, 48 * 48 * 3));
      } else {
        reject(new Error(`ffmpeg image decode exited with ${code}`));
      }
    });
    try {
      if (ff.stdin && !ff.stdin.destroyed && ff.stdin.writable) {
        ff.stdin.end(imageBuffer);
      }
    } catch {}
  });
}

export interface AmbientPalette {
  c1: string;
  c2: string;
  c3: string;
  isFallback?: boolean;
  isMonochrome?: boolean;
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

interface CacheEntry {
  palette: AmbientPalette;
  expiresAt: number;
  isNegative: boolean;
}

const MAX_LRU_ENTRIES = 500;
const POSITIVE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const NEGATIVE_TTL_MS = 1000 * 60; // 60 seconds

const paletteLruCache = new Map<string, CacheEntry>();

export function getCachedPalette(url: string): CacheEntry | null {
  const existing = paletteLruCache.get(url);
  if (!existing) return null;
  if (Date.now() > existing.expiresAt) {
    paletteLruCache.delete(url);
    return null;
  }
  // Refresh LRU order
  paletteLruCache.delete(url);
  paletteLruCache.set(url, existing);
  return existing;
}

export function setCachedPalette(
  url: string,
  palette: AmbientPalette,
  isNegative: boolean
): void {
  if (paletteLruCache.has(url)) {
    paletteLruCache.delete(url);
  } else if (paletteLruCache.size >= MAX_LRU_ENTRIES) {
    const oldestKey = paletteLruCache.keys().next().value;
    if (oldestKey !== undefined) {
      paletteLruCache.delete(oldestKey);
    }
  }
  paletteLruCache.set(url, {
    palette,
    isNegative,
    expiresAt: Date.now() + (isNegative ? NEGATIVE_TTL_MS : POSITIVE_TTL_MS),
  });
}

// Strict external host allowlist: exact host or "." + suffix
const EXACT_ALLOWED_HOSTS = new Set<string>([
  "i.scdn.co",
  "spotifycdn.com",
  "images.unsplash.com",
  "i.ytimg.com",
  "yt3.ggpht.com",
  "c.saavncdn.com",
  "tracks.monochrome.st",
  "headphonix2.vercel.app",
]);

const SUFFIX_ALLOWED_HOSTS = [
  ".scdn.co",
  ".spotifycdn.com",
  ".ytimg.com",
  ".ggpht.com",
  ".fbcdn.net",
  ".saavncdn.com",
  ".mzstatic.com",
  ".dzcdn.net",
  ".sndcdn.com",
];

export function isAllowedImageHost(rawHost: string): boolean {
  if (!rawHost) return false;
  const host = rawHost.toLowerCase().replace(/\.+$/, "");
  if (!host || net.isIP(host) !== 0) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  if (EXACT_ALLOWED_HOSTS.has(host)) return true;
  for (const suffix of SUFFIX_ALLOWED_HOSTS) {
    if (host.endsWith(suffix) && host.length > suffix.length) {
      return true;
    }
  }
  return false;
}

function isBlockedIpv4Octets(b0: number, b1: number, b2: number, b3: number): boolean {
  if (
    [b0, b1, b2, b3].some(
      (n) => !Number.isInteger(n) || n < 0 || n > 255
    )
  ) {
    return true;
  }
  // 0.0.0.0/8 (current network)
  if (b0 === 0) return true;
  // 10.0.0.0/8 (private)
  if (b0 === 10) return true;
  // 100.64.0.0/10 (carrier-grade NAT / shared address space)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (b0 === 127) return true;
  // 169.254.0.0/16 (link-local / cloud metadata 169.254.169.254)
  if (b0 === 169 && b1 === 254) return true;
  // 172.16.0.0/12 (private)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (b0 === 192 && b1 === 0 && b2 === 0) return true;
  // 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 (documentation)
  if (b0 === 192 && b1 === 0 && b2 === 2) return true;
  if (b0 === 198 && b1 === 51 && b2 === 100) return true;
  if (b0 === 203 && b1 === 0 && b2 === 113) return true;
  // 192.168.0.0/16 (private)
  if (b0 === 192 && b1 === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true;
  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved / broadcast)
  if (b0 >= 224) return true;
  return false;
}

export function isBlockedIp(rawIp: string): boolean {
  if (!rawIp || typeof rawIp !== "string") return true;
  const cleanIp = rawIp.trim().split("%")[0].toLowerCase();
  const ipVersion = net.isIP(cleanIp);
  if (ipVersion === 0) return true;

  if (ipVersion === 4) {
    const parts = cleanIp.split(".").map((p) => parseInt(p, 10));
    if (parts.length !== 4) return true;
    return isBlockedIpv4Octets(parts[0], parts[1], parts[2], parts[3]);
  }

  // IPv6 validation
  if (
    cleanIp === "::1" ||
    cleanIp === "::" ||
    cleanIp === "0:0:0:0:0:0:0:1" ||
    cleanIp === "0:0:0:0:0:0:0:0"
  ) {
    return true;
  }

  // Unique local fc00::/7 (fc00..fdff)
  if (cleanIp.startsWith("fc") || cleanIp.startsWith("fd")) return true;
  // Link-local fe80::/10 (fe80..febf)
  if (
    cleanIp.startsWith("fe8") ||
    cleanIp.startsWith("fe9") ||
    cleanIp.startsWith("fea") ||
    cleanIp.startsWith("feb")
  ) {
    return true;
  }
  // Multicast ff00::/8
  if (cleanIp.startsWith("ff")) return true;

  // Unwrap IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:xxxx:yyyy or expanded 0:0:0:0:0:ffff:...)
  const normalizedV6 = cleanIp.replace(/^(0+:){5}ffff:/, "::ffff:");
  if (normalizedV6.startsWith("::ffff:")) {
    const tail = normalizedV6.slice("::ffff:".length);
    if (tail.includes(".")) {
      const parts = tail.split(".").map((p) => parseInt(p, 10));
      if (parts.length !== 4) return true;
      return isBlockedIpv4Octets(parts[0], parts[1], parts[2], parts[3]);
    }
    const hexParts = tail.split(":");
    if (hexParts.length === 2) {
      const high = parseInt(hexParts[0], 16);
      const low = parseInt(hexParts[1], 16);
      if (Number.isNaN(high) || Number.isNaN(low)) return true;
      const b0 = (high >> 8) & 0xff;
      const b1 = high & 0xff;
      const b2 = (low >> 8) & 0xff;
      const b3 = low & 0xff;
      return isBlockedIpv4Octets(b0, b1, b2, b3);
    }
    return true;
  }

  // IPv4-compatible IPv6 ::a.b.c.d
  if (cleanIp.startsWith("::") && cleanIp.includes(".")) {
    const tail = cleanIp.slice(2);
    const parts = tail.split(".").map((p) => parseInt(p, 10));
    if (parts.length !== 4) return true;
    return isBlockedIpv4Octets(parts[0], parts[1], parts[2], parts[3]);
  }

  return false;
}

const ALLOWED_IMAGE_MIMES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

const MAX_REDIRECT_HOPS = 3;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

function validateHopUrl(urlStr: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error("INVALID_URL");
  }
  // Strictly external https: only (no http:, no self-origin, no credentials)
  if (parsed.protocol !== "https:") {
    throw new Error("HTTPS_REQUIRED");
  }
  if (parsed.username || parsed.password) {
    throw new Error("CREDENTIALS_FORBIDDEN");
  }
  if (parsed.port && parsed.port !== "443") {
    throw new Error("FORBIDDEN_PORT");
  }
  if (!isAllowedImageHost(parsed.hostname)) {
    throw new Error(`HOST_NOT_ALLOWED: ${parsed.hostname}`);
  }
  return parsed;
}

function performSingleHopRequest(
  targetUrl: URL
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; buffer?: Buffer }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = https.request(
      targetUrl,
      {
        method: "GET",
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
        },
        lookup: (hostname, options, cb) => {
          dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
            if (err || !addresses || addresses.length === 0) {
              return cb(err || new Error("DNS_LOOKUP_FAILED"), "", 4);
            }
            for (const addr of addresses) {
              if (isBlockedIp(addr.address)) {
                return cb(
                  new Error(`SSRF_BLOCKED_IP: ${addr.address}`),
                  "",
                  addr.family
                );
              }
            }
            const wantsAll =
              typeof options === "object" &&
              options !== null &&
              (options as any).all === true;
            if (wantsAll) {
              return (cb as any)(null, addresses);
            }
            const first = addresses[0];
            return cb(null, first.address, first.family);
          });
        },
      },
      (res) => {
        const statusCode = res.statusCode || 0;

        // If redirect, immediately destroy stream and return headers for manual hop check
        if ([301, 302, 303, 307, 308].includes(statusCode)) {
          res.resume();
          if (!settled) {
            settled = true;
            resolve({ statusCode, headers: res.headers });
          }
          return;
        }

        if (statusCode !== 200) {
          res.resume();
          return finishError(new Error(`UPSTREAM_HTTP_${statusCode}`));
        }

        const rawContentType = String(res.headers["content-type"] || "");
        const mime = rawContentType.split(";")[0].trim().toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
          res.destroy();
          return finishError(new Error(`UNSUPPORTED_CONTENT_TYPE: ${mime || "none"}`));
        }

        const contentLengthHeader = res.headers["content-length"];
        if (contentLengthHeader) {
          const contentLen = parseInt(String(contentLengthHeader), 10);
          if (!Number.isNaN(contentLen) && contentLen > MAX_IMAGE_BYTES) {
            res.destroy();
            return finishError(new Error("IMAGE_TOO_LARGE"));
          }
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_IMAGE_BYTES) {
            req.destroy(new Error("IMAGE_TOO_LARGE"));
            res.destroy();
            return finishError(new Error("IMAGE_TOO_LARGE"));
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({
            statusCode,
            headers: res.headers,
            buffer: Buffer.concat(chunks, totalBytes),
          });
        });

        res.on("error", (err) => {
          finishError(err);
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("REQUEST_TIMEOUT"));
      finishError(new Error("REQUEST_TIMEOUT"));
    });

    req.on("error", (err) => {
      finishError(err);
    });

    req.end();
  });
}

import type http from "http";

export async function fetchAllowedExternalImage(initialUrl: string): Promise<Buffer> {
  let currentUrlStr = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const validatedUrl = validateHopUrl(currentUrlStr);
    const response = await performSingleHopRequest(validatedUrl);

    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      if (hop === MAX_REDIRECT_HOPS) {
        throw new Error("TOO_MANY_REDIRECTS");
      }
      const locationHeader = response.headers.location;
      if (!locationHeader || typeof locationHeader !== "string") {
        throw new Error("REDIRECT_MISSING_LOCATION");
      }
      currentUrlStr = new URL(locationHeader, validatedUrl).toString();
      continue;
    }

    if (!response.buffer || response.buffer.length === 0) {
      throw new Error("EMPTY_IMAGE_BUFFER");
    }
    return response.buffer;
  }

  throw new Error("TOO_MANY_REDIRECTS");
}

// Color math helpers (shared specification with client engine)
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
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

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = ((h % 360) + 360) % 360 / 60;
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

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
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

/**
 * Computes contrast ratios on the composited glass surface:
 * Glass overlay is rgba(18, 18, 18, 0.45) over c1.
 * Require:
 * - Pure white (#FFFFFF) contrast >= 6.5:1
 * - Secondary white/80 (rgba(255, 255, 255, 0.80)) contrast >= 4.5:1
 */
export function enforceCompositedContrast(
  h: number,
  s1: number,
  initialL1: number,
  s2: number,
  s3: number
): AmbientPalette {
  const glassAlpha = 0.45;
  const glassR = 18;
  const glassG = 18;
  const glassB = 18;

  let l1 = Math.min(0.48, Math.max(0.14, initialL1));

  while (l1 > 0.10) {
    const [r1, g1, b1] = hslToRgb(h, s1, l1);
    const bgR = glassAlpha * glassR + (1 - glassAlpha) * r1;
    const bgG = glassAlpha * glassG + (1 - glassAlpha) * g1;
    const bgB = glassAlpha * glassB + (1 - glassAlpha) * b1;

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

export function extractPaletteFromRgbPixels(
  rgbData: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4
): AmbientPalette {
  const totalPixels = Math.floor(rgbData.length / channels);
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

  for (let i = 0; i < rgbData.length; i += channels) {
    if (channels === 4 && rgbData[i + 3] < 128) continue;
    const r = rgbData[i];
    const g = rgbData[i + 1];
    const b = rgbData[i + 2];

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

  // Require at least 8% valid pixels passing the luma cutoff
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

export async function extractAmbientColorFromUrl(urlStr: string): Promise<AmbientPalette> {
  const cached = getCachedPalette(urlStr);
  if (cached) {
    if (cached.isNegative) {
      throw new Error("NEGATIVE_CACHED_FAILURE");
    }
    return cached.palette;
  }

  try {
    const imageBuffer = await fetchAllowedExternalImage(urlStr);
    const rawPixels = await decodeImageToRgb48x48(imageBuffer);

    const palette = extractPaletteFromRgbPixels(rawPixels, 3);
    setCachedPalette(urlStr, palette, false);
    return palette;
  } catch (err) {
    setCachedPalette(urlStr, NEUTRAL_DARK_PALETTE, true);
    throw err;
  }
}
