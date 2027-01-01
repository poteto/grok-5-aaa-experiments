import {
  clamp,
  mix,
  ss,
  norm,
  cross,
  sub,
  madd,
  scale,
  mix3,
  makeRng,
  noise,
  hash,
  TAU,
  GOLD,
  frames,
} from '../../../gen/plants-flora.js';

export const ON = true;

export const PAD_MODE = 7;

let rec = null;
export function record(live, W, cv, E, F, meanR) {
  if (ON) rec = { live, W, cv, E, F, meanR };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const gv = (r, k) => clamp(r.gauss(), -2, 2) * k;

const CELL = 0.012;
function deckOf(F, W) {
  if (F.padDeck) return F.padDeck;
  const N = 1024,
    H = new Float32Array(N * N).fill(-1),
    o = N / 2;
  const at = (x, z) => {
    const i = Math.floor(x / CELL) + o,
      j = Math.floor(z / CELL) + o;
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  };
  return (F.padDeck = {
    W,
    n: 0,
    old: 0,
    get(x, z) {
      const k = at(x, z);
      return k < 0 ? -1 : H[k];
    },
    max(x, z, r) {
      let b = -1;
      const s = Math.ceil(r / CELL);
      for (let j = -s; j <= s; j++)
        for (let i = -s; i <= s; i++) {
          const k = at(x + i * CELL, z + j * CELL);
          if (k >= 0 && H[k] > b) b = H[k];
        }
      return b;
    },
    put(m, i0, i1) {
      const d = m.d;
      for (let t = i0; t < i1; t += 3) {
        const a = m.idx[t] * 20,
          b = m.idx[t + 1] * 20,
          c = m.idx[t + 2] * 20;
        const L = Math.max(Math.hypot(d[b] - d[a], d[b + 2] - d[a + 2]), Math.hypot(d[c] - d[a], d[c + 2] - d[a + 2])),
          n = Math.min(8, 1 + Math.ceil(L / CELL));
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const u = i / n,
              v = j / n;
            const k = at(
              d[a] + (d[b] - d[a]) * u + (d[c] - d[a]) * v,
              d[a + 2] + (d[b + 2] - d[a + 2]) * u + (d[c + 2] - d[a + 2]) * v,
            );
            if (k < 0) continue;
            const y = d[a + 1] + (d[b + 1] - d[a + 1]) * u + (d[c + 1] - d[a + 1]) * v - W;
            if (y > H[k]) H[k] = y;
          }
      }
    },
  });
}

const col = [0, 0, 0];
function V(m, x, y, z, u, v, c, k = 1, ao = 1) {
  if (m.n >= m.cap) m.grow();
  const d = m.d,
    o = m.n * 20,
    e = m.ex,
    w = m.wind;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = 0;
  d[o + 4] = 1;
  d[o + 5] = 0;
  d[o + 6] = u;
  d[o + 7] = v;
  d[o + 8] = clamp(c[0] * k);
  d[o + 9] = clamp(c[1] * k);
  d[o + 10] = clamp(c[2] * k);
  d[o + 11] = clamp(ao);
  d[o + 12] = 0;
  d[o + 13] = w[1];
  d[o + 14] = 0;
  d[o + 15] = w[3];
  d[o + 16] = e[0];
  d[o + 17] = e[1];
  d[o + 18] = e[2];
  d[o + 19] = e[3];
  return m.n++;
}
const setc = (a, b, t) => {
  col[0] = a[0] + (b[0] - a[0]) * t;
  col[1] = a[1] + (b[1] - a[1]) * t;
  col[2] = a[2] + (b[2] - a[2]) * t;
  return col;
};
const toc = (b, t) => {
  col[0] += (b[0] - col[0]) * t;
  col[1] += (b[1] - col[1]) * t;
  col[2] += (b[2] - col[2]) * t;
  return col;
};

function tube(m, P, rad, seg, c0, c1, ao = 0.9) {
  const v0 = m.n,
    i0 = m.ni,
    n = P.length - 1;
  let N = null;
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    N = N
      ? norm(madd(N, T, -(N[0] * T[0] + N[1] * T[1] + N[2] * T[2])))
      : norm(cross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const B = cross(T, N),
      t = i / n,
      r = rad(t);
    setc(c0, c1, t);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        c = Math.cos(a) * r,
        s = Math.sin(a) * r;
      V(
        m,
        P[i][0] + N[0] * c + B[0] * s,
        P[i][1] + N[1] * c + B[1] * s,
        P[i][2] + N[2] * c + B[2] * s,
        0.5 + 0.1 * Math.cos(a),
        0.45 + 0.1 * Math.sin(a),
        col,
        1,
        ao,
      );
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = v0 + i * seg + k,
        b = v0 + i * seg + ((k + 1) % seg);
      m.quad(a, b, b + seg, a + seg);
    }
  m.smooth(v0, i0);
}

const GREEN = [0.026, 0.054, 0.016],
  OLIVE = [0.037, 0.05, 0.014],
  DEEP = [0.021, 0.045, 0.017];
const BRONZE = [0.066, 0.027, 0.01],
  RED = [0.072, 0.019, 0.011];
