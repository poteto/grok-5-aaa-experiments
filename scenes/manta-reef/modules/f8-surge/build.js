import { Mesh, Rng, bake, frame, clamp, ss, dot, norm, rot, mix } from './geo.js';
import { fan } from './fan.js';
import { grown } from './grown.js';

const C = (u, v, l) => {
  const c = [2 ** u, 1, 2 ** v],
    k = (l * 0.5) / (0.2126 * c[0] + 0.7152 + 0.0722 * c[2]);
  return c.map((x) => x * k);
};
const FAM = {
  olive: [1.15, -2.1, 1.0],
  brown: [1.75, -1.8, 0.92],
  umber: [1.6, -1.6, 0.82],
  rust: [2.0, -2.0, 0.95],
  tan: [1.5, -1.9, 1.1],
  ochre: [1.7, -2.4, 1.1],
};
export const PAL = { tree: {}, fan: {} };
for (const k in FAM) {
  const [u, v, l] = FAM[k];
  PAL.tree[k] = [C(u, v, 0.11 * l), C(u, v, 0.22 * l), C(u - 0.15, v + 0.1, 0.31 * l)];
  PAL.fan[k] = [C(u, v, 0.04), C(u + 0.3, v, 0.16 * l), C(u + 0.1, v, 0.27 * l)];
}
PAL.bush = PAL.tree;

PAL.fan.umber2 = [C(2.6, -1.6, 0.03), C(3.0, -1.7, 0.12), C(2.8, -1.8, 0.2)];
PAL.fan.ochre2 = [C(2.0, -3.0, 0.04), C(2.2, -3.2, 0.2), C(2.0, -3.2, 0.32)];
PAL.fan.rust2 = [C(2.6, -2.2, 0.04), C(3.0, -2.3, 0.16), C(2.8, -2.4, 0.27)];

const SHAPES = [
  { wide: 1.0 },
  { wide: 0.88, spread: 1.15, core: 0.58, asym: 0.1, notch: 0.25, cleft: 0.35, nl: 5, lr: 1.15, trunk: 0.1 },
  { wide: 1.05, spread: 1.3, core: 0.55, asym: 0.2, notch: 0.42, nl: 6, lr: 1.1, trunk: 0.08, lean: 0.12 },
  { wide: 1.08, spread: 1.4, core: 0.48, asym: 0.1, notch: 0.3, cleft: 0.45, nl: 5, lr: 1.25, trunk: 0.08 },
  { wide: 1.18, spread: 1.5, core: 0.58, asym: 0.14, notch: 0.35, nl: 8, lr: 0.95, trunk: 0.05 },
  {
    wide: 0.95,
    spread: 1.15,
    core: 0.55,
    asym: 0.22,
    notch: 0.42,
    cleft: 0.3,
    nl: 5,
    lr: 1.2,
    trunk: 0.06,
    lean: 0.16,
  },
  {
    wide: 1.2,
    spread: 1.5,
    core: 0.52,
    asym: 0.16,
    notch: 0.4,
    cleft: 0.45,
    nl: 6,
    lr: 1.15,
    trunk: 0.05,
    lean: -0.08,
  },
  { wide: 1.08, spread: 1.35, core: 0.6, asym: 0.2, notch: 0.48, cleft: 0.25, nl: 7, lr: 1.05, trunk: 0.06, lean: 0.1 },
];

const GAIN = { tree: 1.0, bush: 1.0, fan: 1.0 };
const tone = (pal, k) => pal.map((c) => c.map((v) => v * k));

PAL.tree.rose = [C(2.3, -1.4, 0.11), C(2.5, -1.4, 0.22), C(2.2, -1.3, 0.32)];
PAL.tree.straw = [C(1.5, -2.3, 0.12), C(1.6, -2.5, 0.25), C(1.4, -2.4, 0.34)];
PAL.tree.moss = [C(1.1, -2.0, 0.1), C(1.2, -2.1, 0.2), C(1.2, -2.0, 0.28)];
PAL.tree.brick = [C(2.4, -2.2, 0.1), C(2.7, -2.3, 0.19), C(2.4, -2.2, 0.27)];
PAL.fan.straw2 = [C(1.4, -2.6, 0.04), C(1.5, -2.8, 0.2), C(1.3, -2.7, 0.31)];
PAL.fan.rose2 = [C(2.8, -1.6, 0.04), C(3.1, -1.6, 0.18), C(2.8, -1.6, 0.29)];

