import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Minus,
  Share2,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatIndicativePrice, formatPackagePrice, normalizeCurrencyCode } from '../lib/currency';
import { exportItineraryToPdf } from '../lib/itineraryPdf';
import { getPackageCategoryName } from '../data/packageCategories';
import {
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildFaqPageJsonLd,
  buildTouristTripJsonLd,
  resolveCanonicalOrigin,
  usePageSeo,
} from '../lib/seo';
import {
  isSafeHttpOrRelativeUrl,
  resolveAssetUrl,
  toSafeVideoEmbedUrl,
} from '../lib/firestoreValidation';
import { CurrencyCode } from '../types';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SafeImage } from '../components/SafeImage';
import { LazyRouteMap } from '../components/LazyRouteMap';
import { InquiryForm } from '../components/InquiryForm';
import { PackageCard } from '../components/PackageCard';
import { ItineraryTimeline } from '../components/ItineraryTimeline';
import { EmptyState, LoadingState, SafetyNotice } from '../components/ui/PublicUi';

function formatPackageAmount(
  amount: number,
  packageCurrency: string | undefined,
  displayCurrency: CurrencyCode,
): string {
  return formatIndicativePrice(amount, displayCurrency, normalizeCurrencyCode(packageCurrency));
}

export function PackageDetailPage() {
  const { slug } = useParams();
  const { packages, itineraries, packageCategories, approvedReviews, currency, settings, masterRepo, contentLoading, t } = useApp();
  const pkg = slug ? masterRepo.getPackageBySlug(slug) : undefined;
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [showInquiry, setShowInquiry] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const gallery = useMemo(() => {
    if (!pkg) return [];
    const list: string[] = [];
    if (pkg.imageUrl) list.push(pkg.imageUrl);
    for (const img of pkg.galleryImages ?? []) {
      if (img && !list.includes(img)) list.push(img);
    }
    return list;
  }, [pkg]);

  const relatedDestinations = useMemo(() => {
    if (!pkg) return [];
    return masterRepo.getRelatedDestinationsForPackage(pkg);
  }, [pkg, masterRepo]);

  const relatedPackages = useMemo(() => {
    if (!pkg) return [];
    return masterRepo.getRelatedPackagesForPackage(pkg);
  }, [pkg, masterRepo]);

  const matchingReviews = useMemo(() => {
    if (!pkg) return [];
    const needle = pkg.title.toLowerCase();
    return approvedReviews.filter((r) => {
      const rt = r.tripTitle.toLowerCase();
      return rt.includes(needle) || needle.includes(rt) || rt.includes(pkg.slug.replace(/-/g, ' '));
    });
  }, [pkg, approvedReviews]);

  const origin = resolveCanonicalOrigin(settings.siteCanonicalUrl);
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      {
        label: pkg?.category === 'trekking' ? t('breadcrumbs.trekking') : t('breadcrumbs.tourPackages'),
        to: pkg?.category === 'trekking' ? '/trekking' : '/tour-packages',
      },
      ...(pkg ? [{ label: pkg.title }] : []),
    ],
    [pkg, t],
  );

  const jsonLd = useMemo(() => {
    if (!pkg || !origin) return undefined;
    const pkgUrl = buildCanonicalUrl(origin, masterRepo.getPackagePath(pkg));
    const schemas: Record<string, unknown>[] = [
      buildTouristTripJsonLd(pkg, settings.companyName, origin, pkgUrl),
      buildBreadcrumbJsonLd(crumbs, origin),
    ];
    const faqSchema = pkg.faqs?.length ? buildFaqPageJsonLd(pkg.faqs) : undefined;
    if (faqSchema) schemas.push(faqSchema);
    return schemas;
  }, [pkg, origin, masterRepo, settings.companyName, crumbs]);

  usePageSeo({
    title: pkg ? (pkg.seoTitle || pkg.title) : t('meta.packageNotFound.title'),
    description:
      pkg?.seoDescription ||
      pkg?.shortDescription ||
      pkg?.overview ||
      t('meta.packageNotFound.description'),
    keywords: pkg?.seoKeywords || undefined,
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: pkg?.imageUrl || settings.seoDefaultImage,
    imageAlt: pkg ? `${pkg.title} — ${pkg.region}` : undefined,
    noIndex: !pkg && !contentLoading,
    jsonLd,
  });

  React.useEffect(() => {
    if (lightboxIdx === null || gallery.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowLeft') setLightboxIdx((prev) => (prev === null ? null : (prev - 1 + gallery.length) % gallery.length));
      else if (e.key === 'ArrowRight') setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % gallery.length));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, gallery.length]);

  if (!pkg && contentLoading) {
    return (
      <main>
        <LoadingState label={t('common.loading')} />
      </main>
    );
  }

  if (!pkg) {
    return (
      <main className="max-w-4xl mx-auto px-6 sm:px-8 py-20">
        <EmptyState
          title={t('packages.detail.notFound')}
          action={
            <Link to="/tour-packages" className="nhj-btn-primary text-sm">
              {t('packages.detail.browseAll')}
            </Link>
          }
        />
      </main>
    );
  }

  const backLabel =
    pkg.category === 'trekking'
      ? t('packages.detail.trekkingLabel')
      : t('packages.detail.packagesLabel');
  const categoryName = getPackageCategoryName(pkg.tourCategory, packageCategories);
  const nights = pkg.durationNights ?? Math.max(0, pkg.durationDays - 1);
  const hasVerifiedPrice = Boolean(pkg.priceVerified && pkg.indicativePriceNpr > 0);
  const verifiedDepartures = pkg.availabilityVerified ? (pkg.departureDates ?? []).filter(Boolean) : [];
  const groupRangeLabel =
    pkg.minGroupSize || pkg.maxGroupSize
      ? t('packages.detail.minMaxGroup', { min: pkg.minGroupSize ?? 1, max: pkg.maxGroupSize ?? 12 })
      : (pkg.groupSize ?? t('common.flexible'));

  const linkedItinerary = itineraries.find(
    (it) => it.published && (it.packageId === pkg.id || it.packageSlug === pkg.slug),
  );
  const displayItineraryDays =
    linkedItinerary && linkedItinerary.days.length > 0
      ? linkedItinerary.days
      : (pkg.itinerary ?? []);

  const safeVideoEmbed = toSafeVideoEmbedUrl(pkg.videoUrl);
  const safeBrochureUrl =
    pkg.brochurePdfUrl && isSafeHttpOrRelativeUrl(pkg.brochurePdfUrl)
      ? resolveAssetUrl(pkg.brochurePdfUrl)
      : '';
  const destinationHierarchy = [pkg.district, pkg.province, pkg.country].filter(Boolean).join(', ');
  const additionalPackageLinks = (pkg.additionalPackages ?? []).map((token) => {
    const candidate = masterRepo.resolvePackage({ token });
    const matched = candidate && candidate.id !== pkg.id ? candidate : undefined;
    return { token, matched };
  });

  const handleExportPdf = () => {
    void exportItineraryToPdf({
      title: linkedItinerary?.title ?? pkg.title,
      subtitle: linkedItinerary?.subtitle ?? pkg.shortDescription,
      region: linkedItinerary?.region ?? pkg.region,
      overview: linkedItinerary?.overview ?? pkg.overview,
      days: displayItineraryDays,
      dataVerified: linkedItinerary?.dataVerified ?? false,
      verificationNote: linkedItinerary?.verificationNote,
      settings,
    });
  };

  const handleCopyShareLink = async () => {
    if (!linkedItinerary) return;
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const url = `${window.location.origin}${base}/itineraries/${linkedItinerary.slug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2500);
  };

  return (
    <main>
      {/* Package Hero */}
      <section className="relative min-h-[380px] py-12 bg-[#122920] flex items-end overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={pkg.imageUrl}
            alt={pkg.title}
            loading="eager"
            fetchPriority="high"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#122920]/90 via-[#122920]/40 to-transparent" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto w-full px-6 sm:px-8 pt-24 pb-2 text-white">
          <div className="mb-3 [&_nav]:text-[#F5F2EC]/80 [&_span]:text-white [&_a:hover]:text-white [&_svg]:text-[#F5F2EC]/60">
            <Breadcrumbs items={crumbs} />
          </div>
          <Link
            to={pkg.category === 'trekking' ? '/trekking' : '/tour-packages'}
            className="inline-flex items-center gap-1.5 text-xs text-[#F5F2EC]/80 hover:text-white mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('packages.detail.backTo', { section: backLabel })}
          </Link>
          <p className="text-sm text-[#F5F2EC]/85 mb-2 flex flex-wrap gap-x-2 gap-y-1">
            {categoryName && <span>{categoryName}</span>}
            {categoryName && pkg.subcategory && <span aria-hidden="true">·</span>}
            {pkg.subcategory && <span>{pkg.subcategory}</span>}
            {(categoryName || pkg.subcategory) && <span aria-hidden="true">·</span>}
            <span>{pkg.region}</span>
            {pkg.packageType && (
              <>
                <span aria-hidden="true">·</span>
                <span>{pkg.packageType}</span>
              </>
            )}
            {pkg.packageCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs self-center">
                  {t('packages.detail.packageCode', { code: pkg.packageCode })}
                </span>
              </>
            )}
          </p>
          <h1 className="font-display text-3xl sm:text-5xl tracking-tight max-w-3xl">
            {pkg.title}
          </h1>
          {pkg.shortDescription && (
            <p className="mt-3 text-sm sm:text-base text-[#F5F2EC]/90 max-w-2xl leading-relaxed">
              {pkg.shortDescription}
            </p>
          )}
        </div>
      </section>

      {/* Main Content */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-12">
          {/* Quick Specs Row */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-6 pb-8 border-b border-[#1C201E]/10">
            <div>
              <dt className="text-xs text-[#5A625D] mb-1">{t('common.duration')}</dt>
              <dd className="text-base font-semibold text-[#1A3C2F] tabular-nums">
                {t('packages.durationDaysNights', { days: pkg.durationDays, nights })}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5A625D] mb-1">{t('common.difficulty')}</dt>
              <dd className="text-base font-semibold text-[#1A3C2F]">
                {t(`common.difficulties.${pkg.difficulty}`)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5A625D] mb-1">{t('common.maxAltitude')}</dt>
              <dd className="text-base font-semibold text-[#1A3C2F] tabular-nums">
                {pkg.maxAltitudeM
                  ? t('common.elevationMeters', { value: pkg.maxAltitudeM.toLocaleString() })
                  : t('common.lowland')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5A625D] mb-1">{t('common.bestSeason')}</dt>
              <dd className="text-base font-semibold text-[#1A3C2F]">
                {pkg.bestSeason ?? t('destinations.detail.defaultSeason')}
              </dd>
            </div>
          </dl>

          {/* High-Altitude Trekking Safety Disclaimer */}
          {pkg.category === 'trekking' && (
            <SafetyNotice
              title={t('packages.detail.trekSpecs.safetyDisclaimerTitle')}
              body={t('packages.detail.trekSpecs.safetyDisclaimerBody')}
            />
          )}

          {/* Image Gallery */}
          {gallery.length > 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.gallery')}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {gallery.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className={`group relative overflow-hidden bg-[#EAE4D9] cursor-pointer text-left ${
                      idx === 0 ? 'sm:col-span-2 aspect-[16/10]' : 'aspect-[4/3] sm:aspect-auto'
                    }`}
                  >
                    <SafeImage
                      src={src}
                      alt={t('packages.detail.galleryAlt', { title: pkg.title, index: idx + 1 })}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Overview & Optional Brochure */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.overview')}
              </h2>
              {safeBrochureUrl && (
                <a
                  href={safeBrochureUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {t('packages.detail.brochureDownload')}
                </a>
              )}
            </div>
            <p className="text-base text-[#1C201E]/90 leading-relaxed whitespace-pre-line">
              {pkg.overview}
            </p>
          </div>

          {/* Tour Highlights */}
          {Boolean(
            pkg.highlights?.length ||
              pkg.specialExperiences?.length ||
              pkg.culturalActivities?.length ||
              pkg.adventureActivities?.length,
          ) && (
            <div className="space-y-6">
              {pkg.highlights && pkg.highlights.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-display text-2xl text-[#1A3C2F]">
                    {t('packages.detail.highlights')}
                  </h2>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#1C201E]">
                    {pkg.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 bg-[#F5F2EC]/70 p-4">
                        <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {Boolean(
                pkg.specialExperiences?.length ||
                  pkg.culturalActivities?.length ||
                  pkg.adventureActivities?.length,
              ) && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm pt-2">
                  {pkg.specialExperiences && pkg.specialExperiences.length > 0 && (
                    <div className="bg-[#FAF8F4] border border-[#1C201E]/8 p-5 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                        {t('packages.detail.specialExperiences')}
                      </h3>
                      <ul className="space-y-1.5 text-[#1C201E]">
                        {pkg.specialExperiences.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-1" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {pkg.culturalActivities && pkg.culturalActivities.length > 0 && (
                    <div className="bg-[#FAF8F4] border border-[#1C201E]/8 p-5 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                        {t('packages.detail.culturalActivities')}
                      </h3>
                      <ul className="space-y-1.5 text-[#1C201E]">
                        {pkg.culturalActivities.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-1" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {pkg.adventureActivities && pkg.adventureActivities.length > 0 && (
                    <div className="bg-[#FAF8F4] border border-[#1C201E]/8 p-5 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                        {t('packages.detail.adventureActivities')}
                      </h3>
                      <ul className="space-y-1.5 text-[#1C201E]">
                        {pkg.adventureActivities.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-1" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Package Information Grid */}
          <div className="space-y-4">
            <h2 className="font-display text-2xl text-[#1A3C2F]">
              {t('packages.detail.packageInfo')}
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 border-t border-b border-[#1C201E]/10 py-6 text-sm">
              {destinationHierarchy && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">
                    {t('packages.detail.countryProvinceDistrict')}
                  </dt>
                  <dd className="text-[#1C201E] font-medium">{destinationHierarchy}</dd>
                </div>
              )}
              {pkg.subcategory && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.subcategory')}</dt>
                  <dd className="text-[#1C201E] font-medium">{pkg.subcategory}</dd>
                </div>
              )}
              {pkg.packageType && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.packageType')}</dt>
                  <dd className="text-[#1C201E] font-medium">{pkg.packageType}</dd>
                </div>
              )}
              {pkg.tourType && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.tourType')}</dt>
                  <dd className="text-[#1C201E] font-medium">{t(`common.tourTypes.${pkg.tourType}`)}</dd>
                </div>
              )}
              {pkg.departureType && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.departureType')}</dt>
                  <dd className="text-[#1C201E] font-medium">{pkg.departureType}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.groupSize')}</dt>
                <dd className="text-[#1C201E] font-medium tabular-nums">{groupRangeLabel}</dd>
              </div>
              {pkg.suitableTravelers && pkg.suitableTravelers.length > 0 && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.suitableTravelers')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.suitableTravelers.join(' · ')}</dd>
                </div>
              )}
              {pkg.availableMonths && pkg.availableMonths.length > 0 && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.availableMonths')}</dt>
                  <dd className="text-[#1C201E] font-medium">{pkg.availableMonths.join(', ')}</dd>
                </div>
              )}
              {pkg.bookingDeadline && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.bookingDeadline')}</dt>
                  <dd className="text-[#1C201E] font-medium">{pkg.bookingDeadline}</dd>
                </div>
              )}
              {pkg.transportation && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.transportation')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.transportation}</dd>
                </div>
              )}
              {pkg.accommodation && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.accommodation')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.accommodation}</dd>
                </div>
              )}
              {pkg.meals && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.meals')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.meals}</dd>
                </div>
              )}
              {pkg.entranceFees && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.entranceFees')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.entranceFees}</dd>
                </div>
              )}
              {pkg.activities && pkg.activities.length > 0 && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">{t('packages.detail.activities')}</dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.activities.join(' · ')}</dd>
                </div>
              )}
              {pkg.walkingHoursPerDay && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">
                    {t('packages.detail.trekSpecs.walkingHours')}
                  </dt>
                  <dd className="text-[#1C201E] font-medium tabular-nums">{pkg.walkingHoursPerDay}</dd>
                </div>
              )}
              {(pkg.category === 'trekking' || pkg.distanceVerified) && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">
                    {t('packages.detail.trekSpecs.totalDistance')}
                  </dt>
                  <dd className="text-[#1C201E] font-medium tabular-nums">
                    {pkg.distanceVerified && pkg.totalDistanceKm && pkg.totalDistanceKm > 0
                      ? t('packages.detail.trekSpecs.distanceKm', { value: pkg.totalDistanceKm })
                      : t('packages.detail.trekSpecs.distanceUnverified')}
                  </dd>
                </div>
              )}
              {pkg.startPoint && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">
                    {t('packages.detail.trekSpecs.startPoint')}
                  </dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.startPoint}</dd>
                </div>
              )}
              {pkg.endPoint && (
                <div>
                  <dt className="text-xs text-[#5A625D] mb-0.5">
                    {t('packages.detail.trekSpecs.endPoint')}
                  </dt>
                  <dd className="text-[#1C201E] leading-relaxed">{pkg.endPoint}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Optional Activities, Add-on Services, Upgrades & Combinable Packages */}
          {Boolean(
            pkg.optionalActivities?.length ||
              pkg.addOnServices?.length ||
              pkg.upgradeOptions?.length ||
              additionalPackageLinks.length > 0,
          ) && (
            <div className="space-y-6 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                {pkg.optionalActivities && pkg.optionalActivities.length > 0 && (
                  <div className="bg-[#FAF8F4] border border-[#1C201E]/8 p-5 space-y-2.5">
                    <h3 className="font-display text-lg text-[#1A3C2F]">
                      {t('packages.detail.optionalActivities')}
                    </h3>
                    <ul className="space-y-1.5 text-[#1C201E]">
                      {pkg.optionalActivities.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-1" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {pkg.upgradeOptions && pkg.upgradeOptions.length > 0 && (
                  <div className="bg-[#FAF8F4] border border-[#1C201E]/8 p-5 space-y-2.5">
                    <h3 className="font-display text-lg text-[#1A3C2F]">
                      {t('packages.detail.upgradeOptions')}
                    </h3>
                    <ul className="space-y-1.5 text-[#1C201E]">
                      {pkg.upgradeOptions.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-1" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {pkg.addOnServices && pkg.addOnServices.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-display text-xl text-[#1A3C2F]">
                    {t('packages.detail.addOnServices')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    {pkg.addOnServices.map((svc, idx) => (
                      <div key={`${svc.name}-${idx}`} className="border border-[#1C201E]/10 bg-white p-4 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-semibold text-[#1C201E]">{svc.name}</p>
                          {hasVerifiedPrice && svc.price !== undefined && svc.price > 0 && (
                            <span className="text-xs font-medium text-[#1E4D6B] tabular-nums shrink-0">
                              {formatPackageAmount(svc.price, svc.currency || pkg.priceCurrency, currency)}
                            </span>
                          )}
                        </div>
                        {svc.description && (
                          <p className="text-xs text-[#5A625D] leading-relaxed">{svc.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {additionalPackageLinks.length > 0 && (
                <div className="space-y-2.5 text-sm">
                  <h3 className="font-display text-xl text-[#1A3C2F]">
                    {t('packages.detail.additionalPackages')}
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    {additionalPackageLinks.map(({ token, matched }) =>
                      matched ? (
                        <Link
                          key={token}
                          to={masterRepo.getPackagePath(matched)}
                          className="text-sm text-[#1E4D6B] hover:text-[#1A3C2F] underline underline-offset-4"
                        >
                          {matched.title}
                        </Link>
                      ) : (
                        <span key={token} className="text-sm text-[#5A625D]">
                          {token}
                        </span>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Trekking Specifications & Traveler Requirements */}
          {Boolean(
            pkg.requiredPermits?.length ||
              pkg.guideInfo ||
              pkg.porterInfo ||
              pkg.guidePorterInfo ||
              pkg.fitnessLevel ||
              pkg.ageRestrictions ||
              pkg.requiredDocuments?.length ||
              pkg.weatherInfo ||
              pkg.physicalPreparation ||
              pkg.packingList?.length ||
              pkg.safetyInfo ||
              pkg.altitudeAwareness ||
              pkg.insuranceRequirements,
          ) && (
            <div className="space-y-8 pt-2">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {pkg.category === 'trekking'
                  ? t('packages.detail.trekSpecs.heading')
                  : t('packages.detail.trekSpecs.tourHeading')}
              </h2>

              <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 text-sm leading-relaxed">
                {pkg.requiredPermits && pkg.requiredPermits.length > 0 && (
                  <div className="space-y-2 md:col-span-2 bg-[#F5F2EC]/70 p-5 border border-[#1C201E]/8">
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                      {t('packages.detail.trekSpecs.permits')}
                    </dt>
                    <dd>
                      <ul className="space-y-1.5 text-[#1C201E]">
                        {pkg.requiredPermits.map((permit) => (
                          <li key={permit} className="flex items-start gap-2">
                            <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{permit}</span>
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
                {pkg.fitnessLevel && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.fitnessLevel')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.fitnessLevel}</dd>
                  </div>
                )}
                {pkg.ageRestrictions && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.ageRestrictions')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.ageRestrictions}</dd>
                  </div>
                )}
                {pkg.guideInfo && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.guide')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.guideInfo}</dd>
                  </div>
                )}
                {pkg.porterInfo && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.porter')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.porterInfo}</dd>
                  </div>
                )}
                {pkg.guidePorterInfo && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.guidePorter')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.guidePorterInfo}</dd>
                  </div>
                )}
                {pkg.weatherInfo && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.weather')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.weatherInfo}</dd>
                  </div>
                )}
                {pkg.physicalPreparation && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.physicalPrep')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.physicalPreparation}</dd>
                  </div>
                )}
                {pkg.safetyInfo && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.safetyInfo')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.safetyInfo}</dd>
                  </div>
                )}
                {pkg.altitudeAwareness && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.altitudeAwareness')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.altitudeAwareness}</dd>
                  </div>
                )}
                {pkg.insuranceRequirements && (
                  <div className="space-y-1.5">
                    <dt className="font-semibold text-[#1C201E]">
                      {t('packages.detail.trekSpecs.insurance')}
                    </dt>
                    <dd className="text-[#5A625D]">{pkg.insuranceRequirements}</dd>
                  </div>
                )}
              </dl>

              {pkg.requiredDocuments && pkg.requiredDocuments.length > 0 && (
                <div className="space-y-3 border-t border-[#1C201E]/10 pt-6">
                  <h3 className="font-display text-xl text-[#1A3C2F]">
                    {t('packages.detail.requiredDocuments')}
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[#1C201E]">
                    {pkg.requiredDocuments.map((docItem) => (
                      <li key={docItem} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{docItem}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {pkg.packingList && pkg.packingList.length > 0 && (
                <div className="space-y-3 border-t border-[#1C201E]/10 pt-6">
                  <h3 className="font-display text-xl text-[#1A3C2F]">
                    {t('packages.detail.trekSpecs.packingList')}
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[#1C201E]">
                    {pkg.packingList.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Safe Video Overview */}
          {safeVideoEmbed && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.videoHeading')}
              </h2>
              <div className="relative aspect-video bg-[#122920] overflow-hidden border border-[#1C201E]/10">
                <iframe
                  src={safeVideoEmbed}
                  title={pkg.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          )}

          {/* Interactive Route Map & Map Location Summary */}
          {((pkg.routePoints && pkg.routePoints.length > 0) || pkg.mapLocation) && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.routeMap')}
              </h2>
              {pkg.mapLocation && (
                <p className="text-sm text-[#5A625D]">
                  <span className="font-medium text-[#1C201E]">{t('packages.detail.mapLocationLabel')}:</span>{' '}
                  {pkg.mapLocation}
                </p>
              )}
              {pkg.routePoints && pkg.routePoints.length > 0 && (
                <LazyRouteMap points={pkg.routePoints} heightClass="h-[380px]" />
              )}
            </div>
          )}

          {/* Day-by-Day Itinerary Timeline */}
          {displayItineraryDays.length > 0 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl text-[#1A3C2F]">
                  {t('packages.detail.itinerary')}
                </h2>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {t('itinerary.actions.exportPdf')}
                  </button>
                  {linkedItinerary && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyShareLink}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
                      >
                        {copiedShare ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0" aria-hidden="true" />
                            {t('itinerary.actions.copied')}
                          </>
                        ) : (
                          <>
                            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            {t('itinerary.actions.shareLink')}
                          </>
                        )}
                      </button>
                      <Link
                        to={`/itineraries/${linkedItinerary.slug}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC]"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {t('itinerary.actions.viewFullItinerary')}
                      </Link>
                    </>
                  )}
                </div>
              </div>

              <ItineraryTimeline
                days={displayItineraryDays}
                dataVerified={linkedItinerary?.dataVerified ?? false}
                verificationNote={linkedItinerary?.verificationNote}
              />
            </div>
          )}

          {/* Inclusions & Exclusions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-2">
            <div className="bg-[#F5F2EC] p-6 border border-[#1C201E]/8">
              <h3 className="font-display text-xl text-[#1A3C2F] mb-4">
                {t('packages.detail.included')}
              </h3>
              <ul className="space-y-2.5 text-sm text-[#1C201E]">
                {(pkg.inclusions ?? []).map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="bg-white p-6 border border-[#1C201E]/12">
              <h3 className="font-display text-xl text-[#1C201E] mb-4">
                {t('packages.detail.excluded')}
              </h3>
              <ul className="space-y-2.5 text-sm text-[#5A625D]">
                {(pkg.exclusions ?? []).map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Minus className="w-4 h-4 text-[#5A625D] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Important Travel Information & FAQs */}
          {(pkg.bookingConditions ||
            pkg.cancellationPolicy ||
            pkg.refundPolicy ||
            (pkg.faqs && pkg.faqs.length > 0)) && (
            <div className="space-y-6 pt-4 border-t border-[#1C201E]/10">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.importantInfo')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm leading-relaxed">
                {pkg.bookingConditions && (
                  <div className="space-y-2">
                    <h3 className="font-semibold text-[#1C201E]">
                      {t('packages.detail.bookingConditions')}
                    </h3>
                    <p className="text-[#5A625D] whitespace-pre-line">{pkg.bookingConditions}</p>
                  </div>
                )}
                {pkg.cancellationPolicy && (
                  <div className="space-y-2">
                    <h3 className="font-semibold text-[#1C201E]">
                      {t('packages.detail.cancellationPolicy')}
                    </h3>
                    <p className="text-[#5A625D] whitespace-pre-line">{pkg.cancellationPolicy}</p>
                  </div>
                )}
                {pkg.refundPolicy && (
                  <div className="space-y-2 md:col-span-2">
                    <h3 className="font-semibold text-[#1C201E]">
                      {t('packages.detail.refundPolicy')}
                    </h3>
                    <p className="text-[#5A625D] whitespace-pre-line">{pkg.refundPolicy}</p>
                  </div>
                )}
              </div>

              {pkg.faqs && pkg.faqs.length > 0 && (
                <div className="pt-2 space-y-3">
                  <h3 className="font-display text-xl text-[#1A3C2F]">
                    {t('packages.detail.faqs')}
                  </h3>
                  <div className="border-t border-[#1C201E]/12 divide-y divide-[#1C201E]/12">
                    {pkg.faqs.map((faq, idx) => {
                      const isOpen = openFaq === idx;
                      return (
                        <div key={faq.question} className="py-3.5">
                          <button
                            type="button"
                            onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                            aria-expanded={isOpen}
                            className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                          >
                            <span className="text-sm font-semibold text-[#1C201E]">{faq.question}</span>
                            <ChevronDown
                              className={`w-4 h-4 text-[#5A625D] shrink-0 transition-transform ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                          {isOpen && (
                            <p className="mt-2.5 text-sm text-[#5A625D] leading-relaxed">{faq.answer}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Related Destinations */}
          {relatedDestinations.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-[#1C201E]/10">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.relatedDestinations')}
              </h2>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {relatedDestinations.map((dest) => (
                  <Link
                    key={dest.id}
                    to={`/destinations/${dest.slug}`}
                    className="text-[#1E4D6B] hover:text-[#1A3C2F] underline underline-offset-4"
                  >
                    {dest.name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Verified Customer Reviews */}
          <div className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('packages.detail.reviewsHeading')}
              </h2>
              <Link
                to="/reviews"
                className="text-xs text-[#1E4D6B] underline underline-offset-4"
              >
                {t('packages.detail.writeReview')}
              </Link>
            </div>
            {matchingReviews.length > 0 ? (
              <div className="space-y-4">
                {matchingReviews.map((rev) => (
                  <article key={rev.id} className="bg-[#F5F2EC]/70 p-6 space-y-2">
                    <div className="flex items-center gap-1" aria-label={t('reviews.ratingAria', { rating: rev.rating })}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${i < rev.rating ? 'text-[#C49A45] fill-[#C49A45]' : 'text-[#1C201E]/20'}`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <p className="text-sm text-[#1C201E] leading-relaxed">{rev.comment}</p>
                    <p className="text-xs text-[#5A625D]">
                      {rev.reviewerName}
                      {rev.country ? ` · ${rev.country}` : ''}
                      {rev.travelDate ? ` · ${rev.travelDate}` : ''}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#5A625D]">{t('packages.detail.reviewsEmpty')}</p>
            )}
          </div>

          {/* Inline Inquiry Form */}
          <div id="inquiry-panel" className="pt-8 border-t border-[#1C201E]/12 space-y-4">
            <h2 className="font-display text-2xl text-[#1A3C2F]">
              {t('packages.detail.inquireHeading')}
            </h2>
            <p className="text-sm text-[#5A625D]">{t('packages.detail.inquireBody')}</p>
            <InquiryForm mode="booking" defaultPackageTitle={pkg.title} />
          </div>
        </div>

        {/* Sticky Pricing & Availability Sidebar */}
        <aside className="lg:col-span-4">
          <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-7 space-y-6 lg:sticky lg:top-24">
            <div>
              <p className="text-xs text-[#1E4D6B] font-medium mb-1">
                {t('packages.detail.pricingHeading')}
              </p>
              {hasVerifiedPrice ? (
                <>
                  <p className="text-xs text-[#5A625D] mb-1">{t('packages.detail.verifiedPerPerson')}</p>
                  <p className="font-display text-3xl text-[#1A3C2F] tabular-nums">
                    {formatPackagePrice(pkg, currency)}
                  </p>
                  {pkg.discountPercent !== undefined && pkg.discountPercent > 0 && (
                    <p className="text-xs font-medium text-[#1A3C2F] mt-1.5">
                      {t('packages.detail.discountOffer')}: {pkg.discountPercent}% off
                      {pkg.discountNote ? ` — ${pkg.discountNote}` : ''}
                    </p>
                  )}
                  <p className="text-xs text-[#5A625D] mt-2 leading-relaxed">
                    {pkg.priceNote ?? t('packages.detail.defaultPriceNote')}
                  </p>
                  {((pkg.childPrice !== undefined && pkg.childPrice > 0) ||
                    (pkg.singleSupplement !== undefined && pkg.singleSupplement > 0) ||
                    (pkg.advancePaymentPercent !== undefined && pkg.advancePaymentPercent > 0)) && (
                    <dl className="mt-4 pt-3 border-t border-[#1C201E]/10 space-y-1.5 text-xs">
                      {pkg.childPrice !== undefined && pkg.childPrice > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#5A625D]">{t('packages.detail.childPrice')}</dt>
                          <dd className="font-medium text-[#1C201E] tabular-nums">
                            {formatPackageAmount(pkg.childPrice, pkg.priceCurrency, currency)}
                          </dd>
                        </div>
                      )}
                      {pkg.singleSupplement !== undefined && pkg.singleSupplement > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#5A625D]">{t('packages.detail.singleSupplement')}</dt>
                          <dd className="font-medium text-[#1C201E] tabular-nums">
                            {formatPackageAmount(pkg.singleSupplement, pkg.priceCurrency, currency)}
                          </dd>
                        </div>
                      )}
                      {pkg.advancePaymentPercent !== undefined && pkg.advancePaymentPercent > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#5A625D]">{t('packages.detail.advancePayment')}</dt>
                          <dd className="font-medium text-[#1C201E] text-right tabular-nums">
                            {pkg.advancePaymentPercent}%
                            {pkg.advancePaymentNote ? ` (${pkg.advancePaymentNote})` : ''}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                  {pkg.seasonalPricing && pkg.seasonalPricing.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[#1C201E]/10 space-y-2">
                      <p className="text-xs font-medium text-[#1E4D6B]">
                        {t('packages.detail.seasonalPricing')}
                      </p>
                      <ul className="space-y-1.5 text-xs">
                        {pkg.seasonalPricing.map((tier, idx) => (
                          <li key={`${tier.season}-${idx}`} className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-medium text-[#1C201E]">{tier.season}</span>
                              {tier.months && <span className="text-[#5A625D]"> ({tier.months})</span>}
                              {tier.note && <p className="text-[11px] text-[#5A625D]">{tier.note}</p>}
                            </div>
                            <span className="font-medium text-[#1A3C2F] tabular-nums shrink-0">
                              {formatPackageAmount(tier.price, tier.currency || pkg.priceCurrency, currency)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="font-display text-2xl text-[#1A3C2F]">
                    {t('packages.detail.priceNotVerified')}
                  </p>
                  <p className="text-xs text-[#5A625D] mt-2 leading-relaxed">
                    {pkg.priceNote ?? t('packages.detail.priceNotVerifiedNote')}
                  </p>
                </>
              )}
            </div>

            {/* Availability & Departure Dates (Verified Only) */}
            <div className="space-y-2.5 pt-4 border-t border-[#1C201E]/10">
              <p className="text-xs text-[#1E4D6B] font-medium">
                {t('packages.detail.availabilityHeading')}
              </p>
              {pkg.availabilityVerified && pkg.availabilityStatus ? (
                <>
                  <p className="text-sm font-medium text-[#1A3C2F]">
                    {t(`common.availability.${pkg.availabilityStatus}`)}
                  </p>
                  {verifiedDepartures.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs text-[#5A625D]">{t('packages.detail.verifiedDepartures')}</p>
                      <ul className="space-y-1 text-xs text-[#1C201E] tabular-nums">
                        {verifiedDepartures.map((d) => (
                          <li key={d} className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0" aria-hidden="true" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-[#5A625D] leading-relaxed">
                      {t('packages.detail.noVerifiedDepartures')}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-[#5A625D] leading-relaxed">
                  {t('common.availability.unverified')}
                </p>
              )}
            </div>

            <dl className="space-y-2.5 text-sm pt-4 border-t border-[#1C201E]/10">
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-[#5A625D]">{t('packages.detail.groupSize')}</dt>
                <dd className="font-medium text-[#1C201E] tabular-nums">{groupRangeLabel}</dd>
              </div>
              {pkg.tourType && (
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="text-[#5A625D]">{t('packages.detail.tourType')}</dt>
                  <dd className="font-medium text-[#1C201E]">{t(`common.tourTypes.${pkg.tourType}`)}</dd>
                </div>
              )}
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-[#5A625D]">{t('common.region')}</dt>
                <dd className="font-medium text-[#1C201E] text-right">{pkg.region}</dd>
              </div>
            </dl>

            <div className="space-y-2.5 pt-2">
              <a
                href="#inquiry-panel"
                onClick={() => setShowInquiry(true)}
                className="block w-full text-center px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
              >
                {showInquiry ? t('packages.detail.jumpToForm') : t('packages.detail.submitInquiry')}
              </a>
              <Link
                to="/custom-trip"
                className="block w-full text-center px-5 py-3 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-white transition-colors"
              >
                {t('packages.detail.customizeRoute')}
              </Link>
            </div>
          </div>
        </aside>
      </section>

      {/* Related Packages */}
      {relatedPackages.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 sm:px-8 pb-20 pt-8 border-t border-[#1C201E]/10 space-y-6">
          <h2 className="font-display text-3xl text-[#1A3C2F]">
            {t('packages.detail.relatedPackages')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {relatedPackages.map((rp) => (
              <PackageCard key={rp.id} pkg={rp} />
            ))}
          </div>
        </section>
      )}

      {/* Gallery Lightbox */}
      {lightboxIdx !== null && gallery[lightboxIdx] && (
        <div
          className="fixed inset-0 z-50 bg-[#122920]/95 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={t('packages.detail.gallery')}
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            aria-label={t('packages.detail.closeGallery')}
            className="absolute top-5 right-5 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/85 hover:text-white p-2 cursor-pointer focus-visible:outline-white"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>
          {gallery.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((lightboxIdx - 1 + gallery.length) % gallery.length);
              }}
              aria-label={t('packages.detail.prevImage')}
              className="absolute left-3 sm:left-6 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/85 hover:text-white p-2 cursor-pointer focus-visible:outline-white"
            >
              <ChevronLeft className="w-8 h-8" aria-hidden="true" />
            </button>
          )}
          <img
            src={resolveAssetUrl(gallery[lightboxIdx])}
            alt={t('packages.detail.galleryAlt', { title: pkg.title, index: lightboxIdx + 1 })}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full object-contain"
          />
          {gallery.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((lightboxIdx + 1) % gallery.length);
              }}
              aria-label={t('packages.detail.nextImage')}
              className="absolute right-3 sm:right-6 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/85 hover:text-white p-2 cursor-pointer focus-visible:outline-white"
            >
              <ChevronRight className="w-8 h-8" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </main>
  );
}
