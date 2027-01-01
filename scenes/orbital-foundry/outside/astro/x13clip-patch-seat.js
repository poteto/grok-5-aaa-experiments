import { mat } from './math.js';
export const SEAT = { clear: 0.001, follow: 1, press: 0.6, fall: 0.035 };
const SHAPE = [
  { g: 'uarmSeatL', bone: 'uarmL', piece: 'armL', side: 0, sg: 1, x: 0.113, k: 5.5, hy: 0.029, hz: 0.05, round: false },
  {
    g: 'uarmSeatR',
    bone: 'uarmR',
    piece: 'armR',
    side: 1,
    sg: -1,
    x: 0.114,
    k: 4.5,
    hy: 0.045,
    hz: 0.045,
    round: true,
  },
];
const CY = -0.06;
const sm = (a, b, v) => {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
/*                                                                                     */
export function seatGroups(model, soft) {
  const seats = {};
  for (const S of SHAPE) {
    const seg = soft.segs.find((s) => s.piece === S.piece);
    if (!seg?.L || !seg.prep) continue;
    let any = false;
    for (const p of model.parts)
      if (p.group === S.bone && (p.zone === 'flag' || p.zone === 'patch')) {
        p.group = S.g;
        any = true;
      }
    if (any) seats[S.g] = seatFor(seg, S);
  }
  return seats;
}

class SeatL {
  constructor(f, p) {
    this.f = f;
    this.p = p;
    this.m = null;
  }
}
const GET = {};
for (const S of SHAPE)
  GET[S.g] = {
    enumerable: true,
    configurable: true,
    get() {
      const s = this[KEY[S.g]];
      return (s.m ||= s.f(s.p).M);
    },
  };
const KEY = { uarmSeatL: Symbol('seatL'), uarmSeatR: Symbol('seatR') };
/*                          */
export function seatGroup(seats, G, g, pose) {
  const f = seats?.[g];
  if (!f) {
    const b = pose.B[g];
    G[g] = mat(b.q, b.p);
    return;
  }
  G[KEY[g]] = new SeatL(f, pose);
  Object.defineProperty(G, g, GET[g]);
}
/*                                                 */
const outside = (S, y, z) => {
  if (S.round) return Math.sqrt(y * y + z * z) - S.hy;
  const a = Math.abs(y) - S.hy,
    b = Math.abs(z) - S.hz;
  return a > 0 && b > 0 ? Math.sqrt(a * a + b * b) : a > b ? a : b;
};
export function seatFor(seg, S) {
  if (typeof S === 'number') S = SHAPE[S];
  const { cols, rows, off, gain } = seg,
    [L0, L1, L2] = seg.L,
    sw = seg.swell ?? 0.002,
    sg = S.sg;
  const c0 = Math.round((sg > 0 ? 0.25 : 0.75) * cols),
    span = Math.ceil((1.15 / (2 * Math.PI)) * cols);
  const J = [];
  for (let j = 0; j < rows; j++) if (seg.S[j] > -CY - S.hy - 0.08 && seg.S[j] < -CY + S.hy + 0.07) J.push(j);
  const nc = 2 * span + 1,
    nr = J.length,
    n = nr * nc,
    jEnd = J[nr - 1];
  const col = Int32Array.from({ length: nc }, (_, c) => (c0 + c - span + cols) % cols);
  const chord = (2 * Math.PI * 0.11) / cols,
    rowH = (seg.S[jEnd] - seg.S[J[0]]) / (nr - 1);
  const sag = (S.k * chord * chord) / 4,
    clear = SEAT.clear + sag;
  const step = rowH < 0.01 ? 2 : 1,
    fspan = Math.min(span, Math.ceil((0.85 / (2 * Math.PI)) * cols)),
    fnc = 2 * fspan + 1;
  const FJ = J.filter((j, r) => seg.S[j] > -CY - S.hy - 0.035 && seg.S[j] < -CY + S.hy + 0.035 && r % step === 0);
  const fnr = FJ.length,
    fn = fnr * fnc;
  const K = new Int32Array(fn),
    R0 = new Float64Array(fn);
  for (let r = 0; r < fnr; r++)
    for (let c = 0; c < fnc; c++) {
      const k = (K[r * fnc + c] = FJ[r] * cols + col[span + c - fspan]);
      R0[r * fnc + c] = Math.sqrt(off[k * 3] ** 2 + off[k * 3 + 1] ** 2) || 1e-6;
    }
  let r0 = 0;
  while (r0 < fnr - 2 && seg.S[FJ[r0 + 1]] < -CY) r0++;
  const t0 = (-CY - seg.S[FJ[r0]]) / (seg.S[FJ[r0 + 1]] - seg.S[FJ[r0]]);
  const P = new Float64Array(fn * 3),
    G3 = new Float64Array(fn * 2);
  const F = { c: [0, 0, 0], x: [1, 0, 0], z: [0, 0, 1], y: [0, 1, 0], dir: [0, 0] };
  const cache = [],
    NK = 20,
    key = new Float64Array(NK);
  let next = 0;
  const fit = (pose) => {
    const b = pose.B[S.bone],
      A = pose.arm[S.side];
    let q = 0;
    for (let i = 0; i < 4; i++) {
      key[q++] = b.q[i];
      key[q++] = A.q1[i];
    }
    for (let i = 0; i < 3; i++) {
      key[q++] = b.p[i];
      key[q++] = A.sh[i];
      key[q++] = A.el[i];
      key[q++] = A.wr[i];
    }
    for (let h = 0; h < cache.length; h++) {
      const e = cache[h],
        ck = e.key;
      let i = 0;
      while (i < NK && ck[i] === key[i]) i++;
      if (i === NK) return e;
    }
    const e = solve(pose);
    e.key = Float64Array.from(key);
    cache[next] = e;
    next = (next + 1) & 7;
    return e;
  };
  function solve(pose) {
    const b = pose.B[S.bone],
      B = mat(b.q, b.p);
    const st = seg.prep(pose, seg),
      w1 = st.w1 ?? 0,
      w2 = st.w2 ?? 0;
    const b0 = B[0] * sg,
      b1 = B[1] * sg,
      b2 = B[2] * sg,
      b4 = B[4],
      b5 = B[5],
      b6 = B[6],
      b8 = B[8],
      b9 = B[9],
      b10 = B[10];
    for (let r = 0; r < fnr; r++) {
      const j = FJ[r];
      F.comp = 0;
      F.amp = 1;
      F.scale = 1;
      F.bulge = 0;
      F.sx = 1;
      F.sz = 1;
      F.shear = 0;
      F.taut = 0;
      F.stretch = 0;
      seg.frame(pose, seg.S[j], F, st, j);
      const cx = F.c[0] - B[12],
        cy = F.c[1] - B[13],
        cz = F.c[2] - B[14],
        X = F.x,
        Z = F.z;
      const ox = b0 * cx + b1 * cy + b2 * cz,
        oy = b4 * cx + b5 * cy + b6 * cz - CY,
        oz = b8 * cx + b9 * cy + b10 * cz;
      const ax = (b0 * X[0] + b1 * X[1] + b2 * X[2]) * F.sx,
        ay = (b4 * X[0] + b5 * X[1] + b6 * X[2]) * F.sx,
        az = (b8 * X[0] + b9 * X[1] + b10 * X[2]) * F.sx;
      const zx = (b0 * Z[0] + b1 * Z[1] + b2 * Z[2]) * F.sz,
        zy = (b4 * Z[0] + b5 * Z[1] + b6 * Z[2]) * F.sz,
        zz = (b8 * Z[0] + b9 * Z[1] + b10 * Z[2]) * F.sz;
      const dx = F.dir[0],
        dz = F.dir[1],
        amp = F.amp,
        sc = F.scale,
        bu = F.bulge,
        sr = F.stretch;
      for (let c = 0, i = r * fnc; c < fnc; c++, i++) {
        const k = K[i],
          px = off[k * 3],
          pz = off[k * 3 + 1],
          rr0 = R0[i],
          side = Math.abs((px * dx + pz * dz) / rr0);
        const d =
          (L0[k] + L1[k] * w1 + L2[k] * w2) * amp + gain[k] * sw + off[k * 3 + 2] + (bu * (1 - side) + sr * side) * rr0;
        const rr = sc + d / rr0,
          qx = px * rr,
          qz = pz * rr;
        P[i * 3] = ox + ax * qx + zx * qz;
        P[i * 3 + 1] = oy + ay * qx + zy * qz;
        P[i * 3 + 2] = oz + az * qx + zz * qz;
      }
    }
    const m0 = (r0 * fnc + fspan) * 3,
      m1 = m0 + fnc * 3;
    const oy = (P[m0 + 1] * (1 - t0) + P[m1 + 1] * t0) * SEAT.follow,
      oz = (P[m0 + 2] * (1 - t0) + P[m1 + 2] * t0) * SEAT.follow;
    let by = 0,
      bz = 0;
    const limY = S.hy + 0.02,
      limZ = S.hz + 0.02;
    for (let it = 0; ; it++) {
      let nx = 1,
        ny = -by,
        nz = -bz;
      const nl = 1 / Math.sqrt(1 + ny * ny + nz * nz);
      nx *= nl;
      ny *= nl;
      nz *= nl;
      let yx = -nx * ny,
        yy = 1 - ny * ny,
        yz = -nz * ny;
      const yl = 1 / Math.sqrt(yx * yx + yy * yy + yz * yz);
      yx *= yl;
      yy *= yl;
      yz *= yl;
      const zx = ny * yz - nz * yy,
        zy = nz * yx - nx * yz,
        zz = nx * yy - ny * yx;
      let s0 = 0,
        sy = 0,
        sz = 0,
        syy = 0,
        szz = 0,
        syz = 0,
        sd = 0,
        sdy = 0,
        sdz = 0,
        cnt = 0,
        top = -1;
      for (let i = 0; i < fn; i++) {
        const X = P[i * 3] - S.x,
          Y = P[i * 3 + 1] - oy,
          Z = P[i * 3 + 2] - oz;
        const y = X * yx + Y * yy + Z * yz;
        if (y > limY || y < -limY) continue;
        const z = X * zx + Y * zy + Z * zz;
        if (z > limZ || z < -limZ) continue;
        const w = 1 - sm(0, 0.02, outside(S, y, z));
        if (w <= 0) continue;
        const d = X * nx + Y * ny + Z * nz + S.k * z * z;
        s0 += w;
        sy += w * y;
        sz += w * z;
        syy += w * y * y;
        szz += w * z * z;
        syz += w * y * z;
        sd += w * d;
        sdy += w * d * y;
        sdz += w * d * z;
        G3[cnt * 2] = d;
        G3[cnt * 2 + 1] = w;
        cnt++;
        if (d > top) top = d;
      }
      if (s0 < 1) return { M: B, ok: false };
      const my = sy / s0,
        mz = sz / s0,
        md = sd / s0;
      if (it < 2) {
        const cyy = syy / s0 - my * my + 1e-9,
          czz = szz / s0 - mz * mz + 1e-9,
          cyz = syz / s0 - my * mz;
        const cdy = sdy / s0 - md * my,
          cdz = sdz / s0 - md * mz,
          det = cyy * czz - cyz * cyz;
        by += (cdy * czz - cdz * cyz) / det;
        bz += (cdz * cyy - cdy * cyz) / det;
        continue;
      }
      let hs = 0,
        hw = 0;
      for (let i = 0; i < cnt; i++) {
        const w = G3[i * 2 + 1] * Math.exp((G3[i * 2] - top) / 0.0015);
        hs += w * G3[i * 2];
        hw += w;
      }
      const hi = hs / hw;
      const a = hi - (hi - md) * SEAT.press + SEAT.clear + 0.0005;
      const A0 = [nx, sg * ny, sg * nz],
        A1 = [sg * yx, yy, yz],
        A2 = [sg * zx, zy, zz];
      const tgt = [sg * (S.x + nx * a), CY + oy + ny * a, oz + nz * a];
      const M = new Float32Array(16),
        c = [0, 0, 0],
        x = [0, 0, 0],
        y = [0, 0, 0],
        z = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const u = B[i],
          v = B[4 + i],
          w = B[8 + i];
        M[i] = u * A0[0] + v * A0[1] + w * A0[2];
        M[4 + i] = u * A1[0] + v * A1[1] + w * A1[2];
        M[8 + i] = u * A2[0] + v * A2[1] + w * A2[2];
        c[i] = u * tgt[0] + v * tgt[1] + w * tgt[2] + B[12 + i];
        M[12 + i] = c[i] - M[i] * sg * S.x - M[4 + i] * CY;
        x[i] = M[i] * sg;
        y[i] = M[4 + i];
        z[i] = M[8 + i];
      }
      M[15] = 1;
      return { M, ok: true, c, x, y, z, k: S.k, hy: S.hy, hz: S.hz, round: S.round, clear };
    }
  }
  const D = new Float64Array(n),
    D2 = new Float64Array(n),
    E = new Float64Array(n),
    Wt = new Int8Array(n),
    fix = new Uint8Array(n);
  const under = (z) => {
    const a = Math.abs(z),
      o = a > S.hz ? a - S.hz : 0,
      q = a - o;
    return -S.k * (q * q + 2 * S.hz * o + 1.6 * o * o) - clear;
  };
  const hold = Math.min(0.02, 0.6 * Math.max(chord, rowH)),
    fall = SEAT.fall,
    steps = Math.ceil(fall / Math.min(chord, rowH)) + 1;
  const post0 = seg.post;
  seg.post = (pose, O, o0, Fr, st, j) => {
    if (post0) post0(pose, O, o0, Fr, st, j);
    if (j !== jEnd) return;
    const s = fit(pose);
    if (!s.ok) return;
    const [cx, cy, cz] = s.c,
      [nx, ny, nz] = s.x,
      [yx, yy, yz] = s.y,
      [zx, zy, zz] = s.z;
    for (let r = 0, i = 0; r < nr; r++)
      for (let c = 0; c < nc; c++, i++) {
        const o = (seg.base + J[r] * seg.W + col[c]) * 3,
          X = O[o] - cx,
          Y = O[o + 1] - cy,
          Z = O[o + 2] - cz;
        const z = X * zx + Y * zy + Z * zz,
          e = (E[i] = outside(S, X * yx + Y * yy + Z * yz, z));
        fix[i] = e <= hold ? 1 : 0;
        D[i] = fix[i] ? under(z) - (X * nx + Y * ny + Z * nz) : 0;
        Wt[i] = fix[i];
      }
    for (let it = 0; it < steps; it++) {
      for (let r = 1; r < nr - 1; r++)
        for (let c = 1; c < nc - 1; c++) {
          const i = r * nc + c;
          D2[i] = D[i];
          if (fix[i] || E[i] > hold + fall) continue;
          let t = 0,
            w = 0,
            q;
          q = i - 1;
          if (Wt[q] > 0) {
            t += D[q];
            w++;
          }
          q = i + 1;
          if (Wt[q] > 0) {
            t += D[q];
            w++;
          }
          q = i - nc;
          if (Wt[q] > 0) {
            t += D[q];
            w++;
          }
          q = i + nc;
          if (Wt[q] > 0) {
            t += D[q];
            w++;
          }
          if (w > 0) {
            D2[i] = t / w;
            if (Wt[i] === 0) Wt[i] = -1;
          }
        }
      for (let r = 1; r < nr - 1; r++)
        for (let c = 1; c < nc - 1; c++) {
          const i = r * nc + c;
          D[i] = D2[i];
          if (Wt[i] < 0) Wt[i] = 1;
        }
    }
    for (let r = 1; r < nr - 1; r++)
      for (let c = 1; c < nc - 1; c++) {
        const i = r * nc + c,
          e = E[i];
        if (e > hold + fall || !D[i]) continue;
        const d = D[i] * (1 - sm(hold, hold + fall, e)) * sm(0, 2, Math.min(c, nc - 1 - c, r, nr - 1 - r));
        const o = (seg.base + J[r] * seg.W + col[c]) * 3;
        O[o] += d * nx;
        O[o + 1] += d * ny;
        O[o + 2] += d * nz;
      }
  };
  seg.seat = (pose) => {
    const s = fit(pose);
    return s.ok ? s : null;
  };
  return fit;
}
