//
//
import {
  T,
  I4,
  basis,
  cbox,
  box,
  rod,
  tube,
  lathe,
  beam,
  cyl,
  patch,
  quadN,
  sized,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dist,
  lerp3,
  lerp,
  clamp,
  frameX,
  frameY,
  X,
  Y,
  Z,
  TAU,
} from './yard-geo.js';
import { taper, tone, hash1, resetTone, pinJoint, strut } from './yard-truss.js';
import { panes, service } from './yard-graft.js';
import * as P from './yard-parts.js';
import { hotMat } from './yard-materials.js';
import { buildEngines } from '../layers/hull/drive-engines.js';
import { moduleWorks } from '../layers/hull/drive-works.js';
import { aftSkin } from '../layers/hull/skin-aft.js';

//
const one = (kit, at, fn, group = 0) =>
  kit.merge(I4(), (p) => fn(Object.assign(p, { split: () => castHot })), { at, group });
const TOP = -62; //

//
//
export function lat(p, a, b, w0, h0, o = {}) {
  const w1 = o.w1 ?? w0,
    h1 = o.h1 ?? h0,
    L = dist(a, b),
    d = norm(sub(b, a));
  const hint = o.up || (Math.abs(d[1]) > 0.9 ? Z : Y),
    U = norm(sub(hint, mul(d, hint[0] * d[0] + hint[1] * d[1] + hint[2] * d[2]))),
    S = cross(d, U);
  const rc = o.rc ?? clamp(Math.min(w0, h0) * 0.055, 0.28, 0.75),
    rb = rc * 0.55;
  const gC = tone(p.g(o.c || 'nLat')),
    gB = p.g(o.b || o.c || 'nLat'),
    gJ = p.g('dJoint');
  const C = (t, i, inset = o.shift) => {
    const w = lerp(w0, w1, t) / 2,
      h = lerp(h0, h1, t) / 2,
      q = madd(madd(a, d, t * L), inset || [0, 0, 0], t);
    return madd(madd(q, S, (i === 0 || i === 3 ? 1 : -1) * w), U, (i < 2 ? 1 : -1) * h);
  };
  //
  const sd = a[0] * 0.37 + a[1] * 1.3 + b[2] * 0.71 + L,
    base = o.bay ?? (w0 + h0) / 2;
  const ts = [0],
    zs = [0],
    ZN = [];
  let acc = 0,
    zi = 0;
  const pat0 = o.pat ?? Math.floor(hash1(sd) * 5);
  while (acc < L - 0.01) {
    const r = hash1(sd + zi * 7.7),
      r2 = hash1(sd * 1.3 + zi * 3.1);
    const cnt = 2 + Math.floor(r2 * 4),
      len0 = base * (0.7 + 0.75 * r);
    let l = len0 * cnt;
    if (L - acc - l < base * 2.2) l = L - acc;
    const m = Math.max(1, Math.round(l / len0)),
      pat = (pat0 + zi * 2 + (r < 0.3 ? 1 : 0)) % 5;
    ZN.push({
      pat: o.only != null ? o.only : pat,
      fill: o.fill && r2 > 0.62,
      g: (zi + pat0) % 3 === 2 ? p.g(o.alt || 'dBrace') : gB,
      t0: acc / L,
      t1: (acc + l) / L,
      node: zi,
    });
    for (let k = 1; k <= m; k++) {
      ts.push(Math.min(1, (acc + (l * k) / m) / L));
      zs.push(zi);
    }
    acc += l;
    zi++;
  }
  ts[ts.length - 1] = 1;
  const n = ts.length - 1;
  const sp0 = [w0, h0, w0, h0].map((v) => Math.max(1, Math.round(v / (o.cell ?? 9))));
  sized(gC, rc * 4, () => {
    for (let i = 0; i < 4; i++) rod(gC, C(0, i), C(1, i), rc, 6);
  });
  sized(gB, rc * 3, () => {
    for (let i = 0; i < 4; i++)
      for (let k = 1; k < sp0[i]; k++)
        rod(gB, lerp3(C(0, i), C(0, (i + 1) % 4), k / sp0[i]), lerp3(C(1, i), C(1, (i + 1) % 4), k / sp0[i]), rb, 4);
    for (let j = 0; j <= n; j++) {
      const t = ts[j],
        t2 = ts[j + 1],
        edge = j === 0 || j === n || zs[j] !== zs[j + 1],
        Z0 = ZN[zs[Math.min(n, j + 1)]];
      for (let i = 0; i < 4; i++) {
        const A = C(t, i),
          B = C(t, (i + 1) % 4);
        if (edge) rod(gC, A, B, rc * 0.95, 4);
        else if (Z0.pat !== 4) rod(gB, A, B, rb, 4);
        if (j === n) continue;
        const A2 = C(t2, i),
          B2 = C(t2, (i + 1) % 4),
          g = Z0.g,
          q = sp0[i];
        for (let k = 0; k < q; k++) {
          const u = k / q,
            v = (k + 1) / q,
            a0 = lerp3(A, B, u),
            b0 = lerp3(A, B, v),
            a1 = lerp3(A2, B2, u),
            b1 = lerp3(A2, B2, v),
            R = (s, e, w = 0.9) => rod(g, s, e, rb * w, 4);
          const f = (j + k + i) & 1,
            md = lerp3(a0, b0, 0.5);
          switch (Z0.pat) {
            case 0:
              f ? R(a0, b1) : R(b0, a1);
              break;
            case 1:
              i & 1 ? R(a0, b1, 1.1) : R(b0, a1, 1.1);
              break;
            case 2:
              R(a0, b1, 0.75);
              R(b0, a1, 0.75);
              break;
            case 3:
              R(md, a1, 0.8);
              R(md, b1, 0.8);
              break;
            default:
              f ? R(a0, b1, 1.35) : R(b0, a1, 1.35);
          }
        }
      }
    }
  });
  for (const Z0 of ZN)
    if (Z0.fill && !o.w1) {
      //
      const m0 = madd(a, d, Z0.t0 * L + base * 0.1),
        m1 = madd(m0, d, Math.min(base * 0.9, (Z0.t1 - Z0.t0) * L * 0.4));
      taper(tone(p.g('dKeel')), m0, m1, w0 * 0.92, h0 * 0.92, w0 * 0.92, h0 * 0.92, { up: U, side: S });
    }
  if (o.nodes !== false)
    for (let j = 0; j <= n; j++)
      if (j === 0 || j === n || zs[j] !== zs[j + 1])
        for (let i = 0; i < 4; i++) box(gJ, rc * 3, rc * 3, rc * 3, C(ts[j], i));
  if (o.lines)
    for (let k = 0; k < 2; k++)
      rod(
        p.g(k ? 'yCableOrange' : 'dChord'),
        lerp3(C(0, 2), C(0, 0), 0.2 + k * 0.1),
        lerp3(C(1, 2), C(1, 0), 0.2 + k * 0.1),
        0.25,
        5,
      );
  return C;
}
const bar = (g, a, b, w, h = w) => beam(g, a, b, w, h, 0, Math.abs(norm(sub(b, a))[1]) > 0.95 ? X : Y, false);

//
function deck(p, c, sx, sz, rails = true) {
  box(p.g('dDeck'), sx, 0.5, sz, c);
  for (const e of [-1, 1]) box(p.g('dJoint'), sx + 0.2, 0.9, 0.5, add(c, [0, -0.5, (e * sz) / 2]));
  if (!rails) return;
  const g = p.g('dChord');
  for (const e of [-1, 1]) rod(g, add(c, [-sx / 2, 1.4, (e * sz) / 2]), add(c, [sx / 2, 1.4, (e * sz) / 2]), 0.1, 4);
  for (let x = -sx / 2; x <= sx / 2; x += 3) rod(g, add(c, [x, 0, sz / 2]), add(c, [x, 1.4, sz / 2]), 0.08, 3);
}
const lamp = (p, m, q, s = 1.1) => box(p.g(m, { castShadow: false }), s, s, s, q);

//
//
export const HULL0 = -217,
  HULL1 = -470;
