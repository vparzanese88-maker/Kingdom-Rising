// FX · particle presets. Colours are linear HDR (GLOW layer adds light; LIT layer is albedo tinted by the scene light,
// with `glow` = the self-lit share). Sizes in metres, times in seconds, grav in m/s² downward (negative = buoyant).
// `ground: true` marks soft volumes that are born at ground level and must swell upward instead of into the terrain.
import { preset, LIT, GLOW } from './particles.js';
import { C } from './atlas.js';

const SMOKES = [C.SMOKE_A, C.SMOKE_B];

export const P = {
  // ── fire ──
  FLAME: preset({ ground: true, layer: GLOW, cell: C.FLAME, life: [0.5, 1.05], s0: [2.0, 3.4], grow: [1.1, 1.7], c0: [2.1, 0.72, 0.11, 0.85], c1: [1.0, 0.09, 0.012, 0], cv: 0.25, grav: -5.5, drag: 1.2, wind: 0.5, rot: false, tilt: 0.25, fadeIn: 0.14, turb: 0.25 }),
  FLAME_CORE: preset({ layer: GLOW, cell: C.BLOB, life: [0.3, 0.6], s0: [1.6, 2.6], grow: [0.6, 0.9], c0: [2.2, 1.15, 0.3, 0.6], c1: [1.4, 0.3, 0.03, 0], grav: -3, drag: 1.5, wind: 0.3, fadeIn: 0.2 }),
  EMBER: preset({ layer: GLOW, cell: C.SPARK, life: [1.6, 3.6], s0: [0.3, 0.6], grow: [0.5, 0.9], c0: [4.5, 1.7, 0.3, 1], c1: [1.6, 0.16, 0.02, 0], grav: -2.6, drag: 0.6, wind: 0.9, rot: false, fadeIn: 0.05, turb: 1.3 }),
  SMOKE: preset({ ground: true, layer: LIT, cells: SMOKES, life: [5, 9], s0: [2.4, 4], grow: [3.4, 5.4], c0: [0.15, 0.115, 0.095, 0.6], c1: [0.24, 0.235, 0.235, 0], cv: 0.3, grav: -2.3, drag: 0.35, wind: 1, spin: [-0.3, 0.3], fadeIn: 0.12, turb: 0.6, glow: 0.12 }),
  SMOKE_DARK: preset({ ground: true, layer: LIT, cells: SMOKES, life: [7, 12], s0: [4, 7], grow: [3.5, 5], c0: [0.15, 0.12, 0.1, 0.66], c1: [0.1, 0.098, 0.102, 0], cv: 0.3, grav: -2.6, drag: 0.25, wind: 1, spin: [-0.25, 0.25], fadeIn: 0.1, turb: 0.9, glow: 0.05 }),
  ASH: preset({ ground: true, layer: LIT, cells: SMOKES, life: [12, 18], s0: [18, 30], grow: [3.6, 5.5], c0: [0.3, 0.13, 0.06, 0.85], c1: [0.07, 0.066, 0.068, 0], cv: 0.3, grav: -1.0, drag: 0.13, wind: 1, spin: [-0.12, 0.12], fadeIn: 0.06, turb: 3, glow: 0.12 }),
  FIREBALL: preset({ ground: true, layer: GLOW, cells: SMOKES, life: [0.5, 1.1], s0: [4, 8], grow: [1.5, 2.2], c0: [3.2, 1.4, 0.36, 0.9], c1: [0.5, 0.04, 0.008, 0], cv: 0.2, grav: -3, drag: 2.4, wind: 0.2, spin: [-0.8, 0.8], fadeIn: 0.05, turb: 1 }),
  SPARK: preset({ layer: GLOW, cell: C.STREAK, life: [0.5, 1.4], s0: [0.3, 0.55], grow: [0.5, 0.8], c0: [5.5, 3.8, 1.6, 1], c1: [3, 0.6, 0.1, 0], grav: 16, drag: 0.5, wind: 0.1, stretch: 0.05, rot: false, fadeIn: 0.02 }),
  TRAIL_FIRE: preset({ layer: GLOW, cell: C.BLOB, life: [0.45, 1.0], s0: [2.2, 3.6], grow: [0.3, 0.5], c0: [2.8, 1.1, 0.26, 0.9], c1: [0.9, 0.09, 0.02, 0], grav: 0, drag: 1.2, wind: 0.2, fadeIn: 0.03 }),
  TRAIL_SMOKE: preset({ ground: true, layer: LIT, cells: SMOKES, life: [2.5, 4.5], s0: [2, 3.4], grow: [2.4, 3.4], c0: [0.3, 0.14, 0.07, 0.5], c1: [0.09, 0.09, 0.09, 0], grav: -0.5, drag: 1, wind: 0.8, spin: [-0.4, 0.4], fadeIn: 0.05, turb: 0.5, glow: 0.14 }),
  SHIMMER: preset({ ground: true, layer: GLOW, cells: SMOKES, life: [1.2, 2.2], s0: [3, 5], grow: [1.5, 2.1], c0: [0.4, 0.13, 0.03, 0.3], c1: [0.2, 0.05, 0.01, 0], grav: -4.5, drag: 0.5, wind: 0.4, spin: [-0.5, 0.5], fadeIn: 0.3, turb: 1.2 }),
  // ── earth ──
  DUST: preset({ ground: true, layer: LIT, cells: SMOKES, life: [2.5, 5], s0: [2, 4], grow: [2.4, 3.8], c0: [0.42, 0.34, 0.24, 0.55], c1: [0.5, 0.43, 0.33, 0], cv: 0.25, grav: 0.3, drag: 1.3, wind: 0.6, spin: [-0.4, 0.4], fadeIn: 0.08, turb: 0.4, glow: 0 }),
  DUST_BIG: preset({ ground: true, layer: LIT, cells: SMOKES, life: [7, 12], s0: [10, 18], grow: [2.6, 3.8], c0: [0.4, 0.31, 0.22, 0.7], c1: [0.46, 0.4, 0.33, 0], cv: 0.25, grav: -0.3, drag: 0.5, wind: 0.8, spin: [-0.15, 0.15], fadeIn: 0.06, turb: 1.5, glow: 0 }),
  CHUNK: preset({ layer: LIT, cell: C.CHUNK, life: [1.4, 2.8], s0: [0.5, 1.2], grow: [1, 1], c0: [0.24, 0.21, 0.18, 1], c1: [0.24, 0.21, 0.18, 1], cv: 0.4, grav: 22, drag: 0.12, wind: 0, spin: [-7, 7], fadeIn: 0.02, glow: 0 }),
  CHUNK_HOT: preset({ layer: LIT, cell: C.CHUNK, life: [1.6, 3.2], s0: [0.8, 1.8], grow: [1, 1], c0: [5, 1.8, 0.35, 1], c1: [0.7, 0.09, 0.02, 1], grav: 22, drag: 0.1, wind: 0, spin: [-6, 6], fadeIn: 0.02, glow: 1 }),
  // ── water ──
  DROPLET: preset({ layer: LIT, cell: C.STREAK, life: [0.9, 1.9], s0: [0.3, 0.6], grow: [0.8, 1], c0: [0.8, 0.9, 0.95, 0.85], c1: [0.8, 0.9, 0.95, 0], grav: 15, drag: 0.4, wind: 0.3, stretch: 0.035, rot: false, fadeIn: 0.03, glow: 0.12 }),
  SPRAY: preset({ ground: true, layer: LIT, cells: SMOKES, life: [1.5, 3.2], s0: [2, 4], grow: [2, 3.2], c0: [0.86, 0.92, 0.94, 0.5], c1: [0.9, 0.95, 0.97, 0], grav: 2.2, drag: 1.5, wind: 0.5, spin: [-0.5, 0.5], fadeIn: 0.1, turb: 0.4, glow: 0.06 }),
  FOAM: preset({ ground: true, layer: LIT, cell: C.FOAM, life: [2.4, 4.5], s0: [4, 8], grow: [1.3, 1.9], c0: [0.92, 0.96, 0.96, 0.75], c1: [0.9, 0.95, 0.95, 0], grav: 0, drag: 3, wind: 0, spin: [-0.2, 0.2], fadeIn: 0.15, glow: 0.05 }),
  // ── light and spirit ──
  MOTE: preset({ layer: GLOW, cell: C.BLOB, life: [1.8, 3.6], s0: [0.4, 0.8], grow: [0.5, 0.9], c0: [2.0, 2.0, 2.0, 0.8], c1: [1, 1, 1, 0], grav: -0.8, drag: 0.8, wind: 0.2, fadeIn: 0.15, turb: 0.6 }),
  GLINT: preset({ layer: GLOW, cell: C.FLARE, life: [0.5, 1.3], s0: [0.9, 1.8], grow: [0.25, 0.5], c0: [2.4, 2.4, 2.4, 1], c1: [1.5, 1.5, 1.5, 0], grav: 0, drag: 2, wind: 0.1, spin: [-2, 2], fadeIn: 0.2 }),
  GLINT_FALL: preset({ layer: GLOW, cell: C.SPARK, life: [0.7, 1.4], s0: [0.3, 0.55], grow: [0.4, 0.7], c0: [3, 3, 3, 1], c1: [2, 2, 2, 0], grav: 7, drag: 0.8, wind: 0.2, fadeIn: 0.05, turb: 0.3 }),
  HAZE: preset({ ground: true, layer: GLOW, cells: SMOKES, life: [3, 5.5], s0: [7, 12], grow: [1.4, 2], c0: [0.5, 0.5, 0.5, 0.22], c1: [0.4, 0.4, 0.4, 0], grav: -0.3, drag: 1.5, wind: 0.2, spin: [-0.2, 0.2], fadeIn: 0.35, turb: 0.5 }),
  PETAL: preset({ layer: LIT, cell: C.PETAL, life: [3, 5.5], s0: [0.4, 0.7], grow: [1, 1], c0: [1.0, 0.5, 0.62, 1], c1: [1.0, 0.6, 0.7, 0.9], cv: 0.3, grav: 1.5, drag: 1.6, wind: 0.8, spin: [-3, 3], fadeIn: 0.1, turb: 1.3, glow: 0.35 }),
  CHAFF: preset({ layer: LIT, cell: C.CHAFF, life: [2.5, 4.6], s0: [0.45, 0.8], grow: [1, 1], c0: [1.2, 0.9, 0.32, 1], c1: [1.2, 0.9, 0.32, 0.9], cv: 0.25, grav: 0.7, drag: 1.2, wind: 0.8, spin: [-5, 5], fadeIn: 0.1, turb: 1.6, glow: 0.55 }),
  GLYPH: preset({ layer: GLOW, cells: [C.RUNE_A, C.RUNE_B, C.RUNE_C], life: [3, 5.2], s0: [1.3, 2.1], grow: [1, 1.3], c0: [1.2, 1.4, 2.0, 0.9], c1: [1.8, 1.4, 0.7, 0], grav: -0.7, drag: 1, wind: 0.2, rot: false, tilt: 0.35, spin: [-0.25, 0.25], fadeIn: 0.2, turb: 0.9 }),
  SOUL: preset({ layer: GLOW, cell: C.SOUL, life: [2.6, 4.6], s0: [2.2, 3.4], grow: [0.9, 1.2], c0: [0.9, 1.05, 1.5, 0.8], c1: [0.5, 0.6, 1.3, 0], grav: -0.5, drag: 0.3, wind: 0.2, stretch: 0.002, rot: false, fadeIn: 0.2, turb: 1.8 }),
  MIASMA: preset({ ground: true, layer: LIT, cells: SMOKES, life: [5, 9], s0: [7, 12], grow: [1.6, 2.3], c0: [0.34, 0.46, 0.1, 0.3], c1: [0.22, 0.32, 0.08, 0], cv: 0.3, grav: 0.05, drag: 2, wind: 0.15, spin: [-0.15, 0.15], fadeIn: 0.3, turb: 0.5, glow: 0.3 }),
  WISP: preset({ ground: true, layer: LIT, cells: SMOKES, life: [3, 5.2], s0: [1.2, 2.2], grow: [2, 3], c0: [0.2, 0.19, 0.23, 0.45], c1: [0.3, 0.29, 0.33, 0], grav: -1.3, drag: 0.8, wind: 0.5, spin: [-0.6, 0.6], fadeIn: 0.2, turb: 1.6, glow: 0.2 }),
  FLAKE: preset({ layer: LIT, cell: C.BLOB, life: [2, 4], s0: [0.22, 0.42], grow: [1, 1], c0: [0.5, 0.5, 0.52, 0.9], c1: [0.4, 0.4, 0.42, 0], grav: 2.2, drag: 1.5, wind: 0.6, fadeIn: 0.1, turb: 0.9, glow: 0.1 }),
  SHADOW: preset({ ground: true, layer: LIT, cells: SMOKES, life: [1.6, 3], s0: [5, 9], grow: [1.5, 2.2], c0: [0.02, 0.01, 0.03, 0.5], c1: [0.02, 0.01, 0.04, 0], grav: -0.4, drag: 1.5, wind: 0.2, spin: [-0.5, 0.5], fadeIn: 0.25, turb: 0.8, glow: 1 }),
  VIOLET_FLAME: preset({ ground: true, layer: GLOW, cell: C.FLAME, life: [0.6, 1.3], s0: [2.2, 3.8], grow: [1.1, 1.6], c0: [1.5, 0.5, 3.6, 0.9], c1: [0.35, 0.05, 1.3, 0], cv: 0.25, grav: -4.5, drag: 1.2, wind: 0.3, rot: false, tilt: 0.25, fadeIn: 0.14, turb: 0.3 }),
  RAINFALL: preset({ layer: LIT, cell: C.STREAK, life: [0.9, 1.5], s0: [0.35, 0.55], grow: [1, 1], c0: [0.7, 0.78, 0.86, 0.5], c1: [0.7, 0.78, 0.86, 0.4], grav: 6, drag: 0.02, wind: 0.6, stretch: 0.09, rot: false, fadeIn: 0.1, glow: 0.1 }),
};
