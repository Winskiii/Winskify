'use client';

import { Children, type ReactNode } from 'react';
import Link from 'next/link';
import { SkeletonGridCard } from '@/components/ui/Skeleton';

export interface CatalogGridProps {
  title?: string;
  seeAllHref?: string;
  seeAllLabel?: string;
  headerRight?: ReactNode;
  columns?: 2 | 3 | 6;
  loading?: boolean;
  skeletonCount?: number;
  emptyMessage?: string;
  children?: ReactNode;
  className?: string;
}

const COLUMN_GRID_CLASSES: Record<2 | 3 | 6, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 md:grid-cols-3',
  6: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6',
};

/**
 * Ruled product catalogue grid with 22px gutters and 1px Steel Gray vertical column dividers.
 */
export function CatalogGrid({
  title,
  seeAllHref,
  seeAllLabel = 'see all →',
  headerRight,
  columns = 3,
  loading = false,
  skeletonCount = 6,
  emptyMessage = 'nothing to display.',
  children,
  className = '',
}: CatalogGridProps) {
  const items = Children.toArray(children);

  return (
    <section className={`w-full ${className}`.trim()}>
      {title || seeAllHref || headerRight ? (
        <div className="flex items-baseline justify-between gap-[15px] border-b border-ink-black pb-2 mb-[22px]">
          {title ? (
            <h2 className="text-[19px] leading-[1.15] font-light text-ink-black">{title}</h2>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-[15px] shrink-0">
            {headerRight}
            {seeAllHref ? (
              <Link
                href={seeAllHref}
                className="text-[13px] leading-[1.5] font-thin text-link hover:underline underline-offset-4"
              >
                {seeAllLabel}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className={`grid ${COLUMN_GRID_CLASSES[columns]} gap-x-[22px] gap-y-[33px]`}>
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="border-r border-steel-gray pr-[22px] last:border-r-0"
            >
              <SkeletonGridCard />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink py-[22px] border-b border-steel-gray">
          {emptyMessage}
        </p>
      ) : (
        <div className={`grid ${COLUMN_GRID_CLASSES[columns]} gap-x-[22px] gap-y-[33px]`}>
          {items.map((child, idx) => (
            <div
              key={idx}
              className="min-w-0 border-r border-steel-gray pr-[11px] sm:pr-[22px] last:border-r-0"
            >
              {child}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
