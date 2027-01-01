import { m4inv, m4p } from './api.js';
export const DEFORM = { version: 2 };
const warn = (m) => console.warn('soft: ' + m);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]),
  norm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
const FIELDS = [
  'name',
  'group',
  'parts',
  'origin',
  'axis',
  'up',
  'length',
  'radius',
  'size',
  'travel',
  'bulge',
  'pin',
  'carry',
  'stiffness',
  'mass',
  'material',
];
const matcher = (names) => {
  const L = list(names).map(String);
  return (n) => n != null && L.some((q) => (q.endsWith('*') ? String(n).startsWith(q.slice(0, -1)) : String(n) === q));
};
/*                       */
export function xform(m, P, out, n = P.length) {
  for (let i = 0; i < n; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return out;
}
export function boxOf(P, n = P.length, pad = 0) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (lo[0] > hi[0]) return null;
  for (let k = 0; k < 3; k++) {
    lo[k] -= pad;
    hi[k] += pad;
  }
  return finishBox(lo, hi);
}
export const finishBox = (min, max) => ({
  min,
  max,
  center: [0, 1, 2].map((k) => (min[k] + max[k]) / 2),
  radius: len(sub(max, min)) / 2,
});
export const unionBox = (a, b) =>
  !a
    ? b
    : !b
      ? a
      : finishBox(
          a.min.map((v, k) => Math.min(v, b.min[k])),
          a.max.map((v, k) => Math.max(v, b.max[k])),
        );
/*                                                 */
export function regionOf(model, d) {
  let r;
  if (typeof d.soft === 'string') {
    r = list(model.meta?.soft).find((s) => s.name === d.soft);
    if (!r) return null;
  } else r = typeof d.soft === 'object' && d.soft ? { ...d.soft } : {};
  r = { ...r };
  for (const k of FIELDS) if (d[k] != null && !(k === 'material' && r.material) && !(k === 'name')) r[k] = d[k];
  if (r.group == null && r.parts == null) return null;
  return r;
}
/*                                                                                                   */

