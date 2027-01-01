import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, RefreshCw, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { sanitizeCsvCell } from '../lib/firestoreValidation';
import { AdminActivityLog } from '../types';

interface AdminActivityLogsTabProps {
  logs: AdminActivityLog[];
  onReload: () => Promise<void>;
}

const PAGE_SIZE = 20;

function formatLogTime(val: unknown): string {
  if (!val) return '—';
  let d: Date | null = null;
  if (val instanceof Date) d = val;
  else if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    d = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
    d = new Date((val as { seconds: number }).seconds * 1000);
  }
  if (!d) return '—';
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export function AdminActivityLogsTab({ logs, onReload }: AdminActivityLogsTabProps) {
  const { t } = useApp();
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  const sorted = useMemo(() => {
    return [...logs].sort((a, b) => formatLogTime(b.createdAt).localeCompare(formatLogTime(a.createdAt)));
  }, [logs]);

  const moduleOptions = useMemo(
    () => Array.from(new Set(sorted.map((l) => l.module).filter(Boolean))).sort(),
    [sorted],
  );
  const actionOptions = useMemo(
    () => Array.from(new Set(sorted.map((l) => l.action).filter(Boolean))).sort(),
    [sorted],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter((l) => {
      if (moduleFilter !== 'all' && l.module !== moduleFilter) return false;
      if (actionFilter !== 'all' && l.action !== actionFilter) return false;
      if (q) {
        const hay = `${l.actorEmail} ${l.module} ${l.action} ${l.summary} ${l.targetLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sorted, search, moduleFilter, actionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onReload();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExport = () => {
    const header = ['Time (UTC)', 'Actor Email', 'Role', 'Module', 'Action', 'Target', 'Summary'];
    const lines = [header.map(sanitizeCsvCell).join(',')];
    filtered.forEach((l) => {
      lines.push(
        [
          formatLogTime(l.createdAt),
          l.actorEmail,
          l.actorRole,
          l.module,
          l.action,
          l.targetLabel || l.targetId || '',
          l.summary,
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-activity-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-[#1A3C2F]">{t('admin.logsCms.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.logsCms.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1C201E]/20 bg-white hover:bg-[#F5F2EC] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            {t('admin.logsCms.exportCsv')}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1A3C2F] text-white disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {t('admin.logsCms.refresh')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('admin.logsCms.searchPlaceholder')}
            className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select value={moduleFilter} onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.logsCms.allModules')}</option>
          {moduleOptions.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select value={actionFilter} onChange={(e) => { setActionFilter(e.target.value); setPage(1); }} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
          <option value="all">{t('admin.logsCms.allActions')}</option>
          {actionOptions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {pageItems.length === 0 ? (
        <p className="text-sm text-[#5A625D] bg-[#F5F2EC] p-8 border border-[#1C201E]/10">
          {t('admin.logsCms.empty')}
        </p>
      ) : (
        <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                <th className="py-3 px-4 font-medium">{t('admin.logsCms.colTime')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.logsCms.colActor')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.logsCms.colModule')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.logsCms.colAction')}</th>
                <th className="py-3 px-4 font-medium">{t('admin.logsCms.colSummary')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C201E]/8">
              {pageItems.map((log) => (
                <tr key={log.id} className="hover:bg-[#F5F2EC]/40">
                  <td className="py-2.5 px-4 text-xs font-mono text-[#5A625D] whitespace-nowrap">
                    {formatLogTime(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    <p className="font-medium text-[#1C201E]">{log.actorEmail}</p>
                    <p className="text-[#5A625D]">{t(`admin.roleNames.${log.actorRole}`)}</p>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-[#1E4D6B] whitespace-nowrap">{log.module}</td>
                  <td className="py-2.5 px-4 text-xs font-medium text-[#1A3C2F] whitespace-nowrap">{log.action}</td>
                  <td className="py-2.5 px-4 text-xs text-[#1C201E]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#5A625D]">
          <span>{t('admin.logsCms.pageInfo', { page: safePage, total: totalPages })}</span>
          <div className="flex gap-2">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer">
              {t('admin.logsCms.prev')}
            </button>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 border border-[#1C201E]/20 bg-white disabled:opacity-40 cursor-pointer">
              {t('admin.logsCms.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
