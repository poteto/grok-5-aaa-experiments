import { TEAMS } from '../../core/teams.js';

export const KNOBS = {
  sun: 0.4,
  sunSpec: 1.0,
  sky: 4.0,
  fill: 0.75,
  bounce: 2.0,
  shadowFloor: 0.0,
  shadeLift: 0.5,
  sunSoft: 0.035,
  ao: 0.9,
  contact: 1.0,
  refl: 1.0,
  reflMax: 0.45,
  lights: 1.0,
  lamp: 1.0,
  windows: 1.0,
  lens: 1.0,
  flash: 0.8,
  beam: 0.6,
  exposure: 1.05,
  rolloff: 1.0,
  albedo: 1.0,
  sat: 1.0,
  relief: 1.0,
  wet: 1.0,
  puddles: 1.0,
  salt: 1.0,
  algae: 1.0,
  rust: 1.0,
  streak: 1.0,
  moss: 1.0,
  lichen: 1.0,
  flow: 1.0,
  rain: 1.0,
  sway: 1.0,
  sprayLine: 20,
  debug: 0,
  rim: 1.0,
  volume: 1.25,
  gather: 1.0,
  tone: 1.0,
  warmth: 0.75,
  sheen: 1.0,
  windowSpread: 1.0,
  glow: 1.0,
  joints: 0.55,
  glaze: 1.0,
  bedding: 1.0,
  soak: 1.0,
  crevice: 1.0,
  rockForm: 1.0,
  grime: 0.85,
  rockTone: 0.35,
  stoneTone: 0.9,
  neutral: 0.0,
  rockDetail: 1.0,
  topSheen: 1.0,
  blockVar: 0.45,
  patina: 1.0,
  worksForm: 0.8,
  facets: 0.5,
};
Object.assign(KNOBS, TEAMS.materials.knobs || {}, TEAMS.lighting.knobs || {});
const names = Object.keys(KNOBS);
const DEF = { ...KNOBS };
for (let i = 0; names.length % 4; i++) {
  names.push('pad' + i);
  DEF['pad' + i] = 0;
}
export const U_FLOATS = names.length + 8 + 4 * 3 * 32;
export const MAXL = 32;
export const UNI = /* wgsl */ `
struct SU {
${names.map((n) => `  ${n}: f32,`).join('\n')}
  prev0: vec4f, misc: vec4f,
  L: array<vec4f, 96>,
};
@group(1) @binding(0) var<uniform> su: SU;
`;
export function packKnobs(out, look) {
  names.forEach((n, i) => (out[i] = look[n] ?? DEF[n]));
  return names.length;
}

export const ALB = [
  [0.11, 0.108, 0.105],
  [0.2, 0.195, 0.185],
  [0.23, 0.22, 0.21],
  [0.15, 0.15, 0.14],
  [0.09, 0.07, 0.06],
  [0.12, 0.12, 0.12],
  [0.12, 0.18, 0.16],
  [0.14, 0.12, 0.1],
  [0.08, 0.085, 0.095],
  [0.09, 0.1, 0.05],
  [0.1, 0.11, 0.06],
  [0.05, 0.05, 0.05],
  [0.3, 0.3, 0.3],
  [0.1, 0.1, 0.1],
  [0.15, 0.12, 0.09],
  [0.06, 0.06, 0.03],
];
