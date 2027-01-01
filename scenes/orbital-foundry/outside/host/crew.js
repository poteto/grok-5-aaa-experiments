//
//
//
//
//
import { eventsOf } from './beats.js';
const isV = (v) =>
  v && typeof v !== 'string' && typeof v[0] === 'number' && (v.length === 3 || v.length === 16 || v.length === 4);
const pos = (v) =>
  !v
    ? null
    : isV(v)
      ? v.length === 16
        ? [v[12], v[13], v[14]]
        : [v[0], v[1], v[2]]
      : pos(v.position || v.pos || v.p || v.world || v.matrix || (typeof v.x === 'number' ? [v.x, v.y, v.z] : null));
const one = (j) => !!j && typeof j === 'object' && ('pelvis' in j || 'chest' in j || 'head' in j || 'hips' in j);
const clean = (j) => {
  if (!j) return null;
  const o = {};
  for (const k in j) {
    const p = pos(j[k]);
    if (p && p.every(Number.isFinite)) o[k] = p;
  }
  o.pelvis ||= o.hips || o.root;
  o.chest ||= o.spine || o.torso;
  o.waist ||= o.pelvis;
  return o.pelvis || o.chest || o.head ? o : null;
};
const fnOf = (o, ...ks) => {
  for (const k of ks) if (typeof o?.[k] === 'function') return o[k].bind(o);
  return null;
};

