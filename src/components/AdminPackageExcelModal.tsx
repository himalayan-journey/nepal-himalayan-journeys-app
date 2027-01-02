import React, { useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { logAdminActivity } from '../lib/adminRbac';
import { db } from '../lib/firebase';
import {
  downloadMasterTemplate,
  ParsedPackageImportResult,
  parsePackagesExcelBuffer,
} from '../lib/packageExcel';
import { statusToFlags, validatePackageForPublish } from '../lib/packageHelpers';
import { TravelPackage } from '../types';

interface AdminPackageExcelModalProps {
  existingPackages: TravelPackage[];
  onClose: () => void;
  onImported: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminPackageExcelModal({
  existingPackages,
  onClose,
  onImported,
  onFlash,
  onError,
}: AdminPackageExcelModalProps) {
  const { user, adminRole, t } = useApp();
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parsed, setParsed] = useState<ParsedPackageImportResult | null>(null);
  const [fileName, setFileName] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      onError('Only .xlsx or .xls workbook files are supported.');
      e.target.value = '';
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      onError('Excel workbook must be between 1 byte and 5 MB.');
      e.target.value = '';
      return;
    }
    setFileName(file.name);
    setParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await parsePackagesExcelBuffer(buffer, existingPackages);

      // Apply publish mandatory field downgrade check cleanly with warning
      const checkedRows = result.rows.map((row) => {
        if (row.packageData.status === 'published' && row.errors.length === 0) {
          const missing = validatePackageForPublish(row.packageData);
          if (missing.length > 0) {
            return {
              ...row,
              packageData: {
                ...row.packageData,
                ...statusToFlags('draft'),
              },
              warnings: [
                ...row.warnings,
                `Saved as Draft (missing mandatory publish fields: ${missing.join(', ')})`,
              ],
            };
          }
        }
        return row;
      });

      setParsed({
        ...result,
        rows: checkedRows,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.excel.failed'));
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    const validRows = parsed.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) return;

    setImporting(true);
    try {
      const actor = user?.email || 'Admin';
      let created = 0;
      let updated = 0;

      // Firestore writeBatch supports up to 500 ops; chunk at 350 for safety
      const chunkSize = 350;
      for (let i = 0; i < validRows.length; i += chunkSize) {
        const chunk = validRows.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const row of chunk) {
          const docId =
            row.existingMatchId ||
            `pkg-${row.packageData.slug.slice(0, 55)}-${Date.now().toString(36).slice(-4)}`;
          const docRef = doc(db, 'packages', docId);
          if (row.existingMatchId) {
            const existing = existingPackages.find((p) => p.id === row.existingMatchId);
            batch.set(
              docRef,
              {
                ...row.packageData,
                createdBy: existing?.createdBy || actor,
                updatedBy: actor,
                createdAt: existing?.createdAt ?? serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
            updated += 1;
          } else {
            batch.set(docRef, {
              ...row.packageData,
              createdBy: actor,
              updatedBy: actor,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            created += 1;
          }
        }
        await batch.commit();
      }

      await logAdminActivity({
        actorUid: user?.uid,
        actorEmail: user?.email,
        actorRole: adminRole,
        action: 'create',
        module: 'packages',
        summary: `Imported ${created} created and ${updated} updated packages from Excel (${fileName})`,
      });

      await onImported();
      onFlash(t('admin.packagesCms.excel.success', { created, updated }));
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.packagesCms.excel.failed'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#122920]/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pkg-excel-title"
    >
      <div className="bg-white border border-[#1C201E]/15 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-[#1C201E]/10 flex items-center justify-between gap-4 bg-[#F5F2EC]">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#1A3C2F]" aria-hidden="true" />
            <h3 id="pkg-excel-title" className="font-display text-xl text-[#1A3C2F]">
              {t('admin.packagesCms.excel.modalTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-1.5 text-[#5A625D] hover:text-[#1C201E] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          <p className="text-xs text-[#5A625D] leading-relaxed">
            {t('admin.packagesCms.excel.subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] cursor-pointer">
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('admin.packagesCms.excel.chooseFile')}</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadMasterTemplate();
                  onFlash(t('admin.packagesCms.excel.templateDownloaded'));
                } catch (err) {
                  onError(err instanceof Error ? err.message : t('admin.packagesCms.excel.failed'));
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1C201E]/25 text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('admin.packagesCms.downloadTemplate')}
            </button>
            {fileName && <span className="text-xs font-mono text-[#5A625D]">{fileName}</span>}
          </div>

          {parsing && (
            <p className="text-xs text-[#1E4D6B]">{t('admin.packagesCms.excel.parsing')}</p>
          )}

          {parsed && (
            <div className="space-y-4">
              <div className="bg-[#F5F2EC] border border-[#1C201E]/10 px-4 py-3 text-xs font-medium text-[#1A3C2F]">
                {t('admin.packagesCms.excel.summary', {
                  total: parsed.totalPackages,
                  valid: parsed.validCount,
                  errors: parsed.errorCount,
                })}
              </div>

              <div className="border border-[#1C201E]/12 overflow-x-auto max-h-80">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#F5F2EC] border-b border-[#1C201E]/12 text-[#1A3C2F]">
                    <tr>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colRow')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colAction')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colCode')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colTitle')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colDays')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colStatus')}</th>
                      <th className="p-2.5">{t('admin.packagesCms.excel.colNotes')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C201E]/10">
                    {parsed.rows.map((row) => (
                      <tr key={row.rowIndex} className={row.errors.length ? 'bg-[#FEF2F2]' : 'bg-white'}>
                        <td className="p-2.5 font-mono tabular-nums">{row.rowIndex}</td>
                        <td className="p-2.5 uppercase font-semibold">
                          {row.errors.length > 0 ? 'Skip' : row.action}
                        </td>
                        <td className="p-2.5 font-mono">{row.packageData.packageCode}</td>
                        <td className="p-2.5 font-medium">{row.packageData.title || '—'}</td>
                        <td className="p-2.5 tabular-nums">
                          {row.packageData.durationDays}D / {(row.packageData.itinerary ?? []).length} Itin.
                        </td>
                        <td className="p-2.5 uppercase">{row.packageData.status}</td>
                        <td className="p-2.5 space-y-0.5">
                          {row.errors.map((err, idx) => (
                            <p key={idx} className="text-[#991B1B] font-medium">
                              Error: {err}
                            </p>
                          ))}
                          {row.warnings.map((w, idx) => (
                            <p key={idx} className="text-[#B45309]">
                              Warning: {w}
                            </p>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-[#15803D]">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm border border-[#1C201E]/25 bg-white hover:bg-[#F5F2EC] cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={importing || parsed.validCount === 0}
                  onClick={handleConfirmImport}
                  className="px-5 py-2 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer"
                >
                  {importing
                    ? t('admin.packagesCms.excel.importing')
                    : t('admin.packagesCms.excel.confirmImport', { count: parsed.validCount })}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
