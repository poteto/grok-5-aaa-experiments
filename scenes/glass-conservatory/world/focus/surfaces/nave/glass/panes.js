import * as W from '../../../../layout.js';
import { views } from '../../../foliage/j7/geo.js';
import { LEAF_F } from '../../../../sprays/kit.js';

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hs = (a, b, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const nz = (x, y, s) => {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hs(i, j, s),
    b = hs(i + 1, j, s),
    c = hs(i, j + 1, s),
    d = hs(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function findPanes(g, part = 0) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    E = g.extra,
    I = g.index,
    nv = P.length / 3;
  const up = new Int32Array(nv);
  for (let i = 0; i < nv; i++) up[i] = i;
  const root = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = root(I[t]);
    up[root(I[t + 1])] = a;
    up[root(I[t + 2])] = a;
  }
  const map = new Map(),
    out = [];
  for (let t = 0; t < I.length; t += 3) {
    const r = root(I[t]);
    let q = map.get(r);
    if (!q) {
      const i = I[t];
      q = {
        part,
        id: out.length,
        vs: [],
        seen: null,
        c: [0, 0, 0],
        n: [0, 0, 0],
        area: 0,
        w: E[i * 4],
        h: E[i * 4 + 1],
        seed: E[i * 4 + 2],
        kind: E[i * 4 + 3],
        A: [0, 0, 0],
        B: [0, 0, 0],
      };
      map.set(r, q);
      out.push(q);
    }
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]],
      e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const ar =
      0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    const du1 = U[b * 2] - U[a * 2],
      dv1 = U[b * 2 + 1] - U[a * 2 + 1],
      du2 = U[c * 2] - U[a * 2],
      dv2 = U[c * 2 + 1] - U[a * 2 + 1],
      det = du1 * dv2 - du2 * dv1;
    q.area += ar;
    for (let k = 0; k < 3; k++) {
      q.c[k] += (ar * (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k])) / 3;
      q.n[k] += ar * N[a * 3 + k];
      if (Math.abs(det) > 1e-9) {
        q.A[k] += (ar * (e1[k] * dv2 - e2[k] * dv1)) / det;
        q.B[k] += (ar * (e2[k] * du1 - e1[k] * du2)) / det;
      }
    }
  }
  for (let i = 0; i < nv; i++) {
    const q = map.get(root(i));
    if (q) q.vs.push(i);
  }
  for (const q of out) {
    delete q.seen;
    const ar = q.area || 1;
    q.c = q.c.map((v) => v / ar);
    q.n = nrm(q.n);
    q.A = nrm(q.A);
    q.B = nrm(q.B);
    let lo = 1e9,
      hi = -1e9;
    for (const i of q.vs) {
      lo = Math.min(lo, U[i * 2 + 1]);
      hi = Math.max(hi, U[i * 2 + 1]);
    }
    const end = (sel) => {
      const e = [0, 0, 0];
      let n = 0;
      for (const i of q.vs)
        if (sel(U[i * 2 + 1])) {
          for (let k = 0; k < 3; k++) e[k] += P[i * 3 + k];
          n++;
        }
      return e.map((v) => v / (n || 1));
    };
    q.lo = end((v) => v < lo + 0.01);
    q.hi = end((v) => v > hi - 0.01);
  }
  return out;
}

