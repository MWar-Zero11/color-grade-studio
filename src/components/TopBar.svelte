<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { BRAND_PARTS } from '../lib/brand';
  import { ui } from '../lib/ui.svelte';
  const [brandA, brandB] = BRAND_PARTS;

  let menu = $state<'projects' | 'activity' | null>(null);
  let renaming = $state<string | null>(null);
  let nameDraft = $state('');
  const im = $derived(store.active);

  const grouped = $derived.by(() => {
    const groups: { id: string | null; name: string; items: typeof store.projects }[] = [];
    for (const f of store.folders) groups.push({ id: f.id, name: f.name, items: store.projects.filter((p) => p.folderId === f.id) });
    groups.push({ id: null, name: 'No folder', items: store.projects.filter((p) => !p.folderId || !store.folders.some((f) => f.id === p.folderId)) });
    return groups;
  });

  function startRename(id: string, name: string) { renaming = id; nameDraft = name; }
  async function commitRename() { if (renaming && nameDraft.trim()) await store.renameProject(renaming, nameDraft.trim()); renaming = null; }
  async function newFolder() { const n = prompt('Folder name'); if (n?.trim()) await store.createFolder(n.trim()); }
  async function delProject(id: string, name: string) { if (confirm(`Delete “${name}” and its images? This cannot be undone.`)) await store.deleteProject(id); }
  const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : new Date(t).toLocaleDateString(); };
</script>

<svelte:window onclick={(e) => { if (!(e.target as HTMLElement).closest('.pop, .popbtn')) menu = null; }} />

