import { CHUNK, REGION, NCX, NCZ, GSTEP, GNX, GNZ, clamp, mix, sstep, glook } from './common.js';
import {
  stampMass,
  STRIDE,
  SHELF,
  THICKET,
  SHEET,
  FISSURE,
  SEC,
  section,
  secDist,
  reach,
  spread,
  fuse,
} from './skeleton.js';
import { surroundAt, surfDist, surfColumn, VN, INSET } from './bed.js';
import { fetch3, makeGrain } from './grain.js';
let grainSeed = -1,
  grainCache = null;
export function warmGrain(seed) {
  if (grainSeed !== seed) {
    grainCache = makeGrain(seed);
    grainSeed = seed;
  }
  return grainCache;
}

export const VF = 13;

export function binColonies(P) {
  const B = P.B,
    lists = P.chunks.map(() => []);
  for (let o = 0; o < B.length; o += STRIDE) {
    const r = B[o + 19] + 1.6;
    const i0 = Math.max(0, Math.floor((B[o] - r - REGION.minX) / CHUNK)),
      i1 = Math.min(NCX - 1, Math.floor((B[o] + r - REGION.minX) / CHUNK));
    const j0 = Math.max(0, Math.floor((B[o + 2] - r - REGION.minZ) / CHUNK)),
      j1 = Math.min(NCZ - 1, Math.floor((B[o + 2] + r - REGION.minZ) / CHUNK));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) lists[j * NCX + i].push(o);
  }
  return lists.map((l) => Int32Array.from(l));
}

const fillCol = (F, k, y) => {
  const f = y / GSTEP;
  if (f < 0) return -1.5;
  if (f >= VN - 1) return 3;
  const i = f | 0,
    b = k + i;
  return (F[b] + (F[b + 1] - F[b]) * (f - i)) / 40;
};

