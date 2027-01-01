import { clamp, mix, sstep, rng, noise, cross, norm, dot } from '../engine/math.js';
import { worldTake } from '../fast/world/pool.js';

export const scatterObjects = [
  { id: 64, name: 'ground clasts', kind: 'static' },
  { id: 65, name: 'clinker levees', kind: 'static' },
];
const ID_CLAST = 64,
  ID_LEVEE = 65;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const hash2 = (a, b, s = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const TAU = Math.PI * 2;

function boxPoly(s) {
  const v = (x, y, z) => [x * s, y * s, z * s];
  return [
    { n: [1, 0, 0], p: [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)] },
    { n: [-1, 0, 0], p: [v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1)] },
    { n: [0, 1, 0], p: [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)] },
    { n: [0, -1, 0], p: [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)] },
    { n: [0, 0, 1], p: [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)] },
    { n: [0, 0, -1], p: [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)] },
  ];
}
const basis = (n) => {
  const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(a, n));
  return [u, cross(n, u)];
};

function clipPoly(faces, n, d) {
  const out = [],
    cap = [];
  let cut = false;
  for (const f of faces) {
    const P = f.p,
      q = [],
      ds = P.map((p) => dot(p, n) - d);
    if (ds.every((x) => x <= 1e-6)) {
      out.push(f);
      continue;
    }
    cut = true;
    if (ds.every((x) => x >= -1e-6)) {
      for (let i = 0; i < P.length; i++) if (ds[i] <= 1e-6) cap.push(P[i]);
      continue;
    }
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length,
        a = P[i],
        b = P[j],
        da = ds[i],
        db = ds[j];
      if (da <= 1e-6) {
        q.push(a);
        if (da >= -1e-6) cap.push(a);
      }
      if ((da < -1e-6 && db > 1e-6) || (da > 1e-6 && db < -1e-6)) {
        const t = da / (da - db),
          m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        q.push(m);
        cap.push(m);
      }
    }
    if (q.length >= 3) out.push({ n: f.n, p: q });
  }
  if (!cut) return faces;
  const U = [];
  for (const p of cap)
    if (!U.some((o) => Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) + Math.abs(o[2] - p[2]) < 2e-5)) U.push(p);
  if (U.length >= 3) {
    const c = centroid(U),
      [u, v] = basis(n);
    const ang = (p) => {
      const r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      return Math.atan2(dot(r, v), dot(r, u));
    };
    U.sort((a, b) => ang(a) - ang(b));
    out.push({ n, p: U });
  }
  return out;
}
function centroid(P) {
  const c = [0, 0, 0];
  for (const p of P) {
    c[0] += p[0];
    c[1] += p[1];
    c[2] += p[2];
  }
  return c.map((x) => x / P.length);
}
function randDir(R) {
  const y = R() * 2 - 1,
    a = R() * TAU,
    r = Math.sqrt(1 - y * y);
  return [r * Math.cos(a), y, r * Math.sin(a)];
}
const ellR = (n, ax) => Math.sqrt((n[0] * ax[0]) ** 2 + (n[1] * ax[1]) ** 2 + (n[2] * ax[2]) ** 2);

const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const key3 = (p) => Math.round(p[0] * 2000) + ',' + Math.round(p[1] * 2000) + ',' + Math.round(p[2] * 2000);

function emitPoly(faces, { bevel = 0, soft = 0.3, warp = null } = {}) {
  const pos = [],
    nor = [],
    att = [],
    idx = [];
  const smooth = new Map(),
    mapc = new Map();
  const W = (p) => {
    if (!warp) return p;
    const k = key3(p);
    let q = mapc.get(k);
    if (!q) mapc.set(k, (q = warp(p)));
    return q;
  };
  const F = faces.map((f) => {
    const P = f.p.map(W);
    let n = [0, 0, 0];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const area = Math.hypot(...n) * 0.5;
    n = warp ? norm(n) : f.n;
    return { src: f.p, P, n, area, c: centroid(P) };
  });
  for (const f of F)
    f.src.forEach((p) => {
      const k = key3(p);
      const s = smooth.get(k) || [0, 0, 0];
      smooth.set(k, vadd(s, vmul(f.n, f.area)));
    });
  const sm = (p) => norm(smooth.get(key3(p)));
  const vert = (p, n, wear, cav = 1) => {
    pos.push(p[0], p[1], p[2]);
    const m = norm(n);
    nor.push(m[0], m[1], m[2]);
    att.push(wear, cav, 0, 0);
    return pos.length / 3 - 1;
  };
  const edges = new Map(),
    corners = new Map();
  for (const f of F) {
    const k = f.P.length;
    if (bevel <= 0) {
      const b = pos.length / 3;
      for (let i = 0; i < k; i++) vert(f.P[i], vadd(vmul(f.n, 1 - soft), vmul(sm(f.src[i]), soft)), 0.6);
      for (let i = 1; i < k - 1; i++) idx.push(b, b + i, b + i + 1);
      continue;
    }
    const fr = Math.sqrt(f.area / Math.PI),
      inset = Math.min(0.45, bevel / Math.max(fr, 1e-3));
    const Q = f.P.map((p) => vadd(p, vmul(vsub(f.c, p), inset)));
    const b = pos.length / 3;
    for (let i = 0; i < k; i++) vert(Q[i], vadd(vmul(f.n, 1 - soft * 0.4), vmul(sm(f.src[i]), soft * 0.4)), 0.1);
    for (let i = 1; i < k - 1; i++) idx.push(b, b + i, b + i + 1);
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k,
        ka = key3(f.src[i]),
        kb = key3(f.src[j]);
      const o = edges.get(kb + '|' + ka);
      if (o) {
        const ns = sm(f.src[i]),
          nt = sm(f.src[j]);
        const a0 = vert(Q[i], vadd(f.n, ns), 1),
          a1 = vert(o.q1, vadd(o.n, ns), 1),
          b1 = vert(o.q0, vadd(o.n, nt), 1),
          b0 = vert(Q[j], vadd(f.n, nt), 1);
        idx.push(b0, a0, a1, b0, a1, b1);
        edges.delete(kb + '|' + ka);
      } else edges.set(ka + '|' + kb, { q0: Q[i], q1: Q[j], n: f.n });
      let cl = corners.get(ka);
      if (!cl) corners.set(ka, (cl = { p: [], n: sm(f.src[i]) }));
      cl.p.push(Q[i]);
    }
  }
  for (const c of corners.values()) {
    if (c.p.length < 3) continue;
    const m = centroid(c.p),
      [u, v] = basis(c.n),
      ang = (p) => {
        const r = vsub(p, m);
        return Math.atan2(dot(r, v), dot(r, u));
      };
    c.p.sort((a, b) => ang(a) - ang(b));
    const b = pos.length / 3;
    for (const p of c.p) vert(p, c.n, 1);
    for (let i = 1; i < c.p.length - 1; i++) idx.push(b, b + i, b + i + 1);
  }
  return { pos, nor, att, idx };
}

function icoSphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(norm);
  let T = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const par = V.map(() => null),
    levels = [{ T, nv: V.length }];
  for (let l = 0; l < level; l++) {
    const mid = new Map(),
      N = [];
    const m = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let i = mid.get(k);
      if (i === undefined) {
        i = V.length;
        V.push(norm(vadd(V[a], V[b])));
        par.push([a, b]);
        mid.set(k, i);
      }
      return i;
    };
    for (const [a, b, c] of T) {
      const ab = m(a, b),
        bc = m(b, c),
        ca = m(c, a);
      N.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    T = N;
    levels.push({ T, nv: V.length });
  }
  return { V, par, levels };
}

