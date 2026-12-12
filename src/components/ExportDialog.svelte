<script lang="ts">
  import { exportAll, exportOne, loadWatermark, saveWatermark, type Fmt, type Watermark } from '../lib/exporter';
  import { store } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  let fmt = $state<Fmt>('png');
  let quality = $state(0.92);
  let scope = $state<'current' | 'all'>('current');
  let wm = $state<Watermark>(loadWatermark());
  let progress = $state<string | null>(null);
  let wmInput = $state<HTMLInputElement>();

  $effect(() => saveWatermark($state.snapshot(wm) as Watermark));

  function onWmImage(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => (wm.image = r.result as string);
    r.readAsDataURL(f);
  }

  async function go() {
    const w = $state.snapshot(wm) as Watermark;
    try {
      if (scope === 'current' && store.active) { progress = 'Rendering…'; await exportOne(store.active.id, fmt, quality, w); }
      else {
        const ids = store.project.images.map((i) => i.id);
        progress = `0 / ${ids.length}`;
        await exportAll(ids, fmt, quality, w, (n) => (progress = `${n} / ${ids.length}`));
      }
      ui.exportOpen = false;
    } catch (e) { ui.notify(`Export failed: ${(e as Error).message}`); }
    progress = null;
  }
</script>

<div class="backdrop" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) ui.exportOpen = false; }}>
  <div class="dlg" role="dialog" aria-label="Export">
    <h3>Export</h3>
    <div class="seg">
      <button type="button" class:on={scope === 'current'} onclick={() => (scope = 'current')}>Current image</button>
      <button type="button" class:on={scope === 'all'} onclick={() => (scope = 'all')}>All {store.project.images.length} (zip)</button>
    </div>
    <div class="row">
      <span>Format</span>
      <div class="seg"><button type="button" class:on={fmt === 'png'} onclick={() => (fmt = 'png')}>PNG</button><button type="button" class:on={fmt === 'jpeg'} onclick={() => (fmt = 'jpeg')}>JPEG</button></div>
      {#if fmt === 'jpeg'}<label class="q">Quality <input type="range" min="0.5" max="1" step="0.01" bind:value={quality} /> {Math.round(quality * 100)}</label>{/if}
    </div>

    <fieldset>
      <legend><label><input type="checkbox" bind:checked={wm.enabled} /> Watermark</label></legend>
      {#if wm.enabled}
        <div class="row"><span>Text</span><input bind:value={wm.text} placeholder="© Your name" /></div>
        <div class="row"><span>Logo</span>
          <button type="button" onclick={() => wmInput?.click()}>{wm.image ? 'Replace image' : 'Use image…'}</button>
          {#if wm.image}<img src={wm.image} alt="" class="wmprev" /><button type="button" class="ghost" onclick={() => (wm.image = null)}>Remove</button>{/if}
          <input bind:this={wmInput} type="file" accept="image/*" hidden onchange={onWmImage} />
        </div>
        <div class="row"><span>Position</span>
          <select bind:value={wm.pos} disabled={wm.tiled}>
            <option value="br">Bottom right</option><option value="bl">Bottom left</option><option value="tr">Top right</option><option value="tl">Top left</option><option value="c">Center</option>
          </select>
          <label><input type="checkbox" bind:checked={wm.tiled} /> Tiled</label>
        </div>
        <div class="row"><span>Opacity</span><input type="range" min="0.05" max="1" step="0.01" bind:value={wm.opacity} /></div>
        <div class="row"><span>Size</span><input type="range" min="0.015" max="0.12" step="0.001" bind:value={wm.scale} /></div>
      {/if}
    </fieldset>

    <div class="actions">
      <button type="button" class="ghost" onclick={() => (ui.exportOpen = false)}>Cancel</button>
      <button type="button" class="primary" disabled={!!progress} onclick={go}>{progress ?? 'Export'}</button>
    </div>
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; background: rgba(8,9,11,.62); backdrop-filter: blur(6px); display: grid; place-items: center; z-index: 50; }
  .dlg { width: 460px; background: var(--raised); border: 1px solid var(--border); border-radius: 16px; padding: 22px; box-shadow: 0 30px 80px -20px var(--shadow); display: grid; gap: 12px; }
  h3 { margin: 0; font: 700 18px var(--font-display); font-stretch: 125%; color: var(--text-strong); }
  .row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .row > span { width: 72px; color: var(--muted); font: 600 10px var(--mono); letter-spacing: .12em; text-transform: uppercase; }
  .row input:not([type='checkbox']) { flex: 1; }
  .seg { display: flex; gap: 2px; padding: 3px; background: var(--input-bg); border: 1px solid var(--border); border-radius: 10px; }
  .seg button { flex: 1; border: 1px solid transparent; border-radius: 7px; background: transparent; min-height: 26px; color: var(--muted); }
  .seg button.on { color: var(--text-strong); }
  fieldset { border: 1px solid var(--border); border-radius: 12px; display: grid; gap: 8px; }
  .wmprev { height: 24px; }
  .q { display: flex; gap: 6px; align-items: center; font-size: 12px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