function planting(parts, recs, lo, hi) {
  const cs = 0.5,
    dim = hi.map((v, k) => Math.max(1, Math.ceil((v - lo[k]) / cs))),
    O = new Float32Array(dim[0] * dim[1] * dim[2]);
  const put = (x, y, z, w) => {
    const i = Math.floor((x - lo[0]) / cs),
      j = Math.floor((y - lo[1]) / cs),
      k = Math.floor((z - lo[2]) / cs);
    if (i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2]) return;
    O[(k * dim[1] + j) * dim[0] + i] += w;
  };
  for (const rec of recs || []) {
    const A = rec?.leaves;
    if (!A) continue;
    const n = Math.floor(A.length / LEAF_F),
      st = Math.max(1, Math.floor(n / 150000));
    for (let f = 0; f < n; f += st) {
      const i = f * LEAF_F;
      if (A[i + 12] > 5) continue;
      const l = A[i + 3];
      put(
        A[i] + A[i + 4] * l * 0.5,
        A[i + 1] + A[i + 5] * l * 0.5,
        A[i + 2] + A[i + 6] * l * 0.5,
        l * A[i + 7] * 0.6 * st,
      );
    }
  }
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.position || p.far || !/leaf|frond/.test(p.mat || '')) continue;
    const P = g.position,
      nv = P.length / 3,
      inst = p.instances,
      ni = inst ? Math.floor(inst.length / 16) : 1;
    const step = Math.max(1, Math.floor((nv * ni) / 1500)),
      wt = Math.min(step, 200) * 0.0005;
    for (let m = 0; m < ni; m++) {
      const o = m * 16;
      for (let i = (m * 7) % step; i < nv; i += step) {
        const x = P[i * 3],
          y = P[i * 3 + 1],
          z = P[i * 3 + 2];
        if (inst)
          put(
            inst[o] * x + inst[o + 1] * y + inst[o + 2] * z + inst[o + 3],
            inst[o + 4] * x + inst[o + 5] * y + inst[o + 6] * z + inst[o + 7],
            inst[o + 8] * x + inst[o + 9] * y + inst[o + 10] * z + inst[o + 11],
            wt,
          );
        else put(x, y, z, wt);
      }
    }
  }
  return (x, y, z) => {
    const i = Math.floor((x - lo[0]) / cs),
      j = Math.floor((y - lo[1]) / cs),
      k = Math.floor((z - lo[2]) / cs);
    return i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2] ? 0 : O[(k * dim[1] + j) * dim[0] + i];
  };
}

const SHARE = { wall: 0.25, roof: 0.08, wing: 0.35, wroof: 0.12 };

function openness(v, leaf, c) {
  const d = [c[0] - v.e[0], c[1] - v.e[1], c[2] - v.e[2]],
    z = dot(d, v.f);
  if (z < 0.5) return 0;
  if (Math.abs(dot(d, v.r)) > (z * v.tv * 16) / 9 || Math.abs(dot(d, v.u)) > z * v.tv) return 0;
  if (v.e[2] < W.L.wz1 !== c[2] < W.L.wz1) return 0;
  const l = Math.hypot(...d);
  let od = 0;
  for (let t = 0.5; t < l - 0.3; t += 0.4) {
    const k = t / l;
    od += leaf(v.e[0] + d[0] * k, v.e[1] + d[1] * k, v.e[2] + d[2] * k);
  }
  return Math.exp(-od * 1.6);
}

