import { Plants } from '../../physics/plants.js';
import { Kinematic } from '../../physics/world.js';
import { bake, Clip } from '../../physics/timeline.js';
import { clamp, smooth } from '../../physics/util.js';
import { makeWorld } from './sim.js';
import { T0, HZ } from './retake.js';

const NN = 7,
  BIND_STRIDE = 4,
  ANCHOR = 0.22,
  MAX_STEMS = 36,
  MAX_RECORDS = 7000,
  BAKE = 30;
export const LODGE = { from: 0.15, full: 0.6, keep: 0.9, relax: 0.35, lie: 0.25 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hash = (i) => {
  let t = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  t ^= t >>> 13;
  t = Math.imul(t, 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};
function rot(v, c, d) {
  const k = 1 / (1 + d),
    w = cross(c, v),
    w2 = cross(c, w);
  return [w[0] + w2[0] * k, w[1] + w2[1] * k, w[2] + w2[2] * k];
}

const fin = (...v) => v.every(Number.isFinite);
const woodyKind = (k) => /forb|wood|shrub|bush|twig|birch|sapling|dead|brush/i.test(String(k ?? ''));

export function suppliedPlants(I, H) {
  const G = I.geometry || {},
    sites = Array.isArray(G.stemSites) ? G.stemSites : [],
    stems = Array.isArray(I.stems) ? I.stems : [];
  const used = new Set(),
    out = [];
  const stemOf = (s) => {
    if (!s) return null;
    const b = s.base || [s.x, s.y, s.z];
    if (!fin(b[0], b[2])) return null;
    return {
      ...s,
      base: [b[0], Number.isFinite(b[1]) ? b[1] : H(b[0], b[2]), b[2]],
      dir: s.dir && fin(s.dir[0], s.dir[1], s.dir[2]) ? Array.from(s.dir) : [0, 1, 0],
      length: s.length > 0 ? s.length : 0.3,
    };
  };
  const all = stems.map(stemOf);
  sites.forEach((q, i) => {
    const x = q?.x ?? q?.base?.[0],
      z = q?.z ?? q?.base?.[2];
    if (!fin(x, z)) return;
    const near = (s, r) => s && Math.hypot(s.base[0] - x, s.base[2] - z) < r;
    const own = [];
    let j = sites.length === all.length && near(all[i], 0.4) && !used.has(i) ? i : -1;
    if (j < 0) j = all.findIndex((s, k) => !used.has(k) && near(s, 0.15));
    if (j >= 0) {
      used.add(j);
      own.push({ ...all[j], src: j });
    }
    const hgt = q.hgt ?? q.height ?? q.h ?? own[0]?.length ?? 0.25;
    out.push({ ...q, i, x, z, hgt: clamp(+hgt || 0.25, 0.05, 2), kind: q.kind, own });
  });
  all.forEach((s, k) => {
    if (s && !used.has(k))
      out.push({
        i: sites.length + k,
        x: s.base[0],
        z: s.base[2],
        hgt: s.length,
        kind: s.kind ?? s.material,
        own: [{ ...s, src: k }],
        bare: !Array.isArray(G.stemSites),
      });
  });
  return out;
}

export function suppliedCapsules(I, bounds, pad = 0.6) {
  const L = I.geometry?.capsules;
  if (!Array.isArray(L)) return [];
  const [x0, z0, x1, z1] = bounds,
    out = [];
  for (const c of L) {
    const a = c?.a ?? c?.p0 ?? c?.from,
      b = c?.b ?? c?.p1 ?? c?.to ?? a;
    if (!a || !b) continue;
    const ra = c.ra ?? c.r ?? c.r0 ?? c.radius ?? 0.01,
      rb = c.rb ?? c.r1 ?? ra;
    if (!fin(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb)) continue;
    const r = Math.max(ra, rb) + pad;
    if (
      Math.max(a[0], b[0]) < x0 - r ||
      Math.min(a[0], b[0]) > x1 + r ||
      Math.max(a[2], b[2]) < z0 - r ||
      Math.min(a[2], b[2]) > z1 + r
    )
      continue;
    if (c.rigid === false || (c.rigid !== true && Math.max(ra, rb) < 0.006)) continue;
    out.push({
      name: c.name || 'geo' + out.length,
      kind: 'static',
      static: true,
      a: Array.from(a.slice(0, 3)),
      b: Array.from(b.slice(0, 3)),
      ra,
      rb,
    });
    if (out.length >= 200) break;
  }
  return out;
}

function swept(take, H, margin) {
  const K = take.spec.length,
    C = 0.06,
    cells = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let f = 0; f < take.n; f += 3)
    for (let k = 0; k < K; k++) {
      const s = take.spec[k],
        o = (f * K + k) * 6,
        A = take.cap,
        r = Math.max(s.ra, s.rb) + (s.coat || 0) + margin,
        L = Math.hypot(A[o + 3] - A[o], A[o + 4] - A[o + 1], A[o + 5] - A[o + 2]),
        m = Math.ceil(L / 0.04) || 1;
      for (let q = 0; q <= m; q++) {
        const u = q / m,
          x = A[o] + (A[o + 3] - A[o]) * u,
          y = A[o + 1] + (A[o + 4] - A[o + 1]) * u,
          z = A[o + 2] + (A[o + 5] - A[o + 2]) * u;
        x0 = Math.min(x0, x - r);
        x1 = Math.max(x1, x + r);
        z0 = Math.min(z0, z - r);
        z1 = Math.max(z1, z + r);
        for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++)
          for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
            const d = Math.hypot((i + 0.5) * C - x, (j + 0.5) * C - z);
            if (d > r + 0.04) continue;
            const kk = key(i, j),
              lo = y - Math.sqrt(Math.max(0, r * r - Math.min(d, r) ** 2)),
              hi = y + r;
            let c = cells.get(kk);
            if (!c) cells.set(kk, (c = { lo, hi, f0: f, f1: f }));
            else {
              c.lo = Math.min(c.lo, lo);
              c.hi = Math.max(c.hi, hi);
              c.f1 = f;
            }
          }
      }
    }
  return {
    inside: (x, z, p = 0) => x > x0 - p && x < x1 + p && z > z0 - p && z < z1 + p,
    hit(x, y, z) {
      const c = cells.get(key(Math.floor(x / C), Math.floor(z / C)));
      return c && y > c.lo && y < c.hi + 0.3 ? c : null;
    },
    col(x, z, hgt, r = 0.08) {
      let c = null;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const g = this.hit(x + a * r, H(x, z) + hgt, z + b * r);
          if (g) c = c ? { f0: Math.min(c.f0, g.f0), f1: Math.max(c.f1, g.f1) } : { f0: g.f0, f1: g.f1 };
        }
      return c;
    },
  };
}