function nestedChain(ico, shape, top, bottom, crease, dists) {
  const S = ico.V.map(shape),
    P = S.map((s) => s.p);
  const built = [];
  for (let l = bottom; l <= top; l++) {
    const { T, nv } = ico.levels[l],
      fn = T.map(([a, b, c]) => cross(vsub(P[b], P[a]), vsub(P[c], P[a])));
    const adj = Array.from({ length: nv }, () => []),
      acc = Array.from({ length: nv }, () => [0, 0, 0]);
    T.forEach((t, i) =>
      t.forEach((v) => {
        adj[v].push(i);
        acc[v][0] += fn[i][0];
        acc[v][1] += fn[i][1];
        acc[v][2] += fn[i][2];
      }),
    );
    const fu = fn.map(norm);
    built[l] = { T, nv, fn, fu, adj, acc: acc.map(norm) };
  }
  const out = [];
  for (let l = top; l >= bottom; l--) {
    const L = built[l],
      C = l > bottom ? built[l - 1] : null,
      pos = [],
      nor = [],
      att = [],
      mp = [],
      mn = [],
      idx = [];
    const cache = new Map();
    const coarseAt = (v, dir) => {
      const pv = v < C.nv ? [v] : ico.par[v];
      let p = [0, 0, 0],
        n = [0, 0, 0];
      for (const q of pv) {
        p = vadd(p, vmul(P[q], 1 / pv.length));
        let s = [0, 0, 0];
        for (const i of C.adj[q]) if (dot(C.fu[i], dir) > crease * 0.8) s = vadd(s, C.fn[i]);
        if (s[0] === 0 && s[1] === 0 && s[2] === 0) s = C.acc[q];
        n = vadd(n, norm(s));
      }
      return { p, n: norm(n) };
    };
    L.T.forEach((t, i) => {
      for (const v of t) {
        let s = [0, 0, 0],
          all = 0,
          tot = 0,
          ring = 0;
        for (const j of L.adj[v]) {
          tot++;
          if (dot(L.fu[j], L.fu[i]) > crease) {
            s = vadd(s, L.fn[j]);
            all++;
          }
        }
        const n = norm(s);
        let prev = cache.get(v);
        if (prev && all === tot) {
          idx.push(prev);
          continue;
        }
        for (const j of L.adj[v]) {
          const [a, b, c] = L.T[j];
          const d = vsub(
            [(P[a][0] + P[b][0] + P[c][0]) / 3, (P[a][1] + P[b][1] + P[c][1]) / 3, (P[a][2] + P[b][2] + P[c][2]) / 3],
            P[v],
          );
          ring += dot(d, L.acc[v]) / (Math.hypot(...d) || 1);
        }
        ring /= tot || 1;
        const id = pos.length / 3;
        idx.push(id);
        if (all === tot) cache.set(v, id);
        pos.push(...P[v]);
        nor.push(...n);
        att.push(clamp(0.35 - ring * 3 + (1 - all / tot) * 0.4), clamp(0.95 - ring * 2.2, 0.45, 1), S[v].a || 0, 0);
        if (C) {
          const c = coarseAt(v, n);
          mp.push(...c.p);
          mn.push(...c.n);
        }
      }
    });
    const g = pack({ pos, nor, att, idx });
    if (C) {
      g.morphP = Float32Array.from(mp);
      g.morphN = Float32Array.from(mn);
    }
    out.push(g);
  }
  const mesh = { ...out[0], autoLod: false };
  if (out.length > 1) {
    mesh.lods = out.slice(1);
    mesh.lodDist = dists;
  }
  return mesh;
}
const pack = (g) => ({
  positions: Float32Array.from(g.pos),
  normals: Float32Array.from(g.nor),
  attrs: Float32Array.from(g.att),
  indices: Uint32Array.from(g.idx),
});

