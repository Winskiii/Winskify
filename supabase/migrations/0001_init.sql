-- ============================================================================
-- wjs / spotify : initial schema
-- Single-owner secure Spotify listening console + opt-in public share display
-- ============================================================================
create extension if not exists pgcrypto;   -- gen_random_uuid()
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- app_users
-- ---------------------------------------------------------------------------
create table public.app_users (
  id               uuid primary key default gen_random_uuid(),
  spotify_user_id  text not null unique
                   check (spotify_user_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  display_name     text check (char_length(display_name) <= 200),
  email            citext check (email is null or char_length(email) <= 320),
  country          char(2) check (country is null or country ~ '^[A-Z]{2}$'),
  product          text check (product is null or char_length(product) <= 20),
  avatar_url       text check (avatar_url is null
                               or (avatar_url ~ '^https://' and char_length(avatar_url) <= 1024)),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_login_at    timestamptz
);
create trigger app_users_touch before update on public.app_users
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- spotify_credentials (1:1, encrypted token vault)
-- ciphertext format: v<key_version>.<iv_b64url>.<tag_b64url>.<ct_b64url>
-- ---------------------------------------------------------------------------
create table public.spotify_credentials (
  user_id                  uuid primary key references public.app_users(id) on delete cascade,
  access_token_enc         text not null check (access_token_enc ~ '^v[0-9]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  access_token_expires_at  timestamptz not null,
  refresh_token_enc        text not null check (refresh_token_enc ~ '^v[0-9]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  refresh_token_issued_at  timestamptz not null,           -- set ONLY on authorization_code exchange (180-day clock)
  granted_scopes           text[] not null default '{}'
                           check (cardinality(granted_scopes) <= 40),
  key_version              smallint not null default 1 check (key_version between 1 and 100),
  refresh_lock_until       timestamptz,
  updated_at               timestamptz not null default now()
);
create trigger spotify_credentials_touch before update on public.spotify_credentials
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- sessions (opaque cookie -> sha256 hash)
-- ---------------------------------------------------------------------------
create table public.sessions (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.app_users(id) on delete cascade,
  token_hash           bytea not null unique check (octet_length(token_hash) = 32),
  device_label         text check (char_length(device_label) <= 80),
  ip_hash              bytea check (ip_hash is null or octet_length(ip_hash) = 32),
  created_at           timestamptz not null default now(),
  last_seen_at         timestamptz not null default now(),
  idle_expires_at      timestamptz not null default now() + interval '7 days',
  absolute_expires_at  timestamptz not null default now() + interval '30 days',
  revoked_at           timestamptz,
  check (idle_expires_at <= absolute_expires_at),
  check (absolute_expires_at <= created_at + interval '30 days 1 minute')
);
create index sessions_user_active_idx on public.sessions (user_id) where revoked_at is null;
create index sessions_expiry_idx      on public.sessions (absolute_expires_at);

-- ---------------------------------------------------------------------------
-- oauth_states (PKCE + CSRF state, single use, 10 min)
-- ---------------------------------------------------------------------------
create table public.oauth_states (
  state_hash         bytea primary key check (octet_length(state_hash) = 32),
  code_verifier_enc  text not null,
  next_path          text not null default '/dashboard'
                     check (char_length(next_path) <= 512
                            and next_path ~ '^/([^/\\].*)?$'),   -- blocks //evil.com and /\evil.com (SB-19)
  created_at         timestamptz not null default now(),
  expires_at         timestamptz not null default now() + interval '10 minutes',
  consumed_at        timestamptz
);
create index oauth_states_expiry_idx on public.oauth_states (expires_at);

-- ---------------------------------------------------------------------------
-- user_preferences (1:1)
-- ---------------------------------------------------------------------------
create table public.user_preferences (
  user_id             uuid primary key references public.app_users(id) on delete cascade,
  default_time_range  text not null default 'medium_term'
                      check (default_time_range in ('short_term','medium_term','long_term')),
  legibility_mode     boolean not null default false,
  reduce_motion       boolean not null default false,
  keyboard_shortcuts  boolean not null default true,
  snapshots_enabled   boolean not null default false,   -- opt-in (privacy)
  analytics_consent   boolean not null default false,   -- opt-in (SB-25)
  updated_at          timestamptz not null default now()
);
create trigger user_preferences_touch before update on public.user_preferences
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- public_shares (1:1, opt-in revocable read-only public listening display)
-- ---------------------------------------------------------------------------
create table public.public_shares (
  user_id             uuid primary key references public.app_users(id) on delete cascade,
  enabled             boolean not null default false,
  share_token         text not null unique
                      check (share_token ~ '^[A-Za-z0-9_-]{32,64}$'),
  headline            text check (headline is null or char_length(headline) <= 120),
  show_now_playing    boolean not null default true,
  show_recent         boolean not null default true,
  show_top_tracks     boolean not null default true,
  show_top_artists    boolean not null default true,
  show_playlists      boolean not null default true,
  default_time_range  text not null default 'short_term'
                      check (default_time_range in ('short_term','medium_term','long_term')),
  updated_at          timestamptz not null default now()
);
create trigger public_shares_touch before update on public.public_shares
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- top_item_snapshots (opt-in, IDs + ranks only — no Spotify metadata stored)
-- items = [{"id":"<22 base62>","rank":1}, ...]
-- ---------------------------------------------------------------------------
create table public.top_item_snapshots (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.app_users(id) on delete cascade,
  item_type    text not null check (item_type in ('track','artist')),
  time_range   text not null check (time_range in ('short_term','medium_term','long_term')),
  captured_on  date not null default (now() at time zone 'utc')::date,
  items        jsonb not null
               check (jsonb_typeof(items) = 'array'
                      and jsonb_array_length(items) <= 50
                      and pg_column_size(items) <= 8192),
  unique (user_id, item_type, time_range, captured_on)
);
create index top_item_snapshots_lookup_idx
  on public.top_item_snapshots (user_id, item_type, time_range, captured_on desc);

-- ---------------------------------------------------------------------------
-- audit_events
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.app_users(id) on delete set null,
  event_type  text not null check (event_type in (
                'login','login_denied','logout','session_revoked','sessions_revoked_all',
                'oauth_state_invalid','token_refresh_failed','reauth_required',
                'playlist_created','playlist_cover_uploaded',
                'data_exported','account_deleted','rate_limited','csrf_blocked',
                'share_updated','share_token_rotated')),
  ip_hash     bytea check (ip_hash is null or octet_length(ip_hash) = 32),
  metadata    jsonb not null default '{}'::jsonb
              check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 2048),
  created_at  timestamptz not null default now()
);
create index audit_events_user_idx    on public.audit_events (user_id, created_at desc);
create index audit_events_created_idx on public.audit_events (created_at);

-- ---------------------------------------------------------------------------
-- endpoint_capabilities (global, filled by scripts/probe-spotify.ts + lazy 403s)
-- ---------------------------------------------------------------------------
create table public.endpoint_capabilities (
  capability        text primary key check (capability ~ '^[a-zA-Z][a-zA-Z0-9]{1,63}$'),
  status            text not null default 'unknown'
                    check (status in ('available','forbidden','unknown')),
  last_http_status  int check (last_http_status between 100 and 599),
  checked_at        timestamptz not null default now()
);

-- ============================================================================
-- RLS: enable + force on every table, ZERO policies => anon/authenticated denied
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'app_users','spotify_credentials','sessions','oauth_states',
    'user_preferences','public_shares','top_item_snapshots','audit_events','endpoint_capabilities'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
