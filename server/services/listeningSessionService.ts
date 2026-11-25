import type { Response } from 'express';

export interface SessionParticipant {
  id: string;
  name: string;
  joinedAt: number;
  isHost: boolean;
}

export interface SessionTrack {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  artworkUrl: string;
  duration: number;
  streamUrl?: string;
  images?: {
    small: string;
    medium: string;
    large: string;
  };
  addedBy?: string;
}

export interface SessionChatMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  timestamp: number;
  type: 'chat' | 'system';
}

export interface SessionReaction {
  id: string;
  userId: string;
  userName: string;
  emoji: string;
  timestamp: number;
}

export interface SessionPlaybackState {
  currentTrack: SessionTrack | null;
  queue: SessionTrack[];
  isPlaying: boolean;
  positionSec: number;
  updatedAt: number;
  updatedBy: string;
  guestControlsAllowed: boolean;
}

export interface ListeningRoom {
  code: string;
  hostId: string;
  createdAt: number;
  participants: Map<string, SessionParticipant>;
  playback: SessionPlaybackState;
  messages: SessionChatMessage[];
  clients: Set<Response>;
}

function normalizeSessionTrack(raw: any, addedBy?: string): SessionTrack | null {
  if (!raw || !raw.id || !raw.title) return null;
  const art =
    raw.artworkUrl ||
    raw.images?.large ||
    raw.images?.medium ||
    raw.images?.small ||
    raw.coverUrl ||
    raw.image ||
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&auto=format&fit=crop&q=80';
  return {
    id: String(raw.id),
    title: String(raw.title),
    artist: String(raw.artist || 'Unknown Artist'),
    artistId: raw.artistId ? String(raw.artistId) : undefined,
    album: raw.album ? String(raw.album) : '',
    albumId: raw.albumId ? String(raw.albumId) : undefined,
    artworkUrl: art,
    duration: Number(raw.duration) || 210,
    streamUrl: raw.streamUrl ? String(raw.streamUrl) : '',
    images: {
      small: raw.images?.small || art,
      medium: raw.images?.medium || art,
      large: raw.images?.large || art,
    },
    addedBy: addedBy || raw.addedBy || 'Host',
  };
}

class ListeningSessionService {
  private rooms: Map<string, ListeningRoom> = new Map();

