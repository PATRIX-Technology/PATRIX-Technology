'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * The owner dashboard was a single long scrolling page with no way to
 * jump straight to any one section — story idea suggestions, the thing
 * the founder actually needs to check in on regularly, were buried
 * halfway down it alongside tenants, template review status, and AI
 * spend. Split into an "Overview" tab (everything else) and a "Story
 * Ideas" tab (its own page, see docs/DECISIONS.md "A dedicated tab for
 * tracking new story idea suggestions"), with a live badge on the
 * latter showing how many are still unreviewed ("new").
 */
export function OwnerTabs({
  locale,
  newSuggestionCount,
  newOrderCount = 0,
}: {
  locale: string;
  newSuggestionCount: number;
  /** Paid orders not yet marked "printing" -- needs the founder's action,
   * same "new" framing as newSuggestionCount. Optional so pages that
   * haven't been updated to compute it yet (none currently) don't need a
   * prop change to keep compiling. */
  newOrderCount?: number;
}) {
  const pathname = usePathname();
  const base = `/${locale}/owner`;

  // Reorganized per founder feedback: "who created story (spots checked)"
  // and "who choosed plans" split from a combined Subscriptions tab, and
  // Subscriptions/Users each split into their own Family vs. Nursery
  // tab so the founder has one-tap control over each audience's actual
  // plans/subscriptions/trials/discounts without the two blending
  // together in one table.
  const tabs = [
    { href: base, label: 'Overview' },
    { href: `${base}/founding-members`, label: 'Founding Spots' },
    { href: `${base}/plan-claims`, label: 'Plans Chosen' },
    { href: `${base}/subscriptions/family`, label: 'Family Subscriptions' },
    { href: `${base}/subscriptions/nursery`, label: 'Nursery Subscriptions' },
    { href: `${base}/users/family`, label: 'Family Users' },
    { href: `${base}/users/nursery`, label: 'Nursery Users' },
    { href: `${base}/partners`, label: 'Partner Program' },
    { href: `${base}/finance`, label: 'Finance' },
    { href: `${base}/pricing`, label: 'Pricing' },
    { href: `${base}/orders`, label: 'Orders', badge: newOrderCount },
    { href: `${base}/suggestions`, label: 'Story Suggestions', badge: newSuggestionCount },
    { href: `${base}/go-live`, label: 'Go-Live Checklist' },
    { href: `${base}/strategy`, label: 'Business Strategy' },
    { href: `${base}/ai-usage`, label: 'Gemini Monitor' },
  ];

  return (
    <div
      className="mb-6 inline-flex self-start rounded-xl border border-[rgb(var(--color-border))] p-1"
      role="tablist"
      aria-label="Owner dashboard sections"
    >
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            role="tab"
            aria-selected={active}
            className={`flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
              active ? 'bg-lagoon-600 text-white' : 'text-ink-600 hover:bg-ink-100'
            }`}
          >
            {tab.label}
            {Boolean(tab.badge) && (
              <span
                className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold ${
                  active ? 'bg-white/25 text-white' : 'bg-saffron-900/60 text-saffron-300'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
