/**
 * Zakah is informational only (see platform_finance_config.zakah_percent
 * in 0064_owner_finance_sadaqah.sql) -- a flat percent of a net
 * zakatable cash balance the founder enters themselves (their actual
 * bank/Wio balance, after whatever liabilities they judge relevant),
 * never auto-derived from in-app revenue tables. This app has no
 * complete revenue ledger (partner_orders only covers partner-sourced
 * orders, not every paid subscription), so computing a real balance
 * in-app would be misleadingly incomplete -- a manual-entry estimate is
 * the honest design here, not a shortcut.
 */
export function computeZakahEstimateMinor(netZakatableBalanceMinor: number, zakahPercent: number): number {
  if (netZakatableBalanceMinor <= 0) return 0;
  return Math.round(netZakatableBalanceMinor * zakahPercent);
}
