import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { logAdminActivity } from '../lib/adminRbac';
import { isValidGa4Id, isValidGscToken } from '../lib/analytics';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isSafeHttpOrRelativeUrl, resolveAssetUrl, sanitizeString } from '../lib/firestoreValidation';
import { generateRobotsTxt, generateSitemapXml, triggerTextDownload } from '../lib/sitemapGenerator';
import { SiteSettings } from '../types';

interface AdminSettingsTabProps {
  settings: SiteSettings;
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminSettingsTab({
  settings,
  refreshPublicContent,
  onFlash,
  onError,
}: AdminSettingsTabProps) {
  const {
    user,
    adminRole,
    t,
    destinations,
    packages,
    adventureActivities,
    itineraries,
    blogPosts,
  } = useApp();
  const [form, setForm] = useState<SiteSettings>(settings);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const urlFields = [
      form.logoUrl,
      form.faviconUrl,
      form.seoDefaultImage,
      form.siteCanonicalUrl,
      form.socialInstagram,
      form.socialFacebook,
      form.socialYoutube,
      form.socialLinkedin,
      form.socialTiktok,
      form.socialTripadvisor,
    ];
    if (urlFields.some((u) => u && !isSafeHttpOrRelativeUrl(u))) {
      onError(t('admin.settingsCms.invalidUrl'));
      return;
    }

    const cleanGa4 = (form.ga4MeasurementId || '').trim();
    if (cleanGa4 && !isValidGa4Id(cleanGa4)) {
      onError(t('admin.settingsCms.ga4Invalid'));
      return;
    }

    const cleanGsc = (form.gscVerificationToken || '').trim();
    if (cleanGsc && !isValidGscToken(cleanGsc)) {
      onError(t('admin.settingsCms.gscInvalid'));
      return;
    }

    setBusy(true);
    try {
      await setDoc(doc(db, 'siteSettings', 'company'), {
        companyName: sanitizeString(form.companyName, 120),
        tagline: sanitizeString(form.tagline, 200),
        heroHeadline: sanitizeString(form.heroHeadline, 140),
        heroSubheadline: sanitizeString(form.heroSubheadline || '', 360),
        logoUrl: sanitizeString(form.logoUrl || '', 500),
        faviconUrl: sanitizeString(form.faviconUrl || '', 500),
        address: sanitizeString(form.address, 240),
        email: sanitizeString(form.email, 160),
        phone: sanitizeString(form.phone, 60),
        whatsapp: sanitizeString(form.whatsapp, 60),
        officeHours: sanitizeString(form.officeHours || '', 120),
        socialInstagram: sanitizeString(form.socialInstagram || '', 300),
        socialFacebook: sanitizeString(form.socialFacebook || '', 300),
        socialYoutube: sanitizeString(form.socialYoutube || '', 300),
        socialLinkedin: sanitizeString(form.socialLinkedin || '', 300),
        socialTiktok: sanitizeString(form.socialTiktok || '', 300),
        socialTripadvisor: sanitizeString(form.socialTripadvisor || '', 300),
        footerNote: sanitizeString(form.footerNote || '', 400),
        seoDefaultTitle: sanitizeString(form.seoDefaultTitle || '', 160),
        seoDefaultDescription: sanitizeString(form.seoDefaultDescription || '', 320),
        seoKeywords: sanitizeString(form.seoKeywords || '', 320),
        seoDefaultImage: sanitizeString(form.seoDefaultImage || '', 500),
        siteCanonicalUrl: sanitizeString((form.siteCanonicalUrl || '').replace(/\/+$/, ''), 300),
        ga4MeasurementId: sanitizeString(cleanGa4, 40),
        gscVerificationToken: sanitizeString(cleanGsc, 120),
        analyticsEnabled: Boolean(form.analyticsEnabled),
        registrationNote: sanitizeString(form.registrationNote, 200),
        licenseNote: sanitizeString(form.licenseNote, 200),
        updatedAt: serverTimestamp(),
      });

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'settings',
        module: 'settings',
        targetId: 'company',
        targetLabel: form.companyName,
        summary: `Updated website settings for ${form.companyName}`,
      });

