const N = 512,
  MASK = N - 1;
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function field(R, cx, cy) {
  const g = new Float32Array(cx * cy);
  for (let i = 0; i < g.length; i++) g[i] = R();
  const o = new Float32Array(N * N),
    xi = new Int32Array(N),
    xj = new Int32Array(N),
    xw = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    const f = (x / N) * cx,
      i = f | 0,
      t = f - i;
    xi[x] = i;
    xj[x] = (i + 1) % cx;
    xw[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < N; y++) {
    const f = (y / N) * cy,
      j = f | 0,
      t = f - j,
      w = t * t * (3 - 2 * t),
      a = j * cx,
      b = ((j + 1) % cy) * cx;
    for (let x = 0; x < N; x++) {
      const p = g[a + xi[x]] + (g[a + xj[x]] - g[a + xi[x]]) * xw[x],
        q = g[b + xi[x]] + (g[b + xj[x]] - g[b + xi[x]]) * xw[x];
      o[y * N + x] = p + (q - p) * w;
    }
  }
  return o;
}
const at = (A, x, y) => A[((y & MASK) << 9) | (x & MASK)];
const atf = (A, x, y) => {
  const j = Math.floor(y),
    f = y - j,
    p = at(A, x, j);
  return p + (at(A, x, j + 1) - p) * f;
};
function put(A, x, y, v) {
  const i = ((y & MASK) << 9) | (x & MASK);
  if (v > A[i]) A[i] = v;
}
function stamp(A, cx, cy, r, v) {
  const R = Math.ceil(r + 1),
    x0 = Math.floor(cx),
    y0 = Math.floor(cy);
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      const d = Math.hypot(x0 + i - cx, y0 + j - cy),
        k = cl((r - d) / 1.5 + 0.5) * v;
      if (k > 0) put(A, x0 + i, y0 + j, k);
    }
}

function crack(A, R, x, y, ang, len, w, v, fork) {
  let a = ang;
  for (let s = 0; s < len; s += 1) {
    const t = s / len,
      prof = Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.02));
    a += (R() - 0.5) * 0.16 + (ang - a) * 0.15;
    x += Math.cos(a);
    y += Math.sin(a);
    stamp(A, x, y, Math.max(0.4, w * prof), v * Math.min(1, prof * 2.5));
    if (fork && t > 0.25 && t < 0.7 && R() < 0.012)
      crack(
        A,
        R,
        x,
        y,
        a + (R() < 0.5 ? -1 : 1) * (0.25 + 0.3 * R()),
        len * (0.2 + 0.3 * R()),
        w * 0.6,
        v * 0.8,
        false,
      );
  }
}
function pack(ch) {
  const o = new Uint8Array(N * N * 4);
  for (let c = 0; c < 4; c++) {
    const A = ch[c];
    for (let i = 0; i < N * N; i++) o[i * 4 + c] = Math.round(cl(A[i]) * 255);
  }
  return o;
}
function slopes(H, k) {
  const X = new Float32Array(N * N),
    Y = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      X[y * N + x] = 0.5 - k * (at(H, x + 1, y) - at(H, x - 1, y));
      Y[y * N + x] = 0.5 - k * (at(H, x, y + 1) - at(H, x, y - 1));
    }
  return [X, Y];
}
function norm(A) {
  let m = 0,
    q = 0;
  for (const v of A) {
    m += v;
    q += v * v;
  }
  m /= A.length;
  const sd = Math.sqrt(Math.max(1e-9, q / A.length - m * m));
  for (let i = 0; i < A.length; i++) A[i] = cl(0.5 + ((A[i] - m) / sd) * 0.19);
  return A;
}

