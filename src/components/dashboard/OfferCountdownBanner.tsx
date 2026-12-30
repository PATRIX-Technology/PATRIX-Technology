'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Ticks down from a server-supplied expiresAt -- the clock itself lives
 * in offer_countdowns (migration 0115) and is only ever set once per
 * tenant/offer_type by start_offer_countdown(); this component never
 * writes to it, so reloading the page can't extend the window. Once
 * expired it renders nothing -- the caller is responsible for showing
 * whatever applies once this offer's window has closed.
 */
export function OfferCountdownBanner({ expiresAt }: { expiresAt: string }) {
  const t = useTranslations('dashboard.offerCountdown');
  const [remainingMs, setRemainingMs] = useState(() => new Date(expiresAt).getTime() - Date.now());

  useEffect(() => {
    const id = setInterval(() => {
      setRemainingMs(new Date(expiresAt).getTime() - Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  if (remainingMs <= 0) return null;

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div
      role="timer"
      aria-live="off"
      className="inline-flex items-center gap-2 rounded-full border border-saffron-500/40 bg-saffron-900/20 px-3 py-1 text-xs font-semibold text-saffron-300"
    >
      <span aria-hidden="true">⏳</span>
      <span>{t('expiresIn', { time: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` })}</span>
    </div>
  );
}
