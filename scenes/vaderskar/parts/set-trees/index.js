import { createHeroes } from './render.js';

const knob = (value, min, max, label) => ({ value, min, max, label });
export const params = {
  albedo: knob(1, 0.3, 2.5, 'Foliage brightness'),
  tint: { value: [1, 1, 1], label: 'Foliage tint' },
  translucency: knob(1, 0, 3, 'Light through leaves'),
  occlusion: knob(1, 0, 1.6, 'Crown occlusion'),
  contrast: knob(1, 0.4, 2.5, 'Sun contrast'),
  sway: knob(1, 0, 3, 'Wind sway'),
  fullness: { ...knob(1, 0.6, 1.6, 'Leaf size'), shadows: true },
};
const look = (P) => {
  const t = P.tint || [1, 1, 1],
    a = P.albedo ?? 1;
  return {
    tint: [t[0] * a, t[1] * a, t[2] * a],
    broadleaf: 1,
    trans: P.translucency ?? 1,
    occlusion: P.occlusion ?? 1,
    contrast: P.contrast ?? 1,
    fullness: P.fullness ?? 1,
    wind: P.sway ?? 1,
  };
};
const dirOf = (s) => {
  const d = s?.dir || s?.sunDir || s;
  return d && d.length >= 3 && typeof d[0] === 'number' ? [d[0], d[1], d[2]] : null;
};

export async function init(ctx) {
  const O = (ctx.options && ctx.options.setTrees) || {};
  const hero = await createHeroes(ctx, { look: look(ctx.params || {}), options: O, sun: [...ctx.sun.dir] });
  if (!hero) return {};
  const setSun = (s) => {
    const d = dirOf(s);
    return d ? hero.setSun(d) : undefined;
  };
  return {
    setSun,
    prepare: (cam) => {
      const d = dirOf(cam?.sunDir || cam?.sun || ctx.sun);
      if (d) hero.setSun(d);
    },
    onParam(n, v, P) {
      hero.onLook(look(P));
    },
    stats: () => hero.stats(),
    dispose() {
      hero.dispose();
    },
  };
}
