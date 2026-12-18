/// <reference types="jest" />
import {createInstance} from 'i18next';
import {PRESET_COLORS} from '@/shared/theme/presetColors';
import {catalogs, languages, resolveLanguage, resources} from '../resources';

describe('language selection', () => {
  it('prefers the explicit selection to the device language', () => {
    expect(resolveLanguage('ko', ['ja-JP'])).toBe('ko');
  });

  it('recognizes Android locale IDs and ordered Apple language tags', () => {
    expect(resolveLanguage(undefined, ['es_MX'])).toBe('es');
    expect(resolveLanguage(undefined, ['de-DE', 'zh-Hans-CN', 'en'])).toBe('zh');
    expect(resolveLanguage('xx', [null, 'ja-JP'])).toBe('ja');
    expect(resolveLanguage(undefined, ['de', undefined])).toBe('en');
  });
});

const keys = Object.keys(catalogs.en).sort();
const placeholders = (text: string) => (text.match(/{{[^}]+}}/g) ?? []).sort();

describe.each(Object.entries(catalogs))('%s catalog', (language, catalog) => {
  it('contains every message and preserves all interpolation variables', () => {
    expect(Object.keys(catalog).sort()).toEqual(keys);
    for (const [key, text] of Object.entries(catalog)) {
      expect(text.trim()).not.toBe('');
      expect({key, variables: placeholders(text)}).toEqual({
        key,
        variables: placeholders(catalogs.en[key as keyof typeof catalogs.en]),
      });
    }
  });

  it('resolves dynamic keys and dotted progress messages without English fallback', async () => {
    const i18n = createInstance();
    await i18n.init({resources, lng: language, fallbackLng: false, keySeparator: false});
    for (const code of languages) {
      const key = `settings_item_language_${code}` as keyof typeof catalogs.en;
      expect(i18n.t(`main:${key}`)).toBe(catalogs.en[key]);
    }
    for (const {label} of PRESET_COLORS) {
      expect(i18n.exists(`main:color_${label.toLowerCase()}`)).toBe(true);
    }
    const message = i18n.t('main:progress_download.step8.load_bpp', {progress: 17, total: 91});
    expect(message).toContain('17');
    expect(message).toContain('91');
    expect(i18n.t('main:download_installing_on', {target: 'Reader42'})).toContain('Reader42');
  });
});