<header>
  <div class="brand"><span class="logo"></span><span>{brandA}<b>{brandB}</b></span></div>

  <div class="rel">
    <button type="button" class="popbtn proj" onclick={() => (menu = menu === 'projects' ? null : 'projects')}>
      <span class="muted">Project</span> {store.project.name} ▾
    </button>
    {#if menu === 'projects'}
      <div class="pop projects">
        <div class="pop-actions">
          <button type="button" onclick={() => { store.createProject(); menu = null; }}>+ New project</button>
          <button type="button" class="ghost" onclick={newFolder}>+ Folder</button>
        </div>
        {#each grouped as grp (grp.id ?? 'none')}
          {#if grp.items.length || grp.id}
            <div class="folder">
              <span>📁 {grp.name}</span>
              {#if grp.id}
                <button type="button" class="x" title="Rename folder" onclick={() => { const n = prompt('Rename folder', grp.name); if (n?.trim()) store.renameFolder(grp.id!, n.trim()); }}>✎</button>
                <button type="button" class="x" title="Delete folder (projects are kept)" onclick={() => store.deleteFolder(grp.id!)}>×</button>
              {/if}
            </div>
            {#each grp.items as p (p.id)}
              <div class="proj-row" class:cur={p.id === store.project.id}>
                {#if renaming === p.id}
                  <!-- svelte-ignore a11y_autofocus -->
                  <input bind:value={nameDraft} autofocus onkeydown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') renaming = null; }} onblur={commitRename} />
                {:else}
                  <button type="button" class="link" onclick={() => { store.openProject(p.id); menu = null; }}>{p.name}</button>
                  <span class="muted small">{p.count} img · {ago(p.updatedAt)}</span>
                  <select title="Move to folder" value={p.folderId ?? ''} onchange={(e) => store.moveProject(p.id, (e.currentTarget as HTMLSelectElement).value || null)}>
                    <option value="">—</option>{#each store.folders as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
                  </select>
                  <button type="button" class="x" title="Rename" onclick={() => startRename(p.id, p.name)}>✎</button>
                  <button type="button" class="x" title="Delete" onclick={() => delProject(p.id, p.name)}>×</button>
                {/if}
              </div>
            {/each}
          {/if}
        {/each}
      </div>
    {/if}
  </div>

  <div class="rel">
    <button type="button" class="popbtn ghost" onclick={() => (menu = menu === 'activity' ? null : 'activity')}>◷ Activity</button>
    {#if menu === 'activity'}
      <div class="pop activity">
        {#each store.project.activity.slice(0, 80) as a, i (i)}
          <div class="act"><span>{a.text}</span><span class="muted small">{ago(a.t)}</span></div>
        {:else}<div class="muted">Nothing yet.</div>{/each}
      </div>
    {/if}
  </div>

  <div class="seg view">
    <button type="button" class:on={store.view === 'editor'} onclick={() => (store.view = 'editor')}>Editor</button>
    <button type="button" class:on={store.view === 'board'} onclick={() => (store.view = 'board')}>Mood board</button>
    <button type="button" class:on={store.view === 'help'} onclick={() => (store.view = 'help')}>How to use</button>
  </div>

  <div class="spacer"></div>

  {#if store.view === 'editor' && im}
    <button type="button" class="ghost" title="Undo (Ctrl+Z)" onclick={() => store.undoGrade(im.id)}>↶</button>
    <button type="button" class="ghost" title="Redo (Ctrl+Shift+Z)" onclick={() => store.redoGrade(im.id)}>↷</button>
    <button type="button" class="ghost" title="Copy grade (Ctrl+C)" onclick={() => { store.copyGrade(im.id); ui.notify('Grade copied'); }}>Copy grade</button>
    <button type="button" class="ghost" title="Paste grade (Ctrl+V)" disabled={!store.clipboard} onclick={() => store.pasteGrade(im.id)}>Paste</button>
    <button type="button" class:on={ui.compare} title="Before / after (hold \\ to peek)" onclick={() => (ui.compare = !ui.compare)}>◐ Compare</button>
  {/if}
  <button type="button" class="ghost theme" title="Theme: {ui.theme} (click to change)" onclick={() => ui.cycleTheme()}>
    {ui.theme === 'light' ? '☀ Light' : ui.theme === 'dark' ? '☾ Dark' : '◑ Auto'}
  </button>
  <button type="button" class="primary" disabled={!store.project.images.length} onclick={() => (ui.exportOpen = true)}>Export</button>
</header>

<style>
  header { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--panel); border-bottom: 1px solid var(--border); position: relative; z-index: 20; }
  .brand { display: flex; align-items: center; gap: 6px; font-size: 15px; margin-right: 8px; letter-spacing: .02em; }
  .brand b { color: var(--accent); }
  .logo { width: 18px; height: 18px; border-radius: 50%; background: conic-gradient(#ff5e5e, #ffc85e, #5eff9b, #5ec8ff, #b45eff, #ff5e5e); }
  .rel { position: relative; }
  .proj { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop { position: absolute; top: calc(100% + 6px); left: 0; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; padding: 8px; box-shadow: 0 10px 30px var(--shadow); z-index: 30; }
  .projects { width: 460px; max-height: 70vh; overflow: auto; display: grid; gap: 4px; }
  .pop-actions { display: flex; gap: 6px; margin-bottom: 4px; }
  .folder { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--muted); margin-top: 6px; }
  .proj-row { display: grid; grid-template-columns: 1fr auto 90px auto auto; gap: 6px; align-items: center; padding: 3px 6px 3px 18px; border-radius: 4px; }
  .proj-row.cur { background: var(--hover); }
  .proj-row input { grid-column: 1 / -1; }
  .activity { width: 320px; max-height: 60vh; overflow: auto; display: grid; gap: 4px; }
  .act { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; }
  .view { margin-left: 8px; }
  .spacer { flex: 1; }
  .link { all: unset; cursor: pointer; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .link:hover { color: var(--accent); }
  .x { all: unset; cursor: pointer; color: var(--muted); padding: 0 3px; } .x:hover { color: var(--text); }
  .seg { display: flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
  .seg button { border: 0; border-radius: 0; background: transparent; }
  button.on { background: var(--accent); color: #fff; }
  .small { font-size: 11px; } .muted { color: var(--muted); }
</style>
