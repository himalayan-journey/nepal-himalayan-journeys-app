import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Info,
  MapPin,
  Mountain,
  Navigation,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ItineraryDay } from '../types';
import { resolveAssetUrl } from '../lib/firestoreValidation';
import { SafeImage } from './SafeImage';

interface ItineraryTimelineProps {
  days: ItineraryDay[];
  dataVerified?: boolean;
  verificationNote?: string;
  showVerificationBanner?: boolean;
  defaultExpandAll?: boolean;
}

export function ItineraryTimeline({
  days,
  dataVerified = false,
  verificationNote,
  showVerificationBanner = true,
  defaultExpandAll = false,
}: ItineraryTimelineProps) {
  const { t } = useApp();
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    if (defaultExpandAll) {
      return new Set(days.map((d, i) => d.day || i + 1));
    }
    return new Set([days[0]?.day || 1]);
  });
  const [lightbox, setLightbox] = useState<{ images: string[]; idx: number; title: string; day: number } | null>(null);

  const allExpanded = days.length > 0 && expanded.size === days.length;

  const toggleDay = (dayNum: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(dayNum)) next.delete(dayNum);
      else next.add(dayNum);
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpanded(new Set());
    } else {
      setExpanded(new Set(days.map((d, i) => d.day || i + 1)));
    }
  };

  if (!days || days.length === 0) return null;

  return (
    <div className="space-y-6">
      {showVerificationBanner && !dataVerified && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 px-4 py-3.5 flex items-start gap-3 text-sm">
          <Info className="w-4 h-4 text-[#1E4D6B] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#1A3C2F]">
              {t('itinerary.timeline.unverifiedBannerTitle')}
            </p>
            <p className="text-xs text-[#5A625D] leading-relaxed">
              {verificationNote || t('itinerary.timeline.unverifiedBannerBody')}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#1E4D6B] uppercase tracking-wider">
          {t('itinerary.timeline.eyebrow')}
        </p>
        <button
          type="button"
          onClick={toggleAll}
          className="text-xs font-medium text-[#1E4D6B] hover:text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
        >
          {allExpanded ? t('itinerary.timeline.collapseAll') : t('itinerary.timeline.expandAll')}
        </button>
      </div>

      {/* Vertical Timeline */}
      <ol className="relative border-l border-[#1C201E]/15 ml-3 sm:ml-4 space-y-6">
        {days.map((step, idx) => {
          const dayNum = step.day || idx + 1;
          const isOpen = expanded.has(dayNum);
          const hasMeals = Boolean(step.breakfast || step.lunch || step.dinner || step.meals);
          const showElevation = Boolean(step.elevationVerified && step.altitudeM && step.altitudeM > 0);
          const showDistance = Boolean(step.distanceVerified && step.approxDistance?.trim());

          return (
            <li key={`${dayNum}-${idx}`} className="relative pl-6 sm:pl-8">
              {/* Timeline node */}
              <span
                aria-hidden="true"
                className={`absolute -left-[7px] top-1.5 w-3.5 h-3.5 rounded-full border-2 transition-colors ${
                  isOpen
                    ? 'bg-[#1A3C2F] border-[#1A3C2F]'
                    : 'bg-white border-[#1A3C2F]/50'
                }`}
              />

              <div className="border-b border-[#1C201E]/10 pb-5">
                <button
                  type="button"
                  onClick={() => toggleDay(dayNum)}
                  aria-expanded={isOpen}
                  className="w-full flex items-start justify-between gap-4 text-left cursor-pointer group"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-[#1E4D6B] font-medium tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>{t('itinerary.timeline.dayLabel', { day: dayNum })}</span>
                      {step.destination && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{step.destination}</span>
                        </>
                      )}
                      {(step.startTime || step.endTime) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {step.startTime && step.endTime
                              ? `${step.startTime} – ${step.endTime}`
                              : step.startTime || step.endTime}
                          </span>
                        </>
                      )}
                      {showElevation && step.altitudeM && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t('common.elevationMeters', { value: step.altitudeM.toLocaleString() })}</span>
                        </>
                      )}
                      {showDistance && step.approxDistance && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{step.approxDistance}</span>
                        </>
                      )}
                    </p>
                    <h3 className="font-display text-xl text-[#1A3C2F] group-hover:text-[#122920] leading-snug">
                      {step.title}
                    </h3>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-[#5A625D] shrink-0 mt-1 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div className="mt-4 space-y-5 text-sm">
                    {step.description && (
                      <p className="text-[#1C201E]/85 leading-relaxed whitespace-pre-line">
                        {step.description}
                      </p>
                    )}

                    {/* Structured Route & Logistics Grid */}
                    {(step.startPoint ||
                      step.endPoint ||
                      step.startTime ||
                      step.endTime ||
                      step.transportation ||
                      step.walkingDuration ||
                      step.drivingDuration ||
                      showDistance ||
                      showElevation) && (
                      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 bg-[#F5F2EC]/75 border border-[#1C201E]/8 p-4 text-xs">
                        {(step.startPoint || step.endPoint) && (
                          <div className="flex items-start gap-2">
                            <MapPin className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.route')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5">
                                {step.startPoint || '—'} → {step.endPoint || '—'}
                              </dd>
                            </div>
                          </div>
                        )}
                        {(step.startTime || step.endTime) && (
                          <div className="flex items-start gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.timeWindow')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5 tabular-nums">
                                {step.startTime && step.endTime
                                  ? `${step.startTime} – ${step.endTime}`
                                  : step.startTime || step.endTime}
                              </dd>
                            </div>
                          </div>
                        )}
                        {step.transportation && (
                          <div className="flex items-start gap-2">
                            <Navigation className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.transportation')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5">{step.transportation}</dd>
                            </div>
                          </div>
                        )}
                        {step.walkingDuration && (
                          <div className="flex items-start gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.walking')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5 tabular-nums">{step.walkingDuration}</dd>
                            </div>
                          </div>
                        )}
                        {step.drivingDuration && (
                          <div className="flex items-start gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.driving')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5 tabular-nums">{step.drivingDuration}</dd>
                            </div>
                          </div>
                        )}
                        {showDistance && (
                          <div className="flex items-start gap-2">
                            <Compass className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.distance')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5 tabular-nums">{step.approxDistance}</dd>
                            </div>
                          </div>
                        )}
                        {showElevation && step.altitudeM && (
                          <div className="flex items-start gap-2">
                            <Mountain className="w-3.5 h-3.5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <dt className="text-[#5A625D]">{t('itinerary.timeline.elevation')}</dt>
                              <dd className="text-[#1C201E] font-medium mt-0.5 tabular-nums">
                                {t('common.elevationMeters', { value: step.altitudeM.toLocaleString() })}
                              </dd>
                            </div>
                          </div>
                        )}
                      </dl>
                    )}

                    {/* Planned Activities */}
                    {step.activities && step.activities.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                          {t('itinerary.timeline.activities')}
                        </p>
                        <ul className="space-y-1.5 text-[#1C201E]">
                          {step.activities.map((act, i) => (
                            <li key={`${act}-${i}`} className="flex items-start gap-2.5 leading-relaxed">
                              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#1A3C2F] shrink-0" aria-hidden="true" />
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Meals & Accommodation */}
                    {(hasMeals || step.accommodation) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-[#1C201E]/8 pt-4">
                        {hasMeals && (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-[#1C201E] flex items-center gap-1.5">
                              <Utensils className="w-3.5 h-3.5 text-[#1A3C2F]" aria-hidden="true" />
                              {t('itinerary.timeline.meals')}
                            </p>
                            {step.breakfast || step.lunch || step.dinner ? (
                              <ul className="space-y-1 text-[#5A625D]">
                                {step.breakfast && (
                                  <li>
                                    <span className="font-medium text-[#1C201E]">{t('itinerary.timeline.breakfast')}:</span>{' '}
                                    {step.breakfast}
                                  </li>
                                )}
                                {step.lunch && (
                                  <li>
                                    <span className="font-medium text-[#1C201E]">{t('itinerary.timeline.lunch')}:</span>{' '}
                                    {step.lunch}
                                  </li>
                                )}
                                {step.dinner && (
                                  <li>
                                    <span className="font-medium text-[#1C201E]">{t('itinerary.timeline.dinner')}:</span>{' '}
                                    {step.dinner}
                                  </li>
                                )}
                              </ul>
                            ) : (
                              <p className="text-[#5A625D]">{step.meals}</p>
                            )}
                          </div>
                        )}
                        {step.accommodation && (
                          <div className="space-y-1">
                            <p className="font-semibold text-[#1C201E]">
                              {t('itinerary.timeline.accommodation')}
                            </p>
                            <p className="text-[#5A625D] leading-relaxed">{step.accommodation}</p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Important Notes */}
                    {step.importantNotes && (
                      <div className="bg-[#FAF8F4] border border-[#C49A45]/30 px-4 py-3 text-xs leading-relaxed text-[#5A625D]">
                        <span className="font-semibold text-[#1A3C2F]">{t('itinerary.timeline.notes')}: </span>
                        {step.importantNotes}
                      </div>
                    )}

                    {/* Daily Images */}
                    {step.images && step.images.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                        {step.images.map((src, imgIdx) => (
                          <button
                            key={`${src}-${imgIdx}`}
                            type="button"
                            onClick={() =>
                              setLightbox({
                                images: step.images!,
                                idx: imgIdx,
                                title: step.title,
                                day: dayNum,
                              })
                            }
                            className="group relative aspect-[16/10] overflow-hidden bg-[#EAE4D9] cursor-pointer"
                          >
                            <SafeImage
                              src={src}
                              alt={t('itinerary.timeline.imagesAlt', {
                                day: dayNum,
                                title: step.title,
                                index: imgIdx + 1,
                              })}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Lightbox */}
      {lightbox && lightbox.images[lightbox.idx] && (
        <div
          className="fixed inset-0 z-50 bg-[#122920]/95 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label={t('itinerary.timeline.closeLightbox')}
            className="absolute top-5 right-5 text-white/80 hover:text-white p-2 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          {lightbox.images.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setLightbox({
                  ...lightbox,
                  idx: (lightbox.idx - 1 + lightbox.images.length) % lightbox.images.length,
                })
              }
              aria-label={t('packages.detail.prevImage')}
              className="absolute left-3 sm:left-6 text-white/80 hover:text-white p-2 cursor-pointer"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
          )}
          <img
            src={resolveAssetUrl(lightbox.images[lightbox.idx])}
            alt={t('itinerary.timeline.imagesAlt', {
              day: lightbox.day,
              title: lightbox.title,
              index: lightbox.idx + 1,
            })}
            className="max-h-[85vh] max-w-full object-contain"
          />
          {lightbox.images.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setLightbox({
                  ...lightbox,
                  idx: (lightbox.idx + 1) % lightbox.images.length,
                })
              }
              aria-label={t('packages.detail.nextImage')}
              className="absolute right-3 sm:right-6 text-white/80 hover:text-white p-2 cursor-pointer"
            >
              <ChevronRight className="w-8 h-8" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
