import { rng, clamp, sat, lerp, sstep } from './core.js';

export const TILE = 1.0;

export const GROWN = 8;

function field(S, R, nx, ny, oct = 4, gain = 0.5) {
  const out = new Float32Array(S * S);
  let a = 1,
    tot = 0;
  const ix = new Int32Array(S),
    ix1 = new Int32Array(S),
    wx = new Float32Array(S);
  for (let o = 0; o < oct; o++) {
    const W = Math.min(S, nx << o),
      H = Math.min(S, ny << o),
      A = new Float32Array(W * H);
    for (let i = 0; i < A.length; i++) A[i] = R();
    for (let x = 0; x < S; x++) {
      const f = (x / S) * W,
        i = f | 0,
        t = f - i;
      ix[x] = i;
      ix1[x] = (i + 1) % W;
      wx[x] = t * t * (3 - 2 * t);
    }
    for (let y = 0; y < S; y++) {
      const f = (y / S) * H,
        j = f | 0;
      let t = f - j;
      t = t * t * (3 - 2 * t);
      const o0 = j * W,
        o1 = ((j + 1) % H) * W,
        row = y * S;
      for (let x = 0; x < S; x++) {
        const w = wx[x],
          p = A[o0 + ix[x]] + (A[o0 + ix1[x]] - A[o0 + ix[x]]) * w,
          q = A[o1 + ix[x]] + (A[o1 + ix1[x]] - A[o1 + ix[x]]) * w;
        out[row + x] += a * (p + (q - p) * t);
      }
    }
    tot += a;
    a *= gain;
  }
  return norm01(out);
}
function norm01(F) {
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < F.length; i += 5) {
    if (F[i] < lo) lo = F[i];
    if (F[i] > hi) hi = F[i];
  }
  const k = 1 / (hi - lo || 1);
  for (let i = 0; i < F.length; i++) F[i] = sat((F[i] - lo) * k);
  return F;
}

function equal(F) {
  const B = 2048,
    h = new Uint32Array(B);
  norm01(F);
  for (let i = 0; i < F.length; i++) h[(F[i] * (B - 1)) | 0]++;
  const c = new Float32Array(B);
  let s = 0;
  for (let i = 0; i < B; i++) {
    c[i] = (s + h[i] * 0.5) / F.length;
    s += h[i];
  }
  for (let i = 0; i < F.length; i++) F[i] = c[(F[i] * (B - 1)) | 0];
  return F;
}
function blur(A, S, rx, ry = rx) {
  const T = new Float32Array(S * S),
    O = new Float32Array(S * S),
    m = S - 1;
  rx = Math.max(1, rx | 0);
  ry = Math.max(1, ry | 0);
  let k = 1 / (2 * rx + 1);
  for (let y = 0; y < S; y++) {
    const r = y * S;
    let s = 0;
    for (let i = -rx; i <= rx; i++) s += A[r + (i & m)];
    for (let x = 0; x < S; x++) {
      T[r + x] = s * k;
      s += A[r + ((x + rx + 1) & m)] - A[r + ((x - rx) & m)];
    }
  }
  k = 1 / (2 * ry + 1);
  for (let x = 0; x < S; x++) {
    let s = 0;
    for (let i = -ry; i <= ry; i++) s += T[(i & m) * S + x];
    for (let y = 0; y < S; y++) {
      O[y * S + x] = s * k;
      s += T[((y + ry + 1) & m) * S + x] - T[((y - ry) & m) * S + x];
    }
  }
  return O;
}
function up(A, s, S) {
  if (s === S) return A;
  const O = new Float32Array(S * S),
    k = s / S,
    m = s - 1;
  for (let y = 0; y < S; y++) {
    const fy = y * k,
      j = fy | 0,
      v = fy - j,
      r0 = (j & m) * s,
      r1 = ((j + 1) & m) * s;
    for (let x = 0; x < S; x++) {
      const fx = x * k,
        i = fx | 0,
        u = fx - i,
        a = i & m,
        b = (i + 1) & m;
      O[y * S + x] = (A[r0 + a] * (1 - u) + A[r0 + b] * u) * (1 - v) + (A[r1 + a] * (1 - u) + A[r1 + b] * u) * v;
    }
  }
  return O;
}
function down(A, S, s) {
  const O = new Float32Array(s * s),
    k = S / s;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) O[y * s + x] = A[((y * k) | 0) * S + ((x * k) | 0)];
  return O;
}
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

