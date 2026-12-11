// Offscreen rendering for thumbnails and export (keeps the editor canvas untouched).
import { Renderer } from './renderer';
import { store } from './store.svelte';
import type { Grade } from './grade';

let off: Renderer | null = null;
const R = () => (off ??= new Renderer(document.createElement('canvas')));

/** Render an image with its grade at full resolution and return a 2D copy. */
export async function renderItem(id: string, maxSide = Infinity, gradeOverride?: Grade): Promise<HTMLCanvasElement | null> {
  const item = store.project.images.find((i) => i.id === id);
  const img = store.imgs.get(id);
  if (!item || !img) return null;
  const r = R();
  r.setImage(img);
  const grade = (gradeOverride ?? JSON.parse(JSON.stringify(item.grade))) as Grade;
  r.render({
    grade, match: store.getMatch(id),
    mask: store.hasMask(id) ? store.getMask(id) : null, maskVersion: store.maskVersion[id] ?? 0,
    lut: await store.getLut(grade.lutId), seed: 0,
  });
  return r.snapshotCanvas(maxSide);
}

const thumbHash = new Map<string, string>();
/** Regenerate thumbnails whose inputs changed. */
export async function refreshThumbs() {
  for (const im of store.project.images) {
    const h = JSON.stringify([im.grade, store.project.anchorId, store.maskVersion[im.id] ?? 0]);
    if (thumbHash.get(im.id) === h && store.thumbs[im.id]) continue;
    const c = await renderItem(im.id, 420);
    if (!c) continue;
    thumbHash.set(im.id, h);
    store.thumbs[im.id] = c.toDataURL('image/jpeg', 0.85);
    await new Promise((r) => setTimeout(r, 0));
  }
}
export const resetThumbCache = () => thumbHash.clear();
