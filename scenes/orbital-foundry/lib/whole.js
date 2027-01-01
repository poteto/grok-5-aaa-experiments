//
//
import { CONFIG } from './config.js';
import { SLOTS, ORDER, WINDOWS, OVER } from '../layers/blocking/edit.js';
import { reshoot, moveAt } from '../layers/blocking/rig.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const merge = (a, b) => {
  if (!obj(a) || !obj(b)) return b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
};
const D2R = Math.PI / 180;
const cfg = () => globalThis.__cfg || {};
const KNOWN = ['open1', 'melt', 'fresh', 'press10'];
const PLACE = ['after', 'before', 'replace'];
//
const PARTS = {
  hull: {
    skin: () => import('../layers/hull/skin-layer.js'),
    drive: () => import('../layers/hull/drive-layer.js'),
    dock: () => import('../layers/hull/dock-layer.js'),
  },
  work: {
    handler: () => import('../adopted/work-handling-open/layer.js'),
    weld: () => import('../adopted/work-weld/weld.js'),
  },
};
//
const STAY = ['engine', 'melt'];
const slotOf = (p) => p.whole?.slot;
const extraOf = (id) => ({ ...OVER[id], ...cfg().whole?.[id] });

let W = {},
  wideView = null,
  plan0 = null;
/*                                                            */
export const wholeOf = (id) => W[id];

function choose(slot) {
  const c = cfg().slot ?? cfg().config?.slot;
  return typeof c === 'string' ? c : (c?.[slot] ?? SLOTS[slot]);
}

/*                                                                                              */
export function settle(packs) {
  W = {};
  globalThis.__whole = { off: {}, surf: [] };
  if (!packs.some((p) => p.whole || Object.keys(extraOf(p.id || p.name)).length)) return packs;
  let out = packs.slice();
  for (const p of packs) {
    const slot = slotOf(p);
    if (!slot || p.name === slot) continue;
    const rivals = out.filter((o) => o !== p && (o.id || o.name) === slot),
      want = choose(slot) || p.name;
    if (want !== p.name && (want === slot || rivals.some((o) => o.name === want))) {
      out = out.filter((o) => o !== p);
      continue;
    }
    const old = rivals[0],
      place = {};
    for (const k of PLACE) if (old?.[k] !== undefined) place[k] = old[k];
    const me = { ...p, id: slot, whole: p.whole || {}, slot, place };
    out = old
      ? out.filter((o) => o !== p && (o === old || !rivals.includes(o))).map((o) => (o === old ? me : o))
      : out.map((o) => (o === p ? me : o));
  }
  out = out.map((p, rank) => {
    const id = p.id || p.name,
      extra = extraOf(id);
    if (!p.whole && !Object.keys(extra).length) return { ...p, rank };
    const w = { ...p.whole, ...extra, id, pack: p.name };
    const off = list(w.off),
      keep = list(w.keep),
      all = off.includes('all');
    const hit = (L, n) => L.includes(n) || L.includes(n.split('/')[0]);
    w.on = (n) => {
      if (n === 'blocking/camera' && w.camera !== undefined) return w.camera === 'inherit';
      if (keep.includes(n)) return true;
      if (hit(off, n)) return false;
      return !all || hit(keep, n) || STAY.includes(n);
    };
    w.partly = (l) => !!PARTS[l] && new Set(Object.keys(PARTS[l]).map((k) => w.on(`${l}/${k}`))).size > 1;
    W[id] = w;
    return { ...p, rank, whole: w };
  });
  //
  const f = out.findIndex((p) => (p.id || p.name) === 'fresh');
  if (f < 0) return out;
  const ahead = out.slice(f + 1).filter((p) => p.whole);
  return [...out.slice(0, f), ...ahead, ...out.slice(f).filter((p) => !ahead.includes(p))];
}
export const unsort = (P) => {
  if (P.some((q) => q.rank != null)) P.sort((a, b) => a.rank - b.rank);
};
export async function begin(ctx) {
  plan0 = ctx.plan;
  if (Object.keys(W).length) ({ wideView } = await import('../models/yard-stage.js'));
}

export const windowOf = (id, dflt) => {
  const w = W[id];
  if (!w) return dflt;
  const c = WINDOWS[id] ?? w.cut;
  return c === undefined ? dflt : c || null;
};

