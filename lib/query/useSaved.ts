'use client';

import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, humanizeApiError } from '@/lib/query/api';
import { queryKeys } from '@/lib/query/keys';
import { useToast } from '@/lib/query/useToast';

const BATCH_WINDOW_MS = 50;
const MAX_BATCH_SIZE = 40;

interface PendingLookup {
  uri: string;
  resolvers: Array<{
    resolve: (saved: boolean) => void;
    reject: (err: unknown) => void;
  }>;
}

const pendingQueue = new Map<string, PendingLookup>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flushSavedBatch(): void {
  flushTimer = null;
  if (pendingQueue.size === 0) return;

  const entries = Array.from(pendingQueue.values());
  pendingQueue.clear();

  for (let i = 0; i < entries.length; i += MAX_BATCH_SIZE) {
    const chunk = entries.slice(i, i + MAX_BATCH_SIZE);
    const uris = chunk.map((entry) => entry.uri);
    const params = new URLSearchParams();
    params.set('uris', uris.join(','));

    void apiFetch<{ saved: Record<string, boolean> }>(
      `/api/library/contains?${params.toString()}`
    )
      .then((res) => {
        for (const entry of chunk) {
          const isSaved = Boolean(res.saved[entry.uri]);
          for (const { resolve } of entry.resolvers) {
            resolve(isSaved);
          }
        }
      })
      .catch((error: unknown) => {
        for (const entry of chunk) {
          for (const { reject } of entry.resolvers) {
            reject(error);
          }
        }
      });
  }
}

/**
 * Enqueues a Spotify URI for a batched `GET /api/library/contains` lookup.
 * Requests arriving within a 50ms window are coalesced into chunks of ≤40 URIs.
 */
export function fetchIsSavedBatched(uri: string): Promise<boolean> {
  return new Promise<boolean>((resolve, reject) => {
    const existing = pendingQueue.get(uri);
    if (existing) {
      existing.resolvers.push({ resolve, reject });
    } else {
      pendingQueue.set(uri, { uri, resolvers: [{ resolve, reject }] });
    }

    if (flushTimer === null) {
      flushTimer = setTimeout(flushSavedBatch, BATCH_WINDOW_MS);
    }
  });
}

/**
 * Checks whether a single Spotify URI is saved in the user's library, using batched lookups.
 */
export function useIsSaved(uri: string | null | undefined, options?: { enabled?: boolean }) {
  const normalized = uri?.trim() ?? '';
  const enabled = Boolean(normalized) && (options?.enabled ?? true);

  const query = useQuery<boolean>({
    queryKey: queryKeys.library.contains(normalized),
    queryFn: () => fetchIsSavedBatched(normalized),
    enabled,
    staleTime: 60_000,
  });

  return {
    isSaved: query.data ?? false,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/**
 * Pre-warms saved status for a list of Spotify URIs in batched chunks of ≤40.
 */
export function usePrefetchSaved(uris: readonly string[], enabled = true): void {
  const queryClient = useQueryClient();
  const key = uris.join(',');

  useEffect(() => {
    if (!enabled || uris.length === 0) return;
    for (const uri of uris) {
      if (!uri) continue;
      const existing = queryClient.getQueryData<boolean>(queryKeys.library.contains(uri));
      if (existing === undefined) {
        void queryClient.prefetchQuery({
          queryKey: queryKeys.library.contains(uri),
          queryFn: () => fetchIsSavedBatched(uri),
          staleTime: 60_000,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, queryClient]);
}

export interface ToggleSavedInput {
  uri: string;
  currentlySaved: boolean;
  label?: string;
  onSettledChange?: (saved: boolean) => void;
}

/**
 * Optimistically saves or removes a Spotify URI from the user's library,
 * with automatic rollback on error and an "undo" toast when removing.
 */
export function useToggleSaved() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const mutation = useMutation<
    unknown,
    Error,
    { uri: string; op: 'save' | 'remove'; label?: string; skipUndo?: boolean },
    { previous: boolean | undefined; uri: string }
  >({
    mutationFn: ({ uri, op }) =>
      apiFetch('/api/library/modify', {
        method: 'POST',
        body: JSON.stringify({ op, uris: [uri] }),
      }),
    onMutate: async ({ uri, op }) => {
      const key = queryKeys.library.contains(uri);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<boolean>(key);
      queryClient.setQueryData<boolean>(key, op === 'save');
      return { previous, uri };
    },
    onError: (error, _vars, context) => {
      if (context) {
        queryClient.setQueryData(
          queryKeys.library.contains(context.uri),
          context.previous ?? false
        );
      }
      showToast({ message: humanizeApiError(error) });
    },
    onSuccess: (_data, vars) => {
      if (vars.op === 'save') {
        showToast(vars.label ? `saved ${vars.label}` : 'saved to library');
      } else if (!vars.skipUndo) {
        showToast({
          message: 'removed from library',
          durationMs: 5_000,
          action: {
            label: 'undo',
            onClick: () => {
              mutation.mutate({
                uri: vars.uri,
                op: 'save',
                label: vars.label,
                skipUndo: true,
              });
            },
          },
        });
      }
    },
  });

  const toggleSaved = useCallback(
    (input: ToggleSavedInput) => {
      const op: 'save' | 'remove' = input.currentlySaved ? 'remove' : 'save';
      mutation.mutate(
        { uri: input.uri, op, label: input.label },
        {
          onSuccess: () => {
            input.onSettledChange?.(op === 'save');
          },
        }
      );
    },
    [mutation]
  );

  return {
    toggleSaved,
    isPending: mutation.isPending,
  };
}

/**
 * Follow or unfollow an artist, user, or playlist with optimistic local feedback.
 */
export function useFollowTarget(initialFollowing = false) {
  const { showToast } = useToast();
  const [following, setFollowing] = useState(initialFollowing);

  useEffect(() => {
    setFollowing(initialFollowing);
  }, [initialFollowing]);

  const mutation = useMutation<
    unknown,
    Error,
    { targetType: 'artist' | 'user' | 'playlist'; id: string; op: 'follow' | 'unfollow' },
    { previous: boolean }
  >({
    mutationFn: ({ targetType, id, op }) =>
      apiFetch('/api/following/modify', {
        method: 'POST',
        body: JSON.stringify({ op, targetType, ids: [id] }),
      }),
    onMutate: async ({ op }) => {
      const previous = following;
      setFollowing(op === 'follow');
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context) {
        setFollowing(context.previous);
      }
      showToast({ message: humanizeApiError(error) });
    },
    onSuccess: (_data, { op }) => {
      showToast(op === 'follow' ? 'following' : 'unfollowed');
    },
  });

  const toggleFollow = useCallback(
    (targetType: 'artist' | 'user' | 'playlist', id: string) => {
      const op: 'follow' | 'unfollow' = following ? 'unfollow' : 'follow';
      mutation.mutate({ targetType, id, op });
    },
    [following, mutation]
  );

  return {
    following,
    toggleFollow,
    isPending: mutation.isPending,
  };
}
