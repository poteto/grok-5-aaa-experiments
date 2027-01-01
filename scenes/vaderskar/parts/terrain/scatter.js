import { rng, hash, vnoise, ss } from './util.js';
import { nearPatches } from './near.js';

class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.uv = [];
    this.e = [];
    this.i = [];
    this.ex = [0, 0, 0, 0];
  }
  v(p, n, c, uv = [0, 0]) {
    const l = Math.hypot(...n) || 1;
    this.p.push(...p);
    this.n.push(n[0] / l, n[1] / l, n[2] / l);
    this.c.push(c[0], c[1], c[2], c[3] ?? 1);
    this.uv.push(...uv);
    this.e.push(...this.ex);
    return this.p.length / 3 - 1;
  }
  t(a, b, c) {
    this.i.push(a, b, c);
  }
  build() {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      colors: new Float32Array(this.c),
      uvs: new Float32Array(this.uv),
      extra: new Float32Array(this.e),
      indices: new Uint32Array(this.i),
    };
  }
}
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function flat(g, a, b, c, ctr, col, uvf) {
  let n = cross(sub(b, a), sub(c, a));
  let B = b,
    C = c,
    cb = col[1],
    cc = col[2];
  const m = [(a[0] + b[0] + c[0]) / 3 - ctr[0], (a[1] + b[1] + c[1]) / 3 - ctr[1], (a[2] + b[2] + c[2]) / 3 - ctr[2]];
  if (dot(n, m) < 0) {
    n = n.map((q) => -q);
    B = c;
    C = b;
    cb = col[2];
    cc = col[1];
  }
  n = norm(n);
  const i0 = g.v(a, n, col[0], uvf(a, n));
  g.v(B, n, cb, uvf(B, n));
  g.v(C, n, cc, uvf(C, n));
  g.t(i0, i0 + 1, i0 + 2);
}

function dome(g, R, cx, cz, r, h, seg, ring, lump, col, y0 = 0) {
  const ph = [R() * 6, R() * 6, R() * 6],
    base = g.p.length / 3,
    sd = (R() * 1000) | 0;
  for (let j = 0; j <= ring; j++)
    for (let i = 0; i <= seg; i++) {
      const ii = i % seg,
        a = (ii / seg) * 6.2832,
        t = j / ring,
        el = t * 1.5708;
      const w =
        1 +
        lump * (Math.sin(a * 2 + ph[0]) * 0.5 + Math.sin(a * 3 + ph[1]) * 0.35 + Math.sin(a * 5 + ph[2]) * 0.25) +
        (j < ring ? (hash(ii, j, sd) - 0.5) * 0.25 : 0);
      const rr = Math.cos(el) * r * w,
        y = y0 + (j === 0 ? -0.3 * h : Math.sin(el) * h * (1 + (w - 1) * 0.6));
      const x = cx + Math.cos(a) * rr,
        z = cz + Math.sin(a) * rr;
      const k = 0.8 + 0.4 * hash(ii, j, sd + 7);
      g.v(
        [x, y, z],
        [
          ((Math.cos(a) * Math.cos(el) * h) / r) * 1.6,
          Math.sin(el) + 0.2,
          ((Math.sin(a) * Math.cos(el) * h) / r) * 1.6,
        ],
        [col[0] * k, col[1] * k, col[2] * k, 0.4 + 0.6 * t],
      );
    }
  for (let j = 0; j < ring; j++)
    for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i,
        b = a + 1,
        c = a + seg + 1,
        d = c + 1;
      g.t(a, c, b);
      if (j < ring - 1) g.t(b, c, d);
    }
}
function spike(g, o, d, len, w, c0, c1) {
  const s = norm(Math.abs(d[1]) < 0.95 ? [-d[2], 0, d[0]] : [1, 0, 0]).map((v) => v * w);
  const n = [d[0] * 0.5, d[1] + 0.6, d[2] * 0.5];
  const a = g.v([o[0] - s[0], o[1], o[2] - s[2]], n, c0),
    b = g.v([o[0] + s[0], o[1], o[2] + s[2]], n, c0),
    c = g.v([o[0] + d[0] * len, o[1] + d[1] * len, o[2] + d[2] * len], n, c1);
  g.t(a, b, c);
}

function mossGeo(seed, lod) {
  const R = rng(seed),
    g = new Geo();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28,
      d = i ? 0.3 + R() * 0.55 : 0,
      r = i ? 0.18 + R() * 0.25 : 0.45,
      k = 0.7 + R() * 0.55,
      hh = r * (0.3 + R() * 0.2);
    if (lod && i > 2) continue;
    dome(g, R, Math.cos(a) * d, Math.sin(a) * d, lod && i ? r * 1.3 : r, hh, lod ? 6 : 9, lod ? 2 : 3, 0.3, [
      k,
      k,
      k * 0.95,
    ]);
  }
  if (!lod)
    for (let i = 0; i < 36; i++) {
      const a = R() * 6.28,
        d = Math.sqrt(R()) * 0.6,
        y = 0.16 * Math.sqrt(Math.max(0, 1 - d * d * 2.5));
      g.ex = [Math.cos(a) * d, y * 0.8, Math.sin(a) * d, 0.3 + R() * 0.7];
      spike(
        g,
        [Math.cos(a) * d, y * 0.8, Math.sin(a) * d],
        norm([Math.cos(a) * d + (R() - 0.5), 1, Math.sin(a) * d + (R() - 0.5)]),
        0.1 + R() * 0.08,
        0.03,
        [0.7, 0.7, 0.7, 0.6],
        [1.3, 1.25, 1.1, 1],
      );
    }
  return g.build();
}
function cladoniaGeo(seed, lod) {
  const R = rng(seed),
    g = new Geo();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28,
      d = Math.sqrt(R()) * 0.65,
      r = 0.25 + R() * 0.15,
      y = 0.3 * (1 - d * d),
      k = 0.85 + R() * 0.3;
    if (lod && i > 3) continue;
    dome(g, R, Math.cos(a) * d, Math.sin(a) * d, lod ? r * 1.4 : r, r * 0.9, lod ? 5 : 6, 2, 0.3, [k, k, k], y * 0.6);
  }
  return g.build();
}

