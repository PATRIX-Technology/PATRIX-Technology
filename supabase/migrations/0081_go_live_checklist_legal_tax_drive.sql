-- Adds three items to the Go-Live checklist's legal_banking section (0075):
-- UAE Corporate Tax registration, appointing an accountant, and organizing
-- official company documents in Drive. All three are prerequisites the
-- founder flagged as outstanding, independent of the trade-license/Wio/
-- partner-terms items already seeded there.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('legal_corporate_tax_registration', 'legal_banking', 'pending', null),
  ('legal_accountant_appointment', 'legal_banking', 'pending', null),
  ('legal_documents_drive', 'legal_banking', 'pending', null)
on conflict (id) do nothing;
