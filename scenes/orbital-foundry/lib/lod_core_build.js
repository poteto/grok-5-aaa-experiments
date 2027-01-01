import * as S from './lod_shared.js';
import { buildHierarchy, buildChain } from './lod_cluster.js';
import { oct, aoq } from './mesh_geom.js';
import * as XQ from './lod_core_q.js';
import * as XE from './lod_core_ext.js';
const { LOD, warn } = S;
const now = () => performance.now();
const EMPTY = new Uint32Array(0),
  EMPTYF = new Float32Array(0);
const cfg = () => LOD.cfg;
const forced = () => (typeof cfg().force === 'number' ? cfg().force : null);
const coverAll = () => cfg().cover === 'all' || forced() != null;
const margin = () => 0.8 / (cfg().margin > 0 ? +cfg().margin : 1);

const lim = (team, old, now) => (XQ.Q.on ? Math.max(now * 3, 6e4) : team === 'owner' ? now : old);
const trims = (J, s) => !coverAll() && J.env.trimChunks && cfg().cull !== false && !s.keep;

export function sphereUnion(list) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const s of list)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s[k] - s[3]);
      hi[k] = Math.max(hi[k], s[k] + s[3]);
    }
  if (lo[0] > hi[0]) return [0, 0, 0, 0];
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  let r = 0;
  for (const s of list) r = Math.max(r, Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) + s[3]);
  return [...c, r];
}
function boxOf(P, I) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  if (I) {
    let a = Infinity,
      b = Infinity,
      c = Infinity,
      d = -Infinity,
      e = -Infinity,
      g = -Infinity;
    const N = I.length;
    for (let i = 0; i < N; i++) {
      const v = I[i] * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      if (x < a) a = x;
      if (x > d) d = x;
      if (y < b) b = y;
      if (y > e) e = y;
      if (z < c) c = z;
      if (z > g) g = z;
    }
    lo[0] = a;
    lo[1] = b;
    lo[2] = c;
    hi[0] = d;
    hi[1] = e;
    hi[2] = g;
  } else {
    let a = Infinity,
      b = Infinity,
      c = Infinity,
      d = -Infinity,
      e = -Infinity,
      g = -Infinity;
    const N = Math.ceil(P.length / 3);
    for (let i = 0; i < N; i++) {
      const v = i * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      if (x < a) a = x;
      if (x > d) d = x;
      if (y < b) b = y;
      if (y > e) e = y;
      if (z < c) c = z;
      if (z > g) g = z;
    }
    lo[0] = a;
    lo[1] = b;
    lo[2] = c;
    hi[0] = d;
    hi[1] = e;
    hi[2] = g;
  }
  if (lo[0] > hi[0]) return { min: [0, 0, 0], max: [0, 0, 0], sphere: [0, 0, 0, 0] };
  return {
    min: lo,
    max: hi,
    sphere: [
      (lo[0] + hi[0]) / 2,
      (lo[1] + hi[1]) / 2,
      (lo[2] + hi[2]) / 2,
      Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
    ],
  };
}
function normBounds(b) {
  if (!b) return null;
  if (b.min && b.max) {
    const min = [...b.min],
      max = [...b.max];
    return {
      min,
      max,
      sphere: [0, 1, 2]
        .map((k) => (min[k] + max[k]) / 2)
        .concat(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2),
      box: true,
    };
  }
  let s = null;
  if (b.length >= 4) s = [b[0], b[1], b[2], b[3]];
  else if (b.length === 2) s = [...b[0], b[1]];
  else if (b.sphere) s = [...b.sphere];
  else {
    const c = b.center || b.centre || b.c;
    const r = b.radius ?? b.r;
    if (c && r != null) s = [c[0], c[1], c[2], r];
  }
  if (!s) return null;
  return {
    min: [s[0] - s[3], s[1] - s[3], s[2] - s[3]],
    max: [s[0] + s[3], s[1] + s[3], s[2] + s[3]],
    sphere: s,
    box: false,
  };
}
const flatOf = (src) => [].concat(src.flat || []).map((f) => (f === 'edge' ? 'edges' : f === 'uv' ? 'uvs' : f));
/*                                                                                */
function mesh(m, flipCheck = true) {
  if (m && !m.positions && !m.v && m.mesh?.v && m.mesh.i) m = { ...m.mesh, error: m.error ?? m.mesh.error };
  const o = S.toMesh(m);
  if (!o || !o.indices.length) return null;
  let I = o.indices;
  if (I.length % 3) I = I.subarray(0, I.length - (I.length % 3));
  for (let i = 0; i < I.length; i++) if (I[i] >= o.n) throw new Error(`index ${I[i]} beyond ${o.n} vertices`);
  o.indices = I;
  if (flipCheck) {
    const P = o.positions,
      N = o.normals,
      T = I.length / 3,
      step = Math.max(1, (T / 2000) | 0);
    let agree = 0,
      seen = 0;
    for (let t = 0; t < T; t += step) {
      const a = I[t * 3] * 3,
        b = I[t * 3 + 1] * 3,
        c = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const d = (uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2];
      if (d > 0) {
        agree++;
        seen++;
      } else if (d < 0) seen++;
    }
    if (seen > 0 && agree < seen * 0.1) {
      const J = I.slice();
      for (let i = 0; i < J.length; i += 3) {
        J[i + 1] = I[i + 2];
        J[i + 2] = I[i + 1];
      }
      o.indices = J;
    }
  }
  return o;
}
/*                                 */
function packViews(views) {
  const V = new Float64Array(views.length * 13);
  views.forEach((v, i) => V.set([...v.pos, ...v.fwd, ...v.right, ...v.up, v.tanY], i * 13));
  return V;
}
function pix(V, x, y, z, r) {
  let best = Infinity;
  for (let i = 0; i < V.length; i += 13) {
    const dx = x - V[i],
      dy = y - V[i + 1],
      dz = z - V[i + 2],
      fz = dx * V[i + 3] + dy * V[i + 4] + dz * V[i + 5];
    if (fz < -r) continue;
    const lim = (fz > 0 ? fz : 0) * V[i + 12] * 1.2,
      pad = r * 1.5 + 0.1;
    if (
      Math.abs(dx * V[i + 6] + dy * V[i + 7] + dz * V[i + 8]) > (lim * 16) / 9 + pad ||
      Math.abs(dx * V[i + 9] + dy * V[i + 10] + dz * V[i + 11]) > lim + pad
    )
      continue;
    const p = (Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz) - r, 0.02) * V[i + 12]) / 540;
    if (p < best) best = p;
  }
  return best;
}
/*                                                                                                            */
function pixZ(V, Z, x, y, z, r) {
  if (!Z) return pix(V, x, y, z, r);
  let best = Infinity;
  for (let i = 0, j = 0; i < V.length; i += 13, j++) {
    const dx = x - V[i],
      dy = y - V[i + 1],
      dz = z - V[i + 2],
      fz = dx * V[i + 3] + dy * V[i + 4] + dz * V[i + 5];
    if (fz < -r) continue;
    const lim = (fz > 0 ? fz : 0) * V[i + 12] * 1.2,
      pad = r * 1.5 + 0.1;
    if (
      Math.abs(dx * V[i + 6] + dy * V[i + 7] + dz * V[i + 8]) > (lim * 16) / 9 + pad ||
      Math.abs(dx * V[i + 9] + dy * V[i + 10] + dz * V[i + 11]) > lim + pad
    )
      continue;
    const p = (Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz) - r, 0.02) * V[i + 12]) / 540 / Z[j];
    if (p < best) best = p;
  }
  return best;
}
/*                                                                                                                  */
function zoomFor(src, team, views) {
  if (!S.zoomOf || !views.length) return { keep: null, gen: null };
  const by = new Map(),
    keep = new Float64Array(views.length),
    gen = new Float64Array(views.length);
  let k1 = true,
    g1 = true;
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    let z = by.get(v.shot);
    if (!z) {
      z = S.zoomOf(src, team, v.shot);
      if (src.keepZ) z = { ...z, keep: Math.max(z.keep, XQ.keepOf(src, v.shot)) };
      by.set(v.shot, z);
    }
    keep[i] = v.close ? Math.max(1, z.keep / v.close) : z.keep;
    gen[i] = v.close ? Math.max(1, z.gen / v.close) : z.gen;
    if (keep[i] !== 1) k1 = false;
    if (gen[i] !== 1) g1 = false;
  }
  return { keep: k1 ? null : keep, gen: g1 ? null : gen };
}
const NOZOOM = { keep: null, gen: null };
/*                                                                                                     */
/*                                                             */
const holdsIn = (h, shot) =>
  Array.isArray(h) ? h.includes(shot) : h && typeof h === 'object' ? !!(h[shot] ?? h['*'] ?? h.all) : !!h;
function holdOf(views, q, h = true) {
  const H = [];
  for (const v of views) {
    if (v.extra || v.shotIndex == null || !holdsIn(h, v.shot)) continue;
    const d = Math.max(Math.hypot(q[0] - v.pos[0], q[1] - v.pos[1], q[2] - v.pos[2]) - q[3], 0.02);
    const k = 540 / v.tanY / (S.shotError ? S.shotError(v.shot) : 1) / d;
    if (!(H[v.shotIndex] >= k)) H[v.shotIndex] = k;
  }
  return H;
}
/*                                                             */
function pixAny(V, x, y, z, r) {
  let best = Infinity;
  for (let i = 0; i < V.length; i += 13) {
    const dx = x - V[i],
      dy = y - V[i + 1],
      dz = z - V[i + 2];
    const p = (Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz) - r, 0.02) * V[i + 12]) / 540;
    if (p < best) best = p;
  }
  return best;
}

export function baseOf(model) {
  const M = model.mesh,
    parts = model.parts || [],
    I = M.indices,
    nT = Math.floor(I.length / 3);
  const tPart = new Int32Array(nT).fill(-1),
    byId = new Map(parts.map((p, i) => [p.id ?? i, i]));
  let covered = 0;
  parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null) {
      const a = Math.floor(p.start / 3),
        b = Math.min(nT, Math.floor((p.start + p.count) / 3));
      tPart.fill(i, a, b);
      covered += b - a;
    }
  });
  if (covered < nT)
    for (let t = 0; t < nT; t++) if (tPart[t] < 0) tPart[t] = byId.get(M.partIds ? M.partIds[I[t * 3]] : 0) ?? 0;
  const cnt = new Uint32Array(parts.length + 1);
  for (let t = 0; t < nT; t++) cnt[tPart[t] + 1]++;
  for (let i = 0; i < parts.length; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, parts.length),
    order = new Uint32Array(nT);
  for (let t = 0; t < nT; t++) order[fill[tPart[t]]++] = t;
  const inst = new Set();
  for (const s of M.instances || model.instances || [])
    for (const id of s.parts || []) if (byId.has(id)) inst.add(byId.get(id));
  return {
    model,
    M,
    parts,
    tPart,
    nT,
    inst,
    owner: new Int32Array(nT).fill(-1),
    tris: (p) => order.subarray(cnt[p], cnt[p + 1]),
    C: null,
  };
}
function centres(B) {
  if (B.C) return B.C;
  const P = B.M.positions,
    I = B.M.indices,
    C = (B.C = new Float32Array(B.nT * 3));
  for (let t = 0; t < B.nT; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = (P[a + k] + P[b + k] + P[c + k]) / 3;
  }
  return C;
}
/*                                                   */
function baseMesh(B, tris) {
  const I = B.M.indices,
    n = tris.length,
    idx = new Uint32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = tris[i] * 3;
    idx[i * 3] = I[t];
    idx[i * 3 + 1] = I[t + 1];
    idx[i * 3 + 2] = I[t + 2];
  }
  const M = B.M,
    whole = (B.whole ||= {
      positions: M.positions,
      normals: M.normals,
      uvs: M.uvs || null,
      edges: M.edges || null,
      ao: M.ao || null,
      mask: null,
      partIds: null,
      n: M.positions.length / 3,
    });
  const m = S.subset(whole, idx);
  m.tri = Uint32Array.from(tris);
  const pid = new Uint32Array(m.n);
  for (let i = 0; i < n; i++) {
    const p = B.tPart[tris[i]];
    pid[idx[i * 3]] = pid[idx[i * 3 + 1]] = pid[idx[i * 3 + 2]] = p;
  }
  m.pid = pid;
  m.multi = false;
  for (let i = 1; i < m.n; i++)
    if (pid[i] !== pid[0]) {
      m.multi = true;
      break;
    }
  if (isAnchor(B, tris)) m.anchor = true;
  return m;
}
/*                                                                                                                          */
function isAnchor(B, tris, add = false) {
  const n = tris.length;
  if (!n) return true;
  const P = B.M.positions,
    I = B.M.indices;
  let flat = true;
  for (let i = 0; i < n && flat; i++) {
    const t = tris[i] * 3,
      a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-12) flat = false;
  }
  if (flat) return true;
  if (!add || n > 2) return false;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) {
    const v = I[tris[(i / 3) | 0] * 3 + (i % 3)] * 3;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], P[v + k]);
      hi[k] = Math.max(hi[k], P[v + k]);
    }
  }
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 0.02;
}
const finder = (b) => {
  if (!b.find) Object.defineProperty(b, 'find', { value: S.locator(b.positions, b.indices) });
  return b.find;
};
const real = (b) => (b && b.indices.length && !b.anchor ? b : null);
/*                                                                                                    */
function both(b) {
  if (!b) return b;
  if (Object.prototype.hasOwnProperty.call(b, 'v')) return b;
  let V = null;
  const inter = () => {
    if (V) return V;
    const n = b.n,
      P = b.positions,
      N = b.normals,
      U = b.uvs,
      E = b.edges,
      A = b.ao;
    V = new Float32Array(n * 10);
    for (let k = 0; k < n; k++) {
      const o = k * 10;
      V[o] = P[k * 3];
      V[o + 1] = P[k * 3 + 1];
      V[o + 2] = P[k * 3 + 2];
      V[o + 3] = N[k * 3];
      V[o + 4] = N[k * 3 + 1];
      V[o + 5] = N[k * 3 + 2];
      if (U) {
        V[o + 6] = U[k * 2];
        V[o + 7] = U[k * 2 + 1];
      }
      V[o + 8] = E ? E[k] : 100;
      V[o + 9] = A ? A[k] : 1;
    }
    return V;
  };
  Object.defineProperties(b, {
    v: { get: inter, configurable: true },
    i: { get: () => b.indices, configurable: true },
    m: { get: () => b.indices.length, configurable: true },
  });
  return b;
}
const emptyBase = () => ({
  positions: new Float32Array(0),
  normals: new Float32Array(0),
  uvs: new Float32Array(0),
  edges: new Float32Array(0),
  ao: new Float32Array(0),
  mask: null,
  partIds: null,
  indices: new Uint32Array(0),
  n: 0,
  map: new Uint32Array(0),
});
const handOver = (b) => both(real(b) || emptyBase());
/*                                                                                          */
function infoFor(s, base, views, o = {}) {
  const b = o.bounds || normBounds(s.bounds),
    r = real(base);
  if (o.team && s.team !== o.team) s = { ...s, team: o.team };
  if (s.keep || cfg().cull === false || s.group != null || (belowOf(s) && s.reach == null))
    s = { ...s, reach: Infinity };
  if (!b && !r) {
    const i = S.buildInfo({ ...s, reach: Infinity }, null, views, { budget: o.budget });
    if (!i) return null;
    const g = !coverAll() && o.around ? o.around() : null;
    if (g && isFinite(g.pixel)) {
      const Z = S.zoomOver ? S.zoomOver(s, s.team, views) : { keep: 1, gen: 1 };
      i.pixel = g.pixel / Z.gen;
      i.near = g.near;
      i.edge = (g.pixel / Z.gen) * 4;
      if ('closePixel' in i) i.closePixel = g.pixel / Z.keep;
    }
    i.base = handOver(null);
    return i;
  }
  if (s.team === 'surface' && (s.reach ?? s.farError) > 0) s = { ...s, reach: (s.reach ?? s.farError) / margin() };
  const i = S.buildInfo(s, r, views, { bounds: b || undefined, budget: o.budget });
  if (i) i.base = handOver(r);
  return i;
}

class Store {
  constructor() {
    this.cap = 4096;
    this.n = 0;
    this.alloc(this.cap);
    this.fix = [];
    this.blocks = [];
  }
  alloc(c) {
    const P = new Float32Array(c * 3),
      b = new ArrayBuffer(c * 32),
      U = new Uint32Array(b);
    if (this.P) {
      P.set(this.P.subarray(0, this.n * 3));
      U.set(this.U.subarray(0, this.n * 8));
    }
    globalThis.__mf?.(this.P, this.U);
    this.P = P;
    this.U = U;
    this.F = new Float32Array(b);
    this.cap = c;
  }
  take(n) {
    if (this.n + n > this.cap) this.alloc(Math.max(this.cap * 2, this.n + n));
    const o = this.n;
    this.n += n;
    return o;
  }
  /*                                                           */
  put(m, part, groupOf, pad = 0) {
    const o = this.take(m.n),
      P = this.P,
      U = this.U,
      F = this.F,
      many = typeof part !== 'number';
    if (m.n) this.blocks.push({ o, n: m.n });
    P.set(m.positions.subarray(0, m.n * 3), o * 3);
    const uv = m.uvs,
      ed = m.edges,
      nr = m.normals,
      ao = m.ao;
    let lp = NaN,
      lg = 0;
    for (let i = 0; i < m.n; i++) {
      const w = (o + i) * 8,
        p = many ? part[i] : part;
      if (p !== lp) {
        lg = groupOf(p);
        lp = p;
      }
      F[w] = uv ? uv[i * 2] : 0;
      F[w + 1] = uv ? uv[i * 2 + 1] : 0;
      F[w + 2] = ed ? ed[i] : 100;
      U[w + 3] = oct(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]);
      U[w + 4] = p;
      U[w + 5] = 0;
      U[w + 6] = aoq(ao ? ao[i] : 1, lg);
      U[w + 7] = pad;
    }
    return o;
  }
}
const lead = (L) => L.find((l) => !l.empty) || L[0];
const shift = (I, o) => {
  const J = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) J[i] = I[i] + o;
  return J;
};

