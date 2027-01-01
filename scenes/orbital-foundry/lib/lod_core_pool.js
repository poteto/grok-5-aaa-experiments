import * as S from './lod_shared.js';
import { weld } from './lod_cluster.js';
import { oct, aoq } from './mesh_geom.js';
import { Q, tiles, spare, rangeAt } from './lod_core_q.js';
const { LOD, warn } = S,
  now = () => performance.now();
let pages = [],
  refs = [],
  progs = [];
let pool = null,
  frameNo = 0,
  gpu = null;
const st = {
  pages: 0,
  resident: 0,
  used: 0,
  uploads: 0,
  built: 0,
  buildMs: 0,
  misses: 0,
  refined: 0,
  refV: 0,
  gen: 0,
  size: 0,
};
export function reset() {
  pages = [];
  refs = [];
  progs = [];
  pool = null;
  gpu = null;
  held = new Set();
  Object.assign(st, {
    pages: 0,
    resident: 0,
    used: 0,
    uploads: 0,
    built: 0,
    buildMs: 0,
    misses: 0,
    refined: 0,
    refV: 0,
    gen: 0,
    size: 0,
  });
}
export const wanted = () => pages.length + refs.length > 0;
export const stats = () => ({ ...st, sources: refs.length, programs: progs.length });
function pack(m, pid, groupOf, pad, sub) {
  let I = m.indices,
    map = null,
    n = m.n;
  if (sub) {
    const R = new Int32Array(m.n).fill(-1),
      L = [];
    I = new Uint32Array(m.indices.length);
    for (let i = 0; i < I.length; i++) {
      const v = m.indices[i];
      if (R[v] < 0) {
        R[v] = L.length;
        L.push(v);
      }
      I[i] = R[v];
    }
    map = L;
    n = L.length;
  }
  const P = new Float32Array(n * 3),
    b = new ArrayBuffer(n * 32),
    U = new Uint32Array(b),
    F = new Float32Array(b),
    many = typeof pid !== 'number';
  for (let j = 0; j < n; j++) {
    const i = map ? map[j] : j,
      w = j * 8,
      p = many ? pid[i] : pid;
    P[j * 3] = m.positions[i * 3];
    P[j * 3 + 1] = m.positions[i * 3 + 1];
    P[j * 3 + 2] = m.positions[i * 3 + 2];
    F[w] = m.uvs ? m.uvs[i * 2] : 0;
    F[w + 1] = m.uvs ? m.uvs[i * 2 + 1] : 0;
    F[w + 2] = m.edges ? m.edges[i] : 100;
    U[w + 3] = oct(m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2]);
    U[w + 4] = p;
    U[w + 6] = aoq(m.ao ? m.ao[i] : 1, groupOf(p));
    U[w + 7] = pad;
  }
  return { P, U, I, n };
}
export function page(src, groupOf, pad = 0) {
  const p = { at: -1, X: null, used: 0, groupOf, pad, fix: null, dead: false, busy: false };
  if (src.m) {
    Object.assign(p, pack(src.m, src.pid, groupOf, pad, true));
    p.tris = p.I.length / 3;
  } else {
    p.make = src.make;
    p.tris = src.tris || 100000;
    p.n = 0;
  }
  pages.push(p);
  st.pages++;
  return p;
}
function adopt(p, d) {
  p.busy = false;
  p.make = d && p.again ? p.make : null;
  if (!d?.m?.indices?.length) {
    if (p.hollow && d) {
      p.none = true;
      p.X = new Uint32Array(0);
      p.tris = 0;
    } else p.dead = true;
    return;
  }
  Object.assign(p, pack(d.m, d.pid, p.groupOf, p.pad, false));
  p.tris = p.I.length / 3;
  p.fix?.(p);
  st.built++;
}
let budgetMs = 0;
/*hitchfix*/ export function hfBuild(p) {
  const b = budgetMs;
  budgetMs = 1;
  try {
    return realize(p);
  } finally {
    budgetMs = b;
  }
} /*/hitchfix*/
export function hmBuild(p) {
  const b = budgetMs;
  budgetMs = 1;
  try {
    return realize(p);
  } finally {
    budgetMs = b;
  }
}
function realize(p) {
  if (p.P) return true;
  if (p.dead || p.busy || !p.make) return false;
  if (!Q.exact && budgetMs <= 0) return false;
  const t = now();
  try {
    const r = p.make();
    if (r && r.then) {
      p.busy = true;
      r.then(
        (d) => adopt(p, d),
        (e) => {
          p.dead = true;
          warn('lazy level failed', e);
        },
      );
    } else adopt(p, r);
  } catch (e) {
    p.dead = true;
    warn('lazy level failed', e);
  }
  const ms = now() - t;
  budgetMs -= ms;
  st.buildMs += ms;
  return !!p.P;
}
function alloc(n) {
  const F = pool.free;
  for (let i = 0; i < F.length; i++)
    if (F[i][1] >= n) {
      const a = F[i][0];
      F[i][0] += n;
      F[i][1] -= n;
      if (!F[i][1]) F.splice(i, 1);
      return a;
    }
  return -1;
}
function release(a, n) {
  const F = pool.free;
  let i = 0;
  while (i < F.length && F[i][0] < a) i++;
  F.splice(i, 0, [a, n]);
  if (i + 1 < F.length && F[i][0] + F[i][1] === F[i + 1][0]) {
    F[i][1] += F[i + 1][1];
    F.splice(i + 1, 1);
  }
  if (i > 0 && F[i - 1][0] + F[i - 1][1] === F[i][0]) {
    F[i - 1][1] += F[i][1];
    F.splice(i, 1);
  }
}
function evict(p) {
  release(p.at, p.n);
  p.at = -1;
  p.X = null;
  st.resident--;
  st.used -= p.n;
  if (p.again) {
    kept.push(p);
    keptN += p.n;
    while (keptN > 1.5e6 && kept.length) {
      const q = kept.shift();
      keptN -= q.n;
      if (q.at < 0) q.P = q.U = q.I = null;
    }
  }
}
let kept = [],
  keptN = 0;
