import { extract } from '../terrain/mesh.js';
import { VF } from '../terrain/volume.js';
import { Rng, noise, clamp, sat, mix, sstep } from '../corals/util.js';
import { shape } from './shape.js';
import {
  smin,
  body,
  boundsOf,
  stampBody,
  stampHead,
  stampFace,
  stampCleft,
  inCleft,
  cells,
  cellAt,
} from './shape-field.js';
import { LANES, KEEP } from './sites.js';
import { groundAt } from './ground.js';
import { paint } from './look.js';
import { buildLand } from './land-build.js';

export function fieldOf(G) {
  if (G.far) {
    const { F, S, NY, h, ox, oy, oz, SI, SJ, far } = G,
      x1 = ox + (SI - 1) * h,
      z1 = oz + (SJ - 1) * h,
      y1 = oy + (NY - 1) * h,
      inv = 1 / h,
      SZ = NY * S,
      ls = S - 1,
      ly = NY - 1;
    return (x, y, z) => {
      if (x < ox || z < oz || x >= x1 || z >= z1 || y >= y1) return y < oy ? -1 : Math.min(4, far(x, y, z));
      const fx = (x - ox) * inv,
        fy = (y - oy) * inv,
        fz = (z - oz) * inv;
      if (fy < 0) return -1;
      if (fx < 0 || fz < 0 || fx >= ls || fz >= ls || fy >= ly) return 3;
      const i = fx | 0,
        k = fy | 0,
        j = fz | 0,
        u = fx - i,
        v = fy - k,
        w = fz - j;
      const b = (j * S + i) * NY + k,
        c = b + SZ;
      const a0 = F[b] + (F[b + NY] - F[b]) * u,
        a1 = F[b + 1] + (F[b + 1 + NY] - F[b + 1]) * u;
      const b0 = F[c] + (F[c + NY] - F[c]) * u,
        b1 = F[c + 1] + (F[c + 1 + NY] - F[c + 1]) * u;
      const p = a0 + (a1 - a0) * v,
        q = b0 + (b1 - b0) * v;
      return p + (q - p) * w;
    };
  }
  const { F, S, NY, h, ox, oy, oz } = G,
    inv = 1 / h,
    SZ = NY * S;
  return (x, y, z) => {
    const fx = (x - ox) * inv,
      fy = (y - oy) * inv,
      fz = (z - oz) * inv;
    if (fy < 0) return -1;
    if (fx < 0 || fz < 0 || fx >= S - 1 || fz >= S - 1 || fy >= NY - 1) return 3;
    const i = fx | 0,
      k = fy | 0,
      j = fz | 0,
      u = fx - i,
      v = fy - k,
      w = fz - j;
    const b = (j * S + i) * NY + k,
      c = b + SZ;
    const a0 = F[b] + (F[b + NY] - F[b]) * u,
      a1 = F[b + 1] + (F[b + 1 + NY] - F[b + 1]) * u;
    const b0 = F[c] + (F[c + NY] - F[c]) * u,
      b1 = F[c + 1] + (F[c + 1 + NY] - F[c + 1]) * u;
    const p = a0 + (a1 - a0) * v,
      q = b0 + (b1 - b0) * v;
    return p + (q - p) * w;
  };
}

function cellFor(site, area) {
  const d = site.dist ?? 25;
  const base = clamp(0.17 + d * 0.0055, 0.24, 0.44);
  const want = 43000 * clamp(Math.pow(26 / Math.max(12, d), 0.9), 0.6, 1.5);
  return clamp(Math.max(base, Math.sqrt((area * 2.6) / want)), 0.24, 0.6);
}

