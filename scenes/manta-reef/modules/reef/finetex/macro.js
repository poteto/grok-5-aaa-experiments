export const MAP_N = 256,
  SPAN = 3.0,
  RIM = 0.86;
export const MAPS = { head: [0, 6], headL: [6, 6], plate: [12, 4], plateL: [16, 6], limb: [22, 4] };
export const MAP_COUNT = 26;
const N = MAP_N,
  A = N * N;

export const MAPK = {
  band: 1.0,
  rim: 1.2,
  relief: 0.8,
  hue: 1.0,
  pale: 0.8,
  dead: 1.0,
  deadV: -1.5,
  calm: 0.55,
  wedge: 0.5,
  tip: 1.2,
  belt: -1.1,
  clump: 1.0,
  clumpEdge: 0.6,
  clumpDead: 0.3,
};
function rng(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function field(n, R, oct = 2) {
  const out = new Float32Array(A);
  let amp = 1,
    tot = 0;
  for (let o = 0; o < oct; o++, n *= 2, amp *= 0.45) {
    const g = Float32Array.from({ length: (n + 1) * (n + 1) }, () => R() * 2 - 1),
      k = n / N,
      w = n + 1;
    for (let y = 0; y < N; y++) {
      const fy = y * k,
        j = fy | 0;
      let v = fy - j;
      v = v * v * (3 - 2 * v);
      for (let x = 0; x < N; x++) {
        const fx = x * k,
          i = fx | 0;
        let u = fx - i;
        u = u * u * (3 - 2 * u);
        const q = j * w + i;
        out[y * N + x] +=
          amp * ((g[q] * (1 - u) + g[q + 1] * u) * (1 - v) + (g[q + w] * (1 - u) + g[q + w + 1] * u) * v);
      }
    }
    tot += amp;
  }
  for (let i = 0; i < A; i++) out[i] /= tot;
  return out;
}

function wobble(R, amp, k0 = 2, k1 = 6) {
  const W = [];
  for (let k = k0; k <= k1; k++) W.push([k, R() * 6.283, (amp * (0.5 + R())) / Math.sqrt(k)]);
  const T = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) {
    const a = (i / 1024) * 6.2832;
    let s = 0;
    for (const [k, p, m] of W) s += m * Math.sin(k * a + p);
    T[i] = s;
  }
  return (a) => T[(((a / 6.2832 + 1) % 1) * 1024) | 0];
}

const blank = () => ({
  v: new Float32Array(A),
  h: new Float32Array(A),
  p: new Float32Array(A),
  d: new Float32Array(A),
  z: new Float32Array(A),
  w: new Float32Array(A),
});

function seasons(R, count) {
  const E = [0];
  let s = 0;
  const wd = Array.from({ length: count }, () => 0.75 + R() * 0.6);
  const tot = wd.reduce((a, b) => a + b);
  for (const w of wd) E.push((s += w / tot));
  const val = wd.map((_, i) => (i % 2 ? 1 : -1) * (0.65 + 0.35 * R())),
    hue = wd.map(() => R() * 2 - 1);
  const L = 1024,
    V = new Float32Array(L + 1),
    H = new Float32Array(L + 1),
    Z = new Float32Array(L + 1);
  let i = 0;
  for (let q = 0; q <= L; q++) {
    const t = q / L;
    while (i < count - 1 && t > E[i + 1]) i++;
    const f = (t - E[i]) / (E[i + 1] - E[i]);
    const nx = val[Math.min(count - 1, i + 1)],
      e = ss(0.6, 1.0, f);
    const line = Math.exp(-(((f - 0.85) / 0.14) ** 2));
    V[q] = mix(val[i], nx, e) + (f - 0.5) * 0.5 * (1 - e) - line * 0.25;
    H[q] = mix(hue[i], hue[Math.min(count - 1, i + 1)], e);
    Z[q] = Math.sin(Math.min(1, f * 1.1) * Math.PI) * 0.8 + val[i] * 0.2;
  }
  return (t, o) => {
    const q = Math.max(0, Math.min(L, (t * L) | 0));
    o[0] = V[q];
    o[1] = H[q];
    o[2] = Z[q];
  };
}

