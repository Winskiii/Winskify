# 05 — Backend Schema

> Supabase Postgres (no Supabase Auth, no Storage) plus Upstash Redis. Implements TRD §4–§6 and §10.
> **Access model:** the browser never talks to the database. Only server code (`lib/db/*`, `import 'server-only'`) connects, using the service-role key. **RLS is enabled and forced on every table with zero policies**, so the `anon` and `authenticated` roles can do nothing even if a key leaks (SB-13, SB-17). Every query in app code is still scoped by `user_id` from the session (defense in depth).

---

## 1. Entity-relationship diagram

```mermaid
erDiagram
  app_users ||--o| spotify_credentials : "has one"
  app_users ||--o{ sessions : "has many"
  app_users ||--o| user_preferences : "has one"
  app_users ||--o{ top_item_snapshots : "has many (opt-in)"
  app_users ||--o{ audit_events : "has many (nullable)"

  app_users {
    uuid id PK
    text spotify_user_id UK
    text display_name
    citext email
    char country
    text product
    text avatar_url
    timestamptz created_at
    timestamptz updated_at
    timestamptz last_login_at
  }
  spotify_credentials {
    uuid user_id PK,FK
    text access_token_enc
    timestamptz access_token_expires_at
    text refresh_token_enc
    timestamptz refresh_token_issued_at
    text_array granted_scopes
    smallint key_version
    timestamptz refresh_lock_until
    timestamptz updated_at
  }
  sessions {
    uuid id PK
    uuid user_id FK
    bytea token_hash UK
    text device_label
    bytea ip_hash
    timestamptz created_at
    timestamptz last_seen_at
    timestamptz idle_expires_at
    timestamptz absolute_expires_at
    timestamptz revoked_at
  }
  oauth_states {
    bytea state_hash PK
    text code_verifier_enc
    text next_path
    timestamptz created_at
    timestamptz expires_at
    timestamptz consumed_at
  }
  user_preferences {
    uuid user_id PK,FK
    text default_time_range
    boolean legibility_mode
    boolean reduce_motion
    boolean keyboard_shortcuts
    boolean snapshots_enabled
    boolean analytics_consent
    timestamptz updated_at
  }
  top_item_snapshots {
    bigint id PK
    uuid user_id FK
    text item_type
    text time_range
    date captured_on
    jsonb items
  }
  audit_events {
    bigint id PK
    uuid user_id FK
    text event_type
    bytea ip_hash
    jsonb metadata
    timestamptz created_at
  }
  endpoint_capabilities {
    text capability PK
    text status
    int last_http_status
    timestamptz checked_at
  }
```

## 2. Data classification

| Table | Contains | Class | Protection |
|---|---|---|---|
| `spotify_credentials` | Access and refresh tokens | **Secret** | AES-256-GCM (AAD = user_id), RLS deny-all, never selected into client payloads |
| `oauth_states` | PKCE verifier | **Secret (short-lived)** | Encrypted, 10 min TTL, single-use |
| `sessions` | Session token **hash**, IP **hash** | Sensitive | SHA-256 only. Raw values never stored |
| `app_users` | Spotify ID, name, email, country, plan | PII (minimal) | RLS deny-all. Included in export, removed on delete |
| `user_preferences`, `top_item_snapshots` | UI prefs, item IDs plus ranks | Personal | Snapshots are opt-in and deletable |
| `audit_events` | Security events | Operational | IPs hashed. 180-day retention |
| `endpoint_capabilities` | Global API availability | Non-personal | — |

## 3. Migration `supabase/migrations/0001_init.sql`

```sql
-- ============================================================================
-- wjs / spotify : initial schema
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
                'data_exported','account_deleted','rate_limited','csrf_blocked')),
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
    'user_preferences','top_item_snapshots','audit_events','endpoint_capabilities'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
```

## 4. Migration `supabase/migrations/0002_functions.sql`

