import { TANK } from '../../../../gen/arch-wing-plan.js';
import { pieces, Buf, hash, clamp, mix } from '../../b/woodA-util.js';
import { noise } from '../../../../layout.js';

export const BX = TANK.bx1 + 0.05 + 0.69,
  BZ = TANK.cz + 1.85 - 0.45,
  BY = 0.00378;
const C = 0.5403,
  S = 0.8415;
const toW = (p) => [BX + p[0] * C + p[2] * S, p[1] + BY, BZ - p[0] * S + p[2] * C];
const dirW = (p) => [p[0] * C + p[2] * S, p[1], -p[0] * S + p[2] * C];
const toL = (x, y, z) => {
  const dx = x - BX,
    dz = z - BZ;
  return [dx * C - dz * S, y - BY, dx * S + dz * C];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const CUTS = [0, 0.36, 0.69, 1.0];
const PAINT = [0.065, 0.095, 0.08];

function sides() {
  const y0 = 0.4,
    y1 = 0.68,
    bx0 = -0.36,
    bx1 = 0.26,
    bz = 0.2,
    tx0 = -0.46,
    tx1 = 0.5,
    tz = 0.33;
  const lift = (x) => y0 + (x - bx0) * -0.06,
    ty = (x) => y1 + (x - tx0) * 0.05;
  const A = [bx0, lift(bx0), -bz],
    B = [bx1, lift(bx1), -bz],
    Cc = [bx1, lift(bx1), bz],
    D = [bx0, lift(bx0), bz];
  const A2 = [tx0, ty(tx0), -tz],
    B2 = [tx1, ty(tx1), -tz],
    C2 = [tx1, ty(tx1), tz],
    D2 = [tx0, ty(tx0), tz];
  return [
    [D, Cc, C2, D2, nrm([0, -0.4, 1])],
    [B, A, A2, B2, nrm([0, -0.4, -1])],
    [Cc, B, B2, C2, nrm([1, -0.7, 0])],
    [A, D, D2, A2, nrm([-1, -0.3, 0])],
  ];
}

function patch(buf, nu, nv, fn, out, col, ex) {
  const G = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(fn(i, j));
  const at = (i, j) => G[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)].p;
  let s = 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) s += dot(cross(sub(at(i + 1, j + 1), at(i, j)), sub(at(i, j + 1), at(i + 1, j))), out);
  const sg = s < 0 ? -1 : 1,
    base = buf.n,
    tmp = new Float32Array(20);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = G[j * (nu + 1) + i];
      let n = nrm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
      if (sg < 0) n = n.map((x) => -x);
      tmp.set(toW(q.p), 0);
      tmp.set(dirW(n), 3);
      tmp[6] = q.uv[0];
      tmp[7] = q.uv[1];
      tmp[8] = col[0];
      tmp[9] = col[1];
      tmp[10] = col[2];
      tmp[11] = q.ao ?? 1;
      tmp.set(q.w, 12);
      tmp.set(ex, 16);
      buf.add(tmp);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 2,
        d = a + nu + 1;
      if (sg > 0) buf.idx.push(a, b, c, a, c, d);
      else buf.idx.push(a, d, c, a, c, b);
    }
}
const enc = (panel, kind, u, t, v, e) => [-(8 + 4 * panel + clamp(u)), t, -(8 + 4 * kind + clamp(v)), e];

