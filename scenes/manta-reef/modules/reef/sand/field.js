import { baseSandHeight } from '../lib/sandfield.js';
import { habitat } from '../lib/habitat.js';
import { WAVE } from './ripples.js';
import { laneGap } from '../terrain/lane.js';
import { sandBed } from './bed.js';
import { cameraSamples, buildView } from './view.js';
import { chamfer, blur, up2x, down2, fbm, vnoise, smooth, sat, clamp, mix, makeRng } from './util.js';

export const CURRENT_DIR = [0.25, -0.968];

export function terrainAdapter(ctx, terrain) {
  const { layout } = ctx;
  const base = (x, z) => baseSandHeight(layout, x, z);
  let stubby = !terrain.sandHeight;
  if (!stubby && !terrain.rockSdf && terrain.surfaceAt) {
    for (const b of layout.BOMMIES || []) {
      const sh = terrain.sandHeight(b.x, b.z);
      if (sh - base(b.x, b.z) < 3) continue;
      const s = terrain.surfaceAt(b.x, b.z);
      if (s && s.kind === 'rock' && Math.abs(s.y - sh) < 0.05) {
        stubby = true;
        break;
      }
    }
  }
  if (stubby) {
    let cx = NaN,
      cz = NaN,
      cs = 0,
      cm = 0;
    const col = (x, z) => {
      if (x !== cx || z !== cz) {
        cx = x;
        cz = z;
        cs = base(x, z);
        cm = layout.macroHeight(x, z);
      }
    };
    return {
      stubby,
      lift: 0.04,
      hasRock: true,
      sandHeight: (x, z) => {
        col(x, z);
        const r = cm - cs;
        return Math.max(cs, cm + 0.03 - Math.max(0, r - 0.25) * 4.0 * smooth(0.25, 0.6, r));
      },
      rock: (x, y, z) => {
        col(x, z);
        const r = cm - cs;
        if (r <= 0.25) return 50;
        const k = smooth(0.25, 0.75, r);
        return y - (cs - 0.7 * (1 - k) + (r - 0.25) * k);
      },
    };
  }
  const sandHeight = (x, z) => {
    const h = terrain.sandHeight(x, z);
    return Number.isFinite(h) ? h : base(x, z);
  };
  const fin = (d) => (d === d ? clamp(d, -50, 50) : 50);
  if (terrain.rockSdf)
    return { stubby, lift: 0, sandHeight, hasRock: true, rock: (x, y, z) => fin(terrain.rockSdf(x, y, z)) };
  return {
    stubby,
    lift: 0,
    sandHeight,
    hasRock: false,
    rock: (x, y, z, h) => {
      const d = fin(terrain.sdf(x, y, z));
      const hs = y - (h === undefined ? sandHeight(x, z) : h);
      if (d < hs - 0.02) return d;
      return 2 + Math.max(d, hs);
    },
  };
}

