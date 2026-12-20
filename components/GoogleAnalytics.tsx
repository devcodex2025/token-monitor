'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { useEffect, useRef } from 'react';
import { analyticsPage } from '@/lib/analyticsPage';
import { origin } from '@/lib/search';

type GoogleWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

export default function GoogleAnalytics({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const page = pathname ? analyticsPage(pathname) : null;
  const pagePath = page?.path;
  const pageTitle = page?.title;
  const started = useRef(false);
  const previous = useRef<{ actualPath: string; location: string } | null>(null);
  const validId = /^G-[A-Z0-9]{6,20}$/.test(measurementId);

  useEffect(() => {
    if (!validId) return;
    const google = window as GoogleWindow;
    Reflect.set(google, `ga-disable-${measurementId}`, !pagePath);
    if (!pathname || !pagePath || !pageTitle) {
      previous.current = null;
      return;
    }
    if (previous.current?.actualPath === pathname) return;

    google.dataLayer ??= [];
    google.gtag ??= function () { google.dataLayer?.push(arguments); };

    const location = new URL(pagePath, origin).href;
    // Keep only the referring domain on the initial load, never its path or query.
    let referrer = previous.current?.location || '';
    if (!started.current && document.referrer) {
      try { referrer = new URL(document.referrer).origin; } catch { /* Invalid browser referrer. */ }
    }
    const settings = { page_location: location, page_title: pageTitle, page_referrer: referrer };
    if (!started.current) {
      google.gtag('js', new Date());
      google.gtag('config', measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        ...settings,
      });
    } else {
      google.gtag('set', settings);
    }
    google.gtag('event', 'page_view', { send_to: measurementId, ...settings });
    previous.current = { actualPath: pathname, location };
    started.current = true;
  }, [measurementId, validId, pathname, pagePath, pageTitle]);

  return validId && (page || started.current) ? (
    <Script
      id="token-monitor-google-analytics"
      src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
      strategy="lazyOnload"
    />
  ) : null;
}
