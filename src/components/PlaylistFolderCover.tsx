import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import "../styles/folder-cover.css";

export interface FolderCoverTrack {
  id?: string;
  title?: string;
  album?: string;
  duration?: number;
  image?: string;
  thumbnail?: string;
  artworkUrl?: string;
  coverUrl?: string;
  images?: {
    small?: string;
    medium?: string;
    large?: string;
  };
}

export interface PlaylistFolderCoverProps {
  title: string;
  tracks?: FolderCoverTrack[];
  durationLabel?: string;
}

const SWIPE = {
  springW: 7.5,
  springZ: 0.38,
  throwGain: 2.4,
  maxV: 7000,
  holdTime: 0.3,
  exitMargin: 0.6,
  leanZ: 0.0038,
  leanY: 0.0045,
  cardSwing: 30,
};

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

function getTrackCover(track?: FolderCoverTrack): string {
  if (!track) return "";
  const url =
    track.images?.large ||
    track.images?.medium ||
    track.images?.small ||
    track.image ||
    track.artworkUrl ||
    track.coverUrl ||
    track.thumbnail ||
    "";
  return typeof url === "string" ? url.trim() : "";
}

function getTrackLabel(track?: FolderCoverTrack): string {
  if (!track) return "";
  return (track.title || track.album || "").trim();
}

