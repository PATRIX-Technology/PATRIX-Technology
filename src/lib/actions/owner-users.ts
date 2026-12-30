'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import type { ActionResult } from './auth';

export interface GrantFamilyTenantResult extends ActionResult {
  tenantId?: string;
}

/**
 * Owner-only: gives an existing login (e.g. a nursery owner or partner)
 * a second, family tenant -- see 0104_admin_grant_family_tenant.sql for
 * why this is owner-granted only, not self-serve. Authorization is the
 * RPC's own `is_platform_owner()` check (same convention as every other
 * owner action in this codebase); the /owner/users/nursery PAGE is what
 * gates and redirects an unauthorized visitor away before this ever runs.
 */
export async function grantFamilyTenantAction(
  targetUserId: string,
  familyDisplayName: string,
): Promise<GrantFamilyTenantResult> {
  const trimmedName = familyDisplayName.trim();
  if (!trimmedName) return { error: 'Enter a family display name.' };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_grant_family_tenant', {
    target_user_id: targetUserId,
    family_display_name: trimmedName,
  });
  if (error) return { error: errorMessage(error) };

  return { tenantId: data as string };
}