function lobes(Z, R, count, r0, r1, amp, reach = 1.05) {
  const pts = [];
  for (let k = 0; k < count * 8 && pts.length < count; k++) {
    const a = R() * 6.283,
      d = Math.sqrt(R()) * reach,
      x = Math.cos(a) * d,
      y = Math.sin(a) * d,
      r = mix(r0, r1, R());
    if (pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < (p[2] + r) * 0.5)) continue;
    pts.push([x, y, r]);
    const h = amp * (0.6 + 0.5 * R()),
      el = 0.75 + R() * 0.5,
      an = R() * 3.14,
      c = Math.cos(an),
      s = Math.sin(an);
    const S = (N / 2) * RIM,
      cx = N / 2 + x * S,
      cy = N / 2 + y * S,
      rr = r * S,
      B = Math.ceil(rr * 1.4);
    for (let j = Math.max(0, (cy - B) | 0); j < Math.min(N, cy + B); j++)
      for (let i = Math.max(0, (cx - B) | 0); i < Math.min(N, cx + B); i++) {
        const dx = (i - cx) / rr,
          dy = (j - cy) / rr,
          u = (dx * c + dy * s) / el,
          v = (-dx * s + dy * c) * el,
          q = u * u + v * v;
        if (q >= 1) continue;
        const z = h * (1 - q) * (1 - q * 0.6),
          o = j * N + i;
        const a0 = Z[o],
          k = amp * 0.35,
          e = Math.max(k - Math.abs(a0 - z), 0) / k;
        Z[o] = Math.max(a0, z) + e * e * k * 0.25 * Math.min(1, z / k);
      }
  }
}

function scar(R, cx, cy, r, el = 1, an = 0) {
  const F = new Float32Array(A),
    n1 = field(5, R, 3),
    c = Math.cos(an),
    s = Math.sin(an),
    S = (N / 2) * RIM;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i - N / 2) / S - cx,
        y = (j - N / 2) / S - cy,
        o = j * N + i;
      F[o] = 1 - Math.hypot((x * c + y * s) / el, (-x * s + y * c) * el) / r + n1[o] * 0.6;
    }
  return F;
}

function blur(F, r) {
  const a = Float32Array.from(F),
    b = new Float32Array(A),
    inv = 1 / (2 * r + 1);
  for (let k = 0; k < 2; k++) {
    for (let y = 0; y < N; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * N + Math.min(N - 1, Math.max(0, x))];
      for (let x = 0; x < N; x++) {
        b[x * N + y] = s * inv;
        s += a[y * N + Math.min(N - 1, x + r + 1)] - a[y * N + Math.max(0, x - r)];
      }
    }
    a.set(b);
  }
  return a;
}

function light(M, k) {
  const Z = blur(M.z, 2),
    B = blur(M.z, 8),
    S = (N / 2) * RIM;
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const o = j * N + i,
        gx = ((Z[o + 1] - Z[o - 1]) * S) / 2,
        gy = ((Z[o + N] - Z[o - N]) * S) / 2;
      const sh = Math.max(-1, Math.min(1, -(gx * 0.9 + gy * 0.4) * 1.6));
      const cav = Math.max(-1, Math.min(1, (Z[o] - B[o]) * 22));
      M.v[o] += (sh * 0.75 + cav * 0.45) * k;
      M.h[o] -= cav * 0.3 * k;
    }
}

function wound(M, F, K) {
  for (let o = 0; o < A; o++) {
    const f = F[o],
      d = ss(-0.05, 0.1, f) * K.dead;
    const lip = Math.exp(-(((f + 0.1) / 0.08) ** 2)) * 0.8;
    M.d[o] = Math.max(M.d[o], d);
    M.v[o] = mix(M.v[o] + lip * 0.6, K.deadV + M.v[o] * 0.35, d);
    M.p[o] = Math.max(M.p[o] * (1 - d), lip * 0.8);
    M.h[o] *= 1 - d;
    M.z[o] += lip * 0.012 - d * 0.015;
  }
}

