import { rng, inView, pathDist } from './wild-core.js';
import { fromSun, toSun } from './light-field.js';

export const CASTERS = [
  [11, 4.3, 0.3],
  [14, 5.6, 0.25],
  [12.5, 7.2, 0.32],
  [17, 8.6, 0.25],
  [19, 10.4, 0.3],
  [22, 12.2, 0.32],
  [24, 14.5, 0.25],
  [27, 17, 0.3],
  [7, -3.0, 0.25],
  [11, -4.2, 0.3],
  [9, -5.6, 0.25],
  [14, -7, 0.3],
];

export function casters(L, C, api, remove) {
  const R = rng(616);
  const pick = (d) => api.by.birch.reduce((b, i) => (Math.abs(C[i].d - d) < Math.abs(C[b].d - d) ? i : b));
  const spots = CASTERS.map(([a, c, d]) => ({ a, c, d, p: fromSun(a, c) })).filter(
    (s) => !api.shadesFox(s.p[0], s.p[1], 18, 0.2) && pathDist(s.p[0], s.p[1]) > 3,
  );
  remove(L, C, (t, c) => {
    if (t.wild || t.far || t.mass || t.fixed || t.log) return false;
    const [a, cc] = toSun(t.x, t.z);
    if (a < 9 || a > 45 || inView(t.x, t.z, 1.5)) return false;
    if (!((cc > 3.8 && cc < 18) || (cc < -2.6 && cc > -8))) return false;
    return R() < 0.8;
  });
  for (const s of spots) {
    if (inView(s.p[0], s.p[1], 0.3)) continue;
    const i = pick(s.d);
    api.make(s.p[0], s.p[1], i, Math.min(1.25, Math.max(0.9, s.d / C[i].d)), {
      fixed: 1,
      tx: 0,
      tz: 0,
      keepLight: 1,
      girth: 1.15,
    });
  }
}

export function shade(src) {
  const rep = (a, b) => {
    if (!src.includes(a)) {
      console.warn('[storm] snow missing ' + a);
      return;
    }
    src = src.replace(a, () => b);
  };
  rep('let up = sunShadowCheap(wp + L * 7.0);', 'let up = sunShadowCheap(wp + L * 22.0);');
  rep('near = mix(0.62, 0.15, max(up, side * 0.6));', 'near = mix(0.5, 0.08, max(up, side * 0.8));');
  rep(
    'let v = mix(o.sharp * 0.3, max(o.sharp, near * mix(0.7, 1.0, w)), pl);',
    'let v = mix(o.sharp * 0.75, max(o.sharp, near * mix(0.7, 1.0, w)), pl);',
  );
  rep('let swell = face / (1.0 + abs(face));', 'let swell = face * 1.3 / (1.0 + abs(face * 1.3));');
  return src;
}
