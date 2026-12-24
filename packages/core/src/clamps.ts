/** Room between a clamp and the edge of the material, and between two clamps, where there is a choice. */
const ROOM_MM = 5;
const STEP_MM = 5;

/**
 * Where to put the middle of the (at most three) clamps that press the material on the rollers: near both edges and
 * halfway. Everything is in mm on the ruler of the machine. A clamp lies whole on the material and beside the gap
 * between the rollers.
 */
export function suggestClamps(
  from: number,
  to: number,
  gap: { at: number; width: number },
  clampWidth: number,
): number[] {
  const half = clampWidth / 2;
  const clear = half + gap.width / 2;
  const distance = clampWidth + 2 * ROOM_MM;
  const [first, last] = [from + half + ROOM_MM, to - half - ROOM_MM];
  const middle = (from + to) / 2;
  const wanted =
    last - first < distance ? [middle] : last - first < 2 * distance ? [first, last] : [first, middle, last];

  const clamps: number[] = [];
  for (const at of wanted) {
    const besideGap = [gap.at - clear, gap.at + clear].sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    const place = [Math.round(at / STEP_MM) * STEP_MM, at, ...besideGap].find(
      (p) =>
        p >= from + half &&
        p <= to - half &&
        Math.abs(p - gap.at) >= clear &&
        clamps.every((other) => Math.abs(p - other) >= distance),
    );
    if (place !== undefined) clamps.push(place);
  }
  return clamps.sort((a, b) => a - b);
}
