import { MAT, SHAPE, CL, rng, dot, mad, mul, cross, sub } from './kit.js';
import { timberLib, TPL0 } from './timber.js';
import { targetViews } from './site.js';
function faceSeen(V, p) {
  let b = 1e9;
  for (const { p: c, d, th } of V) {
    const x = p.c[0] - c[0],
      y = p.c[1] - c[1],
      z = p.c[2] - c[2],
      f = x * d[0] + y * d[1] + z * d[2];
    if (f < 0.3) continue;
    const l2 = x * x + y * y + z * z,
      l = Math.sqrt(l2);
    if (Math.sqrt(Math.max(0, l2 - f * f)) > f * th * 2.05 + 1.5) continue;
    if (-(x * p.out[0] + y * p.out[1] + z * p.out[2]) / l < 0.05) continue;
    b = Math.min(b, (f * th) / 540);
  }
  return b;
}
export function dressAshlar(W) {
  const lib = timberLib(),
    K = lib?.kinds.ashlar;
  if (!K) return 0;
  const asp = K.map((k) => lib.meshes[k - TPL0].aspect);
  let n = 0;
  const V = targetViews();
  for (const p of W.parts) {
    if (p.shape !== SHAPE.BLOCK || p.mat !== MAT.STONE || !p.out) continue;
    if (p.L < 0.3 || p.hy < 0.1 || p.coping) continue;
    const m = V.length ? faceSeen(V, p) : 0;
    if (m > 0.05) continue;
    if (p.vous) {
      const hy = p.hy;
      p.hy = p.hz;
      p.hz = hy;
      p.ay = cross(p.out, p.ax);
      p.az = cross(p.ax, p.ay);
    }
    if (dot(p.az, p.out) < 0) {
      p.o = mad(p.o, p.ax, p.L);
      p.ax = mul(p.ax, -1);
      p.az = cross(p.ax, p.ay);
    }
    const R = rng(Math.floor(p.seed * 1e6) + 3),
      a = p.L / (2 * p.hy);
    let best = 0,
      bs = 1e9;
    asp.forEach((q, i) => {
      const s = Math.abs(Math.log(q / a)) + R() * 0.5;
      if (s < bs) {
        bs = s;
        best = i;
      }
    });
    p.tpl = K[best];
    p.ashlar = 1;
    p.still = 1;
    p.lite = m > 0.02;
    p.o = mad(mad(p.o, p.out, 0.02), p.ax, -0.006);
    p.L += 0.012;
    p.hy += 0.006;
    p.c = mad(p.o, p.ax, p.L / 2);
    n++;
  }
  return n;
}
