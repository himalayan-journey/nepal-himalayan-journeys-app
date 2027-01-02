import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';
import { InquiryForm } from '../components/InquiryForm';
import { PageHeader } from '../components/ui/PublicUi';

export function CustomTripPage() {
  const { settings, t } = useApp();
  usePageSeo({
    title: t('meta.customTrip.title'),
    description: t('meta.customTrip.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-5xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <PageHeader
        eyebrow={t('customTrip.eyebrow')}
        title={t('customTrip.title')}
        description={t('customTrip.subtitle')}
        maxWidthClass="max-w-2xl"
      />

      <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 sm:p-10">
        <InquiryForm mode="custom_trip" />
      </div>
    </main>
  );
}

export function BookingInquiryPage() {
  const { settings, masterRepo, t } = useApp();
  const [searchParams] = useSearchParams();
  const rawPackage = searchParams.get('package') ?? '';
  const packageId = searchParams.get('packageId') ?? '';
  const packageCode = searchParams.get('packageCode') ?? '';
  const resolvedPkg = masterRepo.resolvePackage({
    id: packageId || undefined,
    code: packageCode || undefined,
    title: rawPackage || undefined,
  });
  const preselectedPackage = resolvedPkg?.title ?? rawPackage;

  usePageSeo({
    title: t('meta.booking.title'),
    description: t('meta.booking.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-5xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <PageHeader
        eyebrow={t('booking.eyebrow')}
        title={t('booking.title')}
        description={t('booking.subtitle')}
        maxWidthClass="max-w-2xl"
      />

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
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-14">
      <section className="lg:col-span-5 space-y-8">
        <PageHeader
          eyebrow={t('contact.eyebrow')}
          title={t('contact.title')}
          description={t('contact.subtitle')}
          maxWidthClass="max-w-xl"
        />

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
              <a
                href={`mailto:${settings.email}`}
                className="text-[#5A625D] hover:text-[#1A3C2F] underline underline-offset-4 mt-0.5 inline-block"
              >
                {settings.email}
              </a>
            </div>
          </div>
          <div className="flex gap-3">
            <Phone className="w-5 h-5 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-[#1C201E]">{t('contact.telephone')}</h2>
              <a
                href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}
                className="text-[#5A625D] hover:text-[#1A3C2F] underline underline-offset-4 mt-0.5 inline-block tabular-nums"
              >
                {settings.phone}
              </a>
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