let chainCache = new WeakMap();
const contentCache = new Map();

(globalThis.__leanMem ||= []).push([
  'lod-chains',
  () => {
    chainCache = new WeakMap();
    clearCache();
  },
]);
const dispCache = new Map(),
  hierCache = new Map();
export const reuse = { hits: 0 };
const bakeCache = new Map();
export function clearCache() {
  contentCache.clear();
  dispCache.clear();
  hierCache.clear();
  bakeCache.clear();
}
const optKey = (s) => (S.optKey ? S.optKey(s) : '');
const belowOf = (s) => (S.belowOf ? S.belowOf(s) : 0);
/*                                                      */
const keeps = (s, team) => !!(S.preserveOf && (S.preserveOf(s, team) || s.pin || s.displace?.pin));
/*                                         */
const redSrc = (s, team) =>
  team
    ? { ...s, flat: flatOf(s), team, pin: s.pin ?? s.displace?.pin, bake: s.bake ?? s.displace?.bake }
    : { ...s, flat: flatOf(s) };
/*                                                                    */
function sunFor(q, sun) {
  if (q.sun === false || q.sun == null) return null;
  return q.sun !== true && q.sun.length >= 3 ? [q.sun[0], q.sun[1], q.sun[2]] : sun || null;
}
function viewSun(views, sph) {
  let best = null,
    bd = Infinity;
  for (const v of views) {
    if (!v.sun || v.extra) continue;
    const d = sph ? Math.hypot(v.pos[0] - sph[0], v.pos[1] - sph[1], v.pos[2] - sph[2]) : 0;
    if (d < bd) {
      bd = d;
      best = v.sun;
    }
  }
  return best || views.find((v) => v.sun)?.sun || null;
}
function baked(m, q, sun) {
  const dir = sunFor(q, sun);
  const key =
    meshHash(m) +
    '|' +
    JSON.stringify([q.radius, q.strength, q.shadow, q.floor, q.reach, dir && dir.map((v) => +v.toFixed(3))]);
  let A = bakeCache.get(key);
  if (A) reuse.hits++;
  else {
    const r = S.bakeLight(m, { ...q, sun: dir }),
      sh = r && (r.shade || r.ao);
    if (!sh) return m;
    A = new Float32Array(m.n);
    for (let i = 0; i < m.n; i++) {
      const v = (m.ao ? m.ao[i] : 1) * sh[i];
      A[i] = v >= 0 ? (v > 1 ? 1 : v) : 1;
    }
    bakeCache.set(key, A);
  }
  return { ...m, ao: A, key: m.key ? m.key + '|b' + key : undefined };
}
/*                                                       */
function bakeLevels(L, q, sun, prep) {
  const seen = new Map();
  return L.map((l) => {
    if (l.empty) return l;
    let b = seen.get(l.positions);
    if (!b) seen.set(l.positions, (b = baked(prep ? prep(l) : l, q, sun)));
    return { ...b, indices: l.indices, error: l.error };
  });
}
/*                                                                         */
function apartError(fine, coarse, watch) {
  if (!watch || !coarse.ao || !coarse.indices.length) return 0;
  const P = fine.positions,
    Q = coarse.positions,
    A = coarse.ao,
    I = coarse.indices,
    find = S.locator(Q, I),
    o = { tri: -1, b: [1, 0, 0], d: 0 },
    out = [];
  for (const v of watch.pick) {
    find(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], o);
    if (o.tri < 0) continue;
    const a = I[o.tri * 3],
      b = I[o.tri * 3 + 1],
      c = I[o.tri * 3 + 2],
      d = Math.abs(fine.ao[v] - (A[a] * o.b[0] + A[b] * o.b[1] + A[c] * o.b[2]));
    if (d < 0.04) {
      out.push(0);
      continue;
    }
    const e = Math.max(
      Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[c * 3 + 2]),
      Math.hypot(Q[a * 3] - Q[c * 3], Q[a * 3 + 1] - Q[c * 3 + 1], Q[a * 3 + 2] - Q[c * 3 + 2]),
    );
    out.push(e * Math.min(0.04, (d - 0.04) * 0.12) * watch.w);
  }
  out.sort((x, y) => x - y);
  return out[Math.floor(out.length * 0.8)] || 0;
}
const fnIds = new WeakMap();
let fnN = 0;
/*                                                                                */
function dispKey(d) {
  const one = (q) => {
    let k = '';
    if (q.map) {
      const M = q.map;
      if (!M.data) return null;
      k +=
        'm' +
        [M.width, M.height, M.scale, M.depth, M.bias, M.rect, M.repeat, M.wrap, M.wrapU, M.wrapV].join() +
        hashOf([ArrayBuffer.isView(M.data) ? M.data : Float32Array.from(M.data)]);
    }
    if (q.fn) {
      if (!fnIds.has(q.fn)) fnIds.set(q.fn, ++fnN);
      k += 'f' + fnIds.get(q.fn);
    }
    return k;
  };
  const a = one(d);
  if (a == null) return null;
  let k = a + '|' + [d.smooth, d.pinBorder].join();
  for (const l of d.layers || []) {
    const b = one(l);
    if (b == null) return null;
    k += '|' + b;
  }
  return k;
}
/*                                                              */
function wrapped(q) {
  const M = q.map;
  if (!M || M.repeat || !(M.wrap || M.wrapU || M.wrapV) || !M.data) return q;
  const wu = !!(M.wrapU ?? M.wrap),
    wv = !!(M.wrapV ?? (M.wrapU === undefined && M.wrap));
  if (wu && wv) return { ...q, map: { ...M, repeat: true } };
  const { width: w, height: h } = M,
    D = M.data,
    ch = Math.max(1, Math.round(D.length / (w * h)));
  const sc =
      D instanceof Uint8Array || D instanceof Uint8ClampedArray ? 1 / 255 : D instanceof Uint16Array ? 1 / 65535 : 1,
    scale = M.scale ?? M.depth ?? 1,
    bias = M.bias ?? 0;
  const [u0, v0, u1, v1] = M.rect || [0, 0, 1, 1],
    own = q.fn;
  const at = (x, y) => {
    x = wu ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x;
    y = wv ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y;
    return D[(y * w + x) * ch] * sc;
  };
  const fn = (px, py, pz, nx, ny, nz, a) => {
    let s = (a.u - u0) / (u1 - u0),
      t = (a.v - v0) / (v1 - v0),
      r = 0;
    if (wu) s -= Math.floor(s);
    if (wv) t -= Math.floor(t);
    if (!M.rect || (s >= 0 && s <= 1 && t >= 0 && t <= 1)) {
      const x = s * w - 0.5,
        y = t * h - 0.5,
        xi = Math.floor(x),
        yi = Math.floor(y),
        fx = x - xi,
        fy = y - yi;
      r =
        ((at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) +
          (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy -
          bias) *
        scale;
    }
    if (!own) return r;
    const o = own(px, py, pz, nx, ny, nz, a);
    return typeof o === 'number'
      ? o + r
      : o && typeof o === 'object'
        ? [o[0] + nx * r, o[1] + ny * r, o[2] + nz * r]
        : r;
  };
  return { ...q, map: null, fn };
}
/*                                                                                           */
function hashOf(list) {
  let h = 2166136261,
    g = 0x9e3779b9;
  for (const a of list) {
    if (!a) {
      h = Math.imul(h ^ 7, 16777619);
      continue;
    }
    const U = a.BYTES_PER_ELEMENT === 4 ? new Uint32Array(a.buffer, a.byteOffset, a.length) : a;
    h = Math.imul(h ^ U.length, 16777619);
    for (let i = 0; i < U.length; i++) {
      h = Math.imul(h ^ U[i], 16777619);
      g = (Math.imul(g, 31) + U[i]) | 0;
    }
  }
  return (h >>> 0).toString(36) + '.' + (g >>> 0).toString(36);
}
const meshHash = (m) => hashOf([m.positions, m.indices, m.normals, m.uvs, m.edges, m.ao, m.partIds]);

/*                                                                                                               */
function aoWatch(m, src) {
  const A = m.ao,
    w = src.aoWeight ?? cfg().aoWeight ?? 1;
  if (!A || !(w > 0)) return null;
  const I = m.indices,
    T = I.length / 3;
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < I.length; i += 1 + ((I.length / 20000) | 0)) {
    const a = A[I[i]];
    if (a < lo) lo = a;
    if (a > hi) hi = a;
  }
  if (!(hi - lo > 0.08)) return null;
  const cand = [],
    st = Math.max(1, (T / 6000) | 0);
  for (let t = 0; t < T; t += st) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2],
      d = Math.max(A[a], A[b], A[c]) - Math.min(A[a], A[b], A[c]);
    if (d > 0.02) cand.push([d, a, b]);
  }
  if (cand.length < 8) return null;
  cand.sort((x, y) => y[0] - x[0]);
  const pick = [],
    k = Math.max(1, cand.length / 160);
  for (let q = 0; q < cand.length && pick.length < 160; q += k) pick.push(cand[q | 0][1]);
  const b = boxOf(m.positions, I);
  return { pick, w, size: b.sphere[3] * 2 };
}
/*                                                                        */
function aoError(m, I, watch) {
  if (!watch || !I.length) return 0;
  const P = m.positions,
    A = m.ao,
    find = S.locator(P, I),
    o = { tri: -1, b: [1, 0, 0], d: 0 },
    out = [];
  for (const v of watch.pick) {
    find(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], o);
    if (o.tri < 0 || o.d > (watch.near ?? Infinity)) continue;
    const a = I[o.tri * 3],
      b = I[o.tri * 3 + 1],
      c = I[o.tri * 3 + 2];
    const d = Math.abs(A[v] - (A[a] * o.b[0] + A[b] * o.b[1] + A[c] * o.b[2]));
    if (d < 0.04) {
      out.push(0);
      continue;
    }
    const e = Math.max(
      Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]),
      Math.hypot(P[a * 3] - P[c * 3], P[a * 3 + 1] - P[c * 3 + 1], P[a * 3 + 2] - P[c * 3 + 2]),
    );
    out.push(e * Math.min(0.04, (d - 0.04) * 0.12) * watch.w);
  }
  if (!out.length) return 0;
  out.sort((x, y) => x - y);
  return out[Math.floor(out.length * 0.8)];
}
/*                                                                                                                                  */
function aoHierarchy(m, h, watch) {
  if (!watch || h.levels.length < 2) return;
  const n = h.levels.length,
    F = h.data,
    U = h.u32,
    gain = new Float64Array(n).fill(1);
  const mean = new Float64Array(n);
  for (let l = 1; l < n; l++) {
    const parts = [];
    let tot = 0,
      err = 0,
      cnt = 0;
    for (let c = 0; c < h.count; c++)
      if (h.level[c] === l) {
        parts.push(h.indices.subarray(U[c * 16 + 14], U[c * 16 + 14] + U[c * 16 + 15]));
        tot += U[c * 16 + 15];
        err += F[c * 16 + 12];
        cnt++;
      }
    if (!cnt) continue;
    mean[l] = err / cnt;
    if (l % 2 === 0 || l > 5) {
      gain[l] = gain[l - 1];
      continue;
    }
    const I = new Uint32Array(tot);
    let o = 0;
    for (const p of parts) {
      I.set(p, o);
      o += p.length;
    }
    const boxes = [];
    for (let c = 0; c < h.count; c++) if (h.level[c] === l) boxes.push(F.subarray(c * 16, c * 16 + 4));
    const P = m.positions,
      pick = watch.pick.filter((v) =>
        boxes.some((b) => Math.hypot(P[v * 3] - b[0], P[v * 3 + 1] - b[1], P[v * 3 + 2] - b[2]) < b[3] * 0.7),
      );
    if (pick.length < 12) {
      gain[l] = gain[l - 1];
      continue;
    }
    const e = aoError(m, I, { ...watch, pick, near: (err / cnt) * 4 + 1e-4 });
    gain[l] = Math.min(2.5, Math.max(1, e / Math.max(err / cnt, 1e-9)));
  }
  const pts = [[0, 0]];
  for (let l = 1; l < n; l++)
    if (mean[l] > pts[pts.length - 1][0]) pts.push([mean[l], Math.max(pts[pts.length - 1][1], mean[l] * gain[l])]);
  if (pts.length < 2) return;
  const f = (e) => {
    if (!(e > 0) || e > 1e38) return e;
    let i = 1;
    while (i < pts.length - 1 && pts[i][0] < e) i++;
    const [x0, y0] = pts[i - 1],
      [x1, y1] = pts[i];
    return e >= x1 ? (e * y1) / x1 : y0 + ((e - x0) * (y1 - y0)) / (x1 - x0);
  };
  for (let c = 0; c < h.count; c++) {
    F[c * 16 + 12] = f(F[c * 16 + 12]);
    F[c * 16 + 13] = f(F[c * 16 + 13]);
  }
}

