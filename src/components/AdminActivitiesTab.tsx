import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Archive,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeString, toSlug } from '../lib/firestoreValidation';
import { AdventureActivity, AvailabilityStatus, CurrencyCode } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminActivitiesTabProps {
  usingLiveDatabase: boolean;
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const IMAGE_CHOICES: { key: string; label: string; url: string }[] = [
  { key: 'pokhara', label: 'Pokhara & Phewa', url: IMAGES.pokhara },
  { key: 'everest', label: 'Everest / Khumbu', url: IMAGES.everest },
  { key: 'annapurna', label: 'Annapurna Trail', url: IMAGES.annapurna },
  { key: 'mardi', label: 'Mardi / Poon Hill', url: IMAGES.mardi },
  { key: 'langtang', label: 'Langtang Valley', url: IMAGES.langtang },
  { key: 'manaslu', label: 'Manaslu Circuit', url: IMAGES.manaslu },
  { key: 'mustang', label: 'Upper Mustang', url: IMAGES.mustang },
  { key: 'chitwan', label: 'Chitwan Wildlife', url: IMAGES.chitwan },
  { key: 'kathmandu', label: 'Kathmandu Valley', url: IMAGES.kathmandu },
];

interface ActivityFormState {
  name: string;
  slug: string;
  location: string;
  duration: string;
  shortDescription: string;
  overview: string;
  eligibility: string;
  safetyRequirements: string;
  safetyDisclaimer: string;
  seasonalAvailability: string;
  equipmentInfo: string;
  highlights: string;
  indicativePriceNpr: string;
  priceCurrency: CurrencyCode;
  priceVerified: boolean;
  priceNote: string;
  availabilityStatus: AvailabilityStatus;
  availabilityVerified: boolean;
  imageUrl: string;
  featured: boolean;
  published: boolean;
  archived: boolean;
}

const EMPTY_FORM: ActivityFormState = {
  name: '',
  slug: '',
  location: '',
  duration: '',
  shortDescription: '',
  overview: '',
  eligibility: '',
  safetyRequirements: '',
  safetyDisclaimer: '',
  seasonalAvailability: '',
  equipmentInfo: '',
  highlights: '',
  indicativePriceNpr: '0',
  priceCurrency: 'NPR',
  priceVerified: false,
  priceNote: '',
  availabilityStatus: 'on_request',
  availabilityVerified: false,
  imageUrl: IMAGES.pokhara,
  featured: false,
  published: true,
  archived: false,
};

function parseLineList(raw: string, maxItems: number, maxLen = 220): string[] {
  return raw
    .split('\n')
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function AdminActivitiesTab({
  usingLiveDatabase,
  refreshPublicContent,
  onFlash,
  onError,
}: AdminActivitiesTabProps) {
  const { t } = useApp();
  const [activities, setActivities] = useState<AdventureActivity[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AdventureActivity | null>(null);

  const [editingDoc, setEditingDoc] = useState<AdventureActivity | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ActivityFormState>(EMPTY_FORM);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');

  const loadAllActivities = useCallback(async () => {
    setLoadingList(true);
    try {
      const snap = await getDocs(collection(db, 'adventureActivities'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AdventureActivity, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setActivities(list);
    } catch (err) {
      console.error('Admin activities load failed:', err);
      onError(t('admin.activitiesCms.messages.loadFailed'));
    } finally {
      setLoadingList(false);
    }
  }, [onError, t]);

  useEffect(() => {
    loadAllActivities();
  }, [loadAllActivities]);

  const stats = useMemo(() => {
    const published = activities.filter((a) => a.published && !a.archived).length;
    const draft = activities.filter((a) => !a.published && !a.archived).length;
    const archived = activities.filter((a) => Boolean(a.archived)).length;
    const verified = activities.filter((a) => a.priceVerified && a.indicativePriceNpr > 0).length;
    return { total: activities.length, published, draft, archived, verified };
  }, [activities]);

  const filtered = useMemo(() => {
    return activities.filter((a) => {
      if (statusFilter === 'published' && (!a.published || a.archived)) return false;
      if (statusFilter === 'draft' && (a.published || a.archived)) return false;
      if (statusFilter === 'archived' && !a.archived) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !a.name.toLowerCase().includes(q) &&
          !a.location.toLowerCase().includes(q) &&
          !a.slug.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [activities, statusFilter, search]);

  const openCreate = () => {
    setEditingDoc(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (act: AdventureActivity) => {
    setEditingDoc(act);
    setForm({
      name: act.name,
      slug: act.slug,
      location: act.location,
      duration: act.duration,
      shortDescription: act.shortDescription ?? '',
      overview: act.overview ?? '',
      eligibility: act.eligibility ?? '',
      safetyRequirements: act.safetyRequirements ?? '',
      safetyDisclaimer: act.safetyDisclaimer ?? '',
      seasonalAvailability: act.seasonalAvailability ?? '',
      equipmentInfo: act.equipmentInfo ?? '',
      highlights: (act.highlights ?? []).join('\n'),
      indicativePriceNpr: String(act.indicativePriceNpr ?? 0),
      priceCurrency: act.priceCurrency ?? 'NPR',
      priceVerified: Boolean(act.priceVerified),
      priceNote: act.priceNote ?? '',
      availabilityStatus: act.availabilityStatus ?? 'on_request',
      availabilityVerified: Boolean(act.availabilityVerified),
      imageUrl: act.imageUrl ?? IMAGES.pokhara,
      featured: Boolean(act.featured),
      published: act.published,
      archived: Boolean(act.archived),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = sanitizeString(form.name, 120);
    if (name.length < 2) return onError(t('admin.activitiesCms.messages.nameInvalid'));
    const slug = toSlug(form.slug || name);
    if (slug.length < 2) return onError(t('admin.activitiesCms.messages.slugInvalid'));
    const location = sanitizeString(form.location, 160);
    const duration = sanitizeString(form.duration, 100);
    const overview = sanitizeString(form.overview, 3000);
    if (!location || !duration || !overview) {
      return onError(t('admin.activitiesCms.messages.requiredFields'));
    }

    const docId = editingDoc
      ? editingDoc.id
      : `act-${slug.slice(0, 60)}-${Date.now().toString(36).slice(-4)}`;

    const payload: Record<string, unknown> = {
      slug,
      name,
      location,
      duration,
      shortDescription: sanitizeString(form.shortDescription || overview, 400),
      overview,
      eligibility: sanitizeString(form.eligibility, 1000),
      safetyRequirements: sanitizeString(form.safetyRequirements, 1500),
      safetyDisclaimer: sanitizeString(form.safetyDisclaimer, 1000),
      seasonalAvailability: sanitizeString(form.seasonalAvailability, 400),
      equipmentInfo: sanitizeString(form.equipmentInfo, 1200),
      highlights: parseLineList(form.highlights, 15, 220),
      indicativePriceNpr: Math.max(0, Math.min(50000000, Number(form.indicativePriceNpr) || 0)),
      priceCurrency: form.priceCurrency,
      priceVerified: form.priceVerified,
      priceNote: sanitizeString(form.priceNote, 200),
      availabilityStatus: form.availabilityStatus,
      availabilityVerified: form.availabilityVerified,
      imageUrl: sanitizeString(form.imageUrl, 500),
      featured: form.featured,
      published: form.published,
      archived: form.archived,
      updatedAt: serverTimestamp(),
    };

    if (editingDoc?.galleryImages) {
      payload.galleryImages = editingDoc.galleryImages.slice(0, 12);
    }

    setBusy(true);
    try {
      if (editingDoc) {
        const createdAtVal =
          editingDoc.createdAt instanceof Timestamp ? editingDoc.createdAt : serverTimestamp();
        await updateDoc(doc(db, 'adventureActivities', docId), {
          ...payload,
          createdAt: createdAtVal,
        });
        onFlash(t('admin.activitiesCms.messages.updated', { name }));
      } else {
        await setDoc(doc(db, 'adventureActivities', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onFlash(t('admin.activitiesCms.messages.added', { name }));
      }
      setShowForm(false);
      setEditingDoc(null);
      await loadAllActivities();
      await refreshPublicContent();
    } catch (error) {
      onError(error instanceof Error ? error.message : t('admin.activitiesCms.messages.saveFailed'));
      handleFirestoreError(error, OperationType.WRITE, `adventureActivities/${docId}`);
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (act: AdventureActivity) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'adventureActivities', act.id), {
        published: !act.published,
        updatedAt: serverTimestamp(),
      });
      await loadAllActivities();
      await refreshPublicContent();
      onFlash(t('admin.activitiesCms.messages.statusUpdated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.activitiesCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (act: AdventureActivity) => {
    setBusy(true);
    try {
      const nextArchived = !act.archived;
      await updateDoc(doc(db, 'adventureActivities', act.id), {
        archived: nextArchived,
        published: nextArchived ? false : act.published,
        updatedAt: serverTimestamp(),
      });
      await loadAllActivities();
      await refreshPublicContent();
      onFlash(t('admin.activitiesCms.messages.statusUpdated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.activitiesCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (act: AdventureActivity) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'adventureActivities', act.id));
      setPendingDelete(null);
      await loadAllActivities();
      await refreshPublicContent();
      onFlash(t('admin.activitiesCms.messages.deleted', { name: act.name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.activitiesCms.messages.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.activitiesCms.title')}</h2>
          <p className="text-xs text-[#5A625D] mt-1 tabular-nums">
            {t('admin.activitiesCms.stats', {
              total: stats.total,
              published: stats.published,
              draft: stats.draft,
              archived: stats.archived,
              verified: stats.verified,
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          {t('admin.activitiesCms.addButton')}
        </button>
      </div>

      <p className="text-xs text-[#1E4D6B] bg-[#F5F2EC] border border-[#1C201E]/10 px-4 py-3 leading-relaxed">
        {t('admin.activitiesCms.verificationNote')}
      </p>

      {!usingLiveDatabase && activities.length === 0 && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-5 text-sm text-[#5A625D]">
          {t('admin.activitiesCms.emptyHintLead')}{' '}
          <strong>{t('admin.activitiesCms.emptyHintStrong')}</strong>{' '}
          {t('admin.activitiesCms.emptyHintTail')}
        </div>
      )}

      {/* Editor Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1C201E]/10">
            <h3 className="font-display text-xl text-[#1A3C2F]">
              {editingDoc
                ? t('admin.activitiesCms.editTitle', { name: editingDoc.name })
                : t('admin.activitiesCms.newTitle')}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingDoc(null);
              }}
              aria-label={t('common.cancel')}
              className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.name')}
              </span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.slug')}
              </span>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.location')}
              </span>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.duration')}
              </span>
              <input
                type="text"
                required
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.shortDescription')}
              </span>
              <textarea
                rows={2}
                required
                value={form.shortDescription}
                onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.overview')}
              </span>
              <textarea
                rows={3}
                required
                value={form.overview}
                onChange={(e) => setForm({ ...form, overview: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#1C201E]/10">
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.eligibility')}
              </span>
              <textarea
                rows={2}
                value={form.eligibility}
                onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.seasonalAvailability')}
              </span>
              <textarea
                rows={2}
                value={form.seasonalAvailability}
                onChange={(e) => setForm({ ...form, seasonalAvailability: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.safetyRequirements')}
              </span>
              <textarea
                rows={3}
                value={form.safetyRequirements}
                onChange={(e) => setForm({ ...form, safetyRequirements: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.safetyDisclaimer')}
              </span>
              <textarea
                rows={3}
                value={form.safetyDisclaimer}
                onChange={(e) => setForm({ ...form, safetyDisclaimer: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.equipmentInfo')}
              </span>
              <textarea
                rows={3}
                value={form.equipmentInfo}
                onChange={(e) => setForm({ ...form, equipmentInfo: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.highlights')}
              </span>
              <textarea
                rows={3}
                value={form.highlights}
                onChange={(e) => setForm({ ...form, highlights: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* Pricing & Availability Verification */}
          <div className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.activitiesCms.fields.priceAmount')}
                </span>
                <input
                  type="number"
                  min={0}
                  value={form.indicativePriceNpr}
                  onChange={(e) => setForm({ ...form, indicativePriceNpr: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.priceCurrency')}
                </span>
                <select
                  value={form.priceCurrency}
                  onChange={(e) => setForm({ ...form, priceCurrency: e.target.value as CurrencyCode })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="NPR">NPR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="INR">INR</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.activitiesCms.fields.availabilityStatus')}
                </span>
                <select
                  value={form.availabilityStatus}
                  onChange={(e) =>
                    setForm({ ...form, availabilityStatus: e.target.value as AvailabilityStatus })
                  }
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="on_request">{t('common.availability.on_request')}</option>
                  <option value="open">{t('common.availability.open')}</option>
                  <option value="limited">{t('common.availability.limited')}</option>
                  <option value="sold_out">{t('common.availability.sold_out')}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.activitiesCms.fields.priceNote')}
                </span>
                <input
                  type="text"
                  value={form.priceNote}
                  onChange={(e) => setForm({ ...form, priceNote: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.priceVerified}
                  onChange={(e) => setForm({ ...form, priceVerified: e.target.checked })}
                />
                <span className="font-medium text-[#1A3C2F]">
                  {t('admin.activitiesCms.fields.priceVerified')}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.availabilityVerified}
                  onChange={(e) => setForm({ ...form, availabilityVerified: e.target.checked })}
                />
                <span className="font-medium text-[#1A3C2F]">
                  {t('admin.activitiesCms.fields.availabilityVerified')}
                </span>
              </label>
            </div>
          </div>

          {/* Image Picker */}
          <div className="space-y-3 pt-4 border-t border-[#1C201E]/10">
            <label className="block">
              <span className="text-xs font-medium block mb-1">
                {t('admin.activitiesCms.fields.imageUrl')}
              </span>
              <input
                type="text"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {IMAGE_CHOICES.map((img) => (
                <button
                  key={img.key}
                  type="button"
                  onClick={() => setForm({ ...form, imageUrl: img.url })}
                  className={`px-2.5 py-1 text-xs border cursor-pointer ${
                    form.imageUrl === img.url
                      ? 'border-[#1A3C2F] bg-[#1A3C2F] text-white'
                      : 'border-[#1C201E]/20 bg-white text-[#1C201E] hover:bg-[#F5F2EC]'
                  }`}
                >
                  {img.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visibility */}
          <div className="flex flex-wrap gap-6 pt-4 border-t border-[#1C201E]/10 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
              />
              <span>{t('admin.activitiesCms.fields.published')}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
              />
              <span>{t('admin.activitiesCms.fields.featured')}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.archived}
                onChange={(e) => setForm({ ...form, archived: e.target.checked })}
              />
              <span>{t('admin.activitiesCms.fields.archived')}</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-60 cursor-pointer"
            >
              {editingDoc
                ? t('admin.activitiesCms.actions.saveChanges')
                : t('admin.activitiesCms.actions.create')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingDoc(null);
              }}
              className="px-5 py-2.5 text-sm font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.activitiesCms.filters.searchPlaceholder')}
            aria-label={t('admin.activitiesCms.filters.searchAria')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#1C201E]/20 bg-white"
          />
        </div>
        <select
          aria-label={t('admin.packagesCms.filters.statusAria')}
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'published' | 'draft' | 'archived')
          }
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.packagesCms.filters.allStatuses')}</option>
          <option value="published">{t('admin.packagesCms.filters.published')}</option>
          <option value="draft">{t('admin.packagesCms.filters.draft')}</option>
          <option value="archived">{t('admin.packagesCms.filters.archived')}</option>
        </select>
      </div>

      {/* Activity Rows */}
      {loadingList ? (
        <p className="text-sm text-[#5A625D] py-8 text-center">
          {t('admin.activitiesCms.messages.loading')}
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.activitiesCms.messages.empty')}
        </p>
      ) : (
        <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
          {filtered.map((act) => (
            <div
              key={act.id}
              className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#5A625D] tabular-nums">
                  <span>{act.location}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{act.duration}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className={act.priceVerified ? 'text-[#1A3C2F] font-medium' : ''}>
                    {act.priceVerified && act.indicativePriceNpr > 0
                      ? `${t('admin.packagesCms.status.priceVerified')} (NPR ${act.indicativePriceNpr.toLocaleString()})`
                      : t('admin.packagesCms.status.pricePending')}
                  </span>
                  {act.availabilityVerified && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="text-[#1A3C2F] font-medium">
                        {t('admin.packagesCms.status.availVerified')}
                      </span>
                    </>
                  )}
                </p>
                <p className="font-semibold text-sm text-[#1C201E]">{act.name}</p>
                <p className="text-xs text-[#5A625D]">
                  {act.archived
                    ? t('admin.packagesCms.status.archived')
                    : act.published
                      ? t('admin.packagesCms.status.published')
                      : t('admin.packagesCms.status.draft')}
                  {act.featured ? ` · ${t('admin.packagesCms.status.featured')}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEdit(act)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.activitiesCms.actions.edit')}
                </button>
                {!act.archived && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => togglePublish(act)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    {act.published ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.activitiesCms.actions.unpublish')}
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.activitiesCms.actions.publish')}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleArchive(act)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  {act.archived ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.activitiesCms.actions.restore')}
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.activitiesCms.actions.archive')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingDelete(act)}
                  aria-label={t('admin.activitiesCms.actions.deleteAria', { name: act.name })}
                  className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : undefined}
        message={
          pendingDelete
            ? `This will permanently delete the adventure activity "${pendingDelete.name}". Consider archiving it instead if you may need it later.`
            : undefined
        }
        destructive
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void handleDelete(pendingDelete);
        }}
      />
    </div>
  );
}
