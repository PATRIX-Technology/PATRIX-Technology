-- contact_messages: public "Contact us" form submissions (src/lib/actions/contact.ts,
-- src/app/[locale]/contact/page.tsx) -- same shape as demo_requests (migration 0028):
-- an insert-only RLS policy open to anon/authenticated is the right tool for a
-- genuinely public write, with the action's own IP rate limit + honeypot field as
-- the spam defence on top of it. Nobody but the platform owner can ever read a row
-- back.
create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  message text not null,
  locale text not null,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

alter table contact_messages enable row level security;
alter table contact_messages force row level security;

create policy "anyone can submit a contact message" on contact_messages
  for insert to anon, authenticated
  with check (true);

create policy "platform owner can read contact messages" on contact_messages
  for select using (is_platform_owner());

comment on table contact_messages is
  'Contact Us form submissions. Anyone can INSERT (a public contact form); only the platform owner can read rows back.';
