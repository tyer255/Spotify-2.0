import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MessageSquare } from 'lucide-react';
import {
  HeadPhonixJamModal,
  JamStudioEmblemSvg,
  JamRoomState,
  JamChatMessage,
  JamReaction,
} from './HeadPhonixJamModal';
import { PlaylistImporterModal } from './PlaylistImporterModal';
import { PhonixStudioSuite } from './PhonixStudioSuite';

export const HeadPhonixEnhancerSuite: React.FC = () => {
  const [jamOpen, setJamOpen] = useState(false);
  const [importerOpen, setImporterOpen] = useState(false);

  const [activeRoom, setActiveRoom] = useState<JamRoomState | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<JamReaction[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [userId] = useState(() => {
    const saved = localStorage.getItem('hpx_jam_uid');
    if (saved) return saved;
    const next = 'u_' + Math.random().toString(36).slice(2, 9);
    localStorage.setItem('hpx_jam_uid', next);
    return next;
  });

  const [userName, setUserName] = useState(() => {
    const saved = localStorage.getItem('hpx_jam_uname');
    if (saved) return saved;
    const guestName = localStorage.getItem('spotify_guest_name');
    if (guestName && guestName !== 'Guest User' && guestName !== 'Your Name') {
      return guestName;
    }
    return 'Listener ' + Math.floor(100 + Math.random() * 899);
  });

  const handleUserNameChange = useCallback((nextName: string) => {
    setUserName(nextName);
    try {
      localStorage.setItem('hpx_jam_uname', nextName);
    } catch {}
  }, []);

  const handleClearUnreadChat = useCallback(() => {
    setUnreadChatCount(0);
  }, []);

  const eventSourceRef = useRef<EventSource | null>(null);
  const activeRoomRef = useRef<JamRoomState | null>(null);
  const isApplyingRemoteSyncRef = useRef(false);
  const remoteSyncTimerRef = useRef<number | null>(null);
  const lastBroadcastedTrackIdRef = useRef<string | null>(null);
  const lastBroadcastedIsPlayingRef = useRef<boolean | null>(null);
  const lastTrackChangeTimestampRef = useRef<number>(0);
  const prewarmedTrackIdRef = useRef<string | null>(null);
  const recentLocalReactionsRef = useRef< { emoji: string; ts: number }[] >([]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  const formatTrackForLocalPlayer = useCallback((t: any, resumeTime?: number) => {
    if (!t) return t;
    const art =
      t.artworkUrl ||
      t.images?.large ||
      t.images?.medium ||
      t.images?.small ||
      '';
    const formatted: any = {
      ...t,
      artworkUrl: art,
      images: t.images || {
        small: art,
        medium: art,
        large: art,
      },
      playbackAvailability: true,
    };
    if (typeof resumeTime === 'number') {
      formatted._resumeTime = resumeTime;
    }
    return formatted;
  }, []);

  const spawnFloatingReaction = useCallback((reaction: JamReaction) => {
    const withOffset: JamReaction = {
      ...reaction,
      leftOffset: Math.floor(14 + Math.random() * 72),
      swayDir: Math.random() > 0.5 ? 1 : -1,
    };
    setFloatingReactions((prev) => [...prev.slice(-28), withOffset]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== withOffset.id));
    }, 2600);
  }, []);

  const markRemoteSyncGuard = useCallback((ms = 2200) => {
    isApplyingRemoteSyncRef.current = true;
    if (remoteSyncTimerRef.current) {
      window.clearTimeout(remoteSyncTimerRef.current);
    }
    remoteSyncTimerRef.current = window.setTimeout(() => {
      isApplyingRemoteSyncRef.current = false;
    }, ms);
  }, []);

  const applyRemotePlaybackToLocalPlayer = useCallback(
    (playback: JamRoomState['playback'], forceSeek = false) => {
      if (!playback) return;
      const pCtx = (window as any).__spotizPlayerContext;
      if (!pCtx) return;

      markRemoteSyncGuard(2500);

      const formattedQueue = Array.isArray(playback.queue)
        ? playback.queue.map((q) => formatTrackForLocalPlayer(q))
        : [];

      const remoteTrack = playback.currentTrack;
      if (remoteTrack) {
        const localTrackId = pCtx.track?.id;
        let targetPos = playback.positionSec || 0;
        if (playback.isPlaying && playback.updatedAt) {
          const elapsed = Math.max(0, (Date.now() - playback.updatedAt) / 1000);
          targetPos = Math.min(remoteTrack.duration || 3600, targetPos + elapsed);
        }

        const trackToPlay = formatTrackForLocalPlayer(remoteTrack, targetPos);

        if (localTrackId !== remoteTrack.id) {
          lastBroadcastedTrackIdRef.current = remoteTrack.id;
          lastBroadcastedIsPlayingRef.current = playback.isPlaying;
          lastTrackChangeTimestampRef.current = Date.now();
          pCtx.playTrack?.(trackToPlay, [trackToPlay, ...formattedQueue]);
          if (!playback.isPlaying) {
            setTimeout(() => {
              markRemoteSyncGuard(1000);
              pCtx.pause?.();
            }, 600);
          }
          return;
        }

        // Always keep the local player's internal queue synced with the Jam queue
        // even when the currently playing song hasn't changed!
        pCtx.syncQueue?.([pCtx.track || trackToPlay, ...formattedQueue], 0);

        // Same track: sync play/pause state without interrupting active playback
        lastBroadcastedTrackIdRef.current = remoteTrack.id;
        lastBroadcastedIsPlayingRef.current = playback.isPlaying;
        if (playback.isPlaying && !pCtx.isPlaying) {
          lastTrackChangeTimestampRef.current = Date.now();
          pCtx.resume?.();
        } else if (!playback.isPlaying && pCtx.isPlaying) {
          pCtx.pause?.();
        }

        // Sync seek position only if drifted by > 3.5s or explicitly forced
        const localPos = (window as any).__spotizTimeStore?.getState?.()?.position || 0;
        if (forceSeek || Math.abs(localPos - targetPos) > 3.5) {
          pCtx.seek?.(targetPos);
        }
      }
    },
    [formatTrackForLocalPlayer, markRemoteSyncGuard]
  );

  const connectSSE = useCallback(
    (code: string, isCreatorOnInit = false) => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
      const es = new EventSource(`/api/session/events?code=${encodeURIComponent(code)}`);
      eventSourceRef.current = es;

      es.addEventListener('connected', (e: MessageEvent) => {
        try {
          const data: JamRoomState = JSON.parse(e.data);
          setActiveRoom(data);
          // Do not overwrite the Host's own local player when the Host just created the room
          if (!isCreatorOnInit && data.playback?.currentTrack) {
            applyRemotePlaybackToLocalPlayer(data.playback, true);
          }
        } catch {}
      });

      es.addEventListener('room_update', (e: MessageEvent) => {
        try {
          const data: JamRoomState = JSON.parse(e.data);
          setActiveRoom(data);
        } catch {}
      });

      es.addEventListener('playback_sync', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          if (data?.playback) {
            setActiveRoom((prev) =>
              prev ? { ...prev, playback: data.playback } : prev
            );
            // If this event originated from the current user's automatic local player watcher
            // or auto-advance, do not echo-apply it back onto the local player
            if (
              data.actorId === userId &&
              (data.source === 'local_watcher' || data.source === 'jam_auto_advance')
            ) {
              const pCtx = (window as any).__spotizPlayerContext;
              const formattedQueue = Array.isArray(data.playback.queue)
                ? data.playback.queue.map((q: any) => formatTrackForLocalPlayer(q))
                : [];
              if (pCtx?.track) {
                pCtx.syncQueue?.([pCtx.track, ...formattedQueue], 0);
              }
              return;
            }
            applyRemotePlaybackToLocalPlayer(
              data.playback,
              data.action === 'seek'
            );
          }
        } catch {}
      });

      es.addEventListener('chat_message', (e: MessageEvent) => {
        try {
          const msg: JamChatMessage = JSON.parse(e.data);
          setActiveRoom((prev) => {
            if (!prev) return prev;
            if (prev.messages.some((m) => m.id === msg.id)) return prev;
            return {
              ...prev,
              messages: [...prev.messages, msg].slice(-100),
            };
          });
          if (msg.type === 'chat' && msg.userId !== userId) {
            setUnreadChatCount((c) => c + 1);
          }
        } catch {}
      });

      es.addEventListener('reaction', (e: MessageEvent) => {
        try {
          const reaction: JamReaction = JSON.parse(e.data);
          if (reaction.userId === userId) {
            const now = Date.now();
            recentLocalReactionsRef.current = recentLocalReactionsRef.current.filter(
              (item) => now - item.ts < 2500
            );
            const matchIdx = recentLocalReactionsRef.current.findIndex(
              (item) => item.emoji === reaction.emoji
            );
            if (matchIdx !== -1) {
              recentLocalReactionsRef.current.splice(matchIdx, 1);
              return;
            }
          }
          spawnFloatingReaction(reaction);
        } catch {}
      });
    },
    [applyRemotePlaybackToLocalPlayer, formatTrackForLocalPlayer, spawnFloatingReaction, userId]
  );

  const handleSyncAction = useCallback(
    async (action: string, payload?: any) => {
      const room = activeRoomRef.current || activeRoom;
      if (!room) return;
      // Strictly enforce on client as well: only Host can control songs/playback
      if (room.hostId !== userId) return;

      // Optimistic instant local execution when Host plays a song from the Jam Queue
      if (action === 'play_from_queue') {
        const idx = typeof payload?.index === 'number' ? payload.index : 0;
        const queue = Array.isArray(room.playback?.queue) ? [...room.playback.queue] : [];
        if (idx >= 0 && idx < queue.length) {
          const [nextTrack] = queue.splice(idx, 1);
          if (nextTrack) {
            const pCtx = (window as any).__spotizPlayerContext;
            const formattedNext = formatTrackForLocalPlayer(nextTrack, 0);
            const formattedRemaining = queue.map((q) => formatTrackForLocalPlayer(q));
            lastBroadcastedTrackIdRef.current = nextTrack.id;
            lastBroadcastedIsPlayingRef.current = true;
            lastTrackChangeTimestampRef.current = Date.now();
            markRemoteSyncGuard(2800);
            setActiveRoom((prev) =>
              prev
                ? {
                    ...prev,
                    playback: {
                      ...prev.playback,
                      currentTrack: nextTrack,
                      queue,
                      positionSec: 0,
                      isPlaying: true,
                      updatedAt: Date.now(),
                    },
                  }
                : prev
            );
            pCtx?.playTrack?.(formattedNext, [formattedNext, ...formattedRemaining]);
          }
        }
      }

      try {
        await fetch('/api/session/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: room.code,
            userId,
            action,
            payload: payload || {},
          }),
        });
      } catch {}
    },
    [activeRoom, formatTrackForLocalPlayer, markRemoteSyncGuard, userId]
  );

  // Prewarm the first song in the Jam queue so when the current song ends, it plays at maximum speed
  useEffect(() => {
    const firstQueued = activeRoom?.playback?.queue?.[0];
    if (!firstQueued?.id || prewarmedTrackIdRef.current === firstQueued.id) return;
    prewarmedTrackIdRef.current = firstQueued.id;

    const formatted = formatTrackForLocalPlayer(firstQueued);
    try {
      (window as any).__playlistCrossfader?.prewarmNextTrack?.(formatted);
    } catch {}

    const params = new URLSearchParams({
      id: String(firstQueued.id || ''),
      title: String(firstQueued.title || ''),
      artist: String(firstQueued.artist || ''),
      duration: String(firstQueued.duration || 0),
    });
    fetch(`/api/playback/resolve?${params.toString()}`).catch(() => {});
  }, [activeRoom?.playback?.queue, formatTrackForLocalPlayer]);

  // Intercept player onEnded / nextTrack during an active Jam session so queued Jam songs ALWAYS play next
  useEffect(() => {
    if (!activeRoom) {
      delete (window as any).__spotizJamHandleNextTrack;
      return;
    }

    (window as any).__spotizJamHandleNextTrack = () => {
      const room = activeRoomRef.current;
      if (!room) return false;

      // Guests must never auto-advance to a random local song; they wait for Host's sync
      if (room.hostId !== userId) {
        return true;
      }

      const queue = Array.isArray(room.playback?.queue) ? [...room.playback.queue] : [];
      if (queue.length > 0) {
        const [nextTrack, ...remainingQueue] = queue;
        const pCtx = (window as any).__spotizPlayerContext;
        const formattedNext = formatTrackForLocalPlayer(nextTrack, 0);
        const formattedRemaining = remainingQueue.map((q) => formatTrackForLocalPlayer(q));

        lastBroadcastedTrackIdRef.current = nextTrack.id;
        lastBroadcastedIsPlayingRef.current = true;
        lastTrackChangeTimestampRef.current = Date.now();
        markRemoteSyncGuard(3000);

        setActiveRoom((prev) =>
          prev
            ? {
                ...prev,
                playback: {
                  ...prev.playback,
                  currentTrack: nextTrack,
                  queue: remainingQueue,
                  positionSec: 0,
                  isPlaying: true,
                  updatedAt: Date.now(),
                },
              }
            : prev
        );

        pCtx?.playTrack?.(formattedNext, [formattedNext, ...formattedRemaining]);

        fetch('/api/session/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: room.code,
            userId,
            action: 'play_from_queue',
            payload: { index: 0, source: 'jam_auto_advance' },
          }),
        }).catch(() => {});

        return true;
      }

      return false;
    };

    return () => {
      delete (window as any).__spotizJamHandleNextTrack;
    };
  }, [activeRoom, formatTrackForLocalPlayer, markRemoteSyncGuard, userId]);

  const handleCreateRoom = useCallback(
    async (seedTrack?: any) => {
      setLoading(true);
      setError(null);
      try {
        const pCtx = (window as any).__spotizPlayerContext;
        const trackToUse = seedTrack || pCtx?.track || null;
        const localIsPlaying = Boolean(pCtx?.isPlaying);
        const localPos = (window as any).__spotizTimeStore?.getState?.()?.position || 0;

        const profileName = (window as any).__spotizUserContext?.profile?.name;
        const effectiveName =
          userName.trim() ||
          (profileName && profileName !== 'Guest User' ? profileName : 'Host');

        const res = await fetch('/api/session/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hostId: userId,
            hostName: effectiveName,
            initialTrack: trackToUse,
            initialQueue: [],
            initialIsPlaying: localIsPlaying,
            initialPositionSec: localPos,
          }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Failed to create Jam room');

        if (trackToUse) {
          pCtx?.syncQueue?.([formatTrackForLocalPlayer(trackToUse)], 0);
        }

        setActiveRoom(json.data);
        lastBroadcastedTrackIdRef.current = json.data?.playback?.currentTrack?.id || null;
        lastBroadcastedIsPlayingRef.current = localIsPlaying;
        lastTrackChangeTimestampRef.current = Date.now();
        connectSSE(json.data.code, true);
        (window as any).__spotizUserContext?.showToast?.(
          `Jam Room ${json.data.code} started!`
        );
      } catch (err: any) {
        setError(err.message || 'Could not create Jam session');
      } finally {
        setLoading(false);
      }
    },
    [connectSSE, formatTrackForLocalPlayer, userId, userName]
  );

  const handleJoinRoom = useCallback(
    async (code: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/session/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            userId,
            userName: userName.trim() || 'Listener',
          }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Failed to join Jam room');

        setActiveRoom(json.data);
        connectSSE(json.data.code, false);
        if (json.data?.playback?.currentTrack) {
          applyRemotePlaybackToLocalPlayer(json.data.playback, true);
        }
        (window as any).__spotizUserContext?.showToast?.(
          `Joined Jam Room ${json.data.code}`
        );
      } catch (err: any) {
        setError(err.message || 'Could not join Jam room');
      } finally {
        setLoading(false);
      }
    },
    [applyRemotePlaybackToLocalPlayer, connectSSE, userId, userName]
  );

  const handleLeaveRoom = useCallback(() => {
    if (activeRoom) {
      fetch('/api/session/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: activeRoom.code, userId }),
      }).catch(() => {});
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setActiveRoom(null);
    setUnreadChatCount(0);
    (window as any).__spotizUserContext?.showToast?.('Left Jam session');
  }, [activeRoom, userId]);

  const handleSendChat = useCallback(
    async (text: string) => {
      if (!activeRoom) return;
      try {
        await fetch('/api/session/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: activeRoom.code,
            userId,
            userName: userName.trim() || 'Listener',
            text,
          }),
        });
      } catch {}
    },
    [activeRoom, userId, userName]
  );

  const handleSendReaction = useCallback(
    async (emoji: string) => {
      if (!activeRoom) return;
      const effectiveUserName = userName.trim() || 'Listener';
      // 0ms optimistic reaction burst for instant YouTube Live Stream tactile feel
      recentLocalReactionsRef.current.push({ emoji, ts: Date.now() });
      spawnFloatingReaction({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId,
        userName: effectiveUserName,
        emoji,
        timestamp: Date.now(),
      });

      try {
        await fetch('/api/session/react', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: activeRoom.code,
            userId,
            userName: effectiveUserName,
            emoji,
          }),
        });
      } catch {}
    },
    [activeRoom, spawnFloatingReaction, userId, userName]
  );

  // Watch Host's local player changes and broadcast to active Jam room
  useEffect(() => {
    if (!activeRoom) return;
    const isHost = activeRoom.hostId === userId;
    if (!isHost) return;

    const interval = setInterval(() => {
      if (isApplyingRemoteSyncRef.current) return;
      // Avoid false play/pause broadcasts while a track stream is still loading
      if (Date.now() - lastTrackChangeTimestampRef.current < 3500) return;

      const pCtx = (window as any).__spotizPlayerContext;
      if (!pCtx || !pCtx.track) return;

      const localTrack = pCtx.track;
      const localIsPlaying = Boolean(pCtx.isPlaying);
      const localPos = (window as any).__spotizTimeStore?.getState?.()?.position || 0;

      // 1. Track changed locally by Host
      if (
        localTrack.id &&
        localTrack.id !== lastBroadcastedTrackIdRef.current &&
        localTrack.id !== activeRoom.playback.currentTrack?.id
      ) {
        // If there is a track in the Jam queue that hasn't been advanced yet and the player somehow jumped
        // to an unrelated random recommendation, force the Jam queue's first track instead!
        const jamQueue = activeRoom.playback?.queue || [];
        if (jamQueue.length > 0 && jamQueue[0].id !== localTrack.id) {
          const [nextTrack, ...remainingQueue] = jamQueue;
          const formattedNext = formatTrackForLocalPlayer(nextTrack, 0);
          const formattedRemaining = remainingQueue.map((q) => formatTrackForLocalPlayer(q));
          lastBroadcastedTrackIdRef.current = nextTrack.id;
          lastBroadcastedIsPlayingRef.current = true;
          lastTrackChangeTimestampRef.current = Date.now();
          markRemoteSyncGuard(3000);
          pCtx.playTrack?.(formattedNext, [formattedNext, ...formattedRemaining]);
          handleSyncAction('play_from_queue', { index: 0, source: 'jam_auto_advance' });
          return;
        }

        lastBroadcastedTrackIdRef.current = localTrack.id;
        lastBroadcastedIsPlayingRef.current = localIsPlaying;
        lastTrackChangeTimestampRef.current = Date.now();
        handleSyncAction('change_track', {
          track: localTrack,
          positionSec: localPos,
          isPlaying: localIsPlaying,
          source: 'local_watcher',
        });
        return;
      }

      // 2. Play/Pause explicitly toggled by Host on the synced track
      if (
        localTrack.id === activeRoom.playback.currentTrack?.id &&
        lastBroadcastedIsPlayingRef.current !== null &&
        localIsPlaying !== lastBroadcastedIsPlayingRef.current &&
        localIsPlaying !== activeRoom.playback.isPlaying
      ) {
        // Only broadcast a pause if the user explicitly paused the player
        if (!localIsPlaying && !(window as any).__spotizUserPaused) {
          return;
        }
        lastBroadcastedIsPlayingRef.current = localIsPlaying;
        handleSyncAction(localIsPlaying ? 'play' : 'pause', {
          positionSec: localPos,
          source: 'local_watcher',
        });
      }
    }, 800);

    return () => clearInterval(interval);
  }, [activeRoom, formatTrackForLocalPlayer, handleSyncAction, markRemoteSyncGuard, userId]);

  // Global custom events & URL ?jam=CODE auto-join
  useEffect(() => {
    const onOpenJam = (e: Event) => {
      const customEv = e as CustomEvent;
      const seedTrack = customEv?.detail?.track;
      setJamOpen(true);
      if (seedTrack && activeRoom && activeRoom.hostId === userId) {
        handleSyncAction('add_to_queue', { track: seedTrack, source: 'jam_ui' });
      }
    };

    const onOpenImporter = () => {
      setImporterOpen(true);
    };

    window.addEventListener('headphonix:open_jam', onOpenJam);
    window.addEventListener('headphonix:open_importer', onOpenImporter);

    try {
      const params = new URLSearchParams(window.location.search);
      const jamCode = params.get('jam');
      if (jamCode && jamCode.trim()) {
        setJamOpen(true);
        handleJoinRoom(jamCode.trim().toUpperCase());
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {}

    return () => {
      window.removeEventListener('headphonix:open_jam', onOpenJam);
      window.removeEventListener('headphonix:open_importer', onOpenImporter);
    };
  }, [activeRoom, handleJoinRoom, handleSyncAction, userId]);

  const currentTrackFromPlayer =
    typeof window !== 'undefined'
      ? (window as any).__spotizPlayerContext?.track
      : null;

  return (
    <>
      {/* Sleek Liquid-Glass Live Jam Capsule when actively connected to a room and modal is minimized */}
      {activeRoom && !jamOpen && (
        <div className="fixed bottom-[136px] md:bottom-[104px] left-3 sm:left-4 md:left-[284px] z-[85] flex items-center">
          <button
            type="button"
            onClick={() => setJamOpen(true)}
            className="flex items-center gap-2.5 py-1.5 pl-1.5 pr-3.5 rounded-full bg-[#10131c]/95 backdrop-blur-2xl border border-white/20 text-white shadow-[0_14px_40px_rgba(0,0,0,0.85)] hover:scale-105 active:scale-95 transition-all cursor-pointer"
            title="Open active HeadPhonix Jam"
          >
            {activeRoom.playback?.currentTrack?.artworkUrl ? (
              <div className="relative w-8 h-8 rounded-full overflow-hidden shrink-0 ring-2 ring-white/80">
                <img
                  src={activeRoom.playback.currentTrack.artworkUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-white shrink-0">
                <JamStudioEmblemSvg className="w-4 h-4" />
              </div>
            )}
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span className="text-xs font-extrabold tracking-tight text-white">
                  Jam · {activeRoom.code}
                </span>
              </div>
              <p className="text-[10px] text-neutral-300 leading-none mt-0.5">
                {activeRoom.participants.length} listening live
              </p>
            </div>
            {unreadChatCount > 0 && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-black text-[10px] font-black tabular-nums ml-1">
                <MessageSquare className="w-2.5 h-2.5 fill-black" />
                {unreadChatCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* HeadPhonix Jam Studio */}
      <HeadPhonixJamModal
        isOpen={jamOpen}
        onClose={() => setJamOpen(false)}
        userId={userId}
        userName={userName}
        onChangeUserName={handleUserNameChange}
        currentTrack={currentTrackFromPlayer}
        activeRoom={activeRoom}
        floatingReactions={floatingReactions}
        unreadChatCount={unreadChatCount}
        onClearUnreadChat={handleClearUnreadChat}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onSyncAction={handleSyncAction}
        onSendChat={handleSendChat}
        onSendReaction={handleSendReaction}
        onForceResyncLocalPlayer={() => {
          if (activeRoom?.playback) {
            applyRemotePlaybackToLocalPlayer(activeRoom.playback, true);
            (window as any).__spotizUserContext?.showToast?.('Synced with Jam room');
          }
        }}
        error={error}
        loading={loading}
      />

      {/* External Playlist Importer Modal (Spotify & YouTube) */}
      <PlaylistImporterModal
        isOpen={importerOpen}
        onClose={() => setImporterOpen(false)}
      />

      {/* Phonix Studio: 10-Band DSP Equalizer, Music DNA, Music Flow & Listening Stats */}
      <PhonixStudioSuite />
    </>
  );
};
