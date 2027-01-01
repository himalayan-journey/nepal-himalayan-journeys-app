const CONSENT_STORAGE_KEY = 'nhj_analytics_consent';
const GA_SCRIPT_ID = 'nhj-ga4-loader';

export type AnalyticsConsentState = 'granted' | 'denied' | 'undecided';

export const GA4_ID_REGEX = /^G-[A-Z0-9]{6,14}$/;
export const GSC_TOKEN_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

export function isValidGa4Id(id?: string): boolean {
  if (!id) return false;
  return GA4_ID_REGEX.test(id.trim());
}

export function isValidGscToken(token?: string): boolean {
  if (!token) return false;
  return GSC_TOKEN_REGEX.test(token.trim());
}

export function readAnalyticsConsent(): AnalyticsConsentState {
  try {
    const val = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'undecided';
}

export function writeAnalyticsConsent(state: 'granted' | 'denied'): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, state);
  } catch {
    // Ignore storage access errors
  }
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __nhjGaLoadedId?: string;
  }
}

export function initGa4(measurementId: string): boolean {
  const cleanId = measurementId.trim();
  if (!isValidGa4Id(cleanId)) return false;
  if (readAnalyticsConsent() !== 'granted') return false;
  if (window.__nhjGaLoadedId === cleanId) return true;

  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };

  if (!document.getElementById(GA_SCRIPT_ID)) {
    const script = document.createElement('script');
    script.id = GA_SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cleanId)}`;
    document.head.appendChild(script);
  }

  window.gtag('js', new Date());
  window.gtag('config', cleanId, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: true,
  });

  window.__nhjGaLoadedId = cleanId;
  return true;
}

export function trackConversion(
  eventName: string,
  params: Record<string, string | number | boolean> = {},
): void {
  if (readAnalyticsConsent() !== 'granted') return;
  if (typeof window.gtag !== 'function' || !window.__nhjGaLoadedId) return;
  try {
    window.gtag('event', eventName, params);
  } catch {
    // Never disrupt UX for analytics errors
  }
}

export function syncGscVerificationMeta(token?: string): void {
  const selector = 'meta[name="google-site-verification"]';
  const existing = document.querySelector<HTMLMetaElement>(selector);
  const clean = token?.trim() || '';

  if (!clean || !isValidGscToken(clean)) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    existing.content = clean;
  } else {
    const meta = document.createElement('meta');
    meta.name = 'google-site-verification';
    meta.content = clean;
    document.head.appendChild(meta);
  }
}