function direct(model, r) {
  const M = model.mesh,
    n = M.positions.length / 3,
    rest = Float32Array.from(M.positions),
    nrm = Float32Array.from(M.normals),
    idx = Uint32Array.from(M.indices);
  const G = {
    n,
    rest,
    nrm,
    idx,
    bounds: boxOf(rest) || finishBox([0, 0, 0], [0, 0, 0]),
    direct: true,
    group: 'root',
    region: r,
    cl: Int32Array.from({ length: n }, (_, i) => i),
    tri: idx,
    acc: new Float32Array(n * 3),
    outN: new Float32Array(n * 3),
  };
  G.cn = n;
  G.base = new Float32Array(G.acc);
  accumulate(G, rest);
  G.base.set(G.acc);
  G.partIds = model.parts.map((p, i) => p.id ?? i);
  G.partNames = model.parts.map((p) => p.name);
  G.soft = resolve(r, G.bounds);
  return G;
}
export function extract(model, r) {
  if (r.direct) return direct(model, r);
  const M = model.mesh,
    parts = model.parts || [],
    I0 = M.indices,
    nT = Math.floor(I0.length / 3);
  const named = r.parts != null ? matcher(r.parts) : null,
    carry = matcher(r.carry);
  const instanced = new Set((M.instances || model.instances || []).flatMap((s) => s.parts || []));
  const sel = parts.map(
    (p) =>
      (!named || named(p.name) || (r.carry && carry(p.name))) && (r.group == null || (p.group || 'root') === r.group),
  );
  let group = r.group;
  parts.forEach((p, i) => {
    if (!sel[i]) return;
    if (instanced.has(p.id)) {
      warn(`${p.name} is instanced and stays rigid`);
      sel[i] = false;
      return;
    }
    group ??= p.group || 'root';
    if ((p.group || 'root') !== group) {
      warn(`${p.name} is in group ${p.group}, not ${group}; it stays rigid`);
      sel[i] = false;
    }
  });
  if (!sel.some(Boolean)) return null;
  const byId = new Map(parts.map((p, i) => [p.id ?? i, i])),
    tPart = new Int32Array(nT).fill(-1);
  parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null)
      tPart.fill(i, Math.floor(p.start / 3), Math.min(nT, Math.floor((p.start + p.count) / 3)));
  });
  const map = new Int32Array(M.positions.length / 3).fill(-1),
    src = [],
    idx = [],
    rigid = [];
  for (let t = 0; t < nT; t++) {
    let p = tPart[t];
    if (p < 0) p = byId.get(M.partIds ? M.partIds[I0[t * 3]] : 0) ?? 0;
    if (!sel[p]) continue;
    const c = r.carry && carry(parts[p].name) ? 1 : 0;
    for (let k = 0; k < 3; k++) {
      const v = I0[t * 3 + k];
      if (map[v] < 0) {
        map[v] = src.length;
        src.push(v);
        rigid.push(c);
      }
      idx.push(map[v]);
    }
  }
  if (!idx.length) return null;
  const rest = new Float32Array(src.length * 3),
    nrm = new Float32Array(src.length * 3);
  src.forEach((v, i) => {
    for (let k = 0; k < 3; k++) {
      rest[i * 3 + k] = M.positions[v * 3 + k];
      nrm[i * 3 + k] = M.normals ? M.normals[v * 3 + k] : 0;
    }
  });
  const G = surface(rest, nrm, Uint32Array.from(idx), Uint8Array.from(rigid));
  G.src = Int32Array.from(src);
  G.map = map;
  G.group = group;
  G.partIds = parts.filter((p, i) => sel[i]).map((p) => p.id);
  G.partNames = [...new Set(parts.filter((p, i) => sel[i]).map((p) => p.name))];
  G.region = r;
  G.soft = resolve(r, G.bounds);
  return G;
}
/*                                        */
export function resolve(r, b) {
  const ext = sub(b.max, b.min),
    c = b.center;
  const k = ext.indexOf(Math.min(...ext)),
    axis = norm(r.axis || [0, 1, 2].map((i) => (i === k ? 1 : 0)));
  let up = r.up || (Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  up = sub(
    up,
    axis.map((v) => v * dot(up, axis)),
  );
  if (len(up) < 1e-4) up = cross(axis, [0.3, 0.5, 0.8]);
  up = norm(up);
  const side = cross(axis, up),
    along = (a) => ext.reduce((s, e, i) => s + Math.abs(e * a[i]), 0);
  const length = Math.max(1e-3, r.length ?? along(axis));
  const origin = r.origin ? Array.from(r.origin) : c.map((v, i) => v - (axis[i] * length) / 2);
  const size = r.size
    ? Array.from(r.size)
    : r.radius
      ? [r.radius, r.radius]
      : [Math.max(1e-3, along(up) / 2), Math.max(1e-3, along(side) / 2)];
  return {
    ...r,
    origin,
    axis,
    up,
    side,
    length,
    radius: r.radius ?? (size[0] + size[1]) / 2,
    size,
    travel: r.travel ?? 0.3 * length,
    bulge: r.bulge ?? 1,
    pin: clamp(r.pin ?? 0, 0, 0.95),
  };
}
/* 
                                                                                               
                                                                                                                   
 */
export function surface(rest, nrm, idx, rigid = null, crease = 40) {
  const n = rest.length / 3,
    b = boxOf(rest) || finishBox([0, 0, 0], [0, 0, 0]);
  const q = 1 / Math.max(1e-6, b.radius * 2e-5);
  const weld = new Int32Array(n),
    cl = new Int32Array(n),
    pointsOf = new Map(),
    members = [],
    wsrc = [],
    wrig = [];
  if (!nrm || !nrm.some((v) => v)) nrm = plainNormals(rest, idx);
  const cs = Math.cos((crease * Math.PI) / 180),
    csrc = [];
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      key = `${Math.round(rest[o] * q)},${Math.round(rest[o + 1] * q)},${Math.round(rest[o + 2] * q)}`,
      rg = rigid ? rigid[i] : 0;
    let w = pointsOf.get(key + rg);
    if (w == null) {
      w = wsrc.length;
      wsrc.push(i);
      wrig.push(rg);
      members.push([]);
      pointsOf.set(key + rg, w);
    }
    weld[i] = w;
    let c = -1;
    for (const k of members[w]) {
      const s = csrc[k] * 3;
      if (nrm[o] * nrm[s] + nrm[o + 1] * nrm[s + 1] + nrm[o + 2] * nrm[s + 2] > cs) {
        c = k;
        break;
      }
    }
    if (c < 0) {
      c = csrc.length;
      csrc.push(i);
      members[w].push(c);
    }
    cl[i] = c;
  }
  const W = new Float32Array(wsrc.length * 3);
  wsrc.forEach((i, w) => {
    W[w * 3] = rest[i * 3];
    W[w * 3 + 1] = rest[i * 3 + 1];
    W[w * 3 + 2] = rest[i * 3 + 2];
  });
  const G = {
    n,
    rest,
    nrm,
    idx,
    bounds: b,
    weld,
    wsrc: Int32Array.from(wsrc),
    W,
    wn: wsrc.length,
    wrig: Uint8Array.from(wrig),
    cl,
    cn: csrc.length,
    tri: Uint32Array.from(idx, (v) => cl[v]),
    acc: new Float32Array(csrc.length * 3),
    tmp: new Float32Array(W.length),
    outN: new Float32Array(n * 3),
  };
  G.base = new Float32Array(G.acc);
  accumulate(G, rest);
  G.base.set(G.acc);
  return G;
}
/*                                                                                              */
function creased(P, I, deg) {
  const cs = Math.cos((deg * Math.PI) / 180),
    n = P.length / 3,
    out = Uint32Array.from(I),
    sets = [],
    acc = [],
    more = [];
  for (let t = 0; t < I.length; t += 3) {
    const g = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]],
      a = g(I[t]),
      fn = cross(sub(g(I[t + 1]), a), sub(g(I[t + 2]), a)),
      u = norm(fn);
    for (let k = 0; k < 3; k++) {
      const v = I[t + k],
        L = (sets[v] ||= []);
      let e = L.find((e) => dot(e.u, u) > cs);
      if (!e) {
        e = { v: L.length ? n + more.push(v) - 1 : v, u, s: [0, 0, 0] };
        L.push(e);
        acc.push(e);
      }
      for (let j = 0; j < 3; j++) e.s[j] += fn[j];
      out[t + k] = e.v;
    }
  }
  const Q = new Float32Array((n + more.length) * 3),
    N = new Float32Array(Q.length);
  Q.set(P);
  more.forEach((v, j) => Q.copyWithin((n + j) * 3, v * 3, v * 3 + 3));
  for (const e of acc) N.set(norm(e.s), e.v * 3);
  return { P: Q, N, I: out, more };
}
function plainNormals(P, I) {
  const N = new Float32Array(P.length);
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
    for (const o of [a, b, c]) {
      N[o] += x;
      N[o + 1] += y;
      N[o + 2] += z;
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
function accumulate(G, P) {
  const A = G.acc,
    I = G.idx,
    T = G.tri;
  A.fill(0);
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
    let o = T[t] * 3;
    A[o] += x;
    A[o + 1] += y;
    A[o + 2] += z;
    o = T[t + 1] * 3;
    A[o] += x;
    A[o + 1] += y;
    A[o + 2] += z;
    o = T[t + 2] * 3;
    A[o] += x;
    A[o + 1] += y;
    A[o + 2] += z;
  }
  for (let i = 0; i < A.length; i += 3) {
    const l = Math.sqrt(A[i] * A[i] + A[i + 1] * A[i + 1] + A[i + 2] * A[i + 2]);
    if (l > 1e-30) {
      A[i] /= l;
      A[i + 1] /= l;
      A[i + 2] /= l;
    }
  }
}
/*                                                                         */
export function normalsOf(G, P) {
  if (P === G.rest) return G.nrm;
  accumulate(G, P);
  const A = G.base,
    B = G.acc,
    N = G.nrm,
    O = G.outN;
  for (let i = 0; i < G.n; i++) {
    const c = G.cl[i] * 3,
      o = i * 3,
      ax = A[c],
      ay = A[c + 1],
      az = A[c + 2],
      bx = B[c],
      by = B[c + 1],
      bz = B[c + 2];
    const x = N[o],
      y = N[o + 1],
      z = N[o + 2],
      d = ax * bx + ay * by + az * bz;
    if (d < -0.95 && G.direct) {
      O[o] = bx;
      O[o + 1] = by;
      O[o + 2] = bz;
      continue;
    }
    if (d > 0.999999 || d < -0.95 || (bx === 0 && by === 0 && bz === 0)) {
      O[o] = x;
      O[o + 1] = y;
      O[o + 2] = z;
      continue;
    }
    //
    const kx = ay * bz - az * by,
      ky = az * bx - ax * bz,
      kz = ax * by - ay * bx,
      s = (kx * x + ky * y + kz * z) / (1 + d);
    O[o] = x * d + (ky * z - kz * y) + kx * s;
    O[o + 1] = y * d + (kz * x - kx * z) + ky * s;
    O[o + 2] = z * d + (kx * y - ky * x) + kz * s;
  }
  return O;
}
/*                                                         */
function bindCage(G, C, opt) {
  const nc = C.length / 3,
    K = Math.max(1, Math.min(nc, opt.neighbors ?? 6, 12)),
    R = opt.radius > 0 ? opt.radius : Infinity;
  const ix = new Int32Array(G.wn * K),
    wt = new Float32Array(G.wn * K),
    bd = new Float64Array(K),
    bi = new Int32Array(K);
  const cb = boxOf(C) || G.bounds,
    eps = ((cb.radius / Math.cbrt(Math.max(1, nc))) * 0.35) ** 2 + 1e-10;
  const cell = Math.max(1e-4, (cb.radius * 2) / Math.max(1, Math.cbrt(nc / 3))),
    grid = new Map(),
    ci = (v) => Math.floor(v / cell),
    hk = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  if (nc > 400)
    for (let j = 0; j < nc; j++) {
      const h = hk(ci(C[j * 3]), ci(C[j * 3 + 1]), ci(C[j * 3 + 2]));
      (grid.get(h) || grid.set(h, []).get(h)).push(j);
    }
  let found = 0;
  const consider = (j, x, y, z) => {
    const d = (C[j * 3] - x) ** 2 + (C[j * 3 + 1] - y) ** 2 + (C[j * 3 + 2] - z) ** 2;
    if (found === K && d >= bd[K - 1]) return;
    for (let k = 0; k < found; k++) if (bi[k] === j) return;
    let k = found < K ? found++ : K - 1;
    while (k > 0 && bd[k - 1] > d) {
      bd[k] = bd[k - 1];
      bi[k] = bi[k - 1];
      k--;
    }
    bd[k] = d;
    bi[k] = j;
  };
  for (let w = 0; w < G.wn; w++) {
    const x = G.W[w * 3],
      y = G.W[w * 3 + 1],
      z = G.W[w * 3 + 2];
    found = 0;
    if (nc > 400) {
      const gx = ci(x),
        gy = ci(y),
        gz = ci(z);
      for (let r = 0; r < 64; r++) {
        for (let a = -r; a <= r; a++)
          for (let b = -r; b <= r; b++)
            for (let c = -r; c <= r; c++) {
              if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
              const L = grid.get(hk(gx + a, gy + b, gz + c));
              if (L) for (const j of L) consider(j, x, y, z);
            }
        if (found === K && bd[K - 1] <= (r * cell) ** 2) break;
        if (r * cell > R) break;
        if (r > 24) {
          found = 0;
          for (let j = 0; j < nc; j++) consider(j, x, y, z);
          break;
        }
      }
    } else for (let j = 0; j < nc; j++) consider(j, x, y, z);
    let sum = 0;
    const fade = !found ? 0 : R < Infinity ? 1 - smooth(R * 0.5, R, Math.sqrt(bd[0])) : 1;
    const far = found === K && K < nc ? bd[K - 1] * 1.05 + eps : Infinity;
    for (let k = 0; k < K; k++) {
      const o = w * K + k;
      if (k >= found) {
        ix[o] = found ? bi[0] : 0;
        wt[o] = 0;
        continue;
      }
      ix[o] = bi[k];
      wt[o] = (far < Infinity ? Math.max(0.02, 1 - bd[k] / far) : 1) / (bd[k] + eps);
      sum += wt[o];
    }
    for (let k = 0; k < K; k++) wt[w * K + k] *= sum ? fade / sum : 0;
  }
  return { K, ix, wt, C, D: new Float32Array(C.length) };
}

function squeezeInto(G, S, v, shift, T) {
  const { origin: o, axis: a, up: u, side: s, length: L, pin } = S,
    span = 1 - pin;
  const disp = clamp(v * S.travel, -L * 2, L * span * 0.9);
  const strain = disp / (L * span);
  const grow = (1 / Math.sqrt(Math.max(0.1, 1 - strain)) - 1) * S.bulge * 1.5;
  const sa = shift?.[0] || 0,
    sb = shift?.[1] || 0,
    W = G.W;
  for (let w = 0; w < G.wn; w++) {
    const i = w * 3,
      x = W[i] - o[0],
      y = W[i + 1] - o[1],
      z = W[i + 2] - o[2],
      h = x * a[0] + y * a[1] + z * a[2];
    const t = G.wrig[w] ? 1 : clamp((h / L - pin) / span, 0, 1),
      pr = G.wrig[w] ? 0 : 4 * t * (1 - t) * grow;
    const rx = (x - a[0] * h) * pr + (u[0] * sa + s[0] * sb) * t,
      ry = (y - a[1] * h) * pr + (u[1] * sa + s[1] * sb) * t,
      rz = (z - a[2] * h) * pr + (u[2] * sa + s[2] * sb) * t;
    const dz = disp * t;
    T[i] = W[i] + rx - a[0] * dz;
    T[i + 1] = W[i + 1] + ry - a[1] * dz;
    T[i + 2] = W[i + 2] + rz - a[2] * dz;
  }
}
function pressInto(G, P, T) {
  const c = P.point || P.center,
    R = P.radius,
    D = P.depth;
  if (!c || !(R > 0) || !D) return;
  const d = norm(P.dir || P.direction || [0, -1, 0]),
    bl = P.bulge ?? 0.5,
    reach = R * 2.2,
    W = G.W;
  for (let w = 0; w < G.wn; w++) {
    const i = w * 3,
      x = W[i] - c[0],
      y = W[i + 1] - c[1],
      z = W[i + 2] - c[2],
      h = x * d[0] + y * d[1] + z * d[2];
    const lx = x - d[0] * h,
      ly = y - d[1] * h,
      lz = z - d[2] * h,
      r = Math.sqrt(lx * lx + ly * ly + lz * lz);
    if (r >= reach || h > R * 2.5 || h < -R * 2) continue;
    const deep = h > 0 ? 1 - smooth(R * 0.3, R * 2.5, h) : 1 - smooth(R, R * 2, -h);
    const q = r / R,
      core = q < 1 ? (1 - q * q) ** 2 : 0;
    const rim = q > 0.7 ? Math.sin(Math.PI * clamp((q - 0.7) / 1.5, 0, 1)) ** 2 * 0.25 * bl : 0;
    const push = D * deep * (core - rim),
      out = r > 1e-9 ? (D * deep * bl * 0.2 * Math.sin(Math.PI * Math.min(1, q / 2.2))) / r : 0;
    T[i] += d[0] * push + lx * out;
    T[i + 1] += d[1] * push + ly * out;
    T[i + 2] += d[2] * push + lz * out;
  }
}
/*                                                                                                         */
export function evaluate(G, r, out, cage) {
  if (!r || typeof r !== 'object') return out;
  if (r.rest === true) return G.rest;
  const T = G.tmp,
    W = G.W;
  if (typeof r.warp === 'function') {
    for (let i = 0; i < W.length; i += 3) {
      T[i] = W[i];
      T[i + 1] = W[i + 1];
      T[i + 2] = W[i + 2];
      r.warp(W[i], W[i + 1], W[i + 2], T, i);
    }
  } else if (r.cage) {
    if (!cage) return G.rest;
    const B = (G.binding ||= bindCage(G, cage.rest, cage)),
      C = B.C,
      P = cage.now,
      D = B.D,
      K = B.K;
    let moved = 0;
    for (let i = 0; i < C.length; i++) {
      D[i] = P[i] - C[i];
      moved = Math.max(moved, Math.abs(D[i]));
    }
    if (moved < 1e-5) return G.rest;
    for (let w = 0; w < G.wn; w++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let k = w * K, e = k + K; k < e; k++) {
        const j = B.ix[k] * 3,
          f = B.wt[k];
        x += D[j] * f;
        y += D[j + 1] * f;
        z += D[j + 2] * f;
      }
      const i = w * 3;
      T[i] = W[i] + x;
      T[i + 1] = W[i + 1] + y;
      T[i + 2] = W[i + 2] + z;
    }
  } else if (r.squeeze != null || r.shift || r.presses) {
    const v = +r.squeeze || 0,
      sh = r.shift && (r.shift[0] || r.shift[1]) ? r.shift : null,
      pr = (r.presses || []).filter((p) => p && p.depth);
    if (!v && !sh && !pr.length) return G.rest;
    squeezeInto(G, G.soft || (G.soft = resolve({}, G.bounds)), v, sh, T);
    for (const p of pr.slice(0, 16)) pressInto(G, p, T);
  } else return out;
  for (let v = 0; v < G.n; v++) {
    const i = v * 3,
      j = G.weld[v] * 3;
    out[i] = T[j];
    out[i + 1] = T[j + 1];
    out[i + 2] = T[j + 2];
  }
  return out;
}

