import * as L from '../../../scene/layout.js';
import { baseSandGrid } from '../lib/sandfield.js';
import { buildClearance } from '../lib/clearance.js';
import { REGION, GSTEP, GNX, GNZ, clamp, mix, sstep, glook, blur } from './common.js';

export const gx = (i) => REGION.minX + i * GSTEP,
  gz = (j) => REGION.minZ + j * GSTEP;
export const gidx = (x, z) =>
  clamp(Math.round((z - REGION.minZ) / GSTEP), 0, GNZ - 1) * GNX +
  clamp(Math.round((x - REGION.minX) / GSTEP), 0, GNX - 1);

const GXS = Float64Array.from({ length: GNX }, (_, i) => gx(i)),
  GZS = Float64Array.from({ length: GNZ }, (_, j) => gz(j));
export function gridNoise(noise, s, y, off = 0) {
  if (noise.grid)
    return noise.grid.noise3(
      off ? GXS.map((x) => x * s + off) : GXS.map((x) => x * s),
      y,
      GZS.map((z) => z * s),
    );
  const out = new Float64Array(GNX * GNZ);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) out[j * GNX + i] = noise.noise3(off ? GXS[i] * s + off : GXS[i] * s, y, GZS[j] * s);
  return out;
}

export function slopeOf(A, x, z, e) {
  return [(glook(A, x + e, z) - glook(A, x - e, z)) / (2 * e), (glook(A, x, z + e) - glook(A, x, z - e)) / (2 * e)];
}

