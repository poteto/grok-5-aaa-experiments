//
//
//
//
//
//
//
import { rand, sat, clamp } from './range/rutil.js';
import { noiseTile } from './range/grid.js';

export const TN = 512,
  TSLOPE = 2.0,
  THOR = 3.0;
const N = TN,
  M = N - 1,
  NN = N * N;
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const at = (i, j) => ((j & M) << 9) + (i & M);
const F = (v = 0) => new Float32Array(NN).fill(v);
const U8 = () => new Uint8Array(NN * 4);

function wblur(a, r) {
  const t = F(),
    o = F(),
    w = 1 / (2 * r + 1),
    acc = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    let s = 0;
    const q = j * N;
    for (let k = -r; k <= r; k++) s += a[q + (k & M)];
    for (let i = 0; i < N; i++) {
      t[q + i] = s * w;
      s += a[q + ((i + r + 1) & M)] - a[q + ((i - r) & M)];
    }
  }
  for (let k = -r; k <= r; k++) for (let i = 0; i < N; i++) acc[i] += t[(k & M) * N + i];
  for (let j = 0; j < N; j++) {
    const p = ((j + r + 1) & M) * N,
      q = ((j - r) & M) * N;
    for (let i = 0; i < N; i++) {
      o[j * N + i] = acc[i] * w;
      acc[i] += t[p + i] - t[q + i];
    }
  }
  return o;
}
function norm(a) {
  let s = 0,
    s2 = 0;
  for (let k = 0; k < NN; k++) {
    s += a[k];
    s2 += a[k] * a[k];
  }
  const m = s / NN,
    d = Math.sqrt(Math.max(s2 / NN - m * m, 1e-12));
  for (let k = 0; k < NN; k++) a[k] = (a[k] - m) / d;
  return a;
}
const nz = (seed, base, oct, gain = 0.55, sy = 1) => noiseTile(seed, N, base, oct, gain, sy).a;

function packG(out, H, rel, tone, gain = 1) {
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        q = k * 4;
      out[q] = e8(0.5 + ((H[at(i + 1, j)] - H[at(i - 1, j)]) * 0.5 * gain) / (2 * TSLOPE));
      out[q + 1] = e8(0.5 + ((H[at(i, j + 1)] - H[at(i, j - 1)]) * 0.5 * gain) / (2 * TSLOPE));
      out[q + 2] = e8(0.5 + rel[k] / 6);
      out[q + 3] = e8(0.5 + tone[k] / 6);
    }
}

//
const PN = new Float64Array(32);
function block(H, ID, cx, cy, r, asp, rot, top, tilt, side, R, id, lean = 0, K = 0, up = 1) {
  K ||= 5 + ((R() * 3) | 0);
  const a0 = K === 4 ? 0 : R();
  for (let q = 0; q < K; q++) {
    const a = rot + ((q + a0 + (R() - 0.5) * (K === 4 ? 0.35 : 0.7)) / K) * 6.2832;
    const ca = Math.cos(a - rot),
      sa = Math.sin(a - rot);
    const d = (r * (0.75 + 0.45 * R())) / Math.hypot(ca * asp, sa / asp);
    PN[q * 3] = Math.cos(a);
    PN[q * 3 + 1] = Math.sin(a);
    PN[q * 3 + 2] = d;
    PN[24 + q] = side * (0.6 + 0.8 * R()) * (Math.sin(a) > 0.3 ? up : 1);
  }
  const tx = (R() - 0.5) * 2 * tilt,
    ty = (R() - 0.5) * 2 * tilt + lean;
  const two = R() < 0.6,
    b = R() * 6.2832,
    bx = Math.cos(b),
    by = Math.sin(b),
    bs = tilt * (1 + R()),
    bo = (R() - 0.4) * r * 0.6;
  const rad = Math.ceil(r * 1.3 * Math.max(asp, 1 / asp) + (top / side) * 0.3 + 2),
    ox = Math.round(cx),
    oy = Math.round(cy);
  for (let y = -rad; y <= rad; y++)
    for (let x = -rad; x <= rad; x++) {
      const fr = top + tx * x + ty * y;
      let h = fr;
      if (two) {
        const e = bx * x + by * y - bo;
        if (e > 0) h -= e * bs;
      }
      for (let q = 0; q < K; q++) {
        const c = fr - (PN[q * 3] * x + PN[q * 3 + 1] * y - PN[q * 3 + 2]) * PN[24 + q];
        if (c < h) h = c;
      }
      const k = at(ox + x, oy + y);
      if (h > H[k]) {
        H[k] = h;
        if (ID) ID[k] = id;
      }
    }
}