function disc(kind, n, K) {
  const plate = kind[0] === 'p',
    big = kind.endsWith('L');
  const R = rng(977 + n * 131 + MAPS[kind][0] * 977),
    M = blank(),
    S = (N / 2) * RIM;
  const count = (big ? 8 : 6) + (n % 2) * 2;
  const sea = seasons(R, count),
    w1 = wobble(R, plate ? 0.035 : 0.07, 1, 6),
    w2 = wobble(R, 0.03, 1, 4),
    w3 = wobble(R, 0.5, 3, 9);
  const drift = field(3, R),
    fine = field(9, R),
    o3 = [0, 0, 0];
  const ox = (R() - 0.5) * 0.2,
    oy = (R() - 0.5) * 0.2;
  const style = n % 3;
  const bandK = K.band * (plate ? 1.2 : [0.9, 1.15, 0.6][style]);
  const rimW = (plate ? 0.15 : 0.16) * (big ? 0.75 : 1),
    spokes = 16 + ((R() * 10) | 0),
    ph = R() * 6;
  const bw = 0.25 / count;
  const wedges = Array.from({ length: big ? 10 : 8 }, (_, i) => (i % 2 ? 1 : -1) * (0.5 + 0.5 * R()));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i,
        x = (i + 0.5 - N / 2) / S,
        y = (j + 0.5 - N / 2) / S,
        r = Math.hypot(x, y),
        a = Math.atan2(y, x);
      const inner = 1 - ss(0.5, 1.0, r);
      const rr =
        Math.hypot(x - ox * inner, y - oy * inner) +
        w1(a) * ss(0.1, 0.6, r) * (1 - 0.6 * ss(0.8, 1, r)) +
        drift[o] * 0.06 +
        fine[o] * 0.02;
      sea(rr / (1 - rimW), o3);
      const gap =
        mix(1 - K.calm, 1.15, ss(-0.35, 0.35, drift[o] + 0.3 * w3(a * 1.0) * 0.5)) * mix(0.85, 1.1, ss(0.1, 0.7, rr));
      M.v[o] = o3[0] * bandK * gap;
      M.h[o] = (o3[1] * 0.7 - o3[0] * 0.4) * K.hue * gap;
      M.z[o] = o3[2] * (plate ? 0.03 : 0.02) * (5 / count) * gap;
      if (plate) {
        const wa = ((a / 6.2832 + 1) * wedges.length + w2(a) * 8 + fine[o] * 0.25 + 10) % wedges.length,
          wi = wa | 0,
          wf = wa - wi;
        const wv = mix(wedges[wi], wedges[(wi + 1) % wedges.length], ss(0.75, 1, wf)) * ss(0.1, 0.45, r);
        M.v[o] += wv * K.wedge;
        M.h[o] += wv * 0.5;
        if (style === 0) {
          const sp = Math.sin(a * spokes + ph + w2(a) * 30 + fine[o] * 3) * ss(0.25, 0.7, r);
          M.z[o] += sp * 0.012;
          M.v[o] += sp * 0.2;
        }
      }
      const e = r + w2(a) * 0.5 - (1 - rimW);
      const rim = ss(-0.05, 0.05, e) * (0.8 + 0.2 * w3(a + 2));
      const back = Math.exp(-(((e + bw * 1.3) / bw) ** 2));
      M.v[o] = mix(M.v[o], K.rim * (plate ? 1.2 : 0.9), rim) - back * 0.9 * (1 - rim);
      M.p[o] = rim * K.pale * (plate ? 1.2 : 0.9);
      M.h[o] = M.h[o] * (1 - rim) + back * 0.5;
      M.w[o] = r < 1.02 ? 1 : 0;
    }
  const q = big ? 0.7 : 1,
    c = big ? 1.8 : 1;
  if (!plate) {
    if (style === 0) lobes(M.z, R, (14 * c) | 0, 0.22 * q, 0.36 * q, 0.11 * q);
    else if (style === 1) lobes(M.z, R, (8 * c) | 0, 0.3 * q, 0.45 * q, 0.09 * q);
    else lobes(M.z, R, (26 * c) | 0, 0.15 * q, 0.25 * q, 0.08 * q);
  }
  const half = MAPS[kind][1] / 2;
  if (n >= half) {
    const a = R() * 6.283,
      k = (n - half) % 3;
    if (k === 0) wound(M, scar(R, 0.1, -0.05, 0.36, 1.25, a), K);
    else if (k === 1) wound(M, scar(R, Math.cos(a) * 0.65, Math.sin(a) * 0.65, 0.5, 1.3, a + 1.57), K);
    else {
      wound(M, scar(R, Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.28, 1.6, a), K);
      wound(M, scar(R, -Math.cos(a) * 0.55, -Math.sin(a) * 0.5, 0.2, 1.1, a), K);
    }
  }
  light(M, K.relief * (plate ? 0.7 : [1, 0.7, 1.2][style]));
  return M;
}

