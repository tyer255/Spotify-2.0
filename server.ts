var __defProp=Object.defineProperty;var __name=(target,value)=>__defProp(target,"name",{value,configurable:true});import https from "https";import http from "http";https.globalAgent.maxSockets = 150;http.globalAgent.maxSockets = 150;import express from"express";import path from"path";import fs from"fs";import{Readable}from"stream";import cors from"cors";import rateLimit from"express-rate-limit";import{adminAuth}from"./server/firebaseAdmin.ts";import{MusicService}from"./server/services/musicService.ts";import{smartRankingService}from"./server/services/SmartRankingService.ts";import{providerManager}from"./server/providers/ProviderManager.ts";import{RadioRecommendationService}from"./server/services/RadioRecommendationService.ts";import{extractSpotifyThumbnail}from"./server/services/spotifyThumbnailExtractor.ts";import{SpotifyCanvasService}from"./server/services/spotifyCanvasService.ts";import{ShareService}from"./server/services/shareService.ts";import{AudioStreamResolver}from"./server/services/AudioStreamResolver.ts";const app=express();app.set("trust proxy", 2);

process.on("uncaughtException", (err: any) => {
  const code = err?.code || "";
  const msg = String(err?.message || "");
  if (code === "EPIPE" || code === "ECONNRESET" || code === "ERR_STREAM_PREMATURE_CLOSE" || msg.includes("EPIPE") || msg.includes("ECONNRESET")) {
    return;
  }
  console.error("[Server] Uncaught error:", err);
});


// Global Service Worker Interceptor (Purges stale Workbox precaches so updated bundles and stream logic take effect immediately)
const CLEAN_SW_SCRIPT =
  "// sw-v7.6.0\nself.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).then(() => self.clients.claim())); });\n";

app.use((req, res, next) => {
  const p = req.path;
  if (p === "/dev-sw.js" || p.startsWith("/dev-sw.js") || p === "/sw.js" || p.startsWith("/sw.js")) {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Service-Worker-Allowed", "/");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    return res.send(CLEAN_SW_SCRIPT);
  }
  next();
});const PORT=Number(process.env.PORT)||3e3;const isCloudRun=Boolean(process.env.K_SERVICE||process.env.K_REVISION||process.env.CLOUD_RUN_JOB);app.use(cors({origin:true,methods:["GET","POST","PUT","DELETE","OPTIONS"],allowedHeaders:["Content-Type","Authorization","x-session-id","x-user-id","X-HPX-Nonce","X-HPX-Sig"],credentials:false}));app.use((req,res,next)=>{if(req.path==="/"||req.path.endsWith(".html")||req.path.startsWith("/src/bundle/")){res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, proxy-revalidate");res.setHeader("Pragma","no-cache");res.setHeader("Expires","0")}else if(req.path.startsWith("/node_modules/.vite/")){res.setHeader("Cache-Control","public, max-age=3600")}next()});const apiLimiter=rateLimit({windowMs:1*60*1e3,max:5000,standardHeaders:true,legacyHeaders:false,handler:__name((req,res)=>{sendError(res,"RATE_LIMIT_EXCEEDED","Too many requests, please try again later.",429)},"handler")});app.use("/api/",apiLimiter);app.use("/_hpx/",apiLimiter);

import {
  getSpotifyAccessToken,
  searchPodcastsAndEpisodes,
  getPodcastShowWithAllEpisodes,
  getPodcastEpisodesPaginated,
  resolveFullSpotifyEpisodeStreams,
  generateMasterM3u8,
  generateAudioM3u8,
  generateProfileM3u8,
  getPodcastDiscoveryFeed,
} from "./server/services/spotifyPodcastService.ts";
import { importExternalPlaylistByUrl } from "./server/services/playlistImportService.ts";
import {
  extractAmbientColorFromUrl,
  NEUTRAL_DARK_PALETTE,
} from "./server/services/ambientColorService.ts";
import {
  getSpotifyAudiobooksDiscoveryFeed,
  searchSpotifyAudiobooks,
  getSpotifyAudiobookById,
  getSpotifyAudiobookChapters,
  resolveSpotifyAudiobookStream,
  resolveDubbedPodcastEpisode,
  getAudiobookStreamUpstreamUrl,
  sanitizeAudiobookId,
  sanitizeDubLang,
} from "./server/services/spotifyAudiobookService.ts";

const ambientColorLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: "RATE_LIMIT_EXCEEDED",
      ...NEUTRAL_DARK_PALETTE,
    });
  },
});

// ============================================================================
// HeadPhonix DRM & Anti-Inspection Encrypted API Tunnel (/_hpx/edge/v3/:id)
// ============================================================================
const HPX_SHARED_SECRET = "HPX3_DRM_9f4a8c21e0b37d14_3b7e19c4a820f5d1_SHIELD_2026";