function blade(g, o, dir, h, lean, w, c0, c1, segs, rank, pw = 1) {
  g.ex = [o[0], o[1], o[2], rank];
  let prev = null;
  const nn = [dir[0] * 0.5, 1, dir[1] * 0.5];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs,
      q = lean * t * t * h,
      y = o[1] + h * t * (1 - 0.3 * Math.min(lean, 1.2) * t),
      ww = w * (1 - t * 0.8);
    const x = o[0] + dir[0] * q,
      z = o[2] + dir[1] * q,
      ao = 0.3 + 0.7 * t;
    const tc = pw === 1 ? t : Math.pow(t, pw);
    const cc = [c0[0] + (c1[0] - c0[0]) * tc, c0[1] + (c1[1] - c0[1]) * tc, c0[2] + (c1[2] - c0[2]) * tc, ao];
    if (s === segs) {
      const v = g.v([x, y, z], nn, cc);
      g.t(prev[0], prev[1], v);
      break;
    }
    const v0 = g.v([x - dir[1] * ww, y, z + dir[0] * ww], nn, cc),
      v1 = g.v([x + dir[1] * ww, y, z - dir[0] * ww], nn, cc);
    if (prev) {
      g.t(prev[0], prev[1], v1);
      g.t(prev[0], v1, v0);
    }
    prev = [v0, v1];
  }
  g.ex = [0, 0, 0, 0];
}

function sedumGeo(seed, lod) {
  const R = rng(seed),
    g = new Geo();
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28,
      d = Math.sqrt(R()) * 1.0,
      x = Math.cos(a) * d,
      z = Math.sin(a) * d,
      h = (0.12 + R() * 0.22) * (1.2 - d * 0.5),
      b = R() * 6.28,
      k = 0.7 + R() * 0.6,
      t = R();
    const c = t < 0.8 ? [k, k, k] : t < 0.93 ? [1.15 * k, 1.45 * k, 1.5 * k] : [0.65 * k, 1.2 * k, 0.8 * k];
    const keep = i < 10;
    if (lod && !keep) continue;
    blade(
      g,
      [x, -0.05, z],
      [Math.cos(b), Math.sin(b)],
      t < 0.8 ? h : h * 1.3,
      0.8,
      lod ? 0.09 : 0.04,
      [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5],
      [c[0] * 1.2, c[1] * 1.2, c[2] * 1.2],
      1,
      keep ? 0 : 0.2 + (i / n) * 0.8,
    );
  }
  return g.build();
}

function chunk(g, R, c, size, thick, yaw, tilt, col, seg = 7, uvOff = [0, 0]) {
  const asp = 0.45 + R() * 0.4,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const ring = [];
  let a = R() * 6.28;
  for (let i = 0; i < seg; i++) {
    a += (6.2832 / seg) * (0.6 + R() * 0.8);
    const r = 0.7 + R() * 0.4;
    ring.push([Math.cos(a) * r, Math.sin(a) * r * asp]);
  }
  const W = (u, v, y) => {
    const X = u * size,
      Z = v * size;
    return [c[0] + X * cy - Z * sy, c[1] + y + tilt[0] * X + tilt[1] * Z, c[2] + X * sy + Z * cy];
  };
  const top = ring.map(([u, v]) => {
    const s = 0.8 + R() * 0.15;
    return W(u * s, v * s, thick * (0.85 + R() * 0.3));
  });
  const mid = ring.map(([u, v]) => W(u, v, thick * (0.3 + R() * 0.3)));
  const bot = ring.map(([u, v]) => W(u * 0.95, v * 0.95, -thick * 0.8 - size * 0.2));
  const ctr = W((R() - 0.5) * 0.5, (R() - 0.5) * 0.3, thick * 1.12);
  const inside = W(0, 0, -thick * 0.5);
  const uvf = () => uvOff;
  const C = (k, ao) => [col[0] * k, col[1] * k, col[2] * k, ao];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg,
      k = 0.85 + R() * 0.3;
    flat(g, top[i], top[j], ctr, inside, [C(1, 1), C(1, 1), C(1, 1)], uvf);
    flat(g, mid[i], mid[j], top[j], inside, [C(k, 0.75), C(k, 0.75), C(k, 1)], uvf);
    flat(g, mid[i], top[j], top[i], inside, [C(k, 0.75), C(k, 1), C(k, 1)], uvf);
    flat(g, bot[i], bot[j], mid[j], inside, [C(k * 0.8, 0.3), C(k * 0.8, 0.3), C(k, 0.75)], uvf);
    flat(g, bot[i], mid[j], mid[i], inside, [C(k * 0.8, 0.3), C(k, 0.75), C(k * 0.8, 0.3)], uvf);
  }
}

function sheet(g, R, c, size, thick, yaw, tilt, col, uvOff) {
  const asp = 0.4 + R() * 0.35,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const ring = [];
  const corners = 4 + ((R() * 2.5) | 0);
  let a = R() * 6.28;
  const arc = (R() * corners) | 0;
  const P = [];
  for (let i = 0; i < corners; i++) {
    a += (6.2832 / corners) * (0.65 + R() * 0.7);
    const r = 0.8 + R() * 0.4;
    P.push([Math.cos(a) * r, Math.sin(a) * r * asp]);
  }
  for (let i = 0; i < corners; i++) {
    const p = P[i],
      q = P[(i + 1) % corners];
    ring.push(p);
    const m = i === arc ? 4 : 2;
    for (let j = 1; j <= m; j++) {
      const t = j / (m + 1),
        bow = i === arc ? 1 + 0.18 * Math.sin(t * 3.14) - R() * 0.04 : 0.95 + R() * 0.06;
      ring.push([(p[0] + (q[0] - p[0]) * t) * bow, (p[1] + (q[1] - p[1]) * t) * bow]);
    }
  }
  const W = (u, v, y) => {
    const X = u * size,
      Z = v * size;
    return [c[0] + X * cy - Z * sy, c[1] + y + tilt[0] * X + tilt[1] * Z, c[2] + X * sy + Z * cy];
  };
  const top = ring.map(([u, v]) => W(u * 0.97, v * 0.97, thick));
  const mid = ring.map(([u, v]) => W(u, v, thick - 0.004));
  const bot = ring.map(([u, v]) => W(u * 0.96, v * 0.96, -thick - size * 0.25));
  const ctr = W(0, 0, thick + 0.002),
    inside = W(0, 0, -thick * 0.5);
  const uvf = () => uvOff,
    C = (k, ao) => [col[0] * k, col[1] * k, col[2] * k, ao];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length,
      k = 0.75 + R() * 0.25;
    flat(g, top[i], top[j], ctr, inside, [C(1, 1), C(1, 1), C(1, 1)], uvf);
    flat(g, mid[i], mid[j], top[j], inside, [C(k, 0.9), C(k, 0.9), C(k, 1)], uvf);
    flat(g, mid[i], top[j], top[i], inside, [C(k, 0.9), C(k, 1), C(k, 1)], uvf);
    flat(g, bot[i], bot[j], mid[j], inside, [C(k * 0.35, 0.05), C(k * 0.35, 0.05), C(k * 0.6, 0.5)], uvf);
    flat(g, bot[i], mid[j], mid[i], inside, [C(k * 0.35, 0.05), C(k * 0.6, 0.5), C(k * 0.35, 0.05)], uvf);
  }
}
function stoneGeo(seed, flatness, lod) {
  const R = rng(seed),
    g = new Geo();
  chunk(g, R, [0, 0, 0], 1, flatness, 0, [(R() - 0.5) * 0.2, (R() - 0.5) * 0.2], [1, 1, 1], lod ? 5 : 7);
  return g.build();
}

