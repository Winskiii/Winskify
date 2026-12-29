-- ============================================================================
-- Winskify : long-term timestamped listening history archive (server-only)
-- Enables factual 4-week, 6-month, and 1-year hourly/daily/monthly mood & genre
-- analytics beyond Spotify API's 50-track recently-played window.
-- ============================================================================

create table if not exists public.listening_history (
  user_id      uuid not null references public.app_users(id) on delete cascade,
  played_at    timestamptz not null,
  track_id     text not null check (char_length(track_id) <= 64),
  track_name   text not null check (char_length(track_name) <= 300),
  track_uri    text not null check (char_length(track_uri) <= 200),
  artist_id    text not null default '' check (char_length(artist_id) <= 64),
  artist_name  text not null check (char_length(artist_name) <= 300),
  duration_ms  integer not null default 0 check (duration_ms >= 0 and duration_ms <= 86400000),
  primary key (user_id, played_at)
);

create index if not exists listening_history_user_played_desc_idx
  on public.listening_history (user_id, played_at desc);

-- Strict RLS deny-all (accessed exclusively via server-side service_role)
alter table public.listening_history enable row level security;
alter table public.listening_history force row level security;
revoke all on table public.listening_history from anon, authenticated;
