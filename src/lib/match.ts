// Reference ("anchor") matching in OKLab.
//   Tone  (L):   histogram CDF matching -> 256-entry LUT, monotone, capped.
//   Color (Lab): zone-weighted linear Monge-Kantorovich transfer (shadow/mid/high).
import { I3, linearToOklab, mklMatrix, srgbToLinear, type Mat3, type Vec3 } from './color';

export const BINS = 256;
const STATS_SIZE = 256;

export interface ImageStats {
  mean: Vec3[]; // per zone
  cov: Mat3[]; // per zone
  weight: number[]; // per zone total weight
  cdf: Float32Array; // L CDF, BINS entries
}

export interface MatchParams {
  M: Mat3[];
  srcMean: Vec3[];
  dstMean: Vec3[];
  lut: Float32Array; // BINS entries
}

/** MUST mirror zoneWeights() in the shader. */
export function zoneWeights(L: number): Vec3 {
  const ss = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  const ws = 1 - ss(0.15, 0.45, L);
  const wh = ss(0.55, 0.85, L);
  return [ws, Math.max(0, 1 - ws - wh), wh];
}

export function computeStats(img: CanvasImageSource & { width: number; height: number }): ImageStats {
  const scale = Math.min(1, STATS_SIZE / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const cv = new OffscreenCanvas(w, h);
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;

  const sum = [0, 0, 0].map(() => [0, 0, 0]);
  const sq = [0, 0, 0].map(() => new Array(9).fill(0));
  const wt = [0, 0, 0];
  const hist = new Float64Array(BINS);
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = srgbToLinear(i / 255);

  const labs: Vec3[] = [];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 8) continue;
    const lab = linearToOklab(lut[px[i]], lut[px[i + 1]], lut[px[i + 2]]);
    labs.push(lab);
    const L = Math.min(Math.max(lab[0], 0), 1);
    hist[Math.min(BINS - 1, Math.floor(L * BINS))]++;
    const zw = zoneWeights(L);
    for (let z = 0; z < 3; z++) {
      const k = zw[z];
      if (k <= 0) continue;
      wt[z] += k;
      for (let a = 0; a < 3; a++) sum[z][a] += k * lab[a];
    }
  }
  const mean: Vec3[] = sum.map((s, z) => (wt[z] > 0 ? (s.map((v) => v / wt[z]) as Vec3) : [0.5, 0, 0]));
  for (const lab of labs) {
    const zw = zoneWeights(Math.min(Math.max(lab[0], 0), 1));
    for (let z = 0; z < 3; z++) {
      const k = zw[z];
      if (k <= 0) continue;
      const d = [lab[0] - mean[z][0], lab[1] - mean[z][1], lab[2] - mean[z][2]];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) sq[z][a * 3 + b] += k * d[a] * d[b];
    }
  }
  const cov = sq.map((c, z) => c.map((v) => (wt[z] > 0 ? v / wt[z] : 0)) as Mat3);

  const cdf = new Float32Array(BINS);
  let acc = 0;
  const total = labs.length || 1;
  for (let i = 0; i < BINS; i++) {
    acc += hist[i];
    cdf[i] = acc / total;
  }
  return { mean, cov, weight: wt, cdf };
}

/** Inverse-CDF lookup with linear interpolation. Returns L in [0,1]. */
function invCdf(cdf: Float32Array, p: number): number {
  let i = 0;
  while (i < BINS - 1 && cdf[i] < p) i++;
  const c0 = i > 0 ? cdf[i - 1] : 0;
  const c1 = cdf[i];
  const t = c1 > c0 ? (p - c0) / (c1 - c0) : 0;
  return (i + t) / BINS;
}

const MAX_TONE_SHIFT = 0.3;
const MIN_ZONE_WEIGHT = 0.02;

/** src = image being graded, dst = anchor/reference. */
export function buildMatch(src: ImageStats, dst: ImageStats): MatchParams {
  const raw = new Float32Array(BINS);
  for (let i = 0; i < BINS; i++) {
    const x = (i + 0.5) / BINS;
    const y = invCdf(dst.cdf, src.cdf[i]);
    raw[i] = x + Math.max(-MAX_TONE_SHIFT, Math.min(MAX_TONE_SHIFT, y - x));
  }
  // Smooth (5-tap) then enforce monotonicity.
  const lut = new Float32Array(BINS);
  for (let i = 0; i < BINS; i++) {
    let s = 0, n = 0;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j >= 0 && j < BINS) { s += raw[j]; n++; }
    }
    lut[i] = s / n;
  }
  for (let i = 1; i < BINS; i++) lut[i] = Math.max(lut[i], lut[i - 1]);

  const totS = src.weight.reduce((a, b) => a + b, 0) || 1;
  const totD = dst.weight.reduce((a, b) => a + b, 0) || 1;
  const M: Mat3[] = [], srcMean: Vec3[] = [], dstMean: Vec3[] = [];
  for (let z = 0; z < 3; z++) {
    // A near-empty zone gets identity so it cannot inject noise.
    if (src.weight[z] / totS < MIN_ZONE_WEIGHT || dst.weight[z] / totD < MIN_ZONE_WEIGHT) {
      M.push(I3.slice());
      srcMean.push([0, 0, 0]);
      dstMean.push([0, 0, 0]);
      continue;
    }
    M.push(mklMatrix(src.cov[z], dst.cov[z]));
    srcMean.push(src.mean[z]);
    dstMean.push(dst.mean[z]);
  }
  return { M, srcMean, dstMean, lut };
}
