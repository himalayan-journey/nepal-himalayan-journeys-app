import { CurrencyCode } from '../types';

/**
 * Indicative conversion rates relative to 1 NPR.
 * Clearly labeled in the UI as approximate display conversions only.
 */
const RATES_FROM_NPR: Record<CurrencyCode, { symbol: string; rate: number; label: string }> = {
  NPR: { symbol: 'NPR', rate: 1, label: 'NPR (रु)' },
  USD: { symbol: 'USD', rate: 1 / 134, label: 'USD ($)' },
  EUR: { symbol: 'EUR', rate: 1 / 145, label: 'EUR (€)' },
  GBP: { symbol: 'GBP', rate: 1 / 170, label: 'GBP (£)' },
  INR: { symbol: 'INR', rate: 1 / 1.6, label: 'INR (₹)' },
};

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = (
  Object.keys(RATES_FROM_NPR) as CurrencyCode[]
).map((code) => ({
  code,
  label: RATES_FROM_NPR[code].label,
}));

export function formatIndicativePrice(amountNpr: number, currency: CurrencyCode): string {
  const entry = RATES_FROM_NPR[currency] ?? RATES_FROM_NPR.NPR;
  const converted = Math.round(amountNpr * entry.rate);
  if (currency === 'NPR') {
    return `NPR ${converted.toLocaleString('en-US')}`;
  }
  return `~${entry.symbol} ${converted.toLocaleString('en-US')}`;
}
