import "./utils/networkSecurityShield";
import "./utils/seoCanonicalManager";
import { GoogleBotCrawlDirectory } from "./utils/googleBotSeo";
import * as searchRanker from "./utils/searchRanker";
import "./utils/searchAccelerator";
import { mountPlaylistFolderCover } from "./components/PlaylistFolderCover";
import { hydratePersonalizedHomeOnBoot, refreshPersonalizedHomeInBackground } from "./utils/onboardingPersonalizer";
if (typeof window !== "undefined") {
  Object.defineProperty(window, "__spotizSearchRanker", { value: searchRanker, enumerable: false, configurable: true });
  Object.defineProperty(window, "__mountPlaylistFolderCover", { value: mountPlaylistFolderCover, enumerable: false, configurable: true });
  try {
    hydratePersonalizedHomeOnBoot();
  } catch {}
  setTimeout(() => {
    try {
      refreshPersonalizedHomeInBackground();
    } catch {}
  }, 1500);
}

// Force clear stale or plaintext client-side caches on new build
if (typeof window !== "undefined") {
  try {
    const CURRENT_CLIENT_BUILD = "v9.3.0-personalized-onboarding";
    const lastBuild = localStorage.getItem("spotiz_client_build");
    const rawV10 = localStorage.getItem("spotiz_instant_stream_cache_v10");
    if (rawV10 && !rawV10.startsWith("HPX3$")) {
      localStorage.removeItem("spotiz_instant_stream_cache_v10");
    }
    if (lastBuild !== CURRENT_CLIENT_BUILD) {
      localStorage.setItem("spotiz_client_build", CURRENT_CLIENT_BUILD);
      localStorage.removeItem("spotiz_home_feed");
      localStorage.removeItem("spotiz_instant_stream_cache_v10");
      localStorage.removeItem("spotiz_instant_stream_cache_v9");
      localStorage.removeItem("spotiz_instant_stream_cache_v8");
      localStorage.removeItem("spotiz_instant_stream_cache_v7");
      localStorage.removeItem("spotiz_instant_stream_cache_v6");
      localStorage.removeItem("spotiz_instant_stream_cache_v5");
      localStorage.removeItem("spotiz_instant_stream_cache_v4");
      localStorage.removeItem("spotiz_instant_stream_cache_v3");
      localStorage.removeItem("spotiz_instant_stream_cache_v2");
      localStorage.removeItem("spotify_instant_stream_cache");
      localStorage.setItem("spotiz_tablet_player_open", "true");
      if ("__spotizSearchCache" in window) {
        (window as any).__spotizSearchCache = new Map();
      }
      if ("__instantStreamCacheV3" in window && (window as any).__instantStreamCacheV3 instanceof Map) {
        (window as any).__instantStreamCacheV3.clear();
      }
      if ("caches" in window) {
        caches.keys().then((keys) => {
          keys.forEach((k) => caches.delete(k));
        });
      }
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => { r.unregister(); r.update(); });
        });
      }
    }
  } catch (e) {}
}

import "./utils/spotifyHlsEngine";
import { EchoAmbientModeHost } from "./components/EchoAmbientMode";
import { HeadPhonixIntro } from "./components/HeadPhonixIntro";
import { HeadPhonixEnhancerSuite } from "./components/HeadPhonixEnhancerSuite";
import { HeadPhonixPodcastExperience } from "./components/HeadPhonixPodcastExperience";
import { HeadPhonixAudiobookExperience } from "./components/HeadPhonixAudiobookExperience";
import { DubLanguageOverlay } from "./components/DubLanguageOverlay";
import "./bundle/index-Bfvfzxe6.js";
import "./bundle/index-M2dOfOkA.css";
import "./styles/liquid-glass.css";
import "./styles/lyrics.css";
import "./index.css";

import "./utils/playlistCrossfader";
import { MobileHeroCarousel } from "./components/MobileHeroCarousel";
import { DesktopEnhancer } from "./components/DesktopEnhancer";
import { GuestSystemManager } from "./components/GuestSystemManager";
import { LegalSuiteManager } from "./components/LegalSuite";
import SkeletonManager from "./components/SkeletonManager";
import { ReloadPrompt } from "./components/ReloadPrompt";
import { ArtworkSwipeHandler } from "./components/ArtworkSwipeHandler";
import { HeadPhonixShareModal } from "./components/HeadPhonixShareModal";
import { AmbientBackgroundManager } from "./components/AmbientBackgroundManager";
import { HeadPhonixWeeklyRecap } from "./components/HeadPhonixWeeklyRecap";
import React from "react";
import { createRoot } from "react-dom/client";

if (typeof window !== "undefined") {
  const dismissSplash = () => {
    const splash = document.getElementById("spotiz-splash-screen");
    if (splash) {
      splash.style.transition = "opacity 0.3s ease-out";
      splash.style.opacity = "0";
      setTimeout(() => {
        if (splash && splash.parentNode) {
          splash.parentNode.removeChild(splash);
        }
      }, 300);
    }
  };
  if (document.readyState === "complete") {
    setTimeout(dismissSplash, 100);
  } else {
    window.addEventListener("DOMContentLoaded", () => setTimeout(dismissSplash, 100));
    window.addEventListener("load", () => setTimeout(dismissSplash, 100));
  }
}

const mountEnhancers = () => {
  let container = document.getElementById("enhancers-root");
  if (!container) {
    container = document.createElement("div");
    container.id = "enhancers-root";
    document.body.appendChild(container);
  }
  createRoot(container).render(
    <>
      <AmbientBackgroundManager />
      <EchoAmbientModeHost />
      <HeadPhonixIntro />
      <MobileHeroCarousel />
      <DesktopEnhancer />
      <GuestSystemManager />
      <LegalSuiteManager />
      <SkeletonManager />
      <ReloadPrompt />
      <ArtworkSwipeHandler />
      <HeadPhonixShareModal />
      <HeadPhonixEnhancerSuite />
      <HeadPhonixPodcastExperience />
      <HeadPhonixAudiobookExperience />
      <DubLanguageOverlay />
      <HeadPhonixWeeklyRecap />
      <GoogleBotCrawlDirectory />
    </>
  );
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountEnhancers);
} else {
  mountEnhancers();
}
