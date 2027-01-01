import { weld, splitPoints } from './kit/lod.js';
import { VIEWS, measure, matchTint } from './kit/match.js';

export const THIN_KEEP = [1, 0.5, 0.25, 0.125];
export const hash01 = (i) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export const thinError = (size, l) => (l ? size * 0.12 * (1 / THIN_KEEP[l]) : 0);
const TOL = 0.08;

const view = (buf, nv, idx) => ({
  buf,
  b: new Uint8Array(buf),
  f: new Float32Array(buf),
  s: new Int8Array(buf),
  u: new Uint32Array(buf),
  nv,
  idx,
  ni: idx.length,
});
const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function coverage(P, I, views, box, res) {
  const [cx, cy, cz, R] = box,
    sc = res / 2 / R,
    nv = P.length / 3,
    X = new Float32Array(nv),
    Y = new Float32Array(nv),
    M = new Uint8Array(res * res);
  let total = 0;
  for (const V of views) {
    const f = nz(V),
      r = nz(cross(Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], f)),
      u = cross(f, r);
    for (let i = 0; i < nv; i++) {
      const x = P[i * 3] - cx,
        y = P[i * 3 + 1] - cy,
        z = P[i * 3 + 2] - cz;
      X[i] = (x * r[0] + y * r[1] + z * r[2]) * sc + res / 2;
      Y[i] = res / 2 - (x * u[0] + y * u[1] + z * u[2]) * sc;
    }
    M.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        ax = X[a],
        ay = Y[a],
        bx = X[b],
        by = Y[b],
        qx = X[c],
        qy = Y[c];
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 0.5)),
        x1 = Math.min(res - 1, Math.floor(Math.max(ax, bx, qx) - 0.5));
      if (x0 > x1) continue;
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, qy) - 0.5)),
        y1 = Math.min(res - 1, Math.floor(Math.max(ay, by, qy) - 0.5));
      if (y0 > y1) continue;
      const ar = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
      if (Math.abs(ar) < 1e-9) continue;
      const ia = 1 / ar;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const o = y * res + x;
          if (M[o]) continue;
          const px = x + 0.5,
            py = y + 0.5,
            w0 = ((qx - bx) * (py - by) - (qy - by) * (px - bx)) * ia;
          if (w0 < 0) continue;
          const w1 = ((ax - qx) * (py - qy) - (ay - qy) * (px - qx)) * ia;
          if (w1 < 0 || 1 - w0 - w1 < 0) continue;
          M[o] = 1;
          total++;
        }
    }
  }
  return total;
}

function fit(cov, ref, s0, top, expo) {
  let s = Math.min(top, Math.max(0.7, s0)),
    c = cov(s),
    best = { s, ratio: c / ref };
  let lo = null,
    hi = null;
  for (let it = 0; it < 8; it++) {
    const ratio = c / ref;
    if (Math.abs(ratio - 1) < Math.abs(best.ratio - 1)) best = { s, ratio };
    if (Math.abs(ratio - 1) < 0.015) break;
    if (ratio < 1) lo = { s, ratio };
    else hi = { s, ratio };
    let n =
      lo && hi
        ? lo.s + ((1 - lo.ratio) / (hi.ratio - lo.ratio)) * (hi.s - lo.s)
        : s * Math.pow(1 / Math.max(ratio, 0.05), expo);
    if (lo && hi) n = Math.min(Math.max(n, lo.s + 0.1 * (hi.s - lo.s)), hi.s - 0.1 * (hi.s - lo.s));
    n = Math.min(top, Math.max(0.7, n));
    if (Math.abs(n - s) < 1e-3) break;
    s = n;
    c = cov(s);
  }
  if (Math.abs(c / ref - 1) < Math.abs(best.ratio - 1)) best = { s, ratio: c / ref };
  return best;
}

