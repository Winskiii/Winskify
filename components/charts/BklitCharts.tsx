'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  MOOD_META,
  MOOD_ORDER,
  classifyGenreMood,
  formatGenreLabel,
} from '@/lib/enrichment/moods';
import { formatDuration } from '@/lib/query/format';
import type {
  EnrichedRecentPlayDto,
  GenreRankDto,
  HistoryCoverageDto,
  MoodCategory,
} from '@/lib/types/spotify-dto';

function formatMinutesCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatDateSpan(earliestIso: string | null, latestIso: string | null): string | null {
  if (!earliestIso || !latestIso) return null;
  const start = new Date(earliestIso);
  const end = new Date(latestIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
  const startStr = fmt(start);
  const endStr = fmt(end);
  return startStr === endStr ? startStr : `${startStr} – ${endStr}`;
}

// ============================================================================
// 1. Bklit-inspired Ring Chart (Mood Distribution Donut with Interactive Legend)
// ============================================================================

export interface MoodRingDatum {
  mood: MoodCategory;
  value: number;
  percent: number;
  durationMs?: number;
  topGenre: string | null;
}

export function MoodRingChart({
  data,
  totalLabel = 'TOP SONGS',
  rangeLabel,
  totalDurationMs,
}: {
  data: readonly MoodRingDatum[];
  totalLabel?: string;
  rangeLabel?: string;
  totalDurationMs?: number;
}) {
  const [activeMood, setActiveMood] = useState<MoodCategory | null>(null);
  const nonZero = data.filter((d) => d.value > 0);
  const total = nonZero.reduce((sum, d) => sum + d.value, 0);

  const radius = 70;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let offset = 0;
    return nonZero.map((d) => {
      const fraction = total > 0 ? d.value / total : 0;
      const length = Math.max(2, fraction * circumference - 3);
      const seg = {
        ...d,
        color: MOOD_META[d.mood].color,
        dashArray: `${length} ${Math.max(0, circumference - length)}`,
        dashOffset: -offset,
      };
      offset += fraction * circumference;
      return seg;
    });
  }, [nonZero, total, circumference]);

  const focused = activeMood
    ? nonZero.find((d) => d.mood === activeMood) ?? nonZero[0] ?? null
    : nonZero[0] ?? null;

  return (
    <div
      data-surface="carbon"
      className="rounded-[10px] bg-carbon border border-canvas-mist/12 p-[22px] text-canvas-mist flex flex-col gap-[18px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-canvas-mist/12 pb-3">
        <div>
          <p className="mono-label text-[11px] text-graphite">
            MOOD DISTRIBUTION{rangeLabel ? ` · ${rangeLabel.toUpperCase()}` : ''}
          </p>
          <h3 className="text-[16px] font-medium text-canvas-mist mt-0.5">
            emotional spectrum
          </h3>
        </div>
        <span className="mono-label text-[11px] text-amber">
          {total} {totalLabel}
          {totalDurationMs && totalDurationMs > 0
            ? ` · ${formatMinutesCompact(totalDurationMs)}`
            : ''}
        </span>
      </div>

      {nonZero.length === 0 ? (
        <p className="text-[13px] text-graphite py-6">not enough genre data yet for this range.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-[22px] items-center">
          {/* Animated Ring SVG */}
          <div className="relative w-[184px] h-[184px] mx-auto">
            <svg viewBox="0 0 184 184" className="w-full h-full -rotate-90">
              <circle
                cx="92"
                cy="92"
                r={radius}
                fill="none"
                stroke="rgba(246,248,247,0.08)"
                strokeWidth={strokeWidth}
              />
              {segments.map((seg) => {
                const isDimmed = activeMood !== null && activeMood !== seg.mood;
                const isHighlighted = activeMood === seg.mood;
                return (
                  <circle
                    key={seg.mood}
                    cx="92"
                    cy="92"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHighlighted ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.28 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setActiveMood(seg.mood)}
                    onMouseLeave={() => setActiveMood(null)}
                  />
                );
              })}
            </svg>

            {/* Center KPI */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
              {focused ? (
                <>
                  <span
                    className="mono-label text-[24px] font-medium leading-none"
                    style={{ color: MOOD_META[focused.mood].color }}
                  >
                    {focused.percent}%
                  </span>
                  <span className="text-[12px] font-medium text-canvas-mist mt-1 truncate max-w-[110px]">
                    {MOOD_META[focused.mood].shortLabel}
                  </span>
                  <span className="mono-label text-[10px] text-graphite mt-0.5">
                    {focused.value}
                    {focused.durationMs && focused.durationMs > 0
                      ? ` · ${formatMinutesCompact(focused.durationMs)}`
                      : ` ${totalLabel}`}
                  </span>
                </>
              ) : null}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="flex flex-col gap-2">
            {nonZero.map((d) => {
              const meta = MOOD_META[d.mood];
              const isSelected = activeMood === d.mood;
              return (
                <button
                  key={d.mood}
                  type="button"
                  onMouseEnter={() => setActiveMood(d.mood)}
                  onMouseLeave={() => setActiveMood(null)}
                  onFocus={() => setActiveMood(d.mood)}
                  onBlur={() => setActiveMood(null)}
                  className={[
                    'w-full text-left px-3 py-2 rounded-[6px] border transition-colors duration-[120ms] flex items-center justify-between gap-3 cursor-pointer',
                    isSelected
                      ? 'bg-carbon-elevated border-canvas-mist/25'
                      : 'bg-transparent border-transparent hover:bg-carbon-elevated/70',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-[10px] h-[10px] rounded-[2px] shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-canvas-mist truncate">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-graphite truncate">
                        {d.topGenre ? `led by ${d.topGenre}` : meta.shortLabel}
                        {d.durationMs && d.durationMs > 0
                          ? ` · ${d.value} songs · ${formatMinutesCompact(d.durationMs)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <span className="mono-label text-[12px] text-canvas-mist shrink-0">
                    {d.percent}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. Bklit-inspired 6-Axis Mood DNA Radar Chart
// ============================================================================

export function MoodRadarChart({
  topGenres,
  rangeLabel,
}: {
  topGenres: readonly GenreRankDto[];
  rangeLabel?: string;
}) {
  const [hoveredAxis, setHoveredAxis] = useState<MoodCategory | null>(null);

  const scores = useMemo(() => {
    const totals: Record<MoodCategory, number> = {
      energetic: 0,
      introspective: 0,
      soulful: 0,
      driven: 0,
      raw: 0,
      cinematic: 0,
    };
    for (const g of topGenres) {
      const m = classifyGenreMood(g.genre);
      totals[m] += g.weight;
    }
    const maxVal = Math.max(1, ...Object.values(totals));
    const sumVal = Object.values(totals).reduce((a, b) => a + b, 0);
    return MOOD_ORDER.map((mood) => ({
      mood,
      raw: totals[mood],
      normalized: totals[mood] / maxVal,
      share: sumVal > 0 ? Math.round((totals[mood] / sumVal) * 100) : 0,
    }));
  }, [topGenres]);

  const cx = 140;
  const cy = 128;
  const maxR = 86;

  const pointFor = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / MOOD_ORDER.length - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const polygonPoints = scores
    .map((s, idx) => {
      const pt = pointFor(idx, Math.max(0.1, s.normalized));
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const activeInfo = hoveredAxis ? scores.find((s) => s.mood === hoveredAxis) : null;

  return (
    <div
      data-surface="carbon"
      className="rounded-[10px] bg-carbon border border-canvas-mist/12 p-[22px] text-canvas-mist flex flex-col gap-[14px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-canvas-mist/12 pb-3">
        <div>
          <p className="mono-label text-[11px] text-graphite">
            LISTENING DNA{rangeLabel ? ` · ${rangeLabel.toUpperCase()}` : ''}
          </p>
          <h3 className="text-[16px] font-medium text-canvas-mist mt-0.5">
            mood radar profile
          </h3>
        </div>
        <span className="mono-label text-[11px] text-amber">
          {activeInfo
            ? `${MOOD_META[activeInfo.mood].shortLabel.toUpperCase()} · ${activeInfo.share}%`
            : '6 AXES'}
        </span>
      </div>

      <div className="w-full max-w-[290px] mx-auto">
        <svg viewBox="0 0 280 256" className="w-full h-auto">
          {[0.25, 0.5, 0.75, 1].map((level) => {
            const pts = MOOD_ORDER.map((_, idx) => {
              const p = pointFor(idx, level);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            }).join(' ');
            return (
              <polygon
                key={level}
                points={pts}
                fill="none"
                stroke="rgba(246,248,247,0.12)"
                strokeWidth="1"
              />
            );
          })}

          {MOOD_ORDER.map((mood, idx) => {
            const end = pointFor(idx, 1);
            return (
              <line
                key={mood}
                x1={cx}
                y1={cy}
                x2={end.x}
                y2={end.y}
                stroke="rgba(246,248,247,0.12)"
                strokeWidth="1"
              />
            );
          })}

          <polygon
            points={polygonPoints}
            fill="rgba(240,168,0,0.20)"
            stroke="#f0a800"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {scores.map((s, idx) => {
            const pt = pointFor(idx, Math.max(0.1, s.normalized));
            const labelPt = pointFor(idx, 1.24);
            const meta = MOOD_META[s.mood];
            const isHovered = hoveredAxis === s.mood;
            return (
              <g
                key={s.mood}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredAxis(s.mood)}
                onMouseLeave={() => setHoveredAxis(null)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6 : 4}
                  fill={meta.color}
                  stroke="#0f0e12"
                  strokeWidth="1.5"
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={isHovered ? '#f6f8f7' : '#a8a8b3'}
                  fontSize="10"
                  fontFamily="ui-monospace, monospace"
                >
                  {meta.shortLabel.toUpperCase()}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <p className="text-[12px] text-graphite text-center">
        {activeInfo
          ? MOOD_META[activeInfo.mood].description
          : 'Hover any axis to inspect its genre cluster and share.'}
      </p>
    </div>
  );
}

// ============================================================================
// 3. Bklit-inspired 24-Hour Stacked Mood Swing & Dominant Genre Timeline
// ============================================================================

interface HourBucket {
  hour: number;
  plays: EnrichedRecentPlayDto[];
  totalDurationMs: number;
  moodCounts: Record<MoodCategory, number>;
  dominantMood: MoodCategory | null;
  dominantGenre: string | null;
}

const DAYPARTS: ReadonlyArray<{
  label: string;
  rangeLabel: string;
  startHour: number;
  endHour: number;
}> = [
  { label: 'Late Night', rangeLabel: '00:00–05:59', startHour: 0, endHour: 5 },
  { label: 'Morning', rangeLabel: '06:00–11:59', startHour: 6, endHour: 11 },
  { label: 'Afternoon', rangeLabel: '12:00–17:59', startHour: 12, endHour: 17 },
  { label: 'Evening', rangeLabel: '18:00–23:59', startHour: 18, endHour: 23 },
];

function computeDominant(plays: readonly EnrichedRecentPlayDto[]): {
  dominantMood: MoodCategory | null;
  dominantGenre: string | null;
} {
  if (plays.length === 0) return { dominantMood: null, dominantGenre: null };
  const moodMap = new Map<MoodCategory, number>();
  const genreMap = new Map<string, number>();

  for (const p of plays) {
    moodMap.set(p.mood, (moodMap.get(p.mood) ?? 0) + 1);
    genreMap.set(p.genre, (genreMap.get(p.genre) ?? 0) + 1);
  }

  let dominantMood: MoodCategory | null = null;
  let maxM = 0;
  for (const [m, c] of moodMap.entries()) {
    if (c > maxM) {
      maxM = c;
      dominantMood = m;
    }
  }

  let dominantGenre: string | null = null;
  let maxG = 0;
  for (const [g, c] of genreMap.entries()) {
    if (c > maxG) {
      maxG = c;
      dominantGenre = g;
    }
  }

  return { dominantMood, dominantGenre };
}

export function HourlyMoodSwingChart({
  plays,
  coverage,
  rangeLabel,
  onPlayTrack,
}: {
  plays: readonly EnrichedRecentPlayDto[];
  coverage?: HistoryCoverageDto;
  rangeLabel?: string;
  onPlayTrack?: (uri: string) => void;
}) {
  const { buckets, maxHourPlays, busiestHour, daypartSummaries, totalDurationMs } = useMemo(() => {
    const arr: HourBucket[] = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      plays: [],
      totalDurationMs: 0,
      moodCounts: {
        energetic: 0,
        introspective: 0,
        soulful: 0,
        driven: 0,
        raw: 0,
        cinematic: 0,
      },
      dominantMood: null,
      dominantGenre: null,
    }));

    let sumMs = 0;
    for (const play of plays) {
      const dt = new Date(play.playedAt);
      if (Number.isNaN(dt.getTime())) continue;
      const h = dt.getHours();
      const bucket = arr[h];
      if (!bucket) continue;
      bucket.plays.push(play);
      const dur = Math.max(0, play.durationMs || 0);
      bucket.totalDurationMs += dur;
      sumMs += dur;
      bucket.moodCounts[play.mood] += 1;
    }

    let maxPlays = 0;
    let peakHour: number | null = null;
    for (const b of arr) {
      const dom = computeDominant(b.plays);
      b.dominantMood = dom.dominantMood;
      b.dominantGenre = dom.dominantGenre;
      if (b.plays.length > maxPlays) {
        maxPlays = b.plays.length;
        peakHour = b.hour;
      }
    }

    const dayparts = DAYPARTS.map((dp) => {
      const dpPlays: EnrichedRecentPlayDto[] = [];
      let dpDurationMs = 0;
      for (let h = dp.startHour; h <= dp.endHour; h += 1) {
        dpPlays.push(...(arr[h]?.plays ?? []));
        dpDurationMs += arr[h]?.totalDurationMs ?? 0;
      }
      const dom = computeDominant(dpPlays);
      return {
        ...dp,
        count: dpPlays.length,
        durationMs: dpDurationMs,
        dominantMood: dom.dominantMood,
        dominantGenre: dom.dominantGenre,
      };
    });

    return {
      buckets: arr,
      maxHourPlays: maxPlays,
      busiestHour: peakHour,
      daypartSummaries: dayparts,
      totalDurationMs: sumMs,
    };
  }, [plays]);

  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const inspectedHour = selectedHour ?? busiestHour;
  const activeBucket = inspectedHour !== null ? buckets[inspectedHour] ?? null : null;
  const dateSpan = formatDateSpan(
    coverage?.earliestPlayedAt ?? plays[plays.length - 1]?.playedAt ?? null,
    coverage?.latestPlayedAt ?? plays[0]?.playedAt ?? null
  );

  return (
    <div
      data-surface="carbon"
      className="rounded-[10px] bg-carbon border border-canvas-mist/12 p-[22px] text-canvas-mist flex flex-col gap-[18px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-canvas-mist/12 pb-3">
        <div>
          <p className="mono-label text-[11px] text-graphite">
            MOOD SWING TIMELINE · 24H LOCAL CLOCK
            {rangeLabel ? ` · ${rangeLabel.toUpperCase()}` : ''}
          </p>
          <h3 className="text-[18px] font-medium text-canvas-mist mt-0.5">
            dominant genre &amp; mood by hour of day
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-label text-[11px] px-2.5 py-1 rounded-[5px] bg-carbon-elevated border border-canvas-mist/12 text-amber">
            {plays.length} PLAYS · {formatMinutesCompact(totalDurationMs)}
          </span>
          {dateSpan ? (
            <span className="mono-label text-[10px] text-graphite">{dateSpan}</span>
          ) : null}
        </div>
      </div>

      {/* Transparent factual coverage notice when only Spotify's 50-play API window is present */}
      {coverage?.source === 'spotify_recent_50' ? (
        <div className="rounded-[6px] bg-carbon-elevated/80 border border-canvas-mist/10 px-3 py-2 text-[12px] text-graphite flex flex-wrap items-center justify-between gap-2">
          <span>
            Spotify API only exposes timestamps for your last 50 plays — hourly &amp; calendar
            totals reflect these {plays.length} real logged plays ({formatMinutesCompact(totalDurationMs)})
            and expand across 4 weeks / 6 months / 1 year as history archives in Supabase.
          </span>
        </div>
      ) : null}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3">
        {MOOD_ORDER.map((m) => (
          <span key={m} className="inline-flex items-center gap-1.5 text-[11px] text-graphite">
            <span
              className="w-[8px] h-[8px] rounded-[2px]"
              style={{ backgroundColor: MOOD_META[m].color }}
            />
            <span>{MOOD_META[m].shortLabel}</span>
          </span>
        ))}
      </div>

      {/* Stacked 24-hour Bar Chart */}
      <div className="flex flex-col gap-2">
        <div className="h-[168px] flex items-end gap-[5px] pt-2">
          {buckets.map((b) => {
            const totalH =
              maxHourPlays > 0 && b.plays.length > 0
                ? Math.max(16, Math.round((b.plays.length / maxHourPlays) * 100))
                : 4;
            const isSelected = inspectedHour === b.hour;

            return (
              <button
                key={b.hour}
                type="button"
                onClick={() => setSelectedHour(b.hour)}
                onMouseEnter={() => setSelectedHour(b.hour)}
                aria-label={`${String(b.hour).padStart(2, '0')}:00 — ${b.plays.length} plays`}
                className={[
                  'flex-1 h-full flex flex-col justify-end items-center group cursor-pointer rounded-t-[4px] px-[1px] transition-colors',
                  isSelected ? 'bg-canvas-mist/10' : 'hover:bg-canvas-mist/5',
                ].join(' ')}
              >
                <div
                  className="w-full flex flex-col-reverse overflow-hidden rounded-t-[3px] transition-all duration-200"
                  style={{ height: `${totalH}%` }}
                >
                  {b.plays.length === 0 ? (
                    <span className="w-full h-full bg-canvas-mist/12 block" />
                  ) : (
                    MOOD_ORDER.map((mood) => {
                      const count = b.moodCounts[mood];
                      if (count === 0) return null;
                      const segPct = (count / b.plays.length) * 100;
                      return (
                        <span
                          key={mood}
                          style={{
                            height: `${segPct}%`,
                            backgroundColor: MOOD_META[mood].color,
                          }}
                          className="w-full block"
                        />
                      );
                    })
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between mono-label text-[10px] text-graphite pt-2 border-t border-canvas-mist/12">
          <span>00:00</span>
          <span>04:00</span>
          <span>08:00</span>
          <span>12:00</span>
          <span>16:00</span>
          <span>20:00</span>
          <span>23:00</span>
        </div>
      </div>

      {/* Active Hour Inspector Card (shows ALL plays in this hour so count is 100% verifiable) */}
      {activeBucket ? (
        <div className="rounded-[8px] bg-carbon-elevated border border-canvas-mist/12 p-[16px] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="w-[10px] h-[10px] rounded-[2px]"
                style={{
                  backgroundColor: activeBucket.dominantMood
                    ? MOOD_META[activeBucket.dominantMood].color
                    : '#52525b',
                }}
              />
              <span className="mono-label text-canvas-mist font-medium">
                {String(activeBucket.hour).padStart(2, '0')}:00 –{' '}
                {String(activeBucket.hour).padStart(2, '0')}:59
              </span>
              <span className="mono-label text-[11px] text-graphite">
                · {activeBucket.plays.length} {activeBucket.plays.length === 1 ? 'PLAY' : 'PLAYS'}
                {activeBucket.totalDurationMs > 0
                  ? ` · ${formatMinutesCompact(activeBucket.totalDurationMs)}`
                  : ''}
              </span>
            </div>

            {activeBucket.dominantMood && activeBucket.dominantGenre ? (
              <div className="flex items-center gap-2">
                <span className="mono-label text-[11px] px-2 py-0.5 rounded-[4px] bg-canvas-mist/10 text-canvas-mist">
                  {activeBucket.dominantGenre}
                </span>
                <span
                  className="mono-label text-[11px] px-2 py-0.5 rounded-[4px] text-carbon font-medium"
                  style={{ backgroundColor: MOOD_META[activeBucket.dominantMood].color }}
                >
                  {MOOD_META[activeBucket.dominantMood].shortLabel}
                </span>
              </div>
            ) : (
              <span className="mono-label text-[11px] text-graphite">QUIET HOUR</span>
            )}
          </div>

          {activeBucket.plays.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-canvas-mist/10 max-h-[260px] overflow-y-auto wjs-scroll-dark pr-1">
              {activeBucket.plays.map((p, i) => {
                const timeStr = new Date(p.playedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                });
                return (
                  <div
                    key={`${p.playedAt}-${p.trackId}-${i}`}
                    className="flex items-center justify-between gap-2 text-[12px] py-1.5 px-2.5 rounded-[5px] bg-carbon/60"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="mono-label text-[10px] text-graphite shrink-0">
                        {timeStr}
                      </span>
                      <div className="min-w-0">
                        {onPlayTrack ? (
                          <button
                            type="button"
                            onClick={() => onPlayTrack(p.trackUri)}
                            className="block truncate text-left text-canvas-mist hover:text-amber hover:underline cursor-pointer"
                          >
                            {p.trackName}
                          </button>
                        ) : (
                          <p className="truncate text-canvas-mist">{p.trackName}</p>
                        )}
                        {p.artistId ? (
                          <Link
                            href={`/artist/${p.artistId}`}
                            className="block truncate text-[11px] text-graphite hover:text-canvas-mist hover:underline"
                          >
                            {p.artistName}
                          </Link>
                        ) : (
                          <p className="truncate text-[11px] text-graphite">{p.artistName}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.durationMs > 0 ? (
                        <span className="mono-label text-[10px] text-graphite">
                          {formatDuration(p.durationMs)}
                        </span>
                      ) : null}
                      <span
                        className="mono-label text-[10px] px-1.5 py-0.5 rounded-[3px]"
                        style={{
                          color: MOOD_META[p.mood].color,
                          backgroundColor: 'rgba(246,248,247,0.06)',
                        }}
                      >
                        {p.genre}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[12px] text-graphite">
              no plays recorded during this hour in the logged history.
            </p>
          )}
        </div>
      ) : null}

      {/* 4 Daypart Mood Swing Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {daypartSummaries.map((dp) => {
          const moodColor = dp.dominantMood ? MOOD_META[dp.dominantMood].color : '#52525b';
          return (
            <div
              key={dp.label}
              className="rounded-[8px] bg-carbon-elevated border border-canvas-mist/10 p-3 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between">
                <span className="mono-label text-[10px] text-graphite">{dp.rangeLabel}</span>
                <span
                  className="w-[7px] h-[7px] rounded-[2px]"
                  style={{ backgroundColor: moodColor }}
                />
              </div>
              <p className="text-[13px] font-medium text-canvas-mist">{dp.label}</p>
              {dp.dominantMood && dp.dominantGenre ? (
                <>
                  <p className="text-[12px] font-medium" style={{ color: moodColor }}>
                    {MOOD_META[dp.dominantMood].shortLabel} · {dp.dominantGenre}
                  </p>
                  <p className="mono-label text-[10px] text-graphite">
                    {dp.count} plays · {formatMinutesCompact(dp.durationMs)}
                  </p>
                </>
              ) : (
                <p className="text-[12px] text-graphite">no activity</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 4. Bklit-inspired Date & Month Area Trend + Chronological Mood Log
// ============================================================================

interface DateGroup {
  dateKey: string;
  monthKey: string;
  monthLabel: string;
  shortDate: string;
  fullDate: string;
  plays: EnrichedRecentPlayDto[];
  totalDurationMs: number;
  dominantMood: MoodCategory | null;
  dominantGenre: string | null;
}

export function DateMonthMoodAreaChart({
  plays,
  onPlayTrack,
}: {
  plays: readonly EnrichedRecentPlayDto[];
  onPlayTrack?: (uri: string) => void;
}) {
  const { months, dateGroups } = useMemo(() => {
    const byDate = new Map<string, DateGroup>();

    for (const play of plays) {
      const dt = new Date(play.playedAt);
      if (Number.isNaN(dt.getTime())) continue;

      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      const dateKey = `${y}-${m}-${d}`;
      const monthKey = `${y}-${m}`;

      let group = byDate.get(dateKey);
      if (!group) {
        group = {
          dateKey,
          monthKey,
          monthLabel: dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          shortDate: dt.toLocaleDateString('en-US', { day: '2-digit', month: 'short' }),
          fullDate: dt.toLocaleDateString('en-US', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          plays: [],
          totalDurationMs: 0,
          dominantMood: null,
          dominantGenre: null,
        };
        byDate.set(dateKey, group);
      }
      group.plays.push(play);
      group.totalDurationMs += Math.max(0, play.durationMs || 0);
    }

    const sortedDates = Array.from(byDate.values()).sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey)
    );
    for (const g of sortedDates) {
      const dom = computeDominant(g.plays);
      g.dominantMood = dom.dominantMood;
      g.dominantGenre = dom.dominantGenre;
    }

    const monthMap = new Map<string, { label: string; plays: number }>();
    for (const g of sortedDates) {
      const existing = monthMap.get(g.monthKey);
      if (existing) {
        existing.plays += g.plays.length;
      } else {
        monthMap.set(g.monthKey, { label: g.monthLabel, plays: g.plays.length });
      }
    }
    const monthList = Array.from(monthMap.entries()).map(([key, info]) => ({
      key,
      label: info.label,
      plays: info.plays,
    }));

    return { months: monthList, dateGroups: sortedDates };
  }, [plays]);

  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const visibleDates = useMemo(
    () =>
      selectedMonth === 'all'
        ? dateGroups
        : dateGroups.filter((g) => g.monthKey === selectedMonth),
    [dateGroups, selectedMonth]
  );

  const activeDate =
    (selectedDateKey ? visibleDates.find((g) => g.dateKey === selectedDateKey) : null) ??
    visibleDates[visibleDates.length - 1] ??
    null;

  const svgW = 640;
  const svgH = 150;
  const padX = 24;
  const padY = 18;
  const maxPlays = Math.max(1, ...visibleDates.map((d) => d.plays.length));

  const points = visibleDates.map((d, idx) => {
    const x =
      visibleDates.length <= 1
        ? svgW / 2
        : padX + (idx / (visibleDates.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - (d.plays.length / maxPlays) * (svgH - padY * 2 - 10);
    return { x, y, group: d };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${svgH - padY} L ${points[0]!.x.toFixed(1)} ${svgH - padY} Z`
      : '';

  return (
    <div
      data-surface="carbon"
      className="rounded-[10px] bg-carbon border border-canvas-mist/12 p-[22px] text-canvas-mist flex flex-col gap-[18px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-canvas-mist/12 pb-3">
        <div>
          <p className="mono-label text-[11px] text-graphite">
            CALENDAR MOOD LOG · DATE &amp; MONTH BREAKDOWN
          </p>
          <h3 className="text-[18px] font-medium text-canvas-mist mt-0.5">
            daily volume, listening time &amp; mood history
          </h3>
        </div>

        {/* Month filter pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedMonth('all');
              setSelectedDateKey(null);
            }}
            className={[
              'px-2.5 py-1 rounded-[5px] mono-label text-[11px] transition-colors cursor-pointer',
              selectedMonth === 'all'
                ? 'bg-amber text-carbon font-medium'
                : 'bg-carbon-elevated text-graphite hover:text-canvas-mist',
            ].join(' ')}
          >
            all ({dateGroups.length}d · {plays.length})
          </button>
          {months.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setSelectedMonth(m.key);
                setSelectedDateKey(null);
              }}
              className={[
                'px-2.5 py-1 rounded-[5px] mono-label text-[11px] transition-colors cursor-pointer',
                selectedMonth === m.key
                  ? 'bg-amber text-carbon font-medium'
                  : 'bg-carbon-elevated text-graphite hover:text-canvas-mist',
              ].join(' ')}
            >
              {m.label} ({m.plays})
            </button>
          ))}
        </div>
      </div>

      {visibleDates.length === 0 ? (
        <p className="text-[13px] text-graphite py-4">no logged listening history recorded.</p>
      ) : (
        <>
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[150px] min-w-[340px]">
              <defs>
                <linearGradient id="winskify-area-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f0a800" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#f0a800" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const gy = svgH - padY - frac * (svgH - padY * 2 - 10);
                return (
                  <line
                    key={frac}
                    x1={padX}
                    y1={gy}
                    x2={svgW - padX}
                    y2={gy}
                    stroke="rgba(246,248,247,0.08)"
                    strokeWidth="1"
                  />
                );
              })}

              {areaPath ? <path d={areaPath} fill="url(#winskify-area-fill)" /> : null}
              {linePath ? (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#f0a800"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              ) : null}

              {points.map((pt) => {
                const isSelected = activeDate?.dateKey === pt.group.dateKey;
                const dotColor = pt.group.dominantMood
                  ? MOOD_META[pt.group.dominantMood].color
                  : '#f0a800';
                return (
                  <g
                    key={pt.group.dateKey}
                    className="cursor-pointer"
                    onClick={() => setSelectedDateKey(pt.group.dateKey)}
                    onMouseEnter={() => setSelectedDateKey(pt.group.dateKey)}
                  >
                    {isSelected ? (
                      <line
                        x1={pt.x}
                        y1={padY}
                        x2={pt.x}
                        y2={svgH - padY}
                        stroke="rgba(246,248,247,0.22)"
                        strokeDasharray="3 3"
                      />
                    ) : null}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 6 : 4}
                      fill={dotColor}
                      stroke="#0f0e12"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Clickable Date Strip */}
          <div className="flex flex-wrap gap-2">
            {visibleDates.map((d) => {
              const isSelected = activeDate?.dateKey === d.dateKey;
              const dotColor = d.dominantMood ? MOOD_META[d.dominantMood].color : '#a8a8b3';
              return (
                <button
                  key={d.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(d.dateKey)}
                  className={[
                    'px-3 py-1.5 rounded-[6px] border text-left transition-colors flex items-center gap-2 cursor-pointer',
                    isSelected
                      ? 'bg-carbon-elevated border-amber text-canvas-mist'
                      : 'bg-carbon-elevated/40 border-canvas-mist/10 text-graphite hover:border-canvas-mist/25 hover:text-canvas-mist',
                  ].join(' ')}
                >
                  <span
                    className="w-[8px] h-[8px] rounded-[2px] shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span className="mono-label text-[11px]">{d.shortDate}</span>
                  <span className="text-[11px] opacity-80">
                    ({d.plays.length} · {formatMinutesCompact(d.totalDurationMs)})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Date Detailed Chronological Log */}
          {activeDate ? (
            <div className="rounded-[8px] bg-carbon-elevated border border-canvas-mist/12 p-[16px] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-canvas-mist/10">
                <div>
                  <p className="mono-label text-canvas-mist font-medium">{activeDate.fullDate}</p>
                  <p className="text-[12px] text-graphite mt-0.5">
                    {activeDate.plays.length} plays ·{' '}
                    {formatMinutesCompact(activeDate.totalDurationMs)} listened · dominated by{' '}
                    <span className="text-canvas-mist">
                      {activeDate.dominantGenre ?? 'Mixed'}
                    </span>
                    {activeDate.dominantMood ? (
                      <>
                        {' '}
                        (
                        <span style={{ color: MOOD_META[activeDate.dominantMood].color }}>
                          {MOOD_META[activeDate.dominantMood].label}
                        </span>
                        )
                      </>
                    ) : null}
                  </p>
                </div>
              </div>

              <div className="max-h-[260px] overflow-y-auto wjs-scroll-dark divide-y divide-canvas-mist/8 pr-1">
                {activeDate.plays.map((p, idx) => {
                  const timeStr = new Date(p.playedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  });
                  const moodMeta = MOOD_META[p.mood];
                  return (
                    <div
                      key={`${p.playedAt}-${p.trackId}-${idx}`}
                      className="py-2 flex items-center justify-between gap-3 text-[12px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="mono-label text-[11px] text-graphite w-[42px] shrink-0">
                          {timeStr}
                        </span>
                        <div className="min-w-0">
                          {onPlayTrack ? (
                            <button
                              type="button"
                              onClick={() => onPlayTrack(p.trackUri)}
                              className="block truncate text-left text-[13px] font-medium text-canvas-mist hover:text-amber hover:underline cursor-pointer"
                            >
                              {p.trackName}
                            </button>
                          ) : (
                            <p className="truncate text-[13px] font-medium text-canvas-mist">
                              {p.trackName}
                            </p>
                          )}
                          {p.artistId ? (
                            <Link
                              href={`/artist/${p.artistId}`}
                              className="block truncate text-[12px] text-graphite hover:text-canvas-mist hover:underline"
                            >
                              {p.artistName}
                            </Link>
                          ) : (
                            <p className="truncate text-[12px] text-graphite">{p.artistName}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {p.durationMs > 0 ? (
                          <span className="mono-label text-[10px] text-graphite hidden sm:inline">
                            {formatDuration(p.durationMs)}
                          </span>
                        ) : null}
                        <span className="mono-label text-[10px] px-2 py-0.5 rounded-[4px] bg-canvas-mist/8 text-canvas-mist">
                          {formatGenreLabel(p.genre)}
                        </span>
                        <span
                          className="mono-label text-[10px] px-2 py-0.5 rounded-[4px] text-carbon font-medium hidden sm:inline-block"
                          style={{ backgroundColor: moodMeta.color }}
                        >
                          {moodMeta.shortLabel}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
