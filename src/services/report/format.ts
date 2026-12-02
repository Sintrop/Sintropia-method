import i18next from 'i18next';
import {
  Lang,
  dateOf as coreDateOf,
  dateText as coreDateText,
  num as coreNum,
  toLang,
} from '@sintrop/sintropia-method';

export { LANGS, toLang } from '@sintrop/sintropia-method';
export type { Lang } from '@sintrop/sintropia-method';

/** Language currently selected in the app. */
export function appLang(): Lang {
  return toLang(i18next.language);
}

/** The method's formatters, in the app language unless another is given. */
export const num = (n: number, digits = 0, lang: Lang = appLang()) => coreNum(n, digits, lang);
export const dateText = (iso?: string | null, lang: Lang = appLang()) => coreDateText(iso, lang);
export const dateOf = (date: Date, lang: Lang = appLang()) => coreDateOf(date, lang);
