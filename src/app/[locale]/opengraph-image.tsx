import { isLocale, type Locale } from '@/i18n/config';
import { ogImageSize, ogImageContentType, renderBrandedOgImage } from '@/lib/seo/og-image';

export const alt = 'Ownly — Personalized Bilingual Storybooks for Kids';
export const size = ogImageSize;
export const contentType = ogImageContentType;

const titleByLocale: Record<Locale, string> = {
  en: 'Personalized Bilingual Storybooks for Kids',
  ar: 'قصص أطفال مخصصة ثنائية اللغة',
};

export default async function OpengraphImage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return renderBrandedOgImage(titleByLocale[locale]);
}
