import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { Currency, Rate } from './types';
import { locale } from '../i18n';

export const CURRENCIES: Currency[] = ['BYN', 'USD', 'EUR', 'RUB'];
const STORAGE_KEY = 'bf-currency';

function readInitial(): Currency {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && (CURRENCIES as string[]).includes(saved)) return saved as Currency;
  } catch {
    // storage unavailable: default currency
  }
  return 'BYN';
}

let current: Currency = readInitial();
const listeners = new Set<() => void>();

export function setCurrency(c: Currency): void {
  if (c === current) return;
  current = c;
  try {
    window.localStorage.setItem(STORAGE_KEY, c);
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const getCurrency = () => current;

export function fmtCurrency(amount: number, currency: Currency): string {
  return (
    amount.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
    ' ' +
    currency
  );
}

/**
 * Display currency chosen by the visitor and the exchange rates (BYN per unit).
 * Prices are stored and charged in BYN; other currencies are shown for reference
 * and fixed in the order at the moment of payment.
 */
export function useCurrency() {
  const currency = useSyncExternalStore(subscribe, getCurrency, getCurrency);
  const rates = useQuery({
    queryKey: ['currency-rates'],
    queryFn: () => api.get<{ base: 'BYN'; rates: Rate[] }>('/currency/rates'),
    staleTime: 10 * 60_000,
  });
  const rateOf = (c: Currency) =>
    c === 'BYN' ? 1 : (rates.data?.rates.find((r) => r.code === c)?.rate ?? null);
  /** Formats a BYN amount in the selected currency (falls back to BYN until rates load). */
  const price = (byn: string | number): string => {
    const n = Number(byn);
    const rate = rateOf(currency);
    if (currency === 'BYN' || !rate) return fmtCurrency(n, 'BYN');
    return fmtCurrency(Math.round((n / rate) * 100) / 100, currency);
  };
  return { currency, setCurrency, rates: rates.data?.rates ?? [], rateOf, price };
}