const YELLOW = [0.125, 0.098, 0.018],
  BROWN = [0.06, 0.036, 0.018],
  UNDER = [0.075, 0.03, 0.024];

function pad(m, p, C) {
  const { W, deck, anchors, blooms } = C,
    r = makeRng(p.seed * 7 + 3),
    R = p.R;
  const fx = Math.cos(p.yaw),
    fz = Math.sin(p.yaw),
    sd = r() * 90;
  const gap = p.young > 0.5 ? r.range(0.02, 0.08) : r.range(0.07, 0.2),
    span = TAU - gap,
    th0 = -span / 2;
  const off = r.range(0.05, 0.12),
    oval = r.range(0.02, 0.07),
    asym = gv(r, 0.025),
    lobe = [r.range(0.02, 0.1), r.range(0.02, 0.1)];
  const bite =
    p.old > 0.3 || (p.age > 0.6 && r() < 0.25) ? [r.range(-2.4, 2.4), r.range(0.12, 0.22), r.range(0.05, 0.1)] : null;
  const outline = (th) => {
    const c = Math.cos(th),
      s = Math.sin(th);
    let e =
      (off * c + Math.sqrt(1 - off * off * s * s)) *
      (1 + oval * (c * c - s * s) + asym * s + 0.07 * (noise(c * 1.4 + sd, s * 1.4 + 3, 5) - 0.5));
    const ed = span / 2 - Math.abs(th);
    e += lobe[th < 0 ? 0 : 1] * ss(1.3, 0.1, ed) - 0.07 * ss(0.16, 0, ed);
    if (bite) {
      const q = (th - bite[0]) / bite[1];
      if (q > -1 && q < 1) e -= bite[2] * (1 - q * q) ** 1.5;
    }
    return (e * R) / (1 + off * 0.5);
  };
  const wx = (a, b) => p.x + fx * a - fz * b,
    wz = (a, b) => p.z + fz * a + fx * b;
  const blockers = [...p.above, ...blooms.filter((f) => Math.hypot(f.x - p.x, f.z - p.z) < R + f.R * 1.3)];
  const calm = (x, z) => {
    let k = 1;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - x, a[2] - z);
      k = Math.min(k, ss(0.08, 0.15, d));
    }
    for (const o of blockers) {
      const d = Math.hypot(o.x - x, o.z - z) / (o.R * (o.type === 'bloom' ? 1.1 : 1.0));
      k = Math.min(k, ss(0.85, 1.35, d));
    }
    return k;
  };
  let aim = r.range(-2.6, 2.6),
    best = -9;
  const low = p.below[0];
  const want = p.face != null ? wrap(p.face - p.yaw) : low ? wrap(Math.atan2(low.z - p.z, low.x - p.x) - p.yaw) : aim;
  for (let k = 0; k < 16; k++) {
    const th = -2.8 + (k * 5.6) / 15,
      c = Math.cos(th) * R * 0.85,
      s = Math.sin(th) * R * 0.85;
    const sc =
      calm(wx(c, s), wz(c, s)) * 3 -
      Math.abs(wrap(th - want)) * (p.form === 'tilt' || p.face != null ? 0.6 : 0.1) +
      hash(p.seed, k, 9) * 0.3;
    if (sc > best) {
      best = sc;
      aim = th;
    }
  }
  const free = best > 1.6;
  const k1 = 2 + Math.floor(r() * 3),
    k2 = 5 + Math.floor(r() * 4),
    ph1 = r() * TAU,
    ph2 = r() * TAU;
  const G_ = p.gain || 1,
    amp = R * r.range(0.045, 0.075) * G_,
    amp2 = R * r.range(0.02, 0.035) * (0.7 + p.age * 0.6);
  const dish = R * (p.form === 'cup' ? r.range(0.14, 0.2) : mix(0.015, 0.07, p.young) * r.range(0.5, 1.4));
  const lift = free && p.form === 'lift' ? Math.min(0.05 * G_, R * r.range(0.25, 0.42) * G_) : 0,
    liftW = r.range(0.8, 1.3);
  const roll = lift && r() < 0.4 ? 1 : 0;
  const tilt = free && p.form === 'tilt' ? Math.min(0.04 * G_, R * r.range(0.22, 0.3) * G_) : 0;
  const lobes = R * 0.1 * p.young;
  const buoy = 0.004 + 0.002 * r();
  const ac = Math.cos(aim),
    as = Math.sin(aim);
  const form = (th, t, e) => {
    const c = Math.cos(th),
      s = Math.sin(th),
      a = c * t,
      b = s * t;
    const wob = noise(a * 1.3 + sd, b * 1.3 + 7, 11) - 0.5;
    let y = amp * (0.5 + 0.5 * Math.sin(k1 * th + ph1 + wob * 3)) * t ** 1.6;
    y += amp2 * (0.5 + 0.5 * Math.sin(k2 * th + ph2 + wob * 4)) * ss(0.55, 1, t) * (0.5 + noise(c + sd, s + 20, 3));
    y += dish * t ** 2.4;
    y += lobes * ss(1.1, 0, span / 2 - Math.abs(th)) * t * t;
    if (lift) {
      const q = Math.abs(wrap(th - aim)) / liftW;
      if (q < 1) y += lift * (1 - q * q) ** 1.2 * ss(0.5, 1, t) ** 1.3;
    }
    if (tilt) y += tilt * Math.max(0, 0.35 + 0.65 * (a * ac + b * as)) ** 1.3;
    return y;
  };
  const GM = 24,
    GK = 6,
    G = new Float32Array(GM * (GK + 1)),
    K = new Float32Array(GM * (GK + 1)),
    T = new Float32Array(G.length);
  let touched = false;
  for (let i = 0; i < GM; i++) {
    const th = th0 + (span * i) / (GM - 1),
      e = outline(th),
      c = Math.cos(th),
      s = Math.sin(th);
    for (let j = 0; j <= GK; j++) {
      const t = j / GK,
        x = wx(c * t * e, s * t * e),
        z = wz(c * t * e, s * t * e),
        k = i * (GK + 1) + j;
      K[k] = calm(x, z);
      const f = deck.max(x, z, CELL * 1.2);
      if (f > -0.5) {
        touched = true;
        G[k] = Math.min(0.034, f + 0.004);
      }
    }
  }
  if (touched) {
    const F0 = G.slice(),
      dr = (R / GK) * 0.3;
    for (let it = 0; it < 8; it++) {
      for (let i = 0; i < GM; i++)
        for (let j = 0; j <= GK; j++) {
          const k = i * (GK + 1) + j;
          const a1 = G[j ? k - 1 : k],
            a2 = G[j < GK ? k + 1 : k],
            b1 = G[i ? k - GK - 1 : k],
            b2 = G[i < GM - 1 ? k + GK + 1 : k];
          T[k] = Math.max(F0[k], it < 4 ? Math.max(a1, a2, b1, b2) - dr : (a1 + a2 + b1 + b2) / 4);
        }
      let c0 = 0;
      for (let i = 0; i < GM; i++) c0 = Math.max(c0, T[i * (GK + 1)]);
      for (let i = 0; i < GM; i++) T[i * (GK + 1)] = c0;
      G.set(T);
    }
  }
  const smp = (A, u, t) => {
    const fi = clamp(u) * (GM - 1),
      fj = clamp(t) * GK,
      i = Math.min(GM - 2, fi | 0),
      j = Math.min(GK - 1, fj | 0),
      a = fi - i,
      b = fj - j,
      k = i * (GK + 1) + j,
      l = k + GK + 1;
    return mix(mix(A[k], A[k + 1], b), mix(A[l], A[l + 1], b), a);
  };
  const v = r.range(0.85, 1.15) * (p.val || 1),
    hue = r();
  let base = mix3(mix3(DEEP, GREEN, ss(0, 0.6, hue)), OLIVE, clamp(ss(0.35, 0.9, p.age) * 0.8 + (hue - 0.6)));
  base = scale(mix3(base, mix3(BRONZE, RED, r()), p.young * r.range(0.7, 0.95)), v);
  const rimC = mix3(scale(base, 0.85), [0.05, 0.028, 0.018], 0.2 + 0.3 * p.young);
  const oldA = r() * TAU,
    oc = Math.cos(oldA),
    os = Math.sin(oldA);
  m.ex = [
    PAD_MODE + clamp(p.old * 0.8 + (p.age > 0.7 && r() < 0.3 ? 0.3 : 0), 0, 0.9),
    clamp(p.age),
    r(),
    clamp(p.wet ?? r()),
  ];
  const big = R > 0.12,
    NC = big ? 56 : R > 0.08 ? 44 : 32,
    NR = big ? 9 : R > 0.08 ? 7 : 6;
  const v0 = m.n,
    i0 = m.ni,
    edge = [];
  const y0 = Math.max(buoy, G[0]);
  V(m, p.x, W + y0, p.z, 0.5, 0.5, base, 1.12, 0.95);
  const E = new Float32Array(NC + 1);
  for (let i = 0; i <= NC; i++) E[i] = outline(th0 + (span * i) / NC);
  const high = [];
  for (let j = 1; j <= NR; j++) {
    const t = 1 - (1 - j / NR) ** 1.35;
    for (let i = 0; i <= NC; i++) {
      const u = i / NC,
        th = th0 + span * u,
        c = Math.cos(th),
        s = Math.sin(th),
        e = E[i];
      const kk = smp(K, u, t),
        sup = touched ? smp(G, u, t) : 0;
      let h = form(th, t, e) * (0.35 + 0.65 * kk) * (kk < 0.05 ? 0.5 : 1);
      let y = Math.max(buoy, sup) + h * (1 - (lift ? 0.3 : 0.6) * ss(0.008, 0.03, sup));
      const cap = 0.06 * G_;
      if (y > cap) y = cap + 0.02 * Math.tanh((y - cap) / 0.02);
      let rr = t * e;
      if (lift) {
        const q = Math.abs(wrap(th - aim)) / liftW;
        if (q < 1) {
          const w = (1 - q * q) * kk;
          rr -= h * w * (roll ? 0.9 : 0.35) * ss(0.6, 1, t);
          if (roll) rr -= lift * 0.5 * w * ss(0.85, 1, t);
        }
      }
      const a = c * t,
        b = s * t,
        n1 = noise(a * 1.8 + sd, b * 1.8 + 40, 21);
      setc(base, rimC, ss(0.88, 1, t) * 0.6);
      if (p.young > 0.05 && p.young < 0.95) toc(scale(GREEN, v), (1 - p.young) * 0.5 * ss(0.7, 0.1, t));
      if (p.old > 0) {
        const side = a * oc + b * os,
          q = t * 0.9 + side * 0.35 + (n1 - 0.5) * 0.5 + (p.old - 0.8) * 0.8;
        toc(YELLOW, ss(0.58, 0.9, q) * 0.92);
        toc(BROWN, ss(1.2, 1.45, q) * 0.8);
      }
      const id = V(
        m,
        wx(c * rr, s * rr),
        W + y,
        wz(c * rr, s * rr),
        0.5 + 0.5 * b,
        0.5 + 0.5 * a,
        col,
        0.9 + 0.2 * n1,
        0.92 + 0.08 * t,
      );
      high[id - v0] = y - Math.max(buoy, sup) > 0.012 && t > 0.6;
      if (i < NC) {
        if (j === 1) m.tri(v0, id + 1, id);
        else m.quad(id - NC - 1, id - NC, id + 1, id);
      }
    }
  }
  const i1 = m.ni;
  m.smooth(v0, i0);
  for (let i = v0; i < m.n; i++) {
    const o = i * 20 + 3,
      d = m.d,
      x = d[o] * 1.7,
      y = d[o + 1],
      z = d[o + 2] * 1.7,
      l = Math.hypot(x, y, z);
    d[o] = x / l;
    d[o + 1] = y / l;
    d[o + 2] = z / l;
  }
  deck.put(m, i0, i1);
  p.v0 = v0;
  p.v1 = m.n;
  const th_ = clamp(R * 0.014, 0.0012, 0.0022),
    last = v0 + 1 + (NR - 1) * (NC + 1);
  for (let i = 0; i <= NC; i++) edge.push(last + i);
  let prev = -1;
  for (let i = 0; i <= NC; i++) {
    const o = edge[i] * 20,
      d = m.d,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      nx = d[o + 3],
      ny = d[o + 4],
      nz = d[o + 5];
    const ox = x - p.x,
      oz = z - p.z,
      ol = Math.hypot(ox, oz) || 1;
    col[0] = d[o + 8];
    col[1] = d[o + 9];
    col[2] = d[o + 10];
    toc(UNDER, 0.15);
    const a = V(m, x, y, z, d[o + 6], d[o + 7], col, 0.9, 0.95),
      b = V(m, x - nx * th_, y - ny * th_, z - nz * th_, d[o + 6], d[o + 7], col, 0.7, 0.9);
    for (const q of [a, b]) {
      const w = q === a ? 0.6 : 0.1,
        N = norm([ox / ol + nx * w, ny * w, oz / ol + nz * w]);
      m.d.set(N, q * 20 + 3);
    }
    if (prev >= 0) m.quad(prev, a, b, prev + 1);
    prev = a;
  }
  const map = new Map(),
    ex = m.ex;
  m.ex = [PAD_MODE + 0.95, ex[1], ex[2], 0];
  const under = (i) => {
    let q = map.get(i);
    if (q !== undefined) return q;
    const o = i * 20,
      d = m.d;
    q = V(
      m,
      d[o] - d[o + 3] * th_ * 0.8,
      d[o + 1] - d[o + 4] * th_ * 0.8,
      d[o + 2] - d[o + 5] * th_ * 0.8,
      d[o + 6],
      d[o + 7],
      UNDER,
      0.9 + 0.2 * ex[2],
      0.95,
    );
    for (let k = 3; k < 6; k++) m.d[q * 20 + k] = -m.d[o + k];
    map.set(i, q);
    return q;
  };
  for (let t = i0; t < i1; t += 3) {
    const a = m.idx[t],
      b = m.idx[t + 1],
      c = m.idx[t + 2];
    if (high[a - v0] && high[b - v0] && high[c - v0]) {
      const A = under(a),
        B = under(b),
        D = under(c);
      m.tri(A, D, B);
    }
  }
  m.ex = ex;
}