function limbs(n, K) {
  const R = rng(313 + n * 71),
    M = blank();
  const tipW = [0.36, 0.44, 0.32, 0.4][n],
    p1 = R() * 6.28,
    p2 = R() * 6.28;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = j * N + i,
        t = (i + 0.5) / N,
        s = ((j + 0.5) / N) * 6.2832;
      const u = (((t + 0.08 * Math.sin(s * 2 + p1) + 0.04 * Math.sin(s * 5 + p2)) % 1) + 1) % 1;
      const w = tipW * (1 + 0.2 * Math.sin(s * 3 + p2));
      const b = (((0.9 - u) % 1) + 1) % 1;
      const lead = ss(0.84, 1.0, b);
      const tip = Math.max(1 - ss(w * 0.6, w * 1.3, b), lead);
      const belt = ss(w * 0.65, w * 1.35, b) * (1 - ss(0.68, 0.9, b));
      M.v[o] = K.tip * tip * (1 - 0.3 * ss(0, w, b)) + K.belt * belt * (1 - 0.4 * ss(w, 0.8, b));
      M.h[o] = (belt * 0.8 - tip * 0.3) * K.hue;
      M.p[o] = tip * K.pale;
      M.w[o] = 1;
    }
  return M;
}

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function colonyMaps(over = {}) {
  const K = { ...MAPK, ...over },
    out = [];
  out.relief = [];
  for (const kind of Object.keys(MAPS))
    for (let n = 0; n < MAPS[kind][1]; n++) {
      const M = kind === 'limb' ? limbs(n, K) : disc(kind, n, K);
      let w = 0,
        mu = 0,
        q2 = 0,
        hm = 0;
      for (let o = 0; o < A; o++)
        if (M.w[o]) {
          w++;
          mu += M.v[o];
          q2 += M.v[o] * M.v[o];
          hm += M.h[o];
        }
      mu /= w;
      hm /= w;
      const g = 1 / Math.sqrt(Math.max(1e-4, q2 / w - mu * mu));
      out.relief.push(M.z);
      const img = new Uint8Array(A * 4);
      for (let o = 0; o < A; o++) {
        img[o * 4] = u8(0.5 + ((M.v[o] - mu) * g) / (2 * SPAN));
        img[o * 4 + 1] = u8(0.5 + (M.h[o] - hm) * 0.4);
        img[o * 4 + 2] = u8(M.p[o]);
        img[o * 4 + 3] = u8(M.d[o]);
      }
      out.push(img);
    }
  return out;
}

export const VOL_N = 64,
  VOL_TILE = 2.4;
