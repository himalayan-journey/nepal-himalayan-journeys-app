import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useApp();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || t('admin.confirm.defaultTitle')}
      onClick={() => !busy && onCancel()}
      className="fixed inset-0 z-[100] bg-[#122920]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-[#1C201E]/15 shadow-2xl p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {destructive && (
              <AlertTriangle className="w-5 h-5 text-[#991B1B] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1">
              <h2 className="font-display text-xl text-[#1C201E]">
                {title || t('admin.confirm.defaultTitle')}
              </h2>
              <p className="text-sm text-[#5A625D] leading-relaxed">
                {message || t('admin.confirm.defaultMessage')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={cancelLabel || t('admin.confirm.cancel')}
            className="p-1 text-[#5A625D] hover:text-[#1C201E] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#1C201E]/10">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium border border-[#1C201E]/20 text-[#1C201E] hover:bg-[#F5F2EC] cursor-pointer disabled:opacity-50"
          >
            {cancelLabel || t('admin.confirm.cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white cursor-pointer disabled:opacity-50 transition-colors ${
              destructive
                ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                : 'bg-[#1A3C2F] hover:bg-[#122920]'
            }`}
          >
            {confirmLabel || (destructive ? t('admin.confirm.confirmDelete') : t('admin.confirm.confirmAction'))}
          </button>
        </div>
      </div>
    </div>
  );
}
