export const STRENGTHS = { standard: 1, strong: 1.2, mild: 0.85 };
const BASE = 1.18;
export const KNOBS = {
  strength: 1,
  strong: 0,
  mild: 0,
  slim: 1,
  wide: 1,
  flat: 1,
  elbow: 1,
  wrist: 1,
  sock: 1,
  top: 0,
  tone: 1,
  form: 1,
  hind: 1,
};

export const ROWS = [
  [36, 118, 154, 37, 16, 0, 0, 0, 0, 0, 0],
  [50, 113, 144, 37, 15, 0.276, 0.276, 0.008, 0.046, 0, 0],
  [60, 107, 140, 37, 14, 0.644, 0.552, 0.016, 0.092, 0, 0.2],
  [70, 103, 137, 36.5, 14.5, 1.012, 0.828, 0.024, 0.138, 0, 0],
  [79, 102, 137, 36.5, 14.5, 1.288, 1.104, 0.028, 0.175, 0, -0.9],
  [90, 102, 135, 37, 14, 1.44, 1.2, 0.032, 0.192, 0, 0.1],
  [100, 100, 133, 37.5, 14, 1.76, 1.36, 0.036, 0.224, 0, 0.3],
  [115, 96.5, 131, 38, 14.3, 2.24, 1.6, 0.04, 0.256, 0, 0],
  [130, 92, 130, 39, 15, 3.312, 1.932, 0.04, 0.304, 0, 0],
  [145, 85, 130, 39.5, 15.8, 4.416, 2.024, 0.04, 0.304, 0.5, 0],
  [160, 79, 130, 41, 17, 5.336, 2.208, 0.04, 0.304, 1.4, 0],
  [172, 74.5, 130, 41.8, 17.5, 5.888, 2.484, 0.04, 0.294, 1.8, 0],
  [184, 71, 131, 43, 18, 6.2, 3.7, 0.04, 0.3, 0.4, 0],
  [196, 68, 134, 44.5, 18.8, 5.2, 4.2, 0.036, 0.25, -2.4, 0],
  [208, 65.5, 141, 47, 19.5, 3.6, 2.8, 0.028, 0.18, -1, 0],
  [222, 64, 156, 49, 22, 1.8, 1.6, 0.016, 0.1, 0, 0],
  [236, 64, 167, 54, 20, 0.6, 0.5, 0.004, 0.03, 0, 0],
  [248, 64, 172, 58, 18, 0, 0, 0, 0, 0, 0],
].map((r) => r.map((v, i) => (i === 7 || i === 8 ? v : v / 1000)));

export const HROWS = [
  [36, -191, -150, 37.5, 17, 0, 0, 0, 0, 0, 0],
  [48, -194, -160, 37.5, 15, 0.4, 0.4, 0.015, 0.08, 0, 0],
  [60, -195, -165, 37.5, 14, 0.9, 0.8, 0.03, 0.16, 0, 0],
  [75, -198, -169, 38, 13, 1.1, 1.0, 0.035, 0.18, 0, 0],
  [90, -205, -172, 38.5, 13, 1.2, 1.0, 0.035, 0.18, 0, 0],
  [105, -208, -174.5, 38.5, 13.5, 1.3, 1.1, 0.035, 0.18, 0, 0],
  [120, -216, -174, 39.5, 15, 1.2, 1.4, 0.035, 0.16, 0, 0],
  [135, -215, -151, 40.5, 15.5, 1.4, 1.6, 0.03, 0.14, 0, 0],
  [150, -210, -130, 43, 16, 1.2, 1.2, 0.02, 0.1, 0, 0],
  [165, -196, -105, 45, 17.5, 0.5, 0.5, 0.01, 0.04, 0, 0],
  [180, -188, -91, 47.5, 19.5, 0, 0, 0, 0, 0, 0],
].map((r) => r.map((v, i) => (i === 7 || i === 8 ? v : v / 1000)));

const cl = (v, a, b) => (v < a ? a : v > b ? b : v),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gs = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

function row(y, o, T = ROWS) {
  const n = T.length;
  let i = 0;
  while (i < n - 2 && y > T[i + 1][0]) i++;
  const a = T[i],
    b = T[i + 1],
    w = cl((y - a[0]) / (b[0] - a[0]), 0, 1);
  for (let k = 1; k < 11; k++) o[k] = a[k] + (b[k] - a[k]) * w;
  return o;
}
const side = (z) => {
  const az = Math.abs(z);
  return ss(0.01, 0.022, az) * (1 - ss(0.085, 0.1, az));
};
const mask = (x, z) => side(z) * ss(0.03, 0.05, x) * (1 - ss(0.18, 0.2, x));
const hmask = (x, z) => side(z) * ss(-0.26, -0.24, x) * (1 - ss(-0.09, -0.07, x));
const inBox = (x, y, z) =>
  Math.abs(z) > 0.01 &&
  Math.abs(z) < 0.1 &&
  y > 0.03 &&
  (x > 0 ? y < 0.25 && x > 0.03 && x < 0.2 : y < 0.19 && x > -0.26 && x < -0.07);

