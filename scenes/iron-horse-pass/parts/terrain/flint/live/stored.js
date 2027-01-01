//
import { unpackSet } from '../kit.js';
import { gunzip } from './pool.js';
import { keepInside, measure } from '../edge.js';
import { passFans } from '../talus/flint-cliff-fans.js';
export const FILE = 'terrain-flint-early.bin';
const url = (p) => new URL('../' + p, import.meta.url).href;
const fetchBytes = async (u) => {
  try {
    const r = await fetch(u);
    return r.ok ? await r.arrayBuffer() : null;
  } catch (e) {
    return null;
  }
};
//
const get = async (u) => {
  const b = await fetchBytes(u);
  return b &&
    b.byteLength < 4096 &&
    u.endsWith('/shots.js') &&
    new TextDecoder().decode(b).startsWith("import * as __o from './__vis_shots.js'")
    ? (await fetchBytes(u.slice(0, -8) + '__vis_shots.js')) || b
    : b;
};
export function hasher() {
  let a = 0x811c9dc5 | 0,
    b = 0x9747b28c | 0;
  const mix = (v) => {
    a = Math.imul(a ^ v, 16777619);
    b = Math.imul((b + v) | 0, 0x5bd1e995);
    b ^= b >>> 15;
  };
  const H = {
    arr(A, st = 1) {
      if (!A) {
        mix(-1);
        return H;
      }
      const W = A.byteLength >> 2,
        U =
          A.byteOffset & 3
            ? new Uint32Array(new Uint8Array(A.buffer, A.byteOffset, W * 4).slice().buffer)
            : new Uint32Array(A.buffer, A.byteOffset, W);
      mix(A.byteLength);
      for (let i = 0; i < W; i += st) mix(U[i]);
      for (let i = W * 4; i < A.byteLength; i++) mix(new Uint8Array(A.buffer, A.byteOffset + i, 1)[0]);
      return H;
    },
    val(v) {
      const s = JSON.stringify(v, (k, x) => (typeof x === 'number' ? Math.round(x * 1e4) : x)) || '';
      for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
      return H;
    },
    done: () => (a >>> 0).toString(16) + (b >>> 0).toString(16),
  };
  return H;
}
export function groundKey(grids) {
  const H = hasher();
  grids.forEach((g, i) => {
    H.val([g.n, g.half]);
    for (const k of ['heights', 'water', 'maskA', 'maskB', 'maskC']) H.arr(g[k], i ? 61 : 1);
  });
  return H.done();
}
export async function sceneKey(env, owners) {
  owners = owners.filter((o) => o !== 'shelfrock');
  const H = hasher().val([owners, env.sun]),
    L = env.layout || {};
  try {
    H.val([L.TRESTLE, L.SPANS]);
    if (L.trackProject)
      for (let x = -240; x <= 0; x += 20) for (let z = -20; z <= 160; z += 30) H.val(L.trackProject(x, z));
  } catch (e) {}
  try {
    const S = await import('../../../../vista/stage.js');
    for (const s of S.FILM_SHOTS) {
      H.val([s.t0, s.t1, s.fov, s.keys]);
      for (let q = 0; q < 8; q++) {
        const c = S.filmCamera(s.t0 + ((s.t1 - s.t0) * (q + 0.5)) / 8, {});
        H.val([c.position, c.target, c.fovY]);
      }
    }
  } catch (e) {}
  return H.done();
}
export async function codeKey(files) {
  const H = hasher();
  for (const b of await Promise.all(files.map((f) => get(url(f))))) H.arr(b && new Uint8Array(b));
  return H.done();
}
export function nearKey(sets, cams, so) {
  const H = hasher().val([cams, so]);
  for (const s of sets)
    if (s.role === 'close')
      for (const P of s.pieces)
        H.arr(P.pos)
          .arr(P.idx)
          .val(P.shots || 0);
  return H.done();
}
let pre = null;
export function fetchStored() {
  return (pre ||= get(new URL('../../../../assets/' + FILE, import.meta.url))
    .then(async (b) => {
      if (!b) return null;
      const A = unpackSet(await gunzip(b));
      A.codeNow = Promise.resolve(A.code);
      return A;
    })
    .catch(() => null));
}
export async function stored(env, owners) {
  const A = await fetchStored();
  pre = null;
  if (!A) return null;
  const why = A.v !== 1 ? 'format' : A.params.some(([k, d, v]) => env.param(k, d) !== v) ? 'parameters' : '';
  if (why) {
    console.log(
      `flint: stored footprint was made for other ${why}; generating first (the stored footprint needs another bake)`,
    );
    return null;
  }
  return A;
}
export const forestMod = () =>
  import('../../../forest/index.js').then(
    (m) => m.default,
    () => null,
  );
