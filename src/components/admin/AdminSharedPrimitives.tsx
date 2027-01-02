import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Inbox, Loader2, Search, X } from 'lucide-react';

/**
 * Shared Firestore / ISO / epoch date parser for all Admin Dashboard modules.
 */
export function toAdminDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate?: () => Date }).toDate === 'function'
  ) {
    const d = (val as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'seconds' in val &&
    typeof (val as { seconds?: number }).seconds === 'number'
  ) {
    const d = new Date((val as { seconds: number }).seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatAdminDate(val: unknown, includeTime = false): string {
  const d = toAdminDate(val);
  if (!d) return '—';
  return includeTime ? d.toLocaleString() : d.toISOString().slice(0, 10);
}

/**
 * Standardized client-side pagination hook shared across Admin tables.
 */
export function useAdminPagination<T>(items: T[], initialPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  const from = items.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, items.length);

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize: (next: number) => {
      setPageSize(next);
      setPage(1);
    },
    resetPage: () => setPage(1),
    totalPages,
    totalItems: items.length,
    from,
    to,
    pagedItems,
  };
}

export function AdminSectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="font-display text-2xl text-[#1A3C2F]">{title}</h2>
        {subtitle && <p className="text-sm text-[#5A625D] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function AdminStatCard({
  label,
  value,
  accentClass = 'text-[#1A3C2F]',
  hint,
}: {
  label: string;
  value: string | number;
  accentClass?: string;
  hint?: string;
}) {
  return (
    <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-4 sm:p-5 min-w-0">
      <p className="text-xs text-[#5A625D] font-medium truncate">{label}</p>
      <p className={`font-display text-2xl sm:text-3xl mt-1.5 tabular-nums ${accentClass}`}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-[#5A625D] mt-1">{hint}</p>}
    </div>
  );
}

export function AdminEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-[#F5F2EC] border border-[#1C201E]/10 p-8 sm:p-10 text-center space-y-3">
      <Inbox className="w-6 h-6 text-[#5A625D] mx-auto" aria-hidden="true" />
      <p className="text-sm font-medium text-[#1C201E]">{title}</p>
      {description && <p className="text-xs text-[#5A625D] max-w-md mx-auto">{description}</p>}
      {action && <div className="pt-1 flex justify-center">{action}</div>}
    </div>
  );
}

export function AdminLoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#F5F2EC] border border-[#1C201E]/10 p-8 flex items-center justify-center gap-2.5 text-sm text-[#5A625D]"
    >
      <Loader2 className="w-4 h-4 animate-spin text-[#1A3C2F]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function AdminFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  hasActiveFilters = false,
  onReset,
  resetLabel = 'Reset',
  children,
}: {
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder: string;
  hasActiveFilters?: boolean;
  onReset?: () => void;
  resetLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
      <div className="relative flex-1 min-w-0">
        <Search
          className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm focus:border-[#1A3C2F] focus:outline-none"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {children}
        {hasActiveFilters && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#1E4D6B] border border-[#1E4D6B]/30 bg-white hover:bg-[#F5F2EC] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{resetLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function AdminPagination({
  page,
  totalPages,
  from,
  to,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalPages: number;
  from: number;
  to: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (next: number) => void;
  onPageSizeChange?: (next: number) => void;
}) {
  if (totalItems === 0) return null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#1C201E]/10 text-xs text-[#5A625D]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          Showing {from}–{to} of {totalItems}
        </span>
        {pageSize !== undefined && onPageSizeChange && (
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="border border-[#1C201E]/20 bg-white px-2 py-1 text-xs text-[#1C201E]"
          >
            <option value={10}>10 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#1C201E]/20 bg-white text-[#1C201E] hover:bg-[#F5F2EC] disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Prev</span>
        </button>
        <span className="tabular-nums px-1 text-[#1C201E]">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#1C201E]/20 bg-white text-[#1C201E] hover:bg-[#F5F2EC] disabled:opacity-40 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
