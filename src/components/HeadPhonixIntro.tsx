import React, { useEffect, useState, useRef } from "react";
import { LiquidGlassLogo, type LiquidGlassLogoHandle } from "./liquid-glass-logo.tsx";
import { prewarmLiquidGlassLogo } from "./liquid-glass-logo-renderer.ts";
import { isGoogleBotClient } from "../utils/googleBotSeo.tsx";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { HeadPhonixOnboarding } from "./HeadPhonixOnboarding";
import {
  isOnboardingCompleted,
  ONBOARDING_COMPLETED_KEY,
  safeStorageRemove,
} from "../utils/onboardingPersonalizer";
import "../styles/headphonix-intro.css";

const PATH = {
  perspective: 30,
  cardWidth: 18,
  cardHeight: 25,
  cardRadius: 0.9,
  birthHeight: 3.2,
  exitHeight: 46,
  railBirth: -10,
  railExit: 44,
  fan: 3.1,
  turnBirth: 6,
  turnExit: 28,
  stops: 20,
};

const RIGHT_IMAGES = [
  { src: "https://i.ytimg.com/vi/_deqdZmKzyg/hqdefault.jpg", title: "Husn", artist: "Anuv Jain" },
  { src: "https://i.ytimg.com/vi/wVNE32EKImM/hqdefault.jpg", title: "Arz Kiya Hai", artist: "Anuv Jain • Lost Stories" },
  { src: "https://i.ytimg.com/vi/QShkYesYtSI/hqdefault.jpg", title: "Barsaat", artist: "Banjaare" },
  { src: "https://i.ytimg.com/vi/ixpxI9jyrq4/hqdefault.jpg", title: "Bairan", artist: "Banjaare" },
  { src: "https://i.ytimg.com/vi/waU5xa6xr2k/hqdefault.jpg", title: "Kalyani Remix", artist: "Shreya Ghoshal • ARJN" },
  { src: "https://i.ytimg.com/vi/ilNt2bikxDI/hqdefault.jpg", title: "Jo Tum Mere Ho", artist: "Anuv Jain" },
  { src: "https://i.ytimg.com/vi/iPwMXOBC_Ho/hqdefault.jpg", title: "Sahiba", artist: "Aditya Rikhari" },
  { src: "https://i.ytimg.com/vi/MWw8fuIQiOw/hqdefault.jpg", title: "Raanjhan", artist: "Sachet-Parampara" },
  { src: "https://i.ytimg.com/vi/Mc1MZkvMvCk/hqdefault.jpg", title: "Dooron Dooron", artist: "Paresh Pahuja" },
];

const LEFT_IMAGES = [
  { src: "https://i.ytimg.com/vi/8TnCuvYh_Aw/hqdefault.jpg", title: "Bairan (Duet)", artist: "Banjaare • Simiran Kaur" },
  { src: "https://i.ytimg.com/vi/NdGUX3RM2o4/hqdefault.jpg", title: "Lo Aayi Barsaat", artist: "Darshan Raval" },
  { src: "https://i.ytimg.com/vi/s1jn8sKYbP4/hqdefault.jpg", title: "Samjho Na", artist: "Aditya Rikhari" },
  { src: "https://i.ytimg.com/vi/AFTIVN8rRbI/hqdefault.jpg", title: "Sajni", artist: "Arijit Singh" },
  { src: "https://i.ytimg.com/vi/zDknxGb00I4/hqdefault.jpg", title: "Satranga", artist: "Arijit Singh" },
  { src: "https://i.ytimg.com/vi/VXYHLKi6Ma0/hqdefault.jpg", title: "Pehle Bhi Main", artist: "Vishal Mishra" },
  { src: "https://i.ytimg.com/vi/SdDjoruh9LA/hqdefault.jpg", title: "Tere Hawaale", artist: "Arijit Singh • Shilpa Rao" },
  { src: "https://i.ytimg.com/vi/ElZfdU54Cp8/hqdefault.jpg", title: "Apna Bana Le", artist: "Arijit Singh" },
  { src: "https://i.ytimg.com/vi/AX6OrbgS8lI/hqdefault.jpg", title: "Tu Hai Kahan", artist: "AUR" },
];

