//
import * as G from '../../models/yard-geo.js';
import * as S_ from './surf.js';
import { radius, point, normalAt, HULL, TILE } from './profile.js';
export { G };
export const {
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  dist,
  lerp,
  lerp3,
  clamp,
  smooth,
  neg,
  box,
  cbox,
  rbox,
  rod,
  tube,
  beam,
  lathe,
  cyl,
  sphere,
  torus,
  quadN,
  poly,
  patch,
  extrude,
  filletPath,
  bezier,
  frameX,
  frameY,
  frameZ,
  basis,
  T,
  M,
  RX,
  RY,
  RZ,
  TAU,
  X,
  Y,
  Z,
} = G;
export const PI = Math.PI,
  D2R = PI / 180;
export const arr = (n, f) => Array.from({ length: n }, (_, i) => f(n > 1 ? i / (n - 1) : 0, i));
export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const h1 = (v) => {
  const h = Math.sin(v * 12.9898 + 4.1) * 43758.5453;
  return h - Math.floor(h);
};

const { SF } = S_;
export const FIN = {
  //
  hullSteel: SF(S_.STEEL, [0.66, 0.66, 0.67], 0.3, 1, { q: 0.22, v: 0, fin: 9 }),
  flapSheet: SF(S_.SHEET, [0.62, 0.62, 0.63], 0.26, 1, { p: 1.2, q: 1.6, v: 0, mode: 1, fin: 9 }),
  flapSheetF: SF(S_.SHEET, [0.62, 0.62, 0.63], 0.34, 0.85, { p: 0.7, q: 1.6, v: 0, mode: 2, fin: 9 }),
  flapEdge: SF(S_.SHEET, [0.55, 0.55, 0.56], 0.32, 1, { v: 0, fin: 9 }),
  ablative: SF(S_.PLAIN, [0.035, 0.033, 0.032], 0.8, 0, { mode: 1, fin: 3 }),
  sheet: SF(S_.SHEET, [0.62, 0.62, 0.63], 0.26, 1, { v: 0.02, fin: 9 }),
  hullTile: SF(S_.TILES, [0.022, 0.022, 0.024], 0.62, 0, { p: 0.25, v: 0, fin: 13 }),
  tile: SF(S_.TILES, [0.022, 0.022, 0.024], 0.62, 0, { p: 0.25, v: 0, mode: 1, fin: 13 }),
  tileRim: SF(S_.TILES, [0.022, 0.022, 0.024], 0.62, 0, { p: 0.25, v: 0, mode: 1, fin: 13 }),
  tileS: SF(S_.TILES, [0.022, 0.022, 0.024], 0.62, 0, { p: 0.16, v: 0, mode: 1, fin: 13 }),
  antenna: SF(S_.PLAIN, [0.03, 0.03, 0.033], 0.45, 0, { v: 0, fin: 3 }),
  tileEdge: SF(S_.PLAIN, [0.03, 0.03, 0.032], 0.7, 0, { fin: 3 }),
  //
  ss: SF(S_.PLAIN, [0.6, 0.6, 0.61], 0.3, 1, { fin: 9 }),
  ssD: SF(S_.PLAIN, [0.42, 0.42, 0.43], 0.4, 1, { fin: 10 }),
  alu: SF(S_.PLAIN, [0.75, 0.76, 0.78], 0.35, 1, { fin: 7 }),
  ti: SF(S_.PLAIN, [0.5, 0.48, 0.46], 0.4, 1, { fin: 7 }),
  gun: SF(S_.PLAIN, [0.2, 0.205, 0.215], 0.45, 0.9, { fin: 10 }),
  dark: SF(S_.PLAIN, [0.05, 0.05, 0.055], 0.6, 0.1, { fin: 3 }),
  void: SF(S_.PLAIN, [0.01, 0.01, 0.012], 0.9, 0, { v: 0, fin: 3 }),
  white: SF(S_.PLAIN, [0.62, 0.62, 0.6], 0.5, 0, { fin: 0 }),
  grey: SF(S_.PLAIN, [0.3, 0.305, 0.31], 0.55, 0, { fin: 1 }),
  gold: SF(S_.PLAIN, [0.62, 0.4, 0.16], 0.42, 0.6, { fin: 8 }), //
  yellow: SF(S_.PLAIN, [0.6, 0.4, 0.03], 0.5, 0, { fin: 2 }),
  red: SF(S_.PLAIN, [0.45, 0.04, 0.03], 0.5, 0, { fin: 2 }),
  orange: SF(S_.PLAIN, [0.6, 0.18, 0.03], 0.5, 0, { fin: 2 }),
  blue: SF(S_.PLAIN, [0.05, 0.12, 0.3], 0.5, 0, { fin: 1 }),
  rubber: SF(S_.PLAIN, [0.025, 0.025, 0.027], 0.75, 0, { fin: 3 }),
  pipe: SF(S_.PIPE, [0.68, 0.69, 0.71], 0.3, 1, { fin: 9 }),
  pipeW: SF(S_.PIPE, [0.55, 0.55, 0.53], 0.6, 0, { fin: 0 }),
  braid: SF(S_.PIPE, [0.55, 0.55, 0.56], 0.45, 1, { p: 0.012, fin: 9 }),
  copper: SF(S_.PIPE, [0.8, 0.48, 0.3], 0.35, 1, { fin: 11 }),
  hot: SF(S_.PIPE, [0.5, 0.48, 0.46], 0.4, 1, { q: 0.35, fin: 11 }),
  cable: SF(S_.PIPE, [0.04, 0.04, 0.045], 0.6, 0, { fin: 3 }),
  cableW: SF(S_.PIPE, [0.55, 0.54, 0.5], 0.7, 0, { fin: 4 }),
  cableO: SF(S_.PIPE, [0.6, 0.25, 0.04], 0.55, 0, { fin: 2 }),
  cableB: SF(S_.PIPE, [0.08, 0.18, 0.4], 0.55, 0, { fin: 1 }),
  foil: SF(S_.FOIL, [0.88, 0.6, 0.24], 0.35, 0.9, { fin: 5 }),
  silver: SF(S_.FOIL, [0.75, 0.76, 0.78], 0.33, 0.9, { fin: 6 }),
  cloth: SF(S_.CLOTH, [0.6, 0.59, 0.56], 0.85, 0, { fin: 4 }),
  clothQ: SF(S_.CLOTH, [0.6, 0.59, 0.56], 0.85, 0, { p: 0.3, fin: 4 }),
  clothD: SF(S_.CLOTH, [0.06, 0.06, 0.065], 0.85, 0, { p: 0.4, fin: 4 }),
  carbon: SF(S_.CARBON, [0.05, 0.05, 0.055], 0.4, 0.1, { p: 0.03, fin: 13 }),
  grille: SF(S_.GRILLE, [0.35, 0.35, 0.36], 0.5, 0.5, { p: 0.02 }),
  glass: SF(S_.GLASS, [0.01, 0.01, 0.01], 0.05, 0, { q: 0.16, v: 0, fin: 3 }),
  glassD: SF(S_.GLASS, [0.01, 0.01, 0.01], 0.05, 0, { q: 0.025, v: 0, fin: 3 }),
  port: SF(S_.GLASS, [0.01, 0.01, 0.01], 0.05, 0, { q: 0.3, v: 0, mode: 1, fin: 3 }),
  //
  bell: SF(S_.BELL, [0.2, 0.195, 0.19], 0.45, 0.8, { p: 0.2, q: 0.5, fin: 11 }),
  bellIn: SF(S_.BELL, [0.2, 0.17, 0.15], 0.6, 0.5, { p: 0.025, q: 0.8, mode: 1, fin: 11 }),
  bellV: SF(S_.BELL, [0.22, 0.21, 0.2], 0.5, 0.7, { p: 0.04, q: 0.7, fin: 11 }),
  head: SF(S_.PLAIN, [0.32, 0.31, 0.3], 0.45, 1, { q: 0.15, fin: 11 }),
  headD: SF(S_.PLAIN, [0.16, 0.16, 0.165], 0.5, 0.8, { fin: 10 }),
  skirtIn: SF(S_.PLAIN, [0.3, 0.3, 0.31], 0.5, 0.8, { fin: 10 }),
  shield: SF(S_.CLOTH, [0.08, 0.08, 0.085], 0.85, 0, { p: 0.5, fin: 4 }),
  //
  lamp: SF(S_.GLOW, [1, 0.95, 0.88], 0.5, 0, { q: 2.5, v: 0 }),
  lampW: SF(S_.GLOW, [1, 0.8, 0.6], 0.5, 0, { q: 1.6, v: 0 }),
  lampC: SF(S_.GLOW, [0.75, 0.88, 1], 0.5, 0, { q: 1.4, v: 0 }),
  ledDim: SF(S_.GLOW, [0.35, 0.8, 0.45], 0.5, 0, { q: 0.35, v: 0 }),
  ledG: SF(S_.GLOW, [0.2, 1, 0.35], 0.5, 0, { q: 1.2, v: 0 }),
  ledA: SF(S_.GLOW, [1, 0.55, 0.1], 0.5, 0, { q: 1.2, v: 0 }),
  ledR: SF(S_.GLOW, [1, 0.1, 0.05], 0.5, 0, { q: 1.2, v: 0 }),
  screen: SF(S_.SCREEN, [0.3, 0.65, 1], 0.2, 0, { q: 0.5, v: 0 }),
  screenA: SF(S_.SCREEN, [1, 0.7, 0.3], 0.2, 0, { q: 0.4, v: 0 }),
  //
  lining: SF(S_.PANEL, [0.62, 0.62, 0.6], 0.5, 0, { p: 0.6, fin: 0 }),
  pad: SF(S_.PANEL, [0.55, 0.54, 0.5], 0.85, 0, { p: 0.4, mode: 1, fin: 4 }),
  liningD: SF(S_.PANEL, [0.16, 0.165, 0.17], 0.5, 0, { p: 0.5, fin: 1 }),
  cream: SF(S_.PLAIN, [0.58, 0.56, 0.5], 0.55, 0, { fin: 0 }),
  slate: SF(S_.PLAIN, [0.2, 0.23, 0.27], 0.5, 0, { fin: 1 }),
  teal: SF(S_.PLAIN, [0.1, 0.25, 0.3], 0.5, 0, { fin: 1 }),
  hold: SF(S_.PLAIN, [0.12, 0.25, 0.5], 0.45, 0.2, { fin: 1 }), //
  seal: SF(S_.PLAIN, [0.6, 0.15, 0.04], 0.6, 0, { fin: 2 }),
  machined: SF(S_.PLAIN, [0.62, 0.63, 0.65], 0.38, 0.8, { fin: 7 }),
  anod: SF(S_.PLAIN, [0.5, 0.5, 0.52], 0.45, 0.3, { fin: 7 }),
  label: SF(S_.PLAIN, [0.7, 0.7, 0.68], 0.5, 0, { mode: 2, v: 0.1, fin: 0 }),
  labelY: SF(S_.PLAIN, [0.7, 0.5, 0.05], 0.5, 0, { mode: 2, fin: 2 }),
  hazard: SF(S_.PLAIN, [0.7, 0.5, 0.04], 0.5, 0, { mode: 3, fin: 2 }),
  umb: SF(S_.PIPE, [0.6, 0.6, 0.58], 0.7, 0, { p: 0.03, fin: 4 }),
  umbB: SF(S_.PIPE, [0.1, 0.2, 0.42], 0.6, 0, { p: 0.025, fin: 1 }),
  umbO: SF(S_.PIPE, [0.6, 0.28, 0.05], 0.6, 0, { p: 0.025, fin: 2 }),
  duct: SF(S_.PIPE, [0.55, 0.5, 0.4], 0.7, 0, { p: 0.05, fin: 4 }),
  web: SF(S_.CLOTH, [0.12, 0.14, 0.2], 0.85, 0, { fin: 4 }),
  webT: SF(S_.CLOTH, [0.4, 0.33, 0.22], 0.85, 0, { fin: 4 }),
  clothG: SF(S_.CLOTH, [0.3, 0.31, 0.32], 0.85, 0, { p: 0.12, fin: 4 }),
  quilt: SF(S_.CLOTH, [0.6, 0.58, 0.53], 0.85, 0, { p: 0.1, fin: 4 }),
  gauge: SF(S_.PLAIN, [0.75, 0.75, 0.72], 0.3, 0, { fin: 0 }),
  green: SF(S_.PLAIN, [0.08, 0.3, 0.12], 0.5, 0, { fin: 1 }),
  //
  coverS: SF(S_.PLAIN, [0.2, 0.205, 0.215], 0.5, 0.55, { v: 0.04, fin: 10 }),
  coverT: SF(S_.PLAIN, [0.16, 0.158, 0.155], 0.55, 0.45, { v: 0.04, fin: 10 }),
  landS: SF(S_.PLAIN, [0.34, 0.345, 0.355], 0.42, 0.8, { v: 0, fin: 10 }),
  edgeS: SF(S_.PLAIN, [0.62, 0.62, 0.63], 0.28, 1, { v: 0, fin: 7 }),
  ink: SF(S_.PLAIN, [0.02, 0.02, 0.022], 0.6, 0, { v: 0, w: 0, fin: 3 }),
  inkL: SF(S_.PLAIN, [0.55, 0.55, 0.52], 0.6, 0, { v: 0, w: 0, fin: 0 }),
  tag: SF(S_.PLAIN, [0.6, 0.6, 0.58], 0.5, 0, { v: 0, w: 0, fin: 0 }),
  tagD: SF(S_.PLAIN, [0.45, 0.45, 0.43], 0.55, 0, { v: 0, w: 0, fin: 0 }),
  wire: SF(S_.PLAIN, [0.55, 0.55, 0.57], 0.45, 0.8, { fin: 9 }),
  goldD: SF(S_.PLAIN, [0.5, 0.31, 0.12], 0.4, 0.7, { fin: 8 }),
  pocket: SF(S_.PLAIN, [0.2, 0.205, 0.215], 0.5, 0.7, { fin: 10 }),
  uCloth: SF(S_.CLOTH, [0.7, 0.68, 0.63], 0.8, 0, { p: 0.5, fin: 4 }),
  uPad: SF(S_.CLOTH, [0.3, 0.33, 0.38], 0.8, 0, { p: 0.15, fin: 4 }),
  uPlate: SF(S_.PLAIN, [0.56, 0.57, 0.6], 0.4, 0.8, { fin: 7 }),
  uBand: SF(S_.CLOTH, [0.16, 0.17, 0.2], 0.85, 0, { fin: 4 }),
  uTrim: SF(S_.CLOTH, [0.42, 0.39, 0.33], 0.85, 0, { fin: 4 }),
  uWeb: SF(S_.CLOTH, [0.36, 0.27, 0.15], 0.85, 0, { fin: 4 }),
  uGrip: SF(S_.PLAIN, [0.7, 0.2, 0.02], 0.7, 0, { fin: 2 }),
  primer: SF(S_.PLAIN, [0.2, 0.21, 0.2], 0.55, 0.1, { fin: 1 }),
  //
  mill: SF(S_.HARD, [0.6, 0.61, 0.63], 0.4, 0.85, { mode: 0, w: 0.5, fin: 7 }),
  millD: SF(S_.HARD, [0.3, 0.31, 0.33], 0.42, 0.8, { mode: 0, w: 0.5, fin: 10 }),
  millK: SF(S_.HARD, [0.13, 0.135, 0.145], 0.45, 0.7, { mode: 0, w: 0.6, fin: 10 }),
  millT: SF(S_.HARD, [0.5, 0.47, 0.43], 0.36, 0.9, { mode: 0, w: 0.4, p: 0.02, fin: 7 }),
  millG: SF(S_.HARD, [0.62, 0.42, 0.17], 0.4, 0.7, { mode: 0, w: 0.6, fin: 8 }),
  millB: SF(S_.HARD, [0.2, 0.32, 0.5], 0.42, 0.5, { mode: 0, w: 0.5, fin: 7 }),
  bright: SF(S_.HARD, [0.78, 0.78, 0.8], 0.28, 1, { mode: 0, w: 0.3, p: 0.015, fin: 9 }),
  brass: SF(S_.HARD, [0.7, 0.55, 0.3], 0.35, 1, { mode: 0, w: 0.3, p: 0.015, fin: 8 }),
  pntW: SF(S_.HARD, [0.66, 0.66, 0.64], 0.5, 0, { mode: 1, w: 0.4, fin: 0 }),
  pntC: SF(S_.HARD, [0.6, 0.58, 0.52], 0.55, 0, { mode: 1, w: 0.4, fin: 0 }),
  pntG: SF(S_.HARD, [0.34, 0.35, 0.36], 0.55, 0, { mode: 1, w: 0.5, q: 1, fin: 1 }),
  pntD: SF(S_.HARD, [0.17, 0.175, 0.18], 0.55, 0, { mode: 1, w: 0.5, q: 1, fin: 1 }),
  pntP: SF(S_.HARD, [0.3, 0.3, 0.22], 0.55, 0, { mode: 1, w: 0.4, q: 1, fin: 1 }), //
  pntY: SF(S_.HARD, [0.55, 0.45, 0.12], 0.55, 0, { mode: 1, w: 0.4, q: 1, fin: 2 }),
  pntB: SF(S_.HARD, [0.22, 0.33, 0.48], 0.5, 0, { mode: 1, w: 0.4, fin: 1 }),
  pntR: SF(S_.HARD, [0.42, 0.06, 0.04], 0.5, 0, { mode: 1, w: 0.4, fin: 2 }),
  fabW: SF(S_.HARD, [0.72, 0.71, 0.68], 0.85, 0, { mode: 2, w: 0.4, fin: 4 }),
  fabC: SF(S_.HARD, [0.58, 0.55, 0.47], 0.85, 0, { mode: 2, w: 0.4, fin: 4 }),
  fabG: SF(S_.HARD, [0.32, 0.33, 0.34], 0.85, 0, { mode: 2, w: 0.3, fin: 4 }),
  fabN: SF(S_.HARD, [0.06, 0.1, 0.26], 0.85, 0, { mode: 2, w: 0.3, fin: 4 }),
  fabK: SF(S_.HARD, [0.05, 0.05, 0.055], 0.85, 0, { mode: 2, w: 0.2, fin: 4 }),
  webC: SF(S_.HARD, [0.55, 0.5, 0.38], 0.85, 0, { mode: 2, p: 0.006, w: 0.3, fin: 4 }),
  webK: SF(S_.HARD, [0.5, 0.4, 0.22], 0.85, 0, { mode: 2, p: 0.006, w: 0.3, fin: 4 }),
  webG: SF(S_.HARD, [0.2, 0.21, 0.22], 0.85, 0, { mode: 2, p: 0.006, fin: 4 }),
  webR: SF(S_.HARD, [0.45, 0.08, 0.05], 0.85, 0, { mode: 2, p: 0.006, fin: 4 }),
  qltW: SF(S_.HARD, [0.72, 0.7, 0.65], 0.85, 0, { mode: 3, p: 0.09, fin: 4 }),
  qltG: SF(S_.HARD, [0.4, 0.4, 0.39], 0.85, 0, { mode: 3, p: 0.09, fin: 4 }),
  qltK: SF(S_.HARD, [0.1, 0.1, 0.105], 0.8, 0, { mode: 3, p: 0.08, fin: 4 }),
  dial: SF(S_.DIAL, [0.78, 0.78, 0.75], 0.3, 0, { mode: 0, p: 0.04, v: 0, w: 0, fin: 0 }),
  card: SF(S_.DIAL, [0.72, 0.72, 0.69], 0.45, 0, { mode: 1, p: 0.06, v: 0.05, w: 0, fin: 0 }),
  cardY: SF(S_.DIAL, [0.7, 0.55, 0.12], 0.45, 0, { mode: 1, p: 0.06, v: 0.05, w: 0, fin: 2 }),
  velcro: SF(S_.DIAL, [0.5, 0.49, 0.45], 0.95, 0, { mode: 2, v: 0, w: 0, fin: 4 }),
  perf: SF(S_.DIAL, [0.5, 0.5, 0.52], 0.45, 0.6, { mode: 3, p: 0.012, v: 0, w: 0, fin: 7 }),
  ductR: SF(S_.PIPE, [0.55, 0.17, 0.06], 0.6, 0, { p: 0.03, fin: 2 }),
  millW: SF(S_.HARD, [0.55, 0.56, 0.58], 0.46, 0.6, { mode: 0, w: 0.6, p: 0.04, fin: 7 }),
  millS: SF(S_.HARD, [0.42, 0.43, 0.45], 0.45, 0.7, { mode: 0, w: 0.6, fin: 10 }),
  hazF: SF(S_.PLAIN, [0.62, 0.45, 0.05], 0.5, 0, { mode: 3, v: 0, q: -1, fin: 2 }),
  wall: SF(S_.PANEL, [0.6, 0.61, 0.615], 0.55, 0, { mode: 2, p: 0.65, q: 0.5, w: 0, v: 0, fin: 0 }),
  wallF: SF(S_.PANEL, [0.66, 0.665, 0.67], 0.5, 0, { mode: 3, w: 0, fin: 0 }),
  primeY: SF(S_.HARD, [0.5, 0.46, 0.1], 0.55, 0, { mode: 1, w: 0.3, fin: 2 }),
  kapton: SF(S_.PLAIN, [0.6, 0.38, 0.08], 0.35, 0.2, { fin: 5 }),
};