//
//
function plates(R, P, Q, sets, depth, dmg) {
  //
  const sx = N / P,
    sy = N / Q,
    C = P * Q,
    px = new Float32Array(C),
    py = new Float32Array(C),
    pw = new Float32Array(C);
  for (let c = 0; c < C; c++) {
    px[c] = ((c % P) + 0.15 + 0.7 * R()) * sx;
    py[c] = (((c / P) | 0) + 0.15 + 0.7 * R()) * sy;
    pw[c] = R() * 0.35 * sx;
  }
  const [a1, a2] = sets,
    c1 = Math.cos(a1),
    s1 = Math.sin(a1),
    c2 = Math.cos(a2),
    s2 = Math.sin(a2);
  const id = new Int32Array(NN),
    lx = F(),
    ly = F();
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const ci = (i / sx) | 0,
        cj = (j / sy) | 0;
      let best = 1e9,
        bc = 0,
        bx = 0,
        by = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const u = ci + a,
            v = cj + b,
            uu = (u + P) % P,
            vv = (v + Q) % Q,
            c = vv * P + uu;
          const dx = i - (px[c] + (u - uu) * sx),
            dy = j - (py[c] + (v - vv) * sy);
          const e1 = Math.abs(dx * c1 + dy * s1),
            e2 = Math.abs(dx * c2 + dy * s2);
          const d = Math.max(e1, e2) * 0.75 + (e1 + e2) * 0.25 - pw[c];
          if (d < best) {
            best = d;
            bc = c;
            bx = dx;
            by = dy;
          }
        }
      const k = j * N + i;
      id[k] = bc;
      lx[k] = bx;
      ly[k] = by;
    }
  //
  const trees = [];
  let n = 0;
  const grow = (lvl, size, p) => {
    if (lvl >= depth || R() > p) return { leaf: n++ };
    const pick = R(),
      a = (pick < 0.5 ? a1 : pick < 0.88 ? a2 : a1 + 0.7) + (R() - 0.5) * 0.3;
    return {
      nx: Math.cos(a),
      ny: Math.sin(a),
      o: (R() - 0.5) * size * 0.7,
      A: grow(lvl + 1, size * 0.6, p * 0.85),
      B: grow(lvl + 1, size * 0.6, p * 0.85),
    };
  };
  for (let c = 0; c < C; c++) trees.push(grow(0, sx, dmg(at(px[c] | 0, py[c] | 0))));
  const leaf = new Int32Array(NN),
    edge = F(99);
  for (let k = 0; k < NN; k++) {
    let t = trees[id[k]],
      x = lx[k],
      y = ly[k],
      e = 99;
    while (t.leaf === undefined) {
      const d = t.nx * x + t.ny * y - t.o;
      if (Math.abs(d) < e) e = Math.abs(d);
      t = d > 0 ? t.A : t.B;
    }
    leaf[k] = t.leaf;
    edge[k] = e;
  }
  return { id, leaf, lx, ly, edge, n, C };
}