// Pure GPU-composited keyframes (transform + opacity only, zero main-thread z-index restyle churn)
function makeKeyframes(direction: number, name: string, path: typeof PATH) {
  const frames: string[] = [];
  for (let step = 0; step <= path.stops; step += 1) {
    const progress = step / path.stops;
    const scale =
      (path.birthHeight / path.cardHeight) *
      Math.pow(path.exitHeight / path.birthHeight, progress);
    const z = path.perspective * (1 - 1 / scale);
    const rail =
      path.railExit -
      (path.railExit - path.railBirth) * Math.pow(1 - progress, path.fan);
    const turn = path.turnBirth + (path.turnExit - path.turnBirth) * progress;

    let opacity = 1;
    if (progress < 0.12) opacity = progress / 0.12;
    else if (progress > 0.88) opacity = (1 - progress) / 0.12;

    frames.push(
      `${(progress * 100).toFixed(2)}%{opacity:${opacity.toFixed(3)};transform:translate3d(${(direction * rail).toFixed(3)}cqw,0,${z.toFixed(3)}cqw) rotateY(${(-direction * turn).toFixed(2)}deg)}`
    );
  }
  return `@keyframes ${name}{${frames.join("")}}`;
}

const STREAM_KEYFRAMES_CSS =
  makeKeyframes(1, "stream-right", PATH) + makeKeyframes(-1, "stream-left", PATH);

type StepState = "idle" | "animating_logo" | "onboarding" | "completed";