export function crewOf(r, mod, ctx, dx = 0, without = []) {
  if (!r && !mod) return null;
  r = r && typeof r === 'object' ? r : {};
  let table = r.crew || r.astronauts || r.cast || r.actors || r.astro || null;
  if (Array.isArray(table))
    table = Object.fromEntries(table.map((c, i) => [c.id || c.name || 'ABC'[i] || String(i), c]));
  const whole = fnOf(r, 'joints', 'jointsAt', 'getJoints') || fnOf(r.performance, 'joints') || fnOf(mod, 'joints');
  let get = null,
    ids = [];
  try {
    if (table && typeof table === 'object' && Object.values(table).some((c) => fnOf(c, 'joints', 'jointsAt'))) {
      ids = Object.keys(table);
      get = (t, id) => {
        const f = fnOf(table[id], 'joints', 'jointsAt');
        return f ? f(t) : null;
      };
    } else if (whole) {
      let s = whole(ctx.duration / 2);
      if (one(s)) {
        const named = r.ids || r.names || r.who;
        if (Array.isArray(named) && named.length) {
          ids = named;
          get = (t, id) => whole(t, id);
        } else {
          ids = ['A'];
          get = (t, id) => (id === 'A' ? whole(t) : null);
        }
      } else if (s && typeof s === 'object') {
        if (Array.isArray(s)) {
          ids = s.map((c, i) => c.id || 'ABC'[i]);
          get = (t, id) => whole(t)?.[ids.indexOf(id)];
        } else {
          ids = Object.keys(s).filter((k) => one(s[k]));
          get = (t, id) => whole(t)?.[id];
        }
      } else if (mod?.joints === whole || !s) {
        s = whole(ctx.duration / 2, ctx.shot);
        if (s && !one(s)) {
          ids = Object.keys(s);
          get = (t, id) => whole(t, ctx.shot)?.[id];
        }
      }
    }
  } catch (e) {
    console.warn('outside: cannot read joints:', e.message);
    get = null;
  }
  if (without.length) {
    ids = ids.filter((k) => !without.includes(k));
    const mine = (e) =>
      !e || typeof e !== 'object' || ![e.who, e.tether, e.from, e.to].some((k) => without.includes(k));
    const bags = new Set(
      (Array.isArray(r.contacts) ? r.contacts : []).filter((e) => e?.bag && without.includes(e.who)).map((e) => e.bag),
    );
    r = {
      ...r,
      ...(Array.isArray(r.contacts)
        ? { contacts: r.contacts.filter((e) => mine(e) && !bags.has(e?.bag) && !bags.has(e?.from)) }
        : {}),
      ...(Array.isArray(r.events) ? { events: r.events.filter(mine) } : {}),
    };
  }
  if (!get || !ids.length) return null;
  const key = (id) =>
    ids.includes(id)
      ? id
      : (ids.find(
          (k) =>
            String(k).toLowerCase() === String(id).toLowerCase() ||
            (String(k).toLowerCase().endsWith(String(id).toLowerCase()) && String(k).length > 1 && /[._-]/.test(k)),
        ) ?? (ids.some((k) => /^[A-D]$/.test(k)) ? undefined : ids['ABC'.indexOf(id)]));
  const mv = (p) => [p[0] + dx, p[1], p[2]],
    mvM = (m) => {
      const o = Array.from(m);
      o[12] += dx;
      return o;
    };
  const cache = new Map();
  const joints = (t, id = ids[0]) => {
    try {
      const k = key(id);
      if (k === undefined) return null;
      const ck = k + '@' + t;
      if (cache.has(ck)) return cache.get(ck);
      const j = clean(get(t, k));
      if (j && dx) for (const q in j) j[q] = mv(j[q]);
      if (cache.size > 4000) cache.clear();
      cache.set(ck, j);
      return j;
    } catch {
      return null;
    }
  };
  /*                                                                   */
  const fcache = new Map();
  const facing = (t, id = ids[0]) => {
    const ck = id + '@' + t;
    if (!fcache.has(ck)) {
      if (fcache.size > 4000) fcache.clear();
      fcache.set(ck, face0(t, id));
    }
    return fcache.get(ck);
  };
  const face0 = (t, id) => {
    const j = joints(t, id);
    if (!j) return null;
    const d = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = (v) => {
      const l = Math.hypot(...v);
      return l > 1e-4 ? v.map((c) => c / l) : null;
    };
    const l = j.shoulderL || j.elbowL,
      r = j.shoulderR || j.elbowR,
      up = j.head && j.pelvis ? d(j.head, j.pelvis) : null;
    if (l && r && up) return n(x(d(l, r), up));
    try {
      const c = table?.[key(id)];
      let q = c?.joints(t)?.root;
      if (!q && typeof c?.frames === 'function') {
        const F = c.frames(t);
        q = F?.chest || F?.spine || F?.pelvis;
      }
      if (!q && typeof c?.pose === 'function') q = c.pose(t);
      if (q?.length === 16) return n([q[8], q[9], q[10]]);
    } catch {}
    //
    if (up && j.handL && j.handR && j.chest) {
      const u = n(up),
        h = d(
          [0, 1, 2].map((i) => (j.handL[i] + j.handR[i]) / 2),
          j.chest,
        ),
        k = h[0] * u[0] + h[1] * u[1] + h[2] * u[2];
      const v = h.map((c, i) => c - u[i] * k);
      return Math.hypot(...v) > 0.15 ? n(v) : null;
    }
    return null;
  };
  let bag = fnOf(r, 'bag', 'bagAt');
  if (bag && dx) {
    const b0 = bag;
    bag = (t) => {
      const q = b0(t);
      if (!q) return q;
      if (q.length === 16) return mvM(q);
      if (q.length === 3) return mv(q);
      return {
        ...q,
        ...(q.position ? { position: mv(q.position) } : {}),
        ...(q.matrix ? { matrix: mvM(q.matrix) } : {}),
      };
    };
  }
  const center = (t, id) => {
    const j = joints(t, id);
    if (!j) return null;
    const a = j.pelvis || j.chest || j.head,
      b = j.chest || j.head || a;
    return [0, 1, 2].map((i) => (a[i] + b[i]) / 2);
  };
  const anc = pos(r.anchor || r.tetherAnchor || r.handoff?.anchor);
  return {
    ids,
    joints,
    center,
    facing,
    anchor: anc && (dx ? mv(anc) : anc),
    all: (t) => Object.fromEntries(ids.map((i) => [i, joints(t, i)])),
    has: (id) => key(id) !== undefined,
    bag,
    dx,
    handoff: r.handoff || null,
    events: eventsOf(r.events || r.beats, ctx.shot, ctx.duration, false),
    beats: eventsOf(r.events || r.beats, ctx.shot, ctx.duration),
    contacts: r.contacts || null,
    raw: r,
    without,
    standin: !!r.standin,
  };
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : null;
};
const xf3 = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];

