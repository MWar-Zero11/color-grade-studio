import type { CurvePoint, Grade } from './grade';

/** Monotone cubic (Fritsch–Carlson) sampled to n entries in 0..1. */
export function sampleCurve(points: CurvePoint[], n = 256): Float32Array {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const out = new Float32Array(n);
  if (p.length < 2) { for (let i = 0; i < n; i++) out[i] = i / (n - 1); return out; }
  const k = p.length;
  const d: number[] = [], m: number[] = new Array(k).fill(0);
  for (let i = 0; i < k - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]));
  m[0] = d[0]; m[k - 1] = d[k - 2];
  for (let i = 1; i < k - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < k - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let seg = 0;
  for (let j = 0; j < n; j++) {
    const x = j / (n - 1);
    if (x <= p[0][0]) { out[j] = p[0][1]; continue; }
    if (x >= p[k - 1][0]) { out[j] = p[k - 1][1]; continue; }
    while (seg < k - 2 && x > p[seg + 1][0]) seg++;
    const h = p[seg + 1][0] - p[seg][0], t = (x - p[seg][0]) / h;
    const t2 = t * t, t3 = t2 * t;
    out[j] = Math.min(1, Math.max(0,
      (2 * t3 - 3 * t2 + 1) * p[seg][1] + (t3 - 2 * t2 + t) * h * m[seg] +
      (-2 * t3 + 3 * t2) * p[seg + 1][1] + (t3 - t2) * h * m[seg + 1]));
  }
  return out;
}

const isIdentity = (pts: CurvePoint[]) =>
  pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1;

export const curvesActive = (g: Grade) => !(['master', 'r', 'g', 'b'] as const).every((c) => isIdentity(g.curves[c]));

/** RGBA 256x1: R,G,B = per-channel curve, A = master curve. */
export function curvesTexture(g: Grade): Float32Array {
  const m = sampleCurve(g.curves.master), r = sampleCurve(g.curves.r), gg = sampleCurve(g.curves.g), b = sampleCurve(g.curves.b);
  const out = new Float32Array(256 * 4);
  for (let i = 0; i < 256; i++) { out[i * 4] = r[i]; out[i * 4 + 1] = gg[i]; out[i * 4 + 2] = b[i]; out[i * 4 + 3] = m[i]; }
  return out;
}
