import { makeKit } from './kit.js';
import { packLevel, DSTEP } from './pack.js';
import { clamp } from './util.js';
import { seatAt } from './seat.js';
import { tileStrength, tileRich, tileMacro, tileMid, richShoulder } from '../tile-strength.js';
export const DEFAULTS = {
  dense: true,
  strength: 1,
  level: 'auto',
  region: null,
  error: 1,
  chips: 1,
  nicks: 1,
  recess: 1,
  steps: 1,
  glint: 1,
  shadow: 1,
  gain: 0.45,
  gapScale: 1.05,
  clay: false,
  forceChip: null,
  cast: 'auto',
  budget: 350000,
  stored: 600000,
  field: 0.04,
  strip: 0.4,
  sliverReach: 0.0034,
  satin: 'auto',
  duller: false,
  rich: 1,
  macro: 1,
  pass: true,
  seat: {},
  patch: 5,
};
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const s8 = (b) => (b - 127.5) / 127.5;
const qn = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v * 0.5 + 0.5) * n)));
export function settings(env, own = false) {
  const G = globalThis.__cfg || {},
    o = { ...DEFAULTS, ...(globalThis.__denseTilesDefaults || {}) };
  for (const s of [env?.all?.dense, env?.all?.lod, G.skin?.lod, G.outside?.lod, G.dense, G.lod]) {
    if (s === false) o.dense = false;
    else if (isObj(s)) {
      const { tiles, ...rest } = s;
      Object.assign(o, rest);
      if (tiles === false) o.dense = false;
      else if (isObj(tiles)) Object.assign(o, tiles);
    }
  }
  if (own) {
    const L = env?.lod;
    if (isObj(L)) {
      for (const k of ['strength', 'error', 'force', 'cover']) if (L[k] !== undefined) o[k] = L[k];
      if (L.on === false) o.dense = false;
    }
    delete o.clay;
    o.clay = false;
    if (isObj(env?.cfg)) Object.assign(o, env.cfg);
  } else if (isObj(env?.cfg?.dense)) Object.assign(o, env.cfg.dense);
  else if (env?.cfg?.dense === false) o.dense = false;
  if (o.teams?.surface === false) o.dense = false;
  if (o.force !== undefined && o.force !== null) {
    if (o.force === 'base') o.dense = false;
    else if (typeof o.force === 'number') o.level = o.force;
  }
  const named = [G.alt, G.skinAlt, G.outside?.alt, env?.alt, env?.all?.alt]
    .flat()
    .filter((v) => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim().replace(/^alt[-_]/, ''));
  if (env?.duller || G.duller === true || named.includes('duller')) o.duller = true;
  o.strength = clamp(+o.strength || 0, 0, 3);
  o.seat = o.pass === false || o.seat === false ? null : seatAt(tileStrength(env), isObj(o.seat) ? o.seat : {});
  o.rich = tileRich(env);
  if (o.seat && o.rich > 0) {
    o.seat.rich = o.rich;
    o.seat.RS = richShoulder(o.rich);
    o.seat.open *= o.seat.RS.open;
  }
  o.macro = o.seat && o.rich > 0 ? tileMacro(env) : 0;
  o.mid = o.macro > 0 ? tileMid(env) : 0;
  if (o.forceChip && !Array.isArray(o.forceChip[0])) o.forceChip = [o.forceChip];
  return o;
}
export function kitFor(S, O, thick, P) {
  const form = {
    P,
    thick,
    gap: (S.gap ?? 0.0035) * O.gapScale,
    feltDepth: (S.feltDepth ?? 0.002) * 0.75,
    knot: (S.knot ?? 0.004) * 0.95,
    strength: O.strength,
  };
  if (S.corner > 0.024) {
    form.corner = Math.min(0.045, S.corner);
    form.knotCorner = Math.min(0.05, Math.max(form.corner, S.knotCorner ?? S.corner));
  }
  if (O.seated)
    Object.assign(form, {
      seat: true,
      strength: 1,
      Q: O.seat,
      gap: O.seat.gap,
      round: 0.0025,
      roundDrop: 0.0022,
      cornerSoft: 0.15,
      waveR: 0.1,
      crown: 0.00025,
      corner: 0.022,
      knotCorner: 0.026,
      knot: 0.0031,
      feltDepth: 0.0008,
      lip: 0.004,
      lipRound: 0.002,
      lipDrop: 0.0018,
      bedH: 0.0008,
      reveal: 0.0005,
      ease: 0.005,
    });
  Object.assign(form, O.form || {});
  return makeKit({ form, errors: O.errors });
}
/*                                                                                              */
export function frameAt(B, u, v, top) {
  const e = 0.05,
    cu = clamp(u, 0.06, Math.max(0.06, B.u1 - 0.06));
  const p0 = B.pt(cu, v, top),
    pu = B.pt(cu + e, v, top),
    pv = B.pt(cu, v + e, top),
    pw = B.pt(cu, v - e, top),
    pn = B.pt(cu, v, top + e);
  const U = [0, 1, 2].map((k) => (pu[k] - p0[k]) / e),
    V = [0, 1, 2].map((k) => (pv[k] - pw[k]) / (2 * e)),
    N = [0, 1, 2].map((k) => (pn[k] - p0[k]) / e);
  const Q = [0, 1, 2].map((k) => (pv[k] + pw[k] - 2 * p0[k]) / (e * e));
  const un = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  };
  return { O: [0, 1, 2].map((k) => p0[k] + U[k] * (u - cu)), U, V, N, Q, t: un(U), b: un(V), n: un(N) };
}
/*                                                                      */
export function coder(c, CODE0 = 256) {
  if (!c.cut) return () => c.code;
  const R = c.bytes,
    lot = (qn(s8(R[3]), 32) | (qn(s8(R[1]), 8) << 5) | (qn(s8(R[2]), 4) << 8)) * 512;
  return (u, v) => CODE0 + lot + Math.min(510, Math.max(0, c.cut.dist([u, v])) * 500);
}
export function packed(kit, inst, lv, cache) {
  const sh = kit.shapes[inst.shape];
  let ck, o;
  if (inst.type === 'body') {
    const wall = Math.round(clamp((inst.step || 0) / 0.004) * 7);
    ck = (inst.shape * 4 + lv) * 8 + wall;
    o = { bright: sh.cls === 'chip' ? 1 : 0, wall };
  } else {
    const br = Math.round(clamp(inst.bright) * 7),
      a = Math.round(clamp(inst.left / DSTEP, -4, 5)),
      b = Math.round(clamp(inst.right / DSTEP, -4, 5)),
      sy = Math.round(inst.sy * 8);
    ck = `${inst.shape}:${lv}:${br}:${a}:${b}:${sy}`;
    o = { bright: br / 7, liftA: a * DSTEP, liftB: b * DSTEP, sy: sy / 8, width: (sh.width * sy) / 8 };
  }
  let P = cache.get(ck);
  if (!P) cache.set(ck, (P = packLevel(sh.level(lv), o)));
  return P;
}
/*                                                             */
export function emit(kit, inst, lv, B, S, sink, cache, CODE0, roll = 1) {
  const P = packed(kit, inst, lv, cache),
    F = (inst.frame ||= frameAt(B, inst.x, inst.y, B.top));
  const cs = Math.cos(inst.rot),
    sn = Math.sin(inst.rot),
    flat = lv >= 3;
  const z0 = flat ? 0 : inst.z,
    ga = flat ? 0 : inst.shear[0],
    gb = flat ? 0 : inst.shear[1];
  const body = inst.type === 'body',
    bend = inst.seat && body ? 0 : body ? (S.curve ?? 0.3) : 1;
  const bow = inst.seat && body ? 0 : 0.5,
    E = inst.ends,
    curv = E ? -(F.Q[0] * F.N[0] + F.Q[1] * F.N[1] + F.Q[2] * F.N[2]) * 0.5 : 0;
  if (inst.seat) roll = 1;
  const ox = flat ? inst.cell.u - inst.x : 0,
    oy = flat ? inst.cell.v - inst.y : 0;
  const code = body ? coder(inst.cell, CODE0) : null,
    uo = body ? 0 : (inst.seed || 0) * 3;
  const p = [0, 0, 0],
    n = [0, 0, 0];
  let tris = 0;
  for (const kind of ['glaze', 'detail', 'flat', 'flatCut']) {
    const M = P[kind];
    if (!M.i.length) continue;
    const stream = kind === 'glaze' && inst.cell.cut ? 'cut' : kind;
    const buf = sink(stream);
    if (!buf) continue;
    const base = buf.n,
      V = M.v,
      isG = kind !== 'detail';
    for (let k = 0; k < V.length; k += 10) {
      const x = V[k],
        y = V[k + 1],
        a = x * cs - y * sn + ox,
        b = x * sn + y * cs + oy;
      let h = V[k + 2] + z0 + ga * a + gb * b;
      let na = V[k + 3] * cs - V[k + 4] * sn,
        nb = V[k + 3] * sn + V[k + 4] * cs,
        nz = V[k + 5];
      if (E) {
        const t = clamp(x / E.len + 0.5),
          l = E.l[0] + (E.l[1] - E.l[0]) * t,
          r = E.r[0] + (E.r[1] - E.r[0]) * t;
        const K2 = y < 0 ? E.kl : E.kr;
        h += (y < 0 ? l : r) + curv * (K2[0] + (K2[1] - K2[0]) * t);
        if (Math.abs(y) < inst.width * 0.12) {
          const s = clamp((l - r) / (inst.width * 0.12), -3, 3);
          na = -sn * s;
          nb = cs * s;
        }
      }
      if (inst.lean && kind === 'glaze') {
        na += inst.lean[0] * nz;
        nb += inst.lean[1] * nz;
      }
      if (roll < 1 && kind === 'glaze' && nz < 0.985) {
        const t = clamp((0.985 - nz) / 0.185),
          w = (1 - roll) * t * t * (3 - 2 * t);
        na *= 1 - w;
        nb *= 1 - w;
        nz += (1 - nz) * w;
      }
      for (let q = 0; q < 3; q++) {
        p[q] = F.O[q] + F.U[q] * a + F.V[q] * b + bow * F.Q[q] * b * b + F.N[q] * h;
        n[q] = F.t[q] * na + F.b[q] * nb + (F.n[q] + F.Q[q] * b * bend) * nz;
      }
      if (isG) {
        const ua = x * cs - V[k + 7] * sn + ox,
          va = V[k + 6] * sn + V[k + 7] * cs + oy;
        buf.vert(p, n, inst.x + ua, inst.y + va, code(inst.x + a, inst.y + b), V[k + 9]);
      } else buf.vert(p, n, V[k + 6] + uo, V[k + 7], V[k + 8], V[k + 9]);
    }
    for (let k = 0; k < M.i.length; k += 3) buf.tri(base + M.i[k], base + M.i[k + 1], base + M.i[k + 2]);
    tris += M.i.length / 3;
  }
  return tris;
}