function spread(S, seeds, cost, tMax, aniso = 1, jit = null) {
  const n = S * S,
    m = S - 1,
    T = new Float32Array(n).fill(1e9),
    ID = new Int32Array(n).fill(-1);
  const NB = 4096,
    q = tMax / NB,
    head = new Int32Array(NB).fill(-1),
    next = new Int32Array(n * 2 + 16),
    cell = new Int32Array(n * 2 + 16),
    when = new Float32Array(n * 2 + 16);
  let used = 0;
  const push = (i, t) => {
    if (t >= tMax || used >= cell.length) return;
    const b = (t / q) | 0;
    cell[used] = i;
    when[used] = t;
    next[used] = head[b];
    head[b] = used++;
  };
  seeds.forEach((s, k) => {
    const i = ((s[1] | 0) & m) * S + ((s[0] | 0) & m);
    T[i] = s[2];
    ID[i] = k;
    push(i, s[2]);
  });
  const DX = [1, -1, 0, 0, 1, 1, -1, -1],
    DY = [0, 0, 1, -1, 1, -1, 1, -1],
    W = DX.map((dx, k) => Math.hypot(dx, DY[k] * aniso));
  for (let b = 0; b < NB; b++) {
    while (head[b] >= 0) {
      const e = head[b];
      head[b] = next[e];
      const i = cell[e],
        t = when[e];
      if (t > T[i]) continue;
      const x = i & m,
        y = (i / S) | 0,
        id = ID[i],
        sp = seeds[id][3] || 1;
      for (let k = 0; k < 8; k++) {
        const j = ((y + DY[k]) & m) * S + ((x + DX[k]) & m);
        const nt = t + W[k] * cost[j] * sp * (jit ? jit[j] : 1);
        if (nt < T[j]) {
          T[j] = nt;
          ID[j] = id;
          push(j, nt);
        }
      }
    }
  }
  return { T, ID };
}

class Cv {
  constructor(S) {
    this.S = S;
    this.m = S - 1;
    const n = (this.n = S * S);
    this.c = [0, 1, 2].map(() => new Float32Array(n));
    this.h = new Float32Array(n);
    this.k = new Float32Array(n);
  }
  at(x, y) {
    return (Math.round(y) & this.m) * this.S + (Math.round(x) & this.m);
  }
  set(i, r, g, b) {
    this.c[0][i] = r;
    this.c[1][i] = g;
    this.c[2][i] = b;
  }
  mix(i, r, g, b, a) {
    const c = this.c;
    c[0][i] += (r - c[0][i]) * a;
    c[1][i] += (g - c[1][i]) * a;
    c[2][i] += (b - c[2][i]) * a;
  }
  mul(i, k) {
    this.c[0][i] *= k;
    this.c[1][i] *= k;
    this.c[2][i] *= k;
  }
  lens(cx, cy, hw, hh, bend, fn, rag = null, rk = 0) {
    const S = this.S,
      m = this.m,
      x0 = Math.round(cx);
    for (let x = -Math.ceil(hw); x <= hw; x++) {
      const t = x / hw;
      if (t <= -1 || t >= 1) continue;
      const X = (x0 + x) & m;
      let w = hh * Math.pow(1 - t * t, 0.65);
      const yc = cy + bend * (t * t - 0.3);
      if (rag) w *= 1 + (rag[(Math.round(yc) & m) * S + X] - 0.5) * rk;
      for (let y = Math.floor(yc - w - 1); y <= yc + w + 1; y++) {
        const d = y - yc,
          a = sat(w - Math.abs(d) + 0.5) * Math.min(1, w + 0.4);
        if (a > 0) fn((y & m) * S + X, a, t, d / Math.max(w, 0.5));
      }
    }
  }
  patch(cx, cy, rx, ry, F, rag, fn, soft = 0.1, sq = 2) {
    const S = this.S,
      m = this.m,
      RX = Math.ceil(rx * (1 + rag)),
      RY = Math.ceil(ry * (1 + rag)),
      x0 = Math.round(cx),
      y0 = Math.round(cy);
    for (let y = -RY; y <= RY; y++) {
      const v = y / ry,
        row = ((y0 + y) & m) * S,
        pv = sq === 2 ? v * v : Math.pow(Math.abs(v), sq);
      for (let x = -RX; x <= RX; x++) {
        const u = x / rx,
          pu = sq === 2 ? u * u : Math.pow(Math.abs(u), sq),
          d = sq === 2 ? Math.sqrt(pu + pv) : Math.pow(pu + pv, 1 / sq);
        if (d > 1 + rag) continue;
        const i = row + ((x0 + x) & m),
          e = 1 - d + (F[i] - 0.5) * rag * 2;
        if (e > 0) fn(i, sat(e / soft), e, u, v);
      }
    }
  }
}

