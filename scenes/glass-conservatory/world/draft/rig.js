import { articulate } from './limbs.js';
import * as bind from './bind.js';

export const LIMB_F = 16;
export const MAX_LIMBS = 16384;

const hash = (x) => {
  let h = Math.imul(x | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

const PEAK = [0.34, 0.35, 0.12, 0.25, 0.12, 0.22, 0.29, 0.25, 0.4, 0.39, 0.4, 0.22, 0.32, 0.42, 0.44, 0.16];

const REACH = [0.16, 0.15, 0.16, 0.14, 0.16, 0.1, 0.09];

const SHARE = [0.4, 0.4, 0.5, 0.3, 0.45, 0.6, 0.4];

function family(kind, L) {
  if (kind === 0) return L > 1.5 ? 1 : L < 0.5 ? 3 : 0;
  if (kind === 1) return L > 1.2 ? 1 : L < 0.5 ? 3 : 0;
  if (kind === 2) return L > 0.8 ? 0 : 3;
  if (kind === 3) return L < 0.25 ? 0 : 2;
  if (kind === 6) return 2;
  if (kind === 4) return L > 1 ? 0 : 3;
  return 3;
}

const TRUNK = 0.0012,
  STIFF = 0.08;
const LEGACY = [0.07, 0.11, 0.2, 0.09, 0.08, 0.06, 0.09, 0.11, 0.17, 0.2, 0.2, 0.1, 0.15, 0.22, 0.26, 0.07];
const SKIP = /^(phys-|crt-|sim-|hrlily-|hrbloom-perch|bloom-perch|drop-|mot-fig)/;
function firstOpen(W, E, n, bark) {
  for (let v = 0, o = 0; v < n; v++, o += 4) {
    if (!(W[o] > 0 && W[o + 3] >= 0 && W[o + 3] < 1)) continue;
    if (bark) return v;
    const k = Math.floor(E[o] + 0.005);
    if (k === 6 || k === 64 || k === 65) return v;
  }
  return -1;
}
function accumulate(M) {
  const { vl, vs, P, W, nv } = M,
    acc = M.limbs.map((L) => L.acc);
  for (let v = 0; v < nv; v++) {
    const k = vl[v];
    if (k < 0) continue;
    const a = acc[k],
      s = vs[v];
    if (s > 0.6) {
      const w = s - 0.5,
        q = v * 3;
      a[0] += P[q] * w;
      a[1] += P[q + 1] * w;
      a[2] += P[q + 2] * w;
      a[3] += w;
    }
    a[4]++;
    if (W[v * 4] > a[5]) a[5] = W[v * 4];
  }
}
function encode(M, ids, st, fq, top) {
  const { vl, vs, W, nv } = M;
  let n = 0;
  if (M.inst) {
    for (let v = 0; v < nv; v++) {
      const k = vl[v];
      if (k < 0 || ids[k] < 0) continue;
      const q = v * 4,
        s = Math.round(vs[v] * st) / st;
      W[q] = 0.004 + top * s;
      W[q + 2] = W[q + 2] > 0 ? Math.max(1, Math.round(W[q + 2] * fq)) / fq : 0;
      W[q + 1] = 2 + ids[k];
      W[q + 3] = 4 + 0.2 * s;
      n++;
    }
    return n;
  }
  for (let v = 0; v < nv; v++) {
    const k = vl[v];
    if (k < 0 || ids[k] < 0) continue;
    const q = v * 4,
      s = Math.round(vs[v] * st) / st;
    if (W[q] <= 0) W[q] = 0.004;
    W[q + 1] = 2 + ids[k];
    W[q + 3] = 4 + 0.2 * s;
    n++;
  }
  return n;
}
function holdTrunks(parts, ctx, T, nl, stats) {
  const seen = new Set();
  stats.trunks = 0;
  for (const p of parts) {
    const g = p?.geometry,
      bark = p?.mat === 'bark';
    if (!g?.wind || !g.position || !g.index || g.index.length < 12 || !(bark || p.mat === 'leaf') || p.instances)
      continue;
    if (
      SKIP.test(p.name || '') ||
      /^under-/.test(p.name || '') ||
      p.skin ||
      g.skin ||
      p.rig ||
      p.far ||
      p.dynamic ||
      p.soft ||
      p.bind ||
      p.ownPipeline ||
      p.vertexWgsl ||
      p.flow
    )
      continue;
    const m = p.material || ctx?.engine?.mats?.[p.mat];
    if (m && (m.vertexWgsl || m.ownPipeline)) continue;
    const W = g.wind,
      P = g.position,
      I = g.index,
      E = g.extra;
    if (seen.has(W) || (!bark && !E)) continue;
    seen.add(W);
    const wood = (v) => {
      if (bark) return true;
      const k = Math.floor(E[v * 4] + 0.005);
      return k === 6 || k === 64 || k === 65;
    };
    const open = (v) => {
      const o = v * 4;
      return W[o] > 0 && W[o + 3] >= 0 && W[o + 3] < 1 && wood(v);
    };
    let G = null;
    const n = Math.min(W.length >> 2, (P.length / 3) | 0);
    const v0 = firstOpen(W, E, n, bark);
    if (v0 < 0) continue;
    const used = new Uint8Array(n);
    for (let i = 0; i < I.length; i++) used[I[i]] = 1;
    let lk = NaN,
      le = null;
    for (let v = v0; v < n; v++) {
      if (!used[v] || !open(v)) continue;
      const o = v * 4,
        key = Math.round(W[o + 1] * 4096) * 16 + Math.floor(W[o + 3] * 16);
      G ||= new Map();
      let e = key === lk ? le : G.get(key);
      if (!e) G.set(key, (e = { key, mx: 0, a: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], id: -1 }));
      lk = key;
      le = e;
      if (W[o] > e.mx) e.mx = W[o];
      const a = (((W[o + 3] * 16) % 1) - 0.04) / 0.92;
      if (a > e.a) e.a = a;
      const q = v * 3,
        x = P[q],
        y = P[q + 1],
        z = P[q + 2],
        lo = e.lo,
        hi = e.hi;
      if (x < lo[0]) lo[0] = x;
      if (x > hi[0]) hi[0] = x;
      if (y < lo[1]) lo[1] = y;
      if (y > hi[1]) hi[1] = y;
      if (z < lo[2]) lo[2] = z;
      if (z > hi[2]) hi[2] = z;
    }
    if (!G) continue;
    let any = false;
    for (const e of G.values()) {
      if (e.mx > STIFF || nl >= MAX_LIMBS) continue;
      const h = Math.max(0.3, e.hi[1] - e.lo[1]),
        seed = hash(e.key * 7 + nl),
        kc = e.key & 15;
      const rel = Math.min(1.6, e.mx / PEAK[kc]),
        a = Math.min(1, e.a),
        pr = a * (0.35 + 0.65 * a);
      const was = (LEGACY[kc] * 0.5 * (rel + pr * (0.6 + 0.4 * Math.min(1, rel / Math.max(pr, 0.05)))) * 2.4) / 1.8;
      T.set(
        [
          (e.lo[0] + e.hi[0]) / 2,
          e.lo[1],
          (e.lo[2] + e.hi[2]) / 2,
          h,
          0,
          1,
          0,
          Math.min(TRUNK, was),
          1 + 5 * 8,
          seed,
          seed,
          1,
          0,
          0,
          0.5,
          0,
        ],
        nl * LIMB_F,
      );
      e.id = nl++;
      e.inv = 0.5 / Math.max(e.a, 0.05);
      stats.trunks++;
      any = true;
    }
    if (!any) continue;
    lk = NaN;
    for (let v = v0; v < n; v++) {
      if (!open(v)) continue;
      const o = v * 4,
        key = Math.round(W[o + 1] * 4096) * 16 + Math.floor(W[o + 3] * 16);
      if (key !== lk) {
        lk = key;
        le = G.get(key);
      }
      const e = le;
      if (!e || e.id < 0) continue;
      const s = Math.min(0.5, Math.max(0, ((((W[o + 3] * 16) % 1) - 0.04) / 0.92) * e.inv));
      W[o + 1] = 2 + e.id;
      W[o + 3] = 4 + (0.2 * Math.round(s * 48)) / 48;
      stats.verts++;
    }
  }
  return nl;
}

export function rig(parts, ctx = {}) {
  const T = new Float32Array(MAX_LIMBS * LIMB_F);
  let nl = 0;
  let B = null;
  try {
    B = bind.plan(parts, ctx);
  } catch (e) {
    console.warn('draft bind skipped: ' + (e.stack || e));
  }
  const all = parts;
  if (B) parts = B.parts;
  const R = articulate(parts, { ...ctx, draftRig: true });
  const stats = {
    plants: R.stats.plants,
    kept: R.stats.kept,
    limbs: 0,
    kids: 0,
    verts: 0,
    kinds: R.stats.kinds,
    splitMs: R.stats.ms,
    errors: R.stats.errors || undefined,
    error: R.stats.error,
  };
  for (const M of R.meshes) {
    if (!M.vl) continue;
    for (const L of M.limbs) L.acc ||= new Float64Array(6);
    accumulate(M);
  }
  if (B) bind.addSkeletons(B, R.plants);
  for (const G of R.plants) {
    if (nl + G.limbs.length > MAX_LIMBS) {
      if (B) continue;
      break;
    }
    const pseed = hash(G.salt),
      sc = G.sc,
      M0 = G.list[0],
      up = M0.up,
      drift = M0.p.mat === 'hrBloom';
    let top = 0;
    for (const L of G.limbs) if (L.acc && !L.still) top = Math.max(top, L.acc[5]);
    const free = Math.min(1.2, Math.max(0.6, Math.sqrt(G.mx / (PEAK[G.wc] || 0.3))));
    for (const L of G.limbs) {
      const a = L.acc;
      if (!a || !a[4]) continue;
      const bloom = drift || !!L.bloom;
      const seed = hash(G.salt * 3 + L.i * 977),
        kind = L.kind,
        Lm = L.Lm;
      const A = L.pivot;
      let B = L.tip;
      if (a[3] && !L.swag) {
        const C = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
        B = B.map((v, i) => v * 0.5 + C[i] * 0.5);
      }
      let D = B.map((v, i) => v - A[i]),
        len = Math.hypot(...D);
      if (len * sc < 0.03) {
        D = up.map((v) => (kind === 3 ? -v : v));
        len = Math.max(L.len * 0.8, 0.1 / sc);
      } else D = D.map((v) => v / len);
      len = Math.max(len * 1.06, Math.min(L.len, len * 1.6) * 0.6);
      const own = top > 0 ? Math.min(1.15, Math.max(0.5, 0.4 + (0.6 * a[5]) / top)) : 1;
      const Lc = Math.max(Lm, 0.2),
        vary = 0.65 + 0.7 * (L.i & 1 ? 0.5 + 0.5 * seed : 0.5 * seed);
      const give = Math.min(1.3, Math.max(0.5, L.give ?? 1));
      let amp =
        Math.min(kind === 3 ? 0.14 : 0.28, REACH[kind] * give * Lc * Math.pow(Math.max(Lc, 0.25), -0.45)) *
        (kind === 3 ? 0.8 + 0.4 * Math.min(1, G.mx / 0.25) : free) *
        own *
        vary;
      if (bloom) amp = Math.min(0.09, 0.13 * Lc) * vary;
      if (L.bloom) amp *= give * L.calm;
      if (L.still) amp = L.skel && Lm > 1 ? TRUNK : 0.004;
      let par = 0,
        at = 0;
      const P = L.parent;
      if (P && P.id != null) {
        stats.kids++;
        if (P.top != null) {
          L.top = P.top;
          L.topL = P.topL;
          at = Math.min(1, P.topAt + (0.5 * L.parentS * P.Lm) / Math.max(P.topL, 0.1));
        } else {
          L.top = P.id;
          L.topL = P.Lm;
          at = L.parentS;
        }
        par = L.top + 1;
        L.topAt = at;
        amp *= 0.8;
      }
      const fam = bloom ? 0 : family(kind, Lm),
        as = bloom ? 7 : kind === 5 && !L.still ? 2 : kind;
      T.set(
        [
          A[0],
          A[1],
          A[2],
          len,
          D[0],
          D[1],
          D[2],
          amp,
          fam + as * 8,
          seed,
          pseed,
          bloom ? 0.75 : G.limbs.length === 1 ? 0.2 : SHARE[kind],
          par,
          at,
          L.bend,
          G.inst ? 1 : 0,
        ],
        nl * LIMB_F,
      );
      L.id = nl++;
    }
  }
  for (const M of R.meshes) {
    if (!M.vl) continue;
    const ids = M.limbs.map((L) => L.id ?? -1);
    const n = M.limbs.length,
      st = !M.inst ? 48 : n * 40 > 3000 ? 12 : 24,
      fq = n > 60 ? 4 : 8;
    let top = 0.02;
    if (M.inst) for (const L of M.limbs) if (L.acc) top = Math.max(top, L.acc[5]);
    stats.verts += encode(M, ids, st, fq, top);
    M.vl = M.vs = null;
  }
  nl = holdTrunks(parts, ctx, T, nl, stats);
  try {
    bind.keepSpines(R.plants);
    if (B) nl = bind.finish(B, T, nl, stats);
  } catch (e) {
    stats.bindError = String(e.stack || e);
    console.warn('draft bind skipped: ' + stats.bindError);
    bind.rest(all, ctx);
  }
  stats.limbs = nl;
  const table = T.slice(0, nl * LIMB_F);
  bind.remember(table, B);
  return { table, stats };
}
