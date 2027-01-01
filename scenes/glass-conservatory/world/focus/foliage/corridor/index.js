import {
  Out,
  CHANNELS,
  rng,
  seedOf,
  stalk,
  blade,
  strap,
  oval,
  tint,
  UP,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  anyPerp,
  rotateAxis,
  clamp,
  mix,
  ss,
} from './forms.js';
import { spread } from './spread.js';

export const TUNE = { size: 1.08, fill: 1.35 };
const BED = { x0: -5.7, x1: -3.0, z0: -20.9, z1: -18.3 };
const inBed = (x, z) => x > BED.x0 && x < BED.x1 && z > BED.z0 && z < BED.z1;
const GOLD = 2.39996;
const usable = (p) => p.geometry && p.geometry.index && CHANNELS.every(([k]) => p.geometry[k]);
const get4 = (A, i) => [A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]];

const CELL = 0.06;
const ckey = (x, y, z) =>
  ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
function room(parts, acts) {
  const solid = new Set(),
    G = 0.1,
    gx = 40,
    gz = 40,
    ox = -6.4,
    oz = -21.8,
    H = new Float32Array(gx * gz).fill(-9);
  const near = (x, y, z) => x > ox && x < ox + 4 && z > oz && z < oz + 4 && y < 1.8 && y > -0.3;
  const scan = (g, ground) => {
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (!near(P[a], P[a + 1], P[a + 2]) && !near(P[b], P[b + 1], P[b + 2])) continue;
      const e = Math.max(
        Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]),
        Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
      );
      const n = clamp(Math.ceil(e / CELL), 1, 16);
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n,
            v = j / n;
          const x = P[a] + (P[b] - P[a]) * u + (P[c] - P[a]) * v,
            y = P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v,
            z = P[a + 2] + (P[b + 2] - P[a + 2]) * u + (P[c + 2] - P[a + 2]) * v;
          if (!near(x, y, z)) continue;
          if (ground) {
            const k = (((x - ox) / G) | 0) * gz + (((z - oz) / G) | 0);
            if (y > H[k]) H[k] = y;
          } else solid.add(ckey(x, y, z));
        }
    }
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.instances || p.far) continue;
    if (p.gen === 'wing' && /soil|rock|pave/.test(p.mat)) scan(g, true);
    else if ((p.gen === 'wing' && /iron|stone/.test(p.mat)) || (p.gen === 'canopy' && p.mat === 'bark')) scan(g, false);
  }
  for (const a of acts) for (const p of a.parts || []) if (p.name === 'drop-bark') scan(p.geometry, false);
  const floor = (x, z) => {
    const i = clamp(((x - ox) / G) | 0, 0, gx - 1),
      j = clamp(((z - oz) / G) | 0, 0, gz - 1);
    return H[i * gz + j];
  };
  const hit = (p) => solid.has(ckey(p[0], p[1], p[2]));
  const guards = [];
  for (const a of acts) {
    const D = a.data || {},
      m = a.metrics || D.metrics,
      v = a.view || D.view;
    if (!m?.hang || !v?.eye) continue;
    for (const c of [m.hang, m.hit, m.rest, mix3(m.hit, m.rest, 0.5), madd(m.hang, UP, 0.15)])
      guards.push([v.eye, c, 0.3]);
    guards.push([m.hit, m.rest, 0.45]);
  }
  const hides = (p) => {
    for (const [e, c, r] of guards) {
      const d = sub(c, e),
        l2 = dot(d, d),
        t = dot(sub(p, e), d) / l2;
      if (t > 0 && t < 1.08 && len(sub(p, madd(e, d, Math.min(1, t)))) < r) return true;
    }
    return false;
  };
  return { floor, hit, hides };
}