```sql
-- Atomic single-use consumption of an OAuth state (TRD §3.1 step 2)
create or replace function public.consume_oauth_state(p_state_hash bytea)
returns table (code_verifier_enc text, next_path text)
language sql volatile set search_path = '' as $$
  update public.oauth_states
     set consumed_at = now()
   where state_hash = p_state_hash
     and consumed_at is null
     and expires_at > now()
  returning code_verifier_enc, next_path;
$$;

-- Single-flight refresh lock (TRD §4.3). Returns true if THIS caller got the lock.
create or replace function public.claim_refresh_lock(p_user_id uuid, p_ttl_seconds int default 15)
returns boolean
language plpgsql volatile set search_path = '' as $$
declare got int;
begin
  if p_ttl_seconds < 1 or p_ttl_seconds > 60 then
    raise exception 'invalid ttl';
  end if;
  update public.spotify_credentials
     set refresh_lock_until = now() + make_interval(secs => p_ttl_seconds)
   where user_id = p_user_id
     and (refresh_lock_until is null or refresh_lock_until < now());
  get diagnostics got = row_count;
  return got = 1;
end $$;

-- Resolve a session by token hash; slides idle expiry at most every 5 minutes.
create or replace function public.resolve_session(p_token_hash bytea)
returns table (session_id uuid, user_id uuid, spotify_user_id text)
language plpgsql volatile set search_path = '' as $$
begin
  update public.sessions s
     set last_seen_at    = now(),
         idle_expires_at = least(now() + interval '7 days', s.absolute_expires_at)
   where s.token_hash = p_token_hash
     and s.revoked_at is null
     and s.idle_expires_at > now()
     and s.absolute_expires_at > now()
     and s.last_seen_at < now() - interval '5 minutes';

  return query
    select s.id, u.id, u.spotify_user_id
      from public.sessions s
      join public.app_users u on u.id = s.user_id
     where s.token_hash = p_token_hash
       and s.revoked_at is null
       and s.idle_expires_at > now()
       and s.absolute_expires_at > now();
end $$;

-- Revoke all sessions for a user (sign out everywhere / reauth)
create or replace function public.revoke_user_sessions(p_user_id uuid, p_except uuid default null)
returns int
language plpgsql volatile set search_path = '' as $$
declare n int;
begin
  update public.sessions
     set revoked_at = now()
   where user_id = p_user_id
     and revoked_at is null
     and (p_except is null or id <> p_except);
  get diagnostics n = row_count;
  return n;
end $$;

-- Full data deletion (PRD F-AUTH-5). Cascades every user-owned row.
create or replace function public.delete_user_data(p_user_id uuid)
returns void
language plpgsql volatile set search_path = '' as $$
begin
  delete from public.app_users where id = p_user_id;   -- cascades credentials, sessions, prefs, snapshots
  insert into public.audit_events (user_id, event_type, metadata)
  values (null, 'account_deleted', '{}'::jsonb);         -- anonymized
end $$;

-- Retention (called daily by /api/cron/cleanup)
create or replace function public.purge_expired()
returns jsonb
language plpgsql volatile set search_path = '' as $$
declare a int; b int; c int; d int;
begin
  delete from public.oauth_states where expires_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from public.sessions
   where absolute_expires_at < now() - interval '7 days'
      or revoked_at < now() - interval '7 days';
  get diagnostics b = row_count;
  delete from public.audit_events where created_at < now() - interval '180 days';
  get diagnostics c = row_count;
  delete from public.top_item_snapshots where captured_on < (now() - interval '400 days')::date;
  get diagnostics d = row_count;
  return jsonb_build_object('oauth_states', a, 'sessions', b, 'audit_events', c, 'snapshots', d);
end $$;

-- Lock down execution to the service role only
revoke all on function public.consume_oauth_state(bytea)          from public, anon, authenticated;
revoke all on function public.claim_refresh_lock(uuid, int)        from public, anon, authenticated;
revoke all on function public.resolve_session(bytea)               from public, anon, authenticated;
revoke all on function public.revoke_user_sessions(uuid, uuid)     from public, anon, authenticated;
revoke all on function public.delete_user_data(uuid)               from public, anon, authenticated;
revoke all on function public.purge_expired()                      from public, anon, authenticated;
revoke all on function public.touch_updated_at()                   from public, anon, authenticated;
grant execute on function public.consume_oauth_state(bytea)        to service_role;
grant execute on function public.claim_refresh_lock(uuid, int)     to service_role;
grant execute on function public.resolve_session(bytea)            to service_role;
grant execute on function public.revoke_user_sessions(uuid, uuid)  to service_role;
grant execute on function public.delete_user_data(uuid)            to service_role;
grant execute on function public.purge_expired()                   to service_role;
```

## 5. Seed `supabase/seed.sql` (dev only)
```sql
insert into public.endpoint_capabilities (capability, status) values
  ('artistTopTracks','unknown'), ('libraryUnified','unknown'), ('libraryLegacy','unknown'),
  ('followArtists','unknown'), ('followPlaylists','unknown'), ('playlistCover','unknown'),
  ('audiobooks','unknown'), ('episodes','unknown'), ('queue','unknown'),
  ('recentlyPlayed','unknown'), ('topItems','unknown'), ('search','unknown')
on conflict (capability) do nothing;
```

## 6. TypeScript row types (`lib/db/types.ts`)
```ts
import 'server-only';

export type TimeRange = 'short_term' | 'medium_term' | 'long_term';
export type CapabilityStatus = 'available' | 'forbidden' | 'unknown';

export interface AppUser {
  id: string; spotify_user_id: string; display_name: string | null; email: string | null;
  country: string | null; product: string | null; avatar_url: string | null;
  created_at: string; updated_at: string; last_login_at: string | null;
}
export interface SpotifyCredentials {
  user_id: string; access_token_enc: string; access_token_expires_at: string;
  refresh_token_enc: string; refresh_token_issued_at: string; granted_scopes: string[];
  key_version: number; refresh_lock_until: string | null; updated_at: string;
}
export interface SessionRow {
  id: string; user_id: string; device_label: string | null;
  created_at: string; last_seen_at: string; idle_expires_at: string;
  absolute_expires_at: string; revoked_at: string | null;
}
export interface UserPreferences {
  user_id: string; default_time_range: TimeRange; legibility_mode: boolean; reduce_motion: boolean;
  keyboard_shortcuts: boolean; snapshots_enabled: boolean; analytics_consent: boolean; updated_at: string;
}
export interface TopItemSnapshot {
  id: number; user_id: string; item_type: 'track' | 'artist'; time_range: TimeRange;
  captured_on: string; items: { id: string; rank: number }[];
}
```
> Generate the canonical types with `supabase gen types typescript --local > lib/db/database.types.ts` and keep the interfaces above as narrowed app-level types.