export function hornTex() {
  const R = rng(7717),
    M = N * N;
  const f1 = field(R, 3, 10),
    f2 = field(R, 5, 28),
    f3 = field(R, 12, 110),
    warp = field(R, 4, 5),
    zone = field(R, 3, 3);
  const H = new Float32Array(M),
    tone = new Float32Array(M);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        yy = y + (warp[i] - 0.5) * 40;
      const fb = atf(f2, x, yy),
        fib = 0.45 * atf(f1, x, yy) + 0.35 * fb * fb * 1.4 + 0.2 * atf(f3, x, yy);
      H[i] = fib;
      tone[i] = fib;
    }
  for (let k = 0; k < 90; k++) {
    const cx = (R() * N) | 0,
      cy = (R() * N) | 0;
    if (at(zone, cx, cy) < 0.42 + 0.2 * R()) continue;
    const L = 14 + 60 * R() * R(),
      W = 3 + L * (0.12 + 0.15 * R()),
      lift = 0.06 + 0.12 * R(),
      tn = (R() - 0.4) * 0.22,
      ph = R() * 6;
    for (let j = -Math.ceil(W); j <= W; j++)
      for (let i = 0; i < L; i++) {
        const t = i / L,
          hw = W * (0.35 + 0.65 * Math.sqrt(t)) * (0.8 + 0.2 * Math.sin(i * 0.3 + ph));
        if (Math.abs(j) > hw) continue;
        const end = L * (0.85 + 0.15 * Math.sin(j * 0.7 + ph));
        if (i > end) continue;
        const q = (((cy + j) & MASK) << 9) | ((cx + i) & MASK),
          e = ss(0, Math.max(3, hw * 0.7), hw - Math.abs(j));
        const fe = e * ss(end, end - 4, i);
        H[q] += lift * t * t * fe;
        tone[q] += tn * t * fe;
      }
  }
  norm(H);
  norm(tone);
  const [sx, sy] = slopes(H, 6);
  const split = new Float32Array(M),
    scr = new Float32Array(M),
    chip = new Float32Array(M),
    D = new Float32Array(M);
  for (let k = 0; k < 16; k++)
    crack(split, R, R() * N, R() * N, (R() - 0.5) * 0.3, 60 + 200 * R(), 1.5 + 3.5 * R() * R(), 0.6 + 0.4 * R(), true);
  for (let k = 0; k < 40; k++)
    crack(split, R, R() * N, R() * N, (R() - 0.5) * 0.5, 15 + 40 * R(), 0.8 + R(), 0.5, false);
  for (let k = 0; k < 22; k++) {
    const cx = R() * N,
      cy = R() * N,
      ang = (R() - 0.5) * 1.3,
      n = 2 + ((R() * 6) | 0),
      sp = 5 + 9 * R(),
      L = 30 + 90 * R();
    for (let s = 0; s < n; s++) {
      const o = (s - n / 2) * sp * (0.7 + 0.6 * R()),
        l = L * (0.5 + 0.7 * R()),
        a = ang + (R() - 0.5) * 0.12,
        st = (R() - 0.5) * 30;
      crack(scr, R, cx - Math.sin(ang) * o + st, cy + Math.cos(ang) * o, a, l, 0.8 + 1.6 * R(), 0.4 + 0.6 * R(), false);
    }
  }
  const rag = field(R, 40, 40);
  for (let c = 0; c < 12; c++) {
    const gx = R() * N,
      gy = R() * N,
      n = 2 + ((R() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const cx = (gx + (R() - 0.5) * 120) | 0,
        cy = (gy + (R() - 0.5) * 90) | 0,
        r = k === 0 ? 9 + 10 * R() : 3 + 8 * R() * R(),
        el = 1.6 + 1.6 * R(),
        v = 0.55 + 0.45 * R();
      const sides = 6 + ((R() * 4) | 0),
        rot = R() * 6,
        rad = Array.from({ length: sides }, () => 0.5 + 0.8 * R());
      for (let j = -Math.ceil(r * 1.9); j <= r * 1.9; j++)
        for (let i = -Math.ceil(r * el * 1.9); i <= r * el * 1.9; i++) {
          const px = i / el,
            a = ((Math.atan2(j, px) + rot + 7) / 6.2832) * sides,
            s0 = Math.floor(a),
            f = a - s0;
          const rr =
            r * (rad[s0 % sides] * (1 - f) + rad[(s0 + 1) % sides] * f) * (0.65 + 0.7 * at(rag, cx + i, cy + j));
          const d = Math.hypot(px, j) / rr;
          if (d > 1.1) continue;
          const q = (((cy + j) & MASK) << 9) | ((cx + i) & MASK),
            m = ss(1.05, 0.9, d);
          chip[q] = Math.max(chip[q], m * v * (0.45 + 0.55 * ss(-1, 1, px / r)) * (0.6 + 0.6 * at(f3, cx + i, cy + j)));
          D[q] = Math.min(D[q], -m * (0.5 + 0.5 * (1 - d)) * v * (0.7 + 0.3 * Math.sin(d * 9)));
        }
    }
  }
  const b1 = field(R, 3, 4),
    b2 = field(R, 7, 9),
    b3 = field(R, 16, 20),
    broad = new Float32Array(M);
  for (let i = 0; i < M; i++) broad[i] = b1[i] * 0.55 + b2[i] * 0.3 + b3[i] * 0.15;
  norm(broad);
  const c1 = field(R, 6, 6),
    c2 = field(R, 18, 18),
    c3 = field(R, 64, 64),
    g1 = field(R, 2, 6),
    g2 = field(R, 8, 16);
  const crust = new Float32Array(M),
    grime = new Float32Array(M),
    crk = new Float32Array(M);
  for (let k = 0; k < 70; k++) crack(crk, R, R() * N, R() * N, R() * 6.28, 20 + 50 * R(), 1 + R(), 1, true);
  for (let i = 0; i < M; i++) {
    crust[i] = c1[i] * 0.5 + c2[i] * 0.32 + c3[i] * 0.18 - 0.12 * crk[i];
    grime[i] = g1[i] * 0.6 + g2[i] * 0.4;
    D[i] += -split[i] * 1.2 - scr[i] * 0.35 + (c2[i] - 0.5) * 0.5 + (c3[i] - 0.5) * 0.4 - crk[i] * 0.3;
  }
  norm(crust);
  norm(grime);
  const [dx, dy] = slopes(D, 2.2);
  return [pack([sx, sy, H, tone]), pack([split, scr, chip, broad]), pack([dx, dy, crust, grime])];
}
