<script lang="ts">
  import { onMount } from 'svelte';
  import Board from './components/Board.svelte';
  import Editor from './components/Editor.svelte';
  import ExportDialog from './components/ExportDialog.svelte';
  import Filmstrip from './components/Filmstrip.svelte';
  import Help from './components/Help.svelte';
  import Panel from './components/Panel.svelte';
  import TopBar from './components/TopBar.svelte';
  import { refreshThumbs, resetThumbCache } from './lib/engine';
  import { sampleFiles } from './lib/samples';
  import { store } from './lib/store.svelte';
  import { ui } from './lib/ui.svelte';

  let fileInput: HTMLInputElement;
  let dragging = $state(false);

  onMount(() => {
    store.init();
    const flush = () => { if (document.visibilityState === 'hidden') store.flush(); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', () => store.flush());
    return () => document.removeEventListener('visibilitychange', flush);
  });

  // #help deep link <-> view
  $effect(() => {
    const want = store.view === 'help' ? '#help' : '';
    if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search);
  });
  onMount(() => {
    const h = () => { if (location.hash === '#help') store.view = 'help'; };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  });

  // Keep thumbnails in sync with grades (debounced).
  let thumbTimer: ReturnType<typeof setTimeout> | null = null;
  let lastProject = '';
  $effect(() => {
    void JSON.stringify(store.project.images.map((i) => i.grade));
    void store.project.anchorId; void store.renderTick; void JSON.stringify(store.maskVersion);
    if (store.project.id !== lastProject) { lastProject = store.project.id; resetThumbCache(); }
    if (thumbTimer) clearTimeout(thumbTimer);
    thumbTimer = setTimeout(() => refreshThumbs(), 450);
  });

  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
  };

  function keydown(e: KeyboardEvent) {
    if (typing(e) || store.view !== 'editor') return;
    const im = store.active;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && im) { e.preventDefault(); if (e.shiftKey) store.redoGrade(im.id); else store.undoGrade(im.id); }
    else if (mod && e.key.toLowerCase() === 'y' && im) { e.preventDefault(); store.redoGrade(im.id); }
    else if (mod && e.key.toLowerCase() === 'c' && im && !window.getSelection()?.toString()) { store.copyGrade(im.id); ui.notify('Grade copied'); }
    else if (mod && e.key.toLowerCase() === 'v' && im && store.clipboard) { e.preventDefault(); store.pasteGrade(im.id); ui.notify('Grade pasted'); }
    else if (e.key === '\\') ui.holdOriginal = true;
    else if (e.key === 'Escape') ui.tool = 'none';
    else if (e.key.toLowerCase() === 'b' && !mod) ui.tool = ui.tool === 'brush' ? 'none' : 'brush';
    else if (e.key.toLowerCase() === 'x' && ui.tool === 'brush') ui.brushMode = ui.brushMode === 'add' ? 'erase' : 'add';
    else if (e.key === '[' && ui.tool === 'brush') ui.setBrush(Math.max(5, ui.brushSize - 10));
    else if (e.key === ']' && ui.tool === 'brush') ui.setBrush(Math.min(400, ui.brushSize + 10));
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && im) {
      const l = store.project.images, i = l.findIndex((x) => x.id === im.id);
      const n = l[(i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; if (n) store.select(n.id);
    }
  }
  function keyup(e: KeyboardEvent) { if (e.key === '\\') ui.holdOriginal = false; }

  function onDrop(e: DragEvent) {
    e.preventDefault(); dragging = false;
    if (e.dataTransfer?.files.length) store.addFiles(e.dataTransfer.files);
  }
  async function loadSamples() { store.addFiles(await sampleFiles()); }
</script>

<svelte:window onkeydown={keydown} onkeyup={keyup}
  ondragover={(e) => { e.preventDefault(); if (e.dataTransfer?.types.includes('Files')) dragging = true; }}
  ondragleave={(e) => { if (!e.relatedTarget) dragging = false; }}
  ondrop={onDrop} />

<div class="app">
  <div class="mobile">This app is designed for desktop browsers.</div>
  <TopBar />
  <div class="main">
    {#if store.view === 'help'}
      <Help />
    {:else if store.view === 'board'}
      <Board />
    {:else}
      <div class="center">
        {#if !store.project.images.length && store.ready}
          <div class="empty">
            <h1>Grade a whole set of images to one look</h1>
            <p>Drop images anywhere, pick an anchor, match the rest, then fine-tune.</p>
            <div class="row">
              <button type="button" class="primary" onclick={() => fileInput.click()}>Choose images…</button>
              <button type="button" onclick={loadSamples}>Try sample images</button>
            </div>
            <p class="muted">Everything stays in your browser. Nothing is uploaded. · <button type="button" class="linkbtn" onclick={() => (store.view = 'help')}>How to use</button></p>
          </div>
        {:else}
          <Editor />
        {/if}
        <Filmstrip onadd={() => fileInput.click()} />
      </div>
      <Panel />
    {/if}
  </div>
  <input bind:this={fileInput} type="file" accept="image/*" multiple hidden
    onchange={(e) => { const f = (e.currentTarget as HTMLInputElement).files; if (f) store.addFiles(f); (e.currentTarget as HTMLInputElement).value = ''; }} />
  {#if dragging}<div class="drop">Drop images to add them to “{store.project.name}”</div>{/if}
  {#if ui.exportOpen}<ExportDialog />{/if}
  {#if store.busy}<div class="toast">{store.busy}</div>{:else if ui.toast}<div class="toast">{ui.toast}</div>{/if}
</div>

<style>
  .app { height: 100vh; display: flex; flex-direction: column; }
  .main { flex: 1; display: flex; min-height: 0; }
  .center { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .empty { flex: 1; display: grid; place-content: center; text-align: center; gap: 10px; padding: 40px; }
  .empty h1 { margin: 0; font-size: 28px; font-weight: 600; }
  .empty p { margin: 0; color: var(--muted); }
  .empty .row { display: flex; gap: 10px; justify-content: center; margin: 10px 0; }
  .drop { position: fixed; inset: 12px; border: 2px dashed var(--accent); border-radius: 14px; background: #0009; display: grid; place-items: center; font-size: 20px; z-index: 60; pointer-events: none; }
  .toast { position: fixed; bottom: 110px; left: 50%; transform: translateX(-50%); background: var(--panel-2); border: 1px solid var(--border); padding: 8px 14px; border-radius: 6px; font-size: 13px; z-index: 70; }
  .mobile { display: none; }
  @media (max-width: 760px) { .mobile { display: block; background: var(--accent); color: #fff; padding: 6px 10px; font-size: 12px; } }
  .muted { color: var(--muted); }
  .linkbtn { all: unset; cursor: pointer; color: var(--accent); }
</style>
