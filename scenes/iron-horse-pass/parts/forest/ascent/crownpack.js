//
//
//
//
//
//

export const TW = 256,
  TH = 512,
  NMIP = 6,
  NS = 5,
  EW = 16,
  GX = 8,
  GY = 16,
  Y0 = -0.02,
  Y1 = 1.02;
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export const zz = (d) => ((d << 1) ^ (d >> 31)) & 255;
export const unzz = (v) => (v >>> 1) ^ -(v & 1);
//
export const med = (l, u, ul) =>
  ul >= (l > u ? l : u) ? (l < u ? l : u) : ul <= (l < u ? l : u) ? (l > u ? l : u) : l + u - ul;

export class Reader {
  constructor(b) {
    this.b = b;
    this.o = 0;
  }
  u8() {
    return this.b[this.o++];
  }
  u16() {
    const v = this.b[this.o] | (this.b[this.o + 1] << 8);
    this.o += 2;
    return v;
  }
  f32() {
    const v = new DataView(this.b.buffer, this.b.byteOffset + this.o, 4).getFloat32(0, true);
    this.o += 4;
    return v;
  }
  bytes(n) {
    const v = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return v;
  }
}

//
export function readPlane(R, w, h, mask, fill = 0) {
  const Q = new Int16Array(w * h),
    b = R.b;
  let o = R.o,
    prev = fill;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask && !mask[i]) {
        Q[i] = prev;
        continue;
      }
      const l = x ? Q[i - 1] : prev,
        u = y ? Q[i - w] : l,
        ul = x && y ? Q[i - w - 1] : u;
      const v = med(l, u, ul) + unzz(b[o++]);
      Q[i] = v;
      prev = v;
    }
  R.o = o;
  return Q;
}

//
export function halve(P, w, h) {
  const nw = w >> 1,
    nh = h >> 1,
    n = nw * nh,
    O = P.map(() => new Float32Array(n)),
    C = P[0],
    nc = P.length;
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const i = y * nw + x,
        a = y * 2 * w + x * 2,
        c0 = C[a],
        c1 = C[a + 1],
        c2 = C[a + w],
        c3 = C[a + w + 1],
        c = c0 + c1 + c2 + c3;
      if (c <= 0) continue;
      O[0][i] = c / 4;
      const ic = 1 / c;
      for (let k = 1; k < nc; k++) {
        const S = P[k];
        O[k][i] = (S[a] * c0 + S[a + 1] * c1 + S[a + w] * c2 + S[a + w + 1] * c3) * ic;
      }
    }
  return O;
}

//
export function upAt(S, w, h, x, y, f) {
  let fx = (x + 0.5) / f - 0.5,
    fy = (y + 0.5) / f - 0.5;
  fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx;
  fy = fy < 0 ? 0 : fy > h - 1.001 ? h - 1.001 : fy;
  const i = fx | 0,
    j = fy | 0,
    u = fx - i,
    v = fy - j,
    k = j * w + i;
  return (S[k] * (1 - u) + S[k + 1] * u) * (1 - v) + (S[k + w] * (1 - u) + S[k + w + 1] * u) * v;
}

//
export function bleed(S, M, w, h, fill) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (M[i]) continue;
      let s = 0,
        c = 0;
      if (x && M[i - 1]) {
        s += S[i - 1];
        c++;
      }
      if (x < w - 1 && M[i + 1]) {
        s += S[i + 1];
        c++;
      }
      if (y && M[i - w]) {
        s += S[i - w];
        c++;
      }
      if (y < h - 1 && M[i + w]) {
        s += S[i + w];
        c++;
      }
      S[i] = c ? s / c : fill;
    }
  return S;
}

export const maskOf = (C) => {
  const M = new Uint8Array(C.length);
  for (let i = 0; i < C.length; i++) M[i] = C[i] > 0 ? 1 : 0;
  return M;
};

//
export function merge(S, n) {
  const O = S[0].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const a2 = S[2][0][i] / 255,
      a1 = (S[1][0][i] / 255) * (1 - a2),
      a0 = (S[0][0][i] / 255) * (1 - a2 - a1),
      c = a0 + a1 + a2;
    if (c <= 0) continue;
    O[0][i] = c * 255;
    for (let k = 1; k < 7; k++) O[k][i] = (S[2][k][i] * a2 + S[1][k][i] * a1 + S[0][k][i] * a0) / c;
  }
  return O;
}

