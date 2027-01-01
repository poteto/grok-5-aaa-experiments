import { buildChain, weld } from './kit/lod.js';

const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4, bind: 3, ao: 1, sun: 1 };
const COMP = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, 0: 0, 1: 1, 2: 2, 3: 3 };
const RATIOS = [0.5, 0.25, 0.12, 0.05];

const u32 = (a) => (a instanceof Uint32Array ? a : Uint32Array.from(a));
const strideOf = (g, k, nv) => (STRIDE[k] && g[k].length === nv * STRIDE[k] ? STRIDE[k] : g[k].length / nv);

function idReader(g, spec, nv) {
  if (typeof spec === 'function') return [spec];
  if (spec && spec.length === nv && typeof spec !== 'string') return [(v) => spec[v]];
  let s = String(spec).replace(/\s+/g, ''),
    fn = null,
    div = 1;
  const m = /^(floor|round|sign|ceil)\((.*)\)$/.exec(s);
  if (m) {
    fn = Math[m[1]];
    s = m[2];
  }
  const d = /^(.*)\/([\d.]+)$/.exec(s);
  if (d) {
    s = d[1];
    div = +d[2] || 1;
    fn ||= Math.floor;
  }
  const q = /^(\w+)(?:[.:[](\w+)\]?)?(?::(floor|round|sign))?$/.exec(s);
  if (!q) return [];
  if (q[3]) fn = Math[q[3]];
  const A = g[q[1]];
  if (!A || !A.length) return [];
  const st = strideOf(g, q[1], nv),
    one = (c) => {
      if (div !== 1) return (v) => fn(A[v * st + c] / div + (fn === Math.floor ? 0.1 : 0));
      if (fn === Math.floor) return (v) => Math.floor(A[v * st + c] + 0.005);
      return fn ? (v) => fn(A[v * st + c]) : (v) => A[v * st + c];
    };
  if (q[2] == null) return Array.from({ length: st }, (_, c) => one(c));
  const c = COMP[q[2]];
  return c == null || c >= st ? [] : [one(c)];
}
const chanOf = (spec) =>
  typeof spec === 'string' ? (/(?:^|\()(\w+)/.exec(spec.replace(/^(floor|round|sign|ceil)\(/, '(')) || [])[1] : null;

export function idClasses(g, keep) {
  const nv = g.position.length / 3,
    R = (keep || []).flatMap((k) => idReader(g, k, nv));
  if (!R.length) return null;
  const out = new Int32Array(nv);
  if (R.length === 1) {
    const map = new Map();
    for (let v = 0; v < nv; v++) {
      const x = R[0](v);
      let c = map.get(x);
      if (c === undefined) map.set(x, (c = map.size));
      out[v] = c;
    }
    return map.size > 1 ? out : null;
  }
  let n = 1;
  for (const r of R) {
    const val = new Map(),
      map = new Map();
    for (let v = 0; v < nv; v++) {
      const x = r(v);
      let k = val.get(x);
      if (k === undefined) val.set(x, (k = val.size));
      const key = k * n + out[v];
      let c = map.get(key);
      if (c === undefined) map.set(key, (c = map.size));
      out[v] = c;
    }
    n = map.size;
  }
  return n > 1 ? out : null;
}

export function actsAsId(g, spec, share = 0.1) {
  const c = idClasses(g, [spec]),
    I = g.index;
  if (!c || !I) return false;
  const st = 3 * Math.max(1, Math.floor(I.length / 3 / 4000));
  let n = 0,
    x = 0;
  for (let t = 0; t + 2 < I.length; t += st) {
    n++;
    if (c[I[t]] !== c[I[t + 1]] || c[I[t]] !== c[I[t + 2]]) x++;
  }
  return x <= n * share;
}

function windIsSkin(W) {
  if (!W || W.length < 4) return false;
  let ids = false;
  const step = 4 * Math.max(1, (W.length / 4 / 2000) | 0);
  for (let i = 0; i < W.length; i += step) {
    const a = W[i],
      b = W[i + 1],
      w = W[i + 2];
    if (a !== Math.round(a) || b !== Math.round(b) || a < 0 || b < 0 || !(w >= 0 && w <= 1)) return false;
    if (a > 1 || b > 1 || (w > 0 && (a !== b || W[i + 3] === -1))) ids = true;
  }
  return ids;
}

export function skinOf(g, o = {}) {
  const nv = g.position.length / 3;
  const make = (name, d) => {
    if (!d) return null;
    if (d.joints && d.weights) return { name, data: d, kind: 'many', stride: d.size || d.joints.length / nv };
    const st = d.length / nv;
    if (st === 3 || st === 4) return { name, data: d, kind: 'pair', stride: st };
    if (st === 2) return { name, data: d, kind: 'node', stride: 2 };
    return null;
  };
  if (o.skin && typeof o.skin !== 'string' && o.skin !== true)
    return make(o.skinName || (o.skin.length === nv * 3 ? 'bind' : 'skin'), o.skin);
  if (typeof o.skin === 'string') return make(o.skin, g[o.skin]);
  if (o.skin === false) return null;
  if (g.bind) return make('bind', g.bind);
  if (g.skin && g.skin !== true) {
    const s = make('skin', g.skin);
    if (s && !(s.kind === 'node' && s.data[0] < 0 && s.data[s.data.length - 2] < 0)) return s;
  }
  if (g.wind && (o.skin === true || windIsSkin(g.wind))) return make('wind', g.wind);
  return null;
}
const mainBone = (S, v) => {
  if (S.kind === 'node') return S.data[v * 2];
  if (S.kind === 'many') return S.data.joints[v * S.stride];
  const o = v * S.stride;
  return S.data[o + 2] >= 0.5 ? S.data[o] : S.data[o + 1];
};

export function skinPoints(P, skin, M, out = new Float32Array(P.length), subset = null, stride = 0) {
  const nv = P.length / 3,
    st = stride || skin.length / nv,
    n = subset ? subset.length : nv;
  for (let i = 0; i < n; i++) {
    const v = subset ? subset[i] : i,
      s = v * st,
      a = (skin[s] | 0) * 12,
      b = (skin[s + 1] | 0) * 12,
      w = skin[s + 2],
      q = v * 3,
      x = P[q],
      y = P[q + 1],
      z = P[q + 2];
    for (let r = 0; r < 12; r += 4) {
      const A = M[a + r] * x + M[a + r + 1] * y + M[a + r + 2] * z + M[a + r + 3];
      out[q + (r >> 2)] =
        w >= 1 ? A : w * A + (1 - w) * (M[b + r] * x + M[b + r + 1] * y + M[b + r + 2] * z + M[b + r + 3]);
    }
  }
  return out;
}

function boxOf(P, I) {
  const n = I ? I.length : P.length / 3;
  if (!n) return [0, 0, 0, 0, 0, 0];
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const q = (I ? I[i] : i) * 3,
      x = P[q],
      y = P[q + 1],
      z = P[q + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}
export function sphereOf(P, I) {
  const b = boxOf(P, I),
    cx = (b[0] + b[3]) / 2,
    cy = (b[1] + b[4]) / 2,
    cz = (b[2] + b[5]) / 2,
    n = I ? I.length : P.length / 3;
  let r = 0;
  for (let i = 0; i < n; i++) {
    const q = (I ? I[i] : i) * 3,
      x = P[q] - cx,
      y = P[q + 1] - cy,
      z = P[q + 2] - cz,
      d = x * x + y * y + z * z;
    if (d > r) r = d;
  }
  return [cx, cy, cz, Math.sqrt(r)];
}
function triArea(P, a, b, c) {
  a *= 3;
  b *= 3;
  c *= 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  const x = uy * vz - uz * vy,
    y = uz * vx - ux * vz,
    z = ux * vy - uy * vx;
  return 0.5 * Math.sqrt(x * x + y * y + z * z);
}

function closest(P, a, b, c, px, py, pz, W) {
  a *= 3;
  b *= 3;
  c *= 3;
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
  let u, v, w;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    u = 1;
    v = 0;
    w = 0;
  } else {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      u = 0;
      v = 1;
      w = 0;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        v = d1 / (d1 - d3);
        u = 1 - v;
        w = 0;
      } else {
        const cpx = apx - acx,
          cpy = apy - acy,
          cpz = apz - acz,
          d5 = abx * cpx + aby * cpy + abz * cpz,
          d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          u = 0;
          v = 0;
          w = 1;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            w = d2 / (d2 - d6);
            u = 1 - w;
            v = 0;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              v = 1 - w;
              u = 0;
            } else {
              const den = va + vb + vc;
              if (!(den > 0)) {
                u = 1;
                v = 0;
                w = 0;
              } else {
                v = vb / den;
                w = vc / den;
                u = 1 - v - w;
              }
            }
          }
        }
      }
    }
  }
  W[0] = u;
  W[1] = v;
  W[2] = w;
  const dx = apx - abx * v - acx * w,
    dy = apy - aby * v - acy * w,
    dz = apz - abz * v - acz * w;
  return dx * dx + dy * dy + dz * dz;
}

