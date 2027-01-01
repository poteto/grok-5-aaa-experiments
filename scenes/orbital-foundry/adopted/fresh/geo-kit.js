//
import * as G from '../../models/yard-geo.js';
import { hullAt } from '../../models/yard-span.js';
import {
  F,
  pack,
  PAINT,
  CLOTH,
  FOIL,
  BARE,
  PLATE,
  GRATE,
  RAD,
  TILE,
  HAZ,
  WEB,
  TUBE,
  SKIN,
  LAND,
  SHEEN,
} from './geo-surf.js';
export { G, hullAt };
const {
  Geo,
  VS,
  sharedXf,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  lerp,
  lerp3,
  clamp,
  dist,
  quadN,
  patch,
  box,
  cbox,
  rod,
  tube,
  beam,
  lathe,
  cyl,
  frameY,
  frameX,
  filletPath,
  TAU,
  X,
  Y,
  Z,
} = G;
export const R = 30; //

//
const N = (finish, finishId, tint, zone = 'plain', layoutScale = 1.6) => ({
  nat: {
    finish,
    finishId,
    tint: typeof tint === 'number' ? [tint, tint, tint] : tint,
    zone,
    layoutScale,
    flags: 8,
    age: 0.42,
    contact: 0.05,
  },
});
export const MATS = {
  nCloth: N('mli-cloth', 4, [0.85, 0.82, 0.78], 'insulated', 1.8),
  nClothG: N('mli-cloth', 4, [0.62, 0.62, 0.62], 'insulated', 2.2),
  nGold: N('mli-gold', 5, [0.95, 0.8, 0.55], 'plain', 2.0),
  nSilver: N('mli-silver', 6, [0.8, 0.78, 0.74], 'plain', 2.4),
  nBlanket: N('mli-cloth', 4, [0.74, 0.72, 0.68], 'insulated', 1.8),
  nBlanketG: N('mli-cloth', 4, [0.6, 0.6, 0.6], 'insulated', 2.0),
  //
  frame: F(PAINT, [0.13, 0.135, 0.14], 0.6, 0.1, { v: 0.06 }),
  frameL: F(BARE, [0.3, 0.31, 0.32], 0.5, 0.9, { v: 0.06 }),
  frameD: F(BARE, [0.2, 0.205, 0.21], 0.55, 0.9, { v: 0.04 }),
  nClothI: N('mli-cloth', 4, [1.15, 1.12, 1.07], 'insulated', 2.2),
  nGoldI: N('mli-gold', 5, [1.15, 0.97, 0.66], 'plain', 2.4),
  collarM: F(PAINT, [0.12, 0.123, 0.13], 0.6, 0.4, { v: 0.05 }),
  rib: F(PAINT, [0.2, 0.205, 0.21], 0.55, 0.3, { v: 0.05 }),
  ribW: F(PAINT, [0.13, 0.133, 0.14], 0.6, 0.2, { v: 0.05 }),
  web: F(WEB, [0.17, 0.175, 0.18], 0.6, 0.2, { p: 2.2, q: 1.5 }),
  webD: F(WEB, [0.16, 0.165, 0.17], 0.6, 0.2, { p: 3.4, q: 3.0 }),
  primerF: F(PAINT, [0.15, 0.155, 0.1], 0.65, 0, { v: 0.06 }),
  dark: F(PAINT, [0.07, 0.072, 0.078], 0.6, 0.2, { v: 0.1 }),
  core: F(PAINT, [0.13, 0.125, 0.12], 0.75, 0, { v: 0.05 }),
  bed: F(PAINT, [0.05, 0.05, 0.055], 0.8, 0, { v: 0 }),
  seamB: F(PAINT, [0.13, 0.13, 0.13], 0.8, 0, { v: 0 }),
  gun: F(BARE, [0.3, 0.31, 0.33], 0.42, 0.9, { v: 0.08 }),
  steel: F(BARE, [0.45, 0.46, 0.48], 0.4, 0.9, { v: 0.08 }),
  alloy: F(BARE, [0.66, 0.67, 0.69], 0.36, 0.9, { v: 0.06 }),
  bright: F(TUBE, [0.8, 0.8, 0.82], 0.28, 1, { v: 0.04 }),
  pipe: F(TUBE, [0.6, 0.6, 0.62], 0.34, 0.95, { v: 0.08, p: 6 }),
  pipeW: F(PAINT, [0.3, 0.295, 0.28], 0.6, 0, { v: 0.06 }),
  copper: F(TUBE, [0.75, 0.45, 0.3], 0.36, 1, { v: 0.08 }),
  brass: F(BARE, [0.8, 0.6, 0.3], 0.34, 1),
  hotm: F(TUBE, [0.3, 0.3, 0.31], 0.48, 0.9, { q: 0.08 }),
  //
  cloth: F(CLOTH, [0.42, 0.405, 0.375], 0.85, 0, { v: 0.04, p: 1.6 }),
  clothT: F(CLOTH, [0.5, 0.48, 0.44], 0.85, 0, { v: 0.04, p: 1.5 }),
  clothB: F(CLOTH, [0.34, 0.33, 0.3], 0.85, 0, { v: 0.05, p: 1.3 }),
  clothD: F(CLOTH, [0.07, 0.07, 0.075], 0.85, 0, { v: 0.1, p: 1.5 }),
  gold: F(FOIL, [0.9, 0.58, 0.2], 0.42, 0.75, { v: 0.05, p: 3.4 }),
  silver: F(FOIL, [0.7, 0.71, 0.73], 0.42, 0.75, { v: 0.05, p: 3.0 }),
  cable: F(PAINT, [0.04, 0.04, 0.045], 0.6, 0, { v: 0.1 }),
  cableO: F(PAINT, [0.5, 0.2, 0.04], 0.55, 0, { v: 0.1 }),
  strap: F(PAINT, [0.12, 0.11, 0.1], 0.7, 0),
  //
  skin: F(SKIN, [0.25, 0.25, 0.248], 0.72, 0, { v: 0.035, w: 0.3, p: 2.6, q: 0.8 }),
  skinW: F(SKIN, [0.3, 0.297, 0.285], 0.72, 0, { v: 0.03, w: 0.25, p: 2.6, q: 0.7 }),
  skinG: F(SKIN, [0.17, 0.175, 0.185], 0.72, 0, { v: 0.04, w: 0.35, p: 2.6, q: 0.8 }),
  primer: F(SKIN, [0.2, 0.205, 0.15], 0.68, 0, { v: 0.04, w: 0.55, p: 2.4, q: 1.2 }),
  primerG: F(SKIN, [0.21, 0.215, 0.22], 0.75, 0, { v: 0.04, w: 0.55, p: 2.4, q: 1.2 }),
  primerR: F(SKIN, [0.17, 0.09, 0.07], 0.68, 0, { v: 0.04, w: 0.5, p: 2.4, q: 1.2 }),
  bare: F(SKIN, [0.26, 0.265, 0.275], 0.6, 0.7, { v: 0.05, w: 0.5, p: 2.4, q: 1.2 }),
  sheen: F(SHEEN, [0.5, 0.52, 0.55], 0.36, 1.0, { v: 0.06 }),
  sheenW: F(SHEEN, [0.48, 0.45, 0.41], 0.4, 1.0, { v: 0.06 }),
  foilG: F(FOIL, [0.85, 0.55, 0.2], 0.4, 0.8, { v: 0.05, p: 3.6, s: 1.6 }),
  land: F(LAND, [0.34, 0.34, 0.35], 0.45, 0.85, { v: 0.03, p: 0.45 }),
  landD: F(PAINT, [0.12, 0.122, 0.128], 0.6, 0, { v: 0.03 }),
  shield: F(BARE, [0.2, 0.2, 0.205], 0.55, 0.85, { v: 0.06, s: 1.0 }),
  shieldR: F(BARE, [0.24, 0.24, 0.245], 0.5, 0.9, { v: 0.08 }),
  shieldB: F(BARE, [0.17, 0.17, 0.175], 0.6, 0.8, { v: 0.08 }),
  steelT: F(TUBE, [0.4, 0.4, 0.41], 0.45, 0.95, { v: 0.06 }),
  tile: F(TILE, [0.1, 0.095, 0.09], 0.6, 0.8, { v: 0.05, p: 3.6 }),
  rad: F(RAD, [0.36, 0.37, 0.39], 0.4, 0.3, { v: 0.05, p: 1.3 }),
  //
  ochre: F(PAINT, [0.42, 0.25, 0.05], 0.55, 0, { v: 0.08, w: 0.6 }),
  red: F(PAINT, [0.35, 0.06, 0.03], 0.55, 0),
  blue: F(PAINT, [0.08, 0.13, 0.2], 0.55, 0, { w: 0.5 }),
  haz: F(HAZ, [0.5, 0.32, 0.05], 0.6, 0, { p: 1.6 }),
  grate: F(GRATE, [0.22, 0.22, 0.23], 0.6, 0.4, { p: 0.7 }),
  yard: F(PAINT, [0.13, 0.14, 0.155], 0.6, 0.15, { v: 0.1, w: 0.5 }),
  yardL: F(PAINT, [0.22, 0.22, 0.22], 0.6, 0.1, { v: 0.08, w: 0.5 }),
  cast: F(PAINT, [0.11, 0.11, 0.115], 0.65, 0.3, { v: 0.12, w: 0.5 }),
  white: F(PAINT, [0.45, 0.445, 0.43], 0.55, 0, { v: 0.05 }),
  grey: F(PAINT, [0.22, 0.225, 0.23], 0.55, 0, { v: 0.08 }),
  lamp: { lamp: [6, 5.2, 4.2] },
  lampA: { lamp: [6, 2.6, 0.5] },
  lampR: { lamp: [6, 0.4, 0.2] },
  pane: { lamp: [1.6, 1.25, 0.85] },
  glass: { glass: true },
};
const ALIAS = {
  dJoint: 'dark',
  dRecess: 'core',
  dChord: 'steel',
  dRib: 'grey',
  dKeel: 'yard',
  dModule: 'nCloth',
  gCloth: 'nCloth',
  gClothB: 'nClothG',
  dTankGold: 'nGold',
  dTankSilver: 'nSilver',
  sRad: 'rad',
  yCableOrange: 'cableO',
  dMech: 'ochre',
  gPane: 'lamp',
  gPaneDim: 'lamp',
  gGlass: 'glass',
  dRam: 'bright',
};

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 7);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const h1 = (v) => {
  const h = Math.sin(v * 12.9898 + 4.1) * 43758.5453;
  return h - Math.floor(h);
};

