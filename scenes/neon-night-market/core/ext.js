import { tracks } from '../parts/index.js';

export const TRACKS = ['kitchen', 'light'];
const SHORT = ['passes', 'pass', 'fireLights', 'accum'];
const list = (x) => (x === undefined || x === null || x === false ? [] : Array.isArray(x) ? x.filter(Boolean) : [x]);

export function trackModules(S) {
  const on = tracks(S),
    out = [];
  for (const n of TRACKS) {
    const m = tracks({ opts: { tracks: n } })[0];
    if (m && on.includes(m)) out.push([n, m]);
  }
  for (const m of on) if (!out.some((q) => q[1] === m)) out.push(['track' + out.length, m]);
  return out;
}

function enabled(S, name, dflt) {
  const o = S.opts || {},
    w = o.ext;
  const tr = o.tracks ?? globalThis.process?.env?.TRACKS;
  if (w !== undefined && w !== null) {
    if (w === false || w === 0 || w === 'none' || w === '0') return false;
    if (w === true || w === 1 || w === 'all') return true;
    if (typeof w === 'string' || Array.isArray(w)) return (Array.isArray(w) ? w : w.split(',')).includes(name);
    if (typeof w === 'object' && w[name] !== undefined) return !!w[name];
  }
  if (tr !== undefined && tr !== null && TRACKS.includes(name) && !String(tr).split(',').includes(name)) return false;
  return dflt;
}
const entries = (x, dflt) =>
  !x
    ? []
    : Array.isArray(x)
      ? x.map((e, i) => [(e && e.name) || dflt + i, e])
      : SHORT.some((k) => k in x) || 'setup' in x
        ? [[x.name || dflt, x]]
        : Object.entries(x);

export async function collectExt(S, opts = {}) {
  const found = new Map();
  const put = (name, e) => {
    if (e) found.set(name, { name, e });
  };
  for (const [n, m] of trackModules(S)) {
    const sh = {};
    for (const k of SHORT) if (m[k] !== undefined) sh[k] = m[k];
    const has = Object.keys(sh).length > 0;
    if (m.ext)
      put(
        n,
        typeof m.ext === 'function'
          ? async (c) => {
              const r = await m.ext(c);
              return r || has ? { ...sh, ...(r || {}) } : null;
            }
          : { ...sh, ...m.ext },
      );
    else if (has) put(n, sh);
  }
  for (const [n, e] of entries(S.sceneExt, 'scene')) put(n, e);
  const loose = {};
  if (S.passes && S.passes.length) loose.passes = S.passes;
  if (S.fireLights) loose.fireLights = S.fireLights;
  if (S.accum) loose.accum = S.accum;
  if (Object.keys(loose).length) put('scene:loose', loose);
  if (opts.accum) put('opts', { accum: opts.accum, order: 1e9 });
  if (!found.size) return null;
  const rank = (q) => q.e.order ?? (TRACKS.includes(q.name) ? TRACKS.indexOf(q.name) : 100);
  const cand = [...found.values()].filter(
    (q) => enabled(S, q.name, q.e.on !== false && q.e.on !== 0) || q.name === 'opts',
  );
  if (!cand.length) return null;
  cand.sort((p, q) => rank(p) - rank(q));
  const out = [];
  for (const q of cand) {
    const ctx = { S, opts, name: q.name };
    if (typeof q.e.on === 'function' && !(await q.e.on(ctx))) continue;
    let e = typeof q.e === 'function' ? await q.e(ctx) : q.e;
    if (!e || e === true || e.on === false || e.on === 0) continue;
    if (typeof q.e === 'function' && typeof e.on === 'function' && !(await e.on(ctx))) continue;
    e = { ...e };
    if (e.setup) {
      const r = await e.setup(ctx);
      if (r === false || r === null) continue;
      if (r && typeof r === 'object') Object.assign(e, r);
    }
    out.push({ ...e, name: q.name, ctx });
  }
  if (!out.length) return null;
  return makeSet(S, opts, out);
}

function makeSet(S, opts, L) {
  const X = { S, opts, list: L, names: L.map((e) => e.name), passes: [], sample: 0, samples: 1 };
  for (const e of L) for (const p of [...list(e.passes), ...list(e.pass)]) X.passes.push({ src: p, ext: e });
  const last = (k) => {
    let r = null;
    for (const e of L) if (e[k]) r = e;
    return r;
  };
  X.accum = last('accum')?.accum || null;
  const fe = last('fireLights');
  X.fire = fe ? (t) => fe.fireLights(t) || [] : null;
  X.fireExt = fe;
  return X;
}

export function chainRenderers(TR, rend, stock) {
  const L = TR.map((k) => k.renderer).filter(Boolean);
  if (L.length < 2) return stock;
  return L.slice(0, -1).reduce((inner, r) => (canvas, S, opts) => r(canvas, S, opts, inner), stock);
}