function reshape(g, R, k) {
  if (!k) return g;
  const h = g.h,
    flare = R.r(-0.22, 0.3) * k,
    tilt = R.r(0.12, 0.3) * k,
    ta = R.r(0, 6.28),
    tw = R.r(-0.7, 0.7) * k;
  const b1 = R.r(0.1, 0.22) * k,
    p1 = R.r(0, 6.28),
    b2 = R.r(0.06, 0.14) * k,
    p2 = R.r(0, 6.28),
    cx = Math.cos(ta),
    cz = Math.sin(ta);
  const W = (x, y, z, o) => {
    const u = clamp(y / h, 0, 1.2),
      w = ss(0.15, 0.75, u),
      a = Math.atan2(z, x);
    const s = 1 + w * (flare * (u - 0.45) * 1.6 + b1 * Math.cos(2 * a + p1) + b2 * Math.cos(3 * a + p2 + u * 2));
    const c = Math.cos(tw * w),
      sn = Math.sin(tw * w),
      X = (x * c - z * sn) * s,
      Z = (x * sn + z * c) * s;
    o[0] = X;
    o[2] = Z;
    o[1] = y + w * tilt * (X * cx + Z * cz) * 0.9;
    return o;
  };
  const M = g.M,
    o = [0, 0, 0];
  for (let i = 0; i < M.nv; i++) {
    W(M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2], o);
    M.P[i * 3] = o[0];
    M.P[i * 3 + 1] = o[1];
    M.P[i * 3 + 2] = o[2];
  }
  for (const n of g.nodes) if (n.lc) n.lc = W(n.lc[0], n.lc[1], n.lc[2], [0, 0, 0]);
  return g;
}

