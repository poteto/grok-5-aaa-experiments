import { sat, ss, blur, look, noise } from './util.js';
import { compose, raster, bake, reproject, scatter } from './relief.js';
import { EYES } from './eyes.js';

export const MAPS = [
  {
    n: 512,
    x0: -16,
    z0: -15,
    size: 22,
    eye: [-2.8, 0.9, 12.6],
    view: { hk: 0.5, minT: 0.25, maxD: 0.6, edge: 0.06 },
    bake: { scale: 0.7, ref: 0.15, reach: 0.6, el: 0.42, grad: 0.07, foot: 0.05 },
  },
  {
    n: 512,
    x0: -8,
    z0: -8.5,
    size: 11.5,
    eye: [0.0, 0.45, 2.5],
    view: { hk: 0.6, minT: 0.25, maxD: 0.4, edge: 0.05 },
    bake: { scale: 0.55, ref: 0.13, reach: 0.4, el: 0.4, grad: 0.06, t0: 0.92, t1: 0.2, foot: 0.05 },
  },
];
export const family = (id) => (/hunt|exit/i.test(id || '') ? 1 : 0);

export const SHOTS = {
  establish: [1.05, 1.1, 1.25, 0.3, 1, 1, 1.3, 1.03, 1, 1],
  stalk: [1.05, 1.3, 1.05, 0.7, 1.05, 1, 1, 1.08, 1, 1],
  listen: [1.1, 1.05, 0.8, 0.1, 0.9, 1, 1, 1, 1.05, 1],
  hunt: [1.1, 1.18, 1.02, 1.3, 1, 1, 1, 1.2, 1, 0.4],
  catch: [1, 1.15, 1.0, 0.5, 0.9, 1, 1.2, 1.06, 1, 1],
  exit: [1.05, 1.35, 0.88, -1.6, 1, 1, 1, 1.14, 0.95, 1],
};

const LIST = [
  [-6.2, 1.6, 1.7, 1.1, 0.213, 1.0, 3.0, 1.92],
  [-9.8, 2.8, 2.0, 1.3, 0.224, 1.2, 3.0, 2.16],
  [-12.8, 1.4, 1.8, 1.2, 0.224, 1.0, 3.0, 2.04],
  [1.7, 1.6, 0.9, 0.6, 0.165, 1.1, 2.0, 1.2],
  [0.9, -2.4, 1.2, 0.8, 0.185, 1.1, 3.0, 1.32],
  [-1.3, -3.6, 1.2, 0.8, 0.185, 1.3, 3.0, 1.32],
  [1.5, -6.2, 1.6, 1.1, 0.194, 1.0, 3.0, 1.68],
  [-3.7, -6.4, 1.7, 1.1, 0.203, 0.9, 3.0, 1.68],
  [-8.2, -3.9, 1.5, 1.0, 0.213, 0.8, 3.0, 1.92],
  [-5.0, -2.1, 0.9, 0.45, 0.146, 0.4, 2.0, 1.32],
  [-11.4, -5.6, 2.0, 1.3, 0.224, 1.1, 3.0, 2.16],
  [-7.2, -8.6, 1.8, 1.2, 0.203, 0.6, 2.0, 2.04],
  [-0.6, -10.3, 1.8, 1.2, 0.203, 1.0, 2.0, 2.04],
];

const NEAR = [
  [-3.5, 0.6, 0.8, 0.5, 0.165, 1.2, 2.0, 1.2],
  [-1.2, -2.6, 0.8, 0.55, 0.165, 1.1, 2.0, 1.14],
];

const FAR = [
  [-0.5, 1.5, 0.8, 0.55, 0.146, 1.1, 2.0, 1.14],
  [0.75, -0.7, 0.7, 0.5, 0.165, 1.2, 2.0, 1.14],
];

