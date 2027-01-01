import { STRIDE } from './mesh.js';
import { nearest } from './core/mesh.js';

export const SIDE = {
  ao: Float32Array,
  sun: Float32Array,
  rough: Float32Array,
  src: Int32Array,
  pieces: Int32Array,
  pin: Uint8Array,
  edge: Float32Array,
};
const FILL = { ao: 1, sun: 1, rough: 0, src: -1, pieces: 0, pin: 0, edge: 0 };
const PER_VERTEX = ['pieces', 'pin'];
const isArr = (a) => ArrayBuffer.isView(a) || Array.isArray(a);

export function merge(...layers) {
  let opt = {},
    asked = false;
  for (const x of layers) {
    if (x === undefined || x === null) continue;
    asked = true;
    opt = x === false ? null : { ...(opt || {}), ...(x === true ? {} : x) };
  }
  return { opt, asked };
}

export function sideOf(g, what = 'j8') {
  const n = g?.position ? g.position.length / 3 : 0;
  let s = null;
  if (n)
    for (const k in SIDE) {
      const a = g[k];
      if (!isArr(a)) continue;
      if (a.length !== n) {
        console.warn(`${what}: geometry.${k} has ${a.length} values for ${n} vertices and is left out`);
        continue;
      }
      (s ||= {})[k] = SIDE[k].from(a);
    }
  return s;
}
export const hasSide = (g) => {
  if (g) for (const k in SIDE) if (g[k] !== undefined) return true;
  return false;
};
export function bare(g) {
  if (!hasSide(g)) return g;
  const o = { ...g };
  for (const k in SIDE) delete o[k];
  return o;
}

export function record(hook, e, m, g, more) {
  const nv = g.position.length / 3,
    side = sideOf(g, `j8 ${e.team}_${e.part}`);
  const r = { hook, team: e.team, part: e.part, opt: m.opt && { ...m.opt }, asked: m.asked, nv, side, ...more };
  if (Array.isArray(r.opt?.levels)) r.opt.levels = levelsOf(r.opt.levels, g);
  return tie(r);
}

function levelsOf(L, g) {
  let out = L.filter(Boolean).map((l) => {
    if (isArr(l)) return { index: l };
    if (!l.indices && l.err === undefined) return l;
    const { indices, err, ...q } = l;
    if (!q.index && indices) q.index = indices;
    if (q.error == null && err != null) q.error = err;
    return q;
  });
  const f = out[0],
    n = (f?.index || f?.geometry?.index)?.length;
  if (f && g.index && (f.geometry === g || (n === g.index.length && !f.error && out.length > 1))) out = out.slice(1);
  return out;
}

function filler(full) {
  let f = null;
  return (g) => {
    if (!full?.position) return g;
    const n0 = full.position.length / 3,
      miss = ['uv', 'color', 'extra', 'wind'].filter((k) => !g[k] && full[k]?.length === n0 * STRIDE[k]);
    if (!miss.length) return g;
    f ||= nearest(full.position);
    const P = g.position,
      n = P.length / 3,
      B = new Int32Array(n),
      o = { ...g };
    for (let i = 0; i < n; i++) B[i] = Math.max(0, f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
    for (const k of miss) {
      const s = STRIDE[k],
        A = full[k],
        O = (o[k] = new Float32Array(n * s));
      for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) O[i * s + c] = A[B[i] * s + c];
    }
    return o;
  };
}

function tie(r) {
  if (!r.opt) return r;
  for (const k of PER_VERTEX) {
    const a = r.opt[k];
    if (isArr(a) && a.length === r.nv) {
      const A = a instanceof SIDE[k] ? a : SIDE[k].from(a);
      r.opt[k] = A;
      (r.side ||= {})[k] = A;
    } else if (a == null && r.side?.[k]) r.opt[k] = r.side[k];
  }
  return r;
}

