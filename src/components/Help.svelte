<script lang="ts">
  import { APP_NAME } from '../lib/brand';
  import { sampleFiles } from '../lib/samples';
  import { store } from '../lib/store.svelte';

  const toc = [
    ['start', 'Quick start'], ['match', 'Match a set to one look'], ['edit', 'Grading controls'],
    ['mask', 'Masks & selective grading'], ['swap', 'Color swap'], ['looks', 'Snapshots, presets & copy/paste'],
    ['board', 'Mood board'], ['projects', 'Projects & folders'], ['export', 'Export & watermark'],
    ['keys', 'Keyboard shortcuts'], ['privacy', 'Privacy & storage'], ['faq', 'Troubleshooting'],
  ];
  const keys: [string, string][] = [
    ['Ctrl/⌘ + Z', 'Undo the last grade change'], ['Ctrl/⌘ + Shift + Z or Ctrl + Y', 'Redo'],
    ['Ctrl/⌘ + C', 'Copy the current image’s grade'], ['Ctrl/⌘ + V', 'Paste the copied grade'],
    ['Hold \\', 'Peek at the original'], ['← / →', 'Previous / next image'],
    ['B', 'Toggle the mask brush'], ['X', 'Brush: switch add / erase'], ['[ / ]', 'Brush: smaller / larger'],
    ['Esc', 'Leave brush or color-pick mode'], ['Double-click a slider', 'Reset it to default'],
    ['Board: drag empty space', 'Pan'], ['Board: Ctrl/⌘ + scroll', 'Zoom'], ['Board: Shift + drag', 'Draw a thread between items'],
    ['Board: double-click', 'Add a sticky note'],
  ];
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  async function trySamples() { store.view = 'editor'; await store.addFiles(await sampleFiles()); }
</script>

