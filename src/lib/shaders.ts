import { BINS } from './match';

export const MAX_SWAPS = 8;

export const VS = `#version 300 es
in vec2 a_pos; out vec2 v_uv;
void main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const COMMON = `
vec3 toLin(vec3 c){ c = max(c, 0.0); return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
vec3 toLab(vec3 c){
  vec3 lms = vec3(dot(c, vec3(0.4122214708,0.5363325363,0.0514459929)),
                  dot(c, vec3(0.2119034982,0.6806995451,0.1073969566)),
                  dot(c, vec3(0.0883024619,0.2817188376,0.6299787005)));
  lms = sign(lms) * pow(abs(lms), vec3(1.0/3.0));
  return vec3(dot(lms, vec3(0.2104542553,0.7936177850,-0.0040720468)),
              dot(lms, vec3(1.9779984951,-2.4285922050,0.4505937099)),
              dot(lms, vec3(0.0259040371,0.7827717662,-0.8086757660)));
}
vec3 fromLab(vec3 l){
  vec3 q = vec3(l.x + 0.3963377774*l.y + 0.2158037573*l.z,
                l.x - 0.1055613458*l.y - 0.0638541728*l.z,
                l.x - 0.0894841775*l.y - 1.2914855480*l.z);
  q = q*q*q;
  return vec3(dot(q, vec3(4.0767416621,-3.3077115913,0.2309699292)),
              dot(q, vec3(-1.2684380046,2.6097574011,-0.3413193965)),
              dot(q, vec3(-0.0041960863,-0.7034186147,1.7076147010)));
}
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 hueColor(float h){ return clamp(abs(mod(h*6.0 + vec3(0.0,4.0,2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
`;

/** Pass 1: color grade (match, swap, tone, color, wheels, levels, curves, LUT, mask blend). Output: sRGB. */
export const GRADE_FS = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v_uv; out vec4 o;
${COMMON}
uniform sampler2D u_img;
uniform sampler2D u_matchLut;   // ${BINS}x1 R32F
uniform sampler2D u_curves;     // 256x1 RGBA32F (r,g,b,master)
uniform sampler3D u_lut3d;
uniform sampler2D u_mask;       // R = selection
uniform float u_matchOn, u_strength, u_mode;
uniform mat3 u_M[3];
uniform vec3 u_sm[3], u_dm[3];
uniform float u_exposure, u_contrast, u_highlights, u_shadows, u_whites, u_blacks, u_fade;
uniform float u_temp, u_tint, u_sat, u_vib;
uniform vec3 u_wheelHue, u_wheelSat;   // radians / amount for shadow, mid, high
uniform vec3 u_levelsIn;   // black, white, gamma
uniform vec2 u_levelsOut;  // black, white
uniform float u_curvesOn, u_lutOn, u_lutSize, u_lutStrength;
uniform float u_maskMode;
uniform int u_swapN;
uniform vec3 u_swapPick[${MAX_SWAPS}];
uniform vec4 u_swapA[${MAX_SWAPS}];  // hue(rad), chromaMul, lightness, strength
uniform vec2 u_swapB[${MAX_SWAPS}];  // range, softness

bool inGamut(vec3 c){ return all(greaterThanEqual(c, vec3(-1e-4))) && all(lessThanEqual(c, vec3(1.0001))); }
vec3 gamutClip(vec3 lab){
  lab.x = clamp(lab.x, 0.0, 1.0);
  if (inGamut(fromLab(lab))) return lab;
  float lo = 0.0, hi = 1.0;
  for (int i = 0; i < 8; i++){ float m = 0.5*(lo+hi); if (inGamut(fromLab(vec3(lab.x, lab.yz*m)))) lo = m; else hi = m; }
  return vec3(lab.x, lab.yz*lo);
}
// MUST mirror zoneWeights() in match.ts
vec3 zoneW(float L){ float ws = 1.0 - smoothstep(0.15,0.45,L); float wh = smoothstep(0.55,0.85,L); return vec3(ws, max(0.0, 1.0-ws-wh), wh); }
float matchL(float L){
  float x = clamp(L, 0.0, 1.0) * float(${BINS}) - 0.5;
  int i0 = int(clamp(floor(x), 0.0, float(${BINS - 1}))); int i1 = min(i0+1, ${BINS - 1});
  return mix(texelFetch(u_matchLut, ivec2(i0,0), 0).r, texelFetch(u_matchLut, ivec2(i1,0), 0).r, clamp(x-float(i0),0.0,1.0));
}
vec4 curve(float x){
  float f = clamp(x, 0.0, 1.0) * 255.0; int i0 = int(floor(f)); int i1 = min(i0+1, 255);
  return mix(texelFetch(u_curves, ivec2(i0,0), 0), texelFetch(u_curves, ivec2(i1,0), 0), f-float(i0));
}

void main(){
  vec3 src = texture(u_img, v_uv).rgb;
  vec3 lab = toLab(toLin(src));

  // Color swap layers (keyed on the source colours).
  for (int i = 0; i < ${MAX_SWAPS}; i++) {
    if (i >= u_swapN) break;
    vec3 p = u_swapPick[i]; vec4 a = u_swapA[i]; vec2 b = u_swapB[i];
    float d = length(vec3((lab.x - p.x)*0.5, lab.yz - p.yz));
    float w = (1.0 - smoothstep(b.x, b.x + b.y + 1e-4, d)) * a.w;
    float C = length(lab.yz) * a.y;
    lab = mix(lab, vec3(lab.x + a.z*0.2, C*cos(a.x), C*sin(a.x)), w);
  }

  // Anchor match: CDF-matched L + zone-weighted MKL colour.
  if (u_matchOn > 0.5) {
    vec3 w = zoneW(clamp(lab.x, 0.0, 1.0));
    vec3 mz = w.x*(u_M[0]*(lab-u_sm[0])+u_dm[0]) + w.y*(u_M[1]*(lab-u_sm[1])+u_dm[1]) + w.z*(u_M[2]*(lab-u_sm[2])+u_dm[2]);
    float Lm = matchL(lab.x);
    vec3 m = u_mode > 1.5 ? vec3(Lm, lab.yz) : (u_mode > 0.5 ? vec3(lab.x, mz.yz) : vec3(Lm, mz.yz));
    lab = gamutClip(mix(lab, m, u_strength));
  }

  vec3 lin = fromLab(lab);
  lin *= exp2(u_exposure);
  lin *= vec3(1.0 + 0.2*u_temp + 0.06*u_tint, 1.0 - 0.12*u_tint, 1.0 - 0.2*u_temp + 0.06*u_tint);
  lab = toLab(max(lin, 0.0));

  float L = lab.x;
  float hw = smoothstep(0.45, 0.95, L), sw = 1.0 - smoothstep(0.05, 0.55, L), mw = max(0.0, 1.0 - hw - sw);
  L = 0.5 + (L - 0.5) * (1.0 + 0.6*u_contrast);
  L += 0.2*u_highlights*hw + 0.2*u_shadows*sw;
  L += 0.1*u_whites*smoothstep(0.7, 1.0, L) + 0.1*u_blacks*(1.0 - smoothstep(0.0, 0.3, L));
  L = mix(L, 0.08 + 0.92*L, u_fade);
  lab.x = L;

  float C = length(lab.yz);
  lab.yz *= max(0.0, 1.0 + u_sat) * max(0.0, 1.0 + u_vib*(1.0 - smoothstep(0.0, 0.2, C)));
  lab.yz += sw * u_wheelSat.x * 0.06 * vec2(cos(u_wheelHue.x), sin(u_wheelHue.x));
  lab.yz += mw * u_wheelSat.y * 0.06 * vec2(cos(u_wheelHue.y), sin(u_wheelHue.y));
  lab.yz += hw * u_wheelSat.z * 0.06 * vec2(cos(u_wheelHue.z), sin(u_wheelHue.z));

  vec3 c = toSrgb(fromLab(gamutClip(lab)));

  // Levels (master).
  c = clamp((c - u_levelsIn.x) / max(1e-4, u_levelsIn.y - u_levelsIn.x), 0.0, 1.0);
  c = pow(c, vec3(1.0 / u_levelsIn.z));
  c = u_levelsOut.x + c * (u_levelsOut.y - u_levelsOut.x);

  // Curves: master then per channel.
  if (u_curvesOn > 0.5) {
    c = vec3(curve(c.r).a, curve(c.g).a, curve(c.b).a);
    c = vec3(curve(c.r).r, curve(c.g).g, curve(c.b).b);
  }

  // 3D LUT.
  if (u_lutOn > 0.5) {
    vec3 uvw = (clamp(c, 0.0, 1.0) * (u_lutSize - 1.0) + 0.5) / u_lutSize;
    c = mix(c, texture(u_lut3d, uvw).rgb, u_lutStrength);
  }

  // Selective: blend graded vs original by mask.
  float m = texture(u_mask, v_uv).r;
  float k = u_maskMode < 0.5 ? 1.0 : (u_maskMode < 1.5 ? m : 1.0 - m);
  o = vec4(mix(src, clamp(c, 0.0, 1.0), k), 1.0);
}`;

/** Pass 2: bright extraction at reduced size. rgb = bloom source, a = glow key. */
export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
${COMMON}
uniform sampler2D u_src; uniform float u_glowThreshold;
void main(){
  vec3 c = texture(u_src, v_uv).rgb;
  float y = luma(c);
  o = vec4(c * smoothstep(0.55, 0.9, y), smoothstep(u_glowThreshold, min(1.0, u_glowThreshold + 0.15), y));
}`;

/** Pass 3: separable 13-tap gaussian. */
export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
uniform sampler2D u_src; uniform vec2 u_dir;
void main(){
  float w[7] = float[7](0.1974, 0.1747, 0.1210, 0.0656, 0.0278, 0.0092, 0.0024);
  vec4 s = texture(u_src, v_uv) * w[0];
  for (int i = 1; i < 7; i++) { s += (texture(u_src, v_uv + u_dir*float(i)) + texture(u_src, v_uv - u_dir*float(i))) * w[i]; }
  o = s;
}`;

/** Pass 4: FX composite + compare + mask overlay. */
export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
${COMMON}
uniform sampler2D u_graded, u_blur, u_orig, u_mask;
uniform vec2 u_res;
uniform float u_bloom, u_halation, u_glow, u_glowHue, u_sharp, u_aberr, u_vignette, u_grain, u_grainSize, u_seed;
uniform float u_compare, u_comparePos, u_showMask;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  if (u_compare > 0.5 && v_uv.x < u_comparePos) { o = vec4(texture(u_orig, v_uv).rgb, 1.0); return; }
  vec2 px = 1.0 / u_res;
  vec3 c = texture(u_graded, v_uv).rgb;
  if (u_aberr > 0.0) {
    vec2 dir = (v_uv - 0.5) * u_aberr * 0.012;
    c.r = texture(u_graded, v_uv + dir).r;
    c.b = texture(u_graded, v_uv - dir).b;
  }
  if (u_sharp > 0.0) {
    vec3 n = texture(u_graded, v_uv + vec2(px.x,0)).rgb + texture(u_graded, v_uv - vec2(px.x,0)).rgb
           + texture(u_graded, v_uv + vec2(0,px.y)).rgb + texture(u_graded, v_uv - vec2(0,px.y)).rgb;
    c += (c - n*0.25) * u_sharp * 1.5;
  }
  vec4 b = texture(u_blur, v_uv);
  c += b.rgb * u_bloom * 0.9;
  c += luma(b.rgb) * vec3(1.0, 0.32, 0.12) * u_halation * 1.2;
  vec3 gc = mix(vec3(1.0), hueColor(u_glowHue), 0.7);
  c = 1.0 - (1.0 - c) * (1.0 - b.a * gc * u_glow);           // screen
  float d = distance(v_uv, vec2(0.5)) * 1.4142;
  c *= 1.0 - u_vignette * smoothstep(0.3, 1.0, d);
  float g = hash(floor(v_uv * u_res / u_grainSize) + u_seed) - 0.5;
  c += g * u_grain * 0.15 * (1.0 - abs(luma(c) - 0.5));
  if (u_showMask > 0.5) c = mix(c, vec3(1.0, 0.15, 0.3), 0.45 * texture(u_mask, v_uv).r);
  c += (hash(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;   // dither: hides 8-bit banding after strong matches
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
