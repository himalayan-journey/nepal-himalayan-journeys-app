export * from './masterData';

export type PackageCategory =
  | 'tour'
  | 'trekking'
  | 'adventure'
  | 'wildlife'
  | 'pilgrimage'
  | 'international';

export type DestinationCategory =
  | 'himalaya'
  | 'heritage'
  | 'lakes'
  | 'wildlife'
  | 'pilgrimage'
  | 'international';

export type DifficultyLevel = 'Easy' | 'Moderate' | 'Challenging' | 'Strenuous';

export type CurrencyCode = 'NPR' | 'USD' | 'EUR' | 'GBP' | 'INR';

export type LanguageCode = 'en' | 'ne' | 'ja' | 'zh-CN' | 'fr';

export interface SiteSettings {
  companyName: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  logoUrl?: string;
  faviconUrl?: string;
  address: string;
  email: string;
  phone: string;
  whatsapp: string;
  officeHours: string;
  socialInstagram?: string;
  socialFacebook?: string;
  socialYoutube?: string;
  socialLinkedin?: string;
  socialTiktok?: string;
  socialTripadvisor?: string;
  footerNote?: string;
  seoDefaultTitle?: string;
  seoDefaultDescription?: string;
  seoKeywords?: string;
  seoDefaultImage?: string;
  siteCanonicalUrl?: string;
  ga4MeasurementId?: string;
  gscVerificationToken?: string;
  analyticsEnabled?: boolean;
  registrationNote: string;
  licenseNote: string;
  updatedAt?: unknown;
}

export interface DestinationFaq {
  question: string;
  answer: string;
}