export function triTree(P, I) {
  const nt = (I.length / 3) | 0,
    C = new Float32Array(nt * 3),
    TB = new Float32Array(nt * 6),
    ord = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    ord[t] = t;
    for (let k = 0; k < 3; k++) {
      const a = P[I[t * 3] * 3 + k],
        b = P[I[t * 3 + 1] * 3 + k],
        c = P[I[t * 3 + 2] * 3 + k];
      TB[t * 6 + k] = Math.min(a, b, c);
      TB[t * 6 + 3 + k] = Math.max(a, b, c);
      C[t * 3 + k] = (a + b + c) / 3;
    }
  }
  const cap = Math.max(2, nt * 2),
    NB = new Float32Array(cap * 6),
    L = new Int32Array(cap),
    R = new Int32Array(cap);
  let nn = 0;
  const build = (s, e) => {
    const n = nn++,
      o = n * 6;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let k = 0; k < 3; k++) {
      NB[o + k] = Infinity;
      NB[o + 3 + k] = -Infinity;
    }
    for (let i = s; i < e; i++) {
      const t = ord[i];
      for (let k = 0; k < 3; k++) {
        if (TB[t * 6 + k] < NB[o + k]) NB[o + k] = TB[t * 6 + k];
        if (TB[t * 6 + 3 + k] > NB[o + 3 + k]) NB[o + 3 + k] = TB[t * 6 + 3 + k];
      }
      const x = C[t * 3],
        y = C[t * 3 + 1],
        z = C[t * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    if (e - s <= 4) {
      L[n] = -1 - s;
      R[n] = e;
      return n;
    }
    const dx = x1 - x0,
      dy = y1 - y0,
      dz = z1 - z0,
      ax = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2,
      mid = ax === 0 ? (x0 + x1) / 2 : ax === 1 ? (y0 + y1) / 2 : (z0 + z1) / 2;
    let i = s,
      j = e - 1;
    while (i <= j) {
      if (C[ord[i] * 3 + ax] < mid) i++;
      else {
        const q = ord[i];
        ord[i] = ord[j];
        ord[j--] = q;
      }
    }
    if (i === s || i === e) i = (s + e) >> 1;
    L[n] = build(s, i);
    R[n] = build(i, e);
    return n;
  };
  if (nt) build(0, nt);
  const stack = new Int32Array(256),
    W = new Float64Array(3);
  const bd = (n, x, y, z) => {
    const o = n * 6,
      dx = Math.max(NB[o] - x, 0, x - NB[o + 3]),
      dy = Math.max(NB[o + 1] - y, 0, y - NB[o + 4]),
      dz = Math.max(NB[o + 2] - z, 0, z - NB[o + 5]);
    return dx * dx + dy * dy + dz * dz;
  };
  const hit = { t: -1, d2: Infinity, w: new Float64Array(3) };
  function near(x, y, z, cost = null, max2 = Infinity) {
    hit.t = -1;
    hit.d2 = max2;
    if (!nt) return hit;
    let sp = 0;
    stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp];
      if (bd(n, x, y, z) >= hit.d2) continue;
      if (L[n] < 0) {
        for (let i = -1 - L[n]; i < R[n]; i++) {
          const t = ord[i];
          let d = closest(P, I[t * 3], I[t * 3 + 1], I[t * 3 + 2], x, y, z, W);
          if (d >= hit.d2) continue;
          if (cost) {
            d = cost(t, d);
            if (d >= hit.d2) continue;
          }
          hit.t = t;
          hit.d2 = d;
          hit.w[0] = W[0];
          hit.w[1] = W[1];
          hit.w[2] = W[2];
        }
        continue;
      }
      const a = L[n],
        b = R[n],
        da = bd(a, x, y, z),
        db = bd(b, x, y, z);
      if (sp > 250) continue;
      if (da < db) {
        if (db < hit.d2) stack[sp++] = b;
        if (da < hit.d2) stack[sp++] = a;
      } else {
        if (da < hit.d2) stack[sp++] = a;
        if (db < hit.d2) stack[sp++] = b;
      }
    }
    return hit;
  }
  return { near, count: nt };
}

function topology(P, I, poses, S, o) {
  const nv = P.length / 3,
    b = boxOf(P, I),
    size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 1;
  const big = Math.max(...b.map(Math.abs)),
    tol = o.weldTolerance ?? Math.max(size * 1e-6, big * 3e-7);
  const used = new Int32Array(nv).fill(-1),
    list = [];
  for (let i = 0; i < I.length; i++) if (used[I[i]] < 0) used[I[i]] = list.push(I[i]) - 1;
  const Q = new Float32Array(list.length * 3);
  for (let i = 0; i < list.length; i++) {
    const q = list[i] * 3;
    Q[i * 3] = P[q];
    Q[i * 3 + 1] = P[q + 1];
    Q[i * 3 + 2] = P[q + 2];
  }
  const W = weld({ positions: Q, weldTolerance: tol });
  const id = new Int32Array(nv).fill(-1),
    src = new Int32Array(list.length),
    alt = new Map();
  let count = W.count;
  for (let w = 0; w < W.count; w++) src[w] = list[W.src[w]];
  const apart2 = (size * 2e-4) ** 2;
  const apart = (u, v) => {
    if (poses.length) {
      for (const A of poses) {
        const dx = A[u * 3] - A[v * 3],
          dy = A[u * 3 + 1] - A[v * 3 + 1],
          dz = A[u * 3 + 2] - A[v * 3 + 2];
        if (dx * dx + dy * dy + dz * dz > apart2) return true;
      }
      return false;
    }
    if (S && S.kind === 'pair') {
      const d = S.data,
        s = S.stride,
        a = u * s,
        c = v * s,
        has = (o2, k) => (d[o2] === k && d[o2 + 2] > 0.05) || (d[o2 + 1] === k && d[o2 + 2] < 0.95);
      return !has(c, mainBone(S, u)) && !has(a, mainBone(S, v));
    }
    return false;
  };
  let split = 0;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    let w = W.id[i];
    if (src[w] !== v && apart(src[w], v)) {
      let L = alt.get(w);
      if (!L) alt.set(w, (L = []));
      let f = -1;
      for (const k of L)
        if (!apart(src[k], v)) {
          f = k;
          break;
        }
      if (f < 0) {
        f = count++;
        src[f] = v;
        L.push(f);
        split++;
      }
      w = f;
    }
    id[v] = w;
  }
  const par = new Int32Array(count);
  for (let i = 0; i < count; i++) par[i] = i;
  const find = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  const T = new Uint32Array(I.length),
    D = [];
  let n = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = id[I[t]],
      c = id[I[t + 1]],
      d = id[I[t + 2]];
    if (a === c || c === d || a === d) {
      D.push(I[t], I[t + 1], I[t + 2]);
      continue;
    }
    T[n++] = I[t];
    T[n++] = I[t + 1];
    T[n++] = I[t + 2];
    const r = find(a);
    par[find(c)] = r;
    par[find(d)] = r;
  }
  const piece = new Int32Array(count).fill(-1),
    root = new Int32Array(count).fill(-1);
  let np = 0;
  for (let i = 0; i < n; i++) {
    const w = id[T[i]];
    if (piece[w] >= 0) continue;
    const r = find(w);
    if (root[r] < 0) root[r] = np++;
    piece[w] = root[r];
  }
  return {
    id,
    src: src.subarray(0, count),
    count,
    list,
    T: T.subarray(0, n),
    degenerate: D,
    piece,
    np,
    size,
    box: b,
    split,
    tol,
  };
}

export function contactPins(P, I, contacts, { r = 0.004, count = 3, reach = 3, mask = null } = {}) {
  const nv = P.length / 3,
    out = mask || new Uint8Array(nv);
  if (!contacts?.length) return out;
  const C = contacts.map((c) => {
    const p = c.pos || c.p || c;
    return { x: p[0], y: p[1], z: p[2], r: c.r || r, n: c.count || count, best: [] };
  });
  const used = new Uint8Array(nv);
  if (I) for (let i = 0; i < I.length; i++) used[I[i]] = 1;
  else used.fill(1);
  let R = 0;
  for (const c of C) R = Math.max(R, c.r * reach);
  const cell = R,
    key = (i, j, k) => Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791),
    grid = new Map();
  for (const c of C) {
    const k = key(Math.floor(c.x / cell), Math.floor(c.y / cell), Math.floor(c.z / cell));
    (grid.get(k) || grid.set(k, []).get(k)).push(c);
  }
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const c of C)
    [c.x, c.y, c.z].forEach((x, k) => {
      lo[k] = Math.min(lo[k], x - R);
      hi[k] = Math.max(hi[k], x + R);
    });
  for (let v = 0; v < nv; v++) {
    if (!used[v]) continue;
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) continue;
    const i = Math.floor(x / cell),
      j = Math.floor(y / cell),
      k = Math.floor(z / cell);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let e = -1; e <= 1; e++) {
          const L = grid.get(key(i + a, j + b, k + e));
          if (!L) continue;
          for (const c of L) {
            const d = Math.hypot(x - c.x, y - c.y, z - c.z);
            if (d > c.r * reach) continue;
            if (c.best.some((q) => q[1] === v || (P[q[1] * 3] === x && P[q[1] * 3 + 1] === y && P[q[1] * 3 + 2] === z)))
              continue;
            if (c.best.length < c.n || d < c.best[c.best.length - 1][0]) {
              c.best.push([d, v]);
              c.best.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
              if (c.best.length > c.n) c.best.pop();
            }
          }
        }
  }
  for (const c of C)
    c.best.forEach(([d, v], i) => {
      if (i === 0 || d <= c.r) out[v] = 1;
    });
  return out;
}

