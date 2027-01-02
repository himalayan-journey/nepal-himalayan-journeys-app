import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowLeft, Check, Download, Share2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { exportItineraryToPdf } from '../lib/itineraryPdf';
import { usePageSeo } from '../lib/seo';
import { ItineraryTemplate } from '../types';
import { ItineraryTimeline } from '../components/ItineraryTimeline';

export function SharedItineraryPage() {
  const { slug } = useParams();
  const { itineraries, masterRepo, settings, isAdmin, t } = useApp();
  const [adminDraft, setAdminDraft] = useState<ItineraryTemplate | null>(null);
  const [checkedRemote, setCheckedRemote] = useState(false);
  const [copied, setCopied] = useState(false);

  const publicMatch = itineraries.find((it) => it.slug === slug);
  const itinerary = publicMatch || adminDraft;

  useEffect(() => {
    if (publicMatch || !slug || !isAdmin) {
      setCheckedRemote(true);
      return;
    }
    let active = true;
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'itineraries'), where('slug', '==', slug), limit(1)),
        );
        if (active && !snap.empty) {
          const d = snap.docs[0];
          setAdminDraft({ id: d.id, ...(d.data() as Omit<ItineraryTemplate, 'id'>) });
        }
      } catch (err) {
        console.warn('Could not load draft itinerary preview:', err);
      } finally {
        if (active) setCheckedRemote(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [publicMatch, slug, isAdmin]);

  usePageSeo({
    title: itinerary ? itinerary.title : t('itinerary.sharePage.notFoundTitle'),
    description: itinerary?.subtitle ?? itinerary?.overview ?? t('itinerary.sharePage.notFoundBody'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
    noIndex: !itinerary || !itinerary.published,
  });

  if (!itinerary && !checkedRemote) {
    return (
      <main className="max-w-4xl mx-auto px-6 py-24 text-center text-sm text-[#5A625D]">
        {t('admin.itinerariesCms.messages.loading')}
      </main>
    );
  }

  if (!itinerary) {
    return (
      <main className="max-w-4xl mx-auto px-6 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-[#1A3C2F]">
          {t('itinerary.sharePage.notFoundTitle')}
        </h1>
        <p className="text-sm text-[#5A625D]">{t('itinerary.sharePage.notFoundBody')}</p>
        <div className="flex flex-wrap justify-center gap-4 pt-2">
          <Link to="/tour-packages" className="text-sm text-[#1E4D6B] underline underline-offset-4">
            {t('itinerary.actions.backToPackages')}
          </Link>
          <Link to="/" className="text-sm text-[#1A3C2F] underline underline-offset-4">
            {t('itinerary.actions.backToHome')}
          </Link>
        </div>
      </main>
    );
  }

  const linkedPkg = itinerary.packageId || itinerary.packageSlug
    ? masterRepo.resolvePackage({
        id: itinerary.packageId,
        slug: itinerary.packageSlug,
      })
    : undefined;
  const linkedPkgPath = linkedPkg ? masterRepo.getPackagePath(linkedPkg) : undefined;

  const handleCopyLink = async () => {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const shareUrl = `${window.location.origin}${base}/itineraries/${itinerary.slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleExportPdf = () => {
    void exportItineraryToPdf({
      title: itinerary.title,
      subtitle: itinerary.subtitle,
      region: itinerary.region,
      overview: itinerary.overview,
      days: itinerary.days,
      dataVerified: itinerary.dataVerified,
      verificationNote: itinerary.verificationNote,
      settings,
    });
  };

  return (
    <main>
      <section className="bg-[#1A3C2F] text-white py-14 sm:py-16">
        <div className="max-w-5xl mx-auto px-6 sm:px-8 space-y-4">
          <Link
            to={linkedPkgPath || '/tour-packages'}
            className="inline-flex items-center gap-1.5 text-xs text-[#F5F2EC]/80 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {linkedPkgPath
              ? t('itinerary.actions.viewLinkedPackage')
              : t('itinerary.actions.backToPackages')}
          </Link>

          {!itinerary.published && (
            <p className="text-xs font-medium text-[#FAF3D6]">
              {t('itinerary.sharePage.draftBadge')}
            </p>
          )}

          <p className="text-xs text-[#F5F2EC]/80 tabular-nums">
            {t('itinerary.sharePage.eyebrow')}
            <span className="mx-2" aria-hidden="true">·</span>
            {t('itinerary.sharePage.daysCount', { count: itinerary.days.length })}
            {itinerary.region && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{itinerary.region}</span>
              </>
            )}
          </p>

          <h1 className="font-display text-3xl sm:text-5xl tracking-tight">
            {itinerary.title}
          </h1>
          {itinerary.subtitle && (
            <p className="text-sm sm:text-base text-[#F5F2EC]/85 max-w-3xl leading-relaxed">
              {itinerary.subtitle}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-4">
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('itinerary.actions.exportPdf')}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-white/40 text-white hover:bg-white/10 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {t('itinerary.actions.copied')}
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {t('itinerary.actions.shareLink')}
                </>
              )}
            </button>
            <Link
              to="/custom-trip"
              className="inline-flex items-center px-4 py-2.5 text-sm font-medium border border-white/40 text-white hover:bg-white/10"
            >
              {t('itinerary.actions.planCustomTrip')}
            </Link>
          </div>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-6 sm:px-8 py-12 sm:py-16 space-y-10">
        {itinerary.overview && (
          <p className="text-base text-[#1C201E]/85 leading-relaxed whitespace-pre-line">
            {itinerary.overview}
          </p>
        )}

        <ItineraryTimeline
          days={itinerary.days}
          dataVerified={itinerary.dataVerified}
          verificationNote={itinerary.verificationNote}
          defaultExpandAll
        />
      </section>
    </main>
  );
}
