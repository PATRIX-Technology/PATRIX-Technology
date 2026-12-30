import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { resolveWelcomeEmailLocale, shouldSendWelcomeEmail } from '@/lib/domain/welcome-email';
import { sendWelcomeEmail } from '@/lib/notifications/email';

describe('shouldSendWelcomeEmail', () => {
  it('sends for a regular parent signup once the claim succeeds', () => {
    expect(shouldSendWelcomeEmail({ tenantType: 'family', email: 'parent@example.com', claimed: true })).toBe(true);
  });

  it('does not resend on a repeat/concurrent visit -- the claim comes back false', () => {
    expect(shouldSendWelcomeEmail({ tenantType: 'family', email: 'parent@example.com', claimed: false })).toBe(false);
  });

  it('does not send to a pre-existing tenant backfilled as already sent', () => {
    // A pre-existing tenant's welcome_email_sent_at is backfilled to
    // now() at migration time (0118), so claim_welcome_email_send()
    // always returns false for it -- identical shape to a repeat visit.
    expect(shouldSendWelcomeEmail({ tenantType: 'family', email: 'parent@example.com', claimed: false })).toBe(false);
  });

  it('excludes nursery tenants', () => {
    expect(shouldSendWelcomeEmail({ tenantType: 'nursery', email: 'nursery@example.com', claimed: true })).toBe(false);
  });

  it('excludes partner-only accounts -- no family TenantContext reaches this path at all', () => {
    expect(shouldSendWelcomeEmail({ tenantType: null, email: 'partner@example.com', claimed: true })).toBe(false);
  });

  it('never sends without an email address', () => {
    expect(shouldSendWelcomeEmail({ tenantType: 'family', email: null, claimed: true })).toBe(false);
  });
});

describe('resolveWelcomeEmailLocale', () => {
  it('selects Arabic for ar', () => {
    expect(resolveWelcomeEmailLocale('ar')).toBe('ar');
  });

  it('falls back to English for anything else', () => {
    expect(resolveWelcomeEmailLocale('en')).toBe('en');
    expect(resolveWelcomeEmailLocale('fr')).toBe('en');
  });
});

describe('sendWelcomeEmail', () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.RESEND_API_KEY;

  beforeEach(() => {
    process.env.RESEND_API_KEY = 'test-key';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
  });

  it('sends English copy with no pricing/discount/countdown wording', async () => {
    let capturedBody: { subject: string; text: string } | null = null;
    global.fetch = vi.fn(async (_url, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return { ok: true } as Response;
    }) as unknown as typeof fetch;

    await sendWelcomeEmail('parent@example.com', 'en', 'Sara');

    expect(capturedBody!.subject).toMatch(/Sara/);
    expect(capturedBody!.text).toMatch(/Sara/i);
    expect(capturedBody!.text).not.toMatch(/%|discount|founding|countdown/i);
  });

  it('sends Arabic copy for ar', async () => {
    let capturedBody: { subject: string; text: string } | null = null;
    global.fetch = vi.fn(async (_url, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return { ok: true } as Response;
    }) as unknown as typeof fetch;

    await sendWelcomeEmail('parent@example.com', 'ar', 'سارة');

    expect(capturedBody!.subject).toMatch(/سارة/);
    expect(capturedBody!.text).toMatch(/سارة/);
  });

  it('renders cleanly in English when firstName is empty/whitespace -- no stray comma', async () => {
    let capturedBody: { subject: string; text: string } | null = null;
    global.fetch = vi.fn(async (_url, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return { ok: true } as Response;
    }) as unknown as typeof fetch;

    await sendWelcomeEmail('parent@example.com', 'en', '   ');

    expect(capturedBody!.subject).toBe('Welcome to Ownly 🎉');
    expect(capturedBody!.text.startsWith('Hi there,')).toBe(true);
    expect(capturedBody!.text).not.toMatch(/Hi\s*,/);
  });

  it('renders cleanly in Arabic when firstName is empty/whitespace -- no dangling يا', async () => {
    let capturedBody: { subject: string; text: string } | null = null;
    global.fetch = vi.fn(async (_url, init?: RequestInit) => {
      capturedBody = JSON.parse(init!.body as string);
      return { ok: true } as Response;
    }) as unknown as typeof fetch;

    await sendWelcomeEmail('parent@example.com', 'ar', '');

    expect(capturedBody!.subject).toBe('مرحبًا بك في Ownly 🎉');
    expect(capturedBody!.text.startsWith('أهلًا بك،')).toBe(true);
    expect(capturedBody!.subject).not.toMatch(/يا/);
  });

  it('never throws even when the underlying send fails', async () => {
    global.fetch = vi.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;

    await expect(sendWelcomeEmail('parent@example.com', 'en', 'Sara')).resolves.toBeUndefined();
  });
});
