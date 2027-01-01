import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Archive, Folder, Pencil, Plus, RotateCcw, Search, Trash2, Video, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { logAdminActivity } from '../lib/adminRbac';
import { isSafeHttpOrRelativeUrl, sanitizeString, toSafeVideoEmbedUrl } from '../lib/firestoreValidation';
import { ConfirmDialog } from './ConfirmDialog';
import { SafeImage } from './SafeImage';
import { GalleryItem } from '../types';

interface AdminGalleryTabProps {
  items: GalleryItem[];
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

interface GalleryFormState {
  title: string;
  mediaType: 'photo' | 'video';
  category: string;
  album: string;
  location: string;
  mediaUrl: string;
  videoEmbedUrl: string;
  altText: string;
  caption: string;
  archived: boolean;
}

const EMPTY_FORM: GalleryFormState = {
  title: '',
  mediaType: 'photo',
  category: 'Trekking',
  album: '',
  location: 'Nepal',
  mediaUrl: '',
  videoEmbedUrl: '',
  altText: '',
  caption: '',
  archived: false,
};

export function AdminGalleryTab({ items, refreshPublicContent, onFlash, onError }: AdminGalleryTabProps) {
  const { user, adminRole, t } = useApp();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'photo' | 'video'>('all');
  const [albumFilter, setAlbumFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<GalleryItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<GalleryFormState>(EMPTY_FORM);
  const [confirmDelete, setConfirmDelete] = useState<GalleryItem | null>(null);

  const albums = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((it) => {
      if (it.album && it.album.trim()) {
        const key = it.album.trim();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort(),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!showArchived && item.archived) return false;
      if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
      if (albumFilter !== 'all' && (item.album || '').trim() !== albumFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.album || ''} ${item.category} ${item.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, typeFilter, albumFilter, categoryFilter, showArchived]);

  const startNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const startEdit = (item: GalleryItem) => {
    setEditing(item);
    setForm({
      title: item.title,
      mediaType: item.mediaType,
      category: item.category,
      album: item.album || '',
      location: item.location,
      mediaUrl: item.mediaUrl || '',
      videoEmbedUrl: item.videoEmbedUrl || '',
      altText: item.altText || '',
      caption: item.caption || '',
      archived: Boolean(item.archived),
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.mediaUrl && !isSafeHttpOrRelativeUrl(form.mediaUrl)) {
      onError(t('admin.galleryCms.invalidUrl'));
      return;
    }
    let normalizedEmbed = '';
    if (form.mediaType === 'video' && form.videoEmbedUrl.trim()) {
      normalizedEmbed = toSafeVideoEmbedUrl(form.videoEmbedUrl);
      if (!normalizedEmbed) {
        onError(t('admin.galleryCms.invalidVideoUrl'));
        return;
      }
    }

    setBusy(true);
    try {
      const id = editing?.id || `gal-${Date.now()}`;
      const payload = {
        title: sanitizeString(form.title, 120),
        mediaType: form.mediaType,
        category: sanitizeString(form.category || 'Trekking', 60),
        album: sanitizeString(form.album, 80),
        location: sanitizeString(form.location || 'Nepal', 100),
        mediaUrl: sanitizeString(form.mediaUrl, 500),
        videoEmbedUrl: normalizedEmbed,
        caption: sanitizeString(form.caption, 300),
        altText: sanitizeString(form.altText || form.title, 200),
        archived: form.archived,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'galleryItems', id), payload);
      } else {
        await setDoc(doc(db, 'galleryItems', id), { ...payload, createdAt: serverTimestamp() });
      }

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: editing ? 'update' : 'create',
        module: 'gallery',
        targetId: id,
        targetLabel: payload.title,
        summary: `${editing ? 'Updated' : 'Added'} ${payload.mediaType} "${payload.title}"`,
      });

      setShowForm(false);
      setEditing(null);
      await refreshPublicContent();
      onFlash(t('admin.galleryCms.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.galleryAddFailed'));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async (item: GalleryItem) => {
    setBusy(true);
    try {
      const next = !item.archived;
      await updateDoc(doc(db, 'galleryItems', item.id), {
        archived: next,
        updatedAt: serverTimestamp(),
      });
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'archive',
        module: 'gallery',
        targetId: item.id,
        targetLabel: item.title,
        summary: `${next ? 'Archived' : 'Restored'} media "${item.title}"`,
      });
      await refreshPublicContent();
      onFlash(t('admin.galleryCms.archivedNotice'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'galleryItems', confirmDelete.id));
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'delete',
        module: 'gallery',
        targetId: confirmDelete.id,
        targetLabel: confirmDelete.title,
        summary: `Deleted media "${confirmDelete.title}"`,
      });
      setConfirmDelete(null);
      await refreshPublicContent();
      onFlash(t('admin.galleryCms.deleted'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.deleteFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.galleryCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.galleryCms.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {t('admin.galleryCms.addMedia')}
        </button>
      </div>

      {/* Albums Summary Strip */}
      <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4 space-y-2.5">
        <p className="text-xs font-medium text-[#1A3C2F] flex items-center gap-1.5">
          <Folder className="w-3.5 h-3.5" aria-hidden="true" />
          {t('admin.galleryCms.albumsHeading')}
        </p>
        {albums.length === 0 ? (
          <p className="text-xs text-[#5A625D]">{t('admin.galleryCms.noAlbums')}</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setAlbumFilter('all')}
              className={`text-xs pb-0.5 border-b cursor-pointer ${
                albumFilter === 'all' ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium' : 'border-transparent text-[#5A625D]'
              }`}
            >
              {t('admin.galleryCms.allAlbums')} ({items.length})
            </button>
            {albums.map(([name, count]) => (
              <button
                key={name}
                type="button"
                onClick={() => setAlbumFilter(name)}
                className={`text-xs pb-0.5 border-b cursor-pointer ${
                  albumFilter === name ? 'border-[#1A3C2F] text-[#1A3C2F] font-medium' : 'border-transparent text-[#5A625D]'
                }`}
              >
                {name} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
        <div className="relative">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.galleryCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'photo' | 'video')} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.galleryCms.allTypes')}</option>
          <option value="photo">{t('admin.galleryCms.photos')}</option>
          <option value="video">{t('admin.galleryCms.videos')}</option>
        </select>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.galleryCms.allCategories')}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs text-[#5A625D] cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          <span>{t('admin.galleryCms.showArchived')}</span>
        </label>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.galleryCms.empty')}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => (
            <article key={item.id} className={`bg-white border border-[#1C201E]/10 overflow-hidden ${item.archived ? 'opacity-65' : ''}`}>
              <div className="aspect-[16/10] bg-[#EAE4D9] relative overflow-hidden">
                <SafeImage src={item.mediaUrl} alt={item.altText || item.title} className="w-full h-full object-cover" />
                {item.mediaType === 'video' && (
                  <div className="absolute bottom-2 left-2 bg-[#122920]/85 text-white px-2 py-0.5 text-[11px] inline-flex items-center gap-1">
                    <Video className="w-3 h-3" aria-hidden="true" />
                    <span>{t('admin.gallery.video')}</span>
                  </div>
                )}
              </div>
              <div className="p-4 space-y-2">
                <div>
                  <p className="text-[11px] text-[#5A625D]">
                    {item.category} · {item.location}
                    {item.album ? ` · ${item.album}` : ''}
                    {item.archived ? ` · ${t('admin.galleryCms.archivedBadge')}` : ''}
                  </p>
                  <h3 className="font-medium text-sm text-[#1C201E] mt-0.5">{item.title}</h3>
                </div>
                <div className="flex items-center justify-end gap-1 pt-2 border-t border-[#1C201E]/8">
                  <button type="button" onClick={() => startEdit(item)} aria-label={t('admin.contentCms.edit')} className="p-1.5 text-[#1E4D6B] cursor-pointer">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleArchive(item)}
                    aria-label={item.archived ? t('admin.galleryCms.restore') : t('admin.galleryCms.archive')}
                    className="p-1.5 text-[#5A625D] cursor-pointer"
                  >
                    {item.archived ? <RotateCcw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(item)} aria-label={t('common.delete')} className="p-1.5 text-[#991B1B] cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-[#122920]/60 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white p-6 sm:p-8 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-3">
              <h3 className="font-display text-2xl text-[#1A3C2F]">
                {editing ? t('admin.galleryCms.editMedia') : t('admin.galleryCms.addMedia')}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-[#5A625D] cursor-pointer" aria-label={t('admin.galleryCms.cancel')}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.titleLabel')}</span>
                  <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.mediaTypeLabel')}</span>
                  <select value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value as 'photo' | 'video' })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm">
                    <option value="photo">{t('admin.gallery.photo')}</option>
                    <option value="video">{t('admin.gallery.video')}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.categoryLabel')}</span>
                  <input type="text" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.albumLabel')}</span>
                  <input type="text" placeholder={t('admin.galleryCms.albumPlaceholder')} value={form.album} onChange={(e) => setForm({ ...form, album: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.locationLabel')}</span>
                  <input type="text" required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.imageUrlLabel')}</span>
                <input type="text" value={form.mediaUrl} onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
              </label>

              {form.mediaType === 'video' && (
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.videoUrlLabel')}</span>
                  <input type="text" value={form.videoEmbedUrl} onChange={(e) => setForm({ ...form, videoEmbedUrl: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                  <span className="text-xs text-[#5A625D] mt-1 block">{t('admin.galleryCms.videoHint')}</span>
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.altTextLabel')}</span>
                <input type="text" value={form.altText} onChange={(e) => setForm({ ...form, altText: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.galleryCms.captionLabel')}</span>
                <textarea rows={2} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.archived} onChange={(e) => setForm({ ...form, archived: e.target.checked })} />
                <span>{t('admin.galleryCms.archivedLabel')}</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#1C201E]/12">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-[#1C201E]/20 cursor-pointer">
                  {t('admin.galleryCms.cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer">
                  {t('admin.galleryCms.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={t('admin.galleryCms.confirmDeleteTitle')}
        message={t('admin.galleryCms.confirmDeleteMsg', { title: confirmDelete?.title || '' })}
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
