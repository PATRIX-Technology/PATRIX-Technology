-- ============================================================================
-- 0118_welcome_email.sql
-- One-time "welcome, create your first free story" email to every new
-- family tenant -- see src/lib/actions/welcome-email.ts and
-- sendWelcomeEmail in src/lib/notifications/email.ts. Fired once, on
-- first authenticated dashboard load (not at signup, so it never lands
-- alongside Supabase's own signup-confirmation email).
--
-- tenants.welcome_email_sent_at is the dedup guard: claim_welcome_email_send()
-- below does an atomic UPDATE ... WHERE welcome_email_sent_at IS NULL, so
-- concurrent tabs/refreshes/duplicate requests can only ever have one
-- caller actually claim the send -- no check-then-send race.
--
-- Every tenant that already exists at migration time is backfilled to
-- "already sent" immediately below, so no pre-existing family ever
-- receives (or even attempts) a backfill welcome email on their next
-- login -- only tenants created after this migration start out eligible.
-- ============================================================================

alter table tenants add column welcome_email_sent_at timestamptz;

update tenants set welcome_email_sent_at = now() where welcome_email_sent_at is null;

comment on column tenants.welcome_email_sent_at is
  'Set once sendWelcomeEmailIfDueAction actually sends the one-time new-family welcome email (src/lib/actions/welcome-email.ts) -- guards against double-sending. Backfilled to now() for every tenant that existed at migration time, so pre-existing tenants never receive it.';

create or replace function claim_welcome_email_send(target_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized';
  end if;

  update tenants
  set welcome_email_sent_at = now()
  where id = target_tenant_id and welcome_email_sent_at is null;

  return found;
end;
$$;

revoke all on function claim_welcome_email_send(uuid) from public, anon;
grant execute on function claim_welcome_email_send(uuid) to authenticated;
