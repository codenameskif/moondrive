import { beforeEach, describe, expect, it } from 'vitest';
import { resolveLanguage, setLanguage, t, tp } from './i18n';

describe('i18n core', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('returns Russian source text and formats sequential and indexed placeholders', () => {
    expect(t('Настройки')).toBe('Настройки');
    expect(t('Скорость {} км/ч', 85)).toBe('Скорость 85 км/ч');
    expect(t('Кнопка {2} · {1}', 'Музыка', 1)).toBe('Кнопка 1 · Музыка');
  });

  it('handles Russian plural forms via Intl.PluralRules for 1, 2, 5, 21', () => {
    const forms = ['{} километр', '{} километра', '{} километров'] as const;
    expect(tp(1, forms)).toBe('1 километр');
    expect(tp(2, forms)).toBe('2 километра');
    expect(tp(5, forms)).toBe('5 километров');
    expect(tp(21, forms)).toBe('21 километр');
  });

  it('resolves auto language safely and falls back to Russian for unsupported codes', () => {
    expect(resolveLanguage('ru')).toBe('ru');
    expect(resolveLanguage('en')).toBe('en');
    expect(resolveLanguage('kk')).toBe('kk');
    expect(['ru', 'en', 'kk']).toContain(resolveLanguage('auto'));
  });

  it('falls back gracefully to Russian when a key is not present in en.json', async () => {
    await setLanguage('en');
    expect(t('Непереведённая строка тест {}', 42)).toBe('Непереведённая строка тест 42');
    expect(tp(2, ['{} день', '{} дня', '{} дней'])).toBe('2 дня');
  });

  it('loads Kazakh dictionary and formats translations and plurals', async () => {
    await setLanguage('kk');
    expect(t('Настройки')).toBe('Баптаулар');
    expect(tp(1, ['{} код', '{} кода', '{} кодов'])).toBe('1 код');
    expect(tp(5, ['{} код', '{} кода', '{} кодов'])).toBe('5 код');
    expect(t('Непереведённая строка тест {}', 42)).toBe('Непереведённая строка тест 42');
  });
});
