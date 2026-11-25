// src/components/ReloadPrompt.tsx
import { useState as useState5, useEffect as useEffect5, useCallback, useRef as useRef3 } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

function ReloadPrompt() {
  const [serverUpdateData, setServerUpdateData] = useState5<any>(null);
  const [hasServerUpdate, setHasServerUpdate] = useState5(false);
  const [isUpdating, setIsUpdating] = useState5(false);
  const refreshingRef = useRef3(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegistered(r4: any) {
      if (r4) {
        setInterval(() => {
          r4.update().catch(() => {});
        }, 6e4);
      }
    },
    onRegisterError(error: any) {
      console.warn("[PWA] SW registration notice:", error);
    }
  });
  const checkForServerUpdate = useCallback(async () => {
    if (refreshingRef.current) return;
    const recentlyReloaded = sessionStorage.getItem("headphonix_recently_reloaded");
    if (recentlyReloaded && Date.now() - Number(recentlyReloaded) < 45e3) {
      setHasServerUpdate(false);
      return;
    }
    try {
      const res = await fetch(`/api/app-version?_t=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache, no-store, must-revalidate" }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.success && data.data) {
        const info = data.data;
        const appliedVersion = localStorage.getItem("headphonix_applied_version");
        const appliedBuild = localStorage.getItem("headphonix_active_build");
        if (!appliedVersion && !appliedBuild) {
          try {
            if (info.version) localStorage.setItem("headphonix_applied_version", info.version);
            if (info.buildTime) localStorage.setItem("headphonix_active_build", String(info.buildTime));
            if (info.version) localStorage.setItem("headphonix_installed_build_tag", "v" + info.version);
          } catch (_10) {}
          return;
        }
        const isUpToDate = appliedVersion === info.version;
        if (isUpToDate) {
          if (info.buildTime && appliedBuild !== String(info.buildTime)) {
            try {
              localStorage.setItem("headphonix_active_build", String(info.buildTime));
            } catch (_10) {}
          }
          setHasServerUpdate(false);
          setNeedRefresh(false);
          return;
        }
        const isNewerVersion = info.version && appliedVersion !== info.version;
        if (isNewerVersion) {
          setServerUpdateData(info);
          setHasServerUpdate(true);
        } else {
          setHasServerUpdate(false);
        }
      }
    } catch {}
  }, [setNeedRefresh]);

  useEffect5(() => {
    const initialTimer = setTimeout(checkForServerUpdate, 5000);
    const interval = setInterval(checkForServerUpdate, 300000);
    const manualHandler = () => {
      checkForServerUpdate();
    };
    window.addEventListener("headphonix:check-update", manualHandler);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      window.removeEventListener("headphonix:check-update", manualHandler);
    };
  }, [checkForServerUpdate]);

  const isRecentlyReloaded = () => {
    try {
      const ts3 = sessionStorage.getItem("headphonix_recently_reloaded");
      if (ts3 && Date.now() - Number(ts3) < 45e3) return true;
      const lastTs = localStorage.getItem("headphonix_last_refresh_timestamp");
      if (lastTs && Date.now() - Number(lastTs) < 3e4) return true;
    } catch (_10) {}
    return false;
  };

  const showModal = !isRecentlyReloaded() && (hasServerUpdate || needRefresh);

  useEffect5(() => {
    if (!showModal) return;
    document.documentElement.classList.add("headphonix-modal-locked");
    document.body.classList.add("headphonix-modal-locked");
    const mainEl = document.querySelector("main");
    if (mainEl) {
      mainEl.style.overflow = "hidden";
      mainEl.style.touchAction = "none";
      mainEl.style.pointerEvents = "none";
    }
    const preventAllScroll = (e: any) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };
    window.addEventListener("touchmove", preventAllScroll, { passive: false, capture: true });
    window.addEventListener("wheel", preventAllScroll, { passive: false, capture: true });
    return () => {
      document.documentElement.classList.remove("headphonix-modal-locked");
      document.body.classList.remove("headphonix-modal-locked");
      if (mainEl) {
        mainEl.style.overflow = "";
        mainEl.style.touchAction = "";
        mainEl.style.pointerEvents = "";
      }
      window.removeEventListener("touchmove", preventAllScroll, { capture: true });
      window.removeEventListener("wheel", preventAllScroll, { capture: true });
    };
  }, [showModal]);

  const handleRefresh = async (e?: any) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isUpdating || refreshingRef.current) return;
    refreshingRef.current = true;
    setIsUpdating(true);
    try {
      const targetVersion = serverUpdateData?.version || "2.5.0";
      const targetBuild = serverUpdateData?.buildTime || Date.now();
      try {
        sessionStorage.clear();
        localStorage.setItem("headphonix_applied_version", targetVersion);
        localStorage.setItem("headphonix_active_build", String(targetBuild));
        localStorage.setItem("headphonix_installed_build_tag", "v" + targetVersion);
        localStorage.setItem("headphonix_last_refresh_timestamp", String(Date.now()));
        sessionStorage.setItem("headphonix_recently_reloaded", String(Date.now()));
      } catch (_10) {}
      setNeedRefresh(false);
      setHasServerUpdate(false);
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k8) => caches.delete(k8)));
        }
      } catch (_10) {}
      if ((window as any).__spotizSearchCache) {
        try {
          (window as any).__spotizSearchCache.clear();
        } catch (_10) {}
      }
      try {
        if (typeof updateServiceWorker === "function") {
          await updateServiceWorker(true);
        }
      } catch (_10) {}
      if ("serviceWorker" in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: "SKIP_WAITING" });
            }
          }
        } catch (_10) {}
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    } catch (e4) {
      console.warn("Update refresh error:", e4);
    } finally {
      const cleanUrl = window.location.origin + window.location.pathname;
      window.location.replace(`${cleanUrl}?_hard_reload=${Date.now()}`);
    }
  };

  useEffect5(() => {
    (window as any).__headphonixForceUpdate = handleRefresh;
    (window as any).__headphonixCheckUpdate = () => {
      checkForServerUpdate();
    };
    return () => {
      delete (window as any).__headphonixForceUpdate;
      delete (window as any).__headphonixCheckUpdate;
    };
  }, [handleRefresh, checkForServerUpdate]);

  if (!showModal) return null;

  return (
    <div
      id="headphonix-update-modal-backdrop"
      className="headphonix-glass-update-backdrop fixed inset-0 z-[999999999] flex items-center justify-center p-4 sm:p-6 pointer-events-auto select-none"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: "100vw",
        height: "100dvh",
        minHeight: "-webkit-fill-available",
        touchAction: "none",
        overscrollBehavior: "none",
        zIndex: 999999999,
        transform: "translateZ(0)",
        WebkitTransform: "translate3d(0, 0, 0)",
        background: "radial-gradient(circle at 50% -20%, rgba(17, 42, 32, 0.94) 0%, rgba(6, 7, 10, 0.96) 80%, rgba(0, 0, 0, 0.98) 100%)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)"
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="headphonix-update-title"
    >
      <style>{`
        .headphonix-glass-update-popup {
          --w: min(92vw, 440px);
          --r: 28px;
          position: relative;
          isolation: isolate;
          width: var(--w);
          display: flex;
          flex-direction: column;
          padding: 28px;
          border-radius: var(--r);
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.04);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          box-shadow: 
            inset 1px 1px 1px -1px rgba(255, 255, 255, 0.3), 
            inset -1px -1px 1px -1px rgba(255, 255, 255, 0.1), 
            0 20px 50px rgba(0, 0, 0, 0.6),
            0 0 100px rgba(0, 255, 135, 0.05);
          overflow: hidden;
          color: #fff;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          margin: auto;
          transform: translateZ(0);
          -webkit-transform: translate3d(0, 0, 0);
          will-change: transform;
        }

        .headphonix-glass-update-popup::before {
          content: "";
          position: absolute;
          z-index: 1;
          inset: 8px;
          border-radius: calc(var(--r) - 6px);
          border: 1px solid rgba(255, 255, 255, 0.15);
          filter: blur(4px);
          pointer-events: none;
        }

        .headphonix-glass-update-popup::after {
          content: "";
          position: absolute;
          z-index: 2;
          inset: 0;
          border-radius: inherit;
          background: linear-gradient(
            135deg, 
            rgba(255, 255, 255, 0.12) 0%, 
            transparent 30%, 
            transparent 70%, 
            rgba(255, 255, 255, 0.05) 100%
          );
          pointer-events: none;
        }

        .headphonix-glass-update-popup .popup-content {
          position: relative;
          z-index: 5;
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .headphonix-glass-update-popup .header {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .headphonix-glass-update-popup .icon-box {
          width: 48px;
          height: 48px;
          flex-shrink: 0;
          display: grid;
          place-items: center;
          border-radius: 14px;
          background: rgba(0, 255, 135, 0.08);
          border: 1px solid rgba(0, 255, 135, 0.2);
          color: #00ff87;
          box-shadow: inset 0 0 12px rgba(0, 255, 135, 0.1);
        }

        .headphonix-glass-update-popup .icon-box svg {
          width: 24px;
          height: 24px;
          stroke: currentColor;
          fill: none;
        }

        .headphonix-glass-update-popup .title-group {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }

        .headphonix-glass-update-popup .title-group h2 {
          font-size: 19px;
          font-weight: 600;
          letter-spacing: -0.01em;
          color: #ffffff;
          text-shadow: 0 2px 4px rgba(0, 0, 0, 0.5);
          line-height: 1.25;
        }

        .headphonix-glass-update-popup .title-group span {
          font-size: 12px;
          font-weight: 500;
          color: #00ff87;
          letter-spacing: 0.02em;
          line-height: 1.3;
        }

        .headphonix-glass-update-popup .info-box {
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 16px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.4);
        }

        .headphonix-glass-update-popup .info-box p.primary-text {
          font-size: 14.5px;
          line-height: 1.5;
          color: rgba(255, 255, 255, 0.95);
          font-weight: 500;
        }

        .headphonix-glass-update-popup .info-box p.secondary-text {
          font-size: 13px;
          line-height: 1.4;
          color: rgba(255, 255, 255, 0.5);
        }

        .headphonix-glass-update-popup .click-button {
          position: relative;
          width: 100%;
          height: 54px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          border-radius: 14px;
          border: 1px solid rgba(0, 255, 135, 0.5);
          background: rgba(0, 255, 135, 0.9);
          color: #000;
          font-size: 16px;
          font-weight: 600;
          cursor: pointer;
          overflow: hidden;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 
            0 8px 24px -6px rgba(0, 255, 135, 0.4),
            inset 0 2px 0 rgba(255, 255, 255, 0.4);
          -webkit-tap-highlight-color: transparent;
          outline: none;
          user-select: none;
          -webkit-user-select: none;
        }

        .headphonix-glass-update-popup .click-button:focus,
        .headphonix-glass-update-popup .click-button:focus-visible {
          outline: none;
        }

        .headphonix-glass-update-popup .click-button::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 50%;
          background: linear-gradient(rgba(255, 255, 255, 0.2), transparent);
          border-radius: 14px 14px 0 0;
          pointer-events: none;
        }

        .headphonix-glass-update-popup .btn-icon {
          width: 20px;
          height: 20px;
          stroke: currentColor;
          fill: none;
          transition: transform 0.3s ease;
        }

        @media (hover: hover) and (pointer: fine) {
          .headphonix-glass-update-popup .click-button:hover {
            background: #00ff87;
            transform: translateY(-2px);
            box-shadow: 
              0 12px 28px -6px rgba(0, 255, 135, 0.5),
              inset 0 2px 0 rgba(255, 255, 255, 0.5);
          }
          .headphonix-glass-update-popup .click-button:hover .btn-icon {
            transform: rotate(180deg);
          }
        }

        .headphonix-glass-update-popup .click-button:active {
          transform: scale(0.97);
          box-shadow: 
            0 4px 12px -6px rgba(0, 255, 135, 0.4),
            inset 0 2px 0 rgba(255, 255, 255, 0.2);
        }

        .headphonix-glass-update-popup .click-button:disabled {
          opacity: 0.75;
          cursor: not-allowed;
          transform: none;
        }

        @media (max-width: 400px) {
          .headphonix-glass-update-popup {
            padding: 24px;
            --r: 24px;
          }
          .headphonix-glass-update-popup .info-box {
            padding: 16px;
          }
          .headphonix-glass-update-popup .title-group h2 {
            font-size: 18px;
          }
        }
      `}</style>

      <div id="headphonix-update-box" className="headphonix-glass-update-popup">
        <div className="popup-content">
          {/* HEADER */}
          <div className="header">
            <div className="icon-box">
              <svg viewBox="0 0 24 24" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" fill="none">
                {/* Professional Software Update (Install) Icon */}
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </div>
            <div className="title-group">
              <h2 id="headphonix-update-title">New Update Available</h2>
              <span>
                {serverUpdateData?.updateTitle || `HeadPhonix ${serverUpdateData?.version || "2.5.0"} • Official Music & Spotify Ranking`}
              </span>
            </div>
          </div>

          {/* UPDATE DETAILS */}
          <div className="info-box">
            <p className="primary-text">
              {serverUpdateData?.updateDescription ||
                "Enhanced search algorithm prioritizing official original tracks, Bayaan, Coke Studio originals, and Spotify listener rankings."}
            </p>
            <p className="secondary-text">
              Please update now to continue using the latest features.
            </p>
          </div>

          {/* ACTION BUTTON */}
          <button
            id="headphonix-update-refresh-btn"
            onClick={handleRefresh}
            disabled={isUpdating}
            className="click-button"
          >
            <svg
              className={`btn-icon ${isUpdating ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Refresh Icon */}
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 21v-5h5" />
            </svg>
            <span>{isUpdating ? "Refreshing..." : "Update & Refresh"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export { ReloadPrompt };
