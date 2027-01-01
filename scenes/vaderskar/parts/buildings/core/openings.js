import { Geo, VF, MAT } from './geo.js';

export const AGREED = [
  { id: 'east', wall: '-z', min: [-1.2, 1.3, -4.66], max: [1.2, 2.12, -4.66] },
  { id: 'south', wall: '+x', min: [3.85, 1.3, -1.03], max: [3.85, 2.04, 0.73] },
  { id: 'north', wall: '-x', min: [-3.85, 1.3, -1.03], max: [-3.85, 2.04, 0.73] },
];

export const DOORWAY = { half: 0.62, y0: 0.2, y1: 2.02 };

const side = (n) => (Math.abs(n[0]) > 0.5 ? (n[0] > 0 ? '+x' : '-x') : n[2] > 0 ? '+z' : '-z');

const NAME = { '-z': 'east', '+x': 'south', '-x': 'north', '+z': 'west' };
const ORDER = ['east', 'south', 'north', 'west'];
const r4 = (v) => Math.round(v * 1e4) / 1e4 + 0;

export function readOpenings(g) {
  const windows = [],
    outer = { hw: 0, hd: 0 };
  let door = null;
  for (const P of g.panels) {
    if (!P.wall) continue;
    const at = (u, v) => [0, 1, 2].map((i) => P.o[i] + P.U[i] * u + P.V[i] * v);
    const wall = side(P.N);
    if (wall[1] === 'x') outer.hw = Math.max(outer.hw, r4(Math.abs(P.o[0])));
    if (wall === '-z') outer.hd = Math.max(outer.hd, r4(Math.abs(P.o[2])));
    for (const o of P.ops || []) {
      const x0 = o.x - o.w / 2,
        x1 = o.x + o.w / 2,
        y0 = o.y,
        y1 = o.y + o.h;
      const a = at(x0, y0),
        c = at(x1, y1);
      const min = a.map((v, i) => r4(Math.min(v, c[i]))),
        max = a.map((v, i) => r4(Math.max(v, c[i])));
      if (o.kind === 'window') {
        const id = ORDER.includes(o.id) ? o.id : NAME[wall];
        windows.push({
          id,
          wall,
          min,
          max,
          normal: P.N.map(r4),
          frame: { o: P.o, U: P.U, V: P.V, N: P.N, x0, x1, y0, y1 },
        });
      } else if (o.kind === 'door')
        door = {
          wall,
          min,
          max,
          id: 'door',
          frame: { o: P.o, U: P.U, V: P.V, N: P.N, x0, x1, y0, y1, near: 0.15, lip: 0.05 },
        };
    }
  }
  windows.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  let doorway = null;
  if (outer.hd && door && door.wall === '+z' && door.min[2] > outer.hd + 0.5) {
    const { half, y0, y1 } = DOORWAY;
    doorway = {
      id: 'doorway',
      wall: '+z',
      min: [-half, y0, outer.hd],
      max: [half, y1, outer.hd],
      frame: { o: [0, 0, outer.hd], U: [1, 0, 0], V: [0, 1, 0], N: [0, 0, 1], x0: -half, x1: half, y0, y1, near: 0.1 },
    };
  }
  return { windows, door, outer, doorway };
}

export function mismatch(windows, tol = 0.005) {
  const out = [];
  for (const A of AGREED) {
    const w = windows.find((q) => q.id === A.id);
    if (!w) out.push(`${A.id} window missing`);
    else if ([0, 1, 2].some((i) => Math.abs(w.min[i] - A.min[i]) > tol || Math.abs(w.max[i] - A.max[i]) > tol))
      out.push(`${A.id} window at ${w.min} .. ${w.max}`);
  }
  if (windows.length > AGREED.length) out.push(`${windows.length} windows`);
  return out;
}

function clip(poly, k, c, s) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      da = s * (a[k] - c),
      db = s * (b[k] - c);
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      out.push(a.map((v, j) => v + (b[j] - v) * t));
    }
  }
  return out;
}
const area = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};

const NEAR = 0.25,
  DEEP = 0.6;
const TOL = 0.015;
const LIP = 0.012;