export function buildField(ctx, terrain, opts = {}) {
  const T = terrainAdapter(ctx, terrain);
  if (!T.stubby) {
    const b0 = T.sandHeight,
      bed = sandBed(ctx, b0, T.rock);
    T.sandHeight = (x, z) => b0(x, z) + bed(x, z);
  }
  const cams = opts.cams || cameraSamples(ctx.layout);
  let b = terrain.bounds || { minX: -40, maxX: 40, minZ: -55, maxZ: 35 };
  {
    let cx = 0,
      cz = 0;
    for (const c of cams) {
      cx += c.x / cams.length;
      cz += c.z / cams.length;
    }
    const lim = 70;
    b = {
      minX: Math.max(b.minX, cx - lim),
      maxX: Math.min(b.maxX, cx + lim),
      minZ: Math.max(b.minZ, cz - lim),
      maxZ: Math.min(b.maxZ, cz + lim),
    };
    if (!(b.maxX - b.minX > 8 && b.maxZ - b.minZ > 8)) b = terrain.bounds;
  }
  const cell = opts.cell || 0.25,
    chunk = cell * 32;
  const minX = Math.floor(b.minX / chunk) * chunk,
    minZ = Math.floor(b.minZ / chunk) * chunk;
  const nx = Math.ceil((b.maxX - minX) / chunk) * 32 + 1,
    nz = Math.ceil((b.maxZ - minZ) / chunk) * 32 + 1,
    N = nx * nz;
  const maxX = minX + (nx - 1) * cell,
    maxZ = minZ + (nz - 1) * cell;
  const sample = (arr, x, z) => {
    let fx = (x - minX) / cell,
      fz = (z - minZ) / cell;
    fx = fx < 0 ? 0 : fx > nx - 1.001 ? nx - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > nz - 1.001 ? nz - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (arr[k] * (1 - u) + arr[k + 1] * u) * (1 - v) + (arr[k + nx] * (1 - u) + arr[k + nx + 1] * u) * v;
  };
  const fill = (A, i0, j0, s) => {
    const k = j0 * nx + i0,
      a = A[k],
      bb = A[k + s],
      c = A[k + s * nx],
      d = A[k + s * nx + s];
    for (let j = 0; j <= s; j++)
      for (let i = 0; i <= s; i++) {
        if ((i === 0 || i === s) && (j === 0 || j === s)) continue;
        const u = i / s,
          v = j / s;
        A[k + j * nx + i] = (a * (1 - u) + bb * u) * (1 - v) + (c * (1 - u) + d * u) * v;
      }
  };
  const cx4 = (nx - 1) / 4 + 1,
    cz4 = (nz - 1) / 4 + 1;
  const c4 = new Float32Array(cx4 * cz4);
  for (let j = 0; j < cz4; j++)
    for (let i = 0; i < cx4; i++) c4[j * cx4 + i] = T.sandHeight(minX + i * 4 * cell, minZ + j * 4 * cell);
  const base = up2x(up2x(c4, cx4, cz4), cx4 * 2 - 1, cz4 * 2 - 1);
  const S = !T.stubby && terrain.samples && terrain.samples.length >= 12 * 500 ? terrain.samples : null;
  const lowHint = new Uint8Array(cx4 * cz4),
    upHint = new Uint8Array(cx4 * cz4);
  if (S) {
    const inv = 1 / (4 * cell);
    for (let o = 0; o + 11 < S.length; o += 12) {
      const i = Math.round((S[o] - minX) * inv),
        j = Math.round((S[o + 2] - minZ) * inv);
      if (i < 0 || j < 0 || i >= cx4 || j >= cz4) continue;
      const k = j * cx4 + i,
        dy = S[o + 1] - c4[k];
      if (dy < -0.6 || dy > 3.4) continue;
      if (dy < 0.7) lowHint[k] = 1;
      if (dy > 0.5) upHint[k] = 1;
    }
  }
  const rock0 = new Float32Array(N).fill(NaN);
  let calls = 0;
  const probe = T.hasRock ? 0.08 : 0.25;
  const R0 = (i, j) => {
    const k = j * nx + i;
    let r = rock0[k];
    if (r !== r) {
      calls++;
      r = rock0[k] = T.rock(minX + i * cell, base[k] + probe, minZ + j * cell, base[k]);
    }
    return r;
  };
  let hiR = 0,
    loR = 0;
  for (let j = 0; j < nz; j += 4)
    for (let i = 0; i < nx; i += 4) {
      const r = R0(i, j);
      if (r > hiR) hiR = r;
      if (r < loR) loR = r;
    }
  const done = new Uint8Array(cx4 * cz4 * 4);
  for (let j = 0; j < cz4 - 1; j++)
    for (let i = 0; i < cx4 - 1; i++) {
      const k = j * cx4 + i,
        a = c4[k],
        bb = c4[k + 1],
        c = c4[k + cx4],
        d = c4[k + cx4 + 1];
      let curv = Math.abs(a - bb - c + d);
      if (i > 0) curv = Math.max(curv, Math.abs(c4[k - 1] - 2 * a + bb));
      if (j > 0) curv = Math.max(curv, Math.abs(c4[k - cx4] - 2 * a + c));
      if (curv < 0.02) continue;
      const q = j * 4 * nx + i * 4;
      if (Math.max(rock0[q], rock0[q + 4], rock0[q + 4 * nx], rock0[q + 4 * nx + 4]) < -1) continue;
      for (let v = 0; v <= 4; v += 2)
        for (let u = 0; u <= 4; u += 2)
          if ((u | v) & 2 && !done[(j * 2 + v / 2) * (cx4 * 2) + i * 2 + u / 2]++)
            base[(j * 4 + v) * nx + i * 4 + u] = T.sandHeight(minX + (i * 4 + u) * cell, minZ + (j * 4 + v) * cell);
      for (let v = 0; v < 4; v += 2) for (let u = 0; u < 4; u += 2) fill(base, i * 4 + u, j * 4 + v, 2);
    }
  const thrP = (s) => Math.min(0.75 * s * cell + 0.1, 0.85 * hiR),
    thrN = (s) => Math.min(0.75 * s * cell + 0.1, 0.85 * -loR);
  const tp = [0, 0, Math.min(0.3, thrP(2)), 0, thrP(4)],
    tn = [0, 0, Math.min(0.3, thrN(2)), 0, thrN(4)];
  const refine = (i0, j0, s, hint) => {
    const a = R0(i0, j0),
      bb = R0(i0 + s, j0),
      c = R0(i0, j0 + s),
      d = R0(i0 + s, j0 + s);
    const lo = Math.min(a, bb, c, d),
      hi = Math.max(a, bb, c, d);
    if (s > 1 && ((lo < tp[s] && hi > -tn[s]) || (hint && lo >= 0))) {
      const h = s >> 1,
        sub = s === 4 ? hint : 0;
      refine(i0, j0, h, sub);
      refine(i0 + h, j0, h, sub);
      refine(i0, j0 + h, h, sub);
      refine(i0 + h, j0 + h, h, sub);
      return;
    }
    if (s > 1) {
      const k = j0 * nx + i0;
      for (let j = 0; j <= s; j++)
        for (let i = 0; i <= s; i++) {
          const q = k + j * nx + i;
          if (rock0[q] === rock0[q]) continue;
          const u = i / s,
            v = j / s;
          rock0[q] = (a * (1 - u) + bb * u) * (1 - v) + (c * (1 - u) + d * u) * v;
        }
    }
  };
  for (let j = 0; j < cz4 - 1; j++)
    for (let i = 0; i < cx4 - 1; i++) {
      const k = j * cx4 + i;
      refine(i * 4, j * 4, 4, S ? lowHint[k] | lowHint[k + 1] | lowHint[k + cx4] | lowHint[k + cx4 + 1] : 1);
    }
  const occ = new Uint8Array(N);
  for (let k = 0; k < N; k++) occ[k] = rock0[k] < 0 ? 1 : 0;
  const dOut = chamfer(occ, nx, nz, 1),
    dIn = chamfer(occ, nx, nz, 0);
  const dist = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    let d = occ[k] ? -(dIn[k] - 0.5) * cell : Math.min(60, (dOut[k] - 0.5) * cell);
    if (T.hasRock && Math.abs(d) < 0.6)
      d = occ[k] ? Math.max(d - 0.1, Math.min(-0.01, rock0[k])) : Math.min(d + 0.1, Math.max(0.01, rock0[k]));
    dist[k] = d;
  }
  const hx = (nx - 1) / 2 + 1,
    hz = (nz - 1) / 2 + 1,
    up2 = new Float32Array(hx * hz).fill(4);
  const satR = T.hasRock ? Math.min(hiR, 3) * 0.95 : 1.9;
  for (let j = 0; j < hz; j++)
    for (let i = 0; i < hx; i++) {
      const k = j * 2 * nx + i * 2;
      if (dist[k] < -0.8) {
        up2[j * hx + i] = 0;
        continue;
      }
      if (S) {
        const ci = i >> 1,
          cj = j >> 1;
        let any = 0;
        for (let v = Math.max(0, cj - 1); v <= Math.min(cz4 - 1, cj + 1 + (j & 1)) && !any; v++)
          for (let u = Math.max(0, ci - 1); u <= Math.min(cx4 - 1, ci + 1 + (i & 1)); u++)
            if (upHint[v * cx4 + u]) {
              any = 1;
              break;
            }
        if (!any) continue;
      } else if ((i | j) & 1) {
        up2[j * hx + i] = NaN;
        continue;
      }
      const x = minX + i * 2 * cell,
        z = minZ + j * 2 * cell,
        h = base[k],
        r0 = T.hasRock ? rock0[k] : 0;
      let r = 4;
      for (let q = 0; q < 2; q++) {
        const up = q ? 1.9 : 0.8,
          v = T.rock(x, h + up, z, h);
        calls++;
        if (v < satR && v < r0 + 0.6 * (up - probe)) r = Math.min(r, v);
        if (!S && v > 2.5) break;
      }
      up2[j * hx + i] = clamp(r, -1, 4);
    }
  if (!S)
    for (let j = 0; j < hz; j++)
      for (let i = 0; i < hx; i++) {
        const q = j * hx + i;
        if (up2[q] === up2[q]) continue;
        up2[q] = 0.5 * (up2[(j & ~1) * hx + (i & ~1)] + up2[((j + 1) & ~1) * hx + ((i + 1) & ~1)]);
      }
  const low = new Float32Array(hx * hz);
  for (let j = 1; j < hz - 1; j++)
    for (let i = 1; i < hx - 1; i++) {
      const k = j * 2 * nx + i * 2;
      if (dist[k] < -4 || dist[k] > 0.4) continue;
      let r = 1;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) r = Math.min(r, rock0[k + v * nx + u]);
      if (r >= 0) continue;
      const q = j * hx + i;
      if (up2[q] < -0.2) continue;
      calls++;
      if (T.rock(minX + i * 2 * cell, base[k] + 1.3, minZ + j * 2 * cell, base[k]) > 0.15) low[q] = 1;
    }
  const view = buildView(cams, { minX, minZ, maxX, maxZ, base, sample });
  const M = modelField({
    nx: hx,
    nz: hz,
    cell: cell * 2,
    minX,
    minZ,
    T,
    hiR,
    rockUp: up2,
    view,
    rng: makeRng(opts.seed ?? 4711),
    base: down2(base, nx, nz),
    dist: down2(dist, nx, nz),
    rock0: down2(rock0, nx, nz),
    low,
    HB: habitat(terrain.habitat),
  });
  const up = (A) => up2x(A, hx, hz);
  const height = up(M.height),
    ao = up(M.ao),
    talus = up(M.talus),
    swept = up(M.swept);
  for (let k = 0; k < N; k++) {
    const d = dist[k];
    let h = base[k] + (d < 0 ? Math.max(height[k], 0.08 - 0.05 * talus[k]) : height[k]) + T.lift;
    if (T.stubby && d >= 0 && h < base[k] + T.lift) h = base[k] + T.lift;
    height[k] = h;
    const r0 = d > 0 ? d : 0;
    if (r0 < 6)
      ao[k] *= (1 - (0.5 - 0.15 * swept[k]) * Math.exp(-r0 * 4)) * (1 - 0.3 * (1 - 0.7 * swept[k]) * Math.exp(-r0));
    if (ao[k] < 0.25) ao[k] = 0.25;
  }
  const rockUp = up(up2),
    ripple = up(M.ripple),
    dark = up(M.dark),
    hash = up(M.hash),
    rubble = up(M.rubble),
    cyano = up(M.cyano);
  const shelterA = up(M.shelter),
    apron = up(M.apron),
    bend = up(M.bend),
    relief = up(M.relief),
    bio = up(M.bio),
    drift = up(M.drift),
    halo = up(M.halo);
  const drifts = M.drifts;
  const F = {
    T,
    cell,
    minX,
    minZ,
    maxX,
    maxZ,
    nx,
    nz,
    base,
    height,
    rock0,
    rockUp,
    occ,
    dist,
    ao,
    ripple,
    dark,
    hash,
    rubble,
    cyano,
    shelter: shelterA,
    apron,
    talus,
    bend,
    relief,
    bio,
    drift,
    halo,
    drifts,
    swept,
    view,
    calls,
    sample,
  };
  return F;
}

