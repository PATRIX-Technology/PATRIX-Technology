import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, createTenantWithOwner, createUser, type TestDb } from './db/setup';

/**
 * claim_due_offer_countdown_reminders() (migration 0122). Fixes the
 * select-then-update race in runOfferCountdownRemindersOnce
 * (src/lib/jobs/offer-countdown-reminders.ts): two overlapping cron
 * invocations must never both send a reminder email for the same
 * offer_countdowns row. The real HTTP route isn't exercised here --
 * only the atomic claim this fix hinges on, via two concurrent
 * connections racing the same RPC, mirroring how claim_next_story_job()
 * (migration 0006) is relied on elsewhere in this codebase for the
 * same FOR UPDATE SKIP LOCKED guarantee.
 */
describe('claim_due_offer_countdown_reminders (no double-send race)', () => {
  let db: TestDb;
  let tenantId: string;
  let rowId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    const ownerId = await createUser(db.adminClient, 'Owner A');
    tenantId = await createTenantWithOwner(db.adminClient, ownerId, 'Family A', 'family');

    const row = await db.adminClient.query(
      `insert into offer_countdowns (tenant_id, offer_type, expires_at)
       values ($1, 'founding_phase', now() + interval '1 hour')
       returning id`,
      [tenantId],
    );
    rowId = row.rows[0].id;
  }, 60_000);

  afterAll(async () => db.teardown());

  it('claims a due, unclaimed row for exactly one of two concurrent callers', async () => {
    const callerA = await db.connectAs({ role: 'service_role' });
    const callerB = await db.connectAs({ role: 'service_role' });

    const [resultA, resultB] = await Promise.all([
      callerA.query(`select * from claim_due_offer_countdown_reminders()`),
      callerB.query(`select * from claim_due_offer_countdown_reminders()`),
    ]);

    const claimedRows = [...resultA.rows, ...resultB.rows];
    expect(claimedRows).toHaveLength(1);
    expect(claimedRows[0].id).toBe(rowId);

    await callerA.end();
    await callerB.end();
  });

  it('never re-claims the same row once its reminder has been sent', async () => {
    const caller = await db.connectAs({ role: 'service_role' });
    const result = await caller.query(`select * from claim_due_offer_countdown_reminders()`);
    expect(result.rows).toHaveLength(0);
    await caller.end();
  });

  it('is retryable once a claim is released after a failed send, matching runOfferCountdownRemindersOnce', async () => {
    // Simulates what the job does on a caught send failure: release the
    // claim so the next cron tick retries it, instead of the row being
    // silently stuck forever.
    await db.adminClient.query(`update offer_countdowns set reminder_sent_at = null where id = $1`, [rowId]);

    const caller = await db.connectAs({ role: 'service_role' });
    const result = await caller.query(`select * from claim_due_offer_countdown_reminders()`);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].id).toBe(rowId);
    await caller.end();
  });
});
