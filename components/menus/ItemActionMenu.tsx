'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { isSafeSpotifyUrl } from '@/lib/query/format';
import { usePlayerAction, usePlayerRuntime } from '@/lib/query/usePlayerState';
import { useFollowTarget, useIsSaved, useToggleSaved } from '@/lib/query/useSaved';
import { Icon } from '@/components/ui/Icon';
import { AddToPlaylistModal } from '@/components/menus/AddToPlaylistModal';

export type MenuItemType =
  | 'track'
  | 'episode'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'show'
  | 'audiobook';

export interface ItemActionMenuProps {
  itemType: MenuItemType;
  id: string;
  name: string;
  uri: string;
  spotifyUrl: string | null | undefined;
  /** Optional context URI (e.g. album or playlist) for playing the track in context. */
  contextUri?: string;
  /** Optional 0-based track position inside contextUri (supports local tracks in playlists). */
  contextPosition?: number;
  /** True for Spotify local files (`spotify:local:...`) which cannot be saved/queued/opened via web URL. */
  isLocal?: boolean;
  /** Optional explicit initial following state (for artist/playlist). */
  initialFollowing?: boolean;
  /** Optional handler to remove item from an editable playlist. */
  onRemoveFromPlaylist?: () => void;
  /** Optional list of playlist IDs already containing this item (duplicate guard). */
  existingPlaylistIds?: readonly string[];
  surface?: 'canvas' | 'carbon';
}

/**
 * Shared overflow action menu ("···") for tracks, albums, artists, playlists, shows, and audiobooks.
 */
export function ItemActionMenu({
  itemType,
  id,
  name,
  uri,
  spotifyUrl,
  contextUri,
  contextPosition,
  isLocal = false,
  initialFollowing = false,
  onRemoveFromPlaylist,
  existingPlaylistIds,
  surface = 'canvas',
}: ItemActionMenuProps) {
  const { isPremium } = usePlayerRuntime();
  const { mutatePlayerAction } = usePlayerAction();
  const { toggleSaved } = useToggleSaved();
  const { following, toggleFollow } = useFollowTarget(initialFollowing);

  const [open, setOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const canSaveToLibrary =
    !isLocal &&
    (itemType === 'track' ||
      itemType === 'album' ||
      itemType === 'show' ||
      itemType === 'episode' ||
      itemType === 'audiobook');
  const canQueue = !isLocal && (itemType === 'track' || itemType === 'episode');
  const canAddToPlaylist = !isLocal && (itemType === 'track' || itemType === 'episode');
  const canFollow = !isLocal && (itemType === 'artist' || itemType === 'playlist');

  const { isSaved } = useIsSaved(uri, { enabled: open && canSaveToLibrary });
  const safeSpotifyUrl = isSafeSpotifyUrl(spotifyUrl) ? spotifyUrl : null;

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handlePlay = () => {
    setOpen(false);
    if (!isPremium) return;
    if (itemType === 'track' || itemType === 'episode') {
      if (contextUri && contextPosition !== undefined) {
        mutatePlayerAction({ action: 'play', contextUri, offset: { position: contextPosition } });
      } else if (contextUri && !isLocal) {
        mutatePlayerAction({ action: 'play', contextUri, offset: { uri } });
      } else if (!isLocal) {
        mutatePlayerAction({ action: 'play', uris: [uri] });
      }
    } else {
      mutatePlayerAction({ action: 'play', contextUri: uri });
    }
  };

  const handleQueue = () => {
    setOpen(false);
    if (!isPremium) return;
    mutatePlayerAction({ action: 'queue', uri });
  };

  const handleToggleSave = () => {
    setOpen(false);
    toggleSaved({ uri, currentlySaved: isSaved, label: name });
  };

  const handleToggleFollow = () => {
    setOpen(false);
    if (itemType === 'artist' || itemType === 'playlist') {
      toggleFollow(itemType, id);
    }
  };

  const isDark = surface === 'carbon';

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`more actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center min-w-[24px] min-h-[24px] cursor-pointer hover:opacity-75 ${
          isDark ? 'text-canvas-mist' : 'text-ink-black'
        }`}
      >
        <Icon name="more" size={18} />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={`actions for ${name}`}
          className="absolute right-0 top-[30px] z-40 w-[216px] rounded-[10px] bg-surface-white border border-steel-gray text-ink-black p-1.5 shadow-[0_16px_38px_rgba(15,14,18,0.16)] flex flex-col gap-0.5"
        >
          {isPremium ? (
            <button
              type="button"
              role="menuitem"
              onClick={handlePlay}
              className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <Icon name="play" size={14} />
              <span>play</span>
            </button>
          ) : null}

          {isPremium && canQueue ? (
            <button
              type="button"
              role="menuitem"
              onClick={handleQueue}
              className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <Icon name="queue" size={14} />
              <span>add to queue</span>
            </button>
          ) : null}

          {canSaveToLibrary ? (
            <button
              type="button"
              role="menuitem"
              onClick={handleToggleSave}
              className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <Icon name="heart" size={14} filled={isSaved} />
              <span>{isSaved ? 'remove from library' : 'save to library'}</span>
            </button>
          ) : null}

          {canAddToPlaylist ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setAddModalOpen(true);
              }}
              className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <Icon name="plus" size={14} />
              <span>add to playlist</span>
            </button>
          ) : null}

          {canFollow ? (
            <button
              type="button"
              role="menuitem"
              onClick={handleToggleFollow}
              className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <Icon name="check" size={14} />
              <span>{following ? 'unfollow' : 'follow'}</span>
            </button>
          ) : null}

          {onRemoveFromPlaylist ? (
            <div className="mt-1 pt-1 border-t border-steel-gray">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onRemoveFromPlaylist();
                }}
                className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal hover:bg-canvas-mist flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Icon name="trash" size={14} />
                <span>remove from playlist</span>
              </button>
            </div>
          ) : null}

          {safeSpotifyUrl ? (
            <div className="mt-1 pt-1 border-t border-steel-gray">
              <a
                href={safeSpotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="w-full px-3 py-2 rounded-[6px] text-left text-[13px] leading-[1.4] font-normal text-link hover:bg-canvas-mist hover:underline underline-offset-4 flex items-center gap-2.5 transition-colors"
              >
                <Image
                  src="/brand/spotify-icon-black.svg"
                  alt=""
                  width={14}
                  height={14}
                  unoptimized
                  aria-hidden="true"
                  className="w-[14px] h-[14px] shrink-0"
                />
                <span>open in spotify</span>
              </a>
            </div>
          ) : null}
        </div>
      ) : null}

      {canAddToPlaylist ? (
        <AddToPlaylistModal
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          itemUri={uri}
          itemName={name}
          existingPlaylistIds={existingPlaylistIds}
        />
      ) : null}
    </div>
  );
}
