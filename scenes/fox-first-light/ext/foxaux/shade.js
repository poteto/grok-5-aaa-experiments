import { fur, ZONE, LAYER, hash } from './furlib.js';
import { ss, cl, mix } from './v3.js';
import { DEF, COATS, NK, TUNE, packKnobs } from './shade-knobs.js';
export { DEF, COATS };

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const satOf = (r, g, b) => {
  const m = Math.max(r, g, b, 1e-4);
  return (m - Math.min(r, g, b)) / m;
};
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127) & 255;
const th = (v) => {
  const x = v < -3 ? -3 : v > 3 ? 3 : v,
    x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
};
const u4 = (a, b, c, d) => (q8(a) | (q8(b) << 8) | (q8(c) << 16) | (q8(d) << 24)) >>> 0;
const cellKey = (x, y, z, c) =>
  (Math.imul(Math.floor(x / c), 73856093) ^
    Math.imul(Math.floor(y / c), 19349663) ^
    Math.imul(Math.floor(z / c), 83492791)) |
  0;

export function build(ctx) {
  const F = fur(ctx);
  if (!F) return;
  const O = { ...DEF, ...COATS[F.coat], ...(ctx.P.shade || {}) };
  if (O.hostTune && F.tune) F.tune = { ...TUNE, ...F.tune };
  ctx._shade = { O };
}

function smoothOver(ctx, A, c, it, lam) {
  const adj = ctx.getAdj?.();
  if (!adj) return ctx.smooth(A, c, it, lam);
  const n = ctx.n,
    off = adj.off,
    nb = adj.A,
    mark = new Uint8Array(n);
  let list = [];
  for (let v = 0; v < n; v++)
    for (let k = 0; k < c; k++)
      if (A[v * c + k] !== 0) {
        mark[v] = 1;
        list.push(v);
        break;
      }
  for (let r = 0, from = 0; r < it; r++) {
    const to = list.length;
    for (let i = from; i < to; i++) {
      const v = list[i];
      for (let e = off[v]; e < off[v + 1]; e++)
        if (!mark[nb[e]]) {
          mark[nb[e]] = 1;
          list.push(nb[e]);
        }
    }
    from = to;
  }
  const L = Int32Array.from(list);
  let src = A,
    dst = new Float32Array(A.length);
  for (let r = 0; r < it; r++) {
    for (let i = 0; i < L.length; i++) {
      const v = L[i],
        a = off[v],
        b = off[v + 1],
        o = v * c;
      if (a === b) {
        for (let k = 0; k < c; k++) dst[o + k] = src[o + k];
        continue;
      }
      const inv = 1 / (b - a);
      for (let k = 0; k < c; k++) {
        let s = 0;
        for (let e = a; e < b; e++) s += src[nb[e] * c + k];
        dst[o + k] = src[o + k] + (s * inv - src[o + k]) * lam;
      }
    }
    const t = src;
    src = dst;
    dst = t;
  }
  return src;
}

function lockIndex(cap) {
  let size = 1024;
  while (size < cap) size *= 2;
  const mask = size - 1,
    key = new Int32Array(size),
    val = new Int32Array(size).fill(-1);
  let n = 0;
  return {
    of(k) {
      let h = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d);
      h = (h ^ (h >>> 13)) & mask;
      while (val[h] >= 0 && key[h] !== k) h = (h + 1) & mask;
      if (val[h] < 0) {
        if (n > size * 0.8) return k & 1023;
        key[h] = k;
        val[h] = n++;
      }
      return val[h];
    },
    get n() {
      return n;
    },
  };
}

function vor(x, y, z, seed, out) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let d1 = 9,
    d2 = 9,
    id = 0;
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        let h = (Math.imul(X + i, 73856093) ^ Math.imul(Y + j, 19349663) ^ Math.imul(Z + k, 83492791) ^ seed) | 0;
        h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
        h ^= h >>> 12;
        const dx = X + i + (h & 255) / 255 - x,
          dy = Y + j + ((h >>> 8) & 255) / 255 - y,
          dz = Z + k + ((h >>> 16) & 255) / 255 - z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = h;
        } else if (d < d2) d2 = d;
      }
  out[0] = hash(id) * 2 - 1;
  out[1] = ss(0, 0.35, Math.sqrt(d2) - Math.sqrt(d1));
  return out;
}

