function makeRng(seed) {
  let a = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blur(src, n, r) {
  if (r < 1) return src.slice();
  const M = n - 1,
    t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    inv = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    const q = j * n;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[q + (i & M)];
    for (let i = 0; i < n; i++) {
      t[q + i] = s * inv;
      s += src[q + ((i + r + 1) & M)] - src[q + ((i - r) & M)];
    }
  }
  const acc = new Float32Array(n);
  for (let j = -r; j <= r; j++) {
    const q = (j & M) * n;
    for (let i = 0; i < n; i++) acc[i] += t[q + i];
  }
  for (let j = 0; j < n; j++) {
    const q = j * n,
      a = ((j + r + 1) & M) * n,
      b = ((j - r) & M) * n;
    for (let i = 0; i < n; i++) {
      o[q + i] = acc[i] * inv;
      acc[i] += t[a + i] - t[b + i];
    }
  }
  return o;
}
const smooth = (a, n, r) => blur(blur(blur(a, n, r), n, r), n, r);
function diffuse(a, n, k) {
  const M = n - 1,
    o = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const q = j * n,
      u = ((j + 1) & M) * n,
      d = ((j - 1) & M) * n;
    for (let i = 0; i < n; i++)
      o[q + i] = a[q + i] + k * (a[q + ((i + 1) & M)] + a[q + ((i - 1) & M)] + a[u + i] + a[d + i] - 4 * a[q + i]);
  }
  return o;
}

function lift(L, m, f) {
  const n = m * f,
    M = m - 1,
    I = new Int32Array(n * 3),
    W = new Float32Array(n * 3),
    T = new Float32Array(n * m),
    A = new Float32Array(n * n);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / f - 0.5,
      c = Math.round(x),
      t = x - c + 0.5;
    for (let q = 0; q < 3; q++) I[i * 3 + q] = (c + q - 1) & M;
    W[i * 3] = 0.5 * (1 - t) * (1 - t);
    W[i * 3 + 1] = 0.5 + t * (1 - t);
    W[i * 3 + 2] = 0.5 * t * t;
  }
  for (let j = 0; j < m; j++)
    for (let i = 0, b = j * m; i < n; i++)
      T[j * n + i] =
        L[b + I[i * 3]] * W[i * 3] + L[b + I[i * 3 + 1]] * W[i * 3 + 1] + L[b + I[i * 3 + 2]] * W[i * 3 + 2];
  for (let j = 0; j < n; j++) {
    const a = I[j * 3] * n,
      b = I[j * 3 + 1] * n,
      c = I[j * 3 + 2] * n,
      u = W[j * 3],
      v = W[j * 3 + 1],
      w = W[j * 3 + 2];
    for (let i = 0; i < n; i++) A[j * n + i] = T[a + i] * u + T[b + i] * v + T[c + i] * w;
  }
  return A;
}
function broad(a, n, f, r) {
  const m = n / f,
    o = new Float32Array(m * m);
  for (let j = 0; j < n; j++) {
    const q = ((j / f) | 0) * m;
    for (let i = 0; i < n; i++) o[q + ((i / f) | 0)] += a[j * n + i] / (f * f);
  }
  return lift(smooth(o, m, r), m, f);
}
function center(a) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m += a[i];
  m /= a.length;
  for (let i = 0; i < a.length; i++) a[i] -= m;
  return a;
}
function rms(a) {
  let m = 0,
    s = 0;
  for (let i = 0; i < a.length; i++) {
    m += a[i];
    s += a[i] * a[i];
  }
  m /= a.length;
  return Math.sqrt(Math.max(0, s / a.length - m * m));
}
function scaled(a, r) {
  center(a);
  const k = r / (rms(a) || 1);
  for (let i = 0; i < a.length; i++) a[i] *= k;
  return a;
}
const heavy = (rng, lo, hi, al) => lo * Math.pow(1 - rng() * (1 - Math.pow(lo / hi, al)), -1 / al);

function deposit(rng, n, count, amp, stick) {
  const M = n - 1,
    H = new Float32Array(n * n);
  for (let c = 0; c < count; c++) {
    const i = (rng() * n) | 0,
      j = (rng() * n) | 0,
      k = j * n + i;
    const h = H[k];
    let nb = H[j * n + ((i + 1) & M)],
      o = H[j * n + ((i - 1) & M)];
    if (o > nb) nb = o;
    o = H[((j + 1) & M) * n + i];
    if (o > nb) nb = o;
    o = H[((j - 1) & M) * n + i];
    if (o > nb) nb = o;
    const v = amp * (0.3 + 1.4 * rng());
    H[k] = nb > h ? h + (nb - h) * stick + v : h + v;
  }
  return H;
}

