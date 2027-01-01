import { open } from './_core.js';
import { decode } from './baked.js';
import { regrow, recipeOf, idOf } from './pieces.js';
import { EVENTS, views, seen } from '../geo.js';
import * as W from '../../../../layout.js';

const REGROW = [
  'at',
  'top',
  'anchors',
  'from',
  'to',
  'span',
  'length',
  'height',
  'sag',
  'full',
  'seed',
  'post',
  'radius',
  'face',
  'eye',
  'clear',
  'species',
  'mirror',
  'piece',
  'regrow',
];
export const regrows = (e) => REGROW.some((k) => e[k] != null);

let file = null;
export const baked = () => (file ||= open('atelier-vine/growth.bin'));

export function moved(O, root, to = root, yaw = 0, s = 1) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw),
    R = (q) => [c * q[0] + n * q[2], q[1], -n * q[0] + c * q[2]];
  const X = (q) => {
    const d = R([q[0] - root[0], q[1] - root[1], q[2] - root[2]]);
    return [to[0] + d[0] * s, to[1] + d[1] * s, to[2] + d[2] * s];
  };
  const K = (v) => (Array.isArray(v) ? v.map((x) => x * s) : v * s);
  for (const L of O.leaves) {
    L.p = X(L.p);
    if (L.from) L.from = X(L.from);
    L.d = R(L.d);
    L.u = R(L.u);
    if (L.nrm) L.nrm = R(L.nrm);
    L.s *= s;
  }
  for (const S of O.stems) {
    S.pts = S.pts.map(X);
    S.r = K(S.r);
  }
  for (const S of O.strips) {
    S.pts = S.pts.map(X);
    S.w = K(S.w);
    if (S.up) S.up = R(S.up);
  }
  return O;
}

export function eventD(p) {
  let d = 9;
  for (const s of EVENTS) {
    const c = s.show?.center || s.center,
      r = Math.min(s.radius || 0.5, 1) + 0.5;
    d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r);
    if (s.eye) {
      const a = s.eye,
        e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        t = Math.max(
          0,
          Math.min(
            1,
            ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1] + (p[2] - a[2]) * e[2]) /
              (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1),
          ),
        );
      d = Math.min(d, Math.hypot(p[0] - a[0] - e[0] * t, p[1] - a[1] - e[1] * t, p[2] - a[2] - e[2] * t) - 0.5);
    }
  }
  return d;
}

export function wingD(p) {
  const L = W.L;
  if (!L || L.wx0 == null) return 9;
  const zt = W.CORRIDOR?.shopZ ?? L.wz1 - 10.5,
    S = W.SUN_DIR || [0, 1, 0],
    t = S[0] > 0.05 ? Math.max(0, p[0] - L.wx1) / S[0] : 0;
  const z = Math.max(L.wz0 - 0.5 - p[2], p[2] - zt - 1.5),
    x = L.wx0 - 0.5 - p[0];
  return Math.max(z, x, p[0] - L.wx1 - 0.5 > 0 ? p[1] - S[1] * t - 6.2 : -9);
}

export function fitOf(m, e = {}) {
  const F = m?.fit || {},
    id = idOf(e.piece || F.piece || (m?.kind === 'climber' ? 'column' : 'drape'));
  if (!id) throw new Error('vine: unknown piece ' + e.piece);
  const R = recipeOf(id),
    same = !e.piece || idOf(F.piece) === id,
    o = {};
  for (const k of [
    'at',
    'top',
    'anchors',
    'from',
    'to',
    'span',
    'length',
    'sag',
    'full',
    'seed',
    'post',
    'radius',
    'face',
    'eye',
    'clear',
    'species',
    'mirror',
    'wall',
    'size',
    'lod',
    'floor',
    'env',
    'crown',
    'skew',
    'fall',
  ])
    if (e[k] != null) o[k] = e[k];
  if (o.length == null && e.height != null) o.length = e.height;
  const placed = o.at || o.anchors || (o.from && o.to);
  if (m) {
    if (!placed) {
      if (F.anchors && same && o.span == null) o.anchors = F.anchors;
      else o.at = F.at || m.root || m.c;
      if (F.top && same && o.length == null && !o.top) o.top = F.top;
    } else if (o.at && F.anchors && same && o.span == null && !o.anchors && !o.from) {
      const a = F.at || F.anchors[0];
      o.anchors = F.anchors.map((q) => [q[0] - a[0] + o.at[0], q[1] - a[1] + o.at[1], q[2] - a[2] + o.at[2]]);
    }
    if (same)
      for (const k of ['length', 'sag', 'radius', 'post', 'wall']) if (o[k] == null && F[k] != null) o[k] = F[k];
    if (F.recipe && same) o.recipe = F.recipe;
    if (!o.face && !o.eye && F.face && (!placed || o.at)) o.face = F.face;
    if (o.seed == null) o.seed = 1;
  }
  return { id, R, o };
}

