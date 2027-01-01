//
import { BASE, PRESETS, STORMS } from './presets.js';

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
export const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) o[k] = isObj(b[k]) && isObj(a[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};

//
const RIVALS = {
  planet: [
    ['dir', 'center', 'limb', 'horizon'],
    ['size', 'fill', 'dist'],
  ],
  sun: [['dir', 'view', 'follow', 'phase', 'scene']],
  rings: [['axis', 'tilt', 'through', 'pole']],
  clouds: [['axis', 'angle', 'leanLimb']],
};
export function layer(a, b, top = true) {
  if (!b) return a;
  const o = merge(a, b);
  for (const g in RIVALS)
    if (isObj(b[g]) && isObj(o[g]))
      for (const set of RIVALS[g])
        if (set.some((k) => b[g][k] != null)) for (const k of set) if (!(k in b[g])) delete o[g][k];
  if (top && b.rings?.through && b.rings?.r0 == null && o.rings) {
    delete o.rings.r0;
    delete o.rings.r1;
    o.rings.width ??= 0.3;
  }
  if (top && b.rings?.pole && b.rings?.r0 == null && o.rings) {
    o.rings.r0 ??= 1.15;
    o.rings.r1 ??= 2.0;
    if (b.rings?.front == null) o.rings.front = 1;
  }
  if (top && b.clouds?.scale != null && b.clouds.fit == null) o.clouds.fit = 0;
  if (top && b.clouds?.angle != null && b.clouds.align == null) o.clouds.align = 0;
  //
  if (top && isObj(b.planet) && RIVALS.planet[0].some((k) => b.planet[k] != null)) {
    if (o.clouds) {
      o.clouds = { ...o.clouds };
      if (b.clouds?.at == null) delete o.clouds.at;
      if (b.clouds?.heroAt == null) delete o.clouds.heroAt;
      if (b.clouds?.align == null && o.clouds.align != null) o.clouds.align = Math.min(o.clouds.align, 0.25);
    }
    if (o.shadow && b.shadow?.at == null) {
      o.shadow = { ...o.shadow, shift: o.shadow.shift || -0.03 };
      delete o.shadow.at;
    }
    if (o.rings?.through && !RIVALS.rings[0].some((k) => b.rings?.[k] != null)) {
      o.rings = {
        ...o.rings,
        through: null,
        auto: true,
        pole: [a.planet?.center?.[0] > 0 ? -14 : 14, 20],
        width: b.rings?.width ?? 0.3,
        mid: 0.5,
      };
      if (b.rings?.front != null) o.rings.autoFront = b.rings?.front;
      if (b.rings?.toward == null) delete o.rings.toward;
    }
  }
  return o;
}

/*                                                                                                        */
export function normalise(X) {
  if (X == null) return null;
  if (X === false) return { off: true };
  if (X === true) return {};
  if (typeof X === 'string') return { preset: X };
  if (!isObj(X)) return null;
  const o = { ...X };
  if (o.rise === true) o.rise = {};
  if (o.rise === 'scene') o.rise = { scene: true };
  if (o.fill != null) {
    o.planet = { fill: o.fill, ...(o.planet || {}) };
    delete o.fill;
  }
  if (Array.isArray(o.rise)) o.rise = { at: o.rise };
  if (Array.isArray(o.limb)) {
    o.planet = { limb: o.limb, ...(o.planet || {}) };
    delete o.limb;
  }
  if (o.radius != null) {
    o.planet = { size: o.radius, ...(o.planet || {}) };
    delete o.radius;
  }
  if (Array.isArray(o.center)) {
    o.planet = { center: o.center, ...(o.planet || {}) };
    delete o.center;
  }
  if (Array.isArray(o.light)) {
    o.sun = { view: o.light, ...(o.sun || {}) };
    delete o.light;
  }
  if ('ring' in o) {
    o.rings = o.ring;
    delete o.ring;
  }
  if (o.rings === false || o.rings === null) o.rings = { gain: 0 };
  if (typeof o.rings === 'number') o.rings = { k: o.rings };
  if (o.rings === true) delete o.rings;
  if (o.shadow === false) o.shadow = null;
  if (o.sun === 'scene') o.sun = { scene: true };
  return o;
}

function mirror(P) {
  const m = (p) => p && [-p[0], ...p.slice(1)],
    mm = (p) => p && (Array.isArray(p[0]) ? p.map(m) : m(p));
  const o = JSON.parse(JSON.stringify(P));
  if (o.planet) {
    const G = o.planet;
    if (G.center) G.center = m(G.center);
    if (G.limb) G.limb = mm(G.limb);
    if (G.toward != null) G.toward = -180 - G.toward;
  }
  if (o.rings) {
    const R = o.rings;
    if (R.through) R.through = mm(R.through);
    if (R.toward) R.toward = m(R.toward);
    if (R.pole) R.pole = [-R.pole[0], R.pole[1]];
  }
  if (o.clouds) {
    const C = o.clouds;
    if (C.at) C.at = m(C.at);
    if (C.heroAt) C.heroAt = m(C.heroAt);
    if (C.angle != null) C.angle = -C.angle;
  }
  if (o.shadow?.at) o.shadow.at = m(o.shadow.at);
  if (o.rise?.at) o.rise.at = m(o.rise.at);
  return o;
}

/*                                                                */
export function resolve(list, sunRight) {
  let X = {};
  for (const x of list.map(normalise).filter(Boolean)) {
    if (X.off && !x.off) delete X.off; //
    if (x.preset && x.preset !== 'rise' && !x.rise) delete X.rise;
    X = layer(X, x, false);
  }
  if (X.off) return null;
  const name = X.rise ? 'rise' : X.preset || 'day';
  let P = PRESETS[name] || PRESETS.day;
  //
  //
  const flip = X.side ? (X.side === 'right') !== (name === 'rise') : !sunRight;
  if (flip) P = mirror(P);
  const K = layer(layer(BASE, P, false), X);
  if (K.rise === false) delete K.rise;
  if (K.rise) {
    K.rise = { ...K.rise, auto: !X.rise?.at && !X.side };
    if (K.rise.scene) {
      delete K.rise.at;
      K.rise.auto = false;
    }
  }
  if (K.sun?.scene) K.sun = {};
  if (K.rings?.k != null) K.rings = { ...K.rings, gain: (K.rings.gain ?? 0.3) * K.rings.k };
  if (typeof K.clouds?.hero === 'string') K.clouds = { ...K.clouds, hero: STORMS[K.clouds.hero] || STORMS.warm };
  return K;
}