function shapeOf(P, n, mode) {
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / n;
  const C = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = P[i * 3] - c[0],
      y = P[i * 3 + 1] - c[1],
      z = P[i * 3 + 2] - c[2];
    C[0] += x * x;
    C[1] += x * y;
    C[2] += x * z;
    C[3] += y * y;
    C[4] += y * z;
    C[5] += z * z;
  }
  let a = nz([C[0] + C[1] * 0.1 + 1e-12, C[3] + C[4] * 0.1 + 2e-12, C[5] + C[2] * 0.1 + 3e-12]);
  for (let it = 0; it < 24; it++)
    a = nz([
      C[0] * a[0] + C[1] * a[1] + C[2] * a[2],
      C[1] * a[0] + C[3] * a[1] + C[4] * a[2],
      C[2] * a[0] + C[4] * a[1] + C[5] * a[2],
    ]);
  if (mode === 'xz') a = [0, 1, 0];
  const b = nz(cross(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    d = cross(a, b),
    A = [a, b, d];
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const v = (P[i * 3] - c[0]) * A[k][0] + (P[i * 3 + 1] - c[1]) * A[k][1] + (P[i * 3 + 2] - c[2]) * A[k][2];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const e = [0, 1, 2].map((k) => hi[k] - lo[k]);
  const ctr = [0, 1, 2].map(
    (j) => c[j] + (A[0][j] * (lo[0] + hi[0])) / 2 + (A[1][j] * (lo[1] + hi[1])) / 2 + (A[2][j] * (lo[2] + hi[2])) / 2,
  );
  const wid = Math.max(e[1], e[2]),
    len = e[0];
  const long = mode === 'xz' ? true : mode === 'all' ? false : len > 2.5 * Math.max(wid, 1e-6);
  return { c: ctr, a: long ? a : null, len, wid: Math.max(wid, len * 0.02), size: Math.hypot(e[0], e[1], e[2]) };
}
function grow(S, s, x, y, z, out, o) {
  const dx = x - S.c[0],
    dy = y - S.c[1],
    dz = z - S.c[2];
  if (S.a) {
    const t = (dx * S.a[0] + dy * S.a[1] + dz * S.a[2]) * (1 - s);
    out[o] = S.c[0] + dx * s + S.a[0] * t;
    out[o + 1] = S.c[1] + dy * s + S.a[1] * t;
    out[o + 2] = S.c[2] + dz * s + S.a[2] * t;
  } else {
    out[o] = S.c[0] + dx * s;
    out[o + 1] = S.c[1] + dy * s;
    out[o + 2] = S.c[2] + dz * s;
  }
}
function growNormal(S, s, B, q) {
  if (!S.a) return;
  const x = B[q] / 127,
    y = B[q + 1] / 127,
    z = B[q + 2] / 127,
    t = x * S.a[0] + y * S.a[1] + z * S.a[2];
  const w = t * (1 - 1 / s),
    n = nz([x / s + S.a[0] * w, y / s + S.a[1] * w, z / s + S.a[2] * w]);
  for (let k = 0; k < 3; k++) B[q + k] = Math.round(n[k] * 127);
}

function rank(L, even) {
  const sz = L.map((q) => q.size).sort((a, b) => a - b),
    med = sz[L.length >> 1];
  const same = even ?? sz[Math.floor(L.length * 0.9)] < sz[Math.floor(L.length * 0.1)] * 1.3;
  if (same) {
    const C = new Float32Array(L.length * 3);
    L.forEach((q, i) => C.set(q.w || q.c, i * 3));
    const { order } = splitPoints(C, L.length, 1);
    order.forEach((j, i) => {
      L[j].rank = (i * 0.6180339887 + 0.5) % 1;
    });
  } else for (const q of L) q.rank = -(q.size * (0.5 + hash01(q.i + 1)));
  L.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return med;
}
const sphere = (lo, hi, grow = 1) => [
  (lo[0] + hi[0]) / 2,
  (lo[1] + hi[1]) / 2,
  (lo[2] + hi[2]) / 2,
  (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1) * grow,
];

const resFor = (box, wid) => Math.max(96, Math.min(512, Math.ceil((4 * box[3]) / Math.max(wid, 1e-4))));
const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

export function viewsToward(c, eyes) {
  if (!eyes?.length) return VIEWS;
  const out = [];
  for (const e of eyes) {
    const d = nz([e[0] - c[0], e[1] - c[1], e[2] - c[2]]);
    if (!out.some((o) => o[0] * d[0] + o[1] * d[1] + o[2] * d[2] > 0.9)) out.push(d);
    if (out.length === 3) break;
  }
  return out;
}

export function thinStatic(bytes, nv, idx, o = {}) {
  const f = new Float32Array(bytes.buffer, bytes.byteOffset, nv * 8),
    u = new Uint32Array(bytes.buffer, bytes.byteOffset, nv * 8),
    nt = idx.length / 3;
  const W = weld({ positions: f, stride: 8, indices: idx });
  const par = new Int32Array(W.count);
  for (let i = 0; i < W.count; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(W.id[idx[t]]);
    par[find(W.id[idx[t + 1]])] = a;
    par[find(W.id[idx[t + 2]])] = a;
  }
  const pid = new Int32Array(W.count).fill(-1),
    P = [],
    tp = new Int32Array(nt);
  for (let t = 0; t < nt; t++) {
    const r = find(W.id[idx[t * 3]]);
    let p = pid[r];
    if (p < 0) {
      p = pid[r] = P.length;
      P.push({ i: p, n: 0, b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
    }
    tp[t] = p;
    const q = P[p];
    q.n++;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 8;
      for (let a = 0; a < 3; a++) {
        const x = f[v + a];
        if (x < q.b[a]) q.b[a] = x;
        if (x > q.b[a + 3]) q.b[a + 3] = x;
      }
    }
  }
  if (P.length < 4) return null;
  const T = new Int32Array(nt);
  let at = 0;
  for (const q of P) {
    q.at = q.fill = at;
    at += q.n;
    q.c = [0, 1, 2].map((a) => (q.b[a] + q.b[a + 3]) / 2);
  }
  for (let t = 0; t < nt; t++) T[P[tp[t]].fill++] = t;
  const remap = new Int32Array(nv).fill(-1);
  for (const q of P) {
    const vs = [];
    for (let j = 0; j < q.n; j++)
      for (let k = 0; k < 3; k++) {
        const v = idx[T[q.at + j] * 3 + k];
        if (remap[v] < 0) {
          remap[v] = vs.length;
          vs.push(v);
        }
      }
    const pts = new Float32Array(vs.length * 3);
    vs.forEach((v, i) => {
      remap[v] = -1;
      pts[i * 3] = f[v * 8];
      pts[i * 3 + 1] = f[v * 8 + 1];
      pts[i * 3 + 2] = f[v * 8 + 2];
    });
    q.vs = vs;
    q.S = shapeOf(pts, vs.length, o.axis);
    q.size = q.S.size;
  }
  const C = new Float32Array(P.length * 3);
  P.forEach((q, i) => C.set(q.c, i * 3));
  const { order, cuts } = splitPoints(C, P.length, 320);
  const groups = [];
  for (let g = 0; g + 1 < cuts.length; g++) {
    const L = Array.from(order.subarray(cuts[g], cuts[g + 1]), (i) => P[i]).sort((a, b) => a.i - b.i);
    const size = rank(L, o.even),
      wid = median(L.map((q) => q.S.wid)),
      longs = L.filter((q) => q.S.a).length > L.length / 2;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const q of L)
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], q.b[a]);
        hi[a] = Math.max(hi[a], q.b[a + 3]);
      }
    const total = L.reduce((s, q) => s + q.n, 0),
      I0 = new Uint32Array(total * 3);
    let n = 0;
    for (const q of L)
      for (let j = 0; j < q.n; j++) {
        const t = T[q.at + j] * 3;
        I0[n++] = idx[t];
        I0[n++] = idx[t + 1];
        I0[n++] = idx[t + 2];
      }
    const levels = [{ error: 0, idx: I0 }];
    const sub = (K) => {
      let mv = 0,
        mt = 0;
      for (const q of K) {
        mv += q.vs.length;
        mt += q.n;
      }
      const m = view(new ArrayBuffer(mv * 32), mv, new Uint32Array(mt * 3)),
        own = new Int32Array(mv),
        src = new Float32Array(mv * 3);
      let v0 = 0,
        i0 = 0;
      K.forEach((q, qi) => {
        for (const v of q.vs) {
          remap[v] = v0;
          own[v0] = qi;
          for (let c = 0; c < 8; c++) m.u[v0 * 8 + c] = u[v * 8 + c];
          for (let a = 0; a < 3; a++) src[v0 * 3 + a] = f[v * 8 + a];
          v0++;
        }
        for (let j = 0; j < q.n; j++) for (let k = 0; k < 3; k++) m.idx[i0++] = remap[idx[T[q.at + j] * 3 + k]];
        for (const v of q.vs) remap[v] = -1;
      });
      const pos = new Float32Array(mv * 3);
      return {
        m,
        own,
        src,
        at: (s) => {
          for (let v = 0; v < mv; v++) grow(K[own[v]].S, s, src[v * 3], src[v * 3 + 1], src[v * 3 + 2], pos, v * 3);
          return pos;
        },
      };
    };
    const box = sphere(lo, hi, 1.05),
      views = viewsToward(box, o.eyes),
      res = resFor(box, wid);
    let full = null,
      ref = 0,
      refM = null;
    const mo = { views, res: Math.min(res, 160), sres: 96 };
    for (let l = 1; l < THIN_KEEP.length; l++) {
      if (o.errors && l > o.errors.length) break;
      const keepN = Math.round(L.length * THIN_KEEP[l]);
      if (keepN < 2) break;
      if (!full) {
        full = sub(L);
        ref = coverage(full.src, full.m.idx, views, box, res);
        if (!ref) break;
      }
      const K = L.slice(0, keepN),
        S = sub(K),
        keep = keepN / L.length;
      const F = fit(
        (s) => coverage(S.at(s), S.m.idx, views, box, res),
        ref,
        longs ? 1 / keep : 1 / Math.sqrt(keep),
        o.maxScale || (longs ? 5 : 3.5),
        longs ? 1 : 0.6,
      );
      if (Math.abs(F.ratio - 1) > TOL) break;
      const pos = S.at(F.s);
      for (let v = 0; v < S.m.nv; v++) {
        for (let a = 0; a < 3; a++) {
          const x = pos[v * 3 + a];
          S.m.f[v * 8 + a] = x;
          if (x < lo[a]) lo[a] = x;
          if (x > hi[a]) hi[a] = x;
        }
        growNormal(K[S.own[v]].S, F.s, S.m.s, v * 32 + 12);
      }
      if (o.tint) {
        refM ||= measure(full.m, box, mo);
        matchTint(S.m, refM, box, mo);
      }
      levels.push({
        error: o.errors ? o.errors[l - 1] : thinError(size, l),
        bytes: S.m.b,
        nv: S.m.nv,
        idx: S.m.idx,
        scale: F.s,
        cov: F.ratio,
      });
    }
    groups.push({ lo, hi, levels });
  }
  return groups;
}

