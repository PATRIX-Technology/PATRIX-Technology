import 'server-only';
import type Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isStripeLiveMode } from './stripe';

// Re-sync from 5 minutes before the last-seen transaction, not exactly
// from it — Stripe balance transactions can settle slightly out of
// order, so this tolerates that without any risk of actually double
// -counting: stripe_fee_sync_entries.stripe_balance_transaction_id is
// unique, and every insert below is on_conflict do-nothing.
const RESYNC_OVERLAP_SECONDS = 300;

// Safety cap on how many transactions one invocation will walk, so a
// first-ever sync on an account with a large backlog can never turn
// into an unbounded loop inside a single request. At this stage
// (pre-revenue, sandbox-only) this ceiling is never remotely
// approached; raise it if real transaction volume ever gets close.
const MAX_TRANSACTIONS_PER_RUN = 1000;

export interface StripeFeeSyncResult {
  fetched: number;
  inserted: number;
  livemode: boolean;
}

/**
 * Pulls every Stripe balance transaction (charge, refund, dispute,
 * adjustment — anything Stripe attaches a real `fee` to) created since
 * the last successful sync, and upserts it into stripe_fee_sync_entries.
 * owner-finance.ts sums fee_minor from this table as the authoritative
 * "Stripe fees" P&L cost line — see docs/DECISIONS.md "Automated Stripe
 * fee sync".
 *
 * Tagged with isStripeLiveMode() (the deployment's own current Stripe
 * mode), never a per-transaction field — BalanceTransaction has no
 * `livemode` of its own in Stripe's API; which mode every transaction a
 * single API key can see belongs to is exactly the mode that key is in.
 */
export async function syncStripeFees(
  stripe: Stripe,
  serviceClient: SupabaseClient,
): Promise<StripeFeeSyncResult> {
  const livemode = isStripeLiveMode();

  const { data: state } = await serviceClient
    .from('stripe_fee_sync_state')
    .select('last_synced_created_at')
    .eq('id', true)
    .maybeSingle();

  const lastSyncedAt = state?.last_synced_created_at
    ? Math.floor(new Date(state.last_synced_created_at).getTime() / 1000)
    : null;
  const createdGte = lastSyncedAt !== null ? Math.max(0, lastSyncedAt - RESYNC_OVERLAP_SECONDS) : undefined;

  // stripe.balanceTransactions.list() returns an ApiListPromise, which is
  // both a Promise AND carries autoPagingToArray -- awaiting it first
  // (as you would any other Stripe list call) resolves it to a plain
  // Response object and loses that method, so call it directly on the
  // unresolved list promise instead.
  const all = await stripe.balanceTransactions
    .list(createdGte !== undefined ? { created: { gte: createdGte }, limit: 100 } : { limit: 100 })
    .autoPagingToArray({ limit: MAX_TRANSACTIONS_PER_RUN });

  let maxCreated = lastSyncedAt ?? 0;
  let inserted = 0;

  for (const txn of all) {
    maxCreated = Math.max(maxCreated, txn.created);
    // fee is 0 for plenty of transaction types (e.g. a payout or a plain
    // transfer) -- still synced for completeness/audit, but only
    // non-zero fees ever change the P&L total, so nothing is skipped
    // here rather than filtered at read time.
    const { error } = await serviceClient.from('stripe_fee_sync_entries').insert({
      stripe_balance_transaction_id: txn.id,
      type: txn.type,
      fee_minor: txn.fee,
      net_minor: txn.net,
      gross_minor: txn.amount,
      currency: txn.currency.toUpperCase(),
      livemode,
      description: txn.description,
      stripe_created_at: new Date(txn.created * 1000).toISOString(),
    });
    // 23505 = unique violation on stripe_balance_transaction_id -- this
    // transaction was already synced on a previous (possibly overlapping)
    // run, a harmless no-op, not a real failure.
    if (!error) inserted++;
    else if (error.code !== '23505') throw error;
  }

  if (all.length > 0) {
    await serviceClient
      .from('stripe_fee_sync_state')
      .update({ last_synced_created_at: new Date(maxCreated * 1000).toISOString(), updated_at: new Date().toISOString() })
      .eq('id', true);
  }

  return { fetched: all.length, inserted, livemode };
}