function layeredFan(R, q, lod, pal, sun) {
  const H = q.size,
    side = q.full || (R.n() < 0.5 ? -1 : 1),
    pitch = q.pitch || clamp(H * 0.015, 0.02, 0.032),
    tip = (q.tip || 0) * (q.dense || 1);
  const S0 = SHAPES[(q.shape ?? 0) % SHAPES.length],
    V2 = new Rng(Math.round(H * 977) + (q.v || 0) * 31 + 7);
  const body = q.body ?? 1,
    thick = 1;
  const g = fan(R, H, 1, pal, q.v, 0, sun, {
    pitch,
    tip,
    full: side,
    cup: 1,
    ...S0,
    lean: (S0.lean || 0) * side,
    wide: (q.wide || 1.15) * S0.wide,
    thick,
    body,
    ph: q.v || 0,
  });
  const M = g.M,
    main = M.nv;
  const node = (k, lc) => ({
    p: [0, H * 0.6, 0],
    root: [0, 0, 0],
    ax: [0, 1, 0],
    kind: 'fan',
    len: H,
    face: [0, 0, 1],
    limb: k,
    split: 1,
    lc,
    body,
  });
  g.nodes = [node(0, [0, H * 0.6, -0.1])];
  const S = [
    [0.72, -1, 0.45, 0.09, 0.4, 1.05],
    [0.55, 1, 0.5, 0.12, 0.45, 1.12],
    [0.4, -0.2, 0.25, 0.17, 0.25, 1.15],
    [0.66, 1, 0.3, -0.11, -0.4, 0.8],
  ]
    .slice(0, q.layers ?? 3)
    .map(([k, sd, sp, dz, yaw, tn]) =>
      q.shape ? [k * R.r(0.88, 1.12), sd, sp * R.r(0.8, 1.2), dz, yaw, tn] : [k, sd, sp, dz, yaw, tn],
    )
    .map(([k, sd, sp, dz, yaw, tn]) =>
      q.vary
        ? [k * V2.r(0.85, 1.15), V2.n() < 0.3 ? -sd : sd, sp * V2.r(0.7, 1.4), dz, yaw * V2.r(0.6, 1.5), tn]
        : [k, sd, sp, dz, yaw, tn],
    );
  const cover = [];
  S.forEach(([k, sd, splay, dz, yaw, tn], i) => {
    const sg = sd * side,
      h = H * k * R.r(0.94, 1.06);
    const sp = fan(R, h, 1, tone(pal, tn), (q.v + i + 1) % 4, 0, sun, {
      pitch: pitch * 1.1,
      tip,
      thick,
      body: body * 0.6,
      ph: i,
      full: Math.sign(sg),
      cup: dz > 0 ? 1 : -1,
      wide: 1.0 * S0.wide,
      spread: S0.spread,
      bare: 1,
      rib: H * 0.7,
    });
    const up = norm([sg * splay * R.r(0.9, 1.15), 1, dz * 1.6]),
      fw = rot([0, 0, 1], [0, 1, 0], -sg * yaw * R.r(0.8, 1.2));
    const xf = frame([sg * H * 0.02, H * 0.06, dz * H * 0.35], up, fw),
      b = M.nv;
    M.node = i + 1;
    M.append(sp.M, xf);
    M.node = 0;
    const c = xf.p(0, h * 0.6, 0);
    g.nodes.push(node(i + 1, c));
    if (dz > 0) cover.push([c[0], c[1], h * 0.42]);
    for (let m = b; m < M.nv; m++) {
      const x = M.P[m * 3],
        y = M.P[m * 3 + 1];
      M.A[m * 6 + 2] = clamp(
        Math.max(0, y) / H + 0.12 * Math.min(1, Math.abs(x) / H) * clamp(y / (0.3 * H), 0, 1),
        0,
        1,
      );
      M.A[m * 6 + 3] = 0.5 + (M.A[m * 6 + 3] - 0.5) * 0.4;
      M.A[m * 6] *= mix(0.5, 1.1, ss(0.15, 0.85, Math.hypot(x, y) / (h * 1.1))) * (dz < 0 ? 0.75 : 1);
    }
  });
  if (body >= 0.9 && S.length >= 2 && g.heads.length) {
    const R2 = new Rng(97 + (q.v || 0) * 13 + Math.round(H * 100));
    const pickH = [g.heads[Math.min(1, g.heads.length - 1)], g.heads[Math.max(0, g.heads.length - 2)]];
    pickH.forEach((hd, i) => {
      const dz = i ? -1 : 1,
        h = H * (i ? 0.4 : 0.36) * R2.r(0.9, 1.1),
        sg = hd.cx < 0 ? -1 : 1;
      const sp = fan(R2, h, 1, tone(pal, i ? 0.85 : 1.1), (q.v + i + 2) % 4, 0, sun, {
        pitch: pitch * 1.3,
        tip,
        full: sg,
        cup: dz,
        wide: 1.1,
        spread: 1.3,
        bare: 1,
        rib: H * 0.4,
        trunk: 0.04,
      });
      const ax = mix(hd.x, hd.cx, 0.35),
        ay = clamp(mix(hd.y, hd.cy, 0.35), H * 0.4, H * 0.6);
      const xf = frame([ax, ay, hd.z], norm([sg * 0.35, 1, dz * 0.55]), rot([0, 0, 1], [0, 1, 0], -sg * 0.5 * dz));
      const b = M.nv;
      M.node = 1 + i;
      M.append(sp.M, xf);
      M.node = 0;
      const c = xf.p(0, h * 0.6, 0);
      if (dz > 0) cover.push([c[0], c[1], h * 0.45]);
      for (let m = b; m < M.nv; m++) {
        const x = M.P[m * 3],
          y = M.P[m * 3 + 1];
        M.A[m * 6 + 2] = clamp(
          Math.max(0, y) / H + 0.12 * Math.min(1, Math.abs(x) / H) * clamp(y / (0.3 * H), 0, 1),
          0,
          1,
        );
        M.A[m * 6] *= mix(0.65, 1.1, ss(0, 0.8, Math.hypot(x - ax, y - ay) / h)) * (dz < 0 ? 0.8 : 1);
      }
    });
  }
  for (let m = 0; m < main; m++) {
    const x = M.P[m * 3],
      y = M.P[m * 3 + 1];
    let hid = 0;
    for (const [cx, cy, r] of cover) hid = Math.max(hid, 1 - ss(r * 0.5, r * 1.25, Math.hypot(x - cx, y - cy)));
    M.A[m * 6] *= mix(0.5, 1.1, ss(0.15, 0.9, Math.hypot(x, y) / H)) * (1 - 0.45 * hid);
    M.A[m * 6 + 3] = 0.5 + (M.A[m * 6 + 3] - 0.5) * 0.5;
  }
  g.P0 = M.P.slice(0, M.nv * 3);
  deepen(M, H, side, q, g.nodes, sun);
  g.bake = { dens: 0.75, ao: 0.6, sun: 0.6, flex: 0.45 };
  if (body) {
    const e0 = (q.off ?? 0) - (q.turn ?? 0),
      ex = -Math.sin(e0),
      ez = Math.cos(e0),
      w = 0.8;
    for (let m = 0; m < M.nv; m++) {
      const x = M.P[m * 3],
        y = M.P[m * 3 + 1],
        z = M.P[m * 3 + 2],
        r = Math.hypot(x, y, z) / H,
        across = (x * ez - z * ex) / H;
      M.A[m * 6 + 3] = 0.5 + 0.5 * clamp(ss(0.3, 1.0, r) * (0.6 + 0.4 * clamp(across * side * 2, -1, 1)), 0, 1);
      const d = norm([x / (H * 0.5) + ex * 0.3, ((y - H * 0.55) / (H * 0.5)) * 0.5 + 0.2, z / (H * 0.5) + ez * 0.3]);
      const g2 = norm([mix(M.G[m * 3], d[0], w), mix(M.G[m * 3 + 1], d[1], w), mix(M.G[m * 3 + 2], d[2], w)]);
      M.G[m * 3] = g2[0];
      M.G[m * 3 + 1] = g2[1];
      M.G[m * 3 + 2] = g2[2];
      M.A[m * 6 + 4] = 0.5 + 0.5 * Math.min(1, Math.max(body, q.form ? q.form * 2.2 : 0));
    }
    g.bake = { dens: 0.85, ao: 0.65, sun: 0.75, flex: 0.45 };
  }
  return g;
}