export function hullAt(x, a, o = 0) {
  const u = clamp((-214 - x) / 70, 0, 1),
    s = u * u * (3 - 2 * u),
    tail = clamp((-440 - x) / 30, 0, 1);
  const step = clamp((-380 - x) / 4, 0, 1),
    hz = lerp(lerp(48.4, 36, s), 26, tail) - 3 * step,
    hy = lerp(lerp(31.2, 26, s), 21, tail) - 2 * step,
    e = lerp(0.8, 0.82, s);
  const c = Math.cos(a),
    n = Math.sin(a),
    cy = lerp(-1.5, -3, s);
  const f = (v) => Math.sign(v) * Math.abs(v) ** e;
  return [x, cy + f(n) * (hy + o), f(c) * (hz + o)];
}
const hN = (x, a) => {
  const q = hullAt(x, a, 1),
    r = hullAt(x, a);
  return norm(sub(q, r));
};
//
function surf(g, x0, x1, a0, a1, off = 0, dx = 6, da = 0.09) {
  const O = typeof off === 'function' ? off : () => off;
  if (typeof off !== 'function' && Math.abs(x1 - x0) > 4) dx *= 1.6;
  da *= 1.25;
  const nu = Math.max(1, Math.ceil(Math.abs(x1 - x0) / dx)),
    nv = Math.max(1, Math.ceil(Math.abs(a1 - a0) / da));
  const F = (x, a) => hullAt(x, a, O(x, a));
  sized(g, 10, () =>
    patch(g, nu, nv, (u, v) => {
      const x = lerp(x0, x1, u),
        a = lerp(a0, a1, v),
        q = F(x, a);
      const e = Math.min(0.4, (Math.abs(x1 - x0) / nu) * 0.5),
        ea = Math.min(0.01, (Math.abs(a1 - a0) / nv) * 0.5);
      const xa = clamp(x - e, Math.min(x0, x1), Math.max(x0, x1)),
        xb = clamp(x + e, Math.min(x0, x1), Math.max(x0, x1));
      let n = norm(cross(sub(F(x, a - ea), F(x, a + ea)), sub(F(xb, a), F(xa, a))));
      const h0 = hN(x, a);
      if (n[0] * h0[0] + n[1] * h0[1] + n[2] * h0[2] < -0.2) n = mul(n, -1);
      return [...q, ...n, x, a * 32];
    }),
  );
}
function grid(g, xs, as, O) {
  const F = (x, a) => hullAt(x, a, O(x, a));
  sized(g, 3, () =>
    patch(g, xs.length - 1, as.length - 1, (u, v, i, j) => {
      const x = xs[i],
        a = as[j],
        q = F(x, a);
      const t1 = sub(F(x - 0.3, a), F(x + 0.3, a)),
        t2 = sub(F(x, a + 0.008), F(x, a - 0.008));
      let n = norm(cross(t1, t2));
      const h0 = hN(x, a);
      if (n[0] * h0[0] + n[1] * h0[1] + n[2] * h0[2] < 0) n = mul(n, -1);
      return [...q, ...n, x, a * 32];
    }),
  );
}
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
//
function blister(g, x0, x1, a0, a1, h, rx = 3, ra = 0.08, o0 = -0.3) {
  const O = (x, a) =>
    o0 + (h - o0) * sm(0, rx, Math.min(Math.abs(x - x0), Math.abs(x - x1))) * sm(0, ra, Math.min(a - a0, a1 - a));
  const L = x0 - x1,
    W = a1 - a0,
    nx = Math.max(1, Math.ceil((L - 2 * rx) / 9)),
    na = Math.max(1, Math.ceil((W - 2 * ra) / 0.12));
  const xs = [0, 0.5 * rx, ...Array.from({ length: nx + 1 }, (_, k) => lerp(rx, L - rx, k / nx)), L - 0.5 * rx, L].map(
    (v) => x0 - v,
  );
  const as = [0, 0.5 * ra, ...Array.from({ length: na + 1 }, (_, k) => lerp(ra, W - ra, k / na)), W - 0.5 * ra, W].map(
    (v) => a0 + v,
  );
  grid(g, xs, as, O);
}
//
function band(g, x, w, h, a0 = 0, a1 = TAU, o0 = 0) {
  const c = Math.min(w * 0.25, h + 0.3);
  const n = Math.ceil((a1 - a0) / 0.12);
  grid(
    g,
    [x + w / 2, x + w / 2 - c, x - w / 2 + c, x - w / 2],
    Array.from({ length: n + 1 }, (_, k) => lerp(a0, a1, k / n)),
    (q) => o0 - 0.4 + (h + 0.4) * clamp((w / 2 - Math.abs(q - x)) / c, 0, 1),
  );
}
//
const stringer = (g, x0, x1, a, r = 0.5, o = 0.2, n = 14) =>
  tube(
    g,
    Array.from({ length: n + 1 }, (_, i) => hullAt(lerp(x0, x1, i / n), a, o)),
    r,
    6,
  );
//
function tank(g, c, l, r, segs = 18) {
  g.with(frameY([-1, 0, 0], add(c, [l / 2, 0, 0]), Y), () =>
    lathe(
      g,
      [
        [0, 0],
        [r * 0.55, r * 0.12],
        [r * 0.88, r * 0.4],
        [r, r * 0.75],
        [r, l - r * 0.75],
        [r * 0.88, l - r * 0.4],
        [r * 0.55, l - r * 0.12],
        [0, l],
      ],
      segs,
      { crease: 0.9 },
    ),
  );
}
function place(g, x, a, o, fn) {
  g.with(frameY(hN(x, a), hullAt(x, a, o), X), fn);
}

