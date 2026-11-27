import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock,
  Globe,
  Headphones,
  Loader2,
  Moon,
  MoreHorizontal,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Share2,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  DUB_LANGUAGES,
  DUB_LANG_CHANGE_EVENT,
  getDubLanguageMeta,
  getPreferredDubLang,
  notifyDubSwitchStatus,
  notifyDubbableMediaStarted,
  openDubLanguageBar,
  setPreferredDubLang,
} from "../utils/dubLanguageStore";
import Audiobook3DShowcase, { type ShowcaseAudiobook } from "./Audiobook3DShowcase";

interface SpotifyBookChapter {
  index: number;
  id: string;
  title: string;
  durationSec: number;
  startOffsetSec: number;
}

interface SpotifyEdition {
  id: string;
  title: string;
  authors: string[];
  artworkUrl: string;
  durationSec: number;
}

interface SpotifyRelatedBook {
  id: string;
  title: string;
  authors: string[];
  artworkUrl: string;
  accentColor: string;
  durationSec: number;
  rating: { average: number; totalRatings: number } | null;
}

interface SpotifyAudiobook {
  id: string;
  uri: string;
  title: string;
  authors: string[];
  narrators: string[];
  publisher: string;
  description: string;
  copyrightText?: string;
  edition?: string;
  sampleDurationSec?: number;
  artworkUrl: string;
  accentColor: string;
  durationSec: number;
  publishDate: string;
  rating: { average: number; totalRatings: number } | null;
  genres: string[];
  shareUrl: string;
  isExplicit: boolean;
  chapterCount?: number;
  chapters?: SpotifyBookChapter[];
  spotifyEditions?: SpotifyEdition[];
  moreLikeThis?: SpotifyRelatedBook[];
}

interface AudiobookDiscoveryFeed {
  greatFirst?: SpotifyAudiobook[];
  newTrending?: SpotifyAudiobook[];
  listenBeforeWatch?: SpotifyAudiobook[];
  forYou?: SpotifyAudiobook[];
  featured: SpotifyAudiobook[];
  selfHelp: SpotifyAudiobook[];
  fiction: SpotifyAudiobook[];
  business: SpotifyAudiobook[];
  classics: SpotifyAudiobook[];
  totalAvailable: number;
}

interface ResolvedAudiobookChapter {
  index: number;
  title: string;
  durationSec: number;
  streamUrl: string;
}

interface ResolvedAudiobookStream {
  id: string;
  lang: string;
  langLabel: string;
  title: string;
  author: string;
  audioUrl: string;
  fullAudioUrl: string | null;
  directMp3Url?: string | null;
  youtubeVideoId?: string | null;
  youtubeStreamUrl?: string | null;
  sampleAudioUrl: string | null;
  fallbackUrls?: string[];
  source: "youtube" | "archive" | "librivox" | "itunes" | "spotify_sample";
  isFullBook: boolean;
  durationSec: number;
  chapters: ResolvedAudiobookChapter[];
}

interface ListeningProgressEntry {
  book: SpotifyAudiobook;
  currentTimeSec: number;
  durationSec: number;
  chapterIndex: number;
  lang?: string;
  updatedAt: number;
}

type CategoryKey =
  | "all"
  | "selfHelp"
  | "fiction"
  | "business"
  | "classics"
  | "saved";

const SAVED_STORAGE_KEY = "hpx_saved_audiobooks_v1";
const PROGRESS_STORAGE_KEY = "hpx_audiobooks_progress_v1";
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

// Authentic Spotify Desktop Genre Hub (open.spotify.com/genre/0JQ5DAqbMKFETqK4t8f1n3) Category Tiles
const SPOTIFY_AUDIOBOOK_GENRES: Array<{
  id: string;
  label: string;
  bg: string;
  query: string;
  feedBucket: keyof Pick<
    AudiobookDiscoveryFeed,
    "fiction" | "selfHelp" | "business" | "classics" | "featured"
  >;
}> = [
  { id: "fiction", label: "Fiction & Literature", bg: "#8D67AB", query: "Fiction novel bestseller", feedBucket: "fiction" },
  { id: "selfhelp", label: "Self-Help", bg: "#148A08", query: "Self-help habits mindset", feedBucket: "selfHelp" },
  { id: "mystery", label: "Mystery & Thriller", bg: "#BA2636", query: "Mystery thriller detective", feedBucket: "fiction" },
  { id: "scifi", label: "Sci-Fi & Fantasy", bg: "#1E3264", query: "Sci-fi fantasy epic", feedBucket: "fiction" },
  { id: "business", label: "Business & Careers", bg: "#0D73EC", query: "Business finance leadership", feedBucket: "business" },
  { id: "biography", label: "Biography & Memoir", bg: "#B06239", query: "Biography memoir true story", feedBucket: "business" },
  { id: "romance", label: "Romance", bg: "#E1118C", query: "Romance love story bestseller", feedBucket: "featured" },
  { id: "classics", label: "Classics & Philosophy", bg: "#477D95", query: "Classic literature philosophy", feedBucket: "classics" },
];

const FALLBACK_CARD_TINTS = [
  "#173b4d", // deep ocean blue (like Twisted Love)
  "#123d31", // deep forest teal (like Dear Debbie)
  "#2a2a2a", // sleek dark charcoal (like 101 Essays)
  "#0e433c", // emerald teal (like Little Women)
  "#680f14", // deep crimson (like Thursday Murder Club / Millionaire Mindset)
  "#382348", // deep plum
];

function hashId(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * Produces Spotify's signature rich dark color-tinted card background from any cover accent hex,
 * guaranteeing crisp contrast for white typography & controls just like the Spotify mobile feed.
 */
function buildSpotifyCardSurface(hex?: string, seedId = ""): {
  background: string;
  solid: string;
} {
  const fallback = FALLBACK_CARD_TINTS[hashId(seedId) % FALLBACK_CARD_TINTS.length];
  const validHex = hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;

  const r = parseInt(validHex.slice(1, 3), 16);
  const g = parseInt(validHex.slice(3, 5), 16);
  const b = parseInt(validHex.slice(5, 7), 16);

  // If the color is almost pure black or pure white, use a tasteful Spotify card tone
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  if (sat < 0.08) {
    // Crisp dark neutral charcoal like Spotify's "101 Essays" card
    return {
      solid: "#292929",
      background: "linear-gradient(180deg, #2e2e2e 0%, #242424 100%)",
    };
  }

  // Target luminance around 0.22–0.28 so rich reds/teals/blues stay vibrant yet dark enough for white text
  const targetLum = 0.23;
  const scale = lum > 0.04 ? Math.min(1.15, Math.max(0.32, targetLum / lum)) : 1;

  const tr = Math.min(138, Math.max(16, Math.round(r * scale)));
  const tg = Math.min(115, Math.max(16, Math.round(g * scale)));
  const tb = Math.min(130, Math.max(18, Math.round(b * scale)));

  const br = Math.max(12, Math.round(tr * 0.72));
  const bg = Math.max(12, Math.round(tg * 0.72));
  const bb = Math.max(14, Math.round(tb * 0.72));

  return {
    solid: `rgb(${tr}, ${tg}, ${tb})`,
    background: `linear-gradient(180deg, rgb(${tr}, ${tg}, ${tb}) 0%, rgb(${br}, ${bg}, ${bb}) 100%)`,
  };
}

function formatDuration(sec?: number): string {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  if (total <= 0) return "";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) {
    return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
  }
  return `${Math.max(1, mins)} min`;
}

// Exact Spotify Mobile Card format: "10 hrs, 45 mins" / "7 hrs, 40 mins" / "30 mins"
function formatSpotifyCardDuration(sec?: number): string {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  if (total <= 0) return "";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) {
    const hLabel = hrs === 1 ? "1 hr" : `${hrs} hrs`;
    const mLabel = mins === 1 ? "1 min" : `${mins} mins`;
    return mins > 0 ? `${hLabel}, ${mLabel}` : hLabel;
  }
  const safeMins = Math.max(1, mins);
  return safeMins === 1 ? "1 min" : `${safeMins} mins`;
}

// Exact Spotify Mobile Card date format: "21 Aug 2018", "3 Sept 2020", "7 Jun 2022"
function formatSpotifyCardDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sept",
    "Oct",
    "Nov",
    "Dec",
  ];
  const day = d.getUTCDate();
  const mon = months[d.getUTCMonth()];
  const yr = d.getUTCFullYear();
  const nowYr = new Date().getUTCFullYear();
  return yr === nowYr ? `${day} ${mon}` : `${day} ${mon} ${yr}`;
}