function readPlant(g, vs, xf, root) {
  const P = g.position,
    E = g.extra,
    C = g.color,
    W = g.wind,
    I = g.index;
  const X = (i) => {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    return xf ? [0, 4, 8].map((o) => xf[o] * x + xf[o + 1] * y + xf[o + 2] * z + xf[o + 3]) : [x, y, z];
  };
  const pl = {
    root,
    col: [0, 0, 0],
    stem: [0, 0, 0],
    ao: 0,
    age: 0,
    tr: 0,
    n: 0,
    ns: 0,
    top: -9,
    low: 9,
    rad: 0,
    leaves: new Map(),
    samples: [],
    area: 0,
    cen: [0, 0, 0],
    wmax: 0,
  };
  const set = new Set(vs);
  for (const i of vs) {
    const mode = Math.floor(E[i * 4] + 0.005),
      p = X(i),
      c = get4(C, i),
      w = get4(W, i);
    if (mode > 2) {
      pl.stem = add(pl.stem, c);
      pl.ns++;
      continue;
    }
    pl.mode = mode;
    pl.tag = Math.floor(E[i * 4 + 2] + 1e-4);
    pl.col = add(pl.col, c);
    pl.ao += c[3];
    pl.age += E[i * 4 + 1];
    pl.tr += E[i * 4 + 3];
    pl.n++;
    pl.cen = add(pl.cen, p);
    pl.top = Math.max(pl.top, p[1]);
    pl.low = Math.min(pl.low, p[1]);
    const k = E[i * 4 + 2];
    let L = pl.leaves.get(k);
    if (!L)
      pl.leaves.set(
        k,
        (L = { lo: p.slice(), hi: p.slice(), c: [0, 0, 0], n: 0, w0: w, w1: w, area: 0, dark: c, pale: c }),
      );
    if (c[1] < L.dark[1]) L.dark = c;
    if (c[1] > L.pale[1]) L.pale = c;
    for (let a = 0; a < 3; a++) {
      L.lo[a] = Math.min(L.lo[a], p[a]);
      L.hi[a] = Math.max(L.hi[a], p[a]);
    }
    L.c = add(L.c, p);
    L.n++;
    if (w[2] < L.w0[2] || (w[2] === L.w0[2] && w[0] < L.w0[0])) L.w0 = w;
    if (w[2] > L.w1[2]) L.w1 = w;
    pl.wmax = Math.max(pl.wmax, w[0]);
    if (w[1] >= 0 && w[0] > 0) pl.phase = w[1];
  }
  if (pl.n < 20) return null;
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t];
    if (!set.has(i) || E[i * 4] >= 2.99) continue;
    const a = X(i);
    const ar = 0.5 * len(cross(sub(X(I[t + 1]), a), sub(X(I[t + 2]), a)));
    pl.area += ar;
    pl.leaves.get(E[i * 4 + 2]).area += ar;
  }
  pl.col = scale(pl.col, 1 / pl.n);
  pl.stem = pl.ns ? scale(pl.stem, 1 / pl.ns) : pl.col;
  pl.ao /= pl.n;
  pl.age /= pl.n;
  pl.tr /= pl.n;
  pl.cen = scale(pl.cen, 1 / pl.n);
  pl.leaves = [...pl.leaves.values()]
    .filter((L) => L.area > 1e-4)
    .map((L) => ({ ...L, c: scale(L.c, 1 / L.n), size: len(sub(L.hi, L.lo)) }));
  if (!pl.leaves.length) return null;
  if (!pl.root) {
    let b = null;
    for (const i of vs) {
      const p = X(i);
      if (!b || p[1] < b[1]) b = p;
    }
    pl.root = b;
  }
  for (const L of pl.leaves) pl.rad = Math.max(pl.rad, Math.hypot(L.c[0] - pl.root[0], L.c[2] - pl.root[2]));
  pl.h = pl.top - pl.root[1];
  pl.cls = pl.tag >> 5;
  const avg = (k) =>
    scale(
      pl.leaves.reduce((s, L) => add(s, L[k]), [0, 0, 0]),
      1 / pl.leaves.length,
    );
  pl.dark = avg('dark');
  pl.pale = avg('pale');
  return pl;
}