function dome(H, n, x, y, rx, ry, ang, h, mode = NaN) {
  const M = n - 1,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    R = Math.ceil(Math.max(rx, ry));
  const ix = Math.round(x),
    iy = Math.round(y);
  for (let j = -R; j <= R; j++) {
    const dy = iy + j - y,
      q = ((iy + j) & M) * n;
    for (let i = -R; i <= R; i++) {
      const dx = ix + i - x,
        u = (dx * ca + dy * sa) / rx,
        v = (dy * ca - dx * sa) / ry,
        e = u * u + v * v;
      if (e >= 1) continue;
      const t = 1 - e,
        k = q + ((ix + i) & M);
      if (mode !== mode) H[k] += h * t * t;
      else {
        const val = h * Math.sqrt(t) + mode;
        if (val > H[k]) H[k] = val;
      }
    }
  }
}

function patchNoise(rng, n, cx, cy, amp, out, wx, wy) {
  const V = Float32Array.from({ length: cx * cy }, () => (rng() * 2 - 1) * amp),
    NV = cx * cy,
    ox = rng() * cx + 4 * cx,
    oy = rng() * cy + 4 * cy;
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      let fx = ((wx ? i + wx[k] : i) / n) * cx + ox,
        fy = ((wy ? j + wy[k] : j) / n) * cy + oy;
      const x = fx | 0,
        y = fy | 0;
      fx -= x;
      fy -= y;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const a = x % cx,
        b = a + 1 === cx ? 0 : a + 1,
        c = (y % cy) * cx,
        d = c + cx === NV ? 0 : c + cx;
      out[k] += (V[c + a] * (1 - fx) + V[c + b] * fx) * (1 - fy) + (V[d + a] * (1 - fx) + V[d + b] * fx) * fy;
    }
  return out;
}
const sstep = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

function patches(rng, m, cells, lo, hi, sx = 1) {
  const wx = patchNoise(rng, m, 6, 6, m * 0.07, new Float32Array(m * m)),
    wy = patchNoise(rng, m, 6, 6, m * 0.07, new Float32Array(m * m));
  const P = new Float32Array(m * m);
  patchNoise(rng, m, cells, cells * sx, 1, P, wx, wy);
  patchNoise(rng, m, cells * 2 + 1, cells * sx * 2 + 1, 0.5, P, wx, wy);
  patchNoise(rng, m, cells * 5, cells * sx * 5, 0.25, P);
  scaled(P, 1);
  for (let k = 0; k < P.length; k++) P[k] = sstep(lo, hi, P[k]);
  return P;
}

function settled(rng) {
  const n = 512,
    meters = 2,
    m = 128;
  const Pm = patches(rng, m, 5, -0.9, 0.8),
    P = lift(Pm, m, 4);
  const L = new Float32Array(m * m);
  for (let c = 0; c < 600; c++) {
    const r = heavy(rng, 4, 12, 1.6),
      x = rng() * m,
      y = rng() * m;
    dome(
      L,
      m,
      x,
      y,
      r * (1 + rng() * 1.5),
      r,
      rng() * 3.14,
      (rng() < 0.65 ? 1 : -0.8) * (0.3 + r * 0.06) * (0.4 + rng()),
    );
  }
  for (let k = 0; k < m * m; k++) L[k] *= 0.7 + 0.4 * Pm[k];
  const Ps = smooth(Pm, m, 5);
  for (let k = 0; k < m * m; k++) L[k] -= 0.5 * (Ps[k] - 0.45);
  const A = scaled(lift(smooth(L, m, 2), m, 4), 0.0042);
  for (let i = 0; i < A.length; i++) A[i] = 0.01 * Math.tanh(A[i] / 0.01);
  const B = scaled(lift(blur(blur(deposit(rng, 256, 20000, 1, 0.8), 256, 2), 256, 3), 256, 2), 0.0017);
  const C = deposit(rng, n, 100000, 1, 0.7);
  const clusters = [];
  while (clusters.length < 220) {
    const x = rng() * n,
      y = rng() * n;
    if (rng() < P[(y | 0) * n + (x | 0)]) clusters.push([x, y, 6 + 30 * rng() * rng()]);
  }
  const D = new Float32Array(n * n);
  for (let c = 0; c < 10000; c++) {
    let x = rng() * n,
      y = rng() * n;
    if (c & 1) {
      const q = clusters[(c >> 1) % 220];
      x = q[0] + (rng() + rng() - 1) * q[2] * 1.5;
      y = q[1] + (rng() + rng() - 1) * q[2] * 1.5;
    }
    const w = P[(Math.round(y) & (n - 1)) * n + (Math.round(x) & (n - 1))];
    if (rng() > w * w) continue;
    const r = heavy(rng, 0.8, 4, 1.8);
    dome(D, n, x, y, r * (1 + rng() * 0.8), r, rng() * 3.14, (0.4 + r * 0.3) * w, 0);
  }
  const E = scaled(diffuse(C, n, 0.2), 0.00032);
  for (let i = 0; i < n * n; i++) {
    const w = P[i] < 0 ? 0 : P[i];
    A[i] += B[i] * (0.18 + 0.82 * w) + E[i] * (0.3 + 0.7 * w) + D[i] * 0.0009;
  }
  return { name: 'settled', n, meters, height: center(A) };
}

