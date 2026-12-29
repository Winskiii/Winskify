'use client';

import { useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/query/api';
import { formatDuration, getArtistNames, isTrackDto } from '@/lib/query/format';
import {
  useInterpolatedProgress,
  usePlayerAction,
  usePlayerRuntime,
  usePlayerState,
} from '@/lib/query/usePlayerState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import type { LyricsResponseDto } from '@/lib/types/spotify-dto';

/**
 * Unified Carbon synced lyrics modal powered by LRCLIB via `/api/lyrics`.
 * Highlights active lines in sync with playback progress, supports click-to-seek,
 * and links directly to every artist's page.
 */
export function LyricsModal() {
  const { isLyricsOpen, setLyricsOpen, isPremium } = usePlayerRuntime();
  const { data: state } = usePlayerState({ enabled: isLyricsOpen });
  const { mutatePlayerAction } = usePlayerAction();
  const progressMs = useInterpolatedProgress(state);

  const item = state?.item ?? null;
  const track = item && isTrackDto(item) ? item : null;
  const artistName = track ? getArtistNames(track.artists) : '';

  const lyricsQuery = useQuery<LyricsResponseDto>({
    queryKey: ['lyrics', track?.id ?? '', track?.name ?? '', artistName],
    enabled: isLyricsOpen && Boolean(track?.name && artistName),
    staleTime: 30 * 60_000,
    queryFn: () => {
      const params = new URLSearchParams({
        track: track!.name,
        artist: artistName,
      });
      if (track?.album.name) params.set('album', track.album.name);
      if (track?.durationMs) params.set('durationMs', String(track.durationMs));
      return apiFetch<LyricsResponseDto>(`/api/lyrics?${params.toString()}`);
    },
  });

  const syncedLines = useMemo(
    () => lyricsQuery.data?.synced ?? [],
    [lyricsQuery.data?.synced]
  );

  const activeIndex = useMemo(() => {
    if (syncedLines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i += 1) {
      const line = syncedLines[i];
      if (line && line.timeMs <= progressMs + 150) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [syncedLines, progressMs]);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lastScrolledRef = useRef<number>(-1);

  useEffect(() => {
    if (!isLyricsOpen || activeIndex < 0 || activeIndex === lastScrolledRef.current) return;
    lastScrolledRef.current = activeIndex;
    activeLineRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeIndex, isLyricsOpen]);

  useEffect(() => {
    lastScrolledRef.current = -1;
  }, [track?.id, isLyricsOpen]);

  const subtitleNode = track ? (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      {track.artists.map((artist, idx) => (
        <span key={`${artist.id || artist.name}-${idx}`} className="inline-flex items-center">
          {artist.id ? (
            <Link
              href={`/artist/${artist.id}`}
              onClick={() => setLyricsOpen(false)}
              className="text-canvas-mist hover:text-amber hover:underline underline-offset-4 transition-colors duration-[120ms]"
            >
              {artist.name}
            </Link>
          ) : (
            <span>{artist.name}</span>
          )}
          {idx < track.artists.length - 1 ? <span>,&nbsp;</span> : null}
        </span>
      ))}
      {syncedLines.length > 0 ? (
        <span className="text-graphite">· synced · click any line to seek</span>
      ) : null}
    </span>
  ) : (
    'start playing a track to load synced lyrics.'
  );

  return (
    <Modal
      open={isLyricsOpen}
      onClose={() => setLyricsOpen(false)}
      surface="carbon"
      title={track ? track.name : 'lyrics'}
      subtitleNode={subtitleNode}
      maxWidthClassName="max-w-[620px]"
    >
      {!track ? (
        <p className="text-[13px] leading-[1.5] text-graphite py-6">
          nothing playing right now.
        </p>
      ) : lyricsQuery.isLoading ? (
        <div className="flex flex-col gap-3 py-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[22px] w-full bg-canvas-mist/10" />
          ))}
        </div>
      ) : lyricsQuery.isError ? (
        <p className="text-[13px] leading-[1.5] text-graphite py-6">
          could not load lyrics right now. try again shortly.
        </p>
      ) : lyricsQuery.data?.instrumental ? (
        <div className="py-8 border-t border-b border-canvas-mist/15">
          <p className="mono-label text-amber">INSTRUMENTAL TRACK</p>
          <p className="text-[13px] text-graphite mt-1">
            this track is marked as instrumental.
          </p>
        </div>
      ) : syncedLines.length > 0 ? (
        <div className="flex flex-col gap-1">
          {syncedLines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = activeIndex >= 0 && idx < activeIndex;
            return (
              <button
                key={`${line.timeMs}-${idx}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                disabled={!isPremium}
                onClick={() => {
                  if (!isPremium) return;
                  mutatePlayerAction({ action: 'seek', positionMs: line.timeMs });
                }}
                className={[
                  'w-full text-left px-3 py-2 rounded-[6px] flex items-baseline gap-3.5 border-l-2 transition-colors duration-[120ms] ease-linear',
                  isPremium ? 'cursor-pointer hover:bg-canvas-mist/8' : 'cursor-default',
                  isActive
                    ? 'border-l-amber bg-canvas-mist/10 text-canvas-mist font-medium text-[16px]'
                    : isPast
                      ? 'border-l-transparent text-graphite/60 text-[14px]'
                      : 'border-l-transparent text-graphite text-[14px]',
                ].join(' ')}
              >
                <span className="mono-label text-[11px] text-graphite/75 w-[42px] shrink-0">
                  {formatDuration(line.timeMs)}
                </span>
                <span className="leading-[1.5]">{line.text}</span>
              </button>
            );
          })}
          <p className="mono-label text-[10px] text-graphite/60 pt-4 border-t border-canvas-mist/12 mt-4">
            SYNCED LYRICS PROVIDED BY LRCLIB
          </p>
        </div>
      ) : lyricsQuery.data?.plain ? (
        <div>
          <p className="whitespace-pre-line text-[14px] leading-[1.75] text-canvas-mist">
            {lyricsQuery.data.plain}
          </p>
          <p className="mono-label text-[10px] text-graphite/60 pt-4 border-t border-canvas-mist/12 mt-4">
            PLAIN LYRICS PROVIDED BY LRCLIB
          </p>
        </div>
      ) : (
        <p className="text-[13px] leading-[1.5] text-graphite py-6">
          no lyrics found for &ldquo;{track.name}&rdquo; by {artistName}.
        </p>
      )}
    </Modal>
  );
}
