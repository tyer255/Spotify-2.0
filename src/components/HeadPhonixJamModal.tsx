import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  Copy,
  Check,
  LogOut,
  X,
  Play,
  Pause,
  SkipForward,
  Search,
  Plus,
  Trash2,
  Send,
  Share2,
  Shield,
  Music,
  Loader2,
  RefreshCw,
  Crown,
} from 'lucide-react';

export interface JamParticipant {
  id: string;
  name: string;
  joinedAt: number;
  isHost: boolean;
}

export interface JamTrack {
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

export interface JamChatMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  timestamp: number;
  type: 'chat' | 'system';
}

export interface JamReaction {
  id: string;
  userId: string;
  userName: string;
  emoji: string;
  timestamp: number;
  leftOffset?: number;
  swayDir?: number;
}

export interface JamRoomState {
  code: string;
  hostId: string;
  participants: JamParticipant[];
  playback: {
    currentTrack: JamTrack | null;
    queue: JamTrack[];
    isPlaying: boolean;
    positionSec: number;
    updatedAt: number;
    updatedBy: string;
    guestControlsAllowed: boolean;
  };
  messages: JamChatMessage[];
}

interface HeadPhonixJamModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  onChangeUserName: (name: string) => void;
  currentTrack?: any;
  activeRoom: JamRoomState | null;
  floatingReactions: JamReaction[];
  unreadChatCount: number;
  onClearUnreadChat: () => void;
  onCreateRoom: (seedTrack?: any) => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  onLeaveRoom: () => void;
  onSyncAction: (action: string, payload?: any) => Promise<void>;
  onSendChat: (text: string) => Promise<void>;
  onSendReaction: (emoji: string) => Promise<void>;
  onForceResyncLocalPlayer: () => void;
  error: string | null;
  loading: boolean;
}