function petal(m, F, Wd, prof, cup, nu, shade, ao0 = 0.7, floor = -1e9) {
  const v0 = m.n,
    i0 = m.ni,
    nv = F.length - 1,
    row = nu + 1;
  for (let j = 0; j < nv; j++) {
    const t = j / nv,
      f = F[j],
      w = Wd * prof(t);
    for (let i = 0; i <= nu; i++) {
      const s = (i / nu) * 2 - 1,
        x = s * w * (1 - 0.12 * cup * s * s),
        y = cup * Math.max(w, Wd * 0.5 * (1 - t)) * (s * s * 0.75 + Math.abs(s) * 0.25) * (1 - 0.35 * t);
      const q = madd(madd(f.p, f.S, x), f.N, y);
      shade(t, Math.abs(s));
      V(m, q[0], Math.max(floor, q[1]), q[2], 0.5 + 0.5 * s, t, col, 1, mix(ao0, 1, ss(0, 0.55, t)));
    }
  }
  const f = F[nv];
  shade(1, 0);
  const tip = V(m, f.p[0], Math.max(floor, f.p[1]), f.p[2], 0.5, 1, col);
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * row + i;
      m.quad(a, a + 1, a + row + 1, a + row);
    }
  const a = v0 + (nv - 1) * row;
  for (let i = 0; i < nu; i++) m.tri(a + i, a + i + 1, tip);
  m.smooth(v0, i0);
}

