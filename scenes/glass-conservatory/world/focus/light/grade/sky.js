import { toHalf } from '../../../../engine/half.js';
import { fbm, ss, noise } from '../../../plan/lib.js';

export const SKY = { level: 7, blue: 0.55, cover: 0.5, cloud: 1.5, glow: 0.6, zenith: 0.75, scale: 1.0 };

export function drawSky(r, o = {}) {
  const S = { ...SKY, ...o },
    sun = r.env.sunDir,
    W = 768,
    H = 384,
    A = new Uint16Array(W * H * 4),
    one = toHalf(1);
  const sh = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / sh,
    sz = sun[2] / sh;
  const zen = [0.62, 0.95, 1.75],
    hor = [0.95, 1.0, 1.08];
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H,
      th = v * Math.PI,
      dy = Math.cos(th),
      st = Math.sin(th);
    const up = Math.max(dy, 0),
      hz = Math.exp(-up * 4.5),
      s = (S.scale * 1.1) / (up + 0.12);
    for (let i = 0; i < W; i++) {
      const ph = ((i + 0.5) / W - 0.5) * Math.PI * 2,
        dx = st * Math.cos(ph),
        dz = st * Math.sin(ph),
        mu = dx * sun[0] + dy * sun[1] + dz * sun[2];
      const m = Math.max(mu, 0),
        undo = 1 / (0.95 + 0.6 * m ** 5);
      const lv = S.level * (S.zenith + (1.25 - S.zenith) * hz) * (1 + S.glow * (0.5 * m ** 4 + m ** 24));
      let c = [0, 1, 2].map((k) => {
        const t = zen[k] + (hor[k] - zen[k]) * hz;
        return lv * (1 + (t - 1) * S.blue);
      });
      if (dy > 0.0) {
        const x = dx * s + 3.1,
          z = dz * s - 1.7,
          n = fbm(x, z, 311, 5),
          edge = 0.62 - 0.3 * S.cover;
        const cov = ss(edge, edge + 0.16, n) * ss(0.02, 0.2, dy);
        if (cov > 0.001) {
          const n2 = fbm(x + sx * 0.18, z + sz * 0.18, 311, 3),
            thick = ss(edge, edge + 0.3, n);
          const lit = Math.exp(-Math.max(n2 - edge + 0.03, 0) * 7) * (1 - 0.4 * thick);
          const body = S.level * S.cloud * (0.4 + 0.8 * lit) * (1 + 0.6 * m ** 8);
          const cc = [body * (0.97 + 0.08 * lit), body, body * (1.1 - 0.12 * lit)];
          c = c.map((q, k) => q + (cc[k] - q) * cov * 0.95);
        }
      } else {
        const k = ss(0, -0.15, dy),
          t = 0.6 + 0.8 * noise(i * 0.2, j * 0.2, 5);
        c = c.map((q, ch) => q + ([0.5, 0.62, 0.4][ch] * S.level * 0.25 * t - q) * k);
      }
      const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
        b = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) A[b + k] = toHalf(Math.max(0, y + (c[k] - y) * 1.3) * undo);
      A[b + 3] = one;
    }
  }
  const t = r.device.createTexture({
    size: [W, H],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  r.device.queue.writeTexture({ texture: t }, A, { bytesPerRow: W * 8 }, [W, H]);
  return t;
}
