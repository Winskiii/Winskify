'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { RankLabel } from '@/components/catalog/RankLabel';
import { OpenInSpotifyLink } from '@/components/chrome/SpotifyAttribution';
import { Icon } from '@/components/ui/Icon';
import type { SnapshotDeltaDto } from '@/lib/types/spotify-dto';

export interface GridCardProps {
  /** Exact Spotify item title — NEVER lowercased. */
  title: string;
  /** Secondary metadata line (artist / track count / publisher) — NEVER lowercased. */
  subtitle?: string | null;
  imageUrl?: string | null;
  imageAlt?: string;
  href?: string;
  spotifyUrl?: string | null;
  rank?: number;
  delta?: SnapshotDeltaDto | null;
  /** Optional click-to-play handler — renders 33×33 solid black play square bottom-left on hover/focus. */
  onPlay?: () => void;
  playAriaLabel?: string;
  /** Optional overflow action menu rendered below metadata. */
  actionMenu?: ReactNode;
  /** Compact mode hides the "open in spotify" text label (shows compact icon link instead). */
  compact?: boolean;
  className?: string;
}

/**
 * Industrial catalogue grid card:
 * - Edge-to-edge 1:1 square artwork, 0px padding, 0px border, 0px radius.
 * - Zero text overlaid on artwork (only small 33×33 solid black play square on hover/focus bottom-left).
 * - Metadata strictly below image with original Spotify casing preserved.
 */
export function GridCard({
  title,
  subtitle,
  imageUrl,
  imageAlt,
  href,
  spotifyUrl,
  rank,
  delta,
  onPlay,
  playAriaLabel,
  actionMenu,
  compact = false,
  className = '',
}: GridCardProps) {
  const artworkNode = (
    <div className="relative w-full aspect-square bg-surface-white overflow-hidden">
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={imageAlt ?? title}
          fill
          sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 360px"
          className="object-cover transition-opacity duration-[120ms] ease-linear group-hover/card:opacity-92"
        />
      ) : (
        <div
          className="w-full h-full border border-steel-gray flex items-center justify-center text-graphite-ink"
          aria-hidden="true"
        >
          <Icon name="disc" size={24} />
        </div>
      )}
    </div>
  );

  return (
    <article className={`group/card flex flex-col min-w-0 ${className}`.trim()}>
      <div className="relative w-full aspect-square">
        {href ? (
          <Link href={href} className="block w-full h-full">
            {artworkNode}
          </Link>
        ) : (
          artworkNode
        )}

        {onPlay ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            aria-label={playAriaLabel ?? `play ${title}`}
            className="absolute bottom-0 left-0 z-10 w-[44px] h-[44px] bg-ink-black text-canvas-mist hover:bg-amber hover:text-ink-black inline-flex items-center justify-center opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 transition-all duration-[120ms] ease-linear cursor-pointer"
          >
            <Icon name="play" size={18} filled />
          </button>
        ) : null}
      </div>

      <div className="pt-[18px] pb-[6px] flex flex-col gap-1.5 min-w-0">
        {rank !== undefined ? <RankLabel rank={rank} delta={delta} /> : null}

        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            {href ? (
              <Link
                href={href}
                className="block truncate text-[13px] leading-[1.5] font-light text-ink-black hover:underline underline-offset-4"
              >
                {title}
              </Link>
            ) : (
              <p className="truncate text-[13px] leading-[1.5] font-light text-ink-black">
                {title}
              </p>
            )}

            {subtitle ? (
              <p className="truncate text-[13px] leading-[1.5] font-thin text-graphite-ink">
                {subtitle}
              </p>
            ) : null}
          </div>

          {actionMenu ? <div className="shrink-0 -mr-1">{actionMenu}</div> : null}
        </div>

        {spotifyUrl ? (
          <div className="pt-0.5">
            <OpenInSpotifyLink url={spotifyUrl} compact={compact} />
          </div>
        ) : null}
      </div>
    </article>
  );
}
