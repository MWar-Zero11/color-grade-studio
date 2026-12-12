<script lang="ts">
  import { describeGrade, palette } from '../lib/dna';
  import { renderItem } from '../lib/engine';
  import { defaultGrade, SECTIONS, type Grade, type NumKey, type SwapLayer } from '../lib/grade';
  import { segmentSubject } from '../lib/segment';
  import { store } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import CurvesEditor from './CurvesEditor.svelte';
  import Slider from './Slider.svelte';

  const im = $derived(store.active);
  const g = $derived(im?.grade);
  const D = defaultGrade();

  function set<K extends keyof Grade>(k: K, v: Grade[K]) {
    if (!im) return;
    store.beginEdit(im.id);
    im.grade[k] = v;
    store.edited();
  }
  function setSwap(s: SwapLayer, k: keyof SwapLayer, v: number | boolean) {
    if (!im) return;
    store.beginEdit(im.id);
    (s as unknown as Record<string, unknown>)[k] = v;
    store.edited();
  }
  const toggle = (id: string) => (ui.openSection[id] = !ui.openSection[id]);

  // Grade DNA + color story (recomputed lazily).
  let story = $state<{ hex: string; share: number }[]>([]);
  let storyTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const id = im?.id; void JSON.stringify(g); void store.project.anchorId; void store.renderTick;
    if (!id || !ui.openSection.dna) return;
    if (storyTimer) clearTimeout(storyTimer);
    storyTimer = setTimeout(async () => { const c = await renderItem(id, 256); if (c) story = palette(c, 6); }, 500);
  });

  let segBusy = $state(false);
  async function autoSubject() {
    if (!im) return;
    const img = store.imgs.get(im.id); if (!img) return;
    segBusy = true;
    try {
      await segmentSubject(img, store.getMask(im.id));
      store.bumpMask(im.id);
      if (!im.grade.maskMode) set('maskMode', 1);
      ui.showMask = true;
      store.log('Auto-selected subject');
    } catch (e) { ui.notify(`Subject detection failed: ${(e as Error).message}`); }
    segBusy = false;
  }

  let lutInput = $state<HTMLInputElement>();
  async function onLut(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f || !im) return;
    try { const l = await store.importLut(f); set('lutId', l.id); store.log(`Loaded LUT ${l.name}`); }
    catch (err) { ui.notify(`LUT error: ${(err as Error).message}`); }
  }

  let presetName = $state('');
  let snapName = $state('');
</script>