function deviation(shapes, T, L, into, id, count, { samples = 3000, pct = 0.98 } = {}) {
  const alive = new Uint8Array(count);
  for (let i = 0; i < L.length; i++) alive[id[L[i]]] = 1;
  const gone = [],
    seen = new Uint8Array(count);
  for (let i = 0; i < T.length; i++) {
    const w = id[T[i]];
    if (!alive[w] && !seen[w]) {
      seen[w] = 1;
      gone.push(T[i]);
    }
  }
  if (!gone.length) return { err: 0, max: 0 };
  const step = Math.max(1, gone.length / samples),
    S = [];
  for (let f = 0; f < gone.length; f += step) S.push(gone[f | 0]);
  const worst = new Float64Array(S.length),
    W = new Float64Array(3);
  let head = null,
    next = null;
  if (into) {
    head = new Int32Array(count).fill(-1);
    next = new Int32Array(L.length);
    for (let i = 0; i < L.length; i++) {
      const w = id[L[i]];
      next[i] = head[w];
      head[w] = i;
    }
  }
  for (const P of shapes) {
    let tree = null;
    for (let s = 0; s < S.length; s++) {
      const v = S[s],
        x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      let d = Infinity;
      const u = into ? into[v] : -1;
      if (u >= 0 && alive[id[u]])
        for (let c = head[id[u]]; c >= 0; c = next[c]) {
          const t = c - (c % 3),
            e = closest(P, L[t], L[t + 1], L[t + 2], x, y, z, W);
          if (e < d) d = e;
        }
      if (d === Infinity) {
        tree ||= triTree(P, L);
        d = tree.near(x, y, z).d2;
      }
      if (d > worst[s] && d < Infinity) worst[s] = d;
    }
  }
  worst.sort();
  return {
    err: Math.sqrt(worst[Math.min(worst.length - 1, Math.floor(worst.length * pct))]),
    max: Math.sqrt(worst[worst.length - 1]),
  };
}

function normPoses(poses, nv) {
  return (poses || []).map((p) => p && (p.position || p.positions || p)).filter((p) => p && p.length >= nv * 3);
}
function maskOf(pin, nv) {
  if (!pin) return null;
  if (typeof pin === 'function') {
    const m = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) m[v] = pin(v) ? 1 : 0;
    return m;
  }
  return pin;
}

const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const withRig = (o) => (o && o.opts && typeof o.opts === 'object' ? { ...o.opts, ...given(o) } : o || {});

const known = new WeakMap();
export function rigDefaults(g, opts) {
  if (g?.position) known.set(g.position, opts);
}
export function deformChain(g, o = {}) {
  o = withRig(o);
  const def = known.get(g.position);
  if (def) {
    const mine = given(o);
    if (mine.keep && def.keep)
      mine.keep = [
        ...def.keep,
        ...[].concat(mine.keep).filter((k) => !def.keep.includes(k) && (typeof k !== 'string' || actsAsId(g, k))),
      ];
    o = { ...def, ...mine };
  }
  const P = o.rest || g.position,
    nv = P.length / 3,
    I0 = u32(o.index || g.index || Uint32Array.from({ length: nv }, (_, i) => i));
  const poses = normPoses(o.poses, nv),
    scale = o.errorScale ?? 1;
  const first = { index: I0, error: 0, tris: (I0.length / 3) | 0 };
  const chain = {
    geometry: g,
    levels: [first],
    sphere: sphereOf(P, I0),
    info: { poses: poses.length, pins: 0, lostPins: 0 },
  };
  if (I0.length < 3) return chain;
  if (Array.isArray(o.levels) && o.levels.length) return givenLevels(chain, P, I0, poses, o);
  let body = I0,
    hair = null;
  if (o.strands?.mask) {
    const m = o.strands.mask,
      A = [],
      H = [];
    for (let t = 0; t < I0.length; t += 3) (m[I0[t]] ? H : A).push(I0[t], I0[t + 1], I0[t + 2]);
    if (H.length) {
      body = Uint32Array.from(A);
      hair = strandSet(P, Uint32Array.from(H), o.strands, maskOf(o.pin, nv));
    }
  }
  const S = skinOf(g, o),
    ratios = Array.isArray(o.ratios) || ArrayBuffer.isView(o.ratios) ? Array.from(o.ratios) : RATIOS;
  const G = body.length ? topology(P, body, poses, S, o) : null;
  let levels = [];
  if (G && G.T.length >= 12) levels = reduceBody(g, P, G, poses, S, ratios, o, chain.info);
  if (hair) levels = withStrands(levels, G ? G.T : body, hair, I0.length / 3, ratios);
  else if (G && G.degenerate.length && o.keepDegenerate)
    for (const l of levels) l.index = concat([l.index, G.degenerate]);
  let err = 0;
  for (const l of levels) {
    err = Math.max(err, l.error, 1e-9);
    if (o.maxError != null && err * scale > o.maxError) break;
    const L = { index: l.index, error: err * scale, tris: l.index.length / 3 };
    if (l.morphTo) L.morphTo = l.morphTo;
    if (l.cover != null) L.cover = l.cover;
    chain.levels.push(L);
  }
  if (o.morph) {
    for (let i = 0; i < chain.levels.length - 1; i++) chain.levels[i].morphTo = levels[i].morphTo || identity(nv);
    delete chain.levels[chain.levels.length - 1].morphTo;
  }
  return chain;
}
const identity = (n) => {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
};
function concat(list) {
  let n = 0;
  for (const a of list) n += a.length;
  const out = new Uint32Array(n);
  n = 0;
  for (const a of list) {
    out.set(a, n);
    n += a.length;
  }
  return out;
}

function givenLevels(chain, P, I0, poses, o) {
  const W = weld({ positions: P }),
    scale = o.errorScale ?? 1;
  let err = 0;
  for (const l of o.levels) {
    const index = u32(l.index || l.indices || l);
    if (!index.length || index === I0) continue;
    if (chain.levels.length === 1 && index.length === I0.length && sameList(index, I0)) continue;
    let e = l.error ?? l.err;
    if (e == null || o.measure) e = Math.max(e || 0, deviation([P, ...poses], I0, index, null, W.id, W.count).err);
    err = Math.max(err, e * scale);
    chain.levels.push({ index, error: err, tris: index.length / 3 });
  }
  return chain;
}
const sameList = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

