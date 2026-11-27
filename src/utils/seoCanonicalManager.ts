// src/utils/seoCanonicalManager.ts
// Enforces official canonical URL (https://headphonix.ai.studio/) and brand metadata across all client-side views

export const OFFICIAL_BRAND_NAME = "Headphonix";
export const OFFICIAL_CANONICAL_ORIGIN = "https://headphonix.ai.studio";
export const OFFICIAL_HOMEPAGE_URL = "https://headphonix.ai.studio/";
export const OFFICIAL_DEFAULT_TITLE =
  "Headphonix – Free Music & Song App | Ad-Free Hi-Fi Music Player";
export const OFFICIAL_DEFAULT_DESCRIPTION =
  "Headphonix is an ad-free music and song app to stream high-fidelity songs, synced lyrics, playlists, and podcasts online for free on Headphonix Music.";
export const OFFICIAL_DEFAULT_KEYWORDS =
  "Headphonix, Headphonix music, Headphonix song app, Headphonix app, Headphonix music player, Headphonix songs, Headphonix online music, ad-free music app, free song streaming app, Headphonix AI Studio";
export const OFFICIAL_LOGO_URL =
  "https://headphonix.ai.studio/spotiz-premium-headphone-512.png";

export function computeCanonicalUrl(pathname?: string): string {
  const rawPath =
    (pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/")) ||
    "/";
  const normalizedPath = rawPath === "/" ? "/" : rawPath.replace(/\/+$/, "");
  return `${OFFICIAL_CANONICAL_ORIGIN}${normalizedPath}`;
}

function getRouteSpecificSeo(pathname: string): {
  title: string;
  description: string;
} {
  const clean = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  if (clean === "/search") {
    return {
      title: "Search Songs, Artists & Playlists – Headphonix Music & Song App",
      description:
        "Search and stream millions of ad-free songs, artists, albums, and playlists in 320kbps Hi-Fi audio on the Headphonix music and song app.",
    };
  }
  if (clean === "/podcasts") {
    return {
      title: "Podcasts & Video Episodes – Headphonix Music & Song App",
      description:
        "Listen to and watch top podcasts, creator shows, and episodes ad-free on Headphonix Music.",
    };
  }
  if (clean === "/radio") {
    return {
      title: "Live Music Radio Stations – Headphonix Music & Song App",
      description:
        "Tune in to non-stop ad-free live music radio stations and curated genre mixes on the Headphonix song app.",
    };
  }
  if (clean === "/library") {
    return {
      title: "Your Music Library & Playlists – Headphonix Song App",
      description:
        "Access your saved songs, custom playlists, offline downloads, and imported Spotify, Apple Music, and YouTube playlists on Headphonix.",
    };
  }
  if (clean === "/about") {
    return {
      title: "About Headphonix – Official Ad-Free Music & Song App",
      description:
        "Learn about Headphonix Music, the ad-free Hi-Fi music and song streaming app with synced lyrics, Phonic Studio DSP, and Ambient StandBy Mode.",
    };
  }
  if (clean === "/get-app") {
    return {
      title: "Download & Install Headphonix App – Free Music & Song App",
      description:
        "Install the official Headphonix music and song app (PWA) on Android, iOS, Windows, Mac, and tablets for ad-free Hi-Fi streaming and offline playback.",
    };
  }
  return {
    title: OFFICIAL_DEFAULT_TITLE,
    description: OFFICIAL_DEFAULT_DESCRIPTION,
  };
}

export function enforceCanonicalSeoMetadata(): void {
  if (typeof document === "undefined") return;

  const rawPath =
    (typeof window !== "undefined" ? window.location.pathname : "/") || "/";
  const canonicalUrl = computeCanonicalUrl(rawPath);
  const { title, description } = getRouteSpecificSeo(rawPath);

  if (
    !document.title ||
    document.title.includes("Headphonix AI Studio") ||
    rawPath === "/"
  ) {
    document.title = title;
  }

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

  // 2. Meta & Open Graph Tags
  const setMeta = (
    selector: string,
    attrName: "name" | "property",
    attrVal: string,
    content: string
  ) => {
    let el = document.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute("content", content);
  };

  setMeta('meta[name="description"]', "name", "description", description);
  setMeta(
    'meta[name="keywords"]',
    "name",
    "keywords",
    OFFICIAL_DEFAULT_KEYWORDS
  );
  setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
  setMeta(
    'meta[property="og:site_name"]',
    "property",
    "og:site_name",
    OFFICIAL_BRAND_NAME
  );
  setMeta('meta[property="og:title"]', "property", "og:title", title);
  setMeta(
    'meta[property="og:description"]',
    "property",
    "og:description",
    description
  );
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", title);
  setMeta(
    'meta[name="twitter:description"]',
    "name",
    "twitter:description",
    description
  );
  setMeta(
    'meta[name="application-name"]',
    "name",
    "application-name",
    OFFICIAL_BRAND_NAME
  );
  setMeta(
    'meta[name="apple-mobile-web-app-title"]',
    "name",
    "apple-mobile-web-app-title",
    OFFICIAL_BRAND_NAME
  );

  // Purge any accidental obsolete domain references in image tags
  const metaImages = document.querySelectorAll(
    'meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"]'
  );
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

