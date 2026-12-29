'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { useToast } from '@/lib/query/useToast';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PlaylistSummaryDto } from '@/lib/types/spotify-dto';

export function NewPlaylistForm() {
  const router = useRouter();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [collaborative, setCollaborative] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [descError, setDescError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

    setSubmitting(true);
    try {
      const created = await apiFetch<PlaylistSummaryDto>('/api/playlists', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmedName,
          description: description.trim(),
          isPublic: collaborative ? false : isPublic,
          collaborative,
        }),
      });
      showToast('created');
      router.push(`/playlists/${created.id}`);
      router.refresh();
    } catch (err) {
      setSubmitError(humanizeApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-[22px]" noValidate>
      {submitError ? <WarningNotice message={submitError} /> : null}

      <Input
        label="name"
        placeholder="late drive"
        required
        maxLength={100}
        value={name}
        error={nameError}
        helperText={`${name.trim().length} / 100`}
        disabled={submitting}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="flex flex-col gap-1">
        <label
          htmlFor="playlist-description"
          className="text-[13px] leading-[1.5] font-light text-ink-black"
        >
          description (optional)
        </label>
        <textarea
          id="playlist-description"
          rows={3}
          maxLength={300}
          value={description}
          disabled={submitting}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="notes about this sequence"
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
              : 'visible on your spotify profile and eligible for public display.'
          }
          checked={collaborative ? false : isPublic}
          disabled={submitting || collaborative}
          onChange={(e) => setIsPublic(e.target.checked)}
        />

        <Checkbox
          label="collaborative"
          description="allows invited collaborators to edit items. forces playlist to private."
          checked={collaborative}
          disabled={submitting}
          onChange={(e) => handleCollaborativeChange(e.target.checked)}
        />
      </div>

      <div className="border-t border-ink-black pt-[22px] flex items-center justify-between gap-[15px]">
        <Link
          href="/playlists"
          className="text-[13px] leading-[1.5] font-thin text-ink-black hover:underline underline-offset-4"
        >
          ← back to playlists
        </Link>

        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'creating…' : 'create playlist'}
        </Button>
      </div>
    </form>
  );
}
