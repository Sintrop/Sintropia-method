import i18next from 'i18next';

/** Languages the app and its reports are written in. */
export type Lang = 'pt' | 'en' | 'es';

export const LANGS: Lang[] = ['pt', 'en', 'es'];

export function toLang(value?: string | null): Lang {
  const code = (value ?? '').slice(0, 2).toLowerCase();
  return code === 'en' || code === 'es' ? code : 'pt';
}

/** Language currently selected in the app. */
export function appLang(): Lang {
  return toLang(i18next.language);
}

const SEPARATORS: Record<Lang, { group: string; decimal: string }> = {
  pt: { group: '.', decimal: ',' },
  es: { group: '.', decimal: ',' },
  en: { group: ',', decimal: '.' },
};

/** Number with a fixed count of decimals and the separators of the language. */
export function num(n: number, digits = 0, lang: Lang = appLang()): string {
  const { group, decimal } = SEPARATORS[lang];
  const fixed = Math.abs(n).toFixed(digits);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${n < 0 ? '-' : ''}${grouped}${dec ? `${decimal}${dec}` : ''}`;
}

/**
 * Date from an ISO string (yyyy-mm-dd or yyyy-mm): day first in Portuguese and
 * Spanish, ISO order in English so it reads the same everywhere.
 */
export function dateText(iso?: string | null, lang: Lang = appLang()): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (lang === 'en') return d ? `${y}-${m}-${d}` : `${y}-${m}`;
  return d ? `${d}/${m}/${y}` : `${m}/${y}`;
}

/** Same as dateText, for a Date. */
export function dateOf(date: Date, lang: Lang = appLang()): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return dateText(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, lang);
}
