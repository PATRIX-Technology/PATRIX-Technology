-- Nursery sign-up requires manual approval before any access -- see
-- docs/DECISIONS.md "Nursery sign-up requires manual approval before any
-- access". Three changes:
--
-- 1. create_tenant() (nursery sign-up only -- create_family_tenant is
--    untouched, family behaviour is unchanged) now inserts its
--    subscriptions row with status 'pending_approval' instead of relying
--    on the table's 'trialing' default. The founder activates a nursery
--    (to 'trialing' or 'active' + a plan) from
--    /owner/subscriptions/nursery after reviewing and signing a
--    contract -- TenantSubscriptionControl already supports this, no
--    change needed there beyond showing the new status.
--
-- 2. create_story() now raises a clear exception if the tenant's
--    subscription is still 'pending_approval', before the existing
--    consent/quota checks -- the actual server-side enforcement for
--    story creation (the dashboard layout hiding the UI is not a
--    security boundary on its own).
--
-- 3. print_orders_tenant_insert's RLS policy gets the same check added
--    directly in the database, not just the app-layer tenantType check
--    already in /api/print-orders/checkout -- RLS is the real boundary
--    here since print_orders has no insert-time RPC to put the check in.

create or replace function create_tenant(tenant_name text, tenant_slug text, owner_full_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_tenant_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Must be authenticated to create a tenant';
  end if;

  insert into profiles (id, full_name)
  values (auth.uid(), owner_full_name)
  on conflict (id) do nothing;

  insert into tenants (name, slug)
  values (tenant_name, tenant_slug)
  returning id into new_tenant_id;

  insert into tenant_members (tenant_id, user_id, role)
  values (new_tenant_id, auth.uid(), 'nursery_owner');

  insert into subscriptions (tenant_id, status) values (new_tenant_id, 'pending_approval');

  return new_tenant_id;
end;
$$;

create or replace function create_story(
  target_tenant_id uuid,
  target_child_id uuid,
  target_theme_key text,
  target_locale app_locale,
  target_avatar_config jsonb,
  target_pronoun pronoun_type,
  pages jsonb,
  target_bilingual boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  child_row children%rowtype;
  new_story_id uuid;
  quota_ok boolean;
  page_rec jsonb;
  new_page_id uuid;
begin
  if not is_tenant_member(target_tenant_id) then
    raise exception 'Not authorized for this tenant';
  end if;

  if (select status from subscriptions where tenant_id = target_tenant_id) = 'pending_approval' then
    raise exception 'This account is pending approval. Our team will contact you to activate it before stories can be created.';
  end if;

  select * into child_row from children
  where id = target_child_id and tenant_id = target_tenant_id;
  if child_row.id is null then
    raise exception 'Child not found for this tenant';
  end if;

  if child_row.consent_status <> 'granted' then
    raise exception 'A story cannot be created until this child''s parent has granted consent.';
  end if;

  select consume_story_quota(target_tenant_id) into quota_ok;
  if not quota_ok then
    raise exception 'This organisation has used all the stories included in its current plan period.';
  end if;

  insert into stories (
    tenant_id, child_id, theme_key, locale, status,
    avatar_config_snapshot, pronoun_snapshot, created_by, bilingual
  )
  values (
    target_tenant_id, target_child_id, target_theme_key, target_locale, 'QUEUED',
    target_avatar_config, target_pronoun, auth.uid(), target_bilingual
  )
  returning id into new_story_id;

  for page_rec in select * from jsonb_array_elements(pages)
  loop
    insert into story_pages (story_id, page_number, text, text_ar, image_prompt)
    values (
      new_story_id,
      (page_rec ->> 'page_number')::int,
      page_rec ->> 'text',
      page_rec ->> 'text_ar',
      page_rec ->> 'image_prompt'
    )
    returning id into new_page_id;

    insert into story_jobs (story_id, page_id, job_type)
    values (new_story_id, new_page_id, 'GENERATE_PAGE_IMAGE');
  end loop;

  update stories set status = 'GENERATING' where id = new_story_id;

  return new_story_id;
end;
$$;

grant execute on function create_story(uuid, uuid, text, app_locale, jsonb, pronoun_type, jsonb, boolean) to authenticated;

drop policy if exists "print_orders_tenant_insert" on print_orders;
create policy "print_orders_tenant_insert" on print_orders
  for insert with check (
    is_tenant_member(tenant_id)
    and status = 'pending'
    and (select status from subscriptions where tenant_id = print_orders.tenant_id) <> 'pending_approval'
  );
