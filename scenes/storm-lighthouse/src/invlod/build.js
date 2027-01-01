import { PARTS } from './parts.js';
import CFG from './config.js';
import { makeCtx, checkPieces, append } from './ctx.js';
import { measure, boxOf } from './match.js';

function matchLevels(list, ctx) {
  const L = list.filter((p) => !p.keep && p.levels.length > 1 && p.levels[0].geo.ni);
  if (!L.length) return null;
  const nL = Math.max(...L.map((p) => p.levels.length));
  const chain = (k) => {
    const G = new ctx.Geo(50000);
    for (const p of L) append(G, p.levels[Math.min(k, p.levels.length - 1)].geo);
    return G;
  };
  const G0 = chain(0),
    box = boxOf(G0),
    seen = new Set(),
    views = [];
  for (const c of ctx.cams)
    if (!seen.has(c.id) && views.length < 4) {
      seen.add(c.id);
      views.push([c.pos[0] - box[0], c.pos[1] - box[1], c.pos[2] - box[2]]);
    }
  const o = { views, res: 256, shadow: false },
    ref = measure(G0, box, o),
    gains = [];
  const done = new Set(L.map((p) => p.levels[0].geo));
  for (let k = 1; k < nL; k++) {
    const m = measure(chain(k), box, o),
      gain = Math.min(1.2, Math.max(0.85, ref.lum / Math.max(1e-6, m.lum)));
    gains.push(+gain.toFixed(3));
    for (const p of L) {
      const g = p.levels[k]?.geo;
      if (!g || done.has(g)) continue;
      done.add(g);
      if (Math.abs(gain - 1) > 0.01)
        for (let v = 0; v < g.nv; v++)
          for (let c = 28; c < 31; c++) g.b[v * 32 + c] = Math.min(255, Math.round(g.b[v * 32 + c] * gain));
    }
  }
  return gains;
}

function holdCoverage(list, ctx) {
  let cut = 0;
  const G = new Map();
  list.forEach((p, i) => {
    if (p.keep || p.n || p.levels.length < 2 || !p.levels[0].geo.ni) return;
    const k = p.name || i;
    (G.get(k) || G.set(k, []).get(k)).push(p);
  });
  for (const L of G.values()) {
    const nL = Math.max(...L.map((p) => p.levels.length));
    const chain = (k) => {
      const g = new ctx.Geo(4096);
      for (const p of L) append(g, p.levels[Math.min(k, p.levels.length - 1)].geo);
      return g;
    };
    const g0 = chain(0),
      box = boxOf(g0),
      seen = new Set(),
      views = [];
    for (const c of ctx.cams)
      if (!seen.has(c.id) && views.length < 3) {
        seen.add(c.id);
        views.push([c.pos[0] - box[0], c.pos[1] - box[1], c.pos[2] - box[2]]);
      }
    const o = { views, res: 192, shadow: false, lights: [[0, 1, 0]] },
      ref = measure(g0, box, o).cov;
    for (let k = 1; k < nL; k++) {
      const g = chain(k),
        r = g.ni ? measure(g, box, o).cov / Math.max(ref, 1e-6) : 0;
      if (Math.abs(r - 1) > (CFG.covTol ?? 0.06)) {
        for (const p of L)
          if (p.levels.length > k) {
            p.levels.length = k;
            cut++;
          }
        break;
      }
    }
  }
  return cut;
}

import { makeView, sampleCams, fromList, filmCamera } from './view.js';
import * as BAKED from './baked.js';
import { fetchBin } from './fetch.js';
import { regions, hiddenMask } from './cull.js';
import { restSources } from './rest.js';

const num = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(+v) ? d : +v);
export const reliefOf = (opts = {}) => Math.min(2.5, Math.max(0, num(opts.invLodRelief, num(CFG.relief, 1))));
export const qualityOf = (opts = {}) => Math.min(3, Math.max(0.25, num(opts.invLodQuality, num(CFG.quality, 1))));

export function applyLook(look, opts = {}) {
  if (!look) return;
  const k = reliefOf(opts);
  look.invCast = (CFG.parts || ['tower']).includes('tower') ? Math.min(1.6, k) * (CFG.bold ? 1.6 : 1) : 0;
  look.invWet = num(opts.invLodWet, num(CFG.wet, 1));
  Object.assign(look, CFG.look || {});
}

export const inputsOf = (opts = {}) =>
  JSON.stringify({
    code: CFG.code || '',
    q: qualityOf(opts),
    r: reliefOf(opts),
    p: { ...CFG.params, ...(opts.invLod || {}) },
    x: [...(CFG.extraCams || []), ...(opts.invLodCams || [])].length,
    m: [CFG.match, CFG.covTol, CFG.perShot],
  });

export { fetchBin };