export function buildVolume(P, c, list) {
  const { chip, pore } = warmGrain(P.seed),
    B = P.B,
    O = P.O;
  const h = c.cell,
    M = 3,
    S = c.N + 1 + 2 * M;
  const gi = Math.round(c.x0 / h) - M,
    gj = Math.round(c.z0 / h) - M,
    ox = gi * h,
    oz = gj * h,
    span = (S - 1) * h;
  const rr = new Float64Array(2);
  let lo = 1e9,
    hi = -1e9;
  for (let j = 0; j <= 6; j++)
    for (let i = 0; i <= 6; i++) {
      const x = ox + (i / 6) * span,
        z = oz + (j / 6) * span,
        e = glook(P.core, x, z),
        s = glook(P.sand, x, z);
      lo = Math.min(lo, Math.max(e - 1.0, s - 1.1));
      hi = Math.max(hi, e + 0.6, s + 0.4);
    }
  for (const o of list) {
    const r = reach(B, o, rr);
    if (B[o + 3] === FISSURE || B[o] + r < ox || B[o] - r > ox + span || B[o + 2] + r < oz || B[o + 2] - r > oz + span)
      continue;
    hi = Math.max(hi, Math.min(B[o + 1] + rr[1], glook(P.ceil, B[o], B[o + 2]), glook(P.core, B[o], B[o + 2]) + 3));
  }
  const gk = Math.floor((lo - 0.3) / h),
    NY = Math.ceil((hi + 0.5) / h) - gk + 1,
    oy = gk * h;
  const n = S * S * NY,
    F = new Float32Array(n),
    T = new Uint8Array(n),
    K = new Uint8Array(n).fill(255);
  const colSand = new Float32Array(S * S),
    C = new Float32Array(10);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = (gi + i) * h,
        z = (gj + j) * h,
        k = j * S + i,
        e = glook(P.core, x, z);
      colSand[k] = glook(P.sand, x, z);
      surroundAt(P.RE, x, z, C);
      surfColumn(F, k * NY, NY, C, e, gk, h, INSET);
    }
  const pad = Math.max(0.5, h * 2.2);
  const stamp = (o) => {
    const kind = B[o + 3],
      cx = B[o],
      cy = B[o + 1],
      cz = B[o + 2];
    if (c.level === 2 && kind !== FISSURE && Math.max(B[o + 4], B[o + 5]) < 0.45) return;
    const r = reach(B, o, rr),
      cem = B[o + 16],
      pd = kind === FISSURE ? 0.3 + h : pad;
    const i0 = Math.max(0, Math.ceil((cx - r - pd - ox) / h)),
      i1 = Math.min(S - 1, Math.floor((cx + r + pd - ox) / h));
    const j0 = Math.max(0, Math.ceil((cz - r - pd - oz) / h)),
      j1 = Math.min(S - 1, Math.floor((cz + r + pd - oz) / h));
    if (i0 > i1 || j0 > j1) return;
    const tv = B[o + 17],
      tag = tv >= 2 ? 200 + Math.floor((tv - 2) * 55) : 1 + Math.floor(tv * 198);
    const kw = clamp(Math.round(B[o + 27] * (190 + 80 * B[o + 4])), 60, 255);
    const minT = h * 0.75,
      lim = pd + spread(B, o);
    const cs = B[o + 6],
      sn = B[o + 7],
      iu = 1 / (B[o + 4] * 1.3 + lim * 2.01),
      iv = 1 / (B[o + 5] * 1.3 + lim * 2.01);
    const body = kind !== SHEET && kind !== FISSURE && kind !== SHELF,
      stubs = kind === THICKET && c.level < 2;
    if (body && !stubs) {
      stampMass(B, o, O, F, T, K, S, NY, gi, gj, gk, h, oy, i0, i1, j0, j1, pd, lim, tag, kw);
      return;
    }
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (gi + i) * h,
          z = (gj + j) * h,
          base = (j * S + i) * NY;
        const dx = x - cx,
          dz = z - cz,
          eu = (dx * cs + dz * sn) * iu,
          ev = (dz * cs - dx * sn) * iv;
        if (eu * eu + ev * ev > 1) continue;
        const q = section(B, o, O, x, z, SEC, lim);
        if (q < 0) continue;
        if (kind === SHELF) {
          const th = SEC[1] - SEC[2];
          if (th < minT * 1.4) SEC[2] = SEC[1] - minT * 1.4;
        }
        if (kind === THICKET && c.level < 2) {
          const st = fetch3(chip, x * 22, 7.3, z * 22),
            st2 = fetch3(pore, x * 14, 3.1, z * 14);
          SEC[1] += Math.min(0.4 * B[o + 8], st * 0.2 + st2 * 0.15);
        }
        const y0 = Math.max(0, Math.ceil((SEC[0] + SEC[2] - pd - oy) / h)),
          y1 = Math.min(NY - 1, Math.floor((SEC[0] + SEC[1] + pd + 0.2 - oy) / h));
        if (kind === SHEET) {
          if (q >= 1) continue;
          const th = B[o + 15] * (1 - sstep(0.75, 1.0, q) * 0.8),
            ext = B[o + 8] * Math.sqrt(1 - q * q);
          for (let y = y0; y <= y1; y++) {
            const idx = base + y,
              d = F[idx];
            if (d > th + pd || d < -0.3) continue;
            const lim = Math.max(SEC[3], Math.abs((gk + y) * h - cy) - ext);
            const e = Math.max(d - th, lim);
            if (e < d) {
              F[idx] = e;
              if (d > -0.05) T[idx] = tag;
            }
          }
          continue;
        }
        if (kind === FISSURE) {
          for (let y = y0; y <= y1; y++) {
            const idx = base + y,
              d = F[idx];
            if (d > 0.4) continue;
            const wy = (gk + y) * h;
            let e = secDist(B, o, SEC, wy);
            if (e > 0.3) continue;
            e += fetch3(chip, x * 9, wy * 9, z * 9) * 0.12;
            if (-e > d) F[idx] = -e;
          }
          continue;
        }
        if (kind === SHELF) {
          stampShelf(B, o, F, T, K, base, y0, y1, gk, h, pd, cem, tag, kw);
          continue;
        }
        for (let y = y0; y <= y1; y++) {
          const idx = base + y,
            d = F[idx];
          if (d < -0.6) continue;
          const wy = (gk + y) * h;
          let e = secDist(B, o, SEC, wy);
          if (e > pd || e > d + cem) continue;
          if (kind === THICKET && c.level < 2 && e < 0.25) e += 0.1 * fetch3(pore, x * 20, wy * 12, z * 20);
          if (e < d) {
            T[idx] = tag;
            K[idx] = kw;
          }
          F[idx] = fuse(d, e, cem);
        }
      }
  };
  const stage = (s) => {
    for (let q = 0; q < list.length; q++) if (B[list[q] + 18] === s) stamp(list[q]);
  };
  stage(0);
  fillIn(P.fill, F, T, S, NY, gi, gj, gk, h, chip);
  stage(1);
  stage(2);
  const seats = P.anchors.filter((a) => Math.abs(a.x - c.x0 - 2.4) < 6 && Math.abs(a.z - c.z0 - 2.4) < 6);
  const k1 = c.level === 2 ? 0.3 : 0.1,
    k2 = c.level === 0 ? 0.12 : c.level === 1 ? 0.11 : 0,
    k3 = c.level === 0 ? 0.06 : 0;
  const f1 = c.level === 2 ? 3.2 : 5.5,
    f2 = c.level === 0 ? 13 : 8;
  const level = c.level;
  for (let j = 0; j < S; j++)
    weatherRow(P, F, T, K, C, colSand, seats, chip, pore, level, S, NY, gi, gj, gk, h, k1, k2, k3, f1, f2, j);
  stage(3);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const cl = glook(P.ceil, (gi + i) * h, (gj + j) * h),
        base = (j * S + i) * NY;
      if (cl > oy + NY * h) continue;
      for (let y = Math.max(0, Math.floor((cl - 1 - oy) / h)); y < NY; y++) {
        const d = (gk + y) * h - cl;
        if (d > F[base + y]) F[base + y] = d;
      }
    }
  prune(F, S, NY);
  return { F, T, S, NY, M, h, ox, oy, oz, colSand };
}

