import { THROW_MAX_SPEED, THROW_SAMPLE_WINDOW_MS, THROW_VERTICAL_LIFT } from "../config";

export interface ThrowSample { x: number; z: number; t: number }

/** Samples before a pause never make an old flick turn into a new throw. */
export function estimateThrow(samples: readonly ThrowSample[], releaseAt: number): { v: [number, number, number]; speed: number } {
  const zero = { v: [0, 0, 0] as [number, number, number], speed: 0 };
  const end = samples.at(-1);
  if (!end || releaseAt - end.t > 90) return zero;
  const window = samples.filter(s => s.t >= releaseAt - THROW_SAMPLE_WINDOW_MS && s.t <= releaseAt);
  // At low frame rate accept one earlier sample, but never bridge a deliberate rest.
  const fallback = samples.slice(-2);
  const points = window.length >= 2 ? window : fallback.length === 2 && fallback[1].t - fallback[0].t <= 100 ? fallback : [];
  if (points.length < 2) return zero;
  const a = points[0], b = points[points.length - 1], delta = b.t - a.t;
  const dx = b.x - a.x, dz = b.z - a.z, gap = Math.hypot(dx, dz);
  if (delta < 8 || gap < 0.06) return zero;
  let peak = 0;
  for (let i = 1; i < points.length; i++) {
    const u = points[i - 1], w = points[i], dt = w.t - u.t;
    if (dt >= 8) peak = Math.max(peak, Math.hypot(w.x - u.x, w.z - u.z) / (dt / 1000));
  }
  const average = gap / (delta / 1000);
  const speed = Math.min(THROW_MAX_SPEED, peak > average * 1.4 ? average * 0.65 + peak * 0.35 : average);
  return { v: [dx / gap * speed, THROW_VERTICAL_LIFT + speed * 0.22, dz / gap * speed], speed };
}
