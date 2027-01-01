import * as L from '../../../scene/layout.js';
import { makeRng } from '../../../engine/rng.js';
import { REGION, GSTEP, GNX, GNZ, clamp, mix, sstep, glook, blur } from './common.js';
import { MASS } from './skeleton.js';

const gx = (i) => REGION.minX + i * GSTEP,
  gz = (j) => REGION.minZ + j * GSTEP;
const gi = (v, m, n) => clamp(Math.round((v - m) / GSTEP), 0, n - 1);
const at = (x, z) => gi(z, REGION.minZ, GNZ) * GNX + gi(x, REGION.minX, GNX);

export function skyRoof(ceil, macro, seatGap) {
  const N = GNX * GNZ,
    roof = new Float32Array(N).fill(40);
  const draw = (c, m, half, drop) => {
    const dx = m[0] - c[0],
      dz = m[2] - c[2],
      D = Math.hypot(dx, dz),
      ux = dx / D,
      uz = dz / D,
      s = (m[1] - drop - c[1]) / D;
    for (let a = 1; a < D + 28; a += 0.4) {
      const w = half * Math.min(a / D, 1.3) + 0.2,
        y = Math.max(c[1] - 0.8, c[1] + s * a) + Math.max(0, a - D - 8) * 0.5;
      const px = c[0] + ux * a,
        pz = c[2] + uz * a;
      for (let o = -w - 1.5; o <= w + 1.5; o += 0.35) {
        const x = px - uz * o,
          z = pz + ux * o;
        if (x < REGION.minX || x > REGION.maxX || z < REGION.minZ || z > REGION.maxZ) continue;
        const k = at(x, z),
          v = y + Math.max(0, Math.abs(o) - w) * 1.3;
        if (v < roof[k]) roof[k] = v;
      }
    }
  };
  for (let t = 0.15; t < L.DURATION; t += 0.5) {
    const c = L.cameraAt(t).position,
      f = L.mantaAt(((t - 2.4 + L.DURATION) % L.DURATION) / L.DURATION).position;
    draw(c, L.mantaAt(t / L.DURATION).position, 2.1, 0.8);
    draw(c, [f[0], f[1] - 0.7, f[2]], 1.4, 0.4);
  }
  for (let k = 0; k < N; k++) {
    if (roof[k] >= 40 || seatGap(gx(k % GNX), gz((k / GNX) | 0)) < 2.5) continue;
    ceil[k] = Math.min(ceil[k], Math.max(roof[k], macro[k] + 0.45));
  }
}

const HOLDS = (L.STAGING?.events || [])
  .filter((e) => e.kind === 'sand')
  .map((e) => [e.position[0], e.position[2], e.radius || 1.2]);
const HOLD = Float64Array.from(HOLDS.flatMap(([hx, hz, r]) => [hx, hz, r, (r + 1.2) * (r + 1.2) * 1.0001 + 1e-6]));
export function heldSand(x, z) {
  let m = 0;
  for (let q = 0; q < HOLD.length; q += 4) {
    const dx = x - HOLD[q],
      dz = z - HOLD[q + 1];
    if (dx * dx + dz * dz > HOLD[q + 3]) continue;
    const r = HOLD[q + 2];
    m = Math.max(m, 1 - sstep(r, r + 1.2, Math.hypot(dx, dz)));
  }
  return m;
}

const ringOf = (st) => {
  const o = [];
  for (let a = 0; a < 6.2; a += st) o.push(Math.cos(a), Math.sin(a));
  return Float64Array.from(o);
};
const RING8 = ringOf(0.8),
  RING6 = ringOf(1.05);

