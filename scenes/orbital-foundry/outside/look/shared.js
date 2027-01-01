import { mul, lum } from './util.js';
const steelKey = (id) => globalThis.__forgeFxReg?.has?.(id + '#steel');
const within = (p, ms) => Promise.race([Promise.resolve(p), new Promise((r) => setTimeout(() => r(undefined), ms))]);
/*                                                            */
export const steelWanted = (id) => !!(globalThis.__star?.steel && steelKey(id));
/**
 * Offers our sky to whoever shades reflections, as `globalThis.__filmSky` (and `__star.sky`).
 * `earthFor(i)` resolves to the Earth of shot i, or null where our sky is not drawn.
 * Equirect layout: u = atan2(z, x) from -pi to pi, v = 0 at +Y. Linear engine units, no sun disc.
 */
export function offerSky(film, earthFor, gainOf, recOf = () => null) {
  const star = (globalThis.__star ||= {});
  const got = new Map(),
    made = new Map(),
    /*mb:sky*/ cache = new Map(),
    claims = new Map(),
    views = new Map();
  (globalThis.__mbQ ||= []).push([
    'sky',
    () => {
      for (const [k, p] of cache) {
        if (+k.split(':')[1] < 256) continue;
        cache.delete(k);
        Promise.resolve(p).then(
          (r) => {
            if (r?.data) {
              globalThis.__mbNote?.('sky', r.data.byteLength);
              globalThis.__mf?.(r.data);
            }
          },
          () => {},
        );
      }
      return 0;
    },
  ]);
  const load = (i) => {
    if (!got.has(i))
      got.set(
        i,
        Promise.resolve()
          .then(() => earthFor(i))
          .then((e) => {
            if (e?.shots[i]) made.set(i, e);
            return e;
          })
          .catch(() => null),
      );
    return got.get(i);
  };
  const env = async (i, o = {}, kind) => {
    const e = await load(i);
    if (!e?.shots[i]) return null;
    const w = Math.max(64, Math.min(2048, (o.width || 1024) & ~1)),
      k = kind || o.kind || 'staged',
      key = i + ':' + w + ':' + k;
    if (!cache.has(key) && w >= 256) globalThis.__mb && globalThis.__mb.done && globalThis.__mb.again++;
    if (!cache.has(key))
      cache.set(
        key,
        e.equirect(i, w, { kind: k }).then((r) => {
          const g = (k === 'staged' ? gainOf(i) : 1) ?? 1;
          if (r && g !== 1) for (let n = 0; n < r.data.length; n++) r.data[n] *= g;
          return r;
        }),
      );
    return cache.get(key);
  };
  const apply = (i) => {
    const V = views.get(i),
      c = claims.get(i) || claims.get('all');
    if (!V?.light || !c) return;
    V.steelShared = true;
    V.claim = c;
    if (c.table) return V.light.leave(c.table, 0);
    let t = null;
    try {
      t = claimParts(V.c, i, c);
    } catch (e) {
      console.warn('outside look: claim', e);
    }
    if (t) V.light.leave(t, 0);
    else V.light.leave(null, c.what === 'skin' ? 2 : 1);
  };
  const sky = {
    outsideLook: true,
    kind: 'earth',
    film,
    ready: within(Promise.all(film.shots.map((s, i) => (steelWanted(s.id) ? load(i) : null))), 20000),
    load,
    has: (i) => made.has(i),
    info(i) {
      const q = made.get(i)?.shots[i];
      if (!q) return null;
      const up = q.G.by,
        r = recOf(i);
      return {
        center: mul(up, -1),
        up: up.slice(),
        radius: 90 - (q.G.dip * 180) / Math.PI,
        light: q.G.L.slice(),
        sun: q.G.L0.slice(),
        kind: 'earth',
        alt: r?.alt || null,
        gain: q.gain,
        altitude: q.K?.altitude ?? 400,
        ...(r?.skyInfo || {}),
      };
    },
    /*                                                                                                                   */
    env: (i, o = {}) => env(i, o),
    /*                                                                 */
    async gpu(i) {
      const q = (await load(i))?.shots[i];
      if (!q) return null;
      return {
        env: q.envV,
        irr: q.irrV,
        mips: q.mips,
        size: q.K.envSize,
        gain: q.gain / (q.K.envGain || 1),
        staged: q.mir || null,
      };
    },
    /*                                                                     */
    async fill(i) {
      const r = await env(i, { width: 64 }, 'true');
      if (!r) return null;
      const up = made.get(i).shots[i].G.by,
        D = [0, 0, 0],
        U = [0, 0, 0];
      let nd = 0,
        nu = 0;
      for (let y = 0; y < r.height; y++)
        for (let x = 0; x < r.width; x++) {
          const a = (((x + 0.5) / r.width) * 2 - 1) * Math.PI,
            b = ((y + 0.5) / r.height) * Math.PI,
            sb = Math.sin(b);
          const c = Math.cos(a) * sb * up[0] + Math.cos(b) * up[1] + Math.sin(a) * sb * up[2],
            w = sb * Math.abs(c),
            o = (y * r.width + x) * 3,
            T = c < 0 ? D : U;
          for (let k = 0; k < 3; k++) T[k] += r.data[o + k] * w;
          if (c < 0) nd += w;
          else nu += w;
        }
      return { down: D.map((v) => v / (nd || 1)), up: U.map((v) => v / (nu || 1)) };
    },
    /*
     */
    claim(i = 'all', o = {}) {
      claims.set(i, claimOf(o) || { what: 'steel' });
      for (const k of views.keys()) apply(k);
    },
    claimed: (i) => claims.get(i) || claims.get('all') || null,
    /*                                                                                         */
    shadow: (i) => views.get(i)?.shadowView || views.get(i)?.T?.views.shadow || null,
    attach(i, V, c) {
      views.set(i, V);
      if (c && !claims.has(i)) claims.set(i, c);
      apply(i);
    },
  };
  globalThis.__filmSky = sky;
  if (!star.sky || star.sky.outsideLook) star.sky = sky;
  return sky;
}
export function dropSky(sky) {
  if (sky && globalThis.__star?.sky === sky) delete globalThis.__star.sky;
  if (sky && globalThis.__filmSky === sky) delete globalThis.__filmSky;
}
let mods = null;
const load = () =>
  (mods ||= Promise.all([import('../../layers/steel/frame.js'), import('../../layers/steel/config.js')]).catch(
    () => null,
  ));
