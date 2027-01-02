import {
  AdventureActivity,
  ApprovedBookingPricing,
  BlogPost,
  CurrencyCode,
  Destination,
  FaqItem,
  GalleryItem,
  ItineraryTemplate,
  MasterDataMigrationPlan,
  MasterDataSource,
  MasterDataValidationIssue,
  MigrationRecordReport,
  PackageCategory,
  PackageCategoryRecord,
  PackageIdentityRef,
  SiteSettings,
  TeamMember,
  TravelPackage,
  TrekkingRegionGroup,
} from '../types';
import { normalizeCurrencyCode, toApproxNpr } from './currency';
import {
  generateUniquePackageCode,
  normalizePackageStatus,
  statusToFlags,
} from './packageHelpers';

/**
 * Legacy/historical slug and code aliases mapped strictly to permanent canonical IDs.
 * Allows old links, bookmarks, blog references, and spreadsheets to resolve safely
 * without duplicating package records.
 */
export const LEGACY_PACKAGE_ALIASES: Record<string, string> = {
  'kathmandu-heritage-tour': 'pkg-kathmandu-heritage-walk',
  'chitwan-wildlife-safari': 'pkg-chitwan-safari',
  'everest-base-camp-classic': 'pkg-ebc-classic',
  'golden-triangle-nepal': 'pkg-golden-triangle-nepal',
};

/**
 * Legacy package code aliases mapped to permanent canonical package IDs.
 * Preserves lookup compatibility for earlier quotations, spreadsheets, and notes.
 */
export const LEGACY_PACKAGE_CODE_ALIASES: Record<string, string> = {
  'NHJ-TOR-201': 'pkg-golden-triangle-nepal',
};

const VALID_DIFFICULTIES = new Set([
  'Easy',
  'Moderate',
  'Challenging',
  'Strenuous',
  'Not Applicable',
]);

const DEFAULT_PRICE_NOTE = 'Indicative planning estimate only — confirmed upon inquiry.';

function cleanText(val: string | undefined): string {
  return (val ?? '').replace(/\s+/g, ' ').trim();
}