//
export let SKIN = null;
export const useSkin = (s) => {
  SKIN = s;
};
//
export const FRAME = {
  axis: [1, 0, 0],
  origin: [HULL.x0, 0, 0],
  radius: HULL.r,
  length: HULL.x1 - HULL.x0,
  belly: [0, -1, 0],
};
export let FX = true;
export const useFx = (on) => {
  FX = on;
};
function fxTag(region, of, fin) {
  const f = FIN[fin],
    hull = region.startsWith('hull');
  if (f.k === S_.TILES)
    return {
      skin: 'tiles',
      fx: {
        family: 'tiles',
        kind: hull ? 'hull' : 'flap',
        ...FRAME,
        size: fin === 'tileRim' ? 0.15 : f.p || TILE.size,
        wear: 0.15,
      },
    };
  if (f.k === S_.STEEL || f.k === S_.SHEET)
    return {
      skin: 'steel',
      fx: hull
        ? { family: 'steel', kind: 'hull', ...FRAME, ring: HULL.ring, tint: 0.6 }
        : { family: 'steel', kind: 'flap', ...FRAME, tint: 0.5 },
    };
  return { skin: region.endsWith('Tile') ? 'tiles' : 'steel', fx: false };
}

export function assignSkin(p, o) {
  const keep = {
    id: p.id,
    start: p.start,
    count: p.count,
    bounds: p.bounds,
    shipSkin: p.shipSkin,
    shipSkinOf: p.shipSkinOf,
    skin: o.skin ?? p.skin,
  };
  if (!o.user) {
    delete p.user;
    delete p.extra;
    delete p.fxSurface;
    p.flags = 8;
  }
  Object.assign(p, o, keep);
}
export class Kit {
  constructor(seed = 1, lod = 0) {
    this.b = new Map();
    this.xf = G.sharedXf();
    this.r = rng(seed);
    this.root = new G.Geo(4).joinXf(this.xf);
    this.lod = lod;
    this.fill = 0;
    this.ao = 1;
    this.tags = {};
  }
  get near() {
    return !this.lod;
  }
  n(a, b = Math.max(4, Math.round(a / 2))) {
    return this.lod ? b : a;
  }
  g(m) {
    if (this.remap) m = this.remap[m] || m;
    let key = this.fill && FIN[m] && FIN[m].k !== S_.GLOW && FIN[m].k !== S_.SCREEN ? m + '#' + this.fill : m;
    if (this.zone) key = (key.includes('#') ? key : key + '#') + '#' + this.zone;
    let g = this.b.get(key);
    if (!g) {
      if (!FIN[m] && !this.tags[m]) throw new Error('ship: no finish ' + m);
      g = new G.Geo(512).joinXf(this.xf);
      this.b.set(key, g);
    }
    g.rand = this.r() * 0.999;
    g.ao = this.ao;
    return g;
  }
  //
  skin(region, of, fin) {
    const key = `${fin}@${region}@${of}`;
    this.tags[key] = { region, of, fin };
    let g = this.b.get(key);
    if (!g) {
      g = new G.Geo(2048).joinXf(this.xf);
      this.b.set(key, g);
    }
    g.rand = 0.37;
    g.ao = this.ao;
    return g;
  }
  at(m, fn) {
    this.root.with(m, fn);
  }
  build(name) {
    const L = [...this.b].filter(
      ([k, g]) => g.ni && !(this.tags[k] && SKIN?.omit?.(this.tags[k].region, { of: this.tags[k].of, model: name })),
    );
    let nv = 0,
      ni = 0;
    for (const [, g] of L) {
      nv += g.nv;
      ni += g.ni;
    }
    const Me = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv),
      ao: new Float32Array(nv),
      partIds: new Uint32Array(nv),
      indices: new Uint32Array(ni),
    };
    const parts = [],
      mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    let vo = 0,
      io = 0;
    L.forEach(([k, g], id) => {
      const V = g.v,
        a = [1e9, 1e9, 1e9],
        b = [-1e9, -1e9, -1e9];
      for (let i = 0; i < g.nv; i++) {
        const s = i * G.VS,
          d = vo + i;
        for (let c = 0; c < 3; c++) {
          const q = V[s + c];
          Me.positions[d * 3 + c] = q;
          Me.normals[d * 3 + c] = V[s + 3 + c];
          if (q < a[c]) a[c] = q;
          if (q > b[c]) b[c] = q;
        }
        Me.uvs[d * 2] = V[s + 6];
        Me.uvs[d * 2 + 1] = V[s + 7];
        Me.ao[d] = V[s + 12];
        Me.edges[d] = V[s + 14];
        Me.partIds[d] = id;
      }
      for (let c = 0; c < 3; c++) {
        mn[c] = Math.min(mn[c], a[c]);
        mx[c] = Math.max(mx[c], b[c]);
      }
      for (let i = 0; i < g.ni; i++) Me.indices[io + i] = g.i[i] + vo;
      const tag = this.tags[k],
        [fn, fill, zone] = tag ? [tag.fin, 0] : k.split('#');
      const f = fill ? { ...FIN[fn], fill: +fill } : FIN[fn];
      const p = {
        id,
        name: 'ss-' + k,
        group: 'root',
        ...S_.nativeOf(f),
        emit: [0, 0, 0],
        role: null,
        tint: [1, 1, 1],
        age: 0.3,
        contact: 0,
        seed: h1(id + 3.3),
        flags: 2,
        extent: [0, 0],
        start: io,
        count: g.ni,
        bounds: { min: a, max: b },
        mass: 1,
        ...S_.pack(f),
        fxSurface: false,
      };
      if (!tag && !fill && FX && (fn === 'ss' || fn === 'sheet'))
        p.fxSurface = { family: 'steel', kind: fn === 'ss' ? 'fitting' : 'flap', ...FRAME };
      if (zone) p.shipZone = zone;
      if (tag) {
        p.shipSkin = tag.region;
        p.shipSkinOf = tag.of;
        const t = fxTag(tag.region, tag.of, tag.fin);
        p.skin = t.skin;
        if (FX) p.fxSurface = t.fx;
        const o = SKIN?.material?.(tag.region, { of: tag.of, model: name, part: p });
        if (o) assignSkin(p, o);
      }
      parts.push(p);
      vo += g.nv;
      io += g.ni;
    });
    return {
      name,
      lod: 0,
      bounds: { min: mn, max: mx },
      triangles: ni / 3,
      mass: 1,
      mesh: Me,
      parts,
      joints: [],
      sockets: [],
      zones: [],
      lights: [],
      bodies: [],
      views: [],
      meta: {},
    };
  }
}