function bloom(m, b, C, U) {
  const { W, cv, deck } = C,
    r = makeRng(b.seed * 5 + 1),
    R = b.R;
  const X = norm(cross(U, [0.3, 0, 1])),
    Z = cross(X, U);
  const dir = (az, el) => {
    const c = Math.cos(el),
      ca = Math.cos(az) * c,
      sa = Math.sin(az) * c,
      e = Math.sin(el);
    return [0, 1, 2].map((k) => X[k] * ca + Z[k] * sa + U[k] * e);
  };
  const c = [b.x, W + b.lift, b.z],
    at = (az, d, h) => madd(madd(c, dir(az, 0), d), U, h * R);
  const op = clamp(0.35 + 0.65 * ss(0.4, 1, b.open));
  const ground = (x, z) => W + Math.max(0.003, deck.max(x, z, 0.02) + 0.004);
  const spine = (p, az, L, e0, e1, n, pw = 1.2, sw = 0, lift = 0) => {
    const P = [p];
    let q = p;
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      q = madd(q, dir(az + sw * t, mix(e0, e1, t ** pw)), L / n);
      const g = ground(q[0], q[2]) + lift;
      if (q[1] < g) q[1] = g;
      P.push(q);
    }
    return P;
  };
  const a0 = r() * TAU,
    rc = R * 0.24;
  m.ex = [4, 0.3, r(), 0.35];
  tube(
    m,
    [at(0, 0, -0.35), at(0, 0, -0.08), at(0, 0, 0.06), at(0, 0, 0.13), at(0, 0, 0.15)],
    (t) => [0.006, rc * 0.8, rc * 1.15, rc * 0.9, 0.002][Math.round(t * 4)],
    10,
    [0.07, 0.07, 0.03],
    [0.3, 0.15, 0.03],
    0.8,
  );
  const lance = (pk, pt) => (t) =>
    t < pk ? 0.28 + 0.72 * Math.sin((t / pk) * 1.5708) ** 0.8 : Math.max(0, 1 - ((t - pk) / (1 - pk)) ** pt) ** 0.75;
  for (let i = 0; i < 4; i++) {
    const az = a0 + (i * TAU) / 4 + gv(r, 0.08),
      L = R * r.range(1.12, 1.2);
    m.ex = [4, 0.3, r(), 0.3];
    const F = frames(spine(at(az, rc * 0.6, -0.1), az, L, -0.05, 0.1 + gv(r, 0.04), 8), U, gv(r, 0.08), gv(r, 0.15));
    const g = scale([0.05, 0.075, 0.02], r.range(0.85, 1.1));
    petal(
      m,
      F,
      L * 0.24,
      lance(0.35, 1.5),
      0.12,
      4,
      (t, s) => {
        setc(g, mix3(g, cv.deep, 0.45), 0.5 * (1 - s) * t);
      },
      0.75,
    );
  }
  const whorls = [
    [8, 1.05, 0.1, 0.62],
    [8, 0.95, 0.4, 1.05],
    [7, 0.8, 0.7, 1.4],
    [7, 0.62, 0.95, 1.6],
  ];
  const pink = cv.deep[0] - cv.deep[1] > 0.14;
  const deep = pink ? [0.34, 0.15, 0.19] : mix3(cv.deep, [0.34, 0.3, 0.2], 0.5),
    pale = pink ? [0.37, 0.27, 0.28] : [0.37, 0.355, 0.32];
  whorls.forEach(([n, len, e0, e1], w) => {
    const lev = w / 3;
    for (let i = 0; i < n; i++) {
      const az = a0 + 0.39 + ((i + w * 0.5) / n) * TAU + gv(r, 0.07),
        L = R * len * r.range(0.93, 1.06);
      const cl = (1 - op) * 0.9,
        s0 = mix(e0, 1.15, cl) + gv(r, 0.06),
        s1 = mix(e1, 1.9, cl * 0.8) + gv(r, 0.1);
      const F = frames(
        spine(
          at(az, rc * mix(0.8, 1.3, lev), 0.04 + lev * 0.12),
          az,
          L,
          s0,
          s1,
          9,
          1.3,
          gv(r, 0.06),
          R * (0.07 + 0.04 * w),
        ),
        dir(az, s0 + 1.57),
        gv(r, 0.1),
        gv(r, 0.18),
      );
      m.ex = [4, 0.3, r(), 0.6];
      const val = r.range(0.93, 1.04),
        mid = mix3(pale, deep, clamp(0.25 + lev * 0.7 + gv(r, 0.12))),
        tipc = mix3(pale, deep, lev * 0.5);
      petal(
        m,
        F,
        L * mix(0.29, 0.32, lev) * r.range(0.94, 1.06),
        lance(0.45, 2.1),
        mix(0.5, 0.75, lev) * r.range(0.85, 1.15),
        6,
        (t, s) => {
          setc([0.33, 0.25, 0.1], mid, ss(0, 0.3, t));
          toc(tipc, ss(0.35, 1, t) * 0.8 + s * 0.15 * t);
          const k = val * (0.62 + 0.38 * ss(0, 0.6, t)) * (1 - 0.06 * (1 - s));
          col[0] *= k;
          col[1] *= k;
          col[2] *= k;
        },
        0.6,
      );
    }
  });
  m.ex = [4, 0.3, r(), 0.4];
  const ns = 64;
  for (let i = 0; i < ns; i++) {
    const f = i / ns,
      az = i * GOLD,
      o = at(az, rc * mix(1.05, 0.35, f), 0.16),
      L = R * mix(0.42, 0.28, f) * r.range(0.85, 1.1);
    const el = mix(0.95, 1.4, f),
      tg = dir(az + 1.5708, 0),
      wd = R * 0.035;
    const p1 = madd(o, dir(az, el), L * 0.55),
      p2 = madd(p1, dir(az, el + r.range(0.5, 1.0)), L * 0.5),
      v = m.n,
      i0 = m.ni;
    const c0 = [0.32, 0.16, 0.03],
      c1 = [0.42, 0.29, 0.05];
    for (const sg of [-1, 1]) {
      const q = madd(o, tg, sg * wd);
      V(m, q[0], q[1], q[2], 0.5 + sg * 0.4, 0, c0, 0.7, 0.7);
    }
    for (const sg of [-1, 1]) {
      const q = madd(p1, tg, sg * wd);
      V(m, q[0], q[1], q[2], 0.5 + sg * 0.4, 0.5, c1, 0.9, 0.9);
    }
    V(m, p2[0], p2[1], p2[2], 0.5, 1, c1, 1.05);
    m.quad(v, v + 1, v + 3, v + 2);
    m.tri(v + 2, v + 3, v + 4);
    m.smooth(v, i0);
  }
}

