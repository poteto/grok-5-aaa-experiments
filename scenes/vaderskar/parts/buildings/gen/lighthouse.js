import {
  VF,
  makeRng,
  clamp,
  lerp,
  smooth,
  scale3,
  noise3,
  fbm3,
  hash1,
  norm,
  sub,
  mad,
  cross,
  T,
  RY,
  RX,
  S,
  chain,
  frame,
  spline,
} from '../core/geo.js';
import {
  TAU,
  DEG,
  pol,
  wrapA,
  onRing,
  grid,
  poly3,
  rod,
  blk,
  facets,
  revolve,
  fillet,
  bolt,
  Weather,
  stain,
} from './lighthouse-util.js';
import { concreteMap } from './lighthouse-concrete.js';
import { towerOcclusion, applyOcclusion } from './lighthouse-ao.js';

const TC = {
  WALL: 1,
  TOP: 2,
  PED: 3,
  HOUSE: 4,
  FASCIA: 5,
  DECK: 6,
  ROOF: 7,
  GLASS: 8,
  FIT: 9,
  RFIT: 10,
  UNDER: 11,
  RAIL: 12,
  METAL: 13,
  DOOR: 14,
  LADDER: 15,
};

const CRISP = true;

export const DEFAULT_H = 7.3;
const H0 = 7.2;
const K = H0 / 284;
const Y = (py) => (642 - py) * K;
const R = (px) => px * K;

const D = {
  baseR: R(59.5),
  baseTop: Y(609.5),
  cylR: R(39),
  galBot: Y(518.5),
  deck: Y(508.5),
  galR: R(63.5),
  railH: R(44),
  upA: R(35),
  upTop: Y(437),
  lanBot: Y(436),
  lanTop: Y(424),
  lanA0: R(35.3),
  lanA1: R(40),
  eaveA: R(46),
  eaveY: Y(421),
  apexY: Y(379.5),
  tip: H0,
};
const OCT = Math.cos(22.5 * DEG);

const WHITE = [0.88, 0.88, 0.875];
const GREEN = [0.024, 0.38, 0.112];
const CONC = [0.136, 0.096, 0.064];

export function heightOf(spec = {}, layout) {
  if (!(spec.h >= 5 && spec.h <= 14)) return DEFAULT_H;
  if (spec.h === 7.9 && layout && layout.version === 1) return DEFAULT_H;
  return spec.h;
}

const SIDE = { '+z': 0, z: 0, '+x': 90, x: 90, '-z': 180, '-x': -90 };
const sideOf = (s) => SIDE[String(s || '').toLowerCase()];

export function build(g, spec = {}, ctx = {}) {
  const lod = g.lod || 0;
  const seed = (ctx.seed ?? 7) | 0;
  const H = heightOf(spec, ctx.layout);
  const sc = H / H0;
  const parts = spec.parts && spec.parts.tower && Number.isFinite(spec.parts.tower.y0) ? spec.parts : {};
  const wk = parts.tower && parts.tower.d > 0 ? parts.tower.d / (2 * D.cylR * sc) : 1;
  const sw = sc * (Math.abs(wk - 1) < 0.03 ? 1 : clamp(wk, 0.8, 1.25));
  let yaw = 0;
  const v1 = ctx.views && ctx.views.v1;
  if (v1 && v1.pos && Math.hypot(v1.pos[0], v1.pos[2]) > 1) {
    yaw = Math.atan2(v1.pos[0], v1.pos[2]);
    if (Math.abs(yaw) < 0.01) yaw = 0;
  }
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const toObj = (x, z) => [(x * cy + z * sy) * sw, (-x * sy + z * cy) * sw];
  const ground = (x, z) => {
    if (!ctx.ground) return 0;
    const p = toObj(x, z);
    const h = ctx.ground(p[0], p[1]);
    return Number.isFinite(h) ? h / sc : 0;
  };
  const sea = Number.isFinite(ctx.y) ? -ctx.y / sc : -0.7;
  const s0 = ctx.sun || [0.66, 0.62, 0.42];
  const sun = norm([s0[0] * cy - s0[2] * sy, s0[1], s0[0] * sy + s0[2] * cy]);
  const sunAz = Math.atan2(sun[0], sun[2]);
  const frameM = chain(RY(yaw), S(sw, sc, sw)),
    v0 = g.nv;
  g.push(frameM);
  const M = { g, lod, seed, ground, sea, sun, sunAz, age: clamp(spec.age ?? 0.5), near: lod === 0, mid: lod <= 1 };
  M.rng = (k) => makeRng(seed * 31 + k * 7919);
  M.expo = (a) => clamp(0.5 + 0.6 * Math.cos(a - sunAz));
  const lad = sideOf(spec.parts && spec.parts.ladder);
  M.ladderA = ((lad === undefined ? -90 : lad) + 18) * DEG;
  M.galRot = 17 * DEG;
  const dr = sideOf(spec.parts && spec.parts.door);
  M.doorFace = dr === undefined ? 3 : ((Math.round(dr / 45) % 8) + 8) % 8;
  M.baseBot = parts.base && Number.isFinite(parts.base.y0) ? parts.base.y0 / sc : -1;
  M.upRot = 1.5 * DEG;
  if (ctx.toWorld) {
    const o = ctx.toWorld([0, 0, 0]);
    M.bearing = (a) => {
      const p = toObj(Math.sin(a), Math.cos(a)),
        w = ctx.toWorld([p[0], 0, p[1]]);
      return (Math.atan2(w[0] - o[0], o[2] - w[2]) / DEG + 360) % 360;
    };
  }
  M.crustA = -50 * DEG;
  M.recs = {};
  const tower = {
    sw,
    sc,
    ladderA: M.ladderA,
    crustA: M.crustA,
    upRot: M.upRot,
    galRot: M.galRot,
    doorFace: M.doorFace,
    sunAz,
    sea,
    seed,
  };
  M.tower = tower;
  for (const c of Object.values(TC))
    M.recs[c] = g.addPanel({ kind: 0, w: sw, h: sc, seed: 0.5, tower: { ...tower, cls: c, shared: tower } });
  M.tag = (c) => {
    g.panel = c ? M.recs[c] : 0;
  };
  base(M);
  pedestal(M);
  gallery(M);
  house(M);
  lantern(M);
  roof(M);
  g.anchor('light', [0, (D.lanBot + D.lanTop) / 2, 0], [0, 0, 1], { r: D.lanA1 * sw });
  tower.sect = M.sect;
  tower.gnd = M.gnd;
  g.panel = 0;
  g.pop();
  applyOcclusion(g, v0, occlusion(), frameM);
  return { hero: true, lodDist: [80, 250], noVolume: true };
}

let OCC = null;
function occlusion() {
  if (OCC) return OCC;
  const oc = (r) => r * 1.03,
    W = 0.8;
  return (OCC = towerOcclusion([
    { y0: -1, y1: D.baseTop, r0: D.baseR - 0.01, r1: D.baseR - 0.01, alb: 0.2 },
    { y0: D.baseTop, y1: D.galBot, r0: D.cylR - 0.02, r1: D.cylR - 0.03, alb: W },
    { y0: D.galBot, y1: D.deck, r0: oc(D.galR * OCT) - 0.02, r1: oc(D.galR * OCT) - 0.02, alb: 0.6 },
    { y0: D.deck, y1: D.lanBot, r0: D.upA - 0.01, r1: D.upA - 0.01, alb: W },
    { y0: D.lanBot, y1: D.lanTop, r0: D.lanA0 - 0.01, r1: D.lanA1 - 0.01, alb: 0.1 },
    { y0: D.lanTop, y1: D.eaveY, r0: D.lanA1, r1: D.eaveA, alb: 0.1 },
    { y0: D.eaveY, y1: D.apexY - 0.06, r0: D.eaveA - 0.04, r1: 0.08, alb: 0.25 },
  ]));
}

function paint(M, col = WHITE, age = 0.35, rough = 0.55, cls = TC.FIT) {
  const g = M.g;
  g.use('enamel', col, rough, 1);
  g.age = age;
  g.wear = 0;
  g.ao = 1;
  g.seed = 0.37;
  g.mode = 0;
  g.aux = 0;
  g.ext = 0;
  M.tag(cls);
}
function zinc(M, age = 0.4) {
  const g = M.g;
  M.tag(TC.METAL);
  g.use('metal', [0.4, 0.41, 0.42], 0.45, 1);
  g.age = age;
  g.wear = 0;
  g.ao = 1;
  g.seed = 0.61;
}
function iron(M, age = 0.5) {
  const g = M.g;
  M.tag(TC.METAL);
  g.use('iron', [0.05, 0.048, 0.046], 0.6);
  g.age = age;
  g.wear = 0;
  g.ao = 1;
  g.seed = 0.2;
}
function plain(M, col, rough = 0.6, metal = 0) {
  const g = M.g;
  M.tag(0);
  g.use('plain', col, rough, metal);
  g.age = 0.3;
  g.wear = 0;
  g.ao = 1;
}

