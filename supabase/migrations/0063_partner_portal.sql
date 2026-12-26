-- ============================================================================
-- 0063_partner_portal.sql
-- Partner Portal: real partner accounts (replacing the lightweight
-- profiles.partner_code string from 0060 with a full referral/commission
-- system), gated behind owner approval before any account or referral
-- code becomes active. Preserves every existing lock from 0060/0061/0062
-- untouched -- this migration only adds new tables/functions.
--
-- Commission model (locked, per founder instruction):
--   - 12% on new/upgrade/Single Story orders, 6% on renewal orders,
--     computed on net paid AFTER discount. Applies to every segment,
--     including Nurseries, whenever a valid partner referral code was
--     used at checkout -- regardless of whether a discount applied to
--     that same order (Single Story never discounts, but still earns
--     commission; a nursery order never discounts under this referral
--     system either, but still earns commission).
--   - The partner-facing 10% discount (see 0064-adjacent checkout
--     changes) is a SEPARATE, narrower rule: family-audience plans only,
--     all billing intervals, first billing period only.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- partner_applications: public self-registration form. Nobody can apply
-- their way into an active partner account or referral code -- every row
-- starts 'pending' and only approve_partner_application() (owner-only,
-- below) can ever create the matching partners row.
-- ---------------------------------------------------------------------------
create table partner_applications (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null,
  desired_username text not null,
  pitch text,
  payout_method text check (payout_method in ('wise', 'payoneer', 'wio_swift')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  rejection_reason text,
  created_partner_id uuid,
  created_at timestamptz not null default now()
);

create index partner_applications_status_idx on partner_applications (status);

comment on table partner_applications is
  'Public /partner/apply submissions. A row here grants nothing by itself -- see approve_partner_application().';

alter table partner_applications enable row level security;

-- Public apply form: anyone (even signed out) can submit. Rate-limited at
-- the app layer (src/lib/rate-limit.ts), same pattern as demo_requests
-- (0028) and founding_member_waitlist (0049).
create policy partner_applications_insert on partner_applications
  for insert to anon, authenticated with check (true);

create policy partner_applications_owner_select on partner_applications
  for select using (is_platform_owner());

-- No update/delete policy for clients -- status transitions only happen
-- inside approve_partner_application/reject_partner_application below, so
-- a compromised session can never self-approve.

-- ---------------------------------------------------------------------------
-- partners: one row per ACTIVE partner account. id = the partner's own
-- Supabase Auth user id (same 1:1 pattern as profiles), created only by
-- approve_partner_application() once that auth account exists.
-- ---------------------------------------------------------------------------
create table partners (
  id uuid primary key references auth.users (id) on delete cascade,
  application_id uuid references partner_applications (id),
  username text not null unique,
  display_name text not null,
  referral_code text not null unique,
  payout_method text not null default 'wio_swift' check (payout_method in ('wise', 'payoneer', 'wio_swift')),
  payout_details jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'paused')),
  approved_by uuid references auth.users (id),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index partners_referral_code_idx on partners (referral_code) where status = 'active';

comment on column partners.payout_details is
  'Non-secret routing hints only (account holder name, IBAN-last-4, email for Wise/Payoneer) -- never a bank password or API token. Encrypted-at-rest by Supabase storage encryption; never logged.';

alter table partners enable row level security;

create policy partners_self_select on partners
  for select using (id = auth.uid() or is_platform_owner());

create policy partners_owner_all on partners
  for all using (is_platform_owner()) with check (is_platform_owner());

-- A partner may update their own contact/payout info, but never their own
-- status or referral_code (status changes are owner-only via RPC below;
-- referral_code is immutable once issued so historical partner_orders
-- stay attributable). Same scoped-column-grant pattern as 0061's tenants
-- lockdown.
revoke update, insert on partners from anon, authenticated;
grant update (display_name, payout_method, payout_details) on partners to authenticated;
grant select on partners to authenticated;

create policy partners_self_update on partners
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- resolve_partner_referral_code: the ONLY way checkout code may look up a
-- referral code. Never queries the partners table directly from a
-- request-scoped client (which would need a client-visible select policy
-- on a table that also holds payout_details) -- returns just the two
-- fields checkout needs.
-- ---------------------------------------------------------------------------
create type partner_referral_lookup as (partner_id uuid, found boolean);

create or replace function resolve_partner_referral_code(code text)
returns partner_referral_lookup
language sql
stable
security definer
set search_path = public
as $$
  select p.id, true
  from partners p
  where p.referral_code = upper(btrim(code))
    and p.status = 'active'
  limit 1;
$$;