const ONE = [
  [-3.3, 3.45, 0.632, 0.46, 0.146, 1.2, 0.3, 0.2],
  [-2.75, 4.0, 0.368, 0.287, 0.097, 0.7],
  [-3.7, 2.6, 0.506, 0.38, 0.127, 1.5],
  [-2.9, 2.9, 0.322, 0.253, 0.087, 1.0],
];
const ONE_N = [
  [0.3, -0.25, 0.46, 0.345, 0.165, 1.2, -0.3, -0.2],
  [0.12, 0.4, 0.31, 0.241, 0.116, 0.8],
  [0.0, -0.75, 0.345, 0.265, 0.127, 1.6],
  [-0.2, 0.62, 0.207, 0.172, 0.078, 1.3],
  [-1.15, 0.95, 0.437, 0.333, 0.146, 1.1, 0.3, 0.2],
  [-1.6, 0.62, 0.31, 0.241, 0.106, 1.5],
  [-0.6, -1.0, 0.517, 0.391, 0.175, 1.0, 0.3, 0.2],
  [-1.05, -1.5, 0.368, 0.287, 0.127, 1.4],
  [-0.35, -1.75, 0.322, 0.253, 0.106, 0.6],
  [-2.15, 0.6, 0.483, 0.368, 0.165, 1.2, -0.3, 0.2],
  [-2.6, 0.25, 0.345, 0.265, 0.116, 0.9],
  [-1.75, 0.95, 0.276, 0.218, 0.097, 1.6],
];
const ONE_F = [
  [-0.55, -1.05, 0.575, 0.414, 0.175, 1.2, 0.3, 0.2],
  [-1.15, -1.35, 0.414, 0.31, 0.136, 1.6],
  [0.05, -1.0, 0.345, 0.276, 0.116, 0.9],
  [-0.9, -2.4, 0.46, 0.345, 0.146, 1.2],
  [-2.05, 3.8, 0.575, 0.38, 0.155, 1.4, -0.3, -0.2],
  [-2.45, 3.2, 0.368, 0.276, 0.116, 1.0],
  [-1.7, 4.2, 0.322, 0.253, 0.097, 1.7],
  [-1.15, 3.9, 0.517, 0.322, 0.136, 1.45, 0.3, 0.2],
  [-1.5, 3.45, 0.322, 0.23, 0.097, 1.2],
];

function things(W) {
  const T = [];
  for (const t of W.forest?.trees || W.lightInput?.trees || [])
    if (t && isFinite(t.x)) T.push({ x: t.x, z: t.z, r: t.r || 0.15, k: 1 });
  for (const h of W.heroWood?.items || []) {
    if (!h || !isFinite(h.x) || T.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 0.5)) continue;
    if (/log|tangle/.test(h.kind))
      T.push({ x: h.x, z: h.z, r: 0.2, k: 0, low: Math.min(3, (h.bound || 3) * 0.6), a: h.rot || 0 });
    else T.push({ x: h.x, z: h.z, r: h.radius || 0.15, k: 1 });
  }
  for (const e of W.film?.eventSites || [])
    if (e.kind !== 'calm' && isFinite(e.x) && isFinite(e.z)) T.push({ x: e.x, z: e.z, r: 0.1, k: 0, low: 0.4, a: 0 });
  return T;
}

function grasses(W) {
  try {
    return (W.cover?.plants?.(-4, -5, 16) || []).filter(
      (p) => isFinite(p.x) && p.h > 0.05 && p.h <= 1.2 && !/debris|underFar/.test(p.group),
    );
  } catch (e) {
    return [];
  }
}

export function corridor(x, z) {
  let d = 1e9;
  for (const e of EYES)
    if (e[0] === 'catch') {
      const fx = e[4] - e[1],
        fz = e[5] - e[3],
        L = Math.hypot(fx, fz),
        ux = fx / L,
        uz = fz / L;
      const px = x - e[1],
        pz = z - e[3],
        al = px * ux + pz * uz;
      if (al < 0) continue;
      d = Math.min(d, Math.abs(px * uz - pz * ux));
    }
  return (1 - ss(1.0, 1.8, d)) * ss(0.0, 0.4, z);
}

function cover(W) {
  try {
    return (W.cover?.plants?.(-4, -5, 18) || []).filter((p) => isFinite(p.x) && isFinite(p.z));
  } catch (e) {
    return [];
  }
}

