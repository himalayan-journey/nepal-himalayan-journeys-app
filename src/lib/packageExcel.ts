import type * as XlsxType from 'xlsx';
import { isSafeHttpOrRelativeUrl, sanitizeString, toSlug } from './firestoreValidation';
import {
  generateUniquePackageCode,
  generateUniquePackageSlug,
  normalizePackageStatus,
  statusToFlags,
} from './packageHelpers';
import { normalizePackageRecord } from './masterDataRepository';
import {
  AvailabilityStatus,
  CurrencyCode,
  DifficultyLevel,
  ItineraryDay,
  PackageAddOnService,
  PackageCategory,
  PackageStatus,
  SeasonalPriceTier,
  TourType,
  TravelPackage,
} from '../types';

const PACKAGE_HEADERS = [
  'Package ID (packageCode)',
  'Package Name (title)',
  'Slug (slug)',
  'Category (category)',
  'Tour Category (tourCategory)',
  'Subcategory (subcategory)',
  'Package Type (packageType)',
  'Trekking Region Group (trekkingRegionGroup)',
  'Country (country)',
  'Province (province)',
  'District (district)',
  'Region (region)',
  'Primary Destination Slug (destinationSlug)',
  'Multiple Destination Slugs (relatedDestinationSlugs)',
  'Starting Point (startPoint)',
  'Ending Point (endPoint)',
  'Days (durationDays)',
  'Nights (durationNights)',
  'Min Participants (minGroupSize)',
  'Max Participants (maxGroupSize)',
  'Group Size Label (groupSize)',
  'Suitable Travelers (suitableTravelers)',
  'Base Price (indicativePriceNpr)',
  'Currency (priceCurrency)',
  'Price Verified (priceVerified)',
  'Price Note (priceNote)',
  'Child Price (childPrice)',
  'Single Supplement (singleSupplement)',
  'Discount % (discountPercent)',
  'Discount Note (discountNote)',
  'Advance Payment % (advancePaymentPercent)',
  'Advance Payment Note (advancePaymentNote)',
  'Short Description (shortDescription)',
  'Full Description (overview)',
  'Main Highlights (highlights)',
  'Special Experiences (specialExperiences)',
  'Cultural Activities (culturalActivities)',
  'Adventure Activities (adventureActivities)',
  'Included Services (inclusions)',
  'Excluded Services (exclusions)',
  'Accommodation (accommodation)',
  'Transportation (transportation)',
  'Meals (meals)',
  'Guide Info (guideInfo)',
  'Porter Info (porterInfo)',
  'Permits (requiredPermits)',
  'Entrance Fees (entranceFees)',
  'Best Season (bestSeason)',
  'Available Months (availableMonths)',
  'Departure Dates (departureDates)',
  'Activities (activities)',
  'Optional Activities (optionalActivities)',
  'Add-on Services (addOnServices)',
  'Additional Packages (additionalPackages)',
  'Upgrade Options (upgradeOptions)',
  'Difficulty Level (difficulty)',
  'Fitness Level (fitnessLevel)',
  'Age Restrictions (ageRestrictions)',
  'Required Documents (requiredDocuments)',
  'Physical Preparation (physicalPreparation)',
  'Travel Insurance (insuranceRequirements)',
  'Equipment / Packing List (packingList)',
  'Safety Info (safetyInfo)',
  'Altitude Awareness (altitudeAwareness)',
  'Max Altitude M (maxAltitudeM)',
  'Walking Hours/Day (walkingHoursPerDay)',
  'Total Distance Km (totalDistanceKm)',
  'Weather Info (weatherInfo)',
  'Booking Deadline (bookingDeadline)',
  'Availability Status (availabilityStatus)',
  'Availability Verified (availabilityVerified)',
  'Departure Type (departureType)',
  'Tour Type (tourType)',
  'Cancellation Policy (cancellationPolicy)',
  'Refund Policy (refundPolicy)',
  'Terms & Conditions (bookingConditions)',
  'Main Image URL (imageUrl)',
  'Gallery Images (galleryImages)',
  'Video URL (videoUrl)',
  'Brochure PDF URL (brochurePdfUrl)',
  'Map Location (mapLocation)',
  'SEO Title (seoTitle)',
  'Meta Description (seoDescription)',
  'SEO Keywords (seoKeywords)',
  'Status (status)',
  'Featured (featured)',
] as const;

const ITINERARY_HEADERS = [
  'Package ID (packageCode)',
  'Package Slug (slug)',
  'Day Number (day)',
  'Day Title (title)',
  'Activity Description (description)',
  'Location (destination)',
  'Start Time (startTime)',
  'End Time (endTime)',
  'Transportation (transportation)',
  'Meals (meals)',
  'Accommodation (accommodation)',
  'Altitude M (altitudeM)',
  'Walking Duration (walkingDuration)',
  'Approx Distance (approxDistance)',
  'Important Notes (importantNotes)',
] as const;

const SEASONAL_HEADERS = [
  'Package ID (packageCode)',
  'Package Slug (slug)',
  'Season (season)',
  'Months (months)',
  'Price (price)',
  'Currency (currency)',
  'Note (note)',
] as const;

function joinList(items?: string[]): string {
  return (items ?? []).filter(Boolean).join(' | ');
}