const oldPrints = (events) =>
  (events || []).filter((e) => e.kind === 'paw' && e.t0 < 0).map((e) => [e.x, e.z, (e.radius || 0.035) + 0.04]);

function trimOld(p, prints) {
  if (!prints.length) return p;
  const parts = [],
    st = [];
  let n = 0;
  p.st.forEach((a, j) => {
    const b = j + 1 < p.st.length ? p.st[j + 1] : p.n,
      x = p.d[a * 16],
      z = p.d[a * 16 + 2];
    if (prints.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2])) return;
    st.push(n);
    parts.push(p.d.subarray(a * 16, b * 16));
    n += b - a;
  });
  if (n === p.n) return p;
  if (!n) return null;
  const d = new Float32Array(n * 16);
  let o = 0;
  for (const q of parts) {
    d.set(q, o);
    o += q.length;
  }
  return { ...p, d, n, st };
}

function roots(d, n, H) {
  const out = [0];
  for (let i = 1; i < n; i++) {
    const o = i * 16;
    if (d[o + 12] < 2 && d[o + 1] < H(d[o], d[o + 2]) + 0.01 && !same(pA(d, i), pB(d, i - 1))) out.push(i);
  }
  return out;
}

export function gatherPlants({
  g,
  supplied = [],
  grow = null,
  growSites = true,
  take,
  H,
  events,
  seed = 1,
  whole = false,
}) {
  const V = swept(take, H, 0.03),
    prints = oldPrints(events),
    found = new Map(),
    parts = [],
    cut = [];
  const D = g?.data,
    N = g?.count || 0;
  const live = supplied.map((s) => ({ s, c: V.inside(s.x, s.z, 0.1) ? V.col(s.x, s.z, s.hgt) : null }));
  const matched = new Set();
  let a = 0;
  for (let i = 1; i <= N; i++) {
    if (i < N && D[i * 16 + 14] === D[a * 16 + 14] && i - a < 4000) continue;
    const n = i - a,
      x = D[a * 16],
      z = D[a * 16 + 2];
    if (whole || (n < 4000 && V.inside(x, z, 0.8))) {
      let c = null,
        top = 0,
        wood = 0,
        rmax = 0;
      for (let k = a; k < i; k += 2) {
        const o = k * 16 + 4,
          h = V.hit(D[o], D[o + 1], D[o + 2]);
        if (h && (!c || h.f0 < c.f0 || h.f1 > c.f1))
          c = c ? { f0: Math.min(c.f0, h.f0), f1: Math.max(c.f1, h.f1) } : { f0: h.f0, f1: h.f1 };
      }
      const m = live.find((l) => !matched.has(l) && Math.hypot(l.s.x - x, l.s.z - z) < 0.12);
      if (m) matched.add(m);
      if (whole) c ||= { f0: 0, f1: take.n - 1 };
      if (c) {
        const g0 = H(x, z);
        for (let k = a; k < i; k++) {
          const o = k * 16;
          top = Math.max(top, D[o + 5] - g0);
          if (D[o + 12] === 1) wood++;
          rmax = Math.max(rmax, D[o + 3]);
        }
        if (whole || (top > 0.06 && top < 1.2 && rmax < 0.012 && D[a * 16 + 12] < 2))
          found.set(a, { a, n, c, m, kind: m?.s.kind ?? (wood > n / 2 ? 'forb' : 'grass'), x, z });
      }
    }
    a = i;
  }
  let recs = 0;
  const add = (p) => {
    recs += p.n;
    parts.push(p);
  };
  const order = [...found.values()];
  if (!whole) order.sort((p, q) => !!q.m - !!p.m || p.c.f0 - q.c.f0);
  for (const f of order) {
    if (!whole && (recs + f.n > MAX_RECORDS || parts.length >= 24)) continue;
    if (whole) {
      const d = D.slice(f.a * 16, (f.a + f.n) * 16),
        given = (g.strands || []).filter((q) => q >= f.a && q < f.a + f.n).map((q) => q - f.a);
      add({
        d,
        n: f.n,
        st: given[0] === 0 ? given : roots(d, f.n, H),
        x: f.x,
        z: f.z,
        kind: f.kind,
        c: f.c,
        site: f.m?.s,
      });
      continue;
    }
    cut.push([f.a, f.n]);
    const d = D.slice(f.a * 16, (f.a + f.n) * 16),
      p = trimOld({ d, n: f.n, st: roots(d, f.n, H), x: f.x, z: f.z, kind: f.kind, c: f.c, site: f.m?.s }, prints);
    if (p) add(p);
  }
  const want = live
    .filter(
      (l) =>
        l.c &&
        !matched.has(l) &&
        !l.s.bare &&
        growSites &&
        grow &&
        l.s.grow !== false &&
        !prints.some((q) => Math.hypot(q[0] - l.s.x, q[1] - l.s.z) < q[2] + 0.02),
    )
    .sort((p, q) => p.c.f0 - q.c.f0)
    .slice(0, 16);
  if (want.length) {
    const list = want.map(({ s }) => {
      const forb = woodyKind(s.kind) || woodyKind(s.own[0]?.material);
      return {
        ...s,
        kind: forb ? 'forb' : 'grass',
        type:
          typeof s.type === 'number'
            ? s.type
            : Number.isInteger(s.kind)
              ? s.kind % 4
              : 1 + Math.floor(hash(s.i * 13 + 5) * 3),
        hmax: s.hmax ?? s.hgt * 1.15,
        salt: s.i,
        hgt: Math.max(forb ? 0.2 : 0.08, s.hgt),
      };
    });
    const G = grow({ seed, height: H, list, max: 12000 });
    if (G?.count)
      G.ranges.forEach(([r0, n], k) => {
        if (!n || recs + n > MAX_RECORDS) return;
        const { s, c } = want[k],
          d = G.data.slice(r0 * 16, (r0 + n) * 16);
        let st = (G.strands || []).filter((q) => q >= r0 && q < r0 + n).map((q) => q - r0);
        if (!st.length || st[0] !== 0) st = roots(d, n, H);
        for (let o = 0; o < n * 16; o += 16) d[o + 14] = 50000 + k;
        const p = trimOld({ d, n, st, x: s.x, z: s.z, kind: list[k].kind, c, site: s }, prints);
        if (p) add(p);
      });
  }
  let rest = g;
  if (cut.length) {
    cut.sort((p, q) => p[0] - q[0]);
    const left = N - cut.reduce((s, c) => s + c[1], 0),
      out = new Float32Array(left * 16);
    let r = 0,
      w = 0;
    for (const [s, n] of [...cut, [N, 0]]) {
      out.set(D.subarray(r * 16, s * 16), w * 16);
      w += s - r;
      r = s + n;
    }
    rest = { ...g, data: out, count: left };
  }
  const idle = supplied.filter((s) => s.own.length && !parts.some((p) => p.site === s));
  const near = live.filter((l) => l.c && idle.includes(l.s)).slice(0, 24);
  if (!parts.length && !near.length) return { brush: null, rest };
  const total = parts.reduce((s, p) => s + p.n, 0),
    data = new Float32Array(total * 16),
    plants = [];
  let n = 0,
    budget = 0;
  const each = clamp(Math.floor(MAX_STEMS / Math.max(1, parts.length)), 2, 8);
  parts.forEach((p, id) => {
    const strands = p.st.map((s0, j) => strandOf(p.d, s0, j + 1 < p.st.length ? p.st[j + 1] : p.n, n, H));
    data.set(p.d, n * 16);
    const stems = fitStems(strands, Math.max(1, Math.min(strands.length, each)), H, budget, p);
    plants.push({
      id,
      c: p.c,
      base: [p.x, H(p.x, p.z), p.z],
      first: n,
      count: p.n,
      stems,
      strands,
      site: p.site,
      wood: /wood|shrub|bush|birch|sapling/i.test(String(p.kind)),
    });
    budget += stems.length;
    n += p.n;
  });
  const spans = [...parts, ...near].map((p) => p.c);
  return {
    rest,
    brush: {
      data,
      count: total,
      plants,
      loose: near.flatMap((l) => l.s.own),
      idle: idle.filter((s) => !near.some((l) => l.s === s)).flatMap((s) => s.own),
      f0: Math.min(...spans.map((c) => c.f0)),
      f1: Math.max(...spans.map((c) => c.f1)),
    },
  };
}

