import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Download, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import { db } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { generateReferenceCode, isValidEmail, sanitizeString } from '../lib/firestoreValidation';
import { trackConversion } from '../lib/analytics';
import {
  buildWhatsAppUrl,
  exportBookingToPdf,
  triggerInquiryCostDetailEmailHook,
} from '../lib/bookingUtils';
import {
  buildBookingFingerprint,
  deriveBookingPriceStatus,
  isDuplicateBookingFingerprint,
  validateBookingDates,
} from '../lib/financeCalculations';
import { InquiryRecord, InquiryType, TourFormatChoice } from '../types';

interface InquiryFormProps {
  mode: InquiryType;
  defaultPackageTitle?: string;
}

const INTEREST_KEYS = [
  'trekking',
  'cultural',
  'wildlife',
  'pilgrimage',
  'adventure',
  'family',
  'photography',
] as const;

const DURATION_KEYS = ['short', 'medium', 'long', 'extended'] as const;
const BUDGET_KEYS = ['flexible', 'economy', 'standard', 'premium'] as const;
const STYLE_KEYS = ['cultural', 'trekking', 'family', 'luxury', 'adventure', 'pilgrimage', 'wildlife'] as const;
const ACC_KEYS = ['flexible', 'teahouse', 'boutique', 'luxury'] as const;
const TRANSPORT_KEYS = ['flexible', 'privateVehicle', 'touristCoach', 'domesticFlight'] as const;

const COOLDOWN_KEY = 'nhj_last_inquiry_ts';
const RECENT_FINGERPRINTS_KEY = 'nhj_recent_inquiry_fingerprints';
const COOLDOWN_MS = 20_000;

function generateChallenge(): { a: number; b: number } {
  return {
    a: 2 + Math.floor(Math.random() * 7),
    b: 2 + Math.floor(Math.random() * 7),
  };
}

const COMMON_COUNTRIES = [
  'Nepal',
  'India',
  'United States',
  'United Kingdom',
  'Australia',
  'Canada',
  'Germany',
  'France',
  'Netherlands',
  'Switzerland',
  'Italy',
  'Spain',
  'Japan',
  'China',
  'South Korea',
  'Singapore',
  'Thailand',
  'UAE',
] as const;