const concreteCache = new Map();
const CONC_GAIN = 1.9;
const TOPC = [0.36, 0.315, 0.265];
function base(M) {
  const { g, lod, ground } = M,
    Rb = D.baseR,
    top = D.baseTop,
    C = TAU * Rb;
  const rng = M.rng(1);
  const NG = 32,
    gnd = [];
  let lo = 0;
  for (let i = 0; i < NG; i++) {
    const a = (i / NG) * TAU;
    const h = ground(Math.sin(a) * Rb, Math.cos(a) * Rb);
    gnd.push(h);
    lo = Math.min(lo, h);
  }
  M.gnd = gnd;
  const gAt = (a) => {
    const f = ((((a / TAU) % 1) + 1) % 1) * NG,
      i = Math.floor(f);
    return lerp(gnd[i % NG], gnd[(i + 1) % NG], f - i);
  };
  const yLo = Math.max(Math.min(lo, -0.2), -3) - 0.15;
  const botAt = (a) => Math.max(Math.min(Math.min(gAt(a), yLo) - 1.5, M.baseBot), -7);
  const cham = 0.022;
  const bolts = [];
  for (let i = 0; i < 12; i++) bolts.push(((i + 0.5) / 12) * TAU);
  M.bolts = bolts;
  const chips = [];
  for (let i = 0; i < 11; i++)
    chips.push([i === 0 ? -0.75 : i === 1 ? 0.35 : rng() * TAU, rng.range(0.08, 0.2), rng.range(0.012, 0.03)]);
  const ring = (a, f, s) => noise3(Math.cos(a) * f + s, s * 0.37, Math.sin(a) * f);
  const tide = (a) => {
    const b0 = Math.max(Math.min(gAt(a), top - 0.5), Math.min(M.sea, top - 0.6));
    return Math.min(top - 0.25, Math.max(b0, top - 1.3) + 0.2 + 0.35 * ring(a, 1.2, 3) + 0.12 * (ring(a, 5, 8) - 0.5));
  };
  const span = top - cham - yLo,
    dense = Math.min(span, 1.05),
    mapH = cham + dense + 0.05;
  const key = [M.seed, M.sunAz.toFixed(3), M.sea.toFixed(2), ...gnd.map((h) => h.toFixed(2))].join();
  let CM = concreteCache.get(key);
  if (!CM) {
    CM = concreteMap({
      C,
      H: mapH,
      seed: M.seed * 13 + 5,
      bolts: bolts.map((a) => a * Rb),
      shade: (u) => smooth(-0.6, 0.6, -Math.cos(u / Rb - M.sunAz) + (ring(u / Rb, 1.6, 3) - 0.5) * 0.6),
      crust: (u) => smooth(-0.1, 0.95, Math.cos(u / Rb - M.crustA)),
      warmAt: (u, d) => Math.exp(-(wrapA(u / Rb - 0.95) ** 2) / 0.12 - (d - 0.17) ** 2 / 0.012),
      tide: (u) => top - tide(u / Rb),
      foot: (u) => top - Math.max(gAt(u / Rb), M.sea),
    });
    if (concreteCache.size > 3) concreteCache.clear();
    concreteCache.set(key, CM);
  }
  const cm = [0, 0, 0, 0, 0, 0];
  const colAt = (u, v, out) => {
    CM.at(u, top - v, cm);
    const k = Math.max(cm[0], 0.15) * CONC_GAIN,
      w = cm[4];
    let r = CONC[0] * k * (1 + 0.07 * w),
      gg = CONC[1] * k,
      b = CONC[2] * k * (w < 0 ? 1 - 0.03 * w : 1 - 0.02 * w);
    const ru = clamp(cm[1] * 1.6) * 0.7;
    r = lerp(r, 0.16 * k, ru);
    gg = lerp(gg, 0.065 * k, ru);
    b = lerp(b, 0.025 * k, ru);
    const worn = smooth(-0.12, 0.15, cm[5]);
    const sa2 = clamp(cm[2] + worn * (0.15 + 0.25 * clamp(0.5 + cm[4])));
    r = lerp(r, 0.42, sa2);
    gg = lerp(gg, 0.37, sa2);
    b = lerp(b, 0.315, sa2);
    const deep = 1 - 0.3 * smooth(mapH, mapH + 0.5, top - v);
    out[0] = Math.max(0.03, r * deep);
    out[1] = Math.max(0.028, gg * deep);
    out[2] = Math.max(0.025, b * deep);
    return out;
  };
  const wearAt = (v) => 0.6 + 0.4 * clamp(smooth(0.1, 0.6, top - v) * 0.6 + 0.5 * smooth(-0.5, 0.1, cm[5]));
  const chipAt = (a, v) => {
    if (lod > 0) return 0;
    let d = 0;
    for (const c of chips) {
      const q = Math.hypot((wrapA(a - c[0]) * Rb) / c[1], (v - top) / (c[1] * 0.7));
      if (q < 1) d -= c[2] * (1 - q * q);
    }
    return d;
  };
  const bulge = (a) => (lod ? 0 : (ring(a, 1.5, 5) - 0.5) * 0.025);
  g.use('concrete', CONC, 0.9, 0.6);
  g.age = 0.15;
  g.seed = 0.43;
  g.wear = 0;
  g.ao = 1;
  g.aux = 1;
  M.tag(TC.WALL);
  const seg = [96, 64, 16][lod];
  const col = [0, 0, 0];
  const put = (o, a, v, r) => {
    o.p[0] = Math.sin(a) * r;
    o.p[1] = v;
    o.p[2] = Math.cos(a) * r;
    o.n[0] = Math.sin(a);
    o.n[1] = 0;
    o.n[2] = Math.cos(a);
    o.u = a * Rb;
    o.v = v;
  };
  const relAt = (a, v) => (lod ? 0 : CM.at(a * Rb, top - v, cm)[3] * smooth(0.02, 0.1, top - v));
  const surfR = (a, v) => Rb + bulge(a) + chipAt(a, v) + relAt(a, v);
  const nu = [288, 64, 16][lod],
    nr = lod ? 10 : 36,
    bias = lod ? 0 : 0.5;
  const ang = (s) => Math.PI + TAU * s + bias * Math.sin(TAU * s);
  if (lod < 2) {
    const ys = [];
    for (let j = 0; j <= nr; j++) ys.push(top - cham - (dense * j) / nr);
    if (span > dense + 0.05) {
      const m = Math.ceil((span - dense) / 0.4);
      for (let j = 1; j <= m; j++) ys.push(top - cham - dense - ((span - dense) * j) / m);
    }
    ys.push(null);
    ys.reverse();
    const nv = ys.length - 1,
      o = { p: [0, 0, 0], n: [0, 0, 0], u: 0, v: 0 };
    const acc = [0, 0, 0],
      tmp = [0, 0, 0],
      b0 = g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        let a = ang(i / nu),
          v = ys[j] === null ? botAt(a) : ys[j];
        const inner = j > 1 && j < nv && i > 0 && i < nu && ys[j] >= top - cham - dense - 1e-6;
        if (lod === 0 && inner) {
          a += (hash1(i * 977 + j, 21) - 0.5) * 0.5 * (ang((i + 1) / nu) - a);
          v += ((hash1(i * 977 + j, 22) - 0.5) * 0.5 * dense) / nr;
        }
        const vc = Math.max(v, yLo),
          rel = relAt(a, vc);
        put(o, a, v, Rb + bulge(a) + chipAt(a, v) + rel);
        if (lod === 0) {
          const e = 0.02,
            da = e / Rb,
            su = clamp(((relAt(a - da, vc) - relAt(a + da, vc)) / e) * 0.7, -0.2, 0.2);
          o.n[0] += Math.cos(a) * su;
          o.n[2] -= Math.sin(a) * su;
          o.n[1] = clamp(((relAt(a, vc - e) - relAt(a, vc + e)) / e) * 0.7, -0.2, 0.2);
          g.col = colAt(a * Rb, vc, col);
          g.param = wearAt(vc);
        } else {
          acc[0] = acc[1] = acc[2] = 0;
          for (let q = 0; q < 9; q++) {
            colAt(a * Rb + ((q % 3) - 1) * 0.05, vc + (Math.floor(q / 3) - 1) * 0.035, tmp);
            acc[0] += tmp[0] / 9;
            acc[1] += tmp[1] / 9;
            acc[2] += tmp[2] / 9;
          }
          g.col = acc;
          g.param = wearAt(vc);
        }
        g.ao = (0.6 + 0.4 * smooth(-0.05, 0.3, v - gAt(a))) * (1 - clamp(-rel * 25, 0, 0.12));
        g.wear = 0.15 * (1 - smooth(-0.1, 0.2, v - tide(a)));
        g.vert(o.p[0], o.p[1], o.p[2], o.n[0], o.n[1], o.n[2], o.u, o.v);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const p = b0 + j * (nu + 1) + i,
          q = p + nu + 1;
        if ((i + j) & 1) {
          g.tri(p, p + 1, q);
          g.tri(p + 1, q + 1, q);
        } else g.quadI(p, p + 1, q + 1, q);
      }
  } else
    grid(g, nu, 2, (s, t, o, i, j) => {
      const a = s * TAU + Math.PI;
      put(o, a, j === 0 ? botAt(a) : j === 1 ? top - 0.6 : top - cham, Rb);
      const m = [0, 0, 0];
      g.param = j === 2 ? 0.65 : 0.85;
      for (let q = 0; q < 12; q++) {
        colAt((a + ((q % 4) - 1.5) * 0.08) * Rb, top - (j === 2 ? 0.08 : 0.45) - Math.floor(q / 4) * 0.1, col);
        for (let c = 0; c < 3; c++) m[c] += col[c] / 12;
      }
      g.col = m;
    });
  const topCol = (a, r, out) => {
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    const n = fbm3(x * 2.5, 1.3, z * 2.5, 3),
      f = noise3(x * 9, 3, z * 9);
    let k = 1 + 0.5 * (n - 0.5) + 0.2 * (f - 0.5);
    k *= lerp(0.8, 1.0, smooth(0.02, 0.25, r - D.cylR + (n - 0.5) * 0.2));
    k *= 1 - 0.45 * smooth(0.2, 0.95, Math.cos(a - M.crustA) + (n - 0.5) * 0.5);
    let c0 = TOPC[0] * k,
      c1 = TOPC[1] * k,
      c2 = TOPC[2] * k;
    const bi = Math.round((a / TAU) * 12 - 0.5),
      ba = ((bi + 0.5) / 12) * TAU;
    const q = Math.hypot(wrapA(a - ba) * r * 1.5, (r - (D.cylR + 0.08)) * 0.6);
    const ru = (1 - smooth(0.02, 0.14, q)) * 0.55 * (hash1(bi, 3) > 0.4 ? 1 : 0.3);
    out[0] = lerp(c0, 0.2, ru);
    out[1] = lerp(c1, 0.09, ru);
    out[2] = lerp(c2, 0.04, ru);
    return out;
  };
  g.wear = 0;
  g.aux = 0;
  g.age = 0.15;
  g.param = 0.7;
  M.tag(TC.TOP);
  const tmpc = [0, 0, 0];
  const prof =
    lod === 2
      ? [
          [Rb, top - cham],
          [Rb - cham, top],
          [D.cylR - 0.05, top + 0.01],
        ]
      : lod === 1
        ? [
            [Rb, top - cham],
            [Rb - cham, top],
            [D.cylR + 0.2, top + 0.008],
            [D.cylR - 0.05, top + 0.012],
          ]
        : [
            [Rb, top - cham],
            [Rb - cham, top],
            [Rb - 0.15, top + 0.005],
            [Rb - 0.148, top + 0.005],
            [Rb - 0.28, top + 0.009],
            [D.cylR + 0.12, top + 0.012],
            [D.cylR - 0.05, top + 0.012],
          ];
  for (let s = 0; s < prof.length - 1; s++) {
    const [r0, y0] = prof[s],
      [r1, y1] = prof[s + 1],
      dr = r1 - r0,
      dy = y1 - y0,
      L = Math.hypot(dr, dy);
    const outer = lod > 0 || s < 2;
    if (lod === 0 && s === 2) continue;
    const ra = lod === 0 && s === 3 ? r0 + 0.01 : r0;
    grid(g, outer ? nu : seg, 1, (u, t, o) => {
      const a = outer ? ang(u) : u * TAU,
        rr = lerp(ra, r1, t),
        edge = 1 - smooth(0, 0.15, Rb - rr);
      const d = chipAt(a, top - cham) * edge,
        r = rr + d + bulge(a) * edge,
        y = lerp(y0, y1, t) + d * 0.6 - (ra !== r0 ? 0.002 * (1 - t) : 0);
      o.p[0] = Math.sin(a) * r;
      o.p[1] = y;
      o.p[2] = Math.cos(a) * r;
      o.n[0] = (Math.sin(a) * dy) / L;
      o.n[1] = -dr / L;
      o.n[2] = (Math.cos(a) * dy) / L;
      o.u = o.p[0];
      o.v = o.p[2];
      g.col = topCol(a, rr, col);
      if (s === 0 && t === 0) {
        colAt(a * Rb, y0, tmpc);
        for (let c = 0; c < 3; c++) col[c] = lerp(tmpc[c], col[c], 0.5);
      }
      if (d < -0.005) {
        col[0] *= 1.1;
        col[1] *= 1.1;
        col[2] *= 1.1;
      }
    });
  }
  g.ao = 1;
  M.tag(0);
  g.wear = 0;
  g.aux = 0;
  g.param = 0;
}

