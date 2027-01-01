//
//
//
//
import { EARTH, LIGHT } from '../settings.js';
import * as shared from '../shared.js';
import { merge, lum, norm, perp, dot, cross, len, rot, clamp, camBasis } from '../util.js';
import { duskSun, globeOf, camOf } from './dusk-sun.js';
import { fitTerm, earthLight, TERM } from './dusk-earth.js';
import { duskPasses } from './dusk-pass.js';

const unit = (c) => {
  const y = lum(c) || 1;
  return c.map((v) => +(v / y).toFixed(4));
};
const earthHasDusk = () => EARTH?.dusk !== undefined;
const lightHasTint = () => LIGHT?.sunTint !== undefined;

//
const EARTH_STANDIN = {
  sunEl: 18,
  meter: 0.75,
  softRelief: 1.2,
  topKm: 20,
  shadow: 0.9,
  haze: 0.4,
  compose: 0.34,
  glint: 0.15,
  forward: 0.1,
  limbGain: 0.3,
  sky: { limbGain: 0.3 },
  veilK: 0.2,
  cloudCool: 0,
};
//
const EARTH_DUSK = {
  duskLight: 0.68,
  duskWarmth: 0.75,
  duskFloor: 0.38,
  duskSky: [0.08, 0.105, 0.155],
  duskAir: 0.8,
  duskSea: 0.5,
  twilight: 1.0,
  limbBlend: 0.01,
  limbBlendK: 0.6,
};
//
const LIGHT_STANDIN = { fill: 0.8, suit: { sun: 2.2, earth: 0.26, lean: 0.5, front: -0.3, sheen: 1.0 } };
const STEEL_STANDIN = { steel: { mirror: { scatter: 0.06, sunSheen: 0.2, close: { scatter: 0.05, sunSheen: 0.15 } } } };

/*                                                                                                                            */
function followSun(q, was) {
  const R = q.shot.planet?.rotation,
    now = q.shot.sun?.dir;
  if (!R || !was || !now || (q.shot.sky ?? 1) > 0) return;
  const rows =
    R.length === 9 ? [0, 3, 6].map((i) => Array.from(R).slice(i, i + 3)) : Array.from(R, (r) => Array.from(r));
  const a = norm(was),
    b = norm(now),
    ax = cross(a, b),
    ang = Math.acos(clamp(dot(a, b), -1, 1));
  const k = len(ax) > 1e-5 ? norm(ax) : perp([0, 1, 0], a);
  q.shot.planet = { ...q.shot.planet, rotation: rows.map((r) => rot(r, k, ang)) };
}

/*                                                            */
function asked(id) {
  const l = globalThis.__cfg?.outsideLook;
  return l && typeof l === 'object' ? merge(l, l[id] && typeof l[id] === 'object' ? l[id] : {}) : {};
}
const only = (o, K) => Object.fromEntries(Object.entries(o).filter(([k]) => K[k] !== undefined));

