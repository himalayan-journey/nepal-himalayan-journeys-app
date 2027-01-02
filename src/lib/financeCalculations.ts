import {
  CurrencyCode,
  FinancialPaymentRecord,
  InvoiceLineItem,
  InvoiceStatus,
  PaymentMethodType,
  RefundRecord,
} from '../types';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = ['NPR', 'USD', 'EUR', 'GBP', 'INR'];

export const SUPPORTED_PAYMENT_METHODS: readonly PaymentMethodType[] = [
  'bank_transfer',
  'international_card',
  'stripe',
  'esewa',
  'khalti',
  'fonepay',
  'other_approved',
];

export const MAX_FINANCIAL_AMOUNT = 100_000_000;
export const MAX_TAX_OR_CHARGE_PERCENT = 50;
export const MAX_TRAVELERS = 80;

export function roundMoney(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function isSupportedCurrencyCode(val: unknown): val is CurrencyCode {
  return typeof val === 'string' && (SUPPORTED_CURRENCIES as readonly string[]).includes(val);
}

export function isSupportedPaymentMethod(val: unknown): val is PaymentMethodType {
  return typeof val === 'string' && (SUPPORTED_PAYMENT_METHODS as readonly string[]).includes(val);
}

export function makeInvoiceNumberLockId(invoiceNumber: string): string {
  const cleaned = invoiceNumber
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `invnum_${cleaned || 'invoice'}`;
}

export interface InvoiceCalculationInput {
  subtotal?: number;
  lineItems?: InvoiceLineItem[];
  serviceChargeRatePercent?: number;
  taxRatePercent?: number;
  advancePaid?: number;
  currency: CurrencyCode;
}

export interface InvoiceCalculationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  subtotal: number;
  serviceChargeRatePercent: number;
  serviceChargeAmount: number;
  taxableBase: number;
  taxRatePercent: number;
  taxAmount: number;
  totalWithTax: number;
  advancePaid: number;
  balanceDue: number;
  overpaymentAmount: number;
  derivedStatus: InvoiceStatus;
}

/**
 * Shared, deterministic calculation for quotations and invoices.
 * Service charge applies to subtotal; tax (e.g. VAT) applies to (subtotal + service charge).
 */