export function ancientMasses(W) {
  const { seed, site, envS, put, lineage, spurAt, allowed } = W;
  const { macro, sand, rise, dist, ceil, seatGap, knoll } = site;
  const rng = makeRng(seed * 3571 + 91),
    R = rng.range,
    U = rng.next;
  const surf = new Float32Array(macro.length);
  for (let k = 0; k < macro.length; k++) surf[k] = Math.max(macro[k], sand[k]);
  const near = blur(surf, GNX, GNZ, 2, 1),
    wide = blur(surf, GNX, GNZ, 8, 2),
    cand = [];
  for (let j = 4; j < GNZ - 4; j += 2)
    for (let i = 4; i < GNX - 4; i += 2) {
      const k = j * GNX + i,
        p = near[k] - wide[k];
      if (p > 0.3 && rise[k] > 1.5 && dist[k] < 40 && knoll[k] < 0.1) cand.push([p + U() * 0.4, k]);
    }
  cand.sort((a, b) => b[0] - a[0]);
  const made = [];
  for (const [p, k] of cand) {
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0);
    if (seatGap(x, z) < 3) continue;
    let r = Math.min(clamp(1.2 + p * 0.5 + rise[k] * 0.1, 1.2, 2.5) * R(0.85, 1.15), 0.8 + rise[k] * 0.4);
    if (made.some((m) => Math.hypot(m.x - x, m.z - z) < (m.r + Math.min(r, 0.79)) * 2.6)) continue;
    const lowAt = (q) => {
      let m = 99;
      for (let a = 0; a < RING8.length; a += 2) m = Math.min(m, glook(surf, x + RING8[a] * q, z + RING8[a + 1] * q));
      return m;
    };
    let low = lowAt(r * 1.3);
    while (r > 1.0 && surf[k] - low > 1.3 + r * 0.3) {
      r -= 0.2;
      low = lowAt(r * 1.3);
    }
    if (surf[k] - low > 2.2) continue;
    if (made.some((m) => Math.hypot(m.x - x, m.z - z) < (m.r + r) * 2.6)) continue;
    if (U() < 0.25) continue;
    const topY = Math.min(envS[k] + R(0.2, 0.55), ceil[k] - 0.2);
    const H = Math.min(1.4, r * R(0.4, 0.6)),
      yaw = R(0, 3.14);
    if (!allowed(x, topY, z, r)) continue;
    const Ln = lineage(spurAt(x, z), 0.1);
    Ln.vig = R(0.8, 1.3);
    const el = R(1.15, 1.45),
      D = clamp(topY - H - low + 0.8, 1.2, 2.6);
    const o = {
      ol: U() < 0.5 ? 12 + ((U() * 6) | 0) : (U() * 12) | 0,
      dome: R(0.3, 0.6),
      bevel: R(0.25, 0.4),
      taper: R(0.0, 0.2),
      tu: R(-0.12, 0.12),
      tv: R(-0.1, 0.1),
      relief: 0.14,
      cement: 0.45,
      tag: Ln.tag,
      stage: 0,
    };
    put(MASS, x, topY - H, z, r * el, r, yaw, H, D, o);
    Ln.members.push({ x, y: topY, z, r, nx: 0, ny: 1, nz: 0 });
    const sd = U() < 0.5 ? 1 : -1,
      a = yaw + (sd > 0 ? 0 : Math.PI) + R(-0.6, 0.6),
      r2 = r * R(0.55, 0.75);
    const x2 = x + Math.cos(a) * r * el * 0.9,
      z2 = z + Math.sin(a) * r * el * 0.9,
      y2 = Math.min(topY - r * R(0.25, 0.5), glook(macro, x2, z2) + 0.5);
    if (allowed(x2, y2, z2, r2) && glook(rise, x2, z2) > 0.8) {
      put(MASS, x2, y2 - H * 0.7, z2, r2 * 1.2, r2, a, H * 0.7, Math.min(D, 2), { ...o, ol: (U() * 12) | 0 });
      Ln.members.push({ x: x2, y: y2, z: z2, r: r2, nx: Math.cos(a) * 0.4, ny: 0.9, nz: Math.sin(a) * 0.4 });
    }
    made.push({ x, z, r, Ln });
  }
  return made;
}

