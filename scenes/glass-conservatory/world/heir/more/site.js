import * as W from '../../layout.js';
import * as LIGHT from '../../plan/light.js';
import { SIGHTLINES, sightlineDist } from '../../plan/timeline.js';
import { SHOTS, shotCamera } from '../../camera.js';
import * as DROP from '../../stage/drop.js';
import { W as WING, ARCH, TANK, STAGE, BENCH, PIPE, BEDS, DOOR, pathX } from '../../gen/arch-wing-plan.js';
import * as FIELD from '../../gen/plants-field.js';
import { same } from '../../../fast/cpu/same.js';

export { WING, ARCH, TANK, STAGE, BENCH, PIPE, BEDS, DOOR, pathX };
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function view(eye, aim, mm) {
  const E = Array.from(eye);
  let F = [aim[0] - E[0], aim[1] - E[1], aim[2] - E[2]];
  const l = Math.hypot(...F);
  F = F.map((v) => v / l);
  const h = Math.hypot(F[0], F[2]) || 1,
    R = [-F[2] / h, 0, F[0] / h],
    U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const TH = 10.125 / mm,
    TW = (TH * 16) / 9;
  const V = {
    E,
    F,
    R,
    U,
    TH,
    TW,
    fwd: [F[0] / h, F[2] / h],
    sc(x, y, z) {
      const a = x - E[0],
        b = y - E[1],
        c = z - E[2],
        d = a * F[0] + b * F[1] + c * F[2];
      return [0.5 + (0.5 * (a * R[0] + c * R[2])) / d / TW, 0.5 - (0.5 * (a * U[0] + b * U[1] + c * U[2])) / d / TH, d];
    },
    sees(x, y, z, m = 0) {
      const a = x - E[0],
        b = y - E[1],
        c = z - E[2],
        d = a * F[0] + b * F[1] + c * F[2];
      if (!(d > 0.1)) return false;
      const u = 0.5 + (0.5 * (a * R[0] + c * R[2])) / d / TW;
      if (!(u > -m && u < 1 + m)) return false;
      const v = 0.5 - (0.5 * (a * U[0] + b * U[1] + c * U[2])) / d / TH;
      return v > -m && v < 1 + m;
    },
    ray(u, v) {
      const a = (u - 0.5) * 2 * TW,
        b = (0.5 - v) * 2 * TH;
      return [0, 1, 2].map((i) => F[i] + a * R[i] + b * U[i]);
    },
    pt(u, v, d) {
      const D = V.ray(u, v);
      return [E[0] + D[0] * d, E[1] + D[1] * d, E[2] + D[2] * d];
    },
    ground(u, v, y = 0) {
      const D = V.ray(u, v),
        t = D[1] < -1e-3 ? (y - E[1]) / D[1] : 30;
      return [E[0] + D[0] * t, y, E[2] + D[2] * t];
    },
    ahead(d, s) {
      return [E[0] + V.fwd[0] * d + R[0] * s, E[2] + V.fwd[1] * d + R[2] * s];
    },
  };
  return V;
}
const mid = (a, b) => [0, 1, 2].map((i) => (a[i] + b[i]) / 2);
export function views(name, fallback) {
  const i = SHOTS.findIndex((q) => q.name === name),
    s = i >= 0 ? SHOTS[i] : fallback,
    list = i >= 0 ? SHOTS : [s],
    k = Math.max(0, i);
  const at = (u) => {
    try {
      const c = shotCamera(list, k, mix(s.t0, s.t1, u));
      return view(c.position, c.target, 10.125 / Math.tan(c.fovY / 2));
    } catch {
      return view(mid(s.p0, s.p1 || s.p0), mid(s.q0, s.q1 || s.q0), s.mm || 30);
    }
  };
  return { s, a: at(0.001), m: at(0.5), b: at(0.999) };
}

export const NONE = 0,
  SOIL = 1,
  PAVE = 2,
  KERB = 3,
  ROCK = 4,
  HARD = 5;
