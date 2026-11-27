import React, { useEffect, useState, useRef } from 'react';

/**
 * ArtworkSwipeHandler
 * 
 * Provides buttery-smooth touch & pointer swipe gesture support on album artwork
 * to let users skip tracks by swiping left (next track) or right (previous track).
 * 
 * Works seamlessly in:
 * - Fullscreen Player
 * - Tablet / Sidebar Now Playing view
 * - Bottom Mini Player
 */
export const ArtworkSwipeHandler: React.FC = () => {
  const [swipeFeedback, setSwipeFeedback] = useState<{
    direction: 'left' | 'right';
    distance: number;
    active: boolean;
  } | null>(null);

  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;
    let isTracking = false;
    let targetContainer: HTMLElement | null = null;
    let isHorizontalGesture = false;
    let thresholdHapticFired = false;

    const findAlbumArtContainer = (el: HTMLElement | null): HTMLElement | null => {
      if (!el) return null;
      // Check for fullscreen artwork container
      const fsArt = el.closest('#fullscreen-artwork-container') as HTMLElement;
      if (fsArt) return fsArt;

      // Check for right panel / now playing artwork
      const panelArt = el.closest('[id="spotiz-right-panel-media-host"]') as HTMLElement;
      if (panelArt) return panelArt;

      // Check for generic album art container inside player
      const artContainer = el.closest('.aspect-square.rounded-2xl, .aspect-square.rounded-xl, #fullscreen-player-seek-slider') as HTMLElement;
      if (artContainer && !artContainer.id.includes('seek')) return artContainer;

      // Check for mobile liquid glass capsule artwork
      const capsuleArt = el.closest('.liquid-glass-capsule') as HTMLElement;
      if (capsuleArt) return capsuleArt;

      return null;
    };

    const triggerNext = () => {
      try {
        if (navigator.vibrate) navigator.vibrate(25);
      } catch {}
      const pCtx = (window as any).__spotizPlayerContext;
      if (pCtx && typeof pCtx.nextTrack === 'function') {
        pCtx.nextTrack();
      } else {
        window.dispatchEvent(new CustomEvent('spotiz-player-next'));
      }
    };

    const triggerPrev = () => {
      try {
        if (navigator.vibrate) navigator.vibrate(25);
      } catch {}
      const pCtx = (window as any).__spotizPlayerContext;
      if (pCtx && typeof pCtx.previousTrack === 'function') {
        pCtx.previousTrack();
      } else {
        window.dispatchEvent(new CustomEvent('spotiz-player-prev'));
      }
    };

    const showIndicator = (direction: 'left' | 'right', distance: number, active: boolean) => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
      setSwipeFeedback({ direction, distance, active });
      if (!active) {
        feedbackTimerRef.current = window.setTimeout(() => {
          setSwipeFeedback(null);
        }, 650);
      }
    };

    // Touch events
    const handleTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      const container = findAlbumArtContainer(target);
      if (!container) return;

      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      currentX = startX;
      currentY = startY;
      isTracking = true;
      targetContainer = container;
      isHorizontalGesture = false;
      thresholdHapticFired = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isTracking || !targetContainer) return;
      const touch = e.touches[0];
      currentX = touch.clientX;
      currentY = touch.clientY;

      const deltaX = currentX - startX;
      const deltaY = currentY - startY;

      if (!isHorizontalGesture) {
        if (Math.abs(deltaX) > 10 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
          isHorizontalGesture = true;
        } else if (Math.abs(deltaY) > 10) {
          isTracking = false;
          return;
        }
      }

      if (isHorizontalGesture) {
        if (e.cancelable) e.preventDefault();
        if (!thresholdHapticFired && Math.abs(deltaX) >= 45) {
          thresholdHapticFired = true;
          try {
            if (navigator.vibrate) navigator.vibrate(8);
          } catch {}
        } else if (thresholdHapticFired && Math.abs(deltaX) < 30) {
          thresholdHapticFired = false;
        }
        const damp = Math.min(65, Math.abs(deltaX) * 0.45) * Math.sign(deltaX);
        targetContainer.style.transition = 'none';
        targetContainer.style.transform = `translateX(${damp}px) scale(0.985)`;
        showIndicator(deltaX < 0 ? 'left' : 'right', Math.abs(deltaX), true);
      }
    };

    const handleTouchEnd = () => {
      if (!isTracking || !targetContainer) return;
      const deltaX = currentX - startX;
      const threshold = 45;

      if (isHorizontalGesture) {
        targetContainer.style.transition = 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)';
        targetContainer.style.transform = '';

        if (deltaX < -threshold) {
          // Swiped left -> Skip to NEXT track
          showIndicator('left', Math.abs(deltaX), false);
          triggerNext();
        } else if (deltaX > threshold) {
          // Swiped right -> Skip to PREVIOUS track
          showIndicator('right', Math.abs(deltaX), false);
          triggerPrev();
        } else {
          setSwipeFeedback(null);
        }
      }

      isTracking = false;
      targetContainer = null;
      isHorizontalGesture = false;
      thresholdHapticFired = false;
    };

    // Pointer events (Desktop mouse drag & pen)
    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement;
      const container = findAlbumArtContainer(target);
      if (!container) return;

      // Ignore interactive controls inside container like buttons
      if (target.closest('button, input, a, select')) return;

      startX = e.clientX;
      startY = e.clientY;
      currentX = startX;
      currentY = startY;
      isTracking = true;
      targetContainer = container;
      isHorizontalGesture = false;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isTracking || !targetContainer) return;
      currentX = e.clientX;
      currentY = e.clientY;

      const deltaX = currentX - startX;
      const deltaY = currentY - startY;

      if (!isHorizontalGesture) {
        if (Math.abs(deltaX) > 10 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
          isHorizontalGesture = true;
          try {
            targetContainer.setPointerCapture?.(e.pointerId);
          } catch {}
        } else if (Math.abs(deltaY) > 10) {
          isTracking = false;
          return;
        }
      }

      if (isHorizontalGesture) {
        const damp = Math.min(65, Math.abs(deltaX) * 0.45) * Math.sign(deltaX);
        targetContainer.style.transition = 'none';
        targetContainer.style.transform = `translateX(${damp}px) scale(0.985)`;
        showIndicator(deltaX < 0 ? 'left' : 'right', Math.abs(deltaX), true);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!isTracking || !targetContainer) return;
      const deltaX = currentX - startX;
      const threshold = 45;

      if (isHorizontalGesture) {
        try {
          targetContainer.releasePointerCapture?.(e.pointerId);
        } catch {}

        targetContainer.style.transition = 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)';
        targetContainer.style.transform = '';

        if (deltaX < -threshold) {
          showIndicator('left', Math.abs(deltaX), false);
          triggerNext();
        } else if (deltaX > threshold) {
          showIndicator('right', Math.abs(deltaX), false);
          triggerPrev();
        } else {
          setSwipeFeedback(null);
        }
      }

      isTracking = false;
      targetContainer = null;
      isHorizontalGesture = false;
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerup', handlePointerUp, { passive: true });
    document.addEventListener('pointercancel', handlePointerUp, { passive: true });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchEnd);

      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  if (!swipeFeedback) return null;

  return (
    <div
      className="fixed z-[10000] pointer-events-none transition-all duration-200 select-none"
      style={{
        top: '40%',
        left: '50%',
        transform: `translate(-50%, -50%) scale(${swipeFeedback.active ? 1.05 : 1})`,
        opacity: swipeFeedback.active ? Math.min(1, Math.max(0.4, swipeFeedback.distance / 50)) : 0.9,
      }}
    >
      <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-black/85 backdrop-blur-xl border border-white/20 shadow-2xl text-white font-semibold text-sm">
        {swipeFeedback.direction === 'left' ? (
          <>
            <span className="text-white font-bold">Skip Track</span>
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current text-white">
              <path d="M5.59 7.41L10.18 12l-4.59 4.59L7 18l6-6-6-6zM16 6h2v12h-2z" />
            </svg>
          </>
        ) : (
          <>
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current text-white rotate-180">
              <path d="M5.59 7.41L10.18 12l-4.59 4.59L7 18l6-6-6-6zM16 6h2v12h-2z" />
            </svg>
            <span className="text-white font-bold">Previous Track</span>
          </>
        )}
      </div>
    </div>
  );
};
