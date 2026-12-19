'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { BilingualStoryPreview, type PreviewPage } from './BilingualStoryPreview';

export interface HabitOption {
  key: string;
  chip: string;
  title: string;
  body: string;
}

/**
 * Cold-TikTok-traffic hero: leads with a relatable everyday-habit struggle
 * (clickable chips swap the headline/subcopy only -- no new illustration
 * generation, see BilingualStoryPreview's own note) instead of a generic
 * product pitch, with the scoped bilingual preview standing in for the big
 * pricing cards that used to sit here. The primary CTA goes straight to
 * sign-up -- no plan/payment choice before trying the product -- and the
 * one compact pricing section further down the page (HomeOffersSection)
 * is purely informational.
 */
export function HabitHookHero({
  eyebrow,
  habits,
  defaultHabitKey,
  ctaPrimaryLabel,
  ctaPrimaryHref,
  ctaSecondaryLabel,
  ctaSecondaryHref,
  previewEn,
  previewAr,
  previewDefaultMode,
}: {
  eyebrow: string;
  habits: HabitOption[];
  defaultHabitKey: string;
  ctaPrimaryLabel: string;
  ctaPrimaryHref: string;
  ctaSecondaryLabel: string;
  ctaSecondaryHref: string;
  previewEn?: PreviewPage[];
  previewAr?: PreviewPage[];
  previewDefaultMode: 'en' | 'ar';
}) {
  const [activeKey, setActiveKey] = useState(defaultHabitKey);
  // habits is always a fixed non-empty list from the caller (see page.tsx);
  // noUncheckedIndexedAccess still types habits[0] as possibly undefined.
  const active = habits.find((h) => h.key === activeKey) ?? habits[0]!;

  return (
    <div className="relative grid items-center gap-10 md:grid-cols-2 md:gap-14">
      <div className="flex min-w-0 flex-col items-start gap-5 text-start">
        <span className="animate-fadeIn inline-flex items-center gap-2 rounded-full border border-saffron-500/35 bg-saffron-900/25 px-3.5 py-1.5 text-xs font-semibold text-saffron-300">
          ✦ {eyebrow}
        </span>

        <div className="flex flex-wrap gap-2">
          {habits.map((habit) => (
            <button
              key={habit.key}
              type="button"
              onClick={() => setActiveKey(habit.key)}
              aria-pressed={habit.key === activeKey}
              className={`focus-ring rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                habit.key === activeKey
                  ? 'border-lagoon-400 bg-lagoon-500 text-white'
                  : 'border-white/25 bg-white/10 text-white/80 hover:bg-white/20'
              }`}
            >
              {habit.chip}
            </button>
          ))}
        </div>

        <h1 className="animate-fadeInDelay1 max-w-xl font-display text-3xl leading-tight text-ink-900 md:text-[2.75rem]">
          {active.title}
        </h1>
        <p className="animate-fadeInDelay1 max-w-lg text-base text-ink-600 md:text-lg">{active.body}</p>

        <div className="animate-fadeInDelay2 flex flex-wrap items-center gap-4 pt-2">
          <Link href={ctaPrimaryHref}>
            <Button size="lg">{ctaPrimaryLabel}</Button>
          </Link>
          <a href={ctaSecondaryHref}>
            <Button size="lg" variant="onBrandGhost">
              {ctaSecondaryLabel}
            </Button>
          </a>
        </div>
      </div>

      <div className="animate-fadeInDelay2 relative mx-auto w-full max-w-xs">
        <BilingualStoryPreview en={previewEn} ar={previewAr} defaultMode={previewDefaultMode} />
      </div>
    </div>
  );
}
