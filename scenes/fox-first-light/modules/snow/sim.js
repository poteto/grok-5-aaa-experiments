function mkRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(x, y, z, s) {
  let h =
    Math.imul(x | 0, 0x8da6b343) ^
    Math.imul(y | 0, 0xd8163841) ^
    Math.imul(z | 0, 0xcb1ab31f) ^
    Math.imul(s | 0, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
const hf1 = (h) => (h & 0xffffff) / 16777216;
function vnoise(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hf1(hash3(i, j, 0, s)),
    b = hf1(hash3(i + 1, j, 0, s)),
    c = hf1(hash3(i, j + 1, 0, s)),
    d = hf1(hash3(i + 1, j + 1, 0, s));
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

export const TILE = 32;
export const SNAP_WORDS = TILE * TILE * 2;
export const CLUMP_FLOATS = 20;
export const DEFAULTS = {
  cell: 0.006,
  hz: 60,
  absorbDown: 0.95,
  absorbSide: 0.86,
  bulk: 0.8,
  heave: 0.06,
  backfill: 0.9,
  crater: 1.0,
  collideInflate: 0.004,
  cohesion: 0.12,
  repose: 0.8,
  ejectGain: 1.0,
  maxClumps: 12000,
  solid: 0.008,
  chunkLoose: 0.6,
  wall: 0.9,
  wallVar: 0.38,
  lip: 0.6,
  bias: 0.3,
  pileGain: 1.6,
  shallow: 0.45,
  talus: 0.85,
  hinge: 0.3,
  hingeDeep: 0.65,
  cap: 1.9,
  aggVar: 0.45,
  relief: 0.024,
  slumpIters: 6,
  infillFrom: 0.04,
  infill: 0.45,
  bearV: [0.08, 0.6],
  transit: 0.15,
  legScale: 0.7,
  legPlan: 0.65,
  printJitter: 0.024,
  kickKeep: 0.65,
  tailGive: 0.55,
  reach: 0.4,
  spoil: 0.8,
  spill: 0.04,
  ejectFloor: 0.15,
  landKeep: 0.35,
  collar: 0,
  lumps: 0,
  closeOut: 0,
  across: 1,
  recDepth: 1,
  recPlan: 0,
  restKeep: 0.35,
};

export function bodySamples(body, seed = 1, target = 7000) {
  const { vertexCount: n, data: d, stride = 20, skinIndex: si, skinWeight: sw } = body;
  const R = mkRng(seed * 977 + 1);
  const pick = (vs) => {
    const seen = new Set(),
      out = [];
    for (let i = 0; i < n; i++) {
      const o = i * stride,
        reg = d[o + 15];
      if (reg === 8 || reg === 10) continue;
      let b = si[i * 4],
        w = sw[i * 4];
      for (let k = 1; k < 4; k++)
        if (sw[i * 4 + k] > w) {
          w = sw[i * 4 + k];
          b = si[i * 4 + k];
        }
      const s = reg === 3 || reg === 9 || reg === 6 || reg === 7 ? vs * 0.6 : reg === 4 ? vs * 1.6 : vs;
      const key = hash3(Math.floor(d[o] / s), Math.floor(d[o + 1] / s), Math.floor(d[o + 2] / s), reg === 4 ? 7 : 3);
      if (seen.has(key)) continue;
      seen.add(key);
      const fl = d[o + 3];
      const inf = reg === 4 ? fl * 0.35 : reg === 3 || reg === 9 ? fl * 0.3 + 0.002 : fl * 0.45 + 0.003;
      out.push(
        d[o] + d[o + 4] * inf,
        d[o + 1] + d[o + 5] * inf,
        d[o + 2] + d[o + 6] * inf,
        b,
        d[o + 4],
        d[o + 5],
        d[o + 6],
        s * 0.75,
        reg,
      );
    }
    return out;
  };
  let vs = 0.012,
    out = pick(vs);
  if (out.length / 9 > target * 1.3) {
    vs *= Math.sqrt(out.length / 9 / target);
    out = pick(vs);
  }
  const m = out.length / 9;
  const S = {
    n: m,
    p: new Float32Array(m * 3),
    nrm: new Float32Array(m * 3),
    b: new Uint16Array(m),
    r: new Float32Array(m),
    reg: new Uint8Array(m),
  };
  for (let i = 0; i < m; i++)
    for (let k = 0; k < 9; k++) {
      const v = out[i * 9 + k];
      if (k < 3) S.p[i * 3 + k] = v;
      else if (k === 3) S.b[i] = v;
      else if (k < 7) S.nrm[i * 3 + k - 4] = v;
      else if (k === 7) S.r[i] = Math.min(v, 0.014);
      else S.reg[i] = v;
    }
  return S;
}

export function simulate({
  body,
  matrices,
  height,
  t0 = -0.5,
  t1 = 20,
  seed = 1,
  impact = null,
  preEvents = [],
  params = {},
}) {
  const P = { ...DEFAULTS, ...params };
  let LK = null;
  const now = () => (globalThis.performance ? performance.now() : Date.now());
  const T0 = now();
  const R = mkRng(seed * 7919 + 11);
  const S = body.p ? body : bodySamples(body, seed);
  const dt = 1 / P.hz,
    cs = P.cell,
    inv = 1 / cs;
  const groups = new Map();
  for (let i = 0; i < S.n; i++) {
    let g = groups.get(S.b[i]);
    if (!g) groups.set(S.b[i], (g = []));
    g.push(i);
  }
  const G = [...groups].map(([b, l]) => {
    let limb = 0;
    for (const i of l) if (S.reg[i] === 3 || S.reg[i] === 9) limb++;
    let c = [0, 0, 0];
    for (const i of l) for (let k = 0; k < 3; k++) c[k] += S.p[i * 3 + k] / l.length;
    let r = 0;
    for (const i of l) r = Math.max(r, Math.hypot(S.p[i * 3] - c[0], S.p[i * 3 + 1] - c[1], S.p[i * 3 + 2] - c[2]));
    return { b, l: Int32Array.from(l), c, r, limb: limb > l.length / 2, sp: 0 };
  });
  let bx0 = 1e9,
    bz0 = 1e9,
    bx1 = -1e9,
    bz1 = -1e9;
  const grow = (x, z, m) => {
    bx0 = Math.min(bx0, x - m);
    bx1 = Math.max(bx1, x + m);
    bz0 = Math.min(bz0, z - m);
    bz1 = Math.max(bz1, z + m);
  };
  for (let t = t0; t <= t1; t += 0.2) {
    const M = matrices(t);
    for (const g of G) {
      const o = g.b * 16,
        [x, y, z] = g.c;
      const X = M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12],
        Y = M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13],
        Z = M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14];
      if (Y - g.r < height(X, Z)) grow(X, Z, 0.35);
    }
  }
  for (const e of preEvents) grow(e.x, e.z, 0.2);
  if (impact) grow(impact.position[0], impact.position[2], 1.0);
  if (bx0 > bx1) {
    bx0 = bz0 = 0;
    bx1 = bz1 = 0.5;
  }
  const x0 = Math.floor(bx0 * inv) * cs,
    z0 = Math.floor(bz0 * inv) * cs;
  const tnx = Math.ceil((bx1 - x0) / (cs * TILE)),
    tnz = Math.ceil((bz1 - z0) / (cs * TILE));
  const nx = tnx * TILE,
    nz = tnz * TILE,
    N = nx * nz,
    NT = tnx * tnz;
  const base = new Float32Array(N),
    haveBase = new Uint8Array(NT);
  const tileOf = (i, j) => (j >> 5) * tnx + (i >> 5);
  const ensureBase = (ti) => {
    if (haveBase[ti]) return;
    haveBase[ti] = 1;
    const i0 = (ti % tnx) * TILE,
      j0 = Math.floor(ti / tnx) * TILE,
      q = new Float32Array(81);
    for (let b = 0; b < 9; b++)
      for (let a = 0; a < 9; a++) q[b * 9 + a] = height(x0 + (i0 + a * 4 + 0.5) * cs, z0 + (j0 + b * 4 + 0.5) * cs);
    for (let j = 0; j < TILE; j++)
      for (let i = 0; i < TILE; i++) {
        const a = i >> 2,
          b = j >> 2,
          u = (i & 3) / 4,
          v = (j & 3) / 4,
          k = b * 9 + a;
        base[(j0 + j) * nx + i0 + i] =
          (q[k] * (1 - u) + q[k + 1] * u) * (1 - v) + (q[k + 9] * (1 - u) + q[k + 10] * u) * v;
      }
  };
  const baseAt = (i, j) => {
    const ti = tileOf(i, j);
    if (!haveBase[ti]) ensureBase(ti);
    return base[j * nx + i];
  };
  const H = new Float32Array(N);
  const C = new Float32Array(N);
  const L = new Float32Array(N);
  const colY = new Float32Array(N).fill(1e9),
    colV = new Float32Array(N * 3),
    colT = new Int32Array(N).fill(-1);
  const inAct = new Uint8Array(N);
  let active = [],
    nextAct = [],
    touched = [];
  const tileDirty = new Uint8Array(NT);
  let dirtyTiles = [];
  const mark = (k) => {
    const i = k % nx,
      j = (k / nx) | 0,
      ti = (j >> 5) * tnx + (i >> 5);
    if (!tileDirty[ti]) {
      tileDirty[ti] = 1;
      dirtyTiles.push(ti);
    }
    if (!inAct[k]) {
      inAct[k] = 1;
      nextAct.push(k);
    }
  };
  const grain = new Float32Array(N),
    patch = new Float32Array(N),
    haveMat = new Uint8Array(NT);
  const vor = (x, z, sc, lvl, out) => {
    const fx = x / sc,
      fz = z / sc,
      ix = Math.floor(fx),
      iz = Math.floor(fz);
    let d1 = 9,
      id = 0,
      acc = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const h = hash3(ix + a, iz + b, lvl, seed + 101);
        const dx = ix + a + 0.15 + 0.7 * ((h & 1023) / 1023) - fx,
          dz = iz + b + 0.15 + 0.7 * (((h >>> 10) & 1023) / 1023) - fz;
        const d = dx * dx + dz * dz,
          amp = ((h >>> 20) & 4095) / 4095,
          rad = 0.35 + 0.55 * amp;
        if (d < rad) {
          const f = Math.sqrt(1 - d / rad) * (0.3 + 0.9 * amp * amp);
          if (f > acc) acc = f;
        }
        if (d < d1) {
          d1 = d;
          id = h;
        }
      }
    out.v = ((id >>> 20) & 4095) / 4095;
    out.c = Math.min(1, acc);
  };
  const V = { v: 0, c: 0 },
    crumb = new Float32Array(N),
    lump2 = new Float32Array(N),
    qf = new Float32Array(81 * 3);
  const ensureMat = (ti) => {
    haveMat[ti] = 1;
    const i0 = (ti % tnx) * TILE,
      j0 = Math.floor(ti / tnx) * TILE;
    for (let b = 0; b < 9; b++)
      for (let a = 0; a < 9; a++) {
        const x = x0 + (i0 + a * 4 + 0.5) * cs,
          z = z0 + (j0 + b * 4 + 0.5) * cs,
          o = b * 9 + a;
        qf[o] =
          vnoise(x * 7 + 1.0 * vnoise(z * 3, x * 3, seed + 40), z * 6, seed + 41) * 0.65 +
          vnoise(x * 12, z * 12, seed + 42) * 0.35;
        qf[81 + o] = vnoise(x * 22, z * 22, seed + 43);
        qf[162 + o] = vnoise(z * 22 + 9, x * 22, seed + 44);
      }
    const bl = (o, u, v) => (qf[o] * (1 - u) + qf[o + 1] * u) * (1 - v) + (qf[o + 9] * (1 - u) + qf[o + 10] * u) * v;
    for (let j = 0; j < TILE; j++)
      for (let i = 0; i < TILE; i++) {
        const x = x0 + (i0 + i + 0.5) * cs,
          z = z0 + (j0 + j + 0.5) * cs,
          k = (j0 + j) * nx + i0 + i,
          o = (j >> 2) * 9 + (i >> 2),
          u = (i & 3) / 4,
          v = (j & 3) / 4;
        const big = bl(o, u, v),
          mid = bl(81 + o, u, v),
          mid2 = bl(162 + o, u, v);
        const wx = x + 0.02 * (mid - 0.5),
          wz = z + 0.02 * (mid2 - 0.5);
        vor(wx, wz, 0.05, 1, V);
        const l1 = V.c,
          a1 = V.v;
        vor(wx + 3.1, wz, 0.021, 2, V);
        patch[k] = Math.min(1, Math.max(0, (big * 0.7 + mid2 * 0.3 - 0.5) * 2.4 + 0.5));
        grain[k] = Math.min(1, Math.max(0, 0.5 + 1.8 * (mid - 0.5) + 0.25 * (a1 - 0.5)));
        crumb[k] = V.c;
        lump2[k] = 0.6 * Math.max(l1, 0.6 * V.c) + 0.4 * mid;
      }
  };
  const mat = (i, j) => {
    const ti = tileOf(i, j);
    if (!haveMat[ti]) ensureMat(ti);
  };
  const cellK = (x, z) => {
    const i = Math.floor((x - x0) * inv),
      j = Math.floor((z - z0) * inv);
    return i < 2 || j < 2 || i >= nx - 2 || j >= nz - 2 ? -1 : j * nx + i;
  };
  const dirty = (k) => {
    const i = k % nx,
      j = (k / nx) | 0,
      ti = (j >> 5) * tnx + (i >> 5);
    if (!tileDirty[ti]) {
      tileDirty[ti] = 1;
      dirtyTiles.push(ti);
    }
  };
  const MAXC = P.maxClumps;
  const clumps = new Float32Array(MAXC * CLUMP_FLOATS);
  let nC = 0;
  const live = [];
  const bins = new Map();
  let stats = { removed: 0, pushed: 0, collapsed: 0, clumps: 0 };
  const surf = (x, z) => {
    const i = Math.floor((x - x0) * inv),
      j = Math.floor((z - z0) * inv);
    if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) return NaN;
    return baseAt(i, j) + H[j * nx + i];
  };
  const BK = new Int32Array(16384),
    BW = new Float32Array(16384);
  function deposit(x, z, vol, rad, loose, asp, ang, crumble = 1) {
    const r = Math.min(0.12, Math.max(rad, cs * 1.8) * 1.35),
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      sq = Math.sqrt(Math.min(3, asp));
    const ru = r * sq,
      rv = r / Math.sqrt(sq),
      ex = Math.abs(ca) * ru + Math.abs(sa) * rv,
      ez = Math.abs(sa) * ru + Math.abs(ca) * rv;
    const i0 = Math.max(1, Math.floor((x - ex - x0) * inv)),
      i1 = Math.min(nx - 2, Math.ceil((x + ex - x0) * inv));
    const j0 = Math.max(1, Math.floor((z - ez - z0) * inv)),
      j1 = Math.min(nz - 2, Math.ceil((z + ez - z0) * inv));
    let n = 0,
      ws = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * cs - x,
          dz = z0 + (j + 0.5) * cs - z;
        const u = (dx * ca + dz * sa) / ru,
          v = (-dx * sa + dz * ca) / (rv * (1 - 0.45 * u)),
          q = 1 - u * u - v * v;
        if (q <= 0 || n >= 16384) continue;
        const ti = tileOf(i, j);
        if (!haveMat[ti]) ensureMat(ti);
        const k = j * nx + i,
          g = q * (0.4 + 1.2 * grain[k]);
        const w = g * (1 - 0.6 * crumble + crumble * 1.6 * crumb[k] * crumb[k] + 0.4 * crumble * 0.3);
        BK[n] = k;
        BW[n++] = w;
        ws += w;
      }
    if (ws <= 0) return;
    const s = vol / (ws * cs * cs);
    for (let m = 0; m < n; m++) {
      const k = BK[m],
        a = s * BW[m];
      H[k] += a;
      if (a > 0) L[k] += a * loose;
      if (a > 0.0015 || a < -0.0015) mark(k);
      else dirty(k);
    }
  }
  function chip(x, z, vol) {
    const rad = Math.max(cs * 1.6, Math.cbrt(vol) * 1.25),
      k0 = cellK(x, z);
    if (k0 < 0) return;
    mat(k0 % nx, (k0 / nx) | 0);
    const ci = k0 % nx,
      cj = (k0 / nx) | 0,
      n = Math.ceil(rad * 1.6 * inv),
      ang = R() * 6.283,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    const amp = Math.min(0.011, (vol / (Math.PI * rad * rad)) * 2),
      tilt = 0.7;
    for (let b = -n; b <= n; b++)
      for (let a = -n; a <= n; a++) {
        const i = ci + a,
          j = cj + b;
        if (i < 2 || j < 2 || i >= nx - 2 || j >= nz - 2) continue;
        const u = ((a * ca + b * sa) * cs) / rad,
          v = (((-a * sa + b * ca) * cs) / rad) * 1.6;
        const d =
          Math.max(Math.abs(u) * 0.9 + Math.abs(v) * 0.45, Math.abs(v) * 1.0 - u * 0.3) +
          (grain[j * nx + i] - 0.5) * 0.6;
        if (d >= 1) continue;
        const e = Math.min(1, (1 - d) * 2.2),
          k = j * nx + i,
          h = amp * e * (1 + tilt * u);
        if (H[k] > 0.03) continue;
        H[k] += h;
        L[k] += h * P.chunkLoose;
        mark(k);
      }
  }
  function spawn(t, x, y, z, vx, vy, vz, vol, kind, comp, record) {
    let r = Math.cbrt(vol * 0.2387);
    if (r < 0.002) return;
    let drag = Math.min(6, 0.012 / r + 0.2);
    if (kind === 3) drag = 1.0;
    const p = {
      t,
      x,
      y,
      z,
      x0: x,
      y0: y,
      z0: z,
      vx,
      vy,
      vz,
      vx0: vx,
      vy0: vy,
      vz0: vz,
      r,
      vol,
      kind,
      comp,
      drag,
      id: -1,
      seed: R() * 1000,
      age: 0,
      ground: 0,
    };
    if (record && nC < MAXC && (kind <= 2 || (r > P.solid * 1.8 && R() < 0.25))) {
      p.id = nC++;
    }
    live.push(p);
    stats.clumps++;
    return p;
  }
  function finish(p, t) {
    if (p.id < 0) return;
    clumps.set(
      [
        p.t,
        t,
        p.x0,
        p.y0,
        p.z0,
        p.r,
        p.vx0,
        p.vy0,
        p.vz0,
        p.drag,
        p.seed,
        p.kind,
        p.comp,
        (p.seed % 1) * 2 - 1,
        p.x,
        p.y,
        p.z,
        p.rest || 0,
        1e4,
        0,
      ],
      p.id * CLUMP_FLOATS,
    );
  }
  const G9 = 9.81;
  const restGrid = new Map(),
    restKey = (x, z) => Math.floor(x * 10) * 4096 + Math.floor(z * 10);
  function land(p, t) {
    const sp = Math.hypot(p.vx, p.vy, p.vz);
    let { x, y, z, vol, r } = p;
    const spread = 1.6 + Math.min(1.4, sp * 0.5),
      hs = Math.hypot(p.vx, p.vz);
    const ang = hs > 0.15 ? Math.atan2(p.vz, p.vx) + (R() - 0.5) * 0.6 : R() * 6.283,
      asp = 1.1 + Math.min(1.6, hs * 0.8);
    if (sp > 1.8 && r > 0.014 && p.kind !== 3 && R() < 0.6) {
      const nCh = 2 + Math.floor(R() * 3);
      for (let c = 0; c < nCh; c++) {
        const cv = p.vol * (0.1 + 0.12 * R());
        vol -= cv;
        const a = ang + (R() - 0.5) * 2.4,
          s = sp * (0.15 + 0.25 * R());
        spawn(
          t,
          x,
          Math.max(y, surf(x, z) || y) + 0.005,
          z,
          p.vx * 0.3 + Math.cos(a) * s,
          Math.abs(p.vy) * 0.12 + 0.25 + R() * 0.4,
          p.vz * 0.3 + Math.sin(a) * s,
          cv,
          p.kind,
          p.comp * 0.5,
          true,
        );
      }
      r = Math.cbrt(vol * 0.2387);
    }
    const k0 = cellK(x, z);
    const inPit = k0 >= 0 && H[k0] < -0.05;
    const keep = (p.kind >= 3 ? 1.0 : p.kind === 1 ? 0.4 : 0.15) * P.restKeep * (inPit ? 2.2 : 0.6);
    if (p.id >= 0 && r > (p.kind >= 3 ? P.solid * 1.7 : P.solid * 1.3) && time > t0 && R() < keep) {
      p.rest = r / p.r;
      const sinkF = 0.5 + 0.3 * R() + Math.min(0.2, sp * 0.08);
      p.y = y + r * (0.6 - sinkF);
      finish(p, t);
      const gk = restKey(x, z);
      let l = restGrid.get(gk);
      if (!l) restGrid.set(gk, (l = []));
      l.push(p.id);
      restH.set(p.id, H[k0]);
      deposit(x, z, vol * sinkF * 0.5, r * 2.4, 1, 1.3, ang);
      return;
    }
    finish(p, t);
    crumble(x, z, vol * (inPit ? 0.7 : P.landKeep), r * spread * (inPit ? 1 : 1.3), asp, ang);
  }
  function crumble(x, z, vol, rad, asp, ang) {
    if (vol > 4e-6) {
      const share = 0.25,
        ca = Math.cos(ang),
        sa = Math.sin(ang),
        nCh = 2 + Math.min(4, (vol / 8e-6) | 0);
      let left = vol * share;
      for (let c = 0; c < nCh && left > 6e-7; c++) {
        const cv = Math.min(1.4e-5, left * (c === nCh - 1 ? 1 : 0.55));
        left -= cv;
        const u = (R() - 0.3) * rad * 1.6 * asp * 0.7,
          v = (R() - 0.5) * rad;
        chip(x + ca * u - sa * v, z + sa * u + ca * v, cv);
      }
      vol = vol * (1 - share) + left;
    }
    deposit(x, z, vol, rad, 1, asp, ang);
  }
  const restH = new Map();
  function checkRest() {
    for (const l of restGrid.values())
      for (let n = l.length - 1; n >= 0; n--) {
        const id = l[n],
          o = id * CLUMP_FLOATS,
          k = cellK(clumps[o + 14], clumps[o + 16]),
          rr = clumps[o + 5] * clumps[o + 17];
        if (Math.abs(H[k] - restH.get(id)) < Math.max(0.008, rr * 0.7)) continue;
        clumps[o + 18] = time;
        l[n] = l[l.length - 1];
        l.pop();
        if (H[k] < restH.get(id))
          crumble(clumps[o + 14], clumps[o + 16], 4.19 * rr ** 3 * 0.5, rr * 2.5, 1.4, R() * 6.28);
      }
  }
  function disturb(x, y, z, vx, vy, vz) {
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        if (a && b) continue;
        const l = restGrid.get(restKey(x + a * 0.1, z + b * 0.1));
        if (!l) continue;
        for (let n = l.length - 1; n >= 0; n--) {
          const o = l[n] * CLUMP_FLOATS,
            rr = clumps[o + 5] * clumps[o + 17];
          const dx = clumps[o + 14] - x,
            dz = clumps[o + 16] - z,
            d = Math.hypot(dx, dz);
          if (d > rr * 0.7 + 0.012 || clumps[o + 1] > time - 0.3 || y > clumps[o + 15] + rr * 0.7) continue;
          clumps[o + 18] = time;
          l[n] = l[l.length - 1];
          l.pop();
          const sp = Math.hypot(vx, vy, vz),
            vol = 4.19 * rr ** 3;
          if (sp > 0.8 && R() < 0.5)
            spawn(
              time,
              clumps[o + 14],
              clumps[o + 15] + 0.01,
              clumps[o + 16],
              vx * 0.5 + (dx / (d + 1e-4)) * 0.4,
              0.4 + sp * 0.35 * (0.5 + R()),
              vz * 0.5 + (dz / (d + 1e-4)) * 0.4,
              vol * 0.8,
              clumps[o + 11] >= 3 ? 2 : clumps[o + 11],
              clumps[o + 12],
              true,
            );
          else deposit(clumps[o + 14] + dx, clumps[o + 16] + dz, vol * 0.4, rr * 2.4, 1, 1.2, R() * 6.28);
        }
      }
  }
  const snaps = [];
  const tileKeys = new Array(NT).fill(null);
  const lastSnapT = new Float32Array(NT).fill(-1e9),
    tileWait = new Float32Array(NT);
  function snapTile(ti, t) {
    const i0 = (ti % tnx) * TILE,
      j0 = Math.floor(ti / tnx) * TILE,
      s = new Uint32Array(TILE * TILE);
    let o = 0;
    for (let j = 0; j < TILE; j++)
      for (let i = 0; i < TILE; i++) {
        const k = (j0 + j) * nx + i0 + i;
        const h = Math.max(-32000, Math.min(32000, Math.round(H[k] * 20000)));
        const c = Math.min(255, Math.round(C[k] * 255)),
          l = Math.min(255, Math.round(Math.min(1, L[k] / 0.02) * 255));
        s[o++] = ((h & 0xffff) | (c << 16) | (l << 24)) >>> 0;
      }
    let keys = tileKeys[ti];
    if (!keys) keys = tileKeys[ti] = [];
    if (keys.length) {
      const prev = snaps[keys[keys.length - 1].i];
      let big = 0;
      for (o = 0; o < s.length; o++)
        if (prev[o] !== s[o]) {
          const a = (prev[o] << 16) >> 16,
            b = (s[o] << 16) >> 16;
          if (Math.abs(a - b) > 8 || prev[o] >>> 16 !== s[o] >>> 16) {
            big = 1;
            break;
          }
        }
      if (!big) return false;
    }
    keys.push({ t, i: snaps.length });
    snaps.push(s);
    lastSnapT[ti] = t;
    return true;
  }
  function holdTile(ti, t) {
    let keys = tileKeys[ti];
    if (!keys) {
      keys = tileKeys[ti] = [];
      keys.push({ t: -100, i: 0 });
    }
    const last = keys[keys.length - 1];
    if (t - last.t > 0.12) keys.push({ t, i: last.i });
  }
  snaps.push(new Uint32Array(TILE * TILE));
  let step = 0,
    time = t0;
  let Mc = new Float32Array(matrices(t0)),
    Mp = new Float32Array(Mc);
  const colW = new Float32Array(N);
  let curW = 1;
  const touchCell = (k, y, vx, vy, vz) => {
    if (colT[k] !== step) {
      colT[k] = step;
      colY[k] = y;
      colV[k * 3] = vx;
      colV[k * 3 + 1] = vy;
      colV[k * 3 + 2] = vz;
      colW[k] = curW;
      touched.push(k);
    } else if (y + (1 - curW) * 0.05 < colY[k] + (1 - colW[k]) * 0.05) {
      colY[k] = y;
      colV[k * 3] = vx;
      colV[k * 3 + 1] = vy;
      colV[k * 3 + 2] = vz;
      colW[k] = curW;
    }
  };
  function splat(x, y, z, r, vx, vy, vz) {
    const n = Math.ceil(r * inv),
      ci = Math.floor((x - x0) * inv),
      cj = Math.floor((z - z0) * inv);
    if (ci < n + 1 || cj < n + 1 || ci >= nx - n - 1 || cj >= nz - n - 1) return;
    for (let b = -n; b <= n; b++)
      for (let a = -n; a <= n; a++) {
        const dx = x0 + (ci + a + 0.5) * cs - x,
          dz = z0 + (cj + b + 0.5) * cs - z,
          q = r * r - dx * dx - dz * dz;
        if (q <= 0 && (a || b)) continue;
        touchCell((cj + b) * nx + ci + a, y + r - Math.sqrt(Math.max(q, 0)), vx, vy, vz);
      }
  }
  const impT = impact ? impact.t : 1e9;
  let carved = [];
  const [iux, iuz, ihr] = impact
    ? (() => {
        const v = impact.velocity || [0, -1, 0],
          l = Math.hypot(v[0], v[2]);
        return l > 1e-3 ? [v[0] / l, v[2] / l, l / Math.hypot(l, v[1])] : [0, 0, 0];
      })()
    : [0, 0, 0];
  function addBin(i, j, b, cy, top, pv, vx, vy, vz, sp, k, forceKind) {
    const x = x0 + (i + 0.5) * cs,
      z = z0 + (j + 0.5) * cs;
    const fast = sp > 0.9 && time > impT - 0.8 && time < impT + 0.5;
    const bs = fast ? 0.05 : 0.025;
    const key = hash3(Math.floor(x / bs), Math.floor(cy / bs), Math.floor(z / bs), 77);
    let B = bins.get(key);
    if (!B)
      bins.set(
        key,
        (B = {
          vol: 0,
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          top: -9,
          depth: 0,
          t: time,
          lim: fast ? 1e-6 + 3e-5 * R() ** 3 : 0.8e-6 + 6e-6 * R() ** 3,
          kind: forceKind,
          comp: C[k],
          kick: 0,
        }),
      );
    B.vol += pv;
    B.x += x * pv;
    B.y += cy * pv;
    B.z += z * pv;
    B.vx += vx * pv;
    B.vy += vy * pv;
    B.vz += vz * pv;
    B.top = Math.max(B.top, top);
    B.depth = Math.max(B.depth, b - cy);
    B.tl = time;
    return B;
  }
  const brushed = new Float32Array(N);
  let bc0x = NaN,
    bc0z = 0,
    dragX = 0,
    dragZ = 0,
    dragW = 0;
  function trackBody() {
    if (!haveC || time < impT + 0.3 || time > impT + 3) return;
    let bx = 0,
      bz = 0;
    for (const g of G) {
      const o = g.b * 16,
        [x, y, z] = g.c;
      bx += Mc[o] * x + Mc[o + 4] * y + Mc[o + 8] * z + Mc[o + 12];
      bz += Mc[o + 2] * x + Mc[o + 6] * y + Mc[o + 10] * z + Mc[o + 14];
    }
    bx /= G.length;
    bz /= G.length;
    if (bc0x !== bc0x) {
      bc0x = bx;
      bc0z = bz;
    }
    dragX = bx - bc0x;
    dragZ = bz - bc0z;
    dragW = 1;
  }
  function carve(forceKind = -1) {
    carved.length = 0;
    for (let n = 0; n < touched.length; n++) {
      const k = touched[n],
        i = k % nx,
        j = (k / nx) | 0;
      const b = baseAt(i, j),
        top = b + H[k];
      let cy = colY[k];
      const w = colW[k];
      const vx = colV[k * 3],
        vy = colV[k * 3 + 1],
        vz = colV[k * 3 + 2];
      if (cy >= top - 0.0003) continue;
      const hs = Math.hypot(vx, vz),
        sp = Math.sqrt(hs * hs + vy * vy);
      if (forceKind < 0 && w < 1) {
        const ti = tileOf(i, j);
        if (!haveMat[ti]) ensureMat(ti);
        const full = b - cy,
          dshare = Math.max(0, w * (full - 0.004)) * (0.5 + grain[k]) + (w > 0.6 ? (w - 0.6) * 0.01 : 0);
        if (P.kickKeep > 0 && (hs > 1.3 || vy > 0.5) && brushed[k] < full && full < 0.12) {
          const kv = (Math.min(full, top - cy) - brushed[k]) * cs * cs * (1 - P.absorbSide) * P.bulk * P.kickKeep;
          brushed[k] = full;
          if (kv > 2e-11) addBin(i, j, b, cy, top, kv, vx, vy, vz, sp, k, forceKind).kick += kv;
        }
        cy = Math.max(cy, Math.min(top, b) - Math.max(0, dshare));
        if (cy >= top - 0.0005) continue;
      } else if (w >= 1 && forceKind < 0 && hs > 0.35 && b - cy < 0.1) {
        const sweep = Math.min(1, (hs - 0.35) / 0.8) * (1 - Math.min(1, Math.max(0, -vy - 0.3 * hs) / 0.8));
        if (
          sweep > 0 &&
          !(
            impact &&
            Math.abs(time - impT - 0.6) < 1.0 &&
            Math.hypot(x0 + i * cs - impact.position[0], z0 + j * cs - impact.position[2]) < 0.55
          )
        ) {
          cy += (top - cy) * P.backfill * 0.7 * sweep;
          if (cy >= top - 0.0003) continue;
        }
      }
      const cut = top - cy,
        drop = Math.min(cut, 0.08);
      if (b - cy > P.infillFrom && forceKind < 0 && (b - cy > 0.12 || (haveC && time < impT + 3))) {
        if (!INF[k]) infList.push(k);
        INF[k] = 1;
        MD[k] = Math.max(MD[k], b - cy);
      }
      H[k] = cy - b;
      const looseTaken = Math.min(L[k], drop);
      L[k] -= looseTaken;
      const down = Math.max(0, -vy) / (sp + 0.05);
      let absorb = P.absorbSide + (P.absorbDown - P.absorbSide) * down;
      absorb *= 1 - 0.12 * C[k];
      if (LK) absorb = 1 - Math.min(0.6, (1 - absorb) * LK.push[k]);
      C[k] = Math.min(1, C[k] + drop * (0.4 + down) * 14 * w * (LK ? LK.pack[k] : 1));
      const vol = cut * cs * cs;
      const lost = looseTaken * cs * cs;
      const pv =
        (looseTaken > 0
          ? lost * (H[k] < -0.03 ? 0.12 : 0.35) + Math.max(0, vol - lost) * (1 - absorb)
          : vol * (1 - absorb)) *
        P.bulk *
        (w < 0.6 ? 0.3 : 1);
      stats.removed += vol;
      stats.pushed += pv;
      mark(k);
      carved.push(k, cut);
      if (restGrid.size && R() < 0.08) disturb(x0 + (i + 0.5) * cs, cy, z0 + (j + 0.5) * cs, vx, vy, vz);
      addBin(i, j, b, cy, top, pv, vx, vy, vz, sp, k, forceKind);
      if (forceKind < 0 && time > impT - 0.05 && time < impT + 0.5 && sp > 1.0) {
        shockE += cut * sp * sp;
        shockX += (i * cs + x0) * cut;
        shockZ += (j * cs + z0) * cut;
        shockW += cut;
        shockD = Math.max(shockD, -H[k]);
        footStamp(i, j, -H[k]);
      }
    }
  }
  const INF = new Uint8Array(N),
    MD = new Float32Array(N);
  const infList = [];
  function infill(all) {
    let w = 0;
    for (let n = 0; n < infList.length; n++) {
      const k = infList[n];
      mat(k % nx, (k / nx) | 0);
      let loss = P.infill * (0.45 + 1.1 * (0.6 * patch[k] + 0.4 * grain[k]));
      if (P.closeOut > 0 && haveC) {
        const back = -((x0 + (k % nx) * cs - scx) * iux + (z0 + ((k / nx) | 0) * cs - scz) * iuz);
        loss += P.closeOut * Math.min(1, Math.max(0, (back + 0.02) / 0.25)) * (0.6 + 0.8 * patch[k]);
      }
      loss = Math.min(0.85, loss);
      const tgt = -(MD[k] - (MD[k] - P.infillFrom) * loss) + (lump2[k] - 0.4) * P.relief * 1.5;
      const gap = LK ? LK.room(k, tgt - H[k]) : tgt - H[k];
      if (gap < 0.001) {
        INF[k] = 0;
        continue;
      }
      if (!all && colT[k] > step - 6) {
        infList[w++] = k;
        continue;
      }
      const a = all ? gap : Math.max(0.001, gap * 0.3);
      H[k] += a;
      L[k] += a;
      C[k] *= 0.85;
      mark(k);
      if (all) INF[k] = 0;
      else infList[w++] = k;
    }
    infList.length = w;
  }
  const OFF = Int32Array.from([1, nx + 1, nx, nx - 1, -1, -nx - 1, -nx, -nx + 1]);
  const IL = Float64Array.from([1, Math.SQRT1_2, 1, Math.SQRT1_2, 1, Math.SQRT1_2, 1, Math.SQRT1_2]);
  const wallK = P.wall * cs * Math.pow(P.cohesion / 0.12, 0.5),
    looseK = P.repose * cs,
    shK = P.shallow * cs,
    capK = P.cap * cs;
  const minK = Math.min(looseK, wallK) * 0.5,
    tol = 0.0004;
  const held = [],
    EX = new Float64Array(8);
  let rs = (seed * 2654435761) >>> 0 || 1;
  const act = (k) => {
    if (!inAct[k]) {
      inAct[k] = 1;
      nextAct.push(k);
    }
  };
  const inb = (k) => {
    const i = k % nx;
    return i > 4 && i < nx - 5 && k > nx * 5 && k < N - nx * 5;
  };
  const supported = (k) => colT[k] > step - 5 && colW[k] >= 1 && colY[k] <= baseAt(k % nx, (k / nx) | 0) + H[k] + 0.005;
  const LIM = new Float32Array(N),
    AP = new Float32Array(N),
    RB = new Uint8Array(N);
  const setm = (k) => {
    mat(k % nx, (k / nx) | 0);
    LIM[k] = Math.max(0.55, 1 + P.wallVar * (2 * patch[k] - 1) + P.aggVar * (grain[k] - 0.5));
  };
  const DX = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071],
    DZ = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];
  const BIAS = Float64Array.from(DX.map((d, m) => 1 + P.bias * ihr * -(d * iux + DZ[m] * iuz)));
  const touchTile = (c) => {
    const ti = (((c / nx) | 0) >> 5) * tnx + ((c % nx) >> 5);
    if (!tileDirty[ti]) {
      tileDirty[ti] = 1;
      dirtyTiles.push(ti);
    }
  };
  const bond = (c, g) => {
    const want = (lump2[c] - 0.4) * P.relief * Math.min(1.4, Math.max(0, -H[c] / 0.06)),
      d = (want - AP[c]) * g;
    if (d > 0.00015 || d < -0.00015) {
      AP[c] += d;
      H[c] += d;
    }
  };
  function settle(c, a) {
    if (H[c] + a > -0.004) {
      a = -0.004 - H[c];
      if (a < 0.0002) return;
    }
    if (LK && (a = LK.room(c, a)) < 0.0002) return;
    if (LIM[c] === 0) setm(c);
    H[c] += a;
    L[c] += a;
    bond(c, 0.3);
    touchTile(c);
    act(c);
  }
  function runout(c, bq, left, deep) {
    const run = deep ? 14 : 6,
      keep = deep ? 0.1 : 0.18,
      floor = looseK * 0.2;
    if (left < 0.0025) {
      settle(c, left);
      return;
    }
    for (let r = 0; r < run && left > 0.001; r++) {
      rs ^= rs << 13;
      rs ^= rs >>> 17;
      rs ^= rs << 5;
      const w = (rs & 3) === 0 ? 1 : (rs & 3) === 1 ? 7 : 0;
      let m = (bq + w) & 7,
        c2 = c + OFF[m];
      if (H[c] - H[c2] < floor) {
        m = bq;
        c2 = c + OFF[m];
        if (H[c] - H[c2] < floor) break;
      }
      if (!inb(c2)) break;
      if (colT[c2] > step - 5 && supported(c2)) {
        left *= 0.3;
        break;
      }
      if (left * keep > 0.0008) {
        settle(c, left * keep);
        left *= 1 - keep;
      }
      c = c2;
      if ((rs & 12) === 0) bq = m;
    }
    const side = OFF[(bq + 2) & 7];
    if (left > 0.003 && Math.abs(H[c + side] - H[c]) < 0.01 && Math.abs(H[c - side] - H[c]) < 0.01) {
      settle(c, left * 0.5);
      settle(c + side, left * 0.25);
      settle(c - side, left * 0.25);
    } else settle(c, left);
  }
  function flow(k) {
    const hk = H[k],
      u = hk - AP[k];
    let best = 0,
      bq = 0;
    for (let m = 0; m < 8; m++) {
      const o = k + OFF[m],
        s = (u - H[o] + AP[o]) * IL[m];
      EX[m] = s;
      if (s > best) {
        best = s;
        bq = m;
      }
    }
    if (best < minK) return;
    const kk = k + OFF[bq];
    if (LIM[k] === 0) setm(k);
    let lim;
    const raised = hk > 0.002;
    const fk = k + OFF[bq] * 4,
      hl = Math.min(H[kk], H[fk]);
    if (raised) lim = looseK * LIM[k];
    else {
      const sh = 1 - (-hl - 0.08) / 0.06;
      lim = (wallK + (sh > 0 ? shK * (sh < 1 ? sh : 1) : 0)) * LIM[k];
      if (hl < -0.1 && haveC) lim *= BIAS[bq];
      if (hk > -0.03) {
        const f = P.lip * (0.8 + 0.4 * grain[k]);
        lim *= f + (hk < 0 ? -hk * 33.3 * (1 - f) : 0);
      }
      lim = Math.min(capK, lim * 0.95);
    }
    if (LK) lim = LK.slope(k, kk, raised, lim);
    if (best < lim + tol) return;
    if (colT[kk] > step - 5 && supported(kk)) {
      held.push(k);
      return;
    }
    let tot = 0;
    for (let m = 0; m < 8; m++) {
      const e = EX[m] - lim;
      if (e > 0) {
        EX[m] = e;
        tot += e;
      } else EX[m] = 0;
    }
    const sc = Math.min(0.3, (0.5 * (best - lim)) / tot);
    const mv = tot * sc;
    if (raised) {
      for (let m = 0; m < 8; m++)
        if (EX[m] > 0) {
          const o = k + OFF[m],
            a = EX[m] * sc;
          H[o] += a;
          L[o] += a;
          act(o);
          touchTile(o);
        }
      H[k] -= mv;
      L[k] = Math.max(0, L[k] - mv);
      act(k);
      touchTile(k);
      return;
    }
    const deep = hl < -0.11,
      hinge = deep ? P.hingeDeep : P.hinge;
    const dn = mv * (1 - hinge);
    H[k] -= dn;
    L[k] = Math.max(L[k] - dn, 0.003 + 0.006 * grain[k]);
    bond(k, 0.15);
    act(k);
    touchTile(k);
    stats.collapsed += dn * cs * cs;
    runout(kk, bq, dn * P.talus + mv * hinge, deep);
    if (hk > -0.03 && RB[k] < 24) {
      RB[k]++;
      round(k);
    }
  }
  function round(k) {
    const m = 0.25 * (H[k + 2] + H[k - 2] + H[k + 2 * nx] + H[k - 2 * nx]),
      e = H[k] - m;
    if (e > 0.0015) {
      const a = e * 0.2;
      H[k] -= a;
    }
  }
  function relax(iters) {
    if (held.length) {
      for (let n = 0; n < held.length; n++) act(held[n]);
      held.length = 0;
    }
    for (let it = 0; it < iters; it++) {
      active = nextAct;
      nextAct = [];
      const len = active.length;
      for (let n = 0; n < len; n++) inAct[active[n]] = 0;
      for (let n = 0; n < len; n++) {
        const k = active[it & 1 ? len - 1 - n : n];
        if (!inb(k)) continue;
        flow(k);
        let up = 0,
          uq = 0;
        const h = H[k] - AP[k];
        for (let m = 0; m < 8; m++) {
          const o = k + OFF[m],
            s = (H[o] - AP[o] - h) * IL[m];
          if (s > up) {
            up = s;
            uq = m;
          }
        }
        if (up > minK && inb(k + OFF[uq])) flow(k + OFF[uq]);
      }
      if (!nextAct.length) break;
    }
  }
  function release(force) {
    for (const [key, B] of bins) {
      if (B.vol <= 0) {
        bins.delete(key);
        continue;
      }
      if (!force && B.vol < B.lim && time - B.tl < 0.1) continue;
      if (!force && B.vol < B.lim * 0.3 && time - B.tl < 0.4) continue;
      bins.delete(key);
      const w = 1 / B.vol,
        x = B.x * w,
        y = B.y * w,
        z = B.z * w;
      let vx = B.vx * w,
        vy = B.vy * w,
        vz = B.vz * w;
      let sp = Math.hypot(vx, vy, vz);
      const cl = Math.min(1, 3.5 / (sp + 1e-6));
      vx *= cl;
      vy *= cl;
      vz *= cl;
      sp *= cl;
      const r = Math.cbrt(B.vol * 0.2387);
      let ox = 0,
        oz = 0;
      const nearImp =
        impact &&
        time > impT - 0.05 &&
        time < impT + 2.2 &&
        Math.hypot(x - impact.position[0], z - impact.position[2]) < 0.5;
      if (nearImp) {
        const cx = shockW > 0 ? shockX / shockW : impact.position[0],
          cz = shockW > 0 ? shockZ / shockW : impact.position[2];
        ox = x - cx;
        oz = z - cz;
      } else {
        const i = Math.floor((x - x0) * inv),
          j = Math.floor((z - z0) * inv);
        const g = 4;
        const at = (a, b) => H[Math.max(0, Math.min(nz - 1, j + b)) * nx + Math.max(0, Math.min(nx - 1, i + a))];
        ox = at(g, 0) - at(-g, 0);
        oz = at(0, g) - at(0, -g);
      }
      let ol = Math.hypot(ox, oz);
      if (ol < 1e-5) {
        const a = R() * 6.283;
        ox = Math.cos(a);
        oz = Math.sin(a);
        ol = 1;
      }
      ox /= ol;
      oz /= ol;
      const ja = (R() - 0.5) * 1.1,
        ca = Math.cos(ja),
        sa = Math.sin(ja);
      [ox, oz] = [ox * ca - oz * sa, ox * sa + oz * ca];
      const kickOnly = B.kick > B.vol * 0.7,
        ang = Math.atan2(oz, ox);
      const kind = nearImp ? (time < impT + 0.45 ? 1 : 2) : 0;
      if (B.kind === 9) {
        depositOut(x, z, ox, oz, B.vol, r);
        continue;
      }
      const hs = Math.hypot(vx, vz);
      if (kind === 2 && dragW && Math.hypot(dragX, dragZ) > 0.03) {
        const dl = Math.hypot(dragX, dragZ);
        ox = ox * 0.5 + dragX / dl;
        oz = oz * 0.5 + dragZ / dl;
        const n1 = Math.hypot(ox, oz) || 1;
        ox /= n1;
        oz /= n1;
      }
      let ex = x,
        ez = z;
      for (let s = 0; s < 30 && cellK(ex + ox * 0.01, ez + oz * 0.01) >= 0 && cellK(ex, ez) >= 0; s++) {
        const i = Math.floor((ex - x0) * inv),
          j = Math.floor((ez - z0) * inv),
          k = j * nx + i;
        if (!(colT[k] === step) || colY[k] > baseAt(i, j) + H[k] + 0.03) break;
        ex += ox * cs;
        ez += oz * cs;
      }
      const gy = surf(ex, ez);
      if (gy !== gy) continue;
      if (kind === 1 && sp > 0.5) {
        const i = Math.floor((x - x0) * inv),
          j = Math.floor((z - z0) * inv),
          bs = baseAt(i, j);
        const shall = Math.max(0, 1 - (bs - y) / 0.16);
        const s =
          (0.5 + 1.3 * R()) *
          spray(ang, 0) *
          Math.min(sp, 3) *
          0.62 *
          P.ejectGain *
          Math.pow(0.012 / Math.max(r, 0.006), 0.25) *
          (0.35 + 0.65 * shall);
        const el = 0.45 + R() * 0.75,
          ce = Math.cos(el),
          se = Math.sin(el);
        spawn(
          time + R() * dt,
          ex,
          Math.max(gy, y) + r + 0.005,
          ez,
          ox * s * ce + vx * 0.55,
          s * se + 0.2,
          oz * s * ce + vz * 0.55,
          B.vol,
          1,
          0.3 * R(),
          true,
        );
      } else if (kind === 2 && hs > 0.4 && R() < 0.18) {
        const s = Math.min(2.5, 0.55 + hs * (0.4 + 0.7 * R())) * P.ejectGain,
          el = 0.1 + 0.75 * R() * R() + 0.1,
          ce = Math.cos(el),
          d1 = (vx / hs) * 0.3 + ox,
          d2 = (vz / hs) * 0.3 + oz,
          n1 = Math.hypot(d1, d2) || 1;
        spawn(
          time,
          ex,
          gy + r + 0.01,
          ez,
          (d1 / n1) * s * ce,
          s * Math.sin(el),
          (d2 / n1) * s * ce,
          B.vol,
          2,
          0.1 + 0.2 * R(),
          true,
        );
      } else if ((hs > 1.3 && R() < 0.35) || (vy > 0.5 && R() < 0.4 && (kind === 2 || R() < 0.5))) {
        if (vy > 0.5 && R() < 0.5) {
          spawn(
            time,
            x,
            Math.max(y, gy - 0.03) + r,
            z,
            vx * 0.7 + ox * 0.3,
            Math.min(2, vy * (0.5 + 0.6 * R()) + 0.2),
            vz * 0.7 + oz * 0.3,
            B.vol,
            kind,
            0.2,
            true,
          );
        } else if (hs > 0.5) {
          const g = 0.25 + 0.4 * R(),
            up = kind === 0 && hs > 0.9 ? 0.6 + 0.9 * R() * Math.min(hs, 2.5) * 0.6 : 0.2 + 0.5 * R();
          const rec = hs > 0.8;
          if (rec)
            spawn(time, ex, gy + r + 0.004, ez, vx * g + ox * 0.3, up, vz * g + oz * 0.3, B.vol, kind, 0.3, true);
          else if (!kickOnly) pile(ex, ez, ox, oz, B.vol, r, kind);
        } else if (!kickOnly) pile(ex, ez, ox, oz, B.vol, r, kind);
      } else if (!kickOnly) pile(ex, ez, ox, oz, B.vol, r, kind);
    }
  }
  let spillAcc = 0;
  function pile(ex, ez, ox, oz, vol, r, kind) {
    if (vol < 1.5e-7) return;
    let k = cellK(ex, ez);
    if (k < 0) return;
    for (let s = 0, smax = kind === 2 ? 30 : 10; s < smax && H[k] < -0.015; s++) {
      ex += ox * cs * 1.5;
      ez += oz * cs * 1.5;
      k = cellK(ex, ez);
      if (k < 0) return;
    }
    mat(k % nx, (k / nx) | 0);
    if (haveC && H[k] > -0.03 && Math.hypot(ex - scx, ez - scz) < 0.6) {
      spillAcc += vol;
      if (spillAcc > 8e-4 && time > impT + 0.4) {
        spill(spillAcc * P.spoil);
        spillAcc = 0;
      }
      return;
    }
    const gate = Math.max(0, patch[k] * 2.4 - 0.3);
    if (gate <= 0.05) return;
    const d = 0.01 + 0.014 * R();
    if (kind === 0 && H[k] > 0.006) return;
    crumble(
      ex + ox * d,
      ez + oz * d,
      Math.min(vol * gate * P.pileGain, 1.5e-5),
      r * 2.4 + 0.006,
      1.8,
      Math.atan2(oz, ox) + 1.5708,
    );
  }
  function depositOut(x, z, ox, oz, vol, r) {
    pile(x, z, ox, oz, vol, r, 0);
  }
  function spray(ang, o = 0) {
    const n = vnoise(Math.cos(ang) * 1.7 + 7 + o, Math.sin(ang) * 1.7 + 7, seed + 61);
    return 0.55 + 0.95 * n;
  }
  function fly(t) {
    for (let n = live.length - 1; n >= 0; n--) {
      const p = live[n],
        a = t - p.t;
      if (a <= 0) continue;
      const k = p.drag,
        e = Math.exp(-k * a),
        f = (1 - e) / k,
        vt = -G9 / k;
      p.x = p.x0 + p.vx0 * f;
      p.z = p.z0 + p.vz0 * f;
      p.y = p.y0 + vt * a + (p.vy0 - vt) * f;
      p.vx = p.vx0 * e;
      p.vz = p.vz0 * e;
      p.vy = vt + (p.vy0 - vt) * e;
      const g = surf(p.x, p.z);
      if (g !== g) {
        finish(p, t);
        p.dead = 1;
        continue;
      }
      if ((p.y < g + p.r * 0.5 && p.vy < 0) || a > 3) {
        p.dead = 1;
        p.y = g;
        const i = Math.floor((p.x - x0) * inv),
          j = Math.floor((p.z - z0) * inv),
          kk = j * nx + i;
        if (colT[kk] === step && colY[kk] < g + 0.01) {
          if (p.kind === 3 && p.r > 0.004 && (p.wait = (p.wait || 0) + 1) < 20) {
            p.t = t;
            p.x0 += p.vx0 * 0.1;
            p.z0 += p.vz0 * 0.1;
            p.y0 = p.y = g + 0.03;
            p.vy0 = 0;
            p.dead = 0;
            continue;
          }
          finish(p, t);
          C[kk] = Math.min(1, C[kk] + 0.2);
          continue;
        }
        stats.pending = 1;
        land(p, t);
      }
    }
    let w = 0;
    for (let n = 0; n < live.length; n++) if (!live[n].dead) live[w++] = live[n];
    live.length = w;
  }
  let shockE = 0,
    shockX = 0,
    shockZ = 0,
    shockW = 0,
    shockD = 0,
    shockDone = 0,
    shockVol = 0;
  let scx = 0,
    scz = 0,
    haveC = false;
  const FC = 4,
    fnx = nx / FC,
    fnz = nz / FC,
    foot = new Float32Array(fnx * fnz);
  function footStamp(i, j, d) {
    const q = (j >> 2) * fnx + (i >> 2);
    foot[q] = Math.max(foot[q], d);
  }
  function excavate() {
    if (!P.crater || shockE <= 0 || shockW <= 0) return;
    const E = shockE * cs * cs;
    if (E < shockDone + 0.003 && !(shockDone > 0 && time > impT + 0.5 && shockDone < E - 0.0005)) return;
    shockDone = E;
    scx = shockX / shockW;
    scz = shockZ / shockW;
    haveC = true;
    const Rc = Math.min(0.19, 1.25 * Math.cbrt(E)) * P.crater,
      Dc = Math.min(0.2, shockD * 0.75);
    const reach = (0.02 + 0.2 * Rc) * P.reach,
      fcs = cs * FC,
      W2 = Math.ceil(0.7 / fcs),
      S2 = 2 * W2 + 1;
    const fi0 = Math.floor((scx - x0) / fcs) - W2,
      fj0 = Math.floor((scz - z0) / fcs) - W2;
    const F0 = new Float32Array(S2 * S2),
      T = new Float32Array(S2 * S2);
    for (let b = 0; b < S2; b++)
      for (let a = 0; a < S2; a++) {
        const i = fi0 + a,
          j = fj0 + b;
        if (i >= 0 && j >= 0 && i < fnx && j < fnz) {
          const f = foot[j * fnx + i];
          F0[b * S2 + a] = f > 0.06 ? Math.min(Dc, f * 0.85) : 0;
        }
      }
    const kr = Math.ceil((reach * Math.max(1.8, 1.4 * P.across)) / fcs),
      kern = [];
    for (let b = -kr; b <= kr; b++)
      for (let a = -kr; a <= kr; a++) {
        const al = (a * iux + b * iuz) * fcs,
          ac = (-a * iuz + b * iux) * fcs;
        const st = al > 0 ? 1 + 1.5 * ihr : 1 - 0.6 * ihr;
        const d = Math.hypot(al / st, ihr > 0 ? ac / P.across : al) / (reach * 1.3);
        if (d < 1) kern.push(a, b, 1 - d * d);
      }
    for (let b = kr; b < S2 - kr; b++)
      for (let a = kr; a < S2 - kr; a++) {
        const f = F0[b * S2 + a];
        if (f <= 0) continue;
        for (let m = 0; m < kern.length; m += 3) {
          const q = (b + kern[m + 1]) * S2 + a + kern[m],
            v = f * kern[m + 2];
          if (v > T[q]) T[q] = v;
        }
      }
    const NEARQ = new Uint8Array(S2 * S2);
    for (let b = 3; b < S2 - 3; b++)
      for (let a = 3; a < S2 - 3; a++)
        if (T[b * S2 + a] > 0)
          for (let e = -3; e <= 3; e++) for (let f = -3; f <= 3; f++) NEARQ[(b + e) * S2 + a + f] = 1;
    let freed = 0;
    const rim = [];
    const n = S2 * FC - 2 * FC;
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++) {
        const i = (fi0 + 1) * FC + a,
          j = (fj0 + 1) * FC + b;
        if (i < 4 || j < 4 || i > nx - 5 || j > nz - 5) continue;
        const u = (a + 2) / FC,
          v = (b + 2) / FC,
          qc = (v | 0) * S2 + (u | 0);
        if (!NEARQ[qc]) continue;
        const k = j * nx + i,
          ti = tileOf(i, j);
        if (!haveMat[ti]) ensureMat(ti);
        const x = x0 + i * cs,
          z = z0 + j * cs;
        const wu = Math.min(S2 - 1.01, Math.max(0, u + 5 * (vnoise(x * 7, z * 7, seed + 71) - 0.5))),
          wv = Math.min(S2 - 1.01, Math.max(0, v + 5 * (vnoise(z * 7 + 5, x * 7, seed + 72) - 0.5)));
        const A0 = wu | 0,
          B0 = wv | 0,
          fu = wu - A0,
          fv = wv - B0,
          q = B0 * S2 + A0;
        const d0 = (T[q] * (1 - fu) + T[q + 1] * fu) * (1 - fv) + (T[q + S2] * (1 - fu) + T[q + S2 + 1] * fu) * fv;
        const tgt = -d0 * (0.75 + 0.35 * patch[k] + 0.15 * grain[k]) + 0.008 * crumb[k];
        if (d0 > 0.01 && H[k] > tgt + 0.003) {
          const cut = (H[k] - tgt) * 0.6;
          H[k] -= cut;
          freed += cut * cs * cs;
          L[k] *= 0.3;
          C[k] = Math.max(C[k], (0.3 * d0) / Dc);
          mark(k);
          if (d0 < Dc * 0.6 && R() < 0.06) rim.push(x, z, cut);
        }
      }
    const seedVol = Math.max(0, E * P.ejectFloor - ejectSum);
    const ej = Math.max(freed * 0.3, seedVol);
    ejectSum += ej;
    shockVol += freed;
    stats.excavated = shockVol;
    stats.Rc = Rc;
    stats.E = E;
    slabAcc += freed;
    if (rim.length < 30)
      for (let q = 0; q < T.length; q++)
        if (T[q] > 0.02 && T[q] < Dc * 0.7 && R() < 0.2)
          rim.push(x0 + (fi0 + (q % S2) + 0.5) * fcs, z0 + (fj0 + Math.floor(q / S2) + 0.5) * fcs, 0);
    spill((freed + seedVol * 2) * P.spill);
    let vol = ej;
    let guard = 0;
    while (vol > 2e-6 && guard++ < 160 && rim.length) {
      const v = Math.min(vol, Math.max(1.5e-6, 1.2e-6 / Math.pow(0.02 + R() * 0.98, 1.15)));
      const o = (((R() * rim.length) / 3) | 0) * 3,
        x = rim[o],
        z = rim[o + 1];
      let ox = x - scx,
        oz = z - scz;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      const lobe = spray(Math.atan2(oz, ox)),
        fw = ox * iux + oz * iuz;
      const fwd = 1 + ihr * 1.2 * (fw - 0.2);
      if (R() > 0.75 * lobe * fwd) continue;
      vol -= v;
      const ja = (R() - 0.5) * 0.9,
        c1 = Math.cos(ja),
        s1 = Math.sin(ja);
      [ox, oz] = [ox * c1 - oz * s1, ox * s1 + oz * c1];
      const r = Math.cbrt(v * 0.2387);
      const s = (0.9 + 1.8 * R() * R()) * fwd * lobe * P.ejectGain * Math.min(1.4, Math.pow(0.01 / r, 0.3)),
        el = 0.5 + 0.7 * R();
      spawn(
        time + R() * 0.04,
        x,
        surf(x, z) + 0.03 + R() * 0.04,
        z,
        ox * s * Math.cos(el) + iux * ihr,
        s * Math.sin(el),
        oz * s * Math.cos(el) + iuz * ihr,
        v,
        1,
        R() * 0.4,
        true,
      );
    }
    for (let o = 0; o < rim.length; o += 3)
      if (freed > 1e-4 && R() < 0.4)
        rubble.push([rim[o], rim[o + 1], Math.min(6e-5, (freed * 0.15) / (rim.length / 6)) * (0.2 + 2.2 * R() ** 2)]);
  }
  let ejectSum = 0;
  const rubble = [];
  function dropRubble() {
    for (let n = rubble.length - 1; n >= 0; n--) {
      if (time < impT + 0.3 || R() > 0.04) continue;
      const [x, z, v] = rubble[n];
      rubble.splice(n, 1);
      if (v < 1e-6) continue;
      const g = 1 + 3 * R();
      spawn(time, x, surf(x, z) + 0.08, z, (scx - x) * g, 0.1, (scz - z) * g, v, 3, 0.1, v > 1.5e-5);
    }
  }
  function spill(vol) {
    if (vol < 2e-6 || !haveC) return;
    const late = time > impT + 0.25 && dragW > 0,
      mvx = late ? dragX / dragW : 0,
      mvz = late ? dragZ / dragW : 0,
      ml = Math.hypot(mvx, mvz),
      useD = late && ml > 0.03;
    const sx = useD ? mvx / ml : iux,
      sz = useD ? mvz / ml : iuz,
      sw = useD ? 1 : ihr;
    const fcs = cs * FC,
      W2 = Math.ceil(0.75 / fcs),
      S2 = 2 * W2 + 1,
      fi0 = Math.floor((scx - x0) / fcs) - W2,
      fj0 = Math.floor((scz - z0) / fcs) - W2;
    const Dd = new Float32Array(S2 * S2).fill(9);
    for (let b = 0; b < S2; b++)
      for (let a = 0; a < S2; a++) {
        const i = (fi0 + a) * FC + 2,
          j = (fj0 + b) * FC + 2;
        if (i >= 0 && j >= 0 && i < nx && j < nz && H[j * nx + i] < -0.035) Dd[b * S2 + a] = 0;
      }
    for (let b = 1; b < S2 - 1; b++)
      for (let a = 1; a < S2 - 1; a++) {
        const q = b * S2 + a;
        Dd[q] = Math.min(
          Dd[q],
          Dd[q - 1] + fcs,
          Dd[q - S2] + fcs,
          Dd[q - S2 - 1] + fcs * 1.414,
          Dd[q - S2 + 1] + fcs * 1.414,
        );
      }
    for (let b = S2 - 2; b > 0; b--)
      for (let a = S2 - 2; a > 0; a--) {
        const q = b * S2 + a;
        Dd[q] = Math.min(
          Dd[q],
          Dd[q + 1] + fcs,
          Dd[q + S2] + fcs,
          Dd[q + S2 + 1] + fcs * 1.414,
          Dd[q + S2 - 1] + fcs * 1.414,
        );
      }
    const full = (S2 - 2) * FC,
      cells = new Int32Array(full * full),
      wsArr = new Float32Array(full * full);
    let ws = 0,
      nc = 0;
    for (let b = 0; b < full; b++)
      for (let a = 0; a < full; a++) {
        const u = (a + 2) / FC,
          v = (b + 2) / FC,
          A0 = u | 0,
          B0 = v | 0,
          q = B0 * S2 + A0;
        if (Dd[q] > 0.4) continue;
        const fu = u - A0,
          fv = v - B0,
          d = (Dd[q] * (1 - fu) + Dd[q + 1] * fu) * (1 - fv) + (Dd[q + S2] * (1 - fu) + Dd[q + S2 + 1] * fu) * fv;
        const i = (fi0 + 1) * FC + a,
          j = (fj0 + 1) * FC + b;
        if (i < 4 || j < 4 || i > nx - 5 || j > nz - 5) continue;
        const k = j * nx + i;
        if (H[k] < -0.03 || d > 0.34) continue;
        const dx = x0 + i * cs - scx,
          dz = z0 + j * cs - scz,
          dl = Math.hypot(dx, dz) || 1;
        const ti = tileOf(i, j);
        if (!haveMat[ti]) ensureMat(ti);
        const fw = (dx * sx + dz * sz) / dl,
          lobe = spray(Math.atan2(dz, dx), late ? 40 : 20);
        const dirW = Math.max(0, 0.6 + 1.4 * sw * fw) * Math.max(0, lobe - 0.75 + 0.6 * (patch[k] - 0.5));
        if (dirW <= 0) continue;
        const len = 0.045 + 0.1 * Math.min(1.5, dirW);
        const g2 = grain[k] * 1.6 - 0.3 + 0.5 * Math.exp(-d / 0.06);
        const w =
          Math.exp(-Math.max(0, d - 0.03) / len) *
          Math.min(1, (0.34 - d) / 0.12) *
          dirW *
          Math.max(0, g2) *
          (0.35 + 1.6 * lump2[k] + crumb[k]);
        if (w <= 1e-4) continue;
        cells[nc] = k;
        wsArr[nc++] = w;
        ws += w;
      }
    if (ws <= 0) return;
    const s = vol / (ws * cs * cs);
    for (let m = 0; m < nc; m++) {
      const k = cells[m],
        a = Math.min(0.012, wsArr[m] * s) * Math.max(0, 1 - Math.max(0, H[k]) / 0.035);
      H[k] += a;
      L[k] += a;
      if (a > 0.0002) dirty(k);
    }
  }
  const HV = new Float32Array(N);
  function collar() {
    if (!(P.collar > 0) || !haveC || time > impT + 0.9) return;
    const fcs = cs * FC,
      W2 = Math.ceil(0.6 / fcs),
      S2 = 2 * W2 + 1,
      fi0 = Math.floor((impact.position[0] - x0) / fcs) - W2,
      fj0 = Math.floor((impact.position[2] - z0) / fcs) - W2;
    const Dd = new Float32Array(S2 * S2).fill(9);
    for (let b = 0; b < S2; b++)
      for (let a = 0; a < S2; a++) {
        const i = (fi0 + a) * FC + 2,
          j = (fj0 + b) * FC + 2;
        if (i >= 0 && j >= 0 && i < nx && j < nz && H[j * nx + i] < -0.07) Dd[b * S2 + a] = 0;
      }
    for (let b = 1; b < S2 - 1; b++)
      for (let a = 1; a < S2 - 1; a++) {
        const q = b * S2 + a;
        Dd[q] = Math.min(
          Dd[q],
          Dd[q - 1] + fcs,
          Dd[q - S2] + fcs,
          Dd[q - S2 - 1] + fcs * 1.414,
          Dd[q - S2 + 1] + fcs * 1.414,
        );
      }
    for (let b = S2 - 2; b > 0; b--)
      for (let a = S2 - 2; a > 0; a--) {
        const q = b * S2 + a;
        Dd[q] = Math.min(
          Dd[q],
          Dd[q + 1] + fcs,
          Dd[q + S2] + fcs,
          Dd[q + S2 + 1] + fcs * 1.414,
          Dd[q + S2 - 1] + fcs * 1.414,
        );
      }
    const grow01 = Math.min(1, shockD / 0.25) * Math.min(1, Math.max(0, (time - impT) / 0.25) * 0.8 + 0.2);
    const full = (S2 - 4) * FC;
    for (let b = 0; b < full; b++)
      for (let a = 0; a < full; a++) {
        const u = (a + 6) / FC,
          v = (b + 6) / FC,
          A0 = u | 0,
          B0 = v | 0,
          q = B0 * S2 + A0;
        if (Dd[q] > 0.3) continue;
        const fu = u - A0,
          fv = v - B0,
          d = (Dd[q] * (1 - fu) + Dd[q + 1] * fu) * (1 - fv) + (Dd[q + S2] * (1 - fu) + Dd[q + S2 + 1] * fu) * fv;
        if (d <= 0.01) continue;
        const i = (fi0 + 2) * FC + a,
          j = (fj0 + 2) * FC + b;
        if (i < 6 || j < 6 || i > nx - 7 || j > nz - 7) continue;
        const k = j * nx + i;
        if (H[k] - HV[k] < -0.02 || colT[k] > step - 10) continue;
        mat(i, j);
        const dx = x0 + i * cs - scx,
          dz = z0 + j * cs - scz,
          dl = Math.hypot(dx, dz) || 1;
        const lobe = spray(Math.atan2(dz, dx), 60),
          wid = 0.07 + 0.07 * patch[k];
        const e = (d - 0.015) / wid;
        if (e > 2.2) continue;
        const prof = Math.min(1, Math.max(0, (d - 0.01) / 0.03)) * Math.exp(-1.3 * Math.max(0, e - 0.3) ** 2);
        const amt = Math.max(
          0,
          0.05 + 1.5 * (lobe - 0.55) + (0.5 * ihr * (dx * iux + dz * iuz)) / dl + 0.5 * (patch[k] - 0.5),
        );
        const want =
          P.collar *
          grow01 *
          amt *
          (0.7 + 0.6 * patch[k]) *
          prof *
          (0.75 + 0.5 * lump2[k]) *
          Math.min(1, Math.max(0, (0.6 - dl) / 0.15));
        const add = (want - HV[k]) * 0.5;
        if (add < 0.0004) continue;
        HV[k] += add;
        H[k] += add;
        L[k] += add;
        mark(k);
      }
  }
  const RL = mkRng(seed * 3571 + 99);
  let lumpsLeft = -1;
  function throwLump(x, z, rad, ang) {
    const k0 = cellK(x, z);
    if (k0 < 0 || H[k0] < -0.04) return;
    deposit(x, z, 1.5 * rad ** 3, rad * 2.2, 1, 1.5, ang);
    const h0 = H[k0],
      amp = rad * (0.45 + 0.3 * RL()),
      nl = rad > 0.018 ? 4 : 1,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      tl = (RL() - 0.5) * 0.8;
    for (let l = 0; l < nl; l++) {
      const s = l ? 0.45 + 0.3 * RL() : 1,
        oa = RL() * 6.283,
        od = l ? rad * 0.8 : 0,
        lx = x + Math.cos(oa) * od,
        lz = z + Math.sin(oa) * od,
        lr = Math.max(cs * 1.7, rad * s),
        st = 1.1 + 0.5 * RL();
      const ci = Math.floor((lx - x0) * inv),
        cj = Math.floor((lz - z0) * inv),
        n = Math.ceil(lr * st * 1.3 * inv);
      for (let b = -n; b <= n; b++)
        for (let a = -n; a <= n; a++) {
          const i = ci + a,
            j = cj + b;
          if (i < 6 || j < 6 || i > nx - 7 || j > nz - 7) continue;
          mat(i, j);
          const k = j * nx + i;
          const u = ((a * ca + b * sa) * cs) / (lr * st),
            v = ((-a * sa + b * ca) * cs) / lr;
          const q = 1 - (u * u + v * v) - 0.9 * (lump2[k] - 0.4) - 0.5 * (crumb[k] - 0.3);
          if (q <= 0 || colT[k] > step - 10) continue;
          const top = h0 + amp * (l ? s * 0.9 : 1) * Math.min(1.2, q * 1.5) * (1 + tl * u) * (0.8 + 0.4 * crumb[k]),
            add = top - H[k];
          if (add > 0) {
            const c2 = Math.min(add, amp * 1.6);
            H[k] += c2;
            L[k] += c2;
            dirty(k);
          }
        }
    }
    for (let c = 0, nc = rad > 0.018 ? 5 : 1; c < nc; c++) {
      const d = rad * (1.2 + 4 * RL()),
        a2 = ang + (RL() - 0.5) * 1.4;
      if (rad > 0.014) throwLump(x + Math.cos(a2) * d, z + Math.sin(a2) * d, 0.009 + 0.005 * RL(), a2);
    }
  }
  function scatterLumps() {
    if (!(P.lumps > 0) || !haveC || time < impT + 0.3 || time > impT + 2.6) return;
    if (lumpsLeft < 0) lumpsLeft = P.lumps;
    if (!lumpsLeft || RL() > 0.45) return;
    lumpsLeft--;
    const late = time > impT + 0.9,
      hd = Math.atan2(iuz, iux) + (late ? Math.PI : 0),
      side = (RL() - 0.5) * (late ? 4.2 : 3.6),
      ang = hd + side;
    const ox = Math.cos(ang),
      oz = Math.sin(ang);
    let d = 0.05;
    for (; d < 0.6; d += 0.01) {
      const k = cellK(scx + ox * d, scz + oz * d);
      if (k < 0) return;
      if (H[k] > -0.012 && d > 0.1) break;
    }
    const rad = 0.014 + 0.026 * RL() ** 2.2,
      out = d + rad + 0.02 + 0.3 * RL() ** 1.5 * (0.03 / rad) ** 0.6;
    if (out < 0.8) throwLump(scx + ox * out, scz + oz * out, rad, ang);
  }
  function slabHeave() {
    if (!impact || !haveC || time < impT + 0.4 || time > impT + 2.5) return;
    let tot = 0;
    for (let n = 0; n < carved.length; n += 2) if (H[carved[n]] < -0.05) tot += carved[n + 1];
    if (tot <= 0) return;
    slabAcc += tot * cs * cs;
    if (slabAcc > 0.003) applyHeave();
  }
  let slabAcc = 0;
  function applyHeave() {
    const v = slabAcc * P.heave + spillAcc * P.spoil;
    slabAcc = 0;
    spillAcc = 0;
    if (v > 0) spill(v);
  }
  for (const e of preEvents) {
    step++;
    time = -5;
    const r = (e.radius || 0.03) * 0.95,
      dep = (e.depth || 0.03) + (e.extra || 0),
      g = height(e.x, e.z);
    const d = e.dir || [1, 0];
    touched = [];
    for (let s = -1; s <= 1; s++)
      splat(e.x + d[0] * s * 0.01, g - dep + Math.abs(s) * 0.012, e.z + d[1] * s * 0.01, r * 0.85, 0, -0.5, 0);
    carve(9);
    release(true);
    touched = [];
    step += 100;
    relax(40);
  }
  const nSteps = Math.ceil((t1 - t0) / dt);
  const snapEvery = Math.max(1, Math.round(P.hz / 20));
  const flush = (t) => {
    for (const ti of dirtyTiles) {
      tileDirty[ti] = 0;
      holdTile(ti, t - snapEvery * dt);
      snapTile(ti, t);
    }
    dirtyTiles = [];
  };
  if (dirtyTiles.length) flush(-0.6);
  if (P.link)
    LK = P.link.attach({
      P,
      S,
      G,
      x0,
      z0,
      cs,
      nx,
      nz,
      N,
      tnx,
      t0,
      dt,
      impact,
      H,
      C,
      L,
      grain,
      patch,
      lump2,
      mat,
      dirty,
      cellK,
      touch: (k, y, vy) => {
        curW = 1;
        touchCell(k, y, 0, vy, 0);
      },
      base: (k) => baseAt(k % nx, (k / nx) | 0),
    });
  for (let s = 1; s <= nSteps; s++) {
    time = t0 + s * dt;
    step++;
    const tmp = Mp;
    Mp = Mc;
    Mc = tmp;
    Mc.set(matrices(time));
    touched.length = 0;
    const impactWin = impact && time > impT - 0.3 && time < impT + 0.6;
    for (const g of G) {
      const o = g.b * 16,
        [cx, cy, cz] = g.c;
      const X = Mc[o] * cx + Mc[o + 4] * cy + Mc[o + 8] * cz + Mc[o + 12],
        Y = Mc[o + 1] * cx + Mc[o + 5] * cy + Mc[o + 9] * cz + Mc[o + 13],
        Z = Mc[o + 2] * cx + Mc[o + 6] * cy + Mc[o + 10] * cz + Mc[o + 14];
      const gi = Math.floor((X - x0) * inv),
        gj = Math.floor((Z - z0) * inv);
      if (gi < 0 || gj < 0 || gi >= nx || gj >= nz) continue;
      if (Y - g.r > baseAt(gi, gj) + 0.06) {
        g.sp = 1;
        continue;
      }
      const l = g.l;
      const nearShock =
        impact &&
        time > impT - 0.1 &&
        (time < impT + 0.55 || (g.limb && Y < baseAt(gi, gj) - 0.1) || H[gj * nx + gi] < -0.1) &&
        Math.hypot(X - impact.position[0], Z - impact.position[2]) < 0.5;
      let gw = 1;
      let narrow = 0,
        jx = 0,
        jz = 0;
      if (g.limb && !nearShock) {
        mat(gi, gj);
        jx = (grain[gj * nx + gi] - 0.5) * P.printJitter;
        jz = (patch[gj * nx + gi] - 0.5) * P.printJitter;
        const qx = Mp[o] * cx + Mp[o + 4] * cy + Mp[o + 8] * cz + Mp[o + 12],
          qz = Mp[o + 2] * cx + Mp[o + 6] * cy + Mp[o + 10] * cz + Mp[o + 14];
        const hsG = Math.hypot(X - qx, Z - qz) / dt;
        g.sp += (hsG - g.sp) * (hsG > g.sp ? 0.8 : 0.6);
        const f = Math.min(1, Math.max(0, (g.sp - P.bearV[0]) / (P.bearV[1] - P.bearV[0])));
        gw = 1 - (1 - P.transit) * f * (2 - f);
        narrow = 1 - P.legPlan;
        if (P.recDepth < 1 && haveC && time > impT + 0.55 && time < impT + 6.2 && Math.hypot(X - scx, Z - scz) < 0.9) {
          gw = Math.min(0.99, gw * P.recDepth);
          narrow = 1 - P.recPlan;
        }
      }
      if (LK) [gw, narrow] = LK.bear(g, X, Y, Z, time, dt, gw, narrow, nearShock);
      for (let n = 0; n < l.length; n++) {
        const q = l[n],
          x = S.p[q * 3],
          y = S.p[q * 3 + 1],
          z = S.p[q * 3 + 2];
        const wy = Mc[o + 1] * x + Mc[o + 5] * y + Mc[o + 9] * z + Mc[o + 13];
        let wx = Mc[o] * x + Mc[o + 4] * y + Mc[o + 8] * z + Mc[o + 12],
          wz = Mc[o + 2] * x + Mc[o + 6] * y + Mc[o + 10] * z + Mc[o + 14];
        const sxw = narrow ? (X - wx) * narrow + jx : 0,
          szw = narrow ? (Z - wz) * narrow + jz : 0;
        wx += sxw;
        wz += szw;
        const i = ((wx - x0) * inv) | 0,
          j = ((wz - z0) * inv) | 0;
        if (i < 4 || j < 4 || i >= nx - 4 || j >= nz - 4) continue;
        if (wy > baseAt(i, j) + 0.07) continue;
        const ny = Mc[o + 1] * S.nrm[q * 3] + Mc[o + 5] * S.nrm[q * 3 + 1] + Mc[o + 9] * S.nrm[q * 3 + 2];
        const reg = S.reg[q];
        if (reg === 4) {
          if (wy > base[j * nx + i] - 0.004) continue;
          curW = impactWin ? 0.8 : 1 - P.tailGive;
        } else curW = gw;
        const px = sxw + Mp[o] * x + Mp[o + 4] * y + Mp[o + 8] * z + Mp[o + 12],
          py = Mp[o + 1] * x + Mp[o + 5] * y + Mp[o + 9] * z + Mp[o + 13],
          pz = szw + Mp[o + 2] * x + Mp[o + 6] * y + Mp[o + 10] * z + Mp[o + 14];
        let vx = (wx - px) / dt,
          vy = (wy - py) / dt,
          vz = (wz - pz) / dt;
        const mv = Math.hypot(wx - px, wy - py, wz - pz);
        if (ny > 0.5 && vy <= 0.2) continue;
        const sub = curW < 0.5 ? (mv < 0.02 ? 0 : 1) : Math.min(6, Math.floor(mv / 0.012));
        if (sub === 0 && mv < 0.0002 && (s + q) & 3) {
          touchCell(j * nx + i, wy, 0, 0, 0);
          continue;
        }
        const r = (reg === 3 || reg === 9) && !nearShock ? S.r[q] * P.legScale : S.r[q];
        for (let u = 1; u <= sub; u++) {
          const f = u / (sub + 1);
          splat(px + (wx - px) * f, py + (wy - py) * f, pz + (wz - pz) * f, r, vx, vy, vz);
        }
        splat(wx, wy, wz, r, vx, vy, vz);
      }
    }
    if (LK) LK.beforeCarve(time);
    carve();
    if (LK) LK.afterCarve(time);
    if (s % 3 === 0) {
      if (time < impT + 0.6) excavate();
      collar();
      scatterLumps();
      dropRubble();
    }
    slabHeave();
    release(false);
    if (s % 2 === 0) {
      trackBody();
      if (infList.length) infill(false);
      relax(P.slumpIters);
    }
    fly(time);
    if (s % 15 === 0 && restGrid.size) checkRest();
    if (s % snapEvery === 0) flush(time);
  }
  applyHeave();
  release(true);
  touched = [];
  step += 100;
  for (const p of live) {
    land(p, Math.max(time, p.t + 0.3));
  }
  live.length = 0;
  infill(true);
  relax(30);
  checkRest();
  relax(6);
  flush(t1 + 0.05);
  const data = new Uint32Array(snaps.length * TILE * TILE);
  snaps.forEach((a, i) => data.set(a, i * TILE * TILE));
  const tileOff = new Uint32Array(NT + 1);
  let nk = 0;
  for (let i = 0; i < NT; i++) {
    tileOff[i] = nk;
    nk += tileKeys[i]?.length || 0;
  }
  tileOff[NT] = nk;
  const keyT = new Float32Array(Math.max(1, nk)),
    keyI = new Uint32Array(Math.max(1, nk));
  let o = 0;
  for (let i = 0; i < NT; i++)
    for (const k of tileKeys[i] || []) {
      keyT[o] = k.t;
      keyI[o++] = k.i;
    }
  stats = {
    ...stats,
    cells: N,
    tnx,
    tnz,
    snaps: snaps.length,
    keys: nk,
    recorded: nC,
    samples: S.n,
    ms: now() - T0,
    bytes: data.byteLength,
  };
  return makeCache({
    x0,
    z0,
    cell: cs,
    nx,
    nz,
    tnx,
    tnz,
    tileOff,
    keyT,
    keyI,
    data,
    clumps: clumps.slice(0, nC * CLUMP_FLOATS),
    count: nC,
    stats,
    final: H,
  });
}

