import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Globe,
  Headphones,
  Landmark,
  MapPin,
  Mountain,
  Receipt,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trees,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { usePageSeo } from '../lib/seo';
import { SafeImage } from '../components/SafeImage';
import { PackageCard } from '../components/PackageCard';
import { InquiryForm } from '../components/InquiryForm';

const TRAVEL_CATEGORIES = [
  { key: 'nepalTours', to: '/tour-packages', icon: MapPin },
  { key: 'trekking', to: '/trekking', icon: Mountain },
  { key: 'adventure', to: '/adventure', icon: Compass },
  { key: 'wildlife', to: '/wildlife-safari', icon: Trees },
  { key: 'cultural', to: '/tour-packages', icon: Landmark },
  { key: 'pilgrimage', to: '/pilgrimage-tours', icon: Sun },
  { key: 'luxury', to: '/custom-trip', icon: Sparkles },
  { key: 'international', to: '/international-tours', icon: Globe },
] as const;

const FEATURED_DESTINATION_SLUGS = [
  'kathmandu-valley',
  'pokhara-phewa-valley',
  'chitwan-national-park',
  'lumbini-sacred-garden',
  'everest-khumbu',
  'annapurna-region',
  'langtang-valley',
  'upper-mustang',
  'manaslu-region',
  'janakpur-mithila',
];

const FEATURED_TREK_SLUGS = [
  'everest-base-camp-trek',
  'annapurna-base-camp-trek',
  'ghorepani-poon-hill-trek',
  'mardi-himal-trek',
  'langtang-valley-trek',
  'manaslu-circuit-trek',
];

const WHY_CHOOSE_KEYS = [
  { key: 'localExpertise', icon: MapPin },
  { key: 'experiencedGuides', icon: Users },
  { key: 'personalized', icon: SlidersHorizontal },
  { key: 'safety', icon: ShieldCheck },
  { key: 'transparentPricing', icon: Receipt },
  { key: 'customerSupport', icon: Headphones },
] as const;