function tuftGeo(seed, lod) {
  const R = rng(seed),
    g = new Geo();
  const n = 48,
    keepN = 18;
  const lean0 = R() * 6.28,
    dryness = 0.25 + R() * 0.55;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28,
      d = Math.sqrt(R()) * 0.3,
      x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const h = (0.35 + R() * 0.8) * (1.15 - d),
      lean = 0.15 + R() * R() * 1.1 + d * 1.8,
      b = a + (R() - 0.5) * 1.0,
      k = 0.6 + R() * 0.65,
      t = R();
    const dir = norm([Math.cos(b) + Math.cos(lean0) * 0.8, 0, Math.sin(b) + Math.sin(lean0) * 0.8]);
    const green = [0.06 * k, 0.088 * k, 0.022 * k],
      straw = [0.44 * k, 0.35 * k, 0.2 * k],
      tipg = [0.13 * k, 0.18 * k, 0.045 * k];
    const dead = t < dryness * 0.35;
    const c0 = dead ? [0.12 * k, 0.095 * k, 0.05 * k] : green,
      c1 = t < dryness + 0.2 ? straw : tipg;
    const keep = i < keepN;
    if (lod && !keep) continue;
    blade(
      g,
      [x, -0.05, z],
      [dir[0], dir[2]],
      h,
      lean,
      lod ? 0.042 : 0.027,
      c0,
      c1,
      lod ? 1 : 2,
      keep ? 0 : 0.15 + (0.85 * (i - keepN)) / (n - keepN),
      dead ? 1 : 1.8,
    );
  }
  return g.build();
}

const KINDS = {
  moss: {
    geo: mossGeo,
    col: [0.085, 0.09, 0.035],
    rough: 0.95,
    sheen: 0.1,
    wrap: 0.4,
    dist: 16,
    lod: 5,
    vars: 1,
    tex: 'moss',
    texK: 0.8,
  },
  clad: {
    geo: cladoniaGeo,
    col: [0.2, 0.205, 0.17],
    rough: 0.95,
    wrap: 0.4,
    dist: 18,
    lod: 6,
    vars: 1,
    tex: 'moss',
    texK: 0.8,
    grey: 1,
  },
  sedum: { geo: sedumGeo, col: [0.21, 0.1, 0.055], rough: 0.9, wrap: 0.3, dist: 12, lod: 8, vars: 1 },
  grit: {
    geo: (s, l) => stoneGeo(s, 0.6, l),
    col: [0.2, 0.19, 0.172],
    rough: 0.9,
    dist: 8,
    lod: 3,
    vars: 1,
    tex: 'granite',
    texK: 1,
  },
  flake: {
    geo: (s, l) => stoneGeo(s, 0.25, l),
    col: [0.19, 0.18, 0.162],
    rough: 0.9,
    dist: 22,
    lod: 6,
    vars: 1,
    tex: 'lichen',
    texK: 0.7,
    shadow: true,
  },
  tuft: { geo: tuftGeo, col: [1, 1, 1], rough: 0.8, wrap: 0.3, trans: [0.04, 0.045, 0.015], dist: 20, lod: 9, vars: 2 },
};

const PLANTS = new Set(['tuft', 'sedum', 'moss', 'clad']);
function plantZone(L) {
  const C = ['v2', 'v4']
    .map((k) => L.views && L.views[k])
    .filter(Boolean)
    .map((v) => v.position);
  const harb = (L.jetties || []).map((j) => [j.x0, j.z0]);
  return (x, z) =>
    C.some((c) => Math.hypot(x - c[0], z - c[2]) < 45) &&
    (!L.coastDist || L.coastDist(x, z) > 30) &&
    !harb.some((h) => Math.hypot(x - h[0], z - h[1]) < 60);
}

