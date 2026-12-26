import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { en } from '../src/en';
import { setLanguage, t, tKnown } from '../src/i18n';
import { format, formatDuration, formatLength } from '../src/text';
import { indonesianIn } from './words';

afterEach(() => setLanguage('id'));
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

const read = (folder: string) => {
  const from = new URL(folder, import.meta.url);
  return readdirSync(from)
    .filter((name) => /\.tsx?$/.test(name) && name !== 'en.ts')
    .map((name) => [name, readFileSync(new URL(name, from), 'utf8')] as const);
};

test('Indonesian is the text in the code, English comes from the dictionary', () => {
  expect(t('Batalkan')).toBe('Batalkan');
  setLanguage('en');
  expect(t('Batalkan')).toBe('Cancel');
});
test('values are filled in', () => {
  expect(t('Selesai dalam {time}.', { time: '5 detik' })).toBe('Selesai dalam 5 detik.');
  setLanguage('en');
  expect(t('Selesai dalam {time}.', { time: '5 s' })).toBe('Done in 5 s.');
});
test('numbers and times follow the language', () => {
  expect([format(1234.5), formatLength(0.5, 'cm'), formatDuration(12)]).toEqual([
    '1.234,5',
    '0,05',
    '12 detik',
  ]);
  setLanguage('en');
  expect([format(1234.5), formatLength(0.5, 'cm'), formatDuration(12)]).toEqual(['1,234.5', '0.05', '12 s']);
});
test('text that was stored or comes from elsewhere is translated when it is known', () => {
  setLanguage('en');
  expect(tKnown('Font ini tidak punya huruf: ж :')).toBe('This font has no letter for: ж :');
  expect(tKnown('Failed to open the device.')).toBe('Failed to open the device.');
});

describe('the dictionary', () => {
  test('keeps every value of the text', () => {
    for (const [text, english] of Object.entries(en))
      expect(placeholders(english), text).toEqual(placeholders(text));
  });
  test('is used for every message', () => {
    for (const [name, text] of read('../src/'))
      expect(text.match(/(?:say|new Error)\(\s*['`][^$]/g) ?? [], name).toEqual([]);
  });
  test('has everything that is written in the code', () => {
    const code = ['../src/', '../../../packages/text/src/', '../../../packages/transport/src/'].flatMap(read);
    const keys = Object.keys(en).sort((a, b) => b.length - a.length);
    for (const [name, text] of code) {
      const bare = text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g, '').replace(/\s+/g, ' ');
      // Only in quotes: text between tags is shown as it is.
      const rest = keys.reduce(
        (left, key) => left.replaceAll(`'${key}'`, '').replaceAll(`\`${key}: `, ''),
        bare,
      );
      expect(indonesianIn(rest), name).toEqual([]);
    }
  });
});