function formatChapterDuration(sec?: number): string {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  if (total <= 0) return "";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatTimestamp(sec?: number): string {
  const total = Math.max(0, Math.floor(Number(sec || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatRemaining(currentSec: number, totalSec: number): string {
  const rem = Math.max(0, totalSec - currentSec);
  if (rem < 60) return "Almost done";
  return `${formatDuration(rem)} left`;
}

function formatFullDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return String(d.getFullYear());
  }
}

function formatRatingCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function safeImageUrl(url?: string): string {
  if (!url) return "";
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {}
  return "";
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getLivePlaybackPosition(): { pos: number; dur: number } {
  try {
    const store = (window as any).__spotizTimeStore?.getState?.();
    if (store && typeof store.position === "number" && Number.isFinite(store.position)) {
      return {
        pos: Math.max(0, store.position),
        dur: typeof store.duration === "number" && Number.isFinite(store.duration) ? store.duration : 0,
      };
    }
    const ctx = (window as any).__spotizPlayerContext;
    const audio: HTMLAudioElement | null = ctx?.audioElement || null;
    if (audio && Number.isFinite(audio.currentTime) && !audio.src.includes("silent.wav")) {
      return {
        pos: Math.max(0, audio.currentTime),
        dur: Number.isFinite(audio.duration) ? audio.duration : 0,
      };
    }
  } catch {}
  return { pos: 0, dur: 0 };
}

function toBookStub(
  item: SpotifyRelatedBook | SpotifyEdition,
  fallbackAccent = "#2a2a2a"
): SpotifyAudiobook {
  return {
    id: item.id,
    uri: `spotify:show:${item.id}`,
    title: item.title,
    authors: item.authors || [],
    narrators: [],
    publisher: "Spotify Audiobooks",
    description: "",
    artworkUrl: item.artworkUrl,
    accentColor: ("accentColor" in item && item.accentColor) || fallbackAccent,
    durationSec: item.durationSec || 0,
    publishDate: "",
    rating: "rating" in item ? item.rating : null,
    genres: [],
    shareUrl: `https://open.spotify.com/show/${item.id}`,
    isExplicit: false,
  };
}

const AudiobookArtwork: React.FC<{
  src?: string;
  title: string;
  className?: string;
}> = ({ src, title, className = "" }) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = safeImageUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#282828] via-[#1c1c1c] to-[#121212] text-[#a7a7a7] p-3 text-center ${className}`}
      >
        <BookOpen className="w-7 h-7 mb-1.5 text-[#1ed760]/80" />
        <span className="text-[11px] font-medium line-clamp-2 text-[#d4d4d4]">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
};

export const HeadPhonixAudiobookExperience: React.FC = () => {
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [feed, setFeed] = useState<AudiobookDiscoveryFeed | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<CategoryKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SpotifyAudiobook[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);

  const [selectedBook, setSelectedBook] = useState<SpotifyAudiobook | null>(null);
  const [selectedLang, setSelectedLang] = useState<string>(() => getPreferredDubLang());
  const [headerLangMenuOpen, setHeaderLangMenuOpen] = useState(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [cardMenuBookId, setCardMenuBookId] = useState<string | null>(null);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [chaptersExpanded, setChaptersExpanded] = useState(false);
  const [chapterSearch, setChapterSearch] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [resolvedStream, setResolvedStream] = useState<ResolvedAudiobookStream | null>(null);
  const [resolvingPlayId, setResolvingPlayId] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);

  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activeBookMode, setActiveBookMode] = useState<"full" | "sample" | "mp3">("full");
  const [activeLang, setActiveLang] = useState<string>(() => getPreferredDubLang());
  const [activeChapterIdx, setActiveChapterIdx] = useState<number>(0);
  const [livePositionSec, setLivePositionSec] = useState<number>(0);
  const [isPlayingGlobal, setIsPlayingGlobal] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);

  const [savedBooks, setSavedBooks] = useState<SpotifyAudiobook[]>(() =>
    readJsonStorage<SpotifyAudiobook[]>(SAVED_STORAGE_KEY, [])
  );
  const [progressMap, setProgressMap] = useState<Record<string, ListeningProgressEntry>>(() =>
    readJsonStorage<Record<string, ListeningProgressEntry>>(PROGRESS_STORAGE_KEY, {})
  );

  const rootContainerRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const activeBookRef = useRef<SpotifyAudiobook | null>(null);
  const selectedBookRef = useRef<SpotifyAudiobook | null>(null);
  const activeChapterRef = useRef<number>(0);
  const activeLangRef = useRef<string>(getPreferredDubLang());
  const resolveCacheRef = useRef<Map<string, ResolvedAudiobookStream>>(new Map());
  const inflightResolveRef = useRef<Map<string, Promise<ResolvedAudiobookStream | null>>>(new Map());
  const playAudiobookRef = useRef<any>(null);

  useEffect(() => {
    selectedBookRef.current = selectedBook;
  }, [selectedBook]);

  // Dismiss popovers on outside click or Escape
  useEffect(() => {
    if (!headerLangMenuOpen && !optionsMenuOpen && !cardMenuBookId) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (headerLangMenuOpen && langMenuRef.current && !langMenuRef.current.contains(target)) {
        setHeaderLangMenuOpen(false);
      }
      if (optionsMenuOpen && optionsMenuRef.current && !optionsMenuRef.current.contains(target)) {
        setOptionsMenuOpen(false);
      }
      if (cardMenuBookId) {
        const el = e.target as HTMLElement | null;
        if (!el?.closest?.("[data-card-overflow-menu='true']")) {
          setCardMenuBookId(null);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHeaderLangMenuOpen(false);
        setOptionsMenuOpen(false);
        setCardMenuBookId(null);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [headerLangMenuOpen, optionsMenuOpen, cardMenuBookId]);

  // Locate #spotiz-native-audiobooks-container whenever the user switches to Audiobooks tab
  useEffect(() => {
    const syncContainer = () => {
      const el = document.getElementById("spotiz-native-audiobooks-container");
      setPortalTarget((prev) => (prev === el ? prev : el));
    };

    syncContainer();
    const observer = new MutationObserver(syncContainer);
    observer.observe(document.body, { childList: true, subtree: true });

    const onTabChange = () => {
      syncContainer();
      setTimeout(syncContainer, 60);
    };
    window.addEventListener("spotiz:home-tab-change", onTabChange);
    return () => {
      observer.disconnect();
      window.removeEventListener("spotiz:home-tab-change", onTabChange);
    };
  }, []);

  // Load live Spotify Audiobooks discovery feed when container mounts
  const loadDiscoveryFeed = useCallback(async () => {
    if (feed || loadingFeed) return;
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const res = await fetch("/api/audiobooks/discover");
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Failed to load Spotify Audiobooks");
      }
      setFeed(json.data as AudiobookDiscoveryFeed);
    } catch (err: any) {
      setFeedError(err?.message || "Unable to load Spotify Audiobooks right now.");
    } finally {
      setLoadingFeed(false);
    }
  }, [feed, loadingFeed]);

  useEffect(() => {
    if (portalTarget && !feed && !loadingFeed) {
      loadDiscoveryFeed();
    }
  }, [portalTarget, feed, loadingFeed, loadDiscoveryFeed]);

  // Debounced live Spotify Audiobooks search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchTotal(0);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      if (searchAbortRef.current) searchAbortRef.current.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      try {
        const res = await fetch(`/api/audiobooks/search?q=${encodeURIComponent(q)}&limit=30`, {
          signal: ctrl.signal,
        });
        const json = await res.json();
        if (res.ok && json?.success) {
          setSearchResults(json.data?.audiobooks || []);
          setSearchTotal(Number(json.data?.totalCount || 0));
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setSearchResults([]);
        }
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Persist saved books
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedBooks.slice(0, 80)));
    } catch {}
  }, [savedBooks]);

  // Sync live playback position, active Spotify chapter, and resume progress
  useEffect(() => {
    const syncPlayback = () => {
      try {
        const ctx = (window as any).__spotizPlayerContext;
        const curTrack = ctx?.track || ctx?.currentTrack;
        const curId = String(curTrack?.id || "");
        const isCurrentAb = curId.startsWith("ab_sp_");

        if (isCurrentAb) {
          const spId = curId
            .replace(/^ab_sp_/, "")
            .split("_lang_")[0]
            .split("_ch_")[0]
            .replace(/_sample$/, "")
            .replace(/_mp3$/, "");
          setActiveBookId(spId);
          setActiveBookMode(
            curId.endsWith("_sample") ? "sample" : curId.endsWith("_mp3") ? "mp3" : "full"
          );
          setIsPlayingGlobal(Boolean(ctx?.isPlaying));

          const { pos, dur } = getLivePlaybackPosition();
          setLivePositionSec(pos);

          const bookObj = activeBookRef.current;
          if (bookObj && bookObj.id === spId && pos > 3 && !curId.endsWith("_sample")) {
            if (Array.isArray(bookObj.chapters) && bookObj.chapters.length > 0) {
              let foundIdx = 0;
              for (let i = 0; i < bookObj.chapters.length; i++) {
                if (pos >= bookObj.chapters[i].startOffsetSec) foundIdx = i;
                else break;
              }
              activeChapterRef.current = foundIdx;
              setActiveChapterIdx(foundIdx);
            }

            const totalDur = dur > 10 ? Math.round(dur) : bookObj.durationSec || 0;
            setProgressMap((prev) => {
              const next = {
                ...prev,
                [spId]: {
                  book: bookObj,
                  currentTimeSec: Math.floor(pos),
                  durationSec: totalDur,
                  chapterIndex: activeChapterRef.current,
                  lang: activeLangRef.current,
                  updatedAt: Date.now(),
                },
              };
              try {
                localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
              } catch {}
              return next;
            });
          }
        } else {
          setActiveBookId(null);
          setIsPlayingGlobal(false);
        }
      } catch {}
    };

    const interval = setInterval(syncPlayback, 1500);
    return () => clearInterval(interval);
  }, []);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepEndsAt) {
      setSleepRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        setSleepEndsAt(null);
        setSleepMinutes(0);
        try {
          const ctx = (window as any).__spotizPlayerContext;
          if (ctx?.pause) ctx.pause();
        } catch {}
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sleepEndsAt]);

  const toggleSaveBook = useCallback((book: SpotifyAudiobook) => {
    setSavedBooks((prev) => {
      const exists = prev.some((b) => b.id === book.id);
      if (exists) return prev.filter((b) => b.id !== book.id);
      return [book, ...prev];
    });
  }, []);

  const isSaved = useCallback(
    (id: string) => savedBooks.some((b) => b.id === id),
    [savedBooks]
  );

  const fetchResolvedStream = useCallback(
    async (book: SpotifyAudiobook, lang = "original"): Promise<ResolvedAudiobookStream | null> => {
      const cacheKey = `${book.id}::${lang}`;
      const cached = resolveCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const existing = inflightResolveRef.current.get(cacheKey);
      if (existing) return existing;

      const promise = (async () => {
        try {
          const res = await fetch(
            `/api/audiobooks/${encodeURIComponent(book.id)}/resolve?title=${encodeURIComponent(
              book.title
            )}&author=${encodeURIComponent(book.authors[0] || "")}&duration=${book.durationSec || 0}&lang=${encodeURIComponent(lang)}`
          );
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.success || !json.data) return null;
          const data = json.data as ResolvedAudiobookStream;
          resolveCacheRef.current.set(cacheKey, data);
          return data;
        } catch {
          return null;
        } finally {
          inflightResolveRef.current.delete(cacheKey);
        }
      })();

      inflightResolveRef.current.set(cacheKey, promise);
      return promise;
    },
    []
  );

  const prewarmBook = useCallback(
    (book: SpotifyAudiobook) => {
      const prefLang = getPreferredDubLang();
      const cacheKey = `${book.id}::${prefLang}`;
      if (resolveCacheRef.current.has(cacheKey) || inflightResolveRef.current.has(cacheKey)) return;
      fetchResolvedStream(book, prefLang).catch(() => {});
    },
    [fetchResolvedStream]
  );

  const openBookDetail = useCallback(
    async (book: SpotifyAudiobook) => {
      const globalLang = getPreferredDubLang();
      setSelectedBook(book);
      setSelectedLang(globalLang);
      setAboutExpanded(false);
      setChaptersExpanded(false);
      setChapterSearch("");
      setOptionsMenuOpen(false);
      setHeaderLangMenuOpen(false);
      setCardMenuBookId(null);
      setCopiedShare(false);

      const cachedStream = resolveCacheRef.current.get(`${book.id}::${globalLang}`) || null;
      setResolvedStream(cachedStream);
      setPlayError(null);
      setLoadingDetail(true);

      requestAnimationFrame(() => {
        try {
          rootContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch {}
      });

      try {
        const [detailRes, resolved] = await Promise.all([
          fetch(`/api/audiobooks/${encodeURIComponent(book.id)}`).catch(() => null),
          cachedStream ? Promise.resolve(cachedStream) : fetchResolvedStream(book, globalLang),
        ]);

        if (detailRes && detailRes.ok) {
          const dJson = await detailRes.json().catch(() => null);
          if (dJson?.success && dJson.data) {
            const enriched = { ...book, ...dJson.data } as SpotifyAudiobook;
            setSelectedBook((prev) => (prev && prev.id === book.id ? enriched : prev));
            if (activeBookRef.current?.id === book.id) {
              activeBookRef.current = enriched;
            }
          }
        }
        if (resolved) {
          setResolvedStream(resolved);
        }
      } finally {
        setLoadingDetail(false);
      }
    },
    [fetchResolvedStream]
  );

  const playAudiobook = useCallback(
    async (
      book: SpotifyAudiobook,
      options?: {
        mode?: "full" | "mp3" | "sample";
        lang?: string;
        chapterIndex?: number;
        seekOffsetSec?: number;
        resume?: boolean;
        suppressLanguageBar?: boolean;
      }
    ) => {
      const mode = options?.mode || "full";
      const lang = options?.lang || getPreferredDubLang();
      const chapterIndex = options?.chapterIndex ?? 0;

      const ctx = (window as any).__spotizPlayerContext;
      const curTrackId = String(ctx?.track?.id || "");
      const isSameBookAndLang =
        curTrackId.startsWith(`ab_sp_${book.id}`) &&
        activeLangRef.current === lang &&
        ((mode === "sample" && curTrackId.endsWith("_sample")) ||
          (mode === "mp3" && curTrackId.endsWith("_mp3")) ||
          (mode === "full" && !curTrackId.endsWith("_sample") && !curTrackId.endsWith("_mp3")));

      if (
        typeof options?.seekOffsetSec === "number" &&
        isSameBookAndLang &&
        ctx &&
        typeof ctx.seek === "function"
      ) {
        activeChapterRef.current = chapterIndex;
        setActiveChapterIdx(chapterIndex);
        ctx.seek(options.seekOffsetSec);
        if (!ctx.isPlaying && typeof ctx.resume === "function") {
          ctx.resume();
        }
        if (typeof ctx.setIsFullscreenOpen === "function") {
          ctx.setIsFullscreenOpen(true);
        }
        if (!options?.suppressLanguageBar) {
          notifyDubbableMediaStarted({
            id: `${book.id}_ch_${chapterIndex}`,
            title: book.title,
            subtitle: book.authors[0] || book.publisher || "",
            mediaType: "audiobook",
            lang,
          });
        }
        return;
      }

      if (
        options?.chapterIndex === undefined &&
        options?.seekOffsetSec === undefined &&
        isSameBookAndLang &&
        ctx &&
        typeof ctx.togglePlay === "function"
      ) {
        const wasPlaying = Boolean(ctx.isPlaying);
        ctx.togglePlay();
        if (!wasPlaying && typeof ctx.setIsFullscreenOpen === "function") {
          ctx.setIsFullscreenOpen(true);
        }
        return;
      }

      // Synchronously unlock browser audio playback inside the click gesture tick
      try {
        if ((window as any).__echoAudioCtx && (window as any).__echoAudioCtx.state === "suspended") {
          (window as any).__echoAudioCtx.resume().catch(() => {});
        }
        const rawAudio: HTMLAudioElement | null = ctx?.audioElement || null;
        if (rawAudio && rawAudio.paused && !rawAudio.getAttribute("src")) {
          rawAudio.src = "/silent.wav";
          rawAudio.muted = true;
          rawAudio
            .play()
            .then(() => {
              rawAudio.pause();
              rawAudio.muted = false;
            })
            .catch(() => {
              rawAudio.muted = false;
            });
        }
      } catch {}

      setResolvingPlayId(book.id);
      setPlayError(null);

      try {
        let streamInfo =
          (resolvedStream && resolvedStream.id === book.id && resolvedStream.lang === lang
            ? resolvedStream
            : null) ||
          resolveCacheRef.current.get(`${book.id}::${lang}`) ||
          null;

        if (!streamInfo) {
          streamInfo = await fetchResolvedStream(book, lang);
        }
        if (!streamInfo) {
          throw new Error("No playable stream found for this audiobook right now.");
        }
        if (selectedBook?.id === book.id) {
          setResolvedStream(streamInfo);
        }

        const isMultiFileDirectMp3 = mode === "mp3" && streamInfo.chapters.length > 1;
        const chosenDirectChapter = isMultiFileDirectMp3
          ? streamInfo.chapters[Math.min(chapterIndex, streamInfo.chapters.length - 1)]
          : null;

        let targetStreamUrl: string | null = null;
        if (mode === "sample") {
          targetStreamUrl = streamInfo.sampleAudioUrl || streamInfo.audioUrl;
        } else if (mode === "mp3") {
          targetStreamUrl =
            chosenDirectChapter?.streamUrl ||
            streamInfo.directMp3Url ||
            streamInfo.audioUrl;
        } else {
          targetStreamUrl =
            streamInfo.audioUrl ||
            streamInfo.youtubeStreamUrl ||
            streamInfo.directMp3Url ||
            streamInfo.sampleAudioUrl;
        }

        if (!targetStreamUrl) {
          throw new Error("No playable audio source found for this audiobook.");
        }

        const orderedFallbacks = Array.from(
          new Set(
            (mode === "sample"
              ? [streamInfo.sampleAudioUrl, streamInfo.audioUrl]
              : mode === "mp3"
              ? [targetStreamUrl, streamInfo.youtubeStreamUrl, streamInfo.sampleAudioUrl]
              : [
                  targetStreamUrl,
                  ...(streamInfo.fallbackUrls || []),
                  streamInfo.directMp3Url,
                  streamInfo.sampleAudioUrl,
                ]
            ).filter((u): u is string => Boolean(u))
          )
        );

        try {
          (window as any).__spotizPodcastVideoActive = false;
          window.dispatchEvent(new CustomEvent("spotiz:podcast-video-inactive"));
        } catch {}

        const trackDuration =
          mode === "sample"
            ? book.sampleDurationSec || 120
            : chosenDirectChapter?.durationSec || streamInfo.durationSec || book.durationSec || 3600;

        const langTag = lang !== "original" ? ` (${streamInfo.langLabel})` : "";
        const trackTitle =
          mode === "sample"
            ? `${book.title} (Preview)`
            : `${book.title}${langTag}`;

        const art = safeImageUrl(book.artworkUrl) || "/spotiz-premium-headphone-512.png";
        const savedProgress = progressMap[book.id];
        const resumeAt =
          typeof options?.seekOffsetSec === "number"
            ? options.seekOffsetSec
            : options?.resume &&
              mode !== "sample" &&
              savedProgress &&
              savedProgress.currentTimeSec > 10
            ? savedProgress.currentTimeSec
            : 0;

        const idSuffix =
          mode === "sample"
            ? "_sample"
            : mode === "mp3"
            ? "_mp3"
            : lang !== "original"
            ? `_lang_${lang}`
            : "";

        const primaryTrack = {
          id: `ab_sp_${book.id}${idSuffix}`,
          title: trackTitle,
          artist: book.authors.join(", ") || book.publisher || "Spotify Audiobook",
          album: book.publisher || "Spotify Audiobooks",
          duration: trackDuration,
          streamUrl: targetStreamUrl,
          audioUrl: targetStreamUrl,
          url: targetStreamUrl,
          fallbackUrls: orderedFallbacks,
          image: art,
          images: { small: art, medium: art, large: art },
          provider: "audiobook",
          color: book.accentColor || "#1ed760",
          isAudiobook: true,
          isPodcastEpisode: false,
          spotifyId: book.id,
          _resumeTime: resumeAt > 0 ? resumeAt : undefined,
        };

        activeBookRef.current = book;
        activeChapterRef.current = chapterIndex;
        activeLangRef.current = lang;
        setActiveBookId(book.id);
        setActiveBookMode(mode);
        setActiveLang(lang);
        setActiveChapterIdx(chapterIndex);
        setIsPlayingGlobal(true);

        if (ctx && typeof ctx.playTrack === "function") {
          await ctx.playTrack(primaryTrack, [primaryTrack]);
          if (typeof ctx.setPlaybackRate === "function" && playbackSpeed !== 1) {
            ctx.setPlaybackRate(playbackSpeed);
          }
          // Automatically open the Full Player whenever an Audiobook plays or switches!
          if (typeof ctx.setIsFullscreenOpen === "function") {
            ctx.setIsFullscreenOpen(true);
          }
        }

        // Show cinema-style 4-second dub language bar INSIDE the Full Player!
        if (!options?.suppressLanguageBar) {
          notifyDubbableMediaStarted({
            id: `${book.id}_${Date.now()}`,
            title: book.title,
            subtitle: book.authors[0] || book.publisher || "",
            mediaType: "audiobook",
            lang,
          });
        }

        if (resumeAt > 0) {
          setTimeout(() => {
            if (typeof ctx?.seek === "function") {
              ctx.seek(resumeAt);
            }
          }, 700);
        }
      } catch (err: any) {
        setPlayError(err?.message || "Could not start playback for this audiobook.");
      } finally {
        setResolvingPlayId(null);
      }
    },
    [fetchResolvedStream, playbackSpeed, progressMap, resolvedStream, selectedBook]
  );

  useEffect(() => {
    playAudiobookRef.current = playAudiobook;
  }, [playAudiobook]);

  // Listen to global dub language changes (from the Full Player cinema bar or header switcher)
  useEffect(() => {
    const onGlobalDubLangChange = async (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const nextLang = String(detail?.lang || "original");
      setSelectedLang(nextLang);
      setPlayError(null);

      const openBook = selectedBookRef.current;
      if (openBook) {
        fetchResolvedStream(openBook, nextLang)
          .then((res) => {
            if (res && selectedBookRef.current?.id === openBook.id) {
              setResolvedStream(res);
            }
          })
          .catch(() => {});
      }

      if (detail?.triggerPlaybackSwitch !== false) {
        const ctx = (window as any).__spotizPlayerContext;
        const curTrackId = String(ctx?.track?.id || "");
        const currentBook = activeBookRef.current;
        if (currentBook && curTrackId.startsWith("ab_sp_") && activeLangRef.current !== nextLang) {
          const { pos } = getLivePlaybackPosition();
          const langLabel = getDubLanguageMeta(nextLang).label;
          notifyDubSwitchStatus(true, `Switching to ${langLabel}...`);
          try {
            if (typeof playAudiobookRef.current === "function") {
              await playAudiobookRef.current(currentBook, {
                mode: "full",
                lang: nextLang,
                seekOffsetSec: pos > 3 ? Math.floor(pos) : undefined,
                suppressLanguageBar: true,
              });
            }
          } finally {
            notifyDubSwitchStatus(false);
          }
        }
      }
    };

    window.addEventListener(DUB_LANG_CHANGE_EVENT, onGlobalDubLangChange);
    return () => window.removeEventListener(DUB_LANG_CHANGE_EVENT, onGlobalDubLangChange);
  }, [fetchResolvedStream]);

  const handleLanguageSelect = useCallback((langCode: string) => {
    setPreferredDubLang(langCode, { triggerPlaybackSwitch: true });
  }, []);

  const applySpeed = useCallback((speed: number) => {
    setPlaybackSpeed(speed);
    const ctx = (window as any).__spotizPlayerContext;
    if (ctx && typeof ctx.setPlaybackRate === "function") {
      ctx.setPlaybackRate(speed);
    }
    const audio: HTMLAudioElement | null = ctx?.audioElement || null;
    if (audio) {
      audio.playbackRate = speed;
    }
  }, []);

  const skipSeconds = useCallback((delta: number) => {
    const ctx = (window as any).__spotizPlayerContext;
    const { pos, dur } = getLivePlaybackPosition();
    const maxDur = dur > 0 ? dur : pos + Math.abs(delta);
    const nextPos = Math.max(0, Math.min(maxDur, pos + delta));
    if (ctx && typeof ctx.seek === "function") {
      ctx.seek(nextPos);
    }
  }, []);

  const applySleepTimer = useCallback((mins: number) => {
    setSleepMinutes(mins);
    if (mins <= 0) {
      setSleepEndsAt(null);
    } else {
      setSleepEndsAt(Date.now() + mins * 60 * 1000);
    }
  }, []);

  const handleSearchTrigger = useCallback((query: string) => {
    setSelectedBook(null);
    setActiveCategory("all");
    setSearchQuery(query);
    requestAnimationFrame(() => {
      try {
        rootContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch {}
    });
  }, []);

  const handleShareBook = useCallback(async (book: SpotifyAudiobook) => {
    const shareText = `${book.title} by ${book.authors.join(", ")} — Listen on Headphonix`;
    const shareLink = book.shareUrl || window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: book.title, text: shareText, url: shareLink });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {}
  }, []);

  const continueListening = useMemo(() => {
    return Object.values(progressMap)
      .filter((entry) => entry?.book?.id && entry.currentTimeSec >= 5)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8);
  }, [progressMap]);

  const showcaseBooks = useMemo<SpotifyAudiobook[]>(() => {
    if (!feed) return [];
    const pool = [
      ...(feed.greatFirst || []),
      ...(feed.newTrending || []),
      ...(feed.forYou || []),
      ...(feed.featured || []),
    ];
    const seen = new Set<string>();
    const curated: SpotifyAudiobook[] = [];
    for (const item of pool) {
      if (!item?.id || seen.has(item.id)) continue;
      if (!item.artworkUrl) continue;
      seen.add(item.id);
      curated.push(item);
      if (curated.length >= 12) break;
    }
    return curated;
  }, [feed]);

  const showcaseBookById = useMemo(() => {
    const map = new Map<string, SpotifyAudiobook>();
    showcaseBooks.forEach((b) => map.set(b.id, b));
    return map;
  }, [showcaseBooks]);

  const handleShowcasePlay = useCallback(
    (book: ShowcaseAudiobook) => {
      const fullBook = showcaseBookById.get(book.id);
      if (!fullBook) return;
      const progress = progressMap[fullBook.id];
      const hasProgress = Boolean(
        progress && progress.currentTimeSec > 10 && (progress.lang || "original") === selectedLang
      );
      playAudiobook(fullBook, {
        mode: "full",
        lang: selectedLang,
        resume: hasProgress,
      });
    },
    [playAudiobook, progressMap, selectedLang, showcaseBookById]
  );

  const handleShowcasePreview = useCallback(
    (book: ShowcaseAudiobook) => {
      const fullBook = showcaseBookById.get(book.id);
      if (!fullBook) return;
      playAudiobook(fullBook, { mode: "sample", lang: "original" });
    },
    [playAudiobook, showcaseBookById]
  );

  const handleShowcaseToggleSave = useCallback(
    (book: ShowcaseAudiobook) => {
      const fullBook = showcaseBookById.get(book.id);
      if (!fullBook) return;
      toggleSaveBook(fullBook);
    },
    [showcaseBookById, toggleSaveBook]
  );

  const handleShowcaseOpenDetails = useCallback(
    (book: ShowcaseAudiobook) => {
      const fullBook = showcaseBookById.get(book.id);
      if (!fullBook) return;
      openBookDetail(fullBook);
    },
    [openBookDetail, showcaseBookById]
  );

  const handleShowcasePrewarm = useCallback(
    (book: ShowcaseAudiobook) => {
      const fullBook = showcaseBookById.get(book.id);
      if (!fullBook) return;
      prewarmBook(fullBook);
    },
    [prewarmBook, showcaseBookById]
  );

  if (!portalTarget) return null;

  const renderDubDropdown = () => {
    const activeMeta = getDubLanguageMeta(selectedLang);
    return (
      <div ref={langMenuRef} className="relative">
        <button
          type="button"
          onClick={() => setHeaderLangMenuOpen((v) => !v)}
          aria-expanded={headerLangMenuOpen}
          aria-haspopup="listbox"
          className="group inline-flex items-center gap-2 px-3.5 h-9 sm:h-10 rounded-lg bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/[0.14] hover:border-white/[0.28] text-xs sm:text-[13px] text-white transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
          title="Change global audio track language for all audiobooks"
        >
          <Globe className="w-3.5 h-3.5 text-white/55 group-hover:text-white/85 transition-colors shrink-0" />
          <span className="text-[11px] uppercase tracking-[0.08em] text-white/45 font-medium hidden sm:inline">
            Audio
          </span>
          <span className="w-px h-3 bg-white/[0.14] hidden sm:inline-block" />
          <span className="font-medium text-white tracking-[-0.01em]">{activeMeta.label}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-white/50 transition-transform duration-200 shrink-0 ${
              headerLangMenuOpen ? "rotate-180 text-white" : ""
            }`}
          />
        </button>

        {headerLangMenuOpen && (
          <div
            role="listbox"
            className="absolute right-0 mt-2 w-60 max-h-80 overflow-y-auto rounded-xl bg-[#161618]/95 backdrop-blur-2xl border border-white/[0.11] shadow-[0_20px_50px_rgba(0,0,0,0.78)] py-1.5 z-50"
          >
            <div className="px-3.5 pt-1.5 pb-2 mb-1 border-b border-white/[0.07] flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Audio Track
              </span>
              <span className="text-[10px] text-white/35">All books</span>
            </div>
            <div className="px-1.5 space-y-0.5">
              {DUB_LANGUAGES.map((lang) => {
                const active = selectedLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      handleLanguageSelect(lang.code);
                      setHeaderLangMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                      active
                        ? "bg-white/[0.12] text-white font-semibold"
                        : "text-white/75 hover:bg-white/[0.06] hover:text-white font-normal"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-4 flex items-center justify-center shrink-0">
                        {active && <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />}
                      </span>
                      <span className="truncate">{lang.label}</span>
                    </div>
                    {lang.nativeLabel !== lang.label && (
                      <span className={active ? "text-white/65 text-[11px]" : "text-white/35 text-[11px]"}>
                        {lang.nativeLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  /**
   * EXACT SPOTIFY COLOR-TINTED AUDIOBOOK PREVIEW CARD (matching all 4 user screenshots pixel-for-pixel!)
   * Features:
   * - Rich dynamic cover-extracted tinted rounded-2xl background
   * - Left square artwork (88x88) + Right bold title (line-clamp-3) + "Author • DD Mon YYYY • X hrs, Y mins" + top-right vertical •••
   * - 2-line clean synopsis excerpt
   * - Bottom row: Dark translucent "Preview audiobook" pill with VolumeX / Volume2 icon on left + circular "+" / green Check save button on right
   */
  const renderSpotifyTintedPreviewCard = (book: SpotifyAudiobook) => {
    const surface = buildSpotifyCardSurface(book.accentColor, book.id);
    const saved = isSaved(book.id);
    const isBusy = resolvingPlayId === book.id;
    const isPreviewingThis =
      activeBookId === book.id && activeBookMode === "sample" && isPlayingGlobal;
    const isMenuOpen = cardMenuBookId === book.id;

    const authorName = book.authors[0] || book.publisher || "Spotify Audiobook";
    const dateStr = formatSpotifyCardDate(book.publishDate);
    const durStr = formatSpotifyCardDuration(book.durationSec);
    const metaParts = [authorName, dateStr, durStr].filter(Boolean);
    const snippet =
      (book.description || "").replace(/\s+/g, " ").trim() ||
      `Listen to ${book.title} by ${authorName} — complete Spotify audiobook with official chapters and multi-language dubs.`;

    return (
      <article
        key={book.id}
        onClick={() => openBookDetail(book)}
        onMouseEnter={() => prewarmBook(book)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openBookDetail(book);
          }
        }}
        style={{ background: surface.background }}
        className="relative rounded-[18px] p-4 sm:p-5 text-left transition-transform duration-200 hover:brightness-[1.05] cursor-pointer select-none shadow-[0_10px_28px_rgba(0,0,0,0.38)]"
      >
        {/* Top Row: Square Cover + Title & Metadata + Vertical ••• */}
        <div className="flex items-start gap-3.5">
          <div className="w-[88px] h-[88px] sm:w-[96px] sm:h-[96px] rounded-[8px] overflow-hidden bg-black/30 shadow-[0_6px_18px_rgba(0,0,0,0.45)] shrink-0">
            <AudiobookArtwork src={book.artworkUrl} title={book.title} className="w-full h-full" />
          </div>

          <div className="flex-1 min-w-0 pt-0.5 pr-1">
            <h3 className="text-[16px] sm:text-[17px] font-bold text-white leading-[1.24] line-clamp-3">
              {book.title}
            </h3>
            <p className="text-[13px] text-white/75 leading-[1.38] mt-1 line-clamp-2 tabular-nums">
              {metaParts.join(" • ")}
            </p>
          </div>

          {/* Vertical 3-dots menu button */}
          <div className="relative shrink-0" data-card-overflow-menu="true">
            <button
              type="button"
              aria-label={`More options for ${book.title}`}
              onClick={(e) => {
                e.stopPropagation();
                setCardMenuBookId((prev) => (prev === book.id ? null : book.id));
              }}
              className="w-9 h-9 -mr-1.5 -mt-1 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-black/25 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {isMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 mt-1 w-52 rounded-xl bg-[#282828] border border-white/[0.08] shadow-[0_14px_36px_rgba(0,0,0,0.7)] p-1.5 z-40"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCardMenuBookId(null);
                    playAudiobook(book, {
                      mode: "full",
                      lang: getPreferredDubLang(),
                      resume: Boolean(progressMap[book.id]),
                    });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium text-white hover:bg-white/[0.1] cursor-pointer"
                >
                  <Play className="w-4 h-4 text-[#1ed760] fill-current" />
                  <span>Play full audiobook</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardMenuBookId(null);
                    playAudiobook(book, { mode: "sample", lang: "original" });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium text-white hover:bg-white/[0.1] cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-white/80" />
                  <span>Preview audiobook</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardMenuBookId(null);
                    toggleSaveBook(book);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium text-white hover:bg-white/[0.1] cursor-pointer"
                >
                  {saved ? <Check className="w-4 h-4 text-[#1ed760]" /> : <Plus className="w-4 h-4 text-white/80" />}
                  <span>{saved ? "Remove from Library" : "Save to Your Library"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardMenuBookId(null);
                    handleShareBook(book);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium text-white hover:bg-white/[0.1] cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-white/80" />
                  <span>Share</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Middle: 2-line Description Excerpt */}
        <p className="text-[14px] text-white/85 leading-[1.45] line-clamp-2 mt-3.5">
          {snippet}
        </p>

        {/* Bottom Row: "Preview audiobook" dark translucent pill + Circular "+" Save button */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation();
              playAudiobook(book, { mode: "sample", lang: "original" });
            }}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-black/35 hover:bg-black/55 active:scale-[0.98] text-[13px] font-semibold text-white transition-all cursor-pointer whitespace-nowrap"
          >
            {isBusy ? (
              <Loader2 className="w-4 h-4 animate-spin text-white" />
            ) : isPreviewingThis ? (
              <Volume2 className="w-4 h-4 text-[#1ed760]" />
            ) : (
              <VolumeX className="w-4 h-4 text-white/90" />
            )}
            <span>{isPreviewingThis ? "Pause preview" : "Preview audiobook"}</span>
          </button>

          <button
            type="button"
            aria-label={saved ? `Remove ${book.title} from library` : `Save ${book.title}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleSaveBook(book);
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              saved
                ? "bg-[#1ed760] text-black hover:bg-[#3be477]"
                : "border-2 border-white/85 text-white hover:border-white hover:scale-105"
            }`}
          >
            {saved ? (
              <Check className="w-4 h-4 stroke-[3]" />
            ) : (
              <Plus className="w-5 h-5 stroke-[2.25]" />
            )}
          </button>
        </div>
      </article>
    );
  };

  /**
   * Authentic Spotify Square Cover Shelf Card (used in "Great first audiobooks" on Mobile & Desktop carousels!)
   */
  const renderSpotifySquareCard = (
    book: SpotifyAudiobook,
    options?: { compact?: boolean; progressEntry?: ListeningProgressEntry }
  ) => {
    const compact = options?.compact ?? false;
    const progressEntry = options?.progressEntry;
    const isCurrent = activeBookId === book.id && activeBookMode !== "sample";
    const isBusy = resolvingPlayId === book.id;
    const authorText = book.authors[0] || book.publisher || "Spotify Audiobooks";
    const pct =
      progressEntry && progressEntry.durationSec > 0
        ? Math.min(100, Math.max(4, Math.round((progressEntry.currentTimeSec / progressEntry.durationSec) * 100)))
        : 0;

    return (
      <div
        key={book.id}
        onClick={() => openBookDetail(book)}
        onMouseEnter={() => prewarmBook(book)}
        onFocus={() => prewarmBook(book)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openBookDetail(book);
          }
        }}
        className={`group relative rounded-md p-1.5 sm:p-2.5 bg-transparent hover:bg-[#1f1f1f] transition-colors duration-200 cursor-pointer flex flex-col select-none ${
          compact ? "w-[152px] sm:w-[172px] lg:w-[188px] shrink-0" : "w-full"
        }`}
      >
        <div className="relative aspect-square w-full rounded-[8px] overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.48)] mb-2.5">
          <AudiobookArtwork src={book.artworkUrl} title={book.title} className="w-full h-full" />

          <button
            type="button"
            aria-label={isCurrent && isPlayingGlobal ? `Pause ${book.title}` : `Play ${book.title}`}
            onClick={(e) => {
              e.stopPropagation();
              playAudiobook(book, {
                mode: "full",
                lang: getPreferredDubLang(),
                chapterIndex: progressEntry?.chapterIndex,
                resume: Boolean(progressEntry || progressMap[book.id]),
              });
            }}
            className={`absolute bottom-2 right-2 w-11 h-11 rounded-full bg-[#1ed760] hover:bg-[#3be477] hover:scale-105 active:scale-95 text-black shadow-[0_8px_16px_rgba(0,0,0,0.45)] flex items-center justify-center transition-all duration-200 cursor-pointer ${
              isCurrent || isBusy
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0"
            }`}
          >
            {isBusy ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isCurrent && isPlayingGlobal ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>
        </div>

        <h3 className="text-[14px] sm:text-[15px] font-bold text-white leading-snug line-clamp-2">
          {book.title}
        </h3>
        <p className="text-[13px] text-[#b3b3b3] mt-0.5 truncate">{authorText}</p>

        {progressEntry && (
          <div className="mt-2 space-y-1">
            <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
              <div className="h-full rounded-full bg-[#1ed760]" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[11px] text-[#a7a7a7] tabular-nums truncate">
              {formatRemaining(progressEntry.currentTimeSec, progressEntry.durationSec)}
            </p>
          </div>
        )}
      </div>
    );
  };

  // Authentic Borderless Spotify Horizontal Shelf
  const renderHorizontalShelf = (
    title: string,
    books: SpotifyAudiobook[],
    options?: {
      onShowAll?: () => void;
      progressByBookId?: Record<string, ListeningProgressEntry>;
    }
  ) => {
    if (!books || books.length === 0) return null;
    return (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          {options?.onShowAll ? (
            <button
              type="button"
              onClick={options.onShowAll}
              className="text-left text-[21px] sm:text-2xl font-extrabold text-white tracking-tight hover:underline cursor-pointer"
            >
              {title}
            </button>
          ) : (
            <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
              {title}
            </h2>
          )}
          {options?.onShowAll && (
            <button
              type="button"
              onClick={options.onShowAll}
              className="text-xs sm:text-sm font-bold text-[#b3b3b3] hover:text-white hover:underline transition-colors whitespace-nowrap shrink-0 min-h-[36px] px-1 cursor-pointer"
            >
              Show all
            </button>
          )}
        </div>
        <div className="flex gap-2 sm:gap-2.5 overflow-x-auto pb-2 -mx-1.5 px-1.5 no-scrollbar scroll-smooth">
          {books.map((book) =>
            renderSpotifySquareCard(book, {
              compact: true,
              progressEntry: options?.progressByBookId?.[book.id],
            })
          )}
        </div>
      </section>
    );
  };

  // Authentic Spotify Desktop Genre Hub ("Browse all categories") Colorful Tilted Artwork Tiles
  const renderBrowseCategoriesGrid = () => {
    if (!feed) return null;
    return (
      <section className="space-y-4">
        <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
          Browse categories
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {SPOTIFY_AUDIOBOOK_GENRES.map((genre, idx) => {
            const bucket = feed[genre.feedBucket] || feed.featured;
            const artBook = bucket[idx % Math.max(1, bucket.length)] || feed.featured[0];
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => handleSearchTrigger(genre.query)}
                style={{ backgroundColor: genre.bg }}
                className="group relative h-28 sm:h-36 rounded-xl p-3.5 sm:p-4 text-left overflow-hidden transition-transform duration-200 hover:brightness-110 active:scale-[0.98] cursor-pointer shadow-lg"
              >
                <span className="relative z-10 block text-[15px] sm:text-lg font-extrabold text-white leading-tight max-w-[72%]">
                  {genre.label}
                </span>
                {artBook?.artworkUrl && (
                  <div className="absolute -bottom-2 -right-3 w-20 h-20 sm:w-24 sm:h-24 rounded-md overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.45)] rotate-[24deg] group-hover:scale-105 transition-transform duration-300">
                    <AudiobookArtwork
                      src={artBook.artworkUrl}
                      title={genre.label}
                      className="w-full h-full"
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  // Authentic Spotify Audiobook Detail Page (open.spotify.com/show/<id>)
  const renderDetailView = (book: SpotifyAudiobook) => {
    const saved = isSaved(book.id);
    const isCurrent =
      activeBookId === book.id && activeBookMode !== "sample" && activeLang === selectedLang;
    const isBusy = resolvingPlayId === book.id;
    const progress = progressMap[book.id];
    const hasProgress = Boolean(
      progress && progress.currentTimeSec > 10 && (progress.lang || "original") === selectedLang
    );
    const totalDurationSec = book.durationSec || resolvedStream?.durationSec || 0;
    const durText = formatDuration(totalDurationSec);
    const fullDateText = formatFullDate(book.publishDate);
    const accent = /^#[0-9a-fA-F]{6}$/.test(book.accentColor) ? book.accentColor : "#3a3a3a";
    const spotifyChapters = Array.isArray(book.chapters) ? book.chapters : [];
    const totalChapterCount = spotifyChapters.length || book.chapterCount || 0;
    const activeLangMeta = DUB_LANGUAGES.find((l) => l.code === selectedLang) || DUB_LANGUAGES[0];

    const filteredChapters = chapterSearch.trim()
      ? spotifyChapters.filter((ch) =>
          ch.title.toLowerCase().includes(chapterSearch.trim().toLowerCase())
        )
      : spotifyChapters;

    const visibleChapters =
      chaptersExpanded || chapterSearch.trim().length > 0
        ? filteredChapters
        : filteredChapters.slice(0, 12);

    const progressPct =
      hasProgress && progress
        ? Math.min(
            100,
            Math.max(
              3,
              Math.round(
                ((isCurrent && livePositionSec > 0 ? livePositionSec : progress.currentTimeSec) /
                  Math.max(1, progress.durationSec || totalDurationSec)) *
                  100
              )
            )
          )
        : 0;

    const rawDescription =
      (book.description || "").trim() ||
      "Listen to this audiobook from the Spotify Audiobooks catalog on Headphonix.";
    const isLongAbout = rawDescription.length > 380;
    const displayedAboutText =
      aboutExpanded || !isLongAbout
        ? rawDescription
        : `${rawDescription.slice(0, 380).replace(/\s+\S*$/, "")}…`;
    const aboutParagraphs = displayedAboutText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const moreLikeThisBooks: SpotifyAudiobook[] = (() => {
      if (book.moreLikeThis && book.moreLikeThis.length > 0) {
        return book.moreLikeThis.map((item) => toBookStub(item, accent));
      }
      if (!feed) return [];
      const pool = [
        ...(feed.greatFirst || []),
        ...(feed.forYou || []),
        ...feed.featured,
        ...feed.selfHelp,
        ...feed.fiction,
      ];
      const seen = new Set<string>([book.id]);
      const fallback: SpotifyAudiobook[] = [];
      for (const candidate of pool) {
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        fallback.push(candidate);
        if (fallback.length >= 10) break;
      }
      return fallback;
    })();

    const sampleDurationText = formatDuration(book.sampleDurationSec || 120);
    const editionLabel = book.edition || "Unabridged";

    return (
      <div className="rounded-xl overflow-hidden bg-[#121212] text-white pb-12 animate-fadeIn">
        {/* Edge-to-Edge Dynamic Color-Extracted Spotify Hero */}
        <div
          className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-7 sm:pb-9"
          style={{
            background: `linear-gradient(180deg, ${accent}e0 0%, ${accent}66 58%, #121212 100%)`,
          }}
        >
          {/* Minimal Top Navigation Bar */}
          <div className="flex items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedBook(null)}
                aria-label="Back to Audiobooks"
                className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedBook(null)}
                className="text-sm font-semibold text-white/85 hover:text-white transition-colors truncate cursor-pointer"
              >
                Audiobooks
              </button>
            </div>
            {renderDubDropdown()}
          </div>

          {/* Spotify Hero Content */}
          <div className="flex flex-col sm:flex-row gap-5 sm:gap-7 items-center sm:items-end text-center sm:text-left">
            <div className="w-48 h-48 sm:w-52 sm:h-52 lg:w-[232px] lg:h-[232px] rounded-md overflow-hidden shadow-[0_12px_48px_rgba(0,0,0,0.65)] shrink-0 bg-[#282828]">
              <AudiobookArtwork src={book.artworkUrl} title={book.title} className="w-full h-full" />
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 w-full">
              <p className="text-xs sm:text-sm font-bold text-white tracking-normal">Audiobook</p>

              <h1 className="text-2xl sm:text-4xl lg:text-5xl xl:text-[54px] font-black text-white tracking-[-0.03em] leading-[1.08] [text-wrap:balance]">
                {book.title}
              </h1>

              <div className="text-sm sm:text-[15px] text-white/90 pt-0.5 flex flex-wrap items-center justify-center sm:justify-start gap-x-1.5 gap-y-0.5">
                {book.authors.length > 0 && (
                  <span>
                    <span className="text-white/70">By </span>
                    {book.authors.map((author, idx) => (
                      <React.Fragment key={author}>
                        <button
                          type="button"
                          onClick={() => handleSearchTrigger(author)}
                          className="font-bold text-white hover:underline cursor-pointer"
                        >
                          {author}
                        </button>
                        {idx < book.authors.length - 1 ? ", " : ""}
                      </React.Fragment>
                    ))}
                  </span>
                )}
                {book.narrators.length > 0 && (
                  <span className="text-white/75">
                    {book.authors.length > 0 ? " · " : ""}
                    Narrated by{" "}
                    <span className="text-white/95 font-medium">{book.narrators.join(", ")}</span>
                  </span>
                )}
              </div>

              {/* Quiet Unboxed Metadata Line */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs sm:text-sm text-white/80 tabular-nums pt-0.5">
                {book.rating && book.rating.average > 0 && (
                  <span className="inline-flex items-center gap-1 font-bold text-white">
                    <span>{book.rating.average.toFixed(1)}</span>
                    <Star className="w-3.5 h-3.5 fill-white text-white" />
                    {book.rating.totalRatings > 0 && (
                      <span className="font-normal text-white/70">
                        ({formatRatingCount(book.rating.totalRatings)})
                      </span>
                    )}
                  </span>
                )}
                {durText && (
                  <span>
                    {book.rating && book.rating.average > 0 ? "· " : ""}
                    {durText}
                  </span>
                )}
                {totalChapterCount > 0 && <span>· {totalChapterCount} chapters</span>}
                {editionLabel && <span>· {editionLabel}</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Spotify Action Bar */}
        <div className="px-4 sm:px-6 lg:px-8 pt-1 pb-6 flex flex-wrap items-center gap-3 sm:gap-4">
          {/* Iconic Single Focal #1ed760 Circular Play Button */}
          <button
            type="button"
            disabled={isBusy}
            aria-label={isCurrent && isPlayingGlobal ? `Pause ${book.title}` : `Play ${book.title}`}
            onClick={() =>
              playAudiobook(book, {
                mode: "full",
                lang: selectedLang,
                resume: hasProgress,
              })
            }
            className="w-14 h-14 rounded-full bg-[#1ed760] hover:bg-[#3be477] hover:scale-[1.04] active:scale-95 text-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center justify-center transition-all cursor-pointer disabled:opacity-60 shrink-0"
          >
            {isBusy ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isCurrent && isPlayingGlobal ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          {/* Inline Resume Progress Indicator */}
          {hasProgress && progress && (
            <div className="flex flex-col justify-center min-w-[116px] sm:min-w-[144px] mr-1">
              <span className="text-xs font-semibold text-white tabular-nums">
                {formatRemaining(
                  isCurrent && livePositionSec > 0 ? livePositionSec : progress.currentTimeSec,
                  progress.durationSec || totalDurationSec
                )}
              </span>
              <div className="h-1 w-full rounded-full bg-white/20 overflow-hidden mt-1.5">
                <div className="h-full rounded-full bg-[#1ed760]" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          )}

          {/* Spotify Circular Save / Add to Library Button */}
          <button
            type="button"
            onClick={() => toggleSaveBook(book)}
            aria-label={saved ? "Remove from Your Library" : "Save to Your Library"}
            title={saved ? "Saved in Your Library" : "Save to Your Library"}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              saved
                ? "bg-[#1ed760] text-black hover:bg-[#3be477]"
                : "border-2 border-[#b3b3b3] text-[#b3b3b3] hover:border-white hover:text-white"
            }`}
          >
            {saved ? <Check className="w-5 h-5 stroke-[3]" /> : <Plus className="w-5 h-5 stroke-[2.25]" />}
          </button>

          {/* Preview Audiobook Button */}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => playAudiobook(book, { mode: "sample", lang: "original" })}
            className="inline-flex items-center gap-2 px-4 h-11 rounded-full border border-white/25 hover:border-white text-sm font-bold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-4 h-4 text-[#b3b3b3]" />
            <span>Preview</span>
          </button>

          {/* Dub Language Button */}
          <button
            type="button"
            onClick={() => {
              const ctx = (window as any).__spotizPlayerContext;
              if (activeBookId === book.id && ctx?.track?.isAudiobook) {
                if (typeof ctx.setIsFullscreenOpen === "function") {
                  ctx.setIsFullscreenOpen(true);
                }
                openDubLanguageBar({
                  manual: true,
                  autoHideMs: 8000,
                  title: book.title,
                  mediaType: "audiobook",
                });
              } else {
                const el = document.getElementById("hpx-audiobook-detail-dub-section");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
              }
            }}
            className="inline-flex items-center gap-2 px-4 h-11 rounded-full border border-white/25 hover:border-white text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-[#1ed760]" />
            <span>{activeLangMeta.label}</span>
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={() => handleShareBook(book)}
            aria-label="Share audiobook"
            title={copiedShare ? "Link copied" : "Share audiobook"}
            className="w-11 h-11 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {copiedShare ? <Check className="w-5 h-5 text-[#1ed760]" /> : <Share2 className="w-5 h-5" />}
          </button>

          {/* Spotify ••• Overflow Menu (Speed, ±15s Skip, Sleep Timer, Direct MP3) */}
          <div ref={optionsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setOptionsMenuOpen((v) => !v)}
              aria-label="Playback options"
              title="Speed, sleep timer & playback options"
              className={`relative h-11 px-3 rounded-full flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                optionsMenuOpen || playbackSpeed !== 1 || sleepRemainingSec > 0
                  ? "bg-white/[0.12] text-white"
                  : "text-[#b3b3b3] hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <MoreHorizontal className="w-5 h-5" />
              {(playbackSpeed !== 1 || sleepRemainingSec > 0) && (
                <span className="text-xs font-bold text-[#1ed760] tabular-nums">
                  {playbackSpeed !== 1 ? `${playbackSpeed}x` : ""}
                  {playbackSpeed !== 1 && sleepRemainingSec > 0 ? " · " : ""}
                  {sleepRemainingSec > 0
                    ? `${Math.floor(sleepRemainingSec / 60)}:${String(sleepRemainingSec % 60).padStart(2, "0")}`
                    : ""}
                </span>
              )}
            </button>

            {optionsMenuOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 rounded-xl bg-[#282828] border border-white/[0.08] shadow-[0_16px_44px_rgba(0,0,0,0.7)] p-4 z-50 space-y-4">
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#a7a7a7]">
                    Playback Speed
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => applySpeed(sp)}
                        className={`h-9 rounded-md text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          playbackSpeed === sp
                            ? "bg-[#1ed760] text-black"
                            : "bg-white/[0.07] text-white hover:bg-white/[0.14]"
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#a7a7a7]">
                    Quick Skip
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => skipSeconds(-15)}
                      className="h-9 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Back 15s</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => skipSeconds(15)}
                      className="h-9 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Forward 15s</span>
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a7a7a7]">
                      <Moon className="w-3.5 h-3.5" />
                      Sleep Timer
                    </span>
                    {sleepRemainingSec > 0 && (
                      <span className="text-xs font-bold text-[#1ed760] tabular-nums">
                        {Math.floor(sleepRemainingSec / 60)}:
                        {String(sleepRemainingSec % 60).padStart(2, "0")}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SLEEP_OPTIONS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => applySleepTimer(m)}
                        className={`h-8 rounded-md text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          sleepMinutes === m
                            ? "bg-[#1ed760] text-black"
                            : "bg-white/[0.07] text-white hover:bg-white/[0.14]"
                        }`}
                      >
                        {m === 0 ? "Off" : `${m}m`}
                      </button>
                    ))}
                  </div>
                </div>

                {resolvedStream?.directMp3Url && selectedLang === "original" && (
                  <div className="pt-2 border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsMenuOpen(false);
                        playAudiobook(book, { mode: "mp3", lang: "original" });
                      }}
                      className="w-full h-9 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Headphones className="w-4 h-4 text-[#1ed760]" />
                      <span>Play Direct MP3 Source</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {playError && <p className="w-full text-xs sm:text-sm text-rose-400 pt-1">{playError}</p>}
        </div>

        {/* Spotify Authentic 2-Column Detail Body */}
        <div className="px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          {/* LEFT COLUMN: Sample Preview + Chapters Table + Dub Language Strip */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-8 min-w-0">
            {resolvedStream?.sampleAudioUrl && (
              <div
                onClick={() => playAudiobook(book, { mode: "sample", lang: "original" })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    playAudiobook(book, { mode: "sample", lang: "original" });
                  }
                }}
                className="group flex items-center justify-between gap-4 py-3.5 px-3 -mx-3 rounded-md border-y border-white/[0.08] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative w-12 h-12 rounded overflow-hidden bg-[#282828] shrink-0">
                    <AudiobookArtwork src={book.artworkUrl} title={book.title} className="w-full h-full" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm sm:text-[15px] font-bold text-white truncate">
                      Sample · {book.title}
                    </p>
                    <p className="text-xs sm:text-[13px] text-[#b3b3b3] tabular-nums mt-0.5">
                      Official Spotify preview{sampleDurationText ? ` · ${sampleDurationText}` : ""}
                    </p>
                  </div>
                </div>
                <span className="w-9 h-9 rounded-full bg-white text-black group-hover:scale-105 flex items-center justify-center shrink-0 transition-transform">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </span>
              </div>
            )}

            {/* Official Spotify Chapters Table */}
            {(spotifyChapters.length > 0 || loadingDetail) && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Chapters
                    </h2>
                    {spotifyChapters.length > 0 && (
                      <span className="text-sm text-[#b3b3b3] tabular-nums">
                        {spotifyChapters.length}
                      </span>
                    )}
                  </div>

                  {spotifyChapters.length > 8 && (
                    <div className="relative w-full sm:w-56">
                      <Search className="w-3.5 h-3.5 text-[#b3b3b3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={chapterSearch}
                        onChange={(e) => setChapterSearch(e.target.value)}
                        placeholder="Find in chapters"
                        aria-label="Filter chapters"
                        className="w-full h-9 pl-8 pr-8 rounded-md bg-white/[0.07] focus:bg-white/[0.12] text-xs sm:text-sm text-white placeholder-[#a7a7a7] outline-none transition-colors"
                      />
                      {chapterSearch && (
                        <button
                          type="button"
                          onClick={() => setChapterSearch("")}
                          aria-label="Clear chapter filter"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#b3b3b3] hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {loadingDetail && spotifyChapters.length === 0 ? (
                  <div className="space-y-2 animate-pulse pt-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-12 rounded-md bg-white/[0.05]" />
                    ))}
                  </div>
                ) : (
                  <div>
                    <div className="grid grid-cols-[32px_1fr_auto] items-center gap-3 px-2.5 pb-2 border-b border-white/[0.08] text-xs font-medium text-[#b3b3b3]">
                      <span className="text-center">#</span>
                      <span>Title</span>
                      <Clock className="w-3.5 h-3.5 mr-1" />
                    </div>

                    <div className="pt-1.5">
                      {visibleChapters.length === 0 ? (
                        <p className="py-6 text-center text-sm text-[#b3b3b3]">
                          No chapters matched &ldquo;{chapterSearch}&rdquo;
                        </p>
                      ) : (
                        visibleChapters.map((ch) => {
                          const isActiveCh =
                            activeBookId === book.id &&
                            (activeChapterIdx === ch.index ||
                              (livePositionSec >= ch.startOffsetSec &&
                                livePositionSec < ch.startOffsetSec + Math.max(1, ch.durationSec)));
                          return (
                            <button
                              key={ch.id || ch.index}
                              type="button"
                              onClick={() =>
                                playAudiobook(book, {
                                  mode: "full",
                                  lang: selectedLang,
                                  chapterIndex: ch.index,
                                  seekOffsetSec: ch.startOffsetSec,
                                })
                              }
                              className={`group w-full grid grid-cols-[32px_1fr_auto] items-center gap-3 px-2.5 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                                isActiveCh ? "bg-white/[0.08]" : "hover:bg-white/[0.07]"
                              }`}
                            >
                              <div className="flex items-center justify-center w-8 h-8">
                                {isActiveCh && isPlayingGlobal ? (
                                  <Pause className="w-4 h-4 fill-current text-[#1ed760]" />
                                ) : (
                                  <>
                                    <span
                                      className={`text-sm tabular-nums group-hover:hidden ${
                                        isActiveCh ? "text-[#1ed760] font-bold" : "text-[#b3b3b3]"
                                      }`}
                                    >
                                      {ch.index + 1}
                                    </span>
                                    <Play
                                      className={`w-4 h-4 fill-current hidden group-hover:block ${
                                        isActiveCh ? "text-[#1ed760]" : "text-white"
                                      }`}
                                    />
                                  </>
                                )}
                              </div>

                              <div className="min-w-0">
                                <p
                                  className={`text-sm sm:text-[15px] font-medium truncate ${
                                    isActiveCh ? "text-[#1ed760]" : "text-white"
                                  }`}
                                >
                                  {ch.title}
                                </p>
                                <p className="text-xs text-[#a7a7a7] tabular-nums mt-0.5">
                                  {formatTimestamp(ch.startOffsetSec)}
                                </p>
                              </div>

                              <span className="text-xs sm:text-sm text-[#b3b3b3] tabular-nums pr-1">
                                {ch.durationSec > 0 ? formatChapterDuration(ch.durationSec) : ""}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {filteredChapters.length > 12 && !chapterSearch.trim() && (
                      <button
                        type="button"
                        onClick={() => setChaptersExpanded((v) => !v)}
                        className="mt-3 text-xs sm:text-sm font-bold text-[#b3b3b3] hover:text-white transition-colors px-2.5 py-2 cursor-pointer"
                      >
                        {chaptersExpanded
                          ? "Show fewer chapters"
                          : `See all ${filteredChapters.length} chapters`}
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Studio Audio Track Language Matrix */}
            <section
              id="hpx-audiobook-detail-dub-section"
              className="pt-6 border-t border-white/[0.08] space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/40">
                    Narration &amp; Dubs
                  </p>
                  <h2 className="text-lg font-semibold text-white tracking-[-0.02em]">
                    Audio Tracks
                  </h2>
                </div>
                <span className="text-xs text-white/45">
                  Active:{" "}
                  <span className="text-white/90 font-medium">{activeLangMeta.label}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {DUB_LANGUAGES.map((lang) => {
                  const active = selectedLang === lang.code;
                  const subtitle =
                    lang.code === "original"
                      ? "Studio original"
                      : lang.nativeLabel !== lang.label
                      ? lang.nativeLabel
                      : "Dubbed audio";
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => handleLanguageSelect(lang.code)}
                      aria-pressed={active}
                      className={`group relative flex flex-col justify-between px-3.5 py-2.5 min-h-[56px] rounded-lg border text-left transition-all duration-150 cursor-pointer ${
                        active
                          ? "bg-white text-[#0d0d0f] border-white shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
                          : "bg-white/[0.025] hover:bg-white/[0.065] text-white border-white/[0.08] hover:border-white/[0.18]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 w-full">
                        <span
                          className={`text-[13px] font-semibold tracking-[-0.01em] truncate ${
                            active ? "text-[#0d0d0f]" : "text-white/90 group-hover:text-white"
                          }`}
                        >
                          {lang.label}
                        </span>
                        {active && (
                          <Check className="w-3.5 h-3.5 text-[#0d0d0f] stroke-[2.75] shrink-0" />
                        )}
                      </div>
                      <span
                        className={`text-[11px] truncate mt-0.5 ${
                          active ? "text-black/55 font-medium" : "text-white/40 group-hover:text-white/55"
                        }`}
                      >
                        {subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: About Synopsis + Rating Block + Book Details + Publisher Copyright */}
          <aside className="lg:col-span-5 xl:col-span-4 space-y-7 min-w-0">
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-white tracking-tight">About</h2>
              {loadingDetail && !book.description ? (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-3.5 bg-white/10 rounded w-11/12" />
                  <div className="h-3.5 bg-white/10 rounded w-full" />
                  <div className="h-3.5 bg-white/10 rounded w-9/12" />
                  <div className="h-3.5 bg-white/10 rounded w-7/12" />
                </div>
              ) : (
                <div className="space-y-3 text-sm sm:text-[15px] leading-[1.65] text-[#b3b3b3]">
                  {aboutParagraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                  {isLongAbout && (
                    <button
                      type="button"
                      onClick={() => setAboutExpanded((v) => !v)}
                      className="text-sm font-bold text-white hover:underline cursor-pointer"
                    >
                      {aboutExpanded ? "Show less" : "...more"}
                    </button>
                  )}
                </div>
              )}
            </section>

            {book.rating && book.rating.average > 0 && (
              <section className="pt-5 border-t border-white/[0.08] flex items-center gap-4">
                <span className="text-3xl font-black text-white tabular-nums tracking-tight">
                  {book.rating.average.toFixed(1)}
                </span>
                <div className="space-y-0.5">
                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`${book.rating.average.toFixed(1)} out of 5 stars`}
                  >
                    {[1, 2, 3, 4, 5].map((starIdx) => {
                      const filled = book.rating!.average >= starIdx - 0.25;
                      return (
                        <Star
                          key={starIdx}
                          className={`w-4 h-4 ${
                            filled ? "fill-white text-white" : "text-white/25"
                          }`}
                        />
                      );
                    })}
                  </div>
                  {book.rating.totalRatings > 0 && (
                    <p className="text-xs text-[#b3b3b3] tabular-nums">
                      {book.rating.totalRatings.toLocaleString()} ratings
                    </p>
                  )}
                </div>
              </section>
            )}

            <section className="pt-5 border-t border-white/[0.08] space-y-3.5 text-sm">
              {book.authors.length > 0 && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Author</span>
                  <span className="text-right text-white font-medium">
                    {book.authors.map((author, idx) => (
                      <React.Fragment key={author}>
                        <button
                          type="button"
                          onClick={() => handleSearchTrigger(author)}
                          className="hover:underline cursor-pointer"
                        >
                          {author}
                        </button>
                        {idx < book.authors.length - 1 ? ", " : ""}
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              )}

              {book.narrators.length > 0 && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Narrator</span>
                  <span className="text-right text-white font-medium">
                    {book.narrators.join(", ")}
                  </span>
                </div>
              )}

              {book.publisher && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Publisher</span>
                  <span className="text-right text-white font-medium">{book.publisher}</span>
                </div>
              )}

              {fullDateText && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Release date</span>
                  <span className="text-right text-white font-medium tabular-nums">
                    {fullDateText}
                  </span>
                </div>
              )}

              {(durText || totalChapterCount > 0) && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Length</span>
                  <span className="text-right text-white font-medium tabular-nums">
                    {durText}
                    {durText && totalChapterCount > 0 ? " · " : ""}
                    {totalChapterCount > 0 ? `${totalChapterCount} chapters` : ""}
                  </span>
                </div>
              )}

              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[#a7a7a7] shrink-0">Edition</span>
                <span className="text-right text-white font-medium">{editionLabel}</span>
              </div>

              {book.genres.length > 0 && (
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[#a7a7a7] shrink-0">Categories</span>
                  <span className="text-right text-white font-medium">
                    {book.genres.slice(0, 4).map((genre, idx) => (
                      <React.Fragment key={genre}>
                        <button
                          type="button"
                          onClick={() => handleSearchTrigger(genre)}
                          className="hover:underline cursor-pointer"
                        >
                          {genre}
                        </button>
                        {idx < Math.min(4, book.genres.length) - 1 ? " · " : ""}
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              )}
            </section>

            {book.copyrightText && (
              <p className="pt-4 border-t border-white/[0.08] text-[11px] leading-relaxed text-[#7a7a7a]">
                {book.copyrightText}
              </p>
            )}
          </aside>
        </div>

        {/* Bottom Full-Width Shelf: More like this */}
        {moreLikeThisBooks.length > 0 && (
          <div className="px-4 sm:px-6 lg:px-8 pt-10 mt-8 border-t border-white/[0.08]">
            {renderHorizontalShelf("More like this", moreLikeThisBooks)}
          </div>
        )}

        {book.spotifyEditions && book.spotifyEditions.length > 0 && (
          <div className="px-4 sm:px-6 lg:px-8 pt-8 space-y-3">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              Other Spotify editions
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {book.spotifyEditions.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => openBookDetail(toBookStub(ed, accent))}
                  className="flex items-center gap-3 p-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.1] text-left transition-colors cursor-pointer"
                >
                  <div className="w-12 h-12 rounded overflow-hidden shrink-0 bg-[#282828]">
                    <AudiobookArtwork src={ed.artworkUrl} title={ed.title} className="w-full h-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-bold text-white truncate">{ed.title}</p>
                    <p className="text-xs text-[#b3b3b3] truncate tabular-nums">
                      {ed.authors[0]}
                      {ed.durationSec > 0 ? ` · ${formatDuration(ed.durationSec)}` : ""}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Curated section arrays with safe fallbacks
  const greatFirstBooks = feed?.greatFirst?.length ? feed.greatFirst : feed?.featured || [];
  const newTrendingBooks = feed?.newTrending?.length ? feed.newTrending : feed?.fiction || [];
  const listenBeforeWatchBooks = feed?.listenBeforeWatch?.length
    ? feed.listenBeforeWatch
    : feed?.fiction?.slice(3) || [];
  const forYouBooks = feed?.forYou?.length ? feed.forYou : feed?.selfHelp || feed?.featured || [];

  const categoryBooks: SpotifyAudiobook[] = (() => {
    if (activeCategory === "saved") return savedBooks;
    if (!feed) return [];
    if (activeCategory === "selfHelp") return feed.selfHelp;
    if (activeCategory === "fiction") return feed.fiction;
    if (activeCategory === "business") return feed.business;
    if (activeCategory === "classics") return feed.classics;
    return feed.featured;
  })();

  const isSearchMode = searchQuery.trim().length > 0;

  return createPortal(
    <div ref={rootContainerRef} className="pb-12" data-audiobook-ui="true">
      {selectedBook ? (
        renderDetailView(selectedBook)
      ) : (
        <div className="space-y-7 sm:space-y-8">
          {/* Clean Obsidian Audiobooks Utility Bar */}
          <header className="rounded-2xl bg-white/[0.03] border border-white/[0.06] px-3 sm:px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[190px] sm:max-w-sm">
                <Search className="w-4 h-4 text-[#b3b3b3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search audiobooks or authors"
                  aria-label="Search Spotify audiobooks"
                  className="w-full h-10 pl-10 pr-9 rounded-full bg-black/45 hover:bg-black/60 focus:bg-black/70 focus:ring-2 focus:ring-white/30 text-sm text-white placeholder-[#b3b3b3] outline-none transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear audiobook search"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory((prev) => (prev === "saved" ? "all" : "saved"));
                  }}
                  className={`h-10 px-3.5 rounded-full text-xs sm:text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCategory === "saved" && !isSearchMode
                      ? "bg-white text-black"
                      : "bg-white/[0.09] hover:bg-white/[0.16] text-white"
                  }`}
                >
                  Your Library{savedBooks.length > 0 ? ` (${savedBooks.length})` : ""}
                </button>
                {renderDubDropdown()}
              </div>
            </div>
          </header>

          {/* Search Results Mode */}
          {isSearchMode ? (
            <section className="space-y-5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                    {searching ? "Searching audiobooks…" : `Results for "${searchQuery.trim()}"`}
                  </h2>
                </div>
                {!searching && searchTotal > 0 && (
                  <span className="text-xs sm:text-sm text-[#b3b3b3] tabular-nums">
                    {searchTotal.toLocaleString()} results
                  </span>
                )}
              </div>

              {searching ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="h-48 rounded-[18px] bg-white/[0.07]" />
                  ))}
                </div>
              ) : searchResults.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <BookOpen className="w-9 h-9 text-[#a7a7a7] mx-auto" />
                  <p className="text-base font-bold text-white">No audiobooks found</p>
                  <p className="text-sm text-[#b3b3b3]">
                    Try searching a book title like &ldquo;Fourth Wing&rdquo;, &ldquo;Atomic Habits&rdquo;, or an author name.
                  </p>
                </div>
              ) : (
                /* Search results render as Spotify's rich tinted preview cards on mobile & crisp 2-col on desktop! */
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {searchResults.map((book) => renderSpotifyTintedPreviewCard(book))}
                </div>
              )}
            </section>
          ) : loadingFeed && !feed ? (
            /* Authentic Skeleton matching the mobile tinted cards & shelf */
            <div className="space-y-8 animate-pulse">
              <div className="space-y-3">
                <div className="h-6 bg-white/10 rounded w-52" />
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="w-[152px] shrink-0">
                      <div className="aspect-square rounded-lg bg-white/[0.08] mb-2.5" />
                      <div className="h-3.5 bg-white/[0.08] rounded w-4/5 mb-1.5" />
                      <div className="h-3 bg-white/[0.06] rounded w-3/5" />
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4">
                <div className="h-6 bg-white/10 rounded w-48" />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="h-48 rounded-[18px] bg-white/[0.07]" />
                  ))}
                </div>
              </div>
            </div>
          ) : feedError && !feed ? (
            <section className="py-12 text-center space-y-3">
              <p className="text-sm font-semibold text-white">{feedError}</p>
              <button
                type="button"
                onClick={loadDiscoveryFeed}
                className="px-6 h-11 rounded-full bg-white text-black text-sm font-bold hover:bg-neutral-200 transition-colors cursor-pointer"
              >
                Retry
              </button>
            </section>
          ) : activeCategory !== "all" ? (
            /* Category or Your Library View */
            <section className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveCategory("all")}
                    aria-label="Back to Audiobooks"
                    className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                    {activeCategory === "saved"
                      ? "Your Library"
                      : activeCategory === "selfHelp"
                      ? "Best sellers in Self-Help"
                      : activeCategory === "fiction"
                      ? "Fiction, Sci-Fi & Thrillers"
                      : activeCategory === "business"
                      ? "Business, Finance & Biographies"
                      : "Timeless Classics & Stories"}
                  </h2>
                </div>
                {categoryBooks.length > 0 && (
                  <span className="text-xs sm:text-sm text-[#b3b3b3] tabular-nums">
                    {categoryBooks.length} audiobooks
                  </span>
                )}
              </div>

              {categoryBooks.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <BookOpen className="w-9 h-9 text-[#a7a7a7] mx-auto" />
                  <p className="text-base font-bold text-white">
                    {activeCategory === "saved"
                      ? "Your audiobook library is empty"
                      : "No audiobooks in this category"}
                  </p>
                  <p className="text-sm text-[#b3b3b3]">
                    {activeCategory === "saved"
                      ? "Tap the + button on any audiobook card to save it here."
                      : "Try searching above to explore the full Spotify catalog."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {categoryBooks.map((book) => renderSpotifyTintedPreviewCard(book))}
                </div>
              )}
            </section>
          ) : (
            /* AUTHENTIC SPOTIFY AUDIOBOOKS FEED:
               - Mobile: Exact vertical rhythm from user's 4 screenshots (Horizontal "Great first audiobooks" + stacked dynamic-color tinted preview cards under "Audiobooks for you", "New and trending releases", "Listen before you watch", etc.)
               - Desktop: Spotify Genre Hub (open.spotify.com/genre/0JQ5DAqbMKFETqK4t8f1n3) with horizontal carousels, 2-column tinted preview cards, and colorful Browse Categories tiles! */
            <div className="space-y-8 sm:space-y-10">
              {/* Interactive 3D Hardcover Audiobooks Showcase (Top 10–12 Featured & Trending) */}
              {showcaseBooks.length > 0 && (
                <Audiobook3DShowcase
                  books={showcaseBooks}
                  activeBookId={activeBookId}
                  activeBookMode={activeBookMode}
                  isPlayingGlobal={isPlayingGlobal}
                  resolvingPlayId={resolvingPlayId}
                  isSaved={isSaved}
                  onPlayBook={handleShowcasePlay}
                  onPreviewBook={handleShowcasePreview}
                  onToggleSave={handleShowcaseToggleSave}
                  onOpenFullDetails={handleShowcaseOpenDetails}
                  onPrewarmBook={handleShowcasePrewarm}
                />
              )}

              {/* Jump back in (only when user has listening progress) */}
              {continueListening.length > 0 &&
                renderHorizontalShelf(
                  "Jump back in",
                  continueListening.map((entry) => entry.book),
                  { progressByBookId: progressMap }
                )}

              {/* 1. Great first audiobooks (Horizontal square-cover carousel — matches Screenshot 3!) */}
              {renderHorizontalShelf("Great first audiobooks", greatFirstBooks)}

              {/* 2. Audiobooks for you — First block of Spotify Tinted Preview Cards (matches Screenshot 3 & 1!) */}
              {forYouBooks.length > 0 && (
                <section className="space-y-3.5">
                  <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
                    Audiobooks for you
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {forYouBooks.slice(0, 2).map((book) => renderSpotifyTintedPreviewCard(book))}
                  </div>
                </section>
              )}

              {/* 3. New and trending releases — Featured Tinted Preview Cards (matches Screenshot 1!) + Desktop shelf */}
              {newTrendingBooks.length > 0 && (
                <section className="space-y-3.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
                      New and trending releases
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveCategory("fiction")}
                      className="hidden sm:inline-block text-xs sm:text-sm font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
                    >
                      Show all
                    </button>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {newTrendingBooks.slice(0, 2).map((book) => renderSpotifyTintedPreviewCard(book))}
                  </div>
                </section>
              )}

              {/* 4. Audiobooks for you — Second block of Tinted Preview Cards (matches Screenshot 2: 101 Essays + Little Women!) */}
              {forYouBooks.length > 2 && (
                <section className="space-y-3.5">
                  <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
                    Audiobooks for you
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {forYouBooks.slice(2, 4).map((book) => renderSpotifyTintedPreviewCard(book))}
                  </div>
                </section>
              )}

              {/* 5. Listen before you watch — Tinted Preview Cards (matches Screenshot 4: Thursday Murder Club!) */}
              {listenBeforeWatchBooks.length > 0 && (
                <section className="space-y-3.5">
                  <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
                    Listen before you watch
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {listenBeforeWatchBooks
                      .slice(0, 2)
                      .map((book) => renderSpotifyTintedPreviewCard(book))}
                  </div>
                </section>
              )}

              {/* 6. Audiobooks for you — Third block of Tinted Preview Cards (matches Screenshot 4!) */}
              {forYouBooks.length > 4 && (
                <section className="space-y-3.5">
                  <h2 className="text-[21px] sm:text-2xl font-extrabold text-white tracking-tight">
                    Audiobooks for you
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {forYouBooks.slice(4, 6).map((book) => renderSpotifyTintedPreviewCard(book))}
                  </div>
                </section>
              )}

              {/* 7. Curated Spotify Genre Hub Horizontal Shelves (Self-Help, Business, Classics) */}
              {feed && (
                <>
                  {renderHorizontalShelf("Best sellers in Self-Help", feed.selfHelp, {
                    onShowAll: () => setActiveCategory("selfHelp"),
                  })}
                  {renderHorizontalShelf("Business, Finance & Biographies", feed.business, {
                    onShowAll: () => setActiveCategory("business"),
                  })}
                  {renderHorizontalShelf("Timeless Classics & Stories", feed.classics, {
                    onShowAll: () => setActiveCategory("classics"),
                  })}
                </>
              )}

              {/* 8. Browse Categories — Spotify Genre Hub Colorful Tilted-Artwork Category Tiles */}
              {renderBrowseCategoriesGrid()}
            </div>
          )}
        </div>
      )}
    </div>,
    portalTarget
  );
};