export const isSoft = (d) =>
  d.kind === 'part' || (d.kind === 'mesh' && !d.dynamic && !!d.indices?.length && (!!d.rest || d.crease != null));
const chan = (S, c, f) => {
  if (!c) return 0;
  const v = S.channel(c.channel, f);
  if (v == null) return c.bias || 0;
  return (typeof v === 'number' ? v : v[c.index || 0] || 0) * (c.gain ?? 1) + (c.bias || 0);
};
export function driven(S, D) {
  return (f) => {
    const c = D.channel != null ? chan(S, D, f) : 0;
    let shift = null;
    if (D.shift) shift = [chan(S, D.shift, f), chan(S, { ...D.shift, index: (D.shift.index || 0) + 1 }, f)];
    return { squeeze: c, shift, presses: D.presses ? D.presses.map((p) => ({ ...p, depth: chan(S, p, f) })) : null };
  };
}
function followOf(F, st, I) {
  const J = F.joint,
    v = (st.jv?.[I.index] || I.spec.joints || {})[J.name] ?? J.value ?? 0;
  return { squeeze: clamp(clamp(v, J.limits?.[0] ?? -Infinity, J.limits?.[1] ?? Infinity) * F.scale + F.offset, 0, 1) };
}
/*                                                                         */
export function attachSoft(env) {
  const { S, film, deformers, instances, auto, pickI, byId, stateFor, groupPose, deformAt } = env;
  const all = film.shots.map((s) => s.id),
    owned = new Map();
  if (auto)
    for (const I of instances) {
      if (I.spec.variantOf != null) continue;
      for (const r of list(I.model.meta?.soft)) {
        const F = r.follow,
          J = F && I.model.joints.find((j) => j.name === F.joint);
        if (J)
          deformers.push({
            id: `${I.id}:soft.${r.name}`,
            kind: 'part',
            host: I.id,
            soft: r.name,
            owner: {},
            follows: { joint: J, scale: F.scale ?? 1, offset: F.offset || 0 },
            sample: (f, M, G, o, v) => v,
          });
      }
    }
  for (let k = 0; k < deformers.length; k++) {
    const d = deformers[k];
    if (!isSoft(d)) continue;
    const X = { d, geos: new Map(), on: new Set(d.shots ? list(d.shots) : all) };
    if (d.kind === 'part') {
      X.host = typeof d.host === 'object' && d.host ? d.host.id : d.host;
      X.drive = d.drive ? driven(S, d.drive) : d.sample || null;
      if (typeof d.host === 'object' && d.host?.group) d.group ??= d.host.group;
      let any = false;
      for (const sid of [...X.on]) {
        const f = { shot: { id: sid } },
          I = pickI(X.host, f);
        if (!I || (I.shots && !I.shots.includes(sid))) {
          X.on.delete(sid);
          continue;
        }
        const r = d.direct
          ? { direct: true, group: 'root' }
          : regionOf(I.model, d) ||
            I.lods
              .filter(Boolean)
              .map((m) => regionOf(m, d))
              .find(Boolean);
        const G = r && geoFor(X, I.model, r);
        if (!G) {
          X.on.delete(sid);
          continue;
        }
        const keys = G.partIds.map((p) => `${I.index}|${sid}|${p}`);
        if (keys.some((q) => owned.has(q))) {
          if (!d.follows)
            warn(
              `${d.id}: part of ${X.host} is already deformed by ${owned.get(keys.find((q) => owned.has(q)))} in ${sid}`,
            );
          X.on.delete(sid);
          continue;
        }
        keys.forEach((q) => owned.set(q, d.id));
        any = true;
        I.soft ||= [];
        if (!I.soft.includes(X)) I.soft.push(X);
        X.main ||= G;
      }
      if (!any) {
        if (byId.has(X.host) && !d.follows)
          warn(`${d.id}: no soft region ${d.soft ?? d.parts ?? d.group} on ${X.host}`);
        deformers.splice(k--, 1);
        continue;
      }
      d.shots = [...X.on];
    } else {
      const I3 = Uint32Array.from(d.indices),
        n = d.rest ? d.rest.length / 3 : d.count;
      const rest = d.rest ? Float32Array.from(d.rest) : new Float32Array(n * 3);
      if (!n || I3.some((v) => v >= n)) {
        warn(`${d.id}: bad mesh`);
        deformers.splice(k--, 1);
        continue;
      }
      if (!d.rest)
        for (const s of film.shots.filter((s) => X.on.has(s.id))) {
          const r = d.owner.deform?.(d.id, S.frameAt(s.start, s.index), rest, new Float32Array(n * 3));
          if (r !== false && r !== null) break;
        }
      const c =
        d.crease != null && d.crease < 180 ? creased(rest, I3, d.crease) : { P: rest, N: null, I: I3, more: [] };
      X.main = surface(c.P, c.N, c.I, null, 40);
      X.main.more = c.more;
      X.main.given = n;
      X.main.loose = !d.rest;
      d.count = n;
    }
    d.X = X;
  }
  function geoFor(X, m, r) {
    if (!X.geos.has(m)) {
      const q = (typeof X.d.soft === 'string' && regionOf(m, X.d)) || r;
      X.geos.set(m, extract(m, q));
    }
    return X.geos.get(m);
  }
  /*                                                      */
  const geoAt = (X, m) => (X.geos.has(m) ? X.geos.get(m) : geoFor(X, m, X.main.region));
  const firstTime = (X) => {
    const s = film.shots.find((q) => X.on.has(q.id)) || film.shots[0];
    return s.start;
  };
  function cageOf(X, G, cur, M) {
    const c = X.d.cage;
    if (!c?.rest) return null;
    const buf = (G.cageBuf ||= {
      rest: Float32Array.from(c.rest),
      now: new Float32Array(c.rest.length),
      radius: c.radius,
      neighbors: c.neighbors,
      init: false,
    });
    if (c.space === 'world' && M) {
      if (!buf.init) {
        const at0 = c.at ?? firstTime(X);
        let st = stateFor(X.on.has(S.frameAt(at0).shot.id) ? at0 : Math.max(at0, firstTime(X))),
          M0 =
            X.host != null
              ? groupPose(st, X.host, G.group)
              : Float32Array.from(
                  X.d.owner.deform?.(X.d.id, st.f, Float32Array.from(G.rest), new Float32Array(G.n * 3), G.info)
                    ?.matrix || M,
                );
        xform(m4inv(M0), c.rest, buf.rest);
      }
      xform(m4inv(M), cur, buf.now);
    } else for (let i = 0; i < buf.now.length; i++) buf.now[i] = cur[i];
    buf.init = true;
    return buf;
  }
  /* 
                                                                   
                                                                                    
   */
  function sample(X, st, G, slot = 2) {
    const d = X.d,
      f = st.f;
    if (!X.on.has(f.shot.id)) return null;
    let I = null,
      M = null;
    if (d.kind === 'part') {
      I = pickI(X.host, f);
      if (!I || !st.vis[I.index]) return null;
      G ||= geoAt(X, (I.lodFor && I.lods[I.lodFor[f.shotIndex]]) || I.model);
      if (!G) return null;
      M = st.grp[I.index][Math.max(0, I.groups.indexOf(G.group))];
    } else G = X.main;
    const bufs = (G.bufs ||= []);
    const out = ((X.out ||= [])[slot] ||= {});
    let o = (bufs[slot] ||= new Float32Array(G.n * 3)),
      r;
    if (G.direct) {
      r = d.direct(f, slot);
      if (!r) return null;
      out.P = r.P;
      out.M = r.M || M;
      out.G = G;
      out.I = I;
      out.N = r.N || null;
      out.temp = 0;
      return out;
    }
    if (X.drive) {
      r = X.drive(f, M, G, o, d.follows && followOf(d.follows, st, I));
    } else {
      o.set(G.rest);
      const info = (G.info ||= {
        host: I ? I.id : null,
        group: G.group || null,
        soft: G.soft || null,
        matrix: null,
        rest: G.more?.length ? G.rest.subarray(0, G.given * 3) : G.rest,
        normals: G.more?.length ? G.nrm.subarray(0, G.given * 3) : G.nrm,
        count: G.given ?? G.n,
        bounds: { min: G.bounds.min, max: G.bounds.max },
      });
      info.matrix = M || ID;
      info.host = I ? I.id : null;
      r = d.owner.deform ? d.owner.deform(d.id, f, o, (G.fr ||= new Float32Array(G.n * 3)), info) : { rest: true };
    }
    if (r === false || r === null) return null;
    if (!I && r && r.matrix) {
      M = out.M0 ||= new Float64Array(16);
      M.set(r.matrix);
    }
    let P;
    if (G.loose) P = o;
    else {
      P = evaluate(G, r, o, r && r.cage ? cageOf(X, G, r.cage, M) : null);
    }
    if (G.more?.length && P !== G.rest) {
      for (let j = 0; j < G.more.length; j++) {
        const s = G.more[j] * 3,
          t = (G.given + j) * 3;
        P[t] = P[s];
        P[t + 1] = P[s + 1];
        P[t + 2] = P[s + 2];
      }
      if (slot === 0 && r?.normals) {
        const N = (G.nb ||= new Float32Array(G.n * 3));
        N.set(r.normals.subarray?.(0, G.given * 3) || r.normals);
        for (let j = 0; j < G.more.length; j++) N.copyWithin((G.given + j) * 3, G.more[j] * 3, G.more[j] * 3 + 3);
        r = { ...r, normals: N };
      }
    }
    out.P = P;
    out.M = M;
    out.G = G;
    out.I = I;
    out.N = r?.normals || null;
    out.temp = typeof r?.temp === 'number' ? r.temp : r?.temp?.[0] || 0;
    return out;
  }
  const worldOf = (s, dst) => {
    dst ||= new Float32Array(s.P.length);
    if (s.M) xform(s.M, s.P, dst);
    else dst.set(s.P);
    return dst;
  };
  function worldSurface(d, i, st) {
    if (d.X) {
      const s = sample(d.X, st, null, 2);
      return s && { positions: worldOf(s), indices: s.G.idx, soft: s, pad: 0 };
    }
    const n = d.maxVertices || d.count,
      P = new Float32Array(n * 3),
      r = deformAt(d, i, st, P, new Float32Array(n * 3));
    if (!r) return null;
    return {
      positions: r.count != null ? P.subarray(0, r.count * 3) : P,
      indices: r.indices || d.indices || null,
      pad: d.kind === 'tube' ? (d.radius ?? 0.05) : d.kind === 'strap' ? (d.width ?? 0.1) : 0,
    };
  }
  const boundsNow = (d, i, st) => {
    const w = worldSurface(d, i, st);
    return w && boxOf(w.positions, w.positions.length, w.pad);
  };
  const swept = (d, i, only) => {
    let b = null;
    for (const s of film.shots) {
      if ((only && only !== s.id) || (d.shots && !d.shots.includes(s.id))) continue;
      for (let k = 0; k <= 6; k++)
        b = unionBox(b, boundsNow(d, i, stateFor(S.frameAt(s.start + s.duration * Math.min(k / 6, 0.999), s.index))));
    }
    return b;
  };
  const find = (id) => deformers.findIndex((d) => d.id === id);
  S.deformVersion = DEFORM.version;
  S.deformers = deformers.map((d, i) => {
    const e = {
      id: d.id,
      kind: d.kind,
      host: d.X?.host ?? null,
      soft: d.X?.main.soft?.name ?? null,
      parts: d.X?.main.partNames || [],
      ...(d.follows ? { follow: d.follows.joint.name } : {}),
      shots: d.shots || null,
      count: d.X ? (d.X.main.given ?? d.X.main.n) : d.count,
    };
    let b;
    Object.defineProperty(e, 'bounds', {
      enumerable: true,
      get() {
        if (b === undefined) b = swept(d, i);
        return b;
      },
    });
    return e;
  });
  S.surfaceAt = (id, t) => {
    const i = find(id);
    if (i < 0) return null;
    const w = worldSurface(deformers[i], i, stateFor(t));
    return w && { positions: w.positions, indices: w.indices };
  };
  S.boundsAt = (id, t) => {
    const i = find(id),
      st = stateFor(t);
    if (i >= 0) return boundsNow(deformers[i], i, st);
    const I = pickI(id, st.f);
    if (!I || !st.vis[I.index]) return null;
    const B = I.model.bounds,
      m = st.root[I.index],
      c = [];
    for (let k = 0; k < 8; k++)
      c.push(...m4p(m, [B[k & 1 ? 'max' : 'min'][0], B[k & 2 ? 'max' : 'min'][1], B[k & 4 ? 'max' : 'min'][2]]));
    let b = boxOf(c);
    for (const X of I.soft || []) b = unionBox(b, boundsNow(X.d, deformers.indexOf(X.d), st));
    return b;
  };
  /*                                                                            */
  function widen(win, focus, sid) {
    let w = win;
    for (const [i, d] of deformers.entries()) {
      if (!d.X || d.castShadow === false || (d.shots && !d.shots.includes(sid))) continue;
      const b = swept(d, i, sid);
      if (!b) continue;
      const off = len(sub(b.center, win.center));
      if (off + b.radius <= w.half || off > focus.radius * 2 + b.radius) continue;
      const half = Math.min(
        Math.max(...[0, 1, 2].map((k) => Math.max(b.max[k] - win.center[k], win.center[k] - b.min[k]))) * 1.05,
        win.half * 1.6,
      );
      if (half > w.half) w = { ...win, half };
    }
    return w;
  }
  return { sample, geoAt, worldOf, widen, any: deformers.some((d) => d.X) };
}
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
