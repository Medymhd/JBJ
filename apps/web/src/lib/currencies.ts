import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from './api';
import { formatMoney, formatMoneyExact } from './format';
import type { Currencies } from './types';

export const CURRENCIES_KEY = ['giving', 'currencies'] as const;

/** The member's giving currencies, their effective currency and the treasurer's published KES rates. */
export function useCurrencies() {
  return useQuery({
    queryKey: CURRENCIES_KEY,
    queryFn: async (): Promise<Currencies> => unwrap(await api.GET('/api/giving/currencies')),
    staleTime: 60_000
  });
}

/** Narrow currency symbol for input prefixes: KSh, £, $, €, AED, R … */
export function currencySymbol(currency: string) {
  try {
    const parts = new Intl.NumberFormat('en-KE', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

/** KES cents → cents in another currency at the published KES-per-one-unit rate. Falls back to KES when no rate exists. */
export function fromKes(minorKes: number, currency: string, rates: Record<string, number> | undefined) {
  if (!currency || currency === 'KES' || !rates) return { minor: minorKes, currency: 'KES', converted: false as const };
  const rate = rates[currency];
  if (!rate || rate <= 0) return { minor: minorKes, currency: 'KES', converted: false as const };
  return { minor: Math.round(minorKes / rate), currency, converted: true as const };
}

/** Converts cents between two currencies using KES-per-unit rates (KES is always 1). Null when a rate is missing. */
export function convertMinor(minor: number, from: string, to: string, rates: Record<string, number> | undefined): number | null {
  if (from === to) return minor;
  const all: Record<string, number> = { KES: 1, ...(rates ?? {}) };
  const fromRate = all[from];
  const toRate = all[to];
  if (!fromRate || !toRate) return null;
  return Math.round((minor * fromRate) / toRate);
}

/**
 * A ledger amount (KES cents) as the member sees it: in their effective currency
 * when a rate exists, otherwise in KES. `approx` prefixes "≈" when converted so a
 * converted figure never pretends the books are kept in that currency.
 */
export function displayKes(
  minorKes: number,
  currencies: Pick<Currencies, 'preferred' | 'rates'> | undefined,
  options: { approx?: boolean; exact?: boolean } = {}
) {
  const preferred = currencies?.preferred ?? 'KES';
  const converted = fromKes(minorKes, preferred, currencies?.rates);
  const text = options.exact ? formatMoneyExact(converted.minor, converted.currency) : formatMoney(converted.minor, converted.currency);
  return converted.converted && options.approx ? `≈ ${text}` : text;
}
