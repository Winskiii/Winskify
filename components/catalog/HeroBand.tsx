'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  getItemArtwork,
  getItemSecondaryText,
  isTrackDto,
} from '@/lib/query/format';
import { OpenInSpotifyLink } from '@/components/chrome/SpotifyAttribution';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type {
  EpisodeDto,
  PlaybackContextDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

export interface HeroBandProps {
  /** Engraved top/bottom-left status label, e.g. "NOW PLAYING · MACBOOK" or "LAST PLAYED" */
  eyebrow: string;
  item: TrackDto | EpisodeDto | null;
  context?: PlaybackContextDto | null;
  isPlaying?: boolean;
  /** Optional play/resume handler; omitted in read-only share mode. */
  onPlay?: () => void;
  playLabel?: string;
  /** Optional extra footer/action slot on the left column. */
  extraActions?: ReactNode;
  /** Suppresses internal authenticated links (e.g. /album/[id]) on public share pages. */
  readOnly?: boolean;
  emptyMessage?: string;
  className?: string;
}

/**
 * Full-bleed Carbon (#0f0e12) hero vitrine band.
 * Artwork sits flush at 360×360 on the right; metadata & engraved label sit bottom-left.
 * Zero shadows, zero gradients, zero overlays on artwork.
 */
export function HeroBand({
  eyebrow,
  item,
  context,
  isPlaying = false,
  onPlay,
  playLabel,
  extraActions,
  readOnly = false,
  emptyMessage = 'nothing playing. pick a device or press play.',
  className = '',
}: HeroBandProps) {
  const artwork = getItemArtwork(item, 640);
  const secondary = getItemSecondaryText(item);
  const albumName = item && isTrackDto(item) ? item.album.name : null;
  const albumHref = !readOnly && item && isTrackDto(item) ? `/album/${item.album.id}` : null;

  return (
    <section
      aria-label={eyebrow.toLowerCase()}
      data-surface="carbon"
      className={`w-full bg-carbon text-canvas-mist py-[33px] md:py-[66px] ${className}`.trim()}
    >
      <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] grid grid-cols-1 md:grid-cols-[1fr_360px] gap-[33px] items-end">
        {/* Bottom-left metadata stack */}
        <div className="flex flex-col items-start justify-end gap-[15px] min-w-0 order-2 md:order-1">
          <p className="mono-label text-graphite">{eyebrow}</p>

          {item ? (
            <>
              <div className="min-w-0 w-full">
                <h2 className="text-[24px] md:text-[26px] leading-[1.15] font-light text-canvas-mist break-words">
                  {item.name}
                </h2>
                {secondary ? (
                  <p className="text-[13px] leading-[1.5] font-thin text-graphite mt-2">
                    {item && isTrackDto(item) && item.artists.length > 0 ? (
                      item.artists.map((artist, idx) => (
                        <span key={`${artist.id || artist.name}-${idx}`}>
                          {!readOnly && artist.id && !item.isLocal ? (
                            <Link
                              href={`/artist/${artist.id}`}
                              className="text-canvas-mist/90 hover:text-amber underline decoration-canvas-mist/40 hover:decoration-amber underline-offset-4 transition-colors duration-[120ms]"
                            >
                              {artist.name}
                            </Link>
                          ) : (
                            <span>{artist.name}</span>
                          )}
                          {idx < item.artists.length - 1 ? ', ' : null}
                        </span>
                      ))
                    ) : (
                      <span>{secondary}</span>
                    )}
                    {albumName ? (
                      <>
                        {' · '}
                        {albumHref ? (
                          <Link
                            href={albumHref}
                            className="text-canvas-mist underline decoration-canvas-mist/60 hover:decoration-canvas-mist underline-offset-4"
                          >
                            {albumName}
                          </Link>
                        ) : (
                          <span>{albumName}</span>
                        )}
                      </>
                    ) : null}
                  </p>
                ) : null}
                {context?.name ? (
                  <p className="text-[13px] leading-[1.5] font-thin text-graphite mt-1">
                    from {context.type}{' '}
                    <span className="text-canvas-mist font-light underline underline-offset-4">
                      {context.name}
                    </span>
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-[15px] pt-1">
                {onPlay ? (
                  <Button variant="on-dark" onClick={onPlay}>
                    <Icon name={isPlaying ? 'pause' : 'play'} size={14} filled={!isPlaying} />
                    <span>{playLabel ?? (isPlaying ? 'pause' : 'resume')}</span>
                  </Button>
                ) : null}
                <OpenInSpotifyLink url={item.spotifyUrl} surface="carbon" />
                {extraActions}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-start gap-[15px]">
              <p className="text-[13px] leading-[1.5] font-thin text-graphite">
                {emptyMessage}
              </p>
              {extraActions ? (
                <div className="flex flex-wrap items-center gap-[15px]">{extraActions}</div>
              ) : null}
            </div>
          )}
        </div>

        {/* Right-aligned 360×360 square product artwork */}
        <div className="w-full max-w-[360px] aspect-square bg-carbon border border-canvas-mist/15 justify-self-start md:justify-self-end order-1 md:order-2 overflow-hidden relative">
          {artwork && item ? (
            <Image
              src={artwork}
              alt={item.name}
              width={360}
              height={360}
              priority
              className="w-full h-full object-cover block"
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center text-graphite"
              aria-hidden="true"
            >
              <Icon name="disc" size={40} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