export function buildFormation(site) {
  if (site.kind === 'great' || site.wall || site.rank !== undefined) return buildLand(site, { light, sample });
  const rng = new Rng(site.seed * 7919 + 13);
  const sh = shape(site, rng),
    rough = sh.rough ?? 1,
    sea = site.sea || 0;
  const bodies =
    sh.bodies ||
    (sh.prims || []).map((p) =>
      body(p.x, p.y, p.z, p.rx, p.rz, p.up, p.down, {
        yaw: p.yaw,
        k: p.k,
        cut: p.cut,
        tone: p.tone,
        dome: 1,
        foot: 0.6,
        bottom: 0.6,
      }),
    );
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    y1 = -1e9;
  for (const b of bodies)
    if (!b.cut) {
      const e = boundsOf(b),
        sh2 = Math.max(b.ru, b.rv) * 0.35 + 0.5;
      x0 = Math.min(x0, e[0] + sh2);
      x1 = Math.max(x1, e[1] - sh2);
      z0 = Math.min(z0, e[2] + sh2);
      z1 = Math.max(z1, e[3] - sh2);
      y1 = Math.max(y1, e[4]);
    }
  const H = site.top - site.base,
    area = site.kind === 'wall' ? (site.len * 4 + site.r * 6) * H : 6.3 * (site.r * 1.15 + (site.len || 0) * 0.7) * H;
  const h = site.cellLock || cellFor(site, area);
  const pad = 2.2,
    span = Math.max(x1 - x0, z1 - z0) + 2 * pad,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  const N = Math.ceil(span / h),
    M = 3,
    S = N + 1 + 2 * M;
  const ox = (Math.round((cx - span / 2) / h) - M) * h,
    oz = (Math.round((cz - span / 2) / h) - M) * h;
  const oy = Math.floor((site.low - 2.5) / h) * h,
    NY = Math.ceil((Math.min(y1 + pad, sea + 0.5) - oy) / h) + 2;
  const F = new Float32Array(S * S * NY).fill(4),
    T = new Uint8Array(S * S * NY),
    colSand = new Float32Array(S * S),
    gnd = new Float32Array(S * S);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const g = groundAt(ox + i * h, oz + j * h);
      gnd[j * S + i] = g;
      colSand[j * S + i] = g - 0.6;
    }
  const G = { F, T, S, NY, M, h, ox, oy, oz, colSand };
  const cuts = sh.cuts || [];
  for (const b of bodies) if (!b.cut && !b.late) stampBody(G, b);
  for (const c of cuts) if (c.t === 'face') stampFace(G, c);
  for (const b of bodies) if (!b.cut && b.late) stampBody(G, b);
  for (const b of bodies) if (b.cut) stampBody(G, b);
  for (const c of cuts) if (c.t === 'cleft') stampCleft(G, c);
  for (let c = 0; c < S * S; c++) {
    const kb = clamp(Math.round((gnd[c] + 0.2 - oy) / h), 0, NY - 1);
    for (let k = kb - 1; k >= 0; k--) F[c * NY + k] = Math.min(F[c * NY + k], F[c * NY + k + 1] - 0.3 * h);
  }
  const f = fieldOf(G);
  accrete(G, f, gnd, site, rng, sh.grow || { heads: 1, shelves: 1, pits: 1 });
  for (const c of cuts) if (c.t === 'cleft') stampCleft(G, { ...c, w: c.w * 0.8 });
  const ph = site.seed * 3.7,
    C = cells(),
    fine = h < 0.36 ? 1 : h < 0.45 ? 0.6 : 0.3;
  const c1 = 8 / 1.5,
    c2 = 8 / Math.max(0.75, h * 2.6),
    o1 = (site.seed * 7.1) % 32;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = ox + i * h,
        z = oz + j * h,
        base = (j * S + i) * NY,
        edge = Math.min(i, j, S - 1 - i, S - 1 - j) - M;
      const kmin = Math.max(0, ((gnd[j * S + i] - 2 - oy) / h) | 0);
      for (let k = kmin; k < NY; k++) {
        const b = base + k;
        let d = F[b];
        if (d > 1.6 || d < -1.6) {
          if (edge < 2 && d < 1) F[b] = Math.max(d, 0.5);
          continue;
        }
        const y = oy + k * h;
        if (sh.relief) d += sh.relief(x, y, z, d);
        else {
          const up = k > 0 && k < NY - 1 ? (F[b + 1] - F[b - 1]) / (2 * h) : 0,
            calm = 1 - 0.55 * sstep(0.3, 0.9, up);
          const a = noise(x * 0.22 + ph, y * 0.3, z * 0.22),
            m = noise(x * 0.45, y * 0.4 + ph, z * 0.45);
          const zone = 0.3 + 1.1 * sat(0.4 + m * 1.8);
          const k1 = cellAt(C, x * c1 + o1, y * c1 * 0.6, z * c1),
            k2 = cellAt(C, z * c2 + 11, y * c2 + o1, x * c2);
          const bed = y * 0.75 + a * 1.2,
            bf = bed - Math.floor(bed);
          const ledge = (bf < 0.8 ? bf / 0.8 : (1 - bf) / 0.2) * 0.22 * sat(m * 2 + 0.3);
          d += (a * 0.4 - (k1 * 0.24 * zone + k2 * 0.13 * fine * zone + ledge) * calm) * rough;
        }
        d = -smin(-d, -(y + 0.9 - sea), 0.6);
        if (edge < 4) d = Math.max(d, (2 - edge) * h);
        F[b] = d;
      }
    }
  for (const L of LANES)
    for (let n = 0; n + 1 < L.pts.length; n++) {
      const A = L.pts[n],
        B = L.pts[n + 1],
        r = L.r + 2;
      const i0 = Math.max(0, ((Math.min(A[0], B[0]) - r - ox) / h) | 0),
        i1 = Math.min(S - 1, Math.ceil((Math.max(A[0], B[0]) + r - ox) / h));
      const j0 = Math.max(0, ((Math.min(A[2], B[2]) - r - oz) / h) | 0),
        j1 = Math.min(S - 1, Math.ceil((Math.max(A[2], B[2]) + r - oz) / h));
      if (i0 > i1 || j0 > j1) continue;
      const ex = B[0] - A[0],
        ey = B[1] - A[1],
        ez = B[2] - A[2],
        ll = ex * ex + ey * ey + ez * ez;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++)
          for (let k = 0; k < NY; k++) {
            const b = (j * S + i) * NY + k;
            if (F[b] > 2) continue;
            const px = ox + i * h - A[0],
              py = oy + k * h - A[1],
              pz = oz + j * h - A[2],
              t = sat((px * ex + py * ey + pz * ez) / ll);
            const d =
              Math.hypot(px - ex * t, (py - ey * t) * 1.2, pz - ez * t) -
              L.r -
              0.25 -
              0.3 * cellAt(C, (ox + i * h) * c1 * 0.6, (oy + k * h) * c1 * 0.6, (oz + j * h) * c1 * 0.6);
            F[b] = -smin(-F[b], d, 0.8);
          }
    }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = ox + i * h,
        z = oz + j * h;
      let m = 1e9,
        my = 0;
      for (const q of KEEP) {
        const d = (x - q[0]) ** 2 + (z - q[2]) ** 2;
        if (d < m) {
          m = d;
          my = q[1];
        }
      }
      m = Math.sqrt(m);
      if (m > 9) continue;
      for (let k = 0; k < NY; k++) {
        const b = (j * S + i) * NY + k,
          y = oy + k * h;
        if (F[b] > 2) continue;
        F[b] = -smin(-F[b], Math.hypot(m, Math.max(0, my - y) * 1.5) - 5.5, 1);
      }
    }
  prune(F, S, NY, gnd, oy, h);
  const mesh = extract(G, { N, nb: [0, 0, 0, 0], level: 0 });
  light(mesh, f, h, site);
  const samples = sample(
    mesh,
    f,
    site,
    rng,
    cuts.filter((c) => c.t === 'cleft'),
  );
  const stain = paint(mesh.V, mesh.nv, VF, site, f);
  return { V: mesh.V, I: mesh.I, nv: mesh.nv, G: { F, S, NY, h, ox, oy, oz }, samples, stain };
}

