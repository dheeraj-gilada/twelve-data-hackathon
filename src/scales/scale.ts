export function scale(start: number, end: number, size: number) {
  const span = end - start || 1;
  return {
    pixel: (value: number) => ((value - start) * size) / span,
    value: (pixel: number) => start + (pixel * span) / size,
  };
}
export function stepFor(range: number, count: number) {
  const raw = range / Math.max(1, count);
  const base = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((x) => x * base >= raw) ?? 10) * base;
}
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
