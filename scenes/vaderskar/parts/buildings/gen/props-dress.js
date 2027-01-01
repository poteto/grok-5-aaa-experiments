import { VF, T, RY, chain, xf, xfd, makeRng, hashStr, clamp } from '../core/geo.js';

const toW = (b, x, z) => {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0);
  return [b.x + c * x + s * z, b.z - s * x + c * z];
};
const toL = (b, x, z) => {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0),
    dx = x - b.x,
    dz = z - b.z;
  return [c * dx - s * dz, s * dx + c * dz];
};
const rDist = (b, x, z, shrink = 0) => {
  const [u, v] = toL(b, x, z);
  return Math.hypot(Math.max(Math.abs(u) - b.w / 2 + shrink, 0), Math.max(Math.abs(v) - b.d / 2 + shrink, 0));
};
const segD = (x, z, ax, az, bx, bz) => {
  const ex = bx - ax,
    ez = bz - az,
    t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1));
  return Math.hypot(x - ax - ex * t, z - az - ez * t);
};
const yawOf = (nx, nz) => Math.atan2(nx, nz);

const FIT = {
  woodpile: { slope: 0.3, back: 0.1 },
  'wall-gear': { slope: 9, back: 0.06, hang: 0.75 },
  oars: { slope: 0.4, back: 0.04 },
  ladder: { slope: 0.3, back: 0.04 },
  table: { slope: 0.17 },
  bench: { slope: 0.2, back: 0.15 },
  barrel: { slope: 0.3, back: 0.15 },
  crates: { slope: 0.3, back: 0.15 },
  buoys: { slope: 0.35 },
  rope: { slope: 0.35 },
  'net-pile': { slope: 0.3 },
  anchor: { slope: 0.3 },
  lumber: { slope: 0.18 },
  sawhorse: { slope: 0.2 },
  wheelbarrow: { slope: 0.22 },
  'deck-chair': { slope: 0.18 },
  'cleaning-table': { slope: 0.28 },
  'washing-line': { slope: 0.3 },
  'net-rack': { slope: 0.3 },
  well: { slope: 0.15 },
  'chopping-block': { slope: 0.3 },
  'flower-pots': { slope: 0.3, back: 0.15 },
  'fuel-cans': { slope: 0.25, back: 0.2 },
};

const CAP = {
  'wood-cutting': 3,
  'coffee-spot': 3,
  'wash-day': 1,
  doorstep: 3,
  repairs: 1,
  'rain-corner': 2,
  'net-mending': 2,
  'fish-cleaning': 1,
  'boathouse-wall': 3,
  landing: 2,
  'net-drying': 1,
  'well-side': 2,
  'shore-gear': 3,
  rest: 2,
};
const SHOWY = new Set(['wash-day', 'repairs', 'net-drying', 'well-side', 'coffee-spot', 'wood-cutting']);

const QUIET = {
  'cottage-meadow': 0,
  'shed-meadow': 0,
  'cottage-e4': 0,
  'house-e3': 0,
  'cottage-north': 0,
  'shed-point': 0,
};

const HERO = {
  'boathouse-red': { 'wall-gear': { white: true, floats: 2, hank: true, accent: [0.55, 0.16, 0.04] } },
  'boathouse-h1': { 'wall-gear': { w: 0.75, style: 'ring', white: true } },
  'boathouse-h2': { 'wall-gear': { w: 1.7, white: false, floats: 2, hank: true, accent: [0.55, 0.16, 0.04] } },
};

const SKIRT = { 'boathouse-red': 1.2 };

const HIDE = { 'cleaning-table': 'harbour' };

function skirts(ob, walls) {
  const g = ob.geos[0],
    V = g.v,
    m = ob.m;
  for (const W of walls) {
    W.skirt = 0;
    W.bins = new Float32Array(Math.ceil(W.w / 0.5) + 1);
  }
  for (let k = 0; k < g.nv; k++) {
    const o = k * VF,
      mt = V[o + 11];
    if (!(mt === 1 || (mt === 3 && V[o + 18] > 0)) || V[o + 1] > 0.5) continue;
    const p = xf(m, [V[o], V[o + 1], V[o + 2]]);
    for (const W of walls) {
      const y = p[1] - W.y;
      if (y > -0.15) continue;
      const dx = p[0] - W.x,
        dz = p[2] - W.z,
        n = dx * W.nx + dz * W.nz;
      if (Math.abs(n) > 0.25) continue;
      const u = dx * W.ux + dz * W.uz;
      if (u < -0.1 || u > W.w + 0.1) continue;
      const i = clamp(Math.floor(u / 0.5), 0, W.bins.length - 1);
      if (y < W.bins[i]) W.bins[i] = y;
    }
  }
  for (const W of walls) {
    const s = Array.from(W.bins).sort((a, b) => a - b);
    W.skirt = s[Math.floor(s.length * 0.1)] < -0.3 ? s[Math.floor(s.length * 0.1)] : 0;
    delete W.bins;
  }
}

const CELL = 0.15;
function occupancy(ob, H) {
  const g = ob.geos[Math.min(1, ob.geos.length - 1)] || ob.geos[0];
  if (!g || !g.ni) return null;
  const bb = g.bounds(),
    x0 = bb.lo[0] - CELL,
    z0 = bb.lo[2] - CELL;
  const nx = Math.ceil((bb.hi[0] - x0) / CELL) + 2,
    nz = Math.ceil((bb.hi[2] - z0) / CELL) + 2;
  if (nx * nz > 400000) return null;
  const m = ob.m,
    c = ob.c,
    s = ob.s,
    ox = m[12],
    oy = m[13],
    oz = m[14];
  const lo = new Float32Array(nx * nz).fill(1e9),
    hi = new Float32Array(nx * nz).fill(-1e9),
    mid = new Float32Array(nx * nz).fill(-1e9);
  const gr = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const u = x0 + (i + 0.5) * CELL,
        v = z0 + (j + 0.5) * CELL;
      gr[j * nx + i] = H(ox + c * u + s * v, oz - s * u + c * v) - oy;
    }
  const V = g.v,
    I = g.i;
  const put = (x, y, z) => {
    const k = (((z - z0) / CELL) | 0) * nx + (((x - x0) / CELL) | 0),
      a = y - gr[k];
    if (y < lo[k]) lo[k] = y;
    if (y > hi[k]) hi[k] = y;
    if (a < 1.7 && a > -0.5 && y > mid[k]) mid[k] = y;
  };
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      d = I[t + 2] * VF;
    const ax = V[a],
      ay = V[a + 1],
      az = V[a + 2],
      ux = V[b] - ax,
      uy = V[b + 1] - ay,
      uz = V[b + 2] - az,
      vx = V[d] - ax,
      vy = V[d + 1] - ay,
      vz = V[d + 2] - az;
    const e = Math.max(
      Math.abs(ux) + Math.abs(uy) + Math.abs(uz),
      Math.abs(vx) + Math.abs(vy) + Math.abs(vz),
      Math.abs(ux - vx) + Math.abs(uy - vy) + Math.abs(uz - vz),
    );
    const n = Math.min(300, Math.ceil(e / (CELL * 0.9)) || 1);
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const p = i / n,
          q = j / n;
        put(ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q);
      }
  }
  const at = (x, z) => {
    const dx = x - ox,
      dz = z - oz,
      u = c * dx - s * dz,
      v = s * dx + c * dz,
      i = Math.floor((u - x0) / CELL),
      j = Math.floor((v - z0) / CELL);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const r = Math.hypot(Math.max(-bb.lo[0], bb.hi[0]), Math.max(-bb.lo[2], bb.hi[2]));
  return {
    ox,
    oz,
    r,
    g,
    hit: (x, z) => {
      const k = at(x, z);
      return k >= 0 && mid[k] > -1e8;
    },
    top: (x, z) => {
      const k = at(x, z);
      return k >= 0 ? hi[k] + oy : -1e9;
    },
    any: (x, z) => {
      const k = at(x, z);
      return k >= 0 && hi[k] > -1e8;
    },
  };
}

