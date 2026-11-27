import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Globe, Loader2 } from "lucide-react";
import {
  DUB_BAR_OPEN_EVENT,
  DUB_LANG_CHANGE_EVENT,
  DUB_LANGUAGES,
  DUB_MEDIA_STARTED_EVENT,
  DUB_SWITCH_STATUS_EVENT,
  DubbableMediaStartedPayload,
  OpenDubBarOptions,
  getDubLanguageMeta,
  getPreferredDubLang,
  setPreferredDubLang,
} from "../utils/dubLanguageStore";

/**
 * Cinema-style 4-second Dub Language Bar & Dub Language Trigger Button.
 * Renders STRICTLY INSIDE the Full Player (portaled into #spotiz-fullscreen-audiobook-dub-bar-slot
 * and #spotiz-fullscreen-audiobook-dub-btn-slot) and ONLY for Audiobooks.
 * Nothing is ever rendered above the mini player.
 */
export const DubLanguageOverlay: React.FC = () => {
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const [btnSlot, setBtnSlot] = useState<HTMLElement | null>(null);

  const [selectedLang, setSelectedLang] = useState<string>(() => getPreferredDubLang());
  const [visible, setVisible] = useState(false);
  const [autoHideDurationMs, setAutoHideDurationMs] = useState<number>(4000);
  const [timerRunId, setTimerRunId] = useState<number>(0);
  const [isPaused, setIsPaused] = useState(false);
  const [contextTitle, setContextTitle] = useState<string>("");
  const [switchingState, setSwitchingState] = useState<{ switching: boolean; message: string }>({
    switching: false,
    message: "",
  });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hideTimerRef = useRef<number | null>(null);
  const remainingMsRef = useRef<number>(4000);
  const startedAtRef = useRef<number>(0);
  const pendingShowRef = useRef<{ durationMs: number; title: string } | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(
    (ms: number) => {
      clearHideTimer();
      remainingMsRef.current = ms;
      startedAtRef.current = Date.now();
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        hideTimerRef.current = null;
      }, ms);
    },
    [clearHideTimer]
  );

  const activateBarNow = useCallback(
    (durationMs: number, title: string) => {
      const ms = Math.max(1500, durationMs || 4000);
      setContextTitle(title || "");
      setAutoHideDurationMs(ms);
      setIsPaused(false);
      setVisible(true);
      setTimerRunId((n) => n + 1);
      scheduleHide(ms);
    },
    [scheduleHide]
  );

  // Observe Full Player portal slots (they ONLY exist when Full Player is open AND playing an Audiobook)
  useEffect(() => {
    const syncSlots = () => {
      const nextBar = document.getElementById("spotiz-fullscreen-audiobook-dub-bar-slot");
      const nextBtn = document.getElementById("spotiz-fullscreen-audiobook-dub-btn-slot");
      setBarSlot((prev) => (prev === nextBar ? prev : nextBar));
      setBtnSlot((prev) => (prev === nextBtn ? prev : nextBtn));
    };

    syncSlots();
    const observer = new MutationObserver(syncSlots);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // When the Full Player mounts its bar slot and a 4-second show is queued, start the full 4-second countdown now!
  useEffect(() => {
    if (barSlot && pendingShowRef.current) {
      const req = pendingShowRef.current;
      pendingShowRef.current = null;
      activateBarNow(req.durationMs, req.title);
    } else if (!barSlot) {
      // Full player was closed -> immediately hide and reset timer
      clearHideTimer();
      setVisible(false);
      setIsPaused(false);
    }
  }, [barSlot, activateBarNow, clearHideTimer]);

  // Smoothly scroll the currently selected language to horizontal center
  const centerActiveLanguage = useCallback((langCode: string, instant = false) => {
    const el = itemRefs.current[langCode];
    if (!el) return;
    try {
      el.scrollIntoView({
        behavior: instant ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      });
    } catch {}
  }, []);

  useEffect(() => {
    if (!visible || !barSlot) return;
    const t = window.setTimeout(() => centerActiveLanguage(selectedLang, false), 70);
    return () => window.clearTimeout(t);
  }, [visible, barSlot, selectedLang, centerActiveLanguage]);

  // Listen to Audiobook playback starts, manual bar opens, global language changes, and switch status
  useEffect(() => {
    const onLangChange = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.lang) {
        setSelectedLang(detail.lang);
      }
    };

    const onOpenBar = (e: Event) => {
      const detail = ((e as CustomEvent).detail || {}) as OpenDubBarOptions;
      if (detail.mediaType && detail.mediaType !== "audiobook") return;

      const ms = detail.autoHideMs ?? (detail.manual ? 8000 : 4000);
      const title =
        detail.title ||
        String((window as any).__spotizPlayerContext?.track?.title || "");

      // Ensure the Full Player is open if an audiobook is currently loaded
      const ctx = (window as any).__spotizPlayerContext;
      if (ctx?.track?.isAudiobook && !ctx?.isFullscreenOpen && typeof ctx?.setIsFullscreenOpen === "function") {
        ctx.setIsFullscreenOpen(true);
      }

      const slotNow = document.getElementById("spotiz-fullscreen-audiobook-dub-bar-slot");
      if (slotNow) {
        pendingShowRef.current = null;
        activateBarNow(ms, title);
      } else {
        pendingShowRef.current = { durationMs: ms, title };
      }
    };

    const onMediaStarted = (e: Event) => {
      const detail = (e as CustomEvent).detail as DubbableMediaStartedPayload | undefined;
      // STRICTLY ONLY FOR AUDIOBOOKS
      if (!detail?.id || detail.mediaType !== "audiobook") return;

      setSelectedLang(detail.lang || getPreferredDubLang());
      const slotNow = document.getElementById("spotiz-fullscreen-audiobook-dub-bar-slot");
      if (slotNow) {
        pendingShowRef.current = null;
        activateBarNow(4000, detail.title || "");
      } else {
        // Wait for Full Player to finish mounting, then run the full 4-second cinema display
        pendingShowRef.current = { durationMs: 4000, title: detail.title || "" };
      }
    };

    const onSwitchStatus = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      setSwitchingState({
        switching: Boolean(detail.switching),
        message: String(detail.message || ""),
      });
      if (detail.switching) {
        clearHideTimer();
      } else if (visible) {
        scheduleHide(2200);
        setAutoHideDurationMs(2200);
        setTimerRunId((n) => n + 1);
      }
    };

    window.addEventListener(DUB_LANG_CHANGE_EVENT, onLangChange);
    window.addEventListener(DUB_BAR_OPEN_EVENT, onOpenBar);
    window.addEventListener(DUB_MEDIA_STARTED_EVENT, onMediaStarted);
    window.addEventListener(DUB_SWITCH_STATUS_EVENT, onSwitchStatus);

    return () => {
      window.removeEventListener(DUB_LANG_CHANGE_EVENT, onLangChange);
      window.removeEventListener(DUB_BAR_OPEN_EVENT, onOpenBar);
      window.removeEventListener(DUB_MEDIA_STARTED_EVENT, onMediaStarted);
      window.removeEventListener(DUB_SWITCH_STATUS_EVENT, onSwitchStatus);
    };
  }, [activateBarNow, clearHideTimer, scheduleHide, visible]);

  // Cleanup on unmount
  useEffect(() => clearHideTimer, [clearHideTimer]);

  const handlePauseTimer = () => {
    if (!visible || isPaused || switchingState.switching) return;
    setIsPaused(true);
    const elapsed = Date.now() - startedAtRef.current;
    remainingMsRef.current = Math.max(1200, remainingMsRef.current - elapsed);
    clearHideTimer();
  };

  const handleResumeTimer = () => {
    if (!visible || !isPaused || switchingState.switching) return;
    setIsPaused(false);
    const nextMs = Math.max(1500, remainingMsRef.current);
    setAutoHideDurationMs(nextMs);
    setTimerRunId((n) => n + 1);
    scheduleHide(nextMs);
  };

  const handleSelectLang = (code: string) => {
    setSelectedLang(code);
    setPreferredDubLang(code, { triggerPlaybackSwitch: true });
    centerActiveLanguage(code, false);
    setIsPaused(false);
    setAutoHideDurationMs(2400);
    setTimerRunId((n) => n + 1);
    scheduleHide(2400);
  };

  const scrollCarousel = (direction: -1 | 1) => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    scroller.scrollBy({
      left: direction * Math.max(170, Math.round(scroller.clientWidth * 0.55)),
      behavior: "smooth",
    });
    if (visible && !switchingState.switching) {
      setIsPaused(false);
      setAutoHideDurationMs(4000);
      setTimerRunId((n) => n + 1);
      scheduleHide(4000);
    }
  };

  const activeMeta = getDubLanguageMeta(selectedLang);

  return (
    <>
      <style>{`
        @keyframes hpxDubCountdown {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
        @keyframes hpxDubSlideUpInside {
          from { opacity: 0; transform: translateY(16px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* 1. Dub Language Change Button INSIDE the Full Player utility controls bar */}
      {btnSlot &&
        createPortal(
          <button
            type="button"
            onClick={() => {
              if (visible) {
                clearHideTimer();
                setVisible(false);
              } else {
                const curTitle = String(
                  (window as any).__spotizPlayerContext?.track?.title || contextTitle || ""
                );
                activateBarNow(7000, curTitle);
              }
            }}
            aria-label={`Change audiobook audio track. Currently ${activeMeta.label}`}
            title="Change Audiobook Audio Track"
            className={`inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-lg border text-xs font-medium transition-all duration-200 cursor-pointer whitespace-nowrap select-none ${
              visible
                ? "bg-white text-[#0d0d0f] border-white shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
                : "bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.12] text-white/90"
            }`}
          >
            <Globe className={`w-3.5 h-3.5 shrink-0 ${visible ? "text-[#0d0d0f]" : "text-white/60"}`} />
            <span>{activeMeta.label}</span>
          </button>,
          btnSlot
        )}

      {/* 2. Liquid Glass 4-second Auto-Popup Audio Track Capsule STRICTLY INSIDE the Full Player */}
      {barSlot &&
        visible &&
        createPortal(
          <div
            role="dialog"
            aria-label="Audiobook audio language selector"
            onMouseEnter={handlePauseTimer}
            onMouseLeave={handleResumeTimer}
            onTouchStart={handlePauseTimer}
            onTouchEnd={handleResumeTimer}
            style={{
              animation: "hpxDubSlideUpInside 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
              background:
                "linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.05) 42%, rgba(14, 14, 18, 0.44) 100%)",
              boxShadow:
                "0 20px 54px rgba(0, 0, 0, 0.58), inset 0 1px 0.5px rgba(255, 255, 255, 0.36), inset 0 -1px 0 rgba(255, 255, 255, 0.08)",
              backdropFilter: "blur(28px) saturate(190%)",
              WebkitBackdropFilter: "blur(28px) saturate(190%)",
            }}
            className="pointer-events-auto relative w-full max-w-[min(90vw,640px)] rounded-full border border-white/[0.2] overflow-hidden select-none"
          >
            {/* Top specular liquid glass highlight */}
            <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent" />

            {/* Minimal inline switching indicator (only visible during live audio swap) */}
            {switchingState.switching && (
              <div className="flex items-center justify-center gap-1.5 px-6 pt-2 pb-0.5 text-[11px] font-medium text-white/80">
                <Loader2 className="w-3 h-3 text-white/85 animate-spin shrink-0" />
                <span className="truncate">
                  {switchingState.message || `Switching to ${activeMeta.label}…`}
                </span>
              </div>
            )}

            {/* Pure symmetrical Liquid Glass language strip (<   Spanish   French   [Hindi]   Kannada   >) */}
            <div className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5">
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                aria-label="Scroll languages left"
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div
                ref={scrollContainerRef}
                style={{
                  maskImage:
                    "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to right, transparent 0%, black 12%, black 88%, transparent 100%)",
                }}
                className="flex-1 flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar scroll-smooth px-5 py-0.5"
              >
                {DUB_LANGUAGES.map((lang) => {
                  const isSelected = selectedLang === lang.code;
                  return (
                    <button
                      key={lang.code}
                      ref={(el) => {
                        itemRefs.current[lang.code] = el;
                      }}
                      type="button"
                      onClick={() => handleSelectLang(lang.code)}
                      aria-pressed={isSelected}
                      style={
                        isSelected
                          ? {
                              background:
                                "linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.12) 100%)",
                              boxShadow:
                                "0 4px 16px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.5)",
                            }
                          : undefined
                      }
                      className={`px-4 h-9 rounded-full text-[13px] tracking-[-0.01em] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? "text-white font-semibold border border-white/[0.32]"
                          : "text-white/65 hover:text-white hover:bg-white/[0.08] font-normal border border-transparent"
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                aria-label="Scroll languages right"
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Subtle luminous countdown hairline inset inside the glass capsule */}
            <div className="mx-8 mb-[1px] h-[1.5px] rounded-full bg-white/[0.06] overflow-hidden">
              {!switchingState.switching && (
                <div
                  key={timerRunId}
                  style={{
                    transformOrigin: "left center",
                    animation: `hpxDubCountdown ${autoHideDurationMs}ms linear forwards`,
                    animationPlayState: isPaused ? "paused" : "running",
                  }}
                  className="h-full w-full bg-gradient-to-r from-white/25 via-white/70 to-white/25"
                />
              )}
            </div>
          </div>,
          barSlot
        )}
    </>
  );
};