/*                                                                                                                      */
export async function steelParts(ctx, i, id) {
  const S = globalThis.__star?.steel;
  if (!S || !steelKey(id)) return null;
  await within(S.ready, 30000);
  const mine = S.shots?.().find((s) => s.i === i);
  if (!mine) return null;
  try {
    const M = await load();
    if (!M || !ctx.scene) return { all: true };
    const [F, C] = M,
      shot = ctx.film.shots[i];
    const o = C.steelFor?.(ctx.config, id, null, shot) || {};
    const list = ctx.scene.instances,
      rows = [];
    let n = 0;
    for (const I of list) {
      if ((I.shots && !I.shots.includes(id)) || I.spec?.character || I.model?.meta?.character) continue;
      const as = I.assets?.[I.lodFor?.[i] ?? 0] || Object.values(I.assets || {})[0];
      if (!as) continue;
      const A = F.analyse(as.m, I.spec?.fxSurface, o.auto);
      if (!A) continue;
      const ids = as.a.parts.map((p) => p.globalId);
      if (!ids.length) continue;
      const first = Math.min(...ids),
        cnt = Math.max(...ids) - first + 1,
        byId = new Map(as.a.parts.map((p) => [p.id, p]));
      const on = [];
      for (const g of A.parts) {
        const p = byId.get(g.p.id ?? g.index);
        if (p) on.push(p.globalId - first);
      }
      rows.push({ k: I.index, first, cnt, on });
      n += cnt;
    }
    if (!rows.length) return { all: true };
    const N = list.reduce((a, I) => Math.max(a, I.index + 1), 0),
      T = new Uint32Array(1 + N * 3 + n);
    T[0] = N;
    let at = 1 + N * 3;
    for (const r of rows) {
      T.set([r.first, r.cnt, at], 1 + r.k * 3);
      for (const j of r.on) T[at + j] = 1;
      at += r.cnt;
    }
    return { table: T };
  } catch (e) {
    console.warn('outside look: shared steel parts', e);
    return { all: true };
  }
}
export const sunLevel = (ctx, i) => {
  const e = ctx.shots?.[i]?.irradiance;
  return e ? lum(Array.from(e)) : 0;
};
const STEEL = ['hullSteel', 'flapSteel', 'coverSteel'],
  TILES = ['hullTile', 'flapTile', 'coverTile'];
/*                                                                                                                        */
export function claimOf(w) {
  if (!w || w === 'look' || w === 'none') return null;
  if (w === true || w === 'own' || w === 'steel') return { what: 'steel' };
  if (w === 'skin' || w === 'all') return { what: 'skin' };
  if (Array.isArray(w)) return { what: 'steel', regions: w };
  if (typeof w === 'function') return { what: 'steel', test: w };
  if (typeof w === 'object') return { what: 'steel', ...w, ...(w.what === 'own' ? { what: 'steel' } : {}) };
  return null;
}
const regionOf = (p) =>
  p.shipSkin || (p.skin === 'steel' ? 'hullSteel' : p.skin === 'tiles' || p.skin === 'tile' ? 'hullTile' : null);
/*                                                                                                                            */
export function claimParts(ctx, i, c) {
  const list = ctx?.scene?.instances;
  if (!list) return null;
  const id = ctx.film?.shots?.[i]?.id;
  const want = new Set(c.regions || (c.what === 'skin' ? [...STEEL, ...TILES] : STEEL));
  const hit = c.test || ((p) => p.filmClaim === true || (p.filmClaim !== false && want.has(regionOf(p))));
  const rows = [];
  let n = 0;
  for (const I of list) {
    if ((I.shots && !I.shots.includes(id)) || I.spec?.character || I.model?.meta?.character) continue;
    const as = I.assets?.[I.lodFor?.[i] ?? 0] || Object.values(I.assets || {})[0];
    if (!as?.m?.parts || !as.a?.parts?.length) continue;
    const ids = as.a.parts.map((p) => p.globalId),
      first = Math.min(...ids),
      cnt = Math.max(...ids) - first + 1;
    const byId = new Map(as.a.parts.map((p) => [p.id, p])),
      on = [];
    as.m.parts.forEach((p, k) => {
      if (hit(p, I)) {
        const q = byId.get(p.id ?? k);
        if (q) on.push(q.globalId - first);
      }
    });
    if (on.length) {
      rows.push({ k: I.index, first, cnt, on });
      n += cnt;
    }
  }
  if (!rows.length) return null;
  const N = list.reduce((a, I) => Math.max(a, I.index + 1), 0),
    T = new Uint32Array(1 + N * 3 + n);
  T[0] = N;
  let at = 1 + N * 3;
  for (const r of rows) {
    T.set([r.first, r.cnt, at], 1 + r.k * 3);
    for (const j of r.on) T[at + j] = 1;
    at += r.cnt;
  }
  return T;
}