function finish(c, depth, cavK = 1, keep = false) {
  const S = c.S,
    n = c.n,
    m = S - 1,
    H = keep ? c.h : norm01(c.h),
    A = new Uint8Array(n * 4),
    N = new Uint8Array(n * 4);
  const B1 = blur(H, S, S >> 7),
    B2 = blur(H, S, S >> 5),
    k = (depth / TILE) * S * 0.5;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x,
        o = i * 4;
      A[o] = u8(Math.sqrt(sat(c.c[0][i])));
      A[o + 1] = u8(Math.sqrt(sat(c.c[1][i])));
      A[o + 2] = u8(Math.sqrt(sat(c.c[2][i])));
      A[o + 3] = u8(H[i]);
      const dx = (H[y * S + ((x + 1) & m)] - H[y * S + ((x - 1) & m)]) * k,
        dy = (H[((y + 1) & m) * S + x] - H[((y - 1) & m) * S + x]) * k,
        il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      N[o] = u8(0.5 - 0.5 * dx * il);
      N[o + 1] = u8(0.5 - 0.5 * dy * il);
      N[o + 2] = u8(1 - (Math.max(0, B1[i] - H[i]) * 3.2 + Math.max(0, B2[i] - H[i]) * 1.6) * cavK);
      N[o + 3] = u8(c.k[i]);
    }
  return [A, N];
}

function paper(S) {
  const R = rng(101),
    c = new Cv(S),
    n = c.n,
    k = S / 1024;
  const broad = field(S, R, 3, 5, 4),
    band = field(S, R, 3, 40, 3, 0.6),
    streak = field(S, R, 6, 160, 2),
    fine = field(S, R, 32, 256, 2);
  const rag = field(S, R, 12, 40, 4, 0.65),
    rag2 = field(S, R, 40, 80, 3, 0.7),
    zone = field(S, R, 2, 7, 3);
  for (let i = 0; i < n; i++) {
    const t =
      0.66 + 0.12 * (broad[i] - 0.5) + 0.1 * (band[i] - 0.5) + 0.08 * (streak[i] - 0.5) + 0.05 * (fine[i] - 0.5);
    const w = sstep(0.4, 0.8, broad[i] * 0.5 + band[i] * 0.5);
    c.set(i, t * (1.0 + 0.03 * w), t * (0.985 - 0.03 * w), t * (0.96 - 0.09 * w));
    c.h[i] = 0.6 + 0.06 * streak[i] + 0.04 * fine[i] + 0.08 * band[i];
  }
  const layers = [
    [0.6, 0.55, 0.5],
    [0.56, 0.44, 0.36],
    [0.47, 0.35, 0.28],
    [0.46, 0.44, 0.42],
    [0.4, 0.37, 0.34],
  ];
  for (let q = 0; q < 30; q++) {
    const cx = R() * S,
      cy = R() * S,
      big = R() ** 1.6,
      rx = lerp(30, 190, big) * k,
      ry = lerp(7, 42, big * R.range(0.6, 1.2)) * k;
    const L = layers[Math.min(4, (R() * 5) | 0)],
      str = R.range(0.3, 0.8),
      rank = R(),
      side = R.sign(),
      dep = R.range(0.08, 0.2);
    c.patch(
      cx,
      cy,
      rx,
      ry,
      rag,
      0.55,
      (i, a, e, u, v) => {
        const f = 0.88 + 0.24 * streak[i] + 0.1 * (fine[i] - 0.5);
        c.mix(i, L[0] * f, L[1] * f, L[2] * f, a * str);
        c.h[i] -= dep * a;
        const lip = (1 - sstep(0, 0.1, e)) * (v * side > 0 ? 1 : 0.45),
          sh = sstep(0.04, 0.12, e) * (1 - sstep(0.12, 0.3, e));
        c.h[i] += 0.28 * lip;
        c.mix(i, 0.74, 0.71, 0.67, lip * 0.6);
        c.mul(i, 1 - 0.18 * sh);
        c.k[i] = Math.max(c.k[i], a * (0.3 + 0.7 * rank));
      },
      0.06,
      2.6,
    );
  }
  const dens = (x, y) => zone[c.at(x, y)];
  for (let q = 0; q < 1800; q++) {
    const cx = R() * S,
      cy = R() * S;
    if (R() > 0.15 + 1.3 * sstep(0.3, 0.75, dens(cx, cy))) continue;
    const hw = (5 + 34 * R() ** 2) * k + 2,
      hh = R.range(0.8, 2.0) * k + 0.3,
      d = R.range(0.4, 0.95),
      g = R.range(0.07, 0.2);
    c.lens(cx, cy, hw, hh, R.gauss() * 1.5 * k, (i, a) => {
      c.mix(i, g * 1.12, g, g * 0.92, a * d);
      c.h[i] += 0.1 * a;
    });
  }
  for (let q = 0; q < 150; q++) {
    const cx = R() * S,
      cy = R() * S;
    if (R() > 0.3 + dens(cx, cy)) continue;
    const hw = R.range(25, 95) * k,
      hh = R.range(2.2, 6) * k,
      g = R.range(0.05, 0.12);
    c.lens(
      cx,
      cy,
      hw,
      hh,
      R.gauss() * 5 * k,
      (i, a, t, v) => {
        const w = a * sat(0.5 + rag2[i]);
        c.mix(i, g * 1.1, g, g * 0.93, w * 0.95);
        c.h[i] += 0.16 * w * (0.5 + Math.abs(v));
      },
      rag2,
      1.2,
    );
  }
  for (let q = 0; q < 16; q++) {
    const cx = R() * S,
      cy = R() * S,
      big = R() ** 1.5,
      rx = lerp(28, 120, big) * k,
      ry = lerp(8, 30, big) * k * R.range(0.8, 1.3);
    c.patch(cx, cy, rx * 1.35, ry * 2.0, rag, 0.6, (i, a) => c.mix(i, 0.36, 0.33, 0.3, a * 0.4), 0.9);
    c.patch(
      cx,
      cy,
      rx,
      ry,
      rag2,
      0.75,
      (i, a, e) => {
        const f = 0.045 + 0.09 * rag2[i] * (0.4 + streak[i]);
        c.mix(i, f * 1.1, f, f * 0.94, a);
        c.h[i] = lerp(c.h[i], 0.5 + 0.45 * rag2[i], a);
      },
      0.1,
      1.7,
    );
  }
  for (let q = 0; q < 250; q++) {
    const r = R.range(2, 7) * k;
    c.patch(R() * S, R() * S, r * 1.8, r, rag2, 0.5, (i, a) => c.mix(i, 0.3, 0.29, 0.28, a * 0.45), 0.5);
  }
  return finish(c, 0.008, 1.2);
}

