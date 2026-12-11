// "Grade DNA": plain-language description of what a grade does + "Color story" palette.
import { linearToOklab, srgbToLinear } from './color';
import { curvesActive } from './curves';
import type { Grade } from './grade';

const hueName = (h: number) => {
  const n = ['red', 'orange', 'yellow', 'lime', 'green', 'teal', 'cyan', 'azure', 'blue', 'violet', 'magenta', 'rose'];
  return n[Math.round((((h % 360) + 360) % 360) / 30) % 12];
};
const amt = (v: number) => (Math.abs(v) > 0.6 ? 'strongly' : Math.abs(v) > 0.25 ? 'noticeably' : 'slightly');

export function describeGrade(g: Grade, anchorName: string | null): string[] {
  const out: string[] = [];
  if (g.matchOn && anchorName) {
    const mode = ['tone and color', 'color only', 'tone only'][g.matchMode];
    out.push(`Matched to “${anchorName}” (${mode}) at ${Math.round(g.matchStrength * 100)}%.`);
  }
  if (Math.abs(g.exposure) > 0.05) out.push(`${g.exposure > 0 ? 'Brightened' : 'Darkened'} by ${Math.abs(g.exposure).toFixed(1)} stops.`);
  if (Math.abs(g.contrast) > 0.05) out.push(`${g.contrast > 0 ? 'Punchier' : 'Flatter'} contrast (${amt(g.contrast)}).`);
  if (g.highlights < -0.1) out.push('Highlights pulled back to hold detail.');
  if (g.highlights > 0.1) out.push('Highlights pushed brighter.');
  if (g.shadows > 0.1) out.push('Shadows opened up.');
  if (g.shadows < -0.1) out.push('Shadows deepened.');
  if (g.fade > 0.05 || g.levelsOutBlack > 0.02) out.push('Lifted, matte blacks — a faded film feel.');
  if (g.blacks < -0.1) out.push('Crushed blacks.');
  if (Math.abs(g.temperature) > 0.05) out.push(`${amt(g.temperature)[0].toUpperCase() + amt(g.temperature).slice(1)} ${g.temperature > 0 ? 'warmer' : 'cooler'} white balance.`);
  if (Math.abs(g.tint) > 0.05) out.push(`Tint leans ${g.tint > 0 ? 'magenta' : 'green'}.`);
  if (g.saturation < -0.9) out.push('Black and white.');
  else if (Math.abs(g.saturation) > 0.05) out.push(`${g.saturation > 0 ? 'Richer' : 'Muted'} colors overall.`);
  if (Math.abs(g.vibrance) > 0.05) out.push(`${g.vibrance > 0 ? 'Boosted' : 'Calmed'} the quieter colors (vibrance).`);
  const wheels: string[] = [];
  if (g.shadowSat > 0.05) wheels.push(`${hueName(g.shadowHue)} shadows`);
  if (g.midtoneSat > 0.05) wheels.push(`${hueName(g.midtoneHue)} midtones`);
  if (g.highlightSat > 0.05) wheels.push(`${hueName(g.highlightHue)} highlights`);
  if (wheels.length) out.push(`Split-toned: ${wheels.join(', ')}.`);
  if (curvesActive(g)) out.push('Custom tone curve applied.');
  if (g.lutId) out.push(`3D LUT applied at ${Math.round(g.lutStrength * 100)}%.`);
  const fx: string[] = [];
  if (g.halation > 0.02) fx.push('halation');
  if (g.bloom > 0.02) fx.push('bloom');
  if (g.glow > 0.02) fx.push(`${hueName(g.glowHue)} glow`);
  if (g.grain > 0.02) fx.push('film grain');
  if (g.vignette > 0.02) fx.push('vignette');
  if (g.vignette < -0.02) fx.push('edge brightening');
  if (g.sharpness > 0.02) fx.push('sharpening');
  if (g.aberration > 0.02) fx.push('chromatic aberration');
  if (fx.length) out.push(`Effects: ${fx.join(', ')}.`);
  if (g.swaps.some((s) => s.enabled)) out.push(`${g.swaps.filter((s) => s.enabled).length} color swap layer(s).`);
  if (g.maskMode) out.push(`Grade limited to ${g.maskMode === 1 ? 'inside' : 'outside'} the mask.`);
  if (!out.length) out.push('Untouched — this is the original.');
  return out;
}

/** k-means (k colors) in OKLab over a downsampled canvas; returns hex colors sorted by share. */
export function palette(c: HTMLCanvasElement | HTMLImageElement, k = 5): { hex: string; share: number }[] {
  const S = 64;
  const w = c.width, h = c.height, s = Math.min(1, S / Math.max(w, h));
  const cv = new OffscreenCanvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(c, 0, 0, cv.width, cv.height);
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const pts: number[][] = [], rgb: number[][] = [];
  for (let i = 0; i < d.length; i += 4) {
    pts.push(linearToOklab(srgbToLinear(d[i] / 255), srgbToLinear(d[i + 1] / 255), srgbToLinear(d[i + 2] / 255)));
    rgb.push([d[i], d[i + 1], d[i + 2]]);
  }
  if (!pts.length) return [];
  // k-means++ style deterministic init: spread by lightness.
  const sorted = pts.map((p, i) => [p[0], i]).sort((a, b) => a[0] - b[0]);
  let cent = Array.from({ length: k }, (_, j) => pts[sorted[Math.floor(((j + 0.5) / k) * sorted.length)][1]].slice());
  const assign = new Int32Array(pts.length);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < pts.length; i++) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const dl = pts[i][0] - cent[j][0], da = pts[i][1] - cent[j][1], db = pts[i][2] - cent[j][2];
        const dd = dl * dl + da * da * 2 + db * db * 2;
        if (dd < bd) { bd = dd; best = j; }
      }
      assign[i] = best;
    }
    cent = cent.map((c0, j) => {
      let n = 0; const sm = [0, 0, 0];
      for (let i = 0; i < pts.length; i++) if (assign[i] === j) { n++; sm[0] += pts[i][0]; sm[1] += pts[i][1]; sm[2] += pts[i][2]; }
      return n ? sm.map((v) => v / n) : c0;
    });
  }
  const res = cent.map((_, j) => {
    let n = 0; const sm = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) if (assign[i] === j) { n++; sm[0] += rgb[i][0]; sm[1] += rgb[i][1]; sm[2] += rgb[i][2]; }
    const hex = '#' + sm.map((v) => Math.round(n ? v / n : 0).toString(16).padStart(2, '0')).join('');
    return { hex, share: n / pts.length };
  });
  return res.filter((r) => r.share > 0).sort((a, b) => b.share - a.share);
}
