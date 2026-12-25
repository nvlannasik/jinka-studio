import { expect, test } from 'vitest';
import { amend, commit, redo, start, undo } from '../src/history';

test('changes are undone and redone one by one', () => {
  let h = commit(commit(start('a'), 'b', undefined, 0), 'c', undefined, 0);
  h = undo(h);
  expect(h.present).toBe('b');
  h = undo(undo(h));
  expect(h.present).toBe('a');
  h = redo(redo(redo(h)));
  expect(h.present).toBe('c');
});
test('a new change drops what was undone', () => {
  const h = commit(undo(commit(start('a'), 'b', undefined, 0)), 'c', undefined, 0);
  expect(redo(h).present).toBe('c');
  expect(undo(h).present).toBe('a');
});
test('quick changes of the same thing are one step', () => {
  let h = commit(start(''), 'B', 'text 1', 0);
  h = commit(h, 'Bu', 'text 1', 500);
  h = commit(h, 'Budi', 'text 1', 1200);
  expect(undo(h).present).toBe('');
  expect(redo(undo(h)).present).toBe('Budi');
  // After a pause, or for something else, a new step begins.
  expect(undo(commit(h, 'Budi S', 'text 1', 3000)).present).toBe('Budi');
  expect(undo(commit(h, 'x', 'text 2', 1300)).present).toBe('Budi');
  // Also right after an undo.
  expect(undo(commit(undo(h), 'x', 'text 1', 1300)).present).toBe('');
});
test('nothing changed is not a step', () => {
  const h = start('a');
  expect(commit(h, 'a', undefined, 0)).toBe(h);
});
test('late results reach every step without becoming one', () => {
  const h = undo(commit(commit(start('a'), 'b', undefined, 0), 'c', undefined, 0));
  const upper = amend(h, (s) => s.toUpperCase());
  expect([undo(upper).present, upper.present, redo(upper).present]).toEqual(['A', 'B', 'C']);
});
test('old steps are forgotten', () => {
  let h = start(0);
  for (let i = 1; i <= 500; i++) h = commit(h, i, undefined, 0);
  expect(h.past.length).toBeLessThanOrEqual(100);
});
