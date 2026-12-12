<script lang="ts">
  import { sampleCurve } from '../lib/curves';
  import type { CurveChannel, CurvePoint } from '../lib/grade';

  let { curves, onchange }: { curves: Record<CurveChannel, CurvePoint[]>; onchange: (c: Record<CurveChannel, CurvePoint[]>) => void } = $props();
  let ch = $state<CurveChannel>('master');
  let svg: SVGSVGElement;
  let drag = $state<number | null>(null);
  const S = 220;
  const colors: Record<CurveChannel, string> = { master: 'var(--text)', r: '#ff5a5a', g: '#5ad16a', b: '#5a8dff' };

  const pts = $derived(curves[ch]);
  const path = $derived.by(() => {
    const s = sampleCurve(pts, 64);
    return Array.from(s, (y, i) => `${i ? 'L' : 'M'}${(i / 63) * S},${(1 - y) * S}`).join('');
  });

  function toXY(e: PointerEvent): CurvePoint {
    const r = svg.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))];
  }
  function set(next: CurvePoint[]) { onchange({ ...curves, [ch]: next }); }

  function down(e: PointerEvent) {
    const [x, y] = toXY(e);
    let idx = pts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 0.05);
    if (idx < 0) {
      const next = [...pts, [x, y] as CurvePoint].sort((a, b) => a[0] - b[0]);
      idx = next.findIndex((p) => p[0] === x && p[1] === y);
      set(next);
    }
    drag = idx;
    svg.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (drag === null) return;
    let [x, y] = toXY(e);
    const p = pts.slice();
    const isEnd = drag === 0 || drag === p.length - 1;
    if (isEnd) x = p[drag][0];
    else x = Math.min(Math.max(x, p[drag - 1][0] + 0.01), p[drag + 1][0] - 0.01);
    p[drag] = [x, y];
    set(p);
  }
  function up() { drag = null; }
  function remove(i: number) { if (i > 0 && i < pts.length - 1) set(pts.filter((_, j) => j !== i)); }
</script>

<div class="curves">
  <div class="tabs">
    {#each ['master', 'r', 'g', 'b'] as const as c (c)}
      <button type="button" class:on={ch === c} style="--c:{colors[c]}" onclick={() => (ch = c)}>{c === 'master' ? 'RGB' : c.toUpperCase()}</button>
    {/each}
    <button type="button" class="reset" onclick={() => set([[0, 0], [1, 1]])}>Reset</button>
  </div>
  <svg bind:this={svg} viewBox="0 0 {S} {S}" role="application" aria-label="Tone curve editor"
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    {#each [0.25, 0.5, 0.75] as t (t)}
      <line x1={t * S} y1="0" x2={t * S} y2={S} class="grid" /><line x1="0" y1={t * S} x2={S} y2={t * S} class="grid" />
    {/each}
    <line x1="0" y1={S} x2={S} y2="0" class="diag" />
    <path d={path} stroke={colors[ch]} />
    {#each pts as [x, y], i (i)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <circle cx={x * S} cy={(1 - y) * S} r="5" fill={colors[ch]} ondblclick={() => remove(i)} />
    {/each}
  </svg>
  <p class="hint">Click to add a point, drag to move, double-click a point to remove it.</p>
</div>

<style>
  .curves { display: grid; gap: 6px; }
  .tabs { display: flex; gap: 4px; }
  .tabs button { font-size: 11px; min-height: 24px; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--border); background: transparent; color: var(--c); cursor: pointer; }
  .tabs button.on { background: var(--panel-2); border-color: var(--c); }
  .tabs .reset { margin-left: auto; color: var(--muted); }
  svg { width: 100%; aspect-ratio: 1; background: var(--curve-bg); border: 1px solid var(--border); border-radius: 10px; touch-action: none; cursor: crosshair; }
  path { fill: none; stroke-width: 2; }
  .grid { stroke: var(--curve-grid); } .diag { stroke: var(--curve-diag); stroke-dasharray: 3 3; }
  circle { stroke: var(--panel); stroke-width: 1.5; cursor: grab; }
  .hint { margin: 0; font-size: 11px; color: var(--muted); }
</style>