      await refreshPublicContent();
      onFlash(t('admin.settingsCms.saved'));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'siteSettings/company');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-8">
      <div>
        <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.settingsCms.title')}</h2>
        <p className="text-sm text-[#5A625D]">{t('admin.settingsCms.subtitle')}</p>
      </div>

      {/* Brand Identity */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionBrand')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.companyName')}</span>
            <input type="text" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.tagline')}</span>
            <input type="text" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.logoUrlLabel')}</span>
            <input type="text" value={form.logoUrl || ''} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.faviconUrlLabel')}</span>
            <input type="text" value={form.faviconUrl || ''} onChange={(e) => setForm({ ...form, faviconUrl: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
        </div>
        {form.logoUrl && isSafeHttpOrRelativeUrl(form.logoUrl) && (
          <div className="flex items-center gap-3 bg-white border border-[#1C201E]/10 p-3 w-fit">
            <span className="text-xs text-[#5A625D]">{t('admin.settingsCms.logoPreview')}</span>
            <img src={resolveAssetUrl(form.logoUrl)} alt={form.companyName} className="h-9 w-auto object-contain" />
          </div>
        )}
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settings.heroHeadline')}</span>
          <input type="text" value={form.heroHeadline} onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.heroSubheadlineLabel')}</span>
          <textarea rows={2} value={form.heroSubheadline} onChange={(e) => setForm({ ...form, heroSubheadline: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
      </section>

      {/* Contact */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionContact')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.email')}</span>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.phone')}</span>
            <input type="text" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.whatsapp')}</span>
            <input type="text" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.officeHoursLabel')}</span>
            <input type="text" value={form.officeHours} onChange={(e) => setForm({ ...form, officeHours: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settings.address')}</span>
          <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
      </section>

      {/* Social Media */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionSocial')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.instagramLabel')}</span>
            <input type="text" value={form.socialInstagram || ''} onChange={(e) => setForm({ ...form, socialInstagram: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.facebookLabel')}</span>
            <input type="text" value={form.socialFacebook || ''} onChange={(e) => setForm({ ...form, socialFacebook: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.youtubeLabel')}</span>
            <input type="text" value={form.socialYoutube || ''} onChange={(e) => setForm({ ...form, socialYoutube: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.linkedinLabel')}</span>
            <input type="text" value={form.socialLinkedin || ''} onChange={(e) => setForm({ ...form, socialLinkedin: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.tiktokLabel')}</span>
            <input type="text" value={form.socialTiktok || ''} onChange={(e) => setForm({ ...form, socialTiktok: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.tripadvisorLabel')}</span>
            <input type="text" value={form.socialTripadvisor || ''} onChange={(e) => setForm({ ...form, socialTripadvisor: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
        </div>
      </section>

      {/* Footer & Legal */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionFooter')}</h3>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.footerNoteLabel')}</span>
          <textarea rows={2} value={form.footerNote || ''} onChange={(e) => setForm({ ...form, footerNote: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.registrationNote')}</span>
            <input type="text" value={form.registrationNote} onChange={(e) => setForm({ ...form, registrationNote: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settings.licenseNote')}</span>
            <input type="text" value={form.licenseNote} onChange={(e) => setForm({ ...form, licenseNote: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
          </label>
        </div>
      </section>

      {/* SEO */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionSeo')}</h3>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.seoTitleLabel')}</span>
          <input type="text" value={form.seoDefaultTitle || ''} onChange={(e) => setForm({ ...form, seoDefaultTitle: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.seoDescLabel')}</span>
          <textarea rows={2} value={form.seoDefaultDescription || ''} onChange={(e) => setForm({ ...form, seoDefaultDescription: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.seoKeywordsLabel')}</span>
          <input type="text" value={form.seoKeywords || ''} onChange={(e) => setForm({ ...form, seoKeywords: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.seoCanonicalLabel')}</span>
            <input
              type="text"
              placeholder={t('admin.settingsCms.seoCanonicalPlaceholder')}
              value={form.siteCanonicalUrl || ''}
              onChange={(e) => setForm({ ...form, siteCanonicalUrl: e.target.value })}
              className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.seoDefaultImageLabel')}</span>
            <input
              type="text"
              value={form.seoDefaultImage || ''}
              onChange={(e) => setForm({ ...form, seoDefaultImage: e.target.value })}
              className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
          </label>
        </div>
      </section>

      {/* Analytics & Search Console */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sectionAnalytics')}</h3>
          <p className="text-xs text-[#5A625D] leading-relaxed">{t('admin.settingsCms.analyticsNote')}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.ga4IdLabel')}</span>
            <input
              type="text"
              placeholder={t('admin.settingsCms.ga4IdPlaceholder')}
              value={form.ga4MeasurementId || ''}
              onChange={(e) => setForm({ ...form, ga4MeasurementId: e.target.value.toUpperCase().trim() })}
              className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium block mb-1">{t('admin.settingsCms.gscTokenLabel')}</span>
            <input
              type="text"
              placeholder={t('admin.settingsCms.gscTokenPlaceholder')}
              value={form.gscVerificationToken || ''}
              onChange={(e) => setForm({ ...form, gscVerificationToken: e.target.value.trim() })}
              className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-[#1C201E] cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.analyticsEnabled)}
            onChange={(e) => setForm({ ...form, analyticsEnabled: e.target.checked })}
          />
          <span>{t('admin.settingsCms.analyticsEnabledLabel')}</span>
        </label>
      </section>

      {/* SEO Files */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg text-[#1A3C2F]">{t('admin.settingsCms.sitemapSectionTitle')}</h3>
          <p className="text-xs text-[#5A625D] leading-relaxed">{t('admin.settingsCms.sitemapSectionDesc')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              const { xml, count } = generateSitemapXml({
                baseUrl: form.siteCanonicalUrl || window.location.origin,
                destinations,
                packages,
                adventureActivities,
                itineraries,
                blogPosts,
              });
              triggerTextDownload('sitemap.xml', xml, 'application/xml;charset=utf-8');
              onFlash(t('admin.settingsCms.sitemapDownloaded', { file: 'sitemap.xml', count }));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] bg-white hover:bg-[#EAE4D9] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.settingsCms.downloadSitemap')}
          </button>
          <button
            type="button"
            onClick={() => {
              const robots = generateRobotsTxt(form.siteCanonicalUrl || window.location.origin);
              triggerTextDownload('robots.txt', robots, 'text/plain;charset=utf-8');
              onFlash(t('admin.settingsCms.sitemapDownloaded', { file: 'robots.txt', count: 1 }));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#1C201E]/25 text-[#1C201E] bg-white hover:bg-[#EAE4D9] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.settingsCms.downloadRobots')}
          </button>
        </div>
      </section>

      <button
        type="submit"
        disabled={busy}
        className="px-6 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer"
      >
        {t('admin.settings.save')}
      </button>
    </form>
  );
}
