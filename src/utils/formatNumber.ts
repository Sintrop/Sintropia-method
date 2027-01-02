import i18n from 'i18next';

/** Number with the thousands separator of the app language: 11,101 in English, 11.101 in Portuguese and Spanish. */
export function formatNumber(value: number): string {
  return Intl.NumberFormat(i18n.language === 'en' ? 'en-US' : 'pt-BR').format(value);
}
