import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AmbientPalette,
  NEUTRAL_DARK_PALETTE,
  resolveTrackAmbientPalette,
  interpolatePaletteRGB,
  formatAmbientGradient,
  computeCompositedContrastStats,
} from "../utils/ambientColorEngine";

function extractTrackArtworkUrl(track: any): string {
  if (!track) return "";
  const candidates = [
    track.images?.large,
    track.images?.medium,
    track.images?.small,
    track.artworkUrl,
    track.coverUrl,
    track.image,
    track.artwork,
    track.cover,
    track.thumbnail,
  ].filter((u) => typeof u === "string" && u.trim().length > 0);
  if (candidates.length === 0) return "";
  const url = String(candidates[0]).trim();
  const upgrader = (window as any).getUltraHighResUrl;
  return typeof upgrader === "function" ? upgrader(url) : url;
}

function tagLayoutWrappers(): void {
  if (typeof document === "undefined") return;
  const root = document.getElementById("root");
  if (!root) return;

  // 1. Root shell wrapper (div.flex.flex-col.w-full.overflow-hidden inside #root)
  const shell = (root.querySelector("div.flex.flex-col.w-full.overflow-hidden") ||
    root.querySelector("div.flex.flex-col") ||
    root.firstElementChild) as HTMLElement | null;
  if (shell && shell.getAttribute("data-ambient-shell") !== "true") {
    shell.setAttribute("data-ambient-shell", "true");
  }

  // 2. Main scrollable feed
  const mainEl = root.querySelector("main") as HTMLElement | null;
  if (mainEl) {
    if (mainEl.getAttribute("data-ambient-main") !== "true") {
      mainEl.setAttribute("data-ambient-main", "true");
    }

    // 3. Sticky top filter bar inside main
    const topNav = mainEl.querySelector("div.sticky.top-0") as HTMLElement | null;
    if (topNav && topNav.getAttribute("data-ambient-topnav") !== "true") {
      topNav.setAttribute("data-ambient-topnav", "true");
    }

    // 3b. Library header & view container inside main
    const libHeader = mainEl.querySelector("#library-header") as HTMLElement | null;
    if (libHeader && libHeader.getAttribute("data-ambient-topnav") !== "true") {
      libHeader.setAttribute("data-ambient-topnav", "true");
    }
    const libContainer = mainEl.querySelector("#library-view-container") as HTMLElement | null;
    if (libContainer && libContainer.getAttribute("data-ambient-library") !== "true") {
      libContainer.setAttribute("data-ambient-library", "true");
    }

    // 4. Start listening hero section inside main
    const sections = mainEl.querySelectorAll("section");
    sections.forEach((sec) => {
      if (sec.getAttribute("data-ambient-section") !== "true") {
        sec.setAttribute("data-ambient-section", "true");
      }
    });
  }

  // 5. Desktop bottom player footer
  const footerEl = root.querySelector("footer") as HTMLElement | null;
  if (footerEl && footerEl.getAttribute("data-ambient-footer") !== "true") {
    footerEl.setAttribute("data-ambient-footer", "true");
  }

  // 6. Mobile/tablet bottom navigation dock & mini-player capsule
  const docks = root.querySelectorAll(".liquid-glass-dock");
  docks.forEach((dock) => {
    if (dock.getAttribute("data-ambient-dock") !== "true") {
      dock.setAttribute("data-ambient-dock", "true");
    }
  });

  const capsules = root.querySelectorAll(".liquid-glass-capsule");
  capsules.forEach((cap) => {
    if (cap.getAttribute("data-ambient-miniplayer") !== "true") {
      cap.setAttribute("data-ambient-miniplayer", "true");
    }
  });

  // 7. Desktop right Now Playing panel & left sidebar
  const asides = root.querySelectorAll("aside");
  asides.forEach((aside) => {
    if (aside.classList.contains("profile-drawer-aside")) return;
    if (aside.getAttribute("data-ambient-right-panel") !== "true") {
      aside.setAttribute("data-ambient-right-panel", "true");
    }
    const innerOverlay = aside.querySelector(
      ":scope > div.absolute.inset-0"
    ) as HTMLElement | null;
    if (
      innerOverlay &&
      innerOverlay.getAttribute("data-ambient-right-overlay") !== "true"
    ) {
      innerOverlay.setAttribute("data-ambient-right-overlay", "true");
    }
  });

  // 7b. Desktop left sidebar wrapper & panels
  if (shell) {
    const midRow = shell.querySelector(":scope > div.flex.flex-1") as HTMLElement | null;
    if (midRow) {
      const leftSidebar = midRow.querySelector(":scope > div.hidden") as HTMLElement | null;
      if (leftSidebar) {
        if (leftSidebar.getAttribute("data-ambient-sidebar-wrap") !== "true") {
          leftSidebar.setAttribute("data-ambient-sidebar-wrap", "true");
        }
        const sidebarPanels = leftSidebar.querySelectorAll(":scope > div");
        sidebarPanels.forEach((panel) => {
          if (panel.getAttribute("data-ambient-sidebar") !== "true") {
            panel.setAttribute("data-ambient-sidebar", "true");
          }
        });
      }
    }
  }

  // 8. Full-Screen Now Playing Player (matched strictly by its specific media anchor, NEVER broadly by .fixed.inset-0.z-50)
  const fsAnchor =
    root.querySelector("#fullscreen-artwork-container") ||
    root.querySelector("#spotiz-fullscreen-media-host") ||
    root.querySelector('button[title="Dock player"]');
  if (fsAnchor) {
    const fsContainer = fsAnchor.closest("div.fixed.inset-0") as HTMLElement | null;
    if (fsContainer) {
      if (fsContainer.getAttribute("data-ambient-fullscreen") !== "true") {
        fsContainer.setAttribute("data-ambient-fullscreen", "true");
      }
      const directChildren = Array.from(fsContainer.children) as HTMLElement[];
      directChildren.forEach((child) => {
        if (
          child.classList.contains("pointer-events-none") &&
          child.classList.contains("overflow-hidden")
        ) {
          if (child.getAttribute("data-ambient-fullscreen-bg") !== "true") {
            child.setAttribute("data-ambient-fullscreen-bg", "true");
          }
        }
      });
    }
  }
}

