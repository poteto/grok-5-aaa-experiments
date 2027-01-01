import { vnoise, hash2, sstep } from '../trees/util.js';
export const PEAKS = { y0: 150, y1: 200, d0: 1850, d1: 2050 };

export function onPeaks(x, z, y) {
  const d = Math.hypot(x, z);
  if (d < PEAKS.d0) return 0;
  const b = Math.atan2(x, -z) * 57.3,
    lo = 25 * sstep(-36, -31, b) * (1 - sstep(-14, -10, b));
  return sstep(PEAKS.d0, PEAKS.d1, d) * sstep(PEAKS.y0 - lo, PEAKS.y1 - lo, y);
}

export function peaksRag(x, z, y) {
  const r = (vnoise(x / 140, z / 140, 771) - 0.5) * 50 + (vnoise(x / 40, z / 60, 772) - 0.5) * 30;
  return onPeaks(x, z, y + r);
}
export const pickPeak = (x, z, y, s) => peaksRag(x, z, y) > 0.15 + 0.7 * hash2(Math.floor(x * 2), Math.floor(z * 2), s);

export function clearPeaks(planted) {
  const out = [];
  for (const t of planted) {
    if (!t.gv?.list || Math.hypot(t.x, t.z) < PEAKS.d0 - 150) {
      out.push(t);
      continue;
    }
    if (t.fl && Math.hypot(t.x, t.z) > 1500) continue;
    const L = t.gv.list.filter((e) => !pickPeak(e.x, e.z, e.y, 773));
    if (L.length) {
      t.gv.list = L;
      out.push(t);
    }
  }
  return out;
}
