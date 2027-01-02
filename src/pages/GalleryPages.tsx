import React, { useMemo, useState } from 'react';
import { Play, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePageSeo } from '../lib/seo';
import { SafeImage } from '../components/SafeImage';
import { GalleryItem } from '../types';

const ALL_TOKEN = '__ALL__';

export function PhotoGalleryPage() {
  const { galleryItems, settings, t } = useApp();
  const photos = useMemo(() => galleryItems.filter((g) => g.mediaType === 'photo' && !g.archived), [galleryItems]);
  const categories = useMemo(
    () => [ALL_TOKEN, ...Array.from(new Set(photos.map((p) => p.category)))],
    [photos],
  );
  const albums = useMemo(
    () => Array.from(new Set(photos.map((p) => p.album).filter((a): a is string => Boolean(a && a.trim())))),
    [photos],
  );
  const [selectedCat, setSelectedCat] = useState(ALL_TOKEN);
  const [selectedAlbum, setSelectedAlbum] = useState(ALL_TOKEN);
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);

  usePageSeo({
    title: t('meta.gallery.title'),
    description: t('meta.gallery.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: photos[0]?.mediaUrl || settings.seoDefaultImage,
  });

  const filtered = photos.filter((p) => {
    if (selectedCat !== ALL_TOKEN && p.category !== selectedCat) return false;
    if (selectedAlbum !== ALL_TOKEN && p.album !== selectedAlbum) return false;
    return true;
  });

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('gallery.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('gallery.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('gallery.subtitle')}</p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#1C201E]/12">
        <div className="flex flex-wrap gap-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCat(cat)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px cursor-pointer transition-colors ${
                selectedCat === cat
                  ? 'border-[#1A3C2F] text-[#1A3C2F]'
                  : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
              }`}
            >
              {cat === ALL_TOKEN ? t('gallery.allCategory') : cat}
            </button>
          ))}
        </div>
        {albums.length > 0 && (
          <label className="flex items-center gap-2 pb-2 text-xs text-[#5A625D]">
            <span>{t('gallery.albumLabel')}</span>
            <select
              value={selectedAlbum}
              onChange={(e) => setSelectedAlbum(e.target.value)}
              className="border border-[#1C201E]/20 bg-white px-2.5 py-1.5 text-xs text-[#1C201E]"
            >
              <option value={ALL_TOKEN}>{t('gallery.allAlbum')}</option>
              {albums.map((alb) => (
                <option key={alb} value={alb}>
                  {alb}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setLightbox(item)}
            className="group text-left bg-white border border-[#1C201E]/10 hover:border-[#1A3C2F]/35 transition-colors cursor-pointer"
          >
            <div className="aspect-[4/3] overflow-hidden bg-[#EAE4D9]">
              <SafeImage
                src={item.mediaUrl}
                alt={item.altText || item.title}
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
              />
            </div>
            <div className="p-5">
              <p className="text-xs text-[#5A625D] mb-1">
                {item.category} · {item.location}
              </p>
              <h2 className="font-display text-lg text-[#1C201E]">{item.title}</h2>
            </div>
          </button>
        ))}
      </div>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-[#122920]/90 flex items-center justify-center p-4 sm:p-8"
        >
          <div
            className="max-w-4xl w-full bg-white overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#1C201E] max-h-[70vh] flex items-center justify-center overflow-hidden">
              <SafeImage
                src={lightbox.mediaUrl}
                alt={lightbox.altText || lightbox.title}
                className="w-full max-h-[70vh] object-contain"
              />
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label={t('gallery.closePreview')}
                className="absolute top-3 right-3 p-2 bg-white text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-xs text-[#1E4D6B] mb-1">
                {lightbox.category} · {lightbox.location}
              </p>
              <h2 className="font-display text-2xl text-[#1A3C2F]">{lightbox.title}</h2>
              {lightbox.caption && (
                <p className="text-sm text-[#5A625D] mt-2 leading-relaxed">{lightbox.caption}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export function VideoGalleryPage() {
  const { galleryItems, settings, t } = useApp();
  const videos = useMemo(
    () => galleryItems.filter((g) => g.mediaType === 'video' && !g.archived),
    [galleryItems],
  );

  usePageSeo({
    title: t('meta.videos.title'),
    description: t('meta.videos.description'),
    brandName: settings.companyName,
    canonicalBase: settings.siteCanonicalUrl,
    image: settings.seoDefaultImage,
  });

  const isSafeEmbed = (url?: string) => {
    if (!url) return false;
    return url.startsWith('https://www.youtube.com/embed/') || url.startsWith('https://player.vimeo.com/video/');
  };

  return (
    <main className="max-w-7xl mx-auto px-6 sm:px-8 py-14 space-y-10">
      <div className="max-w-2xl">
        <p className="text-xs text-[#1E4D6B] font-medium mb-2">{t('videos.eyebrow')}</p>
        <h1 className="font-display text-4xl sm:text-5xl text-[#1A3C2F] tracking-tight mb-4">
          {t('videos.title')}
        </h1>
        <p className="text-base text-[#5A625D] leading-relaxed">{t('videos.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {videos.map((item) => (
          <article key={item.id} className="bg-white border border-[#1C201E]/10 overflow-hidden">
            {isSafeEmbed(item.videoEmbedUrl) ? (
              <div className="aspect-video bg-[#122920]">
                <iframe
                  title={item.title}
                  src={item.videoEmbedUrl}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="relative aspect-video bg-[#122920] overflow-hidden">
                <SafeImage
                  src={item.mediaUrl}
                  alt={item.altText || item.title}
                  className="w-full h-full object-cover opacity-70"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center p-6 bg-[#122920]/45">
                  <div className="w-12 h-12 rounded-full border border-white/60 flex items-center justify-center mb-3">
                    <Play className="w-5 h-5 fill-white/80 ml-0.5" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-medium text-[#F5F2EC]/90">{t('videos.placeholder')}</p>
                </div>
              </div>
            )}
            <div className="p-6">
              <p className="text-xs text-[#5A625D] mb-1">
                {item.category} · {item.location}
              </p>
              <h2 className="font-display text-2xl text-[#1C201E] mb-2">{item.title}</h2>
              {item.caption && <p className="text-sm text-[#5A625D] leading-relaxed">{item.caption}</p>}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
