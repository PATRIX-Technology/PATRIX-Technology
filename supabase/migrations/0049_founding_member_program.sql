-- ============================================================================
-- 0049_founding_member_program.sql
-- B2C "Founding Member" launch program for family tenants: a capped number
-- of spots (default 20, adjustable from /owner) each granting 1 free
-- personalized story + a configurable annual discount (default 40%).
--
-- Mirrors the existing Founding Partner mechanism (0044/0045) in spirit,
-- but kept as its own, separate column/tables rather than reusing
-- founding_partner_discount/special_discount_percent -- those are
-- nursery-focused, manually-toggled-per-tenant, and have different Stripe
-- coupon/billing-interval handling. This program is self-serve (a verified
-- family user claims it themselves, once, via claim_founding_member_spot)
-- and annual-only.
-- ============================================================================

-- Singleton config row: cap + discount_percent, both adjustable by the
-- platform owner from /owner/subscriptions. Read live everywhere (checkout,
-- the public status RPC) so nothing drifts from what's actually configured.
create table founding_member_program (
  id boolean primary key default true,
  cap integer not null default 20 check (cap >= 0),
  discount_percent smallint not null default 40 check (discount_percent between 1 and 99),
  updated_at timestamptz not null default now(),
  constraint founding_member_program_singleton check (id)
);

insert into founding_member_program (id) values (true);

alter table founding_member_program enable row level security;

-- Non-sensitive config -- readable by anyone so the checkout route and the
-- public spots-remaining display can read it live without a service role.
create policy founding_member_program_select on founding_member_program
  for select using (true);

create policy founding_member_program_owner_update on founding_member_program
  for update using (is_platform_owner()) with check (is_platform_owner());

-- One row per tenant that has claimed its spot. The primary key on
-- tenant_id IS the database-level "free_trial_used" lock -- a second claim
-- attempt for the same tenant simply fails to insert, race-proof under
-- concurrent requests (unlike an app-level boolean check-then-set).
create table founding_member_claims (
  tenant_id uuid primary key references tenants (id) on delete cascade,
  whatsapp_number text,
  verification_method text not null check (verification_method in ('google_oauth', 'email_whatsapp')),
  claimed_at timestamptz not null default now()
);

alter table founding_member_claims enable row level security;

-- No public select policy: claim rows can carry a WhatsApp number (PII),
-- so the public counter is served only via the SECURITY DEFINER
-- get_founding_member_status() RPC below, never raw table access. The
-- owner dashboard can still see claims directly.
create policy founding_member_claims_owner_select on founding_member_claims
  for select using (is_platform_owner());

-- Zero-AI-cost fallback once the cap is reached -- just an email (+ optional
-- WhatsApp number) on file, no story generation involved.
create table founding_member_waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  whatsapp_number text,
  created_at timestamptz not null default now()
);

alter table founding_member_waitlist enable row level security;

create policy founding_member_waitlist_insert on founding_member_waitlist
  for insert with check (true);

create policy founding_member_waitlist_owner_select on founding_member_waitlist
  for select using (is_platform_owner());

alter table tenants add column founding_member_discount boolean not null default false;

comment on column tenants.founding_member_discount is
  'Set automatically by claim_founding_member_spot() when a family tenant claims its Founding Member spot. Applied at checkout as an annual-only discount, read live from founding_member_program.discount_percent -- see src/app/api/billing/checkout/route.ts.';

-- Public-safe counter: cap, claimed count, remaining, discount_percent,
-- and whether the program is still open. Deliberately returns nothing
-- about who has claimed -- no PII leaves this function.
create or replace function get_founding_member_status()
returns table (
  cap integer,
  claimed integer,
  remaining integer,
  discount_percent smallint,
  is_open boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.cap,
    (select count(*) from founding_member_claims)::integer as claimed,
    greatest(p.cap - (select count(*) from founding_member_claims)::integer, 0) as remaining,
    p.discount_percent,
    (select count(*) from founding_member_claims) < p.cap as is_open
  from founding_member_program p
  where p.id = true;
$$;

grant execute on function get_founding_member_status() to anon, authenticated;

-- Claims a Founding Member spot for the caller's own family tenant:
--   - must be a member of target_tenant_id, which must be a family tenant
--   - must not have already claimed (tenant_id PK enforces this)
--   - must be within the cap
--   - must be verified: signed in with Google, OR have a confirmed email
--     plus a WhatsApp number supplied here (no Twilio/SMS involved either
--     way -- that verification path stays deferred per the phone-auth flag)
-- On success: records the claim, flags the tenant for the checkout
-- discount, and grants exactly 1 free story credit by incrementing the
-- tenant's existing quota row -- the story is then created through the
-- completely unmodified create_story/createStoryAction flow.
create or replace function claim_founding_member_spot(
  target_tenant_id uuid,
  whatsapp_number_in text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_type tenant_type;
  v_cap integer;
  v_claimed integer;
  v_is_google boolean;
  v_email_confirmed boolean;
  v_method text;
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized for this account';
  end if;

  select tenant_type into v_tenant_type from tenants where id = target_tenant_id;
  if v_tenant_type is distinct from 'family' then
    raise exception 'The Founding Member offer is only available on family accounts';
  end if;

  if exists (select 1 from founding_member_claims where tenant_id = target_tenant_id) then
    raise exception 'This account has already claimed its Founding Member spot';
  end if;

  select cap into v_cap from founding_member_program where id = true;
  select count(*) into v_claimed from founding_member_claims;
  if v_claimed >= v_cap then
    raise exception 'No Founding Member spots remain';
  end if;

  select exists (
    select 1 from auth.identities
    where user_id = auth.uid() and provider = 'google'
  ) into v_is_google;

  select (email_confirmed_at is not null) into v_email_confirmed
  from auth.users where id = auth.uid();

  if v_is_google then
    v_method := 'google_oauth';
  elsif coalesce(v_email_confirmed, false) and whatsapp_number_in is not null and length(trim(whatsapp_number_in)) > 0 then
    v_method := 'email_whatsapp';
  else
    raise exception 'Verify your email and add a WhatsApp number, or sign in with Google, to claim this spot';
  end if;

  insert into founding_member_claims (tenant_id, whatsapp_number, verification_method)
  values (target_tenant_id, whatsapp_number_in, v_method);

  update tenants set founding_member_discount = true where id = target_tenant_id;

  insert into quotas (tenant_id, stories_included_this_period, stories_used_this_period)
  values (target_tenant_id, 1, 0)
  on conflict (tenant_id) do update
    set stories_included_this_period = quotas.stories_included_this_period + 1;

  return true;
end;
$$;

grant execute on function claim_founding_member_spot(uuid, text) to authenticated;