export function get(p, load = true) {
  if (!pool) return null;
  if (p.none) return p.X;
  if (p.at >= 0) {
    p.used = frameNo;
    return p.X;
  }
  if (!load) return null;
  if (!realize(p)) {
    if (p.none) return p.X;
    st.misses++;
    return null;
  }
  if (!Q.exact && upLeft <= 0) {
    st.misses++;
    return null;
  }
  let a = alloc(p.n);
  if (a < 0) {
    const old = pages
      .filter((q) => q.at >= 0 && q.used < frameNo - (Q.exact ? 0 : 2))
      .sort((x, y) => x.used - y.used || x.at - y.at);
    for (const q of old) {
      evict(q);
      a = alloc(p.n);
      if (a >= 0) break;
    }
    if (a < 0) {
      st.misses++;
      return null;
    }
  }
  place(p, a);
  p.used = frameNo;
  upLeft -= p.n;
  return p.X;
}
function place(p, a) {
  const o = pool.v0 + a,
    D = LOD.device.queue;
  D.writeBuffer(LOD.scene.bs[0], o * 12, p.P);
  D.writeBuffer(LOD.scene.bs[1], o * 32, p.U);
  p.at = a;
  p.X = new Uint32Array(p.I.length);
  for (let i = 0; i < p.I.length; i++) p.X[i] = p.I[i] + o;
  p.X.lodAbs = true;
  st.resident++;
  st.used += p.n;
  st.uploads++;
}
let upLeft = 0;
function bakeFn(r, m) {
  const res = Math.min(1024, r.res || 256),
    U = m.uvs,
    P = m.positions,
    N = m.normals,
    I = m.indices;
  let u0 = Infinity,
    v0 = Infinity,
    u1 = -Infinity,
    v1 = -Infinity;
  for (let i = 0; i < I.length; i++) {
    const u = U[I[i] * 2],
      v = U[I[i] * 2 + 1];
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  const rect = r.rect || [u0, v0, Math.max(u1, u0 + 1e-6), Math.max(v1, v0 + 1e-6)];
  [u0, v0, u1, v1] = rect;
  const D = new Float32Array(res * res),
    done = new Uint8Array(res * res),
    at = { u: 0, v: 0, vertex: 0, edge: r.edge || 0.001 };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const X = [a, b, c].map((i) => ((U[i * 2] - u0) / (u1 - u0)) * res - 0.5),
      Y = [a, b, c].map((i) => ((U[i * 2 + 1] - v0) / (v1 - v0)) * res - 0.5);
    const den = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2]);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...X))),
      x1 = Math.min(res - 1, Math.ceil(Math.max(...X))),
      y0 = Math.max(0, Math.floor(Math.min(...Y))),
      y1 = Math.min(res - 1, Math.ceil(Math.max(...Y)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = y * res + x;
        if (done[k]) continue;
        const w0 = ((Y[1] - Y[2]) * (x - X[2]) + (X[2] - X[1]) * (y - Y[2])) / den,
          w1 = ((Y[2] - Y[0]) * (x - X[2]) + (X[0] - X[2]) * (y - Y[2])) / den,
          w2 = 1 - w0 - w1;
        if (w0 < -0.05 || w1 < -0.05 || w2 < -0.05) continue;
        const L = (A, j) => A[a * 3 + j] * w0 + A[b * 3 + j] * w1 + A[c * 3 + j] * w2;
        at.u = u0 + ((x + 0.5) / res) * (u1 - u0);
        at.v = v0 + ((y + 0.5) / res) * (v1 - v0);
        at.vertex = a;
        const h = r.fn(L(P, 0), L(P, 1), L(P, 2), L(N, 0), L(N, 1), L(N, 2), at);
        D[k] = typeof h === 'number' ? h : h ? h[0] * N[a * 3] + h[1] * N[a * 3 + 1] + h[2] * N[a * 3 + 2] : 0;
        done[k] = 1;
      }
  }
  return { width: res, height: res, data: D, scale: 1, bias: 0, rect };
}
function mapData(M) {
  const { width: w, height: h } = M;
  let D = M.data;
  const ch = Math.max(1, Math.round(D.length / (w * h)));
  const sc =
      D instanceof Uint8Array || D instanceof Uint8ClampedArray ? 1 / 255 : D instanceof Uint16Array ? 1 / 65535 : 1,
    k = M.scale ?? M.depth ?? 1,
    b = M.bias ?? 0;
  const o = new Float32Array(w * h);
  let mx = 0,
    lo = 0;
  for (let i = 0; i < w * h; i++) {
    o[i] = (D[i * ch] * sc - b) * k;
    mx = Math.max(mx, Math.abs(o[i]));
    lo = Math.max(lo, -o[i]);
  }
  return { w, h, d: o, rect: M.rect || [0, 0, 1, 1], rep: !!(M.repeat || M.wrap), mx, lo };
}
export function refine(r, m, s) {
  if (!r || !m?.indices?.length) return null;
  let map = r.map?.data ? mapData(r.map) : null;
  if (typeof r.fn === 'function' && m.uvs) map = mapData(bakeFn(r, m));
  const code = typeof r.wgsl === 'string' ? r.wgsl : '';
  const depth = r.depth > 0 ? +r.depth : map ? Math.max(map.mx, 1e-5) : 0.002;
  let prog = progs.find((p) => p.code === code);
  if (!prog) progs.push((prog = { code, i: progs.length, pipe: null }));
  const P = m.positions,
    I = m.indices,
    W = weld({ positions: P, indices: I }),
    nw = W.count;
  const GN = new Float32Array(nw * 3),
    hard = new Uint8Array(nw),
    E = new Map();
  let agree = 0;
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
    agree += x * m.normals[a] + y * m.normals[a + 1] + z * m.normals[a + 2];
    for (let k = 0; k < 3; k++) {
      const g = W.id[I[t + k]],
        h = W.id[I[t + ((k + 1) % 3)]];
      GN[g * 3] += x;
      GN[g * 3 + 1] += y;
      GN[g * 3 + 2] += z;
      const key = g < h ? g * nw + h : h * nw + g;
      E.set(key, (E.get(key) || 0) + 1);
    }
  }
  const sg = agree < 0 ? -1 : 1,
    mask = new Float32Array(nw).fill(1);
  if (r.pinBorder !== false)
    for (const [key, c] of E)
      if (c !== 2) {
        mask[Math.floor(key / nw)] = 0;
        mask[key % nw] = 0;
      }
  for (let g = 0; g < nw; g++) {
    const l = Math.hypot(GN[g * 3], GN[g * 3 + 1], GN[g * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) GN[g * 3 + k] *= sg / l;
  }
  const pin = S.pinOf(r.pin ?? s.pin),
    at = { u: 0, v: 0, vertex: 0, edge: 0 };
  if (pin)
    for (let g = 0; g < nw; g++) {
      const v = W.src[g];
      at.vertex = v;
      if (m.uvs) {
        at.u = m.uvs[v * 2];
        at.v = m.uvs[v * 2 + 1];
      }
      mask[g] *= 1 - pin(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], at);
    }
  for (let i = 0; i < m.n; i++) {
    const g = W.id[i];
    if (
      m.normals[i * 3] * GN[g * 3] + m.normals[i * 3 + 1] * GN[g * 3 + 1] + m.normals[i * 3 + 2] * GN[g * 3 + 2] <
      0.8
    )
      hard[g] = 1;
  }
  const T = tiles(P, I, 128, 2048),
    el = new Float32Array(nw);
  const remap = new Int32Array(m.n).fill(-1),
    src = [],
    tri = new Uint32Array(I.length);
  let o = 0;
  const len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)],
        l = len(a, b),
        g = W.id[a],
        h = W.id[b];
      if (l > el[g]) el[g] = l;
      if (l > el[h]) el[h] = l;
    }
  const C = T.cut.map((X, c) => {
    const t0 = o / 3,
      n = X.length / 3,
      L = new Float32Array(n),
      ord = new Uint32Array(n);
    for (let t = 0; t < n; t++) {
      ord[t] = t;
      L[t] = Math.max(el[W.id[X[t * 3]]], el[W.id[X[t * 3 + 1]]], el[W.id[X[t * 3 + 2]]]);
    }
    ord.sort((x, y) => L[y] - L[x]);
    const bk = [];
    let cur = null;
    for (let q = 0; q < n; q++) {
      const t = ord[q];
      if (!cur || L[t] < cur.len * 0.5) bk.push((cur = { t0: o / 3, n: 0, len: L[t] }));
      cur.n++;
      for (let k = 0; k < 3; k++) {
        const v = X[t * 3 + k];
        if (remap[v] < 0) {
          remap[v] = src.length;
          src.push(v);
        }
        tri[o++] = remap[v];
      }
    }
    return { t0, n, bk, len: L[ord[0]], s: T.sph.subarray(c * 4, c * 4 + 4), at: -1, nv: 0, key: -1, idx: null };
  });
  const nv = src.length,
    V = new Float32Array(nv * 8);
  src.forEach((v, i) => {
    const g = W.id[v];
    V.set(
      [
        P[v * 3],
        P[v * 3 + 1],
        P[v * 3 + 2],
        mask[g],
        GN[g * 3],
        GN[g * 3 + 1],
        GN[g * 3 + 2],
        hard[g] ? -el[g] : el[g],
      ],
      i * 8,
    );
  });
  const maxL = Math.max(1, Math.min(5, Math.round(Math.log2(r.max || 16))));
  const rg = r.range ?? s.range ?? s.dqRange ?? 1.5;
  const tol = LOD.cfg.sink ?? 0.0005,
    low = r.sink != null ? Math.max(0, +r.sink) : Math.min(depth, map ? map.lo : 0);
  const lift = r.lift === false ? 0 : r.lift >= 0 ? +r.lift : Math.max(0, low - tol);
  let probe = null;
  if (code && r.sink == null && r.lift == null && depth > tol) {
    probe = new Float32Array(256 * 12);
    const T = I.length / 3;
    for (let i = 0; i < 256; i++) {
      const t = Math.floor(((i + 0.5) / 256) * T) * 3,
        a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        u = ((i * 0.618) % 1) * 0.6 + 0.1,
        v = ((i * 0.382 + 0.3) % 1) * (0.8 - u),
        w = 1 - u - v,
        L = (A, n, k) => A[a * n + k] * u + A[b * n + k] * v + A[c * n + k] * w,
        g = W.id[a];
      probe.set(
        [
          L(P, 3, 0),
          L(P, 3, 1),
          L(P, 3, 2),
          m.edges ? m.edges[a] : 100,
          GN[g * 3],
          GN[g * 3 + 1],
          GN[g * 3 + 2],
          0,
          m.uvs ? L(m.uvs, 2, 0) : 0,
          m.uvs ? L(m.uvs, 2, 1) : 0,
          0,
          0,
        ],
        i * 12,
      );
    }
  }
  const R = {
    prog,
    map,
    depth,
    lift,
    probe,
    tol,
    V,
    tri,
    src: Uint32Array.from(src),
    C,
    edge: r.edge > 0 ? +r.edge : 0.0006,
    px: r.pixels > 0 ? +r.pixels : 3,
    maxL,
    range: typeof rg === 'number' ? [rg, rg * 2] : [+rg[0] || 0, +rg[1] || 0],
    smooth: r.smooth || 0,
    cav: r.cavity === true ? 0.4 : +r.cavity || 0,
    k: [0, 1, 2, 3].map((i) => +r.params?.[i] || 0),
    flat: [].concat(s.flat || r.flat || []).some((f) => /^edge/.test(f)) ? 1 : 0,
    abs: null,
    sph: S.boundsOf(P).sphere,
    live: [],
  };
  refs.push(R);
  return R;
}
const HEAD = `
struct Vw { eye: vec4f, a: vec4f, b: vec4f, k: vec4f, r: vec4f, m: vec4u };
@group(0) @binding(0) var<storage, read_write> pos: array<f32>;
@group(0) @binding(1) var<storage, read_write> att: array<u32>;
@group(0) @binding(2) var<storage, read> src: array<vec4f>;
@group(0) @binding(3) var<storage, read> sid: array<u32>;
@group(0) @binding(4) var<storage, read> job: array<vec4u>;
@group(0) @binding(5) var<storage, read> vws: array<Vw>;
@group(0) @binding(6) var<storage, read> hmap: array<f32>;
var<private> W: Vw;
var<private> lodr_k: vec4f;
fn tx(x: i32, y: i32) -> f32 { let w = i32(W.m.y); let h = i32(W.m.z); var i = x; var j = y;
if ((W.m.w & 1u) != 0u) { i = ((i % w) + w) % w; j = ((j % h) + h) % h; } else { i = clamp(i, 0, w - 1); j = clamp(j, 0, h - 1); }
return hmap[W.m.x + u32(j * w + i)]; }
fn lodr_map(uv: vec2f) -> f32 { if (W.m.y == 0u) { return 0.0; }
var s = (uv - W.r.xy) / (W.r.zw - W.r.xy);
if ((W.m.w & 1u) != 0u) { s = fract(s); } else if (any(s < vec2f(0.0)) || any(s > vec2f(1.0))) { return 0.0; }
let q = s * vec2f(f32(W.m.y), f32(W.m.z)) - 0.5; let f = floor(q); let t = q - f; let i = vec2i(f);
return mix(mix(tx(i.x, i.y), tx(i.x + 1, i.y), t.x), mix(tx(i.x, i.y + 1), tx(i.x + 1, i.y + 1), t.x), t.y); }
`;
const OCT = `fn un(o: u32) -> vec3f { let e = unpack2x16snorm(o); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn en(v: vec3f) -> u32 { var n = v / max(abs(v.x) + abs(v.y) + abs(v.z), 1e-12); if (n.z < 0.0) { let o = n.xy; n.x = (1.0 - abs(o.y)) * select(-1.0, 1.0, o.x >= 0.0); n.y = (1.0 - abs(o.x)) * select(-1.0, 1.0, o.y >= 0.0); } return max(pack2x16snorm(n.xy), 1u); }
`;
const BODY =
  OCT +
  `
var<private> cP: array<vec3f, 3>; var<private> cG: array<vec3f, 3>; var<private> cN: array<vec3f, 3>; var<private> cA: array<vec4f, 3>;
var<private> cM: vec3f; var<private> cQ: vec3f; var<private> cS: f32; var<private> cL: vec3f; var<private> cT: f32; var<private> N: i32; var<private> cF: bool; var<private> cU: f32;
fn H(p: vec3f, n: vec3f, uv: vec2f, e: f32) -> f32 { var h = HEIGHT; if (W.b.w > 1.0) { h += hmap[0]; } return clamp(h, -W.a.w, W.a.w); }
fn lvl(len: f32, d: f32) -> f32 { let t = max(W.a.y, max(d, 0.02) * W.a.x); let f = 1.0 - smoothstep(W.eye.w * 0.7, W.eye.w, d); return clamp(log2(max(len / t, 1e-6)), 0.0, W.a.z) * f; }
fn elvl(a: vec3f, b: vec3f) -> f32 { let e = b - a; let l2 = max(dot(e, e), 1e-20); let t = clamp(dot(W.eye.xyz - a, e) / l2, 0.0, 1.0); return lvl(sqrt(l2), distance(a + e * t, W.eye.xyz)); }
struct Pt { p: vec3f, h: f32 };
fn full(b: vec3f) -> Pt {
let p = cP[0] * b.x + cP[1] * b.y + cP[2] * b.z;
let f = dot(cM, b);
if (f <= 0.0) { return Pt(p, 0.0); }
let g = normalize(cG[0] * b.x + cG[1] * b.y + cG[2] * b.z + vec3f(0.0, 1e-9, 0.0));
let a = cA[0] * b.x + cA[1] * b.y + cA[2] * b.z;
let h = H(p, g, a.xy, select(a.z, cA[0].z, cF)) * f;
var o = g * (h + cU * f);
if (W.b.x > 0.0) {
let sm = W.b.x * select(cS, min(select(1.0, cQ.x, b.x > 0.0), min(select(1.0, cQ.y, b.y > 0.0), select(1.0, cQ.z, b.z > 0.0))), min(b.x, min(b.y, b.z)) <= 0.0);
let q = cG[0] * (dot(p - cP[0], cG[0]) * b.x) + cG[1] * (dot(p - cP[1], cG[1]) * b.y) + cG[2] * (dot(p - cP[2], cG[2]) * b.z); o -= q * sm * f; }
return Pt(p + o, h);
}
fn bc(i: i32, j: i32) -> vec3f { let u = f32(i) / f32(N); let v = f32(j) / f32(N); return vec3f(1.0 - u - v, u, v); }
fn lam(i: i32, j: i32) -> f32 { if (j == 0) { return cL.x; } if (i + j == N) { return cL.y; } if (i == 0) { return cL.z; } return cT; }
fn par(i: i32, j: i32, s: i32) -> vec4i { let a = (i / s) & 1; let b = (j / s) & 1;
if (a == 1 && b == 0) { return vec4i(i - s, j, i + s, j); } if (a == 0 && b == 1) { return vec4i(i, j - s, i, j + s); } return vec4i(i + s, j - s, i - s, j + s); }
fn top(i: i32, j: i32, s: i32, w: f32) -> Pt {
if (s >= N || ((i % (2 * s)) == 0 && (j % (2 * s)) == 0) || w >= 1.0) { return full(bc(i, j)); }
let q = par(i, j, s); let A = full(bc(q.x, q.y)); let B = full(bc(q.z, q.w));
if (w <= 0.0) { return Pt((A.p + B.p) * 0.5, (A.h + B.h) * 0.5); }
let F = full(bc(i, j));
return Pt(mix((A.p + B.p) * 0.5, F.p, w), mix((A.h + B.h) * 0.5, F.h, w)); }
fn at(i: i32, j: i32) -> Pt {
if ((i == 0 || i == N || j == N) && (i == 0 || j == 0)) { return full(bc(i, j)); }
let l = lam(i, j); let L = i32(ceil(l)); let s = max(N >> u32(L), 1); let w = clamp(l - f32(L - 1), 0.0, 1.0);
if (i % s == 0 && j % s == 0) { return top(i, j, s, w); }
var a: vec2i; var b: vec2i; var t: f32;
if (j == 0 || i == 0 || i + j == N) {
if (j == 0) { let k = (i / s) * s; a = vec2i(k, 0); b = vec2i(k + s, 0); t = f32(i - k) / f32(s); }
else if (i == 0) { let k = (j / s) * s; a = vec2i(0, k); b = vec2i(0, k + s); t = f32(j - k) / f32(s); }
else { let k = (i / s) * s; a = vec2i(k, N - k); b = vec2i(k + s, N - k - s); t = f32(i - k) / f32(s); }
let A = top(a.x, a.y, s, w); let B = top(b.x, b.y, s, w);
return Pt(mix(A.p, B.p, t), mix(A.h, B.h, t));
}
let k = vec2i((i / s) * s, (j / s) * s); let f = vec2f(f32(i - k.x), f32(j - k.y)) / f32(s);
let B = top(k.x + s, k.y, s, w); let C = top(k.x, k.y + s, s, w);
if (f.x + f.y <= 1.0) { let A = top(k.x, k.y, s, w); return Pt(A.p * (1.0 - f.x - f.y) + B.p * f.x + C.p * f.y, A.h * (1.0 - f.x - f.y) + B.h * f.x + C.h * f.y); }
let D = top(k.x + s, k.y + s, s, w); let g = f.x + f.y - 1.0;
return Pt(D.p * g + B.p * (1.0 - f.y) + C.p * (1.0 - f.x), D.h * g + B.h * (1.0 - f.y) + C.h * (1.0 - f.x));
}
@compute @workgroup_size(64) fn gen(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
let J = job[wg.x + wg.y * 32768u]; if (J.w == 0xffffffffu) { return; }
W = vws[J.w]; lodr_k = W.k;
cU = select(W.b.z, hmap[u32(-W.b.z)], W.b.z < 0.0);
let TL = J.z & 7u; let per = (J.z >> 3u) & 31u; N = 1 << TL;
let cnt = u32((N + 1) * (N + 2) / 2);
var sub = 0u; var k = li + (J.z >> 8u) * 64u;
if (per > 0u) { sub = li / cnt; k = li % cnt; if (sub >= per) { return; } } else if (k >= cnt) { return; }
let T = J.x + sub * 6u;
var g0 = 0u; cS = 1.0;
for (var c = 0u; c < 3u; c++) {
let v = sid[T + c]; let A = src[v * 2u]; let B = src[v * 2u + 1u];
let o = sid[T + 3u + c] * 8u; if (c == 0u) { g0 = o; }
cP[c] = A.xyz; cG[c] = B.xyz; cQ[c] = select(1.0, 0.0, B.w < 0.0); cS = min(cS, cQ[c]);
cM[c] = A.w * clamp(lvl(abs(B.w), distance(A.xyz, W.eye.xyz)), 0.0, 1.0);
cN[c] = un(att[o + 3u]);
cA[c] = vec4f(bitcast<f32>(att[o]), bitcast<f32>(att[o + 1u]), bitcast<f32>(att[o + 2u]), f32(att[o + 6u] & 0xffffu) / 65535.0);
}
cF = (W.m.w & 2u) != 0u || (max(cA[0].z, max(cA[1].z, cA[2].z)) > 1.5 && max(cA[0].z, max(cA[1].z, cA[2].z)) - min(cA[0].z, min(cA[1].z, cA[2].z)) > 1.0);
let cap = f32(TL);
cL = min(vec3f(elvl(cP[0], cP[1]), elvl(cP[1], cP[2]), elvl(cP[2], cP[0])), vec3f(cap));
cT = max(cL.x, max(cL.y, cL.z));
var j = i32(floor((f32(2 * N + 3) - sqrt(f32((2 * N + 3) * (2 * N + 3)) - 8.0 * f32(k))) * 0.5));
j = clamp(j, 0, N);
var r0 = j * (N + 1) - j * (j - 1) / 2;
if (i32(k) < r0) { j -= 1; r0 = j * (N + 1) - j * (j - 1) / 2; } else if (i32(k) >= r0 + N + 1 - j) { r0 += N + 1 - j; j += 1; }
let i = i32(k) - r0;
let b = bc(i, j); let q = at(i, j);
let o = J.y + sub * cnt + k;
pos[o * 3u] = q.p.x; pos[o * 3u + 1u] = q.p.y; pos[o * 3u + 2u] = q.p.z;
var n = normalize(cN[0] * b.x + cN[1] * b.y + cN[2] * b.z + vec3f(0.0, 1e-9, 0.0));
let a = cA[0] * b.x + cA[1] * b.y + cA[2] * b.z;
let f = dot(cM, b);
var ao = a.w;
let e = select(a.z, cA[0].z, cF);
if (f > 0.0) {
let p = cP[0] * b.x + cP[1] * b.y + cP[2] * b.z;
let g = normalize(cG[0] * b.x + cG[1] * b.y + cG[2] * b.z + vec3f(0.0, 1e-9, 0.0));
let e1 = cP[1] - cP[0]; let e2 = cP[2] - cP[0];
let d11 = dot(e1, e1); let d12 = dot(e1, e2); let d22 = dot(e2, e2); let dn = max(d11 * d22 - d12 * d12, 1e-30);
let t1 = normalize(e1 + vec3f(1e-12, 0.0, 0.0)); let t2 = cross(normalize(cross(e1, e2) + vec3f(0.0, 0.0, 1e-30)), t1);
let stp = max(W.a.y, max(distance(p, W.eye.xyz), 0.02) * W.a.x) * 0.5;
let u1 = vec2f((d22 * dot(t1, e1) - d12 * dot(t1, e2)) / dn, (d11 * dot(t1, e2) - d12 * dot(t1, e1)) / dn) * stp;
let u2 = vec2f((d22 * dot(t2, e1) - d12 * dot(t2, e2)) / dn, (d11 * dot(t2, e2) - d12 * dot(t2, e1)) / dn) * stp;
let du = cA[1].xy - cA[0].xy; let dv = cA[2].xy - cA[0].xy;
let w1 = du * u1.x + dv * u1.y; let w2 = du * u2.x + dv * u2.y;
let hx = H(p + t1 * stp, g, a.xy + w1, e) - H(p - t1 * stp, g, a.xy - w1, e);
let hy = H(p + t2 * stp, g, a.xy + w2, e) - H(p - t2 * stp, g, a.xy - w2, e);
n = normalize(n - (t1 * hx + t2 * hy) / (2.0 * stp) * f);
ao *= 1.0 - W.b.y * clamp(-q.h / W.a.w, 0.0, 1.0);
}
let w = o * 8u;
att[w] = bitcast<u32>(a.x); att[w + 1u] = bitcast<u32>(a.y); att[w + 2u] = bitcast<u32>(e);
att[w + 3u] = en(n); att[w + 4u] = att[g0 + 4u]; att[w + 5u] = att[g0 + 5u];
att[w + 6u] = (att[g0 + 6u] & 0xffff0000u) | u32(clamp(ao, 0.0, 1.0) * 65535.0); att[w + 7u] = att[g0 + 7u];
}`;
const PROBE = `
@group(0) @binding(0) var<storage, read> smp: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> res: array<f32>;
@group(0) @binding(6) var<storage, read> hmap: array<f32>;
var<private> lodr_k: vec4f;
fn lodr_map(uv: vec2f) -> f32 { return 0.0; }
var<workgroup> lo: array<f32, 64>;
`;
const PROBE2 = `
@compute @workgroup_size(64) fn pr(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
let o = wg.x * 770u; let hd = smp[o]; lodr_k = smp[o + 1u]; var m = 0.0; if (hd.z > 1.0) { m = hmap[0]; }
for (var i = li; i < 256u; i += 64u) { let a = o + 2u + i * 3u; let A = smp[a]; m = max(m, -clamp(lodr_h(A.xyz, smp[a + 1u].xyz, smp[a + 2u].xy, A.w), -hd.x, hd.x)); }
lo[li] = m; workgroupBarrier();
if (li == 0u) { for (var i = 1u; i < 64u; i++) { m = max(m, lo[i]); } res[wg.x] = max(0.0, m - hd.y); }
}`;
async function probeAll(device) {
  await Promise.all(
    progs.map(async (p) => {
      const L = refs.filter((R) => R.prog === p && R.probe);
      if (!L.length) return;
      try {
        const pipe = await device.createComputePipelineAsync({
          label: 'lod probe ' + p.i,
          layout: 'auto',
          compute: { module: device.createShaderModule({ code: PROBE + p.code + PROBE2 }), entryPoint: 'pr' },
        });
        const D = new Float32Array(L.length * 3080);
        L.forEach((R, i) => {
          D.set([R.depth, R.tol, 0, 0, ...R.k], i * 3080);
          D.set(R.probe, i * 3080 + 8);
        });
        const U = GPUBufferUsage.STORAGE,
          a = buf(D, U),
          b = buf(null, U | GPUBufferUsage.COPY_SRC, L.length * 4),
          h = buf(null, U, 16);
        const g = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: a } },
            { binding: 1, resource: { buffer: b } },
            { binding: 6, resource: { buffer: h } },
          ],
        });
        const e = device.createCommandEncoder(),
          c = e.beginComputePass();
        c.setPipeline(pipe);
        c.setBindGroup(0, g);
        c.dispatchWorkgroups(L.length);
        c.end();
        device.queue.submit([e.finish()]);
        a.destroy();
        h.destroy();
        p.probed = b;
        L.forEach((R, i) => {
          R.pi = i;
          R.probe = null;
        });
      } catch (e) {
        warn('refine probe failed', e);
      }
    }),
  );
}
const buf = (d, usage, size) => {
  const b = Q.dev.createBuffer({
    size: Math.max(256, Math.ceil((size || d.byteLength) / 16) * 16),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  if (d && d.byteLength) Q.dev.queue.writeBuffer(b, 0, d.buffer, d.byteOffset, d.byteLength);
  return b;
};
export async function compile(device) {
  if (!device || !progs.length) return;
  const mk = (code, entryPoint, label) =>
    device.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: device.createShaderModule({ code, label }), entryPoint },
    });
  await Promise.all([
    ...progs.map((p) =>
      mk(
        HEAD + p.code + BODY.replace('HEIGHT', p.code ? 'lodr_h(p, n, uv, e)' : 'lodr_map(uv)'),
        'gen',
        'lod refine ' + p.i,
      ).then(
        (x) => {
          p.pipe = x;
        },
        (e) => warn('refine shader failed', e),
      ),
    ),
    probeAll(device),
  ]);
}
export function reserve(room) {
  if (!wanted()) return 0;
  let pg = 0;
  for (const p of pages) pg += p.n || Math.round(p.tris * 0.6);
  const want =
    LOD.cfg.pool > 0 ? +LOD.cfg.pool : Math.min(3e6, (refs.length ? 2e6 : 0) + Math.min(pg, refs.length ? 1e6 : 2e6));
  const size = Math.max(0, Math.floor(Math.min(want, room)));
  const pn = refs.length
    ? pages.length
      ? Math.min(Math.floor(size * 0.4), Math.max(Math.ceil(pg * 1.25), 1))
      : 0
    : size;
  pool = { size, pn, free: pn ? [[0, pn]] : [], rfree: [[pn, size - pn]], v0: 0 };
  st.size = size;
  return size;
}
export const refTris = () => (pool ? Math.floor(pool.size * 1.8) : 0);
export function start(v0) {
  if (pool) pool.v0 = v0;
  if (!refs.length) return;
  let nv = 0,
    nt = 0,
    nm = 0;
  for (const R of refs)
    if (R.abs) {
      nv += R.abs.length;
      nt += R.tri.length / 3;
      if (R.map) nm += R.map.d.length;
    }
  let np = 4;
  for (const p of progs)
    if (p.probed) {
      p.p0 = np;
      np += p.probed.size / 4;
    }
  const V = new Float32Array(nv * 8),
    I = new Uint32Array(nt * 6),
    M = new Float32Array(nm + np);
  nv = nt = 0;
  nm = np;
  for (const R of refs) {
    if (!R.abs) continue;
    V.set(R.V, nv * 8);
    R.j0 = nt * 6;
    for (let t = 0; t < R.tri.length / 3; t++)
      for (let k = 0; k < 3; k++) {
        const v = R.tri[t * 3 + k];
        I[(nt + t) * 6 + k] = v + nv;
        I[(nt + t) * 6 + 3 + k] = R.abs[v];
      }
    R.m0 = nm;
    if (R.map) {
      M.set(R.map.d, nm);
      nm += R.map.d.length;
      R.map.d = null;
    }
    nv += R.abs.length;
    nt += R.tri.length / 3;
    R.V = null;
  }
  const U = GPUBufferUsage.STORAGE;
  gpu = {
    V: buf(V, U),
    I: buf(I, U),
    M: buf(M, U),
    J: buf(null, U, 1 << 20),
    W: buf(null, U, 96 * 256),
    cap: (1 << 20) / 16,
    jobs: [],
    views: [],
    bind: new Map(),
  };
  for (const p of progs)
    if (p.probed) {
      const e = Q.dev.createCommandEncoder();
      e.copyBufferToBuffer(p.probed, 0, gpu.M, p.p0 * 4, p.probed.size);
      Q.dev.queue.submit([e.finish()]);
      p.probed.destroy();
      p.probed = null;
    }
}
const tmpl = [];
function template(L) {
  if (tmpl[L]) return tmpl[L];
  const n = 1 << L,
    id = (i, j) => j * (n + 1) - (j * (j - 1)) / 2 + i,
    o = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n - j; i++) {
      o.push(id(i, j), id(i + 1, j), id(i, j + 1));
      if (i + j < n - 1) o.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
    }
  return (tmpl[L] = Uint16Array.from(o));
}
function ralloc(n) {
  const F = pool.rfree;
  for (let i = 0; i < F.length; i++)
    if (F[i][1] >= n) {
      const a = F[i][0];
      F[i][0] += n;
      F[i][1] -= n;
      if (!F[i][1]) F.splice(i, 1);
      return a;
    }
  return -1;
}
function rfree(c) {
  if (c.at < 0) return;
  const keep = pool.free;
  pool.free = pool.rfree;
  release(c.at, c.nv);
  pool.free = keep;
  st.refV -= c.nv;
  c.at = -1;
  c.idx = null;
  c.key = -1;
}
export function begin(exact, cut) {
  frameNo++;
  Q.exact = exact;
  budgetMs = exact ? Infinity : Math.max(0, Math.min(4, spare()));
  upLeft = exact ? Infinity : spare() > 0 ? 400000 : 0;
  st.refined = 0;
  if (gpu) {
    gpu.jobs = progs.map(() => []);
    gpu.views = [];
    gpu.want = [];
  }
  if (exact && pool) for (const p of pages) if (p.at >= 0 && p.used < frameNo) p.used = -1;
}
export function ask(R, V, q, err, vis, xm = 1) {
  if (!gpu || !R.abs || !R.prog.pipe) return null;
  const range = rangeAt(R.range, q) * Q.lens * xm;
  err /= xm;
  if (!(range > 0)) return null;
  const s = R.sph;
  if (Math.hypot(s[0] - V.x, s[1] - V.y, s[2] - V.z) - s[3] > range) return null;
  const g = Math.max(0.004, range * 0.01),
    qz = (v) => Math.round(v / g) * g;
  V = { x: qz(V.x), y: qz(V.y), z: qz(V.z), ppu: V.ppu, pl: V.pl };
  const tok = { R, V, range, err: Math.round(err * 50) / 50, out: [], vi: gpu.views.length, list: [] };
  for (const c of R.C) {
    const p = c.s,
      d = Math.max(0, Math.hypot(p[0] - V.x, p[1] - V.y, p[2] - V.z) - p[3]);
    if (
      d < range &&
      c.len > Math.max(R.edge, (d * R.px * tok.err) / V.ppu) &&
      vis(V, p[0], p[1], p[2], p[3] + R.depth + g)
    )
      tok.list.push([d, c]);
  }
  if (!tok.list.length) return null;
  gpu.views.push(tok);
  return tok;
}
const NV = [3, 6, 15, 45, 153, 561];
const lvl = (R, len, d, k, range) => {
  const t = Math.max(R.edge, Math.max(d, 0.02) * k);
  let f = Math.min(1, Math.max(0, (d - range * 0.7) / (range * 0.3)));
  f = 1 - f * f * (3 - 2 * f);
  return Math.min(R.maxL, Math.max(0, Math.log2(Math.max(len / t, 1e-6)))) * f;
};
function size(e, scale) {
  const { R, V, range } = e.t,
    k = (R.px * e.t.err * scale) / V.ppu;
  let nv = 0,
    key = 1;
  for (const b of e.c.bk) {
    const L = Math.ceil(lvl(R, b.len, e.d, k, range) - 1e-4);
    b.L = L > 0 ? L : 0;
    nv += b.n * NV[b.L];
    key = key * 7 + b.L;
  }
  e.nv = nv;
  e.key = key;
  return nv;
}
let rscale = 1,
  held = new Set();
