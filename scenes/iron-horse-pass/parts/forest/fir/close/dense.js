//
//
import { rng, clamp, sat, mix, ss } from './kit.js';

export const TW = 256,
  TH = 512,
  NSL = 3,
  NMIP = 6,
  GX = 8,
  GY = 16;
export const Y0 = -0.02,
  Y1 = 1.02;
//
export const SUNA = [2.5, 3.75];
const ST = 12; //

export function strokes(cap = 40000) {
  let d = new Float32Array(cap * ST),
    n = 0;
  return {
    get d() {
      return d;
    },
    get n() {
      return n;
    },
    //
    add(x0, y0, z0, x1, y1, z1, r0, r1, kind, tone, loc, sl) {
      if ((n + 1) * ST > d.length) {
        const e = new Float32Array(d.length * 2);
        e.set(d);
        d = e;
      }
      const o = n++ * ST;
      d[o] = x0;
      d[o + 1] = y0;
      d[o + 2] = z0;
      d[o + 3] = x1;
      d[o + 4] = y1;
      d[o + 5] = z1;
      d[o + 6] = r0;
      d[o + 7] = r1;
      d[o + 8] = kind;
      d[o + 9] = tone;
      d[o + 10] = loc;
      d[o + 11] = sl;
    },
  };
}

//
export function outline(sp, wide = 1, keep = 0.3) {
  const base0 = sp.base,
    CAP = [0.2, 0.4, 0.58, 0.78, 1.0, 1.3, 1.4, 1.4];
  let m0 = 0;
  for (let i = 0; i < 8; i++) m0 = Math.max(m0, (sp.L[i] + sp.R[i]) / 2);
  const L = sp.L.map((x) => x),
    R = sp.R.map((x) => x);
  for (let i = 0; i < 8; i++) {
    L[i] = Math.min(L[i], CAP[i] * m0);
    R[i] = Math.min(R[i], CAP[i] * m0);
  }
  const base = sp.base > 0.12 ? 0.12 + (sp.base - 0.12) * 0.5 : sp.base;
  let mx = 0,
    sL = 0,
    sR = 0;
  for (let i = 0; i < 8; i++) {
    mx = Math.max(mx, L[i] + R[i]);
    sL += L[i];
    sR += R[i];
  }
  const k = sp.w / mx,
    top = 1 - (sp.dead || 0),
    len = top - base,
    avg = Math.max(1e-3, (sL + sR) / 16);
  const prof = (P, s) => {
    const x = clamp(s * 8 - 0.5, 0, 6.999),
      i = x | 0;
    return mix(P[i], P[i + 1], x - i);
  };
  const tp = clamp((sp.taper || 1.1) * 1.1, 1.15, 1.5);
  let A = 0;
  for (let i = 0; i < 8; i++) A += ((L[i] + R[i]) * k * (top - base0)) / 8;
  const reach = (y, a) => {
    const s = (top - y) / len,
      c = Math.cos(a),
      tip = s < 0.07 ? 0.3 + (Math.max(0, s) / 0.07) * 0.7 : 1;
    const l = prof(L, s),
      r = prof(R, s),
      dd = prof(Math.sin(a) > 0 ? L : R, Math.min(1, s * 0.85 + 0.1));
    const cone = (0.02 + 1.45 * Math.pow(sat(s / 0.95), tp)) * (s > 0.95 ? 1 - (s - 0.95) * 2 : 1),
      mean = avg * 1.55 * cone;
    const tr = Math.abs(c) * (c > 0 ? r : l) + (1 - Math.abs(c)) * (0.5 * dd + 0.25 * (l + r));
    const side = clamp((c > 0 ? sR : sL) / (avg * 8), 0.75, 1.3);
    return ((1.1 - keep) * mean * (1 + (side - 1) * Math.abs(c)) + keep * tr) * k * tip * wide;
  };
  const cx = (y) =>
    (sp.lean || 0) * y + (sp.bend || 0) * Math.sin(y * 5.0) * y * 1.5 - (sp.bend || 0) * 0.4 * Math.sin(y * 11);
  return { base, top, len, A, reach, cx };
}