function blockPlanes(R, ax, count, depth) {
  const planes = [];
  const dom = [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  let poly = boxPoly(3);
  for (const d of dom) {
    const n = norm(vadd(d, vmul(randDir(R), d[1] < 0 ? 0.25 : 0.6)));
    planes.push([n, ellR(n, ax) * (0.8 + R() * 0.3)]);
  }
  for (let i = 0; i < count; i++) {
    const n = randDir(R);
    if (n[1] < -0.5) n[1] = -n[1] * 0.6;
    const nn = norm(n);
    planes.push([nn, ellR(nn, ax) * (1.12 - depth * R())]);
  }
  for (const [n, d] of planes) poly = clipPoly(poly, n, d);
  return poly;
}
function chip(R, poly, count, amt) {
  for (let i = 0; i < count; i++) {
    const f = poly[(R() * poly.length) | 0],
      p = f.p[(R() * f.p.length) | 0];
    const n = norm(vadd(norm(p), vmul(randDir(R), 0.35)));
    let m = -9;
    for (const g of poly) for (const q of g.p) m = Math.max(m, dot(q, n));
    const next = clipPoly(poly, n, m - amt * (0.5 + R()));
    if (next.length > 3) poly = next;
  }
  return poly;
}

function seat(meshes, sinkFrac) {
  const P = meshes[0].positions;
  let lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (let i = 0; i < P.length; i++) {
    const a = i % 3;
    lo[a] = Math.min(lo[a], P[i]);
    hi[a] = Math.max(hi[a], P[i]);
  }
  const cx = (lo[0] + hi[0]) / 2,
    cz = (lo[2] + hi[2]) / 2,
    s = (2 / Math.max(hi[0] - lo[0], hi[2] - lo[2])) * 1.08,
    y0 = lo[1] + (hi[1] - lo[1]) * sinkFrac;
  return {
    fx: (A) => {
      for (let i = 0; i < A.length; i += 3) {
        A[i] = (A[i] - cx) * s;
        A[i + 1] = (A[i + 1] - y0) * s;
        A[i + 2] = (A[i + 2] - cz) * s;
      }
    },
  };
}
function finish(mesh, sinkFrac) {
  const { fx } = seat([mesh], sinkFrac);
  for (const l of [mesh, ...(mesh.lods || [])]) {
    fx(l.positions);
    if (l.morphP) fx(l.morphP);
  }
  let top = 0,
    bot = 0,
    rad = 0;
  const P = mesh.positions;
  for (let i = 0; i < P.length; i += 3) {
    top = Math.max(top, P[i + 1]);
    bot = Math.min(bot, P[i + 1]);
    rad = Math.max(rad, Math.hypot(P[i], P[i + 2]));
  }
  mesh.top = top;
  mesh.bot = bot;
  mesh.rad = rad;
  return mesh;
}

function lumpField(R, ax, pieces) {
  const parts = [],
    norm4 = (n, d) => [n[0], n[1], n[2], d];
  for (let i = 0; i <= pieces; i++) {
    const s = i ? 0.5 + R() * 0.3 : 0.9,
      A = [ax[0] * s * (0.8 + R() * 0.5), ax[1] * s * (1 + R() * 0.6), ax[2] * s * (0.8 + R() * 0.5)];
    const a = (i / pieces) * TAU + R(),
      o = i ? [Math.cos(a) * ax[0] * 0.58, (R() - 0.2) * ax[1] * 0.8, Math.sin(a) * ax[2] * 0.58] : [0, 0, 0],
      P = [];
    for (const d of [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const n = norm(vadd(d, vmul(randDir(R), 0.8)));
      P.push(norm4(n, ellR(n, A) * 0.95 + dot(n, o)));
    }
    for (let k = 0; k < 6; k++) {
      const n = randDir(R);
      P.push(norm4(n, ellR(n, A) * (1.0 + R() * 0.25) + dot(n, o)));
    }
    parts.push(P);
  }
  return (d) => {
    let best = 0;
    for (const P of parts) {
      let t0 = 0,
        t1 = 4;
      for (const [x, y, z, w] of P) {
        const c = d[0] * x + d[1] * y + d[2] * z;
        if (c > 1e-4) t1 = Math.min(t1, w / c);
        else if (c < -1e-4) t0 = Math.max(t0, w / c);
        else if (w < 0) t1 = -1;
      }
      if (t1 > t0 && t1 > best) best = t1;
    }
    return best;
  };
}
function n3(p, o) {
  return noise(p[0] + p[1] * 0.71 + o, p[2] - p[1] * 0.83 - o * 0.37);
}

function plug(mesh, depth = 0.2) {
  const f = (A) => {
    for (let i = 1; i < A.length; i += 3)
      if (A[i] < 0.2) {
        const w = sstep(-0.2, 0.5, -A[i]);
        A[i - 1] *= 1 + 0.15 * w;
        A[i + 1] *= 1 + 0.15 * w;
        if (A[i] < -0.05) A[i] -= depth * sstep(0.05, 0.45, -A[i]);
      }
  };
  for (const l of [mesh, ...(mesh.lods || [])]) {
    f(l.positions);
    if (l.morphP) f(l.morphP);
  }
  for (const l of [mesh, ...(mesh.lods || [])])
    for (let i = 0; i < l.positions.length / 3; i++)
      l.attrs[i * 4 + 3] = clamp(l.positions[i * 3 + 1] / Math.max(mesh.top, 0.1));
  mesh.bot -= depth;
  return mesh;
}

const lodAt = (px) => 1158 / px;

export function makeArchetypes(seed) {
  const R = rng(seed * 31 + 7),
    list = [],
    ico = icoSphere(3);
  const facet = (ax, cuts, depth, chips, kind, sink) => {
    const poly = blockPlanes(R, ax, cuts, depth);
    const lo = pack(emitPoly(poly, { soft: 0.2 })),
      hi = pack(emitPoly(chip(R, poly, chips, 0.12), { bevel: 0.05, soft: 0.06 }));
    for (const g of [lo, hi]) for (let i = 0; i < g.attrs.length; i += 4) g.attrs[i] = 0.25;
    const m = plug(finish({ ...hi, lods: [lo], lodDist: [lodAt(24)] }, sink));
    m.kind = kind;
    list.push(m);
  };
  for (const ax of [
    [1.0, 0.58, 0.8],
    [1.15, 0.42, 0.85],
    [0.95, 0.68, 0.85],
    [1.15, 0.55, 0.85],
    [1.05, 0.5, 0.95],
  ])
    facet(ax, 8, 0.5, 5, 0, 0.52);
  for (let i = 0; i < 3; i++) {
    const poly = blockPlanes(R, [1 + i * 0.12, 0.5 + i * 0.07, 0.8], 4, 0.45);
    const m = plug(finish({ ...pack(emitPoly(poly, { soft: 0.3 })), autoLod: false }, 0.45));
    m.kind = 2;
    list.push(m);
  }
  const cinder = (ax) => {
    const o = R() * 100,
      planes = [];
    for (let i = 0; i < 13; i++) {
      const n = randDir(R);
      planes.push([n, 1.08 + R() * 0.25]);
    }
    const shape = (d) => {
      let r = 1.3;
      for (const [n, dd] of planes) {
        const c = dot(d, n);
        if (c > 0.3) r = Math.min(r, dd / c);
      }
      const a = n3(vmul(d, 2.2), o),
        b = n3(vmul(d, 5.3), o + 9);
      r *= 1 + 0.16 * a + 0.08 * b;
      return { p: [d[0] * r * ax[0], d[1] * r * ax[1], d[2] * r * ax[2]], a: clamp(0.5 + a) };
    };
    const m = plug(finish(nestedChain(ico, shape, 2, 0, 0.6, [lodAt(36), lodAt(12)]), 0.45));
    m.kind = 1;
    list.push(m);
  };
  cinder([1, 0.68, 0.85]);
  cinder([1.15, 0.6, 0.8]);
  const clinker = (ax, pieces, amp, top) => {
    const o = R() * 100,
      field = lumpField(R, ax, pieces),
      mean = (ax[0] + ax[1] + ax[2]) / 3;
    const cells = Array.from({ length: 22 }, () => ({ d: randDir(R), h: (R() - 0.5) * amp }));
    const shape = (d) => {
      let c1 = -2,
        c2 = -2,
        h = 0;
      for (const c of cells) {
        const q = dot(d, c.d);
        if (q > c1) {
          c2 = c1;
          c1 = q;
          h = c.h;
        } else if (q > c2) c2 = q;
      }
      const ridge = 1 - Math.min(1, Math.abs(n3(vmul(d, 2.6), o)) * 3);
      const k =
        1 +
        h +
        amp * 0.5 * (ridge - 0.5) +
        amp * 0.35 * n3(vmul(d, 6), o + 5) -
        amp * 0.5 * (1 - sstep(0, 0.04, c1 - c2));
      const r = Math.max(field(d), mean * 0.5) * clamp(k, 0.8, 1.2);
      return { p: vmul(d, r), a: clamp(0.5 + (k - 1) * 3) };
    };
    const ds = top === 3 ? [lodAt(70), lodAt(30), lodAt(11)] : [lodAt(30), lodAt(11)];
    const m = plug(finish(nestedChain(ico, shape, top, 0, 0.8, ds), 0.38));
    m.kind = 4;
    list.push(m);
  };
  clinker([1.15, 0.65, 0.9], 4, 0.13, 3);
  clinker([1.35, 0.55, 0.9], 5, 0.16, 3);
  clinker([1.0, 0.75, 0.9], 3, 0.18, 3);
  facet([1.3, 0.45, 0.95], 9, 0.5, 7, 4, 0.45);
  facet([1.0, 0.65, 0.9], 10, 0.55, 7, 4, 0.45);
  return list;
}

function filmCams(E, step = 0.5) {
  const F = E.film,
    D = E.duration || 30,
    shots = F?.shots?.length ? F.shots : [{ start: 0, end: D }],
    out = [];
  if (!F?.camera) return out;
  shots.forEach((s, si) => {
    const len = s.end - s.start,
      k = Math.max(2, Math.ceil(len / step));
    for (let i = 0; i <= k; i++) {
      const t = s.start + 0.02 + ((len - 0.04) * i) / k,
        c = F.camera(t);
      if (!c?.position || !c.target) continue;
      const prev = out[out.length - 1],
        f = norm(vsub(c.target, c.position)),
        ty = Math.tan(((c.fovY || 45) * Math.PI) / 360);
      if (
        prev &&
        prev.si === si &&
        i < k &&
        Math.hypot(...vsub(prev.e, c.position)) < 1.5 &&
        dot(prev.f, f) > 0.9998 &&
        Math.abs(prev.ty - ty) < 0.002
      )
        continue;
      const focus = c.focusDistance || s.focusDistance || s.focus || Math.hypot(...vsub(c.target, c.position)),
        stop = c.fStop ?? s.fStop ?? 0,
        ap = c.aperture ?? s.aperture ?? 0,
        foc = 0.012 / ty;
      const blur =
        stop > 0
          ? ((0.5 * (foc / stop) * foc) / Math.max(focus - foc, 0.1) / 0.024) * 1080
          : ap > 0
            ? (ap * 1080) / 90
            : 0;
      out.push({ ...camBasis(c.position, f, c.up || [0, 1, 0], ty), t, si, focus, blur });
    }
  });
  return out;
}
function camBasis(e, f, up, ty) {
  let r = cross(f, up);
  if (Math.hypot(...r) < 1e-4) r = [1, 0, 0];
  r = norm(r);
  return { e: [e[0], e[1], e[2]], f, r, u: cross(r, f), ty, tx: (ty * 16) / 9, px: (2 * ty) / 1080 };
}

function attend(c, d) {
  if (!c.focus) return 1;
  const blur = c.blur > 0.8 ? (c.blur * Math.abs(d - c.focus)) / d : 0;
  return Math.max(1, blur / 1.2);
}

function sees(c, x, y, z, margin = 1.15, raw = false) {
  const dx = x - c.e[0],
    dy = y - c.e[1],
    dz = z - c.e[2],
    w = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
  if (w < 0.5) return Infinity;
  if (Math.abs(dx * c.r[0] + dy * c.r[1] + dz * c.r[2]) > w * c.tx * margin + 2) return Infinity;
  if (Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > w * c.ty * margin + 2) return Infinity;
  const d = Math.hypot(dx, dy, dz);
  return raw ? d * c.px : d * c.px * attend(c, d);
}
class Cover {
  constructor(cell) {
    this.cell = cell;
    this.m = new Map();
  }
  key(i, j) {
    return (i + 32768) * 65536 + (j + 32768);
  }
  mark(x, z, fp, w = 1) {
    const i = Math.floor(x / this.cell),
      j = Math.floor(z / this.cell),
      k = this.key(i, j),
      c = this.m.get(k);
    if (!c) this.m.set(k, { i, j, fp, w });
    else {
      if (fp < c.fp) c.fp = fp;
      if (w > c.w) c.w = w;
    }
  }
  get(i, j) {
    return this.m.get(this.key(i, j));
  }
  at(x, z) {
    return this.get(Math.floor(x / this.cell), Math.floor(z / this.cell));
  }
  dilate(n, grow = 1.15) {
    for (let s = 0; s < n; s++) {
      const add = [];
      for (const c of this.m.values())
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          if (!this.get(c.i + a, c.j + b)) add.push([c.i + a, c.j + b, c.fp * grow, c.w * 0.7]);
      for (const [i, j, fp, w] of add) this.mark((i + 0.5) * this.cell, (j + 0.5) * this.cell, fp, w);
    }
    return this;
  }
}

function survey(W, cams, maxFp, NX = 40, NY = 24) {
  const hits = [],
    H = W.height,
    lim = (W.extent || 7168) / 2;
  for (const c of cams) {
    const maxT = Math.min(1500, maxFp / c.px),
      sx = (2 * 1.12) / NX;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const a = (((i + 0.5) / NX) * 2 - 1) * 1.1 * c.tx,
          b = (((j + 0.5) / NY) * 2 - 1) * 1.1 * c.ty;
        const d = norm([
          c.f[0] + c.r[0] * a + c.u[0] * b,
          c.f[1] + c.r[1] * a + c.u[1] * b,
          c.f[2] + c.r[2] * a + c.u[2] * b,
        ]);
        let t = 1,
          prev = 1,
          hit = false;
        for (let s = 0; s < 160 && t < maxT; s++) {
          const h = c.e[1] + d[1] * t - H(c.e[0] + d[0] * t, c.e[2] + d[2] * t);
          if (h < 0) {
            hit = true;
            break;
          }
          if (d[1] > 0.15 && h > 80) break;
          prev = t;
          t += Math.max(0.25 + t * 0.012, h * 0.6);
        }
        if (!hit) continue;
        let lo = prev,
          hi = t;
        for (let s = 0; s < 6; s++) {
          const m = (lo + hi) / 2;
          if (c.e[1] + d[1] * m < H(c.e[0] + d[0] * m, c.e[2] + d[2] * m)) hi = m;
          else lo = m;
        }
        const x = c.e[0] + d[0] * hi,
          z = c.e[2] + d[2] * hi;
        if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
        const fpE = hi * c.px * attend(c, hi);
        if (fpE < maxFp) hits.push(x, H(x, z), z, fpE, hi * sx * c.tx);
      }
  }
  return hits;
}

function keepOut(E) {
  const W = E.W,
    F = E.film,
    zones = [];
  for (const P of [F?.perch, W.perch]) {
    if (!P?.position) continue;
    if (zones.some((z) => Math.hypot(z.x - P.position[0], z.z - P.position[2]) < 0.5)) continue;
    let r = Math.max(P.radius || 6, 4);
    for (const c of P.contacts || [])
      if (c.position) r = Math.max(r, Math.hypot(c.position[0] - P.position[0], c.position[2] - P.position[2]) + 1.0);
    zones.push({ x: P.position[0], z: P.position[2], y: P.position[1], r });
  }
  const segs = [];
  const main = zones[0];
  const fw = F?.perch?.forward || F?.perch?.heading || W.perch?.forward || W.perch?.heading;
  if (main && fw) {
    const l = Math.hypot(fw[0], fw[2]) || 1;
    segs.push([
      main.x,
      main.z,
      main.x - (fw[0] / l) * main.r * 2.4,
      main.z - (fw[2] / l) * main.r * 2.4,
      main.r * 0.45,
      main.y,
    ]);
  }
  if (F?.path && main) {
    let last = null;
    for (let t = 0; t <= (E.duration || 30); t += 0.25) {
      const q = F.path(t);
      if (!q?.position || !(q.grounded > 0.3)) {
        last = null;
        continue;
      }
      const p = q.position;
      if (!last) {
        last = p;
        if (Math.hypot(p[0] - main.x, p[2] - main.z) > main.r) segs.push([p[0], p[2], p[0], p[2], main.r * 0.8, p[1]]);
        continue;
      }
      if (Math.hypot(p[0] - last[0], p[2] - last[2]) > 1.5) {
        segs.push([last[0], last[2], p[0], p[2], main.r * 0.7, p[1]]);
        last = p;
      }
    }
  }
  let bed = null;
  const B = W.perchBed;
  if (B?.depth && B.center && B.n && B.size) {
    const n = 128,
      cs = B.size / n,
      D = new Float32Array(n * n).fill(1e3),
      cx = B.center[0],
      cz = B.center.length > 2 ? B.center[2] : B.center[1];
    let any = false;
    for (let j = 0; j < B.n; j++)
      for (let i = 0; i < B.n; i++)
        if (B.depth[j * B.n + i] > 0.08) {
          D[(((j * n) / B.n) | 0) * n + (((i * n) / B.n) | 0)] = 0;
          any = true;
        }
    if (any) {
      const g = 1.414 * cs;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          let v = D[k];
          if (i > 0) v = Math.min(v, D[k - 1] + cs);
          if (j > 0) {
            v = Math.min(v, D[k - n] + cs);
            if (i > 0) v = Math.min(v, D[k - n - 1] + g);
            if (i < n - 1) v = Math.min(v, D[k - n + 1] + g);
          }
          D[k] = v;
        }
      for (let j = n - 1; j >= 0; j--)
        for (let i = n - 1; i >= 0; i--) {
          const k = j * n + i;
          let v = D[k];
          if (i < n - 1) v = Math.min(v, D[k + 1] + cs);
          if (j < n - 1) {
            v = Math.min(v, D[k + n] + cs);
            if (i < n - 1) v = Math.min(v, D[k + n + 1] + g);
            if (i > 0) v = Math.min(v, D[k + n - 1] + g);
          }
          D[k] = v;
        }
      bed = (x, z) => {
        const u = (x - cx + B.size / 2) / cs,
          v = (z - cz + B.size / 2) / cs,
          i = clamp(u | 0, 0, n - 1),
          j = clamp(v | 0, 0, n - 1);
        const o = Math.hypot(Math.max(0, -u, u - n), Math.max(0, -v, v - n)) * cs;
        return D[j * n + i] + o - cs;
      };
    }
  }
  const obstacles = new Map(),
    OC = 8,
    ok = (i, j) => (i + 32768) * 65536 + j + 32768;
  const addOb = (p, r) => {
    if (!p || !(r > 0)) return;
    for (let j = Math.floor((p[2] - r) / OC); j <= Math.floor((p[2] + r) / OC); j++)
      for (let i = Math.floor((p[0] - r) / OC); i <= Math.floor((p[0] + r) / OC); i++) {
        const k = ok(i, j);
        let a = obstacles.get(k);
        if (!a) obstacles.set(k, (a = []));
        a.push([p[0], p[2], r]);
      }
  };
  for (const c of W.colliders || [])
    addOb(c.center, c.scale ? Math.max(c.scale[0], c.scale[2]) : (c.radius || 0) * 0.7);
  for (const c of W.looseStones || []) addOb(c.position, c.radius || 0);
  const eyes = [];
  if (main && F?.camera && F?.path)
    for (let t = 0; t <= (E.duration || 30); t += 0.75) {
      if (!(F.path(t)?.grounded > 0.3)) continue;
      const e = F.camera(t)?.position;
      if (e && Math.hypot(e[0] - main.x, e[2] - main.z) < 140) eyes.push(e);
    }
  return {
    zones,
    hides(x, z, top) {
      for (const e of eyes) {
        const ex = e[0] - main.x,
          ez = e[2] - main.z,
          L = Math.hypot(ex, ez),
          u = ((x - main.x) * ex + (z - main.z) * ez) / L,
          v = Math.abs((x - main.x) * ez - (z - main.z) * ex) / L;
        if (u > 0 && u < Math.min(L, 45) && v < 7 + u * 0.1 && top > main.y - 0.5 + (e[1] - main.y) * (u / L))
          return true;
      }
      return false;
    },
    clear(x, z, y) {
      let d = 1e3;
      for (const q of zones) if (y > q.y - 6) d = Math.min(d, Math.hypot(x - q.x, z - q.z) - q.r);
      for (const s of segs) {
        if (y < s[5] - 6) continue;
        const ex = s[2] - s[0],
          ez = s[3] - s[1],
          t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1));
        d = Math.min(d, Math.hypot(x - s[0] - ex * t, z - s[1] - ez * t) - s[4]);
      }
      if (bed) d = Math.min(d, bed(x, z) + 1.0);
      return d;
    },
    blocked(x, z, r) {
      const a = obstacles.get(ok(Math.floor(x / OC), Math.floor(z / OC)));
      if (a) for (const o of a) if (Math.hypot(o[0] - x, o[1] - z) < o[2] * 0.8 + r * 0.5) return true;
      return false;
    },
  };
}

