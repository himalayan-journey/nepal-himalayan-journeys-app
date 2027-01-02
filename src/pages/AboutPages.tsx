import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { usePageSeo } from '../lib/seo';
import { SafeImage } from '../components/SafeImage';

export function AboutPage() {
  const { settings, t } = useApp();
  usePageSeo({
    title: t('meta.about.title'),
    description: t('meta.about.description', { companyName: settings.companyName }),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-16">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs text-[#1E4D6B] font-medium">
            {t('about.eyebrow', { companyName: settings.companyName })}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight">
            {t('about.title')}
          </h1>
          <p className="text-base text-[#5A625D] leading-relaxed">
            {t('about.body', { companyName: settings.companyName })}
          </p>
          <p className="text-sm text-[#5A625D] leading-relaxed">{t('about.notice')}</p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to="/team"
              className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors text-center"
            >
              {t('about.meetTeam')}
            </Link>
            <Link
              to="/services"
              className="px-5 py-2.5 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] transition-colors text-center"
            >
              {t('about.exploreServices')}
            </Link>
          </div>
        </div>
        <div className="lg:col-span-6 aspect-[4/3] bg-[#EAE4D9] overflow-hidden">
          <SafeImage
            src={IMAGES.annapurna}
            alt={t('about.imageAlt')}
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-12 border-t border-[#1C201E]/10">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
            {t('about.pillars.acclimatizationTitle')}
          </h2>
          <p className="text-sm text-[#5A625D] leading-relaxed">
            {t('about.pillars.acclimatizationBody')}
          </p>
        </div>
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
            {t('about.pillars.quotationsTitle')}
          </h2>
          <p className="text-sm text-[#5A625D] leading-relaxed">
            {t('about.pillars.quotationsBody')}
          </p>
        </div>
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F] mb-2">
            {t('about.pillars.stewardshipTitle')}
          </h2>
          <p className="text-sm text-[#5A625D] leading-relaxed">
            {t('about.pillars.stewardshipBody')}
          </p>
        </div>
      </section>
    </main>
  );
}

export function TeamPage() {
  const { teamMembers, settings, t } = useApp();
  usePageSeo({
    title: t('meta.team.title'),
    description: t('meta.team.description', { companyName: settings.companyName }),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-12">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('team.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('team.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('team.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
        {teamMembers.map((member) => (
          <article key={member.id} className="bg-white border border-[#1C201E]/10 p-7 space-y-3">
            <div className="w-12 h-12 bg-[#1A3C2F] text-[#F5F2EC] flex items-center justify-center font-display text-lg mb-4">
              {member.name.replace('[', '').slice(0, 1).toUpperCase() || 'T'}
            </div>
            <h2 className="font-display text-2xl text-[#1C201E]">{member.name}</h2>
            <p className="text-xs text-[#1E4D6B] font-medium">{member.role}</p>
            {member.specialty && (
              <p className="text-xs text-[#5A625D]">{t('team.focus', { value: member.specialty })}</p>
            )}
            {member.languages && (
              <p className="text-xs text-[#5A625D]">{t('team.languages', { value: member.languages })}</p>
            )}
            <p className="text-sm text-[#5A625D] leading-relaxed pt-2 border-t border-[#1C201E]/8">
              {member.bio}
            </p>
          </article>
        ))}
      </div>
    </main>
  );
}

export function ServicesPage() {
  const { settings, t } = useApp();
  usePageSeo({
    title: t('meta.services.title'),
    description: t('meta.services.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  const serviceKeys = [
    { num: '01.', key: 'trekking', link: '/trekking' },
    { num: '02.', key: 'tours', link: '/tour-packages' },
    { num: '03.', key: 'wildlife', link: '/wildlife-safari' },
    { num: '04.', key: 'pilgrimage', link: '/pilgrimage-tours' },
    { num: '05.', key: 'adventure', link: '/adventure' },
    { num: '06.', key: 'custom', link: '/custom-trip' },
  ] as const;

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-12">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('services.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('services.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('services.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
        {serviceKeys.map((s) => (
          <div key={s.key} className="bg-[#F5F2EC] border border-[#1C201E]/8 p-8 flex flex-col">
            <span className="text-xs font-medium text-[#1E4D6B] mb-2">{s.num}</span>
            <h2 className="font-display text-2xl text-[#1A3C2F] mb-3">
              {t(`services.items.${s.key}.title`)}
            </h2>
            <p className="text-sm text-[#5A625D] leading-relaxed mb-6 flex-1">
              {t(`services.items.${s.key}.body`)}
            </p>
            <Link to={s.link} className="text-sm font-medium text-[#1A3C2F] underline underline-offset-4">
              {t(`services.items.${s.key}.cta`)}
            </Link>
          </div>
        ))}
      </div>
    </main>
  );
}