grant execute on function resolve_partner_referral_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- approve_partner_application / reject_partner_application: owner-only.
-- Approval requires the applicant to already have a Supabase Auth account
-- matching the application's email (same email-match discipline as
-- accept_staff_invite in 0025) -- the applicant signs up first (or already
-- has an account), then the owner approves, which activates it. This
-- avoids needing Supabase Auth's admin invite-by-email API (no SMTP
-- dependency), same reasoning as 0025's own comment.
-- ---------------------------------------------------------------------------
create or replace function approve_partner_application(
  application_id_in uuid,
  referral_code_in text
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  app partner_applications%rowtype;
  applicant_user_id uuid;
  normalized_code text;
  new_partner_id uuid;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  select * into app from partner_applications where id = application_id_in for update;
  if app.id is null then
    raise exception 'Application not found';
  end if;
  if app.status <> 'pending' then
    raise exception 'This application has already been reviewed';
  end if;

  select id into applicant_user_id from auth.users where lower(email) = lower(app.email);
  if applicant_user_id is null then
    raise exception 'The applicant has not created an account with this email yet -- ask them to sign up first, then approve again.';
  end if;

  normalized_code := nullif(upper(btrim(referral_code_in)), '');
  if normalized_code is null then
    raise exception 'A referral code is required';
  end if;

  insert into partners (id, application_id, username, display_name, referral_code, payout_method, approved_by)
  values (
    applicant_user_id,
    app.id,
    app.desired_username,
    app.full_name,
    normalized_code,
    coalesce(app.payout_method, 'wio_swift'),
    auth.uid()
  )
  returning id into new_partner_id;

  update partner_applications
  set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), created_partner_id = new_partner_id
  where id = app.id;

  return new_partner_id;
end;
$$;

revoke all on function approve_partner_application(uuid, text) from public, anon;
grant execute on function approve_partner_application(uuid, text) to authenticated;

create or replace function reject_partner_application(application_id_in uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  update partner_applications
  set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), rejection_reason = reason
  where id = application_id_in and status = 'pending';

  if not found then
    raise exception 'Application not found or already reviewed';
  end if;
end;
$$;

revoke all on function reject_partner_application(uuid, text) from public, anon;
grant execute on function reject_partner_application(uuid, text) to authenticated;

