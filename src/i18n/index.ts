import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import {I18nManager, Platform, Settings} from 'react-native';
import {preferences} from '@/shared/storage';
import {resolveLanguage, resources} from './resources';

export const defaultNS = 'main';

// React Native exposes localeIdentifier on Android only. On Apple platforms
// use the preferred language list, which can differ from the region setting.
const preferred =
  Platform.OS === 'ios'
    ? Settings.get('AppleLanguages')
    : I18nManager.getConstants().localeIdentifier;
const locale = resolveLanguage(
  preferences.getString('language'),
  Array.isArray(preferred) ? preferred : [preferred],
);

void i18n.use(initReactI18next).init({
  ns: [defaultNS],
  defaultNS,
  resources,
  lng: locale,
  fallbackLng: 'en',
  keySeparator: false, // Download progress messages contain literal dots.
  interpolation: {escapeValue: false},
  compatibilityJSON: 'v4',
});

export default i18n;