function accrete(G, f, gnd, site, rng, grow) {
  const { F, T, S, NY, h, ox, oy, oz } = G,
    SZ = S * NY,
    H = site.top - site.base,
    ph = site.seed * 1.3;
  const stride = Math.max(1, Math.round(0.6 / h)),
    cand = [];
  for (let j = 4; j < S - 4; j += stride)
    for (let i = 4; i < S - 4; i += stride) {
      const c = j * S + i,
        base = c * NY;
      for (let k = Math.max(2, ((gnd[c] + 0.8 - oy) / h) | 0); k < NY - 2; k++) {
        const b = base + k,
          d = F[b];
        if (d > 0 || d < -h * 1.2) continue;
        cand.push(b);
      }
    }
  if (!cand.length) return;
  const face = site.face ?? 0,
    fx = Math.cos(face),
    fz = Math.sin(face);
  const surf = (cand.length * h * h * stride * stride) / 1.6;
  const occ = new Map(),
    key = (x, y, z) => ((Math.floor(x / 2) + 512) * 1024 + Math.floor(y / 2) + 512) * 1024 + Math.floor(z / 2) + 512;
  const free = (x, y, z, r, sp) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = occ.get(key(x + a * 2, y + b * 2, z + c * 2));
          if (!L) continue;
          for (const q of L) if (Math.hypot(q[0] - x, q[1] - y, q[2] - z) < (q[3] + r) * sp) return false;
        }
    return true;
  };
  const put = (x, y, z, r) => {
    const k = key(x, y, z);
    let L = occ.get(k);
    if (!L) occ.set(k, (L = []));
    L.push([x, y, z, r]);
  };
  const pick = () => {
    const b = cand[(rng.next() * cand.length) | 0],
      k = b % NY,
      c = (b - k) / NY,
      i = c % S,
      j = (c - i) / S;
    const x = ox + i * h,
      y = oy + k * h,
      z = oz + j * h,
      e = 0.7;
    let nx = f(x + e, y, z) - f(x - e, y, z),
      ny = f(x, y + e, z) - f(x, y - e, z),
      nz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(nx, ny, nz) || 1;
    return [x, y, z, nx / l, ny / l, nz / l, T[b] || 100];
  };
  const seen = (nx, nz) => 0.45 + 0.55 * sat(0.6 + nx * fx + nz * fz);
  const minR = Math.max(0.4, h * 1.5);
  const gens = [
    [1.5, 0.014, 1.2, 0.3],
    [0.85, 0.05, 0.9, 0.18],
    [0.5, h < 0.4 ? 0.1 : 0.03, 0.7, 0.1],
  ];
  for (const [r0, dens, sp, cem] of gens) {
    const want = Math.round(surf * dens * grow.heads);
    for (let t = 0, got = 0; t < want * 3 && got < want; t++) {
      const [x, y, z, nx, ny, nz, tag] = pick();
      const hf = sat((y - site.base) / H),
        patch = sat(0.4 + noise(x * 0.2 + ph, y * 0.2, z * 0.2) * 2.2);
      if (rng.next() > seen(nx, nz) * (0.15 + 1.3 * patch) * (0.6 + 0.6 * hf) * (ny < -0.4 ? 0.5 : 1)) continue;
      const r = clamp(r0 * Math.exp(rng.gauss() * 0.4), minR, r0 * 1.8);
      if (!free(x, y, z, r, sp)) continue;
      put(x, y, z, r);
      got++;
      const hl = Math.hypot(nx, nz) || 1,
        hx = hl > 0.1 ? nx / hl : 1,
        hz = hl > 0.1 ? nz / hl : 0,
        steep = 1 - Math.abs(ny);
      const inset = r * rng.range(0.25, 0.55);
      stampHead(
        G,
        x - nx * inset,
        y - ny * inset,
        z - nz * inset,
        r,
        r * rng.range(0.4, 0.7),
        r * (1 + steep * rng.range(0.8, 2.0)),
        hx,
        hz,
        1 + steep * 0.15,
        rng.chance(0.8) ? rng.range(0.5, 0.9) : 0,
        cem * r + 0.05,
        clamp(tag + rng.int(-25, 25), 1, 198),
      );
    }
  }
  const nS = Math.round(surf * 0.03 * grow.shelves);
  for (let t = 0, got = 0; t < nS * 6 && got < nS; t++) {
    let [x, y, z, nx, ny, nz, tag] = pick();
    if (Math.abs(ny) > 0.45 || y < site.base + 2.5 || rng.next() > seen(nx, nz)) continue;
    const n = rng.chance(0.4) ? rng.int(2, 3) : 1;
    let r = clamp(1.1 * Math.exp(rng.gauss() * 0.35), Math.max(0.8, h * 2.5), 1.9);
    for (let q = 0; q < n; q++) {
      const hl = Math.hypot(nx, nz) || 1,
        hx = nx / hl,
        hz = nz / hl;
      if (!free(x, y, z, r * 0.8, 0.7)) break;
      put(x, y, z, r * 0.8);
      got++;
      stampBody(
        G,
        body(
          x - hx * r * 0.25,
          y,
          z - hz * r * 0.25,
          r,
          r * rng.range(0.9, 1.3),
          Math.max(0.3, h),
          Math.max(r * rng.range(0.8, 1.2), h * 3),
          {
            yaw: Math.atan2(hz, hx),
            wedge: 0.75,
            k: 0.25,
            bevel: 0.2,
            dome: 0.2,
            tu: rng.range(-0.15, 0.12),
            tone: tag / 198,
            ol: rng.int(0, 15),
          },
        ),
      );
      const sd = rng.sym(r * 1.2);
      x += -hz * sd;
      z += hx * sd;
      y -= r * rng.range(0.9, 1.3);
      r *= 0.8;
      for (let it = 0; it < 4; it++) {
        const d = clamp(f(x, y, z), -1, 1);
        x -= hx * d;
        z -= hz * d;
      }
      if (Math.abs(f(x, y, z)) > 0.6) break;
    }
  }
  const nP = Math.round(surf * 0.015 * grow.pits);
  for (let t = 0, got = 0; t < nP * 3 && got < nP; t++) {
    const [x, y, z, nx, ny, nz] = pick();
    if (ny > 0.6 || rng.next() > seen(nx, nz)) continue;
    const r = clamp(0.6 * Math.exp(rng.gauss() * 0.5), Math.max(0.45, h * 1.6), 1.4),
      hl = Math.hypot(nx, nz) || 1;
    stampHead(G, x + nx * r * 0.1, y, z + nz * r * 0.1, r, r * 0.8, r * 0.8, nx / hl, nz / hl, 1.4, 0, 0.2, 0, true);
    got++;
  }
}

