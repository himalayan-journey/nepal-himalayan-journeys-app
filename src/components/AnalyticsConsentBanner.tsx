import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  AnalyticsConsentState,
  initGa4,
  isValidGa4Id,
  readAnalyticsConsent,
  writeAnalyticsConsent,
} from '../lib/analytics';

export function AnalyticsConsentBanner() {
  const { settings, t } = useApp();
  const [consent, setConsent] = useState<AnalyticsConsentState>(() => readAnalyticsConsent());

  const enabled = Boolean(settings.analyticsEnabled && isValidGa4Id(settings.ga4MeasurementId));

  useEffect(() => {
    if (enabled && consent === 'granted' && settings.ga4MeasurementId) {
      initGa4(settings.ga4MeasurementId);
    }
  }, [enabled, consent, settings.ga4MeasurementId]);

  if (!enabled || consent !== 'undecided') {
    return null;
  }

  const handleDecision = (next: 'granted' | 'denied') => {
    writeAnalyticsConsent(next);
    setConsent(next);
    if (next === 'granted' && settings.ga4MeasurementId) {
      initGa4(settings.ga4MeasurementId);
    }
  };

  return (
    <aside
      role="region"
      aria-label={t('analytics.consentTitle')}
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-40 bg-[#122920] text-[#F5F2EC] border border-white/15 p-5 shadow-2xl space-y-3"
    >
      <p className="font-display text-lg text-white">{t('analytics.consentTitle')}</p>
      <p className="text-xs text-[#F5F2EC]/80 leading-relaxed">{t('analytics.consentBody')}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => handleDecision('granted')}
          className="px-4 py-2 text-xs font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] cursor-pointer"
        >
          {t('analytics.accept')}
        </button>
        <button
          type="button"
          onClick={() => handleDecision('denied')}
          className="px-4 py-2 text-xs font-medium border border-white/25 text-[#F5F2EC] hover:border-white cursor-pointer"
        >
          {t('analytics.decline')}
        </button>
      </div>
    </aside>
  );
}