//
export function trunk(S, limbs, cx, r0, top, R, sl = 1) {
  const N = 40,
    load = new Float32Array(N + 1);
  for (const b of limbs) {
    const i = clamp(Math.floor(b.y * N), 0, N);
    load[i] += b.l * b.l * (b.bare ? 0.3 : 1);
  }
  let acc = 0;
  const cum = new Float32Array(N + 1);
  for (let i = N; i >= 0; i--) {
    acc += load[i];
    cum[i] = acc;
  }
  const tot = cum[0] || 1;
  const rad = (y) => {
    const i = clamp(Math.floor(y * N), 0, N),
      f = Math.sqrt(cum[i] / tot);
    return Math.max(
      0.0012,
      r0 * (0.55 * f + 0.45 * Math.pow(sat(1 - y), 0.9)) * (1 + 0.35 * Math.exp(-Math.max(0, y) * 25)),
    );
  };
  const ph = R() * 9;
  for (let i = -1; i < N; i++) {
    const y0 = i / N,
      y1 = (i + 1) / N,
      dead = y0 > top - 0.005;
    const t = 0.5 + 0.3 * Math.sin(i * 1.7 + ph) + 0.2 * (R() - 0.5);
    S.add(
      cx(y0),
      y0,
      0,
      cx(y1),
      y1,
      0,
      rad(y0),
      rad(y1),
      dead ? 2 : 1,
      sat(t),
      sat(0.6 + 0.8 * Math.sin(i * 0.9 + ph) + 0.5 * Math.sin(i * 2.3 + ph * 2)),
      sl,
    );
  }
  return rad;
}

//
function lightField(S, ext, sunEl, o) {
  const G = 36,
    H = 128,
    cs = (2 * ext) / G,
    cy = 1.08 / H,
    GG = G * G,
    D = new Float32Array(GG * H),
    d = S.d,
    n = S.n;
  const ic = 1 / cs,
    iy = 1 / cy,
    vol = cs * cs * cy;
  for (let i = 0; i < n; i++) {
    const p = i * ST,
      kind = d[p + 8];
    const dx = d[p + 3] - d[p],
      dy = d[p + 4] - d[p + 1],
      dz = d[p + 5] - d[p + 2],
      l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const a = l * (d[p + 6] + d[p + 7]) * (kind ? 0.5 : 1) * (o.fk || 1);
    const m = Math.max(1, Math.ceil(l / (cs * 0.8)));
    for (let s = 0; s < m; s++) {
      const f = (s + 0.5) / m,
        x = ((d[p] + dx * f + ext) * ic) | 0,
        y = ((d[p + 1] + dy * f + 0.03) * iy) | 0,
        z = ((d[p + 2] + dz * f + ext) * ic) | 0;
      if (x >= 0 && y >= 0 && z >= 0 && x < G && y < H && z < G) D[y * GG + z * G + x] += a / m / vol;
    }
  }
  const step = cs * 0.9;
  const trace = (x, y, z, dx, dy, dz, maxs) => {
    let t = 0,
      px = (x + ext) * ic + dx * step * ic * 0.8,
      py = (y + 0.03) * iy + dy * step * iy * 0.8,
      pz = (z + ext) * ic + dz * step * ic * 0.8;
    const sx = dx * step * ic,
      sy = dy * step * iy,
      sz = dz * step * ic;
    for (let s = 0; s < maxs; s++) {
      if (px < 0 || py < 0 || pz < 0 || px >= G || py >= H || pz >= G) break;
      t += D[(py | 0) * GG + (pz | 0) * G + (px | 0)];
      px += sx;
      py += sy;
      pz += sz;
    }
    return t * step;
  };
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl);
  const dirs = SUNA.map((a) => [Math.cos(a) * ce, se, Math.sin(a) * ce]);
  const sky = [
    [0, 1, 0],
    [0.8, 0.6, 0],
    [-0.8, 0.6, 0],
    [0, 0.6, 0.8],
    [0, 0.6, -0.8],
    [0.3, 0.2, 0.93],
  ];
  const memo = new Int32Array(GG * H).fill(-1),
    T = new Float32Array(n * 3),
    M = new Float32Array(n * 3);
  let nm = 0;
  for (let i = 0; i < n; i++) {
    const p = i * ST,
      x = (d[p] + d[p + 3]) / 2,
      y = (d[p + 1] + d[p + 4]) / 2,
      z = (d[p + 2] + d[p + 5]) / 2;
    const gx = clamp(((x + ext) * ic) | 0, 0, G - 1),
      gy = clamp(((y + 0.03) * iy) | 0, 0, H - 1),
      gz = clamp(((z + ext) * ic) | 0, 0, G - 1),
      c = gy * GG + gz * G + gx;
    let k = memo[c];
    if (k < 0) {
      k = memo[c] = nm++;
      M[k * 3] = trace(x, y, z, dirs[0][0], dirs[0][1], dirs[0][2], 50);
      M[k * 3 + 1] = trace(x, y, z, dirs[1][0], dirs[1][1], dirs[1][2], 50);
      let v = 0;
      for (const s of sky) v += Math.exp(-trace(x, y, z, s[0], s[1], s[2], 16) * (o.skyK || 1.2));
      M[k * 3 + 2] = v / sky.length;
    }
    T[i * 3] = M[k * 3];
    T[i * 3 + 1] = M[k * 3 + 1];
    T[i * 3 + 2] = M[k * 3 + 2];
  }
  return T;
}

