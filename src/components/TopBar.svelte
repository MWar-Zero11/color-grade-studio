<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { BRAND_PARTS, DVP_HOME } from '../lib/brand';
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
  <a class="brand" href={DVP_HOME} title="DynamicVibe Productions">
    <img class="mark" src="./brand/DVP_G_Mark_Coral.svg" alt="DVP" width="34" height="34" />
    <span class="word">{brandA}<b>{brandB}</b></span>
  </a>
  <span class="divider" aria-hidden="true"></span>

  <div class="rel">
    <button type="button" class="popbtn proj" onclick={() => (menu = menu === 'projects' ? null : 'projects')}>
      <span class="lbl">Project</span> <span class="pname">{store.project.name}</span> <svg class="chev" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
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
    <button type="button" class="popbtn ghost" onclick={() => (menu = menu === 'activity' ? null : 'activity')}>Activity</button>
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
    <button type="button" class="ghost icon" title="Undo (Ctrl+Z)" aria-label="Undo" onclick={() => store.undoGrade(im.id)}><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M6 4L2.5 7.5 6 11M3 7.5h6.5a4 4 0 010 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -2)"/></svg></button>
    <button type="button" class="ghost icon" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onclick={() => store.redoGrade(im.id)}><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10 4l3.5 3.5L10 11M13 7.5H6.5a4 4 0 000 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 -2)"/></svg></button>
    <button type="button" class="ghost" title="Copy grade (Ctrl+C)" onclick={() => { store.copyGrade(im.id); ui.notify('Grade copied'); }}>Copy grade</button>
    <button type="button" class="ghost" title="Paste grade (Ctrl+V)" disabled={!store.clipboard} onclick={() => store.pasteGrade(im.id)}>Paste</button>
    <button type="button" class:on={ui.compare} title="Before / after (hold \\ to peek)" onclick={() => (ui.compare = !ui.compare)}><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2.5v11" stroke="currentColor" stroke-width="1.4"/><path d="M8 2.5h4.5a2 2 0 012 2v7a2 2 0 01-2 2H8z" fill="currentColor" opacity=".45"/></svg> Compare</button>
  {/if}
  <button type="button" class="theme" title="Switch to {ui.theme === 'light' ? 'dark' : 'light'} mode" aria-label="Switch to {ui.theme === 'light' ? 'dark' : 'light'} mode" onclick={() => ui.toggleTheme()}>
    {#if ui.theme === 'light'}
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 1v1.8M8 13.2V15M1 8h1.8M13.2 8H15M3 3l1.3 1.3M11.7 11.7L13 13M3 13l1.3-1.3M11.7 4.3L13 3"/></g></svg> Light
    {:else}
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M13.5 10.2A6 6 0 015.8 2.5a6 6 0 107.7 7.7z" fill="currentColor"/></svg> Dark
    {/if}
  </button>
  <button type="button" class="primary" disabled={!store.project.images.length} onclick={() => (ui.exportOpen = true)}>Export</button>
</header>

<style>
  header { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: color-mix(in srgb, var(--panel) 88%, transparent); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); position: relative; z-index: 20; }
  .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--text-strong); margin-right: 2px; }
  .mark { width: 34px; height: 34px; display: block; transition: transform .2s; }
  .brand:hover .mark { transform: rotate(-6deg) scale(1.05); }
  .word { font: 700 17px/1 var(--font-display); font-stretch: 125%; letter-spacing: -.01em; }
  .word b { color: var(--accent); font-weight: 700; }
  .divider { width: 1px; height: 24px; background: var(--border); margin: 0 6px; }
  .rel { position: relative; }
  .proj { max-width: 300px; display: inline-flex; align-items: center; gap: 7px; }
  .lbl { font: 600 10px var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
  .pname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chev { color: var(--muted); flex: none; }
  .pop { position: absolute; top: calc(100% + 8px); left: 0; background: var(--raised); border: 1px solid var(--border); border-radius: 12px; padding: 10px; box-shadow: 0 18px 50px -10px var(--shadow); z-index: 30; }
  .projects { width: 470px; max-height: 70vh; overflow: auto; display: grid; gap: 4px; }
  .pop-actions { display: flex; gap: 6px; margin-bottom: 4px; }
  .folder { display: flex; gap: 6px; align-items: center; font: 600 10.5px var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-top: 8px; }
  .proj-row { display: grid; grid-template-columns: 1fr auto 90px auto auto; gap: 6px; align-items: center; padding: 3px 6px 3px 18px; border-radius: 6px; }
  .proj-row.cur { background: var(--accent-soft); }
  .proj-row input { grid-column: 1 / -1; }
  .activity { width: 320px; max-height: 60vh; overflow: auto; display: grid; gap: 4px; }
  .act { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; }
  .view { margin-left: 6px; }
  .spacer { flex: 1; }
  .link { all: unset; cursor: pointer; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .link:hover { color: var(--accent); }
  .x { all: unset; cursor: pointer; color: var(--muted); padding: 0 3px; } .x:hover { color: var(--text); }
  .seg { display: flex; gap: 2px; padding: 3px; background: var(--input-bg); border: 1px solid var(--border); border-radius: 10px; }
  .seg button { border: 1px solid transparent; border-radius: 7px; background: transparent; min-height: 28px; padding: 4px 12px; color: var(--muted); }
  .seg button:hover:not(.on) { color: var(--text); border-color: transparent; }
  .seg button.on { color: var(--text-strong); }
  button { display: inline-flex; align-items: center; gap: 6px; }
  .icon { padding: 6px 8px; }
  .theme { border-radius: 999px; padding: 5px 12px 5px 9px; }
  .theme svg { color: var(--accent); }
  .small { font-size: 11px; } .muted { color: var(--muted); }
  @media (max-width: 1100px) { .word { display: none; } .lbl { display: none; } }
</style>
