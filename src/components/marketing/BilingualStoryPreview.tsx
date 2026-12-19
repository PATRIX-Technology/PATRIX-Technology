'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

export interface PreviewPage {
  pageNumber: number;
  text: string;
  publicPath: string;
}

type LangMode = 'en' | 'ar' | 'both';

/**
 * Scoped bilingual preview for the hero: cover (page 1) + one sample page
 * (page 2) from the real generated sample-story manifest (same static
 * assets StoryCarousel/sampleStories further down the page already use --
 * no new generation), with an EN / AR / EN+AR toggle. Deliberately just
 * two pages, not the full carousel -- this is a taste, not the whole
 * story; the full carousel still exists lower on the page.
 */
export function BilingualStoryPreview({
  en,
  ar,
  defaultMode,
}: {
  en?: PreviewPage[];
  ar?: PreviewPage[];
  defaultMode: 'en' | 'ar';
}) {
  const t = useTranslations('marketing.hero.preview');
  const [mode, setMode] = useState<LangMode>(defaultMode);

  const enCover = en?.[0];
  const enPage = en?.[1];
  const arCover = ar?.[0];
  const arPage = ar?.[1];
  if (!enCover && !arCover) return null;

  const slots: Array<{ label: string; en?: PreviewPage; ar?: PreviewPage }> = [
    { label: t('coverLabel'), en: enCover, ar: arCover },
    { label: t('pageLabel'), en: enPage, ar: arPage },
  ];

  return (
    <div className="w-full">
      <div
        role="group"
        aria-label={t('toggleLabel')}
        className="mx-auto mb-3 inline-flex w-full justify-center rounded-xl border border-white/20 bg-white/10 p-1 backdrop-blur-sm"
      >
        {(['en', 'ar', 'both'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            aria-pressed={mode === m}
            className={`focus-ring flex-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              mode === m ? 'bg-white text-lagoon-700' : 'text-white/80 hover:text-white'
            }`}
          >
            {m === 'en' ? t('enLabel') : m === 'ar' ? t('arLabel') : t('bothLabel')}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {slots.map((slot, i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="rounded-xl2 border border-ink-100 bg-[rgb(var(--color-surface-raised))] p-1.5 shadow-card">
              {mode !== 'ar' && slot.en && (
                <div className="relative aspect-[5/7] w-full overflow-hidden rounded-xl">
                  <Image src={slot.en.publicPath} alt="" fill sizes="(max-width: 768px) 40vw, 180px" className="object-cover" />
                </div>
              )}
              {mode === 'both' && slot.en && slot.ar && <div className="h-1.5" aria-hidden="true" />}
              {mode !== 'en' && slot.ar && (
                <div className="relative aspect-[5/7] w-full overflow-hidden rounded-xl" dir="rtl">
                  <Image src={slot.ar.publicPath} alt="" fill sizes="(max-width: 768px) 40vw, 180px" className="object-cover" />
                </div>
              )}
            </div>
            <p className="text-center text-[11px] font-medium text-white/70">{slot.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
