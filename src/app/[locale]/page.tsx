import { use } from 'react';
import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/Button';
import { Accordion } from '@/components/ui/Accordion';
import { HomeLink } from '@/components/brand/HomeLink';
import { Logo } from '@/components/brand/Logo';
import { LocaleSwitcher } from '@/components/ui/LocaleSwitcher';
import { StoryCarousel } from '@/components/marketing/StoryCarousel';
import { DemoVideoPlayer } from '@/components/marketing/DemoVideoPlayer';
import { DemoRequestForm } from '@/components/marketing/DemoRequestForm';
import { FoundingMemberCounter } from '@/components/marketing/FoundingMemberCounter';
import { loadSampleStoryManifest } from '@/lib/domain/sample-stories';
import { whatsappLink, TIKTOK_URL, INSTAGRAM_URL } from '@/lib/config/contact';
import { TopContactBar } from '@/components/marketing/TopContactBar';
import { isLocale, type Locale } from '@/i18n/config';
import { buildPageMetadata } from '@/lib/seo/metadata';

const TITLE: Record<Locale, string> = {
  en: 'Ownly — Personalized Bilingual Storybooks for Kids',
  ar: 'Ownly — قصص أطفال مخصصة ثنائية اللغة',
};

const DESCRIPTION: Record<Locale, string> = {
  en: "Ownly creates personalised, illustrated storybooks that teach children values and habits — built for nurseries, schools, clinics and children's brands.",
  ar: 'تنشئ أونلي قصصًا مصورة مخصصة تُعلّم الأطفال القيم والعادات — مصممة للحضانات والمدارس والعيادات وعلامات الأطفال التجارية.',
};

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return buildPageMetadata({ locale, path: '', title: TITLE, description: DESCRIPTION });
}

