import { redirect } from 'next/navigation';
import Image from 'next/image';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMfaStatus } from '@/lib/domain/mfa';
import { Card, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerTabs } from '@/components/dashboard/OwnerTabs';

/**
 * Static pricing reference snapshots for the founder's own use -- not
 * live data, not shown to customers. Each image is a point-in-time
 * export of the pricing deck; if a plan price changes, re-export and
 * replace the file in public/images/owner-pricing/, this page doesn't
 * read pricing from the DB or domain code.
 *
 * The family tier has three variants, since the price a family actually
 * sees depends on which of the three groups they're in: a plain
 * no-partner family, one of the first 20 founding families, or a family
 * using a partner code. family-first20.jpg and family-partner.jpg don't
 * exist yet -- drop them into public/images/owner-pricing/ once
 * available; until then those two cards render a broken image, which is
 * expected and harmless (owner-only reference page).
 */
const PRICING_REFERENCES = [
  {
    key: 'family-regular',
    title: 'Family (B2C) — no partner code',
    subtitle: 'Single Story, Family, and Family Plus plans at the standard list price.',
    src: '/images/owner-pricing/family-regular.jpg',
  },
  {
    key: 'family-first20',
    title: 'Family (B2C) — first 20 founding families',
    subtitle:
      '1 free story + 40% off annual (or 10% off monthly with a partner code), if a plan is chosen within 48 hours of the free story.',
    src: '/images/owner-pricing/family-first20.jpg',
  },
  {
    key: 'family-partner',
    title: 'Family (B2C) — partner code',
    subtitle: '10% off any subscription plan (never Single Story), first billing period only.',
    src: '/images/owner-pricing/family-partner.jpg',
  },
  {
    key: 'nursery',
    title: 'Nursery (B2B)',
    subtitle:
      'Starter/Growth/Network nursery plans — including the first-10-nurseries Founding Partner rate.',
    src: '/images/owner-pricing/nursery.jpg',
  },
  {
    key: 'orders',
    title: 'Orders (partner referral discount)',
    subtitle:
      'The 10% discount applied to a Family/Family Plus order placed through an approved partner or influencer.',
    src: '/images/owner-pricing/orders.jpg',
  },
] as const;

export default async function OwnerPricingPage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const supabase = await createSupabaseServerClient();

  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase
        .from('profiles')
        .select('is_platform_owner')
        .eq('id', userData.user.id)
        .maybeSingle()
    : { data: null };

  if (!userData.user || !profile?.is_platform_owner) {
    redirect(`/${params.locale}/dashboard`);
  }

  const mfaGate = await getMfaStatus(supabase);
  if (mfaGate.status === 'needs_enrollment') {
    redirect(`/${params.locale}/owner/mfa-enroll`);
  }
  if (mfaGate.status === 'needs_challenge') {
    redirect(`/${params.locale}/owner/mfa-challenge`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl text-ink-900">Platform owner dashboard</h1>
        <Badge tone="success">Two-factor verified this session</Badge>
      </div>

      <OwnerTabs locale={params.locale} newSuggestionCount={0} />

      <p className="text-sm text-ink-500">
        Static reference snapshots of the pricing deck, for quick lookup -- not read from the
        database, so update the image files directly if a price changes.
      </p>

      {PRICING_REFERENCES.map((ref) => (
        <Card key={ref.key}>
          <CardTitle>{ref.title}</CardTitle>
          <p className="mt-1 text-sm text-ink-500">{ref.subtitle}</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-[rgb(var(--color-border))]">
            <Image
              src={ref.src}
              alt={ref.title}
              width={1728}
              height={2304}
              sizes="(min-width: 1024px) 800px, 100vw"
              className="h-auto w-full"
            />
          </div>
        </Card>
      ))}
    </div>
  );
}