function modelField({ nx, nz, cell, minX, minZ, T, hiR, rockUp, view, rng, base, dist, rock0, low, HB }) {
  const N = nx * nz,
    occ = new Float32Array(N);
  for (let k = 0; k < N; k++) occ[k] = dist[k] < 0 ? 1 : 0;
  const sample = (arr, x, z) =>
    arr[clamp(Math.round((z - minZ) / cell), 0, nz - 1) * nx + clamp(Math.round((x - minX) / cell), 0, nx - 1)];
  const occS = blur(occ, nx, nz, 4, 2),
    rockMass = blur(occ, nx, nz, 6, 2);
  const tail = new Float32Array(N);
  {
    const [cx, cz] = CURRENT_DIR,
      decay = Math.exp((-1.5 * cell) / 6.0);
    const jS = cz > 0 ? 0 : nz - 1,
      jE = cz > 0 ? nz : -1,
      dj = cz > 0 ? 1 : -1;
    const iS = cx > 0 ? 0 : nx - 1,
      iE = cx > 0 ? nx : -1,
      di = cx > 0 ? 1 : -1;
    for (let j = jS; j !== jE; j += dj)
      for (let i = iS; i !== iE; i += di) {
        const k = j * nx + i;
        if (occ[k]) {
          tail[k] = 1;
          continue;
        }
        const ux = i - cx * 1.5,
          uz = j - cz * 1.5;
        if (ux < 0 || uz < 0 || ux >= nx - 1 || uz >= nz - 1) continue;
        const ui = ux | 0,
          uj = uz | 0,
          fx = ux - ui,
          fz = uz - uj,
          q = uj * nx + ui;
        tail[k] =
          ((tail[q] * (1 - fx) + tail[q + 1] * fx) * (1 - fz) +
            (tail[q + nx] * (1 - fx) + tail[q + nx + 1] * fx) * fz) *
          decay;
      }
  }
  const tailS = blur(tail, nx, nz, 1, 2);
  const distB = blur(dist, nx, nz, 2, 2);
  const talus = blur(low, nx, nz, 2, 2);
  for (let k = 0; k < N; k++) talus[k] = smooth(0.03, 0.25, talus[k]);
  const crowd = blur(low, nx, nz, 6, 2);
  for (let k = 0; k < N; k++) crowd[k] = smooth(0.06, 0.35, crowd[k]);
  const { drift, halo, calm, drifts } = placeZones({
    nx,
    nz,
    cell,
    minX,
    minZ,
    dist,
    crowd,
    talus,
    occ,
    view,
    sample,
    rng,
  });
  const swept = new Float32Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = minX + i * cell,
        z = minZ + j * cell;
      if (dist[k] < -1.2 || x < -12 || x > 20) continue;
      const g = laneGap(x, z);
      if (g > 6) continue;
      const w = (1 - smooth(-0.5, 3.0, g + (vnoise(x * 0.4, z * 0.4, 91) - 0.5) * 1.8)) * smooth(0.2, 1.3, dist[k]);
      swept[k] = w;
      drift[k] *= 1 - w;
      halo[k] *= 1 - w;
      calm[k] *= 1 - 0.8 * w;
    }
  const cx4 = (nx - 1) / 2 + 1,
    cz4 = (nz - 1) / 2 + 1;
  const lowNoise = (fn) => {
    const c = new Float32Array(cx4 * cz4).fill(0.5);
    for (let j = 0; j < cz4; j++)
      for (let i = 0; i < cx4; i++)
        if (dist[j * 2 * nx + i * 2] > -3.5) c[j * cx4 + i] = fn(minX + i * 2 * cell, minZ + j * 2 * cell);
    return up2x(c, cx4, cz4);
  };
  const N1 = lowNoise((x, z) => fbm(x * 0.35, z * 0.35, 2, 11));
  const NCY = lowNoise((x, z) => fbm(x * 0.3 + 1.7, z * 0.3 + 4.0, 2, 51));
  const N2 = lowNoise((x, z) => fbm(x * 0.11 + 3.1, z * 0.11, 3, 12));
  const NAMP = lowNoise((x, z) => fbm(x * 0.16 + 5.3, z * 0.13, 3, 31));
  const NFILM = lowNoise((x, z) => fbm(x * 0.22 + 9.0, z * 0.22, 3, 41));
  const NHASH = lowNoise((x, z) => fbm(x * 0.18, z * 0.18 + 7.0, 3, 61));
  const NWARP = lowNoise((x, z) => fbm(x * 0.09 + 2.2, z * 0.09, 2, 33));
  const mk = () => new Float32Array(N);
  const height = mk(),
    ao = mk(),
    ripple = mk(),
    dark = mk(),
    hash = mk(),
    rubble = mk(),
    cyano = mk(),
    shelterA = mk(),
    apron = mk(),
    bend = mk(),
    relief = mk(),
    bio = mk();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (dist[k] < -1.2) {
        height[k] = 0.3;
        ao[k] = 1;
        shelterA[k] = 1;
        dark[k] = 0.5;
        hash[k] = 0.8;
        apron[k] = 1;
        rubble[k] = 1;
        continue;
      }
      const x = minX + i * cell,
        z = minZ + j * cell;
      const d = Math.max(dist[k], 0);
      const gx = distB[k + (i < nx - 1 ? 1 : 0)] - distB[k - (i > 0 ? 1 : 0)];
      const gz = distB[k + (j < nz - 1 ? nx : 0)] - distB[k - (j > 0 ? nx : 0)];
      const gl = Math.sqrt(gx * gx + gz * gz) || 1;
      const ox = gx / gl,
        oz = gz / gl;
      const lee = ox * CURRENT_DIR[0] + oz * CURRENT_DIR[1];
      const n1 = N1[k],
        n2 = N2[k],
        n3 = vnoise(x * 1.1, z * 1.1, 13);
      const big = sat(rockMass[k] * 3.0),
        pocket = sat(occS[k] * 2.2);
      const upW = sat(-lee * 1.4 + 0.15 + (n2 - 0.5) * 0.6) * big * (1 - pocket * 0.7);
      const leeW = sat(lee * 1.2 + 0.2);
      const ta = talus[k];
      const feed = HB.apron(x, z) * mix(0.7, 1.25, HB.grit(x, z));
      const apronWidth = (1.2 + 2.8 * mix(n2, sat(feed), 0.6) * (0.5 + 0.5 * big)) * (1 - 0.2 * crowd[k]);
      let dh = 0,
        moat = 0;
      if (d < 9) {
        const apronW = Math.exp(-d / (apronWidth * 0.55)) * (1 - 0.75 * upW);
        dh += apronW * (0.25 + 0.35 * n1) * (0.5 + 0.5 * big);
        dh += (0.18 * leeW + 0.12 * pocket) * Math.exp(-d / 0.9) * (0.6 + 0.8 * n1);
        if (upW > 0 && d < 5) {
          const moatC = 0.7 + 0.5 * n1,
            moatW = 0.55 + 0.4 * n2;
          moat = upW * Math.exp(-(((d - moatC) / moatW) ** 2));
          dh -= (0.2 + 0.16 * n2) * moat;
          dh += 0.06 * upW * Math.exp(-(((d - moatC - moatW * 1.8) / 0.7) ** 2));
        }
      }
      const tl = tailS[k] * (1 - occ[k]);
      dh += 0.22 * tl * tl * (0.6 + 0.6 * n2) * smooth(0.0, 1.5, d + 0.5);
      dh = dh > 0 ? mix(dh, Math.min(dh, 0.06 + 0.08 * n1), ta) : dh * (1 - 0.7 * ta);
      dh += (n1 - 0.5) * 0.08 + (n3 - 0.5) * 0.025;
      const dr = drift[k],
        hl = halo[k];
      dh += dr * (0.06 + 0.12 * n3);
      if (occ[k]) dh = Math.max(dh, 0.12 - 0.08 * ta);
      else if (dh < 0) {
        const room = T.hasRock && rock0[k] < 0.9 * hiR ? clamp(rock0[k] - 0.1, 0.05, 0.3) : 0.3;
        dh = Math.max(dh, -room);
      }
      height[k] = dh;
      const ru = rockUp[k] < d * 0.7 ? Math.max(rockUp[k], 0) : 9;
      ao[k] = (1 - 0.45 * Math.exp(-ru / 0.8)) * (1 - 0.1 * drift[k]);
      const shelter = sat(Math.max(pocket * 1.3, Math.exp(-ru / 1.2) * 0.9, Math.exp(-d / 0.7) * 0.7));
      shelterA[k] = shelter;
      const sw = swept[k];
      const apronDens =
        (1 - sw) *
        (d < 6
          ? (1 - smooth(apronWidth * 0.5, apronWidth * 1.6, d + (n1 - 0.5) * 0.8)) *
            smooth(0.15, 0.75, feed * 0.9 + n2 * 0.3 + (n1 - 0.5) * 0.9 + 0.1 + 0.35 * (1 - smooth(0, 1.2, d))) *
            (1 - 0.2 * crowd[k])
          : 0);
      apron[k] = apronDens;
      rubble[k] = sat(Math.max(dr, apronDens * (1 - 0.5 * upW) + 0.5 * moat * (1 - ta)) + 0.03);
      const deepFade = 1 - 0.6 * smooth(17, 23, -base[k]);
      const cm = calm[k];
      const ampV = (0.7 + 0.8 * smooth(0.36, 0.66, NAMP[k])) * (0.8 + 0.4 * n2);
      const rockFade = smooth(0.4, 2.0, d - apronDens * 1.0);
      ripple[k] =
        rockFade *
        (1 - 0.8 * shelter * shelter) *
        deepFade *
        ampV *
        (1 - 0.6 * apronDens) *
        (1 - 0.85 * cm) *
        (1 - 0.9 * smooth(0.1, 0.7, dr)) *
        (1 - 0.25 * hl);
      const facing = ox * WAVE[0] + oz * WAVE[1];
      const churn = Math.max(1 - smooth(0.8, 4.0, d), hl, 0.6 * cm);
      bend[k] =
        -facing * 0.8 * Math.exp(-Math.max(distB[k], 0) / 2.2) * (0.4 + 0.6 * big) +
        (NWARP[k] - 0.5) * 3.0 +
        (0.35 + 0.65 * churn) * (n1 - 0.5) * 1.1;
      relief[k] = cm * smooth(0.6, 1.8, d) * (1 - smooth(0.1, 0.6, dr)) * (0.75 + 0.4 * n1);
      bio[k] = sat(0.2 + 0.8 * cm + 0.3 * shelter) * (1 - 0.7 * Math.max(apronDens, dr));
      const film = smooth(0.52, 0.68, NFILM[k]);
      dark[k] = sat(
        0.45 * Math.exp(-d / 1.3) * (0.5 + n3) +
          0.3 * film * (0.4 + shelter) +
          0.15 * smooth(0.55, 0.8, n3) * shelter +
          0.2 * apronDens +
          0.4 * cm * (0.5 + n1) +
          hl * (0.3 + 0.3 * n3) +
          0.25 * dr,
      );
      cyano[k] = shelter + cm > 0.3 ? sat(smooth(0.64, 0.78, NCY[k]) * (0.2 + 0.8 * shelter + 0.4 * cm)) * (1 - dr) : 0;
      hash[k] = sat(0.08 + 0.9 * apronDens + 0.4 * smooth(0.56, 0.7, NHASH[k]) + 0.5 * moat + 1.1 * hl);
      if (sw > 0) {
        rubble[k] = mix(rubble[k], 0.02, sw);
        ripple[k] = mix(ripple[k], Math.max(ripple[k], (1.0 + 0.4 * n2) * smooth(0.2, 1.2, d)), sw);
        dark[k] *= 1 - 0.85 * sw;
        cyano[k] *= 1 - sw;
        hash[k] = mix(hash[k], 0.08, sw);
        bio[k] = mix(bio[k], 0.15, sw);
        ao[k] = mix(ao[k], 1, 0.7 * sw);
      }
    }
  stampPits({ nx, nz, cell, dist, calm, drift, height, ao, dark, ripple, relief, rng });
  return {
    height,
    ao,
    ripple,
    dark,
    hash,
    rubble,
    cyano,
    shelter: shelterA,
    apron,
    bend: blur(bend, nx, nz, 1, 1),
    relief,
    bio,
    drift,
    halo,
    drifts,
    talus,
    swept,
  };
}