/*                                                                                                */
function torso(j, f) {
  if (!j?.chest || !j.head) return null;
  const y = nrm(sub3(j.head, j.chest));
  if (!y) return null;
  let x = j.shoulderL && j.shoulderR ? sub3(j.shoulderL, j.shoulderR) : f ? crs(y, f) : null;
  if (!x) x = crs(y, Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  const z = nrm(crs(x, y));
  if (!z) return null;
  return { o: j.chest, x: crs(y, z), y, z };
}
const toW = (T, p) => [0, 1, 2].map((i) => T.o[i] + T.x[i] * p[0] + T.y[i] * p[1] + T.z[i] * p[2]);
const toL = (T, p) => {
  const d = sub3(p, T.o);
  return [dot3(d, T.x), dot3(d, T.y), dot3(d, T.z)];
};
const DIRS = [];
for (const a of [-1, 0, 1])
  for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) if (a || b || c) DIRS.push(nrm([a, b, c]));
/*                                              */
function extremes(P) {
  const best = DIRS.map(() => [-1e9, null]);
  for (const p of P)
    for (let i = 0; i < DIRS.length; i++) {
      const d = dot3(p, DIRS[i]);
      if (d > best[i][0]) best[i] = [d, p];
    }
  return [...new Set(best.map((b) => b[1]).filter(Boolean))];
}
const corners = (lo, hi) => {
  const o = [];
  for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) o.push([x, y, z]);
  return o;
};
//
const SUIT = [...corners([-0.17, 0.2, -0.1], [0.17, 0.52, 0.2]), ...corners([-0.28, -0.3, -0.43], [0.28, 0.56, -0.15])];
const LIMBS = [
  ['handL', 0.08],
  ['handR', 0.08],
  ['footL', 0.17],
  ['footR', 0.17],
  ['elbowL', 0.09],
  ['elbowR', 0.09],
  ['kneeL', 0.11],
  ['kneeR', 0.11],
  ['pelvis', 0.18],
];

/* 
                                                                                                    
                                                                                    
 */
export function measure(crew, items = [], world = null, dur = 5) {
  if (!crew) return crew;
  const shape = {},
    cache = new Map(),
    t0 = dur / 2;
  for (const id of crew.ids) {
    const T = torso(crew.joints(t0, id), crew.facing(t0, id));
    if (!T || !world) continue;
    const P = [];
    for (const it of items) {
      const n = String(it.id);
      if (!n.startsWith(`astro.${id}.`) || it.o?.deform || /tool|glove|hand|tether/i.test(n)) continue;
      try {
        const m = Array.isArray(it.model) ? it.model[0] : it.model,
          V = m?.mesh?.positions,
          M = world(it, t0),
          M2 = world(it, t0 * 0.5);
        if (!V?.length || !M || !M2) continue;
        const T2 = torso(crew.joints(t0 * 0.5, id), crew.facing(t0 * 0.5, id)),
          q = [V[0], V[1], V[2]];
        if (!T2 || Math.hypot(...sub3(toL(T, xf3(M, q)), toL(T2, xf3(M2, q)))) > 0.08) continue; //
        const step = Math.max(1, Math.floor(V.length / 3 / 3000)) * 3;
        for (let i = 0; i < V.length; i += step) {
          const l = toL(T, xf3(M, [V[i], V[i + 1], V[i + 2]]));
          if (Math.hypot(...l) < 1.1) P.push(l);
        }
      } catch {}
    }
    if (P.length > 200) shape[id] = extremes(P);
  }
  crew.measured = Object.keys(shape);
  crew.torso = (t, id) => torso(crew.joints(t, id), crew.facing(t, id));
  crew.outline = (t, id) => {
    const k = id + '@' + t;
    if (cache.has(k)) return cache.get(k);
    const j = crew.joints(t, id);
    let out = [];
    if (j) {
      const T = torso(j, crew.facing(t, id));
      if (T) for (const p of shape[id] || SUIT) out.push(toW(T, p));
      else out = ['head', 'chest', 'pelvis'].map((q) => j[q]).filter(Boolean);
      for (const [q, r] of LIMBS) {
        const p = j[q];
        if (!p) continue;
        for (let i = 0; i < 3; i++)
          for (const s of [-r, r]) {
            const e = p.slice();
            e[i] += s;
            out.push(e);
          }
      }
    }
    if (cache.size > 2000) cache.clear();
    cache.set(k, out);
    return out;
  };
  return crew;
}