function dedupeStrings(items: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items ?? []) {
    const trimmed = cleanText(item);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function formatPackageDuration(
  pkg: Pick<TravelPackage, 'durationDays' | 'durationNights'>,
): string {
  const days = Math.max(1, Number(pkg.durationDays) || 1);
  const nights =
    pkg.durationNights !== undefined && Number.isFinite(Number(pkg.durationNights))
      ? Math.max(0, Number(pkg.durationNights))
      : Math.max(0, days - 1);
  if (days === 1 && nights === 0) return '1 Day';
  return `${days} Days / ${nights} ${nights === 1 ? 'Night' : 'Nights'}`;
}

export interface PackageDuplicateIssue {
  type: 'duplicate_id' | 'duplicate_slug' | 'duplicate_code' | 'duplicate_title';
  severity: 'error' | 'warning';
  key: string;
  packageIds: string[];
  conflictingFields: string[];
  message: string;
}

const GENERIC_CATCHALL_SLUGS = new Set([
  'tailor-made-nepal-journey',
]);

const GENERIC_CATCHALL_TERMS = ['tailor-made', 'custom multi-region', 'private nepal journey'];

export interface MasterDataSnapshot {
  version: string;
  source: MasterDataSource;
  packages: TravelPackage[];
  destinations: Destination[];
  activities: AdventureActivity[];
  categories: PackageCategoryRecord[];
  itineraries: ItineraryTemplate[];
  blogPosts: BlogPost[];
  galleryItems: GalleryItem[];
  faqs: FaqItem[];
  teamMembers: TeamMember[];
  settings: SiteSettings;
}

/**
 * Canonical package route resolver.
 * Fixes broken `/packages/:slug` links by returning `/trekking/:slug` or `/tour-packages/:slug`.
 */
export function getPackagePath(pkg: Pick<TravelPackage, 'category' | 'slug'>): string {
  const base = pkg.category === 'trekking' ? '/trekking' : '/tour-packages';
  return `${base}/${pkg.slug}`;
}

export function getPackageBookingUrl(
  pkg: Pick<TravelPackage, 'id' | 'slug' | 'packageCode' | 'title'>,
): string {
  const params = new URLSearchParams();
  params.set('package', pkg.title);
  if (pkg.id) params.set('packageId', pkg.id);
  if (pkg.packageCode) params.set('packageCode', pkg.packageCode);
  return `/booking?${params.toString()}`;
}

/**
 * Single normalizer enforcing consistent status/published/archived flags,
 * durationNights, priceCurrency, and safe numeric pricing across public,
 * admin, import, and export flows.
 */
export function normalizePackageRecord(
  raw: TravelPackage,
  existingList: Array<Pick<TravelPackage, 'id' | 'packageCode'>> = [],
): TravelPackage {
  const status = normalizePackageStatus(raw);
  const flags = statusToFlags(status);
  const title = cleanText(raw.title) || raw.title;
  const slug = cleanText(raw.slug).toLowerCase();
  const region = cleanText(raw.region) || raw.region;
  const durationDays = Math.max(1, Math.round(Number(raw.durationDays) || 1));
  const durationNights =
    raw.durationNights !== undefined && Number.isFinite(Number(raw.durationNights))
      ? Math.max(0, Math.round(Number(raw.durationNights)))
      : Math.max(0, durationDays - 1);
  const priceCurrency = normalizeCurrencyCode(raw.priceCurrency);
  const indicativePriceNpr = Number.isFinite(Number(raw.indicativePriceNpr))
    ? Math.max(0, Number(raw.indicativePriceNpr))
    : 0;
  const priceNote = cleanText(raw.priceNote) || DEFAULT_PRICE_NOTE;
  const packageCode =
    raw.packageCode && raw.packageCode.trim().length > 0
      ? raw.packageCode.trim().toUpperCase()
      : existingList.length > 0
        ? generateUniquePackageCode(raw.category, existingList, raw.id)
        : raw.packageCode;

  const difficulty: TravelPackage['difficulty'] = VALID_DIFFICULTIES.has(raw.difficulty)
    ? raw.difficulty
    : raw.category === 'trekking'
      ? 'Moderate'
      : 'Not Applicable';

  const inclusions = dedupeStrings(raw.inclusions);
  const exclusions = dedupeStrings(raw.exclusions);
  const highlights = dedupeStrings(raw.highlights);

  const imageUrl = (raw.imageUrl ?? '').trim();
  const galleryImages = dedupeStrings([
    ...(imageUrl ? [imageUrl] : []),
    ...(raw.galleryImages ?? []),
  ]);

  const itinerary = (raw.itinerary ?? []).map((day, idx) => ({
    ...day,
    day: Number.isFinite(Number(day.day)) && Number(day.day) > 0 ? Math.round(Number(day.day)) : idx + 1,
    title: cleanText(day.title) || day.title,
    description: cleanText(day.description) || '',
    ...(day.accommodation !== undefined ? { accommodation: cleanText(day.accommodation) } : {}),
    ...(day.meals !== undefined ? { meals: cleanText(day.meals) } : {}),
  }));

  const durationText = formatPackageDuration({ durationDays, durationNights });
  const seoTitle =
    cleanText(raw.seoTitle) || `${title} (${durationText}) | Nepal Himalayan Journeys`;
  const seoDescription =
    cleanText(raw.seoDescription) ||
    cleanText(raw.shortDescription) ||
    cleanText(raw.overview).slice(0, 155);
  const seoKeywords =
    cleanText(raw.seoKeywords) ||
    dedupeStrings([
      title,
      region,
      raw.category === 'trekking' ? 'Nepal trekking' : 'Nepal tour',
      raw.trekkingRegionGroup ?? '',
      raw.tourCategory ? raw.tourCategory.replace(/-/g, ' ') : '',
      ...(highlights.slice(0, 2)),
    ]).join(', ');

  return {
    ...raw,
    title,
    slug,
    region,
    packageCode,
    durationDays,
    durationNights,
    difficulty,
    priceCurrency,
    indicativePriceNpr,
    priceNote,
    priceVerified: Boolean(raw.priceVerified),
    availabilityVerified: Boolean(raw.availabilityVerified),
    inclusions,
    exclusions,
    highlights,
    imageUrl,
    galleryImages,
    itinerary,
    seoTitle,
    seoDescription,
    seoKeywords,
    ...flags,
  };
}

export function getPackageIdentity(pkg: TravelPackage): PackageIdentityRef {
  const normalized = normalizePackageRecord(pkg);
  return {
    packageId: normalized.id,
    packageCode: normalized.packageCode || '',
    packageSlug: normalized.slug,
    packageTitle: normalized.title,
    category: normalized.category,
    durationDays: normalized.durationDays,
    durationNights: normalized.durationNights ?? Math.max(0, normalized.durationDays - 1),
    priceCurrency: normalizeCurrencyCode(normalized.priceCurrency),
    basePrice: normalized.indicativePriceNpr,
    priceVerified: Boolean(normalized.priceVerified && normalized.indicativePriceNpr > 0),
  };
}

export function getApprovedPricingForBooking(
  pkg: Pick<TravelPackage, 'indicativePriceNpr' | 'priceCurrency' | 'priceVerified' | 'priceNote'> | undefined,
  preferredCurrency?: CurrencyCode,
): ApprovedBookingPricing {
  if (!pkg) {
    return {
      hasApprovedPrice: false,
      unitPrice: 0,
      currency: preferredCurrency ?? 'NPR',
      approxNpr: 0,
    };
  }
  const currency = normalizeCurrencyCode(pkg.priceCurrency);
  const unitPrice = Number.isFinite(Number(pkg.indicativePriceNpr))
    ? Math.max(0, Number(pkg.indicativePriceNpr))
    : 0;
  const hasApprovedPrice = Boolean(pkg.priceVerified && unitPrice > 0);
  return {
    hasApprovedPrice,
    unitPrice,
    currency,
    approxNpr: toApproxNpr(unitPrice, currency),
    priceNote: pkg.priceNote,
  };
}

export function getCategoryNameFromList(
  slug: string | undefined,
  categories: PackageCategoryRecord[],
): string {
  if (!slug) return '';
  const match = categories.find((c) => c.slug === slug);
  return match?.name ?? slug;
}

export function resolvePackageFromList(
  packages: TravelPackage[],
  ref: {
    id?: string | null;
    slug?: string | null;
    code?: string | null;
    title?: string | null;
    token?: string | null;
  },
): TravelPackage | undefined {
  const byId = (id: string | null | undefined) => {
    const clean = id?.trim();
    if (!clean) return undefined;
    return packages.find((p) => p.id === clean);
  };
  const byCode = (code: string | null | undefined) => {
    const clean = code?.trim().toUpperCase();
    if (!clean) return undefined;
    const direct = packages.find((p) => (p.packageCode ?? '').trim().toUpperCase() === clean);
    if (direct) return direct;
    const aliasedId = LEGACY_PACKAGE_CODE_ALIASES[clean];
    return aliasedId ? byId(aliasedId) : undefined;
  };
  const bySlug = (slug: string | null | undefined) => {
    const clean = slug?.trim().toLowerCase();
    if (!clean) return undefined;
    const direct = packages.find((p) => p.slug.trim().toLowerCase() === clean);
    if (direct) return direct;
    const aliasedId = LEGACY_PACKAGE_ALIASES[clean];
    return aliasedId ? byId(aliasedId) : undefined;
  };
  const byTitle = (title: string | null | undefined) => {
    const clean = title?.trim().toLowerCase();
    if (!clean) return undefined;
    return packages.find((p) => p.title.trim().toLowerCase() === clean);
  };

  return (
    byId(ref.id) ??
    byCode(ref.code) ??
    bySlug(ref.slug) ??
    byTitle(ref.title) ??
    (ref.token
      ? byId(ref.token) ?? byCode(ref.token) ?? bySlug(ref.token) ?? byTitle(ref.token)
      : undefined)
  );
}

/**
 * Strict, non-empty related destination matcher (prevents `'' === ''` leaks).
 */
export function getRelatedDestinationsForPackage(
  pkg: TravelPackage,
  destinations: Destination[],
): Destination[] {
  const slugs = new Set<string>((pkg.relatedDestinationSlugs ?? []).filter(Boolean));
  if (pkg.destinationSlug) slugs.add(pkg.destinationSlug);
  const pkgRegionLower = (pkg.region ?? '').trim().toLowerCase();
  const pkgTrekGroupLower = (pkg.trekkingRegionGroup ?? '').trim().toLowerCase();
  const pkgTitleLower = (pkg.title ?? '').trim().toLowerCase();

  return destinations.filter((d) => {
    if (slugs.has(d.slug)) return true;
    const dRegionLower = (d.region ?? '').trim().toLowerCase();
    const dGroupLower = (d.regionGroup ?? '').trim().toLowerCase();
    const dNameLower = (d.name ?? '').trim().toLowerCase();

    if (pkgRegionLower && dRegionLower && dRegionLower === pkgRegionLower) return true;
    if (pkgTrekGroupLower && dGroupLower && dGroupLower === pkgTrekGroupLower) return true;
    if (dNameLower.length >= 4 && pkgTitleLower.includes(dNameLower)) return true;
    if (pkgRegionLower.length >= 4 && dNameLower.includes(pkgRegionLower)) return true;
    return false;
  });
}

/**
 * Strict, non-empty related package matcher (prevents `undefined === undefined`
 * and `'' === ''` leaks on non-trekking tours).
 */
export function getRelatedPackagesForPackage(
  pkg: TravelPackage,
  packages: TravelPackage[],
): TravelPackage[] {
  const pkgDestSet = new Set((pkg.relatedDestinationSlugs ?? []).filter(Boolean));
  if (pkg.destinationSlug) pkgDestSet.add(pkg.destinationSlug);
  const pkgTrekGroup = (pkg.trekkingRegionGroup ?? '').trim().toLowerCase();
  const pkgRegion = (pkg.region ?? '').trim().toLowerCase();
  const pkgTourCategory = (pkg.tourCategory ?? '').trim().toLowerCase();

  return packages.filter((cand) => {
    if (cand.id === pkg.id) return false;
    if (cand.archived) return false;

    const candTrekGroup = (cand.trekkingRegionGroup ?? '').trim().toLowerCase();
    const candRegion = (cand.region ?? '').trim().toLowerCase();
    const candTourCategory = (cand.tourCategory ?? '').trim().toLowerCase();
    const candDestSlug = (cand.destinationSlug ?? '').trim();

    if (pkgTrekGroup && candTrekGroup && pkgTrekGroup === candTrekGroup) return true;
    if (candDestSlug && pkgDestSet.has(candDestSlug)) return true;
    if (
      (cand.relatedDestinationSlugs ?? []).some((slug) => Boolean(slug) && pkgDestSet.has(slug))
    ) {
      return true;
    }
    if (pkgRegion && candRegion && pkgRegion === candRegion) return true;
    if (pkgTourCategory && candTourCategory && pkgTourCategory === candTourCategory) return true;
    if (cand.category === pkg.category) return true;
    return false;
  });
}

function isGenericCatchAllPackage(pkg: TravelPackage): boolean {
  if (GENERIC_CATCHALL_SLUGS.has(pkg.slug)) return true;
  const hay = `${pkg.title} ${pkg.region} ${pkg.tourCategory ?? ''}`.toLowerCase();
  return GENERIC_CATCHALL_TERMS.some((term) => hay.includes(term));
}

/**
 * Matches packages tied to a specific destination (explicit links + strict routePoints
 * + regional match excluding generic catch-all packages unless explicitly linked).
 */
export function getRelatedPackagesForDestination(
  dest: Destination,
  packages: TravelPackage[],
): TravelPackage[] {
  const explicitSlugs = new Set((dest.relatedPackageSlugs ?? []).filter(Boolean));
  const destSlug = dest.slug.trim();
  const destNameLower = dest.name.trim().toLowerCase();
  const destRegionLower = (dest.region ?? '').trim().toLowerCase();
  const destGroupLower = (dest.regionGroup ?? '').trim().toLowerCase();
  const isGenericDest = destNameLower === 'nepal' || destNameLower === 'all nepal';

  return packages.filter((pkg) => {
    if (pkg.archived) return false;

    const isGeneric = isGenericCatchAllPackage(pkg);
    const isLinkedByDestination =
      explicitSlugs.has(pkg.slug) || explicitSlugs.has(pkg.id);

    // Generic catch-all custom tours (e.g. tailor-made-nepal-journey) NEVER appear
    // under regional Related Tour Packages unless explicitly linked by that destination.
    if (isGeneric) {
      return isLinkedByDestination;
    }

    const isExplicit =
      isLinkedByDestination ||
      pkg.destinationSlug === destSlug ||
      (pkg.relatedDestinationSlugs ?? []).includes(destSlug);

    if (isExplicit) return true;

    // Strict route point match
    if (!isGenericDest && destNameLower.length >= 4) {
      const routeMatch = (pkg.routePoints ?? []).some((pt) => {
        const rpName = pt.name.trim().toLowerCase();
        return (
          rpName === destNameLower ||
          (rpName.length >= 5 && (rpName.includes(destNameLower) || destNameLower.includes(rpName)))
        );
      });
      if (routeMatch) return true;
    }

    // Regional match (excludes generic catch-all packages)
    const pkgRegionLower = (pkg.region ?? '').trim().toLowerCase();
    const pkgGroupLower = (pkg.trekkingRegionGroup ?? '').trim().toLowerCase();
    if (destRegionLower && pkgRegionLower && pkgRegionLower === destRegionLower) return true;
    if (destGroupLower && pkgGroupLower && destGroupLower === pkgGroupLower) return true;

    return false;
  });
}

export interface MasterDataRepository {
  snapshot: MasterDataSnapshot;
  getPackageById: (id: string) => TravelPackage | undefined;
  getPackageBySlug: (slug: string) => TravelPackage | undefined;
  getPackageByCode: (code: string) => TravelPackage | undefined;
  resolvePackage: (ref: {
    id?: string | null;
    slug?: string | null;
    code?: string | null;
    title?: string | null;
    token?: string | null;
  }) => TravelPackage | undefined;
  getPackageIdentity: (pkg: TravelPackage) => PackageIdentityRef;
  getPackagePath: (pkg: Pick<TravelPackage, 'category' | 'slug'>) => string;
  getPackageBookingUrl: (pkg: Pick<TravelPackage, 'id' | 'slug' | 'packageCode' | 'title'>) => string;
  getApprovedPricingForBooking: (
    pkg: Pick<TravelPackage, 'indicativePriceNpr' | 'priceCurrency' | 'priceVerified' | 'priceNote'> | undefined,
    preferredCurrency?: CurrencyCode,
  ) => ApprovedBookingPricing;
  getPackagesByCategory: (category: PackageCategory) => TravelPackage[];
  getTrekkingPackages: (regionGroup?: TrekkingRegionGroup) => TravelPackage[];
  getTourPackages: () => TravelPackage[];
  getRelatedPackagesForPackage: (pkg: TravelPackage) => TravelPackage[];
  getRelatedDestinationsForPackage: (pkg: TravelPackage) => Destination[];
  getRelatedPackagesForDestination: (dest: Destination) => TravelPackage[];
  getDestinationById: (id: string) => Destination | undefined;
  getDestinationBySlug: (slug: string) => Destination | undefined;
  getActivityBySlug: (slug: string) => AdventureActivity | undefined;
  getCategoryBySlug: (slug: string) => PackageCategoryRecord | undefined;
  getCategoryName: (slug: string | undefined) => string;
  getItinerariesForPackage: (pkg: Pick<TravelPackage, 'id' | 'slug'>) => ItineraryTemplate[];
  validate: () => MasterDataValidationIssue[];
}

/**
 * Strictly deduplicates entities by normalized lowercase `slug`, preserving
 * the first canonical entry so no destination or package ever appears twice.
 */
export function deduplicateBySlug<T extends { slug?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = cleanText(item.slug).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function createMasterDataRepository(rawSnapshot: MasterDataSnapshot): MasterDataRepository {
  const dedupedPackages = deduplicateBySlug(rawSnapshot.packages);
  const dedupedDestinations = deduplicateBySlug(rawSnapshot.destinations);
  const snapshot: MasterDataSnapshot =
    dedupedPackages.length === rawSnapshot.packages.length &&
    dedupedDestinations.length === rawSnapshot.destinations.length
      ? rawSnapshot
      : {
          ...rawSnapshot,
          packages: dedupedPackages,
          destinations: dedupedDestinations,
        };

  const pkgById = new Map<string, TravelPackage>();
  const pkgBySlug = new Map<string, TravelPackage>();
  const pkgByCode = new Map<string, TravelPackage>();

  for (const pkg of snapshot.packages) {
    pkgById.set(pkg.id, pkg);
    pkgBySlug.set(pkg.slug.toLowerCase(), pkg);
    if (pkg.packageCode) {
      pkgByCode.set(pkg.packageCode.toLowerCase(), pkg);
    }
  }

  const destById = new Map<string, Destination>();
  const destBySlug = new Map<string, Destination>();
  for (const d of snapshot.destinations) {
    destById.set(d.id, d);
    destBySlug.set(d.slug.toLowerCase(), d);
  }

  const actBySlug = new Map<string, AdventureActivity>();
  for (const a of snapshot.activities) {
    actBySlug.set(a.slug.toLowerCase(), a);
  }

  const catBySlug = new Map<string, PackageCategoryRecord>();
  for (const c of snapshot.categories) {
    catBySlug.set(c.slug.toLowerCase(), c);
  }

  return {
    snapshot,
    getPackageById: (id) => pkgById.get(id),
    getPackageBySlug: (slug) => {
      const lower = slug.trim().toLowerCase();
      return pkgBySlug.get(lower) ?? (LEGACY_PACKAGE_ALIASES[lower] ? pkgById.get(LEGACY_PACKAGE_ALIASES[lower]) : undefined);
    },
    getPackageByCode: (code) => pkgByCode.get(code.trim().toLowerCase()),
    resolvePackage: (ref) => resolvePackageFromList(snapshot.packages, ref),
    getPackageIdentity,
    getPackagePath,
    getPackageBookingUrl,
    getApprovedPricingForBooking,
    getPackagesByCategory: (category) => snapshot.packages.filter((p) => p.category === category),
    getTrekkingPackages: (regionGroup) =>
      snapshot.packages.filter(
        (p) => p.category === 'trekking' && (!regionGroup || p.trekkingRegionGroup === regionGroup),
      ),
    getTourPackages: () => snapshot.packages.filter((p) => p.category !== 'trekking'),
    getRelatedPackagesForPackage: (pkg) => getRelatedPackagesForPackage(pkg, snapshot.packages),
    getRelatedDestinationsForPackage: (pkg) => getRelatedDestinationsForPackage(pkg, snapshot.destinations),
    getRelatedPackagesForDestination: (dest) => getRelatedPackagesForDestination(dest, snapshot.packages),
    getDestinationById: (id) => destById.get(id),
    getDestinationBySlug: (slug) => destBySlug.get(slug.trim().toLowerCase()),
    getActivityBySlug: (slug) => actBySlug.get(slug.trim().toLowerCase()),
    getCategoryBySlug: (slug) => catBySlug.get(slug.trim().toLowerCase()),
    getCategoryName: (slug) => getCategoryNameFromList(slug, snapshot.categories),
    getItinerariesForPackage: (pkg) =>
      snapshot.itineraries.filter(
        (it) => it.packageId === pkg.id || (it.packageSlug && it.packageSlug === pkg.slug),
      ),
    validate: () => validateMasterCatalog(snapshot),
  };
}

/**
 * Pure integrity validator for Master Data snapshots.
 * Flags duplicates, broken cross-references, duration/itinerary mismatches,
 * unverified/zero pricing, and status/published drift WITHOUT mutating records.
 */
export function validateMasterCatalog(snapshot: MasterDataSnapshot): MasterDataValidationIssue[] {
  const issues: MasterDataValidationIssue[] = [];
  const seenPkgIds = new Set<string>();
  const seenPkgSlugs = new Set<string>();
  const seenPkgCodes = new Set<string>();
  const destSlugs = new Set(snapshot.destinations.map((d) => d.slug));
  const pkgSlugs = new Set(snapshot.packages.map((p) => p.slug));
  const pkgById = new Map(snapshot.packages.map((p) => [p.id, p]));

  for (const pkg of snapshot.packages) {
    if (seenPkgIds.has(pkg.id)) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'id',
        message: `Duplicate package ID "${pkg.id}".`,
      });
    }
    seenPkgIds.add(pkg.id);

    if (seenPkgSlugs.has(pkg.slug)) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'slug',
        message: `Duplicate package slug "${pkg.slug}".`,
      });
    }
    seenPkgSlugs.add(pkg.slug);

    if (!pkg.packageCode || !pkg.packageCode.trim()) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'packageCode',
        message: `Missing canonical packageCode for "${pkg.title}".`,
      });
    } else {
      const codeKey = pkg.packageCode.trim().toUpperCase();
      if (seenPkgCodes.has(codeKey)) {
        issues.push({
          severity: 'error',
          entityType: 'package',
          entityId: pkg.id,
          field: 'packageCode',
          message: `Duplicate packageCode "${pkg.packageCode}".`,
        });
      }
      seenPkgCodes.add(codeKey);
    }

    const expectedStatus = normalizePackageStatus(pkg);
    if (pkg.published !== (expectedStatus === 'published')) {
      issues.push({
        severity: 'warning',
        entityType: 'package',
        entityId: pkg.id,
        field: 'status',
        message: `Package "${pkg.id}" has status="${pkg.status}" but published=${pkg.published}.`,
      });
    }

    if (pkg.destinationSlug && !destSlugs.has(pkg.destinationSlug)) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'destinationSlug',
        message: `Primary destinationSlug "${pkg.destinationSlug}" not found in destinations catalog.`,
      });
    }

    for (const rel of pkg.relatedDestinationSlugs ?? []) {
      if (!destSlugs.has(rel)) {
        issues.push({
          severity: 'warning',
          entityType: 'package',
          entityId: pkg.id,
          field: 'relatedDestinationSlugs',
          message: `Related destination slug "${rel}" not found in destinations catalog.`,
        });
      }
    }

    const itinCount = (pkg.itinerary ?? []).length;
    if (itinCount > 0 && itinCount !== pkg.durationDays) {
      issues.push({
        severity: 'warning',
        entityType: 'package',
        entityId: pkg.id,
        field: 'itinerary',
        message: `Duration is ${pkg.durationDays} days, but itinerary contains ${itinCount} entries (requires verified day-by-day content).`,
      });
    }

    if (!pkg.priceVerified) {
      issues.push({
        severity: 'warning',
        entityType: 'package',
        entityId: pkg.id,
        field: 'priceVerified',
        message: `Pricing (${pkg.priceCurrency ?? 'NPR'} ${pkg.indicativePriceNpr}) is not yet marked verified.`,
      });
    } else if (pkg.indicativePriceNpr <= 0) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'indicativePriceNpr',
        message: `Package is marked priceVerified=true but base price is ${pkg.indicativePriceNpr}.`,
      });
    }

    if (!cleanText(pkg.imageUrl)) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'imageUrl',
        message: `Package "${pkg.id}" is missing a primary imageUrl.`,
      });
    }

    if (!VALID_DIFFICULTIES.has(pkg.difficulty)) {
      issues.push({
        severity: 'error',
        entityType: 'package',
        entityId: pkg.id,
        field: 'difficulty',
        message: `Package "${pkg.id}" uses non-standard difficulty "${String(pkg.difficulty)}".`,
      });
    }

    if ((pkg.inclusions?.length ?? 0) === 0 || (pkg.exclusions?.length ?? 0) === 0) {
      issues.push({
        severity: 'warning',
        entityType: 'package',
        entityId: pkg.id,
        field: 'inclusions/exclusions',
        message: `Package "${pkg.id}" should list both included and excluded services.`,
      });
    }

    if (!cleanText(pkg.seoTitle) || !cleanText(pkg.seoDescription) || !cleanText(pkg.seoKeywords)) {
      issues.push({
        severity: 'warning',
        entityType: 'package',
        entityId: pkg.id,
        field: 'seo',
        message: `Package "${pkg.id}" is missing one or more SEO fields (seoTitle, seoDescription, seoKeywords).`,
      });
    }
  }

  for (const dup of findPackageDuplicatesAndConflicts(snapshot.packages)) {
    issues.push({
      severity: dup.severity,
      entityType: 'package',
      entityId: dup.packageIds.join(', '),
      field: dup.type,
      message: dup.message,
    });
  }

  for (const act of snapshot.activities) {
    if (act.indicativePriceNpr <= 0) {
      issues.push({
        severity: 'warning',
        entityType: 'activity',
        entityId: act.id,
        field: 'indicativePriceNpr',
        message: `Activity "${act.name}" has zero base price (inquiry-only).`,
      });
    }
  }

  for (const it of snapshot.itineraries) {
    if (it.packageId) {
      const parent = pkgById.get(it.packageId);
      if (!parent) {
        issues.push({
          severity: 'error',
          entityType: 'itinerary',
          entityId: it.id,
          field: 'packageId',
          message: `Itinerary "${it.id}" links to missing packageId "${it.packageId}".`,
        });
      } else if (it.days.length > 0 && parent.durationDays !== it.days.length) {
        issues.push({
          severity: 'warning',
          entityType: 'itinerary',
          entityId: it.id,
          field: 'days',
          message: `Itinerary "${it.id}" has ${it.days.length} days while linked package "${parent.id}" specifies ${parent.durationDays} days.`,
        });
      }
    }
  }

  for (const post of snapshot.blogPosts) {
    for (const rel of post.relatedPackageSlugs ?? []) {
      if (!pkgSlugs.has(rel)) {
        issues.push({
          severity: 'error',
          entityType: 'blog',
          entityId: post.id,
          field: 'relatedPackageSlugs',
          message: `Blog post "${post.slug}" references unknown package slug "${rel}".`,
        });
      }
    }
  }

  return issues;
}

