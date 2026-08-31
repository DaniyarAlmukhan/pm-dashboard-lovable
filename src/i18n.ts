import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ru from './locales/ru.json';

/**
 * Прототип однорусскоязычный — переводы вшиты в бандл, без рантайм-фетча по HTTP
 * (в отличие от основного приложения, которому нужны RU/KK/EN и сендбокс-префикс).
 */
i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru } },
  lng: 'ru',
  fallbackLng: 'ru',
  interpolation: { escapeValue: false },
});

export default i18n;
