'use client';

import Image from 'next/image';
import { formatDuration, getBestImageUrl } from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useIsSaved, useToggleSaved } from '@/lib/query/useSaved';
import {
  OpenInSpotifyLink,
  SpotifyAttribution,
} from '@/components/chrome/SpotifyAttribution';
import { ItemActionMenu } from '@/components/menus/ItemActionMenu';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { ShowDto } from '@/lib/types/spotify-dto';

export interface ShowDetailClientProps {
  show: ShowDto;
}

export function ShowDetailClient({ show }: ShowDetailClientProps) {
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();
  const { isSaved } = useIsSaved(show.uri);
  const { toggleSaved } = useToggleSaved();

  const coverUrl = getBestImageUrl(show.images, 480);
  const episodes = show.episodes?.items ?? [];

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
                alt={show.name}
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
                SHOW · {show.totalEpisodes} EPISODES
              </p>
              <SpotifyAttribution surface="carbon" showText={false} />
            </div>

            <h1 className="text-[26px] sm:text-[40px] leading-[1.11] font-light text-canvas-mist break-words">
              {show.name}
            </h1>

            <p className="text-[13px] leading-[1.5] font-thin text-graphite">
              {show.publisher}
            </p>

            {show.description ? (
              <p className="text-[13px] leading-[1.5] font-thin text-graphite max-w-[680px]">
                {show.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-[15px] pt-1">
              {isPremium ? (
                <Button
                  variant="on-dark"
                  onClick={() =>
                    mutatePlayerAction({ action: 'play', contextUri: show.uri })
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
                    uri: show.uri,
                    currentlySaved: isSaved,
                    label: show.name,
                  })
                }
              >
                <Icon name="heart" size={14} filled={isSaved} />
                <span>{isSaved ? 'saved' : 'save show'}</span>
              </Button>

              <OpenInSpotifyLink url={show.spotifyUrl} surface="carbon" />
            </div>
          </div>
        </div>
      </section>

      {/* Episodes list */}
      <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[33px] flex flex-col gap-[22px]">
        <div className="border-b border-ink-black pb-2 flex items-baseline justify-between">
          <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">
            episodes
          </h2>
          <span className="mono-label text-graphite-ink">{episodes.length} SHOWN</span>
        </div>

        {episodes.length === 0 ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-b border-steel-gray">
            no episodes available.
          </p>
        ) : (
          <ul className="divide-y divide-steel-gray border-b border-steel-gray">
            {episodes.map((ep) => {
              const resumePos = ep.resumePoint?.resumePositionMs ?? 0;
              const pct =
                ep.durationMs > 0
                  ? Math.min(
                      100,
                      ep.resumePoint?.fullyPlayed
                        ? 100
                        : Math.round((resumePos / ep.durationMs) * 100)
                    )
                  : 0;

              return (
                <li
                  key={ep.id}
                  className="py-[15px] flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]"
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] leading-[1.5] font-light text-ink-black">
                        {ep.name}
                      </p>
                      {ep.explicit ? (
                        <span className="inline-flex items-center justify-center w-[13px] h-[13px] border border-ink-black text-[9px] leading-none font-light shrink-0">
                          E
                        </span>
                      ) : null}
                    </div>
                    {ep.description ? (
                      <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink line-clamp-2">
                        {ep.description}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <span className="mono-label text-graphite-ink">{ep.releaseDate}</span>
                      <div className="w-[160px] h-[1px] bg-steel-gray relative">
                        <div
                          className="absolute left-0 top-0 h-[1px] bg-ink-black"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="mono-label text-graphite-ink">
                        {ep.resumePoint?.fullyPlayed
                          ? 'PLAYED'
                          : resumePos > 0
                            ? `${formatDuration(resumePos)} / ${formatDuration(ep.durationMs)}`
                            : formatDuration(ep.durationMs)}
                      </span>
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
                            uris: [ep.uri],
                            positionMs: ep.resumePoint?.fullyPlayed ? 0 : resumePos,
                          })
                        }
                      >
                        <Icon name="play" size={12} filled />
                        <span>
                          {resumePos > 0 && !ep.resumePoint?.fullyPlayed ? 'resume' : 'play'}
                        </span>
                      </Button>
                    ) : null}
                    <OpenInSpotifyLink url={ep.spotifyUrl} compact />
                    <ItemActionMenu
                      itemType="episode"
                      id={ep.id}
                      name={ep.name}
                      uri={ep.uri}
                      spotifyUrl={ep.spotifyUrl}
                    />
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
