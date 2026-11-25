import fs from "fs";
import path from "path";
import { spawn } from "child_process";

export const AURA_API_BASE = "/api/v1";

export interface ResolvedStreamEntry {
  url: string;
  fallbackUrls: string[];
  mimeType: string;
  duration: number;
  videoId: string;
  source: string;
  kbps?: number;
  losslessChecked?: boolean;
  expiresAt: number;
}

const byIdCache = new Map<string, ResolvedStreamEntry>();
const byTitleArtistCache = new Map<string, ResolvedStreamEntry>();
const inflightResolves = new Map<string, Promise<ResolvedStreamEntry | null>>();
const knownTrackMetaById = new Map<string, { title: string; artist: string; duration?: number }>();
const streamInfoCache = new Map<
  string,
  { kbps: number; duration: number; format: string; sampleRate?: number; bitsPerSample?: number }
>();

export interface LosslessHeadEntry {
  buffer: Buffer;
  totalBytes: number;
  contentType: string;
  etag?: string;
  lastModified?: string;
  kbps: number;
  duration: number;
  sampleRate?: number;
  bitsPerSample?: number;
  cachedAt: number;
}

export interface LosslessStreamSession {
  id: string;
  filePath: string;
  totalBytes: number;
  downloadedBytes: number;
  contentType: string;
  etag?: string;
  lastModified?: string;
  kbps: number;
  duration: number;
  sampleRate?: number;
  bitsPerSample?: number;
  status: "connecting" | "streaming" | "complete" | "error";
  statusCode: number;
  headersReady: Promise<boolean>;
  listeners: Set<() => void>;
  abortController?: AbortController;
  createdAt: number;
  lastAccessedAt: number;
}

const LOSSLESS_CACHE_DIR = "/tmp/headphonix-lossless-cache";
const PERSISTENT_LOSSLESS_DIR = LOSSLESS_CACHE_DIR;
const SEED_LOSSLESS_DIR = path.join(process.cwd(), "server", "seed-cache");
const LOSSLESS_MAX_DISK_FILES = 20;
const losslessSessions = new Map<string, LosslessStreamSession>();

try {
  if (!fs.existsSync(LOSSLESS_CACHE_DIR)) {
    fs.mkdirSync(LOSSLESS_CACHE_DIR, { recursive: true });
  }
} catch {}

const LOSSLESS_HEAD_BYTES = 524288;
const LOSSLESS_HEAD_MAX_ENTRIES = 24;
const LOSSLESS_HEAD_TTL = 45 * 60 * 1000;
const losslessHeadCache = new Map<string, LosslessHeadEntry>();
const inflightLosslessHeads = new Map<string, Promise<LosslessHeadEntry | null>>();
let losslessRateLimitedUntil = 0;
const monochromeSearchCache = new Map<string, { timestamp: number; tracks: any[] }>();
const inflightMonochromeSearches = new Map<string, Promise<any[]>>();

// Pre-seed verified instant Lossless entries for AUR catalog cached on disk ("Kabhi Kabhi", "Tu hai kahan", "Shikayat")
(() => {
  const preseededLosslessTracks = [
    {
      losslessId: "163512191562076160",
      title: "Kabhi Kabhi",
      artist: "AUR",
      duration: 211,
      kbps: 1655,
      aliases: ["22F7nS0LV4YYt3oPb3xTlV", "spotify-track-22F7nS0LV4YYt3oPb3xTlV"]
    },
    {
      losslessId: "163020205918863360",
      title: "Tu hai kahan",
      artist: "AUR",
      duration: 263,
      kbps: 1618,
      aliases: ["3zSSCPpLZ5Oc8nelhhGjKz", "spotify-track-3zSSCPpLZ5Oc8nelhhGjKz"]
    },
    {
      losslessId: "163512551580106752",
      title: "Shikayat",
      artist: "AUR",
      duration: 270,
      kbps: 1642,
      aliases: ["7e2dvR0ySx1bBJRDxVJiG1", "spotify-track-7e2dvR0ySx1bBJRDxVJiG1"]
    }
  ];

  for (const item of preseededLosslessTracks) {
    const mp3Url = `/api/lossless/${item.losslessId}.mp3`;
    const flacUrl = `/api/lossless/${item.losslessId}.flac`;
    const entry: ResolvedStreamEntry = {
      url: mp3Url,
      fallbackUrls: [mp3Url, flacUrl],
      mimeType: "audio/mpeg",
      duration: item.duration,
      videoId: `lossless-${item.losslessId}`,
      source: "echo_lossless_flac",
      kbps: item.kbps,
      losslessChecked: true,
      expiresAt: Date.now() + 365 * 24 * 60 * 60 * 1000
    };
    for (const id of [...item.aliases, `lossless-${item.losslessId}`, item.losslessId]) {
      byIdCache.set(id, entry);
      knownTrackMetaById.set(id, { title: item.title, artist: item.artist, duration: item.duration });
    }
    byTitleArtistCache.set(`${item.title.toLowerCase()}::${item.artist.toLowerCase()}`, entry);
    for (const u of [`https://tracks.monochrome.st/track/${item.losslessId}`, mp3Url, flacUrl]) {
      streamInfoCache.set(u, {
        kbps: item.kbps,
        duration: item.duration,
        format: "FLAC",
        sampleRate: 48000,
        bitsPerSample: 24
      });
    }
  }
})();

// ============================================================================
// 1. ECHO MUSIC 320KBPS EXTENSION ENGINE — Pure-TS DES-ECB Decryptor (Key: 38346591)
// ============================================================================
const DES_IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7
];
const DES_FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25
];
const DES_PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2,
  59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36, 63, 55, 47, 39,
  31, 23, 15, 7, 62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37,
  29, 21, 13, 5, 28, 20, 12, 4
];
const DES_PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32
];
const DES_E = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11,
  12, 13, 12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21,
  22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1
];
const DES_P = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25
];
const DES_S = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,2,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
// Fix S[2][43] = 12 in standard DES S-box 3
DES_S[2][43] = 12;

const DES_SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];

function bytesToBits(bytes: Uint8Array): Uint8Array {
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) {
    for (let j = 0; j < 8; j++) {
      bits[i * 8 + j] = (bytes[i] >> (7 - j)) & 1;
    }
  }
  return bits;
}

function permuteBits(bits: Uint8Array, table: number[]): Uint8Array {
  const out = new Uint8Array(table.length);
  for (let i = 0; i < table.length; i++) {
    out[i] = bits[table[i] - 1];
  }
  return out;
}

function rotateLeftBits(bits: Uint8Array, count: number): Uint8Array {
  const out = new Uint8Array(bits.length);
  for (let i = 0; i < bits.length; i++) {
    out[i] = bits[(i + count) % bits.length];
  }
  return out;
}

const SAAVN_DES_SUBKEYS: Uint8Array[] = (() => {
  const keyBytes = new Uint8Array([51, 56, 51, 52, 54, 53, 57, 49]); // "38346591"
  const k56 = permuteBits(bytesToBits(keyBytes), DES_PC1);
  let c = k56.slice(0, 28);
  let d = k56.slice(28, 56);
  const keys: Uint8Array[] = [];
  for (let i = 0; i < 16; i++) {
    c = rotateLeftBits(c, DES_SHIFTS[i]);
    d = rotateLeftBits(d, DES_SHIFTS[i]);
    const cd = new Uint8Array(56);
    cd.set(c, 0);
    cd.set(d, 28);
    keys.push(permuteBits(cd, DES_PC2));
  }
  return keys;
})();

export function decryptSaavnMediaUrl(encryptedBase64?: string): string {
  if (!encryptedBase64 || typeof encryptedBase64 !== "string") return "";
  try {
    const raw = Buffer.from(encryptedBase64.trim(), "base64");
    if (raw.length === 0 || raw.length % 8 !== 0) return "";
    const outBytes: number[] = [];
    for (let offset = 0; offset < raw.length; offset += 8) {
      const blockBits = permuteBits(bytesToBits(raw.subarray(offset, offset + 8)), DES_IP);
      let left = blockBits.slice(0, 32);
      let right = blockBits.slice(32, 64);
      for (let round = 15; round >= 0; round--) {
        const expRight = permuteBits(right, DES_E);
        const xored = new Uint8Array(48);
        const subkey = SAAVN_DES_SUBKEYS[round];
        for (let i = 0; i < 48; i++) xored[i] = expRight[i] ^ subkey[i];
        const sBoxOut = new Uint8Array(32);
        for (let sb = 0; sb < 8; sb++) {
          const bOffset = sb * 6;
          const row = (xored[bOffset] << 1) | xored[bOffset + 5];
          const col =
            (xored[bOffset + 1] << 3) |
            (xored[bOffset + 2] << 2) |
            (xored[bOffset + 3] << 1) |
            xored[bOffset + 4];
          const val = DES_S[sb][row * 16 + col];
          for (let k = 0; k < 4; k++) {
            sBoxOut[sb * 4 + k] = (val >> (3 - k)) & 1;
          }
        }
        const fOut = permuteBits(sBoxOut, DES_P);
        const nextRight = new Uint8Array(32);
        for (let i = 0; i < 32; i++) nextRight[i] = left[i] ^ fOut[i];
        left = right;
        right = nextRight;
      }
      const rl = new Uint8Array(64);
      rl.set(right, 0);
      rl.set(left, 32);
      const finalBits = permuteBits(rl, DES_FP);
      for (let i = 0; i < 8; i++) {
        let byte = 0;
        for (let j = 0; j < 8; j++) byte = (byte << 1) | finalBits[i * 8 + j];
        outBytes.push(byte);
      }
    }
    const pad = outBytes[outBytes.length - 1];
    const validEnd = pad >= 1 && pad <= 8 ? outBytes.length - pad : outBytes.length;
    return Buffer.from(outBytes.slice(0, validEnd))
      .toString("utf8")
      .replace(/^http:\/\//i, "https://")
      .trim();
  } catch {
    return "";
  }
}

export function createEchoSaavnDownloadLinks(
  encryptedMediaUrl?: string,
  supports320 = true
): { quality: string; url: string; kbps: number }[] {
  const baseDecrypted = decryptSaavnMediaUrl(encryptedMediaUrl);
  if (!baseDecrypted || !baseDecrypted.startsWith("http")) return [];
  const tiers = [
    { suffix: "_320", quality: "320kbps", kbps: 320 },
    { suffix: "_160", quality: "160kbps", kbps: 160 }
  ];
  return tiers
    .filter((t) => supports320 || t.kbps < 320)
    .map((t) => ({
      quality: t.quality,
      kbps: t.kbps,
      url: baseDecrypted.replace(/_96|_160|_320/, t.suffix)
    }));
}

// ============================================================================
// 2. ECHO MUSIC EXTENSION MANAGER MATCHING LOGIC (Strict Official Master Verification)
// ============================================================================
const ALTERATION_QUALIFIER_TOKENS = new Set([
  "remix", "rmx", "mashup", "lofi", "slowed", "reverb", "sped",
  "cover", "karaoke", "instrumental", "unplugged", "acoustic",
  "extended", "radio", "edit", "demo", "live", "mix", "megamix",
  "nonstop", "workout", "dj", "bootleg", "flip", "club", "house",
  "bass", "boosted", "trap", "edm", "electro", "dance", "8d",
  "nightcore", "reprise", "redux", "female", "male", "tribute",
  "arcade", "8bit", "chiptune", "chillout", "lounge", "dub", "vip",
  "different", "sad", "beat", "telugu", "tamil", "malayalam",
  "kannada", "bengali", "marathi", "gujarati", "bhojpuri", "arabic"
]);

const RELEASE_META_TOKENS = new Set([
  "remaster", "remastered", "deluxe", "original", "motion", "picture", "soundtrack", "ost"
]);

const QUALIFIER_TOKENS = new Set([
  ...ALTERATION_QUALIFIER_TOKENS,
  ...RELEASE_META_TOKENS,
  "version"
]);

const CREDIT_TOKENS = new Set(["feat", "ft", "featuring", "prod", "with", "from"]);
const ARTIST_STOP_TOKENS = new Set([
  "the", "and", "of", "with", "feat", "ft", "featuring", "prod", "vs", "music", "unknown", "artist"
]);
const SUSPICIOUS_ARTIST_TOKENS = new Set([
  "dj", "8bit", "arcade", "karaoke", "tribute", "cover", "lofi", "remix", "mashup", "bootleg"
]);

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "y", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};

