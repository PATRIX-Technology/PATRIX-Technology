import { redirect } from 'next/navigation';

/**
 * The combined Users table was split into its own Family vs. Nursery
 * tab (see OwnerTabs and OwnerUsersSection). This bare route redirects
 * anyone who still lands on it (an old bookmark, a direct link) to the
 * family variant rather than 404ing.
 */
export default function OwnerUsersIndexPage({ params }: { params: { locale: string } }) {
  redirect(`/${params.locale}/owner/users/family`);
}
