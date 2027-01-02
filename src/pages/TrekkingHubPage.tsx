import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { TREKKING_REGION_GROUPS } from '../data/masterCatalog';
import { buildBreadcrumbJsonLd, usePageSeo } from '../lib/seo';
import { PackageCard } from '../components/PackageCard';
import { EmptyState, LoadingState, PageHeader, SafetyNotice } from '../components/ui/PublicUi';
import { DifficultyLevel } from '../types';

export function TrekkingHubPage() {
  const { packages, settings, contentLoading, t } = useApp();
  const [searchParams] = useSearchParams();
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'all' | DifficultyLevel>('all');

  useEffect(() => {
    const regionParam = searchParams.get('region');
    setSelectedRegion(regionParam || 'all');

    if (searchParams.get('subcategory') === 'short') {
      setSearch('short');
    } else if (search === 'short') {
      setSearch('');
    }
  }, [searchParams]);

  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.trekking') },
    ],
    [t],
  );

  usePageSeo({
    title: t('meta.routes.trekking.title'),
    description: t('meta.routes.trekking.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
    jsonLd: origin ? buildBreadcrumbJsonLd(crumbs, origin) : undefined,
  });

  const allTreks = useMemo(
    () => packages.filter((p) => p.category === 'trekking'),
    [packages],
  );

  const filtered = useMemo(() => {
    return allTreks.filter((p) => {
      if (selectedRegion !== 'all' && p.trekkingRegionGroup !== selectedRegion) return false;
      if (difficulty !== 'all' && p.difficulty !== difficulty) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (q === 'short') {
          const isShort =
            (p.durationDays ?? 0) <= 7 ||
            (p.subcategory ?? '').toLowerCase().includes('short');
          if (!isShort) return false;
        } else {
          if (
            !p.title.toLowerCase().includes(q) &&
            !(p.packageCode ?? '').toLowerCase().includes(q) &&
            !p.region.toLowerCase().includes(q) &&
            !(p.trekkingRegionGroup ?? '').toLowerCase().includes(q) &&
            !(p.shortDescription ?? '').toLowerCase().includes(q)
          ) {
            return false;
          }
        }
      }
      return true;
    });
  }, [allTreks, selectedRegion, difficulty, search]);

  const grouped = useMemo(() => {
    return TREKKING_REGION_GROUPS.map((group) => ({
      group,
      items: filtered.filter((p) => p.trekkingRegionGroup === group),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const ungrouped = useMemo(
    () =>
      filtered.filter(
        (p) => !p.trekkingRegionGroup || !TREKKING_REGION_GROUPS.includes(p.trekkingRegionGroup),
      ),
    [filtered],
  );

  const hasFilters = selectedRegion !== 'all' || search.trim() !== '' || difficulty !== 'all';

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-12">
      <PageHeader
        breadcrumbs={crumbs}
        eyebrow={t('trekking.eyebrow')}
        title={t('trekking.title')}
        description={t('trekking.subtitle')}
      />

      <SafetyNotice
        title={t('trekking.safetyBannerTitle')}
        body={t('trekking.safetyBannerBody')}
      />

      {/* Region Tabs */}
      <div className="flex flex-wrap gap-x-6 gap-y-2 border-b border-[#1C201E]/10 pb-3 text-sm">
        <button
          type="button"
          aria-pressed={selectedRegion === 'all'}
          onClick={() => setSelectedRegion('all')}
          className={`min-h-[36px] pb-1 border-b-2 transition-colors cursor-pointer ${
            selectedRegion === 'all'
              ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium'
              : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
          }`}
        >
          {t('trekking.allRegions')} ({allTreks.length})
        </button>
        {TREKKING_REGION_GROUPS.map((group) => {
          const count = allTreks.filter((p) => p.trekkingRegionGroup === group).length;
          return (
            <button
              key={group}
              type="button"
              aria-pressed={selectedRegion === group}
              onClick={() => setSelectedRegion(group)}
              className={`min-h-[36px] pb-1 border-b-2 transition-colors cursor-pointer ${
                selectedRegion === group
                  ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium'
                  : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
              }`}
            >
              {group} ({count})
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative w-full md:max-w-md">
          <Search
            className="w-4 h-4 text-[#5A625D] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('trekking.searchPlaceholder')}
            aria-label={t('trekking.searchAria')}
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#1C201E]/20 bg-white focus:border-[#1A3C2F] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[#5A625D] tabular-nums">
            {t('trekking.count', { count: filtered.length })}
          </span>
          <select
            aria-label={t('packages.difficultyAria')}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as 'all' | DifficultyLevel)}
            className="border border-[#1C201E]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('packages.allDifficulties')}</option>
            <option value="Easy">{t('common.difficulties.Easy')}</option>
            <option value="Moderate">{t('common.difficulties.Moderate')}</option>
            <option value="Challenging">{t('common.difficulties.Challenging')}</option>
            <option value="Strenuous">{t('common.difficulties.Strenuous')}</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedRegion('all');
                setSearch('');
                setDifficulty('all');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D6B] hover:underline underline-offset-4 cursor-pointer"
            >
              <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t('packages.resetFilters')}
            </button>
          )}
        </div>
      </div>

      {/* Regional Sections */}
      {contentLoading && allTreks.length === 0 ? (
        <LoadingState label={t('common.loading')} />
      ) : grouped.length === 0 && ungrouped.length === 0 ? (
        <EmptyState
          title={t('trekking.emptyTitle')}
          description={t('trekking.emptyBody')}
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedRegion('all');
                  setSearch('');
                  setDifficulty('all');
                }}
                className="nhj-btn-primary text-xs"
              >
                {t('packages.resetFilters')}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-14">
          {grouped.map(({ group, items }) => (
            <section key={group} className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">{group}</h2>
                <span className="text-xs text-[#5A625D] tabular-nums">
                  {t('trekking.regionCount', { count: items.length })}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                {items.map((pkg) => (
                  <PackageCard key={pkg.id} pkg={pkg} />
                ))}
              </div>
            </section>
          ))}
          {ungrouped.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
              {ungrouped.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Cross-link to Adventure Activities */}
      <section className="bg-[#1A3C2F] text-white p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl">
            {t('trekking.exploreAdventureBannerTitle')}
          </h2>
          <p className="text-sm text-[#F5F2EC]/85 leading-relaxed">
            {t('trekking.exploreAdventureBannerBody')}
          </p>
        </div>
        <Link
          to="/adventure"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors shrink-0"
        >
          <span>{t('trekking.exploreAdventureCta')}</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </Link>
      </section>
    </main>
  );
}
