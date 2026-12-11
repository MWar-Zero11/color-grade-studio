<script lang="ts">
  import { onMount } from 'svelte';
  import { linearToOklab, srgbToLinear } from '../lib/color';
  import type { Grade } from '../lib/grade';
  import { Renderer } from '../lib/renderer';
  import { store } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  let canvas: HTMLCanvasElement;
  let stage: HTMLDivElement;
  let r: Renderer | null = null;
  let err = $state<string | null>(null);
  let cursor = $state<{ x: number; y: number } | null>(null);
  let painting = false;
  let draggingSplit = false;

  onMount(() => {
    try { r = new Renderer(canvas); } catch (e) { err = (e as Error).message; }
    return () => { r = null; };
  });

  const active = $derived(store.active);

  // Re-render whenever anything that affects the frame changes.
  $effect(() => {
    const im = active;
    void store.renderTick;
    void JSON.stringify(im?.grade);
    void store.project.anchorId;
    const compare = ui.compare, pos = ui.holdOriginal ? 1 : ui.comparePos, showMask = ui.showMask || ui.tool === 'brush';
    const mv = im ? store.maskVersion[im.id] ?? 0 : 0;
    if (!r || !im) return;
    const img = store.imgs.get(im.id);
    if (!img) return;
    const grade = $state.snapshot(im.grade) as Grade;
    const id = im.id;
    store.getLut(grade.lutId).then((lut) => {
      if (!r || store.active?.id !== id) return;
      r.setImage(img);
      r.render({
        grade, match: store.getMatch(id), mask: store.hasMask(id) ? store.getMask(id) : null, maskVersion: mv, lut,
        compare: compare || ui.holdOriginal, comparePos: pos, showMask,
      });
    });
  });

  function imgCoords(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    return { u: (e.clientX - b.left) / b.width, v: (e.clientY - b.top) / b.height };
  }

  function paint(e: PointerEvent) {
    if (!active) return;
    const { u, v } = imgCoords(e);
    const m = store.getMask(active.id);
    const ctx = m.getContext('2d')!;
    const b = canvas.getBoundingClientRect();
    const rad = (ui.brushSize / 2) * (m.width / b.width);
    const x = u * m.width, y = v * m.height;
    const g = ctx.createRadialGradient(x, y, rad * (1 - ui.brushSoft), x, y, rad);
    const col = ui.brushMode === 'add' ? '255,255,255' : '0,0,0';
    g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    store.bumpMask(active.id);
  }

  function pickColor(e: PointerEvent) {
    if (!active) return;
    const img = store.imgs.get(active.id); if (!img) return;
    const { u, v } = imgCoords(e);
    const c = new OffscreenCanvas(1, 1).getContext('2d')!;
    const x = Math.floor(u * img.naturalWidth), y = Math.floor(v * img.naturalHeight);
    // Average a small neighbourhood for a stable key.
    const R = Math.max(1, Math.round(img.naturalWidth / 300));
    c.imageSmoothingEnabled = true;
    c.drawImage(img, x - R, y - R, R * 2 + 1, R * 2 + 1, 0, 0, 1, 1);
    const [pr, pg, pb] = c.getImageData(0, 0, 1, 1).data;
    const lab = linearToOklab(srgbToLinear(pr / 255), srgbToLinear(pg / 255), srgbToLinear(pb / 255));
    const hue = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
    store.beginEdit(active.id);
    const layer = { id: crypto.randomUUID(), enabled: true, pick: lab, targetHue: Math.round(hue), targetChroma: 1, lightness: 0, range: 0.08, softness: 0.08, strength: 1 };
    active.grade.swaps.push(layer);
    ui.activeSwap = layer.id;
    ui.openSection.swap = true;
    ui.tool = 'none';
    store.log('Added color swap layer');
    store.edited();
  }

  function down(e: PointerEvent) {
    if (!active || e.button !== 0) return;
    if (ui.tool === 'brush') { painting = true; canvas.setPointerCapture(e.pointerId); paint(e); }
    else if (ui.tool === 'pick') pickColor(e);
    else if (ui.compare) { draggingSplit = true; canvas.setPointerCapture(e.pointerId); ui.comparePos = Math.min(1, Math.max(0, imgCoords(e).u)); }
  }
  function move(e: PointerEvent) {
    const b = stage.getBoundingClientRect();
    cursor = { x: e.clientX - b.left, y: e.clientY - b.top };
    if (painting) paint(e);
    else if (draggingSplit) ui.comparePos = Math.min(1, Math.max(0, imgCoords(e).u));
  }
  function up() { if (painting && active) store.log('Painted mask'); painting = false; draggingSplit = false; }

  const splitLeft = $derived.by(() => {
    void ui.comparePos;
    if (!canvas || !stage || !ui.compare) return 0;
    const cb = canvas.getBoundingClientRect(), sb = stage.getBoundingClientRect();
    return cb.left - sb.left + cb.width * ui.comparePos;
  });
</script>

<div class="stage" bind:this={stage} class:brush={ui.tool === 'brush'} class:pick={ui.tool === 'pick'}
  onpointerleave={() => (cursor = null)} role="presentation">
  {#if err}<div class="err">{err}</div>{/if}
  <canvas bind:this={canvas} class:hidden={!active}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></canvas>
  {#if ui.compare && active}
    <div class="split" style="left:{splitLeft}px"><span>Before</span><span>After</span></div>
  {/if}
  {#if ui.tool === 'brush' && cursor}
    <div class="ring" style="left:{cursor.x}px;top:{cursor.y}px;width:{ui.brushSize}px;height:{ui.brushSize}px" class:erase={ui.brushMode === 'erase'}></div>
  {/if}
  {#if ui.tool === 'pick'}<div class="hint">Click a color in the image to create a swap layer · Esc to cancel</div>{/if}
  {#if ui.tool === 'brush'}<div class="hint">{ui.brushMode === 'add' ? 'Painting selection' : 'Erasing selection'} · [ ] size · X toggles add/erase · Esc to finish</div>{/if}
</div>

<style>
  .stage { position: relative; flex: 1; min-width: 0; min-height: 0; display: grid; place-items: center; padding: 20px; overflow: hidden;
    background: repeating-conic-gradient(var(--stage-a) 0 25%, var(--stage-b) 0 50%) 0 0 / 24px 24px; }
  canvas { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 10px 40px var(--shadow); touch-action: none; }
  canvas.hidden { display: none; }
  .brush canvas { cursor: none; } .pick canvas { cursor: crosshair; }
  .ring { position: absolute; pointer-events: none; border: 1.5px solid #fff; border-radius: 50%; transform: translate(-50%, -50%); box-shadow: 0 0 0 1px #000; }
  .ring.erase { border-style: dashed; }
  .split { position: absolute; top: 20px; bottom: 20px; width: 2px; background: #fff; transform: translateX(-1px); pointer-events: none; box-shadow: 0 0 6px #000; }
  .split span { position: absolute; top: 8px; font-size: 11px; background: #000a; color: #fff; padding: 2px 6px; border-radius: 3px; white-space: nowrap; }
  .split span:first-child { right: 8px; } .split span:last-child { left: 8px; }
  .hint { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); background: #000c; color: #ddd; font-size: 12px; padding: 4px 10px; border-radius: 4px; pointer-events: none; }
  .err { color: #f77; }
</style>
