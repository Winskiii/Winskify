insert into public.endpoint_capabilities (capability, status) values
  ('artistTopTracks','unknown'), ('libraryUnified','unknown'), ('libraryLegacy','unknown'),
  ('followArtists','unknown'), ('followPlaylists','unknown'), ('playlistCover','unknown'),
  ('audiobooks','unknown'), ('episodes','unknown'), ('queue','unknown'),
  ('recentlyPlayed','unknown'), ('topItems','unknown'), ('search','unknown')
on conflict (capability) do nothing;