export function surveySite(rng, noise) {
  const N = GNX * GNZ;
  const macro = new Float32Array(N),
    sand = baseSandGrid(GXS, GZS),
    rise = new Float32Array(N);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i;
      macro[k] = L.macroHeight(GXS[i], GZS[j]);
      rise[k] = macro[k] - sand[k];
    }
  const broad = blur(macro, GNX, GNZ, 2, 2),
    wide = blur(macro, GNX, GNZ, 4, 2);
  const track = [];
  for (let i = 0; i < 18; i++) track.push(L.cameraAt((i * L.DURATION) / 18));
  const dist = new Float32Array(N),
    tx = [],
    tz = [];
  for (let t = 0; t < track.length; t += 2) {
    tx.push(track[t].position[0]);
    tz.push(track[t].position[2]);
  }
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      let m = 1e9;
      const x = gx(i),
        z = gz(j);
      for (let t = 0; t < tx.length; t++) {
        const d = (x - tx[t]) * (x - tx[t]) + (z - tz[t]) * (z - tz[t]);
        if (d < m) m = d;
      }
      dist[j * GNX + i] = Math.sqrt(m);
    }
  const VW = new Float64Array(track.length * 5);
  track.forEach(({ position: p, target: t }, n) => {
    const fx = t[0] - p[0],
      fz = t[2] - p[2];
    VW.set([p[0], p[2], fx, fz, Math.hypot(fx, fz)], n * 5);
  });
  const inView = (x, z, m) => {
    for (let q = 0; q < VW.length; q += 5) {
      const fx = VW[q + 2],
        fz = VW[q + 3],
        l = VW[q + 4],
        dx = x - VW[q],
        dz = z - VW[q + 1];
      const along = (dx * fx + dz * fz) / l;
      if (!(along > -m)) continue;
      const across = Math.abs(dx * fz - dz * fx) / l;
      if (across < Math.max(0, along) * 1.2 + m) return true;
    }
    return false;
  };
  const C = buildClearance(L);
  const ceil = new Float32Array(N).fill(40),
    room = new Float32Array(N).fill(6);
  let bx0 = 1e9,
    bx1 = -1e9,
    bz0 = 1e9,
    bz1 = -1e9;
  for (const p of C.manta.concat(C.cam)) {
    bx0 = Math.min(bx0, p[0] - 6);
    bx1 = Math.max(bx1, p[0] + 6);
    bz0 = Math.min(bz0, p[2] - 6);
    bz1 = Math.max(bz1, p[2] + 6);
  }
  const span = C.halfSpan,
    marg = C.mantaMargin,
    heave = C.mantaHeave,
    cap = span + marg + 3,
    capD = cap - span;
  const M = C.manta,
    K = C.cam,
    mh = new Float64Array(M.length),
    my = new Float64Array(M.length),
    kh = new Float64Array(K.length),
    ky = new Float64Array(K.length);
  const BC = 4,
    bins = new Map(),
    bkey = (i, j) => (i + 512) * 1024 + j + 512;
  for (const p of M)
    for (let i = Math.floor((p[0] - cap) / BC); i <= Math.floor((p[0] + cap) / BC); i++)
      for (let j = Math.floor((p[2] - cap) / BC); j <= Math.floor((p[2] + cap) / BC); j++) {
        const kk = bkey(i, j);
        let l = bins.get(kk);
        if (!l) bins.set(kk, (l = []));
        l.push(p);
      }
  let nm = 0,
    nk = 0,
    binned = false;
  const column = (x, z) => {
    const l = bins.get(bkey(Math.floor(x / BC), Math.floor(z / BC)));
    binned = !!l;
    nm = 0;
    nk = 0;
    if (l)
      for (const p of l) {
        const dx = x - p[0],
          dz = z - p[2],
          h = Math.sqrt(dx * dx + dz * dz) - span;
        if (h < capD) {
          mh[nm] = h;
          my[nm++] = p[1];
        }
      }
    for (const p of K) {
      const d = (x - p[0]) ** 2 + (z - p[2]) ** 2;
      if (d < 64) {
        kh[nk] = d;
        ky[nk++] = p[1];
      }
    }
  };
  const mantaGap = (y) => {
    if (!binned) return cap - span - marg;
    let best = capD;
    for (let q = 0; q < nm; q++) {
      const v = Math.abs(y - my[q]) - heave;
      if (v >= best) continue;
      const h = mh[q];
      if (h >= best) continue;
      const d = h <= 0 && v <= 0 ? Math.max(h, v) : h <= 0 ? v : v <= 0 ? h : Math.hypot(h, v);
      if (d < best) best = d;
    }
    return best - marg;
  };
  const camGap = (y) => {
    let best = 64;
    for (let q = 0; q < nk; q++) {
      const d = kh[q] + (y - ky[q]) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best) - C.camR;
  };
  const gap = (y) => Math.min(mantaGap(y), camGap(y));
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i,
        x = gx(i),
        z = gz(j);
      if (x < bx0 - 1.6 || x > bx1 + 1.6 || z < bz0 - 1.6 || z > bz1 + 1.6) continue;
      column(x, z);
      const h = macro[k],
        g0 = gap(h);
      room[k] = g0;
      if (g0 > 5) continue;
      let y = g0 > 2.6 ? h - 0.2 : h - 2.5,
        hit = 40;
      while (y < h + 6) {
        const g = gap(y) - 0.18;
        if (g < 0.015) {
          hit = y;
          break;
        }
        y += Math.max(0.04, g * 0.85);
      }
      if (hit < h - 0.03 && C.closePass(x, z) && C.camClearance(x, h, z) > 0.3) hit = Math.max(hit, h - 0.03);
      ceil[k] = hit;
    }
  const raw = ceil.slice();
  for (let j = 1; j < GNZ - 1; j++)
    for (let i = 1; i < GNX - 1; i++) {
      const k = j * GNX + i;
      let m = raw[k];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) m = Math.min(m, raw[k + a + b * GNX]);
      ceil[k] = m;
    }
  const anchors = L.ANEMONE_ANCHORS.map((a) => {
    const h = L.macroHeight(a.x, a.z),
      e = 0.6;
    let sx = (L.macroHeight(a.x + e, a.z) - L.macroHeight(a.x - e, a.z)) / (2 * e),
      sz = (L.macroHeight(a.x, a.z + e) - L.macroHeight(a.x, a.z - e)) / (2 * e);
    const carpet = a.species === 'stichodactyla',
      sl = Math.hypot(sx, sz) || 1e-3,
      lim = carpet ? 0.4 : 0.18,
      f = Math.min(1, lim / sl);
    return {
      x: a.x,
      z: a.z,
      h,
      size: a.size,
      r: carpet ? 0.45 : a.species === 'entacmaea' ? 0.22 : 0.26,
      sx: sx * f,
      sz: sz * f,
      ux: sx / sl,
      uz: sz / sl,
      ph: rng.range(0, 6.28),
    };
  });
  let sx0 = 1e9,
    sx1 = -1e9,
    sz0 = 1e9,
    sz1 = -1e9;
  for (const a of anchors) {
    sx0 = Math.min(sx0, a.x - 8.01);
    sx1 = Math.max(sx1, a.x + 8.01);
    sz0 = Math.min(sz0, a.z - 8.01);
    sz1 = Math.max(sz1, a.z + 8.01);
  }
  const seatGap = (x, z) => {
    let m = 99;
    if (x < sx0 || x > sx1 || z < sz0 || z > sz1) return m;
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i],
        dx = x - a.x,
        dz = z - a.z;
      if (dx > 8 || dx < -8 || dz > 8 || dz < -8) continue;
      const g = Math.sqrt(dx * dx + dz * dz) - a.r;
      if (g < m) m = g;
    }
    return m;
  };
  const knoll = new Float32Array(N);
  for (const b of L.BOMMIES || [])
    if (b.rx < 3.5)
      for (let j = 0; j < GNZ; j++)
        if (Math.abs(gz(j) - b.z) < b.rz * 1.5)
          for (let i = 0; i < GNX; i++) {
            const e = Math.hypot((gx(i) - b.x) / b.rx, (gz(j) - b.z) / b.rz);
            if (e < 1.5) knoll[j * GNX + i] = Math.max(knoll[j * GNX + i], 1 - sstep(1.05, 1.5, e));
          }
  const spurs = traceSpurs(rng, noise, { rise, wide, knoll });
  return { macro, sand, rise, broad, dist, track, inView, ceil, room, anchors, seatGap, knoll, spurs };
}

