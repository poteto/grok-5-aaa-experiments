//
import { compile } from './open-spread-cpu.js';
import { fit, fitM } from './open-speed-cull.js';

let K = null,
  ORDER = null,
  SRC = null,
  fn,
  vals = [],
  sig = '',
  gen = 0;
const ZERO = [0, 0, 0];
export function bindField(k, order, src) {
  K = k;
  ORDER = order;
  SRC = src;
}
export const fieldOn = () => !!K && K.on > 0.5 && K.cull > 1;

function sync() {
  if (fn === undefined) {
    vals = ORDER.map((n) => K[n]);
    sig = vals.join();
    try {
      fn = compile(SRC, vals);
    } catch (e) {
      fn = null;
      console.warn('open: no CPU field, culling falls back to a wider view:', e.message);
    }
  }
  for (let i = 0; i < ORDER.length; i++)
    if (vals[i] !== K[ORDER[i]]) {
      vals[i] = K[ORDER[i]];
      if (ORDER[i] !== 'inv' && ORDER[i] !== 'air') gen++;
    }
  return fn;
}
export const hasField = () => fieldOn() && !!sync();
//
export function moveAt(x, y, z) {
  return fieldOn() && sync() ? raw(x, y, z) : ZERO;
}
function raw(x, y, z) {
  try {
    const o = fn(x, y, z);
    return Number.isFinite(o[0] + o[1] + o[2]) ? o : ZERO;
  } catch {
    return ZERO;
  }
}

//
export function offsets(F, N, st) {
  const o = new Float32Array(N * 3);
  let g = -1,
    on = null;
  return () => {
    const a = hasField();
    if (a === on && (!a || g === gen)) return o;
    on = a;
    g = gen;
    if (!a) o.fill(0);
    else
      for (let i = 0; i < N; i++) {
        const d = raw(F[i * st], F[i * st + 1], F[i * st + 2]);
        o[i * 3] = d[0];
        o[i * 3 + 1] = d[1];
        o[i * 3 + 2] = d[2];
      }
    return o;
  };
}

//
const boxes = new WeakMap();
export function movedBox(b) {
  if (!b || !hasField()) return b;
  let c = boxes.get(b);
  if (c && c.g === gen) return c.b;
  const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 2; k++) {
        const x = b[0] + ((b[3] - b[0]) * i) / 2,
          y = b[k ? 4 : 1],
          z = b[2] + ((b[5] - b[2]) * j) / 2,
          d = raw(x, y, z),
          q = [x + d[0], y + d[1], z + d[2]];
        for (let a = 0; a < 3; a++) {
          r[a] = Math.min(r[a], q[a]);
          r[a + 3] = Math.max(r[a + 3], q[a]);
        }
      }
  boxes.set(b, (c = { g: gen, b: r }));
  return r;
}

//
export function widen(m, s) {
  if (!(s > 1)) return m;
  const o = new Float32Array(16);
  for (let i = 0; i < 16; i++) o[i] = (i & 3) < 2 ? m[i] / s : m[i];
  return o;
}
//
let lattice = null,
  lg = -1;
const perShot = new Map();
function probe() {
  if (lattice && lg === gen) return lattice;
  lg = gen;
  perShot.clear();
  lattice = [];
  const f = (v) => Math.sign(v) * (v / 14) ** 2 * 7000;
  for (let i = -14; i <= 14; i++)
    for (let j = -14; j <= 14; j++) {
      const x = f(i),
        z = f(j),
        r = Math.hypot(x, z);
      for (const y of r < 400 ? [-120, -40, 20, 80] : [0, 150 + r * 0.12]) {
        const d = raw(x, y, z);
        lattice.push(x, y, z, x + d[0], y + d[1], z + d[2]);
      }
    }
  return (lattice = Float32Array.from(lattice));
}
export function cullScale(m, key) {
  if (!fieldOn()) return 1;
  const base = K.cull;
  if (!sync()) return base * 1.3;
  const L = probe();
  if (key !== undefined && perShot.has(key)) return perShot.get(key);
  const S = [];
  for (let i = 0; i < L.length; i += 6) {
    const X = L[i + 3],
      Y = L[i + 4],
      Z = L[i + 5],
      w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
    if (w < 20) continue;
    if (Math.abs(m[0] * X + m[4] * Y + m[8] * Z + m[12]) > w || Math.abs(m[1] * X + m[5] * Y + m[9] * Z + m[13]) > w)
      continue;
    const x = L[i],
      y = L[i + 1],
      z = L[i + 2],
      v = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (v < 20) continue;
    S.push(
      Math.max(Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]), Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13])) / v,
    );
  }
  S.sort((a, b) => a - b);
  const s = Math.min(2.2, Math.max(base, (S[Math.floor(S.length * 0.99)] || 1) * 1.15));
  if (key !== undefined) perShot.set(key, s);
  return s;
}
//
let ground = null;
export const seatCull = (T, camAt) => {
  if (T?.heightAt && ground?.T !== T) ground = { T, h: (x, z) => T.heightAt(x, z), camAt };
};
export function cullM(m, cam, t) {
  if (!fieldOn()) return m;
  const key = cam.override ? undefined : cam.shot + ':' + Math.floor(t);
  if (!ground || !sync()) return widen(m, cullScale(m, key));
  try {
    if (key === undefined || !cam.played) return fitM(m, fit(m, undefined, raw, ground.h, gen));
    //
    const b = Math.floor(t * 2),
      asp = Math.hypot(m[1], m[5], m[9]) / Math.hypot(m[0], m[4], m[8]);
    return fitM(
      m,
      fit(m, cam.shot + ':' + b + ':' + asp.toFixed(2), raw, ground.h, gen, 2.2, () =>
        [0, 0.25, 0.5].map((d) => ground.camAt(b / 2 + d, cam, asp)),
      ),
    );
  } catch {
    return widen(m, cullScale(m, key));
  }
}
//
export const pairPlanes = (pl, m, make) => {
  if (fieldOn()) pl.tight = make(widen(m, 1.08)).map((q) => [q[0], q[1], q[2], q[3] + 15]);
  return pl;
};
export const tightPlanes = (pl) => (pl && pl.tight) || pl;
//
export const cullVP = (fr) => fr.cullVP || fr.viewProj;
//
export const staged = (fr) => (fr && fr.staged) || fr;
//
export function backAt(x, y, z) {
  let p = [x, y, z];
  for (let i = 0; i < 12; i++) {
    const o = moveAt(p[0], p[1], p[2]),
      r = [p[0] + o[0] - x, p[1] + o[1] - y, p[2] + o[2] - z];
    if (r[0] * r[0] + r[1] * r[1] + r[2] * r[2] < 0.01) break;
    p = [p[0] - r[0] * 0.7, p[1] - r[1] * 0.7, p[2] - r[2] * 0.7];
  }
  return p;
}
