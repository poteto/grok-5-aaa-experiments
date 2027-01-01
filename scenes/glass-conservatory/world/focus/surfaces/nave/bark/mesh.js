import { components, findTubes, usable } from '../../bark-uv.js';
import { SKIN } from './skin.js';

export const TAG = 512,
  TAG_F = 576;
const { GW, GH, HMAX, CW, CH } = SKIN;
export const LOOP = 1.0;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function parse(buf) {
  const n = CW * CH * 3,
    grid = new Uint8Array(buf, 0, n),
    raw = new Int16Array(buf.slice(n));
  const tufts = [];
  for (let k = 0; k < SKIN.tufts; k++) {
    const o = k * 8;
    tufts.push({
      x: raw[o] / 1e4,
      y: raw[o + 1] / 1e4,
      L: raw[o + 2] / 1e4,
      W: raw[o + 3] / 1e4,
      lift: raw[o + 4] / 1e5,
      lean: raw[o + 5] / 1e4,
      stub: raw[o + 6],
      tone: raw[o + 7] / 1e4,
    });
  }
  return { grid, tufts };
}

export const fold = (v) => {
  if (v >= 0) return Math.min(v, GH);
  const m = -v % (2 * LOOP);
  return m < LOOP ? m : 2 * LOOP - m;
};
function cell(S, u, v, c) {
  const x = (u / GW) * CW - 0.5,
    y = clamp((fold(v) / GH) * CH - 0.5, 0, CH - 1.001),
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j;
  const i0 = ((i % CW) + CW) % CW,
    i1 = (i0 + 1) % CW,
    G = S.grid,
    k = (j * CW + i0) * 3 + c,
    k1 = (j * CW + i1) * 3 + c;
  return mix(mix(G[k], G[k1], a), mix(G[k + CW * 3], G[k1 + CW * 3], a), b) / 255;
}

class Out {
  constructor(base) {
    this.base = base;
    this.n = 0;
    this.ni = 0;
    this.d = new Float32Array(20 * 16384);
    this.I = new Uint32Array(3 * 32768);
    this.c = [0, 0, 0, 1];
    this.w = [0, 0, 0, 0];
    this.e = [2, 0, 0.3, 0.37];
  }
  v(p, n, u, v) {
    if ((this.n + 1) * 20 > this.d.length) {
      const z = new Float32Array(this.d.length * 2);
      z.set(this.d);
      this.d = z;
    }
    const o = this.n * 20,
      D = this.d;
    D[o] = p[0];
    D[o + 1] = p[1];
    D[o + 2] = p[2];
    D[o + 3] = n[0];
    D[o + 4] = n[1];
    D[o + 5] = n[2];
    D[o + 6] = u;
    D[o + 7] = v;
    for (let k = 0; k < 4; k++) {
      D[o + 8 + k] = this.c[k];
      D[o + 12 + k] = this.w[k];
      D[o + 16 + k] = this.e[k];
    }
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const z = new Uint32Array(this.I.length * 2);
      z.set(this.I);
      this.I = z;
    }
    const D = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20;
    const ux = D[B] - D[A],
      uy = D[B + 1] - D[A + 1],
      uz = D[B + 2] - D[A + 2],
      vx = D[C] - D[A],
      vy = D[C + 1] - D[A + 1],
      vz = D[C + 2] - D[A + 2];
    const s =
      (uy * vz - uz * vy) * (D[A + 3] + D[B + 3] + D[C + 3]) +
      (uz * vx - ux * vz) * (D[A + 4] + D[B + 4] + D[C + 4]) +
      (ux * vy - uy * vx) * (D[A + 5] + D[B + 5] + D[C + 5]);
    this.I[this.ni++] = this.base + a;
    this.I[this.ni++] = this.base + (s < 0 ? c : b);
    this.I[this.ni++] = this.base + (s < 0 ? b : c);
  }
  o(a, b, c, m) {
    if (this.ni + 3 > this.I.length) {
      const z = new Uint32Array(this.I.length * 2);
      z.set(this.I);
      this.I = z;
    }
    const D = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20;
    const ux = D[B] - D[A],
      uy = D[B + 1] - D[A + 1],
      uz = D[B + 2] - D[A + 2],
      vx = D[C] - D[A],
      vy = D[C + 1] - D[A + 1],
      vz = D[C + 2] - D[A + 2];
    const s =
      (uy * vz - uz * vy) * (D[A] + D[B] + D[C] - 3 * m[0]) +
      (uz * vx - ux * vz) * (D[A + 1] + D[B + 1] + D[C + 1] - 3 * m[1]) +
      (ux * vy - uy * vx) * (D[A + 2] + D[B + 2] + D[C + 2] - 3 * m[2]);
    this.I[this.ni++] = this.base + a;
    this.I[this.ni++] = this.base + (s < 0 ? c : b);
    this.I[this.ni++] = this.base + (s < 0 ? b : c);
  }
}

