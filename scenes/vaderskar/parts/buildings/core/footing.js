import { wrap as xWrap, stage as xStage, hasAround as xHas } from './hooks.js';

import {
  T,
  RY,
  RX,
  RZ,
  chain,
  xf,
  clamp,
  lerp,
  norm,
  cross,
  sub,
  dot,
  makeRng,
  scale3,
  mix3,
  toCol,
  noise2,
  smooth,
} from './geo.js';

function fieldstone0(g, hx, hy, hz, R, o = {}) {
  const lod = g.lod,
    fine = lod === 0;
  const K = fine ? o.seg || 10 : 6;
  const rings = fine
    ? [
        [0.95, -1.0, 0.3],
        [1.03, 0.1, 0.6],
        [0.9, 0.6, 0.9],
        [0.62, 0.92, 1],
      ]
    : [
        [1.03, -1.0, 0.5],
        [0.97, 0.5, 0.85],
        [0.62, 0.95, 1],
      ];
  const ex = 2.3 + R() * 2.0,
    ph = R() * 6.28,
    sd = R() * 50;
  const a1 = 0.05 + R() * 0.08,
    a2 = 0.03 + R() * 0.06,
    p2 = R() * 6.28,
    skew = R.jit(0.18);
  const cuts = [];
  const nc = 3 + Math.floor(R() * 3);
  for (let i = 0; i < nc; i++) {
    const a = R() * 6.28,
      z = i === 0 ? 1.6 + R() * 1.5 : 0.2 + R() * 0.9;
    cuts.push({ n: norm([Math.cos(a), Math.sin(a), z]), d: i === 0 ? 0.72 + R() * 0.15 : 0.8 + R() * 0.25 });
  }
  const shape = (ang, r, z) => {
    const c = Math.cos(ang),
      s = Math.sin(ang);
    const e = 1 / Math.pow(Math.pow(Math.abs(c), ex) + Math.pow(Math.abs(s), ex), 1 / ex);
    const w = e * (1 + a1 * Math.sin(2 * ang + ph) + a2 * Math.sin(3 * ang + p2));
    let p = [c * r * w, s * r * w, z];
    p[0] += p[1] * skew;
    const j = (noise2(p[0] * 1.3 + sd, p[1] * 1.3 + p[2]) - 0.5) * 0.14;
    p = [p[0] * (1 + j), p[1] * (1 + j), p[2] + j * 0.8];
    for (const q of cuts) {
      const d = dot(p, q.n) - q.d;
      if (d > 0) p = [p[0] - q.n[0] * d, p[1] - q.n[1] * d, p[2] - q.n[2] * d];
    }
    return [p[0] * hx, p[1] * hy, p[2] * hz];
  };
  const V = rings.map(([r, z]) =>
    Array.from({ length: K }, (_, k) => shape(((k + 0.5 + (fine ? R.jit(0.12) : 0)) / K) * 6.2832, r, z)),
  );
  const C = shape(ph, 0.12, 1.0);
  const tris = [];
  for (let j = 0; j < rings.length - 1; j++)
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K,
        A = [j, k],
        B = [j, k2],
        Cc = [j + 1, k2],
        D = [j + 1, k];
      tris.push([A, B, Cc], [A, Cc, D]);
    }
  for (let k = 0; k < K; k++)
    tris.push([
      [rings.length - 1, k],
      [rings.length - 1, (k + 1) % K],
      [-1, 0],
    ]);
  const P = (q) => (q[0] < 0 ? C : V[q[0]][q[1]]),
    AO = (q) => (q[0] < 0 ? 1 : rings[q[0]][2]),
    id = (q) => (q[0] < 0 ? 999 : q[0] * K + q[1]);
  const acc = new Map(),
    fn = tris.map((t) => {
      const n = cross(sub(P(t[1]), P(t[0])), sub(P(t[2]), P(t[0])));
      for (const q of t) {
        const a = acc.get(id(q)) || [0, 0, 0];
        acc.set(id(q), [a[0] + n[0], a[1] + n[1], a[2] + n[2]]);
      }
      return norm(n);
    });
  const hard = o.hard ?? 0.35;
  if (fine)
    tris.forEach((t, i) => {
      const b = g.nv;
      for (const q of t) {
        const p = P(q),
          s = norm(acc.get(id(q))),
          n = fn[i];
        g.ao = AO(q);
        g.vert(
          p[0],
          p[1],
          p[2],
          lerp(s[0], n[0], hard),
          lerp(s[1], n[1], hard),
          lerp(s[2], n[2], hard),
          p[0],
          p[1] + p[2],
        );
      }
      g.tri(b, b + 1, b + 2);
    });
  else {
    const base = g.nv;
    const put = (q) => {
      const p = P(q),
        s = acc.get(id(q));
      g.ao = AO(q);
      g.vert(p[0], p[1], p[2], s[0], s[1], s[2], p[0], p[1] + p[2]);
    };
    for (let j = 0; j < rings.length; j++) for (let k = 0; k < K; k++) put([j, k]);
    put([-1, 0]);
    const ix = (q) => base + (q[0] < 0 ? rings.length * K : id(q));
    for (const t of tris) g.tri(ix(t[0]), ix(t[1]), ix(t[2]));
  }
  g.ao = 1;
}