export function resolve(K) {
  const u = cl(
      num(K.strength, 1) *
        mix(1, STRENGTHS.strong, cl(num(K.strong, 0), 0, 1)) *
        mix(1, STRENGTHS.mild, cl(num(K.mild, 0), 0, 1)),
      0,
      1.5,
    ),
    g = (k) => Math.max(0, num(K[k], 1));
  const s = u * BASE,
    one = Math.min(s, 1.4);
  return {
    s,
    slim: Math.min(1.8, s * g('slim')),
    wide: g('wide'),
    flat: one * g('flat'),
    elbow: one * g('elbow'),
    wrist: one * g('wrist'),
    sock: s > 0 ? cl(Math.min(1, u * 1.4) * g('sock'), 0, 1) : 0,
    top: 0.166 + num(K.top, 0) + 0.04 * (u - 1),
    tone: g('tone'),
    form: g('form'),
    hind: Math.min(2, u * g('hind')),
  };
}

const R = new Float64Array(11);
export function move(Q, x, y, z, o) {
  o[0] = o[1] = 0;
  const H = x < 0,
    T = H ? HROWS : ROWS;
  if (Q.s <= 0 || y <= T[0][0] || y >= T[T.length - 1][0]) return o;
  const m = H ? hmask(x, z) : mask(x, z);
  if (m <= 0) return o;
  row(y, R, T);
  const t = cl((x - R[1]) / (R[2] - R[1]), 0, 1),
    k = H ? Q.hind : Q.slim;
  const back = R[5] * k + R[9] * Q.elbow + R[10] * Q.wrist,
    front = R[6] * k;
  const cz = z > 0 ? R[3] : -R[3];
  o[0] = mix(back, -front, t) * m;
  o[1] = cl(cz - z, -R[4] * 1.3, R[4] * 1.3) * Math.min(0.4, R[7] * k * Q.wide) * m;
  return o;
}

const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let a = x - i,
    b = y - j,
    c = z - k;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  c = c * c * (3 - 2 * c);
  const L = (dj, dk) => mix(h3(i, j + dj, k + dk), h3(i + 1, j + dj, k + dk), a);
  return mix(mix(L(0, 0), L(1, 0), b), mix(L(0, 1), L(1, 1), b), c);
}

const F = new Float32Array(1),
  U = new Uint32Array(F.buffer);
