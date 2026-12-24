import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';

/**
 * Bilingual and deliberately not next-intl-driven: Next can render this
 * boundary for a notFound() thrown by this very segment's own
 * layout.tsx (an invalid /:locale value), which happens BEFORE that
 * layout mounts NextIntlClientProvider -- so a component here that
 * depended on next-intl's context could render with no translations at
 * all in that one case. Showing both languages unconditionally sidesteps
 * that instead of needing two render paths.
 */
export default function LocaleNotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center gap-8 px-4 py-12">
      <Logo className="h-8 w-auto" />

      <div className="flex flex-col gap-3" dir="ltr">
        <h1 className="font-display text-2xl text-ink-900">Page not found</h1>
        <p className="text-sm text-ink-600">
          The page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
        <div className="flex gap-3">
          <Link
            href="/en"
            className="focus-ring rounded-lg bg-lagoon-600 px-4 py-2 text-sm font-medium text-white hover:bg-lagoon-700"
          >
            Go home
          </Link>
          <Link
            href="/en/contact"
            className="focus-ring rounded-lg border border-[rgb(var(--color-border))] px-4 py-2 text-sm font-medium text-ink-700"
          >
            Contact us
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-3 font-arabic" dir="rtl">
        <h1 className="text-2xl text-ink-900">الصفحة غير موجودة</h1>
        <p className="text-sm text-ink-600">الصفحة التي تبحث عنها غير موجودة أو ربما تم نقلها.</p>
        <div className="flex gap-3">
          <Link
            href="/ar"
            className="focus-ring rounded-lg bg-lagoon-600 px-4 py-2 text-sm font-medium text-white hover:bg-lagoon-700"
          >
            الصفحة الرئيسية
          </Link>
          <Link
            href="/ar/contact"
            className="focus-ring rounded-lg border border-[rgb(var(--color-border))] px-4 py-2 text-sm font-medium text-ink-700"
          >
            تواصل معنا
          </Link>
        </div>
      </div>
    </div>
  );
}
