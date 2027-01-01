import { bakeSky, skySH } from '../engine/sky.js';
import { mipGenerator } from '../engine/gpu.js';
import { toHalf } from '../engine/renderer.js';
import { fbm, ss, noise } from './layout.js';
import { cachedSky } from '../engine/spd/load/cache-sky.js';

export function buildSky(r, sun, o = {}) {
  const W = 1024,
    H = 512,
    { half, data, W: sw, H: sh, E } = cachedSky(sun, o, () => skyPixels(sun, o));
  r.skyTex.destroy();
  r.skyTex = r.device.createTexture({
    size: [W, H],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  r.device.queue.writeTexture({ texture: r.skyTex }, half, { bytesPerRow: W * 8 }, [W, H]);
  const small = { data, W: sw, H: sh, sunE: E };
  r.env.sunDir = sun;
  r.skyData = small;
  r.sh = skySH(small);
  r.sunE = E;
  r._fillEnvFromSky(small);
  envMips(r);
  r._rebuildFrameBG();
}
function skyPixels(sun, o) {
  const S = bakeSky(sun, { mie: o.mie ?? 2.0, groundAlbedo: [0.05, 0.06, 0.03] });
  const E = S.sunE.map((v, k) => v * (o.sun ?? [1.22, 1.04, 0.8])[k]);
  const gain = o.gain ?? 1.6;
  let hz = [0, 0, 0];
  for (let i = 0; i < S.W; i++) for (let k = 0; k < 3; k++) hz[k] += S.data[((S.H / 2 - 4) * S.W + i) * 4 + k] / S.W;
  const W = 1024,
    H = 512,
    D = new Float32Array(W * H * 4),
    V = new Float32Array(W * H * 4);
  const at = (u, v, k) => {
    const x = u * S.W - 0.5,
      y = Math.min(S.H - 1.001, Math.max(0, v * S.H - 0.5)),
      i = Math.floor(x),
      j = y | 0,
      a = x - i,
      b = y - j;
    const g = (i, j) => S.data[(j * S.W + ((i + S.W) % S.W)) * 4 + k];
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  };
  S.sh = null;
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H,
      th = v * Math.PI,
      dy = Math.cos(th),
      st = Math.sin(th);
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W,
        ph = (u - 0.5) * Math.PI * 2,
        dx = st * Math.cos(ph),
        dz = st * Math.sin(ph);
      const mu = dx * sun[0] + dy * sun[1] + dz * sun[2];
      let c = [0, 1, 2].map((k) => at(u, v, k) * gain);
      if (dy > 0.01) {
        const s = 1.6 / (dy + 0.08),
          x = dx * s,
          z = dz * s,
          f = fbm(x, z, 77, 6);
        const sh = Math.hypot(sun[0], sun[2]),
          away = -(dx * sun[0] + dz * sun[2]) / (sh * (st || 1));
        const bank = ss(0.15, 0.8, away) * (1 - ss(0.35, 0.8, dy));
        const cl = ss(0.47 - 0.22 * bank, 0.68 - 0.22 * bank, f) * ss(0.02, 0.16, dy);
        if (cl > 0) {
          const lit = ss(0.75, 0.45, fbm(x + sun[0] * 0.25, z + sun[2] * 0.25, 77, 4)) * (1 - 0.65 * bank);
          const thick = ss(0.55, 0.8, f + 0.18 * bank);
          const glow = 1 + 2.5 * Math.pow(Math.max(mu, 0), 8);
          c = c.map(
            (q, k) =>
              q +
              ((E[k] * (0.04 + 0.18 * lit) * glow + hz[k] * gain * 0.4) * (1 - 0.5 * thick) * [0.97, 1.0, 1.06][k] -
                q) *
                cl *
                0.92,
          );
        }
      }
      const edge =
        0.16 +
        0.14 * noise(dx * 2.2 + 5, dz * 2.2, 3) +
        0.05 * noise(dx * 14 + 50, dz * 14, 4) +
        0.025 * noise(u * 400, 1, 9);
      const tm = ss(edge + 0.006, edge - 0.006, dy);
      {
        let q = c;
        if (dy > 0.0) {
          const s = 1.3 / (dy + 0.1),
            x = dx * s,
            z = dz * s,
            f = fbm(x * 1.3, z * 1.3, 91, 5);
          const rift = ss(0.72, 0.97, mu + (f - 0.5) * 0.5);
          const lit = ss(0.62, 0.4, fbm(x * 1.3 + sun[0] * 0.2, z * 1.3 + sun[2] * 0.2, 91, 3));
          const y = 0.21 * hz[0] + 0.72 * hz[1] + 0.07 * hz[2],
            body = y * gain * (0.28 + 0.7 * lit * (1.2 - f));
          const cov = (1 - rift) * ss(0.0, 0.1, dy) * 0.9;
          q = c.map((v, k) => v + (body * [0.9, 0.98, 1.1][k] - v) * cov);
        }
        V.set([q[0], q[1], q[2], 1], (j * W + i) * 4);
      }
      if (tm > 0) {
        const tex = fbm(u * 160, v * 80, 5, 3),
          back = ss(0.2, -0.8, dx * sun[0] + dz * sun[2]);
        c = c.map((q, k) => {
          const t =
            [0.05, 0.075, 0.03][k] * (0.4 + tex * 1.3) * (hz[k] * gain * 1.2 + E[k] * 0.22 * back) +
            hz[k] * gain * 0.12;
          return q + (t - q) * tm;
        });
      }
      D.set([c[0], c[1], c[2], 1], (j * W + i) * 4);
    }
  }
  const half = new Uint16Array(D.length);
  for (let i = 0; i < D.length; i++) half[i] = toHalf(V[i]);
  const data = new Float32Array(S.data.length);
  for (let j = 0; j < S.H; j++)
    for (let i = 0; i < S.W; i++)
      for (let k = 0; k < 4; k++) data[(j * S.W + i) * 4 + k] = D[((j * 4 + 2) * W + i * 4 + 2) * 4 + k];
  return { half, data, W: S.W, H: S.H, E };
}
export function envMips(r) {
  mipGenerator(r.device)(r.envTex, 'rgba16float', 6);
}
