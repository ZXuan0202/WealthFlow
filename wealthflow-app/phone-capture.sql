-- WealthFlow phone auto-log (V5.4 Beta; first added in V5.3).
-- Run this ONCE in your Supabase project's SQL Editor, AFTER database.sql.
-- It is safe to run again.
--
-- How it works
--   * Each user can create one "phone link key" in Settings. Only a SHA-256 hash
--     of the key is stored; the key itself is shown once in the app.
--   * An Android automation app (e.g. MacroDroid) posts the text of a bank or
--     e-wallet notification to public.capture_phone_message with that key.
--   * The text lands in public.capture_inbox for that user only. Nothing is added
--     to finance_records until the user reviews it in the app.
--   * A leaked key can only add items to the owner's review inbox. It cannot read,
--     change or delete any financial record. Create a new key to revoke it.

-- 1. Phone link keys (hash only). No client access; only the functions below use it.
create table if not exists public.capture_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.capture_keys enable row level security;
revoke all on table public.capture_keys from anon, authenticated;

-- 2. Review inbox. Users can read and remove only their own items.
create table if not exists public.capture_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default '',
  message text not null,
  received_at timestamptz not null default now()
);
create index if not exists capture_inbox_user_idx on public.capture_inbox (user_id, received_at desc);
alter table public.capture_inbox enable row level security;
revoke all on table public.capture_inbox from anon, authenticated;
grant usage on schema public to authenticated;
grant select, delete on table public.capture_inbox to authenticated;
drop policy if exists "capture_select_own" on public.capture_inbox;
create policy "capture_select_own" on public.capture_inbox for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "capture_delete_own" on public.capture_inbox;
create policy "capture_delete_own" on public.capture_inbox for delete to authenticated using ((select auth.uid()) = user_id);

-- 3. Signed-in user: create (or replace) their phone link key. Returns the key once.
create or replace function public.capture_key_create()
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_key text;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
  new_key := 'wfk_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.capture_keys (user_id, key_hash)
    values (uid, encode(sha256(convert_to(new_key, 'UTF8')), 'hex'))
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null;
  return new_key;
end; $$;

-- 4. Signed-in user: is a key active, and when was it last used?
create or replace function public.capture_key_status()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select json_build_object('active', true, 'created_at', k.created_at, 'last_used_at', k.last_used_at)
       from public.capture_keys k where k.user_id = auth.uid()),
    json_build_object('active', false));
$$;

-- 5. Signed-in user: turn phone auto-log off.
create or replace function public.capture_key_revoke()
returns void language sql security definer set search_path = '' as $$
  delete from public.capture_keys where user_id = auth.uid();
$$;

-- 6. Phone endpoint. Called with the PUBLIC publishable key plus the user's phone link key:
--   POST {SUPABASE_URL}/rest/v1/rpc/capture_phone_message
--   apikey: <publishable key>
--   X-WealthFlow-Key: <phone link key>
--   X-WealthFlow-App: <notifying app name>   (optional)
--   Content-Type: text/plain
--   body: the notification title and text, as plain text (no JSON escaping needed)
create or replace function public.capture_phone_message(text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  phone_key text := btrim(coalesce(headers ->> 'x-wealthflow-key', ''));
  app text := left(btrim(coalesce(headers ->> 'x-wealthflow-app', '')), 60);
  msg text := left(btrim(regexp_replace(coalesce($1, ''), '\s+', ' ', 'g')), 600);
  owner uuid;
begin
  if length(phone_key) < 20 or length(phone_key) > 100 then
    raise exception 'Invalid phone link key.' using errcode = '28000';
  end if;
  select user_id into owner from public.capture_keys
    where key_hash = encode(sha256(convert_to(phone_key, 'UTF8')), 'hex');
  if owner is null then raise exception 'Invalid phone link key.' using errcode = '28000'; end if;
  update public.capture_keys set last_used_at = now() where user_id = owner;

  -- Never keep one-time passwords or security codes, even if the phone sends them.
  if msg ~* '(\m(otp|tac|pin|pac)\M|one[- ]?time|verification code|security code|kod (pengesahan|keselamatan)|secure2u|log ?in|sign ?in|password|kata laluan)' then
    return 'ignored: security message';
  end if;
  -- Only messages with a ringgit amount are kept; chats and promotions are dropped.
  if msg !~* '(rm|myr)\s?[0-9]' then return 'ignored: no RM amount'; end if;
  -- Phones sometimes send one notification twice, a split second apart. Handle one
  -- message per user at a time so two copies arriving together cannot both be saved.
  perform pg_advisory_xact_lock(hashtextextended('wealthflow-capture:' || owner::text, 0));
  if exists (select 1 from public.capture_inbox where user_id = owner and lower(message) = lower(msg) and received_at > now() - interval '10 minutes') then
    return 'ignored: duplicate';
  end if;
  if (select count(*) from public.capture_inbox where user_id = owner) >= 300 then
    raise exception 'Phone inbox is full. Review items in WealthFlow first.' using errcode = '54000';
  end if;
  insert into public.capture_inbox (user_id, source, message) values (owner, app, msg);
  return 'saved';
end; $$;

revoke all on function public.capture_key_create() from public, anon;
revoke all on function public.capture_key_status() from public, anon;
revoke all on function public.capture_key_revoke() from public, anon;
revoke all on function public.capture_phone_message(text) from public;
grant execute on function public.capture_key_create() to authenticated;
grant execute on function public.capture_key_status() to authenticated;
grant execute on function public.capture_key_revoke() to authenticated;
grant execute on function public.capture_phone_message(text) to anon, authenticated;
