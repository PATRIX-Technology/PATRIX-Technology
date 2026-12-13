-- Supabase Pro best-practices pass: fixes for advisor findings that are
-- safe, additive, and don't change any access-control behavior.
--
-- Not included here (deliberately left for a separate, reviewed change):
--   * the 28 SECURITY DEFINER RPCs flagged as callable by anon/authenticated
--     -- these are this app's intended RPC pattern (each does its own
--     internal auth check, e.g. is_tenant_member/has_tenant_role/
--     is_platform_owner); revoking EXECUTE would break the app.
--   * "multiple permissive policies" on plans/quotas/story_theme_templates/
--     subscriptions/tenant_members/tenant_spend_caps -- consolidating an
--     owner-write policy with a public/tenant-select policy is a pure
--     perf win but touches RLS logic on 6 tables, so it needs its own
--     reviewed migration rather than being bundled in here.
--   * leaked-password protection and Auth's percentage-based DB connection
--     strategy -- both are Supabase Auth dashboard settings, not SQL.

-- 1. Unindexed foreign keys (PERFORMANCE, 16 findings). Safe to add --
--    these are plain covering indexes, no behavior change.
create index if not exists ai_spend_ledger_page_id_idx on public.ai_spend_ledger (page_id);
create index if not exists ai_spend_ledger_story_id_idx on public.ai_spend_ledger (story_id);
create index if not exists audit_logs_actor_user_id_idx on public.audit_logs (actor_user_id);
create index if not exists children_created_by_idx on public.children (created_by);
create index if not exists consent_requests_child_tenant_idx on public.consent_requests (child_id, tenant_id);
create index if not exists consent_requests_requested_by_idx on public.consent_requests (requested_by);
create index if not exists legal_acceptances_tenant_id_idx on public.legal_acceptances (tenant_id);
create index if not exists print_orders_requested_by_idx on public.print_orders (requested_by);
create index if not exists staff_invites_accepted_by_idx on public.staff_invites (accepted_by);
create index if not exists staff_invites_invited_by_idx on public.staff_invites (invited_by);
create index if not exists stories_approved_by_idx on public.stories (approved_by);
create index if not exists stories_child_tenant_idx on public.stories (child_id, tenant_id);
create index if not exists stories_created_by_idx on public.stories (created_by);
create index if not exists story_jobs_page_id_idx on public.story_jobs (page_id);
create index if not exists story_template_suggestions_submitted_by_idx on public.story_template_suggestions (submitted_by);
create index if not exists subscriptions_plan_id_idx on public.subscriptions (plan_id);

-- 2. Auth RLS InitPlan (PERFORMANCE, 6 findings). Wrapping auth.<fn>() in
--    (select ...) lets Postgres evaluate it once per query instead of
--    once per row -- same access logic, just cached. Each policy is
--    dropped and recreated with the identical qual/with_check, only the
--    auth.*() calls rewritten.

drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select on public.profiles
  for select
  using (id = (select auth.uid()) or is_platform_owner());

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists legal_acceptances_self_insert on public.legal_acceptances;
create policy legal_acceptances_self_insert on public.legal_acceptances
  for insert
  with check (user_id = (select auth.uid()));

drop policy if exists legal_acceptances_self_select on public.legal_acceptances;
create policy legal_acceptances_self_select on public.legal_acceptances
  for select
  using (user_id = (select auth.uid()) or is_platform_owner());

drop policy if exists story_template_suggestions_tenant_insert on public.story_template_suggestions;
create policy story_template_suggestions_tenant_insert on public.story_template_suggestions
  for insert
  with check (is_tenant_member(tenant_id) and submitted_by = (select auth.uid()));

drop policy if exists templates_authenticated_select on public.story_theme_templates;
create policy templates_authenticated_select on public.story_theme_templates
  for select
  using ((select auth.role()) = 'authenticated');