function hullExt(kit) {
  one(kit, [-340, 0, 0], (p) => {
    const gA = p.g('cHull'),
      gB = p.g('cHullB'),
      gDk = p.g('cHullD'),
      gT = p.g('cHeat'),
      gF = p.g('cFrame'),
      gC = p.g('cCloth');
    const gJ = p.g('dJoint'),
      gS = p.g('dChord'),
      gV = p.g('dark'),
      gRad = p.g('cRad');
    const PI = Math.PI;
    //
    {
      const Q = (t, a, o = 0) => {
        const h = hullAt(-217, a, o),
          th = Math.atan2(h[1] / 30.4, h[2] / 48.4);
        const ey = Math.sin(th) * (30.75 + o),
          ez = Math.cos(th) * (48.75 + o),
          k = sm(0, 1, t),
          bow = Math.sin(t * PI) * 0.45;
        return [lerp(-217, -205.6, t), lerp(h[1], ey, k) + Math.sin(th) * bow, lerp(h[2], ez, k) + Math.cos(th) * bow];
      };
      const ring = (g, t0, t1, o0, o1, N) =>
        sized(g, 10, () =>
          patch(g, N, 64, (u, v) => {
            const a = v * TAU,
              P = (w) => {
                w = clamp(w, 0, 1);
                return Q(lerp(t0, t1, w), a, lerp(o0, o1, w));
              },
              q = P(u),
              d1 = sub(P(u + 0.1), P(u - 0.1));
            let n = norm(cross(d1, sub(Q(lerp(t0, t1, u), a + 0.02), Q(lerp(t0, t1, u), a - 0.02))));
            if (n[1] * Math.sin(a) + n[2] * Math.cos(a) < 0) n = mul(n, -1);
            return [...q, ...n, q[0], a * 32];
          }),
        );
      ring(gA, 0, 1, 0, 0, 6);
      ring(p.g('cSeam'), 0.86, 0.95, 0.08, 0.08, 1);
      ring(p.g('cSeam'), 0, 0.06, 0.08, 0.08, 1);
    }
    //
    const CH = [-0.3, -0.16]; //
    surf(gA, -217, -296, CH[1], CH[0] + TAU, 0, 5, 0.087);
    surf(gV, -217, -296, CH[0], CH[1], -1.6, 8, 0.14);
    for (const [a, s] of [
      [CH[0], 1],
      [CH[1], -1],
    ])
      for (let x = -217; x > -296; x -= 10) {
        const x2 = Math.max(-296, x - 10);
        quadN(gB, hullAt(x, a), hullAt(x2, a), hullAt(x2, a, -1.6), hullAt(x, a, -1.6), [0, s, 0]);
      }
    for (const [a, r, g] of [
      [-0.27, 0.7, gF],
      [-0.225, 0.9, gS],
      [-0.185, 0.45, gJ],
    ])
      stringer(g, -218, -296, a, r, -0.8);
    //
    blister(gA, -217, -230, CH[0] - 0.03, CH[1] + 0.03, 0.5, 3, 0.03);
    for (const [x, l] of [
      [-246, 10],
      [-270, 14],
    ])
      blister(gA, x, x - l, CH[0] - 0.02, CH[1] + 0.02, 0.5, 1.2, 0.03);
    //
    blister(gA, -222, -294, 1.36, 1.78, 2.6, 14, 0.13);
    surf(gRad, -240, -276, 1.47, 1.67, 2.7, 6, 0.05);
    for (let x = -249; x > -275; x -= 9)
      tube(
        gA,
        [1.47, 1.57, 1.67].map((a) => hullAt(x, a, 2.75)),
        0.25,
        4,
      );
    //
    blister(gB, -220, -294, -0.86, -0.52, 1.8, 10, 0.1);
    blister(gB, -220, -294, PI + 0.52, PI + 0.86, 1.8, 10, 0.1);
    blister(gA, -230, -286, 2.25, 2.6, 1.6, 10, 0.1);
    //
    surf(gB, -217.5, -296, -2.1, -1.04, 0.12, 6, 0.1);
    //
    const lip = (g, x, a0, a1, d = 6, back = 0) => {
      const n = Math.ceil((a1 - a0) / 0.1);
      for (let k = 0; k < n; k++) {
        const a = lerp(a0, a1, k / n),
          b = lerp(a0, a1, (k + 1) / n);
        quadN(g, hullAt(x, a, back), hullAt(x, b, back), hullAt(x + 1.5, b, -d), hullAt(x + 1.5, a, -d), [
          -1,
          Math.sin(a) * -0.3,
          Math.cos(a) * -0.3,
        ]);
      }
    };
    const edge = (g, x0, x1, a, s, o = 0) => {
      const n = Math.ceil(Math.abs(x1 - x0) / 6);
      for (let k = 0; k < n; k++) {
        const u = lerp(x0, x1, k / n),
          v = lerp(x0, x1, (k + 1) / n);
        quadN(g, hullAt(u, a, o), hullAt(v, a, o), hullAt(v, a, -2.2), hullAt(u, a, -2.2), [
          0,
          Math.cos(a) * s,
          -Math.sin(a) * s,
        ]);
      }
      stringer(gF, x0, x1, a, 0.7, o - 0.2, n);
    };
    //
    band(gB, -295, 3, 0.9);
    lip(gDk, -296, -0.1, 2.0, 9);
    const S0 = -296;
    for (const [a0, a1, xe] of [
      [2.75, 5.55, -380.5],
      [2.0, 2.75, -340],
      [5.55, 5.95, -360],
      [5.95, 6.28, -334],
      [6.28, 7.25, -321],
    ]) {
      const o = a0 > 6 ? 0.3 : 0;
      surf(gB, S0, xe, a0, a1, o, 6, 0.09);
      if (xe > -380) lip(gB, xe, a0, a1, 2.2, o);
    }
    edge(gB, -297, -340, 2.0, -1);
    edge(gB, -340, -380, 2.75, -1);
    edge(gB, -297, -321, 7.25 - TAU, 1, 0.3);
    edge(gB, -321, -334, 0, 1);
    edge(gB, -334, -360, 5.95, 1);
    edge(gB, -360, -380, 5.55, 1);
    //
    surf(gDk, -294, -382, 0, TAU, (x) => -8.5, 12, 0.2);
    for (const [xf, w, d] of [
      [-303, 0.8, 2.2],
      [-309, 0.8, 2.2],
      [-321, 2.2, 4.5],
      [-333, 0.8, 2.2],
      [-340, 1.4, 3],
      [-350, 0.8, 2.2],
      [-360, 2.2, 4.5],
      [-370, 0.8, 2.2],
    ]) {
      for (let k = 0; k < 22; k++) {
        const a = -0.75 + (k / 22) * 3.5,
          b = a + 3.5 / 22,
          o = [-w, 0, 0];
        const A = hullAt(xf, a, -0.35),
          B = hullAt(xf, b, -0.35),
          Ai = hullAt(xf, a, -d),
          Bi = hullAt(xf, b, -d);
        quadN(gF, A, B, Bi, Ai, X);
        quadN(gF, add(A, o), add(B, o), add(Bi, o), add(Ai, o), [-1, 0, 0]);
        quadN(gF, A, B, add(B, o), add(A, o), hN(xf, a));
        quadN(gF, Ai, Bi, add(Bi, o), add(Ai, o), mul(hN(xf, a), -1));
      }
    }
    for (const a of [-0.35, 0.25, 0.95, 1.65, 2.35]) stringer(gF, -295, -382, a, 0.8, -0.9, 6);
    for (const a of [-0.05, 0.6, 1.3, 2.0]) stringer(gS, -295, -382, a, 0.35, -1.0, 6);
    //
    for (const [xs, l, a, r] of [
      [-324, 52, 0.55, 6.2],
      [-324, 52, 1.45, 6.2],
      [-300, 20, 1.5, 5],
      [-343, 33, 2.25, 5.2],
      [-336, 40, 0.0, 4.5],
    ]) {
      const c = hullAt(xs - l / 2, a, -2.5 - r);
      tank(gC, c, l, r, 22);
      for (const e of [-0.27, 0.27])
        rod(gJ, add(c, [e * l - 0.7, 0, 0]), add(c, [e * l + 0.7, 0, 0]), r + 0.25, 22, true);
    }
    tank(p.g('dTankGold'), hullAt(-350, 1.0, -9), 30, 3.4, 14);
    stringer(gS, -296, -381, 1.0, 1.1, -4, 6);
    stringer(gF, -296, -381, 1.07, 0.6, -4.2, 6);
    for (let x = -321; x > -380; x -= 13)
      for (const a of [0.25, 1.65]) rod(gJ, hullAt(x, a, -1), hullAt(x, a, -9), 0.6, 6);
    //
    const M0 = -380,
      M1 = -440,
      MC = [0.62, 0.86];
    band(gDk, -381.5, 4, 1.1);
    for (let k = 0; k < 24; k++) {
      const a = -0.8 + (k / 24) * 3.6,
        b = a + 0.15;
      quadN(gDk, hullAt(M0, a), hullAt(M0, b), hullAt(M0 - 2, b, -9), hullAt(M0 - 2, a, -9), X);
    }
    surf(gB, M0, M1, MC[1], MC[0] + TAU, 0, 4, 0.087);
    surf(gV, M0, M1, MC[0], MC[1], -2.2, 6, 0.12);
    for (const [a, s] of [
      [MC[0], 1],
      [MC[1], -1],
    ])
      edge(gDk, -383, -439, a, s);
    for (const [a, r, g] of [
      [0.68, 1.0, gT],
      [0.755, 1.3, gF],
      [0.82, 0.7, p.g('dTankGold')],
    ])
      tube(g, [hullAt(M0, a, -1.3), hullAt(M1, a, -1.3)], r, 8);
    for (const x of [-396, -424]) blister(gB, x, x - 6, MC[0] - 0.02, MC[1] + 0.02, 0.5, 1, 0.03);
    band(gB, -390, 1.4, 0.4, MC[1] + 0.02, TAU + 0.02);
    //
    blister(gDk, -388, -434, -0.72, -0.2, 1.2, 4, 0.1);
    surf(gRad, -393, -429, -0.62, -0.3, 1.3, 6, 0.08);
    for (let x = -402; x > -428; x -= 9)
      tube(
        gDk,
        [-0.62, -0.54, -0.46, -0.38, -0.3].map((a) => hullAt(x, a, 1.35)),
        0.25,
        4,
      );
    blister(gDk, -388, -434, PI + 0.2, PI + 0.72, 1.2, 4, 0.1);
    //
    blister(gB, -387, -432, 1.3, 1.84, 2.8, 8, 0.14);
    //
    band(gDk, -440, 3, 0.9);
    surf(gT, -440, HULL1, 0, TAU, 0, 5, 0.087);
    for (let k = 0; k < 12; k++) stringer(gT, -442, -469, (k / 12) * TAU + 0.1, 0.55, 0.1, 5);
    //
    for (const [xs, n, a] of [
      [-228, 31, 0.1],
      [-252, 8, 0.26],
      [-392, 18, 0.12],
      [-236, 20, PI - 0.14],
    ]) {
      const pitch = 1.9,
        xe = xs - n * pitch;
      for (let x = xs; x > xe; x -= 5) {
        const x2 = Math.max(xe, x - 5);
        quadN(
          p.g('gGlass'),
          hullAt(x + 0.6, a - 0.008, 0.3),
          hullAt(x2, a - 0.008, 0.3),
          hullAt(x2, a + 0.046, 0.3),
          hullAt(x + 0.6, a + 0.046, 0.3),
          hN(x, a),
        );
      }
      for (let k = 0; k < n; k++) {
        const hk = hash1(xs + k * 3.7),
          grp = hash1(xs * 1.3 + Math.floor(k / 4)),
          x = xs - k * pitch;
        if (grp > 0.25 && hk < 0.8)
          quadN(
            p.g(hk < 0.55 ? 'gPane' : 'gPaneDim'),
            hullAt(x, a, 0.45),
            hullAt(x - 1.25, a, 0.45),
            hullAt(x - 1.25, a + 0.038, 0.45),
            hullAt(x, a + 0.038, 0.45),
            hN(x, a),
          );
      }
    }
    //
    //
    const rcs = (x, a) => {
      blister(gB, x + 5, x - 5, a - 0.14, a + 0.14, 2.2, 2, 0.06);
      place(gJ, x, a, 2.0, () => {
        cyl(gJ, 2.2, -0.5, 1.4, 12, { ch: 0.3 });
        for (let k = 0; k < 4; k++) {
          const t = (k * PI) / 2 + PI / 4,
            d = [Math.cos(t), 0, Math.sin(t)];
          rod(p.g('yNiobium'), [d[0] * 1.8, 0.6, d[2] * 1.8], [d[0] * 3.4, 0.6, d[2] * 3.4], 0.7, 8, true);
        }
      });
    };
    rcs(-236, 0.95);
    rcs(-432, 1.08);
    rcs(-430, 2.7);
    rcs(-236, 2.2);
    //
    blister(gDk, -262, -284, 0.86, 1.16, 0.8, 2, 0.05);
    place(gF, -268, 1.0, 0.6, () => {
      cyl(gF, 1.2, 0, 3, 10);
      lathe(
        gA,
        [
          [0, 2.6],
          [1.5, 2.8],
          [3, 3.5],
          [4, 4.6],
          [3.8, 4.7],
          [2.8, 3.8],
          [1.4, 3.2],
          [0, 3.0],
        ],
        20,
      );
      rod(gS, [0, 3, 0], [0, 6, 0], 0.2, 5);
    });
    place(gC, -278, 1.0, 0.6, () => {
      lathe(
        gC,
        [
          [3, 0],
          [3, 1.6],
          [2.2, 2.8],
          [1, 3.4],
          [0, 3.5],
        ],
        18,
        { crease: 0.9 },
      );
    });
    place(gF, -273, 1.07, 0.6, () => {
      cbox(p.g('dTankGold'), 3, 2.4, 2.4, 0.4, [0, 1, 0]);
    });
    //
    blister(gB, -396, -426, 0.3, 0.5, 1.1, 6, 0.06);
    place(gF, -411, 0.4, 1.0, () => {
      cyl(gDk, 2.4, -0.4, 0.6, 20, { ch: 0.2 });
      cyl(gF, 1.6, 0.5, 1.3, 16, { ch: 0.2 });
      cyl(gV, 0.9, 1.2, 1.4, 12);
    });
    //
    //
    for (const x of [-224, -291]) band(gA, x, 1.6, 0.5);
    for (const a of [0.52, 1.28, 1.9, -2.3, 2.95]) surf(p.g('cSeam'), -218, -294, a, a + 0.012, 0.12, 5, 0.1);
    //
    for (const a of [0.6, 2.7]) blister(gA, -219, -293, a, a + 0.09, 1.1, 8, 0.035);
    //
    const vent = (xs, xe, a, g) => {
      blister(g, xs, xe, a - 0.03, a + 0.17, 0.7, 2.5, 0.03);
      for (let f = xs - 3; f > xe + 3; f -= 1.3) surf(gV, f, f - 0.7, a + 0.01, a + 0.13, 0.8, 2, 0.06);
    };
    vent(-243, -259, 0.84, gA);
    vent(-390, -403, 0.98, gB);
    //
    for (let i = 0; i < 4; i++) blister(gC, -299 - i * 9.5, -308.5 - i * 9.5, 2.06, 2.7, 0.8, 1.2, 0.05);
    //
    for (const a of [-0.08, -0.14, 1.22, 1.95, 2.3, PI + 0.1]) stringer(gB, -384, -439, a, 0.5, 0.15, 4);
    for (const x of [-387, -430]) band(gB, x, 1.6, 0.6, MC[1] + 0.02, MC[0] + TAU - 0.02);
    //
    for (const a of [0.9, 1.02]) {
      tube(gF, [hullAt(-441, a, 0.2), hullAt(-444, a, 1.1), hullAt(-464, a, 1.1), hullAt(-467, a, 0.2)], 0.7, 8);
    }
    aftSkin(p, hullAt);
    //
    const gE = p.g('engineBell'),
      gD = p.g('dRib');
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * TAU,
        b = a + TAU / 32;
      quadN(
        gT,
        hullAt(HULL1, a),
        hullAt(HULL1, b),
        hullAt(HULL1, b, -4).map((v, q) => (q ? v : v - 4)),
        hullAt(HULL1, a, -4).map((v, q) => (q ? v : v - 4)),
        [-1, Math.sin(a), Math.cos(a)],
      );
      quadN(
        gJ,
        hullAt(HULL1, a, -4).map((v, q) => (q ? v : v - 4)),
        hullAt(HULL1, b, -4).map((v, q) => (q ? v : v - 4)),
        [HULL1 - 8, -3, 0.1],
        [HULL1 - 8, -3, 0],
        [-1, 0, 0],
      );
    }
    band(gDk, -469.5, 3, 1.0);
    buildEngines(p);
  });
}

