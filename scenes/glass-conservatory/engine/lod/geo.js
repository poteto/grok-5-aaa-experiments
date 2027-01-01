import { weld } from './kit/lod.js';
import { densify as kitDensify, interpolate, normalsOf, edgeForViews, heightMap } from './kit/densify.js';
export { edgeForViews, heightMap };

export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4, ao: 1, sun: 1, rough: 1, skin: 2 };
const FILL = { color: 1, ao: 1, sun: 1 };
const AX = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
export const ID16 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];

export const nv = (g) => g.position.length / 3;
export const tris = (g) => (g?.index?.length || 0) / 3;
export const kitMesh = (g) => ({ positions: g.position, normals: g.normal, indices: g.index });

export function channels(g) {
  const n = nv(g),
    out = [];
  for (const k in CH) {
    const a = g[k];
    if (a && a.length === n * CH[k]) out.push([k, CH[k]]);
  }
  return out;
}

export function normalize(g) {
  if (!g?.position?.length || !g.index?.length) throw new Error('geometry needs position and index');
  const o = { ...g };
  if (!(o.index instanceof Uint32Array)) o.index = Uint32Array.from(o.index);
  for (const k in CH) if (o[k] && !(o[k] instanceof Float32Array)) o[k] = Float32Array.from(o[k]);
  const n = o.position.length / 3;
  for (const k in CH)
    if (o[k] && o[k].length !== n * CH[k]) {
      if (k === 'skin') continue;
      throw new Error(`geometry.${k} has ${o[k].length} values, expected ${n * CH[k]}`);
    }
  if (!o.normal) o.normal = normalsOf(o.position, o.index, n).per;
  return o;
}

export function channel(name) {
  const [c, mode] = String(name).split(':'),
    [k, a] = c.split('.');
  if (!CH[k]) throw new Error('unknown channel ' + name);
  return { k, s: CH[k], i: a ? (AX[a] ?? +a) : 0, mode: mode || '' };
}

export function defaultKeep(g, kind) {
  const keep = [];
  const W = g.wind,
    E = g.extra,
    I = g.index,
    n = nv(g);
  let air = false,
    moves = false;
  if (W)
    for (let i = 0; i < n; i++) {
      if (W[i * 4] > 0 || W[i * 4 + 2] > 0) {
        moves = true;
        if (W[i * 4 + 3] >= 3.9) {
          air = true;
          break;
        }
      }
    }
  if (kind === 'deform') {
    if (W) keep.push('wind.x', 'wind.y');
  } else if (moves) keep.push('wind.y', air ? 'wind.w:air' : 'wind.w:class');
  if (E && kind === 'foliage') keep.push('extra.x:int', 'extra.z');
  const has = new Set(keep.map((k) => k.split(':')[0]));
  for (const [k, A] of [
    ['extra', E],
    ['wind', W],
  ]) {
    if (!A || (k === 'wind' && moves && kind !== 'deform')) continue;
    for (let c = 0; c < 4; c++) {
      const name = k + '.' + 'xyzw'[c];
      if (has.has(name)) continue;
      let varies = false,
        inside = false;
      const v0 = A[I[0] * 4 + c];
      for (let t = 0; t < I.length && !inside; t += 3) {
        const x = A[I[t] * 4 + c];
        if (x !== A[I[t + 1] * 4 + c] || x !== A[I[t + 2] * 4 + c]) inside = true;
        else if (x !== v0) varies = true;
      }
      if (varies && !inside) keep.push(name);
    }
  }
  return keep;
}

const keyOf = (c, v) =>
  c.mode === 'int'
    ? Math.floor(v + 0.005)
    : c.mode === 'round'
      ? Math.round(v)
      : c.mode === 'class'
        ? Math.floor(v * 16)
        : c.mode === 'air'
          ? v >= 3.9
            ? 1
            : 0
          : v;

export function idOf(g, keep) {
  const C = (keep || []).map(channel).filter((c) => g[c.k]);
  if (!C.length) return null;
  const n = nv(g),
    out = new Int32Array(n),
    map = new Map();
  let last = null,
    lastId = 0;
  const cur = new Float64Array(C.length);
  for (let i = 0; i < n; i++) {
    let same = last !== null;
    for (let j = 0; j < C.length; j++) {
      const v = keyOf(C[j], g[C[j].k][i * C[j].s + C[j].i]);
      if (v !== cur[j]) same = false;
      cur[j] = v;
    }
    if (!same) {
      last = cur.join(',');
      lastId = map.get(last);
      if (lastId === undefined) {
        lastId = map.size;
        map.set(last, lastId);
      }
    }
    out[i] = lastId;
  }
  return map.size > 1 ? out : null;
}

