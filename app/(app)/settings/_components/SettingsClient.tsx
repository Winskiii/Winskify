'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { TIME_RANGE_OPTIONS, formatRelativeTime } from '@/lib/query/format';
import { useToast } from '@/lib/query/useToast';
import { useWebPlayer } from '@/components/player/WebPlayerProvider';
import { dispatchPreferencesUpdated } from '@/app/(app)/_components/AppShellClient';
import { ShareControls } from '@/components/menus/ShareControls';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { WarningNotice, WarningTriangle } from '@/components/ui/WarningTriangle';
import type {
  PublicShareConfigDto,
  SessionInfoDto,
  TimeRange,
  UserPreferencesDto,
  UserProfileDto,
} from '@/lib/types/spotify-dto';

export interface SettingsClientProps {
  profile: UserProfileDto;
  initialPreferences: UserPreferencesDto;
  initialSessions: SessionInfoDto[];
  initialShare: PublicShareConfigDto;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  return new Date(ts)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    .toLowerCase();
}

export function SettingsClient({
  profile,
  initialPreferences,
  initialSessions,
  initialShare,
}: SettingsClientProps) {
  const queryClient = useQueryClient();
  const { disconnectWebPlayer } = useWebPlayer();
  const { showToast } = useToast();

  const [prefs, setPrefs] = useState<UserPreferencesDto>(initialPreferences);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Turning off daily snapshots confirmation modal
  const [disableSnapshotsOpen, setDisableSnapshotsOpen] = useState(false);
  const [deleteExistingOnDisable, setDeleteExistingOnDisable] = useState(false);

  // Sessions state
  const [sessions, setSessions] = useState<SessionInfoDto[]>(initialSessions);
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Delete account modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const clearClientStateAndRedirectHome = () => {
    try {
      disconnectWebPlayer();
    } catch {
      // ignore
    }
    try {
      queryClient.clear();
    } catch {
      // ignore
    }
    try {
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    window.location.assign('/');
  };

  const applyHtmlPreferenceAttributes = (next: UserPreferencesDto) => {
    if (typeof document === 'undefined') return;
    if (next.legibilityMode) {
      document.documentElement.dataset.legible = 'true';
    } else {
      delete document.documentElement.dataset.legible;
    }
    if (next.reduceMotion) {
      document.documentElement.dataset.reduceMotion = 'true';
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
  };

  const patchPreferences = async (
    patch: Partial<UserPreferencesDto> & { deleteExistingSnapshots?: boolean },
    successMessage?: string
  ) => {
    setSavingPrefs(true);
    try {
      const updated = await apiFetch<UserPreferencesDto>('/api/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setPrefs(updated);
      applyHtmlPreferenceAttributes(updated);
      dispatchPreferencesUpdated(updated);
      if (successMessage) {
        showToast(successMessage);
      }
    } catch (err) {
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleToggleSnapshots = (checked: boolean) => {
    if (checked) {
      void patchPreferences({ snapshotsEnabled: true }, 'daily snapshots enabled');
    } else {
      setDeleteExistingOnDisable(false);
      setDisableSnapshotsOpen(true);
    }
  };

  const handleConfirmDisableSnapshots = async () => {
    await patchPreferences(
      {
        snapshotsEnabled: false,
        deleteExistingSnapshots: deleteExistingOnDisable,
      },
      deleteExistingOnDisable
        ? 'snapshots disabled and history deleted'
        : 'snapshots disabled'
    );
    setDisableSnapshotsOpen(false);
  };

  const handleRevokeSession = async (session: SessionInfoDto) => {
    setSessionBusyId(session.id);
    try {
      const res = await apiFetch<{ revokedCount: number; clearedCurrent: boolean }>(
        '/api/account/sessions',
        {
          method: 'DELETE',
          body: JSON.stringify({ sessionId: session.id }),
        }
      );
      if (res.clearedCurrent) {
        clearClientStateAndRedirectHome();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      showToast('session revoked');
    } catch (err) {
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleSignOutEverywhere = async () => {
    setSigningOut(true);
    try {
      await apiFetch('/api/account/sessions', {
        method: 'DELETE',
        body: JSON.stringify({ all: true }),
      });
      clearClientStateAndRedirectHome();
    } catch (err) {
      setSigningOut(false);
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    }
  };

  const handleSignOutCurrent = async () => {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      clearClientStateAndRedirectHome();
    } catch (err) {
      setSigningOut(false);
      showToast({ message: humanizeApiError(err), variant: 'warning' });
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toLowerCase() !== 'delete') return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await apiFetch('/api/account/delete', {
        method: 'POST',
        body: JSON.stringify({ confirmation: 'delete' }),
      });
      clearClientStateAndRedirectHome();
    } catch (err) {
      setDeleteError(humanizeApiError(err));
      setDeletingAccount(false);
    }
  };

  return (
    <div className="w-full max-w-[720px] mx-auto px-[15px] md:px-[33px] py-[33px] flex flex-col gap-[66px]">
      <div className="border-b border-ink-black pb-[15px]">
        <p className="mono-label text-graphite-ink mb-2">CONSOLE · CONFIGURATION</p>
        <h1 className="text-[40px] leading-[1.11] font-light text-ink-black">settings</h1>
      </div>

      {/* 1. Profile */}
      <section aria-label="profile" className="flex flex-col gap-[22px]">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">PROFILE</h2>
        <div className="flex items-start gap-[22px]">
          <div className="w-[72px] h-[72px] bg-surface-white border border-steel-gray shrink-0 overflow-hidden relative">
            {profile.avatarUrl ? (
              <Image
                src={profile.avatarUrl}
                alt={profile.displayName ?? profile.spotifyUserId}
                width={72}
                height={72}
                className="w-[72px] h-[72px] object-cover block"
              />
            ) : null}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-[22px] gap-y-3 flex-1 min-w-0">
            <div>
              <dt className="mono-label text-graphite-ink">DISPLAY NAME</dt>
              <dd className="text-[13px] leading-[1.5] font-light text-ink-black truncate">
                {profile.displayName ?? profile.spotifyUserId}
              </dd>
            </div>
            <div>
              <dt className="mono-label text-graphite-ink">EMAIL</dt>
              <dd className="text-[13px] leading-[1.5] font-thin text-ink-black truncate">
                {profile.email ?? 'omitted by spotify 2026 api'}
              </dd>
            </div>
            <div>
              <dt className="mono-label text-graphite-ink">COUNTRY</dt>
              <dd className="text-[13px] leading-[1.5] font-thin text-ink-black">
                {profile.country ?? 'omitted by spotify 2026 api'}
              </dd>
            </div>
            <div>
              <dt className="mono-label text-graphite-ink">PLAN</dt>
              <dd className="text-[13px] leading-[1.5] font-light text-ink-black">
                {profile.product ?? (profile.isPremium ? 'premium (playback enabled)' : 'free')}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 2. Public Share Display */}
      <section id="share" aria-label="public share display" className="flex flex-col gap-[22px] scroll-mt-6">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
          PUBLIC SHARE DISPLAY
        </h2>
        <ShareControls initialConfig={initialShare} />
      </section>

      {/* 3. Display */}
      <section aria-label="display preferences" className="flex flex-col gap-[22px]">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">DISPLAY</h2>

        <div className="flex flex-col gap-[15px]">
          <Checkbox
            label="legibility mode"
            description="raises hairline weight 100 copy to weight 300 across the entire console."
            checked={prefs.legibilityMode}
            disabled={savingPrefs}
            onChange={(e) =>
              void patchPreferences(
                { legibilityMode: e.target.checked },
                e.target.checked ? 'legibility mode on' : 'legibility mode off'
              )
            }
          />

          <Checkbox
            label="reduce motion"
            description="switches playback progress to 1s ticks and disables skeleton opacity pulse."
            checked={prefs.reduceMotion}
            disabled={savingPrefs}
            onChange={(e) =>
              void patchPreferences(
                { reduceMotion: e.target.checked },
                e.target.checked ? 'reduced motion on' : 'reduced motion off'
              )
            }
          />

          <Checkbox
            label="keyboard shortcuts"
            description="enables space (play/pause), ←/→ (seek ±10s), shift+←/→ (prev/next), ↑/↓ (volume), / (search), l (save), and q (queue)."
            checked={prefs.keyboardShortcuts}
            disabled={savingPrefs}
            onChange={(e) =>
              void patchPreferences(
                { keyboardShortcuts: e.target.checked },
                e.target.checked ? 'keyboard shortcuts on' : 'keyboard shortcuts off'
              )
            }
          />
        </div>

        <div className="border-t border-steel-gray pt-[15px] flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]">
          <div>
            <p className="text-[13px] leading-[1.5] font-light text-ink-black">
              default stats range
            </p>
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              initial range selected when opening /stats.
            </p>
          </div>
          <Segmented
            ariaLabel="default stats range"
            options={TIME_RANGE_OPTIONS}
            value={prefs.defaultTimeRange}
            onChange={(nextRange: TimeRange) =>
              void patchPreferences(
                { defaultTimeRange: nextRange },
                'default stats range updated'
              )
            }
          />
        </div>
      </section>

      {/* 4. Data */}
      <section aria-label="data preferences" className="flex flex-col gap-[22px]">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">DATA</h2>

        <Checkbox
          label="daily top-item snapshots"
          description="opt-in daily capture of top track and artist ids + ranks (never spotify metadata) to compute rank movement deltas (↑ / ↓ / new)."
          checked={prefs.snapshotsEnabled}
          disabled={savingPrefs}
          onChange={(e) => handleToggleSnapshots(e.target.checked)}
        />
      </section>

      {/* 5. Sessions */}
      <section aria-label="active sessions" className="flex flex-col gap-[22px]">
        <div className="border-b border-ink-black pb-2 flex items-baseline justify-between gap-[15px]">
          <h2 className="mono-label text-ink-black">SESSIONS</h2>
          <span className="mono-label text-graphite-ink">{sessions.length} ACTIVE</span>
        </div>

        {sessions.length === 0 ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
            no active sessions found.
          </p>
        ) : (
          <ul className="divide-y divide-steel-gray border-b border-steel-gray">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] leading-[1.5] font-light text-ink-black">
                      {session.deviceLabel ?? 'browser session'}
                    </span>
                    {session.isCurrent ? (
                      <span className="mono-label border border-ink-black px-1.5 text-[11px] text-ink-black">
                        THIS DEVICE
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
                    created {formatShortDate(session.createdAt)} · last seen{' '}
                    {formatRelativeTime(session.lastSeenAt)}
                  </p>
                </div>

                <Button
                  variant="text"
                  size="sm"
                  disabled={sessionBusyId === session.id || signingOut}
                  onClick={() => void handleRevokeSession(session)}
                >
                  {sessionBusyId === session.id
                    ? 'revoking…'
                    : session.isCurrent
                      ? 'sign out'
                      : 'revoke'}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-[15px]">
          <Button
            variant="secondary"
            size="sm"
            disabled={signingOut}
            onClick={() => void handleSignOutCurrent()}
          >
            sign out this device
          </Button>
          <Button
            variant="text"
            size="sm"
            disabled={signingOut}
            onClick={() => void handleSignOutEverywhere()}
          >
            sign out everywhere
          </Button>
        </div>
      </section>

      {/* 6. Connection */}
      <section aria-label="spotify connection" className="flex flex-col gap-[22px]">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
          CONNECTION
        </h2>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-[15px]">
          <div>
            <dt className="mono-label text-graphite-ink">REFRESH TOKEN EXPIRY (180D)</dt>
            <dd className="text-[13px] leading-[1.5] font-light text-ink-black">
              {formatShortDate(profile.refreshTokenExpiresAt)}
            </dd>
          </div>
          <div>
            <dt className="mono-label text-graphite-ink">LAST SIGN-IN</dt>
            <dd className="text-[13px] leading-[1.5] font-thin text-ink-black">
              {formatShortDate(profile.lastLoginAt)}
            </dd>
          </div>
        </dl>

        {profile.refreshTokenExpiringSoon ? (
          <WarningNotice message="your refresh token expires within 7 days. reconnect now to keep uninterrupted access." />
        ) : null}

        <div className="flex flex-wrap items-center gap-[15px]">
          <a
            href="/api/auth/login?next=/settings"
            className="inline-flex items-center justify-center px-4 py-2 min-h-[33px] border border-ink-black text-ink-black text-[13px] leading-[1.5] font-light hover:bg-ink-black hover:text-canvas-mist"
          >
            reconnect now
          </a>
          <a
            href="https://www.spotify.com/account/apps/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] leading-[1.5] font-thin text-link hover:underline underline-offset-4"
          >
            manage spotify account apps →
          </a>
        </div>
      </section>

      {/* 7. Danger Zone */}
      <section aria-label="danger zone" className="flex flex-col gap-[22px]">
        <h2 className="mono-label text-ink-black border-b border-ink-black pb-2">
          DANGER ZONE
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[15px] pb-[15px] border-b border-steel-gray">
          <div>
            <p className="text-[13px] leading-[1.5] font-light text-ink-black">
              export my data
            </p>
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              downloads a json archive of your stored profile, preferences, public share config,
              sessions, and snapshots (never tokens, hashes, or secrets).
            </p>
          </div>
          <a
            href="/api/account/export"
            download
            className="inline-flex items-center justify-center px-4 py-2 min-h-[33px] border border-ink-black text-ink-black text-[13px] leading-[1.5] font-light hover:bg-ink-black hover:text-canvas-mist shrink-0"
          >
            export my data
          </a>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[15px]">
          <div>
            <p className="text-[13px] leading-[1.5] font-light text-ink-black">
              delete my data
            </p>
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              permanently removes your account, tokens, sessions, preferences, snapshots, and
              share link from this console. spotify itself is untouched.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteError(null);
              setDeleteModalOpen(true);
            }}
            className="shrink-0"
          >
            delete my data
          </Button>
        </div>
      </section>

      {/* Disable Snapshots Modal */}
      <Modal
        open={disableSnapshotsOpen}
        onClose={() => setDisableSnapshotsOpen(false)}
        title="turn off daily snapshots"
        maxWidthClassName="max-w-[440px]"
      >
        <div className="flex flex-col gap-[15px]">
          <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
            daily snapshot capture will stop. you can keep existing snapshot history for past
            deltas or delete it now.
          </p>

          <Checkbox
            label="also delete existing snapshot history"
            checked={deleteExistingOnDisable}
            onChange={(e) => setDeleteExistingOnDisable(e.target.checked)}
          />

          <div className="flex items-center justify-end gap-[15px] pt-2">
            <Button
              variant="text"
              onClick={() => setDisableSnapshotsOpen(false)}
              disabled={savingPrefs}
            >
              cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleConfirmDisableSnapshots()}
              disabled={savingPrefs}
            >
              {savingPrefs ? 'saving…' : 'turn off snapshots'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete My Data Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => {
          if (!deletingAccount) setDeleteModalOpen(false);
        }}
        title="delete my data"
        maxWidthClassName="max-w-[460px]"
      >
        <div className="flex flex-col items-start gap-[15px]">
          <WarningTriangle size="lg" glyph="exclamation" label="destructive action" />
          <p className="text-[13px] leading-[1.5] font-thin text-ink-black">
            this removes everything stored about you here. spotify itself is untouched. type{' '}
            <span className="font-light">delete</span> to confirm.
          </p>

          <Input
            label="confirmation"
            placeholder="delete"
            value={deleteConfirmText}
            disabled={deletingAccount}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />

          {deleteError ? <WarningNotice message={deleteError} className="w-full" /> : null}

          <div className="w-full flex items-center justify-end gap-[15px] pt-2">
            <Button
              variant="text"
              onClick={() => setDeleteModalOpen(false)}
              disabled={deletingAccount}
            >
              cancel
            </Button>
            <Button
              variant="primary"
              disabled={
                deletingAccount || deleteConfirmText.trim().toLowerCase() !== 'delete'
              }
              onClick={() => void handleDeleteAccount()}
            >
              {deletingAccount ? 'deleting…' : 'delete my data'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
