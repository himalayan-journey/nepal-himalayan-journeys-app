import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatIndicativePrice } from '../lib/currency';
import { buildBreadcrumbJsonLd, usePageSeo } from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SafeImage } from '../components/SafeImage';
import { InquiryForm } from '../components/InquiryForm';

export function AdventureDetailPage() {
  const { slug } = useParams();
  const { adventureActivities, currency, settings, t } = useApp();
  const act = adventureActivities.find((a) => a.slug === slug);

  const others = useMemo(
    () => adventureActivities.filter((a) => a.slug !== slug).slice(0, 3),
    [adventureActivities, slug],
  );

  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.adventure'), to: '/adventure' },
      ...(act ? [{ label: act.name }] : []),
    ],
    [act, t],
  );

  usePageSeo({
    title: act ? act.name : t('meta.routes.activityNotFound.title'),
    description: act?.shortDescription ?? t('meta.routes.activityNotFound.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: act?.imageUrl || settings.seoDefaultImage,
    jsonLd: act && origin ? buildBreadcrumbJsonLd(crumbs, origin) : undefined,
  });

  if (!act) {
    return (
      <main className="max-w-4xl mx-auto px-6 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-[#1A3C2F]">{t('adventure.detail.notFound')}</h1>
        <Link to="/adventure" className="text-sm text-[#1E4D6B] underline underline-offset-4">
          {t('adventure.detail.backAll')}
        </Link>
      </main>
    );
  }

  const hasVerifiedPrice = Boolean(act.priceVerified && act.indicativePriceNpr > 0);

  return (
    <main>
      <section className="relative min-h-[360px] py-12 bg-[#122920] flex items-end overflow-hidden">
        <div className="absolute inset-0">
          <SafeImage
            src={act.imageUrl}
            alt={act.name}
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
            to="/adventure"
            className="inline-flex items-center gap-1.5 text-xs text-[#F5F2EC]/80 hover:text-white mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('adventure.detail.backAll')}
          </Link>
          <p className="text-sm text-[#F5F2EC]/85 mb-2">
            {act.location} · {act.duration}
          </p>
          <h1 className="font-display text-3xl sm:text-5xl tracking-tight max-w-3xl">
            {act.name}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#F5F2EC]/90 max-w-2xl leading-relaxed">
            {act.shortDescription}
          </p>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-10">
          {/* Safety Disclaimer */}
          <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-5 flex items-start gap-3.5">
            <ShieldAlert className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#1A3C2F]">{t('adventure.disclaimerTitle')}</p>
              <p className="text-[#5A625D] leading-relaxed">
                {act.safetyDisclaimer || t('adventure.disclaimerBody')}
              </p>
            </div>
          </div>

          {/* Overview */}
          <div>
            <h2 className="font-display text-2xl text-[#1A3C2F] mb-3">
              {t('adventure.detail.overview')}
            </h2>
            <p className="text-base text-[#1C201E]/90 leading-relaxed whitespace-pre-line">
              {act.overview}
            </p>
          </div>

          {/* Highlights */}
          {act.highlights && act.highlights.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-display text-2xl text-[#1A3C2F]">
                {t('adventure.detail.highlights')}
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#1C201E]">
                {act.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5 bg-[#F5F2EC]/70 p-4">
                    <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="leading-relaxed">{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Structured Activity Details */}
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-8 border-t border-b border-[#1C201E]/10 py-8 text-sm">
            <div>
              <dt className="text-xs font-semibold text-[#1E4D6B] uppercase tracking-wider mb-1.5">
                {t('adventure.detail.eligibility')}
              </dt>
              <dd className="text-[#5A625D] leading-relaxed">{act.eligibility}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#1E4D6B] uppercase tracking-wider mb-1.5">
                {t('adventure.detail.safetyRequirements')}
              </dt>
              <dd className="text-[#5A625D] leading-relaxed">{act.safetyRequirements}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#1E4D6B] uppercase tracking-wider mb-1.5">
                {t('adventure.detail.seasonalAvailability')}
              </dt>
              <dd className="text-[#5A625D] leading-relaxed">{act.seasonalAvailability}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#1E4D6B] uppercase tracking-wider mb-1.5">
                {t('adventure.detail.equipmentInfo')}
              </dt>
              <dd className="text-[#5A625D] leading-relaxed">{act.equipmentInfo}</dd>
            </div>
          </dl>

          {/* Inquiry Form */}
          <div id="activity-inquiry" className="space-y-4">
            <h2 className="font-display text-2xl text-[#1A3C2F]">
              {t('adventure.detail.inquireHeading', { name: act.name })}
            </h2>
            <p className="text-sm text-[#5A625D]">{t('adventure.detail.inquireBody')}</p>
            <InquiryForm mode="booking" defaultPackageTitle={act.name} />
          </div>
        </div>

        {/* Sticky Sidebar */}
        <aside className="lg:col-span-4">
          <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-7 space-y-5 lg:sticky lg:top-24">
            <div>
              <p className="text-xs text-[#1E4D6B] font-medium mb-1">
                {t('packages.detail.pricingHeading')}
              </p>
              {hasVerifiedPrice ? (
                <>
                  <p className="font-display text-3xl text-[#1A3C2F] tabular-nums">
                    {formatIndicativePrice(act.indicativePriceNpr, currency)}
                  </p>
                  <p className="text-xs text-[#5A625D] mt-2 leading-relaxed">
                    {act.priceNote || t('packages.detail.defaultPriceNote')}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-2xl text-[#1A3C2F]">
                    {t('packages.detail.priceNotVerified')}
                  </p>
                  <p className="text-xs text-[#5A625D] mt-2 leading-relaxed">
                    {t('packages.detail.priceNotVerifiedNote')}
                  </p>
                </>
              )}
            </div>

            <dl className="space-y-2.5 text-sm pt-4 border-t border-[#1C201E]/10">
              <div>
                <dt className="text-xs text-[#5A625D]">{t('adventure.detail.location')}</dt>
                <dd className="font-medium text-[#1C201E] mt-0.5">{act.location}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5A625D]">{t('adventure.detail.duration')}</dt>
                <dd className="font-medium text-[#1C201E] mt-0.5">{act.duration}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5A625D]">{t('packages.detail.availabilityHeading')}</dt>
                <dd className="font-medium text-[#1C201E] mt-0.5">
                  {act.availabilityVerified && act.availabilityStatus
                    ? t(`common.availability.${act.availabilityStatus}`)
                    : t('common.availability.unverified')}
                </dd>
              </div>
            </dl>

            <a
              href="#activity-inquiry"
              className="block w-full text-center px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
            >
              {t('adventure.bookActivity')}
            </a>
          </div>
        </aside>
      </section>

      {others.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 sm:px-8 pb-20 pt-8 border-t border-[#1C201E]/10 space-y-6">
          <h2 className="font-display text-3xl text-[#1A3C2F]">
            {t('adventure.detail.otherActivities')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {others.map((o) => (
              <Link
                key={o.id}
                to={`/adventure/${o.slug}`}
                className="group bg-white border border-[#1C201E]/10 hover:border-[#1A3C2F]/35 transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                  <SafeImage
                    src={o.imageUrl}
                    alt={o.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-5 space-y-1">
                  <p className="text-xs text-[#5A625D]">{o.location}</p>
                  <h3 className="font-display text-xl text-[#1C201E] group-hover:text-[#1A3C2F]">
                    {o.name}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