function splitList(raw: unknown, maxItems: number, maxLen = 220): string[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split(/[|\n;]/)
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function splitCsvOrPipe(raw: unknown, maxItems: number, maxLen = 120): string[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split(/[|\n;,]/)
    .map((s) => sanitizeString(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function parseBool(raw: unknown, fallback = false): boolean {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === '0') return false;
  return fallback;
}

function parseNum(raw: unknown, fallback?: number): number | undefined {
  if (raw === '' || raw === null || raw === undefined) return fallback;
  const cleaned = String(raw).replace(/,/g, '').trim();
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseAddOns(raw: unknown): PackageAddOnService[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split(/\n|;;/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 25)
    .map((entry) => {
      const parts = entry.split('|').map((p) => p.trim());
      const name = sanitizeString(parts[0] || '', 120);
      const price = parseNum(parts[1]);
      const currencyRaw = (parts[2] || 'NPR').toUpperCase();
      const currency = (['NPR', 'USD', 'EUR', 'GBP', 'INR'].includes(currencyRaw)
        ? currencyRaw
        : 'NPR') as CurrencyCode;
      const description = parts[3] ? sanitizeString(parts[3], 240) : undefined;
      return {
        name,
        ...(price !== undefined ? { price: Math.max(0, price) } : {}),
        currency,
        ...(description ? { description } : {}),
      };
    })
    .filter((a) => a.name.length > 0);
}

function formatAddOns(items?: PackageAddOnService[]): string {
  return (items ?? [])
    .map((a) =>
      [a.name, a.price !== undefined ? a.price : '', a.currency || 'NPR', a.description || '']
        .join(' | ')
        .trim(),
    )
    .join('\n');
}

function packageToRow(rawPkg: TravelPackage): Record<string, string | number | boolean> {
  const pkg = normalizePackageRecord(rawPkg);
  const status = normalizePackageStatus(pkg);
  return {
    'Package ID (packageCode)': pkg.packageCode ?? '',
    'Package Name (title)': pkg.title,
    'Slug (slug)': pkg.slug,
    'Category (category)': pkg.category,
    'Tour Category (tourCategory)': pkg.tourCategory ?? '',
    'Subcategory (subcategory)': pkg.subcategory ?? '',
    'Package Type (packageType)': pkg.packageType ?? '',
    'Trekking Region Group (trekkingRegionGroup)': pkg.trekkingRegionGroup ?? '',
    'Country (country)': pkg.country ?? 'Nepal',
    'Province (province)': pkg.province ?? '',
    'District (district)': pkg.district ?? '',
    'Region (region)': pkg.region,
    'Primary Destination Slug (destinationSlug)': pkg.destinationSlug ?? '',
    'Multiple Destination Slugs (relatedDestinationSlugs)': joinList(pkg.relatedDestinationSlugs),
    'Starting Point (startPoint)': pkg.startPoint ?? '',
    'Ending Point (endPoint)': pkg.endPoint ?? '',
    'Days (durationDays)': pkg.durationDays,
    'Nights (durationNights)': pkg.durationNights ?? Math.max(0, pkg.durationDays - 1),
    'Min Participants (minGroupSize)': pkg.minGroupSize ?? 1,
    'Max Participants (maxGroupSize)': pkg.maxGroupSize ?? 12,
    'Group Size Label (groupSize)': pkg.groupSize ?? '',
    'Suitable Travelers (suitableTravelers)': joinList(pkg.suitableTravelers),
    'Base Price (indicativePriceNpr)': pkg.indicativePriceNpr ?? 0,
    'Currency (priceCurrency)': pkg.priceCurrency ?? 'NPR',
    'Price Verified (priceVerified)': Boolean(pkg.priceVerified),
    'Price Note (priceNote)': pkg.priceNote ?? '',
    'Child Price (childPrice)': pkg.childPrice ?? '',
    'Single Supplement (singleSupplement)': pkg.singleSupplement ?? '',
    'Discount % (discountPercent)': pkg.discountPercent ?? '',
    'Discount Note (discountNote)': pkg.discountNote ?? '',
    'Advance Payment % (advancePaymentPercent)': pkg.advancePaymentPercent ?? '',
    'Advance Payment Note (advancePaymentNote)': pkg.advancePaymentNote ?? '',
    'Short Description (shortDescription)': pkg.shortDescription ?? '',
    'Full Description (overview)': pkg.overview ?? '',
    'Main Highlights (highlights)': joinList(pkg.highlights),
    'Special Experiences (specialExperiences)': joinList(pkg.specialExperiences),
    'Cultural Activities (culturalActivities)': joinList(pkg.culturalActivities),
    'Adventure Activities (adventureActivities)': joinList(pkg.adventureActivities),
    'Included Services (inclusions)': joinList(pkg.inclusions),
    'Excluded Services (exclusions)': joinList(pkg.exclusions),
    'Accommodation (accommodation)': pkg.accommodation ?? '',
    'Transportation (transportation)': pkg.transportation ?? '',
    'Meals (meals)': pkg.meals ?? '',
    'Guide Info (guideInfo)': pkg.guideInfo ?? pkg.guidePorterInfo ?? '',
    'Porter Info (porterInfo)': pkg.porterInfo ?? '',
    'Permits (requiredPermits)': joinList(pkg.requiredPermits),
    'Entrance Fees (entranceFees)': pkg.entranceFees ?? '',
    'Best Season (bestSeason)': pkg.bestSeason ?? '',
    'Available Months (availableMonths)': joinList(pkg.availableMonths),
    'Departure Dates (departureDates)': joinList(pkg.departureDates),
    'Activities (activities)': joinList(pkg.activities),
    'Optional Activities (optionalActivities)': joinList(pkg.optionalActivities),
    'Add-on Services (addOnServices)': formatAddOns(pkg.addOnServices),
    'Additional Packages (additionalPackages)': joinList(pkg.additionalPackages),
    'Upgrade Options (upgradeOptions)': joinList(pkg.upgradeOptions),
    'Difficulty Level (difficulty)': pkg.difficulty,
    'Fitness Level (fitnessLevel)': pkg.fitnessLevel ?? '',
    'Age Restrictions (ageRestrictions)': pkg.ageRestrictions ?? '',
    'Required Documents (requiredDocuments)': joinList(pkg.requiredDocuments),
    'Physical Preparation (physicalPreparation)': pkg.physicalPreparation ?? '',
    'Travel Insurance (insuranceRequirements)': pkg.insuranceRequirements ?? '',
    'Equipment / Packing List (packingList)': joinList(pkg.packingList),
    'Safety Info (safetyInfo)': pkg.safetyInfo ?? '',
    'Altitude Awareness (altitudeAwareness)': pkg.altitudeAwareness ?? '',
    'Max Altitude M (maxAltitudeM)': pkg.maxAltitudeM ?? 0,
    'Walking Hours/Day (walkingHoursPerDay)': pkg.walkingHoursPerDay ?? '',
    'Total Distance Km (totalDistanceKm)': pkg.totalDistanceKm ?? 0,
    'Weather Info (weatherInfo)': pkg.weatherInfo ?? '',
    'Booking Deadline (bookingDeadline)': pkg.bookingDeadline ?? '',
    'Availability Status (availabilityStatus)': pkg.availabilityStatus ?? 'on_request',
    'Availability Verified (availabilityVerified)': Boolean(pkg.availabilityVerified),
    'Departure Type (departureType)': pkg.departureType ?? '',
    'Tour Type (tourType)': pkg.tourType ?? 'both',
    'Cancellation Policy (cancellationPolicy)': pkg.cancellationPolicy ?? '',
    'Refund Policy (refundPolicy)': pkg.refundPolicy ?? '',
    'Terms & Conditions (bookingConditions)': pkg.bookingConditions ?? '',
    'Main Image URL (imageUrl)': pkg.imageUrl ?? '',
    'Gallery Images (galleryImages)': joinList(pkg.galleryImages),
    'Video URL (videoUrl)': pkg.videoUrl ?? '',
    'Brochure PDF URL (brochurePdfUrl)': pkg.brochurePdfUrl ?? '',
    'Map Location (mapLocation)': pkg.mapLocation ?? '',
    'SEO Title (seoTitle)': pkg.seoTitle ?? '',
    'Meta Description (seoDescription)': pkg.seoDescription ?? '',
    'SEO Keywords (seoKeywords)': pkg.seoKeywords ?? '',
    'Status (status)': status,
    'Featured (featured)': Boolean(pkg.featured),
  };
}

const SAMPLE_TEMPLATE_PACKAGE: TravelPackage = {
  id: 'sample-template',
  packageCode: 'NHJ-TOUR-SAMPLE',
  title: 'Kathmandu & Pokhara Heritage Explorer',
  slug: 'kathmandu-pokhara-heritage-explorer',
  category: 'tour',
  tourCategory: 'nepal-holiday',
  subcategory: 'Cultural & Scenic',
  packageType: 'Private & Small Group Tour',
  country: 'Nepal',
  province: 'Bagmati Province & Gandaki Province',
  district: 'Kathmandu, Kaski',
  region: 'Kathmandu & Pokhara',
  destinationSlug: 'kathmandu-valley',
  relatedDestinationSlugs: ['kathmandu-valley', 'pokhara-phewa-valley'],
  startPoint: 'Tribhuvan International Airport, Kathmandu',
  endPoint: 'Tribhuvan International Airport, Kathmandu',
  durationDays: 5,
  durationNights: 4,
  minGroupSize: 2,
  maxGroupSize: 12,
  groupSize: '2 – 12 Travelers',
  suitableTravelers: ['Families with Children', 'Couples & Honeymooners', 'Solo Travelers'],
  indicativePriceNpr: 68500,
  priceCurrency: 'NPR',
  priceVerified: true,
  priceNote: 'Per person twin sharing including domestic transport and guided heritage tours.',
  childPrice: 45000,
  singleSupplement: 18000,
  discountPercent: 10,
  discountNote: 'Early-bird discount on bookings confirmed 60+ days ahead',
  advancePaymentPercent: 25,
  advancePaymentNote: '25% deposit upon booking confirmation',
  shortDescription: 'UNESCO heritage squares in Kathmandu paired with lakeside mountain panoramas in Pokhara.',
  overview:
    'A balanced cultural and scenic Nepal journey linking Kathmandu Valley UNESCO temples with Pokhara lakeside viewpoints, Sarangkot sunrise, and guided heritage walks.',
  highlights: [
    'Sunrise Annapurna views from Sarangkot',
    'UNESCO World Heritage walks across Kathmandu, Patan & Bhaktapur',
    'Phewa Lake boat crossing to Tal Barahi',
  ],
  specialExperiences: ['Private sunset heritage walk in Patan Durbar Square'],
  culturalActivities: ['Monastery butter-lamp lighting at Boudhanath', 'Newari courtyard lunch'],
  adventureActivities: ['Optional Ultralight flight or Zipline in Pokhara'],
  inclusions: [
    '4 nights handpicked boutique hotel accommodation with breakfast',
    'Private air-conditioned vehicle and airport transfers',
    'Licensed English-speaking cultural guide',
  ],
  exclusions: ['International airfare & Nepal visa fee', 'Personal travel insurance & tips'],
  accommodation: '3–4 Star Boutique Heritage Hotels',
  transportation: 'Private Tourist Vehicle & Optional Domestic Flight',
  meals: 'Daily Breakfast + Farewell Dinner',
  guideInfo: 'Government-licensed cultural heritage guide included throughout sightseeing.',
  porterInfo: 'Luggage assistance at hotels and airports.',
  requiredPermits: ['UNESCO Heritage Site Entry Passes'],
  entranceFees: 'Monument entrance fees included as per final quotation.',
  bestSeason: 'Oct–Dec & Feb–May',
  availableMonths: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Sep', 'Oct', 'Nov', 'Dec'],
  departureDates: ['2026-10-15', '2026-11-05'],
  activities: ['Heritage Walks', 'Boating', 'Sunrise Viewing'],
  optionalActivities: ['Mount Everest Scenic Mountain Flight', 'Paragliding over Phewa Lake'],
  addOnServices: [
    {
      name: 'Everest Scenic Mountain Flight',
      price: 32000,
      currency: 'NPR',
      description: '1-hour early morning Himalayan flight from Kathmandu',
    },
  ],
  additionalPackages: ['chitwan-wildlife-safari-retreat'],
  upgradeOptions: ['5-Star Heritage Luxury Hotel Upgrade'],
  difficulty: 'Easy',
  fitnessLevel: 'Light / Everyday Walking',
  ageRestrictions: 'Suitable for all ages; under 18 with adult guardian',
  requiredDocuments: ['Valid Passport (6+ months)', '2 Passport Photos', 'Travel Insurance Copy'],
  physicalPreparation: 'No prior trekking experience required.',
  insuranceRequirements: 'Comprehensive travel & medical insurance recommended.',
  packingList: ['Comfortable walking shoes', 'Light fleece jacket', 'Sun hat & SPF sunscreen'],
  safetyInfo: '24/7 Kathmandu operations desk support.',
  altitudeAwareness: 'Maximum overnight elevation 1,400m (lowland / valley altitudes).',
  maxAltitudeM: 1600,
  walkingHoursPerDay: '2–3 hours relaxed sightseeing walks',
  totalDistanceKm: 410,
  weatherInfo: 'Clear mornings in spring and autumn; mild daytime temperatures.',
  bookingDeadline: '7 days prior to departure',
  availabilityStatus: 'open',
  availabilityVerified: true,
  departureType: 'Fixed & Private Departures',
  tourType: 'both',
  cancellationPolicy: 'Free rescheduling up to 14 days before arrival.',
  refundPolicy: 'Deposit refundable minus bank/permit fees if cancelled 21+ days ahead.',
  bookingConditions: '25% deposit secures hotel and transport confirmation.',
  imageUrl: '',
  galleryImages: [],
  videoUrl: '',
  brochurePdfUrl: '',
  mapLocation: 'Kathmandu Valley -> Pokhara Phewa Lake',
  seoTitle: 'Kathmandu & Pokhara 5-Day Heritage Explorer | Nepal Himalayan Journeys',
  seoDescription: 'Explore Kathmandu UNESCO temples and Pokhara mountain sunrises on a 5-day guided cultural tour.',
  seoKeywords: 'Kathmandu Pokhara tour, Nepal cultural holiday, Sarangkot sunrise',
  status: 'draft',
  featured: false,
  published: false,
  itinerary: [
    {
      day: 1,
      title: 'Arrival in Kathmandu & Boudhanath Stupa',
      description: 'Airport welcome, hotel check-in, and evening circumambulation walk around Boudhanath Stupa.',
      destination: 'Kathmandu',
      startTime: '14:00',
      endTime: '18:30',
      transportation: 'Private Sedan / Van',
      meals: 'Welcome Dinner',
      accommodation: 'Boutique Hotel, Kathmandu',
      altitudeM: 1350,
    },
    {
      day: 2,
      title: 'Kathmandu Durbar Square, Swayambhunath & Patan',
      description: 'Full-day guided exploration of medieval courtyards, woodcarvings, and hilltop stupa viewpoints.',
      destination: 'Kathmandu & Patan',
      startTime: '08:30',
      endTime: '16:30',
      transportation: 'Private Tourist Vehicle',
      meals: 'Breakfast',
      accommodation: 'Boutique Hotel, Kathmandu',
      altitudeM: 1350,
    },
  ],
  seasonalPricing: [
    {
      season: 'Peak Autumn (Oct–Nov)',
      months: 'Oct, Nov',
      price: 72000,
      currency: 'NPR',
      note: 'High season hotel surcharge applied',
    },
    {
      season: 'Green Monsoon Value (Jun–Aug)',
      months: 'Jun, Jul, Aug',
      price: 61500,
      currency: 'NPR',
      note: 'Seasonal value rate',
    },
  ],
};

export async function buildMasterWorkbook(
  pkgs: TravelPackage[],
  options: { isTemplate?: boolean } = {},
): Promise<XlsxType.WorkBook> {
  const XLSX = await import('xlsx');
  const sourceList = options.isTemplate ? [SAMPLE_TEMPLATE_PACKAGE] : pkgs;

  const packageRows = sourceList.map(packageToRow);
  const itineraryRows: Array<Record<string, string | number>> = [];
  const seasonalRows: Array<Record<string, string | number>> = [];

  for (const pkg of sourceList) {
    for (const [idx, day] of (pkg.itinerary ?? []).entries()) {
      itineraryRows.push({
        'Package ID (packageCode)': pkg.packageCode ?? '',
        'Package Slug (slug)': pkg.slug,
        'Day Number (day)': day.day || idx + 1,
        'Day Title (title)': day.title,
        'Activity Description (description)': day.description ?? '',
        'Location (destination)': day.destination ?? '',
        'Start Time (startTime)': day.startTime ?? '',
        'End Time (endTime)': day.endTime ?? '',
        'Transportation (transportation)': day.transportation ?? '',
        'Meals (meals)': day.meals ?? '',
        'Accommodation (accommodation)': day.accommodation ?? '',
        'Altitude M (altitudeM)': day.altitudeM ?? '',
        'Walking Duration (walkingDuration)': day.walkingDuration ?? '',
        'Approx Distance (approxDistance)': day.approxDistance ?? '',
        'Important Notes (importantNotes)': day.importantNotes ?? '',
      });
    }

    for (const tier of pkg.seasonalPricing ?? []) {
      seasonalRows.push({
        'Package ID (packageCode)': pkg.packageCode ?? '',
        'Package Slug (slug)': pkg.slug,
        'Season (season)': tier.season,
        'Months (months)': tier.months ?? '',
        'Price (price)': tier.price,
        'Currency (currency)': tier.currency ?? pkg.priceCurrency ?? 'NPR',
        'Note (note)': tier.note ?? '',
      });
    }
  }

  const guideRows = [
    {
      Section: 'Master Template Purpose',
      Field: 'Overview',
      Format_And_Rules:
        'Use this workbook to import or update Nepal Himalayan Journeys tour & trekking packages. Packages match existing records by Package ID (packageCode) or Slug (slug). Blank IDs or Slugs are auto-generated.',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Category (category)',
      Format_And_Rules: 'Allowed values: tour | trekking | adventure | wildlife | pilgrimage | international',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Difficulty Level (difficulty)',
      Format_And_Rules: 'Allowed values: Easy | Moderate | Challenging | Strenuous | Not Applicable',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Currency (priceCurrency)',
      Format_And_Rules: 'Allowed values: NPR | USD | EUR | GBP | INR',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Availability Status',
      Format_And_Rules: 'Allowed values: open | limited | on_request | sold_out',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Tour Type (tourType)',
      Format_And_Rules: 'Allowed values: group | private | both',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Status (status)',
      Format_And_Rules: 'Allowed values: draft | published | paused | archived (incomplete rows automatically downgrade to draft if published fails mandatory check)',
    },
    {
      Section: 'Packages Sheet',
      Field: 'List Columns',
      Format_And_Rules:
        'Separate multiple items using " | " or line breaks (e.g., Item 1 | Item 2). Departure dates must use YYYY-MM-DD.',
    },
    {
      Section: 'Packages Sheet',
      Field: 'Add-on Services',
      Format_And_Rules:
        'One item per line (or separated by ;;) in format: Service Name | Price | Currency | Description',
    },
    {
      Section: 'Itinerary_Days Sheet',
      Field: 'Link Key',
      Format_And_Rules:
        'Must match either Package ID (packageCode) or Package Slug (slug) in the Packages sheet. Supports unlimited itinerary days.',
    },
    {
      Section: 'Seasonal_Pricing Sheet',
      Field: 'Link Key',
      Format_And_Rules:
        'Must match either Package ID (packageCode) or Package Slug (slug) in the Packages sheet.',
    },
  ];

  const wb = XLSX.utils.book_new();
  const wsPackages = XLSX.utils.json_to_sheet(packageRows, { header: [...PACKAGE_HEADERS] });
  const wsItinerary = XLSX.utils.json_to_sheet(itineraryRows, { header: [...ITINERARY_HEADERS] });
  const wsSeasonal = XLSX.utils.json_to_sheet(seasonalRows, { header: [...SEASONAL_HEADERS] });
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);

  XLSX.utils.book_append_sheet(wb, wsPackages, 'Packages');
  XLSX.utils.book_append_sheet(wb, wsItinerary, 'Itinerary_Days');
  XLSX.utils.book_append_sheet(wb, wsSeasonal, 'Seasonal_Pricing');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Template_Guide');
  return wb;
}

export async function downloadMasterTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = await buildMasterWorkbook([], { isTemplate: true });
  XLSX.writeFile(wb, 'Tours-Travel-Master-Excel-Template.xlsx');
}

export async function exportPackagesToExcel(pkgs: TravelPackage[]): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = await buildMasterWorkbook(pkgs, { isTemplate: false });
  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `NHJ-Packages-Master-Export-${dateStamp}.xlsx`);
}

