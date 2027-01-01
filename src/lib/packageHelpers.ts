import { isSafeHttpOrRelativeUrl, sanitizeString, toSlug } from './firestoreValidation';
import {
  PackageCategory,
  PackageStatus,
  TravelPackage,
} from '../types';

export const CATEGORY_CODE_PREFIX: Record<PackageCategory, string> = {
  tour: 'TOUR',
  trekking: 'TRK',
  adventure: 'ADV',
  wildlife: 'WLD',
  pilgrimage: 'PIL',
  international: 'INT',
};

export const MONTH_OPTIONS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const NEPAL_PROVINCES = [
  'Koshi Province',
  'Madhesh Province',
  'Bagmati Province',
  'Gandaki Province',
  'Lumbini Province',
  'Karnali Province',
  'Sudurpashchim Province',
] as const;

export const SUITABLE_TRAVELER_PRESETS = [
  'Solo Travelers',
  'Couples & Honeymooners',
  'Families with Children',
  'Small Groups',
  'Senior Travelers',
  'Adventure Trekkers',
  'Cultural & Heritage Enthusiasts',
  'Photographers & Nature Lovers',
  'Corporate / Incentive Groups',
] as const;

export function normalizePackageStatus(
  pkg: Pick<TravelPackage, 'status' | 'published' | 'archived'>,
): PackageStatus {
  if (
    pkg.status === 'draft' ||
    pkg.status === 'published' ||
    pkg.status === 'paused' ||
    pkg.status === 'archived'
  ) {
    return pkg.status;
  }
  if (pkg.archived) return 'archived';
  if (pkg.published) return 'published';
  return 'draft';
}

export function statusToFlags(status: PackageStatus): {
  status: PackageStatus;
  published: boolean;
  archived: boolean;
} {
  return {
    status,
    published: status === 'published',
    archived: status === 'archived',
  };
}

export function generateUniquePackageCode(
  category: PackageCategory,
  existingPkgs: Array<Pick<TravelPackage, 'id' | 'packageCode'>>,
  excludeId?: string,
): string {
  const prefix = `NHJ-${CATEGORY_CODE_PREFIX[category] ?? 'PKG'}`;
  const used = new Set(
    existingPkgs
      .filter((p) => !excludeId || p.id !== excludeId)
      .map((p) => (p.packageCode || '').trim().toUpperCase())
      .filter(Boolean),
  );

  let maxNum = existingPkgs.length;
  for (const code of used) {
    const match = code.match(/(\d{2,4})$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  let candidateNum = Math.max(1, maxNum + 1);
  let candidate = `${prefix}-${String(candidateNum).padStart(3, '0')}`;
  while (used.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `${prefix}-${String(candidateNum).padStart(3, '0')}`;
  }
  return candidate;
}

export function generateUniquePackageSlug(
  titleOrSlug: string,
  existingPkgs: Array<Pick<TravelPackage, 'id' | 'slug'>>,
  excludeId?: string,
): string {
  const base = toSlug(titleOrSlug) || 'nepal-package';
  const used = new Set(
    existingPkgs
      .filter((p) => !excludeId || p.id !== excludeId)
      .map((p) => (p.slug || '').trim().toLowerCase())
      .filter(Boolean),
  );

  if (!used.has(base)) return base;
  let counter = 2;
  let candidate = sanitizeString(`${base}-${counter}`, 115);
  while (used.has(candidate)) {
    counter += 1;
    candidate = sanitizeString(`${base}-${counter}`, 115);
  }
  return candidate;
}

export function validatePackageForPublish(pkg: Partial<TravelPackage>): string[] {
  const errors: string[] = [];

  if (!pkg.title || sanitizeString(pkg.title, 150).length < 3) {
    errors.push('Package Name (at least 3 characters)');
  }
  if (!pkg.slug || !/^[a-z0-9-]+$/.test(pkg.slug) || pkg.slug.length < 2) {
    errors.push('Valid SEO-friendly URL Slug (lowercase letters, numbers, hyphens)');
  }
  if (!pkg.packageCode || sanitizeString(pkg.packageCode, 40).length < 2) {
    errors.push('Unique Package ID');
  }
  if (!pkg.category) {
    errors.push('Primary Package Type / Category');
  }
  if (!pkg.region || !sanitizeString(pkg.region, 100)) {
    errors.push('Region');
  }
  if (!pkg.durationDays || Number(pkg.durationDays) < 1) {
    errors.push('Duration (at least 1 Day)');
  }
  if (
    (!pkg.shortDescription || sanitizeString(pkg.shortDescription, 400).length < 10) &&
    (!pkg.overview || sanitizeString(pkg.overview, 4000).length < 20)
  ) {
    errors.push('Short Description or Full Description');
  }
  if (
    !pkg.destinationSlug &&
    !(pkg.relatedDestinationSlugs && pkg.relatedDestinationSlugs.length > 0) &&
    !pkg.startPoint
  ) {
    errors.push('Primary Destination, Related Destinations, or Starting Point');
  }
  if (
    pkg.indicativePriceNpr === undefined ||
    !Number.isFinite(Number(pkg.indicativePriceNpr)) ||
    Number(pkg.indicativePriceNpr) < 0
  ) {
    errors.push('Valid Base Price (0 or greater)');
  }
  if (
    (!pkg.cancellationPolicy || !sanitizeString(pkg.cancellationPolicy, 1500)) &&
    (!pkg.bookingConditions || !sanitizeString(pkg.bookingConditions, 1500))
  ) {
    errors.push('Cancellation Policy or Terms & Conditions');
  }
  if (!pkg.imageUrl || !isSafeHttpOrRelativeUrl(pkg.imageUrl)) {
    errors.push('Valid Main Image URL');
  }
  if (pkg.videoUrl && !isSafeHttpOrRelativeUrl(pkg.videoUrl)) {
    errors.push('Valid Video URL (http/https)');
  }
  if (pkg.brochurePdfUrl && !isSafeHttpOrRelativeUrl(pkg.brochurePdfUrl)) {
    errors.push('Valid Brochure PDF URL (http/https or relative path)');
  }

  return errors;
}