function settle(ctx, rec, S) {
  if (rec.duskSet) return;
  rec.duskSet = true;
  const D = S.finish?.dusk || {},
    held = !!rec.dusk?.held;
  const sunTint = unit(D.sunTint || [1, 0.68, 0.45]),
    sunGain = (D.sunGain ?? 1) * (held ? (D.heldGain ?? 0.75) : 1);
  rec.skyInfo = { ...(rec.skyInfo || {}), sunTint, sunGain };
  const G = rec.duskView,
    A = asked(rec.id);
  if (S.earth !== false) {
    const own = earthHasDusk() && !S.earth?.classic;
    //
    const scaled = own && EARTH.duskFollow !== undefined;
    const E = own
      ? { dusk: 1, sunEl: D.sunEl ?? (scaled ? 4 : 3), ...(scaled ? {} : only(EARTH_DUSK, EARTH)) }
      : { ...EARTH_STANDIN };
    //
    const up = rec.duskGlobe?.up || rec.hostEarth?.up,
      s = rec.sun?.dir || ctx.over?.sun?.dir;
    if (up && s && G && S.earth?.light === undefined) E.light = earthLight(camBasis(G.mid), up, s, D.term?.az);
    if (own) {
      if (!scaled)
        try {
          const K = merge(merge(EARTH, globalThis.__outsideLook?.earthOf?.(rec) || {}), E);
          const fit = fitTerm(rec, camOf(ctx), K, rec.duskTools || {}, D.term);
          if (fit) {
            rec.duskTerm = fit;
            Object.assign(E, only(fit, EARTH));
            if (D.sunEl != null) E.sunEl = D.sunEl;
          }
        } catch (e) {
          console.warn('outside look: dusk terminator', e);
        }
      Object.assign(E, D.earth || {});
    }
    S.earth = merge(merge(S.earth || {}, E), A.earth);
  }
  if (S.light !== false) {
    if (lightHasTint()) {
      const L = {
        sunTint,
        sunGain,
        fill: (S.light.fill ?? 1) * (D.fill ?? 0.8),
        fillTint: D.fillTint || [0.7, 0.9, 1.3],
      };
      //
      if (typeof LIGHT.shadeGain === 'number') L.shadeGain = (S.light.shadeGain ?? LIGHT.shadeGain) * (D.shade ?? 1.0);
      if (typeof LIGHT.shadeFloor === 'number') L.shadeFloor = Math.max(S.light.shadeFloor ?? 0, D.shadeFloor ?? 0.025);
      //
      const Mr = S.light.steel?.mirror;
      if (Mr)
        L.steel = {
          mirror: {
            gain: (Mr.gain ?? 1) * (D.mirror ?? 0.6),
            ...(Mr.close ? { close: { gain: (Mr.close.gain ?? Mr.gain ?? 1) * (D.mirror ?? 0.6) } } : {}),
          },
        };
      S.light = merge(S.light, merge(L, D.light));
    } else {
      S.light = merge(S.light, LIGHT_STANDIN);
      if (S.light.steel?.mirror) S.light = merge(S.light, STEEL_STANDIN);
    }
    if (A.light) S.light = merge(S.light, A.light);
  }
  if (held)
    S.finish = merge(S.finish, {
      dusk: { pass: { shadeGain: 0.6, steelGain: 0.65, steelDark: 0.45, ...(D.pass || {}) } },
    });
}

const dusk = {
  settings: {
    finish: {
      dusk: {
        sunTint: [1.0, 0.68, 0.45],
        sunGain: 1.0,
        heldGain: 0.75,
        sunEl: null,
        term: { ...TERM },
        earth: {},
        fill: 0.8,
        fillTint: [0.7, 0.9, 1.3],
        shade: 1.0,
        shadeFloor: 0.025,
        mirror: 0.6,
        light: {},
        sun: {},
        pass: {},
      },
    },
    shadow: { onSteel: { far: 0.85, close: 0.8 } },
    grade: { contrast: 1.12, saturation: 1.05, warm: 0.1, toe: 0.25 },
    curve: { shoulder: 0.45, guard: 0.9 },
    bloom: 0.07,
  },
  async sun(ctx, rec, S) {
    let place = null;
    try {
      place = (await import('../earth.js')).place;
    } catch {}
    rec.duskTools = { place };
    if (earthHasDusk())
      try {
        const w = await import('../earth/world.js');
        rec.duskTools.virtual = w.virtual;
      } catch {}
    rec.duskGlobe = S.earth === false ? null : globeOf(ctx, rec, place, EARTH);
    const r = duskSun(ctx, rec, S.finish?.dusk?.sun, rec.duskGlobe);
    if (!r) return null;
    const { G, ...info } = r;
    rec.duskView = G;
    rec.dusk = info;
    rec.mainSun = ctx.over?.sun?.dir ? Array.from(ctx.over.sun.dir) : null;
    return r.dir ? { dir: r.dir } : null;
  },
  pre: settle,
  build(ctx, rec, S) {
    settle(ctx, rec, S);
    return rec.sun?.dir ? { fx: (q) => followSun(q, rec.mainSun) } : {};
  },
  async create(device, c, view) {
    const S = view.now(),
      lit = S.light !== false,
      E = view.earth?.shots?.[view.i];
    view.duskTable = (cl) => shared.claimParts?.(c, view.i, cl) || null;
    return duskPasses(device, c, view, {
      sky: S.earth !== false && !(earthHasDusk() && E?.world),
      all: lit && !lightHasTint(),
      steel: lit && !lightHasTint(),
      ease: lit && lightHasTint(),
    });
  },
};

export const ALTS = { dusk };
