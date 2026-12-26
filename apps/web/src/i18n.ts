import { en } from './en';

export type Language = 'id' | 'en';
type Values<T> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | Values<Rest> : never;
type WithoutValues<T> = T extends unknown ? ([Values<T>] extends [never] ? T : never) : never;
/** The Indonesian text is written in the code. A text without English in `en.ts` does not compile. */
type Template = keyof typeof en;
/** One that needs no values. */
export type Text = WithoutValues<Template>;

let language: Language = 'id';
/** For everything that is written from now on. What is on the screen must be drawn again. */
export const setLanguage = (to: Language) => {
  language = to;
};
/** For numbers and lists. */
export const locale = () => (language === 'en' ? 'en-GB' : 'id-ID');

/** The text in the language of the user, with every `{name}` filled in. */
export function t<T extends Template>(
  text: T,
  ...[values]: [Values<T>] extends [never] ? [] : [Record<Values<T>, string | number>]
): string {
  const filled = values as Record<string, string | number> | undefined;
  return (language === 'en' ? en[text] : text).replace(/\{(\w+)\}/g, (_, name) => String(filled?.[name]));
}

/** For what was stored in Indonesian, or comes from another package. Leaves alone what it does not know. */
export function tKnown(text: string): string {
  if (Object.hasOwn(en, text)) return t(text as Text);
  // Some end with a detail, such as the letters that a font does not have.
  const [start = '', ...rest] = text.split(': ');
  return Object.hasOwn(en, start) ? [t(start as Text), ...rest].join(': ') : text;
}