function grower(M, pl, R, stats, id) {
  const r = rng(seedOf(pl.root) + 17),
    tag = (pl.tag & ~31) + ((pl.tag + id * 7) & 31);
  let src = pl.leaves[0];
  const pick = (p) => {
    let b = pl.leaves[0],
      d = 1e9;
    for (const L of pl.leaves) {
      const e = len(sub(L.c, p));
      if (e < d) {
        d = e;
        b = L;
      }
    }
    return b;
  };
  const own = (2800 + id * 37) / 4096;
  let code = 0;
  const phase = (y) =>
    y < 0 ? -(1 + (code & 255) + 256 * (((-y - 1) >> 8) & 3) + 1024 * (((-y - 1) >> 10) & 63) + 65536 * 64) : own;
  const leafWind = (f) => {
    const a = src.w0,
      b = src.w1;
    return [
      mix(a[0], b[0], f),
      phase(b[1]),
      b[1] < 0 ? Math.max(1 / 256, b[2] * f) : mix(a[2], b[2], f),
      mix(a[3], b[3], f),
    ];
  };
  const stemWind = (f) => {
    const a = src.w0;
    return [a[0] * f, own, 0, a[3]];
  };
  const placed = (R.placed ||= []);
  const place = (make, tries = 8) => {
    for (let k = 0; k < tries; k++) {
      const c = make(k);
      if (!c) continue;
      const pts = [0.3, 0.6, 0.95].map((t) => madd(madd(c.o, c.T, c.L * t), UP, -c.L * 0.25 * t * t));
      const mid = pts[1];
      if (pts.some((p) => R.hit(p) || R.hides(p) || p[1] < R.floor(p[0], p[2]) + 0.04)) continue;
      if (k < tries - 2 && placed.some((q) => len(sub(q[0], mid)) < (q[1] + c.L) * 0.2)) continue;
      placed.push([mid, c.L]);
      return c;
    }
    return null;
  };
  const frame = (az, el, roll) => {
    const T = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)],
      S = norm(cross(UP, T));
    return { T, N: rotateAxis(cross(T, S), T, roll) };
  };
  const finish = (mode, old, worn) => {
    code = (r() * 256) | 0;
    M.ex = [
      mode + (worn ? r.r(0.3, 0.4) : 0),
      clamp(pl.age + (old - 0.5) * 0.3),
      tag + r() * 0.99,
      clamp(pl.tr * r.r(0.9, 1.1)),
    ];
  };
  const stemEx = () => {
    M.ex = [3, 0.4, tag + r() * 0.99, 0.3];
    M.wind = stemWind;
  };
  const root = madd(pl.root, UP, -0.03),
    H = clamp(pl.h, 0.3, 1.1),
    rad = clamp(pl.rad, 0.2, 0.6);
  if (pl.cls === 16) {
    const n = clamp(Math.round(pl.leaves.length * 1.15), 10, 18),
      a0 = r() * 6.28,
      avg = Math.sqrt(pl.area / pl.leaves.length);
    const L0 = clamp(avg * 2.8, 0.4, 0.62) * TUNE.size;
    for (let i = 0; i < n; i++) {
      const old = 1 - i / (n - 1),
        az = a0 + (i % 2) * Math.PI + (i >> 1) * 0.42 + r.g(0.15);
      const L = L0 * mix(0.7, 1.1, old) * r.r(0.88, 1.12),
        el = mix(1.35, 0.75, old) + r.g(0.1),
        bend = mix(0.7, 1.7, old) * r.r(0.85, 1.2);
      const o = [root[0] + Math.cos(az) * 0.03 * old, root[1], root[2] + Math.sin(az) * 0.03 * old];
      const tip = [o[0] + Math.cos(az) * L * 0.7, o[1] + L * 0.4, o[2] + Math.sin(az) * L * 0.7];
      if (R.hit(tip) || R.hides(tip)) continue;
      src = pick(tip);
      M.wind = leafWind;
      const worn = old > 0.8 && r() < 0.3;
      finish(0, old, worn);
      strap(M, o, az, {
        L,
        W: L * r.r(0.045, 0.058),
        el,
        bend,
        twist: r.g(0.5),
        sway: r.g(0.3),
        cup: r.r(0.35, 0.6),
        col: tint(pl.col, r.r(0.9, 1.12) * mix(1.12, 0.95, old), (0.5 - old) * 0.15),
        ao: (mix(0.95, 0.72, old) * pl.ao) / 0.75,
        floor: R.floor,
      });
      stats.leaves++;
    }
    return;
  }
  const beg = pl.cls === 21,
    avgL = Math.sqrt(pl.area / pl.leaves.length) * 1.5;
  const L0 = clamp(avgL * (beg ? 1.05 : 1.05), 0.13, 0.26) * TUNE.size;
  const n = clamp(Math.round((pl.area * 1.2 * TUNE.fill) / (L0 * L0 * 0.4)), 10, 52);
  const shape = beg ? oval(r.r(0.4, 0.5), r.r(0.75, 0.9)) : oval(r.r(0.55, 0.65), r.r(0.62, 0.75));
  const wid = beg ? r.r(0.3, 0.35) : r.r(0.28, 0.32),
    a0 = r() * 6.28;
  const canes = [];
  if (beg) {
    const nc = clamp(Math.round(n / 7), 3, 6);
    for (let i = 0; i < nc; i++) {
      const az = a0 + i * GOLD + r.g(0.3),
        h = H * r.r(0.6, 0.95),
        out = rad * r.r(0.25, 0.6);
      const d = [Math.cos(az), 0, Math.sin(az)],
        a = madd(root, d, 0.03),
        b = madd(madd(root, d, out), UP, h),
        c = madd(madd(root, d, out * 0.2), UP, h * 0.65);
      src = pick(b);
      stemEx();
      canes.push({ P: stalk(M, a, c, b, 0.007, 0.004, pl.stem, 0.75, 8, 5, 0, 1), az });
    }
  }
  for (let i = 0; i < n; i++) {
    const old = clamp(1 - i / (n - 1) + r.g(0.12));
    const L = L0 * mix(0.68, 1.25, old) * r.r(0.85, 1.15);
    let from, az;
    if (beg) {
      const C = canes[i % canes.length],
        u = mix(0.95, 0.4, old);
      from = C.P[clamp(Math.round(u * 8), 2, 8)];
      az = C.az + (i % 2 ? 1 : -1) * r.r(0.3, 1.5);
    } else {
      az = a0 + i * GOLD + r.g(0.25);
      const o2 = 0.04 + 0.14 * old;
      from = [root[0] + Math.cos(az) * o2, root[1] - 0.02, root[2] + Math.sin(az) * o2];
    }
    const c = place((k) => {
      const a = az + (k ? r.g(0.5) : 0),
        d = [Math.cos(a), 0, Math.sin(a)];
      const o = beg
        ? madd(madd(from, d, L * r.r(0.3, 0.5)), UP, L * r.r(0.0, 0.25))
        : madd(madd(root, d, rad * mix(0.3, 1.1, old) * r.r(0.8, 1.15)), UP, H * mix(0.95, 0.3, old) * r.r(0.88, 1.08));
      return { o, L, ...frame(a + r.g(0.35), mix(beg ? 0.3 : 0.55, beg ? -0.3 : 0.1, old) + r.g(0.25), r.g(0.35)) };
    });
    if (!c) continue;
    src = pick(madd(c.o, c.T, L * 0.5));
    stemEx();
    const ctl = beg
      ? madd(mix3(from, c.o, 0.5), UP, L * 0.12)
      : madd(mix3(from, c.o, 0.25), UP, (c.o[1] - from[1]) * 0.6);
    stalk(
      M,
      from,
      ctl,
      madd(c.o, c.T, 0.01),
      beg ? 0.0035 : 0.004,
      0.0026,
      [pl.stem[0] * 0.6, pl.stem[1] * 0.75, pl.stem[2] * 0.6],
      0.65,
      beg ? 3 : 6,
      4,
      beg ? 0.8 : 0,
      1,
    );
    M.wind = leafWind;
    const worn = old > 0.65 && r() < 0.16;
    finish(1, old, worn);
    const cup = mix(0.35, 0.05, old) + r.g(0.12),
      gain = r.r(0.85, 1.02) * mix(1.1, 0.9, old),
      hue = (0.5 - old) * 0.2 + (worn ? 0.1 : 0);
    const marked = pl.pale[1] > pl.dark[1] * 1.25,
      dk = tint(pl.dark, gain * (beg ? 1 : 0.85), hue),
      pl2 = tint(pl.pale, gain * (beg ? 1 : 1.2), hue);
    const paint = !marked
      ? null
      : beg
        ? (a, t) =>
            mix3(
              dk,
              pl2,
              clamp(0.35 + 0.65 * ss(0, 0.3, Math.min(a, 0.2 + t)) * (0.75 + 0.25 * Math.cos(t * 30 - a * 6))),
            )
        : (a, t, j) =>
            mix3(dk, pl2, Math.max(1 - ss(0.0, 0.2, a), j % 4 < 2 ? 1 - ss(0.5, 0.75, a) : 0) * ss(0.02, 0.15, t));
    blade(M, c.o, c.T, c.N, {
      L,
      W: wid * r.r(0.92, 1.08),
      shape,
      asym: beg ? r.s() * r.r(0.18, 0.3) : r.g(0.05),
      lobe: beg ? r.r(0.1, 0.16) : 0,
      arch: mix(0.35, 0.75, old) * r.r(0.7, 1.3),
      cup,
      cup2: cup + r.g(0.12),
      twist: r.g(0.35),
      bend: r.g(beg ? 0.25 : 0.12),
      wave: r.r(0.006, 0.016),
      wf: r.r(8, 13),
      ph: r() * 6,
      col: tint(pl.col, gain, hue),
      paint,
      ao: Math.min(pl.ao, 0.85) * mix(0.98, 0.72, old),
      nu: 12,
      nv: paint ? 24 : 16,
      notch: worn && r() < 0.6 ? [r.s(), r.r(0.4, 0.7), 0.22] : null,
    });
    stats.leaves++;
  }
}