export function sills(seed, top, sand, dist, seatGap) {
  const rng = makeRng(seed * 911 + 5),
    R = rng.range,
    U = rng.next,
    out = [],
    ends = [];
  const rock = (x, z) => glook(top, x, z) - glook(sand, x, z);
  for (let t = 0; t < 9000 && ends.length < 40; t++) {
    const k = (U() * GNX * GNZ) | 0;
    if (dist[k] > 30) continue;
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0),
      r0 = top[k] - sand[k];
    if (r0 < 0.9 || r0 > 2.5) continue;
    const a = R(0, 6.283),
      ux = Math.cos(a),
      uz = Math.sin(a);
    if (rock(x + ux * 2.2, z + uz * 2.2) > 0.1) continue;
    let hit = 0;
    for (let d = 3; d < 7.5; d += 0.4)
      if (rock(x + ux * d, z + uz * d) > 1.0) {
        hit = d;
        break;
      }
    if (
      !hit ||
      heldSand(x + (ux * hit) / 2, z + (uz * hit) / 2) > 0 ||
      ends.some((e) => Math.hypot(e[0] - x, e[1] - z) < 7)
    )
      continue;
    if (Math.abs(x + (ux * hit) / 2 - 0.5) < 6.5 && z + (uz * hit) / 2 > -13 && z + (uz * hit) / 2 < 14) continue;
    ends.push([x + (ux * hit) / 2, z + (uz * hit) / 2]);
    const bend = R(-1.2, 1.2),
      w = R(0.9, 1.7),
      full = U() < 0.6;
    for (let d = 0.6; d < hit * (full ? 1 : 0.55);) {
      const f = d / hit,
        o = Math.sin(f * 3.14) * bend + R(-0.25, 0.25),
        r = w * R(0.7, 1.15) * (1.1 - 0.4 * Math.sin(f * 3.14));
      const px = x + ux * d - uz * o,
        pz = z + uz * d + ux * o;
      if (seatGap(px, pz) > 2 && heldSand(px, pz) === 0 && dist[at(px, pz)] > 4.5)
        out.push([px, pz, r, clamp(r * R(0.45, 0.8) * (1.15 - 0.5 * Math.sin(f * 3.14)), 0.5, 1.1), a + R(-0.5, 0.5)]);
      d += r * R(0.9, 1.4);
    }
  }
  return out;
}

export function spills(seed, top, sand, dist, seatGap, add) {
  const rng = makeRng(seed * 1237 + 77),
    R = rng.range,
    U = rng.next,
    used = [];
  const topS = new Float32Array(top.length);
  for (let k = 0; k < top.length; k++) topS[k] = Math.max(top[k], sand[k]);
  const hi = blur(topS, GNX, GNZ, 4, 1);
  for (let t = 0; t < 12000 && used.length < 55; t++) {
    const k = (U() * GNX * GNZ) | 0;
    if (dist[k] > 20 || top[k] - sand[k] > 0.2) continue;
    let x = gx(k % GNX),
      z = gz((k / GNX) | 0);
    let dx = glook(hi, x - 1.5, z) - glook(hi, x + 1.5, z),
      dz = glook(hi, x, z - 1.5) - glook(hi, x, z + 1.5);
    const g = Math.hypot(dx, dz);
    if (g < 0.5) continue;
    dx /= g;
    dz /= g;
    if (
      glook(top, x - dx * 1.5, z - dz * 1.5) - sand[k] < 0.8 ||
      used.some((u) => Math.hypot(u[0] - x, u[1] - z) < 3.5)
    )
      continue;
    used.push([x, z]);
    const len = R(2.5, 5.5),
      w = R(0.7, 1.5),
      n = (len * w * 4) | 0;
    if (U() < 0.5) add(x, z, R(0.45, 0.7), 1);
    for (let i = 0; i < n; i++) {
      const f = U() ** 1.4,
        o = (R(-1, 1) + R(-1, 1)) * w * (0.6 + f * 0.8);
      const px = x + dx * f * len - dz * o,
        pz = z + dz * f * len + dx * o;
      if (seatGap(px, pz) < 1 || heldSand(px, pz) > 0.5) continue;
      add(px, pz, Math.max(dist[k] > 12 ? 0.19 : 0.13, mix(0.36, 0.14, f) * R(0.7, 1.3)), 1 - f);
    }
  }
}

