import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, createUser, type TestDb } from './db/setup';

/**
 * A partner can edit their own payout_method/payout_details (migration
 * 0063_partner_portal.sql) -- a compromised aal1 session should not be
 * able to redirect a future payout. Migration 0078_partner_mfa.sql
 * requires aal2 on partners_self_update, matching is_platform_owner()'s
 * own aal2 requirement (0031).
 */
describe('Partner Portal MFA (hard requirement on self-update)', () => {
  let db: TestDb;
  let partnerId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    partnerId = await createUser(db.adminClient, 'Test Partner');
    await db.adminClient.query(
      `insert into partners (id, username, display_name, referral_code) values ($1, $2, $3, $4)`,
      [partnerId, 'testpartner', 'Test Partner', 'TESTCODE1'],
    );
  }, 60_000);

  afterAll(async () => db.teardown());

  it('blocks a partner from updating their own payout details at aal1 (no MFA step-up)', async () => {
    const client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal1' });
    const result = await client.query(
      `update partners set payout_details = '{"iban_last4": "9999"}'::jsonb where id = $1`,
      [partnerId],
    );
    await client.end();
    // RLS silently filters the row rather than throwing -- 0 rows affected.
    expect(result.rowCount).toBe(0);

    const { rows } = await db.adminClient.query('select payout_details from partners where id = $1', [partnerId]);
    expect(rows[0].payout_details).toEqual({});
  });

  it('allows a partner to update their own payout details at aal2 (completed MFA)', async () => {
    const client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal2' });
    const result = await client.query(
      `update partners set payout_details = '{"iban_last4": "1234"}'::jsonb where id = $1`,
      [partnerId],
    );
    await client.end();
    expect(result.rowCount).toBe(1);

    const { rows } = await db.adminClient.query('select payout_details from partners where id = $1', [partnerId]);
    expect(rows[0].payout_details).toEqual({ iban_last4: '1234' });
  });

  it('still blocks a different partner from updating someone else\'s payout details, even at aal2', async () => {
    const otherPartnerId = await createUser(db.adminClient, 'Other Partner');
    await db.adminClient.query(
      `insert into partners (id, username, display_name, referral_code) values ($1, $2, $3, $4)`,
      [otherPartnerId, 'otherpartner', 'Other Partner', 'TESTCODE2'],
    );

    const client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal2' });
    const result = await client.query(
      `update partners set payout_details = '{"iban_last4": "0000"}'::jsonb where id = $1`,
      [otherPartnerId],
    );
    await client.end();
    expect(result.rowCount).toBe(0);
  });
});