//
export const rad = (a) => [0, Math.cos(a), Math.sin(a)];
export const tan = (a) => [0, -Math.sin(a), Math.cos(a)];
export const P = (x, r, a) => [x, r * Math.cos(a), r * Math.sin(a)];
export const on = (x, r, a) => basis(X, rad(a), tan(a), P(x, r, a));
//
export function onHull(x, th, h = 0) {
  const n = normalAt(x, th),
    t = tan(th * D2R),
    f = cross(n, t);
  return basis(f, n, t, point(x, th, h));
}
export const AX = (x = 0, y = 0, z = 0) => basis(Y, X, [0, 0, -1], [x, y, z]);
export function rev(g, prof, seg = 32, o = {}) {
  return g.with(AX(), () => lathe(g, prof, seg, o));
}
export function revAt(g, c, dir, prof, seg = 16, o = {}) {
  return g.with(frameY(dir, c, Math.abs(dir[0]) < 0.9 ? X : Y), () => lathe(g, prof, seg, o));
}
export function drum(g, r, x0, x1, seg = 24, o = {}) {
  return g.with(AX(), () => cyl(g, r, x0, x1, seg, o));
}
export function ring(g, x, r0, r1, w, seg = 32, ch = 0) {
  const h = w / 2;
  return rev(
    g,
    ch
      ? [
          [r0, x - h],
          [r1 - ch, x - h],
          [r1, x - h + ch],
          [r1, x + h - ch],
          [r1 - ch, x + h],
          [r0, x + h],
        ]
      : [
          [r0, x - h],
          [r1, x - h],
          [r1, x + h],
          [r0, x + h],
        ],
    seg,
    { crease: 0.3 },
  );
}
export const hoop = (g, x, R, r, seg = 32, sides = 6) => g.with(AX(x), () => torus(g, R, r, seg, sides));
export const solid = (g, prof, seg = 32, o = {}) => rev(g, [...prof, prof[0]], seg, { crease: 0.45, ...o });
export function domeProf(x, r, h, dir, n = 8) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = ((i / n) * PI) / 2;
    o.push([Math.max(0, r * Math.cos(t)), x + dir * h * Math.sin(t)]);
  }
  o[n][0] = 0;
  return dir < 0 ? o.reverse() : o;
}
const upFor = (d) => (Math.abs(norm(d)[1]) > 0.95 ? X : Y);
export const bar = (g, a, b, w, h = w, up) => beam(g, a, b, w, h, 0, up || upFor(sub(b, a)), true);
export const pipe = (g, pts, r, sides = 8, bend = r * 3) => tube(g, filletPath(pts, bend, 3), r, sides);
export const collar = (g, c, d, r, w, sides = 10) => rod(g, madd(c, d, -w / 2), madd(c, d, w / 2), r, sides, true);
export const cb = (K, m, sx, sy, sz, c, ch) =>
  K.lod ? box(K.g(m), sx, sy, sz, c) : cbox(K.g(m), sx, sy, sz, ch ?? Math.min(0.02, Math.min(sx, sy, sz) * 0.15), c);