const pA = (d, i) => [d[i << 4], d[(i << 4) + 1], d[(i << 4) + 2]];
const pB = (d, i) => [d[(i << 4) + 4], d[(i << 4) + 5], d[(i << 4) + 6]];
const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;

function strandOf(d, a, b, base, H) {
  const pts = [pA(d, a)],
    arc = [0],
    main = new Map();
  let raft = false;
  const chains = [];
  let ch = null,
    tipAt = 1;
  let e0 = a;
  while (e0 + 1 < b && d[((e0 + 1) << 4) + 12] < 2 && same(pA(d, e0 + 1), pB(d, e0))) e0++;
  const tip0 = pB(d, e0);
  let reuse = 0;
  for (let i = e0 + 1; i < b; i++) if (same(pA(d, i), tip0)) reuse++;
  for (let i = a; i < b; i++) {
    const A = pA(d, i),
      B = pB(d, i),
      m = d[(i << 4) + 12],
      l = len(sub(B, A));
    if (m < 2 && same(A, pts[pts.length - 1]) && (i <= e0 || (reuse === 1 && (!raft || i === tipAt + 1)))) {
      if (i > e0) raft = true;
      tipAt = i;
      arc.push(arc[arc.length - 1] + l);
      pts.push(B);
      main.set(i, pts.length - 2);
      ch = null;
      continue;
    }
    if (ch && ch.mat === m && same(A, ch.pts[ch.pts.length - 1])) {
      ch.pts.push(B);
      ch.arc.push(ch.arc[ch.arc.length - 1] + l);
    } else {
      ch = { first: i, mat: m, pts: [A], arc: [0], on: 0 };
      chains.push(ch);
    }
  }
  const u = new Float32Array(2 * (b - a));
  for (const [i, j] of main) {
    u[2 * (i - a)] = arc[j];
    u[2 * (i - a) + 1] = arc[j + 1];
  }
  const done = [];
  for (const c of chains) {
    let best = nearest(pts, arc, c.pts[0]);
    for (const o of done) {
      const q = nearest(o.pts, o.arc, c.pts[0]);
      if (q.d + 0.001 < best.d) best = { d: q.d, s: o.on + o.k * q.s };
    }
    c.on = best.s;
    c.k = c.mat < 2 ? 0.5 : 0;
    for (let j = 0; j + 1 < c.pts.length; j++) {
      const r = 2 * (c.first + j - a);
      u[r] = c.on + c.k * c.arc[j];
      u[r + 1] = c.on + c.k * c.arc[j + 1];
    }
    done.push(c);
  }
  const r = pts[0];
  return {
    first: base + a,
    count: b - a,
    root: [r[0], H(r[0], r[2]), r[2]],
    pts,
    arc,
    L: arc[arc.length - 1],
    radius: d[(a << 4) + 3],
    rigid: d[(a << 4) + 12] === 1 || chains.some((c) => c.mat !== 2),
    u,
    stem: -1,
    scale: 1,
    gain: 1,
  };
}

