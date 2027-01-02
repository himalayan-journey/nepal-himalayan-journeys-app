import React, { useEffect, useMemo, useState } from 'react';
import {
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db } from '../lib/firebase';
import { isValidEmail, sanitizeString } from '../lib/firestoreValidation';
import {
  DEFAULT_PAYMENT_CONFIGS,
  exportFinanceCsv,
  exportInvoiceToPdf,
  formatMoney,
  generateInvoiceNumber,
  getPaymentStatusColor,
  getRefundStatusColor,
  logPaymentAudit,
  makeTransactionRefLockId,
  PAYMENT_METHODS,
  toApproxNpr,
} from '../lib/financeUtils';
import {
  calculateInvoiceTotals,
  makeInvoiceNumberLockId,
  validatePaymentInput,
  validateRefundRequest,
} from '../lib/financeCalculations';
import {
  CurrencyCode,
  FinancialPaymentRecord,
  InquiryRecord,
  InvoiceRecord,
  InvoiceStatus,
  PaymentAuditLogEntry,
  PaymentKind,
  PaymentMethodType,
  PaymentProviderConfig,
  ProviderApprovalStatus,
  RefundRecord,
  RefundStatus,
} from '../types';

interface AdminFinanceTabProps {
  inquiries: InquiryRecord[];
  payments: FinancialPaymentRecord[];
  refunds: RefundRecord[];
  invoices: InvoiceRecord[];
  providerConfigs: PaymentProviderConfig[];
  auditLogs: PaymentAuditLogEntry[];
  onReload: () => Promise<void>;
  onFlash: (msg: string) => void;
  onError: (msg: string) => void;
}

type FinanceSubtab = 'overview' | 'payments' | 'refunds' | 'invoices' | 'providers';

interface ServerProviderReadiness {
  provider: string;
  configured: boolean;
  mode: string;
  note: string;
}

const CURRENCIES: CurrencyCode[] = ['NPR', 'USD', 'EUR', 'GBP', 'INR'];

