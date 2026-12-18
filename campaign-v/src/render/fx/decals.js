// FX · terrain-draped decals. A decal is a polar grid mesh whose vertices are dropped onto the heightfield (or the sea
// surface, whichever is higher) and shaded procedurally: targeting cursor, selection ring, scorch marks, lava, cracks,
// shock rings, the pit of Tartarus, whirlpools, springs … All styles share one vertex layout and one fragment shader
// (compiled per style through a define). Decals are pooled; a decal only re-samples the ground when it moves, resizes,
// or the terrain / sea level changes.
import * as THREE from 'three';
import { heightAt } from '../../sim/world.js';
import { GLSL_NOISE, GLSL_OUTPUT, GLSL_FOG, FOG_PARS, premultiplied } from './common.js';

export const STYLE = {
  CURSOR: 0, GLOW: 1, RING: 2, EMBER: 3, LAVA: 4, CRACKS: 5, CHASM: 6, WHIRLPOOL: 7, POOL: 8, TENDRILS: 9, SELECT: 10, SWEEP: 11, ORDER: 12, PATH: 13,
  LIGHT: 14,
};
/**
 * Styles blended MULTIPLICATIVELY (out = dst · (1 + rgb)): a pool of light that brightens and tints what the ground
 * already shows, so its texture, paths and fields stay readable under it (an additive glow of the same strength paints
 * a flat disc over dark ground at night). Every other style is premultiplied (out = rgb + dst · (1 − a)).
 */
export const MULTIPLY_STYLES = [STYLE.LIGHT];
/**
 * Brightness of the LIGHT style at unit-disc radius r for a core width `sigma` (both in unit-disc units): a Gaussian
 * pool tapered smoothly to exactly 0 (with zero slope) at the rim, so it has no edge to see. Mirrors the GLSL below;
 * exported for tests.
 */
export function lightPoolFalloff(r, sigma) {
  const s = Math.max(sigma, 0.05), t = Math.min(1, Math.max(0, (r - 0.5) / 0.5));
  return r >= 1 ? 0 : Math.exp(-(r * r) / (2 * s * s)) * (1 - t * t * (3 - 2 * t));
}
const RINGS = 14, SEGS = 56;
const MAX_DECALS = 160;