export class Sink {
  constructor(seed = 1) {
    this.b = new Map();
    this.xf = sharedXf();
    this.r = rng(seed);
    this.root = new Geo(4).joinXf(this.xf);
    this.ao = 1;
  }
  g(m) {
    m = ALIAS[m] || m;
    let g = this.b.get(m);
    if (!g) {
      if (!MATS[m]) throw new Error('geo: no finish ' + m);
      g = new Geo(512).joinXf(this.xf);
      this.b.set(m, g);
    }
    g.rand = this.r() * 0.999;
    g.ao = this.ao;
    return g;
  }
  at(m, fn) {
    this.root.with(m, fn);
  }
  //
  on(x, a, o, fn) {
    this.at(frameY(hN(x, a), hullAt(x, a, o), X), fn);
  }
  build(name) {
    const L = [...this.b].filter(([, g]) => g.ni);
    let nv = 0,
      ni = 0;
    for (const [, g] of L) {
      nv += g.nv;
      ni += g.ni;
    }
    const M = {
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
        nat = !!MATS[k].nat,
        a = [1e9, 1e9, 1e9],
        b = [-1e9, -1e9, -1e9];
      for (let i = 0; i < g.nv; i++) {
        const s = i * VS,
          d = vo + i;
        for (let c = 0; c < 3; c++) {
          const q = V[s + c];
          M.positions[d * 3 + c] = q;
          M.normals[d * 3 + c] = V[s + 3 + c];
          if (q < a[c]) a[c] = q;
          if (q > b[c]) b[c] = q;
        }
        M.uvs[d * 2] = V[s + 6];
        M.uvs[d * 2 + 1] = V[s + 7];
        M.ao[d] = V[s + 12];
        M.edges[d] = nat ? 100 : V[s + 14];
        M.partIds[d] = id;
      }
      for (let c = 0; c < 3; c++) {
        mn[c] = Math.min(mn[c], a[c]);
        mx[c] = Math.max(mx[c], b[c]);
      }
      for (let i = 0; i < g.ni; i++) M.indices[io + i] = g.i[i] + vo;
      const f = MATS[k],
        p = {
          id,
          name: 'fg-' + k,
          group: 'root',
          finish: 'paint-grey',
          finishId: 1,
          emit: [0, 0, 0],
          role: null,
          tint: [1, 1, 1],
          age: 0.3,
          contact: 0,
          seed: h1(id + 3.3),
          flags: f.k === PLATE ? 0 : 2,
          extent: [0, 0],
          start: io,
          count: g.ni,
          bounds: { min: a, max: b },
          mass: 1,
        };
      if (f.nat) Object.assign(p, f.nat);
      else if (f.lamp) Object.assign(p, { role: 'lamp', emit: f.lamp });
      else if (f.glass) p.role = 'glass';
      else Object.assign(p, pack(f));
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
      mesh: M,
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

export const hN = (x, a) => norm(sub(hullAt(x, a, 1), hullAt(x, a)));
export const hT = (x, a) => norm(sub(hullAt(x, a + 0.01), hullAt(x, a - 0.01))); //
const nrm = (F, x, a) => {
  const n = norm(cross(sub(F(x, a + 0.005), F(x, a - 0.005)), sub(F(x + 0.2, a), F(x - 0.2, a))));
  return dot(n, hN(x, a)) < 0 ? mul(n, -1) : n;
};

//
export function skin(g, x0, x1, a0, a1, o = 0, { dx = 12, da = 0.08, flip = false, tilt = null } = {}) {
  const O = typeof o === 'function' ? o : () => o,
    F = (x, a) => hullAt(x, a, O(x, a));
  const nu = Math.max(1, Math.ceil(Math.abs(x1 - x0) / dx)),
    nv = Math.max(1, Math.ceil(Math.abs(a1 - a0) / da));
  patch(g, nu, nv, (u, v) => {
    const x = lerp(x0, x1, u),
      a = lerp(a0, a1, v),
      q = F(x, a);
    let n = typeof o === 'function' ? nrm(F, x, a) : nrm(F, x, a);
    if (tilt) n = norm(madd(madd(n, X, tilt[0]), hT(x, a), tilt[1]));
    if (flip) n = mul(n, -1);
    return [...q, ...n, x, a * R];
  });
}
//
export function sheet(g, x0, x1, a0, a1, o = 0, { tilt = 0.006 } = {}) {
  const L = Math.min(127, Math.max(1, Math.round((x1 - x0) * 2))),
    W = Math.min(255, Math.max(1, Math.round((a1 - a0) * R * 2)));
  const sd = g.rand;
  g.rand = L + 256 * W + 0.01 + (sd % 1) * 0.97;
  const t = [(h1(sd * 91) - 0.5) * tilt * 2, (h1(sd * 57 + 1) - 0.5) * tilt * 2];
  const curved = x0 < -440 || x1 > -284 || (x0 < -380 && x1 > -384);
  const nu = curved ? Math.ceil((x1 - x0) / 5) : 1,
    nv = Math.max(1, Math.ceil((a1 - a0) / 0.08));
  const F = (x, a) => hullAt(x, a, o);
  patch(g, nu, nv, (u, v) => {
    const x = lerp(x0, x1, u),
      a = lerp(a0, a1, v),
      q = F(x, a);
    const n = norm(madd(madd(nrm(F, x, a), X, t[0]), hT(x, a), t[1]));
    return [...q, ...n, (u - 0.5) * L * 0.5, (v - 0.5) * W * 0.5];
  });
  g.rand = sd;
}
//
export function strip(g, x0, x1, a0, a1, o, along) {
  const nu = along ? Math.max(1, Math.ceil((x1 - x0) / 6)) : 1,
    nv = along ? 1 : Math.max(1, Math.ceil((a1 - a0) / 0.08));
  const F = (x, a) => hullAt(x, a, o);
  patch(g, nu, nv, (u, v) => {
    const x = lerp(x0, x1, u),
      a = lerp(a0, a1, v);
    return [...F(x, a), ...nrm(F, x, a), along ? x : a * R, along ? (v - 0.5) * (a1 - a0) * R : (u - 0.5) * (x1 - x0)];
  });
}
//
export function fair(g, x0, x1, a0, a1, o0, h, rx = 3, ra = 0.08) {
  const O = (x, a) =>
    o0 - 0.15 + (h + 0.15) * G.smooth(0, rx, Math.min(x - x0, x1 - x)) * G.smooth(0, ra, Math.min(a - a0, a1 - a));
  const F = (x, a) => hullAt(x, a, O(x, a));
  const ax = (p, q, r, st) => {
    const n = Math.max(1, Math.ceil((q - p - 2 * r) / st));
    return [
      p,
      p + r * 0.33,
      p + r * 0.67,
      ...Array.from({ length: n + 1 }, (_, k) => lerp(p + r, q - r, k / n)),
      q - r * 0.67,
      q - r * 0.33,
      q,
    ];
  };
  const xs = ax(x0, x1, rx, 6),
    as = ax(a0, a1, ra, 0.1);
  patch(g, xs.length - 1, as.length - 1, (u, v, i, j) => {
    const x = xs[i],
      a = as[j];
    return [...F(x, a), ...nrm(F, x, a), x, a * R];
  });
}
//
export function plate(
  g,
  x0,
  x1,
  a0,
  a1,
  o,
  { base = o - 0.4, ch = 0.25, gap = 0.12, soft = 0, tilt = 0.02, da = 0.09 } = {},
) {
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (a1 < a0) [a0, a1] = [a1, a0];
  x0 += gap;
  x1 -= gap;
  a0 += gap / R;
  a1 -= gap / R;
  const ca = ch / R,
    sd = g.rand;
  const t = tilt ? [(h1(sd * 91) - 0.5) * tilt * 2, (h1(sd * 57 + 1) - 0.5) * tilt * 2] : null;
  const nv = Math.max(1, Math.ceil((a1 - a0) / da)),
    nu = x0 < -440 || x1 > -284 || (x0 < -380 && x1 > -384) ? Math.max(1, Math.ceil((x1 - x0) / 5)) : 1;
  const F = (x, a) => hullAt(x, a, o);
  if (soft) {
    const bulge = (u, v) =>
      base +
      (o - base) * Math.min(1, Math.sin(Math.PI * u) * 2.2 + 0.15) * Math.min(1, Math.sin(Math.PI * v) * 2.2 + 0.15);
    const nU = Math.max(3, Math.min(6, Math.ceil((x1 - x0) / 2.5))),
      nV = Math.max(3, nv + 2);
    const P = (u, v) => hullAt(lerp(x0, x1, u), lerp(a0, a1, v), bulge(u, v));
    patch(g, nU, nV, (u, v) => {
      const q = P(u, v),
        e = 0.04;
      let n = norm(
        cross(
          sub(P(u, Math.min(1, v + e)), P(u, Math.max(0, v - e))),
          sub(P(Math.min(1, u + e), v), P(Math.max(0, u - e), v)),
        ),
      );
      if (dot(n, hN(x0, a0)) < 0) n = mul(n, -1);
      return [...q, ...n, lerp(x0, x1, u), lerp(a0, a1, v) * R];
    });
    return;
  }
  const xs = Array.from({ length: nu + 1 }, (_, i) => lerp(x0 + ch, x1 - ch, i / nu)),
    as = Array.from({ length: nv + 1 }, (_, i) => lerp(a0 + ca, a1 - ca, i / nv));
  skin(g, xs[0], xs[nu], as[0], as[nv], o, {
    dx: (xs[nu] - xs[0]) / nu + 1e-6,
    da: (as[nv] - as[0]) / nv + 1e-6,
    tilt: t,
  });
  const B = (x, a) => hullAt(x, a, base);
  for (let j = 0; j < nv; j++) {
    const b0 = j ? as[j] : a0,
      b1 = j < nv - 1 ? as[j + 1] : a1,
      n = hN(x0, as[j]);
    quadN(g, F(xs[0], as[j]), F(xs[0], as[j + 1]), B(x0, b1), B(x0, b0), add(n, [-1, 0, 0]));
    quadN(g, F(xs[nu], as[j]), F(xs[nu], as[j + 1]), B(x1, b1), B(x1, b0), add(n, [1, 0, 0]));
  }
  for (let i = 0; i < nu; i++) {
    const c0 = i ? xs[i] : x0,
      c1 = i < nu - 1 ? xs[i + 1] : x1;
    quadN(g, F(xs[i], as[0]), F(xs[i + 1], as[0]), B(c1, a0), B(c0, a0), add(hN(xs[i], a0), mul(hT(xs[i], a0), -1)));
    quadN(g, F(xs[i], as[nv]), F(xs[i + 1], as[nv]), B(c1, a1), B(c0, a1), add(hN(xs[i], a1), hT(xs[i], a1)));
  }
}
//
export function arc(g, x0, x1, a0, a1, o0, o1, { da = 0.08, caps = true, sides = 15, web = false } = {}) {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / da)),
    A = (i) => lerp(a0, a1, i / n);
  const strip = (P, Q, N, v0, v1) =>
    patch(g, n, 1, (u, v, i, j) => {
      const a = A(i),
        q = j ? Q(a) : P(a);
      return [...q, ...N(a), a * R, j ? v1 : v0];
    });
  const H = (x, o) => (a) => hullAt(x, a, o);
  if (sides & 1) strip(H(x0, o0), H(x0, o1), () => [-1, 0, 0], 0, o1 - o0);
  if (sides & 2) strip(H(x1, o0), H(x1, o1), () => [1, 0, 0], 0, o1 - o0);
  if (sides & 4) strip(H(x0, o1), H(x1, o1), (a) => hN(x0, a), 0, x1 - x0);
  if (sides & 8) strip(H(x0, o0), H(x1, o0), (a) => mul(hN(x0, a), -1), 0, x1 - x0);
  if (caps)
    for (const [a, s] of [
      [a0, -1],
      [a1, 1],
    ])
      quadN(g, hullAt(x0, a, o0), hullAt(x1, a, o0), hullAt(x1, a, o1), hullAt(x0, a, o1), mul(hT(x0, a), s));
}
//
export function lon(g, x0, x1, a, o, w, h, { ch = 0, caps = true, n } = {}) {
  const k = n ?? (Math.min(x0, x1) < -440 || Math.max(x0, x1) > -284 ? Math.ceil(Math.abs(x1 - x0) / 8) : 1);
  for (let i = 0; i < k; i++) {
    const u = lerp(x0, x1, i / k),
      v = lerp(x0, x1, (i + 1) / k);
    beam(g, hullAt(u, a, o), hullAt(v, a, o), w, h, ch, hN(u, a), caps);
  }
}
export const bar = (g, a, b, w, h = w, up) =>
  beam(g, a, b, w, h, 0, up || (Math.abs(norm(sub(b, a))[1]) > 0.95 ? X : Y), true);
export const pipe = (g, pts, r, sides = 8, bend = r * 2.5) => tube(g, filletPath(pts, bend, 3), r, sides);
export const collar = (g, c, d, r, w, sides = 10) => rod(g, madd(c, d, -w / 2), madd(c, d, w / 2), r, sides, true);

//
export function rail(g, a, b, { h = 1.3, r = 0.11, up = Y, post = 2.6, mid = true } = {}) {
  const L = dist(a, b),
    n = Math.max(1, Math.round(L / post));
  rod(g, madd(a, up, h), madd(b, up, h), r, 4);
  if (mid) rod(g, madd(a, up, h * 0.5), madd(b, up, h * 0.5), r * 0.8, 4);
  for (let i = 0; i <= n; i++) {
    const p = lerp3(a, b, i / n);
    rod(g, p, madd(p, up, h), r, 4);
  }
}
//
export function deck(S, x0, x1, y, z0, z1, { rails = 'z1x0x1', m = 'ochre', toe = true } = {}) {
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    lx = x1 - x0,
    lz = z1 - z0;
  box(S.g('grate'), lx, 0.25, lz, [cx, y - 0.125, cz]);
  const f = S.g('yard');
  for (const z of [z0, z1]) box(f, lx + 0.2, 0.6, 0.3, [cx, y - 0.35, z]);
  for (const x of [x0, x1]) box(f, 0.3, 0.6, lz, [x, y - 0.36, cz]);
  const g = S.g(m);
  if (rails.includes('z1')) rail(g, [x0, y, z1], [x1, y, z1]);
  if (rails.includes('z0')) rail(g, [x0, y, z0], [x1, y, z0]);
  if (rails.includes('x0')) rail(g, [x0, y, z0], [x0, y, z1]);
  if (rails.includes('x1')) rail(g, [x1, y, z0], [x1, y, z1]);
  if (toe && rails.includes('z1')) box(g, lx, 0.3, 0.12, [cx, y + 0.15, z1 + 0.05]);
}
export function ladder(g, a, b, side, w = 0.9, pitch = 0.6) {
  for (const e of [-1, 1]) rod(g, madd(a, side, (e * w) / 2), madd(b, side, (e * w) / 2), 0.09, 4);
  const n = Math.floor(dist(a, b) / pitch);
  for (let i = 1; i < n; i++) {
    const p = lerp3(a, b, i / n);
    rod(g, madd(p, side, -w / 2), madd(p, side, w / 2), 0.07, 3);
  }
}
//
export function tray(S, a, b, up, w = 1.6, cols = ['cable', 'cableO', 'cable', 'pipeW']) {
  const L = dist(a, b);
  S.at(frameX(sub(b, a), up, a), () => {
    const f = S.g('steel');
    for (const e of [-1, 1]) box(f, L, 0.45, 0.12, [L / 2, 0.22, (e * w) / 2]);
    box(S.g('dark'), L, 0.1, w, [L / 2, 0.05, 0]);
    const n = cols.length;
    cols.forEach((c, i) => {
      const r = (w / n) * 0.42;
      rod(S.g(c), [0, 0.12 + r, -w / 2 + ((i + 0.5) * w) / n], [L, 0.12 + r, -w / 2 + ((i + 0.5) * w) / n], r, 6);
    });
    const t = S.g('strap');
    for (let x = 1; x < L - 0.5; x += 2.4 + S.r() * 1.2) box(t, 0.25, 0.2, w + 0.1, [x, 0.2 + (w / n) * 0.8, 0]);
  });
}
//
export function unit(S, c, [w, h, d], m = 'grey', k = 0) {
  const [x, y, z] = c;
  cbox(S.g(m), w, h, d, Math.min(w, h, d) * 0.1, [x, y + h / 2, z]);
  const t = k || S.r();
  if (t < 0.35) {
    const n = Math.max(2, Math.floor(w / 0.7));
    for (let i = 0; i < n; i++)
      box(S.g('dark'), 0.25, 0.3, d * 0.75, [x - w * 0.38 + (i * w * 0.76) / (n - 1), y + h + 0.1, z], 8);
  } else if (t < 0.65) {
    cbox(S.g('dark'), w * 0.6, 0.25, d * 0.6, 0.06, [x, y + h + 0.08, z]);
    box(S.g('steel'), w * 0.3, 0.2, 0.2, [x, y + h + 0.3, z]);
  } else for (const e of [-0.28, 0.28]) box(S.g('strap'), 0.3, h + 0.12, d + 0.12, [x + e * w, y + h / 2, z], 8);
}
//
export function hatch(S, r = 1.3, m = 'steel') {
  lathe(
    S.g(m),
    [
      [r * 1.35, -0.3],
      [r * 1.35, 0.15],
      [r * 1.2, 0.3],
      [r * 1.05, 0.3],
      [r * 1.05, 0.5],
      [r * 0.9, 0.6],
      [0, 0.62],
    ],
    16,
    { crease: 0.5 },
  );
  lathe(
    S.g('dark'),
    [
      [r * 0.75, 0.6],
      [r * 0.7, 0.7],
      [0, 0.7],
    ],
    12,
  );
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    box(S.g('dark'), 0.3, 0.3, 0.3, [Math.cos(a) * r * 1.15, 0.4, Math.sin(a) * r * 1.15]);
  }
  box(S.g('ochre'), r * 0.8, 0.15, 0.18, [0, 0.85, 0]);
}
//
export function bottle(S, c, r, l, m = 'alloy') {
  S.at(G.T(...c), () => {
    lathe(
      S.g(m),
      [
        [0, 0],
        [r * 0.7, r * 0.15],
        [r, r * 0.6],
        [r, l - r * 0.6],
        [r * 0.7, l - r * 0.15],
        [0, l],
      ],
      10,
      { crease: 1 },
    );
    for (const t of [0.3, 0.7]) cyl(S.g('dark'), r * 1.08, l * t - 0.15, l * t + 0.15, 10, { caps: false });
  });
}