function rock(seed) {
  const R = rand(seed),
    rr = (a, b) => a + (b - a) * R();
  const n1 = nz(seed + 1, 4, 3),
    n2 = nz(seed + 2, 16, 4),
    n3 = nz(seed + 3, 64, 3, 0.6),
    n4 = nz(seed + 4, 8, 3);
  const H = F(),
    T = F(),
    G = F(),
    B = F();
  const sets = [0.25, 1.75];
  const dmg = (k) => sat(0.5 + 0.5 * n1[k] + 0.2 * n4[k]);
  //
  const E = F(-30),
    EI = F();
  for (let q = 0; q < 46; q++) {
    const r = rr(35, 85);
    block(
      E,
      EI,
      R() * N,
      R() * N,
      r,
      rr(0.85, 1.2),
      0.25 + rr(-0.25, 0.25),
      r * rr(0.15, 0.4),
      0.3,
      0.9,
      R,
      rr(-1, 1),
      -0.15,
      5 + ((R() * 2) | 0),
      1.3,
    );
  }
  for (let q = 0; q < 160; q++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      r = rr(12, 34);
    if (R() > 0.3 + dmg(k)) continue;
    block(
      E,
      EI,
      x,
      y,
      r,
      rr(0.8, 1.2),
      0.25 + rr(-0.3, 0.3),
      Math.max(E[k], -10) + r * rr(0.1, 0.35),
      0.35,
      1.2,
      R,
      rr(-1, 1),
      -0.15,
      5,
      1.2,
    );
  }
  const A = plates(R, 6, 6, sets, 4, (k) => 0.3 + 0.7 * dmg(k));
  const lh = new Float32Array(A.n),
    lx = new Float32Array(A.n),
    ly = new Float32Array(A.n),
    lt = new Float32Array(A.n),
    lg = new Float32Array(A.n);
  for (let c = 0; c < A.n; c++) {
    lh[c] = rr(-3, 3) * (R() < 0.25 ? 2 : 1);
    lx[c] = rr(-0.3, 0.3);
    ly[c] = rr(-0.4, 0.1);
    lt[c] = rr(-0.7, 0.7);
    lg[c] = R() < 0.3 ? rr(0.4, 1) : 0;
  }
  const Bf = plates(R, 14, 14, [sets[0] + 0.1, sets[1] - 0.1], 2, (k) => 0.2 + 0.8 * dmg(k));
  const fh = new Float32Array(Bf.n),
    fx = new Float32Array(Bf.n),
    fy = new Float32Array(Bf.n),
    ft = new Float32Array(Bf.n);
  for (let c = 0; c < Bf.n; c++) {
    fh[c] = rr(-1.5, 1.5);
    fx[c] = rr(-0.45, 0.45);
    fy[c] = rr(-0.45, 0.3);
    ft[c] = rr(-0.5, 0.5);
  }
  for (let k = 0; k < NN; k++) {
    const l = A.leaf[k],
      f = Bf.leaf[k],
      d = dmg(k),
      w = 0.15 + 1.3 * d * d;
    H[k] =
      Math.max(E[k], -12) +
      (lh[l] + (lx[l] * A.lx[k] + ly[l] * A.ly[k]) * 0.4) * (0.5 + 0.8 * d) +
      (fh[f] + fx[f] * Bf.lx[k] + fy[f] * Bf.ly[k]) * w +
      n2[k] * 0.6 +
      n3[k] * 0.2;
    T[k] = EI[k] * 0.7 + lt[l] * 0.4 + ft[f] * 0.4 * d;
    B[k] = d;
    G[k] = lg[l] * sat(1 - A.edge[k] / 1.8) * sat(0.5 + n2[k]);
  }
  const Gb = wblur(G, 1);
  for (let k = 0; k < NN; k++) H[k] -= Math.min(1, Gb[k] * 2.2) * 4;
  //
  const broad = wblur(wblur(H, 48), 48);
  for (let k = 0; k < NN; k++) H[k] -= broad[k] * 0.7;
  const b1 = wblur(wblur(H, 20), 20),
    b2 = wblur(H, 3),
    rel = F();
  for (let k = 0; k < NN; k++) rel[k] = (H[k] - b1[k]) / 10 + (H[k] - b2[k]) / 4;
  norm(rel);
  //
  const S = F(),
    st = nz(seed + 5, 32, 2, 0.5, 2);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let q = 2 * N - 1; q >= 0; q--) {
      const j = q & M,
        k = j * N + i;
      const src = sat((H[at(i, j - 3)] - H[at(i, j + 1)] - 5) / 8) * sat(st[k] - 0.6);
      s = Math.max(s * 0.95, src);
      if (q < N) S[k] = s;
    }
  }
  const S2 = wblur(S, 1),
    Tb = wblur(T, 1),
    tone = F();
  for (let k = 0; k < NN; k++) tone[k] = Tb[k] + 0.35 * n4[k] + 0.25 * n2[k] + 0.2 * n3[k] - 0.3 * S2[k];
  norm(tone);
  const L0 = U8(),
    L1 = U8(),
    L2 = U8(),
    L3 = U8();
  packG(L0, H, rel, tone);
  const Hs = wblur(H, 2);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        q = k * 4;
      const up = (Hs[at(i, j - 3)] - Hs[at(i, j + 3)]) / 6;
      L3[q] = e8(sat(up * 1.2 - 0.2));
      L3[q + 1] = e8(B[k]);
      L3[q + 2] = e8(S2[k] * 1.5);
      L3[q + 3] = e8(sat(Gb[k] * 2.5));
    }
  const steps = [1, 2, 3, 5, 7, 10, 14, 20, 28, 38];
  for (let c = 0; c < 8; c++) {
    const a = Math.cos((c * Math.PI) / 4),
      b = Math.sin((c * Math.PI) / 4),
      out = c < 4 ? L1 : L2,
      chn = c & 3;
    const ox = steps.map((s) => Math.round(a * s)),
      oy = steps.map((s) => Math.round(b * s)),
      inv = steps.map((s, i) => 1 / Math.max(1, Math.hypot(ox[i], oy[i])));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const h0 = H[j * N + i];
        let mx = 0;
        for (let s = 0; s < 10; s++) {
          const t = (H[((j + oy[s]) & M) * N + ((i + ox[s]) & M)] - h0) * inv[s];
          if (t > mx) mx = t;
        }
        out[(j * N + i) * 4 + chn] = e8(mx / THOR);
      }
  }
  return { L: [L0, L1, L2, L3], H };
}