function pedestal(M) {
  const { g, lod } = M,
    Rc = D.cylR,
    y0 = D.baseTop,
    y1 = D.galBot,
    C = TAU * Rc;
  const rng = M.rng(3);
  const hoopY = Y(566),
    hoopOff = 0.17;
  const la = M.ladderA;
  const brA = [-4, 56, 116, 176, 236, 331].map((d) => d * DEG);
  const ladBr = [Y(526), Y(558), Y(591)];
  const U = (a) => (((a % TAU) + TAU) % TAU) * Rc;
  const W = new Weather(5, C);
  for (const a of brA) {
    W.run(U(a - 0.2), hoopY - 0.32, rng.range(0.3, 0.6), 0.035, rng.range(0.2, 0.4), 0);
    W.run(U(a) + 0.02, hoopY - 0.03, 0.5, 0.05, 0.18, 1);
  }
  for (const y of ladBr) for (const s of [-1, 1]) W.run(U(la + s * 0.2), y - 0.05, rng.range(0.3, 0.6), 0.04, 0.4, 0);
  for (let c = 0; c < 9; c++) {
    const a0 = c === 0 ? 0.35 : c === 1 ? -0.6 : rng() * TAU,
      front = Math.abs(wrapA(a0)) < 1.2,
      kind = rng() < 0.5 ? 0 : 1;
    for (let i = 0; i < 4; i++)
      W.run(
        U(a0) + rng.gauss() * 0.15,
        y1,
        rng.range(0.3, 1.2),
        rng.range(0.03, 0.07),
        (front ? 0.08 : 0.25) * rng.range(0.5, 1.2),
        kind,
      );
  }
  W.spot(U(-14 * DEG), Y(590), 0.3, 0.4, 0.1, 1);
  W.run(U(-27 * DEG), Y(570), 0.8, 0.035, 0.2, 1);
  const w3 = [0, 0, 0],
    soft = lod === 0 ? 0.03 : 0.1;
  const seamY = hoopY - 0.42;
  const colAt = (u, v, out) => {
    const a = u / Rc,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const n = fbm3(ca * 1.5 + 9, v * 1.2, sa * 1.5, 2);
    const vert = noise3(ca * 8, v * 0.6 + 3, sa * 8),
      vert2 = noise3(ca * 20, v * 1.1, sa * 20 + 5);
    W.at(u, v, w3, soft);
    const side = smooth(-0.2, 0.9, Math.cos(a - M.crustA));
    const foot = 1 - smooth(0.0, 0.04 + 0.2 * side * n, v - y0);
    w3[1] = Math.max(w3[1], foot * (0.08 + 0.4 * side));
    w3[0] = Math.max(w3[0], (1 - smooth(0, 0.08 + 0.1 * vert2, v - y0)) * 0.2 * smooth(0.4, 0.7, vert) * side);
    w3[1] = Math.max(w3[1], (smooth(0.6, 0.9, vert) * 0.07 + smooth(0.65, 0.9, vert2) * 0.05) * (0.4 + n));
    w3[1] = Math.max(w3[1], (1 - smooth(0, 0.3, y1 - v)) * 0.15);
    const k = (0.985 + 0.025 * n) * (v < seamY ? 0.99 : 1);
    out[0] = WHITE[0] * k;
    out[1] = WHITE[1] * k;
    out[2] = WHITE[2] * k * (v < seamY ? 0.995 : 1);
    return stain(out, w3, out);
  };
  paint(M, WHITE, 0.18, 0.6, TC.PED);
  g.aux = 1;
  const seg = [112, 64, 20][lod];
  const col = [0, 0, 0];
  const rAt = (v) => Rc * (1 - (0.012 * (v - y0)) / (y1 - y0));
  const ys =
    lod === 0
      ? [
          y0 - 0.02,
          ...[0.03, 0.07, 0.12, 0.18, 0.26, 0.36, 0.48].map((d) => y0 + d),
          seamY - 0.01,
          seamY + 0.01,
          ...[0.15, 0.3, 0.45, 0.6, 0.8, 1.0, 1.2].map((d) => seamY + d).filter((y) => y < y1 - 0.35),
          y1 - 0.3,
          y1 - 0.18,
          y1 - 0.08,
          y1 + 0.01,
        ]
      : lod === 1
        ? [
            y0 - 0.02,
            y0 + 0.08,
            y0 + 0.2,
            y0 + 0.4,
            seamY,
            seamY + 0.3,
            seamY + 0.7,
            y1 - 0.6,
            y1 - 0.3,
            y1 - 0.1,
            y1 + 0.01,
          ]
        : [y0 - 0.02, y0 + 0.3, y1 - 0.4, y1 + 0.01];
  grid(g, seg, ys.length - 1, (s, t, o, i, j) => {
    const a = s * TAU + Math.PI,
      v = ys[j],
      r = rAt(v);
    o.p[0] = Math.sin(a) * r;
    o.p[1] = v;
    o.p[2] = Math.cos(a) * r;
    o.n[0] = Math.sin(a);
    o.n[1] = 0;
    o.n[2] = Math.cos(a);
    o.u = s * C;
    o.v = v;
    g.col = colAt(U(a), v, col);
    g.wear = 0.6 * (1 - smooth(0, 0.2, v - y0)) * smooth(0.5, 0.7, noise3(Math.cos(a) * 3, 7, Math.sin(a) * 3));
  });
  g.ao = 1;
  g.wear = 0;
  g.aux = 0;
  if (lod < 2) {
    paint(M, [0.55, 0.54, 0.52], 0.5, 0.6);
    g.wear = 0.4;
    g.aux = 1;
    revolve(
      g,
      [
        [Rc + 0.07, y0],
        [Rc + 0.07, y0 + 0.022],
        [Rc - 0.01, y0 + 0.026],
      ],
      lod ? 32 : 64,
      lod
        ? null
        : (r, y, a) => {
            const sd = smooth(-0.2, 0.9, Math.cos(wrapA(a) - M.crustA)),
              n = noise3(Math.cos(a) * 4, 2, Math.sin(a) * 4);
            g.col = stain([0.6, 0.59, 0.57], [0.4 * smooth(0.5, 0.8, n), 0.2 + 0.8 * sd, 0], col);
          },
    );
    g.wear = 0;
    g.aux = 0;
    if (lod === 0) {
      iron(M, 0.8);
      for (const a of M.bolts) {
        g.push(chain(T(Math.sin(a) * (Rc + 0.04), y0 + 0.024, Math.cos(a) * (Rc + 0.04)), RX(-Math.PI / 2)));
        bolt(g, 0, 0, 0, 0.016);
        g.pop();
      }
    }
  }
  if (lod < 2) {
    paint(M, scale3(WHITE, 0.95), 0.4, 0.5, CRISP ? TC.RAIL : TC.FIT);
    const hr = Rc + hoopOff,
      n = lod ? 24 : 64,
      a0 = la + 0.3,
      a1 = la + TAU - 0.3;
    const pts = [pol(Rc - 0.01, a0, hoopY)];
    for (let i = 0; i <= n; i++) {
      const a = lerp(a0, a1, i / n);
      pts.push(pol(hr, a, hoopY + (lod ? 0 : Math.sin(a * 2.3) * 0.006)));
    }
    pts.push(pol(Rc - 0.01, a1, hoopY));
    g.tube(lod ? pts : fillet(pts, 0.08, 3), lod ? 0.025 : CRISP ? 0.018 : 0.014, {
      seg: lod ? 4 : CRISP ? 8 : 6,
      caps: false,
    });
    for (const a of brA) {
      if (Math.abs(wrapA(a - la)) < 0.35) continue;
      const top = pol(hr, a, hoopY),
        foot = pol(Rc, a - 0.2, hoopY - 0.3);
      if (lod === 0) rod(g, top, foot, CRISP ? 0.013 : 0.009, 6);
      if (lod === 0) {
        rod(g, top, pol(Rc - 0.01, a, hoopY), CRISP ? 0.013 : 0.009, 6);
        g.in(onRing(Rc - 0.004, a - 0.2, hoopY - 0.3), () => {
          blk(g, -0.04, -0.05, 0, 0.04, 0.05, 0.014, 0.004, 'z');
          iron(M, 0.7);
          bolt(g, 0, 0.03, 0.014, 0.01);
          bolt(g, 0, -0.03, 0.014, 0.01);
        });
        g.in(onRing(Rc - 0.004, a, hoopY), () => blk(g, -0.035, -0.035, 0, 0.035, 0.035, 0.012, 0.004, 'z'));
      }
    }
  }
  const lr = Rc + 0.17,
    lw = 0.19,
    lb = Y(593),
    lt = D.deck;
  g.in(onRing(0, la, 0), () => {
    const LC = CRISP ? [0.15, 0.15, 0.15] : [0.2, 0.2, 0.2],
      LK = CRISP ? TC.LADDER : TC.FIT;
    paint(M, LC, 0.6, 0.55, LK);
    if (lod === 2) {
      for (const s of [-1, 1]) g.bx(s * lw - 0.04, lb, lr - 0.04, s * lw + 0.04, lt, lr + 0.04, { skip: 'Y' });
      return;
    }
    for (const s of [-1, 1]) {
      if (lod === 0) {
        {
          const e = CRISP ? 0.016 : 0.012;
          g.bx(s * lw - e, lb, lr - 0.03, s * lw + e, lt + 0.02, lr + 0.03);
        }
      } else g.bx(s * lw - 0.03, lb, lr - 0.035, s * lw + 0.03, lt, lr + 0.035, { skip: 'Y' });
      for (const y of ladBr) {
        g.bx(s * lw - (CRISP ? 0.018 : 0.014), y - 0.03, Rc - 0.06, s * lw + (CRISP ? 0.018 : 0.014), y + 0.03, lr, {
          skip: 'z',
        });
        if (lod === 0) {
          g.col = [0.1, 0.1, 0.1];
          blk(g, s * lw - 0.05, y - 0.055, Rc - 0.06, s * lw + 0.05, y + 0.055, Rc + 0.01, 0.005, 'z');
          iron(M, 0.7);
          for (const o of [-1, 1]) bolt(g, s * lw + o * 0.033, y, Rc + 0.01, 0.01);
          paint(M, LC, 0.6, 0.55, LK);
        }
      }
    }
    const nr = Math.round((lt - lb) / 0.3);
    for (let i = 0; i < nr; i++) {
      const y = lb + 0.04 + (i * (lt - lb - 0.1)) / nr;
      if (lod === 0 && CRISP) g.bx(-lw, y - 0.019, lr - 0.017, lw, y + 0.019, lr + 0.017, { skip: 'xX' });
      else if (lod === 0) rod(g, [-lw, y, lr], [lw, y, lr], 0.016, 6);
      else if (i % 2 === 0) g.bx(-lw, y - 0.03, lr - 0.03, lw, y + 0.03, lr + 0.03);
    }
  });
  if (lod === 0) {
    plain(M, [0.08, 0.08, 0.08], 0.6);
    const a = la - 0.4;
    g.tube([[...pol(Rc + 0.03, a, y0)], pol(Rc + 0.03, a, y1 - 0.1), pol(Rc + 0.12, a, y1 - 0.02)], 0.018, {
      seg: lod ? 4 : 6,
      caps: false,
    });
    if (lod === 0) {
      zinc(M);
      for (let y = y0 + 0.3; y < y1 - 0.2; y += 0.55)
        g.in(onRing(Rc, a, y), () => g.bx(-0.04, -0.015, -0.01, 0.04, 0.015, 0.052, { skip: 'z' }));
    }
  }
  if (lod < 2)
    g.in(onRing(Rc - 0.02, 205 * DEG, y0 + 0.55), () => {
      plain(M, [0.45, 0.46, 0.45], 0.5);
      blk(g, -0.16, -0.2, 0, 0.16, 0.2, 0.14, 0.015, 'z');
      plain(M, [0.05, 0.05, 0.05], 0.6);
      rod(g, [0.05, -0.2, 0.06], [0.05, -0.56, 0.06], 0.02, 6);
    });
}

