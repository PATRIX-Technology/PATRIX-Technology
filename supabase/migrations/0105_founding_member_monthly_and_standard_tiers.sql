-- ============================================================================
-- 0105_founding_member_monthly_and_standard_tiers.sql
-- Two gaps in the Founding Member program (0049):
--   1. The 40%-style discount only ever applied to ANNUAL billing. A
--      founding member who chose monthly got 0% off. Adds a separate,
--      owner-adjustable monthly rate (default 10%) so a founding spot is
--      worth something on either interval.
--   2. Once the cap is reached, a family tenant who never claimed a spot
--      (and has no partner code) got 0% off, forever. Adds a standing,
--      owner-adjustable discount (default 10%) that applies automatically
--      to every family subscription checkout once the program has closed
--      (get_founding_member_status().is_open = false) -- i.e. "back to
--      standard pricing, with a flat 10% off everything except Single
--      Story" per founder instruction. Never stacks with the founding/
--      partner rates -- src/app/api/billing/checkout/route.ts still takes
--      whichever applicable rate is highest, same as before.
-- ============================================================================

alter table founding_member_program
  add column monthly_discount_percent smallint not null default 10 check (monthly_discount_percent between 1 and 99);

alter table founding_member_program
  add column standard_discount_percent smallint not null default 10 check (standard_discount_percent between 0 and 99);

comment on column founding_member_program.discount_percent is
  'Annual-billing rate for a tenant that actually claimed a Founding Member spot (tenants.founding_member_discount). See monthly_discount_percent for the monthly-billing rate, and standard_discount_percent for the standing post-cap rate.';
comment on column founding_member_program.monthly_discount_percent is
  'Monthly-billing rate for a tenant that claimed a Founding Member spot -- see discount_percent for the annual rate.';
comment on column founding_member_program.standard_discount_percent is
  'Applied automatically to every family subscription checkout (any interval) once the program is closed (claimed-via-story-created count >= cap), regardless of whether that tenant ever claimed a spot. 0 disables it. Never applies to Single Story purchases -- see src/app/api/billing/checkout/single-story/route.ts, which has no discount branch at all.';

-- Same counting rule as 0058's version: claimed/remaining/is_open all
-- count founding_member_claims rows where story_created_at is not null
-- (an actually-created free story), not raw claim rows -- only the two
-- new rate columns are added here. The return row shape is changing (two
-- new OUT columns), which Postgres won't let create or replace do in
-- place -- drop first.
drop function if exists get_founding_member_status();

create function get_founding_member_status()
returns table (
  cap integer,
  claimed integer,
  remaining integer,
  discount_percent smallint,
  monthly_discount_percent smallint,
  standard_discount_percent smallint,
  is_open boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.cap,
    (select count(*) from founding_member_claims where story_created_at is not null)::integer as claimed,
    greatest(
      p.cap - (select count(*) from founding_member_claims where story_created_at is not null)::integer,
      0
    ) as remaining,
    p.discount_percent,
    p.monthly_discount_percent,
    p.standard_discount_percent,
    (select count(*) from founding_member_claims where story_created_at is not null) < p.cap as is_open
  from founding_member_program p
  where p.id = true;
$$;

grant execute on function get_founding_member_status() to anon, authenticated;