function ripple(rng) {
  const n = 512,
    meters = 2,
    m = 256,
    N = m * m,
    Z = () => new Float32Array(128 * 128),
    L = (A) => lift(A, 128, 2);
  const w1 = L(
    patchNoise(
      rng,
      128,
      10,
      10,
      0.25,
      scaled(patchNoise(rng, 128, 6, 4, 0.5, patchNoise(rng, 128, 3, 2, 1, Z())), 0.35),
    ),
  );
  const w2 = L(scaled(patchNoise(rng, 128, 7, 5, 0.6, patchNoise(rng, 128, 4, 3, 1, Z())), 0.4));
  const mixF = L(scaled(patchNoise(rng, 128, 6, 8, 0.6, patchNoise(rng, 128, 3, 4, 1, Z())), 1));
  const seg = L(scaled(patchNoise(rng, 128, 14, 8, 1, Z()), 1));
  const amp = L(patches(rng, 128, 4, -1.3, 0.9));
  const K1 = 11,
    K2 = 14,
    TAU = 6.2831853,
    H = new Float32Array(N);
  const lut = new Float32Array(1024),
    sn = new Float32Array(1024),
    cs = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const t = i / 1024,
      p = 0.72,
      q = t < p ? t / p : (1 - t) / (1 - p);
    lut[i] = q * q * 0.6 + q * 0.4 - 0.4;
    cs[i] = Math.cos(TAU * t);
    sn[i] = Math.sin(TAU * t);
  }
  for (let j = 0, k = 0; j < m; j++)
    for (let i = 0; i < m; i++, k++) {
      const A = amp[k] * (0.45 + 0.55 * sstep(-1.2, 0.8, seg[k]));
      if (A < 0.02) {
        H[k] = 0;
        continue;
      }
      const u = i / m,
        a = (((K1 * u + w1[k] + 64) * 1024) | 0) & 1023,
        b = (((K2 * u + j / m + w2[k] + 64) * 1024) | 0) & 1023,
        s = sstep(-0.5, 0.5, mixF[k]);
      const re = (1 - s) * cs[a] + s * cs[b],
        im = (1 - s) * sn[a] + s * sn[b];
      const q = lut[(((Math.atan2(im, re) / TAU) * 1024 + 1024) | 0) & 1023];
      H[k] = q * Math.min(1, (re * re + im * im) * 1.2) * A;
    }
  const S = scaled(lift(blur(H, m, 1), m, 2), 0.0012);
  return { name: 'ripple', n, meters, height: S };
}

function grain(rng) {
  const n = 256,
    meters = 0.25,
    ts = meters / n,
    M = n - 1;
  const bedv = scaled(blur(deposit(rng, n, 70000, 1, 0.8), n, 1), 0.0003);
  const H = bedv.slice();
  const patch = scaled(smooth(deposit(rng, n, 3000, 1, 0.5), n, 12), 1);
  for (let c = 0; c < 7000; c++) {
    const x = rng() * n,
      y = rng() * n,
      q = ((y | 0) & M) * n + ((x | 0) & M);
    if (rng() > 0.7 + 0.4 * patch[q]) continue;
    const d = Math.min(0.009, 0.0012 - 0.0016 * Math.log(1 - rng() * 0.999)) / ts;
    const base = 0.7 * bedv[q] + 0.3 * H[q];
    const parts = d < 2 ? 1 : Math.ceil(d * 1.6),
      ang = rng() * 6.28,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    const lft = d * ts * (0.1 + 0.18 * rng()) * Math.max(0.4, 1 + 0.35 * patch[q]);
    for (let p = 0; p < parts; p++) {
      const u = parts === 1 ? 0 : (rng() - 0.5) * d,
        v = parts === 1 ? 0 : (rng() - 0.5) * d * 0.65;
      const r = Math.max(0.8, parts === 1 ? d * 0.7 : d * (0.16 + 0.22 * rng()));
      dome(
        H,
        n,
        x + u * ca - v * sa,
        y + u * sa + v * ca,
        r * 1.3,
        r,
        rng() * 3.14,
        lft * (0.6 + 0.6 * rng()),
        base - lft * 0.4,
      );
    }
  }
  for (let c = 0; c < 5000; c++) {
    let x = rng() * n,
      y = rng() * n;
    const a = rng() * 6.28,
      L = 1 + ((rng() * 4) | 0),
      ca = Math.cos(a),
      sa = Math.sin(a),
      h = 0.00008 + 0.0002 * rng();
    for (let s = 0; s < L; s++, x += ca, y += sa) H[(Math.round(y) & M) * n + (Math.round(x) & M)] += h;
  }
  const G = diffuse(H, n, 0.08),
    Hs = smooth(G, n, 20);
  for (let i = 0; i < G.length; i++) G[i] -= Hs[i] * 0.7;
  return { name: 'grain', n, meters, height: center(G) };
}

