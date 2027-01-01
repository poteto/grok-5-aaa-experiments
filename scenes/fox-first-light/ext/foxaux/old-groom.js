import { add, sub, mul, mad, dot, cross, len, dist, norm, mix, mix3, clamp, ss, gs, noise, g3 } from './v3.js';
import { landmarks, makeMarks, MARK_DEF } from './old-groom-marks.js';

export const DEF = {
  ...MARK_DEF,
  fullness: 0.85,
  ruff: 1,
  length: 1,
  regrow: 1,
  flow: 0.75,
  sweep: 1,
  droop: 1,
  loose: 1,
  clump: 1,
  cover: 1,
  weave: 0.65,
  neck: 1,
  faceShade: 0.6,
  duskStops: 1.3,
  hostEdge: 0.35,
  hostRing: 0.5,
  hostSock: 0.6,
  hostRuff: 0.3,
  hostBlend: 0.35,
  onStock: 0,
};
export const VARIANTS = {
  a: {},
  b: {
    whiteH: -3,
    whiteReach: -5,
    border: 0.75,
    dusk: 1.25,
    tear: 1.25,
    rust: 1.25,
    fullness: 0.8,
    length: 0.9,
    sweep: 1.2,
    buff: 0.75,
    grizzle: 0.7,
    droop: 0.85,
    duskStops: 1.6,
  },
};

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const satOf = (r, g, b) => {
  const mx = Math.max(r, g, b, 1e-4);
  return (mx - Math.min(r, g, b)) / mx;
};
const whiteOf = (r, g, b) => (1 - ss(0.3, 0.7, satOf(r, g, b))) * ss(0.12, 0.25, lum(r, g, b));
function hsh(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
const rnd = (s, k) => hsh(Math.imul(s + 1, 0x9e3779b1) + k * 7919);
const h3 = (x, y, z, s) =>
  hsh(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(s + 1, 2654435761));

const REG = {
  muzzle: 6,
  bridge: 6,
  pad: 6.5,
  brow: 10,
  crown: 15,
  cheek: 24,
  ruff: 34,
  chin: 7,
  jaw: 12,
  throat: 26,
  nape: 28,
  socket: 6,
};
const RN = Object.keys(REG);

function ownRegion(K) {
  const E = K.emid,
    M = K.ntip[0] - E[0];
  return (u, v, w) => {
    const aw = Math.abs(w),
      t = (u - E[0]) / M,
      lip = K.lipV(Math.max(u, K.corner[0])),
      below = ss(lip + 2, lip - 6, v),
      fwd = ss(0.1, 0.35, t);
    return {
      muzzle: fwd * (1 - below),
      chin: ss(0.45, 0.7, t) * below,
      jaw: ss(-0.5, -0.2, t) * (1 - ss(0.5, 0.7, t)) * below,
      socket: (1 - ss(K.elen * 0.5, K.elen * 1.1, Math.hypot(u - E[0], (v - E[1]) * 1.4))) * ss(8, 14, aw),
      brow: gs(u, E[0] - 2, 16) * gs(v, E[1] + 12, 9),
      crown: ss(E[0] + 5, E[0] - 15, u) * ss(E[1] + 8, E[1] + 18, v),
      cheek: gs(u, E[0] - 20, 20) * gs(v, E[1] - 20, 18) * ss(18, 28, aw),
      ruff: gs(u, E[0] - 50, 28) * gs(v, E[1] - 22, 32) * ss(18, 32, aw),
      throat: ss(lip - 10, lip - 28, v) * ss(E[0], E[0] - 30, u),
      nape: ss(K.ear[0], K.ear[0] - 25, u) * ss(lip + 20, lip + 40, v),
    };
  };
}

function makeFlow(K, P) {
  const E = K.emid,
    M = K.ntip[0] - E[0],
    back = Math.max(30, E[0] - K.ear[0]);
  return (u, v, w) => {
    const t = (u - E[0]) / M,
      lip = K.lipV(Math.max(u, K.corner[0]));
    let fu = -1,
      fv = 0.05,
      fw = 0;
    fw += 0.1 * ss(0.05, 0.4, t) * ss(2, 10, w);
    const brow = gs(u, E[0] + 4, 20) * ss(E[1] - 2, E[1] + 10, v) * (1 - ss(E[1] + 22, E[1] + 34, v));
    fv += 0.45 * brow;
    fw += 0.2 * brow * ss(4, 20, w);
    const ch = ss(E[0] + 20, E[0] - 10, u) * ss(E[1] + 14, E[1] - 4, v);
    const lowc = ss(E[1] + 5, lip - 15, v),
      rear = ss(E[0], E[0] - back, u);
    fv -= ch * (0.1 + 0.3 * lowc + 0.15 * rear) * P.droop;
    fw += ch * 0.3 * clamp(1.5 - P.sweep, 0, 1.5) + ch * 0.05;
    const ex = u - E[0],
      ey = v - E[1],
      R = K.elen * 0.7;
    const q = Math.hypot(ex / 1.3, ey * 1.3) / R,
      near = Math.exp(-q * q * 0.7) * ss(6, 14, w);
    if (near > 0.01) {
      const sgn = clamp((ey + 1) / 4, -1, 1);
      fv += near * sgn * (0.8 * clamp(ex / R, -0.6, 1) + 0.15);
      fw += near * 0.2;
    }
    const th = ss(lip - 12, lip - 40, v) * ss(E[0] + 30, E[0] - 10, u);
    fv = mix(fv, -1.2, th);
    fu = mix(fu, -0.6, th);
    const ax = u - K.ear[0],
      ay = v - K.ear[1],
      ar = Math.hypot(ax, ay) / (K.earW * 0.6),
      en = Math.exp(-ar * ar);
    fv -= 0.4 * en * ss(-5, 15, ax);
    return norm([fu, fv, fw]);
  };
}

export function build(ctx) {
  const P = { ...DEF, ...(VARIANTS[ctx.P?.variant] || {}), ...(ctx.P?.groom || {}) };
  const { m, C, n } = ctx;
  if (ctx.K !== 5 || !C) return;
  let A = ctx.A,
    W = ctx.w;
  if (!A) {
    if (!P.onStock) return;
    A = {};
    W = new Float32Array(n);
    for (let i = 0; i < n; i++)
      if (!ctx.part[i]) W[i] = ss(0.22, 0.28, m.pos[3 * i]) * ss(0.24, 0.29, m.pos[3 * i + 1]);
  }
  const K = landmarks(ctx),
    F = K.F,
    mm = F.mm;
  const I = m.index,
    MP = m.pos,
    MN = m.nrm,
    S0 = ctx.strands[0],
    Q = C.pos,
    CC = C.color,
    NC = C.count;
  const wv = (s) => {
    const t = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    return (W[I[t]] || 0) * (1 - b1 - b2) + (W[I[t + 1]] || 0) * b1 + (W[I[t + 2]] || 0) * b2;
  };
  const lenOf = (o) => {
    let L = 0;
    for (let i = 3; i < 15; i += 3) {
      const q = o + i,
        x = Q[q] - Q[q - 3],
        y = Q[q + 1] - Q[q - 2],
        z = Q[q + 2] - Q[q - 1];
      L += Math.sqrt(x * x + y * y + z * z);
    }
    return L;
  };
  const [f0, f1] = F.F,
    [u0, u1] = F.U,
    [o0, o1, o2] = F.O;
  const sU = (x, y) => ((x - o0) * f0 + (y - o1) * f1) / mm,
    sV = (x, y) => ((x - o0) * u0 + (y - o1) * u1) / mm,
    sW = (z) => (z - o2) / mm;
  const GC = 0.009,
    NF = 16,
    GX = 44,
    GY = 44,
    GZ = 36,
    G0x = 0.1,
    G0y = 0.15,
    G0z = -0.162;
  const grid = new Float32Array(GX * GY * GZ * NF);
  const gi = (a, b, c) =>
    a < 0 || b < 0 || c < 0 || a >= GX || b >= GY || c >= GZ ? -1 : ((a * GY + b) * GZ + c) * NF;
  const sLen = new Float32Array(NC),
    layerOf = (s) => (C.gloss[s] < 0.5 ? 0 : 1);
  for (const s of S0) {
    const o = 15 * s,
      L = lenOf(o);
    sLen[s] = L;
    const g = gi(Math.floor((Q[o] - G0x) / GC), Math.floor((Q[o + 1] - G0y) / GC), Math.floor((Q[o + 2] - G0z) / GC));
    if (g < 0) continue;
    const dx = Q[o + 12] - Q[o],
      dy = Q[o + 13] - Q[o + 1],
      dz = Q[o + 14] - Q[o + 2],
      l = lum(CC[o + 6], CC[o + 7], CC[o + 8]);
    grid[g]++;
    grid[g + 1] += L;
    grid[g + 2] += Math.max(0, dx * C.nrm[3 * s] + dy * C.nrm[3 * s + 1] + dz * C.nrm[3 * s + 2]);
    grid[g + 3] += dx;
    grid[g + 4] += dy;
    grid[g + 5] += dz;
    grid[g + 6] += CC[o + 6];
    grid[g + 7] += CC[o + 7];
    grid[g + 8] += CC[o + 8];
    grid[g + 9] += whiteOf(CC[o + 6], CC[o + 7], CC[o + 8]);
    grid[g + 10] += C.ao[5 * s + 4];
    grid[g + 11] += C.width[s];
    const ly = layerOf(s);
    grid[g + 12 + 2 * ly] += l;
    grid[g + 13 + 2 * ly]++;
  }
  {
    const tmp = new Float32Array(grid.length),
      st = [GY * GZ * NF, GZ * NF, NF],
      dim = [GX, GY, GZ];
    for (let ax = 0; ax < 3; ax++) {
      const s = st[ax];
      tmp.fill(0);
      for (let a = 0, id = 0; a < GX; a++)
        for (let b = 0; b < GY; b++)
          for (let c = 0; c < GZ; c++, id += NF) {
            if (!grid[id]) continue;
            const k = ax === 0 ? a : ax === 1 ? b : c;
            for (let i = 0; i < NF; i++) {
              const q = grid[id + i];
              tmp[id + i] += 0.6 * q;
              if (k > 0) tmp[id - s + i] += 0.2 * q;
              if (k < dim[ax] - 1) tmp[id + s + i] += 0.2 * q;
            }
          }
      grid.set(tmp);
    }
  }
  const stat = (x, y, z, out) => {
    const fx = clamp((x - G0x) / GC - 0.5, 0, GX - 1.001),
      fy = clamp((y - G0y) / GC - 0.5, 0, GY - 1.001),
      fz = clamp((z - G0z) / GC - 0.5, 0, GZ - 1.001);
    const ix = fx | 0,
      iy = fy | 0,
      iz = fz | 0,
      ax = fx - ix,
      ay = fy - iy,
      az = fz - iz;
    out.fill(0);
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        d = c >> 2,
        g = (((ix + a) * GY + iy + b) * GZ + iz + d) * NF;
      if (!grid[g]) continue;
      const w = (a ? ax : 1 - ax) * (b ? ay : 1 - ay) * (d ? az : 1 - az);
      for (let i = 0; i < NF; i++) out[i] += grid[g + i] * w;
    }
    const k = out[0] > 1e-6 ? 1 / out[0] : 0;
    for (let i = 1; i < 12; i++) out[i] *= k;
    out[12] = out[13] > 1e-4 ? out[12] / out[13] : 0;
    out[14] = out[15] > 1e-4 ? out[14] / out[15] : 0;
    return out;
  };
  const st = new Float32Array(NF);
  const pools = Array.from({ length: 12 }, () => []),
    pmean = Array.from({ length: 12 }, () => new Float64Array(15));
  const darkAcc = [0, 0, 0, 0];
  const clsOf = (r, g, b) => {
    const sa = satOf(r, g, b),
      l = lum(r, g, b);
    return sa > 0.78 && l > 0.12 ? 0 : sa > 0.6 && sa <= 0.76 && l > 0.2 ? 1 : sa < 0.3 && l > 0.5 ? 2 : -1;
  };
  const sCls = new Int8Array(NC).fill(-1);
  for (const s of S0) {
    const o = 15 * s;
    if (Q[o] < 0.26) continue;
    const l = lum(CC[o + 6], CC[o + 7], CC[o + 8]);
    if (l < 0.1) {
      darkAcc[0] += CC[o + 6];
      darkAcc[1] += CC[o + 7];
      darkAcc[2] += CC[o + 8];
      darkAcc[3]++;
      continue;
    }
    stat(Q[o], Q[o + 1], Q[o + 2], st);
    const c = clsOf(st[6], st[7], st[8]);
    if (c < 0 || (c === 0 && st[9] > 0.03) || (c === 2 && st[9] < 0.95)) continue;
    sCls[s] = c;
    const pi = c * 4 + (sLen[s] > 0.014 ? 2 : 0) + layerOf(s);
    pools[pi].push(s);
    const pm = pmean[pi];
    for (let i = 0; i < 15; i++) pm[i] += CC[o + i];
  }
  for (let i = 0; i < 12; i++) if (pools[i].length) for (let j = 0; j < 15; j++) pmean[i][j] /= pools[i].length;
  const FB = [
    [0.5, 0.22, 0.08],
    [0.56, 0.33, 0.18],
    [0.72, 0.66, 0.56],
  ];
  const pick12 = new Int8Array(12),
    MEAN = [];
  for (let i = 0; i < 12; i++) {
    const c = i >> 2,
      lb = (i >> 1) & 1,
      ly = i & 1;
    let j = -1;
    for (const k of [i, c * 4 + (1 - lb) * 2 + ly, c * 4 + lb * 2 + 1 - ly, c * 4 + (1 - lb) * 2 + 1 - ly])
      if (pools[k].length > 40) {
        j = k;
        break;
      }
    pick12[i] = j;
    MEAN.push(
      j >= 0
        ? Float32Array.from(pmean[j])
        : Float32Array.from({ length: 15 }, (_, q) => FB[c][q % 3] * (ly ? 1 : c === 2 ? 0.88 : 0.68)),
    );
  }
  const pal = (c) => Array.from(MEAN[c * 4 + 1].subarray(6, 9));
  const dark = darkAcc[3] > 20 ? darkAcc.slice(0, 3).map((v) => v / darkAcc[3]) : [0.1, 0.07, 0.055];
  const dusk = [dark[0] * 0.62 + 0.012, dark[1] * 0.5 + 0.004, dark[2] * 0.45 + 0.003];
  const C0 = CC.slice();
  const rootOf = (s, out) => {
    const t = 3 * C.tri[s],
      a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      b0 = 1 - b1 - b2;
    for (let k = 0; k < 3; k++) out[k] = MP[a + k] * b0 + MP[b + k] * b1 + MP[c + k] * b2;
    return out;
  };
  const R3 = [0, 0, 0];
  const MK0 = makeMarks(K, P);
  const endV = MK0.end[1];
  const NR = 24,
    NU = 60,
    RS = 8,
    US = 5,
    RV0 = endV + 24,
    RU0 = -200;
  const rows = new Float32Array(NR * NU * 4),
    FR0 = endV - 160,
    fr = new Float32Array(50).fill(-1e9);
  const inSet = new Uint8Array(NC);
  for (const s of S0) inSet[s] = 1;
  const neckS = [];
  if (P.neck > 0 && ctx.raw && ctx.neckW)
    for (let s = 0; s < NC; s++) {
      const o = 15 * s;
      if (inSet[s] || Q[o] < 0.13 || Q[o + 1] < 0.25) continue;
      const v = I[3 * C.tri[s]];
      if (ctx.part[v] || v >= (ctx.n0 || n)) continue;
      if (ctx.raw[3 * v] < 0.14 || ctx.raw[3 * v + 1] < 0.25 || ctx.headW[v] + ctx.neckW[v] < 0.08) continue;
      inSet[s] = 2;
      neckS.push(s);
    }
  for (let s = 0; s < NC; s += 2) {
    const o = 15 * s;
    if (Q[o] < 0.1 || Q[o + 1] < 0.15) continue;
    if (ctx.part[I[3 * C.tri[s]]]) continue;
    rootOf(s, R3);
    const x = R3[0] + 0.6 * (Q[o + 12] - Q[o]),
      y = R3[1] + 0.6 * (Q[o + 13] - Q[o + 1]),
      z = R3[2] + 0.6 * (Q[o + 14] - Q[o + 2]);
    const u = sU(x, y),
      v = sV(x, y),
      w = Math.abs(sW(z));
    if (w < 16 && u > -100) {
      const r = Math.floor((v - FR0) / 5);
      if (r >= 0 && r < 50 && u > fr[r]) fr[r] = u;
    }
    if (w < 22) continue;
    const r = Math.floor((RV0 - v) / RS),
      c = Math.floor((u - RU0) / US);
    if (r < 0 || c < 0 || r >= NR || c >= NU) continue;
    const k = 4 * (r * NU + c),
      wh = whiteOf(CC[o + 9], CC[o + 10], CC[o + 11]);
    rows[k] += wh;
    rows[k + 1]++;
    rows[k + 2] += wv(s);
    if (!inSet[s]) rows[k + 3] += wh;
  }
  const eU = new Float32Array(NR).fill(NaN),
    eW = new Float32Array(NR),
    eOut = new Float32Array(NR);
  for (let r = 0; r < NR; r++) {
    let prev = -1,
      pc = 0,
      seen = false;
    for (let c = NU - 1; c >= 0; c--) {
      let a = 0,
        b = 0,
        ww = 0,
        out = 0;
      for (let q = Math.max(0, c - 1); q <= Math.min(NU - 1, c + 1); q++) {
        const k = 4 * (r * NU + q);
        a += rows[k];
        b += rows[k + 1];
        ww += rows[k + 2];
        out += rows[k + 3];
      }
      if (b < 3 || eU[r] === eU[r]) continue;
      const f = a / b;
      if (f > 0.5) {
        seen = true;
        prev = f;
        pc = c;
        eW[r] = ww / b;
      } else if (seen) {
        eU[r] = RU0 + US * (c + 0.5 + ((pc - c) * (0.5 - f)) / Math.max(1e-3, prev - f));
        for (let q = c; q < Math.min(NU, c + 8); q++) eOut[r] += rows[4 * (r * NU + q) + 3];
      }
    }
  }
  let bib = null;
  {
    const ok = [];
    for (let r = 0; r < NR; r++) if (eU[r] === eU[r]) ok.push(r);
    if (ok.length > 3) {
      for (let r = 0; r < NR; r++)
        if (eU[r] !== eU[r]) {
          let b = ok[0];
          for (const q of ok) if (Math.abs(q - r) < Math.abs(b - r)) b = q;
          eU[r] = eU[b];
        }
      const sm = eU.map((_, r) => {
        let a = 0,
          b = 0;
        for (let q = -2; q <= 2; q++) {
          const k = clamp(r + q, 0, NR - 1),
            w = 3 - Math.abs(q);
          a += eU[k] * w;
          b += w;
        }
        return a / b;
      });
      const rowV = (r) => RV0 - (r + 0.5) * RS;
      let seamV = endV - 16,
        freeV = endV - 16;
      for (const r of ok) {
        if (eW[r] > 0.25) seamV = Math.min(seamV, rowV(r));
      }
      for (let r = 3; r < NR; r++) {
        if (eOut[r] > 6) break;
        freeV = rowV(r);
      }
      const to = Math.min(endV - 12, mix(Math.min(seamV, endV - 12), Math.max(endV - 64, freeV + 16), clamp(P.neck)));
      bib = {
        to,
        at: (v) => {
          const x = clamp((RV0 - v) / RS - 0.5, 0, NR - 1.001),
            r = x | 0;
          return mix(sm[r], sm[r + 1], x - r);
        },
      };
    }
  }
  let front = null;
  if (fr.some((x) => x > -1e8)) {
    for (let r = 48; r >= 0; r--) if (fr[r] < -1e8) fr[r] = fr[r + 1];
    for (let r = 1; r < 50; r++) if (fr[r] < -1e8) fr[r] = fr[r - 1];
    const fs = fr.map((_, r) => (fr[Math.max(0, r - 1)] + 2 * fr[r] + fr[Math.min(49, r + 1)]) / 4);
    front = (v) => {
      const x = clamp((v - FR0) / 5 - 0.5, 0, 48.99),
        r = x | 0;
      return mix(fs[r], fs[r + 1], x - r);
    };
  }
  const MK = makeMarks(K, P, bib, front);
  const list = [],
    gw = [],
    cw = [];
  const neckOn = P.neck > 0;
  for (const s of S0) {
    if (ctx.own[s]) continue;
    const w = Math.min(1, wv(s));
    let c = w * w * (3 - 2 * w);
    if (neckOn && c < 1) {
      rootOf(s, R3);
      const u = sU(R3[0], R3[1]),
        v = sV(R3[0], R3[1]);
      const ext =
        ss(MK.join[1] - 24, MK.join[1] - 8, v) *
        ss(MK.join[0] - 70, MK.join[0] - 40, u) *
        ss(endV + 60, endV + 30, v) *
        clamp(P.neck);
      c = Math.max(c, ext, ss(0, 0.5, w) * clamp(P.neck));
    }
    if (w > 0.002 || c > 0.01) {
      list.push(s);
      gw.push(w);
      cw.push(c);
    }
  }
  for (const s of neckS) {
    if (ctx.own[s]) continue;
    rootOf(s, R3);
    const u = sU(R3[0], R3[1]),
      v = sV(R3[0], R3[1]);
    const c =
      ss(MK.join[1] - 24, MK.join[1] - 8, v) *
      ss(MK.join[0] - 70, MK.join[0] - 40, u) *
      ss(endV + 60, endV + 30, v) *
      clamp(P.neck);
    if (c > 0.01) {
      list.push(s);
      gw.push(0);
      cw.push(c);
      sLen[s] = lenOf(15 * s);
    }
  }
  const NS = list.length;
  if (!NS) return;
  const verts = [],
    mask = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (!ctx.part[i] && W[i] > 0) {
      verts.push(i);
      mask[i] = 1;
    }
  const own = ownRegion(K),
    flow = makeFlow(K, P);
  const hasReg = typeof A.region === 'function',
    hasD = !!(A.depth && A.depth.length),
    hasCD = !!(A.coatDepth && A.coatDepth.length);
  const fL = new Float32Array(n),
    fH = new Float32Array(n),
    fT = new Float32Array(3 * n),
    fR = new Float32Array(n);
  let regErr = 0;
  const probe = (S, far) => {
    let fn = typeof S === 'function' ? S : null;
    if (!fn && S && typeof S === 'object')
      for (const k of ['dist', 'sdf', 'distance'])
        if (typeof S[k] === 'function') {
          fn = S[k].bind(S);
          break;
        }
    if (!fn) return null;
    try {
      const d = fn(far[0], far[1], far[2]);
      if (!Number.isFinite(d) || d < 0.01 || d > 5) return null;
    } catch {
      return null;
    }
    return (x, y, z) => {
      const d = fn(x, y, z);
      return Number.isFinite(d) ? d : 1;
    };
  };
  const farP = F.toRest([K.emid[0] - 60, K.emid[1] + 40, 0]);
  const eyeD = probe(A.eyeShape, farP),
    lipD = probe(A.lipShape, farP);
  const ES = eyeD && typeof A.eyeShape === 'object' ? A.eyeShape : null;
  const eyeFn = (k) => (ES && typeof ES[k] === 'function' ? ES[k].bind(ES) : null);
  const eyeFlow = eyeFn('flow'),
    eyeLen = eyeFn('furLen');
  for (const i of verts) {
    const x = MP[3 * i],
      y = MP[3 * i + 1],
      u = sU(x, y),
      v = sV(x, y),
      wz = sW(MP[3 * i + 2]),
      w = Math.abs(wz),
      sg = wz < 0 ? -1 : 1;
    let r = null;
    if (hasReg) {
      try {
        r = A.region(u, v, wz);
      } catch {
        regErr++;
      }
    }
    if (!r) r = own(u, v, w);
    let tot = 0,
      ll = 0;
    for (const k of RN) {
      const q = r[k] || 0;
      if (q > 0) {
        tot += q;
        ll += q * Math.log(REG[k]);
      }
    }
    let L = tot > 0.05 ? Math.exp(mix(Math.log(18), ll / tot, Math.min(1, tot * 2))) : 18;
    const ck = clamp(((r.cheek || 0) + (r.ruff || 0)) / Math.max(tot, 0.5));
    let H = L * mix(0.2, 0.36, ss(8, 30, L));
    if (hasD) {
      let D = Math.max(0, (A.depth[i] || 0) / mm);
      if (hasCD) {
        const CD = Math.max(0.5, (A.coatDepth[i] || 0) / mm);
        L = Math.exp(mix(Math.log(L), Math.log(clamp(4.5 + CD, 5, 46)), 0.5));
        D = Math.min(D, 0.6 * CD + 1.5);
      } else if (D / L > 0.6) L = D / 0.6;
      H = D;
    }
    L = clamp(L * P.length, 3, 70);
    fL[i] = Math.log(L * mm);
    fH[i] = H * mm * P.fullness * mix(1, P.ruff, ck);
    fR[i] = ck;
    const f = flow(u, v, w);
    let d = F.dirRest([f[0], f[1], f[2] * sg]);
    if (eyeFlow) {
      const p = [x, y, MP[3 * i + 2]],
        de = eyeD(x, y, p[2]);
      if (de < 0.02) {
        try {
          const ef = eyeFlow(p);
          if (ef && Number.isFinite(ef[0] + ef[1] + ef[2])) d = norm(mix3(d, norm(ef), 0.7 * ss(0.02, 0.006, de)));
        } catch {}
      }
    }
    fT[3 * i] = d[0];
    fT[3 * i + 1] = d[1];
    fT[3 * i + 2] = d[2];
  }
  const adj = ctx.getAdj();
  const blur = (X, c, it, lam = 0.5, vs = verts, mk = mask) => {
    let a = X,
      b = X.slice();
    for (let k = 0; k < it; k++) {
      for (let q0 = 0; q0 < vs.length; q0++) {
        const i = vs[q0],
          s0 = adj.off[i],
          s1 = adj.off[i + 1];
        for (let q = 0; q < c; q++) {
          let t = 0,
            m2 = 0;
          for (let e = s0; e < s1; e++) {
            const j = adj.A[e];
            if (mk[j]) {
              t += a[c * j + q];
              m2++;
            }
          }
          b[c * i + q] = m2 ? a[c * i + q] + (t / m2 - a[c * i + q]) * lam : a[c * i + q];
        }
      }
      [a, b] = [b, a];
    }
    return a;
  };
  const sL = blur(fL, 1, 5),
    sH = blur(fH, 1, 5),
    sT = blur(fT, 3, 6),
    sN = blur(MN.slice(), 3, 6);
  const eyes = [1, -1].map((sg) => {
    const R = (p) => F.toRest([p[0], p[1], p[2] * sg]);
    const c = R(K.ec),
      a = R(K.inner),
      b = R(K.outer),
      ax = norm(F.dirRest([K.axis[0], K.axis[1], K.axis[2] * sg]));
    const mid = mul(add(a, b), 0.5);
    let t = norm(sub(b, a));
    t = norm(mad(t, ax, -dot(t, ax)));
    let up = norm(cross(ax, t));
    if (dot(up, F.U) < 0) up = mul(up, -1);
    return { c, mid, ax, t, up, hw: dist(a, b) / 2, hh: (K.eh * mm) / 2, r: K.er * mm };
  });
  const eyeClear = (e, x, y, z) => {
    if (eyeD) return eyeD(x, y, z);
    const dx = x - e.mid[0],
      dy = y - e.mid[1],
      dz = z - e.mid[2];
    const a = dx * e.ax[0] + dy * e.ax[1] + dz * e.ax[2];
    if (a < -e.r * 1.5 || a > e.r * 3) return 1;
    const X = (dx * e.t[0] + dy * e.t[1] + dz * e.t[2]) / e.hw,
      Y = (dx * e.up[0] + dy * e.up[1] + dz * e.up[2]) / e.hh;
    return (Math.sqrt(X * X + Y * Y) - 1) * e.hh * 1.3;
  };
  const X = C.groom,
    coatAt = typeof A.coatAt === 'function' && hasCD ? A.coatAt : null;
  const rec = {
    w: new Float32Array(NC),
    white: new Float32Array(NC),
    tear: new Float32Array(NC),
    d: new Float32Array(NC),
    shade: new Float32Array(NC),
  };
  const vAcc = new Float32Array(6 * n);
  const mk = {},
    pts = new Float64Array(15),
    col = new Float64Array(15),
    col2 = new Float64Array(15);
  let nWhite = 0,
    sumL = 0,
    sumL0 = 0,
    area0 = 0,
    area1 = 0,
    hidden = 0,
    nG = 0;
  const maxGrow = 1 + 0.9 * P.regrow,
    minGrow = 1 - 0.3 * Math.min(1, P.regrow);
  for (let j = 0; j < NS; j++) {
    const s = list[j],
      w = gw[j],
      cwt = cw[j],
      o = 15 * s,
      t3 = 3 * C.tri[s],
      ia = I[t3],
      ib = I[t3 + 1],
      ic = I[t3 + 2];
    const b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1],
      b0 = 1 - b1 - b2;
    const px = MP[3 * ia] * b0 + MP[3 * ib] * b1 + MP[3 * ic] * b2,
      py = MP[3 * ia + 1] * b0 + MP[3 * ib + 1] * b1 + MP[3 * ic + 1] * b2,
      pz = MP[3 * ia + 2] * b0 + MP[3 * ib + 2] * b1 + MP[3 * ic + 2] * b2;
    const ox = Q[o],
      oy = Q[o + 1],
      oz = Q[o + 2];
    stat(ox, oy, oz, st);
    const L0 = Math.max(sLen[s], 5e-4),
      Lm = st[0] > 1e-6 ? Math.max(st[1], 5e-4) : L0,
      Hm = Math.max(st[2], 0.08 * Lm);
    const ly = layerOf(s),
      under = !ly;
    const g = w * w * (3 - 2 * w);
    let L = Lm,
      clear = 1,
      ck = 0,
      lockTone = 0,
      lockR = rnd(s, 11);
    if (g > 0.001) {
      nG++;
      const ma = mask[ia] ? b0 + 1e-6 : 0,
        mb = mask[ib] ? b1 + 1e-6 : 0,
        mc = mask[ic] ? b2 + 1e-6 : 0,
        mt = 1 / (ma + mb + mc || 1);
      const F1 = (Ar) => (Ar[ia] * ma + Ar[ib] * mb + Ar[ic] * mc) * mt;
      const F3 = (Ar, q) => (Ar[3 * ia + q] * ma + Ar[3 * ib + q] * mb + Ar[3 * ic + q] * mc) * mt;
      const nx0 = C.nrm[3 * s],
        ny0 = C.nrm[3 * s + 1],
        nz0 = C.nrm[3 * s + 2];
      let tx0 = st[3],
        ty0 = st[4],
        tz0 = st[5],
        d = tx0 * nx0 + ty0 * ny0 + tz0 * nz0;
      tx0 -= nx0 * d;
      ty0 -= ny0 * d;
      tz0 -= nz0 * d;
      let l = Math.hypot(tx0, ty0, tz0);
      if (l < 1e-5) {
        tx0 = Q[o + 12] - ox;
        ty0 = Q[o + 13] - oy;
        tz0 = Q[o + 14] - oz;
        d = tx0 * nx0 + ty0 * ny0 + tz0 * nz0;
        tx0 -= nx0 * d;
        ty0 -= ny0 * d;
        tz0 -= nz0 * d;
        l = Math.hypot(tx0, ty0, tz0) || 1;
      }
      tx0 /= l;
      ty0 /= l;
      tz0 /= l;
      const bx0 = ny0 * tz0 - nz0 * ty0,
        by0 = nz0 * tx0 - nx0 * tz0,
        bz0 = nx0 * ty0 - ny0 * tx0;
      let nx = F3(sN, 0),
        ny = F3(sN, 1),
        nz = F3(sN, 2);
      l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      let tx = F3(sT, 0),
        ty = F3(sT, 1),
        tz = F3(sT, 2);
      d = tx * nx + ty * ny + tz * nz;
      tx -= nx * d;
      ty -= ny * d;
      tz -= nz * d;
      l = Math.hypot(tx, ty, tz);
      let sx = tx0,
        sy = ty0,
        sz = tz0;
      d = sx * nx + sy * ny + sz * nz;
      sx -= nx * d;
      sy -= ny * d;
      sz -= nz * d;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;
      if (l < 1e-4) {
        tx = sx;
        ty = sy;
        tz = sz;
      } else {
        tx /= l;
        ty /= l;
        tz /= l;
      }
      const kf = clamp(P.flow);
      tx = mix(sx, tx, kf);
      ty = mix(sy, ty, kf);
      tz = mix(sz, tz, kf);
      l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      const bx = ny * tz - nz * ty,
        by = nz * tx - nx * tz,
        bz = nx * ty - ny * tx;
      ck = F1(fR);
      L = Lm * clamp(Math.exp(F1(sL)) / Lm, minGrow, maxGrow);
      let H = clamp(F1(sH), 0.1 * L, 0.5 * L);
      const e = eyes[pz >= 0 ? 0 : 1],
        de = Math.hypot(px - e.mid[0], py - e.mid[1], pz - e.mid[2]);
      if (de < 0.04) {
        clear = eyeClear(e, px, py, pz);
        const k = ss(0, 0.012, clear);
        L = mix(Math.min(L, 0.005), L, k);
        H = mix(Math.min(H, 0.001), H, k);
        if (eyeLen) {
          const cap = eyeLen(px, py, pz);
          if (cap > 0.001 && cap < L) {
            const kc = mix(1, cap / L, ss(0.022, 0.01, clear));
            L *= kc;
            H *= mix(1, kc, 0.7);
          }
        }
      }
      const qu = sU(px, py),
        qv = sV(px, py),
        qw = sW(pz);
      const dn = Math.hypot((qu - K.nc[0]) / (K.nw * 0.45), (qv - K.nc[1]) / (K.nh * 0.55), qw / (K.nw * 0.55));
      if (dn < 1.8) {
        const k = ss(1.0, 1.8, dn);
        L *= mix(0.7, 1, k);
        H *= mix(0.7, 1, k);
      }
      if (lipD || qu > K.corner[0] - 3) {
        const dl = lipD ? lipD(px, py, pz) : Math.abs(qv - K.lipV(qu)) * mm;
        if (dl < 0.005) {
          const k = ss(0, 0.005, dl);
          L *= mix(0.75, 1, k);
          H *= mix(0.75, 1, k);
        }
      }
      const kA = L / Lm,
        kH = clamp(H / Hm, 0.4, 3.2),
        kB = Math.min(kA, 1 + 0.5 * (kA - 1)) * P.loose;
      let lx = 0,
        lyy = 0,
        lz = 0;
      const lk = ss(1.1, 1.8, kA) * ss(0.012, 0.03, L) * P.clump;
      {
        const cs = 0.008,
          cx = Math.floor(px / cs + 0.5 * noise(px * 60, py * 60, pz * 60)),
          cy = Math.floor(py / cs),
          cz = Math.floor(pz / cs);
        const r1 = h3(cx, cy, cz, 1),
          r2 = h3(cx, cy, cz, 2);
        lockR = mix(lockR, r1, 0.3);
        if (lk > 0.01) {
          const swy = (r1 - 0.5) * 0.25 * L * lk,
            upl = (r2 - 0.5) * 0.3 * H * lk;
          const gx = ((cx + 0.5) * cs - px) * 0.25 * lk,
            gy = ((cy + 0.5) * cs - py) * 0.25 * lk,
            gz = ((cz + 0.5) * cs - pz) * 0.25 * lk,
            gd = gx * nx + gy * ny + gz * nz;
          lx = gx - nx * gd + bx * swy + nx * upl;
          lyy = gy - ny * gd + by * swy + ny * upl;
          lz = gz - nz * gd + bz * swy + nz * upl;
          lockTone = (r2 - 0.5) * 0.12 * lk;
        }
      }
      pts[0] = px;
      pts[1] = py;
      pts[2] = pz;
      for (let i = 1; i < 5; i++) {
        const q = o + 3 * i,
          dx = Q[q] - ox,
          dy = Q[q + 1] - oy,
          dz = Q[q + 2] - oz;
        const a = (dx * tx0 + dy * ty0 + dz * tz0) * kA,
          h = Math.max(0, dx * nx0 + dy * ny0 + dz * nz0) * kH,
          b = (dx * bx0 + dy * by0 + dz * bz0) * kB,
          u2 = (i / 4) ** 2;
        pts[3 * i] = px + tx * a + nx * h + bx * b + lx * u2;
        pts[3 * i + 1] = py + ty * a + ny * h + by * b + lyy * u2;
        pts[3 * i + 2] = pz + tz * a + nz * h + bz * b + lz * u2;
      }
      if (coatAt && L > 0.014 && w > 0.5) {
        const kfo = ss(0.014, 0.03, L) * ss(0.5, 0.9, w) * 0.7;
        const ca = coatAt(sU(pts[12], pts[13]), sV(pts[12], pts[13]), sW(pts[14]));
        if (ca && ca.r > 1) {
          const gap = clamp(ca.coat - ca.skin, 0.8, 14) * P.fullness * mix(1, P.ruff, ck);
          const rel =
            clamp((pts[12] - px) * nx + (pts[13] - py) * ny + (pts[14] - pz) * nz, 0, 3 * H) / Math.max(H, 1e-4);
          const dr = clamp(ca.skin + gap * clamp(rel, 0.3, 1.6) - ca.r, -10, 10) * kfo * mm;
          const dx = f0 * ca.dir[0] + u0 * ca.dir[1],
            dy = f1 * ca.dir[0] + u1 * ca.dir[1],
            dz = ca.dir[2];
          for (let i = 1; i < 5; i++) {
            const k = dr * (i / 4) ** 1.5;
            pts[3 * i] += dx * k;
            pts[3 * i + 1] += dy * k;
            pts[3 * i + 2] += dz * k;
          }
        }
      }
      if (de < 0.045)
        for (let i = 1; i < 5; i++)
          if (eyeClear(e, pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]) < 0.0003) {
            const cut = Math.max(0.2, (i - 0.6) / 4);
            for (let k = 3; k < 15; k++) pts[k] = pts[k % 3] + (pts[k] - pts[k % 3]) * cut;
            break;
          }
      for (let i = 1; i < 5; i++) {
        const q = o + 3 * i;
        let ax = Q[q] - ox,
          ay = Q[q + 1] - oy,
          az = Q[q + 2] - oz,
          cx = pts[3 * i] - px,
          cy = pts[3 * i + 1] - py,
          cz = pts[3 * i + 2] - pz;
        if (g < 0.999) {
          const la = Math.hypot(ax, ay, az),
            lc = Math.hypot(cx, cy, cz),
            lm = mix(la, lc, g);
          cx = mix(ax, cx, g);
          cy = mix(ay, cy, g);
          cz = mix(az, cz, g);
          const k = lm / (Math.hypot(cx, cy, cz) || 1);
          cx *= k;
          cy *= k;
          cz *= k;
        }
        Q[q] = px + cx;
        Q[q + 1] = py + cy;
        Q[q + 2] = pz + cz;
      }
      Q[o] = px;
      Q[o + 1] = py;
      Q[o + 2] = pz;
      let mx = mix(nx0, nx, g),
        my = mix(ny0, ny, g),
        mz = mix(nz0, nz, g);
      l = Math.hypot(mx, my, mz) || 1;
      C.nrm[3 * s] = mx / l;
      C.nrm[3 * s + 1] = my / l;
      C.nrm[3 * s + 2] = mz / l;
      L = mix(Lm, L, g);
    }
    const rx = Q[o],
      ry = Q[o + 1],
      rz = Q[o + 2];
    const vx = px + 0.6 * (Q[o + 12] - rx),
      vy = py + 0.6 * (Q[o + 13] - ry),
      vz = pz + 0.6 * (Q[o + 14] - rz);
    MK.at(sU(vx, vy), sV(vx, vy), sW(vz), mk);
    const wOld = st[0] > 1e-6 ? st[9] : whiteOf(C0[o + 6], C0[o + 7], C0[o + 8]);
    const wT = mix(mk.white, wOld, mk.bib),
      dT = mix(mk.d, (wOld - 0.5) * 30, mk.bib);
    const wNew = mix(wOld, wT, cwt);
    const lb = L > 0.014 ? 1 : 0,
      lb0 = L0 > 0.014 ? 1 : 0;
    const pick = clamp(0.5 + (lockR - 0.5) * 1.2) < wNew ? 1 : 0;
    const wh = wNew <= 0.03 ? 0 : wNew >= 0.97 ? 1 : mix(wNew, pick, P.weave);
    const cOld = sCls[s];
    const lo = lum(C0[o + 6], C0[o + 7], C0[o + 8]),
      lmean = st[12 + 2 * ly] || lo;
    const tone = cOld >= 0 ? clamp(lo / lmean, 0.7, 1.35) : 0.88 + 0.24 * rnd(s, 17);
    const take = (c, out) => {
      if (c === cOld) {
        for (let i = 0; i < 15; i++) out[i] = C0[o + i];
        return;
      }
      const pi = c * 4 + lb * 2 + ly,
        jj = pick12[pi];
      if (jj < 0) {
        for (let i = 0; i < 15; i++) out[i] = MEAN[pi][i] * tone;
        return;
      }
      const p = pools[jj],
        dq = 15 * p[(rnd(s, 40 + c) * p.length) | 0];
      const M = MEAN[pi],
        tk = 1 + (tone - 1) * (c === 2 ? 0.3 : 0.6);
      for (let i = 0; i < 15; i++) out[i] = (M[i] + (C0[dq + i] - M[i]) * 0.8) * tk;
    };
    const unchanged = cwt < 0.999 && Math.abs(wNew - wOld) < 0.04 && g < 0.5;
    let kd = 0;
    if (!unchanged) {
      if (wh < 1) {
        take(0, col);
        const bf = mk.buff * (1 - mk.bib * 0.5);
        if (bf > 0.02) {
          take(1, col2);
          const kb = clamp(bf * (0.8 + 0.4 * rnd(s, 12)));
          for (let i = 0; i < 15; i++) {
            const a = Math.sqrt(col[i]),
              b = Math.sqrt(col2[i]),
              c = a + (b - a) * kb;
            col[i] = c * c;
          }
        }
        if (mk.rust > 0.02) {
          const k = mk.rust;
          for (let i = 0; i < 15; i += 3) {
            col[i] *= 1 - 0.1 * k;
            col[i + 1] *= 1 - 0.28 * k;
            col[i + 2] *= 1 - 0.28 * k;
          }
        }
        if (mk.griz > 0.02) {
          if (!under && rnd(s, 13) < 0.35 * mk.griz) {
            const k = 0.5 + 0.3 * rnd(s, 14);
            for (let i = 2; i < 5; i++) {
              const kk = k * (i === 3 ? 1 : i === 4 ? 0.6 : 0.4);
              col[3 * i] = mix(col[3 * i], 0.66, kk);
              col[3 * i + 1] = mix(col[3 * i + 1], 0.5, kk);
              col[3 * i + 2] = mix(col[3 * i + 2], 0.34, kk);
            }
          } else {
            const M = MEAN[4 + lb * 2 + ly];
            for (let i = 0; i < 15; i++) col[i] = mix(col[i], M[i], 0.25 * mk.griz);
          }
        }
      }
      if (wh > 0) {
        take(2, col2);
        const warm = (1 - ss(0, 10, dT)) * 0.15 * P.buff,
          M = MEAN[4 + lb * 2 + ly];
        for (let i = 0; i < 15; i++) {
          const c = warm > 0 ? mix(col2[i], M[i], warm) : col2[i];
          if (wh >= 1) col[i] = c;
          else {
            const a = Math.sqrt(col[i]),
              b = Math.sqrt(c),
              d = a + (b - a) * wh;
            col[i] = d * d;
          }
        }
      }
      if (mk.dusk > 0.02) {
        kd = clamp(mix(mk.dusk, rnd(s, 15) < mk.dusk ? 1 : 0, 0.35));
        const tn = (under ? 0.85 : 1) * (0.8 + 0.4 * rnd(s, 16));
        for (let i = 0; i < 15; i++) {
          const a = Math.sqrt(col[i]),
            b = Math.sqrt(dusk[i % 3] * tn),
            c = a + (b - a) * kd * 0.8;
          col[i] = c * c;
        }
      }
      const tv = 1 + lockTone * (1 - 0.6 * wh);
      const kc = g >= 0.999 ? 1 : Math.max(g, clamp(Math.abs(wNew - wOld) * 3));
      for (let i = 0; i < 15; i++) {
        let c = Math.min(0.95, col[i] * tv);
        if (kc < 1) {
          const a = Math.sqrt(C0[o + i]),
            b = Math.sqrt(c),
            d = a + (b - a) * kc;
          c = d * d;
        }
        CC[o + i] = c;
      }
    }
    let L1 = L0;
    if (g > 0.001) {
      const a4 = Math.max(C.ao[5 * s + 4], 0.05),
        macro = mix(0.75, 0.98, ss(0, 0.012, clear));
      const deep = mix(1, 0.85, ss(1, 1.8, L / Lm));
      for (let i = 0; i < 5; i++) {
        const a0 = C.ao[5 * s + i],
          a = clamp(macro * (a0 / a4) * mix(deep, 1, i / 4), 0.04, 1);
        C.ao[5 * s + i] = mix(a0, a, g);
      }
      L1 = lenOf(o);
      const w0 = C.width[s];
      C.width[s] = clamp(
        w0 * Math.pow(clamp(L0 / Math.max(L1, 5e-4), 0.3, 2.5), 0.6) * mix(1, P.cover, g),
        0.00012,
        0.003,
      );
      area0 += L0 * w0;
      area1 += L1 * C.width[s];
      sumL += L1;
      sumL0 += L0;
      if (clear < -0.0015 && g > 0.5) {
        C.opacity[s] = 0;
        hidden++;
      }
      const base = X && X.on[s] ? X.len[s] * (L1 / L0) : L1;
      rec.shade[s] = mix(base, Math.min(base, Math.max(L0, 0.01)), P.faceShade * g);
      if (X && X.on[s]) {
        const d = 12 * s;
        X.len[s] = rec.shade[s];
        X.width[s] *= C.width[s] / w0;
        for (let c = 0; c < 3; c++) X.d[d + c] *= 1 - g;
      }
      ctx.own[s] = 1;
    }
    if (X && X.on[s]) {
      const d = 12 * s,
        lost = clamp((wOld - wNew) * 1.5);
      if (lost > 0) {
        X.d[d + 4] *= 1 - lost;
        X.d[d + 8] *= 1 - lost;
        X.d[d + 7] = mix(X.d[d + 7], X.w[s], lost);
      }
    }
    rec.w[s] = Math.max(g, cwt * (1 - mk.bib), 0.004);
    rec.white[s] = wNew;
    rec.d[s] = mix((wOld - 0.5) * 30, dT, cwt) * mm;
    rec.tear[s] = kd * g;
    nWhite += wNew;
    const sk = Math.max(g, unchanged ? 0 : clamp(Math.abs(wNew - wOld) * 3));
    for (let k = 0; k < 3; k++) {
      const vi = 6 * I[t3 + k],
        bw = k === 0 ? b0 : k === 1 ? b1 : b2;
      vAcc[vi] += CC[o + 6] * bw;
      vAcc[vi + 1] += CC[o + 7] * bw;
      vAcc[vi + 2] += CC[o + 8] * bw;
      vAcc[vi + 3] += wNew * bw;
      vAcc[vi + 4] += bw;
      vAcc[vi + 5] += sk * bw;
    }
  }
  const cv = [],
    cm = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (!ctx.part[i] && (mask[i] || vAcc[6 * i + 4] > 0)) {
      cv.push(i);
      cm[i] = 1;
    }
  const sm = blur(vAcc, 6, 4, 0.6, cv, cm);
  const p0 = pal(0),
    p1 = pal(1),
    p2 = pal(2);
  for (const i of cv) {
    if (Math.round(m.mat[4 * i]) !== 0) continue;
    const c = sm[6 * i + 4],
      w = W[i] || 0,
      g = w * w * (3 - 2 * w);
    let colr,
      pl,
      k = g;
    if (c > 0.05) {
      colr = [sm[6 * i] / c, sm[6 * i + 1] / c, sm[6 * i + 2] / c];
      pl = sm[6 * i + 3] / c;
      k = Math.max(g, sm[6 * i + 5] / c);
    } else {
      if (g <= 0) continue;
      const x = MP[3 * i],
        y = MP[3 * i + 1];
      MK.at(sU(x, y), sV(x, y), sW(MP[3 * i + 2]), mk);
      pl = mk.white;
      colr = mix3(
        mix3(mix3(p0, p1, mk.buff), p2, pl).map((v) => v * 0.85),
        dusk,
        mk.dusk * 0.7,
      );
    }
    if (k <= 0.001) continue;
    const base = mul(colr, mix(1.22, 1.05, pl));
    const sk = mul(mix3(mul(base, 0.72), [0.16, 0.13, 0.11], 0.2 * (1 - pl)), 0.85);
    for (let q = 0; q < 3; q++) m.color[3 * i + q] = mix(m.color[3 * i + q], sk[q], k);
    if (g > 0) {
      if (m.comb) {
        const d = norm(mix3(g3(m.comb, i), norm(g3(sT, i)), g * clamp(P.flow)));
        m.comb[3 * i] = d[0];
        m.comb[3 * i + 1] = d[1];
        m.comb[3 * i + 2] = d[2];
      }
      m.mat[4 * i + 1] = mix(m.mat[4 * i + 1], 0.6, g);
      m.mat[4 * i + 2] = mix(m.mat[4 * i + 2], sH[i] + 0.001, g);
    }
  }
  ctx._groom = { rec, P, marks: MK };
  ctx.fx.groom = bakeLive(ctx, P, W, verts);
  if (ES && typeof ES.settle === 'function') {
    try {
      ES.settle();
    } catch (err) {
      ctx.fx.groom.settleErr = String(err).slice(0, 80);
    }
  }
  const r3 = (a) => a.map((v) => +v.toFixed(3));
  ctx.fx.info.groom = {
    n: nG,
    nc: NS,
    hidden,
    white: +(nWhite / NS).toFixed(2),
    len: +((sumL / Math.max(1, nG)) * 1000).toFixed(1),
    len0: +((sumL0 / Math.max(1, nG)) * 1000).toFixed(1),
    area: +(area1 / Math.max(area0, 1e-9)).toFixed(2),
    crest: Math.round(MK.crestV),
    end: MK.end.map(Math.round),
    join: MK.join.map(Math.round),
    pal: [r3(p0), r3(p1), r3(p2), r3(dusk)],
    reg: hasReg && !regErr ? 1 : 0,
    depth: hasD ? 1 : 0,
  };
}