function hpxDeriveKeyBytes(secret: string, nonce: string): Uint8Array {
  const combined = `${secret}::${nonce}`;
  const out = new Uint8Array(64);
  let h1 = 0x811c9dc5;
  let h2 = 0xc9dc5118;
  for (let i = 0; i < combined.length; i++) {
    const c = combined.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i * 31;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  for (let i = 0; i < 64; i++) {
    h1 ^= (h1 << 13) >>> 0;
    h1 ^= h1 >>> 17;
    h1 ^= (h1 << 5) >>> 0;
    h2 = Math.imul(h2 ^ i, 0x27d4eb2d) >>> 0;
    out[i] = ((h1 ^ h2) >>> ((i % 4) * 8)) & 0xff;
  }
  return out;
}

function hpxComputeSignature(nonce: string, payload: string): string {
  const input = `${HPX_SHARED_SECRET}:${nonce}:${payload.length}:${payload.slice(0, 48)}:${payload.slice(-48)}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function hpxEncryptServerString(plainText: string): { nonce: string; payload: string; sig: string } {
  const nonce = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  const key = hpxDeriveKeyBytes(HPX_SHARED_SECRET, nonce);
  const data = Buffer.from(plainText, "utf-8");
  const cipher = Buffer.allocUnsafe(data.length);
  let rolling = key[0];
  for (let i = 0; i < data.length; i++) {
    const k = key[i & 63];
    const b = data[i] ^ k ^ ((i * 17 + rolling) & 0xff);
    cipher[i] = b;
    rolling = (rolling + b + k) & 0xff;
  }
  const payload = cipher.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const sig = hpxComputeSignature(nonce, payload);
  return { nonce, payload, sig };
}

function hpxDecryptServerString(nonce: string, payloadB64Url: string): string {
  const key = hpxDeriveKeyBytes(HPX_SHARED_SECRET, nonce);
  const b64 = payloadB64Url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const cipher = Buffer.from(b64 + pad, "base64");
  const plain = Buffer.allocUnsafe(cipher.length);
  let rolling = key[0];
  for (let i = 0; i < cipher.length; i++) {
    const k = key[i & 63];
    const b = cipher[i];
    plain[i] = b ^ k ^ ((i * 17 + rolling) & 0xff);
    rolling = (rolling + b + k) & 0xff;
  }
  return plain.toString("utf-8");
}

const jsonParserForTunnel = express.json({ limit: "50mb" });

app.use((req, res, next) => {
  if (req.url.startsWith("/_hpx/edge/v3/")) {
    return jsonParserForTunnel(req, res, () => {
      try {
        const src = (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0)
          ? req.body
          : (req.query || {});
        const _n = String(src._n || req.headers["x-hpx-nonce"] || "");
        const _p = String(src._p || "");
        if (!_n || !_p) {
          return res.status(403).json({ status: 403, code: "HPX_INVALID_FRAME" });
        }
        const decryptedEnvelope = JSON.parse(hpxDecryptServerString(_n, _p));
        const targetUrl = String(decryptedEnvelope?.u || "");
        if (!targetUrl.startsWith("/api/")) {
          return res.status(403).json({ status: 403, code: "HPX_FORBIDDEN_TARGET" });
        }

        // Rewrite Express request in-place to route internally with 0ms latency
        req.method = String(decryptedEnvelope?.m || "GET").toUpperCase();
        req.url = targetUrl;
        req.originalUrl = targetUrl;
        delete (req as any)._parsedUrl;
        delete (req as any)._parsedOriginalUrl;

        const qIdx = targetUrl.indexOf("?");
        const parsedQuery: Record<string, string> = {};
        if (qIdx !== -1) {
          const usp = new URLSearchParams(targetUrl.slice(qIdx + 1));
          usp.forEach((val, key) => {
            parsedQuery[key] = val;
          });
        }
        try {
          req.query = parsedQuery;
        } catch {
          Object.defineProperty(req, "query", {
            value: parsedQuery,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        }

        if (decryptedEnvelope?.b && typeof decryptedEnvelope.b === "string") {
          try {
            req.body = JSON.parse(decryptedEnvelope.b);
          } catch {
            req.body = {};
          }
        } else {
          req.body = {};
        }

        if (decryptedEnvelope?.h && typeof decryptedEnvelope.h === "object") {
          for (const [hk, hv] of Object.entries(decryptedEnvelope.h)) {
            if (typeof hv === "string") {
              req.headers[hk.toLowerCase()] = hv;
            }
          }
        }

        (req as any).__hpxTunneled = true;

        // Wrap res.json to scrub internal provider labels and encrypt outgoing JSON payload
        const origJson = res.json.bind(res);
        res.json = function (bodyData: any) {
          try {
            if (bodyData && bodyData._drm === "HPX3_DRM_FRAME") {
              return origJson(bodyData);
            }
            const statusCode = res.statusCode || 200;
            const rawJson = JSON.stringify(bodyData).replace(
              /"(provider|source)"\s*:\s*"(?:echo_320kbps_saavn|saavn_320_aac|jiosaavn|saavn|monochrome)"/gi,
              '"$1":"hpx_drm_core"'
            );
            const enc = hpxEncryptServerString(rawJson);
            res.status(200);
            res.setHeader("X-Content-Type-Options", "nosniff");
            return origJson({
              _drm: "HPX3_DRM_FRAME",
              _v: 3,
              _st: statusCode,
              _n: enc.nonce,
              _p: enc.payload,
              _s: enc.sig,
            });
          } catch {
            return origJson(bodyData);
          }
        };

        return next();
      } catch {
        return res.status(403).json({ status: 403, code: "HPX_DECRYPT_ERROR" });
      }
    });
  }

  next();
});

app.get("/api/ambient-color", ambientColorLimiter, async (req, res) => {
  const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  if (!rawUrl) {
    return res.status(400).json({
      success: false,
      error: "MISSING_URL",
      ...NEUTRAL_DARK_PALETTE,
    });
  }
  try {
    const palette = await extractAmbientColorFromUrl(rawUrl);
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).json({
      success: true,
      c1: palette.c1,
      c2: palette.c2,
      c3: palette.c3,
      isFallback: Boolean(palette.isFallback),
      isMonochrome: Boolean(palette.isMonochrome),
    });
  } catch (err: any) {
    const msg = String(err?.message || "EXTRACTION_FAILED");
    const status =
      msg.includes("SSRF_BLOCKED_IP") ||
      msg.includes("HOST_NOT_ALLOWED") ||
      msg.includes("HTTPS_REQUIRED") ||
      msg.includes("FORBIDDEN_PORT") ||
      msg.includes("CREDENTIALS_FORBIDDEN") ||
      msg.includes("UNSUPPORTED_CONTENT_TYPE")
        ? 403
        : msg.includes("UPSTREAM_HTTP_404")
          ? 404
          : 422;
    return res.status(status).json({
      success: false,
      error: msg,
      ...NEUTRAL_DARK_PALETTE,
    });
  }
});

// Unauth Widevine License & Certificate Proxies (Must be before express.json() to preserve raw binary body)
app.get("/api/spotify/widevine-cert", async (req, res) => {
  try {
    const token = await getSpotifyAccessToken();
    const upstream = await fetch(
      "https://spclient.wg.spotify.com/widevine-license/v1/application-certificate",
      {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      }
    );
    if (!upstream.ok) {
      return res.status(upstream.status).send("Failed to fetch Widevine certificate");
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(buf);
  } catch (err) {
    console.error("[Widevine] Certificate proxy error:", err);
    return res.status(500).send("Widevine certificate proxy error");
  }
});

app.post(
  "/api/spotify/widevine-license",
  express.raw({ type: "*/*", limit: "10mb" }),
  async (req, res) => {
    try {
      let token = await getSpotifyAccessToken();
      const licenseUrl =
        "https://spclient.wg.spotify.com/widevine-license/v1/unauth/audio/license";
      let upstream = await fetch(licenseUrl, {
        method: "POST",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/octet-stream",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          "App-Platform": "WebPlayer",
        },
        body: req.body,
      });
      if (upstream.status === 401 || upstream.status === 429) {
        token = await getSpotifyAccessToken(true);
        upstream = await fetch(licenseUrl, {
          method: "POST",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "Content-Type": "application/octet-stream",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "App-Platform": "WebPlayer",
          },
          body: req.body,
        });
      }
      if (!upstream.ok) {
        return res.status(upstream.status).send("Widevine license request failed");
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Access-Control-Allow-Origin", "*");
      return res.send(buf);
    } catch (err) {
      console.error("[Widevine] License proxy error:", err);
      return res.status(500).send("Widevine license proxy error");
    }
  }
);

app.use(express.json({limit:"50mb"}));app.use(express.urlencoded({extended:true,limit:"50mb"}));

// Immediate Service Worker Handlers (Must be top priority to avoid MIME type errors)
app.get(["/dev-sw.js", "/dev-sw.js*", "/sw.js", "/sw.js*"], (req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Service-Worker-Allowed", "/");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  const distSwPath = path.join(process.cwd(), "dist", "sw.js");
  if (fs.existsSync(distSwPath)) {
    return res.sendFile(distSwPath);
  }
  const publicSwPath = path.join(process.cwd(), "public", "sw.js");
  if (fs.existsSync(publicSwPath)) {
    return res.sendFile(publicSwPath);
  }
  return res.send("// Service Worker\nself.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', () => self.clients.claim());\n");
});

app.get(["/workbox-*.js", "/assets/workbox-*.js"], (req, res) => {
  const fileName = path.basename(req.path);
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

  const distPath = path.join(process.cwd(), "dist", fileName);
  if (fs.existsSync(distPath)) {
    return res.sendFile(distPath);
  }
  const distAssetsPath = path.join(process.cwd(), "dist", "assets", fileName);
  if (fs.existsSync(distAssetsPath)) {
    return res.sendFile(distAssetsPath);
  }
  return res.status(404).set("Content-Type", "text/plain").send("Workbox file not found");
});
const requireAuth=__name(async(req,res,next)=>{const authHeader=req.headers.authorization;if(!authHeader||!authHeader.startsWith("Bearer ")){return sendError(res,"UNAUTHORIZED","Missing or invalid Authorization header",401)}const idToken=authHeader.split("Bearer ")[1];try{const decodedToken=await adminAuth.verifyIdToken(idToken);req.user=decodedToken;next()}catch(error){console.error("Auth verification failed:",error);return sendError(res,"UNAUTHORIZED","Invalid or expired token",401)}},"requireAuth");const optionalAuth=__name(async(req,res,next)=>{const authHeader=req.headers.authorization;if(authHeader&&authHeader.startsWith("Bearer ")){const idToken=authHeader.split("Bearer ")[1];try{const decodedToken=await adminAuth.verifyIdToken(idToken);req.user=decodedToken}catch(error){}}next()},"optionalAuth");function sendSuccess(res,data,status=200){return res.status(status).json({success:true,data,error:null})}__name(sendSuccess,"sendSuccess");function sendError(res,code,message,status=400){return res.status(status).json({success:false,data:null,error:{code,message}})}__name(sendError,"sendError");const CURRENT_APP_VERSION = "4.4.7";const CURRENT_APP_BUILD = 1790770877696e5;app.get("/api/app-version",(req,res)=>{res.setHeader("Cache-Control","no-cache, no-store, must-revalidate, max-age=0");res.setHeader("Pragma","no-cache");res.setHeader("Expires","0");sendSuccess(res,{version:CURRENT_APP_VERSION,buildTime:CURRENT_APP_BUILD,forceUpdate:true,name:"HeadPhonix",updateTitle:"HeadPhonix 2.5.0 \u2022 Official Music & Spotify Ranking",updateDescription:"Enhanced search algorithm prioritizing official original tracks, Bayaan, Coke Studio originals, and Spotify listener rankings."})});
import { listeningSessionService } from "./server/services/listeningSessionService.ts";

// Spotify HLS (.m3u8) Playlist Routes for Unencrypted Full-Length Video & Audio Podcasts
app.get("/api/spotify/hls/:manifestId/master.m3u8", async (req, res) => {
  try {
    const m3u8 = await generateMasterM3u8(req.params.manifestId);
    if (!m3u8) return res.status(404).send("Manifest not found");
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=600");
    return res.send(m3u8);
  } catch (err) {
    console.error("[HLS] Master playlist error:", err);
    return res.status(500).send("Failed to generate master playlist");
  }
});

app.get("/api/spotify/hls/:manifestId/audio.m3u8", async (req, res) => {
  try {
    const m3u8 = await generateAudioM3u8(req.params.manifestId);
    if (!m3u8) return res.status(404).send("Audio manifest not found");
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=600");
    return res.send(m3u8);
  } catch (err) {
    console.error("[HLS] Audio playlist error:", err);
    return res.status(500).send("Failed to generate audio playlist");
  }
});

app.get("/api/spotify/hls/:manifestId/profile/:profileFile", async (req, res) => {
  try {
    const profileId = String(req.params.profileFile || "").replace(/\.m3u8$/i, "");
    const m3u8 = await generateProfileM3u8(req.params.manifestId, profileId);
    if (!m3u8) return res.status(404).send("Profile manifest not found");
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=600");
    return res.send(m3u8);
  } catch (err) {
    console.error("[HLS] Profile playlist error:", err);
    return res.status(500).send("Failed to generate profile playlist");
  }
});

// Podcast Discovery, Search, Show Archive & Episode Stream Resolution APIs
app.get("/api/podcasts/discover", async (req, res) => {
  try {
    const followedParam = String(req.query.followed || "").trim();
    const followedIds = followedParam
      ? followedParam.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    const feed = await getPodcastDiscoveryFeed(followedIds);
    return sendSuccess(res, feed);
  } catch (err) {
    console.error("[Podcasts] /api/podcasts/discover error:", err);
    return sendError(res, "DISCOVERY_FAILED", "Failed to load podcast discovery feed", 500);
  }
});

app.get("/api/podcasts/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || "16"), 10) || 16));
    const offset = Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0);
    if (!q) {
      return sendSuccess(res, { podcasts: [], episodes: [] });
    }
    const results = await searchPodcastsAndEpisodes(q, limit, offset);
    return sendSuccess(res, results);
  } catch (err) {
    console.error("[Podcasts] /api/podcasts/search error:", err);
    return sendError(res, "PODCAST_SEARCH_FAILED", "Failed to search podcasts", 500);
  }
});

app.get("/api/podcasts/:id/episodes", async (req, res) => {
  try {
    const showId = req.params.id;
    const offset = Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "100"), 10) || 100));
    const result = await getPodcastEpisodesPaginated(showId, offset, limit);
    return sendSuccess(res, result);
  } catch (err) {
    console.error("[Podcasts] /api/podcasts/:id/episodes error:", err);
    return sendError(res, "EPISODES_FETCH_FAILED", "Failed to fetch podcast episodes", 500);
  }
});

app.get("/api/podcasts/:id", async (req, res) => {
  try {
    const show = await getPodcastShowWithAllEpisodes(req.params.id);
    if (!show) {
      return sendError(res, "SHOW_NOT_FOUND", "Podcast show not found", 404);
    }
    return sendSuccess(res, show);
  } catch (err) {
    console.error("[Podcasts] /api/podcasts/:id error:", err);
    return sendError(res, "SHOW_FETCH_FAILED", "Failed to fetch podcast show", 500);
  }
});

app.get("/api/episodes/:id/resolve", async (req, res) => {
  try {
    const resolved = await resolveFullSpotifyEpisodeStreams(req.params.id);
    if (!resolved || (!resolved.audioUrl && !resolved.videoUrl)) {
      return sendError(res, "EPISODE_UNAVAILABLE", "Stream unavailable for this episode", 404);
    }
    return res.status(200).json({
      success: true,
      data: resolved,
      ...resolved,
      error: null,
    });
  } catch (err) {
    console.error("[Podcasts] /api/episodes/:id/resolve error:", err);
    return sendError(res, "RESOLVE_FAILED", "Failed to resolve episode streams", 500);
  }
});

app.get("/api/episodes/:id/dub", async (req, res) => {
  try {
    const validId = sanitizeAudiobookId(req.params.id);
    if (!validId) {
      return sendError(res, "INVALID_EPISODE_ID", "Invalid Spotify episode identifier", 400);
    }
    const lang = sanitizeDubLang(req.query.lang);
    if (lang === "original") {
      return sendSuccess(res, null);
    }
    const title = String(req.query.title || "").trim().slice(0, 180);
    const show = String(req.query.show || "").trim().slice(0, 120);
    if (!title) {
      return sendSuccess(res, null);
    }
    const dubbed = await resolveDubbedPodcastEpisode(validId, title, show, lang);
    return sendSuccess(res, dubbed);
  } catch (err) {
    console.error("[Podcasts] /api/episodes/:id/dub error:", err);
    return sendError(res, "EPISODE_DUB_FAILED", "Failed to resolve episode dub", 500);
  }
});

// Spotify Audiobooks API (Live Pathfinder catalog + safe server-side audio stream resolver)
app.get("/api/audiobooks/discover", async (_req, res) => {
  try {
    const feed = await getSpotifyAudiobooksDiscoveryFeed();
    return sendSuccess(res, feed);
  } catch (err) {
    console.error("[Audiobooks] /api/audiobooks/discover error:", err);
    return sendError(res, "AUDIOBOOK_DISCOVER_FAILED", "Failed to load Spotify Audiobooks", 500);
  }
});

app.get("/api/audiobooks/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 150);
    const limit = Math.min(40, Math.max(1, parseInt(String(req.query.limit || "24"), 10) || 24));
    const offset = Math.min(200, Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0));
    if (!q) {
      return sendSuccess(res, { audiobooks: [], totalCount: 0 });
    }
    const results = await searchSpotifyAudiobooks(q, limit, offset);
    return sendSuccess(res, results);
  } catch (err) {
    console.error("[Audiobooks] /api/audiobooks/search error:", err);
    return sendError(res, "AUDIOBOOK_SEARCH_FAILED", "Failed to search Spotify Audiobooks", 500);
  }
});

app.get("/api/audiobooks/:id/chapters", async (req, res) => {
  try {
    const validId = sanitizeAudiobookId(req.params.id);
    if (!validId) {
      return sendError(res, "INVALID_AUDIOBOOK_ID", "Invalid Spotify audiobook identifier", 400);
    }
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "100"), 10) || 100));
    const offset = Math.min(500, Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0));
    const chaptersData = await getSpotifyAudiobookChapters(validId, limit, offset);
    return sendSuccess(res, chaptersData);
  } catch (err) {
    console.error("[Audiobooks] /api/audiobooks/:id/chapters error:", err);
    return sendError(res, "AUDIOBOOK_CHAPTERS_FAILED", "Failed to fetch Spotify audiobook chapters", 500);
  }
});

app.get("/api/audiobooks/:id/resolve", async (req, res) => {
  try {
    const validId = sanitizeAudiobookId(req.params.id);
    if (!validId) {
      return sendError(res, "INVALID_AUDIOBOOK_ID", "Invalid Spotify audiobook identifier", 400);
    }
    const titleHint = String(req.query.title || "").trim().slice(0, 200);
    const authorHint = String(req.query.author || "").trim().slice(0, 150);
    const durationHint = Math.max(0, Math.min(360000, parseInt(String(req.query.duration || "0"), 10) || 0));
    const lang = sanitizeDubLang(req.query.lang);

    const resolved = await resolveSpotifyAudiobookStream(validId, {
      title: titleHint || undefined,
      author: authorHint || undefined,
      duration: durationHint || undefined,
      lang,
    });
    if (!resolved) {
      return sendError(res, "AUDIOBOOK_STREAM_UNAVAILABLE", "No playable stream available for this audiobook", 404);
    }
    return sendSuccess(res, resolved);
  } catch (err) {
    console.error("[Audiobooks] /api/audiobooks/:id/resolve error:", err);
    return sendError(res, "AUDIOBOOK_RESOLVE_FAILED", "Failed to resolve audiobook stream", 500);
  }
});

app.get("/api/audiobooks/:id/stream", async (req, res) => {
  try {
    const validId = sanitizeAudiobookId(req.params.id);
    if (!validId) {
      return sendError(res, "INVALID_AUDIOBOOK_ID", "Invalid Spotify audiobook identifier", 400);
    }
    const mode = req.query.mode === "sample" ? "sample" : "full";
    const chapterIndex = Math.max(0, Math.min(100, parseInt(String(req.query.ch || "0"), 10) || 0));

    const upstreamUrl = await getAudiobookStreamUpstreamUrl(validId, mode, chapterIndex);
    if (!upstreamUrl) {
      return sendError(res, "AUDIOBOOK_STREAM_NOT_FOUND", "Audiobook stream unavailable", 404);
    }

    const fetchHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Accept: "*/*",
    };
    if (req.headers.range) {
      fetchHeaders["Range"] = String(req.headers.range);
    }

    const abortCtrl = new AbortController();
    req.on("close", () => {
      try {
        abortCtrl.abort();
      } catch {}
    });

    let upstreamRes = await fetch(upstreamUrl, {
      headers: fetchHeaders,
      redirect: "follow",
      signal: abortCtrl.signal,
    });

    if (!upstreamRes.ok && upstreamRes.status !== 206 && mode === "full") {
      const sampleFallback = await getAudiobookStreamUpstreamUrl(validId, "sample", 0);
      if (sampleFallback && sampleFallback !== upstreamUrl) {
        upstreamRes = await fetch(sampleFallback, {
          headers: fetchHeaders,
          redirect: "follow",
          signal: abortCtrl.signal,
        });
      }
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return sendError(res, "UPSTREAM_STREAM_ERROR", "Upstream audiobook stream failed", 502);
    }

    res.status(upstreamRes.status);
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control"]) {
      const val = upstreamRes.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    if (!upstreamRes.headers.get("content-type")) {
      res.setHeader("Content-Type", "audio/mpeg");
    }
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

    if (upstreamRes.body && typeof (upstreamRes.body as any).pipe === "function") {
      const s = upstreamRes.body as any;
      s.on?.("error", () => {});
      s.pipe(res);
    } else if (upstreamRes.body && typeof Readable.fromWeb === "function") {
      const nodeStream = Readable.fromWeb(upstreamRes.body as any);
      nodeStream.on("error", () => {});
      req.on("close", () => {
        try {
          nodeStream.destroy();
        } catch {}
      });
      nodeStream.pipe(res);
    } else {
      const buf = await upstreamRes.arrayBuffer();
      res.send(Buffer.from(buf));
    }
  } catch (err: any) {
    if (err?.name === "AbortError" || req.aborted) return;
    console.error("[Audiobooks] /api/audiobooks/:id/stream error:", err);
    if (!res.headersSent) {
      return sendError(res, "AUDIOBOOK_STREAM_FAILED", "Failed to stream audiobook", 500);
    }
  }
});

app.get("/api/audiobooks/:id", async (req, res) => {
  try {
    const validId = sanitizeAudiobookId(req.params.id);
    if (!validId) {
      return sendError(res, "INVALID_AUDIOBOOK_ID", "Invalid Spotify audiobook identifier", 400);
    }
    const audiobook = await getSpotifyAudiobookById(validId);
    if (!audiobook) {
      return sendError(res, "AUDIOBOOK_NOT_FOUND", "Spotify audiobook not found", 404);
    }
    return sendSuccess(res, audiobook);
  } catch (err) {
    console.error("[Audiobooks] /api/audiobooks/:id error:", err);
    return sendError(res, "AUDIOBOOK_FETCH_FAILED", "Failed to fetch Spotify audiobook", 500);
  }
});

// External Playlist Importer (Spotify & YouTube Playlist / Album / Mix Links)
app.post("/api/playlists/import", async (req, res) => {
  try {
    const rawUrl = req.body?.url || req.query?.url || "";
    const imported = await importExternalPlaylistByUrl(String(rawUrl));
    return res.json({
      success: true,
      data: imported,
    });
  } catch (err: any) {
    console.warn("[PlaylistImport] Failed to import playlist:", err?.message || err);
    return res.status(400).json({
      success: false,
      error: err?.message || "Failed to extract playlist from this link.",
    });
  }
});

app.get("/api/playlists/import", async (req, res) => {
  try {
    const rawUrl = req.query?.url || "";
    const imported = await importExternalPlaylistByUrl(String(rawUrl));
    return res.json({
      success: true,
      data: imported,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || "Failed to extract playlist from this link.",
    });
  }
});

// Real-Time Non-AI Social Listening Sessions ("HeadPhonix Jam")
app.post("/api/session/create", (req, res) => {
  try {
    const {
      hostId,
      hostName,
      initialTrack,
      initialQueue,
      initialIsPlaying,
      initialPositionSec,
    } = req.body || {};
    const room = listeningSessionService.createRoom(
      hostId || "user_" + Math.random().toString(36).slice(2, 7),
      hostName || "Host",
      initialTrack,
      initialQueue,
      initialIsPlaying,
      initialPositionSec
    );
    return res.json({
      success: true,
      data: listeningSessionService.serializeRoom(room),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/session/join", (req, res) => {
  try {
    const { code, userId, userName } = req.body || {};
    if (!code) {
      return res.status(400).json({ success: false, error: "Room code is required" });
    }
    const room = listeningSessionService.joinRoom(
      code,
      userId || "user_" + Math.random().toString(36).slice(2, 7),
      userName || "Guest"
    );
    if (!room) {
      return res.status(404).json({ success: false, error: "Listening room not found or expired" });
    }
    return res.json({
      success: true,
      data: listeningSessionService.serializeRoom(room),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/session/leave", (req, res) => {
  try {
    const { code, userId } = req.body || {};
    if (!code || !userId) {
      return res.status(400).json({ success: false, error: "Room code and userId are required" });
    }
    const success = listeningSessionService.leaveRoom(code, userId);
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/session/sync", (req, res) => {
  try {
    const { code, userId, action, payload } = req.body || {};
    if (!code || !action) {
      return res.status(400).json({ success: false, error: "Room code and action are required" });
    }
    const success = listeningSessionService.updatePlayback(code, userId, action, payload || {});
    return res.json({ success });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/session/chat", (req, res) => {
  try {
    const { code, userId, userName, text } = req.body || {};
    if (!code || !text) {
      return res.status(400).json({ success: false, error: "Room code and message text are required" });
    }
    const msg = listeningSessionService.sendChatMessage(
      code,
      userId || "guest",
      userName || "Listener",
      text
    );
    if (!msg) {
      return res.status(404).json({ success: false, error: "Room not found or message empty" });
    }
    return res.json({ success: true, data: msg });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/session/react", (req, res) => {
  try {
    const { code, userId, userName, emoji } = req.body || {};
    if (!code || !emoji) {
      return res.status(400).json({ success: false, error: "Room code and emoji are required" });
    }
    const reaction = listeningSessionService.sendReaction(
      code,
      userId || "guest",
      userName || "Listener",
      emoji
    );
    if (!reaction) {
      return res.status(404).json({ success: false, error: "Room not found" });
    }
    return res.json({ success: true, data: reaction });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/session/events", (req, res) => {
  const code = String(req.query.code || "");
  const room = listeningSessionService.getRoom(code);
  if (!room) {
    return res.status(404).json({ success: false, error: "Room not found" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.flushHeaders?.();

  // Send initial state
  res.write(`event: connected\ndata: ${JSON.stringify(listeningSessionService.serializeRoom(room))}\n\n`);

  const unregister = listeningSessionService.registerClient(code, res);

  req.on("close", () => {
    unregister();
  });
});

// Echo Music Song Engine v1 & 320kbps Extension API Endpoints
app.get("/api/search/songs", async (req, res) => {
  try {
    const q = String(req.query.query || req.query.q || "").trim();
    const limit = Math.min(Number(req.query.limit) || 10, 30);
    if (!q) return res.json({ success: true, data: { total: 0, start: 1, results: [] } });
    const searchData = await MusicService.search(q);
    const results = (searchData.songs || []).slice(0, limit).map((s: any) => ({
      id: String(s.id || "").replace(/^trk-/, ""),
      name: s.title,
      year: String(s.releaseYear || 2024),
      primaryArtists: s.artist,
      duration: s.duration || 210,
      image: [
        { quality: "50x50", url: s.images?.small || "" },
        { quality: "150x150", url: s.images?.medium || "" },
        { quality: "500x500", url: s.images?.large || "" }
      ],
      downloadUrl: (s.fallbackUrls || [s.streamUrl])
        .filter((u: any) => typeof u === "string" && u.startsWith("http"))
        .map((u: string, i: number) => ({
          quality: i === 0 ? "320kbps" : i === 1 ? "160kbps" : "96kbps",
          url: u
        }))
    }));
    return res.json({ success: true, data: { total: results.length, start: 1, results } });
  } catch {
    return res.json({ success: false, data: { total: 0, start: 1, results: [] } });
  }
});

app.get("/api/v1/search", async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || "").trim();
    if (!q) return res.json({ success: true, data: [], artists: [], albums: [], playlists: [] });
    const results = await MusicService.search(q);
    return res.json({
      success: true,
      data: results.songs || [],
      artists: results.artists || [],
      albums: results.albums || [],
      playlists: results.playlists || []
    });
  } catch {
    return res.json({ success: false, data: [], artists: [], albums: [], playlists: [] });
  }
});

app.get("/api/v1/track/:id/resolve", async (req, res) => {
  try {
    const param = String(req.params.id || "").trim();
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    const fallbackTitle = !title && param && !/^[0-9A-Za-z]{22}$/.test(param) ? param : "";
    const resolved = await AudioStreamResolver.resolveFullTrack(
      param,
      title || fallbackTitle || void 0,
      artist || void 0
    );
    if (resolved && resolved.url) {
      return res.json({
        success: true,
        data: {
          id: param,
          title: title || param,
          artist,
          playable: true,
          streamUrl: resolved.url,
          directSourceUrl: resolved.url,
          fallbackUrls: resolved.fallbackUrls,
          mimeType: resolved.mimeType || "audio/mp4",
          provider: resolved.source || "echo_320kbps_saavn"
        }
      });
    }
    return sendError(res, "PLAYBACK_UNAVAILABLE", "Playback unavailable for this track.", 404);
  } catch {
    return sendError(res, "PLAYBACK_UNAVAILABLE", "Playback unavailable for this track.", 500);
  }
});

app.get("/api/v1/track/:id/stream", async (req, res) => {
  try {
    const param = String(req.params.id || "").trim();
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    const fallbackTitle = !title && param && !/^[0-9A-Za-z]{22}$/.test(param) ? param : "";
    const resolved = await AudioStreamResolver.resolveFullTrack(
      param,
      title || fallbackTitle || void 0,
      artist || void 0
    );
    if (resolved && resolved.url && (resolved.url.startsWith("http") || resolved.url.startsWith("/"))) {
      return res.redirect(302, resolved.url);
    }
    return res.status(404).json({ success: false, error: "Stream not found" });
  } catch {
    return res.status(500).json({ success: false, error: "Stream resolution error" });
  }
});

app.get(["/api/v1/track/:id/thumbnail", "/api/track/:id/thumbnail"], async (req, res) => {
  try {
    const param = String(req.params.id || "").trim();
    const thumbUrl = await extractSpotifyThumbnail(param, param, "track");
    if (req.query.format === "json") {
      return res.json({
        success: true,
        data: {
          thumbnail: {
            url: thumbUrl || "",
            sizes: { small: thumbUrl || "", medium: thumbUrl || "", high: thumbUrl || "" }
          }
        }
      });
    }
    if (thumbUrl && thumbUrl.startsWith("http")) {
      return res.redirect(302, thumbUrl);
    }
    return res.status(404).json({ success: false });
  } catch {
    return res.status(500).json({ success: false });
  }
});

app.get("/api/v1/track/:id", async (req, res) => {
  try {
    const track = await MusicService.getTrack(req.params.id);
    if (!track) return sendError(res, "TRACK_NOT_FOUND", "Track not found", 404);
    return res.json({ success: true, data: track });
  } catch {
    return sendError(res, "SERVER_ERROR", "Failed to fetch track", 500);
  }
});

app.get("/api/v1/artist/:id", async (req, res) => {
  try {
    const artist = await MusicService.getArtist(req.params.id);
    if (!artist) return sendError(res, "ARTIST_NOT_FOUND", "Artist not found", 404);
    return res.json({
      success: true,
      data: {
        ...artist,
        thumbnail: { url: artist.image, sizes: { high: artist.image, medium: artist.image, small: artist.image } }
      }
    });
  } catch {
    return sendError(res, "SERVER_ERROR", "Failed to fetch artist", 500);
  }
});

app.get("/api/v1/album/:id", async (req, res) => {
  try {
    const album = await MusicService.getAlbum(req.params.id);
    if (!album) return sendError(res, "ALBUM_NOT_FOUND", "Album not found", 404);
    return res.json({ success: true, data: album });
  } catch {
    return sendError(res, "SERVER_ERROR", "Failed to fetch album", 500);
  }
});

app.get("/api/v1/playlist/:id", async (req, res) => {
  try {
    const playlist = await MusicService.getPlaylist(req.params.id);
    if (!playlist) return sendError(res, "PLAYLIST_NOT_FOUND", "Playlist not found", 404);
    return res.json({ success: true, data: playlist });
  } catch {
    return sendError(res, "SERVER_ERROR", "Failed to fetch playlist", 500);
  }
});

const handleLosslessStreamRequest = async (req: express.Request, res: express.Response) => {
  try {
    const cleanId = String(req.params.file || "")
      .replace(/\.(?:flac|mp3)$/i, "")
      .replace(/^lossless-/, "")
      .trim();
    if (!cleanId || !/^[A-Za-z0-9_-]+$/.test(cleanId)) {
      return res.status(400).send("Invalid lossless track id");
    }

    const MAX_CLOUD_RUN_CHUNK = 8 * 1024 * 1024; // 8 MB window to stay well below Cloud Run's 32 MB HTTP response limit
    const rangeHeader = String(req.headers.range || "").trim();
    const rangeMatch = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
    const hasRange = Boolean(rangeMatch);
    const reqStart = rangeMatch ? Number(rangeMatch[1]) : 0;
    const reqEnd = rangeMatch && rangeMatch[2] ? Number(rangeMatch[2]) : undefined;

    const session = AudioStreamResolver.ensureLosslessStreamSession(cleanId, false);
    if (!session) {
      return res.status(502).send("Lossless stream session unavailable");
    }

    const ready = await Promise.race([
      session.headersReady,
      new Promise<boolean>((r) => setTimeout(() => r(false), 3000))
    ]);
    if (!ready || session.status === "error") {
      return res.status(503).send("Upstream lossless stream slow or unavailable");
    }

    const mime = session.contentType || "audio/mpeg";

    // Fast path: file is completely transcoded/cached on local disk
    if (session.status === "complete" && fs.existsSync(session.filePath)) {
      const stat = fs.statSync(session.filePath);
      const fileSize = stat.size;
      if (fileSize <= 0) {
        return res.status(502).send("Cached lossless file is empty");
      }

      if (hasRange && reqStart >= fileSize) {
        res.status(416);
        res.setHeader("Content-Range", `bytes */${fileSize}`);
        return res.end();
      }

      res.setHeader("Content-Type", mime);
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "public, max-age=86400");

      if (!hasRange && fileSize <= MAX_CLOUD_RUN_CHUNK) {
        res.status(200);
        res.setHeader("Content-Length", String(fileSize));
        if (req.method === "HEAD") {
          return res.end();
        }
        const stream = fs.createReadStream(session.filePath);
        req.on("close", () => stream.destroy());
        return stream.pipe(res);
      }

      const requestedEnd = reqEnd !== undefined ? reqEnd : reqStart + MAX_CLOUD_RUN_CHUNK - 1;
      const finalEnd = Math.min(requestedEnd, reqStart + MAX_CLOUD_RUN_CHUNK - 1, fileSize - 1);
      const chunkLen = finalEnd - reqStart + 1;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${reqStart}-${finalEnd}/${fileSize}`);
      res.setHeader("Content-Length", String(chunkLen));
      if (req.method === "HEAD") {
        return res.end();
      }
      const stream = fs.createReadStream(session.filePath, { start: reqStart, end: finalEnd });
      req.on("close", () => stream.destroy());
      return stream.pipe(res);
    }

    // Progressive live-streaming path when session is still downloading/transcoding:
    // Cap each response window to 8 MB so Cloud Run Frontend never drops responses >32 MB with HTTP 500.
    const totalBytes =
      session.totalBytes > 0
        ? session.totalBytes
        : Math.max(session.downloadedBytes, Math.ceil((session.duration || 210) * 40050));

    if (reqStart >= totalBytes) {
      res.status(416);
      res.setHeader("Content-Range", `bytes */${totalBytes}`);
      return res.end();
    }

    const requestedTargetEnd = reqEnd !== undefined ? reqEnd : reqStart + MAX_CLOUD_RUN_CHUNK - 1;
    const targetEnd = Math.min(requestedTargetEnd, reqStart + MAX_CLOUD_RUN_CHUNK - 1, totalBytes - 1);
    const totalLen = targetEnd - reqStart + 1;
    const usePartialStatus = hasRange || targetEnd < totalBytes - 1;

    res.status(usePartialStatus ? 206 : 200);
    res.setHeader("Content-Type", mime);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-cache");
    if (usePartialStatus) {
      res.setHeader("Content-Range", `bytes ${reqStart}-${targetEnd}/${totalBytes}`);
    }
    res.setHeader("Content-Length", String(totalLen));
    if (req.method === "HEAD") {
      return res.end();
    }

    let clientClosed = false;
    req.on("close", () => {
      clientClosed = true;
    });

    let cursor = reqStart;
    while (!clientClosed && cursor <= targetEnd) {
      const avail = Math.min(session.downloadedBytes, targetEnd + 1);
      if (avail > cursor) {
        const toRead = Math.min(262144, avail - cursor);
        let bytesRead = 0;
        const buf = Buffer.allocUnsafe(toRead);
        try {
          const rfd = fs.openSync(session.filePath, "r");
          bytesRead = fs.readSync(rfd, buf, 0, toRead, cursor);
          fs.closeSync(rfd);
        } catch {
          bytesRead = 0;
        }
        if (bytesRead > 0) {
          cursor += bytesRead;
          const slice = bytesRead === toRead ? buf : buf.subarray(0, bytesRead);
          const canContinue = res.write(slice);
          if (!canContinue && !clientClosed) {
            await new Promise<void>((r) => {
              const onDrain = () => {
                res.off("drain", onDrain);
                res.off("close", onDrain);
                res.off("error", onDrain);
                r();
              };
              res.once("drain", onDrain);
              res.once("close", onDrain);
              res.once("error", onDrain);
            });
          }
          continue;
        }
      }

      if (session.status === "complete" || session.status === "error") {
        if (session.downloadedBytes <= cursor) {
          break;
        }
        continue;
      }

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          session.listeners.delete(onProgress);
          resolve();
        };
        const onProgress = () => {
          if (
            clientClosed ||
            session.downloadedBytes > cursor ||
            session.status === "complete" ||
            session.status === "error"
          ) {
            finish();
          }
        };
        const timer = setTimeout(finish, 15000);
        session.listeners.add(onProgress);
        req.once("close", finish);
        onProgress();
      });

      if (session.downloadedBytes <= cursor && (session.status === "complete" || session.status === "error")) {
        break;
      }
    }

    return res.end();
  } catch (err: any) {
    if (err?.name === "AbortError" && res.writableEnded) return;
    if (!res.headersSent) res.status(500).send("Failed to stream lossless audio");
    else if (!res.writableEnded) res.end();
  }
};

