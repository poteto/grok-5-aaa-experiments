export const CARRY = {
  inherit: 0.6,
  inheritKick: 0.25,
  dvMax: 1.0,
  upMax: 0.5,
  g: 9.81,
  drag: 1.0,
  maxLife: 0.9,
  kickLift: 0.03,
  still: 0.004,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const soft = (v, m) => m * Math.tanh(v / m);
const xp = (M, o, p) => [
  M[o] * p[0] + M[o + 4] * p[1] + M[o + 8] * p[2] + M[o + 12],
  M[o + 1] * p[0] + M[o + 5] * p[1] + M[o + 9] * p[2] + M[o + 13],
  M[o + 2] * p[0] + M[o + 6] * p[1] + M[o + 10] * p[2] + M[o + 14],
];

export function checksum(B) {
  let s = 0;
  for (let i = 0; i < B.head.length; i += 7) s = (s * 31 + B.head[i]) >>> 0;
  return s;
}

export function decode(B) {
  const out = new Array(B.N);
  for (let i = 0; i < B.N; i++) {
    const off = B.head[3 * i],
      w = B.head[3 * i + 1],
      h = B.head[3 * i + 2],
      n = w >>> 16,
      P = new Float32Array(3 * n);
    let x = 0,
      y = 0,
      z = 0;
    for (let k = 0; k < n; k++) {
      x = (x + B.dx[off + k]) & 65535;
      y = (y + B.dy[off + k]) & 65535;
      z = (z + B.dz[off + k]) & 65535;
      P[3 * k] = B.lo[0] + (x / 65535) * B.ext[0];
      P[3 * k + 1] = B.lo[1] + (y / 65535) * B.ext[1];
      P[3 * k + 2] = B.lo[2] + (z / 65535) * B.ext[2];
    }
    out[i] = { f0: w & 0xffff, cls: (h >>> 16) & 3, src: (h >>> 18) & 7, P };
  }
  return out;
}

function sourcePoses(S) {
  const nb = S.bones.length,
    X = S.xf,
    cache = new Map();
  return (t) => {
    const key = Math.round(t * 120);
    let M = cache.get(key);
    if (M) return M;
    M = new Float32Array(16 * S.nb);
    const f = clamp((key / 120 - S.t0) * S.hz, 0, S.n - 1.001),
      i = Math.floor(f),
      u = f - i;
    for (let j = 0; j < nb; j++) {
      const o = (i * nb + j) * 7,
        p = o + nb * 7,
        L = (k) => X[o + k] + (X[p + k] - X[o + k]) * u,
        b = 16 * S.bones[j];
      let x = L(0),
        y = L(1),
        z = L(2),
        w = L(3);
      const l = 1 / Math.hypot(x, y, z, w);
      x *= l;
      y *= l;
      z *= l;
      w *= l;
      M[b] = 1 - 2 * (y * y + z * z);
      M[b + 1] = 2 * (x * y + z * w);
      M[b + 2] = 2 * (x * z - y * w);
      M[b + 4] = 2 * (x * y - z * w);
      M[b + 5] = 1 - 2 * (x * x + z * z);
      M[b + 6] = 2 * (y * z + x * w);
      M[b + 8] = 2 * (x * z + y * w);
      M[b + 9] = 2 * (y * z - x * w);
      M[b + 10] = 1 - 2 * (x * x + y * y);
      M[b + 12] = L(4);
      M[b + 13] = L(5);
      M[b + 14] = L(6);
      M[b + 15] = 1;
    }
    cache.set(key, M);
    return M;
  };
}

function yawOf(M, o) {
  const x = M[o] + M[o + 10],
    z = M[o + 2] - M[o + 8];
  return Math.atan2(z, x);
}

export function riseTimes(hAt, levels, span = 3.5) {
  const dt = 1 / 60;
  let lo = 1e9,
    tLo = 0;
  const H = [];
  for (let t = 0; t <= span; t += dt) H.push(hAt(t));
  for (let i = 0; i < H.length && i * dt < 1.5; i++)
    if (H[i] < lo) {
      lo = H[i];
      tLo = i;
    }
  if (lo > -0.05) return null;
  const out = [];
  let i = tLo;
  for (const L of levels) {
    while (i < H.length - 1 && H[i] < L) i++;
    if (H[i] < L) return out.length ? out : null;
    const a = H[Math.max(0, i - 1)],
      u = H[i] > a ? clamp((L - a) / (H[i] - a), 0, 1) : 1;
    out.push((Math.max(0, i - 1) + u) * dt);
  }
  return out;
}

function timeMap(a, b) {
  if (!a || !b) return (t) => t;
  const n = Math.min(a.length, b.length);
  if (!n || a.slice(0, n).every((t, i) => Math.abs(t - b[i]) < 0.05)) return (t) => t;
  const A = [0],
    Bm = [0];
  for (let i = 0; i < n; i++) {
    const da = a[i] - A[i],
      db = clamp(b[i] - Bm[i], da * 0.5, da * 1.8);
    A.push(a[i]);
    Bm.push(Bm[i] + db);
  }
  return (t) => {
    for (let i = 0; i < n; i++)
      if (t <= A[i + 1]) return Bm[i] + ((t - A[i]) / (A[i + 1] - A[i])) * (Bm[i + 1] - Bm[i]);
    return Bm[n] + (t - A[n]);
  };
}

export function carry(B, S, live, opt = {}) {
  const K = { ...CARRY, ...opt };
  if (!S || S.N !== B.N || S.total !== B.total || S.sum !== checksum(B)) return null;
  if (live.mats(live.t).length < 16 * S.nb) return null;
  const T = decode(B),
    dt = B.step / B.hz,
    src = sourcePoses(S);
  const lc = new Map(),
    dst = (t) => {
      const k = Math.round(t * 120);
      let m = lc.get(k);
      if (!m) lc.set(k, (m = Float32Array.from(live.mats(live.t + k / 120))));
      return m;
    };
  const toW = (O, d, x, y, z) => [O[0] + x * d[0] - z * d[1], O[1] + y, O[2] + x * d[1] + z * d[0]];
  const W0 = (x, y, z) => toW(B.O, B.dir, x, y, z),
    W1 = (x, y, z) => toW(live.O, live.dir, x, y, z);
  const d1 = live.dir,
    O1 = live.O;
  const G = S.g,
    g0 = (x, z) => {
      const fx = clamp((x - G.x) / G.c, 0, G.n - 1.001),
        fz = clamp((z - G.z) / G.c, 0, G.n - 1.001),
        i = Math.floor(fx),
        j = Math.floor(fz),
        u = fx - i,
        v = fz - j,
        q = j * G.n + i;
      return (G.h[q] * (1 - u) + G.h[q + 1] * u) * (1 - v) + (G.h[q + G.n] * (1 - u) + G.h[q + G.n + 1] * u) * v;
    };
  const gc = new Map(),
    g1 = (x, z) => {
      const i = Math.round(x * 50),
        j = Math.round(z * 50),
        k = (i + 50000) * 100000 + j + 50000;
      let h = gc.get(k);
      if (h === undefined) gc.set(k, (h = live.ground(i / 50, j / 50)));
      return h;
    };
  const base = Math.atan2(d1[1], d1[0]) - Math.atan2(B.dir[1], B.dir[0]),
    cb = Math.cos(base),
    sb = Math.sin(base);
  const ref = (p) => {
    const x = p[0] - B.O[0],
      z = p[2] - B.O[2];
    return [O1[0] + x * cb - z * sb, O1[1] + p[1] - B.O[1], O1[2] + x * sb + z * cb];
  };
  let worst = 0;
  for (let t = 0.9; t <= 1.9; t += 0.05)
    for (const [b, p] of [
      [S.hb, S.head],
      [S.cb, S.chest],
      [0, S.hip],
    ]) {
      const a = ref(xp(src(t), 16 * b, p)),
        c = xp(dst(t), 16 * b, p);
      worst = Math.max(worst, Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]));
    }
  if (worst < (K.gate ?? K.still)) return { tracks: null, info: { worst: +worst.toFixed(3) } };
  const LV = [-0.08, 0.04, 0.16];
  const hLive = (t) => {
    const p = xp(dst(t), 16 * S.hb, S.head);
    return p[1] - g1(p[0], p[2]);
  };
  const r1 = riseTimes(hLive, LV),
    map0 = timeMap(S.rise, r1);
  let last = 0;
  for (const q of T) if (q.src) last = Math.max(last, B.t0 + q.f0 / B.hz);
  const knee = r1 ? map0(S.rise[1]) : 1.2,
    end = map0(last),
    lim = isFinite(live.shake) ? live.shake - 0.15 : 1e9;
  const press = end > lim && lim > knee + 0.2 ? Math.max(0.5, (lim - knee) / (end - knee)) : 1;
  const map =
    press < 1
      ? (t) => {
          const u = map0(t);
          return u > knee ? knee + (u - knee) * press : u;
        }
      : map0;
  const yc = new Map();
  const yaw = (t, u, b) => {
    const hb = b === S.hb ? S.hb : S.cb,
      key = Math.round(t * 30) * 2 + (hb === S.hb ? 1 : 0);
    let y = yc.get(key);
    if (y !== undefined) return y;
    let c = 0,
      s = 0;
    for (let k = -2; k <= 2; k++) {
      const a = yawOf(dst(u + k * 0.04), 16 * hb) - yawOf(src(t + k * 0.04), 16 * hb);
      c += Math.cos(a);
      s += Math.sin(a);
    }
    yc.set(key, (y = Math.atan2(s, c)));
    return y;
  };
  const info = {
    worst: +worst.toFixed(3),
    rise: r1 ? r1.map((v) => +v.toFixed(2)) : null,
    press: +press.toFixed(2),
    moved: 0,
    longer: 0,
    shorter: 0,
  };
  const maxN = Math.round(K.maxLife / dt) + 1,
    e1 = Math.exp(-K.drag * dt);
  const out = new Array(T.length);
  for (let i = 0; i < T.length; i++) {
    const q = T[i],
      b = S.bone[i];
    if (!q.src || b === 255) {
      out[i] = q;
      continue;
    }
    const P = q.P,
      n = P.length / 3,
      t = B.t0 + q.f0 / B.hz;
    const f1 = Math.max(0, Math.round((map(t) - B.t0) * B.hz)),
      u = B.t0 + f1 / B.hz;
    const A = src(t),
      o = 16 * b,
      p0 = W0(P[0], P[1], P[2]);
    const dx = p0[0] - A[o + 12],
      dy = p0[1] - A[o + 13],
      dz = p0[2] - A[o + 14];
    const r = [
      A[o] * dx + A[o + 1] * dy + A[o + 2] * dz,
      A[o + 4] * dx + A[o + 5] * dy + A[o + 6] * dz,
      A[o + 8] * dx + A[o + 9] * dy + A[o + 10] * dz,
    ];
    const p1 = xp(dst(u), o, r);
    const kick = q.src === 2;
    const h0 = p0[1] - g0(p0[0], p0[2]),
      gy = g1(p1[0], p1[2]);
    if (kick) p1[1] = gy + clamp(p1[1] - gy, Math.min(h0, 0), h0 + K.kickLift);
    const an = yaw(t, u, b),
      c = Math.cos(an),
      s = Math.sin(an);
    const turn = (x, z) => [x * c - z * s, x * s + z * c];
    const a0 = xp(src(t - dt), o, r),
      a1 = xp(src(t + dt), o, r),
      b0 = xp(dst(u - dt), o, r),
      b1 = xp(dst(u + dt), o, r);
    const [vx, vz] = turn((a1[0] - a0[0]) / (2 * dt), (a1[2] - a0[2]) / (2 * dt)),
      vy = (a1[1] - a0[1]) / (2 * dt);
    const k = kick ? K.inheritKick : K.inherit;
    let dvx = k * ((b1[0] - b0[0]) / (2 * dt) - vx),
      dvy = k * ((b1[1] - b0[1]) / (2 * dt) - vy),
      dvz = k * ((b1[2] - b0[2]) / (2 * dt) - vz);
    const hl = Math.hypot(dvx, dvz);
    if (hl > 1e-6) {
      const m = soft(hl, K.dvMax) / hl;
      dvx *= m;
      dvz *= m;
    }
    dvy = kick ? 0 : soft(dvy, dvy > 0 ? K.upMax : K.dvMax);
    const pe = W0(P[3 * n - 3], P[3 * n - 2], P[3 * n - 1]),
      he = pe[1] - g0(pe[0], pe[2]);
    const falls = P[3 * n - 2] < P[3 * n - 5];
    const land = falls && (q.cls !== 1 || he < 0.06);
    const Q = [];
    let cut = false;
    for (let j = 0; j < n; j++) {
      const w = W0(P[3 * j], P[3 * j + 1], P[3 * j + 2]),
        [tx, tz] = turn(w[0] - p0[0], w[2] - p0[2]),
        e = (1 - Math.exp(-K.drag * j * dt)) / K.drag;
      const x = p1[0] + tx + dvx * e,
        y = p1[1] + w[1] - p0[1] + dvy * e,
        z = p1[2] + tz + dvz * e;
      Q.push(x, y, z);
      if (land && j >= 2 && j < n - 1 && y < Q[3 * j - 2] && y - g1(x, z) <= he) {
        cut = true;
        break;
      }
    }
    if (cut) info.shorter++;
    else if (land) {
      let x = Q[3 * n - 3],
        y = Q[3 * n - 2],
        z = Q[3 * n - 1];
      if (y - g1(x, z) > he + 0.01) {
        let ux = (x - Q[3 * n - 6]) / dt,
          uy = (y - Q[3 * n - 5]) / dt,
          uz = (z - Q[3 * n - 4]) / dt;
        uy -= 0.5 * K.g * dt;
        const cap = q.cls === 1 ? Math.min(maxN, n + 6) : maxN;
        for (let j = n; j < cap; j++) {
          const tv = -K.g / K.drag,
            f = (1 - e1) / K.drag;
          x += ux * f;
          z += uz * f;
          y += tv * dt + (uy - tv) * f;
          ux *= e1;
          uz *= e1;
          uy = tv + (uy - tv) * e1;
          Q.push(x, y, z);
          if (uy < 0 && y - g1(x, z) <= he) break;
        }
        info.longer++;
      }
    }
    const R = new Float32Array(Q.length);
    for (let j = 0; j < Q.length; j += 3) {
      const x = Q[j] - O1[0],
        z = Q[j + 2] - O1[2];
      R[j] = x * d1[0] + z * d1[1];
      R[j + 1] = Q[j + 1] - O1[1];
      R[j + 2] = -x * d1[1] + z * d1[0];
    }
    out[i] = { f0: f1, cls: q.cls, src: q.src, P: R };
    info.moved++;
  }
  return { tracks: out, info };
}