export const HeadPhonixIntro: React.FC = () => {
  const [step, setStep] = useState<StepState>(() =>
    isGoogleBotClient() || isOnboardingCompleted() ? "completed" : "idle"
  );
  const [paused, setPaused] = useState<boolean>(false);
  const [isFadingOut, setIsFadingOut] = useState<boolean>(false);
  const timerRef1 = useRef<number | null>(null);
  const timerRef2 = useRef<number | null>(null);
  const logoRef = useRef<LiquidGlassLogoHandle | null>(null);

  const isCompleted = step === "completed";

  // Inject 3D keyframes and defer non-critical background prewarming to idle time
  useEffect(() => {
    if (isCompleted || step === "onboarding") return;

    const styleId = "headphonix-dynamic-3d-styles";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      styleEl.textContent = STREAM_KEYFRAMES_CSS;
      document.head.appendChild(styleEl);
    }

    let cancelled = false;
    const scheduleIdle =
      typeof window.requestIdleCallback === "function"
        ? (cb: () => void) => window.requestIdleCallback(cb, { timeout: 900 })
        : (cb: () => void) => window.setTimeout(cb, 420);

    const idleHandle = scheduleIdle(() => {
      if (cancelled) return;

      void prewarmLiquidGlassLogo({
        logo: "/headphone-logo.svg?v=3",
        ending: "logo",
        theme: "light",
        logoColor: "original",
        logoScale: 0.86,
        logoRelief: 0.81,
        background: "transparent",
        dispersion: 2.6,
        relief: 2.35,
        caustics: 1.85,
        dropStrength: 2.5,
        speed: 1.35,
        maxDpr: 1,
      });
    });

    return () => {
      cancelled = true;
      if (
        typeof window.cancelIdleCallback === "function" &&
        typeof idleHandle === "number"
      ) {
        window.cancelIdleCallback(idleHandle);
      } else {
        window.clearTimeout(idleHandle as number);
      }
      const existingStyle = document.getElementById(styleId);
      if (existingStyle && existingStyle.parentNode) {
        existingStyle.parentNode.removeChild(existingStyle);
      }
    };
  }, [isCompleted, step]);

  // Handle replay intro custom event
  useEffect(() => {
    const handleReplay = () => {
      safeStorageRemove("headphonix_onboarded");
      safeStorageRemove(ONBOARDING_COMPLETED_KEY);
      if (timerRef1.current) clearTimeout(timerRef1.current);
      if (timerRef2.current) clearTimeout(timerRef2.current);
      setIsFadingOut(false);
      setStep("idle");
      setPaused(false);
      logoRef.current?.pause();
      logoRef.current?.seek(0);
    };

    window.addEventListener("headphonix_replay_intro", handleReplay);
    return () => {
      window.removeEventListener("headphonix_replay_intro", handleReplay);
    };
  }, []);

  // Sync #root classes and document.body overflow according to step state
  useEffect(() => {
    const rootEl = document.getElementById("root");

    if (step === "completed") {
      if (rootEl) {
        rootEl.classList.remove("main-app-transitioning", "app-revealed");
        rootEl.classList.add("main-app-completed");
      }
      document.body.style.overflow = "";
      document.body.style.overflowY = "auto";
      return;
    }

    document.body.style.overflow = "hidden";
    if (rootEl) {
      rootEl.classList.remove("main-app-completed");
      rootEl.classList.add("main-app-transitioning");
    }
  }, [step]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef1.current) clearTimeout(timerRef1.current);
      if (timerRef2.current) clearTimeout(timerRef2.current);
    };
  }, []);

  const enterOnboardingStep = () => {
    if (timerRef1.current) clearTimeout(timerRef1.current);
    if (timerRef2.current) clearTimeout(timerRef2.current);
    setIsFadingOut(false);
    setStep("onboarding");
  };

  const handleOnboardingFinished = () => {
    const rootEl = document.getElementById("root");
    if (rootEl) {
      rootEl.classList.remove("main-app-transitioning", "app-revealed");
      rootEl.classList.add("main-app-completed");
    }
    document.body.style.overflow = "";
    document.body.style.overflowY = "auto";
    setIsFadingOut(false);
    setStep("completed");
    const syncHomeReveal = () => {
      try {
        const mainEl = document.querySelector("#root main") as HTMLElement | null;
        if (mainEl) mainEl.scrollTop = 0;
        window.dispatchEvent(new CustomEvent("headphonix:intro-completed"));
        window.dispatchEvent(
          new CustomEvent("spotiz:view-updated", {
            detail: (window as any).__spotizCurrentView || { type: "home" },
          })
        );
      } catch {}
    };
    syncHomeReveal();
    requestAnimationFrame(syncHomeReveal);
  };

  const handleStartListening = () => {
    if (step !== "idle") return;

    // Transition immediately from 3D corridor to pre-warmed Liquid Glass splash animation
    setPaused(true);
    setStep("animating_logo");
    requestAnimationFrame(() => {
      logoRef.current?.replay();
      logoRef.current?.play();
    });

    const rootEl = document.getElementById("root");
    if (rootEl) {
      rootEl.classList.add("main-app-transitioning");
    }

    // Step 2: Fade out splash animation smoothly into Personalized Onboarding
    timerRef1.current = window.setTimeout(() => {
      setIsFadingOut(true);
    }, 1350);

    // Step 3: Mount Welcome (1).html onboarding (Name Entry -> Welcome -> Artists -> Prepare Home)
    timerRef2.current = window.setTimeout(() => {
      setStep("onboarding");
      setIsFadingOut(false);
    }, 1750);
  };

  if (step === "completed") {
    return null;
  }

  if (step === "onboarding") {
    return <HeadPhonixOnboarding onComplete={handleOnboardingFinished} />;
  }

  const isAnimatingLogo = step === "animating_logo";

  return (
    <>
      {/* Mount Liquid Glass WebGL overlay only during logo transition so it never competes with the 3D corridor & button shader */}
      {isAnimatingLogo && (
        <div
          className={`fixed inset-0 flex flex-col items-center justify-center select-none z-[99995] visible transition-all duration-400 ease-out ${
            isFadingOut
              ? "opacity-0 scale-105 pointer-events-none"
              : "opacity-100 scale-100"
          }`}
          style={{
            background:
              "radial-gradient(circle at 50% 50%, #f6f8fb 0%, #e9edf4 55%, #dbe0eb 100%)",
            willChange: "opacity, transform",
            transform: isFadingOut
              ? "scale3d(1.04, 1.04, 1) translateZ(0)"
              : "scale3d(1, 1, 1) translateZ(0)",
          }}
        >
          {/* Skip splash animation straight into Name Entry */}
          <button
            type="button"
            onClick={enterOnboardingStep}
            className="absolute top-4 right-4 z-20 px-3.5 py-1.5 rounded-full bg-black/10 hover:bg-black/20 text-neutral-700 text-xs font-semibold backdrop-blur-md transition-all cursor-pointer"
          >
            Skip →
          </button>

          {/* Liquid Glass Logo container */}
          <div className="w-full max-w-[620px] px-4 flex flex-col items-center justify-center">
            <LiquidGlassLogo
              ref={logoRef}
              logo="/headphone-logo.svg?v=3"
              ending="logo"
              theme="light"
              logoColor="original"
              logoScale={0.86}
              logoRelief={0.81}
              background="transparent"
              dispersion={2.6}
              relief={2.35}
              caustics={1.85}
              dropStrength={2.5}
              speed={1.35}
              paused={false}
              maxDpr={1}
              style={{ height: "min(440px, 58dvh)", width: "100%" }}
            />

            <div className="text-center -mt-4 sm:-mt-6">
              <h2 className="text-neutral-900 font-extrabold tracking-[0.25em] text-sm uppercase">
                HeadPhonix
              </h2>
              <p className="text-neutral-500 text-xs mt-1 font-medium tracking-wide">
                Indian Music in Motion • Pure High Fidelity
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Hero 3D Corridor Shell - only rendered while step === "idle" */}
      {step === "idle" && (
        <div className="hero-shell" id="hero-shell">
          <div className="stream-viewport" aria-hidden="true">
            <div
              className={`stream-scene ${paused ? "is-paused" : ""}`}
              id="stream-scene"
            >
              {/* Render 9 Right Cards */}
              {RIGHT_IMAGES.map((image, index) => {
                const delay = -((index * 18) / 9);
                return (
                  <div
                    key={`right-${index}`}
                    className="stream-card"
                    style={{
                      animationName: "stream-right",
                      animationDelay: `${delay}s`,
                      backgroundImage: `url("${image.src}")`,
                    }}
                  >
                    <div className="card-caption">
                      <span className="card-song">{image.title}</span>
                      <span className="card-singer">{image.artist}</span>
                    </div>
                  </div>
                );
              })}

              {/* Render 9 Left Cards */}
              {LEFT_IMAGES.map((image, index) => {
                const delay = -((index * 18) / 9) - 1;
                return (
                  <div
                    key={`left-${index}`}
                    className="stream-card"
                    style={{
                      animationName: "stream-left",
                      animationDelay: `${delay}s`,
                      backgroundImage: `url("${image.src}")`,
                    }}
                  >
                    <div className="card-caption">
                      <span className="card-song">{image.title}</span>
                      <span className="card-singer">{image.artist}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ambient" aria-hidden="true" />

          <header className="topbar">
            <div className="brand">
              <span className="brand-mark" />
              HEADPHONIX
            </div>

            <button
              className="pause-button"
              id="pause-btn"
              type="button"
              aria-label="Pause or play 3D animation"
              onClick={() => setPaused(!paused)}
            >
              <span
                className={`control-icon ${paused ? "play" : ""}`}
                id="control-icon"
              >
                <i />
                <i />
              </span>
              <span className="pause-label" id="pause-label">
                {paused ? "Play" : "Pause"}
              </span>
            </button>
          </header>

          <section className="hero-content">
            <p className="eyebrow">Indian Music in Motion</p>
            <h1>Feel every song that moves you.</h1>
            <div className="mt-7 pointer-events-auto">
              <LiquidMetalButton
                id="start-listening-btn"
                label="Get Started"
                onClick={handleStartListening}
              />
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default HeadPhonixIntro;
