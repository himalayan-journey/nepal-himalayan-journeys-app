import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Check, Facebook, Globe, Instagram, MessageCircle, Youtube } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildWhatsAppUrl } from '../lib/bookingUtils';
import { CURRENCY_OPTIONS } from '../lib/currency';
import { db } from '../lib/firebase';
import { isSafeHttpOrRelativeUrl, isValidEmail, resolveAssetUrl, sanitizeString } from '../lib/firestoreValidation';
import { CurrencyCode, LanguageCode } from '../types';

export function Footer() {
  const {
    settings,
    currency,
    setCurrency,
    language,
    setLanguage,
    availableLocales,
    languageSwitcherEnabled,
    isAdmin,
    t,
  } = useApp();
  const [subEmail, setSubEmail] = useState('');
  const [subHoneypot, setSubHoneypot] = useState('');
  const [subBusy, setSubBusy] = useState(false);
  const [subStatus, setSubStatus] = useState<'idle' | 'done' | 'error'>('idle');
  const [subError, setSubError] = useState('');

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError('');
    if (subHoneypot.trim().length > 0) {
      return;
    }
    const lastSubTs = Number(localStorage.getItem('nhj_last_newsletter_ts') || 0);
    const elapsed = Date.now() - lastSubTs;
    if (lastSubTs > 0 && elapsed < 20_000) {
      setSubError(t('footer.newsletter.cooldown', { seconds: Math.ceil((20_000 - elapsed) / 1000) }));
      return;
    }
    if (!isValidEmail(subEmail)) {
      setSubError(t('footer.newsletter.invalidEmail'));
      return;
    }
    setSubBusy(true);
    try {
      const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'newsletterSubscribers', id), {
        email: sanitizeString(subEmail, 160),
        source: 'footer',
        createdAt: serverTimestamp(),
      });
      localStorage.setItem('nhj_last_newsletter_ts', String(Date.now()));
      setSubStatus('done');
      setSubEmail('');
    } catch (err) {
      console.error('Newsletter signup failed:', err);
      setSubStatus('error');
      setSubError(t('footer.newsletter.error'));
    } finally {
      setSubBusy(false);
    }
  };

  return (
    <footer className="bg-[#122920] text-[#F5F2EC] mt-20">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 pt-16 pb-12">
        {/* Newsletter Band */}
        <div className="pb-12 mb-12 border-b border-white/12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl text-white">
              {t('footer.newsletter.heading')}
            </h2>
            <p className="text-sm text-[#F5F2EC]/72 max-w-md">
              {t('footer.newsletter.subtext')}
            </p>
          </div>
          <div className="lg:col-span-6">
            {subStatus === 'done' ? (
              <div className="flex items-center gap-2 text-sm text-[#F5F2EC] bg-[#1A3C2F] px-4 py-3 border border-white/15">
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('footer.newsletter.success')}</span>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="space-y-2" noValidate>
                <div className="sr-only" aria-hidden="true">
                  <label>
                    {t('forms.honeypotLabel')}
                    <input
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={subHoneypot}
                      onChange={(e) => setSubHoneypot(e.target.value)}
                    />
                  </label>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    placeholder={t('footer.newsletter.placeholder')}
                    aria-label={t('footer.newsletter.ariaEmail')}
                    aria-invalid={Boolean(subError)}
                    aria-describedby={subError ? 'footer-newsletter-error' : undefined}
                    className="flex-1 min-h-[44px] bg-white/10 text-white placeholder:text-white/55 border border-white/25 px-4 py-3 text-sm focus:border-white focus:outline-none focus-visible:outline-white"
                  />
                  <button
                    type="submit"
                    disabled={subBusy}
                    className="min-h-[44px] px-6 py-3 text-sm font-medium whitespace-nowrap bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] disabled:opacity-60 transition-colors shrink-0 cursor-pointer focus-visible:outline-white"
                  >
                    {subBusy ? t('footer.newsletter.submitting') : t('footer.newsletter.submit')}
                  </button>
                </div>
                {subError && (
                  <p id="footer-newsletter-error" role="alert" className="text-xs text-[#FCA5A5]">
                    {subError}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Links Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-14 border-b border-white/12">
          <div className="lg:col-span-4 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3 font-display text-2xl font-semibold tracking-tight text-white">
              {settings.logoUrl && isSafeHttpOrRelativeUrl(settings.logoUrl) && (
                <img
                  src={resolveAssetUrl(settings.logoUrl)}
                  alt={settings.companyName}
                  className="h-9 w-auto object-contain bg-white/95 p-1"
                />
              )}
              <span>{settings.companyName}</span>
            </Link>
            <p className="text-sm text-[#F5F2EC]/75 leading-relaxed max-w-sm">
              {settings.tagline}
            </p>
            <div className="text-xs text-[#F5F2EC]/65 space-y-1 pt-1">
              <p>{settings.address}</p>
              <p>{t('footer.contact.emailLabel', { value: settings.email })}</p>
              <p>
                {t('footer.contact.phoneWhatsapp', {
                  phone: settings.phone,
                  whatsapp: settings.whatsapp,
                })}
              </p>
              <p>{settings.officeHours}</p>
            </div>

            <div className="flex items-center flex-wrap gap-2.5 pt-2" aria-label={t('footer.ariaSocial')}>
              {(!settings.socialInstagram || isSafeHttpOrRelativeUrl(settings.socialInstagram)) && (
                <a href={settings.socialInstagram || 'https://instagram.com'} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.instagram')} className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 border border-white/20 text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  <Instagram className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
              {(!settings.socialFacebook || isSafeHttpOrRelativeUrl(settings.socialFacebook)) && (
                <a href={settings.socialFacebook || 'https://facebook.com'} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.facebook')} className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 border border-white/20 text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  <Facebook className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
              {(!settings.socialYoutube || isSafeHttpOrRelativeUrl(settings.socialYoutube)) && (
                <a href={settings.socialYoutube || 'https://youtube.com'} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.youtube')} className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 border border-white/20 text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  <Youtube className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
              {(!settings.socialTiktok || isSafeHttpOrRelativeUrl(settings.socialTiktok)) && (
                <a href={settings.socialTiktok || 'https://www.tiktok.com'} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.tiktok')} className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 border border-white/20 text-[11px] font-medium whitespace-nowrap text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  {t('footer.social.tiktok')}
                </a>
              )}
              {(() => {
                const waUrl = buildWhatsAppUrl(settings.whatsapp, `Namaste ${settings.companyName}, I would like help planning a trip to Nepal.`);
                if (!waUrl) return null;
                return (
                  <a href={waUrl} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.whatsapp')} className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 border border-white/20 text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  </a>
                );
              })()}
              {settings.socialLinkedin && isSafeHttpOrRelativeUrl(settings.socialLinkedin) && (
                <a href={settings.socialLinkedin} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.linkedin')} className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 border border-white/20 text-[11px] font-medium whitespace-nowrap text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  {t('footer.social.linkedin')}
                </a>
              )}
              {settings.socialTripadvisor && isSafeHttpOrRelativeUrl(settings.socialTripadvisor) && (
                <a href={settings.socialTripadvisor} target="_blank" rel="noopener noreferrer" aria-label={t('footer.social.tripadvisor')} className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 border border-white/20 text-[11px] font-medium whitespace-nowrap text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                  {t('footer.social.tripadvisor')}
                </a>
              )}
              <Link to="/contact" aria-label={t('footer.social.website')} className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-2 border border-white/20 text-[#F5F2EC]/80 hover:text-white hover:border-white/50 transition-colors focus-visible:outline-white">
                <Globe className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="pt-2 flex flex-wrap gap-3">
              <select
                aria-label={t('footer.ariaCurrency')}
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="bg-[#1A3C2F] text-[#F5F2EC] border border-white/20 px-3 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-white"
              >
                {CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {/* Language switcher stays hidden until additional locale files are registered */}
              {languageSwitcherEnabled && (
                <select
                  aria-label={t('footer.ariaLanguage')}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                  className="bg-[#1A3C2F] text-[#F5F2EC] border border-white/20 px-3 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-white"
                >
                  {availableLocales.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.nativeLabel}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-white">{t('footer.columns.categories')}</h3>
            <ul className="space-y-2 text-sm text-[#F5F2EC]/75">
              <li><Link to="/tour-packages" className="hover:text-white transition-colors">{t('footer.links.nepalTours')}</Link></li>
              <li><Link to="/trekking" className="hover:text-white transition-colors">{t('footer.links.trekking')}</Link></li>
              <li><Link to="/adventure" className="hover:text-white transition-colors">{t('footer.links.adventure')}</Link></li>
              <li><Link to="/wildlife-safari" className="hover:text-white transition-colors">{t('footer.links.wildlife')}</Link></li>
              <li><Link to="/pilgrimage-tours" className="hover:text-white transition-colors">{t('footer.links.pilgrimage')}</Link></li>
              <li><Link to="/international-tours" className="hover:text-white transition-colors">{t('footer.links.international')}</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-white">{t('footer.columns.quickLinks')}</h3>
            <ul className="space-y-2 text-sm text-[#F5F2EC]/75">
              <li><Link to="/destinations" className="hover:text-white transition-colors">{t('footer.links.destinations')}</Link></li>
              <li><Link to="/custom-trip" className="hover:text-white transition-colors">{t('footer.links.customTrip')}</Link></li>
              <li><Link to="/booking" className="hover:text-white transition-colors">{t('footer.links.booking')}</Link></li>
              <li><Link to="/travel-guide" className="hover:text-white transition-colors">{t('footer.links.travelGuide')}</Link></li>
              <li><Link to="/blog" className="hover:text-white transition-colors">{t('footer.links.blog')}</Link></li>
              <li><Link to="/gallery" className="hover:text-white transition-colors">{t('footer.links.gallery')}</Link></li>
              <li><Link to="/videos" className="hover:text-white transition-colors">{t('footer.links.videos')}</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-white">{t('footer.columns.company')}</h3>
            <ul className="space-y-2 text-sm text-[#F5F2EC]/75">
              <li><Link to="/about" className="hover:text-white transition-colors">{t('footer.links.about')}</Link></li>
              <li><Link to="/team" className="hover:text-white transition-colors">{t('footer.links.team')}</Link></li>
              <li><Link to="/services" className="hover:text-white transition-colors">{t('footer.links.services')}</Link></li>
              <li><Link to="/reviews" className="hover:text-white transition-colors">{t('footer.links.reviews')}</Link></li>
              <li><Link to="/faqs" className="hover:text-white transition-colors">{t('footer.links.faqs')}</Link></li>
              <li><Link to="/contact" className="hover:text-white transition-colors">{t('footer.links.contact')}</Link></li>
              <li>
                <Link to="/admin" className="hover:text-white transition-colors">
                  {isAdmin ? t('common.openAdminDashboard') : t('common.adminSignIn')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-white">{t('footer.columns.legal')}</h3>
            <ul className="space-y-2 text-sm text-[#F5F2EC]/75">
              <li><Link to="/privacy-policy" className="hover:text-white transition-colors">{t('footer.links.privacy')}</Link></li>
              <li><Link to="/terms-and-conditions" className="hover:text-white transition-colors">{t('footer.links.terms')}</Link></li>
              <li><Link to="/cancellation-policy" className="hover:text-white transition-colors">{t('footer.links.cancellation')}</Link></li>
            </ul>
            <div className="pt-3 text-xs text-[#F5F2EC]/55 space-y-1">
              <p>{settings.registrationNote}</p>
              <p>{settings.licenseNote}</p>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#F5F2EC]/60">
          <p>{settings.footerNote || t('footer.copyright', { year: new Date().getFullYear(), companyName: settings.companyName })}</p>
          <p>{t('footer.pricingDisclaimer')}</p>
        </div>
      </div>
    </footer>
  );
}