export function clumpVolume(over = {}) {
  const K = { ...MAPK, ...over },
    R = rng(8128),
    n = VOL_N,
    G = 5,
    cs = n / G;
  const C = [];
  for (let k = 0; k < G; k++)
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++)
        C.push({
          x: (i + 0.2 + 0.6 * R()) * cs,
          y: (j + 0.2 + 0.6 * R()) * cs,
          z: (k + 0.2 + 0.6 * R()) * cs,
          v: 0,
          h: 0,
          d: 0,
          set: 0,
        });
  const at = (i, j, k) => C[(((k + G) % G) * G + ((j + G) % G)) * G + ((i + G) % G)];
  const LV = [-1, -0.5, 0, 0.5, 1],
    used = [0, 0, 0, 0, 0];
  for (let k = 0; k < G; k++)
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const c = at(i, j, k),
          nb = [
            at(i - 1, j, k),
            at(i + 1, j, k),
            at(i, j - 1, k),
            at(i, j + 1, k),
            at(i, j, k - 1),
            at(i, j, k + 1),
          ].filter((q) => q.set);
        let best = 0,
          bs = -1e9;
        LV.forEach((l, e) => {
          const sc =
            nb.reduce((a, q) => a + Math.min(1.5, Math.abs(q.v - l)), 0) / Math.max(1, nb.length) +
            R() * 0.6 -
            used[e] * 0.08;
          if (sc > bs) {
            bs = sc;
            best = e;
          }
        });
        used[best]++;
        c.v = LV[best];
        c.set = 1;
        c.h = (R() < 0.5 ? -1 : 1) * (0.4 + 0.6 * R()) - (nb[0] ? nb[0].h * 0.3 : 0);
        c.d = R() < K.clumpDead && nb.every((q) => !q.d) ? 1 : 0;
      }
  const M = n * n * n,
    V = new Float32Array(M),
    H = new Float32Array(M),
    P = new Float32Array(M),
    Dd = new Float32Array(M);
  const wr = (d) => d - n * Math.round(d / n);
  let o = 0,
    mu = 0,
    q2 = 0,
    hm = 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, o++) {
        const a = (x / n) * 6.2832,
          b = (y / n) * 6.2832,
          c = (z / n) * 6.2832;
        const px = x + 0.5 + 1.6 * Math.sin(3 * b + 2 * c),
          py = y + 0.5 + 1.6 * Math.sin(3 * c + 2 * a + 1),
          pz = z + 0.5 + 1.6 * Math.sin(3 * a + 2 * b + 2);
        const ci = Math.floor(px / cs),
          cj = Math.floor(py / cs),
          ck = Math.floor(pz / cs);
        let d1 = 1e9,
          d2 = 1e9,
          c1 = null,
          c2 = null,
          dy1 = 0;
        for (let k = -1; k <= 1; k++)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const q = at(ci + i, cj + j, ck + k),
                dx = wr(px - q.x),
                dy = wr(py - q.y),
                dz = wr(pz - q.z),
                d = dx * dx + dy * dy * 1.3 + dz * dz;
              if (d < d1) {
                d2 = d1;
                c2 = c1;
                d1 = d;
                c1 = q;
                dy1 = dy;
              } else if (d < d2) {
                d2 = d;
                c2 = q;
              }
            }
        d1 = Math.sqrt(d1);
        d2 = Math.sqrt(d2);
        const e = (d2 - d1) / cs,
          mk = 0.5 * (1 - ss(0, 0.25, e)),
          edge = 1 - ss(0, 0.35, e);
        const up = Math.max(-1, Math.min(1, (dy1 / cs) * 2.2));
        const dead = mix(c1.d, c2.d, mk);
        V[o] = mix(c1.v, c2.v, mk) * K.clump + (up * 0.75 - edge * 0.7) * K.clumpEdge;
        H[o] = mix(c1.h, c2.h, mk) * K.hue;
        P[o] = ss(0.1, 0.9, up);
        Dd[o] = dead * K.dead;
        mu += V[o];
        q2 += V[o] * V[o];
        hm += H[o];
      }
  mu /= M;
  hm /= M;
  const g = 1 / Math.sqrt(q2 / M - mu * mu);
  const img = new Uint8Array(M * 4);
  for (o = 0; o < M; o++) {
    img[o * 4] = u8(0.5 + ((V[o] - mu) * g) / (2 * SPAN));
    img[o * 4 + 1] = u8(0.5 + (H[o] - hm) * 0.4);
    img[o * 4 + 2] = u8(P[o]);
    img[o * 4 + 3] = u8(Dd[o]);
  }
  return img;
}
export function volMips(src, n) {
  const out = [src];
  let cur = src,
    s = n;
  while (s > 1) {
    const h = s >> 1,
      nx = new Uint8Array(h * h * h * 4);
    for (let z = 0; z < h; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++)
          for (let c = 0; c < 4; c++) {
            let a = 0;
            for (let k = 0; k < 8; k++)
              a += cur[(((z * 2 + (k >> 2)) * s + y * 2 + ((k >> 1) & 1)) * s + x * 2 + (k & 1)) * 4 + c];
            nx[((z * h + y) * h + x) * 4 + c] = (a + 4) >> 3;
          }
    out.push(nx);
    cur = nx;
    s = h;
  }
  return out;
}
