import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Download,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { sanitizeString } from '../lib/firestoreValidation';
import {
  BOOKING_STATUS_ORDER,
  buildMailtoUrl,
  buildNotificationTemplate,
  buildWhatsAppUrl,
  exportBookingsToCsv,
  exportBookingToPdf,
  getStatusAccentClass,
  normalizeBookingStatus,
} from '../lib/bookingUtils';
import {
  CommunicationEntry,
  CurrencyCode,
  InquiryRecord,
  InquiryStatus,
  NotificationEventType,
  NotificationLogEntry,
  PaymentRecord,
} from '../types';

interface AdminBookingsTabProps {
  inquiries: InquiryRecord[];
  onReload: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

function makeShortId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function AdminBookingsTab({ inquiries, onReload, onFlash, onError }: AdminBookingsTabProps) {
  const { settings, user, t } = useApp();
  const [busy, setBusy] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [packageFilter, setPackageFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selected booking detail editor
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => inquiries.find((i) => i.id === selectedId) ?? null,
    [inquiries, selectedId],
  );

  const [notesDraft, setNotesDraft] = useState('');
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteCurrency, setQuoteCurrency] = useState<CurrencyCode>('NPR');
  const [quoteSummary, setQuoteSummary] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>('NPR');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');

  const [commType, setCommType] = useState<CommunicationEntry['type']>('email');
  const [commSummary, setCommSummary] = useState('');

  const openManage = (inq: InquiryRecord) => {
    setSelectedId(inq.id);
    setNotesDraft(inq.internalNotes ?? '');
    setQuoteAmount(inq.quotationAmountNpr ? String(inq.quotationAmountNpr) : '');
    setQuoteCurrency(inq.quotationCurrency ?? 'NPR');
    setQuoteSummary(inq.quotationSummary ?? '');
    setPayAmount('');
    setPayRef('');
    setPayNote('');
    setCommSummary('');
  };

  const statusLabel = (s: InquiryStatus) => t(`admin.inquiries.statuses.${normalizeBookingStatus(s)}`);

  const packageOptions = useMemo(() => {
    const set = new Set<string>();
    inquiries.forEach((inq) => {
      if (inq.packageTitle) set.add(inq.packageTitle);
    });
    return Array.from(set).sort();
  }, [inquiries]);

  const kpis = useMemo(() => {
    const norm = inquiries.map((i) => normalizeBookingStatus(i.status));
    return {
      total: inquiries.length,
      newInquiry: norm.filter((s) => s === 'new_inquiry').length,
      underReview: norm.filter((s) => s === 'under_review' || s === 'awaiting_confirmation').length,
      quotationSent: norm.filter((s) => s === 'quotation_sent').length,
      confirmed: norm.filter((s) => s === 'confirmed' || s === 'completed').length,
      paid: norm.filter((s) => s === 'partially_paid' || s === 'fully_paid').length,
    };
  }, [inquiries]);

