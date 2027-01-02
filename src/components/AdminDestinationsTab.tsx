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
import { Archive, Eye, EyeOff, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { REGION_GROUPS } from '../data/destinationsDirectory';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeString, toSlug } from '../lib/firestoreValidation';
import { Destination, DestinationCategory, DifficultyLevel, TravelPackage } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminDestinationsTabProps {
  packages: TravelPackage[];
  usingLiveDatabase: boolean;
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const IMAGE_CHOICES: { key: string; label: string; url: string }[] = [
  { key: 'everest', label: 'Everest / Khumbu', url: IMAGES.everest },
  { key: 'annapurna', label: 'Annapurna Trail', url: IMAGES.annapurna },
  { key: 'mardi', label: 'Mardi / Poon Hill', url: IMAGES.mardi },
  { key: 'langtang', label: 'Langtang Valley', url: IMAGES.langtang },
  { key: 'manaslu', label: 'Manaslu Circuit', url: IMAGES.manaslu },
  { key: 'mustang', label: 'Upper Mustang', url: IMAGES.mustang },
  { key: 'kathmandu', label: 'Kathmandu Valley', url: IMAGES.kathmandu },
  { key: 'pokhara', label: 'Pokhara & Phewa', url: IMAGES.pokhara },
  { key: 'chitwan', label: 'Chitwan Wildlife', url: IMAGES.chitwan },
  { key: 'lumbini', label: 'Lumbini Sacred', url: IMAGES.lumbini },
  { key: 'janakpur', label: 'Janakpur Temple', url: IMAGES.janakpur },
];

type DurationRange = '' | '1d' | '2-4d' | '5-8d' | '9plus';
type DifficultyChoice = '' | DifficultyLevel | 'Not Applicable';

interface DestinationFormState {
  name: string;
  slug: string;
  regionGroup: string;
  region: string;
  category: DestinationCategory;
  elevationM: string;
  lat: string;
  lng: string;
  bestSeason: string;
  durationLabel: string;
  durationDaysRange: DurationRange;
  difficulty: DifficultyChoice;
  summary: string;
  description: string;
  geographicalLocation: string;
  popularActivities: string;
  attractions: string;
  thingsToDo: string;
  howToReach: string;
  accommodationOptions: string;
  localCulture: string;
  travelTips: string;
  safetyInfo: string;
  relatedPackageSlugs: string[];
  imageUrl: string;
  seoTitle: string;
  seoDescription: string;
  featured: boolean;
  published: boolean;
  archived: boolean;
}

const EMPTY_FORM: DestinationFormState = {
  name: '',
  slug: '',
  regionGroup: REGION_GROUPS[0],
  region: '',
  category: 'himalaya',
  elevationM: '1400',
  lat: '',
  lng: '',
  bestSeason: 'Oct–Nov & Mar–May',
  durationLabel: '3–5 Days',
  durationDaysRange: '2-4d',
  difficulty: 'Moderate',
  summary: '',
  description: '',
  geographicalLocation: '',
  popularActivities: '',
  attractions: '',
  thingsToDo: '',
  howToReach: '',
  accommodationOptions: '',
  localCulture: '',
  travelTips: '',
  safetyInfo: '',
  relatedPackageSlugs: [],
  imageUrl: IMAGES.everest,
  seoTitle: '',
  seoDescription: '',
  featured: false,
  published: true,
  archived: false,
};

function parseCsvList(raw: string, maxItems: number, maxLen = 120): string[] {
  return raw
    .split(',')
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function parseLineList(raw: string, maxItems: number, maxLen = 220): string[] {
  return raw
    .split('\n')
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function AdminDestinationsTab({
  packages,
  usingLiveDatabase,
  refreshPublicContent,
  onFlash,
  onError,
}: AdminDestinationsTabProps) {
  const { t } = useApp();
  const [allDests, setAllDests] = useState<Destination[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Destination | null>(null);

  const [editingDoc, setEditingDoc] = useState<Destination | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DestinationFormState>(EMPTY_FORM);

  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');

  const loadAllDestinations = useCallback(async () => {
    setLoadingList(true);
    try {
      const snap = await getDocs(collection(db, 'destinations'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Destination, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setAllDests(list);
    } catch (err) {
      console.error('Admin destinations load failed:', err);
      onError(t('admin.destinationsCms.messages.loadFailed'));
    } finally {
      setLoadingList(false);
    }
  }, [onError, t]);

  useEffect(() => {
    loadAllDestinations();
  }, [loadAllDestinations]);

  const filteredList = useMemo(() => {
    return allDests.filter((d) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !d.name.toLowerCase().includes(q) &&
          !d.slug.toLowerCase().includes(q) &&
          !d.region.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (regionFilter !== 'all' && d.regionGroup !== regionFilter) return false;
      if (statusFilter === 'published' && (!d.published || d.archived)) return false;
      if (statusFilter === 'draft' && (d.published || d.archived)) return false;
      if (statusFilter === 'archived' && !d.archived) return false;
      return true;
    });
  }, [allDests, search, regionFilter, statusFilter]);

  const openNewForm = () => {
    setEditingDoc(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEditForm = (d: Destination) => {
    setEditingDoc(d);
    setForm({
      name: d.name || '',
      slug: d.slug || '',
      regionGroup: d.regionGroup || REGION_GROUPS[0],
      region: d.region || '',
      category: d.category || 'himalaya',
      elevationM: d.elevationM !== undefined ? String(d.elevationM) : '',
      lat: d.lat !== undefined ? String(d.lat) : '',
      lng: d.lng !== undefined ? String(d.lng) : '',
      bestSeason: d.bestSeason || '',
      durationLabel: d.durationLabel || '',
      durationDaysRange: d.durationDaysRange || '',
      difficulty: d.difficulty || '',
      summary: d.summary || '',
      description: d.description || '',
      geographicalLocation: d.geographicalLocation || '',
      popularActivities: (d.popularActivities || []).join(', '),
      attractions: (d.attractions || []).join('\n'),
      thingsToDo: (d.thingsToDo || []).join('\n'),
      howToReach: d.howToReach || '',
      accommodationOptions: d.accommodationOptions || '',
      localCulture: d.localCulture || '',
      travelTips: (d.travelTips || []).join('\n'),
      safetyInfo: d.safetyInfo || '',
      relatedPackageSlugs: d.relatedPackageSlugs || [],
      imageUrl: d.imageUrl || IMAGES.everest,
      seoTitle: d.seoTitle || '',
      seoDescription: d.seoDescription || '',
      featured: Boolean(d.featured),
      published: d.published !== false,
      archived: Boolean(d.archived),
    });
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingDoc(null);
    setForm(EMPTY_FORM);
  };

  const toggleRelatedPackage = (slug: string) => {
    setForm((prev) => {
      const exists = prev.relatedPackageSlugs.includes(slug);
      return {
        ...prev,
        relatedPackageSlugs: exists
          ? prev.relatedPackageSlugs.filter((s) => s !== slug)
          : [...prev.relatedPackageSlugs, slug].slice(0, 12),
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeString(form.name, 120);
    const cleanSlug = toSlug(form.slug.trim() || cleanName);
    const cleanRegion = sanitizeString(form.region || form.regionGroup, 100);
    const cleanSummary = sanitizeString(form.summary, 360);

    if (cleanName.length < 2) {
      onError(t('admin.destinationsCms.messages.nameInvalid'));
      return;
    }
    if (cleanSlug.length < 2) {
      onError(t('admin.destinationsCms.messages.slugInvalid'));
      return;
    }
    if (!cleanSummary) {
      onError(t('admin.destinationsCms.messages.summaryRequired'));
      return;
    }

    const payload: Record<string, unknown> = {
      slug: cleanSlug,
      name: cleanName,
      regionGroup: sanitizeString(form.regionGroup, 100),
      region: cleanRegion,
      category: form.category,
      bestSeason: sanitizeString(form.bestSeason, 120),
      durationLabel: sanitizeString(form.durationLabel, 80),
      summary: cleanSummary,
      description: sanitizeString(form.description, 4000),
      geographicalLocation: sanitizeString(form.geographicalLocation, 400),
      popularActivities: parseCsvList(form.popularActivities, 12, 80),
      attractions: parseLineList(form.attractions, 15, 180),
      thingsToDo: parseLineList(form.thingsToDo, 15, 180),
      howToReach: sanitizeString(form.howToReach, 1000),
      accommodationOptions: sanitizeString(form.accommodationOptions, 800),
      localCulture: sanitizeString(form.localCulture, 1000),
      travelTips: parseLineList(form.travelTips, 15, 220),
      safetyInfo: sanitizeString(form.safetyInfo, 1000),
      relatedPackageSlugs: form.relatedPackageSlugs.slice(0, 12),
      imageUrl: sanitizeString(form.imageUrl, 500),
      seoTitle: sanitizeString(form.seoTitle, 160),
      seoDescription: sanitizeString(form.seoDescription, 320),
      featured: form.featured,
      published: form.published,
      archived: form.archived,
      updatedAt: serverTimestamp(),
    };

    const elevNum = form.elevationM.trim() !== '' ? Number(form.elevationM) : NaN;
    if (Number.isFinite(elevNum)) payload.elevationM = elevNum;

    const latNum = form.lat.trim() !== '' ? Number(form.lat) : NaN;
    if (Number.isFinite(latNum)) payload.lat = latNum;

    const lngNum = form.lng.trim() !== '' ? Number(form.lng) : NaN;
    if (Number.isFinite(lngNum)) payload.lng = lngNum;

    if (form.durationDaysRange) {
      payload.durationDaysRange = form.durationDaysRange;
    }
    if (form.difficulty) {
      payload.difficulty = form.difficulty;
    }

    setBusy(true);
    try {
      if (editingDoc) {
        const existingCreated =
          editingDoc.createdAt instanceof Timestamp ? editingDoc.createdAt : serverTimestamp();
        if (editingDoc.faqs && editingDoc.faqs.length > 0) {
          payload.faqs = editingDoc.faqs.slice(0, 15);
        }
        if (editingDoc.highlights && editingDoc.highlights.length > 0) {
          payload.highlights = editingDoc.highlights.slice(0, 15);
        }
        if (editingDoc.galleryImages && editingDoc.galleryImages.length > 0) {
          payload.galleryImages = editingDoc.galleryImages.slice(0, 12);
        }
        const docRef = doc(db, 'destinations', editingDoc.id);
        await setDoc(docRef, {
          ...payload,
          createdAt: existingCreated,
        });
        onFlash(t('admin.destinationsCms.messages.updated', { name: cleanName }));
      } else {
        const docId = `dest-${cleanSlug}-${Date.now().toString(36).slice(-4)}`.slice(0, 120);
        await setDoc(doc(db, 'destinations', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onFlash(t('admin.destinationsCms.messages.added', { name: cleanName }));
      }
      closeForm();
      await Promise.all([loadAllDestinations(), refreshPublicContent()]);
    } catch (error) {
      onError(error instanceof Error ? error.message : t('admin.destinationsCms.messages.saveFailed'));
      handleFirestoreError(error, OperationType.WRITE, 'destinations');
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (d: Destination) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'destinations', d.id), {
        published: !d.published,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAllDestinations(), refreshPublicContent()]);
      onFlash(
        t(
          d.published
            ? 'admin.destinationsCms.messages.statusUnpublish'
            : 'admin.destinationsCms.messages.statusPublish',
          { name: d.name },
        ),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.destinationsCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (d: Destination) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'destinations', d.id), {
        archived: !d.archived,
        published: d.archived ? d.published : false,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAllDestinations(), refreshPublicContent()]);
      onFlash(
        t(
          d.archived
            ? 'admin.destinationsCms.messages.statusRestore'
            : 'admin.destinationsCms.messages.statusArchive',
          { name: d.name },
        ),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.destinationsCms.messages.archiveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (d: Destination) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'destinations', d.id));
      setPendingDelete(null);
      await Promise.all([loadAllDestinations(), refreshPublicContent()]);
      onFlash(t('admin.destinationsCms.messages.deleted', { name: d.name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.destinationsCms.messages.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const stats = useMemo(() => {
    const published = allDests.filter((d) => d.published && !d.archived).length;
    const draft = allDests.filter((d) => !d.published && !d.archived).length;
    const archived = allDests.filter((d) => d.archived).length;
    return { total: allDests.length, published, draft, archived };
  }, [allDests]);

  return (
    <div className="space-y-8">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.destinationsCms.title')}</h2>
          <p className="text-xs text-[#5A625D] mt-1 tabular-nums">
            {t('admin.destinationsCms.stats', stats)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!showForm && (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t('admin.destinationsCms.addButton')}
            </button>
          )}
        </div>
      </div>

      {!usingLiveDatabase && allDests.length === 0 && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-5 text-sm text-[#5A625D] leading-relaxed">
          {t('admin.destinationsCms.emptyHintLead')}{' '}
          <strong className="text-[#1A3C2F]">{t('admin.destinationsCms.emptyHintStrong')}</strong>{' '}
          {t('admin.destinationsCms.emptyHintTail')}
        </div>
      )}

      {/* Add / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1C201E]/12 pb-3">
            <h3 className="font-display text-xl text-[#1A3C2F]">
              {editingDoc
                ? t('admin.destinationsCms.editTitle', { name: editingDoc.name })
                : t('admin.destinationsCms.newTitle')}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              className="inline-flex items-center gap-1 text-xs text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('common.cancel')}
            </button>
          </div>

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.name')}</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                placeholder={t('admin.destinationsCms.fields.namePlaceholder')}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.slug')}</span>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                placeholder={t('admin.destinationsCms.fields.slugPlaceholder')}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.regionGroup')}</span>
              <select
                value={form.regionGroup}
                onChange={(e) => setForm({ ...form, regionGroup: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              >
                {REGION_GROUPS.map((rg) => (
                  <option key={rg} value={rg}>
                    {rg}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.subRegion')}</span>
              <input
                type="text"
                required
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                placeholder={t('admin.destinationsCms.fields.subRegionPlaceholder')}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.type')}</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as DestinationCategory })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              >
                <option value="himalaya">{t('common.destinationTypes.himalaya')}</option>
                <option value="heritage">{t('common.destinationTypes.heritage')}</option>
                <option value="lakes">{t('common.destinationTypes.lakes')}</option>
                <option value="wildlife">{t('common.destinationTypes.wildlife')}</option>
                <option value="pilgrimage">{t('common.destinationTypes.pilgrimage')}</option>
                <option value="international">{t('common.destinationTypes.international')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.difficulty')}</span>
              <select
                value={form.difficulty}
                onChange={(e) => setForm({ ...form, difficulty: e.target.value as DifficultyChoice })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              >
                <option value="">{t('admin.destinationsCms.fields.notSpecified')}</option>
                <option value="Not Applicable">{t('common.difficulties.Not Applicable')}</option>
                <option value="Easy">{t('common.difficulties.Easy')}</option>
                <option value="Moderate">{t('common.difficulties.Moderate')}</option>
                <option value="Challenging">{t('common.difficulties.Challenging')}</option>
                <option value="Strenuous">{t('common.difficulties.Strenuous')}</option>
              </select>
            </label>
          </div>

          {/* Logistics & Coordinates */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.elevation')}</span>
              <input
                type="number"
                value={form.elevationM}
                onChange={(e) => setForm({ ...form, elevationM: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.lat')}</span>
              <input
                type="number"
                step="any"
                value={form.lat}
                onChange={(e) => setForm({ ...form, lat: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                placeholder="27.7172"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.lng')}</span>
              <input
                type="number"
                step="any"
                value={form.lng}
                onChange={(e) => setForm({ ...form, lng: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                placeholder="85.3240"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.durationLabel')}</span>
              <input
                type="text"
                value={form.durationLabel}
                onChange={(e) => setForm({ ...form, durationLabel: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                placeholder={t('admin.destinationsCms.fields.durationPlaceholder')}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.durationBucket')}</span>
              <select
                value={form.durationDaysRange}
                onChange={(e) =>
                  setForm({ ...form, durationDaysRange: e.target.value as DurationRange })
                }
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              >
                <option value="">{t('common.durationBuckets.unspecified')}</option>
                <option value="1d">{t('common.durationBuckets.1d')}</option>
                <option value="2-4d">{t('common.durationBuckets.2-4d')}</option>
                <option value="5-8d">{t('common.durationBuckets.5-8d')}</option>
                <option value="9plus">{t('common.durationBuckets.9plus')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.bestSeason')}</span>
              <input
                type="text"
                value={form.bestSeason}
                onChange={(e) => setForm({ ...form, bestSeason: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                placeholder={t('admin.destinationsCms.fields.bestSeasonPlaceholder')}
              />
            </label>
          </div>

          {/* Image Selection */}
          <div className="space-y-2.5">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.imageUrl')}</span>
              <input
                type="text"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                placeholder={t('admin.destinationsCms.fields.imageUrlPlaceholder')}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {IMAGE_CHOICES.map((choice) => {
                const selected = form.imageUrl === choice.url;
                return (
                  <button
                    key={choice.key}
                    type="button"
                    onClick={() => setForm({ ...form, imageUrl: choice.url })}
                    className={`px-2.5 py-1.5 text-xs border cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#1A3C2F] text-white border-[#1A3C2F]'
                        : 'bg-white text-[#5A625D] border-[#1C201E]/20 hover:border-[#1A3C2F]'
                    }`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Descriptions */}
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.summary')}</span>
              <textarea
                required
                rows={2}
                maxLength={360}
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.description')}</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.geoLocation')}</span>
                <textarea
                  rows={2}
                  value={form.geographicalLocation}
                  onChange={(e) => setForm({ ...form, geographicalLocation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.howToReach')}</span>
                <textarea
                  rows={2}
                  value={form.howToReach}
                  onChange={(e) => setForm({ ...form, howToReach: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.accommodation')}</span>
                <textarea
                  rows={2}
                  value={form.accommodationOptions}
                  onChange={(e) => setForm({ ...form, accommodationOptions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.localCulture')}</span>
                <textarea
                  rows={2}
                  value={form.localCulture}
                  onChange={(e) => setForm({ ...form, localCulture: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.safetyInfo')}</span>
              <textarea
                rows={2}
                value={form.safetyInfo}
                onChange={(e) => setForm({ ...form, safetyInfo: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* Lists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.activities')}</span>
              <input
                type="text"
                value={form.popularActivities}
                onChange={(e) => setForm({ ...form, popularActivities: e.target.value })}
                placeholder={t('admin.destinationsCms.fields.activitiesPlaceholder')}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.attractions')}</span>
              <textarea
                rows={3}
                value={form.attractions}
                onChange={(e) => setForm({ ...form, attractions: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.thingsToDo')}</span>
              <textarea
                rows={3}
                value={form.thingsToDo}
                onChange={(e) => setForm({ ...form, thingsToDo: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.travelTips')}</span>
              <textarea
                rows={3}
                value={form.travelTips}
                onChange={(e) => setForm({ ...form, travelTips: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* Related Packages */}
          <div className="space-y-2 border-t border-[#1C201E]/10 pt-4">
            <span className="text-xs font-medium block">
              {t('admin.destinationsCms.fields.relatedPackages', {
                count: form.relatedPackageSlugs.length,
              })}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto bg-white border border-[#1C201E]/15 p-3">
              {packages.map((pkg) => {
                const checked = form.relatedPackageSlugs.includes(pkg.slug);
                return (
                  <label
                    key={pkg.id}
                    className="flex items-start gap-2 text-xs cursor-pointer hover:text-[#1A3C2F]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRelatedPackage(pkg.slug)}
                      className="mt-0.5 accent-[#1A3C2F]"
                    />
                    <span>
                      {pkg.title}{' '}
                      <span className="text-[#5A625D]">({t(`common.categories.${pkg.category}`)})</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* SEO Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#1C201E]/10 pt-4">
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.seoTitle')}</span>
              <input
                type="text"
                maxLength={160}
                value={form.seoTitle}
                onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
                placeholder={t('admin.destinationsCms.fields.seoTitlePlaceholder')}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.destinationsCms.fields.seoDescription')}</span>
              <input
                type="text"
                maxLength={320}
                value={form.seoDescription}
                onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
                placeholder={t('admin.destinationsCms.fields.seoDescriptionPlaceholder')}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* Visibility Flags */}
          <div className="flex flex-wrap items-center gap-6 border-t border-[#1C201E]/10 pt-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
                className="accent-[#1A3C2F]"
              />
              {t('admin.destinationsCms.fields.published')}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                className="accent-[#1A3C2F]"
              />
              {t('admin.destinationsCms.fields.featured')}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.archived}
                onChange={(e) => setForm({ ...form, archived: e.target.checked })}
                className="accent-[#1A3C2F]"
              />
              {t('admin.destinationsCms.fields.archived')}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-60 cursor-pointer"
            >
              {editingDoc
                ? t('admin.destinationsCms.actions.saveChanges')
                : t('admin.destinationsCms.actions.create')}
            </button>
            <button
              type="button"
              onClick={closeForm}
              className="px-5 py-2.5 text-sm font-medium border border-[#1C201E]/25 hover:bg-white cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-[#1C201E]/10 p-4">
        <div className="relative">
          <Search
            className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.destinationsCms.filters.searchPlaceholder')}
            aria-label={t('admin.destinationsCms.filters.searchAria')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#1C201E]/20 focus:border-[#1A3C2F] focus:outline-none"
          />
        </div>
        <select
          aria-label={t('admin.destinationsCms.filters.regionAria')}
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="border border-[#1C201E]/20 px-3 py-2 text-sm bg-white"
        >
          <option value="all">{t('destinations.allRegions')}</option>
          {REGION_GROUPS.map((rg) => (
            <option key={rg} value={rg}>
              {rg}
            </option>
          ))}
        </select>
        <select
          aria-label={t('admin.destinationsCms.filters.statusAria')}
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'published' | 'draft' | 'archived')
          }
          className="border border-[#1C201E]/20 px-3 py-2 text-sm bg-white"
        >
          <option value="all">{t('admin.destinationsCms.filters.allStatuses')}</option>
          <option value="published">{t('admin.destinationsCms.filters.published')}</option>
          <option value="draft">{t('admin.destinationsCms.filters.draft')}</option>
          <option value="archived">{t('admin.destinationsCms.filters.archived')}</option>
        </select>
      </div>

      {/* Directory Table */}
      {loadingList ? (
        <p className="text-sm text-[#5A625D] py-8 text-center">
          {t('admin.destinationsCms.messages.loading')}
        </p>
      ) : filteredList.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.destinationsCms.messages.empty')}
        </p>
      ) : (
        <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
          {filteredList.map((d) => {
            const statusKey = d.archived ? 'archived' : d.published ? 'published' : 'draft';
            const statusColor = d.archived
              ? 'text-[#5A625D]'
              : d.published
              ? 'text-[#1A3C2F]'
              : 'text-[#B45309]';

            return (
              <div
                key={d.id}
                className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  d.archived ? 'opacity-65' : ''
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="font-semibold text-sm text-[#1C201E]">{d.name}</p>
                    <span className={`text-xs font-medium ${statusColor}`}>
                      {t(`admin.destinationsCms.status.${statusKey}`)}
                    </span>
                    {d.featured && (
                      <span className="text-xs text-[#1E4D6B]">
                        {t('admin.destinationsCms.status.featured')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#5A625D] tabular-nums">
                    {d.regionGroup || d.region} · /{d.slug}
                    {d.elevationM !== undefined
                      ? ` · ${t('common.elevationMeters', { value: d.elevationM.toLocaleString() })}`
                      : ''}
                    {d.durationLabel ? ` · ${d.durationLabel}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditForm(d)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/20 hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {t('admin.destinationsCms.actions.edit')}
                  </button>
                  {!d.archived && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => togglePublish(d)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/20 hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      {d.published ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {t('admin.destinationsCms.actions.unpublish')}
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {t('admin.destinationsCms.actions.publish')}
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleArchive(d)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/20 hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    {d.archived ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {t('admin.destinationsCms.actions.restore')}
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {t('admin.destinationsCms.actions.archive')}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingDelete(d)}
                    aria-label={t('admin.destinationsCms.actions.deleteAria', { name: d.name })}
                    className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : undefined}
        message={
          pendingDelete
            ? `This will permanently delete the destination "${pendingDelete.name}" from the directory. Consider archiving it instead if you may need it later.`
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