function bud(m, b, C) {
  const r = makeRng(b.seed * 3 + 7),
    L = b.R * 2.8,
    a = r() * TAU,
    U = norm([Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45]);
  const c = [b.x, C.W + Math.max(b.lift, deckTop(C, b) + 0.002), b.z];
  m.ex = [4, 0.3, r(), 0.3];
  const P = [];
  for (let i = 0; i <= 8; i++) P.push(madd(c, U, mix(-0.3, 1, i / 8) * L));
  const v0 = m.n,
    seg = 12;
  tube(
    m,
    P,
    (t) => {
      const u = clamp(mix(-0.3, 1, t));
      return t < 0.2 ? 0.005 : Math.max(0.0015, L * 0.3 * Math.sin(Math.PI * (0.1 + 0.9 * u) ** 0.75) ** 0.9);
    },
    seg,
    [0.05, 0.04, 0.02],
    [0.045, 0.065, 0.022],
    0.95,
  );
  for (let i = v0; i < m.n; i++) {
    const j = i - v0,
      t = ((j / seg) | 0) / 8,
      o = i * 20;
    if (j % 3 === 0 && t > 0.55) for (let k = 0; k < 3; k++) m.d[o + 8 + k] = mix(m.d[o + 8 + k], C.cv.deep[k], 0.3);
  }
}
const deckTop = (C, b) => Math.min(0.04, C.deck.max(b.x, b.z, 0.02));