//
export function farBase(M, w, h, fit, cv) {
  const n = w * h,
    O = M.map((p) => new Float32Array(n)),
    mk = maskOf(M[0]);
  for (let i = 0; i < n; i++)
    if (mk[i]) {
      O[0][i] = cv[Math.min(255, (M[0][i] + 0.5) | 0)];
      for (let k = 1; k < 7; k++) O[k][i] = c8(M[k][i] * fit[k][0] + fit[k][1]);
    }
  for (let k = 1; k < 7; k++) bleed(O[k], mk, w, h, k === 5 ? 0 : fit[k][2]);
  return O;
}
export function farFix(O, w, h, F, f) {
  const fw = w / f,
    fh = h / f;
  if (!F.length) {
    for (let i = 0; i < w * h; i++) if (O[0][i] < 3) O[0][i] = 0;
    return O;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let k = 0; k < F.length; k++) O[k][i] = c8(O[k][i] + (f === 1 ? F[k][i] : upAt(F[k], fw, fh, x, y, f)));
      if (O[0][i] < 3) O[0][i] = 0;
    }
  return O;
}

//
export const REST = [
  [2, 1],
  [3, 1],
  [4, -1],
  [6, -1],
];

//
export function lift(S, cw, ch, f, fine, fineLow, share, M) {
  const w = cw * f,
    h = ch * f,
    O = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!M[i]) continue;
      O[i] = c8(upAt(S, cw, ch, x, y, f) + (share ? share * (fine[i] - upAt(fineLow, cw, ch, x, y, f)) : 0));
    }
  return O;
}

const hash = (i) => {
  i = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d);
  i = Math.imul(i ^ (i >>> 12), 0x297a2d39);
  return ((i ^ (i >>> 15)) >>> 0) / 4294967296;
};

export function curve(T) {
  const L = new Float32Array(257);
  for (let v = 0; v <= 256; v++) {
    const x = (v / 255) * 16,
      i = Math.min(15, x | 0),
      a = i ? T[i - 1] : 0,
      b = T[i];
    L[v] = a + (b - a) * (x - i);
  }
  return L;
}

//
function readTiles(R, ext, mean) {
  const nFar = R.u8(),
    nTop = R.u8(),
    nNear = R.u16(),
    farW = R.f32(),
    n = nFar + nTop + nNear;
  const buf = new ArrayBuffer(n * EW * 4),
    f = new Float32Array(buf),
    u = new Uint32Array(buf);
  let j = 0;
  const put = (i, r, tw, th, sl, fw, r0, r1, cx, z) => {
    const o = j++ * EW,
      x0 = -ext + (2 * ext * i) / GX,
      x1 = -ext + (2 * ext * (i + tw)) / GX,
      yt = Y1 - ((Y1 - Y0) * r) / GY,
      yb = Y1 - ((Y1 - Y0) * (r + th)) / GY;
    f[o] = x0 * fw;
    f[o + 1] = yt;
    f[o + 2] = x1 * fw;
    f[o + 3] = yb;
    f[o + 4] = ext;
    f[o + 5] = r0;
    f[o + 6] = r1;
    f[o + 7] = cx;
    u[o + 8] = z;
    u[o + 9] = sl;
    f[o + 13] = i / GX;
    f[o + 14] = r / GY;
    f[o + 15] = (i + tw) / GX;
    f[o + 11] = (r + th) / GY;
    u[o + 12] = mean;
  };
  const q16 = () => (R.u16() - 32768) / 32768;
  for (let k = 0; k < nFar; k++) {
    const c = R.u8();
    put(((c & 1) * GX) / 2, ((c >> 1) * GY) / 6, GX / 2, GY / 6, 3, farW, q16(), q16(), q16(), 0x80808080);
  }
  for (let k = 0; k < nTop; k += 4) {
    const L = R.u8(),
      te = R.f32(),
      rr = R.f32(),
      y = R.f32(),
      cx = R.f32(),
      TS = 128,
      u0 = ((L & 1) * TS) / TW,
      v0 = ((L >> 1) * TS) / TH,
      U = (v) => 0.5 + 0.5 * v;
    for (let q = 0; q < 4; q++) {
      const o = j++ * EW,
        a = q & 1 ? 0 : -1,
        b = q >> 1 ? 0 : -1;
      f[o] = a * te;
      f[o + 1] = b * te;
      f[o + 2] = (a + 1) * te;
      f[o + 3] = (b + 1) * te;
      f[o + 4] = te;
      f[o + 5] = rr;
      f[o + 6] = y;
      f[o + 7] = cx;
      u[o + 9] = 4;
      f[o + 13] = u0 + (U(a) * TS) / TW;
      f[o + 14] = v0 + (U(b) * TS) / TH;
      f[o + 15] = u0 + (U(a + 1) * TS) / TW;
      f[o + 11] = v0 + (U(b + 1) * TS) / TH;
      u[o + 12] = mean;
    }
  }
  const rows = [];
  for (let r = 0; r < GY; r++) rows.push([q16(), q16(), q16()]);
  for (let k = 0; k < nNear; k++) {
    const c = R.u16(),
      r = (c >> 3) & 15,
      z = (R.u8() | (R.u8() << 8) | (R.u8() << 16) | (R.u8() << 24)) >>> 0;
    put(c & 7, r, 1, 1, c >> 7, 1, rows[r][0], rows[r][1], rows[r][2], z);
  }
  return { buf, n, nFar, nTop };
}