//
//
export const CAST = { a: [-578, -53, 44], b: [-318, -55, 52], cant: 0.4 };
const CL = CAST.b[0] - CAST.a[0];
export const castAt = (s, y = 0, z = 0) => {
  const q = lerp3(CAST.a, CAST.b, s / CL),
    c = Math.cos(CAST.cant),
    n = Math.sin(CAST.cant);
  return [q[0], q[1] + y * c - z * n, q[2] + y * n + z * c];
};
const vn = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    h = (a, b) => hash1(a * 12.3 + b * 71.7 + 0.5),
    s = (v) => v * v * (3 - 2 * v);
  return lerp(lerp(h(i, j), h(i + 1, j), s(f)), lerp(h(i, j + 1), h(i + 1, j + 1), s(f)), s(g));
};
const fbm = (x, y) => 0.55 * vn(x, y) + 0.3 * vn(x * 2.3 + 9, y * 2.3) + 0.15 * vn(x * 5.1, y * 5.1 + 4);
export const castHeat = (s) => (s < 150 ? Math.max(0.06, 1.0 - s * 0.0052 - (s > 60 ? (s - 60) * 0.003 : 0)) : 0.06);
//
//
const run = (id, kind, s0, s1, z0, w, y, depth, h0, h1, wander = 0) => ({
  id,
  kind,
  s0,
  s1,
  z0,
  w,
  y,
  depth,
  heat: [h0, h1],
  wander,
});
export const CAST_RUNS = [
  run('feed', 'melt', 0, 42, 0, 5.2, 2.6, 1.0, 0.78, 0.66, 0.7),
  run('pass', 'melt', 42, 96, 0, 4.2, 2.6, 1.0, 0.66, 0.52, 0.6),
  run('mill', 'strand', 96, 150, 0, 3.6, 2.6, 0.8, 0.52, 0.3),
  run('bar1', 'strand', 154, 184, 0, 3.2, 2.2, 0.5, 0.3, 0.22),
  run('bar2', 'strand', 162, 190, -4.2, 2.6, 2.0, 0.4, 0.24, 0.18),
  run('bar3', 'strand', 196, 222, 0.4, 3.2, 2.2, 0.5, 0.18, 0.12),
  run('bar4', 'strand', 204, 226, -4.0, 2.6, 2.0, 0.4, 0.14, 0.1),
  run('bar5', 'strand', 232, 254, 0, 3.2, 2.2, 0.5, 0, 0),
  run('bar6', 'strand', 234, 250, -4.2, 2.6, 2.0, 0.4, 0, 0),
];
//
let castHot = false;
//
export const CAST_GEAR = {
  pinch: [
    [14, 'feed'],
    [30, 'feed'],
    [42, 'pass'],
    [64, 'pass'],
    [84, 'pass'],
    [96, 'pass'],
    [136, 'mill'],
  ],
  coils: [
    [22, 3, 'feed'],
    [52, 3, 'pass'],
    [74, 2, 'pass'],
  ],
  stands: [
    [100, 9],
    [105, 10],
    [113, 8],
    [121, 7],
  ],
};

//
function flow(p, R, seed) {
  const {
      s0,
      s1,
      z0,
      w,
      y,
      heat: [h0, h1],
      wander,
    } = R,
    up = [0, 0.92, 0.39];
  //
  {
    const coils = true;
    const { s0, s1, z0, w, y, depth, wander } = R,
      hw = w / 2 + wander,
      up = [0, Math.cos(CAST.cant), Math.sin(CAST.cant)];
    const B = (m, a, b, yy, z, ww, h) =>
      taper(p.g(m), castAt(a, yy, z0 + z), castAt(b, yy, z0 + z), ww, h, ww, h, { up, ch: 0 });
    //
    B('fCeramic', s0, s1, y - 1.5, 0, hw * 2 + 0.6, 1.4);
    B('fDark', s0, s1, (y - 2.2 - 1.2) / 2 + 0.05, 0, hw * 1.2, y - 2.2 + 1.3);
    for (const e of [-1, 1]) {
      B('fGate', s0, s1, y - 0.9 + depth / 2, e * (hw + 0.9), 1.3, 1.8 + depth);
      if (!coils) continue;
      //
      for (let s = s0 + 0.6; s < s1 - 2.5; s += 3) {
        B('fCoil', s, s + 2.1, y - 0.2 + depth / 2, e * (hw + 0.3), 0.5, 1.2 + depth * 0.6);
        B('dJoint', s + 2.2, s + 2.8, y - 0.6, e * (hw + 1.8), 0.8, 3.4);
      }
    }
  }
  const ds = 0.6,
    nw = 12;
  const env = (s) => clamp(Math.min(s - s0, s1 - s) / 6, 0, 1);
  const mid = (s) => z0 + (vn(s * 0.09, 5) * 2 - 1) * wander;
  const edge = (s, e) =>
    w * 0.5 * lerp(0.82, 0.62 + 0.3 * vn(s * 0.13, e * 3 + 4) + 0.16 * (vn(s * 0.55, e + 9) - 0.5), 0.6 + 0.4 * env(s));
  const base = (s) => lerp(h0, h1, (s - s0) / (s1 - s0));
  const heat = (s, u) => {
    const d = Math.abs(u - (vn(s * 0.14, 3) - 0.5) * 0.7),
      n = fbm(s * 0.14, u * 2.4 + 1),
      c = fbm(s * 0.2 + 20, u * 1.5 + 7 + s * 0.05);
    let v = base(s) * (1.2 - 1.05 * d ** 1.4) * (0.5 + 0.9 * n) * (0.7 + 0.55 * vn(s * 0.07, 11));
    const th = 0.44 + 0.14 * base(s) - 0.12 * d;
    if (c > th) v *= clamp(1 - (c - th) * 12, 0.15, 1);
    return clamp(v, 0, 0.7);
  };
  const H = (u) => y + 0.5 * (1 - u * u) - 0.3;
  //
  castHot = R.id;
  for (let a = s0; a < s1 - 0.01; a += ds) {
    const b = Math.min(s1, a + ds),
      Q = (s, q) => castAt(s, H(q), mid(s) + q * edge(s, q < 0 ? -1 : 1));
    for (let j = 0; j < nw; j++) {
      const u = (j / nw) * 2 - 1,
        v = u + 2 / nw,
        h = heat(a + ds / 2, (u + v) / 2);
      quadN(p.g(h < 0.1 ? 'fCeramic' : hotMat(h)), Q(a, u), Q(b, u), Q(b, v), Q(a, v), up);
    }
    for (const e of [-1, 1])
      quadN(
        p.g(hotMat(0.14)),
        Q(a, e),
        Q(b, e),
        castAt(b, y - 0.8, mid(b) + e * edge(b, e)),
        castAt(a, y - 0.8, mid(a) + e * edge(a, e)),
        [0, -0.39 * e, 0.92 * e],
      );
  }
  for (let s = s0 + 2.5; s < s1 - 2.5; s += 3 + 5 * hash1(s + seed)) {
    const r = hash1(s * 1.9 + seed),
      z = mid(s) + (hash1(s * 5.3) - 0.5) * w * 0.4,
      rs = 1.0 + 1.4 * r,
      rz = w * (0.1 + 0.1 * hash1(s + 2));
    const Q = (i, sc, yy) => {
      const t = (i / 8) * TAU,
        q = (0.65 + 0.5 * hash1(s * 3.1 + (i % 8) * 1.7)) * sc;
      return castAt(s + Math.cos(t) * rs * q, y + yy, z + Math.sin(t) * rz * q);
    };
    for (let i = 0; i < 8; i++) {
      quadN(p.g('fCeramic'), Q(i, 0.8, 0.5), Q(i + 1, 0.8, 0.5), Q(i + 1, 0.15, 0.6), Q(i, 0.15, 0.6), up);
      quadN(p.g(hotMat(0.18)), Q(i, 1.05, -0.1), Q(i + 1, 1.05, -0.1), Q(i + 1, 0.8, 0.5), Q(i, 0.8, 0.5), up);
    }
  }
  castHot = false;
  //
}