function cutIndex(g, drop) {
  const I = g.index,
    J = new Uint32Array(I.length);
  let n = 0;
  for (let i = 0; i < I.length; i += 3)
    if (!drop[I[i]]) {
      J[n++] = I[i];
      J[n++] = I[i + 1];
      J[n++] = I[i + 2];
    }
  return J.slice(0, n);
}

function replantBed(parts, R, stats) {
  const M = new Out(),
    out = [];
  let id = 0;
  for (const p of parts) {
    if (p.gen !== 'understory' || p.mat !== 'leaf' || p.rig || p.skin || p.material || p.far || !usable(p)) {
      out.push(p);
      continue;
    }
    const g = p.geometry,
      P = g.position,
      E = g.extra,
      nv = P.length / 3;
    if (p.instances) {
      const I = p.instances;
      if (!/begonia|calathea/.test(p.name || '') || !(I instanceof Float32Array)) {
        out.push(p);
        continue;
      }
      const keep = [];
      let vs = null;
      for (let i = 0; i < I.length; i += 16) {
        const root = [I[i + 3], I[i + 7], I[i + 11]];
        if (inBed(root[0], root[2])) {
          vs ||= Array.from({ length: nv }, (_, k) => k);
          const pl = readPlant(g, vs, I.subarray(i, i + 16), root);
          if (pl) {
            grower(M, pl, R, stats, ++id);
            stats.plants++;
            stats.removed += g.index.length / 3;
            continue;
          }
        }
        keep.push(i);
      }
      if (keep.length * 16 === I.length) {
        out.push(p);
        continue;
      }
      if (keep.length) {
        const J = new Float32Array(keep.length * 16);
        keep.forEach((i, k) => J.set(I.subarray(i, i + 16), k * 16));
        out.push({ ...p, instances: J });
      }
      continue;
    }
    const groups = new Map();
    let live = null;
    for (let i = 0; i < nv; i++) {
      const z = E[i * 4 + 2];
      if (z < 512 || z >= 544 || E[i * 4] >= 0.99 || !inBed(P[i * 3], P[i * 3 + 2])) continue;
      if (!live) {
        live = new Uint8Array(nv);
        for (const v of g.index) live[v] = 1;
      }
      if (!live[i]) continue;
      const k = Math.floor(z + 1e-4);
      (groups.get(k) || groups.set(k, []).get(k)).push(i);
    }
    const drop = new Uint8Array(nv);
    let any = false;
    for (const vs of groups.values()) {
      if (vs.length < 150) continue;
      const pl = readPlant(g, vs, null, null);
      if (!pl) continue;
      for (const v of vs) drop[v] = 1;
      any = true;
      grower(M, pl, R, stats, ++id);
      stats.plants++;
    }
    if (!any) {
      out.push(p);
      continue;
    }
    const J = cutIndex(g, drop);
    stats.removed += (g.index.length - J.length) / 3;
    out.push({ ...p, geometry: { ...g, index: J } });
  }
  if (M.n) {
    stats.tris += M.I.length / 3;
    out.push({ name: 'under-corridor-leaf', mat: 'leaf', geometry: M.build(), doubleSided: true, gen: 'understory' });
  }
  return out;
}