export function placeScatter(T, L, regions, density = 1) {
  const out = {};
  for (const k in KINDS) out[k] = Array.from({ length: KINDS[k].vars }, () => []);
  const zone = plantZone(L);
  const add = (k, x, z, s, R, sy = 1, tint = 1, hue = null) => {
    if (PLANTS.has(k) && !zone(x, z)) return;
    const y = T.heightAt(x, z);
    const e = Math.max(0.05, s);
    const hx = T.heightAt(x + e, z) - T.heightAt(x - e, z),
      hz = T.heightAt(x, z + e) - T.heightAt(x, z - e);
    const tiltK = k === 'tuft' ? 0.3 : 0.8;
    const up = norm([(-hx / (2 * e)) * tiltK, 1, (-hz / (2 * e)) * tiltK]);
    const yaw = R() * 6.283;
    let f = [Math.cos(yaw), 0, Math.sin(yaw)];
    const rgt = norm(cross(up, f));
    f = cross(rgt, up);
    const S = [s, s * sy, s];
    const m = [
      rgt[0] * S[0],
      up[0] * S[1],
      f[0] * S[2],
      x,
      rgt[1] * S[0],
      up[1] * S[1],
      f[1] * S[2],
      y - s * 0.03,
      rgt[2] * S[0],
      up[2] * S[1],
      f[2] * S[2],
      z,
    ];
    const v = (k === 'tuft' ? 0.75 + R() * 0.45 : 0.85 + R() * 0.3) * tint,
      w = (R() - 0.5) * (k === 'tuft' ? 0.3 : 0.12);
    const H = hue || [1, 1, 1];
    out[k][(R() * KINDS[k].vars) | 0].push({
      matrix: m,
      data: [v * (1 + w) * H[0], v * H[1], v * (1 - w) * H[2], R()],
    });
  };
  const hero = T.hero,
    bakes = nearPatches();
  if (hero) {
    const R = rng(99);
    for (const s of hero.spots) {
      if (s.kind === 'clump' || bakes.some((b) => b.name === 'v4')) continue;
      if (s.kind === 'moss') add('moss', s.x, s.z, s.R, R);
      else if (s.kind === 'rust') add('sedum', s.x, s.z, s.R, R);
      else {
        const n = 2 + ((R() * 2.5) | 0),
          b = s.big || 0.8;
        for (let i = 0; i < n; i++)
          add(
            'tuft',
            s.x + (i ? (R() - 0.5) * s.R * 2.5 : 0),
            s.z + (i ? (R() - 0.5) * s.R * 2.5 : 0),
            (i ? 0.09 + R() * 0.07 : 0.17) * b,
            R,
            0.8 + R() * 0.3,
          );
      }
    }
  }
  const cell = 0.3,
    done = new Set();
  for (const rg of regions) {
    const i0 = Math.floor((rg.x - rg.r) / cell),
      i1 = Math.ceil((rg.x + rg.r) / cell),
      j0 = Math.floor((rg.z - rg.r) / cell),
      j1 = Math.ceil((rg.z + rg.r) / cell);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const key = i * 100003 + j;
        if (done.has(key)) continue;
        const x = (i + hash(i, j, 1)) * cell,
          z = (j + hash(i, j, 2)) * cell;
        const dd = Math.hypot(x - rg.x, z - rg.z) / rg.r;
        if (dd > 1) continue;
        done.add(key);
        const q = hash(i, j, 3) / (density * (rg.k || 1));
        if (q > 0.6) continue;
        const y = T.heightAt(x, z);
        if (y < 0.4) continue;
        if (bakes.some((b) => b.weight(x, z) > 0.2)) continue;
        if (T.ctl.at(T.ctl.lim, x, z) <= 0.001) continue;
        const s = T.sample(x, z),
          R = rng((hash(i, j, 4) * 1e9) | 0);
        const inHero = hero && Math.hypot(x - hero.centre[0], z - hero.centre[2]) < 5;
        const edge = 1 - Math.min(1, Math.abs(s.rock - 0.5) * 5),
          onRock = s.rock > 0.55;
        const clump = vnoise(x / 3, z / 3, 21);
        if (inHero) {
          if (onRock && q < 0.02 + edge * 0.06) add('grit', x, z, 0.006 + R() * R() * 0.015, R);
          else if (T.tufts && !hero.box && !onRock && edge > 0.3 && q < 0.08 && s.rust < 0.3)
            add('tuft', x, z, 0.07 + R() * 0.07, R);
          continue;
        }
        const plants = s.shore < 0.2 && zone(x, z);
        if (plants && s.moss > 0.3 && q < s.moss * 0.35) {
          add('moss', x, z, 0.04 + R() * R() * 0.1, R);
          continue;
        }
        if (plants && s.rust > 0.45 && q < s.rust * 0.3) {
          add('sedum', x, z, 0.05 + R() * 0.06, R);
          continue;
        }
        if (onRock) {
          if (s.path > 0.4) continue;
          const joint = s.joint || 0,
            hue = s.shore > 0.3 ? [0.75, 0.68, 0.6] : null;
          if (plants && q < 0.006 + edge * 0.04) add('moss', x, z, 0.03 + R() * R() * 0.07, R);
          else if (q < 0.03 + edge * 0.1 + (s.tone < 0.3 ? 0.06 : 0) + joint * 0.15)
            add('grit', x, z, 0.008 + R() * R() * 0.02, R, 1, 1, hue);
          else if (q > 0.5 && q < 0.504 + edge * 0.02 + (s.tone < 0.3 ? 0.03 : 0) + joint * 0.08 + s.shore * 0.012)
            add('flake', x, z, 0.05 + R() * R() * 0.2, R, 1, 0.8 + s.tone * 0.4, hue);
          continue;
        }
        if (s.path > 0.45) {
          if (q < 0.08 * s.path) add('grit', x, z, 0.006 + R() * R() * 0.015, R);
          continue;
        }
        if (T.tufts && edge > 0.2 && q < edge * 0.25) {
          add('tuft', x, z, 0.08 + R() * 0.1, R, 1, 0.8 + s.dry * 0.3);
          continue;
        }
        if ((s.soil > 0.3 || (s.dry > 0.7 && edge > 0.05)) && clump > 0.66 && q < 0.2) {
          add('clad', x, z, 0.06 + R() * 0.1, R, 0.6);
          continue;
        }
        if (s.soil > 0.3 && clump < 0.35 && q < 0.15) add('moss', x, z, 0.08 + R() * 0.15, R);
      }
  }
  out.T = T;
  out.density = density;
  return out;
}

function heroFlakes(T, B) {
  const g = new Geo(),
    o = T.hero.centre,
    [fx, fz] = T.hero.fwd;
  for (const f of T.hero.flakes) {
    const s = T.sample(f.x, f.z);
    if (s.rock < 0.5) continue;
    if (B) {
      const c = B.cover(f.x, f.z);
      if (c.w < 0.9 || c.rock < 0.6 || c.rust > 0.1) continue;
    }
    const R = rng(f.seed),
      y = B ? B.height(f.x, f.z) : T.heightAt(f.x, f.z);
    const thick = Math.min(0.025, f.size * (0.1 + R() * 0.08)) + 0.006 + (f.up || 0);
    const tl = (0.04 + R() * 0.16) * f.lift,
      ta = Math.atan2(-fz, -fx) + (R() - 0.5) * 3.6;
    const r = R(),
      k = B ? 0.6 + R() * 0.8 : 0.65 + R() * 0.9;
    const col =
      r < 0.14
        ? B
          ? [1.8, 1.78, 1.78]
          : [2.5, 2.5, 2.55]
        : r < 0.42
          ? [1.7 * k, 1.7 * k, 1.72 * k]
          : r < 0.55
            ? [1.2 * k, 1.08 * k, 1.0 * k]
            : [k, k, k];
    sheet(
      g,
      R,
      [f.x - o[0], y - o[1] - 0.01, f.z - o[2]],
      B ? Math.min(f.size, 0.13) : f.size,
      thick,
      f.yaw,
      [Math.cos(ta) * tl, Math.sin(ta) * tl],
      col,
      [R() * 2, R() * 2],
    );
  }
  return g.i.length ? g.build() : null;
}

