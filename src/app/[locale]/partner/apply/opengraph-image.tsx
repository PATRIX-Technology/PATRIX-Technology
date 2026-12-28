import { isLocale, type Locale } from '@/i18n/config';
import { ogImageSize, ogImageContentType, renderBrandedOgImage } from '@/lib/seo/og-image';

export const alt = 'Apply to the Ownly Partner Program';
export const size = ogImageSize;
export const contentType = ogImageContentType;

const subtitleByLocale: Record<Locale, string> = {
  en: 'Apply to the Partner Program',
  ar: 'قدّم طلبًا للانضمام إلى برنامج الشركاء',
};

export default async function OpengraphImage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  return renderBrandedOgImage(subtitleByLocale[locale]);
}
