// Color math: sRGB <-> linear <-> OKLab, and small symmetric 3x3 linear algebra.
// Matrices are row-major Float64 arrays of length 9.

export type Vec3 = [number, number, number];
export type Mat3 = number[]; // length 9, row-major

export const srgbToLinear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

export function linearToOklab(r: number, g: number, b: number): Vec3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export const I3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mul(A: Mat3, B: Mat3): Mat3 {
  const C = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) C[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
  return C;
}

export const transpose = (A: Mat3): Mat3 => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];

/** Jacobi eigen-decomposition of a symmetric 3x3. Returns eigenvalues and V (columns = eigenvectors). */
export function eigSym(A: Mat3): { vals: Vec3; V: Mat3 } {
  const a = A.slice();
  let V = I3.slice();
  for (let sweep = 0; sweep < 32; sweep++) {
    const off = a[1] * a[1] + a[2] * a[2] + a[5] * a[5];
    if (off < 1e-20) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) < 1e-30) continue;
      const app = a[p * 3 + p], aqq = a[q * 3 + q];
      const theta = (aqq - app) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      const J = I3.slice();
      J[p * 3 + p] = c; J[q * 3 + q] = c; J[p * 3 + q] = s; J[q * 3 + p] = -s;
      const r = mul(mul(transpose(J), a), J);
      for (let i = 0; i < 9; i++) a[i] = r[i];
      V = mul(V, J);
    }
  }
  return { vals: [a[0], a[4], a[8]], V };
}

/** V · diag(f(λ)) · Vᵀ */
export function matFn(A: Mat3, f: (x: number) => number): Mat3 {
  const { vals, V } = eigSym(A);
  const D = [f(vals[0]), 0, 0, 0, f(vals[1]), 0, 0, 0, f(vals[2])];
  return mul(mul(V, D), transpose(V));
}

/**
 * Linear Monge-Kantorovich (MKL) map between Gaussians N(·, A) -> N(·, B):
 *   M = A^-½ (A^½ B A^½)^½ A^-½        (Pitié & Kokaram, 2007)
 * Eigenvalues are clamped so a degenerate zone cannot explode.
 */
export function mklMatrix(A: Mat3, B: Mat3, eps = 1e-6): Mat3 {
  const Ah = matFn(A, (x) => Math.sqrt(Math.max(x, eps)));
  const Aih = matFn(A, (x) => 1 / Math.sqrt(Math.max(x, eps)));
  const C = matFn(mul(mul(Ah, B), Ah), (x) => Math.sqrt(Math.max(x, eps)));
  const M = mul(mul(Aih, C), Aih);
  // Clamp the transform's own gain to a sane range.
  return matFn(M, (x) => Math.min(Math.max(x, 0.25), 3));
}
