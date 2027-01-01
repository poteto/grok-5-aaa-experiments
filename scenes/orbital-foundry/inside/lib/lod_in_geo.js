import { normalsOf } from './lod_in_densify.js';
import { buildChain, weld } from './lod_in_cluster.js';
import { warn, list } from './lod_in_reg.js';
export { normalsOf, weld };
const isObj = (o) => o && typeof o === 'object';

export function sampler(map) {
  const { width: w, height: h } = map;
  let D = map.data;
  const sc =
    D instanceof Uint8Array || D instanceof Uint8ClampedArray ? 1 / 255 : D instanceof Uint16Array ? 1 / 65535 : 1;
  const ch = Math.max(1, Math.round(D.length / (w * h))),
    scale = map.scale ?? map.depth ?? 1,
    bias = map.bias ?? 0;
  const [u0, v0, u1, v1] = map.rect || [0, 0, 1, 1],
    rep = !!(map.repeat || (map.wrap && map.wrapU == null && map.wrapV == null));
  const ru = !!(map.wrapU ?? rep),
    rv = !!(map.wrapV ?? rep);
  const at = (x, y) => {
    x = ru ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x;
    y = rv ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y;
    return D[(y * w + x) * ch] * sc;
  };
  return (u, v) => {
    let s = (u - u0) / (u1 - u0),
      t = (v - v0) / (v1 - v0);
    if (ru) s -= Math.floor(s);
    else if (map.rect && (s < 0 || s > 1)) return 0;
    if (rv) t -= Math.floor(t);
    else if (map.rect && (t < 0 || t > 1)) return 0;
    const x = s * w - 0.5,
      y = t * h - 0.5,
      xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi;
    const a = at(xi, yi),
      b = at(xi + 1, yi),
      c = at(xi, yi + 1),
      d = at(xi + 1, yi + 1);
    return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy - bias) * scale;
  };
}
export function boundsOf(P) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (lo[0] > hi[0]) return { min: [0, 0, 0], max: [0, 0, 0], sphere: [0, 0, 0, 0] };
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  return { min: lo, max: hi, sphere: [...c, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2] };
}

