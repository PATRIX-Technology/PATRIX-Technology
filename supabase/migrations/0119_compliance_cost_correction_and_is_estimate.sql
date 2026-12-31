-- Corrects the "Fixed Compliance & Accounting" recurring expense
-- template: the accountant/bookkeeping estimate dropped from
-- AED 9,000/yr to AED 1,000/yr -- the founder's own corrected estimate,
-- not an invoiced accountant quote (the SHAMS licence renewal stays
-- AED 7,000/yr, unchanged). New monthly default:
-- (7,000 + 1,000) / 12 = AED 666.67/mo, down from AED 1,333.33/mo.
--
-- The category text itself is NOT renamed -- owner-finance.ts and the
-- owner portal UI don't reference this row by id, only by its exact
-- category string, so renaming it would silently break template
-- lookups. The note is rewritten instead to clarify that Wio
-- Essential's own AED 99/mo account fee already has its own separate
-- "Wio Bank monthly account fee" template row and was never actually
-- folded into this one.
--
-- Also adds is_estimate, a column distinguishing a founder-entered
-- approximation (shown as a visible "Estimate" badge in the owner
-- portal) from a firm, invoiced number -- previously this distinction
-- only lived in freeform note text.
--
-- Per founder instruction: does not touch any owner_expenses row
-- already written for a past or already-applied month --
-- applyMonthlyExpenseTemplatesAction only inserts a template's default
-- into a month that doesn't already have a row for that category, so
-- this migration only affects month(s) not yet applied at the time it
-- runs.

alter table monthly_expense_templates
  add column if not exists is_estimate boolean not null default false;

update monthly_expense_templates
set
  default_amount_minor = 66667,
  is_estimate = true,
  note = 'AED 7,000/yr SHAMS licence renewal (~AED 583.33/mo) + AED 1,000/yr accountant/bookkeeping estimate (~AED 83.33/mo) = AED 666.67/mo. Wio Essential''s own AED 99/mo account fee is tracked separately -- see the "Wio Bank monthly account fee" row -- and was never actually folded into this figure despite this category''s name. Revisit once real SHAMS/accountant invoices exist.'
where category = 'Fixed Compliance & Accounting (SPC + Wio Essential + accounting)';

update monthly_expense_templates
set is_estimate = true
where category = 'Infra & AI (Vercel + Supabase + Gemini API + domain)';
