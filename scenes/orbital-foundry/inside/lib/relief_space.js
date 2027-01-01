//
import { compileWorld, mmul } from './planworld.js';
import { m4inv } from './api.js';

//
function inside(d, x, y, z, pad = 0) {
  if (pad < 0 && d.thin) pad = 0;
  switch (d.type) {
    case 'box':
      return Math.abs(x) < d.h[0] + pad && Math.abs(y) < d.h[1] + pad && Math.abs(z) < d.h[2] + pad;
    case 'frustum': {
      if (Math.abs(y) > d.h[1] + pad) return false;
      const t = (y / d.h[1] + 1) / 2;
      const a = d.h[0] * (1 + (d.tx - 1) * t),
        b = d.h[2] * (1 + (d.tz - 1) * t);
      return (
        Math.abs(x) < a + pad &&
        Math.abs(z) < b + pad &&
        Math.abs(x) / a + Math.abs(z) / b < 2 - d.cut + pad / Math.min(a, b)
      );
    }
    case 'cyl': {
      if (Math.abs(y) > d.L / 2 + pad) return false;
      const r = d.r0 + (d.r1 - d.r0) * (y / d.L + 0.5) + pad;
      const w = z / d.kz;
      return x * x + w * w < r * r;
    }
    case 'ball': {
      const a = x / (d.h[0] + pad),
        b = y / (d.h[1] + pad),
        c = z / (d.h[2] + pad);
      return a * a + b * b + c * c < 1;
    }
    case 'torus': {
      if (d.arc < 359 && (Math.atan2(z, x) + 2 * Math.PI) % (2 * Math.PI) > (d.arc * Math.PI) / 180) return false;
      const a = (Math.hypot(x, z) - d.R) / (d.tr + pad),
        b = y / (d.ty + pad);
      return a * a + b * b < 1;
    }
    case 'hull': {
      const S = d.S;
      if (x < S[0].x - pad || x > S[S.length - 1].x + pad) return false;
      const q = station(S, x),
        a = Math.abs(z - q.z) / (q.w + pad),
        b = Math.abs(y - q.y) / (q.h + pad);
      if (a > 1 || b > 1) return false;
      const e = d.e;
      return Math.pow(a, e) + Math.pow(b, e) < 1;
    }
  }
  return false;
}
export function station(S, x) {
  let lo = 0,
    hi = S.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m].x <= x) lo = m;
    else hi = m;
  }
  const A = S[lo],
    B = S[hi],
    t = Math.min(1, Math.max(0, (x - A.x) / Math.max(1e-6, B.x - A.x)));
  return { y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t, w: A.w + (B.w - A.w) * t, h: A.h + (B.h - A.h) * t };
}

//
export const family = (j) => (j.moving ? j.fam : 'static');

export class Space {
  constructor(jobs, cell = 96) {
    this.cell = cell;
    this.grid = new Map();
    this.big = [];
    this.stamp = 0;
    for (const j of jobs) {
      const m = j.M,
        S = j.T.S;
      j.ax = [
        m[0] / S[0],
        m[1] / S[0],
        m[2] / S[0],
        m[4] / S[1],
        m[5] / S[1],
        m[6] / S[1],
        m[8] / S[2],
        m[9] / S[2],
        m[10] / S[2],
        m[12],
        m[13],
        m[14],
      ];
      const c = toWorld(j, j.d.c || [0, 0, 0]),
        e = j.d.e3 || j.d.ext,
        A = j.ax;
      const r = [0, 1, 2].map((i) => Math.abs(A[i]) * e[0] + Math.abs(A[3 + i]) * e[1] + Math.abs(A[6 + i]) * e[2]);
      j.wc = c;
      j.lo = c.map((v, i) => v - r[i]);
      j.hi = c.map((v, i) => v + r[i]);
      j.marks = null;
      j.stamp = 0;
      const a = j.lo.map((v) => Math.floor(v / cell)),
        b = j.hi.map((v) => Math.floor(v / cell));
      if ((b[0] - a[0] + 1) * (b[1] - a[1] + 1) * (b[2] - a[2] + 1) > 400) {
        this.big.push(j);
        continue;
      }
      for (let x = a[0]; x <= b[0]; x++)
        for (let y = a[1]; y <= b[1]; y++)
          for (let z = a[2]; z <= b[2]; z++) {
            const k = key(x, y, z);
            let l = this.grid.get(k);
            if (!l) this.grid.set(k, (l = []));
            l.push(j);
          }
    }
  }
  near(j) {
    if (j.nb) return j.nb;
    const out = [],
      st = ++this.stamp,
      f = family(j),
      C = this.cell;
    const test = (o) => {
      if (o === j || o.stamp === st) return;
      o.stamp = st;
      if (family(o) !== f) return;
      for (let i = 0; i < 3; i++) if (o.lo[i] > j.hi[i] + 2 || o.hi[i] < j.lo[i] - 2) return;
      out.push(o);
    };
    for (const o of this.big) test(o);
    const a = j.lo.map((v) => Math.floor((v - 2) / C)),
      b = j.hi.map((v) => Math.floor((v + 2) / C));
    if ((b[0] - a[0] + 1) * (b[1] - a[1] + 1) * (b[2] - a[2] + 1) > 600) {
      for (const l of this.grid.values()) for (const o of l) test(o);
    } else
      for (let x = a[0]; x <= b[0]; x++)
        for (let y = a[1]; y <= b[1]; y++)
          for (let z = a[2]; z <= b[2]; z++) {
            const l = this.grid.get(key(x, y, z));
            if (l) for (const o of l) test(o);
          }
    return (j.nb = out);
  }
  //
  buried(j, p, minSize = 0, pad = -0.05) {
    const w = toWorld(j, p);
    for (const o of this.near(j)) {
      if (
        o.e[1] < minSize ||
        w[0] < o.lo[0] ||
        w[0] > o.hi[0] ||
        w[1] < o.lo[1] ||
        w[1] > o.hi[1] ||
        w[2] < o.lo[2] ||
        w[2] > o.hi[2]
      )
        continue;
      const q = toLocal(o, w);
      if (inside(o.d, q[0], q[1], q[2], o.e[0] < -pad * 2 ? -0.05 : pad)) return o;
    }
    return null;
  }
  //
  encloses(j) {
    const d = j.d,
      bigs = this.near(j).filter((o) => o.kept && !o.hollow && o.d.area > d.area);
    if (!bigs.length) return false;
    const inn = (p) => {
      const w = toWorld(j, p);
      return bigs.some((o) => {
        if (o.e[0] < 6) return false;
        const q = toLocal(o, w);
        return inside(o.d, q[0], q[1], q[2], -Math.max(1.5, o.e[0] * 0.06));
      });
    };
    const e = d.ext;
    for (const p of SAMPLES) {
      let [x, y, z] = p;
      if (d.type === 'cyl' && x && z) {
        x *= 0.71;
        z *= 0.71;
      } else if (d.type === 'ball' && +!!x + +!!y + +!!z > 1) continue;
      if (!inn([x * e[0], y * e[1], z * e[2]])) return false;
    }
    return true;
  }
  //
  mark(points) {
    for (const w of points) {
      const C = this.cell,
        l = this.grid.get(key(Math.floor(w[0] / C), Math.floor(w[1] / C), Math.floor(w[2] / C)));
      for (const list of [l || [], this.big])
        for (const o of list) {
          const p = 3;
          if (
            w[0] < o.lo[0] - p ||
            w[0] > o.hi[0] + p ||
            w[1] < o.lo[1] - p ||
            w[1] > o.hi[1] + p ||
            w[2] < o.lo[2] - p ||
            w[2] > o.hi[2] + p
          )
            continue;
          const q = toLocal(o, w);
          if (inside(o.d, q[0], q[1], q[2], p)) (o.marks ||= []).push(q);
        }
    }
  }
}
const SAMPLES = [];
for (const x of [-1, 0, 1])
  for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) SAMPLES.push([x, y, z]);