export function paveTables(W) {
  const { seed, site, envS, face, grooveS, put, spurAt, allowed } = W;
  const { sand, rise, dist, ceil, seatGap, knoll } = site;
  const rng = makeRng(seed * 6151 + 313),
    R = rng.range,
    U = rng.next;
  const sites = [];
  for (let k = 0; k < GNX * GNZ; k++)
    if (rise[k] > 0.35 && knoll[k] < 0.3 && envS[k] > sand[k] + 0.25 && U() < 0.5) sites.push([U(), k]);
  sites.sort((a, b) => a[0] - b[0]);
  const C = 4,
    made = [],
    BW = 64,
    BO = 32,
    head = new Int32Array(BW * BW).fill(-1);
  const MX = new Float64Array(sites.length * 2),
    MZ = new Float64Array(sites.length * 2),
    MR = new Float64Array(sites.length * 2),
    next = new Int32Array(sites.length * 2);
  const cellOf = (x, z) => (Math.floor(z / C) + BO) * BW + Math.floor(x / C) + BO;
  const crowded = (x, z, r) => {
    const c0 = cellOf(x, z);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        for (let m = head[c0 + j * BW + i]; m >= 0; m = next[m]) {
          const dx = MX[m] - x,
            dz = MZ[m] - z,
            lim = (MR[m] + r) * 0.62,
            d2 = dx * dx + dz * dz,
            l2 = lim * lim;
          if (d2 > l2 * 1.000001) continue;
          if (d2 < l2 * 0.999999 || Math.hypot(dx, dz) < lim) return true;
        }
    return false;
  };
  const ns = sites.length,
    GA = new Float64Array(ns).fill(NaN),
    GB = new Float64Array(ns),
    GG = new Float64Array(ns);
  for (let pass = 0; pass < 2; pass++)
    for (let si = 0; si < ns; si++) {
      const k = sites[si][1];
      const x = gx(k % GNX),
        z = gz((k / GNX) | 0),
        far = sstep(15, 30, dist[k]);
      let r = pass ? R(0.8, 1.2) + far * 0.4 : 1.3 + 1.6 * U() ** 1.6;
      if (!pass && grooveS[k] > 0.6) continue;
      if (grooveS[k] > 0.6) r *= 0.8;
      r = Math.min(r, 0.9 + rise[k] * 0.6);
      if (crowded(x, z, r) || seatGap(x, z) < r * 0.8 + 0.6) continue;
      if (GA[si] !== GA[si]) {
        GA[si] = (glook(face, x + 1.4, z) - glook(face, x - 1.4, z)) / 2.8;
        GB[si] = (glook(face, x, z + 1.4) - glook(face, x, z - 1.4)) / 2.8;
        GG[si] = Math.hypot(GA[si], GB[si]);
      }
      const a = GA[si],
        b = GB[si],
        g = GG[si];
      if (!pass && g > 0.9) continue;
      const y = Math.min(envS[k] - 0.1 + R(-0.15, 0.25) - (pass ? 0.1 : 0), ceil[k] - 0.2);
      if (y < sand[k] + 0.2 || !allowed(x, y, z, r * 0.5)) continue;
      const yaw = g > 0.08 ? Math.atan2(-b, -a) : R(0, 6.28);
      let low = y;
      for (let q = 0; q < RING6.length; q += 2)
        low = Math.min(low, glook(envS, x + RING6[q] * r, z + RING6[q + 1] * r));
      const H = r * R(0.22, 0.36),
        D = clamp(y - H - low + 0.7, 0.9, 2.4),
        s = spurAt(x, z);
      put(MASS, x, y - H, z, r * R(0.9, 1.1), r * R(1.0, 1.35), yaw + R(-0.3, 0.3), H, D, {
        ol: (U() * 12) | 0,
        dome: R(0.35, 0.65),
        bevel: R(0.3, 0.45),
        taper: R(-0.2, 0.0),
        tu: -clamp(g, 0, 1.1) * 0.75,
        tv: R(-0.06, 0.06),
        lean: clamp(g, 0, 1) * 0.3,
        relief: Math.min(0.16, r * 0.07),
        cement: 0.5,
        tag: (s.tone + R(0, 0.25)) % 1,
        stage: 0,
      });
      const m = made.length,
        key = cellOf(x, z);
      MX[m] = x;
      MZ[m] = z;
      MR[m] = r;
      next[m] = head[key];
      head[key] = m;
      made.push([x, y, z, r]);
    }
  return made;
}

