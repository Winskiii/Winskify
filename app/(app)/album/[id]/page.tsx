import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/require-user';
import { getAlbum } from '@/lib/spotify/endpoints/catalog';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { isSpotifyId } from '@/lib/spotify/ids';
import { AlbumDetailClient } from '@/app/(app)/album/[id]/_components/AlbumDetailClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'album — wjs / spotify',
  robots: { index: false, follow: false },
};

interface AlbumPageProps {
  params: Promise<{ id: string }>;
}

export default async function AlbumDetailPage({ params }: AlbumPageProps) {
  const { id } = await params;
  if (!isSpotifyId(id)) {
    notFound();
  }

  const ctx = await requirePageUser(`/album/${id}`);

  let album;
  try {
    album = await getAlbum(ctx.userId, id);
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'not_found') {
      notFound();
    }
    throw err;
  }

  return <AlbumDetailClient album={album} />;
}
