import { clamp, mix, ss, vn, ln, jag } from './noise.js';
import { sample } from './layout.js';

export class Buf {
  constructor(n = 4096) {
    this.n = 0;
    this.cap = n;
    this.A = {};
    for (const [k, s] of Object.entries(STR)) this.A[k] = new Float32Array(n * s);
  }
  add() {
    if (this.n === this.cap) {
      this.cap *= 2;
      for (const k in STR) {
        const B = new Float32Array(this.cap * STR[k]);
        B.set(this.A[k]);
        this.A[k] = B;
      }
    }
    return this.n++;
  }
  v(x, y, z, nx, ny, nz, u, w, c0, c1, c2, c3, w0, w1, w2, w3, e0, e1, e2, e3) {
    const i = this.add(),
      { position: P, normal: N, uv: U, color: C, wind: W, extra: E } = this.A,
      a = i * 3,
      b = i * 4;
    P[a] = x;
    P[a + 1] = y;
    P[a + 2] = z;
    N[a] = nx;
    N[a + 1] = ny;
    N[a + 2] = nz;
    U[i * 2] = u;
    U[i * 2 + 1] = w;
    C[b] = c0;
    C[b + 1] = c1;
    C[b + 2] = c2;
    C[b + 3] = c3;
    W[b] = w0;
    W[b + 1] = w1;
    W[b + 2] = w2;
    W[b + 3] = w3;
    E[b] = e0;
    E[b + 1] = e1;
    E[b + 2] = e2;
    E[b + 3] = e3;
    return i;
  }
  geo(index) {
    const g = { index };
    for (const k in STR) g[k] = this.A[k].slice(0, this.n * STR[k]);
    return g;
  }
}
const STR = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export function tree(nx, ny, chans, B = 32) {
  const W1 = nx + 1,
    L = [];
  for (let s = 2; s <= B; s *= 2) {
    const mx = nx / s,
      my = ny / s,
      E = new Float32Array(mx * my),
      prev = L[L.length - 1];
    for (let j = 0; j < my; j++)
      for (let i = 0; i < mx; i++) {
        const k00 = j * s * W1 + i * s,
          k10 = k00 + s,
          k01 = k00 + s * W1,
          k11 = k01 + s;
        let e = 0;
        if (prev) {
          const q = j * 2 * prev.mx + i * 2,
            Q = prev.E;
          e = Math.max(Q[q], Q[q + 1], Q[q + prev.mx], Q[q + prev.mx + 1]);
        }
        const st = s > 8 ? s / 8 : 1;
        for (const [A, sd, o, w] of chans) {
          const a = A[k00 * sd + o],
            b = A[k10 * sd + o] - a,
            c = A[k01 * sd + o] - a,
            d = A[k11 * sd + o] - a - b - c;
          let m = 0;
          for (let y = 0; y <= s; y += st) {
            const v = y / s,
              r = k00 + y * W1;
            for (let x = 0; x <= s; x += st) {
              const u = x / s,
                t = Math.abs(A[(r + x) * sd + o] - (a + b * u + c * v + d * u * v));
              if (t > m) m = t;
            }
          }
          m *= w;
          if (m > e) e = m;
        }
        E[j * mx + i] = e;
      }
    L.push({ s, mx, my, E });
  }
  return { nx, ny, L, B };
}