app.get("/api/lossless/:file", handleLosslessStreamRequest);
app.head("/api/lossless/:file", handleLosslessStreamRequest);

// Prewarm "Kabhi Kabhi" by AUR lossless session on server startup so it is cached on disk before first search/play
setTimeout(() => {
  try {
    AudioStreamResolver.ensureLosslessStreamSession("163512191562076160", true);
  } catch {}
}, 300);

app.get("/api/playback/stream-info", async (req, res) => {
  try {
    const url = String(req.query.url || "").trim();
    const trackId = String(req.query.trackId || req.query.id || "").trim();
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();
    const duration = Number(req.query.duration || 210) || 210;

    if (url && (url.includes("tracks.monochrome.st") || url.includes("/api/lossless/"))) {
      const info = await AudioStreamResolver.detectStreamKbpsAndDuration(url, duration);
      return sendSuccess(res, {
        ...info,
        losslessUrl: url,
        losslessKbps: info.kbps,
        losslessDuration: info.duration
      });
    }

    const currentInfo = url
      ? await AudioStreamResolver.detectStreamKbpsAndDuration(url, duration)
      : { kbps: 320, duration, format: "AAC" };

    return sendSuccess(res, currentInfo);
  } catch {
    return sendSuccess(res, {
      kbps: AudioStreamResolver.inferNominalKbpsFromUrl(String(req.query.url || "")),
      duration: Number(req.query.duration || 210) || 210,
      format: "AAC"
    });
  }
});

