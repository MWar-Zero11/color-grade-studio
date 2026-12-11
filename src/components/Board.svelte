<script lang="ts">
  import { store, type ImageItem, type Note } from '../lib/store.svelte';

  const CARD_W = 220;
  const PAD = 10;
  const CAPTION = 34;
  const NOTE_H = 140; // approximate, for centers and fit
  const NOTE_COLORS = ['#ffe58a', '#ffb3c1', '#a8e6cf', '#a0c4ff'];

  let viewport: HTMLDivElement;
  let pan = $state({ x: 40, y: 40 });
  let zoom = $state(1);
  let connectMode = $state(false);
  let connectFrom = $state<string | null>(null);
  let spaceDown = $state(false);
  let panning = $state(false);
  let hoverThread = $state<string | null>(null);
  let link = $state<{ from: string; x: number; y: number } | null>(null);

  const p = $derived(store.project);

  function cardH(im: ImageItem) {
    const inner = CARD_W - PAD * 2;
    return PAD + inner * (im.h / Math.max(1, im.w)) + CAPTION;
  }

  function center(id: string): { x: number; y: number } | null {
    const im = p.images.find((i) => i.id === id);
    if (im) return { x: im.board.x + CARD_W / 2, y: im.board.y + cardH(im) / 2 };
    const n = p.notes.find((x) => x.id === id);
    if (n) return { x: n.x + n.w / 2, y: n.y + NOTE_H / 2 };
    return null;
  }

  function curve(a: { x: number; y: number }, b: { x: number; y: number }) {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const sag = Math.min(90, dist * 0.15);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + sag;
    return `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
  }

  function toWorld(cx: number, cy: number) {
    const r = viewport.getBoundingClientRect();
    return { x: (cx - r.left - pan.x) / zoom, y: (cy - r.top - pan.y) / zoom };
  }

  // ---------- pan / zoom
  let panStart: { x: number; y: number; px: number; py: number } | null = null;

  function isBg(t: EventTarget | null) {
    return t instanceof Element && t.hasAttribute('data-bg');
  }

  function onBgDown(e: PointerEvent) {
    const bg = isBg(e.target);
    if (!(bg || e.button === 1 || spaceDown)) return;
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    if (bg && connectMode && e.button === 0) connectFrom = null;
    panStart = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    panning = true;
    viewport.setPointerCapture(e.pointerId);
  }
  function onBgMove(e: PointerEvent) {
    if (!panStart) return;
    pan = { x: panStart.px + e.clientX - panStart.x, y: panStart.py + e.clientY - panStart.y };
  }
  function onBgUp(e: PointerEvent) {
    if (!panStart) return;
    panStart = null;
    panning = false;
    if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId);
  }

  function setZoomAt(nz: number, cx: number, cy: number) {
    const r = viewport.getBoundingClientRect();
    const z = Math.min(4, Math.max(0.1, nz));
    const sx = cx - r.left, sy = cy - r.top;
    pan = { x: sx - (sx - pan.x) * (z / zoom), y: sy - (sy - pan.y) * (z / zoom) };
    zoom = z;
  }

  $effect(() => {
    const el = viewport;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) setZoomAt(zoom * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      else pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY };
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  $effect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
      if (e.code === 'Space') { spaceDown = true; e.preventDefault(); }
      if (e.key === 'Escape') { connectFrom = null; connectMode = false; link = null; }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') spaceDown = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  });

  function fit() {
    const boxes: { x1: number; y1: number; x2: number; y2: number }[] = [
      ...p.images.map((im) => ({ x1: im.board.x, y1: im.board.y, x2: im.board.x + CARD_W, y2: im.board.y + cardH(im) })),
      ...p.notes.map((n) => ({ x1: n.x, y1: n.y, x2: n.x + n.w, y2: n.y + NOTE_H })),
    ];
    const r = viewport.getBoundingClientRect();
    if (!boxes.length) { pan = { x: 40, y: 40 }; zoom = 1; return; }
    const x1 = Math.min(...boxes.map((b) => b.x1)), y1 = Math.min(...boxes.map((b) => b.y1));
    const x2 = Math.max(...boxes.map((b) => b.x2)), y2 = Math.max(...boxes.map((b) => b.y2));
    const z = Math.min(2, Math.max(0.1, Math.min(r.width / (x2 - x1 + 80), r.height / (y2 - y1 + 80))));
    zoom = z;
    pan = { x: (r.width - (x2 - x1) * z) / 2 - x1 * z, y: (r.height - (y2 - y1) * z) / 2 - y1 * z };
  }

  // ---------- items: move / link / connect
  let drag: { id: string; kind: 'card' | 'note'; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null = null;

  function itemDown(e: PointerEvent, id: string, kind: 'card' | 'note') {
    if (e.button !== 0 || spaceDown) return; // let space/middle bubble to pan
    e.stopPropagation();
    if (connectMode) {
      if (!connectFrom) connectFrom = id;
      else { store.connect(connectFrom, id); connectFrom = null; }
      return;
    }
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    if (e.shiftKey) {
      const w = toWorld(e.clientX, e.clientY);
      link = { from: id, x: w.x, y: w.y };
      return;
    }
    const pos = kind === 'card' ? p.images.find((i) => i.id === id)!.board : p.notes.find((n) => n.id === id)!;
    drag = { id, kind, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false };
  }

  function itemMove(e: PointerEvent) {
    if (link) {
      const w = toWorld(e.clientX, e.clientY);
      link = { ...link, x: w.x, y: w.y };
      return;
    }
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / zoom, dy = (e.clientY - drag.sy) / zoom;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
    if (drag.kind === 'card') {
      const im = p.images.find((i) => i.id === drag!.id);
      if (im) { im.board.x = drag.ox + dx; im.board.y = drag.oy + dy; }
    } else {
      const n = p.notes.find((x) => x.id === drag!.id);
      if (n) { n.x = drag.ox + dx; n.y = drag.oy + dy; }
    }
  }

  function itemUp(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (link) {
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-item]') as HTMLElement | null;
      const to = hit?.dataset.item;
      if (to && to !== link.from) store.connect(link.from, to);
      link = null;
      return;
    }
    if (drag) {
      if (drag.moved) store.save();
      drag = null;
    }
  }

  function openInEditor(id: string) {
    store.select(id);
    store.view = 'editor';
  }

  function toggleAnchor(id: string) {
    store.setAnchor(p.anchorId === id ? null : id);
  }

  function viewportCenter() {
    const r = viewport.getBoundingClientRect();
    return toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  function addNoteCenter() {
    const c = viewportCenter();
    store.addNote(c.x - 100, c.y - 60);
  }

  function onBgDbl(e: MouseEvent) {
    if (!isBg(e.target)) return;
    const w = toWorld(e.clientX, e.clientY);
    store.addNote(w.x - 100, w.y - 20);
  }

  function setNoteColor(n: Note, c: string) { n.color = c; store.save(); }

  const anchorLines = $derived.by(() => {
    if (!p.anchorId) return [];
    const a = center(p.anchorId);
    if (!a) return [];
    return p.images
      .filter((im) => im.id !== p.anchorId && im.grade.matchOn)
      .map((im) => ({ id: im.id, a, b: center(im.id)! }))
      .filter((l) => l.b);
  });

  const threadPaths = $derived(
    p.threads
      .map((t) => {
        const a = center(t.from), b = center(t.to);
        return a && b ? { id: t.id, d: curve(a, b) } : null;
      })
      .filter((x): x is { id: string; d: string } => !!x),
  );
</script>

<div class="board">
  <div class="toolbar">
    <button type="button" onclick={addNoteCenter}>+ Note</button>
    <button type="button" class:on={connectMode} onclick={() => { connectMode = !connectMode; connectFrom = null; }}
      title="Click one item, then another, to tie a thread. Shift+drag also works.">
      {connectMode ? (connectFrom ? 'Pick second item…' : 'Pick first item…') : 'Connect'}
    </button>
    <span class="sep"></span>
    <button type="button" onclick={() => { const r = viewport.getBoundingClientRect(); setZoomAt(zoom / 1.2, r.left + r.width / 2, r.top + r.height / 2); }} aria-label="Zoom out">−</button>
    <span class="zoom">{Math.round(zoom * 100)}%</span>
    <button type="button" onclick={() => { const r = viewport.getBoundingClientRect(); setZoomAt(zoom * 1.2, r.left + r.width / 2, r.top + r.height / 2); }} aria-label="Zoom in">+</button>
    <button type="button" onclick={fit}>Fit</button>
    <span class="hint">Drag to pan · Ctrl+scroll to zoom · Shift+drag between items to connect · Double-click to add a note</span>
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="viewport"
    class:panning
    class:space={spaceDown}
    data-bg
    bind:this={viewport}
    onpointerdown={onBgDown}
    onpointermove={onBgMove}
    onpointerup={onBgUp}
    onpointercancel={onBgUp}
    ondblclick={onBgDbl}
    style="background-position: {pan.x}px {pan.y}px; background-size: {24 * zoom}px {24 * zoom}px, {97 * zoom}px {97 * zoom}px;"
  >
    <div class="world" data-bg style="transform: translate({pan.x}px, {pan.y}px) scale({zoom});">
      <svg class="strings" width="1" height="1">
        {#each anchorLines as l (l.id)}
          <line x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} class="anchor-line" />
        {/each}
        {#each threadPaths as t (t.id)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g
            class="thread"
            class:hover={hoverThread === t.id}
            onpointerenter={() => (hoverThread = t.id)}
            onpointerleave={() => (hoverThread = null)}
            onpointerdown={(e) => e.stopPropagation()}
            onclick={() => { store.removeThread(t.id); hoverThread = null; }}
          >
            <title>Click to cut this thread</title>
            <path d={t.d} class="hit" />
            <path d={t.d} class="string" />
          </g>
        {/each}
        {#if link}
          {@const a = center(link.from)}
          {#if a}<path d={curve(a, link)} class="string pending" />{/if}
        {/if}
      </svg>

      {#each p.images as im (im.id)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="card"
          class:anchor={p.anchorId === im.id}
          class:picked={connectFrom === im.id}
          data-item={im.id}
          style="left:{im.board.x}px; top:{im.board.y}px; width:{CARD_W}px; transform: rotate({im.board.rot}deg);"
          onpointerdown={(e) => itemDown(e, im.id, 'card')}
          onpointermove={itemMove}
          onpointerup={itemUp}
          onpointercancel={itemUp}
          ondblclick={(e) => { e.stopPropagation(); openInEditor(im.id); }}
        >
          <div class="photo" style="height:{(CARD_W - PAD * 2) * (im.h / Math.max(1, im.w))}px">
            <img src={store.thumbs[im.id] ?? store.imgs.get(im.id)?.src} alt={im.name} draggable="false" />
          </div>
          <div class="caption" title={im.name}>{im.name}</div>
          {#if p.anchorId === im.id}<div class="star" title="Anchor">★</div>{/if}
          <div class="actions">
            <button type="button" title={p.anchorId === im.id ? 'Clear anchor' : 'Set as anchor'}
              onpointerdown={(e) => e.stopPropagation()} onclick={() => toggleAnchor(im.id)}>★</button>
            <button type="button" title="Open in editor"
              onpointerdown={(e) => e.stopPropagation()} onclick={() => openInEditor(im.id)}>Edit</button>
          </div>
        </div>
      {/each}

      {#each p.notes as n (n.id)}
        <div
          class="note"
          class:picked={connectFrom === n.id}
          data-item={n.id}
          style="left:{n.x}px; top:{n.y}px; width:{n.w}px; background:{n.color};"
        >
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="note-head"
            onpointerdown={(e) => itemDown(e, n.id, 'note')}
            onpointermove={itemMove}
            onpointerup={itemUp}
            onpointercancel={itemUp}
          >
            {#each NOTE_COLORS as c (c)}
              <button type="button" class="swatch" style="background:{c}" aria-label="Note color"
                onpointerdown={(e) => e.stopPropagation()} onclick={() => setNoteColor(n, c)}></button>
            {/each}
            <span class="grip"></span>
            <button type="button" class="del" aria-label="Delete note"
              onpointerdown={(e) => e.stopPropagation()} onclick={() => store.removeNote(n.id)}>×</button>
          </div>
          <textarea
            bind:value={n.text}
            placeholder="Write a note…"
            oninput={() => store.save()}
            onpointerdown={(e) => { if (connectMode) itemDown(e, n.id, 'note'); else e.stopPropagation(); }}
          ></textarea>
        </div>
      {/each}
    </div>

    {#if !p.images.length}
      <div class="empty">Add images in the editor, then arrange them here.</div>
    {/if}
  </div>
</div>

<style>
  .board { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; }
  .toolbar {
    display: flex; align-items: center; gap: 6px; padding: 6px 10px;
    background: var(--board-bar); border-bottom: 1px solid var(--board-bar-border); color: var(--board-text); font-size: 13px;
  }
  .toolbar button {
    background: var(--board-btn); color: var(--board-text); border: 1px solid var(--board-btn-border); border-radius: 6px;
    padding: 4px 10px; font: inherit; cursor: pointer;
  }
  .toolbar button:hover { background: var(--board-btn-hover); }
  .toolbar button.on { background: #c0392b; border-color: #e0574a; color: #fff; }
  .sep { width: 1px; height: 18px; background: var(--board-btn-border); margin: 0 4px; }
  .zoom { min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; }
  .hint { margin-left: auto; opacity: 0.55; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .viewport {
    position: relative; flex: 1; overflow: hidden; cursor: default; touch-action: none; user-select: none;
    background-color: var(--board-bg);
    background-image:
      radial-gradient(circle at 30% 40%, rgba(255, 230, 190, 0.07) 1px, transparent 1.6px),
      radial-gradient(circle at 70% 60%, rgba(0, 0, 0, 0.18) 1.2px, transparent 2px);
  }
  .viewport.space, .viewport.panning { cursor: grab; }
  .viewport.panning { cursor: grabbing; }
  .world { position: absolute; left: 0; top: 0; width: 1px; height: 1px; transform-origin: 0 0; }

  .strings { position: absolute; left: 0; top: 0; overflow: visible; }
  .anchor-line { stroke: #e2b84a; stroke-width: 1.5; stroke-dasharray: 6 6; opacity: 0.6; pointer-events: none; }
  .thread { cursor: pointer; }
  .thread .hit { fill: none; stroke: transparent; stroke-width: 14; pointer-events: stroke; }
  .string { fill: none; stroke: #c0392b; stroke-width: 2; stroke-linecap: round; pointer-events: none;
    filter: drop-shadow(0 2px 1px rgba(0, 0, 0, 0.45)); }
  .thread.hover .string { stroke: #ff6b5b; stroke-width: 3; stroke-dasharray: 5 4; }
  .string.pending { stroke-dasharray: 4 4; opacity: 0.8; }

  .card {
    position: absolute; background: #fbf8f2; padding: 10px 10px 0; box-sizing: border-box; cursor: grab;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45), 0 1px 2px rgba(0, 0, 0, 0.4); border-radius: 2px;
  }
  .card:active { cursor: grabbing; }
  .card.anchor { box-shadow: 0 0 0 3px #e2b84a, 0 6px 16px rgba(0, 0, 0, 0.45); }
  .card.picked, .note.picked { outline: 3px solid #ff6b5b; outline-offset: 3px; }
  .photo { background: #222; overflow: hidden; }
  .photo img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
  .caption {
    height: 34px; line-height: 34px; text-align: center; color: #3b322b; font-size: 14px;
    font-family: 'Segoe Print', 'Bradley Hand', cursive; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .star {
    position: absolute; top: -12px; right: -12px; width: 28px; height: 28px; border-radius: 50%;
    background: #e2b84a; color: #3a2e24; display: grid; place-items: center; font-size: 16px;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
  }
  .actions { position: absolute; top: 16px; left: 16px; display: none; gap: 4px; }
  .card:hover .actions { display: flex; }
  .actions button {
    background: rgba(20, 16, 13, 0.8); color: #fff; border: none; border-radius: 4px;
    padding: 3px 7px; font-size: 12px; cursor: pointer;
  }
  .actions button:hover { background: #c0392b; }

  .note {
    position: absolute; box-sizing: border-box; border-radius: 2px; color: #2b2520;
    box-shadow: 0 5px 12px rgba(0, 0, 0, 0.4);
  }
  .note-head { display: flex; align-items: center; gap: 4px; padding: 5px 6px; cursor: grab; background: rgba(0, 0, 0, 0.06); }
  .grip { flex: 1; }
  .swatch { width: 12px; height: 12px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, 0.3); padding: 0; cursor: pointer; }
  .del { background: none; border: none; font-size: 16px; line-height: 1; cursor: pointer; color: #2b2520; padding: 0 2px; }
  .note textarea {
    display: block; width: 100%; box-sizing: border-box; min-height: 100px; resize: vertical; border: none;
    background: transparent; padding: 6px 8px 10px; font: 14px/1.4 'Segoe Print', 'Bradley Hand', cursive; color: inherit; outline: none;
  }

  .empty {
    position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none;
    color: rgba(233, 223, 211, 0.6); font-size: 16px;
  }
</style>