function getField(row: Record<string, unknown>, ...keys: string[]): unknown {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    const clean = k.trim().toLowerCase();
    normalizedMap.set(clean, v);
    const paren = clean.match(/\(([^)]+)\)/);
    if (paren?.[1]) {
      normalizedMap.set(paren[1].trim(), v);
    }
  }
  for (const key of keys) {
    const val = normalizedMap.get(key.toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

export interface ParsedPackageImportRow {
  rowIndex: number;
  existingMatchId?: string;
  action: 'create' | 'update';
  packageData: Omit<TravelPackage, 'id' | 'createdAt' | 'updatedAt'>;
  warnings: string[];
  errors: string[];
}

export interface ParsedPackageImportResult {
  rows: ParsedPackageImportRow[];
  totalPackages: number;
  validCount: number;
  errorCount: number;
}

const VALID_CATEGORIES: PackageCategory[] = [
  'tour',
  'trekking',
  'adventure',
  'wildlife',
  'pilgrimage',
  'international',
];
const VALID_DIFFICULTIES: Array<DifficultyLevel | 'Not Applicable'> = [
  'Easy',
  'Moderate',
  'Challenging',
  'Strenuous',
  'Not Applicable',
];
const VALID_CURRENCIES: CurrencyCode[] = ['NPR', 'USD', 'EUR', 'GBP', 'INR'];
const VALID_AVAILABILITY: AvailabilityStatus[] = ['open', 'limited', 'on_request', 'sold_out'];
const VALID_TOUR_TYPES: TourType[] = ['group', 'private', 'both'];
const VALID_STATUSES: PackageStatus[] = ['draft', 'published', 'paused', 'archived'];

export async function parsePackagesExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  existingPackages: TravelPackage[],
): Promise<ParsedPackageImportResult> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array' });
  const packagesSheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('package')) || wb.SheetNames[0];
  const itinerarySheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('itinerary'));
  const seasonalSheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('seasonal'));

  const pkgRowsRaw = packagesSheetName
    ? XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[packagesSheetName], { defval: '' })
    : [];
  const itinRowsRaw = itinerarySheetName
    ? XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[itinerarySheetName], { defval: '' })
    : [];
  const seasonalRowsRaw = seasonalSheetName
    ? XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[seasonalSheetName], { defval: '' })
    : [];

  // Index itinerary days and seasonal pricing by lowercase code OR slug
  const itineraryMap = new Map<string, ItineraryDay[]>();
  for (const r of itinRowsRaw) {
    const codeKey = String(getField(r, 'packageCode', 'Package ID (packageCode)', 'Package ID') ?? '')
      .trim()
      .toLowerCase();
    const slugKey = toSlug(
      String(getField(r, 'slug', 'Package Slug (slug)', 'Package Slug') ?? ''),
    );
    const title = sanitizeString(String(getField(r, 'title', 'Day Title (title)', 'Day Title') ?? ''), 160);
    if (!title || (!codeKey && !slugKey)) continue;

    const dayNum = Math.max(1, Number(parseNum(getField(r, 'day', 'Day Number (day)', 'Day'), 1)) || 1);
    const dayObj: ItineraryDay = {
      day: dayNum,
      title,
      description: sanitizeString(
        String(getField(r, 'description', 'Activity Description (description)', 'Activity Description') ?? ''),
        1200,
      ),
      destination: sanitizeString(String(getField(r, 'destination', 'Location (destination)', 'Location') ?? ''), 120) || undefined,
      startTime: sanitizeString(String(getField(r, 'startTime', 'Start Time (startTime)', 'Start Time') ?? ''), 40) || undefined,
      endTime: sanitizeString(String(getField(r, 'endTime', 'End Time (endTime)', 'End Time') ?? ''), 40) || undefined,
      transportation: sanitizeString(
        String(getField(r, 'transportation', 'Transportation (transportation)', 'Transportation') ?? ''),
        160,
      ) || undefined,
      meals: sanitizeString(String(getField(r, 'meals', 'Meals (meals)', 'Meals') ?? ''), 100) || undefined,
      accommodation: sanitizeString(
        String(getField(r, 'accommodation', 'Accommodation (accommodation)', 'Accommodation') ?? ''),
        120,
      ) || undefined,
      altitudeM: parseNum(getField(r, 'altitudeM', 'Altitude M (altitudeM)', 'Altitude')),
      walkingDuration: sanitizeString(
        String(getField(r, 'walkingDuration', 'Walking Duration (walkingDuration)') ?? ''),
        80,
      ) || undefined,
      approxDistance: sanitizeString(
        String(getField(r, 'approxDistance', 'Approx Distance (approxDistance)') ?? ''),
        80,
      ) || undefined,
      importantNotes: sanitizeString(
        String(getField(r, 'importantNotes', 'Important Notes (importantNotes)') ?? ''),
        300,
      ) || undefined,
    };

    const keys = [codeKey, slugKey].filter(Boolean);
    for (const k of keys) {
      const list = itineraryMap.get(k) ?? [];
      list.push(dayObj);
      itineraryMap.set(k, list);
    }
  }

  const seasonalMap = new Map<string, SeasonalPriceTier[]>();
  for (const r of seasonalRowsRaw) {
    const codeKey = String(getField(r, 'packageCode', 'Package ID (packageCode)', 'Package ID') ?? '')
      .trim()
      .toLowerCase();
    const slugKey = toSlug(
      String(getField(r, 'slug', 'Package Slug (slug)', 'Package Slug') ?? ''),
    );
    const season = sanitizeString(String(getField(r, 'season', 'Season (season)', 'Season') ?? ''), 100);
    const price = parseNum(getField(r, 'price', 'Price (price)', 'Price'));
    if (!season || price === undefined || (!codeKey && !slugKey)) continue;

    const currencyRaw = String(getField(r, 'currency', 'Currency (currency)', 'Currency') ?? 'NPR')
      .trim()
      .toUpperCase();
    const tier: SeasonalPriceTier = {
      season,
      months: sanitizeString(String(getField(r, 'months', 'Months (months)', 'Months') ?? ''), 100) || undefined,
      price: Math.max(0, price),
      currency: (VALID_CURRENCIES.includes(currencyRaw as CurrencyCode)
        ? currencyRaw
        : 'NPR') as CurrencyCode,
      note: sanitizeString(String(getField(r, 'note', 'Note (note)', 'Note') ?? ''), 200) || undefined,
    };
    for (const k of [codeKey, slugKey].filter(Boolean)) {
      const list = seasonalMap.get(k) ?? [];
      list.push(tier);
      seasonalMap.set(k, list);
    }
  }

  const virtualRegistry: Array<Pick<TravelPackage, 'id' | 'slug' | 'packageCode'>> = existingPackages.map(
    (p) => ({ id: p.id, slug: p.slug, packageCode: p.packageCode }),
  );

  const seenBatchCodes = new Set<string>();
  const seenBatchSlugs = new Set<string>();
  const parsedRows: ParsedPackageImportRow[] = [];

  pkgRowsRaw.forEach((rawRow, idx) => {
    const warnings: string[] = [];
    const errors: string[] = [];

    const title = sanitizeString(
      String(getField(rawRow, 'title', 'Package Name (title)', 'Package Name') ?? ''),
      150,
    );
    if (title.length < 3) {
      errors.push('Missing or invalid Package Name (min 3 chars)');
    }

    const rawCode = sanitizeString(
      String(getField(rawRow, 'packageCode', 'Package ID (packageCode)', 'Package ID') ?? ''),
      40,
    );
    const rawSlug = toSlug(
      String(getField(rawRow, 'slug', 'Package Slug (slug)', 'Slug') ?? ''),
    );

    const codeMatch = rawCode
      ? existingPackages.find(
          (p) => (p.packageCode || '').trim().toLowerCase() === rawCode.toLowerCase(),
        )
      : undefined;
    const slugMatch = rawSlug
      ? existingPackages.find((p) => p.slug.trim().toLowerCase() === rawSlug.toLowerCase())
      : undefined;

    if (codeMatch && slugMatch && codeMatch.id !== slugMatch.id) {
      errors.push(
        `Conflict: packageCode "${rawCode}" matches "${codeMatch.title}" (${codeMatch.id}) while slug "${rawSlug}" matches "${slugMatch.title}" (${slugMatch.id}). Resolve manually before importing.`,
      );
    }

    const existingMatch = codeMatch && slugMatch && codeMatch.id !== slugMatch.id
      ? undefined
      : codeMatch ?? slugMatch;

    const categoryRaw = String(getField(rawRow, 'category', 'Category (category)', 'Category') ?? 'tour')
      .trim()
      .toLowerCase() as PackageCategory;
    const category: PackageCategory = VALID_CATEGORIES.includes(categoryRaw) ? categoryRaw : 'tour';
    if (!VALID_CATEGORIES.includes(categoryRaw)) {
      warnings.push(`Unknown category "${categoryRaw}", defaulted to "tour".`);
    }

    const packageCode = (
      rawCode ||
      existingMatch?.packageCode ||
      generateUniquePackageCode(category, virtualRegistry, existingMatch?.id)
    ).toUpperCase();
    const slug = (
      rawSlug ||
      existingMatch?.slug ||
      generateUniquePackageSlug(title || 'package', virtualRegistry, existingMatch?.id)
    ).toLowerCase();

    if (seenBatchCodes.has(packageCode.toLowerCase())) {
      errors.push(`Duplicate packageCode "${packageCode}" appears more than once in this Excel file.`);
    } else {
      seenBatchCodes.add(packageCode.toLowerCase());
    }
    if (seenBatchSlugs.has(slug.toLowerCase())) {
      errors.push(`Duplicate slug "${slug}" appears more than once in this Excel file.`);
    } else {
      seenBatchSlugs.add(slug.toLowerCase());
    }

    if (!existingMatch) {
      virtualRegistry.push({ id: `import-${idx}`, slug, packageCode });
    }

    const diffRaw = String(
      getField(rawRow, 'difficulty', 'Difficulty Level (difficulty)', 'Difficulty') ?? 'Moderate',
    ).trim();
    const difficulty = VALID_DIFFICULTIES.find((d) => d.toLowerCase() === diffRaw.toLowerCase()) ?? 'Moderate';

    const currencyRaw = String(
      getField(rawRow, 'priceCurrency', 'Currency (priceCurrency)', 'Currency') ?? 'NPR',
    )
      .trim()
      .toUpperCase() as CurrencyCode;
    const priceCurrency: CurrencyCode = VALID_CURRENCIES.includes(currencyRaw) ? currencyRaw : 'NPR';

    const availRaw = String(
      getField(rawRow, 'availabilityStatus', 'Availability Status (availabilityStatus)', 'Availability') ??
        'on_request',
    )
      .trim()
      .toLowerCase() as AvailabilityStatus;
    const availabilityStatus: AvailabilityStatus = VALID_AVAILABILITY.includes(availRaw)
      ? availRaw
      : 'on_request';

    const tourTypeRaw = String(
      getField(rawRow, 'tourType', 'Tour Type (tourType)') ?? 'both',
    )
      .trim()
      .toLowerCase() as TourType;
    const tourType: TourType = VALID_TOUR_TYPES.includes(tourTypeRaw) ? tourTypeRaw : 'both';

    const statusRaw = String(getField(rawRow, 'status', 'Status (status)', 'Status') ?? 'draft')
      .trim()
      .toLowerCase() as PackageStatus;
    const requestedStatus: PackageStatus = VALID_STATUSES.includes(statusRaw) ? statusRaw : 'draft';

    const region = sanitizeString(
      String(getField(rawRow, 'region', 'Region (region)', 'Region') ?? existingMatch?.region ?? ''),
      100,
    );
    if (!region) {
      errors.push('Missing Region');
    }

    const durationDays = Math.max(
      1,
      Math.min(120, Math.round(parseNum(getField(rawRow, 'durationDays', 'Days (durationDays)', 'Days'), 1) || 1)),
    );
    const durationNights = Math.max(
      0,
      Math.min(
        120,
        Math.round(
          parseNum(
            getField(rawRow, 'durationNights', 'Nights (durationNights)', 'Nights'),
            Math.max(0, durationDays - 1),
          ) ?? 0,
        ),
      ),
    );

    const imageUrl = sanitizeString(
      String(
        getField(rawRow, 'imageUrl', 'Main Image URL (imageUrl)', 'Main Image URL') ??
          existingMatch?.imageUrl ??
          '',
      ),
      500,
    );
    if (!isSafeHttpOrRelativeUrl(imageUrl)) {
      errors.push('Unsafe Main Image URL');
    }

    const videoUrl = sanitizeString(
      String(getField(rawRow, 'videoUrl', 'Video URL (videoUrl)', 'Video URL') ?? ''),
      500,
    );
    const brochurePdfUrl = sanitizeString(
      String(getField(rawRow, 'brochurePdfUrl', 'Brochure PDF URL (brochurePdfUrl)', 'Brochure PDF') ?? ''),
      500,
    );
    if (videoUrl && !isSafeHttpOrRelativeUrl(videoUrl)) {
      warnings.push('Ignored unsafe Video URL.');
    }
    if (brochurePdfUrl && !isSafeHttpOrRelativeUrl(brochurePdfUrl)) {
      warnings.push('Ignored unsafe Brochure PDF URL.');
    }

    const itineraryMatched =
      itineraryMap.get(packageCode.toLowerCase()) ??
      itineraryMap.get(slug.toLowerCase()) ??
      existingMatch?.itinerary ??
      [];
    const itinerary = [...itineraryMatched]
      .sort((a, b) => a.day - b.day)
      .slice(0, 120)
      .map((d, i) => ({ ...d, day: d.day || i + 1 }));

    const seasonalPricing = (
      seasonalMap.get(packageCode.toLowerCase()) ??
      seasonalMap.get(slug.toLowerCase()) ??
      existingMatch?.seasonalPricing ??
      []
    ).slice(0, 12);

    const departureDates = splitList(
      getField(rawRow, 'departureDates', 'Departure Dates (departureDates)'),
      30,
      20,
    ).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

    const flags = statusToFlags(requestedStatus);

    const packageData: Omit<TravelPackage, 'id' | 'createdAt' | 'updatedAt'> = {
      packageCode,
      title,
      slug,
      category,
      tourCategory:
        sanitizeString(String(getField(rawRow, 'tourCategory', 'Tour Category (tourCategory)') ?? ''), 100) ||
        existingMatch?.tourCategory ||
        'nepal-holiday',
      subcategory: sanitizeString(
        String(getField(rawRow, 'subcategory', 'Subcategory (subcategory)') ?? ''),
        100,
      ),
      packageType: sanitizeString(
        String(getField(rawRow, 'packageType', 'Package Type (packageType)') ?? ''),
        80,
      ),
      trekkingRegionGroup: (sanitizeString(
        String(getField(rawRow, 'trekkingRegionGroup', 'Trekking Region Group (trekkingRegionGroup)') ?? ''),
        80,
      ) || undefined) as TravelPackage['trekkingRegionGroup'],
      country: sanitizeString(String(getField(rawRow, 'country', 'Country (country)') ?? 'Nepal'), 80) || 'Nepal',
      province: sanitizeString(String(getField(rawRow, 'province', 'Province (province)') ?? ''), 100),
      district: sanitizeString(String(getField(rawRow, 'district', 'District (district)') ?? ''), 100),
      region,
      destinationSlug: toSlug(
        String(getField(rawRow, 'destinationSlug', 'Primary Destination Slug (destinationSlug)') ?? ''),
      ),
      relatedDestinationSlugs: splitCsvOrPipe(
        getField(rawRow, 'relatedDestinationSlugs', 'Multiple Destination Slugs (relatedDestinationSlugs)'),
        20,
        100,
      ).map((s) => toSlug(s)).filter(Boolean),
      startPoint: sanitizeString(String(getField(rawRow, 'startPoint', 'Starting Point (startPoint)') ?? ''), 160),
      endPoint: sanitizeString(String(getField(rawRow, 'endPoint', 'Ending Point (endPoint)') ?? ''), 160),
      durationDays,
      durationNights,
      minGroupSize: Math.max(
        1,
        Math.round(parseNum(getField(rawRow, 'minGroupSize', 'Min Participants (minGroupSize)'), 1) || 1),
      ),
      maxGroupSize: Math.max(
        1,
        Math.round(parseNum(getField(rawRow, 'maxGroupSize', 'Max Participants (maxGroupSize)'), 12) || 12),
      ),
      groupSize: sanitizeString(String(getField(rawRow, 'groupSize', 'Group Size Label (groupSize)') ?? ''), 60),
      suitableTravelers: splitCsvOrPipe(
        getField(rawRow, 'suitableTravelers', 'Suitable Travelers (suitableTravelers)'),
        15,
        80,
      ),
      indicativePriceNpr: Math.max(
        0,
        Math.min(
          50000000,
          parseNum(getField(rawRow, 'indicativePriceNpr', 'Base Price (indicativePriceNpr)', 'Base Price'), 0) || 0,
        ),
      ),
      priceCurrency,
      priceVerified: parseBool(getField(rawRow, 'priceVerified', 'Price Verified (priceVerified)'), false),
      priceNote: sanitizeString(String(getField(rawRow, 'priceNote', 'Price Note (priceNote)') ?? ''), 200),
      ...(parseNum(getField(rawRow, 'childPrice', 'Child Price (childPrice)')) !== undefined
        ? { childPrice: Math.max(0, parseNum(getField(rawRow, 'childPrice', 'Child Price (childPrice)'))!) }
        : {}),
      ...(parseNum(getField(rawRow, 'singleSupplement', 'Single Supplement (singleSupplement)')) !== undefined
        ? {
            singleSupplement: Math.max(
              0,
              parseNum(getField(rawRow, 'singleSupplement', 'Single Supplement (singleSupplement)'))!,
            ),
          }
        : {}),
      ...(parseNum(getField(rawRow, 'discountPercent', 'Discount % (discountPercent)')) !== undefined
        ? {
            discountPercent: Math.max(
              0,
              Math.min(100, parseNum(getField(rawRow, 'discountPercent', 'Discount % (discountPercent)'))!),
            ),
          }
        : {}),
      discountNote: sanitizeString(String(getField(rawRow, 'discountNote', 'Discount Note (discountNote)') ?? ''), 200),
      ...(parseNum(getField(rawRow, 'advancePaymentPercent', 'Advance Payment % (advancePaymentPercent)')) !==
      undefined
        ? {
            advancePaymentPercent: Math.max(
              0,
              Math.min(
                100,
                parseNum(getField(rawRow, 'advancePaymentPercent', 'Advance Payment % (advancePaymentPercent)'))!,
              ),
            ),
          }
        : {}),
      advancePaymentNote: sanitizeString(
        String(getField(rawRow, 'advancePaymentNote', 'Advance Payment Note (advancePaymentNote)') ?? ''),
        200,
      ),
      seasonalPricing,
      shortDescription: sanitizeString(
        String(getField(rawRow, 'shortDescription', 'Short Description (shortDescription)') ?? ''),
        400,
      ),
      overview: sanitizeString(
        String(getField(rawRow, 'overview', 'Full Description (overview)') ?? ''),
        4000,
      ),
      highlights: splitList(getField(rawRow, 'highlights', 'Main Highlights (highlights)'), 25, 220),
      specialExperiences: splitList(
        getField(rawRow, 'specialExperiences', 'Special Experiences (specialExperiences)'),
        20,
        220,
      ),
      culturalActivities: splitList(
        getField(rawRow, 'culturalActivities', 'Cultural Activities (culturalActivities)'),
        20,
        220,
      ),
      adventureActivities: splitList(
        getField(rawRow, 'adventureActivities', 'Adventure Activities (adventureActivities)'),
        20,
        220,
      ),
      inclusions: splitList(getField(rawRow, 'inclusions', 'Included Services (inclusions)'), 35, 220),
      exclusions: splitList(getField(rawRow, 'exclusions', 'Excluded Services (exclusions)'), 35, 220),
      accommodation: sanitizeString(
        String(getField(rawRow, 'accommodation', 'Accommodation (accommodation)') ?? ''),
        300,
      ),
      transportation: sanitizeString(
        String(getField(rawRow, 'transportation', 'Transportation (transportation)') ?? ''),
        300,
      ),
      meals: sanitizeString(String(getField(rawRow, 'meals', 'Meals (meals)') ?? ''), 300),
      guideInfo: sanitizeString(String(getField(rawRow, 'guideInfo', 'Guide Info (guideInfo)') ?? ''), 600),
      porterInfo: sanitizeString(String(getField(rawRow, 'porterInfo', 'Porter Info (porterInfo)') ?? ''), 600),
      guidePorterInfo: sanitizeString(
        Array.from(
          new Set(
            [
              String(getField(rawRow, 'guideInfo', 'Guide Info (guideInfo)') ?? '').trim(),
              String(getField(rawRow, 'porterInfo', 'Porter Info (porterInfo)') ?? '').trim(),
            ].filter(Boolean),
          ),
        ).join(' '),
        1000,
      ),
      requiredPermits: splitList(getField(rawRow, 'requiredPermits', 'Permits (requiredPermits)'), 20, 220),
      entranceFees: sanitizeString(String(getField(rawRow, 'entranceFees', 'Entrance Fees (entranceFees)') ?? ''), 400),
      bestSeason: sanitizeString(String(getField(rawRow, 'bestSeason', 'Best Season (bestSeason)') ?? ''), 100),
      availableMonths: splitCsvOrPipe(
        getField(rawRow, 'availableMonths', 'Available Months (availableMonths)'),
        12,
        20,
      ),
      departureDates,
      activities: splitCsvOrPipe(getField(rawRow, 'activities', 'Activities (activities)'), 25, 100),
      optionalActivities: splitList(
        getField(rawRow, 'optionalActivities', 'Optional Activities (optionalActivities)'),
        25,
        160,
      ),
      addOnServices: parseAddOns(getField(rawRow, 'addOnServices', 'Add-on Services (addOnServices)')),
      additionalPackages: splitCsvOrPipe(
        getField(rawRow, 'additionalPackages', 'Additional Packages (additionalPackages)'),
        15,
        120,
      ),
      upgradeOptions: splitList(
        getField(rawRow, 'upgradeOptions', 'Upgrade Options (upgradeOptions)'),
        20,
        180,
      ),
      difficulty,
      fitnessLevel: sanitizeString(String(getField(rawRow, 'fitnessLevel', 'Fitness Level (fitnessLevel)') ?? ''), 120),
      ageRestrictions: sanitizeString(
        String(getField(rawRow, 'ageRestrictions', 'Age Restrictions (ageRestrictions)') ?? ''),
        200,
      ),
      requiredDocuments: splitList(
        getField(rawRow, 'requiredDocuments', 'Required Documents (requiredDocuments)'),
        20,
        160,
      ),
      physicalPreparation: sanitizeString(
        String(getField(rawRow, 'physicalPreparation', 'Physical Preparation (physicalPreparation)') ?? ''),
        1000,
      ),
      insuranceRequirements: sanitizeString(
        String(getField(rawRow, 'insuranceRequirements', 'Travel Insurance (insuranceRequirements)') ?? ''),
        1000,
      ),
      packingList: splitList(getField(rawRow, 'packingList', 'Equipment / Packing List (packingList)'), 35, 220),
      safetyInfo: sanitizeString(String(getField(rawRow, 'safetyInfo', 'Safety Info (safetyInfo)') ?? ''), 1200),
      altitudeAwareness: sanitizeString(
        String(getField(rawRow, 'altitudeAwareness', 'Altitude Awareness (altitudeAwareness)') ?? ''),
        1200,
      ),
      maxAltitudeM: Math.max(0, parseNum(getField(rawRow, 'maxAltitudeM', 'Max Altitude M (maxAltitudeM)'), 0) || 0),
      walkingHoursPerDay: sanitizeString(
        String(getField(rawRow, 'walkingHoursPerDay', 'Walking Hours/Day (walkingHoursPerDay)') ?? ''),
        100,
      ),
      totalDistanceKm: Math.max(
        0,
        parseNum(getField(rawRow, 'totalDistanceKm', 'Total Distance Km (totalDistanceKm)'), 0) || 0,
      ),
      weatherInfo: sanitizeString(String(getField(rawRow, 'weatherInfo', 'Weather Info (weatherInfo)') ?? ''), 1000),
      bookingDeadline: sanitizeString(
        String(getField(rawRow, 'bookingDeadline', 'Booking Deadline (bookingDeadline)') ?? ''),
        120,
      ),
      availabilityStatus,
      availabilityVerified: parseBool(
        getField(rawRow, 'availabilityVerified', 'Availability Verified (availabilityVerified)'),
        false,
      ),
      departureType: sanitizeString(
        String(getField(rawRow, 'departureType', 'Departure Type (departureType)') ?? ''),
        80,
      ),
      tourType,
      cancellationPolicy: sanitizeString(
        String(getField(rawRow, 'cancellationPolicy', 'Cancellation Policy (cancellationPolicy)') ?? ''),
        1500,
      ),
      refundPolicy: sanitizeString(
        String(getField(rawRow, 'refundPolicy', 'Refund Policy (refundPolicy)') ?? ''),
        1500,
      ),
      bookingConditions: sanitizeString(
        String(getField(rawRow, 'bookingConditions', 'Terms & Conditions (bookingConditions)') ?? ''),
        1500,
      ),
      imageUrl,
      galleryImages: splitList(
        getField(rawRow, 'galleryImages', 'Gallery Images (galleryImages)'),
        20,
        500,
      ).filter((u) => isSafeHttpOrRelativeUrl(u)),
      videoUrl: isSafeHttpOrRelativeUrl(videoUrl) ? videoUrl : '',
      brochurePdfUrl: isSafeHttpOrRelativeUrl(brochurePdfUrl) ? brochurePdfUrl : '',
      mapLocation: sanitizeString(String(getField(rawRow, 'mapLocation', 'Map Location (mapLocation)') ?? ''), 240),
      seoTitle: sanitizeString(String(getField(rawRow, 'seoTitle', 'SEO Title (seoTitle)') ?? ''), 160),
      seoDescription: sanitizeString(
        String(getField(rawRow, 'seoDescription', 'Meta Description (seoDescription)') ?? ''),
        320,
      ),
      seoKeywords: sanitizeString(
        String(getField(rawRow, 'seoKeywords', 'SEO Keywords (seoKeywords)') ?? ''),
        320,
      ),
      itinerary,
      featured: parseBool(getField(rawRow, 'featured', 'Featured (featured)'), false),
      ...flags,
      ...(existingMatch?.routePoints ? { routePoints: existingMatch.routePoints } : {}),
      ...(existingMatch?.faqs ? { faqs: existingMatch.faqs } : {}),
    };

    parsedRows.push({
      rowIndex: idx + 2,
      existingMatchId: existingMatch?.id,
      action: existingMatch ? 'update' : 'create',
      packageData,
      warnings,
      errors,
    });
  });

  const errorCount = parsedRows.filter((r) => r.errors.length > 0).length;
  return {
    rows: parsedRows,
    totalPackages: parsedRows.length,
    validCount: parsedRows.length - errorCount,
    errorCount,
  };
}