function gallery(M) {
  const { g, lod } = M,
    rng = M.rng(5);
  const corners = [];
  for (let k = 0; k < 8; k++) corners.push(M.galRot - 22.5 * DEG + k * 45 * DEG);
  const Rg = D.galR,
    yb = D.galBot,
    yt = D.deck;
  const col = [0, 0, 0];
  paint(M, WHITE, 0.25, 0.55, TC.FASCIA);
  const fw = [];
  for (let k = 0; k < 8; k++) {
    const W = new Weather(k);
    for (let i = 0; i < 3; i++)
      W.run(rng.range(0.1, 1.1), yt + 0.03, rng.range(0.12, 0.3), 0.05, rng.range(0.05, 0.15), rng() < 0.5 ? 0 : 1);
    W.run(0.03, yt + 0.03, 0.3, 0.07, rng.range(0.15, 0.3), 0);
    W.run(1.2, yt + 0.03, 0.3, 0.07, rng.range(0.1, 0.25), 0);
    fw.push(W);
  }
  const w3 = [0, 0, 0];
  const prof =
    lod === 0
      ? [
          [Rg - 0.03, yb - 0.03],
          [Rg, yb - 0.005],
          [Rg, yt + 0.03],
          [Rg - 0.02, yt + 0.04],
          [Rg - 0.02, yt],
        ]
      : [
          [Rg, yb - 0.03],
          [Rg, yt + 0.02],
        ];
  facets(g, corners, prof, {
    nu: lod === 0 ? 16 : lod === 1 ? 6 : 1,
    nv: lod === 0 ? 0.09 : lod === 1 ? 0.14 : 0,
    fn: (k, u, t, o, s, am, w) => {
      fw[k].at(u * w, o.p[1], w3, lod ? 0.1 : 0.02);
      w3[1] = Math.max(w3[1], 0.1 * (1 - t));
      g.col = stain(WHITE, w3, col);
    },
  });
  const ring = (r, y) => corners.map((a) => pol(r, a, y));
  paint(M, [0.62, 0.62, 0.6], 0.5, 0.6, TC.UNDER);
  poly3(g, ring(Rg - (lod ? 0 : 0.03), yb - 0.03), [0, -1, 0]);
  g.ao = 1;
  if (lod === 0) {
    for (let k = 0; k < 8; k++) {
      const a0 = corners[k],
        a1 = a0 + 45 * DEG;
      paint(M, WHITE, 0.55, 0.7, TC.DECK);
      grid(g, 8, 6, (u, t, o) => {
        const r = lerp(Rg - 0.02, 0.85, t);
        const A = pol(r, a0, yt),
          B = pol(r, a1, yt);
        o.p[0] = lerp(A[0], B[0], u);
        o.p[1] = yt;
        o.p[2] = lerp(A[2], B[2], u);
        o.n[0] = 0;
        o.n[1] = 1;
        o.n[2] = 0;
        o.u = o.p[0];
        o.v = o.p[2];
        const n = fbm3(o.p[0] * 3, 2, o.p[2] * 3, 3);
        const walk = Math.exp(-((t - 0.45) ** 2) / 0.05);
        w3[0] = smooth(0.55, 0.8, n) * 0.25;
        w3[1] = 0.15 + 0.2 * walk * n + 0.2 * smooth(0.75, 1, t);
        w3[2] = 0;
        g.col = stain([0.6, 0.6, 0.58], w3, col);
        g.wear = 0.5 + 0.35 * walk;
      });
    }
    g.wear = 0;
  } else {
    paint(M, [0.52, 0.52, 0.5], 0.5, 0.7, TC.DECK);
    poly3(g, ring(Rg, yt), [0, 1, 0]);
  }
  if (lod < 2)
    g.in(chain(onRing(D.cylR + 0.17, M.ladderA, yt), S(0.85, 1, 0.8)), () => {
      M.tag(0);
      g.use('dark', [0.02, 0.02, 0.02]);
      g.quad([-0.27, 0.004, 0.2], [0.27, 0.004, 0.2], [0.27, 0.004, -0.2], [-0.27, 0.004, -0.2]);
      paint(M, WHITE, 0.5, 0.6);
      g.bx(-0.3, 0, 0.2, 0.3, 0.05, 0.23, { skip: 'y' });
      g.bx(-0.3, 0, -0.23, 0.3, 0.05, -0.2, { skip: 'y' });
      g.bx(-0.3, 0, -0.2, -0.27, 0.05, 0.2, { skip: 'y' });
      g.bx(0.27, 0, -0.2, 0.3, 0.05, 0.2, { skip: 'y' });
    });
  const Rr = Rg - 0.03,
    rh = D.railH;
  const rails = [rh, rh * 0.56, rh * 0.14];
  paint(M, WHITE, 0.18, 0.5, CRISP ? TC.RAIL : TC.FIT);
  for (let k = 0; k < 8; k++) {
    const a = corners[k];
    g.in(onRing(Rr, a, yt), () => {
      if (lod === 0) {
        g.in(chain(RX((hash1(k, 31) - 0.5) * (CRISP ? 0.008 : 0.02)), RY(Math.PI / 4)), () =>
          g.bx(-0.022, 0, -0.022, 0.022, rh + (CRISP ? 0.02 : 0.012), 0.022, { skip: 'y' }),
        );
        if (k === 7)
          g.in(chain(T(0, 0, 0.035), RY(Math.PI / 4)), () => g.bx(-0.022, yb - yt + 0.02, -0.022, 0.022, 0.02, 0.022));
        blk(g, -0.06, 0, -0.08, 0.06, 0.012, 0.02, 0.003, 'y');
        iron(M, 0.7);
        g.push(chain(T(0, 0.012, -0.06), RX(-Math.PI / 2)));
        bolt(g, -0.035, 0, 0, 0.012);
        bolt(g, 0.035, 0, 0, 0.012);
        g.pop();
      } else {
        const e = lod === 1 ? 0.035 : 0.05;
        g.bx(-e, 0, -e, e, rh, e, { skip: 'y' });
      }
    });
  }
  for (let i = 0; i < 3; i++) {
    if (lod === 2 && i > 1) break;
    const y = yt + rails[i],
      r = CRISP ? (i === 0 ? 0.019 : 0.016) : i === 0 ? 0.013 : 0.011;
    if (lod === 0) {
      const pts = [];
      for (let k = 0; k <= 8; k++) pts.push(pol(Rr, corners[k % 8] + (k === 8 ? TAU : 0), y));
      const mid = (k) => {
        const m = mad(pts[k], sub(pts[k + 1], pts[k]), 0.5);
        m[1] -= (0.004 + 0.012 * hash1(k * 3 + i, 41)) * (CRISP ? 0.3 : 1);
        return m;
      };
      const m0 = mid(0),
        loop = [m0];
      for (let k = 1; k <= 8; k++) {
        loop.push(pts[k]);
        loop.push(k < 8 ? mid(k) : m0);
      }
      g.tube(fillet(loop, CRISP ? 0.04 : 0.06, 3), r, { seg: CRISP ? 8 : 6, caps: false });
    } else
      for (let k = 0; k < 8; k++) {
        const A = pol(Rr, corners[k], y),
          B = pol(Rr, corners[(k + 1) % 8], y);
        if (lod === 1) g.beam(A, B, i === 0 ? 0.065 : 0.055, 0.06, [0, 1, 0]);
        else g.beam(A, B, 0.09, 0.09, [0, 1, 0]);
      }
  }
  const doorA = M.upRot + M.doorFace * 45 * DEG;
  const clear = Math.abs(wrapA(doorA - 86 * DEG)) < 30 * DEG;
  const pa = (clear ? 100 : 86) * DEG,
    pr = R(64) + (clear ? 0.03 : 0),
    pturn = clear ? -20 * DEG : 0;
  solar(M, pa, pr, Y(489), 0.5, 0.44, 10 * DEG, pturn, 0.4);
  solar(M, -54 * DEG, 1.22, yt + 0.25, 0.32, 0.48, 8 * DEG, 38 * DEG, 0.16, true);
  if (lod === 0) {
    plain(M, [0.2, 0.2, 0.2], 0.55);
    const onFace = (a, y, off = 0.012) => {
      const rel = wrapA(a - M.upRot),
        k = Math.round(rel / (45 * DEG)),
        d = rel - k * 45 * DEG;
      return pol(D.upA / Math.cos(d) + off, a, y);
    };
    const ga = M.upRot + (M.doorFace === 3 ? 4 : 3) * 45 * DEG + 6 * DEG;
    const P = [
      pol(pr - 0.08, pa, Y(493)),
      pol(1.52, pa + 1 * DEG, yt + 0.3),
      pol(1.36, pa + 3 * DEG, yt + 0.08),
      pol(1.28, pa + 8 * DEG, yt + 0.012),
    ];
    for (let a = pa + 18 * DEG; a < ga - 14 * DEG; a += 10 * DEG)
      P.push(pol(1.26 + 0.03 * Math.sin(a * 5), a, yt + 0.012));
    P.push(pol(1.18, ga - 8 * DEG, yt + 0.012), pol(1.04, ga - 3 * DEG, yt + 0.012), onFace(ga, yt + 0.03));
    g.tube(spline(P, 36), 0.009, { seg: 5, caps: false });
    g.in(onRing(D.upA, ga, yt), () => {
      plain(M, [0.3, 0.29, 0.27], 0.6);
      blk(g, -0.05, 0, -0.01, 0.05, 0.08, 0.05, 0.008, 'zy');
    });
    const P2 = [
      pol(1.18, -54 * DEG, yt + 0.2),
      pol(1.1, -50 * DEG, yt + 0.012),
      pol(1.04, -40 * DEG, yt + 0.012),
      onFace(-28 * DEG, yt + 0.03),
      onFace(-21 * DEG, yt + 0.05),
      onFace(-8 * DEG, yt + 0.04),
      onFace(3 * DEG, yt + 0.03),
    ];
    g.tube(spline(P2, 20), 0.009, { seg: 5, caps: false });
    g.in(onRing(D.upA, M.upRot + 4 * DEG, yt), () => {
      plain(M, [0.3, 0.28, 0.25], 0.6);
      blk(g, -0.04, 0, -0.01, 0.04, 0.07, 0.04, 0.008, 'zy');
    });
    g.in(onRing(D.upA / Math.cos(22.5 * DEG), M.upRot + 22.5 * DEG, yt), () => {
      plain(M, [0.22, 0.22, 0.22], 0.6);
      rod(g, [0, 0, 0.03], [0, 0.24, 0.03], 0.02, 8, true);
      rod(g, [0, 0.22, 0.03], [0, 0.26, 0.03], 0.028, 8, true);
    });
    plain(M, [0.12, 0.12, 0.12], 0.55);
    const P3 = [
      onFace(6 * DEG, yt + 0.04),
      pol(1.02, 9 * DEG, yt + 0.012),
      pol(1.14, 14 * DEG, yt + 0.012),
      pol(1.1, 20 * DEG, yt + 0.012),
      pol(1.0, 23 * DEG, yt + 0.05),
    ];
    g.tube(spline(P3, 16), 0.008, { seg: 5, caps: false });
    g.in(onRing(D.upA, M.upRot - 45 * DEG, yt), () => {
      plain(M, [0.14, 0.13, 0.12], 0.6);
      blk(g, -0.01, 0.07, -0.01, 0.07, 0.15, 0.04, 0.008, 'z');
      rod(g, [0.03, 0, 0.02], [0.03, 0.08, 0.02], 0.01, 5);
    });
    g.in(onRing(D.upA, M.upRot + (M.doorFace === 4 ? 3 : 4) * 45 * DEG, yt), () => {
      plain(M, [0.4, 0.4, 0.38], 0.6);
      blk(g, -0.2, 0, -0.01, 0.1, 0.22, 0.16, 0.01, 'zy');
      plain(M, [0.1, 0.1, 0.1], 0.6);
      rod(g, [0.1, 0.1, 0.08], [0.3, 0.1, 0.08], 0.015, 5);
    });
  }
}

