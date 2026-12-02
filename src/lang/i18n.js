import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en/en.json';
import pt from './pt/pt.json';
import es from './es/es.json';

const resources = {
  en,
  pt,
  es,
};

i18n.use(initReactI18next).init({
  resources,
  lng: 'pt',
  fallbackLng: 'pt',
  interpolation: { escapeValue: false },
});

export default { i18n };
