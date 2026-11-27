// HeadPhonix DRM & Anti-Inspection Network Security Shield (v3.2 Hardened)
// Protects against DevTools Network inspection, Copy-as-cURL replay, Chrome Extension hooks,
// Object.getOwnPropertyNames/Reflect.ownKeys scanners, PerformanceResourceTiming leaks, and LocalStorage inspection.
// Leaves the audio playback engine (<audio> / WebAudio) 100% untouched for zero playback latency.

const HPX_SHARED_SECRET = "HPX3_DRM_9f4a8c21e0b37d14_3b7e19c4a820f5d1_SHIELD_2026";

function deriveKeyBytes(secret: string, nonce: string): Uint8Array {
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

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function hpxEncryptString(plainText: string, nonce?: string): { nonce: string; payload: string; sig: string } {
  const n =
    nonce ||
    randomHexId(24);
  const key = deriveKeyBytes(HPX_SHARED_SECRET, n);
  const encoder = new TextEncoder();
  const data = encoder.encode(plainText);
  const cipher = new Uint8Array(data.length);
  let rolling = key[0];
  for (let i = 0; i < data.length; i++) {
    const k = key[i & 63];
    const b = data[i] ^ k ^ ((i * 17 + rolling) & 0xff);
    cipher[i] = b;
    rolling = (rolling + b + k) & 0xff;
  }
  const payload = bytesToBase64Url(cipher);
  const sig = computeSignature(n, payload);
  return { nonce: n, payload, sig };
}

export function hpxDecryptString(nonce: string, payloadB64Url: string): string {
  const key = deriveKeyBytes(HPX_SHARED_SECRET, nonce);
  const cipher = base64UrlToBytes(payloadB64Url);
  const plain = new Uint8Array(cipher.length);
  let rolling = key[0];
  for (let i = 0; i < cipher.length; i++) {
    const k = key[i & 63];
    const b = cipher[i];
    plain[i] = b ^ k ^ ((i * 17 + rolling) & 0xff);
    rolling = (rolling + b + k) & 0xff;
  }
  const decoder = new TextDecoder();
  return decoder.decode(plain);
}

export function computeSignature(nonce: string, payload: string): string {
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

// LocalStorage encryption helpers for stream caches
export function encryptLocalCache(rawJson: string): string {
  try {
    const { nonce, payload } = hpxEncryptString(rawJson);
    return `HPX3$${nonce}$${payload}`;
  } catch {
    return rawJson;
  }
}

export function decryptLocalCache(stored: string | null): string | null {
  if (!stored) return null;
  if (!stored.startsWith("HPX3$")) return stored;
  try {
    const parts = stored.split("$");
    if (parts.length !== 3) return null;
    return hpxDecryptString(parts[1], parts[2]);
  } catch {
    return null;
  }
}

// Determine whether an /api/* path is a JSON metadata/resolution request that should be tunneled
function shouldTunnelApiPath(pathnameAndQuery: string): boolean {
  if (!pathnameAndQuery.startsWith("/api/")) return false;
  const excludedPrefixes = [
    "/api/lossless/",
    "/api/spotify/widevine",
    "/api/spotify/hls/",
    "/api/session/events",
    "/api/audio-download",
    "/api/playback/stream?",
    "/api/image-proxy",
  ];
  for (const prefix of excludedPrefixes) {
    if (pathnameAndQuery.startsWith(prefix)) return false;
  }
  if (
    pathnameAndQuery.includes("/thumbnail") &&
    !pathnameAndQuery.includes("format=json")
  ) {
    return false;
  }
  if (/\/api\/(?:v1\/)?track\/[^/]+\/stream(?:\?|$)/.test(pathnameAndQuery)) {
    return false;
  }
  if (/\/api\/audiobooks\/[^/]+\/stream(?:\?|$)/.test(pathnameAndQuery)) {
    return false;
  }
  if (/\/api\/share\/[^/]+\/image\.png/.test(pathnameAndQuery)) {
    return false;
  }
  return true;
}

function randomHexId(len = 24): string {
  const arr = new Uint8Array(Math.ceil(len / 2));
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, len);
}

export function installNetworkSecurityShield(): void {
  if (typeof window === "undefined") return;
  const win = window as any;
  if (win.__hpxSecurityShieldInstalled) return;
  Object.defineProperty(win, "__hpxSecurityShieldInstalled", {
    value: true,
    enumerable: false,
    configurable: false,
    writable: false,
  });

  // 1. Intercept and Lock window.fetch against Chrome Extension tampering
  const nativeFetch = window.fetch.bind(window);
  const shieldedFetch = async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    try {
      let urlStr = "";
      if (typeof input === "string") {
        urlStr = input;
      } else if (input instanceof URL) {
        urlStr = input.toString();
      } else if (input && typeof (input as Request).url === "string") {
        urlStr = (input as Request).url;
      }

      let relativePath = "";
      if (urlStr.startsWith("/api/")) {
        relativePath = urlStr;
      } else if (urlStr.startsWith(window.location.origin + "/api/")) {
        relativePath = urlStr.slice(window.location.origin.length);
      }

      if (relativePath && shouldTunnelApiPath(relativePath)) {
        const method = (
          init?.method ||
          (typeof input === "object" && "method" in input ? (input as Request).method : "GET") ||
          "GET"
        ).toUpperCase();

        let bodyStr: string | null = null;
        if (init?.body !== undefined && init?.body !== null) {
          if (typeof init.body === "string") {
            bodyStr = init.body;
          } else {
            try {
              bodyStr = JSON.stringify(init.body);
            } catch {
              bodyStr = null;
            }
          }
        }

        const forwardedHeaders: Record<string, string> = {};
        const rawHeaders = init?.headers;
        if (rawHeaders) {
          if (rawHeaders instanceof Headers) {
            rawHeaders.forEach((v, k) => {
              forwardedHeaders[k] = v;
            });
          } else if (Array.isArray(rawHeaders)) {
            for (const [k, v] of rawHeaders) forwardedHeaders[k] = v;
          } else if (typeof rawHeaders === "object") {
            Object.assign(forwardedHeaders, rawHeaders);
          }
        }

        const envelope = JSON.stringify({
          u: relativePath,
          m: method,
          b: bodyStr,
          h: forwardedHeaders,
          ts: Date.now(),
        });

        const encryptedReq = hpxEncryptString(envelope);
        const opaqueRoute = `/_hpx/edge/v3/${randomHexId(24)}`;

        const tunneledInit: RequestInit = {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-HPX-Nonce": encryptedReq.nonce,
            "X-HPX-Sig": encryptedReq.sig,
          },
          body: JSON.stringify({
            _f: "HPX3_REQ",
            _n: encryptedReq.nonce,
            _p: encryptedReq.payload,
            _s: encryptedReq.sig,
          }),
          signal: init?.signal,
          credentials: init?.credentials,
        };

        const rawRes = await nativeFetch(opaqueRoute, tunneledInit);
        try {
          if (typeof performance !== "undefined" && performance.clearResourceTimings) {
            performance.clearResourceTimings();
          }
        } catch {}

        if (!rawRes.ok) {
          return nativeFetch(input, init);
        }

        const resClone = rawRes.clone();
        try {
          const json = await rawRes.json();
          if (json && json._drm === "HPX3_DRM_FRAME" && typeof json._p === "string" && typeof json._n === "string") {
            const decryptedText = hpxDecryptString(json._n, json._p);
            const innerStatus = typeof json._st === "number" ? json._st : rawRes.status;
            return new Response(decryptedText, {
              status: innerStatus,
              statusText: rawRes.statusText,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
              },
            });
          }
          return resClone;
        } catch {
          return nativeFetch(input, init);
        }
      }
    } catch {
      // Fallback to native fetch if URL parsing fails
    }

    return nativeFetch(input, init);
  };

  // Mask fetch.toString() as native code and freeze window.fetch so Chrome Extensions cannot overwrite it
  try {
    Object.defineProperty(shieldedFetch, "toString", {
      value: () => "function fetch() { [native code] }",
      enumerable: false,
      configurable: false,
      writable: false,
    });
    Object.defineProperty(window, "fetch", {
      value: shieldedFetch,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  } catch {
    window.fetch = shieldedFetch;
  }

  // 2. Cloak internal window globals from Chrome Extension property scanners (Object.getOwnPropertyNames / Reflect.ownKeys)
  const hiddenPropPattern = /^__(?:spotiz|instantStreamCache|hpx|mountPlaylistFolderCover)/;
  try {
    const origGetOwnPropNames = Object.getOwnPropertyNames.bind(Object);
    Object.getOwnPropertyNames = function (obj: any): string[] {
      const names = origGetOwnPropNames(obj);
      if (obj === window) {
        return names.filter((n) => !hiddenPropPattern.test(n));
      }
      return names;
    };
    if (typeof Reflect !== "undefined" && Reflect.ownKeys) {
      const origOwnKeys = Reflect.ownKeys.bind(Reflect);
      Reflect.ownKeys = function (target: any): (string | symbol)[] {
        const keys = origOwnKeys(target);
        if (target === window) {
          return keys.filter((k) => typeof k !== "string" || !hiddenPropPattern.test(k));
        }
        return keys;
      };
    }
  } catch {}

  // 3. Sanitize PerformanceResourceTiming API so Chrome Extensions cannot scrape network URLs via performance.getEntries()
  try {
    if (typeof performance !== "undefined") {
      const isSensitiveResource = (name: string) =>
        /\/api\/|\/_hpx\/|saavncdn\.com|monochrome\.st|jiosaavn|spclient\.wg\.spotify/i.test(name);

      if (typeof performance.getEntriesByType === "function") {
        const origByType = performance.getEntriesByType.bind(performance);
        performance.getEntriesByType = function (type: string): PerformanceEntryList {
          const entries = origByType(type);
          if (type === "resource") {
            return entries.filter((e) => !isSensitiveResource(e.name));
          }
          return entries;
        };
      }
      if (typeof performance.getEntries === "function") {
        const origGetEntries = performance.getEntries.bind(performance);
        performance.getEntries = function (): PerformanceEntryList {
          return origGetEntries().filter((e) => !isSensitiveResource(e.name));
        };
      }
      setInterval(() => {
        try {
          performance.clearResourceTimings?.();
        } catch {}
      }, 2000);
    }
  } catch {}

  // 4. Sanitize Console output so no internal stream URLs, CDN domains, or API endpoints leak in Console
  const sensitivePattern = /saavncdn\.com|monochrome\.st|jiosaavn|\/api\/playback|\/api\/v1\/|\/api\/search|streamUrl|directSourceUrl|fallbackUrls|echo_320kbps/i;
  const wrapConsole = (origFn: (...args: any[]) => void) => {
    return (...args: any[]) => {
      try {
        for (const arg of args) {
          if (typeof arg === "string" && sensitivePattern.test(arg)) return;
          if (arg && typeof arg === "object") {
            const s = JSON.stringify(arg);
            if (sensitivePattern.test(s)) return;
          }
        }
      } catch {}
      origFn.apply(console, args);
    };
  };

  try {
    console.log = wrapConsole(console.log);
    console.info = wrapConsole(console.info);
    console.debug = wrapConsole(console.debug);
    console.warn = wrapConsole(console.warn);
  } catch {}

  // 5. Anti-Inspect Keyboard & ContextMenu Deterrence
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      const key = (e.key || "").toUpperCase();
      const isF12 = key === "F12" || e.keyCode === 123;
      const isDevToolsCombo =
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (key === "I" || key === "J" || key === "C");
      const isMacAltCombo =
        e.metaKey && e.altKey && (key === "I" || key === "J" || key === "C" || key === "U");
      const isViewSource = (e.ctrlKey || e.metaKey) && !e.shiftKey && key === "U";

      if (isF12 || isDevToolsCombo || isMacAltCombo || isViewSource) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    },
    true
  );

  window.addEventListener(
    "contextmenu",
    (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
    },
    false
  );
}

installNetworkSecurityShield();