function placeZones({ nx, nz, cell, minX, minZ, dist, crowd, talus, occ, view, sample, rng }) {
  const N = nx * nz,
    drift = new Float32Array(N),
    halo = new Float32Array(N),
    calm = new Float32Array(N);
  const cand = [];
  for (let j = 0; j < view.nz; j++)
    for (let i = 0; i < view.nx; i++) {
      const x = minX + i,
        z = minZ + j,
        d = sample(dist, x, z);
      if (d < 1.2) continue;
      cand.push({
        x: x + rng.range(-0.5, 0.5),
        z: z + rng.range(-0.5, 0.5),
        d,
        s: view.seen[j * view.nx + i],
        r: rng.next(),
        cr: sample(crowd, x, z),
      });
    }
  const open = cand.filter((c) => c.d > 1.9);
  const byMerit = (list, f) => {
    for (const c of list) c.f = f(c);
    return list.sort((p, q) => q.f - p.f);
  };
  const far = (list, c, gap) => list.every((o) => Math.hypot(o.x - c.x, o.z - c.z) > gap);
  const drifts = [];
  const addDrift = (c, scale, hero) => {
    const ang =
      Math.atan2(CURRENT_DIR[1], CURRENT_DIR[0]) +
      (rng.next() < (hero ? 0.75 : 0.5) ? Math.PI / 2 : 0) +
      rng.range(-0.6, 0.6);
    drifts.push({
      x: c.x,
      z: c.z,
      ang,
      len: Math.min(rng.range(1.6, 2.5) * scale, 0.5 + c.d * 0.45),
      wid: rng.range(0.75, 1.1) * scale,
      bendC: rng.range(-0.8, 0.8),
      seed: rng.int(1, 9999),
      kind: hero ? [0.25, 0.6, 0.3, 0.85][drifts.length % 4] : rng.next(),
      hero,
      strength: hero ? 1 : rng.range(0.8, 1.0),
    });
  };
  const seenOpen = byMerit(
    open.filter((c) => c.s > 0.02),
    (c) => c.s * (0.8 + 0.4 * c.r) * (0.35 + 0.65 * smooth(1.9, 4.0, c.d)),
  );
  const seenClear = byMerit(
    open.filter((c) => c.s > 0.02),
    (c) => c.f * (1 - 0.7 * c.cr),
  );
  const calms = [];
  const free = (c, gap) => laneGap(c.x, c.z) > 1.5 && far(drifts, c, gap) && far(calms, c, gap);
  const take = (gap, what) =>
    (what === 'd' ? seenClear : seenOpen).find((c) => free(c, gap) && (what === 'd' || far(calms, c, 9)));
  let seenAll = 0,
    seenCr = 0;
  for (const c of cand) {
    seenAll += c.s;
    seenCr += c.s * c.cr;
  }
  const crowded = seenAll > 0 ? seenCr / seenAll : 0;
  const plan =
    crowded > 0.35
      ? [
          ['d', 0, 0.85],
          ['c', 4.5, 1.9],
          ['c', 5, 1.8],
        ]
      : [
          ['d', 0, 1.05],
          ['c', 4.5, 1.9],
          ['d', 5.5, 1.15],
          ['d', 5.5, 1.0],
          ['c', 5, 1.8],
        ];
  for (const [what, gap, sc] of plan) {
    const c = take(gap, what);
    if (!c) continue;
    if (what === 'd') addDrift(c, sc, true);
    else calms.push({ x: c.x, z: c.z, r: sc });
  }
  for (const c of byMerit(
    cand.filter((c) => crowded <= 0.35 && c.s > 0.03 && c.d < 2.2 && c.cr < 0.3),
    (c) => c.s * (0.5 + c.r),
  )) {
    if (free(c, 4.5)) {
      addDrift(c, 0.9, true);
      break;
    }
  }
  for (let t = 0; t < open.length * 2 && open.length; t++) {
    const c = open[Math.floor(rng.next() * open.length)];
    if (c.s > 0.02 || c.cr >= 0.6) continue;
    if (drifts.length >= 22) break;
    if (laneGap(c.x, c.z) > 1.5 && far(drifts, c, 8)) addDrift(c, rng.range(0.7, 1.3), false);
  }
  for (const D of drifts) {
    const ca = Math.cos(D.ang),
      sa = Math.sin(D.ang),
      ext = D.len * 1.9 + 1;
    const i0 = Math.max(0, Math.floor((D.x - ext - minX) / cell)),
      i1 = Math.min(nx - 1, Math.ceil((D.x + ext - minX) / cell));
    const j0 = Math.max(0, Math.floor((D.z - ext - minZ) / cell)),
      j1 = Math.min(nz - 1, Math.ceil((D.z + ext - minZ) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (dist[k] < -1) continue;
        const x = minX + i * cell,
          z = minZ + j * cell,
          dx = x - D.x,
          dz = z - D.z;
        const a = (dx * ca + dz * sa) / D.len;
        let w = (-dx * sa + dz * ca) / D.wid;
        w -= D.bendC * (a * a - 0.3) * 1.5;
        const taper = 1 + 0.45 * a;
        const wob = (fbm(x * 0.8, z * 0.8, 3, D.seed) - 0.5) * 1.3 * smooth(0.2, 0.8, Math.abs(a) + Math.abs(w) * 0.5);
        const r = Math.sqrt(a * a + (w * clamp(taper, 0.6, 1.8)) ** 2) + wob;
        const core = (1 - smooth(0.6, 1.1, r)) * D.strength;
        const lobes = smooth(0.35, 0.7, vnoise(x * 1.3, z * 1.3, D.seed + 5) + 0.3 * (1 - sat(r)));
        const room = 1 - 0.6 * talus[k];
        drift[k] = Math.max(drift[k], core * (0.35 + 0.65 * lobes) * room);
        halo[k] = Math.max(
          halo[k],
          room * (1 - smooth(0.85, 1.55, r + 0.3 * (vnoise(x * 2.3, z * 2.3, D.seed + 9) - 0.5))),
        );
      }
  }
  const cx4 = (nx - 1) / 2 + 1,
    cz4 = (nz - 1) / 2 + 1,
    c4 = new Float32Array(cx4 * cz4);
  for (let j = 0; j < cz4; j++)
    for (let i = 0; i < cx4; i++) {
      if (dist[j * 2 * nx + i * 2] < -1.5) continue;
      const x = minX + i * 2 * cell,
        z = minZ + j * 2 * cell;
      const n = fbm(x * 0.12 + 11.0, z * 0.12, 3, 35);
      let v = smooth(0.6, 0.7, n) * (1 - 0.8 * smooth(0.01, 0.06, view.seenAt(x, z)));
      for (const C of calms)
        v = Math.max(v, 1 - smooth(0.55, 1.15, Math.hypot(x - C.x, z - C.z) / C.r + (n - 0.5) * 1.2));
      c4[j * cx4 + i] = v;
    }
  calm.set(up2x(c4, cx4, cz4));
  for (let k = 0; k < N; k++) calm[k] *= 1 - halo[k];
  return { drift, halo, calm, drifts };
}

function stampPits({ nx, nz, cell, dist, calm, drift, height, ao, dark, ripple, relief, rng }) {
  const tries = Math.floor((nx * nz * cell * cell) / 6);
  for (let t = 0; t < tries; t++) {
    const ci = 8 + Math.floor(rng.next() * (nx - 16)),
      cj = 8 + Math.floor(rng.next() * (nz - 16)),
      k0 = cj * nx + ci;
    if (dist[k0] < 1.5 || drift[k0] > 0.1) continue;
    if (rng.next() > 0.03 + 0.5 * calm[k0]) continue;
    const pit = rng.next() < 0.6,
      R = rng.range(0.7, 1.3),
      A = R * rng.range(0.09, 0.15),
      ang = rng.range(0, 6.283),
      el = rng.range(1, 1.5);
    const ca = Math.cos(ang),
      sa = Math.sin(ang),
      ext = Math.ceil((R * 1.6) / cell);
    for (let j = -ext; j <= ext; j++)
      for (let i = -ext; i <= ext; i++) {
        const ii = ci + i,
          jj = cj + j;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const k = jj * nx + ii,
          dx = i * cell,
          dz = j * cell;
        const a = (dx * ca + dz * sa) / R,
          b = ((-dx * sa + dz * ca) / R) * el,
          r = Math.sqrt(a * a + b * b);
        if (r > 1.6) continue;
        const bowl = 1 - smooth(0.1, 1.0, r),
          rim = Math.exp(-(((r - 1.1) / 0.25) ** 2)) * (0.5 + 0.5 * clamp(a, -1, 1));
        if (pit) {
          height[k] = Math.max(Math.min(height[k], -0.3), height[k] - A * bowl) + 0.35 * A * rim;
          ao[k] *= 1 - 0.25 * bowl;
          dark[k] = sat(dark[k] + 0.3 * bowl);
        } else {
          height[k] += A * bowl;
          dark[k] *= 1 - 0.6 * bowl;
        }
        ripple[k] *= 1 - 0.85 * (1 - smooth(0.6, 1.5, r));
        relief[k] *= 1 - 0.4 * bowl;
      }
  }
}

export function buildOuter(F, layout, OC, ON) {
  const oMinX = (F.minX + F.maxX) / 2 - (OC * ON) / 2,
    oMinZ = (F.minZ + F.maxZ) / 2 - (OC * ON) / 2;
  const outer = new Float32Array(ON * ON * 4),
    T = F.T;
  const M = 6,
    cn = Math.ceil((ON - 1) / M) + 1,
    cb = new Float32Array(cn * cn),
    cd = new Float32Array(cn * cn);
  for (let j = 0; j < cn; j++)
    for (let i = 0; i < cn; i++) {
      const x = oMinX + i * M * OC,
        z = oMinZ + j * M * OC,
        n = vnoise(x * 0.03 + 3.3, z * 0.03, 95);
      cb[j * cn + i] = T.sandHeight(x, z) + T.lift;
      cd[j * cn + i] = 1.6 * n * n;
    }
  const cc = layout && layout.channelCenter;
  for (let j = 0; j < ON; j++) {
    const z = oMinZ + j * OC,
      ez = clamp(z, F.minZ, F.maxZ),
      dz = z - ez,
      c0 = cc ? cc(z) : 0;
    const cj = Math.min(cn - 2, (j / M) | 0),
      v = j / M - cj;
    for (let i = 0; i < ON; i++) {
      const x = oMinX + i * OC,
        o = (j * ON + i) * 4,
        ex = clamp(x, F.minX, F.maxX),
        dx = x - ex;
      const dOut = Math.sqrt(dx * dx + dz * dz);
      if (dOut <= 0) {
        outer[o] = F.sample(F.height, x, z);
        outer[o + 1] = F.sample(F.ripple, x, z);
        continue;
      }
      const ci = Math.min(cn - 2, (i / M) | 0),
        u = i / M - ci,
        k = cj * cn + ci;
      const w00 = (1 - u) * (1 - v),
        w10 = u * (1 - v),
        w01 = (1 - u) * v,
        w11 = u * v;
      let h = cb[k] * w00 + cb[k + 1] * w10 + cb[k + cn] * w01 + cb[k + cn + 1] * w11;
      if (dOut < 20) h = mix(T.sandHeight(x, z) + T.lift, h, smooth(8, 20, dOut));
      if (dOut < 14)
        h +=
          Math.max(F.sample(F.height, ex, ez) - (F.sample(F.base, ex, ez) + T.lift), -0.3) * (1 - smooth(0, 14, dOut));
      const open = cc ? 1 - smooth(5, 12, Math.abs(x - c0)) : 1;
      if (open > 0)
        h += smooth(4, 40, dOut) * open * (cd[k] * w00 + cd[k + 1] * w10 + cd[k + cn] * w01 + cd[k + cn + 1] * w11);
      outer[o] = h;
      outer[o + 1] =
        (dOut < 10 ? mix(F.sample(F.ripple, ex, ez), 0.6, smooth(0, 10, dOut)) : 0.6) *
        mix(1, open, smooth(0, 6, dOut));
    }
  }
  return { outer, oMinX, oMinZ };
}