  constructor() {
    // Clean up rooms older than 6 hours with no connected clients
    setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms.entries()) {
        if (room.clients.size === 0 && now - room.createdAt > 6 * 3600 * 1000) {
          this.rooms.delete(code);
        }
      }
    }, 10 * 60 * 1000);
  }

  private generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'HPX-';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return this.rooms.has(code) ? this.generateCode() : code;
  }

  public serializeRoom(room: ListeningRoom) {
    // Compute live position if currently playing
    let livePos = room.playback.positionSec || 0;
    if (room.playback.isPlaying && room.playback.updatedAt) {
      const elapsed = Math.max(0, (Date.now() - room.playback.updatedAt) / 1000);
      const maxDur = room.playback.currentTrack?.duration || 3600;
      livePos = Math.min(maxDur, livePos + elapsed);
    }
    return {
      code: room.code,
      hostId: room.hostId,
      participants: Array.from(room.participants.values()),
      playback: {
        ...room.playback,
        positionSec: livePos,
      },
      messages: room.messages.slice(-80),
    };
  }

  public createRoom(
    hostId: string,
    hostName: string,
    initialTrack?: any,
    initialQueue?: any[],
    initialIsPlaying?: boolean,
    initialPositionSec?: number
  ): ListeningRoom {
    const code = this.generateCode();
    const cleanHostName = (hostName || 'Host').trim() || 'Host';
    const hostParticipant: SessionParticipant = {
      id: hostId,
      name: cleanHostName,
      joinedAt: Date.now(),
      isHost: true,
    };

    const normInitial = normalizeSessionTrack(initialTrack, cleanHostName);
    const normQueue: SessionTrack[] = [];
    if (Array.isArray(initialQueue)) {
      for (const item of initialQueue.slice(0, 30)) {
        const t = normalizeSessionTrack(item, cleanHostName);
        if (t && (!normInitial || t.id !== normInitial.id)) {
          normQueue.push(t);
        }
      }
    }

    const systemMsg: SessionChatMessage = {
      id: `msg-${Date.now()}-init`,
      userId: 'system',
      userName: 'HeadPhonix Jam',
      text: `${cleanHostName} started the Jam session.`,
      timestamp: Date.now(),
      type: 'system',
    };

    const room: ListeningRoom = {
      code,
      hostId,
      createdAt: Date.now(),
      participants: new Map([[hostId, hostParticipant]]),
      playback: {
        currentTrack: normInitial,
        queue: normQueue,
        isPlaying:
          typeof initialIsPlaying === 'boolean'
            ? initialIsPlaying && Boolean(normInitial)
            : Boolean(normInitial),
        positionSec:
          typeof initialPositionSec === 'number' && initialPositionSec >= 0
            ? initialPositionSec
            : 0,
        updatedAt: Date.now(),
        updatedBy: cleanHostName,
        guestControlsAllowed: false,
      },
      messages: [systemMsg],
      clients: new Set(),
    };

    this.rooms.set(code, room);
    return room;
  }

  public getRoom(code: string): ListeningRoom | undefined {
    return this.rooms.get(String(code || '').toUpperCase().trim());
  }

  public joinRoom(code: string, userId: string, userName: string): ListeningRoom | null {
    const normalized = String(code || '').toUpperCase().trim();
    const room = this.rooms.get(normalized);
    if (!room) return null;

    const cleanName = (userName || 'Listener').trim() || 'Listener';
    const alreadyInRoom = room.participants.has(userId);

    if (!alreadyInRoom) {
      room.participants.set(userId, {
        id: userId,
        name: cleanName,
        joinedAt: Date.now(),
        isHost: room.hostId === userId,
      });
      this.appendSystemMessage(room, `${cleanName} joined the Jam.`);
    } else {
      const existing = room.participants.get(userId)!;
      existing.name = cleanName;
    }

    this.broadcast(room, 'room_update', this.serializeRoom(room));
    return room;
  }

  public leaveRoom(code: string, userId: string): boolean {
    const room = this.getRoom(code);
    if (!room) return false;
    const participant = room.participants.get(userId);
    if (participant) {
      room.participants.delete(userId);
      this.appendSystemMessage(room, `${participant.name} left the Jam.`);
      this.broadcast(room, 'room_update', this.serializeRoom(room));
    }
    return true;
  }

  private appendSystemMessage(room: ListeningRoom, text: string) {
    const msg: SessionChatMessage = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: 'system',
      userName: 'Jam',
      text,
      timestamp: Date.now(),
      type: 'system',
    };
    room.messages.push(msg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    this.broadcast(room, 'chat_message', msg);
  }

  public sendChatMessage(code: string, userId: string, userName: string, text: string): SessionChatMessage | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const trimmed = String(text || '').trim().slice(0, 400);
    if (!trimmed) return null;

    const participant = room.participants.get(userId);
    const senderName = participant?.name || userName || 'Listener';

    const msg: SessionChatMessage = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      userName: senderName,
      text: trimmed,
      timestamp: Date.now(),
      type: 'chat',
    };
    room.messages.push(msg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    this.broadcast(room, 'chat_message', msg);
    return msg;
  }

  public sendReaction(code: string, userId: string, userName: string, emoji: string): SessionReaction | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const participant = room.participants.get(userId);
    const senderName = participant?.name || userName || 'Listener';

    const reaction: SessionReaction = {
      id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      userName: senderName,
      emoji: String(emoji || '🔥').slice(0, 16),
      timestamp: Date.now(),
    };
    this.broadcast(room, 'reaction', reaction);
    return reaction;
  }

  public updatePlayback(
    code: string,
    userId: string,
    action:
      | 'play'
      | 'pause'
      | 'seek'
      | 'change_track'
      | 'add_to_queue'
      | 'remove_from_queue'
      | 'play_from_queue'
      | 'clear_queue'
      | 'toggle_guest_controls',
    payload: {
      track?: any;
      positionSec?: number;
      isPlaying?: boolean;
      index?: number;
      trackId?: string;
      guestControlsAllowed?: boolean;
      source?: string;
    }
  ): boolean {
    const room = this.getRoom(code);
    if (!room) return false;

    const participant = room.participants.get(userId);
    const actorName = participant?.name || 'Host';
    const isHost = room.hostId === userId;

    // Strictly enforce: ONLY the Host who created the Jam can change songs or control playback
    if (!isHost) {
      return false;
    }

    const now = Date.now();

    if (action === 'play') {
      room.playback.isPlaying = true;
      if (typeof payload.positionSec === 'number') {
        room.playback.positionSec = payload.positionSec;
      }
      if (payload.track) {
        const norm = normalizeSessionTrack(payload.track, actorName);
        if (norm) room.playback.currentTrack = norm;
      }
    } else if (action === 'pause') {
      if (typeof payload.positionSec === 'number') {
        room.playback.positionSec = payload.positionSec;
      } else if (room.playback.isPlaying && room.playback.updatedAt) {
        const elapsed = Math.max(0, (now - room.playback.updatedAt) / 1000);
        room.playback.positionSec = (room.playback.positionSec || 0) + elapsed;
      }
      room.playback.isPlaying = false;
    } else if (action === 'seek') {
      if (typeof payload.positionSec === 'number') {
        room.playback.positionSec = Math.max(0, payload.positionSec);
      }
    } else if (action === 'change_track') {
      const norm = normalizeSessionTrack(payload.track, actorName);
      if (norm) {
        const prevId = room.playback.currentTrack?.id;
        room.playback.currentTrack = norm;
        room.playback.positionSec = typeof payload.positionSec === 'number' ? payload.positionSec : 0;
        room.playback.isPlaying = payload.isPlaying ?? true;
        room.playback.queue = room.playback.queue.filter((t) => t.id !== norm.id);
        if (prevId !== norm.id) {
          this.appendSystemMessage(room, `${actorName} played "${norm.title}" by ${norm.artist}`);
        }
      }
    } else if (action === 'add_to_queue') {
      const norm = normalizeSessionTrack(payload.track, actorName);
      if (norm) {
        if (!room.playback.currentTrack) {
          room.playback.currentTrack = norm;
          room.playback.positionSec = 0;
          room.playback.isPlaying = true;
          this.appendSystemMessage(room, `${actorName} started playing "${norm.title}"`);
        } else if (!room.playback.queue.some((q) => q.id === norm.id)) {
          room.playback.queue.push(norm);
          this.appendSystemMessage(room, `${actorName} added "${norm.title}" to queue`);
        }
      }
    } else if (action === 'remove_from_queue') {
      if (typeof payload.index === 'number' && payload.index >= 0 && payload.index < room.playback.queue.length) {
        room.playback.queue.splice(payload.index, 1);
      } else if (payload.trackId) {
        room.playback.queue = room.playback.queue.filter((t) => t.id !== payload.trackId);
      }
    } else if (action === 'play_from_queue') {
      let targetTrack: SessionTrack | undefined;
      if (typeof payload.index === 'number' && room.playback.queue[payload.index]) {
        targetTrack = room.playback.queue[payload.index];
        room.playback.queue.splice(payload.index, 1);
      } else if (payload.trackId) {
        const idx = room.playback.queue.findIndex((t) => t.id === payload.trackId);
        if (idx !== -1) {
          targetTrack = room.playback.queue[idx];
          room.playback.queue.splice(idx, 1);
        }
      }
      if (targetTrack) {
        room.playback.currentTrack = targetTrack;
        room.playback.positionSec = 0;
        room.playback.isPlaying = true;
        this.appendSystemMessage(room, `${actorName} skipped to "${targetTrack.title}"`);
      }
    } else if (action === 'clear_queue') {
      room.playback.queue = [];
    }

    room.playback.updatedAt = now;
    room.playback.updatedBy = actorName;

    this.broadcast(room, 'playback_sync', {
      action,
      playback: room.playback,
      actorId: userId,
      actorName,
      source: payload.source || 'player',
    });

    return true;
  }

  public registerClient(code: string, res: Response): () => void {
    const room = this.getRoom(code);
    if (!room) return () => {};

    room.clients.add(res);
    return () => {
      room.clients.delete(res);
    };
  }

  private broadcast(room: ListeningRoom, event: string, data: any) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of room.clients) {
      try {
        client.write(payload);
      } catch {
        room.clients.delete(client);
      }
    }
  }
}

export const listeningSessionService = new ListeningSessionService();
