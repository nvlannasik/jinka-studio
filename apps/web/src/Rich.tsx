/** A text in which **this** is strong, so a translation can put it anywhere in the sentence. */
export const Rich = ({ text }: { text: string }) =>
  // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a sentence have no other name and no state.
  text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