const deq = (Q, s, o = 0) => {
  const F = new Float32Array(Q.length);
  for (let i = 0; i < Q.length; i++) F[i] = Q[i] * s + o;
  return F;
};

//
export function readCrown(bytes) {
  const R = new Reader(bytes);
  const L = R.u8(),
    A = R.f32(),
    base = R.f32(),
    ext = R.f32(),
    mean = (R.u16() | (R.u16() << 16)) >>> 0,
    grain = R.u8() / 255,
    seed = R.u8();
  const fill = Array.from(R.bytes(7));
  const T = readTiles(R, ext, mean);
  const w = TW >> L,
    h = TH >> L,
    n = w * h,
    cw = w >> 1,
    ch = h >> 1;
  const S = [];
  for (let s = 0; s < 3; s++) {
    const qc = R.u8(),
      qs = R.u8(),
      qw = R.u8();
    const P = new Array(7);
    P[0] = deq(readPlane(R, w, h, null), qc);
    for (let i = 0; i < n; i++) P[0][i] = c8(P[0][i]);
    const M = maskOf(P[0]);
    P[1] = deq(readPlane(R, w, h, M, Math.round(fill[1] / qs)), qs);
    P[5] = deq(readPlane(R, w, h, M), qw);
    for (let i = 0; i < n; i++) {
      P[1][i] = c8(P[1][i]);
      P[5][i] = c8(P[5][i]);
    }
    const [C2, S2] = halve([P[0], P[1]], w, h),
      M2 = maskOf(C2);
    bleed(S2, M2, cw, ch, fill[1]);
    for (const [k, pr] of REST) {
      const f = R.u8(),
        q = R.u8(),
        g = R.f32(),
        o = R.f32(),
        sh = R.f32();
      const W2 = f === 1 ? w : cw,
        H2 = f === 1 ? h : ch,
        Mk = f === 1 ? M : M2,
        X = f === 1 ? P[1] : S2;
      const Q = readPlane(R, W2, H2, Mk),
        F = new Float32Array(W2 * H2);
      for (let i = 0; i < F.length; i++) F[i] = Mk[i] ? c8(o + (pr > 0 ? g * X[i] : 0) + Q[i] * q) : 0;
      if (f === 1) {
        P[k] = F;
        continue;
      }
      bleed(F, M2, cw, ch, fill[k]);
      P[k] = lift(F, cw, ch, 2, P[1], S2, sh, M);
    }
    S.push(P);
  }
  //
  const fit = [];
  for (let k = 0; k < 7; k++) fit.push([R.f32(), R.f32(), R.u8()]);
  const cv = curve(R.bytes(16)),
    ff = R.u8(),
    fq = R.u8(),
    fn = R.u8(),
    F = [];
  for (let k = 0; k < fn; k++) F.push(deq(readPlane(R, w / ff, h / ff, null), fq));
  S.push(farFix(farBase(merge(S, n), w, h, fit, cv), w, h, F, ff));
  //
  let top = null,
    tl = 0;
  if (T.nTop) {
    tl = R.u8();
    const tw = TW >> tl,
      th = TH >> tl,
      qc = R.u8(),
      qs = R.u8();
    const C = deq(readPlane(R, tw, th, null), qc),
      M = maskOf(C),
      s1 = deq(readPlane(R, tw, th, M, Math.round(fill[1] / qs)), qs),
      ao = deq(readPlane(R, tw, th, M, Math.round(fill[3] / qs)), qs);
    const k = (v) => new Float32Array(tw * th).fill(v);
    top = [C, s1, s1, ao, k(fill[4]), k(0), k(fill[6])];
  }
  //
  const curves = [];
  for (let l = L + 1; l < NMIP; l++) curves.push([curve(R.bytes(16)), curve(R.bytes(16))]);
  //
  let fine = null;
  if (R.o < bytes.length && L === 1) {
    fine = [];
    for (let s = 0; s < 3; s++) {
      const qc = R.u8(),
        qs = R.u8(),
        sh = [R.u8() / 100, R.u8() / 100, R.u8() / 100];
      fine.push({ qc, qs, sh });
    }
    fine.R = R;
  }
  return { ...T, A, base, ext, L, S, top, tl, curves, fill, grain, seed, fine };
}