//
function strand(p, R, seed) {
  const {
    s0,
    s1,
    z0,
    w,
    y,
    heat: [h0, h1],
  } = R;
  //
  {
    const coils = false;
    const { s0, s1, z0, w, y, depth, wander } = R,
      hw = w / 2 + wander,
      up = [0, Math.cos(CAST.cant), Math.sin(CAST.cant)];
    const B = (m, a, b, yy, z, ww, h) =>
      taper(p.g(m), castAt(a, yy, z0 + z), castAt(b, yy, z0 + z), ww, h, ww, h, { up, ch: 0 });
    //
    B('fCeramic', s0, s1, y - 1.5, 0, hw * 2 + 0.6, 1.4);
    B('fDark', s0, s1, (y - 2.2 - 1.2) / 2 + 0.05, 0, hw * 1.2, y - 2.2 + 1.3);
    for (const e of [-1, 1]) {
      B('fGate', s0, s1, y - 0.9 + depth / 2, e * (hw + 0.9), 1.3, 1.8 + depth);
      if (!coils) continue;
      //
      for (let s = s0 + 0.6; s < s1 - 2.5; s += 3) {
        B('fCoil', s, s + 2.1, y - 0.2 + depth / 2, e * (hw + 0.3), 0.5, 1.2 + depth * 0.6);
        B('dJoint', s + 2.2, s + 2.8, y - 0.6, e * (hw + 1.8), 0.8, 3.4);
      }
    }
  }
  const ns = Math.max(3, Math.round((s1 - s0) / 1.0)),
    r = w / 2,
    b0 = y - 0.8,
    c = 0.3,
    joined = R.id === 'mill';
  const P = [
    [b0, -r],
    [y - c, -r],
    [y, -r + c],
    [y, 0],
    [y, r - c],
    [y - c, r],
    [b0, r],
  ];
  //
  castHot = R.id;
  for (let i = 0; i < ns; i++) {
    const a = lerp(s0, s1, i / ns),
      b = lerp(s0, s1, (i + 1) / ns),
      m = (a + b) / 2;
    const ends = clamp(Math.min(joined ? 9 : m - s0, s1 - m) / 6, 0.35, 1),
      t = lerp(h0, h1, i / ns) * ends;
    for (let k = 0; k < 6; k++) {
      const [y1, z1] = P[k],
        [y2, z2] = P[k + 1];
      const h = t * (0.45 + 1.1 * fbm(m * 0.2 + seed, k * 0.6 + seed)) * (k === 0 || k === 5 ? 0.7 : 1);
      const ny = (y1 + y2) / 2 - (y - 0.6),
        nz = (z1 + z2) / 2;
      quadN(
        p.g(h > 0.08 ? hotMat(h) : 'fDark'),
        castAt(a, y1, z0 + z1),
        castAt(b, y1, z0 + z1),
        castAt(b, y2, z0 + z2),
        castAt(a, y2, z0 + z2),
        [0, ny - nz * 0.2, nz * 0.5 + ny * 0.4],
      );
    }
  }
  for (const [s, e] of [
    [s0, -1],
    [s1, 1],
  ])
    quadN(
      p.g('fDark'),
      castAt(s, b0, z0 - r),
      castAt(s, b0, z0 + r),
      castAt(s, y - 0.1, z0 + r - 0.1),
      castAt(s, y - 0.1, z0 - r + 0.1),
      [e, 0, 0],
    );
  castHot = false;
  //
}

function castLine(kit, feed) {
  one(kit, [-450, -55, 48], (p) => {
    const gF = p.g('fFrame'),
      gR = p.g('fRoll'),
      gD = p.g('fDark'),
      up = [0, Math.cos(CAST.cant), Math.sin(CAST.cant)];
    lat(p, feed, castAt(2, -2), 6, 5, { c: 'fFrame', b: 'dChord', rc: 0.4, bay: 4 });
    rod(p.g('fFrame'), add(feed, [0, 2, 0]), castAt(0.5, 2), 2.4, 12, true);
    rod(gD, lerp3(add(feed, [0, 2, 0]), castAt(0.5, 2), 0.9), castAt(1, 2), 3.2, 12, true);
    //
    const SUP = [0, 22, 74, 108, 168, 222, CL];
    for (let i = 1; i < SUP.length; i++) {
      const s0 = SUP[i - 1],
        s1 = SUP[i],
        sm = (s0 + s1) / 2,
        dp = 7 + (s1 - s0) * 0.09,
        mid = dp * 0.55;
      if (i === 1 || i === 4) {
        taper(tone(gF), castAt(s0, -5), castAt(s1, -5), 12, 7, 12, 7, { up });
        for (let s = s0 + 2; s < s1 - 1; s += 3) bar(gD, castAt(s, -1.6, 6.1), castAt(s, -8.4, 6.1), 0.5, 0.5);
        continue;
      }
      lat(p, castAt(s0, -1.5 - dp / 2), castAt(sm, -1.5 - mid / 2), 14, dp, {
        c: 'fFrame',
        b: 'dChord',
        rc: 0.6,
        bay: 6 + i,
        w1: 12,
        h1: mid,
        up,
        cell: 8,
      });
      lat(p, castAt(sm, -1.5 - mid / 2), castAt(s1, -1.5 - dp / 2), 12, mid, {
        c: 'fFrame',
        b: 'dChord',
        rc: 0.6,
        bay: 6 + i,
        w1: 14,
        h1: dp,
        up,
        cell: 8,
      });
    }
    for (const e of [-1, 1]) bar(gF, castAt(0, -0.6, e * 7), castAt(CL, -0.6, e * 7), 0.8, 1.8);
    for (let s = 124; s < CL - 4; s += 2 + 4 * hash1(Math.floor(s / 23)))
      if (hash1(s) > 0.25) rod(gD, castAt(s, -0.5, -7), castAt(s, -0.5, 7), 0.45, 6);
    //
    const MIDRUN = {};
    CAST_RUNS.forEach((R, i) => {
      (R.kind === 'melt' ? flow : strand)(p, R, i * 7 + 1);
      MIDRUN[R.id] = R;
    });
    //
    const pinch = (s, R) => {
      const hw = R.w / 2 + R.wander;
      for (const e of [-1, 1]) {
        const z = R.z0 + e * (hw + 1.0);
        rod(gR, castAt(s, R.y - 1.2, z), castAt(s, R.y + 1.6, z), 1.25, 12, true);
        rod(p.g('dJoint'), castAt(s, -1, z + e * 1.6), castAt(s, R.y + 2.2, z + e * 1.6), 1.3, 10, true);
        rod(p.g('dJoint'), castAt(s, R.y + 1.6, z), castAt(s, R.y + 1.6, z + e * 1.8), 0.6, 6);
      }
      taper(p.g('fGate'), castAt(s, 0, -7), castAt(s, 0, 7), 3.4, 1.6, 3.4, 1.6, { up });
    };
    for (const [s, r] of CAST_GEAR.pinch) pinch(s, MIDRUN[r]);
    //
    for (const [s, n, R] of CAST_GEAR.coils.map(([s, n, r]) => [s, n, MIDRUN[r]])) {
      const hw = R.w / 2 + R.wander + 1.3;
      for (let i = 0; i < n; i++) {
        const q = s + i * 2;
        tube(
          p.g('dJoint'),
          Array.from({ length: 9 }, (_, k) => {
            const t = -0.35 + (k / 8) * (Math.PI + 0.7);
            return castAt(q, R.y - 0.2 + Math.sin(t) * 2.6, R.z0 + Math.cos(t) * hw);
          }),
          0.55,
          6,
        );
        rod(
          p.g('fCoil'),
          castAt(q - 0.3, R.y + 1, R.z0 - hw - 0.6),
          castAt(q + 0.5, R.y + 1, R.z0 - hw - 0.6),
          1,
          8,
          true,
        );
      }
      taper(
        p.g('fGate'),
        castAt(s - 1, 0.5, R.z0 - hw - 2.4),
        castAt(s + n * 2 - 1, 0.5, R.z0 - hw - 2.4),
        2.4,
        3.6,
        2.4,
        3.6,
        { up },
      );
    }
    //
    rod(gD, castAt(2, -0.5, -6.6), castAt(97, -0.5, -6.6), 0.9, 8, true);
    //
    for (const [s, h] of CAST_GEAR.stands) {
      for (const e of [-1, 1]) bar(gF, castAt(s, -2, e * 6.5), castAt(s, h, e * 6.5), 2.4, 2);
      bar(gF, castAt(s, h, -7.5), castAt(s, h, 7.5), 2.6, 2);
      rod(gR, castAt(s, 3.9, -6), castAt(s, 3.9, 6), 1.2, 12, true);
      rod(p.g('dRam'), castAt(s, h, 0), castAt(s, h + 4, 0), 0.9, 8, true);
      rod(gD, castAt(s, 3, -7), castAt(s, 3, -12), 1.8, 10, true);
    }
    //
    tube(p.g('fGate'), [castAt(108, -3, -10), castAt(104, -5, -11), castAt(4, -5, -11), castAt(0, -4, -6)], 1.6, 10);
    for (const s of [20, 50, 80, 100]) bar(gD, castAt(s, -5, -11), castAt(s, -6, -5), 1.6, 1.6);
    //
    for (const s of [22, 74, 108, 168, 222]) {
      const q = castAt(s, -10);
      lat(p, [q[0], -66, 8], [q[0], q[1] - 2, q[2] + 4], 5, 5, {
        c: 'nLatB',
        b: 'dBrace',
        rc: 0.4,
        bay: 5,
        nodes: false,
      });
      lat(p, [q[0], -90, 4], [q[0], q[1] - 4, q[2]], 3, 3, { c: 'nLatB', b: 'dBrace', rc: 0.3, bay: 4, nodes: false });
    }
    //
    const e = castAt(CL, -6);
    for (let k = 0; k < 6; k++) cbox(p.g(k % 3 ? 'dRib' : 'steel'), 16, 1.2, 9, 0.15, [e[0] + 11, -61 + k * 1.6, e[2]]);
    lat(p, [e[0] + 11, -66, 8], [e[0] + 11, -64, e[2] + 6], 16, 4, { c: 'nLatB', b: 'dBrace', rc: 0.4, bay: 6 });
    //
    castHot = 'pulpit';
    service(p, add(castAt(140, -14, 12), [0, 0, 2]), [14, 7, 7], 57);
    castHot = false;
    lamp(p, 'yLampAmber', castAt(CL, 1, 9));
    lamp(p, 'yLampAmber', castAt(20, -3, -11));
  });
}

