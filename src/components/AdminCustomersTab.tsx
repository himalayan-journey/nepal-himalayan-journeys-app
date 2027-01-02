import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { FileSpreadsheet, Mail, MessageCircle, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { buildMailtoUrl, buildWhatsAppUrl, normalizeBookingStatus } from '../lib/bookingUtils';
import { isAdministratorRole, logAdminActivity } from '../lib/adminRbac';
import { isValidEmail, sanitizeCsvCell, sanitizeString } from '../lib/firestoreValidation';
import { ConfirmDialog } from './ConfirmDialog';
import { CustomerRecord, InquiryRecord } from '../types';

interface AdminCustomersTabProps {
  customers: CustomerRecord[];
  inquiries: InquiryRecord[];
  onReload: () => Promise<void>;
  onOpenBookings: () => void;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

interface MergedCustomer {
  emailKey: string;
  savedRecord?: CustomerRecord;
  fullName: string;
  email: string;
  phone: string;
  whatsapp: string;
  country: string;
  tags: string[];
  notes: string;
  inquiries: InquiryRecord[];
  confirmedCount: number;
  lastActivity: string;
}

const PAGE_SIZE = 12;

function emailToDocId(email: string): string {
  const cleaned = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 96);
  return `cust-${cleaned}`;
}

export function AdminCustomersTab({
  customers,
  inquiries,
  onReload,
  onOpenBookings,
  onFlash,
  onError,
}: AdminCustomersTabProps) {
  const { user, adminRole, t } = useApp();
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<'all' | 'repeat' | 'confirmed' | 'leads'>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const [selected, setSelected] = useState<MergedCustomer | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<CustomerRecord | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    whatsapp: '',
    country: '',
    tags: '',
    notes: '',
  });

  const merged = useMemo<MergedCustomer[]>(() => {
    const map = new Map<string, MergedCustomer>();

    customers.forEach((c) => {
      const key = c.email.trim().toLowerCase();
      map.set(key, {
        emailKey: key,
        savedRecord: c,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone || '',
        whatsapp: c.whatsapp || '',
        country: c.country || '',
        tags: Array.isArray(c.tags) ? c.tags : [],
        notes: c.notes || '',
        inquiries: [],
        confirmedCount: 0,
        lastActivity: '',
      });
    });

    inquiries.forEach((inq) => {
      const key = inq.email.trim().toLowerCase();
      if (!key) return;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          emailKey: key,
          fullName: inq.fullName,
          email: inq.email,
          phone: inq.phone || '',
          whatsapp: inq.whatsapp || '',
          country: inq.country || '',
          tags: [],
          notes: '',
          inquiries: [],
          confirmedCount: 0,
          lastActivity: '',
        };
        map.set(key, entry);
      } else {
        if (!entry.phone && inq.phone) entry.phone = inq.phone;
        if (!entry.whatsapp && inq.whatsapp) entry.whatsapp = inq.whatsapp;
        if (!entry.country && inq.country) entry.country = inq.country;
      }
      entry.inquiries.push(inq);
      const st = normalizeBookingStatus(inq.status);
      if (st === 'confirmed' || st === 'partially_paid' || st === 'fully_paid' || st === 'completed') {
        entry.confirmedCount += 1;
      }
      const dateStr =
        typeof inq.travelDate === 'string' && inq.travelDate
          ? inq.travelDate
          : '';
      if (dateStr > entry.lastActivity) entry.lastActivity = dateStr;
    });

    return Array.from(map.values()).sort((a, b) => b.inquiries.length - a.inquiries.length || a.fullName.localeCompare(b.fullName));
  }, [customers, inquiries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return merged.filter((c) => {
      if (segment === 'repeat' && c.inquiries.length < 2) return false;
      if (segment === 'confirmed' && c.confirmedCount === 0) return false;
      if (segment === 'leads' && (c.inquiries.length === 0 || c.confirmedCount > 0)) return false;
      if (q) {
        const hay = `${c.fullName} ${c.email} ${c.phone} ${c.country} ${c.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [merged, search, segment]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openProfile = (cust: MergedCustomer) => {
    setCreatingNew(false);
    setSelected(cust);
    setForm({
      fullName: cust.fullName,
      email: cust.email,
      phone: cust.phone,
      whatsapp: cust.whatsapp,
      country: cust.country,
      tags: cust.tags.join(', '),
      notes: cust.notes,
    });
  };

  const openNew = () => {
    setSelected(null);
    setCreatingNew(true);
    setForm({ fullName: '', email: '', phone: '', whatsapp: '', country: '', tags: '', notes: '' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidEmail(form.email)) {
      onError(t('forms.validation.email'));
      return;
    }
    if (form.fullName.trim().length < 2) {
      onError(t('forms.validation.fullName'));
      return;
    }
    setBusy(true);
    try {
      const cleanEmail = sanitizeString(form.email.toLowerCase(), 160);
      const docId = selected?.savedRecord?.id || emailToDocId(cleanEmail);
      const tags = form.tags
        .split(',')
        .map((x) => sanitizeString(x, 40))
        .filter(Boolean)
        .slice(0, 12);

      const payload = {
        fullName: sanitizeString(form.fullName, 120),
        email: cleanEmail,
        phone: sanitizeString(form.phone, 60),
        whatsapp: sanitizeString(form.whatsapp, 60),
        country: sanitizeString(form.country, 80),
        tags,
        notes: sanitizeString(form.notes, 4000),
        updatedAt: serverTimestamp(),
      };

      if (selected?.savedRecord) {
        await updateDoc(doc(db, 'customers', docId), payload);
      } else {
        await setDoc(doc(db, 'customers', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: selected?.savedRecord ? 'update' : 'create',
        module: 'customers',
        targetId: docId,
        targetLabel: payload.fullName,
        summary: `Saved customer profile for ${payload.email}`,
      });

      await onReload();
      setSelected(null);
      setCreatingNew(false);
      onFlash(t('admin.customersCms.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.customersCms.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    if (!isAdministratorRole(adminRole)) {
      onError('Only administrators can permanently delete customer profiles.');
      setConfirmDelete(null);
      return;
    }
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'customers', confirmDelete.id));
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'delete',
        module: 'customers',
        targetId: confirmDelete.id,
        targetLabel: confirmDelete.fullName,
        summary: `Deleted saved customer profile for ${confirmDelete.email}`,
      });
      setConfirmDelete(null);
      setSelected(null);
      await onReload();
      onFlash(t('admin.customersCms.deleted'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Name', 'Email', 'Phone', 'WhatsApp', 'Country', 'Inquiries', 'Confirmed', 'Tags', 'Notes'];
    const lines = [header.map(sanitizeCsvCell).join(',')];
    filtered.forEach((c) => {
      lines.push(
        [
          c.fullName,
          c.email,
          c.phone,
          c.whatsapp,
          c.country,
          c.inquiries.length,
          c.confirmedCount,
          c.tags.join('; '),
          c.notes,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.customersCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.customersCms.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1C201E]/20 bg-white hover:bg-[#F5F2EC] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.customersCms.exportCsv')}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.customersCms.addCustomer')}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.customersCms.totalCustomers')}</p>
          <p className="font-display text-2xl text-[#1A3C2F] tabular-nums mt-1">{merged.length}</p>
        </div>
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.customersCms.repeatCustomers')}</p>
          <p className="font-display text-2xl text-[#1E4D6B] tabular-nums mt-1">
            {merged.filter((c) => c.inquiries.length >= 2).length}
          </p>
        </div>
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.customersCms.withNotes')}</p>
          <p className="font-display text-2xl text-[#1A3C2F] tabular-nums mt-1">
            {merged.filter((c) => c.notes.trim().length > 0).length}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('admin.customersCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={segment}
          onChange={(e) => {
            setSegment(e.target.value as 'all' | 'repeat' | 'confirmed' | 'leads');
            setPage(1);
          }}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.customersCms.allSegments')}</option>
          <option value="repeat">{t('admin.customersCms.segmentRepeat')}</option>
          <option value="confirmed">{t('admin.customersCms.segmentConfirmed')}</option>
          <option value="leads">{t('admin.customersCms.segmentLeads')}</option>
        </select>
      </div>

      {/* Data Table */}
      {pageItems.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.customersCms.empty')}
        </p>
      ) : (
        <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                <th className="py-3 px-4 font-medium">{t('admin.customersCms.colName')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.customersCms.colCountry')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.customersCms.colInquiries')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.customersCms.colConfirmed')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.customersCms.colLastActivity')}</th>
                <th className="py-3 px-4 font-medium text-right">{t('admin.customersCms.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C201E]/8">
              {pageItems.map((c) => (
                <tr key={c.emailKey} className="hover:bg-[#F5F2EC]/40">
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#1C201E]">{c.fullName}</p>
                    <p className="text-xs text-[#5A625D]">{c.email}</p>
                  </td>
                  <td className="py-3 px-4 text-[#5A625D]">{c.country || '—'}</td>
                  <td className="py-3 px-4 tabular-nums text-[#1C201E]">{c.inquiries.length}</td>
                  <td className="py-3 px-4 tabular-nums text-[#1A3C2F] font-medium">{c.confirmedCount}</td>
                  <td className="py-3 px-4 text-xs text-[#5A625D] tabular-nums">{c.lastActivity || '—'}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openProfile(c)}
                      className="text-xs font-medium text-[#1E4D6B] hover:text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
                    >
                      {t('admin.customersCms.viewProfile')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#5A625D]">
          <span>{t('admin.customersCms.pageInfo', { page: safePage, total: totalPages })}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer"
            >
              {t('admin.customersCms.prev')}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer"
            >
              {t('admin.customersCms.next')}
            </button>
          </div>
        </div>
      )}

      {/* Customer Profile / Edit Panel */}
      {(selected || creatingNew) && (
        <div className="fixed inset-0 z-50 bg-[#122920]/50 flex justify-end" onClick={() => { setSelected(null); setCreatingNew(false); }}>
          <div
            className="w-full max-w-xl bg-white h-full overflow-y-auto shadow-2xl p-6 sm:p-8 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-4">
              <div>
                <p className="text-xs text-[#1E4D6B] font-medium">
                  {selected?.savedRecord
                    ? t('admin.customersCms.savedTag')
                    : t('admin.customersCms.syncedFromInquiries')}
                </p>
                <h3 className="font-display text-2xl text-[#1A3C2F]">
                  {creatingNew ? t('admin.customersCms.addCustomer') : t('admin.customersCms.profileTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setCreatingNew(false);
                }}
                className="p-2 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selected && (
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildMailtoUrl(selected.email, `Hello ${selected.fullName}`, '')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/20 hover:bg-[#F5F2EC]"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  {t('admin.customersCms.sendEmail')}
                </a>
                {(() => {
                  const waUrl = selected.whatsapp
                    ? buildWhatsAppUrl(selected.whatsapp, `Hello ${selected.fullName}`)
                    : null;
                  if (!waUrl) return null;
                  return (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      {t('admin.customersCms.whatsappChat')}
                    </a>
                  );
                })()}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.fullNameLabel')}</span>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.emailLabel')}</span>
                  <input
                    type="email"
                    required
                    disabled={Boolean(selected?.savedRecord)}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm disabled:bg-[#F5F2EC]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.phoneLabel')}</span>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.whatsappLabel')}</span>
                  <input
                    type="text"
                    value={form.whatsapp}
                    onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.countryLabel')}</span>
                  <input
                    type="text"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.customersCms.tagsLabel')}</span>
                  <input
                    type="text"
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.customersCms.notesLabel')}</span>
                <textarea
                  rows={4}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer"
                >
                  {t('admin.customersCms.saveProfile')}
                </button>
                {selected?.savedRecord && isAdministratorRole(adminRole) && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(selected.savedRecord!)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#991B1B] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('admin.customersCms.deleteCustomer')}
                  </button>
                )}
              </div>
            </form>

            {selected && (
              <div className="pt-6 border-t border-[#1C201E]/12 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-lg text-[#1A3C2F]">{t('admin.customersCms.historyTitle')}</h4>
                  <button
                    type="button"
                    onClick={onOpenBookings}
                    className="text-xs font-medium text-[#1E4D6B] underline underline-offset-4 cursor-pointer"
                  >
                    {t('admin.customersCms.openInBookings')}
                  </button>
                </div>
                {selected.inquiries.length === 0 ? (
                  <p className="text-xs text-[#5A625D]">{t('admin.customersCms.noHistory')}</p>
                ) : (
                  <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
                    {selected.inquiries.map((inq) => (
                      <div key={inq.id} className="py-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[#1E4D6B]">{inq.referenceCode}</span>
                          <span className="font-medium text-[#1C201E]">
                            {t(`admin.inquiries.statuses.${normalizeBookingStatus(inq.status)}`)}
                          </span>
                        </div>
                        <p className="font-medium text-[#1C201E]">
                          {inq.packageTitle || inq.preferredDestination || inq.inquiryType}
                        </p>
                        <p className="text-[#5A625D] tabular-nums">
                          {inq.travelDate || '—'} · {inq.travelersCount ?? 1} traveler(s)
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={t('admin.customersCms.confirmDeleteTitle')}
        message={t('admin.customersCms.confirmDeleteMsg', { name: confirmDelete?.fullName || '' })}
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
