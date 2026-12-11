// Transient editor UI state (not persisted per project).
export type Tool = 'none' | 'brush' | 'pick';
export type Theme = 'system' | 'light' | 'dark';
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
  theme = $state<Theme>((ls('cgs-theme', 'system') as Theme));
  setTheme(t: Theme) {
    this.theme = t;
    localStorage.setItem('cgs-theme', t);
    applyTheme(t);
  }
  cycleTheme() { this.setTheme(this.theme === 'system' ? 'light' : this.theme === 'light' ? 'dark' : 'system'); }
  setBrush(n: number) { this.brushSize = n; localStorage.setItem('cgs-brush', String(n)); }
}
export function applyTheme(t: Theme) {
  const sys = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t === 'system' ? sys : t;
}
export const ui = new UI();
if (typeof window !== 'undefined') {
  applyTheme(ui.theme);
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (ui.theme === 'system') applyTheme('system'); });
}
