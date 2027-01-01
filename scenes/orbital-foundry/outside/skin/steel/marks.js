import * as __L1 from '../../../lib/l1snap.js';

import { WELDS } from './layout.js';
import { richOf } from './rich.js';
import { register as x13h4Reg } from './x13h4-steel.js';
export const DOM = { u0: -6.912, v0: -26, uw: 13.824, vh: 47.104 };

export const KINDS = [
  ['dot', 0.0064, 0.0008, 0, 0.005, 0.3, 0],
  ['dot', 0.0069, 0.0012, 0, 0.005, 0.35, 0],
  ['dash', 0.0058, 0.007, 0, 0.007, 0.4, 0],
  ['dash', 0.0062, 0.009, 0, 0.008, 0.5, 0],
  ['hoop', 0.0056, 0.018, 90, 0.007, 0.4, 0],
  ['hoop', 0.0066, 0.034, 90, 0.009, 0.4, 0],
  ['plug', 0.0115, 0.003, 0, 0.013, 0.7, 0],
  ['heavy', 0.013, 0.013, 0, 0.014, 0.7, 0],
  ['scallop', 0.0095, 0.062, 0, 0.012, 0.7, 1],
  ['scallop', 0.0095, 0.062, 0, 0.012, 0.7, 2],
  ['rung', 0.0095, 0.036, 90, 0.012, 0.6, 0],
  ['tab', 0.015, 0.02, 0, 0.014, 0.7, 0],
  ['plug', 0.01, 0.007, 0, 0.012, 0.65, 0],
  ['tooth', 0.0085, 0.022, 0, 0.011, 0.7, 0],
  ['ground', 0.024, 0.006, 0, 0.0, 0.0, 3],
  ['hoop', 0.0056, 0.013, 90, 0.007, 0.5, 0],
];
export const K = {
  dot: 0,
  dot2: 1,
  dash: 2,
  dash2: 3,
  hdash: 4,
  hlong: 5,
  plug: 6,
  heavy: 7,
  scallop: 8,
  arch: 9,
  rung: 10,
  tab: 11,
  big: 12,
  tooth: 13,
  ground: 14,
  hshort: 15,
};

