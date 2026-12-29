-- ============================================================================
-- wjs / spotify : server-only database functions (service_role only)
-- ============================================================================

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

-- Full data deletion (PRD F-AUTH-5). Cascades every user-owned row (including public_shares).
create or replace function public.delete_user_data(p_user_id uuid)
returns void
language plpgsql volatile set search_path = '' as $$
begin
  delete from public.app_users where id = p_user_id;   -- cascades credentials, sessions, prefs, public_shares, snapshots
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