function bakeLive(ctx, P, W, verts) {
  const MP = ctx.m.pos,
    c1 = [0, 0],
    c0 = [0, 0];
  let n1 = 0,
    n0 = 0;
  const mid = [];
  for (let i = 0; i < ctx.n; i++) {
    if (ctx.part[i] || MP[3 * i] < 0.12 || MP[3 * i + 1] < 0.2) continue;
    const w = W[i] || 0;
    if (w > 0.9) {
      c1[0] += MP[3 * i];
      c1[1] += MP[3 * i + 1];
      n1++;
    } else if (w < 0.1) {
      c0[0] += MP[3 * i];
      c0[1] += MP[3 * i + 1];
      n0++;
    } else mid.push(i);
  }
  let dir = [1, 0, 0],
    a = 0.24,
    b = 0.29;
  if (n1 && n0) {
    dir = norm([c1[0] / n1 - c0[0] / n0, c1[1] / n1 - c0[1] / n0, 0]);
    let lo = 0,
      nl = 0,
      hi = 0,
      nh = 0;
    for (const i of mid) {
      const t = MP[3 * i] * dir[0] + MP[3 * i + 1] * dir[1];
      if (W[i] < 0.5) {
        lo += t;
        nl++;
      } else {
        hi += t;
        nh++;
      }
    }
    if (nl > 10 && nh > 10) {
      const l = lo / nl,
        h = hi / nh,
        c = (l + h) / 2,
        r = Math.max(0.012, h - l);
      a = c - r;
      b = c + r;
    } else {
      let mn = 1e9;
      for (const i of verts) mn = Math.min(mn, MP[3 * i] * dir[0] + MP[3 * i + 1] * dir[1]);
      a = mn - 0.01;
      b = mn + 0.01;
    }
  }
  return {
    dir: [dir[0], dir[1]],
    ramp: [a, b],
    edge: P.hostEdge,
    ring: P.hostRing,
    sock: P.hostSock,
    ruff: P.hostRuff,
    blend: P.hostBlend,
    dusk: P.duskStops,
    perStrand: 0,
  };
}

