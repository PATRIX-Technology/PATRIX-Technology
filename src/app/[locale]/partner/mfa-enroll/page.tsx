import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { MfaEnrollForm } from '@/components/auth/MfaEnrollForm';

export default async function PartnerMfaEnrollPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    redirect(`/${params.locale}/sign-in`);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[rgb(var(--color-surface))] px-4 py-12">
      <MfaEnrollForm redirectTo={`/${params.locale}/partner`} mandatory />
    </main>
  );
}