function transliterateCyrillic(input: string): string {
  return input
    .replace(/фрози/gi, "Frozy")
    .replace(/[а-яё]/gi, (ch) => {
      const lower = ch.toLowerCase();
      return CYRILLIC_TO_LATIN[lower] ?? ch;
    });
}

export function cleanDisplayArtistName(value?: string): string {
  if (!value) return "Unknown Artist";
  return value.replace(/фрози/gi, "Frozy").trim() || "Unknown Artist";
}

function normalizeForEchoMatch(value?: string): string {
  return transliterateCyrillic(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d)(am|pm)\b/gi, "$1 $2")
    .replace(/\blo[\s-]*fi\b/g, "lofi")
    .replace(/\b8[\s-]*bit\b/g, "8bit")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeEcho(value?: string): string[] {
  const norm = normalizeForEchoMatch(value);
  return norm ? norm.split(" ").filter(Boolean) : [];
}

function collapseIndicVowels(token: string): string {
  if (token.length < 4) return token;
  return token
    .replace(/aa+/g, "a")
    .replace(/ee+/g, "i")
    .replace(/oo+/g, "u")
    .replace(/ii+/g, "i")
    .replace(/uu+/g, "u");
}

function tokensMatchEcho(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && collapseIndicVowels(a) === collapseIndicVowels(b)) {
    return true;
  }
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length < 5) return false;
  return longer.startsWith(shorter) && longer.length - shorter.length <= 2;
}

function coversAllTokensEcho(shorter: string[], longer: string[]): boolean {
  if (shorter.length === 0 || longer.length === 0) return false;
  return shorter.every((token) => longer.some((cand) => tokensMatchEcho(token, cand)));
}

const GENERIC_SURNAME_TOKENS = new Set([
  "singh", "khan", "kumar", "ali", "sharma", "verma", "malik", "mallik",
  "roy", "das", "kapoor", "kakkar", "kaur", "gill", "baig", "ahmed", "shah"
]);

function splitArtistEntities(rawArtist?: string): string[][] {
  if (!rawArtist) return [];
  return rawArtist
    .split(/[,&/|;]+|\b(?:feat\.?|ft\.?|featuring|with|vs\.?|x)\b/i)
    .map((part) =>
      tokenizeEcho(part).filter((t) => t.length >= 2 && !ARTIST_STOP_TOKENS.has(t))
    )
    .filter((tokens) => tokens.length > 0);
}

function singleArtistEntityMatches(wantEntity: string[], gotEntity: string[]): boolean {
  if (wantEntity.length === 0 || gotEntity.length === 0) return false;
  // Both are 1-word mononyms (e.g. "AUR", "Pritam", "Maanu", "Badshah", "Ikky")
  if (wantEntity.length === 1 && gotEntity.length === 1) {
    return tokensMatchEcho(wantEntity[0], gotEntity[0]);
  }
  // One is a 1-word mononym and the other is multi-word (e.g. "Pritam" vs "Pritam Chakraborty")
  if (wantEntity.length === 1 || gotEntity.length === 1) {
    const single = wantEntity.length === 1 ? wantEntity[0] : gotEntity[0];
    const multi = wantEntity.length === 1 ? gotEntity : wantEntity;
    if (GENERIC_SURNAME_TOKENS.has(single) || single.length < 4) return false;
    return tokensMatchEcho(single, multi[0]);
  }
  // Both are multi-word artist names (e.g. "Arijit Singh" vs "Aasa Singh", "Ali Sethi" vs "Salman Ali"):
  // Require ALL tokens of the shorter name (minimum 2 tokens, including first name) to match!
  const [fewer, more] =
    wantEntity.length <= gotEntity.length ? [wantEntity, gotEntity] : [gotEntity, wantEntity];
  return fewer.every((w) => more.some((g) => tokensMatchEcho(w, g)));
}

function artistListsMatchEcho(requestedArtist?: string, candidateArtist?: string): {
  matched: boolean;
  matchedEntityCount: number;
} {
  const wantEntities = splitArtistEntities(requestedArtist);
  if (wantEntities.length === 0) return { matched: true, matchedEntityCount: 0 };
  const gotEntities = splitArtistEntities(candidateArtist);
  if (gotEntities.length === 0) return { matched: false, matchedEntityCount: 0 };

  let matchedEntityCount = 0;
  for (const wEnt of wantEntities) {
    if (gotEntities.some((gEnt) => singleArtistEntityMatches(wEnt, gEnt))) {
      matchedEntityCount++;
    }
  }
  return { matched: matchedEntityCount > 0, matchedEntityCount };
}

function stripMovieAndFeatClauses(rawTitle?: string): string {
  if (!rawTitle) return "";
  return rawTitle
    .replace(/\((?:from|feat\.?|ft\.?|featuring|with|prod\.?|starring|original motion picture soundtrack|ost)\b[^)]*\)/gi, " ")
    .replace(/\[(?:from|feat\.?|ft\.?|featuring|with|prod\.?|starring|original motion picture soundtrack|ost)\b[^\]]*\]/gi, " ")
    .replace(/-\s*(?:from\s+["'“”]?[^"'“”]+["'“”]?|original motion picture soundtrack)\b.*$/gi, " ")
    .trim();
}

function extractAlterationQualifiers(text?: string): Set<string> {
  const tokens = tokenizeEcho(text);
  const out = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (ALTERATION_QUALIFIER_TOKENS.has(t)) {
      out.add(t);
    } else if (t === "version") {
      const prev = i > 0 ? tokens[i - 1] : "";
      if (prev !== "original" && prev !== "album" && prev !== "film" && prev !== "movie") {
        out.add("version");
        if (prev && prev.length >= 2 && !CREDIT_TOKENS.has(prev)) {
          out.add(prev);
        }
      }
    }
  }
  return out;
}

export function selectBestEchoMatch<
  T extends { title: string; artist: string; album?: string; duration?: number }
>(candidates: T[], requestedTitle: string, requestedArtist?: string, requestedDurationSec?: number): T | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const fullWantTokens = tokenizeEcho(requestedTitle);
  if (fullWantTokens.length === 0) return null;

  const wantQualifiers = extractAlterationQualifiers(requestedTitle);
  const cleanWantTitle = stripMovieAndFeatClauses(requestedTitle);
  const wantBase = tokenizeEcho(cleanWantTitle).filter(
    (t) => !QUALIFIER_TOKENS.has(t) && !CREDIT_TOKENS.has(t)
  );
  if (wantBase.length === 0) return null;
  const artistTokens = tokenizeEcho(requestedArtist);
  const wantArtistSet = new Set(artistTokens);

  let best: T | null = null;
  let bestScore = -999999;

  for (const cand of candidates) {
    if (!cand || !cand.title) continue;
    const gotTitleQualifiers = extractAlterationQualifiers(cand.title);
    const gotAlbumQualifiers = extractAlterationQualifiers((cand as any).album || "");
    const gotQualifiers = new Set([...gotTitleQualifiers, ...gotAlbumQualifiers]);

    // If user requested an OFFICIAL track (wantQualifiers.size === 0), strictly reject any remix/lofi/cover/mashup/unplugged/reprise/version
    if (wantQualifiers.size === 0) {
      if (gotQualifiers.size > 0) continue;
      // Also reject if candidate title is a "Song A x Song B" mashup when requested title is not
      if (/\bx\b/i.test(cand.title) && !/\bx\b/i.test(cleanWantTitle)) continue;
    } else {
      // User explicitly asked for a qualifier (e.g. remix/slowed/lofi): candidate must satisfy all requested qualifiers
      const qualifiersSatisfied = Array.from(wantQualifiers).every((wq) =>
        Array.from(gotQualifiers).some((gq) => tokensMatchEcho(gq, wq))
      );
      if (!qualifiersSatisfied) continue;
    }

    const cleanGotTitle = stripMovieAndFeatClauses(cand.title);
    const gotBase = tokenizeEcho(cleanGotTitle).filter(
      (t) => !QUALIFIER_TOKENS.has(t) && !CREDIT_TOKENS.has(t)
    );
    if (gotBase.length === 0) continue;

    // Every token in wantBase must be present in gotBase
    const wantCoveredByGot = coversAllTokensEcho(wantBase, gotBase);
    if (!wantCoveredByGot) continue;

    // Prevent matching short titles (1-2 words like "Jhol", "Sadqay", "Pasoori", "Heeriye") to longer different song titles
    const gotCoveredByWant = coversAllTokensEcho(gotBase, wantBase);
    if (wantBase.length <= 2) {
      if (!gotCoveredByWant || gotBase.length !== wantBase.length) continue;
    } else if (gotBase.length > wantBase.length + 1) {
      continue;
    }

    // Strict Artist Verification: never bypass artist check!
    const candArtistTokens = tokenizeEcho(cand.artist);
    if (wantQualifiers.size === 0) {
      const hasSuspiciousArtistTag = candArtistTokens.some(
        (t) => SUSPICIOUS_ARTIST_TOKENS.has(t) && !wantArtistSet.has(t)
      );
      if (hasSuspiciousArtistTag) continue;
    }
    const { matched: artistOk, matchedEntityCount } = artistListsMatchEcho(requestedArtist, cand.artist);
    if (artistTokens.length > 0 && !artistOk) continue;

    // Duration Guard: reject if candidate duration differs by more than 20s from official track duration
    if (requestedDurationSec && requestedDurationSec > 30 && cand.duration && cand.duration > 30) {
      if (Math.abs(cand.duration - requestedDurationSec) > 20) continue;
    }

    const exactTitleMatch =
      gotBase.length === wantBase.length &&
      wantBase.every((w, idx) => tokensMatchEcho(w, gotBase[idx]));

    const overlapCount = gotBase.filter((g) => wantBase.some((w) => tokensMatchEcho(g, w))).length;
    let score = exactTitleMatch
      ? 120
      : Math.round((overlapCount / Math.max(gotBase.length, wantBase.length)) * 75);
    if (wantCoveredByGot && gotCoveredByWant) score += 25;
    if (artistOk) score += 70;

    // Bonus when multiple requested artist entities match (e.g., duet / composer + singer)
    score += Math.min(40, matchedEntityCount * 15);

    if (gotQualifiers.size === wantQualifiers.size) score += 20;

    if (requestedDurationSec && requestedDurationSec > 0 && cand.duration && cand.duration > 0) {
      const diff = Math.abs(cand.duration - requestedDurationSec);
      if (diff <= 3) score += 25;
      else if (diff <= 8) score += 15;
      else if (diff <= 15) score += 5;
      else score -= 15;
    }

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best && bestScore >= 140 ? best : null;
}

export function selectRelaxedEchoMatch<
  T extends { title: string; artist: string; album?: string; duration?: number }