//
export const TOWERS = [-436, -284, -118]; //
export const TZ = -68,
  RUNY = 52,
  TROLL = [-225, RUNY, -38];
export const JIB = [-284, 96, TZ];

function bracket(p, x, z1, y = -66, w = 9) {
  lat(p, [x, y, -22], [x, y, z1], w, 8, { h1: 7, rc: 0.55, bay: 7, c: 'nLatB', b: 'nLat' });
  lat(p, [x, -88, -22], [x, y - 4, lerp(-22, z1, 0.75)], 5, 4, {
    rc: 0.4,
    bay: 5,
    c: 'nLatB',
    b: 'dBrace',
    nodes: false,
  });
}
function tower(p, x, z, y0, y1, w, o = {}) {
  const k = o.k ?? 0.85;
  lat(p, [x, y0, z], [x, y1, z], w, o.d ?? w, {
    w1: w * k,
    h1: (o.d ?? w) * k,
    rc: o.rc ?? 0.6,
    bay: o.bay ?? 6,
    cell: 6,
    x: true,
    lines: true,
    fill: o.k === 1,
    c: o.c || 'nLat',
    b: o.b || o.c || 'nLat',
    shift: o.shift,
  });
  box(p.g('dJoint'), w + 3, 2, (o.d ?? w) + 3, [x, y0, z]);
}
function locate(p, a, x, ang) {
  const c = hullAt(x, ang, 0.8),
    n = hN(x, ang),
    w = madd(c, n, 4);
  lat(p, a, w, 2.6, 2.6, { rc: 0.25, bay: 3, c: 'dChord', b: 'steel', nodes: false });
  rod(p.g('dRam'), w, c, 0.7, 8);
  cbox(p.g('dJoint'), 4, 1.5, 4, 0.3, c);
}

//
//
function saddle(p, x, H, w, reach = 1.0, k = 1) {
  const gK = tone(p.g('nLatB')),
    gW = tone(p.g('dKeel')),
    gF = p.g('fFrame'),
    gJ = p.g('dJoint'),
    gA = p.g('nCrane');
  const a0 = -Math.PI / 2 - 1.05,
    a1 = -Math.PI / 2 + reach,
    N = 12,
    th = 6 * k;
  const A = (i) => lerp(a0, a1, i / N),
    D = (i) => th * (0.55 + 0.75 * Math.sin((i / N) * Math.PI));
  for (let i = 0; i < N; i++) {
    const u = A(i),
      v = A(i + 1),
      o = (e) => [x + e, 0, 0],
      Q = (a, d, e, t = 1) => add(H(a, d), [((e * w) / 2) * t, 0, 0]);
    const s0 = 0.6 + 0.4 * Math.sin((i / N) * Math.PI),
      s1 = 0.6 + 0.4 * Math.sin(((i + 1) / N) * Math.PI);
    const n = norm(sub(H(u, 1), H(u, 0)));
    quadN(gK, Q(u, D(i), -1, s0), Q(u, D(i), 1, s0), Q(v, D(i + 1), 1, s1), Q(v, D(i + 1), -1, s1), n);
    for (const e of [-1, 1])
      quadN(i % 4 === 1 ? gA : gK, Q(u, 0.8, e, s0), Q(v, 0.8, e, s1), Q(v, D(i + 1), e, s1), Q(u, D(i), e, s0), [
        e,
        0,
        0,
      ]);
    if (i === 0 || i === N - 1) {
      const j = i ? N : i,
        s = i ? s1 : s0;
      quadN(gK, Q(A(j), 0.8, -1, s), Q(A(j), 0.8, 1, s), Q(A(j), D(j), 1, s), Q(A(j), D(j), -1, s), [
        0,
        0.5,
        i ? 1 : -1,
      ]);
    }
    if (i % 2) {
      cbox(gJ, w * s0 * 0.8, 2, 4, 0.3, add(H(u, 1.2), [0, 0, 0]));
      taper(gW, add(H(u, 1), [(w * s0) / 2 + 0.3, 0, 0]), add(H(u, D(i)), [(w * s0) / 2 + 0.3, 0, 0]), 1, 1, 1, 1, {
        up: X,
      });
    }
  }
  const shoeY = TOP + 1.5,
    sw = w + 12 * k;
  taper(gJ, [x, TOP - 1, -8], [x, shoeY + 1, -8], sw, 34, sw - 3, 32, { side: X });
  for (const e of [-1, 1]) {
    const top = H(-Math.PI / 2 + e * 0.5, th * 0.8),
      toe = [x, shoeY, -8 + e * 13];
    //
    for (const f of [-1, 1])
      taper(gW, add(toe, [f * w * 0.8, 0, 0]), add(top, [f * w * 0.35, 0, 0]), w * 0.45, 9 * k, w * 0.4, 6 * k, {
        side: X,
      });
    taper(gF, add(toe, [0, 0, -e * 1]), add(top, [0, 0, -e * 1]), w * 1.3, 5 * k, w * 0.8, 4 * k, { side: X });
    for (const t of [0.25, 0.5, 0.75]) {
      const q = lerp3(add(toe, [w * 0.8, 0, 0]), add(top, [w * 0.35, 0, 0]), t);
      box(gJ, w * 0.55, 0.8, 9.6 * k * (1 - t * 0.3), q);
    }
    //
    const tip = H(-Math.PI / 2 + e * (e > 0 ? reach : 1.05) * 0.85, th * 0.5);
    taper(gK, [x, shoeY + 1, -8 + e * 15], tip, w * 0.6, 3.5 * k, w * 0.5, 2.5 * k, { side: X });
    rod(
      p.g('dRam'),
      [x + w * 0.8, shoeY + 1, -8 + e * 10],
      add(H(-Math.PI / 2 + e * 0.3, th), [w * 0.3, 0, 0]),
      1.1 * k,
      10,
    );
    rod(
      gJ,
      top.map((v, q) => (q ? v : x - w * 0.62)),
      top.map((v, q) => (q ? v : x + w * 0.62)),
      2.6 * k,
      12,
      true,
    );
    cbox(gJ, w * 1.7, 3, 10 * k, 0.4, [x, shoeY + 1.5, -8 + e * 12]);
  }
  const c = H(-Math.PI / 2, th);
  taper(
    gK,
    [x, (c[1] + shoeY) / 2, H(-Math.PI / 2 - 0.5, 3)[2]],
    [x, (c[1] + shoeY) / 2, Math.min(26, H(-Math.PI / 2 + 0.5, 3)[2])],
    w * 0.6,
    4 * k,
    w * 0.6,
    4 * k,
    {},
  );
  lamp(p, 'yLampAmber', [x + w / 2, TOP + 4, 10], 1);
}

