import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  Pause,
  Search,
  ChevronLeft,
  ChevronRight,
  Check,
  Plus,
  Maximize2,
  Minimize2,
  X,
  Volume2,
  VolumeX,
  ArrowUpDown,
  Loader2,
  Share2,
  ListPlus,
  PictureInPicture2,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import {
  attachHlsOrDirectMedia,
  detachHlsFromMedia,
  resolveSpotifyEpisodeOnDemand,
  ResolvedEpisodeStreams,
} from '../utils/spotifyHlsEngine';
import {
  parseChaptersFromDescription,
  PodcastChapter,
} from '../utils/podcastChapterParser';

export interface PodcastShow {
  id: string;
  uri: string;
  title: string;
  publisher: string;
  description: string;
  htmlDescription?: string;
  artworkUrl: string;
  mediaType: 'AUDIO' | 'VIDEO' | 'MIXED';
  hasVideo: boolean;
  totalEpisodes?: number;
  rating?: {
    average: number;
    totalRatings: number;
  };
  explicit?: boolean;
  accentColor?: string;
  shareUrl?: string;
  latestEpisode?: PodcastEpisode | null;
  episodes?: PodcastEpisode[];
}

export interface PodcastEpisode {
  id: string;
  spotifyId: string;
  uri: string;
  title: string;
  description: string;
  htmlDescription?: string;
  durationSec: number;
  releaseDate: string;
  hasVideo: boolean;
  artworkUrl: string;
  squareArtworkUrl?: string;
  showId?: string;
  showTitle?: string;
  showPublisher?: string;
  explicit?: boolean;
  audioPreviewUrl?: string | null;
  transcript?: Array<{ timeSec?: number; text: string }> | string | null;
}

interface DefaultHindiPodcast {
  id: string;
  title: string;
  publisher: string;
  videoId?: string;
  cover: string;
  description: string;
  duration: string;
}

interface ContinueListeningEntry {
  episode: PodcastEpisode;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
  preferredMode: 'audio' | 'video';
}

interface CreatorProfileData {
  id: string;
  name: string;
  avatarUrl: string;
  bio: string;
  shows: PodcastShow[];
  episodes: PodcastEpisode[];
}

const FOLLOWED_SHOWS_STORAGE_KEY = 'spotiz_followed_podcasts_v1';
const SAVED_EPISODES_STORAGE_KEY = 'spotiz_saved_episodes_v1';
const CONTINUE_LISTENING_STORAGE_KEY = 'spotiz_podcast_continue_v1';
const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

const DISCOVERY_CATEGORIES = [
  { id: 'all', label: 'All Podcasts', query: '' },
  { id: 'video', label: 'Video Podcasts', query: '' },
  { id: 'stories', label: 'Stories & Horror', query: 'Hindi Horror Stories Khooni Monday Thriller' },
  { id: 'conversations', label: 'Deep Conversations', query: 'The Ranveer Show Figuring Out Raj Shamani Dostcast' },
  { id: 'crime', label: 'True Crime', query: 'Desi Crime Podcast True Crime India Mystery' },
  { id: 'science', label: 'Science & Mindset', query: 'Huberman Lab Science Psychology Philosophy' },
  { id: 'business', label: 'Business & Tech', query: 'Finshots Daily Business Startup Tech India' },
];