function ground(seed) {
  const R = rand(seed),
    rr = (a, b) => a + (b - a) * R();
  const n1 = nz(seed + 1, 4, 4),
    n2 = nz(seed + 2, 16, 4),
    n3 = nz(seed + 3, 64, 3, 0.65),
    n4 = nz(seed + 4, 8, 3);
  const H = F(),
    T = F(),
    SH = F(),
    ST = F(),
    SL = F();
  for (let k = 0; k < NN; k++) {
    H[k] = n1[k] * 3 + n2[k] * 1.2 + n3[k] * 0.5;
    T[k] = n4[k] * 0.6 + n2[k] * 0.4 + n3[k] * 0.3;
  }
  //
  const blob = (cx, cy, r, h, fn) => {
    const ri = Math.ceil(r),
      ox = Math.round(cx),
      oy = Math.round(cy);
    for (let y = -ri; y <= ri; y++)
      for (let x = -ri; x <= ri; x++) {
        const d = (x * x + y * y) / (r * r);
        if (d < 1) fn(at(ox + x, oy + y), h * Math.sqrt(1 - d), x / r, y / r);
      }
  };
  const tu = F();
  for (let q = 0; q < 5000; q++) {
    const r = rr(2, 5),
      t = rr(-1, 1);
    blob(R() * N, R() * N, r, r * 0.5, (k, h) => {
      if (h > tu[k]) {
        tu[k] = h;
        T[k] = T[k] * 0.7 + t * 0.3;
      }
    });
  }
  //
  const sh = F();
  for (let c = 0; c < 70; c++) {
    const cx = R() * N,
      cy = R() * N,
      spread = rr(15, 55),
      n = 6 + ((R() * 30) | 0),
      base = R();
    for (let q = 0; q < n; q++) {
      const a = R() * 6.283,
        d = spread * Math.sqrt(R()),
        x = cx + Math.cos(a) * d,
        y = cy + Math.sin(a) * d,
        r = rr(3, 9) * (1 - (0.4 * d) / spread),
        rank = sat(0.15 + 0.85 * (0.5 * base + 0.5 * (1 - d / spread)) * rr(0.8, 1.1));
      blob(x, y, r, r * 0.8, (k, h, u, v) => {
        h *= 1 + 0.25 * n3[k];
        if (h > sh[k]) {
          sh[k] = h;
          SH[k] = rank;
          SL[k] = 0.5 + 0.5 * v;
        }
      });
    }
  }
  //
  const st = F(-50),
    sid = F();
  for (let q = 0; q < 500; q++) {
    const x = R() * N,
      y = R() * N;
    if (R() > sat(0.5 + 0.5 * n4[at((x | 0) + 100, y | 0)])) continue;
    const r = 2 + 9 * R() ** 3;
    block(st, sid, x, y, r, rr(0.8, 1.2), R() * 3, r * 0.7, 0.4, 1.6, R, rr(0.2, 1));
  }
  for (let k = 0; k < NN; k++) {
    H[k] += tu[k] + sh[k] * 0.8;
    if (st[k] > 0.3) {
      H[k] += st[k];
      ST[k] = sid[k];
    }
  }
  const b1 = wblur(wblur(H, 10), 10),
    rel = F();
  for (let k = 0; k < NN; k++) rel[k] = H[k] - b1[k];
  norm(rel);
  norm(T);
  const L4 = U8(),
    L5 = U8();
  packG(L4, H, rel, T);
  for (let k = 0; k < NN; k++) {
    const q = k * 4;
    L5[q] = e8(SH[k]);
    L5[q + 1] = e8(ST[k]);
    L5[q + 2] = e8(SL[k]);
    L5[q + 3] = e8(0.5 + 0.2 * n1[k] + 0.1 * n4[k]);
  }
  return { L: [L4, L5], H };
}