export function AdminFinanceTab({
  inquiries,
  payments,
  refunds,
  invoices,
  providerConfigs,
  auditLogs,
  onReload,
  onFlash,
  onError,
}: AdminFinanceTabProps) {
  const { user, adminRole, settings, masterRepo, t } = useApp();
  const [subtab, setSubtab] = useState<FinanceSubtab>('overview');
  const [busy, setBusy] = useState(false);

  // Server readiness check (non-secret booleans only)
  const [serverReadiness, setServerReadiness] = useState<Record<string, ServerProviderReadiness>>({});

  useEffect(() => {
    let active = true;
    fetch('/api/payments/providers/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.providers) return;
        const map: Record<string, ServerProviderReadiness> = {};
        for (const entry of data.providers as ServerProviderReadiness[]) {
          map[entry.provider] = entry;
        }
        setServerReadiness(map);
      })
      .catch(() => {
        // Static preview fallback: treat online gateways as unconfigured
      });
    return () => {
      active = false;
    };
  }, []);

  // Merge stored provider configs with defaults so all 7 methods always display
  const mergedConfigs = useMemo(() => {
    const byId = new Map(providerConfigs.map((c) => [c.provider, c]));
    return DEFAULT_PAYMENT_CONFIGS.map((def) => byId.get(def.provider) ?? def);
  }, [providerConfigs]);

  // --- Financial KPIs (approximate NPR equivalent) ---
  const metrics = useMemo(() => {
    const quotedByRef = new Map<string, number>();
    let totalBookingValue = 0;

    for (const inq of inquiries) {
      const q = Number(inq.quotationAmountNpr) || 0;
      if (q > 0) {
        const cur: CurrencyCode = inq.quotationCurrency || 'NPR';
        const npr = toApproxNpr(q, cur);
        quotedByRef.set(inq.referenceCode, npr);
        totalBookingValue += npr;
      }
    }

    let totalReceived = 0;
    let pendingPayments = 0;
    const paidByRef = new Map<string, number>();
    const refundedByRef = new Map<string, number>();
    const netPaidByRef = new Map<string, number>();
    const pkgRevenue = new Map<string, number>();
    const monthlyRevenue = new Map<string, number>();

    for (const p of payments) {
      const npr = toApproxNpr(p.amount, p.currency);
      if (p.status === 'verified_paid' || p.status === 'partially_refunded') {
        totalReceived += npr;
        paidByRef.set(p.bookingReference, (paidByRef.get(p.bookingReference) ?? 0) + npr);
        const canonicalPkg = masterRepo.resolvePackage({ title: p.packageTitle });
        const pkgKey = canonicalPkg?.title || p.packageTitle || 'Unassigned Package';
        pkgRevenue.set(pkgKey, (pkgRevenue.get(pkgKey) ?? 0) + npr);
        const monthKey = (p.paymentDate || '').slice(0, 7) || 'Unknown';
        monthlyRevenue.set(monthKey, (monthlyRevenue.get(monthKey) ?? 0) + npr);
      } else if (p.status === 'pending_verification' || p.status === 'awaiting_bank_proof') {
        pendingPayments += npr;
      }

      if (!quotedByRef.has(p.bookingReference) && p.quotedAmount > 0) {
        const nprQ = toApproxNpr(p.quotedAmount, p.currency);
        quotedByRef.set(p.bookingReference, nprQ);
        totalBookingValue += nprQ;
      }
    }

    let refundAmounts = 0;
    for (const r of refunds) {
      if (r.status === 'processed') {
        const rNpr = toApproxNpr(r.amount, r.currency);
        refundAmounts += rNpr;
        refundedByRef.set(r.bookingReference, (refundedByRef.get(r.bookingReference) ?? 0) + rNpr);
      }
    }

    for (const [ref, grossPaid] of paidByRef.entries()) {
      const refunded = refundedByRef.get(ref) ?? 0;
      netPaidByRef.set(ref, Math.max(0, grossPaid - refunded));
    }

    const netReceived = Math.max(0, totalReceived - refundAmounts);

    let outstandingBalance = 0;
    for (const [ref, quoted] of quotedByRef.entries()) {
      const netPaid = netPaidByRef.get(ref) ?? 0;
      if (quoted > netPaid) outstandingBalance += quoted - netPaid;
    }

    const packageList = Array.from(pkgRevenue.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    const monthList = Array.from(monthlyRevenue.entries())
      .map(([month, amount]) => ({ month, amount }))
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12);

    return {
      totalBookingValue,
      totalReceived,
      netReceived,
      pendingPayments,
      refundAmounts,
      outstandingBalance,
      packageList,
      monthList,
      paidByRef,
      refundedByRef,
      netPaidByRef,
    };
  }, [inquiries, payments, refunds, masterRepo]);

  // --- Payments Ledger State ---
  const [paySearch, setPaySearch] = useState('');
  const [payMethodFilter, setPayMethodFilter] = useState('all');
  const [payStatusFilter, setPayStatusFilter] = useState('all');
  const [payForm, setPayForm] = useState({
    bookingId: '',
    bookingReference: '',
    customerName: '',
    customerEmail: '',
    packageTitle: '',
    quotedAmount: '',
    currency: 'NPR' as CurrencyCode,
    paymentKind: 'advance' as PaymentKind,
    amount: '',
    method: 'bank_transfer' as PaymentMethodType,
    providerLabel: '',
    transactionRef: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [verifyTarget, setVerifyTarget] = useState<FinancialPaymentRecord | null>(null);
  const [verifyRefInput, setVerifyRefInput] = useState('');
  const [verifyNoteInput, setVerifyNoteInput] = useState('');

  const handlePrefillPaymentBooking = (bookingId: string) => {
    const found = inquiries.find((i) => i.id === bookingId);
    if (!found) {
      setPayForm((prev) => ({ ...prev, bookingId: '' }));
      return;
    }
    const matchedPkg = masterRepo.resolvePackage({
      id: found.packageId,
      code: found.packageCode,
      slug: found.packageSlug,
      title: found.packageTitle,
    });
    const approved = masterRepo.getApprovedPricingForBooking(matchedPkg, found.quotationCurrency || payForm.currency);
    const fallbackQuoted = approved.hasApprovedPrice ? String(approved.unitPrice) : payForm.quotedAmount;
    setPayForm((prev) => ({
      ...prev,
      bookingId: found.id,
      bookingReference: found.referenceCode,
      customerName: found.fullName,
      customerEmail: found.email,
      packageTitle: matchedPkg?.title || found.packageTitle || found.preferredDestination || 'Nepal Tour',
      quotedAmount: found.quotationAmountNpr ? String(found.quotationAmountNpr) : fallbackQuoted,
      currency: found.quotationCurrency || (approved.hasApprovedPrice ? approved.currency : prev.currency),
    }));
  };

  const verifyOnServer = async (payload: Record<string, unknown>): Promise<void> => {
    try {
      const idToken = user ? await user.getIdToken() : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await fetch('/api/finance/validate-calculation', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429) {
        const data = (await res.json().catch(() => null)) as { errors?: string[]; error?: string } | null;
        const msg = data?.errors?.[0] || data?.error;
        if (msg) {
          throw new Error(msg);
        }
      }
    } catch (err) {
      // Rethrow explicit server validation/auth errors; gracefully fall back in static preview without Express server
      if (err instanceof Error && !/failed to fetch|networkerror/i.test(err.message)) {
        throw err;
      }
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !adminRole) return;
    const amt = Number(payForm.amount);
    const quoted = Number(payForm.quotedAmount) || 0;
    const check = validatePaymentInput({
      amount: amt,
      quotedAmount: quoted,
      currency: payForm.currency,
      method: payForm.method,
      transactionRef: payForm.transactionRef,
      customerEmail: payForm.customerEmail,
      bookingReference: payForm.bookingReference,
    });
    if (!check.valid) {
      onError(check.errors[0]);
      return;
    }

    const linkedBooking = inquiries.find((i) => i.id === payForm.bookingId);
    const matchedPkg = masterRepo.resolvePackage({
      id: linkedBooking?.packageId,
      code: linkedBooking?.packageCode,
      slug: linkedBooking?.packageSlug,
      title: payForm.packageTitle || linkedBooking?.packageTitle,
    });

    setBusy(true);
    try {
      await verifyOnServer({
        action: 'payment',
        amount: amt,
        quotedAmount: quoted,
        currency: payForm.currency,
        method: payForm.method,
        transactionRef: payForm.transactionRef,
        customerEmail: payForm.customerEmail,
        bookingReference: payForm.bookingReference,
      });

      const paymentId = `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const lockId = makeTransactionRefLockId('payment', payForm.method, payForm.transactionRef);
      const initialStatus = payForm.method === 'bank_transfer' ? 'awaiting_bank_proof' : 'pending_verification';

      const paymentPayload: Record<string, unknown> = {
        bookingId: sanitizeString(payForm.bookingId, 128),
        bookingReference: sanitizeString(payForm.bookingReference.toUpperCase(), 40),
        customerName: sanitizeString(payForm.customerName, 120),
        customerEmail: sanitizeString(payForm.customerEmail, 160),
        packageTitle: sanitizeString(matchedPkg?.title || payForm.packageTitle, 160),
        quotedAmount: Math.max(0, quoted),
        currency: payForm.currency,
        paymentKind: payForm.paymentKind,
        amount: Math.round(amt * 100) / 100,
        method: payForm.method,
        providerLabel: sanitizeString(payForm.providerLabel, 80),
        transactionRef: sanitizeString(payForm.transactionRef, 120),
        paymentDate: sanitizeString(payForm.paymentDate, 32),
        status: initialStatus,
        verificationSource: 'unverified',
        notes: sanitizeString(payForm.notes, 1500),
        createdByUid: user.uid,
        createdByEmail: user.email || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (matchedPkg) {
        paymentPayload.packageId = sanitizeString(matchedPkg.id, 128);
        if (matchedPkg.packageCode) paymentPayload.packageCode = sanitizeString(matchedPkg.packageCode, 40);
        paymentPayload.packageSlug = sanitizeString(matchedPkg.slug, 120);
      }

      await runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'transactionRefs', lockId);
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists()) {
          throw new Error('DUPLICATE_REF');
        }
        tx.set(lockRef, {
          method: payForm.method,
          transactionRef: paymentPayload.transactionRef,
          entityType: 'payment',
          entityId: paymentId,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'payments', paymentId), paymentPayload);
      });

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'payment_created',
        entityType: 'payment',
        entityId: paymentId,
        bookingReference: String(paymentPayload.bookingReference),
        transactionRef: String(paymentPayload.transactionRef),
        amount: amt,
        currency: payForm.currency,
        summary: `Recorded unverified ${payForm.method} entry (${formatMoney(amt, payForm.currency)}) for ${paymentPayload.bookingReference}`,
      });

      setPayForm({
        bookingId: '',
        bookingReference: '',
        customerName: '',
        customerEmail: '',
        packageTitle: '',
        quotedAmount: '',
        currency: 'NPR',
        paymentKind: 'advance',
        amount: '',
        method: 'bank_transfer',
        providerLabel: '',
        transactionRef: '',
        paymentDate: new Date().toISOString().slice(0, 10),
        notes: '',
      });
      await onReload();
      onFlash(t('admin.finance.payments.saved'));
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_REF') {
        onError(t('admin.finance.payments.duplicateRefError'));
      } else {
        onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBankVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget || !user || !adminRole) return;
    if (verifyTarget.method !== 'bank_transfer') return;
    const refClean = verifyRefInput.trim();
    if (refClean.length < 3) {
      onError(t('admin.finance.payments.invalidRef'));
      return;
    }
    setBusy(true);
    try {
      await updateDoc(doc(db, 'payments', verifyTarget.id), {
        status: 'verified_paid',
        verificationSource: 'manual_bank_statement',
        verificationRef: sanitizeString(refClean, 120),
        verifiedByUid: user.uid,
        verifiedByEmail: sanitizeString(user.email || '', 160),
        verifiedAt: new Date().toISOString(),
        notes: sanitizeString(verifyNoteInput || verifyTarget.notes || '', 1500),
        updatedAt: serverTimestamp(),
      });

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'payment_verified',
        entityType: 'payment',
        entityId: verifyTarget.id,
        bookingReference: verifyTarget.bookingReference,
        transactionRef: refClean,
        amount: verifyTarget.amount,
        currency: verifyTarget.currency,
        summary: `Verified bank transfer ${verifyTarget.transactionRef} against statement ref ${refClean}`,
      });

      setVerifyTarget(null);
      setVerifyRefInput('');
      setVerifyNoteInput('');
      await onReload();
      onFlash(t('admin.finance.payments.verified'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handlePaymentStatus = async (p: FinancialPaymentRecord, nextStatus: 'failed' | 'cancelled') => {
    if (!user || !adminRole) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'payments', p.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'payment_status_changed',
        entityType: 'payment',
        entityId: p.id,
        bookingReference: p.bookingReference,
        transactionRef: p.transactionRef,
        amount: p.amount,
        currency: p.currency,
        summary: `Marked payment ${p.transactionRef} as ${nextStatus}`,
      });
      await onReload();
      onFlash(t('admin.finance.payments.updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (payMethodFilter !== 'all' && p.method !== payMethodFilter) return false;
      if (payStatusFilter !== 'all' && p.status !== payStatusFilter) return false;
      if (q) {
        const hay = `${p.bookingReference} ${p.customerName} ${p.customerEmail} ${p.packageTitle} ${p.transactionRef}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, paySearch, payMethodFilter, payStatusFilter]);

  // --- Refunds State ---
  const [refundForm, setRefundForm] = useState({
    paymentId: '',
    bookingReference: '',
    customerName: '',
    customerEmail: '',
    packageTitle: '',
    amount: '',
    currency: 'NPR' as CurrencyCode,
    method: 'bank_transfer' as PaymentMethodType,
    refundRef: '',
    reason: '',
    notes: '',
  });

  const handlePrefillRefundPayment = (paymentId: string) => {
    const found = payments.find((p) => p.id === paymentId);
    if (!found) {
      setRefundForm((prev) => ({ ...prev, paymentId: '' }));
      return;
    }
    setRefundForm((prev) => ({
      ...prev,
      paymentId: found.id,
      bookingReference: found.bookingReference,
      customerName: found.customerName,
      customerEmail: found.customerEmail,
      packageTitle: found.packageTitle,
      amount: String(found.amount),
      currency: found.currency,
      method: found.method,
    }));
  };

  const handleCreateRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !adminRole) return;
    const amt = Number(refundForm.amount);
    if (refundForm.refundRef.trim().length < 3) {
      onError(t('admin.finance.payments.invalidRef'));
      return;
    }
    if (refundForm.reason.trim().length < 3) {
      onError('Please provide a refund reason (at least 3 characters).');
      return;
    }
    if (!isValidEmail(refundForm.customerEmail)) {
      onError(t('forms.validation.email'));
      return;
    }
    const linkedPayment = payments.find((p) => p.id === refundForm.paymentId) ?? null;
    const refundCheck = validateRefundRequest({
      amount: amt,
      currency: refundForm.currency,
      payment: linkedPayment,
      existingRefunds: refunds,
    });
    if (!refundCheck.valid) {
      onError(refundCheck.errors[0]);
      return;
    }

    const matchedPkg = masterRepo.resolvePackage({
      id: linkedPayment?.packageId,
      code: linkedPayment?.packageCode,
      slug: linkedPayment?.packageSlug,
      title: refundForm.packageTitle || linkedPayment?.packageTitle,
    });

    setBusy(true);
    try {
      await verifyOnServer({
        action: 'refund',
        amount: amt,
        currency: refundForm.currency,
        payment: linkedPayment
          ? {
              id: linkedPayment.id,
              amount: linkedPayment.amount,
              currency: linkedPayment.currency,
              status: linkedPayment.status,
            }
          : null,
        existingRefunds: refunds
          .filter((r) => linkedPayment && r.paymentId === linkedPayment.id)
          .map((r) => ({
            paymentId: r.paymentId,
            amount: r.amount,
            currency: r.currency,
            status: r.status,
          })),
      });

      const id = `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const lockId = makeTransactionRefLockId('refund', refundForm.method, refundForm.refundRef);

      const payload: Record<string, unknown> = {
        paymentId: sanitizeString(refundForm.paymentId, 128),
        bookingReference: sanitizeString(refundForm.bookingReference.toUpperCase(), 40),
        customerName: sanitizeString(refundForm.customerName, 120),
        customerEmail: sanitizeString(refundForm.customerEmail, 160),
        packageTitle: sanitizeString(matchedPkg?.title || refundForm.packageTitle, 160),
        amount: Math.round(amt * 100) / 100,
        currency: refundForm.currency,
        method: refundForm.method,
        refundRef: sanitizeString(refundForm.refundRef, 120),
        reason: sanitizeString(refundForm.reason, 600),
        status: 'requested' as RefundStatus,
        notes: sanitizeString(refundForm.notes, 1500),
        requestedByUid: user.uid,
        requestedByEmail: user.email || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (matchedPkg) {
        payload.packageId = sanitizeString(matchedPkg.id, 128);
        if (matchedPkg.packageCode) payload.packageCode = sanitizeString(matchedPkg.packageCode, 40);
        payload.packageSlug = sanitizeString(matchedPkg.slug, 120);
      }

      await runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'transactionRefs', lockId);
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists()) {
          throw new Error('DUPLICATE_REF');
        }
        tx.set(lockRef, {
          method: refundForm.method,
          transactionRef: payload.refundRef,
          entityType: 'refund',
          entityId: id,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'refunds', id), payload);
      });

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'refund_created',
        entityType: 'refund',
        entityId: id,
        bookingReference: String(payload.bookingReference),
        transactionRef: String(payload.refundRef),
        amount: amt,
        currency: refundForm.currency,
        summary: `Created refund request ${payload.refundRef} (${formatMoney(amt, refundForm.currency)})`,
      });

      setRefundForm({
        paymentId: '',
        bookingReference: '',
        customerName: '',
        customerEmail: '',
        packageTitle: '',
        amount: '',
        currency: 'NPR',
        method: 'bank_transfer',
        refundRef: '',
        reason: '',
        notes: '',
      });
      await onReload();
      onFlash(t('admin.finance.refunds.saved'));
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_REF') {
        onError(t('admin.finance.payments.duplicateRefError'));
      } else {
        onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRefundStatus = async (r: RefundRecord, nextStatus: RefundStatus) => {
    if (!user || !adminRole) return;
    setBusy(true);
    try {
      const updates: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'processed') {
        updates.processedDate = new Date().toISOString().slice(0, 10);
      }
      await updateDoc(doc(db, 'refunds', r.id), updates);

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'refund_status_changed',
        entityType: 'refund',
        entityId: r.id,
        bookingReference: r.bookingReference,
        transactionRef: r.refundRef,
        amount: r.amount,
        currency: r.currency,
        summary: `Updated refund ${r.refundRef} status to ${nextStatus}`,
      });

      await onReload();
      onFlash(t('admin.finance.refunds.updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  // --- Invoices State ---
  const [invForm, setInvForm] = useState({
    bookingId: '',
    invoiceNumber: generateInvoiceNumber(),
    bookingReference: '',
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerCountry: '',
    packageTitle: '',
    currency: 'NPR' as CurrencyCode,
    quotedAmount: '',
    advancePaid: '0',
    serviceChargeLabel: 'Service Charge',
    serviceChargeRatePercent: '0',
    taxLabel: 'VAT',
    taxRatePercent: '0',
    issuedDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    paymentTerms: t('admin.finance.invoices.defaultTerms'),
    notes: '',
  });

  const invoicePreview = useMemo(
    () =>
      calculateInvoiceTotals({
        subtotal: Number(invForm.quotedAmount) || 0,
        serviceChargeRatePercent: Number(invForm.serviceChargeRatePercent) || 0,
        taxRatePercent: Number(invForm.taxRatePercent) || 0,
        advancePaid: Number(invForm.advancePaid) || 0,
        currency: invForm.currency,
      }),
    [
      invForm.quotedAmount,
      invForm.serviceChargeRatePercent,
      invForm.taxRatePercent,
      invForm.advancePaid,
      invForm.currency,
    ],
  );

  const handlePrefillInvoiceBooking = (bookingId: string) => {
    const found = inquiries.find((i) => i.id === bookingId);
    if (!found) {
      setInvForm((prev) => ({ ...prev, bookingId: '' }));
      return;
    }
    const verifiedAdvance = payments
      .filter(
        (p) =>
          p.bookingReference === found.referenceCode &&
          (p.status === 'verified_paid' || p.status === 'partially_refunded') &&
          p.currency === (found.quotationCurrency || 'NPR'),
      )
      .reduce((acc, p) => acc + p.amount, 0);

    const matchedPkg = masterRepo.resolvePackage({
      id: found.packageId,
      code: found.packageCode,
      slug: found.packageSlug,
      title: found.packageTitle,
    });
    const approved = masterRepo.getApprovedPricingForBooking(
      matchedPkg,
      found.quotationCurrency || invForm.currency,
    );
    const fallbackQuoted = approved.hasApprovedPrice ? String(approved.unitPrice) : invForm.quotedAmount;

    setInvForm((prev) => ({
      ...prev,
      bookingId: found.id,
      bookingReference: found.referenceCode,
      customerName: found.fullName,
      customerEmail: found.email,
      customerPhone: found.phone || '',
      customerCountry: found.country || '',
      packageTitle: matchedPkg?.title || found.packageTitle || found.preferredDestination || 'Nepal Tour',
      currency: found.quotationCurrency || (approved.hasApprovedPrice ? approved.currency : prev.currency),
      quotedAmount: found.quotationAmountNpr ? String(found.quotationAmountNpr) : fallbackQuoted,
      advancePaid: String(verifiedAdvance),
    }));
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !adminRole) return;
    const cleanInvoiceNumber = sanitizeString(invForm.invoiceNumber, 40);
    if (cleanInvoiceNumber.length < 4) {
      onError('Invoice number must be at least 4 characters.');
      return;
    }
    if (!/^[A-Za-z0-9-]{3,40}$/.test(invForm.bookingReference.trim())) {
      onError('Booking reference must be 3–40 letters, numbers, or hyphens.');
      return;
    }
    if (!isValidEmail(invForm.customerEmail)) {
      onError(t('forms.validation.email'));
      return;
    }
    if (invForm.dueDate && invForm.issuedDate && invForm.dueDate < invForm.issuedDate) {
      onError('Invoice due date cannot be earlier than the issued date.');
      return;
    }
    const existingDuplicate = invoices.some(
      (i) => i.invoiceNumber.trim().toLowerCase() === cleanInvoiceNumber.toLowerCase(),
    );
    if (existingDuplicate) {
      onError(`Invoice number "${cleanInvoiceNumber}" already exists. Use a unique invoice number.`);
      return;
    }

    const calc = calculateInvoiceTotals({
      subtotal: Number(invForm.quotedAmount) || 0,
      serviceChargeRatePercent: Number(invForm.serviceChargeRatePercent) || 0,
      taxRatePercent: Number(invForm.taxRatePercent) || 0,
      advancePaid: Number(invForm.advancePaid) || 0,
      currency: invForm.currency,
    });
    if (!calc.valid) {
      onError(calc.errors[0]);
      return;
    }

    const linkedBooking = inquiries.find((i) => i.id === invForm.bookingId);
    const matchedPkg = masterRepo.resolvePackage({
      id: linkedBooking?.packageId,
      code: linkedBooking?.packageCode,
      slug: linkedBooking?.packageSlug,
      title: invForm.packageTitle || linkedBooking?.packageTitle,
    });
    const canonicalTitle = sanitizeString(matchedPkg?.title || invForm.packageTitle, 160);

    setBusy(true);
    try {
      await verifyOnServer({
        action: 'invoice',
        subtotal: calc.subtotal,
        serviceChargeRatePercent: calc.serviceChargeRatePercent,
        taxRatePercent: calc.taxRatePercent,
        advancePaid: calc.advancePaid,
        currency: invForm.currency,
      });

      const id = `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const invLockId = makeInvoiceNumberLockId(cleanInvoiceNumber);
      const payload: Record<string, unknown> = {
        invoiceNumber: cleanInvoiceNumber,
        bookingId: sanitizeString(invForm.bookingId, 128),
        bookingReference: sanitizeString(invForm.bookingReference.toUpperCase(), 40),
        customerName: sanitizeString(invForm.customerName, 120),
        customerEmail: sanitizeString(invForm.customerEmail, 160),
        customerPhone: sanitizeString(invForm.customerPhone, 60),
        customerCountry: sanitizeString(invForm.customerCountry, 80),
        packageTitle: canonicalTitle,
        currency: invForm.currency,
        quotedAmount: calc.subtotal,
        advancePaid: calc.advancePaid,
        balanceDue: calc.balanceDue,
        serviceChargeLabel: sanitizeString(invForm.serviceChargeLabel || 'Service Charge', 40),
        serviceChargeRatePercent: calc.serviceChargeRatePercent,
        serviceChargeAmount: calc.serviceChargeAmount,
        taxLabel: sanitizeString(invForm.taxLabel || 'Tax', 40),
        taxRatePercent: calc.taxRatePercent,
        taxAmount: calc.taxAmount,
        totalWithTax: calc.totalWithTax,
        lineItems: [
          {
            description: canonicalTitle,
            quantity: 1,
            unitPrice: calc.subtotal,
            amount: calc.subtotal,
          },
        ],
        paymentTerms: sanitizeString(invForm.paymentTerms, 1200),
        notes: sanitizeString(invForm.notes, 1500),
        status: calc.derivedStatus,
        issuedDate: sanitizeString(invForm.issuedDate, 32),
        dueDate: sanitizeString(invForm.dueDate, 32),
        createdByUid: user.uid,
        createdByEmail: user.email || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (matchedPkg) {
        payload.packageId = sanitizeString(matchedPkg.id, 128);
        if (matchedPkg.packageCode) payload.packageCode = sanitizeString(matchedPkg.packageCode, 40);
        payload.packageSlug = sanitizeString(matchedPkg.slug, 120);
      }

      await runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'invoiceNumbers', invLockId);
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists()) {
          throw new Error('DUPLICATE_INVOICE_NUMBER');
        }
        tx.set(lockRef, {
          invoiceNumber: cleanInvoiceNumber,
          invoiceId: id,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'invoices', id), payload);
      });

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'invoice_created',
        entityType: 'invoice',
        entityId: id,
        bookingReference: String(payload.bookingReference),
        transactionRef: cleanInvoiceNumber,
        amount: calc.totalWithTax,
        currency: invForm.currency,
        summary: `Generated invoice ${cleanInvoiceNumber} (${formatMoney(calc.totalWithTax, invForm.currency)})`,
      });

      setInvForm((prev) => ({
        ...prev,
        bookingId: '',
        invoiceNumber: generateInvoiceNumber(),
        bookingReference: '',
        customerName: '',
        customerEmail: '',
        customerPhone: '',
        customerCountry: '',
        packageTitle: '',
        quotedAmount: '',
        advancePaid: '0',
        serviceChargeRatePercent: '0',
        notes: '',
      }));
      await onReload();
      onFlash(t('admin.finance.invoices.saved'));
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_INVOICE_NUMBER') {
        onError(`Invoice number "${cleanInvoiceNumber}" is already registered. Please generate a new number.`);
      } else {
        onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInvoiceStatus = async (inv: InvoiceRecord, nextStatus: InvoiceStatus) => {
    if (!user || !adminRole) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'invoices', inv.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'invoice_status_changed',
        entityType: 'invoice',
        entityId: inv.id,
        bookingReference: inv.bookingReference,
        transactionRef: inv.invoiceNumber,
        summary: `Updated invoice ${inv.invoiceNumber} status to ${nextStatus}`,
      });
      await onReload();
      onFlash(t('admin.finance.invoices.updated'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  // --- Provider Config Editor ---
  const [configDrafts, setConfigDrafts] = useState<Record<string, PaymentProviderConfig>>({});

  useEffect(() => {
    const next: Record<string, PaymentProviderConfig> = {};
    for (const c of mergedConfigs) {
      next[c.provider] = c;
    }
    setConfigDrafts(next);
  }, [mergedConfigs]);

  const handleSaveProvider = async (provider: PaymentMethodType) => {
    if (!user || !adminRole) return;
    const draft = configDrafts[provider];
    if (!draft) return;
    const srv = serverReadiness[provider];
    const allowEnable =
      provider === 'bank_transfer'
        ? draft.approvalStatus === 'active'
        : draft.approvalStatus === 'active' && Boolean(srv?.configured);

    if (draft.enabled && !allowEnable) {
      onError(t('admin.finance.providers.enableBlocked'));
      return;
    }

    setBusy(true);
    try {
      await setDoc(doc(db, 'paymentConfig', provider), {
        provider,
        displayName: sanitizeString(draft.displayName, 80),
        enabled: Boolean(draft.enabled && allowEnable),
        approvalStatus: draft.approvalStatus,
        supportedCurrencies: draft.supportedCurrencies,
        merchantDisplayLabel: sanitizeString(draft.merchantDisplayLabel || '', 120),
        checkoutNote: sanitizeString(draft.checkoutNote || '', 400),
        bankInstructions: sanitizeString(draft.bankInstructions || '', 1200),
        updatedAt: serverTimestamp(),
      });

      await logPaymentAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: adminRole,
        action: 'provider_config_updated',
        entityType: 'provider_config',
        entityId: provider,
        summary: `Updated payment provider metadata for ${draft.displayName} (${draft.approvalStatus}, enabled=${Boolean(draft.enabled && allowEnable)})`,
      });

      await onReload();
      onFlash(t('admin.finance.providers.saved'));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('admin.notices.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const maxPkgRev = Math.max(1, ...metrics.packageList.map((x) => x.amount));
  const maxMonthRev = Math.max(1, ...metrics.monthList.map((x) => x.amount));

  return (
    <div className="space-y-6">
      {/* Heading & Security Notice */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <h2 className="font-display text-2xl sm:text-3xl text-[#1A3C2F]">{t('admin.finance.title')}</h2>
          <p className="text-sm text-[#5A625D]">{t('admin.finance.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            exportFinanceCsv(payments, refunds, invoices);
            if (user && adminRole) {
              logPaymentAudit({
                actorUid: user.uid,
                actorEmail: user.email,
                actorRole: adminRole,
                action: 'finance_export',
                entityType: 'report',
                entityId: 'finance-csv',
                summary: `Exported finance CSV (${payments.length} payments, ${refunds.length} refunds, ${invoices.length} invoices)`,
              }).catch(() => {});
            }
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] bg-white hover:bg-[#F5F2EC] shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {t('admin.finance.charts.exportCsv')}
        </button>
      </div>

      <div className="bg-[#F5F2EC] border border-[#1A3C2F]/20 p-4 flex items-start gap-3 text-xs text-[#1C201E]">
        <ShieldCheck className="w-4 h-4 text-[#1A3C2F] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">{t('admin.finance.antiSimNotice')}</p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1 border-b border-[#1C201E]/12">
        {(['overview', 'payments', 'refunds', 'invoices', 'providers'] as FinanceSubtab[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubtab(id)}
            className={`px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              subtab === id
                ? 'border-[#1A3C2F] text-[#1A3C2F]'
                : 'border-transparent text-[#5A625D] hover:text-[#1C201E]'
            }`}
          >
            {t(`admin.finance.subtabs.${id}`)}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {subtab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              { label: t('admin.finance.kpis.totalBookingValue'), value: formatMoney(metrics.totalBookingValue, 'NPR'), accent: 'text-[#1C201E]' },
              { label: t('admin.finance.kpis.totalReceived'), value: formatMoney(metrics.totalReceived, 'NPR'), accent: 'text-[#1A3C2F]' },
              { label: 'Net Received', value: formatMoney(metrics.netReceived, 'NPR'), accent: 'text-[#14532D]' },
              { label: t('admin.finance.kpis.pendingPayments'), value: formatMoney(metrics.pendingPayments, 'NPR'), accent: 'text-[#9A6B1A]' },
              { label: t('admin.finance.kpis.refundAmounts'), value: formatMoney(metrics.refundAmounts, 'NPR'), accent: 'text-[#991B1B]' },
              { label: t('admin.finance.kpis.outstandingBalance'), value: formatMoney(metrics.outstandingBalance, 'NPR'), accent: 'text-[#1E4D6B]' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-[#1C201E]/10 p-5 space-y-2">
                <p className="text-xs text-[#5A625D]">{kpi.label}</p>
                <p className={`font-display text-2xl tabular-nums ${kpi.accent}`}>{kpi.value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#5A625D]">{t('admin.finance.kpis.approxNote')}</p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#1C201E]/10 p-6 space-y-4">
              <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.charts.packageRevenue')}</h3>
              {metrics.packageList.length === 0 ? (
                <p className="text-sm text-[#5A625D]">{t('admin.finance.charts.emptyRevenue')}</p>
              ) : (
                <div className="space-y-3">
                  {metrics.packageList.map((row) => (
                    <div key={row.name} className="space-y-1">
                      <div className="flex justify-between text-xs gap-2">
                        <span className="truncate text-[#1C201E] font-medium">{row.name}</span>
                        <span className="tabular-nums text-[#1A3C2F] shrink-0">{formatMoney(row.amount, 'NPR')}</span>
                      </div>
                      <div className="h-2 bg-[#F5F2EC] overflow-hidden">
                        <div
                          className="h-full bg-[#1A3C2F]"
                          style={{ width: `${Math.max(4, Math.round((row.amount / maxPkgRev) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#1C201E]/10 p-6 space-y-4">
              <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.charts.monthlyRevenue')}</h3>
              {metrics.monthList.length === 0 ? (
                <p className="text-sm text-[#5A625D]">{t('admin.finance.charts.emptyRevenue')}</p>
              ) : (
                <div className="space-y-3">
                  {metrics.monthList.map((row) => (
                    <div key={row.month} className="space-y-1">
                      <div className="flex justify-between text-xs gap-2">
                        <span className="tabular-nums text-[#1C201E] font-medium">{row.month}</span>
                        <span className="tabular-nums text-[#1E4D6B] shrink-0">{formatMoney(row.amount, 'NPR')}</span>
                      </div>
                      <div className="h-2 bg-[#F5F2EC] overflow-hidden">
                        <div
                          className="h-full bg-[#1E4D6B]"
                          style={{ width: `${Math.max(4, Math.round((row.amount / maxMonthRev) * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* PAYMENTS LEDGER */}
      {subtab === 'payments' && (
        <div className="space-y-8">
          <form onSubmit={handleCreatePayment} className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.payments.recordTitle')}</h3>
              <p className="text-xs text-[#5A625D] leading-relaxed">{t('admin.finance.payments.recordHint')}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.bookingSelect')}</span>
                <select
                  value={payForm.bookingId}
                  onChange={(e) => handlePrefillPaymentBooking(e.target.value)}
                  className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t('admin.finance.payments.manualBookingOption')}</option>
                  {inquiries.map((inq) => (
                    <option key={inq.id} value={inq.id}>
                      {inq.referenceCode} — {inq.fullName} ({inq.packageTitle || inq.preferredDestination || 'Nepal'})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.bookingRef')}</span>
                <input type="text" required value={payForm.bookingReference} onChange={(e) => setPayForm({ ...payForm, bookingReference: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.customerName')}</span>
                <input type="text" required value={payForm.customerName} onChange={(e) => setPayForm({ ...payForm, customerName: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.customerEmail')}</span>
                <input type="email" required value={payForm.customerEmail} onChange={(e) => setPayForm({ ...payForm, customerEmail: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.packageTitle')}</span>
                <input type="text" required value={payForm.packageTitle} onChange={(e) => setPayForm({ ...payForm, packageTitle: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.quotedAmount')}</span>
                <input type="number" min={0} step="0.01" value={payForm.quotedAmount} onChange={(e) => setPayForm({ ...payForm, quotedAmount: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.currency')}</span>
                <select value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value as CurrencyCode })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.kind')}</span>
                <select value={payForm.paymentKind} onChange={(e) => setPayForm({ ...payForm, paymentKind: e.target.value as PaymentKind })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {(['advance', 'partial', 'balance', 'full'] as PaymentKind[]).map((k) => (
                    <option key={k} value={k}>{t(`admin.finance.kinds.${k}`)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.amount')}</span>
                <input type="number" required min={0.01} step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.method')}</span>
                <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value as PaymentMethodType })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`admin.finance.methods.${m}`)}</option>)}
                </select>
              </label>
              {payForm.method === 'other_approved' && (
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.providerLabel')}</span>
                  <input type="text" value={payForm.providerLabel} onChange={(e) => setPayForm({ ...payForm, providerLabel: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
                </label>
              )}
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.transactionRef')}</span>
                <input type="text" required value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.paymentDate')}</span>
                <input type="date" required value={payForm.paymentDate} onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.notes')}</span>
                <input type="text" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer">
              {t('admin.finance.payments.submit')}
            </button>
          </form>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-[#5A625D] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={paySearch}
                onChange={(e) => setPaySearch(e.target.value)}
                placeholder={t('admin.finance.payments.searchPlaceholder')}
                className="w-full border border-[#1C201E]/20 bg-white pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select value={payMethodFilter} onChange={(e) => setPayMethodFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
              <option value="all">{t('admin.finance.payments.allMethods')}</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`admin.finance.methods.${m}`)}</option>)}
            </select>
            <select value={payStatusFilter} onChange={(e) => setPayStatusFilter(e.target.value)} className="border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
              <option value="all">{t('admin.finance.payments.allStatuses')}</option>
              {(['pending_verification', 'awaiting_bank_proof', 'verified_paid', 'failed', 'cancelled', 'partially_refunded', 'refunded'] as const).map((s) => (
                <option key={s} value={s}>{t(`admin.finance.statuses.${s}`)}</option>
              ))}
            </select>
          </div>

          {filteredPayments.length === 0 ? (
            <p className="text-sm text-[#5A625D] bg-white border border-[#1C201E]/10 p-8">{t('admin.finance.payments.empty')}</p>
          ) : (
            <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                    <th className="py-3 px-4 font-medium">{t('admin.finance.payments.colBooking')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.payments.colMethod')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.payments.colAmount')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.payments.colStatus')}</th>
                    <th className="py-3 px-4 font-medium text-right">{t('admin.finance.payments.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C201E]/8">
                  {filteredPayments.map((p) => {
                    const paidTotal = metrics.netPaidByRef.get(p.bookingReference) ?? 0;
                    const quotedNpr = toApproxNpr(p.quotedAmount, p.currency);
                    const balNpr = Math.max(0, quotedNpr - paidTotal);
                    const canBankVerify =
                      p.method === 'bank_transfer' &&
                      (p.status === 'awaiting_bank_proof' || p.status === 'pending_verification');
                    const isUnverifiedGateway =
                      p.method !== 'bank_transfer' && p.status === 'pending_verification';

                    return (
                      <tr key={p.id} className="hover:bg-[#F5F2EC]/40 align-top">
                        <td className="py-3 px-4">
                          <p className="font-mono text-xs font-semibold text-[#1A3C2F]">{p.bookingReference}</p>
                          <p className="font-medium text-[#1C201E]">{p.customerName}</p>
                          <p className="text-xs text-[#5A625D]">{p.packageTitle}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[#1C201E]">{t(`admin.finance.methods.${p.method}`)}</p>
                          <p className="font-mono text-xs text-[#5A625D]">{p.transactionRef}</p>
                          <p className="text-xs text-[#5A625D] tabular-nums">{p.paymentDate}</p>
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          <p className="font-semibold text-[#1C201E]">{formatMoney(p.amount, p.currency)}</p>
                          <p className="text-xs text-[#5A625D]">{t(`admin.finance.kinds.${p.paymentKind}`)}</p>
                          {p.quotedAmount > 0 && (
                            <p className="text-xs text-[#1E4D6B]">{t('admin.finance.payments.balanceLabel', { amount: formatMoney(balNpr, 'NPR') })}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className={`font-semibold ${getPaymentStatusColor(p.status)}`}>
                            {t(`admin.finance.statuses.${p.status}`)}
                          </p>
                          <p className="text-[#5A625D]">{t(`admin.finance.verificationSources.${p.verificationSource}`)}</p>
                          {p.verificationRef && <p className="font-mono text-[11px] text-[#5A625D]">{p.verificationRef}</p>}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-y-1">
                          {canBankVerify && (
                            <button
                              type="button"
                              onClick={() => {
                                setVerifyTarget(p);
                                setVerifyRefInput(p.transactionRef);
                                setVerifyNoteInput(p.notes || '');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              {t('admin.finance.payments.verifyBankBtn')}
                            </button>
                          )}
                          {isUnverifiedGateway && (
                            <p className="inline-flex items-center gap-1 text-[11px] text-[#9A6B1A]">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              {t('admin.finance.payments.gatewayLockedHint')}
                            </p>
                          )}
                          {(p.status === 'pending_verification' || p.status === 'awaiting_bank_proof') && (
                            <div className="flex justify-end gap-2 pt-1">
                              <button type="button" disabled={busy} onClick={() => handlePaymentStatus(p, 'failed')} className="text-[11px] text-[#991B1B] underline cursor-pointer">
                                {t('admin.finance.payments.markFailedBtn')}
                              </button>
                              <button type="button" disabled={busy} onClick={() => handlePaymentStatus(p, 'cancelled')} className="text-[11px] text-[#5A625D] underline cursor-pointer">
                                {t('admin.finance.payments.cancelBtn')}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* REFUNDS */}
      {subtab === 'refunds' && (
        <div className="space-y-8">
          <form onSubmit={handleCreateRefund} className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
            <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.refunds.createTitle')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.paymentSelect')}</span>
                <select value={refundForm.paymentId} onChange={(e) => handlePrefillRefundPayment(e.target.value)} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  <option value="">{t('admin.finance.payments.manualBookingOption')}</option>
                  {payments.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.bookingReference} — {p.transactionRef} ({formatMoney(p.amount, p.currency)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.bookingRef')}</span>
                <input type="text" required value={refundForm.bookingReference} onChange={(e) => setRefundForm({ ...refundForm, bookingReference: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.customerName')}</span>
                <input type="text" required value={refundForm.customerName} onChange={(e) => setRefundForm({ ...refundForm, customerName: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.customerEmail')}</span>
                <input type="email" required value={refundForm.customerEmail} onChange={(e) => setRefundForm({ ...refundForm, customerEmail: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.packageTitle')}</span>
                <input type="text" required value={refundForm.packageTitle} onChange={(e) => setRefundForm({ ...refundForm, packageTitle: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.amount')}</span>
                <input type="number" required min={0.01} step="0.01" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.currency')}</span>
                <select value={refundForm.currency} onChange={(e) => setRefundForm({ ...refundForm, currency: e.target.value as CurrencyCode })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.method')}</span>
                <select value={refundForm.method} onChange={(e) => setRefundForm({ ...refundForm, method: e.target.value as PaymentMethodType })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`admin.finance.methods.${m}`)}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.refundRef')}</span>
                <input type="text" required value={refundForm.refundRef} onChange={(e) => setRefundForm({ ...refundForm, refundRef: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.refunds.reason')}</span>
                <input type="text" required value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
            </div>
            <button type="submit" disabled={busy} className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer">
              {t('admin.finance.refunds.submit')}
            </button>
          </form>

          {refunds.length === 0 ? (
            <p className="text-sm text-[#5A625D] bg-white border border-[#1C201E]/10 p-8">{t('admin.finance.refunds.empty')}</p>
          ) : (
            <div className="bg-white border border-[#1C201E]/10 divide-y divide-[#1C201E]/10">
              {refunds.map((r) => (
                <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-0.5 text-sm">
                    <p className="font-mono text-xs text-[#1A3C2F]">{r.bookingReference} · {r.refundRef}</p>
                    <p className="font-medium text-[#1C201E]">{r.customerName} — {formatMoney(r.amount, r.currency)}</p>
                    <p className="text-xs text-[#5A625D]">{r.reason} · {t(`admin.finance.methods.${r.method}`)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                    <span className={`font-semibold mr-2 ${getRefundStatusColor(r.status)}`}>
                      {t(`admin.finance.refundStatuses.${r.status}`)}
                    </span>
                    {r.status === 'requested' && (
                      <>
                        <button type="button" disabled={busy} onClick={() => handleRefundStatus(r, 'approved')} className="px-3 py-1 border border-[#1E4D6B] text-[#1E4D6B] cursor-pointer">{t('admin.finance.refunds.approveBtn')}</button>
                        <button type="button" disabled={busy} onClick={() => handleRefundStatus(r, 'rejected')} className="px-3 py-1 border border-[#991B1B] text-[#991B1B] cursor-pointer">{t('admin.finance.refunds.rejectBtn')}</button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <button type="button" disabled={busy} onClick={() => handleRefundStatus(r, 'processed')} className="px-3 py-1 bg-[#1A3C2F] text-white cursor-pointer">{t('admin.finance.refunds.processBtn')}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* INVOICES */}
      {subtab === 'invoices' && (
        <div className="space-y-8">
          <form onSubmit={handleCreateInvoice} className="bg-[#F5F2EC] border border-[#1C201E]/10 p-6 space-y-4">
            <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.invoices.createTitle')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.bookingSelect')}</span>
                <select value={invForm.bookingId} onChange={(e) => handlePrefillInvoiceBooking(e.target.value)} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  <option value="">{t('admin.finance.payments.manualBookingOption')}</option>
                  {inquiries.map((inq) => (
                    <option key={inq.id} value={inq.id}>
                      {inq.referenceCode} — {inq.fullName} ({inq.packageTitle || inq.preferredDestination || 'Nepal'})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.invoiceNumber')}</span>
                <input type="text" required value={invForm.invoiceNumber} onChange={(e) => setInvForm({ ...invForm, invoiceNumber: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.bookingRef')}</span>
                <input type="text" required value={invForm.bookingReference} onChange={(e) => setInvForm({ ...invForm, bookingReference: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.customerName')}</span>
                <input type="text" required value={invForm.customerName} onChange={(e) => setInvForm({ ...invForm, customerName: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.customerEmail')}</span>
                <input type="email" required value={invForm.customerEmail} onChange={(e) => setInvForm({ ...invForm, customerEmail: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.customerPhone')}</span>
                <input type="text" value={invForm.customerPhone} onChange={(e) => setInvForm({ ...invForm, customerPhone: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.customerCountry')}</span>
                <input type="text" value={invForm.customerCountry} onChange={(e) => setInvForm({ ...invForm, customerCountry: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.packageTitle')}</span>
                <input type="text" required value={invForm.packageTitle} onChange={(e) => setInvForm({ ...invForm, packageTitle: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.currency')}</span>
                <select value={invForm.currency} onChange={(e) => setInvForm({ ...invForm, currency: e.target.value as CurrencyCode })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm">
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.quotedAmount')}</span>
                <input type="number" required min={0} step="0.01" value={invForm.quotedAmount} onChange={(e) => setInvForm({ ...invForm, quotedAmount: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.advancePaid')}</span>
                <input type="number" min={0} step="0.01" value={invForm.advancePaid} onChange={(e) => setInvForm({ ...invForm, advancePaid: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">Service Charge</span>
                  <input type="text" value={invForm.serviceChargeLabel} onChange={(e) => setInvForm({ ...invForm, serviceChargeLabel: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">Charge (%)</span>
                  <input type="number" min={0} max={50} step="0.5" value={invForm.serviceChargeRatePercent} onChange={(e) => setInvForm({ ...invForm, serviceChargeRatePercent: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.taxLabel')}</span>
                  <input type="text" value={invForm.taxLabel} onChange={(e) => setInvForm({ ...invForm, taxLabel: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.taxRate')}</span>
                  <input type="number" min={0} max={50} step="0.5" value={invForm.taxRatePercent} onChange={(e) => setInvForm({ ...invForm, taxRatePercent: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.issuedDate')}</span>
                <input type="date" required value={invForm.issuedDate} onChange={(e) => setInvForm({ ...invForm, issuedDate: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.dueDate')}</span>
                <input type="date" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm tabular-nums" />
              </label>
              <label className="block sm:col-span-2 lg:col-span-3">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.invoices.paymentTerms')}</span>
                <textarea rows={2} value={invForm.paymentTerms} onChange={(e) => setInvForm({ ...invForm, paymentTerms: e.target.value })} className="w-full border border-[#1C201E]/20 bg-white px-3 py-2 text-sm" />
              </label>
              <div className="sm:col-span-2 lg:col-span-3 bg-white border border-[#1C201E]/12 p-4 text-xs grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
                <div>
                  <span className="text-[#5A625D] block">Subtotal</span>
                  <span className="font-semibold text-[#1C201E]">{formatMoney(invoicePreview.subtotal, invForm.currency)}</span>
                </div>
                <div>
                  <span className="text-[#5A625D] block">{invForm.serviceChargeLabel || 'Service Charge'} ({invoicePreview.serviceChargeRatePercent}%)</span>
                  <span className="font-semibold text-[#1C201E]">{formatMoney(invoicePreview.serviceChargeAmount, invForm.currency)}</span>
                </div>
                <div>
                  <span className="text-[#5A625D] block">{invForm.taxLabel || 'Tax'} ({invoicePreview.taxRatePercent}%)</span>
                  <span className="font-semibold text-[#1C201E]">{formatMoney(invoicePreview.taxAmount, invForm.currency)}</span>
                </div>
                <div>
                  <span className="text-[#5A625D] block">Total</span>
                  <span className="font-semibold text-[#1A3C2F]">{formatMoney(invoicePreview.totalWithTax, invForm.currency)}</span>
                </div>
                <div>
                  <span className="text-[#5A625D] block">Balance Due</span>
                  <span className="font-semibold text-[#1E4D6B]">{formatMoney(invoicePreview.balanceDue, invForm.currency)}</span>
                </div>
                {invoicePreview.overpaymentAmount > 0 && (
                  <p className="col-span-2 sm:col-span-5 text-[#9A6B1A]">
                    Advance paid exceeds invoice total by {formatMoney(invoicePreview.overpaymentAmount, invForm.currency)}. Verify before issuing.
                  </p>
                )}
              </div>
            </div>
            <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] disabled:opacity-50 cursor-pointer">
              <FileText className="w-4 h-4" aria-hidden="true" />
              {t('admin.finance.invoices.submit')}
            </button>
          </form>

          {invoices.length === 0 ? (
            <p className="text-sm text-[#5A625D] bg-white border border-[#1C201E]/10 p-8">{t('admin.finance.invoices.empty')}</p>
          ) : (
            <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-xs text-[#5A625D]">
                    <th className="py-3 px-4 font-medium">{t('admin.finance.invoices.colInvoice')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.invoices.colCustomer')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.invoices.colTotals')}</th>
                    <th className="py-3 px-4 font-medium">{t('admin.finance.invoices.colStatus')}</th>
                    <th className="py-3 px-4 font-medium text-right">{t('admin.finance.invoices.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C201E]/8">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#F5F2EC]/40">
                      <td className="py-3 px-4">
                        <p className="font-mono text-xs font-semibold text-[#1A3C2F]">{inv.invoiceNumber}</p>
                        <p className="font-mono text-xs text-[#5A625D]">{inv.bookingReference}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#1C201E]">{inv.customerName}</p>
                        <p className="text-xs text-[#5A625D]">{inv.packageTitle}</p>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <p className="font-semibold text-[#1C201E]">{formatMoney(inv.totalWithTax, inv.currency)}</p>
                        {((inv.serviceChargeAmount ?? 0) > 0 || inv.taxAmount > 0) && (
                          <p className="text-[11px] text-[#5A625D]">
                            {(inv.serviceChargeAmount ?? 0) > 0 ? `+SC ${formatMoney(inv.serviceChargeAmount ?? 0, inv.currency)} ` : ''}
                            {inv.taxAmount > 0 ? `+Tax ${formatMoney(inv.taxAmount, inv.currency)}` : ''}
                          </p>
                        )}
                        <p className="text-xs text-[#1E4D6B]">{t('admin.finance.payments.balanceLabel', { amount: formatMoney(inv.balanceDue, inv.currency) })}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-[#1C201E]">
                        {t(`admin.finance.invoiceStatuses.${inv.status}`)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            void exportInvoiceToPdf(inv, settings).catch((err) =>
                              onError(err instanceof Error ? err.message : 'PDF export failed'),
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#1A3C2F] text-[#1A3C2F] hover:bg-[#F5F2EC] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          {t('admin.finance.invoices.downloadPdf')}
                        </button>
                        {inv.status !== 'void' && (
                          <button type="button" disabled={busy} onClick={() => handleInvoiceStatus(inv, 'void')} className="text-xs text-[#991B1B] underline cursor-pointer">
                            {t('admin.finance.invoices.markVoid')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PROVIDERS & AUDIT LOG */}
      {subtab === 'providers' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.providers.title')}</h3>
              <p className="text-xs text-[#5A625D]">{t('admin.finance.providers.subtitle')}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {mergedConfigs.map((cfg) => {
                const draft = configDrafts[cfg.provider] ?? cfg;
                const srv = serverReadiness[cfg.provider];
                const isBank = cfg.provider === 'bank_transfer';
                const serverReady = isBank || Boolean(srv?.configured);
                return (
                  <div key={cfg.provider} className="bg-white border border-[#1C201E]/10 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-lg text-[#1A3C2F]">{t(`admin.finance.methods.${cfg.provider}`)}</p>
                        <p className={`text-xs font-medium ${serverReady ? 'text-[#1A3C2F]' : 'text-[#9A6B1A]'}`}>
                          {isBank
                            ? t('admin.finance.providers.bankNote')
                            : serverReady
                              ? t('admin.finance.providers.serverReady')
                              : t('admin.finance.providers.serverMissing')}
                        </p>
                      </div>
                      <span className="text-xs font-mono text-[#5A625D]">{draft.supportedCurrencies.join(', ')}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-xs text-[#5A625D] block mb-1">{t('admin.finance.providers.approvalLabel')}</span>
                        <select
                          value={draft.approvalStatus}
                          onChange={(e) =>
                            setConfigDrafts((prev) => ({
                              ...prev,
                              [cfg.provider]: { ...draft, approvalStatus: e.target.value as ProviderApprovalStatus },
                            }))
                          }
                          className="w-full border border-[#1C201E]/20 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {(['not_configured', 'pending_approval', 'approved_inactive', 'active'] as ProviderApprovalStatus[]).map((st) => (
                            <option key={st} value={st}>{t(`admin.finance.approvalStatuses.${st}`)}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs text-[#5A625D] block mb-1">{t('admin.finance.providers.merchantLabel')}</span>
                        <input
                          type="text"
                          value={draft.merchantDisplayLabel || ''}
                          onChange={(e) =>
                            setConfigDrafts((prev) => ({
                              ...prev,
                              [cfg.provider]: { ...draft, merchantDisplayLabel: e.target.value },
                            }))
                          }
                          className="w-full border border-[#1C201E]/20 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-xs text-[#5A625D] block mb-1">{t('admin.finance.providers.checkoutNoteLabel')}</span>
                      <input
                        type="text"
                        value={draft.checkoutNote || ''}
                        onChange={(e) =>
                          setConfigDrafts((prev) => ({
                            ...prev,
                            [cfg.provider]: { ...draft, checkoutNote: e.target.value },
                          }))
                        }
                        className="w-full border border-[#1C201E]/20 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </label>

                    {isBank && (
                      <label className="block">
                        <span className="text-xs text-[#5A625D] block mb-1">{t('admin.finance.providers.bankInstructionsLabel')}</span>
                        <textarea
                          rows={2}
                          value={draft.bankInstructions || ''}
                          onChange={(e) =>
                            setConfigDrafts((prev) => ({
                              ...prev,
                              [cfg.provider]: { ...draft, bankInstructions: e.target.value },
                            }))
                          }
                          className="w-full border border-[#1C201E]/20 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-[#1C201E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.enabled}
                          disabled={!serverReady && !isBank}
                          onChange={(e) =>
                            setConfigDrafts((prev) => ({
                              ...prev,
                              [cfg.provider]: { ...draft, enabled: e.target.checked },
                            }))
                          }
                        />
                        <span>{t('admin.finance.providers.enableToggle')}</span>
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveProvider(cfg.provider)}
                        className="px-3 py-1.5 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-50"
                      >
                        {t('admin.finance.providers.saveConfig')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-[#1C201E]/10">
            <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.providers.auditTitle')}</h3>
            {auditLogs.length === 0 ? (
              <p className="text-sm text-[#5A625D] bg-white border border-[#1C201E]/10 p-6">{t('admin.finance.providers.auditEmpty')}</p>
            ) : (
              <div className="bg-white border border-[#1C201E]/10 overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1C201E]/12 bg-[#F5F2EC]/60 text-[#5A625D]">
                      <th className="py-2.5 px-4 font-medium">{t('admin.finance.providers.colTime')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('admin.finance.providers.colActor')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('admin.finance.providers.colAction')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('admin.finance.providers.colRef')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('admin.finance.providers.colSummary')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C201E]/8">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-4 tabular-nums text-[#5A625D] whitespace-nowrap">
                          {log.createdAt && typeof (log.createdAt as { toDate?: () => Date }).toDate === 'function'
                            ? (log.createdAt as { toDate: () => Date }).toDate().toISOString().slice(0, 16).replace('T', ' ')
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-[#1C201E]">{log.actorEmail}</td>
                        <td className="py-2.5 px-4 font-mono text-[#1A3C2F]">{log.action}</td>
                        <td className="py-2.5 px-4 font-mono text-[#5A625D]">{log.transactionRef || log.bookingReference || '—'}</td>
                        <td className="py-2.5 px-4 text-[#1C201E]">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bank Verification Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-[#122920]/60 flex items-center justify-center p-4" onClick={() => setVerifyTarget(null)}>
          <div className="w-full max-w-md bg-white p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1C201E]/12 pb-3">
              <h3 className="font-display text-xl text-[#1A3C2F]">{t('admin.finance.payments.verifyModalTitle')}</h3>
              <button type="button" onClick={() => setVerifyTarget(null)} className="p-1 text-[#5A625D] cursor-pointer" aria-label={t('common.close')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[#5A625D] leading-relaxed">
              {t('admin.finance.payments.verifyModalBody', {
                amount: formatMoney(verifyTarget.amount, verifyTarget.currency),
                ref: verifyTarget.bookingReference,
              })}
            </p>
            <form onSubmit={handleConfirmBankVerify} className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.verifyRefLabel')}</span>
                <input
                  type="text"
                  required
                  value={verifyRefInput}
                  onChange={(e) => setVerifyRefInput(e.target.value)}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium block mb-1">{t('admin.finance.payments.verifyNoteLabel')}</span>
                <input
                  type="text"
                  value={verifyNoteInput}
                  onChange={(e) => setVerifyNoteInput(e.target.value)}
                  className="w-full border border-[#1C201E]/20 px-3 py-2 text-sm"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setVerifyTarget(null)} className="px-4 py-2 text-xs border border-[#1C201E]/20 cursor-pointer">
                  {t('admin.contentCms.cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-medium bg-[#1A3C2F] text-white cursor-pointer disabled:opacity-50">
                  {t('admin.finance.payments.confirmVerifyBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
