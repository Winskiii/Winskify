'use client';

import type { ComponentType, SVGProps } from 'react';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart2,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Heart,
  Home,
  Laptop,
  Library,
  ListMusic,
  ListVideo,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Speaker,
  Trash2,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export type IconName =
  | 'home'
  | 'stats'
  | 'recent'
  | 'library'
  | 'playlists'
  | 'search'
  | 'settings'
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'shuffle'
  | 'repeat'
  | 'repeat-one'
  | 'volume'
  | 'volume-low'
  | 'volume-mute'
  | 'heart'
  | 'more'
  | 'plus'
  | 'close'
  | 'check'
  | 'external'
  | 'device-speaker'
  | 'device-computer'
  | 'device-phone'
  | 'queue'
  | 'share'
  | 'copy'
  | 'refresh'
  | 'upload'
  | 'trash'
  | 'arrow-up'
  | 'arrow-down'
  | 'chevron-right'
  | 'chevron-down'
  | 'disc'
  | 'lyrics'
  | 'download'
  | 'sparkles'
  | 'moon';

type LucideLikeIcon = ComponentType<
  SVGProps<SVGSVGElement> & {
    size?: number | string;
    strokeWidth?: number | string;
    absoluteStrokeWidth?: boolean;
  }
>;

const ICON_MAP: Record<IconName, LucideLikeIcon> = {
  home: Home,
  stats: BarChart2,
  recent: Clock,
  library: Library,
  playlists: ListMusic,
  search: Search,
  settings: Settings,
  play: Play,
  pause: Pause,
  next: SkipForward,
  previous: SkipBack,
  shuffle: Shuffle,
  repeat: Repeat,
  'repeat-one': Repeat1,
  volume: Volume2,
  'volume-low': Volume1,
  'volume-mute': VolumeX,
  heart: Heart,
  more: MoreHorizontal,
  plus: Plus,
  close: X,
  check: Check,
  external: ExternalLink,
  'device-speaker': Speaker,
  'device-computer': Laptop,
  'device-phone': Smartphone,
  queue: ListVideo,
  share: Share2,
  copy: Copy,
  refresh: RefreshCw,
  upload: Upload,
  trash: Trash2,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  'chevron-right': ChevronRight,
  'chevron-down': ChevronDown,
  disc: Disc3,
  lyrics: AlignLeft,
  download: Download,
  sparkles: Sparkles,
  moon: Moon,
};

export interface IconProps {
  name: IconName;
  size?: number;
  filled?: boolean;
  className?: string;
  'aria-hidden'?: boolean;
}

/**
 * Unified 1px hairline icon glyph (Lucide set, strokeWidth=1, square caps).
 * Only `heart` (saved) and `play` (active play square) should use `filled`.
 */
export function Icon({
  name,
  size = 20,
  filled = false,
  className = '',
  'aria-hidden': ariaHidden = true,
}: IconProps) {
  const Component = ICON_MAP[name];
  const allowFill = filled && (name === 'heart' || name === 'play');
  return (
    <Component
      size={size}
      strokeWidth={1.5}
      absoluteStrokeWidth
      strokeLinecap="square"
      strokeLinejoin="miter"
      fill={allowFill ? 'currentColor' : 'none'}
      className={`shrink-0 ${className}`.trim()}
      aria-hidden={ariaHidden}
    />
  );
}