/**
 * Generates a read-only, non-destructive migration plan reconciling existing
 * Firestore package documents with the canonical Master Packages Catalog.
 * Existing admin-edited prices, descriptions, images, and itineraries are
 * always preserved; missing canonical metadata is listed in `backfillFields`.
 */
export function buildSafeMigrationPlan(
  existingFirestorePackages: TravelPackage[],
  masterPackages: TravelPackage[],
  version = '2.0.0',
): MasterDataMigrationPlan {
  const existingById = new Map(existingFirestorePackages.map((p) => [p.id, p]));
  const existingBySlug = new Map(existingFirestorePackages.map((p) => [p.slug.toLowerCase(), p]));
  const existingByCode = new Map(
    existingFirestorePackages
      .filter((p) => p.packageCode)
      .map((p) => [(p.packageCode ?? '').trim().toLowerCase(), p]),
  );

  const matchedExistingIds = new Set<string>();
  const records: MigrationRecordReport[] = [];

  let matchedById = 0;
  let matchedBySlug = 0;
  let matchedByCode = 0;
  let toCreate = 0;
  let conflicts = 0;

  for (const master of masterPackages) {
    const idMatch = existingById.get(master.id);
    const slugMatch = existingBySlug.get(master.slug.toLowerCase());
    const codeMatch = master.packageCode
      ? existingByCode.get(master.packageCode.toLowerCase())
      : undefined;

    const existing = idMatch ?? slugMatch ?? codeMatch;

    if (!existing) {
      toCreate += 1;
      records.push({
        action: 'create_missing',
        masterId: master.id,
        packageCode: master.packageCode,
        slug: master.slug,
        title: master.title,
        backfillFields: ['all_baseline_fields'],
        preservedFields: [],
        notes: ['Not present in Firestore; safe to insert without overwriting existing records.'],
      });
      continue;
    }

    matchedExistingIds.add(existing.id);
    const notes: string[] = [];
    const backfillFields: string[] = [];
    const preservedFields: string[] = [];

    if (!existing.packageCode && master.packageCode) backfillFields.push('packageCode');
    if (!existing.status) backfillFields.push('status');
    if (existing.published !== (normalizePackageStatus(existing) === 'published')) {
      backfillFields.push('published/status sync');
      notes.push(`Status/published mismatch detected (status=${String(existing.status)}, published=${String(existing.published)}).`);
    }
    if (!existing.priceCurrency) backfillFields.push('priceCurrency');
    if (existing.durationNights === undefined) backfillFields.push('durationNights');
    if (!existing.destinationSlug && master.destinationSlug) backfillFields.push('destinationSlug');

    if (existing.indicativePriceNpr !== master.indicativePriceNpr) {
      preservedFields.push('indicativePriceNpr');
    }
    if (existing.title !== master.title) {
      preservedFields.push('title');
    }
    if (existing.overview && existing.overview !== master.overview) {
      preservedFields.push('overview');
    }
    if (existing.imageUrl && existing.imageUrl !== master.imageUrl) {
      preservedFields.push('imageUrl');
    }
    if ((existing.itinerary?.length ?? 0) > 0) {
      preservedFields.push('itinerary');
    }

    let action: MigrationRecordReport['action'] = 'matched_by_id';
    if (idMatch) {
      matchedById += 1;
      action = 'matched_by_id';
    } else if (slugMatch) {
      matchedBySlug += 1;
      action = 'matched_by_slug';
      notes.push(`Matched existing Firestore doc ID "${existing.id}" by slug (preserve doc ID for link continuity).`);
    } else {
      matchedByCode += 1;
      action = 'matched_by_code';
      notes.push(`Matched existing Firestore doc ID "${existing.id}" by packageCode.`);
    }

    if (idMatch && slugMatch && idMatch.id !== slugMatch.id) {
      conflicts += 1;
      action = 'conflict';
      notes.push(`Conflict: ID "${idMatch.id}" and slug "${master.slug}" belong to two different Firestore docs (${idMatch.id} vs ${slugMatch.id}).`);
    }

    records.push({
      action,
      masterId: master.id,
      existingDocId: existing.id,
      packageCode: existing.packageCode ?? master.packageCode,
      slug: existing.slug,
      title: existing.title,
      backfillFields,
      preservedFields,
      notes,
    });
  }

  let orphansPreserved = 0;
  for (const existing of existingFirestorePackages) {
    if (!matchedExistingIds.has(existing.id)) {
      orphansPreserved += 1;
      records.push({
        action: 'preserve_orphan',
        existingDocId: existing.id,
        packageCode: existing.packageCode,
        slug: existing.slug,
        title: existing.title,
        backfillFields: [],
        preservedFields: ['all_fields'],
        notes: ['Admin-created or legacy Firestore package retained untouched (never deleted).'],
      });
    }
  }

  return {
    version,
    generatedAt: new Date().toISOString(),
    dryRun: true,
    summary: {
      totalMaster: masterPackages.length,
      totalExisting: existingFirestorePackages.length,
      matchedById,
      matchedBySlug,
      matchedByCode,
      toCreate,
      orphansPreserved,
      conflicts,
    },
    records,
  };
}