app.get("/api/profile",(req,res)=>{sendSuccess(res,{id:req.headers["x-user-id"]||"guest",name:"Guest Listener",likedTracks:[],followedArtists:[],downloadedTracks:[],history:[]})});app.put("/api/profile",(req,res)=>{sendSuccess(res,{...(req.body||{}),updatedAt:new Date().toISOString()})});app.get("/api/liked-tracks",(req,res)=>{sendSuccess(res,[])});app.post("/api/like-track",(req,res)=>{sendSuccess(res,{success:true,trackId:req.body?.trackId})});app.post("/api/history",(req,res)=>{sendSuccess(res,{success:true,trackId:req.body?.trackId})});app.get("/api/health",(req,res)=>{sendSuccess(res,{status:"healthy",timestamp:new Date().toISOString(),provider:providerManager.getProviderStatus()})});app.get("/api/provider-status",(req,res)=>{sendSuccess(res,providerManager.getProviderStatus())});app.get("/api/home",async(req,res)=>{try{const feed=await MusicService.getHomeFeed();sendSuccess(res,feed)}catch(err){console.error("[API] /api/home error:",err);sendError(res,"SERVER_ERROR","Failed to retrieve home feed",500)}});app.get("/api/search",optionalAuth,async(req,res)=>{res.setHeader("Cache-Control","no-cache, no-store, must-revalidate");try{const q=String(req.query.q||"");const userId=req.user?.uid||req.headers["x-user-id"]||req.headers["x-session-id"]||"anonymous";const podcastPromise=q?searchPodcastsAndEpisodes(String(q),12,0).catch(()=>({podcasts:[],episodes:[]})):Promise.resolve({podcasts:[],episodes:[]});const results=await MusicService.search(q,userId);const podcastResults=q?await Promise.race([podcastPromise,new Promise<{podcasts:any[];episodes:any[]}>(r=>setTimeout(()=>r({podcasts:[],episodes:[]}),100))]):{podcasts:[],episodes:[]};sendSuccess(res,{...results,podcasts:podcastResults.podcasts,episodes:podcastResults.episodes});}catch(err){console.error("[API] /api/search error:",err);sendError(res,"SEARCH_FAILED","Failed to execute search query",500)}});app.post("/api/analytics/event",optionalAuth,(req,res)=>{try{const{event_type,song_id}=req.body;const userId=req.user?.uid||req.headers["x-user-id"]||req.headers["x-session-id"]||"anonymous";if(event_type&&song_id){smartRankingService.logEvent({user_id:userId,song_id,event_type,session_id:req.headers["x-session-id"]})}sendSuccess(res,{logged:true})}catch(err){console.error("[API] /api/analytics/event error:",err);sendError(res,"ANALYTICS_FAILED","Failed to log event",500)}});app.get("/api/search/suggestions",async(req,res)=>{try{const q=req.query.q||"";const suggestions=await MusicService.getSongSuggestions(q);sendSuccess(res,suggestions)}catch(err){console.error("[API] /api/search/suggestions error:",err);sendSuccess(res,[])}});app.get("/api/track/:id",async(req,res)=>{try{const track=await MusicService.getTrack(req.params.id);if(!track){return sendError(res,"TRACK_NOT_FOUND",`Track with id ${req.params.id} could not be found`,404)}sendSuccess(res,track);MusicService.resolvePlayback(track.id,track.title,track.artist,track.duration).catch(()=>{})}catch(err){console.error("[API] /api/track error:",err);sendError(res,"SERVER_ERROR","Failed to retrieve track details",500)}});app.get("/api/album/:id",async(req,res)=>{const albumId=req.params.id;const albumProvider=albumId.startsWith("spotify-")?"spotify":albumId.startsWith("saavn-")?"saavn":"default";console.log("[ALBUM_OPEN]",{provider:albumProvider,albumId,albumName:req.query.name||"unknown"});try{const album=await MusicService.getAlbum(albumId);console.log("[ALBUM_FETCH]",{endpoint:`/api/album/${albumId}`,provider:album?album.id.startsWith("spotify-")?"spotify":"saavn":albumProvider,albumId,status:album?200:404});if(!album){return sendError(res,"ALBUM_NOT_FOUND",`Album with id ${albumId} could not be found`,404)}console.log("[ALBUM_TRACKS]",{returnedTrackCount:album.tracks?.length||0,first3TrackIds:(album.tracks||[]).slice(0,3).map(t=>t.id),first3TrackNames:(album.tracks||[]).slice(0,3).map(t=>t.title)});sendSuccess(res,album)}catch(err){console.error("[API] /api/album error:",err);sendError(res,"SERVER_ERROR","Failed to retrieve album details",500)}});app.get("/api/artist/:id",async(req,res)=>{try{const artist=await MusicService.getArtist(req.params.id);if(!artist){return sendError(res,"ARTIST_NOT_FOUND",`Artist with id ${req.params.id} could not be found`,404)}sendSuccess(res,artist)}catch(err){console.error("[API] /api/artist error:",err);sendError(res,"SERVER_ERROR","Failed to retrieve artist details",500)}});app.get("/api/playlist/:id",async(req,res)=>{const playlistId=req.params.id;const playlistProvider=playlistId.startsWith("spotify-")?"spotify":"default";console.log("[PLAYLIST_OPEN]",{provider:playlistProvider,playlistId,playlistName:req.query.name||"unknown"});try{const playlist=await MusicService.getPlaylist(playlistId);console.log("[PLAYLIST_FETCH]",{endpoint:`/api/playlist/${playlistId}`,provider:playlist?"spotify":playlistProvider,playlistId,status:playlist?200:404});if(!playlist){return sendError(res,"PLAYLIST_NOT_FOUND",`Playlist with id ${playlistId} could not be found`,404)}console.log("[PLAYLIST_TRACKS]",{returnedTrackCount:playlist.tracks?.length||0,first3TrackIds:(playlist.tracks||[]).slice(0,3).map(t=>t.id),first3TrackNames:(playlist.tracks||[]).slice(0,3).map(t=>t.title)});sendSuccess(res,playlist)}catch(err){console.error("[API] /api/playlist error:",err);sendError(res,"SERVER_ERROR","Failed to retrieve playlist details",500)}});app.get("/api/lyrics/:id",async(req,res)=>{try{const trackTitle=req.query.title;const artistName=req.query.artist;const duration=req.query.duration?parseInt(req.query.duration,10):void 0;const lyrics=await MusicService.getLyrics(req.params.id,trackTitle,artistName,duration);sendSuccess(res,lyrics)}catch(err){console.error("[API] /api/lyrics error:",err);sendError(res,"LYRICS_UNAVAILABLE","Lyrics could not be retrieved",500)}});app.all("/api/playback/resolve",async(req,res)=>{const src=req.method==="GET"?req.query:(req.body||{});const trackId=String(src.trackId||src.id||"").trim();const title=String(src.title||src.q||"").trim();const artist=String(src.artist||"").trim();const duration=src.duration?parseInt(String(src.duration),10):void 0;const forceFresh=src.forceFresh==="true"||src.forceFresh===true;const discardUrl=src.discardUrl?String(src.discardUrl):void 0;if(!trackId&&!title){return sendError(res,"INVALID_INPUT","trackId or title is required",400)}try{const resolved=await MusicService.resolvePlayback(trackId||`trk-${encodeURIComponent(title)}`,title,artist,duration,{forceFresh,discardUrl});if(!resolved){return sendError(res,"PLAYBACK_UNAVAILABLE","Playback unavailable for this track.",404)}sendSuccess(res,resolved)}catch(err){console.error("[API] /api/playback/resolve error:",err);sendError(res,"PLAYBACK_UNAVAILABLE","Playback unavailable for this track.",500)}});app.post("/api/playback/audit",async(req,res)=>{try{const rawTracks=req.body.tracks||(req.body.title?[req.body]:[]);if(!Array.isArray(rawTracks)||rawTracks.length===0){return sendError(res,"INVALID_INPUT","tracks array is required",400)}const results=[];for(const item of rawTracks.slice(0,20)){const trackId=item.trackId||item.id||"test-"+Math.random().toString(36).substring(2,7);const title=item.title||"";const artist=item.artist||"";const duration=item.duration?parseInt(String(item.duration),10):void 0;const audit=await AudioStreamResolver.inspectPlaybackCandidates(trackId,title,artist,duration);results.push(audit)}const summary={total:results.length,resolved:results.filter(r=>r.resolved).length,unresolved:results.filter(r=>!r.resolved).length,highConfidence:results.filter(r=>r.confidence==="high").length,mediumConfidence:results.filter(r=>r.confidence==="medium").length,rejected:results.filter(r=>r.confidence==="rejected").length};sendSuccess(res,{summary,results})}catch(err){console.error("[API] /api/playback/audit error:",err);sendError(res,"AUDIT_FAILED","Failed to perform playback audit",500)}});app.get("/api/audio-download",async(req,res)=>{try{let audioUrl=String(req.query.url||"");const trackTitle=String(req.query.title||"");const trackArtist=String(req.query.artist||"");const trackId=String(req.query.trackId||"");const duration=+(req.query.duration||210);if(!audioUrl||(!audioUrl.startsWith("http")&&!audioUrl.startsWith("/api/lossless/"))){const resolved=await AudioStreamResolver.resolveFullTrack(trackId||`dl-${Date.now()}`,trackTitle,trackArtist,duration);if(resolved?.url){audioUrl=resolved.url}}if(audioUrl.startsWith("/api/lossless/")){const flacId=audioUrl.replace(/^\/api\/lossless\//,"").replace(/\.flac.*$/i,"").trim();if(flacId)audioUrl=`https://tracks.monochrome.st/track/${encodeURIComponent(flacId)}`}if(!audioUrl||!audioUrl.startsWith("http")){return sendError(res,"INVALID_INPUT","Playable audio stream could not be resolved for download",400)}const upstream=await fetch(audioUrl,{headers:{"User-Agent":"Mozilla/5.0"}});if(!upstream.ok){return sendError(res,"DOWNLOAD_FAILED","Failed to retrieve audio stream",upstream.status)}const contentType=upstream.headers.get("content-type")||"audio/mp4";const contentLength=upstream.headers.get("content-length");const ext=contentType.includes("flac")||audioUrl.includes("tracks.monochrome.st")?"flac":contentType.includes("mpeg")?"mp3":"m4a";const cleanFilename=`${(trackTitle||"track").replace(/[^a-zA-Z0-9_\-\s]/g,"")} - ${(trackArtist||"HeadPhonix").replace(/[^a-zA-Z0-9_\-\s]/g,"")}.${ext}`.trim();res.setHeader("Content-Type",ext==="flac"?"audio/flac":contentType);res.setHeader("Content-Disposition",`attachment; filename="${cleanFilename}"`);res.setHeader("Access-Control-Allow-Origin","*");if(contentLength)res.setHeader("Content-Length",contentLength);const buf=await upstream.arrayBuffer();return res.send(Buffer.from(buf))}catch(err){console.error("[API] /api/audio-download error:",err);return sendError(res,"DOWNLOAD_FAILED","Failed to retrieve audio stream",500)}});app.get("/api/track/:id/resolve",async(req,res)=>{try{const param=String(req.params.id||"").trim();const title=String(req.query.title||"").trim();const artist=String(req.query.artist||"").trim();const resolved=await AudioStreamResolver.resolveFullTrack(param,title||void 0,artist||void 0);if(resolved&&resolved.url){return res.json({success:true,data:{id:param,title:title||param,artist,playable:true,streamUrl:resolved.url,directSourceUrl:resolved.url,fallbackUrls:resolved.fallbackUrls,mimeType:resolved.mimeType||"audio/mp4"}})}return sendError(res,"PLAYBACK_UNAVAILABLE","Playback unavailable for this track.",404)}catch(err){return sendError(res,"PLAYBACK_UNAVAILABLE","Playback unavailable for this track.",500)}});app.get("/api/track/:id/stream",async(req,res)=>{try{const param=String(req.params.id||"").trim();const title=String(req.query.title||"").trim();const artist=String(req.query.artist||"").trim();const resolved=await AudioStreamResolver.resolveFullTrack(param,title||void 0,artist||void 0);if(resolved?.url&&(resolved.url.startsWith("http")||resolved.url.startsWith("/"))){return res.redirect(302,resolved.url)}return res.status(404).json({success:false,error:"Stream not found"})}catch{return res.status(500).json({success:false,error:"Stream resolution failed"})}});app.get("/api/playback/stream",async(req,res)=>{try{const rawUrl=String(req.query.url||"").trim();const streamUrl=rawUrl.replace(/^http:\/\//i,"https://");if(!streamUrl||!streamUrl.startsWith("https://")){return sendError(res,"INVALID_INPUT","url is required",400)}const fetchHeaders:Record<string,string>={"User-Agent":"Mozilla/5.0","Accept":"*/*"};if(req.headers.range){fetchHeaders["Range"]=String(req.headers.range)}const upstreamRes=await fetch(streamUrl,{headers:fetchHeaders});res.status(upstreamRes.status);for(const h of["content-type","content-length","content-range","accept-ranges","cache-control"]){const v=upstreamRes.headers.get(h);if(v)res.setHeader(h,v)}res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Methods","GET, HEAD, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Range, Content-Type, Authorization");res.setHeader("Access-Control-Expose-Headers","Content-Length, Content-Range, Accept-Ranges");res.setHeader("Cross-Origin-Resource-Policy","cross-origin");if(upstreamRes.body&&typeof(upstreamRes.body as any).pipe==="function"){(upstreamRes.body as any).pipe(res)}else if(upstreamRes.body&&typeof Readable.fromWeb==="function"){Readable.fromWeb(upstreamRes.body as any).pipe(res)}else{const buf=await upstreamRes.arrayBuffer();res.send(Buffer.from(buf))}}catch(err){if(!res.headersSent)sendError(res,"STREAM_FAILED","Failed to proxy audio stream",500)}});app.get("/api/spotify/thumbnail",async(req,res)=>{const query=String(req.query.query||req.query.q||"");const id=String(req.query.id||query);const type=String(req.query.type||"artist");if(!query&&!id){return sendError(res,"INVALID_INPUT","Query parameter is required",400)}try{const thumbnailUrl=await extractSpotifyThumbnail(id,query,type);sendSuccess(res,{thumbnailUrl})}catch(err){sendError(res,"EXTRACTION_FAILED","Failed to extract thumbnail",500)}});app.get("/api/artist-image",async(req,res)=>{const name=String(req.query.name||req.query.q||req.query.artist||"").trim();const id=String(req.query.id||req.query.spotifyId||"").trim();if(!name&&!id){return res.status(400).json({error:"Name parameter required"})}try{const thumb=await extractSpotifyThumbnail(id||name,name||id,"artist");if(thumb&&thumb.startsWith("http")){return res.json({ok:true,imageUrl:thumb})}}catch{}return res.json({ok:false,imageUrl:""})});app.get("/api/image-proxy",async(req,res)=>{const imageUrl=String(req.query.url||"");if(!imageUrl||!imageUrl.startsWith("http")){return res.status(400).send("Invalid url")}try{const upstreamRes=await fetch(imageUrl,{headers:{"User-Agent":"Mozilla/5.0","Accept":"image/*,*/*;q=0.8"}});if(!upstreamRes.ok)return res.status(upstreamRes.status).send("Upstream image error");res.setHeader("Content-Type",upstreamRes.headers.get("content-type")||"image/jpeg");res.setHeader("Cache-Control","public, max-age=604800, immutable");res.setHeader("Access-Control-Allow-Origin","*");const buffer=await upstreamRes.arrayBuffer();return res.send(Buffer.from(buffer))}catch{return res.status(500).send("Proxy error")}});app.get("/api/recommendations",async(req,res)=>{const seedTrackId=req.query.seedTrackId;const genre=req.query.genre;try{const recommended=await MusicService.getRecommendations(seedTrackId,genre);sendSuccess(res,recommended)}catch(err){sendError(res,"RECOMMENDATIONS_FAILED","Failed to fetch recommendations",500)}});app.get("/api/radio",async(req,res)=>{const seedType=req.query.seedType;const seedId=req.query.seedId;const seedTitle=req.query.seedTitle;if(!seedType||!seedId){return sendError(res,"INVALID_INPUT","seedType and seedId required",400)}try{const radioTracks=await RadioRecommendationService.generateRadio(seedType,seedId,seedTitle);sendSuccess(res,radioTracks)}catch(err){console.error("[Radio API] Error generating radio:",err);sendError(res,"RADIO_FAILED","Failed to generate radio station",500)}});app.post("/api/follow-artist",(req,res)=>{const artistId=req.body?.artistId;sendSuccess(res,{success:true,artistId})});app.post("/api/download-track",(req,res)=>{const trackId=req.body?.trackId;sendSuccess(res,{success:true,trackId})});app.get(["/api/canvas/search","/api/canvas"],async(req,res)=>{try{const title=req.query.title||"";const artist=req.query.artist||"";const trackId=req.query.trackId||req.query.id||"";const spotifyId=req.query.spotifyId||"";const spotifyUri=req.query.spotifyUri||req.query.uri||"";const isrc=req.query.isrc||"";const album=req.query.album||"";const duration=req.query.duration?Number(req.query.duration):void 0;if(!title&&!trackId&&!spotifyUri&&!spotifyId&&!isrc){return sendError(res,"MISSING_PARAMS","Title, trackId, spotifyId, isrc, or spotifyUri is required")}const result=await SpotifyCanvasService.getCanvasForTrack({title,artist,trackId,spotifyId,spotifyUri,isrc,album,duration});if(result){return sendSuccess(res,{requestedTrackId:result.requestedTrackId||result.trackId,canonicalSpotifyTrackId:result.canonicalSpotifyTrackId||result.canvasTrackId,canvasAssetId:result.canvasAssetId,canvasEntityUri:result.canvasEntityUri,canvasUrl:result.canvasUrl,videoUrl:result.canvasUrl,trackUri:result.trackUri,trackId:result.trackId,canvasTrackId:result.canvasTrackId,isrc:result.isrc,title:result.title||title,artist:result.artist||artist,album:result.album||album,artistUri:result.artistUri,canvasType:result.canvasType,trackMatched:result.trackMatched,canvasAssetMatched:result.canvasAssetMatched,verified:result.verified,verificationReason:result.verificationReason,status:result.status})}return sendError(res,"NOT_FOUND","Could not find a valid verified canvas MP4 video for this track",404)}catch(err){console.warn("[CanvasAPI] Error resolving canvas:",err?.message||err);return sendError(res,"SERVER_ERROR","Internal canvas resolution error",500)}});app.post("/api/share",async(req,res)=>{const{type,songId,targetId,title,artist,showTitle,publisher,artwork,album,duration,durationSec,lyrics,customImageBase64,tracks,isCollaborative,description}=req.body||{};const resolvedTargetId=targetId||songId||`item-${Date.now()}`;const resolvedTitle=title||"HeadPhonix";const resolvedArtist=artist||showTitle||publisher||"HeadPhonix";if(!type){return sendError(res,"INVALID_INPUT","Missing required share field: type",400)}try{const record=ShareService.createShare({type,targetId:resolvedTargetId,songId:resolvedTargetId,title:resolvedTitle,artist:resolvedArtist,showTitle,artwork,album,duration:duration||durationSec,durationSec:durationSec||duration,lyrics,customImageBase64,tracks,isCollaborative,description});sendSuccess(res,record)}catch(err){sendError(res,"SHARE_FAILED","Failed to generate share link",500)}});app.get("/api/share/:id",(req,res)=>{const record=ShareService.getShare(req.params.id);if(!record){return sendError(res,"NOT_FOUND","Share link not found",404)}sendSuccess(res,record)});app.get("/api/share/target/:type/:id",(req,res)=>{const record=ShareService.findShareByTarget(req.params.type,req.params.id);if(!record){return sendError(res,"NOT_FOUND","Share record not found",404)}sendSuccess(res,record)});app.get("/api/share/:id/image.png",(req,res)=>{const record=ShareService.getShare(req.params.id);if(!record||!record.customImageBase64){return sendError(res,"NOT_FOUND","Image not found",404)}const base64Data=record.customImageBase64.replace(/^data:image\/png;base64,/,"");const img=Buffer.from(base64Data,"base64");res.writeHead(200,{"Content-Type":"image/png","Content-Length":img.length,"Cache-Control":"public, max-age=86400"});res.end(img)});const takedownNotices=[];const securityReports=[];const LEGAL_DATA_DIR="/tmp/headphonix-data";const TAKEDOWN_FILE=path.join(LEGAL_DATA_DIR,"takedown-notices.json");const SECURITY_FILE=path.join(LEGAL_DATA_DIR,"security-reports.json");try{if(!fs.existsSync(LEGAL_DATA_DIR)){fs.mkdirSync(LEGAL_DATA_DIR,{recursive:true})}if(fs.existsSync(TAKEDOWN_FILE)){const raw=fs.readFileSync(TAKEDOWN_FILE,"utf-8");takedownNotices.push(...JSON.parse(raw))}if(fs.existsSync(SECURITY_FILE)){const raw=fs.readFileSync(SECURITY_FILE,"utf-8");securityReports.push(...JSON.parse(raw))}}catch(e){console.warn("[LegalAPI] Initializing in-memory fallback for notices:",e)}app.post("/api/legal/takedown",(req,res)=>{try{const{copyrightOwner,claimantName,claimantEmail,claimantPhone,claimantRole,workTitle,infringingWork,jurisdiction,goodFaithStatement,accuracyStatement,electronicSignature}=req.body||{};if(!copyrightOwner||!claimantName||!claimantEmail||!workTitle||!infringingWork||!electronicSignature){return sendError(res,"VALIDATION_ERROR","Missing mandatory DMCA notice fields. Please provide copyright owner, your name, contact email, original work description, infringing content identifier, and electronic signature.",400)}if(!goodFaithStatement||!accuracyStatement){return sendError(res,"DECLARATION_REQUIRED","Both the good-faith belief and accuracy/penalty-of-perjury statements must be confirmed.",400)}const ticketId=`DMCA-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*9e3+1e3)}`;const notice={ticketId,timestamp:new Date().toISOString(),status:"PENDING_REVIEW",ip:req.headers["x-forwarded-for"]||req.socket.remoteAddress||"unknown",userAgent:req.headers["user-agent"]||"unknown",copyrightOwner:String(copyrightOwner).trim(),claimantName:String(claimantName).trim(),claimantEmail:String(claimantEmail).trim(),claimantPhone:claimantPhone?String(claimantPhone).trim():void 0,claimantRole:claimantRole?String(claimantRole).trim():"Authorized Representative",workTitle:String(workTitle).trim(),infringingWork:String(infringingWork).trim(),jurisdiction:jurisdiction?String(jurisdiction).trim():"International",electronicSignature:String(electronicSignature).trim()};takedownNotices.push(notice);try{fs.writeFileSync(TAKEDOWN_FILE,JSON.stringify(takedownNotices,null,2))}catch(err){console.warn("[LegalAPI] Could not write takedown file to disk:",err)}console.log(`[LegalAPI] New DMCA takedown notice filed: ${ticketId} for work "${workTitle}" by "${claimantName}" <${claimantEmail}>`);return sendSuccess(res,{ticketId,receivedAt:notice.timestamp,status:"PENDING_REVIEW",message:"Notice received. HeadPhonix takes intellectual property seriously. Our compliance team investigates all notices within 24-48 business hours.",claimantEmail:notice.claimantEmail})}catch(err){console.error("[LegalAPI] Error processing takedown:",err);return sendError(res,"SERVER_ERROR","Failed to record takedown notice. Please try again or contact compliance.",500)}});app.post("/api/legal/security-report",(req,res)=>{try{const{reporterName,reporterEmail,reportType,severity,description,stepsToReproduce}=req.body||{};if(!reporterEmail||!description){return sendError(res,"VALIDATION_ERROR","Please provide a valid contact email and a description of the issue.",400)}const reportId=`SEC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*9e3+1e3)}`;const report={reportId,timestamp:new Date().toISOString(),status:"LOGGED",ip:req.headers["x-forwarded-for"]||req.socket.remoteAddress||"unknown",reporterName:reporterName?String(reporterName).trim():"Anonymous Researcher",reporterEmail:String(reporterEmail).trim(),reportType:reportType||"vulnerability",severity:severity||"medium",description:String(description).trim(),stepsToReproduce:stepsToReproduce?String(stepsToReproduce).trim():""};securityReports.push(report);try{fs.writeFileSync(SECURITY_FILE,JSON.stringify(securityReports,null,2))}catch(err){console.warn("[LegalAPI] Could not write security file to disk:",err)}console.log(`[LegalAPI] Security/Privacy report received: ${reportId} (${report.reportType}, ${report.severity}) from <${reporterEmail}>`);return sendSuccess(res,{reportId,receivedAt:report.timestamp,message:"Report received. Thank you for responsibly disclosing this finding to help keep HeadPhonix secure."})}catch(err){console.error("[LegalAPI] Error processing security report:",err);return sendError(res,"SERVER_ERROR","Failed to record report. Please try again.",500)}});app.get("/api/legal/status",(req,res)=>{return sendSuccess(res,{app:"HeadPhonix",version:"2.4.0",appType:"Client-side media aggregator & Web Audio synthesis interface",storageModel:"Local-first (localStorage, sessionStorage, IndexedDB for offline cache)",adSupported:false,thirdPartyAdTrackers:false,takedownChannel:"/api/legal/takedown",securityChannel:"/api/legal/security-report",effectiveDate:"2026-09-20",lastUpdatedDate:"2026-09-20"})});function escapeHtml(str){return String(str||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#x27;")}__name(escapeHtml,"escapeHtml");function sanitizeMediaUrl(urlStr){if(!urlStr||typeof urlStr!=="string")return"/pwa-512x512.png";if(urlStr.startsWith("/")&&!urlStr.startsWith("//")){return escapeHtml(urlStr)}try{const parsed=new URL(urlStr);if(parsed.protocol==="https:"||parsed.protocol==="http:"){return escapeHtml(parsed.href)}}catch{}return"/pwa-512x512.png"}__name(sanitizeMediaUrl,"sanitizeMediaUrl");const currentFilePath=typeof __filename!=="undefined"?__filename:"";const distDir=path.join(process.cwd(),"dist");const distIndexHtmlPath=path.join(distDir,"index.html");const isBundledBuild=currentFilePath.endsWith(".cjs")||currentFilePath.includes("/dist/");const isProduction=(process.env.NODE_ENV==="production"||isCloudRun||isBundledBuild)&&fs.existsSync(distIndexHtmlPath);async function startServer(){let vite;if(!isProduction){try{const{createServer}=await import("vite").then(s=>{const e="default";return s[e]&&typeof s[e]=="object"&&"__esModule"in s[e]?s[e]:s});vite=await createServer({server:{middlewareMode:true},appType:"spa"})}catch(err){console.warn("Vite dev server failed to initialize, falling back to static build:",err)}}app.get(["/dev-sw.js", "/dev-sw.js*", "/sw.js", "/sw.js*"], (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Service-Worker-Allowed", "/");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  return res.send(CLEAN_SW_SCRIPT);
});

const OFFICIAL_CANONICAL_ORIGIN = "https://headphonix.ai.studio";

app.get("/robots.txt", (_req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  const robotsPath = path.join(process.cwd(), "public", "robots.txt");
  if (fs.existsSync(robotsPath)) {
    return res.sendFile(robotsPath);
  }
  return res.send(
    "User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://headphonix.ai.studio/sitemap.xml\n"
  );
});

const STATIC_SITEMAP_PAGES: Array<{ path: string; title: string; description: string; changefreq: string; priority: string }> = [
  { path: "/", title: "Headphonix AI Studio – Hi-Fi Music Streaming & Web Audio Player", description: "Stream high-fidelity music, synchronized lyrics, collaborative playlists, and podcasts on Headphonix AI Studio.", changefreq: "daily", priority: "1.0" },
  { path: "/search", title: "Search Music, Artists & Albums – Headphonix AI Studio", description: "Search millions of songs, Indian and global artists, albums, playlists, and podcasts on Headphonix AI Studio.", changefreq: "daily", priority: "0.9" },
  { path: "/podcasts", title: "Podcasts & Video Episodes – Headphonix AI Studio", description: "Listen and watch full-length audio and video podcasts, trending shows, and episodes on Headphonix AI Studio.", changefreq: "daily", priority: "0.9" },
  { path: "/radio", title: "Live Music Radio Stations – Headphonix AI Studio", description: "Tune in to curated non-stop music radio stations tailored by mood, genre, and artist on Headphonix AI Studio.", changefreq: "daily", priority: "0.8" },
  { path: "/library", title: "Your Library & Playlists – Headphonix AI Studio", description: "Manage your liked tracks, saved albums, followed artists, and custom playlists on Headphonix AI Studio.", changefreq: "weekly", priority: "0.7" },
  { path: "/about", title: "About HeadPhonix – Headphonix AI Studio", description: "Learn about HeadPhonix, our high-fidelity Web Audio streaming engine, synchronized lyrics, and real-time Jam sessions.", changefreq: "monthly", priority: "0.7" },
  { path: "/support", title: "Features, Audio Engine & Support – Headphonix AI Studio", description: "Explore HeadPhonix features, 10-band Web Audio equalizer, offline downloads, and help documentation.", changefreq: "monthly", priority: "0.6" },
  { path: "/get-app", title: "HeadPhonix PWA & Mobile App – Headphonix AI Studio", description: "Install HeadPhonix as a fast Progressive Web App on Android, iOS, and Desktop.", changefreq: "monthly", priority: "0.7" },
  { path: "/terms", title: "Terms of Use – Headphonix AI Studio", description: "Read the Terms of Use governing access and usage of Headphonix AI Studio.", changefreq: "monthly", priority: "0.5" },
  { path: "/privacy", title: "Privacy Policy – Headphonix AI Studio", description: "Understand how HeadPhonix handles local-first storage, session data, and user privacy.", changefreq: "monthly", priority: "0.5" },
  { path: "/copyright", title: "Copyright & Takedown Policy – Headphonix AI Studio", description: "Review HeadPhonix intellectual property policies and DMCA compliance guidelines.", changefreq: "monthly", priority: "0.5" },
  { path: "/cookies", title: "Cookies & Local Storage – Headphonix AI Studio", description: "Details on localStorage, IndexedDB offline caching, and cookies used by Headphonix.", changefreq: "monthly", priority: "0.4" },
  { path: "/safety", title: "Safety & Privacy Center – Headphonix AI Studio", description: "Learn about safety standards, security protections, and privacy controls on Headphonix.", changefreq: "monthly", priority: "0.5" },
  { path: "/report-copyright", title: "Submit DMCA Notice – Headphonix AI Studio", description: "File an official DMCA or copyright takedown notice with HeadPhonix compliance.", changefreq: "monthly", priority: "0.4" },
  { path: "/security", title: "Security Disclosure – Headphonix AI Studio", description: "Responsibly report security or privacy vulnerabilities to the HeadPhonix team.", changefreq: "monthly", priority: "0.4" },
  { path: "/accessibility", title: "Accessibility Statement – Headphonix AI Studio", description: "HeadPhonix commitment to accessible music streaming and assistive navigation.", changefreq: "monthly", priority: "0.4" },
  { path: "/data-saving", title: "Playback & Offline Mode – Headphonix AI Studio", description: "Configure audio streaming quality, offline caching, and data-saving playback options.", changefreq: "monthly", priority: "0.4" },
  { path: "/third-party", title: "Third-Party Notices – Headphonix AI Studio", description: "Open-source licenses and third-party attributions used in Headphonix AI Studio.", changefreq: "monthly", priority: "0.4" },
];

let cachedDynamicSitemapXml = "";
let cachedDynamicSitemapTs = 0;

app.get("/sitemap.xml", async (_req, res) => {
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=900");
  const now = Date.now();
  if (cachedDynamicSitemapXml && now - cachedDynamicSitemapTs < 15 * 60 * 1000) {
    return res.send(cachedDynamicSitemapXml);
  }

  const today = new Date().toISOString().slice(0, 10);
  const urlEntries = new Map<string, { changefreq: string; priority: string }>();
  for (const page of STATIC_SITEMAP_PAGES) {
    urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}${page.path}`, {
      changefreq: page.changefreq,
      priority: page.priority,
    });
  }

  try {
    const [homeFeed, podcastFeed] = await Promise.all([
      Promise.race([MusicService.getHomeFeed(), new Promise<null>((r) => setTimeout(() => r(null), 3500))]),
      Promise.race([getPodcastDiscoveryFeed(), new Promise<null>((r) => setTimeout(() => r(null), 3500))]),
    ]);

    if (homeFeed && typeof homeFeed === "object") {
      const feedAny = homeFeed as any;
      const tracks = [
        ...(Array.isArray(feedAny.trending) ? feedAny.trending : []),
        ...(Array.isArray(feedAny.quickPicks) ? feedAny.quickPicks : []),
        ...(Array.isArray(feedAny.topHindi) ? feedAny.topHindi : []),
        ...(Array.isArray(feedAny.newReleases) ? feedAny.newReleases : []),
      ];
      for (const t of tracks.slice(0, 35)) {
        if (t?.id) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/song/${encodeURIComponent(String(t.id))}`, { changefreq: "weekly", priority: "0.8" });
        if (t?.artistId) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/artist/${encodeURIComponent(String(t.artistId))}`, { changefreq: "weekly", priority: "0.8" });
        if (t?.albumId) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/album/${encodeURIComponent(String(t.albumId))}`, { changefreq: "weekly", priority: "0.7" });
      }
      for (const pl of (Array.isArray(feedAny.playlists) ? feedAny.playlists : []).slice(0, 20)) {
        if (pl?.id) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/playlist/${encodeURIComponent(String(pl.id))}`, { changefreq: "weekly", priority: "0.8" });
      }
      for (const art of (Array.isArray(feedAny.artists) ? feedAny.artists : []).slice(0, 20)) {
        if (art?.id) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/artist/${encodeURIComponent(String(art.id))}`, { changefreq: "weekly", priority: "0.8" });
      }
      for (const alb of (Array.isArray(feedAny.albums) ? feedAny.albums : []).slice(0, 20)) {
        if (alb?.id) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/album/${encodeURIComponent(String(alb.id))}`, { changefreq: "weekly", priority: "0.7" });
      }
    }

    if (podcastFeed && typeof podcastFeed === "object") {
      const podAny = podcastFeed as any;
      const shows = [
        ...(Array.isArray(podAny.featuredShows) ? podAny.featuredShows : []),
        ...(Array.isArray(podAny.trendingShows) ? podAny.trendingShows : []),
      ];
      for (const s of shows.slice(0, 20)) {
        if (s?.id) urlEntries.set(`${OFFICIAL_CANONICAL_ORIGIN}/podcast/${encodeURIComponent(String(s.id))}`, { changefreq: "weekly", priority: "0.8" });
      }
    }
  } catch {}

  const xmlItems = Array.from(urlEntries.entries())
    .map(
      ([loc, meta]) =>
        `  <url>\n    <loc>${escapeHtml(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${meta.changefreq}</changefreq>\n    <priority>${meta.priority}</priority>\n  </url>`
    )
    .join("\n");

  cachedDynamicSitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>\n`;
  cachedDynamicSitemapTs = now;
  return res.send(cachedDynamicSitemapXml);
});

app.get("/googled230a9e0851ef06d.html", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  const rootVerificationPath = path.join(process.cwd(), "public", "googled230a9e0851ef06d.html");
  if (fs.existsSync(rootVerificationPath)) {
    return res.sendFile(rootVerificationPath);
  }
  return res.status(200).send("google-site-verification: googled230a9e0851ef06d.html");
});

app.get("/sw.js.disabled", (req, res) => {res.setHeader("Content-Type","application/javascript; charset=utf-8");res.setHeader("Service-Worker-Allowed","/");res.setHeader("Cache-Control","no-cache, no-store, must-revalidate, max-age=0");res.setHeader("Pragma","no-cache");res.setHeader("Expires","0");const swPath=path.join(process.cwd(),"public","sw.js");if(fs.existsSync(swPath)){return res.sendFile(swPath)}const distSwPath=path.join(process.cwd(),"dist","sw.js");if(fs.existsSync(distSwPath)){return res.sendFile(distSwPath)}res.status(404).set("Content-Type","text/plain").send("Service Worker not found")});app.get(["/workbox-*.js","/assets/workbox-*.js"],(req,res)=>{const fileName=path.basename(req.path);const distPath=path.join(process.cwd(),"dist",fileName);if(fs.existsSync(distPath)){res.setHeader("Content-Type","application/javascript; charset=utf-8");res.setHeader("Cache-Control","public, max-age=31536000, immutable");return res.sendFile(distPath)}const distAssetsPath=path.join(process.cwd(),"dist","assets",fileName);if(fs.existsSync(distAssetsPath)){res.setHeader("Content-Type","application/javascript; charset=utf-8");res.setHeader("Cache-Control","public, max-age=31536000, immutable");return res.sendFile(distAssetsPath)}res.status(404).set("Content-Type","text/plain").send("Workbox script not found")});function isGoogleBot(ua){if(!ua)return false;return/googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|apis-google|storebot-google|google-read-aloud|duplexweb-google/i.test(ua)}__name(isGoogleBot,"isGoogleBot");function isSocialCrawler(ua){if(!ua)return false;return/whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|discordbot|slackbot|linkedinbot|applebot|pinterest|googlebot|bingbot/i.test(ua)}__name(isSocialCrawler,"isSocialCrawler");async function serveDynamicOgHtml(req,res,next,recordOverride){try{const userAgent=req.headers["user-agent"]||"";const googleBotFlag=isGoogleBot(userAgent);let type=req.params.type||"track";let targetId=req.params.id||"";if(!targetId){if(req.query.playlist){type="playlist";targetId=String(req.query.playlist)}else if(req.query.episode){type="podcast";targetId=String(req.query.episode)}else if(req.query.track){type="track";targetId=String(req.query.track)}else if(req.query.blend||req.query.jam){type="playlist";targetId=String(req.query.blend||req.query.jam)}else if(req.path.startsWith("/playlist/")){type="playlist";targetId=decodeURIComponent(req.path.slice("/playlist/".length).split("/")[0]||"")}else if(req.path.startsWith("/song/")||req.path.startsWith("/track/")){type="track";targetId=decodeURIComponent(req.path.replace(/^\/(?:song|track)\//,"").split("/")[0]||"")}else if(req.path.startsWith("/podcast/")){type="podcast";targetId=decodeURIComponent(req.path.slice("/podcast/".length).split("/")[0]||"")}}let record=recordOverride||ShareService.getShare(targetId)||ShareService.findShareByTarget(type,targetId);if(!record){if(type==="playlist"&&targetId){try{const pl=await MusicService.getPlaylist(targetId);if(pl){record={shareId:targetId,type:"playlist",targetId,title:pl.title||"Playlist",artwork:pl.coverImage||pl.tracks?.[0]?.images?.large||pl.tracks?.[0]?.image||"/spotiz-premium-headphone-512.png",description:`Listen to playlist "${pl.title}" with ${pl.tracks?.length||0} tracks on Headphonix AI Studio.`,generatedAt:Date.now()}}}catch{}}else if(type==="track"&&targetId){try{const tr=await MusicService.getTrack(targetId);if(tr){record={shareId:targetId,type:"track",targetId,title:tr.title,artist:tr.artist,artwork:tr.images?.large||tr.image||"/spotiz-premium-headphone-512.png",description:`Listen to "${tr.title}" by ${tr.artist} on Headphonix AI Studio.`,generatedAt:Date.now()}}}catch{}}}let html="";if(vite){html=fs.readFileSync(path.join(process.cwd(),"index.html"),"utf-8");html=await vite.transformIndexHtml(req.originalUrl,html)}else if(fs.existsSync(distIndexHtmlPath)){html=fs.readFileSync(distIndexHtmlPath,"utf-8")}else{html=fs.readFileSync(path.join(process.cwd(),"index.html"),"utf-8")}const staticRouteMeta=STATIC_SITEMAP_PAGES.find((p)=>p.path===req.path);const fallbackTitle=staticRouteMeta?.title||(req.path.startsWith("/artist/")?"Artist Profile – Headphonix AI Studio":req.path.startsWith("/album/")?"Album – Headphonix AI Studio":req.path.startsWith("/podcast/")?"Podcast Show – Headphonix AI Studio":"Headphonix AI Studio – Hi-Fi Music Streaming & Web Audio Player");const fallbackDesc=staticRouteMeta?.description||"Stream high-fidelity music, synchronized lyrics, collaborative playlists, and podcasts on Headphonix AI Studio at https://headphonix.ai.studio.";const title=record?record.type==="podcast"?`${record.title} • ${record.showTitle||"Podcast"} on Headphonix AI Studio`:record.type==="playlist"?`${record.title} • Playlist on Headphonix AI Studio`:`${record.title} — ${record.artist||"Headphonix AI Studio"}`:fallbackTitle;const description=record?.description||(record?`Listen to "${record.title}" on Headphonix AI Studio at https://headphonix.ai.studio.`:fallbackDesc);let rawArtwork=record?.artwork||"/spotiz-premium-headphone-512.png";if(record?.customImageBase64){rawArtwork=`${OFFICIAL_CANONICAL_ORIGIN}/api/share/${record.shareId}/image.png`}else if(rawArtwork.startsWith("/")){rawArtwork=`${OFFICIAL_CANONICAL_ORIGIN}${rawArtwork}`}const artworkUrl=escapeHtml(rawArtwork);const safeTitle=escapeHtml(title);const safeDescription=escapeHtml(description);const cleanPath=req.path==="/"||!req.path?"/":req.path;const canonicalUrl=escapeHtml(`${OFFICIAL_CANONICAL_ORIGIN}${cleanPath}`);const ogType=record?(type==="playlist"?"music.playlist":type==="podcast"?"video.episode":"music.song"):"website";const redirectScript=req.path.startsWith("/share/")&&!isSocialCrawler(userAgent)?`<script>(function(){var t="${record?record.type:type}";var id="${record?(record.targetId||record.shareId):targetId}";var q=(t==="podcast"||t==="episode")?"episode":(t==="playlist"?"playlist":"track");if(id){window.location.replace("/?"+q+"="+encodeURIComponent(id));}})();</script>`:"";const googleBotScript=googleBotFlag?`<script>window.__HEADPHONIX_IS_GOOGLEBOT__=true;</script>`:"";const ogTags=`
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDescription}" />
  <link rel="canonical" href="${canonicalUrl}" />
  <meta property="og:site_name" content="Headphonix AI Studio" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDescription}" />
  <meta property="og:image" content="${artworkUrl}" />
  <meta property="og:image:secure_url" content="${artworkUrl}" />
  <meta property="og:image:width" content="512" />
  <meta property="og:image:height" content="512" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@HeadphonixAI" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDescription}" />
  <meta name="twitter:image" content="${artworkUrl}" />
  ${googleBotScript}
  ${redirectScript}
`;html=html.replace(/<title>[^<]*<\/title>/i,"");html=html.replace(/<link\s+rel=["']canonical["'][^>]*>/gi,"");html=html.replace(/<meta\s+name=["']description["'][^>]*>/gi,"");html=html.replace(/<meta\s+property=["']og:[^"']+["'][^>]*>/gi,"");html=html.replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>/gi,"");html=html.replace("</head>",`${ogTags}\n</head>`);if(googleBotFlag){const navLinksHtml=STATIC_SITEMAP_PAGES.map((p)=>`<a href="${escapeHtml(p.path)}">${escapeHtml(p.title.split(" – ")[0])}</a>`).join(" | ");html=html.replace("</body>",`<nav id="googlebot-crawl-nav" aria-label="HeadPhonix Navigation" style="padding:16px;font-size:12px;color:#d4d4d4;"><h1>${safeTitle}</h1><p>${safeDescription}</p><div>${navLinksHtml}</div></nav>\n</body>`)}return res.status(200).set({"Content-Type":"text/html","Cache-Control":"no-cache, no-store, must-revalidate"}).end(html)}catch(e){next(e)}}__name(serveDynamicOgHtml,"serveDynamicOgHtml");app.get("/share/:type/:id",(req,res,next)=>serveDynamicOgHtml(req,res,next));app.use(async(req,res,next)=>{const ua=req.headers["user-agent"]||"";if(isGoogleBot(ua)&&req.method==="GET"&&!req.path.startsWith("/@")&&!req.path.startsWith("/api/")&&!req.path.startsWith("/assets/")&&!req.path.startsWith("/src/")&&!req.path.startsWith("/node_modules/")&&!/\.[a-z0-9]{2,12}$/i.test(req.path)){return serveDynamicOgHtml(req,res,next)}if(isSocialCrawler(ua)){if(req.query.playlist||req.query.episode||req.query.track||req.query.blend||req.query.jam||req.path.startsWith("/playlist/")||req.path.startsWith("/episode/")||req.path.startsWith("/podcast/")||req.path.startsWith("/track/")){return serveDynamicOgHtml(req,res,next)}}next()});if(vite){app.use(vite.middlewares)}else{app.use(express.static(distDir,{setHeaders:__name((res,filePath)=>{if(filePath.endsWith(".html"))res.setHeader("Cache-Control","no-cache, no-store, must-revalidate")},"setHeaders")}));app.get("*",(req,res)=>{res.setHeader("Cache-Control","no-cache, no-store, must-revalidate");const htmlToSend=fs.existsSync(distIndexHtmlPath)?distIndexHtmlPath:path.join(process.cwd(),"index.html");res.sendFile(htmlToSend)})}app.listen(PORT,"0.0.0.0",()=>{console.log(`HeadPhonix Audio Server running on http://0.0.0.0:${PORT}`)})}__name(startServer,"startServer");startServer();
