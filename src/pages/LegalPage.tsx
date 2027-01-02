import React from 'react';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';

interface PolicyTemplateProps {
  title: string;
  description: string;
  sections: { heading: string; body: string }[];
}

function PolicyLayout({ title, description, sections }: PolicyTemplateProps) {
  const { settings, t } = useApp();
  usePageSeo({
    title,
    description,
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-3xl mx-auto px-6 sm:px-8 py-14 space-y-8">
      <div>
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('legal.eyebrow')}</p>
        <h1 className="font-display text-4xl text-[#1A3C2F] tracking-tight mb-3">{title}</h1>
        <p className="text-sm text-[#5A625D] leading-relaxed">
          {t('legal.notice', { companyName: settings.companyName })}
        </p>
      </div>
      <div className="space-y-6 border-t border-[#1C201E]/10 pt-8">
        {sections.map((s) => (
          <section key={s.heading} className="space-y-2">
            <h2 className="font-display text-2xl text-[#1A3C2F]">{s.heading}</h2>
            <p className="text-sm sm:text-base text-[#1C201E]/85 leading-relaxed">{s.body}</p>
          </section>
        ))}
      </div>
    </main>
  );
}

export function PrivacyPolicyPage() {
  const { t } = useApp();
  return (
    <PolicyLayout
      title={t('legal.privacy.title')}
      description={t('meta.privacy.description')}
      sections={[
        { heading: t('legal.privacy.s1Title'), body: t('legal.privacy.s1Body') },
        { heading: t('legal.privacy.s2Title'), body: t('legal.privacy.s2Body') },
        { heading: t('legal.privacy.s3Title'), body: t('legal.privacy.s3Body') },
      ]}
    />
  );
}

export function TermsPage() {
  const { t } = useApp();
  return (
    <PolicyLayout
      title={t('legal.terms.title')}
      description={t('meta.terms.description')}
      sections={[
        { heading: t('legal.terms.s1Title'), body: t('legal.terms.s1Body') },
        { heading: t('legal.terms.s2Title'), body: t('legal.terms.s2Body') },
        { heading: t('legal.terms.s3Title'), body: t('legal.terms.s3Body') },
      ]}
    />
  );
}

export function CancellationPolicyPage() {
  const { t } = useApp();
  return (
    <PolicyLayout
      title={t('legal.cancellation.title')}
      description={t('meta.cancellation.description')}
      sections={[
        { heading: t('legal.cancellation.s1Title'), body: t('legal.cancellation.s1Body') },
        { heading: t('legal.cancellation.s2Title'), body: t('legal.cancellation.s2Body') },
        { heading: t('legal.cancellation.s3Title'), body: t('legal.cancellation.s3Body') },
      ]}
    />
  );
}