function deckBlockers(ob, dk) {
  const g = ob.geos[0],
    V = g.v,
    I = g.i,
    pts = [],
    y0 = dk.y + 0.12 - ob.y,
    y1 = dk.y + 1.1 - ob.y;
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      d = I[t + 2] * VF;
    if (Math.max(V[a + 1], V[b + 1], V[d + 1]) < y0 || Math.min(V[a + 1], V[b + 1], V[d + 1]) > y1) continue;
    const ax = V[a],
      ay = V[a + 1],
      az = V[a + 2],
      ux = V[b] - ax,
      uy = V[b + 1] - ay,
      uz = V[b + 2] - az,
      vx = V[d] - ax,
      vy = V[d + 1] - ay,
      vz = V[d + 2] - az;
    const n = Math.min(
      60,
      Math.ceil(
        Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 0.15,
      ) || 1,
    );
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const y = ay + (uy * i) / n + (vy * j) / n;
        if (y < y0 || y > y1) continue;
        const w = xf(ob.m, [ax + (ux * i) / n + (vx * j) / n, y, az + (uz * i) / n + (vz * j) / n]),
          [u, v] = toL(dk, w[0], w[2]);
        if (Math.abs(u) < dk.w / 2 + 0.05 && Math.abs(v) < dk.d / 2 + 0.05)
          pts.push(Math.floor(u / 0.15) + ',' + Math.floor(v / 0.15));
      }
  }
  const S = new Set(pts);
  return (x, z) => {
    const [u, v] = toL(dk, x, z);
    return S.has(Math.floor(u / 0.15) + ',' + Math.floor(v / 0.15));
  };
}

function survey(world, L) {
  const H = L.height,
    byName = new Map();
  for (const ob of (world && world.objs) || []) if (ob.geos && ob.geos[0]) byName.set(ob.name, ob);
  const houses = [],
    doors = [],
    decks = [];
  for (const b of L.buildings || []) {
    if (!b.w || !b.d) continue;
    const ob = byName.get(b.id),
      h = { b, ob, walls: [], doors: [], decks: [], plan: ob && ob.spec && ob.spec.plan };
    if (ob) {
      const g = ob.geos[0];
      let o = null;
      h.occ = () => (o === null ? (o = occupancy(ob, H) || false) : o);
      for (const a of g.anchors || []) {
        const p = xf(ob.m, a.p),
          n = xfd(ob.m, a.n),
          l = Math.hypot(n[0], n[2]) || 1,
          nx = n[0] / l,
          nz = n[2] / l;
        if (a.kind === 'door' || a.kind === 'gate') {
          if (p[1] - H(p[0] + nx, p[2] + nz) > 2.2) continue;
          const d = { kind: a.kind, x: p[0], y: p[1], z: p[2], nx, nz, w: a.w || 1, rotY: yawOf(nx, nz), h };
          h.doors.push(d);
          doors.push(d);
        } else if (a.kind === 'deck' && a.w > 0.8 && a.d > 0.8) {
          const d = { x: p[0], y: p[1], z: p[2], nx, nz, w: a.w, d: a.d, rotY: yawOf(nx, nz), h, ob };
          h.decks.push(d);
          decks.push(d);
        }
      }
      for (const P of g.panels || []) {
        if (!P.wall || P.w < 1.2 || Math.abs(P.N[1]) > 0.1) continue;
        const o3 = xf(ob.m, P.o),
          U = xfd(ob.m, P.U),
          N = xfd(ob.m, P.N);
        if (o3[1] - H(o3[0] + (U[0] * P.w) / 2 + N[0], o3[2] + (U[2] * P.w) / 2 + N[2]) > 2.2) continue;
        h.walls.push({
          x: o3[0],
          y: o3[1],
          z: o3[2],
          ux: U[0],
          uz: U[2],
          nx: N[0],
          nz: N[2],
          w: P.w,
          top: P.top || (() => P.h),
          ops: P.ops || [],
          h,
          skirt: 0,
        });
      }
      if (b.kind === 'boathouse' && h.walls.length) skirts(ob, h.walls);
    } else {
      const hw = b.w / 2 - 0.3,
        hd = b.d / 2 - 0.3,
        y = b.y ?? H(b.x, b.z),
        eave = b.eaveH || 2.4;
      [
        [
          [-hw, hd],
          [hw, hd],
        ],
        [
          [hw, hd],
          [hw, -hd],
        ],
        [
          [hw, -hd],
          [-hw, -hd],
        ],
        [
          [-hw, -hd],
          [-hw, hd],
        ],
      ].forEach(([p, q], i) => {
        const A = toW(b, ...p),
          B = toW(b, ...q),
          w = Math.hypot(B[0] - A[0], B[1] - A[1]),
          ux = (B[0] - A[0]) / w,
          uz = (B[1] - A[1]) / w;
        h.walls.push({
          x: A[0],
          y,
          z: A[1],
          ux,
          uz,
          nx: -uz,
          nz: ux,
          w,
          top: () => eave,
          ops: i ? [] : [{ x0: w / 2 - 0.5, x1: w / 2 + 0.5, y0: 0, y1: 2, kind: 'door' }],
          h,
        });
        if (!i) {
          const d = {
            kind: 'door',
            x: (A[0] + B[0]) / 2,
            y,
            z: (A[1] + B[1]) / 2,
            nx: -uz,
            nz: ux,
            w: 1,
            rotY: yawOf(-uz, ux),
            h,
          };
          h.doors.push(d);
          doors.push(d);
        }
      });
    }
    if (SKIRT[b.id] && isFinite(b.y))
      for (const W of h.walls) W.skirt = Math.min(W.skirt || 0, b.y - SKIRT[b.id] - W.y);
    houses.push(h);
  }
  const others = [];
  for (const ob of byName.values())
    if (!(L.buildings || []).some((b) => b.id === ob.name) && ob.geos[0].ni) others.push(ob);
  return { houses, doors, decks, others };
}

