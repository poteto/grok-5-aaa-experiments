//
//
import { clamp, rng, sstep } from './geo.js';

export function makeField(s0, s1, y0, h) {
  const fx = 0.15,
    fy = 0.3,
    nx = Math.ceil((s1 - s0) / fx),
    ny = Math.ceil(h / fy),
    NY = ny * 2;
  const f = new Float32Array(nx * NY * 4),
    R = rng(4242);
  //
  const WN = 512,
    wan = new Float32Array(WN);
  for (let i = 0; i < WN; i++) wan[i] = R.s();
  const wander = (x, k) => {
    const t = x + k * 37.3,
      i = Math.floor(t),
      u = t - i,
      a = wan[i & 511],
      b = wan[(i + 1) & 511];
    return a + (b - a) * u * u * (3 - 2 * u);
  };
  const row0 = (side) => (side < 0 ? ny : 0);
  /*                                 */
  const finger = (o, ch, s, y, len, w, a, k, fall = 1.2) => {
    const j1 = Math.min(ny - 1, Math.floor((y + 0.3 - y0) / fy)),
      j0 = Math.max(0, Math.floor((y - len - y0) / fy));
    for (let j = j0; j <= j1; j++) {
      const d = y - (y0 + (j + 0.5) * fy),
        t = clamp(d / len);
      const c = s + wander(d * 0.2, k) * (0.1 + d * 0.035),
        ww = Math.max(fx * 0.8, w * (1 - 0.4 * t));
      const v = a * (1 - t) ** fall * sstep(-0.4, ch === 1 ? 1.6 : 0.5, d) * (0.85 + 0.35 * wander(d * 0.5, k + 5));
      const i0 = Math.max(0, Math.floor((c - ww * 1.8 - s0) / fx)),
        i1 = Math.min(nx - 1, Math.floor((c + ww * 1.8 - s0) / fx));
      for (let i = i0; i <= i1; i++) {
        const q = (s0 + (i + 0.5) * fx - c) / ww;
        f[((o + j) * nx + i) * 4 + ch] += v * Math.exp(-q * q);
      }
    }
  };
  const F = {
    nx,
    ny,
    s0,
    y0,
    w: nx * fx,
    h: ny * fy,
    f,
    /*            */
    blot(side, ch, s, y, rx, ry, a) {
      const o = row0(side);
      const i0 = Math.max(0, Math.floor((s - rx * 2 - s0) / fx)),
        i1 = Math.min(nx, (s + rx * 2 - s0) / fx);
      for (let j = Math.max(0, Math.floor((y - ry * 2 - y0) / fy)); j < Math.min(ny, (y + ry * 2 - y0) / fy); j++) {
        const dy = (y0 + (j + 0.5) * fy - y) / ry,
          r = (o + j) * nx;
        for (let i = i0; i < i1; i++) {
          const dx = (s0 + (i + 0.5) * fx - s) / rx;
          f[(r + i) * 4 + ch] += a * Math.exp(-(dx * dx + dy * dy));
        }
      }
    },
    /*                                                                                        */
    run(side, ch, s, y, len, w, a, core = 0.7) {
      const o = row0(side),
        k = R() * 100;
      finger(o, ch, s, y, len * 0.85, w * 0.8, a * core, k, 0.9);
      const n = clamp(Math.round(w * 4), 3, 14);
      for (let i = 0; i < n; i++) {
        const off = (R() + R() - 1) * 1.3;
        finger(
          o,
          ch,
          s + off * w,
          y - R() * 0.4,
          len * R.r(0.4, 1.2) * (1 - 0.4 * Math.abs(off)),
          R.r(0.14, 0.45) * clamp(w * 0.8, 0.7, 1.8),
          a * R.r(0.4, 0.9),
          k + i * 0.2,
          0.6,
        );
      }
    },
    /*                                                                       */
    curtain(side, ch, sa, sb, yAt, len, a, k = 0) {
      const o = row0(side);
      for (let i = Math.max(0, Math.floor((sa - s0) / fx)); i < Math.min(nx, (sb - s0) / fx); i++) {
        const s = s0 + (i + 0.5) * fx,
          y = yAt(s),
          g = 0.5 + 0.5 * wander(s * 0.13, k + side * 7),
          l = len * (0.25 + 1.3 * g * g) * (0.8 + 0.3 * wander(s * 1.1, k + 3));
        const ends = sstep(0, 1.5, Math.min(s - sa, sb - s));
        for (let j = Math.max(0, Math.floor((y - l - y0) / fy)); j < Math.min(ny, (y + 1 - y0) / fy); j++) {
          const t = clamp((y - (y0 + (j + 0.5) * fy)) / l);
          f[((o + j) * nx + i) * 4 + ch] += a * (0.45 + 0.75 * g) * (1 - t * t) * ends;
        }
      }
    },
    /*                                               */
    climb(side, ch, sa, sb, yAt, len, a, k = 0) {
      const o = row0(side);
      for (let i = Math.max(0, Math.floor((sa - s0) / fx)); i < Math.min(nx, (sb - s0) / fx); i++) {
        const s = s0 + (i + 0.5) * fx,
          y = yAt(s),
          g = 0.5 + 0.5 * wander(s * 0.45, k + side * 7),
          l = len * (0.3 + 1.3 * g) * (0.85 + 0.35 * wander(s * 1.9, k + 3));
        for (let j = Math.max(0, Math.floor((y - 3 - y0) / fy)); j < Math.min(ny, (y + l - y0) / fy); j++) {
          const t = clamp((y0 + (j + 0.5) * fy - y) / l);
          f[((o + j) * nx + i) * 4 + ch] += a * (1 - t) ** 0.8;
        }
      }
    },
    /*                                                */
    fringe(side, ch, sa, sb, yAt, len, a, dens = 1.5) {
      const o = row0(side);
      for (let s = sa + R() / dens; s < sb; s += R.r(0.3, 1.7) / dens) {
        const g = 0.5 + 0.5 * wander(s * 0.18, side * 3 + ch);
        if (R() > g * 1.6) continue;
        finger(o, ch, s, yAt(s), len * (0.2 + R() ** 1.5) * (0.5 + g), R.r(0.15, 0.5), a * R.r(0.4, 1), s, 0.7);
      }
    },
    finish() {
      const d = new Uint8Array(f.length);
      for (let i = 0; i < f.length; i++) {
        const v = f[i];
        if (v !== 0) d[i] = v >= 1 ? 255 : v * 255;
      }
      F.data = d;
      return F;
    },
  };
  return F;
}