function deepen(M, H, side, q, nodes, sun) {
  const bd = q.body ?? 1,
    k = (q.depth ?? 1) * (1 + 0.3 * bd),
    turn = q.turn ?? 0,
    off = q.off ?? turn,
    wide = q.stretch ?? 1,
    ts = off < 0 ? -1 : 1;
  const R = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
  const C = nodes.map(() => ({ x: 0, y: 0, z: 0, n: 0, a: 0, b: 0, c: 0 }));
  for (let m = 0; m < M.nv; m++) {
    const c = C[M.Q[m]];
    c.x += M.P[m * 3];
    c.y += M.P[m * 3 + 1];
    c.z += M.P[m * 3 + 2];
    c.n++;
  }
  for (const c of C) {
    c.x /= c.n;
    c.y /= c.n;
    c.z /= c.n;
  }
  for (let m = 0; m < M.nv; m++) {
    const c = C[M.Q[m]],
      x = M.P[m * 3] - c.x,
      z = M.P[m * 3 + 2] - c.z;
    c.a += x * x;
    c.b += x * z;
    c.c += z * z;
  }
  const SP = [
    [1, 0, 0.45, 0.35, 0.9],
    [0.4, 0.08, -0.45, 0.35, 1.15],
    [0.0, 0.11, 0.45, -0.35, 1.18],
    [0.2, 0.14, -0.45, 0.3, 1.22],
    [0.55, -0.1, 0.45, 0.35, 0.72],
  ].map(([a, b, c, d, t]) => [a, b * (1 + 0.3 * bd), c, d, 1 + (t - 1) * (1 + 0.4 * bd)]);
  C.forEach((c, id) => {
    const th = 0.5 * Math.atan2(2 * c.b, c.a - c.c);
    c.ax = [Math.cos(th), Math.sin(th)];
    c.hw = Math.max(0.12 * H, 2 * Math.sqrt(Math.max(c.a, c.c) / c.n));
    const now = off - turn - th;
    let d = off * SP[id][0] - now;
    d = Math.atan2(Math.sin(2 * d), Math.cos(2 * d)) / 2;
    c.rot = id ? mix(turn, d, Math.min(1, k)) : d;
    const B = 12,
      sum = new Float32Array(B),
      cnt = new Float32Array(B);
    c.bin = (s) => clamp(((s / c.hw / 1.4) * 0.5 + 0.5) * (B - 1), 0, B - 1.001);
    c.sum = sum;
    c.cnt = cnt;
    c.B = B;
  });
  for (let m = 0; m < M.nv; m++) {
    const c = C[M.Q[m]];
    if (M.P[m * 3 + 1] < c.y - c.hw * 0.5) continue;
    const rx = M.P[m * 3] - c.x,
      rz = M.P[m * 3 + 2] - c.z,
      b = Math.round(c.bin(rx * c.ax[0] + rz * c.ax[1]));
    c.sum[b] += -rx * c.ax[1] + rz * c.ax[0];
    c.cnt[b]++;
  }
  C.forEach((c, id) => {
    const B = c.B,
      pr = Array.from(c.sum, (v, b) => (c.cnt[b] ? v / c.cnt[b] : NaN));
    for (let b = 0; b < B; b++)
      if (pr[b] !== pr[b]) {
        let j = 1;
        while (j < B && !(c.cnt[b - j] || c.cnt[b + j])) j++;
        pr[b] = c.cnt[b - j] ? c.sum[b - j] / c.cnt[b - j] : c.cnt[b + j] ? c.sum[b + j] / c.cnt[b + j] : 0;
      }
    const step = (2.8 * c.hw) / (B - 1),
      base = id ? off * SP[id][0] : off,
      nw = [0];
    for (let b = 1; b < B; b++) {
      const a = base - Math.atan((pr[b] - pr[b - 1]) / step);
      const lim = Math.abs(a) > 0.72 ? Math.sign(a) * (0.72 + (Math.abs(a) - 0.72) * 0.2) : a;
      nw.push(nw[b - 1] + Math.tan(clamp(base - lim, -1, 1)) * step);
    }
    const sh = pr[B >> 1] - nw[B >> 1];
    c.pr = pr;
    c.fix = pr.map((v, b) => nw[b] + sh - v);
  });
  const e0 = off - turn,
    ex = -Math.sin(e0),
    ez = Math.cos(e0);
  const zs = sun[0] * ex + sun[2] * ez < 0 ? -1 : 1,
    sx = sun[0] * ez - sun[2] * ex;
  const L = norm([(sx < 0 ? -1 : 1) * 0.8, 0.5, zs * 0.5]);
  const ph = (q.v || 0) * 1.7,
    K = new Float32Array(M.nv),
    T = new Float32Array(M.nv);
  let mean = 0,
    tm = 0;
  for (let m = 0; m < M.nv; m++) {
    const id = M.Q[m],
      c = C[id],
      [, dep, cup, tw, tn] = SP[id];
    const x0 = M.P[m * 3],
      y = M.P[m * 3 + 1],
      z0 = M.P[m * 3 + 2],
      up = ss(0.02 * H, 0.5 * H, y);
    const rx = x0 - c.x,
      rz = z0 - c.z,
      s = rx * c.ax[0] + rz * c.ax[1],
      w = -rx * c.ax[1] + rz * c.ax[0];
    const u = clamp(s / c.hw, -1.3, 1.3),
      v = clamp((y - c.y) / c.hw, -1.3, 1.3),
      a = u * 2.4 + ph + id * 1.3;
    const g0 = k * up * (2 * cup * u + tw * v + 0.25 * Math.cos(a)),
      gy = k * up * (tw * u + 0.4 * cup * v);
    const hold = (g) => (g * ts < 0 ? (id ? 0.6 : 0.3) : 0.8);
    const fb = c.bin(s),
      ib = fb | 0,
      ease = ss(0, 0.3 * H, y),
      fix =
        (mix(c.fix[ib], c.fix[ib + 1], fb - ib) -
          0.4 * (w - mix(c.pr[ib], c.pr[ib + 1], fb - ib)) * (1 - 0.6 * Math.min(1, bd))) *
        ease;
    const dw =
      fix +
      c.hw *
        k *
        up *
        (cup * (u * u - 0.25) * hold(cup * u) * 0.6 + tw * u * v * 0.4 + 0.06 * Math.sin(a) + 0.25 * cup * v * v);
    const ang = id ? mix(turn, c.rot, 0.4 + 0.6 * up) : turn;
    const lx = c.x + s * wide * c.ax[0] - (w + dw) * c.ax[1],
      lz = c.z + s * wide * c.ax[1] + (w + dw) * c.ax[0];
    let [X, Z] = R(lx, lz, ang);
    X += ex * dep * H * k * up;
    Z += ez * dep * H * k * up;
    M.P[m * 3] = X;
    M.P[m * 3 + 2] = Z;
    const n0 = norm([M.G[m * 3] * 0.5 - g0 * c.ax[0], M.G[m * 3 + 1] - gy, M.G[m * 3 + 2] * 0.8 - g0 * c.ax[1]]);
    const [gx, gz] = R(n0[0], n0[2], ang);
    M.G[m * 3] = gx;
    M.G[m * 3 + 1] = n0[1];
    M.G[m * 3 + 2] = gz;
    const [ax, az] = R(M.N[m * 3], M.N[m * 3 + 2], ang);
    M.N[m * 3] = ax;
    M.N[m * 3 + 2] = az;
    const gs = gx * ez - gz * ex,
      ge = gx * ex + gz * ez;
    K[m] = (gs * L[0] + ge * L[2]) * zs + n0[1] * L[1] * 0.5;
    T[m] = tn;
    mean += K[m] / M.nv;
    tm += tn / M.nv;
  }
  let sd = 0;
  for (let m = 0; m < M.nv; m++) sd += (K[m] - mean) ** 2 / M.nv;
  sd = Math.sqrt(sd) + 1e-3;
  for (let m = 0; m < M.nv; m++) {
    const f = (1 + (q.relief ?? (bd ? 0 : 0.22)) * clamp((K[m] - mean) / sd, -1.8, 1.8)) * (T[m] / tm);
    for (let e = 0; e < 3; e++) M.C[m * 3 + e] *= f;
  }
}

