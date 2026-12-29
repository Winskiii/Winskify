'use client';

import Image from 'next/image';
import { formatDuration, formatRank, getBestImageUrl } from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useIsSaved, useToggleSaved } from '@/lib/query/useSaved';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { AudiobookDto } from '@/lib/types/spotify-dto';

export interface AudiobookDetailClientProps {
  audiobook: AudiobookDto;
}

export function AudiobookDetailClient({ audiobook }: AudiobookDetailClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();
  const { isSaved } = useIsSaved(audiobook.uri);
  const { toggleSaved } = useToggleSaved();

  const coverUrl = getBestImageUrl(audiobook.images, 480);
  const chapters = audiobook.chapters?.items ?? [];

  return (
    <div className="w-full flex flex-col">
      {/* Carbon header */}
      <section
        data-surface="carbon"
        className="w-full bg-carbon text-canvas-mist py-[33px] md:py-[66px]"
      >
        <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] grid grid-cols-1 md:grid-cols-[240px_1fr] gap-[33px] items-end">
          <div className="w-[240px] h-[240px] bg-carbon border border-canvas-mist/15 shrink-0 overflow-hidden relative">
            {coverUrl ? (
              <Image
                src={coverUrl}
                alt={audiobook.name}
                width={240}
                height={240}
                priority
                className="w-[240px] h-[240px] object-cover block"
              />
            ) : null}
          </div>

          <div className="flex flex-col items-start gap-[15px] min-w-0">
            <div className="w-full flex flex-wrap items-center justify-between gap-[15px]">
              <p className="mono-label text-graphite">
                AUDIOBOOK · {audiobook.totalChapters} CHAPTERS
              </p>
              <SpotifyAttribution surface="carbon" showText={false} />
            </div>

            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-canvas-mist break-words">
              {audiobook.name}
            </h1>

            <p className="text-[13px] leading-[1.5] font-thin text-graphite">
              {audiobook.authors.join(', ')}
              {audiobook.narrators.length > 0
                ? ` · narrated by ${audiobook.narrators.join(', ')}`
                : ''}
              {audiobook.publisher ? ` · ${audiobook.publisher}` : ''}
            </p>

            {audiobook.description ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite max-w-[680px]">
                {audiobook.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-[15px] pt-1">
              {isPremium ? (
                <Button
                  variant="on-dark"
                  onClick={() =>
                    mutatePlayerAction({
                      action: 'play',
                      contextUri: audiobook.uri,
                    })
                  }
                >
                  <Icon name="play" size={14} filled />
                  <span>play</span>
                </Button>
              ) : null}

              <Button
                variant="on-dark-secondary"
                onClick={() =>
                  toggleSaved({
                    uri: audiobook.uri,
                    currentlySaved: isSaved,
                    label: audiobook.name,
                  })
                }
              >
                <Icon name="heart" size={14} filled={isSaved} />
                <span>{isSaved ? 'saved' : 'save audiobook'}</span>
              </Button>

              <OpenInSpotifyLink url={audiobook.spotifyUrl} surface="carbon" />
            </div>
          </div>
        </div>
      </section>

      {/* Chapters list */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[22px]">
        <div className="border-b border-ink-black pb-2 flex items-baseline justify-between">
          <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
            chapters
          </h2>
          <span className="mono-label text-graphite-ink">{chapters.length} SHOWN</span>
        </div>

        {chapters.length === 0 ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-b border-steel-gray">
            no chapters listed.
          </p>
        ) : (
          <ul className="divide-y divide-steel-gray border-b border-steel-gray">
            {chapters.map((chapter, idx) => {
              const resumePos = chapter.resumePoint?.resumePositionMs ?? 0;
              const pct =
                chapter.durationMs > 0
                  ? Math.min(
                      100,
                      chapter.resumePoint?.fullyPlayed
                        ? 100
                        : Math.round((resumePos / chapter.durationMs) * 100)
                    )
                  : 0;

              return (
                <li
                  key={chapter.id}
                  className="py-[15px] flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]"
                >
                  <div className="flex items-start gap-[15px] min-w-0 flex-1">
                    <span className="mono-label text-graphite-ink w-[28px] text-right shrink-0 pt-0.5">
                      {formatRank(chapter.chapterNumber || idx + 1)}
                    </span>
                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                      <p className="text-[13px] leading-[1.5] font-light text-ink-black">
                        {chapter.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-[160px] h-[1px] bg-steel-gray relative">
                          <div
                            className="absolute left-0 top-0 h-[1px] bg-ink-black"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="mono-label text-graphite-ink">
                          {chapter.resumePoint?.fullyPlayed
                            ? 'PLAYED'
                            : resumePos > 0
                              ? `${formatDuration(resumePos)} / ${formatDuration(chapter.durationMs)}`
                              : formatDuration(chapter.durationMs)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-[15px] shrink-0">
                    {isPremium ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          mutatePlayerAction({
                            action: 'play',
                            contextUri: audiobook.uri,
                            positionMs: chapter.resumePoint?.fullyPlayed ? 0 : resumePos,
                          })
                        }
                      >
                        <Icon name="play" size={12} filled />
                        <span>
                          {resumePos > 0 && !chapter.resumePoint?.fullyPlayed
                            ? 'resume'
                            : 'play'}
                        </span>
                      </Button>
                    ) : null}
                    <OpenInSpotifyLink url={chapter.spotifyUrl} compact />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