export function dress(g, r) {
  if (!r?.side || !g?.position || g.position.length !== r.nv * 3) return g;
  let o = g;
  for (const k in r.side)
    if (g[k] !== r.side[k]) {
      if (o === g) o = { ...g };
      o[k] = r.side[k];
    }
  return o;
}

export function attach(engine, o, r) {
  if (!o || !r) return o;
  o.j8dlod = r;
  o.geometry = dress(o.geometry, r);
  if (engine && o.name) (engine.j8dlod ||= new Map()).set(o.name, r);
  return o;
}

const take = (A, map) => {
  const B = new A.constructor(map.length);
  for (let i = 0; i < map.length; i++) B[i] = A[map[i]];
  return B;
};
const reindex = (I, back) => {
  const J = new Uint32Array(I.length);
  let w = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = back[I[t]],
      b = back[I[t + 1]],
      c = back[I[t + 2]];
    if (a >= 0 && b >= 0 && c >= 0) {
      J[w++] = a;
      J[w++] = b;
      J[w++] = c;
    }
  }
  return J.slice(0, w);
};

export function subset(r, map) {
  const o = { ...r, nv: map.length, side: null, opt: r.opt && { ...r.opt } };
  if (r.side) {
    o.side = {};
    for (const k in r.side) o.side[k] = take(r.side[k], map);
  }
  if (o.opt) {
    const back = new Int32Array(r.nv).fill(-1);
    for (let i = 0; i < map.length; i++) back[map[i]] = i;
    for (const k of PER_VERTEX)
      if (isArr(o.opt[k])) {
        if (o.side?.[k]) o.opt[k] = o.side[k];
        else delete o.opt[k];
      }
    if (isArr(o.opt.shadow)) o.opt.shadow = reindex(o.opt.shadow, back);
    if (Array.isArray(o.opt.poses))
      o.opt.poses = o.opt.poses.map((P) => {
        if (P.length !== r.nv * 3) return P;
        const Q = new Float32Array(map.length * 3);
        for (let i = 0; i < map.length; i++) for (let c = 0; c < 3; c++) Q[i * 3 + c] = P[map[i] * 3 + c];
        return Q;
      });
  }
  return o;
}

export function trimmed(r, g0, g1) {
  if (!r.opt || g0.index === g1.index || (!Array.isArray(r.opt.levels) && !isArr(r.opt.shadow))) return r;
  const back = new Int32Array(r.nv).fill(-1);
  for (let i = 0; i < g1.index.length; i++) back[g1.index[i]] = g1.index[i];
  const o = { ...r, opt: { ...r.opt } };
  if (isArr(o.opt.shadow)) o.opt.shadow = reindex(o.opt.shadow, back);
  if (Array.isArray(o.opt.levels))
    o.opt.levels = o.opt.levels.map((l) => (l.index && !l.geometry ? { ...l, index: reindex(l.index, back) } : l));
  return o;
}

export function joined(list) {
  if (list.length === 1) return list[0];
  const a = list[0],
    nv = list.reduce((s, r) => s + r.nv, 0),
    o = { ...a, nv, side: null, opt: a.opt && { ...a.opt }, asked: list.some((r) => r.asked) };
  for (const k in SIDE) {
    const any = list.find((r) => r.side?.[k]);
    if (!any) continue;
    const A = ((o.side ||= {})[k] = new SIDE[k](nv).fill(FILL[k]));
    let v = 0,
      base = 0;
    for (const r of list) {
      const B = r.side?.[k];
      if (k === 'pieces') {
        let top = 0;
        if (B)
          for (let i = 0; i < r.nv; i++) {
            A[v + i] = base + B[i];
            if (B[i] > top) top = B[i];
          }
        else A.fill(base, v, v + r.nv);
        base += top + 1;
      } else if (B) A.set(B, v);
      v += r.nv;
    }
  }
  if (o.opt) {
    for (const k of PER_VERTEX) delete o.opt[k];
    if (list.some((r) => r.opt?.levels || r.opt?.poses)) {
      delete o.opt.levels;
      delete o.opt.poses;
    }
    if (list.some((r) => isArr(r.opt?.shadow))) {
      const J = [];
      let v = 0;
      for (const r of list) {
        if (isArr(r.opt?.shadow)) for (const i of r.opt.shadow) J.push(i + v);
        v += r.nv;
      }
      o.opt.shadow = Uint32Array.from(J);
    }
  }
  return tie(o);
}

