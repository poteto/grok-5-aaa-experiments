import { noise, hash, clamp, mix, sstep, Rng } from '../../corals/util.js';
import { slimLimbs } from '../../monument/cover-fine.js';
import { planCrowd, seatIn, growCrowd } from './crowd.js';

const C = { f1: 0, f2: 0, id: 0, dx: 0, dy: 0, dz: 0 };

const CP = new Float64Array(27 * 3),
  CH = new Uint32Array(27);
let ci = NaN,
  cj = NaN,
  ck = NaN,
  cs = NaN;
function cells(x, y, z, salt) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  if (i !== ci || j !== cj || k !== ck || salt !== cs) {
    ci = i;
    cj = j;
    ck = k;
    cs = salt;
    let q = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++, q++) {
          const h = hash(i + a + salt, j + b, k + c);
          CH[q] = h;
          CP[q * 3] = i + a + 0.15 + ((h & 1023) / 1023) * 0.7;
          CP[q * 3 + 1] = j + b + 0.15 + (((h >>> 10) & 1023) / 1023) * 0.7;
          CP[q * 3 + 2] = k + c + 0.15 + (((h >>> 20) & 1023) / 1023) * 0.7;
        }
  }
  let f1 = 9,
    f2 = 9,
    best = -1;
  for (let q = 0; q < 27; q++) {
    const dx = x - CP[q * 3],
      dy = y - CP[q * 3 + 1],
      dz = z - CP[q * 3 + 2];
    const d = dx * dx + dy * dy + dz * dz;
    if (d < f1) {
      f2 = f1;
      f1 = d;
      best = q;
    } else if (d < f2) f2 = d;
  }
  if (best >= 0) {
    C.id = CH[best];
    C.dx = x - CP[best * 3];
    C.dy = y - CP[best * 3 + 1];
    C.dz = z - CP[best * 3 + 2];
  }
  C.f1 = Math.sqrt(f1);
  C.f2 = Math.sqrt(f2);
  return C;
}

const HS = 1 << 15,
  HM = HS - 1,
  NF = 7;
const HK = new Float64Array(HS),
  HSt = new Int32Array(HS);
const HV = new Float64Array(HS * NF);
let hstamp = 0,
  hn = 0;