export function calculateInvoiceTotals(input: InvoiceCalculationInput): InvoiceCalculationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isSupportedCurrencyCode(input.currency)) {
    errors.push(`Unsupported currency "${String(input.currency)}".`);
  }

  let subtotal = 0;
  if (Array.isArray(input.lineItems) && input.lineItems.length > 0) {
    for (const item of input.lineItems) {
      const qty = Number(item.quantity);
      const unit = Number(item.unitPrice);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1000) {
        errors.push(`Invalid line item quantity for "${item.description || 'item'}".`);
      } else if (!Number.isFinite(unit) || unit < 0 || unit > MAX_FINANCIAL_AMOUNT) {
        errors.push(`Invalid line item unit price for "${item.description || 'item'}".`);
      } else {
        subtotal += roundMoney(qty * unit);
      }
    }
    subtotal = roundMoney(subtotal);
  } else {
    const rawSub = Number(input.subtotal ?? 0);
    if (!Number.isFinite(rawSub) || rawSub < 0 || rawSub > MAX_FINANCIAL_AMOUNT) {
      errors.push('Subtotal must be a finite number between 0 and 100,000,000.');
    } else {
      subtotal = roundMoney(rawSub);
    }
  }

  const rawServicePct = Number(input.serviceChargeRatePercent ?? 0);
  if (!Number.isFinite(rawServicePct) || rawServicePct < 0 || rawServicePct > MAX_TAX_OR_CHARGE_PERCENT) {
    errors.push(`Service charge rate must be between 0% and ${MAX_TAX_OR_CHARGE_PERCENT}%.`);
  }
  const serviceChargeRatePercent = Number.isFinite(rawServicePct)
    ? Math.max(0, Math.min(MAX_TAX_OR_CHARGE_PERCENT, roundMoney(rawServicePct)))
    : 0;

  const rawTaxPct = Number(input.taxRatePercent ?? 0);
  if (!Number.isFinite(rawTaxPct) || rawTaxPct < 0 || rawTaxPct > MAX_TAX_OR_CHARGE_PERCENT) {
    errors.push(`Tax rate must be between 0% and ${MAX_TAX_OR_CHARGE_PERCENT}%.`);
  }
  const taxRatePercent = Number.isFinite(rawTaxPct)
    ? Math.max(0, Math.min(MAX_TAX_OR_CHARGE_PERCENT, roundMoney(rawTaxPct)))
    : 0;

  const rawAdvance = Number(input.advancePaid ?? 0);
  if (!Number.isFinite(rawAdvance) || rawAdvance < 0 || rawAdvance > MAX_FINANCIAL_AMOUNT) {
    errors.push('Advance paid must be a finite non-negative amount.');
  }
  const advancePaid = Number.isFinite(rawAdvance) ? Math.max(0, roundMoney(rawAdvance)) : 0;

  const serviceChargeAmount = roundMoney(subtotal * (serviceChargeRatePercent / 100));
  const taxableBase = roundMoney(subtotal + serviceChargeAmount);
  const taxAmount = roundMoney(taxableBase * (taxRatePercent / 100));
  const totalWithTax = roundMoney(taxableBase + taxAmount);
  const balanceDue = Math.max(0, roundMoney(totalWithTax - advancePaid));
  const overpaymentAmount = Math.max(0, roundMoney(advancePaid - totalWithTax));

  if (overpaymentAmount > 0) {
    warnings.push(
      `Advance paid (${advancePaid}) exceeds invoice total (${totalWithTax}) by ${overpaymentAmount}. Review overpayment or refund eligibility.`,
    );
  }
  if (subtotal === 0) {
    warnings.push('Subtotal is 0. Confirm whether this is a zero-value draft or awaiting final quote.');
  }

  const derivedStatus: InvoiceStatus =
    balanceDue === 0 && totalWithTax > 0 ? 'paid' : advancePaid > 0 ? 'partially_paid' : 'issued';

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    subtotal,
    serviceChargeRatePercent,
    serviceChargeAmount,
    taxableBase,
    taxRatePercent,
    taxAmount,
    totalWithTax,
    advancePaid,
    balanceDue,
    overpaymentAmount,
    derivedStatus,
  };
}

export interface PaymentValidationInput {
  amount: number;
  quotedAmount?: number;
  currency: unknown;
  method: unknown;
  transactionRef: string;
  customerEmail: string;
  bookingReference: string;
}

export function validatePaymentInput(input: PaymentValidationInput): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  const amt = Number(input.amount);
  if (!Number.isFinite(amt) || amt <= 0 || amt > MAX_FINANCIAL_AMOUNT) {
    errors.push('Payment amount must be greater than 0 and within allowed limits.');
  }

  if (input.quotedAmount !== undefined) {
    const quoted = Number(input.quotedAmount);
    if (!Number.isFinite(quoted) || quoted < 0 || quoted > MAX_FINANCIAL_AMOUNT) {
      errors.push('Quoted amount must be a valid non-negative number.');
    } else if (quoted > 0 && Number.isFinite(amt) && amt > quoted) {
      warnings.push('Payment amount exceeds the quoted booking amount.');
    }
  }

  if (!isSupportedCurrencyCode(input.currency)) {
    errors.push(`Unsupported currency "${String(input.currency)}".`);
  }

  if (!isSupportedPaymentMethod(input.method)) {
    errors.push(`Unsupported payment method "${String(input.method)}".`);
  }

  const ref = String(input.transactionRef || '').trim();
  if (ref.length < 3 || ref.length > 120) {
    errors.push('Transaction reference must be between 3 and 120 characters.');
  }

  const bookingRef = String(input.bookingReference || '').trim();
  if (!/^[A-Za-z0-9-]{3,40}$/.test(bookingRef)) {
    errors.push('Booking reference must be 3–40 letters, numbers, or hyphens.');
  }

  const email = String(input.customerEmail || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    errors.push('A valid customer email address is required.');
  }

  return { valid: errors.length === 0, errors, warnings };
}