create or replace function admin_set_partner_status(target_partner_id uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;
  if new_status not in ('active', 'paused') then
    raise exception 'Invalid status';
  end if;

  update partners set status = new_status where id = target_partner_id;
end;
$$;

revoke all on function admin_set_partner_status(uuid, text) from public, anon;
grant execute on function admin_set_partner_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- partner_payout_batches must exist before partner_orders (FK). One batch
-- per (partner, currency, period) -- commissions in different currencies
-- (a tenant's `plans` row can be priced in AED or USD) can never be mixed
-- into one payout.
-- ---------------------------------------------------------------------------
create table partner_payout_batches (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners (id),
  currency text not null,
  period_start date not null,
  period_end date not null,
  total_commission_minor integer not null,
  transfer_reference text,
  transfer_fee_minor integer,
  status text not null default 'pending' check (status in ('pending', 'sent', 'confirmed')),
  created_by uuid references auth.users (id),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index partner_payout_batches_partner_idx on partner_payout_batches (partner_id);

alter table partner_payout_batches enable row level security;

create policy partner_payout_batches_self_select on partner_payout_batches
  for select using (partner_id = auth.uid() or is_platform_owner());

create policy partner_payout_batches_owner_write on partner_payout_batches
  for all using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- partner_orders: one row per commissionable order. Written only by the
-- service-role webhook handler (never by a client, so no insert/update
-- policy exists for anon/authenticated -- RLS default-denies, service
-- role bypasses RLS as usual) via record_partner_order() below, which is
-- the single idempotent entry point.
-- ---------------------------------------------------------------------------
create table partner_orders (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners (id),
  tenant_id uuid references tenants (id),
  order_type text not null check (order_type in ('subscription_new', 'subscription_renewal', 'single_story')),
  dedupe_key text not null unique,
  stripe_payment_intent_id text,
  stripe_invoice_id text,
  stripe_subscription_id text,
  stripe_checkout_session_id text,
  gross_amount_minor integer not null,
  net_paid_amount_minor integer not null,
  currency text not null,
  commission_rate numeric(5, 4) not null,
  commission_amount_minor integer not null,
  payout_status text not null default 'unbatched' check (payout_status in ('unbatched', 'batched', 'paid')),
  payout_batch_id uuid references partner_payout_batches (id),
  created_at timestamptz not null default now()
);

create index partner_orders_partner_idx on partner_orders (partner_id);
create index partner_orders_unbatched_idx on partner_orders (partner_id, currency, created_at) where payout_status = 'unbatched';

comment on column partner_orders.dedupe_key is
  'Deterministic key built by record_partner_order() (e.g. "checkout:<session_id>" or "invoice:<invoice_id>") so a retried webhook delivery -- or two event types covering the same underlying charge -- can never double-insert commission for the same order.';
comment on column partner_orders.commission_rate is
  'Snapshotted at order time (0.12 or 0.06) so a later change to the standard rate never retroactively alters historical commission already earned.';

alter table partner_orders enable row level security;

create policy partner_orders_self_select on partner_orders
  for select using (partner_id = auth.uid() or is_platform_owner());

-- Owner can update payout_status/payout_batch_id as part of batch
-- creation/confirmation RPCs below (SECURITY DEFINER, runs as table
-- owner) -- no direct client write policy needed or granted.

-- ---------------------------------------------------------------------------
-- record_partner_order: single, idempotent entry point for crediting a
-- partner's commission on one order. Called only from the Stripe webhook
-- handler (service role). Safe to call twice for the same dedupe_key --
-- the second call is a no-op (returns null) rather than erroring, so a
-- retried webhook delivery is harmless.
-- ---------------------------------------------------------------------------
create or replace function record_partner_order(
  partner_id_in uuid,
  tenant_id_in uuid,
  order_type_in text,
  dedupe_key_in text,
  gross_amount_minor_in integer,
  net_paid_amount_minor_in integer,
  currency_in text,
  commission_rate_in numeric,
  stripe_payment_intent_id_in text default null,
  stripe_invoice_id_in text default null,
  stripe_subscription_id_in text default null,
  stripe_checkout_session_id_in text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  commission_minor integer;
begin
  commission_minor := round(net_paid_amount_minor_in * commission_rate_in);

  insert into partner_orders (
    partner_id, tenant_id, order_type, dedupe_key,
    stripe_payment_intent_id, stripe_invoice_id, stripe_subscription_id, stripe_checkout_session_id,
    gross_amount_minor, net_paid_amount_minor, currency, commission_rate, commission_amount_minor
  ) values (
    partner_id_in, tenant_id_in, order_type_in, dedupe_key_in,
    stripe_payment_intent_id_in, stripe_invoice_id_in, stripe_subscription_id_in, stripe_checkout_session_id_in,
    gross_amount_minor_in, net_paid_amount_minor_in, currency_in, commission_rate_in, commission_minor
  )
  on conflict (dedupe_key) do nothing
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function record_partner_order(uuid, uuid, text, text, integer, integer, text, numeric, text, text, text, text) from public, anon, authenticated;
-- Intentionally granted to no client role -- only the service-role
-- connection (which bypasses grants/RLS entirely) calls this.

-- ---------------------------------------------------------------------------
-- create_partner_payout_batch: owner-only. Batches every unbatched order
-- for one partner+currency whose hold period has elapsed, as long as the
-- total clears the minimum payout threshold -- mirrors the $50 USD / ~AED
-- 184 minimums from the Phase 1 proposal. Thresholds passed in by the app
-- layer (src/lib/domain/partner-commission.ts) so they stay in one place
-- alongside the hold-period constant, not duplicated in SQL.
-- ---------------------------------------------------------------------------
create or replace function create_partner_payout_batch(
  target_partner_id uuid,
  target_currency text,
  hold_period_days integer,
  min_payout_minor integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_batch_id uuid;
  total_minor integer;
  earliest date;
  latest date;
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  select coalesce(sum(commission_amount_minor), 0), min(created_at)::date, max(created_at)::date
  into total_minor, earliest, latest
  from partner_orders
  where partner_id = target_partner_id
    and currency = target_currency
    and payout_status = 'unbatched'
    and created_at <= now() - make_interval(days => hold_period_days)
  for update;

  if total_minor < min_payout_minor then
    raise exception 'Total unbatched commission (% minor units) is below the % minor unit minimum payout threshold', total_minor, min_payout_minor;
  end if;

  insert into partner_payout_batches (partner_id, currency, period_start, period_end, total_commission_minor, created_by)
  values (target_partner_id, target_currency, earliest, latest, total_minor, auth.uid())
  returning id into new_batch_id;

  update partner_orders
  set payout_status = 'batched', payout_batch_id = new_batch_id
  where partner_id = target_partner_id
    and currency = target_currency
    and payout_status = 'unbatched'
    and created_at <= now() - make_interval(days => hold_period_days);

  return new_batch_id;
end;
$$;

revoke all on function create_partner_payout_batch(uuid, text, integer, integer) from public, anon;
grant execute on function create_partner_payout_batch(uuid, text, integer, integer) to authenticated;

create or replace function confirm_partner_payout_batch(
  target_batch_id uuid,
  transfer_reference_in text,
  transfer_fee_minor_in integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Not authorized';
  end if;

  update partner_payout_batches
  set status = 'confirmed', transfer_reference = transfer_reference_in, transfer_fee_minor = transfer_fee_minor_in, paid_at = now()
  where id = target_batch_id and status <> 'confirmed';

  if not found then
    raise exception 'Batch not found or already confirmed';
  end if;

  update partner_orders set payout_status = 'paid' where payout_batch_id = target_batch_id;
end;
$$;

revoke all on function confirm_partner_payout_batch(uuid, text, integer) from public, anon;
grant execute on function confirm_partner_payout_batch(uuid, text, integer) to authenticated;