function nearest(pts, arc, p) {
  let best = { d: Infinity, s: 0 };
  for (let j = 0; j + 1 < pts.length; j++) {
    const e = sub(pts[j + 1], pts[j]),
      w = sub(p, pts[j]),
      t = clamp(dot(e, w) / (dot(e, e) || 1e-12), 0, 1);
    const q = [w[0] - e[0] * t, w[1] - e[1] * t, w[2] - e[2] * t],
      dd = len(q);
    if (dd < best.d - 1e-7) best = { d: dd, s: arc[j] + t * (arc[j + 1] - arc[j]) };
  }
  return best;
}
function along(st, s) {
  const { pts, arc } = st;
  let j = 0;
  while (j < pts.length - 2 && arc[j + 1] < s) j++;
  return mix(pts[j], pts[j + 1], clamp((s - arc[j]) / (arc[j + 1] - arc[j] || 1e-9), 0, 1));
}

function arcNodes(base, dir, L, ax, ang) {
  const n = NN - 1,
    h = L / n,
    out = [base.slice()];
  let d = dir.slice(),
    p = base.slice();
  for (let j = 0; j < n; j++) {
    if (ang > 0) {
      const q = dot(ax, d),
        a = [ax[0] - q * d[0], ax[1] - q * d[1], ax[2] - q * d[2]],
        l = len(a);
      if (l > 1e-15)
        d = unit(
          rotAxis(
            d,
            a.map((v) => v / l),
            (ang / n) * (j === 0 ? 0.5 : 1),
          ),
        );
    }
    p = [p[0] + d[0] * h, p[1] + d[1] * h, p[2] + d[2] * h];
    out.push(p);
  }
  return out;
}
function rotAxis(v, ax, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    w = cross(ax, v),
    k = dot(ax, v) * (1 - c);
  return [0, 1, 2].map((i) => v[i] * c + w[i] * s + ax[i] * k);
}

function fitStems(strands, m, H, stem0, site) {
  const key = strands.map((s) => [...along(s, s.L * 0.5), ...along(s, s.L * 0.9)]);
  const dist = (a, b) => {
    let q = 0;
    for (let i = 0; i < 6; i++) q += (a[i] - b[i]) ** 2;
    return q;
  };
  const top = (s) => Math.max(...s.pts.map((p) => p[1])) - s.root[1];
  let c0 = 0;
  strands.forEach((s, i) => {
    if (top(s) > top(strands[c0])) c0 = i;
  });
  let C = [key[c0].slice()];
  while (C.length < m) {
    let bi = 0,
      bd = -1;
    key.forEach((k, i) => {
      const q = Math.min(...C.map((c) => dist(c, k)));
      if (q > bd) {
        bd = q;
        bi = i;
      }
    });
    C.push(key[bi].slice());
  }
  const own = new Int32Array(strands.length);
  for (let it = 0; it < 8; it++) {
    key.forEach((k, i) => {
      let bd = Infinity;
      C.forEach((c, j) => {
        const q = dist(c, k);
        if (q < bd) {
          bd = q;
          own[i] = j;
        }
      });
    });
    C = C.map((c, j) => {
      const o = [0, 0, 0, 0, 0, 0];
      let w = 0;
      key.forEach((k, i) => {
        if (own[i] === j) {
          w++;
          for (let q = 0; q < 6; q++) o[q] += k[q];
        }
      });
      return w ? o.map((v) => v / w) : c;
    });
  }
  const groups = C.map((_, j) => strands.filter((_, i) => own[i] === j)).filter((g) => g.length);
  groups.sort((a, b) => a[0].first - b[0].first);
  return groups.map((g, j) => {
    let lead = g[0];
    for (const s of g) if (top(s) > top(lead)) lead = s;
    const base = [0, 0, 0];
    for (const s of g) {
      base[0] += s.root[0] / g.length;
      base[2] += s.root[2] / g.length;
    }
    base[0] = 0.5 * (base[0] + lead.root[0]);
    base[2] = 0.5 * (base[2] + lead.root[2]);
    base[1] = H(base[0], base[2]);
    const L = Math.max(0.06, lead.L * 0.94);
    const tgt = [];
    for (let q = 0; q < NN; q++) {
      const p = along(lead, 0.012 + ((lead.L - 0.012) * q) / (NN - 1));
      tgt.push([p[0], Math.max(0.008 * (q > 0), p[1] - H(p[0], p[2])), p[2]]);
    }
    for (let q = NN - 1; q >= 0; q--) {
      tgt[q][0] -= lead.root[0];
      tgt[q][2] -= lead.root[2];
    }
    tgt[0] = [0, 0, 0];
    const sc = L / Math.max(1e-3, lead.L - 0.012),
      T = tgt.map((p) => p.map((v) => v * sc));
    const d0 = unit(sub(T[2], T[0])),
      d1 = unit(sub(T[6], T[4]));
    let ax = cross(d0, d1);
    const al = len(ax);
    ax = al > 1e-4 ? ax.map((v) => v / al) : null;
    const total = ax ? Math.min(2.2, Math.acos(clamp(dot(d0, d1), -1, 1)) * 1.5) : 0;
    let best = null;
    for (const f of ax ? [0.4, 0.6, 0.8, 1, 1.2] : [0]) {
      const ang = Math.min(2.4, total * f),
        A = ang > 1e-4 ? ax : [1, 0, 0];
      let dir = ax ? rotAxis(d0, ax, -ang / 6) : d0,
        nodes,
        err = 0;
      for (let it = 0; it < 4; it++) {
        nodes = arcNodes([0, 0, 0], dir, L, A, ang);
        let a = [0, 0, 0],
          b = [0, 0, 0];
        for (let q = 1; q < NN; q++)
          for (let k = 0; k < 3; k++) {
            a[k] += nodes[q][k];
            b[k] += T[q][k];
          }
        a = unit(a);
        b = unit(b);
        const r = rot(dir, cross(a, b), Math.max(-0.5, dot(a, b)));
        dir = unit([dir[0] + r[0], dir[1] + r[1], dir[2] + r[2]]);
      }
      nodes = arcNodes([0, 0, 0], dir, L, A, ang);
      for (let q = 1; q < NN; q++) err += len(sub(nodes[q], T[q])) ** 2;
      if (!best || err < best.err - 1e-9) best = { err, dir, ang };
    }
    if (best.dir[1] < 0.25) {
      best.dir = unit([best.dir[0], 0.25 * Math.hypot(best.dir[0], best.dir[2]) * 1.04, best.dir[2]]);
    }
    let ang = best.ang,
      nodes = arcNodes(base, best.dir, L, ax || [1, 0, 0], ang);
    for (let k = 0; k < 6 && ang > 0.05 && nodes.slice(1).some((p) => p[1] < H(p[0], p[2]) + 0.006); k++) {
      ang *= 0.7;
      nodes = arcNodes(base, best.dir, L, ax, ang);
    }
    let curl = 0;
    if (ax && ang > 1e-4) {
      const q = dot(ax, best.dir),
        a = unit([ax[0] - q * best.dir[0], ax[1] - q * best.dir[1], ax[2] - q * best.dir[2]]);
      curl = a.map((v) => v * ang);
      nodes = arcNodes(base, best.dir, L, a, ang);
    } else nodes = arcNodes(base, best.dir, L, [1, 0, 0], 0);
    const woody = woodyKind(site.kind),
      stiff = g.some((s) => s.rigid);
    const r = clamp((woody ? 0.00095 : stiff ? 0.0008 : 0.00062) * (0.8 + L), 0.0005, 0.0013);
    const rest = new Float32Array(NN * 4);
    nodes.forEach((p, q) => rest.set([p[0], p[1], p[2], 0], 4 * q));
    for (const s of g) {
      s.stem = stem0 + j;
      s.scale = 1 / Math.max(s.L, 0.6 * L);
      s.gain = s === lead ? 1 : 0.86 + 0.14 * hash(s.first * 7 + 3);
    }
    return {
      index: stem0 + j,
      base,
      dir: best.dir,
      length: L,
      curl,
      radius: r,
      tipRadius: r * 0.45,
      dragArea: L * (0.0015 + 0.001 * Math.min(g.length, 5)),
      damping: 0.3,
      count: g.length,
      rest,
    };
  });
}

