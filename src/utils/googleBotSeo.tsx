import React, { useEffect, useState } from "react";

const SEARCH_CRAWLER_UA_RE =
  /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|apis-google|storebot-google|google-read-aloud|duplexweb-google|bingbot|adidxbot|bingpreview|msnbot|duckduckbot|duckduckgo|bravebot|applebot|slurp|yandexbot|baiduspider|ecosia|qwantify|seznambot|ia_archiver|facebot|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot/i;

export function isGoogleBotClient(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as any).__HEADPHONIX_IS_GOOGLEBOT__ === true) return true;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return SEARCH_CRAWLER_UA_RE.test(ua);
}

const INFO_PAGE_SLUGS = new Set([
  "about",
  "terms",
  "privacy",
  "copyright",
  "cookies",
  "safety",
  "support",
  "accessibility",
  "third-party",
  "data-saving",
  "security",
  "report-copyright",
  "get-app",
]);

export function resolveInitialViewFromUrl(
  pathname?: string,
  search?: string
): Record<string, any> | null {
  if (typeof window === "undefined") return null;
  const rawPath = (pathname ?? window.location.pathname ?? "/").replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(search ?? window.location.search ?? "");

  if (rawPath.startsWith("/share/")) {
    const parts = rawPath.split("/");
    if (parts.length >= 4 && parts[2] && parts[3]) {
      return { type: "share-landing", shareType: parts[2], shareId: parts[3] };
    }
  }

  const blendParam = params.get("blend");
  if (blendParam) {
    return { type: "blend-invite", blendId: blendParam };
  }

  if (rawPath === "/search") {
    return { type: "search", initialQuery: params.get("q") || "" };
  }
  if (rawPath === "/library") {
    return { type: "library" };
  }
  if (rawPath === "/radio") {
    return { type: "radio" };
  }
  if (rawPath === "/podcasts") {
    return { type: "home" };
  }

  const singleSlug = rawPath.startsWith("/") ? rawPath.slice(1) : rawPath;
  if (INFO_PAGE_SLUGS.has(singleSlug)) {
    return { type: "info", pageId: singleSlug };
  }
  if (rawPath.startsWith("/info/")) {
    const pageId = decodeURIComponent(rawPath.slice("/info/".length).split("/")[0] || "");
    if (pageId) return { type: "info", pageId };
  }

  if (rawPath.startsWith("/artist/")) {
    const artistId = decodeURIComponent(rawPath.slice("/artist/".length).split("/")[0] || "");
    if (artistId) return { type: "artist", artistId };
  }
  if (rawPath.startsWith("/album/")) {
    const albumId = decodeURIComponent(rawPath.slice("/album/".length).split("/")[0] || "");
    if (albumId) return { type: "album", albumId };
  }
  if (rawPath.startsWith("/playlist/")) {
    const playlistId = decodeURIComponent(rawPath.slice("/playlist/".length).split("/")[0] || "");
    if (playlistId) return { type: "playlist", playlistId };
  }
  if (rawPath.startsWith("/podcast/")) {
    const showId = decodeURIComponent(rawPath.slice("/podcast/".length).split("/")[0] || "");
    if (showId) return { type: "podcast-show", showId };
  }
  if (rawPath.startsWith("/episode/")) {
    const episodeId = decodeURIComponent(rawPath.slice("/episode/".length).split("/")[0] || "");
    if (episodeId) return { type: "podcast-episode", episodeId };
  }

  const qParam = params.get("q");
  if (qParam && !params.get("track") && !params.get("song")) {
    return { type: "search", initialQuery: qParam };
  }
  const artistParam = params.get("artist");
  if (artistParam) return { type: "artist", artistId: artistParam };
  const albumParam = params.get("album");
  if (albumParam) return { type: "album", albumId: albumParam };
  const playlistParam = params.get("playlist");
  if (playlistParam) return { type: "playlist", playlistId: playlistParam };
  const podcastParam = params.get("podcast") || params.get("show");
  if (podcastParam) return { type: "podcast-show", showId: podcastParam };
  const episodeParam = params.get("episode");
  if (episodeParam) return { type: "podcast-episode", episodeId: episodeParam };

  return null;
}

if (typeof window !== "undefined") {
  (window as any).__spotizResolveInitialView = resolveInitialViewFromUrl;
}

interface CrawlLinkItem {
  href: string;
  label: string;
}