export async function loadAll(world, o = {}) {
  const t0 = performance.now(),
    opts = o.opts || {};
  let why = 'none';
  if ((CFG.files || []).includes('pieces.bin') && !opts.invLodLive) {
    try {
      const bytes = await fetchBin('pieces.bin'),
        H = bytes && BAKED.header(bytes);
      const cams = [
        ...(o.cams ||
          sampleCams(o.get || ((t) => filmCamera(t, o.services))).map((c) => ({
            position: c.pos,
            target: c.target,
            fovY: c.fovY,
          }))),
      ];
      let M = null;
      if (!H) why = 'unreadable';
      else if (H.inputs !== inputsOf(opts)) why = 'settings differ';
      else if (!BAKED.covers(H.cams, cams)) why = 'cameras moved';
      else if (typeof (M = BAKED.bind(H, world)) === 'string') why = M;
      else {
        const t1 = performance.now(),
          pieces = BAKED.decode(bytes, H, M);
        delete globalThis.INVLOD_FETCH['pieces.bin'];
        return {
          pieces,
          baked: true,
          cull: H.cull || null,
          quality: qualityOf(opts),
          relief: reliefOf(opts),
          stats: {
            ...H.stats,
            builtMs: H.stats.ms,
            baked: true,
            waitMs: Math.round(t1 - t0),
            ms: Math.round(performance.now() - t0),
          },
        };
      }
    } catch (e) {
      why = String(e.message || e);
    }
    console.warn('[invlod] generating at load: ' + why);
  }
  if (globalThis.INVLOD === undefined) {
    console.warn('[invlod] base meshes stay');
    return { pieces: [], quality: qualityOf(opts), relief: reliefOf(opts), stats: { baked: false, why, parts: {} } };
  }
  const B = await buildAll(world, o);
  B.stats.baked = false;
  B.stats.why = why;
  return B;
}

function shotOf(view, c) {
  let b = 0,
    d = 1e9;
  for (const v of view.cams) {
    const q = Math.hypot(v.pos[0] - c.position[0], v.pos[2] - c.position[2]);
    if (q < d) {
      d = q;
      b = v.shot;
    }
  }
  return b;
}

export async function buildAll(world, o = {}) {
  const t0 = performance.now(),
    opts = o.opts || {};
  const quality = qualityOf(opts),
    relief = reliefOf(opts);
  const get = o.get || ((t) => filmCamera(t, o.services));
  const extra = [...(CFG.extraCams || []), ...(opts.invLodCams || []), ...(o.extra || [])];
  const view = makeView(
    world,
    o.cams ? fromList(o.cams, CFG.perShot || 4, extra) : sampleCams(get, CFG.perShot || 4, extra),
    { height: o.height || 1080 },
  );
  const tView = performance.now() - t0;
  const params = { ...CFG.params, ...(opts.invLod || {}), relief };
  for (const P of PARTS) params[P.name + '_k'] = relief * num(params[P.name + '_k'], 1);
  const ctx = makeCtx(world, view, { quality, opts, params, ground: o.ground });
  ctx.relief = relief;
  const pieces = [],
    stats = { viewMs: Math.round(tView), quality, relief, parts: {}, stones: ctx.stones.length };
  for (const P of PARTS) {
    const t = performance.now();
    try {
      const list = checkPieces(await P.build(ctx), P.name, ctx);
      const cut =
        CFG.match === false || !(CFG.holdCoverage || ['lantern']).includes(P.name) ? 0 : holdCoverage(list, ctx);
      const gains =
        CFG.match === false || (CFG.ownMatch || ['lantern']).includes(P.name) ? null : matchLevels(list, ctx);
      for (const p of list) pieces.push(p);
      stats.parts[P.name] = {
        ...(ctx.report?.[P.name] ? { info: ctx.report[P.name] } : {}),
        ms: Math.round(performance.now() - t),
        pieces: list.length,
        tris: [0, 1, 2, 3].map((k) =>
          list.reduce((s, p) => s + p.levels[Math.min(k, p.levels.length - 1)].geo.ni / 3, 0),
        ),
        gains,
        cut,
      };
    } catch (e) {
      console.error('[invlod] part ' + P.name + ' failed: ' + (e.stack || e));
      stats.parts[P.name] = { error: String(e.stack || e) };
    }
  }
  let cull = null;
  const R =
    CFG.cull === false
      ? null
      : regions(o.cams ? o.cams.map((c) => ({ pos: c.position, shot: shotOf(view, c) })) : view.cams);
  if (R && R.length > 1 && R.length <= 8) {
    cull = { R, rest: {} };
    let hid = 0;
    for (const p of pieces) {
      if (p.keep || !p.levels[0].geo.ni) continue;
      const m = hiddenMask(view, p.levels[0].geo, p.n || null, R.length);
      if (m && m !== (1 << R.length) - 1) {
        p.hid = m;
        hid++;
      }
    }
    if (o.restCache)
      restSources(pieces, o.restCache, null).srcs.forEach((s) => {
        const m = hiddenMask(view, s.geo, null, R.length);
        if (m) cull.rest[s.key] = m;
      });
    stats.culled = hid;
  }
  stats.ms = Math.round(performance.now() - t0);
  return { pieces, ctx, view, stats, quality, relief, cull };
}