export function addBrush(plants, brush) {
  if (!(plants instanceof Plants) && plants && plants.add && !plants.addStem)
    plants = plants.add(new Plants(plants, { rate: 30, windEvery: 8, coat: 0.7 }));
  const first = plants.stems.length,
    node = plants.nNodes;
  for (const p of brush.plants)
    for (const s of p.stems)
      plants.addStem({
        base: s.base,
        dir: s.dir,
        length: s.length,
        radius: s.radius,
        tipRadius: s.tipRadius,
        material: 'grass',
        nodes: NN,
        curl: s.curl,
        dragArea: s.dragArea,
        damping: s.damping,
        setGain: 0.3,
        maxSet: 0.5,
        tag: 'brush',
      });
  const r = { first, count: plants.stems.length - first, node };
  r.rest = packNodes(plants.nodes, r);
  return r;
}

export function makeSkin(brush, meta = {}) {
  const M = meta || {},
    R = M.brush && M.brush.first !== undefined ? M.brush : M;
  const stems = brush.plants.flatMap((p) => p.stems),
    count = stems.length,
    off = M.stemOffset || 0;
  const rest = new Float32Array(count * NN * 4);
  stems.forEach((s, i) => rest.set(s.rest, i * NN * 4));
  const node = R.node ?? (R.first ?? 0) * NN;
  if (M.geometry && M.geometry.rest) packNodes(M.geometry.rest, { node, count }, rest, M.stride ?? 3);
  else if (R.rest && R.rest.length === rest.length) rest.set(R.rest);
  const bind = new Float32Array(brush.count * BIND_STRIDE);
  for (const p of brush.plants)
    for (const s of p.strands)
      for (let i = 0; i < s.count; i++) {
        const o = (s.first + i) * 4;
        bind[o] = s.stem + off;
        bind[o + 1] = clamp(s.u[2 * i] * s.scale, 0, 1);
        bind[o + 2] = clamp(s.u[2 * i + 1] * s.scale, 0, 1);
        bind[o + 3] = s.gain;
      }
  return { bind, stride: BIND_STRIDE, rest, count, nodes: NN, first: R.first ?? 0, node, stemOffset: off };
}

export function packNodes(src, { node = 0, count }, out = new Float32Array(count * NN * 4), stride = 3) {
  for (let i = 0; i < count * NN; i++) {
    const a = (node + i) * stride;
    out[4 * i] = src[a];
    out[4 * i + 1] = src[a + 1];
    out[4 * i + 2] = src[a + 2];
    out[4 * i + 3] = 0;
  }
  return out;
}

export function deformPoint(p, stem, u, cur, rest, gain = 1) {
  const b = Math.max(0, Math.floor(stem)) * NN,
    x = clamp(u, 0, 1) * (NN - 1),
    i = Math.min(Math.floor(x), NN - 2),
    f = x - i;
  const at = (A, j) => {
    const o = 4 * (b + clamp(j, 0, NN - 1));
    return [A[o], A[o + 1], A[o + 2]];
  };
  const tang = (A) => {
    const t0 = unit(sub(at(A, i + 1), at(A, i - 1))),
      t1 = unit(sub(at(A, i + 2), at(A, i)));
    return unit(mix(t0, t1, f));
  };
  const C = mix(at(cur, i), at(cur, i + 1), f),
    R = mix(at(rest, i), at(rest, i + 1), f),
    tr = tang(rest),
    tc = tang(cur);
  const r = rot(sub(p, R), cross(tr, tc), Math.max(dot(tr, tc), -0.9));
  const s = clamp(u / ANCHOR, 0, 1),
    w = s * s * (3 - 2 * s) * gain;
  return [p[0] + (C[0] - R[0] + r[0]) * w, p[1] + (C[1] - R[1] + r[1]) * w, p[2] + (C[2] - R[2] + r[2]) * w];
}