export function makeCache(c) {
  c.seek = (ti, t) => {
    const a = c.tileOff[ti],
      b = c.tileOff[ti + 1];
    if (a === b) return null;
    if (t <= c.keyT[a]) return [c.keyI[a], c.keyI[a], 0];
    if (t >= c.keyT[b - 1]) return [c.keyI[b - 1], c.keyI[b - 1], 0];
    let lo = a,
      hi = b - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (c.keyT[m] <= t) lo = m;
      else hi = m;
    }
    return [c.keyI[lo], c.keyI[hi], (t - c.keyT[lo]) / (c.keyT[hi] - c.keyT[lo])];
  };
  c.cellAt = (i, j, t) => {
    if (i < 0 || j < 0 || i >= c.nx || j >= c.nz) return 0;
    const s = c.seek((j >> 5) * c.tnx + (i >> 5), t);
    if (!s) return 0;
    const o = (j & 31) * 32 + (i & 31);
    const A = ((c.data[s[0] * 1024 + o] << 16) >> 16) / 20000,
      B = ((c.data[s[1] * 1024 + o] << 16) >> 16) / 20000;
    return A + (B - A) * s[2];
  };
  c.offset = (x, z, t) => c.cellAt(Math.floor((x - c.x0) / c.cell), Math.floor((z - c.z0) / c.cell), t);
  c.sample = (x, z, t) => {
    const i = Math.floor((x - c.x0) / c.cell),
      j = Math.floor((z - c.z0) / c.cell),
      out = { offset: 0, compaction: 0, loose: 0 };
    if (i < 0 || j < 0 || i >= c.nx || j >= c.nz) return out;
    const s = c.seek((j >> 5) * c.tnx + (i >> 5), t);
    if (!s) return out;
    const o = (j & 31) * 32 + (i & 31),
      a = c.data[s[0] * 1024 + o],
      b = c.data[s[1] * 1024 + o],
      m = (u, v) => u + (v - u) * s[2];
    out.offset = m((a << 16) >> 16, (b << 16) >> 16) / 20000;
    out.compaction = m((a >>> 16) & 255, (b >>> 16) & 255) / 255;
    out.loose = m(a >>> 24, b >>> 24) / 255;
    return out;
  };
  c.field = (t) => {
    const F = new Float32Array(c.nx * c.nz),
      Fc = new Float32Array(c.nx * c.nz),
      Fl = new Float32Array(c.nx * c.nz);
    for (let ti = 0; ti < c.tnx * c.tnz; ti++) {
      const s = c.seek(ti, t);
      if (!s) continue;
      const i0 = (ti % c.tnx) * 32,
        j0 = Math.floor(ti / c.tnx) * 32;
      for (let o = 0; o < 1024; o++) {
        const a = c.data[s[0] * 1024 + o],
          b = c.data[s[1] * 1024 + o],
          k = (j0 + (o >> 5)) * c.nx + i0 + (o & 31),
          f = s[2];
        F[k] = (((a << 16) >> 16) * (1 - f) + ((b << 16) >> 16) * f) / 20000;
        Fc[k] = (((a >>> 16) & 255) * (1 - f) + ((b >>> 16) & 255) * f) / 255;
        Fl[k] = ((a >>> 24) * (1 - f) + (b >>> 24) * f) / 255;
      }
    }
    return { F, Fc, Fl };
  };
  return c;
}
