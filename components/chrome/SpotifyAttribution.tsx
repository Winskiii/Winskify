'use client';

import Image from 'next/image';
import { isSafeSpotifyUrl } from '@/lib/query/format';

export interface SpotifyAttributionProps {
  surface?: 'canvas' | 'carbon';
  showText?: boolean;
  className?: string;
}

/**
 * Spotify Developer Terms compliant monochrome logo attribution.
 * Minimum 70px width with clear space; black on canvas, white on Carbon.
 */
export function SpotifyAttribution({
  surface = 'canvas',
  showText = true,
  className = '',
}: SpotifyAttributionProps) {
  const isDark = surface === 'carbon';
  const src = isDark ? '/brand/spotify-logo-white.svg' : '/brand/spotify-logo-black.svg';

  return (
    <div
      className={`inline-flex items-center gap-3 py-1 px-1 ${className}`.trim()}
      aria-label="content provided by spotify"
    >
      {showText ? (
        <span
          className={`text-[13px] leading-[1.5] font-thin ${
            isDark ? 'text-graphite' : 'text-graphite-ink'
          }`}
        >
          content provided by
        </span>
      ) : null}
      <Image
        src={src}
        alt="Spotify"
        width={88}
        height={24}
        unoptimized
        className="h-[24px] w-[88px] min-w-[70px] shrink-0"
      />
    </div>
  );
}

export interface OpenInSpotifyLinkProps {
  url: string | null | undefined;
  label?: string;
  surface?: 'canvas' | 'carbon';
  compact?: boolean;
  className?: string;
}

/**
 * Validated "open in spotify" external link (`https://open.spotify.com/...` only),
 * paired with the monochrome Spotify mark.
 */
export function OpenInSpotifyLink({
  url,
  label = 'open in spotify',
  surface = 'canvas',
  compact = false,
  className = '',
}: OpenInSpotifyLinkProps) {
  if (!isSafeSpotifyUrl(url)) {
    return null;
  }

  const isDark = surface === 'carbon';
  const iconSrc = isDark ? '/brand/spotify-icon-white.svg' : '/brand/spotify-icon-black.svg';

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={compact ? label : undefined}
      className={[
        'inline-flex items-center gap-1.5 text-[13px] leading-[1.5] font-thin min-h-[24px] hover:underline underline-offset-4',
        isDark ? 'text-canvas-mist' : 'text-link',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Image
        src={iconSrc}
        alt=""
        width={16}
        height={16}
        unoptimized
        aria-hidden="true"
        className="w-[16px] h-[16px] shrink-0"
      />
      {!compact ? <span>{label}</span> : null}
    </a>
  );
}