export function clearOpenings(g, windows) {
  const V = g.v,
    I = g.i,
    n = g.ni / 3,
    drop = new Uint8Array(n);
  const extra = new Geo(256),
    rest = [];
  const F = windows.map((w) => {
    const f = w.frame,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const u of [f.x0 - TOL, f.x1 + TOL])
      for (const v of [f.y0 - TOL, f.y1 + TOL])
        for (const d of [-DEEP, f.near ?? NEAR])
          for (let i = 0; i < 3; i++) {
            const p = f.o[i] + f.U[i] * u + f.V[i] * v + f.N[i] * d;
            lo[i] = Math.min(lo[i], p);
            hi[i] = Math.max(hi[i], p);
          }
    return { ...f, lo, hi };
  });
  const emit = (poly, q) => {
    if (poly.length < 3 || area(poly) < 1e-7) return;
    const base = extra.nv;
    for (const p of poly) {
      const o = extra.vert(0, 0, 0, 0, 1, 0) * VF,
        E = extra.v;
      const near = q[p[2] >= p[3] && p[2] >= p[4] ? 0 : p[3] >= p[4] ? 1 : 2];
      for (let k = 0; k < VF; k++)
        E[o + k] =
          k === 11 || k === 13 || k === 18 || k === 20
            ? V[near + k]
            : V[q[0] + k] * p[2] + V[q[1] + k] * p[3] + V[q[2] + k] * p[4];
    }
    for (let i = 1; i < poly.length - 1; i++) rest.push(g.nv + base, g.nv + base + i, g.nv + base + i + 1);
  };
  const q = [0, 0, 0],
    u = [0, 0, 0],
    v = [0, 0, 0],
    d = [0, 0, 0];
  const ylo = Math.min(...F.map((f) => f.lo[1])),
    yhi = Math.max(...F.map((f) => f.hi[1]));
  for (let t = 0; t < n; t++) {
    q[0] = I[t * 3] * VF;
    q[1] = I[t * 3 + 1] * VF;
    q[2] = I[t * 3 + 2] * VF;
    const ya = V[q[0] + 1],
      yb = V[q[1] + 1],
      yc = V[q[2] + 1];
    if ((ya > yhi && yb > yhi && yc > yhi) || (ya < ylo && yb < ylo && yc < ylo)) continue;
    for (const f of F) {
      let out = false;
      for (let i = 0; i < 3 && !out; i++) {
        const a = V[q[0] + i],
          b = V[q[1] + i],
          c = V[q[2] + i];
        out = Math.max(a, b, c) < f.lo[i] || Math.min(a, b, c) > f.hi[i];
      }
      if (out) continue;
      for (let k = 0; k < 3; k++) {
        const x = V[q[k]] - f.o[0],
          y = V[q[k] + 1] - f.o[1],
          z = V[q[k] + 2] - f.o[2];
        u[k] = x * f.U[0] + y * f.U[1] + z * f.U[2];
        v[k] = x * f.V[0] + y * f.V[1] + z * f.V[2];
        d[k] = x * f.N[0] + y * f.N[1] + z * f.N[2];
      }
      if (Math.min(...d) < -DEEP || Math.max(...d) > (f.near ?? NEAR)) continue;
      const u0 = Math.min(...u),
        u1 = Math.max(...u),
        v0 = Math.min(...v),
        v1 = Math.max(...v);
      if (u1 <= f.x0 || u0 >= f.x1 || v1 <= f.y0 || v0 >= f.y1) continue;
      const inside = u0 > f.x0 - TOL && u1 < f.x1 + TOL && v0 > f.y0 - TOL && v1 < f.y1 + TOL;
      const glass = V[q[0] + 11] === MAT.glass;
      if (inside) {
        const cu = (u[0] + u[1] + u[2]) / 3,
          cv = (v[0] + v[1] + v[2]) / 3,
          e = f.lip && V[q[0] + 11] === MAT.siding ? f.lip : 0.004;
        if (glass || (cu > f.x0 + e && cu < f.x1 - e && cv > f.y0 + e && cv < f.y1 - e)) {
          drop[t] = 1;
          break;
        }
        continue;
      }
      const tri = [0, 1, 2].map((k) => [u[k], v[k], k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]);
      const lip = f.lip ?? LIP;
      let core = clip(tri, 0, f.x0 + lip, 1);
      core = clip(core, 0, f.x1 - lip, -1);
      core = clip(core, 1, f.y0 + lip, 1);
      core = clip(core, 1, f.y1 - lip, -1);
      if (core.length < 3) continue;
      let span = 0;
      for (const p of core) span = Math.max(span, Math.hypot(p[0] - core[0][0], p[1] - core[0][1]));
      if (span < 1e-4) continue;
      drop[t] = 1;
      if (glass) break;
      emit(clip(tri, 0, f.x0, -1), q);
      emit(clip(tri, 0, f.x1, 1), q);
      const mid = clip(clip(tri, 0, f.x0, 1), 0, f.x1, -1);
      emit(clip(mid, 1, f.y0, -1), q);
      emit(clip(mid, 1, f.y1, 1), q);
      break;
    }
  }
  return { drop, extra, rest };
}

export const clearable = (O) => [
  ...O.windows,
  ...(O.doorway ? [O.doorway] : []),
  ...(O.door && O.door.frame ? [O.door] : []),
];
