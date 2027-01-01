//
import * as C from '../models/core.js';
import * as A from '../lib/api.js';
import { bakeAO, merge as mergeModels, poseModel, decode } from '../models/util.js';
import * as MAT from './materials.js';
import { toMatrix } from './math.js';
export { bakeAO, poseModel };
export { PROFILE, sdf, offset2, resample, xf2, perp } from '../models/core.js';

const { add, sub, mul, madd, dot, cross, len, norm, dist, mix, clamp } = C;
//
const BASIC = new Set([
  'finish',
  'finishId',
  'tint',
  'emit',
  'role',
  'age',
  'contact',
  'flags',
  'name',
  'keep',
  'areal',
  'id',
  'group',
  'start',
  'count',
  'v0',
  'end',
  'extent',
  'bounds',
  'mass',
]);
const isFinish = (f) => typeof f === 'number' || C.FINISHES.includes(f);

/*                                                                */
export const material = (spec, o) => MAT.material(spec, o);

/*                                                                                         */
export class Builder extends C.Builder {
  constructor(name, o = {}) {
    super(name, { minFeature: 0, ...o });
    this.tag = undefined;
    this.ready = true;
    if (o.fxSurface !== undefined) this.meta.fxSurface = o.fxSurface;
    if (o.meta) Object.assign(this.meta, o.meta);
    this.mat(o.material || 'paintGrey');
  }
  /* 
                                                                                                                                        
                                                                                                       
   */
  mat(m, o = {}) {
    if (!this.ready) return super.mat(m, o);
    if (isFinish(m) && o.color == null && o.glow == null && o.base == null && o.scale == null) {
      super.mat(m, o);
      const x = {};
      for (const k in o) if (!BASIC.has(k) && o[k] !== undefined) x[k] = o[k];
      this.def.stage = x;
      return this;
    }
    const f = material(m, Object.keys(o).length ? o : undefined),
      asked = typeof m === 'string' ? m : typeof m?.base === 'string' ? m.base : null;
    let name = o.name ?? (typeof m === 'string' ? m : (m?.name ?? asked ?? f.finish));
    if (asked && /^k[A-Z]/.test(asked) && !String(name).includes(asked)) name = `${name}.${asked}`; //
    super.mat(f.finish ?? f.finishId, { ...f, name, flags: f.flags ?? 8 });
    const x = {};
    for (const k in f) if (!BASIC.has(k) && f[k] !== undefined) x[k] = f[k];
    this.def.stage = x;
    return this;
  }
  use(m, o, fn) {
    if (typeof o === 'function') {
      fn = o;
      o = {};
    }
    const d = this.def;
    this.mat(m, o);
    fn(this);
    this.def = d;
    return this;
  }
  /*                                                                                                 */
  fx(tag, fn) {
    const t = this.tag;
    this.tag = tag;
    fn(this);
    this.tag = t;
    return this;
  }
  _part(flags, ext) {
    const p = super._part(flags, ext);
    if (this.tag !== undefined) p.fxSurface = this.tag;
    if (this.def.stage) Object.assign(p, this.def.stage);
    return p;
  }
  /*                                                                                                           */
  joint(name, pivot, axis, o, fn) {
    if (typeof o === 'function') {
      fn = o;
      o = {};
    }
    return super.joint(name, pivot, axis, { limits: [-1e9, 1e9], ...o }, fn);
  }
  stamp(fn) {
    const B = new Builder('s', { lod: this.lod, size: this.size, seed: 5, minFeature: this.minF });
    B.def = this.def;
    B.cache = this.cache;
    B.tag = this.tag;
    B.baseAge = this.baseAge;
    fn(B);
    return B;
  }
  place(B, o = {}) {
    const n = this.parts.length;
    super.place(B, o);
    if (this.tag !== undefined) for (let i = n; i < this.parts.length; i++) this.parts[i].fxSurface ??= this.tag;
    return this;
  }
  /*                                                 */
  transform(m) {
    m = toMatrix(m);
    const a = this.m,
      b = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14]];
    const d = (v) => [0, 1, 2].map((i) => a[i] * v[0] + a[3 + i] * v[1] + a[6 + i] * v[2]);
    this.m = [...d(b.slice(0, 3)), ...d(b.slice(3, 6)), ...d(b.slice(6, 9)), ...add(d(b.slice(9, 12)), a.slice(9, 12))];
    return this;
  }
  /*                                                                                */
  alongX(o, x, fn, up = [0, 1, 0]) {
    x = norm(x);
    const y = C.perp(x, up),
      z = cross(x, y);
    return this.with(() => {
      this.transform([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
      fn(this);
    });
  }
  /*                                                                     */
  include(model, m) {
    const S = model.mesh;
    return this.with(() => {
      if (m) this.transform(m);
      for (const p of model.parts) {
        const map = new Map();
        this._part(p.flags || 0, p.extent || [0, 0]);
        const q = this.cur,
          keep = { id: q.id, group: q.group, start: q.start, v0: q.v0, count: 0, areal: q.areal, keep: true };
        Object.assign(q, p, keep);
        q.finishId = p.finishId ?? A.finishIndex(p.finish ?? 1);
        q.finish = C.FINISHES[q.finishId] || q.finish;
        if (q.fxSurface === undefined && model.meta?.fxSurface !== undefined) q.fxSurface = model.meta.fxSurface;
        if (q.fxSurface === undefined && this.tag !== undefined) q.fxSurface = this.tag;
        const v = (i) => {
          let j = map.get(i);
          if (j === undefined) {
            j = this._v(
              [S.positions[i * 3], S.positions[i * 3 + 1], S.positions[i * 3 + 2]],
              [S.normals[i * 3], S.normals[i * 3 + 1], S.normals[i * 3 + 2]],
              S.uvs ? S.uvs[i * 2] : 0,
              S.uvs ? S.uvs[i * 2 + 1] : 0,
              S.edges ? S.edges[i] : 100,
            );
            map.set(i, j);
          }
          return j;
        };
        for (let i = p.start; i < p.start + p.count; i += 3)
          this._t(v(S.indices[i]), v(S.indices[i + 1]), v(S.indices[i + 2]));
      }
      for (const l of model.lights || []) this.lights.push({ ...l, group: this.group, position: this.W(l.position) });
    });
  }
  /*                                                                                       */
  mesh(P, I, N, U) {
    const flat = (a) => (a && a.length && typeof a[0] !== 'number' ? a.flat() : a);
    P = flat(P);
    N = flat(N);
    U = flat(U);
    I = I ? flat(I) : Array.from({ length: P.length / 3 }, (_, i) => i);
    if (!N) N = normalsOf(P, I);
    return this.raw(P, N, I, U);
  }
  //
  /*                                                            */
  revolve(prof, o = {}) {
    return this.with(() => {
      this.turn([0, 0, 1], -Math.PI / 2);
      this.lathe(prof, o);
    });
  }
  /*                     */
  drum(r, x0, x1, o = {}) {
    return this.with(() => {
      this.turn([0, 0, 1], -Math.PI / 2);
      this.cyl(r, x0, x1, o);
    });
  }
  /*                 */
  band(ri, ro, x0, x1, o = {}) {
    return this.with(() => {
      this.turn([0, 0, 1], -Math.PI / 2);
      this.ring(ri, ro, x0, x1, o);
    });
  }
  /*                                                                            */
  tank(r, x0, x1, o = {}) {
    const d = Math.min(r * (o.dome ?? 0.7), (x1 - x0) / 2),
      k = this.seg(o.k ?? 8, 3),
      P = [];
    for (let i = 0; i <= k; i++) {
      const a = ((i / k) * Math.PI) / 2;
      P.push([r * Math.sin(a), x0 + d * (1 - Math.cos(a))]);
    }
    for (let i = k; i >= 0; i--) {
      const a = ((i / k) * Math.PI) / 2;
      if (i === k && x1 - x0 - 2 * d < 1e-6) continue;
      P.push([r * Math.sin(a), x1 - d * (1 - Math.cos(a))]);
    }
    return this.revolve(P, { crease: 1.2, ...o });
  }
  /*                                                        */
  bell(r0, r1, x0, x1, o = {}) {
    const k = this.seg(12, 5),
      w = o.wall ?? Math.max(0.03, r1 * 0.03),
      P = [];
    for (let i = 0; i <= k; i++) {
      const u = i / k;
      P.push([r0 + (r1 - r0) * Math.pow(u, 0.65), mix(x0, x1, u)]);
    }
    const Q = [
      ...P,
      ...P.slice()
        .reverse()
        .map(([r, x]) => [Math.max(0.01, r - w), x]),
      P[0],
    ];
    return this.revolve(x1 < x0 ? Q.reverse() : Q, { crease: 1.0, ...o });
  }
  /*                      */
  around(n, fn, a0 = 0) {
    for (let i = 0; i < n; i++)
      this.with(() => {
        this.turn([1, 0, 0], a0 + (i / n) * C.TAU);
        fn(i, a0 + (i / n) * C.TAU);
      });
    return this;
  }
  /*                                               */
  truss(a, b, w, o = {}) {
    const [W, H] = Array.isArray(w) ? w : [w, w],
      L = dist(a, b),
      n = o.bays ?? Math.max(1, Math.round(L / (o.bay ?? Math.max(W, H)))),
      r = o.r ?? Math.min(W, H) * 0.04,
      s = o.sides ?? 6;
    const c = [
      [-W / 2, -H / 2],
      [W / 2, -H / 2],
      [W / 2, H / 2],
      [-W / 2, H / 2],
    ];
    return this.alongX(
      a,
      sub(b, a),
      () => {
        const P = (i, k) => [(L * i) / n, c[k & 3][1], c[k & 3][0]];
        for (let k = 0; k < 4; k++) this.rod(P(0, k), P(n, k), r, r, { n: s });
        for (let i = 0; i <= n; i++)
          for (let k = 0; k < 4; k++) {
            this.rod(P(i, k), P(i, k + 1), r * 0.7, r * 0.7, { n: s });
            if (i < n)
              this.rod(P(i, (i + k) & 1 ? k : k + 1), P(i + 1, (i + k) & 1 ? k + 1 : k), r * 0.55, r * 0.55, {
                n: Math.max(4, s - 2),
              });
          }
      },
      o.up || [0, 1, 0],
    );
  }
  /*                                                 */
  pipe(pts, r, o = {}) {
    return this.tube(pts.length > 2 ? C.fillet(pts, o.bend ?? r * 3, this.seg(4, 2)) : pts, r, {
      n: 10,
      ...o,
      smooth: false,
    });
  }
}

function normalsOf(P, I) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3,
      b = I[i + 1] * 3,
      c = I[i + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const q of [a, b, c]) {
      N[q] += n[0];
      N[q + 1] += n[1];
      N[q + 2] += n[2];
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

/* 
                                                                                                          
                                                                                                                                
 */
export function model(name, fn, o = {}) {
  const b = new Builder(name, {
    size: 40,
    ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)),
  });
  fn(b);
  const m = b.build();
  if (o.ao && m.triangles) bakeAO(m, typeof o.ao === 'number' ? o.ao : 96);
  return m;
}
/*                                                                                 */
export const lods = (name, fn, o = {}, levels = [0, 1, 2]) => levels.map((lod) => model(name, fn, { ...o, lod }));