function board(buf, F, N, o) {
  const { L, Wd, th, panel, kind, seed, v0, v1, col, ex } = o;
  const nu = Math.max(6, Math.round(L / 0.04)),
    bev = 0.008;
  const r = (k) => hash(seed, k);
  const cup = (r(1) - 0.5) * 0.008,
    bow = (r(2) - 0.4) * 0.008;
  const knocks = Array.from({ length: 5 }, (_, i) => [
    r(10 + i),
    r(20 + i) < 0.6 ? 1 : 0,
    0.02 + 0.04 * r(30 + i),
    0.002 + 0.005 * r(40 + i),
  ]);
  const bite = (s, t) => {
    let b = 0;
    for (const [ks, kt, kw, kd] of knocks) {
      const d = (Math.abs(s - ks) * L) / kw;
      if (d < 1) b = Math.max(b, kd * (1 - d * d) * clamp(1 - Math.abs(t - kt) * 4));
    }
    return b;
  };
  const off = (s, t) => cup * (1 - (2 * t - 1) ** 2) + bow * Math.sin(Math.PI * s);
  const bt = bev / Wd;
  const outer = [
    [0, th / 2 - bev, 1],
    [bt, th / 2, 0.8],
    [bt * 1.6, th / 2, 0.2],
    [0.5, th / 2, 0],
    [1 - bt * 1.6, th / 2, 0.2],
    [1 - bt, th / 2, 0.8],
    [1, th / 2 - bev, 1],
  ];
  const innerR = [
    [0, -th / 2 + bev, 1],
    [bt, -th / 2, 0.7],
    [bt * 1.6, -th / 2, 0.1],
    [0.5, -th / 2, 0],
    [1 - bt * 1.6, -th / 2, 0.1],
    [1 - bt, -th / 2, 0.7],
    [1, -th / 2 + bev, 1],
  ];
  const P = (s, t, d) => {
    const b = bite(s, t);
    const tt = t < 0.5 ? t + b / Wd : t - b / Wd;
    const endIn = s < 0.02 || s > 0.98 ? ((noise(t * 5 + seed, s * 3, 3) - 0.5) * 0.012) / L : 0;
    return mad(F(s + endIn, tt), N, d + off(s, t));
  };
  const ss_ = (i) => (i === 0 ? 0 : i === nu ? 1 : (bev + ((L - 2 * bev) * (i - 1)) / (nu - 2)) / L);
  const face = (rows, k, sg) =>
    patch(
      buf,
      nu,
      rows.length - 1,
      (i, j) => {
        const s = ss_(i),
          [t, d, e] = rows[j];
        const end = i === 0 || i === nu;
        return {
          p: P(s, t, d - (end ? sg * bev * 0.7 : 0)),
          uv: [t * Wd + seed, s * L + seed],
          ao: (k === 1 ? 0.8 : 1) * (e > 0.9 ? 0.85 : 1),
          w: enc(panel, k, s, t, mix(v0, v1, t), end ? 1 : e),
        };
      },
      N.map((x) => x * sg),
      col,
      ex,
    );
  face(outer, kind, 1);
  face(innerR, kind === 0 ? 1 : kind, -1);
  const ek = kind === 0 ? 2 : kind;
  for (const t of [0, 1]) {
    const out = nrm(sub(F(0.5, t), F(0.5, 0.5)));
    patch(
      buf,
      nu,
      1,
      (i, j) => {
        const s = ss_(i);
        return {
          p: P(s, t, (j ? 1 : -1) * (th / 2 - bev)),
          uv: [j * th, s * L],
          ao: 0.7,
          w: enc(panel, ek, s, ek === 2 ? (t === 1 && v1 > 0.9 ? 1 : 0) : t, mix(v0, v1, t), 1),
        };
      },
      out,
      col,
      ex,
    );
  }
  for (const s of [0, 1]) {
    const out = nrm(sub(F(s, 0.5), F(0.5, 0.5)));
    patch(
      buf,
      4,
      1,
      (i, j) => {
        const t = i / 4;
        return {
          p: P(s, t, (j ? 1 : -1) * (th / 2 - bev * 0.7)),
          uv: [j * th, t * Wd],
          ao: 0.85,
          w: enc(panel, ek, s, ek === 2 ? 1 : t, mix(v0, v1, t), 1),
        };
      },
      out,
      col,
      ex,
    );
  }
}

