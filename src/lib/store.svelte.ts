// App state (Svelte 5 runes) + local-first persistence.
import { parseCube, type Lut3D } from './cube';
import { dbAll, dbDel, dbGet, dbPut } from './db';
import { cloneGrade, defaultGrade, normalizeGrade, type Grade } from './grade';
import { buildMatch, computeStats, type ImageStats, type MatchParams } from './match';

export interface Snapshot { id: string; name: string; grade: Grade; t: number }
export interface ImageItem {
  id: string; name: string; w: number; h: number;
  grade: Grade;
  snapshots: Snapshot[];
  board: { x: number; y: number; rot: number };
}
export interface Note { id: string; x: number; y: number; w: number; text: string; color: string }
export interface Thread { id: string; from: string; to: string }
export interface Activity { t: number; text: string }
export interface Project {
  id: string; name: string; folderId: string | null; anchorId: string | null; activeId: string | null;
  images: ImageItem[]; notes: Note[]; threads: Thread[]; activity: Activity[];
  createdAt: number; updatedAt: number;
}
export interface Folder { id: string; name: string }
export interface Preset { id: string; name: string; grade: Grade }
export interface ProjectMeta { id: string; name: string; folderId: string | null; updatedAt: number; count: number }

const uid = () => crypto.randomUUID();
const MASK_MAX = 1536;

function newProject(name = 'Untitled project', folderId: string | null = null): Project {
  const t = Date.now();
  return { id: uid(), name, folderId, anchorId: null, activeId: null, images: [], notes: [], threads: [], activity: [], createdAt: t, updatedAt: t };
}

class Store {
  project = $state<Project>(newProject());
  projects = $state<ProjectMeta[]>([]);
  folders = $state<Folder[]>([]);
  presets = $state<Preset[]>([]);
  luts = $state<{ id: string; name: string }[]>([]);
  thumbs = $state<Record<string, string>>({});
  view = $state<'editor' | 'board' | 'help'>(typeof location !== 'undefined' && location.hash === '#help' ? 'help' : 'editor');
  ready = $state(false);
  busy = $state<string | null>(null);
  renderTick = $state(0);
  clipboard = $state<Grade | null>(null);

  // Non-reactive runtime caches.
  imgs = new Map<string, HTMLImageElement>();
  stats = new Map<string, ImageStats>();
  matches = new Map<string, MatchParams>();
  masks = new Map<string, HTMLCanvasElement>();
  maskVersion = $state<Record<string, number>>({});
  lutCache = new Map<string, Lut3D>();
  private undo = new Map<string, Grade[]>();
  private redo = new Map<string, Grade[]>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  get active(): ImageItem | null {
    return this.project.images.find((i) => i.id === this.project.activeId) ?? this.project.images[0] ?? null;
  }
  get anchor(): ImageItem | null {
    return this.project.images.find((i) => i.id === this.project.anchorId) ?? null;
  }

  // ---------- lifecycle
  async init() {
    this.folders = (await dbAll<Folder>('folders')) ?? [];
    this.presets = (await dbAll<Preset>('presets')) ?? [];
    this.luts = ((await dbAll<{ id: string; name: string }>('luts')) ?? []).map(({ id, name }) => ({ id, name }));
    const all = (await dbAll<Project>('projects')) ?? [];
    this.projects = all.map(this.meta).sort((a, b) => b.updatedAt - a.updatedAt);
    const last = await dbGet<string>('meta', 'lastProjectId');
    const pick = all.find((p) => p.id === last) ?? all[0];
    if (pick) await this.openProject(pick.id);
    else await this.createProject();
    this.ready = true;
  }

  private meta = (p: Project): ProjectMeta => ({ id: p.id, name: p.name, folderId: p.folderId, updatedAt: p.updatedAt, count: p.images.length });