function write(out, P, w, h, s, fill) {
  const n = w * h,
    o32 = new Uint32Array(out.buffer),
    s0 = s * 2 * n;
  o32.fill(((fill[1] << 8) | (fill[2] << 16) | (fill[3] << 24)) >>> 0, s0, s0 + n);
  o32.fill((fill[4] | (fill[6] << 16) | (255 << 24)) >>> 0, s0 + n, s0 + 2 * n);
  if (!P) return;
  const [C, a, b, c, d, e, g] = P;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let k = i,
        cv = C[i];
      if (cv < 0.5) {
        //
        k =
          x && C[i - 1] >= 0.5
            ? i - 1
            : x < w - 1 && C[i + 1] >= 0.5
              ? i + 1
              : y && C[i - w] >= 0.5
                ? i - w
                : y < h - 1 && C[i + w] >= 0.5
                  ? i + w
                  : -1;
        if (k < 0) continue;
        cv = 0;
      }
      o32[s0 + i] =
        (cv + 0.5) |
        0 |
        (((c8(a[k]) + 0.5) | 0) << 8) |
        (((c8(b[k]) + 0.5) | 0) << 16) |
        (((c8(c[k]) + 0.5) | 0) << 24);
      o32[s0 + n + i] =
        (c8(d[k]) + 0.5) | 0 | (((c8(e[k]) + 0.5) | 0) << 8) | (((c8(g[k]) + 0.5) | 0) << 16) | (255 << 24);
    }
}

//
const GRAIN = new Float32Array(4096);
for (let i = 0; i < 4096; i++) GRAIN[i] = hash(i * 7919 + 13) - 0.5;

//
//
function double(src, dst, w, h, s, grain, seed) {
  const n = w * h,
    W = w * 2,
    N = n * 4,
    a = new Uint32Array(src.buffer),
    b = new Uint32Array(dst.buffer);
  const s0 = s * 2 * n,
    s1 = s0 + n,
    d0 = s * 2 * N,
    d1 = d0 + N,
    g0 = seed * 977;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        A0 = a[s0 + i],
        B0 = a[s1 + i],
        c0 = A0 & 255;
      for (let q = 0; q < 4; q++) {
        const X = x * 2 + (q & 1),
          Y = y * 2 + (q >> 1),
          o = Y * W + X;
        const nx = q & 1 ? (x < w - 1 ? 1 : 0) : x ? -1 : 0,
          ny = q >> 1 ? (y < h - 1 ? w : 0) : y ? -w : 0;
        const A1 = a[s0 + i + nx],
          A2 = a[s0 + i + ny],
          A3 = a[s0 + i + nx + ny];
        const c1 = A1 & 255,
          c2 = A2 & 255,
          c3 = A3 & 255;
        let c = (9 * c0 + 3 * c1 + 3 * c2 + c3) / 16;
        if (c < 2) {
          b[d0 + o] = A0;
          b[d1 + o] = B0;
          continue;
        }
        const g = grain ? GRAIN[((X + g0) & 63) + ((((Y + ((X * 5) & 3)) >> 1) & 63) << 6)] * grain : 0;
        const t = c / 255;
        c *= 1 + g * (6.4 * t * (1 - t) + 0.5);
        if (!c0 && c < 40) c *= 0.5;
        //
        const d = g * 60;
        let out = c > 255 ? 255 : (c + 0.5) | 0;
        for (let sh = 8; sh < 32; sh += 8) {
          const v =
            (9 * ((A0 >>> sh) & 255) + 3 * ((A1 >>> sh) & 255) + 3 * ((A2 >>> sh) & 255) + ((A3 >>> sh) & 255)) / 16 +
            (sh < 24 ? d : d * 0.7);
          out |= (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0) << sh;
        }
        b[d0 + o] = out;
        b[d1 + o] = c0 ? B0 : c1 >= c2 && c1 >= c3 ? a[s1 + i + nx] : c2 >= c3 ? a[s1 + i + ny] : a[s1 + i + nx + ny];
      }
    }
}