function heroGrowth(T, density = 1, only = null) {
  const H = T.hero,
    G = T.grids[T.grids.length - 1],
    o = only ? only.origin : H.centre,
    g = new Geo();
  let R = rng(2024);
  const n = G.n,
    cell = G.cell;
  const at = (x, z, c) => {
    const i = Math.min(n - 1, Math.max(0, ((x - G.x0) / cell) | 0)),
      j = Math.min(n - 1, Math.max(0, ((z - G.z0) / cell) | 0));
    return G.M0[(j * n + i) * 4 + c] / 255;
  };
  const [fx, fz] = H.fwd;
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const RUST = [0.175, 0.055, 0.034],
    OCHRE = [0.22, 0.115, 0.04],
    BROWN = [0.09, 0.035, 0.022],
    OLIVE = [0.12, 0.11, 0.035];
  const STRAW = [0.72, 0.56, 0.33],
    STRAW2 = [0.54, 0.37, 0.21],
    GREEN = [0.075, 0.085, 0.022],
    GREEN2 = [0.17, 0.17, 0.045];
  const shoot = (x, y, z, dirx, dirz, h, lean, w, c0, c1, segs, pw = 1, ao0 = 0.35) => {
    const px = x - o[0],
      py = y - o[1],
      pz = z - o[2];
    g.ex = [px, py, pz, 0.2 + R() * 0.8];
    const tw = (R() - 0.5) * 1.6,
      sx = -dirz * Math.cos(tw) + dirx * Math.sin(tw),
      sz = dirx * Math.cos(tw) + dirz * Math.sin(tw);
    const nn = [dirx * 0.35 + (R() - 0.5) * 0.3, 1, dirz * 0.35 + (R() - 0.5) * 0.3];
    let prev = -1;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs,
        q = lean * t * t * h,
        yy = py + h * t * (1 - 0.35 * Math.min(lean, 1.3) * t),
        ww = w * (1 - t * 0.75);
      const X = px + dirx * q,
        Z = pz + dirz * q;
      const c = mixc(c0, c1, pw === 1 ? t : Math.pow(t, pw));
      c.push(ao0 + (1 - ao0) * t);
      if (s === segs) {
        const v = g.v([X, yy, Z], nn, c);
        g.t(prev, prev + 1, v);
        break;
      }
      const v = g.v([X - sx * ww, yy, Z - sz * ww], nn, c);
      g.v([X + sx * ww, yy, Z + sz * ww], nn, c);
      if (prev >= 0) {
        g.t(prev, prev + 1, v + 1);
        g.t(prev, v + 1, v);
      }
      prev = v;
    }
  };
  const stub = (x, y, z, a, h, lean, w, c0, c1) => {
    const px = x - o[0],
      py = y - o[1],
      pz = z - o[2],
      dx = Math.cos(a),
      dz = Math.sin(a);
    g.ex = [px, py, pz, 0.2 + R() * 0.8];
    const b = a + (R() - 0.5) * 2.4,
      sx = -Math.sin(b) * w,
      sz = Math.cos(b) * w;
    const nn = [dx * 0.5, 1, dz * 0.5];
    const mx = px + dx * lean * h * 0.45,
      my = py + h * 0.6,
      mz = pz + dz * lean * h * 0.45;
    const tx = px + dx * lean * h,
      ty = py + h * (1 - 0.3 * lean),
      tz = pz + dz * lean * h;
    const cm = [...mixc(c0, c1, 0.7), 0.75];
    const v = g.v([px, py, pz], nn, [...c0, 0.35]);
    g.v([mx - sx, my, mz - sz], nn, cm);
    g.v([mx + sx, my, mz + sz], nn, cm);
    g.v([tx, ty, tz], nn, [...c1, 1]);
    g.t(v, v + 1, v + 2);
    g.t(v + 1, v + 3, v + 2);
  };
  const clump = (x, z, h, dry, nb, spread = 0.03, leanK = 1) => {
    const y = T.heightAt(x, z) - 0.01,
      la = R() * 6.28,
      lk = 0.3 + R() * 0.7,
      ck = 0.85 + R() * 0.3;
    const straw = mixc(STRAW, STRAW2, R() * 0.8);
    for (let i = 0; i < nb; i++) {
      const a = R() * 6.28,
        d = Math.sqrt(R()) * spread,
        bx = x + Math.cos(a) * d,
        bz = z + Math.sin(a) * d;
      let dx = Math.cos(a) + Math.cos(la) * lk,
        dz = Math.sin(a) + Math.sin(la) * lk;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const hh = h * (0.45 + R() * 0.75),
        lean = (0.1 + R() * R() * 0.9 + (d / spread) * 0.5) * leanK,
        k = ck * (0.6 + R() * 0.65);
      const t = R(),
        dead = t < dry * 0.7,
        tipped = t < dry + 0.1;
      const c0 = dead ? mul(mixc(STRAW2, BROWN, 0.55), k * 0.7) : mul(GREEN, k * 0.8);
      const c1 = mul(tipped ? straw : mixc(GREEN2, straw, R() * 0.3), k);
      shoot(bx, y, bz, dx, dz, hh, lean, 0.0035 + R() * 0.002, c0, c1, hh > 0.07 ? 3 : 2, dead ? 0.8 : 1.8, 0.25);
    }
  };
  const baked4 = !!only || nearPatches().some((b) => b.name === 'v4');
  if (only)
    nearGrowth(only, {
      seedR: (r) => {
        R = r;
      },
      shoot,
      stub,
      mixc,
      mul,
      density,
      C: { BROWN },
    });
  const [x0, z0, x1, z1] = baked4 ? [0, 0, 0, 0] : H.box;
  const st = 0.045 / Math.sqrt(density);
  for (let z = z0; z < z1; z += st)
    for (let x = x0; x < x1; x += st) {
      const X = x + R() * st,
        Z = z + R() * st,
        r = at(X, Z, 3);
      if (r < 0.1) continue;
      const sd = H.sdAt(X, Z);
      if (sd < -0.35) continue;
      const cl = vnoise(X * 8, Z * 8, 31),
        hue = vnoise(X * 2.5, Z * 2.5, 32);
      if (R() > ss(0.2, 0.7, r + (cl - 0.5) * 0.5)) continue;
      const y = T.heightAt(X, Z) - 0.008,
        full = ss(0.1, 1, r),
        t = R();
      const rad = (0.015 + R() * 0.03) * (0.6 + 0.6 * full),
        hh = (0.02 + R() * 0.03) * (0.5 + 0.7 * full) * (0.7 + cl * 0.7);
      let c = mixc(mixc(RUST, OCHRE, ss(0.5, 0.85, hue + (sd < 0.3 ? 0.35 : 0) + (R() - 0.5) * 0.3)), BROWN, R() * 0.6);
      if (t > 0.96) c = mixc(c, OLIVE, 0.6);
      const ck = 0.7 + R() * 0.6,
        nb = 6 + ((rad * 220) | 0);
      for (let i = 0; i < nb; i++) {
        const a = R() * 6.28,
          d = Math.sqrt(R()),
          k = ck * (0.75 + R() * 0.5);
        stub(
          X + Math.cos(a) * d * rad,
          y,
          Z + Math.sin(a) * d * rad,
          a + (R() - 0.5),
          hh * (1.1 - d * 0.5) * (0.7 + R() * 0.6),
          0.2 + d * 0.9 + R() * 0.3,
          0.0035 + R() * 0.0025,
          mul(c, k * 0.4),
          mul(c, k * 1.2),
        );
      }
      if (t < 0.03 + (sd < 0.2 ? 0.05 : 0)) clump(X, Z, 0.04 + R() * 0.04, sd < 0.2 ? 0.6 : 0.8, 6, 0.015, 1.3);
    }
  if (!baked4)
    for (const s of H.spots)
      if (s.kind === 'clump') clump(s.x, s.z, s.h, s.dry, Math.round(s.nb * density), 0.02 + s.h * 0.2, 0.8);
  const st2 = 0.075 / Math.sqrt(density);
  for (let z = z0; z < z1; z += st2)
    for (let x = x0; x < x1; x += st2) {
      const X = x + R() * st2,
        Z = z + R() * st2,
        sd = H.sdAt(X, Z);
      if (sd < -0.45 || sd > 6) continue;
      const rock = at(X, Z, 0),
        r = at(X, Z, 3);
      if (rock > 0.5) continue;
      const cl = vnoise(X * 6, Z * 6, 41);
      if (sd > 0.08) {
        if (R() > (0.3 + ss(0.3, 0.6, cl)) * (1 - ss(0.4, 0.85, r) * 0.9)) continue;
        const dry = Math.min(1, Math.max(0, H.dryAt(X, Z) + (vnoise(X * 4, Z * 4, 42) - 0.5) * 0.4));
        clump(X, Z, 0.05 + 0.07 * ss(0.3, 0.8, cl) * (0.6 + R() * 0.6) + dry * 0.03, dry, 16 + ((R() * 12) | 0), 0.03);
      } else if (sd > -0.4) {
        const right = (X - o[0]) * -fz + (Z - o[2]) * fx > 1.2;
        if (sd < -0.25 || R() > (right ? 0.3 + cl * 0.6 : 0.3 * ss(0.5, 0.75, cl)) * (1 - r)) continue;
        clump(X, Z, 0.04 + R() * 0.05, right ? 0.1 : 0.6, 12, 0.04, 1.1);
      }
    }
  g.ex = [0, 0, 0, 0];
  return g.i.length ? g.build() : null;
}

