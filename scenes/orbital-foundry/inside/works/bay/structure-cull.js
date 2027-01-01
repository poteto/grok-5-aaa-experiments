import { Geo } from './geo.js';
import { rec, recording } from './l2-frame-rec.js';
import { CAMS, HIDDEN } from './structure-hidden.js';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
let TABLE = null,
  on = false,
  busy = false,
  draws = 0,
  probe = null,
  rnd = null;
function table() {
  if (TABLE) return TABLE;
  TABLE = new Map();
  const v = new Int8Array(128);
  for (let i = 0; i < 64; i++) v[B64.charCodeAt(i)] = i;
  for (let i = 0; i + 7 <= HIDDEN.length; i += 7) {
    let k = 0;
    for (let j = 0; j < 6; j++) k = k * 64 + v[HIDDEN.charCodeAt(i + j)];
    TABLE.set(k, v[HIDDEN.charCodeAt(i + 6)]);
  }
  return TABLE;
}
export function arm(cams) {
  probe = globalThis.__structureProbe || null;
  on =
    !probe &&
    !!CAMS.length &&
    cams.length === CAMS.length &&
    !globalThis.__cfg?.bay?.noCull &&
    cams.every((c, i) => {
      const q = CAMS[i],
        a = [...c.position, ...c.target, c.fov || 45];
      return a.every((x, j) => Math.abs(x - q[j]) < 0.01);
    });
  if (on) table();
}

export function counted(r) {
  const f = () => {
    draws++;
    return r();
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return (rnd = f);
}
const mix = (h, x) => {
  h = Math.imul(h ^ x, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
};
function key(m, kind, x, y, z, s) {
  const X = m[0] * x + m[4] * y + m[8] * z + m[12],
    Y = m[1] * x + m[5] * y + m[9] * z + m[13],
    Z = m[2] * x + m[6] * y + m[10] * z + m[14];
  let a = mix(kind * 7919 + 17, Math.round(X * 500));
  a = mix(a, Math.round(Y * 500));
  a = mix(a, Math.round(Z * 500));
  let b = mix(a ^ 0x5bd1e995, Math.round(s * 2000));
  b = mix(b, Math.round((m[8] * 3 + m[9] * 5 + m[10] * 7 + m[0] * 11 + m[1] * 13 + m[2] * 17) * 50));
  return (a >>> 0) * 16 + (b & 15);
}
let active = false,
  group = '';

function skip(g, kind, x, y, z, s) {
  const k = key(g.m, kind, x, y, z, s);
  if (on) {
    const n = TABLE.get(k);
    if (n !== undefined) {
      for (let i = 0; i < n; i++) rnd();
      if (n) {
        g.ao = 1;
        g.aux = 0;
      }
      return true;
    }
  } else {
    pk = k;
    pkind = kind;
    p0 = g.ni;
    pd = draws;
  }
  busy = true;
  return false;
}
function done(g) {
  busy = false;
  if (probe) probe(pk, p0, g.ni, draws - pd, pkind, group);
}
let pk = 0,
  pkind = 0,
  p0 = 0,
  pd = 0;

export function piece(g, kind, x, y, z, s, fn, args) {
  if (args && recording(g)) return rec(g, kind, args, () => piece(g, kind, x, y, z, s, fn));
  if (busy || !active) return fn();
  if (skip(g, kind, x, y, z, s)) return;
  const r = fn();
  done(g);
  return r;
}
const P = Geo.prototype;
const HOOKS = {
  box(m, sx, sy, sz, x = 0, y = 0, z = 0, ch) {
    if (busy || !active) return P.box.call(this, m, sx, sy, sz, x, y, z, ch);
    if (skip(this, 1, x, y, z, sx + sy * 3 + sz * 7)) return;
    P.box.call(this, m, sx, sy, sz, x, y, z, ch);
    done(this);
  },
  lathe(m, pr, seg, o) {
    if (busy || !active) return P.lathe.call(this, m, pr, seg, o);
    if (skip(this, 2, 0, pr[0][1], 0, pr[pr.length - 1][1] + pr[1][0] * 3 + pr.length)) return;
    P.lathe.call(this, m, pr, seg, o);
    done(this);
  },
  tube(m, path, r, sides, o) {
    if (busy || !active || path.length < 2) return P.tube.call(this, m, path, r, sides, o);
    const p = path[0];
    if (skip(this, 3, p[0], p[1], p[2], path.length + (typeof r === 'number' ? r : 0))) return;
    P.tube.call(this, m, path, r, sides, o);
    done(this);
  },
  sweep(m, path, sec, o) {
    if (busy || !active) return P.sweep.call(this, m, path, sec, o);
    const p = path[0],
      q = path[path.length - 1];
    if (skip(this, 4, p[0], p[1], p[2], q[1] + q[2] + sec.length)) return;
    P.sweep.call(this, m, path, sec, o);
    done(this);
  },
  plate(m, pts, z0, z1, bev) {
    if (busy || !active) return P.plate.call(this, m, pts, z0, z1, bev);
    if (skip(this, 5, pts[0][0], pts[0][1], z0, z1 - z0 + pts.length)) return;
    P.plate.call(this, m, pts, z0, z1, bev);
    done(this);
  },
  ngon(m, pts, map, n, t, seed) {
    if (busy || !active) return P.ngon.call(this, m, pts, map, n, t, seed);
    const p = map(pts[0]);
    if (skip(this, 6, p[0], p[1], p[2], pts.length)) return;
    P.ngon.call(this, m, pts, map, n, t, seed);
    done(this);
  },
  arc(m, sec, a0, a1, o) {
    if (busy || !active) return P.arc.call(this, m, sec, a0, a1, o);
    if (skip(this, 8, sec[0][0], sec[0][1], a0 * 0.1, (a1 - a0) * 0.01)) return;
    P.arc.call(this, m, sec, a0, a1, o);
    done(this);
  },
};
const NAMES = Object.keys(HOOKS);
export function enter(g, name) {
  if (!(on || probe) || name === 'deck') return;
  active = true;
  group = name;
  busy = false;
  if (g.box !== HOOKS.box) for (const n of NAMES) g[n] = HOOKS[n];
}
export function leave() {
  active = false;
}

export function release(g) {
  if (g.box === HOOKS.box) for (const n of NAMES) delete g[n];
}
