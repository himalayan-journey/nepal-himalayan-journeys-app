import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Eye, EyeOff, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { logAdminActivity } from '../lib/adminRbac';
import { isSafeHttpOrRelativeUrl, sanitizeString, toSlug } from '../lib/firestoreValidation';
import { ConfirmDialog } from './ConfirmDialog';
import { SafeImage } from './SafeImage';
import { BlogPost } from '../types';

interface AdminBlogTabProps {
  posts: BlogPost[];
  refreshPublicContent: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const PAGE_SIZE = 10;

interface BlogFormState {
  title: string;
  slug: string;
  category: string;
  author: string;
  readTimeMin: string;
  publishedDate: string;
  imageUrl: string;
  excerpt: string;
  content: string;
  tags: string;
  relatedPackageSlugs: string;
  relatedDestinationSlugs: string;
  seoTitle: string;
  seoDescription: string;
  published: boolean;
}

const EMPTY_FORM: BlogFormState = {
  title: '',
  slug: '',
  category: 'Planning',
  author: '',
  readTimeMin: '5',
  publishedDate: new Date().toISOString().slice(0, 10),
  imageUrl: '',
  excerpt: '',
  content: '',
  tags: '',
  relatedPackageSlugs: '',
  relatedDestinationSlugs: '',
  seoTitle: '',
  seoDescription: '',
  published: true,
};

export function AdminBlogTab({ posts, refreshPublicContent, onFlash, onError }: AdminBlogTabProps) {
  const { user, adminRole, t } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<BlogPost | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<BlogFormState>(EMPTY_FORM);
  const [confirmDelete, setConfirmDelete] = useState<BlogPost | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(posts.map((p) => p.category).filter(Boolean))).sort(),
    [posts],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter === 'published' && !p.published) return false;
      if (statusFilter === 'draft' && p.published) return false;
      if (q) {
        const hay = `${p.title} ${p.author || ''} ${p.category} ${(p.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, search, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const startNew = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      author: user?.displayName || t('admin.blog.defaultAuthor'),
      publishedDate: new Date().toISOString().slice(0, 10),
    });
    setShowForm(true);
  };

  const startEdit = (post: BlogPost) => {
    setEditing(post);
    setForm({
      title: post.title,
      slug: post.slug,
      category: post.category,
      author: post.author || '',
      readTimeMin: String(post.readTimeMin ?? 4),
      publishedDate: post.publishedDate || new Date().toISOString().slice(0, 10),
      imageUrl: post.imageUrl || '',
      excerpt: post.excerpt,
      content: post.content,
      tags: (post.tags || []).join(', '),
      relatedPackageSlugs: (post.relatedPackageSlugs || []).join(', '),
      relatedDestinationSlugs: (post.relatedDestinationSlugs || []).join(', '),
      seoTitle: post.seoTitle || '',
      seoDescription: post.seoDescription || '',
      published: post.published,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = toSlug(form.slug || form.title);
    if (slug.length < 2) {
      onError(t('admin.blogCms.invalidSlug'));
      return;
    }
    if (form.imageUrl && !isSafeHttpOrRelativeUrl(form.imageUrl)) {
      onError(t('admin.blogCms.invalidUrl'));
      return;
    }
    setBusy(true);
    try {
      const id = editing?.id || `blog-${Date.now()}`;
      const tags = form.tags
        .split(',')
        .map((x) => sanitizeString(x, 40))
        .filter(Boolean)
        .slice(0, 12);
      const relatedPackageSlugs = form.relatedPackageSlugs
        .split(',')
        .map((x) => toSlug(x))
        .filter(Boolean)
        .slice(0, 12);
      const relatedDestinationSlugs = form.relatedDestinationSlugs
        .split(',')
        .map((x) => toSlug(x))
        .filter(Boolean)
        .slice(0, 12);

      const payload = {
        slug,
        title: sanitizeString(form.title, 160),
        category: sanitizeString(form.category || 'Planning', 80),
        author: sanitizeString(form.author || user?.displayName || t('admin.blog.defaultAuthor'), 100),
        readTimeMin: Math.max(1, Math.min(60, Number(form.readTimeMin) || 4)),
        publishedDate: sanitizeString(form.publishedDate, 40),
        imageUrl: sanitizeString(form.imageUrl, 500),
        excerpt: sanitizeString(form.excerpt, 400),
        content: sanitizeString(form.content, 12000),
        tags,
        relatedPackageSlugs,
        relatedDestinationSlugs,
        seoTitle: sanitizeString(form.seoTitle, 160),
        seoDescription: sanitizeString(form.seoDescription, 320),
        published: form.published,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'blogPosts', id), payload);
      } else {
        await setDoc(doc(db, 'blogPosts', id), { ...payload, createdAt: serverTimestamp() });
      }

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: editing ? 'update' : 'create',
        module: 'blog',
        targetId: id,
        targetLabel: payload.title,
        summary: `${editing ? 'Updated' : 'Created'} blog article "${payload.title}"`,
      });

      setShowForm(false);
      setEditing(null);
      await refreshPublicContent();
      onFlash(t('admin.blogCms.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.blogAddFailed'));
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (post: BlogPost) => {
    setBusy(true);
    try {
      const next = !post.published;
      await updateDoc(doc(db, 'blogPosts', post.id), {
        published: next,
        updatedAt: serverTimestamp(),
      });
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: next ? 'publish' : 'unpublish',
        module: 'blog',
        targetId: post.id,
        targetLabel: post.title,
        summary: `${next ? 'Published' : 'Unpublished'} blog article "${post.title}"`,
      });
      await refreshPublicContent();
      onFlash(t('admin.blogCms.statusUpdated'));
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
      await deleteDoc(doc(db, 'blogPosts', confirmDelete.id));
      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'delete',
        module: 'blog',
        targetId: confirmDelete.id,
        targetLabel: confirmDelete.title,
        summary: `Deleted blog article "${confirmDelete.title}"`,
      });
      setConfirmDelete(null);
      await refreshPublicContent();
      onFlash(t('admin.blogCms.deleted'));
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
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.blogCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.blogCms.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {t('admin.blogCms.newArticle')}
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('admin.blogCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.blogCms.allCategories')}</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'published' | 'draft');
            setPage(1);
          }}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.blogCms.allStatuses')}</option>
          <option value="published">{t('admin.blogCms.published')}</option>
          <option value="draft">{t('admin.blogCms.draft')}</option>
        </select>
      </div>

      {/* Table */}
      {pageItems.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.blogCms.empty')}
        </p>
      ) : (
        <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                <th className="py-3 px-4 font-medium">{t('admin.blogCms.colTitle')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.blogCms.colCategory')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.blogCms.colDate')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.blogCms.colStatus')}</th>
                <th className="py-3 px-4 font-medium text-right">{t('admin.blogCms.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C201E]/8">
              {pageItems.map((post) => (
                <tr key={post.id} className="hover:bg-[#F5F2EC]/40">
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#1C201E]">{post.title}</p>
                    <p className="text-xs text-[#5A625D]">{post.author || t('admin.blog.defaultAuthor')} · /{post.slug}</p>
                  </td>
                  <td className="py-3 px-4 text-[#5A625D]">{post.category}</td>
                  <td className="py-3 px-4 text-xs text-[#5A625D] tabular-nums whitespace-nowrap">
                    {post.publishedDate || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                    <span className={post.published ? 'text-[#1A3C2F]' : 'text-[#B45309]'}>
                      {post.published ? t('admin.blogCms.published') : t('admin.blogCms.draft')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => togglePublish(post)}
                      title={post.published ? t('admin.blogCms.draft') : t('admin.blogCms.published')}
                      className="p-1.5 text-[#5A625D] hover:text-[#1A3C2F] cursor-pointer"
                    >
                      {post.published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(post)}
                      aria-label={t('admin.contentCms.edit')}
                      className="p-1.5 text-[#1E4D6B] hover:text-[#1A3C2F] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(post)}
                      aria-label={t('common.delete')}
                      className="p-1.5 text-[#991B1B] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#5A625D]">
          <span>{t('admin.blogCms.pageInfo', { page: safePage, total: totalPages })}</span>
          <div className="flex gap-2">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer">
              {t('admin.blogCms.prev')}
            </button>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer">
              {t('admin.blogCms.next')}
            </button>
          </div>
        </div>
      )}

      {/* Modal Form */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-[#122920]/60 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white p-6 sm:p-8 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-3">
              <h3 className="font-display text-2xl text-[#1A3C2F]">
                {editing ? t('admin.blogCms.editArticle') : t('admin.blogCms.newArticle')}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 text-[#5A625D] cursor-pointer" aria-label={t('admin.blogCms.cancel')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.titleLabel')}</span>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value, slug: editing ? form.slug : toSlug(e.target.value) })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.slugLabel')}</span>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: toSlug(e.target.value) })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.categoryLabel')}</span>
                  <input
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.authorLabel')}</span>
                  <input
                    type="text"
                    value={form.author}
                    onChange={(e) => setForm({ ...form, author: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.dateLabel')}</span>
                  <input
                    type="date"
                    value={form.publishedDate}
                    onChange={(e) => setForm({ ...form, publishedDate: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.readTimeLabel')}</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={form.readTimeMin}
                    onChange={(e) => setForm({ ...form, readTimeMin: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.blogCms.imageUrlLabel')}</span>
                <input
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
                <span className="text-xs text-[#5A625D] mt-1 block">{t('admin.blogCms.imageHint')}</span>
              </label>

              {form.imageUrl && isSafeHttpOrRelativeUrl(form.imageUrl) && (
                <div className="aspect-[16/7] bg-[#F5F2EC] overflow-hidden max-w-sm">
                  <SafeImage src={form.imageUrl} alt={form.title} className="w-full h-full object-cover" />
                </div>
              )}

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.blogCms.excerptLabel')}</span>
                <textarea
                  rows={2}
                  required
                  value={form.excerpt}
                  onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.blogCms.contentLabel')}</span>
                <textarea
                  rows={8}
                  required
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#1C201E]/10">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.tagsLabel')}</span>
                  <input
                    type="text"
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.relatedPackagesLabel')}</span>
                  <input
                    type="text"
                    value={form.relatedPackageSlugs}
                    onChange={(e) => setForm({ ...form, relatedPackageSlugs: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono"
                  />
                  <span className="text-[11px] text-[#5A625D] mt-1 block">{t('admin.blogCms.relatedPackagesHint')}</span>
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.relatedDestinationsLabel')}</span>
                  <input
                    type="text"
                    value={form.relatedDestinationSlugs}
                    onChange={(e) => setForm({ ...form, relatedDestinationSlugs: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono"
                  />
                  <span className="text-[11px] text-[#5A625D] mt-1 block">{t('admin.blogCms.relatedDestinationsHint')}</span>
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.seoTitleLabel')}</span>
                  <input
                    type="text"
                    value={form.seoTitle}
                    onChange={(e) => setForm({ ...form, seoTitle: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.blogCms.seoDescLabel')}</span>
                  <input
                    type="text"
                    value={form.seoDescription}
                    onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
                    className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm text-[#1C201E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.published}
                  onChange={(e) => setForm({ ...form, published: e.target.checked })}
                />
                <span>{t('admin.blogCms.publishToggle')}</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#1C201E]/12">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-[#1C201E]/20 cursor-pointer">
                  {t('admin.blogCms.cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer">
                  {t('admin.blogCms.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={t('admin.blogCms.confirmDeleteTitle')}
        message={t('admin.blogCms.confirmDeleteMsg', { title: confirmDelete?.title || '' })}
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
