import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';

export function NotFoundPage() {
  const { settings, t } = useApp();

  usePageSeo({
    title: t('meta.pageNotFound.title'),
    description: t('meta.pageNotFound.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    noIndex: true,
  });

  return (
    <main className="max-w-3xl mx-auto px-6 sm:px-8 py-24 text-center space-y-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#1E4D6B]">404</p>
      <h1 className="font-display text-3xl sm:text-5xl text-[#1A3C2F] tracking-tight">
        {t('meta.pageNotFound.title')}
      </h1>
      <p className="text-sm sm:text-base text-[#5A625D] max-w-xl mx-auto leading-relaxed">
        {t('meta.pageNotFound.description')}
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <Link to="/" className="nhj-btn-primary text-sm">
          {t('itinerary.actions.backToHome')}
        </Link>
        <Link to="/tour-packages" className="nhj-btn-secondary text-sm">
          {t('common.browsePackages')}
        </Link>
        <Link to="/destinations" className="nhj-btn-secondary text-sm">
          {t('common.exploreDestinations')}
        </Link>
      </div>
    </main>
  );
}