function crumbShape(rng, R) {
  const a = R,
    b = R * (0.6 + 0.4 * rng()),
    c = R * (0.4 + 0.35 * rng());
  const ang = rng() * 6.28,
    ca = Math.cos(ang),
    sa = Math.sin(ang);
  const planes = [],
    np = 3 + ((rng() * 4) | 0);
  for (let p = 0; p < np; p++) {
    const t = rng() * 6.28,
      up = -0.3 + 1.6 * rng(),
      l = Math.hypot(1, up);
    planes.push([Math.cos(t) / l, up / l, Math.sin(t) / l, 0.62 + 0.3 * rng()]);
  }
  const S = Math.ceil(R * 1.05) + 1,
    w = 2 * S + 1,
    top = new Float32Array(w * w),
    bot = new Float32Array(w * w),
    on = new Uint8Array(w * w);
  const ph = rng() * 100,
    tilt = (rng() - 0.5) * 0.5;
  const nb = R > 6 ? 7 : 0,
    bu = [],
    bv = [],
    bi = [],
    bh = [];
  for (let p = 0; p < nb; p++) {
    const r = 0.2 + 0.35 * rng();
    bu.push(rng() * 1.6 - 0.8);
    bv.push(rng() * 1.6 - 0.8);
    bi.push(1 / (r * r));
    bh.push(c * (rng() < 0.75 ? 0.35 : -0.15) * (0.4 + 0.6 * rng()));
  }
  for (let j = -S; j <= S; j++)
    for (let i = -S; i <= S; i++) {
      const u = (i * ca + j * sa) / a,
        v = (j * ca - i * sa) / b;
      let e2 = u * u + v * v;
      if (e2 >= 1.09) continue;
      e2 += 0.08 * Math.sin(u * 5 + v * 3 + ph) * Math.sin(v * 4 - u * 2 + ph * 1.7);
      if (e2 >= 1) continue;
      let hi = Math.sqrt(1 - e2),
        lo = -0.8 * hi,
        ok = 1;
      for (let p = 0; p < np; p++) {
        const pl = planes[p],
          py = pl[1],
          f = pl[3] - pl[0] * u - pl[2] * v;
        if (Math.abs(py) < 0.15) {
          if (f < 0) {
            ok = 0;
            break;
          }
        } else if (py > 0) {
          if (f / py < hi) hi = f / py;
        } else if (f / py > lo) lo = f / py;
      }
      if (!ok || hi <= lo + 0.05) continue;
      const k = (j + S) * w + i + S,
        o = tilt * u * c;
      let pit = 0;
      for (let p = 0; p < nb; p++) {
        const du = u - bu[p],
          dv = v - bv[p],
          e = 1 - (du * du + dv * dv) * bi[p];
        if (e > 0) pit += bh[p] * e * e;
      }
      pit *= Math.min(1, (hi - lo) * 3);
      top[k] = hi * c + o + pit;
      bot[k] = lo * c + o;
      on[k] = 1;
    }
  return { S, w, top, bot, on, c };
}

