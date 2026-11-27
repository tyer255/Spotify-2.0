// src/utils/MobileHeroCarousel.tsx
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import CoolSlideGallery, { CoolSlideGallerySlide } from "@/components/lightswind/cool-slide-gallery";
import { getStoredPersonalizedHome } from "../utils/onboardingPersonalizer";

interface SongSlideItem extends CoolSlideGallerySlide {
  id: string;
  trackData: {
    id: string;
    title: string;
    artist: string;
    album: string;
    duration: number;
    images: {
      small: string;
      medium: string;
      large: string;
    };
    provider: string;
    playbackAvailability: boolean;
    streamUrl?: string;
    mimeType?: string;
    explicit?: boolean;
    color?: string;
    spotifyId: string;
    spotifyUri?: string;
  };
}

const AURA_V1_BASE = "/api/v1";

const SONG_SLIDES: SongSlideItem[] = [
  {
    id: "hero-apna-bana-le",
    src: "https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-500x500.jpg",
    alt: "Apna Bana Le by Arijit Singh, Sachin-Jigar",
    title: "Apna Bana Le",
    subtitle: "Arijit Singh, Sachin-Jigar • Bhediya",
    badge: "Romantic",
    trackData: {
      id: "trk-qZtKBMZ_",
      title: 'Apna Bana Le (From "Bhediya")',
      artist: "Sachin-Jigar, Arijit Singh",
      album: "Bhediya",
      duration: 261,
      streamUrl: "https://aac.saavncdn.com/815/483a6e118e8108cbb3e5cd8701674f32_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-150x150.jpg",
        medium: "https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-500x500.jpg",
        large: "https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#204858",
      spotifyId: "trk-qZtKBMZ_",
    },
  },
  {
    id: "hero-tauba-tauba",
    src: "https://c.saavncdn.com/992/Bad-Newz-Hindi-2024-20250730113701-500x500.jpg",
    alt: "Tauba Tauba by Karan Aujla",
    title: "Tauba Tauba",
    subtitle: "Karan Aujla • Bad Newz",
    badge: "Trending",
    trackData: {
      id: "trk-CVeqCCYc",
      title: 'Tauba Tauba (From "Bad Newz")',
      artist: "Karan Aujla",
      album: "Bad Newz",
      duration: 207,
      streamUrl: "https://aac.saavncdn.com/992/5d44da8bc1d78fb72d18b701d758fd1f_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/992/Bad-Newz-Hindi-2024-20250730113701-150x150.jpg",
        medium: "https://c.saavncdn.com/992/Bad-Newz-Hindi-2024-20250730113701-500x500.jpg",
        large: "https://c.saavncdn.com/992/Bad-Newz-Hindi-2024-20250730113701-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#24819E",
      spotifyId: "trk-CVeqCCYc",
    },
  },
  {
    id: "hero-jo-tum-mere-ho",
    src: "https://c.saavncdn.com/401/Jo-Tum-Mere-Ho-Hindi-2024-20240731053953-500x500.jpg",
    alt: "Jo Tum Mere Ho by Anuv Jain",
    title: "Jo Tum Mere Ho",
    subtitle: "Anuv Jain",
    badge: "Featured",
    trackData: {
      id: "trk-zND_RkED",
      title: "Jo Tum Mere Ho",
      artist: "Anuv Jain",
      album: "Jo Tum Mere Ho",
      duration: 252,
      streamUrl: "https://aac.saavncdn.com/401/1e4444c13f76ac543c19b01d7ea0423a_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/401/Jo-Tum-Mere-Ho-Hindi-2024-20240731053953-150x150.jpg",
        medium: "https://c.saavncdn.com/401/Jo-Tum-Mere-Ho-Hindi-2024-20240731053953-500x500.jpg",
        large: "https://c.saavncdn.com/401/Jo-Tum-Mere-Ho-Hindi-2024-20240731053953-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#202848",
      spotifyId: "trk-zND_RkED",
    },
  },
  {
    id: "hero-chaleya",
    src: "https://c.saavncdn.com/047/Jawan-Hindi-2023-20230921190854-500x500.jpg",
    alt: "Chaleya from Jawan",
    title: "Chaleya",
    subtitle: "Arijit Singh, Shilpa Rao • Jawan",
    badge: "Top Hit",
    trackData: {
      id: "trk-faloMmjX",
      title: "Chaleya",
      artist: "Anirudh Ravichander, Arijit Singh, Shilpa Rao",
      album: "Jawan",
      duration: 200,
      streamUrl: "https://aac.saavncdn.com/047/d1366530468931703ac909e82a3ee788_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/047/Jawan-Hindi-2023-20230921190854-150x150.jpg",
        medium: "https://c.saavncdn.com/047/Jawan-Hindi-2023-20230921190854-500x500.jpg",
        large: "https://c.saavncdn.com/047/Jawan-Hindi-2023-20230921190854-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#782818",
      spotifyId: "trk-faloMmjX",
    },
  },
  {
    id: "hero-husn",
    src: "https://c.saavncdn.com/436/Husn-Hindi-2023-20231129054140-500x500.jpg",
    alt: "Husn by Anuv Jain",
    title: "Husn",
    subtitle: "Anuv Jain",
    badge: "Viral",
    trackData: {
      id: "trk-X0zxHHfs",
      title: "Husn",
      artist: "Anuv Jain",
      album: "Husn",
      duration: 217,
      streamUrl: "https://aac.saavncdn.com/436/13795b7aa2e87393366162b9e6a6fe88_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/436/Husn-Hindi-2023-20231129054140-150x150.jpg",
        medium: "https://c.saavncdn.com/436/Husn-Hindi-2023-20231129054140-500x500.jpg",
        large: "https://c.saavncdn.com/436/Husn-Hindi-2023-20231129054140-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#303038",
      spotifyId: "trk-X0zxHHfs",
    },
  },
  {
    id: "hero-kesariya",
    src: "https://c.saavncdn.com/191/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-500x500.jpg",
    alt: "Kesariya from Brahmāstra",
    title: "Kesariya",
    subtitle: "Arijit Singh, Pritam • Brahmāstra",
    badge: "Romantic",
    trackData: {
      id: "trk-EbFWakDs",
      title: 'Kesariya (From "Brahmastra")',
      artist: "Pritam, Arijit Singh, Amitabh Bhattacharya",
      album: 'Kesariya (From "Brahmastra")',
      duration: 268,
      streamUrl: "https://aac.saavncdn.com/191/0c353932c6bb495fe0e6e885c42a7367_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/191/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-150x150.jpg",
        medium: "https://c.saavncdn.com/191/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-500x500.jpg",
        large: "https://c.saavncdn.com/191/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#884818",
      spotifyId: "trk-EbFWakDs",
    },
  },
  {
    id: "hero-satranga",
    src: "https://c.saavncdn.com/092/ANIMAL-Hindi-2023-20260724191152-500x500.jpg",
    alt: "Satranga by Arijit Singh",
    title: "Satranga",
    subtitle: "Arijit Singh, Shreyas Puranik • Animal",
    badge: "Chartbuster",
    trackData: {
      id: "trk-4mHUvJ4u",
      title: "Satranga",
      artist: "Arijit Singh, Shreyas Puranik, Siddharth-Garima",
      album: "Animal",
      duration: 271,
      streamUrl: "https://aac.saavncdn.com/092/86b1368e104225e0bfbc69cda4ab8580_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/092/ANIMAL-Hindi-2023-20260724191152-150x150.jpg",
        medium: "https://c.saavncdn.com/092/ANIMAL-Hindi-2023-20260724191152-500x500.jpg",
        large: "https://c.saavncdn.com/092/ANIMAL-Hindi-2023-20260724191152-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#183850",
      spotifyId: "trk-4mHUvJ4u",
    },
  },
  {
    id: "hero-finding-her",
    src: "https://c.saavncdn.com/067/Finding-Her-Hindi-2025-20250104190643-500x500.jpg",
    alt: "Finding Her by Kushagra",
    title: "Finding Her",
    subtitle: "Kushagra, Saaheal",
    badge: "Indie Pop",
    trackData: {
      id: "trk-QbnFCsec",
      title: "Finding Her",
      artist: "Kushagra, Saaheal",
      album: "Finding Her",
      duration: 207,
      streamUrl: "https://aac.saavncdn.com/067/0ad6e1af9474894530c703b4ffcf44e1_320.mp4",
      mimeType: "audio/mp4",
      images: {
        small: "https://c.saavncdn.com/067/Finding-Her-Hindi-2025-20250104190643-150x150.jpg",
        medium: "https://c.saavncdn.com/067/Finding-Her-Hindi-2025-20250104190643-500x500.jpg",
        large: "https://c.saavncdn.com/067/Finding-Her-Hindi-2025-20250104190643-500x500.jpg",
      },
      provider: "echo_320kbps_saavn",
      playbackAvailability: true,
      explicit: false,
      color: "#284048",
      spotifyId: "trk-QbnFCsec",
    },
  },
];