function computeDurationLabel(
  tracks: FolderCoverTrack[] | undefined,
  explicitLabel?: string
): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  if (!tracks || tracks.length === 0) return "0 min";
  const totalSec = tracks.reduce((sum, t) => sum + (Number(t?.duration) || 0), 0);
  if (totalSec <= 0) return `${tracks.length} ${tracks.length === 1 ? "song" : "songs"}`;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${Math.max(1, mins)} min`;
}

export const PlaylistFolderCover: React.FC<PlaylistFolderCoverProps> = ({
  title,
  tracks = [],
  durationLabel,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const card1Ref = useRef<HTMLDivElement>(null);
  const card2Ref = useRef<HTMLDivElement>(null);
  const card3Ref = useRef<HTMLDivElement>(null);
  const card4Ref = useRef<HTMLDivElement>(null);
  const card5Ref = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);

  const [failedArt, setFailedArt] = useState<Record<number, boolean>>({});

  // Slot mapping: card-1 = track 1, card-3 = track 2, card-2 = track 3, card-4 = track 4, card-5 = empty pale paper
  const slotTracks = useMemo(
    () => ({
      1: tracks[0],
      3: tracks[1],
      2: tracks[2],
      4: tracks[3],
    }),
    [tracks]
  );

  const artKey = useMemo(
    () =>
      [slotTracks[1], slotTracks[2], slotTracks[3], slotTracks[4]]
        .map((t) => getTrackCover(t))
        .join("|"),
    [slotTracks]
  );

  useEffect(() => {
    setFailedArt({});
  }, [artKey]);

  const formattedDuration = useMemo(
    () => computeDurationLabel(tracks, durationLabel),
    [tracks, durationLabel]
  );

  useEffect(() => {
    const container = containerRef.current;
    const sceneAssembly = sceneRef.current;
    const c1 = card1Ref.current;
    const c2 = card2Ref.current;
    const c3 = card3Ref.current;
    const c4 = card4Ref.current;
    const c5 = card5Ref.current;
    const front = frontRef.current;

    if (!container || !sceneAssembly || !c1 || !c2 || !c3 || !c4 || !c5 || !front) {
      return;
    }

    let isDragging = false;
    let targetRotX = 0;
    let targetRotY = 0;
    let currentRotX = 0;
    let currentRotY = 0;

    const S = {
      x: 0,
      v: 0,
      rz: 0,
      ry: 0,
      hold: 0,
      side: 0,
      dragX: 0,
      grabX: 0,
      samples: [] as Array<{ t: number; x: number }>,
      active: false,
    };

    interface Follower {
      el: HTMLDivElement;
      w: number;
      z: number;
      card: boolean;
      x: number;
      v: number;
      hx: number;
      hy: number;
      cw: number;
      ch: number;
    }

    const followers: Follower[] = [
      { el: c1, w: 9.0, z: 0.85, card: true },
      { el: c5, w: 9.0, z: 0.6, card: true },
      { el: c4, w: 10.5, z: 0.6, card: true },
      { el: c3, w: 12.0, z: 0.62, card: true },
      { el: c2, w: 14.0, z: 0.65, card: true },
      { el: front, w: 17.0, z: 0.8, card: false },
    ].map((f) => Object.assign(f, { x: 0, v: 0, hx: 0, hy: 0, cw: 0, ch: 0 }));

    const cardLag = () => {
      const cardsOnly = followers.filter((f) => f.card);
      return (
        cardsOnly.reduce((acc, f) => acc + (f.x - S.x), 0) /
        (cardsOnly.length || 1)
      );
    };

    followers.forEach((f) => {
      if (!f.card) return;
      const cs = getComputedStyle(f.el);
      f.hx = parseFloat(cs.getPropertyValue("--fc-x")) || 0;
      f.hy = parseFloat(cs.getPropertyValue("--fc-y")) || 0;
    });

    const DIM = { fw: 0, H: 0 };
    const measure = () => {
      DIM.fw = sceneAssembly.offsetWidth;
      DIM.H = sceneAssembly.offsetHeight;
      followers.forEach((f) => {
        if (f.card) {
          f.cw = f.el.offsetWidth;
          f.ch = f.el.offsetHeight;
        }
      });
    };
    measure();

    const vars: Record<string, string> = {};
    const setVar = (name: string, val: string | number) => {
      const s = String(val);
      if (vars[name] !== s) {
        vars[name] = s;
        sceneAssembly.style.setProperty(name, s);
      }
    };

    const resetSwipe = () => {
      S.x = S.v = S.rz = S.ry = S.hold = 0;
      S.active = false;
      setVar("--fc-sx", "0");
      followers.forEach((f) => {
        f.x = f.v = 0;
        f.el.style.translate = "";
        f.el.style.rotate = "";
      });
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("button")) return;
      measure();
      isDragging = true;
      S.active = true;
      S.hold = 0;
      S.grabX = e.clientX - S.x;
      S.dragX = S.x;
      S.samples = [{ t: performance.now(), x: e.clientX }];
      sceneAssembly.style.cursor = "grabbing";
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const lim = window.innerWidth * 0.5;
        S.dragX = clamp(e.clientX - S.grabX, -lim, lim);
        const now = performance.now();
        S.samples.push({ t: now, x: e.clientX });
        while (S.samples.length > 2 && now - S.samples[0].t > 120) {
          S.samples.shift();
        }
      } else if (e.pointerType === "mouse") {
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        targetRotX = -y * 10;
        targetRotY = x * 12;
      }
    };

    const releaseSwipe = () => {
      if (!isDragging) return;
      isDragging = false;
      sceneAssembly.style.cursor = "grab";
      const now = performance.now();
      const recent = S.samples.filter((p) => now - p.t < 110);
      let v = 0;
      if (recent.length >= 2 && now - recent[recent.length - 1].t < 90) {
        const a = recent[0];
        const b = recent[recent.length - 1];
        if (b.t > a.t) v = ((b.x - a.x) / (b.t - a.t)) * 1000;
      }
      if (Math.abs(v) < 300) v = 0;
      S.v = clamp(v * SWIPE.throwGain, -SWIPE.maxV, SWIPE.maxV);
      S.active = true;
    };

    const stepSwipe = (dt: number) => {
      if (!S.active) return;
      const vw = window.innerWidth;
      const fw = DIM.fw || 280;
      const H = DIM.H || fw * 0.66;
      const thr = vw / 2 + fw * SWIPE.exitMargin;

      if (isDragging) {
        const prev = S.x;
        S.x += (S.dragX - S.x) * (1 - Math.exp(-dt * 28));
        S.v = (S.x - prev) / dt;
      } else if (S.hold > 0) {
        S.hold -= dt;
        if (S.hold <= 0) {
          const jump = -2 * S.side * thr;
          S.x = -S.side * thr;
          followers.forEach((f) => {
            f.x += jump;
          });
        }
      } else {
        const k = SWIPE.springW * SWIPE.springW;
        const c = 2 * SWIPE.springZ * SWIPE.springW;
        S.v += (-k * S.x - c * S.v) * dt;
        S.x += S.v * dt;
        if (Math.abs(S.x) > thr && Math.sign(S.x) === Math.sign(S.v)) {
          S.side = Math.sign(S.x);
          S.x = S.side * thr;
          S.hold = SWIPE.holdTime;
        }
      }

      const gv = S.hold > 0 ? 0 : S.v;
      followers.forEach((f) => {
        const k = f.w * f.w;
        const c = 2 * f.z * f.w;
        f.v += (k * (S.x - f.x) + c * (gv - f.v)) * dt;
        f.x += f.v * dt;
      });

      const rzT = clamp(S.v * SWIPE.leanZ, -15, 15);
      const ryT = clamp(S.v * SWIPE.leanY, -22, 22);
      const sm = Math.min(1, dt * 14);
      S.rz += (rzT - S.rz) * sm;
      S.ry += (ryT - S.ry) * sm;

      followers.forEach((f) => {
        const lag = f.x - S.x;
        if (!f.card) {
          f.el.style.translate = clamp(lag, -fw * 0.03, fw * 0.03) + "px 0px";
          return;
        }

        const w = f.cw;
        const cx = f.hx * fw;
        const cy = f.hy * fw;
        const margin = fw * 0.03;
        const roomR = Math.max(fw * 0.035, fw / 2 - (cx + w / 2) - margin);
        const roomL = Math.max(fw * 0.035, fw / 2 + (cx - w / 2) - margin);
        const room = lag >= 0 ? roomR : roomL;

        const lagA = room * 0.5 * Math.tanh(lag / (room * 0.5));

        const vx = -cx;
        const vy = H / 2 - cy;
        const lever = Math.max(1, Math.abs(vy));
        const thMax = (Math.asin(clamp((room * 0.5) / lever, 0, 1)) * 180) / Math.PI;
        const th = clamp((lag / fw) * SWIPE.cardSwing, -thMax, thMax);
        const rad = (th * Math.PI) / 180;
        const cs = Math.cos(rad);
        const sn = Math.sin(rad);
        const tx = vx - (vx * cs - vy * sn);
        const ty = vy - (vx * sn + vy * cs);
        const lift = -Math.min(Math.abs(lagA) * 0.1, fw * 0.03);
        f.el.style.translate = lagA + tx + "px " + (ty + lift) + "px";
        f.el.style.rotate = th + "deg";
      });

      setVar("--fc-sx", Math.round(clamp(-S.v * 0.018 - cardLag() * 0.25, -60, 60)));

      if (
        !isDragging &&
        S.hold <= 0 &&
        Math.abs(S.x) < 0.4 &&
        Math.abs(S.v) < 6 &&
        followers.every((f) => Math.abs(f.x - S.x) < 0.4 && Math.abs(f.v) < 6)
      ) {
        resetSwipe();
      }
    };

    container.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", releaseSwipe);
    window.addEventListener("pointercancel", releaseSwipe);
    window.addEventListener("resize", measure);

    let lastT = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.033, (now - lastT) / 1000) || 0.016;
      lastT = now;

      stepSwipe(dt);
      const hk = 1 - Math.exp(-dt * 5);
      currentRotX += (targetRotX - currentRotX) * hk;
      currentRotY += (targetRotY - currentRotY) * hk;

      const scaleVal = (1 + Math.min(0.08, Math.abs(S.v) / 70000)).toFixed(4);
      sceneAssembly.style.transform = `translate3d(${S.x}px,0,0) rotateX(${currentRotX}deg) rotateY(${
        currentRotY + S.ry
      }deg) rotateZ(${S.rz}deg) scale(${scaleVal})`;

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", releaseSwipe);
      window.removeEventListener("pointercancel", releaseSwipe);
      window.removeEventListener("resize", measure);
      resetSwipe();
      sceneAssembly.style.transform = "";
    };
  }, []);

  const renderCard = (
    cardNum: 1 | 2 | 3 | 4,
    ref: React.RefObject<HTMLDivElement | null>
  ) => {
    const track = slotTracks[cardNum];
    const coverUrl = getTrackCover(track);
    const hasArt = Boolean(coverUrl && !failedArt[cardNum]);
    const label = getTrackLabel(track);

    return (
      <div
        ref={ref}
        id={`fc-card-${cardNum}`}
        className={`fc-card fc-card-${cardNum}${hasArt ? " fc-card-has-art" : ""}`}
      >
        {hasArt && (
          <>
            <img
              src={coverUrl}
              alt={label || "Track artwork"}
              className="fc-card-img"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedArt((prev) => ({ ...prev, [cardNum]: true }))
              }
            />
            {label && <span className="fc-card-label">{label}</span>}
          </>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="folder-cover">
      <div ref={sceneRef} id="fc-scene-assembly" className="fc-scene-assembly">
        <div className="fc-floor-glow" />

        <div id="fc-folder-back" className="fc-folder-back">
          <div className="fc-tab" />
        </div>

        {/* Card 5: stays an empty pale paper */}
        <div ref={card5Ref} id="fc-card-5" className="fc-card fc-card-5" />

        {/* Card 4 = track 4 */}
        {renderCard(4, card4Ref)}

        {/* Card 1 (tall, centre) = track 1 */}
        {renderCard(1, card1Ref)}

        {/* Card 3 = track 2 */}
        {renderCard(3, card3Ref)}

        {/* Card 2 (front-left, tilted) = track 3 */}
        {renderCard(2, card2Ref)}

        {/* Front glass panel with playlist name & total duration */}
        <div ref={frontRef} id="fc-folder-front" className="fc-folder-front">
          <div className="fc-front-meta">
            <p className="fc-front-title">{title || "Playlist"}</p>
            <p className="fc-front-duration">{formattedDuration}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface FolderCoverMountHandle {
  update: (props: PlaylistFolderCoverProps) => void;
  unmount: () => void;
}

export function mountPlaylistFolderCover(
  container: HTMLElement,
  initialProps: PlaylistFolderCoverProps
): FolderCoverMountHandle {
  let root: Root | null = createRoot(container);
  root.render(<PlaylistFolderCover {...initialProps} />);
  return {
    update(nextProps: PlaylistFolderCoverProps) {
      if (root) {
        root.render(<PlaylistFolderCover {...nextProps} />);
      }
    },
    unmount() {
      const toUnmount = root;
      root = null;
      if (toUnmount) {
        queueMicrotask(() => {
          toUnmount.unmount();
        });
      }
    },
  };
}

if (typeof window !== "undefined") {
  (window as any).__mountPlaylistFolderCover = mountPlaylistFolderCover;
}

