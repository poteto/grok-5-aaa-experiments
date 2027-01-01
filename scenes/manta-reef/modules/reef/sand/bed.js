import { laneGap } from '../terrain/lane.js';
import { blur, vnoise, smooth, clamp, mix } from './util.js';
import * as SEATS from '../grown/softseats.js';
import { cutOf } from '../../../scene/b-cut.js';

const HELD = [
  [0, -13.1, -9.5, 0.9],
  [-2.48, -12.51, -9.67, 0.6],
  [-0.97, -12.99, -9.4, 0.6],
  [-4.31, -12.57, -12.07, 0.6],
  [1.59, -13.17, -8.96, 0.6],
  [4.02, -14.52, -9.23, 0.6],
  [1.59, -12.58, -10.19, 0.6],
];

export const BED = { fill: 0.85, bank: 1.0, swell: 0.4, reach: 4, top: -13.0, cam: 1.8, body: 3.2 };

function limits(ctx) {
  const L = [];
  for (const q of [...(SEATS.SOFT || []), ...HELD]) L.push([q[0], q[2], q[1] - 0.3, (q[3] || 0.3) + 0.3]);
  for (const e of ctx.layout?.STAGING?.events || [])
    if (e.kind === 'cover' && e.position) L.push([e.position[0], e.position[2], e.position[1] - 0.4, e.radius || 0.8]);
  const cut = ctx.shared?.cut || cutOf(ctx);
  if (cut) {
    const T = cut.duration || 36;
    for (let t = 0; t < T; t += 0.5) {
      const c = cut.camera?.(t)?.position;
      if (c && c[1] - BED.cam < BED.top + 0.5) L.push([c[0], c[2], c[1] - BED.cam, 1.5]);
      for (const b of cut.bodies?.(t) || [])
        if (b?.pos && b.pos[1] - BED.body < BED.top + 0.5)
          L.push([b.pos[0], b.pos[2], b.pos[1] - BED.body, 0.5 * (b.span || 3.6)]);
    }
    for (const e of cut.events || [])
      if (e.kind === 'station' && e.pos) L.push([e.pos[0], e.pos[2], e.pos[1] - 3.2, 2.5]);
  }
  return L.filter((q) => laneGap(q[0], q[1]) < BED.reach + 12);
}

export function sandBed(ctx, base, rock) {
  const C = 1,
    x0 = -12,
    z0 = -50,
    nx = 33,
    nz = 83,
    N = nx * nz;
  const B = new Float32Array(N),
    R = new Float32Array(N),
    G = new Float32Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + i * C,
        z = z0 + j * C,
        b = base(x, z);
      B[k] = b;
      G[k] = laneGap(x, z);
      let r = 0;
      for (let h = 0.6; h < 3.2; h += 0.8) if (rock(x, b + h, z, b) < 0) r = h;
      R[k] = r;
    }
  const mass = blur(R, nx, nz, 3, 2),
    Bs = blur(B, nx, nz, 4, 2),
    L = limits(ctx);
  let A = new Float32Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + i * C,
        z = z0 + j * C,
        g = G[k];
      if (g > BED.reach) continue;
      const n = vnoise(x * 0.13, z * 0.11, 77),
        w = 1 - smooth(0.5, BED.reach, g + (n - 0.5) * 2);
      const side = Math.max(smooth(-2.6, 1.2, g), smooth(0.3, 1.8, mass[k]));
      const sw = Math.sin(z * 0.42 + x * 0.25 + 3 * n) * 0.6 + Math.sin(z * 0.23 - x * 0.3 + 1.7) * 0.4;
      const deep = clamp((-15 - Bs[k]) * 0.4, -0.5, 0.6);
      let h = Bs[k] + BED.fill + deep + BED.bank * side * (0.7 + 0.6 * n) + BED.swell * sw;
      h = Math.min(h, BED.top);
      for (const q of L) {
        const d = Math.max(0, Math.hypot(x - q[0], z - q[1]) - q[3]);
        h = Math.min(h, q[2] + d * 0.5);
      }
      A[k] = Math.max(0, h - B[k]) * w * smooth(0, 6, z - z0) * smooth(0, 6, z0 + nz - 1 - z);
    }
  A = blur(A, nx, nz, 1, 2);
  return (x, z) => {
    const fx = (x - x0) / C,
      fz = (z - z0) / C;
    if (fx <= 0 || fz <= 0 || fx >= nx - 1 || fz >= nz - 1) return 0;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + nx], A[k + nx + 1], u), v);
  };
}