const VERT = /* glsl */`
attribute vec2 aUv;
varying vec2 vP;
varying vec3 vW;
${FOG_PARS}
void main() {
  vP = aUv;
  vW = position;
  vFog = eooFogTerm(position);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

// uP meaning per style is documented next to each block.
const FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uAlpha;
uniform float uTime;
uniform vec4 uP;
uniform float uRadius;
uniform float uRot;
uniform vec3 uLight;
varying vec2 vP;
varying vec3 vW;
varying vec4 vFog;
${GLSL_NOISE}
float lineAt(float x, float c, float w) { float d = abs(x - c) / max(w, 1e-4); return exp(-d * d); }
float aaStep(float e, float x) { float w = fwidth(x) * 1.2 + 1e-5; return smoothstep(e - w, e + w, x); }
// Voronoi: returns (distance to nearest cell edge, cell hash)
vec2 voro(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  vec2 mg, mr; float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(fxHash(n + g), fxHash(n + g + 31.7));
    vec2 r = g + o - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 o = vec2(fxHash(n + g), fxHash(n + g + 31.7));
    vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(md, fxHash(n + mg));
}
void main() {
  float r = length(vP);
  float ang = atan(vP.y, vP.x);
  vec3 rgb = vec3(0.0);   // premultiplied light added to the scene
  float cover = 0.0;      // how much of the ground is hidden
  float edge = 1.0 - smoothstep(0.93, 1.0, r);

#if STYLE == 0
  // CURSOR — uP: x mode (0 point · 1 unit · 2 channel · 3 edge marker), y line half-width (unit-disc units), z 1 on
  // water, w cast pulse 0..1 · uColor2: x contrast (0 divine view · 1 a low view in a body), y danger (0..1: a power
  // that can end the people; 1 = it would here)
  float hi = uColor2.x, dng = uColor2.y;
  float w = uP.y * (1.0 + 0.6 * hi);
  float ring = lineAt(r, 0.965, w);
  float glow = lineAt(r, 0.965, w * 4.5) * 0.28;
  float fill, marks;
  if (uP.x > 2.5) {
    // edge marker (the reach is wider than the view): a dashed circle with chevrons pointing out to the true rim
    float dash = abs(fract((ang - uTime * 0.2) * 12.0 / 6.2832) - 0.5);
    ring *= aaStep(0.18, dash);
    float a12 = fract((ang - uTime * 0.2) * 12.0 / 6.2832 + 0.5) - 0.5;   // -0.5..0.5 between dashes
    float chev = 1.0 - smoothstep(w * 0.9, w * 2.0, abs(r - 0.92 + abs(a12) * 0.45));
    marks = chev * (1.0 - smoothstep(0.1, 0.16, abs(a12))) * 0.9;
    fill = 0.04 * (1.0 - smoothstep(0.8, 0.965, r));
  } else if (uP.x < 0.5) {
    // point: a calm disc, a slow rotating quartet of ticks, a centre pip
    fill = (0.05 + 0.12 * r * r) * (1.0 - smoothstep(0.9, 0.965, r));
    float a4 = abs(fract((ang + uTime * 0.35) / 1.5708) - 0.5);
    marks = (1.0 - aaStep(0.035 / max(r, 0.2), a4)) * smoothstep(0.80, 0.84, r) * (1.0 - smoothstep(0.965, 1.0, r)) * 0.9;
    marks += (1.0 - smoothstep(w * 1.5, w * 2.6, r));
  } else if (uP.x < 1.5) {
    // unit: a bracketed reticle that breathes
    float seg = abs(fract((ang - uTime * 0.6) / 1.5708) - 0.5);
    ring *= aaStep(0.13, seg);
    fill = 0.05 * (1.0 - smoothstep(0.8, 0.96, r));
    marks = lineAt(r, 0.62 + 0.05 * sin(uTime * 3.2), w * 0.8) * 0.55 + (1.0 - smoothstep(w * 1.6, w * 2.8, r));
  } else {
    // channel: ripples drawn inward to the hand, dashed rim turning
    float dash = abs(fract((ang + uTime * 0.5) * 5.0 / 6.2832) - 0.5);
    ring *= 0.45 + 0.55 * aaStep(0.2, dash);
    float wave = pow(0.5 + 0.5 * sin(r * 16.0 + uTime * 5.0), 6.0);
    fill = (0.05 + 0.25 * wave * r) * (1.0 - smoothstep(0.86, 0.965, r));
    marks = lineAt(r, 0.5, w * 0.7) * 0.35;
  }
  float pulse = uP.w * lineAt(r, 1.0 - uP.w * 0.9, 0.08);
  // danger: a slow warning breath through the disc and a second, inner rim
  float warn = dng * (0.5 + 0.5 * sin(uTime * (2.2 + 2.0 * step(0.75, dng))));
  fill += dng * (0.05 + 0.07 * warn) * (1.0 - smoothstep(0.9, 0.965, r));
  marks += dng * lineAt(r, 0.9, w * 0.7) * (0.35 + 0.4 * warn);
  float I = ring * (1.9 + 0.6 * hi) + glow + fill + marks + pulse * 1.4;
  rgb = uColor * I * uAlpha;
  // a hair of shadow around the rim keeps it readable on pale sand, marble and foam (a broad dark band in a low view,
  // where the ring is seen at a glancing angle over bright ground)
  cover = (lineAt(r, 0.965, w * (2.6 + 1.6 * hi)) * (0.34 + 0.36 * hi) + fill * 0.3) * uAlpha * edge;
  rgb *= edge;

#elif STYLE == 1
  // GLOW — uP: x falloff exponent, y flicker amount, z noise scale (1/m), w hole radius (0 = none)
  float I = pow(max(1.0 - r, 0.0), uP.x);
  float n = fxFbm(vW.xz * max(uP.z, 0.001) + uTime * 0.35);
  I *= 1.0 + uP.y * (n * 2.0 - 1.0);
  I *= smoothstep(uP.w * 0.6, uP.w + 1e-3, r);
  rgb = uColor * max(I, 0.0) * uAlpha;

#elif STYLE == 2
  // RING — uP: x radius 0..1, y half-width, z inner trail length, w cover (0 additive light · >0 a dark, occluding pulse)
  float I = lineAt(r, uP.x, uP.y);
  float trail = (r < uP.x) ? smoothstep(uP.x - uP.z, uP.x, r) * 0.35 : 0.0;
  float n = 0.75 + 0.5 * fxNoise(vec2(ang * 9.0, uTime * 2.0 + r * 4.0));
  I = (I + trail) * n * edge;
  rgb = uColor * I * uAlpha;
  cover = clamp(I * uAlpha * uP.w, 0.0, 0.92);

#elif STYLE == 3
  // EMBER / SCORCH — uP: x heat 0..1, y soot 0..1, z flicker speed
  float n = fxFbm(vW.xz * 0.21);
  float n2 = fxFbm(vW.xz * 0.9 + 7.3);
  float shape = 1.0 - smoothstep(0.55, 1.0, r + (n - 0.5) * 0.7);
  float soot = shape * uP.y * (0.6 + 0.4 * n2);
  float fl = 0.75 + 0.25 * sin(uTime * (3.0 + uP.z) + n2 * 20.0);
  float veins = pow(1.0 - abs(n2 * 2.0 - 1.0), 5.0);
  // beds of embers between dead char: broad patches that slowly wander, with bright veins inside them
  float beds = smoothstep(0.42, 0.78, fxFbm(vW.xz * 0.13 + vec2(uTime * 0.03, 4.1)));
  float hot = shape * uP.x * (beds * (0.22 + 1.0 * veins) + 0.015) * fl;
  hot *= mix(1.0, 1.35, pow(max(1.0 - r, 0.0), 2.0));
  rgb = (uColor * hot + uColor2 * hot * hot * 0.45) * uAlpha;
  cover = clamp(soot * uAlpha, 0.0, 0.85);
  rgb += vec3(0.012, 0.010, 0.009) * uLight * cover;

#elif STYLE == 4
  // LAVA — uP: xy flow direction (m/s, world xz), z heat 0..1, w crust 0..1
  vec2 q = vW.xz * 0.055 - uP.xy * uTime * 0.055;
  float n = fxFbm(q + fxFbm(q * 1.7 + uTime * 0.03) * 0.9);
  float n2 = fxFbm(vW.xz * 0.3 - uP.xy * uTime * 0.1 + 11.0);
  float shape = 1.0 - smoothstep(0.62, 1.0, r + (fxFbm(vW.xz * 0.04 + 3.0) - 0.5) * 0.55);
  float cracks = pow(1.0 - abs(n * 2.0 - 1.0), 3.5);
  float molten = smoothstep(0.42 + 0.3 * uP.w, 0.95, cracks + n2 * 0.35 + (1.0 - r) * 0.25);
  float heat = uP.z * (0.25 + 0.75 * molten);
  vec3 hotCol = mix(uColor, uColor2, smoothstep(0.55, 1.0, molten));
  rgb = hotCol * heat * (0.3 + 1.0 * molten * molten) * shape * uAlpha;
  cover = shape * uAlpha * 0.96;
  rgb += vec3(0.02, 0.012, 0.01) * (1.0 - molten) * cover * (0.4 + 0.6 * n2);

#elif STYLE == 5
  // CRACKS — uP: x reveal 0..1 (grows outward), y glow, z cell size (m), w darkness
  // a few long torn fissures (big cells, most edges dropped) with hairline cracks feeding into them
  vec2 wq = vW.xz / max(uP.z, 0.5) + fxFbm(vW.xz * 0.05) * 1.3;
  vec2 v = voro(wq * 0.38);
  vec2 v2 = voro(wq + 17.0);
  float keep = smoothstep(0.42, 0.62, fxFbm(vW.xz * 0.022 + 9.0) + (1.0 - r) * 0.25);
  float lw = 0.02 + 0.03 * v.y;
  float crack = (1.0 - smoothstep(lw * 0.3, lw, v.x)) * keep;
  float hair = (1.0 - smoothstep(0.012, 0.035, v2.x)) * smoothstep(0.5, 0.75, fxFbm(vW.xz * 0.06 + 2.0)) * 0.55 * keep;
  crack = max(crack, hair);
  float reach = smoothstep(uP.x, uP.x - 0.28, r + (fxNoise(vW.xz * 0.07) - 0.5) * 0.3);
  crack *= reach;
  cover = crack * uP.w * uAlpha;
  rgb = uColor * crack * uP.y * uAlpha * (0.6 + 0.4 * sin(uTime * 2.0 + v.y * 30.0));
  rgb *= edge; cover *= edge;

#elif STYLE == 6
  // CHASM — uP: x open 0..1, y underglow 0..1
  // placed at the radius of the pit's lip crest (hazards_water.js chasm): everything fades out before the crest, so the
  // outer fall of a raised lip is never painted and the glow reads as coming up out of the hole, from any angle
  float n = fxFbm(vec2(ang * 2.2, 3.0) + vW.xz * 0.03);
  float n2 = fxFbm(vW.xz * 0.16 + 5.0);
  float rimR = uP.x * (0.8 + 0.16 * n);
  float d = r / max(rimR, 1e-3);                          // 0 centre … 1 the lip
  float inside = 1.0 - smoothstep(0.78, 1.0, d);          // a soft edge: the decal melts into the torn wall
  edge = 1.0 - smoothstep(0.82, 1.0, r);
  float wall = smoothstep(0.55, 1.0, d);                  // the visible upper wall
  vec3 rock = mix(vec3(0.0), vec3(0.05, 0.035, 0.03) * uLight, wall * (0.4 + 0.6 * n2));
  float strata = 0.6 + 0.4 * sin(d * 46.0 + n2 * 8.0);
  rock *= strata;
  // a black throat with a sullen glow far down — the light comes from the depths, the walls only catch a little of it
  float glowIn = pow(max(1.0 - d, 0.0), 2.0) * (0.45 + 0.55 * fxFbm(vW.xz * 0.11 + uTime * 0.25));
  float lipGlow = lineAt(d, 0.9, 0.07) * 0.1 * (0.5 + 0.5 * n2);
  rgb = (rock + uColor * (glowIn * 0.6 + wall * 0.035 * strata + lipGlow) * uP.y) * inside * uAlpha * edge;
  cover = inside * edge * uAlpha;

#elif STYLE == 7
  // WHIRLPOOL — uP: x spin phase (rad), y strength 0..1
  float lr = log(max(r, 0.02));
  float arms = sin(ang * 3.0 + lr * 7.5 - uP.x);
  float n = fxFbm(vec2(ang * 6.0 - uP.x * 1.7, lr * 9.0));
  float foam = smoothstep(0.35, 0.95, arms * 0.6 + n * 0.9) * smoothstep(0.03, 0.2, r);
  foam += lineAt(r, 0.8, 0.09) * smoothstep(0.35, 0.8, n) * 0.6;
  float depth = pow(max(1.0 - r, 0.0), 1.6);               // darker toward the throat
  vec3 water = mix(uColor, uColor2, depth) * uLight;
  vec3 white = vec3(0.82, 0.9, 0.92) * uLight;
  float fo = clamp(foam * (1.0 - depth * 0.55), 0.0, 1.0) * uP.y;
  rgb = mix(water, white, fo);
  // inner streak highlights give the funnel wall its curvature
  rgb += white * 0.25 * pow(0.5 + 0.5 * sin(ang * 14.0 + lr * 24.0 - uP.x * 2.6), 8.0) * depth * uP.y;
  // the disc melts into the open sea: only the foam and the dark throat read at the margin
  float margin = 1.0 - smoothstep(0.55, 0.98, r + (n - 0.5) * 0.25);
  cover = clamp((0.85 * depth + fo * 0.75), 0.0, 0.97) * margin * uAlpha * uP.y;
  rgb *= cover;

#elif STYLE == 8
  // POOL — uP: x ripple phase, y sparkle
  float n = fxFbm(vW.xz * 0.9 + uTime * 0.2);
  float shore = 1.0 - smoothstep(0.78, 0.98, r + (n - 0.5) * 0.22);
  float ripples = pow(0.5 + 0.5 * sin(r * 26.0 - uP.x), 5.0) * (1.0 - r);
  vec3 water = mix(uColor2, uColor, smoothstep(0.0, 0.9, r)) * uLight;
  float spark = pow(fxNoise(vW.xz * 7.0 + uTime * vec2(1.3, -0.9)), 14.0) * uP.y;
  rgb = (water * (0.8 + 0.5 * ripples) + vec3(1.0, 0.98, 0.9) * spark * 3.0 * uLight) * shore;
  // damp earth round the margin
  float wet = (1.0 - smoothstep(0.86, 1.0, r)) * (1.0 - shore);
  cover = clamp(shore * 0.9 + wet * 0.35, 0.0, 1.0) * uAlpha;
  rgb *= uAlpha;

#elif STYLE == 9
  // TENDRILS — uP: x reveal 0..1, y glow, z count
  float warp = fxFbm(vec2(ang * 1.6, r * 3.0) + vW.xz * 0.02) * 2.4;
  float a = ang * uP.z + warp * 3.0 + r * 5.0;
  float vein = pow(abs(sin(a)), 22.0 + 60.0 * r);
  float twig = pow(abs(sin(a * 2.3 + warp * 5.0)), 46.0) * smoothstep(0.25, 0.6, r) * 0.6;
  float reach = 1.0 - smoothstep(uP.x - 0.15, uP.x, r);
  float I = clamp(vein + twig, 0.0, 1.0) * reach * edge * (1.0 - 0.5 * r);
  // the ground itself sickens: a mottled stain, darkest at the heart, with the veins black inside it
  float stain = reach * (1.0 - r * r) * (0.25 + 0.3 * fxFbm(vW.xz * 0.06 + 3.0));
  cover = clamp(I * 0.9 + stain, 0.0, 0.92) * uAlpha;
  rgb = uColor2 * uLight * cover * 0.35 + uColor * I * uP.y * 0.4 * uAlpha;

#elif STYLE == 10
  // SELECT — uP: x shape (0 circle · 1 rounded rectangle), yz half extents (unit-disc), w line half-width
  float w = uP.w;
  float pulse = 0.82 + 0.18 * sin(uTime * 2.6);
  float I;
  if (uP.x < 0.5) {
    float ticks = abs(fract((ang - uTime * 0.25) * 4.0 / 6.2832) - 0.5);
    I = lineAt(r, 0.9, w) * (0.55 + 0.45 * aaStep(0.07, ticks)) + lineAt(r, 0.9, w * 5.0) * 0.22 + 0.05 * (1.0 - smoothstep(0.7, 0.9, r));
  } else {
    float cs = cos(uRot), sn = sin(uRot);
    vec2 q = vec2(vP.x * cs - vP.y * sn, vP.x * sn + vP.y * cs);
    vec2 dd = abs(q) - uP.yz + 0.06;
    float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.06;
    I = lineAt(sd, 0.0, w) + lineAt(sd, 0.0, w * 5.0) * 0.22 + 0.04 * (1.0 - smoothstep(-0.05, 0.0, sd));
    // corner emphasis
    vec2 cq = abs(q) / max(uP.yz, vec2(1e-3));
    I += lineAt(sd, 0.0, w * 1.6) * smoothstep(0.62, 0.8, min(cq.x, cq.y)) * 0.8;
  }
  rgb = uColor * I * pulse * uAlpha;
  cover = clamp(I * 0.25, 0.0, 0.4) * uAlpha;

#elif STYLE == 11
  // SWEEP — uP: x heading (rad), y band centre (−1.4..1.4), z band half-width (w unused)
  vec2 dir = vec2(cos(uP.x), sin(uP.x));
  float s = dot(vP, dir);
  // a soft bright front with a short wake — light passing over the land, never a sheet lying on it
  float front = lineAt(s, uP.y, uP.z);
  float band = front + 0.16 * smoothstep(uP.y - uP.z * 2.5, uP.y, s) * step(s, uP.y);
  float n = fxFbm(vW.xz * 0.02 + uTime * 0.3);
  // no point glints on the crest: the sweep is drawn as an overlay (no depth test), so any fleck meant for the ground
  // floated on the roofs and trees in front of a street-level camera, a pepper of motes over the view (uP.w unused)
  rgb = uColor * band * (0.35 + 0.5 * n) * (1.0 - smoothstep(0.55, 1.0, r)) * uAlpha;

#elif STYLE == 13
  // PATH — a band from uP.xy (the shore) to uP.zw (the strike), unit-disc coords; uRot: half-width (unit-disc);
  // uColor2.x contrast. Flowing chevrons run along it toward the strike: the way the sea will come.
  vec2 pa = uP.xy, ab = uP.zw - uP.xy;
  float L = max(length(ab), 1e-4);
  vec2 dir = ab / L;
  float along = dot(vP - pa, dir);
  float tt = clamp(along / L, 0.0, 1.0);
  float hw = max(uRot, 1e-4);
  float side = dot(vP - pa, vec2(-dir.y, dir.x));
  float d = length(vP - (pa + ab * tt)) / hw;                 // 0 on the line, 1 at the band's edge
  float aa = fwidth(d) * 1.2 + 0.03;
  float rim = 1.0 - smoothstep(0.0, aa * (1.0 + uColor2.x), abs(d - 1.0));
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0, d);
  float chev = fract((along - abs(side) * 0.8) / (hw * 2.2) - uTime * 0.7);
  float arrows = (1.0 - smoothstep(0.0, 0.18, abs(chev - 0.5))) * (1.0 - smoothstep(0.55, 0.8, d));
  float I = rim * 1.6 + inside * 0.12 + arrows * 0.55;
  rgb = uColor * I * uAlpha * edge;
  cover = (rim * (0.3 + 0.3 * uColor2.x) + inside * 0.1) * uAlpha * edge;

#elif STYLE == 12
  // ORDER — uP: x kind (0 move · 1 attack), y phase 0..1, z line half-width
  float w = uP.z, I;
  float fade = 1.0 - smoothstep(0.6, 1.0, uP.y);
  if (uP.x < 0.5) {
    float rr = 1.0 - uP.y * 0.85;
    float gaps = abs(fract(ang * 4.0 / 6.2832 + 0.125) - 0.5);
    I = lineAt(r, rr * 0.92, w) * aaStep(0.12, gaps) + lineAt(r, rr * 0.5, w * 0.8) * 0.5 + (1.0 - smoothstep(w * 1.5, w * 3.0, r));
  } else {
    float xd = min(abs(vP.x - vP.y), abs(vP.x + vP.y)) * 0.7071;
    I = (1.0 - smoothstep(w * 0.8, w * 1.8, xd)) * smoothstep(0.18, 0.24, r) * (1.0 - smoothstep(0.62, 0.7, r))
      + lineAt(r, 0.92 - 0.3 * uP.y, w) + (1.0 - smoothstep(w * 1.5, w * 3.0, r));
  }
  rgb = uColor * I * fade * uAlpha * 1.6;
  cover = clamp(I * 0.2, 0.0, 0.3) * fade * uAlpha;

#elif STYLE == 14
  // LIGHT — blended multiplicatively (MULTIPLY_STYLES): rgb is how much brighter, per channel, the ground under it gets
  // (0 = untouched). uP: x core width (unit-disc), y flicker amount, z noise scale (1/m). See lightPoolFalloff.
  float s = max(uP.x, 0.05);
  float I = exp(-r * r / (2.0 * s * s)) * (1.0 - smoothstep(0.5, 1.0, r));
  float n = fxFbm(vW.xz * max(uP.z, 0.001) + vec2(uTime * 0.6, -uTime * 0.45));
  I *= 1.0 + uP.y * (n * 2.0 - 1.0);
  rgb = uColor * max(I, 0.0) * uAlpha;
#endif

  if (cover < 0.003 && max(rgb.r, max(rgb.g, rgb.b)) < 0.003) discard;
  gl_FragColor = vec4(rgb, cover);
  ${GLSL_FOG}
  ${GLSL_OUTPUT}
}
`;