function fillIn(fl, F, T, S, NY, gi, gj, gk, h, chip) {
  const FF = fl.F,
    Y = fl.y0;
  const ca = clamp((gi * h - REGION.minX) / GSTEP, 0, GNX - 1.001) | 0,
    cb = clamp((gj * h - REGION.minZ) / GSTEP, 0, GNZ - 1.001) | 0;
  const cw = (clamp(((gi + S - 1) * h - REGION.minX) / GSTEP, 0, GNX - 1.001) | 0) - ca + 2,
    chh = (clamp(((gj + S - 1) * h - REGION.minZ) / GSTEP, 0, GNZ - 1.001) | 0) - cb + 2;
  const end = new Int32Array(cw * chh),
    col = new Float64Array(cw * chh * NY);
  for (let b = 0; b < chh; b++)
    for (let a = 0; a < cw; a++) {
      const k = (cb + b) * GNX + ca + a,
        c = b * cw + a,
        y0 = Y[k];
      let y = VN - 1;
      while (y >= 0 && FF[k * VN + y] === 127) y--;
      const e = Math.max(0, Math.min(NY, Math.ceil((y0 + (y + 1) * GSTEP + 1e-6) / h) - gk + 1));
      end[c] = e;
    }
  for (let b = 0; b < chh; b++)
    for (let a = 0; a < cw; a++) {
      const k = (cb + b) * GNX + ca + a,
        c = b * cw + a,
        y0 = Y[k];
      let e = 0;
      for (let q = Math.max(0, b - 1); q <= Math.min(chh - 1, b + 1); q++)
        for (let p = Math.max(0, a - 1); p <= Math.min(cw - 1, a + 1); p++)
          if (end[q * cw + p] > e) e = end[q * cw + p];
      for (let y = 0; y < e; y++) col[c * NY + y] = fillCol(FF, k * VN, (gk + y) * h - y0);
    }
  for (let j = 0; j < S; j++) {
    const z = (gj + j) * h,
      fz = clamp((z - REGION.minZ) / GSTEP, 0, GNZ - 1.001),
      b = fz | 0,
      v = fz - b;
    for (let i = 0; i < S; i++) {
      const x = (gi + i) * h,
        base = (j * S + i) * NY;
      const fx = clamp((x - REGION.minX) / GSTEP, 0, GNX - 1.001),
        a = fx | 0,
        u = fx - a;
      const t = (b - cb) * cw + a - ca;
      const yEnd = Math.max(end[t], end[t + 1], end[t + cw], end[t + cw + 1]);
      const A = t * NY,
        Bq = A + NY,
        C = A + cw * NY,
        D = C + NY;
      for (let y = 0; y < yEnd; y++) {
        const d = F[base + y];
        if (d < -0.4 || d > 1.8) continue;
        const p0 = col[A + y],
          p2 = col[C + y];
        const s0 = p0 + (col[Bq + y] - p0) * u,
          s1 = p2 + (col[D + y] - p2) * u;
        let e = s0 + (s1 - s0) * v;
        if (e < 0.5 && e > -0.5) e += fetch3(chip, x * 7 + 11, (gk + y) * h * 9, z * 7) * 0.14;
        if (e < d) {
          F[base + y] = e;
          if (d > 0.05) T[base + y] = 0;
        }
      }
    }
  }
}