function gantries(kit) {
  //
  //
  one(kit, [-440, 0, -55], (p) => {
    for (const x of [-458, -436, -414]) {
      bracket(p, x, -64, -66, 8);
      tower(p, x, -58, -62, x === -436 ? 62 : 48, 8, { d: 10, k: 1, bay: 5.5, c: 'nLatB' });
    }
    for (const [y, xe] of [
      [-36, -478],
      [-4, -466],
      [13, -488],
      [36, -448],
    ]) {
      const xc = (xe - 408) / 2,
        l = -408 - xe;
      deck(p, [xc, y, -50], l, 26);
      lat(p, [xe, y - 2.5, -60], [-410, y - 2.5, -60], 6, 4, { rc: 0.35, bay: 5, nodes: false });
      for (const x of [-458, -436, -414])
        lat(p, [x, y - 2, -54], [x, y - 2, -38], 3, 2.5, { rc: 0.25, bay: 4, nodes: false });
      lamp(p, 'yLampWarm', [xe + 2, y + 1.5, -37.5], 1);
      lamp(p, 'yLampWhite', [-420, y - 1, -37.5], 0.9);
    }
    //
    for (const x of [-458, -414]) {
      lat(p, [x, 48, -62], [x, 48, 22], 6, 7, { rc: 0.45, bay: 5, lines: true });
      rod(p.g('dChord'), [-436, 62, -56], [x, 51, 10], 0.25, 4);
    }
    lat(p, [-460, 48, 20], [-412, 48, 20], 5, 6, { rc: 0.4, bay: 5, c: 'nLatB' });
    lat(p, [-456, 41, -40], [-456, 41, 18], 5, 4, { rc: 0.35, bay: 5, c: 'nCrane' });
    cbox(p.g('nCrane'), 8, 4, 8, 0.4, [-456, 37, 6]);
    rod(p.g('dRam'), [-456, 35, 6], [-456, 28, 6], 0.6, 6);
    moduleWorks(p, [-425, 0.3, -50], [16, 8, 8], 61);
    lamp(p, 'dLampRed', [-436, 64, -58], 1.4);
    locate(p, [-436, -24, -53], -436, Math.PI + 0.7);
  });
  //
  one(kit, [-352, 0, 0], (p) => {
    const x = -352;
    castHot = 'leg'; //
    lat(p, [x, -66, 8], [x, -70, 78], 8, 7, { rc: 0.5, bay: 6, c: 'nLatB', b: 'nLat' });
    tower(p, x, 73, -66, 64, 9, { shift: [0, 0, 0], k: 0.8, bay: 7 });
    castHot = false;
    bracket(p, x, -72);
    tower(p, x, -68, -62, 66, 12, { bay: 7, k: 0.9 });
    lat(p, [x, 68, 80], [x, 68, -78], 8, 9, { rc: 0.55, bay: 7, cell: 6, lines: true, fill: true });
    castHot = 'leg'; //
    cbox(p.g('dMech'), 12, 4, 10, 0.4, [x, 61.5, 10]);
    lamp(p, 'yLampWhite', [x, 59, 10], 1.4);
    for (const e of [-1, 1]) rod(p.g('dChord'), [x + e * 3, 59.5, 10], [x + e * 3, 44, 10], 0.35, 6);
    box(p.g('dJoint'), 16, 1.2, 8, [x, 44, 10]);
    cbox(p.g('nSkinB'), 22, 0.8, 12, 0.2, [x, 42.8, 10]);
    castHot = false;
    lamp(p, 'dLampRed', [x, 74, 78], 1.3);
    castHot = 'leg';
    deck(p, [x, 0, 64], 10, 9);
    castHot = false;
  });
  //
  one(kit, [-284, 0, TZ], (p) => {
    const x = -284;
    bracket(p, x, TZ - 8, -66, 14);
    lat(p, [x, -62, TZ], [x, 44, TZ], 15, 14, {
      w1: 9,
      h1: 9,
      rc: 0.7,
      bay: 7,
      c: 'nLatB',
      b: 'nLat',
      only: 1,
      lines: true,
    });
    lat(p, [x, 44, TZ], [x, 84, TZ], 9, 9, {
      w1: 6,
      h1: 6,
      rc: 0.55,
      bay: 6,
      c: 'nLatB',
      b: 'nLat',
      only: 1,
      lines: true,
    });
    rod(p.g('dJoint'), [x, -60, TZ], [x, 86, TZ], 1.8, 10);
    box(p.g('dJoint'), 18, 2, 17, [x, -62, TZ]);
    //
    bracket(p, x - 34, TZ - 4, -66, 7);
    lat(p, [x - 30, -62, TZ], [x - 4, 40, TZ], 5, 5, {
      w1: 3.5,
      h1: 3.5,
      rc: 0.4,
      bay: 6,
      c: 'nLat',
      b: 'dBrace',
      up: Z,
      nodes: false,
    });
    lat(p, [x - 20, -14, TZ], [x - 5, -14, TZ], 3.5, 3.5, { rc: 0.3, bay: 4, nodes: false });
    //
    taper(p.g('dJoint'), [x, 42, TZ], [x, 47, TZ], 12, 12, 11, 11);
    service(p, [x + 2, 25, TZ + 10], [14, 8, 8], 17, 'dModule');
    lat(p, [x, 19, TZ], [x, 19, TZ + 14], 8, 3, { rc: 0.3, bay: 4, nodes: false });
    cbox(p.g('dTankGold'), 5, 10, 7, 0.6, [x + 9, 35, TZ]);
    bar(p.g('dJoint'), [x + 4, 35, TZ], [x + 7, 35, TZ], 3, 3);
    locate(p, [x, -10, TZ + 6], x, Math.PI + 0.35);
    lat(p, [x, RUNY - 6, TZ + 4], [x, RUNY - 6, -34], 6, 6, { rc: 0.45, bay: 5 });
    strut(p.g('dChord'), p.g('dJoint'), [x, 22, TZ + 4], [x, RUNY - 9, -50], 0.8);
    //
    for (const e of [-1, 1]) {
      rod(p.g('dvLag'), [x + e * 5.6, 61.5, TZ], [x + e * 5.6, 70.5, TZ], 1.8, 12, true);
      box(p.g('dJoint'), 4, 1, 5.4, [x + e * 5.4, 61.2, TZ]);
      box(p.g('dJoint'), 3.6, 0.6, 5.3, [x + e * 5.6, 67.5, TZ]);
    }
    //
    const gB2 = p.g('dJoint');
    gB2.with(T(x, 83, TZ), () => {
      lathe(
        gB2,
        [
          [0, 0],
          [5.2, 0],
          [5.2, 2],
          [4.2, 3.5],
          [4.2, 5],
          [0, 5],
        ],
        24,
      );
      lathe(
        p.g('dRam'),
        [
          [4.4, 5],
          [4.4, 6.2],
          [0, 6.2],
        ],
        24,
      );
    });
  });
  //
  one(kit, [-220, RUNY, TZ], (p) => {
    const x = -178;
    bracket(p, x, TZ - 4, -66, 7);
    tower(p, x - 16, TZ, -62, RUNY - 8, 6, { shift: [14, 0, 0], k: 0.8, bay: 5, rc: 0.45 });
    bracket(p, x - 16, TZ - 4, -66, 7);
    lat(p, [x, -62, TZ], [x, RUNY - 8, TZ], 6, 6, { rc: 0.45, bay: 5 });
    lat(p, [x - 2, RUNY - 6, TZ + 3], [x - 2, RUNY - 6, -34], 6, 6, { rc: 0.45, bay: 5 });
    for (const z of [-38, -50]) {
      lat(p, [-300, RUNY, z], [-160, RUNY, z], 4.5, 4.5, { rc: 0.4, bay: 5, c: 'nLatB', b: 'nLat' });
      box(p.g('dRam'), 140, 0.6, 0.8, [-230, RUNY + 2.6, z]);
    }
  });
  //
  one(kit, [-118, -10, -72], (p) => {
    const x = -112,
      z = -74;
    bracket(p, x, z - 6);
    tower(p, x, z, -62, 36, 12, { k: 0.8 });
    deck(p, [x, 36, z], 22, 16);
    service(p, [x, 41, z], [22, 9, 12], 29, 'dModule');
    service(p, [x + 3, 49, z - 1], [12, 7, 9], 33, 'gClothB');
    lat(p, [x + 5, 52, z], [x + 5, 76, z], 3, 3, { w1: 1.2, h1: 1.2, rc: 0.2, bay: 3, c: 'dChord', nodes: false });
    lamp(p, 'dLampRed', [x + 5, 77, z], 1.4);
    lamp(p, 'yLampWhite', [x - 6, 35, z + 8], 1.6);
  });
  //
  one(kit, [-240, -45, 0], (p) => {
    for (const [x, w, r, k] of [
      [-428, 12, 1.25, 1.1],
      [-322, 11, 1.15, 1.05],
      [-240, 9, 0.62, 0.95],
    ])
      saddle(p, x, (a, o) => hullAt(x, a, o), w, r, k);
    const V = (x) => (a, o) => [x, -1.5 + Math.sin(a) * (31 + o), Math.cos(a) * (47 + o)];
    for (const [x, w, k] of [
      [-181.6, 12, 1.1],
      [-96, 11, 1],
    ])
      saddle(p, x, V(x), w, 0.5, k);
  });
}