/**
 * Validates that a candidate package does not collide on permanent ID, slug,
 * or package code against existing packages. Duplicate titles emit warnings only.
 */
export function validatePackageUniqueness(
  candidate: { id?: string; slug: string; packageCode?: string; title?: string },
  existingPackages: Array<Pick<TravelPackage, 'id' | 'slug' | 'packageCode' | 'title'>>,
  excludeId?: string,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const others = existingPackages.filter((p) => !excludeId || p.id !== excludeId);

  const cleanId = cleanText(candidate.id);
  const cleanSlug = cleanText(candidate.slug).toLowerCase();
  const cleanCode = cleanText(candidate.packageCode).toUpperCase();
  const cleanTitle = cleanText(candidate.title).toLowerCase();

  if (cleanId) {
    const idHit = others.find((p) => p.id === cleanId);
    if (idHit) {
      errors.push(`Duplicate package ID "${cleanId}" is already used by "${idHit.title}".`);
    }
  }
  if (cleanSlug) {
    const slugHit = others.find((p) => cleanText(p.slug).toLowerCase() === cleanSlug);
    if (slugHit) {
      errors.push(`Duplicate URL slug "${cleanSlug}" is already used by "${slugHit.title}" (${slugHit.id}).`);
    }
  }
  if (cleanCode) {
    const codeHit = others.find((p) => cleanText(p.packageCode).toUpperCase() === cleanCode);
    if (codeHit) {
      errors.push(`Duplicate package code "${cleanCode}" is already used by "${codeHit.title}" (${codeHit.id}).`);
    }
  }
  if (cleanTitle) {
    const titleHit = others.find((p) => cleanText(p.title).toLowerCase() === cleanTitle);
    if (titleHit) {
      warnings.push(`Another package already uses the title "${titleHit.title}" (${titleHit.packageCode || titleHit.id}).`);
    }
  }

  return { errors, warnings };
}

