'use client';

import Image from 'next/image';
import Link from 'next/link';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';

export interface FooterProps {
  /** Adds bottom margin to clear the fixed 84px TransportBar without inflating footer height. */
  withTransportBar?: boolean;
  githubUrl?: string;
}

/**
 * Compact full-bleed Carbon footer strip with reversed type and official white Spotify logo.
 */
export function Footer({
  withTransportBar = false,
  githubUrl = 'https://github.com/Winskiii/Winskify',
}: FooterProps) {
  return (
    <footer
      data-surface="carbon"
      className={`w-full bg-carbon text-canvas-mist py-[14px] border-t border-canvas-mist/15 ${
        withTransportBar ? 'mb-[84px]' : ''
      }`.trim()}
    >
      <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] flex flex-col sm:flex-row sm:items-center justify-between gap-[10px]">
        <nav
          aria-label="footer"
          className="flex flex-wrap items-center gap-x-[15px] gap-y-1 text-[12px] leading-[1.4] font-normal text-canvas-mist"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-canvas-mist">
            <Image
              src="/brand/winskify-logo.png"
              alt=""
              width={16}
              height={16}
              unoptimized
              aria-hidden="true"
              className="w-[16px] h-[16px] shrink-0"
            />
            <span>Winskify</span>
          </span>
          <span aria-hidden="true" className="text-graphite">
            ·
          </span>
          <Link href="/settings" className="hover:underline underline-offset-4">
            privacy
          </Link>
          <span aria-hidden="true" className="text-graphite">
            ·
          </span>
          <a
            href="https://www.spotify.com/account/apps/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline underline-offset-4"
          >
            spotify account access
          </a>
          <span aria-hidden="true" className="text-graphite">
            ·
          </span>
          <a
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline underline-offset-4"
          >
            github
          </a>
        </nav>

        <SpotifyAttribution surface="carbon" showText />
      </div>
    </footer>
  );
}
