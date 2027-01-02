import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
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
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderCog,
  Info,
  MapPin,
  PauseCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/catalog';
import { getPackageCategoryName } from '../data/packageCategories';
import { TREKKING_REGION_GROUPS } from '../data/trekkingCatalog';
import { logAdminActivity } from '../lib/adminRbac';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isSafeHttpOrRelativeUrl, sanitizeString, toSlug } from '../lib/firestoreValidation';
import { validatePackageUniqueness } from '../lib/masterDataRepository';
import { downloadMasterTemplate, exportPackagesToExcel } from '../lib/packageExcel';
import {
  generateUniquePackageCode,
  generateUniquePackageSlug,
  MONTH_OPTIONS,
  NEPAL_PROVINCES,
  normalizePackageStatus,
  statusToFlags,
  SUITABLE_TRAVELER_PRESETS,
  validatePackageForPublish,
} from '../lib/packageHelpers';
import {
  AvailabilityStatus,
  CurrencyCode,
  Destination,
  DifficultyLevel,
  ItineraryDay,
  PackageAddOnService,
  PackageCategory,
  PackageCategoryRecord,
  PackageFaq,
  PackageServiceType,
  PackageStatus,
  ReusablePackageService,
  RoutePoint,
  SeasonalPriceTier,
  TourType,
  TravelPackage,
  TrekkingRegionGroup,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { AdminPackagePreviewModal } from './AdminPackagePreviewModal';

const AdminPackageExcelModal = React.lazy(() =>
  import('./AdminPackageExcelModal').then((m) => ({ default: m.AdminPackageExcelModal })),
);

interface AdminPackagesTabProps {
  destinations: Destination[];
  packageCategories: PackageCategoryRecord[];
  usingLiveDatabase: boolean;
  refreshPublicContent: () => Promise<void>;
  onOpenDestinations?: () => void;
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

const SERVICE_TYPES: PackageServiceType[] = [
  'included',
  'excluded',
  'optional_activity',
  'addon',
  'upgrade',
  'accommodation',
  'transportation',
  'meals',
  'guide',
  'porter',
  'permit',
  'entrance_fee',
];

type SortOption =
  | 'title_asc'
  | 'title_desc'
  | 'price_asc'
  | 'price_desc'
  | 'days_asc'
  | 'days_desc'
  | 'featured_first'
  | 'updated_desc';

interface PackageFormState {
  // 1. Package Information
  title: string;
  slug: string;
  packageCode: string;
  category: PackageCategory;
  tourCategory: string;
  subcategory: string;
  packageType: string;
  shortDescription: string;
  overview: string;

  // 2. Destination Information
  country: string;
  province: string;
  district: string;
  destinationSlug: string;
  region: string;
  relatedDestinationSlugs: string[];
  startPoint: string;
  endPoint: string;

  // 3. Duration & Group
  durationDays: string;
  durationNights: string;
  minGroupSize: string;
  maxGroupSize: string;
  groupSize: string;
  suitableTravelers: string;

  // 4. Pricing
  indicativePriceNpr: string;
  priceCurrency: CurrencyCode;
  priceVerified: boolean;
  priceNote: string;
  childPrice: string;
  singleSupplement: string;
  discountPercent: string;
  discountNote: string;
  advancePaymentPercent: string;
  advancePaymentNote: string;
  seasonalPricing: SeasonalPriceTier[];

  // 5. Itinerary
  itinerary: ItineraryDay[];

  // 6. Services
  inclusions: string;
  exclusions: string;
  accommodation: string;
  transportation: string;
  meals: string;
  guideInfo: string;
  porterInfo: string;
  guidePorterInfo: string;
  requiredPermits: string;
  entranceFees: string;

  // 7. Seasonal Information
  bestSeason: string;
  availableMonths: string[];
  departureDates: string;

  // 8. Activities & Add-ons
  activities: string;
  optionalActivities: string;
  addOnServices: PackageAddOnService[];
  additionalPackages: string;
  upgradeOptions: string;

  // 9. Package Highlights
  highlights: string;
  specialExperiences: string;
  culturalActivities: string;
  adventureActivities: string;

  // 10. Requirements & Trekking Specs
  difficulty: DifficultyLevel | 'Not Applicable';
  fitnessLevel: string;
  ageRestrictions: string;
  requiredDocuments: string;
  physicalPreparation: string;
  insuranceRequirements: string;
  packingList: string;
  trekkingRegionGroup: TrekkingRegionGroup | '';
  walkingHoursPerDay: string;
  totalDistanceKm: string;
  distanceVerified: boolean;
  maxAltitudeM: string;
  weatherInfo: string;
  safetyInfo: string;
  altitudeAwareness: string;

  // 11. Booking & Policies
  bookingDeadline: string;
  availabilityStatus: AvailabilityStatus;
  availabilityVerified: boolean;
  tourType: TourType;
  departureType: string;
  cancellationPolicy: string;
  refundPolicy: string;
  bookingConditions: string;
  faqs: PackageFaq[];

  // 12. Media & Map
  imageUrl: string;
  galleryImages: string;
  videoUrl: string;
  brochurePdfUrl: string;
  mapLocation: string;
  routePoints: RoutePoint[];

  // 13. SEO
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;

  // 14. Administration
  status: PackageStatus;
  featured: boolean;
}

const EMPTY_FORM: PackageFormState = {
  title: '',
  slug: '',
  packageCode: '',
  category: 'tour',
  tourCategory: 'nepal-holiday',
  subcategory: '',
  packageType: '',
  shortDescription: '',
  overview: '',
  country: 'Nepal',
  province: '',
  district: '',
  destinationSlug: '',
  region: '',
  relatedDestinationSlugs: [],
  startPoint: '',
  endPoint: '',
  durationDays: '5',
  durationNights: '4',
  minGroupSize: '2',
  maxGroupSize: '12',
  groupSize: '2 – 12 Travelers',
  suitableTravelers: '',
  indicativePriceNpr: '0',
  priceCurrency: 'NPR',
  priceVerified: false,
  priceNote: '',
  childPrice: '',
  singleSupplement: '',
  discountPercent: '',
  discountNote: '',
  advancePaymentPercent: '',
  advancePaymentNote: '',
  seasonalPricing: [],
  itinerary: [],
  inclusions: '',
  exclusions: '',
  accommodation: '',
  transportation: '',
  meals: '',
  guideInfo: '',
  porterInfo: '',
  guidePorterInfo: '',
  requiredPermits: '',
  entranceFees: '',
  bestSeason: 'Oct–Nov & Mar–May',
  availableMonths: ['Mar', 'Apr', 'May', 'Oct', 'Nov'],
  departureDates: '',
  activities: '',
  optionalActivities: '',
  addOnServices: [],
  additionalPackages: '',
  upgradeOptions: '',
  highlights: '',
  specialExperiences: '',
  culturalActivities: '',
  adventureActivities: '',
  difficulty: 'Easy',
  fitnessLevel: '',
  ageRestrictions: '',
  requiredDocuments: '',
  physicalPreparation: '',
  insuranceRequirements: '',
  packingList: '',
  trekkingRegionGroup: '',
  walkingHoursPerDay: '',
  totalDistanceKm: '',
  distanceVerified: false,
  maxAltitudeM: '1400',
  weatherInfo: '',
  safetyInfo: '',
  altitudeAwareness: '',
  bookingDeadline: '',
  availabilityStatus: 'on_request',
  availabilityVerified: false,
  tourType: 'both',
  departureType: '',
  cancellationPolicy: '',
  refundPolicy: '',
  bookingConditions: '',
  faqs: [],
  imageUrl: IMAGES.kathmandu,
  galleryImages: '',
  videoUrl: '',
  brochurePdfUrl: '',
  mapLocation: '',
  routePoints: [],
  seoTitle: '',
  seoDescription: '',
  seoKeywords: '',
  status: 'draft',
  featured: false,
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

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function AdminPackagesTab({
  destinations,
  packageCategories,
  usingLiveDatabase,
  refreshPublicContent,
  onOpenDestinations,
  onFlash,
  onError,
}: AdminPackagesTabProps) {
  const { user, adminRole, t } = useApp();
  const [allPkgs, setAllPkgs] = useState<TravelPackage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);

  // Sub-panels & modals
  const [editingDoc, setEditingDoc] = useState<TravelPackage | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [showServices, setShowServices] = useState(false);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<TravelPackage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TravelPackage | null>(null);
  const [pendingCategoryDelete, setPendingCategoryDelete] = useState<PackageCategoryRecord | null>(null);
  const [pendingServiceDelete, setPendingServiceDelete] = useState<ReusablePackageService | null>(null);

  const [form, setForm] = useState<PackageFormState>(EMPTY_FORM);

  // Category CRUD state
  const [editingCat, setEditingCat] = useState<PackageCategoryRecord | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatParent, setNewCatParent] = useState<PackageCategory>('tour');

  // Reusable Service Library state
  const [services, setServices] = useState<ReusablePackageService[]>([]);
  const [editingService, setEditingService] = useState<ReusablePackageService | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [serviceType, setServiceType] = useState<PackageServiceType>('included');
  const [serviceDesc, setServiceDesc] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceCurrency, setServiceCurrency] = useState<CurrencyCode>('NPR');
  const [selectedServiceToInsert, setSelectedServiceToInsert] = useState('');

  // Filters, sorting, pagination
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PackageStatus>('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | DifficultyLevel | 'Not Applicable'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('title_asc');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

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

  const loadServices = useCallback(async () => {
    try {
      const snap = await getDocs(collection(db, 'packageServices'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ReusablePackageService, 'id'>) }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      setServices(list);
    } catch {
      // Collection may not have rules deployed yet or be empty
    }
  }, []);

  useEffect(() => {
    loadAllPackages();
    loadServices();
  }, [loadAllPackages, loadServices]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, statusFilter, countryFilter, difficultyFilter, sortBy, pageSize]);

  const stats = useMemo(() => {
    const published = allPkgs.filter((p) => normalizePackageStatus(p) === 'published').length;
    const draft = allPkgs.filter((p) => normalizePackageStatus(p) === 'draft').length;
    const paused = allPkgs.filter((p) => normalizePackageStatus(p) === 'paused').length;
    const archived = allPkgs.filter((p) => normalizePackageStatus(p) === 'archived').length;
    const verified = allPkgs.filter((p) => p.priceVerified && p.indicativePriceNpr > 0).length;
    return { total: allPkgs.length, published, draft, paused, archived, verified };
  }, [allPkgs]);

  const countryOptions = useMemo(() => {
    const set = new Set<string>(['Nepal']);
    for (const p of allPkgs) {
      if (p.country?.trim()) set.add(p.country.trim());
    }
    return [...set].sort();
  }, [allPkgs]);

  const filteredAndSorted = useMemo(() => {
    const filteredList = allPkgs.filter((p) => {
      const st = normalizePackageStatus(p);
      if (categoryFilter !== 'all' && p.tourCategory !== categoryFilter) return false;
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (countryFilter !== 'all' && (p.country || 'Nepal') !== countryFilter) return false;
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${p.title} ${p.packageCode ?? ''} ${p.slug} ${p.region} ${p.country ?? ''} ${p.district ?? ''} ${p.subcategory ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filteredList].sort((a, b) => {
      switch (sortBy) {
        case 'title_desc':
          return b.title.localeCompare(a.title);
        case 'price_asc':
          return (a.indicativePriceNpr ?? 0) - (b.indicativePriceNpr ?? 0);
        case 'price_desc':
          return (b.indicativePriceNpr ?? 0) - (a.indicativePriceNpr ?? 0);
        case 'days_asc':
          return a.durationDays - b.durationDays;
        case 'days_desc':
          return b.durationDays - a.durationDays;
        case 'featured_first':
          return Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.title.localeCompare(b.title);
        case 'updated_desc':
          return toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt);
        case 'title_asc':
        default:
          return a.title.localeCompare(b.title);
      }
    });
  }, [allPkgs, categoryFilter, statusFilter, countryFilter, difficultyFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPackages = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const buildCandidatePackageFromForm = useCallback((): Partial<TravelPackage> => {
    const slug = toSlug(form.slug || form.title);
    const code =
      sanitizeString(form.packageCode, 40) ||
      generateUniquePackageCode(form.category, allPkgs, editingDoc?.id);
    return {
      title: sanitizeString(form.title, 150),
      slug,
      packageCode: code,
      category: form.category,
      region: sanitizeString(form.region, 100),
      durationDays: Number(form.durationDays) || 0,
      shortDescription: sanitizeString(form.shortDescription, 400),
      overview: sanitizeString(form.overview, 4000),
      destinationSlug: form.destinationSlug,
      relatedDestinationSlugs: form.relatedDestinationSlugs,
      startPoint: sanitizeString(form.startPoint, 160),
      indicativePriceNpr: Number(form.indicativePriceNpr) || 0,
      cancellationPolicy: sanitizeString(form.cancellationPolicy, 1500),
      bookingConditions: sanitizeString(form.bookingConditions, 1500),
      imageUrl: sanitizeString(form.imageUrl, 500),
      videoUrl: sanitizeString(form.videoUrl, 500),
      brochurePdfUrl: sanitizeString(form.brochurePdfUrl, 500),
    };
  }, [form, allPkgs, editingDoc]);

  const publishReadinessMissing = useMemo(
    () => validatePackageForPublish(buildCandidatePackageFromForm()),
    [buildCandidatePackageFromForm],
  );

  const openCreate = () => {
    const defaultCategory: PackageCategory = 'tour';
    setEditingDoc(null);
    setForm({
      ...EMPTY_FORM,
      tourCategory: packageCategories[0]?.slug ?? 'nepal-holiday',
      packageCode: generateUniquePackageCode(defaultCategory, allPkgs),
    });
    setShowForm(true);
  };

  const openEdit = (pkg: TravelPackage) => {
    const status = normalizePackageStatus(pkg);
    setEditingDoc(pkg);
    setForm({
      title: pkg.title,
      slug: pkg.slug,
      packageCode: pkg.packageCode || generateUniquePackageCode(pkg.category, allPkgs, pkg.id),
      category: pkg.category,
      tourCategory: pkg.tourCategory ?? 'nepal-holiday',
      subcategory: pkg.subcategory ?? '',
      packageType: pkg.packageType ?? '',
      shortDescription: pkg.shortDescription ?? '',
      overview: pkg.overview ?? '',
      country: pkg.country ?? 'Nepal',
      province: pkg.province ?? '',
      district: pkg.district ?? '',
      destinationSlug: pkg.destinationSlug ?? '',
      region: pkg.region,
      relatedDestinationSlugs: pkg.relatedDestinationSlugs ?? [],
      startPoint: pkg.startPoint ?? '',
      endPoint: pkg.endPoint ?? '',
      durationDays: String(pkg.durationDays),
      durationNights: String(pkg.durationNights ?? Math.max(0, pkg.durationDays - 1)),
      minGroupSize: String(pkg.minGroupSize ?? 2),
      maxGroupSize: String(pkg.maxGroupSize ?? 12),
      groupSize: pkg.groupSize ?? '',
      suitableTravelers: (pkg.suitableTravelers ?? []).join(', '),
      indicativePriceNpr: String(pkg.indicativePriceNpr ?? 0),
      priceCurrency: pkg.priceCurrency ?? 'NPR',
      priceVerified: Boolean(pkg.priceVerified),
      priceNote: pkg.priceNote ?? '',
      childPrice: pkg.childPrice !== undefined ? String(pkg.childPrice) : '',
      singleSupplement: pkg.singleSupplement !== undefined ? String(pkg.singleSupplement) : '',
      discountPercent: pkg.discountPercent !== undefined ? String(pkg.discountPercent) : '',
      discountNote: pkg.discountNote ?? '',
      advancePaymentPercent:
        pkg.advancePaymentPercent !== undefined ? String(pkg.advancePaymentPercent) : '',
      advancePaymentNote: pkg.advancePaymentNote ?? '',
      seasonalPricing: pkg.seasonalPricing ? pkg.seasonalPricing.map((s) => ({ ...s })) : [],
      itinerary: pkg.itinerary ? pkg.itinerary.map((d) => ({ ...d })) : [],
      inclusions: (pkg.inclusions ?? []).join('\n'),
      exclusions: (pkg.exclusions ?? []).join('\n'),
      accommodation: pkg.accommodation ?? '',
      transportation: pkg.transportation ?? '',
      meals: pkg.meals ?? '',
      guideInfo: pkg.guideInfo ?? pkg.guidePorterInfo ?? '',
      porterInfo: pkg.porterInfo ?? '',
      guidePorterInfo: pkg.guidePorterInfo ?? '',
      requiredPermits: (pkg.requiredPermits ?? []).join('\n'),
      entranceFees: pkg.entranceFees ?? '',
      bestSeason: pkg.bestSeason ?? '',
      availableMonths: pkg.availableMonths ?? [],
      departureDates: (pkg.departureDates ?? []).join('\n'),
      activities: (pkg.activities ?? []).join(', '),
      optionalActivities: (pkg.optionalActivities ?? []).join('\n'),
      addOnServices: pkg.addOnServices ? pkg.addOnServices.map((a) => ({ ...a })) : [],
      additionalPackages: (pkg.additionalPackages ?? []).join(', '),
      upgradeOptions: (pkg.upgradeOptions ?? []).join('\n'),
      highlights: (pkg.highlights ?? []).join('\n'),
      specialExperiences: (pkg.specialExperiences ?? []).join('\n'),
      culturalActivities: (pkg.culturalActivities ?? []).join('\n'),
      adventureActivities: (pkg.adventureActivities ?? []).join('\n'),
      difficulty: pkg.difficulty,
      fitnessLevel: pkg.fitnessLevel ?? '',
      ageRestrictions: pkg.ageRestrictions ?? '',
      requiredDocuments: (pkg.requiredDocuments ?? []).join('\n'),
      physicalPreparation: pkg.physicalPreparation ?? '',
      insuranceRequirements: pkg.insuranceRequirements ?? '',
      packingList: (pkg.packingList ?? []).join('\n'),
      trekkingRegionGroup: pkg.trekkingRegionGroup ?? '',
      walkingHoursPerDay: pkg.walkingHoursPerDay ?? '',
      totalDistanceKm: pkg.totalDistanceKm !== undefined ? String(pkg.totalDistanceKm) : '',
      distanceVerified: Boolean(pkg.distanceVerified),
      maxAltitudeM: String(pkg.maxAltitudeM ?? 0),
      weatherInfo: pkg.weatherInfo ?? '',
      safetyInfo: pkg.safetyInfo ?? '',
      altitudeAwareness: pkg.altitudeAwareness ?? '',
      bookingDeadline: pkg.bookingDeadline ?? '',
      availabilityStatus: pkg.availabilityStatus ?? 'on_request',
      availabilityVerified: Boolean(pkg.availabilityVerified),
      tourType: pkg.tourType ?? 'both',
      departureType: pkg.departureType ?? '',
      cancellationPolicy: pkg.cancellationPolicy ?? '',
      refundPolicy: pkg.refundPolicy ?? '',
      bookingConditions: pkg.bookingConditions ?? '',
      faqs: pkg.faqs ? pkg.faqs.map((f) => ({ ...f })) : [],
      imageUrl: pkg.imageUrl ?? IMAGES.kathmandu,
      galleryImages: (pkg.galleryImages ?? []).join('\n'),
      videoUrl: pkg.videoUrl ?? '',
      brochurePdfUrl: pkg.brochurePdfUrl ?? '',
      mapLocation: pkg.mapLocation ?? '',
      routePoints: pkg.routePoints ? pkg.routePoints.map((rp) => ({ ...rp })) : [],
      seoTitle: pkg.seoTitle ?? '',
      seoDescription: pkg.seoDescription ?? '',
      seoKeywords: pkg.seoKeywords ?? '',
      status,
      featured: Boolean(pkg.featured),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = sanitizeString(form.title, 150);
    if (title.length < 3) return onError(t('admin.packagesCms.messages.titleInvalid'));

    const slug = form.slug.trim()
      ? toSlug(form.slug)
      : generateUniquePackageSlug(title, allPkgs, editingDoc?.id);
    if (slug.length < 2) return onError(t('admin.packagesCms.messages.slugInvalid'));

    const packageCode = (
      sanitizeString(form.packageCode, 40) ||
      generateUniquePackageCode(form.category, allPkgs, editingDoc?.id)
    ).toUpperCase();

    const docIdCandidate = editingDoc
      ? editingDoc.id
      : `pkg-${slug.slice(0, 60)}-${Date.now().toString(36).slice(-4)}`;
    const uniqueness = validatePackageUniqueness(
      { id: docIdCandidate, slug, packageCode, title },
      allPkgs,
      editingDoc?.id,
    );
    if (uniqueness.errors.length > 0) {
      return onError(uniqueness.errors.join(' '));
    }

    const region = sanitizeString(form.region, 100);
    if (!region) return onError(t('admin.packagesCms.messages.regionRequired'));

    if (!isSafeHttpOrRelativeUrl(form.imageUrl) || !isSafeHttpOrRelativeUrl(form.videoUrl) || !isSafeHttpOrRelativeUrl(form.brochurePdfUrl)) {
      return onError('Please enter valid http(s) or relative URLs for images, video, and brochure PDF.');
    }

    // Validate mandatory fields if attempting to publish
    if (form.status === 'published') {
      const candidate = {
        ...buildCandidatePackageFromForm(),
        title,
        slug,
        packageCode,
        region,
      };
      const missing = validatePackageForPublish(candidate);
      if (missing.length > 0) {
        return onError(
          t('admin.packagesCms.messages.publishValidationFailed', {
            fields: missing.join(', '),
          }),
        );
      }
    }

    const docId = editingDoc
      ? editingDoc.id
      : `pkg-${slug.slice(0, 60)}-${Date.now().toString(36).slice(-4)}`;

    const cleanedItinerary: ItineraryDay[] = form.itinerary
      .filter((d) => d.title.trim())
      .slice(0, 120)
      .map((d, idx) => ({
        day: idx + 1,
        title: sanitizeString(d.title, 160),
        description: sanitizeString(d.description || '', 1200),
        ...(d.destination ? { destination: sanitizeString(d.destination, 120) } : {}),
        ...(d.startTime ? { startTime: sanitizeString(d.startTime, 40) } : {}),
        ...(d.endTime ? { endTime: sanitizeString(d.endTime, 40) } : {}),
        ...(d.transportation ? { transportation: sanitizeString(d.transportation, 160) } : {}),
        ...(d.meals ? { meals: sanitizeString(d.meals, 100) } : {}),
        ...(d.accommodation ? { accommodation: sanitizeString(d.accommodation, 120) } : {}),
        ...(d.altitudeM !== undefined && d.altitudeM > 0 ? { altitudeM: Number(d.altitudeM) } : {}),
        ...(d.walkingDuration ? { walkingDuration: sanitizeString(d.walkingDuration, 80) } : {}),
        ...(d.approxDistance ? { approxDistance: sanitizeString(d.approxDistance, 80) } : {}),
        ...(d.importantNotes ? { importantNotes: sanitizeString(d.importantNotes, 300) } : {}),
      }));

    const cleanedSeasonalPricing: SeasonalPriceTier[] = form.seasonalPricing
      .filter((s) => s.season.trim() && Number(s.price) >= 0)
      .slice(0, 12)
      .map((s) => ({
        season: sanitizeString(s.season, 100),
        ...(s.months ? { months: sanitizeString(s.months, 100) } : {}),
        price: Math.max(0, Number(s.price) || 0),
        currency: s.currency || form.priceCurrency,
        ...(s.note ? { note: sanitizeString(s.note, 200) } : {}),
      }));

    const cleanedAddOns: PackageAddOnService[] = form.addOnServices
      .filter((a) => a.name.trim())
      .slice(0, 25)
      .map((a) => ({
        name: sanitizeString(a.name, 140),
        ...(a.price !== undefined && a.price !== null && String(a.price) !== ''
          ? { price: Math.max(0, Number(a.price) || 0) }
          : {}),
        currency: a.currency || form.priceCurrency,
        ...(a.description ? { description: sanitizeString(a.description, 240) } : {}),
      }));

    const cleanedRoutePoints: RoutePoint[] = form.routePoints
      .filter((rp) => rp.name.trim() && Number.isFinite(rp.lat) && Number.isFinite(rp.lng))
      .slice(0, 35)
      .map((rp) => ({
        name: sanitizeString(rp.name, 120),
        lat: Number(rp.lat),
        lng: Number(rp.lng),
        elevationM: Math.max(0, Number(rp.elevationM) || 0),
        ...(rp.note ? { note: sanitizeString(rp.note, 200) } : {}),
      }));

    const cleanedFaqs: PackageFaq[] = form.faqs
      .filter((f) => f.question.trim() && f.answer.trim())
      .slice(0, 20)
      .map((f) => ({
        question: sanitizeString(f.question, 260),
        answer: sanitizeString(f.answer, 1200),
      }));

    const actor = user?.email || 'Admin';
    const combinedGuidePorter =
      sanitizeString(form.guidePorterInfo, 1000) ||
      sanitizeString([form.guideInfo.trim(), form.porterInfo.trim()].filter(Boolean).join(' '), 1000);
    const statusFlags = statusToFlags(form.status);

    const payload: Record<string, unknown> = {
      slug,
      packageCode,
      title,
      category: form.category,
      tourCategory: sanitizeString(form.tourCategory, 100),
      subcategory: sanitizeString(form.subcategory, 100),
      packageType: sanitizeString(form.packageType, 80),
      country: sanitizeString(form.country, 80) || 'Nepal',
      province: sanitizeString(form.province, 100),
      district: sanitizeString(form.district, 100),
      destinationSlug: form.destinationSlug ? toSlug(form.destinationSlug) : '',
      region,
      relatedDestinationSlugs: form.relatedDestinationSlugs.slice(0, 20),
      startPoint: sanitizeString(form.startPoint, 160),
      endPoint: sanitizeString(form.endPoint, 160),
      durationDays: Math.max(1, Math.min(120, Number(form.durationDays) || 1)),
      durationNights: Math.max(0, Math.min(120, Number(form.durationNights) || 0)),
      minGroupSize: Math.max(1, Number(form.minGroupSize) || 1),
      maxGroupSize: Math.max(1, Number(form.maxGroupSize) || 12),
      groupSize: sanitizeString(form.groupSize, 60),
      suitableTravelers: parseCsvList(form.suitableTravelers, 15, 80),
      indicativePriceNpr: Math.max(0, Math.min(50000000, Number(form.indicativePriceNpr) || 0)),
      priceCurrency: form.priceCurrency,
      priceVerified: form.priceVerified,
      priceNote: sanitizeString(form.priceNote, 200),
      discountNote: sanitizeString(form.discountNote, 200),
      advancePaymentNote: sanitizeString(form.advancePaymentNote, 200),
      seasonalPricing: cleanedSeasonalPricing,
      shortDescription: sanitizeString(form.shortDescription, 400),
      overview: sanitizeString(form.overview, 4000),
      highlights: parseLineList(form.highlights, 25, 220),
      specialExperiences: parseLineList(form.specialExperiences, 20, 220),
      culturalActivities: parseLineList(form.culturalActivities, 20, 220),
      adventureActivities: parseLineList(form.adventureActivities, 20, 220),
      inclusions: parseLineList(form.inclusions, 35, 220),
      exclusions: parseLineList(form.exclusions, 35, 220),
      accommodation: sanitizeString(form.accommodation, 300),
      transportation: sanitizeString(form.transportation, 300),
      meals: sanitizeString(form.meals, 300),
      guideInfo: sanitizeString(form.guideInfo, 600),
      porterInfo: sanitizeString(form.porterInfo, 600),
      guidePorterInfo: combinedGuidePorter,
      requiredPermits: parseLineList(form.requiredPermits, 20, 220),
      entranceFees: sanitizeString(form.entranceFees, 400),
      bestSeason: sanitizeString(form.bestSeason, 100),
      availableMonths: form.availableMonths.slice(0, 12),
      departureDates: parseDepartureDates(form.departureDates),
      activities: parseCsvList(form.activities, 25, 100),
      optionalActivities: parseLineList(form.optionalActivities, 25, 160),
      addOnServices: cleanedAddOns,
      additionalPackages: parseCsvList(form.additionalPackages, 15, 120),
      upgradeOptions: parseLineList(form.upgradeOptions, 20, 180),
      difficulty: form.difficulty,
      fitnessLevel: sanitizeString(form.fitnessLevel, 120),
      ageRestrictions: sanitizeString(form.ageRestrictions, 200),
      requiredDocuments: parseLineList(form.requiredDocuments, 20, 160),
      physicalPreparation: sanitizeString(form.physicalPreparation, 1000),
      insuranceRequirements: sanitizeString(form.insuranceRequirements, 1000),
      packingList: parseLineList(form.packingList, 35, 220),
      trekkingRegionGroup: form.trekkingRegionGroup
        ? sanitizeString(form.trekkingRegionGroup, 80)
        : '',
      walkingHoursPerDay: sanitizeString(form.walkingHoursPerDay, 100),
      totalDistanceKm: Math.max(0, Number(form.totalDistanceKm) || 0),
      distanceVerified: form.distanceVerified,
      maxAltitudeM: Math.max(0, Number(form.maxAltitudeM) || 0),
      weatherInfo: sanitizeString(form.weatherInfo, 1000),
      safetyInfo: sanitizeString(form.safetyInfo, 1200),
      altitudeAwareness: sanitizeString(form.altitudeAwareness, 1200),
      bookingDeadline: sanitizeString(form.bookingDeadline, 120),
      availabilityStatus: form.availabilityStatus,
      availabilityVerified: form.availabilityVerified,
      tourType: form.tourType,
      departureType: sanitizeString(form.departureType, 80),
      cancellationPolicy: sanitizeString(form.cancellationPolicy, 1500),
      refundPolicy: sanitizeString(form.refundPolicy, 1500),
      bookingConditions: sanitizeString(form.bookingConditions, 1500),
      itinerary: cleanedItinerary,
      faqs: cleanedFaqs,
      routePoints: cleanedRoutePoints,
      mapLocation: sanitizeString(form.mapLocation, 240),
      imageUrl: sanitizeString(form.imageUrl, 500),
      galleryImages: parseLineList(form.galleryImages, 20, 500).filter((u) =>
        isSafeHttpOrRelativeUrl(u),
      ),
      videoUrl: sanitizeString(form.videoUrl, 500),
      brochurePdfUrl: sanitizeString(form.brochurePdfUrl, 500),
      seoTitle: sanitizeString(form.seoTitle, 160),
      seoDescription: sanitizeString(form.seoDescription, 320),
      seoKeywords: sanitizeString(form.seoKeywords, 320),
      featured: form.featured,
      ...statusFlags,
      updatedBy: actor,
      updatedAt: serverTimestamp(),
    };

    if (form.childPrice.trim() !== '' && Number.isFinite(Number(form.childPrice))) {
      payload.childPrice = Math.max(0, Number(form.childPrice));
    }
    if (form.singleSupplement.trim() !== '' && Number.isFinite(Number(form.singleSupplement))) {
      payload.singleSupplement = Math.max(0, Number(form.singleSupplement));
    }
    if (form.discountPercent.trim() !== '' && Number.isFinite(Number(form.discountPercent))) {
      payload.discountPercent = Math.max(0, Math.min(100, Number(form.discountPercent)));
    }
    if (
      form.advancePaymentPercent.trim() !== '' &&
      Number.isFinite(Number(form.advancePaymentPercent))
    ) {
      payload.advancePaymentPercent = Math.max(
        0,
        Math.min(100, Number(form.advancePaymentPercent)),
      );
    }

    setBusy(true);
    try {
      if (editingDoc) {
        const createdAtVal =
          editingDoc.createdAt instanceof Timestamp ? editingDoc.createdAt : serverTimestamp();
        await updateDoc(doc(db, 'packages', docId), {
          ...payload,
          createdBy: editingDoc.createdBy || actor,
          createdAt: createdAtVal,
        });
        await logAdminActivity({
          actorUid: user?.uid,
          actorEmail: user?.email,
          actorRole: adminRole,
          action: 'update',
          module: 'packages',
          targetId: docId,
          targetLabel: title,
          summary: `Updated package ${title} (${packageCode})`,
        });
        onFlash(t('admin.packagesCms.messages.updated', { name: title }));
      } else {
        await setDoc(doc(db, 'packages', docId), {
          ...payload,
          createdBy: actor,
          createdAt: serverTimestamp(),
        });
        await logAdminActivity({
          actorUid: user?.uid,
          actorEmail: user?.email,
          actorRole: adminRole,
          action: 'create',
          module: 'packages',
          targetId: docId,
          targetLabel: title,
          summary: `Created package ${title} (${packageCode})`,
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
      const actor = user?.email || 'Admin';
      const copyTitle = sanitizeString(`${pkg.title} (Copy)`, 150);
      const copySlug = generateUniquePackageSlug(`${pkg.slug}-copy`, allPkgs);
      const copyCode = generateUniquePackageCode(pkg.category, allPkgs);
      const copyId = `pkg-${copySlug.slice(0, 50)}-${Date.now().toString(36).slice(-4)}`;
      const { id: _ignored, createdAt: _c, updatedAt: _u, ...rest } = pkg;
      void _ignored;
      void _c;
      void _u;

      await setDoc(doc(db, 'packages', copyId), {
        ...rest,
        slug: copySlug,
        title: copyTitle,
        packageCode: copyCode,
        priceVerified: false,
        availabilityVerified: false,
        featured: false,
        ...statusToFlags('draft'),
        createdBy: actor,
        updatedBy: actor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'create',
        module: 'packages',
        targetId: copyId,
        targetLabel: copyTitle,
        summary: `Duplicated ${pkg.title} into draft ${copyTitle}`,
      });
      await loadAllPackages();
      onFlash(t('admin.packagesCms.messages.duplicated', { name: copyTitle }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeStatus = async (pkg: TravelPackage, nextStatus: PackageStatus) => {
    if (nextStatus === 'published') {
      const missing = validatePackageForPublish(pkg);
      if (missing.length > 0) {
        onError(
          t('admin.packagesCms.messages.publishValidationFailed', {
            fields: missing.join(', '),
          }),
        );
        return;
      }
    }

    setBusy(true);
    try {
      const actor = user?.email || 'Admin';
      const flags = statusToFlags(nextStatus);
      await updateDoc(doc(db, 'packages', pkg.id), {
        ...flags,
        updatedBy: actor,
        updatedAt: serverTimestamp(),
      });
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action:
          nextStatus === 'published'
            ? 'publish'
            : nextStatus === 'archived'
              ? 'archive'
              : 'status_change',
        module: 'packages',
        targetId: pkg.id,
        targetLabel: pkg.title,
        summary: `Changed status of ${pkg.title} to ${nextStatus}`,
      });
      await loadAllPackages();
      await refreshPublicContent();
      const msgKey =
        nextStatus === 'published'
          ? 'statusPublish'
          : nextStatus === 'paused'
            ? 'statusPaused'
            : nextStatus === 'archived'
              ? 'statusArchive'
              : 'statusUnpublish';
      onFlash(t(`admin.packagesCms.messages.${msgKey}`, { name: pkg.title }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.statusFailed'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletePackage = async () => {
    if (!deleteTarget) return;
    const pkg = deleteTarget;
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'packages', pkg.id));
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'delete',
        module: 'packages',
        targetId: pkg.id,
        targetLabel: pkg.title,
        summary: `Deleted package ${pkg.title} (${pkg.packageCode || pkg.id})`,
      });
      setDeleteTarget(null);
      await loadAllPackages();
      await refreshPublicContent();
      onFlash(t('admin.packagesCms.messages.deleted', { name: pkg.title }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.messages.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  // Reusable Category CRUD
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = sanitizeString(newCatName, 100);
    if (name.length < 2) return onError(t('admin.packagesCms.categories.nameInvalid'));
    const slug = editingCat ? editingCat.slug : toSlug(name);
    if (slug.length < 2) return onError(t('admin.packagesCms.categories.nameInvalid'));
    setBusy(true);
    try {
      const id = editingCat ? editingCat.id : `cat-${slug}`;
      await setDoc(doc(db, 'packageCategories', id), {
        slug,
        name,
        description: sanitizeString(newCatDesc, 300),
        parentCategory: newCatParent,
        order: editingCat ? editingCat.order : packageCategories.length + 1,
        updatedAt: serverTimestamp(),
      });
      setNewCatName('');
      setNewCatDesc('');
      setEditingCat(null);
      await refreshPublicContent();
      onFlash(
        editingCat
          ? t('admin.packagesCms.categories.updated', { name })
          : t('admin.packagesCms.categories.added', { name }),
      );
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
      setPendingCategoryDelete(null);
      await refreshPublicContent();
      onFlash(t('admin.packagesCms.categories.deleted', { name: cat.name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.categories.failed'));
    } finally {
      setBusy(false);
    }
  };

  // Reusable Service Library CRUD
  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = sanitizeString(serviceName, 160);
    if (name.length < 2) return onError(t('admin.packagesCms.services.nameInvalid'));
    setBusy(true);
    try {
      const id = editingService
        ? editingService.id
        : `svc-${toSlug(name).slice(0, 40)}-${Date.now().toString(36).slice(-4)}`;
      const payload: Record<string, unknown> = {
        name,
        serviceType,
        description: sanitizeString(serviceDesc, 400),
        currency: serviceCurrency,
        order: editingService ? editingService.order : services.length + 1,
        updatedAt: serverTimestamp(),
      };
      if (servicePrice.trim() !== '' && Number.isFinite(Number(servicePrice))) {
        payload.defaultPrice = Math.max(0, Number(servicePrice));
      }
      await setDoc(doc(db, 'packageServices', id), payload);
      setEditingService(null);
      setServiceName('');
      setServiceDesc('');
      setServicePrice('');
      await loadServices();
      onFlash(t('admin.packagesCms.services.added', { name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.services.failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteService = async (svc: ReusablePackageService) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'packageServices', svc.id));
      setPendingServiceDelete(null);
      await loadServices();
      onFlash(t('admin.packagesCms.services.deleted', { name: svc.name }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.services.failed'));
    } finally {
      setBusy(false);
    }
  };

  const applyReusableServiceToForm = (svc: ReusablePackageService) => {
    const appendLine = (existing: string, line: string) =>
      existing.trim() ? `${existing.trim()}\n${line}` : line;

    setForm((prev) => {
      switch (svc.serviceType) {
        case 'included':
          return { ...prev, inclusions: appendLine(prev.inclusions, svc.name) };
        case 'excluded':
          return { ...prev, exclusions: appendLine(prev.exclusions, svc.name) };
        case 'optional_activity':
          return { ...prev, optionalActivities: appendLine(prev.optionalActivities, svc.name) };
        case 'upgrade':
          return { ...prev, upgradeOptions: appendLine(prev.upgradeOptions, svc.name) };
        case 'permit':
          return { ...prev, requiredPermits: appendLine(prev.requiredPermits, svc.name) };
        case 'addon':
          return {
            ...prev,
            addOnServices: [
              ...prev.addOnServices,
              {
                name: svc.name,
                price: svc.defaultPrice,
                currency: svc.currency || prev.priceCurrency,
                description: svc.description,
              },
            ],
          };
        case 'accommodation':
          return { ...prev, accommodation: prev.accommodation ? `${prev.accommodation}; ${svc.name}` : svc.name };
        case 'transportation':
          return { ...prev, transportation: prev.transportation ? `${prev.transportation}; ${svc.name}` : svc.name };
        case 'meals':
          return { ...prev, meals: prev.meals ? `${prev.meals}; ${svc.name}` : svc.name };
        case 'guide':
          return { ...prev, guideInfo: prev.guideInfo ? `${prev.guideInfo} ${svc.name}` : svc.name };
        case 'porter':
          return { ...prev, porterInfo: prev.porterInfo ? `${prev.porterInfo} ${svc.name}` : svc.name };
        case 'entrance_fee':
          return { ...prev, entranceFees: prev.entranceFees ? `${prev.entranceFees} ${svc.name}` : svc.name };
        default:
          return prev;
      }
    });
    onFlash(t('admin.packagesCms.services.inserted', { name: svc.name }));
  };

  const toggleDestSlug = (slug: string) => {
    setForm((prev) => ({
      ...prev,
      relatedDestinationSlugs: prev.relatedDestinationSlugs.includes(slug)
        ? prev.relatedDestinationSlugs.filter((s) => s !== slug)
        : [...prev.relatedDestinationSlugs, slug],
    }));
  };

  const toggleMonth = (month: string) => {
    setForm((prev) => ({
      ...prev,
      availableMonths: prev.availableMonths.includes(month)
        ? prev.availableMonths.filter((m) => m !== month)
        : [...prev.availableMonths, month],
    }));
  };

  const toggleSuitableTraveler = (label: string) => {
    const current = parseCsvList(form.suitableTravelers, 20, 80);
    const next = current.includes(label)
      ? current.filter((x) => x !== label)
      : [...current, label];
    setForm((prev) => ({ ...prev, suitableTravelers: next.join(', ') }));
  };

  const moveItineraryDay = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= form.itinerary.length) return;
    const copy = [...form.itinerary];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setForm({ ...form, itinerary: copy });
  };

  const autoPopulateDays = () => {
    const targetCount = Math.max(1, Math.min(120, Number(form.durationDays) || 1));
    const current = [...form.itinerary];
    while (current.length < targetCount) {
      current.push({
        day: current.length + 1,
        title: `Day ${current.length + 1} Schedule`,
        description: '',
        destination: form.region.split(/[·,]/)[0]?.trim() || '',
        startTime: '08:00',
        endTime: '16:00',
        transportation: form.transportation || '',
        meals: 'Breakfast',
        accommodation: form.accommodation || '',
      });
    }
    setForm({ ...form, itinerary: current });
  };

  const handleExportExcel = async () => {
    try {
      const exportList = filteredAndSorted.length > 0 ? filteredAndSorted : allPkgs;
      await exportPackagesToExcel(exportList);
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'export',
        module: 'packages',
        summary: `Exported ${exportList.length} packages to Master Excel (.xlsx)`,
      });
      onFlash(t('admin.packagesCms.excel.exported', { count: exportList.length }));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.excel.failed'));
    }
  };

  const liveUrlPreview = `/${form.category === 'trekking' ? 'trekking' : 'tour-packages'}/${toSlug(form.slug || form.title || 'package-slug')}`;

  return (
    <div className="space-y-8">
      {/* Header & Action Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.packagesCms.title')}</h2>
          <p className="text-xs text-[#5A625D] mt-1 tabular-nums">
            {t('admin.packagesCms.stats', {
              total: stats.total,
              published: stats.published,
              draft: stats.draft,
              paused: stats.paused,
              archived: stats.archived,
              verified: stats.verified,
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await downloadMasterTemplate();
                onFlash(t('admin.packagesCms.excel.templateDownloaded'));
              } catch (err) {
                onError(err instanceof Error ? err.message : t('admin.packagesCms.excel.failed'));
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('admin.packagesCms.downloadTemplate')}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('admin.packagesCms.exportExcel')}
          </button>
          <button
            type="button"
            onClick={() => setShowExcelImport(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1E4D6B]/40 bg-white text-[#1E4D6B] hover:bg-[#F5F2EC] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('admin.packagesCms.importExcel')}
          </button>
          <button
            type="button"
            onClick={() => setShowCategories((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] bg-white hover:bg-[#F5F2EC] cursor-pointer"
          >
            <FolderCog className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {showCategories
              ? t('admin.packagesCms.hideCategories')
              : t('admin.packagesCms.manageCategories')}
          </button>
          <button
            type="button"
            onClick={() => setShowServices((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1A3C2F]/30 text-[#1A3C2F] bg-white hover:bg-[#F5F2EC] cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {showServices
              ? t('admin.packagesCms.hideServices')
              : t('admin.packagesCms.manageServices')}
          </button>
          {onOpenDestinations && (
            <button
              type="button"
              onClick={onOpenDestinations}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#1C201E]/25 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t('admin.packagesCms.manageDestinations')}
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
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

      {/* Reusable Categories Panel */}
      {showCategories && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 space-y-5">
          <h3 className="font-display text-xl text-[#1A3C2F]">
            {t('admin.packagesCms.categories.title')}
          </h3>
          <form onSubmit={handleSaveCategory} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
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
              className="sm:col-span-2 border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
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
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-4 py-2 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
              >
                {editingCat ? t('admin.packagesCms.categories.save') : t('admin.packagesCms.categories.add')}
              </button>
              {editingCat && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setNewCatName('');
                    setNewCatDesc('');
                  }}
                  className="px-3 py-2 text-xs border border-[#1C201E]/20 bg-white cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
            {packageCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 bg-white border border-[#1C201E]/10 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#1C201E] truncate">{cat.name}</p>
                  <p className="text-xs text-[#5A625D] font-mono truncate">
                    {cat.slug} {cat.parentCategory ? `· ${cat.parentCategory}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingCat(cat);
                      setNewCatName(cat.name);
                      setNewCatDesc(cat.description ?? '');
                      setNewCatParent(cat.parentCategory ?? 'tour');
                    }}
                    aria-label={t('admin.packagesCms.categories.editAria', { name: cat.name })}
                    className="p-1.5 text-[#1E4D6B] hover:bg-[#F5F2EC] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingCategoryDelete(cat)}
                    aria-label={t('admin.packagesCms.categories.deleteAria', { name: cat.name })}
                    className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reusable Service Library Panel */}
      {showServices && (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 space-y-5">
          <div>
            <h3 className="font-display text-xl text-[#1A3C2F]">
              {t('admin.packagesCms.services.title')}
            </h3>
            <p className="text-xs text-[#5A625D] mt-1">
              {t('admin.packagesCms.services.subtitle')}
            </p>
          </div>
          <form onSubmit={handleSaveService} className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <input
              type="text"
              required
              placeholder={t('admin.packagesCms.services.namePlaceholder')}
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              className="sm:col-span-2 border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
            <select
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value as PackageServiceType)}
              className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            >
              {SERVICE_TYPES.map((st) => (
                <option key={st} value={st}>
                  {t(`admin.packagesCms.services.types.${st}`)}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder={t('admin.packagesCms.services.descPlaceholder')}
              value={serviceDesc}
              onChange={(e) => setServiceDesc(e.target.value)}
              className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min={0}
                placeholder={t('admin.packagesCms.services.pricePlaceholder')}
                value={servicePrice}
                onChange={(e) => setServicePrice(e.target.value)}
                className="w-full border border-[#1C201E]/20 bg-white px-2.5 py-2 text-sm tabular-nums"
              />
              <select
                value={serviceCurrency}
                onChange={(e) => setServiceCurrency(e.target.value as CurrencyCode)}
                className="border border-[#1C201E]/20 bg-white px-2 py-2 text-xs"
              >
                <option value="NPR">NPR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-4 py-2 text-sm font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-60"
              >
                {editingService
                  ? t('admin.packagesCms.services.save')
                  : t('admin.packagesCms.services.add')}
              </button>
              {editingService && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingService(null);
                    setServiceName('');
                    setServiceDesc('');
                    setServicePrice('');
                  }}
                  className="px-3 py-2 text-xs border border-[#1C201E]/20 bg-white cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>
          </form>

          {services.length === 0 ? (
            <p className="text-xs text-[#5A625D]">{t('admin.packagesCms.services.empty')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
              {services.map((svc) => (
                <div
                  key={svc.id}
                  className="flex items-center justify-between gap-3 bg-white border border-[#1C201E]/10 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#1C201E] truncate">{svc.name}</p>
                    <p className="text-xs text-[#5A625D] truncate">
                      {t(`admin.packagesCms.services.types.${svc.serviceType}`)}
                      {svc.defaultPrice ? ` · ${svc.currency || 'NPR'} ${svc.defaultPrice.toLocaleString()}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {showForm && (
                      <button
                        type="button"
                        onClick={() => applyReusableServiceToForm(svc)}
                        className="px-2 py-1 text-[11px] font-medium bg-[#1A3C2F] text-white cursor-pointer"
                      >
                        + Apply
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingService(svc);
                        setServiceName(svc.name);
                        setServiceType(svc.serviceType);
                        setServiceDesc(svc.description ?? '');
                        setServicePrice(svc.defaultPrice !== undefined ? String(svc.defaultPrice) : '');
                        setServiceCurrency(svc.currency ?? 'NPR');
                      }}
                      className="p-1.5 text-[#1E4D6B] hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingServiceDelete(svc)}
                      className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Package Editor Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-[#F5F2EC] border border-[#1C201E]/12 p-6 sm:p-8 space-y-8"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1C201E]/10">
            <div>
              <h3 className="font-display text-xl text-[#1A3C2F]">
                {editingDoc
                  ? t('admin.packagesCms.editTitle', { name: editingDoc.title })
                  : t('admin.packagesCms.newTitle')}
              </h3>
              <p className="text-xs text-[#5A625D] mt-0.5 font-mono">{liveUrlPreview}</p>
            </div>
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

          {/* 1. Package Information */}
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
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      title: nextTitle,
                      ...(!editingDoc && (!prev.slug || prev.slug === toSlug(prev.title))
                        ? { slug: toSlug(nextTitle) }
                        : {}),
                    }));
                  }}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>

              <div>
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.packageCode')}</span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={form.packageCode}
                    placeholder={t('admin.packagesCms.fields.packageCodePlaceholder')}
                    onChange={(e) => setForm({ ...form, packageCode: e.target.value })}
                    className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        packageCode: generateUniquePackageCode(form.category, allPkgs, editingDoc?.id),
                      })
                    }
                    className="px-2.5 py-2 text-xs font-medium border border-[#1C201E]/20 bg-white hover:bg-[#EAE4D9] cursor-pointer shrink-0 inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    {t('admin.packagesCms.fields.autoGenerateCode')}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.slug')}</span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={form.slug}
                    placeholder={t('admin.packagesCms.fields.slugPlaceholder')}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        slug: generateUniquePackageSlug(form.title, allPkgs, editingDoc?.id),
                      })
                    }
                    className="px-2.5 py-2 text-xs font-medium border border-[#1C201E]/20 bg-white hover:bg-[#EAE4D9] cursor-pointer shrink-0"
                  >
                    {t('admin.packagesCms.fields.autoGenerateSlug')}
                  </button>
                </div>
              </div>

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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.subcategory')}</span>
                <input
                  type="text"
                  value={form.subcategory}
                  placeholder={t('admin.packagesCms.fields.subcategoryPlaceholder')}
                  onChange={(e) => setForm({ ...form, subcategory: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.packageType')}</span>
                <input
                  type="text"
                  value={form.packageType}
                  placeholder={t('admin.packagesCms.fields.packageTypePlaceholder')}
                  onChange={(e) => setForm({ ...form, packageType: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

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
          </fieldset>

          {/* 2. Destination Information */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.destinationInfo')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.country')}</span>
                <input
                  type="text"
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.province')}</span>
                <input
                  type="text"
                  list="nhj-provinces"
                  value={form.province}
                  placeholder={t('admin.packagesCms.fields.provincePlaceholder')}
                  onChange={(e) => setForm({ ...form, province: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
                <datalist id="nhj-provinces">
                  {NEPAL_PROVINCES.map((prov) => (
                    <option key={prov} value={prov} />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.district')}</span>
                <input
                  type="text"
                  value={form.district}
                  placeholder={t('admin.packagesCms.fields.districtPlaceholder')}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.primaryDestination')}</span>
                <select
                  value={form.destinationSlug}
                  onChange={(e) => setForm({ ...form, destinationSlug: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t('admin.packagesCms.fields.selectPrimaryDestination')}</option>
                  {destinations.map((d) => (
                    <option key={d.id} value={d.slug}>
                      {d.name} ({d.region})
                    </option>
                  ))}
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.startPoint')}</span>
                <input
                  type="text"
                  value={form.startPoint}
                  onChange={(e) => setForm({ ...form, startPoint: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.endPoint')}</span>
                <input
                  type="text"
                  value={form.endPoint}
                  onChange={(e) => setForm({ ...form, endPoint: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="space-y-2">
              <span className="text-xs font-medium block">
                {t('admin.packagesCms.fields.relatedDestinations', {
                  count: form.relatedDestinationSlugs.length,
                })}
              </span>
              <div className="max-h-40 overflow-y-auto bg-white border border-[#1C201E]/12 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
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
            </div>
          </fieldset>

          {/* 3. Duration & Group */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.durationGroup')}
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.durationDays')}</span>
                <input
                  type="number"
                  min={1}
                  max={120}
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
                  max={120}
                  value={form.durationNights}
                  onChange={(e) => setForm({ ...form, durationNights: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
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
              <label className="block col-span-2 sm:col-span-1">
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
            <div className="space-y-2">
              <span className="text-xs font-medium block">{t('admin.packagesCms.fields.suitableTravelers')}</span>
              <input
                type="text"
                value={form.suitableTravelers}
                onChange={(e) => setForm({ ...form, suitableTravelers: e.target.value })}
                placeholder="Solo Travelers, Families with Children, Adventure Trekkers"
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap gap-1.5">
                {SUITABLE_TRAVELER_PRESETS.map((preset) => {
                  const active = parseCsvList(form.suitableTravelers, 20, 80).includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => toggleSuitableTraveler(preset)}
                      className={`px-2.5 py-1 text-xs border cursor-pointer ${
                        active
                          ? 'bg-[#1A3C2F] text-white border-[#1A3C2F]'
                          : 'bg-white text-[#1C201E] border-[#1C201E]/20 hover:bg-[#EAE4D9]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </fieldset>

          {/* 4. Pricing & Seasonal Variations */}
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.childPrice')}</span>
                <input
                  type="number"
                  min={0}
                  value={form.childPrice}
                  onChange={(e) => setForm({ ...form, childPrice: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.singleSupplement')}</span>
                <input
                  type="number"
                  min={0}
                  value={form.singleSupplement}
                  onChange={(e) => setForm({ ...form, singleSupplement: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.discountPercent')}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.discountPercent}
                  onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.discountNote')}</span>
                <input
                  type="text"
                  value={form.discountNote}
                  onChange={(e) => setForm({ ...form, discountNote: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.advancePaymentPercent')}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.advancePaymentPercent}
                  onChange={(e) => setForm({ ...form, advancePaymentPercent: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.advancePaymentNote')}</span>
                <input
                  type="text"
                  value={form.advancePaymentNote}
                  onChange={(e) => setForm({ ...form, advancePaymentNote: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={form.priceVerified}
                  onChange={(e) => setForm({ ...form, priceVerified: e.target.checked })}
                />
                <span className="font-medium text-[#1A3C2F]">
                  {t('admin.packagesCms.fields.priceVerified')}
                </span>
              </label>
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
            </div>

            {/* Seasonal Pricing Builder */}
            <div className="space-y-2.5 bg-white border border-[#1C201E]/12 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A3C2F]">
                  Seasonal Price Variations ({form.seasonalPricing.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      seasonalPricing: [
                        ...prev.seasonalPricing,
                        { season: '', months: '', price: Number(prev.indicativePriceNpr) || 0, currency: prev.priceCurrency, note: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addSeasonalTier')}
                </button>
              </div>
              {form.seasonalPricing.map((tier, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.seasonNamePlaceholder')}
                    value={tier.season}
                    onChange={(e) => {
                      const copy = [...form.seasonalPricing];
                      copy[idx] = { ...copy[idx], season: e.target.value };
                      setForm({ ...form, seasonalPricing: copy });
                    }}
                    className="sm:col-span-2 border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.seasonMonthsPlaceholder')}
                    value={tier.months ?? ''}
                    onChange={(e) => {
                      const copy = [...form.seasonalPricing];
                      copy[idx] = { ...copy[idx], months: e.target.value };
                      setForm({ ...form, seasonalPricing: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder={t('admin.packagesCms.fields.seasonPricePlaceholder')}
                    value={tier.price}
                    onChange={(e) => {
                      const copy = [...form.seasonalPricing];
                      copy[idx] = { ...copy[idx], price: Number(e.target.value) || 0 };
                      setForm({ ...form, seasonalPricing: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.seasonNotePlaceholder')}
                    value={tier.note ?? ''}
                    onChange={(e) => {
                      const copy = [...form.seasonalPricing];
                      copy[idx] = { ...copy[idx], note: e.target.value };
                      setForm({ ...form, seasonalPricing: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        seasonalPricing: prev.seasonalPricing.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-xs text-[#991B1B] cursor-pointer text-left sm:text-center"
                  >
                    {t('admin.packagesCms.actions.remove')}
                  </button>
                </div>
              ))}
            </div>
          </fieldset>

          {/* 5. Unlimited Day-by-Day Itinerary */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
                {t('admin.packagesCms.sections.itinerary')} ({form.itinerary.length})
              </legend>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={autoPopulateDays}
                  className="text-xs font-medium text-[#1E4D6B] underline underline-offset-4 cursor-pointer"
                >
                  {t('admin.packagesCms.fields.autoGenerateDays')} ({form.durationDays})
                </button>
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
                          destination: '',
                          startTime: '',
                          endTime: '',
                          transportation: '',
                          meals: '',
                          accommodation: '',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addDay')}
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {form.itinerary.map((step, idx) => (
                <div key={idx} className="bg-white border border-[#1C201E]/12 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E4D6B] tabular-nums">
                      {t('packages.detail.dayLabel', { day: idx + 1 })}
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItineraryDay(idx, -1)}
                        className="inline-flex items-center gap-0.5 text-[#5A625D] hover:text-[#1C201E] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" /> {t('admin.packagesCms.actions.moveUp')}
                      </button>
                      <button
                        type="button"
                        disabled={idx === form.itinerary.length - 1}
                        onClick={() => moveItineraryDay(idx, 1)}
                        className="inline-flex items-center gap-0.5 text-[#5A625D] hover:text-[#1C201E] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" /> {t('admin.packagesCms.actions.moveDown')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            itinerary: prev.itinerary.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-[#991B1B] cursor-pointer"
                      >
                        {t('admin.packagesCms.actions.remove')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayTitlePlaceholder')}
                      value={step.title}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], title: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="lg:col-span-2 border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayLocationPlaceholder')}
                      value={step.destination ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], destination: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayStartTimePlaceholder')}
                      value={step.startTime ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], startTime: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayEndTimePlaceholder')}
                      value={step.endTime ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], endTime: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayTransportPlaceholder')}
                      value={step.transportation ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], transportation: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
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
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayAccPlaceholder')}
                      value={step.accommodation ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], accommodation: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm"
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
                      className="sm:col-span-2 border border-[#1C201E]/20 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayWalkingPlaceholder')}
                      value={step.walkingDuration ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], walkingDuration: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm self-start"
                    />
                    <input
                      type="text"
                      placeholder={t('admin.packagesCms.fields.dayDistancePlaceholder')}
                      value={step.approxDistance ?? ''}
                      onChange={(e) => {
                        const copy = [...form.itinerary];
                        copy[idx] = { ...copy[idx], approxDistance: e.target.value };
                        setForm({ ...form, itinerary: copy });
                      }}
                      className="border border-[#1C201E]/20 px-3 py-1.5 text-sm self-start"
                    />
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          {/* 6. Services, Guide, Porter & Permits */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.services')}
            </legend>
            {services.length > 0 && (
              <div className="bg-white border border-[#1C201E]/12 p-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#1E4D6B]">
                  {t('admin.packagesCms.services.insertLabel')}
                </span>
                <select
                  value={selectedServiceToInsert}
                  onChange={(e) => setSelectedServiceToInsert(e.target.value)}
                  className="flex-1 min-w-[200px] border border-[#1C201E]/20 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="">Select reusable service...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{t(`admin.packagesCms.services.types.${s.serviceType}`)}] {s.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedServiceToInsert}
                  onClick={() => {
                    const match = services.find((s) => s.id === selectedServiceToInsert);
                    if (match) applyReusableServiceToForm(match);
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white disabled:opacity-40 cursor-pointer"
                >
                  Insert into Package
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.transportation')}</span>
                <input
                  type="text"
                  value={form.transportation}
                  onChange={(e) => setForm({ ...form, transportation: e.target.value })}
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
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.guideInfo')}</span>
                <textarea
                  rows={2}
                  value={form.guideInfo}
                  onChange={(e) => setForm({ ...form, guideInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.porterInfo')}</span>
                <textarea
                  rows={2}
                  value={form.porterInfo}
                  onChange={(e) => setForm({ ...form, porterInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.requiredPermits')}</span>
                <textarea
                  rows={2}
                  value={form.requiredPermits}
                  onChange={(e) => setForm({ ...form, requiredPermits: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.entranceFees')}</span>
                <textarea
                  rows={2}
                  value={form.entranceFees}
                  onChange={(e) => setForm({ ...form, entranceFees: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* 7. Seasonal Availability & Departures */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.seasonalDates')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <div className="space-y-1.5">
                <span className="text-xs font-medium block">{t('admin.packagesCms.fields.availableMonths')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {MONTH_OPTIONS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleMonth(m)}
                      className={`px-2 py-1 text-xs border cursor-pointer ${
                        form.availableMonths.includes(m)
                          ? 'bg-[#1A3C2F] text-white border-[#1A3C2F]'
                          : 'bg-white text-[#1C201E] border-[#1C201E]/20'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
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
          </fieldset>

          {/* 8. Activities, Add-ons & Upgrades */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.activitiesAddons')}
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.additionalPackages')}</span>
                <input
                  type="text"
                  value={form.additionalPackages}
                  placeholder="chitwan-wildlife-safari, pokhara-weekend-tour"
                  onChange={(e) => setForm({ ...form, additionalPackages: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.optionalActivities')}</span>
                <textarea
                  rows={3}
                  value={form.optionalActivities}
                  onChange={(e) => setForm({ ...form, optionalActivities: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.upgradeOptions')}</span>
                <textarea
                  rows={3}
                  value={form.upgradeOptions}
                  onChange={(e) => setForm({ ...form, upgradeOptions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="bg-white border border-[#1C201E]/12 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A3C2F]">
                  Add-on Services ({form.addOnServices.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      addOnServices: [
                        ...prev.addOnServices,
                        { name: '', price: undefined, currency: prev.priceCurrency, description: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addAddOnService')}
                </button>
              </div>
              {form.addOnServices.map((addon, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.addOnNamePlaceholder')}
                    value={addon.name}
                    onChange={(e) => {
                      const copy = [...form.addOnServices];
                      copy[idx] = { ...copy[idx], name: e.target.value };
                      setForm({ ...form, addOnServices: copy });
                    }}
                    className="sm:col-span-2 border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder={t('admin.packagesCms.fields.addOnPricePlaceholder')}
                    value={addon.price ?? ''}
                    onChange={(e) => {
                      const copy = [...form.addOnServices];
                      copy[idx] = {
                        ...copy[idx],
                        price: e.target.value === '' ? undefined : Number(e.target.value),
                      };
                      setForm({ ...form, addOnServices: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.addOnDescPlaceholder')}
                    value={addon.description ?? ''}
                    onChange={(e) => {
                      const copy = [...form.addOnServices];
                      copy[idx] = { ...copy[idx], description: e.target.value };
                      setForm({ ...form, addOnServices: copy });
                    }}
                    className="sm:col-span-2 border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        addOnServices: prev.addOnServices.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-xs text-[#991B1B] cursor-pointer text-left sm:text-center"
                  >
                    {t('admin.packagesCms.actions.remove')}
                  </button>
                </div>
              ))}
            </div>
          </fieldset>

          {/* 9. Package Highlights */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.highlightsSection')}
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.highlights')}</span>
                <textarea
                  rows={3}
                  value={form.highlights}
                  onChange={(e) => setForm({ ...form, highlights: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.specialExperiences')}</span>
                <textarea
                  rows={3}
                  value={form.specialExperiences}
                  onChange={(e) => setForm({ ...form, specialExperiences: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.culturalActivities')}</span>
                <textarea
                  rows={3}
                  value={form.culturalActivities}
                  onChange={(e) => setForm({ ...form, culturalActivities: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.adventureActivities')}</span>
                <textarea
                  rows={3}
                  value={form.adventureActivities}
                  onChange={(e) => setForm({ ...form, adventureActivities: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* 10. Requirements, Safety & Trekking Specs */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.requirements')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.fitnessLevel')}</span>
                <input
                  type="text"
                  value={form.fitnessLevel}
                  placeholder={t('admin.packagesCms.fields.fitnessLevelPlaceholder')}
                  onChange={(e) => setForm({ ...form, fitnessLevel: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.ageRestrictions')}</span>
                <input
                  type="text"
                  value={form.ageRestrictions}
                  placeholder={t('admin.packagesCms.fields.ageRestrictionsPlaceholder')}
                  onChange={(e) => setForm({ ...form, ageRestrictions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.trekkingRegionGroup')}</span>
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.walkingHoursPerDay')}</span>
                <input
                  type="text"
                  value={form.walkingHoursPerDay}
                  placeholder={t('admin.packagesCms.fields.walkingHoursPlaceholder')}
                  onChange={(e) => setForm({ ...form, walkingHoursPerDay: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.totalDistanceKm')}</span>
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.requiredDocuments')}</span>
                <textarea
                  rows={3}
                  value={form.requiredDocuments}
                  onChange={(e) => setForm({ ...form, requiredDocuments: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.packingList')}</span>
                <textarea
                  rows={3}
                  value={form.packingList}
                  onChange={(e) => setForm({ ...form, packingList: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.insuranceRequirements')}</span>
                <textarea
                  rows={2}
                  value={form.insuranceRequirements}
                  onChange={(e) => setForm({ ...form, insuranceRequirements: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.physicalPreparation')}</span>
                <textarea
                  rows={2}
                  value={form.physicalPreparation}
                  onChange={(e) => setForm({ ...form, physicalPreparation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.weatherInfo')}</span>
                <textarea
                  rows={2}
                  value={form.weatherInfo}
                  onChange={(e) => setForm({ ...form, weatherInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.safetyInfo')}</span>
                <textarea
                  rows={2}
                  value={form.safetyInfo}
                  onChange={(e) => setForm({ ...form, safetyInfo: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.altitudeAwareness')}</span>
                <textarea
                  rows={2}
                  value={form.altitudeAwareness}
                  onChange={(e) => setForm({ ...form, altitudeAwareness: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </fieldset>

          {/* 11. Booking Information, Policies & FAQs */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.bookingPolicies')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.bookingDeadline')}</span>
                <input
                  type="text"
                  value={form.bookingDeadline}
                  placeholder={t('admin.packagesCms.fields.bookingDeadlinePlaceholder')}
                  onChange={(e) => setForm({ ...form, bookingDeadline: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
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
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.departureType')}</span>
                <input
                  type="text"
                  value={form.departureType}
                  placeholder={t('admin.packagesCms.fields.departureTypePlaceholder')}
                  onChange={(e) => setForm({ ...form, departureType: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={form.availabilityVerified}
                onChange={(e) => setForm({ ...form, availabilityVerified: e.target.checked })}
              />
              <span className="font-medium text-[#1A3C2F]">
                {t('admin.packagesCms.fields.availabilityVerified')}
              </span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.cancellationPolicy')}</span>
                <textarea
                  rows={3}
                  value={form.cancellationPolicy}
                  onChange={(e) => setForm({ ...form, cancellationPolicy: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.refundPolicy')}</span>
                <textarea
                  rows={3}
                  value={form.refundPolicy}
                  onChange={(e) => setForm({ ...form, refundPolicy: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.bookingConditions')}</span>
                <textarea
                  rows={3}
                  value={form.bookingConditions}
                  onChange={(e) => setForm({ ...form, bookingConditions: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            {/* FAQs Builder */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A3C2F]">
                  {t('admin.packagesCms.sections.faqs')} ({form.faqs.length})
                </span>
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
              {form.faqs.map((faq, idx) => (
                <div key={idx} className="bg-white border border-[#1C201E]/12 p-3 space-y-2">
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

          {/* 12. Media, Video, Brochure & Route Map */}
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
                      : 'border-[#1C201E]/20 bg-white text-[#1C201E] hover:bg-[#EAE4D9]'
                  }`}
                >
                  {img.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.videoUrl')}</span>
                <input
                  type="text"
                  value={form.videoUrl}
                  placeholder={t('admin.packagesCms.fields.videoUrlPlaceholder')}
                  onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.brochurePdfUrl')}</span>
                <input
                  type="text"
                  value={form.brochurePdfUrl}
                  placeholder={t('admin.packagesCms.fields.brochurePdfPlaceholder')}
                  onChange={(e) => setForm({ ...form, brochurePdfUrl: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.mapLocation')}</span>
                <input
                  type="text"
                  value={form.mapLocation}
                  placeholder={t('admin.packagesCms.fields.mapLocationPlaceholder')}
                  onChange={(e) => setForm({ ...form, mapLocation: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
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

            {/* Route Map Coordinates Builder */}
            <div className="bg-white border border-[#1C201E]/12 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1A3C2F]">
                  Map Route Waypoints ({form.routePoints.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      routePoints: [
                        ...prev.routePoints,
                        { name: '', lat: 27.7172, lng: 85.324, elevationM: 1400, note: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F] underline underline-offset-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {t('admin.packagesCms.fields.addRoutePoint')}
                </button>
              </div>
              {form.routePoints.map((rp, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={t('admin.packagesCms.fields.routePointName')}
                    value={rp.name}
                    onChange={(e) => {
                      const copy = [...form.routePoints];
                      copy[idx] = { ...copy[idx], name: e.target.value };
                      setForm({ ...form, routePoints: copy });
                    }}
                    className="sm:col-span-2 border border-[#1C201E]/20 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder={t('admin.packagesCms.fields.routePointLat')}
                    value={rp.lat}
                    onChange={(e) => {
                      const copy = [...form.routePoints];
                      copy[idx] = { ...copy[idx], lat: Number(e.target.value) };
                      setForm({ ...form, routePoints: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder={t('admin.packagesCms.fields.routePointLng')}
                    value={rp.lng}
                    onChange={(e) => {
                      const copy = [...form.routePoints];
                      copy[idx] = { ...copy[idx], lng: Number(e.target.value) };
                      setForm({ ...form, routePoints: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    placeholder={t('admin.packagesCms.fields.routePointElev')}
                    value={rp.elevationM}
                    onChange={(e) => {
                      const copy = [...form.routePoints];
                      copy[idx] = { ...copy[idx], elevationM: Number(e.target.value) || 0 };
                      setForm({ ...form, routePoints: copy });
                    }}
                    className="border border-[#1C201E]/20 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        routePoints: prev.routePoints.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-xs text-[#991B1B] cursor-pointer text-left sm:text-center"
                  >
                    {t('admin.packagesCms.actions.remove')}
                  </button>
                </div>
              ))}
            </div>
          </fieldset>

          {/* 13. SEO & Search-Friendly URL */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.seo')}
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.seoTitle')}</span>
                <input
                  type="text"
                  value={form.seoTitle}
                  placeholder={t('admin.packagesCms.fields.seoTitlePlaceholder')}
                  onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.seoKeywords')}</span>
                <input
                  type="text"
                  value={form.seoKeywords}
                  placeholder={t('admin.packagesCms.fields.seoKeywordsPlaceholder')}
                  onChange={(e) => setForm({ ...form, seoKeywords: e.target.value })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.seoDescription')}</span>
              <textarea
                rows={2}
                value={form.seoDescription}
                placeholder={t('admin.packagesCms.fields.seoDescriptionPlaceholder')}
                onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
                className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
              />
            </label>
            <p className="text-xs text-[#5A625D]">
              {t('admin.packagesCms.fields.seoUrlPreview')}{' '}
              <code className="bg-white px-2 py-0.5 border border-[#1C201E]/15 font-mono text-[#1A3C2F]">
                {liveUrlPreview}
              </code>
            </p>
          </fieldset>

          {/* 14. Administration & Status */}
          <fieldset className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <legend className="text-xs font-semibold uppercase tracking-wider text-[#1E4D6B]">
              {t('admin.packagesCms.sections.visibility')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.packagesCms.fields.statusLabel')}</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as PackageStatus })}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="draft">{t('admin.packagesCms.status.draft')}</option>
                  <option value="published">{t('admin.packagesCms.status.published')}</option>
                  <option value="paused">{t('admin.packagesCms.status.paused')}</option>
                  <option value="archived">{t('admin.packagesCms.status.archived')}</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-sm pb-2">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                />
                <span>{t('admin.packagesCms.fields.featured')}</span>
              </label>
              {editingDoc && (
                <div className="text-xs text-[#5A625D] space-y-0.5">
                  <p>{t('admin.packagesCms.fields.createdByLabel')}: {editingDoc.createdBy || 'System'}</p>
                  <p>{t('admin.packagesCms.fields.updatedByLabel')}: {editingDoc.updatedBy || '—'}</p>
                </div>
              )}
            </div>

            {/* Publish Readiness Check */}
            <div
              className={`p-3.5 border text-xs flex items-start gap-2.5 ${
                publishReadinessMissing.length === 0
                  ? 'bg-[#ECFDF5] border-[#1A3C2F]/25 text-[#1A3C2F]'
                  : 'bg-[#FFFBEB] border-[#B45309]/30 text-[#92400E]'
              }`}
            >
              {publishReadinessMissing.length === 0 ? (
                <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">{t('admin.packagesCms.fields.publishChecklistTitle')}</p>
                {publishReadinessMissing.length === 0 ? (
                  <p>{t('admin.packagesCms.fields.publishChecklistReady')}</p>
                ) : (
                  <p>
                    {t('admin.packagesCms.fields.publishChecklistMissing')}{' '}
                    <strong>{publishReadinessMissing.join(' · ')}</strong>
                  </p>
                )}
              </div>
            </div>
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

      {/* Search, Filters & Sort Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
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
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PackageStatus)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.packagesCms.filters.allStatuses')}</option>
          <option value="published">{t('admin.packagesCms.filters.published')}</option>
          <option value="draft">{t('admin.packagesCms.filters.draft')}</option>
          <option value="paused">{t('admin.packagesCms.filters.paused')}</option>
          <option value="archived">{t('admin.packagesCms.filters.archived')}</option>
        </select>
        <select
          aria-label={t('admin.packagesCms.filters.countryAria')}
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.packagesCms.filters.allCountries')}</option>
          {countryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label={t('admin.packagesCms.filters.sortAria')}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="title_asc">{t('admin.packagesCms.filters.sort.title_asc')}</option>
          <option value="title_desc">{t('admin.packagesCms.filters.sort.title_desc')}</option>
          <option value="price_asc">{t('admin.packagesCms.filters.sort.price_asc')}</option>
          <option value="price_desc">{t('admin.packagesCms.filters.sort.price_desc')}</option>
          <option value="days_asc">{t('admin.packagesCms.filters.sort.days_asc')}</option>
          <option value="days_desc">{t('admin.packagesCms.filters.sort.days_desc')}</option>
          <option value="featured_first">{t('admin.packagesCms.filters.sort.featured_first')}</option>
          <option value="updated_desc">{t('admin.packagesCms.filters.sort.updated_desc')}</option>
        </select>
      </div>

      {/* Package Rows */}
      {loadingList ? (
        <p className="text-sm text-[#5A625D] py-8 text-center">
          {t('admin.packagesCms.messages.loading')}
        </p>
      ) : paginatedPackages.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 text-center">
          {t('admin.packagesCms.messages.empty')}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-[#1C201E]/10 border-t border-b border-[#1C201E]/10">
            {paginatedPackages.map((pkg) => {
              const pkgStatus = normalizePackageStatus(pkg);
              return (
                <div
                  key={pkg.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs text-[#5A625D] tabular-nums">
                      {pkg.packageCode && <span className="font-mono">{pkg.packageCode} · </span>}
                      <span>{getPackageCategoryName(pkg.tourCategory, packageCategories)}</span>
                      {pkg.subcategory && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{pkg.subcategory}</span>
                        </>
                      )}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>
                        {pkg.durationDays} {t('common.days')}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className={pkg.priceVerified ? 'text-[#1A3C2F] font-medium' : ''}>
                        {pkg.priceVerified && pkg.indicativePriceNpr > 0
                          ? `${t('admin.packagesCms.status.priceVerified')} (${pkg.priceCurrency || 'NPR'} ${pkg.indicativePriceNpr.toLocaleString()})`
                          : t('admin.packagesCms.status.pricePending')}
                      </span>
                    </p>
                    <p className="font-semibold text-sm text-[#1C201E]">{pkg.title}</p>
                    <p className="text-xs text-[#5A625D]">
                      {pkg.country ? `${pkg.country} · ` : ''}
                      {pkg.region}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-medium text-[#1A3C2F]">
                        {t(`admin.packagesCms.status.${pkgStatus}`)}
                      </span>
                      {pkg.featured ? ` · ${t('admin.packagesCms.status.featured')}` : ''}
                      {pkg.itinerary?.length ? ` · ${pkg.itinerary.length} itinerary days` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPreviewDoc(pkg)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.packagesCms.actions.view')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEdit(pkg)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.packagesCms.actions.edit')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDuplicate(pkg)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      {t('admin.packagesCms.actions.duplicate')}
                    </button>
                    {pkgStatus !== 'published' && pkgStatus !== 'archived' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleChangeStatus(pkg, 'published')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1A3C2F]/35 text-[#1A3C2F] bg-white hover:bg-[#ECFDF5] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.packagesCms.actions.publish')}
                      </button>
                    )}
                    {pkgStatus === 'published' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleChangeStatus(pkg, 'paused')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                        >
                          <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                          {t('admin.packagesCms.actions.pause')}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleChangeStatus(pkg, 'draft')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                          {t('admin.packagesCms.actions.unpublish')}
                        </button>
                      </>
                    )}
                    {pkgStatus === 'paused' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleChangeStatus(pkg, 'draft')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        {t('admin.packagesCms.actions.unpublish')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleChangeStatus(pkg, pkgStatus === 'archived' ? 'draft' : 'archived')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                    >
                      {pkgStatus === 'archived' ? (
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
                      onClick={() => setDeleteTarget(pkg)}
                      aria-label={t('admin.packagesCms.actions.deleteAria', { name: pkg.title })}
                      className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#5A625D]">
            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                {t('admin.packagesCms.pagination.showing', {
                  from: (safePage - 1) * pageSize + 1,
                  to: Math.min(safePage * pageSize, filteredAndSorted.length),
                  total: filteredAndSorted.length,
                })}
              </span>
              <label className="inline-flex items-center gap-1.5">
                <span>{t('admin.packagesCms.pagination.perPage')}:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="border border-[#1C201E]/20 bg-white px-2 py-1 text-xs"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-[#1C201E]/20 bg-white hover:bg-[#F5F2EC] disabled:opacity-40 cursor-pointer"
              >
                {t('admin.packagesCms.pagination.prev')}
              </button>
              <span className="tabular-nums">
                {t('admin.packagesCms.pagination.pageInfo', {
                  page: safePage,
                  total: totalPages,
                })}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 border border-[#1C201E]/20 bg-white hover:bg-[#F5F2EC] disabled:opacity-40 cursor-pointer"
              >
                {t('admin.packagesCms.pagination.next')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Package Preview Modal */}
      {previewDoc && (
        <AdminPackagePreviewModal
          pkg={previewDoc}
          packageCategories={packageCategories}
          onClose={() => setPreviewDoc(null)}
          onEdit={openEdit}
        />
      )}

      {/* Master Excel Import Modal */}
      {showExcelImport && (
        <Suspense fallback={null}>
          <AdminPackageExcelModal
            existingPackages={allPkgs}
            onClose={() => setShowExcelImport(false)}
            onImported={async () => {
              await loadAllPackages();
              await refreshPublicContent();
            }}
            onFlash={onFlash}
            onError={onError}
          />
        </Suspense>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('admin.packagesCms.actions.confirmDeleteTitle')}
        message={
          deleteTarget
            ? t('admin.packagesCms.actions.confirmDeleteMessage', { name: deleteTarget.title })
            : ''
        }
        confirmLabel={t('admin.packagesCms.actions.delete')}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeletePackage}
      />

      <ConfirmDialog
        open={Boolean(pendingCategoryDelete)}
        title={pendingCategoryDelete ? `Delete category "${pendingCategoryDelete.name}"?` : undefined}
        message={
          pendingCategoryDelete
            ? `This will permanently remove the category "${pendingCategoryDelete.name}". Packages assigned to it will retain their existing data.`
            : undefined
        }
        destructive
        busy={busy}
        onCancel={() => setPendingCategoryDelete(null)}
        onConfirm={() => {
          if (pendingCategoryDelete) void handleDeleteCategory(pendingCategoryDelete);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingServiceDelete)}
        title={pendingServiceDelete ? `Delete service "${pendingServiceDelete.name}"?` : undefined}
        message={
          pendingServiceDelete
            ? `This will permanently remove "${pendingServiceDelete.name}" from the reusable service library.`
            : undefined
        }
        destructive
        busy={busy}
        onCancel={() => setPendingServiceDelete(null)}
        onConfirm={() => {
          if (pendingServiceDelete) void handleDeleteService(pendingServiceDelete);
        }}
      />
    </div>
  );
}
