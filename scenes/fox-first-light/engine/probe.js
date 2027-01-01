import { shown } from './timeline.js';
import { BEAT_LIST, SHOTS, CUT, DURATION } from '../world/layout.js';
export function makeProbe(ctrl, r, world, E = CUT) {
  const sc = (t) => t + E.t0,
    ph = lazyPhysics(world.physics);
  const hooks = [
      'encodePre',
      'drawShadow',
      'drawOpaque',
      'drawSky',
      'drawTransparent',
      'encodeTransparent',
      'drawTransparentDepth',
      'encodeSplats',
      'encodeAfterOpaque',
    ],
    saved = new Map();
  const mod =
    (...names) =>
    (on) => {
      for (const m of r.modules)
        if (names.includes(m.name)) {
          if (!saved.has(m)) saved.set(m, Object.fromEntries(hooks.map((h) => [h, m[h]])));
          for (const h of hooks) m[h] = on ? saved.get(m)[h] : undefined;
          m._off = !on;
        }
    };
  const W = world.features || {},
    F = Object.assign(
      {},
      ...r.modules.filter((m) => m.name === 'fox' || m.name === 'fur').map((m) => m.features || {}),
    );
  const sw = {
    hero: (on) => {
      mod(
        'fox',
        'fur',
        ...r.modules.filter((m) => m.hero || (m.hero === undefined && /^(prey|vole)/i.test(m.name))).map((m) => m.name),
      )(on);
      W['snowair.coat']?.(on);
    },
    coatFit: F.coatFit,
    shareLight: F.shareLight,
    terrain: mod('terrain', 'land'),
    snowDeform: W.snowDeform,
    snowDetail: W.snowDetail,
    snowair: W.snowair,
    undergrowth: r.modules.some((m) => m.name === 'cover' || m.name === 'undergrowth')
      ? mod('undergrowth', 'cover')
      : null,
    fx: mod('fx', 'snowair', ...r.modules.filter((m) => m.fx).map((m) => m.name)),
  };
  for (const m of r.modules) if (m.listed) sw[m.name] = mod(m.name);
  Object.assign(sw, world.probeFeatures || {});
  for (const k of Object.keys(sw)) if (!sw[k]) delete sw[k];
  return {
    beats: cover(shown(world.filmBeats ? world.filmBeats() : BEAT_LIST, E), E.t1 - E.t0),
    shots: shown(
      SHOTS.map(({ id, t0, t1 }) => ({ id, t0, t1 })),
      E,
    ),
    sunDir: [...r.sun.dir],
    state(t) {
      const f = world.fox.evaluate(sc(t)),
        c = f.com,
        bounds = f.bounds || { min: [c[0] - 0.6, c[1] - 0.3, c[2] - 0.6], max: [c[0] + 0.6, c[1] + 0.3, c[2] + 0.6] };
      return { fox: { ...f, bounds: world.fox.prey ? withPrey(bounds, world.fox.prey, sc(t)) : bounds } };
    },
    groundHeight: (x, z) => world.terrain.height(x, z),
    occluders:
      world.filmOccluders ||
      (world.forest?.trees || []).map((t) => ({ x: t.x, z: t.z, r: t.r, h: t.h })).concat(world.forest?.wild || []),
    joints: (t) => (world.fox.joints || world.motion.joints)(sc(t)),
    physics: (E.t0 || E.t1 !== DURATION) && ph ? shiftPhysics(ph, E) : ph,
    heroFeature: 'hero',
    fxFeature: 'fx',
    features: Object.keys(sw),
    setFeature(name, on) {
      (sw[name] || W[name] || F[name])?.(!!on);
      r.resetHistory();
    },
  };
}

const cover = (L, D) => {
  if (L.length) {
    if (L[0].t0 > 0) L[0].t0 = 0;
    if (L.at(-1).t1 < D) L.at(-1).t1 = D;
  }
  return L;
};

function withPrey(b, prey, t) {
  const s = prey?.at?.(t);
  if (!s?.p || s.v === 0) return b;
  const r = Math.max(0.1, prey.size?.len || 0);
  return { ...b, min: b.min.map((v, i) => Math.min(v, s.p[i] - r)), max: b.max.map((v, i) => Math.max(v, s.p[i] + r)) };
}

function lazyPhysics(ph) {
  if (ph?.provider?.probe) return ph.provider.probe;
  if (!ph) return undefined;
  const o = { version: 1, source: 'audit', units: 'SI', switches: {} };
  for (const k of ['sample', 'contacts', 'ground', 'groundAt', 'events', 'summary', 'hash'])
    o[k] = async (...a) => (await ph.probe())[k](...a);
  return o;
}

function shiftPhysics(p, E) {
  const a = E.t0,
    b = E.t1,
    o = { ...p };
  for (const k of ['sample', 'contacts', 'slipAt']) if (p[k]) o[k] = (t, ...r) => p[k](t + a, ...r);
  for (const k of ['ground', 'groundAt']) if (p[k]) o[k] = (x, z, t, ...r) => p[k](x, z, t + a, ...r);
  o.events = async (t0 = 0, t1 = b - a, type) =>
    (await p.events(t0 + a, t1 + a, type)).map((e) => ({ ...e, t: e.t - a }));
  o.summary = (t0 = 0, t1 = b - a, ...r) => p.summary(t0 + a, t1 + a, ...r);
  return o;
}
