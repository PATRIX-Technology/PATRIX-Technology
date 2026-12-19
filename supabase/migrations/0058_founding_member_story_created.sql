-- ============================================================================
-- 0058_founding_member_story_created.sql
-- Distinguishes "claimed the Founding Member spot" (reserved, see 0049)
-- from "actually created their free story" (consumed it). Per founder
-- decision: the public 20-spot counter, the claim_founding_member_spot()
-- cap check, and the dashboard's pricing gate should all track completed
-- free stories, not mere claim clicks -- a tenant that claims but never
-- gets around to creating their story should not count against the 20,
-- and should keep seeing the Founding Member card (not pricing) until
-- they do.
-- ============================================================================

alter table founding_member_claims add column story_created_at timestamptz;

comment on column founding_member_claims.story_created_at is
  'Set once, by mark_founding_member_story_created(), the first time this tenant''s free-trial story (stories.is_free_trial) is actually created -- NOT at claim time. get_founding_member_status() and claim_founding_member_spot()''s cap check both count rows where this is set, not raw claim rows, so the public spots-used counter reflects completed free stories, not clicks. See src/lib/actions/stories.ts (createStoryAction).';

-- Same shape as 0049's version, just counting story_created_at is not null
-- instead of every claim row.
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
    (select count(*) from founding_member_claims where story_created_at is not null)::integer as claimed,
    greatest(
      p.cap - (select count(*) from founding_member_claims where story_created_at is not null)::integer,
      0
    ) as remaining,
    p.discount_percent,
    (select count(*) from founding_member_claims where story_created_at is not null) < p.cap as is_open
  from founding_member_program p
  where p.id = true;
$$;

grant execute on function get_founding_member_status() to anon, authenticated;

-- Same body as 0049's version, with only the cap check's counting changed
-- to match get_founding_member_status() above -- a tenant can still claim
-- (reserve a credit + the discount flag) as long as fewer than `cap`
-- free stories have actually been created, even while more than `cap`
-- tenants hold an unused claim.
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
  select count(*) into v_claimed from founding_member_claims where story_created_at is not null;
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

-- Marks the tenant's free-trial story as actually created. Called once,
-- right after createStoryAction tags a story is_free_trial = true (see
-- src/lib/actions/stories.ts) -- idempotent via the `where story_created_at
-- is null` guard, so a tenant only ever gets one free trial story anyway
-- and this never overwrites an earlier timestamp.
create or replace function mark_founding_member_story_created(target_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized for this account';
  end if;

  update founding_member_claims
  set story_created_at = now()
  where tenant_id = target_tenant_id and story_created_at is null;
end;
$$;

grant execute on function mark_founding_member_story_created(uuid) to authenticated;
