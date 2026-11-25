// src/utils/seoCanonicalManager.ts
// Enforces official canonical URL (https://headphonix.ai.studio/) and brand metadata across all client-side views

export const OFFICIAL_BRAND_NAME = "Headphonix AI Studio";
export const OFFICIAL_CANONICAL_ORIGIN = "https://headphonix.ai.studio";
export const OFFICIAL_HOMEPAGE_URL = "https://headphonix.ai.studio/";
export const OFFICIAL_DEFAULT_TITLE = "Headphonix AI Studio – Hi-Fi Music Streaming & Web Audio Player";
export const OFFICIAL_DEFAULT_DESCRIPTION =
  "Stream high-fidelity music, synchronized lyrics, collaborative playlists, and podcasts on Headphonix AI Studio at https://headphonix.ai.studio.";
export const OFFICIAL_LOGO_URL = "https://headphonix.ai.studio/spotiz-premium-headphone-512.png";

export function computeCanonicalUrl(pathname?: string): string {
  const rawPath = (pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/")) || "/";
  const normalizedPath = rawPath === "/" ? "/" : rawPath.replace(/\/+$/, "");
  return `${OFFICIAL_CANONICAL_ORIGIN}${normalizedPath}`;
}

export function enforceCanonicalSeoMetadata(): void {
  if (typeof document === "undefined") return;

  const canonicalUrl = computeCanonicalUrl();

  // 1. Canonical Link Tag (Ensure single, authoritative tag)
  const existingCanonicals = document.querySelectorAll('link[rel="canonical"]');
  if (existingCanonicals.length === 0) {
    const link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    link.setAttribute("href", canonicalUrl);
    document.head.appendChild(link);
  } else {
    existingCanonicals[0].setAttribute("href", canonicalUrl);
    for (let i = 1; i < existingCanonicals.length; i++) {
      existingCanonicals[i].parentNode?.removeChild(existingCanonicals[i]);
    }
  }

  // 2. Open Graph URL & Site Name
  const setMeta = (selector: string, attrName: "name" | "property", attrVal: string, content: string) => {
    let el = document.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute("content", content);
  };

  setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
  setMeta('meta[property="og:site_name"]', "property", "og:site_name", OFFICIAL_BRAND_NAME);
  setMeta('meta[name="application-name"]', "name", "application-name", OFFICIAL_BRAND_NAME);
  setMeta('meta[name="apple-mobile-web-app-title"]', "name", "apple-mobile-web-app-title", OFFICIAL_BRAND_NAME);

  // Purge any accidental obsolete domain references in image tags
  const metaImages = document.querySelectorAll('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"]');
  metaImages.forEach((imgMeta) => {
    const val = imgMeta.getAttribute("content") || "";
    if (val.includes("spotify2.ai.studio") || val.includes("headphonix.com")) {
      imgMeta.setAttribute("content", OFFICIAL_LOGO_URL);
    }
  });
}

if (typeof window !== "undefined") {
  enforceCanonicalSeoMetadata();
  window.addEventListener("popstate", enforceCanonicalSeoMetadata);
  window.addEventListener("spotiz:navigate", enforceCanonicalSeoMetadata);
  window.addEventListener("spotiz:viewchange", enforceCanonicalSeoMetadata);
}
