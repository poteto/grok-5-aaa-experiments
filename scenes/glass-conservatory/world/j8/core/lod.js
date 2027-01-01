import * as C from '../carry.js';
import { subsetMap } from './air.js';

const held = new WeakMap();

export function peek(K) {
  const seen = K.j8seen;
  if (!seen) return K;
  const note = (src) => {
    for (const p of [].concat(src?.parts || src || [])) {
      const g = p?.geometry || p;
      if (g?.position && typeof g.position === 'object' && C.hasSide(g)) seen.set(g.position, g);
    }
    return src;
  };
  return {
    ...K,
    add: (src, o) => K.add(note(src), o),
    replace: (x, src, o) =>
      K.replace(x, typeof src === 'function' ? async (a, b) => note(await src(a, b)) : note(src), o),
  };
}

export function begin(e, p, o, seen, more) {
  const d = C.tracked(p.dlod) ? p.dlod : null,
    g0 = seen?.get(p.geometry.position) || p.geometry;
  const g = d?.side && d.nv === g0.position.length / 3 ? { ...g0, ...d.side } : g0;
  return {
    d,
    full: p.geometry,
    r: C.record('run', e, d ? C.fromTracked(d) : C.merge(e.dlod, p.dlod, o.dlod), g, more),
  };
}

export const keepsInstances = (h) => {
  const o = h.r.opt;
  return !!o && (o.kind === 'kit' || !!o.levels || o.minPx != null || o.stagger != null);
};

export function bake(h, n) {
  if (n > 1 && (h.r.side || h.r.opt?.poses || ArrayBuffer.isView(h.r.opt?.shadow))) h.r = C.joined(Array(n).fill(h.r));
  else h.r = { ...h.r, nv: h.r.nv * n };
}
export function place(h, M, level) {
  h.r = C.placed(h.r, M, level, h.full);
  h.full = null;
}
export function hold(q, h) {
  held.set(q, h);
  delete q.dlod;
}
export const of = (q) => held.get(q);
export function trim(q, g0) {
  const h = held.get(q);
  if (h) h.r = C.trimmed(h.r, g0, q.geometry);
}

export function refit(done, before) {
  const count = new Map();
  const pairs = done.map((q) => {
    const was = held.has(q)
      ? q
      : before.find((b) => b.name === q.name) ||
        before.find((b) => q.name?.startsWith(b.name + '-')) ||
        (before.length === 1 ? before[0] : null);
    if (was) count.set(was, (count.get(was) || 0) + 1);
    return [q, was];
  });
  const from = new Map(before.map((b) => [b, held.get(b)]));
  for (const [q, was] of pairs) {
    const h = was && from.get(was);
    if (!h) continue;
    let r = h.r;
    const g0 = h.g,
      g1 = q.geometry;
    if (g0 && g0 !== g1) {
      const n1 = g1.position.length / 3;
      if (n1 !== r.nv) {
        const map = r.side || r.opt?.poses || ArrayBuffer.isView(r.opt?.shadow) ? subsetMap(g0, g1) : null;
        r = map ? C.subset(r, map) : { ...r, nv: n1, side: null, opt: r.opt && { ...r.opt } };
        if (!map && r.opt) for (const k of ['pieces', 'pin', 'poses']) delete r.opt[k];
      }
      if (count.get(was) > 1 && r.opt?.levels) {
        r = { ...r, opt: { ...r.opt } };
        delete r.opt.levels;
      }
    }
    held.set(q, { d: h.d, r, g: g1 });
  }
  return done;
}

export function settle(q) {
  const h = held.get(q);
  if (!h) return;
  held.delete(q);
  q.j8dlod = h.r;
  q.geometry = C.dress(q.geometry, h.r);
  if (h.d) q.dlod = C.toTracked(h.d, h.r);
  else if (h.r.asked) q.dlod = h.r.opt || false;
  left.set(q, { d: q.dlod, opt: h.d ? q.dlod.opt : q.dlod, side: h.d ? q.dlod.side : null });
}
const left = new WeakMap(),
  SHADE = ['ao', 'sun', 'rough'];

export function sync(q) {
  const was = left.get(q),
    r0 = q.j8dlod,
    g = q.geometry;
  left.delete(q);
  if (!was || !r0 || g.position.length !== r0.nv * 3) return;
  let r = r0;
  const own = () => {
    if (r === r0) r = { ...r0, side: { ...(r0.side || {}) } };
    return r;
  };
  const d = q.dlod;
  if (C.tracked(d)) {
    if (d.opt !== was.opt) Object.assign(own(), C.fromTracked(d));
    if (d.side !== was.side) {
      own();
      for (const k of SHADE) {
        if (d.side?.[k]) r.side[k] = d.side[k];
        else delete r.side[k];
      }
    }
  } else if (d !== was.d && d !== undefined) Object.assign(own(), C.merge(d));
  for (const k in C.SIDE) {
    const a = g[k],
      b = r0.side?.[k];
    if (a === b) continue;
    if (a == null) delete own().side[k];
    else if (a.length === r0.nv) own().side[k] = a;
  }
  if (r === r0) return;
  if (!Object.keys(r.side).length) r.side = null;
  q.j8dlod = r;
  q.geometry = C.dress(C.bare(g), r);
  if (C.tracked(d)) {
    const n = C.toTracked(d, r);
    d.side = n.side;
    d.opt = n.opt;
  }
}

export function follow(q, near) {
  const r = q.j8dlod;
  if (!r?.opt?.levels) return;
  q.j8dlod = C.follow(r, q.geometry, near);
  if (C.tracked(q.dlod)) q.dlod.opt = C.toTracked(q.dlod, q.j8dlod).opt;
  else if (q.dlod) q.dlod = q.j8dlod.opt;
}

export function commit(E, e, jobs) {
  if (!jobs.length) return;
  (E.dlodJobs ||= []).push({
    team: e.team,
    part: e.part,
    j8: true,
    run: async (L) => {
      for (const j of jobs) await j(L);
    },
  });
}
export const installed = (link) => !!link.ORDER?.some(([n]) => n === 'dlod');
