'use client';

import { formatRank } from '@/lib/query/format';
import type { SnapshotDeltaDto } from '@/lib/types/spotify-dto';

export interface RankLabelProps {
  rank: number;
  delta?: SnapshotDeltaDto | null;
  surface?: 'canvas' | 'carbon';
  className?: string;
}

/**
 * Engraved tabular-numeral rank ("01") paired with optional snapshot movement delta
 * ("↑3", "↓2", "NEW", "—").
 */
export function RankLabel({
  rank,
  delta,
  surface = 'canvas',
  className = '',
}: RankLabelProps) {
  const isDark = surface === 'carbon';
  const primaryColor = isDark ? 'text-canvas-mist' : 'text-ink-black';
  const mutedColor = isDark ? 'text-graphite' : 'text-graphite-ink';

  let deltaText: string | null = null;
  let deltaLabel: string | undefined;

  if (delta) {
    if (delta.isNew) {
      deltaText = 'NEW';
      deltaLabel = 'new entry';
    } else if (delta.delta !== null && delta.delta > 0) {
      deltaText = `↑${delta.delta}`;
      deltaLabel = `up ${delta.delta} ranks`;
    } else if (delta.delta !== null && delta.delta < 0) {
      deltaText = `↓${Math.abs(delta.delta)}`;
      deltaLabel = `down ${Math.abs(delta.delta)} ranks`;
    } else {
      deltaText = '—';
      deltaLabel = 'unchanged rank';
    }
  }

  return (
    <div className={`inline-flex items-center gap-2 ${className}`.trim()}>
      <span className={`mono-label ${primaryColor}`}>{formatRank(rank)}</span>
      {deltaText ? (
        <span className={`mono-label ${mutedColor}`} aria-label={deltaLabel}>
          {deltaText}
        </span>
      ) : null}
    </div>
  );
}
