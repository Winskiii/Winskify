'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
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
 * Tactile industrial hover states: surface highlight, amber icon tint & micro-lift, and bottom bar.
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
          className="group inline-flex items-center gap-2.5 text-[19px] sm:text-[22px] leading-[1.15] font-medium text-ink-black tracking-[-0.02em] shrink-0 whitespace-nowrap transition-opacity duration-[120ms] ease-linear hover:opacity-85"
        >
          <Image
            src="/brand/winskify-logo.png"
            alt=""
            width={26}
            height={26}
            unoptimized
            priority
            aria-hidden="true"
            className="w-[26px] h-[26px] shrink-0 transition-transform duration-[150ms] ease-out group-hover:scale-110"
          />
          <span>Winskify</span>
        </Link>

        {variant === 'public' ? (
          rightSlot ? <div className="flex items-center gap-[15px]">{rightSlot}</div> : null
        ) : (
          <>
            {/* Desktop / tablet navigation with crisp hover feedback */}
            <nav aria-label="primary" className="hidden sm:flex items-stretch h-full gap-1">
              {NAV_ENTRIES.map((entry) => {
                const isActive = entry.matchPrefixes.some(
                  (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
                );
                return (
                  <Link
                    key={entry.href}
                    href={entry.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'group relative flex flex-col items-center justify-center gap-1 min-w-[58px] px-2.5 h-full text-ink-black border-b-2 transition-colors duration-[120ms] ease-linear',
                      isActive
                        ? 'border-b-ink-black bg-surface-white'
                        : 'border-b-transparent hover:border-b-amber hover:bg-surface-white',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'inline-flex items-center justify-center transition-all duration-[120ms] ease-linear group-hover:-translate-y-[1px]',
                        isActive
                          ? 'text-ink-black group-hover:text-amber'
                          : 'text-graphite-ink group-hover:text-ink-black',
                      ].join(' ')}
                    >
                      <Icon name={entry.icon} size={20} />
                    </span>
                    <span
                      className={[
                        'text-[12px] leading-[1.3] transition-colors duration-[120ms] ease-linear',
                        isActive
                          ? 'font-medium text-ink-black'
                          : 'font-normal text-graphite-ink group-hover:text-ink-black',
                      ].join(' ')}
                    >
                      {entry.label}
                    </span>
                  </Link>
                );
              })}
            </nav>

            {/* Mobile (<640px) icon-only bar + square "more" menu */}
            <nav aria-label="primary mobile" className="flex sm:hidden items-center gap-1.5">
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
                      'inline-flex items-center justify-center min-w-[36px] min-h-[36px] border-b-2 transition-colors duration-[120ms] ease-linear',
                      isActive
                        ? 'border-b-ink-black bg-surface-white text-ink-black'
                        : 'border-b-transparent text-graphite-ink hover:border-b-amber hover:bg-surface-white hover:text-ink-black',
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
                  className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-[6px] border border-steel-gray text-ink-black hover:border-ink-black hover:bg-surface-white transition-colors duration-[120ms] ease-linear cursor-pointer"
                >
                  <Icon name="more" size={18} />
                </button>
                {moreOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-[42px] z-40 w-[196px] rounded-[10px] bg-surface-white border border-steel-gray p-1.5 shadow-[0_16px_38px_rgba(15,14,18,0.16)] flex flex-col gap-0.5"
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
                            'flex items-center gap-3 px-3 py-2 rounded-[6px] text-[13px] leading-[1.5] text-ink-black hover:bg-canvas-mist transition-colors duration-[120ms] ease-linear',
                            isActive ? 'font-medium bg-canvas-mist' : 'font-normal',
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