/**
 * Scans a package list for duplicate IDs, slugs, package codes, or exact titles
 * and reports conflicting fields WITHOUT ever auto-merging or deleting records.
 */
export function findPackageDuplicatesAndConflicts(
  packages: TravelPackage[],
): PackageDuplicateIssue[] {
  const results: PackageDuplicateIssue[] = [];

  const diffFields = (group: TravelPackage[]): string[] => {
    const fields: string[] = [];
    if (new Set(group.map((p) => cleanText(p.title))).size > 1) fields.push('title');
    if (new Set(group.map((p) => p.category)).size > 1) fields.push('category');
    if (new Set(group.map((p) => p.durationDays)).size > 1) fields.push('durationDays');
    if (new Set(group.map((p) => `${p.priceCurrency ?? 'NPR'}:${p.indicativePriceNpr}`)).size > 1) {
      fields.push('pricing');
    }
    if (new Set(group.map((p) => normalizePackageStatus(p))).size > 1) fields.push('status');
    return fields;
  };

  const checkGroup = (
    type: PackageDuplicateIssue['type'],
    severity: PackageDuplicateIssue['severity'],
    label: string,
    getKey: (p: TravelPackage) => string,
  ) => {
    const map = new Map<string, TravelPackage[]>();
    for (const pkg of packages) {
      const k = getKey(pkg);
      if (!k) continue;
      const arr = map.get(k) ?? [];
      arr.push(pkg);
      map.set(k, arr);
    }
    for (const [key, group] of map.entries()) {
      if (group.length < 2) continue;
      const conflictingFields = diffFields(group);
      const ids = group.map((p) => p.id);
      results.push({
        type,
        severity,
        key,
        packageIds: ids,
        conflictingFields,
        message: `Duplicate ${label} "${key}" found across [${ids.join(', ')}]${conflictingFields.length > 0 ? ` — conflicting fields: ${conflictingFields.join(', ')}. Review manually before reconciling.` : '.'}`,
      });
    }
  };

  checkGroup('duplicate_id', 'error', 'package ID', (p) => cleanText(p.id));
  checkGroup('duplicate_slug', 'error', 'URL slug', (p) => cleanText(p.slug).toLowerCase());
  checkGroup('duplicate_code', 'error', 'package code', (p) => cleanText(p.packageCode).toUpperCase());
  checkGroup('duplicate_title', 'warning', 'package title', (p) => cleanText(p.title).toLowerCase());

  return results;
}