function reduceBody(g, P, G, poses, S, ratios, o, info) {
  const nv = P.length / 3,
    { id, src, count, T, piece, np, list } = G,
    n0 = T.length / 3;
  let keep = o.keep;
  if (keep == null) keep = o.foliage && !S && g.wind ? ['wind.y', 'wind.w'] : [];
  keep = [].concat(keep);
  if (S && S.name === 'wind' && !o.keepSkinIds) keep = keep.filter((k) => chanOf(k) !== 'wind');
  if (S && S.name !== 'wind') keep = keep.filter((k) => chanOf(k) !== S.name || o.keepSkinIds);
  const specs = [...keep];
  if (o.pieces) specs.push(o.pieces);
  const cls = idClasses(g, specs);
  let fam = null;
  if (!poses.length && S && S.kind === 'pair' && o.guardBones !== false) fam = boneFamilies(S, T, nv);
  const hold = new Uint8Array(count),
    pin = maskOf(o.pin, nv);
  let pins = 0;
  if (pin)
    for (const v of list)
      if (pin[v] && piece[id[v]] >= 0 && !hold[id[v]]) {
        hold[id[v]] = 2;
        pins++;
      }
  info.pins = pins;
  const fol = !!o.foliage;
  let area0 = null,
    ext = null,
    tris0 = null;
  if (fol) {
    area0 = new Float64Array(np);
    tris0 = new Int32Array(np);
    for (let t = 0; t < T.length; t += 3) {
      const p = piece[id[T[t]]];
      area0[p] += triArea(P, T[t], T[t + 1], T[t + 2]);
      tris0[p]++;
    }
    ext = holdExtremes(P, G, hold, tris0, area0, o);
  }
  const pack = list.length < nv * 0.6,
    nk = pack ? list.length : nv,
    toK = pack ? new Int32Array(nv) : null;
  if (pack) for (let i = 0; i < nk; i++) toK[list[i]] = i;
  const K = new Float32Array(nk * 3),
    at3 = (v) => (pack ? toK[v] : v) * 3;
  {
    for (let w = 0; w < count; w++) {
      const q = src[w] * 3,
        k = at3(src[w]);
      K[k] = P[q];
      K[k + 1] = P[q + 1];
      K[k + 2] = P[q + 2];
    }
    if (G.split) {
      const seen = new Map();
      for (let w = 0; w < count; w++) {
        const q = at3(src[w]),
          key = K[q] + ',' + K[q + 1] + ',' + K[q + 2],
          c = seen.get(key) || 0;
        seen.set(key, c + 1);
        if (c) {
          const e = Math.max(G.tol * 4, (Math.abs(K[q]) + G.size) * 4e-7);
          K[q] += e * c;
          K[q + 1] -= e * c * 0.5;
        }
      }
    }
    for (const v of list) {
      const s = src[id[v]];
      if (s !== v) {
        const a = at3(v),
          b = at3(s);
        K[a] = K[b];
        K[a + 1] = K[b + 1];
        K[a + 2] = K[b + 2];
      }
    }
  }
  const KI = pack ? T.map((v) => toK[v]) : T;
  const KP = pack
    ? poses.map((A) => {
        const B = new Float32Array(nk * 3);
        for (let i = 0; i < nk; i++) {
          const q = list[i] * 3;
          B[i * 3] = A[q];
          B[i * 3 + 1] = A[q + 1];
          B[i * 3 + 2] = A[q + 2];
        }
        return B;
      })
    : poses;
  const run = (I = KI, R = ratios) => {
    const sep = new Float64Array(nk);
    let any = !!(cls || fam);
    const famN = fam ? fam.n : 1;
    for (let i = 0; i < list.length; i++) {
      const v = list[i],
        w = id[v],
        k = pack ? i : v;
      if (hold[w]) {
        sep[k] = -1 - w;
        any = true;
      } else sep[k] = (cls ? cls[v] : 0) * famN + (fam ? fam.of[v] : 0);
    }
    const C = buildChain(
      { positions: K, indices: I, weldTolerance: 0 },
      {
        ratios: R,
        poses: KP,
        separate: any ? sep : undefined,
        lockBorder: !!o.lockBorder,
        morph: true,
        dropSmall: 0,
        ...(o.lengthWeight != null ? { lengthWeight: o.lengthWeight } : {}),
        ...(o.maxCopies ? { maxCopies: o.maxCopies } : {}),
      },
    );
    if (pack)
      for (const l of C.levels) {
        l.indices = l.indices.map((k) => list[k]);
        if (l.morphTo) {
          const m = identity(nv);
          for (let i = 0; i < nk; i++) m[list[i]] = list[l.morphTo[i]];
          l.morphTo = m;
        }
      }
    return C;
  };
  let C = run();
  for (let pass = 0; pass < 2 && pins && C.levels.length > 1; pass++) {
    const lost = lostPins(C.levels[C.levels.length - 1].indices, G, hold);
    if (!lost.size) break;
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const w = id[T[t + k]];
        if (lost.has(w)) {
          lost.delete(w);
          for (let j = 0; j < 3; j++) if (!hold[id[T[t + j]]] || hold[id[T[t + j]]] === 1) hold[id[T[t + j]]] = 3;
        }
      }
    C = run();
  }
  if (pins)
    for (let l = 1; l < C.levels.length; l++)
      if (lostPins(C.levels[l].indices, G, hold).size) {
        C.levels.length = l;
        info.heldBack = true;
        break;
      }
  const out = [],
    kinto = new Int32Array(nv).fill(-1);
  for (const v of list) kinto[v] = v;
  const into = kinto.slice(),
    shapes = [P, ...poses];
  let prev = T,
    prevN = n0,
    prevInto = into.slice(),
    total0 = 0;
  if (fol) for (const a of area0) total0 += a;
  const minCover = o.minCover ?? 0.8,
    looseCover = o.looseCover ?? Math.min(minCover, 0.6);
  const areas = (L) => {
    const A = new Float64Array(np);
    for (let t = 0; t < L.length; t += 3) A[piece[id[L[t]]]] += triArea(P, L[t], L[t + 1], L[t + 2]);
    return A;
  };
  const thinOn = (cur, k) => {
    if (o.thin === false || np <= 8) return out;
    for (; k < ratios.length; k++) {
      const nx = thinPieces(P, G, cur, area0, hold, Math.floor(n0 * ratios[k]), total0, o);
      if (!nx) break;
      out.push({ index: nx.index, error: nx.error, cover: nx.cover, morphTo: null });
      cur = nx.index;
    }
    return out;
  };
  for (let l = 1; l < C.levels.length; l++) {
    const map = C.levels[l - 1].morphTo,
      raw = C.levels[l].indices;
    let L = raw,
      cover,
      morph = map;
    for (const v of list) kinto[v] = map[kinto[v]];
    let err = C.levels[l].error,
      restored = 0;
    for (const v of list) into[v] = kinto[v];
    if (fol) {
      const A = areas(raw);
      const restore = (floor) => {
        const back = new Uint8Array(np);
        let nb = 0;
        for (let p = 0; p < np; p++)
          if (area0[p] > 0 && (A[p] < area0[p] * floor || A[p] > area0[p] * 1.6)) {
            back[p] = 1;
            nb++;
          }
        restored = nb;
        if (!nb) {
          L = raw;
          for (const v of list) into[v] = kinto[v];
          return;
        }
        const keepT = [];
        for (let t = 0; t < raw.length; t += 3)
          if (!back[piece[id[raw[t]]]]) keepT.push(raw[t], raw[t + 1], raw[t + 2]);
        for (let t = 0; t < prev.length; t += 3)
          if (back[piece[id[prev[t]]]]) keepT.push(prev[t], prev[t + 1], prev[t + 2]);
        L = Uint32Array.from(keepT);
        for (const v of list) {
          const p = piece[id[v]];
          into[v] = p >= 0 && back[p] ? prevInto[v] : kinto[v];
        }
      };
      const total = () => {
        let a = 0;
        for (let t = 0; t < L.length; t += 3) a += triArea(P, L[t], L[t + 1], L[t + 2]);
        return total0 ? a / total0 : 1;
      };
      restore(minCover);
      cover = total();
      if (restored && L.length / 3 > prevN * 0.85 && looseCover < minCover) {
        restore(looseCover);
        const c2 = total();
        if (c2 >= (o.minTotal ?? 0.85)) cover = c2;
        else restore(minCover);
      }
      if (L.length / 3 > prevN * 0.85) return thinOn(prev, l - 1);
      if (restored) morph = null;
    }
    const m =
      o.measure === false ? { err: 0 } : deviation(shapes, T, L, into, id, count, { samples: o.samples || 3000 });
    if (restored && o.measure !== false)
      err = Math.min(err, Math.max(m.err * 1.5, out.length ? out[out.length - 1].error : 0));
    err = Math.max(err, m.err);
    if (fol) err = Math.max(err, Math.max(0, 1 - cover) * ext.mean * (o.coverWeight ?? 0.5));
    out.push({ index: L, error: err, cover, morphTo: o.morph ? morph : null });
    prev = L;
    prevN = L.length / 3;
    prevInto = into.slice();
  }
  return fol ? thinOn(prev, out.length) : out;
}

function lostPins(L, G, hold) {
  const alive = new Uint8Array(G.count);
  for (let i = 0; i < L.length; i++) alive[G.id[L[i]]] = 1;
  const s = new Set();
  for (let w = 0; w < G.count; w++) if (hold[w] === 2 && !alive[w]) s.add(w);
  return s;
}