function traceSpurs(rng, noise, { rise, wide, knoll }) {
  const spurs = [],
    taken = [];
  const free = (x, z, d) => {
    for (const t of taken) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < (d + t[2]) ** 2) return false;
    return true;
  };
  const inside = (x, z) => x > REGION.minX - 2 && x < REGION.maxX + 2 && z > REGION.minZ - 2 && z < REGION.maxZ + 2;
  const seeds = [];
  for (let z = REGION.minZ + 1; z < REGION.maxZ - 1; z += 1.4)
    for (let x = REGION.minX + 1; x < REGION.maxX - 1; x += 1.4)
      seeds.push([x + rng.range(-0.7, 0.7), z + rng.range(-0.7, 0.7), rng.next()]);
  seeds.sort((p, q) => p[2] - q[2]);
  const walk = (x, z, dx, dz, len, sign) => {
    const pts = [];
    for (let s = 0; s < len; s += 0.8) {
      const [a, b] = slopeOf(wide, x, z, 1.6),
        g = Math.hypot(a, b);
      const bend = noise.noise3(x * 0.12, 3.7, z * 0.12) * 0.3,
        cb = Math.cos(bend),
        sb = Math.sin(bend);
      let nx = dx * cb - dz * sb,
        nz = dx * sb + dz * cb;
      if (g > 0.15) {
        const w = Math.min(0.45, g);
        nx = mix(nx, (sign * a) / g, w);
        nz = mix(nz, (sign * b) / g, w);
      }
      const l = Math.hypot(nx, nz) || 1;
      dx = nx / l;
      dz = nz / l;
      x += dx * 0.8;
      z += dz * 0.8;
      if (!inside(x, z) || glook(rise, x, z) < 0.3 || glook(knoll, x, z) > 0.2) break;
      pts.push([x, z]);
    }
    return pts;
  };
  for (let pass = 0; pass < 2; pass++)
    for (const [x, z, q] of seeds) {
      const r = glook(rise, x, z);
      if (r < 1.1 || glook(knoll, x, z) > 0) continue;
      const [a, b] = slopeOf(wide, x, z, 1.6),
        g = Math.hypot(a, b);
      if (pass === 0 ? g < 0.4 : g >= 0.4) continue;
      const half = q < 0.08 ? rng.range(2.6, 3.8) : 1.0 * Math.pow(2.4, Math.pow(rng.next(), 1.6));
      if (!free(x, z, half)) continue;
      let dx, dz;
      if (pass === 0) {
        dx = -a / g;
        dz = -b / g;
      } else {
        const t = 0.6 + noise.noise3(x * 0.05, 9.1, z * 0.05) * 3 + rng.range(-0.7, 0.7);
        dx = Math.cos(t);
        dz = Math.sin(t);
      }
      const down = walk(x, z, dx, dz, rng.range(2, 4) * half, -1),
        up = walk(x, z, -dx, -dz, rng.range(1.2, 2.8) * half, 1).reverse();
      let spine = [...up, [x, z], ...down];
      const mid = up.length;
      let lo = mid,
        hi = mid;
      while (lo > 0 && free(spine[lo - 1][0], spine[lo - 1][1], half * 0.5)) lo--;
      while (hi < spine.length - 1 && free(spine[hi + 1][0], spine[hi + 1][1], half * 0.5)) hi++;
      spine = spine.slice(lo, hi + 1);
      if (spine.length < 3) continue;
      for (let i = 0; i < spine.length; i += 2) taken.push([spine[i][0], spine[i][1], half]);
      const roll = mix(rng.next(), clamp(0.5 + 1.3 * noise.noise3(x * 0.07, 5.5, z * 0.07), 0, 0.999), 0.6);
      let nb = null,
        nd = 1e9;
      for (const o of spurs) {
        const d = Math.hypot(o.cx - x, o.cz - z);
        if (d < nd) {
          nd = d;
          nb = o;
        }
      }
      const apart = (key, lo, hi) => {
        let best = rng.range(lo, hi);
        if (nb && nd < 9)
          for (let i = 0; i < 2; i++) {
            const v = rng.range(lo, hi);
            if (Math.abs(v - nb[key]) > Math.abs(best - nb[key])) best = v;
          }
        return best;
      };
      const lift = apart('lift', -0.45, 0.7),
        tone = (spurs.length * 0.618 + rng.range(0, 0.2)) % 1;
      const crowns = [];
      let cv = rng.range(-0.4, 0.4);
      for (let i = 0; i < spine.length; i++) {
        if (i % 4 === 0) cv = rng.range(-0.45, 0.45);
        crowns.push(cv);
      }
      for (let it = 0; it < 2; it++)
        for (let i = 1; i < crowns.length - 1; i++) crowns[i] = (crowns[i - 1] + crowns[i] * 2 + crowns[i + 1]) / 4;
      const mixw =
        roll < 0.35
          ? [1.7, 0.9, 0.5, 0.8]
          : roll < 0.7
            ? [0.6, 1.5, 0.6, 1.0]
            : roll < 0.86
              ? [0.8, 0.9, 2.0, 0.8]
              : [1.0, 0.8, 0.5, 2.0];
      spurs.push({
        id: spurs.length,
        spine,
        crowns,
        cx: x,
        cz: z,
        half,
        lift,
        mixw,
        tone,
        dip: rng.range(-0.25, 0.15),
        roll: rng.range(-0.22, 0.22),
        bed: rng.range(0.7, 1.9),
        phase: rng.range(0, 3),
        solid: rng.range(0.55, 1),
        vigour: rng.range(0.35, 1.25),
        scale: half > 2.5 ? rng.range(1.1, 1.6) : rng.range(0.65, 1.3),
        toe: rng.range(-0.5, 1.0),
        ledge: rng.range(0.35, 1),
        slope: pass === 0,
      });
    }
  return spurs;
}

