import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type { ResourceLanguage } from "i18next";
import arRaw from "./locales/ar/translation.json?raw";
import enRaw from "./locales/en/translation.json?raw";

export const supportedLanguages = ["en", "ar"] as const;
export type SupportedLanguage = (typeof supportedLanguages)[number];

export const defaultLanguage: SupportedLanguage = "en";

const resources = {
  ar: { translation: JSON.parse(arRaw) as ResourceLanguage },
  en: { translation: JSON.parse(enRaw) as ResourceLanguage },
};

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    fallbackLng: defaultLanguage,
    interpolation: { escapeValue: false },
    lng: defaultLanguage,
    resources,
  });
}

export function isSupportedLanguage(value: string): value is SupportedLanguage {
  return (supportedLanguages as readonly string[]).includes(value);
}

export default i18n;