export interface Destination {
  id: string;
  slug: string;
  name: string;
  regionGroup?: string;
  region: string;
  category: DestinationCategory;
  elevationM?: number;
  bestSeason?: string;
  durationLabel?: string;
  durationDaysRange?: '1d' | '2-4d' | '5-8d' | '9plus';
  difficulty?: DifficultyLevel | 'Not Applicable';
  summary: string;
  description?: string;
  geographicalLocation?: string;
  popularActivities?: string[];
  attractions?: string[];
  thingsToDo?: string[];
  highlights?: string[];
  howToReach?: string;
  accommodationOptions?: string;
  localCulture?: string;
  travelTips?: string[];
  safetyInfo?: string;
  relatedPackageSlugs?: string[];
  faqs?: DestinationFaq[];
  galleryImages?: string[];
  imageUrl?: string;
  lat?: number;
  lng?: number;
  seoTitle?: string;
  seoDescription?: string;
  featured?: boolean;
  published: boolean;
  archived?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ItineraryDay {
  day: number;
  title: string;
  description: string;
  destination?: string;
  startTime?: string;
  endTime?: string;
  startPoint?: string;
  endPoint?: string;
  transportation?: string;
  activities?: string[];
  breakfast?: string;
  lunch?: string;
  dinner?: string;
  meals?: string;
  accommodation?: string;
  walkingDuration?: string;
  drivingDuration?: string;
  approxDistance?: string;
  distanceVerified?: boolean;
  altitudeM?: number;
  elevationVerified?: boolean;
  importantNotes?: string;
  images?: string[];
}

export type ItineraryStatus = 'draft' | 'published';

export interface ItineraryTemplate {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  overview?: string;
  packageId?: string;
  packageSlug?: string;
  packageTitle?: string;
  category?: PackageCategory;
  region?: string;
  isTemplate?: boolean;
  dataVerified?: boolean;
  verificationNote?: string;
  days: ItineraryDay[];
  status: ItineraryStatus;
  published: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoutePoint {
  name: string;
  lat: number;
  lng: number;
  elevationM: number;
  note?: string;
}

export type TourType = 'group' | 'private' | 'both';

export type AvailabilityStatus = 'open' | 'limited' | 'on_request' | 'sold_out';

export interface PackageFaq {
  question: string;
  answer: string;
}

export interface PackageCategoryRecord {
  id: string;
  slug: string;
  name: string;
  description?: string;
  parentCategory?: PackageCategory;
  order: number;
  updatedAt?: unknown;
}

export type TrekkingRegionGroup =
  | 'Everest Region'
  | 'Annapurna Region'
  | 'Langtang Region'
  | 'Manaslu Region'
  | 'Mustang Region';

export type PackageStatus = 'draft' | 'published' | 'paused' | 'archived';

export interface SeasonalPriceTier {
  season: string;
  months?: string;
  price: number;
  currency?: CurrencyCode;
  note?: string;
}

export interface PackageAddOnService {
  name: string;
  price?: number;
  currency?: CurrencyCode;
  description?: string;
}

export type PackageServiceType =
  | 'included'
  | 'excluded'
  | 'optional_activity'
  | 'addon'
  | 'upgrade'
  | 'accommodation'
  | 'transportation'
  | 'meals'
  | 'guide'
  | 'porter'
  | 'permit'
  | 'entrance_fee';

export interface ReusablePackageService {
  id: string;
  name: string;
  serviceType: PackageServiceType;
  description?: string;
  defaultPrice?: number;
  currency?: CurrencyCode;
  order: number;
  updatedAt?: unknown;
}

export interface TravelPackage {
  id: string;
  slug: string;
  packageCode?: string;
  title: string;
  category: PackageCategory;
  tourCategory?: string;
  subcategory?: string;
  packageType?: string;
  trekkingRegionGroup?: TrekkingRegionGroup;
  country?: string;
  province?: string;
  district?: string;
  destinationSlug?: string;
  region: string;
  shortDescription?: string;
  overview?: string;
  highlights?: string[];
  specialExperiences?: string[];
  culturalActivities?: string[];
  adventureActivities?: string[];
  durationDays: number;
  durationNights?: number;
  difficulty: DifficultyLevel | 'Not Applicable';
  fitnessLevel?: string;
  ageRestrictions?: string;
  requiredDocuments?: string[];
  maxAltitudeM?: number;
  walkingHoursPerDay?: string;
  totalDistanceKm?: number;
  distanceVerified?: boolean;
  startPoint?: string;
  endPoint?: string;
  requiredPermits?: string[];
  entranceFees?: string;
  guideInfo?: string;
  porterInfo?: string;
  guidePorterInfo?: string;
  weatherInfo?: string;
  physicalPreparation?: string;
  packingList?: string[];
  safetyInfo?: string;
  altitudeAwareness?: string;
  insuranceRequirements?: string;
  groupSize?: string;
  minGroupSize?: number;
  maxGroupSize?: number;
  suitableTravelers?: string[];
  tourType?: TourType;
  departureType?: string;
  bestSeason?: string;
  availableMonths?: string[];
  departureDates?: string[];
  indicativePriceNpr: number;
  priceCurrency?: CurrencyCode;
  priceVerified?: boolean;
  priceNote?: string;
  childPrice?: number;
  singleSupplement?: number;
  discountPercent?: number;
  discountNote?: string;
  advancePaymentPercent?: number;
  advancePaymentNote?: string;
  seasonalPricing?: SeasonalPriceTier[];
  availabilityStatus?: AvailabilityStatus;
  availabilityVerified?: boolean;
  bookingDeadline?: string;
  transportation?: string;
  accommodation?: string;
  meals?: string;
  activities?: string[];
  optionalActivities?: string[];
  addOnServices?: PackageAddOnService[];
  additionalPackages?: string[];
  upgradeOptions?: string[];
  inclusions?: string[];
  exclusions?: string[];
  bookingConditions?: string;
  cancellationPolicy?: string;
  refundPolicy?: string;
  itinerary?: ItineraryDay[];
  routePoints?: RoutePoint[];
  mapLocation?: string;
  imageUrl?: string;
  galleryImages?: string[];
  videoUrl?: string;
  brochurePdfUrl?: string;
  relatedDestinationSlugs?: string[];
  faqs?: PackageFaq[];
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  status?: PackageStatus;
  featured?: boolean;
  published: boolean;
  archived?: boolean;
  createdBy?: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdventureActivity {
  id: string;
  slug: string;
  name: string;
  location: string;
  duration: string;
  shortDescription: string;
  overview: string;
  eligibility: string;
  safetyRequirements: string;
  safetyDisclaimer?: string;
  seasonalAvailability: string;
  equipmentInfo: string;
  highlights?: string[];
  indicativePriceNpr: number;
  priceCurrency?: CurrencyCode;
  priceVerified?: boolean;
  priceNote?: string;
  availabilityStatus?: AvailabilityStatus;
  availabilityVerified?: boolean;
  imageUrl?: string;
  galleryImages?: string[];
  featured?: boolean;
  published: boolean;
  archived?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  author?: string;
  excerpt: string;
  content: string;
  imageUrl?: string;
  readTimeMin?: number;
  publishedDate?: string;
  tags?: string[];
  relatedPackageSlugs?: string[];
  relatedDestinationSlugs?: string[];
  seoTitle?: string;
  seoDescription?: string;
  published: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  title: string;
  mediaType: 'photo' | 'video';
  category: string;
  album?: string;
  location: string;
  mediaUrl?: string;
  videoEmbedUrl?: string;
  caption?: string;
  altText?: string;
  archived?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InquiryType = 'booking' | 'custom_trip' | 'contact';

export type InquiryStatus =
  | 'new_inquiry'
  | 'cost_requested'
  | 'under_review'
  | 'quotation_sent'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'payment_pending'
  | 'partially_paid'
  | 'fully_paid'
  | 'completed'
  | 'cancelled'
  | 'new'
  | 'contacted'
  | 'quoted'
  | 'archived';

export type TourFormatChoice = 'private' | 'group' | 'flexible';

export interface PaymentRecord {
  id: string;
  amount: number;
  currency: CurrencyCode;
  method: string;
  reference: string;
  date: string;
  note?: string;
}

export interface CommunicationEntry {
  id: string;
  type: 'email' | 'whatsapp' | 'phone' | 'note' | 'status_change';
  subject?: string;
  summary: string;
  recipient?: string;
  timestamp: string;
  actor?: string;
}

export type NotificationEventType =
  | 'new_inquiry'
  | 'acknowledgment'
  | 'quotation'
  | 'confirmation'
  | 'update'
  | 'cancellation';

export interface NotificationLogEntry {
  id: string;
  event: NotificationEventType;
  recipient: string;
  subject: string;
  status: 'queued' | 'prepared';
  createdAt: string;
}

export interface InquiryRecord {
  id: string;
  inquiryType: InquiryType;
  fullName: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  country?: string;
  packageId?: string;
  packageCode?: string;
  packageSlug?: string;
  packageTitle?: string;
  packageDurationDays?: number;
  approvedUnitPrice?: number;
  approvedPriceCurrency?: CurrencyCode;
  priceVerifiedSnapshot?: boolean;
  priceStatus?: 'estimated' | 'confirmed' | 'on_request';
  preferredDestination?: string;
  travelDate?: string;
  altTravelDate?: string;
  travelEndDate?: string;
  adultsCount?: number;
  childrenCount?: number;
  travelersCount?: number;
  tourFormat?: TourFormatChoice;
  travelStyle?: string;
  accommodationPref?: string;
  transportPref?: string;
  specialRequirements?: string;
  budgetRange?: string;
  interests?: string[];
  durationPreference?: string;
  subject?: string;
  message: string;
  status: InquiryStatus;
  costDetailRequested?: boolean;
  referenceCode: string;
  assignedAdminUid?: string;
  assignedAdminEmail?: string;
  assignedAt?: string;
  confirmedAt?: string;
  internalNotes?: string;
  quotationAmountNpr?: number;
  quotationCurrency?: CurrencyCode;
  quotationSummary?: string;
  quotationSentAt?: string;
  payments?: PaymentRecord[];
  communications?: CommunicationEntry[];
  emailNotifications?: NotificationLogEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface ReviewRecord {
  id: string;
  reviewerName: string;
  country?: string;
  tripTitle: string;
  travelDate?: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt?: unknown;
}

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  order: number;
  updatedAt?: unknown;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  specialty?: string;
  languages?: string;
  bio: string;
  order: number;
  updatedAt?: unknown;
}

export type AdminRole =
  | 'super_admin'
  | 'administrator'
  | 'content_manager'
  | 'booking_manager'
  | 'staff';

export type AdminModule =
  | 'overview'
  | 'packages'
  | 'trekking'
  | 'destinations'
  | 'itineraries'
  | 'activities'
  | 'bookings'
  | 'finance'
  | 'customers'
  | 'reviews'
  | 'blog'
  | 'gallery'
  | 'faqs'
  | 'team'
  | 'settings'
  | 'roles'
  | 'activity_logs';

export interface AdminUserRecord {
  id: string;
  email: string;
  displayName?: string;
  role: AdminRole | 'admin';
  assignedModules?: AdminModule[];
  active?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerRecord {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  country?: string;
  tags?: string[];
  notes?: string;
  preferredCurrency?: CurrencyCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminActivityLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole | 'admin';
  action:
    | 'create'
    | 'update'
    | 'delete'
    | 'archive'
    | 'publish'
    | 'unpublish'
    | 'status_change'
    | 'settings'
    | 'role_change'
    | 'login'
    | 'export';
  module: AdminModule | 'auth';
  targetId?: string;
  targetLabel?: string;
  summary: string;
  createdAt?: unknown;
}

export type PaymentMethodType =
  | 'bank_transfer'
  | 'international_card'
  | 'stripe'
  | 'esewa'
  | 'khalti'
  | 'fonepay'
  | 'other_approved';

export type PaymentTxnStatus =
  | 'pending_verification'
  | 'awaiting_bank_proof'
  | 'verified_paid'
  | 'failed'
  | 'cancelled'
  | 'partially_refunded'
  | 'refunded';

export type PaymentVerificationSource =
  | 'unverified'
  | 'manual_bank_statement'
  | 'provider_webhook'
  | 'provider_api';

export type PaymentKind = 'advance' | 'balance' | 'partial' | 'full';

export interface FinancialPaymentRecord {
  id: string;
  bookingId?: string;
  bookingReference: string;
  customerName: string;
  customerEmail: string;
  packageId?: string;
  packageCode?: string;
  packageSlug?: string;
  packageTitle: string;
  quotedAmount: number;
  currency: CurrencyCode;
  paymentKind: PaymentKind;
  amount: number;
  method: PaymentMethodType;
  providerLabel?: string;
  transactionRef: string;
  paymentDate: string;
  status: PaymentTxnStatus;
  verificationSource: PaymentVerificationSource;
  verificationRef?: string;
  verifiedByUid?: string;
  verifiedByEmail?: string;
  verifiedAt?: string;
  notes?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RefundStatus = 'requested' | 'approved' | 'processed' | 'rejected';

export interface RefundRecord {
  id: string;
  paymentId?: string;
  bookingReference: string;
  customerName: string;
  customerEmail: string;
  packageId?: string;
  packageCode?: string;
  packageSlug?: string;
  packageTitle: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethodType;
  refundRef: string;
  reason: string;
  status: RefundStatus;
  processedDate?: string;
  notes?: string;
  requestedByUid: string;
  requestedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'void';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  bookingId?: string;
  bookingReference: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerCountry?: string;
  packageId?: string;
  packageCode?: string;
  packageSlug?: string;
  packageTitle: string;
  currency: CurrencyCode;
  quotedAmount: number;
  advancePaid: number;
  balanceDue: number;
  serviceChargeLabel?: string;
  serviceChargeRatePercent?: number;
  serviceChargeAmount?: number;
  taxLabel?: string;
  taxRatePercent: number;
  taxAmount: number;
  totalWithTax: number;
  lineItems: InvoiceLineItem[];
  paymentTerms: string;
  notes?: string;
  status: InvoiceStatus;
  issuedDate: string;
  dueDate: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProviderApprovalStatus =
  | 'not_configured'
  | 'pending_approval'
  | 'approved_inactive'
  | 'active';

export interface PaymentProviderConfig {
  id: string;
  provider: PaymentMethodType;
  displayName: string;
  enabled: boolean;
  approvalStatus: ProviderApprovalStatus;
  supportedCurrencies: CurrencyCode[];
  merchantDisplayLabel?: string;
  checkoutNote?: string;
  bankInstructions?: string;
  updatedAt?: unknown;
}

export interface PaymentAuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole | 'admin';
  action:
    | 'payment_created'
    | 'payment_verified'
    | 'payment_status_changed'
    | 'refund_created'
    | 'refund_status_changed'
    | 'invoice_created'
    | 'invoice_status_changed'
    | 'provider_config_updated'
    | 'finance_export';
  entityType: 'payment' | 'refund' | 'invoice' | 'provider_config' | 'report';
  entityId: string;
  bookingReference?: string;
  transactionRef?: string;
  amount?: number;
  currency?: CurrencyCode;
  summary: string;
  createdAt?: unknown;
}

