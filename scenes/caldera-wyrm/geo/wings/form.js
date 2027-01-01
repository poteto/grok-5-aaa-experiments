import { sat, mix, clamp, ss, G, TAU, wrapT, rng, n1 } from './util.js';

export class Field {
  constructor(W, H, L, girth) {
    this.W = W;
    this.H = H;
    this.L = L;
    this.dx = L / (W - 1);
    this.h = new Float32Array(W * H);
    this.wear = new Float32Array(W * H);
    this.g = girth;
  }
  stamp(u, c, ru, rv, fn) {
    const { W, H, dx } = this,
      g = this.g(u),
      dy = g / H;
    const x0 = Math.max(0, Math.floor((u - ru) / dx)),
      x1 = Math.min(W - 1, Math.ceil((u + ru) / dx));
    const ry = Math.min(H >> 1, Math.ceil(rv / dy)),
      cy = c * H,
      iy = Math.floor(cy);
    for (let j = -ry; j <= ry; j++) {
      const y = iy + j,
        row = (((y % H) + H) % H) * W,
        b = (y - cy) * dy;
      for (let x = x0; x <= x1; x++) fn(row + x, x * dx - u, b);
    }
  }
  at(F, u, c) {
    const { W, H } = this,
      x = clamp(u / this.dx, 0, W - 1.001),
      i = x | 0,
      fx = x - i;
    const y = (c - Math.floor(c)) * H,
      j = (y | 0) % H,
      fy = y - Math.floor(y),
      j1 = (j + 1) % H;
    return mix(mix(F[j * W + i], F[j * W + i + 1], fx), mix(F[j1 * W + i], F[j1 * W + i + 1], fx), fy);
  }
  scute(S, u, c, ru, rv, dep, keel, wear) {
    const wr = this.wear;
    this.stamp(u, c, ru * 1.4, rv * 1.5, (i, a, b) => {
      const y = b / rv,
        x = a / ru + 0.5 * y * y;
      const side = ss(1.25, 0.35, Math.abs(y) * (1 + 0.3 * x));
      if (side <= 0) return;
      const body = side * ss(1.2, 0.75, x) * ss(-1.3, -0.6, x),
        ramp = 0.1 + 0.9 * sat((x + 1.1) / 1.9);
      const k = keel * Math.max(0, 1 - Math.abs(y) * 2.2) * ramp;
      const v = dep * body * (ramp + k);
      if (v > S[i]) {
        S[i] = v;
        wr[i] = wear * body * ramp;
      }
    });
  }
}

