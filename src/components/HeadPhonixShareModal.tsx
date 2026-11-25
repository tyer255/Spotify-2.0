import React, { useState, useEffect, useRef, useCallback } from 'react';
import { toPng, toBlob } from 'html-to-image';
import {
  Link2,
  Check,
  MessageSquare,
  Share2,
  Play,
  Loader2,
  Headphones,
} from 'lucide-react';

export interface HeadPhonixShareTrack {
  id: string;
  title: string;
  artist: string;
  image?: string;
  images?: { small?: string; medium?: string; large?: string };
}

export interface HeadPhonixSharePayload {
  type: 'podcast' | 'playlist' | 'track';
  data: {
    id: string;
    title: string;
    subtitle?: string;
    showTitle?: string;
    publisher?: string;
    artworkUrl?: string;
    showArtworkUrl?: string;
    durationSec?: number;
    description?: string;
    color?: string;
    coverImage?: string;
    tracks?: HeadPhonixShareTrack[];
    isBlend?: boolean;
    artist?: string;
    album?: string;
  };
}

export const HeadPhonixShareModal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [payload, setPayload] = useState<HeadPhonixSharePayload | null>(null);
  const [cardIndex, setCardIndex] = useState<number>(0); // 0 = Card A (Track Preview), 1 = Card B (Cover Card)
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Drag-to-dismiss states
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState<boolean>(false);
  const touchStartY = useRef<number>(0);
  const touchStartTime = useRef<number>(0);

  // Horizontal swipe state for playlist cards
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  // Expose global window API and custom event listener
  useEffect(() => {
    const handleOpen = (e: CustomEvent<HeadPhonixSharePayload>) => {
      if (e.detail) {
        setPayload(e.detail);
        setCardIndex(0);
        setIsCollaborative(Boolean(e.detail.data?.isBlend));
        setCopied(false);
        setDragOffsetY(0);
        setIsOpen(true);
      }
    };

    window.addEventListener('headphonix:open_share' as any, handleOpen as any);
    (window as any).__openHeadPhonixShare = (p: HeadPhonixSharePayload) => {
      setPayload(p);
      setCardIndex(0);
      setIsCollaborative(Boolean(p.data?.isBlend));
      setCopied(false);
      setDragOffsetY(0);
      setIsOpen(true);
    };

    return () => {
      window.removeEventListener('headphonix:open_share' as any, handleOpen as any);
      delete (window as any).__openHeadPhonixShare;
    };
  }, []);

  const closeModal = useCallback(() => {
    // Animate down before unmounting
    setDragOffsetY(window.innerHeight || 600);
    setTimeout(() => {
      setIsOpen(false);
      setDragOffsetY(0);
    }, 220);
  }, []);

  // Drag down handlers on the bottom sheet / drag handle
  const handleSheetTouchStart = (e: React.TouchEvent) => {
    const sheetEl = sheetRef.current;
    // Only allow downward drag if scrolled to top
    if (sheetEl && sheetEl.scrollTop > 5) return;
    touchStartY.current = e.touches[0].clientY;
    touchStartTime.current = Date.now();
    setIsDraggingSheet(true);
  };

  const handleSheetTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingSheet) return;
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - touchStartY.current;
    if (deltaY > 0) {
      // User is dragging down
      setDragOffsetY(deltaY);
    } else {
      // User dragging up slightly, apply rubber-band damping
      setDragOffsetY(deltaY * 0.2);
    }
  };

  const handleSheetTouchEnd = (e: React.TouchEvent) => {
    if (!isDraggingSheet) return;
    setIsDraggingSheet(false);
    const endY = e.changedTouches[0].clientY;
    const deltaY = endY - touchStartY.current;
    const durationMs = Date.now() - touchStartTime.current;
    const velocity = deltaY / Math.max(1, durationMs);

    // If dragged down > 70px or flicked quickly downward
    if (deltaY > 70 || velocity > 0.45) {
      closeModal();
    } else {
      // Snap back smoothly
      setDragOffsetY(0);
    }
  };

  // Mouse drag down handler for desktop users
  const handleMouseDown = (e: React.MouseEvent) => {
    touchStartY.current = e.clientY;
    touchStartTime.current = Date.now();
    setIsDraggingSheet(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - touchStartY.current;
      if (deltaY > 0) {
        setDragOffsetY(deltaY);
      } else {
        setDragOffsetY(deltaY * 0.2);
      }
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setIsDraggingSheet(false);
      const deltaY = upEvent.clientY - touchStartY.current;
      const durationMs = Date.now() - touchStartTime.current;
      const velocity = deltaY / Math.max(1, durationMs);
      if (deltaY > 70 || velocity > 0.45) {
        closeModal();
      } else {
        setDragOffsetY(0);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Format duration into "1h 39min" or "45 min"
  const formatDuration = useCallback((seconds?: number): string => {
    if (!seconds || seconds <= 0) return '45 min';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hrs > 0) {
      return `${hrs}h ${mins}min`;
    }
    return `${mins} min`;
  }, []);

  // Generate the actual URL and register metadata with server for WhatsApp crawlers
  const getShareUrlAndText = useCallback(async (): Promise<{ url: string; title: string; text: string }> => {
    if (!payload) return { url: window.location.href, title: 'HeadPhonix', text: 'Listen on HeadPhonix' };

    const { type, data } = payload;
    const origin = window.location.origin;
    let url = origin;
    let title = data.title || 'HeadPhonix';
    let text = `Listen to "${data.title}" on HeadPhonix!`;

    if (type === 'podcast') {
      const showName = data.showTitle || data.publisher || 'Podcast';
      url = `${origin}/?episode=${encodeURIComponent(data.id)}`;
      title = `${data.title} • ${showName}`;
      text = `Listen to "${data.title}" from ${showName} on HeadPhonix!`;
    } else if (type === 'playlist') {
      if (isCollaborative) {
        url = `${origin}/?blend=${encodeURIComponent(data.id)}`;
        text = `Join my collaborative playlist "${data.title}" on HeadPhonix and add songs!`;
      } else {
        url = `${origin}/?playlist=${encodeURIComponent(data.id)}`;
        text = `Listen to playlist "${data.title}" on HeadPhonix!`;
      }
    } else if (type === 'track') {
      url = `${origin}/?track=${encodeURIComponent(data.id)}`;
      text = `Listen to "${data.title}" by ${data.artist || 'HeadPhonix'}!`;
    }

    // Register share record on server so WhatsApp and other crawlers fetch rich dynamic OG tags immediately
    try {
      fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          targetId: data.id,
          songId: data.id,
          title: data.title,
          artist: data.artist || data.showTitle || data.publisher || 'HeadPhonix',
          showTitle: data.showTitle || data.publisher,
          artwork: data.artworkUrl || data.coverImage || (data.tracks?.[0]?.images?.large) || (data.tracks?.[0]?.image) || '',
          durationSec: data.durationSec,
          description: data.description || (type === 'podcast' ? `Episode from ${data.showTitle || 'Podcast'}` : `Playlist with ${data.tracks?.length || 0} tracks`),
          isCollaborative,
          tracks: (data.tracks || []).slice(0, 8).map(t => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            image: t.images?.small || t.images?.medium || t.image
          }))
        })
      }).catch(() => {});
    } catch {}

    return { url, title, text };
  }, [payload, isCollaborative]);

  // Handle Copy Link
  const handleCopyLink = async () => {
    const { url } = await getShareUrlAndText();
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  // Handle WhatsApp Share
  const handleWhatsApp = async () => {
    const { url, text } = await getShareUrlAndText();
    const whatsappMsg = `${text}\n${url}`;
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappMsg)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  // Handle Instagram Stories / Image export
  const handleStories = async () => {
    if (!cardRef.current) return;
    setIsExporting(true);
    try {
      const blob = await toBlob(cardRef.current, {
        pixelRatio: 2,
        backgroundColor: '#121212',
        cacheBust: true,
      });

      if (!blob) {
        throw new Error('Could not generate card image');
      }

      const file = new File([blob], `headphonix-share-${Date.now()}.png`, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: payload?.data.title || 'HeadPhonix',
          text: 'Listen on HeadPhonix'
        });
        setIsExporting(false);
        return;
      }

      const dataUrl = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `headphonix-${payload?.type || 'share'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.warn('Stories image export error:', err);
      handleCopyLink();
    } finally {
      setIsExporting(false);
    }
  };

  // Handle Text Message / SMS
  const handleTextMessage = async () => {
    const { url, text } = await getShareUrlAndText();
    const smsUrl = `sms:?&body=${encodeURIComponent(`${text} ${url}`)}`;
    window.location.href = smsUrl;
  };

  // Handle Native More Share
  const handleMoreShare = async () => {
    const { url, title, text } = await getShareUrlAndText();
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
      } catch {}
    } else {
      handleCopyLink();
    }
  };

  // Touch Swipe for Playlist Cards (Card A <-> Card B)
  const onCarouselTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const onCarouselTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    if (diff > 45) {
      setCardIndex((prev) => (prev === 0 ? 1 : 0));
    } else if (diff < -45) {
      setCardIndex((prev) => (prev === 1 ? 0 : 1));
    }
    setTouchStartX(null);
  };

  if (!isOpen || !payload) return null;

  const { type, data } = payload;
  const isPodcast = type === 'podcast';
  const isPlaylist = type === 'playlist';

  // Get artwork images for 2x2 collage
  const collageImages: string[] = [];
  if (data.coverImage) collageImages.push(data.coverImage);
  if (data.artworkUrl && !collageImages.includes(data.artworkUrl)) collageImages.push(data.artworkUrl);
  if (data.tracks && data.tracks.length > 0) {
    for (const t of data.tracks) {
      const img = t.images?.medium || t.images?.large || t.images?.small || t.image;
      if (img && !collageImages.includes(img)) {
        collageImages.push(img);
      }
      if (collageImages.length >= 4) break;
    }
  }

  const primaryCover = data.coverImage || data.artworkUrl || collageImages[0] || '/pwa-512x512.png';
  const previewTracks = (data.tracks || []).slice(0, 4);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex flex-col justify-end pointer-events-auto select-none overflow-hidden"
    >
      {/* Dark backdrop with click-to-dismiss */}
      <div
        onClick={closeModal}
        className="absolute inset-0 bg-black/80 backdrop-blur-md transition-opacity duration-200"
      />

      {/* Slide-up bottom sheet container with drag-to-dismiss */}
      <div
        ref={sheetRef}
        onTouchStart={handleSheetTouchStart}
        onTouchMove={handleSheetTouchMove}
        onTouchEnd={handleSheetTouchEnd}
        style={{
          transform: `translateY(${Math.max(0, dragOffsetY)}px)`,
          transition: isDraggingSheet ? 'none' : 'transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1)',
          scrollbarWidth: 'none',
        }}
        className="relative z-10 w-full max-w-md mx-auto bg-[#181818] rounded-t-[32px] pt-3 pb-8 px-5 shadow-2xl border-t border-white/10 max-h-[92vh] flex flex-col overflow-y-auto animate-in slide-in-from-bottom duration-300 touch-pan-y"
      >
        {/* DRAG HANDLE ONLY (NO close cross button, drag down to dismiss) */}
        <div
          className="w-12 h-1.5 bg-neutral-600 rounded-full mx-auto mb-3 cursor-grab active:cursor-grabbing hover:bg-neutral-500 transition-colors select-none"
          onMouseDown={handleMouseDown}
          onClick={closeModal}
        />

        {/* MAIN SHARE CARDS CONTAINER */}
        <div className="w-full py-1 flex flex-col items-center">
          {/* ============================================================== */}
          {/* 1. PODCAST EPISODE SHARE CARD — LANDSCAPE PROPORTION           */}
          {/* ============================================================== */}
          {isPodcast && (
            <div
              ref={cardRef}
              className="w-full max-w-[360px] rounded-2xl p-3.5 sm:p-4 shadow-2xl overflow-hidden relative"
              style={{
                background: 'linear-gradient(180deg, #991316 0%, #4D090B 100%)',
              }}
            >
              {/* Wide 16:9 Landscape Episode Artwork */}
              <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden shadow-xl mb-3 bg-black/40">
                <img
                  src={data.artworkUrl || data.showArtworkUrl || '/pwa-512x512.png'}
                  alt={data.title}
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Episode Info Row: Show square avatar + Episode Title + Show Name */}
              <div className="flex items-center gap-3 mb-2.5">
                <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-black/50 shadow-md">
                  <img
                    src={data.showArtworkUrl || data.artworkUrl || '/pwa-512x512.png'}
                    alt={data.showTitle || 'Podcast'}
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-white font-extrabold text-xs sm:text-sm leading-snug line-clamp-1">
                    {data.title}
                  </h3>
                  <p className="text-white/80 text-[11px] sm:text-xs font-medium truncate mt-0.5">
                    {data.showTitle || data.publisher || 'Podcast'}
                  </p>
                </div>
              </div>

              {/* Bottom Card Branding & Duration Row */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-white">
                {/* Website Branding (HeadPhonix) */}
                <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm tracking-tight">
                  <div className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center">
                    <Headphones className="w-3 h-3 text-black stroke-[2.5]" />
                  </div>
                  <span>HeadPhonix</span>
                </div>

                {/* Duration */}
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-white/90">
                  <Play className="w-3 h-3 fill-white text-white" />
                  <span>Episode • {formatDuration(data.durationSec)}</span>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 2. PLAYLIST SHARING — TWO CARD DESIGNS (A & B)                  */}
          {/* ============================================================== */}
          {isPlaylist && (
            <div
              className="w-full relative"
              onTouchStart={onCarouselTouchStart}
              onTouchEnd={onCarouselTouchEnd}
            >
              {/* CARD DESIGN A: Playlist Track Preview */}
              {cardIndex === 0 && (
                <div
                  ref={cardRef}
                  className="w-full rounded-3xl p-5 shadow-2xl overflow-hidden relative transition-all duration-300"
                  style={{
                    background: 'linear-gradient(180deg, #32373B 0%, #1E2124 100%)',
                  }}
                >
                  {/* Top Area: Collage / Artwork + Title (NO creator name) */}
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden shadow-lg flex-shrink-0 bg-neutral-800 grid grid-cols-2 grid-rows-2">
                      {collageImages.length >= 4 ? (
                        collageImages.slice(0, 4).map((img, idx) => (
                          <img
                            key={idx}
                            src={img}
                            alt=""
                            crossOrigin="anonymous"
                            className="w-full h-full object-cover"
                          />
                        ))
                      ) : (
                        <img
                          src={primaryCover}
                          alt={data.title}
                          crossOrigin="anonymous"
                          className="w-full h-full object-cover col-span-2 row-span-2"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-white font-extrabold text-lg sm:text-xl leading-tight line-clamp-2">
                        {data.title}
                      </h3>
                    </div>
                  </div>

                  {/* 4 Tracks List */}
                  <div className="space-y-2.5 mb-4">
                    {previewTracks.length > 0 ? (
                      previewTracks.map((track, i) => (
                        <div key={track.id || i} className="flex items-center gap-3">
                          <img
                            src={track.images?.small || track.images?.medium || track.image || primaryCover}
                            alt={track.title}
                            crossOrigin="anonymous"
                            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover flex-shrink-0 bg-neutral-900"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-white font-semibold text-xs sm:text-sm truncate">
                              {track.title}
                            </p>
                            <p className="text-neutral-400 text-[11px] sm:text-xs truncate">
                              {track.artist}
                            </p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="py-6 text-center text-xs text-neutral-400">
                        Top trending tracks on HeadPhonix
                      </div>
                    )}
                  </div>

                  {/* Bottom Website Branding */}
                  <div className="flex justify-end pt-2 border-t border-white/5">
                    <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm text-white/90">
                      <div className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center">
                        <Headphones className="w-3 h-3 text-black stroke-[2.5]" />
                      </div>
                      <span>HeadPhonix</span>
                    </div>
                  </div>
                </div>
              )}

              {/* CARD DESIGN B: Playlist Cover Card */}
              {cardIndex === 1 && (
                <div
                  ref={cardRef}
                  className="w-full rounded-3xl p-5 sm:p-6 shadow-2xl overflow-hidden relative transition-all duration-300"
                  style={{
                    backgroundColor: '#BCCDD6',
                  }}
                >
                  <div className="w-full bg-[#202529] rounded-2xl p-4 sm:p-5 shadow-xl text-white">
                    <div className="w-full aspect-square rounded-xl overflow-hidden shadow-md bg-neutral-900 grid grid-cols-2 grid-rows-2">
                      {collageImages.length >= 4 ? (
                        collageImages.slice(0, 4).map((img, idx) => (
                          <img
                            key={idx}
                            src={img}
                            alt=""
                            crossOrigin="anonymous"
                            className="w-full h-full object-cover"
                          />
                        ))
                      ) : (
                        <img
                          src={primaryCover}
                          alt={data.title}
                          crossOrigin="anonymous"
                          className="w-full h-full object-cover col-span-2 row-span-2"
                        />
                      )}
                    </div>

                    <div className="mt-4 mb-4">
                      <h3 className="text-white font-extrabold text-xl leading-snug truncate">
                        {data.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 font-black text-sm text-white pt-1">
                      <div className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center">
                        <Headphones className="w-3 h-3 text-black stroke-[2.5]" />
                      </div>
                      <span>HeadPhonix</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Pagination Dots for Card A / Card B */}
              <div className="flex items-center justify-center gap-1.5 mt-3">
                <button
                  type="button"
                  onClick={() => setCardIndex(0)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    cardIndex === 0 ? 'w-4 bg-white' : 'w-1.5 bg-neutral-600 hover:bg-neutral-500'
                  }`}
                  title="Card A (Track Preview)"
                />
                <button
                  type="button"
                  onClick={() => setCardIndex(1)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    cardIndex === 1 ? 'w-4 bg-white' : 'w-1.5 bg-neutral-600 hover:bg-neutral-500'
                  }`}
                  title="Card B (Cover Card)"
                />
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 3. TRACK SHARING FALLBACK                                       */}
          {/* ============================================================== */}
          {!isPodcast && !isPlaylist && (
            <div
              ref={cardRef}
              className="w-full rounded-3xl p-5 shadow-2xl overflow-hidden relative"
              style={{
                background: 'linear-gradient(180deg, #2D3748 0%, #1A202C 100%)',
              }}
            >
              <div className="w-full aspect-square rounded-2xl overflow-hidden shadow-2xl mb-4 bg-black/40">
                <img
                  src={primaryCover}
                  alt={data.title}
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="mb-4">
                <h3 className="text-white font-black text-lg truncate">{data.title}</h3>
                <p className="text-neutral-400 text-sm font-medium truncate">{data.artist || 'HeadPhonix'}</p>
              </div>
              <div className="flex justify-end pt-1">
                <div className="flex items-center gap-1.5 font-black text-sm text-white">
                  <div className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center">
                    <Headphones className="w-3 h-3 text-black stroke-[2.5]" />
                  </div>
                  <span>HeadPhonix</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ============================================================== */}
        {/* PODCAST FORMAT SELECTOR (STRICTLY ONLY "Full episode")          */}
        {/* ============================================================== */}
        {isPodcast && (
          <div className="flex items-center justify-start py-2.5 overflow-x-hidden">
            <div className="px-5 py-2 rounded-full bg-white text-black text-xs sm:text-sm font-bold shadow-md cursor-default">
              Full episode
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* PLAYLIST COLLABORATOR TOGGLE                                    */}
        {/* ============================================================== */}
        {isPlaylist && (
          <div className="flex items-center justify-between py-3 my-1 border-t border-b border-white/10">
            <div className="min-w-0 pr-3">
              <h4 className="text-white font-bold text-sm sm:text-base leading-tight">
                Invite as collaborator
              </h4>
              <p className="text-neutral-400 text-xs">
                Collaborators will be able to add songs
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isCollaborative}
              onClick={() => setIsCollaborative(!isCollaborative)}
              className={`w-12 h-7 rounded-full transition-colors relative cursor-pointer flex-shrink-0 p-0.5 ${
                isCollaborative ? 'bg-gradient-to-r from-white to-neutral-300' : 'bg-neutral-700'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  isCollaborative ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* ACTION BUTTONS ROW (Copy Link, WhatsApp, Stories, SMS, More)    */}
        {/* ============================================================== */}
        <div className="grid grid-cols-5 gap-2 pt-3 pb-1 text-center">
          {/* 1. Copy Link */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#2A2A2A] hover:bg-[#383838] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shadow-md"
              title="Copy link"
            >
              {copied ? (
                <Check className="w-6 h-6 text-white animate-in zoom-in-75 duration-150" />
              ) : (
                <Link2 className="w-6 h-6" />
              )}
            </button>
            <span className="text-[11px] sm:text-xs text-neutral-300 font-medium truncate max-w-[64px]">
              {copied ? 'Copied!' : 'Copy link'}
            </span>
          </div>

          {/* 2. WhatsApp */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleWhatsApp}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#25D366] hover:brightness-105 active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shadow-md"
              title="Share on WhatsApp"
            >
              <svg className="w-6 h-6 fill-white" viewBox="0 0 24 24">
                <path d="M12.031 2c-5.502 0-9.981 4.478-9.981 9.979 0 1.76.46 3.479 1.334 5.002L2 22l5.163-1.353a9.923 9.923 0 0 0 4.868 1.258h.004c5.5 0 9.978-4.479 9.978-9.98 0-2.667-1.038-5.174-2.924-7.06A9.919 9.919 0 0 0 12.031 2zm0 18.238h-.003a8.238 8.238 0 0 1-4.2-1.155l-.301-.179-3.125.819.834-3.045-.196-.312a8.212 8.212 0 0 1-1.258-4.387c0-4.549 3.702-8.251 8.254-8.251 2.204 0 4.276.86 5.834 2.42 1.558 1.56 2.416 3.633 2.416 5.838 0 4.551-3.702 8.252-8.251 8.252zm4.524-6.175c-.248-.124-1.469-.724-1.698-.807-.228-.083-.395-.124-.562.124-.167.248-.646.807-.792.973-.146.166-.292.186-.54.062-.248-.124-1.047-.386-1.996-1.232-.738-.658-1.237-1.472-1.382-1.72-.146-.248-.016-.382.108-.505.111-.111.248-.29.373-.435.124-.145.166-.248.249-.414.083-.166.042-.311-.021-.435-.062-.124-.562-1.353-.77-1.854-.203-.488-.41-.422-.563-.43-.146-.008-.312-.01-.478-.01s-.436.062-.665.311c-.228.249-.873.853-.873 2.08s.894 2.411 1.018 2.577c.125.166 1.76 2.688 4.264 3.769.596.257 1.061.411 1.424.526.598.19 1.143.163 1.573.099.48-.072 1.469-.601 1.677-1.182.208-.581.208-1.079.146-1.182-.063-.104-.229-.166-.477-.29z" />
              </svg>
            </button>
            <span className="text-[11px] sm:text-xs text-neutral-300 font-medium truncate max-w-[64px]">
              WhatsApp
            </span>
          </div>

          {/* 3. Stories */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleStories}
              disabled={isExporting}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] hover:brightness-105 active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shadow-md disabled:opacity-50"
              title="Share to Stories"
            >
              {isExporting ? (
                <Loader2 className="w-6 h-6 animate-spin text-white" />
              ) : (
                <svg className="w-6 h-6 fill-white" viewBox="0 0 24 24">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                </svg>
              )}
            </button>
            <span className="text-[11px] sm:text-xs text-neutral-300 font-medium truncate max-w-[64px]">
              Stories
            </span>
          </div>

          {/* 4. Text Message */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleTextMessage}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#2A2A2A] hover:bg-[#383838] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shadow-md"
              title="Send Text message"
            >
              <MessageSquare className="w-6 h-6" />
            </button>
            <span className="text-[11px] sm:text-xs text-neutral-300 font-medium truncate max-w-[64px]">
              Text message
            </span>
          </div>

          {/* 5. More */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleMoreShare}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#2A2A2A] hover:bg-[#383838] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shadow-md"
              title="More options"
            >
              <Share2 className="w-6 h-6" />
            </button>
            <span className="text-[11px] sm:text-xs text-neutral-300 font-medium truncate max-w-[64px]">
              More
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