function rubble(rng) {
  const n = 512,
    meters = 0.5,
    ts = meters / n,
    M = n - 1;
  const H = scaled(lift(smooth(deposit(rng, 64, 8000, 1, 0.5), 64, 2), 64, 8), 0.0025);
  const fines = scaled(diffuse(deposit(rng, n, 90000, 1, 0.6), n, 0.2), 0.00035);
  for (let i = 0; i < H.length; i++) H[i] += fines[i];
  const bed0 = H.slice();
  const parents = Array.from({ length: 40 }, () => [rng() * n, rng() * n, 30 + 80 * rng()]);
  const sizes = [];
  for (let c = 0; c < 7000; c++) sizes.push(heavy(rng, 0.0014, 0.03, 1.75));
  const order = sizes.map((s) => [s, s * (0.3 + 1.6 * rng())]).sort((p, q) => q[1] - p[1]);
  const cache = new Map();
  const shape = (R) => {
    if (R > 11) return crumbShape(rng, R);
    const b = Math.round(Math.log(R) / 0.12) * 8 + ((rng() * 8) | 0);
    let e = cache.get(b);
    if (!e) cache.set(b, (e = crumbShape(rng, Math.exp((b >> 3) * 0.12))));
    return e;
  };
  for (const [sm] of order) {
    const R = sm / ts;
    let x = rng() * n,
      y = rng() * n;
    if (rng() < 0.5) {
      const q = parents[(rng() * parents.length) | 0];
      x = q[0] + (rng() + rng() + rng() - 1.5) * q[2];
      y = q[1] + (rng() + rng() + rng() - 1.5) * q[2];
    }
    x = Math.round(x);
    y = Math.round(y);
    if (R > 6)
      for (let it = 0; it < 3; it++) {
        const x2 = x + Math.round((rng() - 0.5) * 5 * R),
          y2 = y + Math.round((rng() - 0.5) * 5 * R);
        if (H[(y2 & M) * n + (x2 & M)] < H[(y & M) * n + (x & M)]) {
          x = x2;
          y = y2;
        }
      }
    const sh = shape(R);
    const { S, w, top, bot, on, c } = sh;
    const reach = Math.max(1, Math.round(R * 0.8));
    for (let it = 0; it < (R > 8 ? 2 : 5); it++) {
      let best = H[(y & M) * n + (x & M)],
        bx = 0,
        by = 0;
      for (let d = 0; d < 4; d++) {
        const dx = d === 0 ? reach : d === 1 ? -reach : 0,
          dy = d === 2 ? reach : d === 3 ? -reach : 0;
        const h = H[((y + dy) & M) * n + ((x + dx) & M)];
        if (h < best - reach * 0.6) {
          best = h;
          bx = dx;
          by = dy;
        }
      }
      if (!bx && !by) break;
      x += bx;
      y += by;
    }
    const stride = R > 10 ? 2 : 1;
    let rest = -1e9,
      sum = 0,
      cnt = 0;
    for (let j = -S; j <= S; j += stride)
      for (let i = -S, row = ((y + j) & M) * n; i <= S; i += stride) {
        const k = (j + S) * w + i + S;
        if (!on[k]) continue;
        const r = H[row + ((x + i) & M)] / ts - bot[k];
        if (r > rest) rest = r;
        sum += r;
        cnt++;
      }
    if (!cnt) continue;
    const mean = sum / cnt;
    const k0 = (y & M) * n + (x & M),
      pile = (H[k0] - bed0[k0]) / ts;
    const off = mean + (rest - mean) * 0.3 - c * (0.2 + 0.4 * rng()) - Math.max(0, pile - c - 6) * 0.6;
    for (let j = -S; j <= S; j++)
      for (let i = -S; i <= S; i++) {
        const k = (j + S) * w + i + S;
        if (!on[k]) continue;
        const q = ((y + j) & M) * n + ((x + i) & M),
          t = (top[k] + off) * ts + (R > 4.8 ? fines[q] : 0);
        if (t > H[q]) H[q] = t;
      }
    if (R > 10) {
      const P = Math.ceil(R * 1.8);
      for (let j = -P; j <= P; j++) {
        const e = Math.ceil(Math.sqrt(P * P - j * j)),
          row = ((y + j) & M) * n;
        for (let i = -e; i <= e; i++) {
          const d = Math.sqrt(i * i + j * j) / P;
          if (d >= 1 || d < 0.3) continue;
          H[row + ((x + i) & M)] += c * ts * 0.18 * (1 - d) * (0.5 + rng());
        }
      }
    }
  }
  const lo = broad(H, n, 8, 6);
  for (let i = 0; i < H.length; i++) H[i] -= lo[i] * 0.5;
  const O = center(diffuse(H, n, 0.15));
  return { name: 'rubble', n, meters, height: O };
}

export function buildTiles(seed = 1) {
  const s = Number(seed) || 1;
  const out = [
    settled(makeRng(s * 31 + 1)),
    grain(makeRng(s * 31 + 2)),
    rubble(makeRng(s * 31 + 3)),
    ripple(makeRng(s * 31 + 4)),
  ];
  for (const t of out) Object.defineProperty(out, t.name, { value: t, enumerable: false });
  return out;
}
