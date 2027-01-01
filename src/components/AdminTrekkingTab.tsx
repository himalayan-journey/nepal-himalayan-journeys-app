import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ArrowRight, Pencil, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { logAdminActivity } from '../lib/adminRbac';
import { db } from '../lib/firebase';
import { sanitizeString } from '../lib/firestoreValidation';
import { DifficultyLevel, ItineraryTemplate, TravelPackage } from '../types';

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
        const hay = `${p.title} ${reg} ${(p.requiredPermits || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [treks, search, regionFilter, difficultyFilter]);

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
    setBusy(true);
    try {
      const permits = form.requiredPermits
        .split('\n')
        .map((line) => sanitizeString(line, 120))
        .filter(Boolean)
        .slice(0, 15);

      await updateDoc(doc(db, 'packages', editing.id), {
        difficulty: form.difficulty,
        maxAltitudeM: form.maxAltitudeM ? Number(form.maxAltitudeM) : 0,
        walkingHoursPerDay: sanitizeString(form.walkingHoursPerDay, 100),
        durationDays: Math.max(1, Math.min(60, Number(form.durationDays) || 1)),
        startPoint: sanitizeString(form.startPoint, 160),
        endPoint: sanitizeString(form.endPoint, 160),
        requiredPermits: permits,
        bestSeason: sanitizeString(form.bestSeason, 100),
        altitudeAwareness: sanitizeString(form.altitudeAwareness, 1200),
        published: form.published,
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.trekkingCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.trekkingCms.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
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
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.trekkingCms.statsRoutes')}</p>
          <p className="font-display text-2xl text-[#1A3C2F] tabular-nums mt-1">{treks.length}</p>
        </div>
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.trekkingCms.statsMaxAlt')}</p>
          <p className="font-display text-2xl text-[#1E4D6B] tabular-nums mt-1">
            {maxPeak > 0 ? `${maxPeak.toLocaleString()} m` : '—'}
          </p>
        </div>
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.trekkingCms.statsPermits')}</p>
          <p className="font-display text-2xl text-[#1A3C2F] tabular-nums mt-1">{withPermits}</p>
        </div>
        <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4">
          <p className="text-xs text-[#5A625D]">{t('admin.trekkingCms.statsItineraries')}</p>
          <p className="font-display text-2xl text-[#1A3C2F] tabular-nums mt-1">{withItinerary}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.trekkingCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.trekkingCms.allRegions')}</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.trekkingCms.allDifficulties')}</option>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.trekkingCms.noResults')}
        </p>
      ) : (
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
              {filtered.map((pkg) => {
                const days = getLinkedItinerary(pkg);
                return (
                  <tr key={pkg.id} className="hover:bg-[#F5F2EC]/40">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1C201E]">{pkg.title}</p>
                      <p className="text-xs text-[#5A625D] tabular-nums">{t('admin.trekkingCms.daysCount', { count: pkg.durationDays })}</p>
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