class Instances {
  constructor(cap) {
    this.cap = cap;
    this.n = 0;
    this.M = new Float32Array(cap * 16);
    this.I = new Uint32Array(cap);
    this.A = new Float32Array(cap * 4);
    this.G = new Float32Array(cap * 8);
  }
  done() {
    const n = this.n;
    return {
      instances: this.M.slice(0, n * 16),
      meshIndex: this.I.slice(0, n),
      instanceAttrs: this.A.slice(0, n * 4),
      ground: this.G.slice(0, n * 8),
      n,
    };
  }
}

const RING = Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * TAU), Math.sin((i / 6) * TAU)]);

function place(S, env, mi, x, z, r, R, o) {
  if (S.n >= S.cap) return false;
  if (env.W.basaltOwns && env.W.basaltOwns(x, z) > 0.15) return false;
  const { H, K, meshes } = env,
    m = meshes[mi],
    h0 = H(x, z);
  const cl = K.clear(x, z, h0);
  if (cl < r * 1.0) return false;
  if (K.blocked(x, z, r)) return false;
  const e = Math.max(r * 0.8, 0.25);
  let sx = 0,
    sz = 0,
    sum = 0;
  const hs = env.hs;
  for (let i = 0; i < 6; i++) {
    const h = H(x + RING[i][0] * e, z + RING[i][1] * e) - h0;
    hs[i] = h;
    sx += h * RING[i][0];
    sz += h * RING[i][1];
    sum += h;
  }
  const gx = sx / (3 * e),
    gz = sz / (3 * e);
  const slope = Math.hypot(gx, gz);
  if (slope > (o.maxSlope || 0.85)) return false;
  let dev = Math.abs(sum / 6);
  for (let i = 0; i < 6; i++) dev = Math.max(dev, Math.abs(hs[i] - (gx * RING[i][0] + gz * RING[i][1]) * e));
  if (dev > Math.max(r * 0.75, 0.15)) return false;
  const gn = norm([-gx, 1, -gz]);
  const tilt = o.tilt ?? 0.25,
    lean = o.lean ?? 0.85;
  const up = norm([
    gn[0] * lean + (R() - 0.5) * tilt * 2,
    1 - lean + gn[1] * lean,
    gn[2] * lean + (R() - 0.5) * tilt * 2,
  ]);
  const yaw = o.yaw ?? R() * TAU;
  let X = [Math.cos(yaw), 0, Math.sin(yaw)];
  const Z = norm(cross(X, up));
  X = cross(up, Z);
  const ax = Math.min(cl * 0.999, r * (0.85 + R() * 0.3)),
    az = Math.min(cl * 0.999, r * (0.8 + R() * 0.35)),
    ay = r * (o.sy ?? 0.75 + R() * 0.4);
  let drop = 0;
  const exposed = m.top * ay;
  for (let i = 0; i < 6; i++) {
    const c = RING[i][0] * 0.7,
      s = RING[i][1] * 0.7;
    const px = X[0] * c * ax + Z[0] * s * az,
      py = X[1] * c * ax + Z[1] * s * az,
      pz = X[2] * c * ax + Z[2] * s * az;
    const gap = h0 + py - H(x + px, z + pz);
    if (gap > drop) drop = gap;
  }
  drop = drop + (o.extraSink || 0) + exposed * (o.sink ?? 0.1 + R() * 0.25);
  if (drop > exposed * (o.bury ?? 0.85)) return false;
  if (exposed - drop > 0.25 && K.hides(x, z, h0 - drop + exposed)) return false;
  const k = S.n++,
    M = S.M,
    q = k * 16;
  M[q] = X[0] * ax;
  M[q + 1] = X[1] * ax;
  M[q + 2] = X[2] * ax;
  M[q + 3] = 0;
  M[q + 4] = up[0] * ay;
  M[q + 5] = up[1] * ay;
  M[q + 6] = up[2] * ay;
  M[q + 7] = 0;
  M[q + 8] = Z[0] * az;
  M[q + 9] = Z[1] * az;
  M[q + 10] = Z[2] * az;
  M[q + 11] = 0;
  M[q + 12] = x;
  M[q + 13] = h0 - drop;
  M[q + 14] = z;
  M[q + 15] = 1;
  S.I[k] = mi;
  S.A[k * 4] = R() * 0.999;
  S.A[k * 4 + 1] = o.kind ?? m.kind;
  S.A[k * 4 + 2] = Math.max(exposed - drop, exposed * 0.25);
  S.A[k * 4 + 3] = drop - sum / 6;
  const G = S.G,
    g = k * 8;
  G[g] = x;
  G[g + 1] = h0;
  G[g + 2] = z;
  G[g + 3] = r;
  G[g + 4] = gn[0];
  G[g + 5] = gn[2];
  G[g + 6] = o.pri ?? 0.5;
  G[g + 7] = o.outcrop || 0;
  return true;
}