function stampShelf(B, o, F, T, K, base, y0, y1, gk, h, pd, cem, tag, kw) {
  const S = SEC,
    y = S[0],
    top = S[1],
    bot = S[2],
    rim = S[3],
    ft = S[5],
    fk = S[6],
    cut = S[7],
    bv = S[12];
  if (rim > pd + 1e-9) return;
  const hc = B[o + 8] + 0.3,
    kc = Math.min(B[o + 4], B[o + 5]);
  for (let n = y0; n <= y1; n++) {
    const idx = base + n,
      d = F[idx];
    if (d < -0.6) continue;
    const ly = (gk + n) * h - y,
      dt = (ly - top) * ft,
      db = (bot - ly) * fk,
      dv = dt > db ? dt : db;
    const px = rim + bv,
      py = dv + bv;
    let e = px > 0 && py > 0 ? Math.sqrt(px * px + py * py) - bv : rim > dv ? rim : dv;
    if (cut > -8) {
      const dc = (cut + (ly / hc) * 0.4) * kc * 0.8;
      if (dc > e) e = dc;
    }
    if (e > pd || e > d + cem) continue;
    if (e < d) {
      T[idx] = tag;
      K[idx] = kw;
    }
    F[idx] = fuse(d, e, cem);
  }
}

function seatPlug(F, idx, s, wy, g, g2) {
  const hy = wy - s[0],
    d = s[1],
    r = s[2],
    out = s[4],
    dn = Math.max(0, -hy);
  F[idx] = fuse(
    F[idx],
    Math.max(hy + (g + 0.02 + g2 * 0.3) * out, d - r - 0.08 - dn * 0.55 + g * 2 + g2 * sstep(0.05, 0.4, dn), -hy - 1.4),
    0.15,
  );
}

function seatOpen(F, idx, s, wy, g, g2) {
  const hy = wy - s[0],
    d = s[1],
    r = s[2],
    out = s[4];
  const open = Math.max(-hy - 0.03 * out, Math.min(d - r * 0.85, s[5] + (g * 1.5 + g2 * s[6]) * out - hy) + s[3]);
  if (-open > F[idx]) F[idx] = -open;
}

