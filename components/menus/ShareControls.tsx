'use client';

import { useState } from 'react';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { TIME_RANGE_OPTIONS } from '@/lib/query/format';
import { useToast } from '@/lib/query/useToast';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { Icon } from '@/components/ui/Icon';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PublicShareConfigDto, TimeRange } from '@/lib/types/spotify-dto';

export interface ShareControlsProps {
  initialConfig: PublicShareConfigDto;
  onChange?: (next: PublicShareConfigDto) => void;
  /** Disable network mutations when rendered inside /dev/kitchen-sink. */
  previewMode?: boolean;
}

/**
 * Owner controls in /settings for configuring the read-only public listening display (/share/[token]).
 */
export function ShareControls({
  initialConfig,
  onChange,
  previewMode = false,
}: ShareControlsProps) {
  const { showToast } = useToast();
  const [config, setConfig] = useState<PublicShareConfigDto>(initialConfig);
  const [headlineDraft, setHeadlineDraft] = useState(initialConfig.headline ?? '');
  const [saving, setSaving] = useState(false);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sharePath = `/share/${config.shareToken}`;
  const fullShareUrl =
    config.shareUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}${sharePath}` : sharePath);

  const patchShare = async (patch: Partial<PublicShareConfigDto>, successToast?: string) => {
    setError(null);
    if (previewMode) {
      const next = { ...config, ...patch };
      setConfig(next);
      onChange?.(next);
      if (successToast) showToast(successToast);
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<PublicShareConfigDto>('/api/account/share', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setConfig(updated);
      setHeadlineDraft(updated.headline ?? '');
      onChange?.(updated);
      if (successToast) showToast(successToast);
    } catch (err) {
      const msg = humanizeApiError(err);
      setError(msg);
      showToast({ message: msg, variant: 'warning' });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      showToast('copied share url');
    } catch {
      showToast({ message: 'could not copy link to clipboard.', variant: 'warning' });
    }
  };

  const handleRotateToken = async () => {
    setError(null);
    if (previewMode) {
      setRotateConfirmOpen(false);
      showToast('share link rotated');
      return;
    }

    setRotating(true);
    try {
      const updated = await apiFetch<PublicShareConfigDto>('/api/account/share/rotate', {
        method: 'POST',
      });
      setConfig(updated);
      onChange?.(updated);
      setRotateConfirmOpen(false);
      showToast('share link rotated');
    } catch (err) {
      const msg = humanizeApiError(err);
      setError(msg);
      showToast({ message: msg, variant: 'warning' });
    } finally {
      setRotating(false);
    }
  };

  const handleSaveHeadline = () => {
    const trimmed = headlineDraft.trim();
    void patchShare({ headline: trimmed.length > 0 ? trimmed : null }, 'headline updated');
  };

  const handleTimeRangeChange = (range: TimeRange) => {
    void patchShare({ defaultTimeRange: range }, 'default range updated');
  };

  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-col gap-2">
        <Checkbox
          label="enable public listening display"
          description="creates an unlisted read-only catalogue page at /share/[token]. never exposes email, country, device names, or private playlists."
          checked={config.enabled}
          disabled={saving}
          onChange={(e) =>
            void patchShare(
              { enabled: e.target.checked },
              e.target.checked ? 'public display enabled' : 'public display disabled'
            )
          }
        />
      </div>

      {error ? <WarningNotice message={error} /> : null}

      {/* Share URL bar */}
      <div className="border-t border-steel-gray pt-[15px] flex flex-col gap-3">
        <p className="mono-label text-graphite-ink">PUBLIC URL</p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-[15px]">
          <code className="flex-1 min-w-0 truncate border-b border-ink-black py-1.5 text-[13px] leading-[1.5] font-thin text-ink-black">
            {fullShareUrl}
          </code>
          <div className="flex flex-wrap items-center gap-[15px] shrink-0">
            <Button variant="secondary" size="sm" onClick={() => void handleCopyUrl()}>
              <Icon name="copy" size={14} />
              <span>copy url</span>
            </Button>
            <Button
              variant="text"
              size="sm"
              disabled={saving || rotating}
              onClick={() => setRotateConfirmOpen(true)}
            >
              rotate link
            </Button>
            <a
              href={sharePath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] leading-[1.5] font-thin text-link hover:underline underline-offset-4 min-h-[24px]"
            >
              <span>preview public display</span>
              <Icon name="external" size={14} />
            </a>
          </div>
        </div>
      </div>

      {/* Optional headline */}
      <div className="border-t border-steel-gray pt-[15px] flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-[15px]">
          <Input
            label="headline (optional)"
            placeholder="e.g. winston's listening catalogue"
            maxLength={120}
            value={headlineDraft}
            disabled={saving}
            onChange={(e) => setHeadlineDraft(e.target.value)}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={saving || headlineDraft.trim() === (config.headline ?? '')}
            onClick={handleSaveHeadline}
            className="shrink-0"
          >
            save headline
          </Button>
        </div>
      </div>

      {/* Visible sections */}
      <div className="border-t border-steel-gray pt-[15px] flex flex-col gap-2">
        <p className="mono-label text-graphite-ink mb-1">VISIBLE SECTIONS</p>
        <Checkbox
          label="now playing"
          description="live track status without device name"
          checked={config.showNowPlaying}
          disabled={saving}
          onChange={(e) => void patchShare({ showNowPlaying: e.target.checked })}
        />
        <Checkbox
          label="recently played"
          description="ruled listening log with day dividers"
          checked={config.showRecent}
          disabled={saving}
          onChange={(e) => void patchShare({ showRecent: e.target.checked })}
        />
        <Checkbox
          label="top tracks"
          description="ranked track catalogue with time range toggle"
          checked={config.showTopTracks}
          disabled={saving}
          onChange={(e) => void patchShare({ showTopTracks: e.target.checked })}
        />
        <Checkbox
          label="top artists"
          description="ranked artist catalogue with time range toggle"
          checked={config.showTopArtists}
          disabled={saving}
          onChange={(e) => void patchShare({ showTopArtists: e.target.checked })}
        />
        <Checkbox
          label="public playlists"
          description="only playlists marked public on spotify"
          checked={config.showPlaylists}
          disabled={saving}
          onChange={(e) => void patchShare({ showPlaylists: e.target.checked })}
        />
      </div>

      {/* Default time range */}
      <div className="border-t border-steel-gray pt-[15px] flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]">
        <div>
          <p className="text-[13px] leading-[1.5] font-light text-ink-black">
            default stats range
          </p>
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
            initial time range shown to visitors.
          </p>
        </div>
        <Segmented
          ariaLabel="default public display time range"
          options={TIME_RANGE_OPTIONS}
          value={config.defaultTimeRange}
          onChange={handleTimeRangeChange}
        />
      </div>

      {/* Confirm rotate token modal */}
      <Modal
        open={rotateConfirmOpen}
        onClose={() => setRotateConfirmOpen(false)}
        title="rotate share link"
        maxWidthClassName="max-w-[440px]"
      >
        <div className="flex flex-col gap-[15px]">
          <WarningNotice
            message="rotating generates a new token and immediately invalidates the current /share link."
          />
          <div className="flex items-center justify-end gap-[15px] pt-2">
            <Button
              variant="text"
              onClick={() => setRotateConfirmOpen(false)}
              disabled={rotating}
            >
              cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleRotateToken()}
              disabled={rotating}
            >
              {rotating ? 'rotating…' : 'rotate link'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