function ground(W, x, z) {
  const s = (k) => W.sample(k, x, z) || 0;
  const age = s('age'),
    scoria = s('scoria'),
    old = s('oldFlow'),
    debris = s('debris'),
    ash = s('ash'),
    snow = s('snow');
  const ld = W.sample('lavaDist', x, z);
  const hasGrain = !!W.layers?.grain,
    grain = hasGrain ? s('grain') : 0.5;
  const young = old * (1 - sstep(0.3, 0.7, age)) + (1 - sstep(4, 25, ld));
  return {
    age,
    scoria,
    debris,
    ash,
    snow,
    ld,
    grain,
    cav: s('cavity'),
    fracture: s('fracture'),
    sed: s('sediment'),
    young: clamp(young),
  };
}

const pareto = (u, r0, r1, a = 2.2) => {
  const c = 1 - Math.pow(r0 / r1, a);
  return r0 / Math.pow(1 - u * c, 1 / a);
};
const gauss = (R) => (R() + R() + R() - 1.5) * 2;

const clearAt = (env, x, z) => env.K.clear(x, z, env.H(x, z)) * 0.98;

function buildGravel(env, cov, seed, budget) {
  const { W } = env,
    H = W.height,
    T = W.terrainHeight || W.height,
    S = new Instances(budget),
    byKind = env.byKind;
  const C = cov.cell,
    ph = (seed % 97) * 1.7;
  const classes = [0.4, 0.2, 0.1, 0.05, 0.025].map((r, i) => {
    const sp = r * 19;
    return { r, sp, i, step: Math.max(C, Math.round((sp * 2.5) / C) * C) };
  });
  const band = (r, fp) => {
    const px = r / fp;
    return sstep(3.4, 4.6, px) * (1 - 0.5 * sstep(8.5, 11, px) - 0.5 * sstep(13, 20, px));
  };
  const cells = [...cov.m.values()].sort((a, b) => a.fp - b.fp || a.i - b.i || a.j - b.j);
  const pick = (kind, R, r, fp) => {
    const L = kind === 0 && r / fp < 9 ? byKind[2] : byKind[kind];
    return L[(R() * L.length) | 0];
  };
  for (const K of classes) {
    const per = Math.round(K.step / C),
      seen = new Set();
    for (const c of cells) {
      if (K.r / c.fp < 3.4) break;
      const ci = Math.floor(c.i / per),
        cj = Math.floor(c.j / per),
        ck = cov.key(ci, cj);
      if (seen.has(ck)) continue;
      seen.add(ck);
      const R = rng(hash2(ci, cj, seed + K.i * 101) || 1);
      const tries = Math.max(1, Math.round((K.step / K.sp) ** 2));
      const x0 = ci * K.step,
        z0 = cj * K.step,
        g = ground(W, x0 + K.step / 2, z0 + K.step / 2);
      if (g.snow > 0.55 || g.ld < 0.5) continue;
      const pCl = g.young * 0.9,
        pSc = Math.max(g.scoria, g.age < 0.7 ? 0.15 : 0.08) * (1 - pCl * 0.7);
      const base = clamp(
        0.5 +
          0.6 * g.debris +
          0.35 * g.young +
          0.3 * g.scoria +
          0.3 * g.grain +
          0.2 * g.fracture -
          0.4 * sstep(0.4, 0.8, g.ash) -
          0.3 * g.sed -
          0.15 * g.cav,
        0.45,
        1.1,
      );
      for (let t = 0; t < tries; t++) {
        const x = x0 + R() * K.step,
          z = z0 + R() * K.step,
          cc = cov.at(x, z);
        const u0 = R(),
          u1 = R();
        if (!cc) continue;
        const fp = cc.fp,
          wB = band(K.r, fp) * cc.w * env.density * [0.35, 0.6, 0.8, 1, 1][K.i];
        if (u0 > wB * 2) continue;
        const h = H(x, z),
          clear = env.K.clear(x, z, h);
        if (clear < 0.05) continue;
        const Z0 = env.K.zones[0],
          hot = Z0 ? 1 - sstep(Z0.r * 3, Z0.r * 6, Math.hypot(x - Z0.x, z - Z0.z)) : 0;
        const out = h - T(x, z) > 0.25,
          lim = mix(0.85, 1.05, hot);
        const e = Math.max(1.2, K.r * 8);
        const a = H(x + e, z),
          b = H(x - e, z),
          d = H(x, z + e),
          f = H(x, z - e);
        const hollow = clamp(((a + b + d + f) / 4 - h) / (e * 0.25), -1, 1);
        const gx = (a - b) / (2 * e),
          gz = (d - f) / (2 * e),
          sl = Math.hypot(gx, gz);
        if (sl > lim) continue;
        const e2 = e * 2.2,
          rise =
            Math.max(H(x + e2, z), H(x - e2, z), H(x, z + e2), H(x, z - e2)) - h - (Math.max(a, b, d, f) - h) * 2.2;
        const shed = sstep(0.05, 0.5, rise / e2) * (1 - sstep(0.3, 0.6, sl));
        const sc = Math.max(5, K.r * 70);
        const patch =
          noise(x / sc + ph, z / sc - ph) * 1.8 +
          noise(x / 37 - ph, z / 37 + ph) * 0.7 +
          0.6 * noise(x / (sc / 3.3), z / (sc / 3.3) + ph);
        const dens =
          base *
          wB *
          (sstep(-0.25, 0.25, patch + hollow * 0.4 + shed * 0.5 - hot * 0.05) * (1.1 - hot * 0.2)) *
          (1 - sstep(lim - 0.35, lim, sl));
        if (u0 > dens) continue;
        const kind = u1 < pCl ? 4 : u1 < pCl + pSc ? 1 : 0;
        const sort = 1 - sstep(0.25, 0.8, sl);
        const rmax = Math.min(
          mix(0.9, 1.3, hot),
          K.r * (3.4 + 2.6 * g.grain + (kind === 4 ? 1 : 0) + hot * 1.2) * mix(0.65, 1.15, sort),
        );
        if (rmax < K.r * 1.5) continue;
        const big = pareto(R(), Math.min(K.r * mix(2.6, 1.6, hot), rmax * 0.9), rmax, mix(1.2, 2.0, hot));
        const rb = Math.min(big, 0.15 + clear * 0.45, clear * 0.98);
        if (rb < K.r * 1.1) continue;
        const ang = noise(x / 23 + ph, z / 23 + 7) * 8 + K.i;
        const o = {
          outcrop: out ? 1 : 0,
          kind,
          extraSink: out ? 0.01 : 0,
          tilt: kind === 4 ? 0.35 : 0.3,
          sink: 0.06 + R() * 0.2 + 0.2 * clamp(g.ash + g.sed * 0.5 + hollow * 0.3),
          maxSlope: mix(out ? 0.7 : 0.85, 1.1, hot),
          bury: mix(0.85, 0.95, hot),
          pri: R() * (1 - 0.7 * hot),
          yaw: ang + (R() - 0.5) * 1.5,
          sy: 0.8 + R() * 0.35,
        };
        place(S, env, pick(kind, R, rb, fp), x, z, rb, R, o);
        const nCh = 10 + ((R() * R() * 26 + 8 * sstep(0, 0.8, patch) + 6 * shed) | 0),
          spread = rb * (1.4 + R() * 1.8);
        const dl = sl || 1,
          wsl = sstep(0.2, 0.45, sl),
          el = 1.2 + R() * 1.3;
        const ex = wsl > 0.5 ? -gx / dl : Math.cos(ang),
          ez = wsl > 0.5 ? -gz / dl : Math.sin(ang),
          drift = -rb * 1.5 * wsl;
        const r0 = Math.max(K.r * 0.7, fp * 3.8);
        if (r0 >= rb) continue;
        for (let i = 0; i < nCh; i++) {
          const u = gauss(R) * spread * el,
            v = gauss(R) * spread * 0.55;
          const px = x + ex * (u + drift) - ez * v,
            pz = z + ez * (u + drift) + ex * v;
          const far = clamp(Math.hypot(u / el, v) / (spread * 1.5));
          const r = Math.min(
            pareto(R(), r0, Math.max(r0 * 1.3, mix(rb * 0.9, r0 * 1.5, far)), 1.7),
            clearAt(env, px, pz),
          );
          if (r < r0 * 0.9 || Math.hypot(px - x, pz - z) < (rb + r) * 0.6) continue;
          const k2 = R() < 0.88 ? kind : 0;
          o.kind = k2;
          o.yaw = ang + (R() - 0.5) * 2.6;
          o.sink = 0.1 + R() * 0.25 + 0.2 * (1 - r / rb) + 0.1 * g.ash;
          o.sy = 0.7 + R() * 0.4;
          place(S, env, pick(k2, R, r, fp), px, pz, r, R, o);
        }
        if (S.n >= S.cap) return S.done();
      }
    }
  }
  return S.done();
}

