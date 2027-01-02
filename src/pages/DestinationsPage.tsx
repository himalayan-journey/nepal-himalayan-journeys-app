import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALL_DESTINATION_ACTIVITIES, REGION_GROUPS } from '../data/destinationsDirectory';
import { usePageSeo } from '../lib/seo';
import { SafeImage } from '../components/SafeImage';
import { RouteMap } from '../components/RouteMap';
import { DestinationCategory } from '../types';

const TYPE_KEYS: ('all' | DestinationCategory)[] = [
  'all',
  'himalaya',
  'heritage',
  'lakes',
  'wildlife',
  'pilgrimage',
];

export function DestinationsPage() {
  const { destinations, settings, t } = useApp();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>(searchParams.get('region') || 'all');
  const [typeFilter, setTypeFilter] = useState<'all' | DestinationCategory>('all');
  const [activityFilter, setActivityFilter] = useState<string>('all');
  const [durationFilter, setDurationFilter] = useState<string>('all');

  useEffect(() => {
    const r = searchParams.get('region');
    if (r) {
      setRegionFilter(r);
    }
  }, [searchParams]);

  usePageSeo({
    title: t('meta.destinations.title'),
    description: t('meta.destinations.description'),
    brandName: settings.companyName,
  });

  const activeDestinations = useMemo(
    () => destinations.filter((d) => !d.archived),
    [destinations],
  );

  const filtered = useMemo(() => {
    return activeDestinations.filter((d) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          d.name.toLowerCase().includes(q) ||
          d.region.toLowerCase().includes(q) ||
          (d.regionGroup ?? '').toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (regionFilter !== 'all') {
        const matchesRegion = d.regionGroup === regionFilter;
        const isSacredCrossList =
          regionFilter === 'Religious & Cultural' &&
          (d.slug === 'muktinath' || d.slug === 'pashupatinath');
        if (!matchesRegion && !isSacredCrossList) return false;
      }
      if (typeFilter !== 'all' && d.category !== typeFilter) return false;
      if (durationFilter !== 'all' && d.durationDaysRange !== durationFilter) return false;
      if (activityFilter !== 'all') {
        const actMatch = (d.popularActivities ?? []).some((a) =>
          a.toLowerCase().includes(activityFilter.toLowerCase()),
        );
        if (!actMatch) return false;
      }
      return true;
    });
  }, [activeDestinations, search, regionFilter, typeFilter, activityFilter, durationFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const d of filtered) {
      const key = d.regionGroup || t('destinations.otherGroup');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    }
    return Array.from(map.entries());
  }, [filtered, t]);

  const mapPoints = filtered
    .filter((d) => typeof d.lat === 'number' && typeof d.lng === 'number')
    .slice(0, 35)
    .map((d) => ({
      name: d.name,
      lat: d.lat as number,
      lng: d.lng as number,
      elevationM: d.elevationM ?? 1400,
      note: `${d.regionGroup ?? d.region}${d.durationLabel ? ` · ${d.durationLabel}` : ''}`,
    }));

  const clearFilters = () => {
    setSearch('');
    setRegionFilter('all');
    setTypeFilter('all');
    setActivityFilter('all');
    setDurationFilter('all');
  };

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-12">
      <div className="max-w-3xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('destinations.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('destinations.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('destinations.subtitle')}</p>
      </div>

      {/* Multi-Criteria Search & Filter Bar */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#5A625D] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('destinations.searchPlaceholder')}
              aria-label={t('destinations.searchAria')}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#1C201E]/20 focus:border-[#1A3C2F] focus:outline-none"
            />
          </div>

          <select
            aria-label={t('destinations.regionAria')}
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="bg-white border border-[#1C201E]/20 px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('destinations.allRegions')}</option>
            {REGION_GROUPS.map((rg) => (
              <option key={rg} value={rg}>
                {rg}
              </option>
            ))}
          </select>

          <select
            aria-label={t('destinations.activityAria')}
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
            className="bg-white border border-[#1C201E]/20 px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('destinations.allActivities')}</option>
            {ALL_DESTINATION_ACTIVITIES.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>

          <select
            aria-label={t('destinations.durationAria')}
            value={durationFilter}
            onChange={(e) => setDurationFilter(e.target.value)}
            className="bg-white border border-[#1C201E]/20 px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('common.durationBuckets.all')}</option>
            <option value="1d">{t('common.durationBuckets.1d')}</option>
            <option value="2-4d">{t('common.durationBuckets.2-4d')}</option>
            <option value="5-8d">{t('common.durationBuckets.5-8d')}</option>
            <option value="9plus">{t('common.durationBuckets.9plus')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#1C201E]/8">
          <div className="flex flex-wrap gap-1">
            {TYPE_KEYS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  typeFilter === val
                    ? 'bg-[#1A3C2F] text-white'
                    : 'text-[#5A625D] hover:text-[#1C201E] hover:bg-white'
                }`}
              >
                {t(`common.destinationTypes.${val}`)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-[#5A625D]">
            <span className="tabular-nums">{t('destinations.count', { count: filtered.length })}</span>
            {(search || regionFilter !== 'all' || typeFilter !== 'all' || activityFilter !== 'all' || durationFilter !== 'all') && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-[#1E4D6B] underline underline-offset-4 cursor-pointer"
              >
                {t('destinations.resetFilters')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Grouped Directory Listing */}
      {grouped.length > 0 ? (
        <div className="space-y-14">
          {grouped.map(([groupName, items]) => (
            <section key={groupName} className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1C201E]/12 pb-3">
                <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">{groupName}</h2>
                <span className="text-xs text-[#5A625D] tabular-nums">
                  {t('destinations.placesCount', { count: items.length })}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {items.map((dest) => (
                  <article
                    key={dest.id}
                    className="group bg-white border border-[#1C201E]/10 hover:border-[#1A3C2F]/35 transition-colors flex flex-col"
                  >
                    <Link to={`/destinations/${dest.slug}`} className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                      <SafeImage
                        src={dest.imageUrl}
                        alt={dest.name}
                        fallbackLabel={dest.name}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    </Link>
                    <div className="p-6 flex flex-col flex-1">
                      <p className="text-xs text-[#5A625D] mb-1.5 tabular-nums">
                        {dest.elevationM !== undefined
                          ? t('common.elevationMeters', { value: dest.elevationM.toLocaleString() })
                          : dest.region}
                        {dest.durationLabel ? ` · ${dest.durationLabel}` : ''}
                      </p>
                      <h3 className="font-display text-xl text-[#1C201E] group-hover:text-[#1A3C2F] mb-2">
                        <Link to={`/destinations/${dest.slug}`}>{dest.name}</Link>
                      </h3>
                      <p className="text-sm text-[#5A625D] leading-relaxed line-clamp-2 mb-3 flex-1">
                        {dest.summary}
                      </p>
                      {dest.popularActivities && dest.popularActivities.length > 0 && (
                        <p className="text-xs text-[#1E4D6B] mb-4 line-clamp-1">
                          {dest.popularActivities.join(' · ')}
                        </p>
                      )}
                      <Link
                        to={`/destinations/${dest.slug}`}
                        className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3C2F] hover:text-[#1E4D6B] pt-3 border-t border-[#1C201E]/8"
                      >
                        <span>{t('common.exploreDestination')}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="bg-[#F5F2EC] p-12 text-center space-y-3">
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('destinations.emptyTitle')}</h2>
          <p className="text-sm text-[#5A625D]">{t('destinations.emptyBody')}</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer"
          >
            {t('destinations.resetFilters')}
          </button>
        </div>
      )}

      {mapPoints.length > 0 && (
        <section className="pt-8 space-y-4">
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('destinations.mapHeading')}</h2>
          <RouteMap points={mapPoints} heightClass="h-[420px]" />
        </section>
      )}
    </main>
  );
}