function nearGrowth(B, K) {
  const { shoot, stub, mixc, mul, density, C } = K;
  const [cw, ch] = B.coarse,
    cn = cw * ch,
    su = B.rect[2],
    sv = B.rect[3];
  const at = (c, s, t) =>
    B.C[c * cn + Math.min(ch - 1, Math.max(0, (t * ch) | 0)) * cw + Math.min(cw - 1, Math.max(0, (s * cw) | 0))] / 255;
  const G = { dens: 1, h: 1, scale: 1, rim: 1, ...(B.growth || {}) },
    far = G.scale;
  const STRAW = [0.56, 0.45, 0.25],
    STRAW2 = [0.4, 0.3, 0.16],
    GREEN = [0.05, 0.07, 0.014],
    GREEN2 = [0.115, 0.145, 0.028];
  const RUST = [0.155, 0.05, 0.035],
    OCHRE = [0.29, 0.145, 0.06],
    DUN = [0.115, 0.055, 0.038];
  const open = (s, t, e) => {
    let o = 0;
    for (let q = 0; q < 8; q++) {
      const a = q * 0.785;
      o += at(3, s + (Math.cos(a) * e) / su, t + (Math.sin(a) * e) / sv) > 0.45 ? 1 : 0;
    }
    return o / 8;
  };
  const tuft = (R, x, y, z, h, dry, nb, spread, leanK, la, lk) => {
    const ck = 0.7 + R() * 0.4,
      straw = mixc(STRAW, STRAW2, R());
    for (let b = 0; b < nb; b++) {
      const a = R() * 6.28,
        d = Math.sqrt(R()) * spread;
      let dx = Math.cos(a) + Math.cos(la) * lk,
        dz = Math.sin(a) + Math.sin(la) * lk;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const hh = h * (0.35 + R() * R() * 1.3 + R() * 0.3),
        lean = (0.15 + R() * R() * 1.2 + (d / spread) * 0.6) * leanK,
        k = ck * (0.6 + R() * 0.7),
        q = R();
      const dead = q < dry * 0.6,
        tipped = q < dry * 0.95;
      const c0 = dead ? mul(mixc(STRAW2, C.BROWN, 0.45), k * 0.6) : mul(GREEN, k * 0.8);
      const c1 = mul(tipped ? straw : mixc(GREEN2, straw, R() * 0.2), k);
      shoot(
        x + Math.cos(a) * d,
        y,
        z + Math.sin(a) * d,
        dx,
        dz,
        hh,
        lean,
        (0.0026 + R() * 0.0018) * far,
        c0,
        c1,
        hh > 0.07 ? 3 : 2,
        dead ? 0.8 : 1.6,
        0.25,
      );
    }
  };
  const st = (0.05 * far) / Math.sqrt(Math.max(0.2, density * G.dens));
  for (let j = 0; j * st < sv; j++)
    for (let i = 0; i * st < su; i++) {
      const s = ((i + hash(i, j, 61)) * st) / su,
        t = ((j + hash(i, j, 62)) * st) / sv;
      if (s >= 1 || t >= 1) continue;
      if (at(0, s, t) < 0.5) continue;
      const grass = at(3, s, t),
        rust = at(2, s, t);
      if (grass < 0.12 && rust < 0.15) continue;
      const R = rng((hash(i, j, 63) * 1e9) | 0),
        dry = at(4, s, t);
      K.seedR(R);
      const [x, z] = B.toW(s, t),
        y = B.height(x, z) - 0.006;
      const cl = vnoise((x * 5) / far, (z * 5) / far, 51),
        cl2 = vnoise((x * 1.7) / far, (z * 1.7) / far, 52),
        cl3 = vnoise((x * 11) / far, (z * 11) / far, 53);
      const la = cl2 * 14 + (R() - 0.5) * 2.5;
      if (rust >= 0.15 && grass < 0.45) {
        if (R() > rust * 1.3 * (0.5 + cl3)) continue;
        const rim = grass > 0.05 || (at(3, s + 0.1 / su, t) > 0.1 && at(3, s + 0.1 / su, t) < 0.45);
        const c = mixc(
            mixc(mixc(RUST, OCHRE, ss(0.4, 0.9, cl2) * 0.6 + (rim ? 0.35 : 0)), DUN, ss(0.6, 0.3, cl) * 0.6),
            C.BROWN,
            R() * 0.5,
          ),
          k = 0.6 + R() * 0.7 + (cl3 - 0.5) * 0.4;
        const hh = (0.01 + 0.026 * ss(0.3, 0.8, cl3)) * (0.5 + 0.5 * rust) * far,
          nb = 4 + ((9 * rust) | 0);
        const spread = (0.03 + 0.025 * (1 - rust)) * far;
        for (let b = 0; b < nb; b++) {
          const a = R() * 6.28,
            d = Math.sqrt(R()) * spread,
            kk = k * (0.8 + R() * 0.4);
          stub(
            x + Math.cos(a) * d,
            y,
            z + Math.sin(a) * d,
            a,
            hh * (0.6 + R() * 0.8),
            0.4 + R() * 1.0,
            0.0032 * far,
            mul(c, kk * 0.55),
            mul(c, kk * 1.2),
          );
        }
        if (R() < (rim ? 0.06 : 0.025) + 0.03 * (1 - rust))
          tuft(R, x, y, z, 0.05 * far, 0.8, 5, 0.012 * far, 1.2, la, 0.8);
        continue;
      }
      const d0 = Math.min(1, Math.max(0, dry + (cl - 0.5) * 0.5));
      if (grass > 0.42) {
        const o = open(s, t, 0.12 * far);
        if (o < 0.4) {
          if (R() > 0.1 * ss(0.45, 0.7, cl2) + 0.01) continue;
          tuft(R, x, y, z, (0.04 + R() * 0.07) * G.h * far, d0, 8 + ((R() * 14) | 0), 0.015 * far, 1.1, la, 0.5 + R());
          continue;
        }
        if (R() < grass * (0.7 + 0.3 * ss(0.3, 0.6, cl3)))
          tuft(R, x, y, z, (0.04 + 0.035 * cl3 + d0 * 0.02) * G.h * far, d0 * 0.9, 18, 0.035 * far, 1.0, la, 0.5);
        const tk = ss(0.42, 0.7, cl + d0 * 0.15) * (0.6 + cl2);
        if (R() < tk * 0.9)
          tuft(
            R,
            x,
            y,
            z,
            (0.06 + 0.08 * tk * (0.6 + R() * 0.6) + d0 * 0.03) * G.h * far,
            Math.min(1, d0 + 0.1),
            18 + ((R() * 16) | 0),
            0.03 * far,
            0.9,
            la,
            0.4 + R() * 0.8,
          );
      } else {
        if (R() > G.rim * (grass / 0.4) * (0.08 + 0.6 * ss(0.45, 0.75, cl * 0.6 + cl2 * 0.4))) continue;
        tuft(
          R,
          x,
          y,
          z,
          (0.03 + 0.05 * R() * (0.5 + cl)) * G.h * far,
          d0,
          10 + ((R() * 10) | 0),
          0.035 * far,
          1.2,
          la,
          0.6,
        );
      }
    }
}