export const hose = (g, a, da, b, db, r, bow = 0.4, sides = 6, n = 8) => {
  const L = dist(a, b) * bow;
  return tube(g, bezier(a, madd(a, da, L), madd(b, db, L), b, n), r, sides);
};
export function plate(g, pts, o, U, V, t) {
  const Wd = norm(cross(U, V)),
    x = norm(cross(V, Wd));
  return extrude(g, dot(x, U) < 0 ? pts.map((p) => [-p[0], p[1]]) : pts, madd(o, Wd, -t / 2), madd(o, Wd, t / 2), {
    up: V,
    smoothAng: 0.4,
  });
}
export function ram(K, a, b, r, body = 'gun', shaft = 'alu') {
  const sd = K.n(10, 6);
  rod(K.g(body), lerp3(a, b, 0.03), lerp3(a, b, 0.6), r, sd, true);
  rod(K.g(shaft), lerp3(a, b, 0.6), lerp3(a, b, 0.97), r * 0.55, sd);
  for (const q of [a, b]) sphere(K.g('ssD'), r * 1.1, 8, 4, q);
}
export function bottle(K, r, L, m = 'carbon', strap = 'alu') {
  const sd = K.n(16, 8),
    h = Math.min(r, L / 2);
  rev(K.g(m), [...domeProf(-L / 2 + h, r, h, -1, 5), ...domeProf(L / 2 - h, r, h, 1, 5)], sd, { crease: 1.2 });
  if (L > r * 2.5)
    for (const s of [-0.25, 0.25]) drum(K.g(strap), r * 1.04, s * L - 0.02, s * L + 0.02, sd, { caps: false });
  drum(K.g('ti'), r * 0.22, L / 2 - 0.03, L / 2 + r * 0.4, 8);
}
//
export function quad01(g, a, b, c, d, n) {
  const t = norm(sub(b, a)),
    i = g.nv;
  [
    [a, 0, 0],
    [b, 1, 0],
    [c, 1, 1],
    [d, 0, 1],
  ].forEach(([p, u, v]) => g.vert(...p, ...n, u, v, ...t));
  g.quad(i, i + 1, i + 2, i + 3);
}
//
export function sweep(g, path, side, w, d, { ch = 0.2, caps = true, sec } = {}) {
  const n = path.length,
    D = typeof d === 'function' ? d : () => d,
    Wd = typeof w === 'function' ? w : () => w;
  const S0 =
    sec ||
    ((hw, hd) => {
      const c = Math.min(hw, hd) * ch * 2;
      return ch
        ? [
            [hw, -hd + c],
            [hw, hd - c],
            [hw - c, hd],
            [-hw + c, hd],
            [-hw, hd - c],
            [-hw, -hd + c],
            [-hw + c, -hd],
            [hw - c, -hd],
          ]
        : [
            [hw, -hd],
            [hw, hd],
            [-hw, hd],
            [-hw, -hd],
          ];
    });
  const F = path.map((p, i) => {
    const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    const sd = typeof side === 'function' ? side(i / (n - 1)) : side;
    return { t, s: sd, u: norm(cross(sd, t)) };
  });
  const acc = [0];
  for (let i = 1; i < n; i++) acc.push(acc[i - 1] + dist(path[i - 1], path[i]));
  const S = path.map((p, i) => S0(Wd(i / (n - 1)) / 2, D(i / (n - 1)) / 2)),
    m = S[0].length;
  const at = (i, q) => madd(madd(path[i], F[i].s, q[0]), F[i].u, q[1]);
  for (let e = 0; e < m; e++) {
    const b = g.nv,
      e2 = (e + 1) % m;
    for (let i = 0; i < n; i++) {
      const A = S[i][e],
        B = S[i][e2],
        nx = B[1] - A[1],
        ny = -(B[0] - A[0]),
        l = Math.hypot(nx, ny) || 1;
      const N = add(mul(F[i].s, nx / l), mul(F[i].u, ny / l));
      g.vert(...at(i, A), ...N, acc[i], 0, ...F[i].t);
      g.vert(...at(i, B), ...N, acc[i], l, ...F[i].t);
    }
    for (let i = 0; i < n - 1; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  }
  if (caps) {
    poly(
      g,
      S[0].map((q) => at(0, q)),
      neg(F[0].t),
    );
    poly(
      g,
      S[n - 1].map((q) => at(n - 1, q)),
      F[n - 1].t,
    );
  }
}

//
export function loft(g, nu, nv, fn, out, o = {}) {
  const Q = [];
  for (let j = 0; j <= nv; j++) {
    const r = [];
    for (let i = 0; i <= nu; i++) r.push(fn(i, j));
    Q.push(r);
  }
  const b = g.nv;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = Q[j][i];
      let du = sub(Q[j][Math.min(nu, i + 1)], Q[j][Math.max(0, i - 1)]),
        dv = sub(Q[Math.min(nv, j + 1)][i], Q[Math.max(0, j - 1)][i]);
      if (o.wrapU && (i === 0 || i === nu)) du = sub(Q[j][1], Q[j][nu - 1]);
      let n = cross(du, dv);
      const h = out(p, i, j);
      if (len(n) < 1e-10) n = h;
      n = norm(n);
      if (dot(n, h) < 0) n = neg(n);
      const t = len(du) > 1e-9 ? norm(du) : G.perp(n);
      g.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[3] ?? 0, p[4] ?? 0, t[0], t[1], t[2], 1, -1, p[5] ?? -1);
    }
  const W = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (o.skip?.(i, j)) continue;
      const a = b + j * W + i;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
  return Q;
}
//
export function spline(P, n = 6) {
  const o = [],
    m = P.length;
  for (let i = 0; i < m - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(m - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1, 2].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  o.push(P[m - 1]);
  return o;
}