const SCR = {};
export const scratch = (k, n) => {
  const a = (SCR[k] ||= new Float32Array(n));
  a.fill(0);
  return a;
};
//
//
export function bake(S, O, sunEl, o = {}) {
  const d = S.d,
    n = S.n;
  let ext = 0.08;
  const xs = [];
  for (let i = 0; i < n; i += 3) xs.push(Math.max(Math.abs(d[i * ST]), Math.abs(d[i * ST + 3])));
  const xs2 = Float32Array.from(xs).sort();
  ext = clamp((xs2[Math.floor(xs2.length * (o.xq || 0.995))] || 0.1) * 1.04 + 0.006, 0.08, 0.4);
  let zext = ext;
  for (let i = 0; i < n; i += 7) zext = Math.max(zext, Math.abs(d[i * ST + 2]));
  //
  let fk = o.fk || 1;
  if (o.fill) {
    let fa = 0;
    for (let i = 0; i < n; i++) {
      const p = i * ST;
      if (d[p + 8]) continue;
      fa +=
        Math.hypot(d[p + 3] - d[p], d[p + 4] - d[p + 1], (d[p + 5] - d[p + 2]) * 0.5) * (d[p + 6] + d[p + 7]) +
        3 * d[p + 6] * d[p + 6];
    }
    fk *= clamp(Math.pow((o.fill * O.A * (o.lai || 4)) / Math.max(fa, 1e-4), 0.7), 0.7, 1.4);
  }
  const T = lightField(S, Math.min(0.45, zext), sunEl, { ...o, fk });
  const SS = 2,
    W = TW * SS,
    H = TH * SS,
    sx = W / (2 * ext),
    sy = H / (Y1 - Y0);
  const zb = (SCR.zb ||= new Float32Array(W * H * NSL)),
    ib = (SCR.ib ||= new Int32Array(W * H * NSL));
  zb.fill(-1e9);
  ib.fill(-1);
  const wk = o.wk || 1,
    wpush = o.wpush || 0,
    tpush = o.tpush || 0;
  //
  const od = o.target ? scratch('od', TW * TH * NSL) : null,
    sh2 = o.splat || 1;
  let hs = 12345;
  for (let i = 0; i < n; i++) {
    const p = i * ST,
      kind = d[p + 8],
      sl = d[p + 11],
      off = sl * W * H;
    const x0 = (d[p] + ext) * sx,
      y0 = (Y1 - d[p + 1]) * sy,
      x1 = (d[p + 3] + ext) * sx,
      y1 = (Y1 - d[p + 4]) * sy;
    let z0 = d[p + 2],
      z1 = d[p + 5];
    if (kind) {
      const pu = z0 === 0 && z1 === 0 ? tpush * d[p + 10] : wpush;
      z0 += pu;
      z1 += pu;
    }
    const rk = kind ? wk : fk,
      r0 = d[p + 6] * rk * sy,
      r1 = d[p + 7] * rk * sy,
      ax = sx / sy;
    if (od && !kind) {
      //
      const L = Math.hypot(x1 - x0, y1 - y0) / SS,
        st = Math.max(1, Math.ceil(L * 1.5)),
        so = sl * TW * TH;
      const amt = ((Math.max(L, 0.5) / st) * (r0 + r1)) / SS;
      for (let s = 0; s < st; s++) {
        const f = (s + 0.5) / st,
          fx = (x0 + (x1 - x0) * f) / SS - 0.5,
          fy = (y0 + (y1 - y0) * f) / SS - 0.5,
          X = Math.floor(fx),
          Y = Math.floor(fy),
          u2 = sat((fx - X - 0.5) * sh2 + 0.5),
          v2 = sat((fy - Y - 0.5) * sh2 + 0.5),
          z = z0 + (z1 - z0) * f;
        for (let q = 0; q < 4; q++) {
          const xx = X + (q & 1),
            yy = Y + (q >> 1);
          if (xx < 0 || yy < 0 || xx >= TW || yy >= TH) continue;
          const w = (q & 1 ? u2 : 1 - u2) * (q >> 1 ? v2 : 1 - v2);
          od[so + yy * TW + xx] += amt * w;
          const k = off + (yy * SS + (q >> 1)) * W + xx * SS + (q & 1);
          if (z > zb[k]) {
            zb[k] = z;
            ib[k] = i;
          }
        }
      }
      continue;
    }
    const len = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)),
      steps = Math.max(1, Math.ceil(len / Math.max(0.7, Math.min(r0, r1) * 1.1)));
    for (let s = 0; s <= steps; s++) {
      const f = s / steps,
        cx = x0 + (x1 - x0) * f,
        cy = y0 + (y1 - y0) * f,
        z = z0 + (z1 - z0) * f,
        r = r0 + (r1 - r0) * f;
      if (r < 0.75) {
        hs = (Math.imul(hs, 1664525) + 1013904223) >>> 0;
        if ((hs >>> 8) / 16777216 > r * 2 * (kind ? 1.2 : 1)) continue;
        const X = cx | 0,
          Y = cy | 0;
        if (cx < 0 || cy < 0 || X >= W || Y >= H) continue;
        const q = off + Y * W + X;
        if (z > zb[q]) {
          zb[q] = z;
          ib[q] = i;
        }
        continue;
      }
      const rx = r * ax,
        xa = Math.max(0, Math.floor(cx - rx)),
        xb = Math.min(W - 1, Math.floor(cx + rx)),
        ya = Math.max(0, Math.floor(cy - r)),
        yb = Math.min(H - 1, Math.floor(cy + r));
      const ir = 1 / r,
        irx = 1 / rx;
      for (let Y = ya; Y <= yb; Y++) {
        const ey = (Y + 0.5 - cy) * ir,
          e2 = ey * ey;
        if (e2 > 1) continue;
        const hw = Math.sqrt(1 - e2) * rx,
          A = Math.max(xa, Math.ceil(cx - hw - 0.5)),
          Z = Math.min(xb, Math.floor(cx + hw - 0.5));
        for (let q = off + Y * W + A, qe = off + Y * W + Z; q <= qe; q++)
          if (z > zb[q]) {
            zb[q] = z;
            ib[q] = i;
          }
      }
    }
  }
  //
  const sm = [[], []],
    sa = [];
  for (let q = 0; q < ib.length; q += 61) {
    const i = ib[q];
    if (i >= 0 && !d[i * ST + 8]) {
      sm[0].push(T[i * 3]);
      sm[1].push(T[i * 3 + 1]);
      sa.push(T[i * 3 + 2]);
    }
  }
  const srt = (a) => Float32Array.from(a).sort();
  sm[0] = srt(sm[0]);
  sm[1] = srt(sm[1]);
  const sa2 = srt(sa);
  const kt = sm.map((a) => (o.med ?? 0.9) / Math.max(0.02, a[a.length >> 1] || 1)),
    lo = sa2[(sa2.length * 0.05) | 0] || 0,
    hi = sa2[(sa2.length * 0.97) | 0] || 1;
  //
  const V = new Float32Array(n * 5),
    rr = new Float32Array(65);
  for (let i = 0; i <= 64; i++) {
    const y = clamp(i / 64, O.base, O.top - 0.01);
    rr[i] = Math.max(0.02, (O.reach(y, 0) + O.reach(y, Math.PI)) / 2);
  }
  const sm2 = o.smooth ?? 0.35,
    lk = o.loc ?? 0.5,
    sk = o.sunK ?? 1.3;
  const dirs = SUNA.map((a) => [Math.cos(a), Math.sin(a)]);
  for (let i = 0; i < n; i++) {
    const p = i * ST,
      x = (d[p] + d[p + 3]) / 2,
      y = (d[p + 1] + d[p + 4]) / 2,
      z = (d[p + 2] + d[p + 5]) / 2,
      kind = d[p + 8],
      loc = d[p + 10];
    const u = sat((y - O.base) / O.len),
      R = rr[clamp((y * 64) | 0, 0, 64)],
      fx = (x - O.cx(y)) / R,
      fz = z / R;
    for (let q = 0; q < 2; q++) {
      const fl = fx * dirs[q][0] + fz * dirs[q][1];
      const g = Math.max(0, 0.62 * (1.25 - 0.6 * u) * (1.05 - 1.3 * fl));
      const tau = mix(T[i * 3 + q] * kt[q], g * 1.5, sm2);
      V[i * 5 + q] = sat(1.15 * Math.exp(-Math.max(0, tau - loc * lk) * sk));
    }
    const rad = Math.min(1.2, Math.hypot(fx, fz));
    V[i * 5 + 2] = sat(
      mix(sat((T[i * 3 + 2] - lo) / Math.max(0.05, hi - lo)), sat(0.1 + 0.6 * rad + 0.25 * u), 0.3) + loc * 0.25,
    );
    V[i * 5 + 3] = d[p + 9];
    V[i * 5 + 4] = kind === 2 ? 1 : kind ? 0.75 : 0;
  }
  //
  const NC = 7,
    B = scratch('B', TW * TH * (NSL + 2) * NC);
  let area = 0,
    ks = 1;
  const cap = o.cap || 1;
  if (od) {
    const N = TW * TH,
      want = ((o.target / (2 * ext * (Y1 - Y0))) * N) / 7,
      smp = new Float32Array(N);
    let ns = 0;
    let lo2 = 0.3,
      hi2 = 6;
    for (let i = 0; i < N; i += 7) {
      const a = od[i],
        b = od[N + i],
        c = od[2 * N + i];
      if (a + b + c > 0) {
        smp[ns++] = a;
        smp[ns++] = b;
        smp[ns++] = c;
      }
    }
    for (let it = 0; it < 11; it++) {
      ks = Math.sqrt(lo2 * hi2);
      let a = 0;
      for (let i = 0; i < ns; i += 3) {
        let tr = 1;
        for (let sl = 0; sl < 3; sl++) {
          const t = smp[i + sl];
          if (t > 0) tr *= 1 - cap * (1 - Math.exp(-ks * t));
        }
        a += 1 - tr;
      }
      if (a < want) lo2 = ks;
      else hi2 = ks;
    }
    fk = Math.min(ks, 1.5);
  }
  const TR = scratch('tr', TW * TH);
  for (let sl = 0; sl < NSL; sl++) {
    const off = sl * W * H;
    for (let y = 0; y < TH; y++)
      for (let x = 0, q0 = off + y * SS * W; x < TW; x++, q0 += SS) {
        const i0 = ib[q0],
          i1 = ib[q0 + 1],
          i2 = ib[q0 + W],
          i3 = ib[q0 + W + 1];
        if ((i0 & i1 & i2 & i3) < 0) continue;
        let c = 0,
          a0 = 0,
          a1 = 0,
          a2 = 0,
          a3 = 0,
          a4 = 0,
          a5 = 0,
          wd = 0;
        for (let j = 0; j < 4; j++) {
          const i = j === 0 ? i0 : j === 1 ? i1 : j === 2 ? i2 : i3;
          if (i < 0) continue;
          c++;
          const v = i * 5;
          a0 += V[v];
          a1 += V[v + 1];
          a2 += V[v + 2];
          a3 += V[v + 3];
          a4 += V[v + 4];
          a5 += zb[q0 + (j & 1) + (j >> 1) * W];
          if (V[v + 4]) wd++;
        }
        const px = y * TW + x,
          ti = sl * TW * TH + px,
          b = ti * NC;
        let cv = c / 4;
        if (od) {
          const fa = cap * (1 - Math.exp(-ks * od[ti]));
          cv = wd / 4 + (1 - wd / 4) * fa;
          if (cv < 0.02) continue;
          if (wd && c > wd) a4 *= Math.min(1, ((wd / 4 / cv) * c) / wd);
        }
        B[b] = cv;
        B[b + 1] = a0 / c;
        B[b + 2] = a1 / c;
        B[b + 3] = a2 / c;
        B[b + 4] = a3 / c;
        B[b + 5] = a4 / c;
        B[b + 6] = a5 / c;
        TR[px] += (1 - TR[px]) * cv;
      }
  }
  for (let i = 0; i < TR.length; i++) area += TR[i];
  return { B, NC, ext, fk, area: (area / (TW * TH)) * 2 * ext * (Y1 - Y0), src: { d, n, V } };
}

