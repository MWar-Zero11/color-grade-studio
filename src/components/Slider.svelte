<script lang="ts">
  let { label, value, min, max, step, def = 0, hue = false, onchange }: {
    label: string; value: number; min: number; max: number; step: number; def?: number; hue?: boolean;
    onchange: (v: number) => void;
  } = $props();
  const fmt = (v: number) => (step >= 1 ? String(Math.round(v)) : (Math.abs(v) < 1e-9 ? '0' : v.toFixed(2)));
  const pct = $derived(((value - min) / (max - min)) * 100);
  const zero = $derived(((Math.min(Math.max(def, min), max) - min) / (max - min)) * 100);
</script>

<div class="row" class:changed={Math.abs(value - def) > 1e-9}>
  <button type="button" class="lbl" title="Double-click to reset" ondblclick={() => onchange(def)}>{label}</button>
  <input
    type="range" {min} {max} {step} {value}
    class:hue
    style="--p:{pct}%;--z:{zero}%"
    oninput={(e) => onchange(parseFloat((e.currentTarget as HTMLInputElement).value))}
    ondblclick={() => onchange(def)}
  />
  <span class="val">{fmt(value)}</span>
</div>

<style>
  .row { display: grid; grid-template-columns: 104px 1fr 40px; align-items: center; gap: 8px; height: 26px; }
  .lbl { all: unset; font-size: 12.5px; color: var(--muted); cursor: default; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .changed .lbl { color: var(--text); }
  .val { font: 11px var(--mono); color: var(--muted); text-align: right; }
  input { -webkit-appearance: none; appearance: none; width: 100%; height: 4px; border-radius: 2px; outline: none; border: 0; padding: 0; margin: 0; min-height: 0;
    background: linear-gradient(to right, var(--track) 0, var(--track) min(var(--z), var(--p)), var(--accent) min(var(--z), var(--p)),
      var(--accent) max(var(--z), var(--p)), var(--track) max(var(--z), var(--p))); }
  input.hue { background: linear-gradient(to right, #f33, #fa3, #ff3, #3f3, #3ff, #33f, #f3f, #f33); }
  input::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: var(--raised); border: 2px solid var(--accent); cursor: pointer; box-shadow: 0 1px 4px var(--shadow); transition: transform .1s; }
  input:hover::-webkit-slider-thumb { transform: scale(1.15); }
  input::-moz-range-thumb { width: 10px; height: 10px; border-radius: 50%; background: var(--raised); border: 2px solid var(--accent); cursor: pointer; }
</style>
