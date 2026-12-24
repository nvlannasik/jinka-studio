// ponytail: estimates, the clamps were never measured. Correct them once their width is known.
const FROM_EDGE_MM = 15;
const MIN_DISTANCE_MM = 40;
const STEP_MM = 5;

/**
 * Where to put the (at most three) clamps that press the material on the rollers: near both edges and in the middle.
 * Everything is in mm on the ruler of the machine. Nothing is pressed above the gap between the rollers.
 */
export function suggestClamps(from: number, to: number, gap: { at: number; clear: number }): number[] {
  const middle = (from + to) / 2;
  const [first, last] = [from + FROM_EDGE_MM, to - FROM_EDGE_MM];
  const wanted =
    last - first < MIN_DISTANCE_MM
      ? [middle]
      : last - first < 2 * MIN_DISTANCE_MM
        ? [first, last]
        : [first, middle, last];

  const clamps: number[] = [];
  for (const at of wanted) {
    const options = [Math.round(at / STEP_MM) * STEP_MM, gap.at - gap.clear, gap.at + gap.clear]
      .filter((p) => Math.abs(p - gap.at) >= gap.clear)
      .filter((p) => p >= from + FROM_EDGE_MM - STEP_MM && p <= to - FROM_EDGE_MM + STEP_MM)
      .filter((p) => clamps.every((other) => Math.abs(p - other) >= MIN_DISTANCE_MM))
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    if (options.length) clamps.push(options[0]!);
  }
  return clamps.sort((a, b) => a - b);
}