const TONES = [
  [1, 1, 1],
  [1.1, 0.98, 0.92],
  [0.93, 0.97, 1.03],
  [1.05, 1.0, 0.9],
  [0.8, 0.8, 0.8],
];
function tint(g, col, R) {
  const t = TONES[Math.floor(R() * TONES.length)],
    k = 0.7 + 0.6 * R();
  g.col = [col[0] * t[0] * k, col[1] * t[1] * k, col[2] * t[2] * k];
  g.x1 = R();
}

function footing0(g, w, top, gnd, o = {}) {
  const st = g.state(),
    R = makeRng(o.seed ?? 5),
    lod = g.lod;
  const col = toCol(o.col || [0.2, 0.185, 0.165]);
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.ext = 0;
  g.age = o.age ?? 0.8;
  g.ao = 1;
  const n = Math.max(2, Math.ceil(w / (lod ? 0.8 : 0.4)));
  const band = (z, up, dn, aoT, aoB, ins = 0) => {
    for (let i = 0; i < n; i++) {
      const a = lerp(ins, w - ins, i / n),
        b = lerp(ins, w - ins, (i + 1) / n);
      const ta = top(a) + up,
        tb = top(b) + up,
        ba = Math.min(gnd(a), ta) - dn,
        bb = Math.min(gnd(b), tb) - dn;
      g.ao = aoB;
      const v = g.vert(a, ba, z, 0, 0, 1, a, ba);
      g.vert(b, bb, z, 0, 0, 1, b, bb);
      g.ao = aoT;
      g.vert(b, tb, z, 0, 0, 1, b, tb);
      g.vert(a, ta, z, 0, 0, 1, a, ta);
      g.quadI(v, v + 1, v + 2, v + 3);
    }
    g.ao = 1;
  };
  const stone = (u, y, hx, hy, out, tilt = 0.08, roll = 0) => {
    tint(g, col, R);
    const hz = Math.min(0.28, 0.14 + hy * 0.6);
    g.push(chain(T(u, y, out - hz * 0.85), RY(R.jit(0.15)), RZ(roll + R.jit(tilt)), RX(R.jit(0.06) - 0.08)));
    fieldstone(g, hx * 0.97, hy * 0.97, hz, R, { seg: hx > 0.2 ? 12 : 8 });
    g.pop();
  };
  if (o.kind === 'posts') {
    const wood = o.wood || [0.13, 0.115, 0.1];
    g.use('dark', [0.025, 0.022, 0.02]);
    band(-1.2, 0.1, 0.4, 1, 1, 1.0);
    g.use('wood', wood, 0.9);
    g.age = 0.9;
    const t0 = top(0),
      t1 = top(w);
    g.x1 = R();
    g.beam([0.02, t0 - 0.02, -0.1], [w - 0.02, t1 - 0.02, -0.1], 0.2, 0.14, [0, 0, 1]);
    const np = Math.max(1, Math.round(w / 1.7)),
      U = [];
    for (let i = 0; i <= np; i++) U.push(lerp(0.12, w - 0.12, i / np) + (i && i < np ? R.jit(0.15) : 0));
    for (let i = 0; i < np; i++) {
      const u = U[i],
        t = top(u),
        b = gnd(u);
      g.use('wood', scale3(wood, 0.8 + 0.4 * R()), 0.9);
      g.x1 = R();
      const s = 0.13 + R() * 0.04;
      if (t - b > 0.15)
        g.beam([u + R.jit(0.04), b - 0.3, -0.1 + R.jit(0.03)], [u, t, -0.1], s, s, [0, 0, 1], { skip: 'xX' });
      const u2 = U[i + 1],
        t2 = top(u2),
        b2 = gnd(u2);
      if (lod < 2 && Math.min(t - b, t2 - b2) > 0.7) {
        const f = i % 2;
        g.x1 = R();
        g.beam(
          [f ? u2 : u, (f ? b2 : b) + 0.25, -0.05],
          [f ? u : u2, (f ? t : t2) - 0.15, -0.05],
          0.12,
          0.05,
          [0, 0, 1],
        );
        if (Math.min(t - b, t2 - b2) > 1.3) {
          g.x1 = R();
          g.beam([u, lerp(b, t, 0.45), -0.1], [u2, lerp(b2, t2, 0.45), -0.1], 0.12, 0.06, [0, 0, 1]);
        }
      }
      if (lod < 2) {
        g.use('stone', col, 0.9);
        stone(u, b + 0.02, 0.24 + R() * 0.1, 0.16, 0.12);
      }
    }
    g.restore(st);
    return;
  }
  if (lod >= 2) {
    g.use('stone', scale3(col, 0.7), 0.9);
    g.x1 = R();
    band(-0.02, 0.05, 0.4, 0.8, 0.7);
    g.restore(st);
    return;
  }
  g.use('stone', scale3(col, 0.3), 0.9);
  g.x1 = R();
  band(-0.18, 0.12, 0.4, 0.4, 0.4, 0.14);
  for (const [u, s] of [
    [0.14, -1],
    [w - 0.14, 1],
  ]) {
    const t = top(u) + 0.12,
      b = Math.min(gnd(u), t) - 0.4;
    g.ao = 0.35;
    const v = g.vert(u, b, -0.18, s, 0, 0);
    g.vert(u, b, -0.5, s, 0, 0);
    g.vert(u, t, -0.5, s, 0, 0);
    g.vert(u, t, -0.18, s, 0, 0);
    s > 0 ? g.quadI(v, v + 1, v + 2, v + 3) : g.quadI(v, v + 3, v + 2, v + 1);
  }
  g.ao = 1;
  g.use('stone', col, 0.9);
  const big = o.size || 1;
  let u = -0.1,
    first = true;
  while (u < w + 0.05) {
    const gap0 = Math.max(0.12, top(clamp(u + 0.25, 0, w)) - gnd(clamp(u + 0.25, 0, w)));
    const major = first || R() < 0.7;
    let len = (major ? 0.45 + 0.5 * R() : 0.3 + 0.25 * R()) * big * clamp(0.7 + gap0 * 0.8, 0.8, 1.3);
    if (w + 0.1 - (u + len) < 0.3) len = w + 0.1 - u;
    first = false;
    const c = u + len / 2,
      ua = clamp(u + 0.05, 0, w),
      ub = clamp(u + len - 0.05, 0, w);
    const t = Math.max(top(ua), top(ub)),
      b = Math.min(gnd(ua), gnd(ub));
    const H = t - b,
      slope = Math.atan2(gnd(ub) - gnd(ua), Math.max(ub - ua, 0.1)) * 0.6;
    if (H > 0.03) {
      let y = b - 0.1 - R() * 0.08,
        k = 0;
      while (y < t - 0.03 && k < 8) {
        let h = (major ? 0.3 + 0.25 * R() : 0.2 + 0.14 * R()) * big;
        if (t + 0.05 - (y + h) < 0.2 || (major && H < 0.6 && k === 0)) h = t + 0.07 + R() * 0.05 - y;
        const out = (major ? 0.02 : -0.02) + R() * 0.07;
        if (!major && len > 0.45 && R() < 0.6) {
          const f = 0.4 + 0.2 * R();
          stone(u + (len * f) / 2, y + h / 2, (len * f) / 2, h / 2, out, 0.15, slope);
          stone(
            u + len * (f + (1 - f) / 2),
            y + h / 2 + R.jit(0.03),
            (len * (1 - f)) / 2,
            h / 2,
            out * 0.5,
            0.15,
            slope,
          );
        } else stone(c + R.jit(0.02), y + h / 2, len / 2 + 0.02, h / 2 + 0.015, out, major ? 0.08 : 0.14, slope);
        y += h;
        k++;
      }
      if (lod === 0) {
        if (R() < 0.3)
          stone(u + len, b + 0.05 + R() * Math.max(0.05, H - 0.15), 0.08 + R() * 0.06, 0.06 + R() * 0.05, 0.0, 0.5, 0);
        if (o.loose !== false && R() < (o.loose ?? 0.15))
          stone(c + R.jit(0.2), b, 0.15 + R() * 0.15, 0.1 + R() * 0.07, 0.25 + R() * 0.15, 0.15, slope);
      }
    }
    u += len + 0.01;
  }
  g.restore(st);
}

export const fieldstone = xWrap('fieldstone', fieldstone0);
export const footing = xWrap('footing', footing0);