function contain(m, v0, x, z, valid) {
  for (let tries = 0; tries < 12; tries++) {
    let out = false;
    for (let i = v0; i < m.n; i++)
      if (!valid(m.d[i * 20], m.d[i * 20 + 2])) {
        out = true;
        break;
      }
    if (!out) return;
    for (let i = v0; i < m.n; i++) {
      const o = i * 20;
      m.d[o] = x + (m.d[o] - x) * 0.92;
      m.d[o + 2] = z + (m.d[o + 2] - z) * 0.92;
    }
  }
}

const BAY = [
  [0.2, -1.78, 0.18, '', 0, 0],
  [-0.08, -2.12, 0.165, '', 0, 0],
  [0.46, -1.6, 0.17, '', 0, 0],
  [0.08, -1.52, 0.15, '', 0, 0.8],
  [0.1, -2.4, 0.14, 'lift', 0, 0],
  [0.4, -1.98, 0.155, 'cup', 0, 0],
  [-0.3, -1.86, 0.15, 'lift', 0, 0],
  [0.0, -1.8, 0.14, 'tilt', 0, 0],
  [0.62, -1.8, 0.125, 'lift', 0, 0],
  [0.3, -1.66, 0.125, 'tilt', 0, 0],
  [-0.36, -2.24, 0.125, 'cup', 0, 0],
  [-0.18, -1.6, 0.11, 'lift', 0.9, 0],
  [0.72, -1.46, 0.11, '', 0.85, 0],
  [-0.16, -2.5, 0.1, 'cup', 0.4, 0],
  [0.36, -1.36, 0.12, 'lift', 0, 0],
  [-0.52, -2.02, 0.11, 'lift', 0, 0],
  [0.58, -1.24, 0.13, 'cup', 0, 0],
];
function bay(m, env, C) {
  const W = C.W,
    valid = (x, z) => env.pool(x, z) < -0.08 && env.ground(x, z) < W - 0.03;
  if (!env.pool || !valid(0.2, -1.85)) return;
  const r = makeRng(8123),
    c = { x: 0.2, y: Math.max(W - 1, env.ground(0.2, -1.85) - 0.02), z: -1.85 };
  const blooms = [
    { type: 'bloom', x: 0.08, z: -2.02, R: 0.105, seed: 4411, open: 1 },
    { type: 'bloom', x: 0.5, z: -1.7, R: 0.092, seed: 977, open: 0.85 },
  ];
  const buds = [{ type: 'bud', x: -0.2, z: -2.06, R: 0.03, seed: 613, lift: 0.004 }];
  const pads = BAY.map(([x, z, R, form, young, old], i) => ({
    x,
    z,
    R,
    R0: R,
    form,
    young,
    old,
    seed: 900 + i * 37,
    yaw: Math.atan2(z - c.z, x - c.x) + gv(r, 0.7),
    age: young ? 0.12 : old ? 1 : r.range(0.35, 0.8),
    gain: 1.2,
    val: 1.2,
    face: form === 'lift' ? 1.75 + gv(r, 0.7) : form === 'tilt' ? -1.4 + gv(r, 0.8) : null,
  }));
  const over = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < (a.R + b.R) * 1.02;
  pads.forEach((p, i) => {
    p.below = pads
      .slice(0, i)
      .filter((o) => over(o, p))
      .reverse();
    p.above = pads.slice(i + 1).filter((o) => over(o, p));
  });
  const K = { ...C, blooms, anchors: [], cv: { deep: [0.33, 0.16, 0.18] } };
  m.ex = [PAD_MODE + 0.95, 0.5, 0.5, 0];
  for (const b of [...blooms, ...pads.filter((_, i) => i % 3 === 0)]) {
    const P = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4,
        e = t * t * (3 - 2 * t),
        q = 1 - (1 - t) ** 3;
      P.push([mix(c.x, b.x, q), mix(c.y, W - 0.004, e * e), mix(c.z, b.z, q)]);
    }
    tube(m, P, () => 0.005, 4, [0.05, 0.035, 0.025], [0.07, 0.035, 0.025]);
  }
  for (const p of pads) {
    const w0 = m.n;
    pad(m, p, K);
    contain(m, w0, p.x, p.z, valid);
  }
  shadeUnder(m, pads, blooms);
  for (const b of blooms) {
    b.lift = Math.min(0.03, Math.max(0, C.deck.max(b.x, b.z, b.R * 0.35) - 0.004)) + b.R * 0.02;
    bloom(m, b, K, norm([0, 1, 0.12]));
  }
  for (const b of buds) bud(m, b, K);
}