export function buildStage(
  { ground, routeDist, route, world, sun, lift = () => 0, raised = false, sight = null },
  cfg = {},
) {
  const M0 = MAPS[0],
    { x0, z0, size } = M0;
  const m = 128,
    gs = size / m,
    X = (i) => x0 + (i + 0.5) * gs,
    Z = (j) => z0 + (j + 0.5) * gs;
  const B = new Float32Array(m * m),
    RD = new Float32Array(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      B[j * m + i] = ground(X(i), Z(j));
      RD[j * m + i] = routeDist(X(i), Z(j));
    }
  const at = (A, x, z) => look(A, m, (x - x0) / gs - 0.5, (z - z0) / gs - 0.5);
  const B1 = blur(B, m, 5),
    B2 = blur(B, m, 16);
  const rise = (x, z) => Math.max(-1, Math.min(1, (at(B1, x, z) - at(B2, x, z)) / 0.08));
  const keep = (x, z) => x > -14.5 && x < 3.5 && z > -12 && z < 7;
  const T = things(world);
  const L = compose(
    { x0, z0, size, rise, keep, things: T, list: cfg.list || LIST, one: cfg.one || ONE },
    { gap: 7, swell: 0.22, ...cfg },
  );
  const LN = compose(
    { x0, z0, size, list: cfg.near || NEAR, one: cfg.oneN || ONE_N, only: true },
    { seed: 77, swell: 0.18, ...(cfg.groupN || {}) },
  );
  const LF = compose(
    { x0, z0, size, list: cfg.far || FAR, one: cfg.oneF || ONE_F, only: true },
    { seed: 91, swell: 0.18, ...(cfg.groupN || {}) },
  );
  const eyes = (sight || EYES)
    .filter((e) => e[0] !== 'catch')
    .map((e) => {
      const g = ground(e[4], e[5]),
        foot = g - lift(e[4], e[5]);
      const fx = e[4] - e[1],
        fz = e[5] - e[3],
        L2 = fx * fx + fz * fz;
      return {
        id: e[0],
        c: [e[1], e[2], e[3]],
        f: [e[4], Math.max(foot + 0.06, g + 0.01), e[5]],
        fx,
        fz,
        L2,
        Ln: Math.sqrt(L2),
        near: family(e.id) === 1,
      };
    });
  const CAP = new Float32Array(m * m).fill(1),
    SEE = new Float32Array(m * m).fill(1),
    top = cfg.top ?? 0.26;
  const [r0, r1] = cfg.clear || [0.3, 0.9];
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const x = X(i),
        z = Z(j),
        q = j * m + i,
        b = B[q];
      let cap = top,
        see = 1;
      for (const e of eyes) {
        const px = x - e.c[0],
          pz = z - e.c[2];
        if (e.near) cap = Math.min(cap, (cfg.nearCap ?? 0.12) + 0.2 * ss(1.5, 5, Math.hypot(px, pz)));
        const t = (px * e.fx + pz * e.fz) / e.L2;
        if (t < -0.1 || t > 1.05) continue;
        const ac = Math.abs(px * e.fz - pz * e.fx) / e.Ln,
          tt = sat(t),
          hw = (e.near ? 0.3 : 0.25) + 0.3 * tt;
        if (ac > hw + 1.5) continue;
        see = Math.min(see, Math.max(0, e.c[1] + (e.f[1] - e.c[1]) * tt - b) + Math.max(0, ac - hw) * 0.3);
      }
      SEE[q] = see;
      CAP[q] = Math.min(
        cap,
        see,
        Math.max(0, (RD[q] - r0) / (r1 - r0)) * 0.25 + (RD[q] > r1 ? 1 : 0),
        (1 - corridor(x, z)) * top,
      );
    }
  const limit = (cx, cz, a0, lim, fall = 0.3) => {
    const R2 = a0 + 1.0;
    for (let j = Math.max(0, ((cz - R2 - z0) / gs) | 0); j < Math.min(m, (cz + R2 - z0) / gs); j++)
      for (let i = Math.max(0, ((cx - R2 - x0) / gs) | 0); i < Math.min(m, (cx + R2 - x0) / gs); i++) {
        const q = j * m + i;
        CAP[q] = Math.min(CAP[q], lim + Math.max(0, Math.hypot(X(i) - cx, Z(j) - cz) - a0) * fall);
      }
  };
  const gk = cfg.grass ?? (raised ? 1.2 : 0.6);
  for (const g of grasses(world)) {
    const sparse = /underGrass/.test(g.group);
    limit(
      g.x,
      g.z,
      Math.min(sparse ? 0.15 : 0.35, (g.r || 0.15) * 0.6),
      Math.max(0.05, g.h * gk * (sparse ? 1.8 : 1)),
      0.4,
    );
  }
  limit(-0.09, 0.15, 0.5, 0, 0.4);
  for (const t of T)
    if (t.low)
      for (let u = -0.5; u <= 0.5; u += 0.25)
        limit(t.x + Math.cos(t.a) * t.low * u, t.z + Math.sin(t.a) * t.low * u, 0.3, 0.05);
  const C2 = blur(CAP, m, 1);
  const fit = (q, soft) => {
    const ca = Math.cos(q.a),
      sa = Math.sin(q.a);
    let k = 1;
    for (let s = -1; s <= 1; s++)
      for (let w = -1; w <= 1; w++) {
        const u = s * 0.55 * q.r * q.el,
          v = w * 0.55 * q.r,
          x = q.x + u * ca - v * sa,
          z = q.z + u * sa + v * ca;
        const share = s || w ? (s && w ? 0.45 : 0.7) : 1;
        k = Math.min(k, (at(C2, x, z) * 1.25) / (q.h * share));
      }
    if (soft) k = Math.max(k, Math.min(1, (at(C2, q.x, q.z) * 1.2) / q.h));
    return { ...q, h: q.h * Math.max(k, 0) };
  };
  const nk = cfg.nearIn ?? 0.9;
  const LG = { M: [...L.M.map((q) => fit(q, true)), ...LN.M.map((q) => fit({ ...q, h: q.h * nk }, true))] };
  const BZ = new Float32Array(m * m),
    nz = noise(57);
  const dab = (cx, cz, r, w) => {
    for (let j = Math.max(0, ((cz - r - z0) / gs) | 0); j < Math.min(m, (cz + r - z0) / gs); j++)
      for (let i = Math.max(0, ((cx - r - x0) / gs) | 0); i < Math.min(m, (cx + r - x0) / gs); i++) {
        const d = Math.hypot(X(i) - cx, Z(j) - cz) / r;
        if (d < 1) BZ[j * m + i] = Math.max(BZ[j * m + i], w * (1 - ss(0.3, 1, d)));
      }
  };
  for (const t of T)
    if (t.x > x0 - 3 && t.z > z0 - 3 && t.x < x0 + size + 3 && t.z < z0 + size + 3)
      dab(t.x, t.z, t.k >= 1 ? 3 : 1.2 + (t.low || 0), 1);
  for (const g of cover(world))
    dab(
      g.x,
      g.z,
      0.7 + Math.min(1.2, (g.r || 0.2) * 1.5) + Math.min(0.8, g.h || 0),
      /debris/.test(g.group) ? 0.5 : 0.9,
    );
  for (const q of [...L.M, ...LN.M, ...LF.M]) if (!q.swell) dab(q.x, q.z, q.r * 1.9 + 0.15, 0.95);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const q = j * m + i,
        x = X(i),
        z = Z(j),
        pt = sat(0.5 + 0.9 * nz(x * 0.5, z * 0.5) + 0.3 * nz(x * 1.3 + 7, z * 1.3));
      BZ[q] = sat(Math.max(BZ[q] * (0.65 + 0.5 * pt), 0.4 * ss(0.6, 0.95, pt))) * (0.6 + 0.4 * ss(0.2, 0.8, RD[q]));
    }
  const BZb = blur(BZ, m, 1),
    busy = (x, z) => at(BZb, x, z);
  const LC = { M: [...L.M.map((q) => ({ ...q, h: q.h * (cfg.farIn ?? 0.7) })), ...LN.M] };
  const LL = { M: [...L.M, ...LF.M] };
  const edge = (M, x, z, w) => ss(0, w, Math.min(x - M.x0, z - M.z0, M.x0 + M.size - x, M.z0 + M.size - z));
  const optF = {
      warp: 0.1,
      wf: 1.1,
      merge: 0.07,
      smooth: 0.065,
      lump: 0.005,
      lf: 2.6,
      full: 0.3,
      ...(cfg.raster || {}),
    },
    optN = { warp: 0.06, wf: 1.6, merge: 0.05, smooth: 0.04, lump: 0.005, lf: 4, full: 0.3, ...(cfg.rasterN || {}) };
  const dn = 512;
  let D = raster(LG, dn, x0, z0, size, optF);
  const amt = cfg.amount ?? 1.0;
  for (let j = 0; j < dn; j++)
    for (let i = 0; i < dn; i++) {
      const q = j * dn + i;
      if (D[q] <= 0) continue;
      const x = x0 + ((i + 0.5) / dn) * size,
        z = z0 + ((j + 0.5) / dn) * size,
        c = Math.max(0.005, at(C2, x, z) * 1.15),
        v = D[q] * amt;
      D[q] = (v < c * 0.7 ? v : c * 0.7 + c * 0.3 * Math.tanh((v - c * 0.7) / (c * 0.3))) * edge(M0, x, z, 2);
    }
  D = blur(D, dn, 1);
  for (let j = 0; j < dn; j++)
    for (let i = 0; i < dn; i++) {
      const q = j * dn + i;
      if (D[q] <= 0) continue;
      const x = x0 + ((i + 0.5) / dn) * size,
        z = z0 + ((j + 0.5) / dn) * size;
      D[q] = Math.min(D[q], at(SEE, x, z) + 0.005) * (1 - corridor(x, z)) * ss(r0 * 0.8, r0 + 0.3, at(RD, x, z));
    }
  const G = (x, z) => look(D, dn, ((x - x0) / size) * dn - 0.5, ((z - z0) / size) * dn - 0.5);
  const maps = [];
  for (let k = 0; k < MAPS.length; k++) {
    const M = MAPS[k],
      n = M.n,
      cs = M.size / n;
    const lane = cfg.lane ?? 0.85;
    const H = raster(k ? LC : LL, n, M.x0, M.z0, M.size, k ? optN : optF);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = M.x0 + (i + 0.5) * cs,
          z = M.z0 + (j + 0.5) * cs;
        H[j * n + i] *= lane + (1 - lane) * ss(0.1, 0.8, at(RD, x, z));
      }
    let A = bake(H, n, cs, sun, { ...(M.bake || {}), ...((k ? cfg.bakeN : cfg.bake) || {}) });
    const raw = A;
    if (cfg.proj !== false) {
      const Hr = new Float32Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
          Hr[j * n + i] = Math.max(0, H[j * n + i] - Math.max(0, G(M.x0 + (i + 0.5) * cs, M.z0 + (j + 0.5) * cs)));
      A = reproject(A, Hr, n, M.x0, M.z0, cs, M.eye, (x, z) => ground(x, z) + G(x, z), {
        ...M.view,
        ...((k ? cfg.viewN : cfg.view) || {}),
      });
    }
    if (k && cfg.dips !== 0)
      scatter(A, n, M.x0, M.z0, cs, sun, busy, { seed: 404 + k, k: cfg.dips ?? 0.35, dens: 1.0 });
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const w = edge(M, M.x0 + (i + 0.5) * cs, M.z0 + (j + 0.5) * cs, k ? 1.5 : 2);
        if (w < 1) for (const a of A) a[j * n + i] *= w;
      }
    maps.push({ ...M, cs, H, A, raw });
  }
  const smp = (M, A, x, z) => A.map((a) => look(a, M.n, (x - M.x0) / M.cs - 0.5, (z - M.z0) / M.cs - 0.5));
  const sample = (x, z, id) => {
    if (id === 'top') return smp(maps[0], maps[0].raw, x, z);
    const a = smp(maps[0], maps[0].A, x, z);
    if (!family(id)) return a;
    const w = edge(maps[1], x, z, 1.5);
    if (w <= 0) return a;
    const b = smp(maps[1], maps[1].A, x, z);
    return a.map((v, i) => v * (1 - w) + b[i]);
  };
  let mx = 0,
    sum = 0,
    cnt = 0;
  for (const v of D) {
    mx = Math.max(mx, v);
    if (v > 0.03) {
      sum += v;
      cnt++;
    }
  }
  return {
    maps,
    D,
    dn,
    x0,
    z0,
    size,
    delta: G,
    busy,
    sample,
    fit: LG.M.slice(0, 24).map((q) => +q.h.toFixed(2)),
    stats: {
      pillows: [...L.M, ...LN.M, ...LF.M].filter((q) => !q.swell).length,
      groups: [...L.M, ...LN.M, ...LF.M].filter((q) => q.swell).length,
      top: +mx.toFixed(3),
      mean: +(sum / Math.max(cnt, 1)).toFixed(3),
      cover: +(cnt / D.length).toFixed(2),
    },
  };
}

export function worldMap(S, WN) {
  const Wd = new Float32Array(WN * WN * 4),
    e = 0.08;
  for (let j = 0; j < WN; j++)
    for (let i = 0; i < WN; i++) {
      const x = S.x0 + ((i + 0.5) / WN) * S.size,
        z = S.z0 + ((j + 0.5) / WN) * S.size,
        q = (j * WN + i) * 4;
      Wd[q] = S.delta(x, z);
      Wd[q + 1] = (S.delta(x + e, z) - S.delta(x - e, z)) / (2 * e);
      Wd[q + 2] = (S.delta(x, z + e) - S.delta(x, z - e)) / (2 * e);
      Wd[q + 3] = S.busy(x, z);
    }
  return Wd;
}