export function settle(ctx) {
  const S = ctx._shade,
    F = ctx.fur;
  if (!S || !F) return;
  const { O } = S,
    C = ctx.C,
    K = ctx.K,
    n = ctx.n,
    I = ctx.m.index,
    P = C.pos,
    Q = C.color,
    nc = C.count;
  const R = F.sync ? F.sync() : F.rec;
  if (K !== 5) {
    ctx.fx.info.shade = 'needs 5 points per strand';
    return;
  }
  const G = C.groom;
  const on = (S.on = new Uint8Array(nc)),
    zone = (S.zone = new Uint8Array(nc));
  let cnt = 0,
    grown = 0;
  // which channels each zone's grower filled
  const fk = ['white', 'dark', 'griz', 'open', 'layer'],
    filled = {},
    fa = fk.map((k) => R[k]);
  for (const k of fk) filled[k] = new Uint8Array(8);
  const om = new Float64Array(8),
    on8 = new Float64Array(8),
    wTop = new Float64Array(8);
  for (let s = 0; s < nc; s++) {
    const z = R.zone[s] || 0;
    if (!z || z > 4 || !(R.on[s] > 0)) continue;
    grown++;
    om[z] += R.open[s];
    on8[z]++;
    if (R.white[s] > wTop[z]) wTop[z] = Math.min(1, R.white[s]);
    for (let k = 0; k < 5; k++) {
      const f = filled[fk[k]];
      if (!f[z] && (k === 3 ? Math.abs(fa[k][s] - 0.5) > 1e-3 : fa[k][s] !== 0)) f[z] = 1;
    }
  }
  for (let s = 0; s < nc; s++) {
    const z = R.zone[s] || 0;
    if (!z || z > 4 || !(C.width[s] > 0)) continue;
    const mine = R.on[s] > 0;
    if (!mine && (z === ZONE.head || !O.adopt)) continue;
    on[s] = mine ? 2 : 1;
    zone[s] = z;
    cnt++;
    // a grower that kept only the old modelling light on dark leg hair keeps it
    if (G?.on && G.on[s] && !(mine && G.d && G.d[12 * s + 5] > 0 && G.d[12 * s + 3] === 0)) G.on[s] = 0;
  }
  if (!cnt) {
    ctx.fx.info.shade = 'no strands';
    ctx._shade = null;
    return;
  }
  // ---- length, height off the skin and pigment of each hair, and what kind of fur it is
  const len = new Float32Array(nc),
    H = new Float32Array(nc * K),
    top = new Float32Array(2 * n);
  const col = new Float32Array(3 * nc),
    WH = new Float32Array(nc),
    DK = new Float32Array(nc),
    GZ = new Float32Array(nc),
    LU = new Float32Array(nc),
    WT = new Float32Array(nc);
  const W5 = [0, 0.05, 0.3, 0.4, 0.25];
  for (let s = 0; s < nc; s++) {
    if (!on[s]) continue;
    const z = zone[s],
      mine = on[s] === 2,
      o = 3 * K * s,
      nx = C.nrm[3 * s],
      ny = C.nrm[3 * s + 1],
      nz = C.nrm[3 * s + 2];
    let L = 0,
      r = 0,
      g = 0,
      b = 0;
    for (let i = 1; i < K; i++) {
      const q = o + 3 * i,
        a = P[q] - P[q - 3],
        c = P[q + 1] - P[q - 2],
        d = P[q + 2] - P[q - 1];
      L += Math.sqrt(a * a + c * c + d * d);
      H[K * s + i] = Math.max(0, (P[q] - P[o]) * nx + (P[q + 1] - P[o + 1]) * ny + (P[q + 2] - P[o + 2]) * nz);
      r += Q[q] * W5[i];
      g += Q[q + 1] * W5[i];
      b += Q[q + 2] * W5[i];
    }
    len[s] = L;
    col[3 * s] = r;
    col[3 * s + 1] = g;
    col[3 * s + 2] = b;
    const w = (WT[s] = L * C.width[s] * (R.layer[s] === LAYER.under ? 0.4 : 1) + 1e-10);
    const t = 3 * C.tri[s],
      ht = Math.max(H[K * s + 3], H[K * s + 4]);
    for (let j = 0; j < 3; j++) {
      const v = 2 * I[t + j];
      top[v] += w * ht;
      top[v + 1] += w;
    }
    const l = (LU[s] = Math.max(lum(r, g, b), 0.004));
    WH[s] = mine && filled.white[z] ? cl(R.white[s]) : (1 - ss(0.3, 0.6, satOf(r, g, b))) * ss(0.2, 0.4, l);
    DK[s] = mine && filled.dark[z] ? cl(R.dark[s]) : ss(0.11, 0.05, l);
    let griz = mine && filled.griz[z] ? cl(R.griz[s]) : 0;
    if (!mine && z !== ZONE.leg) {
      const v = I[t];
      griz =
        z === ZONE.tail
          ? 0.5
          : cl(
              0.15 + 0.7 * Math.max(F.v.back[v], 1 - ss(0.1, 0.5, F.v.along[v])) * (1 - 0.6 * ss(0.7, 1, F.v.along[v])),
            );
    }
    GZ[s] = griz * (1 - WH[s]) * (1 - DK[s]);
  }
  // ---- how much coat lies over each point: its depth below the outer coat around it
  const TP = smoothOver(ctx, top, 2, 4, 0.6),
    vis = H,
    VS = new Float32Array(nc);
  for (let s = 0; s < nc; s++) {
    if (!on[s]) continue;
    const t = 3 * C.tri[s],
      a = 2 * I[t],
      b = 2 * I[t + 1],
      c = 2 * I[t + 2];
    const hc = Math.max((TP[a] + TP[b] + TP[c]) / Math.max(TP[a + 1] + TP[b + 1] + TP[c + 1], 1e-20), 0.002);
    for (let i = 0; i < K; i++) {
      const d = Math.max(0, 1.25 * hc - H[K * s + i]) / hc;
      vis[K * s + i] = 1 / (1 + 0.45 * d * d + 0.25 * d);
    }
    VS[s] = 0.6 * vis[K * s + 3] + 0.4 * vis[K * s + 2];
  }
  // ---- means over the skin around, kept apart for coloured, pale and dark fur so that borders stay put.
  // A grower may mark its pale hairs below 1 to keep some of their tint; they still belong together.
  const wCut = Array.from(wTop, (w) => (w > 0.3 ? 0.5 * w : 0.5)),
    CL = new Uint8Array(nc);
  const NC = 5,
    acc = new Float32Array(n * NC * 3);
  for (let s = 0; s < nc; s++) {
    if (!on[s]) continue;
    const c = (CL[s] = WH[s] > (on[s] === 2 && zone[s] !== ZONE.head ? wCut[zone[s]] : 0.5) ? 1 : DK[s] > 0.5 ? 2 : 0);
    const t = 3 * C.tri[s],
      w = WT[s];
    for (let j = 0; j < 3; j++) {
      const o = (I[t + j] * 3 + c) * NC;
      acc[o] += w * col[3 * s];
      acc[o + 1] += w * col[3 * s + 1];
      acc[o + 2] += w * col[3 * s + 2];
      acc[o + 3] += w * VS[s];
      acc[o + 4] += w;
    }
  }
  const A = smoothOver(ctx, acc, NC * 3, 6, 0.7);
  // ---- means within each lock
  const ids = lockIndex(Math.max(nc >> 1, 4096) * 2),
    lk = new Int32Array(nc);
  let sum = new Float64Array(8 * 65536);
  for (let s = 0; s < nc; s++) {
    if (!on[s]) continue;
    const q = 3 * (K * s + 3);
    const id =
      on[s] === 2 && R.lock[s] >= 0
        ? R.lock[s] & 0x1fffffff
        : (cellKey(P[q], P[q + 1], P[q + 2], 0.008) & 0x1fffffff) | 0x20000000;
    const i = ids.of((id << 2) | CL[s] | 0);
    if (8 * i >= sum.length) {
      const s2 = new Float64Array(sum.length * 2);
      s2.set(sum);
      sum = s2;
    }
    lk[s] = i;
    const w = WT[s],
      j = 8 * i;
    sum[j] += w * LU[s];
    sum[j + 1] += w * VS[s];
    sum[j + 2] += w;
    sum[j + 3]++;
    for (let k = 1; k < 5; k++) sum[j + 3 + k] += w * vis[K * s + k];
  }
  const nl = ids.n;
  // ---- per strand and per point
  const MX = new Float32Array(nc);
  let mxs = 0,
    mxn = 0;
  const rec2 = (S.rec2 = new Uint32Array(nc)),
    va = [0, 0],
    vb = [0, 0],
    VC = new Float32Array(4 * nl).fill(9),
    ls = O.lockSize || 0.009;
  const rec = (S.rec = new Uint32Array(4 * nc)),
    pt = (S.pt = new Uint32Array(nc * K)),
    ao = (S.ao = new Uint8Array(nc * K));
  // the profile the host's response was calibrated on
  const AO = [0.5, 0.61, 0.71, 0.82, 0.91],
    OP = [0.3, 0.47, 0.66, 0.78, 0.85];
  const m = new Float64Array(NC),
    bs = O.bundle || 0.0016,
    gs = O.group || 0.004;
  let vF = 0,
    vC = 0,
    vA = 0,
    vN = 0,
    vW = 0,
    vWN = 0;
  for (let s = 0; s < nc; s++) {
    if (!on[s]) continue;
    const z = zone[s],
      mine = on[s] === 2,
      t = 3 * C.tri[s],
      L = len[s],
      c = CL[s];
    const o0 = (I[t] * 3 + c) * NC,
      o1 = (I[t + 1] * 3 + c) * NC,
      o2 = (I[t + 2] * 3 + c) * NC;
    for (let k = 0; k < NC; k++) m[k] = A[o0 + k] + A[o1 + k] + A[o2 + k];
    const r = col[3 * s],
      gg = col[3 * s + 1],
      b = col[3 * s + 2],
      l = LU[s];
    if (m[4] > 0) for (let k = 0; k < 4; k++) m[k] /= m[4];
    else {
      m[0] = r;
      m[1] = gg;
      m[2] = b;
      m[3] = VS[s];
    }
    const white = WH[s],
      dark = DK[s],
      griz = GZ[s];
    const layer = mine && filled.layer[z] ? R.layer[s] : LAYER.none;
    const i4 = 8 * lk[s],
      few = ss(2, 8, sum[i4 + 3]),
      iw = 1 / sum[i4 + 2];
    const lm = Math.max(lum(m[0], m[1], m[2]), 0.004);
    // a lock of a few hairs has no mean of its own
    const ll = mix(lm, sum[i4] * iw, few),
      lv = mix(m[3], sum[i4 + 1] * iw, few);
    const fineD = cl(Math.log2(l / ll), -1.5, 1.5);
    let clumpD = cl(Math.log2(ll / lm), -1.5, 1.5);
    const longK = 0.35 + 0.65 * ss(0.008, 0.025, L);
    const open = mine && filled.open[z] ? cl((R.open[s] - om[z] / on8[z]) * 2, -1, 1) : 0;
    const tone = mine ? cl(R.tone[s] || 0, -1, 1) : 0;
    const lockR = cl(0.6 * th((lv - m[3]) * 5) * longK + 0.7 * open, -1, 1);
    // head strands keep their grower's points, so their fine relief rides here
    if (z === ZONE.head) clumpD = 1.5 * th((VS[s] - lv) * 5) * few;
    const q2 = 3 * (K * s + 2);
    if (z !== ZONE.head) {
      if (c === 0 && (s & 3) === 0) {
        vF += fineD * fineD;
        vC += clumpD * clumpD;
        let va = 0;
        for (let i = 2; i < 5; i++) {
          const q = 3 * (K * s + i),
            a = Math.log2(Math.max(lum(Q[q], Q[q + 1], Q[q + 2]), 0.004) / l);
          va += W5[i] * a * a;
        }
        vA += va / 0.95;
        vN++;
      }
      if (c === 1) {
        vW += fineD * fineD;
        vWN++;
      }
      const hostK = ss(0.01, 0.03, L);
      for (let i = 0; i < K; i++) {
        // this hair against its lock, at this point
        const d = i ? th((vis[K * s + i] - sum[i4 + 3 + i] * iw) * 5) * few * longK : 0;
        const a = mix(0.7 + 0.0625 * i, AO[i], hostK),
          a0 = C.ao ? C.ao[K * s + i] : AO[i];
        ao[K * s + i] = q8(mix(a, cl(a0, 0.2, 1), 0.1));
        pt[K * s + i] = u4(mix(1, OP[i], hostK), 0.5 + 0.5 * d, vis[K * s + i], 0.5 + 0.5 * tone);
      }
    }
    const guard = layer === LAYER.none ? 0.5 : ([0.5, 0, 0.5, 1, 1][layer] ?? 0.5);
    const v0 = I[t];
    const back =
      z === ZONE.body
        ? cl(ss(0.6, 0.95, F.v.h[v0]) * ss(-0.1, 0.6, C.nrm[3 * s + 1]) * (1 - 0.7 * ss(0.7, 1, F.v.along[v0])))
        : 0;
    const zb = (z - 1) | (Math.round(back * 63) << 2);
    const x3 = P[q2 + 3],
      y3 = P[q2 + 4],
      z3 = P[q2 + 5];
    const bund = hash(cellKey(x3, y3, z3, bs) ^ 0x2f6b);
    // small groups of hairs, drawn out along the lie, that share one tick or one dark tip; large enough to read in the film
    const gx = x3 * 0.8 - y3 * 0.6,
      gy = x3 * 0.6 + y3 * 0.8,
      g1 = z === ZONE.tail ? gs * 1.6 : gs;
    const grp = hash(cellKey(gx * 0.55, gy, z3, g1) ^ 0x51a7);
    if (z === ZONE.head) {
      const o = 3 * K * s;
      rec2[s] =
        ((q8(Math.max(ss(0.35, 0.27, P[o]), 0.45 * ss(0.395, 0.425, P[o + 1]))) << 8) |
          (q8(Math.max(ss(0.31, 0.26, P[o]), 0.6 * ss(0.4, 0.43, P[o + 1]))) << 24)) >>>
        0;
    }
    if (z !== ZONE.head) {
      // locks of two sizes laid along the lie of the hair, each at its own height with a gap between
      const o = 3 * K * s,
        sz = z === ZONE.tail ? ls * 1.8 : z === ZONE.leg ? ls * 0.6 : ls;
      const rx = P[o],
        ry = P[o + 1],
        rz = P[o + 2];
      const fx = z === ZONE.tail ? rx * 0.45 : (rx * 0.75 - ry * 0.66) * 0.5,
        fy = z === ZONE.tail ? ry : rx * 0.66 + ry * 0.75;
      const li = 4 * lk[s];
      if (VC[li] === 9) {
        vor(fx / sz, fy / sz, rz / sz, 0x1234, va);
        vor(fx / (sz * 2.3) + 7.1, fy / (sz * 2.3), rz / (sz * 2.3), 0x777, vb);
        VC[li] = va[0];
        VC[li + 1] = va[1];
        VC[li + 2] = vb[0];
        VC[li + 3] = vb[1];
      } else {
        va[0] = VC[li];
        va[1] = VC[li + 1];
        vb[0] = VC[li + 2];
        vb[1] = VC[li + 3];
      }
      MX[s] = 0.55 * va[0] + 0.45 * vb[0] - 0.55 * (1 - va[1]) - 0.3 * (1 - vb[1]) + 0.2 + 0.4 * lockR;
      mxs += MX[s];
      mxn++;
      const al = F.v.along[v0],
        hh = F.v.h[v0],
        body = z === ZONE.body ? 1 : 0;
      const front = body * Math.max(ss(0.45, 0.75, al) * (1 - back), ss(0.14, 0.24, rx) * ss(0.25, 0.32, ry));
      const haunch = body * ss(-0.06, -0.12, rx) * (1 - 0.6 * back) * ss(0.17, 0.24, ry);
      // hollows the sky reaches less: under the belly, behind the shoulder, ahead of the thigh
      const trunk = ss(-0.13, -0.07, rx) * ss(0.16, 0.1, rx);
      // the upper legs stay clear
      const crease =
        body *
        ss(0.17, 0.225, ry) *
        Math.max(
          ss(0.55, 0.22, hh) * trunk,
          0.75 * Math.exp(-(((rx - 0.05) / 0.03) ** 2)) * ss(0.75, 0.45, hh),
          0.6 * Math.exp(-(((rx + 0.07) / 0.035) ** 2)) * ss(0.65, 0.35, hh),
        );
      // on the tail the same channel marks its upper side
      const up = z === ZONE.tail ? ss(-0.1, 0.7, C.nrm[3 * s + 1]) : 0;
      rec2[s] = ((q8(front) << 8) | (q8(z === ZONE.tail ? up : haunch) << 16) | (q8(crease) << 24)) >>> 0;
    }
    // grizzle stays on back, rump and haunch; shoulders and flank keep their clear russet
    const gz1 = z === ZONE.body ? griz * (1 - 0.7 * ss(0.42, 0.6, F.v.along[v0]) * ss(0.72, 0.5, F.v.h[v0])) : griz;
    rec[4 * s] = (q8(white) | (q8(dark) << 8) | (q8(gz1) << 16) | (zb << 24)) >>> 0;
    rec[4 * s + 1] = (s8(lockR) | (s8(fineD / 1.5) << 8) | (s8(guard * 2 - 1) << 16) | (s8(clumpD / 1.5) << 24)) >>> 0;
    rec[4 * s + 2] = u4(Math.sqrt(r), Math.sqrt(gg), Math.sqrt(b), grp);
    rec[4 * s + 3] = u4(Math.sqrt(m[0]), Math.sqrt(m[1]), Math.sqrt(m[2]), Math.max(1 / 255, bund));
  }
  // locks of mixed size neither lift nor darken the coat as a whole
  const mxm = mxn ? mxs / mxn : 0;
  for (let s = 0; s < nc; s++) if (on[s] && zone[s] !== ZONE.head) rec2[s] = (rec2[s] | s8(MX[s] - mxm)) >>> 0;
  const t0 = F.pal.tick || [0.62, 0.5, 0.36];
  S.fixed = [
    t0[0],
    t0[1],
    t0[2],
    0,
    vN ? vF / vN : 0.05,
    vN ? vC / vN : 0.05,
    vN ? vA / vN : 0.1,
    vWN ? vW / vWN : 0.02,
  ];
  S.stat = { n: cnt, grown, locks: nl, sd: S.fixed.slice(4).map((v) => +Math.sqrt(v).toFixed(2)) };
}