const moved = (P, M) => {
  const Q = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    for (let c = 0; c < 3; c++) Q[i + c] = M[c * 4] * x + M[c * 4 + 1] * y + M[c * 4 + 2] * z + M[c * 4 + 3];
  }
  return Q;
};

export function placed(r, M, level, full) {
  if (!r.opt || !(r.opt.levels || r.opt.poses)) return r;
  const o = { ...r, opt: { ...r.opt } },
    s = M ? Math.hypot(M[0], M[4], M[8]) || 1 : 1,
    fill = filler(full);
  if (Array.isArray(o.opt.levels))
    o.opt.levels = o.opt.levels
      .map((l) => {
        const q = { ...l };
        if (l.geometry?.position) q.geometry = level(fill(l.geometry));
        if (l.error != null && s !== 1) q.error = l.error * s;
        return q;
      })
      .filter((l) => l.index || l.geometry);
  if (M && Array.isArray(o.opt.poses)) o.opt.poses = o.opt.poses.map((P) => moved(P, M));
  return o;
}

export const levelOf = (g, complete) => {
  const o = dress(complete(g), { nv: g.position.length / 3, side: sideOf(g) });
  const miss = ['color', 'extra'].filter((k) => !g[k]);
  if (miss.length) Object.defineProperty(o, 'lacks', { value: miss });
  return o;
};

export function follow(r, g, near, keys = ['wind']) {
  if (!Array.isArray(r?.opt?.levels) || !g.wind) return r;
  let f = null;
  const levels = r.opt.levels.map((l) => {
    const L = l.geometry;
    if (!L?.position) return l;
    f ||= near(g.position);
    const P = L.position,
      n = P.length / 3,
      o = { ...L };
    for (const k of [...keys, ...(L.lacks || [])]) {
      const s = STRIDE[k],
        A = g[k];
      if (!A) continue;
      const B = (o[k] = new Float32Array(n * s));
      for (let i = 0; i < n; i++) {
        const v = f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (v >= 0) for (let c = 0; c < s; c++) B[i * s + c] = A[v * s + c];
      }
    }
    return { ...l, geometry: o };
  });
  return { ...r, opt: { ...r.opt, levels } };
}

export const tracked = (d) => !!d && typeof d === 'object' && d.nv != null && 'opt' in d;
export function fromTracked(d) {
  if (!d.opt) return { opt: null, asked: true };
  const { asked, ...opt } = d.opt;
  return { opt, asked: !!asked };
}
export function toTracked(d, r) {
  const side = {};
  let any = false;
  for (const k of ['ao', 'sun', 'rough'])
    if (r.side?.[k]) {
      side[k] = r.side[k];
      any = true;
    }
  return {
    ...d,
    opt: r.opt && { ...r.opt, asked: r.asked },
    side: any ? side : null,
    nv: r.nv,
    ...(r.placed != null ? { placed: r.placed } : {}),
  };
}

export function mend(engine, hook, name, r) {
  const d = engine?.dlod?.[hook]?.get?.(name);
  if (!d?.opt || !r.opt) return;
  for (const k of [...PER_VERTEX, 'levels', 'shadow'])
    if (r.opt[k] !== d.opt[k]) {
      if (r.opt[k] === undefined) {
        if (k !== 'pin') delete d.opt[k];
      } else d.opt[k] = r.opt[k];
    }
}
