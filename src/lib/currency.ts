import { CurrencyCode, DifficultyLevel, TravelPackage } from '../types';
import { CurrencyCodeEnum, PricingSummary } from '../types/masterData';

/**
 * Single Source of Truth exchange rates relative to NPR (1 unit of currency = N NPR).
 * Indicative display and approximate reporting conversions only — confirm exact
 * bank/settlement rates in writing on final quotations and invoices.
 */
export const EXCHANGE_RATES_TO_NPR: Record<CurrencyCode, number> = {
  NPR: 1,
  USD: 134,
  EUR: 145,
  GBP: 170,
  INR: 1.6,
};

export const CURRENCY_META: Record<
  CurrencyCode,
  { code: CurrencyCode; symbol: string; label: string; rateFromNpr: number }
> = {
  NPR: { code: CurrencyCodeEnum.NPR, symbol: 'NPR', label: 'NPR (रु)', rateFromNpr: 1 },
  USD: { code: CurrencyCodeEnum.USD, symbol: 'USD', label: 'USD ($)', rateFromNpr: 1 / EXCHANGE_RATES_TO_NPR.USD },
  EUR: { code: CurrencyCodeEnum.EUR, symbol: 'EUR', label: 'EUR (€)', rateFromNpr: 1 / EXCHANGE_RATES_TO_NPR.EUR },
  GBP: { code: CurrencyCodeEnum.GBP, symbol: 'GBP', label: 'GBP (£)', rateFromNpr: 1 / EXCHANGE_RATES_TO_NPR.GBP },
  INR: { code: CurrencyCodeEnum.INR, symbol: 'INR', label: 'INR (₹)', rateFromNpr: 1 / EXCHANGE_RATES_TO_NPR.INR },
};

export const CURRENCY_CODES: CurrencyCode[] = ['NPR', 'USD', 'EUR', 'GBP', 'INR'];

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = CURRENCY_CODES.map(
  (code) => ({
    code,
    label: CURRENCY_META[code].label,
  }),
);

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && CURRENCY_CODES.includes(value as CurrencyCode);
}

export function normalizeCurrencyCode(value?: string | null): CurrencyCode {
  if (isSupportedCurrency(value)) return value;
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return isSupportedCurrency(upper) ? upper : 'NPR';
}

export function toApproxNpr(amount: number, currency: CurrencyCode = 'NPR'): number {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * (EXCHANGE_RATES_TO_NPR[currency] ?? 1));
}

export function convertCurrency(
  amount: number,
  fromCurrency: CurrencyCode = 'NPR',
  toCurrency: CurrencyCode = 'NPR',
): number {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  if (fromCurrency === toCurrency) return num;
  const inNpr = num * (EXCHANGE_RATES_TO_NPR[fromCurrency] ?? 1);
  const targetRate = EXCHANGE_RATES_TO_NPR[toCurrency] ?? 1;
  return inNpr / targetRate;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'NPR'): string {
  const safe = Number(amount);
  const num = Number.isFinite(safe) ? Math.round(safe * 100) / 100 : 0;
  return `${currency} ${num.toLocaleString('en-US', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatIndicativePrice(
  amount: number,
  displayCurrency: CurrencyCode,
  sourceCurrency: CurrencyCode = 'NPR',
): string {
  const meta = CURRENCY_META[displayCurrency] ?? CURRENCY_META.NPR;
  const isApprox = displayCurrency !== sourceCurrency;
  const converted = Math.round(convertCurrency(amount, sourceCurrency, displayCurrency));
  if (!isApprox) {
    return `${meta.symbol} ${converted.toLocaleString('en-US')}`;
  }
  return `~${meta.symbol} ${converted.toLocaleString('en-US')}`;
}

export interface PricedCatalogItem {
  indicativePriceNpr: number;
  priceCurrency?: CurrencyCode;
  priceVerified?: boolean;
  difficulty?: DifficultyLevel | 'Not Applicable';
}

export function resolvePackagePricing(
  item: Pick<TravelPackage | PricedCatalogItem, 'indicativePriceNpr' | 'priceCurrency' | 'priceVerified'>,
  displayCurrency: CurrencyCode,
): PricingSummary {
  const sourceCurrency = normalizeCurrencyCode(item.priceCurrency);
  const baseAmount = Number.isFinite(Number(item.indicativePriceNpr))
    ? Number(item.indicativePriceNpr)
    : 0;
  const isApproximateConversion = displayCurrency !== sourceCurrency;
  const displayAmount = Math.round(convertCurrency(baseAmount, sourceCurrency, displayCurrency));
  return {
    baseAmount,
    sourceCurrency,
    displayAmount,
    displayCurrency,
    approxNpr: toApproxNpr(baseAmount, sourceCurrency),
    formatted: formatIndicativePrice(baseAmount, displayCurrency, sourceCurrency),
    isApproximateConversion,
    isPriceVerified: Boolean(item.priceVerified && baseAmount > 0),
  };
}

export function formatPackagePrice(
  item: Pick<TravelPackage | PricedCatalogItem, 'indicativePriceNpr' | 'priceCurrency' | 'priceVerified'>,
  displayCurrency: CurrencyCode,
): string {
  return resolvePackagePricing(item, displayCurrency).formatted;
}