export function skinBrush(brush, skin, cur, out = brush.data.slice()) {
  const d = brush.data,
    B = skin.bind;
  for (let i = 0; i < brush.count; i++)
    for (let e = 0; e < 2; e++) {
      const o = (i << 4) + 4 * e,
        k = 4 * i;
      out.set(
        deformPoint([d[o], d[o + 1], d[o + 2]], B[k] - skin.stemOffset, B[k + 1 + e], cur, skin.rest, B[k + 3]),
        o,
      );
    }
}

const material = (m) => (m === 'grass' || m === 'birch' ? m : woodyKind(m) && !/forb/i.test(m) ? 'birch' : 'grass');

function trample(take, R, Q) {
  const K = take.spec.length,
    x = R[Q - 3] * 0.3 + R[0] * 0.7,
    z = R[Q - 1] * 0.3 + R[2] * 0.7,
    hgt = Math.max(0.03, R[Q - 2] - R[1]),
    s0 = 0.12;
  let best = null;
  for (let f = 6; f < take.n - 6; f += 3) {
    if (best && T0 + f / HZ > best.t0 + 1.2) break;
    if (Math.abs(take.com[3 * f] - x) > 0.9 || Math.abs(take.com[3 * f + 2] - z) > 0.9) continue;
    for (let k = 0; k < K; k++) {
      const s = take.spec[k];
      if (s.kind === 'tail' || s.kind === 'head' || s.kind === 'foot') continue;
      const A = take.cap,
        o = (f * K + k) * 6,
        ex = A[o + 3] - A[o],
        ez = A[o + 5] - A[o + 2],
        u = clamp(((x - A[o]) * ex + (z - A[o + 2]) * ez) / (ex * ex + ez * ez || 1e-9), 0, 1);
      const r = s.ra + (s.rb - s.ra) * u,
        d = Math.hypot(A[o] + ex * u - x, A[o + 2] + ez * u - z),
        low = A[o + 1] + (A[o + 4] - A[o + 1]) * u - r;
      const body = s.kind === 'body',
        reach = r + (s.coat || 0) + 0.06;
      if (d > reach || low > R[1] + Math.max(hgt, s0) * 0.95) continue;
      const lie = body ? clamp(((low - R[1]) / Math.max(hgt, 0.05)) * 0.45, LODGE.lie, 0.45) : LODGE.lie,
        w = 1 - 0.4 * smooth(0.6 * reach, reach, d);
      if (best && w * (1 - lie) <= best.q + 0.05) continue;
      let dx = take.com[3 * f + 18] - take.com[3 * f - 18],
        dz = take.com[3 * f + 20] - take.com[3 * f - 16];
      if (!body) {
        const q = o - 6 * K * 6;
        const mx = A[o] - A[q],
          mz = A[o + 2] - A[q + 2];
        if (Math.hypot(mx, mz) > 0.02) {
          dx = mx;
          dz = mz;
        }
      }
      let sx = x - (A[o] + ex * u),
        sz = z - (A[o + 2] + ez * u);
      const sl = Math.hypot(sx, sz) || 1,
        dl = Math.hypot(dx, dz) || 1;
      const j = (hash(f * 31 + Math.floor(x * 1000)) - 0.5) * 0.8,
        ca = Math.cos(j),
        sa = Math.sin(j),
        vx = dx / dl + (0.5 * sx) / sl,
        vz = dz / dl + (0.5 * sz) / sl;
      const v = unit([vx * ca - vz * sa, 0, vx * sa + vz * ca]);
      const t = T0 + f / HZ;
      best = { t, t0: best ? best.t0 : t, dir: v, lie, w, q: w * (1 - lie) };
    }
  }
  return best;
}
function layDown(C, W, frames, t0, first, count, L, m, keep, H) {
  const Q = count * 3,
    o0 = first * 3,
    seg = L / (count - 1),
    D = new Float32Array(Q);
  for (let k = 3; k < Q; k += 3) {
    const u = k / Q,
      y = clamp(m.lie * (1.6 - 1.3 * u), 0.05, 0.95),
      h = Math.sqrt(1 - y * y);
    D[k] = m.dir[0] * h * seg;
    D[k + 1] = y * seg;
    D[k + 2] = m.dir[2] * h * seg;
  }
  for (let f = 0; f < frames; f++) {
    const a = t0 + f / BAKE - m.t + 0.08;
    if (a <= 0) continue;
    const w = keep * m.w * smooth(0, 0.15, a) * (1 - 0.12 * smooth(0.5, 1.4, a)),
      o = f * W + o0;
    let px = C[o],
      py = C[o + 1],
      pz = C[o + 2];
    for (let k = 3; k < Q; k += 3) {
      const cx = C[o + k],
        cy = C[o + k + 1],
        cz = C[o + k + 2];
      const v = unit([
        cx - px + (D[k] - (cx - px)) * w,
        cy - py + (D[k + 1] - (cy - py)) * w,
        cz - pz + (D[k + 2] - (cz - pz)) * w,
      ]);
      px = cx;
      py = cy;
      pz = cz;
      C[o + k] = C[o + k - 3] + v[0] * seg;
      C[o + k + 2] = C[o + k - 1] + v[2] * seg;
      C[o + k + 1] = Math.max(C[o + k - 2] + v[1] * seg, Math.min(cy, H(C[o + k], C[o + k + 2]) + 0.008));
    }
  }
  return keep * m.w;
}

