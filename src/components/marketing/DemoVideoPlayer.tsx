'use client';

import { useState } from 'react';
import type { Locale } from '@/i18n/config';

type DemoVideoPlayerProps = {
  defaultLocale: Locale;
  enLabel: string;
  arLabel: string;
};

const SRC: Record<Locale, { video: string; poster: string }> = {
  en: { video: '/videos/demo-en.mp4', poster: '/images/marketing/demo-poster-en.jpg' },
  ar: { video: '/videos/demo-ar.mp4', poster: '/images/marketing/demo-poster-ar.jpg' },
};

/**
 * Lets a visitor watch the demo in either language regardless of the
 * page's own locale — see docs/DECISIONS.md "Demo video CTA + bilingual
 * toggle" (the sample-story carousel deliberately stays locale-only;
 * this section is the one place a visitor can compare both languages
 * side by side without switching the whole site).
 */
export function DemoVideoPlayer({ defaultLocale, enLabel, arLabel }: DemoVideoPlayerProps) {
  const [shown, setShown] = useState<Locale>(defaultLocale);
  const { video, poster } = SRC[shown];

  return (
    <div className="mx-auto mt-8 flex w-full max-w-[320px] flex-col items-center gap-4">
      <div
        className="inline-flex items-center rounded-xl border border-[rgb(var(--color-border))] p-1"
        role="group"
        aria-label="Video language"
      >
        {(['en', 'ar'] as const).map((target) => (
          <button
            key={target}
            type="button"
            onClick={() => setShown(target)}
            aria-current={target === shown ? 'true' : undefined}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
              target === shown ? 'bg-lagoon-600 text-white' : 'text-ink-600 hover:bg-ink-100'
            }`}
          >
            {target === 'en' ? enLabel : arLabel}
          </button>
        ))}
      </div>
      <div className="w-full overflow-hidden rounded-[2.25rem] border-[6px] border-ink-50 bg-ink-50 shadow-card">
        {/* key forces a fresh <video> element per language so the
            browser doesn't keep playing/buffering the old src */}
        <video
          key={shown}
          className="aspect-[9/16] w-full rounded-[1.75rem] bg-[rgb(var(--color-bg))] object-cover"
          src={video}
          poster={poster}
          controls
          playsInline
          preload="metadata"
        />
      </div>
    </div>
  );
}