export function formatDurationHuman(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds <= 0) return '45 min';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs} hr ${mins} min`;
  }
  if (mins > 0) {
    return secs > 0 && mins < 10 ? `${mins} min ${secs} sec` : `${mins} min`;
  }
  return `${secs} sec`;
}

export function formatClockTime(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatReleaseDate(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return '';
  }
}

function stripHtmlTags(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

/**
 * Persistent image URL cache so once any podcast show/episode thumbnail has loaded,
 * it never flickers, unloads, or triggers skeleton overlays when scrolling up and down.
 */
const loadedPodcastImageUrls = new Set<string>();
const failedPodcastImageUrls = new Set<string>();

const StablePodcastImage: React.FC<{
  src?: string | null;
  fallbackTitle?: string;
  alt: string;
  className?: string;
}> = React.memo(({ src, fallbackTitle = 'Podcast', alt, className = 'w-full h-full object-cover' }) => {
  const fallbackAvatar = useMemo(
    () =>
      `https://ui-avatars.com/api/?name=${encodeURIComponent(
        fallbackTitle || alt || 'Podcast'
      )}&background=242424&color=1ed760&size=400`,
    [fallbackTitle, alt]
  );

  const effectiveSrc = useMemo(() => {
    if (!src || failedPodcastImageUrls.has(src)) return fallbackAvatar;
    return src;
  }, [src, fallbackAvatar]);

  const [imgSrc, setImgSrc] = useState<string>(effectiveSrc);
  const [isLoaded, setIsLoaded] = useState<boolean>(() => loadedPodcastImageUrls.has(effectiveSrc));

  useEffect(() => {
    setImgSrc(effectiveSrc);
    if (loadedPodcastImageUrls.has(effectiveSrc)) {
      setIsLoaded(true);
    }
  }, [effectiveSrc]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      decoding="async"
      draggable={false}
      data-podcast-ui="true"
      onLoad={() => {
        loadedPodcastImageUrls.add(imgSrc);
        if (!isLoaded) setIsLoaded(true);
      }}
      onError={() => {
        if (src) failedPodcastImageUrls.add(src);
        if (imgSrc !== fallbackAvatar) {
          setImgSrc(fallbackAvatar);
          loadedPodcastImageUrls.add(fallbackAvatar);
          setIsLoaded(true);
        }
      }}
      className={`${className} transition-opacity duration-150 ${isLoaded ? 'opacity-100' : 'opacity-95'}`}
    />
  );
});

/**
 * Mounts a single persistent HTMLVideoElement into a React container div without
 * recreating the <video> element or losing MSE/HLS buffers across layout transitions.
 */
const VideoDomMount: React.FC<{
  videoEl: HTMLVideoElement | null;
  className?: string;
}> = ({ videoEl, className = 'w-full h-full' }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !videoEl) return;
    videoEl.className = 'w-full h-full object-contain bg-black';
    if (videoEl.parentElement !== host) {
      host.innerHTML = '';
      host.appendChild(videoEl);
    }
  }, [videoEl]);

  return <div ref={hostRef} className={className} />;
};

export const SpotifyPodcastExperience: React.FC = () => {
  // Portal targets in the existing app layout
  const [nativePodcastsHost, setNativePodcastsHost] = useState<HTMLElement | null>(null);
  const [podcastPageHost, setPodcastPageHost] = useState<HTMLElement | null>(null);
  const [rightPanelMediaHost, setRightPanelMediaHost] = useState<HTMLElement | null>(null);
  const [rightPanelExtrasHost, setRightPanelExtrasHost] = useState<HTMLElement | null>(null);
  const [fullscreenMediaHost, setFullscreenMediaHost] = useState<HTMLElement | null>(null);
  const [fullscreenExtrasHost, setFullscreenExtrasHost] = useState<HTMLElement | null>(null);

  // Current app route (`{ type: 'home' | 'podcast-show' | 'podcast-episode' | 'podcast-creator' | ... }`)
  const [currentAppView, setCurrentAppView] = useState<any>(() => (window as any).__spotizCurrentView || { type: 'home' });

  // Discovery Feed Data
  const [discoveryFeed, setDiscoveryFeed] = useState<{
    featuredShows: PodcastShow[];
    latestEpisodes: PodcastEpisode[];
    videoEpisodes: PodcastEpisode[];
    popularAudioShows: PodcastShow[];
    videoShows: PodcastShow[];
  }>({
    featuredShows: [],
    latestEpisodes: [],
    videoEpisodes: [],
    popularAudioShows: [],
    videoShows: [],
  });
  const [isLoadingDiscovery, setIsLoadingDiscovery] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('all');

  // Search State at top of Podcasts section
  const [searchInputText, setSearchInputText] = useState('');
  const [podcastSearchQuery, setPodcastSearchQuery] = useState('');
  const [searchTab, setSearchTab] = useState<'all' | 'shows' | 'episodes' | 'creators'>('all');
  const [searchResults, setSearchResults] = useState<{
    podcasts: PodcastShow[];
    episodes: PodcastEpisode[];
  }>({ podcasts: [], episodes: [] });
  const [isSearching, setIsSearching] = useState(false);

  // Show Cache & Active Page States
  const showCacheRef = useRef<Map<string, PodcastShow & { episodes: PodcastEpisode[] }>>(new Map());
  const episodeCacheRef = useRef<Map<string, PodcastEpisode>>(new Map());

  const [selectedShow, setSelectedShow] = useState<(PodcastShow & { episodes: PodcastEpisode[] }) | null>(null);
  const [isLoadingShow, setIsLoadingShow] = useState(false);
  const [showActiveTab, setShowActiveTab] = useState<'episodes' | 'about' | 'related'>('episodes');
  const [showEpisodeSearch, setShowEpisodeSearch] = useState('');
  const [showEpisodeFilter, setShowEpisodeFilter] = useState<'all' | 'video' | 'progress' | 'saved'>('all');
  const [showSortOrder, setShowSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [isLoadingMoreEpisodes, setIsLoadingMoreEpisodes] = useState(false);
  const [isShowDescExpanded, setIsShowDescExpanded] = useState(false);

  // Dedicated Episode Details Page state
  const [viewedEpisode, setViewedEpisode] = useState<PodcastEpisode | null>(null);
  const [viewedEpisodeShow, setViewedEpisodeShow] = useState<(PodcastShow & { episodes: PodcastEpisode[] }) | null>(null);
  const [isLoadingEpisodePage, setIsLoadingEpisodePage] = useState(false);

  // Dedicated Creator Profile Page state
  const [viewedCreator, setViewedCreator] = useState<CreatorProfileData | null>(null);
  const [isLoadingCreatorPage, setIsLoadingCreatorPage] = useState(false);

  // Followed Shows, Saved Episodes & Continue Listening
  const [followedShows, setFollowedShows] = useState<PodcastShow[]>(() => {
    try {
      const raw = localStorage.getItem(FOLLOWED_SHOWS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [savedEpisodes, setSavedEpisodes] = useState<Record<string, PodcastEpisode>>(() => {
    try {
      const raw = localStorage.getItem(SAVED_EPISODES_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [continueListening, setContinueListening] = useState<Record<string, ContinueListeningEntry>>(() => {
    try {
      const raw = localStorage.getItem(CONTINUE_LISTENING_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const continueListeningRef = useRef<Record<string, ContinueListeningEntry>>(continueListening);
  const lastProgressSavedAtRef = useRef<number>(0);

  // Active Podcast Playback State (Unified with Global PlayerContext, Zero Floating Duplicate)
  const [activeEpisode, setActiveEpisode] = useState<PodcastEpisode | null>(null);
  const [activeEpisodeShow, setActiveEpisodeShow] = useState<PodcastShow | null>(null);
  const [resolvedStreams, setResolvedStreams] = useState<ResolvedEpisodeStreams | null>(null);
  const [playbackMode, setPlaybackMode] = useState<'audio' | 'video'>('audio');
  const [isResolvingEpisodeId, setIsResolvingEpisodeId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const currentTimeRef = useRef<number>(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);
  const [currentActiveChapterIndex, setCurrentActiveChapterIndex] = useState<number>(-1);
  const [isPlayerDescExpanded, setIsPlayerDescExpanded] = useState(false);
  const [activeContinueMenu, setActiveContinueMenu] = useState<{
    episode: PodcastEpisode;
    top: number;
    left: number;
  } | null>(null);

  // Close three-dot menu on outside click, scroll, resize, or Escape
  useEffect(() => {
    if (!activeContinueMenu) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest('[data-continue-menu]')) {
        setActiveContinueMenu(null);
      }
    };
    const handleDismiss = () => setActiveContinueMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveContinueMenu(null);
    };
    window.addEventListener('click', handleOutsideClick, true);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleOutsideClick, true);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeContinueMenu]);

  // Single authoritative HTMLVideoElement created once for the entire session
  const persistentVideoEl = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.className = 'w-full h-full object-contain bg-black';
    (window as any).__spotizActiveVideoElement = v;
    return v;
  }, []);

  const showToast = useCallback((msg: string) => {
    try {
      const uCtx = (window as any).__spotizUserContext;
      if (uCtx?.showToast) {
        uCtx.showToast(msg);
      }
    } catch {}
  }, []);

  const navigateInApp = useCallback((viewObj: any) => {
    try {
      if (typeof (window as any).__spotizNavigate === 'function') {
        (window as any).__spotizNavigate(viewObj);
      } else {
        window.dispatchEvent(new CustomEvent('spotiz:navigate', { detail: viewObj }));
      }
    } catch {}
  }, []);

  // Observe DOM portal slots across main view, right Now Playing panel, and mobile/expanded fullscreen player
  useEffect(() => {
    let rafId: number | null = null;
    const syncPortalHosts = () => {
      rafId = null;
      const oldSidebarBtn = document.getElementById('spotiz-sidebar-podcasts-btn');
      if (oldSidebarBtn) oldSidebarBtn.remove();

      const hNative = document.getElementById('spotiz-native-podcasts-container');
      setNativePodcastsHost((prev) => (prev !== hNative ? hNative : prev));

      // Immediately hide the 3D music hero banner whenever Podcasts tab or page is visible
      if (hNative || (window as any).__spotizHomeTab === 'podcasts') {
        const heroRoot = document.getElementById('spotiz-mobile-hero-root');
        if (heroRoot && heroRoot.style.display !== 'none') {
          heroRoot.style.display = 'none';
        }
      }

      const hPage = document.getElementById('spotiz-podcast-page-host');
      setPodcastPageHost((prev) => (prev !== hPage ? hPage : prev));

      const hRightMedia = document.getElementById('spotiz-right-panel-media-host');
      setRightPanelMediaHost((prev) => (prev !== hRightMedia ? hRightMedia : prev));

      const hRightExtras = document.getElementById('spotiz-right-panel-podcast-extras-host');
      setRightPanelExtrasHost((prev) => (prev !== hRightExtras ? hRightExtras : prev));

      const hFsMedia = document.getElementById('spotiz-fullscreen-media-host');
      setFullscreenMediaHost((prev) => (prev !== hFsMedia ? hFsMedia : prev));

      const hFsExtras = document.getElementById('spotiz-fullscreen-podcast-extras-host');
      setFullscreenExtrasHost((prev) => (prev !== hFsExtras ? hFsExtras : prev));
    };

    const scheduleSync = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(syncPortalHosts);
      }
    };

    syncPortalHosts();
    const obs = new MutationObserver(scheduleSync);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  // Listen to route changes from `Ane` (`spotiz:view-updated` & `spotiz:viewchange`)
  useEffect(() => {
    const onViewUpdated = (e: any) => {
      const nextView = e?.detail || (window as any).__spotizCurrentView || { type: 'home' };
      setCurrentAppView(nextView);
      if (nextView?.type && String(nextView.type).startsWith('podcast-')) {
        const heroRoot = document.getElementById('spotiz-mobile-hero-root');
        if (heroRoot) heroRoot.style.display = 'none';
      }
    };
    window.addEventListener('spotiz:view-updated', onViewUpdated);
    window.addEventListener('spotiz:viewchange', onViewUpdated);
    return () => {
      window.removeEventListener('spotiz:view-updated', onViewUpdated);
      window.removeEventListener('spotiz:viewchange', onViewUpdated);
    };
  }, []);

  // Cache episodes for instant lookup when navigating to Episode Details
  const registerEpisodesInCache = useCallback((episodes?: PodcastEpisode[], show?: PodcastShow) => {
    if (!Array.isArray(episodes)) return;
    for (const ep of episodes) {
      if (!ep?.id) continue;
      const enriched: PodcastEpisode = {
        ...ep,
        showId: ep.showId || show?.id,
        showTitle: ep.showTitle || show?.title,
        showPublisher: ep.showPublisher || show?.publisher,
        artworkUrl: ep.artworkUrl || ep.squareArtworkUrl || show?.artworkUrl || '',
        squareArtworkUrl: ep.artworkUrl || ep.squareArtworkUrl || show?.artworkUrl || '',
      };
      episodeCacheRef.current.set(ep.id, enriched);
      if (ep.spotifyId) {
        episodeCacheRef.current.set(ep.spotifyId, enriched);
      }
    }
  }, []);

  // Follow / Unfollow Show (synchronized with both localStorage and UserContext's Your Library)
  const isShowFollowed = useCallback(
    (showId?: string) => {
      if (!showId) return false;
      const cleanId = showId.replace(/^show_sp_/, '').replace(/^spotify:show:/, '').trim();
      const uCtx = (window as any).__spotizUserContext;
      if (uCtx?.isPodcastSaved && (uCtx.isPodcastSaved(cleanId) || uCtx.isPodcastSaved(showId))) {
        return true;
      }
      return followedShows.some((s) => s.id === cleanId || s.id === showId);
    },
    [followedShows]
  );

  const toggleFollowShow = useCallback(
    (show: PodcastShow) => {
      const cleanId = show.id.replace(/^show_sp_/, '').replace(/^spotify:show:/, '').trim();
      const normalizedShow: PodcastShow = { ...show, id: cleanId };

      setFollowedShows((prev) => {
        const exists = prev.some((s) => s.id === cleanId || s.id === show.id);
        const next = exists
          ? prev.filter((s) => s.id !== cleanId && s.id !== show.id)
          : [normalizedShow, ...prev];
        try {
          localStorage.setItem(FOLLOWED_SHOWS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });

      // Also sync with main app's Your Library (`savedPodcasts`)
      try {
        const uCtx = (window as any).__spotizUserContext;
        if (uCtx?.toggleSavePodcast) {
          uCtx.toggleSavePodcast({
            id: cleanId,
            title: show.title,
            publisher: show.publisher,
            image: show.artworkUrl,
            thumbnail: show.artworkUrl,
            cover: show.artworkUrl,
            description: show.description,
            podcastObj: normalizedShow,
          });
        } else {
          showToast(isShowFollowed(cleanId) ? 'Removed from Your Library' : 'Saved to Your Library');
        }
      } catch {}
    },
    [isShowFollowed, showToast]
  );

  // Save / Unsave Individual Episode
  const isEpisodeSaved = useCallback(
    (episodeId?: string) => {
      if (!episodeId) return false;
      return Boolean(savedEpisodes[episodeId]);
    },
    [savedEpisodes]
  );

  const toggleSaveEpisode = useCallback(
    (ep: PodcastEpisode) => {
      setSavedEpisodes((prev) => {
        const next = { ...prev };
        const wasSaved = Boolean(next[ep.id]);
        if (wasSaved) {
          delete next[ep.id];
          showToast('Removed from Saved Episodes');
        } else {
          next[ep.id] = ep;
          showToast('Saved to Your Episodes');
        }
        try {
          localStorage.setItem(SAVED_EPISODES_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [showToast]
  );

  // Save Continue Listening progress (throttled state & localStorage commits to prevent 4Hz re-render lag)
  const saveEpisodeProgress = useCallback(
    (ep: PodcastEpisode, pos: number, dur: number, mode: 'audio' | 'video', forceCommit = false) => {
      if (!ep || pos < 3) return;
      const now = Date.now();
      const entry: ContinueListeningEntry = {
        episode: ep,
        positionSec: Math.floor(pos),
        durationSec: Math.max(Math.floor(dur), ep.durationSec || 1),
        updatedAt: now,
        preferredMode: mode,
      };
      continueListeningRef.current = {
        ...continueListeningRef.current,
        [ep.id]: entry,
      };
      if (forceCommit || now - lastProgressSavedAtRef.current > 15000) {
        lastProgressSavedAtRef.current = now;
        const snapshot = { ...continueListeningRef.current };
        setContinueListening(snapshot);
        try {
          localStorage.setItem(CONTINUE_LISTENING_STORAGE_KEY, JSON.stringify(snapshot));
        } catch {}
      }
    },
    []
  );

  // Remove episode from Continue Listening (Remove from History)
  const removeFromContinueListening = useCallback(
    (episodeId: string, e?: React.MouseEvent) => {
      if (e) {
        e.stopPropagation();
        e.preventDefault();
      }
      setActiveContinueMenu(null);
      setContinueListening((prev) => {
        const next = { ...prev };
        delete next[episodeId];
        continueListeningRef.current = next;
        try {
          localStorage.setItem(CONTINUE_LISTENING_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
      showToast('Removed from History');
    },
    [showToast]
  );

  // Fetch Discovery Feed
  const loadDiscoveryFeed = useCallback(async () => {
    setIsLoadingDiscovery(true);
    try {
      const followedIds = followedShows.map((s) => s.id).join(',');
      const url = followedIds
        ? `/api/podcasts/discover?followed=${encodeURIComponent(followedIds)}`
        : '/api/podcasts/discover';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.data) {
          setDiscoveryFeed(json.data);
          registerEpisodesInCache(json.data.latestEpisodes);
          registerEpisodesInCache(json.data.videoEpisodes);
        }
      }
    } catch (err) {
      console.warn('[Podcasts] Discovery fetch error:', err);
    } finally {
      setIsLoadingDiscovery(false);
    }
  }, [followedShows, registerEpisodesInCache]);

  useEffect(() => {
    loadDiscoveryFeed();
  }, []);

  // Execute Search
  const executePodcastSearch = useCallback(
    async (queryToRun: string) => {
      const q = queryToRun.trim();
      setPodcastSearchQuery(q);
      if (!q) {
        setSearchResults({ podcasts: [], episodes: [] });
        setIsSearching(false);
        return;
      }
      setIsSearching(true);
      try {
        const res = await fetch(`/api/podcasts/search?q=${encodeURIComponent(q)}&limit=24`);
        if (res.ok) {
          const json = await res.json();
          const data = json.data || { podcasts: [], episodes: [] };
          setSearchResults(data);
          registerEpisodesInCache(data.episodes);
        }
      } catch {
        // ignore
      } finally {
        setIsSearching(false);
      }
    },
    [registerEpisodesInCache]
  );

  useEffect(() => {
    const q = searchInputText.trim();
    if (!q) {
      setPodcastSearchQuery('');
      setSearchResults({ podcasts: [], episodes: [] });
      setIsSearching(false);
      return;
    }
    const timer = setTimeout(() => {
      executePodcastSearch(q);
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInputText, executePodcastSearch]);

  // Fetch and cache a Show + its full 300+ episode archive
  const fetchShowById = useCallback(
    async (rawId: string, fallbackObj?: Partial<PodcastShow>): Promise<(PodcastShow & { episodes: PodcastEpisode[] }) | null> => {
      const cleanId = rawId.replace(/^show_sp_/, '').replace(/^spotify:show:/, '').trim();
      if (!cleanId) return null;

      // Map legacy pod-1..pod-10 IDs directly to their official Spotify Show IDs
      const legacyShowIdMap: Record<string, string> = {
        'pod-1': '3ptiw7nOKh5vsMoar79YGc',
        'pod-2': '736rhmW7vilNgkFFo8aDz4',
        'pod-3': '70vrbHeSvrcXyOeISTyBSy',
        'pod-4': '32MUcqlG23mILmikScDBBB',
        'pod-5': '4JzBtHMATquYJDLSoXJWs1',
        'pod-6': '2n9OYzbwtII2TymOIcczlg',
        'pod-7': '5HmGwJQgfWCnrMhgkPCfRx',
        'pod-8': '0KSH1ublbpVRqLoYzMdtrq',
        'pod-9': '7uvs9gVCuXmb2kO3EihqtY',
        'pod-10': '13QkAjk45buDUiRjacAM5u',
      };
      if (legacyShowIdMap[cleanId]) {
        return fetchShowById(legacyShowIdMap[cleanId], fallbackObj);
      }

      if (cleanId.startsWith('pod-') && fallbackObj?.title) {
        try {
          const sRes = await fetch(
            `/api/podcasts/search?q=${encodeURIComponent(`${fallbackObj.title} ${fallbackObj.publisher || ''}`)}&limit=5`
          );
          if (sRes.ok) {
            const sJson = await sRes.json();
            const firstMatch = sJson?.data?.podcasts?.[0];
            if (firstMatch?.id) {
              return fetchShowById(firstMatch.id, firstMatch);
            }
          }
        } catch {}
      }

      if (showCacheRef.current.has(cleanId)) {
        return showCacheRef.current.get(cleanId)!;
      }

      try {
        const res = await fetch(`/api/podcasts/${encodeURIComponent(cleanId)}`);
        if (res.ok) {
          const json = await res.json();
          if (json.data) {
            showCacheRef.current.set(cleanId, json.data);
            registerEpisodesInCache(json.data.episodes, json.data);
            return json.data;
          }
        }
      } catch (err) {
        console.warn('[Podcasts] Failed to fetch show archive:', err);
      }
      return null;
    },
    [registerEpisodesInCache]
  );

  // Navigate to Dedicated Show Details Page
  const openPodcastShow = useCallback(
    (showIdOrObj: string | PodcastShow) => {
      const rawId = typeof showIdOrObj === 'string' ? showIdOrObj : showIdOrObj.id;
      const cleanId = rawId.replace(/^show_sp_/, '').replace(/^spotify:show:/, '').trim();
      if (!cleanId) return;

      const podcastObj = typeof showIdOrObj === 'object' ? showIdOrObj : showCacheRef.current.get(cleanId);
      navigateInApp({
        type: 'podcast-show',
        showId: cleanId,
        podcastObj,
      });
    },
    [navigateInApp]
  );

  // Navigate to Dedicated Episode Details Page
  const openPodcastEpisodePage = useCallback(
    (episodeOrId: string | PodcastEpisode, parentShow?: PodcastShow | null) => {
      const epObj = typeof episodeOrId === 'object' ? episodeOrId : episodeCacheRef.current.get(episodeOrId);
      const episodeId = typeof episodeOrId === 'string' ? episodeOrId : episodeOrId.id;
      const showId = epObj?.showId || parentShow?.id;
      if (epObj) {
        episodeCacheRef.current.set(epObj.id, epObj);
      }
      navigateInApp({
        type: 'podcast-episode',
        episodeId,
        showId,
        episodeObj: epObj,
      });
    },
    [navigateInApp]
  );

  // Navigate to Dedicated Creator / Publisher Profile Page
  const openCreatorProfilePage = useCallback(
    (creatorName: string, hintShowId?: string) => {
      const cleanName = (creatorName || '').trim();
      if (!cleanName) return;
      navigateInApp({
        type: 'podcast-creator',
        creatorId: cleanName.toLowerCase().replace(/\s+/g, '-'),
        creatorName: cleanName,
        showId: hintShowId,
      });
    },
    [navigateInApp]
  );

  // Open one of the default Hindi Podcasts in-app
  const openDefaultHindiPodcast = useCallback(
    (item: DefaultHindiPodcast) => {
      navigateInApp({
        type: 'podcast-show',
        showId: item.id,
        podcastObj: {
          id: item.id,
          uri: '',
          title: item.title,
          publisher: item.publisher,
          description: item.description,
          artworkUrl: item.cover,
          mediaType: 'MIXED',
          hasVideo: true,
        },
      });
    },
    [navigateInApp]
  );

  // React to route changes (`podcast-show`, `podcast-episode`, `podcast-creator`)
  useEffect(() => {
    if (!currentAppView) return;

    if (currentAppView.type === 'podcast-show' && currentAppView.showId) {
      const rawId = currentAppView.showId;
      const fallback = currentAppView.podcastObj;
      setShowActiveTab('episodes');
      setShowEpisodeSearch('');
      setShowEpisodeFilter('all');
      setIsShowDescExpanded(false);

      const cached = showCacheRef.current.get(rawId);
      if (cached) {
        setSelectedShow(cached);
        setIsLoadingShow(false);
        return;
      }

      if (fallback) {
        setSelectedShow({
          ...fallback,
          episodes: fallback.episodes || [],
        });
      }
      setIsLoadingShow(true);
      fetchShowById(rawId, fallback).then((data) => {
        if (data) setSelectedShow(data);
        setIsLoadingShow(false);
      });
    } else if (currentAppView.type === 'podcast-episode') {
      const epId = currentAppView.episodeId;
      const initialEp =
        currentAppView.episodeObj ||
        (epId ? episodeCacheRef.current.get(epId) : null) ||
        activeEpisode;
      const targetShowId =
        currentAppView.showId || initialEp?.showId || selectedShow?.id || activeEpisodeShow?.id;
      if (targetShowId) {
        openPodcastShow(targetShowId);
      } else {
        navigateInApp({ type: 'home' });
      }
    } else if (currentAppView.type === 'podcast-creator' && currentAppView.creatorName) {
      const creatorName: string = currentAppView.creatorName;
      setIsLoadingCreatorPage(true);
      setShowEpisodeSearch('');
      setShowEpisodeFilter('all');
      setIsShowDescExpanded(false);

      (async () => {
        try {
          const res = await fetch(`/api/podcasts/search?q=${encodeURIComponent(creatorName)}&limit=20`);
          const json = res.ok ? await res.json() : null;
          const allPodcasts: PodcastShow[] = json?.data?.podcasts || [];
          const allEpisodes: PodcastEpisode[] = json?.data?.episodes || [];
          registerEpisodesInCache(allEpisodes);

          const lowerCreator = creatorName.toLowerCase();
          const matchingShows = allPodcasts.filter(
            (s) =>
              s.publisher.toLowerCase().includes(lowerCreator) ||
              lowerCreator.includes(s.publisher.toLowerCase()) ||
              s.title.toLowerCase().includes(lowerCreator)
          );
          const finalShows = matchingShows.length > 0 ? matchingShows : allPodcasts.slice(0, 6);

          // Fetch the full episode archive from the creator's primary show(s) so all episodes are shown
          const primaryShowId = currentAppView.showId || finalShows[0]?.id;
          let fullPrimaryShow: (PodcastShow & { episodes: PodcastEpisode[] }) | null = null;
          if (primaryShowId) {
            fullPrimaryShow = await fetchShowById(primaryShowId, finalShows[0]);
          }

          let creatorEpisodes: PodcastEpisode[] = [];
          const seenIds = new Set<string>();

          if (fullPrimaryShow) {
            setSelectedShow(fullPrimaryShow);
            if (!finalShows.some((s) => s.id === fullPrimaryShow!.id)) {
              finalShows.unshift(fullPrimaryShow);
            }
            for (const ep of fullPrimaryShow.episodes || []) {
              if (!seenIds.has(ep.id)) {
                seenIds.add(ep.id);
                creatorEpisodes.push(ep);
              }
            }
          }

          // Also fetch episodes from up to 2 additional matching shows by the same creator
          const extraShows = finalShows.filter((s) => s.id !== fullPrimaryShow?.id).slice(0, 2);
          for (const extraShow of extraShows) {
            const extraData = await fetchShowById(extraShow.id, extraShow);
            if (extraData?.episodes) {
              for (const ep of extraData.episodes) {
                if (!seenIds.has(ep.id)) {
                  seenIds.add(ep.id);
                  creatorEpisodes.push(ep);
                }
              }
            }
          }

          for (const ep of allEpisodes) {
            if (!seenIds.has(ep.id)) {
              seenIds.add(ep.id);
              creatorEpisodes.push(ep);
            }
          }

          setViewedCreator({
            id: currentAppView.creatorId || creatorName,
            name: creatorName,
            avatarUrl: fullPrimaryShow?.artworkUrl || finalShows[0]?.artworkUrl || '',
            bio:
              fullPrimaryShow?.description ||
              finalShows[0]?.description ||
              `${creatorName} on Spotify.`,
            shows: finalShows,
            episodes: creatorEpisodes,
          });
        } catch {
          setViewedCreator({
            id: creatorName,
            name: creatorName,
            avatarUrl: '',
            bio: `${creatorName}`,
            shows: [],
            episodes: [],
          });
        } finally {
          setIsLoadingCreatorPage(false);
        }
      })();
    }
  }, [currentAppView, fetchShowById, registerEpisodesInCache]);

  // Load more episodes for shows with >350 episodes
  const loadMoreShowEpisodes = useCallback(async () => {
    if (!selectedShow || isLoadingMoreEpisodes) return;
    const currentOffset = selectedShow.episodes.length;
    setIsLoadingMoreEpisodes(true);
    try {
      const res = await fetch(
        `/api/podcasts/${encodeURIComponent(selectedShow.id)}/episodes?offset=${currentOffset}&limit=100`
      );
      if (res.ok) {
        const json = await res.json();
        const extra: PodcastEpisode[] = json?.data?.episodes || [];
        if (extra.length > 0) {
          registerEpisodesInCache(extra, selectedShow);
          setSelectedShow((prev) => {
            if (!prev) return prev;
            const existingIds = new Set(prev.episodes.map((e) => e.id));
            const merged = [...prev.episodes, ...extra.filter((e) => !existingIds.has(e.id))];
            const updated = { ...prev, episodes: merged };
            showCacheRef.current.set(prev.id, updated);
            return updated;
          });
        }
      }
    } catch (err) {
      console.warn('[Podcasts] Load more episodes error:', err);
    } finally {
      setIsLoadingMoreEpisodes(false);
    }
  }, [selectedShow, isLoadingMoreEpisodes, registerEpisodesInCache]);

  // Listen for music track changes so Podcast Video stops cleanly if user plays a normal song
  useEffect(() => {
    const handleMusicTrackStop = () => {
      (window as any).__spotizPodcastVideoActive = false;
      if (persistentVideoEl) {
        detachHlsFromMedia(persistentVideoEl);
        try {
          persistentVideoEl.pause();
          persistentVideoEl.removeAttribute('src');
        } catch {}
      }
      setActiveEpisode(null);
      setResolvedStreams(null);
      setPlaybackMode('audio');
    };
    window.addEventListener('spotiz-podcast-track-stop', handleMusicTrackStop);
    return () => window.removeEventListener('spotiz-podcast-track-stop', handleMusicTrackStop);
  }, [persistentVideoEl]);

  // Chapters parsed from the active playing episode description
  const activeEpisodeChapters = useMemo<PodcastChapter[]>(() => {
    if (!activeEpisode) return [];
    return parseChaptersFromDescription(
      activeEpisode.description || activeEpisode.htmlDescription,
      activeEpisode.durationSec || duration
    );
  }, [activeEpisode, duration]);

  // Direct native DOM media event listeners on persistentVideoEl & custom playstate sync
  useEffect(() => {
    const syncVideoPlay = () => {
      if (!(window as any).__spotizPodcastVideoActive) return;
      const pCtx = (window as any).__spotizPlayerContext;
      setIsPlaying(true);
      pCtx?.setIsPlayingState?.(true);
      pCtx?.setIsLoadingState?.(false);
    };

    const syncVideoPause = () => {
      if (!(window as any).__spotizPodcastVideoActive) return;
      const pCtx = (window as any).__spotizPlayerContext;
      setIsPlaying(false);
      pCtx?.setIsPlayingState?.(false);
      pCtx?.setIsLoadingState?.(false);
    };

    const syncVideoWaiting = () => {
      if (!(window as any).__spotizPodcastVideoActive) return;
      if (persistentVideoEl && !persistentVideoEl.paused) {
        (window as any).__spotizPlayerContext?.setIsLoadingState?.(true);
      }
    };

    const syncVideoCanPlay = () => {
      if (!(window as any).__spotizPodcastVideoActive) return;
      const pCtx = (window as any).__spotizPlayerContext;
      pCtx?.setIsLoadingState?.(false);
    };

    const syncVideoMetadata = () => {
      if (!(window as any).__spotizPodcastVideoActive || !persistentVideoEl) return;
      const dur = persistentVideoEl.duration;
      if (dur && isFinite(dur) && dur > 0) {
        setDuration(dur);
        (window as any).__spotizPlayerContext?.setDuration?.(dur);
      }
    };

    const handleCustomPlayState = (e: any) => {
      if (typeof e?.detail?.isPlaying === 'boolean') {
        setIsPlaying(e.detail.isPlaying);
      }
    };

    if (persistentVideoEl) {
      persistentVideoEl.addEventListener('play', syncVideoPlay);
      persistentVideoEl.addEventListener('playing', syncVideoPlay);
      persistentVideoEl.addEventListener('pause', syncVideoPause);
      persistentVideoEl.addEventListener('ended', syncVideoPause);
      persistentVideoEl.addEventListener('waiting', syncVideoWaiting);
      persistentVideoEl.addEventListener('canplay', syncVideoCanPlay);
      persistentVideoEl.addEventListener('loadedmetadata', syncVideoMetadata);
      persistentVideoEl.addEventListener('durationchange', syncVideoMetadata);
    }
    window.addEventListener('spotiz-podcast-playstate', handleCustomPlayState);

    // Also attach to audio element for audio podcasts
    const audioEl: HTMLAudioElement | undefined =
      (window as any).__spotizAudioElement || (window as any).__spotizPlayerContext?.audioElement;
    const syncAudioPlay = () => {
      if ((window as any).__spotizPodcastVideoActive) {
        try {
          audioEl?.pause();
        } catch {}
        return;
      }
      setIsPlaying(true);
    };
    const syncAudioPause = () => {
      if ((window as any).__spotizPodcastVideoActive) return;
      setIsPlaying(false);
    };
    if (audioEl) {
      audioEl.addEventListener('play', syncAudioPlay);
      audioEl.addEventListener('pause', syncAudioPause);
    }

    return () => {
      if (persistentVideoEl) {
        persistentVideoEl.removeEventListener('play', syncVideoPlay);
        persistentVideoEl.removeEventListener('playing', syncVideoPlay);
        persistentVideoEl.removeEventListener('pause', syncVideoPause);
        persistentVideoEl.removeEventListener('ended', syncVideoPause);
        persistentVideoEl.removeEventListener('waiting', syncVideoWaiting);
        persistentVideoEl.removeEventListener('canplay', syncVideoCanPlay);
        persistentVideoEl.removeEventListener('loadedmetadata', syncVideoMetadata);
        persistentVideoEl.removeEventListener('durationchange', syncVideoMetadata);
      }
      if (audioEl) {
        audioEl.removeEventListener('play', syncAudioPlay);
        audioEl.removeEventListener('pause', syncAudioPause);
      }
      window.removeEventListener('spotiz-podcast-playstate', handleCustomPlayState);
    };
  }, [persistentVideoEl]);

  // Synchronize time/state from Singleton Audio or Persistent Video WITHOUT causing 4Hz React re-renders
  useEffect(() => {
    if (!activeEpisode) return;
    const interval = setInterval(() => {
      const pCtx = (window as any).__spotizPlayerContext;
      let pos = 0;
      let dur = activeEpisode.durationSec || 0;

      if (playbackMode === 'video' && persistentVideoEl) {
        const bgAudio: HTMLAudioElement | undefined =
          (window as any).__spotizAudioElement || pCtx?.audioElement;
        if (bgAudio && !bgAudio.paused) {
          try {
            detachHlsFromMedia(bgAudio);
            bgAudio.pause();
            bgAudio.removeAttribute('src');
          } catch {}
        }
        pos = persistentVideoEl.currentTime || 0;
        if (
          persistentVideoEl.duration &&
          isFinite(persistentVideoEl.duration) &&
          persistentVideoEl.duration > 0
        ) {
          dur = persistentVideoEl.duration;
        }
        if (pCtx) {
          pCtx.setPosition?.(pos);
          if (dur > 0) pCtx.setDuration?.(dur);
        }
        saveEpisodeProgress(activeEpisode, pos, dur, 'video');
      } else {
        const audioEl: HTMLAudioElement | undefined =
          (window as any).__spotizAudioElement || pCtx?.audioElement;
        if (audioEl) {
          pos = audioEl.currentTime || 0;
          if (audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 0) {
            dur = audioEl.duration;
          }
          saveEpisodeProgress(activeEpisode, pos, dur, 'audio');
        }
      }

      currentTimeRef.current = pos;
      if (dur > 0) {
        setDuration((prev) => (Math.abs(prev - dur) > 1 ? dur : prev));
      }

      if (activeEpisodeChapters.length > 0) {
        let foundIdx = 0;
        for (let i = activeEpisodeChapters.length - 1; i >= 0; i--) {
          if (pos >= activeEpisodeChapters[i].startTimeSec) {
            foundIdx = i;
            break;
          }
        }
        setCurrentActiveChapterIndex((prev) => (prev !== foundIdx ? foundIdx : prev));
      } else {
        setCurrentActiveChapterIndex((prev) => (prev !== -1 ? -1 : prev));
      }
    }, 350);
    return () => clearInterval(interval);
  }, [activeEpisode, activeEpisodeChapters, playbackMode, persistentVideoEl, saveEpisodeProgress]);

  // Build PlayerContext-compatible track object for an episode
  const buildTrackObjectForEpisode = useCallback(
    (episode: PodcastEpisode, streams?: ResolvedEpisodeStreams | null, parentShow?: PodcastShow | null, resumeSec = 0) => {
      const showTitle = episode.showTitle || parentShow?.title || selectedShow?.title || 'Spotify Podcast';
      const showPublisher = episode.showPublisher || parentShow?.publisher || selectedShow?.publisher || showTitle;
      const showId = episode.showId || parentShow?.id || selectedShow?.id || '';
      const cover = episode.artworkUrl || episode.squareArtworkUrl || parentShow?.artworkUrl;
      const enrichedEp: PodcastEpisode = {
        ...episode,
        showId: showId || episode.showId,
        showTitle: showTitle || episode.showTitle,
        showPublisher: showPublisher || episode.showPublisher,
      };
      return {
        id: episode.id,
        episodeId: episode.id,
        showId,
        title: episode.title,
        artist: showPublisher,
        publisher: showPublisher,
        album: showTitle,
        albumId: showId,
        duration: episode.durationSec || 1800,
        artworkUrl: cover,
        coverUrl: cover,
        image: cover,
        thumbnail: cover,
        images: {
          small: cover,
          medium: episode.artworkUrl || cover,
          large: episode.artworkUrl || cover,
        },
        streamUrl: streams?.audioUrl || streams?.videoUrl || '',
        videoUrl: streams?.videoUrl || null,
        audioUrl: streams?.audioUrl || null,
        hasVideo: Boolean(streams?.videoUrl || episode.hasVideo),
        isPodcastEpisode: true,
        episodeObj: enrichedEp,
        podcastObj: parentShow || selectedShow || null,
        _resumeTime: resumeSec,
      };
    },
    [selectedShow]
  );

  // Play an Episode in Audio or Video mode (Unified with Right Panel on Desktop & Fullscreen Player on Mobile)
  const playPodcastEpisode = useCallback(
    async (
      episode: PodcastEpisode,
      requestedMode?: 'audio' | 'video',
      customStartTime?: number,
      parentShow?: PodcastShow | null
    ) => {
      setIsResolvingEpisodeId(episode.id);
      episodeCacheRef.current.set(episode.id, episode);

      try {
        const streams = await resolveSpotifyEpisodeOnDemand(episode.id);
        if (!streams || (!streams.audioUrl && !streams.videoUrl)) {
          showToast('Episode stream temporarily unavailable');
          setIsResolvingEpisodeId(null);
          return;
        }

        const savedEntry = continueListeningRef.current[episode.id];
        const resumeSec =
          customStartTime !== undefined
            ? customStartTime
            : activeEpisode?.id === episode.id
            ? currentTimeRef.current
            : savedEntry &&
              savedEntry.positionSec > 5 &&
              savedEntry.positionSec < (episode.durationSec || 99999) - 15
            ? savedEntry.positionSec
            : 0;

        const targetMode: 'audio' | 'video' =
          requestedMode === 'video' && streams.videoUrl
            ? 'video'
            : requestedMode === 'audio'
            ? 'audio'
            : streams.videoUrl && episode.hasVideo
            ? 'video'
            : 'audio';

        const resolvedShow =
          parentShow ||
          (episode.showId && showCacheRef.current.get(episode.showId)) ||
          selectedShow ||
          null;

        setActiveEpisode(episode);
        setIsPlayerDescExpanded(false);
        if (resolvedShow) setActiveEpisodeShow(resolvedShow);
        else if (episode.showId) {
          fetchShowById(episode.showId).then((s) => s && setActiveEpisodeShow(s));
        }
        setResolvedStreams(streams);
        setPlaybackMode(targetMode);
        setDuration(episode.durationSec || 1800);
        currentTimeRef.current = resumeSec;

        const pCtx = (window as any).__spotizPlayerContext;
        const audioEl: HTMLAudioElement | undefined =
          (window as any).__spotizAudioElement || pCtx?.audioElement;
        const trackForBar = buildTrackObjectForEpisode(episode, streams, resolvedShow, resumeSec);

        // Open the Right Now Playing panel on Desktop/Tablet automatically
        pCtx?.setIsTabletPlayerOpen?.(true);
        // On Mobile (<768px) when playing a Video episode, open the Fullscreen Now Playing view so the user sees the video
        if (targetMode === 'video' && typeof window !== 'undefined' && window.innerWidth < 768) {
          pCtx?.setIsFullscreenOpen?.(true);
        }

        if (targetMode === 'video' && streams.videoUrl && persistentVideoEl) {
          (window as any).__spotizPodcastVideoActive = true;
          (window as any).__spotizUserPaused = false;

          if (audioEl) {
            detachHlsFromMedia(audioEl);
            try {
              audioEl.pause();
              audioEl.removeAttribute('src');
            } catch {}
          }

          if (pCtx?.playTrack) {
            pCtx.playTrack(trackForBar, [trackForBar]);
          }

          if (audioEl) {
            detachHlsFromMedia(audioEl);
            try {
              audioEl.pause();
              audioEl.removeAttribute('src');
            } catch {}
          }

          persistentVideoEl.muted = isMuted;
          await attachHlsOrDirectMedia(persistentVideoEl, streams.videoUrl, {
            startTime: resumeSec,
            playbackRate,
            autoPlay: true,
          });
          setIsPlaying(true);
        } else {
          (window as any).__spotizPodcastVideoActive = false;
          (window as any).__spotizUserPaused = false;
          if (persistentVideoEl) {
            detachHlsFromMedia(persistentVideoEl);
            try {
              persistentVideoEl.pause();
              persistentVideoEl.removeAttribute('src');
            } catch {}
          }

          const streamToPlay = streams.audioUrl || streams.videoUrl!;
          trackForBar.streamUrl = streamToPlay;

          if (pCtx?.playTrack) {
            await pCtx.playTrack(trackForBar, [trackForBar]);
          } else if (audioEl) {
            await attachHlsOrDirectMedia(audioEl, streamToPlay, {
              startTime: resumeSec,
              playbackRate,
              autoPlay: true,
            });
          }
          setIsPlaying(true);
        }
      } finally {
        setIsResolvingEpisodeId(null);
      }
    },
    [
      activeEpisode,
      buildTrackObjectForEpisode,
      fetchShowById,
      isMuted,
      persistentVideoEl,
      playbackRate,
      selectedShow,
      showToast,
    ]
  );

  // Seamless Switch between Video and Audio while preserving exact currentTime, playbackRate, and active chapter
  const switchPlaybackMode = useCallback(
    async (nextMode: 'audio' | 'video') => {
      if (!activeEpisode || !resolvedStreams || nextMode === playbackMode) return;
      if (nextMode === 'video' && !resolvedStreams.videoUrl) {
        showToast('Video stream is not available for this episode');
        return;
      }

      const pCtx = (window as any).__spotizPlayerContext;
      const audioEl: HTMLAudioElement | undefined =
        (window as any).__spotizAudioElement || pCtx?.audioElement;

      const exactTime =
        playbackMode === 'video' && persistentVideoEl
          ? persistentVideoEl.currentTime || currentTimeRef.current
          : audioEl
          ? audioEl.currentTime || currentTimeRef.current
          : currentTimeRef.current;
      const exactRate = playbackRate;
      const wasPlaying = isPlaying;

      setPlaybackMode(nextMode);
      currentTimeRef.current = exactTime;

      if (nextMode === 'video' && resolvedStreams.videoUrl && persistentVideoEl) {
        (window as any).__spotizPodcastVideoActive = true;

        if (audioEl) {
          detachHlsFromMedia(audioEl);
          try {
            audioEl.pause();
            audioEl.removeAttribute('src');
          } catch {}
        }

        persistentVideoEl.muted = isMuted;
        await attachHlsOrDirectMedia(persistentVideoEl, resolvedStreams.videoUrl, {
          startTime: exactTime,
          playbackRate: exactRate,
          autoPlay: wasPlaying,
        });
        setIsPlaying(wasPlaying);
        pCtx?.setPosition?.(exactTime);
        pCtx?.setIsPlayingState?.(wasPlaying);
      } else {
        (window as any).__spotizPodcastVideoActive = false;
        if (persistentVideoEl) {
          detachHlsFromMedia(persistentVideoEl);
          try {
            persistentVideoEl.pause();
            persistentVideoEl.removeAttribute('src');
          } catch {}
        }

        const audioStreamUrl = resolvedStreams.audioUrl || resolvedStreams.videoUrl!;
        if (audioEl) {
          await attachHlsOrDirectMedia(audioEl, audioStreamUrl, {
            startTime: exactTime,
            playbackRate: exactRate,
            autoPlay: wasPlaying,
          });
          setIsPlaying(wasPlaying);
          pCtx?.setPosition?.(exactTime);
          pCtx?.setIsPlayingState?.(wasPlaying);
        }
      }
    },
    [
      activeEpisode,
      isMuted,
      isPlaying,
      persistentVideoEl,
      playbackMode,
      playbackRate,
      resolvedStreams,
      showToast,
    ]
  );

  const handleSeek = useCallback(
    (newTime: number) => {
      const clamped = Math.max(0, Math.min(newTime, duration || 99999));
      currentTimeRef.current = clamped;
      const pCtx = (window as any).__spotizPlayerContext;
      if (playbackMode === 'video' && persistentVideoEl) {
        try {
          persistentVideoEl.currentTime = clamped;
        } catch {}
        pCtx?.setPosition?.(clamped);
      } else {
        const audioEl: HTMLAudioElement | undefined =
          (window as any).__spotizAudioElement || pCtx?.audioElement;
        if (audioEl) {
          try {
            audioEl.currentTime = clamped;
          } catch {}
        }
        pCtx?.seek?.(clamped);
      }
    },
    [duration, persistentVideoEl, playbackMode]
  );

  // Sync external seeks from the global player bar (`nre`, `rre`, `Cte`) when in video mode
  useEffect(() => {
    if (playbackMode !== 'video' || !persistentVideoEl) return;
    const timeStore = (window as any).__spotizTimeStore;
    if (!timeStore?.subscribe) return;
    const unsub = timeStore.subscribe((state: any) => {
      const storePos = state?.position;
      if (
        typeof storePos === 'number' &&
        Math.abs(storePos - (persistentVideoEl.currentTime || 0)) > 2.2
      ) {
        try {
          persistentVideoEl.currentTime = storePos;
          currentTimeRef.current = storePos;
        } catch {}
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [playbackMode, persistentVideoEl]);

  const handleSetSpeed = useCallback(
    (nextSpeed: number) => {
      setPlaybackRate(nextSpeed);
      if (persistentVideoEl) {
        try {
          persistentVideoEl.playbackRate = nextSpeed;
        } catch {}
      }
      const audioEl: HTMLAudioElement | undefined = (window as any).__spotizAudioElement;
      if (audioEl) {
        try {
          audioEl.playbackRate = nextSpeed;
        } catch {}
      }
      (window as any).__spotizPlayerContext?.setPlaybackRate?.(nextSpeed);
    },
    [persistentVideoEl]
  );

  const handleCycleSpeed = useCallback(() => {
    const idx = PLAYBACK_SPEEDS.indexOf(playbackRate);
    const nextSpeed = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    handleSetSpeed(nextSpeed);
  }, [playbackRate, handleSetSpeed]);

  const isTogglingRef = useRef(false);
  const handleTogglePlayPause = useCallback(async () => {
    if (isTogglingRef.current) return;
    isTogglingRef.current = true;
    try {
      const pCtx = (window as any).__spotizPlayerContext;
      const audioEl: HTMLAudioElement | undefined =
        (window as any).__spotizAudioElement || pCtx?.audioElement;
      if (playbackMode === 'video' && persistentVideoEl) {
        if (audioEl) {
          try {
            detachHlsFromMedia(audioEl);
            audioEl.pause();
            audioEl.removeAttribute('src');
          } catch {}
        }
        const isVidPlaying = (!persistentVideoEl.paused && !persistentVideoEl.ended) || isPlaying;
        if (!isVidPlaying) {
          (window as any).__spotizUserPaused = false;
          setIsPlaying(true);
          pCtx?.setIsPlayingState?.(true);
          pCtx?.setIsLoadingState?.(false);
          try {
            await persistentVideoEl.play();
            setIsPlaying(true);
            pCtx?.setIsPlayingState?.(true);
          } catch {
            const actual = !persistentVideoEl.paused;
            setIsPlaying(actual);
            pCtx?.setIsPlayingState?.(actual);
          }
          window.dispatchEvent(
            new CustomEvent('spotiz-podcast-playstate', { detail: { isPlaying: true } })
          );
        } else {
          (window as any).__spotizUserPaused = true;
          try {
            persistentVideoEl.pause();
          } catch {}
          setIsPlaying(false);
          pCtx?.setIsPlayingState?.(false);
          pCtx?.setIsLoadingState?.(false);
          window.dispatchEvent(
            new CustomEvent('spotiz-podcast-playstate', { detail: { isPlaying: false } })
          );
          if (activeEpisode) {
            saveEpisodeProgress(
              activeEpisode,
              persistentVideoEl.currentTime || 0,
              duration,
              'video',
              true
            );
          }
        }
      } else if (pCtx?.togglePlay) {
        if (persistentVideoEl && !persistentVideoEl.paused) {
          try {
            persistentVideoEl.pause();
          } catch {}
        }
        pCtx.togglePlay();
      }
    } finally {
      setTimeout(() => {
        isTogglingRef.current = false;
      }, 150);
    }
  }, [activeEpisode, duration, isPlaying, persistentVideoEl, playbackMode, saveEpisodeProgress]);

  const handleToggleFullscreen = useCallback(async () => {
    if (!persistentVideoEl) return;
    try {
      const target = persistentVideoEl.parentElement || persistentVideoEl;
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
        setIsVideoFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsVideoFullscreen(false);
      }
    } catch {}
  }, [persistentVideoEl]);

  const handleTogglePiP = useCallback(async () => {
    if (!persistentVideoEl) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if ((persistentVideoEl as any).requestPictureInPicture) {
        await (persistentVideoEl as any).requestPictureInPicture();
      }
    } catch {}
  }, [persistentVideoEl]);

  const handleAddEpisodeToQueue = useCallback(
    async (ep: PodcastEpisode, parentShow?: PodcastShow | null) => {
      const pCtx = (window as any).__spotizPlayerContext;
      if (!pCtx?.addToQueue) {
        showToast('Added to queue');
        return;
      }
      const streams = await resolveSpotifyEpisodeOnDemand(ep.id);
      const trackObj = buildTrackObjectForEpisode(ep, streams, parentShow);
      pCtx.addToQueue(trackObj);
      showToast(`Added "${ep.title}" to queue`);
    },
    [buildTrackObjectForEpisode, showToast]
  );

  const handleShareEpisode = useCallback(
    (ep: PodcastEpisode, show?: PodcastShow | null) => {
      const artwork =
        ep.artworkUrl || ep.squareArtworkUrl || show?.artworkUrl || '/pwa-512x512.png';
      const showTitle = ep.showTitle || show?.title || ep.showPublisher || 'Podcast';
      const unifiedCardPayload = {
        id: ep.id,
        title: ep.title,
        artist: showTitle,
        showTitle,
        album: showTitle,
        duration: ep.durationSec || 0,
        isPodcastEpisode: true,
        shareKind: 'podcast' as const,
        artworkUrl: artwork,
        images: { small: artwork, medium: artwork, large: artwork },
        description: ep.description || `Episode from ${showTitle}`,
      };
      if (typeof window !== 'undefined') {
        if ((window as any).__spotizOpenSongShare) {
          (window as any).__spotizOpenSongShare(unifiedCardPayload);
        } else {
          window.dispatchEvent(
            new CustomEvent('headphonix:open_card_share', { detail: unifiedCardPayload })
          );
        }
      }
    },
    []
  );

  const handleShareItem = useCallback(
    async (
      title: string,
      subtitle: string,
      _shareUrl?: string,
      artwork?: string,
      shareKind: 'podcast' | 'artist' = 'podcast',
      itemId?: string
    ) => {
      const img = artwork || '/pwa-512x512.png';
      const unifiedCardPayload = {
        id: itemId || `share-${Math.random().toString(36).substring(2, 8)}`,
        title,
        artist: subtitle || (shareKind === 'artist' ? 'Artist' : 'Podcast'),
        showTitle: subtitle || 'Podcast',
        album: subtitle || 'Podcast',
        duration: 0,
        isPodcastEpisode: shareKind === 'podcast',
        shareKind,
        artworkUrl: img,
        images: { small: img, medium: img, large: img },
        description: `${title} • ${subtitle}`,
      };
      if (typeof window !== 'undefined') {
        if ((window as any).__spotizOpenSongShare) {
          (window as any).__spotizOpenSongShare(unifiedCardPayload);
        } else {
          window.dispatchEvent(
            new CustomEvent('headphonix:open_card_share', { detail: unifiedCardPayload })
          );
        }
      }
    },
    []
  );

  // Chapters parsed for the currently viewed Episode Details page
  const viewedEpisodeChapters = useMemo<PodcastChapter[]>(() => {
    if (!viewedEpisode) return [];
    return parseChaptersFromDescription(
      viewedEpisode.description || viewedEpisode.htmlDescription,
      viewedEpisode.durationSec
    );
  }, [viewedEpisode]);

  // Determine where the single persistent <video> element should be mounted right now
  // Priority:
  // 1. Fullscreen / Mobile Player (`fullscreenMediaHost`) if open
  // 2. Desktop Right Now Playing Panel (`rightPanelMediaHost`)
  const videoMountTarget: 'fullscreen' | 'right-panel' = useMemo(() => {
    if (fullscreenMediaHost) return 'fullscreen';
    return 'right-panel';
  }, [fullscreenMediaHost]);

  // Derived Creators from Search Results
  const searchedCreators = useMemo(() => {
    const map = new Map<string, { name: string; avatarUrl: string; showCount: number; sampleShowId: string }>();
    for (const s of searchResults.podcasts) {
      const pub = (s.publisher || '').trim();
      if (!pub) continue;
      const key = pub.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.showCount += 1;
      } else {
        map.set(key, {
          name: pub,
          avatarUrl: s.artworkUrl,
          showCount: 1,
          sampleShowId: s.id,
        });
      }
    }
    return Array.from(map.values());
  }, [searchResults.podcasts]);

  // Filtered & sorted episodes inside the Show Detail View
  const filteredShowEpisodes = useMemo(() => {
    if (!selectedShow?.episodes) return [];
    let list = [...selectedShow.episodes];

    if (showEpisodeFilter === 'video') {
      list = list.filter((e) => e.hasVideo);
    } else if (showEpisodeFilter === 'progress') {
      list = list.filter((e) => Boolean(continueListening[e.id]));
    } else if (showEpisodeFilter === 'saved') {
      list = list.filter((e) => Boolean(savedEpisodes[e.id]));
    }

    const q = showEpisodeSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q))
      );
    }

    if (showSortOrder === 'oldest') {
      list.reverse();
    }
    return list;
  }, [selectedShow, showEpisodeFilter, showEpisodeSearch, showSortOrder, continueListening, savedEpisodes]);

  // Filtered & sorted episodes inside the Creator / Artist Detail View (all episodes created by the artist)
  const filteredCreatorEpisodes = useMemo(() => {
    const baseSource =
      selectedShow &&
      viewedCreator?.shows?.[0]?.id === selectedShow.id &&
      selectedShow.episodes.length >= (viewedCreator?.episodes?.length || 0)
        ? selectedShow.episodes
        : viewedCreator?.episodes || [];

    let list = [...baseSource];

    if (showEpisodeFilter === 'video') {
      list = list.filter((e) => e.hasVideo);
    } else if (showEpisodeFilter === 'progress') {
      list = list.filter((e) => Boolean(continueListening[e.id]));
    } else if (showEpisodeFilter === 'saved') {
      list = list.filter((e) => Boolean(savedEpisodes[e.id]));
    }

    const q = showEpisodeSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q))
      );
    }

    if (showSortOrder === 'oldest') {
      list.reverse();
    }
    return list;
  }, [viewedCreator, selectedShow, showEpisodeFilter, showEpisodeSearch, showSortOrder, continueListening, savedEpisodes]);

  const defaultHindiPodcasts: DefaultHindiPodcast[] =
    (window as any).__spotizDefaultHindiPodcasts || [];

  // Continue listening list sorted by most recently played
  const continueListeningList = useMemo(() => {
    return Object.values(continueListening)
      .filter((item) => item.positionSec > 5 && item.positionSec < item.durationSec - 15)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 6);
  }, [continueListening]);

  // Render Media Stage inside Right Now Playing Panel (`nre`) or Mobile/Expanded Fullscreen Player (`rre`)
  const renderUnifiedPlayerMediaStage = (targetSlot: 'right-panel' | 'fullscreen') => {
    if (!activeEpisode) return null;
    const canPlayVideo = Boolean(resolvedStreams?.videoUrl || activeEpisode.hasVideo);
    const shouldMountVideoHere =
      playbackMode === 'video' &&
      Boolean(resolvedStreams?.videoUrl) &&
      videoMountTarget === targetSlot;

    const artwork =
      activeEpisode.artworkUrl ||
      activeEpisode.squareArtworkUrl ||
      activeEpisodeShow?.artworkUrl ||
      '';

    if (shouldMountVideoHere && persistentVideoEl) {
      return (
        <div className="w-full rounded-xl overflow-hidden bg-black relative group shadow-lg select-none">
          <div
            onClick={(e) => {
              e.stopPropagation();
              handleTogglePlayPause();
            }}
            className="relative aspect-video w-full bg-black cursor-pointer"
            title={isPlaying ? 'Click to pause video' : 'Click to play video'}
          >
            <VideoDomMount videoEl={persistentVideoEl} className="w-full h-full pointer-events-none" />

            {/* Center Play/Pause Overlay Button on Video */}
            <div
              className={`absolute inset-0 flex items-center justify-center z-10 transition-opacity duration-200 pointer-events-none ${
                !isPlaying ? 'opacity-100 bg-black/30' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePlayPause();
                }}
                className="pointer-events-auto w-12 h-12 rounded-full bg-black/75 hover:bg-black/90 border border-white/20 text-white flex items-center justify-center shadow-xl transition-transform hover:scale-105 active:scale-95 cursor-pointer"
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-white text-white" />
                ) : (
                  <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                )}
              </button>
            </div>

            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-20 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  switchPlaybackMode('audio');
                }}
                className="pointer-events-auto px-3 py-1 rounded-full bg-black/80 hover:bg-black text-white text-xs font-bold backdrop-blur-md transition-colors cursor-pointer"
                title="Switch to audio"
              >
                Switch to audio
              </button>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCycleSpeed();
                  }}
                  className="px-2.5 py-1 rounded-full bg-black/80 hover:bg-black text-white text-xs font-bold backdrop-blur-md cursor-pointer"
                  title="Playback speed"
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const nextMute = !isMuted;
                    setIsMuted(nextMute);
                    persistentVideoEl.muted = nextMute;
                  }}
                  className="p-1.5 rounded-full bg-black/80 hover:bg-black text-white backdrop-blur-md cursor-pointer"
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePiP();
                  }}
                  className="p-1.5 rounded-full bg-black/80 hover:bg-black text-white backdrop-blur-md cursor-pointer hidden sm:flex"
                  title="Picture in Picture"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFullscreen();
                  }}
                  className="p-1.5 rounded-full bg-black/80 hover:bg-black text-white backdrop-blur-md cursor-pointer"
                  title="Fullscreen"
                >
                  {isVideoFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center w-full">
        <div
          onClick={() => {
            if (targetSlot === 'right-panel') {
              (window as any).__spotizPlayerContext?.setIsFullscreenOpen?.(true);
            }
          }}
          className={`w-full ${
            targetSlot === 'right-panel' ? 'aspect-video max-w-[340px]' : 'aspect-video max-w-[380px]'
          } rounded-xl overflow-hidden shadow-lg relative group bg-[#282828] cursor-pointer`}
        >
          <img
            src={artwork || undefined}
            alt={activeEpisode.title}
            className="w-full h-full object-cover"
          />

          {canPlayVideo && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                switchPlaybackMode('video');
              }}
              className="absolute bottom-3 right-3 z-20 px-3 py-1.5 rounded-full bg-black/80 hover:bg-black text-white text-xs font-bold backdrop-blur-md transition-colors cursor-pointer"
            >
              Switch to video
            </button>
          )}
        </div>
      </div>
    );
  };

  // Render Podcast Controls, Chapters, Transcript, and Show Info inside Right Panel & Fullscreen Player
  const renderUnifiedPlayerExtras = (targetSlot: 'right-panel' | 'fullscreen') => {
    if (!activeEpisode) return null;
    const canPlayVideo = Boolean(resolvedStreams?.videoUrl || activeEpisode.hasVideo);
    const parentShow = activeEpisodeShow || selectedShow;
    const showId = activeEpisode.showId || parentShow?.id || '';
    const showTitle = activeEpisode.showTitle || parentShow?.title || 'Podcast';
    const showPublisher = activeEpisode.showPublisher || parentShow?.publisher || '';
    const showArtwork = parentShow?.artworkUrl || activeEpisode.squareArtworkUrl || activeEpisode.artworkUrl;
    const showFollowed = isShowFollowed(showId);

    return (
      <div className="space-y-4 text-left">
        {/* Clean Spotify Playback Controls Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCycleSpeed}
              className="px-3 py-1.5 rounded-full bg-[#242424] hover:bg-[#2a2a2a] text-xs font-bold text-white transition-colors cursor-pointer"
              title="Change playback speed"
            >
              {playbackRate}x
            </button>
            {canPlayVideo && (
              <button
                type="button"
                onClick={() => switchPlaybackMode(playbackMode === 'video' ? 'audio' : 'video')}
                className="px-3 py-1.5 rounded-full bg-[#242424] hover:bg-[#2a2a2a] text-xs font-bold text-white transition-colors cursor-pointer"
              >
                {playbackMode === 'video' ? 'Audio only' : 'Watch video'}
              </button>
            )}
          </div>

          {showId && (
            <button
              type="button"
              onClick={() => {
                if (targetSlot === 'fullscreen') {
                  (window as any).__spotizPlayerContext?.setIsFullscreenOpen?.(false);
                }
                openPodcastShow(showId);
              }}
              className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline transition-colors cursor-pointer truncate"
            >
              All episodes
            </button>
          )}
        </div>

        {/* About the episode */}
        {(activeEpisode.description || activeEpisode.htmlDescription) && (
          <div className="bg-[#242424] rounded-lg p-4 space-y-2">
            <h3 className="font-bold text-white text-sm">About the episode</h3>
            <p
              className={`text-xs text-[#b3b3b3] leading-relaxed whitespace-pre-line ${
                isPlayerDescExpanded ? '' : 'line-clamp-4'
              }`}
            >
              {stripHtmlTags(activeEpisode.description || activeEpisode.htmlDescription)}
            </p>
            {stripHtmlTags(activeEpisode.description || activeEpisode.htmlDescription).length > 180 && (
              <button
                type="button"
                onClick={() => setIsPlayerDescExpanded((prev) => !prev)}
                className="text-xs font-bold text-white hover:underline cursor-pointer pt-0.5"
              >
                {isPlayerDescExpanded ? 'Show less' : '...more'}
              </button>
            )}
          </div>
        )}

        {/* Chapters */}
        {activeEpisodeChapters.length >= 2 && (
          <div className="bg-[#242424] rounded-lg p-4 space-y-2.5">
            <h3 className="font-bold text-white text-sm">Chapters</h3>
            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              {activeEpisodeChapters.map((ch, idx) => {
                const isCurrentCh = idx === currentActiveChapterIndex;
                return (
                  <button
                    key={`${ch.startTimeSec}-${idx}`}
                    type="button"
                    onClick={() => handleSeek(ch.startTimeSec)}
                    className={`w-full flex items-center justify-between gap-3 py-2 px-2.5 rounded-md text-left transition-colors cursor-pointer ${
                      isCurrentCh
                        ? 'bg-white/15 text-white font-semibold'
                        : 'hover:bg-white/5 text-[#b3b3b3] hover:text-white'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate flex-1">{ch.title}</span>
                    <span className="text-xs font-mono shrink-0">{ch.formattedTime}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Transcript */}
        {activeEpisode.transcript && (
          <div className="bg-[#242424] rounded-lg p-4 space-y-2">
            <h3 className="font-bold text-white text-sm">Transcript</h3>
            <div className="text-xs text-[#b3b3b3] leading-relaxed max-h-48 overflow-y-auto space-y-2">
              {typeof activeEpisode.transcript === 'string'
                ? activeEpisode.transcript
                : activeEpisode.transcript.map((line, i) => (
                    <p
                      key={i}
                      onClick={() => line.timeSec !== undefined && handleSeek(line.timeSec)}
                      className="hover:text-white cursor-pointer"
                    >
                      {line.text}
                    </p>
                  ))}
            </div>
          </div>
        )}

        {/* About the podcast */}
        <div className="bg-[#242424] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">About the podcast</span>
            {showId && (
              <button
                type="button"
                onClick={() =>
                  toggleFollowShow({
                    id: showId,
                    uri: `spotify:show:${showId}`,
                    title: showTitle,
                    publisher: showPublisher,
                    description: parentShow?.description || activeEpisode.description || '',
                    artworkUrl: showArtwork,
                    mediaType: activeEpisode.hasVideo ? 'MIXED' : 'AUDIO',
                    hasVideo: activeEpisode.hasVideo,
                  })
                }
                className="px-3.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer border border-[#727272] hover:border-white text-white"
              >
                {showFollowed ? 'Following' : 'Follow'}
              </button>
            )}
          </div>

          <div
            onClick={() => {
              if (showId) {
                if (targetSlot === 'fullscreen') {
                  (window as any).__spotizPlayerContext?.setIsFullscreenOpen?.(false);
                }
                openPodcastShow(showId);
              }
            }}
            className="flex items-center gap-3 cursor-pointer group"
          >
            <img
              src={showArtwork || undefined}
              alt={showTitle}
              className="w-12 h-12 rounded-md object-cover bg-[#282828] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-white text-sm truncate group-hover:underline">
                {showTitle}
              </h4>
              {showPublisher && (
                <p
                  onClick={(e) => {
                    e.stopPropagation();
                    if (targetSlot === 'fullscreen') {
                      (window as any).__spotizPlayerContext?.setIsFullscreenOpen?.(false);
                    }
                    openCreatorProfilePage(showPublisher, showId);
                  }}
                  className="text-xs text-[#b3b3b3] hover:text-white hover:underline truncate mt-0.5"
                >
                  {showPublisher}
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-[#b3b3b3] line-clamp-3 leading-relaxed">
            {stripHtmlTags(parentShow?.description || activeEpisode.description)}
          </p>
        </div>
      </div>
    );
  };

  // Authentic Spotify Show Card (Clean square artwork, title, publisher — zero overlaid text badges)
  const renderShowCard = (show: PodcastShow) => {
    return (
      <div
        key={show.id}
        data-podcast-ui="true"
        onClick={() => openPodcastShow(show)}
        className="p-3 rounded-md bg-[#181818]/60 hover:bg-[#282828] transition-colors duration-200 cursor-pointer flex flex-col justify-start group"
      >
        <div className="aspect-square w-full rounded-md overflow-hidden mb-3 bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] relative">
          <StablePodcastImage
            src={show.artworkUrl}
            fallbackTitle={show.title}
            alt={show.title}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0">
          <h3
            className="font-bold text-[15px] text-white truncate"
            title={show.title}
          >
            {show.title}
          </h3>
          <p
            onClick={(e) => {
              e.stopPropagation();
              openCreatorProfilePage(show.publisher, show.id);
            }}
            className="text-[13px] text-[#b3b3b3] hover:underline truncate mt-1"
            title={show.publisher}
          >
            {show.publisher}
          </p>
        </div>
      </div>
    );
  };

  // Authentic Spotify Episode Card for Homepage & Search Shelves
  const renderEpisodeCard = (ep: PodcastEpisode) => {
    const isCurrentEp = activeEpisode?.id === ep.id;
    const isThisPlaying = isCurrentEp && isPlaying;
    const isResolving = isResolvingEpisodeId === ep.id;

    return (
      <div
        key={ep.id}
        data-podcast-ui="true"
        onClick={() => {
          if (isCurrentEp) {
            handleTogglePlayPause();
          } else {
            playPodcastEpisode(ep, ep.hasVideo ? 'video' : 'audio');
          }
        }}
        className="p-3 rounded-md bg-[#181818]/60 hover:bg-[#282828] transition-colors duration-200 cursor-pointer flex flex-col justify-between group"
      >
        <div>
          <div className="aspect-video w-full rounded-md overflow-hidden mb-3 bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] relative">
            <StablePodcastImage
              src={ep.artworkUrl || ep.squareArtworkUrl}
              fallbackTitle={ep.title}
              alt={ep.title}
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isCurrentEp) {
                  handleTogglePlayPause();
                } else {
                  playPodcastEpisode(ep, ep.hasVideo ? 'video' : 'audio');
                }
              }}
              className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black flex items-center justify-center shadow-xl transition-all duration-200 z-20 cursor-pointer ${
                isCurrentEp
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
              }`}
              title={isThisPlaying ? 'Pause' : 'Play'}
            >
              {isResolving ? (
                <Loader2 className="w-5 h-5 animate-spin text-black" />
              ) : isThisPlaying ? (
                <Pause className="w-5 h-5 fill-black" />
              ) : (
                <Play className="w-5 h-5 fill-black ml-0.5" />
              )}
            </button>
          </div>
          <div className="min-w-0">
            <h3
              className={`font-bold text-[15px] truncate ${
                isCurrentEp ? 'text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.4)]' : 'text-white'
              }`}
              title={ep.title}
            >
              {ep.title}
            </h3>
            <p
              onClick={(e) => {
                if (ep.showId) {
                  e.stopPropagation();
                  openPodcastShow(ep.showId);
                }
              }}
              className="text-xs text-[#b3b3b3] hover:underline truncate mt-1"
            >
              {[
                ep.showTitle,
                formatReleaseDate(ep.releaseDate),
                formatDurationHuman(ep.durationSec),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
      </div>
    );
  };

  // Authentic 1:1 Spotify Episode List Row (used in Show Page, Artist Page, and Episode Lists)
  const renderEpisodeArchiveRow = (ep: PodcastEpisode, _index: number, parentShow?: PodcastShow | null) => {
    const isCurrentEp = activeEpisode?.id === ep.id;
    const isThisPlaying = isCurrentEp && isPlaying;
    const isResolving = isResolvingEpisodeId === ep.id;
    const isSaved = isEpisodeSaved(ep.id);
    const savedProgress = continueListening[ep.id];
    const progressPercent = savedProgress
      ? Math.min(100, Math.round((savedProgress.positionSec / (savedProgress.durationSec || 1)) * 100))
      : 0;
    const targetShowId = ep.showId || parentShow?.id;

    const metaParts: string[] = [];
    if (ep.hasVideo) metaParts.push('Video');
    if (ep.releaseDate) {
      const formattedDate = formatReleaseDate(ep.releaseDate);
      if (formattedDate) metaParts.push(formattedDate);
    }
    if (savedProgress && progressPercent > 0 && progressPercent < 95) {
      metaParts.push(
        `${formatDurationHuman(Math.max(0, savedProgress.durationSec - savedProgress.positionSec))} left`
      );
    } else if (ep.durationSec) {
      metaParts.push(formatDurationHuman(ep.durationSec));
    }

    return (
      <div
        key={ep.id}
        data-podcast-ui="true"
        onClick={() =>
          isCurrentEp
            ? handleTogglePlayPause()
            : playPodcastEpisode(ep, ep.hasVideo ? 'video' : 'audio', undefined, parentShow)
        }
        className="py-4 px-2 sm:px-4 border-b border-white/[0.08] hover:bg-white/[0.05] rounded-lg transition-colors cursor-pointer group"
      >
        <div className="flex items-start gap-3.5 sm:gap-4">
          {/* Left Episode Thumbnail */}
          <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg overflow-hidden bg-[#282828] shrink-0 relative">
            <StablePodcastImage
              src={ep.artworkUrl || ep.squareArtworkUrl || parentShow?.artworkUrl}
              fallbackTitle={ep.title}
              alt={ep.title}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Right Episode Details */}
          <div className="flex-1 min-w-0">
            <h3
              className={`font-bold text-[15px] sm:text-base leading-snug line-clamp-2 group-hover:underline ${
                isCurrentEp ? 'text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.4)]' : 'text-white'
              }`}
              title={ep.title}
            >
              {ep.title}
            </h3>

            {currentAppView?.type === 'podcast-creator' && ep.showTitle && (
              <p
                onClick={(e) => {
                  if (targetShowId) {
                    e.stopPropagation();
                    openPodcastShow(targetShowId);
                  }
                }}
                className="text-xs font-semibold text-white/80 hover:underline truncate mt-0.5"
              >
                {ep.showTitle}
              </p>
            )}

            <p className="text-[13px] sm:text-sm text-[#b3b3b3] line-clamp-2 mt-1.5 leading-normal">
              {stripHtmlTags(ep.description)}
            </p>

            {/* Clean Spotify Metadata Line (Video · Date · Duration) */}
            <div className="flex items-center gap-2 text-xs text-[#b3b3b3] font-medium mt-2.5 flex-wrap">
              {ep.explicit && (
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-[2px] bg-[#b3b3b3] text-black text-[10px] font-bold shrink-0">
                  E
                </span>
              )}
              <span>{metaParts.join(' · ')}</span>
              {savedProgress && progressPercent > 0 && (
                <div className="w-20 h-1 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-white to-neutral-300 rounded-full"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              )}
            </div>

            {/* Clean Spotify Action Row */}
            <div
              className="flex items-center justify-between gap-4 mt-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => toggleSaveEpisode(ep)}
                  className={`transition-colors cursor-pointer ${
                    isSaved ? 'text-white' : 'text-[#b3b3b3] hover:text-white'
                  }`}
                  title={isSaved ? 'Remove from Your Episodes' : 'Save to Your Episodes'}
                >
                  {isSaved ? (
                    <Check className="w-5 h-5" />
                  ) : (
                    <Plus className="w-5 h-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleAddEpisodeToQueue(ep, parentShow)}
                  className="text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
                  title="Add to queue"
                >
                  <ListPlus className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleShareEpisode(ep, parentShow)}
                  className="text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
                  title="Share"
                >
                  <Share2 className="w-4 h-4" />
                </button>

                {ep.hasVideo && isCurrentEp && (
                  <button
                    type="button"
                    onClick={() =>
                      switchPlaybackMode(playbackMode === 'video' ? 'audio' : 'video')
                    }
                    className="text-xs font-bold text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
                  >
                    {playbackMode === 'video' ? 'Switch to audio' : 'Switch to video'}
                  </button>
                )}
              </div>

              {/* Spotify Circular Play Button */}
              <button
                type="button"
                onClick={() =>
                  isCurrentEp
                    ? handleTogglePlayPause()
                    : playPodcastEpisode(
                        ep,
                        ep.hasVideo ? 'video' : 'audio',
                        undefined,
                        parentShow
                      )
                }
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shadow-md transition-transform hover:scale-105 active:scale-95 cursor-pointer shrink-0 ${
                  isCurrentEp ? 'bg-gradient-to-br from-white via-neutral-100 to-neutral-300 text-black' : 'bg-white text-black'
                }`}
                title={isThisPlaying ? 'Pause' : 'Play'}
              >
                {isResolving ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : isThisPlaying ? (
                  <Pause className="w-4 h-4 fill-black" />
                ) : (
                  <Play className="w-4 h-4 fill-black ml-0.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Dedicated Main-Viewport Page Renderer (`podcast-show`, `podcast-episode`, `podcast-creator`)
  const renderDedicatedPodcastPage = () => {
    const viewType = currentAppView?.type;

    return (
      <div data-podcast-ui="true" className="min-h-full pb-24 text-white select-none bg-[#121212]">
        {/* Top Navigation Bar */}
        <div className="sticky top-0 z-30 bg-[#121212]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (typeof (window as any).__spotizGoBack === 'function') {
                  (window as any).__spotizGoBack();
                } else {
                  navigateInApp({ type: 'home' });
                }
              }}
              className="w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Go back"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof (window as any).__spotizGoForward === 'function') {
                  (window as any).__spotizGoForward();
                }
              }}
              className="w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white/70 hover:text-white hidden sm:flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Go forward"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigateInApp({ type: 'home' })}
            className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition-colors cursor-pointer shrink-0"
          >
            Podcasts
          </button>
        </div>

        {/* PAGE 1: PODCAST SHOW DETAILS PAGE (1:1 Spotify Show Layout) */}
        {(viewType === 'podcast-show' || viewType === 'podcast-episode') && (
          <div>
            {selectedShow ? (
              <>
                {/* Edge-to-Edge Spotify Show Header */}
                <div
                  className="px-4 sm:px-6 lg:px-8 pt-2 pb-6"
                  style={{
                    background: selectedShow.accentColor
                      ? `linear-gradient(180deg, ${selectedShow.accentColor}88 0%, #121212 100%)`
                      : 'linear-gradient(180deg, rgba(40,56,72,0.75) 0%, #121212 100%)',
                  }}
                >
                  <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-6">
                    <StablePodcastImage
                      src={selectedShow.artworkUrl}
                      fallbackTitle={selectedShow.title}
                      alt={selectedShow.title}
                      className="w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 rounded-xl object-cover shadow-[0_16px_40px_rgba(0,0,0,0.6)] shrink-0"
                    />
                    <div className="flex-1 text-center sm:text-left min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white mb-1">Podcast</p>
                      <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                        {selectedShow.title}
                      </h1>
                      <button
                        type="button"
                        onClick={() =>
                          openCreatorProfilePage(selectedShow.publisher, selectedShow.id)
                        }
                        className="mt-3 text-base sm:text-xl font-bold text-white hover:underline cursor-pointer inline-block"
                      >
                        {selectedShow.publisher}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Spotify Action Bar (Follow + Share) */}
                <div className="px-4 sm:px-6 lg:px-8 py-4 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => toggleFollowShow(selectedShow)}
                    className="px-4 py-1.5 rounded-full font-bold text-sm border border-[#727272] hover:border-white text-white transition-colors cursor-pointer"
                  >
                    {isShowFollowed(selectedShow.id) ? 'Following' : 'Follow'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleShareItem(
                        selectedShow.title,
                        selectedShow.publisher,
                        selectedShow.shareUrl,
                        selectedShow.artworkUrl,
                        'podcast',
                        selectedShow.id
                      )
                    }
                    className="p-2 text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
                    title="Share"
                  >
                    <Share2 className="w-5 h-5" />
                  </button>
                </div>

                {/* Spotify 2-Column Main Body: Left = All Episodes, Right = About */}
                <div className="px-4 sm:px-6 lg:px-8 pt-2 grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Right Column on Desktop / Top on Mobile: About */}
                  <div className="lg:col-span-4 lg:order-2 space-y-5">
                    <div>
                      <h2 className="text-xl font-bold text-white mb-2.5">About</h2>
                      {(() => {
                        const cleanDesc = stripHtmlTags(
                          selectedShow.description || selectedShow.htmlDescription
                        );
                        return (
                          <>
                            <p
                              className={`text-sm text-[#b3b3b3] leading-relaxed whitespace-pre-line ${
                                isShowDescExpanded ? '' : 'line-clamp-4'
                              }`}
                            >
                              {cleanDesc}
                            </p>
                            {cleanDesc.length > 200 && (
                              <button
                                type="button"
                                onClick={() => setIsShowDescExpanded((prev) => !prev)}
                                className="text-sm font-bold text-white hover:underline cursor-pointer mt-1"
                              >
                                {isShowDescExpanded ? 'Show less' : '...more'}
                              </button>
                            )}
                          </>
                        );
                      })()}

                      {/* Plain Spotify Rating Pill */}
                      {selectedShow.rating && (
                        <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#242424] text-xs font-bold text-white">
                          <span>{selectedShow.rating.average}</span>
                          <span>★</span>
                          {selectedShow.rating.totalRatings > 0 && (
                            <span className="text-[#b3b3b3] font-medium">
                              ({(selectedShow.rating.totalRatings / 1000).toFixed(1)}K)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Left Column on Desktop: All Episodes */}
                  <div className="lg:col-span-8 lg:order-1 space-y-3">
                    {/* All Episodes Header + Sort & Search */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
                      <h2 className="text-xl sm:text-2xl font-bold text-white">All Episodes</h2>

                      <div className="flex items-center gap-2.5">
                        <div className="relative flex-1 sm:w-52">
                          <Search className="w-3.5 h-3.5 text-[#b3b3b3] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={showEpisodeSearch}
                            onChange={(e) => setShowEpisodeSearch(e.target.value)}
                            placeholder="Find in episodes"
                            className="w-full pl-8 pr-7 py-1.5 rounded-full bg-[#242424] text-xs text-white placeholder-[#b3b3b3] focus:outline-none focus:ring-1 focus:ring-white"
                          />
                          {showEpisodeSearch && (
                            <button
                              type="button"
                              onClick={() => setShowEpisodeSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#b3b3b3] hover:text-white"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setShowSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                          }
                          className="flex items-center gap-1.5 text-xs font-bold text-[#b3b3b3] hover:text-white shrink-0 cursor-pointer"
                        >
                          <span>
                            {showSortOrder === 'newest' ? 'Newest to Oldest' : 'Oldest to Newest'}
                          </span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Episode Filter Chips */}
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'video', label: 'Video' },
                        { id: 'progress', label: 'In Progress' },
                        { id: 'saved', label: 'Saved' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setShowEpisodeFilter(f.id as any)}
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                            showEpisodeFilter === f.id
                              ? 'bg-white text-black'
                              : 'bg-[#242424] text-white hover:bg-[#2a2a2a]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Episodes List */}
                    {isLoadingShow && (!selectedShow.episodes || selectedShow.episodes.length === 0) ? (
                      <div className="space-y-2 py-2 select-none" aria-busy="true">
                        {[1, 2, 3, 4, 5].map((idx) => (
                          <div
                            key={idx}
                            className="py-4 px-2 sm:px-4 border-b border-white/[0.08] flex items-start gap-3.5 sm:gap-4"
                          >
                            <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg skeleton-shimmer shrink-0" />
                            <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
                              <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                              <div className="h-3 w-full rounded-md skeleton-shimmer" />
                              <div className="h-3 w-1/3 rounded-md skeleton-shimmer" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : filteredShowEpisodes.length === 0 ? (
                      <div className="py-12 text-center text-[#b3b3b3] text-sm">
                        No episodes found.
                      </div>
                    ) : (
                      <div>
                        {filteredShowEpisodes.map((ep, idx) =>
                          renderEpisodeArchiveRow(ep, idx, selectedShow)
                        )}

                        {selectedShow.totalEpisodes &&
                          selectedShow.episodes.length < selectedShow.totalEpisodes && (
                            <div className="pt-6 flex justify-center">
                              <button
                                type="button"
                                onClick={loadMoreShowEpisodes}
                                disabled={isLoadingMoreEpisodes}
                                className="px-5 py-2 rounded-full border border-[#727272] hover:border-white text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                              >
                                {isLoadingMoreEpisodes && (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                )}
                                <span>Show more episodes</span>
                              </button>
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="px-4 sm:px-6 lg:px-8 pt-2 space-y-6 select-none" aria-busy="true">
                <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-6 pb-4">
                  <div className="w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 rounded-xl skeleton-shimmer shrink-0 shadow-xl" />
                  <div className="flex-1 w-full space-y-3 text-center sm:text-left">
                    <div className="h-4 w-20 rounded-md skeleton-shimmer mx-auto sm:mx-0" />
                    <div className="h-8 sm:h-11 w-3/4 rounded-lg skeleton-shimmer mx-auto sm:mx-0" />
                    <div className="h-5 w-40 rounded-md skeleton-shimmer mx-auto sm:mx-0" />
                  </div>
                </div>
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className="py-4 px-2 sm:px-4 border-b border-white/[0.08] flex items-start gap-3.5 sm:gap-4"
                    >
                      <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg skeleton-shimmer shrink-0" />
                      <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
                        <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                        <div className="h-3 w-full rounded-md skeleton-shimmer" />
                        <div className="h-3 w-1/3 rounded-md skeleton-shimmer" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* PAGE 2: PODCAST ARTIST / CREATOR DETAIL PAGE (Shows ALL episodes created by the artist) */}
        {viewType === 'podcast-creator' && (
          <div>
            {isLoadingCreatorPage || !viewedCreator ? (
              <div className="px-4 sm:px-6 lg:px-8 pt-2 space-y-6 select-none" aria-busy="true">
                <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-6 pb-4">
                  <div className="w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 rounded-xl skeleton-shimmer shrink-0 shadow-xl" />
                  <div className="flex-1 w-full space-y-3 text-center sm:text-left">
                    <div className="h-4 w-20 rounded-md skeleton-shimmer mx-auto sm:mx-0" />
                    <div className="h-8 sm:h-11 w-2/3 rounded-lg skeleton-shimmer mx-auto sm:mx-0" />
                    <div className="h-4 w-32 rounded-md skeleton-shimmer mx-auto sm:mx-0" />
                  </div>
                </div>
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className="py-4 px-2 sm:px-4 border-b border-white/[0.08] flex items-start gap-3.5 sm:gap-4"
                    >
                      <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg skeleton-shimmer shrink-0" />
                      <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
                        <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                        <div className="h-3 w-full rounded-md skeleton-shimmer" />
                        <div className="h-3 w-1/3 rounded-md skeleton-shimmer" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Clean Spotify Header for Podcast Artist / Creator */}
                <div
                  className="px-4 sm:px-6 lg:px-8 pt-2 pb-6"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(40,56,72,0.75) 0%, #121212 100%)',
                  }}
                >
                  <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-6">
                    <StablePodcastImage
                      src={viewedCreator.avatarUrl || viewedCreator.shows[0]?.artworkUrl}
                      fallbackTitle={viewedCreator.name}
                      alt={viewedCreator.name}
                      className="w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 rounded-xl object-cover shadow-[0_16px_40px_rgba(0,0,0,0.6)] shrink-0"
                    />
                    <div className="flex-1 text-center sm:text-left min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white mb-1">Podcast</p>
                      <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                        {viewedCreator.name}
                      </h1>
                      <p className="mt-2 text-sm font-semibold text-[#b3b3b3]">
                        {filteredCreatorEpisodes.length} episodes
                      </p>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                {viewedCreator.shows[0] && (
                  <div className="px-4 sm:px-6 lg:px-8 py-4 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => toggleFollowShow(viewedCreator.shows[0])}
                      className="px-4 py-1.5 rounded-full font-bold text-sm border border-[#727272] hover:border-white text-white transition-colors cursor-pointer"
                    >
                      {isShowFollowed(viewedCreator.shows[0].id) ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleShareItem(
                          viewedCreator.name,
                          'Podcast Creator',
                          undefined,
                          viewedCreator.avatarUrl || viewedCreator.shows[0]?.artworkUrl,
                          'artist',
                          `creator-${viewedCreator.name.toLowerCase().replace(/\s+/g, '-')}`
                        )
                      }
                      className="p-2 text-[#b3b3b3] hover:text-white transition-colors cursor-pointer"
                      title="Share"
                    >
                      <Share2 className="w-5 h-5" />
                    </button>
                  </div>
                )}

                {/* Main 2-Column Spotify Layout: All Episodes + About / Shows */}
                <div className="px-4 sm:px-6 lg:px-8 pt-2 grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Right Column: About & Shows */}
                  <div className="lg:col-span-4 lg:order-2 space-y-6">
                    <div>
                      <h2 className="text-xl font-bold text-white mb-2.5">About</h2>
                      <p className="text-sm text-[#b3b3b3] leading-relaxed whitespace-pre-line">
                        {stripHtmlTags(viewedCreator.bio)}
                      </p>
                    </div>

                    {viewedCreator.shows.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-base font-bold text-white">Podcasts</h3>
                        <div className="space-y-2">
                          {viewedCreator.shows.map((show) => (
                            <div
                              key={show.id}
                              onClick={() => openPodcastShow(show)}
                              className="flex items-center gap-3 p-2 rounded-md hover:bg-white/[0.06] cursor-pointer transition-colors"
                            >
                              <StablePodcastImage
                                src={show.artworkUrl}
                                fallbackTitle={show.title}
                                alt={show.title}
                                className="w-12 h-12 rounded-md object-cover shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-white truncate">
                                  {show.title}
                                </p>
                                <p className="text-xs text-[#b3b3b3] truncate">
                                  {show.publisher}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Left Column: All Episodes created by the Artist */}
                  <div className="lg:col-span-8 lg:order-1 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
                      <h2 className="text-xl sm:text-2xl font-bold text-white">All Episodes</h2>

                      <div className="flex items-center gap-2.5">
                        <div className="relative flex-1 sm:w-52">
                          <Search className="w-3.5 h-3.5 text-[#b3b3b3] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={showEpisodeSearch}
                            onChange={(e) => setShowEpisodeSearch(e.target.value)}
                            placeholder="Find in episodes"
                            className="w-full pl-8 pr-7 py-1.5 rounded-full bg-[#242424] text-xs text-white placeholder-[#b3b3b3] focus:outline-none focus:ring-1 focus:ring-white"
                          />
                          {showEpisodeSearch && (
                            <button
                              type="button"
                              onClick={() => setShowEpisodeSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#b3b3b3] hover:text-white"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setShowSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                          }
                          className="flex items-center gap-1.5 text-xs font-bold text-[#b3b3b3] hover:text-white shrink-0 cursor-pointer"
                        >
                          <span>
                            {showSortOrder === 'newest' ? 'Newest to Oldest' : 'Oldest to Newest'}
                          </span>
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Episode Filter Chips */}
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                      {[
                        { id: 'all', label: 'All' },
                        { id: 'video', label: 'Video' },
                        { id: 'progress', label: 'In Progress' },
                        { id: 'saved', label: 'Saved' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setShowEpisodeFilter(f.id as any)}
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                            showEpisodeFilter === f.id
                              ? 'bg-white text-black'
                              : 'bg-[#242424] text-white hover:bg-[#2a2a2a]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {filteredCreatorEpisodes.length === 0 ? (
                      <div className="py-12 text-center text-[#b3b3b3] text-sm">
                        No episodes found.
                      </div>
                    ) : (
                      <div>
                        {filteredCreatorEpisodes.map((ep, idx) =>
                          renderEpisodeArchiveRow(ep, idx, viewedCreator.shows[0])
                        )}

                        {selectedShow &&
                          selectedShow.totalEpisodes &&
                          selectedShow.episodes.length < selectedShow.totalEpisodes && (
                            <div className="pt-6 flex justify-center">
                              <button
                                type="button"
                                onClick={loadMoreShowEpisodes}
                                disabled={isLoadingMoreEpisodes}
                                className="px-5 py-2 rounded-full border border-[#727272] hover:border-white text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                              >
                                {isLoadingMoreEpisodes && (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                )}
                                <span>Show more episodes</span>
                              </button>
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* 1. Portal into the Desktop Right-Side Now Playing Panel (`nre`) */}
      {rightPanelMediaHost &&
        activeEpisode &&
        createPortal(renderUnifiedPlayerMediaStage('right-panel'), rightPanelMediaHost)}
      {rightPanelExtrasHost &&
        activeEpisode &&
        createPortal(renderUnifiedPlayerExtras('right-panel'), rightPanelExtrasHost)}

      {/* 2. Portal into the Mobile / Expanded Fullscreen Player (`rre`) */}
      {fullscreenMediaHost &&
        activeEpisode &&
        createPortal(renderUnifiedPlayerMediaStage('fullscreen'), fullscreenMediaHost)}
      {fullscreenExtrasHost &&
        activeEpisode &&
        createPortal(renderUnifiedPlayerExtras('fullscreen'), fullscreenExtrasHost)}

      {/* 3. Portal into Dedicated Main-Viewport Pages (`#spotiz-podcast-page-host`) */}
      {podcastPageHost && createPortal(renderDedicatedPodcastPage(), podcastPageHost)}

      {/* 4. Portal into the Home Podcasts Discovery & Search Tab (`#spotiz-native-podcasts-container`) */}
      {nativePodcastsHost &&
        createPortal(
          <div className="space-y-8 pb-12" data-podcast-ui="true">
            {/* Authentic Spotify Search Bar & Category Chips */}
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  executePodcastSearch(searchInputText);
                }}
                className="max-w-xl"
              >
                <div className="relative flex items-center">
                  <Search className="w-5 h-5 text-[#b3b3b3] absolute left-4 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInputText}
                    onChange={(e) => setSearchInputText(e.target.value)}
                    placeholder="What do you want to listen to?"
                    className="w-full h-12 pl-12 pr-10 rounded-full bg-[#242424] hover:bg-[#2a2a2a] focus:bg-[#242424] text-sm text-white placeholder-[#b3b3b3] focus:outline-none focus:ring-2 focus:ring-white transition-all"
                  />
                  {searchInputText && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInputText('');
                        setPodcastSearchQuery('');
                        setActiveCategory('all');
                        setSearchResults({ podcasts: [], episodes: [] });
                      }}
                      className="absolute right-3.5 text-[#b3b3b3] hover:text-white cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </form>

              {/* Clean Spotify Filter Chips */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {DISCOVERY_CATEGORIES.map((cat) => {
                  const isActive = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCategory(cat.id);
                        if (cat.query) {
                          setSearchInputText(cat.label);
                          executePodcastSearch(cat.query);
                        } else {
                          setSearchInputText('');
                          setPodcastSearchQuery('');
                          setSearchResults({ podcasts: [], episodes: [] });
                        }
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white text-black font-bold'
                          : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SEARCH RESULTS VIEW */}
            {podcastSearchQuery ? (
              <div className="space-y-6">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'shows', label: 'Podcasts & Shows' },
                    { id: 'episodes', label: 'Episodes' },
                    { id: 'creators', label: 'Creators' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSearchTab(t.id as any)}
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${
                        searchTab === t.id
                          ? 'bg-white text-black font-bold'
                          : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {isSearching ? (
                  <div className="space-y-8 py-2 select-none" aria-busy="true">
                    <div className="space-y-3">
                      <div className="h-6 w-44 rounded-md skeleton-shimmer" />
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                        {[1, 2, 3, 4, 5].map((idx) => (
                          <div key={idx} className="p-3 rounded-md bg-[#181818]/60 space-y-3">
                            <div className="aspect-square w-full rounded-md skeleton-shimmer" />
                            <div className="h-4 w-4/5 rounded skeleton-shimmer" />
                            <div className="h-3 w-3/5 rounded skeleton-shimmer" />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2 max-w-4xl">
                      <div className="h-6 w-32 rounded-md skeleton-shimmer mb-2" />
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className="py-4 px-2 sm:px-4 border-b border-white/[0.08] flex items-start gap-3.5 sm:gap-4"
                        >
                          <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg skeleton-shimmer shrink-0" />
                          <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
                            <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                            <div className="h-3 w-full rounded-md skeleton-shimmer" />
                            <div className="h-3 w-1/3 rounded-md skeleton-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {/* Shows Section */}
                    {(searchTab === 'all' || searchTab === 'shows') &&
                      searchResults.podcasts.length > 0 && (
                        <section className="space-y-3">
                          <h3 className="text-xl font-bold text-white">Podcasts & Shows</h3>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                            {searchResults.podcasts.map((show) => renderShowCard(show))}
                          </div>
                        </section>
                      )}

                    {/* Episodes Section (Rendered as authentic Spotify episode rows) */}
                    {(searchTab === 'all' || searchTab === 'episodes') &&
                      searchResults.episodes.length > 0 && (
                        <section className="space-y-2">
                          <h3 className="text-xl font-bold text-white">Episodes</h3>
                          <div className="max-w-4xl">
                            {searchResults.episodes.map((ep, idx) =>
                              renderEpisodeArchiveRow(ep, idx)
                            )}
                          </div>
                        </section>
                      )}

                    {/* Creators Section */}
                    {(searchTab === 'all' || searchTab === 'creators') &&
                      searchedCreators.length > 0 && (
                        <section className="space-y-3">
                          <h3 className="text-xl font-bold text-white">Creators</h3>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                            {searchedCreators.map((creator) => (
                              <div
                                key={creator.name}
                                data-podcast-ui="true"
                                onClick={() =>
                                  openCreatorProfilePage(creator.name, creator.sampleShowId)
                                }
                                className="p-3 rounded-md bg-[#181818]/60 hover:bg-[#282828] transition-colors cursor-pointer flex flex-col items-center text-center group"
                              >
                                <StablePodcastImage
                                  src={creator.avatarUrl}
                                  fallbackTitle={creator.name}
                                  alt={creator.name}
                                  className="w-full aspect-square rounded-md object-cover bg-[#282828] shadow-lg mb-3"
                                />
                                <h4 className="font-bold text-sm text-white truncate w-full">
                                  {creator.name}
                                </h4>
                                <p className="text-xs text-[#b3b3b3] mt-1">Podcast</p>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                    {searchResults.podcasts.length === 0 &&
                      searchResults.episodes.length === 0 && (
                        <div className="py-12 text-center text-[#b3b3b3] text-sm">
                          No results found for "{podcastSearchQuery}".
                        </div>
                      )}
                  </div>
                )}
              </div>
            ) : (
              /* DEFAULT SPOTIFY PODCAST HOMEPAGE */
              <div className="space-y-8" data-podcast-ui="true">
                {/* 1. Continue Listening */}
                {continueListeningList.length > 0 && activeCategory === 'all' && (
                  <section className="space-y-3">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Continue listening
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {continueListeningList.map(({ episode, positionSec, durationSec, preferredMode }) => {
                        const pct = Math.min(
                          100,
                          Math.round((positionSec / (durationSec || 1)) * 100)
                        );
                        return (
                          <div
                            key={episode.id}
                            onClick={() => playPodcastEpisode(episode, preferredMode)}
                            className="p-3 rounded-md bg-[#181818]/80 hover:bg-[#282828] transition-colors cursor-pointer flex items-center gap-3.5 group relative"
                          >
                            <div className="w-24 h-14 aspect-video rounded-md overflow-hidden bg-[#282828] relative shrink-0">
                              <StablePodcastImage
                                src={episode.artworkUrl || episode.squareArtworkUrl}
                                fallbackTitle={episode.title}
                                alt={episode.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <h4 className="font-bold text-sm text-white truncate">
                                  {episode.title}
                                </h4>
                                <div className="relative shrink-0" data-continue-menu="true">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      e.preventDefault();
                                      if (activeContinueMenu?.episode.id === episode.id) {
                                        setActiveContinueMenu(null);
                                        return;
                                      }
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const menuWidth = 200;
                                      const menuHeight = 104;
                                      const pad = 12;
                                      const left = Math.max(
                                        pad,
                                        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - pad)
                                      );
                                      const openUpward =
                                        window.innerHeight - rect.bottom < menuHeight + pad &&
                                        rect.top > menuHeight + pad;
                                      const top = openUpward
                                        ? rect.top - menuHeight - 6
                                        : rect.bottom + 6;
                                      setActiveContinueMenu({ episode, top, left });
                                    }}
                                    className="p-1.5 rounded-full text-neutral-300 hover:text-white bg-white/[0.06] hover:bg-white/15 active:scale-95 transition-all opacity-100 cursor-pointer flex items-center justify-center"
                                    title="More options"
                                    aria-label="More options"
                                  >
                                    <MoreHorizontal className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                  </button>
                                </div>
                              </div>
                              <p className="text-xs text-[#b3b3b3] truncate">
                                {episode.showTitle || 'Podcast'}
                              </p>
                              <div className="flex items-center gap-2 pt-1">
                                <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-white to-neutral-300 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[11px] text-[#b3b3b3] shrink-0">
                                  {formatDurationHuman(Math.max(0, durationSec - positionSec))} left
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 2. Top Podcasts */}
                {discoveryFeed.featuredShows.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Top podcasts
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                      {(activeCategory === 'video'
                        ? discoveryFeed.featuredShows.filter((s) => s.hasVideo)
                        : discoveryFeed.featuredShows
                      ).map((show) => renderShowCard(show))}
                    </div>
                  </section>
                )}

                {/* 3. Episodes for you */}
                {discoveryFeed.latestEpisodes.length > 0 && activeCategory !== 'video' && (
                  <section className="space-y-2">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Episodes for you
                    </h2>
                    <div className="max-w-4xl">
                      {discoveryFeed.latestEpisodes
                        .slice(0, 8)
                        .map((ep, idx) => renderEpisodeArchiveRow(ep, idx))}
                    </div>
                  </section>
                )}

                {/* 4. Video Podcasts */}
                {discoveryFeed.videoEpisodes.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Video podcasts
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {discoveryFeed.videoEpisodes
                        .slice(0, activeCategory === 'video' ? 12 : 8)
                        .map((ep) => renderEpisodeCard(ep))}
                    </div>
                  </section>
                )}

                {/* 5. Popular in India */}
                {defaultHindiPodcasts.length > 0 && activeCategory !== 'video' && (
                  <section className="space-y-3">
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Popular in India
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                      {defaultHindiPodcasts.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => openDefaultHindiPodcast(item)}
                          className="p-3 rounded-md bg-[#181818]/60 hover:bg-[#282828] transition-colors cursor-pointer flex flex-col justify-start group"
                        >
                          <div className="aspect-square w-full rounded-md overflow-hidden mb-3 bg-[#282828] shadow-[0_8px_24px_rgba(0,0,0,0.5)] relative">
                            <StablePodcastImage
                              src={item.cover}
                              fallbackTitle={item.title}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-bold text-[15px] text-white truncate">
                              {item.title}
                            </h3>
                            <p
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreatorProfilePage(item.publisher, item.id);
                              }}
                              className="text-[13px] text-[#b3b3b3] hover:underline truncate mt-1"
                            >
                              {item.publisher}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {isLoadingDiscovery && discoveryFeed.featuredShows.length === 0 && (
                  <div className="space-y-8 py-2 select-none" aria-busy="true">
                    <div className="space-y-3">
                      <div className="h-6 w-40 rounded-md skeleton-shimmer" />
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                        {[1, 2, 3, 4, 5].map((idx) => (
                          <div key={idx} className="p-3 rounded-md bg-[#181818]/60 space-y-3">
                            <div className="aspect-square w-full rounded-md skeleton-shimmer" />
                            <div className="h-4 w-4/5 rounded skeleton-shimmer" />
                            <div className="h-3 w-3/5 rounded skeleton-shimmer" />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2 max-w-4xl">
                      <div className="h-6 w-44 rounded-md skeleton-shimmer mb-2" />
                      {[1, 2, 3, 4].map((idx) => (
                        <div
                          key={idx}
                          className="py-4 px-2 sm:px-4 border-b border-white/[0.08] flex items-start gap-3.5 sm:gap-4"
                        >
                          <div className="w-24 h-14 sm:w-36 sm:h-20 aspect-video rounded-lg skeleton-shimmer shrink-0" />
                          <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
                            <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                            <div className="h-3 w-full rounded-md skeleton-shimmer" />
                            <div className="h-3 w-1/3 rounded-md skeleton-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>,
          nativePodcastsHost
        )}

      {/* Floating Portal Dropdown Menu for Continue Listening 3-Dot Button (Zero Overlap on Mobile & Desktop) */}
      {activeContinueMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-continue-menu="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${activeContinueMenu.top}px`,
              left: `${activeContinueMenu.left}px`,
              zIndex: 99999,
            }}
            className="w-[200px] bg-[#242424] rounded-xl shadow-[0_18px_48px_rgba(0,0,0,0.85)] border border-white/15 py-1.5 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 select-none"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const ep = activeContinueMenu.episode;
                setActiveContinueMenu(null);
                handleShareEpisode(ep);
              }}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-semibold text-white/95 hover:text-white hover:bg-white/10 active:bg-white/15 flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-neutral-300 shrink-0" />
              <span>Share</span>
            </button>
            <div className="h-px bg-white/10 my-1 mx-2" />
            <button
              type="button"
              onClick={(e) => removeFromContinueListening(activeContinueMenu.episode.id, e)}
              className="w-full px-3.5 py-2.5 text-left text-[13px] font-semibold text-white/95 hover:text-white hover:bg-white/10 active:bg-white/15 flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-neutral-300 shrink-0" />
              <span>Remove from History</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
};
export const HeadPhonixPodcastExperience = SpotifyPodcastExperience;
export default HeadPhonixPodcastExperience;