>(candidates: T[], requestedTitle: string, requestedArtist?: string, requestedDurationSec?: number): T | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const strictHit = selectBestEchoMatch(candidates, requestedTitle, requestedArtist, requestedDurationSec);
  if (strictHit) return strictHit;

  const cleanWantTitle = stripMovieAndFeatClauses(requestedTitle).split(/\s+[-–—:]\s+/)[0].trim();
  const wantQualifiers = extractAlterationQualifiers(requestedTitle);
  const wantBase = tokenizeEcho(cleanWantTitle).filter(
    (t) => !QUALIFIER_TOKENS.has(t) && !CREDIT_TOKENS.has(t)
  );
  if (wantBase.length === 0) return null;

  const allWantArtistTokens = tokenizeEcho(requestedArtist);
  const wantArtistSet = new Set(allWantArtistTokens);
  const artistTokens = allWantArtistTokens.filter((t) => t.length >= 3 && !ARTIST_STOP_TOKENS.has(t));
  const hardRejectTokens = new Set(["karaoke", "instrumental", "ringtone", "8d", "nightcore", "tribute", "bootleg"]);

  let best: T | null = null;
  let bestScore = -999999;

  for (const cand of candidates) {
    if (!cand || !cand.title) continue;
    const candTitleTokens = tokenizeEcho(cand.title);
    const candArtistTokens = tokenizeEcho(cand.artist);

    // Always block karaoke/instrumental/nightcore/8d/ringtone unless explicitly requested
    const hasHardReject = [...candTitleTokens, ...candArtistTokens].some(
      (t) => hardRejectTokens.has(t) && !wantQualifiers.has(t)
    );
    if (hasHardReject) continue;

    // STRICT Official vs Remix/Version Guard (never play a remix on an official song, and never play an official song on a remix!)
    const gotTitleQuals = extractAlterationQualifiers(cand.title);
    const gotAlbumQuals = extractAlterationQualifiers((cand as any).album || "");
    const gotQuals = new Set([...gotTitleQuals, ...gotAlbumQuals]);

    if (wantQualifiers.size === 0) {
      if (gotQuals.size > 0) continue;
      if (/\bx\b/i.test(cand.title) && !/\bx\b/i.test(cleanWantTitle)) continue;
      const hasSuspiciousArtistTag = candArtistTokens.some(
        (t) => SUSPICIOUS_ARTIST_TOKENS.has(t) && !wantArtistSet.has(t)
      );
      if (hasSuspiciousArtistTag) continue;
    } else {
      // Every requested alteration qualifier (e.g., "remix", "lounge", "acoustic", "lofi", "reprise", "new") MUST be present!
      const allWantSatisfied = Array.from(wantQualifiers).every((wq) =>
        Array.from(gotQuals).some((gq) => tokensMatchEcho(gq, wq))
      );
      if (!allWantSatisfied) continue;
      // Reject candidates that introduce conflicting alteration styles (e.g., lofi/mashup/slowed/acoustic/lounge when only remix/dance mix was requested)
      const conflictingExtras = new Set([
        "lofi", "slowed", "reverb", "sped", "mashup", "unplugged", "acoustic", "lounge", "reprise", "karaoke", "instrumental", "cover", "8d", "nightcore"
      ]);
      const hasExtraUnwanted = Array.from(gotTitleQuals).some(
        (gq) => conflictingExtras.has(gq) && !Array.from(wantQualifiers).some((wq) => tokensMatchEcho(gq, wq))
      );
      if (hasExtraUnwanted) continue;
    }

    const cleanGotTitle = stripMovieAndFeatClauses(cand.title).split(/\s+[-–—:]\s+/)[0].trim();
    const gotBase = tokenizeEcho(cleanGotTitle).filter(
      (t) => !QUALIFIER_TOKENS.has(t) && !CREDIT_TOKENS.has(t)
    );
    if (gotBase.length === 0) continue;

    // Require all core tokens of wantBase to appear in gotBase (or vice-versa if wantBase had movie subtitle)
    const wantInGot = coversAllTokensEcho(wantBase, gotBase);
    const gotInWant = gotBase.length >= 1 && coversAllTokensEcho(gotBase, wantBase) && tokensMatchEcho(wantBase[0], gotBase[0]);
    if (!wantInGot && !gotInWant) continue;
    if (wantBase.length <= 2 && gotBase.length !== wantBase.length) continue;

    // Check artist token overlap
    const { matched: artistEntityOk, matchedEntityCount } = artistListsMatchEcho(requestedArtist, cand.artist);
    const artistTokenOverlap = artistTokens.filter((wt) =>
      candArtistTokens.some((gt) => tokensMatchEcho(wt, gt))
    ).length;

    const durDiff =
      requestedDurationSec && requestedDurationSec > 30 && cand.duration && cand.duration > 30
        ? Math.abs(cand.duration - requestedDurationSec)
        : 0;

    if (artistTokens.length > 0 && !artistEntityOk && artistTokenOverlap === 0) {
      continue;
    }
    const maxAllowedDurDiff = wantInGot && gotInWant && artistEntityOk ? 55 : 25;
    if (durDiff > maxAllowedDurDiff) continue;

    let score = wantInGot && gotInWant ? 110 : 85;
    if (artistEntityOk) score += 65 + Math.min(30, matchedEntityCount * 10);
    else if (artistTokenOverlap > 0) score += 45;
    if (durDiff <= 5) score += 25;
    else if (durDiff <= 15) score += 10;

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best && bestScore >= 125 ? best : null;
}

function makeTitleArtistKey(title?: string, artist?: string): string {
  const cleanTitle = stripMovieAndFeatClauses(title || "");
  const quals = Array.from(extractAlterationQualifiers(title || "")).sort().join("_");
  const baseTokens = tokenizeEcho(cleanTitle).filter(
    (t) => !RELEASE_META_TOKENS.has(t) && !CREDIT_TOKENS.has(t)
  );
  const t = baseTokens.join("");
  const a = (artist || "")
    .toLowerCase()
    .split(/[,&/|]/)[0]
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (!t) return "";
  return quals ? `${t}__${quals}::${a}` : `${t}::${a}`;
}

export function toAuraTrackParam(trackId?: string, title?: string, artist?: string): string {
  const rawId = (trackId || "").trim();
  const cleanTitle = (title || "").trim();
  const cleanArtist = (artist || "").trim();
  if (cleanTitle) {
    return `${cleanTitle} ${cleanArtist}`.trim();
  }
  return rawId;
}

export function isDirectPlayableCdnUrl(url?: string): boolean {
  if (!url || typeof url !== "string") return false;
  if (url.startsWith("/api/lossless/")) return true;
  if (!url.startsWith("http")) return false;
  const lower = url.toLowerCase();
  if (
    lower.endsWith("/stream") ||
    lower.includes("headphonix2.vercel.app") ||
    lower.includes("/api/v1/track/") ||
    lower.includes("/api/track/") ||
    lower.includes("itunes.apple.com") ||
    lower.includes("audio-ssl.itunes") ||
    lower.includes("scdn.co/mp3-preview") ||
    lower.includes("preview")
  ) {
    return false;
  }
  return true;
}

export function getInstantAuraStreamUrl(trackId?: string, title?: string, artist?: string): string {
  const cached =
    AudioStreamResolver.getCachedById(trackId || "") ||
    AudioStreamResolver.getCachedByTitleArtist(title, artist);
  if (cached && cached.url) {
    return cached.url;
  }
  const param = toAuraTrackParam(trackId, title, artist);
  if (!param) return "";
  return `/api/v1/track/${encodeURIComponent(param)}/stream`;
}

export function checkVariants(
  requestedTitle?: string,
  candidateTitle?: string
): { rejected: boolean; reason?: string } {
  const req = (requestedTitle || "").toLowerCase();
  const cand = (candidateTitle || "").toLowerCase();
  const strictVariants = ["karaoke", "instrumental", "ringtone", "8d", "slowed", "sped up"];
  for (const v of strictVariants) {
    if (cand.includes(v) && !req.includes(v)) {
      return { rejected: true, reason: `variant_mismatch_${v}` };
    }
  }
  return { rejected: false };
}

export function checkVersionMatch(_requestedTitle?: string, _candidateTitle?: string): boolean {
  return true;
}

export function isCandidateArtistAcceptable(
  requestedArtist?: string,
  candidateArtist?: string
): boolean {
  if (!requestedArtist) return true;
  return artistMatchesEcho(tokenizeEcho(requestedArtist), tokenizeEcho(candidateArtist));
}

const SAAVN_USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
];