function scree(seed) {
  const R = rand(seed),
    rr = (a, b) => a + (b - a) * R();
  const n1 = nz(seed + 1, 4, 3),
    n2 = nz(seed + 2, 16, 3),
    H = F(-4),
    ID = F(0.5);
  for (let k = 0; k < NN; k++) H[k] += n1[k] * 3;
  for (let q = 0; q < 9000; q++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      big = sat(0.5 + 0.4 * n1[k]);
    const r = 1.5 + (3 + 12 * big * big) * R() ** 3;
    block(H, ID, x, y, r, rr(0.75, 1.3), R() * 3, n1[k] * 3 + r * rr(0.3, 0.8), 0.6, 1.8, R, R());
  }
  const b1 = wblur(wblur(H, 8), 8),
    rel = F(),
    T = F();
  for (let k = 0; k < NN; k++) {
    rel[k] = H[k] - b1[k];
    T[k] = ID[k] - 0.5 + 0.25 * n2[k];
  }
  norm(rel);
  norm(T);
  const L = U8();
  packG(L, H, rel, T);
  return { L: [L], H };
}

//
//
export const CANOPY = {
  S: 128,
  views: [
    [0.62, 0.05],
    [0.35, 0.45],
  ],
};
function canopy(seed) {
  const R = rand(seed),
    rr = (a, b) => a + (b - a) * R(),
    S = CANOPY.S;
  const n1 = nz(seed + 1, 4, 3),
    n2 = nz(seed + 2, 8, 2),
    n3 = nz(seed + 3, 64, 2, 0.6);
  const trees = [];
  for (let q = 0; q < 800; q++) {
    const u = R(),
      v = R(),
      k = at((u * N) | 0, (v * N) | 0),
      cl = sat(0.55 + 0.35 * n1[k]);
    const rank = sat(0.55 * cl + 0.45 * R());
    const h = (10 + 20 * R() ** 1.3) * (0.75 + 0.45 * cl),
      w = h * rr(0.26, 0.36);
    trees.push({ u, v, h, w, rank, id: sat(0.5 + 0.22 * n2[k] + 0.3 * (R() - 0.5)), ph: R() * 6, tone: rr(-1, 1) });
  }
  const out = [],
    cov = U8();
  CANOPY.views.forEach(([sl, el], vi) => {
    const f = Math.sin(sl + el),
      Z = F(-1e9),
      NX = F(),
      NY = F(),
      O = F(),
      ID = F(0.5),
      RK = F();
    const px = N / S,
      ce = Math.cos(el),
      se = Math.sin(el);
    //
    const dz = (-Math.cos(sl + el) * S) / f;
    for (const t of trees) {
      const bx = t.u * N,
        by = t.v * N,
        z0 = t.v * dz;
      const hpx = t.h * ce * px,
        wpx = t.w * px;
      for (const wy of [-N, 0, N]) {
        const y0 = by + wy;
        if (y0 > N || y0 + hpx + wpx < 0) continue;
        const zz = z0 + (wy / N) * dz;
        for (let y = Math.floor(y0 - wpx * se); y <= y0 + hpx; y++) {
          if (y < 0 || y >= N) continue;
          const a = (y - y0) / hpx;
          if (a < 0.08 - 0.3 * se) continue;
          const aa = sat(a),
            tier = 0.88 + 0.12 * Math.sin(aa * t.h * 1.3 + t.ph);
          const hw = wpx * Math.pow(1 - aa, 0.7) * tier * (a < 0.08 ? 0.9 : 1);
          for (let x = Math.floor(bx - hw); x <= bx + hw; x++) {
            const s = (x - bx) / Math.max(hw, 0.5);
            if (Math.abs(s) > 1) continue;
            const k = at(x, y),
              c = Math.sqrt(1 - s * s),
              z = zz + (c * hw) / px + aa * t.h * se;
            if (z > Z[k]) {
              Z[k] = z;
              NX[k] = s * 0.9;
              NY[k] = 0.25 + 0.5 * aa * se + 0.2 * (tier - 0.9) * 4 + 0.15 * n3[k];
              O[k] = sat(0.25 + 0.85 * aa + 0.1 * t.tone) * (0.85 + 0.15 * c);
              ID[k] = t.id;
              RK[k] = t.rank;
            }
          }
        }
      }
    }
    const L = U8(),
      Ob = wblur(O, 6);
    for (let k = 0; k < NN; k++) {
      const q = k * 4,
        hit = Z[k] > -1e8;
      L[q] = e8(0.5 + 0.5 * NX[k]);
      L[q + 1] = e8(0.5 + 0.5 * clamp(NY[k], -1, 1));
      L[q + 2] = e8(hit ? O[k] : 0.15);
      L[q + 3] = e8(ID[k]);
      cov[q + vi] = e8(hit ? 0.3 + 0.7 * RK[k] : 0);
      if (!vi) cov[q + 2] = e8(Ob[k]);
    }
    out.push(L);
  });
  for (let k = 0; k < NN; k++) cov[k * 4 + 3] = e8(0.5 + 0.22 * n1[k]);
  out.push(cov);
  return { L: out };
}

export function leadTiles(seed = 91) {
  const r = rock(seed),
    g = ground(seed + 10),
    s = scree(seed + 20),
    c = canopy(seed + 30);
  return { layers: [...r.L, ...g.L, ...s.L, ...c.L], H: [r.H, g.H, s.H] };
}