function closest(px, py, pz, P, a, b, c, o) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    abx = P[b] - ax,
    aby = P[b + 1] - ay,
    abz = P[b + 2] - az,
    acx = P[c] - ax,
    acy = P[c + 1] - ay,
    acz = P[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  let v = 0,
    w = 0;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz;
      const vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          w = (d4 - d3) / (d4 - d3 + (d5 - d6));
          v = 1 - w;
        } else {
          const den = 1 / (va + vb + vc || 1);
          v = vb * den;
          w = vc * den;
        }
      }
    }
  }
  o[0] = 1 - v - w;
  o[1] = v;
  o[2] = w;
  const x = apx - abx * v - acx * w,
    y = apy - aby * v - acy * w,
    z = apz - abz * v - acz * w;
  return x * x + y * y + z * z;
}
/*                                                                                                         */
export function locator(P, I) {
  const T = I.length / 3,
    B = boundsOf(P),
    ext = Math.max(B.max[0] - B.min[0], B.max[1] - B.min[1], B.max[2] - B.min[2], 1e-6);
  let area = 0;
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  const cell = Math.max(ext / 96, Math.sqrt(area / Math.max(T, 1)) * 2, 1e-5);
  const dim = [0, 1, 2].map((k) => Math.max(1, Math.min(127, Math.ceil((B.max[k] - B.min[k]) / cell))));
  const cs = [0, 1, 2].map((k) => Math.max((B.max[k] - B.min[k]) / dim[k], 1e-6));
  const ci = (v, k) => {
    const q = Math.floor((v - B.min[k]) / cs[k]);
    return q < 0 ? 0 : q >= dim[k] ? dim[k] - 1 : q;
  };
  const key = (x, y, z) => (z * dim[1] + y) * dim[0] + x,
    nc = dim[0] * dim[1] * dim[2];
  const cnt = new Uint32Array(nc + 1),
    span = new Int32Array(T * 6);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) {
      span[t * 6 + k] = ci(Math.min(P[a + k], P[b + k], P[c + k]), k);
      span[t * 6 + 3 + k] = ci(Math.max(P[a + k], P[b + k], P[c + k]), k);
    }
    for (let z = span[t * 6 + 2]; z <= span[t * 6 + 5]; z++)
      for (let y = span[t * 6 + 1]; y <= span[t * 6 + 4]; y++)
        for (let x = span[t * 6]; x <= span[t * 6 + 3]; x++) cnt[key(x, y, z) + 1]++;
  }
  for (let i = 0; i < nc; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, nc),
    list = new Uint32Array(cnt[nc]);
  for (let t = 0; t < T; t++)
    for (let z = span[t * 6 + 2]; z <= span[t * 6 + 5]; z++)
      for (let y = span[t * 6 + 1]; y <= span[t * 6 + 4]; y++)
        for (let x = span[t * 6]; x <= span[t * 6 + 3]; x++) list[fill[key(x, y, z)]++] = t;
  const seen = new Uint32Array(T),
    bb = [0, 0, 0],
    cmin = Math.min(...cs.filter((c, k) => dim[k] > 1), Math.max(...cs));
  let stamp = 0;
  return (x, y, z, out = { tri: -1, b: [1, 0, 0], d: Infinity }) => {
    stamp++;
    let best = Infinity;
    out.tri = -1;
    const cx = ci(x, 0),
      cy = ci(y, 1),
      cz = ci(z, 2),
      lim = Math.max(...dim);
    const outside = Math.hypot(
      Math.max(B.min[0] - x, 0, x - B.max[0]),
      Math.max(B.min[1] - y, 0, y - B.max[1]),
      Math.max(B.min[2] - z, 0, z - B.max[2]),
    );
    for (let r = 0; r <= lim; r++) {
      for (let k = Math.max(0, cz - r); k <= Math.min(dim[2] - 1, cz + r); k++)
        for (let j = Math.max(0, cy - r); j <= Math.min(dim[1] - 1, cy + r); j++) {
          const edgeRow = Math.abs(k - cz) === r || Math.abs(j - cy) === r;
          for (let i = Math.max(0, cx - r); i <= Math.min(dim[0] - 1, cx + r); i++) {
            if (!edgeRow && Math.abs(i - cx) !== r) {
              i = cx + r - 1;
              continue;
            }
            const q = key(i, j, k);
            for (let e = cnt[q]; e < cnt[q + 1]; e++) {
              const t = list[e];
              if (seen[t] === stamp) continue;
              seen[t] = stamp;
              const d = closest(x, y, z, P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, bb);
              if (d < best) {
                best = d;
                out.tri = t;
                out.b[0] = bb[0];
                out.b[1] = bb[1];
                out.b[2] = bb[2];
              }
            }
          }
        }
      if (out.tri >= 0 && Math.sqrt(best) <= r * cmin + outside * 0) break;
    }
    out.d = Math.sqrt(best);
    return out;
  };
}
/*                                                                                                                                               */
export function bindTo(fine, cage) {
  const find = locator(cage.positions, cage.indices),
    n = fine.positions.length / 3,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3),
    dist = new Float32Array(n),
    o = { tri: -1, b: [1, 0, 0], d: 0 };
  for (let i = 0; i < n; i++) {
    find(fine.positions[i * 3], fine.positions[i * 3 + 1], fine.positions[i * 3 + 2], o);
    const t = Math.max(o.tri, 0) * 3;
    for (let k = 0; k < 3; k++) {
      tri[i * 3 + k] = cage.indices[t + k];
      bary[i * 3 + k] = o.b[k];
    }
    dist[i] = o.d;
  }
  return { tri, bary, dist };
}
/*                                                              */
export function carry(B, A, s = 1, nearest = false) {
  if (!A) return null;
  const n = B.tri.length / 3,
    o = new Float32Array(n * s);
  for (let i = 0; i < n; i++) {
    if (nearest) {
      let m = 0;
      for (let k = 1; k < 3; k++) if (B.bary[i * 3 + k] > B.bary[i * 3 + m]) m = k;
      for (let c = 0; c < s; c++) o[i * s + c] = A[B.tri[i * 3 + m] * s + c];
      continue;
    }
    for (let c = 0; c < s; c++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += A[B.tri[i * 3 + k] * s + c] * B.bary[i * 3 + k];
      o[i * s + c] = v;
    }
  }
  return o;
}

