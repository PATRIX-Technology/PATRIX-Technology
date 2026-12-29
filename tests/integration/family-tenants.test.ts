import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, createUser, type TestDb } from './db/setup';

describe('family tenants (Phase 4 scaffolding)', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 60_000);

  afterAll(async () => db.teardown());

  it('create_family_tenant creates a family-typed tenant, an owner membership, a zero quota (no free trial), and a trialing subscription', async () => {
    const userId = await createUser(db.adminClient, 'Amina');
    const client = await db.connectAs({ role: 'authenticated', userId });

    const { rows } = await client.query(
      `select create_family_tenant($1, $2) as tenant_id`,
      ["Amina's Family", 'Amina'],
    );
    const tenantId = rows[0].tenant_id;
    await client.end();

    const tenant = await db.adminClient.query('select tenant_type from tenants where id = $1', [tenantId]);
    expect(tenant.rows[0].tenant_type).toBe('family');

    const membership = await db.adminClient.query(
      'select role from tenant_members where tenant_id = $1 and user_id = $2',
      [tenantId, userId],
    );
    expect(membership.rows[0].role).toBe('nursery_owner');

    const quota = await db.adminClient.query(
      'select stories_included_this_period from quotas where tenant_id = $1',
      [tenantId],
    );
    // No free trial story -- see docs/DECISIONS.md "Removing the free
    // trial story". A brand-new family account starts at 0, not 1.
    expect(quota.rows[0].stories_included_this_period).toBe(0);

    const subscription = await db.adminClient.query(
      'select status, plan_id from subscriptions where tenant_id = $1',
      [tenantId],
    );
    expect(subscription.rows).toHaveLength(1);
    expect(subscription.rows[0].status).toBe('trialing');
    expect(subscription.rows[0].plan_id).toBeNull();
  });

  it('auto-grants consent for a child added under a family tenant', async () => {
    const userId = await createUser(db.adminClient, 'Yusuf');
    const client = await db.connectAs({ role: 'authenticated', userId });
    const { rows } = await client.query(`select create_family_tenant($1, $2) as tenant_id`, [
      "Yusuf's Family",
      'Yusuf',
    ]);
    const tenantId = rows[0].tenant_id;

    const child = await client.query(
      `insert into children (tenant_id, first_name, pronoun, nationality) values ($1, 'Layla', 'she', 'other') returning consent_status`,
      [tenantId],
    );
    expect(child.rows[0].consent_status).toBe('granted');
    await client.end();
  });

  it('does NOT auto-grant consent for a child added under a nursery tenant (trigger is a no-op there)', async () => {
    const userId = await createUser(db.adminClient, 'Nursery Owner');
    const client = await db.connectAs({ role: 'authenticated', userId });
    const { rows } = await client.query(`select create_tenant($1, $2, $3) as tenant_id`, [
      'Test Nursery',
      `test-nursery-${userId.slice(0, 8)}`,
      'Nursery Owner',
    ]);
    const tenantId = rows[0].tenant_id;

    const child = await client.query(
      `insert into children (tenant_id, first_name, pronoun, nationality) values ($1, 'Omar', 'he', 'other') returning consent_status`,
      [tenantId],
    );
    expect(child.rows[0].consent_status).toBe('not_requested');
    await client.end();
  });

  it('create_tenant ties a new nursery to a pending_approval subscription, not trialing -- see docs/DECISIONS.md "Nursery sign-up requires manual approval before any access"', async () => {
    const userId = await createUser(db.adminClient, 'Another Nursery Owner');
    const client = await db.connectAs({ role: 'authenticated', userId });
    const { rows } = await client.query(`select create_tenant($1, $2, $3) as tenant_id`, [
      'Another Test Nursery',
      `another-test-nursery-${userId.slice(0, 8)}`,
      'Another Nursery Owner',
    ]);
    const tenantId = rows[0].tenant_id;
    await client.end();

    const subscription = await db.adminClient.query(
      'select status, plan_id, stripe_customer_id from subscriptions where tenant_id = $1',
      [tenantId],
    );
    expect(subscription.rows).toHaveLength(1);
    expect(subscription.rows[0].status).toBe('pending_approval');
    expect(subscription.rows[0].plan_id).toBeNull();
    expect(subscription.rows[0].stripe_customer_id).toBeNull();
  });

  it('a family tenant is isolated from another family tenant exactly like a nursery is', async () => {
    const ownerAId = await createUser(db.adminClient, 'Family A Owner');
    const clientA = await db.connectAs({ role: 'authenticated', userId: ownerAId });
    const tenantARow = await clientA.query(`select create_family_tenant($1, $2) as tenant_id`, [
      'Family A',
      'Owner A',
    ]);
    const tenantAId = tenantARow.rows[0].tenant_id;
    await clientA.query(
      `insert into children (tenant_id, first_name, pronoun, nationality) values ($1, 'Kid A', 'she', 'other')`,
      [tenantAId],
    );
    await clientA.end();

    const ownerBId = await createUser(db.adminClient, 'Family B Owner');
    const clientB = await db.connectAs({ role: 'authenticated', userId: ownerBId });
    const { rows } = await clientB.query('select id from children where tenant_id = $1', [tenantAId]);
    expect(rows).toHaveLength(0);
    await clientB.end();
  });

  it('a family tenant member can self-grant photo consent directly, without the nursery request/respond flow', async () => {
    // Mirrors exactly what uploadChildPhotoAction does for a family
    // tenant on first upload: insert a consent_requests row with
    // status='granted' and scope.photo=true in one step, rather than
    // create_family_tenant's own auto-grant (which only ever sets
    // children.consent_status, not a photo-scoped consent_requests row —
    // see docs/DECISIONS.md "Family photo consent: a single checkbox at
    // upload time").
    const ownerId = await createUser(db.adminClient, 'Photo Family Owner');
    const client = await db.connectAs({ role: 'authenticated', userId: ownerId });
    const tenantRow = await client.query(`select create_family_tenant($1, $2) as tenant_id`, [
      'Photo Family',
      'Photo Owner',
    ]);
    const tenantId = tenantRow.rows[0].tenant_id;
    const childRow = await client.query(
      `insert into children (tenant_id, first_name, pronoun, nationality) values ($1, 'Sara', 'she', 'other') returning id`,
      [tenantId],
    );
    const childId = childRow.rows[0].id;

    const before = await client.query('select has_granted_photo_consent($1) as granted', [childId]);
    expect(before.rows[0].granted).toBe(false);

    await client.query(
      `insert into consent_requests (tenant_id, child_id, token_hash, scope, status, requested_by, responded_at)
       values ($1, $2, $3, $4, 'granted', $5, now())`,
      [tenantId, childId, `test-hash-${childId}`, { story: true, photo: true }, ownerId],
    );

    const after = await client.query('select has_granted_photo_consent($1) as granted', [childId]);
    expect(after.rows[0].granted).toBe(true);
    await client.end();
  });

  it('does NOT let a different tenant borrow another tenant\'s granted photo consent (migration 0032)', async () => {
    // Regression test: has_granted_photo_consent(childId) used to check
    // only whether ANY child with that id had granted photo consent,
    // with no check that the CALLER belonged to that child's tenant.
    // uploadChildPhotoAction takes childId as raw form input, so a
    // tenant member could submit another tenant's (granted) child id
    // and skip their own tenant's consent gate entirely.
    const ownerId = await createUser(db.adminClient, 'Photo Family Owner 2');
    const client = await db.connectAs({ role: 'authenticated', userId: ownerId });
    const tenantRow = await client.query(`select create_family_tenant($1, $2) as tenant_id`, [
      'Photo Family 2',
      'Photo Owner 2',
    ]);
    const tenantId = tenantRow.rows[0].tenant_id;
    const childRow = await client.query(
      `insert into children (tenant_id, first_name, pronoun, nationality) values ($1, 'Nour', 'she', 'other') returning id`,
      [tenantId],
    );
    const childId = childRow.rows[0].id;
    await client.query(
      `insert into consent_requests (tenant_id, child_id, token_hash, scope, status, requested_by, responded_at)
       values ($1, $2, $3, $4, 'granted', $5, now())`,
      [tenantId, childId, `test-hash-2-${childId}`, { story: true, photo: true }, ownerId],
    );
    await client.end();

    const otherOwnerId = await createUser(db.adminClient, 'Unrelated Family Owner');
    const otherClient = await db.connectAs({ role: 'authenticated', userId: otherOwnerId });
    await otherClient.query(`select create_family_tenant($1, $2) as tenant_id`, [
      'Unrelated Family',
      'Unrelated Owner',
    ]);

    const result = await otherClient.query('select has_granted_photo_consent($1) as granted', [childId]);
    expect(result.rows[0].granted).toBe(false);
    await otherClient.end();
  });
});
