'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { queryKeys } from '@/lib/query/keys';
import { getBestImageUrl } from '@/lib/query/format';
import { usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useToast } from '@/lib/query/useToast';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { WarningNotice } from '@/components/ui/WarningTriangle';
import type { PaginatedResponse, PlaylistSummaryDto } from '@/lib/types/spotify-dto';

export interface AddToPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  itemUri: string;
  itemName: string;
  /** Optional list of playlist IDs already known to contain this URI (triggers duplicate confirm). */
  existingPlaylistIds?: readonly string[];
  onAdded?: (playlistId: string) => void;
}

/**
 * Modal picker listing only playlists editable by the current user,
 * with duplicate confirmation and POST /api/playlists/[id]/items submission.
 */
export function AddToPlaylistModal({
  open,
  onClose,
  itemUri,
  itemName,
  existingPlaylistIds = [],
  onAdded,
}: AddToPlaylistModalProps) {
  const { currentUserId } = usePlayerRuntime();
  const { showToast } = useToast();
  const [duplicateConfirmTarget, setDuplicateConfirmTarget] =
    useState<PlaylistSummaryDto | null>(null);

  const playlistsQuery = useQuery<PaginatedResponse<PlaylistSummaryDto>>({
    queryKey: queryKeys.playlists.list(),
    queryFn: () => apiFetch<PaginatedResponse<PlaylistSummaryDto>>('/api/playlists?limit=50'),
    enabled: open,
    staleTime: 30_000,
  });

  const addMutation = useMutation<unknown, Error, { playlist: PlaylistSummaryDto }>({
    mutationFn: ({ playlist }) =>
      apiFetch(`/api/playlists/${encodeURIComponent(playlist.id)}/items`, {
        method: 'POST',
        body: JSON.stringify({ uris: [itemUri] }),
      }),
    onSuccess: (_data, { playlist }) => {
      showToast(`added to ${playlist.name}`);
      setDuplicateConfirmTarget(null);
      onAdded?.(playlist.id);
      onClose();
    },
    onError: (error) => {
      showToast({ message: humanizeApiError(error), variant: 'warning' });
    },
  });

  const allPlaylists = playlistsQuery.data?.items ?? [];
  const editablePlaylists = currentUserId
    ? allPlaylists.filter(
        (playlist) => playlist.owner.id === currentUserId || playlist.collaborative
      )
    : allPlaylists;

  const handleSelectPlaylist = (playlist: PlaylistSummaryDto) => {
    if (existingPlaylistIds.includes(playlist.id)) {
      setDuplicateConfirmTarget(playlist);
      return;
    }
    addMutation.mutate({ playlist });
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setDuplicateConfirmTarget(null);
        onClose();
      }}
      title="add to playlist"
      subtitle={itemName}
      maxWidthClassName="max-w-[480px]"
    >
      <div className="flex flex-col gap-[15px]">
        {duplicateConfirmTarget ? (
          <WarningNotice
            message={`already in "${duplicateConfirmTarget.name}". add anyway?`}
            actions={
              <>
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => setDuplicateConfirmTarget(null)}
                >
                  cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={addMutation.isPending}
                  onClick={() => addMutation.mutate({ playlist: duplicateConfirmTarget })}
                >
                  add anyway
                </Button>
              </>
            }
          />
        ) : null}

        {playlistsQuery.isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-[48px] w-full" />
            <Skeleton className="h-[48px] w-full" />
            <Skeleton className="h-[48px] w-full" />
          </div>
        ) : playlistsQuery.isError ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
            could not load your playlists.
          </p>
        ) : editablePlaylists.length === 0 ? (
          <p className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
            no editable playlists found. create a playlist first.
          </p>
        ) : (
          <ul className="border-t border-steel-gray divide-y divide-steel-gray">
            {editablePlaylists.map((playlist) => {
              const cover = getBestImageUrl(playlist.images, 80);
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    disabled={addMutation.isPending}
                    onClick={() => handleSelectPlaylist(playlist)}
                    className="w-full py-2 px-2 rounded-[6px] flex items-center justify-between gap-[15px] text-left hover:bg-canvas-mist cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-[40px] h-[40px] rounded-[4px] bg-surface-white border border-steel-gray shrink-0 overflow-hidden block relative">
                        {cover ? (
                          <Image
                            src={cover}
                            alt={playlist.name}
                            width={40}
                            height={40}
                            className="w-[40px] h-[40px] object-cover block"
                          />
                        ) : null}
                      </span>
                      <span className="flex flex-col min-w-0">
                        <span className="text-[13px] leading-[1.5] font-light text-ink-black truncate">
                          {playlist.name}
                        </span>
                        <span className="text-[13px] leading-[1.5] font-thin text-graphite-ink">
                          {playlist.totalTracks} tracks
                          {playlist.collaborative ? ' · collaborative' : ''}
                        </span>
                      </span>
                    </span>
                    <span className="mono-label text-ink-black shrink-0">ADD</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
