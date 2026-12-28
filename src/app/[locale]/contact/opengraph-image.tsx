import { isLocale, type Locale } from '@/i18n/config';
import { ogImageSize, ogImageContentType, renderBrandedOgImage } from '@/lib/seo/og-image';

export const alt = 'Contact Us — Ownly';
export const size = ogImageSize;
export const contentType = ogImageContentType;

const subtitleByLocale: Record<Locale, string> = {
  en: 'Contact Us',
  ar: 'تواصل معنا',
};

export default async function OpengraphImage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return renderBrandedOgImage(subtitleByLocale[locale]);
}
