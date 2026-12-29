'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';

export interface ScrollToTopButtonProps {
  /** Raises button above the fixed 84px TransportBar on authenticated routes. */
  aboveTransportBar?: boolean;
}

/**
 * Compact industrial "top" button that appears after scrolling down
 * and smoothly returns to the top of the page.
 */
export function ScrollToTopButton({ aboveTransportBar = true }: ScrollToTopButtonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 240);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  const handleScrollTop = () => {
    const reduceMotion =
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={handleScrollTop}
      aria-label="scroll to top"
      className={[
        'fixed right-[15px] md:right-[33px] z-30 inline-flex items-center gap-1.5 px-3 h-[34px] rounded-[6px] bg-surface-white text-ink-black border border-steel-gray shadow-[0_8px_24px_rgba(15,14,18,0.14)] hover:bg-carbon hover:text-canvas-mist hover:border-amber transition-colors duration-[120ms] ease-linear cursor-pointer',
        aboveTransportBar ? 'bottom-[98px]' : 'bottom-[22px]',
      ].join(' ')}
    >
      <Icon name="arrow-up" size={14} />
      <span className="mono-label text-[11px]">top</span>
    </button>
  );
}