/*                                                                    */
export function tuneFor(id, layers) {
  const w = W[id];
  let t = {};
  for (const L of layers)
    if (L.tune?.[id] && w.on(L.name === 'blocking' ? 'blocking/tune' : L.name)) t = merge(t, L.tune[id]);
  if (w.tune) t = merge(t, w.tune);
  if (cfg().tune?.[id]) t = merge(t, cfg().tune[id]);
  return Object.keys(t).length ? t : undefined;
}

const sub = async (l, k) => {
  const m = await PARTS[l][k]().catch(() => null);
  return !m ? null : k === 'weld' ? { extend: m.extend, createMovers: m.createMovers } : m.default;
};

/*                                           */
export async function layerFor(L, id) {
  const w = W[id];
  if (!w || L.name === 'blocking') return L;
  if (w.partly(L.name)) {
    const S = [];
    for (const k of Object.keys(PARTS[L.name]))
      if (w.on(`${L.name}/${k}`)) {
        const s = await sub(L.name, k);
        if (s) S.push(s);
      }
    const has = (s) => !s.shots || s.shots.includes(id);
    return {
      ...L,
      shots: undefined,
      async extend(q, ctx) {
        for (const s of S)
          if (s.extend && has(s)) {
            const r = await s.extend(q, ctx);
            if (r) Object.assign(q, r);
          }
      },
      async createMovers(x) {
        const M = [];
        for (const s of S)
          if (s.createMovers && has(s)) {
            const m = await s.createMovers(x);
            if (m) M.push(m);
          }
        return join(M);
      },
    };
  }
  return w.on(L.name) ? L : null;
}
function join(M) {
  if (M.length < 2) return M[0] || null;
  const own = new Map();
  for (const m of M) for (const d of list(m.deformers)) own.set(d.id, m);
  const all = (k) => M.flatMap((m) => list(m[k]));
  const o = {
    ...M[0],
    models: Object.assign({}, ...M.map((m) => m.models || {})),
    instances: all('instances'),
    drives: all('drives'),
    deformers: all('deformers'),
    events: all('events'),
    passes: all('passes'),
    emitters: all('emitters'),
    takes: all('takes'),
    characters: all('characters'),
    replaces: all('replaces').flatMap((r) => (typeof r === 'string' ? [r] : Object.values(r).flat())),
    update(f, out) {
      for (const m of M) m.update?.(f, out);
    },
    deform: (id, ...a) => own.get(id)?.deform?.(id, ...a) ?? false,
  };
  for (const k of ['lights', 'effects']) if (M.some((m) => m[k])) o[k] = (f) => M.flatMap((m) => m[k]?.(f) || []);
  return o;
}

/*                                                                                                              */
export const sunDir = ([a, e]) => [
  Math.sin(a * D2R) * Math.cos(e * D2R),
  Math.sin(e * D2R),
  Math.cos(a * D2R) * Math.cos(e * D2R),
];
export const ownsView = (id) => {
  const w = W[id];
  return !!w && (!w.on('blocking/camera') || !!w.sun);
};

