import { clamp, sstep } from '../solver/common.js';

const C = (friction, restitution, density, rolling, reposeDeg, cushion, rough, obstacle) => ({
  friction,
  restitution,
  density,
  rolling,
  repose: (reposeDeg * Math.PI) / 180,
  cushion,
  rough,
  obstacle,
});
export const CLASSES = {
  rock: C(0.6, 0.55, 2750, 0.35, 45, 0.04, 0.3, 0.1),
  lava: { ...C(1.2, 0.0, 2500, 1.0, 90, 0.5, 0, 0.3), absorb: true },
  clinker: C(0.8, 0.4, 1500, 0.24, 38, 0.1, 0.45, 0.22),
  talus: C(0.7, 0.45, 1800, 0.18, 35, 0.05, 0.45, 0.19),
  scoria: C(0.75, 0.4, 1000, 0.22, 33, 0.1, 0.3, 0.2),
  cinder: C(0.7, 0.35, 1100, 0.26, 33, 0.1, 0.25, 0.22),
  ash: C(0.65, 0.25, 1100, 0.3, 32, 0.18, 0.15, 0.15),
  snow: C(0.4, 0.15, 500, 0.25, 38, 0.25, 0.1, 0.2),
  sediment: C(0.6, 0.32, 1600, 0.25, 32, 0.14, 0.2, 0.22),
};

export function makeSurface(W, ground) {
  const classes = JSON.parse(JSON.stringify(CLASSES));
  if (W.surfaceClasses)
    for (const [k, v] of Object.entries(W.surfaceClasses)) {
      const known = !!CLASSES[k],
        c = (classes[k] ||= { ...CLASSES.talus });
      for (const f of known ? ['friction', 'density'] : ['friction', 'restitution', 'density'])
        if (Number.isFinite(v?.[f])) c[f] = v[f];
    }
  const make = (kind, loose, src) => {
    const c = classes[kind] || classes.rock;
    return {
      kind,
      friction: src?.friction ?? c.friction,
      restitution: (CLASSES[kind] ? null : src?.restitution) ?? c.restitution,
      obstacle: c.obstacle,
      loose,
      density: src?.density ?? c.density,
      rolling: c.rolling,
      cushion: c.cushion,
      rough: c.rough,
      absorb: !!c.absorb,
    };
  };
  const S = (k, x, z) => (W.sample ? W.sample(k, x, z) || 0 : 0);
  return {
    classes,
    make,
    at(x, z) {
      if (W.surface) {
        const s = W.surface(x, z);
        if (s) return make(s.kind || 'rock', s.loose || 0, s);
      }
      if (W.surfaceAt) {
        const s = W.surfaceAt(x, z);
        if (s) return make(s.cls || s.kind || 'rock', Number.isFinite(s.depth) ? s.depth : (s.loose || 0) * 0.3, s);
      }
      if (S('lava', x, z) > 0.5) return make('lava', 0);
      const sl = Math.hypot(ground(x + 2, z) - ground(x - 2, z), ground(x, z + 2) - ground(x, z - 2)) / 4,
        hold = 1 - sstep(0.55, 0.95, sl);
      const ld = W.layers?.lavaDist ? S('lavaDist', x, z) : 1e3;
      if (S('snow', x, z) > 0.65 && hold > 0.3) return make('snow', 0.3 * hold);
      if (ld < 12) return make('clinker', 0.3 * hold);
      const sc = S('scoria', x, z),
        ash = S('ash', x, z),
        deb = S('debris', x, z);
      if (ash > 0.55) return make('ash', 0.3 * ash * hold);
      if (sc > 0.5) return make('scoria', 0.4 * hold);
      if (deb > 0.4) return make('talus', 0.2 * hold);
      return make('rock', clamp(0.06 * ash) * hold);
    },
  };
}