/*                                                                                                     */
export function measureError(fine, coarse, samples = 1500) {
  if (!coarse.indices.length || !fine.indices.length) return Infinity;
  const one = (A, B) => {
    const find = locator(B.positions, B.indices),
      T = A.indices.length / 3,
      step = Math.max(1, Math.floor(T / samples)),
      ds = [],
      o = { tri: -1, b: [0, 0, 0], d: 0 },
      P = A.positions;
    for (let t = 0; t < T; t += step) {
      const a = A.indices[t * 3] * 3,
        b = A.indices[t * 3 + 1] * 3,
        c = A.indices[t * 3 + 2] * 3;
      ds.push(
        find((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, o).d,
      );
      ds.push(find(P[a], P[a + 1], P[a + 2], o).d);
    }
    ds.sort((x, y) => x - y);
    return ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))];
  };
  return Math.max(one(fine, coarse), one(coarse, fine));
}
export function pinOf(spec) {
  if (spec === true) return () => 1;
  if (!spec) return null;
  if (typeof spec === 'function')
    return (x, y, z, at) => {
      const v = +spec(x, y, z, at);
      return v > 0 ? Math.min(1, v) : 0;
    };
  let L = isObj(spec) ? spec.shapes || spec.list || [...(spec.spheres || []), ...(spec.capsules || [])] : spec,
    fade = isObj(spec) ? spec.fade : undefined;
  if (!Array.isArray(L) || !L.length) return null;
  if (typeof L[0] === 'number') L = [L];
  const S = L.filter((q) => q && q.length >= 4).map((q) =>
    q.length >= 7 ? [...q.slice(0, 7)] : [q[0], q[1], q[2], q[0], q[1], q[2], q[3]],
  );
  if (!S.length) return null;
  return (x, y, z) => {
    let best = 0;
    for (const s of S) {
      const ax = s[3] - s[0],
        ay = s[4] - s[1],
        az = s[5] - s[2],
        l2 = ax * ax + ay * ay + az * az;
      let t = l2 > 0 ? ((x - s[0]) * ax + (y - s[1]) * ay + (z - s[2]) * az) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - s[0] - ax * t, y - s[1] - ay * t, z - s[2] - az * t) - s[6],
        f = fade ?? s[6] * 0.5;
      if (d <= 0) return 1;
      if (d < f) {
        const u = 1 - d / f,
          w = u * u * (3 - 2 * u);
        if (w > best) best = w;
      }
    }
    return best;
  };
}

const KINDS = ['levels', 'displace', 'build', 'chunks', 'mesh'];
export const isBay = (m) => isObj(m) && !!(m.idx && (m.f || m.u));
export const isMesh = (m) => isObj(m) && !!(m.positions || isBay(m) || (m.v && m.i && !m.levels) || m.mesh?.positions);
const kindOf = (s) =>
  isObj(s)
    ? KINDS.find(
        (k) =>
          s[k] != null &&
          !(
            k === 'mesh' &&
            s.mesh?.positions &&
            s.parts &&
            s.parts[0]?.start != null &&
            !s.parts[0].dense &&
            s.error != null
          ),
      )
    : null;
const isLevel = (x) =>
  isObj(x) &&
  ((isMesh(x) && !x.levels && !x.displace && !x.chunks) || (x.error != null && typeof x.build === 'function'));
export function sources(d) {
  if (typeof d === 'function') return [{ kind: 'build', build: d }];
  if (!isObj(d)) return [];
  if (d.__wrap) return sources(d.__wrap).map((s) => ({ ...s, __range: d.__range, __v0: d.__v0 }));
  if (Array.isArray(d)) return d.length && d.every(isLevel) ? [{ kind: 'levels', levels: d }] : d.flatMap(sources);
  if (d.lazy && typeof d.lazy === 'object' && typeof d.lazy.build === 'function' && !d.levels) {
    const { lazy, ...o } = d;
    d = { ...o, reach: o.reach ?? lazy.reach, levels: [{ error: 0, tris: lazy.tris, build: lazy.build }] };
  }
  if (d.refine && typeof d.refine === 'object') {
    const { refine, ...o } = d,
      g = {
        ...o,
        kind: 'displace',
        displace: { gpu: true, ...refine },
        reach: o.reach ?? refine.depth,
        parts: refine.parts ?? o.parts,
      };
    for (const k of ['levels', 'mesh', 'build', 'chunks', 'instances']) delete g[k];
    return KINDS.some((k) => o[k] != null) ? [...sources(o), g] : [g];
  }
  if (d.kind && KINDS.includes(d.kind) && d[d.kind] != null) return [d];
  const k = kindOf(d);
  if (k) return [{ ...d, kind: k }];
  if (isMesh(d)) return [{ kind: 'mesh', mesh: d }];
  warn('unknown dense source with keys ' + Object.keys(d).join(','));
  return [];
}
const bare = (n) => String(n ?? '').replace(/^(crew[-.]|bay-)/, '');
export function matcher(sel) {
  if (sel == null) return () => true;
  if (typeof sel === 'function') return (n, x) => !!sel(x ?? n, n);
  if (sel instanceof RegExp)
    return (n) => {
      sel.lastIndex = 0;
      return sel.test(String(n ?? ''));
    };
  if (Array.isArray(sel)) {
    const m = sel.map(matcher);
    return (n, x) => m.some((f) => f(n, x));
  }
  if (typeof sel === 'number') return (n, x, i) => i === sel;
  sel = String(sel);
  if (sel.includes('*')) {
    const re = new RegExp(
      '^' +
        sel
          .split('*')
          .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('.*') +
        '$',
    );
    return (n) => re.test(String(n ?? '')) || re.test(bare(n));
  }
  const b = bare(sel);
  return (n) => n === sel || bare(n) === b;
}
const f32 = (a) =>
  !a
    ? null
    : a instanceof Float32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Float32Array.from(a.flat(2))
        : Float32Array.from(a);