const LIB = `
struct LibU { a: array<vec4f, 6> };
@group(2) @binding(0) var<uniform> libU: LibU;
@group(2) @binding(5) var libA: texture_2d_array<f32>;
@group(2) @binding(6) var libD: texture_2d_array<f32>;
@group(2) @binding(10) var libS: sampler;
fn libG(e: vec2f) -> vec2f { let g = clamp(e * 2.0 - 1.0, vec2f(-0.97), vec2f(0.97)); return g / (1.0 - abs(g)); }`;

const EYE = (lib) => (lib ? `fn lodEye() -> vec4f { return libU.a[3]; }` : `fn lodEye() -> vec4f { return vec4f(0); }`);
const DEFORM = `
fn deform(v: Vertex, t: f32) -> Vertex {
  var o = v; let M = material(0);
  var E = lodEye();
  if (E.w <= 0.0) {
    E = vec4f(frame.mainCamPos, clamp(frame.mainPixelAngle * frame.resolution.y * 0.5 / 0.4663, 0.1, 2.0));
  }
  let d = distance(v.origin, E.xyz) * E.w;
  if (isShadowView()) { return o; }
  if (v.extra.w > 0.0) {
    let e = M.y * (0.85 + 0.15 * v.extra.w); let k = 1.0 - smoothstep(e * 0.82, e, d);
    o.pos = vec3f(mix(v.origin.x, v.pos.x, 0.5 + 0.5 * k), mix(v.origin.y, v.pos.y, k), mix(v.origin.z, v.pos.z, 0.5 + 0.5 * k));
  }
  let end = M.x * (0.8 + 0.2 * v.inst.a);
  o.pos = mix(v.origin, o.pos, 1.0 - smoothstep(end * 0.75, end, d));
  return o;
}`;
const SURF_TEX = `
fn surface(i: Frag, s: Surface) -> Surface {
  var o = s; let M = material(0); let G = material(1);
  let an = abs(i.normal);
  var uv = select(select(vec2f(i.pos.x, -i.pos.y), vec2f(i.pos.z, -i.pos.y), an.x > an.z), i.pos.xz, an.y > 0.6);
  uv = (uv + i.uv + i.inst.a * 3.0) * M.w;
  let a = textureSample(libA, libS, uv, i32(M.z)); let d = textureSample(libD, libS, uv, i32(M.z));
  var c = a.rgb * a.rgb; let Gy = material(2);
  if (Gy.w > 0.0) { c = vec3f(dot(c, vec3f(0.3, 0.59, 0.11))); }
  c = max(mix(s.albedo, c * G.rgb, G.w), vec3f(0.01)) * i.color.rgb;
  o.albedo = c * i.inst.rgb * param_groundGain();
  o.ao = i.color.a * mix(1.0, d.z, 0.7); o.alpha = 1.0; o.specular = 0.02;
  let g = libG(d.xy) * 0.8;
  o.normal = normalize(s.normal + vec3f(-g.x, 0.0, -g.y));
  o.sunOcclusion = mix(1.0, d.w, 0.6);
  return o;
}`;