export function packed(ctx, Pk) {
  const S = ctx._shade;
  if (!S?.rec || !Pk.order) return;
  const { O, rec, rec2, pt, ao, on, zone } = S,
    nc = Pk.nc,
    K = Pk.K;
  const src =
    Pk.pts instanceof Uint32Array
      ? Pk.pts
      : new Uint32Array(Pk.pts.buffer || Pk.pts, Pk.pts.byteOffset || 0, Pk.pts.byteLength >> 2);
  const base = src.length >> 2,
    out = new Uint32Array(src.length + 4 * (NK + nc + Math.ceil(nc / 4)));
  out.set(src);
  out.set(new Uint32Array(packKnobs(O, S.fixed).buffer), 4 * base);
  for (let i = 0; i < nc; i++) {
    const s = Pk.order[i];
    if (!on[s]) continue;
    const o = 4 * (base + NK + i);
    for (let k = 0; k < 4; k++) out[o + k] = rec[4 * s + k];
    out[4 * (base + NK + nc) + i] = rec2[s];
    if (zone[s] === ZONE.head) continue; // the head keeps what its grower packed
    for (let k = 0; k < K; k++) {
      const q = 4 * (K * i + k);
      out[q + 3] = pt[K * s + k];
      out[q + 2] = ((out[q + 2] & 0xffffff) | (ao[K * s + k] << 24)) >>> 0;
      if (k < 3 && !(O.hostLock > 0)) out[q + 1] = (out[q + 1] & 0xffff) >>> 0;
    }
  }
  Pk.pts = out;
  ctx.fx.shade = { O, base, fixed: S.fixed, nc };
  ctx.fx.info.shade = S.stat;
}
