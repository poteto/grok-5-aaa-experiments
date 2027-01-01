import { resolve, globalOf, isObj, dot, mul, mad, norm, cross, len, perp, rot, clamp } from './stage.js';
const H = (globalThis.__earthHost ||= { recs: new Map() });
function publish() {
  if (H.api && globalThis.__star?.sky === H.api) return H.api;
  let done;
  H.ready = new Promise((r) => (done = r));
  H.done = done;
  H.impl = null;
  H.api = {
    kind: 'earth',
    ready: H.ready,
    info: (i) => (H.impl ? H.impl.info(i) : null),
    env: async (i, o) => {
      if (!H.impl) await H.ready;
      return H.impl ? H.impl.env(i, o) : null;
    },
    fill: (i) => (H.impl ? H.impl.fill(i) : null),
  };
  (globalThis.__star ??= {}).sky = H.api;
  return H.api;
}
function finish(impl) {
  H.impl = impl;
  H.done?.(impl ? H.api : null);
  if (!impl && H.api && globalThis.__star?.sky === H.api) delete globalThis.__star.sky;
  if (!impl) H.api = null;
}
/*                                                                                          */
export function announce(cfg) {
  if (globalOf(cfg) === false) return;
  if (H.impl || !H.api) {
    H.api = null;
    publish();
  }
  const R = (globalThis.__forgeFxReg ||= new Map());
  const hold = (f) => {
    if (typeof f !== 'function' || f.__earth) return f;
    const g = async (...a) => {
      if (H.api && !H.impl) await Promise.race([H.ready, new Promise((r) => setTimeout(r, 30000))]);
      return f(...a);
    };
    Object.assign(g, f);
    g.__earth = true;
    return g;
  };
  for (const [k, f] of R) R.set(k, hold(f));
  if (!R.__earth) {
    const set = Map.prototype.set;
    R.set = function (k, f) {
      return set.call(this, k, hold(f));
    };
    R.__earth = true;
  }
}
export function record(id, rec) {
  H.recs.set(id, rec);
}
export function reset() {
  H.recs.clear();
}
const opt = async (p) => {
  try {
    return await import(p);
  } catch {
    return {};
  }
};
/*                                                                                                   */
export async function around(inner, sky, config, ctx) {
  const film = ctx?.film;
  if (!film?.shots) return inner(sky, config, ctx);
  let wholeOf = () => null,
    aim = null;
  try {
    ({ wholeOf = wholeOf } = await opt('../../lib/whole.js'));
    aim = (await opt('../../direction/camera.js')).aimCamera || null;
  } catch {}
  const wants = [],
    undo = [];
  const setStage = (s, v) => {
    const was = s.look;
    undo.push(() => {
      s.look = was;
    });
    s.look = { ...(isObj(s.look) ? s.look : {}), skyStage: v };
  };
  const g = globalThis.__cfg,
    gk = g?.skyStage ? 'skyStage' : null;
  let hidden = [];
  const hostEarth = film.shots.some((s) => s.earth);
  try {
    film.shots.forEach((s, i) => {
      const w = wholeOf(s.id) || (s.adopted && wholeOf(s.adopted)) || null;
      let rec = H.recs.get(s.id) || H.recs.get(s.adopted);
      if (hostEarth && !s.earth) rec = { ...rec, noEarth: true };
      const r = resolve(s, ctx.config, w, rec);
      if (r?.K) {
        wants[i] = r.K;
        hidden.push([s, false]);
      } else if (r?.giant) hidden.push([s, r.giant]);
    });
  } catch (e) {
    console.error('earth:', e);
    wants.length = 0;
    hidden = [];
  }
  if (!wants.some(Boolean) && !hidden.length) {
    finish(null);
    return inner(sky, config, ctx);
  }
  if (wants.some(Boolean)) publish();
  const building = wants.some(Boolean)
    ? import('./sky.js').then((m) =>
        m.createEarth(ctx.device, { film, aim, wants, scale: sky.encoding?.exposureScale ?? 1 }),
      )
    : Promise.resolve(null);
  building.catch(() => {});
  for (const [s, v] of hidden) {
    setStage(s, v);
    if (v === false && s.earth) {
      const was = s.earth;
      s.earth = null;
      undo.push(() => {
        s.earth = was;
      });
    }
  }
  let restoreCfg = () => {};
  if (gk && isObj(g[gk]) && hidden.some(([s]) => g[gk][s.id] != null)) {
    const was = g[gk];
    g[gk] = { ...was };
    for (const [s, v] of hidden) if (was[s.id] != null) g[gk][s.id] = v;
    restoreCfg = () => {
      g[gk] = was;
    };
  }
  const before = globalThis.__skyKit;
  let base;
  try {
    base = await inner(sky, config, ctx);
  } catch (e) {
    undo.reverse().forEach((f) => f());
    restoreCfg();
    finish(null);
    throw e;
  }
  let E = null;
  try {
    E = await building;
  } catch (e) {
    console.error('earth:', e);
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    undo.reverse().forEach((f) => f());
    restoreCfg();
    patchKit();
  };
  const kitInfo = (i) => {
    const n = E.info(i);
    return {
      center: n.center,
      radius: n.radius,
      light: n.light,
      up: n.up,
      ringAxis: null,
      rise: E.shots[i].G.riseAt,
      breakAt: null,
    };
  };
  let mine = null;
  function patchKit() {
    if (!E) return;
    const k = globalThis.__skyKit;
    if (k && k !== mine && !k.__earth) {
      const info = k.info?.bind(k);
      k.info = (i) => (E.has(i) ? kitInfo(i) : (info?.(i) ?? null));
      k.__earth = true;
    } else if (!k) {
      mine = globalThis.__skyKit = {
        __earth: true,
        info: (i) => (E.has(i) ? kitInfo(i) : null),
        has: () => false,
        shots: [],
      };
    }
  }
  if (!E) {
    restore();
    finish(null);
    return base;
  }
  const byRot = new Map(),
    key = (R) => String(Array.from(R).flat());
  base.setRotation?.(null);
  const c0 = norm(base.centerDirection || [0, -1, 0]),
    limb0 = base.planetAngularRadius || 1.05;
  for (const q of E.shots) {
    if (!q) continue;
    const L = q.G.L0,
      min = Math.min(limb0 + 0.6, 3),
      a = Math.acos(clamp(dot(q.G.c, L), -1, 1));
    const c = a >= min ? q.G.c : norm(mad(mul(L, Math.cos(min)), perp(q.G.c, L), Math.sin(min)));
    const ax = len(cross(c0, c)) > 1e-5 ? norm(cross(c0, c)) : perp([0, 0, 1], c0),
      t = Math.acos(clamp(dot(c0, c), -1, 1));
    const rows = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((e) => rot(rot(e, ax, t), c, 0.01 + q.i * 0.0137).map((x) => +x.toFixed(6)));
    q.s.planet = { ...q.s.planet, rotation: rows };
    byRot.set(key(rows), q);
  }
  const outer = (!before && !globalThis.__skyKit) || globalThis.__skyKit === before;
  if (outer) setTimeout(restore, 0);
  else restore();
  const prevE = globalThis.__earth;
  const bridge = {
    shots: E.shots,
    has: E.has,
    info: E.info,
    render: E.render,
    capture: (i, view) => E.captureOct(i, view),
    captureFor(sun, view) {
      if (cur) return E.captureOct(cur.i, view);
      if (prevE?.captureFor) return prevE.captureFor(sun, view);
      return false;
    },
    dispose() {},
  };
  globalThis.__earth = bridge;
  finish(E);
  let cur = null;
  const at = (f) => f.shotIndex ?? film.shotIndexAt(f.t);
  const lit = () => (cur && cur.cube ? cur : null);
  const over = {
    render: (f) => {
      restore();
      return E.render(f) || base.render(f);
    },
    settle: async (f) => {
      if (f?.t != null && E.has(at(f))) return;
      return base.settle?.(f);
    },
    glare: (i) => (E.has(i) ? E.glare(i) : base.glare ? base.glare(i) : 1),
    setRotation: (R) => {
      restore();
      cur = R ? byRot.get(key(R)) || null : null;
      return base.setRotation?.(R);
    },
    sunLight: (d, off) =>
      cur
        ? { transmittance: [1, 1, 1], visibility: 1, irradiance: [1, 1, 1], color: [1, 1, 1], direction: Array.from(d) }
        : base.sunLight(d, off),
    dispose() {
      E.dispose();
      if (globalThis.__earth === bridge) globalThis.__earth = prevE || null;
      if (globalThis.__skyKit === mine && mine) globalThis.__skyKit = null;
      if (H.impl === E) finish(null);
      base.dispose?.();
    },
  };
  if (base.updateEnvironment) over.updateEnvironment = (d, off) => (lit() ? cur.cube : base.updateEnvironment(d, off));
  if (base.irradianceSH) over.irradianceSH = (d, off) => (lit() ? cur.sh : base.irradianceSH(d, off));
  if (base.irradiance) over.irradiance = (n, d, off) => (lit() ? E.irradiance(cur.i, n) : base.irradiance(n, d, off));
  if (base.limbDistance) over.limbDistance = (d) => (cur ? E.limbDistance(cur.i, d) : base.limbDistance(d));
  const desc = Object.getOwnPropertyDescriptors(over);
  desc.centerDirection = {
    get: () => (cur ? [...cur.G.c] : base.centerDirection),
    enumerable: true,
    configurable: true,
  };
  return Object.defineProperties(Object.defineProperties({}, Object.getOwnPropertyDescriptors(base)), desc);
}