export function fingerField(f, L, joints, girth, seed) {
  const W = 512,
    H = 64,
    F = new Field(W, H, L, girth),
    h = F.h,
    R = rng(seed),
    lead = f === 0;
  const D = (u) => girth(u) / Math.PI,
    seg = [0, joints[0], joints[1], L];
  const s = seed & 1023;
  const cords = [
    [0.0 + (R() - 0.5) * 0.04, 0.065, 1],
    [0.5 + (R() - 0.5) * 0.04, 0.065, 1],
    [0.11 + R() * 0.03, 0.035, 0.7],
    [-0.11 - R() * 0.03, 0.035, 0.7],
    [0.39 - R() * 0.03, 0.035, 0.7],
    [0.61 + R() * 0.03, 0.035, 0.6],
  ];
  const kn = [0, 1].map(() => ({ a: 0.85 + 0.4 * R(), off: (R() - 0.5) * 0.5, lop: R() * TAU, len: 0.9 + 0.3 * R() }));
  for (let x = 0; x < W; x++) {
    const u = x * F.dx,
      t = u / L,
      g = girth(u),
      d = g / Math.PI;
    const k = u < seg[1] ? 0 : u < seg[2] ? 1 : 2,
      q = (u - seg[k]) / (seg[k + 1] - seg[k]);
    const j0 = (u - seg[1]) / d,
      j1 = (u - seg[2]) / d,
      dj = Math.min(Math.abs(j0), Math.abs(j1));
    const ends = ss(0.03, 0.1, t) * ss(0.97, 0.8, t);
    const shaft = ss(0.7, 2.6, dj) * ends;
    const cc = cords.map(
      (c, i) =>
        c[0] +
        0.018 * n1(u * 0.9 + i * 7, s + i) +
        0.02 * (i > 1 ? (c[0] % 0.5 < 0.25 ? 1 : -1) * Math.sin(Math.PI * q) : 0),
    );
    const cs = cords.map(
      (c, i) =>
        c[2] *
        (i < 2 ? 0.65 + 0.35 * n1(u * 1.3 + i * 3, s + 20 + i) : sat(0.45 + 0.9 * n1(u * 1.1 + i * 5, s + 20 + i))),
    );
    const waist = -0.04 * Math.sin(Math.PI * q) ** 2 * ends;
    for (let y = 0; y < H; y++) {
      const c = y / H,
        an = c * TAU,
        face = Math.abs(Math.cos(an)),
        leadw = Math.sin(an);
      const free = lead && leadw > 0 ? 1 : 1 - 0.75 * ss(0.55, 0.95, Math.abs(leadw));
      let v = 0;
      let cr = 0,
        gr = 0;
      for (let i = 0; i < cords.length; i++) {
        const e = wrapT(c - cc[i]) / cords[i][1];
        if (e > 3.5 || e < -3.5) continue;
        cr = Math.max(cr, Math.exp(-e * e * 1.3) * cs[i]);
        gr = Math.max(gr, G(Math.abs(e), 1.7, 0.6) * cs[i]);
      }
      v += shaft * 0.14 * (0.75 * cr - 0.75 * gr * (1 - cr));
      if (lead) {
        const e = wrapT(c - 0.25 - 0.015 * n1(u * 1.5, s + 40)) / 0.06;
        v += ends * (0.4 + 0.6 * shaft) * 0.05 * Math.max(0, 1 - Math.abs(e) * 0.6) * (0.6 + 0.4 * n1(u * 2.2, s + 41));
      }
      v += waist * face;
      for (let m = 0; m < 2; m++) {
        const K = kn[m],
          e = (m ? j1 : j0) / (K.len * 1.15) - K.off * 0.3;
        if (e > 4 || e < -4) continue;
        const lop = 0.75 + 0.35 * Math.cos(an - K.lop);
        const pair = G(e, -0.62, 0.55) * 1.0 + G(e, 0.55, 0.45) * 0.8;
        const cleft = G(e, 0.0, 0.2);
        const fc = Math.cos(2 * an);
        const twin = 0.65 + 0.35 * Math.cos(4 * an + 3.14);
        const side = lead ? 0.9 + 0.25 * sat(leadw) : 0.85 + 0.2 * free;
        v += K.a * lop * (0.16 * pair * (0.55 + 0.45 * twin) * (0.7 + 0.3 * fc) - 0.14 * cleft) * side;
      }
      h[y * W + x] = v * d * (0.45 + 0.55 * free);
    }
  }
  for (const ju of joints)
    for (const dir of [-1, 1]) {
      const d = D(ju),
        g = d * Math.PI;
      let a = d * 1.25;
      for (let k = 0; k < 4; k++) {
        a += d * (0.38 + 0.3 * R());
        const fall = 1 - k / 4.5;
        for (const face of [0, 0.5]) {
          const l = g * (0.16 + 0.12 * R()),
            c0 = face + (R() - 0.5) * 0.12,
            sk = (R() - 0.5) * 0.8,
            w = Math.max(0.04, d * 0.16),
            dep = d * 0.1 * fall;
          F.stamp(ju + dir * a, c0, w * 3 + Math.abs(sk) * l, l, (i, p, b) => {
            const e = 1 - (b / l) ** 2;
            if (e <= 0) return;
            const z = (p - sk * b * 0.5 - 0.6 * d * (b / l) ** 2 * dir) / w;
            h[i] += dep * e * (0.45 * G(Math.abs(z), 1.8, 0.9) - Math.exp(-z * z));
          });
        }
      }
    }
  const S = new Float32Array(W * H);
  const rows = lead
    ? [
        [0.22, 0.9, 1.2, 0.8],
        [0.42, 0.45, 0.9, 0.4],
        [0.02, 0.45, 0.9, 0.4],
      ]
    : [
        [0.02, 0.3 + 0.12 * R(), 0.9, 0.45],
        [0.5, 0.3 + 0.12 * R(), 0.9, 0.45],
      ];
  rows.forEach(([c, reach, big, keel], ri) => {
    let u = L * (0.05 + 0.04 * R());
    while (u < L * reach) {
      const n = 3 + ((R() * 4) | 0),
        str = 0.7 + 0.5 * R(),
        c0 = c + (R() - 0.5) * 0.03;
      for (let k = 0; k < n && u < L * reach; k++) {
        const d = D(u),
          t = u / L,
          dj = Math.min(Math.abs(u - joints[0]), Math.abs(u - joints[1])) / d;
        const fade =
          (1 - ss(reach * 0.65, reach, t)) * ss(1.0, 2.0, dj) * (0.55 + 0.45 * Math.sin((Math.PI * (k + 0.5)) / n));
        const ru = Math.max(0.12, d * 0.6 * big) * (0.85 + 0.3 * R());
        if (fade > 0.15)
          F.scute(
            S,
            u,
            c0 + (R() - 0.5) * 0.015,
            ru,
            d * Math.PI * (lead && ri === 0 ? 0.11 : 0.1),
            (0.7 * d + 0.05) * 0.085 * big * fade * str * (0.8 + 0.4 * R()),
            keel,
            0.4 + 0.5 * R(),
          );
        u += ru * (1.35 + 0.2 * R());
      }
      u += D(u) * (lead && ri === 0 ? 1.5 + 3 * R() : 3 + 5 * R());
    }
  });
  for (const ju of joints) {
    const d = D(ju);
    for (const c of lead ? [0.25, 0.02, 0.5] : [0.02, 0.5])
      F.scute(S, ju - d * 0.55, c + (R() - 0.5) * 0.05, d * 0.7, d * 0.45, d * 0.1, 0.6, 1);
  }
  for (let i = 0; i < W * H; i++) if (S[i] > 0) h[i] = h[i] * (1 - 0.6 * sat(S[i] / 0.02)) + 0.8 * S[i];
  for (let x = 0; x < W; x++) {
    const d = D(x * F.dx),
      lim = 0.1 * d;
    let m = 0;
    for (let y = 0; y < H; y++) m += h[y * W + x] / H;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      h[i] = lim * Math.tanh((h[i] - 0.7 * m) / lim);
    }
  }
  return F;
}
