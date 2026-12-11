// Multi-pass WebGL2 renderer: grade -> bright -> blur(H,V) -> composite.
import { curvesActive, curvesTexture } from './curves';
import type { Lut3D } from './cube';
import type { Grade } from './grade';
import { BINS, type MatchParams } from './match';
import { BLUR_FS, BRIGHT_FS, COMPOSITE_FS, GRADE_FS, MAX_SWAPS, VS } from './shaders';

type Img = TexImageSource & { width: number; height: number };
interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }

const IDENTITY_LUT = new Float32Array(BINS).map((_, i) => (i + 0.5) / BINS);

export interface RenderInput {
  grade: Grade;
  match: MatchParams | null;
  mask: HTMLCanvasElement | null;
  maskVersion: number;
  lut: Lut3D | null;
  compare?: boolean;
  comparePos?: number;
  showMask?: boolean;
  seed?: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private progs: Record<'grade' | 'bright' | 'blur' | 'comp', WebGLProgram>;
  private locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private srcTex: WebGLTexture;
  private matchTex: WebGLTexture;
  private curveTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private maskTex: WebGLTexture;
  private emptyMask = true;
  private current: Img | null = null;
  private currentMask: { c: HTMLCanvasElement | null; v: number } = { c: null, v: -1 };
  private currentLut: string | null = null;
  private graded: Target | null = null;
  private small: [Target, Target] | null = null;
  private floatFbo: boolean;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.floatFbo = !!gl.getExtension('EXT_color_buffer_float');
    this.progs = {
      grade: this.link(GRADE_FS), bright: this.link(BRIGHT_FS), blur: this.link(BLUR_FS), comp: this.link(COMPOSITE_FS),
    };
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.srcTex = this.tex2d(gl.LINEAR);
    this.matchTex = this.tex2d(gl.NEAREST);
    this.curveTex = this.tex2d(gl.NEAREST);
    this.maskTex = this.tex2d(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    this.lutTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
    // RGBA32F is not filterable without OES_texture_float_linear; use 16F which always is.
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 2, 2, 2, 0, gl.RGBA, gl.FLOAT, new Float32Array(32));
  }

  private link(fs: string) {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link error');
    return p;
  }

  private tex2d(filter: number) {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.tex2d(gl.LINEAR);
    if (this.floatFbo) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h };
  }

  private freeTarget(t: Target | null) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fbo);
  }

  private u(p: WebGLProgram, name: string) {
    let m = this.locs.get(p);
    if (!m) this.locs.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  private bind(unit: number, tex: WebGLTexture, target: number = this.gl.TEXTURE_2D) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(target, tex);
  }

  setImage(img: Img) {
    if (this.current === img) return;
    const gl = this.gl;
    this.current = img;
    this.canvas.width = img.width;
    this.canvas.height = img.height;
    this.bind(0, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    this.freeTarget(this.graded);
    this.small?.forEach((t) => this.freeTarget(t));
    this.graded = this.target(img.width, img.height);
    const sw = Math.max(1, Math.round(img.width / 4)), sh = Math.max(1, Math.round(img.height / 4));
    this.small = [this.target(sw, sh), this.target(sw, sh)];
    this.currentMask = { c: null, v: -1 };
  }

  private syncMask(c: HTMLCanvasElement | null, v: number) {
    if (this.currentMask.c === c && this.currentMask.v === v) return;
    const gl = this.gl;
    this.currentMask = { c, v };
    this.bind(4, this.maskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (c) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); this.emptyMask = false; }
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); this.emptyMask = true; }
  }

  private syncLut(lut: Lut3D | null) {
    if (!lut || this.currentLut === lut.id) return;
    const gl = this.gl;
    this.currentLut = lut.id;
    this.bind(3, this.lutTex, gl.TEXTURE_3D);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lut.size, lut.size, lut.size, 0, gl.RGBA, gl.FLOAT, lut.data);
  }

  render(inp: RenderInput) {
    const gl = this.gl;
    const g = inp.grade;
    if (!this.current || !this.graded || !this.small) return;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.syncMask(inp.mask, inp.maskVersion);
    this.syncLut(inp.lut);

    // Data textures.
    const matchOn = !!(inp.match && g.matchOn);
    this.bind(1, this.matchTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, BINS, 1, 0, gl.RED, gl.FLOAT, matchOn ? inp.match!.lut : IDENTITY_LUT);
    const cOn = curvesActive(g);
    this.bind(2, this.curveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 1, 0, gl.RGBA, gl.FLOAT, curvesTexture(g));

    // ---- Pass 1: grade
    let p = this.progs.grade;
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.graded.fbo);
    gl.viewport(0, 0, this.graded.w, this.graded.h);
    this.bind(0, this.srcTex);
    this.bind(1, this.matchTex);
    this.bind(2, this.curveTex);
    this.bind(3, this.lutTex, gl.TEXTURE_3D);
    this.bind(4, this.maskTex);
    gl.uniform1i(this.u(p, 'u_img'), 0);
    gl.uniform1i(this.u(p, 'u_matchLut'), 1);
    gl.uniform1i(this.u(p, 'u_curves'), 2);
    gl.uniform1i(this.u(p, 'u_lut3d'), 3);
    gl.uniform1i(this.u(p, 'u_mask'), 4);
    const f = (n: string, v: number) => gl.uniform1f(this.u(p, n), v);
    f('u_matchOn', matchOn ? 1 : 0); f('u_strength', g.matchStrength); f('u_mode', g.matchMode);
    if (matchOn) {
      const m = inp.match!;
      gl.uniformMatrix3fv(this.u(p, 'u_M'), true, new Float32Array(m.M.flat()));
      gl.uniform3fv(this.u(p, 'u_sm'), new Float32Array(m.srcMean.flat()));
      gl.uniform3fv(this.u(p, 'u_dm'), new Float32Array(m.dstMean.flat()));
    }
    f('u_exposure', g.exposure); f('u_contrast', g.contrast); f('u_highlights', g.highlights);
    f('u_shadows', g.shadows); f('u_whites', g.whites); f('u_blacks', g.blacks); f('u_fade', g.fade);
    f('u_temp', g.temperature); f('u_tint', g.tint); f('u_sat', g.saturation); f('u_vib', g.vibrance);
    const rad = Math.PI / 180;
    gl.uniform3f(this.u(p, 'u_wheelHue'), g.shadowHue * rad, g.midtoneHue * rad, g.highlightHue * rad);
    gl.uniform3f(this.u(p, 'u_wheelSat'), g.shadowSat, g.midtoneSat, g.highlightSat);
    gl.uniform3f(this.u(p, 'u_levelsIn'), g.levelsInBlack, g.levelsInWhite, g.levelsGamma);
    gl.uniform2f(this.u(p, 'u_levelsOut'), g.levelsOutBlack, g.levelsOutWhite);
    f('u_curvesOn', cOn ? 1 : 0);
    const lutOn = !!(inp.lut && g.lutId === inp.lut.id);
    f('u_lutOn', lutOn ? 1 : 0); f('u_lutSize', inp.lut?.size ?? 2); f('u_lutStrength', g.lutStrength);
    f('u_maskMode', this.emptyMask ? 0 : g.maskMode);
    const swaps = g.swaps.filter((s) => s.enabled).slice(0, MAX_SWAPS);
    gl.uniform1i(this.u(p, 'u_swapN'), swaps.length);
    if (swaps.length) {
      gl.uniform3fv(this.u(p, 'u_swapPick'), new Float32Array(swaps.flatMap((s) => s.pick)));
      gl.uniform4fv(this.u(p, 'u_swapA'), new Float32Array(swaps.flatMap((s) => [s.targetHue * rad, s.targetChroma, s.lightness, s.strength])));
      gl.uniform2fv(this.u(p, 'u_swapB'), new Float32Array(swaps.flatMap((s) => [s.range, s.softness])));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const fxOn = g.bloom > 0 || g.halation > 0 || g.glow > 0;
    const [a, b] = this.small;
    if (fxOn) {
      // ---- Pass 2: bright
      p = this.progs.bright;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
      gl.viewport(0, 0, a.w, a.h);
      this.bind(0, this.graded.tex);
      gl.uniform1i(this.u(p, 'u_src'), 0);
      gl.uniform1f(this.u(p, 'u_glowThreshold'), g.glowThreshold);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // ---- Pass 3: blur H/V, twice for a wider radius
      p = this.progs.blur;
      gl.useProgram(p);
      gl.uniform1i(this.u(p, 'u_src'), 0);
      const scale = Math.max(1, Math.min(a.w, a.h) / 180);
      for (let i = 0; i < 2; i++) {
        for (const [from, to, dx, dy] of [[a, b, 1, 0], [b, a, 0, 1]] as const) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
          this.bind(0, from.tex);
          gl.uniform2f(this.u(p, 'u_dir'), (dx * scale * (i + 1)) / from.w, (dy * scale * (i + 1)) / from.h);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
      gl.viewport(0, 0, a.w, a.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // ---- Pass 4: composite to screen
    p = this.progs.comp;
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.bind(0, this.graded.tex); gl.uniform1i(this.u(p, 'u_graded'), 0);
    this.bind(1, a.tex); gl.uniform1i(this.u(p, 'u_blur'), 1);
    this.bind(2, this.srcTex); gl.uniform1i(this.u(p, 'u_orig'), 2);
    this.bind(4, this.maskTex); gl.uniform1i(this.u(p, 'u_mask'), 4);
    const h = (n: string, v: number) => gl.uniform1f(this.u(p, n), v);
    gl.uniform2f(this.u(p, 'u_res'), this.canvas.width, this.canvas.height);
    h('u_bloom', g.bloom); h('u_halation', g.halation); h('u_glow', g.glow); h('u_glowHue', g.glowHue / 360);
    h('u_sharp', g.sharpness); h('u_aberr', g.aberration); h('u_vignette', g.vignette);
    h('u_grain', g.grain); h('u_grainSize', g.grainSize); h('u_seed', inp.seed ?? 0);
    h('u_compare', inp.compare ? 1 : 0); h('u_comparePos', inp.comparePos ?? 0.5);
    h('u_showMask', inp.showMask && !this.emptyMask ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Reads the current frame (call right after render). */
  snapshotCanvas(maxSide = Infinity): HTMLCanvasElement {
    const s = Math.min(1, maxSide / Math.max(this.canvas.width, this.canvas.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(this.canvas.width * s));
    c.height = Math.max(1, Math.round(this.canvas.height * s));
    c.getContext('2d')!.drawImage(this.canvas, 0, 0, c.width, c.height);
    return c;
  }
}