/*                                                                                            */
export function viewFor(id, view, ctx) {
  const w = W[id],
    Y = ctx.yard,
    plan = ctx.plan || plan0,
    c = w.camera;
  let v = { ...view };
  if (typeof c === 'function') v = { ...v, ...c(v, { ...ctx, plan }) };
  else if (obj(c)) {
    if (c.from) {
      const m = { ...c, to: { ...c.from, ...c.to } };
      if (c.compose) {
        const N = 12,
          S = c.compose,
          k = moveAt(m, S.at ?? 0.5);
        const g = wideView(plan, Array.from(Y.matrix), {
          position: k.position,
          target: k.target,
          up: k.up,
          fovY: k.fovY,
          strength: 1.3,
          ...S,
        });
        const keys = Array.from({ length: N + 1 }, (_, i) => {
          const q = moveAt(m, i / N);
          return { u: i / N, position: Y.point(q.position), target: Y.point(q.target), up: Y.dir(q.up), fovY: q.fovY };
        });
        v = {
          camera: { ease: 'linear', fovY: keys[N / 2].fovY, keys },
          sun: { ...g.sun, ...(S.strengthEnd != null ? { strengthEnd: S.strengthEnd } : {}) },
          planet: g.planet,
        };
      } else v = reshoot(m, v, Y);
    } else if (c.keys) {
      const { world, ...cam } = c,
        P = (p) => (world ? p : Y.point(p)),
        Dd = (d) => (world ? d : Y.dir(d));
      v = {
        ...v,
        camera: {
          ease: 'linear',
          fovY: c.fovY ?? c.keys[0].fovY ?? 40,
          ...cam,
          ...(c.up ? { up: Dd(c.up) } : {}),
          keys: c.keys.map((k) => ({
            ...k,
            position: P(k.position),
            target: P(k.target),
            up: Dd(k.up || c.up || [0, 1, 0]),
          })),
        },
      };
    } else if (c.position) {
      v = wideView(plan, Array.from(Y.matrix), c);
      if (c.strengthEnd != null) v.sun = { ...v.sun, strengthEnd: c.strengthEnd };
    }
  }
  const s = w.sun;
  if (s) {
    const d = (x) => Array.from(Y.dir(x.length === 2 ? sunDir(x) : x)),
      { at, to, ...rest } = s;
    v = {
      ...v,
      sun: {
        ...(at ? { strength: v.sun?.strength ?? 1 } : v.sun),
        ...rest,
        ...(at ? { dir: d(at) } : {}),
        ...(to ? { dirEnd: d(to) } : {}),
      },
    };
  }
  return v;
}

/*                                                              */
export async function early(q, ctx) {
  const w = q.whole;
  if (!w) return;
  if (q.slot) {
    q.id = q.slot;
    for (const k of PLACE) {
      delete q[k];
      if (q.place[k] !== undefined) q[k] = q.place[k];
    }
  }
  const like = ctx.plan.shots.find((s) => s.id === q.like) || {};
  let s = { ...q.shot };
  if (s.camera?.owned) {
    const { owned, ...camera } = s.camera;
    s.camera = camera;
  } else if ((w.camera !== undefined && w.camera !== 'own' && w.camera !== 'inherit') || w.sun)
    s = { ...s, ...viewFor(q.id, { camera: s.camera, sun: s.sun || like.sun, planet: s.planet || like.planet }, ctx) };
  if (w.shot) s = { ...s, ...w.shot, ...(w.shot.look ? { look: merge(s.look || like.look || {}, w.shot.look) } : {}) };
  const look = { ...(s.look || like.look || {}) };
  let touched = false;
  if (w.grade) {
    await (await import('../adopted/fresh/view-grade.js')).ownGrade();
    look.freshGrade = { ...look.freshGrade, ...w.grade };
    touched = true;
  }
  if (touched) s.look = look;
  q.shot = s;
}

/*                                                    */
export async function late(q, ctx) {
  const w = q.whole;
  if (!w) return;
  if (w.late) {
    const r = await w.late(q, ctx);
    if (r) Object.assign(q, r);
  }
  const c = WINDOWS[q.id] ?? w.cut;
  if (c !== undefined) {
    q.cut = c || undefined;
    q.noCut = !c;
  }
  if (w.movers) {
    const prev = q.createMovers || q.build;
    delete q.build;
    q.createMovers = async (x) => join([prev && (await prev(x)), await w.movers({ ...x, pack: q })].filter(Boolean));
  }
}

const order = () => {
  const o = cfg().order ?? ORDER;
  return typeof o === 'string' ? o.split('+') : o;
};
/*                                                                          */
export function arrange(shots, first) {
  const o = order();
  if (!o) return;
  for (const L of [shots, first]) {
    const id = (x) => x.id ?? x,
      at = L.map((x, i) => (o.includes(id(x)) ? i : -1)).filter((i) => i >= 0);
    const got = at.map((i) => L[i]).sort((a, b) => o.indexOf(id(a)) - o.indexOf(id(b)));
    at.forEach((i, k) => {
      L[i] = got[k];
    });
  }
}
/*                                                */
export function widen(cut) {
  if (typeof cut !== 'string' || cut !== CONFIG.cut) return cut;
  const o = order();
  if (o) return o.join('+');
  const ids = cut.split('+'),
    more = Object.keys(W).filter((i) => !ids.includes(i) && !KNOWN.includes(i));
  return more.length ? [...ids, ...more].join('+') : cut;
}
