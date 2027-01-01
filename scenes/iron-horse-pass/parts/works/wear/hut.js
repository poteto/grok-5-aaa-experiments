import { MAT, SHAPE, rng, add, sub, mul, mad, dot, cross, nrm, len, clamp, UP } from '../kit.js';
import { SUN_DIR } from '../../../layout.js';
export const HUT = true;
const M = 5,
  T = 1 / 1024;
const AT = {
  g0: [4, 4, 300, 380],
  g1: [314, 4, 300, 380],
  front: [624, 4, 380, 250],
  back: [624, 264, 380, 250],
  r0: [4, 394, 460, 260],
  r1: [4, 664, 460, 260],
  deck: [624, 524, 380, 120],
  wood: [624, 654, 390, 160],
  iron: [624, 824, 180, 90],
  stone: [814, 824, 200, 90],
  door: [474, 394, 90, 200],
  glass: [474, 604, 80, 100],
  trim: [474, 714, 140, 300],
  dark: [4, 934, 200, 80],
  pipe: [214, 934, 200, 80],
};
const uv = (r, s, t) => [(r[0] + clamp(s, 0.004, 0.996) * r[2]) * T, (r[1] + clamp(t, 0.004, 0.996) * r[3]) * T];
function boards(w, seed) {
  const e = [0];
  let s = (Math.imul(seed, 2654435761) + 1) >>> 0,
    x = 0;
  while (x < w - 0.01) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    x += 0.22 + (((s >>> 16) & 255) / 255) * 0.12;
    if (x > w - 0.14) x = w;
    e.push(x);
  }
  return e;
}
function cut(r, holes) {
  let out = [r];
  for (const [a, b, c, d] of holes)
    out = out.flatMap((q) => {
      const [x0, y0, x1, y1] = q;
      if (c <= x0 || a >= x1 || d <= y0 || b >= y1) return [q];
      const o = [],
        l = Math.max(a, x0),
        m = Math.min(c, x1);
      if (a > x0) o.push([x0, y0, a, y1]);
      if (c < x1) o.push([c, y0, x1, y1]);
      if (b > y0) o.push([l, y0, m, b]);
      if (d < y1) o.push([l, d, m, y1]);
      return o;
    });
  return out.filter((q) => q[2] - q[0] > 0.004 && q[3] - q[1] > 0.004);
}
export function takeHut(W, E) {
  const A = E?.anchors?.watchHut,
    S = E?.hutSpot;
  if (!HUT || !A || !S) return null;
  const near = (p) => p.lineside && p.s === S.s && Math.hypot(p.c[0] - A[0], p.c[2] - A[2]) < 4;
  const mine = W.parts.filter(near),
    body = mine.find((p) => p.mat === MAT.CLAD && !p.roof),
    roofs = mine.filter((p) => p.mat === MAT.CLAD && p.roof);
  if (!body || roofs.length !== 2) return null;
  const f = W.site.F(S.s),
    U = f.H,
    V = mul(f.R, -(Math.sign(S.l) || -1));
  const loc = (p) => {
    const d = sub(p, A);
    return [dot(d, U), d[1], dot(d, V)];
  };
  const hu = body.L / 2,
    hv = body.hz,
    wall = body.hy * 2;
  const st = E.anchors.watchStove ? loc(E.anchors.watchStove) : [-1, wall + 2.5, -0.6];
  const pipe = mine.find((p) => p.shape === SHAPE.ROD && p.mat === MAT.IRON && p.L > 1);
  const drop = (W.wires || [])
    .map((w) => loc(w.b))
    .find((q) => Math.abs(q[0]) < hu + 0.3 && Math.abs(q[2]) < hv + 0.3 && q[1] > 1);
  const gone = new Set(
    mine.filter((p) => {
      const q = loc(p.c);
      if (p === body || roofs.includes(p) || p.mat === MAT.PAINT || p.mat === MAT.PANE) return true;
      if (p.mat === MAT.IRON && Math.hypot(q[0] - st[0], q[2] - st[2]) < 0.3) return true;
      return (
        p.mat === MAT.WOOD && p.shape === SHAPE.BOX && Math.abs(q[0]) < hu + 0.1 && q[2] > hv - 0.1 && q[2] < hv + 1.4
      );
    }),
  );
  W.parts = W.parts.filter((p) => !gone.has(p));
  for (const m of W.meshes.values()) {
    if (m.key[0] === 't' || !m.i.length) continue;
    const keep = [];
    for (let k = 0; k < m.i.length; k += 3) {
      const a = m.i[k] * 16;
      if (m.v[a + 8] === MAT.CLAD && Math.hypot(m.v[a] - A[0], m.v[a + 2] - A[2]) < 4) continue;
      keep.push(m.i[k], m.i[k + 1], m.i[k + 2]);
    }
    m.i = keep;
  }
  const ay = roofs[0].ay,
    rise = (hv * Math.hypot(ay[0], ay[2])) / Math.max(ay[1], 0.2);
  const P = (u, y, v) => [A[0] + U[0] * u + V[0] * v, A[1] + y, A[2] + U[2] * u + V[2] * v];
  const keepR = W.R.at(),
    o = { s: S.s, lineside: true, flex: null, mat: MAT.HOLE };
  W.beam(P(-hu + 0.2, wall / 2, 0), P(hu - 0.2, wall / 2, 0), wall - 0.1, hv * 2 - 0.4, UP, o);
  for (const k of [0.25, 0.6])
    W.beam(P(-hu + 0.2, wall + rise * k, 0), P(hu - 0.2, wall + rise * k, 0), rise * 0.4, hv * 2 * (0.75 - k), UP, o);
  W.R.at(keepR);
  const g = (u, v) => {
    const p = P(u, 0, v);
    return W.site.gh(p[0], p[2]) - A[1];
  };
  return {
    A,
    U,
    V,
    s: S.s,
    l: S.l,
    hu,
    hv,
    wall,
    rise,
    st,
    top: pipe ? loc(pipe.o)[1] + pipe.L : st[1] - 0.2,
    drop,
    g,
  };
}
export function buildHut(G, h) {
  const { hu, hv, wall, rise } = h,
    R = rng(1907),
    sl = rise / hv,
    OV = 0.45,
    RU = hu + 0.4,
    EV = hv + OV,
    RIDGE = wall + rise;
  const L = nrm([dot(SUN_DIR, h.U), SUN_DIR[1], dot(SUN_DIR, h.V)]),
    LIFT = 0.14;
  const sag = (u, v) =>
    0.1 * Math.max(0, 1 - (u / RU) ** 2) * (1 - (0.5 * Math.abs(v)) / EV) + 0.012 * Math.sin(u * 2.3 + v);
  const roofY = (u, v) => RIDGE + LIFT - Math.abs(v) * sl - sag(u, v);
  const lit = (p) => {
    let t0 = 0.002,
      t1 = 20;
    for (const [a, lo, hi] of [
      [0, -hu + 0.01, hu - 0.01],
      [1, -3, wall],
      [2, -hv + 0.01, hv - 0.01],
    ]) {
      const d = L[a] || 1e-6,
        i = (lo - p[a]) / d,
        j = (hi - p[a]) / d;
      t0 = Math.max(t0, Math.min(i, j));
      t1 = Math.min(t1, Math.max(i, j));
    }
    if (t0 <= t1) return 0;
    for (const e of [-1, 1]) {
      const t = (RIDGE + LIFT - 0.1 - (p[1] + sl * e * p[2])) / (L[1] + sl * e * L[2] || 1e-6);
      const v = (p[2] + L[2] * t) * e;
      if (t > 0.01 && Math.abs(p[0] + L[0] * t) < RU && v > 0 && v < EV) return 0;
    }
    return 1;
  };
  const face = (P, UV, n, o = {}) => {
    const vis = o.vis ?? (dot(n, L) < -0.05 ? 0 : o.up || lit(mad(mul(P.reduce(add), 1 / P.length), n, 0.03)));
    const ids = P.map((p, i) =>
      G.vert(p, n, M, (o.ao ?? 1) * (o.wall ? 0.75 + 0.25 * clamp(p[1] / 0.6) : 1), [
        UV[i][0],
        UV[i][1],
        vis,
        o.k || 0,
      ]),
    );
    const e = (k) => sub(P[k], P[0]);
    if (dot(add(cross(e(1), e(2)), cross(e(2), e(P.length - 1))), n) < 0) ids.reverse();
    for (let i = 1; i + 1 < ids.length; i++) G.i.push(ids[0], ids[i], ids[i + 1]);
  };
  const quad = (f, m = 1, k = 1) => [f(0, 0), f(m, 0), f(m, k), f(0, k)],
    DARK = [0, 1, 2, 3].map(() => uv(AT.dark, 0.5, 0.5));
  const mat = (name, k) => {
    const r = AT[name],
      w = r[2] / 100,
      hh = r[3] / 100;
    if (name === 'trim') {
      const i = k ?? R.i(9),
        o = R() * 0.3;
      return (a, b) => uv(r, (i * 0.15 + 0.01 + clamp(b, 0, 0.13)) / w, (a + o) / hh);
    }
    if (name === 'wood') {
      const i = k ?? R.i(8),
        o = R() * 0.8;
      return (a, b) => uv(r, (a + o) / w, (i * 0.2 + 0.01 + clamp(b, 0, 0.18)) / hh);
    }
    const o = R() * 0.4,
      o2 = R() * 0.3;
    return (a, b) => uv(r, (a * 0.5 + o) / w, (b + o2) / hh);
  };
  const obox = (c, X, Y, Z, m, o = {}) => {
    const ax = [X, Y, Z],
      ln = ax.map(len),
      f = typeof m === 'string' ? mat(m) : m;
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        const i = a === 0 ? 1 : 0,
          j = 3 - a - i,
          C = mad(c, ax[a], s),
          n = mul(ax[a], s / ln[a]);
        if (o.back && dot(n, o.back) > 0.9) continue;
        face(
          quad((p, q) => mad(mad(C, ax[i], p * 2 - 1), ax[j], q * 2 - 1)),
          quad(f, 2 * ln[i], 2 * ln[j]),
          n,
          o,
        );
      }
  };
  const beam = (a, b, w, d, hint, m, o) => {
    const X = mul(sub(b, a), 0.5),
      x = nrm(X),
      y = nrm(mad(hint, x, -dot(hint, x))),
      z = cross(x, y);
    obox(add(a, X), X, mul(y, w / 2), mul(z, d / 2), m, o);
  };
  const WIN = (x) => ({ x, y: 1.025, w: 0.8, h: 0.95 });
  const walls = [
    {
      O: [-hu, 0, hv],
      A: [1, 0, 0],
      N: [0, 0, 1],
      w: 2 * hu,
      cw: 3.8,
      ch: 2.5,
      at: AT.front,
      seed: 1,
      ops: [WIN(1.0), { x: 2.6, y: 0, w: 0.9, h: 2.0, door: 1 }],
    },
    {
      O: [hu, 0, -hv],
      A: [-1, 0, 0],
      N: [0, 0, -1],
      w: 2 * hu,
      cw: 3.8,
      ch: 2.5,
      at: AT.back,
      seed: 2,
      ops: [WIN(1.5)],
    },
    {
      O: [hu, 0, hv],
      A: [0, 0, -1],
      N: [1, 0, 0],
      w: 2 * hv,
      cw: 3.0,
      ch: 3.8,
      at: AT.g0,
      seed: 3,
      ops: [WIN(1.5)],
      gable: 1,
    },
    {
      O: [-hu, 0, -hv],
      A: [0, 0, 1],
      N: [-1, 0, 0],
      w: 2 * hv,
      cw: 3.0,
      ch: 3.8,
      at: AT.g1,
      seed: 4,
      ops: [WIN(1.5)],
      gable: 1,
    },
  ];
  const REC = 0.13;
  for (const Wl of walls) {
    const { O, A, N, w, cw, ch, at } = Wl,
      kx = w / cw,
      ky = (Wl.gable ? RIDGE : wall) / ch;
    const P = (x, y, d = 0) => [O[0] + A[0] * x + N[0] * d, y, O[2] + A[2] * x + N[2] * d];
    const top = (x) => (Wl.gable ? RIDGE + LIFT - 0.08 - Math.abs(x - w / 2) * sl : wall);
    const tuv = (x, y) => uv(at, x / kx / cw, 1 - y / ky / ch);
    const ops = Wl.ops.map((o) => ({
      ...o,
      x0: (o.x - o.w / 2) * kx,
      x1: (o.x + o.w / 2) * kx,
      y0: o.y * ky,
      y1: (o.y + o.h) * ky,
    }));
    const holes = ops.map((o) => [o.x0, o.y0, o.x1, o.y1]);
    const sa = dot(L, A),
      sn = dot(L, N),
      sunny = sn > 0.02;
    const shx = sunny ? clamp(-sa / sn, -1.1, 1.1) : 0,
      shy = sunny ? -L[1] / sn : 0;
    const casters = [];
    const recv = [];
    const wb = (x0, y0, x1, y1, d0, d1, m, o = {}, vert) => {
      const c = P((x0 + x1) / 2, (y0 + y1) / 2, (d0 + d1) / 2),
        X = mul(A, (x1 - x0) / 2),
        Y = [0, (y1 - y0) / 2, 0],
        Z = mul(N, (d1 - d0) / 2);
      const oo = { back: mul(N, -1), ao: sunny ? 1 : 1.25, ...o };
      if (d1 <= 0.01 && oo.vis === undefined) oo.vis = sunny ? 0.75 : 0;
      vert ? obox(c, Y, X, Z, m, oo) : obox(c, X, Y, Z, m, oo);
      if (d1 > 0.01) casters.push([x0, y0, x1, y1, d1]);
    };
    let eave = 99;
    if (sunny && !Wl.gable) {
      for (let y = wall; y > 0; y -= 0.01)
        if (lit(P(w / 2, y, 0.01))) {
          eave = y;
          break;
        }
    }
    const E = boards(cw, Wl.seed).map((x) => x * kx);
    for (let k = 0; k + 1 < E.length; k++) {
      const d = R.s(0.006),
        tilt = R.s(0.05);
      const T1 = Wl.gable ? RIDGE + LIFT : wall;
      for (const q of cut([E[k], 0, E[k + 1], T1], holes))
        recv.push({ q, d, n: nrm(mad(N, A, tilt)), map: tuv, clip: Wl.gable });
      if (k > 0)
        for (const q of cut([E[k] - 0.03, 0.16, E[k] + 0.03, T1], holes)) {
          const bd = 0.02 + R() * 0.006;
          recv.push({ q, d: bd, n: N, map: tuv, clip: Wl.gable });
          casters.push([...q, bd]);
          for (const [x, s] of [
            [q[0], -1],
            [q[2], 1],
          ]) {
            const y1 = Math.min(q[3], top(x));
            face(
              [P(x, q[1], -0.01), P(x, q[1], bd), P(x, y1, bd), P(x, y1, -0.01)],
              [tuv(x, q[1]), tuv(x + 0.02, q[1]), tuv(x + 0.02, y1), tuv(x, y1)],
              mul(A, s),
              { ao: 0.8 },
            );
          }
        }
    }
    for (const [a, b] of [
      [-0.03, 0.12],
      [w - 0.12, w + 0.03],
    ])
      wb(a, 0.12, b, Wl.gable ? wall - 0.02 : wall, -0.01, 0.045, mat('trim', sunny ? 2 + Wl.seed : 1), {}, 1);
    wb(
      -0.03,
      wall - (Wl.gable ? 0.12 : 0.2),
      w + 0.03,
      wall + (Wl.gable ? 0.02 : -0.02),
      -0.01,
      0.055,
      mat('trim', Wl.gable ? 2 : 4),
    );
    for (const q of cut([-0.04, 0, w + 0.04, 0.16], holes)) wb(q[0], q[1], q[2], q[3], -0.01, 0.055, 'wood');
    for (const o of ops) {
      const { x0, x1, y0, y1 } = o,
        dep = o.door ? 0.1 : Wl.gable ? 0.07 : REC,
        jm = mat('trim', 6);
      const rv = (a, b, c, d, n) =>
        face(
          quad((p, q) => P(a + (c - a) * p, b + (d - b) * p, -dep * q)),
          quad(jm, 0.9, 0.12),
          n,
          { ao: 0.7, vis: sunny ? 0.7 : 0 },
        );
      rv(x0, y0, x0, y1, A);
      rv(x1, y0, x1, y1, mul(A, -1));
      rv(x0, y1, x1, y1, [0, -1, 0]);
      rv(x0, y0, x1, y0, UP);
      const pane = (at, d, o) =>
        recv.push({
          q: [x0, y0, x1, y1],
          d,
          n: N,
          hole: 1,
          map: (x, y) => uv(at, (x - x0) / (x1 - x0), 1 - (y - y0) / (y1 - y0)),
          ...o,
        });
      const cw2 = Wl.gable ? 0.12 : 0.1,
        tm = mat('trim', R.i(sunny ? 6 : 2));
      wb(x0 - cw2, y0, x0, y1, -0.01, 0.05, tm, {}, 1);
      wb(x1, y0, x1 + cw2, y1, -0.01, 0.05, tm, {}, 1);
      wb(x0 - cw2 - 0.02, y1, x1 + cw2 + 0.02, y1 + 0.12, -0.01, 0.055, tm);
      wb(x0 - cw2 - 0.05, y1 + 0.12, x1 + cw2 + 0.05, y1 + 0.15, -0.01, 0.09, tm);
      if (o.door) {
        pane(AT.door, -dep, { dim: 0.8 });
        const dm = (a, b) => uv(AT.door, 0.36 + b / 0.9, 0.75 - a / 2),
          dv = { ao: 0.9, vis: sunny ? 0.85 : 0 },
          dl = { ao: 0.8, vis: 0.1 };
        for (const [a, b] of [
          [x0, x0 + 0.11],
          [x1 - 0.11, x1],
        ])
          wb(a, y0, b, y1, -dep, -dep + 0.025, dm, shx > 0 === (a === x0) ? dl : dv, 1);
        for (const [y, t] of [
          [0.12, 0.2],
          [0.95, 0.16],
          [1.9, 0.14],
        ])
          wb(x0 + 0.11, y0 + y - t / 2, x1 - 0.11, y0 + y + t / 2, -dep, -dep + 0.025, dm, dv);
        beam(P(x0 + 0.16, y0 + 0.26, -dep + 0.012), P(x1 - 0.16, y0 + 0.83, -dep + 0.012), 0.1, 0.022, UP, dm, dv);
        for (const y of [0.4, 1.65])
          wb(x0 - 0.01, y0 + y - 0.025, x0 + 0.3, y0 + y + 0.025, -dep + 0.025, -dep + 0.035, 'iron');
        wb(x1 - 0.08, y0 + 0.98, x1 - 0.04, y0 + 1.14, -dep + 0.02, -dep + 0.07, 'iron');
        wb(x0 - 0.02, y0 - 0.03, x1 + 0.02, y0 + 0.03, -dep, 0.06, 'wood');
      } else {
        if (Wl.gable)
          for (const k of [-1, 1]) {
            const a = k < 0 ? x0 - cw2 - 0.4 : x1 + cw2 + 0.02,
              b = a + 0.38,
              dm = (p, q) => uv(AT.door, 0.05 + q / 0.9 + (k > 0 ? 0.5 : 0), 0.8 - p / 2);
            wb(a, y0, b, y1, 0.03, 0.06, dm, { ao: 1 }, 1);
            for (const y of [y0 + 0.15, y1 - 0.15])
              wb(a + 0.02, y - 0.05, b - 0.02, y + 0.05, 0.06, 0.085, dm, { ao: 1.3 });
          }
        wb(x0 - cw2 - 0.05, y0 - 0.05, x1 + cw2 + 0.05, y0 + 0.01, -dep, 0.11, tm);
        wb(x0 - cw2, y0 - 0.15, x1 + cw2, y0 - 0.05, -0.01, 0.045, tm);
        pane(AT.glass, -dep - 0.03, { k: sunny ? 1 : 0.4 });
        const ym = (y0 + y1) / 2,
          sm = mat('trim', sunny ? 8 : 1),
          so = { ao: sunny ? 0.9 : 1.2, vis: sunny ? 0.5 : 0 };
        for (const [ya, yb, d] of [
          [ym, y1, -dep + 0.03],
          [y0, ym, -dep],
        ]) {
          const s = 0.04,
            z0 = d - 0.03,
            z1 = d + 0.01;
          wb(x0, ya, x0 + s, yb, z0, z1, sm, so, 1);
          wb(x1 - s, ya, x1, yb, z0, z1, sm, so, 1);
          wb(x0 + s, ya, x1 - s, ya + s, z0, z1, sm, so);
          wb(x0 + s, yb - s, x1 - s, yb, z0, z1, sm, so);
          const xm = (x0 + x1) / 2,
            yc = (ya + yb) / 2;
          wb(xm - 0.013, ya + s, xm + 0.013, yb - s, z0, z1 - 0.01, sm, so, 1);
          if (!Wl.gable) wb(x0 + s, yc - 0.013, x1 - s, yc + 0.013, z0, z1 - 0.01, sm, so);
        }
      }
    }
    if (Wl.gable) {
      const c = w / 2,
        y = wall + 0.35;
      face(
        [P(c - 0.2, y, 0.04), P(c + 0.2, y, 0.04), P(c + 0.2, y + 0.36, 0.04), P(c - 0.2, y + 0.36, 0.04)],
        DARK,
        N,
        { ao: 0.4 },
      );
      for (let i = 0; i < 5; i++) wb(c - 0.2, y + 0.03 + i * 0.07, c + 0.2, y + 0.065 + i * 0.07, 0.03, 0.07, 'trim');
      wb(c - 0.26, y - 0.05, c - 0.2, y + 0.41, -0.01, 0.07, 'trim', {}, 1);
      wb(c + 0.2, y - 0.05, c + 0.26, y + 0.41, -0.01, 0.07, 'trim', {}, 1);
      wb(c - 0.2, y - 0.05, c + 0.2, y, -0.01, 0.08, 'trim');
      wb(c - 0.2, y + 0.36, c + 0.2, y + 0.41, -0.01, 0.08, 'trim');
    }
    for (const r of recv) {
      const poly = (pts, vis) =>
        face(
          pts.map((p) => P(p[0], p[1], r.d)),
          pts.map((p) => r.map(...p)),
          r.n,
          { vis, k: r.k, ao: r.dim || (r.hole ? 0.7 : 1), wall: 1 },
        );
      const emit = (q, vis) => {
        const [x0, y0, x1, y1] = q;
        let pts = [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ];
        if (r.clip) {
          if (y0 >= Math.max(top(x0), top(x1))) return;
          const m = w / 2,
            tp = (x) => [x, Math.max(y0, Math.min(y1, top(x)))];
          pts = [[x0, y0], [x1, y0], tp(x1)];
          if (x0 < m && x1 > m) pts.push(tp(m));
          pts.push(tp(x0));
        }
        poly(pts, vis);
      };
      if (!sunny) {
        emit(r.q, 0);
        continue;
      }
      if (r.hole) {
        const [a, b, c, d] = r.q,
          ox = shx * -r.d,
          I = [a + Math.max(ox, 0), b, c + Math.min(ox, 0), Math.min(d - shy * r.d, eave)];
        if (I[2] <= I[0] || I[3] <= I[1]) {
          emit(r.q, 0);
          continue;
        }
        emit(I, 1);
        for (const q of cut(r.q, [I])) emit(q, 0.1);
        continue;
      }
      const sh = [[-9, eave, 99, 99]];
      if (Wl.gable) {
        const [x0, y0, x1, y1] = r.q,
          edge = (x) => {
            let y = top(x);
            while (y > wall - 1 && !lit(P(x, y, 0.03))) y -= 0.03;
            return y;
          };
        const ya = edge(x0 + 0.01),
          yb = edge(x1 - 0.01),
          lo = Math.max(y0, Math.min(ya, yb));
        if (lo < Math.min(y1, Math.max(top(x0), top(x1)))) {
          const A1 = clamp(ya, y0, y1),
            B1 = clamp(yb, y0, y1),
            ta = clamp(top(x0), y0, y1),
            tb = clamp(top(x1), y0, y1);
          poly(
            [
              [x0, Math.min(A1, ta)],
              [x1, Math.min(B1, tb)],
              [x1, tb],
              [x0, ta],
            ],
            0.1,
          );
          if (lo <= y0 + 0.004) continue;
          poly(
            [
              [x0, lo],
              [x1, lo],
              [x1, Math.min(B1, tb)],
              [x0, Math.min(A1, ta)],
            ],
            1,
          );
          r.q = [x0, y0, x1, lo];
        }
      }
      for (const c of casters) {
        const dd = c[4] - r.d;
        if (dd < 0.012) continue;
        const ox = shx * dd,
          oy = shy * dd,
          s = [
            Math.min(c[0], c[0] + ox),
            Math.min(c[1], c[1] + oy),
            Math.max(c[2], c[2] + ox),
            Math.max(c[3], c[3] + oy),
          ];
        if (s[2] > r.q[0] && s[0] < r.q[2] && s[3] > r.q[1] && s[1] < r.q[3]) sh.push(s);
      }
      const open = cut(r.q, sh);
      for (const q of open) emit(q, 1);
      for (const q of cut(r.q, open)) emit(q, 0.3);
    }
  }
  const NS = 12,
    NC = 13,
    TH = 0.06;
  for (const e of [1, -1]) {
    const at = e > 0 ? AT.r0 : AT.r1,
      n = nrm([0, 1, e * sl]);
    const Q = (u, t, o = 0) => {
      const v = e * EV * t;
      return mad([u, roofY(u, v), v], n, o);
    };
    const ruv = (u, t) => uv(at, (u + RU) / (2 * RU), t);
    const U = (i) => -RU + (2 * RU * i) / NS;
    for (let c = 0; c < NC; c++) {
      const t0 = c / NC,
        t1 = (c + 1) / NC;
      for (let i = 0; i < NS; i++) {
        const a = U(i),
          b = U(i + 1),
          lift = 0.022 + R() * 0.014,
          j = R.s(0.007) + (c === NC - 1 ? 0.012 : 0),
          cn = nrm(add(n, [R.s(0.1), 0.1 + R.s(0.1), 0]));
        face(
          [Q(a, t0, 0.004), Q(b, t0, 0.004), Q(b, t1 + j, lift), Q(a, t1 + j, lift)],
          [ruv(a, t0), ruv(b, t0), ruv(b, t1), ruv(a, t1)],
          cn,
          { up: 1 },
        );
        face(
          [Q(a, t1 + j, lift), Q(b, t1 + j, lift), Q(b, t1 + j, 0), Q(a, t1 + j, 0)],
          [ruv(a, t1 - 0.01), ruv(b, t1 - 0.01), ruv(b, t1), ruv(a, t1)],
          nrm([0, -0.5, e]),
          { ao: 0.6, up: 1 },
        );
      }
    }
    const fm = mat('trim', 5);
    for (let i = 0; i < NS; i++) {
      const a = U(i),
        b = U(i + 1),
        wm = mat('wood', i % 8),
        s0 = i * 0.2;
      face([Q(a, 0, -TH), Q(b, 0, -TH), Q(b, 1, -TH), Q(a, 1, -TH)], quad(wm, 0.4, 0.18), mul(n, -1), { ao: 0.6 });
      beam(Q(a, 1, -0.05), Q(b, 1, -0.05), 0.11, 0.035, UP, (s, t) => fm(s + s0, t));
      beam(Q(a, 0.03, 0.035), Q(b, 0.03, 0.035), 0.03, 0.17, n, (s, t) => ruv(a + s, 0.02 + t / 2.6));
    }
    for (let u = -hu + 0.15; u < hu; u += (2 * hu - 0.3) / 6)
      beam(Q(u, (hv - 0.1) / EV, -TH - 0.09), Q(u, 0.99, -TH - 0.09), 0.18, 0.075, n, 'wood', { ao: 0.8 });
    for (const k of [-1, 1]) {
      beam(Q(k * RU, -0.01, -0.07), Q(k * RU, 1.005, -0.07), 0.2, 0.04, n, mat('trim', 4));
      for (const t of [0.3, 0.7])
        beam(Q(k * hu, t, -TH - 0.05), Q(k * (RU - 0.02), t, -TH - 0.05), 0.1, 0.06, n, 'wood', { ao: 0.6 });
    }
  }
  for (const e of [-1, 1])
    beam([-hu, wall, e * (hv - 0.06)], [hu, wall, e * (hv - 0.06)], 0.12, 0.08, UP, 'wood', { ao: 0.5 });
  {
    const [su, , sv] = h.st,
      y0 = roofY(su, sv) - 0.2,
      y1 = h.top,
      r = 0.11,
      n8 = 10;
    const tube = (ya, yb, ra, rb, ta = 0, tb = 1) => {
      for (let i = 0; i < n8; i++) {
        const a = (i / n8) * 6.2832,
          b = ((i + 1) / n8) * 6.2832,
          p = (t, y, rr) => [su + Math.cos(t) * rr, y, sv + Math.sin(t) * rr],
          m = (a + b) / 2;
        face(
          [p(a, ya, ra), p(b, ya, ra), p(b, yb, rb), p(a, yb, rb)],
          [
            uv(AT.pipe, ta, i / n8),
            uv(AT.pipe, ta, (i + 1) / n8),
            uv(AT.pipe, tb, (i + 1) / n8),
            uv(AT.pipe, tb, i / n8),
          ],
          nrm([Math.cos(m), (ra - rb) / Math.max(0.05, yb - ya), Math.sin(m)]),
          { k: 0.3, up: 1 },
        );
      }
    };
    tube(y0, y1, r, r);
    tube(y0 + 0.2, y0 + 0.42, 0.17, 0.105, 0.1, 0.3);
    for (let y = y0 + 0.8; y < y1 - 0.1; y += 0.55) tube(y, y + 0.04, 0.122, 0.122, 0.5, 0.55);
    tube(y1 + 0.1, y1 + 0.24, 0.22, 0.02, 0.7, 0.8);
    tube(y1 + 0.1, y1 + 0.1, 0.01, 0.22, 1, 1);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      beam(
        [su + Math.cos(a) * 0.09, y1 - 0.05, sv + Math.sin(a) * 0.09],
        [su + Math.cos(a) * 0.12, y1 + 0.14, sv + Math.sin(a) * 0.12],
        0.02,
        0.02,
        [1, 0, 0.3],
        'iron',
        { up: 1 },
      );
    }
    const e = Math.sign(sv) || -1,
      n = nrm([0, 1, e * sl]),
      F = (du, dv) => mad([su + du, roofY(su + du, sv + dv), sv + dv], n, 0.045),
      im = mat('iron');
    face([F(-0.28, -0.25), F(0.28, -0.25), F(0.28, 0.25), F(-0.28, 0.25)], quad(im, 1, 0.5), n, { k: 0.3, up: 1 });
  }
  for (const e of [-1, 1]) {
    beam([-hu - 0.06, -0.1, e * (hv - 0.04)], [hu + 0.06, -0.1, e * (hv - 0.04)], 0.2, 0.2, UP, 'wood', { ao: 0.8 });
    beam([e * (hu - 0.04), -0.1, -hv + 0.06], [e * (hu - 0.04), -0.1, hv - 0.06], 0.2, 0.2, UP, 'wood', { ao: 0.8 });
  }
  {
    const D = 1.2,
      v0 = hv + 0.06,
      v1 = hv + D,
      du = (0.7 * hu) / 1.9;
    for (let k = 0; k < 8; k++) {
      const a = v0 + (k * (v1 - v0)) / 8,
        b = a + (v1 - v0) / 8 - 0.012,
        y = -0.03 + R.s(0.006),
        x0 = -hu - R.r(0, 0.05),
        x1 = hu + R.r(0, 0.05);
      const dm = (s, t) => uv(AT.deck, s / 3.8, (k + 0.08 + clamp(t / 0.14) * 0.84) / 8);
      obox([(x0 + x1) / 2, y - 0.02, (a + b) / 2], [(x1 - x0) / 2, 0, 0], [0, 0.02, 0], [0, 0, (b - a) / 2], dm, {
        back: [0, -1, 0],
      });
    }
    for (let i = 0; i <= 6; i++) {
      const u = -hu + 0.1 + (i * (2 * hu - 0.2)) / 6;
      beam([u, -0.15, hv], [u, -0.15, v1 - 0.02], 0.16, 0.06, UP, 'wood', { ao: 0.6 });
    }
    beam([-hu, -0.16, v1 - 0.03], [hu, -0.16, v1 - 0.03], 0.2, 0.05, UP, 'wood', { ao: 0.8 });
    for (const u of [-hu + 0.12, 0, hu - 0.12]) {
      const g = h.g(u, v1 - 0.15);
      beam([u, g - 0.3, v1 - 0.15], [u, -0.22, v1 - 0.15], 0.16, 0.16, [1, 0, 0], 'wood', { ao: 0.7 });
      obox([u, g + 0.02, v1 - 0.15], [0.17, 0, 0], [0, 0.1, 0], [0, 0, 0.17], 'stone', { ao: 0.8 });
    }
    face(
      [
        [-hu, -1.5, hv + 0.3],
        [hu, -1.5, hv + 0.3],
        [hu, -0.1, hv + 0.3],
        [-hu, -0.1, hv + 0.3],
      ],
      DARK,
      [0, 0, 1],
      { ao: 0.3, vis: 0 },
    );
    for (let u = -hu + 0.3; u < hu - 0.2; u += 0.24)
      if (Math.abs(u - du) > 0.65 && R() > 0.15)
        beam(
          [u, Math.max(h.g(u, v1 - 0.1), -1.2) - 0.1, v1 - 0.1],
          [u + R.s(0.02), -0.25, v1 - 0.1],
          0.16,
          0.025,
          [1, 0, 0],
          'wood',
          { ao: 0.7 },
        );
    const g = h.g(du, v1 + 0.6),
      n = clamp(Math.round(-g / 0.19), 2, 6),
      rh = -g / n;
    for (let i = 1; i < n; i++) {
      const y = -0.03 - i * rh,
        v = v1 + (i - 0.5) * 0.3;
      obox([du, y - 0.025, v], [0.6, 0, 0], [0, 0.025, 0], [0, 0, 0.16], 'wood');
      obox([du, y - rh / 2 - 0.03, v + 0.11], [0.56, 0, 0], [0, rh / 2, 0], [0, 0, 0.015], 'wood', { ao: 0.6 });
      for (const s of [-1, 1])
        obox([du + s * 0.5, (y + g) / 2 - 0.15, v], [0, (y - g) / 2 + 0.1, 0], [0.04, 0, 0], [0, 0, 0.14], 'wood', {
          ao: 0.7,
        });
    }
  }
  if (h.drop) {
    const [u, y, v] = h.drop,
      k = Math.sign(u) || 1;
    beam([k * hu, y - 0.12, v], [k * (hu + 0.16), y - 0.12, v], 0.08, 0.08, UP, 'wood');
    beam([k * (hu + 0.12), y - 0.1, v], [k * (hu + 0.12), y + 0.04, v], 0.07, 0.07, [1, 0, 0], 'iron', { k: 0.6 });
    beam([k * (hu + 0.04), y - 0.1, v], [k * (hu + 0.04), 1.9, v + 0.25], 0.025, 0.025, [1, 0, 0], 'iron');
  }
}