export function thinInstanced(bytes, nv, idx, inst, o = {}) {
  const f = new Float32Array(bytes.buffer, bytes.byteOffset, nv * 8),
    n = inst.length / 16;
  if (n < 4) return null;
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) mean[k] += Math.hypot(inst[i * 16 + k], inst[i * 16 + 4 + k], inst[i * 16 + 8 + k]) / n;
  const pts = new Float32Array(nv * 3),
    sc = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++)
    for (let k = 0; k < 3; k++) {
      pts[v * 3 + k] = f[v * 8 + k];
      sc[v * 3 + k] = f[v * 8 + k] * mean[k];
    }
  const S = shapeOf(sc, nv, o.axis);
  const grown = (s) => {
    const out = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      grow(S, s, sc[v * 3], sc[v * 3 + 1], sc[v * 3 + 2], out, v * 3);
      for (let k = 0; k < 3; k++) out[v * 3 + k] /= mean[k] || 1;
    }
    return out;
  };
  const xf = (i, x, y, z, out, q) => {
    const t = i * 16;
    for (let r = 0; r < 3; r++)
      out[q + r] = inst[t + r * 4] * x + inst[t + r * 4 + 1] * y + inst[t + r * 4 + 2] * z + inst[t + r * 4 + 3];
  };
  const ctr = [0, 1, 2].map((k) => S.c[k] / (mean[k] || 1));
  const L = Array.from({ length: n }, (_, i) => {
    const w = [0, 0, 0];
    xf(i, ctr[0], ctr[1], ctr[2], w, 0);
    const k = Math.max(
      Math.hypot(inst[i * 16], inst[i * 16 + 4], inst[i * 16 + 8]) / (mean[0] || 1),
      Math.hypot(inst[i * 16 + 1], inst[i * 16 + 5], inst[i * 16 + 9]) / (mean[1] || 1),
    );
    return { i, w, size: S.size * k };
  });
  rank(L, o.even);
  const order = new Float32Array(n);
  L.forEach((q, j) => {
    order[q.i] = (j + 0.5) / n;
  });
  let sample = L;
  if (n > 400) {
    const C = new Float32Array(n * 3);
    L.forEach((q, i) => C.set(q.w, i * 3));
    const sp = splitPoints(C, n, 400),
      g = Math.floor((sp.cuts.length - 1) / 2);
    sample = Array.from(sp.order.subarray(sp.cuts[g], sp.cuts[g + 1]), (i) => L[i]);
  }
  const cap = Math.max(24, Math.floor(120000 / (idx.length / 3)));
  if (sample.length > cap) {
    const c0 = sample[0].w;
    sample = sample
      .slice()
      .sort(
        (a, b) =>
          Math.hypot(a.w[0] - c0[0], a.w[1] - c0[1], a.w[2] - c0[2]) -
          Math.hypot(b.w[0] - c0[0], b.w[1] - c0[1], b.w[2] - c0[2]),
      )
      .slice(0, cap);
  }
  const soup = (K, G) => {
    const P = new Float32Array(K.length * nv * 3),
      I = new Uint32Array(K.length * idx.length);
    K.forEach((q, j) => {
      for (let v = 0; v < nv; v++) xf(q.i, G[v * 3], G[v * 3 + 1], G[v * 3 + 2], P, (j * nv + v) * 3);
      for (let t = 0; t < idx.length; t++) I[j * idx.length + t] = idx[t] + j * nv;
    });
    return { P, I };
  };
  const A = soup(sample, pts),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < A.P.length; i += 3)
    for (let a = 0; a < 3; a++) {
      const x = A.P[i + a];
      if (x < lo[a]) lo[a] = x;
      if (x > hi[a]) hi[a] = x;
    }
  const box = sphere(lo, hi, 1.05),
    views = viewsToward(box, o.eyes),
    res = resFor(box, S.wid),
    ref = coverage(A.P, A.I, views, box, res);
  const levels = [];
  if (!ref) return { order, levels };
  for (let l = 1; l < THIN_KEEP.length; l++) {
    if (o.errors && l > o.errors.length) break;
    const keep = THIN_KEEP[l],
      K = sample.filter((q) => order[q.i] < keep);
    if (K.length < 2) break;
    const F = fit(
      (s) => {
        const B = soup(K, grown(s));
        return coverage(B.P, B.I, views, box, res);
      },
      ref,
      S.a ? 1 / keep : 1 / Math.sqrt(keep),
      o.maxScale || (S.a ? 5 : 3.5),
      S.a ? 1 : 0.6,
    );
    if (Math.abs(F.ratio - 1) > TOL) break;
    const G = grown(F.s),
      m = view(new ArrayBuffer(nv * 32), nv, idx);
    m.b.set(bytes.subarray(0, nv * 32));
    for (let v = 0; v < nv; v++) {
      m.f[v * 8] = G[v * 3];
      m.f[v * 8 + 1] = G[v * 3 + 1];
      m.f[v * 8 + 2] = G[v * 3 + 2];
      growNormal(S, F.s, m.s, v * 32 + 12);
    }
    const avg = (mean[0] + mean[1] + mean[2]) / 3 || 1;
    levels.push({
      error: o.errors ? o.errors[l - 1] : thinError(S.size, l) / avg,
      bytes: m.b,
      scale: F.s,
      cov: F.ratio,
      keep,
    });
  }
  return { order, levels };
}
