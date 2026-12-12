// Transient editor UI state (not persisted per project).
export type Tool = 'none' | 'brush' | 'pick';
export type Theme = 'light' | 'dark';
// Shared with DVP AI Studio apps (StageLock etc.) so the look follows the visitor across the suite.
const THEME_KEY = 'dvp.studio.theme';
function initialTheme(): Theme {
  try { const v = localStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark') return v; } catch { /* storage blocked */ }
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
const ls = (k: string, d: string) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) ?? d : d);

class UI {
  tool = $state<Tool>('none');
  brushMode = $state<'add' | 'erase'>('add');
  brushSize = $state(Number(ls('cgs-brush', '60')));
  brushSoft = $state(0.5);
  showMask = $state(false);
  compare = $state(false);
  comparePos = $state(0.5);
  holdOriginal = $state(false);
  openSection = $state<Record<string, boolean>>({ match: true, light: true, color: true });
  activeSwap = $state<string | null>(null);
  exportOpen = $state(false);
  toast = $state<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  notify(msg: string) {
    this.toast = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), 2600);
  }
  theme = $state<Theme>(initialTheme());
  setTheme(t: Theme) {
    this.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch { /* keep for this session */ }
    applyTheme(t);
  }
  toggleTheme() { this.setTheme(this.theme === 'light' ? 'dark' : 'light'); }
  setBrush(n: number) { this.brushSize = n; localStorage.setItem('cgs-brush', String(n)); }
}
export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.studioTheme = t;
}
export const ui = new UI();
if (typeof window !== 'undefined') {
  applyTheme(ui.theme);
  addEventListener('storage', (e) => { if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) { ui.theme = e.newValue; applyTheme(e.newValue); } });
}