export function survey(parts, fallback) {
  const c = 0.05,
    x0 = WING.x0 - 0.1,
    z0 = WING.z0 - 0.1,
    nx = Math.ceil((WING.x1 - x0 + 0.1) / c),
    nz = Math.ceil((WING.z1 + 0.6 - z0) / c),
    N = nx * nz;
  const H = new Float32Array(N).fill(-9),
    kind = new Uint8Array(N),
    prop = new Float32Array(N).fill(-9);
  const raster = (g, k, ymax, M, to) => {
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      let ax = P[a],
        ay = P[a + 1],
        az = P[a + 2],
        bx = P[b],
        by = P[b + 1],
        bz = P[b + 2],
        cx = P[d],
        cy = P[d + 1],
        cz = P[d + 2];
      if (M) {
        const f = (x, y, z, r) => M[r] * x + M[r + 1] * y + M[r + 2] * z + M[r + 3];
        [ax, ay, az] = [f(ax, ay, az, 0), f(ax, ay, az, 4), f(ax, ay, az, 8)];
        [bx, by, bz] = [f(bx, by, bz, 0), f(bx, by, bz, 4), f(bx, by, bz, 8)];
        [cx, cy, cz] = [f(cx, cy, cz, 0), f(cx, cy, cz, 4), f(cx, cy, cz, 8)];
      }
      if ((az > WING.z1 + 1 && bz > WING.z1 + 1) || Math.min(ay, by, cy) > ymax) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / c - 0.5)),
        i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c - 0.5));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / c - 0.5)),
        j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / c - 0.5));
      if (i0 > i1 || j0 > j1) {
        if (to) {
          const i = Math.floor((ax - x0) / c),
            j = Math.floor((az - z0) / c);
          if (i >= 0 && j >= 0 && i < nx && j < nz && ay > to[j * nx + i] && ay < ymax) to[j * nx + i] = ay;
        }
        continue;
      }
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue;
      const id = 1 / det;
      for (let j = j0; j <= j1; j++) {
        const z = z0 + (j + 0.5) * c - cz;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * c - cx;
          const u = ((bz - cz) * x + (cx - bx) * z) * id,
            v = ((cz - az) * x + (ax - cx) * z) * id,
            w = 1 - u - v;
          if (u < -1e-3 || v < -1e-3 || w < -1e-3) continue;
          const y = u * ay + v * by + w * cy,
            q = j * nx + i;
          if (y > ymax) continue;
          if (to) {
            if (y > to[q]) to[q] = y;
          } else if (y > H[q]) {
            H[q] = y;
            kind[q] = k;
          }
        }
      }
    }
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.far || p.rig) continue;
    const n = p.name || '',
      gen = p.gen || '',
      m = String(p.mat || '');
    if (/leaf|bark|glass|water|bloom|blade/i.test(m) || p.meta?.soilA) continue;
    if (gen === 'wing' || gen === 'ground') {
      const k = m === 'pave' ? PAVE : m === 'soil' ? SOIL : m === 'stone' ? KERB : m === 'rock' ? ROCK : 0;
      if (k && !p.instances) {
        raster(g, k, k === KERB ? 0.6 : 1.3);
        continue;
      }
      if (gen === 'ground' || !/wood|iron/.test(m)) continue;
    }
    if (gen === 'props' || gen === 'wing' || /^hr(dress|Dress)/.test(n) || gen === 'dress' || gen === 'hrdress') {
      if (p.instances) {
        const A = p.instances;
        for (let i = 0; i < A.length; i += 16)
          if (A[i + 11] < WING.z1 + 0.5 && A[i + 7] < 1.5) raster(g, 0, 1.6, A.subarray(i, i + 12), prop);
      } else raster(g, 0, 1.6, null, prop);
    }
  }
  for (let s = 0; s < 2; s++)
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (kind[k] === PAVE) continue;
        let n = 0,
          y = 0;
        for (const o of [1, -1, nx, -nx])
          if (kind[k + o] === PAVE) {
            n++;
            y += H[k + o];
          }
        if (n >= 3 && (kind[k] === SOIL || kind[k] === NONE) && H[k] < y / n) {
          kind[k] = PAVE;
          H[k] = y / n;
        }
      }
  const cx = (k) => x0 + ((k % nx) + 0.5) * c,
    cz = (k) => z0 + (((k / nx) | 0) + 0.5) * c;
  for (let k = 0; k < N; k++) if (H[k] < -8) H[k] = fallback(cx(k), cz(k));
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const at = (A, x, z) => {
    const u = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      v = clamp((z - z0) / c - 0.5, 0, nz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * nx + i,
      s = u - i,
      t = v - j;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + nx] * (1 - s) + A[k + nx + 1] * s) * t;
  };
  const S = {
    c,
    x0,
    z0,
    nx,
    nz,
    N,
    H,
    kind,
    prop,
    cell,
    cx,
    cz,
    at,
    h: (x, z) => at(H, x, z),
    top: (x, z) => {
      const k = cell(x, z);
      return k < 0 ? fallback(x, z) : H[k];
    },
    kindAt: (x, z) => {
      const k = cell(x, z);
      return k < 0 ? NONE : kind[k];
    },
    blocked: (x, z, r = 0.1) => {
      for (let a = -r; a <= r + 1e-6; a += Math.max(c, r / 2))
        for (let b = -r; b <= r + 1e-6; b += Math.max(c, r / 2)) {
          const k = cell(x + a, z + b);
          if (k >= 0 && prop[k] > H[k] + 0.03) return true;
        }
      return false;
    },
  };
  S.dSoil = dist(nx, nz, c, (k) => kind[k] === SOIL);
  S.dPave = dist(nx, nz, c, (k) => kind[k] === PAVE);
  S.edges = (z) => {
    const x = pathX(z),
      j = Math.floor((z - z0) / c);
    if (j < 0 || j >= nz) return null;
    let i = Math.floor((x - x0) / c);
    const paved = (q) => q >= 0 && q < nx && kind[j * nx + q] === PAVE;
    if (!paved(i)) return null;
    let a = i,
      b = i,
      gap = 0;
    for (let q = i; q > 0 && gap < 3; q--) {
      if (paved(q)) {
        a = q;
        gap = 0;
      } else gap++;
    }
    gap = 0;
    for (let q = i; q < nx - 1 && gap < 3; q++) {
      if (paved(q)) {
        b = q;
        gap = 0;
      } else gap++;
    }
    return [x0 + a * c, x0 + (b + 1) * c];
  };
  return S;
}
export function dist(nx, nz, c, seed) {
  const D = new Float32Array(nx * nz).fill(99),
    d1 = c,
    d2 = c * 1.414;
  for (let k = 0; k < D.length; k++) if (seed(k)) D[k] = 0;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let v = D[k];
      if (i > 0) v = Math.min(v, D[k - 1] + d1);
      if (j > 0) {
        v = Math.min(v, D[k - nx] + d1);
        if (i > 0) v = Math.min(v, D[k - nx - 1] + d2);
        if (i < nx - 1) v = Math.min(v, D[k - nx + 1] + d2);
      }
      D[k] = v;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let v = D[k];
      if (i < nx - 1) v = Math.min(v, D[k + 1] + d1);
      if (j < nz - 1) {
        v = Math.min(v, D[k + nx] + d1);
        if (i < nx - 1) v = Math.min(v, D[k + nx + 1] + d2);
        if (i > 0) v = Math.min(v, D[k + nx - 1] + d2);
      }
      D[k] = v;
    }
  return D;
}
export const wallX = (y, z) => {
  try {
    const x = FIELD.wallX?.(y, z);
    if (Number.isFinite(x)) return x;
  } catch {}
  return WING.x0;
};
export const roofAt = (x, z) => (W.roofAt ? W.roofAt(x, z) : 4);

