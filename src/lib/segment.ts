// Subject segmentation via MediaPipe Tasks Vision (lazy-loaded, runs on GPU in the browser).
import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL = new URL('./models/selfie_segmenter.tflite', document.baseURI).href; // self-hosted: dynamicvibe.net's CSP only allows same-origin model fetches

let seg: Promise<ImageSegmenter> | null = null;

function load() {
  return (seg ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(WASM);
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
      runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
    });
  })().catch((e) => { seg = null; throw e; }));
}

/** Paint subject confidence (white = subject) into the mask canvas, replacing its content. */
export async function segmentSubject(img: HTMLImageElement, mask: HTMLCanvasElement) {
  const s = await load();
  const res = s.segment(img);
  const cm = res.confidenceMasks?.[0];
  if (!cm) throw new Error('No mask returned.');
  const data = cm.getAsFloat32Array();
  const w = cm.width, h = cm.height;
  const tmp = new OffscreenCanvas(w, h);
  const tctx = tmp.getContext('2d')!;
  const id = tctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(Math.min(1, Math.max(0, data[i])) * 255);
    id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255;
  }
  tctx.putImageData(id, 0, 0);
  res.close?.();
  const ctx = mask.getContext('2d')!;
  ctx.clearRect(0, 0, mask.width, mask.height);
  ctx.drawImage(tmp, 0, 0, mask.width, mask.height);
}