//
export function fineMask(dst, s) {
  const N = TW * TH,
    a = new Uint32Array(dst.buffer),
    M = new Uint8Array(N),
    d0 = s * 2 * N;
  for (let i = 0; i < N; i++) M[i] = a[d0 + i] & 255 ? 1 : 0;
  return M;
}
//
function addFine(dst, s, M, R, { qc, qs, sh }) {
  const N = TW * TH,
    a = new Uint32Array(dst.buffer),
    d0 = s * 2 * N,
    k1 = qs * sh[0],
    k2 = qs * sh[1],
    k3 = qs * sh[2],
    b = R.b;
  let o = R.o;
  for (let i = 0; i < N; i++) {
    if (!M[i]) continue;
    const v = a[d0 + i],
      c = unzz(b[o++]) * qc,
      d = unzz(b[o++]);
    a[d0 + i] =
      (c8((v & 255) + c) + 0.5) |
      0 |
      (((c8(((v >>> 8) & 255) + d * k1) + 0.5) | 0) << 8) |
      (((c8(((v >>> 16) & 255) + d * k2) + 0.5) | 0) << 16) |
      (((c8((v >>> 24) + d * k3) + 0.5) | 0) << 24);
  }
  R.o = o;
}

//
function repeat(src, dst, w, h, s) {
  const n = w * h,
    W = w * 2,
    N = n * 4,
    a = new Uint32Array(src.buffer),
    b = new Uint32Array(dst.buffer);
  for (let c = 0; c < 2; c++)
    for (let y = 0; y < h; y++) {
      let i = (s * 2 + c) * n + y * w,
        o = (s * 2 + c) * N + y * 2 * W;
      for (let x = 0; x < w; x++, i++, o += 2) {
        const v = a[i];
        b[o] = b[o + 1] = b[o + W] = b[o + W + 1] = v;
      }
    }
}

//
export function decodeCrown(bytes) {
  const K = readCrown(bytes),
    mips = [];
  for (let l = 0; l < NMIP; l++) mips.push(new Uint8Array((TW >> l) * (TH >> l) * 8 * NS));
  const chain = (P, L, s, ci, grain, smooth) => {
    let cur = P,
      w = TW >> L,
      h = TH >> L;
    write(mips[L], cur, w, h, s, K.fill);
    let top = L;
    if (smooth && L > 0) {
      const F = s < 3 && K.fine ? K.fine[s] : null;
      double(mips[L], mips[L - 1], w, h, s, F ? 0 : grain, K.seed + s * 17);
      top = L - 1;
      if (F) addFine(mips[0], s, fineMask(mips[0], s), K.fine.R, F);
    }
    for (let l = top; l > 0; l--) repeat(mips[l], mips[l - 1], TW >> l, TH >> l, s);
    for (let l = L + 1; l < NMIP; l++) {
      cur = halve(cur, w, h);
      w >>= 1;
      h >>= 1;
      const cv = ci >= 0 ? K.curves[l - K.L - 1]?.[ci] : null;
      if (cv) {
        const C = new Float32Array(w * h),
          S = cur[0];
        for (let i = 0; i < C.length; i++) if (S[i] > 0) C[i] = cv[Math.min(255, (S[i] + 0.5) | 0)];
        write(mips[l], [C, ...cur.slice(1)], w, h, s, K.fill);
      } else write(mips[l], cur, w, h, s, K.fill);
    }
  };
  for (let s = 0; s < 4; s++) chain(K.S[s], K.L, s, s === 3 ? 1 : 0, s === 3 ? 0 : K.grain, s < 3 || K.L > 1);
  if (K.top) chain(K.top, K.tl, 4, -1, 0, true);
  else for (let l = 0; l < NMIP; l++) write(mips[l], null, TW >> l, TH >> l, 4, K.fill);
  return { buf: K.buf, n: K.n, nFar: K.nFar, nTop: K.nTop, A: K.A, base: K.base, mips, ext: K.ext };
}

//
export function crownKey(m) {
  const s = JSON.stringify([m.id, m.asc, m.gen || 0]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return m.id + ':' + (h >>> 0).toString(36);
}

//
export function ascUnpack(j) {
  if (!j.asc) return null;
  try {
    return decodeCrown(j.asc);
  } catch (e) {
    console.warn('ascent forest: stored crown', e);
    return null;
  }
}

//
//
let HELD = null;
export const holdCrowns = (D) => {
  HELD = D || null;
};
export const storedCrown = (m, sunEl) =>
  HELD && m && Math.abs(HELD.meta.sunEl - sunEl) < 0.03 ? HELD[crownKey(m)] || null : null;
export function ascHeldCrown(m, sunEl) {
  const b = storedCrown(m, sunEl);
  if (!b) return null;
  try {
    return decodeCrown(b);
  } catch (e) {
    console.warn('ascent forest: stored crown', e);
    return null;
  }
}