const USE_CASE_ICONS: Record<string, JSX.Element> = {
  graduation: (
    <path
      d="M3 9 12 4l9 5-9 5-9-5Zm4 2.2V16c0 1.7 2.2 3 5 3s5-1.3 5-3v-4.8"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  loyalty: (
    <path
      d="M12 20s-7-4.2-9.3-8.4C.9 8.4 3 5 6.5 5c2 0 3.3 1 5.5 3.3C14.2 6 15.5 5 17.5 5 21 5 23.1 8.4 21.3 11.6 19 15.8 12 20 12 20Z"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  education: (
    <path
      d="M12 3c2 3 5 6 5 10a5 5 0 0 1-10 0c0-4 3-7 5-10Z"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinejoin="round"
    />
  ),
  campaigns: (
    <path
      d="M4 9v6h4l6 4V5L8 9H4Zm14.5-1a4 4 0 0 1 0 8"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
};

export default function MarketingHome(props: { params: Promise<{ locale: string }> }) {
  const params = use(props.params);
  const t = useTranslations('marketing');
  const nav = useTranslations('nav');
  const brand = useTranslations('brand');
  const locale = params.locale;
  const heroImage =
    locale === 'ar' ? '/images/marketing/hero-ar.jpg' : '/images/marketing/hero-en.jpg';
  const sampleManifest = loadSampleStoryManifest();

  const whatsappHref = whatsappLink(t('topBar.whatsappMessage'));

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Ownly',
        url: `https://ownlystories.com/${locale}`,
        logo: 'https://ownlystories.com/brand/ownly-logo-mark.png',
        sameAs: [TIKTOK_URL, INSTAGRAM_URL],
        areaServed: 'AE',
      },
      {
        '@type': 'WebSite',
        name: 'Ownly',
        url: `https://ownlystories.com/${locale}`,
        inLanguage: locale,
      },
    ],
  };

  return (
    <main>
      {/* JSON.stringify's own output has no literal "</" to worry about here
          (no user-authored strings reach this object), but escaping it
          anyway is what keeps this safe if that ever changes. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <TopContactBar
        text={t('topBar.text')}
        whatsappCta={t('topBar.whatsappCta')}
        whatsappHref={whatsappHref}
      />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-4 sm:gap-3 sm:px-6 sm:py-6">
        <div className="flex items-center gap-2 sm:gap-3">
          <HomeLink
            locale={locale}
            className="focus-ring flex items-center gap-2 rounded font-display text-lg text-ink-900 sm:gap-2.5 sm:text-xl"
          >
            <Logo size={28} variant="flat" />
            {/* The wordmark is dropped below ~400px so the locale switcher
                and the sign-in/sign-up buttons always stay on one row,
                never wrapping or overlapping -- the logo mark alone still
                reads as the brand at that width. */}
            <span className="hidden min-[400px]:inline">{brand('name')}</span>
          </HomeLink>
          <LocaleSwitcher locale={locale as Locale} />
        </div>
        <nav className="hidden items-center gap-6 text-sm text-ink-600 sm:flex">
          <Link
            href={`/${locale}/family/sign-up`}
            className="focus-ring rounded hover:text-ink-800"
          >
            {nav('forFamilies')}
          </Link>
          <Link href={`/${locale}/contact`} className="focus-ring rounded hover:text-ink-800">
            {nav('contact')}
          </Link>
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-3">
          <Link href={`/${locale}/sign-in`}>
            <Button size="sm" variant="ghost" className="px-2 sm:px-3">
              {nav('signIn')}
            </Button>
          </Link>
          <Link href={`/${locale}/family/sign-up`}>
            <Button size="sm" className="px-2.5 sm:px-3">
              {nav('signUp')}
            </Button>
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 pb-10 pt-4 md:pb-16 md:pt-10">
        <div
          className="relative overflow-hidden rounded-xl2 px-6 py-12 shadow-card md:px-14 md:py-16"
          style={{
            background:
              'radial-gradient(1.5px 1.5px at 12% 18%, rgba(244,241,232,0.5) 0, transparent 60%),' +
              'radial-gradient(1.5px 1.5px at 30% 72%, rgba(244,241,232,0.4) 0, transparent 60%),' +
              'radial-gradient(1px 1px at 52% 12%, rgba(244,241,232,0.45) 0, transparent 60%),' +
              'radial-gradient(1.5px 1.5px at 68% 55%, rgba(244,241,232,0.35) 0, transparent 60%),' +
              'radial-gradient(1px 1px at 85% 22%, rgba(244,241,232,0.5) 0, transparent 60%),' +
              'radial-gradient(1.5px 1.5px at 92% 68%, rgba(244,241,232,0.35) 0, transparent 60%),' +
              'linear-gradient(150deg, #1c1e42 0%, #14152b 55%, #100f22 100%)',
          }}
        >
          <div className="relative grid items-center gap-10 md:grid-cols-2 md:gap-14">
            <div className="flex min-w-0 flex-col items-start gap-5 text-start">
              <span className="animate-fadeIn inline-flex items-center gap-2 rounded-full border border-saffron-500/35 bg-saffron-900/25 px-3.5 py-1.5 text-xs font-semibold text-saffron-300">
                ✦ {t('hero.eyebrow')}
              </span>
              <h1 className="animate-fadeInDelay1 max-w-xl font-display text-3xl leading-tight text-ink-900 md:text-[2.75rem]">
                {t('hero.title')}
              </h1>
              <p className="animate-fadeInDelay1 max-w-lg text-base text-ink-600 md:text-lg">
                {t('hero.body')}
              </p>
              <div className="animate-fadeInDelay2 flex flex-wrap items-center gap-4 pt-2">
                <Link href={`/${locale}/family/sign-up`}>
                  <Button size="lg">{t('hero.ctaPrimary')}</Button>
                </Link>
                <a href="#demo-video">
                  <Button size="lg" variant="onBrandGhost">
                    {t('hero.ctaSecondary')}
                  </Button>
                </a>
              </div>
            </div>

            <div className="animate-fadeInDelay2 relative mx-auto w-full max-w-xs">
              <div className="animate-floatSlow relative aspect-[9/16] overflow-hidden rounded-[2rem] border border-ink-100 shadow-card">
                {/* The source illustration has a baked-in caption band + small
                    logo mark along its bottom ~15-20% -- object-top + origin-top
                    + a matching zoom crops that strip out so only the artwork
                    shows, instead of overlapping our own on-page copy. */}
                <Image
                  src={heroImage}
                  alt={t('hero.imageAlt')}
                  fill
                  sizes="(max-width: 768px) 70vw, 320px"
                  className="origin-top scale-125 object-cover object-top"
                  priority
                />
              </div>
              <span className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-saffron-500 text-lg text-ink-900 shadow-card ring-2 ring-white/25">
                ✦
              </span>
            </div>
          </div>
        </div>
        <p className="mt-8 text-center text-sm text-ink-500">{t('trustBar')}</p>
      </section>

      <section className="mx-auto max-w-2xl px-6 pb-16">
        <FoundingMemberCounter locale={locale} />
      </section>

      <section className="mx-auto max-w-4xl px-6 pb-16">
        <div className="grid items-center gap-8 rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-8 md:grid-cols-[auto_1fr] md:p-10">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-lagoon-900/50 text-lagoon-300">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path
                d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"
                stroke="currentColor"
                strokeWidth="1.7"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-lagoon-600">
              {t('nurseries.eyebrow')}
            </span>
            <h2 className="mt-2 font-display text-2xl text-ink-900 md:text-3xl">
              {t('nurseries.title')}
            </h2>
            <p className="mt-3 text-ink-600">{t('nurseries.body')}</p>
            <ul className="mt-5 flex flex-col gap-2 text-sm text-ink-700">
              <li className="flex items-center gap-2">
                <span className="text-lagoon-600">✦</span>
                {t('nurseries.benefit1')}
              </li>
              <li className="flex items-center gap-2">
                <span className="text-lagoon-600">✦</span>
                {t('nurseries.benefit2')}
              </li>
              <li className="flex items-center gap-2">
                <span className="text-lagoon-600">✦</span>
                {t('nurseries.benefit3')}
              </li>
            </ul>
            <div className="mt-6">
              <a href="#demo-request">
                <Button
                  variant="secondary"
                  className="!border !border-lagoon-500 !bg-lagoon-900/40 !text-lagoon-200 hover:!border-lagoon-400 hover:!bg-lagoon-900/60"
                >
                  {t('nurseries.cta')}
                </Button>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section id="demo-video" className="mx-auto max-w-3xl scroll-mt-20 px-6 pb-16">
        <div className="text-center">
          <h2 className="font-display text-2xl text-ink-900 md:text-3xl">{t('demoVideo.title')}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-ink-600">{t('demoVideo.body')}</p>
        </div>
        {/* Portrait (phone-screen-recording) demo video — see
            docs/DECISIONS.md "Portrait tap-through demo videos replace the
            landscape scroll recordings". Capped narrow and given a dark
            rounded "phone frame" bezel so a 9:16 clip isn't stretched to
            the old landscape section's full width. A visitor can toggle
            between the English and Arabic cut here regardless of the
            page's own locale — see docs/DECISIONS.md "Demo video CTA +
            bilingual toggle". */}
        <DemoVideoPlayer
          defaultLocale={locale === 'ar' ? 'ar' : 'en'}
          enLabel={t('demoVideo.enLabel')}
          arLabel={t('demoVideo.arLabel')}
        />
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-16">
        <div className="text-center">
          <h2 className="font-display text-2xl text-ink-900 md:text-3xl">
            {t('sampleStories.title')}
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-ink-600">{t('sampleStories.body')}</p>
        </div>
        <div className="mt-10 flex justify-center">
          {(() => {
            // Shows only the visitor's own current-locale story, not both
            // side by side — see docs/DECISIONS.md "Real sample stories
            // generated for the landing/home page carousel".
            const sampleLocale = locale === 'ar' ? ('ar' as const) : ('en' as const);
            const pages = sampleManifest?.[sampleLocale];
            const dir = sampleLocale === 'ar' ? ('rtl' as const) : ('ltr' as const);

            if (pages && pages.length > 0) {
              return (
                <StoryCarousel
                  dir={dir}
                  pages={pages.map((page) => ({
                    pageNumber: page.pageNumber,
                    imageSrc: page.publicPath,
                    caption: page.text,
                  }))}
                />
              );
            }

            // Fallback until `npm run generate-sample-stories` has been run
            // at least once — see src/lib/domain/sample-stories.ts.
            return (
              <div className="mx-auto w-full max-w-xs" dir={dir}>
                <div className="relative aspect-[9/16] overflow-hidden rounded-[2rem] border border-ink-100 shadow-card">
                  <Image
                    src={heroImage}
                    alt={t('hero.imageAlt')}
                    fill
                    sizes="(max-width: 768px) 80vw, 320px"
                    className="origin-top scale-125 object-cover object-top"
                  />
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      <section id="use-cases" className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="mb-10 text-center font-display text-2xl text-ink-900 md:text-3xl">
          {t('useCases.title')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(['graduation', 'loyalty', 'education', 'campaigns'] as const).map((key) => (
            <div
              key={key}
              className="group rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-6 transition-colors hover:border-lagoon-700"
            >
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-lagoon-900/50 text-lagoon-300">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  {USE_CASE_ICONS[key]}
                </svg>
              </span>
              <p className="font-medium text-ink-800">{t(`useCases.${key}`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 pb-16 text-center">
        <div className="rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-8">
          <h2 className="mb-2 font-display text-xl text-ink-900">{t('familyCallout.title')}</h2>
          <p className="mb-6 text-ink-600">{t('familyCallout.body')}</p>
          <Link href={`/${locale}/family/sign-up`}>
            <Button
              variant="secondary"
              className="!border !border-lagoon-500 !bg-lagoon-900/40 !text-lagoon-200 hover:!border-lagoon-400 hover:!bg-lagoon-900/60"
            >
              {t('familyCallout.cta')}
            </Button>
          </Link>
        </div>
      </section>

      <section id="demo-request" className="mx-auto max-w-xl scroll-mt-20 px-6 pb-20">
        <h2 className="text-center font-display text-xl text-ink-900">{t('demoRequest.title')}</h2>
        <p className="mx-auto mt-2 text-center text-ink-600">{t('demoRequest.body')}</p>
        <div className="mt-6">
          <DemoRequestForm locale={locale} />
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-2xl scroll-mt-20 px-6 pb-16">
        <h2 className="text-center font-display text-xl text-ink-900">{t('faqTeaser.title')}</h2>
        <div className="mt-6">
          <Accordion items={t.raw('faqTeaser.items')} />
        </div>
        <p className="mt-4 text-center text-sm">
          <Link href={`/${locale}/faq`} className="focus-ring rounded font-medium text-lagoon-400 hover:underline">
            {t('faqTeaser.linkLabel')}
          </Link>
        </p>
      </section>

      <footer className="border-t border-[rgb(var(--color-border))] px-6 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-sm text-ink-500 sm:flex-row">
          <HomeLink
            locale={locale}
            className="focus-ring flex items-center gap-2 rounded font-display text-ink-700"
          >
            <Logo size={20} variant="flat" />
            {brand('name')}
          </HomeLink>
          <div className="flex items-center gap-4">
            <Link href={`/${locale}/faq`} className="focus-ring rounded hover:text-ink-700">
              {nav('faq')}
            </Link>
            <Link href={`/${locale}/legal`} className="focus-ring rounded hover:text-ink-700">
              {nav('legal')}
            </Link>
            <Link href={`/${locale}/contact`} className="focus-ring rounded hover:text-ink-700">
              {nav('contact')}
            </Link>
            <Link
              href={`/${locale}/partner/apply`}
              className="focus-ring rounded hover:text-ink-700"
            >
              {nav('becomePartner')}
            </Link>
            <a
              href={TIKTOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={nav('tiktokAriaLabel')}
              className="focus-ring rounded hover:text-ink-700"
            >
              <svg
                viewBox="0 0 448 512"
                width="18"
                height="18"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z" />
              </svg>
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={nav('instagramAriaLabel')}
              className="focus-ring rounded hover:text-ink-700"
            >
              <svg
                viewBox="0 0 448 512"
                width="18"
                height="18"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M224.1,141c-63.6,0-114.9,51.3-114.9,114.9s51.3,114.9,114.9,114.9S339,319.5,339,255.9S287.7,141,224.1,141Zm0,189.6c-41.1,0-74.7-33.5-74.7-74.7s33.5-74.7,74.7-74.7,74.7,33.5,74.7,74.7S265.2,330.6,224.1,330.6ZM346.8,109.8a26.8,26.8,0,1,0,26.8,26.8A26.8,26.8,0,0,0,346.8,109.8ZM398.8,80c-28.5-28.5-67.9-44.7-109.9-44.7H159.4C72.3,35.3,0,107.6,0,194.7v129.5c0,42,16.1,81.4,44.7,109.9,28.5,28.5,67.9,44.7,109.9,44.7h129.5c42,0,81.4-16.1,109.9-44.7,28.5-28.5,44.7-67.9,44.7-109.9V194.7C438.6,152.7,422.5,113.3,398.8,80ZM398.8,324.2c0,30.5-12,58.1-33,79.1s-48.6,33-79.1,33H159.4c-30.5,0-58.1-12-79.1-33s-33-48.6-33-79.1V194.7c0-30.5,12-58.1,33-79.1s48.6-33,79.1-33h159.4c30.5,0,58.1,12,79.1,33s33,48.6,33,79.1Z" />
              </svg>
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
