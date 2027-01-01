import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { TRAVEL_GUIDE_SECTIONS } from '../data/catalog';
import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  usePageSeo,
} from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SafeImage } from '../components/SafeImage';
import { SocialShareBar } from '../components/SocialShareBar';

export function TravelGuidePage() {
  const { settings, t } = useApp();
  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.travelGuide') },
    ],
    [t],
  );

  usePageSeo({
    title: t('meta.travelGuide.title'),
    description: t('meta.travelGuide.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
    jsonLd: origin ? buildBreadcrumbJsonLd(crumbs, origin) : undefined,
  });

  return (
    <main className="max-w-5xl mx-auto px-6 sm:px-8 py-14 space-y-12">
      <Breadcrumbs items={crumbs} />

      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('guide.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('guide.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('guide.subtitle')}</p>
      </div>

      <div className="space-y-8">
        {TRAVEL_GUIDE_SECTIONS.map((section, idx) => (
          <section key={section.id} className="bg-[#F5F2EC] border border-[#1C201E]/8 p-8 space-y-4">
            <span className="text-xs text-[#1E4D6B] font-medium tabular-nums">0{idx + 1}.</span>
            <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">{section.title}</h2>
            <p className="text-sm sm:text-base text-[#1C201E]/88 leading-relaxed">{section.summary}</p>
            <ul className="space-y-2.5 pt-2">
              {section.points.map((pt) => (
                <li key={pt} className="flex items-start gap-3 text-sm text-[#1C201E]">
                  <Check className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap gap-4 pt-4">
        <Link
          to="/faqs"
          className="px-5 py-3 text-sm font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] text-center"
        >
          {t('guide.readFaqs')}
        </Link>
        <Link
          to="/custom-trip"
          className="px-5 py-3 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] text-center"
        >
          {t('guide.askPlanners')}
        </Link>
      </div>
    </main>
  );
}

export function BlogListPage() {
  const { blogPosts, settings, t } = useApp();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.blog') },
    ],
    [t],
  );

  usePageSeo({
    title: t('meta.blog.title'),
    description: t('meta.blog.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
    jsonLd: origin ? buildBreadcrumbJsonLd(crumbs, origin) : undefined,
  });

  const categories = useMemo(
    () => Array.from(new Set(blogPosts.map((p) => p.category).filter(Boolean))).sort(),
    [blogPosts],
  );

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return blogPosts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (q) {
        const hay = `${p.title} ${p.excerpt} ${p.category} ${(p.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [blogPosts, search, selectedCategory]);

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <Breadcrumbs items={crumbs} />

      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('blog.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('blog.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('blog.subtitle')}</p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('blog.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2.5 text-sm"
          />
        </div>
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="border border-[#1C201E]/20 bg-white px-3 py-2.5 text-sm"
        >
          <option value="all">{t('blog.allCategories')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {filteredPosts.length === 0 ? (
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-10 text-center space-y-3">
          <p className="text-sm text-[#5A625D]">{t('blog.emptyFiltered')}</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedCategory('all');
            }}
            className="px-4 py-2 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] cursor-pointer"
          >
            {t('blog.resetFilters')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {filteredPosts.map((post) => (
            <article key={post.id} className="bg-white border border-[#1C201E]/10 flex flex-col">
              <Link to={`/blog/${post.slug}`} className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
                <SafeImage
                  src={post.imageUrl}
                  alt={post.title}
                  fallbackLabel={post.title}
                  className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                />
              </Link>
              <div className="p-6 flex flex-col flex-1">
                <p className="text-xs text-[#5A625D] mb-2 tabular-nums">
                  {post.category} · {t('common.minRead', { count: post.readTimeMin ?? 4 })}
                </p>
                <h2 className="font-display text-2xl text-[#1C201E] leading-snug mb-2">
                  <Link to={`/blog/${post.slug}`} className="hover:text-[#1A3C2F]">
                    {post.title}
                  </Link>
                </h2>
                <p className="text-sm text-[#5A625D] leading-relaxed mb-4 flex-1">{post.excerpt}</p>
                <Link
                  to={`/blog/${post.slug}`}
                  className="text-sm font-medium text-[#1E4D6B] hover:text-[#1A3C2F]"
                >
                  {t('blog.readFull')}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

export function BlogDetailPage() {
  const { slug } = useParams();
  const { blogPosts, packages, destinations, settings, t } = useApp();
  const post = blogPosts.find((p) => p.slug === slug);

  const origin = (settings.siteCanonicalUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  const canonicalUrl = post ? `${origin}/blog/${post.slug}` : `${origin}/blog`;

  const crumbs = useMemo(
    () => [
      { label: t('breadcrumbs.home'), to: '/' },
      { label: t('breadcrumbs.blog'), to: '/blog' },
      ...(post ? [{ label: post.title }] : []),
    ],
    [post, t],
  );

  const jsonLd = useMemo(() => {
    if (!post || !origin) return undefined;
    return [
      buildBlogPostingJsonLd(post, settings.companyName, origin, canonicalUrl),
      buildBreadcrumbJsonLd(crumbs, origin),
    ];
  }, [post, settings.companyName, origin, canonicalUrl, crumbs]);

  usePageSeo({
    title: post ? (post.seoTitle || post.title) : t('meta.blogNotFound.title'),
    description: post ? (post.seoDescription || post.excerpt) : t('meta.blogNotFound.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: post?.imageUrl || settings.seoDefaultImage,
    type: post ? 'article' : 'website',
    keywords: post?.tags?.join(', '),
    jsonLd,
  });

  const relatedPackages = useMemo(() => {
    if (!post?.relatedPackageSlugs?.length) return [];
    const set = new Set(post.relatedPackageSlugs);
    return packages.filter((p) => set.has(p.slug));
  }, [post, packages]);

  const relatedDestinations = useMemo(() => {
    if (!post?.relatedDestinationSlugs?.length) return [];
    const set = new Set(post.relatedDestinationSlugs);
    return destinations.filter((d) => set.has(d.slug));
  }, [post, destinations]);

  if (!post) {
    return (
      <main className="max-w-3xl mx-auto px-6 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-[#1A3C2F]">{t('blog.notFound')}</h1>
        <Link to="/blog" className="text-sm text-[#1E4D6B] underline underline-offset-4">
          {t('blog.backToBlog')}
        </Link>
      </main>
    );
  }

  const paragraphs = post.content.split('\n\n').filter(Boolean);

  return (
    <main className="max-w-4xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div className="space-y-4">
        <Breadcrumbs items={crumbs} />
        <Link to="/blog" className="inline-flex items-center gap-1.5 text-xs text-[#5A625D] hover:text-[#1A3C2F]">
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {t('blog.backShort')}
        </Link>
      </div>

      <header className="space-y-4">
        <p className="text-xs text-[#1E4D6B] font-medium tabular-nums">
          {post.category} · {t('common.minRead', { count: post.readTimeMin ?? 4 })} ·{' '}
          {post.author ?? t('blog.defaultAuthor')}
          {post.publishedDate ? ` · ${t('blog.publishedPrefix')} ${post.publishedDate}` : ''}
        </p>
        <h1 className="font-display text-3xl sm:text-5xl text-[#1A3C2F] leading-tight tracking-tight">
          {post.title}
        </h1>
        <p className="text-lg text-[#5A625D] leading-relaxed">{post.excerpt}</p>
        <SocialShareBar title={post.title} url={canonicalUrl} />
      </header>

      <div className="aspect-[16/10] bg-[#EAE4D9] overflow-hidden">
        <SafeImage
          src={post.imageUrl}
          alt={post.title}
          loading="eager"
          fetchPriority="high"
          className="w-full h-full object-cover"
        />
      </div>

      <article className="max-w-3xl space-y-5 text-base text-[#1C201E]/90 leading-relaxed">
        {paragraphs.map((para, i) => {
          const boldMatch = para.match(/^\*\*(.+?)\*\*\s*(.*)$/);
          if (boldMatch) {
            return (
              <p key={i}>
                <strong className="font-semibold text-[#1A3C2F]">{boldMatch[1]} </strong>
                {boldMatch[2]}
              </p>
            );
          }
          return <p key={i}>{para}</p>;
        })}
      </article>

      {post.tags && post.tags.length > 0 && (
        <div className="pt-4 border-t border-[#1C201E]/10 text-xs text-[#5A625D]">
          <span className="font-semibold text-[#1C201E] mr-2">{t('blog.tagsLabel')}:</span>
          <span>{post.tags.join(' · ')}</span>
        </div>
      )}

      {relatedPackages.length > 0 && (
        <section className="pt-8 border-t border-[#1C201E]/10 space-y-5">
          <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">
            {t('blog.relatedPackages')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {relatedPackages.map((pkg) => {
              const href = pkg.category === 'trekking' ? `/trekking/${pkg.slug}` : `/tour-packages/${pkg.slug}`;
              return (
                <Link
                  key={pkg.id}
                  to={href}
                  className="bg-[#F5F2EC] border border-[#1C201E]/10 p-5 flex flex-col justify-between gap-3 hover:border-[#1A3C2F] transition-colors"
                >
                  <div>
                    <p className="text-xs text-[#1E4D6B] tabular-nums mb-1">{pkg.durationDays} days · {pkg.region}</p>
                    <h3 className="font-display text-lg text-[#1C201E] leading-snug">{pkg.title}</h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1A3C2F]">
                    {t('common.viewDetails')}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {relatedDestinations.length > 0 && (
        <section className="pt-8 border-t border-[#1C201E]/10 space-y-5">
          <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">
            {t('blog.relatedDestinations')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {relatedDestinations.map((dest) => (
              <Link
                key={dest.id}
                to={`/destinations/${dest.slug}`}
                className="group bg-white border border-[#1C201E]/10 overflow-hidden hover:border-[#1A3C2F] transition-colors"
              >
                <div className="aspect-[16/10] bg-[#EAE4D9] overflow-hidden">
                  <SafeImage
                    src={dest.imageUrl}
                    alt={`${dest.name} — ${dest.region}`}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
                <div className="p-4">
                  <h3 className="font-display text-lg text-[#1C201E]">{dest.name}</h3>
                  <p className="text-xs text-[#5A625D]">{dest.region}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="bg-[#122920] text-[#F5F2EC] p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <h2 className="font-display text-2xl text-white">{t('blog.planTripCtaTitle')}</h2>
          <p className="text-sm text-[#F5F2EC]/80 leading-relaxed">{t('blog.planTripCtaBody')}</p>
        </div>
        <Link
          to="/custom-trip"
          className="px-6 py-3 text-sm font-medium bg-white text-[#1A3C2F] hover:bg-[#F5F2EC] whitespace-nowrap text-center shrink-0"
        >
          {t('blog.planTripCtaBtn')}
        </Link>
      </section>
    </main>
  );
}
