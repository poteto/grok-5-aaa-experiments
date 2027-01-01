import { vnoise, fbm, lerp, sstep } from '../trees/util.js';
const GROVES = { fill: 1 };
export function groveCover(a, e, d, v, g, G = GROVES) {
  const ld = Math.log(Math.max(d, 60));
  const u = a * 5.5 + e * 5,
    w = e * 17 + ld * 1.1;
  const wu = (fbm(u * 0.7 + 3.1, w * 0.7, 2, 701) - 0.5) * 1.6,
    ww = (fbm(u * 0.7, w * 0.7 + 8.3, 2, 702) - 0.5) * 1.4;
  const big =
    0.5 +
    1.25 * ((fbm(u + wu, w + ww, 3, 703) - 0.5) * 0.9 + (vnoise(u * 1.9 - ww + 9, w * 1.9 + wu, 707) - 0.5) * 0.5);
  const fing = vnoise(a * 70 + wu * 2 + e * 12, e * 30 + ld * 2, 704) - 0.5;
  const teeth = vnoise(a * 190, e * 260 + ld * 5, 705) - 0.5;
  const far = sstep(300, 1100, d);
  let s = (big - lerp(0.36, 0.47, far) + (G.fill - 1) * 0.2) * 6 + fing * 0.9 + teeth * 0.5 + 0.25 * g;
  const edge = vnoise(a * 16 + 4, ld * 2.2, 706) - 0.5;
  s -= 0.5 * sstep(0.7, 1.1, v + edge * 0.9) + 0.35 * sstep(0.25, -0.1, v - edge * 0.7);
  return s;
}