function prune(F, S, NY) {
  const n = F.length,
    mark = new Uint8Array(n),
    stack = new Int32Array(n),
    SZ = S * NY;
  let sp = 0;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const b = (j * S + i) * NY,
        m = !i || !j || i === S - 1 || j === S - 1 ? NY : 1;
      for (let y = 0; y < m; y++)
        if (F[b + y] < 0) {
          mark[b + y] = 1;
          stack[sp++] = b + y;
        }
    }
  while (sp) {
    const q = stack[--sp],
      y = q % NY,
      i = ((q - y) / NY) % S;
    if (y > 0 && !mark[q - 1] && F[q - 1] < 0) {
      mark[q - 1] = 1;
      stack[sp++] = q - 1;
    }
    if (y < NY - 1 && !mark[q + 1] && F[q + 1] < 0) {
      mark[q + 1] = 1;
      stack[sp++] = q + 1;
    }
    if (i > 0 && !mark[q - NY] && F[q - NY] < 0) {
      mark[q - NY] = 1;
      stack[sp++] = q - NY;
    }
    if (i < S - 1 && !mark[q + NY] && F[q + NY] < 0) {
      mark[q + NY] = 1;
      stack[sp++] = q + NY;
    }
    if (q >= SZ && !mark[q - SZ] && F[q - SZ] < 0) {
      mark[q - SZ] = 1;
      stack[sp++] = q - SZ;
    }
    if (q < n - SZ && !mark[q + SZ] && F[q + SZ] < 0) {
      mark[q + SZ] = 1;
      stack[sp++] = q + SZ;
    }
  }
  for (let q = 0; q < n; q++) if (F[q] < 0 && !mark[q]) F[q] = 0.05;
}