export function rebuildBarrow(g) {
  const P = g.position,
    list = pieces(g);
  const drop = new Set();
  let slabs = 0;
  const kinds = new Map();
  for (const q of list) {
    const lo = [9, 9, 9],
      hi = [-9, -9, -9];
    for (const v of q.verts) {
      const l = toL(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], l[i]);
        hi[i] = Math.max(hi[i], l[i]);
      }
    }
    if (lo[0] < -1.1 || hi[0] > 1.0 || Math.abs(lo[2]) > 0.5) continue;
    const c = lo.map((l, i) => (l + hi[i]) / 2),
      ext = hi.map((h, i) => h - lo[i]);
    const inWheel = Math.hypot(c[0] - 0.62, c[1] - 0.23) < 0.24 && Math.abs(c[2]) < 0.04;
    if (
      !inWheel &&
      lo[1] > 0.33 &&
      ext[1] > 0.1 &&
      ext[1] < 0.45 &&
      (Math.abs(c[2]) > 0.2 || c[0] > 0.25 || c[0] < -0.34) &&
      ext[0] < 1.2
    ) {
      if (q.tris.length === 80) slabs++;
      for (const t of q.tris) drop.add(t);
      continue;
    }
    for (const v of q.verts) kinds.set(v, inWheel ? 5 : 4);
  }
  if (slabs !== 8) return null;
  const buf = new Buf(g);
  for (let t = 0; t < g.index.length; t += 3)
    if (!drop.has(t)) buf.idx.push(g.index[t], g.index[t + 1], g.index[t + 2]);
  for (const [v, k] of kinds) {
    const o = v * 20 + 12,
      e = clamp(buf.d[o + 1]);
    const id = Math.floor(g.extra[v * 4 + 3] * 7.99);
    buf.d.set(enc(id, k, 0.5, 0.5, 0.5, e), o);
  }
  sides().forEach(([a, b, c, d, out], side) => {
    const F = (u, v) => lerp(lerp(a, b, u), lerp(d, c, u), v);
    let N = nrm(cross(sub(b, a), sub(d, a)));
    if (dot(N, out) < 0) N = N.map((x) => -x);
    const H = len(sub(lerp(c, d, 0.5), lerp(a, b, 0.5)));
    for (let k = 0; k < 3; k++) {
      const seed = side * 3 + k + 1,
        gap = (0.006 + 0.002 * hash(seed, 56)) / H;
      const v0 = CUTS[k] + (k ? gap : 0.01),
        v1 = CUTS[k + 1] - (k < 2 ? gap : 0.01);
      const L = len(sub(F(1, (v0 + v1) / 2), F(0, (v0 + v1) / 2)));
      const e0 = side < 2 ? (0.01 + 0.035 * hash(seed, 51)) / L : -0.004 / L,
        e1 = side < 2 ? (0.01 + 0.035 * hash(seed, 52)) / L : -0.004 / L;
      const skew = (hash(seed, 53) - 0.5) * 0.03;
      const G = (s, t) => F(mix(-e0, 1 + e1, s), mix(v0, v1, t) + skew * (s - 0.5) * 0.5);
      const col = PAINT.map((x) => x * (0.85 + 0.3 * hash(seed, 54)));
      board(buf, G, N, {
        L,
        Wd: (v1 - v0) * H,
        th: 0.022,
        panel: side,
        kind: 0,
        seed,
        v0,
        v1,
        col,
        ex: [0.6, 0.04, 0.05, hash(seed, 55)],
      });
    }
    for (const u of [0.22, 0.78]) {
      const p = mad(F(u, 0), out, 0.022),
        q = mad(F(u, 1), out, 0.022),
        T = nrm(sub(q, p)),
        Sd = nrm(cross(out, T));
      const G = (s, t) => mad(lerp(p, q, s), Sd, (t - 0.5) * 0.048);
      board(buf, G, out, {
        L: len(sub(q, p)),
        Wd: 0.048,
        th: 0.024,
        panel: side + (u > 0.5 ? 4 : 0),
        kind: 3,
        seed: 20 + side * 2 + (u > 0.5 ? 1 : 0),
        v0: 0,
        v1: 1,
        col: PAINT.map((x) => x * 0.8),
        ex: [0.5, 0.05, 0.05, hash(side, u)],
      });
    }
  });
  return buf.build();
}
