-- ============================================================================
-- 0091_gemini_paid_credits_topups.sql
-- Lets the platform owner manually log each real top-up of prepaid Gemini
-- (Google AI Studio / Cloud Billing) credit, so the Gemini Monitor
-- (/owner/ai-usage) can show remaining balance and an estimated story/image
-- budget alongside the existing in-app spend cap -- which only tracks spend
-- against a cap, never an actual account balance (see "This is not your
-- Gemini billing account" note already on that page).
-- ============================================================================

create table gemini_paid_credits_topups (
  id uuid primary key default gen_random_uuid(),
  amount_usd numeric(10, 2) not null check (amount_usd > 0),
  note text,
  created_at timestamptz not null default now()
);

comment on table gemini_paid_credits_topups is
  'Manually-entered log of real money topped up into the Gemini / Google AI Studio billing account. The owner enters this by hand after checking the real balance on Google''s side -- there is no API integration with Google billing. Summed against ai_spend_ledger (real recorded spend, all-time) to estimate remaining balance.';

alter table gemini_paid_credits_topups enable row level security;

create policy "gemini_paid_credits_topups_owner_only" on gemini_paid_credits_topups
  for all using (is_platform_owner()) with check (is_platform_owner());

-- ---------------------------------------------------------------------------
-- gemini_usage_stats: one round-trip for everything the Gemini Monitor's
-- "paid credits" card needs beyond the topups list itself -- total real
-- spend all-time (ai_spend_ledger is never reset, unlike global_spend_cap's
-- current-period figure), and the real observed average cost per story/
-- image from actually-generated pages, so the "stories left" estimate uses
-- real data instead of the static $1.50/story planning figure in
-- docs/en/pricing.md whenever enough data exists to compute it.
-- security definer + the explicit is_platform_owner() guard (rather than
-- relying on ai_spend_ledger's own per-row RLS) because this aggregates
-- across every tenant's rows at once, same reasoning as can_spend() above.
-- ---------------------------------------------------------------------------
create or replace function gemini_usage_stats()
returns table (
  total_spent_all_time_usd numeric,
  avg_cost_per_story_usd numeric,
  priced_story_count bigint,
  avg_cost_per_image_usd numeric,
  priced_image_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_platform_owner() then
    raise exception 'Only the platform owner can read Gemini usage stats.';
  end if;

  return query
  select
    coalesce((select sum(amount_usd) from ai_spend_ledger), 0)::numeric,
    (select avg(story_total) from (
      select story_id, sum(cost_usd) as story_total
      from story_pages
      where image_status = 'GENERATED'
      group by story_id
    ) per_story)::numeric,
    (select count(*) from (
      select story_id
      from story_pages
      where image_status = 'GENERATED'
      group by story_id
    ) per_story)::bigint,
    (select avg(cost_usd) from story_pages where image_status = 'GENERATED')::numeric,
    (select count(*) from story_pages where image_status = 'GENERATED')::bigint;
end;
$$;
