import { readFileSync } from 'node:fs';
import type { Path } from '../src';

// samples/contoh.svg as imported by v1 in Chrome. Exact doubles matter: ties in simplify() depend on them.
export const samplePaths: Path[] = JSON.parse(
  readFileSync(new URL('./contoh-paths.json', import.meta.url), 'utf8'),
);
