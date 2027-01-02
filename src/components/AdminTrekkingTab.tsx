import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ArrowRight, Pencil, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { logAdminActivity } from '../lib/adminRbac';
import { db } from '../lib/firebase';
import { sanitizeString } from '../lib/firestoreValidation';
import { formatPackageDuration } from '../lib/masterDataRepository';
import { statusToFlags } from '../lib/packageHelpers';
import { DifficultyLevel, ItineraryTemplate, TravelPackage } from '../types';
import {
  AdminEmptyState,
  AdminFilterBar,
  AdminPagination,
  AdminSectionHeader,
  AdminStatCard,
  useAdminPagination,
} from './admin/AdminSharedPrimitives';

interface AdminTrekkingTabProps {
  packages: TravelPackage[];
  itineraries: ItineraryTemplate[];
  refreshPublicContent: () => Promise<void>;
  onOpenPackages: () => void;
  onOpenItineraries: () => void;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

const DIFFICULTIES: DifficultyLevel[] = ['Easy', 'Moderate', 'Challenging', 'Strenuous'];

export function AdminTrekkingTab({
  packages,
  itineraries,
  refreshPublicContent,
  onOpenPackages,
  onOpenItineraries,
  onFlash,
  onError,
}: AdminTrekkingTabProps) {
  const { user, adminRole, t } = useApp();
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState<TravelPackage | null>(null);
  const [form, setForm] = useState({
    difficulty: 'Moderate' as DifficultyLevel,
    maxAltitudeM: '',
    walkingHoursPerDay: '',
    durationDays: '1',
    startPoint: '',
    endPoint: '',
    requiredPermits: '',
    bestSeason: '',
    altitudeAwareness: '',
    published: true,
  });

  const treks = useMemo(
    () => packages.filter((p) => p.category === 'trekking' && !p.archived),
    [packages],
  );

  const regions = useMemo(
    () => Array.from(new Set(treks.map((p) => p.trekkingRegionGroup || p.region).filter(Boolean))).sort(),
    [treks],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return treks.filter((p) => {
      const reg = p.trekkingRegionGroup || p.region;
      if (regionFilter !== 'all' && reg !== regionFilter) return false;
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.packageCode ?? ''} ${reg} ${(p.requiredPermits || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [treks, search, regionFilter, difficultyFilter]);

  const pagination = useAdminPagination(filtered, 10);
  const hasFilters = search.trim() !== '' || regionFilter !== 'all' || difficultyFilter !== 'all';

  const maxPeak = useMemo(
    () => treks.reduce((acc, p) => Math.max(acc, p.maxAltitudeM || 0), 0),
    [treks],
  );
  const withPermits = treks.filter((p) => Array.isArray(p.requiredPermits) && p.requiredPermits.length > 0).length;

  const getLinkedItinerary = (pkg: TravelPackage) => {
    const linked = itineraries.find((it) => it.packageSlug === pkg.slug || it.packageId === pkg.id);
    if (linked) return linked.days.length;
    return pkg.itinerary?.length || 0;
  };

  const withItinerary = treks.filter((p) => getLinkedItinerary(p) > 0).length;

  const openEdit = (pkg: TravelPackage) => {
    setEditing(pkg);
    setForm({
      difficulty: pkg.difficulty === 'Not Applicable' ? 'Moderate' : pkg.difficulty,
      maxAltitudeM: pkg.maxAltitudeM ? String(pkg.maxAltitudeM) : '',
      walkingHoursPerDay: pkg.walkingHoursPerDay || '',
      durationDays: String(pkg.durationDays || 1),
      startPoint: pkg.startPoint || '',
      endPoint: pkg.endPoint || '',
      requiredPermits: (pkg.requiredPermits || []).join('\n'),
      bestSeason: pkg.bestSeason || '',
      altitudeAwareness: pkg.altitudeAwareness || '',
      published: pkg.published,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const rawDays = Number(form.durationDays);
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 60) {
      return onError('Duration must be between 1 and 60 days.');
    }
    const rawAlt = form.maxAltitudeM.trim() === '' ? 0 : Number(form.maxAltitudeM);
    if (!Number.isFinite(rawAlt) || rawAlt < 0 || rawAlt > 9000) {
      return onError('Maximum altitude must be between 0 and 9,000 meters.');
    }

    setBusy(true);
    try {
      const permits = form.requiredPermits
        .split('\n')
        .map((line) => sanitizeString(line, 120))
        .filter(Boolean)
        .slice(0, 15);

      const safeDays = Math.round(rawDays);

      await updateDoc(doc(db, 'packages', editing.id), {
        difficulty: form.difficulty,
        maxAltitudeM: Math.round(rawAlt),
        walkingHoursPerDay: sanitizeString(form.walkingHoursPerDay, 100),
        durationDays: safeDays,
        durationNights: Math.max(0, safeDays - 1),
        startPoint: sanitizeString(form.startPoint, 160),
        endPoint: sanitizeString(form.endPoint, 160),
        requiredPermits: permits,
        bestSeason: sanitizeString(form.bestSeason, 100),
        altitudeAwareness: sanitizeString(form.altitudeAwareness, 1200),
        ...statusToFlags(form.published ? 'published' : 'draft'),
        updatedAt: serverTimestamp(),
      });

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'update',
        module: 'trekking',
        targetId: editing.id,
        targetLabel: editing.title,
        summary: `Updated trekking specifications for "${editing.title}"`,
      });

      setEditing(null);
      await refreshPublicContent();
      onFlash(t('admin.trekkingCms.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.trekkingCms.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminSectionHeader
        title={t('admin.trekkingCms.title')}
        subtitle={t('admin.trekkingCms.subtitle')}
        actions={
          <>
            <button
              type="button"
              onClick={onOpenItineraries}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1C201E]/20 bg-white hover:bg-[#F5F2EC] cursor-pointer"
            >
              {t('admin.trekkingCms.viewItinerary')}
            </button>
            <button
              type="button"
              onClick={onOpenPackages}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
            >
              <span>{t('admin.trekkingCms.openFullEditor')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminStatCard label={t('admin.trekkingCms.statsRoutes')} value={treks.length} accentClass="text-[#1A3C2F]" />
        <AdminStatCard
          label={t('admin.trekkingCms.statsMaxAlt')}
          value={maxPeak > 0 ? `${maxPeak.toLocaleString()} m` : '—'}
          accentClass="text-[#1E4D6B]"
        />
        <AdminStatCard label={t('admin.trekkingCms.statsPermits')} value={withPermits} accentClass="text-[#1A3C2F]" />
        <AdminStatCard label={t('admin.trekkingCms.statsItineraries')} value={withItinerary} accentClass="text-[#1A3C2F]" />
      </div>

      {/* Filters */}
      <AdminFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          pagination.resetPage();
        }}
        searchPlaceholder={t('admin.trekkingCms.searchPlaceholder')}
        hasActiveFilters={hasFilters}
        onReset={() => {
          setSearch('');
          setRegionFilter('all');
          setDifficultyFilter('all');
          pagination.resetPage();
        }}
      >
        <select
          value={regionFilter}
          onChange={(e) => {
            setRegionFilter(e.target.value);
            pagination.resetPage();
          }}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.trekkingCms.allRegions')}</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select
          value={difficultyFilter}
          onChange={(e) => {
            setDifficultyFilter(e.target.value);
            pagination.resetPage();
          }}
          className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
        >
          <option value="all">{t('admin.trekkingCms.allDifficulties')}</option>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </AdminFilterBar>

      {/* Table */}
      {filtered.length === 0 ? (
        <AdminEmptyState
          title={t('admin.trekkingCms.noResults')}
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRegionFilter('all');
                  setDifficultyFilter('all');
                  pagination.resetPage();
                }}
                className="px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer"
              >
                Reset Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colRoute')}</th>
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colRegion')}</th>
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colDifficulty')}</th>
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colMaxAlt')}</th>
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colPermits')}</th>
                  <th className="py-3 px-4 font-medium">{t('admin.trekkingCms.colItinerary')}</th>
                  <th className="py-3 px-4 font-medium text-right">{t('admin.trekkingCms.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C201E]/8">
                {pagination.pagedItems.map((pkg) => {
                  const days = getLinkedItinerary(pkg);
                  return (
                    <tr key={pkg.id} className="hover:bg-[#F5F2EC]/40">
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#1C201E]">{pkg.title}</p>
                        <p className="text-xs text-[#5A625D] tabular-nums">
                          {formatPackageDuration(pkg)}
                          {pkg.packageCode && (
                            <span className="ml-1.5 font-mono text-[10px] text-[#1E4D6B]">
                              · {pkg.packageCode}
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5A625D]">{pkg.trekkingRegionGroup || pkg.region}</td>
                      <td className="py-3 px-4 text-xs font-medium text-[#1E4D6B]">{pkg.difficulty}</td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[#1C201E]">
                        {pkg.maxAltitudeM ? `${pkg.maxAltitudeM.toLocaleString()} m` : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5A625D] max-w-[14rem] truncate">
                        {pkg.requiredPermits && pkg.requiredPermits.length > 0
                          ? pkg.requiredPermits.join(', ')
                          : t('admin.trekkingCms.noPermits')}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5A625D] tabular-nums">
                        {days > 0 ? t('admin.trekkingCms.daysCount', { count: days }) : t('admin.trekkingCms.noItinerary')}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(pkg)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1E4D6B] hover:text-[#1A3C2F] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('admin.trekkingCms.editQuick')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            from={pagination.from}
            to={pagination.to}
            totalItems={pagination.totalItems}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-[#122920]/60 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white p-6 sm:p-8 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-3">
              <div>
                <p className="text-xs text-[#1E4D6B] font-medium">{editing.title}</p>
                <h3 className="font-display text-2xl text-[#1A3C2F]">{t('admin.trekkingCms.modalTitle')}</h3>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-[#5A625D] cursor-pointer" aria-label={t('admin.trekkingCms.cancel')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.difficultyLabel')}</span>
                  <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as DifficultyLevel })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm">
                    {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.maxAltitudeLabel')}</span>
                  <input type="number" min={0} max={9000} value={form.maxAltitudeM} onChange={(e) => setForm({ ...form, maxAltitudeM: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.durationDaysLabel')}</span>
                  <input type="number" min={1} max={60} value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.walkingHoursLabel')}</span>
                  <input type="text" value={form.walkingHoursPerDay} onChange={(e) => setForm({ ...form, walkingHoursPerDay: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.startPointLabel')}</span>
                  <input type="text" value={form.startPoint} onChange={(e) => setForm({ ...form, startPoint: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.endPointLabel')}</span>
                  <input type="text" value={form.endPoint} onChange={(e) => setForm({ ...form, endPoint: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.bestSeasonLabel')}</span>
                  <input type="text" value={form.bestSeason} onChange={(e) => setForm({ ...form, bestSeason: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.permitsLabel')}</span>
                <textarea rows={4} value={form.requiredPermits} onChange={(e) => setForm({ ...form, requiredPermits: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.trekkingCms.altitudeAwarenessLabel')}</span>
                <textarea rows={3} value={form.altitudeAwareness} onChange={(e) => setForm({ ...form, altitudeAwareness: e.target.value })} className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
                <span>{t('admin.trekkingCms.publishedLabel')}</span>
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-[#1C201E]/12">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm border border-[#1C201E]/20 cursor-pointer">
                  {t('admin.trekkingCms.cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white disabled:opacity-50 cursor-pointer">
                  {t('admin.trekkingCms.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
