-- Adds one item to the Go-Live checklist (0075): confirming the real AI
-- image-generation spend cap before launch. Found live during a founder
-- question about Gemini readiness: global_spend_cap.monthly_cap_usd is
-- currently $50, not the $500 the founder confirmed earlier
-- (docs/NEEDS_FROM_ME.md item 5), and period_start has sat unreset for 3
-- months with no code anywhere that rolls it over -- record_ai_spend()
-- (migration 0005) flips kill_switch = true permanently, platform-wide,
-- the instant current_period_spend_usd >= monthly_cap_usd, with no
-- owner-portal UI to fix it afterward (a direct SQL update is the only
-- remedy today). Starts 'pending': this is a genuine open risk, not
-- something already resolved.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('qa_ai_spend_cap', 'final_qa', 'pending', null)
on conflict (id) do nothing;