export function scatter(L, lib, o = {}, world = null) {
  const { INFO, CLUSTERS } = lib,
    H = L.height,
    dens = o.density ?? 1;
  const S = survey(world, L),
    J = L.jetties || [],
    PR = L.props || [];
  const plants = [...(L.trees || []), ...(L.shrubs || [])].filter((t) => isFinite(t.x));
  const sun = (L.sun && L.sun.dir) || [-0.5, 0.6, 0.5],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl;
  const coast = (x, z) => (L.coastDist ? L.coastDist(x, z) : 20);
  const cv = {};
  const cover = (x, z) => (L.cover ? L.cover(x, z, cv) : null) || {};
  const segs = [];
  for (const p of L.paths || []) {
    const P = p.pts || p.points || (Array.isArray(p) ? p : []);
    for (let i = 0; i + 1 < P.length; i++) segs.push([P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], (p.w || 1.2) / 2]);
  }
  const pathD = (x, z) => {
    let m = 1e9;
    for (const s of segs) {
      if (Math.abs(s[0] - x) > 30 && Math.abs(s[2] - x) > 30) continue;
      if (Math.abs(s[1] - z) > 30 && Math.abs(s[3] - z) > 30) continue;
      m = Math.min(m, segD(x, z, s[0], s[1], s[2], s[3]) - s[4]);
    }
    return m;
  };
  const nearPath = (x, z) => {
    let m = 1e9,
      q = null;
    for (const s of segs) {
      const ex = s[2] - s[0],
        ez = s[3] - s[1],
        t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1)),
        px = s[0] + ex * t,
        pz = s[1] + ez * t,
        d = Math.hypot(x - px, z - pz);
      if (d < m) {
        m = d;
        q = [px, pz];
      }
    }
    return q && { d: m, x: q[0], z: q[1] };
  };
  const lanes = [];
  for (const d of S.doors) {
    let run = 0;
    for (const k of d.h.decks)
      for (let t = 0.3; t < 8; t += 0.2) if (rDist(k, d.x + d.nx * t, d.z + d.nz * t) <= 0) run = Math.max(run, t);
    const drop = d.y - H(d.x + d.nx * (run + 1.5), d.z + d.nz * (run + 1.5));
    if (drop > 0.3) run += 1 + (drop / 0.18) * 0.28;
    const gate = d.kind === 'gate',
      len = run + (gate ? 5 : 3),
      hw = Math.max(d.w / 2, 0.6) + (gate ? 0.6 + d.w * 0.25 : 0.55);
    d.run = run;
    d.hw = hw;
    lanes.push({ x: d.x + (d.nx * len) / 2, z: d.z + (d.nz * len) / 2, rotY: d.rotY, w: hw * 2, d: len + 0.4 });
    const ex = d.x + d.nx * len,
      ez = d.z + d.nz * len,
      q = nearPath(ex, ez);
    if (q && q.d < 18 && !gate) lanes.push({ seg: [ex, ez, q.x, q.z], r: 0.6 });
  }
  for (const k of S.decks)
    if (!k.h.doors.some((d) => rDist(k, d.x + d.nx * 0.5, d.z + d.nz * 0.5) <= 0))
      lanes.push({ x: k.x + k.nx * (k.d / 2 + 1), z: k.z + k.nz * (k.d / 2 + 1), rotY: k.rotY, w: 1.6, d: 2.4 });
  for (const j of J) {
    const l = Math.hypot(j.x1 - j.x0, j.z1 - j.z0) || 1,
      ux = (j.x1 - j.x0) / l,
      uz = (j.z1 - j.z0) / l;
    lanes.push({ seg: [j.x0, j.z0, j.x0 - ux * 3, j.z0 - uz * 3], r: (j.w || 2) / 2 });
  }
  const inLane = (x, z) =>
    lanes.some((l) =>
      l.seg ? segD(x, z, ...l.seg) < l.r : Math.abs(l.x - x) < 12 && Math.abs(l.z - z) < 12 && rDist(l, x, z) <= 0,
    );
  const otherOcc = S.others.map((ob) => {
    let o = null;
    const bb = ob.geos[ob.geos.length - 1].bounds();
    return {
      x: ob.m[12],
      z: ob.m[14],
      r: Math.hypot(Math.max(-bb.lo[0], bb.hi[0]), Math.max(-bb.lo[2], bb.hi[2])),
      get: () => (o === null ? (o = occupancy(ob, H) || false) : o),
    };
  });
  const fly = [];
  if (L.flight && L.duration)
    for (let t = 0; t < L.duration; t += 0.5) {
      const c = L.flight(t);
      if (c && c.position && c.target) fly.push(c);
    }
  for (const s of L.shots || []) for (const c of [s.from, s.mid, s.to]) if (c && c.position && c.target) fly.push(c);
  const zoom = (c) => clamp(Math.tan(((c.fovY || 50) * Math.PI) / 360) / 0.4663, 0.1, 2);
  const low = fly
    .filter((c) => c.position[1] - Math.max(0, H(c.position[0], c.position[2])) < 8)
    .map((c) => {
      const dx = c.target[0] - c.position[0],
        dz = c.target[2] - c.position[2],
        l = Math.hypot(dx, dz) || 1;
      return {
        x: c.position[0],
        y: c.position[1],
        z: c.position[2],
        dx: dx / l,
        dz: dz / l,
        half: Math.tan(((c.fovY || 50) * Math.PI) / 360) * (c.aspect || 1.78),
        run: Math.min(16, l * 0.6),
      };
    });
  const inSight = (it, y) => {
    const r = Math.hypot(it.w, it.d) / 2;
    for (const c of low) {
      const px = it.x - c.x,
        pz = it.z - c.z,
        d = Math.hypot(px, pz);
      if (d < 5 + r) return true;
      const a = px * c.dx + pz * c.dz;
      if (a <= 0 || a > c.run + r) continue;
      if (Math.abs(px * c.dz - pz * c.dx) < a * c.half + r && y + it.h > c.y - 1.2 - a * 0.12) return true;
    }
    return false;
  };
  const proj = (c, p) => {
    if (L.project) return L.project({ aspect: 16 / 9, ...c }, p);
    const P = c.position;
    let f = [c.target[0] - P[0], c.target[1] - P[1], c.target[2] - P[2]],
      l = Math.hypot(...f);
    f = f.map((q) => q / l);
    let r = [-f[2], 0, f[0]];
    l = Math.hypot(...r) || 1;
    r = r.map((q) => q / l);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
      d = [p[0] - P[0], p[1] - P[1], p[2] - P[2]],
      z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2],
      t = Math.tan(((c.fovY || 50) * Math.PI) / 360);
    return [
      0.5 + (0.5 * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2])) / (z * t * (c.aspect || 1.78)),
      0.5 - (0.5 * (d[0] * u[0] + d[1] * u[1] + d[2] * u[2])) / (z * t),
      z,
    ];
  };
  const inView = (c, p) => {
    const q = proj(c, p);
    return q[2] > 0 && q[0] > 0.03 && q[0] < 0.97 && q[1] > 0 && q[1] < 1;
  };
  const views = Object.entries(L.views || {})
    .filter(
      ([k, v]) => v && v.position && !v.ortho && v.position[1] - Math.max(0, H(v.position[0], v.position[2])) < 40,
    )
    .map(([k, v]) => v);
  const seen = (x, y, z) => {
    let best = 1e9,
      cam = null;
    for (const c of fly) {
      const d = Math.hypot(c.position[0] - x, c.position[1] - y, c.position[2] - z) * zoom(c);
      if (d < best && inView(c, [x, y + 0.5, z])) {
        best = d;
        cam = c;
      }
    }
    return { d: fly.length ? best : 30, cam };
  };
  const clear = (c, x, z, own) => {
    const dx = c.position[0] - x,
      dz = c.position[2] - z,
      l = Math.hypot(dx, dz);
    for (const h of S.houses) {
      if (h === own || segD(h.b.x, h.b.z, x, z, c.position[0], c.position[2]) > Math.hypot(h.b.w, h.b.d) / 2) continue;
      for (let t = 0.5; t < Math.min(l, 60); t += 0.5)
        if (rDist(h.b, x + (dx / l) * t, z + (dz / l) * t, 0.2) <= 0) return false;
    }
    return true;
  };
  const closeView = (x, y, z) =>
    views.find((v) => Math.hypot(v.position[0] - x, v.position[2] - z) < 110 && inView(v, [x, y + 0.5, z]));
  const hideCams = {};
  for (const [kind, name] of Object.entries(HIDE)) {
    const cams = [];
    for (const s of L.shots || [])
      if (s && s.name === name) {
        for (const c of [s.from, s.mid, s.to]) if (c && c.position && c.target) cams.push(c);
        if (L.flight && isFinite(s.t0) && isFinite(s.t1))
          for (let t = s.t0 + 0.05; t < s.t1; t += 0.5) {
            const c = L.flight(t);
            if (c && c.position && c.target) cams.push(c);
          }
      }
    if (!cams.length) for (const c of fly) if (c.shot === name) cams.push(c);
    hideCams[kind] = (x, y, z) =>
      cams.length
        ? cams.some((c) => {
            const q = proj(c, [x, y + 0.5, z]);
            return q[2] > 0 && q[2] < 160 && q[0] > -0.1 && q[0] < 1.1 && q[1] > -0.1 && q[1] < 1.1;
          })
        : (L.buildings || []).some((b) => /^boathouse-h\d/.test(b.id) && Math.hypot(b.x - x, b.z - z) < 80);
  }
  const placed = [],
    out = [],
    used = {};
  const solidAt = (x, z) => {
    for (const h of S.houses) {
      const b = h.b;
      if (Math.abs(b.x - x) > 25 || Math.abs(b.z - z) > 25) continue;
      if (rDist(b, x, z, 0.45) <= 0) return true;
      const o = h.occ && h.occ();
      if (o ? o.hit(x, z) : rDist(b, x, z, 0.3) <= 0) return true;
    }
    for (const k of S.decks) if (rDist(k, x, z) <= 0) return true;
    for (const q of otherOcc)
      if (Math.abs(q.x - x) < q.r && Math.abs(q.z - z) < q.r) {
        const o = q.get();
        if (o && o.hit(x, z)) return true;
      }
    return false;
  };
  const foot = (it, m = 0, back = 0) => {
    const P = [],
      nx = Math.max(1, Math.ceil(it.w / 0.4)),
      nz = Math.max(1, Math.ceil(it.d / 0.4));
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++)
        P.push(toW(it, (i / nx - 0.5) * (it.w + 2 * m), -it.d / 2 - m + back + (j / nz) * (it.d + 2 * m - back)));
    return P;
  };
  const overlaps = (a, b, m) => foot(a, m).some((p) => rDist(b, p[0], p[1]) <= 0) || rDist(a, b.x, b.z) <= 0;
  const fits = (it, opt = {}) => {
    const F = FIT[it.kind] || {},
      r = Math.hypot(it.w, it.d) / 2;
    for (const q of placed)
      if (
        Math.abs(q.x - it.x) < 10 &&
        Math.abs(q.z - it.z) < 10 &&
        !(it.hung && q.y1 < it.y + 0.8) &&
        !(q.hung && it.y + it.h < q.y + 0.8) &&
        (overlaps(it, q, 0.12) || overlaps(q, it, 0.12))
      )
        return -1;
    for (const q of opt.mates || []) if (overlaps(it, q, 0.08) || overlaps(q, it, 0.08)) return -1;
    if (inSight(it, it.y)) return -1;
    if (hideCams[it.kind] && hideCams[it.kind](it.x, it.y, it.z)) return -1;
    if (F.hang && opt.wall) {
      for (const p of PR)
        if (Math.abs(p.x - it.x) < 20 && Math.abs(p.z - it.z) < 20 && rDist({ w: 1, d: 1, ...p }, it.x, it.z) < r + 0.3)
          return -1;
      for (const h of S.houses) if (h !== opt.on.h && rDist(h.b, it.x, it.z) < 0.3) return -1;
      for (const [x, z] of foot(it, 0.05))
        for (const q of otherOcc)
          if (Math.abs(q.x - x) < q.r && Math.abs(q.z - z) < q.r) {
            const o = q.get();
            if (o && o.top(x, z) > it.y + 0.6) return -1;
          }
      return 0;
    }
    if (it.deck) {
      const k = it.deck;
      for (const [x, z] of foot(it, 0.12)) {
        if (rDist(k, x, z, 0.1) > 0 || k.blocked(x, z)) return -1;
        for (const d of k.h.doors) {
          const [u, v] = toL(d, x, z);
          if (Math.abs(u) < Math.max(d.w / 2, 0.5) + 0.25 && v > -0.2 && v < d.run + 1) return -1;
        }
      }
      return 0;
    }
    for (const p of PR) {
      const gap = /cellar/.test(p.kind) ? 9 : /sign/.test(p.kind) ? 5 : /flag/.test(p.kind) ? 1.5 : 1.2;
      if (Math.abs(p.x - it.x) < 20 && Math.abs(p.z - it.z) < 20 && rDist({ w: 1, d: 1, ...p }, it.x, it.z) < r + gap)
        return -1;
    }
    for (const t of plants)
      if (Math.hypot(t.x - it.x, t.z - it.z) < r + (t.h > 3 ? Math.max(1.2, (t.r || 2) * 0.5) : (t.r || 1) + 0.3))
        return -1;
    for (const h of S.houses)
      if ((h.b.kind === 'chapel' || h.b.kind === 'lighthouse') && rDist(h.b, it.x, it.z) < 15) return -1;
    if (pathD(it.x, it.z) < r + 0.5 && foot(it, 0.5).some((p) => pathD(p[0], p[1]) < 0)) return -1;
    let lo = 1e9,
      hi = -1e9;
    const P = opt.wall ? foot(it, 0, Math.min(it.d * 0.8, Math.max(0, 0.28 - (F.back ?? 0.15)))) : foot(it, 0.15);
    for (let i = 0; i < P.length; i++) {
      const [x, z] = P[i],
        y = H(x, z);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      if (y < (opt.minH ?? 0.5) && !F.hang) return -1;
      if (solidAt(x, z) || inLane(x, z)) return -1;
      for (const j of J) if (segD(x, z, j.x0, j.z0, j.x1, j.z1) < (j.w || 2) / 2 + 0.6) return -1;
    }
    for (const [x, z] of [[it.x, it.z], ...foot(it, 0.6).filter((_, i) => i % 2 === 0)]) {
      const c = cover(x, z);
      if ((c.path || 0) > 0.15) return -1;
      if (!opt.wall && ((c.forest || 0) > 0.25 || (c.shrub || 0) > 0.3)) return -1;
      if (opt.grass && (c.rock || 0) > 0.8) return -1;
    }
    const spread = hi - lo;
    if (spread > (F.slope ?? 0.25) * Math.max(it.w, it.d) + 0.08) return -1;
    if (!opt.wall && it.h > 1.4 && L.clearance && L.clearance(it.x, it.z) < hi + it.h) return -1;
    return spread;
  };
  const hangAt = (W, u) => {
    const x = W.x + W.ux * u + W.nx * 0.4,
      z = W.z + W.uz * u + W.nz * 0.4;
    let y = H(x, z);
    if (W.skirt < 0) {
      y = Math.max(y, 0.3);
      for (const k of S.decks) if (rDist(k, x, z) < 0.2) y = Math.max(y, k.y);
      for (const j of J) if (segD(x, z, j.x0, j.z0, j.x1, j.z1) < (j.w || 2) / 2 + 0.3) y = Math.max(y, j.y || 0.8);
      return Math.max(y - W.y, W.skirt - 0.9);
    }
    return Math.max(0, y - W.y);
  };
  const onWall = (W, u, it) => {
    const F = FIT[it.kind] || {},
      a = u - it.w / 2,
      b = u + it.w / 2;
    const edge = F.hang ? 0.12 : 0.2;
    if (a < edge || b > W.w - edge) return false;
    const x = W.x + W.ux * u + W.nx * 0.4,
      z = W.z + W.uz * u + W.nz * 0.4;
    const gy = F.hang ? hangAt(W, u) : H(x, z) - W.y;
    if (gy < -1.0 - (F.hang ? 1.5 : 0)) return false;
    const room = Math.min(W.top(a), W.top(b), W.top(u)) - gy - 0.12;
    if ((it.kind === 'wall-gear' || it.kind === 'oars') && room < it.h && room > it.h - (F.hang ? 0.55 : 0.4))
      it.h = room;
    if (it.kind === 'ladder' && room < it.h && room > 2.3) it.h = room;
    if (it.kind === 'woodpile')
      for (const p of W.ops)
        if (p.kind === 'window' && b > p.x0 - 0.18 && a < p.x1 + 0.18 && p.y0 - gy - 0.35 >= 0.8)
          it.h = Math.min(it.h, p.y0 - gy - 0.35);
    const y0 = gy + (F.hang ? F.hang + it.h - 1.9 : 0),
      y1 = gy + it.h;
    if (
      (it.kind === 'wall-gear' || it.kind === 'oars' || it.kind === 'ladder' || it.kind === 'woodpile') &&
      room < it.h - 0.01
    )
      return false;
    for (const p of W.ops) {
      const door = p.kind === 'door' || p.kind === 'gate' || p.kind === 'open',
        m = door ? (F.hang ? 0.15 : 0.7) : it.kind === 'wall-gear' ? 0.05 : 0.18;
      if (b > p.x0 - m && a < p.x1 + m && (door || (y1 > p.y0 - 0.15 && y0 < p.y1 + 0.1))) return false;
    }
    return true;
  };
  const size = (it) => {
    const I = INFO[it.kind];
    it.w = it.w || I.w;
    it.d = it.d || I.d;
    it.h = it.h || I.h;
    return it;
  };
  const wallBacked = (it) => lib.AGAINST_WALL.has(it.kind) || (it.lz !== undefined && it.lz < 0.6);
  const lay = (members, F, opt = {}) => {
    const got = [];
    for (let i = 0; i < members.length; i++) {
      const mb = members[i],
        mir = F.mir || 1,
        lx = mb.x * mir,
        lz = mb.z;
      let it = null;
      const tries =
        i === 0
          ? [[0, 0]]
          : [
              [0, 0],
              [0.4, 0.2],
              [-0.4, 0.2],
              [0, 0.6],
              [-2 * lx, 0.1],
              [0.8, 0.5],
              [-0.8, 0.5],
              [1.4, 0.3],
              [-1.4, 0.3],
              [0.3, 1.2],
              [-2 * lx - 0.6, 0.4],
            ];
      for (const [dx, dz] of tries) {
        const c = size({ ...mb, lx: lx + dx, lz: lz + dz });
        const backed = F.wall && wallBacked({ ...c, lz });
        if (backed) {
          const fit = FIT[c.kind] || {};
          c.lz = (fit.back ?? 0.15) + c.d / 2;
          c.rotY = F.rotY;
          if (!onWall(F.wall, F.u + c.lx, c)) continue;
        } else c.rotY = F.rotY + (mir < 0 ? -mb.rotY : mb.rotY) + (c.kind === 'deck-chair' && mir < 0 ? Math.PI : 0);
        if (F.wall && !backed && lib.AGAINST_WALL.has(c.kind)) continue;
        [c.x, c.z] = toW(F, c.lx, c.lz);
        c.y = H(c.x, c.z);
        if (backed && (FIT[c.kind] || {}).hang) {
          c.y = F.wall.y + hangAt(F.wall, F.u + c.lx);
          c.hung = true;
        }
        const s = fits(c, { ...opt, mates: got, wall: backed, on: F.wall, grass: opt.grass && i === 0 });
        if (s >= 0) {
          c.spread = s;
          it = c;
          break;
        }
      }
      if (it) got.push(it);
      else if (i === 0) return null;
    }
    return got;
  };
  const commit = (name, items, house) => {
    items.forEach((it, i) => {
      it.id = `dress-${out.length}-${name}-${i}`;
      placed.push({
        x: it.x,
        y: it.y,
        y1: it.y + it.h,
        hung: it.hung,
        z: it.z,
        rotY: it.rotY,
        w: it.ends ? 2.1 : it.w,
        d: it.d,
      });
      it.deck = !!it.deck;
      delete it.lx;
      delete it.lz;
      delete it.spread;
    });
    used[name] = (used[name] || 0) + 1;
    const c = { name, house, x: items[0].x, y: items[0].y, z: items[0].z, items };
    out.push(c);
    return c;
  };
  const open = (name) => CLUSTERS[name] && (used[name] || 0) < (CAP[name] ?? 2) * Math.max(1, dens);
  const tryWall = (h, name, R, opt) => {
    const members = lib.cluster(name, Math.floor(R() * 1e5), false, opt.extra);
    const main = size({ ...members[0] });
    let best = null;
    const sizes =
      main.kind === 'woodpile'
        ? [{}, { w: 1.3, h: 1.0 }]
        : main.kind === 'wall-gear'
          ? [{}, { w: 0.8, style: 'ring' }]
          : [{}];
    for (const sz of sizes) {
      if (best) break;
      Object.assign(main, sz);
      Object.assign(members[0], sz);
      const walls = opt.walls || h.walls;
      for (const W of walls) {
        const hasDoor = W.ops.some((p) => p.kind !== 'window' && p.kind !== 'vent' && p.y0 < 1);
        if (opt.side === 'back' && hasDoor && W.w < 5) continue;
        const lit = W.nx * sx + W.nz * sz,
          face = opt.cam
            ? (() => {
                const dx = opt.cam.position[0] - W.x,
                  dz = opt.cam.position[2] - W.z,
                  l = Math.hypot(dx, dz) || 1;
                return (W.nx * dx + W.nz * dz) / l;
              })()
            : 0;
        const em = opt.hero ? 0.15 : 0.25,
          span = W.w - main.w - 2 * em;
        if (span < 0) continue;
        const n = Math.min(opt.hero ? 30 : 10, Math.ceil(span / (opt.hero ? 0.25 : 0.5)) + 1),
          off = R();
        for (let k = 0; k < n; k++) {
          const u = main.w / 2 + em + span * ((k + off) / n);
          if (!onWall(W, u, { ...main })) continue;
          const F = {
            x: W.x + W.ux * u,
            z: W.z + W.uz * u,
            rotY: yawOf(W.nx, W.nz),
            wall: W,
            u,
            mir: R() < 0.5 ? 1 : -1,
          };
          const got = lay(members, F, opt);
          if (!got) continue;
          let sc =
            got.length * (opt.hero ? 0.5 : 1.5) +
            face * (opt.hero ? 8 : 2.5) -
            (opt.side === 'back' && hasDoor ? 1.5 : 0) +
            (opt.sunny ? lit * 1.5 : 0) +
            R() * 1.5 -
            got[0].spread * 3;
          if (opt.corner) sc -= Math.min(u, W.w - u) * 0.6;
          if (opt.hero && opt.cam && !clear(opt.cam, F.x + W.nx * 0.4, F.z + W.nz * 0.4, W.h)) sc -= 20;
          if (main.kind === 'woodpile') sc += (got[0].h - main.h) * 4;
          if (opt.near) sc -= Math.hypot(F.x - opt.near.x, F.z - opt.near.z) * 0.5;
          if (opt.view && SHOWY.has(name)) {
            const dx = opt.view.position[0] - W.x,
              dz = opt.view.position[2] - W.z;
            sc -= (3 * (W.nx * dx + W.nz * dz)) / (Math.hypot(dx, dz) || 1);
          }
          if (!best || sc > best.sc) best = { sc, got };
        }
      }
    }
    return best && best.got;
  };
  const tryYard = (h, name, R, opt) => {
    const members = lib.cluster(name, Math.floor(R() * 1e5), false, opt.extra),
      b = h.b;
    let best = null;
    const d0 = opt.near ||
      h.doors[h.doors.length - 1] || { x: b.x, z: b.z, nx: Math.sin(b.rotY || 0), nz: Math.cos(b.rotY || 0) };
    for (let k = 0; k < 36; k++) {
      const a = yawOf(d0.nx, d0.nz) + R.jit(opt.arc ?? 1.6),
        r = R.range(opt.r0 ?? 2.5, opt.r1 ?? 7);
      const x = d0.x + Math.sin(a) * r,
        z = d0.z + Math.cos(a) * r;
      if (rDist(b, x, z) < (opt.gap ?? 1.5)) continue;
      let rot = (b.rotY || 0) + (R() < 0.3 ? Math.PI / 2 : 0) + R.jit(0.25);
      if (Math.sin(rot) * sx + Math.cos(rot) * sz < 0) rot += Math.PI;
      const got = lay(members, { x, z, rotY: rot, mir: R() < 0.5 ? 1 : -1 }, opt);
      if (!got) continue;
      let sc = got.length + R() - got[0].spread * 6 - Math.abs(r - (opt.r0 ?? 2.5) - 1.5) * 0.3;
      const ux = x - b.x,
        uz = z - b.z,
        l = Math.hypot(ux, uz) || 1;
      if (opt.sunny) sc += ((ux * sx + uz * sz) / l) * 1.5;
      if (opt.cam && opt.show) sc += inView(opt.cam, [x, got[0].y + 0.5, z]) && clear(opt.cam, x, z, null) ? 4 : 0;
      if (opt.view && SHOWY.has(name)) {
        const dx = opt.view.position[0] - b.x,
          dz = opt.view.position[2] - b.z;
        sc -= (2.5 * (ux * dx + uz * dz)) / (l * (Math.hypot(dx, dz) || 1));
      }
      if (!best || sc > best.sc) best = { sc, got };
    }
    return best && best.got;
  };
  const onDeck = (h, k, R) => {
    k.blocked = k.blocked || deckBlockers(k.ob, k);
    const boat = h.b.kind !== 'cottage',
      seed = Math.floor(R() * 1e5);
    const accent = lib.cluster(boat ? 'landing' : 'coffee-spot', seed)[0].accent;
    const long = Math.max(k.w, k.d),
      short = Math.min(k.w, k.d),
      turn = k.d > k.w ? Math.PI / 2 : 0;
    const want = [];
    if (boat) want.push({ kind: 'crates', w: 1.5, d: 0.7, style: 'wood' }, { kind: 'rope' }, { kind: 'bucket' });
    else {
      if (short >= 2.2 && long >= 3.6) want.push({ kind: 'table', style: 'picnic', w: 1.6, d: 1.6 });
      else if (short >= 2.0 && long >= 3.2)
        want.push({ kind: 'table', style: 'chairs', w: 1.1, d: 1.6, compact: true });
      else if (short >= 1.5 && long >= 3.4) want.push({ kind: 'table', style: 'chairs', w: 1.0, d: 0.9, ends: true });
      else want.push({ kind: 'bench', w: 1.4, d: 0.5, h: 0.8 });
      want.push({ kind: 'flower-pots', w: 0.8, d: 0.4, n: 2 });
      if (long > 5 && short > 2.5) want.push({ kind: 'deck-chair' });
    }
    const got = [];
    want.forEach((w, i) => {
      let best = null;
      for (const t of [0, Math.PI / 2])
        for (let u = -k.w / 2 + 0.4; u <= k.w / 2 - 0.4; u += 0.25)
          for (let v = -k.d / 2 + 0.35; v <= k.d / 2 - 0.3; v += 0.25) {
            const it = size({
              ...w,
              accent,
              seed: seed + i * 13,
              deck: k,
              rotY: k.rotY + (w.kind === 'bench' ? 0 : turn + t),
            });
            if (w.ends) it.w = 2.1;
            [it.x, it.z] = toW(k, u, v);
            it.y = k.y;
            let sc = -Math.abs(Math.abs(u) - k.w / 2) * 0.2 + (t ? -0.3 : 0);
            for (const d of h.doors) sc += Math.min(4, Math.hypot(d.x - it.x, d.z - it.z)) * 0.5;
            if (w.kind === 'bench' || i > 0) sc -= v * 0.8;
            else sc -= Math.abs(v) * 0.8;
            if (got.length) sc -= Math.hypot(got[0].x - it.x, got[0].z - it.z) * 0.4;
            if (best && sc <= best.sc) continue;
            if (fits(it, { mates: got }) >= 0) best = { sc, it };
          }
      if (best) {
        if (w.ends) best.it.w = w.w;
        got.push(best.it);
      }
    });
    return got.length ? got : null;
  };
  const order = S.houses
    .filter((h) => h.b.kind !== 'chapel' && h.b.kind !== 'lighthouse')
    .map((h) => {
      const b = h.b,
        y = b.y ?? H(b.x, b.z);
      Object.assign(h, { see: seen(b.x, y, b.z), view: closeView(b.x, y, b.z) });
      return h;
    })
    .sort((p, q) => p.see.d - q.see.d);
  const groups = new Map();
  for (const h of order) {
    const g = h.b.group || h.b.id;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(h);
  }
  const crowded = (x, z, r) => out.some((c) => Math.hypot(c.x - x, c.z - z) < r);
  for (const parts of groups.values()) {
    const h = parts.find((p) => p.b.id === p.b.group) || parts.find((p) => p.doors.length) || parts[0],
      b = h.b;
    const R = makeRng((hashStr('dress' + b.id) % 100000) + 1);
    const walls = parts.flatMap((p) => p.walls),
      area = parts.reduce((s, p) => s + p.b.w * p.b.d, 0);
    const near = h.see.d < 70,
      far = h.see.d > 110;
    const base = { walls, cam: h.see.cam, view: h.view };
    const roll = R(),
      roll2 = R();
    if (QUIET[b.id] === 0) continue;
    let n = 0;
    for (const p of parts)
      for (const k of p.decks) {
        if (n || R() > 0.9 * dens) continue;
        const got = onDeck(p, k, R);
        if (got) {
          commit('deck', got, b.id);
          n++;
        }
      }
    const pickFrom = (list) => {
      const L2 = list.filter(([nm]) => open(nm));
      let tot = L2.reduce((s, e) => s + e[1], 0);
      const res = [];
      while (L2.length) {
        let r = R() * tot,
          i = 0;
        while (i < L2.length - 1 && (r -= L2[i][1]) > 0) i++;
        res.push(L2[i]);
        tot -= L2[i][1];
        L2.splice(i, 1);
      }
      return res;
    };
    const attempt = (list, max = 4) => {
      for (const [nm, , opt] of pickFrom(list).slice(0, max)) {
        const O = { ...base, ...(opt || {}) };
        if (O.skip) {
          R();
          continue;
        }
        const got = CLUSTERS[nm].wall ? tryWall(h, nm, R, O) : tryYard(h, nm, R, O);
        if (
          got &&
          (got.length > 1 ||
            O.hero ||
            CLUSTERS[nm].items.length < 3 ||
            nm === 'coffee-spot' ||
            nm === 'wood-cutting') &&
          (O.hero || !crowded(got[0].x, got[0].z, 6))
        ) {
          commit(nm, got, b.id);
          n++;
          return true;
        }
      }
      return false;
    };
    const shore = { minH: 0.35 };
    const k = (near ? 1.1 : far ? 0.55 : 0.75) * dens * (h.view ? 0.6 : 1);
    if (b.kind === 'boathouse') {
      if (HERO[b.id] && h.see.cam && attempt([['boathouse-wall', 1, { ...shore, hero: true, extra: HERO[b.id] }]])) {
      } else if (roll < 1.2 * Math.max(k, 0.8 * dens))
        attempt([
          ['boathouse-wall', 5, shore],
          ['shore-gear', 1, shore],
        ]);
      const show = !!HERO[b.id];
      const noTable = /^boathouse-h\d/.test(b.id) || hideCams['cleaning-table'](b.x, b.y || 0, b.z);
      if (roll2 < 0.9 * Math.max(k, 0.7 * dens))
        attempt([
          ['net-mending', 2, { ...shore, show, r0: 2, r1: 9, arc: 3.2, gap: 1 }],
          ['fish-cleaning', show ? 0.3 : 2, { ...shore, show, r0: 2, r1: 9, arc: 3.2, gap: 1, skip: noTable }],
          ['net-drying', show ? 4 : 2, { show, minH: 0.6, r0: 5, r1: 13, arc: 3.2, gap: 3 }],
        ]);
    } else if (b.kind === 'shed') {
      if (area < 11 || roll > 0.7 * k) continue;
      if (coast(b.x, b.z) < 22)
        attempt([
          ['shore-gear', 2, shore],
          ['boathouse-wall', 1.5, shore],
          ['net-mending', 1, { ...shore, r0: 2, r1: 5, arc: 3.2 }],
        ]);
      else
        attempt([
          ['wood-cutting', 6, { side: 'back' }],
          ['repairs', 1.5, { side: 'back' }],
          ['rain-corner', 0.5, { corner: true }],
        ]);
    } else {
      const door = h.doors[h.doors.length - 1];
      if (!n && roll < 0.85 * k)
        attempt([
          ['coffee-spot', 5, { sunny: true, grass: true, r0: 3, r1: 8, arc: 2.2 }],
          ['doorstep', 1.5, { near: door, sunny: true }],
          ['rest', 1, { near: door, sunny: true }],
        ]);
      if (roll2 < 0.5 * k)
        attempt([
          ['wash-day', 1.5, { sunny: true, r0: 5, r1: 10, arc: 2.6, gap: 3 }],
          ['well-side', 1.2, { r0: 5, r1: 10, arc: 3, gap: 3 }],
          ['rain-corner', 1, { side: 'back', corner: true }],
          ['wood-cutting', 2, { side: 'back' }],
          ['doorstep', 1, { near: door, sunny: true }],
        ]);
    }
  }
  const js = J.map((j) => ({ j, s: seen(j.x0, H(j.x0, j.z0), j.z0) })).sort((p, q) => p.s.d - q.s.d);
  for (const { j, s } of js) {
    if (!open('landing') || s.d > 110) break;
    const R = makeRng((hashStr('dress' + (j.id || j.x0)) % 100000) + 1);
    if (R() > 0.6 * dens || crowded(j.x0, j.z0, 12)) continue;
    const l = Math.hypot(j.x1 - j.x0, j.z1 - j.z0) || 1,
      ux = (j.x1 - j.x0) / l,
      uz = (j.z1 - j.z0) / l;
    const members = lib.cluster('landing', Math.floor(R() * 1e5));
    for (let k = 0; k < 16; k++) {
      const sd = k % 2 ? 1 : -1,
        back = R.range(1, 5) + (H(j.x0, j.z0) < 0 ? 3 : 0),
        side = (j.w || 2) / 2 + R.range(1.8, 4);
      const got = lay(
        members,
        {
          x: j.x0 - ux * back - uz * sd * side,
          z: j.z0 - uz * back + ux * sd * side,
          rotY: yawOf(ux, uz) + R.jit(0.4),
          mir: sd,
        },
        { minH: 0.35 },
      );
      if (got && got.length > 1) {
        commit('landing', got, j.id);
        break;
      }
    }
  }
  return out;
}