// shared index + unit-disc layout for every decal
let _layout = null;
function layout() {
  if (_layout) return _layout;
  const nv = RINGS * SEGS + 1;
  const uv = new Float32Array(nv * 2);
  let k = 2; // vertex 0 = centre
  for (let i = 1; i <= RINGS; i++) for (let s = 0; s < SEGS; s++) {
    const rn = i / RINGS, a = (s / SEGS) * Math.PI * 2;
    uv[k++] = Math.cos(a) * rn; uv[k++] = Math.sin(a) * rn;
  }
  const idx = [];
  for (let s = 0; s < SEGS; s++) idx.push(0, 1 + ((s + 1) % SEGS), 1 + s);
  for (let i = 1; i < RINGS; i++) for (let s = 0; s < SEGS; s++) {
    const a = 1 + (i - 1) * SEGS + s, b = 1 + (i - 1) * SEGS + ((s + 1) % SEGS), c = a + SEGS, d = b + SEGS;
    idx.push(a, b, c, b, d, c);
  }
  _layout = { nv, uv: new THREE.BufferAttribute(uv, 2), index: new THREE.BufferAttribute(new Uint16Array(idx), 1) };
  return _layout;
}

/** A decal that does nothing — handed out when the pool is exhausted so callers never need a null check. */
const NULL_DECAL = {
  dummy: true, mesh: null, u: { uColor: { value: new THREE.Vector3() }, uColor2: { value: new THREE.Vector3() }, uAlpha: { value: 0 }, uP: { value: new THREE.Vector4() }, uRot: { value: 0 }, uRadius: { value: 1 } },
  place() {}, overlay() {}, color() {}, color2() {}, alpha() {}, params() {},
};