export async function plant(owner, spots) {
  if (!spots?.length) return true;
  try {
    let T = await import(url(owner + '/trees.js')).catch(() => null);
    const m = await forestMod();
    if (!T?.plantInForest) T = await import(url(owner + '/index.js'));
    if (T.forestHook) await T.plantInForest(await T.forestHook(), spots);
    else if (T.plantInForest.length > 1) await T.plantInForest(m, spots);
    else await T.plantInForest(spots);
    return m?.[owner + 'Spots'] === spots;
  } catch (e) {
    return false;
  }
}
export function guard(s, owner, heightAt, report, on = true) {
  if (owner === 'talus' && s && !s.passed)
    return passFans({ ...s, passed: 1 }, (q) => guard(q, owner, heightAt, report, on));
  if (owner === 'shelfrock' || owner.startsWith('p4')) return s;
  if (!s) return s;
  const r = report[owner] || measure(s, owner);
  if (!report[owner] && (r.out || r.cellsOut))
    console.log(
      `flint: ${owner} crosses the edge with ${r.pct}% of its vertices, up to ${r.far} m at ${r.at}, ${r.cellsOut} cover cells ${JSON.stringify(r.pieces)}${on ? '; kept inside' : ''}`,
    );
  report[owner] = r;
  return on && (r.out || r.cellsOut) ? keepInside(s, heightAt) : s;
}
export function generate(A, env, names) {
  const out = {},
    res = {},
    fail = {};
  for (const n of names)
    out[n] = new Promise((a, b) => {
      res[n] = a;
      fail[n] = b;
    });
  const end = (e) => {
    clearTimeout(to);
    w?.terminate();
    for (const n of names) fail[n](e);
  };
  let w, to;
  try {
    w = new Worker(new URL('./gen.js', import.meta.url), { type: 'module' });
    to = setTimeout(() => end(new Error('timeout')), 40000);
    let left = names.length;
    w.onmessage = ({ data: d }) => {
      if (d.log) return console[d.lv](...d.log);
      if (d.err) return end(new Error(d.err));
      try {
        Object.assign(env.ctx, d.ctx);
      } catch (e) {}
      if (A.seen) A.seen[d.owner] = d.trees;
      if (A.grown) A.grown[d.owner] = d.trees;
      res[d.owner](d.set);
      if (--left === 0) {
        clearTimeout(to);
        w.terminate();
      }
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      end(new Error(e.message || 'worker failed'));
    };
    w.onmessageerror = () => end(new Error('worker message unreadable'));
    const grids = env.land.baseGrids.map((g) => {
      const o = {};
      for (const k in g) {
        const v = g[k];
        if (ArrayBuffer.isView(v) ? k !== 'baseH' && k !== 'albedo' : typeof v !== 'object' && typeof v !== 'function')
          o[k] = v;
      }
      return o;
    });
    w.postMessage({
      names,
      grids,
      sun: env.sun,
      hasClose: env.hasClose,
      headroom: env.headroom,
      params: A.params,
      seed: env.ctx?.seed,
      quality: env.ctx?.quality,
    });
  } catch (e) {
    end(e);
  }
  return out;
}
export function frozen(ctx) {
  const had = new Set(Reflect.ownKeys(ctx)),
    mine = {};
  return new Proxy(ctx, {
    get: (o, k) => (Object.hasOwn(mine, k) ? mine[k] : had.has(k) || typeof k !== 'string' ? o[k] : undefined),
    has: (o, k) => Object.hasOwn(mine, k) || had.has(k),
    set: (o, k, v) => {
      mine[k] = v;
      try {
        o[k] = v;
      } catch (e) {}
      return true;
    },
  });
}
