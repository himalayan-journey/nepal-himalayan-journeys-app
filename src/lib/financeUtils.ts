import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { formatMoney, toApproxNpr } from './currency';
import { sanitizeCsvCell, sanitizeString } from './firestoreValidation';
import {
  AdminRole,
  CurrencyCode,
  FinancialPaymentRecord,
  InvoiceRecord,
  PaymentAuditLogEntry,
  PaymentMethodType,
  PaymentProviderConfig,
  PaymentTxnStatus,
  RefundRecord,
  RefundStatus,
  SiteSettings,
} from '../types';

import { makeInvoiceNumberLockId } from './financeCalculations';

export { formatMoney, toApproxNpr, makeInvoiceNumberLockId };

export const PAYMENT_METHODS: PaymentMethodType[] = [
  'bank_transfer',
  'international_card',
  'stripe',
  'esewa',
  'khalti',
  'fonepay',
  'other_approved',
];

export const DEFAULT_PAYMENT_CONFIGS: PaymentProviderConfig[] = [
  {
    id: 'bank_transfer',
    provider: 'bank_transfer',
    displayName: 'Bank Transfer',
    enabled: true,
    approvalStatus: 'active',
    supportedCurrencies: ['NPR', 'USD', 'EUR', 'GBP', 'INR'],
    merchantDisplayLabel: 'Company Bank Account',
    checkoutNote: 'Payments are marked verified only after matching the bank statement reference.',
    bankInstructions: 'Add your verified company bank name, account holder, account number, and SWIFT code here.',
  },
  {
    id: 'stripe',
    provider: 'stripe',
    displayName: 'Stripe',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['USD', 'EUR', 'GBP'],
    merchantDisplayLabel: '',
    checkoutNote: 'Hosted checkout only (activates after server credentials & merchant approval).',
  },
  {
    id: 'international_card',
    provider: 'international_card',
    displayName: 'International Card Payments',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['USD', 'EUR', 'GBP'],
    merchantDisplayLabel: '',
    checkoutNote: 'Requires approved card acquirer tokenization; raw card details are never stored.',
  },
  {
    id: 'esewa',
    provider: 'esewa',
    displayName: 'eSewa',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['NPR'],
    merchantDisplayLabel: '',
    checkoutNote: 'Activates after eSewa merchant approval and server verification setup.',
  },
  {
    id: 'khalti',
    provider: 'khalti',
    displayName: 'Khalti',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['NPR'],
    merchantDisplayLabel: '',
    checkoutNote: 'Activates after Khalti merchant approval and server verification setup.',
  },
  {
    id: 'fonepay',
    provider: 'fonepay',
    displayName: 'Fonepay',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['NPR'],
    merchantDisplayLabel: '',
    checkoutNote: 'Activates after Fonepay QR/merchant approval and server verification setup.',
  },
  {
    id: 'other_approved',
    provider: 'other_approved',
    displayName: 'Other Approved Provider',
    enabled: false,
    approvalStatus: 'not_configured',
    supportedCurrencies: ['NPR', 'USD'],
    merchantDisplayLabel: '',
    checkoutNote: 'Reserved for future approved payment providers with server-side webhook verification.',
  },
];

/**
 * Generates a deterministic, Firestore-safe ID used for immutable duplicate transaction locks.
 */
export function makeTransactionRefLockId(
  entityType: 'payment' | 'refund',
  method: PaymentMethodType,
  rawRef: string,
): string {
  const cleaned = rawRef
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return `${entityType}_${method}_${cleaned || 'ref'}`;
}

export function generateInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const seq = String(Date.now()).slice(-4);
  return `INV-${year}-${seq}${suffix}`;
}

export function getPaymentStatusColor(status: PaymentTxnStatus): string {
  switch (status) {
    case 'verified_paid':
      return 'text-[#1A3C2F]';
    case 'pending_verification':
    case 'awaiting_bank_proof':
      return 'text-[#9A6B1A]';
    case 'partially_refunded':
    case 'refunded':
      return 'text-[#1E4D6B]';
    case 'failed':
    case 'cancelled':
      return 'text-[#991B1B]';
    default:
      return 'text-[#5A625D]';
  }
}

export function getRefundStatusColor(status: RefundStatus): string {
  switch (status) {
    case 'processed':
      return 'text-[#1A3C2F]';
    case 'approved':
      return 'text-[#1E4D6B]';
    case 'requested':
      return 'text-[#9A6B1A]';
    case 'rejected':
      return 'text-[#991B1B]';
    default:
      return 'text-[#5A625D]';
  }
}

export interface LogPaymentAuditInput {
  actorUid?: string | null;
  actorEmail?: string | null;
  actorRole?: AdminRole | null;
  action: PaymentAuditLogEntry['action'];
  entityType: PaymentAuditLogEntry['entityType'];
  entityId: string;
  bookingReference?: string;
  transactionRef?: string;
  amount?: number;
  currency?: CurrencyCode;
  summary: string;
}