export function densify(g0, o = {}) {
  const g = normalize(g0);
  const d = kitDensify(kitMesh(g), o),
    n = d.positions.length / 3;
  const keep = (o.keep || defaultKeep(g, o.kind)).map(channel);
  const out = { position: d.positions, normal: d.normals, index: d.indices };
  for (const [k, s] of channels(g)) {
    if (k === 'position' || k === 'normal') continue;
    const A = interpolate(d, g[k], s),
      K = keep.filter((c) => c.k === k);
    if (k === 'skin') K.push({ i: 0, mode: '' });
    if (K.length)
      for (let i = d.sourceCount; i < n; i++) {
        const a = d.parents[i * 2] * s,
          b = d.parents[i * 2 + 1] * s;
        for (const c of K) {
          const x = A[a + c.i],
            y = A[b + c.i];
          if (keyOf(c, x) !== keyOf(c, y)) {
            if (k === 'wind' || k === 'skin') {
              for (let j = 0; j < s; j++) A[i * s + j] = A[a + j];
              break;
            }
            A[i * s + c.i] = x;
          }
        }
      }
    out[k] = A;
  }
  const src = new Uint32Array(n);
  for (let i = 0; i < n; i++) src[i] = i < d.sourceCount ? i : src[d.parents[i * 2]];
  out.src = src;
  out.edge = d.edge;
  return out;
}

export function extract(g, index) {
  const n = nv(g),
    to = new Int32Array(n).fill(-1),
    I = new Uint32Array(index.length);
  let m = 0;
  const map = new Uint32Array(Math.min(n, index.length));
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (to[v] < 0) {
      to[v] = m;
      map[m++] = v;
    }
    I[i] = to[v];
  }
  const o = { index: I };
  for (const [k, s] of channels(g)) {
    const A = g[k],
      B = (o[k] = new Float32Array(m * s));
    for (let i = 0; i < m; i++) for (let j = 0; j < s; j++) B[i * s + j] = A[map[i] * s + j];
  }
  return { geometry: o, map: map.subarray(0, m) };
}

export function concat(list) {
  const total = list.reduce((a, g) => a + nv(g), 0),
    o = { index: new Uint32Array(list.reduce((a, g) => a + g.index.length, 0)) },
    offsets = [];
  const ks = Object.keys(CH).filter((k) => list.some((g) => g[k] && g[k].length === nv(g) * CH[k]));
  for (const k of ks) {
    o[k] = new Float32Array(total * CH[k]);
    if (FILL[k]) o[k].fill(FILL[k]);
  }
  let v = 0,
    t = 0;
  for (const g of list) {
    offsets.push(v);
    for (const k of ks) if (g[k] && g[k].length === nv(g) * CH[k]) o[k].set(g[k], v * CH[k]);
    for (let i = 0; i < g.index.length; i++) o.index[t++] = g.index[i] + v;
    v += nv(g);
  }
  return { geometry: o, offsets };
}

export const xfPoint = (m, o, x, y, z) => [
  m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 3],
  m[o + 4] * x + m[o + 5] * y + m[o + 6] * z + m[o + 7],
  m[o + 8] * x + m[o + 9] * y + m[o + 10] * z + m[o + 11],
];
export const xfScale = (m, o = 0) =>
  Math.sqrt(
    Math.max(
      m[o] ** 2 + m[o + 4] ** 2 + m[o + 8] ** 2,
      m[o + 1] ** 2 + m[o + 5] ** 2 + m[o + 9] ** 2,
      m[o + 2] ** 2 + m[o + 6] ** 2 + m[o + 10] ** 2,
    ),
  );
export const isIdentity = (m, o = 0) => {
  for (let i = 0; i < 12; i++) if (m[o + i] !== ID16[i]) return false;
  return true;
};
export function xfInverse(m, o = 0) {
  const a = m[o],
    b = m[o + 1],
    c = m[o + 2],
    d = m[o + 4],
    e = m[o + 5],
    f = m[o + 6],
    g = m[o + 8],
    h = m[o + 9],
    i = m[o + 10];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    det = a * A + b * B + c * C || 1e-20,
    k = 1 / det;
  const r = [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    0,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    0,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
    0,
  ];
  for (let j = 0; j < 3; j++)
    r[j * 4 + 3] = -(r[j * 4] * m[o + 3] + r[j * 4 + 1] * m[o + 7] + r[j * 4 + 2] * m[o + 11]);
  return r;
}

export function transform(g, m, o = 0) {
  const n = nv(g),
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    inv = xfInverse(m, o);
  for (let i = 0; i < n * 3; i += 3) {
    const x = g.position[i],
      y = g.position[i + 1],
      z = g.position[i + 2];
    for (let r = 0; r < 3; r++)
      P[i + r] = m[o + r * 4] * x + m[o + r * 4 + 1] * y + m[o + r * 4 + 2] * z + m[o + r * 4 + 3];
    const a = g.normal[i],
      b = g.normal[i + 1],
      c = g.normal[i + 2];
    const u = inv[0] * a + inv[4] * b + inv[8] * c,
      v = inv[1] * a + inv[5] * b + inv[9] * c,
      w = inv[2] * a + inv[6] * b + inv[10] * c,
      l = Math.hypot(u, v, w) || 1;
    N[i] = u / l;
    N[i + 1] = v / l;
    N[i + 2] = w / l;
  }
  return { ...g, position: P, normal: N };
}

