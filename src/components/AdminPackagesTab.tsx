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
  Copy,
  Eye,
  EyeOff,
  FolderCog,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { getPackageCategoryName } from '../data/packageCategories';
import { TREKKING_REGION_GROUPS } from '../data/trekkingCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeString, toSlug } from '../lib/firestoreValidation';
import {
  AvailabilityStatus,
  CurrencyCode,
  Destination,
  DifficultyLevel,
  ItineraryDay,
  PackageCategory,
  PackageCategoryRecord,
  PackageFaq,
  TourType,
  TravelPackage,
  TrekkingRegionGroup,
} from '../types';

interface AdminPackagesTabProps {
  destinations: Destination[];
  packageCategories: PackageCategoryRecord[];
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

interface PackageFormState {
  title: string;
  slug: string;
  packageCode: string;
  category: PackageCategory;
  tourCategory: string;
  region: string;
  durationDays: string;
  durationNights: string;
  difficulty: DifficultyLevel | 'Not Applicable';
  maxAltitudeM: string;
  bestSeason: string;
  tourType: TourType;
  minGroupSize: string;
  maxGroupSize: string;
  groupSize: string;
  indicativePriceNpr: string;
  priceCurrency: CurrencyCode;
  priceVerified: boolean;
  priceNote: string;
  availabilityStatus: AvailabilityStatus;
  availabilityVerified: boolean;
  departureDates: string;
  transportation: string;
  accommodation: string;
  meals: string;
  activities: string;
  shortDescription: string;
  overview: string;
  highlights: string;
  inclusions: string;
  exclusions: string;
  bookingConditions: string;
  cancellationPolicy: string;
  trekkingRegionGroup: TrekkingRegionGroup | '';
  walkingHoursPerDay: string;
  totalDistanceKm: string;
  distanceVerified: boolean;
  startPoint: string;
  endPoint: string;
  requiredPermits: string;
  guidePorterInfo: string;
  weatherInfo: string;
  physicalPreparation: string;
  packingList: string;
  safetyInfo: string;
  altitudeAwareness: string;
  insuranceRequirements: string;
  imageUrl: string;
  galleryImages: string;
  relatedDestinationSlugs: string[];
  itinerary: ItineraryDay[];
  faqs: PackageFaq[];
  featured: boolean;
  published: boolean;
  archived: boolean;
}

const EMPTY_FORM: PackageFormState = {
  title: '',
  slug: '',
  packageCode: '',
  category: 'tour',
  tourCategory: 'nepal-holiday',
  region: '',
  durationDays: '5',
  durationNights: '4',
  difficulty: 'Easy',
  maxAltitudeM: '1400',
  bestSeason: 'Oct–Nov & Mar–May',
  tourType: 'both',
  minGroupSize: '2',
  maxGroupSize: '12',
  groupSize: '2 – 12 Travelers',
  indicativePriceNpr: '0',
  priceCurrency: 'NPR',
  priceVerified: false,
  priceNote: '',
  availabilityStatus: 'on_request',
  availabilityVerified: false,
  departureDates: '',
  transportation: '',
  accommodation: '',
  meals: '',
  activities: '',
  shortDescription: '',
  overview: '',
  highlights: '',
  inclusions: '',
  exclusions: '',
  bookingConditions: '',
  cancellationPolicy: '',
  trekkingRegionGroup: '',
  walkingHoursPerDay: '',
  totalDistanceKm: '',
  distanceVerified: false,
  startPoint: '',
  endPoint: '',
  requiredPermits: '',
  guidePorterInfo: '',
  weatherInfo: '',
  physicalPreparation: '',
  packingList: '',
  safetyInfo: '',
  altitudeAwareness: '',
  insuranceRequirements: '',
  imageUrl: IMAGES.kathmandu,
  galleryImages: '',
  relatedDestinationSlugs: [],
  itinerary: [],
  faqs: [],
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

function parseLineList(raw: string, maxItems: number, maxLen = 300): string[] {
  return raw
    .split('\n')
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function parseDepartureDates(raw: string): string[] {
  return raw
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
    .slice(0, 30);
}

export function AdminPackagesTab({
  destinations,
  packageCategories,
  usingLiveDatabase,
  refreshPublicContent,
  onFlash,
  onError,
}: AdminPackagesTabProps) {
  const { t } = useApp();
  const [allPkgs, setAllPkgs] = useState<TravelPackage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);

  const [editingDoc, setEditingDoc] = useState<TravelPackage | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [form, setForm] = useState<PackageFormState>(EMPTY_FORM);

  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatParent, setNewCatParent] = useState<PackageCategory>('tour');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');

  const loadAllPackages = useCallback(async () => {
    setLoadingList(true);
    try {
      const snap = await getDocs(collection(db, 'packages'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TravelPackage, 'id'>) }))
        .sort((a, b) => a.title.localeCompare(b.title));
      setAllPkgs(list);
    } catch (err) {
      console.error('Admin packages load failed:', err);
      onError(t('admin.packagesCms.messages.loadFailed'));
    } finally {
      setLoadingList(false);
    }
  }, [onError, t]);

  useEffect(() => {
    loadAllPackages();
  }, [loadAllPackages]);

  const stats = useMemo(() => {
    const published = allPkgs.filter((p) => p.published && !p.archived).length;
    const draft = allPkgs.filter((p) => !p.published && !p.archived).length;
    const archived = allPkgs.filter((p) => Boolean(p.archived)).length;
    const verified = allPkgs.filter((p) => p.priceVerified && p.indicativePriceNpr > 0).length;
    return { total: allPkgs.length, published, draft, archived, verified };
  }, [allPkgs]);

  const filtered = useMemo(() => {
    return allPkgs.filter((p) => {
      if (categoryFilter !== 'all' && p.tourCategory !== categoryFilter) return false;
      if (statusFilter === 'published' && (!p.published || p.archived)) return false;
      if (statusFilter === 'draft' && (p.published || p.archived)) return false;
      if (statusFilter === 'archived' && !p.archived) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !p.title.toLowerCase().includes(q) &&
          !(p.packageCode ?? '').toLowerCase().includes(q) &&
          !p.region.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [allPkgs, categoryFilter, statusFilter, search]);

  const openCreate = () => {
    setEditingDoc(null);
    setForm({
      ...EMPTY_FORM,
      tourCategory: packageCategories[0]?.slug ?? 'nepal-holiday',
    });
    setShowForm(true);
  };

  const openEdit = (pkg: TravelPackage) => {
    setEditingDoc(pkg);
    setForm({
      title: pkg.title,
      slug: pkg.slug,
      packageCode: pkg.packageCode ?? '',
      category: pkg.category,
      tourCategory: pkg.tourCategory ?? 'nepal-holiday',
      region: pkg.region,
      durationDays: String(pkg.durationDays),
      durationNights: String(pkg.durationNights ?? Math.max(0, pkg.durationDays - 1)),
      difficulty: pkg.difficulty,
      maxAltitudeM: String(pkg.maxAltitudeM ?? 0),
      bestSeason: pkg.bestSeason ?? '',
      tourType: pkg.tourType ?? 'both',
      minGroupSize: String(pkg.minGroupSize ?? 2),
      maxGroupSize: String(pkg.maxGroupSize ?? 12),
      groupSize: pkg.groupSize ?? '',
      indicativePriceNpr: String(pkg.indicativePriceNpr ?? 0),
      priceCurrency: pkg.priceCurrency ?? 'NPR',
      priceVerified: Boolean(pkg.priceVerified),
      priceNote: pkg.priceNote ?? '',
      availabilityStatus: pkg.availabilityStatus ?? 'on_request',
      availabilityVerified: Boolean(pkg.availabilityVerified),
      departureDates: (pkg.departureDates ?? []).join('\n'),
      transportation: pkg.transportation ?? '',
      accommodation: pkg.accommodation ?? '',
      meals: pkg.meals ?? '',
      activities: (pkg.activities ?? []).join(', '),
      shortDescription: pkg.shortDescription ?? '',
      overview: pkg.overview ?? '',
      highlights: (pkg.highlights ?? []).join('\n'),
      inclusions: (pkg.inclusions ?? []).join('\n'),
      exclusions: (pkg.exclusions ?? []).join('\n'),
      bookingConditions: pkg.bookingConditions ?? '',
      cancellationPolicy: pkg.cancellationPolicy ?? '',
      trekkingRegionGroup: pkg.trekkingRegionGroup ?? '',
      walkingHoursPerDay: pkg.walkingHoursPerDay ?? '',
      totalDistanceKm: pkg.totalDistanceKm !== undefined ? String(pkg.totalDistanceKm) : '',
      distanceVerified: Boolean(pkg.distanceVerified),
      startPoint: pkg.startPoint ?? '',
      endPoint: pkg.endPoint ?? '',
      requiredPermits: (pkg.requiredPermits ?? []).join('\n'),
      guidePorterInfo: pkg.guidePorterInfo ?? '',
      weatherInfo: pkg.weatherInfo ?? '',
      physicalPreparation: pkg.physicalPreparation ?? '',
      packingList: (pkg.packingList ?? []).join('\n'),
      safetyInfo: pkg.safetyInfo ?? '',
      altitudeAwareness: pkg.altitudeAwareness ?? '',
      insuranceRequirements: pkg.insuranceRequirements ?? '',
      imageUrl: pkg.imageUrl ?? IMAGES.kathmandu,
      galleryImages: (pkg.galleryImages ?? []).join('\n'),
      relatedDestinationSlugs: pkg.relatedDestinationSlugs ?? [],
      itinerary: pkg.itinerary ? pkg.itinerary.map((d) => ({ ...d })) : [],
      faqs: pkg.faqs ? pkg.faqs.map((f) => ({ ...f })) : [],
      featured: Boolean(pkg.featured),
      published: pkg.published,
      archived: Boolean(pkg.archived),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = sanitizeString(form.title, 150);
    if (title.length < 3) return onError(t('admin.packagesCms.messages.titleInvalid'));
    const slug = toSlug(form.slug || title);
    if (slug.length < 2) return onError(t('admin.packagesCms.messages.slugInvalid'));
    const region = sanitizeString(form.region, 100);
    if (!region) return onError(t('admin.packagesCms.messages.regionRequired'));

    const docId = editingDoc ? editingDoc.id : `pkg-${slug.slice(0, 60)}-${Date.now().toString(36).slice(-4)}`;
    const cleanedItinerary = form.itinerary
      .filter((d) => d.title.trim())
      .slice(0, 35)
      .map((d, idx) => ({
        day: idx + 1,
        title: sanitizeString(d.title, 160),
        description: sanitizeString(d.description, 1200),
        altitudeM: d.altitudeM !== undefined ? Number(d.altitudeM) || 0 : undefined,
        accommodation: d.accommodation ? sanitizeString(d.accommodation, 120) : undefined,
        meals: d.meals ? sanitizeString(d.meals, 80) : undefined,
      }));
    const cleanedFaqs = form.faqs
      .filter((f) => f.question.trim() && f.answer.trim())
      .slice(0, 15)
      .map((f) => ({
        question: sanitizeString(f.question, 260),
        answer: sanitizeString(f.answer, 1200),
      }));

    const payload: Record<string, unknown> = {
      slug,
      packageCode: sanitizeString(form.packageCode, 40),
      title,
      category: form.category,
      tourCategory: sanitizeString(form.tourCategory, 100),
      region,
      durationDays: Math.max(1, Math.min(60, Number(form.durationDays) || 1)),
      durationNights: Math.max(0, Math.min(60, Number(form.durationNights) || 0)),
      difficulty: form.difficulty,
      maxAltitudeM: Math.max(0, Number(form.maxAltitudeM) || 0),
      bestSeason: sanitizeString(form.bestSeason, 100),
      tourType: form.tourType,
      minGroupSize: Math.max(1, Number(form.minGroupSize) || 1),
      maxGroupSize: Math.max(1, Number(form.maxGroupSize) || 12),
      groupSize: sanitizeString(form.groupSize, 60),
      indicativePriceNpr: Math.max(0, Math.min(50000000, Number(form.indicativePriceNpr) || 0)),
      priceCurrency: form.priceCurrency,
      priceVerified: form.priceVerified,
      priceNote: sanitizeString(form.priceNote, 200),
      availabilityStatus: form.availabilityStatus,
      availabilityVerified: form.availabilityVerified,
      departureDates: parseDepartureDates(form.departureDates),
      transportation: sanitizeString(form.transportation, 300),
      accommodation: sanitizeString(form.accommodation, 300),
      meals: sanitizeString(form.meals, 300),
      activities: parseCsvList(form.activities, 20, 80),
      shortDescription: sanitizeString(form.shortDescription, 400),
      overview: sanitizeString(form.overview, 4000),
      highlights: parseLineList(form.highlights, 20, 220),
      inclusions: parseLineList(form.inclusions, 25, 220),
      exclusions: parseLineList(form.exclusions, 25, 220),
      bookingConditions: sanitizeString(form.bookingConditions, 1500),
      cancellationPolicy: sanitizeString(form.cancellationPolicy, 1500),
      trekkingRegionGroup: form.trekkingRegionGroup ? sanitizeString(form.trekkingRegionGroup, 80) : '',
      walkingHoursPerDay: sanitizeString(form.walkingHoursPerDay, 100),
      totalDistanceKm: Math.max(0, Number(form.totalDistanceKm) || 0),
      distanceVerified: form.distanceVerified,
      startPoint: sanitizeString(form.startPoint, 160),
      endPoint: sanitizeString(form.endPoint, 160),
      requiredPermits: parseLineList(form.requiredPermits, 15, 220),
      guidePorterInfo: sanitizeString(form.guidePorterInfo, 1000),
      weatherInfo: sanitizeString(form.weatherInfo, 1000),
      physicalPreparation: sanitizeString(form.physicalPreparation, 1000),
      packingList: parseLineList(form.packingList, 30, 220),
      safetyInfo: sanitizeString(form.safetyInfo, 1200),
      altitudeAwareness: sanitizeString(form.altitudeAwareness, 1200),
      insuranceRequirements: sanitizeString(form.insuranceRequirements, 1000),
      imageUrl: sanitizeString(form.imageUrl, 500),
      galleryImages: parseLineList(form.galleryImages, 15, 500),
      relatedDestinationSlugs: form.relatedDestinationSlugs.slice(0, 15),
      itinerary: cleanedItinerary,
      faqs: cleanedFaqs,
      featured: form.featured,
      published: form.published,
      archived: form.archived,
      updatedAt: serverTimestamp(),
    };

    if (editingDoc?.routePoints) {
      payload.routePoints = editingDoc.routePoints;
    }
    if (editingDoc?.destinationSlug) {
      payload.destinationSlug = editingDoc.destinationSlug;
    }

    setBusy(true);
    try {
      if (editingDoc) {
        const createdAtVal =
          editingDoc.createdAt instanceof Timestamp ? editingDoc.createdAt : serverTimestamp();
        await updateDoc(doc(db, 'packages', docId), {
          ...payload,
          createdAt: createdAtVal,
        });
        onFlash(t('admin.packagesCms.messages.updated', { name: title }));
      } else {
        await setDoc(doc(db, 'packages', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onFlash(t('admin.packagesCms.messages.added', { name: title }));
      }
      setShowForm(false);
      setEditingDoc(null);
      await loadAllPackages();
      await refreshPublicContent();
    } catch (error) {
      onError(error instanceof Error ? error.message : t('admin.packagesCms.messages.saveFailed'));
      handleFirestoreError(error, OperationType.WRITE, `packages/${docId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (pkg: TravelPackage) => {
    setBusy(true);
    try {
      const suffix = Date.now().toString(36).slice(-4);
      const copyId = `pkg-${pkg.slug.slice(0, 50)}-copy-${suffix}`;
      const copySlug = toSlug(`${pkg.slug}-copy-${suffix}`);
      const copyTitle = sanitizeString(`${pkg.title} (Copy)`, 150);
      const { id: _ignored, createdAt: _c, updatedAt: _u, ...rest } = pkg;
      void _ignored;
      void _c;
      void _u;
      await setDoc(doc(db, 'packages', copyId), {
        ...rest,
        slug: copySlug,
        title: copyTitle,
        packageCode: pkg.packageCode ? sanitizeString(`${pkg.packageCode}-COPY`, 40) : '',
        priceVerified: false,
        availabilityVerified: false,
        featured: false,
        published: false,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await loadAllPackages();
      onFlash(t('admin.packagesCms.messages.duplicated', { name: copyTitle }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (pkg: TravelPackage) => {
    setBusy(true);
    try {
      const next = !pkg.published;
      await updateDoc(doc(db, 'packages', pkg.id), {
        published: next,
        updatedAt: serverTimestamp(),
      });
      await loadAllPackages();
      await refreshPublicContent();
      onFlash(
        next
          ? t('admin.packagesCms.messages.statusPublish', { name: pkg.title })
          : t('admin.packagesCms.messages.statusUnpublish', { name: pkg.title }),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (pkg: TravelPackage) => {
    setBusy(true);
    try {
      const nextArchived = !pkg.archived;
      await updateDoc(doc(db, 'packages', pkg.id), {
        archived: nextArchived,
        published: nextArchived ? false : pkg.published,
        updatedAt: serverTimestamp(),
      });
      await loadAllPackages();
      await refreshPublicContent();
      onFlash(
        nextArchived
          ? t('admin.packagesCms.messages.statusArchive', { name: pkg.title })
          : t('admin.packagesCms.messages.statusRestore', { name: pkg.title }),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (pkg: TravelPackage) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'packages', pkg.id));
      await loadAllPackages();
      await refreshPublicContent();
      onFlash(t('admin.packagesCms.messages.deleted', { name: pkg.title }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = sanitizeString(newCatName, 100);
    if (name.length < 2) return onError(t('admin.packagesCms.categories.nameInvalid'));
    const slug = toSlug(name);
    if (slug.length < 2) return onError(t('admin.packagesCms.categories.nameInvalid'));
    setBusy(true);
    try {
      const id = `cat-${slug}`;
      await setDoc(doc(db, 'packageCategories', id), {
        slug,
        name,
        description: sanitizeString(newCatDesc, 300),
        parentCategory: newCatParent,
        order: packageCategories.length + 1,
        updatedAt: serverTimestamp(),
      });
      setNewCatName('');
      setNewCatDesc('');
      await refreshPublicContent();
      onFlash(t('admin.packagesCms.categories.added', { name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.categories.failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (cat: PackageCategoryRecord) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'packageCategories', cat.id));
      await refreshPublicContent();
      onFlash(t('admin.packagesCms.categories.deleted', { name: cat.name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.categories.failed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleDestSlug = (slug: string) => {
    setForm((prev) => ({
      ...prev,
      relatedDestinationSlugs: prev.relatedDestinationSlugs.includes(slug)
        ? prev.relatedDestinationSlugs.filter((s) => s !== slug)
        : [...prev.relatedDestinationSlugs, slug],
    }));
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.packagesCms.title')}</h2>
          <p className="text-xs text-[#5A625D] mt-1 tabular-nums">
            {t('admin.packagesCms.stats', {
              total: stats.total,
              published: stats.published,
              draft: stats.draft,
              archived: stats.archived,
              verified: stats.verified,
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setShowCategories((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] hover:bg-[#F5F2EC] cursor-pointer"
          >
            <FolderCog className="w-4 h-4 shrink-0" aria-hidden="true" />
            {showCategories
              ? t('admin.packagesCms.hideCategories')
              : t('admin.packagesCms.manageCategories')}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            {t('admin.packagesCms.addButton')}
          </button>
        </div>
      </div>

      <p className="text-xs text-[#1E4D6B] bg-[#F5F2EC] border border-[#1C201E]/10 px-4 py-3 leading-relaxed">
        {t('admin.packagesCms.verificationNote')}
      </p>

      {!usingLiveDatabase && allPkgs.length === 0 && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-5 text-sm text-[#5A625D]">
          {t('admin.packagesCms.emptyHintLead')}{' '}
          <strong>{t('admin.packagesCms.emptyHintStrong')}</strong>{' '}
          {t('admin.packagesCms.emptyHintTail')}
        </div>
      )}

      {/* Categories Panel */}
      {showCategories && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 space-y-5">
          <h3 className="font-display text-xl text-[#1A3C2F]">
            {t('admin.packagesCms.categories.title')}
          </h3>
          <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              placeholder={t('admin.packagesCms.categories.namePlaceholder')}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder={t('admin.packagesCms.categories.descPlaceholder')}
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
            <select
              aria-label={t('admin.packagesCms.categories.parentAria')}
              value={newCatParent}
              onChange={(e) => setNewCatParent(e.target.value as PackageCategory)}
              className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            >
              <option value="tour">{t('common.categories.tour')}</option>
              <option value="trekking">{t('common.categories.trekking')}</option>
              <option value="adventure">{t('common.categories.adventure')}</option>
              <option value="wildlife">{t('common.categories.wildlife')}</option>
              <option value="pilgrimage">{t('common.categories.pilgrimage')}</option>
              <option value="international">{t('common.categories.international')}</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
            >
              {t('admin.packagesCms.categories.add')}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
            {packageCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 bg-white border border-[#1C201E]/10 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#1C201E] truncate">{cat.name}</p>
                  <p className="text-xs text-[#5A625D] font-mono">{cat.slug}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteCategory(cat)}
                  aria-label={t('admin.packagesCms.categories.deleteAria', { name: cat.name })}
                  className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Package Editor Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 sm:p-8 space-y-8"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1C201E]/10">
            <h3 className="font-display text-xl text-[#1A3C2F]">
              {editingDoc
                ? t('admin.packagesCms.editTitle', { name: editingDoc.title })
                : t('admin.packagesCms.newTitle')}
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

          {/* Core Details */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.basics')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.title')}</span>
                <input
                  type="text"
                  required
                  value={form.title}
                  placeholder={t('admin.packagesCms.fields.titlePlaceholder')}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.packageCode')}</span>
                <input
                  type="text"
                  value={form.packageCode}
                  placeholder={t('admin.packagesCms.fields.packageCodePlaceholder')}
                  onChange={(e) => setForm({ ...form, packageCode: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.slug')}</span>
                <input
                  type="text"
                  value={form.slug}
                  placeholder={t('admin.packagesCms.fields.slugPlaceholder')}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.tourCategory')}</span>
                <select
                  value={form.tourCategory}
                  onChange={(e) => setForm({ ...form, tourCategory: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  {packageCategories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.routeGroup')}</span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as PackageCategory })}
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
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.region')}</span>
                <input
                  type="text"
                  required
                  value={form.region}
                  placeholder={t('admin.packagesCms.fields.regionPlaceholder')}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.difficulty')}</span>
                <select
                  value={form.difficulty}
                  onChange={(e) =>
                    setForm({ ...form, difficulty: e.target.value as DifficultyLevel | 'Not Applicable' })
                  }
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="Not Applicable">{t('common.difficulties.Not Applicable')}</option>
                  <option value="Easy">{t('common.difficulties.Easy')}</option>
                  <option value="Moderate">{t('common.difficulties.Moderate')}</option>
                  <option value="Challenging">{t('common.difficulties.Challenging')}</option>
                  <option value="Strenuous">{t('common.difficulties.Strenuous')}</option>
                </select>
              </label>
            </div>
          </fieldset>

          {/* Pricing & Availability Verification */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.pricingAvailability')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.priceAmount')}</span>
                <input
                  type="number"
                  min={0}
                  value={form.indicativePriceNpr}
                  onChange={(e) => setForm({ ...form, indicativePriceNpr: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.priceCurrency')}</span>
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.availabilityStatus')}</span>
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.bestSeason')}</span>
                <input
                  type="text"
                  value={form.bestSeason}
                  placeholder={t('admin.packagesCms.fields.bestSeasonPlaceholder')}
                  onChange={(e) => setForm({ ...form, bestSeason: e.target.value })}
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
                  {t('admin.packagesCms.fields.priceVerified')}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.availabilityVerified}
                  onChange={(e) => setForm({ ...form, availabilityVerified: e.target.checked })}
                />
                <span className="font-medium text-[#1A3C2F]">
                  {t('admin.packagesCms.fields.availabilityVerified')}
                </span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.priceNote')}</span>
                <input
                  type="text"
                  value={form.priceNote}
                  placeholder={t('admin.packagesCms.fields.priceNotePlaceholder')}
                  onChange={(e) => setForm({ ...form, priceNote: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.departureDates')}</span>
                <textarea
                  rows={3}
                  value={form.departureDates}
                  placeholder={t('admin.packagesCms.fields.departurePlaceholder')}
                  onChange={(e) => setForm({ ...form, departureDates: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                />
              </label>
            </div>
          </fieldset>

          {/* Logistics & Group Settings */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.logistics')}
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.durationDays')}</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={form.durationDays}
                  onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.durationNights')}</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={form.durationNights}
                  onChange={(e) => setForm({ ...form, durationNights: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.maxAltitude')}</span>
                <input
                  type="number"
                  min={0}
                  value={form.maxAltitudeM}
                  onChange={(e) => setForm({ ...form, maxAltitudeM: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.tourType')}</span>
                <select
                  value={form.tourType}
                  onChange={(e) => setForm({ ...form, tourType: e.target.value as TourType })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="both">{t('common.tourTypes.both')}</option>
                  <option value="group">{t('common.tourTypes.group')}</option>
                  <option value="private">{t('common.tourTypes.private')}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.minGroupSize')}</span>
                <input
                  type="number"
                  min={1}
                  value={form.minGroupSize}
                  onChange={(e) => setForm({ ...form, minGroupSize: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.maxGroupSize')}</span>
                <input
                  type="number"
                  min={1}
                  value={form.maxGroupSize}
                  onChange={(e) => setForm({ ...form, maxGroupSize: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.transportation')}</span>
                <input
                  type="text"
                  value={form.transportation}
                  onChange={(e) => setForm({ ...form, transportation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.accommodation')}</span>
                <input
                  type="text"
                  value={form.accommodation}
                  onChange={(e) => setForm({ ...form, accommodation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.meals')}</span>
                <input
                  type="text"
                  value={form.meals}
                  onChange={(e) => setForm({ ...form, meals: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.activities')}</span>
                <input
                  type="text"
                  value={form.activities}
                  placeholder={t('admin.packagesCms.fields.activitiesPlaceholder')}
                  onChange={(e) => setForm({ ...form, activities: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.groupSizeLabel')}</span>
                <input
                  type="text"
                  value={form.groupSize}
                  placeholder={t('admin.packagesCms.fields.groupSizePlaceholder')}
                  onChange={(e) => setForm({ ...form, groupSize: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* Trekking Specifications, Permits & Safety */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.trekkingDetails')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.trekkingRegionGroup')}
                </span>
                <select
                  value={form.trekkingRegionGroup}
                  onChange={(e) =>
                    setForm({ ...form, trekkingRegionGroup: e.target.value as TrekkingRegionGroup | '' })
                  }
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t('admin.packagesCms.fields.notTrekkingRegion')}</option>
                  {TREKKING_REGION_GROUPS.map((grp) => (
                    <option key={grp} value={grp}>
                      {grp}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.walkingHoursPerDay')}
                </span>
                <input
                  type="text"
                  value={form.walkingHoursPerDay}
                  placeholder={t('admin.packagesCms.fields.walkingHoursPlaceholder')}
                  onChange={(e) => setForm({ ...form, walkingHoursPerDay: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.totalDistanceKm')}
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.totalDistanceKm}
                  onChange={(e) => setForm({ ...form, totalDistanceKm: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="checkbox"
                    checked={form.distanceVerified}
                    onChange={(e) => setForm({ ...form, distanceVerified: e.target.checked })}
                  />
                  <span className="font-medium text-[#1A3C2F]">
                    {t('admin.packagesCms.fields.distanceVerified')}
                  </span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.startPoint')}
                </span>
                <input
                  type="text"
                  value={form.startPoint}
                  onChange={(e) => setForm({ ...form, startPoint: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.endPoint')}
                </span>
                <input
                  type="text"
                  value={form.endPoint}
                  onChange={(e) => setForm({ ...form, endPoint: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.requiredPermits')}
                </span>
                <textarea
                  rows={3}
                  value={form.requiredPermits}
                  onChange={(e) => setForm({ ...form, requiredPermits: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.packingList')}
                </span>
                <textarea
                  rows={3}
                  value={form.packingList}
                  onChange={(e) => setForm({ ...form, packingList: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.guidePorterInfo')}
                </span>
                <textarea
                  rows={2}
                  value={form.guidePorterInfo}
                  onChange={(e) => setForm({ ...form, guidePorterInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.weatherInfo')}
                </span>
                <textarea
                  rows={2}
                  value={form.weatherInfo}
                  onChange={(e) => setForm({ ...form, weatherInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.physicalPreparation')}
                </span>
                <textarea
                  rows={2}
                  value={form.physicalPreparation}
                  onChange={(e) => setForm({ ...form, physicalPreparation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.safetyInfo')}
                </span>
                <textarea
                  rows={2}
                  value={form.safetyInfo}
                  onChange={(e) => setForm({ ...form, safetyInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.altitudeAwareness')}
                </span>
                <textarea
                  rows={2}
                  value={form.altitudeAwareness}
                  onChange={(e) => setForm({ ...form, altitudeAwareness: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">
                  {t('admin.packagesCms.fields.insuranceRequirements')}
                </span>
                <textarea
                  rows={2}
                  value={form.insuranceRequirements}
                  onChange={(e) => setForm({ ...form, insuranceRequirements: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* Descriptions, Highlights & Policies */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.content')}
            </legend>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.shortDescription')}</span>
              <textarea
                rows={2}
                value={form.shortDescription}
                onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.overview')}</span>
              <textarea
                rows={4}
                value={form.overview}
                onChange={(e) => setForm({ ...form, overview: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.highlights')}</span>
                <textarea
                  rows={4}
                  value={form.highlights}
                  onChange={(e) => setForm({ ...form, highlights: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.inclusions')}</span>
                <textarea
                  rows={4}
                  value={form.inclusions}
                  onChange={(e) => setForm({ ...form, inclusions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.exclusions')}</span>
                <textarea
                  rows={4}
                  value={form.exclusions}
                  onChange={(e) => setForm({ ...form, exclusions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.bookingConditions')}</span>
                <textarea
                  rows={3}
                  value={form.bookingConditions}
                  onChange={(e) => setForm({ ...form, bookingConditions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.cancellationPolicy')}</span>
                <textarea
                  rows={3}
                  value={form.cancellationPolicy}
                  onChange={(e) => setForm({ ...form, cancellationPolicy: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* Media */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.media')}
            </legend>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.coverImage')}</span>
              <input
                type="text"
                value={form.imageUrl}
                placeholder={t('admin.packagesCms.fields.coverImagePlaceholder')}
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
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.galleryImages')}</span>
              <textarea
                rows={3}
                value={form.galleryImages}
                onChange={(e) => setForm({ ...form, galleryImages: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
          </fieldset>

          {/* Itinerary Builder */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.packagesCms.sections.itinerary')}
              </legend>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    itinerary: [
                      ...prev.itinerary,
                      {
                        day: prev.itinerary.length + 1,
                        title: '',
                        description: '',
                        altitudeM: 1400,
                        accommodation: '',
                        meals: '',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addDay')}
              </button>
            </div>
            <div className="space-y-3">
              {form.itinerary.map((step, idx) => (
                <div key={idx} className="bg-white border border-[#1C201E]/12 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E4D6B] tabular-nums">
                      {t('packages.detail.dayLabel', { day: idx + 1 })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          itinerary: prev.itinerary.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-xs text-[#991B1B] cursor-pointer"
                    >
                      {t('admin.packagesCms.actions.remove')}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayTitlePlaceholder')}
                      value={step.title}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], title: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="sm:col-span-2 border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="number"
                      placeholder={t('admin.packagesCms.fields.dayAltPlaceholder')}
                      value={step.altitudeM ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], altitudeM: Number(e.target.value) || 0 };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm tabular-nums"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayMealsPlaceholder')}
                      value={step.meals ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], meals: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <textarea
                      rows={2}
                      placeholder={t('admin.packagesCms.fields.dayDescPlaceholder')}
                      value={step.description}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], description: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="sm:col-span-3 border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayAccPlaceholder')}
                      value={step.accommodation ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], accommodation: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm self-start"
                    />
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          {/* FAQs Builder */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.packagesCms.sections.faqs')}
              </legend>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    faqs: [...prev.faqs, { question: '', answer: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addFaq')}
              </button>
            </div>
            <div className="space-y-3">
              {form.faqs.map((faq, idx) => (
                <div key={idx} className="bg-white border border-[#1C201E]/12 p-4 space-y-2">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          faqs: prev.faqs.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-xs text-[#991B1B] cursor-pointer"
                    >
                      {t('admin.packagesCms.actions.remove')}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.faqQuestionPlaceholder')}
                    value={faq.question}
                    onChange={(e) => {
                      const copy = [...form.faqs];
                      copy[idx] = { ...copy[idx], question: e.target.value };
                      setForm({ ...form, faqs: copy });
                    }}
                    className="w-full border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                  />
                  <textarea
                    rows={2}
                    placeholder={t('admin.packagesCms.fields.faqAnswerPlaceholder')}
                    value={faq.answer}
                    onChange={(e) => {
                      const copy = [...form.faqs];
                      copy[idx] = { ...copy[idx], answer: e.target.value };
                      setForm({ ...form, faqs: copy });
                    }}
                    className="w-full border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          </fieldset>

          {/* Related Destinations */}
          <fieldset className="space-y-3 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.fields.relatedDestinations', {
                count: form.relatedDestinationSlugs.length,
              })}
            </legend>
            <div className="max-h-48 overflow-y-auto bg-white border border-[#1C201E]/12 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {destinations.map((dest) => (
                <label key={dest.id} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.relatedDestinationSlugs.includes(dest.slug)}
                    onChange={() => toggleDestSlug(dest.slug)}
                  />
                  <span className="truncate">{dest.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Visibility */}
          <fieldset className="flex flex-wrap gap-6 pt-4 border-t border-[#1C201E]/10 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
              />
              <span>{t('admin.packagesCms.fields.published')}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
              />
              <span>{t('admin.packagesCms.fields.featured')}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.archived}
                onChange={(e) => setForm({ ...form, archived: e.target.checked })}
              />
              <span>{t('admin.packagesCms.fields.archived')}</span>
            </label>
          </fieldset>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-60 cursor-pointer"
            >
              {editingDoc
                ? t('admin.packagesCms.actions.saveChanges')
                : t('admin.packagesCms.actions.create')}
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

      {/* List Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.packagesCms.filters.searchPlaceholder')}
            aria-label={t('admin.packagesCms.filters.searchAria')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#1C201E]/20 bg-white"
          />
        </div>
        <select
          aria-label={t('admin.packagesCms.filters.categoryAria')}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('packages.allCategories')}</option>
          {packageCategories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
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

      {/* Package Rows */}
      {loadingList ? (
        <p className="text-sm text-[#5A625D] py-8 text-center">
          {t('admin.packagesCms.messages.loading')}
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.packagesCms.messages.empty')}
        </p>
      ) : (
        <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
          {filtered.map((pkg) => (
            <div
              key={pkg.id}
              className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-[#5A625D] tabular-nums">
                  {pkg.packageCode && <span className="font-mono">{pkg.packageCode} · </span>}
                  <span>{getPackageCategoryName(pkg.tourCategory, packageCategories)}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{pkg.durationDays} {t('common.days')}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className={pkg.priceVerified ? 'text-[#1A3C2F] font-medium' : ''}>
                    {pkg.priceVerified && pkg.indicativePriceNpr > 0
                      ? `${t('admin.packagesCms.status.priceVerified')} (NPR ${pkg.indicativePriceNpr.toLocaleString()})`
                      : t('admin.packagesCms.status.pricePending')}
                  </span>
                  {pkg.availabilityVerified && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="text-[#1A3C2F] font-medium">
                        {t('admin.packagesCms.status.availVerified')}
                      </span>
                    </>
                  )}
                </p>
                <p className="font-semibold text-sm text-[#1C201E]">{pkg.title}</p>
                <p className="text-xs text-[#5A625D]">
                  {pkg.region}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {pkg.archived
                    ? t('admin.packagesCms.status.archived')
                    : pkg.published
                      ? t('admin.packagesCms.status.published')
                      : t('admin.packagesCms.status.draft')}
                  {pkg.featured ? ` · ${t('admin.packagesCms.status.featured')}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEdit(pkg)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.packagesCms.actions.edit')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDuplicate(pkg)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  {t('admin.packagesCms.actions.duplicate')}
                </button>
                {!pkg.archived && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => togglePublish(pkg)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    {pkg.published ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.packagesCms.actions.unpublish')}
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.packagesCms.actions.publish')}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleArchive(pkg)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  {pkg.archived ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.packagesCms.actions.restore')}
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.packagesCms.actions.archive')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(pkg)}
                  aria-label={t('admin.packagesCms.actions.deleteAria', { name: pkg.title })}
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
