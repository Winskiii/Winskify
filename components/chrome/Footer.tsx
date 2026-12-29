'use client';

import Link from 'next/link';
import { SpotifyAttribution } from '@/components/chrome/SpotifyAttribution';

export interface FooterProps {
  /** Adds bottom clearance for the fixed 66px TransportBar on authenticated routes. */
  withTransportBar?: boolean;
  githubUrl?: string;
}

/**
 * Full-bleed Carbon footer block with reversed type and monochrome white Spotify attribution.
 */
export function Footer({
  withTransportBar = false,
  githubUrl = 'https://github.com/Winskiii/Spotify',
}: FooterProps) {
  return (
    <footer
      data-surface="carbon"
      className={`w-full bg-carbon text-canvas-mist py-[33px] ${
        withTransportBar ? 'pb-[117px]' : ''
      }`.trim()}
    >
      <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]">
        <nav
          aria-label="footer"
          className="flex flex-wrap items-center gap-x-[15px] gap-y-2 text-[13px] leading-[1.5] font-thin text-canvas-mist"
        >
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