function surround(M, A, sun, q) {
  const n = A.n,
    at = (x, z) => {
      const i = Math.round(((x / A.ext) * 0.5 + 0.5) * (n - 1)),
        j = Math.round(((z / A.ext) * 0.5 + 0.5) * (n - 1));
      return A.h[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
    };
  const D = [];
  for (let k = 0; k < 12; k++) D.push([Math.cos(k * 0.5236), Math.sin(k * 0.5236)]);
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    rise = sun[1] / sl,
    cache = new Map(),
    V = new Float32Array(M.nv),
    cell = q.size / 10;
  let mean = 0;
  for (let i = 0; i < M.nv; i++) {
    const ci = Math.round(M.P[i * 3] / cell),
      cj = Math.round(M.P[i * 3 + 1] / cell),
      ck = Math.round(M.P[i * 3 + 2] / cell),
      key = (ci + 64) * 16384 + (cj + 64) * 128 + ck + 64;
    let v = cache.get(key);
    if (v === undefined) {
      const x = ci * cell,
        y = cj * cell,
        z = ck * cell;
      let occ = 0,
        hid = 0;
      for (const [dx, dz] of D) {
        let mx = -0.4;
        for (let r = 0.5; r < 5; r *= 1.45) mx = Math.max(mx, (at(x + dx * r, z + dz * r) - y) / r);
        occ += clamp((mx + 0.4) / 1.6, 0, 1) / 12;
      }
      for (let r = 0.5; r < 5; r *= 1.35)
        hid = Math.max(hid, ss(-0.9, 0.3, (at(x + (sun[0] / sl) * r, z + (sun[2] / sl) * r) - y) / r - rise * 0.45));
      v = occ * 0.75 + hid * 0.25;
      cache.set(key, v);
    }
    V[i] = v;
    mean += v / M.nv;
  }
  const k = q.shade ?? 1,
    keep = (q.keep ?? 0.95) * (1 - 0.5 * k * clamp(mean - 0.15, 0, 0.4));
  for (let i = 0; i < M.nv; i++) {
    const f = keep * clamp(1 - 1.6 * k * (V[i] - mean), 0.55, 1.25);
    for (let e = 0; e < 3; e++) M.C[i * 3 + e] *= f;
  }
}

export function build(job) {
  const G = job.ground;
  const ground = (x, z) => {
    const fx = clamp(((x / G.ext) * 0.5 + 0.5) * (G.n - 1), 0, G.n - 1.001),
      fz = clamp(((z / G.ext) * 0.5 + 0.5) * (G.n - 1), 0, G.n - 1.001);
    const i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j,
      h = G.h,
      k = j * G.n + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + G.n] * (1 - u) + h[k + G.n + 1] * u) * v;
  };
  const o = job.o,
    q = job.part;
  const M = new Mesh(32768);
  M.G = new Float32Array(M.cap * 3);
  const nodes = [],
    blo = [1e9, 1e9, 1e9],
    bhi = [-1e9, -1e9, -1e9];
  const bound = (g, xf) => {
    for (let c = 0; c < 8; c++) {
      const p = xf.p(g.box[c & 1][0], g.box[(c >> 1) & 1][1], g.box[c >> 2][2]);
      for (let e = 0; e < 3; e++) {
        blo[e] = Math.min(blo[e], p[e]);
        bhi[e] = Math.max(bhi[e], p[e]);
      }
    }
  };
  const list = PAL[q.kind],
    gk = (q.gain ?? 1) * (GAIN[q.kind] ?? 1),
    pal = tone(list[q.pal] || list.brown, gk);
  const R = new Rng(job.seed * 31 + 1),
    lod = job.lod;
  const put = (g, xf, lag, apart = 0) => {
    const b = M.nv,
      n0 = nodes.length;
    M.append(g.M, xf);
    for (let k = 0; k < g.M.nv; k++) M.Q[b + k] = n0 + g.M.Q[k];
    for (const n of g.nodes)
      nodes.push({
        ...n,
        ...(apart ? { apart } : {}),
        p: xf.p(...n.p),
        root: xf.p(...n.root),
        ax: xf.n(...n.ax),
        face: n.face && xf.n(...n.face),
        lc: n.lc && xf.n(...n.lc),
        give: 1,
        soft: q.soft ?? 1,
        lag,
        grp: n.limb === undefined ? undefined : n0,
      });
  };
  let opt,
    info,
    keep = null;
  const F0 = frame([0, 0, 0], q.up, q.fwd);
  if (q.kind === 'fan') {
    const g = layeredFan(R, q, lod, pal, [dot(F0.X, job.sun), dot(F0.Y, job.sun), dot(F0.Z, job.sun)]);
    opt = g.bake;
    const xf = frame([0, -0.08, 0], q.up, q.fwd);
    put(g, xf);
    {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        add = (p) => {
          for (let e = 0; e < 3; e++) {
            lo[e] = Math.min(lo[e], p[e]);
            hi[e] = Math.max(hi[e], p[e]);
          }
        };
      for (let i = 0; i < g.P0.length; i += 3) add(xf.p(g.P0[i], g.P0[i + 1], g.P0[i + 2]));
      if (q.down > 0.2) {
        const rr = q.size * 0.033;
        add([-rr, -q.down - 0.3, -rr]);
        add([rr, -q.down - 0.3, rr]);
      }
      keep = lo.map((v, e) => (v + hi[e]) / 2 + o[e]);
    }
    info = { root: xf.p(0, 0, 0), up: xf.Y, fwd: xf.Z, h: q.size };
  } else {
    const n = q.kind === 'bush' ? (q.crowns ?? 3) : 1,
      side = q.full || 1,
      seat = q.seat ?? 0.7;
    opt = { dens: 0.6, ao: 0.55, sun: 0.65, flex: 0.7 };
    const lo = q.loose || 0,
      V = q.vary || 0,
      V2 = new Rng(job.seed * 13 + 5),
      j = (a, b) => 1 + V * V2.r(a, b);
    const sw = V && V2.n() < 0.4 ? -1 : 1;
    const CR = [
      [1, 0, 0, 0],
      [(0.7 + 0.06 * lo) * j(-0.2, 0.25), sw, (0.38 + 0.1 * seat + 0.1 * lo) * j(-0.35, 0.45), 0.3 * j(-0.8, 0.8)],
      [(0.52 + 0.06 * lo) * j(-0.2, 0.3), -sw, (0.45 + 0.1 * seat + 0.1 * lo) * j(-0.3, 0.45), 0.4 * j(-0.6, 0.6)],
    ];
    const pal2 = q.pal2 && list[q.pal2] ? tone(list[q.pal2], gk) : pal;
    for (let k = 0; k < n; k++) {
      const [f, sd, splay, fw] = CR[k],
        sg = sd * side,
        h = q.size * f * (k ? R.r(0.94, 1.06) : 1);
      const g = reshape(
        grown(
          'tree',
          R,
          h,
          k ? 0.5 : lod,
          tone(k === 1 ? pal2 : pal, k ? R.r(0.92, 1.06) : 1),
          (q.v + k * 2 + (k >> 1)) % 4,
          (q.wide ?? 1.1) * (1 + 0.06 * seat) * j(-0.12, 0.15),
          seat,
        ),
        V2,
        V,
      );
      const up = norm(F0.n(sg * splay * R.r(0.85, 1.15) + R.g() * 0.06, 1, fw * R.r(0.7, 1.2)));
      const a = R.r(0, 6.28),
        at = F0.p(sg * q.size * (0.1 + 0.04 * seat), 0, fw * q.size * 0.3);
      const xf = frame([at[0], (k ? clamp(ground(at[0], at[2]), -0.4, 0.3) : 0) - (0.1 + 0.03 * seat) * h, at[2]], up, [
        Math.cos(a),
        0,
        Math.sin(a),
      ]);
      put(g, xf, n > 1 ? sg * 0.22 : undefined, n > 1 ? [0.1, 0.45, 0.45][k] * (k ? sg : 1) : 0);
      bound(g, xf);
      if (!k) info = { root: xf.p(0, 0, 0), up: xf.Y, fwd: xf.Z, h: g.h };
    }
    if (q.skirt) {
      const h = q.size * 0.45 * q.skirt,
        g = grown('tree', R, h, 0.5, tone(pal, 0.95), (q.v + 3) % 4, 1.3, 0.6);
      const at = F0.p(-side * q.size * 0.05, 0, q.size * 0.16),
        xf = frame(
          [at[0], clamp(ground(at[0], at[2]), -0.4, 0.3) - 0.12 * h, at[2]],
          norm(F0.n(-side * 0.2, 1, 0.35)),
          [0.6, 0, 0.8],
        );
      const b = M.nv;
      M.append(g.M, xf);
      bound(g, xf);
      for (let k = 0; k < g.M.nv; k++) {
        M.Q[b + k] = g.M.Q[k];
        M.A[(b + k) * 6 + 2] = clamp(M.P[(b + k) * 3 + 1] / q.size, 0, 1);
      }
    }
  }
  if (q.kind !== 'fan') keep = blo.map((v, e) => (v + bhi[e]) / 2 + o[e]);
  if (q.kind !== 'fan') {
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < M.nv; i++) {
      cx += M.P[i * 3] / M.nv;
      cy += M.P[i * 3 + 1] / M.nv;
      cz += M.P[i * 3 + 2] / M.nv;
    }
    const w = clamp((q.form ?? 0.22) * 1.8, 0, 0.7),
      r = q.size * 0.4;
    for (let i = 0; i < M.nv; i++) {
      const d = norm([(M.P[i * 3] - cx) / r, ((M.P[i * 3 + 1] - cy) / r) * 0.6 + 0.45, (M.P[i * 3 + 2] - cz) / r]);
      const g2 = norm([mix(M.G[i * 3], d[0], w), mix(M.G[i * 3 + 1], d[1], w), mix(M.G[i * 3 + 2], d[2], w)]);
      M.G[i * 3] = g2[0];
      M.G[i * 3 + 1] = g2[1];
      M.G[i * 3 + 2] = g2[2];
    }
  } else if (!(q.body ?? 1)) {
    const c0 = [0, q.size * 0.55, 0],
      L = norm([job.sun[0] * 2.2, 0.7, job.sun[2] * 2.2]),
      sh = q.form ?? 0.35;
    let mean = 0;
    const D = new Float32Array(M.nv);
    for (let i = 0; i < M.nv; i++) {
      const d = norm([M.P[i * 3] - c0[0], M.P[i * 3 + 1] - c0[1], M.P[i * 3 + 2] - c0[2]]);
      D[i] = dot(d, L);
      mean += D[i] / M.nv;
    }
    for (let i = 0; i < M.nv; i++) {
      const k = 1 + sh * clamp((D[i] - mean) * 1.6, -1, 1);
      M.A[i * 6] *= k;
      for (let e = 0; e < 3; e++) M.C[i * 3 + e] *= k;
    }
  }
  if (q.kind === 'fan' && job.around) surround(M, job.around, job.sun, q);
  if (q.kind === 'fan' && q.down > 0.2) {
    const b = M.nv,
      rr = q.size * 0.017;
    M.node = 0;
    M.sway = 0;
    M.ph = 0.5;
    M.set(1, 0.35, 0.1, 0.3);
    M.tube(
      [
        [0, -q.down - 0.3, 0],
        [0.02, -q.down * 0.5, 0],
        [0, 0, 0],
      ],
      [rr * 1.4, rr * 1.15, rr],
      pal[1].map((v, e) => mix(pal[0][e], v * 0.5, 0.45)),
      { sides: 7, cap: false, ao: [0.4, 0.7] },
    );
    for (let v = b; v < M.nv; v++) M.G.set(norm([M.N[v * 3], 0.5, M.N[v * 3 + 2]]), v * 3);
  }
  if (q.kind !== 'fan' && q.gap > 0.12) {
    const b = M.nv,
      rr = q.size * 0.03,
      y1 = -Math.min(q.gap, 1.2) - 0.3;
    M.node = 0;
    M.sway = 0;
    M.ph = 0.5;
    M.set(1, 0.35, 0.1, 0.3);
    M.tube(
      [
        [0, y1, 0],
        [0.02, y1 * 0.5, 0.01],
        [0, 0.05, 0],
      ],
      [rr * 1.5, rr * 1.1, rr * 0.8],
      pal[1].map((v, e) => mix(pal[0][e], v * 0.5, 0.4)),
      { sides: 7, cap: false, ao: [0.4, 0.7] },
    );
    for (let v = b; v < M.nv; v++) M.G.set(norm([M.N[v * 3], 0.5, M.N[v * 3 + 2]]), v * 3);
  }
  const r = bake(M, o, job.sun, ground, { ...opt, flex: 0, amb: 1, res: 28 });
  const w = (p) => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  r.nodes = nodes.map((n) => ({
    ...n,
    p: w(n.p),
    root: w(n.root),
    ...(q.maxSwing ? { maxSwing: q.maxSwing } : {}),
    ...(q.loose !== undefined ? { loose: q.loose } : {}),
    ...(q.settle !== undefined ? { settle: q.settle } : {}),
  }));
  r.info = { ...info, root: w(info.root), colors: pal };
  if (keep) r.fitC = keep;
  return r;
}