//
export function packSlices(K, NS = NS) {
  const { B, NC, ext } = K,
    N = TW * TH,
    L = NS * 2;
  const b8 = (v) => {
    const q = (v * 255 + 0.5) | 0;
    return q < 0 ? 0 : q > 255 ? 255 : q;
  };
  //
  const mean = new Float32Array(NC);
  let ws = 0;
  for (let i = 0; i < N * NS; i += 7) {
    const c = B[i * NC];
    if (!c) continue;
    ws += c;
    for (let k = 1; k < NC; k++) mean[k] += B[i * NC + k] * c;
  }
  for (let k = 1; k < NC; k++) mean[k] /= ws || 1;
  const mips = [];
  let cur = B,
    w = TW,
    h = TH;
  const m1 = b8(mean[1]),
    m2 = b8(mean[2]),
    m3 = b8(mean[3]),
    m4 = b8(mean[4]),
    m6 = b8(0.5 + (0.5 * mean[6]) / ext),
    ie = 0.5 / ext;
  const e1 = ((m1 << 8) | (m2 << 16) | (m3 << 24)) >>> 0,
    e2 = (m4 | (m6 << 16) | (255 << 24)) >>> 0;
  for (let m = 0; m < NMIP; m++) {
    const out = new Uint8Array(w * h * 4 * L),
      o32 = new Uint32Array(out.buffer),
      nn = w * h;
    //
    for (let sl = 0; sl < NS; sl++) {
      const s0 = sl * 2 * nn;
      o32.fill(e1, s0, s0 + nn);
      o32.fill(e2, s0 + nn, s0 + 2 * nn);
      for (let i = 0, b = sl * nn * NC; i < nn; i++, b += NC) {
        const c = cur[b];
        if (!(c > 0)) continue;
        o32[s0 + i] = b8(c) | (b8(cur[b + 1]) << 8) | (b8(cur[b + 2]) << 16) | (b8(cur[b + 3]) << 24);
        o32[s0 + i + nn] = b8(cur[b + 4]) | (b8(cur[b + 5]) << 8) | (b8(0.5 + cur[b + 6] * ie) << 16) | (255 << 24);
      }
    }
    mips.push(out);
    if (m === NMIP - 1) break;
    const nw = w >> 1,
      nh = h >> 1,
      nx = scratch('m' + m, nw * nh * NS * NC);
    for (let sl = 0; sl < NS; sl++)
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++) {
          const o = ((sl * nh + y) * nw + x) * NC,
            b0 = ((sl * h + y * 2) * w + x * 2) * NC,
            b2 = b0 + w * NC;
          const c0 = cur[b0],
            c1 = cur[b0 + NC],
            c2 = cur[b2],
            c3 = cur[b2 + NC],
            c = c0 + c1 + c2 + c3;
          if (!c) continue;
          const ic = 1 / c;
          nx[o] = c / 4;
          for (let k = 1; k < NC; k++)
            nx[o + k] = (cur[b0 + k] * c0 + cur[b0 + NC + k] * c1 + cur[b2 + k] * c2 + cur[b2 + NC + k] * c3) * ic;
          if (c0 > 0 && c1 > 0 && c2 > 0 && c3 > 0) continue;
          //
          const p1 = ((b8(nx[o + 1]) << 8) | (b8(nx[o + 2]) << 16) | (b8(nx[o + 3]) << 24)) >>> 0,
            p2 = (b8(nx[o + 4]) | (b8(nx[o + 5]) << 8) | (b8(0.5 + nx[o + 6] * ie) << 16) | (255 << 24)) >>> 0;
          const q = sl * 2 * nn + y * 2 * w + x * 2;
          if (!(c0 > 0)) {
            o32[q] = p1;
            o32[q + nn] = p2;
          }
          if (!(c1 > 0)) {
            o32[q + 1] = p1;
            o32[q + 1 + nn] = p2;
          }
          if (!(c2 > 0)) {
            o32[q + w] = p1;
            o32[q + w + nn] = p2;
          }
          if (!(c3 > 0)) {
            o32[q + w + 1] = p1;
            o32[q + w + 1 + nn] = p2;
          }
        }
    cur = nx;
    w = nw;
    h = nh;
  }
  return { mips, mean: Array.from(mean) };
}

