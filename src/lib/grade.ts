// The grade model: everything that describes how one image is graded.
export type CurveChannel = 'master' | 'r' | 'g' | 'b';
export type CurvePoint = [number, number]; // x,y in 0..1

export interface SwapLayer {
  id: string;
  enabled: boolean;
  pick: [number, number, number]; // OKLab of the picked source color
  targetHue: number; // degrees
  targetChroma: number; // multiplier on source chroma (0..2)
  lightness: number; // -1..1 L shift inside the key
  range: number; // OKLab distance where the key is full (0..0.3)
  softness: number; // falloff width (0..0.3)
  strength: number; // 0..1
}

export interface Grade {
  // Anchor match
  matchOn: boolean;
  matchStrength: number;
  matchMode: 0 | 1 | 2; // full, color only, tone only
  // Light
  exposure: number; contrast: number; highlights: number; shadows: number;
  whites: number; blacks: number; fade: number;
  // Color
  temperature: number; tint: number; saturation: number; vibrance: number;
  // Split toning (3-way)
  shadowHue: number; shadowSat: number;
  midtoneHue: number; midtoneSat: number;
  highlightHue: number; highlightSat: number;
  // Levels (master)
  levelsInBlack: number; levelsInWhite: number; levelsGamma: number;
  levelsOutBlack: number; levelsOutWhite: number;
  // Curves
  curves: Record<CurveChannel, CurvePoint[]>;
  // 3D LUT
  lutId: string | null; lutStrength: number;
  // FX
  halation: number; bloom: number; glow: number; glowThreshold: number; glowHue: number;
  grain: number; grainSize: number; vignette: number; sharpness: number; aberration: number;
  // Selective
  maskMode: 0 | 1 | 2; // 0 whole image, 1 inside mask, 2 outside mask
  // Color swap
  swaps: SwapLayer[];
}

const identityCurve = (): CurvePoint[] => [[0, 0], [1, 1]];

export const defaultGrade = (): Grade => ({
  matchOn: false, matchStrength: 0.8, matchMode: 0,
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, fade: 0,
  temperature: 0, tint: 0, saturation: 0, vibrance: 0,
  shadowHue: 220, shadowSat: 0, midtoneHue: 30, midtoneSat: 0, highlightHue: 40, highlightSat: 0,
  levelsInBlack: 0, levelsInWhite: 1, levelsGamma: 1, levelsOutBlack: 0, levelsOutWhite: 1,
  curves: { master: identityCurve(), r: identityCurve(), g: identityCurve(), b: identityCurve() },
  lutId: null, lutStrength: 1,
  halation: 0, bloom: 0, glow: 0, glowThreshold: 0.75, glowHue: 30,
  grain: 0, grainSize: 1.5, vignette: 0, sharpness: 0, aberration: 0,
  maskMode: 0,
  swaps: [],
});

export const cloneGrade = (g: Grade): Grade => JSON.parse(JSON.stringify(g));

/** Fill in fields added after a grade was saved. */
export const normalizeGrade = (g: Partial<Grade> | undefined): Grade => ({ ...defaultGrade(), ...(g ?? {}) }) as Grade;

export type NumKey = { [K in keyof Grade]: Grade[K] extends number ? K : never }[keyof Grade];
export interface SliderDef { key: NumKey; label: string; min: number; max: number; step: number; hue?: boolean }

export const SECTIONS: { id: string; title: string; sliders: SliderDef[] }[] = [
  { id: 'light', title: 'Light', sliders: [
    { key: 'exposure', label: 'Exposure', min: -3, max: 3, step: 0.01 },
    { key: 'contrast', label: 'Contrast', min: -1, max: 1, step: 0.01 },
    { key: 'highlights', label: 'Highlights', min: -1, max: 1, step: 0.01 },
    { key: 'shadows', label: 'Shadows', min: -1, max: 1, step: 0.01 },
    { key: 'whites', label: 'Whites', min: -1, max: 1, step: 0.01 },
    { key: 'blacks', label: 'Blacks', min: -1, max: 1, step: 0.01 },
    { key: 'fade', label: 'Fade', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'color', title: 'Color', sliders: [
    { key: 'temperature', label: 'Temperature', min: -1, max: 1, step: 0.01 },
    { key: 'tint', label: 'Tint', min: -1, max: 1, step: 0.01 },
    { key: 'saturation', label: 'Saturation', min: -1, max: 1, step: 0.01 },
    { key: 'vibrance', label: 'Vibrance', min: -1, max: 1, step: 0.01 },
  ] },
  { id: 'wheels', title: 'Color wheels', sliders: [
    { key: 'shadowHue', label: 'Shadows hue', min: 0, max: 360, step: 1, hue: true },
    { key: 'shadowSat', label: 'Shadows amount', min: 0, max: 1, step: 0.01 },
    { key: 'midtoneHue', label: 'Midtones hue', min: 0, max: 360, step: 1, hue: true },
    { key: 'midtoneSat', label: 'Midtones amount', min: 0, max: 1, step: 0.01 },
    { key: 'highlightHue', label: 'Highlights hue', min: 0, max: 360, step: 1, hue: true },
    { key: 'highlightSat', label: 'Highlights amount', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'levels', title: 'Levels', sliders: [
    { key: 'levelsInBlack', label: 'Input black', min: 0, max: 0.5, step: 0.005 },
    { key: 'levelsInWhite', label: 'Input white', min: 0.5, max: 1, step: 0.005 },
    { key: 'levelsGamma', label: 'Gamma', min: 0.3, max: 3, step: 0.01 },
    { key: 'levelsOutBlack', label: 'Output black', min: 0, max: 0.5, step: 0.005 },
    { key: 'levelsOutWhite', label: 'Output white', min: 0.5, max: 1, step: 0.005 },
  ] },
  { id: 'fx', title: 'Effects', sliders: [
    { key: 'halation', label: 'Halation', min: 0, max: 1, step: 0.01 },
    { key: 'bloom', label: 'Bloom', min: 0, max: 1, step: 0.01 },
    { key: 'glow', label: 'Glow', min: 0, max: 1, step: 0.01 },
    { key: 'glowThreshold', label: 'Glow threshold', min: 0.3, max: 1, step: 0.01 },
    { key: 'glowHue', label: 'Glow hue', min: 0, max: 360, step: 1, hue: true },
    { key: 'sharpness', label: 'Sharpen', min: 0, max: 1, step: 0.01 },
    { key: 'aberration', label: 'Chromatic aberration', min: 0, max: 1, step: 0.01 },
    { key: 'vignette', label: 'Vignette', min: -1, max: 1, step: 0.01 },
    { key: 'grain', label: 'Grain', min: 0, max: 1, step: 0.01 },
    { key: 'grainSize', label: 'Grain size', min: 1, max: 4, step: 0.1 },
  ] },
];
