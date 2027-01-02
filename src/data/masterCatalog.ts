import {
  AdventureActivity,
  BlogPost,
  Destination,
  FaqItem,
  GalleryItem,
  ItineraryTemplate,
  PackageCategoryRecord,
  SiteSettings,
  TeamMember,
  TravelPackage,
} from '../types';
import {
  DEFAULT_BLOG_POSTS,
  DEFAULT_FAQS,
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TEAM,
  IMAGES,
} from './catalog';
import {
  ALL_DESTINATION_ACTIVITIES,
  COMPLETE_DESTINATIONS_DIRECTORY,
  REGION_GROUPS,
} from './destinationsDirectory';
import { DEFAULT_PACKAGE_CATEGORIES } from './packageCategories';
import { COMPLETE_PACKAGES_CATALOG } from './packagesCatalog';
import { TREKKING_REGION_GROUPS } from './trekkingCatalog';
import { DEFAULT_ADVENTURE_ACTIVITIES } from './adventureActivities';
import { DEFAULT_ITINERARIES } from './itinerariesCatalog';
import {
  createMasterDataRepository,
  deduplicateBySlug,
  MasterDataRepository,
  MasterDataSnapshot,
  normalizePackageRecord,
} from '../lib/masterDataRepository';

/**
 * Single Source of Truth version marker for the Nepal Himalayan Journeys
 * Master Data Architecture (Phase 2).
 */
export const MASTER_DATA_VERSION = '2.0.0';

export {
  IMAGES,
  REGION_GROUPS,
  ALL_DESTINATION_ACTIVITIES,
  TREKKING_REGION_GROUPS,
};

export const MASTER_SITE_SETTINGS: SiteSettings = DEFAULT_SITE_SETTINGS;

export const MASTER_PACKAGES: TravelPackage[] = deduplicateBySlug(
  COMPLETE_PACKAGES_CATALOG.map((pkg, _idx, list) => normalizePackageRecord(pkg, list)),
);

export const MASTER_DESTINATIONS: Destination[] = deduplicateBySlug(
  COMPLETE_DESTINATIONS_DIRECTORY,
);

export const MASTER_ACTIVITIES: AdventureActivity[] = DEFAULT_ADVENTURE_ACTIVITIES;

export const MASTER_CATEGORIES: PackageCategoryRecord[] = DEFAULT_PACKAGE_CATEGORIES;

export const MASTER_ITINERARIES: ItineraryTemplate[] = DEFAULT_ITINERARIES;

export const MASTER_BLOG_POSTS: BlogPost[] = DEFAULT_BLOG_POSTS;

export const MASTER_GALLERY_ITEMS: GalleryItem[] = DEFAULT_GALLERY_ITEMS;

export const MASTER_FAQS: FaqItem[] = DEFAULT_FAQS;

export const MASTER_TEAM: TeamMember[] = DEFAULT_TEAM;

export const BASELINE_MASTER_SNAPSHOT: MasterDataSnapshot = {
  version: MASTER_DATA_VERSION,
  source: 'baseline',
  packages: MASTER_PACKAGES,
  destinations: MASTER_DESTINATIONS,
  activities: MASTER_ACTIVITIES,
  categories: MASTER_CATEGORIES,
  itineraries: MASTER_ITINERARIES,
  blogPosts: MASTER_BLOG_POSTS,
  galleryItems: MASTER_GALLERY_ITEMS,
  faqs: MASTER_FAQS,
  teamMembers: MASTER_TEAM,
  settings: MASTER_SITE_SETTINGS,
};

export const BASELINE_MASTER_REPOSITORY: MasterDataRepository =
  createMasterDataRepository(BASELINE_MASTER_SNAPSHOT);
