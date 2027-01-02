/**
 * Canonical Master Data enums and interfaces for Nepal Himalayan Journeys.
 * Standard TypeScript enums provide a single runtime & compile-time vocabulary
 * shared across source catalogs, public pages, admin dashboard, booking,
 * quotation, invoicing, and export modules.
 */

export enum PackageCategoryEnum {
  TOUR = 'tour',
  TREKKING = 'trekking',
  ADVENTURE = 'adventure',
  WILDLIFE = 'wildlife',
  PILGRIMAGE = 'pilgrimage',
  INTERNATIONAL = 'international',
}

export enum DestinationCategoryEnum {
  HIMALAYA = 'himalaya',
  HERITAGE = 'heritage',
  LAKES = 'lakes',
  WILDLIFE = 'wildlife',
  PILGRIMAGE = 'pilgrimage',
  INTERNATIONAL = 'international',
}

export enum DifficultyLevelEnum {
  EASY = 'Easy',
  MODERATE = 'Moderate',
  CHALLENGING = 'Challenging',
  STRENUOUS = 'Strenuous',
  NOT_APPLICABLE = 'Not Applicable',
}

export enum CurrencyCodeEnum {
  NPR = 'NPR',
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  INR = 'INR',
}

export enum PackageStatusEnum {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum AvailabilityStatusEnum {
  OPEN = 'open',
  LIMITED = 'limited',
  ON_REQUEST = 'on_request',
  SOLD_OUT = 'sold_out',
}

export enum TourTypeEnum {
  GROUP = 'group',
  PRIVATE = 'private',
  BOTH = 'both',
}

export enum InquiryStatusEnum {
  NEW_INQUIRY = 'new_inquiry',
  UNDER_REVIEW = 'under_review',
  QUOTATION_SENT = 'quotation_sent',
  AWAITING_CONFIRMATION = 'awaiting_confirmation',
  CONFIRMED = 'confirmed',
  PAYMENT_PENDING = 'payment_pending',
  PARTIALLY_PAID = 'partially_paid',
  FULLY_PAID = 'fully_paid',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export type MasterDataSource = 'baseline' | 'firestore' | 'hybrid';

export interface PackageIdentityRef {
  packageId: string;
  packageCode: string;
  packageSlug: string;
  packageTitle: string;
  category: PackageCategoryEnum | `${PackageCategoryEnum}`;
  durationDays: number;
  durationNights: number;
  priceCurrency: CurrencyCodeEnum | `${CurrencyCodeEnum}`;
  basePrice: number;
  priceVerified: boolean;
}

export interface PricingSummary {
  baseAmount: number;
  sourceCurrency: CurrencyCodeEnum | `${CurrencyCodeEnum}`;
  displayAmount: number;
  displayCurrency: CurrencyCodeEnum | `${CurrencyCodeEnum}`;
  approxNpr: number;
  formatted: string;
  isApproximateConversion: boolean;
  isPriceVerified: boolean;
}

export interface ApprovedBookingPricing {
  hasApprovedPrice: boolean;
  unitPrice: number;
  currency: CurrencyCodeEnum | `${CurrencyCodeEnum}`;
  approxNpr: number;
  priceNote?: string;
}

export interface MasterDataValidationIssue {
  severity: 'error' | 'warning';
  entityType: 'package' | 'destination' | 'activity' | 'category' | 'itinerary' | 'blog';
  entityId: string;
  field: string;
  message: string;
}

export type MigrationEntryAction =
  | 'matched_by_id'
  | 'matched_by_slug'
  | 'matched_by_code'
  | 'create_missing'
  | 'preserve_orphan'
  | 'conflict';

export interface MigrationRecordReport {
  action: MigrationEntryAction;
  masterId?: string;
  existingDocId?: string;
  packageCode?: string;
  slug?: string;
  title: string;
  backfillFields: string[];
  preservedFields: string[];
  notes: string[];
}

export interface MasterDataMigrationPlan {
  version: string;
  generatedAt: string;
  dryRun: true;
  summary: {
    totalMaster: number;
    totalExisting: number;
    matchedById: number;
    matchedBySlug: number;
    matchedByCode: number;
    toCreate: number;
    orphansPreserved: number;
    conflicts: number;
  };
  records: MigrationRecordReport[];
}
