-- ============================================================================
-- 0094_referral_family_only.sql
-- Founder decision: the "Invite & Earn Free Stories" referral program
-- (docs/DECISIONS.md "Referral program replaces gifting") is family-only
-- -- both the referring tenant and the newly-invited tenant must be
-- `tenant_type = 'family'`. record_referral() (0022_referrals_replace_gifts.sql)
-- had no tenant_type check at all, so a nursery tenant could today both
-- hold a referral code that rewards it and be recorded as someone else's
-- invitee. Checked the live `referrals` table before writing this: it is
-- empty (no referral has ever completed), so this is a pure tightening
-- with zero retroactive impact -- nothing to revoke or reconcile.
--
-- Enforced in record_referral() itself (the row-creation boundary,
-- security definer, same trust model as the rest of that function) --
-- reward_referral() needs no change, since it only ever acts on rows
-- record_referral() created. A silent no-op, consistent with this
-- function's existing behaviour for an unknown code or a self-referral.
-- ============================================================================

create or replace function record_referral(referral_code_used text, new_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  referrer_id uuid;
  referrer_type tenant_type;
  invitee_type tenant_type;
begin
  if referral_code_used is null or btrim(referral_code_used) = '' then
    return;
  end if;

  if not is_tenant_member(new_tenant_id) then
    return;
  end if;

  select id, tenant_type into referrer_id, referrer_type
  from tenants where referral_code = upper(btrim(referral_code_used));

  if referrer_id is null or referrer_id = new_tenant_id then
    return;
  end if;

  if referrer_type <> 'family' then
    return;
  end if;

  select tenant_type into invitee_type from tenants where id = new_tenant_id;
  if invitee_type <> 'family' then
    return;
  end if;

  insert into referrals (referrer_tenant_id, invitee_tenant_id)
  values (referrer_id, new_tenant_id)
  on conflict (invitee_tenant_id) do nothing;
end;
$$;