export function InquiryForm({ mode, defaultPackageTitle = '' }: InquiryFormProps) {
  const { settings, packages, masterRepo, t } = useApp();

  // Shared customer details
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [countrySelect, setCountrySelect] = useState('Nepal');
  const [customCountry, setCustomCountry] = useState('');

  // Booking fields
  const [packageTitle, setPackageTitle] = useState(defaultPackageTitle);
  const [travelDate, setTravelDate] = useState('');
  const [altTravelDate, setAltTravelDate] = useState('');
  const [adultsCount, setAdultsCount] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
  const [tourFormat, setTourFormat] = useState<TourFormatChoice>('private');

  const todayIso = new Date().toISOString().slice(0, 10);

  // Custom trip fields
  const [preferredDestination, setPreferredDestination] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [travelersCount, setTravelersCount] = useState(2);
  const [durationPreference, setDurationPreference] = useState(() => t('forms.durationOptions.medium'));
  const [budgetRange, setBudgetRange] = useState(() => t('forms.budgetOptions.flexible'));
  const [travelStyle, setTravelStyle] = useState(() => t('forms.travelStyles.cultural'));
  const [interests, setInterests] = useState<string[]>(['cultural']);
  const [transportPref, setTransportPref] = useState(() => t('forms.transportOptions.flexible'));

  // Shared trip preferences & message
  const [accommodationPref, setAccommodationPref] = useState(() => t('forms.accommodationOptions.flexible'));
  const [specialRequirements, setSpecialRequirements] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  // Spam protection
  const [honeypot, setHoneypot] = useState('');
  const [challenge, setChallenge] = useState<{ a: number; b: number }>(() => generateChallenge());
  const [challengeInput, setChallengeInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<InquiryRecord | null>(null);
  const [costRequestSubmitting, setCostRequestSubmitting] = useState(false);
  const [costRequestError, setCostRequestError] = useState('');

  useEffect(() => {
    if (defaultPackageTitle) setPackageTitle(defaultPackageTitle);
  }, [defaultPackageTitle]);

  const totalBookingTravelers = Math.max(1, (Number(adultsCount) || 0) + (Number(childrenCount) || 0));
  const hasPreselectedPackage = Boolean(defaultPackageTitle && defaultPackageTitle.trim());

  const selectedPackage = useMemo(
    () => (packageTitle ? masterRepo.resolvePackage({ title: packageTitle }) : undefined),
    [packageTitle, masterRepo],
  );

  const toggleInterest = (key: string) => {
    setInterests((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key].slice(0, 15),
    );
  };

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPhone('');
    setWhatsapp('');
    setCountrySelect('Nepal');
    setCustomCountry('');
    setTravelDate('');
    setAltTravelDate('');
    setTravelEndDate('');
    setAdultsCount(2);
    setChildrenCount(0);
    setSpecialRequirements('');
    setPreferredDestination('');
    setSubject('');
    setMessage('');
    setChallengeInput('');
    setChallenge(generateChallenge());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setErrorMsg('');

    // Honeypot silent drop for bots
    if (honeypot.trim().length > 0) {
      return;
    }

    // Cooldown spam check
    const lastTs = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    const elapsed = Date.now() - lastTs;
    if (lastTs > 0 && elapsed < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      setErrorMsg(t('forms.validation.cooldown', { seconds: waitSec }));
      return;
    }

    if (fullName.trim().length < 2) {
      setErrorMsg(t('forms.validation.fullName'));
      return;
    }
    if (!isValidEmail(email)) {
      setErrorMsg(t('forms.validation.email'));
      return;
    }
    const isPlausiblePhone = (val: string) => {
      const clean = val.trim();
      return /^[\d+\s().-]{6,30}$/.test(clean) && clean.replace(/[^\d]/g, '').length >= 6;
    };
    if (phone.trim().length > 0 && !isPlausiblePhone(phone)) {
      setErrorMsg(t('forms.validation.phone'));
      return;
    }
    if (whatsapp.trim().length > 0 && !isPlausiblePhone(whatsapp)) {
      setErrorMsg(t('forms.validation.whatsapp'));
      return;
    }
    const dateCheck = validateBookingDates({
      travelDate,
      altTravelDate,
      travelEndDate: mode === 'custom_trip' ? travelEndDate : undefined,
      todayIso,
    });
    if (!dateCheck.valid) {
      setErrorMsg(dateCheck.errors[0]);
      return;
    }
    if (mode === 'booking' && (Number(adultsCount) || 0) < 1) {
      setErrorMsg(t('forms.validation.adults'));
      return;
    }
    if (Number(challengeInput.trim()) !== challenge.a + challenge.b) {
      setErrorMsg(t('forms.validation.humanCheck'));
      return;
    }

    // Duplicate submission fingerprint check (same email + package + travel date within 5 minutes)
    const matchedForCheck = mode === 'booking' ? masterRepo.resolvePackage({ title: packageTitle }) : undefined;
    const fingerprint = buildBookingFingerprint({
      mode,
      email,
      packageRef: matchedForCheck?.id || packageTitle || preferredDestination || subject || 'general',
      travelDate,
    });
    let recentFingerprints: Array<{ fingerprint: string; ts: number }> = [];
    try {
      const raw = localStorage.getItem(RECENT_FINGERPRINTS_KEY);
      if (raw) recentFingerprints = JSON.parse(raw);
    } catch {
      recentFingerprints = [];
    }
    if (isDuplicateBookingFingerprint(recentFingerprints, fingerprint)) {
      setErrorMsg(t('forms.validation.duplicateRecent'));
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    const referenceCode = generateReferenceCode(
      mode === 'booking' ? 'BKQ' : mode === 'custom_trip' ? 'CTP' : 'CNT',
    );
    const docId = `inq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const effectiveCountry = countrySelect === 'Other' ? customCountry : countrySelect;

    const payload: Record<string, unknown> = {
      inquiryType: mode,
      fullName: sanitizeString(fullName, 120),
      email: sanitizeString(email, 160),
      phone: sanitizeString(phone, 60),
      whatsapp: sanitizeString(whatsapp, 60),
      country: sanitizeString(effectiveCountry, 80),
      message: sanitizeString(message, 3000),
      status: 'new_inquiry',
      referenceCode,
      createdAt: serverTimestamp(),
    };

    if (mode === 'booking') {
      const matchedPkg = masterRepo.resolvePackage({ title: packageTitle });
      const approved = masterRepo.getApprovedPricingForBooking(matchedPkg);
      if (matchedPkg) {
        payload.packageId = sanitizeString(matchedPkg.id, 128);
        if (matchedPkg.packageCode) {
          payload.packageCode = sanitizeString(matchedPkg.packageCode, 40);
        }
        payload.packageSlug = sanitizeString(matchedPkg.slug, 120);
        if (Number.isFinite(matchedPkg.durationDays) && matchedPkg.durationDays > 0) {
          payload.packageDurationDays = matchedPkg.durationDays;
        }
      }
      payload.packageTitle = sanitizeString(
        matchedPkg?.title || packageTitle || t('forms.defaultPackageTitle'),
        160,
      );
      if (approved.hasApprovedPrice && approved.unitPrice > 0) {
        payload.approvedUnitPrice = approved.unitPrice;
        payload.approvedPriceCurrency = approved.currency;
      }
      payload.priceVerifiedSnapshot = Boolean(matchedPkg?.priceVerified);
      payload.priceStatus = deriveBookingPriceStatus({
        approvedUnitPrice: approved.hasApprovedPrice ? approved.unitPrice : undefined,
      });
      payload.travelDate = sanitizeString(travelDate, 40);
      payload.altTravelDate = sanitizeString(altTravelDate, 40);
      payload.adultsCount = Math.max(1, Math.min(50, Number(adultsCount) || 1));
      payload.childrenCount = Math.max(0, Math.min(30, Number(childrenCount) || 0));
      payload.travelersCount = Math.max(1, Math.min(80, totalBookingTravelers));
      payload.tourFormat = tourFormat;
      payload.accommodationPref = sanitizeString(accommodationPref, 120);
      payload.specialRequirements = sanitizeString(specialRequirements, 1500);
    } else if (mode === 'custom_trip') {
      payload.preferredDestination = sanitizeString(preferredDestination, 160);
      payload.travelDate = sanitizeString(travelDate, 40);
      payload.travelEndDate = sanitizeString(travelEndDate, 40);
      payload.travelersCount = Math.max(1, Math.min(80, Number(travelersCount) || 1));
      payload.durationPreference = sanitizeString(durationPreference, 80);
      payload.budgetRange = sanitizeString(budgetRange, 100);
      payload.travelStyle = sanitizeString(travelStyle, 100);
      payload.interests = interests.map((k) => t(`forms.interests.${k}`)).slice(0, 15);
      payload.accommodationPref = sanitizeString(accommodationPref, 120);
      payload.transportPref = sanitizeString(transportPref, 120);
      payload.specialRequirements = sanitizeString(specialRequirements, 1500);
      payload.priceStatus = 'on_request';
    } else {
      payload.subject = sanitizeString(subject || t('forms.defaultSubject'), 160);
    }

    try {
      await setDoc(doc(db, 'inquiries', docId), payload);
      const now = Date.now();
      localStorage.setItem(COOLDOWN_KEY, String(now));
      const trimmedRecent = recentFingerprints
        .filter((item) => now - item.ts < 5 * 60 * 1000)
        .slice(-10);
      trimmedRecent.push({ fingerprint, ts: now });
      localStorage.setItem(RECENT_FINGERPRINTS_KEY, JSON.stringify(trimmedRecent));

      trackConversion('inquiry_submit', {
        inquiry_type: mode,
        reference_code: referenceCode,
      });
      const createdRecord: InquiryRecord = {
        id: docId,
        costDetailRequested: false,
        ...(payload as Omit<InquiryRecord, 'id' | 'createdAt'>),
      };
      await triggerInquiryCostDetailEmailHook(createdRecord, settings, {
        costDetailRequested: false,
      });
      setCostRequestError('');
      setSubmittedRecord(createdRecord);
      resetForm();
    } catch (err) {
      console.error('Inquiry submission failed:', err);
      setErrorMsg(t('forms.validation.submitFailed'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRequestCostDetails = async () => {
    if (!submittedRecord || submittedRecord.costDetailRequested || costRequestSubmitting) return;
    setCostRequestSubmitting(true);
    setCostRequestError('');
    try {
      await updateDoc(doc(db, 'inquiries', submittedRecord.id), {
        costDetailRequested: true,
        status: 'cost_requested',
        updatedAt: serverTimestamp(),
      });
      const updatedRecord: InquiryRecord = {
        ...submittedRecord,
        costDetailRequested: true,
        status: 'cost_requested',
      };
      await triggerInquiryCostDetailEmailHook(updatedRecord, settings, {
        costDetailRequested: true,
      });
      setSubmittedRecord(updatedRecord);
    } catch (err) {
      console.error('Request cost details update failed:', err);
      setCostRequestError(
        t('forms.receipt.costRequestFailed', { ref: submittedRecord.referenceCode }),
      );
    } finally {
      setCostRequestSubmitting(false);
    }
  };

  const deskWhatsAppUrl = buildWhatsAppUrl(
    settings.whatsapp,
    submittedRecord
      ? `Namaste ${settings.companyName}, my inquiry reference is ${submittedRecord.referenceCode} for ${submittedRecord.packageTitle || submittedRecord.preferredDestination || 'Nepal travel'}.`
      : `Namaste ${settings.companyName}, I would like to inquire about planning a trip to Nepal.`,
  );

  if (submittedRecord) {
    const activeStatusLabel = submittedRecord.costDetailRequested
      ? t('forms.receipt.statusCostRequested')
      : t('forms.receipt.statusValue');

    return (
      <div className="bg-[#F5F2EC] border border-[#1A3C2F]/25 p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="font-display text-2xl text-[#1A3C2F]">{t('forms.receipt.title')}</h3>
            <p className="text-sm text-[#1C201E] tabular-nums">
              {t('forms.receipt.refLabel')} <strong>{submittedRecord.referenceCode}</strong>
              <span className="mx-2 text-[#5A625D]" aria-hidden="true">·</span>
              {t('forms.receipt.statusLabel')}{' '}
              <strong className="text-[#1E4D6B]">{activeStatusLabel}</strong>
            </p>
          </div>
        </div>

        <p className="text-sm text-[#5A625D] leading-relaxed">
          {t('forms.receipt.bodyLead', { companyName: settings.companyName })}{' '}
          <strong className="text-[#1C201E]">{t('forms.receipt.bodyStrong')}</strong>{' '}
          {t('forms.receipt.bodyTail')}
        </p>

        {submittedRecord.costDetailRequested ? (
          <div className="bg-white border border-[#1A3C2F]/30 p-4 text-xs text-[#1A3C2F] space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('forms.receipt.costRequestConfirmedTitle')}
            </p>
            <p className="text-[#1C201E] leading-relaxed">
              {t('forms.receipt.costRequestConfirmedBody', { ref: submittedRecord.referenceCode })}
            </p>
          </div>
        ) : null}

        {costRequestError ? (
          <div
            role="alert"
            className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] px-4 py-3 text-xs leading-relaxed"
          >
            {costRequestError}
          </div>
        ) : null}

        <div className="bg-white border border-[#1C201E]/10 p-4 text-xs text-[#5A625D] space-y-1">
          <p className="font-semibold text-[#1A3C2F]">{t('forms.receipt.workflowTitle')}</p>
          <p className="leading-relaxed">{t('forms.receipt.workflowSteps')}</p>
        </div>

        <div className="bg-white border border-[#1A3C2F]/18 p-4 text-xs text-[#5A625D] space-y-1">
          <p className="font-semibold text-[#1A3C2F] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            {t('forms.paymentNotice.heading')}
          </p>
          <p className="leading-relaxed">{t('forms.paymentNotice.body')}</p>
          <p className="text-[#1C201E]">
            <strong>{t('forms.paymentNotice.activeMethodsLabel')}</strong>{' '}
            {t('forms.paymentNotice.bankTransferOnly')}
          </p>
          <p>{t('forms.paymentNotice.pendingGateways')}</p>
        </div>

        <div className="pt-2 flex flex-wrap gap-3">
          {!submittedRecord.costDetailRequested && (
            <button
              type="button"
              onClick={() => {
                void handleRequestCostDetails();
              }}
              disabled={costRequestSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1E4D6B] text-white hover:bg-[#163B52] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              {costRequestSubmitting
                ? t('forms.receipt.costRequestSending')
                : t('forms.receipt.costRequestButton')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void exportBookingToPdf(submittedRecord, settings, activeStatusLabel, false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] bg-white hover:bg-[#FAF8F4] cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            {t('forms.receipt.downloadSummary')}
          </button>
          {deskWhatsAppUrl && (
            <a
              href={deskWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#FAF8F4]"
            >
              <MessageCircle className="w-4 h-4 text-[#1A3C2F] shrink-0" aria-hidden="true" />
              {t('forms.receipt.whatsappCta')}
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              setCostRequestError('');
              setSubmittedRecord(null);
            }}
            className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors cursor-pointer"
          >
            {t('forms.receipt.another')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {errorMsg && (
        <div
          role="alert"
          aria-live="assertive"
          className="bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] px-4 py-3 text-sm"
        >
          {errorMsg}
        </div>
      )}

      {/* Honeypot field hidden from human visitors */}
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

      {/* Contact Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.fullName')}</span>
          <input
            type="text"
            required
            maxLength={120}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t('forms.placeholders.fullName')}
            className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.email')}</span>
          <input
            type="email"
            required
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('forms.placeholders.email')}
            className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.phone')}</span>
          <input
            type="tel"
            maxLength={60}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t('forms.placeholders.phone')}
            className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.whatsapp')}</span>
          <input
            type="tel"
            maxLength={60}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder={t('forms.placeholders.whatsapp')}
            className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.country')}</span>
          <div className="space-y-2">
            <select
              value={countrySelect}
              onChange={(e) => setCountrySelect(e.target.value)}
              className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
            >
              {COMMON_COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value="Other">Other</option>
            </select>
            {countrySelect === 'Other' && (
              <input
                type="text"
                maxLength={80}
                value={customCountry}
                onChange={(e) => setCustomCountry(e.target.value)}
                placeholder="Enter your country / nationality"
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            )}
          </div>
        </label>
      </div>

      {/* Booking Form Specific Fields */}
      {mode === 'booking' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <label className="block sm:col-span-3">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.package')}</span>
              {hasPreselectedPackage ? (
                <div>
                  <div className="bg-[#F5F2EC] border border-[#1A3C2F]/15 px-4 py-3 text-xs text-[#1C201E] flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#1A3C2F]">
                        {selectedPackage ? selectedPackage.title : packageTitle}
                        {selectedPackage?.packageCode ? ` · ${selectedPackage.packageCode}` : ''}
                      </p>
                      <p className="text-[#5A625D]">
                        {selectedPackage
                          ? selectedPackage.durationNights
                            ? t('forms.bookingSummary.daysNights', {
                                days: selectedPackage.durationDays,
                                nights: selectedPackage.durationNights,
                              })
                            : t('forms.bookingSummary.daysOnly', { days: selectedPackage.durationDays })
                          : ''}
                        {selectedPackage?.region ? ` · ${selectedPackage.region}` : ''}
                      </p>
                    </div>
                    <p className="font-medium text-[#1A3C2F]">
                      {t('forms.bookingSummary.priceOnRequest')}
                    </p>
                  </div>
                  <p className="mt-2 text-xs text-[#5A625D]">
                    Package is pre-selected. To choose a different package, please go to{' '}
                    <Link to="/trekking" className="text-[#1A3C2F] font-medium underline hover:text-[#122920]">
                      Trekking
                    </Link>{' '}
                    or{' '}
                    <Link to="/tour-packages" className="text-[#1A3C2F] font-medium underline hover:text-[#122920]">
                      Tours
                    </Link>
                    .
                  </p>
                </div>
              ) : (
                <>
                  <select
                    value={packageTitle}
                    onChange={(e) => setPackageTitle(e.target.value)}
                    className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
                  >
                    <option value="">{t('forms.placeholders.generalPackage')}</option>
                    {packages.map((p) => (
                      <option key={p.id} value={p.title}>
                        {p.packageCode ? `[${p.packageCode}] ` : ''}{p.title}
                      </option>
                    ))}
                  </select>
                  {selectedPackage && (
                    <div className="mt-2.5 bg-[#F5F2EC] border border-[#1A3C2F]/15 px-4 py-3 text-xs text-[#1C201E] flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#1A3C2F]">
                          {selectedPackage.title}
                          {selectedPackage.packageCode ? ` · ${selectedPackage.packageCode}` : ''}
                        </p>
                        <p className="text-[#5A625D]">
                          {selectedPackage.durationNights
                            ? t('forms.bookingSummary.daysNights', {
                                days: selectedPackage.durationDays,
                                nights: selectedPackage.durationNights,
                              })
                            : t('forms.bookingSummary.daysOnly', { days: selectedPackage.durationDays })}
                          {selectedPackage.region ? ` · ${selectedPackage.region}` : ''}
                        </p>
                      </div>
                      <p className="font-medium text-[#1A3C2F]">
                        {t('forms.bookingSummary.priceOnRequest')}
                      </p>
                    </div>
                  )}
                </>
              )}
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.travelDate')}</span>
              <input
                type="date"
                min={todayIso}
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.altTravelDate')}</span>
              <input
                type="date"
                min={todayIso}
                value={altTravelDate}
                onChange={(e) => setAltTravelDate(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.tourFormat')}</span>
              <select
                value={tourFormat}
                onChange={(e) => setTourFormat(e.target.value as TourFormatChoice)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                <option value="private">{t('forms.tourFormats.private')}</option>
                <option value="group">{t('forms.tourFormats.group')}</option>
                <option value="flexible">{t('forms.tourFormats.flexible')}</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-5">
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.adults')}</span>
              <input
                type="number"
                min={1}
                max={50}
                value={adultsCount}
                onChange={(e) => setAdultsCount(Number(e.target.value))}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm tabular-nums focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.children')}</span>
              <input
                type="number"
                min={0}
                max={30}
                value={childrenCount}
                onChange={(e) => setChildrenCount(Number(e.target.value))}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm tabular-nums focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <div className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.travelers')}</span>
              <div className="w-full border border-[#1C201E]/12 bg-[#FAF8F4] px-4 py-2.5 text-sm font-semibold text-[#1A3C2F] tabular-nums">
                {totalBookingTravelers}
              </div>
            </div>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.accommodationPref')}</span>
              <select
                value={accommodationPref}
                onChange={(e) => setAccommodationPref(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {ACC_KEYS.map((k) => {
                  const label = t(`forms.accommodationOptions.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.specialRequirements')}</span>
            <input
              type="text"
              maxLength={1500}
              value={specialRequirements}
              onChange={(e) => setSpecialRequirements(e.target.value)}
              placeholder={t('forms.placeholders.specialRequirements')}
              className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
            />
          </label>
        </>
      )}

      {/* Custom Trip Specific Fields */}
      {mode === 'custom_trip' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.preferredDestination')}</span>
              <input
                type="text"
                maxLength={160}
                value={preferredDestination}
                onChange={(e) => setPreferredDestination(e.target.value)}
                placeholder={t('forms.placeholders.preferredDestination')}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.startDate')}</span>
              <input
                type="date"
                min={todayIso}
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.endDate')}</span>
              <input
                type="date"
                min={travelDate || todayIso}
                value={travelEndDate}
                onChange={(e) => setTravelEndDate(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.groupSize')}</span>
              <input
                type="number"
                min={1}
                max={80}
                value={travelersCount}
                onChange={(e) => setTravelersCount(Number(e.target.value))}
                className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm tabular-nums focus:border-[#1A3C2F] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.duration')}</span>
              <select
                value={durationPreference}
                onChange={(e) => setDurationPreference(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {DURATION_KEYS.map((k) => {
                  const label = t(`forms.durationOptions.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.budgetTier')}</span>
              <select
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {BUDGET_KEYS.map((k) => {
                  const label = t(`forms.budgetOptions.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.travelStyle')}</span>
              <select
                value={travelStyle}
                onChange={(e) => setTravelStyle(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {STYLE_KEYS.map((k) => {
                  const label = t(`forms.travelStyles.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.accommodationPref')}</span>
              <select
                value={accommodationPref}
                onChange={(e) => setAccommodationPref(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {ACC_KEYS.map((k) => {
                  const label = t(`forms.accommodationOptions.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.transportPref')}</span>
              <select
                value={transportPref}
                onChange={(e) => setTransportPref(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
              >
                {TRANSPORT_KEYS.map((k) => {
                  const label = t(`forms.transportOptions.${k}`);
                  return <option key={k} value={label}>{label}</option>;
                })}
              </select>
            </label>
          </div>

          <div>
            <span className="text-sm font-medium text-[#1C201E] block mb-2">{t('forms.labels.interests')}</span>
            <div className="flex flex-wrap gap-2">
              {INTEREST_KEYS.map((key) => {
                const active = interests.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleInterest(key)}
                    className={`min-h-[40px] px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1A3C2F] text-white border-[#1A3C2F]'
                        : 'bg-white text-[#1C201E] border-[#1C201E]/20 hover:border-[#1A3C2F]'
                    }`}
                  >
                    {t(`forms.interests.${key}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.specialRequirements')}</span>
            <input
              type="text"
              maxLength={1500}
              value={specialRequirements}
              onChange={(e) => setSpecialRequirements(e.target.value)}
              placeholder={t('forms.placeholders.specialRequirements')}
              className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
            />
          </label>
        </>
      )}

      {mode === 'contact' && (
        <label className="block">
          <span className="text-sm font-medium text-[#1C201E] block mb-1.5">{t('forms.labels.subject')}</span>
          <input
            type="text"
            maxLength={160}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={t('forms.placeholders.subject')}
            className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none"
          />
        </label>
      )}

      <label className="block">
        <span className="text-sm font-medium text-[#1C201E] block mb-1.5">
          {mode === 'custom_trip' ? t('forms.labels.customMessage') : t('forms.labels.message')}
        </span>
        <textarea
          rows={4}
          maxLength={3000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            mode === 'custom_trip'
              ? t('forms.placeholders.customMessage')
              : t('forms.placeholders.message')
          }
          className="w-full border border-[#1C201E]/20 bg-white px-4 py-2.5 text-sm focus:border-[#1A3C2F] focus:outline-none resize-y"
        />
      </label>

      {/* Lightweight Human Verification */}
      <label className="block max-w-xs">
        <span className="text-sm font-medium text-[#1C201E] flex items-center gap-1.5 mb-1.5">
          <ShieldCheck className="w-4 h-4 text-[#1A3C2F] shrink-0" aria-hidden="true" />
          {t('forms.labels.humanCheck', { a: challenge.a, b: challenge.b })}
        </span>
        <input
          type="number"
          required
          value={challengeInput}
          onChange={(e) => setChallengeInput(e.target.value)}
          placeholder={t('forms.placeholders.humanCheck')}
          className="w-full border border-[#1C201E]/20 bg-white px-4 py-2 text-sm tabular-nums focus:border-[#1A3C2F] focus:outline-none"
        />
      </label>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="nhj-btn-primary px-6 py-3 min-h-[44px]"
        >
          {submitting ? t('forms.submit.submitting') : t(`forms.submit.${mode}`)}
        </button>

        {deskWhatsAppUrl && (
          <a
            href={deskWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#1A3C2F] hover:underline underline-offset-4"
          >
            <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('forms.whatsappDesk', { value: settings.whatsapp })}</span>
          </a>
        )}
      </div>
      <p className="text-xs text-[#5A625D] leading-relaxed">{t('forms.disclaimer')}</p>
    </form>
  );
}
