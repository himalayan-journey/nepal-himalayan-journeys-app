import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';

export function FaqsPage() {
  const { faqs, settings, t } = useApp();
  const [openId, setOpenId] = useState<string | null>(faqs[0]?.id ?? null);

  usePageSeo({
    title: t('meta.faqs.title'),
    description: t('meta.faqs.description'),
    brandName: settings.companyName,
  });

  return (
    <main className="max-w-4xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div>
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('faqs.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('faqs.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('faqs.subtitle')}</p>
      </div>

      <div className="border-t border-[#1C201E]/12 divide-y divide-[#1C201E]/12">
        {faqs.map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div key={faq.id} className="py-5">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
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
                <p className="mt-3 text-sm sm:text-base text-[#5A625D] leading-relaxed">{faq.answer}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-[#F5F2EC] p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#1C201E]">{t('faqs.ctaPrompt')}</p>
        <Link
          to="/contact"
          className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] shrink-0 text-center"
        >
          {t('faqs.ctaButton')}
        </Link>
      </div>
    </main>
  );
}