export interface RefundValidationInput {
  amount: number;
  currency: unknown;
  payment?: Pick<FinancialPaymentRecord, 'id' | 'amount' | 'currency' | 'status'> | null;
  existingRefunds: Array<Pick<RefundRecord, 'paymentId' | 'amount' | 'currency' | 'status'>>;
}

export function validateRefundRequest(input: RefundValidationInput): {
  valid: boolean;
  errors: string[];
  remainingRefundable?: number;
} {
  const errors: string[] = [];
  const amt = Number(input.amount);
  if (!Number.isFinite(amt) || amt <= 0 || amt > MAX_FINANCIAL_AMOUNT) {
    errors.push('Refund amount must be greater than 0.');
  }
  if (!isSupportedCurrencyCode(input.currency)) {
    errors.push(`Unsupported refund currency "${String(input.currency)}".`);
  }

  if (!input.payment) {
    return { valid: errors.length === 0, errors };
  }

  if (input.payment.status !== 'verified_paid' && input.payment.status !== 'partially_refunded') {
    errors.push(
      `Only verified or partially refunded payments can be refunded (current status: ${input.payment.status}).`,
    );
  }

  if (input.payment.currency !== input.currency) {
    errors.push(
      `Refund currency (${String(input.currency)}) must match original payment currency (${input.payment.currency}).`,
    );
  }

  const alreadyRefunded = input.existingRefunds
    .filter(
      (r) =>
        r.paymentId === input.payment!.id &&
        (r.status === 'requested' || r.status === 'approved' || r.status === 'processed') &&
        r.currency === input.payment!.currency,
    )
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const remainingRefundable = Math.max(0, roundMoney(input.payment.amount - alreadyRefunded));
  if (Number.isFinite(amt) && amt > remainingRefundable) {
    errors.push(
      `Refund amount (${amt}) exceeds remaining refundable balance (${remainingRefundable} ${input.payment.currency}).`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    remainingRefundable,
  };
}

export function validateBookingDates(input: {
  travelDate?: string;
  altTravelDate?: string;
  travelEndDate?: string;
  todayIso?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const today = input.todayIso || new Date().toISOString().slice(0, 10);

  if (input.travelDate && input.travelDate < today) {
    errors.push('Preferred travel date cannot be in the past.');
  }
  if (input.altTravelDate && input.altTravelDate < today) {
    errors.push('Alternative travel date cannot be in the past.');
  }
  if (input.travelDate && input.travelEndDate && input.travelEndDate < input.travelDate) {
    errors.push('End date cannot be earlier than the start date.');
  }
  return { valid: errors.length === 0, errors };
}

export type BookingPriceStatus = 'estimated' | 'confirmed' | 'on_request';

export function deriveBookingPriceStatus(input: {
  quotationAmount?: number;
  approvedUnitPrice?: number;
}): BookingPriceStatus {
  if (typeof input.quotationAmount === 'number' && Number.isFinite(input.quotationAmount) && input.quotationAmount > 0) {
    return 'confirmed';
  }
  if (typeof input.approvedUnitPrice === 'number' && Number.isFinite(input.approvedUnitPrice) && input.approvedUnitPrice > 0) {
    return 'estimated';
  }
  return 'on_request';
}

export function buildBookingFingerprint(input: {
  mode: string;
  email: string;
  packageRef: string;
  travelDate?: string;
}): string {
  return [
    input.mode.trim().toLowerCase(),
    input.email.trim().toLowerCase(),
    input.packageRef.trim().toLowerCase(),
    (input.travelDate || '').trim(),
  ].join('|');
}

export function isDuplicateBookingFingerprint(
  recentEntries: Array<{ fingerprint: string; ts: number }>,
  candidateFingerprint: string,
  nowMs = Date.now(),
  windowMs = 5 * 60 * 1000,
): boolean {
  return recentEntries.some(
    (entry) => entry.fingerprint === candidateFingerprint && nowMs - entry.ts < windowMs,
  );
}
