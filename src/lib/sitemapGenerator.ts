import { AdventureActivity, BlogPost, Destination, ItineraryTemplate, TravelPackage } from '../types';

interface SitemapInput {
  baseUrl: string;
  destinations: Destination[];
  packages: TravelPackage[];
  adventureActivities: AdventureActivity[];
  itineraries: ItineraryTemplate[];
  blogPosts: BlogPost[];
}

export interface SitemapEntry {
  loc: string;
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeBase(url: string): string {
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/')) return clean;
  return typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
}

export function buildSitemapEntries({
  baseUrl,
  destinations,
  packages,
  adventureActivities,
  itineraries,
  blogPosts,
}: SitemapInput): SitemapEntry[] {
  const origin = normalizeBase(baseUrl);
  const seen = new Set<string>();
  const entries: SitemapEntry[] = [];

  const push = (path: string, priority: string, changefreq: 'daily' | 'weekly' | 'monthly') => {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const full = origin ? `${origin}${cleanPath === '/' && /^https?:\/\//i.test(origin) ? '/' : cleanPath === '/' ? '/' : cleanPath}` : cleanPath;
    if (seen.has(full)) return;
    seen.add(full);
    entries.push({ loc: full, priority, changefreq });
  };

  push('/', '1.0', 'weekly');
  push('/destinations', '0.9', 'weekly');
  push('/tour-packages', '0.9', 'weekly');
  push('/trekking', '0.9', 'weekly');
  push('/adventure', '0.8', 'weekly');
  push('/wildlife-safari', '0.8', 'weekly');
  push('/pilgrimage-tours', '0.8', 'weekly');
  push('/international-tours', '0.7', 'weekly');
  push('/custom-trip', '0.8', 'monthly');
  push('/booking', '0.8', 'monthly');
  push('/travel-guide', '0.8', 'monthly');
  push('/blog', '0.8', 'weekly');
  push('/gallery', '0.6', 'monthly');
  push('/videos', '0.6', 'monthly');
  push('/reviews', '0.6', 'weekly');
  push('/faqs', '0.7', 'monthly');
  push('/about', '0.6', 'monthly');
  push('/team', '0.5', 'monthly');
  push('/services', '0.6', 'monthly');
  push('/contact', '0.7', 'monthly');
  push('/privacy-policy', '0.3', 'monthly');
  push('/terms-and-conditions', '0.3', 'monthly');
  push('/cancellation-policy', '0.3', 'monthly');

  destinations
    .filter((d) => d.published && !d.archived && d.slug)
    .forEach((d) => push(`/destinations/${d.slug}`, '0.8', 'monthly'));

  packages
    .filter((p) => p.published && !p.archived && p.slug)
    .forEach((p) => {
      const route = p.category === 'trekking' ? `/trekking/${p.slug}` : `/tour-packages/${p.slug}`;
      push(route, '0.85', 'weekly');
    });

  adventureActivities
    .filter((a) => a.published && !a.archived && a.slug)
    .forEach((a) => push(`/adventure/${a.slug}`, '0.7', 'monthly'));

  itineraries
    .filter((it) => it.published && it.slug)
    .forEach((it) => push(`/itineraries/${it.slug}`, '0.65', 'monthly'));

  blogPosts
    .filter((b) => b.published && b.slug)
    .forEach((b) => push(`/blog/${b.slug}`, '0.75', 'monthly'));

  return entries;
}

export function generateSitemapXml(input: SitemapInput): { xml: string; count: number } {
  const entries = buildSitemapEntries(input);
  const lastmod = new Date().toISOString().slice(0, 10);
  const body = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`,
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  return { xml, count: entries.length };
}

export function generateRobotsTxt(baseUrl: string): string {
  const origin = normalizeBase(baseUrl);
  const sitemapPath = origin ? `${origin}/sitemap.xml` : '/sitemap.xml';
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /admin/\n\nSitemap: ${sitemapPath}\n`;
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
