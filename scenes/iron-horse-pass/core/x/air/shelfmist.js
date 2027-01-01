import { carryXZ } from '../../eng/open/open-far-air.js';
import { frame, ss, clamp } from '../../../world/geo/shelf.js';
import { trackAt } from '../../../layout.js';
export const MIST = { amt: 1.5, body: 0.16, pool: 0.5, gain: 1 };
export function shelfMist(out, G, M, amt = MIST.amt) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    o = trackAt(-97, 16, 7),
    rail = o[1] - 7;
  const gAt = (x, z) => {
    const fi = clamp((x - x0) / cx - 0.5, 0, nx - 1.001),
      fj = clamp((z - z0) / cz - 0.5, 0, nz - 1.001),
      i = fi | 0,
      j = fj | 0,
      a = fi - i,
      b = fj - j,
      k = j * nx + i;
    return (G[k] * (1 - a) + G[k + 1] * a) * (1 - b) + (G[k + nx] * (1 - a) + G[k + nx + 1] * a) * b;
  };
  const i0 = Math.floor((-2600 - x0) / cx),
    i1 = Math.floor((-250 - x0) / cx),
    j0 = Math.floor((-150 - z0) / cz),
    j1 = nz - 1;
  const W = i1 - i0 + 1,
    Hh = j1 - j0 + 1,
    n = W * Hh,
    F = new Float32Array(n),
    B = new Float32Array(n),
    C = new Float32Array(n);
  const A0 = 2.3,
    A1 = 3.35,
    NA = 240,
    NR = 200,
    rOf = (k) => 200 * Math.exp((k / (NR - 1)) * Math.log(13));
  for (let a = 0; a < NA; a++) {
    const az = A0 + ((A1 - A0) * a) / (NA - 1),
      ux = Math.cos(az),
      uz = Math.sin(az);
    let top = -9;
    for (let r = 10; r < 200; r *= 1.15) top = Math.max(top, (gAt(o[0] + ux * r, o[2] + uz * r) - o[1]) / r);
    let foot = 0,
      layer = -1,
      rc = 200,
      dep = 0,
      pend = [];
    const put = (k, f, l) => {
      const r = rOf(k),
        i = Math.floor((o[0] + ux * r - x0) / cx) - i0,
        j = Math.floor((o[2] + uz * r - z0) / cz) - j0;
      if (i < 0 || j < 0 || i >= W || j >= Hh) return;
      const q = j * W + i;
      F[q] += f;
      B[q] += l;
      C[q]++;
    };
    for (let k = 0; k < NR; k++) {
      const r = rOf(k),
        g = gAt(o[0] + ux * r, o[2] + uz * r),
        e = (g - o[1]) / r;
      if (e >= top) {
        if (layer < 0) {
          if (r > 300) {
            layer = 0;
            foot = g;
          }
        } else if (r - rc > 60 + rc * 0.12 && dep > 10 + rc * 0.02) {
          const cut = Math.floor(pend.length * 0.4);
          pend.forEach((q, m) => (m < cut ? put(q, foot, layer) : put(q, g, layer + 1)));
          pend = [];
          layer++;
          foot = g;
        }
        for (const q of pend) put(q, foot, layer);
        pend = [];
        top = e;
        rc = r;
        dep = 0;
        if (layer >= 0) put(k, foot, layer);
      } else {
        dep = Math.max(dep, (top - e) * r);
        if (layer >= 0) pend.push(k);
      }
    }
    for (const q of pend) put(q, foot, layer);
  }
  const blur = (S, R) => {
    const t = new Float32Array(n),
      u = new Float32Array(n);
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += S[j * W + clamp(i + k, 0, W - 1)];
        t[j * W + i] = s / (2 * R + 1);
      }
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += t[clamp(j + k, 0, Hh - 1) * W + i];
        u[j * W + i] = s / (2 * R + 1);
      }
    return u;
  };
  const Fb = blur(F, 2),
    Bb = blur(B, 3),
    Cb = blur(C, 2),
    Cc = blur(C, 3);
  for (let j = 0; j < Hh; j++)
    for (let i = 0; i < W; i++) {
      const q = j * W + i,
        k = (j + j0) * nx + i + i0;
      if (Cb[q] < 1e-3 || out[k * 4] > 0.01) continue;
      const x = x0 + (i + i0 + 0.5) * cx,
        z = z0 + (j + j0 + 0.5) * cz,
        r = Math.hypot(x - o[0], z - o[2]),
        f = frame(x, z),
        foot = Fb[q] / Cb[q];
      const w =
        ss(-2600, -2400, x) *
        (1 - ss(-420, -300, x)) *
        ss(-150, 0, z) *
        ss(300, 480, r) *
        (1 - ss(1700, 2300, r)) *
        ss(-60, 60, f.lat) *
        (1 - ss(rail - 10, rail + 70, foot));
      if (w <= 0) continue;
      out[k * 4 + 1] = foot;
      out[k * 4 + 2] = w * amt;
      out[k * 4 + 3] = Math.max(ss(0.3, 1, Bb[q] / Math.max(Cc[q], 1e-3)), ss(550, 800, r));
    }
  return out;
}
const SW = [
  Math.min(-2650, carryXZ(-2650, 600, 0)[0]).toFixed(1),
  Math.min(-200, carryXZ(-1500, -200, 0)[1]).toFixed(1),
];
export const SHELF_MIST = `
fn x_shelf_mist(o: vec3f, d: vec3f, t: f32) -> f32 {
  let p = o + d * t;
  if (p.x > -260.0 || p.x < ${SW[0]} || p.z < ${SW[1]} || p.y > 60.0) { return 0.0; }
  let m = x_air_m(p.xz); if (m.b < 0.01) { return 0.0; }
  let n = (noise3(p * vec3f(1.0, 3.5, 1.0) / 1100.0).x - 0.514) * 3.47;
  let h = max(p.y - m.g - 8.0 + n * 8.0, 0.0);
  let od = (${MIST.body.toFixed(3)} * m.a * (0.5 + smoothstep(700.0, 1300.0, t)) + mix(0.1, ${MIST.pool.toFixed(3)}, m.a) * exp(-h / 26.0) * mix(0.5, 1.4, saturate(0.5 + 0.4 * n))) * m.b * (1.0 - smoothstep(-20.0, 60.0, p.y));
  return 0.55 * (1.0 - exp(-od * 1.04 / 0.55)) * smoothstep(120.0, 300.0, t);
}
`;