function crust(S) {
  const R = rng(202),
    c = new Cv(S),
    n = c.n,
    k = S / 1024,
    m = S - 1;
  const broad = field(S, R, 4, 3, 4),
    mid = field(S, R, 20, 6, 4, 0.6),
    grain = field(S, R, 80, 12, 3, 0.6),
    fine = field(S, R, 128, 96, 2, 0.6),
    warp = field(S, R, 10, 5, 3);
  const G = 128,
    gm = G - 1,
    strain = new Float32Array(G * G).fill(1),
    own = new Int32Array(G * G).fill(-1);
  const F = new Float32Array(n),
    Age = new Float32Array(n).fill(1),
    Wall = new Float32Array(n);
  const gs = G / S;
  const cracks = [];
  const grow = (id, x, y, dir, L, w, age) => {
    let vx = R.gauss() * 0.1,
      drift = R.gauss() * 0.1;
    const pts = [];
    for (let s = 0; s < L; s += 2) {
      vx = vx * 0.9 + (R() - 0.5) * 0.25;
      if (R() < 0.02) {
        drift = clamp(drift + R.gauss() * 0.5, -0.9, 0.9);
      }
      drift *= 0.97;
      x += (vx + drift) * 2;
      y += 2 * dir;
      const gi = (((y * gs) | 0) & gm) * G + (Math.floor(x * gs) & gm);
      if (s > 30 && own[gi] >= 0 && own[gi] !== id) {
        pts.push(x, y);
        break;
      }
      pts.push(x, y);
      if (s > 60 && R() < 0.003 && cracks.length < 400) cracks.push([x, y, dir, L * 0.5, w * 0.6, age + 0.1]);
    }
    return pts;
  };
  const stamp = (pts, w, age, id, taper0) => {
    const N = pts.length / 2;
    if (N < 4) return;
    const ph = R() * 9;
    for (let j = 0; j < N; j++) {
      const x = pts[j * 2],
        y = pts[j * 2 + 1],
        t = j / N;
      const tp = Math.min(taper0 ? sstep(0, 0.25, t) : 1, sstep(1, 0.7, t) * 0.8 + 0.2);
      const ww = w * tp * (0.75 + 0.35 * Math.sin(j * 0.04 + ph) + 0.2 * Math.sin(j * 0.13 + ph * 2));
      const Rr = Math.ceil(ww * 2.6 + 2);
      for (let yy = -1; yy <= 1; yy++) {
        const row = ((Math.round(y) + yy) & m) * S;
        for (let o = -Rr; o <= Rr; o++) {
          const i = row + ((Math.round(x) + o) & m),
            d = Math.abs(o) / Math.max(ww * (0.7 + 0.6 * grain[i]), 0.5);
          const v = (1 - sstep(0.15, 1.15, d)) * Math.min(1, 0.45 + w / (14 * k));
          if (v > F[i]) F[i] = v;
          const wl = 1 - sstep(0.6, 2.6, d);
          if (wl > Wall[i]) Wall[i] = wl;
          const ag = age + d * 0.12;
          if (ag < Age[i]) Age[i] = ag;
        }
      }
      const gx = Math.floor(x * gs),
        gy = Math.floor(y * gs) & gm,
        rel = Math.max(3, Math.round(w * gs * 4));
      for (let o = -rel; o <= rel; o++) {
        const gi = gy * G + ((gx + o) & gm);
        strain[gi] *= 0.9 + (0.1 * Math.abs(o)) / rel;
        if (Math.abs(o) <= 0) own[gi] = id;
      }
    }
  };
  let id = 0;
  for (let q = 0; q < 95; q++) {
    let best = -1,
      bx = 0,
      by = 0;
    for (let t = 0; t < 12; t++) {
      const x = R() * S,
        y = R() * S,
        s = strain[(((y * gs) | 0) & gm) * G + (((x * gs) | 0) & gm)];
      if (s > best) {
        best = s;
        bx = x;
        by = y;
      }
    }
    const age = q / 95,
      w = lerp(24, 6, Math.pow(age, 0.7)) * k * R.range(0.6, 1.4),
      L = lerp(800, 180, age) * k * R.range(0.6, 1.4);
    id++;
    const a = grow(id, bx, by, 1, L * 0.5, w, age),
      b = grow(id, bx, by, -1, L * 0.5, w, age);
    const pts = [];
    for (let j = b.length - 2; j >= 0; j -= 2) pts.push(b[j], b[j + 1]);
    pts.push(...a);
    stamp(pts, w, age * 0.6, id, true);
    while (cracks.length) {
      const [x, y, d, l, ww, ag] = cracks.pop();
      id++;
      stamp(grow(id, x, y, d, l, ww, ag), ww, Math.min(0.7, ag * 0.6), id, false);
    }
  }
  const D = new Float32Array(n),
    RID = new Float32Array(n);
  for (let y = 0; y < S; y++) {
    const row = y * S;
    let last = -1e9;
    const L = new Float32Array(S);
    for (let x = -S; x < S; x++) {
      if (F[row + (x & m)] > 0.5) last = x;
      if (x >= 0) L[x] = x - last;
    }
    last = 1e9;
    for (let x = 2 * S; x >= 0; x--) {
      if (F[row + (x & m)] > 0.5) last = x;
      if (x < S) D[row + x] = Math.min(L[x], last - x, 120 * k);
    }
  }
  const Ds = blur(D, S, 2, 6 * k);
  const X = new Float32Array(n),
    lift = new Float32Array(n);
  for (let q = 0; q < 420; q++) {
    const cx = R() * S,
      cy = R() * S,
      i0 = c.at(cx, cy);
    if (Ds[i0] < 8 * k) continue;
    const hw = (Ds[i0] + 16 * k) * R.range(0.8, 1.6),
      hh = R.range(2.5, 7) * k,
      tilt = R.gauss() * 0.3,
      dep = R.range(0.5, 1.0),
      up = R.range(-1, 1);
    for (let x = -hw; x <= hw; x++) {
      const yc = cy + x * tilt + 3 * k * Math.sin((x * 0.2) / k + q),
        tp = 1 - (x / hw) ** 4;
      for (let y = -hh * 2; y <= hh * 2; y++) {
        const i = c.at(cx + x, yc + y),
          v = dep * tp * (1 - sstep(0.3, 1.6, Math.abs(y) / hh));
        if (v > X[i]) X[i] = v;
      }
      for (let y = 0; y < 26 * k; y += 1) {
        const i = c.at(cx + x, yc + y * Math.sign(up || 1));
        lift[i] = Math.max(lift[i], Math.abs(up) * tp * (1 - y / (26 * k)));
      }
    }
  }
  const SC = new Float32Array(n);
  for (let q = 0; q < 1400; q++) {
    const cx = R() * S,
      cy = R() * S,
      r = R.range(6, 20) * k,
      v = R();
    c.patch(
      cx,
      cy,
      r * 1.2,
      r * 1.3,
      fine,
      0.5,
      (i, a, e) => {
        SC[i] = v * sstep(0, 0.3, e);
      },
      0.2,
    );
  }
  for (let i = 0; i < n; i++) {
    const back = Math.sqrt(sat(Ds[i] / (50 * k)));
    const h =
      0.35 +
      0.4 * back +
      0.16 * (mid[i] - 0.5) +
      0.12 * (grain[i] - 0.5) +
      0.06 * (fine[i] - 0.5) +
      0.14 * (SC[i] - 0.4) +
      0.16 * lift[i] -
      0.5 * F[i] -
      0.12 * Wall[i] -
      0.3 * X[i];
    c.h[i] = h;
    const top = sstep(0.15, 0.75, h);
    const v =
      lerp(0.022, 0.12, top) *
      (0.7 + 0.6 * fine[i]) *
      (0.75 + 0.5 * broad[i]) *
      (0.8 + 0.4 * SC[i]) *
      (0.85 + 0.3 * grain[i]);
    const rust = sstep(0.2, 0.8, Wall[i]) * (1 - F[i] * 0.7) * sstep(0.3, 0.7, warp[i]);
    const grey = sstep(0.55, 0.85, h) * sstep(0.3, 0.65, mid[i] * 0.6 + broad[i] * 0.4);
    c.set(
      i,
      v * lerp(1.12, 1.45, rust) + grey * 0.07,
      v * lerp(1.0, 0.92, rust) + grey * 0.068,
      v * lerp(0.93, 0.7, rust) + grey * 0.064,
    );
    c.k[i] = Math.min(Age[i], 0.75) * 0.5 + 0.2 * back + 0.3 * broad[i] + 0.45 * mid[i] + 0.2 * grain[i] + 0.2 * SC[i];
  }
  equal(c.k);
  return finish(c, 0.045, 1.0);
}

