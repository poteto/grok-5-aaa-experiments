import { sat, mix, clamp, ss, G, hdh, hdn, wrapA, rng } from './util.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (a, t) => nrm(mad(a, t, -dot(a, t)));

function blur(a, r, n = 3) {
  for (let it = 0; it < n; it++) {
    const b = a.slice();
    for (let j = 1; j < a.length - 1; j++) {
      const w = Math.min(r, j, a.length - 1 - j);
      let s = 0;
      for (let k = -w; k <= w; k++) s += a[j + k];
      b[j] = s / (2 * w + 1);
    }
    a = b;
  }
  return a;
}
const blur3 = (P, r) => {
  const c = [0, 1, 2].map((k) =>
    blur(
      P.map((p) => p[k]),
      r,
    ),
  );
  return P.map((_, j) => [c[0][j], c[1][j], c[2][j]]);
};

export function shapeClaw({ pos, ang, arc, W, H, s, seed, broken, from, floor, gain = 1 }) {
  const N = W * H,
    M = W - 1,
    fin = new Float32Array(N * 3),
    hh = new Float32Array(N),
    wear = new Float32Array(N),
    share = new Float32Array(N),
    R = rng(seed);
  const P = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  let C = [],
    up = [0, 0, 0],
    sd = [0, 0, 0];
  const L = arc[H - 1];
  let jm = 0;
  while (jm < H - 1 && arc[jm] < L * from) jm++;
  for (let j = 0; j < H; j++) {
    let c = [0, 0, 0];
    for (let i = 0; i < M; i++) c = mad(c, P(j * W + i), 1 / M);
    C.push(c);
    if (j >= jm >> 1 && j < H * 0.8)
      for (let i = 0; i < M; i++) {
        const v = j * W + i,
          d = sub(P(v), c);
        up = mad(up, d, Math.cos(ang[v]));
        sd = mad(sd, d, Math.sin(ang[v]));
      }
  }
  C = blur3(C, 3);
  const T = C.map((_, j) => nrm(sub(C[Math.min(H - 1, j + 3)], C[Math.max(0, j - 3)])));
  const F = nrm(sub(C[H - 1], C[jm])),
    Up = perp(up, F),
    Sx = nrm(crs(F, Up)),
    sg = dot(Sx, sd) < 0 ? -1 : 1;
  const U = T.map((t) => perp(Up, t));
  const loc = (j, i) => {
    const d = sub(P(j * W + i), C[j]);
    return [sg * dot(d, Sx), dot(d, U[j])];
  };
  let top = [],
    bot = [],
    wid = [],
    mid = [];
  for (let j = 0; j < H; j++) {
    let a = 0,
      b = 0,
      l = 0,
      r = 0;
    for (let i = 0; i < M; i++) {
      const [x, y] = loc(j, i);
      a = Math.max(a, y);
      b = Math.max(b, -y);
      r = Math.max(r, x);
      l = Math.max(l, -x);
    }
    top.push(a);
    bot.push(b);
    wid.push((l + r) / 2);
    mid.push((r - l) / 2);
  }
  top = blur(top, 4);
  bot = blur(bot, 4);
  wid = blur(wid, 4);
  mid = blur(mid, 6);
  const E = (j) => (arc[j] - arc[jm]) / (L - arc[jm]);
  const h2 = hdh(2, s),
    e0 = 0.4 + 0.05 * R();
  const chips = [
    { e: e0, a: (R() - 0.5) * 0.5, r: 0.06 + 0.01 * R(), d: 0.16 },
    { e: e0 + 0.2 + 0.04 * R(), a: (R() - 0.5) * 0.6, r: 0.055 + 0.01 * R(), d: 0.18 },
    { e: e0 + 0.37 + 0.03 * R(), a: (R() - 0.5) * 0.6, r: 0.05, d: 0.16 },
  ];
  const flutes = [
    { a: 0.55, d: 0.6, w: 0.17, e1: 0.75, w0: 1 },
    { a: 1.08 + 0.25 * h2, d: 1.0, w: 0.25, e1: 0.92, w0: -1 },
    { a: 1.9, d: 0.85, w: 0.24, e1: 0.8, w0: -1 },
  ].map((q) => ({ ...q, d: q.d * (0.9 + 0.2 * R()), e0: 0.06 * R() }));
  const jr = Math.min(H - 1, jm + ((H - jm) >> 2)),
    colA = new Float32Array(W);
  for (let i = 0; i < M; i++) {
    const [x, y] = loc(jr, i);
    colA[i] = Math.atan2((x - mid[jr]) / (wid[jr] || 1), y / ((y > 0 ? top[jr] : bot[jr]) || 1));
  }
  colA[M] = colA[0];
  let kc = 0;
  for (let i = 0; i < M; i++) if (Math.abs(colA[i]) < Math.abs(colA[kc])) kc = i;
  const dirn = Math.sign(wrapA(colA[(kc + 1) % M] - colA[kc])) || 1;
  const nb = (kc + (colA[kc] * dirn > 0 ? M - 1 : 1)) % M;
  const at = (i) => {
    let d = (i - kc + M) % M;
    if (d > M / 2) d -= M;
    return d;
  };
  const c0 = (at(kc) + at(nb)) / 2;
  const ridge = new Int8Array(W),
    sideOf = new Int8Array(W);
  for (let i = 0; i < W; i++) {
    const d = at(i % M) - c0;
    sideOf[i] = Math.sign(d);
    if (Math.abs(d) < 1) ridge[i] = Math.sign(d);
  }
  for (let j = 0; j < H; j++) {
    const e = E(j),
      u = arc[j],
      A2 = top[j],
      B2 = bot[j],
      W2 = wid[j];
    const rad = 0.5 * (A2 + W2) + 1e-5;
    const k = ss(-0.2, 0.25, e) * ss(1, broken ? 0.7 : 0.86, e) * gain;
    const keel = ss(-0.05, 0.3, e);
    const xr = u / 0.11,
      ph0 = xr + 2.4 * hdn(xr * 0.2, s) + 0.9 * hdn(xr * 0.55, s + 0.11),
      ra = ss(0.45, 0.1, e);
    const wob = 0.1 * Math.sin(u * 7 + s * 9);
    for (let i = 0; i < W; i++) {
      const v = j * W + i,
        p = P(v),
        a = colA[i],
        fa = Math.abs(a),
        sn = Math.sin(a),
        cs = Math.cos(a);
      let r = 0,
        wr = 0.5 * keel * ss(0.22, 0.0, fa) * ss(0.15, 0.4, e);
      if (cs > 0) {
        const t = fa / (Math.PI / 2);
        r -= keel * 0.16 * Math.sin(Math.PI * Math.pow(t, 0.7)) ** 1.5;
      }
      for (const q of flutes) {
        const z = (fa - q.a - q.w0 * wob) / q.w;
        if (z > 3 || z < -3) continue;
        const f = ss(q.e0, q.e0 + 0.3, e) * ss(q.e1, q.e1 - 0.3, e) * q.d;
        r -= 0.2 * f * Math.exp(-2.4 * z * z);
        r += 0.04 * f * G(Math.abs(z), 1.4, 0.45);
        wr = Math.max(wr, 0.2 * f * G(Math.abs(z), 1.4, 0.5));
      }
      const ph = ph0 + 0.35 * Math.sin(a + s * 20) + 0.2 * Math.sin(2 * a + u * 4 + s * 7),
        fr = ph - Math.floor(ph);
      r += 0.025 * ra * (0.6 + 0.6 * hdh(Math.floor(ph), s + 0.2)) * (ss(0, 0.7, fr) * (1 - ss(0.7, 1, fr)) - 0.4);
      for (const q of chips) {
        const du = (e - q.e) / q.r,
          da = wrapA(a - q.a) / 0.7;
        if (du < -2.5 || du > 3.5 || Math.abs(da) > 2.5) continue;
        const z = du < 0 ? du : du / 1.5,
          c = Math.exp(-1.6 * (z * z + da * da));
        r -= q.d * c;
        wr = mix(wr, -1, ss(0.25, 0.7, c));
      }
      const d = r * rad * k;
      const q = mad(mad(p, U[j], d * cs * (cs > 0 ? 1 : Math.min(1, B2 / rad))), Sx, d * sn * sg);
      if (floor !== undefined && q[1] < floor) q[1] = Math.min(p[1], floor);
      fin[v * 3] = q[0];
      fin[v * 3 + 1] = q[1];
      fin[v * 3 + 2] = q[2];
      hh[v] = d;
      wear[v] = clamp(wr, -1, 1) * sat(k);
      share[v] = k;
    }
  }
  return { fin, hh, wear, ridge, sideOf, share };
}
