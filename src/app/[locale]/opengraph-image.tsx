import type { ReactElement, ReactNode } from 'react';
import { ImageResponse } from 'next/og';
import { isLocale } from '@/i18n/config';

export const alt = 'Ownly — Personalized Bilingual Storybooks for Kids';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const titleByLocale: Record<string, string> = {
  en: 'Personalized Bilingual Storybooks for Kids',
  ar: 'قصص أطفال مخصصة ثنائية اللغة',
};

/** Same three-ring mark as src/components/brand/Logo.tsx -- duplicated
 * here (rather than imported) because Satori, the renderer behind
 * ImageResponse, only understands a plain subset of SVG/CSS -- it has no
 * real DOM, so the shared component's React conventions aren't
 * guaranteed to render the same way. */
const RINGS: { d: string; color: string }[] = [
  { d: 'M65.21,82.63 A36,36 0 1 1 84.77,40.68', color: '#2FBFA6' },
  { d: 'M64.34,70.48 A25,25 0 1 1 72.66,39.43', color: '#E2708A' },
  { d: 'M59.90,59.90 A14,14 0 1 1 61.47,41.97', color: '#E3AC3D' },
];

const MARK = (
  <svg width={120} height={120} viewBox="0 0 100 100">
    <rect width="100" height="100" rx="24" fill="#14152B" />
    {RINGS.map((ring) => (
      <path key={ring.color} d={ring.d} stroke={ring.color} strokeWidth={8} strokeLinecap="round" fill="none" />
    ))}
  </svg>
);

/** `ImageResponse`'s PNG encoding (via Satori/resvg) happens lazily while
 * Next.js streams the response body, not when it's constructed -- so a
 * try/catch around `new ImageResponse(...)` alone can't catch a rendering
 * failure. Awaiting `.arrayBuffer()` here forces that encoding to happen,
 * and to throw, inside our own try/catch instead. */
async function renderOgImage(node: ReactNode) {
  const response = new ImageResponse(node as ReactElement, { ...size });
  const buffer = await response.arrayBuffer();
  return new Response(buffer, { headers: response.headers });
}

export default async function OpengraphImage(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const locale = isLocale(params.locale) ? params.locale : 'en';
  const title = titleByLocale[locale];

  try {
    return await renderOgImage(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 32,
          backgroundColor: '#14152B',
          padding: 80,
        }}
      >
        {MARK}
        <div style={{ display: 'flex', fontSize: 72, fontWeight: 700, color: '#FFFFFF' }}>Ownly</div>
        <div style={{ display: 'flex', fontSize: 32, color: '#CADCFC', textAlign: 'center' }}>{title}</div>
      </div>,
    );
  } catch (error) {
    // Satori's font shaper can't handle every Arabic ligature (seen live:
    // "lookupType: 5 - substFormat: 3 is not yet supported") -- see
    // docs/DECISIONS.md "OG image falls back when Arabic text-shaping
    // fails". Rather than let that crash the response mid-stream (a
    // broken social-preview image), fall back to brand-mark-only, which
    // has no non-Latin text and so can't hit the same failure.
    console.error('opengraph-image: full render failed, falling back to brand mark only', error);
    return await renderOgImage(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#14152B',
        }}
      >
        {MARK}
      </div>,
    );
  }
}
