import { zipSync } from 'fflate';
import { renderItem } from './engine';
import { store } from './store.svelte';

export interface Watermark {
  enabled: boolean; text: string; image: string | null;
  pos: 'tl' | 'tr' | 'bl' | 'br' | 'c'; opacity: number; tiled: boolean; scale: number;
}
const WM_KEY = 'cgs-watermark';
export function loadWatermark(): Watermark {
  const d: Watermark = { enabled: false, text: '', image: null, pos: 'br', opacity: 0.6, tiled: false, scale: 0.04 };
  try { return { ...d, ...JSON.parse(localStorage.getItem(WM_KEY) ?? '{}') }; } catch { return d; }
}
export const saveWatermark = (w: Watermark) => localStorage.setItem(WM_KEY, JSON.stringify(w));

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

async function stamp(c: HTMLCanvasElement, wm: Watermark) {
  if (!wm.enabled || (!wm.text && !wm.image)) return;
  const ctx = c.getContext('2d')!;
  const unit = Math.max(c.width, c.height) * wm.scale;
  ctx.globalAlpha = wm.opacity;
  let w = 0, h = 0, draw: (x: number, y: number) => void;
  if (wm.image) {
    const im = await loadImg(wm.image);
    h = unit * 1.6; w = (im.width / im.height) * h;
    draw = (x, y) => ctx.drawImage(im, x, y, w, h);
  } else {
    ctx.font = `600 ${unit}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = unit / 14; ctx.textBaseline = 'top';
    w = ctx.measureText(wm.text).width; h = unit;
    draw = (x, y) => { ctx.strokeText(wm.text, x, y); ctx.fillText(wm.text, x, y); };
  }
  const m = unit * 0.8;
  if (wm.tiled) {
    ctx.save(); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(-Math.PI / 8);
    const R = Math.hypot(c.width, c.height) / 2;
    for (let y = -R; y < R; y += h * 4) for (let x = -R; x < R; x += w + unit * 3) draw(x, y);
    ctx.restore();
  } else {
    const x = wm.pos === 'c' ? (c.width - w) / 2 : wm.pos.endsWith('l') ? m : c.width - w - m;
    const y = wm.pos === 'c' ? (c.height - h) / 2 : wm.pos.startsWith('t') ? m : c.height - h - m;
    draw(x, y);
  }
  ctx.globalAlpha = 1;
}

export type Fmt = 'png' | 'jpeg';
const toBlob = (c: HTMLCanvasElement, fmt: Fmt, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), `image/${fmt}`, q));

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const safe = (s: string) => s.replace(/[^\w\-. ]+/g, '_').trim() || 'image';

export async function exportOne(id: string, fmt: Fmt, quality: number, wm: Watermark) {
  const c = await renderItem(id);
  if (!c) return;
  await stamp(c, wm);
  const name = store.project.images.find((i) => i.id === id)?.name ?? 'image';
  download(await toBlob(c, fmt, quality), `${safe(name)}-graded.${fmt === 'jpeg' ? 'jpg' : 'png'}`);
  store.log(`Exported ${name}`);
}

export async function exportAll(ids: string[], fmt: Fmt, quality: number, wm: Watermark, onProgress?: (n: number) => void) {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const [k, id] of ids.entries()) {
    const c = await renderItem(id);
    if (!c) continue;
    await stamp(c, wm);
    const base = safe(store.project.images.find((i) => i.id === id)?.name ?? 'image');
    let name = `${base}-graded.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}-graded.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
    used.add(name);
    files[name] = new Uint8Array(await (await toBlob(c, fmt, quality)).arrayBuffer());
    onProgress?.(k + 1);
  }
  const zip = zipSync(files, { level: 0 });
  download(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }), `${safe(store.project.name)}.zip`);
  store.log(`Batch exported ${ids.length} images`);
}