function formatSec(sec: number): string {
  if (!sec || isNaN(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Custom Multi-Layered Jam Studio Emblem SVG (White/Silver Professional Vector)
 */
export const JamStudioEmblemSvg: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    className={className}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="hpxJamGrad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#A1A1AA" />
      </linearGradient>
    </defs>
    <path
      d="M6.5 9.5C3.5 13.2 3.5 18.8 6.5 22.5M25.5 9.5C28.5 13.2 28.5 18.8 25.5 22.5"
      stroke="rgba(255,255,255,0.4)"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M9.8 12.2C8 14.4 8 17.6 9.8 19.8M22.2 12.2C24 14.4 24 17.6 22.2 19.8"
      stroke="rgba(255,255,255,0.75)"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <circle cx="16" cy="16" r="4.2" fill="url(#hpxJamGrad)" />
    <circle cx="16" cy="16" r="1.6" fill="#090B10" />
  </svg>
);

/**
 * Studio-Crafted Multi-Layered 3D Vector Emojis (Apple / Google Noto Color Emoji Grade)
 */
export const REACTION_ITEMS = [
  { id: 'heart', label: 'Love' },
  { id: 'fire', label: 'Fire' },
  { id: 'party', label: 'Party' },
  { id: 'bolt', label: 'Obsessed' },
  { id: 'wave', label: 'Starstruck' },
  { id: ' hundred', label: '100' },
  { id: 'crown', label: 'Crown' },
  { id: 'star', label: 'Hype' },
].map((item) => ({ ...item, id: item.id.trim() }));

export const JamReactionSvg: React.FC<{
  type: string;
  className?: string;
}> = ({ type, className = 'w-6 h-6' }) => {
  switch (type) {
    case 'heart':
    case '❤️':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="ytHeartBody" cx="34%" cy="24%" r="72%">
              <stop offset="0%" stopColor="#FF758F" />
              <stop offset="32%" stopColor="#FF1E56" />
              <stop offset="76%" stopColor="#C90035" />
              <stop offset="100%" stopColor="#800020" />
            </radialGradient>
            <radialGradient id="ytHeartLobeR" cx="68%" cy="26%" r="48%">
              <stop offset="0%" stopColor="#FF5C7C" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#FF1E56" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ytHeartRim" x1="32" y1="8" x2="32" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="40%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#590016" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <path
            d="M32 56.6C31.1 56.6 7 41.2 7 22.8C7 13.4 14.3 6.5 22.8 6.5C27.5 6.5 30.6 9.1 32 11.8C33.4 9.1 36.5 6.5 41.2 6.5C49.7 6.5 57 13.4 57 22.8C57 41.2 32.9 56.6 32 56.6Z"
            fill="url(#ytHeartBody)"
          />
          <path
            d="M32 56.6C31.1 56.6 7 41.2 7 22.8C7 13.4 14.3 6.5 22.8 6.5C27.5 6.5 30.6 9.1 32 11.8C33.4 9.1 36.5 6.5 41.2 6.5C49.7 6.5 57 13.4 57 22.8C57 41.2 32.9 56.6 32 56.6Z"
            fill="url(#ytHeartLobeR)"
          />
          <path
            d="M32 55.8C31.1 55.8 7.8 40.7 7.8 22.8C7.8 13.9 14.7 7.3 22.8 7.3C27.2 7.3 30.2 9.8 32 12.6C33.8 9.8 36.8 7.3 41.2 7.3C49.3 7.3 56.2 13.9 56.2 22.8C56.2 40.7 32.9 55.8 32 55.8Z"
            stroke="url(#ytHeartRim)"
            strokeWidth="1.5"
          />
          <ellipse
            cx="19.5"
            cy="17.2"
            rx="6.2"
            ry="3.1"
            transform="rotate(-34 19.5 17.2)"
            fill="#FFFFFF"
            fillOpacity="0.62"
          />
          <ellipse
            cx="42.5"
            cy="15.5"
            rx="3.6"
            ry="1.8"
            transform="rotate(-20 42.5 15.5)"
            fill="#FFFFFF"
            fillOpacity="0.38"
          />
        </svg>
      );

    case 'fire':
    case '🔥':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="ytFireOuter" x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF9E00" />
              <stop offset="38%" stopColor="#FF5400" />
              <stop offset="78%" stopColor="#E01E00" />
              <stop offset="100%" stopColor="#9B0000" />
            </linearGradient>
            <linearGradient id="ytFireMid" x1="32" y1="15" x2="32" y2="59" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE14D" />
              <stop offset="52%" stopColor="#FF9100" />
              <stop offset="100%" stopColor="#FF3D00" />
            </linearGradient>
            <linearGradient id="ytFireCore" x1="32" y1="31" x2="32" y2="59" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#FFF394" />
              <stop offset="100%" stopColor="#FFB703" />
            </linearGradient>
          </defs>
          <path
            d="M35.4 4.5C35.4 4.5 52.5 15.8 52.5 35.2C52.5 49.4 42.9 59.5 32.1 59.5C20.2 59.5 11.5 49.6 11.5 36.6C11.5 26.8 16.9 18.4 21.8 14.4C21.8 14.4 20.1 22.2 25.1 24.4C22.4 15.8 28.4 7.8 35.4 4.5Z"
            fill="url(#ytFireOuter)"
          />
          <path
            d="M33.8 16.8C33.8 16.8 45.6 25.4 45.6 38.6C45.6 49.4 39.2 57.8 32 57.8C24.4 57.8 18.4 50.2 18.4 40.4C18.4 33.4 22.4 27.6 25.5 25.2C25.5 25.2 24.8 30.2 28.4 31.4C27.2 25.4 30.2 19.8 33.8 16.8Z"
            fill="url(#ytFireMid)"
          />
          <path
            d="M32.2 32.5C32.2 32.5 39.4 38.2 39.4 46.4C39.4 52.8 35.9 57.5 32 57.5C28.1 57.5 24.6 52.8 24.6 46.4C24.6 40.6 28.5 36.2 32.2 32.5Z"
            fill="url(#ytFireCore)"
          />
          <circle cx="44.5" cy="13.5" r="2.2" fill="#FF9E00" />
          <circle cx="17.5" cy="11.5" r="1.5" fill="#FFB703" />
        </svg>
      );

    case 'party':
    case 'headphones':
    case '🎉':
    case '🎧':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="ytConeGrad" x1="10" y1="30" x2="38" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="50%" stopColor="#F59F00" />
              <stop offset="100%" stopColor="#C96E00" />
            </linearGradient>
            <linearGradient id="ytConeStripe" x1="12" y1="28" x2="36" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF6B6B" />
              <stop offset="100%" stopColor="#C92A2A" />
            </linearGradient>
          </defs>
          {/* Cone Body */}
          <path
            d="M9.5 54.5L22.5 21.5L42.5 41.5L9.5 54.5Z"
            fill="url(#ytConeGrad)"
          />
          {/* Cone Stripes */}
          <path
            d="M14.2 42.6L28.8 36.8L33.2 41.2L11.8 49.6L14.2 42.6Z"
            fill="url(#ytConeStripe)"
          />
          <path
            d="M18.6 31.4L24.5 29.1L27.5 32.1L16.5 36.6L18.6 31.4Z"
            fill="url(#ytConeStripe)"
          />
          {/* Cone Opening */}
          <ellipse
            cx="32.5"
            cy="31.5"
            rx="5.2"
            ry="14.2"
            transform="rotate(-45 32.5 31.5)"
            fill="#5C3C00"
            stroke="#FFD43B"
            strokeWidth="2"
          />
          {/* Confetti Ribbons */}
          <path
            d="M35 25C40 18 47 16 54 19"
            stroke="#FF3366"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            d="M29 20C31 12 37 7 44 7"
            stroke="#22B8CF"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            d="M40 31C47 29 53 31 57 37"
            stroke="#94D82D"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <circle cx="51" cy="11" r="3" fill="#FCC419" />
          <circle cx="23" cy="11" r="2.6" fill="#FF6B6B" />
          <circle cx="55" cy="27" r="2.8" fill="#CC5DE8" />
          <rect x="42" y="18" width="5" height="5" rx="1.2" transform="rotate(25 42 18)" fill="#339AF0" />
        </svg>
      );

    case 'bolt':
    case 'heart_eyes':
    case '😍':
    case '⚡':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="ytFaceGold" cx="36%" cy="28%" r="68%">
              <stop offset="0%" stopColor="#FFF3B0" />
              <stop offset="42%" stopColor="#FFD100" />
              <stop offset="82%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </radialGradient>
            <linearGradient id="ytEyeHeart" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF5C8A" />
              <stop offset="55%" stopColor="#FF0A54" />
              <stop offset="100%" stopColor="#A40033" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="26" fill="url(#ytFaceGold)" />
          <circle cx="16.5" cy="36.5" r="5.5" fill="#FF4D6D" fillOpacity="0.32" />
          <circle cx="47.5" cy="36.5" r="5.5" fill="#FF4D6D" fillOpacity="0.32" />
          {/* Left Heart Eye */}
          <path
            d="M21.5 31.2C21.5 31.2 10.5 25.4 11.4 18.2C12 14.3 15.6 12.2 18.8 13.4C20.5 14 21.5 15.5 21.9 16.8C22.7 15.6 24.1 14.4 25.9 14.2C29.3 13.8 32.1 16.7 31.4 20.6C30.2 27.6 21.5 31.2 21.5 31.2Z"
            fill="url(#ytEyeHeart)"
          />
          {/* Right Heart Eye */}
          <path
            d="M42.5 31.2C42.5 31.2 33.8 27.6 32.6 20.6C31.9 16.7 34.7 13.8 38.1 14.2C39.9 14.4 41.3 15.6 42.1 16.8C42.5 15.5 43.5 14 45.2 13.4C48.4 12.2 52 14.3 52.6 18.2C53.5 25.4 42.5 31.2 42.5 31.2Z"
            fill="url(#ytEyeHeart)"
          />
          {/* Smile */}
          <path
            d="M19.5 39.5C20.5 47.2 25.6 51.5 32 51.5C38.4 51.5 43.5 47.2 44.5 39.5H19.5Z"
            fill="#6B1D00"
          />
          <path
            d="M24.2 47.5C26.4 49.9 29.1 51.2 32 51.2C34.9 51.2 37.6 49.9 39.8 47.5C37.8 45.3 35.1 44.2 32 44.2C28.9 44.2 26.2 45.3 24.2 47.5Z"
            fill="#FF4D6D"
          />
        </svg>
      );

    case 'wave':
    case '🤩':
    case '🎵':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="ytStarFace" cx="36%" cy="28%" r="68%">
              <stop offset="0%" stopColor="#FFF3B0" />
              <stop offset="42%" stopColor="#FFD100" />
              <stop offset="82%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </radialGradient>
            <linearGradient id="ytStarEye" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="35%" stopColor="#FFE066" />
              <stop offset="100%" stopColor="#F08C00" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="26" fill="url(#ytStarFace)" />
          {/* Left Star Eye */}
          <path
            d="M21 10.5L23.9 17.2L31.1 17.9L25.6 22.7L27.2 29.8L21 26.1L14.8 29.8L16.4 22.7L10.9 17.9L18.1 17.2L21 10.5Z"
            fill="url(#ytStarEye)"
            stroke="#B45309"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Right Star Eye */}
          <path
            d="M43 10.5L45.9 17.2L53.1 17.9L47.6 22.7L49.2 29.8L43 26.1L36.8 29.8L38.4 22.7L32.9 17.9L40.1 17.2L43 10.5Z"
            fill="url(#ytStarEye)"
            stroke="#B45309"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Big Grin */}
          <path
            d="M17.5 37.5C18.5 47.2 24.4 52.5 32 52.5C39.6 52.5 45.5 47.2 46.5 37.5H17.5Z"
            fill="#6B1D00"
          />
          <path d="M19.2 37.5H44.8V41.5H19.2V37.5Z" fill="#FFFFFF" />
          <path
            d="M23.5 48.2C25.8 50.8 28.7 52.2 32 52.2C35.3 52.2 38.2 50.8 40.5 48.2C38.4 45.6 35.4 44.4 32 44.4C28.6 44.4 25.6 45.6 23.5 48.2Z"
            fill="#FF4D6D"
          />
        </svg>
      );

    case 'star':
    case '🙌':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="ytHandLeft" x1="10" y1="18" x2="28" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="55%" stopColor="#F59F00" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="ytHandRight" x1="54" y1="18" x2="36" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="55%" stopColor="#F59F00" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>
          {/* Celebration Rays */}
          <path d="M32 6V13" stroke="#FFD43B" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M19 9L22.5 15" stroke="#FF922B" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M45 9L41.5 15" stroke="#FF922B" strokeWidth="3.5" strokeLinecap="round" />
          {/* Left Raised Hand */}
          <path
            d="M11 35C11 26 15.5 20 21 20C24.5 20 27.5 23.5 28.5 29L29.5 36.5L32 32.5C33.2 30.8 35.4 31.2 35.6 33.2C35.8 36 33.5 41.5 30 46.5L27.5 54H14.5L13 45.5C11.6 42.5 11 39 11 35Z"
            fill="url(#ytHandLeft)"
            stroke="#92400E"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Right Raised Hand */}
          <path
            d="M53 35C53 26 48.5 20 43 20C39.5 20 36.5 23.5 35.5 29L34.5 36.5L32 32.5C30.8 30.8 28.6 31.2 28.4 33.2C28.2 36 30.5 41.5 34 46.5L36.5 54H49.5L51 45.5C52.4 42.5 53 39 53 35Z"
            fill="url(#ytHandRight)"
            stroke="#92400E"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'crown':
    case '👑':
    case '🕺':
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="ytCrownGold" x1="8" y1="14" x2="56" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF3BF" />
              <stop offset="38%" stopColor="#FCC419" />
              <stop offset="78%" stopColor="#E67700" />
              <stop offset="100%" stopColor="#9C4221" />
            </linearGradient>
          </defs>
          <path
            d="M9 47L13.5 21L24.5 32.5L32 15.5L39.5 32.5L50.5 21L55 47H9Z"
            fill="url(#ytCrownGold)"
            stroke="#B45309"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="8" y="47" width="48" height="7" rx="3.5" fill="url(#ytCrownGold)" stroke="#B45309" strokeWidth="1.4" />
          {/* Gems & Pearls */}
          <circle cx="13.5" cy="18.5" r="3.2" fill="#FFF9DB" />
          <circle cx="32" cy="12.5" r="3.8" fill="#FFF9DB" />
          <circle cx="50.5" cy="18.5" r="3.2" fill="#FFF9DB" />
          <path d="M32 31L36 37L32 43L28 37L32 31Z" fill="#FF1E56" />
          <circle cx="19.5" cy="39" r="2.8" fill="#22B8CF" />
          <circle cx="44.5" cy="39" r="2.8" fill="#22B8CF" />
        </svg>
      );

    case 'hundred':
    case '💯':
    default:
      return (
        <svg className={className} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="yt100Red" x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF5C77" />
              <stop offset="45%" stopColor="#F0142F" />
              <stop offset="100%" stopColor="#9E001C" />
            </linearGradient>
          </defs>
          {/* Sculpted Calligraphic "1" */}
          <path
            d="M16.5 13.5L9.5 18.5L11.5 23L15.2 20.4L12.8 40.5H18.6L21.8 13.5H16.5Z"
            fill="url(#yt100Red)"
          />
          {/* Sculpted Calligraphic First "0" */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M32.8 13.5C27.2 13.5 23.4 18.8 22.4 27.2C21.4 35.4 24.4 41 29.8 41C35.4 41 39.2 35.6 40.2 27.2C41.2 18.8 38.2 13.5 32.8 13.5ZM32.1 18.8C34.6 18.8 35.6 21.8 34.9 27.2C34.2 32.6 32.6 35.6 30.2 35.6C27.8 35.6 26.8 32.6 27.5 27.2C28.2 21.8 29.8 18.8 32.1 18.8Z"
            fill="url(#yt100Red)"
          />
          {/* Sculpted Calligraphic Second "0" */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M50.2 13.5C44.6 13.5 40.8 18.8 39.8 27.2C38.8 35.4 41.8 41 47.2 41C52.8 41 56.6 35.6 57.6 27.2C58.6 18.8 55.6 13.5 50.2 13.5ZM49.5 18.8C52 18.8 53 21.8 52.3 27.2C51.6 32.6 50 35.6 47.6 35.6C45.2 35.6 44.2 32.6 44.9 27.2C45.6 21.8 47.2 18.8 49.5 18.8Z"
            fill="url(#yt100Red)"
          />
          {/* Authentic Double Brush Underlines */}
          <path
            d="M8.5 47.5C22.5 44.2 41.5 44.2 55.5 46.8"
            stroke="url(#yt100Red)"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M12.5 54.2C25.5 51.6 39.5 51.6 51.5 53.8"
            stroke="url(#yt100Red)"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};

export const HeadPhonixJamModal: React.FC<HeadPhonixJamModalProps> = ({
  isOpen,
  onClose,
  userId,
  userName,
  onChangeUserName,
  currentTrack,
  activeRoom,
  floatingReactions,
  unreadChatCount,
  onClearUnreadChat,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSyncAction,
  onSendChat,
  onSendReaction,
  onForceResyncLocalPlayer,
  error,
  loading,
}) => {
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mobileTab, setMobileTab] = useState<'stage' | 'chat' | 'listeners'>('stage');
  const [desktopRightTab, setDesktopRightTab] = useState<'chat' | 'listeners'>('chat');

  // Song search inside Jam (Host Only)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Chat input
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Live interpolated position for the Jam Now Playing bar
  const [displayPos, setDisplayPos] = useState(0);
  const [lastTappedReaction, setLastTappedReaction] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && (mobileTab === 'chat' || desktopRightTab === 'chat')) {
      onClearUnreadChat();
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  }, [isOpen, mobileTab, desktopRightTab, activeRoom?.messages?.length, onClearUnreadChat]);

  useEffect(() => {
    if (!activeRoom?.playback) {
      setDisplayPos(0);
      return;
    }
    const updatePosition = () => {
      const pb = activeRoom.playback;
      if (!pb.currentTrack) {
        setDisplayPos(0);
        return;
      }
      const pCtxPos = (window as any).__spotizTimeStore?.getState?.()?.position;
      const pCtxTrackId = (window as any).__spotizPlayerContext?.track?.id;
      if (
        typeof pCtxPos === 'number' &&
        pCtxTrackId &&
        pCtxTrackId === pb.currentTrack.id
      ) {
        setDisplayPos(pCtxPos);
        return;
      }
      if (pb.isPlaying && pb.updatedAt) {
        const elapsed = Math.max(0, (Date.now() - pb.updatedAt) / 1000);
        setDisplayPos(
          Math.min(pb.currentTrack.duration || 210, (pb.positionSec || 0) + elapsed)
        );
      } else {
        setDisplayPos(pb.positionSec || 0);
      }
    };
    updatePosition();
    const timer = setInterval(updatePosition, 500);
    return () => clearInterval(timer);
  }, [activeRoom?.playback]);

  // Debounced song search for Host song changing
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (!cancelled && json?.success && json?.data) {
          const songs = json.data.songs || json.data.tracks || [];
          setSearchResults(songs.slice(0, 8));
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  // Strictly enforce: ONLY the Host who created the Jam can change songs or control playback
  const isHost = activeRoom ? activeRoom.hostId === userId : false;
  const canControlPlayback = isHost;

  const copyRoomCode = () => {
    if (!activeRoom) return;
    navigator.clipboard.writeText(activeRoom.code);
    setCopiedCode(true);
    (window as any).__spotizUserContext?.showToast?.(`Copied room code ${activeRoom.code}`);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyInviteLink = () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/?jam=${encodeURIComponent(activeRoom.code)}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    (window as any).__spotizUserContext?.showToast?.('Jam invite link copied to clipboard');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let code = joinCodeInput.trim();
    if (!code) return;
    if (code.includes('jam=')) {
      try {
        const parsed = new URL(code.startsWith('http') ? code : `https://${code}`);
        code = parsed.searchParams.get('jam') || code;
      } catch {}
    }
    onJoinRoom(code.toUpperCase());
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    await onSendChat(text);
  };

  const handleReactionTap = (e: React.MouseEvent, reactionId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setLastTappedReaction(reactionId + '_' + Date.now());
    onSendReaction(reactionId);
  };

  const pbTrack = activeRoom?.playback?.currentTrack;
  const pbDuration = pbTrack?.duration || 210;
  const progressPct =
    pbDuration > 0 ? Math.min(100, Math.max(0, (displayPos / pbDuration) * 100)) : 0;

  const ambientArtwork =
    pbTrack?.artworkUrl ||
    currentTrack?.artworkUrl ||
    currentTrack?.images?.large ||
    currentTrack?.images?.medium ||
    '';

  const renderReactionBar = () => (
    <div
      className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-black/35 border border-white/10 backdrop-blur-xl"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="hidden xs:inline text-[10px] font-bold uppercase tracking-wider text-neutral-400 shrink-0">
        React
      </span>
      <div className="flex items-center justify-between xs:justify-end gap-1 sm:gap-1.5 flex-1 min-w-0">
        {REACTION_ITEMS.map((item) => {
          const isPopping = lastTappedReaction?.startsWith(item.id + '_');
          return (
            <button
              key={item.id}
              type="button"
              onClick={(e) => handleReactionTap(e, item.id)}
              className="group relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.15] border border-white/[0.08] hover:border-white/25 hover:-translate-y-0.5 active:scale-75 flex items-center justify-center transition-all duration-150 ease-out cursor-pointer shrink-0"
              title={item.label}
            >
              <JamReactionSvg
                type={item.id}
                className={`w-5 h-5 sm:w-6 sm:h-6 drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)] group-hover:scale-125 transition-transform duration-150 ${
                  isPopping ? 'scale-125' : ''
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[10000] flex items-end lg:items-center justify-center p-0 lg:p-5 select-none"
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

          {/* YouTube Live Stream Style Floating Reaction Fountain */}
          <div className="pointer-events-none fixed inset-y-0 right-3 sm:right-8 lg:right-14 w-36 sm:w-44 overflow-visible z-50">
            {floatingReactions.map((r) => {
              const offsetPct = typeof r.leftOffset === 'number' ? r.leftOffset : 50;
              const isCurveA = (r.swayDir || 1) > 0;
              return (
                <div
                  key={r.id}
                  style={{
                    left: `${offsetPct}%`,
                    bottom: '92px',
                  }}
                  className="absolute -translate-x-1/2 pointer-events-none"
                >
                  {/* Companion Micro-Particle 1 (YouTube Live multi-bubble fountain trail) */}
                  <div
                    style={{
                      animation: `${
                        isCurveA ? 'ytLiveStreamTrailLeft' : 'ytLiveStreamTrailRight'
                      } 2.15s cubic-bezier(0.16, 0.84, 0.32, 1) 55ms forwards`,
                      opacity: 0,
                    }}
                    className="absolute bottom-0 left-0 will-change-transform"
                  >
                    <JamReactionSvg
                      type={r.emoji}
                      className="w-5 h-5 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
                    />
                  </div>

                  {/* Companion Micro-Particle 2 */}
                  <div
                    style={{
                      animation: `${
                        isCurveA ? 'ytLiveStreamTrailRight' : 'ytLiveStreamTrailLeft'
                      } 1.95s cubic-bezier(0.16, 0.84, 0.32, 1) 130ms forwards`,
                      opacity: 0,
                    }}
                    className="absolute bottom-0 left-0 will-change-transform"
                  >
                    <JamReactionSvg
                      type={r.emoji}
                      className="w-4 h-4 drop-shadow-[0_4px_8px_rgba(0,0,0,0.4)]"
                    />
                  </div>

                  {/* Primary Hero Emoji Particle */}
                  <div
                    style={{
                      animation: `${
                        isCurveA ? 'ytLiveStreamMainA' : 'ytLiveStreamMainB'
                      } 2.45s cubic-bezier(0.18, 0.82, 0.28, 1) forwards`,
                    }}
                    className="relative flex flex-col items-center will-change-transform"
                  >
                    <JamReactionSvg
                      type={r.emoji}
                      className="w-8 h-8 sm:w-9 sm:h-9 drop-shadow-[0_8px_18px_rgba(0,0,0,0.55)]"
                    />
                    <span
                      style={{
                        animation: 'ytLiveTagFade 1.5s ease-out forwards',
                      }}
                      className="mt-0.5 px-1.5 py-0.2 rounded-full bg-black/65 backdrop-blur-md text-[9px] font-bold text-white/90 tracking-tight whitespace-nowrap"
                    >
                      {r.userName}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <style>{`
            @keyframes ytLiveStreamMainA {
              0% {
                transform: translate3d(0, 12px, 0) scale(0);
                opacity: 0;
              }
              10% {
                transform: translate3d(-10px, -24px, 0) scale(1.24) rotate(-8deg);
                opacity: 1;
              }
              22% {
                transform: translate3d(-18px, -68px, 0) scale(1.02) rotate(-3deg);
                opacity: 1;
              }
              52% {
                transform: translate3d(14px, -195px, 0) scale(0.98) rotate(6deg);
                opacity: 0.96;
              }
              80% {
                transform: translate3d(-8px, -315px, 0) scale(0.84) rotate(-4deg);
                opacity: 0.55;
              }
              100% {
                transform: translate3d(6px, -410px, 0) scale(0.58) rotate(2deg);
                opacity: 0;
              }
            }
            @keyframes ytLiveStreamMainB {
              0% {
                transform: translate3d(0, 12px, 0) scale(0);
                opacity: 0;
              }
              10% {
                transform: translate3d(12px, -24px, 0) scale(1.24) rotate(8deg);
                opacity: 1;
              }
              22% {
                transform: translate3d(19px, -68px, 0) scale(1.02) rotate(3deg);
                opacity: 1;
              }
              52% {
                transform: translate3d(-15px, -195px, 0) scale(0.98) rotate(-6deg);
                opacity: 0.96;
              }
              80% {
                transform: translate3d(9px, -315px, 0) scale(0.84) rotate(4deg);
                opacity: 0.55;
              }
              100% {
                transform: translate3d(-6px, -410px, 0) scale(0.58) rotate(-2deg);
                opacity: 0;
              }
            }
            @keyframes ytLiveStreamTrailLeft {
              0% {
                transform: translate3d(0, 6px, 0) scale(0);
                opacity: 0;
              }
              14% {
                transform: translate3d(-22px, -36px, 0) scale(1.08) rotate(-12deg);
                opacity: 0.92;
              }
              55% {
                transform: translate3d(-8px, -170px, 0) scale(0.88) rotate(6deg);
                opacity: 0.72;
              }
              100% {
                transform: translate3d(-24px, -330px, 0) scale(0.45) rotate(-8deg);
                opacity: 0;
              }
            }
            @keyframes ytLiveStreamTrailRight {
              0% {
                transform: translate3d(0, 6px, 0) scale(0);
                opacity: 0;
              }
              14% {
                transform: translate3d(22px, -36px, 0) scale(1.08) rotate(12deg);
                opacity: 0.92;
              }
              55% {
                transform: translate3d(8px, -170px, 0) scale(0.88) rotate(-6deg);
                opacity: 0.72;
              }
              100% {
                transform: translate3d(24px, -330px, 0) scale(0.45) rotate(8deg);
                opacity: 0;
              }
            }
            @keyframes ytLiveTagFade {
              0% { opacity: 0; transform: translateY(4px) scale(0.85); }
              18% { opacity: 1; transform: translateY(0) scale(1); }
              65% { opacity: 0.85; }
              100% { opacity: 0; transform: translateY(-4px) scale(0.9); }
            }
            @keyframes jamEqBar {
              0%, 100% { height: 4px; }
              50% { height: 13px; }
            }
          `}</style>

          {/* Main Sheet (Mobile/Tablet 92dvh Bottom Sheet) / Compact Studio Container (Desktop max-w-5xl) */}
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full lg:max-w-5xl h-[92dvh] lg:h-[82vh] max-h-[92dvh] lg:max-h-[760px] rounded-t-[28px] lg:rounded-[26px] bg-[#0b0e15]/98 border-t lg:border border-white/15 shadow-[0_28px_90px_rgba(0,0,0,0.9)] text-white flex flex-col overflow-hidden backdrop-blur-3xl"
          >
            {/* Dynamic Ambient Artwork Backdrop */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
              {ambientArtwork ? (
                <img
                  src={ambientArtwork}
                  alt=""
                  className="w-full h-full object-cover blur-[100px] opacity-25 scale-125 saturate-150 transition-all duration-1000"
                />
              ) : (
                <div className="w-96 h-96 -top-32 left-1/3 absolute rounded-full bg-white/[0.05] blur-[100px]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-[#0d1018]/65 via-[#090b10]/90 to-[#07090d]" />
            </div>

            {/* Mobile/Tablet Pull Handle */}
            <div className="lg:hidden w-9 h-1 bg-white/20 rounded-full mx-auto mt-2.5 shrink-0 relative z-10" />

            {/* Compact Studio Header (54px on Mobile/Tablet, Sleek on Desktop) */}
            <header className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-5 py-2.5 sm:py-3 border-b border-white/10 bg-black/25 backdrop-blur-xl shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="relative w-9 h-9 rounded-xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-white shrink-0">
                  <JamStudioEmblemSvg className="w-5 h-5" />
                  {activeRoom && (
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-[#090b10] animate-pulse" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                      HeadPhonix Jam
                    </h1>
                    {activeRoom && (
                      <button
                        type="button"
                        onClick={copyRoomCode}
                        className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-mono font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer"
                        title="Copy Room Code"
                      >
                        {copiedCode ? (
                          <Check className="w-3 h-3 text-white" />
                        ) : (
                          <Copy className="w-3 h-3 text-neutral-300" />
                        )}
                        <span>{activeRoom.code}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-400 truncate">
                    {activeRoom
                      ? `${activeRoom.participants.length} connected · ${
                          isHost ? 'Host Control' : 'Host-Synced Stream'
                        }`
                      : 'Synchronized listening & live chat'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {activeRoom && (
                  <>
                    <button
                      type="button"
                      onClick={copyInviteLink}
                      className="h-9 px-3 sm:px-3.5 rounded-full bg-white hover:bg-neutral-200 active:scale-95 text-xs font-extrabold text-black flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
                      title="Copy Invite Link"
                    >
                      {copiedLink ? (
                        <Check className="w-3.5 h-3.5 text-black" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5 text-black" />
                      )}
                      <span className="hidden sm:inline">
                        {copiedLink ? 'Copied' : 'Invite'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="h-9 px-2.5 sm:px-3 rounded-full bg-red-500/15 hover:bg-red-500/25 active:scale-95 border border-red-500/30 text-xs font-bold text-red-300 flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                      title="Leave Jam"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Leave</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 flex items-center justify-center text-neutral-300 hover:text-white transition-all cursor-pointer shrink-0"
                  aria-label="Minimize Jam Studio"
                  title="Minimize Jam Studio"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Main Workspace Container */}
            {!activeRoom ? (
              /* LOBBY WORKSPACE: Clean Vertical Scrollable Sheet on Mobile/Tablet & Compact 2-Col on Desktop */
              <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 sm:py-5 space-y-4">
                {error && (
                  <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-200 text-xs leading-relaxed break-words">
                    {error}
                  </div>
                )}

                {/* Listener Profile Bar */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-white text-black font-black text-base flex items-center justify-center shadow-md shrink-0">
                      {(userName || 'L').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                        Your Jam Display Name
                      </label>
                      <input
                        type="text"
                        value={userName}
                        onChange={(e) => onChangeUserName(e.target.value)}
                        placeholder="Enter your display name..."
                        maxLength={28}
                        className="w-full bg-transparent text-sm sm:text-base font-extrabold text-white placeholder-neutral-500 focus:outline-none mt-0.5 min-w-0"
                      />
                    </div>
                  </div>
                  <div className="text-[11px] text-neutral-400 flex items-center gap-1.5 shrink-0">
                    <Shield className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>Host-only song control enabled</span>
                  </div>
                </div>

                {/* 2-Column Lobby Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4">
                  {/* Card 1: Host a Live Jam */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                          <JamStudioEmblemSvg className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                            Start a Live Jam
                          </h2>
                          <p className="text-[11px] text-neutral-400">
                            Host a private room with friends
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-neutral-300 leading-relaxed">
                        Create a live room and invite friends. Only you (the Host) can change or skip songs while everyone listens in sync and chats live.
                      </p>

                      {currentTrack && (
                        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.05] border border-white/10">
                          <img
                            src={
                              currentTrack.artworkUrl ||
                              currentTrack.images?.medium ||
                              currentTrack.images?.small ||
                              'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=80'
                            }
                            alt={currentTrack.title}
                            className="w-10 h-10 rounded-lg object-cover bg-neutral-900 shadow-md shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-semibold text-neutral-400">
                              Starting session with
                            </p>
                            <p className="text-xs sm:text-sm font-bold text-white truncate">
                              {currentTrack.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {currentTrack.artist}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onCreateRoom(currentTrack)}
                      disabled={loading}
                      className="w-full h-11 px-5 rounded-full bg-white hover:bg-neutral-200 active:scale-[0.98] text-black font-extrabold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 shadow-[0_6px_24px_rgba(255,255,255,0.18)] disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-black" />
                          <span>Starting Jam...</span>
                        </>
                      ) : (
                        <>
                          <JamStudioEmblemSvg className="w-4 h-4" />
                          <span>Start JAM</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Card 2: Join an Existing Jam */}
                  <form
                    onSubmit={handleJoinSubmit}
                    className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                          <Users className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                            Join a Friend's Jam
                          </h2>
                          <p className="text-[11px] text-neutral-400">
                            Enter a room code or invite link
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-neutral-300 leading-relaxed">
                        Have a code or link? Enter it below to tune in to the host's live stream, send animated reactions, and chat with everyone.
                      </p>

                      <div className="pt-1">
                        <input
                          type="text"
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value)}
                          placeholder="Room Code (e.g. AB12CD)"
                          className="w-full h-11 bg-white/[0.07] border border-white/15 focus:border-white/50 rounded-xl px-3.5 text-xs sm:text-sm font-mono uppercase text-white placeholder-neutral-400 focus:outline-none transition-all"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || !joinCodeInput.trim()}
                      className="w-full h-11 px-5 rounded-full bg-white/15 hover:bg-white hover:text-black active:scale-[0.98] border border-white/20 text-white font-extrabold text-xs sm:text-sm transition-all disabled:opacity-40 cursor-pointer"
                    >
                      Join Jam Session
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              /* ACTIVE JAM STUDIO: Mobile/Tablet Unified Scroll Sheet (< lg) + Compact 2-Col Desktop Studio (>= lg) */
              <div className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* Mobile & Tablet Segmented Switcher (< lg) */}
                <div className="lg:hidden px-4 pt-2.5 pb-1.5 shrink-0">
                  <div className="grid grid-cols-3 p-1 rounded-full bg-white/[0.06] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setMobileTab('stage')}
                      className={`py-1.5 px-2 rounded-full text-xs font-bold transition-all truncate cursor-pointer ${
                        mobileTab === 'stage'
                          ? 'bg-white text-black shadow-sm'
                          : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      Stage & Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileTab('chat')}
                      className={`py-1.5 px-2 rounded-full text-xs font-bold transition-all flex items-center justify-center gap-1.5 truncate cursor-pointer ${
                        mobileTab === 'chat'
                          ? 'bg-white text-black shadow-sm'
                          : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      <span className="truncate">Live Chat</span>
                      {unreadChatCount > 0 && mobileTab !== 'chat' && (
                        <span className="w-4 h-4 rounded-full bg-white text-black text-[10px] font-black flex items-center justify-center tabular-nums shrink-0">
                          {unreadChatCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileTab('listeners')}
                      className={`py-1.5 px-2 rounded-full text-xs font-bold transition-all truncate cursor-pointer ${
                        mobileTab === 'listeners'
                          ? 'bg-white text-black shadow-sm'
                          : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      Listeners ({activeRoom.participants.length})
                    </button>
                  </div>
                </div>

                {/* Responsive Workspace Body */}
                <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 lg:gap-4 px-4 sm:px-5 py-3 lg:py-4 overflow-hidden">
                  {/* LEFT COLUMN (7 cols on Desktop / Stage Tab on Mobile & Tablet): Single Unified Vertical Scroll */}
                  <div
                    className={`lg:col-span-7 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5 pb-6 lg:pb-1 lg:pr-1 ${
                      mobileTab === 'stage' ? 'block' : 'hidden lg:block'
                    }`}
                  >
                    {/* Compact Synced Now Playing Card */}
                    <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.05] border border-white/10 space-y-3">
                      {pbTrack ? (
                        <div className="space-y-3">
                          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                            <div className="relative w-16 h-16 sm:w-18 sm:h-18 rounded-xl overflow-hidden bg-neutral-900 shadow-lg border border-white/10 shrink-0">
                              <img
                                src={pbTrack.artworkUrl}
                                alt={pbTrack.title}
                                className="w-full h-full object-cover"
                              />
                              {activeRoom.playback.isPlaying && (
                                <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md flex items-end gap-0.5 h-4 border border-white/10">
                                  <span
                                    className="w-0.5 bg-white rounded-full"
                                    style={{ animation: 'jamEqBar 0.7s ease-in-out infinite' }}
                                  />
                                  <span
                                    className="w-0.5 bg-white rounded-full"
                                    style={{
                                      animation: 'jamEqBar 0.55s ease-in-out 0.15s infinite',
                                    }}
                                  />
                                  <span
                                    className="w-0.5 bg-white rounded-full"
                                    style={{
                                      animation: 'jamEqBar 0.8s ease-in-out 0.3s infinite',
                                    }}
                                  />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 min-w-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
                                <span className="font-bold text-white shrink-0">Live Sync</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  Host: {activeRoom.playback.updatedBy || 'Host'}
                                </span>
                              </div>
                              <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                                {pbTrack.title}
                              </h2>
                              <p className="text-xs text-neutral-300 truncate">
                                {pbTrack.artist}
                              </p>
                            </div>

                            {/* Transport Controls */}
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={onForceResyncLocalPlayer}
                                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 text-neutral-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                                title="Resync audio position with room"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>

                              {canControlPlayback && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSyncAction(
                                        activeRoom.playback.isPlaying ? 'pause' : 'play',
                                        {
                                          positionSec: displayPos,
                                          source: 'jam_ui',
                                        }
                                      )
                                    }
                                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white hover:bg-neutral-200 active:scale-95 text-black flex items-center justify-center shadow-md transition-all cursor-pointer"
                                    title={
                                      activeRoom.playback.isPlaying
                                        ? 'Pause for everyone'
                                        : 'Play for everyone'
                                    }
                                  >
                                    {activeRoom.playback.isPlaying ? (
                                      <Pause className="w-4 h-4 fill-black" />
                                    ) : (
                                      <Play className="w-4 h-4 fill-black ml-0.5" />
                                    )}
                                  </button>

                                  {activeRoom.playback.queue.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSyncAction('play_from_queue', {
                                          index: 0,
                                          source: 'jam_ui',
                                        })
                                      }
                                      className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer"
                                      title="Skip to next song in queue"
                                    >
                                      <SkipForward className="w-3.5 h-3.5 fill-white" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {/* Interactive Seekbar */}
                          <div className="space-y-1">
                            <div
                              onClick={(e) => {
                                if (!canControlPlayback) return;
                                const rect = e.currentTarget.getBoundingClientRect();
                                const ratio = Math.max(
                                  0,
                                  Math.min(1, (e.clientX - rect.left) / rect.width)
                                );
                                const nextSec = Math.round(ratio * pbDuration);
                                setDisplayPos(nextSec);
                                onSyncAction('seek', {
                                  positionSec: nextSec,
                                  source: 'jam_ui',
                                });
                              }}
                              className={`group relative w-full h-1.5 bg-white/15 rounded-full ${
                                canControlPlayback ? 'cursor-pointer' : ''
                              }`}
                            >
                              <div
                                className="h-full bg-white rounded-full relative transition-all duration-300"
                                style={{ width: `${progressPct}%` }}
                              >
                                {canControlPlayback && (
                                  <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-neutral-400 tabular-nums">
                              <span>{formatSec(displayPos)}</span>
                              <span>
                                {canControlPlayback
                                  ? formatSec(pbDuration)
                                  : `Host Synced · ${formatSec(pbDuration)}`}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 py-2">
                          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                            <Music className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-white">
                              No song playing in Jam yet
                            </p>
                            <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug">
                              {isHost
                                ? 'Search below or play any song in HeadPhonix to stream to the room.'
                                : 'Waiting for the Host to start playing a track.'}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Live Reaction Bar */}
                      {renderReactionBar()}
                    </div>

                    {/* Host Song Search & Up Next Queue Card */}
                    <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3.5">
                      {isHost ? (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <h3 className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                              Change Song or Add to Queue
                            </h3>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-neutral-300">
                              Host Only
                            </span>
                          </div>

                          <div className="relative flex items-center">
                            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 pointer-events-none" />
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="Search songs to play now or queue..."
                              className="w-full h-10 bg-white/[0.07] border border-white/15 rounded-xl pl-9 pr-8 text-xs sm:text-sm text-white placeholder-neutral-400 focus:outline-none focus:border-white/40 transition-all min-w-0"
                            />
                            {searchQuery && (
                              <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className="absolute right-2.5 p-1 text-neutral-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Host Search Results */}
                          {(isSearching || searchResults.length > 0) && (
                            <div className="p-1.5 rounded-xl bg-black/40 border border-white/10 space-y-1">
                              {isSearching ? (
                                <div className="py-4 flex items-center justify-center gap-2 text-xs text-neutral-300">
                                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                                  <span>Searching catalog...</span>
                                </div>
                              ) : (
                                searchResults.map((song) => {
                                  const art =
                                    song.images?.medium ||
                                    song.images?.small ||
                                    song.artworkUrl ||
                                    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=80';
                                  return (
                                    <div
                                      key={song.id}
                                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 transition-all min-w-0"
                                    >
                                      <img
                                        src={art}
                                        alt={song.title}
                                        className="w-9 h-9 rounded-lg object-cover bg-neutral-900 shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold text-white truncate">
                                          {song.title}
                                        </p>
                                        <p className="text-[11px] text-neutral-400 truncate">
                                          {song.artist}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onSyncAction('change_track', {
                                              track: song,
                                              positionSec: 0,
                                              isPlaying: true,
                                              source: 'jam_ui',
                                            });
                                            setSearchQuery('');
                                          }}
                                          className="px-2.5 py-1 rounded-full bg-white hover:bg-neutral-200 text-[11px] font-extrabold text-black transition-colors cursor-pointer"
                                        >
                                          Play
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onSyncAction('add_to_queue', {
                                              track: song,
                                              source: 'jam_ui',
                                            });
                                            (window as any).__spotizUserContext?.showToast?.(
                                              `Added "${song.title}" to Jam queue`
                                            );
                                          }}
                                          className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white flex items-center gap-0.5 cursor-pointer"
                                        >
                                          <Plus className="w-3 h-3" />
                                          <span>Queue</span>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-neutral-300">
                          <Crown className="w-3.5 h-3.5 text-white shrink-0" />
                          <span className="leading-snug">
                            Only the Host who created this Jam can change songs.
                          </span>
                        </div>
                      )}

                      {/* Up Next Queue List */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                            Up Next in Jam ({activeRoom.playback.queue.length})
                          </h4>
                          {isHost && activeRoom.playback.queue.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onSyncAction('clear_queue', { source: 'jam_ui' })
                              }
                              className="text-[11px] font-semibold text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
                            >
                              Clear Queue
                            </button>
                          )}
                        </div>

                        {activeRoom.playback.queue.length === 0 ? (
                          <div className="py-5 px-3 text-center rounded-xl bg-white/[0.02] border border-white/5 space-y-1">
                            <Music className="w-5 h-5 text-neutral-500 mx-auto" />
                            <p className="text-xs font-bold text-white">
                              No upcoming songs queued
                            </p>
                            <p className="text-[11px] text-neutral-400">
                              {isHost
                                ? 'Search above to line up the next songs for everyone.'
                                : 'Songs queued by the Host will appear here.'}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {activeRoom.playback.queue.map((item, idx) => (
                              <div
                                key={`${item.id}-${idx}`}
                                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.07] transition-all min-w-0"
                              >
                                <span className="text-[11px] font-mono text-neutral-400 w-4 text-center tabular-nums shrink-0">
                                  {idx + 1}
                                </span>
                                <img
                                  src={item.artworkUrl}
                                  alt={item.title}
                                  className="w-9 h-9 rounded-lg object-cover bg-neutral-900 shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] text-neutral-400 truncate">
                                    {item.artist}
                                  </p>
                                </div>
                                {isHost && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSyncAction('play_from_queue', {
                                          index: idx,
                                          source: 'jam_ui',
                                        })
                                      }
                                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white text-white hover:text-black flex items-center justify-center transition-all cursor-pointer"
                                      title="Play now for everyone"
                                    >
                                      <Play className="w-3 h-3 fill-current ml-0.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSyncAction('remove_from_queue', {
                                          index: idx,
                                          source: 'jam_ui',
                                        })
                                      }
                                      className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-400 hover:text-red-400 flex items-center justify-center transition-all cursor-pointer"
                                      title="Remove from queue"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* RIGHT COLUMN (5 cols on Desktop / Chat & Listeners Tabs on Mobile & Tablet) */}
                  <div
                    className={`lg:col-span-5 flex-1 flex flex-col min-h-0 rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden ${
                      mobileTab === 'chat' || mobileTab === 'listeners'
                        ? 'flex'
                        : 'hidden lg:flex'
                    }`}
                  >
                    {/* Desktop Right Panel Header Switcher (>= lg) */}
                    <div className="hidden lg:flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-black/20 shrink-0">
                      <div className="flex items-center gap-1.5 p-1 rounded-full bg-white/[0.06] border border-white/10">
                        <button
                          type="button"
                          onClick={() => setDesktopRightTab('chat')}
                          className={`px-3.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            desktopRightTab === 'chat'
                              ? 'bg-white text-black shadow-sm'
                              : 'text-neutral-300 hover:text-white'
                          }`}
                        >
                          Live Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => setDesktopRightTab('listeners')}
                          className={`px-3.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            desktopRightTab === 'listeners'
                              ? 'bg-white text-black shadow-sm'
                              : 'text-neutral-300 hover:text-white'
                          }`}
                        >
                          Listeners ({activeRoom.participants.length})
                        </button>
                      </div>

                      <span className="text-[11px] text-neutral-400 font-mono">
                        {activeRoom.code}
                      </span>
                    </div>

                    {/* Chat Stream View */}
                    {(mobileTab === 'chat' ||
                      (mobileTab === 'stage' && desktopRightTab === 'chat')) && (
                      <div className="flex-1 flex flex-col min-h-0 p-3 sm:p-4">
                        <div className="flex-1 overflow-y-auto overscroll-contain space-y-2.5 pr-1">
                          {(activeRoom.messages || []).map((msg) => {
                            if (msg.type === 'system') {
                              return (
                                <div key={msg.id} className="text-center py-0.5">
                                  <span className="text-[11px] text-neutral-400">
                                    {msg.text}
                                  </span>
                                </div>
                              );
                            }
                            const isMe = msg.userId === userId;
                            return (
                              <div
                                key={msg.id}
                                className={`flex items-end gap-2 ${
                                  isMe ? 'flex-row-reverse' : 'flex-row'
                                }`}
                              >
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                                    isMe
                                      ? 'bg-white text-black'
                                      : 'bg-white/15 text-white'
                                  }`}
                                >
                                  {(msg.userName || 'U').charAt(0).toUpperCase()}
                                </div>
                                <div
                                  className={`flex flex-col max-w-[80%] min-w-0 ${
                                    isMe ? 'items-end' : 'items-start'
                                  }`}
                                >
                                  <div className="flex items-center gap-1 mb-0.5 px-1 text-[10px] text-neutral-400">
                                    <span className="font-bold text-neutral-300 truncate max-w-[120px]">
                                      {isMe ? 'You' : msg.userName}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums shrink-0">
                                      {new Date(msg.timestamp).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  </div>
                                  <div
                                    className={`px-3.5 py-2 rounded-2xl text-xs leading-relaxed break-words shadow-sm ${
                                      isMe
                                        ? 'bg-white text-black font-semibold rounded-br-xs'
                                        : 'bg-white/10 text-white border border-white/10 rounded-bl-xs'
                                    }`}
                                  >
                                    {msg.text}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                          <div ref={chatEndRef} />
                        </div>

                        {/* Quick Emoji Bar inside Mobile/Tablet Chat view */}
                        <div className="lg:hidden pt-2.5 shrink-0">
                          {renderReactionBar()}
                        </div>

                        {/* Chat Input Capsule */}
                        <form
                          onSubmit={handleChatSubmit}
                          className="mt-2.5 flex items-center gap-2 p-1 pl-3.5 rounded-full bg-white/[0.08] border border-white/15 focus-within:border-white/40 shrink-0"
                        >
                          <input
                            type="text"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                            placeholder="Message everyone in Jam..."
                            maxLength={350}
                            className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder-neutral-400 focus:outline-none min-w-0"
                          />
                          <button
                            type="submit"
                            disabled={!chatInput.trim()}
                            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white hover:bg-neutral-200 active:scale-95 text-black flex items-center justify-center disabled:opacity-40 transition-all shadow-sm cursor-pointer shrink-0"
                            aria-label="Send message"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </div>
                    )}

                    {/* Listeners & Room Pass View */}
                    {(mobileTab === 'listeners' ||
                      (mobileTab === 'stage' && desktopRightTab === 'listeners')) && (
                      <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3.5">
                        {/* Room Pass Card */}
                        <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                              Jam Room Code
                            </p>
                            <p className="text-lg font-mono font-black text-white tracking-widest mt-0.5">
                              {activeRoom.code}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={copyRoomCode}
                              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                            >
                              {copiedCode ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={copyInviteLink}
                              className="px-3 py-1.5 rounded-full bg-white hover:bg-neutral-200 text-xs font-extrabold text-black flex items-center gap-1 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>Share</span>
                            </button>
                          </div>
                        </div>

                        {/* Host-Only Permission Info Card */}
                        <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-white shrink-0">
                            <Shield className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white">
                              Host-Controlled Playback
                            </p>
                            <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug">
                              Only the Jam creator can change songs, pause, or skip tracks.
                            </p>
                          </div>
                        </div>

                        {/* Connected Listeners List */}
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 px-1">
                            Connected Listeners ({activeRoom.participants.length})
                          </h4>
                          <div className="space-y-1.5">
                            {activeRoom.participants.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-full bg-white text-black font-black text-xs flex items-center justify-center shrink-0">
                                    {p.name.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs sm:text-sm font-bold text-white truncate">
                                      {p.name} {p.id === userId ? '(You)' : ''}
                                    </p>
                                    <p className="text-[11px] text-neutral-400 truncate">
                                      {p.isHost ? 'Jam Creator · Host' : 'Listening in sync'}
                                    </p>
                                  </div>
                                </div>
                                {p.isHost && (
                                  <span className="flex items-center gap-1 text-[11px] font-bold text-white shrink-0">
                                    <Crown className="w-3.5 h-3.5" />
                                    <span>Host</span>
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