export function dressVillage(world, layout, h, build, lib) {
  const list = scatter(layout, lib, h || {}, world);
  const make = (g, spec, ctx) => {
    let far = 0,
      d0 = 0,
      d1 = 0;
    for (const it of spec.items) {
      const c = Math.cos(it.rotY),
        s = Math.sin(it.rotY),
        dx = it.x - spec.x,
        dy = it.y - spec.y,
        dz = it.z - spec.z;
      const rot = (v) => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
      const sub = {
        ...ctx,
        seed: it.seed,
        y: it.y,
        ground:
          it.deck || it.hung ? () => 0 : (x, z) => layout.height(it.x + x * c + z * s, it.z - x * s + z * c) - it.y,
        cover: (x, z) => (ctx.cover ? ctx.cover(dx + x * c + z * s, dz - x * s + z * c) : {}),
        sun: ctx.sun && rot(ctx.sun),
        wind:
          ctx.wind && ctx.wind.dir
            ? {
                ...ctx.wind,
                dir: [ctx.wind.dir[0] * c - ctx.wind.dir[1] * s, ctx.wind.dir[0] * s + ctx.wind.dir[1] * c],
              }
            : ctx.wind,
        toWorld: (p) => [it.x + p[0] * c + p[2] * s, it.y + p[1], it.z - p[0] * s + p[2] * c],
        fromWorld: (p) => {
          const q = rot([p[0] - it.x, p[1] - it.y, p[2] - it.z]);
          return q;
        },
      };
      g.push(chain(T(dx, dy, dz), RY(it.rotY)));
      const r = build(g, it, sub) || {};
      g.pop();
      far = Math.max(far, r.maxDist || 200);
      const ld = r.lodDist || [20, 70];
      d0 = Math.max(d0, ld[0]);
      d1 = Math.max(d1, ld[1]);
    }
    return { maxDist: Math.max(far, 160), lodDist: [Math.max(d0, 28), Math.max(d1, 90)], noVolume: true };
  };
  const fn = h && h.safe ? h.safe('dress', make, () => ({})) : make;
  for (const c of list) {
    const id = `dress-${c.house}-${c.name}`;
    world.add(
      id,
      fn,
      { id, kind: 'cluster', x: c.x, y: c.y, z: c.z, items: c.items },
      { x: c.x, y: c.y, z: c.z, rotY: 0 },
      { noVolume: true },
    );
  }
  world.dressed = list;
  return list;
}