{#snippet fig(name: string, video: boolean, caption: string)}
  <figure>
    {#if video}
      <video src="./guide/{name}.mp4" poster="./guide/{name}.webp" autoplay muted loop playsinline preload="metadata" aria-label={caption}></video>
    {:else}
      <img src="./guide/{name}.webp" alt={caption} loading="lazy" />
    {/if}
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<div class="help">
  <nav>
    <div class="nav-title">How to use {APP_NAME}</div>
    {#each toc as [id, label] (id)}<button type="button" onclick={() => go(id)}>{label}</button>{/each}
  </nav>

  <article>
    <h1>How to use {APP_NAME}</h1>
    <p class="lead">{APP_NAME} gives a whole set of images one consistent look. Pick a reference image, match everything else to it, then fine-tune. It runs entirely in your browser.</p>

    <section id="start">
      <h2>Quick start</h2>
      {@render fig('editor', false, 'The editor. Images along the bottom, the selected one in the middle, every control on the right.')}
      <ol>
        <li><b>Add images.</b> Drag files anywhere onto the window, or click <kbd>＋ Add</kbd> in the strip at the bottom. You can drop a whole batch at once.</li>
        <li><b>Pick an anchor.</b> Select the image whose look you like best and click <kbd>★ Make this the anchor</kbd> in <i>Reference match</i>. The gold ★ marks it.</li>
        <li><b>Match.</b> Every other image is matched to the anchor automatically. Click through them in the strip and adjust <i>Strength</i> where it’s too strong.</li>
        <li><b>Fine-tune.</b> Use the panels on the right. Changes apply to the selected image only, unless you click <kbd>Apply to all images</kbd>.</li>
        <li><b>Export.</b> Click <kbd>Export</kbd>. You can export the current image, or all of them as a .zip.</li>
      </ol>
      <button type="button" class="primary" onclick={trySamples}>Try it with sample images</button>
    </section>

    <section id="match">
      <h2>Match a set to one look</h2>
      {@render fig('match', true, 'Pick an anchor and every other image in the set takes on its look.')}
      {@render fig('compare', false, 'Compare splits the frame: original on the left, graded on the right.')}
      <p>The anchor is your reference. For every other image, {APP_NAME} transfers the anchor’s <b>tone</b> (how brightness is distributed) and <b>color</b> (its casts in shadows, midtones and highlights separately). A dark-background anchor therefore lends its shadows to your shadows instead of darkening the whole picture.</p>
      <ul>
        <li><b>Strength</b>: blends between the original (0) and the full match (1). 0.6–0.85 usually looks natural.</li>
        <li><b>Full / Color / Tone</b>: <i>Color</i> keeps the image’s own brightness and takes only the palette. <i>Tone</i> takes only the contrast and brightness shape and keeps its own colors.</li>
        <li>Untick <i>Match this image to the anchor</i> to exclude one image. In the strip, ⛓ marks matched images.</li>
        <li>Changing the anchor re-matches everything. <kbd>Clear</kbd> turns matching off for the set.</li>
      </ul>
      <p class="tip">Tip: match first, then fix exposure or white balance per image. The sliders apply on top of the match.</p>
    </section>

    <section id="edit">
      <h2>Grading controls</h2>
      {@render fig('grade', true, 'Light and Color sliders. Changed sliders light up so you can see what you touched.')}
      {@render fig('curves', false, 'Curves: drag points on the RGB curve, or pick R, G or B to bend one channel.')}
      {@render fig('fx', true, 'Effects: glow, grain, vignette and the rest are built into the same render.')}
      <dl>
        <dt>Light</dt><dd>Exposure (in stops), contrast, highlights, shadows, whites, blacks, and <i>Fade</i>, which lifts the blacks for a matte film look.</dd>
        <dt>Color</dt><dd>Temperature (cool ↔ warm), tint (green ↔ magenta), saturation, and vibrance. Vibrance mostly boosts the duller colors and leaves already-saturated ones alone.</dd>
        <dt>Color wheels</dt><dd>Push a hue into shadows, midtones or highlights. Set the <i>hue</i>, then raise its <i>amount</i>. Classic example: teal shadows plus orange highlights.</dd>
        <dt>Levels</dt><dd>Input black/white clip the ends of the range and gamma bends the midtones. Output black/white compress the range, so a raised output black gives a faded look.</dd>
        <dt>Curves</dt><dd>Choose RGB (master) or a single channel. Click to add a point, drag to shape it, and double-click a point to delete it. A gentle S-curve adds contrast.</dd>
        <dt>3D LUT</dt><dd>Click <kbd>Load .cube…</kbd> to import any 3D <code>.cube</code> LUT, for example a film emulation. It is kept in your library for every project. <i>LUT strength</i> blends it in.</dd>
        <dt>Effects</dt><dd><i>Halation</i> adds a red-orange bleed around highlights. <i>Bloom</i> gives a soft highlight glow. <i>Glow</i> adds a tinted glow above a threshold. Also: sharpen, chromatic aberration, vignette (negative values brighten the edges) and film grain with size.</dd>
        <dt>Grade DNA &amp; color story</dt><dd>Explains your grade in plain language and shows the image’s main colors after grading. It’s handy for keeping a series consistent.</dd>
      </dl>
      <p class="tip">Before/after: click <kbd>Compare</kbd> and drag across the image, or hold <kbd>\</kbd> to flash the original.</p>
    </section>

    <section id="mask">
      <h2>Masks &amp; selective grading</h2>
      {@render fig('mask', true, 'Paint a selection with the brush, then grade inside it only.')}
      <ol>
        <li>Open <i>Mask &amp; selective grade</i>.</li>
        <li>Click <kbd>✦ Auto subject</kbd> to detect the person in the frame. The first use downloads a small model. Or use <kbd>🖌 Brush</kbd> to paint the selection yourself, with <i>Add</i> or <i>Erase</i>, size and softness.</li>
        <li>Pick <i>Inside mask</i> to grade only the selection, or <i>Outside mask</i> to grade only the background.</li>
      </ol>
      <p>Turn on <i>Show mask overlay</i> to see the selection in red. Effects like grain and vignette always cover the whole frame.</p>
    </section>

    <section id="swap">
      <h2>Color swap</h2>
      {@render fig('swap', true, 'Click a color in the image, then move its hue. Only that color changes.')}
      <p>Changes one color without touching the others, for example turning a red jacket blue.</p>
      <ol>
        <li>Click <kbd>⊕ Pick a color to swap</kbd>, then click the color in the image.</li>
        <li>Move <i>Target hue</i> to the new color. <i>Chroma</i> makes it richer or duller, and <i>Lightness</i> brightens or darkens it.</li>
        <li><i>Range</i> sets how similar a color must be to be included. <i>Softness</i> feathers the edge.</li>
      </ol>
      <p>You can stack up to 8 layers. Use each layer’s checkbox to toggle it.</p>
    </section>

    <section id="looks">
      <h2>Snapshots, presets &amp; copy/paste</h2>
      {@render fig('dna', false, 'Grade DNA reads the look back to you as a color story and plain notes.')}
      <ul>
        <li><b>Snapshots</b> save versions of one image’s grade. Name one, keep experimenting, and click it to go back.</li>
        <li><b>Presets</b> save a look to reuse in any project. Anchor matching is not stored in presets.</li>
        <li><b>Copy / Paste grade</b> (<kbd>Ctrl/⌘ C</kbd>, <kbd>Ctrl/⌘ V</kbd>) moves a grade between images. <kbd>Apply to all images</kbd> copies it to the whole project.</li>
        <li><b>Undo / redo</b> keep a separate history for each image.</li>
      </ul>
    </section>

    <section id="board">
      <h2>Mood board</h2>
      {@render fig('board', true, 'The mood board: move cards, add notes, connect them with thread.')}
      <p>Switch to <kbd>Mood board</kbd> to lay out your graded images as cards on a board.</p>
      <ul>
        <li>Drag cards to arrange them. Double-click a card to open it in the editor.</li>
        <li><kbd>+ Note</kbd> or a double-click on the board adds a sticky note. Pick its color from the swatches.</li>
        <li><kbd>Connect</kbd> (or <kbd>Shift</kbd>-drag) draws a string between two items. Click a string to remove it.</li>
        <li>Dashed gold lines show which images are matched to the anchor.</li>
        <li>Drag empty space to pan, use <kbd>Ctrl/⌘</kbd> + scroll to zoom, and click <kbd>Fit</kbd> to see everything.</li>
      </ul>
    </section>

    <section id="projects">
      <h2>Projects &amp; folders</h2>
      <p>Click the <i>Project</i> menu at the top left to create, rename, delete or switch projects, and to sort them into folders. <kbd>◷ Activity</kbd> lists every step you’ve taken in the current project.</p>
    </section>

    <section id="export">
      <h2>Export &amp; watermark</h2>
      {@render fig('export', false, 'Export the current image or the whole set as a .zip, with an optional watermark.')}
      <ul>
        <li>Pick <b>Current image</b> or <b>All (zip)</b>, then <b>PNG</b> (lossless) or <b>JPEG</b> (smaller, with adjustable quality).</li>
        <li>Exports are full resolution.</li>
        <li><b>Watermark</b> (optional): add text or a logo image and choose the corner, opacity and size. Or turn on <i>Tiled</i> to repeat it across the image. Your watermark settings are remembered.</li>
      </ul>
    </section>

    <section id="keys">
      <h2>Keyboard shortcuts</h2>
      <table>
        <tbody>{#each keys as [k, d] (k)}<tr><td><kbd>{k}</kbd></td><td>{d}</td></tr>{/each}</tbody>
      </table>
    </section>

    <section id="privacy">
      <h2>Privacy &amp; storage</h2>
      {@render fig('light', false, 'Light mode. Switch with the Light / Dark button at the top right. The choice is shared with DVP AI Studio.')}
      <p>Your images, grades, masks, LUTs and boards are stored in this browser’s local storage (IndexedDB). Nothing is uploaded. The only network request is the one-time download of the subject-detection model when you first use <i>Auto subject</i>. Clearing site data in your browser deletes your projects, so export anything you want to keep.</p>
    </section>

    <section id="faq">
      <h2>Troubleshooting</h2>
      <dl>
        <dt>The image is blank or there’s a WebGL error</dt><dd>{APP_NAME} needs WebGL2. Use a recent Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is on.</dd>
        <dt>The match looks too strong or blotchy</dt><dd>Lower <i>Strength</i>, or switch to <i>Color</i> mode. Very dark images matched to bright anchors stretch shadows a lot, so try an anchor with a similar brightness.</dd>
        <dt>Auto subject does nothing</dt><dd>It works best on people, and it needs an internet connection the first time. Otherwise paint the mask with the brush.</dd>
        <dt>A .cube file won’t load</dt><dd>Only 3D LUTs (<code>LUT_3D_SIZE</code>) are supported, not 1D LUTs.</dd>
      </dl>
    </section>
  </article>
</div>

<style>
  .help { flex: 1; display: flex; min-height: 0; background: var(--bg); }
  nav { width: 230px; flex: none; padding: 20px 12px; border-right: 1px solid var(--border); background: var(--panel); overflow-y: auto; display: grid; align-content: start; gap: 2px; }
  .nav-title { font: 600 10.5px var(--mono); letter-spacing: .14em; text-transform: uppercase; color: var(--accent); padding: 0 8px 12px; }
  nav button { all: unset; cursor: pointer; padding: 6px 10px; border-radius: 8px; font-size: 13px; color: var(--muted); }
  nav button:hover { background: var(--hover); color: var(--text); }
  article { flex: 1; overflow-y: auto; padding: 40px 56px 100px; max-width: 920px; line-height: 1.65; }
  h1 { margin: 0 0 10px; font: 800 36px/1.05 var(--font-display); font-stretch: 125%; letter-spacing: -.02em; color: var(--text-strong); }
  .lead { color: var(--muted); font-size: 16px; margin: 0 0 22px; max-width: 62ch; }
  section { padding: 26px 0; border-top: 1px solid var(--border); scroll-margin-top: 12px; }
  h2 { font: 700 20px var(--font-display); font-stretch: 115%; margin: 0 0 10px; color: var(--text-strong); }
  ol, ul { padding-left: 22px; margin: 6px 0; } li { margin: 4px 0; }
  dl { margin: 0; } dt { font-weight: 600; margin-top: 10px; } dd { margin: 2px 0 0; color: var(--text); opacity: .9; }
  kbd { font: 12px var(--mono); background: var(--panel-2); border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; white-space: nowrap; }
  code { font: 12px var(--mono); background: var(--panel-2); padding: 0 4px; border-radius: 3px; }
  .tip { background: var(--accent-soft); border-left: 3px solid var(--accent); padding: 10px 14px; border-radius: 0 10px 10px 0; font-size: 13px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  td { padding: 6px 8px; border-bottom: 1px solid var(--border); } td:first-child { width: 260px; }
  .primary { margin-top: 8px; }
  figure { margin: 16px 0 18px; }
  figure img, figure video { display: block; width: 100%; height: auto; aspect-ratio: 1440 / 860; object-fit: cover; border-radius: 12px; border: 1px solid var(--border); box-shadow: 0 18px 40px -18px var(--shadow); background: var(--panel-2); }
  figcaption { margin-top: 8px; font-size: 12.5px; color: var(--muted); }
</style>