const PIN_GAP = 0.001;
/*                                                                     */
function pinBox(spec) {
  if (typeof spec === 'function') return null;
  let L = Array.isArray(spec) ? spec : spec.shapes || spec.list || [...(spec.spheres || []), ...(spec.capsules || [])];
  if (typeof L[0] === 'number') L = [L];
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const q of L) {
    if (!q || q.length < 4) continue;
    const r = q[q.length >= 7 ? 6 : 3];
    for (let e = 0; e < (q.length >= 7 ? 6 : 3); e += 3)
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], q[e + k] - r);
        b[k + 3] = Math.max(b[k + 3], q[e + k] + r);
      }
  }
  return b;
}
const touches = (b, P, a, c, d, pad = 0) => {
  if (!b) return true;
  for (let k = 0; k < 3; k++) {
    const x = P[a * 3 + k],
      y = P[c * 3 + k],
      z = P[d * 3 + k];
    if (Math.max(x, y, z) < b[k] - pad || Math.min(x, y, z) > b[k + 3] + pad) return false;
  }
  return true;
};
/*                                                                        */
function overFace(P, a, b, c, step, most, f) {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  const e = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
  const n = Math.min(most, Math.max(1, Math.ceil(e / step)));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n - i; j++) {
      const s = (i + 1 / 3) / n,
        t = (j + 1 / 3) / n;
      if (f(P[a] + ux * s + vx * t, P[a + 1] + uy * s + vy * t, P[a + 2] + uz * s + vz * t)) return true;
    }
  return false;
}
const faceArea = (P, a, b, c) => {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
};
/*                                                                                                     */
function pinArea(m, spec, gap = PIN_GAP) {
  const f = spec && S.pinOf ? S.pinOf(spec) : null;
  if (!f || !m?.indices?.length) return null;
  const P = m.positions,
    Q = m.rest || P,
    I = m.indices,
    n = P.length / 3,
    box = pinBox(spec),
    at = { u: 0, v: 0, vertex: 0, edge: 0 };
  const W = new Uint8Array(n),
    seen = new Uint8Array(n);
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (seen[v]) continue;
    seen[v] = 1;
    at.vertex = v;
    if (m.uvs) {
      at.u = m.uvs[v * 2];
      at.v = m.uvs[v * 2 + 1];
    }
    if (f(Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2], at) >= 0.999) W[v] = 1;
  }
  const inside = (x, y, z) => f(x, y, z, at) >= 0.999;
  const T = [];
  let area = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (
      !(W[a] || W[b] || W[c]) &&
      !(touches(box, Q, a, b, c) && faceArea(Q, a, b, c) > 1e-5 && overFace(Q, a, b, c, 0.004, box ? 24 : 4, inside))
    )
      continue;
    T.push(a, b, c);
    area += faceArea(P, a, b, c);
  }
  if (!T.length) return null;
  const lock = new Uint8Array(n),
    bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
    pts = [];
  const step = Math.max(0.0025, Math.sqrt(area / 2000)),
    every = Math.max(1, Math.floor(T.length / 3 / 2500));
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t],
      b = T[t + 1],
      c = T[t + 2];
    for (const v of [a, b, c])
      if (!lock[v]) {
        lock[v] = 1;
        for (let k = 0; k < 3; k++) {
          bb[k] = Math.min(bb[k], P[v * 3 + k]);
          bb[k + 3] = Math.max(bb[k + 3], P[v * 3 + k]);
        }
        if (W[v] && (t / 3) % every === 0) pts.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      }
    if ((t / 3) % every) continue;
    const all = W[a] && W[b] && W[c];
    overFace(P, a, b, c, step, 32, (x, y, z) => {
      if (all || inside(x, y, z)) pts.push(x, y, z);
      return false;
    });
  }
  if (!pts.length)
    for (let t = 0; t < T.length; t++)
      if (W[T[t]]) {
        pts.push(P[T[t] * 3], P[T[t] * 3 + 1], P[T[t] * 3 + 2]);
        break;
      }
  return { m, T: Uint32Array.from(T), lock, box: bb, pts: Float32Array.from(pts), step, inside, gap, find: null };
}
/*                                          */
function nearFind(m, box, pad) {
  const P = m.positions,
    I = m.indices,
    T = [];
  for (let t = 0; t < I.length; t += 3)
    if (touches(box, P, I[t], I[t + 1], I[t + 2], pad)) T.push(I[t], I[t + 1], I[t + 2]);
  if (!T.length) return null;
  const map = new Map(),
    Q = [],
    J = new Uint32Array(T.length);
  for (let i = 0; i < T.length; i++) {
    let k = map.get(T[i]);
    if (k === undefined) {
      map.set(T[i], (k = Q.length / 3));
      Q.push(P[T[i] * 3], P[T[i] * 3 + 1], P[T[i] * 3 + 2]);
    }
    J[i] = k;
  }
  const F = Float32Array.from(Q);
  return { P: F, I: J, find: S.locator(F, J) };
}
/*                                                                                            */
function pinHolds(A, o) {
  if (!A) return true;
  if (!o || o.empty || !o.indices.length) return false;
  const N = nearFind(o, A.box, A.gap * 2);
  if (!N) return false;
  const h = { tri: -1, b: [1, 0, 0], d: 0 },
    X = A.pts;
  for (let i = 0; i < X.length; i += 3) {
    N.find(X[i], X[i + 1], X[i + 2], h);
    if (h.tri < 0 || h.d > A.gap) return false;
  }
  A.find ||= nearFind({ positions: A.m.positions, indices: A.T }, A.box, 0);
  let left = 6000;
  for (let t = 0; t < N.I.length && left > 0; t += 3) {
    const a = N.I[t],
      b = N.I[t + 1],
      c = N.I[t + 2];
    if (!touches(A.box, N.P, a, b, c)) continue;
    if (
      overFace(N.P, a, b, c, A.step, 16, (x, y, z) => {
        left--;
        if (!A.inside(x, y, z)) return false;
        A.find.find(x, y, z, h);
        return h.tri < 0 || h.d > A.gap;
      })
    )
      return false;
  }
  return true;
}
/*                                                                        */
function unsmooth(d, src) {
  const find = finder(src),
    o = { tri: -1, b: [1, 0, 0], d: 0 },
    R0 = d.rest,
    P = d.positions;
  for (let i = d.sourceCount; i < d.n; i++) {
    const w = d.pinned[i];
    if (!(w > 0)) continue;
    const x = R0[i * 3],
      y = R0[i * 3 + 1],
      z = R0[i * 3 + 2];
    find(x, y, z, o);
    if (o.tri < 0) continue;
    for (let k = 0; k < 3; k++) {
      let q = 0;
      for (let c = 0; c < 3; c++) q += src.positions[src.indices[o.tri * 3 + c] * 3 + k] * o.b[c];
      P[i * 3 + k] += (q - R0[i * 3 + k]) * w;
    }
  }
}
/*                                                                                               */
function pinSame(A, I) {
  const key = (a, b, c) =>
    a < b && a < c ? a + ',' + b + ',' + c : b < c ? b + ',' + c + ',' + a : c + ',' + a + ',' + b;
  const want = (A.keys ||= new Set(
    Array.from({ length: A.T.length / 3 }, (_, i) => key(A.T[i * 3], A.T[i * 3 + 1], A.T[i * 3 + 2])),
  ));
  let got = 0;
  for (let t = 0; t < I.length; t += 3)
    if (A.lock[I[t]] && A.lock[I[t + 1]] && A.lock[I[t + 2]] && want.has(key(I[t], I[t + 1], I[t + 2]))) got++;
  return got >= want.size;
}
const pinSpec = (s) => s.pin ?? s.displace?.pin;
/*                                                              */
function redOpts(m, src, team, more, A) {
  const o = S.reduceOpts(m, redSrc(src, team), more);
  if (A) {
    if (o.lock) {
      const L = Uint8Array.from(o.lock);
      for (let i = 0; i < L.length; i++) L[i] |= A.lock[i];
      o.lock = L;
    } else o.lock = A.lock;
  }
  return o;
}
/*                                                                      */
function watchFor(m, src, team) {
  if (team && src.preserve != null && src.aoWeight == null && S.preserveOf) {
    const w = S.preserveOf(src, team);
    return w?.ao ? aoWatch(m, { aoWeight: w.ao }) : null;
  }
  return aoWatch(m, src);
}
function levels(src, dense, o = {}) {
  const key = dense || src.levels || src.mesh;
  const team = o.team,
    below = team ? belowOf(src) : 0,
    kp = team ? keeps(src, team) : false;
  let ck =
    (o.auto ? 'a' : 'l') +
    flatOf(src).join() +
    !!src.keepSmall +
    (o.lockBorder === false) +
    (src.aoWeight ?? '') +
    '|' +
    (o.floor || 0);
  if (team)
    ck +=
      '|' +
      team +
      (kp ? 'p' : '') +
      optKey(src) +
      '|' +
      (below ? o.base || 0 : '') +
      (o.bakeKey || '') +
      (o.gap ? '|g' + o.gap : '');
  const pin = team ? pinSpec(src) : null;
  let c = key && typeof key === 'object' ? chainCache.get(key) : null;
  if (c?.has(ck)) return c.get(ck);
  let hk = null,
    pre = null;
  if (!src.levels || dense) {
    pre = dense || mesh(src.mesh);
    if (!pre) return [];
    hk = ck + (pre.key || meshHash(pre)) + (kp && pre.mask ? hashOf([pre.mask]) : '');
    if (contentCache.has(hk)) {
      reuse.hits++;
      return contentCache.get(hk);
    }
  }
  let L;
  if (!dense && src.levels) {
    const raw = Array.from(src.levels),
      got = raw.map((l) => {
        const m = l && mesh(l);
        if (m) m.error = l.error ?? m.error;
        return m;
      });
    const firstReal = got.find(Boolean);
    L = [];
    if (firstReal)
      got.forEach((m, i) => {
        if (m) L.push(m);
        else if (raw[i] && raw[i].error != null) L.push({ ...emptyBase(), error: raw[i].error ?? 0, empty: true });
      });
    let prev = 0;
    if (o.bake && L.length) L = o.bake(L);
    const top = o.bake && L.length ? lead(L) : firstReal;
    const pw = team && L.some((l, i) => i && l.error == null && !l.empty) ? S.preserveOf?.(src, team) : null;
    const watch = pw?.ao ? aoWatch(top, { aoWeight: pw.ao }) : null;
    L.forEach((l, i) => {
      let e = i === 0 ? 0 : (l.error ?? (l.empty ? prev : S.measureError(top, l, 600)));
      if (i && watch && l.error == null && !l.empty)
        e = Math.max(e, Math.min(apartError(top, l, watch), Math.max(e * 4, watch.size * 0.001 * i)));
      if (i) e = Math.max(e, prev * 1.0001 + 1e-7);
      l.error = prev = e;
    });
    const A0 = pin && top && !top.empty ? pinArea(top, pin, o.gap) : null;
    let lost = 0;
    if (A0) {
      let n = L.indexOf(top) + 1;
      while (n < L.length && pinHolds(A0, L[n])) n++;
      if (n < L.length) {
        const z = L[L.length - 1];
        lost = z.empty ? 0 : z.indices.length / 3;
        L = L.slice(0, n);
        prev = L[n - 1].error;
      }
    }
    const tail = L[L.length - 1];
    if ((below || lost) && tail && !tail.empty && tail.indices.length >= 3 * 24) {
      const n0 = tail.indices.length / 3,
        ratios = S.ratiosTo(n0, below ? (o.base || top.indices.length / 3) * below : lost);
      if (ratios.length) {
        const m = tail.pinned ? { ...tail, pinned: null } : tail;
        const A = A0 ? (tail === top ? A0 : pinArea(m, pin, o.gap)) : null;
        const ch = buildChain({ positions: m.positions, indices: m.indices }, redOpts(m, src, team, { ratios }, A));
        const w2 = ch.levels.length > 1 ? watchFor(m, src, team) : null,
          e0 = tail.error;
        for (let i = 1; i < ch.levels.length; i++) {
          const l = ch.levels[i];
          if (A && !pinSame(A, l.indices) && !pinHolds(A0, { positions: m.positions, indices: l.indices })) break;
          const e = Math.max(
            l.error,
            w2 ? Math.min(aoError(m, l.indices, w2), Math.max(l.error * 4, w2.size * 0.001 * i)) : 0,
          );
          L.push({ ...tail, indices: l.indices, error: (prev = Math.max(e0 + e, prev * 1.0001 + 1e-7)) });
        }
      }
    }
    if (A0) L.pinArea = A0;
  } else {
    const m = dense || pre;
    if (!m) return [];
    if (m.indices.length < 3 * 24) L = [{ ...m, error: 0 }];
    else {
      const n0 = m.indices.length / 3;
      const ratios = below
        ? S.ratiosTo(n0, (o.base || n0) * below)
        : (XQ.fresh(src) ? [0.5, 0.25, 0.12, 0.06, 0.03, 0.015] : [0.5, 0.25, 0.12, 0.06]).filter(
            (r) => !o.floor || r >= o.floor,
          );
      const A = pin ? pinArea(m, pin, o.gap) : null;
      const ch = buildChain(
        { positions: m.positions, indices: m.indices },
        redOpts(m, src, team, { ratios, ...(o.lockBorder === false ? { lockBorder: false } : {}) }, A),
      );
      if (A)
        for (let i = 1; i < ch.levels.length; i++)
          if (
            !pinSame(A, ch.levels[i].indices) &&
            !pinHolds(A, { positions: m.positions, indices: ch.levels[i].indices })
          ) {
            ch.levels.length = i;
            break;
          }
      let prev = 0;
      const watch = ch.levels.length > 1 ? watchFor(m, src, team) : null;
      L = ch.levels.map((l, i) => ({
        ...m,
        indices: l.indices,
        error: (prev = i
          ? Math.max(
              l.error,
              watch ? Math.min(aoError(m, l.indices, watch), Math.max(l.error * 4, watch.size * 0.001 * i)) : 0,
              prev * 1.0001 + 1e-7,
            )
          : 0),
      }));
      if (A) L.pinArea = A;
    }
    if (pin && L.length === 1 && !L.pinArea) L.pinArea = pinArea(m, pin, o.gap);
  }
  if (key && typeof key === 'object') {
    if (!c) chainCache.set(key, (c = new Map()));
    c.set(ck, L);
  }
  if (hk) contentCache.set(hk, L);
  return L;
}
const evens = new WeakMap();
function even(base, k) {
  let e = evens.get(base);
  if (!e) evens.set(base, (e = {}));
  if (e[k] === undefined) {
    const A = base[k],
      I = base.indices,
      v = A[I[0]];
    e[k] = true;
    for (let i = 0; i < I.length; i++)
      if (A[I[i]] !== v) {
        e[k] = false;
        break;
      }
  }
  return e[k];
}
/*                                                                                                        */
function dress(m, base, job) {
  base = real(base);
  let needUv = !m.uvs && base?.uvs,
    needE = !m.edges && base?.edges,
    needA = !m.ao && base?.ao;
  let pid = job.part;
  const wantPid = job.multi && !m.partIds;
  if (job.multi && m.partIds) {
    const A = m.partIds,
      C = job.covers,
      d = job.part;
    pid = new Uint32Array(A.length);
    let l = NaN,
      w = 0;
    for (let i = 0; i < A.length; i++) {
      const p = A[i];
      if (p !== l) {
        l = p;
        w = C.has(p) ? p : d;
      }
      pid[i] = w;
    }
  }
  if (!(base && base.indices.length) || !(needUv || needE || needA || wantPid)) return { m, pid };
  const out = { ...m };
  if (job.team === 'owner' && m.n > 20000 && !wantPid) {
    if (needE && even(base, 'edges')) {
      out.edges = new Float32Array(m.n).fill(base.edges[base.indices[0]]);
      needE = false;
    }
    if (needA && even(base, 'ao')) {
      out.ao = new Float32Array(m.n).fill(base.ao[base.indices[0]]);
      needA = false;
    }
    if (!(needUv || needE || needA)) return { m: out, pid };
  }
  if (m.n > lim(job.team, 400000, 1600000) && !wantPid) {
    if (needE) out.edges = new Float32Array(m.n).fill(base.edges[0]);
    return { m: out, pid };
  }
  const find = finder(base),
    o = { tri: -1, b: [1, 0, 0], d: 0 },
    tri = new Uint32Array(m.n * 3),
    bary = new Float32Array(m.n * 3);
  for (let i = 0; i < m.n; i++) {
    find(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2], o);
    const t = Math.max(o.tri, 0) * 3;
    for (let k = 0; k < 3; k++) {
      tri[i * 3 + k] = base.indices[t + k];
      bary[i * 3 + k] = o.b[k];
    }
  }
  const Bd = { tri, bary },
    flat = flatOf(job.src);
  if (needUv) out.uvs = S.carry(Bd, base.uvs, 2, flat.includes('uvs'));
  if (needE) out.edges = S.carry(Bd, base.edges, 1, flat.includes('edges') || job.codeEdges);
  if (needA) out.ao = S.carry(Bd, base.ao, 1);
  if (wantPid) pid = Uint32Array.from(S.carry(Bd, base.pid, 1, true));
  return { m: out, pid };
}

/* 
                                                                                 
                                            
 */
/*                                                                                           */
function sameKey(s) {
  const ref = (o) => o && (o.positions || o.v || o.mesh?.positions || o.mesh?.v || o);
  if (s.kind === 'mesh') return ref(s.mesh);
  if (s.kind === 'levels') return ref(s.levels[0]);
  if (s.kind === 'instances') return s.instances.list || s.instances.matrix || s.instances;
  if (s.kind === 'chunks') {
    const c = (Array.isArray(s.chunks) ? s.chunks : Object.values(s.chunks || {}))[0];
    return c && (c.build || ref(c.mesh) || ref(c.levels?.[0]) || ref(c));
  }
  return null;
}
const optsKey = (s) =>
  [
    s.kind,
    !!s.add,
    s.far,
    s.farError,
    s.bias,
    s.shadow,
    s.group,
    s.team,
    s.maxTriangles,
    s.aoWeight,
    flatOf(s).join(),
  ].join('|') + optKey(s);
