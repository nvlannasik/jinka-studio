import { en } from '../src/en';

const wordsOf = (text: string) => text.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
const english = new Set(wordsOf(Object.values(en).join(' ')));
const indonesian = new Set(wordsOf(Object.keys(en).join(' ')).filter((word) => !english.has(word)));

/** A font. */
const NAMES = /Bebas Neue/g;

/** Words of the app that only its Indonesian text has. */
export const indonesianIn = (text: string) => [
  ...new Set(wordsOf(text.replace(NAMES, '')).filter((w) => indonesian.has(w))),
];