//
export function tiles(K, NS = NS) {
  const { B, NC, ext } = K,
    out = [],
    tw = TW / GX,
    th = TH / GY;
  for (let sl = 0; sl < NS; sl++) {
    const cov = new Float32Array(GX * GY),
      dep = new Float32Array(GX * GY),
      sun = new Float32Array(GX * GY),
      sky = new Float32Array(GX * GY);
    let tot = 0,
      dtot = 0;
    for (let y = 0; y < TH; y++)
      for (let x = 0, b = (sl * TH + y) * TW * NC, r = (y >> 5) * GX; x < TW; x++, b += NC) {
        const c = B[b];
        if (!c) continue;
        const t = r + (x >> 5);
        cov[t] += c;
        dep[t] += B[b + 6] * c;
        sun[t] += B[b + 1] * c;
        sky[t] += B[b + 3] * c;
        tot += c;
        dtot += B[b + 6] * c;
      }
    if (!tot) continue;
    const md = dtot / tot,
      C = new Float32Array((GX + 1) * (GY + 1));
    for (let j = 0; j <= GY; j++)
      for (let i = 0; i <= GX; i++) {
        let w = 20,
          s = md * 20;
        for (let b = -2; b < 2; b++)
          for (let a = -2; a < 2; a++) {
            const X = i + a,
              Y = j + b;
            if (X < 0 || Y < 0 || X >= GX || Y >= GY) continue;
            const k = (a === -1 || a === 0) && (b === -1 || b === 0) ? 1 : 0.3;
            w += cov[Y * GX + X] * k;
            s += dep[Y * GX + X] * k;
          }
        C[j * (GX + 1) + i] = s / w;
      }
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++) {
        const t = j * GX + i;
        if (cov[t] < 0.5) continue;
        const c = (a, b) => C[(j + b) * (GX + 1) + i + a];
        out.push({
          sl,
          i,
          j,
          cov: cov[t] / (tw * th),
          sun: sun[t] / cov[t],
          sky: sky[t] / cov[t],
          z: [c(0, 0), c(1, 0), c(0, 1), c(1, 1)],
        });
      }
  }
  return out;
}