const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
export const toWorld = (j, p) => {
  const A = j.ax;
  return [
    A[0] * p[0] + A[3] * p[1] + A[6] * p[2] + A[9],
    A[1] * p[0] + A[4] * p[1] + A[7] * p[2] + A[10],
    A[2] * p[0] + A[5] * p[1] + A[8] * p[2] + A[11],
  ];
};
export const toLocal = (j, w) => {
  const A = j.ax,
    x = w[0] - A[9],
    y = w[1] - A[10],
    z = w[2] - A[11];
  return [A[0] * x + A[1] * y + A[2] * z, A[3] * x + A[4] * y + A[5] * z, A[6] * x + A[7] * y + A[8] * z];
};
export const contains = inside;

//
export function litPoints(plan, masses, isLit) {
  const pts = [],
    bySrc = new Map(),
    groups = new Map();
  for (const M of masses) {
    const n = M?.node;
    if (!n) continue;
    const m = M.matrix || n.m;
    if (!m) continue;
    bySrc.set(n.src, m);
    for (let a = n.parent; a?.rest || a?.m; a = a.parent) if (!groups.has(a.id)) groups.set(a.id, a.rest || a.m);
  }
  const list = (plan.masses || []).filter(isLit);
  if (!list.length) return pts;
  let W = null;
  const missing = list.filter((s) => !bySrc.has(s));
  if (missing.length) {
    const sh = plan.shots?.[0] || { id: '_' },
      ids = new Set((plan.groups || []).map((g) => g.id));
    const ms = missing.map((s) => ({
      ...s,
      id: undefined,
      shape: 'box',
      size: [0.1, 0.1, 0.1],
      bevel: 0,
      group: ids.has(s.group) ? s.group : undefined,
    }));
    const pose = {
      ...sh,
      effects: undefined,
      tracks: Object.fromEntries(Object.entries(sh.tracks || {}).filter(([k]) => ids.has(k))),
    };
    try {
      W = compileWorld({ ...plan, masses: ms, links: [], shots: [pose] });
      W.pose(pose, 0);
    } catch {
      W = null;
    }
  }
  const at = (m, s) => {
    let c = [0, 0, 0];
    if (s.sections?.length) {
      const a = s.sections[0],
        b = s.sections[s.sections.length - 1];
      c = [(a.x + b.x) / 2, ((a.y || 0) + (b.y || 0)) / 2, ((a.z || 0) + (b.z || 0)) / 2];
    }
    pts.push([0, 1, 2].map((i) => m[i] * c[0] + m[4 + i] * c[1] + m[8 + i] * c[2] + m[12 + i]));
  };
  for (const s of list) if (bySrc.has(s)) at(bySrc.get(s), s);
  if (W) {
    let i = 0;
    for (const n of W.nodes)
      if (n.kind === 'mass') {
        const s = missing[i++],
          g = groups.get(s.group);
        at(g ? mmul(Array.from(g), mmul(Array.from(m4inv(n.parent.m)), n.m)) : n.m, s);
      }
  }
  return pts;
}
