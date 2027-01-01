import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, Star } from 'lucide-react';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { sanitizeString } from '../lib/firestoreValidation';
import { usePageSeo } from '../lib/seo';

export function ReviewsPage() {
  const { approvedReviews, packages, settings, t } = useApp();
  const [reviewerName, setReviewerName] = useState('');
  const [country, setCountry] = useState('');
  const [tripTitle, setTripTitle] = useState('');
  const [travelDate, setTravelDate] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  usePageSeo({
    title: t('meta.reviews.title'),
    description: t('meta.reviews.description'),
    brandName: settings.companyName,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (honeypot.trim().length > 0) {
      return;
    }
    const lastRevTs = Number(localStorage.getItem('nhj_last_review_ts') || 0);
    const elapsed = Date.now() - lastRevTs;
    if (lastRevTs > 0 && elapsed < 20_000) {
      setErrorMsg(t('reviews.validation.cooldown', { seconds: Math.ceil((20_000 - elapsed) / 1000) }));
      return;
    }

    if (reviewerName.trim().length < 2) {
      setErrorMsg(t('reviews.validation.name'));
      return;
    }
    if (tripTitle.trim().length < 2) {
      setErrorMsg(t('reviews.validation.trip'));
      return;
    }
    if (comment.trim().length < 10) {
      setErrorMsg(t('reviews.validation.comment'));
      return;
    }

    setSubmitting(true);
    try {
      const id = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'reviews', id), {
        reviewerName: sanitizeString(reviewerName, 100),
        country: sanitizeString(country, 80),
        tripTitle: sanitizeString(tripTitle, 150),
        travelDate: sanitizeString(travelDate, 40),
        rating: Math.max(1, Math.min(5, Math.round(rating))),
        comment: sanitizeString(comment, 1800),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      localStorage.setItem('nhj_last_review_ts', String(Date.now()));
      setSubmitted(true);
      setReviewerName('');
      setCountry('');
      setTripTitle('');
      setTravelDate('');
      setComment('');
    } catch (err) {
      console.error('Review submit error:', err);
      setErrorMsg(t('reviews.validation.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-14">
      <section className="lg:col-span-7 space-y-8">
        <div>
          <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('reviews.eyebrow')}</p>
          <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
            {t('reviews.title')}
          </h1>
          <p className="text-base text-[#5A625D] leading-relaxed">{t('reviews.subtitle')}</p>
        </div>

        {approvedReviews.length > 0 ? (
          <div className="space-y-5">
            {approvedReviews.map((rev) => (
              <blockquote key={rev.id} className="bg-white border border-[#1C201E]/10 p-7 space-y-3">
                <div
                  className="flex flex-wrap items-center gap-1 text-[#B45309]"
                  aria-label={t('reviews.ratingAria', { rating: rev.rating })}
                >
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${i < rev.rating ? 'fill-[#B45309]' : 'text-[#1C201E]/15'}`}
                      aria-hidden="true"
                    />
                  ))}
                  <span className="text-xs text-[#5A625D] ml-2">{rev.tripTitle}</span>
                </div>
                <p className="text-base text-[#1C201E] leading-relaxed">“{rev.comment}”</p>
                <footer className="text-xs text-[#5A625D]">
                  {rev.reviewerName}
                  {rev.country ? ` · ${rev.country}` : ''}
                  {rev.travelDate ? ` · ${rev.travelDate}` : ''}
                </footer>
              </blockquote>
            ))}
          </div>
        ) : (
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-10 space-y-2">
            <h2 className="font-display text-2xl text-[#1A3C2F]">{t('reviews.emptyTitle')}</h2>
            <p className="text-sm text-[#5A625D] leading-relaxed">{t('reviews.emptyBody')}</p>
          </div>
        )}
      </section>

      <aside className="lg:col-span-5">
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-7 sm:p-8 space-y-5">
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('reviews.formTitle')}</h2>
          {submitted ? (
            <div className="bg-white p-6 border border-[#1A3C2F]/20 space-y-3">
              <div className="flex items-center gap-2 text-[#1A3C2F]">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-sm">{t('reviews.submittedTitle')}</span>
              </div>
              <p className="text-xs text-[#5A625D] leading-relaxed">{t('reviews.submittedBody')}</p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
              >
                {t('reviews.writeAnother')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="sr-only" aria-hidden="true">
                <label>
                  {t('forms.honeypotLabel')}
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </label>
              </div>
              {errorMsg && (
                <div role="alert" className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] px-3 py-2 text-xs">
                  {errorMsg}
                </div>
              )}
              <label className="block">
                <span className="text-xs font-medium text-[#1C201E] block mb-1">
                  {t('reviews.labels.name')}
                </span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3.5 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-[#1C201E] block mb-1">
                    {t('reviews.labels.country')}
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full border border-[#1C201E]/20 bg-white px-3.5 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#1C201E] block mb-1">
                    {t('reviews.labels.travelMonth')}
                  </span>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder={t('reviews.placeholders.travelMonth')}
                    value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)}
                    className="w-full border border-[#1C201E]/20 bg-white px-3.5 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-[#1C201E] block mb-1">
                  {t('reviews.labels.trip')}
                </span>
                <input
                  type="text"
                  required
                  list="trip-options"
                  maxLength={150}
                  value={tripTitle}
                  onChange={(e) => setTripTitle(e.target.value)}
                  placeholder={t('reviews.placeholders.trip')}
                  className="w-full border border-[#1C201E]/20 bg-white px-3.5 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
                />
                <datalist id="trip-options">
                  {packages.map((p) => (
                    <option key={p.id} value={p.title} />
                  ))}
                </datalist>
              </label>
              <div>
                <span className="text-xs font-medium text-[#1C201E] block mb-1">
                  {t('reviews.labels.rating')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={t('reviews.rateAria', { star })}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${star <= rating ? 'fill-[#B45309] text-[#B45309]' : 'text-[#1C201E]/25'}`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-[#1C201E] block mb-1">
                  {t('reviews.labels.comment')}
                </span>
                <textarea
                  required
                  rows={4}
                  maxLength={1800}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3.5 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? t('reviews.submitting') : t('reviews.submit')}
              </button>
            </form>
          )}
        </div>
      </aside>
    </main>
  );
}