function weatherRow(P, F, T, K, C, colSand, seats, chip, pore, level, S, NY, gi, gj, gk, h, k1, k2, k3, f1, f2, j) {
  for (let i = 0; i < S; i++) {
    const x = (gi + i) * h,
      z = (gj + j) * h,
      k = j * S + i,
      base = k * NY,
      sy = colSand[k];
    const wr = 0.6 + 0.8 * glook(P.wear, x, z),
      mh = glook(P.macro, x, z);
    surroundAt(P.RM, x, z, C);
    let ap = glook(P.apron, x, z);
    const hasAp = ap > -0.7;
    let apT = 0;
    if (hasAp) {
      const g1 = fetch3(chip, x * 9, 20.5, z * 9),
        g2 = fetch3(pore, x * 6, 40.5, z * 6),
        g3 = level === 0 ? fetch3(chip, x * 19, 5.5, z * 19) : 0;
      apT = 200 + clamp(Math.round(30 - ap * 40 + g2 * 25), 0, 55);
      ap += -g1 * 0.24 + g2 * 0.32 - g3 * 0.1;
    }
    const edge = Math.min(x - REGION.minX, REGION.maxX - x, z - REGION.minZ, REGION.maxZ - z);
    const ew = sstep(0.2, 3.5, edge),
      eh = ew < 1 ? glook(P.edgeH, x, z) + fetch3(pore, x * 4, 1, z * 4) * 0.5 * sstep(0, 1.2, edge) : 0;
    let here = null;
    for (const a of seats) {
      const dx = x - a.x,
        dz = z - a.z,
        d = Math.hypot(dx, dz);
      if (d > 2.6) continue;
      const an = Math.atan2(dz, dx),
        w = 1 + 0.18 * Math.sin(3 * an + a.ph) + 0.1 * Math.sin(5 * an - a.ph);
      const tl = Math.min(1, (a.r + 0.3) / (d || 1));
      const dd = d / w,
        up = 0.5 + 0.5 * ((dx * a.ux + dz * a.uz) / (d || 1)),
        r = a.r;
      (here ||= []).push(
        Float64Array.of(
          a.h + (a.sx * dx + a.sz * dz) * tl,
          dd,
          r,
          4 * sstep(1.2, 2.5, d),
          sstep(r * 0.6, r + 0.1, dd),
          (dd - r * 0.85) * mix(0.6, 1.1, up),
          sstep(r, r + 0.5, dd),
        ),
      );
    }
    const rx = x * 0.8 + z * 0.6,
      rz = z * 0.8 - x * 0.6,
      ax = rx * f1,
      az = rz * f1,
      bx = x * f2,
      bz = z * f2,
      cx = rz * 26,
      cz = rx * 26;
    const ob = P.outer ? glook(P.outer, x, z) : 0,
      bw = ob > 0 ? fetch3(pore, x * 2.3 + 9, 17.5, z * 2.3) : 0;
    const limY = Math.max(sy + 1.5, C[5]),
      slack = 1.4 + (P.spreadOut ? 2.5 * glook(P.spreadOut, x, z) : 0);
    if (!here && !hasAp) {
      for (let y = 0; y < NY; y++) {
        const idx = base + y;
        let d = F[idx];
        if (d >= 0.6) continue;
        const wy = (gk + y) * h;
        if (d > -0.5) {
          if (d < 0.5) {
            let e = fetch3(chip, ax, wy * f1 * 1.25, az) * k1;
            if (k2) e += fetch3(pore, bx, wy * f2, bz) * k2;
            if (k3) e += fetch3(pore, cx, wy * 26, cz) * k3;
            d += e * wr * (K[idx] / 255);
            if (ob > 0) {
              const ph = (wy + bw * 1.6 + x * 0.04) / 1.1,
                fr = ph - Math.floor(ph);
              const saw = fr < 0.8 ? 0.5 - fr / 0.8 : (fr - 0.8) / 0.2 - 0.5;
              d += ob * (0.2 * saw + 0.14 * fetch3(chip, x * 2.6 + 31, wy * 5.5, z * 2.6));
            }
          }
        } else if (wy <= limY) continue;
        if (d < 0.6 && wy > limY) {
          const lim = surfDist(C, mh, wy) - slack;
          if (lim > d) d = lim;
        }
        F[idx] = d;
      }
    } else
      for (let y = 0; y < NY; y++) {
        const idx = base + y,
          wy = (gk + y) * h;
        let d = F[idx];
        if (d > -0.5 && d < 0.5) {
          let e = fetch3(chip, ax, wy * f1 * 1.25, az) * k1;
          if (k2) e += fetch3(pore, bx, wy * f2, bz) * k2;
          if (k3) e += fetch3(pore, cx, wy * 26, cz) * k3;
          d += e * wr * (K[idx] / 255);
          if (ob > 0) {
            const ph = (wy + bw * 1.6 + x * 0.04) / 1.1,
              fr = ph - Math.floor(ph);
            const saw = fr < 0.8 ? 0.5 - fr / 0.8 : (fr - 0.8) / 0.2 - 0.5;
            d += ob * (0.2 * saw + 0.14 * fetch3(chip, x * 2.6 + 31, wy * 5.5, z * 2.6));
          }
        }
        if (d < 0.6 && wy > limY) {
          const lim = surfDist(C, mh, wy) - slack;
          if (lim > d) d = lim;
        }
        if (hasAp) {
          const ad = (wy - sy - ap) * 0.75;
          if (ad < d) {
            if (ad < d - 0.03) T[idx] = apT;
            d = ad;
          }
        }
        F[idx] = d;
        if (here) {
          const g = fetch3(pore, x * 16, wy * 16, z * 16) * 0.07,
            g2 = fetch3(chip, x * 9 + 5, wy * 11, z * 9) * 0.3;
          for (let q = 0; q < here.length; q++) seatPlug(F, idx, here[q], wy, g, g2);
          for (let q = 0; q < here.length; q++) seatOpen(F, idx, here[q], wy, g, g2);
        }
      }
    if (ew < 1) for (let y = 0; y < NY; y++) F[base + y] = mix(((gk + y) * h - eh) * 0.8, F[base + y], ew);
  }
}