export const gapOf = (a, b) => sstep(0.2, 0.36, a * 1.0 + 0.3 * b);

let faces = [];

export function rockFaces(W) {
  const { seed, site, envS, face, put, spurAt, allowed } = W;
  faces = [];
  const { sand, rise, dist, ceil, seatGap, knoll } = site;
  const rng = makeRng(seed * 271 + 808),
    R = rng.range,
    U = rng.next,
    made = [];
  for (let t = 0; t < 20000 && made.length < 34; t++) {
    const k = (U() * GNX * GNZ) | 0;
    if (dist[k] > 26 || rise[k] < 1.5 || knoll[k] > 0.1) continue;
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0);
    const a = (glook(face, x + 1.5, z) - glook(face, x - 1.5, z)) / 3,
      b = (glook(face, x, z + 1.5) - glook(face, x, z - 1.5)) / 3,
      g = Math.hypot(a, b);
    if (g < 0.6 || seatGap(x, z) < 3.5 || made.some((m) => Math.hypot(m[0] - x, m[1] - z) < 6)) continue;
    const ox = -a / g,
      oz = -b / g;
    const crest = Math.min(glook(envS, x - ox * 1.8, z - oz * 1.8) + 0.1, ceil[k] - 0.25),
      foot = Math.max(sand[k], glook(envS, x + ox * 2.4, z + oz * 2.4));
    const span = Math.min(crest - foot, R(2, 3.6));
    if (span < 1.7) continue;
    const ru = R(1.2, 1.6),
      rv = R(1.5, 2.8),
      cx = x - ox * (ru - 0.35),
      cz = z - oz * (ru - 0.35);
    if (!allowed(cx, crest, cz, rv * 0.6)) continue;
    const tag = (spurAt(x, z).tone + 0.1) % 1,
      yaw = Math.atan2(oz, ox) + R(-0.25, 0.25),
      cut = R(-0.8, 0.8);
    put(MASS, cx, crest - 0.5, cz, ru, rv, yaw, 0.5, span + 0.2, {
      ol: 12 + ((U() * 6) | 0),
      dome: 0.3,
      bevel: 0.22,
      taper: R(0.15, 0.35),
      lean: 0.25,
      tu: 0.08,
      tv: R(-0.15, 0.15),
      relief: 0.14,
      cement: 0.4,
      tag,
      stage: 0,
      ca: Math.cos(cut) * 0.8,
      cb: Math.sin(cut) * 0.8,
      cc: R(0.6, 0.8),
    });
    made.push([x, z]);
    faces.push([x, crest - span * 0.8, z, ox, oz, Math.min(1.5, rv * 0.6)]);
  }
  return made.length;
}
export function takeFaces() {
  const f = faces;
  faces = [];
  return f;
}