  save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 400);
  }
  async flush() {
    this.project.updatedAt = Date.now();
    const snap = $state.snapshot(this.project) as Project;
    await dbPut('projects', snap.id, snap);
    const m = this.meta(snap);
    const i = this.projects.findIndex((p) => p.id === m.id);
    if (i >= 0) this.projects[i] = m; else this.projects.unshift(m);
  }

  log(text: string) {
    this.project.activity.unshift({ t: Date.now(), text });
    if (this.project.activity.length > 500) this.project.activity.length = 500;
    this.save();
  }

  // ---------- projects & folders
  async createProject(name = 'Untitled project', folderId: string | null = null) {
    if (this.saveTimer) await this.flush();
    this.clearRuntime();
    this.project = newProject(name, folderId);
    this.log('Created project');
    await this.flush();
    await dbPut('meta', 'lastProjectId', this.project.id);
  }

  async openProject(id: string) {
    if (this.saveTimer) { clearTimeout(this.saveTimer); await this.flush(); }
    const p = await dbGet<Project>('projects', id);
    if (!p) return;
    this.clearRuntime();
    p.images = p.images.map((im) => ({ ...im, grade: normalizeGrade(im.grade), snapshots: im.snapshots ?? [], board: im.board ?? { x: 0, y: 0, rot: 0 } }));
    p.notes ??= []; p.threads ??= []; p.activity ??= [];
    this.project = p;
    await dbPut('meta', 'lastProjectId', id);
    this.busy = 'Loading images…';
    for (const im of p.images) await this.loadImage(im.id);
    this.busy = null;
    this.renderTick++;
  }

  async renameProject(id: string, name: string) {
    if (id === this.project.id) { this.project.name = name; this.save(); return; }
    const p = await dbGet<Project>('projects', id);
    if (!p) return;
    p.name = name; await dbPut('projects', id, p);
    this.projects = this.projects.map((m) => (m.id === id ? { ...m, name } : m));
  }

  async moveProject(id: string, folderId: string | null) {
    if (id === this.project.id) { this.project.folderId = folderId; this.save(); }
    else { const p = await dbGet<Project>('projects', id); if (p) { p.folderId = folderId; await dbPut('projects', id, p); } }
    this.projects = this.projects.map((m) => (m.id === id ? { ...m, folderId } : m));
  }

  async deleteProject(id: string) {
    const p = id === this.project.id ? this.project : await dbGet<Project>('projects', id);
    if (p) for (const im of p.images) { await dbDel('blobs', im.id); await dbDel('masks', im.id); }
    await dbDel('projects', id);
    this.projects = this.projects.filter((m) => m.id !== id);
    if (id === this.project.id) {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      if (this.projects[0]) await this.openProject(this.projects[0].id); else await this.createProject();
    }
  }

  async createFolder(name: string) {
    const f = { id: uid(), name };
    this.folders.push(f);
    await dbPut('folders', f.id, f);
    return f;
  }
  async renameFolder(id: string, name: string) {
    const f = this.folders.find((x) => x.id === id); if (!f) return;
    f.name = name; await dbPut('folders', id, $state.snapshot(f));
  }
  async deleteFolder(id: string) {
    for (const m of this.projects.filter((p) => p.folderId === id)) await this.moveProject(m.id, null);
    this.folders = this.folders.filter((f) => f.id !== id);
    await dbDel('folders', id);
  }

  private clearRuntime() {
    for (const im of this.imgs.values()) URL.revokeObjectURL(im.src);
    this.imgs.clear(); this.stats.clear(); this.matches.clear(); this.masks.clear();
    this.undo.clear(); this.redo.clear();
    this.thumbs = {}; this.maskVersion = {};
  }

  // ---------- images
  private async loadImage(id: string) {
    const blob = await dbGet<Blob>('blobs', id);
    if (!blob) return;
    const img = new Image();
    img.decoding = 'async';
    img.src = URL.createObjectURL(blob);
    await img.decode();
    this.imgs.set(id, img);
    const mb = await dbGet<Blob>('masks', id);
    if (mb) {
      const bmp = await createImageBitmap(mb);
      const c = this.getMask(id);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      this.bumpMask(id, false);
    }
  }

  async addFiles(files: Iterable<File>) {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    this.busy = `Adding ${list.length} image${list.length > 1 ? 's' : ''}…`;
    const n0 = this.project.images.length;
    for (const [k, f] of list.entries()) {
      const id = uid();
      await dbPut('blobs', id, f);
      await this.loadImage(id);
      const img = this.imgs.get(id);
      if (!img) continue;
      const col = (n0 + k) % 5, row = Math.floor((n0 + k) / 5);
      this.project.images.push({
        id, name: f.name.replace(/\.[^.]+$/, ''), w: img.naturalWidth, h: img.naturalHeight,
        grade: defaultGrade(), snapshots: [],
        board: { x: 60 + col * 260, y: 60 + row * 300, rot: (Math.random() - 0.5) * 6 },
      });
    }
    if (!this.project.activeId) this.project.activeId = this.project.images[0]?.id ?? null;
    this.busy = null;
    this.log(`Added ${list.length} image${list.length > 1 ? 's' : ''}`);
    this.renderTick++;
  }

  async removeImage(id: string) {
    const p = this.project;
    const name = p.images.find((i) => i.id === id)?.name;
    p.images = p.images.filter((i) => i.id !== id);
    p.threads = p.threads.filter((t) => t.from !== id && t.to !== id);
    if (p.anchorId === id) { p.anchorId = null; for (const im of p.images) im.grade.matchOn = false; }
    if (p.activeId === id) p.activeId = p.images[0]?.id ?? null;
    const img = this.imgs.get(id); if (img) URL.revokeObjectURL(img.src);
    this.imgs.delete(id); this.stats.delete(id); this.masks.delete(id);
    await dbDel('blobs', id); await dbDel('masks', id);
    this.log(`Removed ${name ?? 'image'}`);
  }

  select(id: string) { this.project.activeId = id; this.save(); }

  // ---------- matching
  getStats(id: string): ImageStats | null {
    let s = this.stats.get(id);
    if (!s) { const img = this.imgs.get(id); if (!img) return null; s = computeStats(img); this.stats.set(id, s); }
    return s;
  }
  getMatch(id: string): MatchParams | null {
    const a = this.project.anchorId;
    if (!a || a === id) return null;
    const key = `${id}|${a}`;
    let m = this.matches.get(key);
    if (!m) {
      const s = this.getStats(id), d = this.getStats(a);
      if (!s || !d) return null;
      m = buildMatch(s, d); this.matches.set(key, m);
    }
    return m;
  }
  setAnchor(id: string | null) {
    this.project.anchorId = id;
    if (id) {
      for (const im of this.project.images) im.grade.matchOn = im.id !== id;
      this.log(`Set anchor: ${this.project.images.find((i) => i.id === id)?.name}`);
      // Anchor-to-card threads are implicit; ensure no stale manual duplicates.
    } else {
      for (const im of this.project.images) im.grade.matchOn = false;
      this.log('Cleared anchor');
    }
    this.renderTick++;
  }

  // ---------- grade editing + history
  private pushUndo(id: string, g: Grade) {
    const u = this.undo.get(id) ?? [];
    u.push(cloneGrade(g)); if (u.length > 100) u.shift();
    this.undo.set(id, u); this.redo.set(id, []);
  }
  private lastPush = new Map<string, number>();
  /** Call before mutating a grade. Coalesces rapid slider drags into one undo step. */
  beginEdit(id: string) {
    const now = Date.now();
    if (now - (this.lastPush.get(id) ?? 0) > 600) {
      const im = this.project.images.find((i) => i.id === id);
      if (im) this.pushUndo(id, $state.snapshot(im.grade) as Grade);
    }
    this.lastPush.set(id, now);
  }
  edited() { this.save(); this.renderTick++; }

  undoGrade(id: string) {
    const im = this.project.images.find((i) => i.id === id); const u = this.undo.get(id);
    if (!im || !u?.length) return;
    (this.redo.get(id) ?? this.redo.set(id, []).get(id)!).push($state.snapshot(im.grade) as Grade);
    im.grade = u.pop()!; this.lastPush.set(id, 0); this.edited();
  }
  redoGrade(id: string) {
    const im = this.project.images.find((i) => i.id === id); const r = this.redo.get(id);
    if (!im || !r?.length) return;
    (this.undo.get(id) ?? this.undo.set(id, []).get(id)!).push($state.snapshot(im.grade) as Grade);
    im.grade = r.pop()!; this.lastPush.set(id, 0); this.edited();
  }

  setGrade(id: string, g: Grade, keepMatch = true) {
    const im = this.project.images.find((i) => i.id === id); if (!im) return;
    this.pushUndo(id, $state.snapshot(im.grade) as Grade);
    const next = cloneGrade(g);
    if (keepMatch) { next.matchOn = im.grade.matchOn; }
    im.grade = next; this.edited();
  }
  resetGrade(id: string) { this.setGrade(id, { ...defaultGrade(), matchOn: false }, true); this.log('Reset grade'); }

  copyGrade(id: string) {
    const im = this.project.images.find((i) => i.id === id);
    if (im) this.clipboard = cloneGrade($state.snapshot(im.grade) as Grade);
  }
  pasteGrade(id: string) {
    if (!this.clipboard) return;
    this.setGrade(id, this.clipboard);
    this.log(`Pasted grade onto ${this.project.images.find((i) => i.id === id)?.name}`);
  }
  applyToAll(fromId: string) {
    const src = this.project.images.find((i) => i.id === fromId); if (!src) return;
    const g = $state.snapshot(src.grade) as Grade;
    for (const im of this.project.images) if (im.id !== fromId) { this.pushUndo(im.id, $state.snapshot(im.grade) as Grade); const n = cloneGrade(g); n.matchOn = im.grade.matchOn; im.grade = n; }
    this.log('Applied grade to all images'); this.edited();
  }

  // ---------- snapshots & presets
  addSnapshot(id: string, name?: string) {
    const im = this.project.images.find((i) => i.id === id); if (!im) return;
    im.snapshots.unshift({ id: uid(), name: name || `Snapshot ${im.snapshots.length + 1}`, grade: cloneGrade($state.snapshot(im.grade) as Grade), t: Date.now() });
    this.log(`Snapshot on ${im.name}`);
  }
  restoreSnapshot(id: string, snapId: string) {
    const im = this.project.images.find((i) => i.id === id); const s = im?.snapshots.find((x) => x.id === snapId);
    if (s) { this.setGrade(id, s.grade, false); this.log(`Restored ${s.name}`); }
  }
  deleteSnapshot(id: string, snapId: string) {
    const im = this.project.images.find((i) => i.id === id); if (!im) return;
    im.snapshots = im.snapshots.filter((s) => s.id !== snapId); this.save();
  }
  async savePreset(name: string, g: Grade) {
    const p: Preset = { id: uid(), name, grade: cloneGrade({ ...g, matchOn: false }) };
    this.presets.push(p); await dbPut('presets', p.id, p); this.log(`Saved preset ${name}`);
  }
  async deletePreset(id: string) { this.presets = this.presets.filter((p) => p.id !== id); await dbDel('presets', id); }

  // ---------- LUTs
  async importLut(file: File) {
    const text = await file.text();
    const lut = parseCube(text, file.name.replace(/\.cube$/i, ''));
    this.lutCache.set(lut.id, lut);
    await dbPut('luts', lut.id, { id: lut.id, name: lut.name, text });
    this.luts.push({ id: lut.id, name: lut.name });
    return lut;
  }
  async getLut(id: string | null): Promise<Lut3D | null> {
    if (!id) return null;
    let l = this.lutCache.get(id);
    if (!l) {
      const rec = await dbGet<{ id: string; name: string; text: string }>('luts', id);
      if (!rec) return null;
      l = { ...parseCube(rec.text, rec.name), id }; this.lutCache.set(id, l);
    }
    return l;
  }
  async deleteLut(id: string) { this.luts = this.luts.filter((l) => l.id !== id); this.lutCache.delete(id); await dbDel('luts', id); }

  // ---------- masks
  getMask(id: string): HTMLCanvasElement {
    let c = this.masks.get(id);
    if (!c) {
      const img = this.imgs.get(id);
      const w = img?.naturalWidth ?? 1, h = img?.naturalHeight ?? 1, s = Math.min(1, MASK_MAX / Math.max(w, h));
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
      const ctx = c.getContext('2d')!; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
      this.masks.set(id, c);
    }
    return c;
  }
  hasMask(id: string) { return this.masks.has(id); }
  private maskSaveTimer: ReturnType<typeof setTimeout> | null = null;
  bumpMask(id: string, persist = true) {
    this.maskVersion[id] = (this.maskVersion[id] ?? 0) + 1;
    this.renderTick++;
    if (!persist) return;
    if (this.maskSaveTimer) clearTimeout(this.maskSaveTimer);
    this.maskSaveTimer = setTimeout(() => {
      this.masks.get(id)?.toBlob((b) => b && dbPut('masks', id, b), 'image/png');
    }, 500);
  }
  async clearMask(id: string) {
    this.masks.delete(id); await dbDel('masks', id);
    this.maskVersion[id] = (this.maskVersion[id] ?? 0) + 1;
    const im = this.project.images.find((i) => i.id === id); if (im) im.grade.maskMode = 0;
    this.edited();
  }

  // ---------- board
  addNote(x: number, y: number) {
    const n: Note = { id: uid(), x, y, w: 200, text: '', color: '#ffe58a' };
    this.project.notes.push(n); this.log('Added note'); return n;
  }
  removeNote(id: string) {
    this.project.notes = this.project.notes.filter((n) => n.id !== id);
    this.project.threads = this.project.threads.filter((t) => t.from !== id && t.to !== id); this.save();
  }
  connect(from: string, to: string) {
    if (from === to) return;
    if (this.project.threads.some((t) => (t.from === from && t.to === to) || (t.from === to && t.to === from))) return;
    this.project.threads.push({ id: uid(), from, to }); this.log('Drew a thread');
  }
  removeThread(id: string) { this.project.threads = this.project.threads.filter((t) => t.id !== id); this.save(); }
}

export const store = new Store();
