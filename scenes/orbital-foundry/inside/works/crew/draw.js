import { partFor } from './mats.js';
import { m4, m4mul, m4inv, QI } from './util.js';
export const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
export function normalsOf(P, I, N = new Float32Array(P.length), weld = null) {
  N.fill(0);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const A = weld ? weld[I[t]] * 3 : a,
      B = weld ? weld[I[t + 1]] * 3 : b,
      C = weld ? weld[I[t + 2]] * 3 : c;
    N[A] += x;
    N[A + 1] += y;
    N[A + 2] += z;
    N[B] += x;
    N[B + 1] += y;
    N[B + 2] += z;
    N[C] += x;
    N[C + 1] += y;
    N[C + 2] += z;
  }
  const n = P.length / 3;
  for (let i = 0; i < n; i++)
    if (!weld || weld[i] === i) {
      const o = i * 3,
        l = Math.sqrt(N[o] * N[o] + N[o + 1] * N[o + 1] + N[o + 2] * N[o + 2]);
      if (l > 1e-20) {
        N[o] /= l;
        N[o + 1] /= l;
        N[o + 2] /= l;
      } else N[o + 1] = 1;
    }
  if (weld)
    for (let i = 0; i < n; i++)
      if (weld[i] !== i) {
        const o = i * 3,
          s = weld[i] * 3;
        N[o] = N[s];
        N[o + 1] = N[s + 1];
        N[o + 2] = N[s + 2];
      }
  return N;
}
function weldOf(P, N) {
  const n = P.length / 3,
    W = new Int32Array(n),
    M = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      k = `${Math.round(P[o] * 2e4)},${Math.round(P[o + 1] * 2e4)},${Math.round(P[o + 2] * 2e4)}`;
    let L = M.get(k);
    W[i] = i;
    if (!L) {
      M.set(k, [i]);
      continue;
    }
    const j = L.find((j) => N[o] * N[j * 3] + N[o + 1] * N[j * 3 + 1] + N[o + 2] * N[j * 3 + 2] > 0.766);
    if (j !== undefined) W[i] = j;
    else L.push(i);
  }
  return W;
}
const bounds = (P, I, s = 0, c = I.length) => {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = s; i < s + c; i++) {
    const o = I[i] * 3;
    for (let k = 0; k < 3; k++) {
      const v = P[o + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  return { min: lo, max: hi };
};
/*                         */
export function prep(m, fallback) {
  if (m.__prep) return m.__prep;
  const P = m.positions instanceof Float32Array ? m.positions : Float32Array.from(m.positions),
    n = P.length / 3;
  let I = Uint32Array.from(m.indices || Array.from({ length: n }, (_, i) => i));
  if (!n || !I.length) throw new Error('empty mesh');
  for (let i = 0; i < I.length; i++) if (I[i] >= n) throw new Error('index out of range');
  let parts = list(m.parts)
    .filter((p) => p && p.count > 0)
    .map((p) => ({ ...p, mat: p.mat ?? p.material ?? p.finish ?? m.mat ?? m.material ?? fallback }));
  if (!parts.length) parts = [{ start: 0, count: I.length, mat: m.mat ?? m.material ?? fallback }];
  parts = parts.map((p) =>
    p.mat === p.finish &&
    p.finish &&
    !p.material &&
    (p.tint || /^(paint|mli|anodised|brushed|steel|carbon|radiator)/.test(p.finish))
      ? { ...p, mat: { finish: p.finish, tint: p.tint, emit: p.emit } }
      : p,
  );
  const given = m.normals && m.normals.length === P.length ? Float32Array.from(m.normals) : null;
  let N = given || normalsOf(P, I);
  const weld = weldOf(P, N);
  if (!given) N = normalsOf(P, I, N, weld);
  /*lodin*/ __LI.prepping(m);
  /*/lodin*/ return (m.__prep = {
    /*lodin*/ __src: __LI.src(),
    /*/lodin*/ P,
    N,
    I,
    n,
    parts,
    weld,
    uv: m.uvs || m.uv ? Float32Array.from(m.uvs || m.uv) : null,
    ao: m.ao ? Float32Array.from(m.ao) : null,
    mask: m.mask ? Float32Array.from(m.mask) : null,
  });
}
/*                                                 */
export function toModel(name, ms) {
  ms = list(ms);
  let nv = 0,
    ni = 0;
  for (const m of ms) {
    nv += m.n;
    for (const p of m.parts) ni += p.count;
  }
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv).fill(1),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  const parts = [];
  let vo = 0,
    io = 0;
  for (const m of ms) {
    M.positions.set(m.P, vo * 3);
    M.normals.set(m.N, vo * 3);
    if (m.uv) M.uvs.set(m.uv.subarray(0, nv * 2), vo * 2);
    else
      for (let i = 0; i < m.n; i++) {
        M.uvs[(vo + i) * 2] = m.P[i * 3] + m.P[i * 3 + 2] * 0.5;
        M.uvs[(vo + i) * 2 + 1] = m.P[i * 3 + 1] + m.P[i * 3 + 2] * 0.5;
      }
    if (m.ao) M.ao.set(m.ao, vo);
    if (m.mask) for (let i = 0; i < m.n; i++) M.edges[vo + i] = Math.max(0, m.mask[i]);
    for (const p of m.parts) {
      const k = parts.length;
      for (let i = 0; i < p.count; i++) {
        const v = m.I[p.start + i] + vo;
        M.indices[io + i] = v;
        M.partIds[v] = k;
      }
      const f = partFor(p.mat);
      if (f.finishId === undefined) delete f.finishId;
      parts.push({
        id: k,
        name: p.name || `crew-${typeof p.mat === 'string' ? p.mat : p.mat?.base || p.mat?.kind || 'part'}`,
        seed: 0.37,
        ...f,
        ...(p.fxSurface !== undefined ? { fxSurface: p.fxSurface } : {}),
        group: 'root',
        start: io,
        count: p.count,
        bounds: bounds(M.positions, M.indices, io, p.count),
      });
      io += p.count;
    }
    vo += m.n;
  }
  /*lodin:return%20%7B%20name%2C%20lod%3A%200%2C%20mesh%3A%20M%2C%20parts%2C*/ const __o = {
    name,
    lod: 0,
    mesh: M,
    parts,
    /*/lodin*/ bounds: bounds(M.positions, M.indices),
    triangles: ni / 3,
    joints: [],
    sockets: [],
    zones: [],
    lights: [],
    bodies: [],
    views: [],
    meta: { skin: false },
  };
  /*lodin*/ return __LI.carried(__o, ms); /*/lodin*/
}
/*                                               */
export function engineModel(model, name, fallback) {
  /*lodin*/ if (!__LI.inner) return __LI.wrap(model, () => engineModel(model, name, fallback)); /*/lodin*/
  if (Array.isArray(model)) model = model.find(Boolean);
  if (!model?.mesh) return toModel(name, prep(model, fallback));
  if (!model.parts?.some((p) => p.mat)) return model;
  return {
    ...model,
    parts: model.parts.map((p) => {
      if (!p.mat) return p;
      const f = partFor(p.mat);
      if (f.finishId === undefined) delete f.finishId;
      const { mat, role, color, skin, ...rest } = p;
      return { ...rest, ...f, group: p.group || 'root' };
    }),
  };
}
/*                                                */
export function sweep(spec) {
  const tube = spec.tube,
    S = tube || spec.strap,
    n = Math.max(2, S.count | 0 || 32);
  const sec = tube
    ? Array.from({ length: S.sides || 10 }, (_, i) => {
        const a = (i / (S.sides || 10)) * Math.PI * 2;
        return [Math.cos(a) * (S.radius || 0.015), Math.sin(a) * (S.radius || 0.015)];
      })
    : (() => {
        const w = (S.width || 0.03) / 2,
          h = (S.thickness || 0.004) / 2;
        return [
          [h, -w],
          [h, w],
          [-h, w],
          [-h, -w],
        ];
      })();
  const k = sec.length,
    nv = n * (k + 1),
    P = new Float32Array(nv * 3),
    U = new Float32Array(nv * 2),
    I = [];
  const per = tube ? Math.PI * 2 * (S.radius || 0.015) : 2 * (S.width || 0.03);
  for (let j = 0; j < n; j++)
    for (let i = 0; i <= k; i++) {
      U[(j * (k + 1) + i) * 2] = (i / k) * per;
      U[(j * (k + 1) + i) * 2 + 1] = (j / (n - 1)) * (S.length || 4);
    }
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < k; i++) {
      const a = j * (k + 1) + i,
        b = a + 1,
        c = a + k + 2,
        d = a + k + 1;
      I.push(a, b, c, a, c, d);
    }
  const pts = new Float32Array(n * 3),
    ups = new Float32Array(n * 3);
  const build = (out, N, useUp) => {
    let ux = 0.3,
      uy = 0.9,
      uz = 0.3;
    for (let j = 0; j < n; j++) {
      const a = Math.max(0, j - 1) * 3,
        b = Math.min(n - 1, j + 1) * 3;
      let tx = pts[b] - pts[a],
        ty = pts[b + 1] - pts[a + 1],
        tz = pts[b + 2] - pts[a + 2];
      let l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      if (useUp) {
        ux = ups[j * 3];
        uy = ups[j * 3 + 1];
        uz = ups[j * 3 + 2];
      }
      let d = ux * tx + uy * ty + uz * tz;
      ux -= tx * d;
      uy -= ty * d;
      uz -= tz * d;
      l = Math.hypot(ux, uy, uz);
      if (l < 1e-4) {
        ux = -ty;
        uy = tx;
        uz = 0.1;
        l = Math.hypot(ux, uy, uz);
      }
      ux /= l;
      uy /= l;
      uz /= l;
      const bx = ty * uz - tz * uy,
        by = tz * ux - tx * uz,
        bz = tx * uy - ty * ux;
      for (let i = 0; i <= k; i++) {
        const [s, t] = sec[i % k],
          o = (j * (k + 1) + i) * 3;
        const x = ux * s + bx * t,
          y = uy * s + by * t,
          z = uz * s + bz * t;
        out[o] = pts[j * 3] + x;
        out[o + 1] = pts[j * 3 + 1] + y;
        out[o + 2] = pts[j * 3 + 2] + z;
        if (N) {
          const q = Math.hypot(x, y, z) || 1;
          N[o] = x / q;
          N[o + 1] = y / q;
          N[o + 2] = z / q;
        }
      }
    }
  };
  for (let j = 0; j < n; j++) pts[j * 3 + 1] = j * 0.1;
  build(P, null, false);
  return {
    positions: P,
    uvs: U,
    indices: Uint32Array.from(I),
    mat: S.mat || (tube ? 'line' : 'tether'),
    space: spec.space || 'world',
    name: spec.name,
    pose(st, out, N) {
      ups.fill(0);
      const r = spec.path(st, pts, ups);
      if (r === false) return false;
      build(out, N, !tube && (ups[0] || ups[1] || ups[2]));
      return { normals: true };
    },
  };
}
const look = (d) =>
  d.mat ??
  d.material ??
  (d.finish || d.user
    ? {
        finish: d.finish,
        ...(d.tint ? { tint: d.tint } : {}),
        ...(d.emit ? { emit: d.emit } : {}),
        ...(d.user ? { user: d.user, extra: d.extra } : {}),
        ...(d.fxSurface !== undefined ? { fxSurface: d.fxSurface } : {}),
      }
    : undefined);
