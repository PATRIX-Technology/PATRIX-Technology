-- ============================================================================
-- 0065_partner_application_self_status.sql
-- partner_applications (0063) has no client select policy at all -- only
-- is_platform_owner() can read it directly, since an application carries
-- an email address before any account/auth link is verified. An
-- applicant still needs to see their own status once signed in (pending
-- / rejected+reason / nothing yet), so this adds a narrow, safe read
-- path: a SECURITY DEFINER RPC that matches by the CALLER's own verified
-- auth.users.email, never a broad RLS select policy that would expose
-- every applicant's email/pitch to anyone who finds the right query.
-- ============================================================================

create or replace function get_my_partner_application_status()
returns table (status text, rejection_reason text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select pa.status, pa.rejection_reason, pa.created_at
  from partner_applications pa
  join auth.users u on lower(u.email) = lower(pa.email)
  where u.id = auth.uid()
  order by pa.created_at desc
  limit 1;
$$;

grant execute on function get_my_partner_application_status() to authenticated;
