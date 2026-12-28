const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

/**
 * BreadcrumbList is the only structured-data type added to inner pages --
 * it's purely navigational (name + URL) so it's always backed by something
 * genuinely true of the page, unlike e.g. FAQPage, which Google expects to
 * match real on-page FAQ content that doesn't exist anywhere on this site.
 */
export function buildBreadcrumbJsonLd(
  locale: string,
  items: { name: string; path: string }[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${BASE_URL}/${locale}${item.path}`,
    })),
  };
}

/** JSON.stringify's own output has no literal "</" to worry about here (no
 * user-authored strings reach this object), but escaping it anyway is what
 * keeps this safe if that ever changes -- same approach already used for
 * the homepage's Organization/WebSite graph. */
export function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