const isFern = (g, t) => {
  const E = g.extra,
    o = t.v0 * 4;
  return (
    E[o] === 2 &&
    Math.abs(E[o + 3] - 0.37) < 1e-3 &&
    t.seg >= 8 &&
    t.rings >= 12 &&
    t.len > 0.6 &&
    t.R[t.rings >> 1] > 0.06 &&
    t.C[(t.rings - 3) * 3 + 1] > t.C[1] + 0.4 &&
    g.uv[t.v0 * 2] < 400
  );
};

function build(g, t, S, out, view) {
  const { v0, seg, st, rings, C, R } = t,
    top = rings - 3,
    L = t.S[top];
  const refined = g.uv[v0 * 2] > 40;
  const win = Math.max(1, Math.round(0.08 / (L / top)));
  const A = new Float32Array((top + 1) * 4);
  for (let i = 0; i <= top; i++) {
    const w = Math.min(win, i, top - i);
    let s = [0, 0, 0, 0];
    for (let j = i - w; j <= i + w; j++) {
      s[0] += C[j * 3];
      s[1] += C[j * 3 + 1];
      s[2] += C[j * 3 + 2];
      s[3] += R[j];
    }
    for (let k = 0; k < 4; k++) A[i * 4 + k] = s[k] / (2 * w + 1);
  }
  const fAt = (s) => {
    s = clamp(s, 0, L);
    let lo = 0,
      hi = top;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (t.S[m] <= s) lo = m;
      else hi = m;
    }
    return lo + clamp((s - t.S[lo]) / Math.max(t.S[hi] - t.S[lo], 1e-6));
  };
  const axis = (s) => {
    const f = fAt(s),
      i = Math.min(Math.floor(f), top - 1),
      w = f - i,
      o = i * 4;
    return [mix(A[o], A[o + 4], w), mix(A[o + 1], A[o + 5], w), mix(A[o + 2], A[o + 6], w), mix(A[o + 3], A[o + 7], w)];
  };
  const up = (s) => {
    const a = axis(s - 0.1),
      b = axis(s + 0.1);
    return nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  };
  const NB = 8,
    band = new Float32Array(NB * 6),
    cnt = new Float32Array(NB);
  for (let i = 0; i <= top; i++) {
    const b = Math.min(NB - 1, Math.floor((t.S[i] / L) * NB));
    for (let k = 0; k < seg; k++) {
      const v = (v0 + i * st + k) * 4;
      for (let c = 0; c < 4; c++) band[b * 6 + c] += g.color[v + c];
      band[b * 6 + 4] += g.extra[v + 1];
      band[b * 6 + 5] += g.extra[v + 2];
      cnt[b]++;
    }
  }
  for (let b = 0; b < NB; b++)
    for (let c = 0; c < 6; c++) band[b * 6 + c] = cnt[b] ? band[b * 6 + c] / cnt[b] : b ? band[(b - 1) * 6 + c] : 0.1;
  const attr = (s) => {
    const x = clamp((s / L) * NB - 0.5, 0, NB - 1.001),
      b = Math.floor(x),
      w = x - b;
    return [0, 1, 2, 3, 4, 5].map((c) => mix(band[b * 6 + c], band[b * 6 + 6 + c], w));
  };
  const wind = (s) => {
    const v = (v0 + Math.round(fAt(s)) * st) * 4;
    return [g.wind[v], g.wind[v + 1], g.wind[v + 2], g.wind[v + 3]];
  };
  const rm = A[(top >> 1) * 4 + 3],
    swell = refined ? 0 : 0.014;
  const K = clamp(rm / 0.12, 0.75, 1.3);
  const seed =
    Math.floor(Math.abs(L * 7919 + rm * 104729 + C[top * 3] - C[0] * 1 + (C[top * 3 + 2] - C[2]) * 3571)) | 0;
  const R_ = rng(seed * 31 + 17),
    rr = (a, b) => a + (b - a) * R_();
  const turn = view.ang != null ? 0.5 - (view.ang - 0.3) / 6.2832 : R_();
  const u0 = (turn - Math.floor(turn)) * GW;
  const vs = clamp(GH / L, 0.85, 1.0) < 1 ? Math.max(GH / L, 0.92) : 1;
  const vOf = (s) => GH - 0.02 - (L - s) * vs;
  const sOf = (v) => L - (GH - 0.02 - v) / vs;
  const aOf = (u) => ((u - u0) / GW) * 6.283185;
  const detail = view.size;
  const near = detail > 0.3,
    mid = detail > 0.08;
  const NU = near ? 72 : mid ? 40 : 24,
    step = near ? 0.012 : mid ? 0.025 : 0.045,
    NV = Math.max(8, Math.round(L / step));
  const relief = near ? 1.1 : mid ? 0.9 : 0.5;
  const ph = rr(0, 6.28),
    ph2 = rr(0, 6.28);
  const body = (s, a) =>
    0.006 * K * Math.sin(s * 3.1 + ph) + 0.004 * K * Math.sin(2 * a + s * 1.7 + ph2) + 0.012 * K * (1 - ss(0, 0.7, s));
  const fade = (s) => ss(-0.05, 0.1, s) * (1 - ss(L - 0.14, L, s));
  const surf = (s, u, extra = 0) => {
    const q = axis(s),
      a = aOf(u),
      ca = Math.cos(a),
      sa = Math.sin(a),
      f = fade(s);
    const h = 0.016 * Math.tanh(((cell(S, u, vOf(s), 0) * HMAX - SKIN.z) * relief) / 0.016) * K + 0.003 * K;
    const r = q[3] + swell * f + (body(s, a) + h) * f + extra;
    return { p: [q[0] + ca * r, q[1], q[2] + sa * r], o: [ca, 0, sa], c: q, r };
  };
  const set = (s, k = 1, ao = 1) => {
    const b = attr(s);
    out.c = [b[0] * k, b[1] * k, b[2] * k, clamp(b[3] * ao)];
    out.e = [2, Math.round(b[4] * 50) / 50, Math.round(b[5] * 50) / 50, 0.37];
    out.w = wind(s);
  };
  const b0 = out.n;
  for (let j = 0; j <= NV + 2; j++) {
    const cap = j - NV,
      s = Math.min(j / NV, 1) * L,
      U = up(s);
    set(s);
    for (let k = 0; k <= NU; k++) {
      const u = u0 + (k / NU) * GW,
        q = surf(s, u);
      let p = q.p,
        n = nrm(add(q.o, U, -dot(q.o, U)));
      if (cap > 0) {
        const i = top + cap,
          r = R[i];
        p = [C[i * 3] + q.o[0] * r, C[i * 3 + 1], C[i * 3 + 2] + q.o[2] * r];
        n = nrm([q.o[0], cap * 0.8, q.o[2]]);
      }
      out.v(p, n, TAG + u, Math.min(vOf(s) + Math.max(cap, 0) * 0.01, GH));
      if (j && k) {
        const d = b0 + j * (NU + 1) + k,
          z = d - NU - 1;
        out.t(z - 1, d - 1, d);
        out.t(z - 1, d, z);
      }
    }
  }
  if (!mid) return { L, tris: 0 };
  const strand = (pts, w, n, u, v, du, dv) => {
    const m = pts.length - 1;
    let prev = null,
      pc = null;
    for (let i = 0; i < m; i++) {
      const p = pts[i],
        d = nrm(add(pts[i + 1], p, -1));
      let a = crs(d, n);
      if (dot(a, a) < 1e-6) a = crs(d, [1, 0, 0]);
      a = nrm(a);
      const b = crs(d, a);
      const t = i / m,
        r = w * (1 - 0.6 * t);
      const ring = [0, 1, 2].map((k) => {
        const an = k * 2.0944,
          e = add(
            a.map((x) => x * Math.cos(an)),
            b,
            Math.sin(an),
          );
        return out.v(add(p, e, r), nrm(add(n, e, 0.25)), TAG_F + u + du * t + k * 0.002, v + dv * t);
      });
      if (prev) {
        const c = add(pc, p).map((x) => x / 2);
        for (let k = 0; k < 3; k++) {
          const k1 = (k + 1) % 3;
          out.o(prev[k], prev[k1], ring[k1], c);
          out.o(prev[k], ring[k1], ring[k], c);
        }
      }
      prev = ring;
      pc = p;
    }
    const tip = out.v(pts[m], n, TAG_F + u + du, v + dv);
    for (let k = 0; k < 3; k++) out.o(prev[k], prev[(k + 1) % 3], tip, pc);
  };
  const t0 = out.ni;
  const fw = near ? 0.0017 : 0.003,
    segN = near ? 3 : 2;
  const hang = (s, u, len, lift, n, spread) => {
    const q = surf(s, u),
      U = up(s),
      N = nrm(add(q.o, U, 0.15)),
      dr = rr(-0.35, 0.35),
      ph = rr(0, 6.28);
    set(s, 0.9, 0.95);
    for (let i = 0; i < n; i++) {
      const l = Math.min(len * rr(0.6, 1.15), s - 0.02),
        o = rr(-1, 1) * spread,
        lf = lift * rr(0.5, 1.2),
        d2 = dr + rr(-0.15, 0.15),
        back = R_() < 0.3;
      if (l < 0.015) continue;
      const pts = [];
      for (let k = 0; k <= segN; k++) {
        const t = k / segN,
          e = lf * (back ? Math.sin(t * 2.8) : Math.sqrt(t)) - 0.006 * (1 - t) ** 3;
        pts.push(surf(s - l * t, u + o * (1 - 0.6 * t) + d2 * l * t + 0.005 * Math.sin(ph + t * 4 + i), e).p);
      }
      strand(pts, fw * rr(0.7, 1.3), N, u + o, vOf(s), d2 * l, -l);
    }
  };
  for (const T of S.tufts) {
    const s = sOf(T.y);
    if (s < 0.1 || s > L - 0.08) continue;
    const u = T.x;
    if (cell(S, u, T.y, 1) > 0.4) continue;
    if (T.stub) {
      if (!near || T.W < 0.013 || R_() < 0.5) continue;
      const q = surf(s, u),
        U = up(s),
        side = [-q.o[2], 0, q.o[0]];
      set(s, 0.85, 0.95);
      const dir = nrm(add(add(U, q.o, rr(0.6, 1.0)), side, T.lean * 0.6)),
        len = T.L * rr(0.35, 0.55) * K,
        rad = T.W * 0.8 * K;
      const root = add(q.p, q.o, -0.025),
        a = nrm(crs(dir, q.o)),
        b = crs(dir, a),
        M = 7,
        rs = [];
      const jag = Array.from({ length: M }, () => rr(-0.012, 0.012));
      for (const [z, k] of [
        [0, 1],
        [0.6, 1],
        [1, 0.85],
      ]) {
        const c = add(root, dir, (len + 0.025) * z);
        rs.push(
          Array.from({ length: M }, (_, m) => {
            const an = (m / M) * 6.2832,
              e = add(
                a.map((x) => x * Math.cos(an)),
                b,
                Math.sin(an) * 0.75,
              );
            return out.v(
              add(add(c, e, rad * k), dir, z === 1 ? jag[m] : 0),
              nrm(add(e, q.o, 1.2)),
              TAG_F + u + m * 0.004,
              T.y + T.L * (0.5 + 0.5 * z),
            );
          }),
        );
      }
      const cm = add(root, dir, (len + 0.025) * 0.5);
      for (let r = 0; r < 2; r++)
        for (let m = 0; m < M; m++) {
          const m1 = (m + 1) % M;
          out.o(rs[r][m], rs[r][m1], rs[r + 1][m1], cm);
          out.o(rs[r][m], rs[r + 1][m1], rs[r + 1][m], cm);
        }
      const end = add(root, dir, len + 0.025),
        cc = out.v(add(end, dir, -0.006), nrm(add(dir, q.o, 0.6)), TAG_F + u, T.y + T.L);
      for (let m = 0; m < M; m++) out.o(rs[2][m], rs[2][(m + 1) % M], cc, cm);
      continue;
    }
    if (!near && R_() < 0.5) continue;
    hang(s - T.L * 0.3, u, clamp(T.L * 0.55, 0.03, 0.065), rr(0.006, 0.014), near ? 6 : 2, T.W * 0.6);
  }
  const nS = Math.round(((near ? 130 : 40) * L) / 2.2);
  for (let i = 0; i < nS; i++)
    hang(
      0.08 + (L - 0.25) * Math.pow(R_(), 1.3),
      u0 + R_() * GW,
      rr(0.03, 0.065),
      rr(0.006, 0.016),
      near ? 5 : 1,
      0.014,
    );
  return { L, tris: (out.ni - t0) / 3 };
}

