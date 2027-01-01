import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Pencil, X } from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { formatIndicativePrice } from '../lib/currency';
import { getPackageCategoryName } from '../data/packageCategories';
import { normalizePackageStatus } from '../lib/packageHelpers';
import { isSafeHttpOrRelativeUrl } from '../lib/firestoreValidation';
import { PackageCategoryRecord, TravelPackage } from '../types';
import { SafeImage } from './SafeImage';

interface AdminPackagePreviewModalProps {
  pkg: TravelPackage;
  packageCategories: PackageCategoryRecord[];
  onClose: () => void;
  onEdit: (pkg: TravelPackage) => void;
}

function formatDateValue(val: unknown): string {
  if (!val) return '—';
  if (val instanceof Timestamp) return val.toDate().toLocaleString();
  if (typeof val === 'object' && val !== null && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toLocaleString();
  }
  if (typeof val === 'string') return val;
  return '—';
}

export function AdminPackagePreviewModal({
  pkg,
  packageCategories,
  onClose,
  onEdit,
}: AdminPackagePreviewModalProps) {
  const { t } = useApp();
  const status = normalizePackageStatus(pkg);
  const categoryName = getPackageCategoryName(pkg.tourCategory, packageCategories);
  const liveRoute =
    pkg.category === 'trekking' ? `/trekking/${pkg.slug}` : `/tour-packages/${pkg.slug}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#122920]/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pkg-preview-title"
    >
      <div className="bg-white border border-[#1C201E]/15 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[#1C201E]/10 flex items-center justify-between gap-4 bg-[#F5F2EC]">
          <div>
            <p className="text-xs text-[#1E4D6B] font-medium">
              {t('admin.packagesCms.preview.title')}
            </p>
            <h3 id="pkg-preview-title" className="font-display text-2xl text-[#1A3C2F]">
              {pkg.title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={liveRoute}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] bg-white hover:bg-[#F5F2EC]"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              {t('admin.packagesCms.preview.openLive')}
            </Link>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(pkg);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              {t('admin.packagesCms.actions.edit')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="aspect-[4/3] bg-[#EAE4D9] overflow-hidden">
              <SafeImage
                src={pkg.imageUrl}
                alt={pkg.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#5A625D]">Package ID</p>
                <p className="font-mono font-semibold text-[#1C201E]">{pkg.packageCode || '—'}</p>
              </div>
              <div>
                <p className="text-[#5A625D]">Status</p>
                <p className="font-semibold text-[#1A3C2F] uppercase">{status}</p>
              </div>
              <div>
                <p className="text-[#5A625D]">Category / Subcategory</p>
                <p className="font-medium text-[#1C201E]">
                  {categoryName || pkg.category}
                  {pkg.subcategory ? ` · ${pkg.subcategory}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[#5A625D]">Duration & Group</p>
                <p className="font-medium text-[#1C201E] tabular-nums">
                  {pkg.durationDays}D / {pkg.durationNights ?? Math.max(0, pkg.durationDays - 1)}N ·{' '}
                  {pkg.minGroupSize ?? 1}–{pkg.maxGroupSize ?? 12} pax
                </p>
              </div>
              <div>
                <p className="text-[#5A625D]">Base Price</p>
                <p className="font-semibold text-[#1A3C2F] tabular-nums">
                  {formatIndicativePrice(pkg.indicativePriceNpr, pkg.priceCurrency || 'NPR')}
                  {pkg.priceVerified ? ' (Verified)' : ' (Unverified)'}
                </p>
              </div>
              <div>
                <p className="text-[#5A625D]">Package Type</p>
                <p className="font-medium text-[#1C201E]">{pkg.packageType || pkg.tourType || '—'}</p>
              </div>
            </div>
          </div>

          {pkg.shortDescription && (
            <div className="bg-[#F5F2EC] p-4 border border-[#1C201E]/10">
              <p className="text-xs font-semibold text-[#1E4D6B] mb-1">Short Description</p>
              <p className="text-[#1C201E] leading-relaxed">{pkg.shortDescription}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="border border-[#1C201E]/10 p-4 space-y-1.5">
              <p className="font-semibold text-[#1E4D6B] uppercase tracking-wider">
                {t('admin.packagesCms.preview.destinationMeta')}
              </p>
              <p><strong>Country:</strong> {pkg.country || 'Nepal'}</p>
              <p><strong>Province:</strong> {pkg.province || '—'}</p>
              <p><strong>District:</strong> {pkg.district || '—'}</p>
              <p><strong>Region:</strong> {pkg.region}</p>
              <p><strong>Primary Destination:</strong> {pkg.destinationSlug || '—'}</p>
              <p><strong>Multiple Destinations:</strong> {(pkg.relatedDestinationSlugs ?? []).join(', ') || '—'}</p>
              <p><strong>Start → End:</strong> {pkg.startPoint || '—'} → {pkg.endPoint || '—'}</p>
              <p><strong>Suitable For:</strong> {(pkg.suitableTravelers ?? []).join(', ') || '—'}</p>
            </div>

            <div className="border border-[#1C201E]/10 p-4 space-y-1.5">
              <p className="font-semibold text-[#1E4D6B] uppercase tracking-wider">
                {t('admin.packagesCms.preview.pricingMeta')}
              </p>
              <p><strong>Child Price:</strong> {pkg.childPrice !== undefined ? `${pkg.priceCurrency || 'NPR'} ${pkg.childPrice.toLocaleString()}` : '—'}</p>
              <p><strong>Single Supplement:</strong> {pkg.singleSupplement !== undefined ? `${pkg.priceCurrency || 'NPR'} ${pkg.singleSupplement.toLocaleString()}` : '—'}</p>
              <p><strong>Discount:</strong> {pkg.discountPercent !== undefined ? `${pkg.discountPercent}%` : '—'} {pkg.discountNote ? `(${pkg.discountNote})` : ''}</p>
              <p><strong>Advance Payment:</strong> {pkg.advancePaymentPercent !== undefined ? `${pkg.advancePaymentPercent}%` : '—'} {pkg.advancePaymentNote ? `(${pkg.advancePaymentNote})` : ''}</p>
              <p><strong>Booking Deadline:</strong> {pkg.bookingDeadline || '—'}</p>
              <p><strong>Available Months:</strong> {(pkg.availableMonths ?? []).join(', ') || pkg.bestSeason || '—'}</p>
              {(pkg.seasonalPricing ?? []).length > 0 && (
                <div className="pt-1">
                  <strong>Seasonal Pricing:</strong>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    {(pkg.seasonalPricing ?? []).map((s, i) => (
                      <li key={i}>
                        {s.season} ({s.months || '—'}): {s.currency || pkg.priceCurrency || 'NPR'}{' '}
                        {s.price.toLocaleString()}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="border border-[#1C201E]/10 p-4 space-y-1.5">
              <p className="font-semibold text-[#1E4D6B] uppercase tracking-wider">
                {t('admin.packagesCms.preview.requirementsMeta')}
              </p>
              <p><strong>Difficulty / Fitness:</strong> {pkg.difficulty} {pkg.fitnessLevel ? `/ ${pkg.fitnessLevel}` : ''}</p>
              <p><strong>Age Restrictions:</strong> {pkg.ageRestrictions || '—'}</p>
              <p><strong>Required Documents:</strong> {(pkg.requiredDocuments ?? []).join(', ') || '—'}</p>
              <p><strong>Permits:</strong> {(pkg.requiredPermits ?? []).join(', ') || '—'}</p>
              <p><strong>Entrance Fees:</strong> {pkg.entranceFees || '—'}</p>
              <p><strong>Cancellation Policy:</strong> {pkg.cancellationPolicy || '—'}</p>
              <p><strong>Refund Policy:</strong> {pkg.refundPolicy || '—'}</p>
            </div>

            <div className="border border-[#1C201E]/10 p-4 space-y-1.5">
              <p className="font-semibold text-[#1E4D6B] uppercase tracking-wider">
                {t('admin.packagesCms.preview.mediaSeoMeta')}
              </p>
              <p><strong>SEO Title:</strong> {pkg.seoTitle || pkg.title}</p>
              <p><strong>Meta Description:</strong> {pkg.seoDescription || pkg.shortDescription || '—'}</p>
              <p><strong>Keywords:</strong> {pkg.seoKeywords || '—'}</p>
              <p><strong>URL Slug:</strong> <code className="bg-[#F5F2EC] px-1">{liveRoute}</code></p>
              <p><strong>Map Location:</strong> {pkg.mapLocation || `${pkg.routePoints?.length ?? 0} route pins`}</p>
              {pkg.brochurePdfUrl && isSafeHttpOrRelativeUrl(pkg.brochurePdfUrl) && (
                <p>
                  <strong>Brochure PDF:</strong>{' '}
                  <a href={pkg.brochurePdfUrl} target="_blank" rel="noopener noreferrer" className="text-[#1E4D6B] underline">
                    {pkg.brochurePdfUrl}
                  </a>
                </p>
              )}
              {pkg.videoUrl && <p><strong>Video URL:</strong> {pkg.videoUrl}</p>}
            </div>
          </div>

          {(pkg.itinerary ?? []).length > 0 && (
            <div className="border border-[#1C201E]/10 p-4 space-y-2 text-xs">
              <p className="font-semibold text-[#1E4D6B] uppercase tracking-wider">
                Itinerary ({pkg.itinerary!.length} Days)
              </p>
              <div className="divide-y divide-[#1C201E]/8">
                {pkg.itinerary!.map((day, idx) => (
                  <div key={idx} className="py-2 flex flex-col sm:flex-row sm:justify-between gap-1">
                    <div>
                      <span className="font-semibold text-[#1A3C2F]">Day {day.day}: {day.title}</span>
                      {(day.destination || day.startTime || day.endTime) && (
                        <span className="text-[#5A625D] ml-2">
                          {[day.destination, day.startTime && day.endTime ? `${day.startTime}–${day.endTime}` : day.startTime || day.endTime]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                      {day.description && <p className="text-[#5A625D] mt-0.5">{day.description}</p>}
                    </div>
                    <div className="text-[#5A625D] shrink-0 text-right">
                      {[day.transportation, day.meals, day.accommodation].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[#F5F2EC] p-4 border border-[#1C201E]/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <p className="text-[#5A625D]">{t('admin.packagesCms.preview.createdBy')}</p>
              <p className="font-medium text-[#1C201E]">{pkg.createdBy || 'System / Seed'}</p>
            </div>
            <div>
              <p className="text-[#5A625D]">Created Date</p>
              <p className="font-medium text-[#1C201E]">{formatDateValue(pkg.createdAt)}</p>
            </div>
            <div>
              <p className="text-[#5A625D]">{t('admin.packagesCms.preview.updatedBy')}</p>
              <p className="font-medium text-[#1C201E]">{pkg.updatedBy || '—'}</p>
            </div>
            <div>
              <p className="text-[#5A625D]">Updated Date</p>
              <p className="font-medium text-[#1C201E]">{formatDateValue(pkg.updatedAt)}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