export const MobileHeroCarousel: React.FC = () => {
  const [containerNode, setContainerNode] = useState<HTMLElement | null>(null);
  const [currentPlayingId, setCurrentPlayingId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1024
  );

  useEffect(() => {
    let resizeTimer: number | null = null;
    const handleResize = () => {
      if (resizeTimer) cancelAnimationFrame(resizeTimer);
      resizeTimer = requestAnimationFrame(() => {
        setWindowWidth(window.innerWidth);
      });
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => {
      window.removeEventListener("resize", handleResize);
      if (resizeTimer) cancelAnimationFrame(resizeTimer);
    };
  }, []);

  const [personalRev, setPersonalRev] = useState(0);
  const [galleryMountKey, setGalleryMountKey] = useState(0);

  // Sync audio playback state and personalized onboarding updates
  useEffect(() => {
    const syncPlaybackState = () => {
      try {
        const pCtx = (window as any).__spotizPlayerContext;
        const currentTrack = (window as any).__currentHeadPhonixTrack || pCtx?.track;
        if (currentTrack?.id) {
          setCurrentPlayingId(currentTrack.id);
        }
        const audio = document.querySelector("audio");
        if (audio) {
          setIsPlaying(!audio.paused);
        } else if (pCtx?.isPlaying !== undefined) {
          setIsPlaying(pCtx.isPlaying);
        }
      } catch {}
    };

    const onPersonalUpdate = () => {
      setPersonalRev((r) => r + 1);
    };

    const onIntroReveal = () => {
      setPersonalRev((r) => r + 1);
      setGalleryMountKey((k) => k + 1);
    };

    syncPlaybackState();
    const interval = setInterval(syncPlaybackState, 500);
    window.addEventListener("spotiz:play", syncPlaybackState);
    window.addEventListener("spotiz:pause", syncPlaybackState);
    window.addEventListener("headphonix:onboarding-completed", onPersonalUpdate);
    window.addEventListener("headphonix:personalized-home-updated", onPersonalUpdate);
    window.addEventListener("headphonix:intro-completed", onIntroReveal);
    return () => {
      clearInterval(interval);
      window.removeEventListener("spotiz:play", syncPlaybackState);
      window.removeEventListener("spotiz:pause", syncPlaybackState);
      window.removeEventListener("headphonix:onboarding-completed", onPersonalUpdate);
      window.removeEventListener("headphonix:personalized-home-updated", onPersonalUpdate);
      window.removeEventListener("headphonix:intro-completed", onIntroReveal);
    };
  }, []);

  const activeSongSlides: SongSlideItem[] = useMemo(() => {
    const bundle = getStoredPersonalizedHome();
    const heroTracks = bundle?.heroTracks;
    if (Array.isArray(heroTracks) && heroTracks.length >= 3) {
      const mapped: SongSlideItem[] = [];
      for (let i = 0; i < heroTracks.length && mapped.length < 8; i++) {
        const t = heroTracks[i];
        const img = t?.images?.large || t?.images?.medium || t?.images?.small || "";
        if (!t?.id || !t?.title || !img) continue;
        mapped.push({
          id: `hero-personal-${t.id}`,
          src: img,
          alt: `${t.title} by ${t.artist || "Artist"}`,
          title: t.title,
          subtitle: t.album && t.album !== t.title ? `${t.artist || "Artist"} • ${t.album}` : (t.artist || "HeadPhonix"),
          badge: i === 0 ? "For You" : i === heroTracks.length - 1 ? "Trending" : "Picked",
          trackData: {
            ...t,
            images: {
              small: t.images?.small || img,
              medium: t.images?.medium || img,
              large: t.images?.large || img,
            },
            provider: t.provider || "echo_innertube",
            playbackAvailability: true,
            spotifyId: t.spotifyId || t.id,
          },
        });
      }
      if (mapped.length >= 3) return mapped;
    }
    return SONG_SLIDES;
  }, [personalRev]);

  const slidesSignature = useMemo(
    () => activeSongSlides.map((s) => s.id).join("|"),
    [activeSongSlides]
  );

  // Direct React host registration + DOM scan to mount #spotiz-mobile-hero-root reliably on very first entry
  useEffect(() => {
    let mounted = true;
    const isHomeActive = () => {
      try {
        if ((window as any).__spotizHomeTab === "podcasts" || (window as any).__spotizHomeTab === "audiobooks") {
          return false;
        }
        const podcastsContainer = document.getElementById("spotiz-native-podcasts-container");
        const audiobooksContainer = document.getElementById("spotiz-native-audiobooks-container");
        if (podcastsContainer || audiobooksContainer) {
          return false;
        }

        // Always trust live React router state first (never let stale pre-reload history.state hide Home!)
        const currentView = (window as any).__spotizCurrentView;
        if (currentView && typeof currentView.type === "string") {
          if (currentView.type !== "home") {
            return false;
          }
        } else {
          // Only consult history.state when router state isn't initialized yet AND verify DOM wrapper
          const firstChild = document.querySelector("#root main > div:first-child");
          if (
            firstChild &&
            (firstChild.classList.contains("hidden") || (firstChild as HTMLElement).style.display === "none")
          ) {
            return false;
          }
          const state = window.history.state;
          if (!firstChild && state && typeof state.viewKey === "string" && state.viewKey !== "home") {
            return false;
          }
        }
      } catch {}

      const firstChild = document.querySelector("#root main > div:first-child");
      if (
        firstChild &&
        (firstChild.classList.contains("hidden") || (firstChild as HTMLElement).style.display === "none")
      ) {
        return false;
      }
      return true;
    };

    const attachHost = (el: HTMLElement | null) => {
      if (!mounted) return;
      if (!el || !el.isConnected) {
        setContainerNode((prev) => (prev && !prev.isConnected ? null : prev));
        return;
      }
      if (!isHomeActive()) {
        el.style.display = "none";
        return;
      }
      el.style.display = "block";
      setContainerNode((prev) => (prev === el ? prev : el));
    };

    const scan = () => {
      if (!mounted) return;
      const appMain = document.querySelector("#root main");
      const registeredHost = (window as any).__spotizHeroHostEl as HTMLElement | null;
      const heroRoot =
        (registeredHost && registeredHost.isConnected ? registeredHost : null) ||
        (appMain
          ? (appMain.querySelector("#spotiz-mobile-hero-root") as HTMLElement | null)
          : (document.getElementById("spotiz-mobile-hero-root") as HTMLElement | null));
      const homeActive = isHomeActive();

      if (!homeActive) {
        if (heroRoot) heroRoot.style.display = "none";
        return;
      }

      if (heroRoot && heroRoot.isConnected) {
        heroRoot.style.display = "block";
        setContainerNode((prev) => (prev === heroRoot ? prev : heroRoot));
        return;
      }

      // Fallback: if React hasn't rendered #spotiz-mobile-hero-root yet (e.g. home skeleton), keep searching cleanly
      const homeContainer = document.querySelector("#root main > div:first-child");
      if (!homeContainer) {
        setContainerNode((prev) => (prev && !prev.isConnected ? null : prev));
        return;
      }

      const homeButtons = homeContainer.querySelectorAll("button");
      let allFilterBtn: HTMLButtonElement | null = null;
      for (let i = 0; i < homeButtons.length; i++) {
        if (homeButtons[i].textContent?.trim() === "All") {
          allFilterBtn = homeButtons[i];
          break;
        }
      }
      const filterRow = allFilterBtn
        ? allFilterBtn.closest(".sticky") || allFilterBtn.parentElement
        : null;

      if (filterRow && filterRow.parentElement) {
        let newHeroRoot = document.getElementById("spotiz-mobile-hero-root");
        if (!newHeroRoot || !newHeroRoot.isConnected) {
          newHeroRoot = document.createElement("div");
          newHeroRoot.id = "spotiz-mobile-hero-root";
          newHeroRoot.className = "w-full pt-1 mb-2 relative z-10 block";
          filterRow.parentElement.insertBefore(newHeroRoot, filterRow.nextSibling);
        }
        newHeroRoot.style.display = "block";
        setContainerNode((prev) => (prev === newHeroRoot ? prev : newHeroRoot));
      } else {
        setContainerNode((prev) => (prev && !prev.isConnected ? null : prev));
      }
    };

    // Expose direct synchronous ref callback for $re's #spotiz-mobile-hero-root node
    (window as any).__spotizRegisterHeroHost = (el: HTMLElement | null) => {
      (window as any).__spotizHeroHostEl = el;
      attachHost(el);
    };

    scan();
    const onNavChange = () => {
      scan();
      requestAnimationFrame(scan);
      window.setTimeout(scan, 120);
    };

    window.addEventListener("popstate", onNavChange);
    window.addEventListener("spotiz:navigate", onNavChange);
    window.addEventListener("spotiz:viewchange", onNavChange);
    window.addEventListener("spotiz:view-updated", onNavChange);
    window.addEventListener("spotiz:home-tab-change", onNavChange);
    window.addEventListener("headphonix:onboarding-completed", onNavChange);
    window.addEventListener("headphonix:intro-completed", onNavChange);
    window.addEventListener("headphonix:personalized-home-updated", onNavChange);

    // Observe #root so any Home mount/skeleton replacement is ALWAYS detected immediately
    const observeTarget = document.getElementById("root") || document.body;
    let observer: MutationObserver | null = null;
    if (observeTarget) {
      observer = new MutationObserver(() => scan());
      observer.observe(observeTarget, {
        childList: true,
        subtree: true,
      });
    }

    const interval = setInterval(scan, 650);
    return () => {
      mounted = false;
      clearInterval(interval);
      delete (window as any).__spotizRegisterHeroHost;
      window.removeEventListener("popstate", onNavChange);
      window.removeEventListener("spotiz:navigate", onNavChange);
      window.removeEventListener("spotiz:viewchange", onNavChange);
      window.removeEventListener("spotiz:view-updated", onNavChange);
      window.removeEventListener("spotiz:home-tab-change", onNavChange);
      window.removeEventListener("headphonix:onboarding-completed", onNavChange);
      window.removeEventListener("headphonix:intro-completed", onNavChange);
      window.removeEventListener("headphonix:personalized-home-updated", onNavChange);
      if (observer) observer.disconnect();
    };
  }, []);

  const handlePlaySong = useCallback(
    (slide: SongSlideItem) => {
      if (!slide || !slide.trackData) return;
      const win = window as any;
      const allQueue = activeSongSlides.map((s) => s.trackData);
      const livePlayingId =
        win.__currentHeadPhonixTrack?.id ||
        win.__spotizPlayerContext?.track?.id ||
        currentPlayingId;

      if (livePlayingId === slide.trackData.id) {
        const audio = document.querySelector("audio");
        if (audio) {
          if (audio.paused) {
            audio.play().catch(() => {});
          } else {
            audio.pause();
          }
        } else if (win.__spotizPlayerContext?.togglePlay) {
          win.__spotizPlayerContext.togglePlay();
        }
        return;
      }

      setCurrentPlayingId(slide.trackData.id);
      if (typeof win.__spotizPlayTrack === "function") {
        win.__spotizPlayTrack(slide.trackData, allQueue);
      } else if (win.__spotizPlayerContext?.playTrack) {
        win.__spotizPlayerContext.playTrack(slide.trackData, allQueue);
      }
    },
    [currentPlayingId, activeSongSlides]
  );

  const [hostWidth, setHostWidth] = useState<number>(0);

  useEffect(() => {
    if (!containerNode) return;
    const measure = () => {
      const w = containerNode.clientWidth || containerNode.getBoundingClientRect().width || 0;
      if (w > 0) setHostWidth(Math.round(w));
    };
    measure();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measure());
      ro.observe(containerNode);
    }
    window.addEventListener("resize", measure, { passive: true });
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [containerNode]);

  // Responsive card sizing based on actual main column width (adapts smoothly on mobile, tablet split-view, and desktop)
  const { responsiveCardWidth, responsiveCardHeight, responsiveGap, containerHeight } = useMemo(() => {
    const effectiveWidth = hostWidth > 120 ? hostWidth : windowWidth;

    if (effectiveWidth < 400) {
      const w = Math.min(310, Math.max(236, effectiveWidth - 36));
      const h = Math.round(w * 1.14);
      return {
        responsiveCardWidth: w,
        responsiveCardHeight: h,
        responsiveGap: 5.2,
        containerHeight: `${h + 92}px`,
      };
    }
    if (effectiveWidth < 580) {
      // Tablet split-screen (with right Now Playing panel open) or large phone
      const w = Math.min(316, Math.max(256, Math.round(effectiveWidth * 0.68)));
      const h = Math.round(w * 1.1);
      const gap = Math.max(4.8, Math.min(6.6, Number(((effectiveWidth - w) / 26).toFixed(2))));
      return {
        responsiveCardWidth: w,
        responsiveCardHeight: h,
        responsiveGap: gap,
        containerHeight: `${h + 94}px`,
      };
    }
    if (effectiveWidth < 760) {
      return {
        responsiveCardWidth: 330,
        responsiveCardHeight: 380,
        responsiveGap: 7.2,
        containerHeight: "486px",
      };
    }
    return {
      responsiveCardWidth: 360,
      responsiveCardHeight: 420,
      responsiveGap: 8,
      containerHeight: "550px",
    };
  }, [hostWidth, windowWidth]);

  // Enrich song slides with current playback state
  const slidesWithState: CoolSlideGallerySlide[] = useMemo(() => {
    return activeSongSlides.map((item) => {
      const isCurrent = currentPlayingId === item.trackData.id;
      return {
        ...item,
        isCurrent,
        isPlaying: isCurrent && isPlaying,
        onPlay: () => handlePlaySong(item),
      };
    });
  }, [activeSongSlides, currentPlayingId, isPlaying, handlePlaySong]);

  if (!containerNode || !containerNode.isConnected) return null;

  return createPortal(
    <div
      className="w-full flex items-center justify-center relative overflow-hidden rounded-2xl md:rounded-3xl"
      style={{
        height: containerHeight,
        minHeight: containerHeight,
      }}
    >
      <CoolSlideGallery
        key={`hero-${galleryMountKey}-${slidesSignature ? "ok" : "def"}`}
        slides={slidesWithState}
        cardWidth={responsiveCardWidth}
        cardHeight={responsiveCardHeight}
        gap={responsiveGap}
        showTitle
        showArrows
        showDots
        draggable
        autoplay={false}
        easing="smooth"
        onSlideChange={(i, slide) => console.log("Active:", slide.title)}
        onSlidePlay={(_i, slide) => handlePlaySong(slide as SongSlideItem)}
      />
    </div>,
    containerNode
  );
};

export default MobileHeroCarousel;