/**
 * @param game the Game (for state.world)  @param parent THREE.Group  @param shared {uTime, uLight} uniform objects
 */
export function createDecals(game, parent, shared, fog) {
  const vertex = fog.vertex(VERT);
  const L = layout();
  const all = [];
  const free = new Map(); // style → decal[]
  const group = new THREE.Group();
  group.name = 'fx-decals';
  parent.add(group);
  // recent height edits, so a decal whose ground was not touched keeps its drape (in the world's end the land is
  // reshaped many times a second and a full re-drape of every decal each time sank the frame)
  const edits = [];                // {x0, z0, x1, z1, hv}
  let editWorld = null;
  /** True when every height edit since version `since` was announced and none of them reaches the square (x,z,r). */
  function untouched(w, since, hv, x, z, r) {
    if (w !== editWorld || hv - since > edits.length) return false;
    let n = 0;
    for (let i = edits.length - 1; i >= 0; i--) {
      const e = edits[i];
      if (e.hv <= since) break;
      n++;
      if (e.x1 >= x - r && e.x0 <= x + r && e.z1 >= z - r && e.z0 <= z + r) return false;
    }
    return n === hv - since;
  }

  function build(style) {
    const pos = new Float32Array(L.nv * 3);
    const geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(pos, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pa);
    geo.setAttribute('aUv', L.uv);
    geo.setIndex(L.index);
    const u = {
      ...fog.uniforms,
      uColor: { value: new THREE.Vector3(1, 1, 1) }, uColor2: { value: new THREE.Vector3(1, 1, 1) }, uAlpha: { value: 1 },
      uTime: shared.uTime, uLight: shared.uLight, uP: { value: new THREE.Vector4() }, uRadius: { value: 1 }, uRot: { value: 0 },
    };
    const mat = premultiplied(new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: FRAG, uniforms: u, defines: { STYLE: style },
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    }));
    // a draped decal is seen from one side at a time: one pass, not three.js's back-then-front pair for a transparent
    // double-sided material (that pair doubled every decal's draw calls)
    mat.forceSinglePass = true;
    if (MULTIPLY_STYLES.includes(style)) {
      // out = dst · rgb + dst (the scene target is half float, so the brightening is not clamped at 2×)
      mat.blendSrc = THREE.DstColorFactor; mat.blendDst = THREE.OneFactor;
      mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 20;
    mesh.visible = false;
    group.add(mesh);
    const d = {
      dummy: false, style, mesh, geo, mat, u, pos, pa, inUse: false,
      _x: NaN, _z: NaN, _r: NaN, _lift: NaN, _hv: -1, _sea: NaN, _minH: -Infinity, _w: null, order: 20,
      /**
       * Drape the decal at (x,z) with radius r. lift: metres above the surface (raise it for far cameras / choppy water).
       */
      place(x, z, r, lift = 0.3) {
        const w = game.state && game.state.world;
        if (!w || !(r > 0) || x !== x || z !== z) { mesh.visible = false; return; }
        mesh.visible = true;
        const hv = w.heightVersion, sea = w.seaLevel;
        if (x === d._x && z === d._z && r === d._r && w === d._w && Math.abs(lift - d._lift) < 0.05) {
          // a rising or falling sea only matters where it covers the ground under the decal
          const seaSame = sea === d._sea || d._minH > (sea > d._sea ? sea : d._sea) + 0.01;
          if (seaSame && (hv === d._hv || untouched(w, d._hv, hv, x, z, r))) { d._hv = hv; d._sea = sea; return; }
        }
        d._x = x; d._z = z; d._r = r; d._hv = hv; d._sea = sea; d._lift = lift; d._w = w;
        u.uRadius.value = r;
        const uvA = L.uv.array;
        let minH = Infinity;
        for (let i = 0, n = L.nv; i < n; i++) {
          const px = x + uvA[i * 2] * r, pz = z + uvA[i * 2 + 1] * r;
          const h = heightAt(w, px, pz);
          if (h < minH) minH = h;
          pos[i * 3] = px; pos[i * 3 + 1] = (h > sea ? h : sea) + lift; pos[i * 3 + 2] = pz;
        }
        d._minH = minH;
        pa.needsUpdate = true;
      },
      /**
       * Draw over the scene instead of on the ground (no depth test). For the rare realm-wide sweeps of light: a
       * decal hundreds of metres across cannot follow every fold of the land, and light should wash over roofs and
       * trees anyway.
       */
      overlay(on) { mat.depthTest = !on; },
      color(r, g, b) { u.uColor.value.set(r, g, b); },
      color2(r, g, b) { u.uColor2.value.set(r, g, b); },
      alpha(a) { u.uAlpha.value = a; mesh.visible = mesh.visible && a > 0.002; },
      params(x, y, z, w) { u.uP.value.set(x, y, z, w); },
    };
    all.push(d);
    return d;
  }

  return {
    group,
    get active() { let n = 0; for (const d of all) if (d.inUse) n++; return n; },
    /** Take a decal of a style from the pool (hidden until place() is called). */
    acquire(style, renderOrder = 20) {
      let list = free.get(style);
      let d = list && list.length ? list.pop() : null;
      if (!d) { if (all.length >= MAX_DECALS) return NULL_DECAL; d = build(style); }
      d.inUse = true; d._x = NaN; d.mesh.visible = false; d.mesh.renderOrder = renderOrder; d.mat.depthTest = true;
      d.u.uAlpha.value = 1; d.u.uRot.value = 0; d.u.uP.value.set(0, 0, 0, 0);
      return d;
    },
    release(d) {
      if (!d || d.dummy || !d.inUse) return;
      d.inUse = false; d.mesh.visible = false;
      let list = free.get(d.style);
      if (!list) { list = []; free.set(d.style, list); }
      list.push(d);
    },
    /** Note a height edit ('world:heightChanged' rect) as it happens. */
    heightChanged(rect) {
      const w = game.state && game.state.world;
      if (!w || !rect) return;
      if (w !== editWorld) { edits.length = 0; editWorld = w; }
      // heights between grid nodes are interpolated: an edit reaches one cell beyond the nodes it moved
      const pad = (w.cell || 8) + 0.5, f = (v, d) => (Number.isFinite(+v) ? +v + d : d * Infinity);
      edits.push({ x0: f(rect.x0, -pad), z0: f(rect.z0, -pad), x1: f(rect.x1, pad), z1: f(rect.z1, pad), hv: w.heightVersion });
      if (edits.length > 64) edits.shift();
    },
    /** One hidden material per style, for shader pre-warming. */
    materials() {
      const out = [];
      for (const k of Object.keys(STYLE)) { const d = this.acquire(STYLE[k]); if (!d.dummy) { out.push(d.mat); this.release(d); } }
      return out;
    },
    dispose() {
      for (const d of all) { d.geo.dispose(); d.mat.dispose(); }
      all.length = 0; free.clear(); group.removeFromParent();
    },
  };
}
