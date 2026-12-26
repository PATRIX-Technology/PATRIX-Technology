-- Adds one item to the Go-Live checklist (0075): switching Gemini API
-- billing from prepaid-only to Pay-as-you-go with budget alerts, so paid
-- customer story generation never stops abruptly once real usage scales
-- past whatever's left on a prepaid balance. Complements the in-app
-- global_spend_cap kill switch (0005, fixed in 0077) -- that cap protects
-- against runaway in-app spend, this item is the billing-account side
-- (Google Cloud Billing budget alerts), a separate control surface.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('gemini_billing_paygo', 'final_qa', 'pending', null)
on conflict (id) do nothing;
