import { createContext, useContext, useSyncExternalStore } from 'react';
import { formatMoney, parseMoney, type Currency } from '../../shared/money.ts';
import { en } from './words/en.ts';
import { id } from './words/id.ts';

export type Lang = 'id' | 'en';
const all = { id, en };

/** The visitor's own choice, then their browser's language, then whether their clock is set to Indonesia. */
function first(): Lang {
  try {
    const saved = localStorage.getItem('talang-lang');
    if (saved === 'id' || saved === 'en') return saved;
  } catch { /* storage can be switched off */ }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return navigator.languages.some((l) => /^(id|jv|su)\b/.test(l)) || /^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/.test(zone) ? 'id' : 'en';
}

let lang = first();
document.documentElement.lang = lang;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function setLang(to: Lang) {
  lang = to;
  document.documentElement.lang = to;
  try { localStorage.setItem('talang-lang', to); } catch { /* the choice just won't be remembered */ }
  for (const f of listeners) f();
}
export const useLang = () => useSyncExternalStore(subscribe, () => lang);
/** Every component that shows text or dates calls this, which also redraws it when the language changes. */
export const useWords = () => all[useLang()];

const format = (options: Intl.DateTimeFormatOptions, at: string) => new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-AU', options).format(new Date(at));
export const day = (d: string | null) => (d ? format({ day: 'numeric', month: 'short', timeZone: 'UTC' }, d) : '');
export const when = (iso: string) => format({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(lang === 'id' && { hourCycle: 'h23' }) }, iso);
export const hours = (minutes: number) => all[lang].hours(Math.floor(minutes / 60), minutes % 60);
/** Hundredths as they are written here: 250 is "2,5" in Indonesian and "2.5" in English. */
export const hundredths = (n: number) => (lang === 'id' ? String(n / 100).replace('.', ',') : String(n / 100));
export const percent = (bp: number) => `${hundredths(bp)}%`;

/** The currency of the business on screen. It has nothing to do with the language the visitor reads. */
export const CurrencyOf = createContext<Currency>('AUD');
export function useMoney() {
  const currency = useContext(CurrencyOf);
  return {
    currency, money: (cents: number) => formatMoney(cents, currency), read: (text: string) => parseMoney(text, currency),
    /** How an amount looks inside an input. */
    plain: (cents: number) => (currency === 'IDR' ? cents.toLocaleString('id-ID') : (cents / 100).toFixed(2)),
    example: currency === 'IDR' ? '150.000' : '120.50',
  };
}

export function LangSwitch() {
  const now = useLang();
  return (
    <div className="lang" role="group" aria-label={all[now].language}>
      <button aria-pressed={now === 'id'} lang="id" onClick={() => setLang('id')}>Indonesia</button>
      <button aria-pressed={now === 'en'} lang="en" onClick={() => setLang('en')}>English</button>
    </div>
  );
}
