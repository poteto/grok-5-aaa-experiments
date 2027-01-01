import { field, blur } from '../core/tiles.js';
import { clamp, sstep as ss, mix, noise } from '../core/mesh.js';

const { PI, sin, exp, abs, hypot, atan2, max, min, tanh } = Math;
const GATHERS = [
  [2, 46, 3, 1, 3],
  [2, 24, 1, 0.8, -2],
  [2, -34, 4, 1, -3],
  [2, -64, 2, 0.8, 1.5],
  [3, -48, 3, 1, 2.5],
  [3, -8, 2, 0.85, -3],
  [3, 40, 4, 1, 2],
  [0, -30, 3, 1, -3],
  [0, 8, 2, 0.8, 2],
  [0, 38, 3, 0.95, 3.5],
  [1, -34, 2, 0.9, 2.5],
  [1, -6, 4, 1, -2],
  [1, 36, 2, 0.85, 3],
];
const FOLDS = (() => {
  let s = 20261;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out = [];
  for (const [k, at, n, g, lean] of GATHERS) {
    let t = at - (n - 1) * 2.6;
    const lead = Math.floor(rnd() * n);
    for (let i = 0; i < n; i++) {
      const far = abs(i - lead) / max(n - 1, 1);
      const len = (19 - 8 * far) * (0.75 + 0.4 * rnd()) * (0.7 + 0.3 * g);
      const fan = lean + (i - (n - 1) / 2) * 1.8 + (rnd() - 0.5) * 2.5;
      const near = abs(i - lead),
        s1 = (near > 1 ? 0 : near ? 0.6 : 1) * g * (1.15 - 0.35 * far) * (0.85 + 0.3 * rnd());
      const fold = [k, t, len, fan, s1, 0.85 + 0.6 * rnd(), (rnd() - 0.5) * 1.6, rnd()];
      if (s1 > 0) out.push(fold);
      t += 2.8 + 5.5 * rnd() * rnd() + 1.2;
    }
  }
  return out;
})();
const g2 = (x) => exp(-x * x);

export function matForm(D, O, held, nearThread) {
  const { F } = D,
    C = F.C,
    tx = 0.5,
    w = Math.round(C.w / tx),
    h = Math.round(C.d / tx),
    x0 = -C.w / 2,
    z0 = -C.d / 2;
  const sun = D.sun || [-0.66, 0.38, -0.65];
  let kx = sun[0] * F.cs - sun[2] * F.sn,
    kz = sun[0] * F.sn + sun[2] * F.cs;
  const kl = hypot(kx, kz) || 1;
  kx /= kl;
  kz /= kl;
  const sides = [0, 1, 2, 3].map((k) => FOLDS.filter((f) => f[0] === k));
  const free = new Float32Array(w * h),
    g = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) free[j * w + i] = held(x0 + (i + 0.5) * tx, z0 + (j + 0.5) * tx);
  const wide = blur(field(free, w, h, x0, z0, tx), 5).g;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = x0 + (i + 0.5) * tx,
        z = z0 + (j + 0.5) * tx,
        e = F.inset(x, z);
      if (e < -1) continue;
      const vert = abs(x) / C.w > abs(z) / C.d,
        side = vert ? (x > 0 ? 0 : 1) : z > 0 ? 2 : 3,
        t = vert ? z : x;
      let y = 0;
      if (e < 34) {
        const hw = 6.2 + (noise(x / 25 + 3, z / 25 + 3) - 0.5) * 1.2;
        const u = clamp((e - 1.0) / (hw - 1.0)),
          roll = sin(PI * Math.pow(u, O.rollAt));
        const swell = 0.8 + 0.4 * noise(t / 14 + side * 9, 2.5);
        y += O.roll * roll * swell;
        if (e < 8) {
          const d = nearThread(x, z);
          y -= O.roll * 0.45 * g2(max(d, 0) / 0.7);
        }
        y -= O.roll * 0.3 * g2((e - hw - 0.6) / 0.8);
        const lit = (vert ? kz : kx) < 0 ? -1 : 1;
        let pk = 0;
        for (const f of sides[side]) {
          if (abs(t - f[1]) > 16) continue;
          const len = f[2] * O.reach,
            v = (e - hw + 1.5) / len;
          if (v < 0 || v > 1) continue;
          const q = (t - f[1] - f[3] * v * v * 1.4 - f[6] * sin(v * PI)) * lit;
          const fall = Math.pow(1 - v, 1.2) * ss(0, 0.22, v) * f[4];
          const W = mix(2.8, 4.4, v) * f[5];
          const sh = q < 0 ? g2(q / W) : g2(q / (W * 0.7));
          const rd = g2((q - W * 0.95) / (W * 0.95));
          pk += fall * (rd - 0.4 * sh);
        }
        const corner = abs(abs(x) / C.w - abs(z) / C.d) * C.w;
        y += O.pucker * (pk > 0 ? O.knee * tanh(pk / O.knee) : 0.3 * tanh(pk / 0.3)) * ss(2, 16, corner);
      }
      const dx = x - C.c[0],
        dz = z - C.c[1],
        rc = hypot(dx, dz);
      if (rc > 31 && rc < 50) {
        const a = atan2(dz, dx),
          wob = 0.75 + 0.5 * noise(Math.cos(a) * 3 + 7, Math.sin(a) * 3 + 7);
        y += O.seat * (g2((rc - 36.5) / 3.2) * wob - 0.6 * g2((rc - 33) / 1.0));
        const keep = 1 - ss(0.05, 0.6, free[k] * (rc < 33.5 ? 0 : 1));
        g[k] = y * keep * (e < 34 ? 1 - ss(0.1, 0.7, wide[k] - 0.3) : 1);
        continue;
      }
      g[k] = y * (1 - ss(0.05, 0.6, max(free[k], wide[k] * 1.3)));
    }
  const H = field(g, w, h, x0, z0, tx),
    soft = blur(H, 8).g;
  const sx = new Float32Array(w * h),
    sz = new Float32Array(w * h),
    sc = new Float32Array(w * h);
  const rise = (sun[1] / kl) * 0.8;
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      const dx = (g[k - 1] - g[k + 1]) / (2 * tx),
        dz = (g[k - w] - g[k + w]) / (2 * tx);
      sx[k] = clamp(dx, -1, 1) * O.ftilt;
      sz[k] = clamp(dz, -1, 1) * O.ftilt;
      let occ = 0;
      if (g[k] !== 0 || soft[k] > 0.02)
        for (let s = 1; s <= 8; s++) {
          const d = s * 0.6,
            o = H.get(x0 + (i + 0.5) * tx + kx * d, z0 + (j + 0.5) * tx + kz * d) - g[k] - d * rise;
          if (o > occ) occ = o;
        }
      const l = (dx * kx + dz * kz) * O.flit + (g[k] - soft[k]) * O.fcav - min(occ, 0.6) * O.fshade;
      sc[k] = l > 0 ? l / (1 + l * 2.5) : l / (1 - l * 1.8);
    }
  return { H, X: field(sx, w, h, x0, z0, tx), Z: field(sz, w, h, x0, z0, tx), C: field(sc, w, h, x0, z0, tx) };
}
