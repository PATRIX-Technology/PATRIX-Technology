-- ============================================================================
-- 0116_plan_claims_launch_email_and_checklist.sql
-- Mirrors migration 0110's "send go-live email to founding members"
-- mechanism, but for the broader plan_claims audience: every family
-- tenant that claimed ANY plan via the pre-launch PlanClaimCard --
-- founding members, post-cap partner-referred claimants, and post-cap
-- non-partner claimants alike -- not just tenants with
-- founding_member_discount = true, which get_founding_member_launch_email_
-- recipients() (0110) doesn't cover.
--
-- Also adds the two go-live checklist items the founder asked for under
-- the existing stripe_cutover section: removing the temporary pre-launch
-- plan-claim confirmation message once Stripe Live is on, and sending
-- this new launch email. Copy lives in src/messages/*.json, same as
-- every other checklist row.
-- ============================================================================

alter table tenants add column plan_claim_launch_email_sent_at timestamptz;

comment on column tenants.plan_claim_launch_email_sent_at is
  'Set once sendPlanClaimLaunchEmailAction actually emails this tenant (src/lib/actions/owner-plan-claims.ts) -- guards against double-sending. Null until then. Distinct from tenants.founding_member_launch_email_sent_at (0110), which only covers founding_member_discount = true tenants.';

-- Owner-only: every family tenant with at least one plan_claims row,
-- with an email address to reach them at (same tenant_members ->
-- auth.users join as 0110) and whether they already have an active
-- subscription or already got this email.
create or replace function get_plan_claims_launch_email_recipients()
returns table (
  tenant_id uuid,
  tenant_name text,
  user_id uuid,
  email text,
  plan_key text,
  billing_interval text,
  already_subscribed boolean,
  already_sent boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  return query
  select distinct on (t.id)
    t.id as tenant_id,
    t.name as tenant_name,
    tm.user_id,
    u.email::text,
    pc.plan_key,
    pc.billing_interval,
    coalesce(s.status = 'active', false) as already_subscribed,
    (t.plan_claim_launch_email_sent_at is not null) as already_sent
  from plan_claims pc
  join tenants t on t.id = pc.tenant_id
  join tenant_members tm on tm.tenant_id = t.id
  join auth.users u on u.id = tm.user_id
  left join subscriptions s on s.tenant_id = t.id
  where u.email is not null
  order by t.id, pc.claimed_at desc;
end;
$$;

revoke all on function get_plan_claims_launch_email_recipients() from public, anon;
grant execute on function get_plan_claims_launch_email_recipients() to authenticated;

-- Owner-only: marks the given tenants as emailed, idempotently.
create or replace function mark_plan_claims_launch_email_sent(target_tenant_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  update tenants
  set plan_claim_launch_email_sent_at = now()
  where id = any(target_tenant_ids) and plan_claim_launch_email_sent_at is null;
end;
$$;

revoke all on function mark_plan_claims_launch_email_sent(uuid[]) from public, anon;
grant execute on function mark_plan_claims_launch_email_sent(uuid[]) to authenticated;

insert into go_live_checklist_items (id, section, status, completed_at) values
  ('stripe_cutover_remove_prelaunch_plan_claim_message', 'stripe_cutover', 'pending', null),
  ('stripe_cutover_email_plan_claimants_on_launch', 'stripe_cutover', 'pending', null)
on conflict (id) do nothing;