function buildDeposits(env, cov, seed, budget, cams) {
  const S = new Instances(budget),
    { H, W, byKind } = env,
    q = env.K.zones[0];
  if (!q || budget < 1) return S.done();
  const near = [],
    shots = new Map();
  for (const c of cams)
    if (sees(c, q.x, q.y, q.z, 1.4, true) < 0.045) {
      if (!shots.has(c.si)) shots.set(c.si, []);
      shots.get(c.si).push(c);
    }
  for (const L of shots.values()) near.push(L[L.length >> 1]);
  const visible = (c, x, y, z) => {
    const D = vsub(c.e, [x, y + 0.4, z]),
      l = Math.hypot(...D);
    for (let t = 1.5; t < Math.min(l, 60); t *= 1.35)
      if (H(x + (D[0] * t) / l, z + (D[2] * t) / l) > y + 0.4 + (D[1] * t) / l) return false;
    return true;
  };
  const grad = (x, z, e) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const R0 = rng(seed * 7 + 101),
    Rm = q.r * 4.5,
    ph = (seed % 50) * 3.1,
    cand = [];
  for (let i = 0; i < 3600; i++) {
    const a = R0() * TAU,
      d = Rm * Math.sqrt(R0()),
      u = R0(),
      run = 0.8 + R0() * R0() * 6,
      jit = (R0() - 0.5) * 0.6;
    let x = q.x + Math.cos(a) * d,
      z = q.z + Math.sin(a) * d;
    let [gx, gz] = grad(x, z, 1.2),
      sl = Math.hypot(gx, gz),
      steep = sl,
      h = H(x, z);
    const lodged = sl < 0.35;
    const hStart = h;
    let dx = -gx / (sl || 1),
      dz = -gz / (sl || 1),
      left = run;
    if (lodged) {
      [gx, gz] = grad(x, z, 3);
      const l = Math.hypot(gx, gz) || 1;
      dx = -gx / l;
      dz = -gz / l;
      steep = l;
    }
    for (let s = 0; s < (lodged ? 3 : 18) && left > 0; s++) {
      [gx, gz] = grad(x, z, 1.0);
      sl = Math.hypot(gx, gz);
      steep = Math.max(steep, sl);
      if (sl > 0.08) {
        const k = Math.min(1, sl * 1.5);
        let nx = mix(dx, -gx / sl - (gz / sl) * jit * 0.3, k),
          nz = mix(dz, -gz / sl + (gx / sl) * jit * 0.3, k);
        const l = Math.hypot(nx, nz) || 1;
        dx = nx / l;
        dz = nz / l;
      }
      const nh = H(x + dx * 0.4, z + dz * 0.4);
      if (nh > h + 0.25 || (lodged && nh < h - 0.2)) break;
      x += dx * 0.4;
      z += dz * 0.4;
      h = nh;
      left -= 0.4 * (1 - sstep(0.3, 0.65, sl));
    }
    const c = cov.at(x, z);
    if (!c || c.fp > 0.045 || (!lodged && hStart - h < 0.2)) continue;
    const cl = env.K.clear(x, z, h);
    if (cl < 0.3) continue;
    [gx, gz] = grad(x, z, 0.6);
    sl = Math.hypot(gx, gz);
    if (sl > 0.75) continue;
    const E2 = 1.8,
      hol = clamp(((H(x + E2, z) + H(x - E2, z) + H(x, z + E2) + H(x, z - E2)) / 4 - h) / 0.5, -1, 1);
    const shot = [];
    let fp = c.fp,
      seen = 0;
    near.forEach((k, j) => {
      const f = sees(k, x, h, z, 0.92, true);
      if (f < 0.05 && visible(k, x, h, z)) {
        shot.push(j);
        seen++;
        fp = seen === 1 ? f : Math.min(fp, f);
      }
    });
    const prov = noise(x / 7 + ph, z / 7 - ph) * 2.0;
    const s =
      u * 0.6 +
      prov +
      hol * 0.6 +
      (lodged ? sstep(0.1, 0.4, steep) * 0.5 : clamp((hStart - h) / 2) * 0.6 + sstep(0.6, 1.4, steep) * 0.4) -
      sl * 0.7 -
      (d / Rm) * 0.4 +
      noise(x / 4 - ph, z / 4) * 1.2;
    cand.push({ x, z, cl, sl, dx, dz, fp, s, fall: hStart - h, shot, lodged });
  }
  cand.sort((a, b) => b.s - a.s);
  const used = [],
    k1 = Math.max(0, env.density);
  const lists = near.map((_, j) => cand.filter((c) => c.shot.includes(j))),
    order = [];
  for (let i = 0, more = true; more; i++) {
    more = false;
    for (const L of lists)
      if (L[i]) {
        order.push(L[i]);
        more = true;
      }
  }
  const perShot = near.map(() => 0),
    share = Math.round(8 * k1),
    maxExtra = Math.round((near.length ? 10 : 20) * k1);
  let extra = 0;
  const taken = new Set();
  for (const c of order.concat(cand)) {
    if (S.n >= S.cap) break;
    if (taken.has(c)) continue;
    taken.add(c);
    const off = !c.shot.some((j) => perShot[j] < share);
    if (off && (c.shot.length || extra >= maxExtra)) continue;
    if (c.dx === 0 && c.dz === 0) c.dx = 1;
    if (used.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < o.gap)) continue;
    const R = rng(hash2(c.x * 100, c.z * 100, seed) || 1),
      r0 = Math.max(0.035, c.fp * 4),
      g = ground(W, c.x, c.z);
    if (g.snow > 0.55 || g.ld < 2) continue;
    const energy = (c.lodged ? 1 : clamp(0.8 + c.fall / 4, 0.8, 1.2)) * mix(1.1, 0.7, sstep(0.25, 0.7, c.sl));
    const lo = 0.22,
      lead = used.length % 3 === 0;
    const rb = Math.min(c.cl * 0.97, 1.4, (lead ? 0.9 + R() * 0.5 : pareto(R(), lo, 0.8, 2.2)) * energy);
    if (rb < r0 * 2.2) continue;
    const kind = R() < g.young * 0.9 ? 4 : R() < g.scoria * 0.6 ? 1 : 0;
    const pick = (r) => {
      const L = r / c.fp < 8 && kind !== 1 ? byKind[2] : byKind[kind];
      return L[(R() * L.length) | 0];
    };
    const across = Math.atan2(c.dx, -c.dz),
      soft = clamp(0.3 + g.ash * 0.6 + g.sed * 0.4);
    const o = { kind, tilt: 0.25, lean: 0.7, maxSlope: 1.0, bury: 0.7, pri: 0 };
    const put = (x, z, r, rel, held) => {
      o.yaw = across + (R() - 0.5) * 2.0;
      o.sy = (lead && rel === 1 ? 0.85 : 1.0) + R() * 0.35;
      o.sink =
        (lead && rel === 1 ? 0.25 : 0.05) +
        R() * 0.2 +
        0.2 * (1 - rel) * soft +
        (c.lodged ? 0.06 : 0) +
        0.06 * soft +
        held;
      return place(S, env, pick(r), x, z, r, R, o);
    };
    if (!put(c.x, c.z, rb, 1, 0)) continue;
    for (const j of c.shot) perShot[j]++;
    if (off) extra++;
    used.push({ x: c.x, z: c.z, gap: rb * 3 + 2.5 + R() * 4 });
    const comp = (R() * 3.2) | 0;
    for (let i = 0; i < comp; i++) {
      const r = rb * (0.45 + R() * 0.3),
        side = (R() < 0.5 ? -1 : 1) * (rb + r) * (0.8 + R() * 0.9),
        back = -rb * (0.2 + R() * 2.5);
      const x = c.x + c.dx * back - c.dz * side,
        z = c.z + c.dz * back + c.dx * side;
      if (clearAt(env, x, z) > r) put(x, z, r, r / rb, 0);
    }
    const size = R(),
      len = Math.min(rb, 0.8) * (3 + 6 * R()),
      n = 16 + ((size * size * 50 + 12 * clamp(c.fall / 2)) | 0),
      bend = (R() - 0.5) * 0.5;
    for (let i = 0; i < n; i++) {
      const t = R() ** 1.3 * 1.1 - 0.12,
        tt = clamp(t),
        back = -t * len;
      const v = gauss(R) * rb * (0.7 + 1.6 * tt) + bend * back * tt + gauss(R) * 0.05;
      const x = c.x + c.dx * back - c.dz * v,
        z = c.z + c.dz * back + c.dx * v;
      if (Math.hypot(back, v) < rb * 0.95) continue;
      const r = Math.min(
        pareto(R(), r0, Math.max(r0 * 1.3, Math.min(rb, 0.7) * mix(0.85, 0.35, tt)), 1.9),
        clearAt(env, x, z),
      );
      if (r >= r0 * 0.9) put(x, z, r, clamp(r / rb), 0.05);
    }
    for (let i = 0, m = 5 + ((R() * 8) | 0); i < m; i++) {
      const r = Math.max(r0, rb * (0.15 + R() * 0.25)),
        an = gauss(R) * 0.7,
        D = (rb + r) * (0.85 + R() * 0.4);
      const back = -Math.cos(an) * D,
        v = Math.sin(an) * D;
      put(c.x + c.dx * back - c.dz * v, c.z + c.dz * back + c.dx * v, r, 0.2, 0.05);
    }
  }
  return S.done();
}

