import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, createUser, type TestDb } from './db/setup';

/**
 * A partner can edit their own payout_method/payout_details (migration
 * 0063_partner_portal.sql). Migration 0078_partner_mfa.sql required aal2
 * on partners_self_update; migration 0102_partner_mfa_optional.sql
 * reverted that per founder decision -- MFA is now optional (recommended)
 * for partners, same as the regular tenant dashboard, not mandatory like
 * the Owner Portal. See docs/DECISIONS.md "MFA made optional for the
 * Partner Portal". The only thing this policy still enforces is that a
 * partner can only ever touch their own row.
 */
describe('Partner Portal self-update (ownership-only, MFA optional)', () => {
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

  it('allows a partner to update their own payout details at aal1 (no MFA required)', async () => {
    const client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal1' });
    const result = await client.query(
      `update partners set payout_details = '{"iban_last4": "9999"}'::jsonb where id = $1`,
      [partnerId],
    );
    await client.end();
    expect(result.rowCount).toBe(1);

    const { rows } = await db.adminClient.query('select payout_details from partners where id = $1', [partnerId]);
    expect(rows[0].payout_details).toEqual({ iban_last4: '9999' });
  });

  it('also allows a partner to update their own payout details at aal2 (MFA still works if enrolled)', async () => {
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

  it('still blocks a different partner from updating someone else\'s payout details, at either aal', async () => {
    const otherPartnerId = await createUser(db.adminClient, 'Other Partner');
    await db.adminClient.query(
      `insert into partners (id, username, display_name, referral_code) values ($1, $2, $3, $4)`,
      [otherPartnerId, 'otherpartner', 'Other Partner', 'TESTCODE2'],
    );

    const aal1Client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal1' });
    const aal1Result = await aal1Client.query(
      `update partners set payout_details = '{"iban_last4": "0000"}'::jsonb where id = $1`,
      [otherPartnerId],
    );
    await aal1Client.end();
    expect(aal1Result.rowCount).toBe(0);

    const aal2Client = await db.connectAs({ role: 'authenticated', userId: partnerId, aal: 'aal2' });
    const aal2Result = await aal2Client.query(
      `update partners set payout_details = '{"iban_last4": "0000"}'::jsonb where id = $1`,
      [otherPartnerId],
    );
    await aal2Client.end();
    expect(aal2Result.rowCount).toBe(0);
  });
});