function solar(M, a, r, y, w, h, tilt, turn, reach = 0.22, dark = false) {
  const { g, lod } = M;
  g.in(chain(onRing(r, a, y), RY(turn)), () => {
    const dy = D.deck - y;
    g.in(RX(-tilt), () => {
      const t = 0.03,
        f = 0.02;
      if (lod === 2) {
        plain(M, [0.03, 0.035, 0.05], 0.3);
        g.bx(-w / 2, -h / 2, -t, w / 2, h / 2, 0);
        return;
      }
      plain(M, dark ? [0.1, 0.1, 0.11] : [0.3, 0.3, 0.3], 0.6);
      g.bx(-w / 2, -h / 2, -t, w / 2, h / 2, -0.008);
      if (dark) plain(M, [0.5, 0.5, 0.52], 0.4, 0.3);
      else plain(M, [0.3, 0.3, 0.31], 0.4, 0.5);
      g.bx(-w / 2, -h / 2, -t, w / 2, -h / 2 + f, 0.006);
      g.bx(-w / 2, h / 2 - f, -t, w / 2, h / 2, 0.006);
      g.bx(-w / 2, -h / 2 + f, -t, -w / 2 + f, h / 2 - f, 0.006);
      g.bx(w / 2 - f, -h / 2 + f, -t, w / 2, h / 2 - f, 0.006);
      const x0 = -w / 2 + f,
        x1 = w / 2 - f,
        y0 = -h / 2 + f,
        y1 = h / 2 - f;
      const cell = dark ? [0.03, 0.035, 0.07] : [0.02, 0.022, 0.03];
      if (lod === 0) {
        plain(M, dark ? [0.08, 0.08, 0.1] : [0.12, 0.13, 0.15], 0.4);
        g.quad([x0, y0, -0.004], [x1, y0, -0.004], [x1, y1, -0.004], [x0, y1, -0.004]);
        const nx = Math.max(2, Math.round((x1 - x0) / 0.1)),
          ny = Math.max(2, Math.round((y1 - y0) / 0.1)),
          cw = (x1 - x0) / nx,
          chh = (y1 - y0) / ny,
          e = 0.002;
        const rr = makeRng(Math.round(a * 100) + 500);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            g.use('glass', scale3(cell, 0.85 + 0.3 * rr()), 0.1, dark ? 1 : 0.55);
            g.seed = 0.3;
            const cx = x0 + i * cw,
              cy = y0 + j * chh;
            g.quad(
              [cx + e, cy + e, -0.001],
              [cx + cw - e, cy + e, -0.001],
              [cx + cw - e, cy + chh - e, -0.001],
              [cx + e, cy + chh - e, -0.001],
              [
                [0.4, 0.4],
                [0.5, 0.4],
                [0.5, 0.5],
                [0.4, 0.5],
              ],
            );
          }
        plain(M, [0.04, 0.04, 0.04], 0.5);
        g.bx(-0.05, h * 0.15, -t - 0.025, 0.05, h * 0.3, -t);
      } else {
        g.use('glass', cell, 0.1, 0.55);
        g.quad(
          [x0, y0, 0],
          [x1, y0, 0],
          [x1, y1, 0],
          [x0, y1, 0],
          [
            [0.3, 0.3],
            [0.7, 0.3],
            [0.7, 0.7],
            [0.3, 0.7],
          ],
        );
      }
    });
    const ct = Math.cos(tilt),
      st = Math.sin(tilt),
      out = reach > 0.3;
    plain(M, out ? [0.16, 0.16, 0.17] : [0.1, 0.1, 0.11], 0.55, 0.3);
    for (const s of [-1, 1]) {
      const x = s * w * 0.36;
      const lo = [x, -h * 0.4 * ct, h * 0.4 * st - 0.04],
        hi = [x, h * 0.35 * ct, -h * 0.35 * st - 0.04];
      const sw = (out ? [0.026, 0.04, 0.08] : [0.03, 0.05, 0.1])[lod];
      const f1 = [x, dy, out ? hi[2] - reach * 0.7 : lo[2]],
        f2 = [x, dy, hi[2] - reach];
      g.beam(out ? hi : lo, f2, sw, sw, [1, 0, 0]);
      if (lod < 2) g.beam(out ? [x, hi[1] - 0.12, hi[2] + 0.03] : lo, f1, sw, sw, [1, 0, 0]);
      if (lod === 0) {
        g.beam([x, dy + 0.015, f1[2] + 0.04], [x, dy + 0.015, f2[2] - 0.04], 0.03, 0.03);
        g.beam(lo, hi, 0.03, 0.02, [1, 0, 0]);
        if (out) g.beam(lo, [x, lo[1], -0.16], 0.03, 0.03, [1, 0, 0]);
      }
    }
  });
}

