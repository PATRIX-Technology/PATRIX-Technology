-- Wio Bank's own monthly account/statement fee (AED 99/mo) was never a
-- line item anywhere -- the "Fixed Compliance & Accounting" row's own
-- note (0082) explicitly flagged this gap: "Does not separately price
-- Wio Essential's own account fees -- fold those in here once known."
-- Now known, so added as its own template row rather than folded into
-- that bundled line, so it stays separately visible/editable. A flat
-- bank service fee (not interest/riba), so a normal halal operating
-- expense -- nothing special needed here for that.
insert into monthly_expense_templates (category, default_amount_minor, is_variable, active, note)
values (
  'Wio Bank monthly account fee',
  9900,
  false,
  true,
  'AED 99/mo flat account/statement fee -- a service fee, not interest, so a normal operating cost.'
);