const FIELDS = [
  ['position', 0, 3],
  ['normal', 3, 3],
  ['uv', 6, 2],
  ['color', 8, 4],
  ['wind', 12, 4],
  ['extra', 16, 4],
];

export function rebuild(parts, S, viewOf, held) {
  const done = [];
  for (const p of parts) {
    if (!usable(p) || p.gen !== 'canopy') continue;
    const g = p.geometry,
      E = g.extra;
    if (!g.wind || !g.color) continue;
    let any = false;
    for (let i = 0; i < E.length; i += 4)
      if (E[i] === 2 && Math.abs(E[i + 3] - 0.37) < 1e-3) {
        any = true;
        break;
      }
    if (!any) continue;
    const comps = components(g),
      tubes = findTubes(g, comps).filter((t) => isFern(g, t));
    if (!tubes.length) continue;
    const P = g.position,
      I = g.index,
      nv = P.length / 3,
      drop = new Uint8Array(comps.ranges.length);
    const live = new Uint8Array(comps.ranges.length);
    for (let q = 0; q < I.length; q += 3) live[comps.comp[I[q]]] = 1;
    const out = new Out(nv);
    for (const t of tubes) {
      drop[t.ci] = 1;
      const top = t.rings - 3,
        C = t.C;
      const inside = (v) => {
        const y = P[v * 3 + 1];
        if (y < C[1] - 0.1 || y > C[top * 3 + 1] + 0.2) return false;
        let i = clamp(Math.round(((y - C[1]) / (C[top * 3 + 1] - C[1])) * top), 0, top);
        return Math.hypot(P[v * 3] - C[i * 3], P[v * 3 + 2] - C[i * 3 + 2]) < t.R[i] + 0.12;
      };
      comps.ranges.forEach(([a, b], ci) => {
        if (!live[ci] || drop[ci] || b - a > 80 || E[a * 4] !== 2) return;
        const piece = g.uv[a * 2] > 100 || (Math.abs(E[a * 4 + 2] - 0.2) < 1e-3 && b - a <= 60);
        if (piece && inside(a)) drop[ci] = 1;
      });
      const view = viewOf(
        Array.from({ length: 8 }, (_, i) => {
          const m = Math.round(((i + 0.5) / 8) * top) * 3;
          return [C[m], C[m + 1], C[m + 2]];
        }),
      );
      const r = build(g, t, S, out, view);
      done.push({ part: p.name, at: [+C[0].toFixed(2), +C[2].toFixed(2)], size: +view.size.toFixed(2), ...r });
    }
    const idx = new Uint32Array(I.length + out.ni);
    let n = 0;
    for (let q = 0; q < I.length; q += 3)
      if (!drop[comps.comp[I[q]]]) {
        idx[n++] = I[q];
        idx[n++] = I[q + 1];
        idx[n++] = I[q + 2];
      }
    idx.set(out.I.subarray(0, out.ni), n);
    const G = { index: idx.slice(0, n + out.ni) };
    for (const [f, a, w] of FIELDS) {
      const A = g[f],
        r = new Float32Array(A.length + out.n * w);
      r.set(A);
      for (let i = 0, q = A.length; i < out.n; i++) for (let k = 0; k < w; k++) r[q++] = out.d[i * 20 + a + k];
      G[f] = r;
    }
    held.set(G.position, P);
    Object.assign(g, G);
  }
  return done;
}
