-- go_live_checklist_items: an interactive, persisted launch checklist for
-- the Owner Portal (/owner/go-live). Item copy (title/why-it-matters/
-- what-to-do, bilingual) lives in src/messages/{en,ar}.json keyed by this
-- table's `id`, NOT in the database -- this table only stores per-item
-- STATE (status/notes/timestamps), same separation as every other
-- bilingual UI in this app. Rows are a fixed, pre-seeded set (the
-- founder's actual go-live steps); the app only ever UPDATEs a row's
-- status/notes, never inserts/deletes, so there is no app-facing insert
-- policy.
--
-- Owner-only in both directions (select + update), same is_platform_owner()
-- convention as every other owner-only table (contact_messages, 0074;
-- demo_requests, 0028).
create table go_live_checklist_items (
  id text primary key,
  section text not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'blocked')),
  notes text,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table go_live_checklist_items enable row level security;
alter table go_live_checklist_items force row level security;

create policy "platform owner can read go-live checklist" on go_live_checklist_items
  for select using (is_platform_owner());

create policy "platform owner can update go-live checklist" on go_live_checklist_items
  for update using (is_platform_owner()) with check (is_platform_owner());

comment on table go_live_checklist_items is
  'Interactive Go-Live checklist state (Owner Portal /owner/go-live). Item copy lives in src/messages/*.json keyed by id; this table only holds status/notes/timestamps. Owner-only read+update; the app never inserts or deletes rows.';

-- Seed every item. Only `email_dns_verified` starts pre-checked: it is the
-- one item here that is literally, fully done as described (ownlystories.com
-- DNS verified on Vercel DNS, Resend domain status "verified", noreply@
-- sending + reply_to wired) -- see docs/DECISIONS.md "Resend custom domain +
-- reply-to routing". Everything else is either a genuine production-cutover
-- step not yet taken (by design -- see docs/NEEDS_FROM_ME.md "nothing here
-- should ever go live without your explicit say-so"), or a manual/external
-- check only the founder can actually perform, so it starts 'pending'.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('legal_trade_license', 'legal_banking', 'pending', null),
  ('legal_wio_bank', 'legal_banking', 'pending', null),
  ('legal_partner_terms', 'legal_banking', 'pending', null),
  ('stripe_live_keys', 'stripe_cutover', 'pending', null),
  ('stripe_live_prices', 'stripe_cutover', 'pending', null),
  ('stripe_live_webhook', 'stripe_cutover', 'pending', null),
  ('stripe_live_test_purchase', 'stripe_cutover', 'pending', null),
  ('cleanup_demo_records', 'data_cleanup', 'pending', null),
  ('cleanup_finance_entries', 'data_cleanup', 'pending', null),
  ('email_dns_verified', 'email_domain', 'done', now()),
  ('email_contact_live_test', 'email_domain', 'pending', null),
  ('support_whatsapp_mobile', 'email_domain', 'pending', null),
  ('qa_supabase_backups', 'final_qa', 'pending', null),
  ('qa_pnl_report', 'final_qa', 'pending', null),
  ('qa_bilingual_smoke_test', 'final_qa', 'pending', null),
  ('qa_announce_launch', 'final_qa', 'pending', null)
on conflict (id) do nothing;
