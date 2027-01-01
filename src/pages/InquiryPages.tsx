import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';
import { InquiryForm } from '../components/InquiryForm';

export function CustomTripPage() {
  const { settings, t } = useApp();
  usePageSeo({
    title: t('meta.customTrip.title'),
    description: t('meta.customTrip.description'),
    brandName: settings.companyName,
  });

  return (
    <main className="max-w-5xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('customTrip.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('customTrip.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('customTrip.subtitle')}</p>
      </div>

      <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 sm:p-10">
        <InquiryForm mode="custom_trip" />
      </div>
    </main>
  );
}

export function BookingInquiryPage() {
  const { settings, t } = useApp();
  const [searchParams] = useSearchParams();
  const preselectedPackage = searchParams.get('package') ?? '';

  usePageSeo({
    title: t('meta.booking.title'),
    description: t('meta.booking.description'),
    brandName: settings.companyName,
  });

  return (
    <main className="max-w-5xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('booking.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('booking.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('booking.subtitle')}</p>
      </div>

      <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 sm:p-10">
        <InquiryForm mode="booking" defaultPackageTitle={preselectedPackage} />
      </div>
    </main>
  );
}

export function ContactPage() {
  const { settings, t } = useApp();
  usePageSeo({
    title: t('meta.contact.title'),
    description: t('meta.contact.description'),
    brandName: settings.companyName,
  });

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-14">
      <section className="lg:col-span-5 space-y-8">
        <div>
          <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('contact.eyebrow')}</p>
          <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
            {t('contact.title')}
          </h1>
          <p className="text-base text-[#5A625D] leading-relaxed">{t('contact.subtitle')}</p>
        </div>

        <div className="space-y-5 text-sm">
          <div className="flex gap-3">
            <MapPin className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.officeAddress')}</h2>
              <p className="text-[#5A625D] mt-0.5">{settings.address}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Mail className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.email')}</h2>
              <p className="text-[#5A625D] mt-0.5">{settings.email}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Phone className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.telephone')}</h2>
              <p className="text-[#5A625D] mt-0.5">{settings.phone}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <MessageCircle className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.whatsapp')}</h2>
              <p className="text-[#5A625D] mt-0.5">{settings.whatsapp}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Clock className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.officeHours')}</h2>
              <p className="text-[#5A625D] mt-0.5">{settings.officeHours}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lg:col-span-7 bg-[#F5F2EC] border border-[#1C201E]/10 p-6 sm:p-10">
        <h2 className="font-display text-2xl text-[#1A3C2F] mb-5">{t('contact.sendMessage')}</h2>
        <InquiryForm mode="contact" />
      </section>
    </main>
  );
}