function house(M) {
  const { g, lod } = M,
    rng = M.rng(6);
  const A = D.upA,
    Rc = A / OCT,
    y0 = D.deck,
    y1 = D.upTop,
    fw = 2 * A * Math.tan(22.5 * DEG);
  const corners = [];
  for (let k = 0; k < 8; k++) corners.push(M.upRot - 22.5 * DEG + k * 45 * DEG);
  M.corners = corners;
  const col = [0, 0, 0],
    w3 = [0, 0, 0];
  const Ws = [];
  for (let k = 0; k < 8; k++) {
    const W = new Weather(10 + k),
      front = k === 0 || k === 1 || k === 7;
    const n = front ? 3 : 5;
    for (let i = 0; i < n; i++)
      W.run(
        rng.range(0.05, fw - 0.05),
        y1 - 0.08,
        rng.range(0.3, 1.1),
        rng.range(0.03, 0.06),
        (front ? 0.09 : 0.25) * rng.range(0.6, 1.3),
        rng() < 0.35 ? 0 : 1,
      );
    if (hasVent(k) && k !== M.doorFace)
      for (const s of [-1, 1]) W.run(fw / 2 + s * 0.17, y1 - 0.2, rng.range(0.4, 0.8), 0.04, front ? 0.15 : 0.3, 1);
    if (k === 0) {
      W.spot(fw / 2 - 0.02, y0 + 0.08, 0.2, 0.14, 0.4, 0);
      W.spot(fw / 2 + 0.1, y0 + 0.05, 0.2, 0.12, 0.3, 1);
    }
    if (k === 7) W.spot(fw * 0.53, y0 + 0.1, 0.12, 0.12, 0.5, 1);
    if (k === M.doorFace) {
      W.run(fw * 0.2, y0 + 1.2, 0.6, 0.03, 0.6, 0);
      W.run(fw * 0.2, y0 + 0.5, 0.4, 0.03, 0.6, 0);
    }
    Ws.push({ W, foot: rng.range(0.6, 1.3) * (k === 7 || k === 6 ? 1.5 : 1), tone: rng.range(0.985, 1.01) });
  }
  const colAt = (k, u, v, out) => {
    const F = Ws[k];
    F.W.at(u, v, w3, lod ? 0.08 : 0.02);
    const n = noise3(u * 5 + k * 3, v * 3, 1.7),
      n2 = noise3(u * 14 + k, v * 1.2, 4.1);
    const h = v - y0;
    const foot = 1 - smooth(0.0, (0.07 + 0.15 * n) * F.foot, h);
    w3[1] = Math.max(w3[1], foot * 0.2);
    w3[0] = Math.max(w3[0], foot * smooth(0.5, 0.8, n2) * 0.3 * F.foot);
    w3[1] = Math.max(w3[1], smooth(0.6, 0.9, n2) * 0.05);
    const e = Math.min(u, fw - u);
    w3[1] = Math.max(w3[1], (1 - smooth(0, 0.04, e)) * 0.1);
    out[0] = WHITE[0] * F.tone;
    out[1] = WHITE[1] * F.tone;
    out[2] = WHITE[2] * F.tone;
    return stain(out, w3, out);
  };
  for (let k = 0; k < 8; k++) {
    const am = M.upRot + k * 45 * DEG;
    g.in(onRing(A, am, 0), () => {
      paint(M, WHITE, 0.15 + 0.08 * M.expo(am), 0.55, TC.HOUSE);
      g.seed = 0.1 + k * 0.11;
      const nu = [12, 6, 1][lod],
        nv = [18, 8, 2][lod];
      grid(g, nu, nv, (s, t, o) => {
        const tt = lod === 0 ? t * t * 0.4 + t * 0.6 : t;
        const u = s * fw,
          v = lerp(y0, y1, tt);
        o.p[0] = u - fw / 2;
        o.p[1] = v;
        o.p[2] = 0;
        o.n[0] = 0;
        o.n[1] = 0;
        o.n[2] = 1;
        o.u = u;
        o.v = v;
        g.col = colAt(k, u, v, col);
        g.wear = 0.9 * (1 - smooth(0, 0.2, v - y0)) * smooth(0.5, 0.7, noise3(u * 4 + k * 9, 3, 1));
      });
      g.ao = 1;
      g.wear = 0;
      if (hasVent(k) && k !== M.doorFace) vent(M, 0, y1 - 0.15, 0.34, 0.07);
      if (k === M.doorFace) g.in(S(1, 1, 0.6), () => door(M, fw, y0, y1));
      if (k === 6 && k !== M.doorFace && lod < 2) {
        vent(M, 0.1, y0 + 0.35, 0.22, 0.14);
      }
      if (k === 4 && k !== M.doorFace && lod < 2) {
        plain(M, [0.05, 0.12, 0.08], 0.5);
        blk(g, -0.2, y0 + 1.25, 0, 0.2, y0 + 1.4, 0.012, 0.004, 'z');
      }
    });
  }
  paint(M, WHITE, 0.4, 0.55);
  if (lod < 2) {
    facets(g, corners, [
      [Rc - 0.01, y1 - 0.095],
      [Rc + 0.03, y1 - 0.08],
      [Rc + 0.035, y1 - 0.075],
      [Rc + 0.035, y1 - 0.035],
      [Rc + 0.01, y1 + 0.0],
      [D.lanA0 / OCT, D.lanBot],
      [Rc - 0.03, D.lanBot + 0.01],
    ]);
    paint(M, [0.7, 0.69, 0.66], 0.6, 0.6);
    g.wear = 0.4;
    facets(g, corners, [
      [Rc + 0.015, y0],
      [Rc + 0.015, y0 + 0.035],
      [Rc - 0.01, y0 + 0.045],
    ]);
    g.wear = 0;
  } else
    facets(g, corners, [
      [Rc, y1 - 0.1],
      [Rc + 0.04, y1 - 0.09],
      [Rc + 0.04, y1],
      [D.lanA0 / OCT - 0.01, D.lanBot + 0.01],
    ]);
}