const SUN = LIGHT.SUN_DIR;
const OPEN = (LIGHT.OPENINGS || []).filter((o) => o.at && o.at[2] < WING.z1 + 3);
const along = (o, x, y, z) => (x - o.at[0]) * SUN[0] + (y - o.at[1]) * SUN[1] + (z - o.at[2]) * SUN[2];

export function sunD(x, y, z) {
  let d = 9;
  for (const o of OPEN) {
    const from = o.site ? -0.1 : o.clear ? o.clear[0] * 0.6 : 0.6;
    if (along(o, x, y, z) < from) continue;
    const q = LIGHT.openD(o, x, y, z, 0);
    if (q < d) d = q;
  }
  return d;
}

let GAPS = (() => {
  const U = LIGHT.SUN_U,
    Vv = LIGHT.SUN_V,
    out = [];
  if (!U || !Vv) return out;
  for (const o of LIGHT.THINNED || []) {
    if (!o.at || o.at[2] > WING.z1 + 3) continue;
    const y = o.at[1];
    for (const [x, z, a, b] of o.gaps || []) {
      const bb = b * SUN[1];
      out.push({
        u: x * U[0] + z * U[2],
        v: x * Vv[0] + y * Vv[1] + z * Vv[2],
        t: x * SUN[0] + y * SUN[1] + z * SUN[2],
        a,
        b: bb,
        m: Math.min(a, bb),
        z,
      });
    }
  }
  return out;
})();
const GAPS0 = GAPS;