//
export function vessel(
  S,
  L,
  r,
  {
    body = 'nCloth',
    d0 = body,
    d1 = body,
    bands = [[1, body]],
    hoops = [0.3, 0.7],
    seg = 24,
    dk = 0.6,
    feet = 0,
    port = 0.5,
    line = 0.7,
    hoopM = 'gun',
  } = {},
) {
  const dm = Math.min(r * dk, L * 0.3),
    span = L - 2 * dm;
  const P = [
    [0, 0],
    [0.3, 0.05],
    [0.55, 0.17],
    [0.76, 0.36],
    [0.9, 0.58],
    [0.975, 0.8],
    [1, 1],
  ].map(([q, y]) => [q * r, y * dm]);
  lathe(S.g(d0), P, seg, { crease: 1.2 });
  lathe(S.g(d1), P.map(([q, y]) => [q, L - y]).reverse(), seg, { crease: 1.2 });
  const k = Math.min(1, r / 4);
  for (const e of [0, 1]) {
    const Q = [
      [r * 0.36, dm * 0.2],
      [r * 0.36, -0.1 * k],
      [r * 0.28, -0.3 * k],
      [r * 0.2, -0.3 * k],
      [r * 0.2, -1.0 * k],
      [0, -1.0 * k],
    ];
    lathe(S.g('steel'), e ? Q.map(([q, y]) => [q, L - y]) : Q.map(([q, y]) => [q, y]).reverse(), 14);
  }
  let y = dm;
  bands.forEach(([fr, m], bi) => {
    const y1 = y + fr * span,
      len = y1 - y;
    if (/cloth/i.test(m)) {
      const n = Math.max(1, Math.round(len / Math.min(3, r * 0.8)));
      for (let i = 0; i < n; i++) {
        const u = y + (len * i) / n,
          v = y + (len * (i + 1)) / n,
          b = Math.min(0.1, r * 0.025);
        lathe(
          S.g(m),
          [
            [r - b * 0.3, u],
            [r + b * 0.6, lerp(u, v, 0.12)],
            [r + b, (u + v) / 2],
            [r + b * 0.6, lerp(u, v, 0.88)],
            [r - b * 0.3, v],
          ],
          seg,
          { crease: 1.2 },
        );
      }
    } else if (/gold|silver/i.test(m)) {
      lathe(
        S.g(m),
        [
          [r - 0.02, y],
          [r + r * 0.02, lerp(y, y1, 0.2)],
          [r + r * 0.025, (y + y1) / 2],
          [r + r * 0.02, lerp(y, y1, 0.8)],
          [r - 0.02, y1],
        ],
        seg,
        { crease: 1.2 },
      );
    } else {
      lathe(
        S.g(m),
        [
          [r, y],
          [r, y1],
        ],
        seg,
      );
      const n = Math.max(1, Math.round(len / 2.4));
      for (let i = 1; i < n; i++) {
        const u = y + (len * i) / n;
        lathe(
          S.g('gun'),
          [
            [r, u - 0.2],
            [r + 0.15, u - 0.12],
            [r + 0.15, u + 0.12],
            [r, u + 0.2],
          ],
          seg,
        );
      }
    }
    if (bi < bands.length - 1)
      lathe(
        S.g('strap'),
        [
          [r, y1 - 0.22],
          [r * 1.045, y1 - 0.15],
          [r * 1.045, y1 + 0.15],
          [r, y1 + 0.22],
        ],
        seg,
      );
    y = y1;
  });
  for (const u of [dm, L - dm])
    lathe(
      S.g('gun'),
      [
        [r * 0.99, u - 0.25 * k - 0.05],
        [r * 1.03, u - 0.15],
        [r * 1.03, u + 0.15],
        [r * 0.99, u + 0.25 * k + 0.05],
      ],
      seg,
    );
  for (const e of hoops) {
    const u = e * L,
      hw = r > 4 ? 0.85 : 0.5,
      ro = r + Math.max(0.25, r * 0.06);
    lathe(
      S.g(hoopM),
      [
        [r, u - hw],
        [ro, u - hw * 0.9],
        [ro, u + hw * 0.9],
        [r, u + hw],
      ],
      seg,
    );
    lathe(
      S.g('steel'),
      [
        [ro, u - hw * 0.3],
        [ro + 0.12, u - hw * 0.25],
        [ro + 0.12, u + hw * 0.25],
        [ro, u + hw * 0.3],
      ],
      seg,
    );
    for (const t of [-1.0, 1.0]) S.at(G.RY(-t), () => cbox(S.g('ochre'), 0.5, hw * 1.2, 0.8, 0.08, [ro + 0.1, u, 0]));
    if (feet)
      for (const s of [-1, 1]) {
        bar(S.g('frame'), [-r * 0.2, u, s * r * 1.02], [-r - feet, u, s * r * 1.2], 0.9 * k + 0.3, 0.8 * k + 0.3, Y);
        bar(
          S.g('frame'),
          [-r * 0.55, u, s * r * 0.9],
          [-r - feet, u + (e < 0.5 ? 2.5 : -2.5) * k, s * r * 1.15],
          0.5 * k + 0.2,
          0.5 * k + 0.2,
          X,
        );
      }
  }
  if (line != null && span > 6) {
    const Q = (u, q = 1.1) => [Math.cos(line) * r * q, u, Math.sin(line) * r * q],
      pr = 0.16 * k + 0.06;
    pipe(S.g('pipe'), [Q(dm + 1, 0.9), Q(dm + 1), Q(L - dm - 1.5), Q(L - dm - 1.5, 0.9)], pr, 6);
    for (let u = dm + 3; u < L - dm - 2.5; u += 4.5) collar(S.g('dark'), Q(u), Y, pr * 1.5, 0.4, 6);
  }
  if (port != null)
    S.at(G.M(G.RY(0.35), G.T(r, dm + span * port, 0), G.RZ(-Math.PI / 2)), () => hatch(S, Math.min(0.9, r * 0.2)));
  //
  if (r > 2)
    for (const t of [-1.3, 1.4]) {
      const Q = (u) => [Math.cos(t) * (r + 0.12), u, Math.sin(t) * (r + 0.12)];
      rod(S.g('strap'), Q(dm), Q(L - dm), 0.1, 4);
    }
  if (line != null && span > 6) {
    const t = line + 0.2,
      Q = (u, q = 1) => [Math.cos(t) * (r * q + 0.3), u, Math.sin(t) * (r * q + 0.3)];
    pipe(S.g('cableO'), [Q(dm + 2, 0.85), Q(dm + 2), Q(L - dm - 3), Q(L - dm - 3, 0.85)], 0.13, 5);
  }
}
//
export function hullVessel(S, x, a, o, L, r, opt) {
  S.at(frameY([-1, 0, 0], hullAt(x + L / 2, a, o), hN(x, a)), () => vessel(S, L, r, opt));
}