function buildLevees(env, cov, seed, budget) {
  const { W } = env,
    H = W.height,
    T = W.terrainHeight || W.height,
    S = new Instances(budget),
    L = env.byKind[4];
  const C = cov.cell,
    ph = (seed % 89) * 2.3,
    D = (x, z) => W.sample('lavaDist', x, z);
  const cells = [...cov.m.values()]
    .filter((c) => {
      const d = D((c.i + 0.5) * C, (c.j + 0.5) * C);
      return d > -C && d < 14 + C;
    })
    .sort(
      (a, b) =>
        ((hash2(a.i, a.j, 5) & 0xffff) / 65536) * (a.fp + 0.1) -
          ((hash2(b.i, b.j, 5) & 0xffff) / 65536) * (b.fp + 0.1) ||
        a.i - b.i ||
        a.j - b.j,
    );
  const rOf = (c) => clamp(c.fp * 6.5, 0.3, 1.2),
    triesOf = (c) => ((C * C) / (rOf(c) ** 2 * 380)) * c.w * (c.fp < 0.3 ? 1 : 0.3);
  let total = 0;
  for (const c of cells) total += triesOf(c);
  const thin = Math.min(1.5, budget / Math.max(1, total * 1.6)) * (env.density || 1);
  for (const c of cells) {
    const R = rng(hash2(c.i, c.j, seed + 977) || 1),
      rmin = rOf(c),
      tries = Math.floor(triesOf(c) * thin + R());
    for (let t = 0; t < tries; t++) {
      let x = (c.i + R()) * C,
        z = (c.j + R()) * C;
      const d0 = D(x, z);
      const run = noise(x / 27 + ph, z / 27) + 0.45 * noise(x / 8 - ph, z / 8 + ph);
      if (R() > sstep(-0.3, 0.25, run) * 0.95 + 0.05) continue;
      const gx = D(x + 2, z) - D(x - 2, z),
        gz = D(x, z + 2) - D(x, z - 2),
        gl = Math.hypot(gx, gz);
      if (gl < 0.5) continue;
      const crest = 2.2 + rmin * 2 + 1.8 * noise(x / 40, z / 40 - ph) + Math.abs(gauss(R)) * 1.3;
      const mv = clamp(crest - d0, -C, C);
      x += (gx / gl) * mv;
      z += (gz / gl) * mv;
      const d = D(x, z);
      if (d < 1.5 || d > 12 || H(x, z) - T(x, z) > 0.5) continue;
      const fx = -gz / gl,
        fz = gx / gl;
      const rb =
        pareto(R(), rmin * 1.7, Math.max(rmin * 2.2, Math.min(2.6, 1.3 + rmin * 3)), 1.6) *
        (0.85 + 0.25 * sstep(-0.2, 0.5, run));
      const o = { kind: 4, tilt: 0.45, lean: 0.7, maxSlope: 1.2, sink: 0.1, sy: 1, pri: R() };
      const put = (px, pz, r) => {
        if (D(px, pz) < r * 0.9 + 1.0) return;
        o.yaw = Math.atan2(fz, fx) + (R() - 0.5) * 1.8;
        o.sy = 0.85 + R() * 0.35;
        o.sink = 0.05 + R() * 0.18;
        place(S, env, L[(R() * L.length) | 0], px, pz, r, R, o);
      };
      put(x, z, rb);
      const nCh = 8 + ((R() * 14) | 0),
        along = rb * (2.5 + R() * 2.5);
      for (let i = 0; i < nCh; i++) {
        const a = gauss(R) * along,
          b = gauss(R) * rb * 0.9,
          r = pareto(R(), rmin * 0.85, Math.max(rmin, rb * (1 - 0.5 * clamp(Math.abs(a) / (along * 2)))));
        if (Math.hypot(a, b) < (rb + r) * 0.6) continue;
        put(x + fx * a - fz * b, z + fz * a + fx * b, r);
      }
      if (S.n >= S.cap) return S.done();
    }
  }
  return S.done();
}

function govern(sets, cams, limit) {
  const keep = sets.map((S) => new Uint8Array(S.n).fill(1));
  const items = [];
  sets.forEach((S, si) => {
    for (let i = 0; i < S.n; i++) {
      const g = i * 8;
      items.push({
        si,
        i,
        x: S.ground[g],
        y: S.ground[g + 1],
        z: S.ground[g + 2],
        r: S.ground[g + 3],
        pri: S.ground[g + 6] * 0.999,
      });
    }
  });
  const stride = Math.max(1, Math.ceil(cams.length / 24)),
    views = cams.filter((c, i) => i % stride === 0 || cams[i - 1]?.si !== c.si);
  const cost = (it, v) => {
    const fp = sees(v, it.x, it.y, it.z, 1.05, true);
    if (fp === Infinity) return 0;
    const px = it.r / fp;
    return px < 2.5 ? 0 : 2.2 * px * px + 40;
  };
  const load = views.map((v) => {
    const L = [];
    let sum = 0;
    for (const it of items) {
      const c = cost(it, v);
      if (c) {
        L.push([it, c]);
        sum += c;
      }
    }
    return { v, L, sum };
  });
  let worst = 0;
  for (const q of load.sort((a, b) => b.sum - a.sum)) {
    let sum = 0;
    for (const [it, c] of q.L) if (keep[it.si][it.i]) sum += c;
    if (sum > limit) {
      const v = q.v;
      for (const e of q.L)
        e.push(e[0].pri + 0.5 * (1 - 1 / attend(v, Math.hypot(e[0].x - v.e[0], e[0].y - v.e[1], e[0].z - v.e[2]))));
      q.L.sort((a, b) => b[2] - a[2] || a[1] - b[1] || a[0].i - b[0].i);
      for (const [it, c] of q.L) {
        if (sum <= limit) break;
        if (keep[it.si][it.i]) {
          keep[it.si][it.i] = 0;
          sum -= c;
        }
      }
    }
    worst = Math.max(worst, sum);
  }
  return { keep, worst };
}