export function holdGaps(H) {
  GAPS = GAPS0;
  if (!H) return;
  if (H.record) H.list('gaps', GAPS0);
  else if (H.get('gaps')) GAPS = H.get('gaps');
}

export function floorSunD(x, y, z, from = 0.3) {
  if (!GAPS.length) return 9;
  const U = LIGHT.SUN_U,
    Vv = LIGHT.SUN_V,
    u = x * U[0] + z * U[2],
    v = x * Vv[0] + y * Vv[1] + z * Vv[2],
    t = x * SUN[0] + y * SUN[1] + z * SUN[2];
  let d = 9;
  for (const g of GAPS) {
    if (t - g.t < from || Math.abs(z - g.z) > 4) continue;
    const du = (u - g.u) / g.a,
      dv = (v - g.v) / g.b,
      q = (Math.sqrt(du * du + dv * dv) - 1) * g.m;
    if (q < d) d = q;
  }
  return d;
}

export const litD = (x, y, z) => (LIGHT.openingsD ? LIGHT.openingsD(x, y, z, 0) : 9);
export const clearD = (x, y, z) => sightlineDist(x, y, z);

const site = (DROP.SITES || [])[0] || {
  id: 'drop',
  center: [-3.03, 0.4, -19.25],
  from: [-2.95, 0.45, -19.19],
  to: [-2.96, 0.02, -19.29],
};
export const EVENT = {
  id: site.id,
  c: site.center,
  from: site.from || site.center,
  to: site.to || [site.center[0], 0, site.center[2]],
};

function capsule(a, b, r0, r1 = r0) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
  const R = Math.max(r0, r1) + 1e-3,
    x0 = Math.min(a[0], b[0]) - R,
    y0 = Math.min(a[1], b[1]) - R,
    z0 = Math.min(a[2], b[2]) - R,
    x1 = Math.max(a[0], b[0]) + R,
    y1 = Math.max(a[1], b[1]) + R,
    z1 = Math.max(a[2], b[2]) + R;
  return (x, y, z) => {
    if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) return 1;
    const px = x - a[0],
      py = y - a[1],
      pz = z - a[2],
      t = clamp((px * d[0] + py * d[1] + pz * d[2]) / l2);
    return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (r0 + (r1 - r0) * t);
  };
}

function eventKey(act, cams) {
  const D = act?.data,
    T = D?.timing || {};
  return {
    plain: JSON.stringify([
      act?.metrics || D?.metrics || {},
      D?.bones,
      D?.n,
      D?.start,
      D?.fps,
      T,
      act?.data?.impacts || act?.impacts || [],
      cams.map((V) => [V.E, V.F, V.R, V.U, V.TH, V.TW]),
      OPEN.filter((o) => o.site === site.id || o.id === site.id),
      !!act,
      !!act?.parts?.length,
    ]),
    pose: D?.pose,
    parts: (act?.parts || []).map((p) => [p.name, p.geometry?.position, p.bind]),
  };
}
const copyKey = (k) => ({
  plain: k.plain,
  pose: k.pose?.slice(),
  parts: k.parts.map(([n, P, B]) => [n, P?.slice(), B?.slice()]),
});
let KEPT = null;
export function eventSpace(engine, cams) {
  const act = (engine?.acts || []).find((a) => a && (a.id === site.id || a.data?.meta?.id === site.id));
  let key = null;
  try {
    key = eventKey(act, cams);
  } catch {}
  if (key && KEPT && same(KEPT.key, key)) return { ...KEPT.out };
  const out = eventSpace0(engine, cams);
  if (key)
    try {
      KEPT = { key: copyKey(key), out: { ...out } };
    } catch {
      KEPT = null;
    }
  return out;
}