function boneFamilies(S, T, nv) {
  const d = S.data,
    s = S.stride;
  let nb = 0;
  for (let i = 0; i < T.length; i++) {
    const q = T[i] * s;
    nb = Math.max(nb, d[q] + 1, d[q + 1] + 1);
  }
  const par = Int32Array.from({ length: nb }, (_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  const rep = (v) => {
    const q = v * s;
    return d[q + 2] > 0 ? d[q] : d[q + 1];
  };
  for (let t = 0; t < T.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const q = T[t + k] * s,
        r = find(rep(T[t]));
      par[find(rep(T[t + k]))] = r;
      if (d[q + 2] > 0) par[find(d[q])] = find(r);
      if (d[q + 2] < 1) par[find(d[q + 1])] = find(r);
    }
  const of = new Int32Array(nv),
    num = new Map();
  for (let i = 0; i < T.length; i++) {
    const r = find(rep(T[i]));
    let c = num.get(r);
    if (c === undefined) num.set(r, (c = num.size));
    of[T[i]] = c;
  }
  return num.size > 1 ? { of, n: num.size } : null;
}

function holdExtremes(P, G, hold, tris0, area, o) {
  const { src, count, piece, np } = G,
    c = new Float64Array(np * 4);
  for (let w = 0; w < count; w++) {
    const p = piece[w];
    if (p < 0) continue;
    const q = src[w] * 3;
    c[p * 4] += P[q];
    c[p * 4 + 1] += P[q + 1];
    c[p * 4 + 2] += P[q + 2];
    c[p * 4 + 3]++;
  }
  for (let p = 0; p < np; p++) for (let k = 0; k < 3; k++) c[p * 4 + k] /= c[p * 4 + 3] || 1;
  const far = new Float64Array(np).fill(-1),
    A = new Int32Array(np).fill(-1),
    B = new Int32Array(np).fill(-1);
  const d2 = (w, x, y, z) => {
    const q = src[w] * 3;
    return (P[q] - x) ** 2 + (P[q + 1] - y) ** 2 + (P[q + 2] - z) ** 2;
  };
  for (let w = 0; w < count; w++) {
    const p = piece[w];
    if (p < 0) continue;
    const d = d2(w, c[p * 4], c[p * 4 + 1], c[p * 4 + 2]);
    if (d > far[p]) {
      far[p] = d;
      A[p] = w;
    }
  }
  far.fill(-1);
  for (let w = 0; w < count; w++) {
    const p = piece[w];
    if (p < 0) continue;
    const a = src[A[p]] * 3,
      d = d2(w, P[a], P[a + 1], P[a + 2]);
    if (d > far[p]) {
      far[p] = d;
      B[p] = w;
    }
  }
  const len = Float64Array.from(far, Math.sqrt);
  let mean = 0,
    wsum = 0;
  for (let p = 0; p < np; p++) {
    const w = tris0[p] ? area[p] : 0;
    mean += Math.sqrt(w) * w;
    wsum += w;
  }
  mean /= wsum || 1;
  if (o.holdTips) {
    const set = (w) => {
      if (w >= 0 && !hold[w]) hold[w] = 1;
    };
    for (let p = 0; p < np; p++) {
      set(A[p]);
      set(B[p]);
    }
    const ax = new Float64Array(np * 3),
      side = new Float64Array(np * 3),
      w1 = new Float64Array(np),
      w2 = new Float64Array(np),
      C1 = new Int32Array(np).fill(-1),
      C2 = new Int32Array(np).fill(-1);
    for (let p = 0; p < np; p++) {
      const a = src[A[p]] * 3,
        b = src[B[p]] * 3,
        l = len[p] || 1;
      for (let k = 0; k < 3; k++) ax[p * 3 + k] = (P[b + k] - P[a + k]) / l;
    }
    const off = (w, p, r) => {
        const a = src[A[p]] * 3,
          q = src[w] * 3,
          x = P[q] - P[a],
          y = P[q + 1] - P[a + 1],
          z = P[q + 2] - P[a + 2],
          t = x * ax[p * 3] + y * ax[p * 3 + 1] + z * ax[p * 3 + 2];
        r[0] = x - t * ax[p * 3];
        r[1] = y - t * ax[p * 3 + 1];
        r[2] = z - t * ax[p * 3 + 2];
        return r;
      },
      r = [0, 0, 0];
    for (let w = 0; w < count; w++) {
      const p = piece[w];
      if (p < 0) continue;
      off(w, p, r);
      const d = r[0] ** 2 + r[1] ** 2 + r[2] ** 2;
      if (d > w1[p]) {
        w1[p] = d;
        C1[p] = w;
        side[p * 3] = r[0];
        side[p * 3 + 1] = r[1];
        side[p * 3 + 2] = r[2];
      }
    }
    for (let w = 0; w < count; w++) {
      const p = piece[w];
      if (p < 0) continue;
      off(w, p, r);
      const d = -(r[0] * side[p * 3] + r[1] * side[p * 3 + 1] + r[2] * side[p * 3 + 2]);
      if (d > w2[p]) {
        w2[p] = d;
        C2[p] = w;
      }
    }
    for (let p = 0; p < np; p++) {
      set(C1[p]);
      if (w2[p] > 0.25 * w1[p]) set(C2[p]);
    }
  }
  return { len, mean };
}

const hash = (i) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

function thinPieces(P, G, L, area0, hold, target, total0, o) {
  const { id, piece, np } = G,
    n = new Int32Array(np),
    A = new Float64Array(np),
    fixed = new Uint8Array(np);
  for (let w = 0; w < G.count; w++) if (hold[w] >= 2 && piece[w] >= 0) fixed[piece[w]] = 1;
  for (let t = 0; t < L.length; t += 3) {
    const p = piece[id[L[t]]];
    n[p]++;
    A[p] += triArea(P, L[t], L[t + 1], L[t + 2]);
  }
  const cand = [];
  let now = 0;
  for (let p = 0; p < np; p++) {
    now += A[p];
    if (n[p] && !fixed[p]) cand.push(p);
  }
  if (cand.length < 8) return null;
  const key = (p) => Math.sqrt(A[p]) * (0.6 + 0.8 * hash(p));
  cand.sort((a, b) => key(a) - key(b) || a - b);
  const floor = (o.thinFloor ?? 0.8) * total0,
    most = (o.thinMax ?? 0.02) * G.size,
    gone = new Uint8Array(np);
  let left = L.length / 3,
    err = 0;
  for (let i = 0; i < cand.length - 1 && left > target; i++) {
    const p = cand[i];
    if (now - A[p] < floor) break;
    if (Math.sqrt(A[p]) > most) continue;
    gone[p] = 1;
    left -= n[p];
    now -= A[p];
    err = Math.max(err, Math.sqrt(A[p]) * (o.thinWeight ?? 1));
  }
  if (left > (L.length / 3) * 0.85) return null;
  const out = new Uint32Array(left * 3);
  let k = 0;
  for (let t = 0; t < L.length; t += 3)
    if (!gone[piece[id[L[t]]]]) {
      out[k++] = L[t];
      out[k++] = L[t + 1];
      out[k++] = L[t + 2];
    }
  return { index: out, error: err, cover: total0 ? now / total0 : 1 };
}

function strandSet(P, H, o, pin) {
  const par = new Map(),
    find = (i) => {
      let r = i;
      while (par.get(r) !== r) r = par.get(r);
      while (i !== r) {
        const n = par.get(i);
        par.set(i, r);
        i = n;
      }
      return r;
    };
  for (let i = 0; i < H.length; i++) if (!par.has(H[i])) par.set(H[i], H[i]);
  for (let t = 0; t < H.length; t += 3) {
    const a = find(H[t]);
    par.set(find(H[t + 1]), a);
    par.set(find(H[t + 2]), find(a));
  }
  const by = new Map();
  for (let t = 0; t < H.length; t += 3) {
    const r = find(H[t]);
    (by.get(r) || by.set(r, []).get(r)).push(t);
  }
  const along = typeof o.along === 'function' ? o.along : o.along ? (v) => o.along[v] : null,
    S = [],
    dev = [];
  const W = new Float64Array(3);
  for (const ts of by.values()) {
    const full = [];
    const vs = new Set();
    for (const t of ts)
      for (let k = 0; k < 3; k++) {
        full.push(H[t + k]);
        vs.add(H[t + k]);
      }
    const V = [...vs];
    let one = null,
      fixed = false;
    if (pin) for (const v of V) if (pin[v]) fixed = true;
    if (ts.length > 1 && !fixed && along) {
      let lo = Infinity,
        hi = -Infinity;
      for (const v of V) {
        const a = along(v);
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      const base = V.filter((v) => along(v) === lo),
        tip = V.find((v) => along(v) === hi);
      if (base.length >= 2 && hi > lo) {
        let [a, b] = base;
        for (const t of ts) {
          const q = [H[t], H[t + 1], H[t + 2]],
            i = q.indexOf(a),
            j = q.indexOf(b);
          if (i >= 0 && j >= 0) {
            if ((j - i + 3) % 3 !== 1) [a, b] = [b, a];
            break;
          }
        }
        one = [a, b, tip];
        let d = 0;
        for (const v of V) d = Math.max(d, closest(P, a, b, tip, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], W));
        dev.push(Math.sqrt(d));
      }
    }
    let len = 0;
    for (const v of V)
      len = Math.max(
        len,
        Math.hypot(P[v * 3] - P[V[0] * 3], P[v * 3 + 1] - P[V[0] * 3 + 1], P[v * 3 + 2] - P[V[0] * 3 + 2]),
      );
    S.push({ full, one: one || full, fixed, len, dev: one ? dev[dev.length - 1] : 0, i: S.length });
  }
  dev.sort((a, b) => a - b);
  const lens = S.map((s) => s.len).sort((a, b) => a - b);
  const fade = o.fade ?? lens[lens.length >> 1] ?? 0;
  return {
    S,
    all: H,
    err: dev.length ? dev[Math.floor(dev.length * 0.9)] : 0,
    fade,
    from: o.from ?? fade * 0.5,
    count: H.length / 3,
  };
}

function withStrands(levels, body, H, n0, ratios) {
  const order = H.S.filter((s) => s.one !== s.full).sort((a, b) => a.dev - b.dev || a.i - b.i);
  const drop = H.S.filter((s) => !s.fixed).sort(
    (a, b) => a.len * (0.7 + 0.6 * hash(a.i)) - b.len * (0.7 + 0.6 * hash(b.i)) || a.i - b.i,
  );
  const out = [],
    state = new Uint8Array(H.S.length);
  let prev = n0,
    si = 0,
    di = 0,
    left = H.count,
    herr = 0,
    bi = -1;
  const nb = body.length / 3,
    cur = () => (bi < 0 ? body : levels[bi].index);
  const emit = () => {
    const b = cur(),
      n = b.length / 3 + left;
    if (n > prev * 0.88 || !n) return;
    const index = new Uint32Array(n * 3);
    index.set(b);
    let k = b.length;
    for (const s of H.S) {
      if (state[s.i] === 2) continue;
      const q = state[s.i] ? s.one : s.full;
      index.set(q, k);
      k += q.length;
    }
    prev = n;
    out.push({ index, error: Math.max(herr, bi < 0 ? 0 : levels[bi].error) });
  };
  for (const r of ratios) {
    const want = n0 * r;
    while (bi + 1 < levels.length && levels[bi + 1].index.length / 3 >= nb * r * 0.8) bi++;
    while (si < order.length && cur().length / 3 + left > want) {
      const s = order[si++];
      state[s.i] = 1;
      left -= (s.full.length - 3) / 3;
      herr = Math.max(herr, s.dev);
    }
    if (!di && cur().length / 3 + left > want) {
      while (bi + 1 < levels.length && levels[bi + 1].error <= herr) bi++;
      if (cur().length / 3 + left > want) emit();
    }
    while (di < drop.length && cur().length / 3 + left > want) {
      const s = drop[di++];
      left -= (state[s.i] ? 3 : s.full.length) / 3;
      state[s.i] = 2;
      herr = Math.max(
        herr,
        Math.min(H.fade, Math.max(H.from + ((H.fade - H.from) * di) / drop.length, Math.min(s.len, H.fade))),
      );
    }
    emit();
  }
  return out;
}

export function splitGroups(g, o = {}) {
  o = withRig(o);
  const def = known.get(g.position);
  if (def) o = { ...def, ...given(o) };
  const P = o.rest || g.position,
    nv = P.length / 3,
    I = u32(o.index || g.index),
    nt = (I.length / 3) | 0,
    S = skinOf(g, o);
  const want = (typeof o.groups === 'number' && o.groups) || Math.ceil(nt / (o.maxTris || 20000));
  const whole = () => [{ index: I, sphere: sphereOf(P, I), pin: o.pin || null, tris: nt, cut: false }];
  if ((want <= 1 && !o.by) || nt < 2) return whole();
  const G = topology(P, I, normPoses(o.poses, nv), S, o),
    { id, T, piece, np } = G;
  const budget = nt / Math.max(1, want);
  const pc = new Int32Array(np);
  for (let t = 0; t < T.length; t += 3) pc[piece[id[T[t]]]]++;
  const unit = new Int32Array(T.length / 3);
  let nu = np;
  const cutU = [];
  const cen = (t) => {
    const a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3;
    return [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
  };
  const big = new Map();
  for (let t = 0; t < T.length; t += 3) {
    const p = piece[id[T[t]]];
    unit[t / 3] = p;
    if (!o.by && o.cut !== false && pc[p] > budget * 1.5) (big.get(p) || big.set(p, []).get(p)).push(t / 3);
  }
  for (const [p, ts] of big) {
    const items = ts.map((t) => ({ c: cen(t), n: 1, t }));
    const parts = bisect(items, Math.ceil(ts.length / budget));
    parts.forEach((L, i) => {
      const u = i ? nu++ : p;
      cutU.push(u);
      for (const it of L) unit[it.t] = u;
    });
  }
  const U = Array.from({ length: nu }, (_, i) => ({ i, c: [0, 0, 0], n: 0, bone: -1, by: 0 }));
  for (let t = 0; t < T.length; t += 3) {
    const u = U[unit[t / 3]],
      a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3;
    for (let k = 0; k < 3; k++) u.c[k] += (P[a + k] + P[b + k] + P[c + k]) / 3;
    u.n++;
    if (u.n === 1) {
      if (S) u.bone = mainBone(S, T[t]);
      if (o.by) u.by = o.by[T[t]];
    }
  }
  let items = U.filter((u) => u.n);
  for (const u of items) u.c = u.c.map((x) => x / u.n);
  let parts,
    frame = null;
  if (!o.by && o.frame !== false && items.length > 8) {
    const bx = new Float32Array(nu * 6);
    for (let u = 0; u < nu; u++) bx.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], u * 6);
    for (let t = 0; t < T.length; t += 3) {
      const b = unit[t / 3] * 6;
      for (let j = 0; j < 3; j++) {
        const q = T[t + j] * 3;
        for (let k = 0; k < 3; k++) {
          const x = P[q + k];
          if (x < bx[b + k]) bx[b + k] = x;
          if (x > bx[b + 3 + k]) bx[b + 3 + k] = x;
        }
      }
    }
    for (const u of items) {
      const b = u.i * 6;
      u.d = Math.hypot(bx[b + 3] - bx[b], bx[b + 4] - bx[b + 1], bx[b + 5] - bx[b + 2]);
    }
    const B = G.box,
      lim = (Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / Math.cbrt(want)) * 0.33,
      cut = new Set(cutU);
    const long = items.filter((u) => u.d > lim && !cut.has(u.i)),
      n = long.reduce((s, u) => s + u.n, 0);
    if (n && n < nt * 0.2) {
      frame = long;
      items = items.filter((u) => !(u.d > lim && !cut.has(u.i)));
    }
  }
  if (o.by) {
    const m = new Map();
    for (const u of items) (m.get(u.by) || m.set(u.by, []).get(u.by)).push([u]);
    parts = [...m.values()].map((l) => l.flat());
  } else {
    if (S && o.byBone !== false) {
      const m = new Map(),
        rest = [];
      for (const u of items) {
        const k = o.family ? o.family(u.bone) : u.bone;
        (m.get(k) || m.set(k, []).get(k)).push(u);
      }
      const reach = (Math.hypot(G.box[3] - G.box[0], G.box[4] - G.box[1], G.box[5] - G.box[2]) / Math.cbrt(want)) * 0.5;
      for (const L of m.values()) {
        const n = L.reduce((s, u) => s + u.n, 0);
        let span = 0;
        if (L.length > 1) {
          const lo = [Infinity, Infinity, Infinity],
            hi = [-Infinity, -Infinity, -Infinity];
          for (const u of L)
            for (let k = 0; k < 3; k++) {
              lo[k] = Math.min(lo[k], u.c[k]);
              hi[k] = Math.max(hi[k], u.c[k]);
            }
          span = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
        }
        if (L.length > 1 && n <= budget * 0.5 && span <= reach) {
          const c = [0, 0, 0];
          for (const u of L) for (let k = 0; k < 3; k++) c[k] += (u.c[k] * u.n) / n;
          rest.push({ c, n, L });
        } else for (const u of L) rest.push({ c: u.c, n: u.n, L: [u] });
      }
      items = rest;
    } else items = items.map((u) => ({ c: u.c, n: u.n, L: [u] }));
    parts = bisect(items, want).map((L) => L.flatMap((x) => x.L));
    if (frame) parts.push(frame);
  }
  if (parts.length < 2) return whole();
  const of = new Int32Array(nu),
    cnt = new Int32Array(parts.length);
  parts.forEach((L, i) => {
    for (const u of L) {
      of[u.i] = i;
      cnt[i] += u.n;
    }
  });
  const out = parts.map((_, i) => ({ index: new Uint32Array(cnt[i] * 3), k: 0, cut: false }));
  const owner = new Int32Array(G.count).fill(-1),
    seam = new Uint8Array(G.count);
  let seams = 0;
  for (let t = 0; t < T.length; t += 3) {
    const gi = of[unit[t / 3]],
      q = out[gi];
    q.index[q.k++] = T[t];
    q.index[q.k++] = T[t + 1];
    q.index[q.k++] = T[t + 2];
    if (cutU.length)
      for (let j = 0; j < 3; j++) {
        const w = id[T[t + j]];
        if (owner[w] < 0) owner[w] = gi;
        else if (owner[w] !== gi && !seam[w]) {
          seam[w] = 1;
          seams++;
        }
      }
  }
  let pin = o.pin || null;
  if (seams) {
    const base = maskOf(o.pin, nv);
    pin = new Uint8Array(nv);
    for (const v of G.list) pin[v] = seam[id[v]] || (base && base[v]) ? 1 : 0;
    for (let t = 0; t < T.length; t += 3)
      if (seam[id[T[t]]] || seam[id[T[t + 1]]] || seam[id[T[t + 2]]]) out[of[unit[t / 3]]].cut = true;
  }
  return out
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => q.k)
    .map(({ q, i }) => ({
      index: q.index,
      sphere: sphereOf(P, q.index),
      pin,
      tris: q.k / 3,
      cut: q.cut,
      frame: !!frame && i === parts.length - 1,
    }));
}