function clastWGSL() {
  return /* wgsl */ `
fn meshSurface(i: MeshFrag) -> SurfaceOut {
  let rnd = i.inst.x; let code = u32(i.inst.y + 0.5); let lev = (code >> 20u) != 0u;
  let lift = (f32((code >> 10u) & 1023u) / 1023.0) * 2.5 - 0.5;
  let thick = max((f32(code & 1023u) / 1023.0) * 1.5, 0.08);
  let id = select(${ID_CLAST}.0, ${ID_LEVEE}.0, lev);
  let gn = vec3f(i.inst.z, sqrt(max(1.0 - dot(i.inst.zw, i.inst.zw), 0.02)), i.inst.w);
  let rad = max(i.scale, 1e-3);
  let px = rad / max(i.fp, 1e-5);
  let near = smoothstep(4.0, 28.0, px);

  var s = worldPoint(i.p, i.n, i.fp, vec4f(0.3 + 0.4 * i.attrs.x * near, 0, rnd, 0.0));
  s.id = id; s.kind = SURFACE_ROCK; s.occ = 1.0;
  var m = evalMaterial(s);
  let rel = m.n - i.n;

  let above = (dot(i.p - i.origin, gn) / rad - lift * gn.y) / min(thick, 0.7);
  let foot = smoothstep(-0.02, 0.5, above);
  let con = mix(0.45, 1.0, smoothstep(3.0, 12.0, px));
  let varK = (rnd - 0.45) * 0.32 * mix(0.5, 1.0, near);
  let hue = fract(rnd * 7.31) - 0.5;
  m.albedo = m.albedo * (1.0 + varK) * vec3f(1.0 + hue * 0.06, 1.0, 1.0 - hue * 0.06) * mix(1.0, mix(0.6, 1.2, foot), con);

  let al = mix(0.55, 0.15, near);
  let base = normalize(mix(i.n, gn, al));
  var n = normalize(base + rel * mix(0.7, 1.1, near));
  let nv = dot(n, s.v); if (nv < 0.05) { n = normalize(n + s.v * (0.05 - nv)); }
  m.n = n; s.n = normalize(mix(i.n, gn, al * 0.9));
  let cav = mix(1.0, i.attrs.y, near * 0.6);
  m.occ = m.occ * mix(1.0, mix(0.35, 1.0, foot), con) * cav;
  s.occ = 1.0;
  m.rough = max(m.rough, 0.8); m.spec = min(m.spec, 0.03); m.emission = vec3f(0); m.ext = vec4f(0);
  m.indirect = 1.0; m.ao = 1.0; m.sunOcc = max(m.sunOcc, 0.7) * mix(1.0, mix(0.55, 1.0, foot), con);
  s.kind = SURFACE_GROUND; s.fp = i.fp;
  return shadeSurface(s, m, i.motion);
}`;
}

const noop = (why) => ({ update() {}, dispose() {}, stats: { enabled: false, reason: why, instances: 0 } });

export async function addScatter(E, opts = {}) {
  if (!E?.perf?.features?.lod || !E.perf.addMeshes) return noop('perf has no LOD mesh support');
  const W = E.W;
  if (!W?.height || !W.sample) return noop('no world');
  if (opts.gravel === false) return noop('disabled');
  const t0 = now(),
    seed = (opts.seed ?? E.seed ?? 1) >>> 0 || 1,
    stats = { enabled: true, instances: 0, clasts: 0, levee: 0 };
  const cams = filmCams(E, 0.75),
    batches = [],
    density = opts.density ?? 1;
  {
    const meshes = await worldTake('scatterArch:' + seed, () => makeArchetypes(seed)),
      byKind = { 0: [], 1: [], 2: [], 4: [] };
    meshes.forEach((m, i) => byKind[m.kind].push(i));
    stats.meshMs = Math.round(now() - t0);
    const K = keepOut(E),
      env = { W, H: W.height, K, meshes, byKind, hs: new Float64Array(6), density };
    const t1 = now();
    const hits = survey(W, cams, 0.3);
    const near = new Cover(2),
      far = new Cover(8);
    for (let i = 0; i < hits.length; i += 5) {
      const x = hits[i],
        z = hits[i + 2],
        fp = hits[i + 3],
        sp = hits[i + 4];
      if (fp < 0.09) {
        const k = Math.min(3, Math.floor((sp * 0.5) / 2));
        for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) near.mark(x + a * 2, z + b * 2, fp);
      }
      const k = Math.min(4, Math.floor((sp * 0.6) / 8) + (sp > 8 ? 1 : 0));
      for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) far.mark(x + a * 8, z + b * 8, fp);
    }
    for (const q of K.zones.slice(0, 1)) {
      const c0 = near.at(q.x, q.z),
        fp0 = Math.max(0.014, c0 ? c0.fp : 0.03),
        Rm = q.r * 7;
      for (let a = -Rm; a <= Rm; a += 2)
        for (let b = -Rm; b <= Rm; b += 2) {
          const d = Math.hypot(a, b);
          if (d < Rm) near.mark(q.x + a, q.z + b, fp0 + d * 0.0006, 1 - sstep(Rm * 0.6, Rm, d) * 0.8);
        }
    }
    near.dilate(2);
    if (E.film?.path)
      for (let t = 0; t <= (E.duration || 30); t += 1) {
        const p = E.film.path(t)?.position;
        if (!p) continue;
        const agl = p[1] - W.height(p[0], p[2]);
        if (agl > 250) continue;
        for (let a = -120; a <= 120; a += 8)
          for (let b = -120; b <= 120; b += 8)
            if (a * a + b * b < 14400 && !far.at(p[0] + a, p[2] + b)) far.mark(p[0] + a, p[2] + b, 0.16, 0.5);
      }
    far.dilate(1);
    stats.surveyMs = Math.round(now() - t1);
    stats.cameras = cams.length;
    const t2 = now();
    const A = buildGravel(env, near, seed, opts.maxClasts || Math.round(20000 * Math.max(1, density))),
      Rim = buildDeposits(
        env,
        near,
        seed,
        Math.min(opts.maxClasts || 2600, Math.round(2600 * Math.max(0, density))),
        cams,
      );
    const Bv = buildLevees(env, far, seed, opts.maxLevee || Math.round(7000 * Math.max(1, density)));
    const gv = govern([A, Bv, Rim], cams, opts.viewBudget || 1.3e6),
      cnt = gv.keep.map((k) => k.reduce((a, b) => a + b, 0));
    stats.placeMs = Math.round(now() - t2);
    stats.clasts = cnt[0] + cnt[2];
    stats.deposits = cnt[2];
    stats.levee = cnt[1];
    stats.instances = cnt[0] + cnt[1] + cnt[2];
    stats.archetypes = meshes.length;
    stats.thinned = A.n + Bv.n + Rim.n - stats.instances;
    stats.viewLoad = Math.round(gv.worst);
    stats.shading = 'evalMaterial';
    const n = stats.instances;
    if (n) {
      const M = new Float32Array(n * 16),
        I = new Uint32Array(n),
        IA = new Float32Array(n * 4);
      let o = 0,
        tris = 0;
      for (const [S, flag, K1] of [
        [A, 0, gv.keep[0]],
        [Rim, 0, gv.keep[2]],
        [Bv, 1, gv.keep[1]],
      ]) {
        for (let i = 0; i < S.n; i++) {
          if (!K1[i]) continue;
          M.set(S.instances.subarray(i * 16, i * 16 + 16), o * 16);
          I[o] = S.meshIndex[i];
          IA[o * 4] = S.instanceAttrs[i * 4];
          const len3 = (a) => Math.hypot(M[o * 16 + a], M[o * 16 + a + 1], M[o * 16 + a + 2]),
            sc = Math.max(len3(0), len3(4), len3(8)),
            q10 = (v) => Math.round(clamp(v) * 1023);
          IA[o * 4 + 1] =
            (flag ? 1048576 : 0) +
            q10((S.instanceAttrs[i * 4 + 3] / sc + 0.5) / 2.5) * 1024 +
            q10(S.instanceAttrs[i * 4 + 2] / sc / 1.5);
          IA[o * 4 + 2] = S.ground[i * 8 + 4];
          IA[o * 4 + 3] = S.ground[i * 8 + 5];
          tris += meshes[S.meshIndex[i]].indices.length / 3;
          o++;
        }
      }
      stats.trianglesFullDetail = tris;
      batches.push(
        await E.perf.addMeshes({
          name: 'scatter',
          id: ID_CLAST,
          meshes,
          instances: M,
          meshIndex: I,
          instanceAttrs: IA,
          attrMask: [0, 0, 0, 0],
          castShadow: false,
          cull: 'back',
          minPixels: 3.4,
          order: 1,
          wgsl: clastWGSL(),
        }),
      );
    }
  }
  let disposed = false;
  stats.loadMs = Math.round(now() - t0);
  return {
    stats,
    batches,
    update() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const b of batches) b.enabled = false;
    },
  };
}