export const GRID = { cell: 0.054, w: 256, h: 873, reach: 0.1, slots: 3, tw: 768, th: 2560 };
export const FAR = { w: 1536, h: 5120 };
const D2R = Math.PI / 180;
const hash = (i, s = 0) => {
  let h = Math.imul(i * 374761393 + s * 668265263, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
/*                                                           */
export function sites(env) {
  const pr = env?.profile || {},
    R = pr.R || WELDS.R,
    lee = (pr.centre ?? 180) + 180;
  const arc = (th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R;
  const rad = (x) => Math.max(1, pr.radius ? pr.radius(x) : R);
  const edge = (x) => (pr.half ? (180 - pr.half(x)) * D2R * R : 85 * D2R * R);
  const F = Array.isArray(env?.fittings) ? env.fittings : Array.isArray(pr.fittings) ? pr.fittings : [];
  const boxes = [],
    races = [],
    hinges = [];
  for (const q of F) {
    const kind = String(q.kind || q.id || '');
    if (/raceway/i.test(kind) && q.x0 !== undefined) {
      races.push({ id: q.id, v0: q.x0, v1: q.x1, u: arc(q.th), hw: (q.w || 0.4) / 2 });
      continue;
    }
    if (typeof q.x !== 'number' || typeof q.th !== 'number' || /site|door|catch|pin/i.test(kind) || q.id === 'gap')
      continue;
    const u = arc(q.th);
    if (Math.abs(u) > Math.min(edge(q.x), 6.7)) continue;
    const len = q.len || (q.r ? q.r * 3 : 0.4),
      w = q.w || len;
    boxes.push({
      id: q.id,
      raw: kind,
      kind: /vent/i.test(kind) ? 'vent' : /antenna/i.test(kind) ? 'antenna' : 'fitting',
      u,
      v: q.x,
      hl: len / 2,
      hw: w / 2,
    });
  }
  for (const o of pr.openings || []) {
    const v = (o.x0 + o.x1) / 2;
    boxes.push({
      id: o.id,
      kind: 'opening',
      u: arc((o.th0 + o.th1) / 2),
      v,
      hl: (o.x1 - o.x0) / 2,
      hw: ((o.th1 - o.th0) / 2) * D2R * rad(v),
    });
  }
  const W = pr.wins || [];
  if (W.length) {
    const A = W.map((w) => arc(w.th)),
      v = W[0].x,
      fr = W[0].frame || 0.1;
    boxes.push({
      id: 'windows',
      kind: 'windows',
      u: (Math.min(...A) + Math.max(...A)) / 2,
      v,
      hl: (W[0].len || 0.5) / 2 + fr,
      hw: (((Math.max(...A) - Math.min(...A)) / 2) * rad(v)) / R + (W[0].w || 0.4) / 2 + fr,
    });
  }
  for (const f of pr.flaps || [])
    if (f.xa !== undefined)
      hinges.push({
        id: f.id,
        v0: f.xa,
        v1: f.xb,
        side: Math.sign(arc(f.th)) || 1,
        u: Math.abs(arc(f.th)),
        lee: f.lee ?? 0.6,
      });
  return { R, arc, rad, edge, boxes, races, hinges };
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function noise(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = smooth(0, 1, x - i),
    fy = smooth(0, 1, y - j),
    h = (a, b) => hash(a * 7919 + b * 104729, s);
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy;
}
/*                                                                      */
export function place(baked, env) {
  const S = sites(env),
    out = [];
  const live = !!(env?.mods?.features && !env.mods.features.legacy);
  const clear = S.boxes.map((b) => {
    let ml = 0.04,
      mw = 0.04,
      hl = b.hl,
      hw = b.hw;
    if (/drogue/i.test(b.raw || '')) {
      hl *= 1.5;
      hw *= 1.3;
    }
    if (live) {
      if (b.kind === 'opening') ml = mw = 0.34;
      else if (b.kind === 'vent') ml = mw = Math.max(0.16, 0.34 - hl);
      else if (b.kind === 'antenna') ml = mw = 0.13;
      else if (b.kind === 'fitting') {
        ml = 0.22;
        mw = 0.34;
      } else ml = mw = 0.08;
    }
    return { ...b, hl: hl + ml, hw: hw + mw, k: S.rad(b.v) / S.R };
  });
  const blocked = (u, v) => {
    for (const b of clear) if (Math.abs(v - b.v) < b.hl && Math.abs(u - b.u) * b.k < b.hw) return true;
    for (const r of S.races) if (v > r.v0 && v < r.v1 && Math.abs(u - r.u) < r.hw + 0.03) return true;
    return false;
  };
  const quiet = Number.isFinite(+env?.cfg?.quiet) ? +env.cfg.quiet : 0;
  const bay0 = WELDS.x0 + 17 * WELDS.ring,
    bay1 = WELDS.x0 + WELDS.seams.length * WELDS.ring;
  const rich = Math.min(1.5, richOf(env?.cfg));
  for (let i = 0; i < baked.length; i += 4) {
    const u = baked[i],
      v = baked[i + 1],
      k = baked[i + 3];
    let s = baked[i + 2];
    if (blocked(u, v)) continue;
    if (quiet > 0 && v > bay0 && v < bay1 && k !== K.ground) {
      const n = 0.55 * noise(u * 1.8, v * 0.9, 565) + 0.45 * noise(u * 3.6, v * 1.8, 567);
      const q = smooth(0.38, 0.58, n),
        amt = k <= 1 ? 1 : 0.5;
      s *= Math.max(0, 1 - quiet * amt * 0.7 * (1 - q));
      if (k <= 1 && hash(i, 23) < quiet * (1 - q) * 0.4) continue;
      if (s < 0.06) continue;
    }
    if (rich > 0 && k !== K.ground) {
      const row = noise(u * 6.5, v * 2.2, 811),
        one = hash(i, 813);
      let g = 0.55 + 0.9 * row + (one - 0.5) * 0.55;
      if (one < 0.06) g *= 0.55;
      else if (one > 0.93) g *= 1.3;
      s *= Math.max(0.3, 1 + (g - 1) * rich * (k <= 1 ? 1 : 0.6));
    }
    out.push(u, v, Math.min(1, s), k);
  }
  x13h4Reg(out, env);
  return Float32Array.from(out);
}
/*                                                                                    */
export const variant = (u, v) => Math.floor(hash(Math.round(u * 500) * 7919 + Math.round(v * 500), 17) * 8) & 7;

function spine(k) {
  const [, , len, ang, , , sh] = KINDS[k];
  if (sh === 1 || sh === 2) {
    const sg = sh === 1 ? 1 : -1;
    return Array.from({ length: 9 }, (_, i) => {
      const t = (Math.PI * i) / 8;
      return [Math.cos(t) * len, sg * (len * 0.5 - Math.sin(t) * len)];
    });
  }
  const a = ang * D2R,
    du = Math.sin(a),
    dv = Math.cos(a),
    m = Math.max(1, Math.ceil(len / 0.012));
  return Array.from({ length: 2 * m + 1 }, (_, i) => {
    const t = ((i - m) / m) * len;
    return [du * t, dv * t];
  });
}
const SPINES = KINDS.map((_, k) => spine(k));
/*                                                                                   */
export function grid(M, S) {
  const { cell, w, h, reach, slots } = GRID,
    n = w * h,
    span = cell + 2 * reach;
  const best = new Int32Array(n * slots).fill(-1),
    sc = new Float32Array(n * slots).fill(1e9);
  for (let m = 0; m < M.length / 4; m++) {
    const u = M[m * 4],
      v = M[m * 4 + 1],
      s = M[m * 4 + 2],
      k = M[m * 4 + 3],
      [, r, len, , halo] = KINDS[k],
      P = SPINES[k];
    const ks = S.R / S.rad(v),
      ext = len + r + halo + 0.012,
      eu = ext * ks;
    const i0 = Math.max(0, Math.floor((u - eu - DOM.u0) / cell)),
      i1 = Math.min(w - 1, Math.floor((u + eu - DOM.u0) / cell));
    const j0 = Math.max(0, Math.floor((v - ext - DOM.v0) / cell)),
      j1 = Math.min(h - 1, Math.floor((v + ext - DOM.v0) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const cu = DOM.u0 + i * cell,
          cv = DOM.v0 + j * cell;
        if (u < cu - reach || u > cu + cell + reach || v < cv - reach || v > cv + cell + reach) continue;
        let d = 1e9,
          dc = 1e9;
        for (const [pu, pv] of P) {
          const x = u + pu * ks,
            y = v + pv;
          const ex = Math.max(cu - x, x - cu - cell, 0) / ks,
            ey = Math.max(cv - y, y - cv - cell, 0);
          d = Math.min(d, Math.hypot(ex, ey));
          dc = Math.min(dc, Math.hypot((x - cu - cell / 2) / ks, y - cv - cell / 2));
        }
        d -= r * 1.2;
        if (d > halo + 0.012) continue;
        const merit = Math.max(d, 0) * 4 + dc - s * 0.01,
          q = (j * w + i) * slots;
        let t = slots;
        while (t > 0 && merit < sc[q + t - 1]) t--;
        if (t === slots) continue;
        for (let z = slots - 1; z > t; z--) {
          sc[q + z] = sc[q + z - 1];
          best[q + z] = best[q + z - 1];
        }
        sc[q + t] = merit;
        best[q + t] = m;
      }
  }
  const o = new Uint8Array(GRID.tw * GRID.th * 4);
  for (let c = 0; c < n; c++)
    for (let t = 0; t < slots; t++) {
      const m = best[c * slots + t];
      if (m < 0) break;
      const i = c % w,
        j = (c / w) | 0,
        p = (j * GRID.tw + t * w + i) * 4;
      o[p] = Math.round(((M[m * 4] - DOM.u0 - i * cell + reach) / span) * 255);
      o[p + 1] = Math.round(((M[m * 4 + 1] - DOM.v0 - j * cell + reach) / span) * 255);
      o[p + 2] = M[m * 4 + 3] + 16 * variant(M[m * 4], M[m * 4 + 1]) + 1;
      o[p + 3] = Math.round(M[m * 4 + 2] * 255);
    }
  return o;
}
/*                                                                 */
var far__w;
export function far(...a) {
  return (far__w ||= __L1.cached('marksFar', far__0))(...a);
}
function far__0(M, S, base) {
  const { w, h } = FAR,
    du = DOM.uw / w,
    dv = DOM.vh / h,
    o = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    o[i * 4 + 2] = base[i * 2];
    o[i * 4 + 3] = base[i * 2 + 1];
  }
  const splat = (ch, u, v, ru, rv, val) => {
    const eu = Math.max(ru, du * 0.75),
      ev = Math.max(rv, dv * 0.75);
    val *= (ru / eu) * (rv / ev) * 255;
    const i0 = Math.max(0, Math.floor((u - eu * 2.2 - DOM.u0) / du)),
      i1 = Math.min(w - 1, Math.ceil((u + eu * 2.2 - DOM.u0) / du));
    const j0 = Math.max(0, Math.floor((v - ev * 2.2 - DOM.v0) / dv)),
      j1 = Math.min(h - 1, Math.ceil((v + ev * 2.2 - DOM.v0) / dv));
    for (let j = j0; j <= j1; j++) {
      const y = (DOM.v0 + (j + 0.5) * dv - v) / ev;
      for (let i = i0; i <= i1; i++) {
        const x = (DOM.u0 + (i + 0.5) * du - u) / eu,
          g = Math.min(255, val * Math.exp(-0.5 * (x * x + y * y))),
          p = (j * w + i) * 4 + ch;
        if (g > o[p]) o[p] = g;
      }
    }
  };
  for (let m = 0; m < M.length; m += 4) {
    const u = M[m],
      v = M[m + 1],
      s = M[m + 2],
      k = M[m + 3],
      [, r, len, ang, , , sh] = KINDS[k],
      ks = S.R / S.rad(v);
    if (sh === 3) {
      splat(2, u, v, 0.018, 0.018, 0.5 * s);
      continue;
    }
    if (sh || (ang && ang !== 90)) {
      const P = SPINES[k];
      for (let i = 0; i < P.length; i += 2) {
        splat(0, u + P[i][0] * ks, v + P[i][1], r * 1.1 * ks, r * 1.1, 1.5 * s);
        splat(1, u + P[i][0] * ks, v + P[i][1], r * 2 * ks, r * 2, 0.8 * s);
      }
      continue;
    }
    const l = len * 0.7 + r * 1.15,
      wd = r * 1.3,
      a = ang ? l : wd,
      b = ang ? wd : l;
    splat(0, u, v, a * ks, b, 1.5 * s);
    splat(1, u, v, a * 1.8 * ks, b * 1.8, 0.8 * s);
  }
  return o;
}
/*                                                                                                      */
export const BEND = 0.08;
export function bend(B, Wv, relief, wave) {
  const n = B.length / 4,
    o = new Uint8Array(B),
    kb = (0.03 * relief) / BEND,
    kw = (0.06 * wave) / BEND;
  for (let c = 0; c < 2; c++) {
    let w = 0;
    for (let i = 0; i < n; i++) {
      w = (w + Wv[c * n + i]) & 255;
      const v = 128 + Math.round((B[i * 4 + c] - 128) * kb + (w - 128) * kw);
      o[i * 4 + c] = v < 1 ? 1 : v > 255 ? 255 : v;
    }
  }
  return o;
}
