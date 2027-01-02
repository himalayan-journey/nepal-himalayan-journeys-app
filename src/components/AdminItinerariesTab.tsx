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
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeString, toSlug } from '../lib/firestoreValidation';
import { exportItineraryToPdf } from '../lib/itineraryPdf';
import {
  ItineraryDay,
  ItineraryStatus,
  ItineraryTemplate,
  PackageCategory,
  TravelPackage,
} from '../types';
import { ItineraryTimeline } from './ItineraryTimeline';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminItinerariesTabProps {
  packages: TravelPackage[];
  usingLiveDatabase: boolean;
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const IMAGE_CHOICES: { key: string; label: string; url: string }[] = [
  { key: 'kathmandu', label: 'Kathmandu', url: IMAGES.kathmandu },
  { key: 'pokhara', label: 'Pokhara', url: IMAGES.pokhara },
  { key: 'chitwan', label: 'Chitwan', url: IMAGES.chitwan },
  { key: 'everest', label: 'Everest', url: IMAGES.everest },
  { key: 'annapurna', label: 'Annapurna', url: IMAGES.annapurna },
  { key: 'mardi', label: 'Mardi / Poon', url: IMAGES.mardi },
  { key: 'langtang', label: 'Langtang', url: IMAGES.langtang },
  { key: 'manaslu', label: 'Manaslu', url: IMAGES.manaslu },
  { key: 'mustang', label: 'Mustang', url: IMAGES.mustang },
  { key: 'lumbini', label: 'Lumbini', url: IMAGES.lumbini },
];

interface EditableDay {
  uid: string;
  title: string;
  description: string;
  destination: string;
  startPoint: string;
  endPoint: string;
  transportation: string;
  activitiesText: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  accommodation: string;
  walkingDuration: string;
  drivingDuration: string;
  approxDistance: string;
  distanceVerified: boolean;
  altitudeM: string;
  elevationVerified: boolean;
  importantNotes: string;
  imagesText: string;
  expanded: boolean;
}

function makeUid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyDay(expanded = true): EditableDay {
  return {
    uid: makeUid(),
    title: '',
    description: '',
    destination: '',
    startPoint: '',
    endPoint: '',
    transportation: '',
    activitiesText: '',
    breakfast: '',
    lunch: '',
    dinner: '',
    accommodation: '',
    walkingDuration: '',
    drivingDuration: '',
    approxDistance: '',
    distanceVerified: false,
    altitudeM: '',
    elevationVerified: false,
    importantNotes: '',
    imagesText: '',
    expanded,
  };
}

function dayToEditable(d: ItineraryDay, idx: number): EditableDay {
  return {
    uid: makeUid(),
    title: d.title ?? '',
    description: d.description ?? '',
    destination: d.destination ?? '',
    startPoint: d.startPoint ?? '',
    endPoint: d.endPoint ?? '',
    transportation: d.transportation ?? '',
    activitiesText: (d.activities ?? []).join('\n'),
    breakfast: d.breakfast ?? '',
    lunch: d.lunch ?? '',
    dinner: d.dinner ?? d.meals ?? '',
    accommodation: d.accommodation ?? '',
    walkingDuration: d.walkingDuration ?? '',
    drivingDuration: d.drivingDuration ?? '',
    approxDistance: d.approxDistance ?? '',
    distanceVerified: Boolean(d.distanceVerified),
    altitudeM: d.altitudeM !== undefined && d.altitudeM > 0 ? String(d.altitudeM) : '',
    elevationVerified: Boolean(d.elevationVerified),
    importantNotes: d.importantNotes ?? '',
    imagesText: (d.images ?? []).join('\n'),
    expanded: idx === 0,
  };
}

function parseLines(raw: string, maxItems: number, maxLen = 300): string[] {
  return raw
    .split('\n')
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function editableToItineraryDays(days: EditableDay[]): ItineraryDay[] {
  return days
    .filter((d) => d.title.trim().length > 0)
    .slice(0, 60)
    .map((d, idx) => {
      const cleaned: ItineraryDay = {
        day: idx + 1,
        title: sanitizeString(d.title, 160),
        description: sanitizeString(d.description, 1500),
        destination: sanitizeString(d.destination, 120),
        startPoint: sanitizeString(d.startPoint, 120),
        endPoint: sanitizeString(d.endPoint, 120),
        transportation: sanitizeString(d.transportation, 200),
        activities: parseLines(d.activitiesText, 20, 220),
        breakfast: sanitizeString(d.breakfast, 120),
        lunch: sanitizeString(d.lunch, 120),
        dinner: sanitizeString(d.dinner, 120),
        accommodation: sanitizeString(d.accommodation, 180),
        walkingDuration: sanitizeString(d.walkingDuration, 100),
        drivingDuration: sanitizeString(d.drivingDuration, 120),
        approxDistance: sanitizeString(d.approxDistance, 80),
        distanceVerified: Boolean(d.distanceVerified),
        altitudeM: d.altitudeM ? Math.max(0, Number(d.altitudeM) || 0) : 0,
        elevationVerified: Boolean(d.elevationVerified),
        importantNotes: sanitizeString(d.importantNotes, 800),
        images: parseLines(d.imagesText, 8, 500),
      };
      return cleaned;
    });
}

export function AdminItinerariesTab({
  packages,
  usingLiveDatabase,
  refreshPublicContent,
  onFlash,
  onError,
}: AdminItinerariesTabProps) {
  const { settings, t } = useApp();
  const [items, setItems] = useState<ItineraryTemplate[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ItineraryTemplate | null>(null);

  const [editingDoc, setEditingDoc] = useState<ItineraryTemplate | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [previewData, setPreviewData] = useState<{
    title: string;
    subtitle?: string;
    region?: string;
    overview?: string;
    dataVerified?: boolean;
    verificationNote?: string;
    days: ItineraryDay[];
  } | null>(null);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [overview, setOverview] = useState('');
  const [packageId, setPackageId] = useState('');
  const [category, setCategory] = useState<PackageCategory>('tour');
  const [region, setRegion] = useState('');
  const [isTemplate, setIsTemplate] = useState(false);
  const [dataVerified, setDataVerified] = useState(false);
  const [verificationNote, setVerificationNote] = useState('');
  const [days, setDays] = useState<EditableDay[]>([createEmptyDay(true)]);

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  const loadAllItineraries = useCallback(async () => {
    setLoadingList(true);
    try {
      const snap = await getDocs(collection(db, 'itineraries'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ItineraryTemplate, 'id'>) }))
        .sort((a, b) => a.title.localeCompare(b.title));
      setItems(list);
    } catch (err) {
      console.error('Admin itineraries load failed:', err);
      onError(t('admin.itinerariesCms.messages.loadFailed'));
    } finally {
      setLoadingList(false);
    }
  }, [onError, t]);

  useEffect(() => {
    loadAllItineraries();
  }, [loadAllItineraries]);

  const stats = useMemo(() => {
    const published = items.filter((it) => it.published).length;
    const draft = items.length - published;
    const templates = items.filter((it) => it.isTemplate).length;
    return { total: items.length, published, draft, templates };
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (statusFilter === 'published' && !it.published) return false;
      if (statusFilter === 'draft' && it.published) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !it.title.toLowerCase().includes(q) &&
          !(it.packageTitle ?? '').toLowerCase().includes(q) &&
          !(it.region ?? '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, statusFilter, search]);

  const openCreate = () => {
    setEditingDoc(null);
    setTitle('');
    setSlug('');
    setSubtitle('');
    setOverview('');
    setPackageId('');
    setCategory('tour');
    setRegion('');
    setIsTemplate(false);
    setDataVerified(false);
    setVerificationNote('');
    setDays([createEmptyDay(true)]);
    setShowBuilder(true);
  };

  const openEdit = (it: ItineraryTemplate) => {
    setEditingDoc(it);
    setTitle(it.title);
    setSlug(it.slug);
    setSubtitle(it.subtitle ?? '');
    setOverview(it.overview ?? '');
    setPackageId(it.packageId ?? '');
    setCategory(it.category ?? 'tour');
    setRegion(it.region ?? '');
    setIsTemplate(Boolean(it.isTemplate));
    setDataVerified(Boolean(it.dataVerified));
    setVerificationNote(it.verificationNote ?? '');
    setDays(
      it.days && it.days.length > 0
        ? it.days.map((d, idx) => dayToEditable(d, idx))
        : [createEmptyDay(true)],
    );
    setShowBuilder(true);
  };

  const updateDay = (uid: string, patch: Partial<EditableDay>) => {
    setDays((prev) => prev.map((d) => (d.uid === uid ? { ...d, ...patch } : d)));
  };

  const moveDay = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= days.length || fromIdx === toIdx) return;
    setDays((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const duplicateDay = (idx: number) => {
    setDays((prev) => {
      const copy: EditableDay = {
        ...prev[idx],
        uid: makeUid(),
        expanded: true,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const removeDay = (uid: string) => {
    setDays((prev) => (prev.length > 1 ? prev.filter((d) => d.uid !== uid) : prev));
  };

  const appendImageUrl = (uid: string, url: string) => {
    setDays((prev) =>
      prev.map((d) => {
        if (d.uid !== uid) return d;
        const lines = d.imagesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        if (lines.includes(url)) return d;
        return { ...d, imagesText: [...lines, url].join('\n') };
      }),
    );
  };

  const saveItinerary = async (targetStatus: ItineraryStatus) => {
    const cleanTitle = sanitizeString(title, 160);
    if (cleanTitle.length < 3) return onError(t('admin.itinerariesCms.messages.titleInvalid'));
    const cleanSlug = toSlug(slug || cleanTitle);
    if (cleanSlug.length < 2) return onError(t('admin.itinerariesCms.messages.slugInvalid'));
    const cleanedDays = editableToItineraryDays(days);
    if (cleanedDays.length === 0) return onError(t('admin.itinerariesCms.messages.dayRequired'));

    const linkedPkg = packages.find((p) => p.id === packageId);
    const docId = editingDoc
      ? editingDoc.id
      : `itin-${cleanSlug.slice(0, 56)}-${Date.now().toString(36).slice(-4)}`;

    const payload: Record<string, unknown> = {
      slug: cleanSlug,
      title: cleanTitle,
      subtitle: sanitizeString(subtitle, 300),
      overview: sanitizeString(overview, 3000),
      packageId: linkedPkg ? linkedPkg.id : '',
      packageSlug: linkedPkg ? linkedPkg.slug : '',
      packageTitle: linkedPkg ? sanitizeString(linkedPkg.title, 160) : '',
      category,
      region: sanitizeString(region, 120),
      isTemplate,
      dataVerified,
      verificationNote: sanitizeString(verificationNote, 500),
      days: cleanedDays,
      status: targetStatus,
      published: targetStatus === 'published',
      updatedAt: serverTimestamp(),
    };

    setBusy(true);
    try {
      if (editingDoc) {
        const createdAtVal =
          editingDoc.createdAt instanceof Timestamp ? editingDoc.createdAt : serverTimestamp();
        await updateDoc(doc(db, 'itineraries', docId), {
          ...payload,
          createdAt: createdAtVal,
        });
      } else {
        await setDoc(doc(db, 'itineraries', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
      setShowBuilder(false);
      setEditingDoc(null);
      await loadAllItineraries();
      await refreshPublicContent();
      onFlash(
        targetStatus === 'published'
          ? t('admin.itinerariesCms.messages.published', { name: cleanTitle })
          : t('admin.itinerariesCms.messages.savedDraft', { name: cleanTitle }),
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : t('admin.itinerariesCms.messages.saveFailed'));
      handleFirestoreError(error, OperationType.WRITE, `itineraries/${docId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateTemplate = async (it: ItineraryTemplate) => {
    setBusy(true);
    try {
      const suffix = Date.now().toString(36).slice(-4);
      const copyId = `itin-${it.slug.slice(0, 48)}-copy-${suffix}`;
      const copySlug = toSlug(`${it.slug}-copy-${suffix}`);
      const copyTitle = sanitizeString(`${it.title} (Copy)`, 160);
      await setDoc(doc(db, 'itineraries', copyId), {
        slug: copySlug,
        title: copyTitle,
        subtitle: it.subtitle ?? '',
        overview: it.overview ?? '',
        packageId: '',
        packageSlug: '',
        packageTitle: '',
        category: it.category ?? 'tour',
        region: it.region ?? '',
        isTemplate: Boolean(it.isTemplate),
        dataVerified: false,
        verificationNote: it.verificationNote ?? '',
        days: it.days ?? [],
        status: 'draft',
        published: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await loadAllItineraries();
      onFlash(t('admin.itinerariesCms.messages.duplicated', { name: copyTitle }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.itinerariesCms.messages.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (it: ItineraryTemplate) => {
    setBusy(true);
    try {
      const nextPub = !it.published;
      await updateDoc(doc(db, 'itineraries', it.id), {
        published: nextPub,
        status: nextPub ? 'published' : 'draft',
        updatedAt: serverTimestamp(),
      });
      await loadAllItineraries();
      await refreshPublicContent();
      onFlash(
        nextPub
          ? t('admin.itinerariesCms.messages.published', { name: it.title })
          : t('admin.itinerariesCms.messages.unpublished', { name: it.title }),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.itinerariesCms.messages.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (it: ItineraryTemplate) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'itineraries', it.id));
      setPendingDelete(null);
      await loadAllItineraries();
      await refreshPublicContent();
      onFlash(t('admin.itinerariesCms.messages.deleted', { name: it.title }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.itinerariesCms.messages.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async (itSlug: string) => {
    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    const shareUrl = `${window.location.origin}${basePath}/itineraries/${itSlug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    onFlash(t('admin.itinerariesCms.messages.linkCopied'));
  };

  const handleExportPdfFromBuilder = async () => {
    try {
      const cleanedDays = editableToItineraryDays(days);
      await exportItineraryToPdf({
        title: title || 'Itinerary',
        subtitle,
        region,
        overview,
        days: cleanedDays,
        dataVerified,
        verificationNote,
        settings,
      });
      onFlash(t('admin.itinerariesCms.messages.pdfExported', { name: title || 'Itinerary' }));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'PDF export failed');
    }
  };

  const handleExportPdfFromRow = async (it: ItineraryTemplate) => {
    try {
      await exportItineraryToPdf({
        title: it.title,
        subtitle: it.subtitle,
        region: it.region,
        overview: it.overview,
        days: it.days ?? [],
        dataVerified: it.dataVerified,
        verificationNote: it.verificationNote,
        settings,
      });
      onFlash(t('admin.itinerariesCms.messages.pdfExported', { name: it.title }));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'PDF export failed');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.itinerariesCms.title')}</h2>
          <p className="text-xs text-[#5A625D] mt-1 tabular-nums">
            {t('admin.itinerariesCms.stats', {
              total: stats.total,
              published: stats.published,
              draft: stats.draft,
              templates: stats.templates,
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          {t('admin.itinerariesCms.addButton')}
        </button>
      </div>

      <p className="text-xs text-[#1E4D6B] bg-[#F5F2EC] border border-[#1C201E]/10 px-4 py-3 leading-relaxed">
        {t('admin.itinerariesCms.verificationNote')}
      </p>

      {!usingLiveDatabase && items.length === 0 && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-5 text-sm text-[#5A625D]">
          {t('admin.itinerariesCms.emptyHintLead')}{' '}
          <strong>{t('admin.itinerariesCms.emptyHintStrong')}</strong>{' '}
          {t('admin.itinerariesCms.emptyHintTail')}
        </div>
      )}

      {/* Builder Editor */}
      {showBuilder && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-5 sm:p-8 space-y-8">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1C201E]/10">
            <h3 className="font-display text-xl text-[#1A3C2F]">
              {editingDoc
                ? t('admin.itinerariesCms.editTitle', { name: editingDoc.title })
                : t('admin.itinerariesCms.newTitle')}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowBuilder(false);
                setEditingDoc(null);
              }}
              aria-label={t('common.cancel')}
              className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Itinerary Metadata */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.itinerariesCms.sections.meta')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.title')}
                </span>
                <input
                  type="text"
                  value={title}
                  placeholder={t('admin.itinerariesCms.fields.titlePlaceholder')}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.slug')}
                </span>
                <input
                  type="text"
                  value={slug}
                  placeholder={t('admin.itinerariesCms.fields.slugPlaceholder')}
                  onChange={(e) => setSlug(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.linkedPackage')}
                </span>
                <select
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t('admin.itinerariesCms.fields.noLinkedPackage')}</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.category')}
                </span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PackageCategory)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="tour">{t('common.categories.tour')}</option>
                  <option value="trekking">{t('common.categories.trekking')}</option>
                  <option value="adventure">{t('common.categories.adventure')}</option>
                  <option value="wildlife">{t('common.categories.wildlife')}</option>
                  <option value="pilgrimage">{t('common.categories.pilgrimage')}</option>
                  <option value="international">{t('common.categories.international')}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.region')}
                </span>
                <input
                  type="text"
                  value={region}
                  placeholder={t('admin.itinerariesCms.fields.regionPlaceholder')}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-3">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.subtitle')}
                </span>
                <input
                  type="text"
                  value={subtitle}
                  placeholder={t('admin.itinerariesCms.fields.subtitlePlaceholder')}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-3">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.overview')}
                </span>
                <textarea
                  rows={2}
                  value={overview}
                  onChange={(e) => setOverview(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-6 text-sm pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isTemplate}
                  onChange={(e) => setIsTemplate(e.target.checked)}
                />
                <span>{t('admin.itinerariesCms.fields.isTemplate')}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dataVerified}
                  onChange={(e) => setDataVerified(e.target.checked)}
                />
                <span className="font-medium text-[#1A3C2F]">
                  {t('admin.itinerariesCms.fields.dataVerified')}
                </span>
              </label>
            </div>
            {!dataVerified && (
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.itinerariesCms.fields.verificationNote')}
                </span>
                <input
                  type="text"
                  value={verificationNote}
                  placeholder={t('admin.itinerariesCms.fields.verificationNotePlaceholder')}
                  onChange={(e) => setVerificationNote(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            )}
          </fieldset>

          {/* Drag-and-Drop Day-by-Day Builder */}
          <fieldset className="space-y-4 pt-5 border-t border-[#1C201E]/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B] tabular-nums">
                {t('admin.itinerariesCms.sections.days', { count: days.length })}
              </legend>
              <button
                type="button"
                onClick={() => setDays((prev) => [...prev, createEmptyDay(true)])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {t('admin.itinerariesCms.actions.addDay')}
              </button>
            </div>

            <div className="space-y-3">
              {days.map((day, idx) => (
                <div
                  key={day.uid}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIdx !== idx) setDragOverIdx(idx);
                  }}
                  onDragLeave={() => setDragOverIdx(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIdx !== null && dragIdx !== idx) {
                      moveDay(dragIdx, idx);
                    }
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  className={`bg-white border transition-colors ${
                    dragOverIdx === idx && dragIdx !== idx
                      ? 'border-[#1A3C2F] ring-2 ring-[#1A3C2F]/20'
                      : 'border-[#1C201E]/12'
                  }`}
                >
                  {/* Day Header Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#FAF8F4] border-b border-[#1C201E]/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        title={t('admin.itinerariesCms.actions.dragHint')}
                        className="cursor-grab text-[#5A625D] hover:text-[#1A3C2F] shrink-0"
                        aria-hidden="true"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => updateDay(day.uid, { expanded: !day.expanded })}
                        className="text-left cursor-pointer min-w-0"
                      >
                        <span className="text-xs font-semibold text-[#1E4D6B] tabular-nums mr-2">
                          {t('itinerary.timeline.dayLabel', { day: idx + 1 })}
                        </span>
                        <span className="text-sm font-medium text-[#1C201E] truncate">
                          {day.title || t('admin.itinerariesCms.fields.dayTitlePlaceholder')}
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveDay(idx, idx - 1)}
                        aria-label={t('admin.itinerariesCms.actions.moveUp')}
                        className="p-1.5 text-[#5A625D] hover:text-[#1C201E] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === days.length - 1}
                        onClick={() => moveDay(idx, idx + 1)}
                        aria-label={t('admin.itinerariesCms.actions.moveDown')}
                        className="p-1.5 text-[#5A625D] hover:text-[#1C201E] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateDay(idx)}
                        aria-label={t('admin.itinerariesCms.actions.duplicateDay')}
                        className="p-1.5 text-[#5A625D] hover:text-[#1A3C2F] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDay(day.uid, { expanded: !day.expanded })}
                        className="px-2 py-1 text-xs text-[#1E4D6B] underline underline-offset-2 cursor-pointer"
                      >
                        {day.expanded ? t('packages.detail.collapseAll').replace(' All', '') : t('admin.itinerariesCms.actions.edit')}
                      </button>
                      {days.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeDay(day.uid)}
                          className="px-2 py-1 text-xs text-[#991B1B] cursor-pointer"
                        >
                          {t('admin.itinerariesCms.actions.removeDay')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Day Fields */}
                  {day.expanded && (
                    <div className="p-4 sm:p-5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <label className="block sm:col-span-2">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.dayTitle')}
                          </span>
                          <input
                            type="text"
                            value={day.title}
                            placeholder={t('admin.itinerariesCms.fields.dayTitlePlaceholder')}
                            onChange={(e) => updateDay(day.uid, { title: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.destination')}
                          </span>
                          <input
                            type="text"
                            value={day.destination}
                            onChange={(e) => updateDay(day.uid, { destination: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.startPoint')}
                          </span>
                          <input
                            type="text"
                            value={day.startPoint}
                            onChange={(e) => updateDay(day.uid, { startPoint: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.endPoint')}
                          </span>
                          <input
                            type="text"
                            value={day.endPoint}
                            onChange={(e) => updateDay(day.uid, { endPoint: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.transportation')}
                          </span>
                          <input
                            type="text"
                            value={day.transportation}
                            onChange={(e) => updateDay(day.uid, { transportation: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.description')}
                          </span>
                          <textarea
                            rows={3}
                            value={day.description}
                            onChange={(e) => updateDay(day.uid, { description: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.activities')}
                          </span>
                          <textarea
                            rows={3}
                            value={day.activitiesText}
                            placeholder={t('admin.itinerariesCms.fields.activitiesPlaceholder')}
                            onChange={(e) => updateDay(day.uid, { activitiesText: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.breakfast')}
                          </span>
                          <input
                            type="text"
                            value={day.breakfast}
                            onChange={(e) => updateDay(day.uid, { breakfast: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.lunch')}
                          </span>
                          <input
                            type="text"
                            value={day.lunch}
                            onChange={(e) => updateDay(day.uid, { lunch: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.dinner')}
                          </span>
                          <input
                            type="text"
                            value={day.dinner}
                            onChange={(e) => updateDay(day.uid, { dinner: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.accommodation')}
                          </span>
                          <input
                            type="text"
                            value={day.accommodation}
                            onChange={(e) => updateDay(day.uid, { accommodation: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.walkingDuration')}
                          </span>
                          <input
                            type="text"
                            value={day.walkingDuration}
                            onChange={(e) => updateDay(day.uid, { walkingDuration: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.drivingDuration')}
                          </span>
                          <input
                            type="text"
                            value={day.drivingDuration}
                            onChange={(e) => updateDay(day.uid, { drivingDuration: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.approxDistance')}
                          </span>
                          <input
                            type="text"
                            value={day.approxDistance}
                            onChange={(e) => updateDay(day.uid, { approxDistance: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2 pb-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={day.distanceVerified}
                            onChange={(e) => updateDay(day.uid, { distanceVerified: e.target.checked })}
                          />
                          <span className="font-medium text-[#1A3C2F]">
                            {t('admin.itinerariesCms.fields.distanceVerified')}
                          </span>
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.elevation')}
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={day.altitudeM}
                            onChange={(e) => updateDay(day.uid, { altitudeM: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm tabular-nums"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2 pb-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={day.elevationVerified}
                            onChange={(e) => updateDay(day.uid, { elevationVerified: e.target.checked })}
                          />
                          <span className="font-medium text-[#1A3C2F]">
                            {t('admin.itinerariesCms.fields.elevationVerified')}
                          </span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <label className="block">
                          <span className="text-xs font-medium block mb-1">
                            {t('admin.itinerariesCms.fields.importantNotes')}
                          </span>
                          <textarea
                            rows={2}
                            value={day.importantNotes}
                            onChange={(e) => updateDay(day.uid, { importantNotes: e.target.value })}
                            className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                          />
                        </label>
                        <div className="space-y-2">
                          <label className="block">
                            <span className="text-xs font-medium block mb-1">
                              {t('admin.itinerariesCms.fields.images')}
                            </span>
                            <textarea
                              rows={2}
                              value={day.imagesText}
                              onChange={(e) => updateDay(day.uid, { imagesText: e.target.value })}
                              className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono"
                            />
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-[#5A625D]">
                              {t('admin.itinerariesCms.fields.quickImages')}
                            </span>
                            {IMAGE_CHOICES.map((img) => (
                              <button
                                key={img.key}
                                type="button"
                                onClick={() => appendImageUrl(day.uid, img.url)}
                                className="px-2 py-0.5 text-[11px] border border-[#1C201E]/20 bg-[#F5F2EC] hover:bg-[#1A3C2F] hover:text-white cursor-pointer"
                              >
                                {img.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </fieldset>

          {/* Builder Action Bar */}
          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#1C201E]/10">
            <button
              type="button"
              disabled={busy}
              onClick={() => saveItinerary('draft')}
              className="px-5 py-2.5 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] bg-white hover:bg-[#FAF8F4] disabled:opacity-60 cursor-pointer"
            >
              {t('admin.itinerariesCms.actions.saveDraft')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => saveItinerary('published')}
              className="px-6 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-60 cursor-pointer"
            >
              {t('admin.itinerariesCms.actions.publish')}
            </button>
            <button
              type="button"
              onClick={() =>
                setPreviewData({
                  title: title || 'Preview',
                  subtitle,
                  region,
                  overview,
                  dataVerified,
                  verificationNote,
                  days: editableToItineraryDays(days),
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border border-[#1C201E]/25 bg-white hover:bg-[#FAF8F4] cursor-pointer"
            >
              <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('admin.itinerariesCms.actions.preview')}
            </button>
            <button
              type="button"
              onClick={handleExportPdfFromBuilder}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border border-[#1C201E]/25 bg-white hover:bg-[#FAF8F4] cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('admin.itinerariesCms.actions.exportPdf')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBuilder(false);
                setEditingDoc(null);
              }}
              className="px-4 py-2.5 text-sm text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* List Filters */}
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
            placeholder={t('admin.itinerariesCms.filters.searchPlaceholder')}
            aria-label={t('admin.itinerariesCms.filters.searchAria')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#1C201E]/20 bg-white"
          />
        </div>
        <select
          aria-label={t('admin.itinerariesCms.filters.statusAria')}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'published' | 'draft')}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.itinerariesCms.filters.all')}</option>
          <option value="published">{t('admin.itinerariesCms.filters.published')}</option>
          <option value="draft">{t('admin.itinerariesCms.filters.draft')}</option>
        </select>
      </div>

      {/* Itinerary List */}
      {loadingList ? (
        <p className="text-sm text-[#5A625D] py-8 text-center">
          {t('admin.itinerariesCms.messages.loading')}
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.itinerariesCms.messages.empty')}
        </p>
      ) : (
        <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
          {filtered.map((it) => (
            <div
              key={it.id}
              className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#5A625D] tabular-nums">
                  <span>{t('admin.itinerariesCms.status.daysCount', { count: it.days?.length ?? 0 })}</span>
                  {it.region && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{it.region}</span>
                    </>
                  )}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    {it.published
                      ? t('admin.itinerariesCms.status.published')
                      : t('admin.itinerariesCms.status.draft')}
                  </span>
                  {it.isTemplate && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="text-[#1E4D6B]">{t('admin.itinerariesCms.status.template')}</span>
                    </>
                  )}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className={it.dataVerified ? 'text-[#1A3C2F] font-medium' : ''}>
                    {it.dataVerified
                      ? t('admin.itinerariesCms.status.verified')
                      : t('admin.itinerariesCms.status.unverified')}
                  </span>
                </p>
                <p className="font-semibold text-sm text-[#1C201E]">{it.title}</p>
                {it.packageTitle && (
                  <p className="text-xs text-[#1E4D6B]">{it.packageTitle}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEdit(it)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.itinerariesCms.actions.edit')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewData({
                      title: it.title,
                      subtitle: it.subtitle,
                      region: it.region,
                      overview: it.overview,
                      dataVerified: it.dataVerified,
                      verificationNote: it.verificationNote,
                      days: it.days ?? [],
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.itinerariesCms.actions.preview')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDuplicateTemplate(it)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.itinerariesCms.actions.duplicate')}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdfFromRow(it)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.itinerariesCms.actions.exportPdf')}
                </button>
                {it.published && (
                  <button
                    type="button"
                    onClick={() => handleCopyLink(it.slug)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    {t('admin.itinerariesCms.actions.copyLink')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => togglePublish(it)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  {it.published ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.itinerariesCms.actions.unpublish')}
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.itinerariesCms.actions.publish')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingDelete(it)}
                  aria-label={t('admin.itinerariesCms.actions.deleteAria', { name: it.title })}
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
        title={pendingDelete ? `Delete "${pendingDelete.title}"?` : undefined}
        message={
          pendingDelete
            ? `This will permanently delete the itinerary "${pendingDelete.title}" and remove its shared link. This action cannot be undone.`
            : undefined
        }
        destructive
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void handleDelete(pendingDelete);
        }}
      />

      {/* Preview Modal */}
      {previewData && (
        <div
          className="fixed inset-0 z-50 bg-[#122920]/70 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1C201E]/12">
              <div>
                <h3 className="font-display text-2xl text-[#1A3C2F]">{previewData.title}</h3>
                {previewData.subtitle && (
                  <p className="text-sm text-[#5A625D] mt-1">{previewData.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                aria-label={t('admin.itinerariesCms.actions.closePreview')}
                className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {previewData.overview && (
              <p className="text-sm text-[#1C201E]/85 leading-relaxed">{previewData.overview}</p>
            )}
            <ItineraryTimeline
              days={previewData.days}
              dataVerified={previewData.dataVerified}
              verificationNote={previewData.verificationNote}
              defaultExpandAll
            />
          </div>
        </div>
      )}
    </div>
  );
}
