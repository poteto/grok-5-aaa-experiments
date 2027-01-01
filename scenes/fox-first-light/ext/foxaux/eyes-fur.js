import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  mix3,
  clamp,
  ss,
  gs,
  perp,
  rng,
  noise,
  g3,
  lum,
} from './v3.js';
import { rimWidth } from './eyes-shape.js';
import { warmAt, furLenAt, flowAt } from './eyes.js';

const DEEP = [0.018, 0.011, 0.009];
const WARM = [0.86, 0.7, 0.62];
const PROF = [0, 0.36, 0.66, 0.88, 1];
const sat = (c) => {
  const m = Math.max(c[0], c[1], c[2], 1e-4);
  return (m - Math.min(c[0], c[1], c[2])) / m;
};
const hsh = (s) => {
  let x = Math.imul(s ^ (s >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

const strength = (E, mk) =>
  clamp(Math.max(mk.rim, mk.wing, mk.tear * (E.shared ? (E.Q.share2 ?? 0.6) : 1)) * Math.min(1.2, E.Q.liner));
const linerAt = (E, x, y, jit) => strength(E, E.marks.marks(x, y, jit));

function tone(E, c, l, w) {
  let o =
    w > 0 ? [c[0] * mix(1, WARM[0], w * 0.8), c[1] * mix(1, WARM[1], w * 0.8), c[2] * mix(1, WARM[2], w * 0.8)] : c;
  if (l > 0) o = o.map((v, i) => v * Math.pow(Math.min(1, DEEP[i] / Math.max(v, 1e-4)), l));
  return o;
}
const warmOf = (E, x, y) => (E.shared ? warmAt(E, x, y) * (E.Q.warm2 ?? 0.6) : warmAt(E, x, y));

function strandLen(C, K, s) {
  let l = 0;
  for (let i = 1; i < K; i++) {
    const o = 3 * (K * s + i);
    l += Math.hypot(C.pos[o] - C.pos[o - 3], C.pos[o + 1] - C.pos[o - 2], C.pos[o + 2] - C.pos[o - 1]);
  }
  return l;
}

function rootOf(ctx, s) {
  const { C, m, K } = ctx,
    t = 3 * C.tri[s],
    b1 = C.bary[2 * s],
    b2 = C.bary[2 * s + 1],
    w = [1 - b1 - b2, b1, b2],
    o = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const v = m.index[t + k];
    for (let c = 0; c < 3; c++) o[c] += w[k] * m.pos[3 * v + c];
  }
  return o;
}
const locOf = (E, r) => E.toL([r[0], r[1], r[2] * E.side]);

function bodyStrands(ctx, eyes) {
  const out = { 1: [], '-1': [] },
    { C, m } = ctx,
    P = m.pos;
  for (const s of ctx.strands[0]) {
    const v = m.index[3 * C.tri[s]],
      E = P[3 * v + 2] >= 0 ? eyes[0] : eyes[1];
    if (Math.abs(P[3 * v] - E.c[0]) < 0.06 && Math.abs(P[3 * v + 1] - E.c[1]) < 0.06) out[E.side].push(s);
  }
  return out;
}

export function respread(ctx, eyes, Q) {
  const { C, K, m } = ctx,
    I = m.index,
    BS = bodyStrands(ctx, eyes);
  if (!(Q.spread > 0)) return;
  for (const E of eyes) {
    const R = rng(E.side > 0 ? 31 : 32),
      reach = Q.spread * E.L,
      cell = 0.003,
      tmp = {};
    const key = (x, y) => (Math.floor(x / cell) + 64) * 256 + Math.floor(y / cell) + 64;
    const cells = new Map(),
      get = (k) => {
        let c = cells.get(k);
        if (!c) cells.set(k, (c = { a: 0, t: [], s: [] }));
        return c;
      };
    let area = 0;
    for (const t of E.tris) {
      const vs = [I[t], I[t + 1], I[t + 2]];
      if (ctx.A && ctx.w[vs[0]] < 0.9) continue;
      const p = vs.map(E.pos);
      if (p[0][2] < 0.006) continue;
      const q = p.map(E.toL),
        x = (q[0][0] + q[1][0] + q[2][0]) / 3,
        y = (q[0][1] + q[1][1] + q[2][1]) / 3,
        a = (q[0][2] + q[1][2] + q[2][2]) / 3;
      if (Math.abs(x) > 1.6 * E.L || Math.abs(y) > 1.6 * E.L || a < E.S1.at(x, y) - 0.003) continue;
      const d = E.dAt(x, y);
      if (d > reach) continue;
      const n = E.O.near(x, y, tmp),
        rw = rimWidth(E.O, n.cu, n.up);
      const ar = len(cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2;
      const w = d < rw * 0.8 ? 0 : ar * mix(0.45, 1, ss(E.ext * 0.3, E.ext, d));
      const c = get(key(x, y));
      c.a += w;
      area += w;
      if (w > 0) c.t.push([t / 3, c.a]);
    }
    let N = 0;
    for (const s of BS[E.side]) {
      if (ctx.own[s]) continue;
      const q = locOf(E, rootOf(ctx, s));
      if (
        Math.abs(q[0]) > 1.6 * E.L ||
        Math.abs(q[1]) > 1.6 * E.L ||
        E.dAt(q[0], q[1]) > reach ||
        q[2] < E.S1.at(q[0], q[1]) - 0.004
      )
        continue;
      get(key(q[0], q[1])).s.push(s);
      N++;
    }
    if (N < 50 || area <= 0) continue;
    const dens = N / area,
      free = [],
      need = [];
    for (const [k, c] of cells) {
      const want = Math.floor(c.a * dens + R());
      while (c.s.length > want) free.push([k, c.s.pop()]);
      if (c.s.length < want && c.t.length) need.push([k, want - c.s.length, c]);
    }
    let moved = 0;
    for (const [k, cnt, c] of need)
      for (let i = 0; i < cnt && free.length; i++) {
        let bi = 0,
          bd = 1e9;
        for (let j = 0; j < free.length; j++) {
          const f = free[j][0],
            d = Math.abs((f >> 8) - (k >> 8)) + Math.abs((f & 255) - (k & 255));
          if (d < bd) {
            bd = d;
            bi = j;
          }
        }
        const s = free[bi][1];
        free[bi] = free[free.length - 1];
        free.pop();
        const r0 = rootOf(ctx, s),
          x = R() * c.a,
          T = c.t.find((t) => t[1] >= x) || c.t[c.t.length - 1];
        let b1 = R(),
          b2 = R();
        if (b1 + b2 > 1) {
          b1 = 1 - b1;
          b2 = 1 - b2;
        }
        C.tri[s] = T[0];
        C.bary[2 * s] = b1;
        C.bary[2 * s + 1] = b2;
        const r1 = rootOf(ctx, s),
          o = 3 * K * s;
        for (let j = 0; j < K; j++) for (let a = 0; a < 3; a++) C.pos[o + 3 * j + a] += r1[a] - r0[a];
        moved++;
      }
    E.spread = moved;
  }
}

function surround(ctx, E, list) {
  const { C, K } = ctx,
    cell = 0.004,
    G = 20,
    NF = 20,
    A = new Float32Array(G * G * NF),
    ids = Array.from({ length: G * G }, () => []);
  const near = [],
    gi = (v) => clamp(Math.floor(v / cell) + G / 2, 0, G - 1);
  const tot = new Float64Array(NF);
  for (const s of list) {
    const r = rootOf(ctx, s),
      q = locOf(E, r);
    if (Math.abs(q[0]) > 1.9 * E.L || Math.abs(q[1]) > 1.9 * E.L || q[2] < -0.03) continue;
    const d = E.dAt(q[0], q[1]);
    near.push({ s, r, q, d });
    if (d < 0.001 || d > 1.3 * E.L || C.opacity[s] < 0.05) continue;
    const L = strandLen(C, K, s);
    if (L < 5e-4) continue;
    const o = 3 * K * s,
      e = o + 3 * (K - 1),
      g = gi(q[1]) * G + gi(q[0]),
      b = g * NF;
    const dv = [C.pos[e] - C.pos[o], C.pos[e + 1] - C.pos[o + 1], (C.pos[e + 2] - C.pos[o + 2]) * E.side];
    const nv = [C.nrm[3 * s], C.nrm[3 * s + 1], C.nrm[3 * s + 2] * E.side];
    const val = [
      1,
      C.color[o],
      C.color[o + 1],
      C.color[o + 2],
      C.color[o + 6],
      C.color[o + 7],
      C.color[o + 8],
      C.color[e],
      C.color[e + 1],
      C.color[e + 2],
      C.ao[K * s],
      C.ao[K * s + K - 1],
      L,
      C.width[s],
      C.gloss ? C.gloss[s] : 1,
      dot(dv, E.X) / L,
      dot(dv, E.Y) / L,
      Math.max(0, dot(dv, nv)) / L,
      0,
      0,
    ];
    for (let k = 0; k < NF; k++) {
      A[b + k] += val[k];
      tot[k] += val[k];
    }
    if (ids[g].length < 12) ids[g].push(s);
  }
  const fb =
    tot[0] > 5
      ? Array.from(tot, (v) => v / tot[0])
      : [
          1, 0.42, 0.19, 0.075, 0.41, 0.185, 0.072, 0.39, 0.175, 0.068, 0.75, 0.97, 0.007, 0.00028, 0.54, 0.8, 0, 0.2,
          0, 0,
        ];
  let S = A,
    T = new Float32Array(A.length);
  for (let it = 0; it < 3; it++) {
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const o = (j * G + i) * NF;
        for (let k = 0; k < NF; k++)
          T[o + k] =
            0.4 * S[o + k] +
            0.15 *
              (S[(j * G + Math.max(0, i - 1)) * NF + k] +
                S[(j * G + Math.min(G - 1, i + 1)) * NF + k] +
                S[(Math.max(0, j - 1) * G + i) * NF + k] +
                S[(Math.min(G - 1, j + 1) * G + i) * NF + k]);
      }
    [S, T] = [T, S];
  }
  const out = (v) => {
    const l = Math.hypot(v[15], v[16]) || 1;
    return {
      c: v.slice(1, 10),
      ao: [v[10], v[11]],
      L: v[12],
      w: v[13],
      gl: v[14],
      dir: [v[15] / l, v[16] / l],
      lift: v[17],
    };
  };
  const at = (x, y) => {
    const fx = clamp(x / cell + G / 2 - 0.5, 0, G - 1.001),
      fy = clamp(y / cell + G / 2 - 0.5, 0, G - 1.001),
      i = fx | 0,
      j = fy | 0,
      u = fx - i,
      w = fy - j,
      o = (j * G + i) * NF;
    const v = new Array(NF);
    for (let k = 0; k < NF; k++)
      v[k] =
        (S[o + k] * (1 - u) + S[o + NF + k] * u) * (1 - w) +
        (S[o + G * NF + k] * (1 - u) + S[o + (G + 1) * NF + k] * u) * w +
        fb[k] * 0.3;
    for (let k = 1; k < NF; k++) v[k] /= v[0];
    return out(v);
  };
  const donor = (x, y, R) => {
    const i = gi(x),
      j = gi(y);
    for (let r = 0; r < 4; r++) {
      const a = clamp(i + Math.round((R() * 2 - 1) * r), 0, G - 1),
        b = clamp(j + Math.round((R() * 2 - 1) * r), 0, G - 1),
        l = ids[b * G + a];
      if (l.length) return l[(R() * l.length) | 0];
    }
    for (let r = 1; r < 5; r++)
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++) {
          const l = ids[clamp(j + b, 0, G - 1) * G + clamp(i + a, 0, G - 1)];
          if (l.length) return l[(R() * l.length) | 0];
        }
    return -1;
  };
  return { at, near, all: out(fb), donor, n: tot[0] };
}

export function dress(ctx, eyes, Q, final) {
  const { C, m } = ctx,
    BS = bodyStrands(ctx, eyes);
  const lid = { 1: [], '-1': [] };
  for (const s of ctx.strands[2] || []) {
    const v = m.index[3 * C.tri[s]];
    const E = eyes.find((E) => v >= E.rl.i0 && v < E.rl.i1);
    if (E) lid[E.side].push(s);
  }
  const shared = !!(ctx.fx.groom || ctx._groom || ctx.eyeShape?.shared);
  for (const E of eyes) {
    E.shared = shared;
    const S = surround(ctx, E, BS[E.side]);
    E.changed = new Set();
    E.movedS = new Set();
    E.changedV = new Set();
    E.donorOf = new Map();
    E.lineOf = new Map();
    paintSkin(ctx, E, S);
    growLid(ctx, E, S, lid[E.side], Q);
    if (final) treatBody(ctx, E, S, Q);
  }
}

function paintSkin(ctx, E, S) {
  const { m } = ctx;
  E.skin0 ||= new Map();
  const keep = (v) => {
    if (!E.skin0.has(v)) E.skin0.set(v, [m.color[3 * v], m.color[3 * v + 1], m.color[3 * v + 2], m.mat[4 * v + 1]]);
    return E.skin0.get(v);
  };
  if (E.final0)
    for (const [v, c] of E.skin0) {
      const now = g3(m.color, v),
        was = E.final0.get(v);
      if (was && Math.abs(now[0] - was[0]) + Math.abs(now[1] - was[1]) > 1e-5)
        E.skin0.set(v, [...now, m.mat[4 * v + 1]]);
    }
  let sl = 0,
    fl = 0,
    sn = 0,
    sa = 0;
  const ring = [];
  for (const v of E.near) {
    const q = E.toL(E.pos(v));
    if (Math.abs(q[0]) > 1.6 * E.L || Math.abs(q[1]) > 1.6 * E.L || q[2] < E.S1.at(q[0], q[1]) - 0.004) continue;
    const d = E.dAt(q[0], q[1]);
    if (d > E.marks.reach) continue;
    ring.push([v, q, d]);
    if (d > E.ext && d < E.ext + 0.4 * E.L) {
      const c = keep(v);
      sl += lum(c);
      fl += lum(S.at(q[0], q[1]).c.slice(3, 6));
      sa += c[3];
      sn++;
    }
  }
  const ratio = sn ? clamp(sl / Math.max(fl, 1e-3), 0.4, 1.2) : 0.65,
    ao = sn ? sa / sn : 0.55;
  E.final0 = new Map();
  const put = (v, c, a) => {
    m.color.set(c, 3 * v);
    m.mat[4 * v + 1] = a;
    E.final0.set(v, c);
    E.changedV.add(v);
  };
  const clean = (x, y) => {
    const s = S.at(x, y);
    return [s.c[3] * ratio, s.c[4] * ratio, s.c[5] * ratio];
  };
  const pk = ctx.eyeShape?.painted ? 0 : E.Q.paint;
  for (const [v, q, d] of ring) {
    const c0 = keep(v),
      k = 1 - ss(E.ext * 0.6, E.ext * 1.3, d);
    const l = linerAt(E, q[0], q[1], 0) * Math.max(k, pk),
      w = warmOf(E, q[0], q[1]) * Math.max(k, pk);
    if (k <= 0 && l <= 0.002 && w <= 0.002) {
      m.color.set(c0.slice(0, 3), 3 * v);
      m.mat[4 * v + 1] = c0[3];
      continue;
    }
    put(v, tone(E, mix3(c0, clean(q[0], q[1]), k), l, w), mix(c0[3], ao, k));
  }
  for (const L of E.lidInfo) {
    if (L.i <= 4) continue;
    const c = E.cols[L.j],
      q = c.rows[L.i];
    let bc = null,
      ba = 0,
      ws = 0;
    if (L.g > 0.4) {
      bc = [0, 0, 0];
      for (const [b, w] of L.nb) {
        for (let k = 0; k < 3; k++) bc[k] += m.color[3 * b + k] * w;
        ba += m.mat[4 * b + 1] * w;
        ws += w;
      }
      if (ws) {
        bc = bc.map((v) => v / ws);
        ba /= ws;
      } else bc = null;
    }
    let col = tone(E, clean(q.x, q.y), linerAt(E, q.x, q.y, 0), warmOf(E, q.x, q.y)),
      a = ao * mix(0.85, 1, ss(0, 0.5, L.g));
    if (L.i === 5) col = mix3(col, DEEP, 0.5);
    if (bc) {
      const k = ss(0.5, 0.9, L.g);
      col = mix3(col, bc, k);
      a = mix(a, ba, k);
    }
    put(L.v, col, a);
  }
}

function growLid(ctx, E, S, list, Q) {
  const { C, K, m } = ctx,
    R = rng(E.side > 0 ? 71 : 72),
    O = E.O;
  const cand = [];
  let tot = 0;
  for (const T of E.lidTris) {
    if (T.i < 4 || T.i > 11) continue;
    const a = g3(m.pos, m.index[3 * T.t]),
      b = g3(m.pos, m.index[3 * T.t + 1]),
      c = g3(m.pos, m.index[3 * T.t + 2]);
    const ar = len(cross(sub(b, a), sub(c, a))) / 2,
      col = E.cols[T.j];
    const q = col.rows[T.i],
      wk = E.marks.marks(q.x, q.y).wn;
    const w =
      ar * (T.i === 4 ? mix(0.6, 1.6, col.up) * Q.cross : T.i < 8 ? 2.4 : T.i < 10 ? 1.4 : 0.7) * (1 + 2.5 * wk);
    tot += w;
    cand.push({ ...T, acc: tot });
  }
  const pick = () => {
    const x = R() * tot;
    let lo = 0,
      hi = cand.length - 1;
    while (lo < hi) {
      const h = (lo + hi) >> 1;
      if (cand[h].acc < x) lo = h + 1;
      else hi = h;
    }
    return cand[lo];
  };
  const lashT = E.lidTris.filter((T) => T.i === 3 && T.j > 3 && T.j < 27);
  const nLash = Math.round(list.length * 0.05 * Q.lash);
  const tmp = {},
    t2 = {};
  const surf = (x, y) => {
    const d = E.dAt(x, y);
    return d < E.ext * 0.7 ? Math.max(E.T(x, y), E.S1.at(x, y)) : E.S1.at(x, y);
  };
  list.forEach((s, n) => {
    const lash = n < nLash && lashT.length;
    const T = lash ? lashT[(R() * lashT.length) | 0] : pick();
    let b1 = R(),
      b2 = R();
    if (b1 + b2 > 1) {
      b1 = 1 - b1;
      b2 = 1 - b2;
    }
    C.tri[s] = T.t;
    C.bary[2 * s] = b1;
    C.bary[2 * s + 1] = b2;
    ctx.own[s] = 1;
    const root = rootOf(ctx, s),
      rp = [root[0], root[1], root[2] * E.side],
      [x, y, a] = E.toL(rp);
    const w = [1 - b1 - b2, b1, b2];
    let N = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const v = m.index[3 * T.t + k];
      for (let c = 0; c < 3; c++) N[c] += w[k] * m.nrm[3 * v + c] * (c === 2 ? E.side : 1);
    }
    N = norm(mix3(norm(N), E.Z, 0.2));
    const nr = O.near(x, y, tmp),
      d = Math.max(0, nr.d),
      g = clamp(d / E.ext);
    const ox = x + nr.nx * 0.004 * (1 - g),
      oy = y + nr.ny * 0.004 * (1 - g);
    const ref = S.at(ox, oy),
      dn = S.donor(ox, oy, R),
      r1 = R(),
      r2 = R(),
      r3 = R(),
      r4 = R();
    const grp = noise((x / E.L) * 7, (y / E.L) * 9, E.side * 3);
    let f = flowAt(E, nr);
    const kf = (E.shared ? 0.35 : 0) + 0.65 * ss(0.2, 1, g);
    f = [mix(f[0], ref.dir[0], kf), mix(f[1], ref.dir[1], kf)];
    const m0 = E.marks.marks(x, y, 0);
    if (!lash && m0.wn > 0) f = [mix(f[0], m0.wx, 0.8 * m0.wn), mix(f[1], m0.wy, 0.8 * m0.wn)];
    const lean = !lash && m0.wn < 0.3 && d < 0.25 * E.L && r3 < 0.25 * Q.cross * (0.6 + grp);
    if (lean) f = [f[0] - nr.nx * 0.6, f[1] - nr.ny * 0.6];
    if (lash) f = [f[0] + nr.nx * 0.3, f[1] + nr.ny * 0.3];
    const jit = (r4 - 0.5) * 0.45 + grp * 0.4,
      cj = Math.cos(jit),
      sj = Math.sin(jit);
    f = [f[0] * cj - f[1] * sj, f[0] * sj + f[1] * cj];
    {
      const l = Math.hypot(...f) || 1;
      f = [f[0] / l, f[1] / l];
    }
    const dl = dn >= 0 ? clamp(strandLen(C, K, dn) / ref.L, 0.7, 1.4) : 0.75 + 0.5 * r1;
    let L = mix(Math.min(furLenAt(E, nr), ref.L), ref.L, ss(0.3, 1.1, g)) * dl * Q.fur;
    if (lash) L = E.L * (0.07 + 0.05 * r1);
    if (lean) L *= 0.75;
    if (!lash && m0.wn > 0) L = mix(L, Math.max(L, E.L * (0.3 + 0.15 * r1)), m0.wn);
    const lift = lash ? 0.3 : clamp(mix(0.18, clamp(ref.lift, 0.1, 0.5), ss(0.1, 1, g)) * (0.8 + 0.4 * r2), 0.08, 0.6);
    const rw = rimWidth(O, nr.cu, nr.up),
      lim = lean ? rw * 0.3 : Math.min(d, rw * 0.9);
    if (!lash)
      for (let it = 0; it < 6; it++) {
        const e1 = O.near(x + f[0] * L, y + f[1] * L, t2).d,
          e2 = O.near(x + f[0] * L * 0.5, y + f[1] * L * 0.5, t2).d;
        if (Math.min(e1, e2) >= lim) break;
        if (it > 3) {
          L *= 0.7;
          continue;
        }
        f = [f[0] + nr.nx * 0.4, f[1] + nr.ny * 0.4];
        const l = Math.hypot(...f) || 1;
        f = [f[0] / l, f[1] / l];
      }
    const base = [];
    for (let i = 0; i < K; i++) {
      const t = i / (K - 1),
        mean =
          t < 0.5
            ? mix3(ref.c.slice(0, 3), ref.c.slice(3, 6), t * 2)
            : mix3(ref.c.slice(3, 6), ref.c.slice(6, 9), t * 2 - 1);
      base.push(dn >= 0 ? mix3(mean, g3(C.color, K * dn + i), 0.7) : mul(mean, 0.9 + 0.2 * r2));
    }
    const hj = grp + (R() - 0.5) * 0.7;
    const pickL = (l) => clamp(mix(l, r1 < l ? 1 : 0, 0.3)) * (lean ? 0.35 : 1);
    const l0 = pickL(linerAt(E, x + f[0] * L * 0.35, y + f[1] * L * 0.35, hj));
    const wm = warmOf(E, x, y);
    const bend = (R() - 0.5) * 0.25,
      run = L * Math.sqrt(Math.max(0.1, 1 - lift * lift));
    for (let i = 0; i < K; i++) {
      const t = i / (K - 1),
        o = 3 * (K * s + i),
        pr = K === 5 ? PROF[i] : Math.pow(t, 0.7);
      const px = x + (f[0] - f[1] * bend * t) * run * t,
        py = y + (f[1] + f[0] * bend * t) * run * t;
      let pa = a + L * lift * pr;
      if (i > 0 && !lash) {
        const sf = clamp(surf(px, py), a - L * 0.6, a + L * 0.6);
        pa = mix(a, sf, 0.7 * t + 0.3) + L * lift * pr;
      }
      E.put(C.pos, K * s + i, i ? E.toW(px, py, pa) : rp);
      const li = lash ? 1 : mix(l0, pickL(linerAt(E, px, py, hj)), 0.6);
      const col = lash ? mul(DEEP, 1 + 0.6 * t) : tone(E, base[i], li * (1 - 0.1 * t), wm);
      for (let c = 0; c < 3; c++) C.color[o + c] = col[c];
      C.ao[K * s + i] =
        (dn >= 0 ? mix(mix(ref.ao[0], ref.ao[1], t), C.ao[K * dn + i], 0.5) : mix(ref.ao[0], ref.ao[1], t)) *
        mix(0.92, 1, ss(0, 0.4, g)) *
        (1 - 0.25 * li);
    }
    E.put(C.nrm, s, N);
    C.width[s] =
      clamp(dn >= 0 ? mix(ref.w, C.width[dn], 0.5) : ref.w, 0.00018, 0.0006) *
      (lash ? 0.8 : mix(1.15, 1, g) * (1 + 0.4 * l0));
    C.opacity[s] = 1;
    if (C.gloss) C.gloss[s] = dn >= 0 ? C.gloss[dn] : ref.gl;
    if (C.groom?.on) C.groom.on[s] = 0;
    E.changed.add(s);
    E.movedS.add(s);
    if (dn >= 0) E.donorOf.set(s, dn);
    E.lineOf.set(s, lash ? 1 : l0);
  });
}