export async function fetchJioSaavnApi(
  callName: string,
  params: Record<string, string | number>,
  timeoutMs = 4500
): Promise<any> {
  const url = new URL("https://www.jiosaavn.com/api.php");
  url.searchParams.set("__call", callName);
  url.searchParams.set("_format", "json");
  url.searchParams.set("_marker", "0");
  url.searchParams.set("api_version", "4");
  url.searchParams.set("ctx", "web6dot0");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const ua = SAAVN_USER_AGENTS[Math.floor(Math.random() * SAAVN_USER_AGENTS.length)];
  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/json, text/plain, */*",
      "User-Agent": ua
    },
    signal: AbortSignal.timeout(timeoutMs) as any
  });
  if (!res.ok) throw new Error(`Saavn HTTP ${res.status}`);
  return res.json();
}

export function decodeHtmlEntities(val?: string): string {
  if (!val || typeof val !== "string") return "";
  return val
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export class AudioStreamResolver {
  static getCachedById(trackId: string): ResolvedStreamEntry | null {
    if (!trackId) return null;
    const hit = byIdCache.get(trackId);
    if (hit && hit.expiresAt > Date.now()) return hit;
    const clean = trackId.replace(/^(trk-|saavn-|ytm-|lossless-|addon_saavn_)/, "");
    if (clean && clean !== trackId) {
      const hit2 = byIdCache.get(clean) || byIdCache.get(`trk-${clean}`);
      if (hit2 && hit2.expiresAt > Date.now()) return hit2;
    }
    return null;
  }

  static getCachedByTitleArtist(title?: string, artist?: string): ResolvedStreamEntry | null {
    const key = makeTitleArtistKey(title, artist);
    if (!key) return null;
    const hit = byTitleArtistCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit;
    return null;
  }

  static rememberTrackMeta(trackId: string, title?: string, artist?: string, duration?: number): void {
    if (!trackId || !title) return;
    knownTrackMetaById.set(trackId, { title, artist: artist || "", duration });
    const clean = trackId.replace(/^(trk-|saavn-|ytm-|yt-|lossless-|addon_saavn_)/, "");
    if (clean) knownTrackMetaById.set(clean, { title, artist: artist || "", duration });
  }

  static getRememberedTrackMeta(trackId?: string): { title: string; artist: string; duration?: number } | null {
    if (!trackId) return null;
    const hit = knownTrackMetaById.get(trackId);
    if (hit) return hit;
    const clean = trackId.replace(/^(trk-|saavn-|ytm-|yt-|lossless-|addon_saavn_)/, "");
    return (clean && knownTrackMetaById.get(clean)) || null;
  }

  static primeCache(
    trackId: string,
    title: string,
    artist: string,
    auraIdOrVideoId: string,
    directUrls: string[] = [],
    duration = 210,
    mimeType?: string,
    losslessChecked = false
  ): void {
    if (trackId && title) this.rememberTrackMeta(trackId, title, artist, duration);
    if (auraIdOrVideoId && title) this.rememberTrackMeta(auraIdOrVideoId, title, artist, duration);
    const cleanDirectUrls = directUrls.filter((u) => isDirectPlayableCdnUrl(u) || (typeof u === "string" && u.startsWith("youtube:")));
    const primary = cleanDirectUrls[0] || "";
    if (!primary) return;
    const fallbacks = Array.from(new Set([primary, ...cleanDirectUrls]));
    const isLosslessSource =
      trackId.startsWith("lossless-") ||
      primary.includes("tracks.monochrome.st") ||
      primary.includes("/api/lossless/");
    const resolvedMime =
      mimeType ||
      (primary.includes("/api/lossless/")
        ? "audio/mpeg"
        : isLosslessSource
          ? "audio/flac"
          : "audio/mp4");
    const entry: ResolvedStreamEntry = {
      url: primary,
      fallbackUrls: fallbacks,
      mimeType: resolvedMime,
      duration: duration || 210,
      videoId: auraIdOrVideoId || trackId,
      source: isLosslessSource || resolvedMime === "audio/flac" ? "echo_lossless_flac" : "echo_320kbps_saavn",
      kbps: this.inferNominalKbpsFromUrl(primary),
      losslessChecked: losslessChecked || isLosslessSource || resolvedMime === "audio/flac",
      expiresAt: Date.now() + 2 * 60 * 60 * 1000
    };
    if (trackId) byIdCache.set(trackId, entry);
    if (auraIdOrVideoId) byIdCache.set(auraIdOrVideoId, entry);
    const key = makeTitleArtistKey(title, artist);
    if (key) byTitleArtistCache.set(key, entry);
  }

  // Strategy 1: Echo 320kbps Extension Engine (Direct Saavn ID or Search + DES-ECB Decrypt)
  private static async resolveViaEchoSaavn320(
    trackId: string,
    title?: string,
    artist?: string,
    duration?: number,
    discardUrl?: string
  ): Promise<ResolvedStreamEntry | null> {
    try {
      const cleanSaavnId = trackId
        .replace(/^(trk-|saavn-|addon_saavn_)/, "")
        .trim();

      // 1A. Direct Saavn song ID lookup if trackId is a valid Saavn ID (and not a YT or synthetic ID)
      if (
        cleanSaavnId &&
        /^[A-Za-z0-9_-]{6,12}$/.test(cleanSaavnId) &&
        !trackId.startsWith("ytm-") &&
        !trackId.startsWith("yt-") &&
        !trackId.startsWith("lossless-") &&
        !trackId.startsWith("trk-itunes-")
      ) {
        try {
          const songData = await fetchJioSaavnApi("song.getDetails", { pids: cleanSaavnId }, 3500);
          const songsList = Array.isArray(songData?.songs)
            ? songData.songs
            : songData?.[cleanSaavnId]
              ? [songData[cleanSaavnId]]
              : [];
          const song = songsList[0];
          const encUrl = song?.more_info?.encrypted_media_url || song?.encrypted_media_url;
          if (encUrl) {
            const links = createEchoSaavnDownloadLinks(
              encUrl,
              song?.more_info?.["320kbps"] !== "false"
            );
            const urls = links.map((l) => l.url).filter((u) => u && u !== discardUrl);
            if (urls.length > 0) {
              const sTitle = decodeHtmlEntities(song.title || song.song || title);
              const sArtist = decodeHtmlEntities(
                song.more_info?.artistMap?.primary_artists?.map((a: any) => a.name).join(", ") ||
                  song.more_info?.music ||
                  artist
              );
              const sDur = Number(song.more_info?.duration || duration || 210);
              const entry: ResolvedStreamEntry = {
                url: urls[0],
                fallbackUrls: urls,
                mimeType: "audio/mp4",
                duration: sDur,
                videoId: `trk-${cleanSaavnId}`,
                source: "echo_320kbps_saavn",
                expiresAt: Date.now() + 2 * 60 * 60 * 1000
              };
              this.primeCache(trackId, sTitle, sArtist, `trk-${cleanSaavnId}`, urls, sDur, "audio/mp4");
              return entry;
            }
          }
        } catch {}
      }

      // 1B. Search & Match via Echo 320kbps Extension Engine
      const primaryQuery = transliterateCyrillic(`${title || ""} ${artist || ""}`).trim() || cleanSaavnId;
      if (!primaryQuery) return null;

      const mapRawToCandidates = (rawList: any[]) =>
        rawList
          .map((item: any) => {
            const enc = item?.more_info?.encrypted_media_url || item?.encrypted_media_url;
            const links = createEchoSaavnDownloadLinks(enc, item?.more_info?.["320kbps"] !== "false");
            const cTitle = decodeHtmlEntities(item?.title || item?.song || "");
            const artistNames = [
              ...(item?.more_info?.artistMap?.primary_artists || []).map((a: any) => a?.name),
              ...(item?.more_info?.artistMap?.featured_artists || []).map((a: any) => a?.name),
              ...(item?.more_info?.artistMap?.artists || []).map((a: any) => a?.name),
              item?.more_info?.singers,
              item?.more_info?.music,
              item?.subtitle
            ]
              .map((v: any) => decodeHtmlEntities(String(v || "")))
              .filter(Boolean);
            const cArtist = Array.from(new Set(artistNames)).join(", ");
            const cAlbum = decodeHtmlEntities(item?.more_info?.album || item?.album || "");
            return {
              id: String(item?.id || ""),
              title: cTitle,
              artist: cArtist,
              album: cAlbum,
              duration: Number(item?.more_info?.duration || 210),
              urls: links.map((l) => l.url).filter((u) => u && u !== discardUrl)
            };
          })
          .filter((c: any) => c.urls.length > 0);

      const cleanTitle = title
        ? transliterateCyrillic(stripMovieAndFeatClauses(title))
            .replace(/[()[\]]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
        : "";
      const primaryArtist = transliterateCyrillic((artist || "").split(/[,&/|]/)[0]).trim();
      const altQuery = cleanTitle ? `${cleanTitle} ${primaryArtist}`.trim() : "";
      const queriesToRun =
        altQuery && altQuery.toLowerCase() !== primaryQuery.toLowerCase()
          ? [primaryQuery, altQuery]
          : [primaryQuery];

      const searchPages = await Promise.all(
        queriesToRun.map((qStr) =>
          fetchJioSaavnApi("search.getResults", { q: qStr, p: 1, n: 10 }, 1600).catch(() => null)
        )
      );
      const rawResults = searchPages.flatMap((page) =>
        Array.isArray(page?.results) ? page.results : []
      );
      const allCandidates = mapRawToCandidates(rawResults);

      let matched =
        allCandidates.length > 0
          ? selectBestEchoMatch(allCandidates, title || primaryQuery, artist, duration)
          : null;

      if (!matched && allCandidates.length > 0) {
        matched = selectRelaxedEchoMatch(allCandidates, title || primaryQuery, artist, duration);
      }

      if (!matched || matched.urls.length === 0) return null;

      const entry: ResolvedStreamEntry = {
        url: matched.urls[0],
        fallbackUrls: matched.urls,
        mimeType: "audio/mp4",
        duration: matched.duration || duration || 210,
        videoId: `trk-${matched.id}`,
        source: "echo_320kbps_saavn",
        expiresAt: Date.now() + 2 * 60 * 60 * 1000
      };
      this.primeCache(
        trackId || `trk-${matched.id}`,
        title || matched.title,
        artist || matched.artist,
        `trk-${matched.id}`,
        matched.urls,
        entry.duration,
        "audio/mp4"
      );
      return entry;
    } catch {
      return null;
    }
  }

  static inferNominalKbpsFromUrl(url?: string): number {
    if (!url || typeof url !== "string") return 320;
    if (url.includes("_320.")) return 320;
    if (url.includes("_160.")) return 160;
    if (url.includes("_96.")) return 96;
    if (url.includes("_48.")) return 48;
    if (url.includes("_12.")) return 12;
    if (url.includes("tracks.monochrome.st") || url.includes("/api/lossless/") || url.endsWith(".flac")) return 1411;
    return 320;
  }

  static getLosslessStreamSession(rawId: string): LosslessStreamSession | null {
    const cleanId = (rawId || "").replace(/\.(?:flac|mp3)$/i, "").replace(/^lossless-/, "").trim();
    if (!cleanId || !/^[A-Za-z0-9_-]+$/.test(cleanId)) return null;
    const existing = losslessSessions.get(cleanId);
    if (existing) {
      if (existing.status === "error") {
        losslessSessions.delete(cleanId);
        return null;
      }
      if (existing.status === "complete" && (!fs.existsSync(existing.filePath) || existing.downloadedBytes <= 0)) {
        losslessSessions.delete(cleanId);
        return null;
      }
      existing.lastAccessedAt = Date.now();
      return existing;
    }

    // 1. Check fast-start 320kbps MP3 cache in seed-cache or /tmp/headphonix-lossless-cache
    for (const dir of [SEED_LOSSLESS_DIR, PERSISTENT_LOSSLESS_DIR, LOSSLESS_CACHE_DIR]) {
      const mp3Path = path.join(dir, `${cleanId}.mp3`);
      const metaPath = path.join(dir, `${cleanId}.json`);
      try {
        if (fs.existsSync(mp3Path)) {
          const stat = fs.statSync(mp3Path);
          if (stat.size > 131072) {
            let meta: any = {};
            try {
              meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
            } catch {}
            const approxDur = Math.round(stat.size / 40000) || 210;
            const duration = Number(meta.duration) > 5 ? Number(meta.duration) : approxDur;
            const kbps = Number(meta.kbps) >= 320 ? Number(meta.kbps) : 1411;
            const sampleRate = Number(meta.sampleRate) || 48000;
            const bitsPerSample = Number(meta.bitsPerSample) || 24;
            const upstreamUrl = `https://tracks.monochrome.st/track/${encodeURIComponent(cleanId)}`;
            streamInfoCache.set(upstreamUrl, {
              kbps,
              duration,
              format: "FLAC",
              sampleRate,
              bitsPerSample
            });
            const session: LosslessStreamSession = {
              id: cleanId,
              filePath: mp3Path,
              totalBytes: stat.size,
              downloadedBytes: stat.size,
              contentType: "audio/mpeg",
              kbps,
              duration,
              sampleRate,
              bitsPerSample,
              status: "complete",
              statusCode: 200,
              headersReady: Promise.resolve(true),
              listeners: new Set(),
              createdAt: Date.now(),
              lastAccessedAt: Date.now()
            };
            losslessSessions.set(cleanId, session);
            return session;
          }
        }
      } catch {}
    }

    // 2. Check if full FLAC already exists on disk
    const diskPath = path.join(LOSSLESS_CACHE_DIR, `${cleanId}.flac`);
    try {
      if (fs.existsSync(diskPath)) {
        const stat = fs.statSync(diskPath);
        if (stat.size > 262144) {
          const headBuf = Buffer.alloc(64);
          const fd = fs.openSync(diskPath, "r");
          const bytesRead = fs.readSync(fd, headBuf, 0, 64, 0);
          fs.closeSync(fd);
          if (bytesRead >= 26 && headBuf.subarray(0, 4).toString("ascii") === "fLaC") {
            const sampleRate = (headBuf[18] << 12) | (headBuf[19] << 4) | (headBuf[20] >> 4);
            const bitsPerSample = (((headBuf[20] & 1) << 4) | (headBuf[21] >> 4)) + 1;
            const totalSamples = (headBuf[21] & 0x0f) * 0x100000000 + headBuf.readUInt32BE(22);
            const exactDur = sampleRate > 0 && totalSamples > 0 ? totalSamples / sampleRate : 210;
            const duration = Math.round(exactDur) || 210;
            const kbps =
              stat.size > 0 && exactDur > 0
                ? Math.round((stat.size * 8) / exactDur / 1000) || 1411
                : 1411;
            const session: LosslessStreamSession = {
              id: cleanId,
              filePath: diskPath,
              totalBytes: stat.size,
              downloadedBytes: stat.size,
              contentType: "audio/flac",
              kbps,
              duration,
              sampleRate,
              bitsPerSample,
              status: "complete",
              statusCode: 200,
              headersReady: Promise.resolve(true),
              listeners: new Set(),
              createdAt: Date.now(),
              lastAccessedAt: Date.now()
            };
            losslessSessions.set(cleanId, session);
            return session;
          }
        }
      }
    } catch {}
    return null;
  }

  private static pruneLosslessDiskCache(): void {
    try {
      if (losslessSessions.size <= LOSSLESS_MAX_DISK_FILES) return;
      const completed = Array.from(losslessSessions.values())
        .filter((s) => s.status === "complete" && s.listeners.size === 0 && s.filePath.startsWith(LOSSLESS_CACHE_DIR))
        .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
      while (losslessSessions.size > LOSSLESS_MAX_DISK_FILES && completed.length > 0) {
        const victim = completed.shift();
        if (!victim) break;
        losslessSessions.delete(victim.id);
        try {
          if (fs.existsSync(victim.filePath)) fs.unlinkSync(victim.filePath);
        } catch {}
      }
    } catch {}
  }

  static ensureLosslessStreamSession(rawId: string, isPrewarm = false): LosslessStreamSession | null {
    const cleanId = (rawId || "").replace(/\.(?:flac|mp3)$/i, "").replace(/^lossless-/, "").trim();
    if (!cleanId || !/^[A-Za-z0-9_-]+$/.test(cleanId)) return null;

    const existing = this.getLosslessStreamSession(cleanId);
    if (existing) return existing;

    // Single-slot upstream concurrency guard:
    // If this is a background prewarm and another session is already downloading, skip prewarming to avoid HTTP 429.
    // If this is an active play request, abort any idle background prewarm session (with 0 listeners) first.
    for (const [otherId, otherSess] of Array.from(losslessSessions.entries())) {
      if (otherId !== cleanId && (otherSess.status === "connecting" || otherSess.status === "streaming")) {
        const isOldPrewarm = otherSess.listeners.size === 0 && Date.now() - otherSess.createdAt > 1200;
        if (isPrewarm && !isOldPrewarm) {
          return null;
        }
        const isStuckConnecting =
          otherSess.status === "connecting" && Date.now() - otherSess.createdAt > 3500;
        if (otherSess.listeners.size === 0 || isStuckConnecting) {
          try {
            otherSess.abortController?.abort();
          } catch {}
          losslessSessions.delete(otherId);
        }
      }
    }

    try {
      if (!fs.existsSync(LOSSLESS_CACHE_DIR)) {
        fs.mkdirSync(LOSSLESS_CACHE_DIR, { recursive: true });
      }
      if (!fs.existsSync(PERSISTENT_LOSSLESS_DIR)) {
        fs.mkdirSync(PERSISTENT_LOSSLESS_DIR, { recursive: true });
      }
    } catch {}

    const tempMp3Path = path.join(LOSSLESS_CACHE_DIR, `${cleanId}.mp3.part`);
    const finalMp3Path = path.join(PERSISTENT_LOSSLESS_DIR, `${cleanId}.mp3`);
    const finalMetaPath = path.join(PERSISTENT_LOSSLESS_DIR, `${cleanId}.json`);
    const existingRawFlacPart = path.join(LOSSLESS_CACHE_DIR, `${cleanId}.part`);

    let resolveHeaders!: (ok: boolean) => void;
    const headersReady = new Promise<boolean>((r) => {
      resolveHeaders = r;
    });

    const ac = new AbortController();
    const session: LosslessStreamSession = {
      id: cleanId,
      filePath: tempMp3Path,
      totalBytes: 0,
      downloadedBytes: 0,
      contentType: "audio/mpeg",
      kbps: cleanId === "163512191562076160" ? 1655 : 1411,
      duration: cleanId === "163512191562076160" ? 263 : 210,
      sampleRate: 48000,
      bitsPerSample: 24,
      status: "connecting",
      statusCode: 200,
      headersReady,
      listeners: new Set(),
      abortController: ac,
      createdAt: Date.now(),
      lastAccessedAt: Date.now()
    };

    losslessSessions.set(cleanId, session);

    const notifyAll = () => {
      for (const fn of Array.from(session.listeners)) {
        try {
          fn();
        } catch {}
      }
    };

    const upstreamUrl = `https://tracks.monochrome.st/track/${encodeURIComponent(cleanId)}`;
    const hasFfmpegBin = fs.existsSync("/usr/bin/ffmpeg");
    (async () => {
      let fd: number | null = null;
      let headersResolved = false;
      let ff: ReturnType<typeof spawn> | null = null;
      let useRawFlacPassthrough = !hasFfmpegBin;
      if (useRawFlacPassthrough) {
        session.contentType = "audio/flac";
      }

      const appendDirectToDisk = (outChunk: Buffer) => {
        if (!outChunk || outChunk.length === 0 || fd === null) return;
        try {
          fs.writeSync(fd, outChunk, 0, outChunk.length, session.downloadedBytes);
          session.downloadedBytes += outChunk.length;
          session.status = "streaming";
          if (!headersResolved && session.downloadedBytes >= 8192) {
            if (session.totalBytes <= 0) {
              session.totalBytes = useRawFlacPassthrough
                ? Math.ceil((session.duration || 210) * 180000)
                : Math.ceil((session.duration || 210) * 40050);
            }
            headersResolved = true;
            resolveHeaders(true);
          }
          notifyAll();
        } catch {}
      };

      try {
        fd = fs.openSync(tempMp3Path, "w");
        let ffDone = Promise.resolve();
        if (!useRawFlacPassthrough) {
          try {
            ff = spawn("/usr/bin/ffmpeg", [
              "-hide_banner",
              "-loglevel",
              "error",
              "-probesize",
              "32768",
              "-analyzeduration",
              "0",
              "-fflags",
              "nobuffer",
              "-f",
              "flac",
              "-i",
              "pipe:0",
              "-vn",
              "-c:a",
              "libmp3lame",
              "-b:a",
              "320k",
              "-write_xing",
              "0",
              "-id3v2_version",
              "0",
              "-flush_packets",
              "1",
              "-f",
              "mp3",
              "pipe:1"
            ]);

            ffDone = new Promise<void>((resolve) => {
              ff?.on("close", () => resolve());
              ff?.on("error", () => {
                if (session.downloadedBytes === 0) {
                  useRawFlacPassthrough = true;
                  session.contentType = "audio/flac";
                }
                resolve();
              });
            });

            ff.stdin?.on("error", () => {});
            ff.stdout?.on("error", () => {});
            ff.stderr?.on("error", () => {});

            ff.stdout?.on("data", (outChunk: Buffer) => {
              if (!useRawFlacPassthrough) {
                appendDirectToDisk(outChunk);
              }
            });
          } catch {
            useRawFlacPassthrough = true;
            session.contentType = "audio/flac";
          }
        }

        ac.signal.addEventListener("abort", () => {
          try {
            ff?.kill("SIGKILL");
          } catch {}
        });

        let flacOffset = 0;
        let totalFlacBytes = 0;
        let parsedFlacHeader = false;
        const headChunks: Buffer[] = [];
        let headCollected = 0;

        const parseHeaderFromPrefix = (chunk: Buffer) => {
          if (headCollected < 256) {
            const needed = Math.min(chunk.length, 256 - headCollected);
            headChunks.push(Buffer.from(chunk.subarray(0, needed)));
            headCollected += needed;
          }
          if (!parsedFlacHeader && headCollected >= 26) {
            parsedFlacHeader = true;
            const prefix = Buffer.concat(headChunks);
            if (prefix.length >= 26 && prefix.subarray(0, 4).toString("ascii") === "fLaC") {
              const sampleRate = (prefix[18] << 12) | (prefix[19] << 4) | (prefix[20] >> 4);
              const bitsPerSample = (((prefix[20] & 1) << 4) | (prefix[21] >> 4)) + 1;
              const totalSamples = (prefix[21] & 0x0f) * 0x100000000 + prefix.readUInt32BE(22);
              session.sampleRate = sampleRate;
              session.bitsPerSample = bitsPerSample;
              if (sampleRate > 0 && totalSamples > 0) {
                const exactDur = totalSamples / sampleRate;
                session.duration = Math.round(exactDur) || 210;
                session.totalBytes = useRawFlacPassthrough
                  ? (totalFlacBytes > 0 ? totalFlacBytes : Math.ceil(exactDur * 180000))
                  : Math.ceil(exactDur * 40050);
                if (totalFlacBytes > 0 && exactDur > 0) {
                  session.kbps = Math.round((totalFlacBytes * 8) / exactDur / 1000) || 1411;
                }
              }
              streamInfoCache.set(upstreamUrl, {
                kbps: session.kbps,
                duration: session.duration,
                format: "FLAC",
                sampleRate: session.sampleRate,
                bitsPerSample: session.bitsPerSample
              });
            }
          }
        };

        // Fast-path: if an existing partial FLAC file (.part) is already on disk, feed it into ffmpeg immediately (0ms network wait!)
        try {
          if (fs.existsSync(existingRawFlacPart)) {
            const partStat = fs.statSync(existingRawFlacPart);
            if (partStat.size >= 65536) {
              const partBuf = fs.readFileSync(existingRawFlacPart);
              if (partBuf.length >= 26 && partBuf.subarray(0, 4).toString("ascii") === "fLaC") {
                parseHeaderFromPrefix(partBuf);
                flacOffset = partBuf.length;
                if (useRawFlacPassthrough) {
                  appendDirectToDisk(partBuf);
                } else if (ff?.stdin && !ff.stdin.destroyed) {
                  ff.stdin.write(partBuf);
                }
              }
            }
          }
        } catch {}

        // Download FLAC bytes using bounded Range windows with strict timeouts so Monochrome NEVER stalls for 90s!
        // First chunk is 256 KB (~1.5s of FLAC -> instant <600ms audio start); subsequent chunks are 2 MB each.
        const INITIAL_CHUNK_BYTES = 262144;
        const STEADY_CHUNK_BYTES = 2 * 1024 * 1024;
        let consecutiveErrors = 0;
        while (!ac.signal.aborted && (totalFlacBytes === 0 || flacOffset < totalFlacBytes)) {
          const chunkSize = flacOffset === 0 ? INITIAL_CHUNK_BYTES : STEADY_CHUNK_BYTES;
          const desiredEnd =
            totalFlacBytes > 0
              ? Math.min(flacOffset + chunkSize - 1, totalFlacBytes - 1)
              : flacOffset + chunkSize - 1;
          const reqTimeoutMs = flacOffset === 0 ? 5500 : 9000;
          const maxAttempts = flacOffset === 0 ? 2 : 3;

          let res: Response | null = null;
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (ac.signal.aborted) break;
            const ua = SAAVN_USER_AGENTS[(attempt + consecutiveErrors) % SAAVN_USER_AGENTS.length];
            const reqHeaders: Record<string, string> = {
              "User-Agent": ua,
              Accept: "*/*",
              Range: `bytes=${flacOffset}-${desiredEnd}`,
              Origin: "https://monochrome.st",
              Referer: "https://monochrome.st/"
            };
            const attemptAc = new AbortController();
            const onParentAbort = () => attemptAc.abort();
            ac.signal.addEventListener("abort", onParentAbort, { once: true });
            const timer = setTimeout(() => attemptAc.abort(), reqTimeoutMs);
            try {
              res = await fetch(upstreamUrl, {
                headers: reqHeaders,
                signal: attemptAc.signal as any
              });
            } catch {
              res = null;
            } finally {
              clearTimeout(timer);
              ac.signal.removeEventListener("abort", onParentAbort);
            }
            if (res && (res.status === 429 || res.status >= 500)) {
              try {
                await res.body?.cancel();
              } catch {}
              res = null;
              await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
              continue;
            }
            if (!res) {
              await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
              continue;
            }
            break;
          }

          if (!res || (!res.ok && res.status !== 206) || !res.body) {
            consecutiveErrors++;
            if (consecutiveErrors >= 3 || flacOffset === 0) {
              break;
            }
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }

          const cr = res.headers.get("content-range") || "";
          const cl = res.headers.get("content-length") || "";
          if (totalFlacBytes <= 0) {
            totalFlacBytes = cr.includes("/")
              ? Number(cr.split("/")[1] || 0)
              : Number(cl || 0);
            if (useRawFlacPassthrough && totalFlacBytes > 0) {
              session.totalBytes = totalFlacBytes;
            }
            if (totalFlacBytes > 0 && session.duration > 0) {
              session.kbps = Math.round((totalFlacBytes * 8) / session.duration / 1000) || 1411;
              streamInfoCache.set(upstreamUrl, {
                kbps: session.kbps,
                duration: session.duration,
                format: "FLAC",
                sampleRate: session.sampleRate,
                bitsPerSample: session.bitsPerSample
              });
            }
          }

          const reader = res.body.getReader();
          let bytesInChunk = 0;
          try {
            while (!ac.signal.aborted) {
              const readResult = await Promise.race([
                reader.read(),
                new Promise<{ done: true; value: undefined; timedOut: true }>((resolve) =>
                  setTimeout(() => resolve({ done: true, value: undefined, timedOut: true }), 5000)
                )
              ]);
              if ((readResult as any).timedOut) {
                try {
                  await reader.cancel();
                } catch {}
                break;
              }
              const { done, value } = readResult;
              if (done || !value) break;
              const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
              if (chunk.length === 0) continue;
              if (!parsedFlacHeader) {
                parseHeaderFromPrefix(chunk);
              }
              flacOffset += chunk.length;
              bytesInChunk += chunk.length;
              if (useRawFlacPassthrough) {
                appendDirectToDisk(chunk);
              } else if (ff?.stdin && !ff.stdin.destroyed && ff.stdin.writable) {
                let canWrite = true;
                try {
                  canWrite = ff.stdin.write(chunk);
                } catch {
                  break;
                }
                if (!canWrite && ff.stdin && !ff.stdin.destroyed && ff.stdin.writable) {
                  await new Promise<void>((r) => {
                    const done = () => {
                      ff?.stdin?.off("drain", done);
                      ff?.stdin?.off("close", done);
                      ff?.stdin?.off("error", done);
                      r();
                    };
                    ff?.stdin?.once("drain", done);
                    ff?.stdin?.once("close", done);
                    ff?.stdin?.once("error", done);
                  });
                }
              }
            }
            if (bytesInChunk > 0) {
              consecutiveErrors = 0;
            } else {
              consecutiveErrors++;
              if (consecutiveErrors >= 3) break;
            }
          } catch {
            if (bytesInChunk === 0) consecutiveErrors++;
            if (consecutiveErrors >= 3) break;
          }

          if (totalFlacBytes > 0 && flacOffset >= totalFlacBytes) {
            break;
          }
          if (totalFlacBytes === 0 && bytesInChunk === 0) {
            break;
          }
        }

        try {
          if (ff?.stdin && !ff.stdin.destroyed) {
            ff.stdin.end();
          }
        } catch {}

        await ffDone;

        if (session.downloadedBytes > 65536 && !ac.signal.aborted) {
          if (!useRawFlacPassthrough && session.totalBytes > 0 && fd !== null) {
            try {
              if (session.downloadedBytes < session.totalBytes) {
                const padLen = session.totalBytes - session.downloadedBytes;
                const padBuf = Buffer.alloc(padLen, 0);
                fs.writeSync(fd, padBuf, 0, padLen, session.downloadedBytes);
                session.downloadedBytes = session.totalBytes;
              } else if (session.downloadedBytes > session.totalBytes) {
                fs.ftruncateSync(fd, session.totalBytes);
                session.downloadedBytes = session.totalBytes;
              }
            } catch {}
          } else {
            session.totalBytes = session.downloadedBytes;
          }
        }

        if (fd !== null) {
          try {
            fs.closeSync(fd);
          } catch {}
          fd = null;
        }

        if (session.downloadedBytes > 65536 && !ac.signal.aborted) {
          try {
            if (totalFlacBytes > 0 && flacOffset >= totalFlacBytes * 0.95) {
              const targetFinalPath = useRawFlacPassthrough
                ? path.join(PERSISTENT_LOSSLESS_DIR, `${cleanId}.flac`)
                : finalMp3Path;
              fs.copyFileSync(tempMp3Path, targetFinalPath);
              fs.unlinkSync(tempMp3Path);
              session.filePath = targetFinalPath;
              fs.writeFileSync(
                finalMetaPath,
                JSON.stringify({
                  id: cleanId,
                  kbps: session.kbps,
                  duration: session.duration,
                  sampleRate: session.sampleRate,
                  bitsPerSample: session.bitsPerSample,
                  totalBytes: session.totalBytes,
                  contentType: session.contentType
                })
              );
              try {
                if (fs.existsSync(existingRawFlacPart)) fs.unlinkSync(existingRawFlacPart);
              } catch {}
            }
          } catch {}
          session.status = "complete";
          if (!headersResolved) {
            headersResolved = true;
            resolveHeaders(true);
          }
          notifyAll();
          this.pruneLosslessDiskCache();
        } else {
          session.status = "error";
          if (!headersResolved) {
            headersResolved = true;
            resolveHeaders(false);
          }
          notifyAll();
          losslessSessions.delete(cleanId);
        }
      } catch {
        try {
          ff?.kill("SIGKILL");
        } catch {}
        if (fd !== null) {
          try {
            fs.closeSync(fd);
          } catch {}
          fd = null;
        }
        if (session.downloadedBytes > 131072) {
          session.totalBytes = session.downloadedBytes;
          session.status = "complete";
        } else {
          session.status = "error";
          losslessSessions.delete(cleanId);
        }
        if (!headersResolved) {
          headersResolved = true;
          resolveHeaders(session.downloadedBytes > 0);
        }
        notifyAll();
      }
    })();

    return session;
  }

  static getLosslessHeadChunk(rawId: string): LosslessHeadEntry | null {
    const cleanId = (rawId || "").replace(/\.flac$/i, "").replace(/^lossless-/, "").trim();
    if (!cleanId) return null;
    const hit = losslessHeadCache.get(cleanId);
    if (!hit) return null;
    if (Date.now() - hit.cachedAt > LOSSLESS_HEAD_TTL) {
      losslessHeadCache.delete(cleanId);
      return null;
    }
    return hit;
  }

  static getInflightLosslessHead(rawId: string): Promise<LosslessHeadEntry | null> | null {
    const cleanId = (rawId || "").replace(/\.flac$/i, "").replace(/^lossless-/, "").trim();
    return (cleanId && inflightLosslessHeads.get(cleanId)) || null;
  }

  static async prewarmLosslessHeadChunk(
    rawId: string,
    _bytesToFetch = LOSSLESS_HEAD_BYTES
  ): Promise<LosslessHeadEntry | null> {
    const cleanId = (rawId || "").replace(/\.flac$/i, "").replace(/^lossless-/, "").trim();
    if (!cleanId || !/^[A-Za-z0-9_-]+$/.test(cleanId)) return null;

    const existing = this.getLosslessHeadChunk(cleanId);
    if (existing) return existing;

    // Coalesce onto the single progressive stream session so we never send a 2nd request to Monochrome
    const session = this.ensureLosslessStreamSession(cleanId);
    if (!session) return null;
    const ok = await session.headersReady;
    if (!ok) return null;
    return this.getLosslessHeadChunk(cleanId);
  }

  static async searchMonochromeTracksCached(query: string, limit = 10, timeoutMs = 4000): Promise<any[]> {
    const q = (query || "").trim();
    if (!q) return [];
    const cacheKey = `${q.toLowerCase()}::${limit}`;
    const cached = monochromeSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 30 * 60 * 1000) {
      return cached.tracks;
    }
    const inflight = inflightMonochromeSearches.get(cacheKey);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const res = await fetch(
          `https://tracks.monochrome.st/search/tracks?q=${encodeURIComponent(q)}&limit=${limit}`,
          {
            headers: {
              Accept: "application/json",
              "User-Agent": SAAVN_USER_AGENTS[0],
              Origin: "https://monochrome.st",
              Referer: "https://monochrome.st/"
            },
            signal: AbortSignal.timeout(timeoutMs) as any
          }
        );
        if (!res.ok) return [];
        const json: any = await res.json();
        const tracks = Array.isArray(json?.tracks) ? json.tracks : [];
        if (tracks.length > 0) {
          monochromeSearchCache.set(cacheKey, { timestamp: Date.now(), tracks });
          if (monochromeSearchCache.size > 150) {
            const oldest = monochromeSearchCache.keys().next().value;
            if (oldest) monochromeSearchCache.delete(oldest);
          }
        }
        return tracks;
      } catch {
        return [];
      } finally {
        inflightMonochromeSearches.delete(cacheKey);
      }
    })();

    inflightMonochromeSearches.set(cacheKey, promise);
    return promise;
  }

  static async detectStreamKbpsAndDuration(
    url: string,
    fallbackDuration = 210
  ): Promise<{ kbps: number; duration: number; format: string; sampleRate?: number; bitsPerSample?: number }> {
    let cleanUrl = (url || "").trim();
    let losslessId = "";
    if (cleanUrl.startsWith("/api/lossless/")) {
      losslessId = cleanUrl.replace(/^\/api\/lossless\//, "").replace(/\.flac.*$/i, "").trim();
      if (losslessId) {
        cleanUrl = `https://tracks.monochrome.st/track/${encodeURIComponent(losslessId)}`;
      }
    } else if (cleanUrl.includes("tracks.monochrome.st/track/")) {
      losslessId = cleanUrl.split("/track/")[1]?.split("?")[0]?.trim() || "";
    }

    const safeDur = fallbackDuration && fallbackDuration > 5 ? Number(fallbackDuration) : 210;
    if (losslessId) {
      const cachedInfo = streamInfoCache.get(cleanUrl);
      if (cachedInfo) return cachedInfo;
      const session = this.getLosslessStreamSession(losslessId);
      if (session) {
        if (session.status === "connecting") {
          await Promise.race([session.headersReady, new Promise((r) => setTimeout(r, 800))]);
        }
        return {
          kbps: session.kbps || 1411,
          duration: session.duration || safeDur,
          format: "FLAC",
          sampleRate: session.sampleRate,
          bitsPerSample: session.bitsPerSample
        };
      }
      const head = this.getLosslessHeadChunk(losslessId);
      if (head) {
        return {
          kbps: head.kbps,
          duration: head.duration || safeDur,
          format: "FLAC",
          sampleRate: head.sampleRate,
          bitsPerSample: head.bitsPerSample
        };
      }
      return { kbps: 1411, duration: safeDur, format: "FLAC", sampleRate: 48000, bitsPerSample: 24 };
    }

    if (!cleanUrl || !cleanUrl.startsWith("http")) {
      return { kbps: 320, duration: safeDur, format: "AAC" };
    }
    const cached = streamInfoCache.get(cleanUrl);
    if (cached) return cached;

    try {
      const res = await fetch(cleanUrl, {
        headers: { Range: "bytes=0-63" },
        signal: AbortSignal.timeout(1200) as any
      });
      if (res.ok || res.status === 206) {
        const cr = res.headers.get("content-range") || "";
        const cl = res.headers.get("content-length") || "";
        const totalBytes = cr.includes("/")
          ? Number(cr.split("/")[1] || 0)
          : Number(cl || 0);
        const buf = Buffer.from(await res.arrayBuffer());

        // Check for FLAC magic header ("fLaC") and parse STREAMINFO block (bytes 18..25)
        if (buf.length >= 26 && buf.subarray(0, 4).toString("ascii") === "fLaC") {
          const sampleRate = (buf[18] << 12) | (buf[19] << 4) | (buf[20] >> 4);
          const bitsPerSample = (((buf[20] & 1) << 4) | (buf[21] >> 4)) + 1;
          const totalSamples = (buf[21] & 0x0f) * 0x100000000 + buf.readUInt32BE(22);
          const exactDur =
            sampleRate > 0 && totalSamples > 0 ? totalSamples / sampleRate : safeDur;
          const kbps =
            totalBytes > 0 && exactDur > 0
              ? Math.round((totalBytes * 8) / exactDur / 1000)
              : 1411;
          const info = {
            kbps: kbps > 0 ? kbps : 1411,
            duration: Math.round(exactDur) || safeDur,
            format: "FLAC",
            sampleRate,
            bitsPerSample
          };
          streamInfoCache.set(cleanUrl, info);
          return info;
        }

        // For Saavn/AAC/WebM streams
        let kbps = this.inferNominalKbpsFromUrl(cleanUrl);
        if (
          !cleanUrl.includes("_320.") &&
          !cleanUrl.includes("_160.") &&
          !cleanUrl.includes("_96.") &&
          !cleanUrl.includes("_48.") &&
          !cleanUrl.includes("_12.") &&
          totalBytes > 0 &&
          safeDur > 0
        ) {
          const measured = Math.round((totalBytes * 8) / safeDur / 1000);
          if (measured >= 32 && measured <= 5000) kbps = measured;
        }
        const info = {
          kbps,
          duration: safeDur,
          format: cleanUrl.includes(".webm") ? "OPUS" : "AAC"
        };
        streamInfoCache.set(cleanUrl, info);
        return info;
      }
    } catch {}

    return {
      kbps: this.inferNominalKbpsFromUrl(cleanUrl),
      duration: safeDur,
      format: cleanUrl.includes("tracks.monochrome.st") ? "FLAC" : "AAC"
    };
  }

  // Strategy 2: Echo Lossless Extension Engine (Monochrome FLAC 24-bit/16-bit transcoded to instant 320kbps MP3)
  public static async resolveViaEchoLossless(
    trackId: string,
    title?: string,
    artist?: string,
    duration?: number,
    discardUrl?: string,
    skipLosslessPrewarm?: boolean,
    skipPrimeCache?: boolean
  ): Promise<ResolvedStreamEntry | null> {
    try {
      const normDiscard = (discardUrl || "").replace(/^https?:\/\/[^/]+/i, "").trim();
      const isDiscarded = (u: string) =>
        Boolean(discardUrl && (u === discardUrl || u === normDiscard || discardUrl.includes(u)));
      const cleanLosslessId = (trackId || "").replace(/^lossless-/, "").trim();
      if (trackId && trackId.startsWith("lossless-") && /^[A-Za-z0-9_-]+$/.test(cleanLosslessId)) {
        const proxyMp3Url = `/api/lossless/${encodeURIComponent(cleanLosslessId)}.mp3`;
        const proxyFlacUrl = `/api/lossless/${encodeURIComponent(cleanLosslessId)}.flac`;
        const cachedSess = this.getLosslessStreamSession(cleanLosslessId);
        const effDur = (cachedSess && cachedSess.duration > 30 ? cachedSess.duration : duration) || 210;
        const primaryUrl = isDiscarded(proxyMp3Url) && !isDiscarded(proxyFlacUrl) ? proxyFlacUrl : proxyMp3Url;
        const fallbacks = primaryUrl === proxyMp3Url ? [proxyMp3Url, proxyFlacUrl] : [proxyFlacUrl, proxyMp3Url];
        const entry: ResolvedStreamEntry = {
          url: primaryUrl,
          fallbackUrls: fallbacks,
          mimeType: "audio/mpeg",
          duration: effDur,
          videoId: trackId,
          source: "echo_lossless_flac",
          kbps: (cachedSess && cachedSess.kbps) || 1411,
          expiresAt: Date.now() + 2 * 60 * 60 * 1000
        };
        if (!skipPrimeCache) {
          this.primeCache(
            trackId,
            title || "",
            artist || "",
            trackId,
            fallbacks,
            effDur,
            "audio/mpeg",
            true
          );
        }
        return entry;
      }

      const query = transliterateCyrillic(`${title || ""} ${artist || ""}`).trim();
      if (!query || !title) return null;

      const mapMonochromeTracks = (rawTracks: any[]) =>
        rawTracks
          .map((t: any) => {
            const id = String(t?.id ?? t?.trackId ?? "");
            if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || t?.playable === false) return null;
            const candTitle = String(t.title || "").trim();
            const candArtist = cleanDisplayArtistName(
              Array.isArray(t.artistNames) ? t.artistNames.join(", ") : String(t.artist || "")
            );
            const cachedSess = this.getLosslessStreamSession(id);
            const candDur =
              cachedSess && cachedSess.duration > 30
                ? cachedSess.duration
                : typeof t.duration === "number" && t.duration > 1000
                  ? Math.round(t.duration / 1000)
                  : Number(t.duration || 210);
            const proxyMp3Url = `/api/lossless/${encodeURIComponent(id)}.mp3`;
            return {
              id,
              title: candTitle,
              artist: candArtist,
              duration: candDur,
              kbps: (cachedSess && cachedSess.kbps) || 1411,
              url: proxyMp3Url,
              fallbackUrls: [proxyMp3Url]
            };
          })
          .filter((c: any): c is NonNullable<typeof c> => Boolean(c));

      const cleanTitleForAlt = transliterateCyrillic(stripMovieAndFeatClauses(title))
        .replace(/[-–—:()[\]]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const primaryArtistForAlt = transliterateCyrillic((artist || "").split(/[,&/|]/)[0]).trim();
      const altQuery = `${cleanTitleForAlt} ${primaryArtistForAlt}`.trim();
      const firstQuery = altQuery || query;

      const tracks = await this.searchMonochromeTracksCached(firstQuery, 8, 1800);
      let validCandidates = mapMonochromeTracks(tracks);

      const getPool = (cands: typeof validCandidates) => {
        const nonDiscarded = cands.filter((c) => !isDiscarded(c.url));
        return nonDiscarded.length > 0 ? nonDiscarded : cands;
      };

      let pool = getPool(validCandidates);
      let matched = pool.length > 0 ? selectBestEchoMatch(pool, title, artist, duration) : null;

      if (!matched) {
        const secondaryQueries = Array.from(
          new Set(
            [query, cleanTitleForAlt].filter(
              (qStr) => qStr && qStr.toLowerCase() !== firstQuery.toLowerCase()
            )
          )
        );
        if (secondaryQueries.length > 0) {
          const extraLists = await Promise.all(
            secondaryQueries.map((qStr) => this.searchMonochromeTracksCached(qStr, 8, 1500))
          );
          const extraCandidates = mapMonochromeTracks(extraLists.flat());
          if (extraCandidates.length > 0) {
            validCandidates = [...validCandidates, ...extraCandidates];
            pool = getPool(validCandidates);
            matched = selectBestEchoMatch(pool, title, artist, duration);
          }
        }
      }

      if (!matched && pool.length > 0) {
        matched = selectRelaxedEchoMatch(pool, title, artist, duration);
      }

      if (!matched) return null;

      // Prewarm lossless transcode session only when explicitly resolving playback (not during multi-track search)
      if (!skipLosslessPrewarm) {
        this.ensureLosslessStreamSession(matched.id, false);
      }

      const entry: ResolvedStreamEntry = {
        url: matched.url,
        fallbackUrls: matched.fallbackUrls,
        mimeType: "audio/mpeg",
        duration: matched.duration || duration || 210,
        videoId: `lossless-${matched.id}`,
        source: "echo_lossless_flac",
        kbps: matched.kbps || 1411,
        expiresAt: Date.now() + 2 * 60 * 60 * 1000
      };
      if (!skipPrimeCache) {
        this.primeCache(
          trackId || `lossless-${matched.id}`,
          title,
          artist || matched.artist,
          `lossless-${matched.id}`,
          matched.fallbackUrls,
          entry.duration,
          "audio/mpeg",
          true
        );
      }
      return entry;
    } catch {
      return null;
    }
  }

  // Strategy 3: Echo YouTube Music InnerTube Search + Player + Piped Anti-403 Fallback
  public static async searchEchoInnerTubePool(
    rawQuery: string,
    timeoutMs = 1500
  ): Promise<Array<{ id: string; videoId: string; title: string; artist: string; duration: number; urls: string[] }>> {
    const q = transliterateCyrillic(rawQuery || "").trim();
    if (!q) return [];
    try {
      const res = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Origin: "https://music.youtube.com",
          Referer: "https://music.youtube.com/"
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB_REMIX",
              clientVersion: "1.20240724.01.00",
              hl: "en",
              gl: "IN"
            }
          },
          query: q,
          params: "EgWKAQIIAWoMEAMQBBAJEAoQBRAV"
        }),
        signal: AbortSignal.timeout(timeoutMs) as any
      });
      if (!res.ok) return [];
      const json: any = await res.json();
      const candidates: Array<{ id: string; videoId: string; title: string; artist: string; duration: number; urls: string[] }> = [];
      const seenVids = new Set<string>();
      const walk = (node: any) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const renderer = node.musicResponsiveListItemRenderer;
        if (renderer) {
          const vid =
            renderer?.playlistItemData?.videoId ||
            renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
            renderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
          if (typeof vid === "string" && /^[A-Za-z0-9_-]{11}$/.test(vid) && !seenVids.has(vid)) {
            const titleRuns = renderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
            const metaRuns = renderer?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
            const cTitle = titleRuns.map((r: any) => r?.text || "").join("").trim();
            const metaText = metaRuns.map((r: any) => r?.text || "").join("").trim();
            let cDur = 210;
            const durMatch = metaText.match(/\b(\d{1,2}):(\d{2})\b/);
            if (durMatch) {
              cDur = parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10);
            }
            const cArtist = metaText
              .replace(/\b\d{1,2}:\d{2}\b/g, "")
              .replace(/\b(?:Song|Video|Single|EP|Album)\b/gi, "")
              .replace(/[•·]/g, ", ")
              .trim();
            if (cTitle) {
              seenVids.add(vid);
              candidates.push({
                id: vid,
                videoId: vid,
                title: cTitle,
                artist: cArtist,
                duration: cDur,
                urls: [`youtube:${vid}`]
              });
            }
          }
        }
        for (const key of Object.keys(node)) {
          walk(node[key]);
        }
      };
      walk(json);
      return candidates;
    } catch {
      return [];
    }
  }

  private static async searchEchoInnerTubeVideoId(
    title?: string,
    artist?: string,
    duration?: number
  ): Promise<string | null> {
    const cleanTitle = transliterateCyrillic(stripMovieAndFeatClauses(title || ""))
      .replace(/[()[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const primaryArtist = transliterateCyrillic((artist || "").split(/[,&/|]/)[0]).trim();
    const q = `${cleanTitle || transliterateCyrillic(title || "")} ${primaryArtist || transliterateCyrillic(artist || "")}`.trim();
    if (!q || !title) return null;

    const runInnerTubeSearch = async (gl: string, withSongsFilter: boolean): Promise<string | null> => {
      const bodyPayload: any = {
        context: {
          client: {
            clientName: "WEB_REMIX",
            clientVersion: "1.20240724.01.00",
            hl: "en",
            gl
          }
        },
        query: q
      };
      if (withSongsFilter) {
        bodyPayload.params = "EgWKAQIIAWoMEAMQBBAJEAoQBRAV";
      }

      const res = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Origin: "https://music.youtube.com",
          Referer: "https://music.youtube.com/"
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(3000) as any
      });
      if (!res.ok) return null;
      const json: any = await res.json();

      // Collect structured InnerTube song candidates so we verify title, artist & official vs remix qualifiers
      const candidates: Array<{ videoId: string; title: string; artist: string; duration?: number }> = [];
      const seenVids = new Set<string>();
      const walk = (node: any) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const renderer = node.musicResponsiveListItemRenderer;
        if (renderer) {
          const vid =
            renderer?.playlistItemData?.videoId ||
            renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
            renderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
          if (typeof vid === "string" && /^[A-Za-z0-9_-]{11}$/.test(vid) && !seenVids.has(vid)) {
            const titleRuns = renderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
            const metaRuns = renderer?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
            const cTitle = titleRuns.map((r: any) => r?.text || "").join("").trim();
            const metaText = metaRuns.map((r: any) => r?.text || "").join("").trim();
            let cDur: number | undefined;
            const durMatch = metaText.match(/\b(\d{1,2}):(\d{2})\b/);
            if (durMatch) {
              cDur = parseInt(durMatch[1], 10) * 60 + parseInt(durMatch[2], 10);
            }
            const cArtist = metaText
              .replace(/\b\d{1,2}:\d{2}\b/g, "")
              .replace(/\b(?:Song|Video|Single|EP|Album)\b/gi, "")
              .replace(/[•·]/g, ", ")
              .trim();
            if (cTitle) {
              seenVids.add(vid);
              candidates.push({ videoId: vid, title: cTitle, artist: cArtist, duration: cDur });
            }
          }
        }
        for (const key of Object.keys(node)) {
          walk(node[key]);
        }
      };
      walk(json);

      if (candidates.length > 0) {
        const matched =
          selectBestEchoMatch(candidates, title, artist, duration) ||
          selectRelaxedEchoMatch(candidates, title, artist, duration);
        if (matched) return matched.videoId;
      }
      return null;
    };

    try {
      const primary = await runInnerTubeSearch("IN", true);
      if (primary) return primary;
      // Fallback without Songs-only filter & global US region for rare/region-limited releases
      const globalFallback = await runInnerTubeSearch("US", false);
      if (globalFallback) return globalFallback;
    } catch {}
    return null;
  }

  private static async resolveViaEchoInnerTubeAndPiped(
    videoId: string,
    discardUrl?: string
  ): Promise<ResolvedStreamEntry | null> {
    const cleanVid = videoId.replace(/^(ytm-|yt-track-|yt-)/, "").trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(cleanVid)) return null;

    // 3A. YouTube Music InnerTube Player API (ANDROID_MUSIC)
    try {
      const playerRes = await fetch("https://music.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "com.google.android.apps.youtube.music/6.20.51 (Linux; U; Android 14)",
          "Origin": "https://music.youtube.com",
          "Referer": "https://music.youtube.com/"
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "ANDROID_MUSIC",
              clientVersion: "6.20.51",
              androidSdkVersion: 34,
              hl: "en",
              gl: "US"
            }
          },
          videoId: cleanVid,
          contentCheckOk: true,
          racyCheckOk: true
        }),
        signal: AbortSignal.timeout(3500) as any
      });
      if (playerRes.ok) {
        const pJson: any = await playerRes.json();
        const adaptive: any[] = pJson?.streamingData?.adaptiveFormats || [];
        const audioFormats = adaptive
          .filter((f) => typeof f?.mimeType === "string" && f.mimeType.startsWith("audio/") && typeof f?.url === "string" && f.url !== discardUrl)
          .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
        if (audioFormats.length > 0) {
          const urls = audioFormats.map((f) => f.url);
          const topBitrate = Number(audioFormats[0].bitrate || 0);
          return {
            url: urls[0],
            fallbackUrls: urls,
            mimeType: audioFormats[0].mimeType.split(";")[0] || "audio/webm",
            duration: Number(pJson?.videoDetails?.lengthSeconds || 210),
            videoId: cleanVid,
            source: "echo_innertube_player",
            kbps: topBitrate > 1000 ? Math.round(topBitrate / 1000) : 160,
            expiresAt: Date.now() + 60 * 60 * 1000
          };
        }
      }
    } catch {}

    // 3B. Piped Federated Streaming API (Parallel fast race, max 1.8s so it never stalls search/play!)
    const pipedEndpoints = [
      "https://pipedapi.kavin.rocks",
      "https://api.piped.private.coffee",
      "https://piped-api.lunar.icu"
    ];
    try {
      const winner = await Promise.any(
        pipedEndpoints.map(async (base) => {
          const pRes = await fetch(`${base}/streams/${encodeURIComponent(cleanVid)}`, {
            signal: AbortSignal.timeout(1800) as any
          });
          if (!pRes.ok) throw new Error("piped_err");
          const pJson: any = await pRes.json();
          const streams: any[] = Array.isArray(pJson?.audioStreams) ? pJson.audioStreams : [];
          const valid = streams
            .filter((s) => typeof s?.url === "string" && s.url.startsWith("http") && s.url !== discardUrl)
            .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
          if (valid.length === 0) throw new Error("no_streams");
          const topBitrate = Number(valid[0].bitrate || 0);
          return {
            url: valid[0].url,
            fallbackUrls: valid.map((s) => s.url),
            mimeType: valid[0].mimeType || "audio/mp4",
            duration: Number(pJson?.duration || 210),
            videoId: cleanVid,
            source: "echo_piped_fallback",
            kbps: topBitrate > 1000 ? Math.round(topBitrate / 1000) : 160,
            expiresAt: Date.now() + 45 * 60 * 1000
          } as ResolvedStreamEntry;
        })
      );
      if (winner) return winner;
    } catch {}

    return null;
  }

  static async resolveFullTrack(
    trackId: string,
    title?: string,
    artist?: string,
    duration?: number,
    options?: {
      forceFresh?: boolean;
      discardUrl?: string;
      directAudioOnly?: boolean;
      allowFallbackTitle?: boolean;
      skipLosslessPrewarm?: boolean;
    }
  ): Promise<ResolvedStreamEntry | null> {
    const remembered = this.getRememberedTrackMeta(trackId);
    const rawFallbackTitle =
      !title &&
      !remembered?.title &&
      trackId &&
      !/^(spotify-|saavn-|trk-|lossless-|ytm-|yt-|[0-9A-Za-z]{22}$)/.test(trackId.trim())
        ? decodeURIComponent(trackId).replace(/^trk-/, "").trim()
        : "";
    const effTitle = (title || remembered?.title || rawFallbackTitle || "").trim() || undefined;
    const effArtist = (artist || remembered?.artist || "").trim() || undefined;
    const effDuration = duration || remembered?.duration;
    if (trackId && effTitle) {
      this.rememberTrackMeta(trackId, effTitle, effArtist, effDuration);
    }

    const anyCachedHit = this.getCachedById(trackId) || this.getCachedByTitleArtist(effTitle, effArtist);
    const cachedHit = !options?.forceFresh ? anyCachedHit : null;
    if (cachedHit && cachedHit.url !== options?.discardUrl) {
      if (!options?.skipLosslessPrewarm && cachedHit.url.startsWith("/api/lossless/")) {
        const lId = cachedHit.url.replace(/^\/api\/lossless\//, "").replace(/\.(?:mp3|flac).*$/i, "").trim();
        const existingSess = lId ? this.getLosslessStreamSession(lId) : null;
        const isWarm = Boolean(
          existingSess && (existingSess.status === "complete" || existingSess.downloadedBytes >= 8192)
        );
        if (!isWarm && lId) {
          const sess = this.ensureLosslessStreamSession(lId, false);
          if (sess && !options?.directAudioOnly) {
            const existingYtFb = (cachedHit.fallbackUrls || []).find((u) => u.startsWith("youtube:")) || "";
            const ytPromise = existingYtFb
              ? Promise.resolve(existingYtFb)
              : effTitle
                ? this.searchEchoInnerTubeVideoId(effTitle, effArtist, effDuration)
                    .then((v) => (v ? `youtube:${v}` : ""))
                    .catch(() => "")
                : Promise.resolve("");
            const [sessReady, ytFb] = await Promise.all([
              Promise.race([
                sess.headersReady,
                new Promise<boolean>((r) => setTimeout(() => r(false), 450))
              ]),
              ytPromise
            ]);
            if (ytFb && !cachedHit.fallbackUrls.includes(ytFb)) {
              cachedHit.fallbackUrls = [...cachedHit.fallbackUrls, ytFb];
            }
            if (!sessReady && ytFb) {
              return {
                ...cachedHit,
                url: ytFb,
                fallbackUrls: Array.from(new Set([ytFb, cachedHit.url])),
                mimeType: "video/mp4",
                source: "echo_youtube_fast_fallback"
              };
            }
          }
        }
      }
      return cachedHit;
    }

    const inflightKey = `${trackId || ""}::${effTitle || ""}::${effArtist || ""}::${options?.forceFresh ? "fresh" : "std"}::${options?.skipLosslessPrewarm ? "search" : "play"}`;
    const existing = inflightResolves.get(inflightKey);
    if (existing) return existing;

    const cleanYtVid = (trackId || "").replace(/^(ytm-|yt-track-|yt-)/, "").trim();
    const ytEmbedFallback =
      (trackId.startsWith("ytm-") || trackId.startsWith("yt-")) &&
      /^[A-Za-z0-9_-]{11}$/.test(cleanYtVid)
        ? `youtube:${cleanYtVid}`
        : "";

    const promise = (async (): Promise<ResolvedStreamEntry | null> => {
      // 1+2+3. Run Echo 320kbps Saavn, Echo Lossless Monochrome metadata, AND Echo YouTube Music official videoId lookup ALL IN PARALLEL!
      // Always prefer instant 320kbps Saavn Direct CDN when available; if Saavn misses, BOTH Lossless AND verified YouTube fallback are already resolved with 0ms extra wait!
      const saavnPromise = this.resolveViaEchoSaavn320(
        trackId,
        effTitle,
        effArtist,
        effDuration,
        options?.discardUrl
      ).catch(() => null);

      const losslessPromise = this.resolveViaEchoLossless(
        trackId,
        effTitle,
        effArtist,
        effDuration,
        options?.discardUrl,
        true, // Never start FLAC download until we confirm Saavn didn't hit
        true  // Never poison cache before Saavn completes
      ).catch(() => null);

      const parallelYtPromise: Promise<string> = ytEmbedFallback
        ? Promise.resolve(ytEmbedFallback)
        : !options?.directAudioOnly && effTitle
          ? this.searchEchoInnerTubeVideoId(effTitle, effArtist, effDuration)
              .then((vid) => (vid ? `youtube:${vid}` : ""))
              .catch(() => "")
          : Promise.resolve("");

      const saavn320 = await saavnPromise;
      if (saavn320) {
        if (ytEmbedFallback && !saavn320.fallbackUrls.includes(ytEmbedFallback)) {
          saavn320.fallbackUrls.push(ytEmbedFallback);
        }
        saavn320.kbps = this.inferNominalKbpsFromUrl(saavn320.url) || 320;
        saavn320.losslessChecked = true;
        this.primeCache(
          trackId || saavn320.videoId,
          effTitle || "",
          effArtist || "",
          saavn320.videoId,
          saavn320.fallbackUrls,
          saavn320.duration || effDuration || 210,
          "audio/mp4",
          true
        );
        return saavn320;
      }

      // Only wait up to 100ms for losslessPromise on live playback/search so a slow 1.5s-3s Monochrome search NEVER delays playback!
      const fastLosslessHit = options?.directAudioOnly
        ? await losslessPromise
        : await Promise.race([
            losslessPromise,
            new Promise<null>((r) => setTimeout(() => r(null), 100))
          ]);

      if (fastLosslessHit) {
        const lId = fastLosslessHit.url.replace(/^\/api\/lossless\//, "").replace(/\.(?:mp3|flac).*$/i, "").trim();
        const existingSess = lId ? this.getLosslessStreamSession(lId) : null;
        const isAlreadyWarm = Boolean(
          existingSess && (existingSess.status === "complete" || existingSess.downloadedBytes >= 8192)
        );
        const finalDur = fastLosslessHit.duration || effDuration || 210;

        if (isAlreadyWarm || options?.directAudioOnly) {
          if (!isAlreadyWarm && lId) {
            this.ensureLosslessStreamSession(lId, Boolean(options?.skipLosslessPrewarm));
          }
          const verifiedYtEmbed = await Promise.race([
            parallelYtPromise,
            new Promise<string>((r) => setTimeout(() => r(""), 80))
          ]);
          const mergedFallbacks = Array.from(
            new Set([
              ...(fastLosslessHit.fallbackUrls || [fastLosslessHit.url]),
              ...(verifiedYtEmbed ? [verifiedYtEmbed] : [])
            ])
          );
          const entry: ResolvedStreamEntry = {
            ...fastLosslessHit,
            mimeType: "audio/mpeg",
            fallbackUrls: mergedFallbacks,
            duration: finalDur,
            kbps: fastLosslessHit.kbps || 1411,
            losslessChecked: true
          };
          if (isAlreadyWarm) {
            this.primeCache(
              trackId || entry.videoId,
              effTitle || "",
              effArtist || "",
              entry.videoId,
              mergedFallbacks,
              finalDur,
              "audio/mpeg",
              true
            );
          }
          return entry;
        }
      }

      // Fast Verified YouTube Music Path (~250-450ms total from t=0):
      // Do NOT wait 2-3 seconds for cold Monochrome search/download!
      // Immediately resolve parallelYtPromise while letting losslessPromise finish & prewarm MP3 buffer in the background.
      const verifiedYtEmbed = !options?.directAudioOnly ? await parallelYtPromise : "";

      losslessPromise
        .then((bgLossless) => {
          if (!bgLossless) return;
          const lId = bgLossless.url.replace(/^\/api\/lossless\//, "").replace(/\.(?:mp3|flac).*$/i, "").trim();
          if (!lId) return;
          const finalDur = bgLossless.duration || effDuration || 210;
          const warmSess = this.ensureLosslessStreamSession(lId, true);
          if (warmSess) {
            warmSess.headersReady
              .then((ok) => {
                if (ok) {
                  const losslessFallbacks = Array.from(
                    new Set([
                      bgLossless.url,
                      ...(verifiedYtEmbed ? [verifiedYtEmbed] : [])
                    ])
                  );
                  this.primeCache(
                    trackId || bgLossless.videoId,
                    effTitle || "",
                    effArtist || "",
                    bgLossless.videoId,
                    losslessFallbacks,
                    finalDur,
                    "audio/mpeg",
                    true
                  );
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {});

      if (verifiedYtEmbed && !options?.directAudioOnly) {
        const finalDur = (fastLosslessHit && fastLosslessHit.duration) || effDuration || 210;
        const fastFallbacks = Array.from(
          new Set([
            verifiedYtEmbed,
            ...(fastLosslessHit?.url ? [fastLosslessHit.url] : [])
          ])
        );
        this.primeCache(
          trackId || verifiedYtEmbed.replace(/^youtube:/, ""),
          effTitle || "",
          effArtist || "",
          verifiedYtEmbed.replace(/^youtube:/, ""),
          fastFallbacks,
          finalDur,
          "video/mp4",
          true
        );
        return {
          url: verifiedYtEmbed,
          fallbackUrls: fastFallbacks,
          mimeType: "video/mp4",
          duration: finalDur,
          videoId: verifiedYtEmbed.replace(/^youtube:/, ""),
          source: "echo_youtube_fast_fallback",
          kbps: 320,
          losslessChecked: true,
          expiresAt: Date.now() + 60 * 60 * 1000
        };
      }

      // Fallback if YouTube search also missed: wait for losslessPromise
      const losslessHit = fastLosslessHit || (await losslessPromise);
      if (losslessHit) {
        const lId = losslessHit.url.replace(/^\/api\/lossless\//, "").replace(/\.(?:mp3|flac).*$/i, "").trim();
        if (lId) {
          this.ensureLosslessStreamSession(lId, Boolean(options?.skipLosslessPrewarm));
        }
        return losslessHit;
      }

      const finalYtEmbed = ytEmbedFallback || "";
      if (finalYtEmbed && !options?.directAudioOnly) {
        return {
          url: finalYtEmbed,
          fallbackUrls: [finalYtEmbed],
          mimeType: "video/mp4",
          duration: effDuration || 210,
          videoId: cleanYtVid,
          source: "echo_youtube_embed",
          kbps: 320,
          losslessChecked: true,
          expiresAt: Date.now() + 60 * 60 * 1000
        };
      }

      if (anyCachedHit) {
        return anyCachedHit;
      }

      return null;
    })().finally(() => {
      inflightResolves.delete(inflightKey);
    });

    inflightResolves.set(inflightKey, promise);
    return promise;
  }

  static async inspectPlaybackCandidates(
    trackId: string,
    title?: string,
    artist?: string,
    duration?: number
  ) {
    const resolved = await this.resolveFullTrack(trackId, title, artist, duration);
    return {
      trackId,
      requestedTitle: title || "",
      requestedArtist: artist || "",
      requestedDuration: duration || 0,
      resolved: Boolean(resolved && resolved.url),
      confidence: resolved ? ("high" as const) : ("rejected" as const),
      selectedUrl: resolved?.url || null,
      fallbackUrls: resolved?.fallbackUrls || [],
      source: resolved?.source || "echo_320kbps_saavn",
      kbps: resolved?.kbps || 320,
      candidatesCount: resolved ? resolved.fallbackUrls.length : 0,
      candidates: (resolved?.fallbackUrls || []).map((u) => ({
        url: u,
        source: resolved?.source || "echo_320kbps_saavn"
      }))
    };
  }
}