function shadeUnder(m, pads, blooms) {
  for (const p of pads) {
    const ab = [...p.above, ...blooms.filter((f) => Math.hypot(f.x - p.x, f.z - p.z) < p.R + f.R * 1.4)];
    if (!ab.length) continue;
    for (let i = p.v0; i < p.v1; i++) {
      const o = i * 20;
      let k = 1;
      for (const a of ab) {
        const d = Math.hypot(m.d[o] - a.x, m.d[o + 2] - a.z) / a.R;
        if (d < 1.4) k = Math.min(k, 0.62 + 0.38 * ss(0.85, 1.4, d));
      }
      m.d[o + 8] *= 0.5 + 0.5 * k;
      m.d[o + 9] *= 0.5 + 0.5 * k;
      m.d[o + 10] *= 0.5 + 0.5 * k;
      m.d[o + 11] *= k;
    }
  }
}

export function lilies(build) {
  if (!ON) return build;
  return (B, S) => {
    rec = null;
    build(B, S);
    const K = rec;
    rec = null;
    if (!K || B.site || !B.marks.leaf) return;
    const m = B.leaf,
      [v0, i0] = B.marks.leaf,
      A = B.F.anchors.slice(B.a0);
    B.undo(m, [v0, i0]);
    B.w(m, 0, 0);
    const deck = deckOf(B.F, K.W);
    deck.n++;
    const r = makeRng((S.seed | 0) * 13 + 5);
    const isPad = (b) => b.type === 'pad' || b.type === 'dying';
    const blooms = K.live.filter((b) => b.type === 'bloom');
    const C = { ...K, deck, blooms, anchors: A.filter((a) => a.kind === 'pad').map((a) => a.pos) };
    const pads = K.live
      .filter(isPad)
      .map((b) => ({
        x: b.x,
        z: b.z,
        R: b.R,
        R0: b.R,
        seed: b.seed,
        yaw: b.yaw,
        age: b.age,
        c: b.c,
        src: b,
        young: 0,
        old: 0,
        form: '',
      }));
    const bySize = pads
      .slice()
      .sort((a, b) => a.R / K.meanR + hash(a.seed, 1, 2) * 0.35 - (b.R / K.meanR + hash(b.seed, 1, 2) * 0.35));
    const nY = Math.max(1, Math.round(pads.length * 0.11));
    bySize.forEach((p, i) => {
      const q = makeRng(p.seed + 77);
      const anchored = C.anchors.some((a) => Math.hypot(a[0] - p.x, a[2] - p.z) < p.R0 * 0.4);
      if (i < nY) {
        p.young = q.range(0.75, 1);
        p.age = q.range(0.05, 0.2);
        p.R = Math.min(p.R, K.meanR * q.range(0.55, 0.75));
      } else if (i < nY * 1.7) {
        p.young = q.range(0.25, 0.45);
        p.age = 0.25;
        p.R *= q.range(0.8, 0.95);
      } else {
        p.age = clamp(0.35 + 0.6 * (i / pads.length) * 0.6 + p.age * 0.4 - 0.1);
        p.R *= anchored ? q.range(1.0, 1.1) : q.range(0.9, 1.22);
      }
      if (p.src.edge) p.R = Math.min(p.R, p.R0);
    });
    if (deck.old < 2 && deck.n % 2 === 1) {
      const cand = pads
        .filter((p) => !p.young && p.R > K.meanR * 0.8)
        .map((p) => [
          pads.reduce((s, o) => s + (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < (o.R + p.R) * 0.9 ? 1 : 0), 0) +
            (blooms.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < f.R * 2) ? 5 : 0),
          p,
        ])
        .sort((a, b) => a[0] - b[0]);
      if (cand[0]) {
        cand[0][1].old = deck.old ? 0.75 : 0.9;
        cand[0][1].age = 1;
        deck.old++;
      }
    }
    pads.forEach((p) => {
      p.ride =
        (p.old ? -9 : 0) -
        p.age +
        hash(p.seed, 4, 4) * 0.8 +
        (C.anchors.some((a) => Math.hypot(a[0] - p.x, a[2] - p.z) < p.R0 * 0.4) ? -2 : 0);
    });
    pads.sort((a, b) => a.ride - b.ride);
    const over = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < (a.R + b.R) * 1.02;
    let nT = 0;
    pads.forEach((p, i) => {
      p.below = pads
        .slice(0, i)
        .filter((o) => over(o, p))
        .reverse();
      p.above = pads.slice(i + 1).filter((o) => over(o, p));
      const u = r();
      if (p.old) p.form = '';
      else if (p.below.length && !p.above.length && u < 0.5 && nT < Math.ceil(pads.length * 0.14)) {
        p.form = 'tilt';
        nT++;
      } else if (u < 0.38 || (p.below.length > 1 && u < 0.55)) p.form = 'lift';
      else if (u < 0.7 && p.below.length) p.form = 'cup';
    });
    for (const b of K.live) {
      if (deck.get(b.x, b.z) > -0.5 || (b.type !== 'bloom' && b.seed % 3)) continue;
      m.ex = [PAD_MODE + 0.95, 0.5, 0.5, 0];
      const c = b.c,
        P = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4,
          e = t * t * (3 - 2 * t);
        const q = 1 - (1 - t) ** 3;
        P.push([mix(c.x, b.x, q), mix(c.y, K.W - 0.004, e * e), mix(c.z, b.z, q)]);
      }
      tube(m, P, () => (b.type === 'bloom' ? 0.007 : 0.004), 4, [0.05, 0.035, 0.025], [0.07, 0.035, 0.025]);
    }
    for (const p of pads) {
      const w0 = m.n;
      pad(m, p, C);
      if (p.src.edge) contain(m, w0, p.x, p.z, K.F.valid);
    }
    shadeUnder(m, pads, blooms);
    for (const b of K.live) {
      if (isPad(b)) continue;
      const w0 = m.n;
      if (b.type === 'bloom') {
        const a = A.find((q) => q.kind === 'bloom' && Math.hypot(q.pos[0] - b.x, q.pos[2] - b.z) < b.R * 0.3);
        bloom(m, b, C, a ? a.up : [0, 1, 0]);
      } else bud(m, b, C);
      if (b.edge) contain(m, w0, b.x, b.z, K.F.valid);
    }
    if (deck.n === 4 && B.env.heroes) bay(m, B.env, C);
    const post = B.F.post;
    if (!post) return;
    const n = m.n - v0,
      keep = new Float32Array(n * 4),
      REF = [0.025, 0.05, 0.016];
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * 20;
      for (let k = 0; k < 4; k++) keep[i * 4 + k] = m.d[o + 8 + k];
      if (m.d[o + 16] >= PAD_MODE) {
        m.d[o + 8] = REF[0];
        m.d[o + 9] = REF[1];
        m.d[o + 10] = REF[2];
      }
    }
    B.F.post = (mm, a, mat, BB) => {
      post(mm, a, mat, BB);
      if (BB !== B || mm !== m) return;
      B.F.post = post;
      for (let i = 0; i < n; i++) {
        const o = (v0 + i) * 20;
        if (m.d[o + 16] < PAD_MODE) continue;
        const g = clamp(m.d[o + 9] / REF[1], 0.4, 1.5);
        for (let k = 0; k < 3; k++) m.d[o + 8 + k] = clamp(keep[i * 4 + k] * g);
      }
    };
  };
}