function bisect(items, k) {
  if (k <= 1 || items.length < 2) return [items];
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  let n = 0;
  for (const it of items) {
    n += it.n;
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], it.c[a]);
      hi[a] = Math.max(hi[a], it.c[a]);
    }
  }
  const d = [0, 1, 2].map((a) => hi[a] - lo[a]),
    ax = d[0] >= d[1] && d[0] >= d[2] ? 0 : d[1] >= d[2] ? 1 : 2;
  const s = items.slice().sort((a, b) => a.c[ax] - b.c[ax]),
    kl = k >> 1,
    goal = (n * kl) / k;
  let acc = 0,
    i = 0;
  while (i < s.length - 1 && (i === 0 || acc + s[i].n / 2 < goal)) acc += s[i++].n;
  return [...bisect(s.slice(0, i), kl), ...bisect(s.slice(i), k - kl)];
}

const unwrap = (x) =>
  x && x.geometry && !x.position
    ? { ...x.geometry, ...(x.skin ? { skin: x.skin } : {}), ...(x.bind ? { bind: x.bind } : {}) }
    : x;

function components(P, I) {
  const nv = P.length / 3,
    W = weld({ positions: P }),
    par = Int32Array.from({ length: W.count }, (_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(W.id[I[t]]);
    par[find(W.id[I[t + 1]])] = a;
    par[find(W.id[I[t + 2]])] = find(a);
  }
  const num = new Int32Array(W.count).fill(-1),
    id = new Int32Array(nv).fill(-1);
  let n = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (id[v] >= 0) continue;
    const r = find(W.id[v]);
    if (num[r] < 0) num[r] = n++;
    id[v] = num[r];
  }
  return { id, n };
}