export function HomePage() {
  const { settings, destinations, packages, blogPosts, approvedReviews, galleryItems, t } = useApp();
  const navigate = useNavigate();

  const [heroSearch, setHeroSearch] = useState('');
  const [heroScope, setHeroScope] = useState<'all' | 'trekking' | 'tour' | 'destinations'>('all');

  usePageSeo({
    title: t('meta.home.title'),
    description: t('meta.home.description'),
    brandName: settings.companyName,
  });

  const liveSearchMatches = useMemo(() => {
    const q = heroSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { label: string; meta: string; to: string }[] = [];

    if (heroScope === 'all' || heroScope === 'destinations') {
      destinations.forEach((d) => {
        if (d.name.toLowerCase().includes(q) || d.region.toLowerCase().includes(q)) {
          results.push({
            label: d.name,
            meta: t('hero.resultDestination', { region: d.region }),
            to: `/destinations/${d.slug}`,
          });
        }
      });
    }
    if (heroScope === 'all' || heroScope === 'trekking' || heroScope === 'tour') {
      packages.forEach((p) => {
        if (heroScope === 'trekking' && p.category !== 'trekking') return;
        if (heroScope === 'tour' && p.category === 'trekking') return;
        if (p.title.toLowerCase().includes(q) || p.region.toLowerCase().includes(q)) {
          const base = p.category === 'trekking' ? '/trekking' : '/tour-packages';
          results.push({
            label: p.title,
            meta: t('hero.resultPackage', {
              days: p.durationDays,
              difficulty: t(`common.difficulties.${p.difficulty}`),
            }),
            to: `${base}/${p.slug}`,
          });
        }
      });
    }
    return results.slice(0, 6);
  }, [heroSearch, heroScope, destinations, packages, t]);

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (liveSearchMatches.length > 0) {
      navigate(liveSearchMatches[0].to);
      return;
    }
    if (heroScope === 'destinations') navigate('/destinations');
    else if (heroScope === 'trekking') navigate('/trekking');
    else navigate('/tour-packages');
  };

  const featuredDestinations = useMemo(() => {
    const bySlug = new Map(destinations.map((d) => [d.slug, d]));
    const ordered = FEATURED_DESTINATION_SLUGS.map((s) => bySlug.get(s)).filter(Boolean);
    return ordered.length >= 6 ? ordered : destinations.slice(0, 10);
  }, [destinations]);

  const popularTourPackages = useMemo(
    () => packages.filter((p) => p.category !== 'trekking').slice(0, 6),
    [packages],
  );

  const popularTreks = useMemo(() => {
    const bySlug = new Map(packages.map((p) => [p.slug, p]));
    const ordered = FEATURED_TREK_SLUGS.map((s) => bySlug.get(s)).filter(Boolean);
    return ordered.length > 0 ? ordered : packages.filter((p) => p.category === 'trekking');
  }, [packages]);

  const galleryPreview = useMemo(
    () => galleryItems.filter((g) => g.mediaType === 'photo').slice(0, 4),
    [galleryItems],
  );

  return (
    <main>
      {/* 1. HERO SECTION */}
      <section className="relative min-h-[84vh] flex items-end bg-[#122920] overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={IMAGES.everest}
            alt={t('hero.imageAlt')}
            loading="eager"
            fetchPriority="high"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#122920]/92 via-[#122920]/45 to-[#122920]/20" />
        </div>

        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-8 pt-28 pb-14 md:pb-18 space-y-8">
          <div className="max-w-3xl">
            <p className="text-sm text-[#F5F2EC]/85 mb-3">{t('hero.eyebrow')}</p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[60px] font-medium text-white leading-[1.06] tracking-tight mb-5">
              {settings.heroHeadline || t('hero.title')}
            </h1>
            <p className="text-base sm:text-lg text-[#F5F2EC]/90 leading-relaxed max-w-2xl mb-7">
              {settings.heroSubheadline}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                to="/tour-packages"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors text-center"
              >
                <span>{t('hero.explorePackages')}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
              <Link
                to="/custom-trip"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-medium text-white border border-white/50 hover:bg-white/12 transition-colors text-center"
              >
                {t('hero.planYourTrip')}
              </Link>
            </div>
          </div>

          {/* Interactive Destination & Package Search Bar */}
          <div className="relative max-w-3xl">
            <form
              onSubmit={handleHeroSearchSubmit}
              className="bg-white p-2 flex flex-col sm:flex-row gap-2 shadow-2xl shadow-black/25"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#5A625D] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder={t('hero.searchPlaceholder')}
                  aria-label={t('hero.searchAria')}
                  className="w-full pl-10 pr-3 py-3 text-sm text-[#1C201E] bg-transparent focus:outline-none"
                />
              </div>
              <select
                aria-label={t('hero.searchCategoryAria')}
                value={heroScope}
                onChange={(e) => setHeroScope(e.target.value as 'all' | 'trekking' | 'tour' | 'destinations')}
                className="border-t sm:border-t-0 sm:border-l border-[#1C201E]/12 px-4 py-3 text-sm text-[#1C201E] bg-white focus:outline-none"
              >
                <option value="all">{t('hero.scopes.all')}</option>
                <option value="trekking">{t('hero.scopes.trekking')}</option>
                <option value="tour">{t('hero.scopes.tour')}</option>
                <option value="destinations">{t('hero.scopes.destinations')}</option>
              </select>
              <button
                type="submit"
                className="px-6 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors shrink-0 cursor-pointer"
              >
                {t('hero.searchButton')}
              </button>
            </form>

            {liveSearchMatches.length > 0 && (
              <div className="absolute inset-x-0 top-full mt-1 bg-white border border-[#1C201E]/12 shadow-xl z-30 divide-y divide-[#1C201E]/8">
                {liveSearchMatches.map((item) => (
                  <Link
                    key={item.to + item.label}
                    to={item.to}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-[#F5F2EC] transition-colors"
                  >
                    <span className="text-sm font-medium text-[#1C201E]">{item.label}</span>
                    <span className="text-xs text-[#5A625D]">{item.meta}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. TRAVEL CATEGORIES */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.categories.eyebrow')}</p>
            <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
              {t('home.categories.title')}
            </h2>
          </div>
          <Link to="/services" className="text-sm font-medium text-[#1A3C2F] underline underline-offset-4 hover:text-[#1E4D6B]">
            {t('home.categories.viewAll')}
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {TRAVEL_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.key}
                to={cat.to}
                className="group p-6 bg-[#F5F2EC] border border-[#1C201E]/8 hover:bg-white hover:border-[#1A3C2F]/35 transition-colors flex flex-col"
              >
                <Icon className="w-5 h-5 text-[#1A3C2F] stroke-[1.6] mb-4 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-xl text-[#1C201E] group-hover:text-[#1A3C2F] mb-1.5">
                  {t(`home.categories.items.${cat.key}.title`)}
                </h3>
                <p className="text-xs text-[#5A625D] leading-relaxed">
                  {t(`home.categories.items.${cat.key}.desc`)}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. FEATURED DESTINATIONS */}
      <section className="bg-[#F5F2EC] py-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.featuredDestinations.eyebrow')}</p>
              <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
                {t('home.featuredDestinations.title')}
              </h2>
            </div>
            <Link
              to="/destinations"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3C2F] hover:text-[#1E4D6B]"
            >
              <span>{t('home.featuredDestinations.viewMap')}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {featuredDestinations.map((dest) => {
              if (!dest) return null;
              return (
                <article
                  key={dest.id}
                  className="group bg-white border border-[#1C201E]/10 hover:border-[#1A3C2F]/35 transition-colors flex flex-col"
                >
                  <Link to={`/destinations/${dest.slug}`} className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                    <SafeImage
                      src={dest.imageUrl}
                      alt={t('home.featuredDestinations.imageAlt', { name: dest.name, region: dest.region })}
                      fallbackLabel={dest.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </Link>
                  <div className="p-4 flex flex-col flex-1">
                    <h3 className="font-display text-lg text-[#1C201E] mb-1">{dest.name}</h3>
                    <p className="text-xs text-[#5A625D] leading-relaxed line-clamp-2 mb-3">
                      {dest.summary}
                    </p>
                    {dest.popularActivities && dest.popularActivities.length > 0 && (
                      <p className="text-[11px] text-[#1E4D6B] mb-4 line-clamp-1">
                        {dest.popularActivities.join(' · ')}
                      </p>
                    )}
                    <Link
                      to={`/destinations/${dest.slug}`}
                      className="mt-auto text-xs font-medium text-[#1A3C2F] inline-flex items-center gap-1 hover:text-[#1E4D6B]"
                    >
                      <span>{t('common.exploreDestination')}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. POPULAR TOUR PACKAGES */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.popularTours.eyebrow')}</p>
            <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
              {t('home.popularTours.title')}
            </h2>
          </div>
          <Link to="/tour-packages" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3C2F] hover:text-[#1E4D6B]">
            <span>{t('home.popularTours.viewAll')}</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {popularTourPackages.map((pkg) => (
            <PackageCard key={pkg.id} pkg={pkg} />
          ))}
        </div>
        <p className="text-xs text-[#5A625D] mt-6">{t('home.popularTours.disclaimer')}</p>
      </section>

      {/* 5. POPULAR TREKKING PACKAGES */}
      <section className="bg-[#F5F2EC] py-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.popularTreks.eyebrow')}</p>
              <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
                {t('home.popularTreks.title')}
              </h2>
            </div>
            <Link to="/trekking" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1A3C2F] hover:text-[#1E4D6B]">
              <span>{t('home.popularTreks.viewAll')}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {popularTreks.map((pkg) => (
              pkg ? <PackageCard key={pkg.id} pkg={pkg} /> : null
            ))}
          </div>
        </div>
      </section>

      {/* 6. WHY CHOOSE US? */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.whyChoose.eyebrow')}</p>
          <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight mb-3">
            {t('home.whyChoose.title')}
          </h2>
          <p className="text-base text-[#5A625D] leading-relaxed">{t('home.whyChoose.subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {WHY_CHOOSE_KEYS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.key} className="pb-6 border-b border-[#1C201E]/10 space-y-2.5">
                <Icon className="w-5 h-5 text-[#1A3C2F] stroke-[1.6] shrink-0" aria-hidden="true" />
                <h3 className="font-display text-xl text-[#1C201E]">
                  {t(`home.whyChoose.items.${item.key}.title`)}
                </h3>
                <p className="text-sm text-[#5A625D] leading-relaxed">
                  {t(`home.whyChoose.items.${item.key}.body`)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. CUSTOM TRIP PLANNER */}
      <section className="bg-[#F5F2EC] py-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs text-[#1E4D6B] font-medium">{t('home.customPlanner.eyebrow')}</p>
            <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
              {t('home.customPlanner.title')}
            </h2>
            <p className="text-base text-[#5A625D] leading-relaxed">{t('home.customPlanner.body')}</p>
            <div className="aspect-[4/3] overflow-hidden bg-[#EAE4D9] mt-4">
              <SafeImage
                src={IMAGES.mustang}
                alt={t('home.customPlanner.imageAlt')}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#1C201E]/10 p-6 sm:p-10">
            <InquiryForm mode="custom_trip" />
          </div>
        </div>
      </section>

      {/* 8. CUSTOMER TESTIMONIALS (Verified only) */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.testimonials.eyebrow')}</p>
            <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
              {t('home.testimonials.title')}
            </h2>
          </div>
          <Link to="/reviews" className="text-sm font-medium text-[#1A3C2F] underline underline-offset-4">
            {approvedReviews.length > 0 ? t('home.testimonials.readAll') : t('home.testimonials.shareFirst')}
          </Link>
        </div>

        {approvedReviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {approvedReviews.slice(0, 3).map((rev) => (
              <blockquote key={rev.id} className="p-7 border border-[#1C201E]/10 bg-white space-y-3">
                <p className="text-xs text-[#1E4D6B] tabular-nums">
                  {rev.rating} / 5 · {rev.tripTitle}
                </p>
                <p className="text-sm text-[#1C201E] leading-relaxed">“{rev.comment}”</p>
                <footer className="text-xs text-[#5A625D] pt-2 border-t border-[#1C201E]/8">
                  {rev.reviewerName}
                  {rev.country ? ` · ${rev.country}` : ''}
                </footer>
              </blockquote>
            ))}
          </div>
        ) : (
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h3 className="font-display text-2xl text-[#1A3C2F] mb-2">
                {t('home.testimonials.emptyTitle')}
              </h3>
              <p className="text-sm text-[#5A625D] leading-relaxed">{t('home.testimonials.emptyBody')}</p>
            </div>
            <Link
              to="/reviews"
              className="px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] shrink-0 text-center"
            >
              {t('home.testimonials.submitCta')}
            </Link>
          </div>
        )}
      </section>

      {/* 9. TRAVEL INSPIRATION */}
      <section className="bg-[#F5F2EC] py-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 space-y-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('home.inspiration.eyebrow')}</p>
              <h2 className="font-display text-3xl sm:text-4xl text-[#1A3C2F] tracking-tight">
                {t('home.inspiration.title')}
              </h2>
            </div>
            <div className="flex flex-wrap gap-5 text-sm font-medium">
              <Link to="/blog" className="text-[#1A3C2F] underline underline-offset-4">{t('home.inspiration.blog')}</Link>
              <Link to="/travel-guide" className="text-[#1A3C2F] underline underline-offset-4">{t('home.inspiration.guide')}</Link>
              <Link to="/gallery" className="text-[#1A3C2F] underline underline-offset-4">{t('home.inspiration.gallery')}</Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {blogPosts.slice(0, 3).map((post) => (
              <article key={post.id} className="bg-white border border-[#1C201E]/10 flex flex-col">
                <Link to={`/blog/${post.slug}`} className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                  <SafeImage
                    src={post.imageUrl}
                    alt={post.title}
                    fallbackLabel={post.title}
                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                  />
                </Link>
                <div className="p-6 flex flex-col flex-1">
                  <p className="text-xs text-[#5A625D] mb-2">
                    {post.category} · {t('common.minRead', { count: post.readTimeMin ?? 4 })}
                  </p>
                  <h3 className="font-display text-xl text-[#1C201E] leading-snug mb-2">
                    <Link to={`/blog/${post.slug}`} className="hover:text-[#1A3C2F]">
                      {post.title}
                    </Link>
                  </h3>
                  <p className="text-sm text-[#5A625D] leading-relaxed line-clamp-3 mb-4">
                    {post.excerpt}
                  </p>
                  <Link to={`/blog/${post.slug}`} className="mt-auto text-sm font-medium text-[#1E4D6B] hover:text-[#1A3C2F]">
                    {t('home.inspiration.readArticle')}
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {/* Photography Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {galleryPreview.map((item) => (
              <Link
                key={item.id}
                to="/gallery"
                className="group relative aspect-[4/3] overflow-hidden bg-[#EAE4D9]"
              >
                <SafeImage
                  src={item.mediaUrl}
                  alt={item.altText || item.title}
                  className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-4">
                  <span className="text-xs font-medium text-white truncate">{item.location}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 10. CALL TO ACTION */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 pt-20">
        <div className="bg-[#1A3C2F] text-white p-10 sm:p-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7">
            <h2 className="font-display text-3xl sm:text-5xl leading-tight mb-4">
              {t('home.cta.title')}
            </h2>
            <p className="text-base text-[#F5F2EC]/85 max-w-xl leading-relaxed">
              {t('home.cta.body')}
            </p>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-4">
            <Link
              to="/tour-packages"
              className="px-6 py-3.5 text-sm font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors text-center"
            >
              {t('home.cta.exploreTours')}
            </Link>
            <Link
              to="/contact"
              className="px-6 py-3.5 text-sm font-medium border border-white/45 text-white hover:bg-white/10 transition-colors text-center"
            >
              {t('home.cta.contactTeam')}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
