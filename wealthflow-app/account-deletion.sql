-- WealthFlow self-serve account deletion (V5.4 Beta).
-- Run this ONCE in your Supabase project's SQL Editor, after database.sql
-- (and phone-capture.sql if you use phone auto-log). It is safe to run again.
--
-- Settings -> Delete my account calls public.delete_my_account(). In one
-- transaction it removes, for the signed-in user only:
--   * every finance record (accounts, transactions, bills, settings, ...)
--   * the phone auto-log inbox and phone link key, if phone-capture.sql was run
--   * the sign-in account itself (auth.users), which also ends their sessions
-- If any step fails, nothing is deleted.
--
-- The function runs as its owner (the role that runs this file in the SQL
-- Editor), because signed-in users cannot touch auth.users themselves. It only
-- ever acts on auth.uid(), the user making the request, and takes no arguments.

create or replace function public.delete_my_account()
returns json language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  records int := 0;
  inbox int := 0;
  keys int := 0;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '28000'; end if;

  delete from public.finance_records where user_id = uid;
  get diagnostics records = row_count;

  -- Phone auto-log tables exist only if phone-capture.sql was run.
  if to_regclass('public.capture_inbox') is not null then
    execute 'delete from public.capture_inbox where user_id = $1' using uid;
    get diagnostics inbox = row_count;
  end if;
  if to_regclass('public.capture_keys') is not null then
    execute 'delete from public.capture_keys where user_id = $1' using uid;
    get diagnostics keys = row_count;
  end if;

  -- Removes the sign-in account. Supabase also deletes its sessions and
  -- refresh tokens, so no device can renew a session for it.
  delete from auth.users where id = uid;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;

  return json_build_object('deleted', true, 'records', records, 'phone_items', inbox, 'phone_keys', keys);
end; $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