export function bindToCage(dense, cage, o = {}) {
  if (dense.positions && !dense.position) {
    if (dense.parents && o.parents === undefined && dense.sourceCount === unwrap(cage).position.length / 3)
      o = { ...o, parents: dense.parents };
    dense = {
      position: dense.positions,
      ...(dense.normals ? { normal: dense.normals } : {}),
      index: dense.indices,
      ...(dense.attrs || {}),
    };
  }
  const D = unwrap(dense),
    C = unwrap(cage),
    P = D.position,
    Q = C.position,
    nv = P.length / 3,
    nc = Q.length / 3;
  let CI = u32(C.index || Uint32Array.from({ length: nc }, (_, i) => i));
  if (o.where) {
    const L = [];
    for (let t = 0; t < CI.length; t += 3) if (o.where(CI[t])) L.push(CI[t], CI[t + 1], CI[t + 2]);
    if (L.length) CI = Uint32Array.from(L);
  }
  const S = skinOf(C, { skin: o.skin });
  const tri = new Int32Array(nv * 3),
    wts = new Float32Array(nv * 3),
    dist = new Float32Array(nv);
  const set = (v, t, w, d) => {
    tri[v * 3] = CI[t * 3];
    tri[v * 3 + 1] = CI[t * 3 + 1];
    tri[v * 3 + 2] = CI[t * 3 + 2];
    wts[v * 3] = w[0];
    wts[v * 3 + 1] = w[1];
    wts[v * 3 + 2] = w[2];
    dist[v] = d;
  };
  if (o.parents && o.parents.length === nv * 2) {
    const K6 = new Int32Array(6),
      W6 = new Float64Array(6);
    for (let v = 0; v < nv; v++) {
      const a = o.parents[v * 2],
        b = o.parents[v * 2 + 1],
        q = v * 3;
      if (v < nc || a >= v || b >= v) {
        tri[q] = tri[q + 1] = tri[q + 2] = v < nc ? v : 0;
        wts[q] = 1;
        continue;
      }
      let m = 0;
      for (const u of [a, b])
        for (let k = 0; k < 3; k++) {
          const w = wts[u * 3 + k] / 2,
            c = tri[u * 3 + k];
          if (!w) continue;
          let j = 0;
          while (j < m && K6[j] !== c) j++;
          if (j === m) {
            K6[m] = c;
            W6[m++] = 0;
          }
          W6[j] += w;
        }
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        let j = -1;
        for (let i = 0; i < m; i++) if (W6[i] > 0 && (j < 0 || W6[i] > W6[j])) j = i;
        if (j < 0) {
          tri[q + k] = tri[q];
          continue;
        }
        tri[q + k] = K6[j];
        wts[q + k] = W6[j];
        sum += W6[j];
        W6[j] = 0;
      }
      for (let k = 0; k < 3; k++) wts[q + k] /= sum;
    }
  } else if (o.src) {
    for (let v = 0; v < nv; v++) {
      const s = o.src[v];
      tri[v * 3] = tri[v * 3 + 1] = tri[v * 3 + 2] = s;
      wts[v * 3] = 1;
    }
  } else if (!CI.length) {
    for (let v = 0; v < nv; v++) wts[v * 3] = 1;
  } else {
    const tree = triTree(Q, CI),
      b = boxOf(Q, CI),
      size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 1;
    let cost = null;
    if (o.facing && D.normal) {
      const FN = new Float32Array(CI.length);
      for (let t = 0; t < CI.length; t += 3) {
        const a = CI[t] * 3,
          c = CI[t + 1] * 3,
          d = CI[t + 2] * 3,
          ux = Q[c] - Q[a],
          uy = Q[c + 1] - Q[a + 1],
          uz = Q[c + 2] - Q[a + 2],
          vx = Q[d] - Q[a],
          vy = Q[d + 1] - Q[a + 1],
          vz = Q[d + 2] - Q[a + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx,
          l = Math.hypot(x, y, z) || 1;
        FN[t] = x / l;
        FN[t + 1] = y / l;
        FN[t + 2] = z / l;
      }
      const pen = (o.facing === true ? size * 0.01 : o.facing) ** 2;
      cost = { FN, pen };
    }
    const tid = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      const q = v * 3;
      let f = null;
      if (cost) {
        const nx = D.normal[q],
          ny = D.normal[q + 1],
          nz = D.normal[q + 2],
          FN = cost.FN;
        f = (t, d) => (FN[t * 3] * nx + FN[t * 3 + 1] * ny + FN[t * 3 + 2] * nz < 0 ? d + cost.pen : d);
      }
      const h = tree.near(P[q], P[q + 1], P[q + 2], f);
      tid[v] = h.t;
      set(v, h.t, h.w, Math.sqrt(h.d2));
    }
    if (S && D.index && o.coherent !== false) cohere(D, Q, CI, S, tid, tri, wts, dist, set, o);
  }
  if (o.rigid && D.index) {
    const K = components(P, u32(D.index)),
      best = new Int32Array(K.n).fill(-1);
    for (let v = 0; v < nv; v++) {
      const k = K.id[v];
      if (k >= 0 && (best[k] < 0 || dist[v] < dist[best[k]])) best[k] = v;
    }
    var rigidOf = (v) => (K.id[v] >= 0 ? best[K.id[v]] : v);
  }
  const out = { ...D };
  const near = (v) => {
    const q = v * 3;
    return wts[q] >= wts[q + 1] && wts[q] >= wts[q + 2] ? tri[q] : wts[q + 1] >= wts[q + 2] ? tri[q + 1] : tri[q + 2];
  };
  if (S) out[o.as || S.name] = carrySkin(S, nv, tri, wts, near, rigidOf, o);
  const names = o.channels || ['extra', 'color', 'uv', 'wind', 'ao', 'sun'].filter((k) => C[k] && !(S && S.name === k));
  let comp = null;
  for (const k of names) {
    const A = C[k];
    if (!A || (S && S.name === k)) continue;
    if (D[k] && !o.overwrite && !o.channels) continue;
    const st = strideOf(C, k, nc);
    if (!Number.isInteger(st) || st < 1) continue;
    const B = new (Array.isArray(A) ? Float32Array : A.constructor)(nv * st),
      ids = new Uint8Array(st),
      isInt = !(B instanceof Float32Array || B instanceof Float64Array);
    if (o.keep) {
      for (const s of o.keep) {
        if (chanOf(s) !== k) continue;
        const m = new RegExp(k + '(?:\\.(\\w))?').exec(s);
        if (m[1] && COMP[m[1]] != null) ids[COMP[m[1]]] = 1;
        else ids.fill(1);
      }
    } else if (k === 'extra' || k === 'wind') {
      comp ||= components(Q, CI);
      guessIds(A, st, CI, comp, ids, k);
    }
    if (isInt) ids.fill(1);
    for (let v = 0; v < nv; v++) {
      const q = v * 3,
        a = tri[q] * st,
        b = tri[q + 1] * st,
        c = tri[q + 2] * st,
        n = near(v) * st;
      for (let j = 0; j < st; j++)
        B[v * st + j] = ids[j]
          ? A[n + j]
          : A[a + j] === A[b + j] && A[a + j] === A[c + j]
            ? A[a + j]
            : A[a + j] * wts[q] + A[b + j] * wts[q + 1] + A[c + j] * wts[q + 2];
    }
    out[k] = B;
  }
  const binding = { tri, w: wts, dist, count: nv, cageCount: nc };
  Object.defineProperty(out, 'binding', {
    value: binding,
    enumerable: !!o.enumerate,
    configurable: true,
    writable: true,
  });
  if (cage.geometry && !cage.position) {
    const G = { ...out };
    delete G.skin;
    delete G.bind;
    out.geometry = G;
  } else
    Object.defineProperty(out, 'geometry', {
      get() {
        return this;
      },
      enumerable: false,
      configurable: true,
    });
  return out;
}

function guessIds(A, st, I, comp, ids, k) {
  for (let j = 0; j < st; j++) {
    const first = new Float64Array(comp.n).fill(NaN),
      varies = new Uint8Array(comp.n);
    let ints = true,
      lo = Infinity,
      hi = -Infinity,
      jumps = 0;
    for (let i = 0; i < I.length; i++) {
      const v = I[i],
        x = A[v * st + j],
        p = comp.id[v];
      if (x !== Math.round(x)) ints = false;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
      if (Number.isNaN(first[p])) first[p] = x;
      else if (first[p] !== x) varies[p] = 1;
    }
    if (lo === hi) {
      ids[j] = 1;
      continue;
    }
    let nvary = 0;
    for (let p = 0; p < comp.n; p++) nvary += varies[p];
    if (ints || (comp.n > 1 && nvary <= comp.n * 0.02)) {
      ids[j] = 1;
      continue;
    }
    if (k === 'extra' && hi > 1.5) {
      for (let t = 0; t < I.length; t += 3) {
        const a = Math.floor(A[I[t] * st + j] + 0.005),
          b = Math.floor(A[I[t + 1] * st + j] + 0.005);
        if (a !== b) jumps++;
      }
      if (jumps || hi > 4) ids[j] = 1;
    }
  }
}

