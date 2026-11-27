"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Play, Pause } from "lucide-react";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface CoolSlideGallerySlide {
  /** Image source URL */
  src: string;
  /** Optional alt text for accessibility */
  alt?: string;
  /** Optional title rendered as an overlay on the card */
  title?: string;
  /** Optional subtitle text shown below the title */
  subtitle?: string;
  /** Optional custom badge text */
  badge?: string;
  /** Optional song track payload for audio playback */
  trackData?: any;
  /** Optional play callback */
  onPlay?: () => void;
  /** If currently active song */
  isCurrent?: boolean;
  /** If currently playing audio */
  isPlaying?: boolean;
}

export type TitlePosition = "bottom-left" | "bottom-right" | "top-left" | "top-right" | "center";
export type EasingPreset = "smooth" | "spring" | "bouncy" | "snappy";

export interface CoolSlideGalleryProps {
  /** Array of slides to display */
  slides: CoolSlideGallerySlide[];
  /** Card width in pixels */
  cardWidth?: number;
  /** Card height in pixels */
  cardHeight?: number;
  /** Border radius scale 0–20 (maps to pixel radius relative to card size) */
  radius?: number;
  /** Y-rotation angle (degrees) applied to side cards */
  tilt?: number;
  /** Z-rotation (degrees) applied to side cards for slight lean */
  sideTilt?: number;
  /** Horizontal gap multiplier between cards */
  gap?: number;
  /** Dim intensity (0–100) applied to non-active cards */
  dimOpacity?: number;
  /** Whether to enable autoplay */
  autoplay?: boolean;
  /** Direction of autoplay progression */
  autoplayDirection?: "left-to-right" | "right-to-left";
  /** Delay in seconds between autoplay slides */
  autoplayDelay?: number;
  /** Animation duration in seconds for slide transitions */
  animationDuration?: number;
  /** Easing preset for the slide animation */
  easing?: EasingPreset;
  /** Whether to show slide titles */
  showTitle?: boolean;
  /** Position of the title overlay */
  titlePosition?: TitlePosition;
  /** Whether to show navigation arrow buttons */
  showArrows?: boolean;
  /** Whether to show dot indicators */
  showDots?: boolean;
  /** Whether to show a slide counter */
  showCounter?: boolean;
  /** Whether to show badge labels */
  showBadge?: boolean;
  /** Whether click on side cards navigates to them */
  clickable?: boolean;
  /** Whether drag/swipe is enabled */
  draggable?: boolean;
  /** Minimum drag distance in px to trigger a slide change */
  dragThreshold?: number;
  /** Whether keyboard navigation is enabled */
  keyboardNavigation?: boolean;
  /** Number of side cards visible on each side */
  maxVisible?: number;
  /** Depth (z-translate in px) applied per offset position */
  depth?: number;
  /** Scale reduction per offset step from center */
  scaleStep?: number;
  /** Perspective value for the 3D scene */
  perspective?: number;
  /** Additional CSS classes on the root wrapper */
  className?: string;
  /** Callback fired when the active index changes */
  onSlideChange?: (index: number, slide: CoolSlideGallerySlide) => void;
  /** Callback fired when the active slide or play button is clicked */
  onSlidePlay?: (index: number, slide: CoolSlideGallerySlide) => void;
}

type MotionPace = "fast" | "normal" | "slow";

const DEFAULT_SLIDES: CoolSlideGallerySlide[] = [
  {
    src: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&auto=format&fit=crop",
    alt: "Mountain peaks at golden hour",
    title: "Alpine Summit",
    subtitle: "Swiss Alps, 2024",
    badge: "Featured",
  },
  {
    src: "https://images.unsplash.com/photo-1518020382113-a7e8fc38eac9?w=800&auto=format&fit=crop",
    alt: "Misty forest trail",
    title: "Forest Trail",
    subtitle: "Oregon, USA",
    badge: "Nature",
  },
  {
    src: "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=800&auto=format&fit=crop",
    alt: "Starry night over mountains",
    title: "Midnight Sky",
    subtitle: "Patagonia, Chile",
    badge: "Astro",
  },
];

function getTitleStyles(position: TitlePosition): React.CSSProperties {
  const base: React.CSSProperties = {
    position: "absolute",
    pointerEvents: "none",
  };
  switch (position) {
    case "bottom-left":
      return { ...base, bottom: 0, left: 0, right: 0 };
    case "bottom-right":
      return { ...base, bottom: 0, right: 0, textAlign: "right" };
    case "top-left":
      return { ...base, top: 0, left: 0, right: 0 };
    case "top-right":
      return { ...base, top: 0, right: 0, textAlign: "right" };
    case "center":
      return {
        ...base,
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        textAlign: "center",
        width: "100%",
      };
    default:
      return { ...base, bottom: 0, left: 0, right: 0 };
  }
}