function makeField(seed, mantle, rough = 0) {
  const salt = (seed | 0) % 7919,
    ph = (salt % 97) + 0.5,
    sc = mantle ? 1.0 : 1.3 - 0.3 * rough;
  const G = 0.1;
  hstamp++;
  hn = 0;
  const fill = (i, j, k, T, o) => {
    const x = i * G,
      y = j * G,
      z = k * G;
    const w = 0.3 * noise(x * 1.2 + ph, y * 1.2, z * 1.2);
    const c = cells(x / sc + w, y / sc + w * 0.5, z / sc - w, salt);
    const h = (hash(c.id, 17, 3) & 1023) / 1023,
      edge = sstep(0.02, 0.5, c.f2 - c.f1);
    const gap = sstep(0.35, 0.6, noise(x * 1.4 + ph, y * 1.4 + 5, z * 1.4));
    T[o] = mix(0.8 - 0.3 * rough, 0.95 + 0.15 * h - rough * 0.3 * (1 - h), edge) * (1 - 0.2 * gap);
    T[o + 1] = mix(0.75 - 0.1 * rough, 1.12, edge) * (1 - 0.2 * gap) * mix(0.98 - 0.1 * rough, 1.08, h);
    T[o + 2] = c.dx;
    T[o + 3] = c.dy;
    T[o + 4] = c.dz;
    T[o + 5] = gap;
    T[o + 6] = (h - 0.4) * 0.32 * edge - (1 - edge) * 0.06 - gap * 0.08;
  };
  const Q = new Float64Array(8 * NF);
  const node = (i, j, k, out) => {
    const key = ((i + 2048) * 4096 + (j + 2048)) * 4096 + (k + 2048);
    let s = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & HM;
    while (HSt[s] === hstamp) {
      if (HK[s] === key) {
        const o = s * NF;
        Q[out] = HV[o];
        Q[out + 1] = HV[o + 1];
        Q[out + 2] = HV[o + 2];
        Q[out + 3] = HV[o + 3];
        Q[out + 4] = HV[o + 4];
        Q[out + 5] = HV[o + 5];
        Q[out + 6] = HV[o + 6];
        return;
      }
      s = (s + 1) & HM;
    }
    fill(i, j, k, Q, out);
    if (hn > HS * 0.7) return;
    hn++;
    HSt[s] = hstamp;
    HK[s] = key;
    const o = s * NF;
    for (let q = 0; q < NF; q++) HV[o + q] = Q[out + q];
  };
  const O = new Float64Array(7);
  let li = NaN,
    lj = NaN,
    lk = NaN;
  return (x, y, z, part = 0) => {
    const gx = x / G,
      gy = y / G,
      gz = z / G,
      i = Math.floor(gx),
      j = Math.floor(gy),
      k = Math.floor(gz),
      u = gx - i,
      v = gy - j,
      w = gz - k;
    if (i !== li || j !== lj || k !== lk) {
      li = i;
      lj = j;
      lk = k;
      for (let c = 0; c < 8; c++) node(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2), c * NF);
    }
    const u0 = 1 - u,
      v0 = 1 - v,
      w0 = 1 - w;
    const a00 = u0 * v0,
      a10 = u * v0,
      a01 = u0 * v,
      a11 = u * v;
    const w1 = a00 * w0,
      w2 = a10 * w0,
      w3 = a01 * w0,
      w4 = a11 * w0,
      w5 = a00 * w,
      w6 = a10 * w,
      w7 = a01 * w,
      w8 = a11 * w;
    if (part !== 2)
      O[0] = 0 + Q[0] * w1 + Q[7] * w2 + Q[14] * w3 + Q[21] * w4 + Q[28] * w5 + Q[35] * w6 + Q[42] * w7 + Q[49] * w8;
    O[1] = 0 + Q[1] * w1 + Q[8] * w2 + Q[15] * w3 + Q[22] * w4 + Q[29] * w5 + Q[36] * w6 + Q[43] * w7 + Q[50] * w8;
    if (part === 1) return O;
    O[2] = 0 + Q[2] * w1 + Q[9] * w2 + Q[16] * w3 + Q[23] * w4 + Q[30] * w5 + Q[37] * w6 + Q[44] * w7 + Q[51] * w8;
    O[3] = 0 + Q[3] * w1 + Q[10] * w2 + Q[17] * w3 + Q[24] * w4 + Q[31] * w5 + Q[38] * w6 + Q[45] * w7 + Q[52] * w8;
    O[4] = 0 + Q[4] * w1 + Q[11] * w2 + Q[18] * w3 + Q[25] * w4 + Q[32] * w5 + Q[39] * w6 + Q[46] * w7 + Q[53] * w8;
    if (part === 0)
      O[5] = 0 + Q[5] * w1 + Q[12] * w2 + Q[19] * w3 + Q[26] * w4 + Q[33] * w5 + Q[40] * w6 + Q[47] * w7 + Q[54] * w8;
    O[6] = 0 + Q[6] * w1 + Q[13] * w2 + Q[20] * w3 + Q[27] * w4 + Q[34] * w5 + Q[41] * w6 + Q[48] * w7 + Q[55] * w8;
    return O;
  };
}

let FIELD = null,
  MANTLE = true,
  ROUGH = 0,
  PARTS = null;

