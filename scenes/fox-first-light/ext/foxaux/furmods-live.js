import { live as groom } from './groom-live.js';
import { live as old } from './old-groom-live.js';
const pickLive = (all, pick) => {
  let cur = null;
  const o = {};
  for (const l of all) for (const k in l) o[k] = (...a) => cur?.[k]?.(...a);
  o.prepare = (P, spec, I) => {
    cur = pick(spec?.fx?.foxaux) || null;
    return cur?.prepare?.(P, spec, I);
  };
  o.needs = (k) => !!cur?.[k] && (!cur.needs || cur.needs(k));
  return o;
};

let TUNE = null,
  done = false;
function applyTune(I) {
  done = true;
  const W = I.world,
    r = I.ctx?.renderer,
    g = {};
  for (const m of r?.modules || []) if (m.params && typeof m.params === 'object') g[m.name] = m.params;
  for (const [k, v] of Object.entries(W)) if (v && typeof v.params === 'object' && v.params) g[k] = v.params;
  Object.assign(g, W.tunables || {});
  g.hero ||= I.hero?.params;
  const own = I.ctx?.options?.tune || {},
    miss = [];
  for (const [path, v] of Object.entries(TUNE)) {
    if (path in own) continue;
    const ks = path.split('.'),
      last = ks.pop();
    let o = g;
    for (const k of ks) o = o?.[k];
    if (o && last in o) o[last] = v;
    else miss.push(path);
  }
  if (miss.length) console.warn('[foxaux] unknown tune: ' + miss.join(', '));
}
const coatGroom = {
  ...groom,
  needs: (k) =>
    k === 'frame'
      ? !!TUNE || (!!groom.frame && (!groom.needs || groom.needs(k)))
      : !!groom[k] && (!groom.needs || groom.needs(k)),
  prepare(P, spec, I) {
    TUNE = spec?.fx?.foxaux?.fur?.tune || null;
    done = false;
    const b = TUNE?.['fox.maxBudget'] ?? TUNE?.['hero.maxBudget'],
      o = I?.ctx?.options;
    if (b && o) o.hero = { ...(o.hero || {}), maxBudget: Math.max(b, o.hero?.maxBudget || 0) };
    return groom.prepare?.(P, spec, I);
  },
  attach(I) {
    if (TUNE && I?.mod?.update) {
      const up = I.mod.update;
      I.mod.update = function (f) {
        if (!done) applyTune(I);
        return up.call(this, f);
      };
    }
    return groom.attach?.(I);
  },
  frame(t, u, I) {
    if (TUNE && !done) applyTune(I);
    return groom.frame?.(t, u, I);
  },
};
export const groomLive = pickLive([coatGroom, old], (fx) => (fx?.fur ? coatGroom : old));
export const coatLive = (l) => pickLive([l], (fx) => (fx?.fur ? l : null));