function eventSpace0(engine, cams) {
  const C = EVENT.c,
    c = 0.05,
    x0 = C[0] - 2.4,
    y0 = -0.1,
    z0 = C[2] - 1.6,
    nx = 80,
    ny = 40,
    nz = 64;
  const occ = new Uint8Array(nx * ny * nz);
  const idx = (x, y, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((y - y0) / c),
      k = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  const subj = [];
  const act = (engine?.acts || []).find((a) => a && (a.id === site.id || a.data?.meta?.id === site.id));
  let live = false;
  const met = act?.metrics || act?.data?.metrics || {},
    took = (p, d) =>
      Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && Math.hypot(p[0] - C[0], p[2] - C[2]) < 1.5
        ? p
        : d;
  const from = took(met.hang, EVENT.from),
    to = took(met.rest, EVENT.to);
  const seen = new Set();
  const mark = (x, y, z, moving) => {
    const q = idx(x, y, z);
    if (q < 0) return;
    occ[q] = moving ? 2 : occ[q] || 1;
    if (moving) {
      const key = Math.floor(x / 0.12) * 1e6 + Math.floor(y / 0.12) * 1e3 + Math.floor(z / 0.12) + 500;
      if (!seen.has(key)) {
        seen.add(key);
        subj.push([x, y, z]);
      }
    }
  };
  try {
    const D = act?.data;
    if (D?.pose && act.parts?.length) {
      const Wd = D.bones * 12,
        P = D.pose,
        frames = [];
      for (let i = 0; i <= 14; i++) frames.push(Math.min(D.n - 1, Math.round((i / 14) * (D.n - 1))));
      const T = D.timing || {};
      for (const t of [T.release, T.hit, T.touch_f1, T.land, T.land && T.land - 0.12, T.land && T.land + 0.3])
        if (t) frames.push(clamp(Math.round((t - D.start) * D.fps), 0, D.n - 1));
      const tr = [];
      for (const p of act.parts) {
        const G = p.geometry?.position,
          B = p.bind;
        if (!G || !B) continue;
        const n = G.length / 3,
          st = Math.max(1, Math.floor(n / 6000));
        const fig = /skin|fruit|fig/.test(p.name || '');
        for (let v = 0; v < n; v += st) {
          const x = G[v * 3],
            y = G[v * 3 + 1],
            z = G[v * 3 + 2],
            bo = B[v * 3] * 12;
          let X0,
            Y0,
            Z0,
            moved = false;
          tr.length = 0;
          for (let f = 0; f < frames.length; f++) {
            const o = frames[f] * Wd + bo;
            if (P[o] === 0 && P[o + 1] === 0 && P[o + 2] === 0) continue;
            const X = P[o] * x + P[o + 1] * y + P[o + 2] * z + P[o + 3],
              Y = P[o + 4] * x + P[o + 5] * y + P[o + 6] * z + P[o + 7],
              Z = P[o + 8] * x + P[o + 9] * y + P[o + 10] * z + P[o + 11];
            if (X0 === undefined) {
              X0 = X;
              Y0 = Y;
              Z0 = Z;
              if (Y > 1.8) break;
            } else if (Math.abs(X - X0) + Math.abs(Y - Y0) + Math.abs(Z - Z0) > 0.012) {
              moved = true;
              tr.push(X, Y, Z);
            }
            if (f === 3 && !moved && v % (st * 3) !== 0) break;
          }
          if (X0 === undefined) continue;
          live = true;
          const core = moved && Math.hypot(X0 - C[0], Z0 - C[2]) < 0.75;
          mark(X0, Y0, Z0, core || (fig && moved));
          for (let i = 0; i < tr.length; i += 3) mark(tr[i], tr[i + 1], tr[i + 2], core);
        }
      }
    }
  } catch (e) {
    console.warn('more: event space ' + e);
    live = false;
  }
  const grown = occ.slice();
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const v = occ[(j * nz + k) * nx + i];
        if (!v) continue;
        const r = v === 2 ? 2 : 1;
        for (let b = -r; b <= r; b++)
          for (let e = -r; e <= r; e++)
            for (let a = -r; a <= r; a++) {
              const I = i + a,
                J = j + b,
                K = k + e;
              if (I < 0 || J < 0 || K < 0 || I >= nx || J >= ny || K >= nz) continue;
              const q = (J * nz + K) * nx + I;
              if (grown[q] < v) grown[q] = v;
            }
      }
  const caps = [];
  caps.push(capsule([from[0], from[1] + 0.1, from[2]], to, 0.22, 0.3));
  for (const im of act?.data?.impacts || act?.impacts || [])
    if (im.p) {
      caps.push(capsule(im.p, [im.p[0], 0, im.p[2]], 0.15, 0.2));
      subj.push(im.p);
    }
  subj.push(from, to, C);
  if (!live)
    for (const v of site.also || []) {
      if (!v.a) continue;
      const fromEye = site.eye && Math.hypot(v.a[0] - site.eye[0], v.a[2] - site.eye[2]) < 0.1;
      if (fromEye) subj.push(v.b);
      else if (v.b[1] < 1.5) caps.push(capsule(v.a, v.b, v.radius, v.radius1 ?? v.radius));
    }
  const MW = 96,
    MH = 54;
  const masks = cams.map((V) => {
    const M = new Float32Array(MW * MH).fill(-1);
    const stamp = (p, r) => {
      const [u, v, d] = V.sc(p[0], p[1], p[2]);
      if (d < 0.2) return;
      const ru = r / d / (2 * V.TW),
        rv = r / d / (2 * V.TH);
      for (let j = Math.max(0, Math.floor((v - rv) * MH)); j <= Math.min(MH - 1, Math.floor((v + rv) * MH)); j++)
        for (let i = Math.max(0, Math.floor((u - ru) * MW)); i <= Math.min(MW - 1, Math.floor((u + ru) * MW)); i++) {
          const du = ((i + 0.5) / MW - u) / ru,
            dv = ((j + 0.5) / MH - v) / rv;
          if (du * du + dv * dv > 1.1) continue;
          const q = j * MW + i;
          if (d > M[q]) M[q] = d;
        }
    };
    for (const p of subj) stamp(p, 0.1);
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      stamp([mix(from[0], to[0], t), mix(from[1], 0.02, t), mix(from[2], to[2], t)], 0.2);
    }
    for (let a = 0; a < 12; a++)
      stamp([to[0] + Math.cos((a / 12) * 6.283) * 0.2, 0.01, to[2] + Math.sin((a / 12) * 6.283) * 0.2], 0.08);
    return { V, M };
  });
  const hides = (x, y, z) => {
    for (const { V, M } of masks) {
      const [u, v, d] = V.sc(x, y, z);
      if (d < 0.05 || u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      if (M[((v * MH) | 0) * MW + ((u * MW) | 0)] > d) return true;
    }
    return false;
  };
  const lines = [];
  for (const s of DROP.SHAFTS || [])
    lines.push(
      capsule(
        s.at,
        s.at.map((v, i) => v + SUN[i] * 8),
        Math.min(0.6, s.r || 0.6),
      ),
    );
  lines.push(capsule([to[0], 0.05, to[2]], [to[0] + SUN[0] * 8, 0.05 + SUN[1] * 8, to[2] + SUN[2] * 8], 0.35));
  const own = OPEN.filter((o) => o.site === site.id || o.id === site.id);
  const shades = (x, y, z) => {
    for (const o of own) if (along(o, x, y, z) > -0.6 && LIGHT.openD(o, x, y, z, 0) < 0.05 && y > 0.08) return true;
    for (const f of lines) if (f(x, y, z) < 0) return true;
    return false;
  };
  const near = (x, z, r = 0) => Math.hypot(x - C[0], z - C[2]) < 3.2 + r;
  const hit = (x, y, z, flat = false) => {
    const q = idx(x, y, z);
    if (q >= 0 && grown[q] && (!flat || grown[q] === 2)) return grown[q];
    if (Math.hypot(x - to[0], z - to[2]) < (flat ? 0.32 : 0.36) && y < 0.8) return 2;
    for (const f of caps) if (f(x, y, z) < 0) return 2;
    if (flat) return 0;
    if (hides(x, y, z)) return 3;
    if (shades(x, y, z)) return 4;
    return 0;
  };
  const room = (x, z, g = 0, max = 0.6) => {
    for (let h = 0.02; h <= max; h += 0.03) if (hit(x, g + h, z)) return Math.max(0, h - 0.03);
    return max;
  };
  const lowRoom = (x, z, g = 0, max = 0.3) => {
    for (let h = 0.02; h <= max; h += 0.02) {
      const q = hit(x, g + h, z);
      if (q && !(q === 4 && h < 0.07 && !hides(x, g + h, z))) return Math.max(0, h - 0.02);
    }
    return max;
  };
  return { hit, hides, shades, near, room, lowRoom, live, from, to, n: subj.length };
}
export { SIGHTLINES };

