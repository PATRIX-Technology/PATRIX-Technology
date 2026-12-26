import { redirect } from 'next/navigation';

/**
 * The combined Subscriptions table was split into its own Family vs.
 * Nursery tab (see OwnerTabs and OwnerSubscriptionsSection) so each
 * audience's actual plans/subscriptions/trials/discounts can be managed
 * without the two tenant types blending together. This bare route
 * redirects anyone who still lands on it (an old bookmark, a direct
 * link) to the family variant rather than 404ing.
 */
export default async function OwnerSubscriptionsIndexPage(props: {
  params: Promise<{ locale: string }>;
}) {
  const params = await props.params;
  redirect(`/${params.locale}/owner/subscriptions/family`);
}