function getGradientForPosition(position: TitlePosition): string {
  switch (position) {
    case "top-left":
    case "top-right":
      return "linear-gradient(180deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0) 65%)";
    case "center":
      return "radial-gradient(ellipse at center, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 75%)";
    case "bottom-left":
    case "bottom-right":
    default:
      return "linear-gradient(0deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.4) 45%, rgba(0,0,0,0) 75%)";
  }
}

export const CoolSlideGallery: React.FC<CoolSlideGalleryProps> = ({
  slides: slidesProp,
  cardWidth = 360,
  cardHeight = 420,
  radius = 6,
  tilt = 14,
  sideTilt = 6,
  gap = 8,
  dimOpacity = 55,
  autoplay = false,
  autoplayDirection = "right-to-left",
  autoplayDelay = 2.8,
  showTitle = true,
  titlePosition = "bottom-left",
  showArrows = true,
  showDots = true,
  showCounter = true,
  showBadge = true,
  clickable = true,
  draggable = true,
  dragThreshold = 38,
  keyboardNavigation = true,
  maxVisible = 2,
  depth = 230,
  scaleStep = 0.15,
  perspective = 1500,
  className,
  onSlideChange,
  onSlidePlay,
}) => {
  const slides = slidesProp && slidesProp.length > 0 ? slidesProp : DEFAULT_SLIDES;
  const n = slides.length;
  const prefersReducedMotion = useReducedMotion();

  const [active, setActive] = useState(0);
  const [dragFraction, setDragFraction] = useState(0);
  const [isDraggingState, setIsDraggingState] = useState(false);
  const [motionPace, setMotionPace] = useState<MotionPace>("normal");

  useEffect(() => {
    if (n > 0 && active >= n) {
      setActive(0);
    }
  }, [n, active]);

  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { margin: "200px" });

  // Gesture & velocity tracking refs (zero lock — 100% interruptible)
  const pointerActiveRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const dragIntentRef = useRef<"none" | "horizontal" | "vertical">("none");
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityXRef = useRef(0);
  const didDragRef = useRef(false);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragFractionRef = useRef(0);
  const lastStepTimeRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const lastWheelStepRef = useRef(0);
  const thresholdHapticFiredRef = useRef(false);
  const lastHapticTimeRef = useRef(0);

  const stepPx = Math.max(170, gap * 30);

  const triggerHaptic = useCallback((pattern: number | number[] = 12) => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const now = performance.now();
    if (now - lastHapticTimeRef.current < 32) return;
    lastHapticTimeRef.current = now;
    try {
      if (typeof navigator.vibrate === "function") {
        navigator.vibrate(pattern);
      }
    } catch {}
  }, []);

  const step = useCallback(
    (dir: 1 | -1, explicitPace?: MotionPace, withHaptic = true) => {
      const now = performance.now();
      const sinceLast = now - lastStepTimeRef.current;
      lastStepTimeRef.current = now;

      const resolvedPace: MotionPace =
        explicitPace ?? (sinceLast < 340 ? "fast" : sinceLast > 900 ? "slow" : "normal");
      setMotionPace(resolvedPace);

      if (withHaptic) {
        triggerHaptic(resolvedPace === "fast" ? 10 : 15);
      }

      setActive((prev) => {
        const next = (((prev + dir) % n) + n) % n;
        onSlideChange?.(next, slides[next]);
        return next;
      });
    },
    [n, onSlideChange, slides, triggerHaptic]
  );

  const goTo = useCallback(
    (i: number, explicitPace?: MotionPace, withHaptic = true) => {
      if (i === active) return;
      const now = performance.now();
      const sinceLast = now - lastStepTimeRef.current;
      lastStepTimeRef.current = now;
      const resolvedPace = explicitPace ?? (sinceLast < 340 ? "fast" : "normal");
      setMotionPace(resolvedPace);
      if (withHaptic) {
        triggerHaptic(resolvedPace === "fast" ? 10 : 14);
      }
      setActive(i);
      onSlideChange?.(i, slides[i]);
    },
    [active, onSlideChange, slides, triggerHaptic]
  );

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!keyboardNavigation) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, keyboardNavigation]);

  useEffect(() => {
    if (!autoplay || n < 2 || !isInView) return;
    const ms = Math.max(300, autoplayDelay * 1000);
    const dir: 1 | -1 = autoplayDirection === "left-to-right" ? -1 : 1;
    const id = window.setInterval(() => step(dir, "slow", false), ms);
    return () => window.clearInterval(id);
  }, [autoplay, autoplayDirection, autoplayDelay, n, step, isInView]);

  const flushDragFraction = useCallback((val: number) => {
    pendingDragFractionRef.current = val;
    if (dragRafRef.current === null) {
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = null;
        setDragFraction(pendingDragFractionRef.current);
      });
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggable) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    pointerActiveRef.current = true;
    activePointerIdRef.current = e.pointerId;
    dragIntentRef.current = "none";
    didDragRef.current = false;
    thresholdHapticFiredRef.current = false;

    const now = performance.now();
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    startTimeRef.current = now;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;
    velocityXRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerActiveRef.current || activePointerIdRef.current !== e.pointerId) return;

    const now = performance.now();
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (dragIntentRef.current === "none") {
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        dragIntentRef.current = "vertical";
        pointerActiveRef.current = false;
        activePointerIdRef.current = null;
        return;
      }
      if (Math.abs(dx) > 5 && Math.abs(dx) >= Math.abs(dy)) {
        dragIntentRef.current = "horizontal";
        didDragRef.current = true;
        setIsDraggingState(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      } else {
        return;
      }
    }

    if (dragIntentRef.current !== "horizontal") return;

    const dt = Math.max(1, now - lastTimeRef.current);
    const instantVx = (e.clientX - lastXRef.current) / dt;
    velocityXRef.current = velocityXRef.current * 0.35 + instantVx * 0.65;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;

    // Subtle pre-commit detent tick as the user crosses the swipe commit threshold
    const effectiveThreshold = Math.min(dragThreshold, cardWidth * 0.14);
    if (!thresholdHapticFiredRef.current && Math.abs(dx) >= effectiveThreshold) {
      thresholdHapticFiredRef.current = true;
      triggerHaptic(7);
    } else if (thresholdHapticFiredRef.current && Math.abs(dx) < effectiveThreshold * 0.65) {
      thresholdHapticFiredRef.current = false;
    }

    // Continuous multi-card scrubbing when dragging smoothly across a full card distance
    const scrubThreshold = stepPx * 0.78;
    if (Math.abs(dx) >= scrubThreshold) {
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const speed = Math.abs(velocityXRef.current);
      const pace: MotionPace = speed > 0.55 ? "fast" : speed < 0.2 ? "slow" : "normal";
      step(dir, pace, true);
      startXRef.current = e.clientX;
      startTimeRef.current = now;
      thresholdHapticFiredRef.current = false;
      flushDragFraction(0);
      return;
    }

    const rawFraction = dx / stepPx;
    const clampedFraction = Math.max(-0.92, Math.min(0.92, rawFraction));
    flushDragFraction(clampedFraction);
  };

  const finishPointerGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!pointerActiveRef.current || activePointerIdRef.current !== e.pointerId) return;

    const wasHorizontal = dragIntentRef.current === "horizontal";
    pointerActiveRef.current = false;
    activePointerIdRef.current = null;
    dragIntentRef.current = "none";

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }

    const now = performance.now();
    const dx = e.clientX - startXRef.current;
    const totalElapsed = Math.max(16, now - startTimeRef.current);
    const overallVx = dx / totalElapsed;
    const effectiveVx =
      Math.abs(velocityXRef.current) > Math.abs(overallVx)
        ? velocityXRef.current
        : overallVx;
    const absVx = Math.abs(effectiveVx);
    const absDx = Math.abs(dx);

    setIsDraggingState(false);
    setDragFraction(0);
    thresholdHapticFiredRef.current = false;

    if (!cancelled && wasHorizontal) {
      // Fast flick triggers effortlessly with small distance; slow drag commits past threshold
      const isFastFlick = absVx > 0.28 && absDx > 14;
      const effectiveThreshold = Math.min(dragThreshold, cardWidth * 0.14);
      const isSlowDragCommit = absDx > effectiveThreshold;

      if (isFastFlick || isSlowDragCommit) {
        const dir: 1 | -1 = dx < 0 ? 1 : -1;
        const pace: MotionPace =
          absVx > 0.55 ? "fast" : absVx < 0.22 && totalElapsed > 260 ? "slow" : "normal";
        step(dir, pace, true);
      } else {
        setMotionPace(absVx > 0.45 ? "fast" : "slow");
      }
    }

    // Clear didDrag flag on next frame so synthetic click right after drag is ignored
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!draggable) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.4 || Math.abs(e.deltaX) < 3) return;

    const now = performance.now();
    if (now - lastWheelStepRef.current < 110) return;

    wheelAccumRef.current += e.deltaX;
    if (Math.abs(wheelAccumRef.current) >= 42) {
      const dir: 1 | -1 = wheelAccumRef.current > 0 ? 1 : -1;
      const pace: MotionPace = Math.abs(e.deltaX) > 35 ? "fast" : "slow";
      wheelAccumRef.current = 0;
      lastWheelStepRef.current = now;
      step(dir, pace);
    }
  };

  // Velocity-adaptive, 100% interruptible spring physics
  const cardTransition = prefersReducedMotion
    ? { duration: 0.12 }
    : isDraggingState
      ? { type: "tween" as const, duration: 0.035, ease: "linear" as const }
      : motionPace === "fast"
        ? { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.65 }
        : motionPace === "slow"
          ? { type: "spring" as const, stiffness: 205, damping: 26, mass: 0.95 }
          : { type: "spring" as const, stiffness: 320, damping: 30, mass: 0.78 };

  const effectiveRadius =
    (Math.max(0, Math.min(20, radius)) / 20) * (Math.min(cardWidth, cardHeight) / 2);
  const dimValue = 1 - Math.max(0, Math.min(100, dimOpacity)) / 100;

  const activeSlide = slides[active];
  const activeAccentColor = activeSlide?.trackData?.color || "#3b82f6";
  const formattedIndex = String(active + 1).padStart(2, "0");
  const formattedTotal = String(n).padStart(2, "0");

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex flex-col items-center justify-center select-none overflow-visible will-change-transform",
        className
      )}
      style={{
        minHeight: cardHeight + 84,
        perspective: `${perspective}px`,
        touchAction: "pan-y",
        cursor: draggable ? (isDraggingState ? "grabbing" : "grab") : "default",
      }}
      tabIndex={keyboardNavigation ? 0 : undefined}
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured Songs Carousel"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerGesture(e, false)}
      onPointerCancel={(e) => finishPointerGesture(e, true)}
      onWheel={handleWheel}
    >
      {/* ── 3D Stage ───────────────────────────────────────────────────────── */}
      <div
        style={{
          position: "relative",
          width: cardWidth,
          height: cardHeight,
          transformStyle: "preserve-3d",
          pointerEvents: "none",
        }}
      >
        {slides.map((slide, i) => {
          let baseRel = i - active;
          if (baseRel > n / 2) baseRel -= n;
          if (baseRel < -n / 2) baseRel += n;

          const rel = baseRel + dragFraction;
          const ax = Math.abs(rel);
          const visible = Math.abs(baseRel) <= maxVisible || ax <= maxVisible + 0.35;
          const isActive = baseRel === 0;
          const sc = Math.max(0.3, 1 - ax * scaleStep);
          const tx = rel * (gap * 30);
          const tz = -ax * depth;
          const ry = -rel * tilt;
          const rz = rel * sideTilt;
          const dynamicDim = Math.min(dimValue, ax * dimValue);

          return (
            <motion.div
              key={i}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: cardWidth,
                height: cardHeight,
                borderRadius: effectiveRadius,
                overflow: "hidden",
                transformStyle: "preserve-3d",
                transformOrigin: "center center",
                pointerEvents: visible && !autoplay ? "auto" : "none",
                willChange: "transform, opacity",
                cursor: clickable && visible ? (isDraggingState ? "grabbing" : "pointer") : "default",
                zIndex: Math.round(50 - ax * 10),
                boxShadow: isActive
                  ? "0 20px 48px rgba(0,0,0,0.7), 0 0 24px rgba(255,255,255,0.14)"
                  : "0 12px 28px rgba(0,0,0,0.5)",
                border: isActive
                  ? "1.5px solid rgba(255,255,255,0.24)"
                  : "1px solid rgba(255,255,255,0.08)",
              }}
              animate={{
                x: `calc(-50% + ${tx}px)`,
                y: "-50%",
                z: tz,
                rotateY: ry,
                rotateZ: rz,
                scale: sc,
                opacity: visible ? 1 : 0,
              }}
              transition={cardTransition}
              onClick={() => {
                if (didDragRef.current) return;
                if (!isActive) {
                  goTo(i);
                }
                if (slide.onPlay) {
                  slide.onPlay();
                } else if (onSlidePlay) {
                  onSlidePlay(i, slide);
                }
              }}
              aria-label={slide.title ?? slide.alt ?? `Slide ${i + 1}`}
              aria-hidden={!visible}
            >
              {/* Background fallback gradient in case image is loading or delayed */}
              <div
                className="absolute inset-0 bg-gradient-to-br from-neutral-800 via-neutral-900 to-black flex items-center justify-center pointer-events-none"
              >
                <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center text-white/20">
                  <Play className="w-8 h-8 fill-current opacity-30" />
                </div>
              </div>

              {/* Image */}
              <img
                src={slide.src}
                alt={slide.alt ?? slide.title ?? `Slide ${i + 1}`}
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                draggable={false}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (!target.dataset.proxyTried && slide.src && slide.src.startsWith("http")) {
                    target.dataset.proxyTried = "true";
                    target.src = `/api/image-proxy?url=${encodeURIComponent(slide.src)}`;
                    return;
                  }
                  if (!target.dataset.fallbackTried) {
                    target.dataset.fallbackTried = "true";
                    target.style.display = "none";
                  }
                }}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                  userSelect: "none",
                  pointerEvents: "none",
                }}
              />

              {/* Title overlay (visible only on active center card so side peek cards show clean artwork without clipped text) */}
              {showTitle && (slide.title || slide.subtitle) && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    pointerEvents: "none",
                    opacity: isActive ? 1 : 0,
                    transition: "opacity 220ms ease",
                  }}
                >
                  {/* Gradient veil */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: getGradientForPosition(titlePosition),
                      pointerEvents: "none",
                    }}
                  />

                  {/* Text content */}
                  <div
                    style={{
                      ...getTitleStyles(titlePosition),
                      padding: "20px 22px",
                      zIndex: 10,
                    }}
                  >
                    {slide.badge && showBadge && (
                      <span
                        className={cn(
                          "inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest mb-2",
                          "bg-white/20 backdrop-blur-md text-white border border-white/35"
                        )}
                      >
                        {slide.badge}
                      </span>
                    )}
                    {slide.title && (
                      <p
                        className="text-white font-bold leading-tight drop-shadow-md truncate"
                        style={{
                          fontSize: "clamp(18px, 2.2vw, 24px)",
                          letterSpacing: "-0.02em",
                          lineHeight: "1.2",
                          textShadow: "0 2px 12px rgba(0,0,0,0.6)",
                        }}
                      >
                        {slide.title}
                      </p>
                    )}
                    {slide.subtitle && (
                      <p
                        className="text-white/80 font-medium mt-1 truncate"
                        style={{
                          fontSize: "clamp(12px, 1.2vw, 14px)",
                          letterSpacing: "0.01em",
                          textShadow: "0 1px 6px rgba(0,0,0,0.5)",
                        }}
                      >
                        {slide.subtitle}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Play / Pause Button for Active Slide */}
              {isActive && (
                <div
                  className="absolute bottom-4 right-4 z-20 cursor-pointer pointer-events-auto"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (slide.onPlay) {
                      slide.onPlay();
                    } else if (onSlidePlay) {
                      onSlidePlay(i, slide);
                    }
                  }}
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-white via-neutral-100 to-neutral-300 hover:from-white hover:to-white hover:scale-105 active:scale-95 transition-transform shadow-[0_8px_20px_rgba(0,0,0,0.7)] flex items-center justify-center text-black">
                    {slide.isPlaying ? (
                      <Pause className="w-5 h-5 fill-black text-black" />
                    ) : (
                      <Play className="w-5 h-5 fill-black text-black ml-0.5" />
                    )}
                  </div>
                </div>
              )}

              {/* Dim overlay on non-active cards */}
              <motion.div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: "#000000",
                  pointerEvents: "none",
                }}
                animate={{ opacity: dynamicDim }}
                transition={cardTransition}
              />
            </motion.div>
          );
        })}
      </div>

      {/* ── Liquid Glass Floating Controls Dock ────────────────────────────── */}
      <div
        className={cn(
          "relative flex items-center gap-2 sm:gap-2.5 mt-6 px-2 py-1.5 rounded-full overflow-hidden",
          "transition-shadow duration-300"
        )}
        style={{
          pointerEvents: "all",
          background:
            "linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.05) 52%, rgba(255, 255, 255, 0.11) 100%)",
          backdropFilter: "blur(28px) saturate(210%)",
          WebkitBackdropFilter: "blur(28px) saturate(210%)",
          border: "1px solid rgba(255, 255, 255, 0.22)",
          boxShadow:
            "0 14px 36px -6px rgba(0, 0, 0, 0.52), 0 2px 10px rgba(0, 0, 0, 0.24), inset 0 1px 0.5px rgba(255, 255, 255, 0.36), inset 0 -1px 1px rgba(0, 0, 0, 0.24)",
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      >
        {/* Dynamic ambient refractive tint synced to active cover art */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(ellipse 75% 130% at 50% 115%, ${activeAccentColor}55 0%, transparent 72%)`,
            opacity: 0.85,
          }}
        />

        {/* Top curved specular rim highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 top-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.55) 50%, transparent 100%)",
          }}
        />

        {/* Prev button */}
        {showArrows && (
          <motion.button
            type="button"
            aria-label="Previous slide"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            className={cn(
              "relative z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer",
              "text-white/85 hover:text-white transition-all duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            )}
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 100%)",
              border: "1px solid rgba(255,255,255,0.18)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.3), 0 2px 6px rgba(0,0,0,0.22)",
            }}
            whileHover={{ scale: 1.06, backgroundColor: "rgba(255,255,255,0.2)" }}
            whileTap={{ scale: 0.92 }}
            transition={{ duration: 0.14 }}
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.25]" />
          </motion.button>
        )}

        {/* Hairline glass separator */}
        {showArrows && showDots && (
          <span
            aria-hidden="true"
            className="relative z-10 w-px h-4 bg-gradient-to-b from-transparent via-white/25 to-transparent"
          />
        )}

        {/* Segmented crystal indicators */}
        {showDots && (
          <div className="relative z-10 flex items-center gap-0.5 px-1">
            {slides.map((slideItem, i) => {
              const isCurrentDot = active === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to ${slideItem.title || `slide ${i + 1}`}`}
                  aria-current={isCurrentDot ? "true" : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    goTo(i);
                  }}
                  className="group relative h-9 px-1 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full"
                >
                  <motion.span
                    className="block rounded-full"
                    animate={{
                      width: isCurrentDot ? 26 : 6,
                      height: 6,
                      backgroundColor: isCurrentDot
                        ? "rgba(255, 255, 255, 0.96)"
                        : "rgba(255, 255, 255, 0.32)",
                      boxShadow: isCurrentDot
                        ? "0 0 12px rgba(255, 255, 255, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.9)"
                        : "0 0 0 rgba(255, 255, 255, 0)",
                    }}
                    whileHover={{
                      backgroundColor: isCurrentDot
                        ? "rgba(255, 255, 255, 1)"
                        : "rgba(255, 255, 255, 0.65)",
                    }}
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Clean tabular counter */}
        {showCounter && (
          <>
            <span
              aria-hidden="true"
              className="relative z-10 hidden sm:block w-px h-4 bg-gradient-to-b from-transparent via-white/20 to-transparent"
            />
            <span className="relative z-10 hidden sm:inline-flex items-center gap-1 px-1.5 text-[11px] font-medium tabular-nums tracking-wider text-white/70 whitespace-nowrap select-none">
              <span className="text-white font-semibold">{formattedIndex}</span>
              <span className="text-white/35">/</span>
              <span>{formattedTotal}</span>
            </span>
          </>
        )}

        {/* Hairline glass separator */}
        {showArrows && showDots && (
          <span
            aria-hidden="true"
            className="relative z-10 w-px h-4 bg-gradient-to-b from-transparent via-white/25 to-transparent"
          />
        )}

        {/* Next button */}
        {showArrows && (
          <motion.button
            type="button"
            aria-label="Next slide"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            className={cn(
              "relative z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer",
              "text-white/85 hover:text-white transition-all duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            )}
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 100%)",
              border: "1px solid rgba(255,255,255,0.18)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.3), 0 2px 6px rgba(0,0,0,0.22)",
            }}
            whileHover={{ scale: 1.06, backgroundColor: "rgba(255,255,255,0.2)" }}
            whileTap={{ scale: 0.92 }}
            transition={{ duration: 0.14 }}
          >
            <ChevronRight className="w-4 h-4 stroke-[2.25]" />
          </motion.button>
        )}
      </div>
    </div>
  );
};

export default CoolSlideGallery;
