import { SIDE } from '../carry.js';

const recipes = new WeakMap();
export const ownAir = new WeakSet();

export function keepRecipe(s, pieces, rebuild, now) {
  if (pieces) {
    recipes.set(s, { pieces });
    return;
  }
  const R = recipes.get(s);
  if (!R || R.rebuild) return;
  R.rebuild = rebuild;
  R.now = new Map();
  for (const c of R.pieces) if (c.part && now?.has(c.part)) R.now.set(c.part, now.get(c.part));
}

const isArr = (a) => ArrayBuffer.isView(a) || (Array.isArray(a) && a.length > 16);
const plainVal = (v) =>
  v == null ||
  (typeof v !== 'object' && typeof v !== 'function') ||
  (Array.isArray(v) && v.length <= 16 && v.every((x) => typeof x !== 'object'));

function windFollows(s, R) {
  const W = s.geometry.wind;
  if (!W) return false;
  let o = 0;
  for (const c of s.pieces) {
    const A = c.part && (R.now.get(c.part) || c.part).geometry?.wind;
    if (!A || A.length < (c.map ? 0 : c.count * 4)) return false;
    for (let i = 0; i < c.count; i++) {
      const v = (c.map ? c.map[i] : i) * 4,
        w = (o + i) * 4;
      if (W[w] !== A[v] || W[w + 1] !== A[v + 1] || W[w + 2] !== A[v + 2] || W[w + 3] !== A[v + 3]) return false;
    }
    o += c.count;
  }
  return o * 4 === W.length;
}

function slimSrc(s) {
  const R = recipes.get(s);
  if (!R?.rebuild || !s.geometry) return s;
  const info = { id: s.id, plant: s.plant },
    W = windFollows(s, R) ? null : s.geometry.wind;
  return lazySrc(R, info, W, s.mat, s.ids);
}

function lazySrc(R, info, W, mat, ids) {
  const out = { id: info.id, plant: info.plant, mat };
  let full = null;
  const get = () => (full ||= Object.assign(R.rebuild(R.pieces, info, R.now, W), { ids }));
  for (const k of ['geometry', 'parts', 'pieces'])
    Object.defineProperty(out, k, { enumerable: true, configurable: true, get: () => get()[k] });
  out.ids = ids;
  return out;
}
function slimOpt(opt) {
  if (!opt) return opt;
  const o = {};
  for (const k in opt) {
    const v = opt[k];
    if (isArr(v) || k === 'levels' || k === 'poses') continue;
    o[k] = v;
  }
  return o;
}
const slimRec = (r) => ({ ...r, opt: slimOpt(r.opt), side: null, released: true });
function slimAir(a) {
  const o = {};
  for (const k in a) if (plainVal(a[k])) o[k] = a[k];
  return o;
}

export function release(E, r) {
  if (+(E?.options?.tune?.j8keep ?? 0)) return 0;
  const memo = new Map(),
    once = (x, f) => {
      let y = memo.get(x);
      if (!y) memo.set(x, (y = f(x)));
      return y;
    };
  let n = 0;
  for (const o of r?.objects || []) {
    if (!o || !(o.j8src || o.j8dlod || o.j8new) || Object.isFrozen(o)) continue;
    if (o.j8src && typeof o.j8src === 'object') {
      o.j8src = once(o.j8src, slimSrc);
      n++;
    }
    if (o.j8dlod && !o.j8dlod.released) {
      const was = o.j8dlod,
        g = o.geometry;
      o.j8dlod = once(was, slimRec);
      n++;
      if (g && was.side && !Object.isFrozen(g))
        for (const k in SIDE) if (k !== 'sun' && g[k] && g[k] === was.side[k]) delete g[k];
    }
    if (o.j8new && o.air && ownAir.has(o.air)) o.air = once(o.air, slimAir);
  }
  if (E.j8dlod instanceof Map) for (const [k, v] of E.j8dlod) if (v && !v.released) E.j8dlod.set(k, once(v, slimRec));
  if (Array.isArray(E.dlodJobs) && E.dlodJobs.some((j) => j?.j8)) E.dlodJobs = E.dlodJobs.filter((j) => !j?.j8);
  E.j8scene?.release?.();
  return n;
}