## 7. Repository layer contract (`lib/db/*.ts`, all `server-only`)

| Module | Functions | Notes |
|---|---|---|
| `users.ts` | `upsertUserFromSpotify(me)`, `getUser(userId)` | Upsert keyed on `spotify_user_id`. Updates `last_login_at` |
| `credentials.ts` | `saveCredentials(userId, tokens, scopes, isInitial)`, `getCredentials(userId)`, `claimRefreshLock(userId)`, `updateAccessToken(...)`, `deleteCredentials(userId)` | Encrypt/decrypt only in `lib/crypto/vault.ts` |
| `sessions.ts` | `createSession(userId, deviceLabel, ipHash)`, `resolveSession(tokenHash)`, `listSessions(userId)`, `revokeSession(userId, sessionId)`, `revokeAll(userId, except?)` | `revokeSession` filters on **both** `id` and `user_id` (IDOR, SB-17) |
| `oauth.ts` | `createOAuthState(...)`, `consumeOAuthState(stateHash)` | |
| `preferences.ts` | `getPreferences(userId)`, `updatePreferences(userId, patch)` | `patch` built from a Zod `.strict()` allowlist |
| `snapshots.ts` | `upsertSnapshot(...)`, `getNearestSnapshot(userId, type, range, olderThanDays)`, `deleteSnapshots(userId)` | Only when `snapshots_enabled` |
| `audit.ts` | `audit(event, { userId?, ipHash?, metadata? })` | Metadata passes through `redact()` |
| `capabilities.ts` | `getCapabilities()`, `markCapability(cap, status, http)` | Read cached in memory for 60 s (global, non-user data, safe to cache) |
| `account.ts` | `exportUserData(userId)`, `deleteUserData(userId)` | Export **excludes** token ciphertexts and hashes |

### Export JSON shape (`GET /api/account/export`)
```json
{
  "exported_at": "2026-12-29T02:00:00Z",
  "user": { "spotify_user_id": "...", "display_name": "...", "email": "...", "country": "ID", "product": "premium", "created_at": "...", "last_login_at": "..." },
  "preferences": { "default_time_range": "medium_term", "legibility_mode": false, "...": "..." },
  "sessions": [{ "device_label": "Chrome on Windows", "created_at": "...", "last_seen_at": "...", "revoked_at": null }],
  "snapshots": [{ "item_type": "track", "time_range": "short_term", "captured_on": "2026-12-28", "items": [{ "id": "...", "rank": 1 }] }],
  "spotify_connection": { "granted_scopes": ["..."], "refresh_token_expires_on": "2027-06-27" }
}
```
`Content-Disposition: attachment; filename="wjs-spotify-export-<date>.json"`, with the filename passed through `sanitizeSingleLine` (SB-20).

## 8. Upstash Redis keyspace

| Key pattern | Type | TTL | Purpose |
|---|---|---|---|
| `rl:{bucket}:{subject}` | ratelimit (managed by `@upstash/ratelimit`) | window | TRD §10 buckets. `subject` = `uid:<uuid>` or `ip:<sha256 hex>` |
| `ra:{uid}` | string (epoch ms) | ≤ 60 s | Spotify `Retry-After` gate per user, so the app stops calling Spotify until it expires |

> [!WARNING]
> **Don't** cache Spotify responses (user-scoped data) in Redis or the Next.js data cache. That avoids cross-user leakage and stays within Spotify's content-caching rules. Only non-personal capability data is cached.

## 9. Retention summary

| Data | Retention |
|---|---|
| OAuth states | Purged 1 day after expiry |
| Sessions | Purged 7 days after revocation or absolute expiry |
| Credentials | Until logout-everywhere, `invalid_grant`, or data deletion |
| Audit events | 180 days |
| Snapshots | 400 days, or immediately when the user disables snapshots and confirms deletion |
| Users | Until "delete my data" |

## 10. Backup and key rotation
- Supabase daily backups (point-in-time recovery if on a paid plan).
- **Key rotation:**
  1. Set `TOKEN_ENC_KEY_PREVIOUS = old` and `TOKEN_ENC_KEY = new`.
  2. Deploy. Decryption tries the version prefix, and writes use the new version.
  3. Run `scripts/reencrypt-tokens.ts`.
  4. Remove `TOKEN_ENC_KEY_PREVIOUS`.
- **Secret leak playbook:** rotate the Spotify client secret, rotate `TOKEN_ENC_KEY` (plus re-encrypt), call `revoke_user_sessions` for all users, and rotate the Supabase service key and the Upstash token.
