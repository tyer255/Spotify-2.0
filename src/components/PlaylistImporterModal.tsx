import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Check,
  Play,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  ClipboardPaste,
  Search,
  Edit3,
  Link2,
} from 'lucide-react';

interface ImportedTrack {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album: string;
  albumId: string;
  duration: number;
  artworkUrl: string;
  images: {
    small: string;
    medium: string;
    large: string;
  };
  playbackAvailability: boolean;
  streamUrl: string;
  mimeType: string;
  provider: string;
  isrc?: string;
}

interface ImportedPlaylistData {
  source: 'spotify' | 'youtube' | 'apple';
  sourceId: string;
  title: string;
  description: string;
  coverImage: string;
  owner: string;
  trackCount: number;
  tracks: ImportedTrack[];
}

interface PlaylistImporterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

import {
  isAppleMusicInput,
  extractAppleMusicPlaylistClient,
} from '../utils/appleMusicExtractor';

function formatDuration(sec: number): string {
  if (!sec || isNaN(sec) || sec <= 0) return '3:30';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatTotalDuration(tracks: ImportedTrack[]): string {
  const totalSec = tracks.reduce((acc, t) => acc + (t.duration || 210), 0);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.max(1, Math.floor((totalSec % 3600) / 60));
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${mins} min`;
}

/**
 * Custom Multi-Layered Playlist Import Studio SVG Emblem (Clean White/Silver)
 */
const PlaylistImportStudioSvg: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    className={className}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="hpxImportCardGrad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#A3A3A3" stopOpacity="0.75" />
      </linearGradient>
      <linearGradient id="hpxImportSubtleGrad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
      </linearGradient>
    </defs>
    <rect
      x="6"
      y="4"
      width="18"
      height="18"
      rx="4.5"
      fill="url(#hpxImportSubtleGrad)"
      stroke="rgba(255,255,255,0.28)"
      strokeWidth="1.2"
    />
    <rect
      x="3"
      y="8"
      width="19"
      height="19"
      rx="5"
      fill="rgba(24,26,34,0.9)"
      stroke="url(#hpxImportCardGrad)"
      strokeWidth="1.6"
    />
    <path
      d="M8 14.5H13.5M8 18.5H11.5"
      stroke="white"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="15.5" cy="20.5" r="2" fill="white" />
    <path
      d="M17.5 20.5V13.5L20 14.5"
      stroke="white"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="23.5" cy="21.5" r="6" fill="#FFFFFF" />
    <path
      d="M23.5 18.5V24M23.5 24L21.2 21.7M23.5 24L25.8 21.7"
      stroke="#0A0C10"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SpotifyMonochromeSvg: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
  </svg>
);

const YouTubeMonochromeSvg: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

const AppleMusicMonochromeSvg: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83zM15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" />
  </svg>
);

function getSourceLabel(source: ImportedPlaylistData['source']): string {
  if (source === 'apple') return 'Apple Music';
  if (source === 'spotify') return 'Spotify';
  return 'YouTube';
}

export const PlaylistImporterModal: React.FC<PlaylistImporterModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<ImportedPlaylistData | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [importedPlaylistId, setImportedPlaylistId] = useState<string | null>(null);
  const [trackFilter, setTrackFilter] = useState('');

  const handleExtract = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl !== undefined ? overrideUrl : urlInput).trim();
    if (!targetUrl) {
      setError('Paste a public Spotify, YouTube, or Apple Music playlist link to begin.');
      return;
    }

    setLoading(true);
    setError(null);
    setImportedPlaylistId(null);

    try {
      if (isAppleMusicInput(targetUrl)) {
        const appleData = await extractAppleMusicPlaylistClient(targetUrl);
        setPreviewData(appleData);
        setCustomTitle(appleData.title || 'Imported Playlist');
        setExcludedIds(new Set());
        setTrackFilter('');
        return;
      }

      const res = await fetch('/api/playlists/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || 'Could not extract tracks from this link.');
      }
      setPreviewData(json.data);
      setCustomTitle(json.data.title || 'Imported Playlist');
      setExcludedIds(new Set());
      setTrackFilter('');
    } catch (err: any) {
      setError(err?.message || 'Failed to extract playlist. Please verify the link is public.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrlInput(text.trim());
        setError(null);
        if (
          text.includes('spotify.com') ||
          text.includes('youtube.com') ||
          text.includes('youtu.be') ||
          isAppleMusicInput(text)
        ) {
          handleExtract(text.trim());
        }
      }
    } catch {
      // Clipboard permission denied or unsupported
    }
  };

  const toggleTrackSelection = (trackId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  };

  const selectedTracks = previewData
    ? previewData.tracks.filter((t) => !excludedIds.has(t.id))
    : [];

  const filteredTracks = previewData
    ? previewData.tracks.filter((t) => {
        if (!trackFilter.trim()) return true;
        const q = trackFilter.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album && t.album.toLowerCase().includes(q))
        );
      })
    : [];

  const handleSaveToLibrary = async () => {
    if (!previewData || selectedTracks.length === 0) return;
    setSaving(true);
    setError(null);

    try {
      const uCtx = (window as any).__spotizUserContext;
      const finalTitle = customTitle.trim() || previewData.title || 'Imported Playlist';
      const finalDesc =
        previewData.description ||
        `Imported from ${getSourceLabel(previewData.source)} • ${selectedTracks.length} songs`;

      if (uCtx?.createPlaylist) {
        const created = await uCtx.createPlaylist(
          finalTitle,
          finalDesc,
          previewData.coverImage || selectedTracks[0]?.artworkUrl || '',
          selectedTracks
        );
        uCtx.showToast?.(`Added "${finalTitle}" to Your Library`);
        if (created?.id) {
          setImportedPlaylistId(created.id);
        }
      } else {
        const newId = `user-pl-${Date.now()}`;
        const existing = JSON.parse(localStorage.getItem('spotify_user_playlists') || '[]');
        const newPl = {
          id: newId,
          title: finalTitle,
          description: finalDesc,
          coverImage: previewData.coverImage || selectedTracks[0]?.artworkUrl || '',
          userId: 'guest-user',
          isPublic: true,
          tracks: selectedTracks,
          createdAt: new Date().toISOString().split('T')[0],
          updatedAt: new Date().toISOString().split('T')[0],
          likesCount: 0,
          color: '#ffffff',
        };
        localStorage.setItem('spotify_user_playlists', JSON.stringify([newPl, ...existing]));
        setImportedPlaylistId(newId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save playlist to library.');
    } finally {
      setSaving(false);
    }
  };

  const handlePlayAllNow = () => {
    if (selectedTracks.length === 0) return;
    const pCtx = (window as any).__spotizPlayerContext;
    if (pCtx?.playTrack) {
      pCtx.playTrack(selectedTracks[0], selectedTracks);
      (window as any).__spotizUserContext?.showToast?.(
        `Playing "${customTitle || previewData?.title}"`
      );
      onClose();
    }
  };

  const handlePlaySingleTrack = (track: ImportedTrack, e: React.MouseEvent) => {
    e.stopPropagation();
    const pCtx = (window as any).__spotizPlayerContext;
    if (pCtx?.playTrack) {
      const queue = selectedTracks.length > 0 ? selectedTracks : [track];
      pCtx.playTrack(track, queue);
      (window as any).__spotizUserContext?.showToast?.(`Playing "${track.title}"`);
    }
  };

  const handleOpenInLibrary = () => {
    if (!importedPlaylistId) return;
    const nav = (window as any).__spotizNavigate;
    onClose();
    if (typeof nav === 'function') {
      nav({ type: 'playlist', playlistId: importedPlaylistId });
    }
  };

  const resetModal = () => {
    setPreviewData(null);
    setImportedPlaylistId(null);
    setError(null);
    setTrackFilter('');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center p-0 sm:p-4 select-none"
          onClick={onClose}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/80 backdrop-blur-md"
          />

          {/* Main Sheet (Mobile/Tablet Scrollable Sheet / Desktop Studio Modal) */}
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-2xl rounded-t-[28px] sm:rounded-[28px] bg-gradient-to-b from-[#1a1e28]/98 via-[#10131b]/98 to-[#090b10] border-t sm:border border-white/15 shadow-[0_28px_90px_rgba(0,0,0,0.9)] overflow-hidden text-white flex flex-col max-h-[92dvh] sm:max-h-[86vh] backdrop-blur-3xl"
          >
            {/* Dynamic Ambient Glow Layer */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden z-0">
              {previewData?.coverImage ? (
                <img
                  src={previewData.coverImage}
                  alt=""
                  className="w-full h-full object-cover blur-3xl opacity-30 scale-125 saturate-150 transition-all duration-700"
                />
              ) : (
                <div className="w-72 h-72 -top-28 left-1/2 -translate-x-1/2 absolute rounded-full bg-white/[0.06] blur-3xl" />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#10131b]/85 to-[#090b10]" />
            </div>

            {/* Mobile Drag Handle */}
            <div className="sm:hidden w-9 h-1 bg-white/20 rounded-full mx-auto mt-2.5 shrink-0 relative z-10" />

            {/* Compact Sticky Header */}
            <div className="relative z-10 flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-white shadow-md shrink-0">
                  <PlaylistImportStudioSvg className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                    Import External Playlist
                  </h2>
                  <p className="text-[11px] text-neutral-400 truncate">
                    Spotify, YouTube & Apple Music playlists to Your Library
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 flex items-center justify-center text-neutral-300 hover:text-white transition-all cursor-pointer shrink-0"
                aria-label="Close importer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Unified Vertical Scrollable Body */}
            <div className="relative z-10 px-4 sm:px-5 py-4 overflow-y-auto overscroll-contain flex-1 space-y-4">
              {/* Responsive Mobile-First URL Paste Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="w-full sm:flex-1 flex items-center gap-2.5 pl-3.5 pr-2 h-12 rounded-2xl sm:rounded-full bg-white/[0.07] focus-within:bg-white/[0.11] border border-white/15 focus-within:border-white/40 shadow-inner transition-all min-w-0 shrink-0">
                  <Link2 className="w-4 h-4 text-neutral-400 shrink-0" />
                  <input
                    type="url"
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !loading) {
                        e.preventDefault();
                        handleExtract();
                      }
                    }}
                    placeholder="Paste Spotify, YouTube or Apple Music link..."
                    className="flex-1 w-full bg-transparent text-[13px] sm:text-sm text-white placeholder-neutral-400 focus:outline-none min-w-0 truncate"
                  />

                  {!urlInput ? (
                    <button
                      type="button"
                      onClick={handlePasteClipboard}
                      className="h-8 px-3 rounded-xl sm:rounded-full bg-white/12 hover:bg-white/20 active:scale-95 text-xs font-bold text-white flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                      title="Paste from clipboard"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Paste</span>
                    </button>
                  ) : (
                    !loading && (
                      <button
                        type="button"
                        onClick={() => {
                          setUrlInput('');
                          setError(null);
                        }}
                        className="w-8 h-8 rounded-full text-neutral-300 hover:text-white bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title="Clear link"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleExtract()}
                  disabled={loading || !urlInput.trim()}
                  className="w-full sm:w-auto h-11 sm:h-12 px-5 rounded-2xl sm:rounded-full bg-white hover:bg-neutral-200 active:scale-[0.98] disabled:opacity-40 text-black font-extrabold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 shadow-[0_4px_20px_rgba(255,255,255,0.18)] cursor-pointer shrink-0"
                >
                  {loading ? (
                    <span className="animate-pulse">Extracting Playlist...</span>
                  ) : (
                    <>
                      <span>Fetch Playlist</span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </>
                  )}
                </button>
              </div>

              {/* Error Alert */}
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-red-200 text-xs leading-relaxed break-words"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="min-w-0 flex-1">{error}</span>
                </motion.div>
              )}

              {/* Shimmer Skeleton Loading State */}
              {loading && !previewData && (
                <div className="space-y-3.5 pt-1 select-none" aria-busy="true">
                  {/* Playlist Header Card Skeleton */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row gap-3.5 sm:items-center">
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl skeleton-shimmer shrink-0 shadow-lg" />
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-20 rounded-full skeleton-shimmer" />
                          <div className="h-3.5 w-16 rounded-full skeleton-shimmer" />
                        </div>
                        <div className="h-5 sm:h-6 w-3/4 rounded-lg skeleton-shimmer" />
                        <div className="h-3 w-1/2 rounded-md skeleton-shimmer" />
                      </div>
                    </div>
                  </div>

                  {/* Filter & Selection Toolbar Skeleton */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-9 flex-1 rounded-xl skeleton-shimmer" />
                    <div className="h-9 w-24 rounded-xl skeleton-shimmer shrink-0" />
                  </div>

                  {/* Track Rows Shimmer Skeleton */}
                  <div className="space-y-1.5">
                    {[1, 2, 3, 4, 5].map((idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center gap-3"
                      >
                        <div className="w-5 h-5 rounded-md skeleton-shimmer shrink-0" />
                        <div className="w-10 h-10 rounded-lg skeleton-shimmer shrink-0" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="h-3.5 w-3/5 rounded-md skeleton-shimmer" />
                          <div className="h-2.5 w-2/5 rounded-md skeleton-shimmer" />
                        </div>
                        <div className="h-3.5 w-9 rounded-md skeleton-shimmer shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Supported Sources Info Cards (Spotify, YouTube & Apple Music) */}
              {!previewData && !loading && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                      <SpotifyMonochromeSvg className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs sm:text-sm font-bold text-white">
                        Spotify Playlists & Albums
                      </h4>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        Supports any public playlist or album link from open.spotify.com with full artwork.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                      <YouTubeMonochromeSvg className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs sm:text-sm font-bold text-white">
                        YouTube & YT Music Playlists
                      </h4>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        Supports public or unlisted youtube.com/playlist?list=... and mix links.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                      <AppleMusicMonochromeSvg className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs sm:text-sm font-bold text-white">
                        Apple Music Playlists & Albums
                      </h4>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        Supports public playlist and album links from music.apple.com across all regions.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Extracted Playlist Hero & Tracklist */}
              {previewData && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4"
                >
                  {/* Compact Responsive Playlist Hero Card */}
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.05] border border-white/15 flex items-center gap-3.5 min-w-0">
                    <img
                      src={previewData.coverImage || selectedTracks[0]?.artworkUrl}
                      alt={previewData.title}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover bg-neutral-900 shadow-lg border border-white/10 shrink-0"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-300">
                        {previewData.source === 'spotify' ? (
                          <SpotifyMonochromeSvg className="w-3.5 h-3.5 text-white shrink-0" />
                        ) : previewData.source === 'apple' ? (
                          <AppleMusicMonochromeSvg className="w-3.5 h-3.5 text-white shrink-0" />
                        ) : (
                          <YouTubeMonochromeSvg className="w-3.5 h-3.5 text-white shrink-0" />
                        )}
                        <span className="font-semibold">
                          {getSourceLabel(previewData.source)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedTracks.length} songs</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTotalDuration(selectedTracks)}</span>
                      </div>

                      {/* Editable Playlist Title */}
                      <div className="relative group flex items-center gap-1.5 min-w-0">
                        <input
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          className="w-full bg-transparent text-sm sm:text-lg font-extrabold tracking-tight text-white border-b border-transparent hover:border-white/20 focus:border-white focus:outline-none pb-0.5 truncate transition-colors min-w-0"
                          placeholder="Playlist Title"
                        />
                        <Edit3 className="w-3.5 h-3.5 text-neutral-400 shrink-0 opacity-60 group-hover:opacity-100 pointer-events-none hidden sm:block" />
                      </div>

                      <p className="text-[11px] text-neutral-400 truncate">
                        {previewData.owner
                          ? `Curated by ${previewData.owner}`
                          : 'Ready to save into Your Library'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={resetModal}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/15 text-neutral-300 hover:text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                      title="Import a different link"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Saved Confirmation Banner */}
                  {importedPlaylistId && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="p-3.5 rounded-2xl bg-white/10 border border-white/25 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">
                            Added to Your Library!
                          </p>
                          <p className="text-[11px] text-neutral-300 truncate">
                            "{customTitle || previewData.title}" is ready to stream.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenInLibrary}
                        className="px-3.5 py-1.5 rounded-full bg-white hover:bg-neutral-200 active:scale-95 text-black font-extrabold text-xs flex items-center gap-1 shrink-0 shadow-sm cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </motion.div>
                  )}

                  {/* Tracklist Filter & Select Bar */}
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="relative flex-1 sm:max-w-xs">
                        <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={trackFilter}
                          onChange={(e) => setTrackFilter(e.target.value)}
                          placeholder="Find in extracted songs..."
                          className="w-full h-9 bg-white/[0.06] border border-white/10 rounded-full pl-9 pr-4 text-xs text-white placeholder-neutral-400 focus:outline-none focus:border-white/30"
                        />
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 text-xs px-1">
                        <span className="text-neutral-400 tabular-nums">
                          {selectedTracks.length} of {previewData.tracks.length} selected
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (excludedIds.size > 0) {
                              setExcludedIds(new Set());
                            } else {
                              setExcludedIds(new Set(previewData.tracks.map((t) => t.id)));
                            }
                          }}
                          className="font-bold text-white hover:underline cursor-pointer"
                        >
                          {excludedIds.size > 0 ? 'Select All' : 'Deselect All'}
                        </button>
                      </div>
                    </div>

                    {/* Track Rows (Flows naturally in the unified scroll sheet) */}
                    <div className="space-y-1 pb-2">
                      {filteredTracks.map((track, idx) => {
                        const isSelected = !excludedIds.has(track.id);
                        return (
                          <div
                            key={`${track.id}-${idx}`}
                            onClick={() => toggleTrackSelection(track.id)}
                            className={`flex items-center gap-2.5 sm:gap-3 px-2.5 py-2 rounded-xl hover:bg-white/[0.08] transition-all cursor-pointer group min-w-0 ${
                              isSelected ? 'opacity-100' : 'opacity-45'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center border shrink-0 transition-all ${
                                isSelected
                                  ? 'bg-white border-white text-black shadow-sm'
                                  : 'border-white/30 bg-transparent group-hover:border-white/60'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>

                            <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-neutral-900 shadow-sm shrink-0">
                              <img
                                src={track.artworkUrl}
                                alt={track.title}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                              <button
                                type="button"
                                onClick={(e) => handlePlaySingleTrack(track, e)}
                                className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                                title={`Preview ${track.title}`}
                              >
                                <Play className="w-3.5 h-3.5 fill-white text-white" />
                              </button>
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-bold text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                                {track.artist}
                              </p>
                            </div>

                            <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
                              {formatDuration(track.duration)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {/* Bottom Frosted Action Dock when playlist is loaded */}
            {previewData && (
              <div className="relative z-10 px-4 sm:px-5 py-3 bg-[#0c0f16]/95 backdrop-blur-2xl border-t border-white/10 flex items-center justify-between gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handlePlayAllNow}
                  disabled={selectedTracks.length === 0}
                  className="h-10 sm:h-11 px-4 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>Play Now</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  disabled={saving || selectedTracks.length === 0}
                  className="flex-1 h-10 sm:h-11 px-4 rounded-full bg-white hover:bg-neutral-200 active:scale-[0.98] text-black font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_6px_24px_rgba(255,255,255,0.18)] transition-all disabled:opacity-40 cursor-pointer min-w-0"
                >
                  {saving ? (
                    <span className="truncate animate-pulse">Saving...</span>
                  ) : importedPlaylistId ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
                      <span className="truncate">Saved to Library</span>
                    </>
                  ) : (
                    <>
                      <PlaylistImportStudioSvg className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        Save {selectedTracks.length} Songs to Library
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
