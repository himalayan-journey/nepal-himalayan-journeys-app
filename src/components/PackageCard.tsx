import React from 'react';
import { Link } from 'react-router-dom';
import { TravelPackage } from '../types';
import { useApp } from '../context/AppContext';
import { formatIndicativePrice } from '../lib/currency';
import { getPackageCategoryName } from '../data/packageCategories';
import { SafeImage } from './SafeImage';

const CATEGORY_ROUTE: Record<TravelPackage['category'], string> = {
  tour: '/tour-packages',
  trekking: '/trekking',
  adventure: '/tour-packages',
  wildlife: '/tour-packages',
  pilgrimage: '/tour-packages',
  international: '/tour-packages',
};

export function PackageCard({ pkg }: { pkg: TravelPackage }) {
  const { currency, packageCategories, t } = useApp();
  const detailPath = `${CATEGORY_ROUTE[pkg.category]}/${pkg.slug}`;
  const bookPath = `/booking?package=${encodeURIComponent(pkg.title)}`;
  const categoryName = getPackageCategoryName(pkg.tourCategory, packageCategories);
  const nights = pkg.durationNights ?? Math.max(0, pkg.durationDays - 1);
  const hasVerifiedPrice = Boolean(pkg.priceVerified && pkg.indicativePriceNpr > 0);
  const summaryText = pkg.shortDescription || pkg.overview || '';

  return (
    <article className="group flex flex-col h-full bg-white border border-[#1C201E]/10 transition-colors hover:border-[#1A3C2F]/35">
      <Link to={detailPath} className="block relative aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
        <SafeImage
          src={pkg.imageUrl}
          alt={t('packages.cardImageAlt', { title: pkg.title, region: pkg.region })}
          fallbackLabel={pkg.title}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </Link>

      <div className="p-6 flex flex-col flex-1">
        <p className="text-xs text-[#5A625D] mb-2 leading-relaxed">
          {categoryName && (
            <>
              <span className="text-[#1E4D6B] font-medium">{categoryName}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
            </>
          )}
          <span>{pkg.region}</span>
          {pkg.packageCode && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">{pkg.packageCode}</span>
            </>
          )}
        </p>

        <h3 className="font-display text-xl text-[#1C201E] leading-snug mb-2 group-hover:text-[#1A3C2F] transition-colors">
          <Link to={detailPath}>{pkg.title}</Link>
        </h3>

        <p className="text-xs text-[#5A625D] mb-3 tabular-nums">
          {t('packages.durationDaysNights', { days: pkg.durationDays, nights })}
          {pkg.difficulty && pkg.difficulty !== 'Not Applicable' && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{t(`common.difficulties.${pkg.difficulty}`)}</span>
            </>
          )}
          {pkg.tourType && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{t(`common.tourTypes.${pkg.tourType}`)}</span>
            </>
          )}
        </p>

        <p className="text-sm text-[#5A625D] leading-relaxed line-clamp-2 mb-5">
          {summaryText}
        </p>

        <div className="mt-auto pt-4 border-t border-[#1C201E]/8 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            {hasVerifiedPrice ? (
              <>
                <span className="text-xs text-[#5A625D]">{t('packages.verifiedFrom')}</span>
                <span className="text-base font-semibold text-[#1A3C2F] tabular-nums">
                  {formatIndicativePrice(pkg.indicativePriceNpr, currency)}
                </span>
              </>
            ) : (
              <span className="text-xs font-medium text-[#1E4D6B]">
                {t('packages.priceOnInquiry')}
              </span>
            )}
          </div>

          {pkg.availabilityVerified && pkg.availabilityStatus && (
            <p className="text-xs text-[#5A625D] -mt-2">
              {t(`common.availability.${pkg.availabilityStatus}`)}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <Link
              to={detailPath}
              className="flex-1 min-w-[7rem] flex items-center justify-center text-center py-2.5 px-3 text-xs font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors"
            >
              {t('common.viewDetails')}
            </Link>
            <Link
              to={bookPath}
              className="flex-1 min-w-[7rem] flex items-center justify-center text-center py-2.5 px-3 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors"
            >
              {t('common.bookNow')}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