export const AmbientBackgroundManager: React.FC = () => {
  const bottomLayerRef = useRef<HTMLDivElement | null>(null);
  const topLayerRef = useRef<HTMLDivElement | null>(null);

  const bottomPaletteRef = useRef<AmbientPalette>(NEUTRAL_DARK_PALETTE);
  const inFlightTargetPaletteRef = useRef<AmbientPalette | null>(null);
  const currentAnimRef = useRef<Animation | null>(null);
  const hasAppliedInitialColorRef = useRef<boolean>(false);
  const activeTrackIdRef = useRef<string | null>(null);
  const lastResolvedUrlRef = useRef<string>("");

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const syncRootVariables = (palette: AmbientPalette) => {
      const docEl = document.documentElement;
      docEl.style.setProperty("--c1", palette.c1);
      docEl.style.setProperty("--c2", palette.c2);
      docEl.style.setProperty("--c3", palette.c3);
    };

    // Initialize bottom layer with neutral dark palette
    syncRootVariables(NEUTRAL_DARK_PALETTE);
    if (bottomLayerRef.current) {
      bottomLayerRef.current.style.background =
        formatAmbientGradient(NEUTRAL_DARK_PALETTE);
    }

    const transitionToPalette = (
      newPalette: AmbientPalette,
      forceInstant = false
    ) => {
      const bottomLayer = bottomLayerRef.current;
      const topLayer = topLayerRef.current;
      syncRootVariables(newPalette);

      if (!bottomLayer || !topLayer) {
        bottomPaletteRef.current = newPalette;
        return;
      }

      // First track color on page load: apply immediately without 800ms fade
      if (!hasAppliedInitialColorRef.current || forceInstant) {
        hasAppliedInitialColorRef.current = true;
        if (currentAnimRef.current) {
          currentAnimRef.current.cancel();
          currentAnimRef.current = null;
        }
        inFlightTargetPaletteRef.current = null;
        bottomPaletteRef.current = newPalette;
        bottomLayer.style.background = formatAmbientGradient(newPalette);
        topLayer.style.opacity = "0";
        return;
      }

      // Skip if palette is already identical and no animation is in flight
      if (
        !currentAnimRef.current &&
        bottomPaletteRef.current.c1 === newPalette.c1 &&
        bottomPaletteRef.current.c2 === newPalette.c2 &&
        bottomPaletteRef.current.c3 === newPalette.c3
      ) {
        return;
      }

      // Mid-fade interrupt handling: cancel any existing animation (any playState including 'pending' or 'running'),
      // interpolate between bottomPalette and inFlightTargetPalette by live opacity, and commit to bottomLayer
      if (currentAnimRef.current) {
        const computedOpacity = parseFloat(
          window.getComputedStyle(topLayer).opacity
        );
        const t = Number.isFinite(computedOpacity)
          ? Math.min(1, Math.max(0, computedOpacity))
          : 0;
        currentAnimRef.current.cancel();
        currentAnimRef.current = null;
        topLayer.style.opacity = "0";

        if (inFlightTargetPaletteRef.current) {
          const interpolated = interpolatePaletteRGB(
            bottomPaletteRef.current,
            inFlightTargetPaletteRef.current,
            t
          );
          bottomPaletteRef.current = interpolated;
          bottomLayer.style.background = formatAmbientGradient(interpolated);
        }
      }

      inFlightTargetPaletteRef.current = newPalette;
      topLayer.style.background = formatAmbientGradient(newPalette);

      // Handle prefers-reduced-motion in JS via matchMedia (duration 0)
      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const duration = prefersReducedMotion ? 0 : 800;

      if (duration === 0 || typeof topLayer.animate !== "function") {
        bottomPaletteRef.current = newPalette;
        inFlightTargetPaletteRef.current = null;
        bottomLayer.style.background = formatAmbientGradient(newPalette);
        topLayer.style.opacity = "0";
        return;
      }

      const anim = topLayer.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        fill: "forwards",
      });
      currentAnimRef.current = anim;

      anim.onfinish = () => {
        if (anim !== currentAnimRef.current) return;
        bottomPaletteRef.current = newPalette;
        inFlightTargetPaletteRef.current = null;
        bottomLayer.style.background = formatAmbientGradient(newPalette);
        currentAnimRef.current = null;
        anim.cancel();
        topLayer.style.opacity = "0";
      };
    };

    const handleTrackUpdate = async (
      trackId: string,
      artworkUrl: string,
      dominantColorHex?: string,
      isInitialLoad = false
    ) => {
      if (!trackId && !artworkUrl) return;
      const effectiveId = trackId || artworkUrl;

      if (
        effectiveId === activeTrackIdRef.current &&
        artworkUrl === lastResolvedUrlRef.current
      ) {
        return;
      }

      activeTrackIdRef.current = effectiveId;
      lastResolvedUrlRef.current = artworkUrl;

      const palette = await resolveTrackAmbientPalette({
        trackId: effectiveId,
        artworkUrl,
        dominantColorHex,
      });

      // Stale async result guard: apply only if track ID is still current
      if (activeTrackIdRef.current !== effectiveId) {
        return;
      }

      transitionToPalette(
        palette,
        isInitialLoad && !hasAppliedInitialColorRef.current
      );
    };

    const handlePlayerCleared = () => {
      if (activeTrackIdRef.current === null) return;
      activeTrackIdRef.current = null;
      lastResolvedUrlRef.current = "";
      transitionToPalette(NEUTRAL_DARK_PALETTE, false);
    };

    const syncFromGlobalPlayerState = (isInitialPoll = false) => {
      try {
        const pCtx = (window as any).__spotizPlayerContext;
        const globalTrack = (window as any).__currentHeadPhonixTrack;
        const activeTrack = pCtx?.track || globalTrack;

        if (activeTrack) {
          const artUrl = extractTrackArtworkUrl(activeTrack);
          const trackId = String(
            activeTrack.id ||
              activeTrack.trackId ||
              activeTrack.title ||
              artUrl ||
              "active-track"
          );
          handleTrackUpdate(trackId, artUrl, undefined, isInitialPoll);
        } else if (
          pCtx &&
          !pCtx.track &&
          (!Array.isArray(pCtx.queue) || pCtx.queue.length === 0) &&
          activeTrackIdRef.current !== null
        ) {
          // Revert to neutral only when the player is closed or queue is empty (NOT on pause)
          handlePlayerCleared();
        }
      } catch {}
    };

    const onCustomTrackEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const globalTrack = (window as any).__currentHeadPhonixTrack;
      const pCtx = (window as any).__spotizPlayerContext;
      // Prioritize detail.track and synchronous __currentHeadPhonixTrack over potentially un-rendered pCtx.track
      const trackObj = detail.track || globalTrack || pCtx?.track;
      const url =
        detail.url ||
        detail.artworkUrl ||
        extractTrackArtworkUrl(trackObj) ||
        "";
      const trackId = String(
        detail.trackId ||
          detail.id ||
          trackObj?.id ||
          detail.title ||
          url ||
          ""
      );

      if (trackId || url) {
        handleTrackUpdate(trackId, url, detail.dominantColor, false);
      }
    };

    // Initial check on mount (applies first color immediately without 800ms fade)
    syncFromGlobalPlayerState(true);

    const pollInterval = window.setInterval(
      () => syncFromGlobalPlayerState(false),
      350
    );

    window.addEventListener("spotiz-track-changed", onCustomTrackEvent);
    window.addEventListener("headphonix-track-changed", onCustomTrackEvent);

    // Expose programmatic test & diagnostic controller on window
    (window as any).__headphonixAmbientEngine = {
      getState: () => ({
        activeTrackId: activeTrackIdRef.current,
        lastArtworkUrl: lastResolvedUrlRef.current,
        bottomPalette: bottomPaletteRef.current,
        inFlightTargetPalette: inFlightTargetPaletteRef.current,
        hasAppliedInitialColor: hasAppliedInitialColorRef.current,
        isAnimating: Boolean(currentAnimRef.current),
        playState: currentAnimRef.current?.playState || "idle",
        contrastStats: computeCompositedContrastStats(
          (inFlightTargetPaletteRef.current || bottomPaletteRef.current).c1
        ),
      }),
      triggerTrack: (opts: {
        id: string;
        artworkUrl?: string;
        dominantColor?: string;
        instant?: boolean;
      }) => {
        if (opts.instant) {
          hasAppliedInitialColorRef.current = false;
        }
        return handleTrackUpdate(
          opts.id,
          opts.artworkUrl || "",
          opts.dominantColor,
          Boolean(opts.instant)
        );
      },
      clearPlayer: () => {
        handlePlayerCleared();
      },
    };

    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener("spotiz-track-changed", onCustomTrackEvent);
      window.removeEventListener("headphonix-track-changed", onCustomTrackEvent);
      if (currentAnimRef.current) {
        currentAnimRef.current.cancel();
        currentAnimRef.current = null;
      }
    };
  }, []);

  // childList-only MutationObserver debounced with requestAnimationFrame to attach data-ambient-* attributes
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    let rafId = 0;
    const scheduleTagging = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        tagLayoutWrappers();
      });
    };

    tagLayoutWrappers();

    const rootEl = document.getElementById("root") || document.body;
    const observer = new MutationObserver(() => {
      scheduleTagging();
    });

    observer.observe(rootEl, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      id="spotiz-ambient-backdrop"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      <div
        id="spotiz-ambient-layer-bottom"
        ref={bottomLayerRef}
        style={{
          position: "absolute",
          inset: 0,
          opacity: 1,
          background: formatAmbientGradient(NEUTRAL_DARK_PALETTE),
        }}
      />
      <div
        id="spotiz-ambient-layer-top"
        ref={topLayerRef}
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0,
          willChange: "opacity",
        }}
      />
    </div>,
    document.body
  );
};
