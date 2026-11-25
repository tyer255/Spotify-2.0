// src/components/DesktopEnhancer.tsx
import { useEffect as useEffect2 } from "react";
import { Fragment as Fragment2, jsx as jsx2 } from "react/jsx-runtime";
var DesktopEnhancer = () => {
  useEffect2(() => {
    if (typeof window === "undefined" || window.innerWidth < 768) return;
    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;
    let dragged = false;
    let activeSlider = null;
    const onMouseDown = (e) => {
      const target = e.target;
      if (!target || target.closest('button, a, input, select, textarea, [role="button"], [role="menuitem"]')) {
        return;
      }
      const slider = target.closest(".overflow-x-auto");
      if (!slider) return;
      isDown = true;
      dragged = false;
      activeSlider = slider;
      startX = e.pageX - slider.offsetLeft;
      scrollLeft = slider.scrollLeft;
      slider.style.scrollBehavior = "auto";
      slider.style.cursor = "grabbing";
      document.addEventListener("mousemove", onMouseMove, { passive: true });
      document.addEventListener("mouseup", onMouseLeaveOrUp);
      document.addEventListener("mouseleave", onMouseLeaveOrUp);
    };
    const onMouseLeaveOrUp = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseLeaveOrUp);
      document.removeEventListener("mouseleave", onMouseLeaveOrUp);
      if (!isDown || !activeSlider) return;
      isDown = false;
      activeSlider.style.cursor = "";
      activeSlider.style.scrollBehavior = "";
      activeSlider.style.pointerEvents = "";
      if (dragged) {
        const preventClick = (ev3) => {
          ev3.preventDefault();
          ev3.stopPropagation();
          window.removeEventListener("click", preventClick, true);
        };
        window.addEventListener("click", preventClick, true);
        setTimeout(() => window.removeEventListener("click", preventClick, true), 80);
      }
      activeSlider = null;
    };
    const onMouseMove = (e) => {
      if (!isDown || !activeSlider) return;
      const x8 = e.pageX - activeSlider.offsetLeft;
      const walk = (x8 - startX) * 1.5;
      if (Math.abs(walk) > 5) {
        dragged = true;
        activeSlider.style.pointerEvents = "none";
      }
      activeSlider.scrollLeft = scrollLeft - walk;
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onMouseLeaveOrUp);
      document.removeEventListener("mouseup", onMouseLeaveOrUp);
    };
  }, []);
  useEffect2(() => {
    if (typeof window === "undefined") return;
    // Universal wheel-isolation guard: ensure mouse-wheel / touchpad scrolling over any
    // <input type="range"> never accidentally changes playback progress or volume,
    // while allowing the parent scrollable panel to scroll naturally.
    const handleGlobalWheelCapture = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "range") {
        (target as HTMLInputElement).blur();
      } else if (
        document.activeElement &&
        document.activeElement.tagName === "INPUT" &&
        (document.activeElement as HTMLInputElement).type === "range"
      ) {
        (document.activeElement as HTMLInputElement).blur();
      }
    };
    window.addEventListener("wheel", handleGlobalWheelCapture, { capture: true, passive: true });
    return () => {
      window.removeEventListener("wheel", handleGlobalWheelCapture, { capture: true } as any);
    };
  }, []);
  return /* @__PURE__ */ jsx2(Fragment2, {
    children: /* @__PURE__ */ jsx2("style", {
      children: `
        @media (min-width: 1024px) {
          /* Spotify Desktop 3-pane surface & scrollbar architecture */
          ::-webkit-scrollbar {
            width: 8px;
            height: 8px;
          }
          ::-webkit-scrollbar-track {
            background: transparent;
          }
          ::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.22);
            border-radius: 4px;
          }
          ::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.4);
          }
        }
      `
    })
  });
};

export { DesktopEnhancer };