export function replant(parts, ctx = {}) {
  const t0 = performance.now(),
    mode = ctx.engine?.options?.tune?.corridor ?? 2;
  if (mode === 0 || !parts.some((p) => p.gen === 'understory')) return parts;
  const stats = { plants: 0, leaves: 0, removed: 0, tris: 0 };
  try {
    const acts = ctx.engine?.acts || [],
      R = room(parts, acts);
    parts = replantBed(parts, R, stats);
    if (mode !== 1) {
      const more = { plants: 0, leaves: 0, removed: 0, tris: 0 },
        was = Object.assign(new Map(), { lost: [] }),
        t1 = performance.now();
      parts = spread(parts, readPlant, inBed, more, was);
      more.ms = Math.round(performance.now() - t1);
      stats.more = more;
      if (ctx.engine && was.size) kept.set(ctx.engine, was);
    }
  } catch (e) {
    console.warn('corridor: ' + (e.stack || e));
  }
  stats.ms = Math.round(performance.now() - t0);
  globalThis.corridorStats = stats;
  if (ctx.stats) Object.assign(ctx.stats, stats);
  return parts;
}

const kept = new WeakMap();
function keep(part, o, engine) {
  const was = engine && kept.get(engine);
  if (was && engine.parts) {
    kept.delete(engine);
    engine.parts = engine.parts
      .flatMap((p) => {
        const k = was.has(p.instances) ? p.instances : p.geometry;
        return was.has(k) ? (was.get(k) ? [was.get(k)] : []) : [p];
      })
      .concat(was.lost);
  }
  return o;
}

export default { prepare: replant, object: keep };
