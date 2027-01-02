import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildBreadcrumbJsonLd, usePageSeo } from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SafeImage } from '../components/SafeImage';
import { PackageCard } from '../components/PackageCard';
import { RouteMap } from '../components/RouteMap';

export function DestinationDetailPage() {
  const { slug } = useParams();
  const { destinations, packages, settings, t } = useApp();
  const dest = destinations.find((d) => d.slug === slug);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.destinations'), to: '/destinations' },
      ...(dest ? [{ label: dest.name }] : []),
    ],
    [dest, t],
  );

  usePageSeo({
    title: dest?.seoTitle || (dest ? dest.name : t('meta.destinationNotFound.title')),
    description: dest?.seoDescription || dest?.summary || t('meta.destinationNotFound.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: dest?.imageUrl || settings.seoDefaultImage,
    jsonLd: dest && origin ? buildBreadcrumbJsonLd(crumbs, origin) : undefined,
  });

  if (!dest) {
    return (
      <main className="max-w-4xl mx-auto px-6 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-[#1A3C2F]">{t('destinations.detail.notFound')}</h1>
        <Link to="/destinations" className="text-sm text-[#1E4D6B] underline underline-offset-4">
          {t('destinations.detail.backAll')}
        </Link>
      </main>
    );
  }

  const matchedPackages = useMemo(() => {
    return packages.filter((p) => {
      const titleLower = p.title.toLowerCase();
      const isGeneric =
        titleLower.includes('tailor-made') ||
        titleLower.includes('custom') ||
        titleLower.includes('private nepal journey');
      if (isGeneric) {
        return p.destinationSlug === dest.slug || (dest.relatedPackageSlugs ?? []).includes(p.slug);
      }

      // 1. Strict explicit mapping via relatedPackageSlugs, relatedDestinationSlugs, or destinationSlug
      const isExplicitlyLinked =
        (dest.relatedPackageSlugs ?? []).includes(p.slug) ||
        (p.relatedDestinationSlugs ?? []).includes(dest.slug) ||
        p.destinationSlug === dest.slug;

      if (isExplicitlyLinked) return true;

      // 2. Strict route point matching (e.g. package routePoints include this destination)
      const destName = dest.name.toLowerCase();
      const isGenericDest = destName === 'nepal' || destName === 'all nepal';
      if (!isGenericDest) {
        const routeMatch = (p.routePoints ?? []).some((rp) => {
          const rpName = rp.name.toLowerCase();
          return rpName === destName || (rpName.length >= 5 && (rpName.includes(destName) || destName.includes(rpName)));
        });
        if (routeMatch) return true;
      }

      // 3. Fallback for broader region destinations (only if destination does NOT have any explicit relatedPackageSlugs specified)
      if (!dest.relatedPackageSlugs || dest.relatedPackageSlugs.length === 0) {
        const regionMatch =
          p.region.toLowerCase() === dest.region.toLowerCase() ||
          (Boolean(p.trekkingRegionGroup) &&
            Boolean(dest.regionGroup) &&
            p.trekkingRegionGroup!.toLowerCase() === dest.regionGroup!.toLowerCase());
        if (regionMatch) return true;
      }

      return false;
    });
  }, [packages, dest]);

  const relatedTourPackages = useMemo(
    () => matchedPackages.filter((p) => p.category !== 'trekking'),
    [matchedPackages],
  );
  const relatedTrekkingPackages = useMemo(
    () => matchedPackages.filter((p) => p.category === 'trekking'),
    [matchedPackages],
  );

  const getGridClass = (count: number) => {
    if (count === 2) return 'grid grid-cols-1 md:grid-cols-2 gap-7';
    if (count === 4) return 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-7';
    if (count === 1) return 'grid grid-cols-1 gap-7 max-w-md';
    return 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7';
  };

  const attractions = dest.attractions?.length ? dest.attractions : dest.highlights ?? [];
  const gallery = dest.galleryImages?.length
    ? dest.galleryImages
    : dest.imageUrl
    ? [dest.imageUrl]
    : [];

  return (
    <main>
      {/* 1. Destination Name & 2. Main Image */}
      <section className="relative min-h-[380px] py-12 bg-[#122920] flex items-end overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={dest.imageUrl}
            alt={`${dest.name} — ${dest.region}`}
            loading="eager"
            fetchPriority="high"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#122920]/90 via-[#122920]/35 to-transparent" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto w-full px-6 sm:px-8 pt-24 pb-2 text-white">
          <div className="mb-3 [&_nav]:text-[#F5F2EC]/80 [&_span]:text-white [&_a:hover]:text-white [&_svg]:text-[#F5F2EC]/60">
            <Breadcrumbs items={crumbs} />
          </div>
          <Link
            to="/destinations"
            className="inline-flex items-center gap-1.5 text-xs text-[#F5F2EC]/80 hover:text-white mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('destinations.detail.allDestinations')}
          </Link>
          <p className="text-sm text-[#F5F2EC]/85 mb-2">
            {dest.regionGroup || dest.region}
            {dest.elevationM !== undefined
              ? ` · ${t('common.elevationMeters', { value: dest.elevationM.toLocaleString() })}`
              : ''}
            {dest.durationLabel ? ` · ${dest.durationLabel}` : ''}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl tracking-tight">{dest.name}</h1>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-12">
          {/* 3. Introduction & 4. Geographical Location */}
          <div className="space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">
              {t('destinations.detail.introduction')}
            </h2>
            <p className="text-base text-[#1C201E]/90 leading-relaxed">
              {dest.description || dest.summary}
            </p>
            <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-5 text-sm text-[#1C201E]">
              <strong className="font-semibold text-[#1A3C2F]">
                {t('destinations.detail.geographicalLocation')}{' '}
              </strong>
              <span>
                {dest.geographicalLocation ||
                  `${dest.region}${
                    dest.elevationM !== undefined
                      ? ` · ${t('common.elevationMeters', { value: dest.elevationM.toLocaleString() })}`
                      : ''
                  }`}
              </span>
            </div>
          </div>

          {/* 5. Major Attractions & 6. Things to Do */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-3">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('destinations.detail.majorAttractions')}
              </h2>
              <ul className="space-y-2.5 text-sm text-[#1C201E]">
                {attractions.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('destinations.detail.thingsToDo')}
              </h2>
              <ul className="space-y-2.5 text-sm text-[#1C201E]">
                {(dest.thingsToDo ?? dest.popularActivities ?? []).map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#1E4D6B] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 8. How to Reach & 9. Accommodation & 12. Local Culture */}
          <div className="space-y-8 border-t border-[#1C201E]/10 pt-10">
            <div>
              <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
                {t('destinations.detail.howToReach')}
              </h2>
              <p className="text-sm sm:text-base text-[#5A625D] leading-relaxed">
                {dest.howToReach || t('destinations.detail.howToReachFallback')}
              </p>
            </div>

            <div>
              <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
                {t('destinations.detail.accommodation')}
              </h2>
              <p className="text-sm sm:text-base text-[#5A625D] leading-relaxed">
                {dest.accommodationOptions || t('destinations.detail.accommodationFallback')}
              </p>
            </div>

            <div>
              <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
                {t('destinations.detail.localCulture')}
              </h2>
              <p className="text-sm sm:text-base text-[#5A625D] leading-relaxed">
                {dest.localCulture || t('destinations.detail.localCultureFallback')}
              </p>
            </div>
          </div>

          {/* 13. Travel Tips & 14. Safety Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-6 space-y-3">
              <h2 className="font-display text-xl text-[#1A3C2F]">
                {t('destinations.detail.travelTips')}
              </h2>
              <ul className="space-y-2 text-sm text-[#1C201E]">
                {(dest.travelTips ?? [t('destinations.detail.travelTipsFallback')]).map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white border border-[#1C201E]/12 p-6 space-y-3">
              <h2 className="font-display text-xl text-[#1A3C2F]">
                {t('destinations.detail.safetyInfo')}
              </h2>
              <p className="text-sm text-[#5A625D] leading-relaxed">
                {dest.safetyInfo || t('destinations.detail.safetyInfoFallback')}
              </p>
            </div>
          </div>

          {/* 18. Interactive Map */}
          {typeof dest.lat === 'number' && typeof dest.lng === 'number' && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('destinations.detail.interactiveMap')}
              </h2>
              <RouteMap
                points={[
                  {
                    name: dest.name,
                    lat: dest.lat,
                    lng: dest.lng,
                    elevationM: dest.elevationM ?? 1400,
                    note: dest.region,
                  },
                ]}
                heightClass="h-[340px]"
              />
            </div>
          )}

          {/* 19. Photo Gallery */}
          {gallery.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('destinations.detail.photoGallery')}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {gallery.map((imgUrl, idx) => (
                  <button
                    key={imgUrl + idx}
                    type="button"
                    onClick={() => setLightboxImg(imgUrl)}
                    className="aspect-[4/3] overflow-hidden bg-[#EAE4D9] cursor-pointer"
                  >
                    <SafeImage
                      src={imgUrl}
                      alt={t('destinations.detail.photoAlt', { name: dest.name, index: idx + 1 })}
                      className="w-full h-full object-cover hover:scale-[1.04] transition-transform duration-500"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 17. Frequently Asked Questions */}
          {dest.faqs && dest.faqs.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('destinations.detail.faqs')}
              </h2>
              <div className="border-t border-[#1C201E]/12 divide-y divide-[#1C201E]/12">
                {dest.faqs.map((faq, i) => {
                  const isOpen = openFaq === i;
                  return (
                    <div key={faq.question} className="py-4">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? -1 : i)}
                        aria-expanded={isOpen}
                        className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <h3 className="text-base font-semibold text-[#1C201E]">{faq.question}</h3>
                        <ChevronDown
                          className={`w-4 h-4 text-[#5A625D] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && (
                        <p className="mt-2 text-sm text-[#5A625D] leading-relaxed">{faq.answer}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Facts Sticky Sidebar */}
        <aside className="lg:col-span-4">
          <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-7 space-y-5 lg:sticky lg:top-24">
            <h2 className="font-display text-xl text-[#1A3C2F]">
              {t('destinations.detail.atAGlance')}
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                <dt className="text-[#5A625D]">{t('common.region')}</dt>
                <dd className="font-medium text-[#1C201E] text-right">{dest.regionGroup || dest.region}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                <dt className="text-[#5A625D]">{t('destinations.detail.bestTime')}</dt>
                <dd className="font-medium text-[#1C201E] text-right">
                  {dest.bestSeason || t('destinations.detail.defaultSeason')}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                <dt className="text-[#5A625D]">{t('destinations.detail.travelDuration')}</dt>
                <dd className="font-medium text-[#1C201E] text-right">
                  {dest.durationLabel || t('common.flexible')}
                </dd>
              </div>
              {dest.difficulty && dest.difficulty !== 'Not Applicable' && (
                <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                  <dt className="text-[#5A625D]">{t('destinations.detail.difficultyLevel')}</dt>
                  <dd className="font-medium text-[#1C201E]">
                    {t(`common.difficulties.${dest.difficulty}`)}
                  </dd>
                </div>
              )}
              {dest.elevationM !== undefined && (
                <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-[#1C201E]/10">
                  <dt className="text-[#5A625D]">{t('common.elevation')}</dt>
                  <dd className="font-medium text-[#1C201E] tabular-nums">
                    {t('common.elevationMeters', { value: dest.elevationM.toLocaleString() })}
                  </dd>
                </div>
              )}
            </dl>
            <div className="space-y-2.5 pt-2">
              <Link
                to={`/booking?package=${encodeURIComponent(dest.name)}`}
                className="block w-full text-center px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
              >
                {t('destinations.detail.bookingInquiry')}
              </Link>
              <Link
                to="/custom-trip"
                className="block w-full text-center px-5 py-3 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-white transition-colors"
              >
                {t('destinations.detail.customizeTrip')}
              </Link>
            </div>
            <p className="text-[11px] text-[#5A625D] leading-relaxed">
              {t('destinations.detail.permitNotice')}
            </p>
          </div>
        </aside>
      </section>

      {/* 15. Related Tour Packages */}
      {relatedTourPackages.length > 0 && (
        <section className="bg-[#F5F2EC] py-16">
          <div className="max-w-7xl mx-auto px-6 sm:px-8">
            <h2 className="font-display text-3xl text-[#1A3C2F] mb-8">
              {t('destinations.detail.relatedTours')}
            </h2>
            <div className={getGridClass(relatedTourPackages.length)}>
              {relatedTourPackages.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 16. Related Trekking Packages */}
      {relatedTrekkingPackages.length > 0 && (
        <section className="py-16">
          <div className="max-w-7xl mx-auto px-6 sm:px-8">
            <h2 className="font-display text-3xl text-[#1A3C2F] mb-8">
              {t('destinations.detail.relatedTreks')}
            </h2>
            <div className={getGridClass(relatedTrekkingPackages.length)}>
              {relatedTrekkingPackages.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} />
              ))}
            </div>
          </div>
        </section>
      )}

      {lightboxImg && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImg(null)}
          className="fixed inset-0 z-50 bg-[#122920]/90 flex items-center justify-center p-4"
        >
          <div className="relative max-w-4xl w-full">
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              aria-label={t('common.closeImage')}
              className="absolute top-3 right-3 p-2 bg-white text-[#1C201E] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <SafeImage
              src={lightboxImg}
              alt={dest.name}
              className="w-full max-h-[80vh] object-contain"
            />
          </div>
        </div>
      )}
    </main>
  );
}
