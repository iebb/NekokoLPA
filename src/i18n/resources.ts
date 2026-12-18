import {main as en} from './en';
import {main as ja} from './ja';
import {main as ko} from './ko';
import {main as zh} from './zh';
import {main as es} from './es';
import {main as ru} from './ru';
import {main as ar} from './ar';
import overridesData from './overrides.json';

export const catalogs = {en, ja, ko, zh, es, ru, ar};
export const languages = Object.keys(catalogs);

// Keep variant-specific wording separate from the shared translations.
const overrides: Record<string, {main?: Record<string, string>}> = overridesData;
export const resources = Object.fromEntries(
  Object.entries(catalogs).map(([language, main]) => [
    language,
    {main: {...main, ...overrides[language]?.main}},
  ]),
);

export function resolveLanguage(saved: string | undefined, preferred: unknown[]): string {
  for (const locale of [saved, ...preferred]) {
    if (typeof locale !== 'string') continue;
    const language = locale.split(/[-_]/)[0].toLowerCase();
    if (languages.includes(language)) return language;
  }
  return 'en';
}