export function leaves(T, tol, emit, flip, H) {
  const { nx, ny, L, B } = T,
    W1 = nx + 1,
    S = new Uint8Array(nx * ny),
    used = new Uint8Array(W1 * (ny + 1)),
    out = [];
  const rec = (i, j, l) => {
    const s = l < 0 ? 1 : L[l].s;
    if (l >= 0 && L[l].E[(j / s) * L[l].mx + i / s] > tol) {
      const h = s / 2;
      rec(i, j, l - 1);
      rec(i + h, j, l - 1);
      rec(i, j + h, l - 1);
      rec(i + h, j + h, l - 1);
      return;
    }
    out.push(i, j, s);
    for (let y = 0; y < s; y++) S.fill(s, (j + y) * nx + i, (j + y) * nx + i + s);
    const k = j * W1 + i;
    used[k] = used[k + s] = used[k + s * W1] = used[k + s * W1 + s] = 1;
  };
  for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) rec(i, j, L.length - 1);
  const tri = flip ? (a, b, c) => emit(a, c, b) : emit,
    ring = [];
  for (let q = 0; q < out.length; q += 3) {
    const i = out[q],
      j = out[q + 1],
      s = out[q + 2],
      k = j * W1 + i;
    if (s === 1) {
      if (
        H &&
        Math.abs(H[k * 3 + 1] - H[(k + W1 + 1) * 3 + 1]) > Math.abs(H[(k + 1) * 3 + 1] - H[(k + W1) * 3 + 1]) + 1e-5
      ) {
        tri(k, k + 1, k + W1);
        tri(k + 1, k + W1 + 1, k + W1);
        continue;
      }
      tri(k, k + 1, k + W1 + 1);
      tri(k, k + W1 + 1, k + W1);
      continue;
    }
    ring.length = 0;
    const side = (k0, d, has) => {
      ring.push(k0);
      if (has) for (let t = 1; t < s; t++) if (used[k0 + d * t]) ring.push(k0 + d * t);
    };
    const small = (x, y, dx, dy) => {
      if (x < 0 || y < 0 || x >= nx || y >= ny) return false;
      for (let t = 0; t < s; t += S[(y + dy * t) * nx + x + dx * t])
        if (S[(y + dy * t) * nx + x + dx * t] < s) return true;
      return false;
    };
    side(k, 1, small(i, j - 1, 1, 0));
    side(k + s, W1, small(i + s, j, 0, 1));
    side(k + s + s * W1, -1, small(i, j + s, 1, 0));
    side(k + s * W1, -W1, small(i - 1, j, 0, 1));
    if (ring.length === 4) {
      tri(ring[0], ring[1], ring[2]);
      tri(ring[0], ring[2], ring[3]);
    } else {
      const c = k + (s >> 1) * (W1 + 1);
      for (let t = 0; t < ring.length; t++) tri(c, ring[t], ring[(t + 1) % ring.length]);
    }
  }
  return used;
}

export const LEVELS = [0.0003, 0.0006, 0.001, 0.0018, 0.004];

export function consts(p) {
  const f = p.f,
    q = f.q;
  let tx = q[1][0] - q[0][0] + q[2][0] - q[3][0],
    tz = q[1][1] - q[0][1] + q[2][1] - q[3][1],
    bx = q[3][0] - q[0][0] + q[2][0] - q[1][0],
    bz = q[3][1] - q[0][1] + q[2][1] - q[1][1];
  const lt = Math.hypot(tx, tz),
    lb = Math.hypot(bx, bz);
  const cut = f.cut;
  return {
    tag: f.tag,
    la: f.la,
    lb: f.lb,
    rnd: f.rnd,
    cut: cut[0] + cut[1] * 2 + cut[2] * 4 + cut[3] * 8,
    split: p.half < 0 ? 0 : p.half + 1,
    T: [tx / lt, tz / lt],
    B: [bx / lb, bz / lb],
  };
}