function carrySkin(S, nv, tri, wts, near, rigidOf, o) {
  const J = new Float64Array(48),
    Wt = new Float64Array(48);
  let m = 0;
  const add = (j, w) => {
    if (!(w > 1e-3)) return;
    for (let i = 0; i < m; i++)
      if (J[i] === j) {
        Wt[i] += w;
        return;
      }
    if (m < 48) {
      J[m] = j;
      Wt[m++] = w;
    }
  };
  const top = () => {
    let b = -1;
    for (let i = 0; i < m; i++) if (Wt[i] > 0 && (b < 0 || Wt[i] > Wt[b])) b = i;
    return b;
  };
  if (S.kind === 'node') {
    const out = new Float32Array(nv * 2),
      d = S.data;
    for (let v = 0; v < nv; v++) {
      const u = rigidOf ? rigidOf(v) : v,
        n = near(u),
        node = d[n * 2];
      let s = 0,
        w = 0;
      for (let k = 0; k < 3; k++) {
        const c = tri[u * 3 + k];
        if (d[c * 2] === node) {
          s += d[c * 2 + 1] * wts[u * 3 + k];
          w += wts[u * 3 + k];
        }
      }
      out[v * 2] = node;
      out[v * 2 + 1] = w > 0 ? s / w : d[n * 2 + 1];
    }
    return out;
  }
  if (S.kind === 'many') {
    const st = S.stride,
      { joints, weights } = S.data,
      OJ = new joints.constructor(nv * st),
      OW = new Float32Array(nv * st);
    for (let v = 0; v < nv; v++) {
      const u = rigidOf ? rigidOf(v) : v;
      m = 0;
      for (let k = 0; k < 3; k++) {
        const c = tri[u * 3 + k] * st;
        for (let j = 0; j < st; j++) add(joints[c + j], weights[c + j] * wts[u * 3 + k]);
      }
      let s = 0;
      for (let j = 0; j < st; j++) {
        const b = top();
        if (b < 0) {
          OJ[v * st + j] = j ? OJ[v * st] : joints[near(u) * st];
          continue;
        }
        OJ[v * st + j] = J[b];
        OW[v * st + j] = Wt[b];
        s += Wt[b];
        Wt[b] = 0;
      }
      if (s > 0) for (let j = 0; j < st; j++) OW[v * st + j] /= s;
    }
    return { ...S.data, joints: OJ, weights: OW, size: st };
  }
  const st = S.stride,
    d = S.data,
    out = new Float32Array(nv * st);
  let packed = o.packed;
  if (packed == null && st === 4) {
    packed = false;
    for (let i = 3; i < d.length; i += 4)
      if (d[i] > 1.5 || d[i] < 0) {
        packed = d[i] > 1.5 || S.name === 'wind';
        if (d[i] > 1.5) break;
      }
  }
  for (let v = 0; v < nv; v++) {
    const u = rigidOf ? rigidOf(v) : v,
      q = u * 3,
      n = near(u) * st,
      w = v * st;
    const a = tri[q] * st,
      b = tri[q + 1] * st,
      c = tri[q + 2] * st;
    if (wts[q] >= 0.99999 || (d[a] === d[b] && d[a] === d[c] && d[a + 1] === d[b + 1] && d[a + 1] === d[c + 1])) {
      const e = wts[q] >= 0.99999 ? a : n;
      out[w] = d[e];
      out[w + 1] = d[e + 1];
      out[w + 2] = wts[q] >= 0.99999 ? d[a + 2] : d[a + 2] * wts[q] + d[b + 2] * wts[q + 1] + d[c + 2] * wts[q + 2];
    } else {
      m = 0;
      for (let k = 0; k < 3; k++) {
        const e = tri[q + k] * st,
          f = wts[q + k];
        add(d[e], d[e + 2] * f);
        add(d[e + 1], (1 - d[e + 2]) * f);
      }
      const i = top();
      if (i < 0) {
        out[w] = d[n];
        out[w + 1] = d[n + 1];
        out[w + 2] = d[n + 2];
      } else {
        const wi = Wt[i];
        Wt[i] = 0;
        let j = top();
        if (j >= 0 && Wt[j] < wi * 0.005) j = -1;
        if (j < 0) {
          if (d[n] === J[i]) {
            out[w] = J[i];
            out[w + 1] = d[n + 1];
            out[w + 2] = 1;
          } else if (d[n + 1] === J[i]) {
            out[w] = d[n];
            out[w + 1] = J[i];
            out[w + 2] = 0;
          } else {
            out[w] = out[w + 1] = J[i];
            out[w + 2] = 1;
          }
        } else if (J[j] === d[n] || (J[i] === d[n + 1] && J[j] !== d[n + 1])) {
          out[w] = J[j];
          out[w + 1] = J[i];
          out[w + 2] = Wt[j] / (wi + Wt[j]);
        } else {
          out[w] = J[i];
          out[w + 1] = J[j];
          out[w + 2] = wi / (wi + Wt[j]);
        }
      }
    }
    if (st === 4) {
      if (!packed) out[w + 3] = d[a + 3] * wts[q] + d[b + 3] * wts[q + 1] + d[c + 3] * wts[q + 2];
      else if (d[a + 3] >= 0 && d[b + 3] >= 0 && d[c + 3] >= 0 && d[n + 3] >= 0) {
        let x = 0,
          y = 0;
        for (let k = 0; k < 3; k++) {
          const e = d[tri[q + k] * 4 + 3],
            hi = Math.floor(e / 4096);
          x += hi * wts[q + k];
          y += (e - hi * 4096) * wts[q + k];
        }
        out[w + 3] = Math.round(x) * 4096 + Math.round(y);
      } else out[w + 3] = d[n + 3];
    }
  }
  return out;
}

function cohere(D, Q, CI, S, tid, tri, wts, dist, set, o) {
  const P = D.position,
    nv = P.length / 3,
    K = components(P, u32(D.index));
  if (!K.n) return;
  const par = new Map(),
    find = (i) => {
      if (!par.has(i)) {
        par.set(i, i);
        return i;
      }
      let r = i;
      while (par.get(r) !== r) r = par.get(r);
      while (i !== r) {
        const n = par.get(i);
        par.set(i, r);
        i = n;
      }
      return r;
    };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) par.set(b, a);
  };
  const nt = CI.length / 3;
  for (let t = 0; t < nt; t++) {
    const a = mainBone(S, CI[t * 3]);
    find(a);
    join(a, mainBone(S, CI[t * 3 + 1]));
    join(a, mainBone(S, CI[t * 3 + 2]));
    if (S.kind === 'pair') {
      const e = CI[t * 3] * S.stride,
        d = S.data;
      if (d[e + 2] > 0.02 && d[e + 2] < 0.98) join(d[e], d[e + 1]);
    }
  }
  const part = new Int32Array(nt),
    num = new Map();
  for (let t = 0; t < nt; t++) {
    const r = find(mainBone(S, CI[t * 3]));
    let c = num.get(r);
    if (c === undefined) num.set(r, (c = num.size));
    part[t] = c;
  }
  if (num.size < 2) return;
  const votes = new Array(K.n),
    members = Array.from({ length: K.n }, () => []);
  for (let v = 0; v < nv; v++) {
    const k = K.id[v];
    if (k < 0) continue;
    members[k].push(v);
    const m = (votes[k] ||= new Map()),
      p = part[tid[v]];
    m.set(p, (m.get(p) || 0) + 1);
  }
  const trees = new Map(),
    treeOf = (p) => {
      let T = trees.get(p);
      if (!T) {
        const L = [];
        for (let t = 0; t < nt; t++) if (part[t] === p) L.push(t);
        const I = new Uint32Array(L.length * 3);
        L.forEach((t, i) => {
          I[i * 3] = CI[t * 3];
          I[i * 3 + 1] = CI[t * 3 + 1];
          I[i * 3 + 2] = CI[t * 3 + 2];
        });
        trees.set(p, (T = { tree: triTree(Q, I), L }));
      }
      return T;
    };
  for (let k = 0; k < K.n; k++) {
    const m = votes[k];
    if (!m || m.size < 2) continue;
    let best = -1,
      bn = 0;
    for (const [p, n] of m)
      if (n > bn) {
        bn = n;
        best = p;
      }
    const M = members[k];
    if (bn < M.length * (o.majority ?? 0.5) && o.coherent !== 'force') continue;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (const v of M) {
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const lim = Math.hypot(x1 - x0, y1 - y0, z1 - z0) * (o.stray ?? 0.35),
      T = treeOf(best),
      fix = [];
    let ok = true;
    for (const v of M) {
      if (part[tid[v]] === best) continue;
      const h = T.tree.near(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]),
        d = Math.sqrt(h.d2);
      if (d > lim + dist[v] && o.coherent !== 'force') {
        ok = false;
        break;
      }
      fix.push([v, T.L[h.t], [h.w[0], h.w[1], h.w[2]], d]);
    }
    if (ok)
      for (const [v, t, w, d] of fix) {
        tid[v] = t;
        set(v, t, w, d);
      }
  }
}

export function usedVertices(index) {
  let lo = Infinity,
    hi = -1;
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi < 0) return new Uint32Array(0);
  const m = new Uint8Array(hi - lo + 1);
  let n = 0;
  for (let i = 0; i < index.length; i++) {
    const v = index[i] - lo;
    if (!m[v]) {
      m[v] = 1;
      n++;
    }
  }
  const s = new Uint32Array(n);
  n = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) s[n++] = i + lo;
  return s;
}