//
function movers(kit) {
  const g = kit.group('trolley');
  one(
    kit,
    TROLL,
    (p) => {
      const [x, y] = TROLL;
      cbox(p.g('nCrane'), 14, 3, 18, 0.4, [x, y + 4.8, -44]);
      lat(p, [x, y + 5, -50], [x, y + 5, 4], 7, 5, { h1: 3.5, rc: 0.4, bay: 4, c: 'nCrane' });
      cbox(p.g('dModule'), 6, 5, 6, 0.4, [x, y + 1, -1]);
      panes(p, [x, y + 1.5, 2.1], X, Y, Z, 3, 1, 5, 1.6);
      for (const e of [-1, 1]) rod(p.g('dRam'), [x + e * 2, y, 10 - 10 - 6], [x + e * 2, y - 9, -6], 0.4, 6);
      lat(p, [x - 10, y - 10, -6], [x + 10, y - 10, -6], 6, 1.6, { rc: 0.2, bay: 3, c: 'dJoint', nodes: false });
      cbox(p.g('nSkinB'), 22, 0.8, 11, 0.2, [x, y - 11.3, -6]);
      lamp(p, 'yLampWhite', [x + 3.3, y - 1, -1]);
    },
    g.index,
  );
  //
  const j = kit.group('jib');
  one(
    kit,
    JIB,
    (p) => {
      const [x, y, z] = JIB,
        d = norm([1, 0, 0.5]),
        ax = [-d[2], 0, d[0]],
        at = (s, h = 0, o = 0) => add(madd(madd(JIB, d, s), ax, o), [0, h, 0]);
      const gS = p.g('cArm'),
        gJ = p.g('dJoint'),
        gM = p.g('dRam'),
        gK = p.g('dMech'),
        gF = p.g('cFrame');
      const knuckle = (c, r, half) => {
        pinJoint(gS, gJ, c, ax, r, half, { segs: 20 });
        rod(gM, madd(c, ax, -half * 0.15), madd(c, ax, half * 0.15), r * 1.04, 20, true);
      };
      //
      const drive = (c, r, s) => {
        rod(gJ, madd(c, ax, s * 2), madd(c, ax, s * 4.2), r * 0.7, 16, true);
        rod(p.g('dTankGold'), madd(c, ax, s * 2.6), madd(c, ax, s * 3.6), r * 0.74, 16, true);
      };
      const link = (a, b, r0, r1) => {
        const L = dist(a, b),
          f = (t) => lerp3(a, b, t),
          R = (t) => lerp(r0, r1, t);
        gJ.with(frameY(sub(b, a), a, ax), () => {
          lathe(
            gJ,
            [
              [r0 * 0.75, 0],
              [r1 * 0.75, L],
            ],
            12,
          );
          //
          for (const [r, s, e] of [
            [r0, r0 * 0.8, 1],
            [r1, L - r1 * 0.8, -1],
          ]) {
            const pr = [
              [0, s],
              [r * 0.8, s],
              [r * 1.12, s + e * 1.5],
              [r * 1.12, s + e * 2.6],
              [0, s + e * 2.6],
            ];
            lathe(gF, e > 0 ? pr : pr.reverse(), 16);
          }
          //
          const u0 = r0 * 0.8 + 3,
            u1 = L - r1 * 0.8 - 3,
            n = 6,
            st = (u1 - u0) / n;
          for (let i = 0; i < n; i++) {
            const u = u0 + i * st,
              ra = R(u / L),
              rb = R((u + st) / L);
            lathe(
              gS,
              [
                [ra * 0.8, u + 0.2],
                [ra, u + 0.6],
                [((ra + rb) / 2) * 1.04, u + st / 2],
                [rb, u + st - 0.6],
                [rb * 0.8, u + st - 0.2],
              ],
              16,
              { crease: 1.2 },
            );
            if (i)
              lathe(
                gM,
                [
                  [ra * 0.8, u - 0.35],
                  [ra * 1.06, u - 0.3],
                  [ra * 1.06, u + 0.3],
                  [ra * 0.8, u + 0.35],
                ],
                16,
              );
            if (i === 1)
              lathe(
                gK,
                [
                  [ra * 1.05, u + 1],
                  [ra * 1.05, u + 1.9],
                ],
                16,
              );
          }
          //
          const m = L * 0.62,
            rm = R(0.62);
          cbox(gF, 1.6, 3, 2.4, 0.3, [rm + 0.5, m, 0]);
          rod(gJ, [rm, m + 1, 0], [rm + 2.6, m + 1, 0], 0.3, 6);
          cbox(gJ, 1.2, 1.4, 1.6, 0.2, [rm + 2.8, m + 1, 0]);
          for (const [o, g, rr] of [
            [0.9, 'yCable', 0.38],
            [1.7, 'yCableOrange', 0.26],
          ])
            tube(
              p.g(g),
              [u0 - 2, u0 + 2, L / 2, u1 - 2, u1 + 2].map((v, i) => [R(v / L) * (i % 4 ? 1.05 : 0.5), v, o]),
              rr,
              5,
            );
        });
      };
      gS.with(T(x, 89.2, z), () => {
        lathe(
          gS,
          [
            [0, 0],
            [4.4, 0],
            [4.4, 2.2],
            [3.4, 4.2],
            [3.4, 7],
            [0, 7],
          ],
          24,
        );
        lathe(
          gJ,
          [
            [4.5, 0.6],
            [4.5, 1.4],
          ],
          24,
        );
      });
      const A = at(0, 0, 4),
        E = at(38, 11, 4),
        E2 = madd(E, ax, -4.2),
        W = at(74, -10, -0.2),
        G = at(80, -20, -0.2);
      rod(gJ, at(0, 0, -4), A, 3, 16, true);
      knuckle(A, 4.2, 2.6);
      drive(at(0, 0, -2.5), 4.2, -1);
      link(A, E, 2.7, 2.3);
      knuckle(E, 3.6, 2.2);
      rod(gM, E, E2, 2.4, 16, true);
      knuckle(E2, 3.4, 2.0);
      link(E2, W, 2.4, 1.9);
      knuckle(W, 3, 2.3);
      //
      gS.with(frameY(norm(sub(G, W)), W, ax), () => {
        lathe(
          gJ,
          [
            [0, 0.5],
            [1.9, 1.5],
            [1.9, 4],
            [0, 4.2],
          ],
          16,
        );
        lathe(
          gS,
          [
            [0, 3.8],
            [2.3, 4],
            [2.3, 6.4],
            [2.9, 7],
            [2.9, 11],
            [2.3, 11.7],
            [0, 11.7],
          ],
          20,
        );
        lathe(
          gM,
          [
            [2.95, 7.6],
            [3.05, 7.7],
            [3.05, 8.4],
            [2.95, 8.5],
          ],
          20,
        );
        lathe(
          gK,
          [
            [3, 9.8],
            [3, 10.5],
          ],
          20,
        );
        cbox(gJ, 1.4, 2, 1.4, 0.2, [0, 8, 3.4]);
      });
      lamp(p, 'yLampWhite', madd(lerp3(W, G, 0.75), ax, 3.3), 0.9);
      const pc = add(G, [0, -6.2, 0]);
      //
      cbox(gJ, 2.6, 2.4, 2.6, 0.3, add(G, [0, -0.8, 0]));
      cbox(gF, 13, 1.2, 2.4, 0.3, add(G, [0, -1.8, 0]));
      tank(p.g('cCloth'), pc, 18, 4.2, 20);
      for (const e of [-5, 5]) {
        rod(gF, add(pc, [e - 0.6, 0, 0]), add(pc, [e + 0.6, 0, 0]), 4.5, 20, true);
      }
      rod(gJ, add(pc, [8.6, 0, 0]), add(pc, [10, 0, 0]), 1.6, 12, true);
      lamp(p, 'dLampRed', add(E, [0, 4, 0]), 1.0);
    },
    j.index,
  );
}

//
export const FORE = [
  [10, -76, -8, 34, 22],
  [36, -90, -4, 28, 20],
  [60, -146, 0, 20, 16],
  [170, -148, 0, 14, 12],
  [208, -132, 0, 10, 10],
];
function fore(kit) {
  one(kit, [100, -140, 0], (p) => {
    for (let i = 1; i < FORE.length; i++) {
      const a = FORE[i - 1],
        b = FORE[i];
      lat(p, a.slice(0, 3), b.slice(0, 3), a[3], a[4], {
        w1: b[3],
        h1: b[4],
        rc: 0.75,
        bay: 8,
        cell: 10,
        lines: true,
        c: 'nLatB',
        b: 'nLat',
      });
      if (i < 4) rod(tone(p.g(i === 3 ? 'gCloth' : 'dRib')), a.slice(0, 3), b.slice(0, 3), 3.5, 12, true);
    }
    lat(p, [32, -86, -3], [32, -30, 0], 8, 8, { w1: 6, h1: 6, rc: 0.45, bay: 5 });
    rod(p.g('dRam'), [32, -30, 0], [32, -19, 0], 1.5, 8);
    lat(p, [206, -130, 0], [204, -40, 0], 9, 9, { w1: 6, h1: 6, rc: 0.45, bay: 5, lines: true });
    rod(p.g('dRam'), [204, -40, 0], [204, -29, 0], 1.5, 8);
    cbox(p.g('dJoint'), 8, 2, 8, 0.3, [204, -29, 0]);
    cbox(p.g('dJoint'), 8, 2, 8, 0.3, [32, -19, 0]);
    cbox(p.g('dTankGold'), 7, 12, 6, 0.8, [206, -100, 7]);
    lamp(p, 'dLampRed', [213, -132, 0], 1.4);
    lamp(p, 'dLampNav', [120, -137.5, 8]);
  });
}

export function buildSpan(kit, feed) {
  resetTone(77);
  hullExt(kit);
  resetTone(190);
  castLine(kit, feed);
  resetTone(215);
  gantries(kit);
  movers(kit);
  resetTone(222);
  fore(kit);
}