const u32 = (a) =>
  !a
    ? null
    : a instanceof Uint32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Uint32Array.from(a.flat(2))
        : Uint32Array.from(a);

export const CH = {
  uvs: [2, 0],
  edges: [1, 0],
  ao: [1, 0],
  pid: [1, 1],
  ext: [1, 1],
  bext: [2, 1],
  tan: [3, 0],
  aux: [1, 0],
  tag: [1, 1],
};
export function fromBay(D) {
  if (typeof D.data === 'function') D = D.data();
  const n = D.nv ?? (D.f || D.u).length / 16,
    F = D.f || new Float32Array(D.u.buffer, D.u.byteOffset, D.u.length),
    U = D.u || new Uint32Array(F.buffer, F.byteOffset, F.length);
  const m = {
    n,
    positions: new Float32Array(n * 3),
    normals: new Float32Array(n * 3),
    uvs: new Float32Array(n * 2),
    bext: new Float32Array(n * 2),
    tan: new Float32Array(n * 3),
    ao: new Float32Array(n),
    aux: new Float32Array(n),
    tag: new Uint32Array(n),
    indices: u32(D.idx),
  };
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    for (let k = 0; k < 3; k++) {
      m.positions[i * 3 + k] = F[o + k];
      m.normals[i * 3 + k] = F[o + 3 + k];
      m.tan[i * 3 + k] = F[o + 10 + k];
    }
    m.uvs[i * 2] = F[o + 6];
    m.uvs[i * 2 + 1] = F[o + 7];
    m.bext[i * 2] = F[o + 8];
    m.bext[i * 2 + 1] = F[o + 9];
    m.ao[i] = F[o + 13];
    m.aux[i] = F[o + 14];
    m.tag[i] = U[o + 15];
  }
  return m;
}
export function toBay(m) {
  const n = m.n,
    b = new ArrayBuffer(n * 64),
    F = new Float32Array(b),
    U = new Uint32Array(b);
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    for (let k = 0; k < 3; k++) {
      F[o + k] = m.positions[i * 3 + k];
      F[o + 3 + k] = m.normals[i * 3 + k];
      F[o + 10 + k] = m.tan[i * 3 + k];
    }
    F[o + 6] = m.uvs[i * 2];
    F[o + 7] = m.uvs[i * 2 + 1];
    F[o + 8] = m.bext[i * 2];
    F[o + 9] = m.bext[i * 2 + 1];
    F[o + 13] = m.ao[i];
    F[o + 14] = m.aux[i];
    U[o + 15] = m.tag[i];
  }
  return U;
}
export function toMesh(m) {
  if (!m) return null;
  if (isBay(m)) return fromBay(m);
  if (m.v && m.i && !m.positions) {
    const n = m.n ?? Math.floor(m.v.length / 10),
      V = m.v,
      o = {
        n,
        positions: new Float32Array(n * 3),
        normals: new Float32Array(n * 3),
        uvs: new Float32Array(n * 2),
        edges: new Float32Array(n),
        ao: new Float32Array(n),
        indices: u32(m.i).slice(0, m.m ?? m.i.length),
      };
    for (let i = 0; i < n; i++) {
      const q = i * 10;
      for (let k = 0; k < 3; k++) {
        o.positions[i * 3 + k] = V[q + k];
        o.normals[i * 3 + k] = V[q + 3 + k];
      }
      o.uvs[i * 2] = V[q + 6];
      o.uvs[i * 2 + 1] = V[q + 7];
      o.edges[i] = V[q + 8];
      o.ao[i] = V[q + 9];
    }
    return o;
  }
  const s = m.mesh?.positions ? m.mesh : m,
    P = f32(s.positions);
  if (!P) return null;
  const n = Math.floor(P.length / 3),
    I = s.indices ? u32(s.indices) : Uint32Array.from({ length: n }, (_, i) => i);
  let N = f32(s.normals);
  if (!N || N.length !== n * 3) N = normalsOf(P, I, n, null, 0).per;
  const fit = (a, k) => {
    a = f32(a);
    return a && a.length === n * k ? a : null;
  };
  return {
    n,
    positions: P,
    normals: N,
    indices: I,
    uvs: fit(s.uvs || s.uv, 2),
    edges: fit(s.edges || s.mask || s.edge, 1),
    ao: fit(s.ao, 1),
    parts: m.parts || s.parts,
    partIds: s.partIds,
    bind: s.bind || m.bind,
    mat: m.mat,
  };
}
/*                                                                                       */
export function fitIslands(m, fit, ext, half2) {
  const n = m.n,
    I = m.indices,
    uv = (m.uvs = Float32Array.from(m.uvs)),
    N = m.normals,
    par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (!fit[m.pid[a]]) continue;
    const r = find(a),
      b = find(I[t + 1]);
    if (b !== r) par[b] = r;
    const c = find(I[t + 2]);
    if (c !== r) par[c] = r;
  }
  const bb = new Float32Array(n * 4);
  for (let i = 0; i < n; i++)
    if (par[i] === i) {
      bb[i * 4] = bb[i * 4 + 1] = 1e30;
      bb[i * 4 + 2] = bb[i * 4 + 3] = -1e30;
    }
  for (let i = 0; i < n; i++) {
    if (!fit[m.pid[i]]) continue;
    const o = (par[i] = find(i)) * 4,
      u = uv[i * 2],
      v = uv[i * 2 + 1];
    bb[o] = Math.min(bb[o], u);
    bb[o + 1] = Math.min(bb[o + 1], v);
    bb[o + 2] = Math.max(bb[o + 2], u);
    bb[o + 3] = Math.max(bb[o + 3], v);
  }
  for (let i = 0; i < n; i++)
    if (fit[m.pid[i]]) {
      const r = par[i] * 3,
        k = i * 3;
      if (N[r] * N[k] + N[r + 1] * N[k + 1] + N[r + 2] * N[k + 2] < 0.98) bb[par[i] * 4 + 2] = bb[par[i] * 4] = 0;
    }
  for (let i = 0; i < n; i++) {
    if (!fit[m.pid[i]]) continue;
    const o = par[i] * 4,
      w = bb[o + 2] - bb[o],
      h = bb[o + 3] - bb[o + 1];
    if (w >= 0.05 && h >= 0.05 && w < 60000 && h < 60000) {
      uv[i * 2] -= bb[o];
      uv[i * 2 + 1] -= bb[o + 1];
      ext[i] = half2(w, h);
    }
  }
}
/*                                    */
export function reduce(m, src, baseTris) {
  const n0 = m.indices.length / 3,
    L = [{ indices: m.indices, error: 0 }];
  if (src.reduce === false || n0 < 600) return L;
  const ratios = [0.4, 0.16, 0.06].filter((r) => n0 * r > Math.max(200, baseTris * 1.3));
  if (!ratios.length) return L;
  let sep = m.tag || m.pid;
  const flat = [].concat(src.flat || []).filter((k) => m[k === 'mask' ? 'edges' : k]);
  if (flat.length) {
    const ids = new Map();
    sep = new Uint32Array(m.n);
    for (let i = 0; i < m.n; i++) {
      let key = String((m.tag || m.pid)?.[i] ?? 0);
      for (const f of flat) {
        const k = f === 'mask' ? 'edges' : f;
        for (let c = 0; c < CH[k][0]; c++) key += '|' + m[k][i * CH[k][0] + c];
      }
      let v = ids.get(key);
      if (v === undefined) ids.set(key, (v = ids.size));
      sep[i] = v;
    }
  }
  try {
    const ch = buildChain(
      { positions: m.positions, indices: m.indices },
      { ratios, lockBorder: true, dropSmall: src.keepSmall ? 0 : 0.5, separate: sep || undefined },
    );
    return ch.levels.map((l, i) => ({ indices: l.indices, error: i ? Math.max(l.error, 1e-5) : 0 }));
  } catch (e) {
    warn('reduction failed', e);
    return L;
  }
}
