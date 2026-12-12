<script lang="ts">
  import { store } from '../lib/store.svelte';
  let { onadd }: { onadd: () => void } = $props();
</script>

<div class="strip">
  <button type="button" class="add" onclick={onadd} title="Add images">＋<span>Add</span></button>
  {#each store.project.images as im (im.id)}
    <div class="cell" class:active={store.active?.id === im.id}>
      <button type="button" class="thumb" onclick={() => store.select(im.id)} title={im.name}>
        <img src={store.thumbs[im.id] ?? store.imgs.get(im.id)?.src} alt={im.name} draggable="false" />
      </button>
      {#if store.project.anchorId === im.id}<span class="star" title="Anchor">★</span>
      {:else if im.grade.matchOn && store.project.anchorId}<span class="linked" title="Matched to anchor">⛓</span>{/if}
      <div class="tools">
        <button type="button" title="Make anchor" onclick={() => store.setAnchor(im.id)}>★</button>
        <button type="button" title="Remove image" onclick={() => { if (confirm(`Remove ${im.name}?`)) store.removeImage(im.id); }}>×</button>
      </div>
    </div>
  {/each}
</div>

<style>
  .strip { display: flex; gap: 10px; padding: 9px 14px; overflow-x: auto; background: var(--panel); border-top: 1px solid var(--border); height: 96px; flex: none; }
  .add { flex: none; width: 76px; display: grid; place-items: center; font-size: 22px; border: 1px dashed var(--border-hover); border-radius: 10px; background: transparent; color: var(--muted); }
  .add:hover { color: var(--accent); border-color: var(--accent-line); }
  .add span { font-size: 11px; }
  .cell { position: relative; flex: none; height: 76px; }
  .thumb { all: unset; display: block; height: 100%; cursor: pointer; border-radius: 8px; outline: 2px solid transparent; outline-offset: 2px; transition: outline-color .15s; }
  .thumb:hover { outline-color: var(--border-hover); }
  .cell.active .thumb { outline-color: var(--accent); }
  img { height: 76px; max-width: 140px; object-fit: cover; border-radius: 8px; display: block; }
  .star, .linked { position: absolute; top: 3px; left: 5px; font-size: 13px; color: var(--gold); text-shadow: 0 0 3px #000; }
  .linked { color: #ddd; font-size: 11px; }
  .tools { position: absolute; top: 2px; right: 2px; display: none; gap: 2px; }
  .cell:hover .tools { display: flex; }
  .tools button { padding: 0 5px; font-size: 11px; line-height: 18px; background: rgba(8,9,11,.75); color: #f6ead6; border: 0; min-height: 0; border-radius: 4px; }
</style>