function wood(S) {
  const R = rng(303),
    c = new Cv(S),
    n = c.n,
    k = S / 1024,
    m = S - 1;
  const g1 = field(S, R, 48, 3, 4, 0.6),
    g2 = field(S, R, 256, 10, 2, 0.6),
    g3 = field(S, R, 14, 2, 3),
    broad = field(S, R, 4, 3, 4),
    w1 = field(S, R, 6, 3, 3),
    pit = field(S, R, 64, 32, 3, 0.6);
  const F = new Float32Array(n),
    seeds = [];
  const check = (x, y, L, w) => {
    let vx = 0;
    const ph = R() * 9;
    for (let s = 0; s < L; s++) {
      const t = s / L,
        ww = w * Math.pow(Math.sin(Math.PI * t), 0.5) * (0.8 + 0.3 * Math.sin(s * 0.03 + ph));
      vx = vx * 0.97 + (R() - 0.5) * 0.05;
      x += vx;
      const Rr = Math.ceil(ww * 1.5 + 1),
        row = ((Math.round(y) + s) & m) * S;
      for (let o = -Rr; o <= Rr; o++) {
        const i = row + ((Math.round(x) + o) & m),
          v = (1 - sstep(0.2, 1.3, Math.abs(o) / Math.max(ww, 0.5))) * Math.min(1, 0.4 + w / (5 * k));
        if (v > F[i]) F[i] = v;
      }
      if (w > 3 * k && s % 90 === 45) seeds.push([x, y + s]);
    }
  };
  for (let q = 0; q < 34; q++) check(R() * S, R() * S, R.range(250, 900) * k, R.range(2.5, 8) * k);
  for (let q = 0; q < 260; q++) check(R() * S, R() * S, R.range(40, 260) * k, R.range(0.8, 2.2) * k);
  const s2 = 256,
    sc = s2 / S,
    g1s = down(g1, S, s2),
    bs = down(broad, S, s2),
    cost = new Float32Array(s2 * s2);
  for (let i = 0; i < cost.length; i++) cost[i] = 0.4 + 2.2 * (1 - bs[i]) + 1.2 * g1s[i];
  const rs = seeds.filter(() => R() < 0.35).map((p) => [p[0] * sc, p[1] * sc, R() * 30, R.range(0.7, 1.4)]);
  const rot = equal(
    up(
      spread(s2, rs, cost, 400, 0.35).T.map((t) => -Math.min(t, 400)),
      s2,
      S,
    ),
  );
  const C = new Float32Array(n),
    cube = new Float32Array(n);
  for (let q = 0; q < 700; q++) {
    const cx = R() * S,
      cy = R() * S;
    if (rot[c.at(cx, cy)] < 0.55) continue;
    const hw = R.range(6, 22) * k,
      hl = R.range(10, 40) * k,
      v = R();
    for (let y = -hl; y <= hl; y++)
      for (let x = -hw; x <= hw; x++) {
        const i = c.at(cx + x + y * 0.1, cy + y),
          e = Math.min(hw - Math.abs(x), hl - Math.abs(y));
        if (e < 1.6 * k + 0.5) C[i] = 1;
        else cube[i] = v;
      }
  }
  for (let y = 0, i = 0; y < S; y++)
    for (let x = 0; x < S; x++, i++) {
      const ring = Math.pow(0.5 + 0.5 * Math.sin(((x / S) * 44 + g3[i] * 5 + w1[i] * 2.5) * 6.2832), 3);
      const rt = sstep(0.55, 0.85, rot[i] + (pit[i] - 0.5) * 0.2),
        cr = Math.max(F[i], C[i] * rt * 0.8);
      c.h[i] =
        0.62 +
        0.28 * (g1[i] - 0.5) +
        0.3 * (g3[i] - 0.5) +
        0.12 * (g2[i] - 0.5) +
        0.1 * ring -
        cr * 0.5 -
        rt * (0.18 + 0.2 * cube[i] + 0.15 * pit[i]);
      const t = 0.62 + 0.5 * g1[i] + 0.3 * (g2[i] - 0.5) - 0.18 * ring + 0.35 * (g3[i] - 0.5);
      const wm = sstep(0.3, 0.75, broad[i] * 0.7 + g3[i] * 0.3);
      let r = lerp(0.27, 0.3, wm) * t,
        g = lerp(0.25, 0.215, wm) * t,
        b = lerp(0.225, 0.145, wm) * t;
      const ct = t * (0.7 + 0.6 * cube[i]);
      r = lerp(r, 0.15 * ct, rt * 0.9);
      g = lerp(g, 0.095 * ct, rt * 0.9);
      b = lerp(b, 0.06 * ct, rt * 0.9);
      const d = 1 - 0.85 * cr;
      c.set(i, r * d, g * d, b * d);
      c.k[i] = rt;
    }
  for (let gq = 0; gq < 14; gq++) {
    const gx = R() * S,
      gy = R() * S;
    for (let q = 0; q < 14; q++) {
      const r = R.range(1.5, 3.5) * k;
      c.patch(
        gx + R.gauss() * 50 * k,
        gy + R.gauss() * 80 * k,
        r,
        r * 1.2,
        pit,
        0.2,
        (i, a) => {
          c.mix(i, 0.02, 0.015, 0.01, a);
          c.h[i] -= 0.3 * a;
        },
        0.3,
      );
    }
  }
  return finish(c, 0.025, 1.0);
}

