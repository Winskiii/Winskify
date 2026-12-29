'use client';

export interface SkeletonProps {
  className?: string;
  surface?: 'canvas' | 'carbon';
}

/**
 * Hairline flat skeleton box — opacity pulse ONLY (1 -> 0.6 over 1.2s, zero gradients,
 * disabled automatically under prefers-reduced-motion or data-reduce-motion="true").
 */
export function Skeleton({ className = '', surface = 'canvas' }: SkeletonProps) {
  const colorClasses =
    surface === 'carbon'
      ? 'bg-graphite/20 border border-graphite/30'
      : 'bg-steel-gray/70 border border-steel-gray';

  return (
    <div
      aria-hidden="true"
      className={`skeleton-pulse ${colorClasses} ${className}`.trim()}
    />
  );
}

export function SkeletonGridCard() {
  return (
    <div className="flex flex-col" aria-hidden="true">
      <Skeleton className="w-full aspect-square" />
      <div className="pt-[15px] flex flex-col gap-1.5">
        <Skeleton className="h-[14px] w-3/4" />
        <Skeleton className="h-[13px] w-1/2" />
      </div>
    </div>
  );
}

export function SkeletonTrackRow() {
  return (
    <div
      className="h-[48px] border-b border-steel-gray flex items-center gap-[15px] px-1"
      aria-hidden="true"
    >
      <Skeleton className="w-[24px] h-[13px] shrink-0" />
      <Skeleton className="w-[40px] h-[40px] shrink-0" />
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <Skeleton className="h-[13px] w-2/5" />
        <Skeleton className="h-[12px] w-1/4" />
      </div>
      <Skeleton className="hidden sm:block h-[13px] w-1/5" />
      <Skeleton className="h-[13px] w-[36px] shrink-0" />
    </div>
  );
}