function h16(v) {
  F[0] = v;
  const x = U[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
const H2 = new Float32Array(65536);
for (let h = 0; h < 65536; h++) {
  const e = (h >> 10) & 31,
    f = h & 1023;
  H2[h] = (h >> 15 ? -1 : 1) * (e ? (1 + f / 1024) * 2 ** (e - 15) : (f / 1024) * 2 ** -14);
}
const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const c3 = (r, g, b, a) =>
  (q8(Math.sqrt(Math.max(r, 0))) |
    (q8(Math.sqrt(Math.max(g, 0))) << 8) |
    (q8(Math.sqrt(Math.max(b, 0))) << 16) |
    (a << 24)) >>>
  0;
const lum = (c) => 0.2126 * SQ[c & 255] + 0.7152 * SQ[(c >> 8) & 255] + 0.0722 * SQ[(c >> 16) & 255];

function sockAt(Q, x, y, z, jit, o) {
  if (x < 0) {
    o[0] = 0;
    o[1] = 0;
    o[2] = 1;
    return o;
  }
  row(y, R);
  const t = cl((x - R[1]) / (R[2] - R[1]), 0, 1),
    m = mask(x, z);
  const st = noise(x * 220 + 17, y * 35, z * 220) - 0.5,
    br = noise(x * 45 + 3, y * 30, z * 45) - 0.5;
  const fr0 = ss(0.3, 0.9, t),
    soft = mix(1, 0.6, fr0);
  const top = Q.top + 0.012 * (t - 0.5),
    yy = y + (0.03 * st + 0.014 * br + 0.026 * jit) * mix(1, 0.7, fr0);
  o[0] = (1 - ss(top - 0.024 * soft, top + 0.02 * soft, yy)) * m * Q.sock * ss(0.03, 0.05, y);
  o[1] = ss(top - 0.07, top + 0.01, yy) * mix(1, 0.75, fr0);
  const bk = 1 - ss(0.1, 0.5, t),
    fr = ss(0.6, 1, t);
  const g =
    Q.elbow * (0.5 * gs(y, 0.202, 0.014) * bk - 0.45 * gs(y, 0.174, 0.013) * bk - 0.4 * gs(y, 0.2, 0.013) * fr) +
    Q.wrist * (0.3 * gs(y, 0.079, 0.008) * bk - 0.25 * gs(y, 0.098, 0.01) * bk);
  o[2] = 2 ** (g * m * (1 - ss(0.22, 0.24, y)));
  return o;
}
const SOOT = [0.046, 0.035, 0.031],
  UMBER = [0.1, 0.06, 0.04];
function recolor(Q, c, S) {
  const w = S[0],
    g = S[2];
  if (w <= 0 && g === 1) return c;
  let r = SQ[c & 255],
    gg = SQ[(c >> 8) & 255],
    b = SQ[(c >> 16) & 255];
  if (w > 0) {
    const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b,
      mx = Math.max(r, gg, b, 1e-4),
      sat = (mx - Math.min(r, gg, b)) / mx;
    const k = w * (1 - ss(0.25, 0.6, l) * (1 - ss(0.3, 0.65, sat)));
    const v = cl(0.85 + 1.4 * (l - 0.08), 0.85, 1.25) * Q.tone,
      e = S[1] * 0.85;
    const kk = k ** cl(1 - 0.6 * Math.log(Math.max(l, 0.05) / 0.1), 0.6, 1.3);
    const bl = (c0, i) => {
      const d = Math.min(c0, mix(SOOT[i], UMBER[i], e) * v);
      return c0 > 1e-4 ? c0 * (d / c0) ** kk : c0;
    };
    r = bl(r, 0);
    gg = bl(gg, 1);
    b = bl(b, 2);
  }
  return c3(r * g, gg * g, b * g, c >>> 24);
}

function runs(idx, gap = 64) {
  const o = [];
  for (const i of idx) {
    const l = o[o.length - 1];
    if (l && i - l[1] <= gap) l[1] = i;
    else o.push([i, i]);
  }
  return o;
}

export function foreleg(world, P, spec) {
  const live = ((world.tunables ||= {}).foreleg = { ...KNOBS });
  const idle = { attach() {}, frame() {} };
  const B = spec?.bones || [];
  if (
    P.n !== 42793 ||
    B[18]?.name !== 'FR_rad' ||
    B[23]?.name !== 'FL_rad' ||
    !P.mesh ||
    !P.head ||
    !P.pts ||
    P.mesh.byteLength !== P.n * 96
  )
    return idle;
  const mu = new Uint32Array(P.mesh),
    mf = new Float32Array(P.mesh),
    hu = new Uint32Array(P.head),
    hf = new Float32Array(P.head);
  const pu =
    P.pts instanceof Uint32Array
      ? P.pts
      : new Uint32Array(P.pts.buffer || P.pts, P.pts.byteOffset || 0, P.pts.byteLength >> 2);
  const K = P.K,
    W = 4 * K,
    gb = 4 * (P.nc * K + P.nw * P.KW) + 16,
    groom = pu.length >= gb + 4 * P.nc;
  const V = [],
    S = [];
  for (let v = 0; v < P.n; v++) {
    const o = 24 * v;
    if (inBox(mf[o], mf[o + 1], mf[o + 2])) V.push(v);
  }
  for (let s = 0; s < P.nc; s++) {
    const o = 12 * s;
    if (inBox(hf[o + 4], hf[o + 5], hf[o + 6]) && ((hu[o + 11] >> 8) & 255) === 0) S.push(s);
  }
  const m0 = new Uint32Array(24 * V.length),
    m0f = new Float32Array(m0.buffer),
    h0 = new Uint32Array(12 * S.length),
    h0f = new Float32Array(h0.buffer);
  const p0 = new Uint32Array(W * S.length),
    g0 = new Uint32Array(S.length);
  V.forEach((v, i) => m0.set(mu.subarray(24 * v, 24 * v + 24), 24 * i));
  S.forEach((s, i) => {
    h0.set(hu.subarray(12 * s, 12 * s + 12), 12 * i);
    p0.set(pu.subarray(W * s, W * s + W), W * i);
    if (groom) g0[i] = pu[gb + 4 * s + 1];
  });
  const d = [0, 0],
    d2 = [0, 0],
    d3 = [0, 0],
    sk = [0, 0, 1];
  function apply(Q) {
    for (let i = 0; i < V.length; i++) {
      const a = 24 * i,
        o = 24 * V[i],
        x = m0f[a],
        y = m0f[a + 1],
        z = m0f[a + 2];
      move(Q, x, y, z, d);
      mf[o] = x + d[0];
      mf[o + 2] = z + d[1];
      let nx = m0f[a + 4],
        ny = m0f[a + 5],
        nz = m0f[a + 6];
      if (Q.s > 0) {
        move(Q, x, y + 0.006, z, d2);
        move(Q, x, y - 0.006, z, d3);
        ny -= cl(((d2[0] - d3[0]) * nx + (d2[1] - d3[1]) * nz) / 0.012, -0.6, 0.6);
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
      }
      mf[o + 4] = nx;
      mf[o + 5] = ny;
      mf[o + 6] = nz;
      mu[o + 13] = Q.s > 0 ? recolor(Q, m0[a + 13], sockAt(Q, x, y, z, 0, sk)) : m0[a + 13];
    }
    for (let i = 0; i < S.length; i++) {
      const s = S[i],
        a = 12 * i,
        o = 12 * s,
        x = h0f[a + 4],
        y = h0f[a + 5],
        z = h0f[a + 6],
        bone = h0[a + 11] & 255;
      const nc = h0[a + 10];
      let nx = (nc & 255) / 127.5 - 1,
        ny = ((nc >> 8) & 255) / 127.5 - 1,
        nz = ((nc >> 16) & 255) / 127.5 - 1;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const leg = bone >= 16 && bone <= 25,
        hl = bone >= 26 && bone <= 33;
      move(Q, x, y, z, d);
      hf[o + 4] = x + d[0];
      hf[o + 6] = z + d[1];
      const fl =
          Q.s <= 0
            ? 0
            : leg && x > 0
              ? cl(row(y, R)[8] * Q.flat, 0, 0.8) * mask(x, z)
              : hl && x < 0
                ? cl((row(y, R, HROWS)[8] * Q.hind * Q.flat) / Math.max(Math.min(Q.s, 1.4), 1e-3), 0, 0.8) * hmask(x, z)
                : 0,
        len = 1 - 0.2 * fl;
      const jit = (h0[a + 11] >>> 24) / 255 - 0.5;
      if (Q.s > 0) sockAt(Q, x, y - 0.006, z, jit, sk);
      const w0 = sk[0];
      for (let k = 0; k < K; k++) {
        const q = W * i + 4 * k,
          p = W * s + 4 * k,
          A = p0[q],
          Bq = p0[q + 1];
        if (Q.s <= 0) {
          pu[p] = A;
          pu[p + 1] = Bq;
          pu[p + 2] = p0[q + 2];
          continue;
        }
        if (k > 0) {
          let ox = H2[A & 65535],
            oy = H2[A >>> 16],
            oz = H2[Bq & 65535];
          move(Q, x + ox, y + oy, z + oz, d2);
          const h = Math.max(ox * nx + oy * ny + oz * nz, 0) * fl;
          ox = (ox - nx * h) * len + d2[0] - d[0];
          oy = (oy - ny * h) * len;
          oz = (oz - nz * h) * len + d2[1] - d[1];
          pu[p] = (h16(ox) | (h16(oy) << 16)) >>> 0;
          pu[p + 1] = ((Bq & 0xffff0000) | h16(oz)) >>> 0;
        }
        if (x > 0 && y > Q.top - 0.1 && y < Q.top + 0.08) sockAt(Q, x, y + H2[A >>> 16] * 0.8 - 0.002, z, jit, sk);
        pu[p + 2] = recolor(Q, p0[q + 2], sk);
      }
      if (groom) {
        let g = g0[i];
        if (Q.s > 0 && w0 > 0 && leg) {
          const had = (g >> 8) & 255,
            tex = cl(0.5 + 1.2 * (noise(x * 120 + 9, y * 45, z * 120) - 0.5) + 0.4 * jit, 0.1, 1);
          const want = q8(w0 * tex * Q.form * ss(0.06, 0.1, y));
          if (want > had) g = ((g & 0xffff00ff) | (want << 8)) >>> 0;
        }
        pu[gb + 4 * s + 1] = g;
      }
    }
  }
  const key = () =>
    Object.keys(KNOBS)
      .map((k) => live[k])
      .join();
  let last = key(),
    Q = resolve(live),
    bufs = null,
    dev = null;
  apply(Q);
  const rv = runs(V),
    rs = runs(S);
  return {
    attach(device, rest, head, pts) {
      dev = device;
      bufs = [rest, head, pts];
    },
    frame(uf) {
      const k = key();
      if (k !== last && bufs) {
        last = k;
        Q = resolve(live);
        apply(Q);
        const w = (b, arr, st, base, L) => {
          for (const [i, j] of L) dev.queue.writeBuffer(b, 4 * (base + st * i), arr, base + st * i, st * (j - i + 1));
        };
        w(bufs[0], mu, 24, 0, rv);
        w(bufs[1], hu, 12, 0, rs);
        w(bufs[2], pu, W, 0, rs);
        if (groom) w(bufs[2], pu, 4, gb, rs);
      }
      uf[38 * 4 + 2] = Q.sock;
      uf[38 * 4 + 3] = Q.top;
    },
  };
}
