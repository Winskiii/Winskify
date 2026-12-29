'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { getBestImageUrl } from '@/lib/query/format';
import { useToast } from '@/lib/query/useToast';
import { PlaylistCoverUploader } from '@/components/menus/PlaylistCoverUploader';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PlaylistDetailDto } from '@/lib/types/spotify-dto';

export interface EditPlaylistClientProps {
  detail: PlaylistDetailDto;
  decodedDescription: string;
}

export function EditPlaylistClient({
  detail,
  decodedDescription,
}: EditPlaylistClientProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [name, setName] = useState(detail.name);
  const [description, setDescription] = useState(decodedDescription);
  const [isPublic, setIsPublic] = useState(Boolean(detail.isPublic));
  const [collaborative, setCollaborative] = useState(Boolean(detail.collaborative));
  const [coverUrl, setCoverUrl] = useState<string | null>(
    getBestImageUrl(detail.images, 480)
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [descError, setDescError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCollaborativeChange = (checked: boolean) => {
    setCollaborative(checked);
    if (checked) {
      setIsPublic(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameError(null);
    setDescError(null);
    setSubmitError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('playlist name is required.');
      return;
    }
    if (trimmedName.length > 100) {
      setNameError('playlist name must be 100 characters or fewer.');
      return;
    }
    if (description.length > 300) {
      setDescError('description must be 300 characters or fewer.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch(`/api/playlists/${encodeURIComponent(detail.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: trimmedName,
          description: description.trim(),
          isPublic: collaborative ? false : isPublic,
          collaborative,
        }),
      });
      showToast('playlist updated');
      router.push(`/playlists/${detail.id}`);
      router.refresh();
    } catch (err) {
      setSubmitError(humanizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCoverUploaded = async () => {
    // Poll playlist detail briefly so refreshed cover image appears
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      try {
        const refreshed = await apiFetch<PlaylistDetailDto>(
          `/api/playlists/${encodeURIComponent(detail.id)}?limit=1`
        );
        const nextUrl = getBestImageUrl(refreshed.images, 480);
        if (nextUrl && nextUrl !== coverUrl) {
          setCoverUrl(nextUrl);
          router.refresh();
          return;
        }
      } catch {
        break;
      }
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-[33px]">
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-[22px]" noValidate>
        {submitError ? <WarningNotice message={submitError} /> : null}

        <Input
          label="name"
          required
          maxLength={100}
          value={name}
          error={nameError}
          helperText={`${name.trim().length} / 100`}
          disabled={saving}
          onChange={(e) => setName(e.target.value)}
        />

        <div className="flex flex-col gap-1">
          <label
            htmlFor="edit-playlist-description"
            className="text-[13px] leading-[1.5] font-light text-ink-black"
          >
            description
          </label>
          <textarea
            id="edit-playlist-description"
            rows={3}
            maxLength={300}
            value={description}
            disabled={saving}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full bg-transparent border-0 border-b border-ink-black text-[13px] leading-[1.5] font-thin text-ink-black placeholder:text-graphite-ink px-0 py-1.5 focus:border-b-2 focus:outline-none resize-y"
          />
          {descError ? (
            <p role="alert" className="text-[13px] leading-[1.5] font-light bg-amber px-2 py-0.5 self-start">
              {descError}
            </p>
          ) : (
            <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
              {description.length} / 300
            </p>
          )}
        </div>

        <div className="border-t border-steel-gray pt-[15px] flex flex-col gap-3">
          <Checkbox
            label="public playlist"
            description={
              collaborative
                ? 'collaborative playlists on spotify must be private.'
                : 'visible on your spotify profile.'
            }
            checked={collaborative ? false : isPublic}
            disabled={saving || collaborative}
            onChange={(e) => setIsPublic(e.target.checked)}
          />

          <Checkbox
            label="collaborative"
            description="allows invited collaborators to edit items. forces playlist to private."
            checked={collaborative}
            disabled={saving}
            onChange={(e) => handleCollaborativeChange(e.target.checked)}
          />
        </div>

        <div className="border-t border-ink-black pt-[22px] flex items-center justify-between gap-[15px]">
          <Link
            href={`/playlists/${detail.id}`}
            className="text-[13px] leading-[1.5] font-thin text-ink-black hover:underline underline-offset-4"
          >
            ← back to playlist
          </Link>

          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'saving…' : 'save changes'}
          </Button>
        </div>
      </form>

      <section className="border-t border-ink-black pt-[22px]">
        <PlaylistCoverUploader
          playlistId={detail.id}
          currentImageUrl={coverUrl}
          onUploaded={() => void handleCoverUploaded()}
        />
      </section>
    </div>
  );
}