export function describe(panes, parts, sunDir, recs) {
  if (!panes.length) return panes;
  const L = W.L,
    sun = nrm(sunDir || W.SUN_DIR);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const q of panes)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], q.c[k]);
      hi[k] = Math.max(hi[k], q.c[k]);
    }
  const leaf = planting(
    parts,
    recs,
    lo.map((v) => v - 1),
    hi.map((v) => v + 1),
  );
  const inside = (p) => W.inside(p[0], p[1], p[2], 0);
  const key = (p) => p.map((v) => Math.floor(v / 0.25)).join(),
    grid = new Map();
  for (const q of panes) {
    const k = key(q.hi);
    (grid.get(k) || grid.set(k, []).get(k)).push(q);
  }
  for (const q of panes) {
    const c = q.lo.map((v) => Math.floor(v / 0.25));
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let d = -1; d <= 1; d++)
          for (const o of grid.get([c[0] + a, c[1] + b, c[2] + d].join()) || []) {
            if (
              o !== q &&
              !o.above &&
              !q.below &&
              Math.hypot(o.hi[0] - q.lo[0], o.hi[1] - q.lo[1], o.hi[2] - q.lo[2]) < 0.06 &&
              dot(o.B, q.B) > 0.8
            ) {
              q.below = o;
              o.above = q;
            }
          }
  }
  for (const q of panes) {
    const f = q.c.map((v, k) => v + q.n[k] * 0.6),
      b = q.c.map((v, k) => v - q.n[k] * 0.6),
      fi = inside(f),
      bi = inside(b);
    q.out = fi && !bi ? q.n.map((v) => -v) : !fi && bi ? q.n : q.n[1] < -0.2 ? q.n.map((v) => -v) : q.n;
    q.roof = q.out[1] > 0.2;
    q.open = !q.roof && (q.c[0] > L.x1 + 0.08 || q.c[2] > L.z1 + 0.08);
    q.wing = q.c[2] < L.wz1;
    q.end = q.wing && !q.roof && q.c[2] < L.wz0 + 0.3;
    q.region = q.wing ? (q.roof ? 'wroof' : 'wing') : q.roof ? 'roof' : 'wall';
  }
  for (const q of panes) {
    if (q.below) continue;
    let tot = 0,
      n = 0;
    for (let o = q; o && n < 64; o = o.above, n++) tot += o.h;
    let acc = 0;
    n = 0;
    for (let o = q; o && n < 64; o = o.above, n++) {
      o.run = acc;
      o.tot = tot;
      acc += o.h;
    }
  }
  const opens = panes.filter((q) => q.open).map((q) => q.c);
  if (W.VENT) opens.push(W.VENT);
  const waters = [];
  if (W.FONT_PTS?.poolHit) waters.push([W.FONT_PTS.poolHit[0], 1, W.FONT_PTS.poolHit[2], 5, 0.8]);
  if (W.CORRIDOR?.tank) waters.push([W.CORRIDOR.tank.c[0], 2.5, W.CORRIDOR.tank.c[1], 4, 1.6]);
  if (W.CORRIDOR?.staging) {
    const s = W.CORRIDOR.staging;
    waters.push([(s.x0 + s.x1) / 2, 2, (s.z0 + s.z1) / 2, 2.5, 1.0]);
  }
  const leaks = (W.LEAKS || []).filter((l) => l.p);
  for (const l of leaks)
    if (/tap|hose|rose|drip|joint|puddle|post-base/.test(l.kind || '') && l.p[1] < 3)
      waters.push([l.p[0], l.p[1], l.p[2], 2.2, 0.5 * (l.strength ?? 0.7)]);
  const drips = leaks.filter((l) => /roof|gutter|vent-drip/.test(l.kind || ''));
  drips.push({ p: [-2.6, 4.1, -21], r: 0.8, strength: 0.8 }, { p: [0.75, 10.8, -0.9], r: 1.2, strength: 0.8 });
  const path = [-0.8, -0.4, 0, 0.4, 0.8].map((a) =>
    nrm([
      sun[0] * Math.cos(a) - sun[2] * Math.sin(a),
      sun[1] * (1.1 - 0.3 * Math.abs(a)),
      sun[0] * Math.sin(a) + sun[2] * Math.cos(a),
    ]),
  );
  const V = views(1);
  for (const q of panes) {
    if (q.run === undefined) {
      q.run = 0;
      q.tot = q.h;
    }
    const [x, y, z] = q.c,
      u = Math.abs(q.A[0]) > Math.abs(q.A[2]) ? x : z,
      along = (q.run + q.h * 0.5) / Math.max(q.tot, 0.1);
    let lit = 0;
    for (const d of path) lit += Math.max(0, dot(q.out, d));
    q.sun = cl(lit / 4.2);
    let green = 0;
    for (let t = 0.3; t < 2.0; t += 0.5)
      for (const dy of [-1.2, -0.6, 0]) green += leaf(x - q.out[0] * t, y - q.out[1] * t + dy, z - q.out[2] * t);
    q.green = 1 - Math.exp(-green * 0.8);
    q.vis = V.map((v) => openness(v, leaf, q.c));
    q.seen = Math.max(0, ...q.vis);
    const ix = x - q.out[0] * 1.0,
      iz = z - q.out[2] * 1.0;
    const moist = W.moisture(ix, iz);
    let wet = 0.9 * Math.exp(-Math.max(W.poolSD(ix, iz), 0) / 4);
    for (const w of waters)
      wet = Math.max(wet, w[4] * Math.exp(-Math.hypot(x - w[0], (y - w[1]) * 0.7, z - w[2]) / w[3]));
    let draft = 0;
    for (const o of opens) {
      const d = Math.hypot(x - o[0], (y - o[1]) * 1.3, z - o[2]);
      if (d < 4) draft = Math.max(draft, ss(3.2, 0.6, d));
    }
    const cx = Math.min(Math.abs(x - L.x0), Math.abs(x - (q.wing ? L.wx1 : L.x1))),
      cz = q.wing
        ? Math.min(Math.abs(z - L.wz0), Math.abs(z - L.wz1))
        : Math.min(Math.abs(z - L.z0), Math.abs(z - L.z1));
    const corner = Math.exp(-Math.hypot(cx, cz) / 2.5);
    let leak = 0;
    for (const l of drips) {
      const d = Math.hypot(l.p[0] - x, (l.p[1] - y) * 0.6, l.p[2] - z);
      leak = Math.max(leak, (l.strength ?? 0.8) * ss((l.r || 1) * 3, 0.3, d));
    }
    const r1 = hs(q.part, q.id, 1),
      r2 = hs(q.part, q.id, 2),
      r3 = hs(q.part, q.id, 3);
    const dn = q.roof ? [-q.B[0], 0, -q.B[2]] : q.out,
      side = Math.round(Math.atan2(dn[2], dn[0]) / 1.5708) + (q.roof ? 50 : 0);
    const zone = nz(u / 2.4, (q.roof ? along * 2.5 : y / 3.0) + side * 7.3, 11),
      zone2 = nz(u / 3.2 + 5, (q.roof ? along * 2 : y / 3.5) + side * 3.1, 12);
    const low = q.roof ? 1 - along : q.wing ? ss(4.5, 1, y) : ss(7, 2.5, y);
    q.fresh = q.kind === 1 || (q.kind === 0 && r3 < 0.06 && q.w < 1.5);
    q.raw =
      1.0 * low +
      0.7 * wet +
      0.5 * q.green +
      0.4 * (moist - 0.4) +
      0.5 * corner -
      0.3 * q.sun -
      0.4 * draft +
      1.1 * (zone - 0.5) +
      0.45 * (r1 - 0.5) +
      0.4 * leak -
      (q.open ? 3 : 0) -
      (q.w > 1.5 ? 3 : 0);
    q.along = along;
    q.dry = q.open || q.w > 1.5 || q.end || (q.roof && along > (q.wing ? 0.35 : 0.25));
    if (q.end) q.fresh = false;
    q.raw2 = q.raw - 0.5 * low + 0.2 * q.green + (q.roof ? 1.5 * (zone - 0.5) + 0.8 * (along - 0.2) : 0);
    const flat = q.roof ? q.out[1] : 0;
    q.soil = cl(
      0.25 +
        0.25 * low +
        0.15 * (1 - q.sun) +
        0.12 * flat +
        1.0 * (zone2 - 0.5) +
        0.45 * (r2 - 0.5) +
        0.5 * leak +
        (q.kind === 2 ? 0.25 : 0) +
        (q.roof ? 0.08 : 0),
    );
    q.algae = cl(0.3 + 0.4 * (1 - q.sun) + 0.4 * low + 0.5 * leak + 0.5 * (zone2 - 0.5) - 0.2);
    if (q.fresh) q.soil *= 0.12;
  }
  const rank = (G, share, k = 'raw') => {
    G.sort((a, b) => b[k] - a[k]);
    const n = Math.max(1, Math.round(G.length * share));
    G.forEach((q, i) => {
      q.damp = Math.max(q.damp || 0, i < n ? 1 - 0.5 * (i / n) : Math.max(0, 0.25 - (0.25 * (i - n)) / n));
    });
  };
  const pick = (G, share, k) => {
    const C = G.filter((q) => !q.dry);
    if (C.length) rank(C, Math.min(0.7, (share * G.length) / C.length), k);
  };
  for (const reg in SHARE)
    pick(
      panes.filter((q) => q.region === reg),
      SHARE[reg] * 0.7,
      'raw',
    );
  V.forEach((v, i) => {
    for (const reg in SHARE) {
      const G = panes.filter((q) => q.region === reg && q.vis[i] > 0.5 && !q.open && !q.end);
      if (G.length > 6) pick(G, SHARE[reg] * (reg === 'wroof' ? 1.4 : 1.15), 'raw2');
    }
  });
  for (const q of panes) if (q.dry || q.damp === undefined) q.damp = 0;
  return panes;
}

export function encode(g, panes) {
  const n = g.position.length / 3,
    Wd = new Float32Array(n * 4),
    C = new Float32Array(n * 4);
  for (const q of panes) {
    const flags =
      1 +
      (q.roof ? 2 : 0) +
      (q.below ? 4 : 0) +
      (q.above ? 8 : 0) +
      (q.fresh ? 16 : 0) +
      (q.wing ? 32 : 0) +
      (q.end ? 64 : 0);
    const w = [flags + 128 * Math.floor(hs(q.part, q.id, 9) * 4096), q.A[0], q.A[2], cl(q.B[1])],
      c = [q.damp, q.soil, q.algae, q.sun];
    for (const i of q.vs) {
      Wd.set(w, i * 4);
      C.set(c, i * 4);
    }
  }
  return { ...g, wind: Wd, color: C };
}