export async function buildModel(model, env) {
  const B = baseOf(model),
    store = new Store(),
    units = [],
    recs = [];
  const groupOf = (p) => env.groupIndex(B.parts[p]?.group || 'root');
  const usable = (p) => !B.inst.has(p) && !env.skip.has(p) && B.tris(p).length > 0;
  const denseOf = (i) => (env.denseOf ? env.denseOf(i) : B.parts[i]?.dense);
  const whole = env.whole !== undefined ? env.whole : model.dense;
  const jobs = [],
    twins = new Map(),
    broken = new Set();
  B.parts.forEach((p, i) => {
    const d = p && denseOf(i);
    if (!d || !usable(i)) return;
    for (const s of S.sources(d).map(XQ.prep)) {
      const j = { src: s, parts: [i], name: p.name || `part${i}` },
        k = sameKey(s);
      if ((k && typeof k === 'object') || typeof k === 'function') {
        const t = twins.get(k);
        if (t && t.opts === optsKey(s) && !t.parts.includes(i)) {
          t.parts.push(i);
          t.whole = true;
          continue;
        }
        if (!t) {
          j.opts = optsKey(s);
          twins.set(k, j);
        }
      }
      jobs.push(j);
    }
  });
  if (whole)
    for (const s of S.sources(whole).map(XQ.prep)) {
      const all = B.parts.map((_, i) => i).filter(usable);
      if (s.part != null) {
        const f = S.matcher(s.part),
          i = all.find((i) => f(B.parts[i], i));
        if (i === undefined) {
          if (!B.parts.some((p, k) => f(p, k))) warn(`${model.name}: no part ${s.part}`);
          continue;
        }
        jobs.push({ src: s, parts: [i], name: B.parts[i].name });
        continue;
      }
      const f = S.matcher(s.parts),
        sel = all.filter((i) => f(B.parts[i], i) && (s.parts != null || !denseOf(i)));
      const others = B.parts
        .map((_, i) => i)
        .filter((i) => env.skip.has(i) && B.tris(i).length > 0 && f(B.parts[i], i));
      if (!sel.length) {
        if (!others.length && Array.isArray(s.parts) && !s.parts.length)
          warn(`${model.name}: a source covers no parts`);
        continue;
      }
      jobs.push({ src: s, parts: sel, others, whole: true, name: model.name || 'model' });
    }
  const trisOf = (parts) => {
    if (parts.length === 1) return B.tris(parts[0]);
    let n = 0;
    for (const p of parts) n += B.tris(p).length;
    const t = new Uint32Array(n);
    n = 0;
    for (const p of parts) {
      t.set(B.tris(p), n);
      n += B.tris(p).length;
    }
    return t;
  };
  const jobFor = (j, src, parts, team) => {
    const gname = B.parts[parts[0]].group || 'root',
      views = env.views(gname),
      tris = trisOf(parts);
    const job = {
      ...j,
      parts,
      B,
      store,
      units,
      env,
      broken,
      team,
      g: groupOf(parts[0]),
      groupOf,
      views,
      V: packViews(views),
      part: parts[0],
      covers: new Set(parts),
      multi: parts.length > 1,
      tris,
    };
    job.anchor = isAnchor(B, tris, !!src.add || (src.far === 'none' && tris.length <= 2));
    job.base = () => {
      if (!job._base) {
        job._base = baseMesh(B, job.tris);
        if (job.anchor) job._base.anchor = true;
      }
      return job._base;
    };
    job.around = env.around ? () => env.around(gname, views) : null;
    const p0 = B.parts[job.part];
    job.codeEdges = p0?.skin === 'tiles' || p0?.user?.[0] >>> 24 === 57;
    return job;
  };
  const gates = new Map();
  for (const j of jobs) {
    const s = j.src;
    if (s.group == null) continue;
    const g =
      gates.get(s.group) ||
      gates.set(s.group, { sph: [], reach: 0, bias: Infinity, views: new Set(), gen: false }).get(s.group);
    if (s.kind === 'build') g.gen = true;
    g.src ||= s;
    let b = null;
    try {
      b = guessBounds(s);
    } catch {}
    const T = trisOf(j.parts);
    if (!b && !isAnchor(B, T, !!s.add)) b = { sphere: trisSph(B, T) };
    if (b) g.sph.push(b.sphere);
    else g.reach = Infinity;
    g.reach = Math.max(
      g.reach,
      s.keep || cfg().cull === false || s.far === 'last' || belowOf(s)
        ? Infinity
        : Math.max(s.reach ?? s.farError ?? 0.02, s.farError ?? 0),
    );
    g.bias = Math.min(g.bias, s.bias > 0 ? +s.bias : 1);
    for (const i of j.parts) g.views.add(B.parts[i].group || 'root');
  }
  for (const g of gates.values()) {
    if (!g.gen || !g.sph.length) {
      g.on = true;
      continue;
    }
    const vs = [...g.views].flatMap((n) => env.views(n)),
      V = packViews(vs),
      sp = sphereUnion(g.sph),
      p = pix(V, ...sp);
    const team = S.teamOf(g.src, model, env.team),
      Z = zoomFor(g.src, team, vs),
      pg = Z.gen ? pixZ(V, Z.gen, ...sp) : p;
    g.on = coverAll() || g.reach === Infinity || (isFinite(pg) && g.reach / (pg * margin()) > cfg().error * g.bias);
    g.pixel = coverAll() ? Math.min(p, 0.0015) : isFinite(p) ? p : 0.0015;
    if (Z.gen || Z.keep) {
      const W = S.zoomOver(g.src, team, vs);
      g.zg = W.gen;
      g.zk = W.keep;
    }
  }
  for (const j of jobs) {
    const t0 = now(),
      src0 = j.src,
      team = S.teamOf(src0, model, env.team);
    if (!S.isOn(team)) continue;
    const gate = src0.group != null ? gates.get(src0.group) : null;
    if (gate && !gate.on) continue;
    const by = new Map();
    for (const i of j.parts) {
      const g = B.parts[i].group || 'root';
      (by.get(g) || by.set(g, []).get(g)).push(i);
    }
    const split = by.size > 1 || j.others?.length > 0;
    let job = jobFor(j, src0, j.parts, team);
    if (by.size > 1) {
      const vs = [...by.keys()].flatMap((g) => env.views(g));
      job.views = vs;
      job.V = packViews(vs);
    }
    const before = units.length;
    try {
      const w0 = LOD.warnings.length;
      const list = await S.resolve([src0], (s) => {
        const i = infoFor({ ...s, team }, job.base(), job.views, {
          budget: Math.min(lim(team, 4e5, 1e6), Math.max(2e4, env.left(team))),
          around: job.around,
        });
        if (i && gate?.pixel) {
          const zg = gate.zg || 1;
          i.pixel = gate.pixel / zg;
          i.edge = (gate.pixel / zg) * 4;
          i.near = (gate.pixel * 540) / (job.views[0]?.tanY || 0.45);
          if ('closePixel' in i) i.closePixel = gate.pixel / (gate.zk || 1);
        }
        return i;
      });
      if (src0.group != null && LOD.warnings.length > w0) broken.add(src0.group);
      for (const s of list.map(XQ.prep)) {
        const rec = {
          team: s.team || team,
          name: s.name || (j.whole ? j.name : `${model.name || ''}/${j.name}`.replace(/^\//, '')),
          kind: s.kind,
          half: 'core',
          stored: 0,
          bytes: 0,
          ms: 0,
          levels: 0,
          at: [0, 0, 0, 0],
        };
        if (!S.isOn(rec.team)) continue;
        if (s.shot != null) rec.shot = s.shot;
        const u0 = units.length,
          t1 = now();
        try {
          let pieces;
          if (!split) pieces = [[job, s]];
          else {
            const owner = splitter(B, [...by.values()], j.others || [], trisOf);
            pieces = [];
            let k = 0;
            for (const parts of by.values()) {
              const q = await owner(s, k++, job);
              if (q) pieces.push([jobFor({ ...j, name: j.name }, q, parts, team), q]);
            }
          }
          for (const [jb, q] of pieces) {
            const J = { ...jb, src: q, rec, team: rec.team, base: jb.base };
            if (jb === job && q !== src0 && !jb.anchor && (q.add || q.far === 'none') && isAnchor(B, jb.tris, true)) {
              J.anchor = true;
              J.base = () => {
                const b = jb.base();
                b.anchor = true;
                return b;
              };
            }
            const a0 = units.length;
            if (q.kind === 'instances') await field(J);
            else if (q.kind === 'chunks') await chunks(J);
            else if (q.bounds && normBounds(q.bounds))
              await chunks({ ...J, src: { ...q, kind: 'chunks', chunks: [q] } });
            else await single(J, q, J.tris, null);
            for (let i = a0; i < units.length; i++) units[i].g = J.g;
            {
              const xo = XQ.opts(q);
              if (xo) for (let i = a0; i < units.length; i++) units[i].o ||= xo;
            }
            if (q.group != null && !q.add && !J.multi && !J.anchor && (q.kind === 'chunks' || q.bounds))
              takeRest(J, units.slice(a0));
          }
        } catch (e) {
          if (s.group != null) broken.add(s.group);
          for (const u of units.splice(u0)) release(B, u);
          warn(`${rec.name} skipped`, e);
          continue;
        }
        const mine = units.slice(u0);
        if (!mine.length) continue;
        rec.ms = now() - (recs.length && before < u0 ? t1 : t0);
        for (const u of mine) {
          u.rec = rec;
          u.team = rec.team;
          rec.levels = Math.max(rec.levels, u.nLevels || 0);
        }
        rec.sph = sphereUnion(mine.map((u) => u.sph));
        rec.units = mine;
        recs.push(rec);
      }
    } catch (e) {
      if (src0.group != null) broken.add(src0.group);
      warn(`${model.name}/${j.name} skipped`, e);
    }
  }
  if (!units.some((u) => u.group != null)) return { B, store, units, recs };
  const tied = tie(B, units, broken);
  if (XQ.Q.on) XE.tied(tied, fit);
  for (const r of recs) r.units = [];
  for (const u of tied) {
    u.rec.units.push(u);
    u.rec.levels = Math.max(u.rec.levels, u.nLevels || 0);
  }
  return { B, store, units: tied, recs: recs.filter((r) => r.units.length) };
}
/*                                                                                                            */
function splitter(B, groups, others, trisOf) {
  const sets = others.length ? [...groups, others] : groups,
    of = new Map();
  sets.forEach((ps, k) => ps.forEach((p) => of.set(p, k)));
  let find = null,
    owner = null;
  const at = (x, y, z) => {
    if (!find) {
      const I = [];
      owner = [];
      sets.forEach((ps, k) => {
        const T = trisOf(ps),
          st = Math.max(1, Math.floor(T.length / 200000));
        for (let i = 0; i < T.length; i += st) {
          const t = T[i] * 3;
          I.push(B.M.indices[t], B.M.indices[t + 1], B.M.indices[t + 2]);
          owner.push(k);
        }
      });
      find = S.locator(B.M.positions, Uint32Array.from(I));
    }
    const o = find(x, y, z, hit);
    return o.tri < 0 ? 0 : owner[o.tri];
  };
  const hit = { tri: -1, b: [1, 0, 0], d: 0 };
  const cut = (m) => {
    if (m._cut) return m._cut;
    const P = m.positions,
      I = m.indices,
      per = sets.map(() => []);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      let k = m.partIds ? of.get(m.partIds[a]) : undefined;
      if (k === undefined)
        k = at(
          (P[a * 3] + P[b * 3] + P[c * 3]) / 3,
          (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3,
          (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3,
        );
      per[k].push(a, b, c);
    }
    const r = per.map((L) => (L.length ? { ...S.subset(m, Uint32Array.from(L)), error: m.error } : null));
    Object.defineProperty(m, '_cut', { value: r });
    return r;
  };
  const vote = (m) => {
    const n = sets.map(() => 0),
      st = Math.max(1, Math.floor(m.n / 50));
    for (let i = 0; i < m.n; i += st)
      n[
        (m.partIds && of.get(m.partIds[i])) ?? at(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2])
      ]++;
    return n.indexOf(Math.max(...n));
  };
  const memo = new Map();
  const once = (k, f) => (memo.has(k) ? memo.get(k) : (memo.set(k, f()), memo.get(k)));
  const share = async (s, k, job) => {
    if (s.kind === 'displace' || s.fromBase) return s;
    if (s.kind === 'build') {
      const r = await once(s, () =>
        S.resolve([s], (q) =>
          infoFor(q, job.base(), job.views, { budget: lim(job.team, 2e5, 1e6), around: job.around, team: job.team }),
        ),
      );
      const out = [];
      for (const q of r) {
        const x = await share(q, k, job);
        if (x) out.push(x);
      }
      return out.length === 1 ? out[0] : out.length ? { ...s, build: null, kind: 'chunks', chunks: out } : null;
    }
    if (s.kind === 'mesh') {
      const m = once(s, () => mesh(s.mesh));
      if (!m) return null;
      if (s.add) return once(m, () => vote(m)) === k ? s : null;
      const c = cut(m)[k];
      return c && { ...s, mesh: c };
    }
    if (s.kind === 'levels') {
      const L = once(s, () => levels(s));
      if (!L.length) return null;
      if (s.add) return once(L, () => vote(lead(L))) === k ? s : null;
      const c = L.map((l) => (l.empty ? l : cut(l)[k]));
      return c.some((q, i) => q && !L[i].empty)
        ? { ...s, levels: c.map((q, i) => q || { ...emptyBase(), error: L[i].error }) }
        : null;
    }
    if (s.kind === 'chunks') {
      const arr = Array.isArray(s.chunks) ? s.chunks : Object.values(s.chunks || {});
      const own = once(s.chunks, () =>
        arr.map((c) => {
          const b = normBounds(c.bounds) || guessBounds(c);
          return b ? at(b.sphere[0], b.sphere[1], b.sphere[2]) : -1;
        }),
      );
      const out = [];
      for (let i = 0; i < arr.length; i++) {
        if (own[i] === k) out.push(arr[i]);
        else if (own[i] < 0) {
          const c0 = once(arr[i], () => S.sources(arr[i])[0]);
          if (!c0) continue;
          const x = await share(c0, k, job);
          if (x) out.push(x);
        }
      }
      return out.length ? { ...s, chunks: out } : null;
    }
    if (s.kind === 'instances') {
      const I = s.instances,
        R = once(I, () => readList(I));
      if (!R.n) return null;
      const own = once(R, () =>
        Int32Array.from({ length: R.n }, (_, i) => at(R.M[i * 16 + 12], R.M[i * 16 + 13], R.M[i * 16 + 14])),
      );
      const keep = [];
      for (let i = 0; i < R.n; i++) if (own[i] === k) keep.push(i);
      if (!keep.length) return null;
      const pick = (A, w, C = Float32Array) => {
        if (!A) return null;
        const o = new C(keep.length * w);
        keep.forEach((i, q) => {
          for (let c = 0; c < w; c++) o[q * w + c] = A[i * w + c];
        });
        return o;
      };
      const sub = {
        n: keep.length,
        shape: pick(R.shape, 1, Uint32Array),
        M: pick(R.M, 16),
        uv: pick(R.uv, 6),
        edge: pick(R.edge, 1),
        ao: pick(R.ao, 1),
        data: pick(R.data, 4),
        region: R.region ? keep.map((i) => R.region[i]) : null,
      };
      return { ...s, instances: { ...I, _read: sub } };
    }
    return null;
  };
  return share;
}
/*                                                    */
function guessBounds(s, depth = 0) {
  if (!s || typeof s !== 'object' || depth > 4) return null;
  const b = normBounds(s.bounds);
  if (b) return b;
  if (Array.isArray(s)) return guessBounds(s[0], depth + 1);
  if (s.levels) return guessBounds(s.levels[0], depth + 1);
  if (s.chunks) {
    const L = (Array.isArray(s.chunks) ? s.chunks : Object.values(s.chunks))
      .map((c) => guessBounds(c, depth + 1))
      .filter(Boolean);
    return L.length ? normBounds(sphereUnion(L.map((q) => q.sphere))) : null;
  }
  if (s.instances) {
    const R = readList(s.instances);
    if (!R.n) return null;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < R.n; i++)
      for (let k = 0; k < 3; k++) {
        const v = R.M[i * 16 + 12 + k];
        lo[k] = Math.min(lo[k], v);
        hi[k] = Math.max(hi[k], v);
      }
    return normBounds({ min: lo, max: hi });
  }
  const g = s.mesh || s.proxy || s;
  if (g.positions || (g.v && g.i) || g.mesh) {
    const m = S.toMesh(g.mesh?.v ? g.mesh : g);
    if (m?.indices.length) return { ...boxOf(m.positions, m.indices), box: true };
  }
  return null;
}
function release(B, u) {
  if (u.claim) for (const t of u.claim) B.owner[t] = -1;
}
function claim(J, tris) {
  const out = [];
  for (const t of tris)
    if (J.B.owner[t] < 0) {
      J.B.owner[t] = 1;
      out.push(t);
    }
  return Uint32Array.from(out);
}

function common(J, s) {
  return { bias: s.bias > 0 ? +s.bias : 1, shadow: s.shadow || 'coarse', group: s.group ?? null, add: !!s.add };
}
const standIn = (J) => J.team === 'surface';
async function single(J, s, tris, chunk) {
  const add = !!s.add,
    team = J.team || 'owner';
  const free = add ? tris : tris.filter((t) => J.B.owner[t] < 0);
  const base = J.anchor
    ? J.base()
    : chunk
      ? (chunk.base ||= baseMesh(J.B, free))
      : free.length === J.tris.length
        ? J.base()
        : baseMesh(J.B, free);
  const xf = XQ.fresh(s);
  if (xf && XE.single(J, s, free, base, chunk)) return;
  const proxy = chunk?.proxy ? mesh(chunk.proxy) : s.proxy ? mesh(s.proxy) : null;
  const Z = zoomFor(s, team, J.views || []),
    below = belowOf(s),
    pin = s.pin ?? s.displace?.pin;
  const bq = S.bakeOf ? S.bakeOf(s.bake ?? s.displace?.bake) : null;
  const prep = (m) =>
    m.ao || !real(base)?.ao
      ? m
      : {
          ...m,
          ao: dress({ ...m, uvs: m.uvs || EMPTYF, edges: m.edges || EMPTYF }, base, { ...J, multi: false, src: s }).m
            .ao,
        };
  let dense = null;
  if (s.fromBase) {
    if (!real(base)) return;
    dense = {
      positions: base.positions,
      normals: base.normals,
      uvs: base.uvs,
      edges: base.edges,
      ao: base.ao,
      mask: null,
      partIds: J.multi ? base.pid : null,
      indices: base.indices,
      n: base.n,
    };
  }
  if (s.kind === 'displace') {
    const d = s.displace;
    if (!real(base)) return;
    let edge = d.edge;
    if (edge == null) {
      const bb = boxOf(base.positions),
        p = pixZ(J.V, Z.gen, ...bb.sphere);
      if (!isFinite(p) && !coverAll() && s.group == null && !s.keep) return;
      if (!isFinite(p) && s.group != null) edge = 0.006;
      const V = J.V,
        r = Math.max(0.1, bb.sphere[3] * 0.2);
      if (xf) {
        const V2 = J.V,
          lo = 0.00025,
          r2 = r;
        edge = coverAll()
          ? 3 * Math.min(p, 0.0015)
          : bb.sphere[3] > 0.5
            ? (x, y, z) => {
                const q = pixZ(V2, Z.gen, x, y, z, r2);
                return q > 0.012 ? Infinity : Math.max(q * 3, lo);
              }
            : Math.max(p * 3, lo);
      } else if (coverAll()) edge = 4 * Math.min(p, 0.0015);
      else if (bb.sphere[3] > 1.5)
        edge = Z.gen
          ? (x, y, z) => {
              const q = pixZ(V, Z.gen, x, y, z, r);
              return q > 0.012 ? Infinity : Math.max(q * 4, 0.001);
            }
          : (x, y, z) => {
              const q = pix(V, x, y, z, r);
              return q > 0.012 ? Infinity : Math.max(q * 4, 0.001);
            };
      else edge = Math.max(p * 4, 0.001);
    }
    const top = lim(team, 6e5, 1.5e6);
    const cap = Math.max(
      1000,
      Math.min(
        XQ.Q.on ? Math.min(8e6, s.maxTriangles || d.maxTriangles || 4e6) : s.maxTriangles || d.maxTriangles || top,
        J.env.left(J.team) * 0.6 || 1e5,
      ),
    );
    const src = J.multi ? { ...base, partIds: base.pid } : base;
    const dk = typeof edge === 'number' ? dispKey(d) : null,
      key =
        dk == null
          ? null
          : dk +
            '|' +
            edge +
            '|' +
            (s.maxTriangles || d.maxTriangles || top) +
            '|' +
            flatOf(s) +
            '|' +
            meshHash(src) +
            optKey(s);
    if (key && dispCache.has(key)) {
      dense = dispCache.get(key);
      reuse.hits++;
    } else {
      const q = { ...wrapped(d), edge, maxTriangles: cap };
      if (d.layers) q.layers = d.layers.map(wrapped);
      dense = S.displace(src, q, { edge, maxTriangles: cap, flat: flatOf(s), ...(pin ? { pin } : {}) });
      if (pin && d.smooth && dense.pinned) unsmooth(dense, src);
      if (J.multi) dense.partIds = Uint32Array.from(dense.partIds);
      if (key) {
        dense.key = 'd' + key;
        dispCache.set(key, dense);
      }
    }
  }
  let far = below ? 'last' : s.far || (add ? 'none' : 'base');
  let L = null,
    first,
    hide = false;
  const grouped = s.group != null;
  let sun = null;
  const sunAt = (m) => (sun ||= viewSun(J.views || [], boxOf(m.positions, m.indices).sphere));
  const lo = { team, base: real(base) && !add ? base.indices.length / 3 : 0 };
  if (pin) {
    const sc = J.views?.[0]?.scale || 1;
    if (Math.abs(sc - 1) > 0.01) lo.gap = PIN_GAP / sc;
  }
  if (bq) {
    lo.bake = (A) => {
      const f = lead(A);
      return f && !f.empty ? bakeLevels(A, bq, sunAt(f), prep) : A;
    };
    lo.bakeKey = 'b' + (viewSun(J.views || []) || []).join() + (real(base) ? base.n + ':' + base.tri[0] : '');
  }
  if (dense) first = dense;
  else if (s.kind === 'levels') {
    L = levels(s, null, lo);
    first = L.length ? lead(L) : null;
    if (xf && first && grouped) L = XE.grouped(J, s, L, base);
  } else first = mesh(s.mesh);
  if (grouped && !add && !dense && real(base)) {
    if (!first) hide = s.kind === 'levels' || !!s.hide;
    else if (first.indices.length <= 6 && (!L || L.length === 1))
      hide = boxOf(first.positions, first.indices).sphere[3] < 1e-4;
    if (hide) {
      L = [{ ...emptyBase(), error: 0, empty: true }];
      first = base;
      far = 'base';
    }
  }
  if (!first) return;
  if (xf) {
    if (L) {
      L = XQ.measure(L, s.measure ?? true);
      if (s.normals === 'derive') L = L.map((l) => (l.empty ? l : XQ.derive(l)));
    } else if (s.normals === 'derive') dense = XQ.derive(first);
    if (L || dense) first = L ? lead(L) : dense;
  }
  const nT = first.indices.length / 3;
  const u = { type: 'chain', ...common(J, s), farMode: far };
  const bb = boxOf(first.positions, first.indices);
  const cluster = xf
    ? XE.clusters(J, s, nT, bb.sphere[3])
    : s.kind !== 'levels' &&
      !grouped &&
      !s.hold &&
      !s.fromBase &&
      !pin &&
      (s.reduce === 'clusters' || (s.reduce !== 'levels' && nT > 20000 && bb.sphere[3] > 1.5)) &&
      J.env.clusters;
  u.sph = bb.sphere;
  u.pix = pix(J.V, ...u.sph);
  u.rank = isFinite(u.pix) ? u.pix : 1 + pixAny(J.V, ...u.sph);
  const farBase = proxy || (add ? null : real(base));
  const trim = !grouped && trims(J, s);
  const unit = margin() * cfg().error * u.bias * (xf ? 0.5 : 1);
  const k = Z.gen ? 1 / (pixZ(J.V, Z.gen, ...u.sph) * unit) : 1 / (u.pix * unit);
  const kk = (Z.keep ? 1 / (pixZ(J.V, Z.keep, ...u.sph) * unit) : k) * (XQ.Q.on && !xf && !Z.keep ? 2 : 1);
  const light = (m) => (bq ? baked(prep(m), bq, (sun ||= viewSun(J.views || [], bb.sphere))) : m);
  if (cluster) {
    if (trim && far !== 'last' && (farBase || far === 'none')) {
      if (!proxy && (!isFinite(u.pix) || (s.farError ?? Infinity) * k <= 1)) return;
    }
    const D = dress(light(first), base, { ...J, src: s });
    const m = typeof D.pid === 'number' ? D.m : { ...D.m, partIds: D.pid };
    const toBase = far === 'base' && farBase,
      nb = toBase ? farBase.indices.length / 3 : 0;
    let maxLevels = 16;
    if (nb) maxLevels = Math.max(1, Math.floor(Math.log2(nT / nb)));
    const kp = keeps(s, team);
    const hk =
      (first.key && !bq ? first.key : m.key && bq ? m.key : meshHash(m)) +
      '|' +
      maxLevels +
      flatOf(s) +
      !!s.keepSmall +
      (s.aoWeight ?? '') +
      (typeof D.pid === 'number' ? '' : hashOf([D.pid])) +
      (kp ? '|p' + team : '') +
      optKey(s);
    let h0 = hierCache.get(hk);
    if (h0) reuse.hits++;
    else {
      h0 = buildHierarchy(
        { positions: m.positions, indices: m.indices },
        S.reduceOpts(m, redSrc(s, team), { maxLevels, ...(xf ? { clusterSize: s.clusterSize || 256 } : {}) }),
      );
      aoHierarchy(m, h0, aoWatch(m, s));
      if (xf && s.measure !== false) XQ.measureH(m, h0);
      hierCache.set(hk, h0);
    }
    const data = h0.data.slice(),
      h = { ...h0, data, u32: new Uint32Array(data.buffer) };
    let top = 0;
    for (let i = 0; i < h.count; i++) top = Math.max(top, h.data[i * 16 + 12]);
    const F = farFor(
      J,
      s,
      far,
      [
        { ...first, error: 0 },
        { error: top, indices: first.indices, positions: first.positions },
      ],
      farBase,
      chunk,
      bb,
      true,
    );
    if (trim && !proxy && F.far !== 'last' && F.farError * k <= 1) return;
    Object.assign(u, {
      type: 'cluster',
      h,
      D,
      farMode: F.far,
      farError: F.farError,
      nLevels: h.levels.length,
      errors: [0, top],
    });
    if (xf) {
      u.cost = h.indices.length / 3;
      if (s.hold) {
        u.hold = holdOf(J.views || [], u.sph, s.hold);
        u.hv = [];
        for (const v of J.views || [])
          if (!v.extra && v.shotIndex != null && u.hold[v.shotIndex])
            (u.hv[v.shotIndex] ||= []).push({ eye: v.pos, ppu: 540 / v.tanY / S.shotError(v.shot) });
      }
    }
    u.cost = h.indices.length / 3;
  } else {
    const auto = !L,
      nb = auto && far === 'base' && farBase ? farBase.indices.length / 3 : 0;
    const floor = nb ? Math.min(1, Math.ceil((nb / nT) * 0.9 * 50) / 50) : 0;
    L ||= levels(s, bq ? light(first) : dense, { auto: true, floor, ...lo });
    if (!L.length) return;
    const F = farFor(J, s, far, L, farBase, chunk, bb, auto),
      A = pin ? L.pinArea : null;
    if (auto && F.far === 'base') {
      let n = L.length;
      while (n > 1 && L[n - 1].error >= F.farError) n--;
      if (n < L.length) L = L.slice(0, n);
    }
    u.pinArea = A || null;
    Object.assign(u, {
      L,
      farMode: F.far,
      farError: F.farError,
      nLevels: L.length,
      errors: L.map((l) => l.error),
      first: 0,
    });
    u.cost = L.reduce((a, l) => a + l.indices.length / 3, 0);
    if (trim) {
      if (u.farMode !== 'last' && (!isFinite(u.pix) || u.farError * k <= 1)) {
        if (!proxy) return;
        u.first = L.length;
      } else {
        let l = 0;
        while (l + 1 < L.length && u.errors[l + 1] * kk <= 1) l++;
        u.first = l;
      }
    }
    if (A && u.farMode === 'base' && !pinHolds(A, farBase)) {
      u.stays = true;
      if (!grouped) {
        u.farMode = 'last';
        u.farError = Infinity;
      }
    }
    u.pinArea = null;
    if (s.maxTriangles && !dense && !grouped && u.first < L.length)
      while (u.first < L.length - 1 && costOf(u) > s.maxTriangles) u.first++;
  }
  u.claim = add ? EMPTY : claim(J, free);
  if (!add && !u.claim.length && !proxy) {
    if (tris.length) return;
  }
  u.farTris = u.farMode === 'base' && !proxy ? u.claim : EMPTY;
  u.baseTris = u.claim;
  if (proxy && u.farMode !== 'none' && !(u.stays && !grouped)) u.proxyMesh = proxy;
  if (u.farTris.length && real(base)) u.sph = sphereUnion([u.sph, boxOf(base.positions).sphere]);
  else if (proxy) u.sph = sphereUnion([u.sph, boxOf(proxy.positions).sphere]);
  u.sel = u.sph;
  if (s.hold) {
    u.hold = holdOf(J.views || [], u.sel, s.hold);
    if (typeof s.hold === 'object') u.holdIn = s.hold;
  }
  u.emit = () => emitChain(J, s, u, base);
  if (!J.multi) u.part = J.part;
  if (grouped)
    Object.assign(u, {
      hide,
      trim: trims(J, s),
      V: J.V,
      Z,
      given: s.farError != null,
      J,
      src: below ? { ...s, far: 'last' } : s,
      under: base,
    });
  J.units.push(u);
}
const costOf = (u) => {
  if (u.type === 'cluster') return u.cost;
  let c = 0;
  for (let l = u.first; l < u.L.length; l++) if (!u.L[l].page) c += u.L[l].indices.length / 3;
  return c;
};
/*                                                                      */
function gap(fine, base, bb, samples) {
  const find = finder(base),
    o = { tri: -1, b: [0, 0, 0], d: 0 },
    P = fine.positions,
    I = fine.indices,
    T = I.length / 3,
    st = Math.max(1, Math.floor(T / samples)),
    ds = [];
  for (let t = 0; t < T; t += st) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    ds.push(
      find((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, o).d,
    );
  }
  const q = (A, f) => {
    A.sort((x, y) => x - y);
    return A[Math.min(A.length - 1, Math.floor(A.length * f))] || 0;
  };
  const one = q(ds, 0.95);
  const back = S.locator(P, I),
    Q = base.positions,
    K = base.indices,
    T2 = K.length / 3,
    st2 = Math.max(1, Math.floor(T2 / samples)),
    d2 = [],
    pad = Math.max(one, 0.002);
  for (let t = 0; t < T2; t += st2) {
    const a = K[t * 3] * 3,
      b = K[t * 3 + 1] * 3,
      c = K[t * 3 + 2] * 3,
      x = (Q[a] + Q[b] + Q[c]) / 3,
      y = (Q[a + 1] + Q[b + 1] + Q[c + 1]) / 3,
      z = (Q[a + 2] + Q[b + 2] + Q[c + 2]) / 3;
    if (
      x < bb.min[0] - pad ||
      x > bb.max[0] + pad ||
      y < bb.min[1] - pad ||
      y > bb.max[1] + pad ||
      z < bb.min[2] - pad ||
      z > bb.max[2] + pad
    )
      continue;
    d2.push(back(x, y, z, o).d);
  }
  return Math.max(one, d2.length > 8 ? q(d2, 0.9) : 0);
}
function farFor(J, s, far, L, base, chunk, bb, auto = false) {
  const last = L[L.length - 1].error,
    F0 = lead(L);
  if (far === 'last') return { far, farError: Infinity };
  let e = s.farError;
  if (e == null) {
    if (far !== 'none' && !(base && base.indices.length)) return { far: 'last', farError: Infinity };
    if (standIn(J))
      e = s.reach ?? (F0.depth != null ? 0.004 : L.length > 1 ? Math.max(0.001, (last || 0.001) * 2) : 0.003);
    else if (F0.depth != null && far !== 'none') e = Math.max(F0.depth * 0.7, 1e-5);
    else if (far === 'none') {
      const ext = [0, 1, 2].map((k) => bb.max[k] - bb.min[k]).sort((a, c) => a - c);
      e = Math.max(last * 2, s.reach || Math.min(ext[0] || ext[1], 0.01), 0.001);
    } else e = Math.max(gap(F0, base, bb, chunk ? 200 : 800), 0.0005);
    e = auto && far === 'base' && !standIn(J) ? Math.max(e, Math.min(last * 1.25, e * 1.5)) : Math.max(e, last);
  }
  return { far, farError: e };
}
function emitChain(J, s, u, base) {
  const st = J.store,
    pad = s.data ? J.env.data(s.data) : 0;
  if (u.type === 'cluster') {
    const o = st.put(u.D.m, u.D.pid, J.groupOf, pad);
    u.h.indices = shift(u.h.indices, o);
    u.stored = u.h.indices.length / 3;
    u.bytes = u.D.m.n * 44 + u.h.indices.length * 4;
    u.D = null;
  } else {
    const seen = new Map();
    u.lv = [];
    u.stored = 0;
    u.bytes = 0;
    const xL = u.L;
    for (let l = 0; l < u.L.length; l++) {
      if (l < u.first) {
        u.lv.push(null);
        continue;
      }
      const m = u.L[l];
      if (m.empty || m.page || u.hide) {
        u.lv.push(EMPTY);
        continue;
      }
      let o = seen.get(m.positions);
      if (o === undefined) {
        const D = dress(m, base, { ...J, src: s });
        o = st.put(D.m, D.pid, J.groupOf, pad);
        seen.set(m.positions, o);
        u.bytes += m.n * 44;
      }
      u.lv.push(shift(m.indices, o));
      u.stored += m.indices.length / 3;
      u.bytes += m.indices.length * 4;
    }
    try {
      XE.after(J, s, u, base, xL);
    } catch (e) {
      warn('cells skipped', e);
    }
    u.L = null;
  }
  if (u.proxyMesh) {
    const D = dress(u.proxyMesh, base, { ...J, src: s });
    u.proxy = shift(D.m.indices, st.put(D.m, D.pid, J.groupOf, pad));
    u.bytes += D.m.n * 44 + D.m.indices.length * 4;
    u.proxyMesh = null;
  }
}

async function chunks(J) {
  const s0 = J.src,
    { chunks: list, kind, ...outer } = s0,
    add = !!s0.add;
  const C = centres(J.B),
    tris = J.tris;
  let grid = null;
  const index = () => {
    if (grid) return grid;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris)
      for (let k = 0; k < 3; k++) {
        const v = C[t * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3),
      cs = Math.max(ext / 64, 0.05),
      cells = new Map();
    const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
    const ci = (v, k) => Math.floor((v - lo[k]) / cs);
    for (const t of tris) {
      const q = key(ci(C[t * 3], 0), ci(C[t * 3 + 1], 1), ci(C[t * 3 + 2], 2));
      let a = cells.get(q);
      if (!a) cells.set(q, (a = []));
      a.push(t);
    }
    return (grid = (b) => {
      const out = [],
        pad = b.box ? Math.max(1e-3, b.sphere[3] * 0.01) : 0;
      const a = [0, 1, 2].map((k) => Math.max(0, ci(b.min[k] - pad, k))),
        z = [0, 1, 2].map((k) => Math.min(ci(hi[k], k), ci(b.max[k] + pad, k)));
      const inside = (t) => {
        const x = C[t * 3],
          y = C[t * 3 + 1],
          w = C[t * 3 + 2];
        return b.box
          ? x >= b.min[0] - pad &&
              x <= b.max[0] + pad &&
              y >= b.min[1] - pad &&
              y <= b.max[1] + pad &&
              w >= b.min[2] - pad &&
              w <= b.max[2] + pad
          : Math.hypot(x - b.sphere[0], y - b.sphere[1], w - b.sphere[2]) <= b.sphere[3];
      };
      const ncell = Math.max(0, z[0] - a[0] + 1) * Math.max(0, z[1] - a[1] + 1) * Math.max(0, z[2] - a[2] + 1);
      if (ncell > cells.size) {
        for (const t of tris) if (inside(t)) out.push(t);
      } else
        for (let x = a[0]; x <= z[0]; x++)
          for (let y = a[1]; y <= z[1]; y++)
            for (let w = a[2]; w <= z[2]; w++) {
              const c = cells.get(key(x, y, w));
              if (c) for (const t of c) if (inside(t)) out.push(t);
            }
      return Uint32Array.from(out);
    });
  };
  const arr = Array.isArray(list) ? list : Object.values(list || {});
  const budget = Math.max(
    5000,
    Math.min(lim(J.team, 2e5, 5e5), J.env.left(J.team) / Math.max(1, Math.min(arr.length, 20))),
  );
  let failed = 0;
  const start = J.units.length;
  for (const c of arr) {
    const u0 = J.units.length;
    try {
      const [c0] = S.sources(c);
      if (!c0) continue;
      const src = { ...outer, maxTriangles: undefined, ...c0 };
      let b = normBounds(c.bounds);
      const chunk = { proxy: c.proxy || null, base: null };
      let got = null;
      const pick = () => (got ||= b && !J.anchor ? index()(b) : EMPTY);
      const res = await S.resolve([src], (q) => {
        const own = J.anchor ? null : real(J.base());
        const bb = b || (own ? (J.box ||= boxOf(own.positions)) : null);
        const qq =
          q.keep || cfg().cull === false || q.group != null || (belowOf(q) && q.reach == null)
            ? { ...q, reach: Infinity }
            : standIn(J)
              ? { ...q, reach: (q.reach ?? q.farError ?? 0.02) / margin() }
              : q;
        const info = bb
          ? S.buildInfo(qq.team ? qq : { ...qq, team: J.team }, null, J.views, { bounds: bb, budget })
          : infoFor(q, null, J.views, { budget, around: J.around, team: J.team });
        if (!info) return null;
        if (!own) {
          info.base = handOver(null);
          return info;
        }
        if (!b) {
          info.base = handOver(own);
          return info;
        }
        const t = pick();
        chunk.base = baseMesh(J.B, q.add ? t : t.filter((i) => J.B.owner[i] < 0));
        info.base = handOver(real(chunk.base) || own);
        return info;
      });
      for (const r of res.map(XQ.prep)) {
        if (r.kind === 'instances') {
          await field({ ...J, src: r });
          continue;
        }
        if (r.kind === 'chunks') {
          await chunks({ ...J, src: r });
          continue;
        }
        if (!b) {
          const g =
            r.kind === 'levels'
              ? Array.from(r.levels).find((l) => l && (l.i?.length || l.indices?.length || l.mesh))
              : r.kind === 'mesh'
                ? r.mesh
                : chunk.proxy;
          const m = g && mesh(g, false);
          if (m) {
            b = { ...boxOf(m.positions, m.indices), box: true };
            got = null;
            chunk.base = null;
          } else b = { ...boxOf(J.base().positions), box: true };
        }
        chunk.b = b;
        const xu = J.units.length;
        if (r.add && r.kind !== 'displace') {
          chunk.base = null;
          await single(J, r, pick(), chunk);
        } else await single(J, r, J.anchor ? J.tris : pick(), chunk);
        {
          const xo = XQ.opts(r);
          if (xo) for (let i = xu; i < J.units.length; i++) J.units[i].o ||= xo;
        }
      }
    } catch (e) {
      for (const u of J.units.splice(u0)) release(J.B, u);
      const g = c?.group ?? s0.group;
      if (g != null) J.broken.add(g);
      if (!failed++) warn(`${J.rec.name}: chunk skipped`, e);
    }
  }
  if (s0.maxTriangles && s0.group == null) fit(J.units.slice(start), s0.maxTriangles);
}

function readList(I) {
  if (I._read) return I._read;
  const L = I.list;
  if (L) {
    const n = L.length,
      o = {
        n,
        shape: new Uint32Array(n),
        M: new Float32Array(n * 16),
        uv: null,
        edge: null,
        ao: null,
        data: null,
        region: null,
      };
    for (let i = 0; i < n; i++) {
      const e = L[i];
      o.shape[i] = e.shape | 0;
      const m = e.matrix || e.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      for (let k = 0; k < 16; k++) o.M[i * 16 + k] = m[k];
      if (e.uvOffset || e.uvMap) {
        if (!o.uv) {
          o.uv = new Float32Array(n * 6);
          for (let j = 0; j < n; j++) {
            o.uv[j * 6] = 1;
            o.uv[j * 6 + 3] = 1;
          }
        }
        const w = i * 6;
        if (e.uvMap) for (let k = 0; k < 6; k++) o.uv[w + k] = e.uvMap[k];
        if (e.uvOffset) {
          o.uv[w + 4] += e.uvOffset[0];
          o.uv[w + 5] += e.uvOffset[1];
        }
      }
      if (e.edge != null) (o.edge ||= new Float32Array(n).fill(NaN))[i] = e.edge;
      if (e.ao != null) (o.ao ||= new Float32Array(n).fill(1))[i] = e.ao;
      if (e.data) {
        o.data ||= new Float32Array(n * 4);
        for (let k = 0; k < 4; k++) o.data[i * 4 + k] = e.data[k] || 0;
      }
      if (e.region != null) (o.region ||= new Array(n).fill(null))[i] = e.region;
    }
    return o;
  }
  const M = I.matrix || I.matrices;
  if (!M) return { n: 0 };
  const n = Math.floor(M.length / 16),
    f = (a, s) => (a && a.length >= n * s ? (a instanceof Float32Array ? a : Float32Array.from(a)) : null);
  const o = {
    n,
    shape:
      I.shape && I.shape.length >= n ? I.shape : new Uint32Array(n).fill(typeof I.shape === 'number' ? I.shape : 0),
    M: f(M, 16),
    uv: null,
    edge: f(I.edge, 1),
    ao: f(I.ao, 1),
    data: f(I.data, 4),
    region: I.region && I.region.length >= n ? I.region : null,
  };
  const off = f(I.uvOffset, 2),
    map = f(I.uvMap, 6);
  if (off || map) {
    o.uv = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const w = i * 6;
      if (map) o.uv.set(map.subarray(w, w + 6), w);
      else {
        o.uv[w] = 1;
        o.uv[w + 3] = 1;
      }
      if (off) {
        o.uv[w + 4] += off[i * 2];
        o.uv[w + 5] += off[i * 2 + 1];
      }
    }
  }
  return o;
}
async function shapeOf(sh, src, J) {
  let [s] = S.sources(sh);
  if (!s) return null;
  if (s.kind === 'build')
    [s] = await S.resolve([s], (q) => infoFor(q, null, J.views, { budget: 2e4, around: J.around, team: J.team }));
  if (!s || s.fromBase) return null;
  const o = { flat: s.flat ?? src.flat, keepSmall: s.keepSmall ?? src.keepSmall, aoWeight: src.aoWeight, ...s };
  for (const k of ['preserve', 'below', 'bake']) if (o[k] === undefined && src[k] !== undefined) o[k] = src[k];
  const bq = S.bakeOf ? S.bakeOf(o.bake) : null,
    lo = { team: J.team || 'owner' };
  if (bq) {
    lo.bake = (A) => bakeLevels(A, bq, null);
    lo.bakeKey = 'b';
  }
  const pre = bq && s.kind === 'mesh' ? mesh(o.mesh) : null;
  const bare = !!bq && !(pre ? pre.ao : s.kind === 'levels' && mesh(Array.from(s.levels).find(Boolean))?.ao);
  const L =
    s.kind === 'levels'
      ? levels(o, null, lo)
      : s.kind === 'mesh'
        ? levels(o, pre && baked(pre, bq, null), { auto: true, ...lo })
        : [];
  if (!L.length) return null;
  const F0 = lead(L),
    bb = boxOf(F0.positions, F0.indices);
  return { L, errors: L.map((l) => l.error), sph: bb.sphere, box: bb, bias: s.bias, bare };
}
/*                                                                                                      */
function hullOf(sh) {
  if (sh.hull) return sh.hull;
  const ext = [0, 1, 2].map((c) => sh.box.max[c] - sh.box.min[c]),
    ax = [0, 1, 2].sort((a, b) => ext[b] - ext[a]),
    E = new Float64Array(72);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    E[k * 3] = Math.cos(a);
    E[k * 3 + 1] = Math.sin(a);
    E[k * 3 + 2] = -Infinity;
  }
  const seen = new Set();
  for (const m of sh.L) {
    if (m.empty || seen.has(m.positions)) continue;
    seen.add(m.positions);
    const P = m.positions,
      used = new Uint8Array(m.n);
    for (let i = 0; i < m.indices.length; i++) {
      const v = m.indices[i];
      if (used[v]) continue;
      used[v] = 1;
      const x = P[v * 3 + ax[0]],
        y = P[v * 3 + ax[1]];
      for (let k = 0; k < 72; k += 3) {
        const d = x * E[k] + y * E[k + 1];
        if (d > E[k + 2]) E[k + 2] = d;
      }
    }
  }
  return (sh.hull = { ax, E, size: ext[ax[0]], pad: ext[ax[0]] * 0.03 });
}
/*                                                                           */
function expand(st, m, used, i, R, xf) {
  const M = R.M,
    k = i * 16,
    n = used ? used.length : m.n,
    o = st.take(n),
    P = st.P,
    U = st.U,
    F = st.F;
  const a = M[k],
    b = M[k + 1],
    c = M[k + 2],
    d = M[k + 4],
    e = M[k + 5],
    f = M[k + 6],
    g = M[k + 8],
    h = M[k + 9],
    q = M[k + 10],
    tx = M[k + 12],
    ty = M[k + 13],
    tz = M[k + 14];
  let n0 = e * q - f * h,
    n1 = f * g - d * q,
    n2 = d * h - e * g,
    n3 = h * c - q * b,
    n4 = q * a - g * c,
    n5 = g * b - h * a,
    n6 = b * f - c * e,
    n7 = c * d - a * f,
    n8 = a * e - b * d;
  if (a * n0 + b * n1 + c * n2 < 0) {
    n0 = -n0;
    n1 = -n1;
    n2 = -n2;
    n3 = -n3;
    n4 = -n4;
    n5 = -n5;
    n6 = -n6;
    n7 = -n7;
    n8 = -n8;
  }
  const uv = xf.uv,
    ua = uv[0],
    ub = uv[1],
    uc = uv[2],
    ud = uv[3],
    ue = uv[4],
    uf = uv[5];
  const sp = m.positions,
    sn = m.normals,
    su = xf.src || m.uvs,
    se = m.edges,
    sa = m.ao;
  const E = xf.edge,
    hasE = E === E,
    A = xf.ao,
    part = xf.part,
    grp = xf.grp,
    pad = xf.pad;
  for (let j = 0; j < n; j++) {
    const v = used ? used[j] : j,
      x = sp[v * 3],
      y = sp[v * 3 + 1],
      z = sp[v * 3 + 2],
      w = (o + j) * 8,
      p = (o + j) * 3;
    P[p] = a * x + d * y + g * z + tx;
    P[p + 1] = b * x + e * y + h * z + ty;
    P[p + 2] = c * x + f * y + q * z + tz;
    const nx = sn[v * 3],
      ny = sn[v * 3 + 1],
      nz = sn[v * 3 + 2];
    U[w + 3] = oct(n0 * nx + n3 * ny + n6 * nz, n1 * nx + n4 * ny + n7 * nz, n2 * nx + n5 * ny + n8 * nz);
    if (su) {
      const s = su[v * 2],
        t = su[v * 2 + 1];
      F[w] = ua * s + ub * t + ue;
      F[w + 1] = uc * s + ud * t + uf;
    } else {
      F[w] = ue;
      F[w + 1] = uf;
    }
    F[w + 2] = hasE ? E : se ? se[v] : 100;
    U[w + 4] = part;
    U[w + 5] = 0;
    U[w + 6] = aoq((sa ? sa[v] : 1) * A, grp);
    U[w + 7] = pad;
  }
  return o;
}
const det = (M, k) =>
  M[k] * (M[k + 5] * M[k + 10] - M[k + 9] * M[k + 6]) -
  M[k + 4] * (M[k + 1] * M[k + 10] - M[k + 9] * M[k + 2]) +
  M[k + 8] * (M[k + 1] * M[k + 6] - M[k + 5] * M[k + 2]);