const sb = (v) => Math.round(clamp(v, -1, 1) * 127) & 255;
const ub = (v) => Math.round(clamp(v) * 255);
const rsb = (x, i) => {
  const b = (x >>> (8 * i)) & 255;
  return (b > 127 ? b - 256 : b) / 127;
};

export function packed(ctx, Pk) {
  const G = ctx._groom;
  if (!G || !Pk.order) return;
  const { rec } = G,
    nc = Pk.nc,
    total = nc + (Pk.nw || 0);
  const hf = new Float32Array(Pk.head);
  const hasEx = Pk.head.byteLength >= total * 48 + nc * 16;
  const ex = hasEx ? new Uint32Array(Pk.head, total * 48, nc * 4) : null;
  for (let i = 0; i < nc; i++) {
    const s = Pk.order[i],
      w = rec.w[s];
    if (!(w > 0)) continue;
    if (rec.shade[s] > 0) hf[12 * i + 9] = rec.shade[s];
    if (!ex) continue;
    const reg = ex[4 * i + 1],
      slot = reg === 4 ? 0 : reg === 2 ? 2 : -1;
    if (slot >= 0) {
      const c = ex[4 * i + slot];
      const wh = mix(rsb(c, 1), rec.white[s] * (1 - rec.tear[s]), w * 0.5),
        tr = mix(rsb(c, 2), 0.4 * rec.tear[s], w);
      ex[4 * i + slot] = ((c & 0xff0000ff) | (sb(wh) << 8) | (sb(tr) << 16)) >>> 0;
    }
    ex[4 * i + 3] =
      (Math.max(1, ub(w)) | (ub(0.5 + rec.d[s] / 0.08) << 8) | (ub(rec.tear[s]) << 16) | (ub(rec.white[s]) << 24)) >>>
      0;
  }
  if (ctx.fx.groom) ctx.fx.groom.perStrand = hasEx ? 1 : 0;
}
