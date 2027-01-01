import { makeRng } from '../../../gen/plants-flora.js';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function heroShape(
  R,
  seed,
  { lg = 1.65, base = 1.08, sq = 0.87, neck = 0.19, full = 0.4, lop = 0.05, la = 1.2, lean = 0.14 } = {},
) {
  const r = makeRng(seed),
    ph = r() * 50,
    y0 = -base * R,
    y1 = lg * R,
    belly = base / (base + lg),
    L = [Math.cos(la), 0, Math.sin(la)];
  const rad = (t) => {
    if (t < belly) {
      const u = (belly - t) / belly;
      return R * Math.sqrt(Math.max(0, 1 - u * u));
    }
    const u = (t - belly) / (1 - belly),
      w = Math.min(1, u / 1.02),
      pw = 1.9 - full;
    return R * (neck * (1 - 0.15 * u) + (1 - neck) * (1 - w * w * (1.5 - 0.5 * w)) ** pw);
  };
  const axis = (t) => {
    const y = y0 + (y1 - y0) * t,
      k = lean * R * ss(0.35, 1, t) ** 1.3;
    return [L[0] * k, y, L[2] * k];
  };
  const sect = (a, t) => 1 + lop * Math.cos(a - la - 1.0) * Math.sin(Math.PI * t);
  return { R, ph, y0, y1, L, rad, axis, sect, ribs: 13, sq, top: axis(1), stalk: 0.25 * R, belly, neck };
}
