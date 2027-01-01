import { loadAll, applyLook, fetchBin } from './build.js';
import { orient } from './pack.js';
import CFG from './config.js';
import { decode, restSources } from './rest.js';
import { arm, cullFrame, hold, settle } from './cull.js';
import { release } from './rec.js';

const setOn = (on, env) => {
  const look = env?.ctx?.services?.station?.look;
  if (look) look.invOn = on ? 1 : 0;
};

async function hand(env) {
  const ctx = env.ctx,
    opts = ctx.options || {},
    st = ctx.services.station || {};
  applyLook(st.look, opts);
  const useRest = CFG.restCache !== false;
  const cacheP =
    useRest && (CFG.files || []).includes('rest.bin')
      ? fetchBin('rest.bin')
          .then((b) => b && decode(b))
          .catch(() => null)
      : null;
  const cams = (env.cameras || []).map((c) => ({ ...c, fovY: c.fovY ?? 2 * Math.atan(12 / (c.focalMm || 35)) }));
  const B = await loadAll(env.world, {
    opts,
    services: ctx.services,
    cams: cams.length ? cams : null,
    ground: st.ground ? (x, z) => st.ground.at(x, z) : undefined,
  });
  const bias = (CFG.bias ?? 1) / B.quality;
  const cull = CFG.cull !== false && opts.invLodCull !== false ? B.cull : null,
    masks = new Map();
  let RS = null;
  if (useRest)
    try {
      const cache = cacheP && (await cacheP);
      let lib = null;
      try {
        lib = { ...(await import('../lodcore/host/simplify.js')), ...(await import('../lodcore/host/format.js')) };
      } catch {
        lib = null;
      }
      if (cache || lib) RS = restSources(B.pieces, cache, lib);
    } catch (e) {
      console.warn('[invlod] remainders left to the core: ' + e);
      RS = null;
    }
  const later = [],
    owned = new Set(),
    given = [];
  const give = (s) => {
    given.push(s);
    env.add(s);
  };
  if (RS)
    RS.srcs.forEach(({ mesh, key, ...s }, i) => {
      owned.add(mesh);
      const name = 'invert-rest-' + i;
      if (cull?.rest[key]) masks.set(name, cull.rest[key]);
      give({
        ...s,
        replaces: [mesh],
        name,
        group: 'invert-rest',
        keep: true,
        shadow: 'base',
        bias: CFG.restBias ?? 0.6,
      });
    });
  if (RS) for (const m of RS.whole) if (!owned.has(m)) later.push(m);
  let n = 0,
    tris = 0,
    first = null;
  const done = new Set();
  for (const G of B.pieces) {
    const rep = new Map();
    for (const h of G.hide) {
      if (RS && RS.handled.has(h.mesh)) {
        if (owned.has(h.mesh)) rep.set(h.mesh, { mesh: h.mesh, all: true });
        continue;
      }
      let r = rep.get(h.mesh);
      if (!r) rep.set(h.mesh, (r = { mesh: h.mesh, ranges: [], instances: [], all: false }));
      if (h.all) r.all = true;
      else if (h.inst !== undefined) r.instances.push(h.inst);
      else if (h.i1 > h.i0) r.ranges.push([h.i0, h.i1]);
    }
    const replaces = [];
    for (const r of rep.values()) {
      if (r.all) replaces.push(r.mesh);
      else {
        if (r.instances.length) replaces.push({ mesh: r.mesh, instances: r.instances });
        if (r.ranges.length) replaces.push({ mesh: r.mesh, ranges: r.ranges });
      }
    }
    if (!G.levels[0].geo.ni) {
      later.push(...replaces);
      continue;
    }
    let L = G.levels;
    if (CFG.level !== undefined && CFG.level !== null) L = [L[Math.min(CFG.level, L.length - 1)]];
    for (const l of L)
      if (!done.has(l.geo)) {
        done.add(l.geo);
        if (!B.baked) orient(l.geo);
      }
    tris += G.levels[0].geo.ni / 3;
    const src = {
      name: `invert-${G.part}-${n++}`,
      group: 'invert-' + G.part,
      geo: L[0].geo,
      ...(G.inst ? { instanced: true } : {}),
      replaces,
      joints: false,
      grain: false,
      keep: true,
      ...(L.length > 1 ? { levels: L.slice(1).map((l) => ({ geo: l.geo, error: l.err })) } : { reduce: 'none' }),
      bias: bias * (G.bias ?? CFG.partBias?.[G.part] ?? 1),
      shadow: 'base',
      ...(G.doubleSided ? { doubleSided: true } : {}),
    };
    if (cull && G.hid) masks.set(src.name, G.hid);
    first ||= src;
    give(src);
  }
  if (first) first.replaces.push(...later);
  if (cull && masks.size) arm(cull.R, masks);
  hold(given);
  globalThis.INVLOD_STATS = {
    ...B.stats,
    bold: !!CFG.bold,
    cheap: !!CFG.cheap,
    sources: n,
    srcTris: tris,
    core: 'shared',
    rest: RS ? { meshes: RS.whole.length, tris: RS.tris, cached: RS.cached, live: RS.live } : null,
  };
  ctx.services.invertlod = globalThis.INVLOD_STATS;
  console.log('[invlod] ' + JSON.stringify(globalThis.INVLOD_STATS));
}

export default {
  name: 'invert',
  off: 'invertlod',
  async build(env) {
    try {
      await hand(env);
    } finally {
      release();
    }
  },
  onToggle(on, env) {
    settle(globalThis.INVLOD_STATS);
    setOn(on, env);
  },
  onFrame(fr, on, env) {
    settle(globalThis.INVLOD_STATS);
    setOn(on, env);
    if (on) cullFrame(fr, globalThis.INVLOD_STATS);
  },
};
