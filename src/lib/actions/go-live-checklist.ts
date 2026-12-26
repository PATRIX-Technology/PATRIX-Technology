'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { errorMessage } from '@/lib/errors';
import type { ActionResult } from './auth';

/**
 * Relies on RLS (owner-only select/update, migration 0075) for actual
 * authorization, same convention as owner-partners.ts -- the /owner/go-live
 * PAGE is what gates and redirects an unauthorized visitor away before any
 * of these ever run.
 */

export type GoLiveChecklistStatus = 'pending' | 'done' | 'blocked';

export interface GoLiveChecklistItemRow {
  id: string;
  section: string;
  status: GoLiveChecklistStatus;
  notes: string | null;
  completed_at: string | null;
  updated_at: string;
}

export async function listGoLiveChecklistItemsAction(): Promise<
  { items: GoLiveChecklistItemRow[] } | { error: string }
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('go_live_checklist_items')
    .select('id, section, status, notes, completed_at, updated_at')
    .order('id');
  if (error) return { error: errorMessage(error) };
  return { items: (data ?? []) as GoLiveChecklistItemRow[] };
}

export async function setGoLiveChecklistStatusAction(
  itemId: string,
  status: GoLiveChecklistStatus,
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('go_live_checklist_items')
    .update({
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', itemId);
  if (error) return { error: errorMessage(error) };
  return { message: 'Saved.' };
}

export async function setGoLiveChecklistNotesAction(itemId: string, notes: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('go_live_checklist_items')
    .update({ notes: notes.trim() || null, updated_at: new Date().toISOString() })
    .eq('id', itemId);
  if (error) return { error: errorMessage(error) };
  return { message: 'Saved.' };
}