export function solids(parts, trunks, z0, z1, y1 = 2.8) {
  const c = 0.08,
    x0 = WING.x0 - 0.1,
    nx = Math.ceil((WING.x1 - x0 + 0.2) / c),
    ny = Math.ceil(y1 / c),
    nz = Math.ceil((z1 - z0) / c),
    O = new Uint8Array(nx * ny * nz);
  const idx = (x, y, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor(y / c),
      k = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  const put = (x, y, z, wood) => {
    if (z < z0 || z > z1 || y > y1) return;
    const q = idx(x, y, z);
    if (q < 0 || O[q] === 1) return;
    if (wood && !trunks.some((t) => Math.abs(t[0] - x) < 0.7 && Math.abs(t[2] - z) < 0.7)) return;
    O[q] = 1;
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.far || p.rig || p.meta?.soilA) continue;
    const n = p.name || '',
      gen = p.gen || '',
      m = String(p.mat || '');
    const wood = m === 'bark' && gen === 'canopy',
      dress = /^hr(dress|Dress)/.test(n) || gen === 'dress' || gen === 'hrdress';
    if (!(wood || dress || gen === 'props' || (gen === 'wing' && /iron|wood/.test(m)))) continue;
    if (dress && /leaf|glass/.test(m)) continue;
    const P = g.position,
      I = g.index;
    const run = (M) => {
      const X = (i, r) => (M ? M[r] * P[i] + M[r + 1] * P[i + 1] + M[r + 2] * P[i + 2] + M[r + 3] : P[i + r / 4]);
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3;
        const az = X(a, 8);
        if (az > z1 + 1 || az < z0 - 1) continue;
        const ay = X(a, 4);
        if (ay > y1 + 0.5) continue;
        const ax = X(a, 0);
        if (ax > WING.x1 + 1) continue;
        put(ax, ay, az, wood);
        if (wood) continue;
        const b = I[t + 1] * 3,
          d = I[t + 2] * 3,
          bx = X(b, 0) - ax,
          by = X(b, 4) - ay,
          bz = X(b, 8) - az,
          dx = X(d, 0) - ax,
          dy = X(d, 4) - ay,
          dz = X(d, 8) - az;
        const e = Math.max(Math.abs(bx) + Math.abs(by) + Math.abs(bz), Math.abs(dx) + Math.abs(dy) + Math.abs(dz));
        if (e < c * 1.5) continue;
        const s = Math.min(12, Math.ceil(e / c));
        for (let u = 0; u <= s; u++)
          for (let v = 0; v <= s - u; v++)
            put(ax + (bx * u + dx * v) / s, ay + (by * u + dy * v) / s, az + (bz * u + dz * v) / s, false);
      }
    };
    if (p.instances) {
      const A = p.instances;
      for (let i = 0; i < A.length; i += 16)
        if (A[i + 11] < z1 + 1 && A[i + 11] > z0 - 1 && A[i + 3] < WING.x1 + 1) run(A.subarray(i, i + 12));
    } else run(null);
  }
  return (x, y, z) => {
    const q = idx(x, y, z);
    return q >= 0 && O[q] === 1;
  };
}