export function spurFields(spurs, noise) {
  const N = GNX * GNZ,
    d1 = new Float32Array(N).fill(99),
    d2 = new Float32Array(N).fill(99);
  const o1 = new Int16Array(N).fill(-1),
    o2 = new Int16Array(N).fill(-1),
    crown = new Float32Array(N);
  const wx = new Float32Array(N),
    wz = new Float32Array(N);
  const n1 = gridNoise(noise, 0.16, 41.3),
    n2 = gridNoise(noise, 0.16, 57.9);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i;
      wx[k] = GXS[i] + 1.6 * n1[k];
      wz[k] = GZS[j] + 1.6 * n2[k];
    }
  for (const s of spurs) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const [x, z] of s.spine) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const R = s.half + 7;
    const i0 = clamp(Math.floor((x0 - R - REGION.minX) / GSTEP), 0, GNX - 1),
      i1 = clamp(Math.ceil((x1 + R - REGION.minX) / GSTEP), 0, GNX - 1);
    const j0 = clamp(Math.floor((z0 - R - REGION.minZ) / GSTEP), 0, GNZ - 1),
      j1 = clamp(Math.ceil((z1 + R - REGION.minZ) / GSTEP), 0, GNZ - 1);
    const ns = s.spine.length,
      sx = Float64Array.from(s.spine, (p) => p[0]),
      sz = Float64Array.from(s.spine, (p) => p[1]);
    const half = s.half,
      id = s.id,
      cr = Float64Array.from(s.crowns);
    for (let j = j0; j <= j1; j++)
      spurRow(j, i0, i1, wx, wz, d1, d2, o1, o2, crown, sx, sz, ns, half, id, cr, x0, x1, z0, z1);
  }
  const seam = new Float32Array(N),
    open = new Float32Array(N);
  const n3 = gridNoise(noise, 0.18, 31.7);
  for (let j = 0; j < GNZ; j++)
    for (let i = 0; i < GNX; i++) {
      const k = j * GNX + i;
      seam[k] = Math.min(6, (d2[k] - d1[k]) * 0.5);
      const a = Math.min(o1[k], o2[k]),
        b = Math.max(o1[k], o2[k]);
      const pair = (((a * 73 + b * 151) * 2654435761) >>> 0) / 4294967296;
      open[k] = sstep(0.42, 0.65, pair * 0.7 + 0.3 + 0.6 * n3[k]);
    }
  return { owner: o1, other: o2, seam, open, crown };
}

function spurRow(j, i0, i1, wx, wz, d1, d2, o1, o2, crown, sx, sz, ns, half, id, cr, x0, x1, z0, z1) {
  for (let i = i0; i <= i1; i++) {
    const k = j * GNX + i,
      px = wx[k],
      pz = wz[k];
    const far = Math.max(d1[k], d2[k]) + half + 1e-6;
    if (far > 0) {
      const bx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0,
        bz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
      if (bx * bx + bz * bz > far * far) continue;
    }
    let m = 1e9,
      mq = 0;
    for (let q = 0; q < ns; q++) {
      const ex = px - sx[q],
        ez = pz - sz[q],
        e = ex * ex + ez * ez;
      if (e < m) {
        m = e;
        mq = q;
      }
    }
    const d = Math.sqrt(m) - half;
    if (d < d1[k]) {
      d2[k] = d1[k];
      o2[k] = o1[k];
      d1[k] = d;
      o1[k] = id;
      crown[k] = cr[mq];
    } else if (d < d2[k]) {
      d2[k] = d;
      o2[k] = id;
    }
  }
}
