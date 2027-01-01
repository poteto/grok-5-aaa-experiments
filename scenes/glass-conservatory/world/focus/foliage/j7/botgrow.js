import { later, take } from '../../../../fast/cpu/early.js';

import { survey } from '../../../anim/survey.js';
import { X } from '../../../../engine/math.js';
export {
  Mesh,
  grid,
  tube,
  lathe,
  sweep,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  packInst,
} from '../../../gen/kit.js';
export {
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  prof,
  frames,
  spline,
  resample,
  TAU,
  GOLD,
  UP,
} from '../../../gen/plants-flora.js';

export const SLOT_ORDER = [
  'optics',
  'atlas',
  'form',
  'fine',
  'palm',
  'fern',
  'bloom',
  'lily',
  'cover',
  'extra',
  'bottall',
  'botpalm',
  'botbloom',
];

export const MODE = { optics: 20, form: 40, palm: 60, fern: 70, bottall: 200, botpalm: 210, botbloom: 220 };
export const CLASS = {
  palm: 1,
  areca: 2,
  fan: 3,
  banana: 4,
  strel: 5,
  aroid: 6,
  colocasia: 7,
  fern: 8,
  treefern: 9,
  maiden: 10,
  nest: 11,
  fig: 12,
  vine: 13,
  calathea: 14,
  shrub: 15,
  grass: 16,
  herb: 21,
  other: 23,
};
export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export const tag = (cls, id = 0, rnd = 0.5) =>
  32 * (typeof cls === 'string' ? CLASS[cls] : cls) + ((((id | 0) % 32) + 32) % 32) + Math.min(0.998, Math.max(0, rnd));

export const phaseOf = (seed) => ((Math.imul((seed * 7919) | 0, 2654435761) >>> 0) % 4096) / 4096;

const url = (p) => new URL(`../../../../assets/focus/foliage/${p}`, import.meta.url);
export async function bytes(p) {
  const u = url(p);
  if (u.protocol === 'file:') {
    const fs = globalThis.process.getBuiltinModule('fs');
    const b = fs.readFileSync(u);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error('missing ' + p);
  return r.arrayBuffer();
}
const T = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
};

export const open = (path) => take('bot:' + path, () => open0(path));
export const openAhead = (path) => later('bot:' + path, () => open0(path));
async function open0(path) {
  const raw = await bytes(path),
    b = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const hl = new Uint32Array(b, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))),
    base = 4 + hl;
  const S = {};
  for (const [k, [t, off, n, st]] of Object.entries(H.sec)) {
    if (!st) {
      S[k] = new T[t](b, base + off, n);
      continue;
    }
    const A = new T[t](n),
      B = A.BYTES_PER_ELEMENT,
      src = new Uint8Array(b, base + off, n * B),
      U = B === 2 ? new Uint16Array(A.buffer) : B === 4 ? new Uint32Array(A.buffer) : new Uint8Array(A.buffer);
    if (B === 1) for (let i = 0; i < n; i++) U[i] = src[i] + (i >= st ? U[i - st] : 0);
    else if (B === 2) for (let i = 0; i < n; i++) U[i] = (src[i] | (src[n + i] << 8)) + (i >= st ? U[i - st] : 0);
    else
      for (let i = 0; i < n; i++)
        U[i] =
          ((src[i] | (src[n + i] << 8) | (src[2 * n + i] << 16) | (src[3 * n + i] << 24)) >>> 0) +
          (i >= st ? U[i - st] : 0);
    S[k] = A;
  }
  return { H, S };
}
export class Geo {
  constructor(nv, ni) {
    this.n = 0;
    this.ni = 0;
    this.position = new Float32Array(nv * 3);
    this.normal = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    this.color = new Float32Array(nv * 4);
    this.wind = new Float32Array(nv * 4);
    this.extra = new Float32Array(nv * 4);
    this.index = new Uint32Array(ni);
  }
  done() {
    const n = this.n;
    return {
      position: this.position.slice(0, n * 3),
      normal: this.normal.slice(0, n * 3),
      uv: this.uv.slice(0, n * 2),
      color: this.color.slice(0, n * 4),
      wind: this.wind.slice(0, n * 4),
      extra: this.extra.slice(0, n * 4),
      index: this.index.slice(0, this.ni),
    };
  }
}

export const part = (name, mat, g) => ({ name, mat, geometry: g.build ? g.build() : g, doubleSided: mat !== 'bark' });
export function cloneGeo(g) {
  const o = {};
  for (const k in CH) o[k] = g[k].slice();
  o.index = g.index.slice();
  return o;
}

export function placed(p, { at = [0, 0, 0] } = {}) {
  const g = p.geometry;
  if (!g?.wind) return p;
  const d =
    (((Math.imul(Math.round(at[0] * 97), 73856093) ^
      Math.imul(Math.round(at[2] * 89), 19349663) ^
      Math.imul(Math.round(at[1] * 83), 83492791)) >>>
      0) %
      4096) /
    4096;
  const W = g.wind.slice();
  for (let i = 1; i < W.length; i += 4) if (W[i - 1] > 0 || W[i + 1] > 0) W[i] = (W[i] + d) % 1;
  return { ...p, geometry: { ...g, wind: W } };
}

export function transform(parts, { at = [0, 0, 0], yaw = 0, scale: s = 1 } = {}) {
  const M = X.trs(at, yaw, s);
  return parts.map((p) => {
    const g = cloneGeo(p.geometry),
      P = g.position,
      N = g.normal;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2],
        a = N[i],
        b = N[i + 1],
        c = N[i + 2];
      P[i] = M[0] * x + M[1] * y + M[2] * z + M[3];
      P[i + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
      P[i + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
      const u = M[0] * a + M[1] * b + M[2] * c,
        v = M[4] * a + M[5] * b + M[6] * c,
        w = M[8] * a + M[9] * b + M[10] * c,
        l = Math.hypot(u, v, w) || 1;
      N[i] = u / l;
      N[i + 1] = v / l;
      N[i + 2] = w / l;
    }
    return placed({ ...p, geometry: g }, { at });
  });
}

export function merge(parts, name) {
  const by = new Map();
  for (const p of parts) {
    if (!by.has(p.mat)) by.set(p.mat, []);
    by.get(p.mat).push(p);
  }
  return [...by].map(([mat, L]) => {
    const G = new Geo(
      L.reduce((s, p) => s + p.geometry.position.length / 3, 0),
      L.reduce((s, p) => s + p.geometry.index.length, 0),
    );
    for (const { geometry: g } of L) {
      for (const k in CH) G[k].set(g[k], G.n * CH[k]);
      for (let i = 0; i < g.index.length; i++) G.index[G.ni + i] = g.index[i] + G.n;
      G.n += g.position.length / 3;
      G.ni += g.index.length;
    }
    const { n: _n, ni: _i, ...geo } = G;
    return { ...L[0], name: (name || L[0].name) + '-' + mat, geometry: geo };
  });
}

export function surveyWind(parts) {
  survey(parts.map((p) => ({ geometry: p.geometry, instances: p.instances, mat: p.mat === 'bark' ? 'bark' : 'leaf' })));
  return parts;
}

export const installer = (slot) => async (engine, ctx) => (await import('./bot.js')).installKit(slot, engine, ctx);
