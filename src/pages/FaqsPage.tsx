import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { buildFaqPageJsonLd, usePageSeo } from '../lib/seo';
import { PageHeader } from '../components/ui/PublicUi';

export function FaqsPage() {
  const { faqs, settings, t } = useApp();
  const [openId, setOpenId] = useState<string | null>(faqs[0]?.id ?? null);

  const faqJsonLd = useMemo(() => buildFaqPageJsonLd(faqs), [faqs]);

  usePageSeo({
    title: t('meta.faqs.title'),
    description: t('meta.faqs.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
    jsonLd: faqJsonLd,
  });

  return (
    <main className="max-w-4xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <PageHeader
        eyebrow={t('faqs.eyebrow')}
        title={t('faqs.title')}
        description={t('faqs.subtitle')}
      />

      <div className="border-t border-[#1C201E]/12 divide-y divide-[#1C201E]/12">
        {faqs.map((faq) => {
          const isOpen = openId === faq.id;
          const panelId = `faq-panel-${faq.id}`;
          return (
            <div key={faq.id} className="py-5">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full min-h-[44px] flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <div>
                  <span className="text-xs text-[#1E4D6B] font-medium">{faq.category}</span>
                  <h2 className="text-lg font-semibold text-[#1C201E] mt-0.5">{faq.question}</h2>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#5A625D] shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {isOpen && (
                <p id={panelId} className="mt-3 text-sm sm:text-base text-[#5A625D] leading-relaxed">
                  {faq.answer}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#1C201E]">{t('faqs.ctaPrompt')}</p>
        <Link to="/contact" className="nhj-btn-primary shrink-0">
          {t('faqs.ctaButton')}
        </Link>
      </div>
    </main>
  );
}
