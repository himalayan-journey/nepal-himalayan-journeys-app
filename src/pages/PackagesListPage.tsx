import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';
import { PackageCard } from '../components/PackageCard';
import { EmptyState, LoadingState, PageHeader } from '../components/ui/PublicUi';
import { DifficultyLevel, PackageCategory, TourType } from '../types';

interface PackagesListPageProps {
  title: string;
  eyebrow: string;
  description: string;
  categoryFilter?: PackageCategory | 'all';
}

type DurationFilter = 'all' | '1d' | '2-4d' | '5-8d' | '9plus';
type BudgetFilter = 'all' | 'under75k' | '75k-150k' | '150k-250k' | 'over250k';
type SeasonFilter = 'all' | 'spring' | 'summer' | 'autumn' | 'winter';

const SEASON_MONTHS: Record<Exclude<SeasonFilter, 'all'>, string[]> = {
  spring: ['mar', 'apr', 'may', 'spring', 'year-round'],
  summer: ['jun', 'jul', 'aug', 'monsoon', 'summer', 'year-round'],
  autumn: ['sep', 'oct', 'nov', 'autumn', 'year-round'],
  winter: ['dec', 'jan', 'feb', 'winter', 'year-round'],
};

function matchesDuration(days: number, filter: DurationFilter): boolean {
  if (filter === 'all') return true;
  if (filter === '1d') return days <= 1;
  if (filter === '2-4d') return days >= 2 && days <= 4;
  if (filter === '5-8d') return days >= 5 && days <= 8;
  return days >= 9;
}

function matchesSeason(
  bestSeason: string | undefined,
  availableMonths: string[] | undefined,
  filter: SeasonFilter,
): boolean {
  if (filter === 'all') return true;
  if (availableMonths && availableMonths.length > 0) {
    const lowerMonths = availableMonths.map((m) => m.toLowerCase());
    if (SEASON_MONTHS[filter].some((m) => lowerMonths.some((lm) => lm.startsWith(m)))) {
      return true;
    }
  }
  const hay = (bestSeason ?? '').toLowerCase();
  if (!hay) return false;
  if (hay.includes('year-round')) return true;
  // Simple range awareness for Nepal's common season notations
  if (filter === 'spring' && (hay.includes('sep–may') || hay.includes('oct–apr') || hay.includes('feb–may') || hay.includes('mar–may'))) return true;
  if (filter === 'autumn' && (hay.includes('sep–may') || hay.includes('oct–apr') || hay.includes('sep–nov') || hay.includes('oct–nov') || hay.includes('oct–mar'))) return true;
  if (filter === 'winter' && (hay.includes('sep–may') || hay.includes('oct–apr') || hay.includes('oct–mar'))) return true;
  return SEASON_MONTHS[filter].some((m) => hay.includes(m));
}

function matchesBudget(priceNpr: number, verified: boolean | undefined, filter: BudgetFilter): boolean {
  if (filter === 'all') return true;
  if (!verified || priceNpr <= 0) return false;
  if (filter === 'under75k') return priceNpr < 75000;
  if (filter === '75k-150k') return priceNpr >= 75000 && priceNpr <= 150000;
  if (filter === '150k-250k') return priceNpr > 150000 && priceNpr <= 250000;
  return priceNpr > 250000;
}