export function flush() {
  if (gpu && (gpu.views.length || held.size)) {
    const all = [];
    for (const t of gpu.views) for (const [d, c] of t.list) all.push({ d, c, t });
    all.sort((a, b) => a.d - b.d);
    const cap = (pool.size - pool.pn) * 0.92;
    let scale = Q.exact ? 1 : Math.max(1, rscale * 0.98),
      tot;
    for (let it = 0; it < 8; it++) {
      tot = 0;
      for (const e of all) tot += size(e, scale);
      if (tot <= cap) break;
      scale *= Math.max(1.1, Math.min(2, Math.sqrt(tot / cap)));
    }
    rscale = scale;
    const use = [];
    let used = 0;
    for (const e of all) {
      size(e, scale);
      if (e.c.bk[0].L === 0 || used + e.nv > cap) continue;
      used += e.nv;
      use.push(e);
      e.c.seen = frameNo;
    }
    for (const c of held)
      if (c.seen !== frameNo) {
        rfree(c);
        held.delete(c);
      }
    for (const e of use) if (e.c.at >= 0 && e.c.key !== e.key) rfree(e.c);
    for (const e of use) {
      const c = e.c,
        t = e.t,
        R = t.R;
      t.k = (R.px * t.err * scale) / t.V.ppu;
      if (c.at < 0) {
        const a = ralloc(e.nv);
        if (a < 0) continue;
        c.at = a;
        c.nv = e.nv;
        c.key = e.key;
        st.refV += c.nv;
        c.vk = '';
        held.add(c);
        let ni = 0;
        for (const b of c.bk) ni += (b.n * 3) << (2 * b.L);
        const X = new Uint32Array(ni);
        let o = pool.v0 + a,
          w = 0;
        for (const b of c.bk) {
          const T = template(b.L),
            m = NV[b.L];
          for (let q = 0; q < b.n; q++, o += m) for (let i = 0; i < T.length; i++) X[w++] = T[i] + o;
        }
        c.idx = X;
        c.gen = ++st.gen;
      }
      const V = t.V,
        vk =
          V.x.toFixed(4) +
          ',' +
          V.y.toFixed(4) +
          ',' +
          V.z.toFixed(4) +
          ',' +
          t.range.toFixed(3) +
          ',' +
          t.k +
          (LOD.cfg.lift === false ? 'n' : '');
      if (c.vk !== vk) {
        c.vk = vk;
        const J = gpu.jobs[R.prog.i];
        let o = pool.v0 + c.at;
        for (const b of c.bk) {
          const m = NV[b.L],
            j0 = R.j0 + b.t0 * 6;
          if (m <= 64) {
            const per = Math.min(31, (64 / m) | 0);
            for (let q = 0; q < b.n; q += per) J.push(j0 + q * 6, o + q * m, b.L | (Math.min(per, b.n - q) << 3), t.vi);
          } else
            for (let q = 0; q < b.n; q++)
              for (let z = 0; z * 64 < m; z++) J.push(j0 + q * 6, o + q * m, b.L | (z << 8), t.vi);
          o += b.n * m;
        }
      }
      c.on = frameNo;
      st.refined += c.idx.length / 3;
    }
  }
  run();
}
export const on = (c) => c.on === frameNo && c.at >= 0;
function run() {
  const dev = LOD.device;
  let enc = null;
  if (gpu && gpu.jobs.some((j) => j.length)) {
    let total = 0;
    for (const j of gpu.jobs) total += j.length / 4;
    const pad = (n) => (n > 32768 ? Math.ceil(n / 32768) * 32768 : n);
    let need = 0;
    for (const j of gpu.jobs) need += pad(j.length / 4) + 16;
    if (need > gpu.cap) {
      gpu.J.destroy();
      gpu.cap = (need * 1.5) | 0;
      gpu.J = buf(null, GPUBufferUsage.STORAGE, gpu.cap * 16);
      gpu.bind.clear();
    }
    if (gpu.views.length * 96 > gpu.W.size) {
      gpu.W.destroy();
      gpu.W = buf(null, GPUBufferUsage.STORAGE, gpu.views.length * 192);
      gpu.bind.clear();
    }
    const wb = new ArrayBuffer(gpu.views.length * 96),
      F = new Float32Array(wb),
      U = new Uint32Array(wb);
    gpu.views.forEach((t, i) => {
      const R = t.R,
        o = i * 24;
      F.set(
        [
          t.V.x,
          t.V.y,
          t.V.z,
          t.range,
          t.k || 1,
          R.edge,
          R.maxL,
          R.depth,
          R.smooth,
          R.cav,
          LOD.cfg.lift === false ? 0 : R.pi != null ? -(R.prog.p0 + R.pi) : R.lift,
          0,
          ...R.k,
          ...(R.map ? R.map.rect : [0, 0, 1, 1]),
        ],
        o,
      );
      U.set([R.m0, R.map ? R.map.w : 0, R.map ? R.map.h : 0, (R.map?.rep ? 1 : 0) | (R.flat ? 2 : 0)], o + 20);
    });
    dev.queue.writeBuffer(gpu.W, 0, wb);
    const J = new Uint32Array(need * 4).fill(0xffffffff);
    let at = 0;
    const runs = [];
    gpu.jobs.forEach((j, i) => {
      if (!j.length) return;
      J.set(j, at * 4);
      runs.push([progs[i], at, j.length / 4]);
      at += pad(j.length / 4);
      at = Math.ceil(at / 16) * 16;
    });
    dev.queue.writeBuffer(gpu.J, 0, J, 0, at * 4);
    enc = dev.createCommandEncoder();
    const pass = enc.beginComputePass();
    for (const [p, a, n] of runs) {
      const g = dev.createBindGroup({
        layout: p.pipe.getBindGroupLayout(0),
        entries: [LOD.scene.bs[0], LOD.scene.bs[1], gpu.V, gpu.I, null, gpu.W, gpu.M].map((b, binding) => ({
          binding,
          resource: b ? { buffer: b } : { buffer: gpu.J, offset: a * 16, size: Math.ceil(pad(n) / 16) * 256 },
        })),
      });
      pass.setPipeline(p.pipe);
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(Math.min(n, 32768), Math.ceil(n / 32768));
    }
    pass.end();
  }
  if (enc) dev.queue.submit([enc.finish()]);
}
export function free() {
  let n = 0;
  for (const R of refs) {
    if (R.V) n += R.V.byteLength;
    R.V = R.probe = null;
    if (R.map) R.map.d = null;
  }
  return n;
}
export const bytes = () => (pool ? pool.size * 44 + pool.size * 1.8 * 12 : 0);