const hasVent = (k) => k === 1 || k === 5;

function vent(M, x, y, w, h) {
  const { g, lod } = M;
  if (lod === 2) return;
  paint(M, scale3(WHITE, 0.97), 0.4, 0.55);
  blk(g, x - w / 2 - 0.015, y + h / 2, 0, x + w / 2 + 0.015, y + h / 2 + 0.02, 0.03, 0.004, 'z');
  plain(M, [0.25, 0.25, 0.25], 0.8);
  g.ao = 0.6;
  g.quad(
    [x - w / 2, y - h / 2, 0.004],
    [x + w / 2, y - h / 2, 0.004],
    [x + w / 2, y + h / 2, 0.004],
    [x - w / 2, y + h / 2, 0.004],
  );
  g.ao = 1;
  if (lod === 0) {
    paint(M, scale3(WHITE, 0.92), 0.4, 0.55);
    const n = Math.max(2, Math.round(h / 0.025));
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      g.quad(
        [x - w / 2, yy - 0.01, 0.018],
        [x + w / 2, yy - 0.01, 0.018],
        [x + w / 2, yy + 0.01, 0.004],
        [x - w / 2, yy + 0.01, 0.004],
      );
    }
    g.bx(x - w / 2 - 0.015, y - h / 2 - 0.01, 0, x - w / 2, y + h / 2, 0.02, { skip: 'z' });
    g.bx(x + w / 2, y - h / 2 - 0.01, 0, x + w / 2 + 0.015, y + h / 2, 0.02, { skip: 'z' });
  }
}

function door(M, fw, y0, y1) {
  const { g, lod } = M;
  if (lod === 2) return;
  const w = Math.min(0.56, fw - 0.14),
    b = y0 + 0.16,
    t = y1 - 0.2;
  paint(M, scale3(WHITE, 0.95), 0.45, 0.55, TC.DOOR);
  blk(g, -w / 2 - 0.03, b - 0.03, 0, w / 2 + 0.03, t + 0.03, 0.02, 0.006, 'z');
  plain(M, [0.08, 0.08, 0.08], 0.8);
  g.quad(
    [-w / 2 - 0.006, b - 0.006, 0.022],
    [w / 2 + 0.006, b - 0.006, 0.022],
    [w / 2 + 0.006, t + 0.006, 0.022],
    [-w / 2 - 0.006, t + 0.006, 0.022],
  );
  paint(M, scale3(WHITE, 0.98), 0.45, 0.55, TC.DOOR);
  blk(g, -w / 2, b, 0.015, w / 2, t, 0.04, 0.008, 'z');
  g.bx(-w / 2 - 0.06, t + 0.05, 0, w / 2 + 0.06, t + 0.07, 0.07, { skip: 'z' });
  if (lod === 0) {
    for (const y of [b + 0.25, t - 0.25]) {
      rod(g, [-w / 2 - 0.02, y - 0.07, 0.045], [-w / 2 - 0.02, y + 0.07, 0.045], 0.016, 8, true);
      blk(g, -w / 2 - 0.02, y - 0.025, 0.04, -w / 2 + 0.22, y + 0.025, 0.052, 0.004, 'z');
    }
    zinc(M, 0.5);
    for (const y of [b + 0.3, (b + t) / 2, t - 0.3]) {
      blk(g, w / 2 - 0.14, y - 0.015, 0.04, w / 2 + 0.04, y + 0.015, 0.065, 0.005, 'z');
      bolt(g, w / 2 - 0.02, y, 0.065, 0.018);
    }
    g.tube(
      fillet(
        [
          [0.02, (b + t) / 2 - 0.25, 0.04],
          [0.02, (b + t) / 2 - 0.25, 0.09],
          [0.02, (b + t) / 2 - 0.1, 0.09],
          [0.02, (b + t) / 2 - 0.1, 0.04],
        ],
        0.02,
        2,
      ),
      0.01,
      { seg: 6 },
    );
    plain(M, [0.5, 0.38, 0.15], 0.4, 1);
    g.bx(w / 2 - 0.02, (b + t) / 2 - 0.09, 0.06, w / 2 + 0.02, (b + t) / 2 - 0.04, 0.08);
  }
}

const CHART = [
  [75, 'red'],
  [179, 'green'],
  [181.5, 'clear'],
  [225, 'red'],
  [320.5, 'green'],
  [335, 'clear'],
  [360, 'red'],
];
const charted = (b) => (CHART.find((s) => b < s[0]) || CHART[0])[1];
function lantern(M) {
  const { g, lod } = M,
    rng = M.rng(7);
  const r0 = D.lanA0 / OCT,
    r1 = D.lanA1 / OCT,
    y0 = D.lanBot,
    y1 = D.lanTop;
  const SECT = ['clear', 'clear', 'green', 'clear', 'blind', 'clear', 'red', 'red'];
  if (M.bearing) for (let k = 2; k < 7; k++) SECT[k] = charted((M.bearing(M.upRot + k * 45 * DEG) + 180) % 360);
  const TINT = {
    clear: [0.006, 0.03, 0.032],
    green: [0.008, 0.07, 0.035],
    red: [0.25, 0.012, 0.015],
    blind: [0.02, 0.02, 0.02],
  };
  M.sect = SECT.map((s) => ['clear', 'green', 'red', 'blind'].indexOf(s));
  const col = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const a0 = M.corners[k],
      a1 = a0 + 45 * DEG,
      am = a0 + 22.5 * DEG;
    const A = pol(r0, a0, y0),
      B = pol(r0, a1, y0),
      C = pol(r1, a1, y1),
      Dd = pol(r1, a0, y1);
    const n = norm(cross(sub(B, A), sub(Dd, A)));
    const kind = SECT[k],
      tint = TINT[kind];
    const lensU = rng.range(0.3, 0.7),
      sd = rng();
    if (kind === 'blind') {
      paint(M, [0.03, 0.03, 0.03], 0.5, 0.6);
      g.quad(A, B, C, Dd);
      continue;
    }
    g.use('plain', tint, 0.12, 0);
    g.seed = sd;
    g.age = 0.3;
    g.wear = 0;
    M.tag(TC.GLASS);
    const nu = [12, 4, 1][lod],
      nv = [6, 2, 1][lod];
    grid(g, nu, nv, (s, t, o) => {
      for (let c = 0; c < 3; c++) o.p[c] = lerp(lerp(A[c], B[c], s), lerp(Dd[c], C[c], s), t);
      o.n[0] = n[0];
      o.n[1] = n[1];
      o.n[2] = n[2];
      o.u = 0.05 + s * 0.8;
      o.v = 0.05 + t * 0.4;
      let k2 = 1;
      if (lod < 2) {
        const lens = Math.exp(-((s - 0.5) ** 2) / 0.03) * (0.6 + 0.4 * Math.sin(t * 18));
        const far = Math.exp(-((s - lensU * 0.6) ** 2) / 0.01);
        const edge = smooth(0, 0.15, Math.min(s, 1 - s)) * 0.5 + 0.5;
        k2 = (0.55 + 1.3 * lens * (kind === 'clear' ? 1 : 0.5) + 0.8 * far) * edge * (0.6 + 0.5 * (1 - t));
        if (kind === 'red' && k === 7) k2 *= smooth(0.05, 0.3, s) * 1.1;
      }
      col[0] = Math.min(0.9, tint[0] * k2);
      col[1] = Math.min(0.9, tint[1] * k2);
      col[2] = Math.min(0.9, tint[2] * k2);
      g.col = col;
    });
    g.ao = 1;
    M.tag(0);
  }
  if (lod < 2) {
    paint(M, [0.04, 0.05, 0.05], 0.4, 0.5);
    for (let k = 0; k < 8; k++) {
      const a = M.corners[k];
      g.beam(pol(r0 + 0.005, a, y0), pol(r1 + 0.005, a, y1), 0.035, 0.03, pol(1, a, 0));
    }
    facets(g, M.corners, [
      [r0 + 0.012, y0 - 0.01],
      [r0 + 0.03, y0 + 0.025],
    ]);
    facets(g, M.corners, [
      [r1 + 0.0, y1 - 0.03],
      [r1 + 0.015, y1 + 0.01],
    ]);
  }
}

