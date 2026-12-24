'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { applyPartnerCodeIfPresent } from '@/lib/domain/partner-code';
import type { ActionResult } from './auth';

/**
 * Submits a partner/influencer code from the dashboard home prompt (see
 * PartnerCodePrompt) — the signup-time field covers the email form, this
 * covers everyone else (Google sign-in, phone, or anyone who just left it
 * blank at signup). set_partner_code is first-write-wins, so this is a
 * no-op if the user already has one recorded.
 */
export async function submitPartnerCodeAction(locale: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Your session expired — sign in again.' };

  const code = String(formData.get('partnerCode') ?? '').trim();
  if (!code) return { error: 'Enter a code first.' };

  const applied = await applyPartnerCodeIfPresent(supabase, code);
  if (!applied) return { error: "Couldn't save that — try again." };

  revalidatePath(`/${locale}/dashboard`);
  return { message: 'saved' };
}