  const filtered = useMemo(() => {
    return inquiries.filter((inq) => {
      const normStatus = normalizeBookingStatus(inq.status);
      if (statusFilter !== 'all' && normStatus !== statusFilter) return false;
      if (typeFilter !== 'all' && inq.inquiryType !== typeFilter) return false;
      if (packageFilter !== 'all' && (inq.packageTitle || '') !== packageFilter) return false;
      if (dateFrom && inq.travelDate && inq.travelDate < dateFrom) return false;
      if (dateTo && inq.travelDate && inq.travelDate > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${inq.fullName} ${inq.email} ${inq.phone ?? ''} ${inq.referenceCode} ${inq.packageTitle ?? ''} ${inq.preferredDestination ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inquiries, statusFilter, typeFilter, packageFilter, dateFrom, dateTo, search]);

  const updateFields = async (inq: InquiryRecord, patch: Record<string, unknown>, flashMsg: string) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'inquiries', inq.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await onReload();
      onFlash(flashMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.bookingsCms.messages.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (inq: InquiryRecord, nextStatus: InquiryStatus) => {
    const nextLabel = statusLabel(nextStatus);
    const prevComms = inq.communications ?? [];
    const entry: CommunicationEntry = {
      id: makeShortId(),
      type: 'status_change',
      summary: `Status changed to ${nextLabel}`,
      timestamp: new Date().toISOString(),
      actor: user?.email || 'admin',
    };
    await updateFields(
      inq,
      { status: nextStatus, communications: [...prevComms, entry].slice(-80) },
      t('admin.bookingsCms.messages.statusSaved', { status: nextLabel }),
    );
  };

  const handleSaveNotes = async () => {
    if (!selected) return;
    await updateFields(
      selected,
      { internalNotes: sanitizeString(notesDraft, 4000) },
      t('admin.bookingsCms.messages.notesSaved'),
    );
  };

  const handleSaveQuotation = async () => {
    if (!selected) return;
    const amt = Math.max(0, Number(quoteAmount) || 0);
    const summary = sanitizeString(quoteSummary, 2500);
    const nowIso = new Date().toISOString();
    const prevComms = selected.communications ?? [];
    const entry: CommunicationEntry = {
      id: makeShortId(),
      type: 'note',
      subject: 'Quotation Saved',
      summary: `Quotation saved: ${quoteCurrency} ${amt.toLocaleString()}${summary ? ` — ${summary.slice(0, 120)}` : ''}`,
      timestamp: nowIso,
      actor: user?.email || 'admin',
    };
    await updateFields(
      selected,
      {
        quotationAmountNpr: amt,
        quotationCurrency: quoteCurrency,
        quotationSummary: summary,
        quotationSentAt: nowIso.slice(0, 10),
        status: 'quotation_sent',
        communications: [...prevComms, entry].slice(-80),
      },
      t('admin.bookingsCms.messages.quoteSaved'),
    );
  };

  const handleTriggerNotification = async (event: NotificationEventType, label: string) => {
    if (!selected) return;
    const tpl = buildNotificationTemplate(event, selected, settings, statusLabel(selected.status));
    const mailUrl = buildMailtoUrl(selected.email, tpl.subject, tpl.body);
    const nowIso = new Date().toISOString();

    const nextNotif: NotificationLogEntry = {
      id: makeShortId(),
      event,
      recipient: selected.email,
      subject: tpl.subject,
      status: 'prepared',
      createdAt: nowIso,
    };
    const nextComm: CommunicationEntry = {
      id: makeShortId(),
      type: 'email',
      subject: tpl.subject,
      summary: `${label} prepared for ${selected.email}`,
      recipient: selected.email,
      timestamp: nowIso,
      actor: user?.email || 'admin',
    };

    // Open mail app via safe anchor click (no window.open)
    const a = document.createElement('a');
    a.href = mailUrl;
    a.click();

    await updateFields(
      selected,
      {
        emailNotifications: [...(selected.emailNotifications ?? []), nextNotif].slice(-60),
        communications: [...(selected.communications ?? []), nextComm].slice(-80),
      },
      t('admin.bookingsCms.messages.notifPrepared', { event: label }),
    );
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return onError(t('admin.bookingsCms.messages.paymentAmountInvalid'));
    }
    const record: PaymentRecord = {
      id: makeShortId(),
      amount: amt,
      currency: payCurrency,
      method: sanitizeString(payMethod, 80) || 'Bank Transfer',
      reference: sanitizeString(payRef, 100),
      date: payDate || new Date().toISOString().slice(0, 10),
      note: sanitizeString(payNote, 300),
    };
    const nextPayments = [...(selected.payments ?? []), record].slice(-40);
    setPayAmount('');
    setPayRef('');
    setPayNote('');
    await updateFields(
      selected,
      { payments: nextPayments },
      t('admin.bookingsCms.messages.paymentAdded'),
    );
  };

  const handleRemovePayment = async (paymentId: string) => {
    if (!selected) return;
    const nextPayments = (selected.payments ?? []).filter((p) => p.id !== paymentId);
    await updateFields(
      selected,
      { payments: nextPayments },
      t('admin.bookingsCms.messages.paymentRemoved'),
    );
  };

  const handleAddComm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const sum = sanitizeString(commSummary, 1000);
    if (!sum) return onError(t('admin.bookingsCms.messages.commRequired'));
    const entry: CommunicationEntry = {
      id: makeShortId(),
      type: commType,
      summary: sum,
      recipient: selected.email,
      timestamp: new Date().toISOString(),
      actor: user?.email || 'admin',
    };
    setCommSummary('');
    await updateFields(
      selected,
      { communications: [...(selected.communications ?? []), entry].slice(-80) },
      t('admin.bookingsCms.messages.commAdded'),
    );
  };

  const handleDelete = async (inq: InquiryRecord) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'inquiries', inq.id));
      if (selectedId === inq.id) setSelectedId(null);
      await onReload();
      onFlash(t('admin.notices.deleted'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    exportBookingsToCsv(filtered, statusLabel);
    onFlash(t('admin.bookingsCms.messages.csvExported', { count: filtered.length }));
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.bookingsCms.title')}</h2>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] disabled:opacity-40 cursor-pointer self-start sm:self-auto"
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
          {t('admin.bookingsCms.exportCsv')}
        </button>
      </div>

      <p className="text-xs text-[#1E4D6B] bg-[#F5F2EC] border border-[#1C201E]/10 px-4 py-3 leading-relaxed">
        {t('admin.bookingsCms.emailNotice')}
      </p>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { label: t('admin.bookingsCms.kpi.total'), val: kpis.total },
          { label: t('admin.bookingsCms.kpi.newInquiry'), val: kpis.newInquiry },
          { label: t('admin.bookingsCms.kpi.underReview'), val: kpis.underReview },
          { label: t('admin.bookingsCms.kpi.quotationSent'), val: kpis.quotationSent },
          { label: t('admin.bookingsCms.kpi.confirmed'), val: kpis.confirmed },
          { label: t('admin.bookingsCms.kpi.paid'), val: kpis.paid },
        ].map((item) => (
          <div key={item.label} className="bg-[#F5F2EC] p-4 border border-[#1C201E]/8">
            <p className="text-xs text-[#5A625D]">{item.label}</p>
            <p className="font-display text-2xl text-[#1A3C2F] mt-1 tabular-nums">{item.val}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search
            className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.bookingsCms.filters.searchPlaceholder')}
            aria-label={t('admin.bookingsCms.filters.searchAria')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#1C201E]/20 bg-white"
          />
        </div>
        <select
          aria-label={t('admin.bookingsCms.filters.statusAria')}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.bookingsCms.filters.statusAll')}</option>
          {BOOKING_STATUS_ORDER.map((st) => (
            <option key={st} value={st}>{statusLabel(st)}</option>
          ))}
        </select>
        <select
          aria-label={t('admin.bookingsCms.filters.packageAria')}
          value={packageFilter}
          onChange={(e) => setPackageFilter(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.bookingsCms.filters.packageAll')}</option>
          {packageOptions.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          aria-label={t('admin.bookingsCms.filters.typeAria')}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.bookingsCms.filters.typeAll')}</option>
          <option value="booking">{t('admin.bookingsCms.filters.typeBooking')}</option>
          <option value="custom_trip">{t('admin.bookingsCms.filters.typeCustom')}</option>
          <option value="contact">{t('admin.bookingsCms.filters.typeContact')}</option>
        </select>
        <div className="flex gap-1.5">
          <input
            type="date"
            aria-label={t('admin.bookingsCms.filters.dateFrom')}
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-1/2 border border-[#1C201E]/20 bg-white px-2 py-2 text-xs"
          />
          <input
            type="date"
            aria-label={t('admin.bookingsCms.filters.dateTo')}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-1/2 border border-[#1C201E]/20 bg-white px-2 py-2 text-xs"
          />
        </div>
      </div>

      {/* Selected Booking Workspace */}
      {selected && (
        <div className="bg-[#F5F2EC] border border-[#1A3C2F]/30 p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#1C201E]/12">
            <div>
              <p className="text-xs font-mono text-[#1E4D6B] tabular-nums">
                {selected.referenceCode} · {selected.inquiryType.replace('_', ' ')}
              </p>
              <h3 className="font-display text-2xl text-[#1A3C2F] mt-0.5">{selected.fullName}</h3>
              <p className="text-xs text-[#5A625D] mt-0.5">
                {selected.email}
                {selected.phone ? ` · ${selected.phone}` : ''}
                {selected.whatsapp ? ` · WA: ${selected.whatsapp}` : ''}
                {selected.country ? ` · ${selected.country}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  exportBookingToPdf(selected, settings, statusLabel(selected.status), true);
                  onFlash(t('admin.bookingsCms.messages.pdfExported', { ref: selected.referenceCode }));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#FAF8F4] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('admin.bookingsCms.actions.downloadPdf')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label={t('admin.bookingsCms.actions.close')}
                className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Workflow Status & Traveler Details */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#1C201E]/10 p-5 space-y-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.bookingsCms.sections.customerDetails')}
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {selected.packageTitle && (
                  <>
                    <dt className="text-[#5A625D]">Package</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.packageTitle}</dd>
                  </>
                )}
                {selected.preferredDestination && (
                  <>
                    <dt className="text-[#5A625D]">Destination</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.preferredDestination}</dd>
                  </>
                )}
                {selected.travelDate && (
                  <>
                    <dt className="text-[#5A625D]">Preferred Date</dt>
                    <dd className="font-medium text-[#1C201E] tabular-nums">{selected.travelDate}</dd>
                  </>
                )}
                {(selected.altTravelDate || selected.travelEndDate) && (
                  <>
                    <dt className="text-[#5A625D]">{selected.travelEndDate ? 'End Date' : 'Alt Date'}</dt>
                    <dd className="font-medium text-[#1C201E] tabular-nums">
                      {selected.travelEndDate || selected.altTravelDate}
                    </dd>
                  </>
                )}
                {selected.travelersCount !== undefined && (
                  <>
                    <dt className="text-[#5A625D]">Travelers</dt>
                    <dd className="font-medium text-[#1C201E] tabular-nums">
                      {selected.travelersCount}
                      {selected.adultsCount !== undefined
                        ? ` (${selected.adultsCount}A / ${selected.childrenCount ?? 0}C)`
                        : ''}
                    </dd>
                  </>
                )}
                {selected.tourFormat && (
                  <>
                    <dt className="text-[#5A625D]">Format</dt>
                    <dd className="font-medium text-[#1C201E] capitalize">{selected.tourFormat}</dd>
                  </>
                )}
                {selected.accommodationPref && (
                  <>
                    <dt className="text-[#5A625D]">Accommodation</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.accommodationPref}</dd>
                  </>
                )}
                {selected.transportPref && (
                  <>
                    <dt className="text-[#5A625D]">Transport</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.transportPref}</dd>
                  </>
                )}
                {selected.budgetRange && (
                  <>
                    <dt className="text-[#5A625D]">Budget</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.budgetRange}</dd>
                  </>
                )}
                {selected.travelStyle && (
                  <>
                    <dt className="text-[#5A625D]">Style</dt>
                    <dd className="font-medium text-[#1C201E]">{selected.travelStyle}</dd>
                  </>
                )}
              </dl>
              {selected.interests && selected.interests.length > 0 && (
                <p className="text-xs text-[#5A625D]">
                  <span className="font-medium text-[#1C201E]">Activities: </span>
                  {selected.interests.join(', ')}
                </p>
              )}
              {selected.specialRequirements && (
                <p className="text-xs text-[#5A625D]">
                  <span className="font-medium text-[#1C201E]">Special Requests: </span>
                  {selected.specialRequirements}
                </p>
              )}
              <p className="text-sm text-[#1C201E] pt-2 border-t border-[#1C201E]/10 leading-relaxed whitespace-pre-line">
                {selected.message}
              </p>
            </div>

            <div className="space-y-4">
              {/* Status Selector */}
              <div className="bg-white border border-[#1C201E]/10 p-5 space-y-2.5">
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B] block mb-2">
                    {t('admin.bookingsCms.sections.workflowStatus')}
                  </span>
                  <select
                    disabled={busy}
                    value={normalizeBookingStatus(selected.status)}
                    onChange={(e) => handleStatusChange(selected, e.target.value as InquiryStatus)}
                    className="w-full border border-[#1C201E]/25 bg-white px-3 py-2 text-sm font-medium"
                  >
                    {BOOKING_STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>{statusLabel(st)}</option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Internal Notes */}
              <div className="bg-white border border-[#1C201E]/10 p-5 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                  {t('admin.bookingsCms.sections.internalNotes')}
                </p>
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder={t('admin.bookingsCms.fields.internalNotesPlaceholder')}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveNotes}
                  className="px-4 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer disabled:opacity-60"
                >
                  {t('admin.bookingsCms.actions.saveNotes')}
                </button>
              </div>
            </div>
          </div>

          {/* Quotation & Notifications */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#1C201E]/10 p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.bookingsCms.sections.quotation')}
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block col-span-2">
                  <span className="text-xs block mb-1">{t('admin.bookingsCms.fields.quotationAmount')}</span>
                  <input
                    type="number"
                    min={0}
                    value={quoteAmount}
                    onChange={(e) => setQuoteAmount(e.target.value)}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs block mb-1">{t('admin.bookingsCms.fields.quotationCurrency')}</span>
                  <select
                    value={quoteCurrency}
                    onChange={(e) => setQuoteCurrency(e.target.value as CurrencyCode)}
                    className="w-full border border-[#1C201E]/20 px-2 py-2 text-sm bg-white"
                  >
                    <option value="NPR">NPR</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="INR">INR</option>
                  </select>
                </label>
              </div>
              <textarea
                rows={3}
                value={quoteSummary}
                onChange={(e) => setQuoteSummary(e.target.value)}
                placeholder={t('admin.bookingsCms.fields.quotationSummaryPlaceholder')}
                className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveQuotation}
                  className="px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
                >
                  {t('admin.bookingsCms.actions.saveQuote')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    handleTriggerNotification('quotation', t('admin.bookingsCms.actions.notifyQuotation'))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1C201E]/25 hover:bg-[#FAF8F4] cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {t('admin.bookingsCms.actions.sendQuoteEmail')}
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#1C201E]/10 p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.bookingsCms.sections.notifications')}
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['acknowledgment', t('admin.bookingsCms.actions.notifyAcknowledgment')],
                    ['quotation', t('admin.bookingsCms.actions.notifyQuotation')],
                    ['confirmation', t('admin.bookingsCms.actions.notifyConfirmation')],
                    ['update', t('admin.bookingsCms.actions.notifyUpdate')],
                    ['cancellation', t('admin.bookingsCms.actions.notifyCancellation')],
                  ] as [NotificationEventType, string][]
                ).map(([ev, label]) => (
                  <button
                    key={ev}
                    type="button"
                    disabled={busy}
                    onClick={() => handleTriggerNotification(ev, label)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#1E4D6B]" />
                    {label}
                  </button>
                ))}
                {(() => {
                  const waUrl = buildWhatsAppUrl(
                    selected.whatsapp || selected.phone || '',
                    `Namaste ${selected.fullName}, regarding your inquiry ${selected.referenceCode} (${selected.packageTitle || selected.preferredDestination || 'Nepal travel'}) — current status: ${statusLabel(selected.status)}.`,
                  );
                  return waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {t('admin.bookingsCms.actions.sendWhatsapp')}
                    </a>
                  ) : null;
                })()}
              </div>

              {(selected.emailNotifications ?? []).length === 0 ? (
                <p className="text-xs text-[#5A625D] pt-1">{t('admin.bookingsCms.notifsEmpty')}</p>
              ) : (
                <ul className="space-y-1.5 pt-2 border-t border-[#1C201E]/8 text-xs text-[#5A625D] max-h-32 overflow-y-auto">
                  {(selected.emailNotifications ?? []).slice().reverse().map((n) => (
                    <li key={n.id} className="tabular-nums">
                      {n.createdAt.slice(0, 10)} · <span className="font-medium text-[#1C201E]">{n.event}</span> → {n.recipient}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Non-Card Payment Ledger & Communication History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#1C201E]/10 p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.bookingsCms.sections.payments')}
              </p>
              <form onSubmit={handleAddPayment} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1}
                  placeholder={t('admin.bookingsCms.fields.paymentAmount')}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                />
                <select
                  value={payCurrency}
                  onChange={(e) => setPayCurrency(e.target.value as CurrencyCode)}
                  className="border border-[#1C201E]/20 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="NPR">NPR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="INR">INR</option>
                </select>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="border border-[#1C201E]/20 px-2 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder={t('admin.bookingsCms.fields.paymentMethodPlaceholder')}
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs col-span-2"
                />
                <input
                  type="text"
                  placeholder={t('admin.bookingsCms.fields.paymentRef')}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder={t('admin.bookingsCms.fields.paymentNote')}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs col-span-2"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('admin.bookingsCms.actions.recordPayment')}
                </button>
              </form>

              {(selected.payments ?? []).length === 0 ? (
                <p className="text-xs text-[#5A625D]">{t('admin.bookingsCms.paymentsEmpty')}</p>
              ) : (
                <ul className="divide-y divide-[#1C201E]/8 text-xs">
                  {(selected.payments ?? []).map((p) => (
                    <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#1A3C2F] tabular-nums">
                          {p.currency} {Number(p.amount).toLocaleString()}
                        </span>{' '}
                        · {p.method} · {p.date}
                        {p.reference ? ` · Ref: ${p.reference}` : ''}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemovePayment(p.id)}
                        className="text-[#991B1B] cursor-pointer"
                      >
                        {t('admin.bookingsCms.actions.removePayment')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white border border-[#1C201E]/10 p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.bookingsCms.sections.communications')}
              </p>
              <form onSubmit={handleAddComm} className="flex flex-wrap gap-2">
                <select
                  value={commType}
                  onChange={(e) => setCommType(e.target.value as CommunicationEntry['type'])}
                  className="border border-[#1C201E]/20 px-2 py-1.5 text-xs bg-white"
                >
                  <option value="email">{t('admin.bookingsCms.fields.commTypes.email')}</option>
                  <option value="whatsapp">{t('admin.bookingsCms.fields.commTypes.whatsapp')}</option>
                  <option value="phone">{t('admin.bookingsCms.fields.commTypes.phone')}</option>
                  <option value="note">{t('admin.bookingsCms.fields.commTypes.note')}</option>
                </select>
                <input
                  type="text"
                  placeholder={t('admin.bookingsCms.fields.commSummary')}
                  value={commSummary}
                  onChange={(e) => setCommSummary(e.target.value)}
                  className="flex-1 min-w-[160px] border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
                >
                  {t('admin.bookingsCms.actions.addComm')}
                </button>
              </form>

              {(selected.communications ?? []).length === 0 ? (
                <p className="text-xs text-[#5A625D]">{t('admin.bookingsCms.commsEmpty')}</p>
              ) : (
                <ul className="divide-y divide-[#1C201E]/8 text-xs max-h-48 overflow-y-auto">
                  {(selected.communications ?? []).slice().reverse().map((c) => (
                    <li key={c.id} className="py-2 space-y-0.5">
                      <p className="text-[#5A625D] tabular-nums">
                        {c.timestamp.slice(0, 16).replace('T', ' ')} ·{' '}
                        <span className="font-medium text-[#1E4D6B]">
                          {t(`admin.bookingsCms.fields.commTypes.${c.type}`)}
                        </span>
                      </p>
                      <p className="text-[#1C201E]">{c.summary}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#1C201E]/10">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDelete(selected)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('admin.bookingsCms.actions.delete')}
            </button>
          </div>
        </div>
      )}

      {/* Bookings List */}
      {filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.bookingsCms.messages.empty')}
        </p>
      ) : (
        <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
          {filtered.map((inq) => (
            <div
              key={inq.id}
              className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#5A625D] tabular-nums">
                  <span className="font-mono text-[#1E4D6B]">{inq.referenceCode}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{inq.inquiryType.replace('_', ' ')}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className={`font-semibold ${getStatusAccentClass(inq.status)}`}>
                    {statusLabel(inq.status)}
                  </span>
                  {inq.travelDate && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{inq.travelDate}</span>
                    </>
                  )}
                </p>
                <p className="font-semibold text-sm text-[#1C201E]">{inq.fullName}</p>
                <p className="text-xs text-[#5A625D]">
                  {inq.email}
                  {inq.packageTitle || inq.preferredDestination
                    ? ` · ${inq.packageTitle || inq.preferredDestination}`
                    : ''}
                  {inq.travelersCount ? ` · ${inq.travelersCount} pax` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openManage(inq)}
                  className="px-3.5 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
                >
                  {t('admin.bookingsCms.actions.manage')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportBookingToPdf(inq, settings, statusLabel(inq.status), true);
                    onFlash(t('admin.bookingsCms.messages.pdfExported', { ref: inq.referenceCode }));
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(inq)}
                  aria-label={t('admin.inquiries.deleteAria')}
                  className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
