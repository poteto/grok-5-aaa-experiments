import { GENS } from './gens.js';
import { view, toBuffer, carryLight, bake, balance } from './lib.js';
import { prepare } from './levels.js';
import { deepen } from './post.js';

let ready = null,
  env0 = null;

const own = (o, name) =>
  o && o[name] && typeof o[name] === 'object' && !Array.isArray(o[name]) ? { ...o, ...o[name] } : o;
const envs = new Map();
export async function setup(env) {
  if (ready) return ready;
  env0 = env;
  for (const g of GENS) {
    const o = own(env.opts, g.name);
    envs.set(g, o === env.opts ? env : { ...env, opts: o });
  }
  ready = (async () => {
    for (const g of GENS) await g.mod.init?.(envs.get(g));
    return GENS;
  })();
  return ready;
}

function finish(col, r, env, gen) {
  r.v = toBuffer(r.v);
  if (!(r.i instanceof Uint32Array)) r.i = Uint32Array.from(r.i);
  const nv = r.v.byteLength >> 5;
  if (r.carry && col.v) carryLight(col, r, typeof r.carry === 'object' ? r.carry : {});
  if (r.x && r.x.length !== nv * 4) throw new Error(`x has ${r.x.length} bytes for ${nv} vertices`);
  if (r.anchor && r.anchor.length !== nv * 3)
    throw new Error(`anchor has ${r.anchor.length} floats for ${nv} vertices`);
  if (!r.x) bake(r, env.sun, { ...(r.bake || {}), ...(env.bake || {}) });
  if (r.hold !== false) balance(r, env.sun);
  const D = env.deepen,
    obj = D && typeof D === 'object',
    k = D === false || D === null ? 0 : typeof D === 'number' ? D : obj ? (D.k ?? D.strength ?? 1) : 1;
  const post =
    deepen && (obj ? k > 0 || D.by || D.form : k > 0)
      ? (m) => {
          const q = deepen(m, env.sun, obj ? { ...D, k } : k, {
            ...(obj ? D : {}),
            k,
            col,
            gen,
            levels: false,
            src: r,
          });
          if (q && q !== m && q.x) m.x = q.x;
        }
      : null;
  if (post) post(r);
  delete r.levels;
  delete r.dense;
  return r;
}

export async function buildOne(col) {
  const shared = col.opts;
  for (const g of GENS) {
    const fn = col.ground ? g.mod.ground : g.mod.build;
    if (
      !fn ||
      (!col.ground && ((g.only && !g.only.includes(col.form)) || (g.mod.takes && !g.mod.takes.includes(col.form))))
    )
      continue;
    const t0 = performance.now(),
      env = envs.get(g) || env0;
    col.opts = own(shared, g.name);
    try {
      const r = await fn(col, env);
      if (!r || !r.i || !r.i.length) continue;
      const t1 = performance.now();
      finish(col, r, env, g.name);
      r.gen = g.name;
      r.ms = t1 - t0;
      r.fin = performance.now() - t1;
      r.id = col.id;
      return r;
    } catch (e) {
      return { id: col.id, gen: g.name, error: String(e.stack || e) };
    }
  }
  return null;
}

export async function buildPacked(col, o) {
  const r =
    o.clod?.source === 'stock'
      ? { id: col.id, gen: 'stock', ms: 0, fin: 0, v: col.v, i: col.i, stock: true }
      : await buildOne(col);
  if (!r || r.error) return r;
  const t0 = performance.now();
  try {
    const p = prepare(col, r, o);
    if (p.broken) return { id: col.id, gen: r.gen, broken: p.broken };
    return {
      id: r.id,
      gen: r.gen,
      ms: r.ms,
      fin: r.fin,
      red: performance.now() - t0,
      tris: r.i.length / 3,
      add: !!r.add,
      ...p,
    };
  } catch (e) {
    return { id: col.id, gen: r.gen, error: 'levels: ' + String(e.stack || e) };
  }
}

export function transfers(r, list = []) {
  const add = (a) => {
    if (!a) return;
    const b = a instanceof ArrayBuffer ? a : a.buffer;
    if (b && !list.includes(b)) list.push(b);
  };
  if (r && r.P) {
    const S = new Set();
    const a = (v) => {
      if (v) S.add(v instanceof ArrayBuffer ? v : v.buffer);
    };
    for (const k in r.H) if (ArrayBuffer.isView(r.H[k])) a(r.H[k]);
    a(r.P.groupPage);
    a(r.P.cpage);
    a(r.P.coff);
    if (r.cast) {
      a(r.cast.pos);
      a(r.cast.idx);
    }
    if (r.dis) {
      a(r.dis.at);
      a(r.dis.cdf);
      a(r.dis.bad);
    }
    for (const p of r.P.pages) {
      a(p.v);
      a(p.x);
      a(p.m);
      a(p.i);
      a(p.src);
      a(p.gv);
      a(p.cl);
    }
    for (const b of S) list.push(b);
    return list;
  }
  if (r && r.units) {
    for (const u of [...r.units, r.base])
      if (u) {
        add(u.v);
        add(u.x);
        add(u.i);
        if (u.tree) {
          add(u.tree.data);
          add(u.tree.level);
        }
      }
    return list;
  }
  if (r && r.v) {
    add(r.v);
    add(r.i);
    add(r.x);
    add(r.anchor);
    for (const L of r.levels || []) {
      add(L.v);
      add(L.i);
      add(L.x);
      add(L.anchor);
    }
  }
  return list;
}
