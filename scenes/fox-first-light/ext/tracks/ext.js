import { readBody, legCross } from './body.js';
import { buildGround } from './ground.js';
import { buildHybrid } from './hybrid.js';
import { filtCode } from './field.js';
import { KNOBS, shadeCode } from './shade.js';
import { clamp } from './util.js';
import * as LAYOUT from '../../world/layout.js';

export const CFG = {
  ground: {
    prints: {
      depth: 0.078,
      width: 0.0205,
      length: 0.029,
      wall: 0.019,
      mouth: 0.024,
      mouthD: 0.013,
      slumpK: 0.6,
      rimW: 0.8,
      dragK: 0.7,
      drag: 0.07,
      dragD: 0.02,
      spoil: 0.01,
      colOut: 0.3,
      vary: 1.6,
      taper: 0.3,
      arc: 0.7,
      join: 0.3,
      kid: 0.8,
      across: 0.97,
      alongK: 0.95,
      gap: 0.26,
      ridge: 0.35,
      clumpy: 1.2,
      spread: 1.0,
      ragged: 1.2,
      phys: 1,
      odd: 0.8,
      tidy: 1,
      walk: 0.012,
      v2: 1,
      dMin: 0.056,
      dMax: 0.095,
      tear: 0.85,
      jit: 0.03,
      mixK: 1.0,
      split: 0.35,
      pairR: 0.13,
      pairJ: 0.35,
      furrow: 0.5,
      tidyT: 3,
      faintK: 0.45,
      mech: { norm: 34, hetero: 0.9, alpha: 0.1 },
      reg: 0.9,
      crumbs: 3,
      paw: 1.0,
      spoilMax: 0.016,
      link: 1.0,
      rough: 0.7,
    },
  },
  soft: 0.45,
};
const st = { A: null, cache: null, log: [], ok: true };
const pick = (c) => ({ tileOff: c.tileOff, keyT: c.keyT, keyI: c.keyI, data: c.data, seek: c.seek, swells: c.swells });
const setSwells = (api, c) => {
  for (let i = 0; i < 9; i++) api.data(6 + i, c.swells?.[i] || [0, 0, 0, 0]);
};
const join = (a, b = {}) => ({ ...a, ...b, prints: { ...a.prints, ...b.prints } });

export const ext = {
  name: 'tracks',
  order: 10,
  knobs: { ...KNOBS, geo: 0 },
  options: { pwTrail: false },
  data: 15,
  early(ctx) {
    if (ctx.options.tracks === false) st.ok = false;
  },
  snow(cache, ctx) {
    if (!st.ok) return cache;
    const { W, fox, height, t1, seed, route, O, makeCache } = ctx;
    try {
      const A = readBody(W, height, t1, -0.5, {
        edit: O.fullClock ? { t0: 0, t1 } : LAYOUT.CUT || LAYOUT.EDIT,
        impact: fox?.impact,
      });
      if (!A.steps.length && !A.dive) throw new Error('no contacts');
      let stances = [];
      try {
        stances = W.physics?.stances || [];
      } catch {}
      const base = join(CFG.ground, O.tracksGround);
      if (O.tracksAlt?.length)
        base.grid = [base, ...O.tracksAlt.map((g) => join(base, g))].flatMap((g) =>
          buildGround(A, { seed, route, makeCache, stances, params: g.prints, plan: true }).map((p) => ({
            x: p.x,
            z: p.z,
            t0: p.t0,
          })),
        );
      const build = (p) => buildHybrid(A, cache, fox?.impact, { seed, route, makeCache, stances, params: p });
      const c = build(base);
      c.stats.host = cache.stats?.ms;
      console.log('tracks', JSON.stringify(c.stats));
      if (O.tracksAlt?.length) {
        st.alts = [pick(c), ...O.tracksAlt.map((g) => pick(build(join(base, g))))];
        c.swapBytes = Math.max(...st.alts.map((a) => a.data.byteLength));
        c.onField = (F) => {
          st.F = F;
          st.cur = 0;
        };
      }
      st.A = A;
      st.cache = c;
      return c;
    } catch (e) {
      st.ok = false;
      st.cache = null;
      console.error('tracks failed', e?.stack || e);
      return cache;
    }
  },
  shader(code, label) {
    if (!st.cache) return code;
    if (label === 'field_filt') return filtCode(code, st.cache.zone, CFG.soft);
    if (label === 'snowSurface') {
      try {
        return shadeCode(code, st.log);
      } catch (e) {
        console.error(e.message);
        return code;
      }
    }
    return code;
  },
  create(ctx, api) {
    const W = ctx.world;
    W.tracks = st;
    if (!st.cache) {
      api.params.k = 0;
      return;
    }
    if (st.log.length) console.warn('tracks splices missing', st.log.join(' | '));
    const Z = st.cache.zone;
    api.data(5, [Z.x, Z.z, Z.r, 0]);
    setSwells(api, st.cache);
  },
  update(f, api) {
    const A = st.A;
    if (!A) return;
    const t = f.time;
    if (st.F) {
      const g = clamp(Math.round(api.params.geo), 0, st.alts.length - 1);
      if (g !== st.cur) {
        st.cur = g;
        st.F.swap(st.alts[g]);
        setSwells(api, st.alts[g]);
      }
    }
    for (let j = 0; j < 4; j++) {
      const ft = A.feet[j];
      if (!ft) {
        api.data(j, [0, 0, 0, 0]);
        continue;
      }
      const s = A.footAt(ft, t),
        c = legCross(A, ft, t);
      api.data(j, [c[0], c[1], clamp(1 + (s[3] - 0.01) / 0.08, 0, 1), s[3]]);
    }
    const e = A.ev(t),
      c = e.com || e.root;
    if (c) {
      const hg = c[1] - A.height(c[0], c[2]);
      api.data(4, [
        c[0],
        c[2],
        Math.max(0.001, clamp(1 - (hg - 0.25) / 0.4, 0, 1)),
        e.fwd ? Math.atan2(e.fwd[2], e.fwd[0]) : 0,
      ]);
    }
  },
};
