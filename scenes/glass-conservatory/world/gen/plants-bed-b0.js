import { viewD } from './plants-field.js';
import { cameras } from './plants-dress.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { clamp } from './plants-flora.js';

const VIEWS = cameras(),
  FERN = ['athyrium', 'davallia', 'thelypteris', 'dryopteris'];

function seen(p) {
  const y = p.y + p.h * 0.6;
  let b = viewD(p.x, y, p.z, -1, 1.1);
  VIEWS.forEach((c, i) => {
    if (viewD(p.x, y, p.z, i, 1.1) < 99)
      b = Math.min(b, Math.hypot(c.c[0] - p.x, c.c[1] - y, c.c[2] - p.z) - (p.r || 0.4) * 0.5);
  });
  return b;
}

function swap(p, to, h) {
  const S = SPECIES[to];
  h = clamp(h, S.h[0], S.h[1]);
  const n = { ...p, species: to, h, r: crownR(to, h), cap: costOf(to, h, p.q ?? 0.5) * 1.1, off: [0, 0], opt: 0 };
  delete n.taxon;
  delete n.form;
  delete n.hero;
  if (to === 'fern') n.taxon = FERN[(p.seed >>> 5) % 4];
  return n;
}

export function bed(plants, env, o = {}) {
  const f = o.fine,
    forms = new Set(f.forms);
  return plants
    .map((p) => (p.y == null ? { ...p, y: env.ground(p.x, p.z) } : p))
    .map((p) =>
      p.species !== 'shrub' || p.comp || p.pot || p.hero || !forms.has(p.form) || seen(p) >= f.formAt
        ? p
        : p.h > 1.05
          ? swap(p, (p.seed >>> 4) % 3 ? 'areca' : 'kentia', p.h * 0.95)
          : swap(p, p.h < 0.4 ? 'maiden' : 'fern', p.h),
    );
}

export function opened(plants) {
  return plants.map((p) =>
    p.comp || p.pot || p.z < -9.25 || !/^(banana|strelitzia|fanpalm|lyrata|monstera)$/.test(p.species)
      ? p
      : p.h > 1.05
        ? swap(p, (p.seed >>> 4) % 3 ? 'areca' : 'kentia', p.h)
        : swap(p, 'fern', p.h),
  );
}