function lichen(S) {
  const R = rng(404),
    s = Math.min(512, S),
    n = s * s,
    k = s / 512;
  const hab = field(s, R, 4, 3, 4),
    lob = field(s, R, 24, 24, 3, 0.6),
    fine = field(s, R, 96, 96, 2, 0.6),
    grainF = field(s, R, 32, 6, 3, 0.6);
  const cost = new Float32Array(n),
    jit = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    cost[i] = 0.2 + 5 * lob[i] * lob[i] * lob[i] + 0.6 * fine[i] + 0.6 * (1 - hab[i]);
    jit[i] = 0.7 + 0.6 * R();
  }
  const seeds = [],
    kind = [],
    life = [];
  const hubs = Array.from({ length: 9 }, () => [R() * s, R() * s, R()]);
  for (let q = 0; q < 150; q++) {
    const h = hubs[(R() * hubs.length) | 0],
      free = R() < 0.25;
    const x = free ? R() * s : h[0] + R.gauss() * 55 * k + s,
      y = free ? R() * s : h[1] + R.gauss() * 70 * k + s;
    const big = R() ** 2.2;
    seeds.push([x, y, (1 - big) * 60 * k + R() * 20 * k, R.range(0.8, 1.3)]);
    kind.push(R() < 0.7 ? h[2] * 0.8 + R() * 0.2 : R());
    life.push(lerp(10, 60, big) * k);
  }
  const G = spread(s, seeds, cost, 300 * k, 0.85, jit);
  const age = new Float32Array(n),
    body = new Float32Array(n),
    kd = new Float32Array(n);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const i = y * s + x,
        id = G.ID[i];
      if (id < 0) {
        age[i] = 1e3;
        continue;
      }
      const t = G.T[i] - seeds[id][2],
        rel = t / life[id];
      const r = G.ID[y * s + ((x + 1) & (s - 1))],
        d = G.ID[((y + 1) & (s - 1)) * s + x];
      const seam = r !== id || d !== id ? 1 : 0;
      age[i] = rel + seeds[id][2] / (120 * k) + (1 - hab[i]) * 0.8;
      body[i] = sat(
        0.35 + 0.25 * Math.sin((t / k) * 0.9 + fine[i] * 3) * 0.6 + 0.35 * fine[i] + 0.3 * (lob[i] - 0.5) - seam * 0.5,
      );
      kd[i] = kind[id];
    }
  const A1 = equal(age.map((v) => -Math.min(v, 6)));
  const mc = new Float32Array(n);
  for (let i = 0; i < n; i++) mc[i] = 0.4 + 2.0 * grainF[i] + 1.5 * (1 - hab[i]);
  const ms = Array.from({ length: 40 }, () => [R() * s, R() * s, R() * 60 * k, R.range(0.7, 1.3)]);
  const M = spread(s, ms, mc, 500 * k, 0.5, jit);
  const A2 = equal(M.T.map((t, i) => -Math.min(t, 500 * k) + (fine[i] - 0.5) * 30 * k));
  const a = up(A1, s, S),
    b = up(body, s, S),
    e = up(A2, s, S),
    O = new Uint8Array(S * S * 4),
    f = s / S;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x,
        o = i * 4;
      O[o] = u8(a[i]);
      O[o + 1] = u8(b[i]);
      O[o + 2] = u8(kd[((y * f) | 0) * s + ((x * f) | 0)]);
      O[o + 3] = u8(e[i]);
    }
  return [O];
}

