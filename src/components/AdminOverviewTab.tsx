import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getStatusAccentClass, normalizeBookingStatus } from '../lib/bookingUtils';
import { canAccessAdminModule } from '../lib/adminRbac';
import {
  findPackageDuplicatesAndConflicts,
  validateMasterCatalog,
} from '../lib/masterDataRepository';
import { AdminStatCard, toAdminDate } from './admin/AdminSharedPrimitives';
import {
  AdminModule,
  AdminRole,
  AdventureActivity,
  BlogPost,
  CustomerRecord,
  Destination,
  GalleryItem,
  InquiryRecord,
  ItineraryTemplate,
  ReviewRecord,
  TravelPackage,
} from '../types';

interface AdminOverviewTabProps {
  packages: TravelPackage[];
  destinations: Destination[];
  itineraries: ItineraryTemplate[];
  adventureActivities: AdventureActivity[];
  blogPosts: BlogPost[];
  galleryItems: GalleryItem[];
  inquiries: InquiryRecord[];
  customers: CustomerRecord[];
  reviews: ReviewRecord[];
  adminRole: AdminRole | null;
  assignedModules: AdminModule[];
  onNavigate: (mod: AdminModule) => void;
}

export function AdminOverviewTab({
  packages,
  destinations,
  itineraries,
  adventureActivities,
  blogPosts,
  galleryItems,
  inquiries,
  customers,
  reviews,
  adminRole,
  assignedModules,
  onNavigate,
}: AdminOverviewTabProps) {
  const { masterData, t } = useApp();

  const dataHealth = useMemo(() => {
    const issues = validateMasterCatalog(masterData);
    const duplicates = findPackageDuplicatesAndConflicts(packages);
    const errors = issues.filter((i) => i.severity === 'error').length;
    const unverifiedPrices = issues.filter((i) => i.field === 'priceVerified').length;
    const itineraryGaps = issues.filter((i) => i.field === 'itinerary').length;
    const duplicateCount = duplicates.length;
    return {
      totalIssues: issues.length,
      errors,
      unverifiedPrices,
      itineraryGaps,
      duplicateCount,
      duplicates,
    };
  }, [masterData, packages]);

  const metrics = useMemo(() => {
    const activePackages = packages.filter((p) => !p.archived);
    const tourPackages = activePackages.filter((p) => p.category !== 'trekking').length;
    const trekkingPackages = activePackages.filter((p) => p.category === 'trekking').length;
    const activeDestinations = destinations.filter((d) => !d.archived).length;

    let pending = 0;
    let quoted = 0;
    let confirmed = 0;
    let completed = 0;
    let cancelled = 0;

    const customerEmails = new Set<string>();
    customers.forEach((c) => customerEmails.add(c.email.trim().toLowerCase()));

    inquiries.forEach((inq) => {
      if (inq.email) customerEmails.add(inq.email.trim().toLowerCase());
      const st = normalizeBookingStatus(inq.status);
      if (st === 'new_inquiry' || st === 'under_review' || st === 'payment_pending') pending += 1;
      else if (st === 'quotation_sent' || st === 'awaiting_confirmation') quoted += 1;
      else if (st === 'confirmed' || st === 'partially_paid' || st === 'fully_paid') confirmed += 1;
      else if (st === 'completed') completed += 1;
      else if (st === 'cancelled') cancelled += 1;
    });

    return {
      tourPackages,
      trekkingPackages,
      activeDestinations,
      totalInquiries: inquiries.length,
      pendingInquiries: pending + quoted,
      pipelinePending: pending,
      pipelineQuoted: quoted,
      confirmedBookings: confirmed,
      completedTrips: completed,
      cancelledBookings: cancelled,
      registeredCustomers: customerEmails.size,
      pendingReviews: reviews.filter((r) => r.status === 'pending').length,
    };
  }, [packages, destinations, inquiries, customers, reviews]);

  const pipelineBars = useMemo(() => {
    const rows = [
      { key: 'pending', label: t('admin.overviewCms.statusPending'), value: metrics.pipelinePending, color: 'bg-[#1E4D6B]' },
      { key: 'quoted', label: t('admin.overviewCms.statusQuoted'), value: metrics.pipelineQuoted, color: 'bg-[#B45309]' },
      { key: 'confirmed', label: t('admin.overviewCms.statusConfirmed'), value: metrics.confirmedBookings, color: 'bg-[#1A3C2F]' },
      { key: 'completed', label: t('admin.overviewCms.statusCompleted'), value: metrics.completedTrips, color: 'bg-[#15803D]' },
      { key: 'cancelled', label: t('admin.overviewCms.statusCancelled'), value: metrics.cancelledBookings, color: 'bg-[#991B1B]' },
    ];
    const max = Math.max(1, ...rows.map((r) => r.value));
    return rows.map((r) => ({ ...r, pct: Math.round((r.value / max) * 100) }));
  }, [metrics, t]);

  const catalogBars = useMemo(() => {
    const rows = [
      { key: 'tours', label: t('admin.overviewCms.totalTourPackages'), value: metrics.tourPackages, color: 'bg-[#1A3C2F]' },
      { key: 'trek', label: t('admin.overviewCms.totalTrekkingPackages'), value: metrics.trekkingPackages, color: 'bg-[#1E4D6B]' },
      { key: 'dest', label: t('admin.overviewCms.totalDestinations'), value: metrics.activeDestinations, color: 'bg-[#4B5563]' },
      { key: 'itin', label: t('admin.tabs.itineraries'), value: itineraries.length, color: 'bg-[#0F766E]' },
      { key: 'act', label: t('admin.tabs.activities'), value: adventureActivities.filter((a) => !a.archived).length, color: 'bg-[#B45309]' },
      { key: 'blog', label: t('admin.tabs.blog'), value: blogPosts.length, color: 'bg-[#6D28D9]' },
      { key: 'gal', label: t('admin.tabs.gallery'), value: galleryItems.filter((g) => !g.archived).length, color: 'bg-[#0369A1]' },
    ];
    const max = Math.max(1, ...rows.map((r) => r.value));
    return rows.map((r) => ({ ...r, pct: Math.round((r.value / max) * 100) }));
  }, [metrics, itineraries.length, adventureActivities, blogPosts.length, galleryItems, t]);

  const monthlySeries = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; label: string; count: number }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short' });
      buckets.push({ key, label, count: 0 });
    }
    inquiries.forEach((inq) => {
      const d = toAdminDate(inq.createdAt) ?? (inq.travelDate ? toAdminDate(inq.travelDate) : null);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const target = buckets.find((b) => b.key === key);
      if (target) target.count += 1;
    });
    const max = Math.max(1, ...buckets.map((b) => b.count));
    return { buckets, max, hasAny: buckets.some((b) => b.count > 0) };
  }, [inquiries]);

  const recentInquiries = useMemo(() => {
    return [...inquiries]
      .sort((a, b) => {
        const ta = toAdminDate(a.createdAt)?.getTime() ?? 0;
        const tb = toAdminDate(b.createdAt)?.getTime() ?? 0;
        return tb - ta;
      })
      .slice(0, 8);
  }, [inquiries]);

  const kpiCards = [
    { label: t('admin.overviewCms.totalTourPackages'), value: metrics.tourPackages, accent: 'text-[#1A3C2F]' },
    { label: t('admin.overviewCms.totalTrekkingPackages'), value: metrics.trekkingPackages, accent: 'text-[#1E4D6B]' },
    { label: t('admin.overviewCms.totalDestinations'), value: metrics.activeDestinations, accent: 'text-[#1A3C2F]' },
    { label: t('admin.overviewCms.totalInquiries'), value: metrics.totalInquiries, accent: 'text-[#1A3C2F]' },
    { label: t('admin.overviewCms.pendingInquiries'), value: metrics.pendingInquiries, accent: 'text-[#B45309]' },
    { label: t('admin.overviewCms.confirmedBookings'), value: metrics.confirmedBookings, accent: 'text-[#1A3C2F]' },
    { label: t('admin.overviewCms.completedTrips'), value: metrics.completedTrips, accent: 'text-[#15803D]' },
    { label: t('admin.overviewCms.registeredCustomers'), value: metrics.registeredCustomers, accent: 'text-[#1E4D6B]' },
    { label: t('admin.overviewCms.pendingReviews'), value: metrics.pendingReviews, accent: 'text-[#991B1B]' },
  ];

  const canSee = (m: AdminModule) => canAccessAdminModule(adminRole, assignedModules, m);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-[#5A625D]">{t('admin.overviewCms.subtitle')}</p>
      </div>

      {/* 9 Live KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => (
          <AdminStatCard
            key={card.label}
            label={card.label}
            value={card.value}
            accentClass={card.accent}
          />
        ))}
      </div>

      {/* Master Data Health & Reconciliation Status (Read-Only) */}
      <section className="bg-white border border-[#1C201E]/10 p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {dataHealth.errors > 0 || dataHealth.duplicateCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#1A3C2F] shrink-0" aria-hidden="true" />
            )}
            <h2 className="font-display text-lg text-[#1A3C2F]">Master Data Health</h2>
          </div>
          {canSee('packages') && (
            <button
              type="button"
              onClick={() => onNavigate('packages')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E4D6B] hover:text-[#1A3C2F] cursor-pointer"
            >
              <span>Review Packages</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-3">
            <p className="text-[#5A625D]">Duplicate / Conflict Alerts</p>
            <p className={`text-lg font-semibold tabular-nums mt-0.5 ${dataHealth.duplicateCount > 0 ? 'text-[#991B1B]' : 'text-[#1A3C2F]'}`}>
              {dataHealth.duplicateCount}
            </p>
          </div>
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-3">
            <p className="text-[#5A625D]">Validation Errors</p>
            <p className={`text-lg font-semibold tabular-nums mt-0.5 ${dataHealth.errors > 0 ? 'text-[#991B1B]' : 'text-[#1A3C2F]'}`}>
              {dataHealth.errors}
            </p>
          </div>
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-3">
            <p className="text-[#5A625D]">Unverified Package Prices</p>
            <p className="text-lg font-semibold tabular-nums mt-0.5 text-[#B45309]">
              {dataHealth.unverifiedPrices}
            </p>
          </div>
          <div className="bg-[#F5F2EC] border border-[#1C201E]/8 p-3">
            <p className="text-[#5A625D]">Itinerary Day Mismatches</p>
            <p className="text-lg font-semibold tabular-nums mt-0.5 text-[#1E4D6B]">
              {dataHealth.itineraryGaps}
            </p>
          </div>
        </div>
        {dataHealth.duplicates.length > 0 && (
          <ul className="text-xs text-[#991B1B] space-y-1 pt-1 list-disc pl-4">
            {dataHealth.duplicates.slice(0, 3).map((d) => (
              <li key={`${d.type}-${d.key}`}>{d.message}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Booking Pipeline */}
        <section className="bg-white border border-[#1C201E]/10 p-6 space-y-5">
          <h2 className="font-display text-xl text-[#1A3C2F]">
            {t('admin.overviewCms.pipelineChartTitle')}
          </h2>
          {inquiries.length === 0 ? (
            <p className="text-sm text-[#5A625D] py-6">{t('admin.overviewCms.pipelineChartEmpty')}</p>
          ) : (
            <div className="space-y-3.5">
              {pipelineBars.map((bar) => (
                <div key={bar.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1C201E]">{bar.label}</span>
                    <span className="text-[#5A625D] tabular-nums">{bar.value}</span>
                  </div>
                  <div className="h-2.5 bg-[#F5F2EC] w-full overflow-hidden">
                    <div
                      className={`h-full ${bar.color} transition-all duration-300`}
                      style={{ width: `${bar.value > 0 ? Math.max(bar.pct, 4) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Catalog Breakdown */}
        <section className="bg-white border border-[#1C201E]/10 p-6 space-y-5">
          <h2 className="font-display text-xl text-[#1A3C2F]">
            {t('admin.overviewCms.catalogChartTitle')}
          </h2>
          <div className="space-y-3">
            {catalogBars.map((bar) => (
              <div key={bar.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#1C201E]">{bar.label}</span>
                  <span className="text-[#5A625D] tabular-nums">{bar.value}</span>
                </div>
                <div className="h-2 bg-[#F5F2EC] w-full overflow-hidden">
                  <div
                    className={`h-full ${bar.color} transition-all duration-300`}
                    style={{ width: `${bar.value > 0 ? Math.max(bar.pct, 4) : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Monthly Trend SVG Chart */}
      <section className="bg-white border border-[#1C201E]/10 p-6 space-y-5">
        <h2 className="font-display text-xl text-[#1A3C2F]">
          {t('admin.overviewCms.monthlyChartTitle')}
        </h2>
        {!monthlySeries.hasAny ? (
          <p className="text-sm text-[#5A625D] py-4">{t('admin.overviewCms.monthlyChartEmpty')}</p>
        ) : (
          <div className="grid grid-cols-6 gap-3 items-end h-44 pt-4 border-b border-[#1C201E]/12">
            {monthlySeries.buckets.map((bucket) => {
              const heightPct = bucket.count > 0 ? Math.max((bucket.count / monthlySeries.max) * 100, 12) : 2;
              return (
                <div key={bucket.key} className="flex flex-col items-center justify-end h-full gap-2">
                  <span className="text-xs font-medium text-[#1C201E] tabular-nums">{bucket.count}</span>
                  <div
                    className={`w-full max-w-12 transition-all duration-300 ${
                      bucket.count > 0 ? 'bg-[#1A3C2F]' : 'bg-[#EAE4D9]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${bucket.label}: ${bucket.count}`}
                  />
                  <span className="text-xs text-[#5A625D] pb-2">{bucket.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Booking Activity Table */}
      <section className="bg-white border border-[#1C201E]/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-[#1A3C2F]">
            {t('admin.overviewCms.recentActivityTitle')}
          </h2>
          {canSee('bookings') && (
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D6B] hover:text-[#1A3C2F] cursor-pointer"
            >
              <span>{t('admin.overviewCms.openBookings')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {recentInquiries.length === 0 ? (
          <p className="text-sm text-[#5A625D] py-4">{t('admin.overviewCms.recentActivityEmpty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1C201E]/12 text-xs text-[#5A625D]">
                  <th className="py-2.5 pr-4 font-medium">{t('admin.overviewCms.colRef')}</th>
                  <th className="py-2.5 pr-4 font-medium">{t('admin.overviewCms.colCustomer')}</th>
                  <th className="py-2.5 pr-4 font-medium">{t('admin.overviewCms.colTrip')}</th>
                  <th className="py-2.5 pr-4 font-medium">{t('admin.overviewCms.colStatus')}</th>
                  <th className="py-2.5 font-medium">{t('admin.overviewCms.colDate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C201E]/8">
                {recentInquiries.map((inq) => {
                  const norm = normalizeBookingStatus(inq.status);
                  const d = toAdminDate(inq.createdAt);
                  return (
                    <tr key={inq.id} className="hover:bg-[#F5F2EC]/50">
                      <td className="py-3 pr-4 font-mono text-xs text-[#1E4D6B] whitespace-nowrap">
                        {inq.referenceCode}
                      </td>
                      <td className="py-3 pr-4 font-medium text-[#1C201E] whitespace-nowrap">
                        {inq.fullName}
                      </td>
                      <td className="py-3 pr-4 text-[#5A625D] max-w-xs truncate">
                        {inq.packageTitle || inq.preferredDestination || inq.inquiryType}
                      </td>
                      <td className={`py-3 pr-4 text-xs font-medium whitespace-nowrap ${getStatusAccentClass(norm)}`}>
                        {t(`admin.inquiries.statuses.${norm}`)}
                      </td>
                      <td className="py-3 text-xs text-[#5A625D] tabular-nums whitespace-nowrap">
                        {d ? d.toISOString().slice(0, 10) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Role-aware Quick Actions */}
      <section className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
        <h2 className="font-display text-lg text-[#1A3C2F]">{t('admin.overviewCms.quickActionsTitle')}</h2>
        <div className="flex flex-wrap gap-3">
          {canSee('packages') && (
            <button
              type="button"
              onClick={() => onNavigate('packages')}
              className="px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer"
            >
              {t('admin.overviewCms.newPackage')}
            </button>
          )}
          {canSee('blog') && (
            <button
              type="button"
              onClick={() => onNavigate('blog')}
              className="px-4 py-2 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] bg-white hover:bg-[#F5F2EC] cursor-pointer"
            >
              {t('admin.overviewCms.newBlog')}
            </button>
          )}
          {canSee('settings') && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 text-xs font-medium border border-[#1C201E]/25 text-[#1C201E] bg-white hover:bg-[#F5F2EC] cursor-pointer"
            >
              {t('admin.overviewCms.siteSettings')}
            </button>
          )}
          {canSee('roles') && (
            <button
              type="button"
              onClick={() => onNavigate('roles')}
              className="px-4 py-2 text-xs font-medium border border-[#1E4D6B] text-[#1E4D6B] bg-white hover:bg-[#F5F2EC] cursor-pointer"
            >
              {t('admin.overviewCms.manageRoles')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