export function slab(p, G) {
  const { nx, ny, P, LX, LY, E, FR, f } = p,
    W1 = nx + 1,
    N = W1 * (ny + 1);
  const o = (ny >> 1) * W1 + (nx >> 1),
    ux = P[(o + 1) * 3] - P[o * 3],
    uz = P[(o + 1) * 3 + 2] - P[o * 3 + 2],
    vx = P[(o + W1) * 3] - P[o * 3],
    vz = P[(o + W1) * 3 + 2] - P[o * 3 + 2];
  const flip = uz * vx - ux * vz < 0,
    sg = flip ? -1 : 1;
  const NR = new Float32Array(N * 3);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * W1 + i,
        a = (i > 0 ? k - 1 : k) * 3,
        b = (i < nx ? k + 1 : k) * 3,
        c = (j > 0 ? k - W1 : k) * 3,
        d = (j < ny ? k + W1 : k) * 3;
      const ax = P[b] - P[a],
        ay = P[b + 1] - P[a + 1],
        az = P[b + 2] - P[a + 2],
        bx = P[d] - P[c],
        by = P[d + 1] - P[c + 1],
        bz = P[d + 2] - P[c + 2];
      const x = (ay * bz - az * by) * sg,
        y = (az * bx - ax * bz) * sg,
        z = (ax * by - ay * bx) * sg,
        l = Math.hypot(x, y, z) || 1;
      NR[k * 3] = x / l;
      NR[k * 3 + 1] = y / l;
      NR[k * 3 + 2] = z / l;
    }
  const CN = new Float32Array(nx * ny * 3),
    CF = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * W1 + i,
        a = k * 3,
        b = a + 3,
        c = a + W1 * 3,
        d = c + 3,
        q = j * nx + i;
      const ax = P[d] - P[a],
        ay = P[d + 1] - P[a + 1],
        az = P[d + 2] - P[a + 2],
        bx = P[c] - P[b],
        by = P[c + 1] - P[b + 1],
        bz = P[c + 2] - P[b + 2];
      const x = (ay * bz - az * by) * sg,
        y = (az * bx - ax * bz) * sg,
        z = (ax * by - ay * bx) * sg,
        l = Math.hypot(x, y, z) || 1;
      CN[q * 3] = x / l;
      CN[q * 3 + 1] = y / l;
      CN[q * 3 + 2] = z / l;
      CF[q] = (FR[k] + FR[k + 1] + FR[k + W1] + FR[k + W1 + 1]) / 4;
    }
  const CR = new Int32Array(N).fill(-1),
    CS = [],
    HARD = 0.92,
    qs = [0, 0, 0, 0],
    S = new Float64Array(10);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * W1 + i;
      if (E[k] > 0.1 && !(p.scar && FR[k] > 0)) continue;
      let n = 0,
        t = 0;
      for (let b = -1; b <= 0; b++)
        for (let a = -1; a <= 0; a++)
          if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < ny) {
            const q = (j + b) * nx + i + a;
            qs[n] = q;
            if (!n || CN[q * 3 + 1] > CN[t * 3 + 1]) t = q;
            n++;
          }
      S.fill(0);
      for (let m = 0; m < n; m++) {
        const q = qs[m],
          o = q * 3,
          s = CN[o] * CN[t * 3] + CN[o + 1] * CN[t * 3 + 1] + CN[o + 2] * CN[t * 3 + 2] > HARD ? 0 : 5;
        S[s] += CN[o];
        S[s + 1] += CN[o + 1];
        S[s + 2] += CN[o + 2];
        S[s + 3] += CF[q];
        S[s + 4]++;
      }
      if (!S[9]) continue;
      CR[k] = CS.length / 10;
      for (let s = 0; s < 10; s += 5) {
        const l = Math.hypot(S[s], S[s + 1], S[s + 2]) || 1;
        CS.push(S[s] / l, S[s + 1] / l, S[s + 2] / l, S[s + 3] / S[s + 4], 0);
      }
    }
  const CV = new Float32Array(N),
    SH = new Float32Array(N),
    ED = new Float32Array(N);
  const st = p.W / nx,
    r1 = Math.max(1, Math.round(0.004 / st)),
    r2 = Math.max(2, Math.round(0.012 / st));
  const sun = G.sun,
    sl = Math.hypot(sun[0], sun[2]),
    C = consts(p);
  const li = (sun[0] * C.T[0] + sun[2] * C.T[1]) / sl,
    lj = (sun[0] * C.B[0] + sun[2] * C.B[1]) / sl,
    rise = (sun[1] / sl) * st;
  const steps = [1, 2, 3, 5, 8, 12].map((r) => [Math.round(li * r), Math.round(lj * r), r]);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * W1 + i,
        h = P[k * 3 + 1],
        x = P[k * 3],
        z = P[k * 3 + 2];
      let occ = 0;
      for (let d = 0; d < 4; d++) {
        const di = d === 0 ? 1 : d === 1 ? -1 : 0,
          dj = d === 2 ? 1 : d === 3 ? -1 : 0;
        let m = 0;
        for (let r = r1; r <= r2; r += r2 - r1) {
          const ii = i + di * r,
            jj = j + dj * r;
          if (ii < 0 || jj < 0 || ii > nx || jj > ny) continue;
          const s = (P[(jj * W1 + ii) * 3 + 1] - h) / (r * st);
          if (s > m) m = s;
        }
        occ += m / Math.sqrt(1 + m * m);
      }
      occ *= 0.25;
      let sh = 0;
      for (const [di, dj, r] of steps) {
        const ii = i + di,
          jj = j + dj;
        if (ii < 0 || jj < 0 || ii > nx || jj > ny) break;
        const v = (P[(jj * W1 + ii) * 3 + 1] - h - rise * r) / (0.0004 + r * st * 0.15);
        if (v > sh) sh = v;
      }
      const e = E[k];
      if (e < 0.035) {
        const w = 1 - ss(0.015, 0.035, e);
        occ = mix(
          occ,
          Math.max(occ, G.at(G.CV, x, z) * ss(0, 0.004, e) + (1 - ss(0, 0.004, e)) * Math.min(G.at(G.CV, x, z), 0.25)),
          w,
        );
        sh = Math.max(sh, G.at(G.SH, x, z) * w);
      }
      CV[k] = clamp(occ);
      SH[k] = clamp(sh);
      ED[k] = Math.min(e, 0.2);
    }
  const T = tree(nx, ny, [
    [P, 3, 1, 1],
    [P, 3, 0, 0.5],
    [P, 3, 2, 0.5],
    [CV, 1, 0, 0.004],
    [SH, 1, 0, 0.003],
    [FR, 1, 0, 0.002],
    [NR, 3, 0, 0.0015],
    [NR, 3, 2, 0.0015],
  ]);
  const buf = new Buf(N >> 1),
    map = new Int32Array(N).fill(-1),
    tag = -(p.i + 1);
  const ch = (k) => {
    const a = LX[k] / f.la,
      b = LY[k] / f.lb;
    return [
      sample(f, a, b, 1),
      sample(f, a, b, 2),
      sample(f, a, b, 3),
      sample(f, a, b, 4),
      sample(f, a, b, 6),
      sample(f, a, b, 7),
      sample(f, a, b, 8),
    ];
  };
  const map2 = new Int32Array(CS.length / 10).fill(-1);
  const V = (k) => {
    let v = map[k];
    if (v >= 0) return v;
    const c = ch(k);
    return (map[k] = buf.v(
      P[k * 3],
      P[k * 3 + 1],
      P[k * 3 + 2],
      NR[k * 3],
      NR[k * 3 + 1],
      NR[k * 3 + 2],
      LX[k],
      LY[k],
      c[0],
      c[1],
      c[2],
      c[3],
      tag,
      FR[k],
      -CV[k],
      SH[k],
      c[4],
      c[5],
      c[6],
      ED[k],
    ));
  };
  const VC = (k, fx, fy, fz) => {
    const r = CR[k];
    if (r < 0) return V(k);
    const o = r * 10,
      hi = CS[o] * fx + CS[o + 1] * fy + CS[o + 2] * fz >= CS[o + 5] * fx + CS[o + 6] * fy + CS[o + 7] * fz,
      M_ = hi ? map : map2,
      m = hi ? k : r,
      n = hi ? o : o + 5;
    let v = M_[m];
    if (v >= 0) return v;
    const c = ch(k);
    return (M_[m] = buf.v(
      P[k * 3],
      P[k * 3 + 1],
      P[k * 3 + 2],
      CS[n],
      CS[n + 1],
      CS[n + 2],
      LX[k],
      LY[k],
      c[0],
      c[1],
      c[2],
      c[3],
      tag,
      CS[n + 3],
      -CV[k],
      SH[k],
      c[4],
      c[5],
      c[6],
      ED[k],
    ));
  };
  const ring = [];
  for (let i = 0; i < nx; i++) ring.push(i);
  for (let j = 0; j < ny; j++) ring.push(j * W1 + nx);
  for (let i = nx; i > 0; i--) ring.push(ny * W1 + i);
  for (let j = ny; j > 0; j--) ring.push(j * W1);
  const R = ring.length,
    OUT = new Float32Array(R * 2),
    corners = new Set([0, nx, nx + ny, 2 * nx + ny]);
  for (let r = 0; r < R; r++) {
    const a = ring[(r + R - 3) % R] * 3,
      b = ring[(r + 3) % R] * 3;
    let tx = P[b] - P[a],
      tz = P[b + 2] - P[a + 2];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    OUT[r * 2] = -tz * sg;
    OUT[r * 2 + 1] = tx * sg;
  }
  {
    const k = ring[nx >> 1] * 3,
      c = o * 3;
    if ((P[k] - P[c]) * OUT[(nx >> 1) * 2] + (P[k + 2] - P[c + 2]) * OUT[(nx >> 1) * 2 + 1] < 0)
      for (let i = 0; i < R * 2; i++) OUT[i] = -OUT[i];
  }
  p.ring = ring;
  p.OUT = OUT;
  const ROWS = f.hero ? [0, 0.003, 0.008, 0.016, 0.04] : [0, 0.005, 0.014, 0.04];
  const wall = new Int32Array(R * ROWS.length).fill(-1);
  const W = (r, w) => {
    const id = r * ROWS.length + w;
    if (wall[id] >= 0) return wall[id];
    const k = ring[r],
      x = P[k * 3],
      y = P[k * 3 + 1],
      z = P[k * 3 + 2],
      ox = OUT[r * 2],
      oz = OUT[r * 2 + 1],
      d = ROWS[w];
    const fill = G.at(G.F, x + ox * 0.004, z + oz * 0.004),
      under = clamp((fill - (y - d)) / 0.004 + 0.5);
    const n1 = jag((x + z) * 90, (y - d) * 260 + f.seed, 2),
      inset = d === 0 ? 0 : 0.001 + d * 0.3 + 0.0015 * n1 * Math.min(1, d / 0.006);
    const nx_ = ox,
      ny_ = 0.3 + 0.2 * n1,
      nz_ = oz;
    const l = Math.hypot(nx_, ny_, nz_);
    const dl = ox * C.T[0] + oz * C.T[1],
      dm = ox * C.B[0] + oz * C.B[1];
    const depth = clamp(d / Math.max(0.004, y - fill));
    const cv = w ? mix(Math.max(CV[k], 0.2), 0.8, depth) : CV[k],
      sh = Math.max(SH[k], G.at(G.SH, x + ox * 0.004, z + oz * 0.004) * (w ? 0.4 + 0.6 * depth : 0));
    const c = ch(k);
    return (wall[id] = buf.v(
      x - ox * inset,
      y - d,
      z - oz * inset,
      nx_ / l,
      ny_ / l,
      nz_ / l,
      LX[k] + dl * d,
      LY[k] + dm * d,
      c[0],
      c[1],
      c[2],
      c[3],
      tag,
      FR[k],
      -clamp(cv + under * 0.1),
      clamp(sh),
      c[4],
      c[5],
      c[6],
      -d - 0.0001,
    ));
  };
  const levels = [];
  let last = Infinity;
  const tols = [f.tol, ...LEVELS.filter((t) => t > f.tol * 1.6)];
  tols.forEach((tol, li_) => {
    const I = [];
    const used = leaves(
      T,
      tol,
      (a, b, c) => {
        if (CR[a] < 0 && CR[b] < 0 && CR[c] < 0) {
          I.push(V(a), V(b), V(c));
          return;
        }
        const A = a * 3,
          B = b * 3,
          C_ = c * 3,
          ux = P[B] - P[A],
          uy = P[B + 1] - P[A + 1],
          uz = P[B + 2] - P[A + 2],
          vx = P[C_] - P[A],
          vy = P[C_ + 1] - P[A + 1],
          vz = P[C_ + 2] - P[A + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        I.push(VC(a, x, y, z), VC(b, x, y, z), VC(c, x, y, z));
      },
      flip,
      P,
    );
    const keep = [];
    for (let r = 0; r < R; r++) if (used[ring[r]] || corners.has(r)) keep.push(r);
    const rows = li_ < 2 ? ROWS.map((_, i) => i) : [0, ROWS.length - 2, ROWS.length - 1];
    for (let q = 0; q < keep.length; q++) {
      const r0 = keep[q],
        r1_ = keep[(q + 1) % keep.length];
      for (let w = 0; w < rows.length - 1; w++) {
        const a = W(r0, rows[w]),
          b = W(r1_, rows[w]),
          c = W(r1_, rows[w + 1]),
          d = W(r0, rows[w + 1]);
        if (flip) I.push(a, b, c, a, c, d);
        else I.push(a, c, b, a, d, c);
      }
    }
    if (I.length < last * 0.8) {
      levels.push({ index: Uint32Array.from(I), error: li_ ? tol : 0 });
      last = I.length;
    }
  });
  return { geometry: buf.geo(levels[0].index), levels, C };
}