export async function logPaymentAudit(input: LogPaymentAuditInput): Promise<void> {
  if (!input.actorUid || !input.actorEmail || !input.actorRole) return;
  const id = `paud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const payload: Record<string, unknown> = {
    actorUid: sanitizeString(input.actorUid, 128),
    actorEmail: sanitizeString(input.actorEmail, 160),
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: sanitizeString(input.entityId, 128),
    summary: sanitizeString(input.summary, 400),
    createdAt: serverTimestamp(),
  };
  if (input.bookingReference) payload.bookingReference = sanitizeString(input.bookingReference, 40);
  if (input.transactionRef) payload.transactionRef = sanitizeString(input.transactionRef, 120);
  if (typeof input.amount === 'number' && Number.isFinite(input.amount)) payload.amount = input.amount;
  if (input.currency) payload.currency = input.currency;

  await setDoc(doc(db, 'paymentAuditLogs', id), payload);
}

export function exportFinanceCsv(
  payments: FinancialPaymentRecord[],
  refunds: RefundRecord[],
  invoices: InvoiceRecord[],
): void {
  const lines: string[] = [];

  lines.push(['SECTION', 'RECORD_ID', 'BOOKING_REF', 'CUSTOMER', 'EMAIL', 'PACKAGE_CODE', 'PACKAGE', 'METHOD', 'TRANSACTION_REF', 'SUBTOTAL', 'SERVICE_CHARGE', 'TAX', 'AMOUNT', 'CURRENCY', 'APPROX_NPR', 'STATUS', 'VERIFICATION', 'DATE'].map(sanitizeCsvCell).join(','));

  for (const p of payments) {
    lines.push(
      [
        'PAYMENT',
        p.id,
        p.bookingReference,
        p.customerName,
        p.customerEmail,
        p.packageCode || '',
        p.packageTitle,
        p.method,
        p.transactionRef,
        '',
        '',
        '',
        p.amount,
        p.currency,
        toApproxNpr(p.amount, p.currency),
        p.status,
        p.verificationSource,
        p.paymentDate,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  for (const r of refunds) {
    lines.push(
      [
        'REFUND',
        r.id,
        r.bookingReference,
        r.customerName,
        r.customerEmail,
        r.packageCode || '',
        r.packageTitle,
        r.method,
        r.refundRef,
        '',
        '',
        '',
        -r.amount,
        r.currency,
        -toApproxNpr(r.amount, r.currency),
        r.status,
        r.reason,
        r.processedDate || '',
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  for (const inv of invoices) {
    lines.push(
      [
        'INVOICE',
        inv.invoiceNumber,
        inv.bookingReference,
        inv.customerName,
        inv.customerEmail,
        inv.packageCode || '',
        inv.packageTitle,
        '',
        inv.invoiceNumber,
        inv.quotedAmount,
        inv.serviceChargeAmount ?? 0,
        inv.taxAmount,
        inv.totalWithTax,
        inv.currency,
        toApproxNpr(inv.totalWithTax, inv.currency),
        inv.status,
        `Advance: ${inv.advancePaid} / Balance: ${inv.balanceDue}`,
        inv.issuedDate,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `finance-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportInvoiceToPdf(invoice: InvoiceRecord, settings: SiteSettings): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 46;
  const contentWidth = pageWidth - margin * 2;
  let y = 52;

  // Header band
  pdf.setFillColor(18, 41, 32);
  pdf.rect(0, 0, pageWidth, 108, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.text(settings.companyName || 'Nepal Himalayan Journeys', margin, 46);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(232, 229, 222);
  pdf.text(settings.address || '', margin, 64);
  pdf.text(`${settings.email || ''}  |  ${settings.phone || ''}`, margin, 78);
  pdf.text(settings.registrationNote || '', margin, 92);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text('INVOICE', pageWidth - margin, 46, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(invoice.invoiceNumber, pageWidth - margin, 64, { align: 'right' });
  pdf.text(`Status: ${invoice.status.replace(/_/g, ' ').toUpperCase()}`, pageWidth - margin, 80, { align: 'right' });

  y = 138;
  pdf.setTextColor(28, 32, 30);

  // Bill To + Invoice Metadata columns
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(26, 60, 47);
  pdf.text('BILLED TO', margin, y);
  pdf.text('BOOKING & DATES', pageWidth / 2 + 20, y);

  y += 16;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(28, 32, 30);
  pdf.text(invoice.customerName, margin, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`Booking Ref: ${invoice.bookingReference}`, pageWidth / 2 + 20, y);

  y += 15;
  pdf.text(invoice.customerEmail, margin, y);
  pdf.text(`Issued: ${invoice.issuedDate}`, pageWidth / 2 + 20, y);

  y += 15;
  pdf.text(
    [invoice.customerPhone, invoice.customerCountry].filter(Boolean).join(' · ') || '—',
    margin,
    y,
  );
  pdf.text(`Due Date: ${invoice.dueDate}`, pageWidth / 2 + 20, y);

  y += 32;

  // Line items header
  pdf.setFillColor(245, 242, 236);
  pdf.rect(margin, y, contentWidth, 24, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(26, 60, 47);
  pdf.text('DESCRIPTION', margin + 10, y + 15);
  pdf.text('QTY', margin + contentWidth - 190, y + 15, { align: 'right' });
  pdf.text('UNIT PRICE', margin + contentWidth - 105, y + 15, { align: 'right' });
  pdf.text('AMOUNT', margin + contentWidth - 10, y + 15, { align: 'right' });
  y += 34;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(28, 32, 30);

  for (const item of invoice.lineItems) {
    const descLines = pdf.splitTextToSize(item.description || invoice.packageTitle, contentWidth - 220);
    pdf.text(descLines, margin + 10, y);
    pdf.text(String(item.quantity), margin + contentWidth - 190, y, { align: 'right' });
    pdf.text(formatMoney(item.unitPrice, invoice.currency), margin + contentWidth - 105, y, { align: 'right' });
    pdf.text(formatMoney(item.amount, invoice.currency), margin + contentWidth - 10, y, { align: 'right' });
    y += Math.max(20, descLines.length * 14 + 6);
    pdf.setDrawColor(228, 224, 215);
    pdf.line(margin, y - 6, margin + contentWidth, y - 6);
  }

  // Totals block
  y += 14;
  const labelX = margin + contentWidth - 190;
  const valX = margin + contentWidth - 10;

  const drawRow = (label: string, value: string, bold = false, accent = false) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(bold ? 11 : 10);
    pdf.setTextColor(accent ? 26 : 60, accent ? 60 : 66, accent ? 47 : 62);
    pdf.text(label, labelX, y);
    pdf.text(value, valX, y, { align: 'right' });
    y += 18;
  };

  drawRow('Subtotal', formatMoney(invoice.quotedAmount, invoice.currency));
  if ((invoice.serviceChargeRatePercent ?? 0) > 0 && (invoice.serviceChargeAmount ?? 0) > 0) {
    drawRow(
      `${invoice.serviceChargeLabel || 'Service Charge'} (${invoice.serviceChargeRatePercent}%)`,
      formatMoney(invoice.serviceChargeAmount ?? 0, invoice.currency),
    );
  }
  if (invoice.taxRatePercent > 0) {
    drawRow(
      `${invoice.taxLabel || 'Tax'} (${invoice.taxRatePercent}%)`,
      formatMoney(invoice.taxAmount, invoice.currency),
    );
  }
  drawRow('Total Amount', formatMoney(invoice.totalWithTax, invoice.currency), true, true);
  drawRow('Verified Advance Paid', `- ${formatMoney(invoice.advancePaid, invoice.currency)}`);

  y += 4;
  pdf.setFillColor(245, 242, 236);
  pdf.rect(labelX - 12, y - 14, contentWidth - (labelX - margin) + 12, 26, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(18, 41, 32);
  pdf.text('Balance Due', labelX, y + 3);
  pdf.text(formatMoney(invoice.balanceDue, invoice.currency), valX, y + 3, { align: 'right' });
  y += 38;

  // Payment terms
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(26, 60, 47);
  pdf.text('PAYMENT TERMS', margin, y);
  y += 14;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.2);
  pdf.setTextColor(70, 76, 72);
  const termsLines = pdf.splitTextToSize(invoice.paymentTerms || '', contentWidth);
  pdf.text(termsLines, margin, y);
  y += termsLines.length * 13 + 12;

  if (invoice.notes) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(26, 60, 47);
    pdf.text('NOTES', margin, y);
    y += 14;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.2);
    pdf.setTextColor(70, 76, 72);
    const noteLines = pdf.splitTextToSize(invoice.notes, contentWidth);
    pdf.text(noteLines, margin, y);
  }

  // Footer disclaimer
  const footerY = pdf.internal.pageSize.getHeight() - 40;
  pdf.setDrawColor(220, 216, 208);
  pdf.line(margin, footerY - 14, margin + contentWidth, footerY - 14);
  pdf.setFontSize(8.5);
  pdf.setTextColor(100, 108, 103);
  pdf.text(
    'This invoice reflects verified payments only. Card details are never stored on our servers. Official receipt issued upon confirmed settlement.',
    margin,
    footerY,
  );

  pdf.save(`${invoice.invoiceNumber}.pdf`);
}