const ROOF_T = [0.62, 0.88, 1.0];
function roof(M) {
  const { g, lod } = M,
    rng = M.rng(8);
  const A = D.eaveA,
    Re = A / OCT,
    ye = D.eaveY,
    ya = D.apexY;
  const neckR = R(3.6),
    yN = ya - (ya - ye) * (neckR / Re);
  const pt = (t, a, lift = 0) => {
    const r = lerp(Re, neckR, t) - 0.045 * Math.sin(Math.PI * Math.pow(t, 0.8));
    const kick = 0.02 * Math.pow(1 - t, 6);
    return pol(r + kick + lift * 0.7, a, lerp(ye, yN, t) + lift * 0.7);
  };
  const nAt = (t, am) => {
    const p = pt(Math.max(t - 0.03, 0), am),
      q = pt(Math.min(t + 0.03, 1), am);
    const dr = (Math.hypot(q[0], q[2]) - Math.hypot(p[0], p[2])) * OCT,
      dy = q[1] - p[1],
      l = Math.hypot(dr, dy);
    return pol(dy / l, am, -dr / l);
  };
  const col = [0, 0, 0];
  const slopeL = Math.hypot((Re - neckR) * OCT, yN - ye);
  const tones = [];
  for (let k = 0; k < 8; k++) tones.push([rng.range(0.93, 1.07), rng.range(-0.1, 0.1), rng()]);
  tones[7][0] = ROOF_T[0];
  tones[0][0] = ROOF_T[1];
  tones[1][0] = ROOF_T[2];
  tones[7][1] = tones[0][1] = tones[1][1] = 0;
  const r1 = D.lanA1 / OCT;
  paint(M, [0.02, 0.06, 0.035], 0.5, 0.6, TC.RFIT);
  facets(g, M.corners, [
    [r1 - 0.03, D.lanTop - 0.01],
    [Re + 0.025, ye - 0.06],
  ]);
  g.ao = 1;
  paint(M, [0.08, 0.2, 0.12], 0.3, 0.55, TC.RFIT);
  g.param = 0;
  facets(
    g,
    M.corners,
    lod < 2
      ? [
          [Re + 0.02, ye - 0.065],
          [Re + 0.035, ye - 0.055],
          [Re + 0.035, ye - 0.03],
          [Re + 0.03, ye - 0.005],
          [Re + 0.02, ye],
          [Re - 0.04, ye + 0.01],
        ]
      : [
          [Re + 0.02, ye - 0.06],
          [Re + 0.025, ye],
          [Re - 0.04, ye + 0.01],
        ],
    {
      fn:
        lod < 2
          ? (k, u, t, o, s) => {
              g.col = s >= 3 || (s === 2 && t > 0.5) ? scale3(GREEN, 0.6) : [0.08, 0.2, 0.12];
            }
          : null,
    },
  );
  for (let k = 0; k < 8; k++) {
    const a0 = M.corners[k],
      a1 = a0 + 45 * DEG,
      am = a0 + 22.5 * DEG;
    const [tone, hue, sd] = tones[k];
    const ex = M.expo(am);
    const tn = tone * (k === 7 || k < 2 ? 1 : 0.94 + 0.1 * ex);
    const base = [GREEN[0] * tn * (1 + hue), GREEN[1] * tn, GREEN[2] * tn * (1 - hue)];
    paint(M, base, 0.2 + 0.15 * ex, 0.6, TC.ROOF);
    g.param = 0;
    g.seed = sd;
    const nu = [8, 4, 1][lod],
      nv = [14, 6, 3][lod];
    const P0 = pt(0, a0),
      P1 = pt(0, a1),
      P2 = pt(1, a0);
    const n = norm(cross(sub(P1, P0), sub(P2, P0)));
    grid(g, nu, nv, (s, t, o) => {
      const tt = lod === 0 ? Math.pow(t, 1.3) : t;
      const L = pt(tt, a0),
        Rr = pt(tt, a1);
      if (t === 0) {
        L[1] -= 0.012;
        Rr[1] -= 0.012;
      }
      for (let c = 0; c < 3; c++) o.p[c] = lerp(L[c], Rr[c], s);
      let bulge = 0;
      if (lod === 0) bulge = (noise3(s * 3 + k * 4, tt * 4, 2.2) - 0.5) * 0.01 * Math.sin(s * Math.PI);
      const nn = nAt(tt, am);
      for (let c = 0; c < 3; c++) {
        o.p[c] += n[c] * bulge;
        o.n[c] = nn[c];
      }
      o.u = s;
      o.v = tt * slopeL;
      const run = noise3(s * 9 + k * 7.3, tt * 1.2, 0.3),
        broad = noise3(s * 2 + k * 3.1, tt * 2.5, 5.5);
      const chalk = clamp(0.1 + 0.5 * ex * broad + 0.2 * tt) * 0.1;
      let r = lerp(base[0], 0.12, chalk * 0.5),
        gg = lerp(base[1], 0.5, chalk * 0.5),
        b = lerp(base[2], 0.25, chalk * 0.5);
      const dk = 1 - 0.12 * smooth(0.55, 0.85, run) * (1 - tt * 0.6) - 0.1 * (1 - smooth(0, 0.08, tt));
      const e = 1 - 0.06 * (1 - smooth(0, 0.08, Math.min(s, 1 - s)));
      col[0] = r * dk * e;
      col[1] = gg * dk * e;
      col[2] = b * dk * e;
      g.col = col;
    });
    if (lod < 2) {
      paint(M, scale3(base, 0.95), 0.3, 0.7, TC.RFIT);
      g.param = 0;
      const hip = [0, 0.05, 0.12, 0.25, 0.4, 0.6, 0.8, 1].map((t) => pt(t, a0, 0.005));
      if (lod === 0) g.tube(hip, CRISP ? 0.011 : 0.006, { seg: 5, caps: false });
    }
  }
  const railY = Y(407.5),
    railR = R(40.5);
  paint(M, scale3(GREEN, 0.8), 0.3, 0.55, TC.RFIT);
  g.param = 0;
  if (lod < 2) {
    const n = lod ? 16 : 56,
      pts = [];
    for (let i = 0; i <= n; i++) pts.push(pol(railR, (i / n) * TAU, railY));
    g.tube(pts, lod ? 0.025 : CRISP ? 0.018 : 0.015, { seg: lod ? 4 : 6, caps: false });
    for (let k = 0; k < 8; k += 2) {
      const a = M.corners[k] + 45 * DEG;
      g.beam(pol(railR, a, railY), pt(0.14, a, -0.01), lod ? 0.05 : 0.025, lod ? 0.04 : 0.01, pol(1, a, 0));
      if (lod === 0) g.beam(pol(railR - 0.005, a, railY - 0.01), pt(0.36, a, -0.01), 0.02, 0.01, [0, 1, 0]);
    }
  }
  const armA = -90 * DEG,
    armY = Y(402.5),
    armEnd = R(54.5);
  g.in(onRing(0, armA, 0), () => {
    paint(M, scale3(GREEN, 0.9), 0.3, 0.55, TC.RFIT);
    g.param = 0;
    const z0 = 0.5;
    if (lod === 2) {
      g.bx(-0.05, armY - 0.05, z0, 0.05, armY + 0.05, armEnd, { skip: 'z' });
      return;
    }
    g.beam([0, armY + 0.02, z0], [0, armY, armEnd], lod ? 0.08 : 0.055, lod ? 0.07 : 0.035, [1, 0, 0]);
    const bz = R(45);
    g.beam([0, armY - 0.01, bz], [0, ye + 0.1, 0.98], lod ? 0.06 : 0.035, lod ? 0.06 : 0.03, [1, 0, 0]);
    if (lod === 0) {
      g.beam([0, armY - 0.1, 1.06], [0, armY - 0.1, 0.72], 0.03, 0.025, [1, 0, 0]);
      g.beam([0, armY + 0.02, 0.8], [0, Y(392), 0.3], 0.02, 0.016, [1, 0, 0]);
    }
    g.bx(-0.015, armY - 0.06, armEnd - 0.04, 0.015, armY, armEnd - 0.01);
    paint(M, scale3(GREEN, 0.75), 0.5, 0.5, TC.RFIT);
    g.param = 0;
    g.in(chain(T(0, armY - 0.05, armEnd - 0.025), RX(-0.2)), () => {
      g.lathe(
        [
          [0.04, -0.1],
          [0.042, -0.09],
          [0.03, -0.02],
          [0.022, 0.0],
          [0, 0.005],
        ],
        lod ? 6 : 12,
      );
      if (lod === 0) {
        plain(M, [0.5, 0.5, 0.48], 0.2);
        g.lathe(
          [
            [0, -0.095],
            [0.041, -0.1],
          ],
          12,
        );
      } else
        g.lathe(
          [
            [0, -0.1],
            [0.04, -0.1],
          ],
          6,
        );
    });
  });
  paint(M, [GREEN[0] * 0.9, GREEN[1] * 0.55, GREEN[2] * 0.65], 0.3, 0.55, TC.RFIT);
  g.param = 0;
  const seg = [24, 10, 6][lod];
  const f = (r, py) => [R(r), Y(py)];
  if (lod < 2) {
    revolve(
      g,
      [
        f(6.5, 385.5),
        f(4.6, 383.5),
        f(3.7, 382),
        f(3.6, 377),
        f(4.6, 376.3),
        f(4.6, 375.3),
        f(3.8, 374.8),
        f(3.8, 373),
        f(4.6, 372.4),
        f(4.6, 371.4),
        f(3.8, 370.9),
        f(3.8, 367),
        f(5.4, 366),
        f(5.6, 364.8),
        f(4.5, 363.6),
        f(1.4, 362.8),
        f(0.5, 362),
        [0.008, H0],
        [0, H0],
      ],
      seg,
    );
    if (lod === 0) {
      plain(M, [0.01, 0.04, 0.02], 0.8);
      g.ao = 0.5;
      for (let i = 0; i < 8; i++)
        g.in(onRing(R(3.8) + 0.002, (i / 8) * TAU, Y(369)), () =>
          g.quad([-0.015, -0.03, 0], [0.015, -0.03, 0], [0.015, 0.03, 0], [-0.015, 0.03, 0]),
        );
      g.ao = 1;
    }
  } else revolve(g, [f(5.5, 384), f(4.2, 377), f(5, 365), [0, H0]], seg);
}