{#snippet section(id: string, title: string)}
  <button type="button" class="sec" class:open={ui.openSection[id]} onclick={() => toggle(id)}>
    <span class="chev">▸</span>{title}
  </button>
{/snippet}

<aside class="panel">
  {#if !im || !g}
    <p class="empty">Add images to start grading.</p>
  {:else}
    <!-- MATCH -->
    {@render section('match', 'Reference match')}
    {#if ui.openSection.match}
      <div class="body">
        {#if store.anchor}
          <div class="anchor">
            <img src={store.thumbs[store.anchor.id] ?? store.imgs.get(store.anchor.id)?.src} alt="" />
            <div><div class="small muted">Anchor</div><div class="name">{store.anchor.name}</div></div>
            <button type="button" class="ghost" onclick={() => store.setAnchor(null)}>Clear</button>
          </div>
        {:else}
          <p class="small muted">Pick one image as the anchor; every other image can be matched to its tone and color.</p>
        {/if}
        <div class="btns">
          <button type="button" onclick={() => store.setAnchor(im.id)} disabled={store.project.anchorId === im.id}>★ Make this the anchor</button>
        </div>
        {#if store.anchor && store.anchor.id !== im.id}
          <label class="chk"><input type="checkbox" checked={g.matchOn} onchange={(e) => set('matchOn', (e.currentTarget as HTMLInputElement).checked)} /> Match this image to the anchor</label>
          <Slider label="Strength" value={g.matchStrength} min={0} max={1} step={0.01} def={0.8} onchange={(v) => set('matchStrength', v)} />
          <div class="seg">
            {#each ['Full', 'Color', 'Tone'] as l, i (l)}
              <button type="button" class:on={g.matchMode === i} onclick={() => set('matchMode', i as 0 | 1 | 2)}>{l}</button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#each SECTIONS as s (s.id)}
      {@render section(s.id, s.title)}
      {#if ui.openSection[s.id]}
        <div class="body">
          {#each s.sliders as d (d.key)}
            <Slider label={d.label} value={g[d.key] as number} min={d.min} max={d.max} step={d.step} hue={d.hue}
              def={D[d.key as NumKey] as number} onchange={(v) => set(d.key, v)} />
          {/each}
        </div>
      {/if}
    {/each}

    <!-- CURVES -->
    {@render section('curves', 'Curves')}
    {#if ui.openSection.curves}
      <div class="body"><CurvesEditor curves={g.curves} onchange={(c) => set('curves', c)} /></div>
    {/if}

    <!-- LUT -->
    {@render section('lut', '3D LUT')}
    {#if ui.openSection.lut}
      <div class="body">
        <div class="btns">
          <select value={g.lutId ?? ''} onchange={(e) => set('lutId', (e.currentTarget as HTMLSelectElement).value || null)}>
            <option value="">None</option>
            {#each store.luts as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
          </select>
          <button type="button" onclick={() => lutInput?.click()}>Load .cube…</button>
          <input bind:this={lutInput} type="file" accept=".cube" hidden onchange={onLut} />
        </div>
        {#if g.lutId}
          <Slider label="LUT strength" value={g.lutStrength} min={0} max={1} step={0.01} def={1} onchange={(v) => set('lutStrength', v)} />
          <button type="button" class="ghost small" onclick={() => { const id = g.lutId!; set('lutId', null); store.deleteLut(id); }}>Delete this LUT from library</button>
        {/if}
      </div>
    {/if}

    <!-- MASK -->
    {@render section('mask', 'Mask & selective grade')}
    {#if ui.openSection.mask}
      <div class="body">
        <div class="btns">
          <button type="button" onclick={autoSubject} disabled={segBusy}>{segBusy ? 'Detecting…' : '✦ Auto subject'}</button>
          <button type="button" class:on={ui.tool === 'brush'} onclick={() => (ui.tool = ui.tool === 'brush' ? 'none' : 'brush')}>🖌 Brush</button>
          <button type="button" class="ghost" onclick={() => store.clearMask(im.id)}>Clear</button>
        </div>
        {#if ui.tool === 'brush'}
          <div class="seg">
            <button type="button" class:on={ui.brushMode === 'add'} onclick={() => (ui.brushMode = 'add')}>Add</button>
            <button type="button" class:on={ui.brushMode === 'erase'} onclick={() => (ui.brushMode = 'erase')}>Erase</button>
          </div>
          <Slider label="Brush size" value={ui.brushSize} min={5} max={400} step={1} def={60} onchange={(v) => ui.setBrush(v)} />
          <Slider label="Softness" value={ui.brushSoft} min={0} max={1} step={0.01} def={0.5} onchange={(v) => (ui.brushSoft = v)} />
        {/if}
        <div class="seg">
          {#each ['Whole image', 'Inside mask', 'Outside mask'] as l, i (l)}
            <button type="button" class:on={g.maskMode === i} onclick={() => set('maskMode', i as 0 | 1 | 2)}>{l}</button>
          {/each}
        </div>
        <label class="chk"><input type="checkbox" bind:checked={ui.showMask} /> Show mask overlay</label>
        <p class="small muted">Color grading applies only where selected; effects apply to the whole frame.</p>
      </div>
    {/if}

    <!-- COLOR SWAP -->
    {@render section('swap', 'Color swap')}
    {#if ui.openSection.swap}
      <div class="body">
        <button type="button" class:on={ui.tool === 'pick'} onclick={() => (ui.tool = ui.tool === 'pick' ? 'none' : 'pick')}>⊕ Pick a color to swap</button>
        {#each g.swaps as s, i (s.id)}
          <div class="swap" class:active={ui.activeSwap === s.id}>
            <div class="swap-head">
              <input type="checkbox" checked={s.enabled} onchange={(e) => setSwap(s, 'enabled', (e.currentTarget as HTMLInputElement).checked)} aria-label="Enable layer" />
              <span class="dot" style="background:oklab({s.pick[0]} {s.pick[1]} {s.pick[2]})"></span>→
              <span class="dot" style="background:oklch({Math.min(0.85, s.pick[0] + s.lightness * 0.2)} {Math.hypot(s.pick[1], s.pick[2]) * s.targetChroma} {s.targetHue})"></span>
              <button type="button" class="link" onclick={() => (ui.activeSwap = ui.activeSwap === s.id ? null : s.id)}>Layer {i + 1}</button>
              <button type="button" class="x" aria-label="Delete layer" onclick={() => { store.beginEdit(im.id); im.grade.swaps.splice(i, 1); store.edited(); }}>×</button>
            </div>
            {#if ui.activeSwap === s.id}
              <Slider label="Target hue" value={s.targetHue} min={0} max={360} step={1} hue def={s.targetHue} onchange={(v) => setSwap(s, 'targetHue', v)} />
              <Slider label="Chroma" value={s.targetChroma} min={0} max={2} step={0.01} def={1} onchange={(v) => setSwap(s, 'targetChroma', v)} />
              <Slider label="Lightness" value={s.lightness} min={-1} max={1} step={0.01} def={0} onchange={(v) => setSwap(s, 'lightness', v)} />
              <Slider label="Range" value={s.range} min={0} max={0.3} step={0.005} def={0.08} onchange={(v) => setSwap(s, 'range', v)} />
              <Slider label="Softness" value={s.softness} min={0} max={0.3} step={0.005} def={0.08} onchange={(v) => setSwap(s, 'softness', v)} />
              <Slider label="Strength" value={s.strength} min={0} max={1} step={0.01} def={1} onchange={(v) => setSwap(s, 'strength', v)} />
            {/if}
          </div>
        {/each}
      </div>
    {/if}

    <!-- SNAPSHOTS -->
    {@render section('snap', `Snapshots (${im.snapshots.length})`)}
    {#if ui.openSection.snap}
      <div class="body">
        <form class="btns" onsubmit={(e) => { e.preventDefault(); store.addSnapshot(im.id, snapName.trim()); snapName = ''; }}>
          <input placeholder="Snapshot name" bind:value={snapName} /><button type="submit">Save</button>
        </form>
        {#each im.snapshots as s (s.id)}
          <div class="item">
            <button type="button" class="link" onclick={() => store.restoreSnapshot(im.id, s.id)} title="Restore">{s.name}</button>
            <span class="small muted">{new Date(s.t).toLocaleString()}</span>
            <button type="button" class="x" aria-label="Delete snapshot" onclick={() => store.deleteSnapshot(im.id, s.id)}>×</button>
          </div>
        {/each}
      </div>
    {/if}

    <!-- PRESETS -->
    {@render section('presets', `Presets (${store.presets.length})`)}
    {#if ui.openSection.presets}
      <div class="body">
        <form class="btns" onsubmit={(e) => { e.preventDefault(); if (presetName.trim()) { store.savePreset(presetName.trim(), $state.snapshot(g) as Grade); presetName = ''; } }}>
          <input placeholder="Preset name" bind:value={presetName} /><button type="submit">Save look</button>
        </form>
        {#each store.presets as p (p.id)}
          <div class="item">
            <button type="button" class="link" onclick={() => { store.setGrade(im.id, p.grade); store.log(`Applied preset ${p.name}`); }}>{p.name}</button>
            <button type="button" class="x" aria-label="Delete preset" onclick={() => store.deletePreset(p.id)}>×</button>
          </div>
        {/each}
      </div>
    {/if}

    <!-- DNA -->
    {@render section('dna', 'Grade DNA & color story')}
    {#if ui.openSection.dna}
      <div class="body">
        <div class="story">
          {#each story as c (c.hex)}<div title="{c.hex} · {Math.round(c.share * 100)}%" style="flex:{c.share};background:{c.hex}"></div>{/each}
        </div>
        <ul class="dna">{#each describeGrade(g, store.anchor?.name ?? null) as line (line)}<li>{line}</li>{/each}</ul>
      </div>
    {/if}

    <div class="foot">
      <button type="button" class="ghost" onclick={() => store.resetGrade(im.id)}>Reset all</button>
      <button type="button" class="ghost" onclick={() => store.applyToAll(im.id)}>Apply to all images</button>
    </div>
  {/if}
</aside>

<style>
  .panel { width: 330px; flex: none; overflow-y: auto; background: var(--panel); border-left: 1px solid var(--border); padding-bottom: 20px; }
  .empty { padding: 20px; color: var(--muted); }
  .sec { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; padding: 12px 16px; font: 600 10.5px var(--mono);
    letter-spacing: .14em; text-transform: uppercase; color: var(--muted); border-top: 1px solid var(--border); cursor: pointer; transition: color .15s; }
  .sec:hover { color: var(--text); } .sec.open { color: var(--text-strong); } .sec.open .chev { color: var(--accent); }
  .chev { transition: transform .15s; font-size: 10px; } .sec.open .chev { transform: rotate(90deg); }
  .body { padding: 2px 16px 14px; display: grid; gap: 6px; }
  .anchor { display: flex; gap: 10px; align-items: center; }
  .anchor img { width: 48px; height: 48px; object-fit: cover; border-radius: 8px; border: 2px solid var(--accent); }
  .anchor .name { font-size: 13px; } .anchor button { margin-left: auto; }
  .btns { display: flex; gap: 6px; flex-wrap: wrap; } .btns input, .btns select { flex: 1; min-width: 0; }
  .seg { display: flex; gap: 2px; padding: 3px; background: var(--input-bg); border: 1px solid var(--border); border-radius: 10px; }
  .seg button { flex: 1; border: 1px solid transparent; border-radius: 7px; background: transparent; min-height: 26px; padding: 3px 8px; color: var(--muted); }
  .seg button.on { color: var(--text-strong); }
  .chk { display: flex; gap: 6px; align-items: center; font-size: 12px; }
  .swap { border: 1px solid var(--border); border-radius: 10px; background: var(--raised); padding: 6px 8px; display: grid; gap: 4px; }
  .swap.active { border-color: var(--accent); }
  .swap-head { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  .dot { width: 14px; height: 14px; border-radius: 50%; border: 1px solid #0008; }
  .item { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .item .x, .swap-head .x { margin-left: auto; }
  .link { all: unset; cursor: pointer; color: var(--text); } .link:hover { color: var(--accent); }
  .x { all: unset; cursor: pointer; color: var(--muted); padding: 0 4px; } .x:hover { color: var(--danger); }
  .story { display: flex; height: 28px; border-radius: 8px; overflow: hidden; }
  .dna { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.5; color: var(--text); }
  .foot { display: flex; gap: 8px; padding: 12px 14px; border-top: 1px solid var(--border); }
  .small { font-size: 11px; } .muted { color: var(--muted); }
  p { margin: 0; }
</style>