function frost(S) {
  const R = rng(505),
    n = S * S,
    k = S / 1024,
    m = S - 1;
  const hab = field(S, R, 4, 4, 4),
    mid = field(S, R, 16, 16, 3, 0.6),
    fine = field(S, R, 128, 128, 2);
  const T = new Float32Array(n).fill(1e9),
    X = new Float32Array(n);
  const dot = (x, y, w, t, v) => {
    const r = Math.ceil(w);
    for (let b = -r; b <= r; b++)
      for (let a = -r; a <= r; a++) {
        const d = Math.hypot(a, b);
        if (d > w + 0.5) continue;
        const i = ((Math.round(y) + b) & m) * S + ((Math.round(x) + a) & m);
        const tt = t + d * 2;
        if (tt < T[i]) T[i] = tt;
        const q = v * (1 - d / (w + 1));
        if (q > X[i]) X[i] = q;
      }
  };
  const needle = (x, y, an, L, t0, w, depth) => {
    const step = 1.5 * Math.max(k, 0.6),
      gap = R.range(5, 10) * k + 2;
    let acc = 0;
    const v = R.range(0.5, 1);
    for (let s = 0; s < L; s += step) {
      an += (R() - 0.5) * 0.08;
      x += Math.cos(an) * step;
      y += Math.sin(an) * step;
      const u = s / L;
      dot(x, y, Math.max(0.6, w * (1 - 0.7 * u)), t0 + s, v);
      acc += step;
      if (depth < 2 && acc > gap) {
        acc = 0;
        const l = (L - s) * R.range(0.3, 0.6);
        if (l > 4) {
          needle(x, y, an + 1.05 + R.gauss() * 0.1, l, t0 + s, w * 0.7, depth + 1);
          needle(x, y, an - 1.05 + R.gauss() * 0.1, l, t0 + s, w * 0.7, depth + 1);
        }
      }
    }
  };
  for (let q = 0; q < 260; q++) {
    const x = R() * S,
      y = R() * S,
      h = hab[((y | 0) & m) * S + ((x | 0) & m)],
      t0 = (1 - h) * 160 * k + R() * 40 * k,
      arms = R.int(4, 7),
      a0 = R() * 6.28,
      L = R.range(25, 70) * k;
    for (let a = 0; a < arms; a++)
      needle(x, y, a0 + (a / arms) * 6.28 + R.gauss() * 0.2, L * R.range(0.6, 1.2), t0, 2.2 * k + 0.5, 0);
  }
  const Tb = blur(
    T.map((t) => Math.min(t, 300 * k)),
    S,
    6 * k,
  );
  const FA = equal(
    T.map(
      (t, i) => -(Math.min(Math.min(t, 300 * k), Tb[i] + 25 * k) + (fine[i] - 0.5) * 40 * k + (mid[i] - 0.5) * 60 * k),
    ),
  );
  const H = new Float32Array(n);
  for (let i = 0; i < n; i++) H[i] = hab[i] * 0.5 + mid[i] * 0.15;
  const heap = (cnt, r0, r1, amp) => {
    for (let q = 0; q < cnt; q++) {
      const cx = R() * S,
        cy = R() * S,
        r = lerp(r0, r1, R() ** 2) * k,
        ry = r * R.range(0.7, 1.3),
        a = amp * R.range(0.5, 1.2) * (0.5 + r / (r1 * k)),
        base = H[((cy | 0) & m) * S + ((cx | 0) & m)];
      const RX = Math.ceil(r),
        RY = Math.ceil(ry);
      for (let y = -RY; y <= RY; y++) {
        const row = ((Math.round(cy) + y) & m) * S;
        for (let x = -RX; x <= RX; x++) {
          const d = (x * x) / (r * r) + (y * y) / (ry * ry);
          if (d >= 1) continue;
          const i = row + ((Math.round(cx) + x) & m),
            v = base + a * (1 - d) * (1 - d) * 1.3 - a * 0.35;
          const o = H[i],
            df = v - o;
          const e = a * 0.6,
            hh = sat(0.5 + (0.5 * df) / e);
          H[i] = o + df * hh + e * hh * (1 - hh) * (1 - d);
        }
      }
    }
  };
  heap(70, 60, 160, 0.4);
  heap(500, 16, 50, 0.08);
  heap(4000, 4, 14, 0.03);
  for (let i = 0; i < n; i++) H[i] += fine[i] * 0.04;
  const Hs = norm01(blur(blur(H, S, Math.max(1, 3 * k)), S, Math.max(1, 2 * k)));
  const order = equal(Hs.map((h, i) => h * 0.5 + mid[i] * 0.35 + fine[i] * 0.15));
  const O = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    O[i * 4] = u8(FA[i]);
    O[i * 4 + 1] = u8(X[i]);
    O[i * 4 + 2] = u8(Hs[i]);
    O[i * 4 + 3] = u8(order[i]);
  }
  return [O];
}

export const JOBS = [
  [0, paper],
  [2, crust],
  [4, wood],
  [6, lichen],
  [7, frost],
];
export function growJob(j, S = 1024) {
  const [at, f] = JOBS[j];
  return { at, L: f(S) };
}
export function assembleGrown(S, parts) {
  const n = S * S * 4,
    D = new Uint8Array(n * GROWN);
  for (const p of parts) p.L.forEach((l, i) => D.set(l, (p.at + i) * n));
  return D;
}
