-- ============================================================================
-- 0061_lock_down_tenant_discount_columns.sql
-- Privilege-escalation hole found while wiring special_discount_percent
-- into the dashboard's plan-claim pricing card: tenants_owner_update
-- (migration 0001) lets a tenant's own nursery_owner pass RLS for ANY
-- column on their own row, and the base Postgres UPDATE/INSERT grant to
-- authenticated/anon was never scoped down from Supabase's default
-- blanket grant -- same class of hole migration 0029 fixed on profiles.
-- A single `supabase.from('tenants').update({ special_discount_percent: 99
-- })` from any signed-in account's own session (devtools, no app UI
-- needed) was enough to self-grant a Stripe discount at checkout, or flag
-- itself as a Founding Partner. founding_member_discount only needs the
-- blanket grant revoked, not a replacement RPC -- it's already written
-- exclusively by claim_founding_member_spot() (SECURITY DEFINER, runs as
-- the function owner, unaffected by the calling role's column grants).
-- ============================================================================

revoke update, insert on tenants from anon, authenticated;
grant update (name, brand_primary_color, data_retention_days, logo_asset_path) on tenants to authenticated;

create or replace function admin_set_founding_partner_flag(target_tenant_id uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  if enabled and (select count(*) from tenants where founding_partner_discount = true) >= 10 then
    raise exception 'Already 10 tenants are flagged as Founding Partners -- that matches the coupon''s own limit. Un-flag one first.';
  end if;

  update tenants set founding_partner_discount = enabled where id = target_tenant_id;
end;
$$;

revoke all on function admin_set_founding_partner_flag(uuid, boolean) from public, anon;
grant execute on function admin_set_founding_partner_flag(uuid, boolean) to authenticated;

create or replace function admin_set_special_discount(target_tenant_id uuid, percent smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  if percent is not null and (percent < 1 or percent > 99) then
    raise exception 'Discount must be a whole number between 1 and 99, or cleared.';
  end if;

  update tenants set special_discount_percent = percent where id = target_tenant_id;
end;
$$;

revoke all on function admin_set_special_discount(uuid, smallint) from public, anon;
grant execute on function admin_set_special_discount(uuid, smallint) to authenticated;