/*                                                                                                    */
export function mesh(name, { positions, indices, normals, uvs, ...o }) {
  return model(name, (b) => b.mesh(positions, indices, normals, uvs), o);
}

/*                                                                                                     */
export function combine(name, items, o = {}) {
  const L = items.map((i) => {
    const m = ready(i.model ?? i, name),
      t = i.fxSurface ?? m.meta?.fxSurface;
    return {
      model:
        t === undefined
          ? m
          : { ...m, parts: m.parts.map((p) => (p.fxSurface === undefined ? { ...p, fxSurface: t } : p)) },
      matrix: toMatrix(i.model ? i : null),
    };
  });
  const out = mergeModels(name, L);
  out.meta = { ...o.meta, ...(o.fxSurface !== undefined ? { fxSurface: o.fxSurface } : {}) };
  return out;
}

/*                                                                                                                               */
export function tagModel(m, tag) {
  m.meta ||= {};
  if (tag && typeof tag === 'object' && !('family' in tag)) {
    for (const [k, v] of Object.entries(tag)) {
      const hit = k.endsWith('*') ? (n) => n.startsWith(k.slice(0, -1)) : (n) => n === k;
      for (const p of m.parts) if (hit(String(p.name || ''))) p.fxSurface = v;
    }
  } else m.meta.fxSurface = tag;
  return m;
}

