import { useEffect } from 'react';
import { resolveAssetUrl } from './firestoreValidation';
import { getOgLocale } from './i18n';
import {
  BlogPost,
  Destination,
  LanguageCode,
  SiteSettings,
  TravelPackage,
} from '../types';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface SeoOptions {
  title: string;
  description: string;
  brandName?: string;
  image?: string;
  imageAlt?: string;
  type?: 'website' | 'article';
  keywords?: string;
  noIndex?: boolean;
  canonicalBase?: string;
  locale?: LanguageCode;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function upsertMeta(selector: string, attribute: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attribute, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

function removeMeta(selector: string) {
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el) el.remove();
}

export function resolveCanonicalOrigin(canonicalBase?: string): string {
  const raw = (canonicalBase || (typeof window !== 'undefined' ? window.location.origin : '')).trim();
  return raw.replace(/\/+$/, '');
}

/**
 * Joins an origin/base URL (which may include a deployment subpath such as
 * `/nepal-himalayan-journeys-app`) with a router or window pathname without
 * duplicating the subpath.
 */
export function buildCanonicalUrl(canonicalBase?: string, rawPathname?: string): string {
  const cleanBase = resolveCanonicalOrigin(canonicalBase);
  const pathInput =
    rawPathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  let cleanPath = pathInput.startsWith('/') ? pathInput : `/${pathInput}`;

  const viteBase =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL
      ? (import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL.replace(/\/+$/, '')
      : '';

  if (cleanBase) {
    try {
      const parsed = new URL(cleanBase);
      const basePath = parsed.pathname.replace(/\/+$/, '');
      if (basePath && (cleanPath === basePath || cleanPath.startsWith(`${basePath}/`))) {
        cleanPath = cleanPath.slice(basePath.length) || '/';
      } else if (
        !basePath &&
        viteBase &&
        viteBase !== '/' &&
        (cleanPath === viteBase || cleanPath.startsWith(`${viteBase}/`))
      ) {
        // Keep subpath when canonicalBase is origin-only and current host mounts at viteBase
      }
    } catch {
      // Relative canonicalBase fallback
    }
  }

  return `${cleanBase}${cleanPath === '/' && cleanBase ? '' : cleanPath}`;
}

export function toAbsoluteSeoUrl(url: string, origin: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  const resolved = resolveAssetUrl(url);
  if (/^https?:\/\//i.test(resolved)) return resolved;
  return buildCanonicalUrl(origin, resolved);
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[], origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => {
      const entry: Record<string, unknown> = {
        '@type': 'ListItem',
        position: idx + 1,
        name: item.label,
      };
      if (item.to) {
        entry.item = buildCanonicalUrl(origin, item.to);
      }
      return entry;
    }),
  };
}

export function buildWebSiteJsonLd(settings: SiteSettings, origin: string): Record<string, unknown> {
  const siteUrl = buildCanonicalUrl(origin, '/');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: settings.companyName,
    url: siteUrl,
    description: settings.seoDefaultDescription || settings.tagline,
    inLanguage: 'en',
  };
}

export function buildTravelAgencyJsonLd(settings: SiteSettings, origin: string): Record<string, unknown> {
  const siteUrl = buildCanonicalUrl(origin, '/');
  const sameAs = [
    settings.socialInstagram,
    settings.socialFacebook,
    settings.socialYoutube,
    settings.socialLinkedin,
    settings.socialTiktok,
    settings.socialTripadvisor,
  ].filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u.trim())));

  return {
    '@context': 'https://schema.org',
    '@type': 'TravelAgency',
    name: settings.companyName,
    description: settings.tagline,
    url: siteUrl,
    image: settings.seoDefaultImage ? toAbsoluteSeoUrl(settings.seoDefaultImage, origin) : undefined,
    email: settings.email || undefined,
    telephone: settings.phone || undefined,
    areaServed: 'Nepal',
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  };
}

export function buildTouristTripJsonLd(
  pkg: TravelPackage,
  brandName: string,
  origin: string,
  canonicalUrl: string,
): Record<string, unknown> {
  const images = [pkg.imageUrl, ...(pkg.galleryImages ?? [])]
    .filter((img): img is string => Boolean(img))
    .map((img) => toAbsoluteSeoUrl(img, origin))
    .filter(Boolean);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: pkg.title,
    description: pkg.seoDescription || pkg.shortDescription || pkg.overview,
    url: canonicalUrl,
    identifier: pkg.packageCode || pkg.id,
    touristType: pkg.suitableTravelers && pkg.suitableTravelers.length > 0 ? pkg.suitableTravelers : undefined,
    image: images.length > 0 ? images : undefined,
    provider: {
      '@type': 'TravelAgency',
      name: brandName,
      url: buildCanonicalUrl(origin, '/'),
    },
  };

  if (pkg.itinerary && pkg.itinerary.length > 0) {
    schema.itinerary = {
      '@type': 'ItemList',
      numberOfItems: pkg.itinerary.length,
      itemListElement: pkg.itinerary.slice(0, 30).map((day, idx) => ({
        '@type': 'ListItem',
        position: day.day || idx + 1,
        name: day.title,
        description: day.description || undefined,
      })),
    };
  }

  // Only emit Offer structured data when pricing is administrator-verified and positive
  if (pkg.priceVerified && pkg.indicativePriceNpr > 0) {
    schema.offers = {
      '@type': 'Offer',
      price: pkg.indicativePriceNpr,
      priceCurrency: pkg.priceCurrency || 'NPR',
      availability:
        pkg.availabilityStatus === 'sold_out'
          ? 'https://schema.org/SoldOut'
          : 'https://schema.org/InStock',
      url: canonicalUrl,
    };
  }

  return schema;
}

