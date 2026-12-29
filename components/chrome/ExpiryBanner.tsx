'use client';

import { useState } from 'react';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import { Button } from '@/components/ui/Button';

export interface ExpiryBannerProps {
  expiresAt?: string | null;
  expiringSoon?: boolean;
  className?: string;
}

/**
 * Displayed when the Spotify refresh token is approaching its 180-day expiry (>173 days).
 */
export function ExpiryBanner({
  expiresAt,
  expiringSoon = false,
  className = '',
}: ExpiryBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (!expiringSoon || dismissed) {
    return null;
  }

  const formattedDate = expiresAt
    ? new Date(expiresAt)
        .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        .toLowerCase()
    : null;

  const message = formattedDate
    ? `your spotify refresh token expires on ${formattedDate}. reconnect now to keep uninterrupted access.`
    : 'your spotify refresh token expires soon. reconnect now to keep uninterrupted access.';

  return (
    <div className={`max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] pt-[15px] ${className}`.trim()}>
      <WarningNotice
        message={message}
        actions={
          <>
            <Button variant="text" size="sm" onClick={() => setDismissed(true)}>
              dismiss
            </Button>
            <a
              href="/api/auth/login"
              className="inline-flex items-center justify-center px-3 py-1.5 min-h-[28px] bg-ink-black text-canvas-mist text-[13px] leading-[1.5] font-light hover:bg-carbon"
            >
              reconnect now
            </a>
          </>
        }
      />
    </div>
  );
}
