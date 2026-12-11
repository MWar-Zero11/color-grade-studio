# ToneSync

Browser-based color grading for AI-generated image sets. Pick one image as an **anchor**, match the rest to its tone and color, fine-tune, arrange everything on a mood board, and export. Local-first: images never leave the browser.

## Features
- **Reference match**: OKLab; tone via histogram CDF matching (256-entry LUT, capped and monotone), color via zone-weighted linear Monge-Kantorovich (MKL) transfer across shadows, midtones and highlights; full / color-only / tone-only; strength; gamut-safe chroma soft clip.
- **Grading**: exposure, contrast, highlights, shadows, whites, blacks, fade, temperature, tint, saturation, vibrance, 3-way color wheels, levels, RGB+per-channel curves (monotone cubic), 3D `.cube` LUT import with strength.
- **Effects**: halation, bloom, hue-tinted glow with threshold, sharpen, chromatic aberration, vignette, film grain (with size), output dither.
- **Selective**: auto subject mask (MediaPipe selfie segmenter, GPU), brush add/erase with softness, grade inside / outside mask, overlay.
- **Color swap**: up to 8 OKLab-keyed layers; pick a color on the image, then remap hue, chroma, lightness with range and softness.
- **Workflow**: projects and folders, snapshots, presets, undo/redo, copy/paste grade (Ctrl+C / Ctrl+V), apply to all, before/after split (hold `\` to peek), activity log, keyboard shortcuts.
- **Mood board**: polaroid cards, sticky notes, hand-drawn threads, anchor links, pan/zoom/fit.
- **Readouts**: Grade DNA (plain-language description of the grade) and a color story palette (k-means in OKLab).
- **Export**: PNG/JPEG, single or batch `.zip`, optional text or logo watermark (positioned or tiled).

## Stack
Svelte 5 (runes) + Vite + TypeScript · WebGL2 multi-pass renderer (grade → bright → separable blur → composite) · IndexedDB persistence · `@mediapipe/tasks-vision` · `fflate`.

```
src/lib/color.ts      OKLab + symmetric 3x3 eigen / MKL
src/lib/match.ts      image stats, CDF tone LUT, zone MKL
src/lib/shaders.ts    GLSL passes
src/lib/renderer.ts   WebGL2 pipeline
src/lib/store.svelte.ts  state, history, persistence
src/components/       Editor, Panel, CurvesEditor, Board, TopBar, Filmstrip, ExportDialog
```

## How to use
The full guide is built into the app: click **How to use** in the top bar (or open `/#help`). It covers quick start, matching, every panel, masks, color swap, the mood board, export and shortcuts.

The top bar also has a **theme toggle**: Auto (follows your OS), Light or Dark.

## Run
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

## Notes
- Subject detection downloads the MediaPipe WASM (jsDelivr) and model (Google Storage) on first use.
- MKL color transfer follows Pitié & Kokaram, "The linear Monge-Kantorovitch linear colour mapping for example-based colour transfer" (2007).
- Desktop browsers with WebGL2 only.