const centre = (o) => {
  const A = o.anchors || (o.from && o.to ? [o.from, o.to] : [o.at || [0, 0, 0]]);
  return [0, 1, 2].map((k) => A.reduce((s, p) => s + p[k], 0) / A.length);
};

export function inHouse(m, e, V = views(1), more) {
  const { id, R, o } = fitOf(m, e),
    c = centre(o);
  let best = null,
    bk = 0;
  for (const v of V) {
    const k = seen([v], c[0], c[1], c[2], 1, 0.3);
    if (k > bk) {
      bk = k;
      best = v;
    }
  }
  if (!best)
    for (const v of V) {
      const k = -Math.hypot(v.e[0] - c[0], v.e[2] - c[2]) + 100;
      if (k > bk) {
        bk = k;
        best = v;
      }
    }
  if (!o.face && !o.eye && best) o.eye = best.e;
  if (o.lod == null) {
    const px = seen(V, c[0], c[1], c[2], 1, 0.3) * 1080;
    o.lod = px > 500 ? 0 : px > 130 ? 1 : 2;
  }
  const C = o.clear,
    own = !C
      ? () => 9
      : typeof C === 'function'
        ? C
        : (p) => {
            let d = 9;
            for (const q of C) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - q[3]);
            return d;
          };
  o.clear = (p) => Math.min(own(p), e.events ? 9 : eventD(p), more ? more(p) : 9, more && !e.brick ? wingD(p) : 9);
  if (o.floor == null && R.form !== 'column') o.floor = 0.1;
  const O = regrow(id, o),
    A = o.anchors || (o.from ? [o.from, o.to] : null);
  if (more && !e.brick) {
    const bad = (p) => wingD(p) < 0;
    O.leaves = O.leaves.filter(
      (L) => !bad(L.p) && !bad([L.p[0] + L.d[0] * L.s, L.p[1] + L.d[1] * L.s, L.p[2] + L.d[2] * L.s]),
    );
    O.stems = O.stems.filter((S) => {
      const n = S.pts.length,
        i = S.pts.findIndex(bad);
      if (i < 0) return true;
      if (i < 3) return false;
      for (const k of ['r', 'sway', 'ao']) if (Array.isArray(S[k]) && S[k].length === n) S[k] = S[k].slice(0, i);
      S.pts = S.pts.slice(0, i);
      return true;
    });
    if (!O.leaves.length) throw new Error('no room clear of the fern wing brick');
  }
  return {
    O,
    c,
    kind: R.kind,
    root: A ? (R.form === 'column' || R.form === 'basket' ? A[0] : c) : o.at,
    shot: best?.shot,
  };
}

export async function bakedPiece(name, opts = {}) {
  const B = await baked(),
    m = B.H.plants.find((q) => q.name === name && q.only === 'heir') || B.H.plants.find((q) => q.name === name);
  if (!m) throw new Error('vine kit: unknown species ' + name);
  const e = { ...opts };
  if (e.seed === 1) delete e.seed;
  const ph = ((opts.seed ?? 1) * 0.618 + 0.21) % 1;
  let O;
  if (regrows(e)) {
    const { id, o } = fitOf(m, e);
    if (!e.at && !e.anchors && !e.from) {
      delete o.anchors;
      delete o.top;
      delete o.face;
      o.at = [0, 0, 0];
    }
    O = regrow(id, { ...o, lod: opts.lod ?? 1 });
  } else {
    const f = m.fit?.face || [0, 0, 1];
    O = moved(decode(B, m, (opts.lod ?? 1) - 1), m.root || m.c, [0, 0, 0], -Math.atan2(f[0], f[2]));
  }
  for (const q of [...O.stems, ...O.leaves, ...O.strips]) q.ph = ph;
  return O;
}
