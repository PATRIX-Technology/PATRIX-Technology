import { isLocale, type Locale } from '@/i18n/config';
import { ogImageSize, ogImageContentType, renderBrandedOgImage } from '@/lib/seo/og-image';

export const alt = 'Legal — Terms, Privacy & Data Protection | Ownly';
export const size = ogImageSize;
export const contentType = ogImageContentType;

const subtitleByLocale: Record<Locale, string> = {
  en: 'Legal — Terms, Privacy & Data Protection',
  ar: 'الشؤون القانونية',
};

export default async function OpengraphImage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return renderBrandedOgImage(subtitleByLocale[locale]);
}