/*                                                                                      */
function layout(sh, first) {
  sh.lay ||= [];
  if (sh.lay[first]) return sh.lay[first];
  const groups = [],
    by = new Map(),
    lv = [];
  for (let l = first; l < sh.L.length; l++) {
    const m = sh.L[l];
    if (m.empty) {
      lv[l] = { G: { at: 0 }, I: EMPTY };
      continue;
    }
    let G = by.get(m.positions);
    if (!G) {
      G = { m, map: new Int32Array(m.n).fill(-1), used: [], at: 0 };
      by.set(m.positions, G);
      groups.push(G);
    }
    const I = new Uint32Array(m.indices.length);
    for (let i = 0; i < I.length; i++) {
      const v = m.indices[i];
      if (G.map[v] < 0) {
        G.map[v] = G.used.length;
        G.used.push(v);
      }
      I[i] = G.map[v];
    }
    lv[l] = { G, I };
  }
  let nv = 0;
  for (const G of groups) {
    G.at = nv;
    nv += G.used.length;
    G.used = Uint32Array.from(G.used);
    G.map = null;
  }
  for (let l = first; l < sh.L.length; l++) if (lv[l].G.at) lv[l].I = shift(lv[l].I, lv[l].G.at);
  return (sh.lay[first] = { groups, lv: lv.map((x) => x && x.I), nv });
}
async function field(J) {
  const s = J.src,
    I = s.instances,
    R = readList(I);
  if (!R.n) return;
  const shapes = [];
  for (const sh of I.shapes || [I.shape || I.mesh || I.levels]) shapes.push(await shapeOf(sh, s, J));
  if (!shapes.some(Boolean)) return;
  const n = R.n,
    M = R.M,
    C4 = new Float32Array(n * 4),
    SC = new Float32Array(n);
  let rsum = 0,
    live = 0;
  for (let i = 0; i < n; i++) {
    const sh = shapes[R.shape[i]];
    if (!sh) {
      SC[i] = -1;
      continue;
    }
    const k = i * 16,
      [x, y, z, r] = sh.sph;
    const s0 = Math.hypot(M[k], M[k + 1], M[k + 2]),
      s1 = Math.hypot(M[k + 4], M[k + 5], M[k + 6]),
      s2 = Math.hypot(M[k + 8], M[k + 9], M[k + 10]);
    const sc = Math.max(s0, s1, s2);
    SC[i] = s0 + s1 + s2 - sc - Math.min(s0, s1, s2);
    C4[i * 4] = M[k] * x + M[k + 4] * y + M[k + 8] * z + M[k + 12];
    C4[i * 4 + 1] = M[k + 1] * x + M[k + 5] * y + M[k + 9] * z + M[k + 13];
    C4[i * 4 + 2] = M[k + 2] * x + M[k + 6] * y + M[k + 10] * z + M[k + 14];
    C4[i * 4 + 3] = r * sc;
    rsum += r * sc;
    live++;
  }
  if (!live) return;
  const rAvg = Math.max(rsum / live, 1e-4);
  const regions = [],
    byKey = new Map(),
    reg = new Int32Array(n).fill(-1),
    cell = rAvg * 8;
  const given = I.regions || {};
  const regInfo = (key) => (given instanceof Map ? given.get(key) : given[key]);
  for (let i = 0; i < n; i++) {
    if (SC[i] < 0) continue;
    const id = R.region ? R.region[i] : null,
      auto = id == null || (typeof id === 'number' && ((id < 0 && !regInfo(id)) || id !== id));
    const key =
      auto && s.group != null
        ? '~'
        : auto
          ? `~${Math.floor(C4[i * 4] / cell)},${Math.floor(C4[i * 4 + 1] / cell)},${Math.floor(C4[i * 4 + 2] / cell)}`
          : id;
    let g = byKey.get(key);
    if (!g) {
      g = { key, auto, list: [], info: auto ? {} : regInfo(id) || {}, tris: [] };
      byKey.set(key, g);
      g.i = regions.length;
      regions.push(g);
    }
    g.list.push(i);
    reg[i] = g.i;
  }
  for (const g of regions) {
    g.sph = sphereUnion(g.list.map((i) => C4.subarray(i * 4, i * 4 + 4)));
    g.proxyMesh = g.info.proxy ? mesh(g.info.proxy) : null;
  }
  const cs = rAvg * 2,
    hash = new Map(),
    hk = (x, y, z) => ((x & 1023) << 20) | ((y & 1023) << 10) | (z & 1023);
  for (let i = 0; i < n; i++)
    if (SC[i] >= 0) {
      const q = hk(Math.floor(C4[i * 4] / cs), Math.floor(C4[i * 4 + 1] / cs), Math.floor(C4[i * 4 + 2] / cs));
      let a = hash.get(q);
      if (!a) hash.set(q, (a = []));
      a.push(i);
    }
  const nearest = (x, y, z, reach) => {
    const cx = Math.floor(x / cs),
      cy = Math.floor(y / cs),
      cz = Math.floor(z / cs);
    let best = -1,
      bd = Infinity;
    for (let a = -reach; a <= reach; a++)
      for (let b = -reach; b <= reach; b++)
        for (let c = -reach; c <= reach; c++) {
          const L = hash.get(hk(cx + a, cy + b, cz + c));
          if (!L) continue;
          for (const i of L) {
            const d = Math.hypot(C4[i * 4] - x, C4[i * 4 + 1] - y, C4[i * 4 + 2] - z) / Math.max(C4[i * 4 + 3], 1e-6);
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
    return [best, bd];
  };
  const over = (i, x, y, z, slack = 0) => {
    const H = hullOf(shapes[R.shape[i]]),
      k = i * 16,
      dx = x - M[k + 12],
      dy = y - M[k + 13],
      dz = z - M[k + 14];
    const a = M[k],
      b = M[k + 1],
      c = M[k + 2],
      d = M[k + 4],
      e = M[k + 5],
      f = M[k + 6],
      g = M[k + 8],
      h = M[k + 9],
      q = M[k + 10];
    const n0 = e * q - f * h,
      n1 = f * g - d * q,
      n2 = d * h - e * g,
      D = a * n0 + b * n1 + c * n2;
    if (!D) return false;
    const lx = (n0 * dx + n1 * dy + n2 * dz) / D,
      ly = ((h * c - q * b) * dx + (q * a - g * c) * dy + (g * b - h * a) * dz) / D,
      lz = ((b * f - c * e) * dx + (c * d - a * f) * dy + (a * e - b * d) * dz) / D;
    const ax = H.ax,
      u = ax[0] === 0 ? lx : ax[0] === 1 ? ly : lz,
      v = ax[1] === 0 ? lx : ax[1] === 1 ? ly : lz,
      E = H.E,
      pad = H.pad + slack * H.size;
    for (let s = 0; s < E.length; s += 3) if (E[s] * u + E[s + 1] * v > E[s + 2] + pad) return false;
    return true;
  };
  /*                                                     */
  const holder = (x, y, z, slack = 0) => {
    const cx = Math.floor(x / cs),
      cy = Math.floor(y / cs),
      cz = Math.floor(z / cs);
    let best = -1,
      bd = Infinity;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = hash.get(hk(cx + a, cy + b, cz + c));
          if (!L) continue;
          for (const i of L) {
            const d = Math.hypot(C4[i * 4] - x, C4[i * 4 + 1] - y, C4[i * 4 + 2] - z) / Math.max(C4[i * 4 + 3], 1e-6);
            if (d < 1.3 && d < bd && over(i, x, y, z, slack)) {
              bd = d;
              best = i;
            }
          }
        }
    return best;
  };
  const add = !!s.add,
    far = belowOf(s) ? 'last' : s.far || (add ? 'none' : 'base'),
    Z = zoomFor(s, J.team, J.views || []);
  const C = centres(J.B);
  if (!add && !J.anchor) {
    const rest = [],
      P0 = J.B.M.positions,
      I0 = J.B.M.indices;
    let got = 0;
    for (const t of J.tris) {
      if (J.B.owner[t] >= 0) continue;
      const x = C[t * 3],
        y = C[t * 3 + 1],
        z = C[t * 3 + 2],
        i = holder(x, y, z);
      let ok = i >= 0;
      for (let c = 0; ok && c < 3; c++) {
        const v = I0[t * 3 + c] * 3,
          px = x + (P0[v] - x) * 0.8,
          py = y + (P0[v + 1] - y) * 0.8,
          pz = z + (P0[v + 2] - z) * 0.8;
        ok = over(i, px, py, pz, 0.03) || holder(px, py, pz, 0.03) >= 0;
      }
      if (ok) {
        regions[reg[i]].tris.push(t);
        got++;
      } else rest.push(t);
    }
    const whole1 = s.group != null && !J.multi;
    if (rest.length && (whole1 || (got > 0 && rest.length < 0.1 * (got + rest.length))))
      for (const t of rest) {
        let i = whole1
          ? nearest(C[t * 3], C[t * 3 + 1], C[t * 3 + 2], 3)[0]
          : holder(C[t * 3], C[t * 3 + 1], C[t * 3 + 2], 0.08);
        if (i >= 0 && !whole1)
          for (let c = 0; c < 3 && i >= 0; c++) {
            const v = I0[t * 3 + c] * 3;
            if (holder(P0[v], P0[v + 1], P0[v + 2], 0.1) < 0) i = -1;
          }
        if (i >= 0) regions[reg[i]].tris.push(t);
        else if (whole1) {
          let bd = Infinity,
            bg = regions[0];
          for (const g of regions) {
            const d = Math.hypot(g.sph[0] - C[t * 3], g.sph[1] - C[t * 3 + 1], g.sph[2] - C[t * 3 + 2]);
            if (d < bd) {
              bd = d;
              bg = g;
            }
          }
          bg.tris.push(t);
        }
      }
  }
  const lastErr = (g) => {
    let e = 0;
    for (const i of g.list) {
      const E = shapes[R.shape[i]].errors;
      e = Math.max(e, E[E.length - 1] * SC[i]);
    }
    return e;
  };
  const world = (i, l) => {
    const m = l ? shapes[R.shape[i]].L[l] : lead(shapes[R.shape[i]].L),
      k = i * 16,
      P = new Float32Array(m.n * 3);
    for (let v = 0; v < m.n; v++) {
      const x = m.positions[v * 3],
        y = m.positions[v * 3 + 1],
        z = m.positions[v * 3 + 2];
      for (let c = 0; c < 3; c++) P[v * 3 + c] = M[k + c] * x + M[k + 4 + c] * y + M[k + 8 + c] * z + M[k + 12 + c];
    }
    return { positions: P, indices: m.indices, n: m.n };
  };
  const measure = (g) => {
    const tgt = g.proxyMesh || (g.tris.length ? baseMesh(J.B, g.tris) : null);
    if (!tgt) return null;
    const find = S.locator(tgt.positions, tgt.indices),
      o = { tri: -1, b: [0, 0, 0], d: 0 },
      ds = [];
    const step = Math.max(1, Math.floor(g.list.length / 6));
    for (let q = 0; q < g.list.length; q += step) {
      const w = world(g.list[q], 0),
        vs = Math.max(1, Math.floor(w.n / 60));
      for (let v = 0; v < w.n; v += vs)
        ds.push(find(w.positions[v * 3], w.positions[v * 3 + 1], w.positions[v * 3 + 2], o).d);
    }
    ds.sort((a, b) => a - b);
    return ds[Math.floor(ds.length * 0.9)] || 0;
  };
  for (const g of regions) {
    g.pix = pix(J.V, ...g.sph);
    g.rank = isFinite(g.pix) ? g.pix : 1 + pixAny(J.V, ...g.sph);
  }
  const order = regions.slice().sort((a, b) => a.rank - b.rank || a.i - b.i);
  let dflt = I.regionError ?? s.farError;
  const given0 = dflt != null;
  if (dflt == null && far !== 'last') {
    if (standIn(J)) dflt = 0.003;
    else if (far === 'none') dflt = s.reach || Math.max(rAvg * 0.5, 0.001);
    else {
      const ms = [];
      for (let q = 0; q < Math.min(5, order.length); q++) {
        const e = measure(order[Math.floor((q * order.length) / 5)]);
        if (e != null) ms.push(e);
      }
      ms.sort((a, b) => a - b);
      dflt = ms.length
        ? Math.min(Math.max(ms[ms.length >> 1], 0.001, s.reach || 0), Math.max(rAvg * 0.25, 0.002))
        : null;
    }
  }
  const cm = common(J, s),
    err = cfg().error * cm.bias,
    F = forced();
  let all = 0;
  for (let i = 0; i < n; i++) if (SC[i] >= 0) for (const l of shapes[R.shape[i]].L) all += l.indices.length / 3;
  const room = Math.min(s.maxTriangles || Infinity, J.env.left(J.team));
  const grouped = cm.group != null,
    whole = grouped || !trims(J, s),
    mg = margin();
  const first = new Int8Array(n),
    FD = { shapes, R, C4, SC, first, lv: new Array(n) };
  for (const g of order) {
    const le = lastErr(g);
    let e = g.info.error ?? dflt,
      mode = far;
    const authored = g.info.error != null || given0;
    if (mode === 'last') e = Infinity;
    else if (e == null) {
      mode = 'last';
      e = Infinity;
    } else if (mode === 'base' && !g.proxyMesh && !g.tris.length && !authored) {
      mode = 'last';
      e = Infinity;
    }
    if (!authored) e = Math.max(e, le);
    const u = {
      type: 'field',
      ...cm,
      farMode: mode,
      farError: e,
      sph: g.sph,
      sel: g.sph,
      pix: g.pix,
      rank: g.rank,
      nLevels: 0,
      list: Int32Array.from(g.list),
    };
    for (const i of g.list) u.nLevels = Math.max(u.nLevels, shapes[R.shape[i]].L.length);
    const k = 1 / (pixZ(J.V, Z.gen, ...g.sph) * mg * err);
    const on = whole || mode === 'last' || (isFinite(g.pix) && e * k > 1);
    const gp = Z.keep ? pixZ(J.V, Z.keep, ...g.sph) : g.pix;
    if (!on && !g.proxyMesh) continue;
    u.region = g.key;
    for (const i of g.list) {
      const sh = shapes[R.shape[i]],
        E = sh.errors;
      if (!on) {
        first[i] = 127;
        continue;
      }
      if (whole) {
        first[i] = F != null && !grouped && cfg().cover !== 'all' && all > room ? Math.min(F, E.length - 1) : 0;
        continue;
      }
      const p = Math.min(pixZ(J.V, Z.keep, C4[i * 4], C4[i * 4 + 1], C4[i * 4 + 2], C4[i * 4 + 3]), gp * 2);
      const kk = (SC[i] / (p * mg * err * (sh.bias || 1))) * (XQ.Q.on && !Z.keep ? 2 : 1);
      let l = 0;
      while (l + 1 < E.length && E[l + 1] * kk <= 1) l++;
      first[i] = l;
    }
    const tri = (i, l) => shapes[R.shape[i]].L[l].indices.length / 3;
    u.costNow = () => {
      let c = 0;
      for (const i of u.list)
        if (first[i] < 127) for (let l = first[i]; l < shapes[R.shape[i]].L.length; l++) c += tri(i, l);
      return c;
    };
    u.drop = () => {
      let c = 0;
      for (const i of u.list) if (first[i] < 127 && first[i] < shapes[R.shape[i]].L.length - 1) c += tri(i, first[i]++);
      return c;
    };
    u.dropAll = () => {
      if (mode === 'last') {
        let c = 0;
        for (const i of u.list) while (first[i] < shapes[R.shape[i]].L.length - 1) c += tri(i, first[i]++);
        return c;
      }
      const c = u.costNow();
      for (const i of u.list) first[i] = 127;
      return c;
    };
    u.claim = add ? EMPTY : claim(J, g.tris);
    u.baseTris = u.claim;
    u.farTris = mode === 'base' && !g.proxyMesh ? u.claim : EMPTY;
    u.proxyMesh = mode !== 'none' ? g.proxyMesh : null;
    if (u.claim.length) {
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
      for (const t of u.claim)
        for (let c = 0; c < 3; c++) {
          const v = C[t * 3 + c];
          if (v < lo[c]) lo[c] = v;
          if (v > hi[c]) hi[c] = v;
        }
      u.sph = sphereUnion([
        g.sph,
        [
          (lo[0] + hi[0]) / 2,
          (lo[1] + hi[1]) / 2,
          (lo[2] + hi[2]) / 2,
          Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + rAvg,
        ],
      ]);
    }
    if (u.proxyMesh) u.sph = sphereUnion([u.sph, boxOf(u.proxyMesh.positions).sphere]);
    u.F = FD;
    u.emit = (w = u) => emitRegion(w);
    if (s.hold) {
      u.hold = holdOf(J.views || [], u.sel);
      u.holdViews = J.views;
    }
    if (grouped)
      Object.assign(u, {
        auto: g.auto,
        trim: trims(J, s),
        V: J.V,
        Z,
        given: authored,
        J,
        src: belowOf(s) ? { ...s, far: 'last' } : s,
        own: g.info.error,
      });
    J.units.push(u);
  }
  if (s.maxTriangles && !grouped)
    fit(
      J.units.filter((u) => u.F === FD),
      s.maxTriangles,
    );
  const lack =
    !J.anchor &&
    (shapes.some((sh) => sh && sh.L.some((l) => !l.empty && (!l.uvs || !l.edges || !l.ao || sh.bare))) || J.multi);
  let base = null;
  const xf = { uv: [1, 0, 0, 1, 0, 0], src: null, edge: NaN, ao: 1, part: J.part, grp: J.g, pad: 0 };
  const o = { tri: -1, b: [1, 0, 0], d: 0 };
  function emitRegion(u) {
    const st = J.store;
    u.stored = 0;
    u.bytes = 0;
    u.on = false;
    for (const i of u.list) {
      if (first[i] >= 127) continue;
      u.on = true;
      const sh = shapes[R.shape[i]],
        lay = layout(sh, first[i]);
      xf.edge = R.edge ? R.edge[i] : NaN;
      xf.ao = R.ao ? R.ao[i] : 1;
      xf.pad = R.data ? J.env.data(R.data.subarray(i * 4, i * 4 + 4)) : 0;
      xf.part = J.part;
      xf.grp = J.g;
      let hit = null;
      if (lack) {
        base ||= J.base();
        if (real(base)) {
          finder(base)(C4[i * 4], C4[i * 4 + 1], C4[i * 4 + 2], o);
          if (o.tri >= 0) hit = [base.indices[o.tri * 3], base.indices[o.tri * 3 + 1], base.indices[o.tri * 3 + 2]];
        }
      }
      if (hit && J.multi) {
        xf.part = base.pid[hit[0]];
        xf.grp = J.groupOf(xf.part);
      }
      let at = -1;
      for (const G of lay.groups) {
        const m = G.m;
        xf.src = null;
        if (R.uv) for (let c = 0; c < 6; c++) xf.uv[c] = R.uv[i * 6 + c];
        else {
          xf.uv[0] = 1;
          xf.uv[1] = 0;
          xf.uv[2] = 0;
          xf.uv[3] = 1;
          xf.uv[4] = 0;
          xf.uv[5] = 0;
        }
        const e0 = xf.edge,
          a0 = xf.ao;
        if (hit) {
          if (!m.uvs && base.uvs) inheritUv(sh, m, i, hit);
          if (!m.edges && base.edges && e0 !== e0) xf.edge = base.edges[hit[0]];
          if ((!m.ao || sh.bare) && base.ao)
            xf.ao = a0 * (base.ao[hit[0]] * o.b[0] + base.ao[hit[1]] * o.b[1] + base.ao[hit[2]] * o.b[2]);
        }
        const w = expand(st, m, G.used, i, R, xf);
        if (at < 0) at = w;
        xf.edge = e0;
        xf.ao = a0;
      }
      const flip = det(M, i * 16) < 0,
        lv = (FD.lv[i] = []);
      for (let l = first[i]; l < sh.L.length; l++) {
        const X = lay.lv[l];
        if (!X.length) {
          lv[l] = EMPTY;
          continue;
        }
        const Y = new Uint32Array(X.length);
        if (flip)
          for (let q = 0; q < X.length; q += 3) {
            Y[q] = X[q] + at;
            Y[q + 1] = X[q + 2] + at;
            Y[q + 2] = X[q + 1] + at;
          }
        else for (let q = 0; q < X.length; q++) Y[q] = X[q] + at;
        lv[l] = Y;
        u.stored += X.length / 3;
        u.bytes += X.length * 4;
      }
      u.bytes += lay.nv * 44;
    }
    if (u.proxyMesh) {
      let pm = u.proxyMesh,
        pid = J.part;
      if (!J.anchor && (!pm.uvs || !pm.edges || !pm.ao || J.multi)) {
        const b = u.claim.length ? baseMesh(J.B, u.claim) : J.base();
        const D = dress(pm, b, J);
        pm = D.m;
        pid = D.pid;
      }
      u.proxy = shift(pm.indices, st.put(pm, pid, J.groupOf, 0));
      u.bytes += pm.n * 44 + pm.indices.length * 4;
      u.proxyMesh = null;
    }
  }
  function inheritUv(sh, m, i, hit) {
    if (!sh.plane) {
      const ext = [0, 1, 2].map((c) => sh.box.max[c] - sh.box.min[c]),
        ax = [0, 1, 2].sort((a, b) => ext[b] - ext[a]);
      sh.plane = { ax, maps: new Map() };
    }
    let pl = sh.plane.maps.get(m.positions);
    if (!pl) {
      pl = new Float32Array(m.n * 2);
      for (let v = 0; v < m.n; v++) {
        pl[v * 2] = m.positions[v * 3 + sh.plane.ax[0]];
        pl[v * 2 + 1] = m.positions[v * 3 + sh.plane.ax[1]];
      }
      sh.plane.maps.set(m.positions, pl);
    }
    const P = base.positions,
      T = base.uvs,
      [A, Bq, Cq] = hit,
      k = i * 16;
    const e1 = [0, 1, 2].map((c) => P[Bq * 3 + c] - P[A * 3 + c]),
      e2 = [0, 1, 2].map((c) => P[Cq * 3 + c] - P[A * 3 + c]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      d11 = dot(e1, e1),
      d12 = dot(e1, e2),
      d22 = dot(e2, e2),
      den = d11 * d22 - d12 * d12;
    const uvAt = (p) => {
      if (Math.abs(den) < 1e-20) return [T[A * 2], T[A * 2 + 1]];
      const r = [p[0] - P[A * 3], p[1] - P[A * 3 + 1], p[2] - P[A * 3 + 2]],
        r1 = dot(r, e1),
        r2 = dot(r, e2),
        v = (d22 * r1 - d12 * r2) / den,
        w = (d11 * r2 - d12 * r1) / den;
      return [0, 1].map((c) => T[A * 2 + c] + v * (T[Bq * 2 + c] - T[A * 2 + c]) + w * (T[Cq * 2 + c] - T[A * 2 + c]));
    };
    const W = (l) => [0, 1, 2].map((c) => M[k + c] * l[0] + M[k + 4 + c] * l[1] + M[k + 8 + c] * l[2] + M[k + 12 + c]);
    const c0 = [sh.sph[0], sh.sph[1], sh.sph[2]],
      h = sh.sph[3] || 1,
      [ia, ib] = sh.plane.ax;
    const ca = c0.slice(),
      cb = c0.slice();
    ca[ia] += h;
    cb[ib] += h;
    const u0 = uvAt(W(c0)),
      u1 = uvAt(W(ca)),
      u2 = uvAt(W(cb));
    const a = (u1[0] - u0[0]) / h,
      b = (u2[0] - u0[0]) / h,
      c = (u1[1] - u0[1]) / h,
      d = (u2[1] - u0[1]) / h;
    xf.src = pl;
    xf.uv[0] = a;
    xf.uv[1] = b;
    xf.uv[2] = c;
    xf.uv[3] = d;
    xf.uv[4] = u0[0] - a * c0[ia] - b * c0[ib];
    xf.uv[5] = u0[1] - c * c0[ia] - d * c0[ib];
  }
}

/*                                                                 */
function takeRest(J, mine) {
  const U = mine.filter((u) => u.group != null && !u.add && u.type === 'chain');
  if (!U.length) return;
  const rest = claim(J, J.tris);
  if (!rest.length) return;
  const C = centres(J.B),
    near = nearestOf(U.map((u) => u.sph)),
    per = U.map(() => []);
  for (const t of rest) per[near(C[t * 3], C[t * 3 + 1], C[t * 3 + 2])].push(t);
  U.forEach((u, k) => {
    if (!per[k].length) return;
    const same = u.farTris === u.claim;
    u.claim = u.baseTris = Uint32Array.from([...u.claim, ...per[k]]);
    if (same) u.farTris = u.claim;
  });
}
/*                                                                             */
function nearestOf(pts, cell = 0) {
  const scan = (x, y, z) => {
    let b = 0,
      d = Infinity;
    for (let k = 0; k < pts.length; k++) {
      const c = pts[k],
        e = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
      if (e < d) {
        d = e;
        b = k;
      }
    }
    return b;
  };
  if (pts.length < 24 || !(cell > 0)) return scan;
  const H = new Map(),
    hk = (x, y, z) => ((x & 1023) << 20) | ((y & 1023) << 10) | (z & 1023);
  pts.forEach((c, k) => {
    const q = hk(Math.floor(c[0] / cell), Math.floor(c[1] / cell), Math.floor(c[2] / cell));
    const a = H.get(q);
    if (a) a.push(k);
    else H.set(q, [k]);
  });
  return (x, y, z) => {
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    let b = -1,
      d = Infinity;
    for (let r = 1; r <= 3 && b < 0; r += 2)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let k = -r; k <= r; k++) {
            const a = H.get(hk(cx + i, cy + j, cz + k));
            if (!a) continue;
            for (const q of a) {
              const c = pts[q],
                e = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
              if (e < d) {
                d = e;
                b = q;
              }
            }
          }
    return b < 0 ? scan(x, y, z) : b;
  };
}
const trisSph = (B, T) => {
  const C = centres(B),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const t of T)
    for (let c = 0; c < 3; c++) {
      const v = C[t * 3 + c];
      if (v < lo[c]) lo[c] = v;
      if (v > hi[c]) hi[c] = v;
    }
  return [
    (lo[0] + hi[0]) / 2,
    (lo[1] + hi[1]) / 2,
    (lo[2] + hi[2]) / 2,
    Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
  ];
};
/*                                                      */
function share(B, u, T) {
  const v = { ...u, claim: Uint32Array.from(T) };
  v.baseTris = v.claim;
  v.farTris = u.farTris === u.claim ? v.claim : EMPTY;
  return v;
}
/*                                                                    */
function splitMember(B, u, at) {
  const C = centres(B),
    out = new Map(),
    get = (k) => out.get(k) || out.set(k, { T: [], I: [], L: u.L ? u.L.map(() => []) : null }).get(k);
  for (const t of u.claim) get(at(C[t * 3], C[t * 3 + 1], C[t * 3 + 2])).T.push(t);
  if (u.type === 'field') {
    const D = u.F.C4;
    for (const i of u.list) get(at(D[i * 4], D[i * 4 + 1], D[i * 4 + 2])).I.push(i);
  } else if (!u.hide)
    u.L.forEach((m, l) => {
      const P = m.positions,
        I = m.indices;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        get(at((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)).L[
          l
        ].push(I[t], I[t + 1], I[t + 2]);
      }
    });
  if (out.size <= 1) return [[out.size ? [...out.keys()][0] : at(u.sph[0], u.sph[1], u.sph[2]), u]];
  let firstOne = true;
  const res = [];
  for (const [k, q] of out) {
    const v = share(B, u, q.T),
      S0 = [];
    if (q.T.length) S0.push(trisSph(B, q.T));
    if (!firstOne) v.proxyMesh = null;
    firstOne = false;
    if (u.type === 'field') {
      v.list = Int32Array.from(q.I);
      const emit = u.emit;
      v.emit = emit;
      for (const i of q.I) S0.push(u.F.C4.subarray(i * 4, i * 4 + 4));
    } else {
      const shared = new Map();
      u.L.forEach((m, l) => {
        if (!m.empty && q.L[l].length) shared.set(m.positions, { m });
      });
      const cut = new Map();
      for (const [P, { m }] of shared) {
        const all = [];
        u.L.forEach((w, l) => {
          if (w.positions === P) for (const i of q.L[l]) all.push(i);
        });
        const c = S.subset(m, Uint32Array.from(all)),
          re = new Map();
        c.map.forEach((i, j) => re.set(i, j));
        cut.set(P, { c, re });
      }
      v.L = u.L.map((m, l) => {
        if (!q.L[l].length) return { ...emptyBase(), error: m.error, empty: true };
        const { c, re } = cut.get(m.positions);
        return { ...c, error: m.error, indices: Uint32Array.from(q.L[l], (i) => re.get(i)) };
      });
      const f = v.L.find((l) => !l.empty);
      if (f) S0.push(boxOf(f.positions, f.indices).sphere);
    }
    v.sph = v.sel = sphereUnion(S0);
    res.push([k, v]);
  }
  return res;
}
/* 
                                                                                                           
                                                                                                          
                                                                                                                       
 */
