'use client';

import { useState } from 'react';
import { grantFamilyTenantAction } from '@/lib/actions/owner-users';

/**
 * One row's "Actions" cell on the Nursery users tab -- lets the owner
 * give that login a second, family tenant (see
 * 0104_admin_grant_family_tenant.sql for why this is owner-only, not
 * self-serve). Only rendered for a user who doesn't already have a
 * family tenant (OwnerUsersSection computes that).
 */
export function GrantFamilyTenantControl({ userId, suggestedName }: { userId: string; suggestedName: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(suggestedName);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function handleGrant() {
    setPending(true);
    setResult(null);
    const response = await grantFamilyTenantAction(userId, name);
    setPending(false);
    if ('error' in response && response.error) {
      setResult({ tone: 'error', text: response.error });
      return;
    }
    setResult({ tone: 'ok', text: 'Family tenant created. Refresh the page to see it on the Family tab.' });
    setOpen(false);
  }

  if (result?.tone === 'ok') {
    return <p className="text-xs text-lagoon-400">{result.text}</p>;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="focus-ring rounded-lg border border-[rgb(var(--color-border))] px-2 py-1 text-xs text-ink-600"
      >
        Also give a family account
      </button>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
          placeholder="Family display name"
          className="focus-ring w-40 rounded-lg border border-[rgb(var(--color-border))] bg-transparent px-2 py-1 text-xs text-ink-700"
        />
        <button
          type="button"
          disabled={pending || !name.trim()}
          onClick={handleGrant}
          className="focus-ring rounded-lg bg-lagoon-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {pending ? 'Creating…' : 'Create'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="focus-ring rounded-lg border border-[rgb(var(--color-border))] px-2 py-1 text-xs text-ink-600"
        >
          Cancel
        </button>
      </div>
      {result?.tone === 'error' && <p className="text-xs text-coral-400">{result.text}</p>}
    </div>
  );
}