export const GIANT_HABIT = {
  on: true,
  reach: 13,
  part: 1.6,
  fuse: 0.95,
  builds: {
    dense: {
      sp: 0.9,
      r: 1.0,
      len: 0.95,
      dome: 0.5,
      jit: 0.5,
      wob: 0.5,
      grp: 0.75,
      forks: 1.15,
      taper: 0.08,
      knob: 0.12,
    },
    finger: {
      sp: 1.15,
      r: 1.2,
      len: 1.2,
      taper: 0.15,
      forks: 0.7,
      jit: 0.5,
      wob: 0.5,
      splay: 1.25,
      grp: 0.75,
      knob: 0.16,
      segs: 1,
      sides: 1,
    },
    tuft: { grp: 1.3, fan: 1.25, clump: 1.35, forks: 1.4, len: 1.2, knob: 0.14 },
    forked: { sp: 1.15, len: 1.35, forks: 1.8, fl: 1.2, out: 1.15, core: 0.95, segs: 1 },
  },
};
export function patchHabit(s) {
  if (!PARTS) return null;
  let best = PARTS[0],
    bd = 1e9;
  for (const p of PARTS) {
    const d = (p.x - s.x) ** 2 + (p.y - s.y) ** 2 + (p.z - s.z) ** 2;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
function partsOf(S, E) {
  const r = new Rng(S.seed + 808),
    n = clamp(Math.round(((E.R * 2) / GIANT_HABIT.part) ** 2 * 0.6), 3, 6),
    P5 = new Float64Array(5),
    out = [];
  const names = Object.keys(GIANT_HABIT.builds)
    .map((k) => [r.next(), k])
    .sort((a, b) => a[0] - b[0])
    .map((e) => e[1]);
  const a0 = r.range(0, 6.28);
  for (let k = 0; k < n; k++) {
    E.point(a0 + k * 2.4, k === 0 ? 0.15 : 0.45 + 0.3 * r.next(), P5);
    out.push({
      x: P5[0],
      y: P5[1],
      z: P5[2],
      V: GIANT_HABIT.builds[names[k % names.length]],
      kin: 9000 + k + (S.seed % 1000) * 8,
    });
  }
  return out;
}

export function shapePatch(M, s, g) {
  const v0 = M.nv,
    i0 = M.ni;
  const r = g.stock();
  if (!FIELD) return r;
  const F = M.F,
    S = M.S,
    U = M.U,
    I = M.I;
  const ax = s.ax,
    ay = s.ay,
    az = s.az;
  if (!MANTLE) {
    for (let i = v0; i < M.nv; i++) {
      const o = i * 8,
        h = (F[o] - s.x) * ax + (F[o + 1] - s.y) * ay + (F[o + 2] - s.z) * az;
      const f = FIELD(F[o] - ax * h, F[o + 1] - ay * h, F[o + 2] - az * h, 1);
      if (S[i * 32 + 15] > 0 && h > 0) {
        const e = h * (f[0] - 1) * (ROUGH ? 1.2 : 0.7);
        F[o] += ax * e;
        F[o + 1] += ay * e;
        F[o + 2] += az * e;
      }
      U[i * 32 + 20] = Math.min(255, U[i * 32 + 20] * f[1]);
    }
    return r;
  }
  let t = i0,
    lead = null;
  while (t < M.ni) {
    let a = I[t],
      b = a,
      k = t;
    const t0 = t;
    for (; k < M.ni; k += 3) {
      const x = I[k],
        y = I[k + 1],
        z = I[k + 2],
        m0 = Math.min(x, y, z),
        m1 = Math.max(x, y, z);
      if (k > t0 && m0 > b) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    t = k;
    if (S[a * 32 + 15] <= 0) {
      for (let i = a; i <= b; i++) {
        const f = FIELD(F[i * 8], F[i * 8 + 1], F[i * 8 + 2]);
        U[i * 32 + 20] = Math.min(255, U[i * 32 + 20] * f[1] * (1 - 0.3 * f[5]));
      }
      continue;
    }
    const sides = clamp(I[t0 + 2] - I[t0] - 1, 3, 12);
    let bx = 0,
      by = 0,
      bz = 0;
    for (let i = 0; i < sides; i++) {
      bx += F[(a + i) * 8];
      by += F[(a + i) * 8 + 1];
      bz += F[(a + i) * 8 + 2];
    }
    bx /= sides;
    by /= sides;
    bz /= sides;
    let L = lead;
    if (!L || Math.hypot(bx - L.x, by - L.y, bz - L.z) > L.r) {
      const f = FIELD(bx, by, bz, 1);
      const ex = F[b * 8] - bx,
        ey = F[b * 8 + 1] - by,
        ez = F[b * 8 + 2] - bz;
      L = lead = { x: bx, y: by, z: bz, r: Math.hypot(ex, ey, ez) * (MANTLE ? 0.75 : 1.0), k: f[0], sh: f[1] };
    }
    for (let i = a; i <= b; i++) {
      const o = i * 8,
        h = (F[o] - L.x) * ax + (F[o + 1] - L.y) * ay + (F[o + 2] - L.z) * az;
      if (h > 0) {
        const e = h * (L.k - 1);
        F[o] += ax * e;
        F[o + 1] += ay * e;
        F[o + 2] += az * e;
      }
      U[i * 32 + 20] = Math.min(255, U[i * 32 + 20] * L.sh);
    }
  }
  return r;
}

export function growGiantThicket(M, S, rng, res, E, stock) {
  const T = stock.tools,
    K = stock.K;
  if (!E || !K.grow) return false;
  MANTLE = !!K.fuse;
  ROUGH = S.o.rough || 0;
  FIELD = makeField(S.seed, MANTLE, ROUGH);
  const v0 = M.nv,
    i0 = M.ni;
  res.regrow = { giant: S.kind, shape: 1 };
  PARTS = GIANT_HABIT.on && MANTLE && S.o.seen < GIANT_HABIT.reach ? partsOf(S, E) : null;
  if (PARTS) {
    res.regrow.fuse = GIANT_HABIT.fuse;
    res.parts = [];
  }
  const crowd = planCrowd(S, E, K);
  if (crowd) {
    res.parts = [crowd.base];
    res.seatIn = (x, y, z, h, pr) => seatIn(crowd, x, y, z, h, pr);
  }
  T.thicket(M, S, rng, res, E);
  PARTS = null;
  const F = M.F,
    U = M.U,
    B = M.S,
    H2 = M.H,
    b = stock.b,
    c = E.c;
  const cx = c[0],
    cy = c[1],
    cz = c[2],
    mk = MANTLE ? 1 : 0.8,
    x0 = b[0] - 0.15,
    y0 = b[1] - 0.15,
    z0 = b[2] - 0.15,
    x1 = b[3] + 0.2,
    y1 = b[4] + 0.2,
    z1 = b[5] + 0.2;
  for (let i = v0; i < M.nv; i++) {
    const o = i * 8,
      q = i * 32,
      X = F[o],
      Y = F[o + 1],
      Z = F[o + 2];
    let dx = X - cx,
      dy = Y - cy,
      dz = Z - cz;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const ab = E.above(X, Y, Z);
    const f = FIELD(X - dx * ab, Y - dy * ab, Z - dz * ab, 2);
    const lift = f[6] * mk * sstep(0.0, 0.35, E.lift(X, Y, Z) - Math.max(0, ab));
    F[o] += dx * lift;
    F[o + 1] += (dy + 0.3) * lift;
    F[o + 2] += dz * lift;
    if (B[q + 15] > 0) {
      const pk = H2[i * 16 + 9];
      if (pk & 4096) H2[i * 16 + 9] = (pk & ~4095) | Math.round(clamp(((pk & 4095) / 4095) * f[1], 0, 1) * 4095);
      const nx = B[q + 24] / 127 + f[2] * 0.8,
        ny = B[q + 25] / 127 + f[3] * 0.4,
        nz = B[q + 26] / 127 + f[4] * 0.8,
        n = Math.hypot(nx, ny, nz) || 1;
      M.setQ(i, nx / n, ny / n, nz / n);
    } else U[q + 20] = Math.min(255, U[q + 20] * mix(1, f[1], 0.7));
    F[o] = clamp(F[o], x0, x1);
    F[o + 1] = clamp(F[o + 1], y0, y1);
    F[o + 2] = clamp(F[o + 2], z0, z1);
  }
  if (ROUGH) {
    slimLimbs(M, i0, M.ni, 1 - 0.25 * ROUGH);
    const n = Math.min(res.maxParts, res.recs.length / 12);
    for (let k = 1; k < n; k++) {
      const o = k * 12,
        x = res.recs[o],
        y = res.recs[o + 1],
        z = res.recs[o + 2];
      const a = noise(x * 0.7 + 3.1, y * 0.7, z * 0.7),
        b = noise(x * 0.6, y * 0.6 + 8.3, z * 0.6);
      res.look(k, { gain: 0.94 + 0.2 * a, warm: 0.3 * b, cool: -0.06 - 0.1 * Math.abs(b), tip: 0.85 });
    }
  }
  if (crowd) growCrowd(crowd, M, S, res, E, K);
  FIELD = null;
  ROUGH = 0;
  return true;
}