function tie(B, units, broken) {
  const out = [],
    by = new Map();
  for (const u of units) {
    if (u.group == null) {
      out.push(u);
      continue;
    }
    (by.get(u.group) || by.set(u.group, []).get(u.group)).push(u);
  }
  for (const [key, U] of by) {
    if (broken.has(key)) {
      for (const u of U) release(B, u);
      warn(`group ${key} skipped`);
      continue;
    }
    try {
      const pieces = new Map(),
        piece = (k) => pieces.get(k) || pieces.set(k, []).get(k);
      const leads = U.filter((u) => u.type === 'field' && !u.auto);
      for (const u of leads) piece(u.region).push(u);
      if (pieces.size > 1) {
        const keys = [...pieces.keys()],
          pts = [],
          of = [];
        let r = 0;
        keys.forEach((k, p) => {
          for (const u of pieces.get(k))
            for (const i of u.list) {
              pts.push(u.F.C4.subarray(i * 4, i * 4 + 3));
              of.push(p);
              r += u.F.C4[i * 4 + 3];
            }
        });
        const near = nearestOf(pts, Math.max((r / pts.length) * 3, 0.05)),
          at = (x, y, z) => of[near(x, y, z)];
        for (const u of U)
          if (u.type !== 'field' || u.auto) for (const [p, v] of splitMember(B, u, at)) pieces.get(keys[p]).push(v);
      } else {
        pieces.clear();
        pieces.set(0, U);
      }
      const made = [];
      for (const L of pieces.values()) made.push(...tiePiece(B, L));
      out.push(...made);
    } catch (e) {
      for (const u of U) release(B, u);
      warn(`group ${key} skipped`, e);
    }
  }
  return out;
}
/*                                                                                                            */
function spotsOf(U, mapOf, E, V, bias, trim, floor, Z) {
  const all = [];
  for (const u of U) {
    u.spot = new Array(u.F.R.n);
    for (const i of u.list) all.push([u, i, u.F.C4[i * 4 + 3]]);
  }
  if (all.length < 2) return null;
  all.sort((a, b) => b[2] - a[2]);
  const cs = Math.max(all[0][2] * 2, 1e-3),
    H = new Map(),
    hk = (x, y, z) => ((x & 1023) << 20) | ((y & 1023) << 10) | (z & 1023),
    spots = [];
  for (const [u, i, r] of all) {
    const C = u.F.C4,
      x = C[i * 4],
      y = C[i * 4 + 1],
      z = C[i * 4 + 2],
      cx = Math.floor(x / cs),
      cy = Math.floor(y / cs),
      cz = Math.floor(z / cs);
    let best = null,
      bd = Infinity;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const s of H.get(hk(cx + a, cy + b, cz + c)) || []) {
            const d = Math.hypot(s.c[0] - x, s.c[1] - y, s.c[2] - z) / Math.max(s.c[3], 1e-6);
            if (d < bd && (d < 0.35 || (d < 1 && r < s.c[3] * 0.75))) {
              bd = d;
              best = s;
            }
          }
    if (!best) {
      best = { c: [x, y, z, r], m: [], hollow: new Uint8Array(E.length), first: 0, s: null, at: 0, l: 0, b: 0 };
      spots.push(best);
      const q = hk(cx, cy, cz);
      (H.get(q) || H.set(q, []).get(q)).push(best);
    }
    best.m.push(C.subarray(i * 4, i * 4 + 4));
    u.spot[i] = best;
    const sh = u.F.R.shape[i],
      M = mapOf(u.F.shapes[sh].errors, u.scale.get(sh)),
      A = u.F.shapes[sh].L;
    for (let l = 1; l < E.length; l++) if (!A[M[l]].indices.length && A[M[l - 1]].indices.length) best.hollow[l] = 1;
  }
  if (spots.length < 2) return null;
  for (const s of spots) {
    s.s = sphereUnion(s.m);
    s.m = null;
    if (trim) {
      const k = 1 / (pixZ(V, Z, ...s.s) * margin() * cfg().error * bias);
      let l = floor;
      while (l + 1 < E.length && E[l + 1] * k <= 1) l++;
      s.first = Math.min(l, E.length - 1);
    }
  }
  return spots;
}
function tiePiece(B, L) {
  const shows = L.filter((u) => !u.hide && (u.type === 'field' ? u.list.length : u.L.some((l) => !l.empty)));
  if (!shows.length) {
    for (const u of L) release(B, u);
    return [];
  }
  const lead0 = shows[0],
    V = lead0.V;
  const same = L.every((u) => u.g === lead0.g);
  const sel = sphereUnion((same ? L : L.filter((u) => u.g === lead0.g)).map((u) => u.sel));
  const bias = Math.min(...shows.map((u) => u.bias));
  const last = shows.some(
    (u) => u.farMode === 'last' && (u.src.far === 'last' || !shows.some((w) => isFinite(w.farError))),
  );
  const own = shows.filter((u) => u.own != null).map((u) => u.own),
    given = shows.filter((u) => u.given && isFinite(u.farError)).map((u) => u.farError),
    guessed = shows.filter((u) => isFinite(u.farError)).map((u) => u.farError);
  const pool = own.length ? own : given.length ? given : guessed;
  const far = last || !pool.length ? Infinity : Math.max(...pool);
  const chains = [];
  for (const u of shows) {
    if (u.type === 'chain') {
      chains.push({ E: u.errors, k: 1 });
      continue;
    }
    const D = u.F,
      seen = new Map();
    for (const i of u.list) {
      const s = D.R.shape[i],
        q = seen.get(s);
      if (q) q.push(D.SC[i] / (D.shapes[s].bias || 1));
      else seen.set(s, [D.SC[i] / (D.shapes[s].bias || 1)]);
    }
    u.scale = new Map();
    for (const [s, A] of seen) {
      A.sort((a, b) => a - b);
      const k = A[A.length >> 1] || 1;
      u.scale.set(s, k);
      chains.push({ E: D.shapes[s].errors, k });
    }
  }
  const multi = chains.filter((c) => c.E.length > 1);
  let E,
    byIndex = false;
  if (multi.length && multi.every((c) => c.E.length === multi[0].E.length)) {
    byIndex = true;
    E = multi[0].E.map((_, l) => Math.max(...multi.map((c) => c.E[l] * c.k)));
  } else {
    const all = multi.flatMap((c) => c.E.slice(1).map((e) => e * c.k)).sort((a, b) => a - b);
    E = [0];
    for (const e of all) {
      const n = E.length;
      if (n > 1 && e <= E[n - 1] * 1.3) E[n - 1] = Math.max(E[n - 1], e);
      else E.push(e);
    }
    while (E.length > 8) {
      let b = 1,
        g = Infinity;
      for (let i = 1; i < E.length - 1; i++) {
        const r = E[i + 1] / E[i];
        if (r < g) {
          g = r;
          b = i;
        }
      }
      E.splice(b, 1);
    }
  }
  const n = E.length;
  const mapOf = (A, k) =>
    E.map((e, l) => {
      if (byIndex) return Math.min(l, A.length - 1);
      let j = 0;
      while (j + 1 < A.length && A[j + 1] * k <= e * 1.0001) j++;
      return j;
    });
  const px = pix(V, ...sel),
    rank = isFinite(px) ? px : 1 + pixAny(V, ...sel),
    Z = lead0.Z || NOZOOM,
    unit = margin() * cfg().error * bias;
  const k = 1 / ((Z.gen ? pixZ(V, Z.gen, ...sel) : px) * unit),
    kk = (Z.keep ? 1 / (pixZ(V, Z.keep, ...sel) * unit) : k) * (XQ.Q.on && !Z.keep ? 2 : 1);
  const held = L.find((u) => u.hold);
  const trim = L.every((u) => u.trim),
    proxy = L.some((u) => u.proxyMesh);
  let first = 0;
  if (trim) {
    if (isFinite(far) && (!isFinite(px) || far * k <= 1)) {
      if (!proxy) {
        for (const u of L) release(B, u);
        return [];
      }
      first = n;
    } else while (first + 1 < n && E[first + 1] * kk <= 1) first++;
  }
  const stays = isFinite(far) && shows.some((u) => u.stays);
  const G = {
    E,
    far: stays ? Infinity : far,
    bias,
    first,
    sel,
    g: lead0.g,
    team: lead0.team,
    units: L,
    rank,
    pix: px,
    keep: !isFinite(far) || stays || proxy,
    same: L.some((u) => u.shadow === 'same'),
    hollow: new Uint8Array(n),
  };
  if (held) G.hold = holdOf(lead0.J.views || [], sel, L.some((u) => u.hold && !u.holdIn) ? true : held.holdIn);
  const spots =
    !held && n > 1 && first < n && same && shows.every((u) => u.type === 'field')
      ? spotsOf(shows, mapOf, E, V, bias, trim, first, Z.keep)
      : null;
  if (spots) {
    G.spots = true;
    let f = n - 1;
    for (const s of spots) f = Math.min(f, s.first);
    first = G.first = f;
  }
  for (const u of L) {
    const rung = new Float64Array(n);
    if (u.type === 'chain') {
      const M = mapOf(u.errors, 1),
        A = u.L;
      for (let l = 0; l < n; l++) {
        if (!l || M[l] !== M[l - 1]) rung[l] = A[M[l]].page ? 0 : A[M[l]].indices.length / 3;
        if (l && !A[M[l]].indices.length && A[M[l - 1]].indices.length) G.hollow[l] = 1;
      }
      u.from = () => (G.first >= n ? A.length : M[G.first]);
      u.emit = () => {
        u.L = A;
        u.first = G.first >= n ? A.length : M[G.first];
        emitChain(u.J, u.src, u, u.under);
        const lv = u.lv;
        u.lv = M.map((j, l) => (l < G.first ? null : lv[j] || EMPTY));
        u.first = G.first;
        if (A.some((l) => l.page)) {
          u.pg = M.map((j, l) => (l < G.first ? null : A[j].page || null));
          u.pgMax = Math.max(0, ...u.pg.map((p) => (p ? p.tris * 3 : 0)));
        }
      };
    } else {
      const D = u.F,
        maps = new Map();
      for (const [s, sc] of u.scale || []) maps.set(s, mapOf(D.shapes[s].errors, sc));
      const emit = u.emit;
      if (spots) {
        u.costAt = new Float64Array(n + 1);
        const cost = u.costAt;
        for (const i of u.list) {
          const s = D.R.shape[i],
            M = maps.get(s),
            A = D.shapes[s].L,
            f0 = u.spot[i].first;
          let tail = 0,
            c = 0;
          for (let l = n - 1; l >= 0; l--) {
            if (l >= f0) {
              const h = A[M[l]].indices.length / 3;
              c = h + tail;
              if (!l || M[l] !== M[l - 1]) tail += h;
            }
            cost[l] += c;
          }
        }
        u.emit = () => {
          for (const i of u.list) {
            const sp = u.spot[i],
              M = maps.get(D.R.shape[i]);
            D.first[i] = M[Math.max(G.first, sp.first)];
          }
          emit(u);
          for (const i of u.list) {
            const sp = u.spot[i],
              M = maps.get(D.R.shape[i]),
              lv = D.lv[i];
            D.lv[i] = M.map((j, l) => (l < Math.max(G.first, sp.first) ? null : lv[j]));
          }
        };
      } else {
        for (const i of u.list) {
          const s = D.R.shape[i],
            M = maps.get(s),
            A = D.shapes[s].L;
          for (let l = 0; l < n; l++) {
            if (!l || M[l] !== M[l - 1]) rung[l] += A[M[l]].indices.length / 3;
            if (l && !A[M[l]].indices.length && A[M[l - 1]].indices.length) G.hollow[l] = 1;
          }
        }
        u.emit = () => {
          for (const i of u.list) D.first[i] = G.first >= n ? 127 : maps.get(D.R.shape[i])[G.first];
          emit(u);
          u.lv = E.map((_, l) => {
            if (l < G.first) return null;
            if (l > G.first && [...maps.values()].every((M) => M[l] === M[l - 1])) return u.prev;
            let c = 0;
            for (const i of u.list) c += D.lv[i][maps.get(D.R.shape[i])[l]].length;
            const X = new Uint32Array(c);
            c = 0;
            for (const i of u.list) {
              const Y = D.lv[i][maps.get(D.R.shape[i])[l]];
              X.set(Y, c);
              c += Y.length;
            }
            return (u.prev = X);
          });
          for (const i of u.list) D.lv[i] = null;
          u.prev = null;
          u.type = 'chain';
          u.first = G.first;
        };
      }
    }
    if (!u.costAt) {
      const head = new Float64Array(n + 1);
      if (u.type === 'chain') {
        const M = mapOf(u.errors, 1);
        for (let l = 0; l < n; l++) head[l] = u.L[M[l]].indices.length / 3;
      } else
        for (const i of u.list) {
          const s = u.F.R.shape[i],
            M = mapOf(u.F.shapes[s].errors, u.scale.get(s));
          for (let l = 0; l < n; l++) head[l] += u.F.shapes[s].L[M[l]].indices.length / 3;
        }
      const cost = new Float64Array(n + 1);
      let tail = 0;
      for (let l = n - 1; l >= 0; l--) {
        cost[l] = head[l] + tail;
        tail += rung[l];
      }
      u.costAt = cost;
    }
    u.Z = null;
    u.holdViews = null;
    if (stays) {
      u.farMode = 'last';
      u.farTris = EMPTY;
      u.proxyMesh = null;
    }
    Object.assign(u, {
      tie: G,
      errors: E,
      nLevels: n,
      farError: G.far,
      bias,
      sel: same || u.g === lead0.g ? sel : u.sel,
      rank,
      pix: px,
    });
    if (u.farMode === 'last' && isFinite(G.far)) {
      u.farMode = u.claim.length || u.proxyMesh ? 'base' : 'none';
      if (u.farMode === 'base' && !u.proxyMesh) u.farTris = u.claim;
    }
    if (!isFinite(G.far) && u.hide) {
      u.farMode = 'last';
      u.farTris = EMPTY;
    }
    u.costNow = () => u.costAt[G.first];
    u.drop = () => G.drop();
    u.dropAll = () => G.dropAll();
  }
  const total = (f) => L.reduce((a, u) => a + u.costAt[f], 0);
  G.drop = () => {
    if (G.first >= n - 1) return 0;
    const c = total(G.first);
    G.first++;
    return c - total(G.first);
  };
  G.dropAll = () => {
    const c = total(G.first);
    if (G.keep) {
      if (G.first < n - 1) G.first = n - 1;
      return c - total(G.first);
    }
    for (const u of L) u.gone = true;
    return c;
  };
  return L;
}
/*                                                                                                     */
export function fit(units, cap) {
  const cost = (u) => (u.gone ? 0 : u.costNow ? u.costNow() : costOf(u));
  let total = 0;
  for (const u of units) total += cost(u);
  if (total <= cap) return total;
  const seen = new Set(),
    order = units.filter((u) => !u.tie || (!seen.has(u.tie) && seen.add(u.tie))).sort((a, b) => b.rank - a.rank);
  const dropOne = (u) =>
    u.gone
      ? 0
      : u.drop
        ? u.drop()
        : u.type === 'chain' && u.first < u.L.length - 1
          ? u.L[u.first++].indices.length / 3
          : 0;
  const dropAll = (u) => {
    if (u.gone) return 0;
    if (u.dropAll) return u.dropAll();
    if (u.farMode === 'last' || u.proxyMesh) return 0;
    const c = cost(u);
    u.gone = true;
    return c;
  };
  const shed = (share, passes) => {
    const part = order.slice(0, Math.ceil(order.length * share));
    for (let k = 0; k < passes && total > cap; k++)
      for (const u of part) {
        if (total <= cap) break;
        total -= dropOne(u);
      }
  };
  for (const u of order) if (total > cap && !isFinite(u.pix) && !coverAll()) total -= dropAll(u);
  shed(0.5, 1);
  shed(1, 1);
  shed(0.5, 1);
  shed(0.75, 1);
  shed(1, 1);
  for (const u of order.slice(0, Math.floor(order.length * 0.75))) {
    if (total <= cap) break;
    total -= dropAll(u);
  }
  shed(1, 8);
  for (const u of order) {
    if (total <= cap) break;
    total -= dropAll(u);
  }
  return total;
}
export function forget(plan, u) {
  release(plan.B, u);
}
export const unitCost = (u) => (u.gone ? 0 : u.costNow ? u.costNow() : costOf(u));
XE.bind({
  common,
  pix,
  claim,
  real,
  levels,
  bakeLevels,
  boxOf,
  normBounds,
  infoFor,
  mesh,
  dress,
  farFor,
  sphereUnion,
  holdOf,
  emitChain,
});