export function splitBy(g, test) {
  const P = g.position,
    I = g.index,
    A = new Uint32Array(I.length),
    B = new Uint32Array(I.length);
  let a = 0,
    b = 0;
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t] * 3,
      j = I[t + 1] * 3,
      k = I[t + 2] * 3;
    if (
      test((P[i] + P[j] + P[k]) / 3, (P[i + 1] + P[j + 1] + P[k + 1]) / 3, (P[i + 2] + P[j + 2] + P[k + 2]) / 3, t / 3)
    ) {
      A[a++] = I[t];
      A[a++] = I[t + 1];
      A[a++] = I[t + 2];
    } else {
      B[b++] = I[t];
      B[b++] = I[t + 1];
      B[b++] = I[t + 2];
    }
  }
  return [A.slice(0, a), B.slice(0, b)];
}

export function sphereOf(P, I) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity],
    n = I ? I.length : P.length / 3;
  for (let q = 0; q < n; q++) {
    const i = (I ? I[q] : q) * 3;
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  if (!n) return [0, 0, 0, 0];
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  let r = 0;
  for (let q = 0; q < n; q++) {
    const i = (I ? I[q] : q) * 3;
    const d = (P[i] - c[0]) ** 2 + (P[i + 1] - c[1]) ** 2 + (P[i + 2] - c[2]) ** 2;
    if (d > r) r = d;
  }
  return [c[0], c[1], c[2], Math.sqrt(r)];
}

export function pieces(g) {
  const W = weld(kitMesh(g)),
    up = new Int32Array(W.count);
  for (let i = 0; i < W.count; i++) up[i] = i;
  const find = (a) => {
    while (up[a] !== a) {
      up[a] = up[up[a]];
      a = up[a];
    }
    return a;
  };
  const I = g.index;
  for (let t = 0; t < I.length; t += 3) {
    const a = find(W.id[I[t]]);
    up[find(W.id[I[t + 1]])] = a;
    up[find(W.id[I[t + 2]])] = a;
  }
  const id = new Int32Array(nv(g)),
    map = new Int32Array(W.count).fill(-1);
  let count = 0;
  for (let i = 0; i < id.length; i++) {
    const r = find(W.id[i]);
    if (map[r] < 0) map[r] = count++;
    id[i] = map[r];
  }
  return { id, count };
}

export function nearestIndex(P, cell) {
  const n = P.length / 3,
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6);
  cell ||= Math.max(ext / 64, 1e-5);
  const dim = lo.map((v, k) => Math.min(256, Math.floor((hi[k] - v) / cell) + 1));
  cell = Math.max(cell, ext / 255);
  for (let k = 0; k < 3; k++) dim[k] = Math.floor((hi[k] - lo[k]) / cell) + 1;
  const [X, Y, Z] = dim,
    at = (x, y, z) => (z * Y + y) * X + x;
  const cl = (v, k) => Math.min(dim[k] - 1, Math.max(0, Math.floor((v - lo[k]) / cell)));
  const start = new Int32Array(X * Y * Z + 1),
    list = new Int32Array(n),
    cid = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = at(cl(P[i * 3], 0), cl(P[i * 3 + 1], 1), cl(P[i * 3 + 2], 2));
    cid[i] = c;
    start[c + 1]++;
  }
  for (let c = 0; c < X * Y * Z; c++) start[c + 1] += start[c];
  const fill = start.slice(0, -1);
  for (let i = 0; i < n; i++) list[fill[cid[i]]++] = i;
  const maxR = Math.max(X, Y, Z);
  return (x, y, z, accept, reach = Infinity) => {
    const cx = cl(x, 0),
      cy = cl(y, 1),
      cz = cl(z, 2);
    let best = -1,
      bd = reach * reach;
    const lim = Math.min(maxR, Math.ceil(reach / cell) + 1);
    for (let r = 0; r <= lim; r++) {
      if (best >= 0 && (r - 1) * cell > Math.sqrt(bd)) break;
      for (let k = Math.max(0, cz - r); k <= Math.min(Z - 1, cz + r); k++)
        for (let j = Math.max(0, cy - r); j <= Math.min(Y - 1, cy + r); j++) {
          const edge = Math.abs(k - cz) === r || Math.abs(j - cy) === r;
          for (let i = Math.max(0, cx - r); i <= Math.min(X - 1, cx + r); i++) {
            if (!edge && Math.abs(i - cx) !== r) {
              if (i < cx + r) i = cx + r - 1;
              continue;
            }
            const c = at(i, j, k);
            for (let q = start[c]; q < start[c + 1]; q++) {
              const v = list[q],
                d = (P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2;
              if (d < bd && (!accept || accept(v))) {
                bd = d;
                best = v;
              }
            }
          }
        }
    }
    return best;
  };
}