function lodge(C, W, frames, first, count, L, keep) {
  if (count < 2 || keep <= 0) return 0;
  const Q = count * 3,
    R = C.slice(first * 3, first * 3 + Q),
    deep = new Float32Array(Q),
    held = new Float32Array(Q),
    dir = new Float32Array(Q);
  let peak = 0,
    amt = 0,
    on = false;
  const seg = L / (count - 1);
  for (let f = 1; f < frames; f++) {
    const o = f * W + first * 3,
      e = Q - 3,
      dx = C[o + e] - R[e],
      dy = C[o + e + 1] - R[e + 1],
      dz = C[o + e + 2] - R[e + 2];
    const u = (Math.hypot(dx, dy, dz) / L) * (dy > 0.15 * L ? 0.4 : 1);
    if (u > peak) {
      peak = u;
      deep.set(C.subarray(o, o + Q));
    }
    const want = keep * smooth(LODGE.from, LODGE.full, peak);
    if (want <= 0) continue;
    amt += (want - amt) * 0.5;
    const mixTo = 1 - Math.exp(-1 / (BAKE * LODGE.relax * 0.5));
    if (!on) {
      held.set(deep);
      on = true;
    }
    for (let k = 3; k < Q; k++) held[k] += (deep[k] - held[k]) * mixTo;
    for (let k = 3; k < Q; k += 3) {
      for (let c = 0; c < 3; c++) {
        const now = C[o + k + c] - C[o + k - 3 + c],
          r0 = R[k + c] - R[k - 3 + c];
        dir[k + c] =
          now + amt * (held[k + c] - held[k - 3 + c] - r0) * (1 - Math.min(1, u / Math.max(peak, 1e-3)) * 0.6);
      }
    }
    for (let k = 3; k < Q; k += 3) {
      const l = Math.hypot(dir[k], dir[k + 1], dir[k + 2]) || 1;
      for (let c = 0; c < 3; c++) C[o + k + c] = C[o + k - 3 + c] + (dir[k + c] * seg) / l;
    }
  }
  return amt;
}

function bakeSpans(w, dur, spans, Kin) {
  const active = spans.some(([a, b]) => a < -1e8);
  if (active) return bake(w, dur, { hz: BAKE, ground: false });
  const every = Math.round(w.hz / BAKE),
    n = Math.floor(Math.round(dur * w.hz) / every) + 1,
    c = w.channels[0],
    wd = c.data.length,
    clip = new Clip(),
    T = performance.now();
  Object.assign(clip, { t0: w.t0, hz: BAKE, n, duration: dur });
  const D = (clip.channels[c.name] = { width: wd, data: new Float32Array(n * wd), meta: c.meta }).data;
  const on = (t) => spans.some(([a, b]) => t >= a && t <= b);
  let was = false;
  D.set(c.data, 0);
  for (let i = 1; i < n; i++) {
    const live = on(w.t);
    if (live) {
      if (!was)
        for (const it of Kin.items) {
          const o = it.out;
          it.path(w.t, o);
          it.c.place([o[0], o[1], o[2]], [o[3], o[4], o[5]]);
        }
      for (let k = 0; k < every; k++) w.step();
    } else w.n += every;
    was = live;
    D.set(c.data, i * wd);
  }
  clip.events = w.events.slice();
  clip.meta = { bakeMs: performance.now() - T };
  for (const s of w.systems) s.finish?.(clip);
  return clip;
}