export function buildTouristDestinationJsonLd(
  dest: Destination,
  origin: string,
  canonicalUrl: string,
): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TouristDestination',
    name: dest.name,
    description: dest.seoDescription || dest.summary || dest.description,
    url: canonicalUrl,
    image: dest.imageUrl ? toAbsoluteSeoUrl(dest.imageUrl, origin) : undefined,
    touristType: dest.popularActivities && dest.popularActivities.length > 0 ? dest.popularActivities : undefined,
  };

  if (typeof dest.lat === 'number' && typeof dest.lng === 'number') {
    schema.geo = {
      '@type': 'GeoCoordinates',
      latitude: dest.lat,
      longitude: dest.lng,
      elevation: dest.elevationM !== undefined ? `${dest.elevationM} m` : undefined,
    };
  }

  return schema;
}

export function buildFaqPageJsonLd(
  items: Array<{ question: string; answer: string }>,
): Record<string, unknown> | undefined {
  const valid = items.filter((f) => f.question.trim() && f.answer.trim());
  if (valid.length === 0) return undefined;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: valid.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer,
      },
    })),
  };
}

export function buildBlogPostingJsonLd(
  post: BlogPost,
  brandName: string,
  origin: string,
  canonicalUrl: string,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    image: post.imageUrl ? toAbsoluteSeoUrl(post.imageUrl, origin) : undefined,
    datePublished: post.publishedDate || undefined,
    dateModified: post.publishedDate || undefined,
    author: {
      '@type': 'Organization',
      name: post.author || brandName,
    },
    publisher: {
      '@type': 'Organization',
      name: brandName,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
    keywords: post.tags && post.tags.length > 0 ? post.tags.join(', ') : undefined,
  };
}

const JSON_LD_SCRIPT_ID = 'nhj-page-jsonld';

export function usePageSeo({
  title,
  description,
  brandName = 'Nepal Himalayan Journeys',
  image,
  imageAlt,
  type = 'website',
  keywords,
  noIndex = false,
  canonicalBase,
  locale,
  jsonLd,
}: SeoOptions) {
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const cleanBrand = brandName || 'Nepal Himalayan Journeys';
    const fullTitle = title.includes(cleanBrand) ? title : `${title} – ${cleanBrand}`;
    document.title = fullTitle;

    const cleanOrigin = resolveCanonicalOrigin(canonicalBase);
    const canonicalHref = buildCanonicalUrl(canonicalBase);
    const docLang = (locale || (document.documentElement.lang as LanguageCode) || 'en') as LanguageCode;

    upsertMeta('meta[name="description"]', 'name', 'description', description);
    upsertMeta('meta[name="robots"]', 'name', 'robots', noIndex ? 'noindex,nofollow' : 'index,follow');

    if (keywords && keywords.trim()) {
      upsertMeta('meta[name="keywords"]', 'name', 'keywords', keywords.trim());
    } else {
      removeMeta('meta[name="keywords"]');
    }

    upsertMeta('meta[property="og:type"]', 'property', 'og:type', type);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', cleanBrand);
    upsertMeta('meta[property="og:locale"]', 'property', 'og:locale', getOgLocale(docLang));

    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', fullTitle);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);

    if (image) {
      const absImage = toAbsoluteSeoUrl(image, cleanOrigin);
      upsertMeta('meta[property="og:image"]', 'property', 'og:image', absImage);
      upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', absImage);
      if (imageAlt || title) {
        upsertMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', imageAlt || title);
      }
    }

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    let script = document.getElementById(JSON_LD_SCRIPT_ID) as HTMLScriptElement | null;
    if (serializedJsonLd) {
      if (!script) {
        script = document.createElement('script');
        script.id = JSON_LD_SCRIPT_ID;
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.textContent = serializedJsonLd;
    } else if (script) {
      script.remove();
    }

    return () => {
      const stale = document.getElementById(JSON_LD_SCRIPT_ID);
      if (stale) stale.remove();
    };
  }, [title, description, brandName, image, imageAlt, type, keywords, noIndex, canonicalBase, locale, serializedJsonLd]);
}
