'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/Icon';

interface NavEntry {
  href: string;
  label: string;
  icon: IconName;
  matchPrefixes: string[];
}

const NAV_ENTRIES: readonly NavEntry[] = [
  { href: '/dashboard', label: 'home', icon: 'home', matchPrefixes: ['/dashboard'] },
  { href: '/stats', label: 'stats', icon: 'stats', matchPrefixes: ['/stats'] },
  { href: '/recent', label: 'recent', icon: 'recent', matchPrefixes: ['/recent'] },
  { href: '/library', label: 'library', icon: 'library', matchPrefixes: ['/library'] },
  {
    href: '/playlists',
    label: 'playlists',
    icon: 'playlists',
    matchPrefixes: ['/playlists'],
  },
  {
    href: '/search',
    label: 'search',
    icon: 'search',
    matchPrefixes: ['/search', '/album', '/artist', '/show', '/audiobook'],
  },
  { href: '/settings', label: 'settings', icon: 'settings', matchPrefixes: ['/settings'] },
];

export interface TopNavProps {
  variant?: 'app' | 'public';
  wordmarkHref?: string;
  rightSlot?: ReactNode;
}

/**
 * Non-sticky 66px top navigation bar on Canvas Mist with 1px Steel Gray bottom border.
 * Desktop: 20×20 hairline icons stacked above 13px lowercase labels, 15px gaps.
 * Small screens (<640px): primary icons only (with aria-label) + square "more" overflow menu.
 */
export function TopNav({ variant = 'app', wordmarkHref, rightSlot }: TopNavProps) {
  const pathname = usePathname() ?? '';
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const resolvedWordmarkHref = wordmarkHref ?? (variant === 'app' ? '/dashboard' : '/');
  const mobilePrimary = NAV_ENTRIES.slice(0, 4);
  const mobileOverflow = NAV_ENTRIES.slice(4);

  return (
    <header className="w-full h-[66px] bg-canvas-mist border-b border-steel-gray">
      <div className="max-w-[1200px] mx-auto h-full px-[15px] md:px-[33px] lg:px-[66px] flex items-center justify-between gap-[15px]">
        <Link
          href={resolvedWordmarkHref}
          className="inline-flex items-center gap-2.5 text-[18px] sm:text-[21px] leading-[1.15] font-medium text-ink-black tracking-[-0.02em] shrink-0 whitespace-nowrap"
        >
          <span className="inline-block w-[8px] h-[8px] bg-amber shrink-0" aria-hidden="true" />
          <span>wjs / spotify</span>
        </Link>

        {variant === 'public' ? (
          rightSlot ? <div className="flex items-center gap-[15px]">{rightSlot}</div> : null
        ) : (
          <>
            {/* Desktop / tablet navigation */}
            <nav aria-label="primary" className="hidden sm:flex items-center gap-[15px]">
              {NAV_ENTRIES.map((entry) => {
                const isActive = entry.matchPrefixes.some(
                  (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
                );
                return (
                  <Link
                    key={entry.href}
                    href={entry.href}
                    aria-current={isActive ? 'page' : undefined}
                    className="group flex flex-col items-center justify-center gap-0.5 min-w-[36px] min-h-[44px] text-ink-black transition-opacity duration-[120ms] ease-linear hover:opacity-75"
                  >
                    <Icon name={entry.icon} size={20} />
                    <span
                      className={[
                        'text-[13px] leading-[1.5]',
                        isActive
                          ? 'font-light underline decoration-ink-black decoration-1 underline-offset-4'
                          : 'font-thin',
                      ].join(' ')}
                    >
                      {entry.label}
                    </span>
                  </Link>
                );
              })}
            </nav>

            {/* Mobile (<640px) icon-only bar + square "more" menu */}
            <nav aria-label="primary mobile" className="flex sm:hidden items-center gap-2">
              {mobilePrimary.map((entry) => {
                const isActive = entry.matchPrefixes.some(
                  (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
                );
                return (
                  <Link
                    key={entry.href}
                    href={entry.href}
                    aria-label={entry.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'inline-flex items-center justify-center min-w-[33px] min-h-[33px] text-ink-black',
                      isActive ? 'border-b border-ink-black' : '',
                    ].join(' ')}
                  >
                    <Icon name={entry.icon} size={20} />
                  </Link>
                );
              })}

              <div ref={moreRef} className="relative">
                <button
                  type="button"
                  aria-label="more navigation"
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  onClick={() => setMoreOpen((prev) => !prev)}
                  className="inline-flex items-center justify-center min-w-[33px] min-h-[33px] border border-steel-gray text-ink-black cursor-pointer"
                >
                  <Icon name="more" size={18} />
                </button>
                {moreOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-[40px] z-40 w-[180px] bg-surface-white border border-ink-black py-1"
                  >
                    {mobileOverflow.map((entry) => {
                      const isActive = entry.matchPrefixes.some(
                        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
                      );
                      return (
                        <Link
                          key={entry.href}
                          href={entry.href}
                          role="menuitem"
                          onClick={() => setMoreOpen(false)}
                          className={[
                            'flex items-center gap-3 px-[15px] py-2 text-[13px] leading-[1.5] text-ink-black hover:bg-canvas-mist',
                            isActive ? 'font-light border-l-2 border-ink-black' : 'font-thin',
                          ].join(' ')}
                        >
                          <Icon name={entry.icon} size={18} />
                          <span>{entry.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </nav>
          </>
        )}
      </div>
    </header>
  );
}
