import { useEffect } from 'react';
import { resolveAssetUrl } from './firestoreValidation';
import { BlogPost } from '../types';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface SeoOptions {
  title: string;
  description: string;
  brandName?: string;
  image?: string;
  type?: 'website' | 'article';
  keywords?: string;
  noIndex?: boolean;
  canonicalBase?: string;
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

function toAbsoluteUrl(url: string, origin: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  const resolved = resolveAssetUrl(url);
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith('/')) return `${origin}${resolved}`;
  return `${origin}/${resolved}`;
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
        entry.item = `${origin}${item.to.startsWith('/') ? item.to : `/${item.to}`}`;
      }
      return entry;
    }),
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
    image: post.imageUrl ? toAbsoluteUrl(post.imageUrl, origin) : undefined,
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
  type = 'website',
  keywords,
  noIndex = false,
  canonicalBase,
  jsonLd,
}: SeoOptions) {
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const cleanBrand = brandName || 'Nepal Himalayan Journeys';
    const fullTitle = title.includes(cleanBrand) ? title : `${title} – ${cleanBrand}`;
    document.title = fullTitle;

    const cleanOrigin = (canonicalBase || window.location.origin).replace(/\/+$/, '');
    const canonicalHref = `${cleanOrigin}${window.location.pathname}`;

    upsertMeta('meta[name="description"]', 'name', 'description', description);
    upsertMeta('meta[name="robots"]', 'name', 'robots', noIndex ? 'noindex,nofollow' : 'index,follow');

    if (keywords) {
      upsertMeta('meta[name="keywords"]', 'name', 'keywords', keywords);
    }

    upsertMeta('meta[property="og:type"]', 'property', 'og:type', type);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', cleanBrand);

    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', fullTitle);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);

    if (image) {
      const absImage = toAbsoluteUrl(image, cleanOrigin);
      upsertMeta('meta[property="og:image"]', 'property', 'og:image', absImage);
      upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', absImage);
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
  }, [title, description, brandName, image, type, keywords, noIndex, canonicalBase, serializedJsonLd]);
}