const STATIC_CRAWL_PAGES: CrawlLinkItem[] = [
  { href: "/", label: "Headphonix – Official Free Music & Song App" },
  { href: "/search", label: "Search Songs, Artists & Albums on Headphonix Music" },
  { href: "/podcasts", label: "Headphonix Podcasts & Video Episodes" },
  { href: "/radio", label: "Headphonix Live Music Radio Stations" },
  { href: "/library", label: "Your Headphonix Music Library & Playlists" },
  { href: "/about", label: "About Headphonix Music & Song App" },
  { href: "/support", label: "Headphonix Features & Phonic Studio Audio DSP" },
  { href: "/get-app", label: "Install Headphonix Music & Song App (PWA)" },
  { href: "/terms", label: "Terms of Use" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/copyright", label: "Copyright & Takedown Policy" },
  { href: "/cookies", label: "Cookies & Local Storage" },
  { href: "/safety", label: "Safety & Privacy Center" },
  { href: "/report-copyright", label: "Submit DMCA Notice" },
  { href: "/security", label: "Security Disclosure" },
  { href: "/accessibility", label: "Accessibility Statement" },
  { href: "/data-saving", label: "Playback & Offline Mode" },
  { href: "/third-party", label: "Third-Party Notices" },
];

export const GoogleBotCrawlDirectory: React.FC = () => {
  const isBot = isGoogleBotClient();
  const [dynamicLinks, setDynamicLinks] = useState<CrawlLinkItem[]>([]);

  useEffect(() => {
    if (!isBot) return;
    let cancelled = false;

    const loadLinks = async () => {
      const collected: CrawlLinkItem[] = [];
      const seen = new Set<string>();
      const pushLink = (href: string, label: string) => {
        if (!href || seen.has(href)) return;
        seen.add(href);
        collected.push({ href, label: label || href });
      };

      try {
        const homeRes = await fetch("/api/home").then((r) => r.json()).catch(() => null);
        const home = homeRes?.data;
        if (home) {
          const trackLists = [
            ...(Array.isArray(home.trending) ? home.trending : []),
            ...(Array.isArray(home.quickPicks) ? home.quickPicks : []),
            ...(Array.isArray(home.topHindi) ? home.topHindi : []),
            ...(Array.isArray(home.newReleases) ? home.newReleases : []),
          ];
          for (const t of trackLists.slice(0, 30)) {
            if (t?.id) {
              pushLink(
                `/song/${encodeURIComponent(String(t.id))}`,
                `${t.title || "Track"} - ${t.artist || "HeadPhonix"}`
              );
            }
            if (t?.artistId) {
              pushLink(
                `/artist/${encodeURIComponent(String(t.artistId))}`,
                `${t.artist || "Artist"} on HeadPhonix`
              );
            }
            if (t?.albumId) {
              pushLink(
                `/album/${encodeURIComponent(String(t.albumId))}`,
                `${t.album || t.title || "Album"}`
              );
            }
          }
          for (const pl of (Array.isArray(home.playlists) ? home.playlists : []).slice(0, 20)) {
            if (pl?.id) {
              pushLink(
                `/playlist/${encodeURIComponent(String(pl.id))}`,
                `${pl.title || "Playlist"}`
              );
            }
          }
          for (const art of (Array.isArray(home.artists) ? home.artists : []).slice(0, 20)) {
            if (art?.id) {
              pushLink(
                `/artist/${encodeURIComponent(String(art.id))}`,
                `${art.name || "Artist"}`
              );
            }
          }
          for (const alb of (Array.isArray(home.albums) ? home.albums : []).slice(0, 20)) {
            if (alb?.id) {
              pushLink(
                `/album/${encodeURIComponent(String(alb.id))}`,
                `${alb.title || "Album"}`
              );
            }
          }
        }
      } catch {}

      try {
        const podRes = await fetch("/api/podcasts/discover").then((r) => r.json()).catch(() => null);
        const pod = podRes?.data;
        if (pod) {
          const shows = [
            ...(Array.isArray(pod.featuredShows) ? pod.featuredShows : []),
            ...(Array.isArray(pod.trendingShows) ? pod.trendingShows : []),
          ];
          for (const s of shows.slice(0, 15)) {
            if (s?.id) {
              pushLink(`/podcast/${encodeURIComponent(String(s.id))}`, `${s.title || "Podcast"}`);
            }
          }
        }
      } catch {}

      if (!cancelled) {
        setDynamicLinks(collected);
      }
    };

    void loadLinks();
    return () => {
      cancelled = true;
    };
  }, [isBot]);

  // Render strictly NOTHING for normal human visitors
  if (!isBot) {
    return null;
  }

  return (
    <nav
      aria-label="HeadPhonix Crawl Directory"
      data-googlebot-directory="true"
      className="w-full max-w-6xl mx-auto px-6 py-8 border-t border-white/10 text-neutral-300 text-xs space-y-4"
    >
      <div>
        <h1 className="text-base font-bold text-white mb-1">
          Headphonix – Free Music &amp; Song App | Ad-Free Hi-Fi Music Player
        </h1>
        <p className="text-xs text-neutral-400 mb-3">
          Headphonix (Headphonix Music) is an ad-free music and song streaming app with 320kbps Hi-Fi audio, real-time synced lyrics, Ambient StandBy Mode, Spotify/Apple Music/YouTube playlist importer, Phonic Studio 10-band EQ, and podcasts.
        </p>
        <h2 className="text-sm font-bold text-white mb-2">
          Headphonix Music &amp; Song App – Official Pages &amp; Sections
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {STATIC_CRAWL_PAGES.map((item) => (
            <li key={item.href}>
              <a href={item.href} className="text-neutral-300 underline hover:text-white">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </div>

      {dynamicLinks.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-white mb-2">
            Featured Songs, Artists, Albums, Playlists &amp; Podcasts
          </h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {dynamicLinks.map((item) => (
              <li key={item.href}>
                <a href={item.href} className="text-neutral-300 underline hover:text-white">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  );
};