function treatBody(ctx, E, S, Q) {
  const { C, K } = ctx,
    O = E.O,
    tmp = {},
    painted = ctx.eyeShape?.painted;
  for (const h of S.near) {
    const { s, r, q, d } = h;
    if (d > E.marks.reach + 0.3 * E.L || C.opacity[s] <= 0) continue;
    const o = 3 * K * s,
      off = [r[0] - C.pos[o], r[1] - C.pos[o + 1], r[2] - C.pos[o + 2]];
    const P = [];
    for (let i = 0; i < K; i++)
      P.push([C.pos[o + 3 * i] + off[0], C.pos[o + 3 * i + 1] + off[1], (C.pos[o + 3 * i + 2] + off[2]) * E.side]);
    let moved = false,
      L = strandLen(C, K, s);
    if (Q.trim > 0 && L > 1e-5) {
      const nr = O.near(q[0], q[1], tmp),
        rw = rimWidth(O, nr.cu, nr.up);
      if (nr.d < rw * 0.6) {
        C.opacity[s] = 0;
        for (let i = 1; i < K; i++) P[i] = mad(P[0], sub(P[i], P[0]), 0.05);
        moved = true;
      } else {
        const cap = furLenAt(E, nr) * (E.shared ? 1.6 : 1.5),
          w = (1 - ss(0.4 * E.L, 1.0 * E.L, nr.d)) * clamp(Q.trim);
        let k = L > cap ? mix(1, cap / L, w) : 1;
        for (let i = 1; i < K; i++) {
          const e = E.toL(mad(P[0], sub(P[i], P[0]), k));
          if (e[2] > -0.005 && E.dAt(e[0], e[1]) < rw * 0.5) {
            k *= Math.max(0.25, (i - 0.6) / (K - 1));
            break;
          }
        }
        if (k < 0.999) {
          for (let i = 1; i < K; i++) P[i] = mad(P[0], sub(P[i], P[0]), k);
          moved = true;
          L *= k;
        }
      }
    }
    let tinted = false;
    if (Q.paint > 0 && !painted && C.opacity[s] > 0) {
      const jit = noise((q[0] / E.L) * 7, (q[1] / E.L) * 9, E.side * 3) + (hsh(s) - 0.5) * 0.7,
        hr = hsh(s + 977);
      const pickL = (l) => {
        l *= Q.paint;
        return clamp(mix(l, hr < l ? 1 : 0, 0.3));
      };
      const m0 = E.marks.marks(q[0], q[1], 0);
      if (Q.trim > 0 && L > 1e-4 && q[0] > E.O.xc) {
        if (m0.wn > 0.05) {
          const e = E.toL(P[K - 1]),
            dx = e[0] - q[0],
            dy = e[1] - q[1],
            dl = Math.hypot(dx, dy) || 1e-6,
            k = 0.75 * m0.wn;
          let nx = mix(dx / dl, m0.wx, k),
            ny = mix(dy / dl, m0.wy, k);
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny /= nl;
          const cs = (dx * nx + dy * ny) / dl,
            sn = (dx * ny - dy * nx) / dl,
            sc = mix(1, Math.min(1, (0.45 * E.L) / L), m0.wn);
          for (let i = 1; i < K; i++) {
            const a = E.toL(P[i]),
              ax = a[0] - q[0],
              ay = a[1] - q[1];
            P[i] = E.toW(
              q[0] + (ax * cs - ay * sn) * sc,
              q[1] + (ax * sn + ay * cs) * sc,
              q[2] + (a[2] - q[2]) * sc * mix(1, 0.8, m0.wn),
            );
          }
          moved = true;
          L *= sc;
        } else
          for (let i = 1; i < K; i++) {
            const a = E.toL(P[i]);
            if (E.marks.marks(a[0], a[1], 0).wing > 0.4) {
              const k = mix(1, Math.max(0.4, (i - 0.3) / (K - 1)), 0.8 * clamp(Q.trim));
              for (let j = 1; j < K; j++) P[j] = mad(P[0], sub(P[j], P[0]), k);
              moved = true;
              L *= k;
              break;
            }
          }
      }
      const e = E.toL(mix3(P[0], P[K - 1], 0.4));
      const l = pickL(linerAt(E, e[0], e[1], jit));
      const w = warmOf(E, e[0], e[1]) * Q.paint;
      let any = l > 0.003 || w > 0.003;
      const ls = [];
      for (let i = 0; i < K; i++) {
        const a = E.toL(P[i]);
        ls.push(mix(l, pickL(linerAt(E, a[0], a[1], jit)), 0.6));
        if (ls[i] > 0.003) any = true;
      }
      if (any) {
        for (let i = 0; i < K; i++) {
          C.color.set(tone(E, g3(C.color, K * s + i), ls[i] * (1 - (0.1 * i) / (K - 1)), w), o + 3 * i);
          C.ao[K * s + i] *= 1 - 0.25 * ls[i];
        }
        if (l > 0.3) C.width[s] *= 1 + 0.4 * l;
        tinted = true;
        E.lineOf.set(s, l);
      }
    }
    if (moved) {
      for (let i = 0; i < K; i++) E.put(C.pos, K * s + i, P[i]);
      ctx.own[s] = 1;
      if (C.groom?.on?.[s]) C.groom.len[s] = Math.max(L, 0.001);
      const rec = ctx._groom?.rec;
      if (rec?.shade?.[s] > 0) rec.shade[s] = Math.min(rec.shade[s], Math.max(L, 0.001));
      E.movedS.add(s);
    }
    if (moved || tinted) E.changed.add(s);
  }
  const rec = ctx._groom?.rec;
  if (rec?.w) {
    for (const [s, dn] of E.donorOf) {
      for (const k in rec) if (rec[k]?.length > s) rec[k][s] = rec[k][dn];
      if (rec.shade) rec.shade[s] = strandLen(C, K, s);
      if (rec.white) rec.white[s] = Math.min(rec.white[s], 0.2);
    }
    if (rec.tear) for (const [s, l] of E.lineOf) if (rec.w[s] > 0) rec.tear[s] = Math.max(rec.tear[s], l);
    E.recShared = true;
  }
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round(clamp(v, -1, 1) * 127) & 255;
const c4 = (r, g, b, a) =>
  (q8(Math.sqrt(Math.max(r, 0))) |
    (q8(Math.sqrt(Math.max(g, 0))) << 8) |
    (q8(Math.sqrt(Math.max(b, 0))) << 16) |
    (q8(a) << 24)) >>>
  0;

export function settlePacked(ctx, Pk, st) {
  const { eyes, Q, shape } = st,
    { m, C, K } = ctx;
  for (const L of Pk.look?.layers || []) if (L.name === 'lkEye') L.eyes = null;
  const mb = Pk.mesh,
    mf = new Float32Array(mb.buffer || mb, mb.byteOffset || 0),
    mu = new Uint32Array(mf.buffer, mf.byteOffset, mf.length);
  for (const E of eyes) {
    const fix = (v) => {
      for (let k = 0; k < 3; k++) {
        mf[24 * v + k] = m.pos[3 * v + k];
        mf[24 * v + 8 + k] = m.blink[3 * v + k];
      }
    };
    for (const r of [E.rg, E.rl, E.rc]) if (r) for (let v = r.i0; v < r.i1; v++) fix(v);
    for (const v of E.near) fix(v);
  }
  const late = !shape.settled;
  if (late) dress(ctx, eyes, Q, true);
  const hb = Pk.head,
    hf = new Float32Array(hb.buffer || hb, hb.byteOffset || 0),
    hu = new Uint32Array(hf.buffer, hf.byteOffset, hf.length),
    pu = Pk.pts;
  const total = Pk.nc + (Pk.nw || 0),
    lb = total * 12,
    hasL = hu.length >= lb + 4 * Pk.nc;
  const inv = new Int32Array(Pk.nc).fill(-1);
  for (let i = 0; i < Pk.nc; i++) inv[Pk.order[i]] = i;
  for (const E of eyes) {
    if (late)
      for (const v of E.changedV || [])
        mu[24 * v + 13] = c4(m.color[3 * v], m.color[3 * v + 1], m.color[3 * v + 2], m.mat[4 * v + 1]);
    let ch = 0,
      cd = 0,
      cn = 0;
    for (const v of E.near) {
      if (mf[24 * v + 21] <= 0) continue;
      const q = E.toL(E.pos(v)),
        d = E.dAt(q[0], q[1]);
      if (d > E.ext && d < E.ext + 0.4 * E.L) {
        ch += mf[24 * v + 20];
        cd += mf[24 * v + 21];
        cn++;
      }
    }
    if (cn) {
      ch /= cn;
      cd /= cn;
    } else {
      ch = 0.0015;
      cd = 1;
    }
    for (const L of E.lidInfo)
      if (L.i > 4) {
        const k = mix(0.6, 1, L.g);
        mf[24 * L.v + 20] = ch * k;
        mf[24 * L.v + 21] = cd * k;
      }
    for (const [v, , d] of E.touched)
      if (d < E.ext && mf[24 * v + 21] < cd * 0.5) {
        mf[24 * v + 20] = ch;
        mf[24 * v + 21] = cd;
      }
    for (const s of E.changed || []) {
      const i = inv[s];
      if (i < 0) continue;
      const o = 12 * i,
        pb = hu[o + 7];
      if (late) {
        if (E.movedS.has(s)) {
          const t = 3 * C.tri[s],
            an = rootOf(ctx, s),
            b1 = C.bary[2 * s],
            b2 = C.bary[2 * s + 1];
          hu[o] = m.index[t];
          hu[o + 1] = m.index[t + 1];
          hu[o + 2] = m.index[t + 2];
          hu[o + 3] = (clamp(b1) * 65535) | 0 | (((clamp(b2) * 65535) | 0) << 16);
          hf[o + 4] = an[0];
          hf[o + 5] = an[1];
          hf[o + 6] = an[2];
          hf[o + 8] = C.width[s];
          hf[o + 9] = strandLen(C, K, s);
          hu[o + 10] =
            (q8(C.nrm[3 * s] * 0.5 + 0.5) |
              (q8(C.nrm[3 * s + 1] * 0.5 + 0.5) << 8) |
              (q8(C.nrm[3 * s + 2] * 0.5 + 0.5) << 16) |
              (q8(C.opacity[s]) << 24)) >>>
            0;
          if (C.gloss) hu[o + 11] = ((hu[o + 11] & 0xff00ffff) | (q8(C.gloss[s] / 4) << 16)) >>> 0;
          for (let k = 0; k < K; k++) {
            const q = 3 * (K * s + k),
              p = 4 * (pb + k);
            pu[p] = (h16(C.pos[q] - an[0]) | (h16(C.pos[q + 1] - an[1]) << 16)) >>> 0;
            pu[p + 1] = ((pu[p + 1] & 0xffff0000) | h16(C.pos[q + 2] - an[2])) >>> 0;
          }
        }
        for (let k = 0; k < K; k++) {
          const q = 3 * (K * s + k);
          pu[4 * (pb + k) + 2] = c4(C.color[q], C.color[q + 1], C.color[q + 2], C.ao[K * s + k]);
        }
      }
      if (hasL) {
        const j = lb + 4 * i,
          c = g3(C.color, K * s + 2),
          wh = 1 - ss(0.25, 0.75, sat(c)),
          l = E.lineOf.get(s) || 0;
        if (hu[j + 1] === 0) {
          hu[j] = (s8((hsh(s) - 0.5) * 0.8) | (s8(wh * 0.5) << 8) | (s8(0.3 * l) << 16) | (s8(1) << 24)) >>> 0;
          hu[j + 1] = 4;
        } else if (hu[j + 1] === 4 && !E.recShared)
          hu[j] = ((hu[j] & 0xff0000ff) | (s8(wh) << 8) | (s8(0.3 * l) << 16)) >>> 0;
      }
    }
  }
}