export function solveBrush(
  brush,
  { site, materials, seed, take, duration, isOn = () => true, lodgeKeep = LODGE.keep },
) {
  const t0 = T0 + Math.max(0, brush.f0 - 6) / HZ,
    t1 = Math.min(duration + 0.2, T0 + brush.f1 / HZ + 2.5);
  const w = makeWorld(site, materials, seed, { hz: 120, ground: { bounds: [0, 0, 0, 0] } });
  w.t0 = t0;
  const Kin = w.add(new Kinematic(w, { name: 'fox' })),
    K = take.spec.length;
  take.spec.forEach((c, k) =>
    Kin.add({
      name: c.name,
      kind: c.kind,
      ra: c.ra,
      rb: c.rb,
      coat: c.coat,
      mass: 0.3,
      path(t, o) {
        const f = clamp((t - T0) * HZ, 0, take.n - 1.00001),
          i = Math.floor(f),
          u = f - i,
          a = (i * K + k) * 6,
          b = a + K * 6;
        for (let q = 0; q < 6; q++) o[q] = take.cap[a + q] + (take.cap[b + q] - take.cap[a + q]) * u;
      },
    }),
  );
  const P = w.add(new Plants(w, { rate: 30, windEvery: 8, coat: 0.8 })),
    meta = addBrush(P, brush);
  const given = [...brush.loose, ...brush.idle, ...brush.plants.flatMap((p) => p.site?.own || [])].sort(
      (a, b) => a.src - b.src,
    ),
    still = new Set(brush.idle),
    map = [];
  for (const s of given) {
    const count = s.nodes >= 2 ? Math.round(s.nodes) : 5,
      m = material(s.material ?? 'grass');
    const host = brush.plants.find((p) => p.site?.own.includes(s));
    if (still.has(s) || host) {
      map.push({ s, count, host });
      continue;
    }
    const { parent, src, ...o } = s;
    map.push({
      s,
      count,
      k: P.addStem({
        ...o,
        nodes: count,
        material: m,
        length: Math.max(0.03, s.length),
        radius: s.radius > 0 ? s.radius : undefined,
      }),
    });
  }
  if (!P.stems.length) return null;
  const raw = bakeSpans(
      w,
      Math.max(0.5, t1 - t0),
      brush.plants.length && !brush.loose.length
        ? brush.plants.map((p) => [T0 + p.c.f0 / HZ - 0.1, T0 + p.c.f1 / HZ + 1.5])
        : [[-1e9, 1e9]],
      Kin,
    ),
    ch = raw.channels['plants.nodes'],
    C = ch.data,
    W = ch.width,
    geo = raw.extra.plants;
  const skin = makeSkin(brush, meta);
  let down = 0;
  const H = site.ground.height,
    stay = (first, count, L, keep) => {
      let a = lodge(C, W, raw.n, first, count, L, keep);
      const m = keep > 0.4 ? trample(take, geo.rest.subarray(3 * first), 3 * count) : null;
      if (m)
        a = Math.max(
          a,
          layDown(
            C,
            W,
            raw.n,
            raw.t0,
            first,
            count,
            L,
            m,
            Math.min(1, keep + 0.1) * (0.85 + 0.15 * hash(first + 3)),
            H,
          ),
        );
      if (a > 0.4) down++;
    };
  for (const p of brush.plants)
    for (const s of p.stems) stay(s.index * NN, NN, s.length, p.wood ? 0.3 * lodgeKeep : lodgeKeep);
  for (const m of map)
    if (m.k !== undefined && material(m.s.material ?? 'grass') === 'grass')
      stay(geo.stem[5 * m.k], m.count, m.s.length, lodgeKeep);
  const solved = meta.count,
    nGiven = given.reduce((s, m) => s + (m.nodes >= 2 ? Math.round(m.nodes) : 5), 0),
    OW = 3 * (nGiven + solved * NN),
    out = new Clip();
  Object.assign(out, {
    t0: raw.t0,
    hz: raw.hz,
    n: raw.n,
    duration: raw.duration,
    meta: raw.meta,
    events: raw.events,
    extra: {},
  });
  const O = new Float32Array(OW * raw.n),
    lay = {
      materials: ['grass', 'birch'],
      stem: [],
      stemFields: geo.stemFields,
      info: [],
      infoFields: geo.infoFields,
      rest: [],
      radius: [],
      source: 'first supplied stems in input order, then proxy stems',
    };
  let first = 0;
  const put = (count, L, mat, r, rad, get) => {
    lay.stem.push(first, count, -1, mat === 'birch' ? 1 : 0, 0);
    lay.info.push(0, L, 0, 0);
    for (let q = 0; q < count; q++) {
      lay.rest.push(r[3 * q], r[3 * q + 1], r[3 * q + 2]);
      lay.radius.push(rad * (1 - (0.5 * q) / (count - 1)));
    }
    for (let f = 0; f < raw.n; f++) get(f, O, f * OW + 3 * first);
    first += count;
  };
  for (const { s, count, k, host } of map) {
    const mat = material(s.material ?? 'grass'),
      rad = s.radius > 0 ? s.radius : 0.0008;
    if (k !== undefined) {
      const a = 3 * geo.stem[5 * k];
      put(count, s.length, mat, geo.rest.subarray(a), rad, (f, o, b) => {
        for (let q = 0; q < 3 * count; q++) o[b + q] = C[f * W + a + q];
      });
      continue;
    }
    const d = unit(s.dir),
      r = new Float32Array(3 * count);
    for (let q = 0; q < count; q++)
      for (let c = 0; c < 3; c++) r[3 * q + c] = s.base[c] + (d[c] * s.length * q) / (count - 1);
    put(count, s.length, mat, r, rad, (f, o, b) => {
      o.set(r, b);
      if (!host) return;
      const acc = [0, 0, 0];
      for (let q = 1; q < count; q++) {
        const u = (q / (count - 1)) * (NN - 1),
          i = Math.min(NN - 2, Math.floor(u)),
          v = u - i;
        acc.fill(0);
        for (const st of host.stems)
          for (let c = 0; c < 3; c++) {
            const a = 3 * (st.index * NN + i) + c,
              A = C[f * W + a] - geo.rest[a],
              B = C[f * W + a + 3] - geo.rest[a + 3];
            acc[c] += (A + (B - A) * v) / host.stems.length;
          }
        for (let c = 0; c < 3; c++) o[b + 3 * q + c] += acc[c];
        o[b + 3 * q + 1] = Math.max(o[b + 3 * q + 1], Math.min(r[3 * q + 1], s.base[1]));
      }
    });
  }
  for (const p of brush.plants)
    for (const s of p.stems) {
      const a = 3 * s.index * NN;
      put(NN, s.length, 'grass', geo.rest.subarray(a), s.radius, (f, o, b) => {
        for (let q = 0; q < 3 * NN; q++) o[b + q] = C[f * W + a + q];
      });
    }
  out.channels['plants.nodes'] = { width: OW, data: O, meta: ch.meta };
  const layout = (out.extra.plants = {
    ...lay,
    stem: Int32Array.from(lay.stem),
    info: Float32Array.from(lay.info),
    rest: Float32Array.from(lay.rest),
    radius: Float32Array.from(lay.radius),
    supplied: given.length,
  });
  const buf = new Float32Array(OW),
    cur = new Float32Array(skin.count * NN * 4),
    last = skin.rest.slice(),
    dirty = new Uint8Array(skin.count);
  const d = brush.data,
    res = d.slice(),
    B = skin.bind,
    Q = NN * 4,
    at = { node: nGiven, count: solved };
  let prev = null;
  const deform = (t) => {
    const live = isOn(),
      key = live ? clamp(t, out.t0, out.t0 + out.duration) : -1e9;
    if (key === prev) return null;
    prev = key;
    if (live) packNodes(out.sample('plants.nodes', t, buf), at, cur);
    else cur.set(skin.rest);
    let any = false;
    for (let s = 0; s < skin.count; s++) {
      dirty[s] = 0;
      for (let k = s * Q; k < s * Q + Q; k++)
        if (Math.abs(cur[k] - last[k]) > 3e-4) {
          dirty[s] = 1;
          any = true;
          last.set(cur.subarray(s * Q, s * Q + Q), s * Q);
          break;
        }
    }
    if (!any) return null;
    for (let i = 0; i < brush.count; i++) {
      const s = B[4 * i];
      if (!dirty[s]) continue;
      for (let e = 0; e < 2; e++) {
        const o = (i << 4) + 4 * e;
        res.set(deformPoint([d[o], d[o + 1], d[o + 2]], s, B[4 * i + 1 + e], last, skin.rest, B[4 * i + 3]), o);
      }
    }
    return res;
  };
  return { brush, clip: out, layout, skin, deform, down };
}