/*                                                     */
function adapt(m) {
  if (m.kind === 'tube' && !m.tube) {
    const r =
      typeof m.radius === 'number'
        ? m.radius
        : Array.isArray(m.radius) || ArrayBuffer.isView(m.radius)
          ? m.radius[0]
          : typeof m.radius === 'function'
            ? m.radius(0.5)
            : 0.015;
    return {
      tube: { count: m.count, radius: r, sides: m.sides, mat: look(m) },
      space: m.space,
      name: m.name || m.id,
      path: (st, P) => {
        const q = m.at(st, P);
        if (q === false || q === null) return false;
        if (Array.isArray(q) && q.length && q[0]?.length === 3) q.forEach((v, i) => P.set(v, i * 3));
      },
    };
  }
  if (m.model && !m.positions && m.model.mesh)
    return { ...m, __engine: engineModel(m.model, m.name || m.id || 'crew-mesh') };
  if (m.model && !m.positions && m.model.positions) return { ...m.model, ...m };
  return m;
}
/*                                                        */
function stageForm(d, S) {
  const T = (f) => (typeof f === 'function' ? (st, ...a) => f(st.t, ...a) : f);
  const given = Array.isArray(S.models) ? Object.fromEntries(S.models.map((m) => [m.name, m])) : S.models || {};
  const o = {
    ...d,
    stage: true,
    name: d.id || d.name,
    space: d.space || S.space || 'world',
    mat: look(d),
    matrix: T(d.matrix),
  };
  if (d.parts) o.parts = d.parts.map((p) => ({ ...p, mat: look(p) }));
  if (typeof d.model === 'string') o.model = given[d.model];
  if (d.at) o.at = T(d.at);
  if (d.pose) o.pose = T(d.pose);
  const sk = d.skin?.joints
    ? { names: d.skin.names, J: d.skin.joints, W: d.skin.weights }
    : d.weights?.index
      ? { names: d.weights.joints, J: d.weights.index, W: d.weights.weight }
      : null;
  if (sk && d.bones) {
    const R = o.positions || o.model.mesh.positions,
      n = R.length / 3;
    o.pose = (st, P) => {
      let B = d.bones(st.t);
      if (!B) return false;
      if (B.skin) B = B.skin;
      const M = sk.names.map((nm, i) =>
        ArrayBuffer.isView(B) ? B.subarray(i * 16, i * 16 + 16) : (Array.isArray(B) ? B[i] : B[nm]) || I4,
      );
      for (let i = 0; i < n; i++) {
        const x = R[i * 3],
          y = R[i * 3 + 1],
          z = R[i * 3 + 2];
        let X = 0,
          Y = 0,
          Z = 0;
        for (let k = 0; k < 4; k++) {
          const w = sk.W[i * 4 + k];
          if (!w) continue;
          const m = M[sk.J[i * 4 + k]];
          X += (m[0] * x + m[4] * y + m[8] * z + m[12]) * w;
          Y += (m[1] * x + m[5] * y + m[9] * z + m[13]) * w;
          Z += (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
        }
        P[i * 3] = X;
        P[i * 3 + 1] = Y;
        P[i * 3 + 2] = Z;
      }
      if (d.after) d.after(st.t, P);
    };
  }
  return o;
}
/* 
                                                                         
                                                                 
 */
export class Scene {
  constructor(prefix, toWorld, frame, strict) {
    this.prefix = prefix;
    this.W = toWorld;
    this.frame = frame;
    this.items = [];
    this.models = {};
    this.strict = strict;
    this.k = 0;
  }
  id(n) {
    return `${this.prefix}:${n}${this.k++}`;
  }
  model(m, n) {
    const key = `${this.prefix}:${n}${this.k++}`;
    this.models[key] = m;
    return key;
  }
  guard(it, fn, dflt) {
    if (it.dead) return dflt;
    try {
      return fn();
    } catch (e) {
      if (this.strict) throw e;
      it.dead = true;
      console.error(`crew: ${it.name} failed: ${e?.stack || e}`);
      return dflt;
    }
  }
  /*                                           */
  rigid(name, model, at, o = {}) {
    const key = typeof model === 'string' ? model : this.model(model, name);
    const it = { name, key, id: this.id(name), at, o };
    this.items.push(it);
    return it;
  }
  /* 
                                                                                                       
                                 
   */
  soft(name, model, at, evaluate, o = {}) {
    const key = this.model(model, name),
      n = model.mesh.positions.length;
    const it = {
      name,
      key,
      id: this.id(name),
      at,
      o,
      soft: true,
      bufs: [0, 1, 2].map(() => ({ t: NaN, P: { length: n, __memIn: 1 }, N: null, ok: true })),
      next: 0,
      map: null,
    };
    it.get = (F) => {
      let b = it.bufs.find((b) => b.t === F.t);
      if (b) return b;
      b = it.bufs[it.next];
      it.next = (it.next + 1) % 3;
      b.t = F.t;
      if (!b.N) {
        b.P = new Float32Array(n);
        b.N = new Float32Array(n);
      }
      it.cur = null;
      b.ok = this.guard(it, () => evaluate(F, b.P, b.N) !== false, false);
      b.x = it.cur;
      return b;
    };
    it.place = (F) => {
      const m = at(F);
      return m && it.get(F).ok ? m : null;
    };
    const src = [],
      seen = new Int32Array(n / 3).fill(-1),
      I = model.mesh.indices;
    for (let i = 0; i < I.length; i++)
      if (seen[I[i]] < 0) {
        seen[I[i]] = src.length;
        src.push(I[i]);
      }
    it.src = Int32Array.from(src);
    this.items.push(it);
    return it;
  }
  /*                                                               */
  mesh(name, m, state, place, fallback) {
    m = adapt(m);
    /*lodin*/ const __m0 = m;
    /*/lodin*/ if (m.tube || m.strap) m = sweep(m);
    /*lodin*/ if (m !== __m0) __LI.swept(__m0, m); /*/lodin*/
    let pm, model;
    if (m.__engine) {
      model = m.__engine;
      const M = model.mesh;
      pm = prep({ positions: M.positions, normals: M.normals, indices: M.indices });
    } else {
      pm = prep(m, fallback);
      model = toModel(name, pm);
    }
    const fixed = m.matrix && typeof m.matrix !== 'function' ? Array.from(m.matrix) : null;
    const at = (F) => {
      const st = state(F);
      if (!st) return null;
      let base = place(F, st, m);
      if (!base) return null;
      if (m.matrix) {
        const x = fixed || m.matrix(st);
        if (!x) return null;
        base = m4mul(base, x);
      }
      return base;
    };
    if (!m.pose) return this.rigid(name, model, at, { castShadow: m.castShadow });
    const it = this.soft(
      name,
      model,
      at,
      (F, P, N) => {
        const st = state(F);
        P.set(pm.P);
        const r = m.pose(st, P, N);
        if (r === false || (m.stage && r === null)) return false;
        it.cur =
          r && typeof r === 'object'
            ? r.matrix
              ? Array.from(r.matrix)
              : r.position || r.quat
                ? scaled(m4(r.position || [0, 0, 0], r.quat || QI), r.scale)
                : null
            : null;
        if (!(r && r.normals)) normalsOf(P, pm.I, N, pm.weld);
        else if (r.normals.length === N.length && r.normals !== N) N.set(r.normals);
        return true;
      },
      {
        castShadow: m.castShadow,
        ...(m.bake !== undefined ? { bake: m.bake } : {}),
        ...(m.gpu !== undefined ? { gpu: m.gpu } : {}),
      },
    );
    it.place = (F) => {
      const b0 = at(F);
      if (!b0) return null;
      const b = it.get(F);
      return !b.ok ? null : b.x ? m4mul(b0, b.x) : b0;
    };
    return it;
  }
  /*                                                                */
  set(name, S, state, place, fallback) {
    const keys = {},
      given = Array.isArray(S.models) ? Object.fromEntries(S.models.map((m) => [m.name, m])) : S.models || {};
    const key = (m, n) => {
      if (typeof m === 'string') {
        if (!keys[m]) {
          if (!given[m]) throw new Error('missing model ' + m);
          keys[m] = this.model(engineModel(given[m], m, fallback), m);
        }
        return keys[m];
      }
      return this.model(engineModel(m, n, fallback), n);
    };
    const insts = S.instances
      ? list(S.instances)
      : S.movers || S.deformers
        ? []
        : Object.keys(given).map((n) => ({ id: n, model: n }));
    const rec = { t: NaN, M: new Map(), st: new Map(), dead: false, name };
    const rest = new Map();
    const run = (F) => {
      if (rec.t === F.t) return rec;
      rec.t = F.t;
      rec.M.clear();
      rec.st.clear();
      const st = state(F);
      rec.on = !!st;
      if (!st || !S.update) return rec;
      this.guard(rec, () =>
        S.update(st, {
          set: (i, p, q, s) => {
            const r = rest.get(i) || { p: [0, 0, 0], q: QI };
            rec.M.set(i, scaled(m4(p || r.p, q || r.q), s ?? r.s));
          },
          setMatrix: (i, a, b) => rec.M.set(i, Array.from(b || a)),
          hide: (i) => rec.M.set(i, null),
          setState: (i, v) => rec.st.set(i, v),
          setGroup() {},
          setJoints() {},
        }),
      );
      return rec;
    };
    for (const i of insts) {
      const id = i.id ?? i.model,
        m0 = i.matrix ? Array.from(i.matrix) : scaled(m4(i.position || [0, 0, 0], i.quat || QI), i.scale);
      rest.set(id, { p: i.position || [0, 0, 0], q: i.quat || QI, s: i.scale });
      this.rigid(
        name,
        key(i.model, name),
        (F) => {
          const r = run(F);
          if (!r.on) return null;
          const st = state(F),
            base = place(F, st, S);
          if (!base) return null;
          const m = i.at ? i.at(st) : r.M.has(id) ? r.M.get(id) : m0;
          return m ? (base === I4 ? m : m4mul(base, m)) : null;
        },
        { castShadow: i.castShadow, state: (F) => run(F).st.get(id) },
      );
    }
    for (const mv of list(S.movers))
      this.rigid(
        name,
        key(mv.model, name),
        (F) => {
          const st = state(F);
          if (!st) return null;
          const base = place(F, st, S);
          if (!base) return null;
          const m = mv.at(st);
          return m ? (base === I4 ? m : m4mul(base, m)) : null;
        },
        { castShadow: mv.castShadow },
      );
  }
  /*                     */
  add(name, r, state, place, fallback) {
    if (!r) return 0;
    const before = this.items.length;
    try {
      if (Array.isArray(r)) {
        for (const x of r) this.add(name, x, state, place, fallback);
      } else if (r.positions || r.tube || r.strap || r.kind === 'tube' || (r.model && r.pose && !r.models))
        this.mesh(name, r, state, place, fallback);
      else if (r.mesh?.positions && r.parts)
        this.rigid(name, engineModel(r, name, fallback), (F) => {
          const st = state(F);
          return st ? place(F, st, r) : null;
        });
      else {
        for (const x of list(r.meshes))
          this.add(
            name,
            r.space && x && !x.space ? Object.assign(Object.create(x), { space: r.space }) : x,
            state,
            place,
            fallback,
          );
        for (const x of list(r.deformers)) if (x) this.mesh(name, stageForm(x, r), state, place, fallback);
        if (r.models || r.movers) this.set(name, r, state, place, fallback);
      }
    } catch (e) {
      this.items.length = before;
      throw e;
    }
    return this.items.length - before;
  }
  emit(dur = 5) {
    const W = this.W,
      instances = [],
      deformers = [],
      by = new Map();
    /*lodin*/ __LI.emitted(this); /*/lodin*/
    const at = (it, F) => this.guard(it, () => (it.place || it.at)(F), null);
    for (const it of this.items) {
      const __f = () => {
        let m0 = null;
        for (const u of [0, 0.25, 0.5, 0.75, 1]) {
          m0 = at(it, this.frame(u * dur));
          if (m0) break;
        }
        return m0;
      };
      const __j = globalThis.__fastMotion?.motion;
      let m0 = __j ? __j.emitAt(it, __f) : __f();
      instances.push({
        id: it.id,
        model: it.key,
        matrix: Float32Array.from(W(m0 || I4)),
        lod: 0,
        moving: true,
        ...(it.o.castShadow === false ? { castShadow: false } : {}),
      });
      if (it.soft) {
        const d = {
          id: it.id + ':soft',
          kind: 'part',
          host: it.id,
          group: 'root',
          castShadow: it.o.castShadow !== false,
          strain: false,
        };
        it.chFrame = this.frame;
        d.chItem = it;
        deformers.push(d);
        by.set(d.id, it);
      }
    }
    return {
      models: this.models,
      instances,
      deformers,
      update: (f, out) => {
        const F = this.frame(f.local ?? 0);
        for (const it of this.items) {
          const m = at(it, F);
          if (m) {
            out.setMatrix(it.id, null, W(m));
            const s = it.o.state?.(F);
            if (s) out.setState(it.id, s);
          } else out.hide(it.id);
        }
      },
      deform: (id, f, pts, fr, info) => {
        const it = by.get(id);
        if (!it || !info) return { rest: true };
        const b = it.get(this.frame(f.local ?? 0));
        if (!b.ok) return { rest: true };
        let src = it.src;
        if (info.count !== src.length) src = it.alt ||= remap(info.rest, this.models[it.key].mesh.positions);
        const P = b.P,
          N = b.N,
          O = (b.O ||= new Float32Array(src.length * 3));
        for (let i = 0, o = 0; i < src.length; i++, o += 3) {
          const s = src[i] * 3;
          pts[o] = P[s];
          pts[o + 1] = P[s + 1];
          pts[o + 2] = P[s + 2];
          O[o] = N[s];
          O[o + 1] = N[s + 1];
          O[o + 2] = N[s + 2];
        }
        return { normals: O };
      },
    };
  }
}
function remap(R, P) {
  const M = new Map(),
    k = (A, i) => `${A[i]},${A[i + 1]},${A[i + 2]}`;
  for (let i = 0; i < P.length; i += 3) if (!M.has(k(P, i))) M.set(k(P, i), i / 3);
  return Int32Array.from({ length: R.length / 3 }, (_, i) => M.get(k(R, i * 3)) ?? 0);
}
function scaled(m, s) {
  if (s == null || s === 1) return m;
  const v = typeof s === 'number' ? [s, s, s] : s;
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= v[c];
  return m;
}
/*lodin*/ import * as __LI from '../../lib/lod_in_reg.js';
/*/lodin*/