export function PackagesListPage({
  title,
  eyebrow,
  description,
  categoryFilter = 'all',
}: PackagesListPageProps) {
  const { packages, packageCategories, destinations, settings, contentLoading, t } = useApp();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [destinationFilter, setDestinationFilter] = useState(() => searchParams.get('destination') || 'all');

  useEffect(() => {
    setDestinationFilter(searchParams.get('destination') || 'all');
  }, [searchParams]);
  const [tourCategoryFilter, setTourCategoryFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [difficulty, setDifficulty] = useState<'all' | DifficultyLevel | 'Not Applicable'>('all');
  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>('all');
  const [tourTypeFilter, setTourTypeFilter] = useState<'all' | Exclude<TourType, 'both'>>('all');
  const [departureDate, setDepartureDate] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'duration' | 'price'>('default');

  usePageSeo({
    title,
    description,
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  const hasActiveFilters =
    search.trim() !== '' ||
    destinationFilter !== 'all' ||
    tourCategoryFilter !== 'all' ||
    durationFilter !== 'all' ||
    budgetFilter !== 'all' ||
    difficulty !== 'all' ||
    seasonFilter !== 'all' ||
    tourTypeFilter !== 'all' ||
    departureDate !== '';

  const resetFilters = () => {
    setSearch('');
    setDestinationFilter('all');
    setTourCategoryFilter('all');
    setDurationFilter('all');
    setBudgetFilter('all');
    setDifficulty('all');
    setSeasonFilter('all');
    setTourTypeFilter('all');
    setDepartureDate('');
  };

  const basePackages = useMemo(() => {
    const tourOnly = packages.filter((p) => p.category !== 'trekking');
    if (categoryFilter === 'all') return tourOnly;
    return tourOnly.filter((p) => {
      if (p.category === categoryFilter) return true;
      const catRec = packageCategories.find((c) => c.slug === p.tourCategory);
      return catRec?.parentCategory === categoryFilter;
    });
  }, [packages, packageCategories, categoryFilter]);

  const visibleCategories = useMemo(
    () =>
      packageCategories.filter(
        (cat) =>
          cat.parentCategory !== 'trekking' &&
          cat.slug.toLowerCase() !== 'trekking' &&
          basePackages.some((p) => p.tourCategory === cat.slug),
      ),
    [packageCategories, basePackages],
  );

  const destinationOptions = useMemo(() => {
    const slugs = new Set<string>();
    for (const p of basePackages) {
      if (p.destinationSlug) slugs.add(p.destinationSlug);
      for (const rs of p.relatedDestinationSlugs ?? []) slugs.add(rs);
    }
    return [...slugs]
      .map((slug) => {
        const match = destinations.find((d) => d.slug === slug);
        return {
          slug,
          label: match?.name ?? slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [basePackages, destinations]);

  const list = useMemo(() => {
    let result = basePackages;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.packageCode ?? '').toLowerCase().includes(q) ||
          p.region.toLowerCase().includes(q) ||
          (p.country ?? '').toLowerCase().includes(q) ||
          (p.province ?? '').toLowerCase().includes(q) ||
          (p.district ?? '').toLowerCase().includes(q) ||
          (p.subcategory ?? '').toLowerCase().includes(q) ||
          (p.packageType ?? '').toLowerCase().includes(q) ||
          (p.shortDescription ?? '').toLowerCase().includes(q) ||
          (p.overview ?? '').toLowerCase().includes(q),
      );
    }

    if (destinationFilter !== 'all') {
      result = result.filter(
        (p) =>
          p.destinationSlug === destinationFilter ||
          (p.relatedDestinationSlugs ?? []).includes(destinationFilter),
      );
    }

    if (tourCategoryFilter !== 'all') {
      result = result.filter((p) => p.tourCategory === tourCategoryFilter);
    }

    if (durationFilter !== 'all') {
      result = result.filter((p) => matchesDuration(p.durationDays, durationFilter));
    }

    if (budgetFilter !== 'all') {
      result = result.filter((p) =>
        matchesBudget(p.indicativePriceNpr, p.priceVerified, budgetFilter),
      );
    }

    if (difficulty !== 'all') {
      result = result.filter((p) => p.difficulty === difficulty);
    }

    if (seasonFilter !== 'all') {
      result = result.filter((p) => matchesSeason(p.bestSeason, p.availableMonths, seasonFilter));
    }

    if (tourTypeFilter !== 'all') {
      result = result.filter(
        (p) => p.tourType === tourTypeFilter || p.tourType === 'both' || !p.tourType,
      );
    }

    if (departureDate) {
      result = result.filter(
        (p) =>
          p.availabilityVerified === true &&
          (p.departureDates ?? []).some((d) => d === departureDate),
      );
    }

    if (sortBy === 'duration') {
      result = [...result].sort((a, b) => a.durationDays - b.durationDays);
    } else if (sortBy === 'price') {
      result = [...result].sort((a, b) => {
        const aVer = a.priceVerified && a.indicativePriceNpr > 0;
        const bVer = b.priceVerified && b.indicativePriceNpr > 0;
        if (aVer && !bVer) return -1;
        if (!aVer && bVer) return 1;
        return a.indicativePriceNpr - b.indicativePriceNpr;
      });
    } else {
      result = [...result].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }

    return result;
  }, [
    basePackages,
    search,
    destinationFilter,
    tourCategoryFilter,
    durationFilter,
    budgetFilter,
    difficulty,
    seasonFilter,
    tourTypeFilter,
    departureDate,
    sortBy,
  ]);

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        maxWidthClass="max-w-2xl"
      />

      {/* Category Quick Browse Strip */}
      <div className="flex flex-wrap gap-x-5 gap-y-2 pb-4 border-b border-[#1C201E]/10 text-sm">
        <button
          type="button"
          aria-pressed={tourCategoryFilter === 'all'}
          onClick={() => setTourCategoryFilter('all')}
          className={`min-h-[36px] pb-1 border-b-2 transition-colors cursor-pointer ${
            tourCategoryFilter === 'all'
              ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium'
              : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
          }`}
        >
          {t('packages.allCategories')}
        </button>
        {visibleCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            aria-pressed={tourCategoryFilter === cat.slug}
            onClick={() => setTourCategoryFilter(cat.slug)}
            className={`min-h-[36px] pb-1 border-b-2 transition-colors cursor-pointer ${
              tourCategoryFilter === cat.slug
                ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium'
                : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Multi-Criteria Filter Toolbar */}
      <div className="space-y-4 pb-6 border-b border-[#1C201E]/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative w-full lg:max-w-md">
            <Search className="w-4 h-4 text-[#5A625D] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('packages.searchPlaceholder')}
              aria-label={t('packages.searchAria')}
              className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#1C201E]/20 bg-white focus:border-[#1A3C2F] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#5A625D] tabular-nums">
              {t('packages.count', { count: list.length })}
            </span>
            <select
              aria-label={t('packages.sortAria')}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'default' | 'duration' | 'price')}
              className="border border-[#1C201E]/20 bg-white px-3.5 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
            >
              <option value="default">{t('packages.sortDefault')}</option>
              <option value="duration">{t('packages.sortDuration')}</option>
              <option value="price">{t('packages.sortPrice')}</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D6B] hover:underline underline-offset-4 cursor-pointer"
              >
                <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {t('packages.resetFilters')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <select
            aria-label={t('packages.destinationAria')}
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value)}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('packages.allDestinations')}</option>
            {destinationOptions.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.label}
              </option>
            ))}
          </select>

          <select
            aria-label={t('packages.categoryAria')}
            value={tourCategoryFilter}
            onChange={(e) => setTourCategoryFilter(e.target.value)}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('packages.allCategories')}</option>
            {visibleCategories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label={t('packages.durationAria')}
            value={durationFilter}
            onChange={(e) => setDurationFilter(e.target.value as DurationFilter)}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('common.durationBuckets.all')}</option>
            <option value="1d">{t('common.durationBuckets.1d')}</option>
            <option value="2-4d">{t('common.durationBuckets.2-4d')}</option>
            <option value="5-8d">{t('common.durationBuckets.5-8d')}</option>
            <option value="9plus">{t('common.durationBuckets.9plus')}</option>
          </select>

          <select
            aria-label={t('packages.budgetAria')}
            value={budgetFilter}
            onChange={(e) => setBudgetFilter(e.target.value as BudgetFilter)}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('packages.allBudgets')}</option>
            <option value="under75k">{t('packages.budgetUnder75k')}</option>
            <option value="75k-150k">{t('packages.budget75k150k')}</option>
            <option value="150k-250k">{t('packages.budget150k250k')}</option>
            <option value="over250k">{t('packages.budgetOver250k')}</option>
          </select>

          <select
            aria-label={t('packages.difficultyAria')}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as 'all' | DifficultyLevel | 'Not Applicable')}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('packages.allDifficulties')}</option>
            <option value="Easy">{t('common.difficulties.Easy')}</option>
            <option value="Moderate">{t('common.difficulties.Moderate')}</option>
            <option value="Challenging">{t('common.difficulties.Challenging')}</option>
            <option value="Strenuous">{t('common.difficulties.Strenuous')}</option>
            <option value="Not Applicable">{t('common.difficulties.Not Applicable')}</option>
          </select>

          <select
            aria-label={t('packages.seasonAria')}
            value={seasonFilter}
            onChange={(e) => setSeasonFilter(e.target.value as SeasonFilter)}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('common.seasons.all')}</option>
            <option value="spring">{t('common.seasons.spring')}</option>
            <option value="summer">{t('common.seasons.summer')}</option>
            <option value="autumn">{t('common.seasons.autumn')}</option>
            <option value="winter">{t('common.seasons.winter')}</option>
          </select>

          <select
            aria-label={t('packages.tourTypeAria')}
            value={tourTypeFilter}
            onChange={(e) => setTourTypeFilter(e.target.value as 'all' | 'group' | 'private')}
            className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
          >
            <option value="all">{t('common.tourTypes.all')}</option>
            <option value="group">{t('common.tourTypes.group')}</option>
            <option value="private">{t('common.tourTypes.private')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex flex-wrap items-center gap-2 text-xs text-[#5A625D]">
            <span>{t('packages.departureDateLabel')}</span>
            <input
              type="date"
              aria-label={t('packages.departureDateAria')}
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="border border-[#1C201E]/20 bg-white px-3 py-1.5 text-sm text-[#1C201E] focus:border-[#1A3C2F] focus:outline-none"
            />
          </label>
          {budgetFilter !== 'all' && (
            <span className="text-xs text-[#1E4D6B]">{t('packages.budgetVerifiedOnlyNote')}</span>
          )}
        </div>
      </div>

      {contentLoading && packages.length === 0 ? (
        <LoadingState label={t('common.loading')} />
      ) : list.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {list.map((pkg) => (
            <PackageCard key={pkg.id} pkg={pkg} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={t('packages.emptyTitle')}
          description={t('packages.emptyBody')}
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="nhj-btn-primary text-xs"
              >
                {t('packages.resetFilters')}
              </button>
            ) : undefined
          }
        />
      )}

      <p className="text-xs text-[#5A625D] pt-4 border-t border-[#1C201E]/8">
        {t('packages.pricingNote')}
      </p>
    </main>
  );
}