const done = new WeakSet(),
  RESERVED = new Set(['vessel', 'hull-section', 'loader', 'yard']);
/*                                                                                                   */
export function ready(m, name = 'model') {
  if (done.has(m)) return m;
  if (m instanceof C.Builder) m = m.build();
  else if (!m.mesh && typeof m.build === 'function') m = m.build(name);
  else if (!m.mesh && m.positions) {
    const { positions, indices, normals, uvs, material: mt, fxSurface, meta, ...rest } = m;
    m = mesh(m.name || name, { positions, indices, normals, uvs, material: mt, fxSurface, meta });
    Object.assign(m, rest);
  }
  if (done.has(m)) return m;
  if (!m.mesh?.positions) throw new Error(`stage: ${name} is not a model`);
  const M = m.mesh;
  if (!M.indices) M.indices = Uint32Array.from({ length: M.positions.length / 3 }, (_, i) => i);
  if (m.material !== undefined && !m.parts)
    m.parts = [{ name, start: 0, count: M.indices.length, material: m.material }];
  for (const p of m.parts || []) {
    const spec = p.material ?? (typeof p.finish === 'string' && !C.FINISHES.includes(p.finish) ? p.finish : null);
    if (spec == null) continue;
    let f;
    try {
      f = material(spec);
    } catch (e) {
      if (p.material !== undefined) throw e;
      continue;
    }
    const own = { ...p };
    delete own.material;
    delete p.material;
    if (typeof own.finish === 'string' && !C.FINISHES.includes(own.finish)) {
      own.name ||= own.finish;
      delete own.finish;
      delete own.finishId;
    }
    Object.assign(p, f, own);
  }
  m.name ||= name;
  if (RESERVED.has(m.name)) m.name += '-new'; //
  if (m.parts && !M.partIds) {
    M.partIds = new Uint32Array(M.positions.length / 3);
    m.parts.forEach((p, i) => {
      for (let k = p.start || 0; k < (p.start || 0) + (p.count || 0); k++) M.partIds[M.indices[k]] = i;
    });
  }
  m.parts?.forEach((p, i) => {
    p.id = i;
    if (p.finish != null && p.finishId != null && C.FINISHES[p.finishId] !== p.finish && C.FINISHES.includes(p.finish))
      p.finishId = C.FINISHES.indexOf(p.finish);
  });
  for (const k of ['normals', 'uvs', 'edges', 'ao'])
    if (M[k] && !(M[k] instanceof Float32Array)) M[k] = Float32Array.from(M[k]);
  if (M.partIds && !(M.partIds instanceof Uint32Array)) M.partIds = Uint32Array.from(M.partIds);
  if (!m._norm) A.normalizeModel(m);
  for (const j of m.joints) {
    j.parent ??= 'root';
    j.type ??= 'hinge';
    j.limits ??= [-1e9, 1e9];
  }
  for (const p of m.parts)
    if (!p.bounds) {
      const lo = [1e30, 1e30, 1e30],
        hi = [-1e30, -1e30, -1e30];
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = M.indices[i] * 3;
        for (let k = 0; k < 3; k++) {
          const x = M.positions[v + k];
          if (x < lo[k]) lo[k] = x;
          if (x > hi[k]) hi[k] = x;
        }
      }
      p.bounds = lo[0] > hi[0] ? m.bounds : { min: lo, max: hi };
    }
  m.mass ??= 1;
  if (m.fxSurface !== undefined) {
    m.meta.fxSurface ??= m.fxSurface;
  }
  done.add(m);
  return m;
}
export const loadModel = async (url) => ready(await decode(await A.loadBin(url)));