const DEFORM_G = `
fn deform(v: Vertex, t: f32) -> Vertex {
  var o = v; let M = material(0);
  var E = lodEye();
  if (E.w <= 0.0) {
    E = vec4f(frame.mainCamPos, clamp(frame.mainPixelAngle * frame.resolution.y * 0.5 / 0.4663, 0.1, 2.0));
  }
  let root = v.origin + v.extra.xyz;
  let d = distance(root, E.xyz) * E.w;
  let end = M.x * (0.7 + 0.3 * v.extra.w);
  o.pos = mix(root, v.pos, 1.0 - smoothstep(end * 0.7, end, d));
  return o;
}`;
const SURF_G = `
fn surface(i: Frag, s: Surface) -> Surface {
  var o = s;
  o.albedo = s.albedo * param_groundGain();
  o.ao = i.color.a; o.alpha = 1.0; o.specular = 0.02;
  o.sunOcclusion = mix(0.4, 1.0, i.color.a);
  return o;
}`;
const SURF = `
fn surface(i: Frag, s: Surface) -> Surface {
  var o = s;
  let f = noiseTex(i.pos.xz * 6.0 + i.pos.y * 5.0, 0.0);
  o.albedo = s.albedo * i.inst.rgb * (0.8 + 0.4 * f.a) * param_groundGain();
  o.ao = i.color.a; o.alpha = 1.0; o.specular = 0.02;
  return o;
}`;

export function addScatter(ctx, placed) {
  let total = 0;
  const handles = [];
  const T = placed.T;
  const lib = T && T.bgl ? { layouts: [T.bgl], bindGroups: [T.bindGroup('main')] } : null;
  const layer = (n) => T.lib.mats.findIndex((m) => m.name === n);
  const gainFor = (n, col) => {
    const m = T.lib.mats[layer(n)];
    return col.map((c, i) => c / m.mean[i]);
  };
  const gainGrey = (n, col) => {
    const m = T.lib.mats[layer(n)].mean,
      l = m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11;
    return col.map((c) => c / l);
  };
  for (const k in KINDS) {
    const K = KINDS[k];
    const tex = lib && K.tex && layer(K.tex) >= 0;
    const params = [
      [K.dist, K.lod, tex ? layer(K.tex) : 0, tex ? 1 / T.lib.mats[layer(K.tex)].size : 1],
      tex ? [...(K.grey ? gainGrey(K.tex, K.col) : gainFor(K.tex, K.col)), K.texK] : [1, 1, 1, 0],
      [0, 0, 0, K.grey || 0],
    ];
    placed[k].forEach((list, v) => {
      if (!list.length) return;
      total += list.length;
      handles.push(
        ctx.addMesh({
          label: `scatter-${k}${v}`,
          lods: [
            { geometry: K.geo(v * 17 + k.length, 0), distance: 0 },
            { geometry: K.geo(v * 17 + k.length, 1), distance: K.lod },
          ],
          instances: list,
          material: {
            albedo: K.col,
            roughness: K.rough,
            sheen: K.sheen || 0,
            wrap: K.wrap || 0,
            transmission: K.trans || [0, 0, 0],
            shadowOffset: 0.03,
            params,
          },
          code: (lib ? LIB : '') + EYE(lib && T.setEye && T.grids.length < 4) + DEFORM + (tex ? SURF_TEX : SURF),
          ...(lib || {}),
          doubleSided: !K.tex || K.tex === 'moss',
          flipBack: false,
          maxDistance: K.dist,
          boundsPad: 0.05,
          shadow: K.shadow ? 'static' : false,
          shadowDistance: 8,
          shadowLod: 1,
          maxCascade: 0,
          reflect: false,
          bake: false,
        }),
      );
    });
  }
  const b4 = nearPatches().find((b) => b.name === 'v4');
  if (T && T.hero && T.hero.flakes && lib && (!b4 || b4.flakes)) {
    const geo = heroFlakes(T, b4);
    if (geo) {
      total += T.hero.flakes.length;
      const o = T.hero.centre;
      handles.push(
        ctx.addMesh({
          label: 'scatter-hero-flakes',
          geometry: geo,
          instances: [{ position: o, data: [1, 1, 1, 0] }],
          material: {
            albedo: [0.15, 0.14, 0.142],
            roughness: 0.92,
            shadowOffset: 0.02,
            params: [
              [60, 60, layer('lichen'), 0.8],
              [...gainGrey('lichen', [0.12, 0.114, 0.112]), 0.7],
              [0, 0, 0, 1],
            ],
          },
          code: LIB + SURF_TEX,
          ...lib,
          maxDistance: 60,
          shadow: 'static',
          shadowDistance: 30,
          maxCascade: 1,
          reflect: false,
          bake: false,
        }),
      );
    }
  }
  if (T && T.hero && (T.hero.box || nearPatches().length)) {
    const bakes = nearPatches(),
      grow = (geo, o, far, tag) => {
        if (!geo) return;
        total += 1;
        handles.push(
          ctx.addMesh({
            label: 'scatter-hero-tuft' + tag,
            geometry: geo,
            instances: [{ position: o, data: [1, 1, 1, 0] }],
            material: {
              albedo: [1, 1, 1],
              roughness: 0.85,
              wrap: 0.35,
              transmission: [0.05, 0.04, 0.015],
              shadowOffset: 0.03,
              params: [[far, 0, 0, 0]],
            },
            code: (lib ? LIB : '') + EYE(lib && T.setEye && T.grids.length < 4) + DEFORM_G + SURF_G,
            ...(lib || {}),
            doubleSided: true,
            flipBack: false,
            maxDistance: far + 10,
            boundsPad: 0.1,
            shadow: false,
            reflect: false,
            bake: false,
          }),
        );
      };
    if (T.hero.box && !bakes.some((b) => b.name === 'v4'))
      grow(heroGrowth(T, placed.density || 1), T.hero.centre, 22, '');
    for (const B of bakes) {
      const [x, z] = B.toW(0.5, 0.5);
      B.origin = [x, B.mid, z];
      grow(heroGrowth(T, placed.density || 1, B), B.origin, B.meshScale > 1 ? 30 : 22, '-' + B.name);
    }
  }
  return { total, handles };
}