function prune(F, S, NY, gnd, oy, h) {
  const n = F.length,
    mark = new Uint8Array(n),
    stack = new Int32Array(n),
    SZ = S * NY;
  let sp = 0;
  for (let c = 0; c < S * S; c++) {
    const k0 = clamp(Math.ceil((gnd[c] + 0.3 - oy) / h), 0, NY - 1);
    for (let y = 0; y <= k0; y++) {
      const q = c * NY + y;
      if (F[q] < 0) {
        mark[q] = 1;
        stack[sp++] = q;
      }
    }
  }
  while (sp) {
    const q = stack[--sp],
      y = q % NY,
      i = ((q - y) / NY) % S;
    let w;
    if (y > 0 && !mark[(w = q - 1)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
    if (y < NY - 1 && !mark[(w = q + 1)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
    if (i > 0 && !mark[(w = q - NY)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
    if (i < S - 1 && !mark[(w = q + NY)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
    if (q >= SZ && !mark[(w = q - SZ)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
    if (q < n - SZ && !mark[(w = q + SZ)] && F[w] < 0) {
      mark[w] = 1;
      stack[sp++] = w;
    }
  }
  for (let q = 0; q < n; q++) if (F[q] < 0 && !mark[q]) F[q] = 0.1;
}

const SKY = [];
for (let q = 0; q < 7; q++) {
  const a = q * 2.39996,
    el = 0.25 + 1.25 * ((q + 0.5) / 7);
  SKY.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]);
}
const SUN = (() => {
  const l = Math.hypot(0.35, 0.88, -0.32);
  return [0.35 / l, 0.88 / l, -0.32 / l];
})();

function light({ V, nv }, f, h, site, skyTop = Infinity) {
  const r1 = Math.max(0.4, h * 1.3),
    r2 = Math.max(1.1, h * 2.8),
    r4 = 2.6,
    H = Math.max(4, site.top - site.base),
    farK = sstep(26, 38, site.dist ?? 25);
  for (let v = 0; v < nv; v++) {
    const o = v * VF,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2],
      nx = V[o + 3],
      ny = V[o + 4],
      nz = V[o + 5];
    const d1 = f(x + nx * r1, y + ny * r1, z + nz * r1),
      d2 = f(x + nx * r2, y + ny * r2, z + nz * r2),
      d4 = f(x + nx * r4, y + ny * r4, z + nz * r4);
    const occ = sat((r1 - d1) / r1) * 0.4 + sat((r2 - d2) / r2) * 0.6,
      wide = sat((r4 - d4) / r4);
    let vis = 0,
      ws = 0;
    const sx = x + nx * h,
      sy = y + ny * h,
      sz = z + nz * h;
    for (let q = 0; q < 7; q++) {
      const D = SKY[q],
        dx = D[0],
        dy = D[1],
        dz = D[2],
        w = dx * nx + dy * ny + dz * nz + 0.15;
      if (w <= 0.05) continue;
      let t = 0.6,
        m = 1;
      for (let s = 0; s < 6; s++) {
        const yy = sy + dy * t;
        if (yy > skyTop) break;
        const d = f(sx + dx * t, yy, sz + dz * t);
        m = Math.min(m, (d * 2.5) / t + 0.1);
        if (m <= 0) {
          m = 0;
          break;
        }
        t += clamp(d, 0.6, 2.5);
        if (t > 10) break;
      }
      vis += Math.min(1, m) * w;
      ws += w;
    }
    let sv = 1;
    {
      let t = 0.8;
      for (let s = 0; s < 6; s++) {
        const yy = sy + SUN[1] * t,
          d = yy > skyTop ? 4 : f(sx + SUN[0] * t, yy, sz + SUN[2] * t);
        sv = Math.min(sv, (d * 2) / t + 0.15);
        if (sv <= 0) {
          sv = 0;
          break;
        }
        t += clamp(d, 0.8, 3);
        if (t > 12) break;
      }
      sv = sat(sv);
    }
    const open = ws > 0 ? vis / ws : 0,
      hemi = sat(0.5 + 0.5 * ny),
      hf = sat((y - site.base) / H);
    const ao = sat(1 - occ * 0.75 - wide * 0.2) * (0.66 + 0.34 * sat(open + (1 - hemi) * 0.55));
    V[o + 6] = sat(ao * (0.9 + 0.12 * sv) * (0.95 + 0.1 * hf) * (1 - 0.08 * farK + 0.2 * farK * hemi) + 0.03);
    V[o + 7] = sat(open * (0.4 + 0.6 * hemi) * (0.85 + 0.25 * sv));
    V[o + 8] = sat(occ * 1.35 + wide * 0.2);
    const r3 = 1.3;
    V[o + 12] = clamp(
      ((f(x - nx * r3, y - ny * r3, z - nz * r3) + f(x + nx * r3, y + ny * r3, z + nz * r3)) / r3) * 1.6,
      -1,
      1,
    );
    V[o + 10] = sat(sstep(0.6, 0.9, ny) * sstep(0.3, 0.65, occ) * 0.4);
    V[o + 11] = y - groundAt(x, z);
  }
}

export const SW = 10;
function sample({ V, I }, f, site, rng, clefts = []) {
  const per = site.per || 0.3;
  let acc = rng.next() * per,
    out = new Float32Array(10240),
    n = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      d = I[t + 2] * VF;
    const ux = V[b] - V[a],
      uy = V[b + 1] - V[a + 1],
      uz = V[b + 2] - V[a + 2],
      vx = V[d] - V[a],
      vy = V[d + 1] - V[a + 1],
      vz = V[d + 2] - V[a + 2];
    acc += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    while (acc >= per) {
      acc -= per;
      let r1 = rng.next(),
        r2 = rng.next();
      if (r1 + r2 > 1) {
        r1 = 1 - r1;
        r2 = 1 - r2;
      }
      const r0 = 1 - r1 - r2;
      const x = V[a] * r0 + V[b] * r1 + V[d] * r2,
        y = V[a + 1] * r0 + V[b + 1] * r1 + V[d + 1] * r2,
        z = V[a + 2] * r0 + V[b + 2] * r1 + V[d + 2] * r2;
      let nx = V[a + 3] * r0 + V[b + 3] * r1 + V[d + 3] * r2,
        ny = V[a + 4] * r0 + V[b + 4] * r1 + V[d + 4] * r2,
        nz = V[a + 5] * r0 + V[b + 5] * r1 + V[d + 5] * r2;
      const e = 0.6,
        cx = x + nx * 0.3,
        cy = y + ny * 0.3,
        cz = z + nz * 0.3;
      const bx = f(cx + e, cy, cz) - f(cx - e, cy, cz),
        by = f(cx, cy + e, cz) - f(cx, cy - e, cz),
        bz = f(cx, cy, cz + e) - f(cx, cy, cz - e),
        bl = Math.hypot(bx, by, bz);
      if (bl > 0.05 && (bx * nx + by * ny + bz * nz) / bl > 0.2) {
        nx = nx * 0.3 + (bx / bl) * 0.7;
        ny = ny * 0.3 + (by / bl) * 0.7;
        nz = nz * 0.3 + (bz / bl) * 0.7;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      let deep = 0;
      for (let c = 0; c < clefts.length; c++) deep = Math.max(deep, inCleft(clefts[c], x, y, z));
      if (deep > 0 && rng.next() < deep * 0.8) continue;
      if (n + 10 > out.length) {
        const o2 = new Float32Array(out.length * 2);
        o2.set(out);
        out = o2;
      }
      const g12 = V[a + 12] * r0 + V[b + 12] * r1 + V[d + 12] * r2;
      out[n] = x;
      out[n + 1] = y;
      out[n + 2] = z;
      out[n + 3] = nx / l;
      out[n + 4] = ny / l;
      out[n + 5] = nz / l;
      out[n + 6] = V[a + 6] * r0 + V[b + 6] * r1 + V[d + 6] * r2;
      out[n + 7] = V[a + 7] * r0 + V[b + 7] * r1 + V[d + 7] * r2;
      out[n + 8] = V[a + 8] * r0 + V[b + 8] * r1 + V[d + 8] * r2;
      out[n + 9] = deep > 0 ? Math.min(g12, -0.6) : g12;
      n += 10;
    }
  }
  return out.slice(0, n);
}
