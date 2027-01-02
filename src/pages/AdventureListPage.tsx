import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatIndicativePrice } from '../lib/currency';
import { usePageSeo } from '../lib/seo';
import { SafeImage } from '../components/SafeImage';
import { EmptyState, LoadingState, PageHeader, SafetyNotice } from '../components/ui/PublicUi';

export function AdventureListPage() {
  const { adventureActivities, currency, settings, contentLoading, t } = useApp();
  const [search, setSearch] = useState('');

  usePageSeo({
    title: t('adventure.title'),
    description: t('adventure.subtitle'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  const list = useMemo(() => {
    if (!search.trim()) return adventureActivities;
    const q = search.toLowerCase();
    return adventureActivities.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.shortDescription.toLowerCase().includes(q),
    );
  }, [adventureActivities, search]);

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <PageHeader
        eyebrow={t('adventure.eyebrow')}
        title={t('adventure.title')}
        description={t('adventure.subtitle')}
      />

      <SafetyNotice
        title={t('adventure.disclaimerTitle')}
        body={t('adventure.disclaimerBody')}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#1C201E]/10">
        <div className="relative w-full sm:max-w-md">
          <Search
            className="w-4 h-4 text-[#5A625D] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('adventure.searchPlaceholder')}
            aria-label={t('adventure.searchAria')}
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#1C201E]/20 bg-white focus:border-[#1A3C2F] focus:outline-none"
          />
        </div>
        <span className="text-xs text-[#5A625D] tabular-nums">
          {t('adventure.count', { count: list.length })}
        </span>
      </div>

      {contentLoading && adventureActivities.length === 0 ? (
        <LoadingState label={t('common.loading')} />
      ) : list.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {list.map((act) => {
            const hasVerifiedPrice = Boolean(act.priceVerified && act.indicativePriceNpr > 0);
            const detailPath = `/adventure/${act.slug}`;
            const bookPath = `/booking?package=${encodeURIComponent(act.name)}`;

            return (
              <article
                key={act.id}
                className="group flex flex-col h-full nhj-card"
              >
                <Link to={detailPath} className="block relative aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                  <SafeImage
                    src={act.imageUrl}
                    alt={act.name}
                    fallbackLabel={act.name}
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </Link>
                <div className="p-6 flex flex-col flex-1">
                  <p className="text-xs text-[#5A625D] mb-2 leading-relaxed">
                    <span>{act.location}</span>
                  </p>
                  <h2 className="font-display text-xl text-[#1C201E] leading-snug mb-2 group-hover:text-[#1A3C2F] transition-colors">
                    <Link to={detailPath}>{act.name}</Link>
                  </h2>
                  <p className="text-xs text-[#1E4D6B] mb-3">{act.duration}</p>
                  <p className="text-sm text-[#5A625D] leading-relaxed line-clamp-3 mb-5">
                    {act.shortDescription}
                  </p>
                  <div className="mt-auto pt-4 border-t border-[#1C201E]/8 space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      {hasVerifiedPrice ? (
                        <>
                          <span className="text-xs text-[#5A625D]">{t('packages.verifiedFrom')}</span>
                          <span className="text-base font-semibold text-[#1A3C2F] tabular-nums">
                            {formatIndicativePrice(act.indicativePriceNpr, currency, act.priceCurrency || 'NPR')}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-[#1E4D6B]">
                          {t('packages.priceOnInquiry')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <Link
                        to={detailPath}
                        className="flex-1 min-w-[7rem] min-h-[40px] flex items-center justify-center text-center whitespace-nowrap py-2.5 px-3 text-xs font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors"
                      >
                        {t('adventure.viewActivity')}
                      </Link>
                      <Link
                        to={bookPath}
                        className="flex-1 min-w-[7rem] min-h-[40px] flex items-center justify-center text-center whitespace-nowrap py-2.5 px-3 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
                      >
                        {t('adventure.bookActivity')}
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={t('adventure.emptyTitle')}
          description={t('adventure.emptyBody')}
          action={
            search.trim() ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="nhj-btn-primary text-xs"
              >
                {t('packages.resetFilters')}
              </button>
            ) : undefined
          }
        />
      )}
    </main>
  );
}
