import * as __L1 from './l1snap.js';
import * as __BK from './l1bake.js';
/*load8b*/ import * as __l8b from './load8b.js';
/*/load8b*/ /*load8*/ import { L8 as __l8 } from './load8.js';
/*/load8*/

import * as A from './api.js';
import { oct } from './mesh_geom.js';
import { normalsOf } from './soft.js';
import { chooseKeys, tolerance, expand, jointGuide, weights, DEFAULTS as KEYS } from './bakekeys.js';
const flips = () => {
  const s = String(normalsOf);
  return s.includes('O[o] = bx') && !s.includes('G.direct');
};
const REG = (globalThis[Symbol.for('of.chars')] ||= { pending: [], shading: '', config: {} });
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const ID = A.m4id();
const GV = 16;
const CODE = /* wgsl */ `
struct CsP {
  a: vec4u, //                                                       
  b: vec4u, // mode, normal mode, map offset, flags
  c: vec4u, //                                                                                                             
  d: vec4u, //                                                                           
  e: vec4u, //                         
  f: vec4f, //                       
  s: vec4f, //           
  o: vec4f, //            
  m0: vec4f, m1: vec4f, m2: vec4f,
};
@group(0) @binding(0) var<uniform> P: CsP;
@group(0) @binding(1) var<storage, read> S: array<u32>;
@group(0) @binding(2) var<storage, read> D: array<f32>;
@group(0) @binding(3) var<storage, read> K: array<u32>;
@group(0) @binding(4) var<storage, read_write> W: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> oPos: array<f32>;
@group(0) @binding(6) var<storage, read_write> oAttr: array<u32>;
@group(0) @binding(7) var<storage, read_write> oPrev: array<vec4f>;

fn wrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn packN(n0: vec3f) -> u32 { let l = abs(n0.x) + abs(n0.y) + abs(n0.z); if (l <= 1e-12) { return 0u; } let n = n0 / l; var e = n.xy; if (n.z < 0.0) { e = wrap(e); } return max(pack2x16snorm(e), 1u); }
fn unpackN(p: u32) -> vec3f { if (p == 0u) { return vec3f(0); } let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(wrap(n.xy), n.z); } return normalize(n); }
fn sf(i: u32) -> f32 { return bitcast<f32>(S[i]); }
fn s3(i: u32) -> vec3f { return vec3f(sf(i), sf(i + 1u), sf(i + 2u)); }
fn d3(i: u32) -> vec3f { return vec3f(D[i], D[i + 1u], D[i + 2u]); }
fn toPrev(p: vec3f) -> vec3f { let h = vec4f(p, 1.0); return vec3f(dot(P.m0, h), dot(P.m1, h), dot(P.m2, h)); }
fn key(f: u32, k: u32) -> vec3f { let o = (f * P.d.x + k) * 2u; return vec3f(unpack2x16snorm(K[o]), unpack2x16snorm(K[o + 1u]).x); }
fn cached(f0: u32, f1: u32, f2: u32, f3: u32, t: f32, k: u32) -> vec3f {
  let b = key(f1, k); let c = key(f2, k); var r = mix(b, c, t);
  if ((P.b.w & 4u) != 0u && t > 0.0) {
    let a = key(f0, k); let d = key(f3, k);
    let m1 = select((c - a) * 0.5, c - b, f0 == f1); let m2 = select((d - b) * 0.5, c - b, f3 == f2);
    let t2 = t * t; let t3 = t2 * t;
    r = (2.0 * t3 - 3.0 * t2 + 1.0) * b + (t3 - 2.0 * t2 + t) * m1 + (3.0 * t2 - 2.0 * t3) * c + (t3 - t2) * m2;
  }
  return P.o.xyz + r * P.s.xyz;
}
fn shaped(o: u32, p0: vec3f, prev: u32) -> vec3f {
  var p = p0; let s = S[o + 12u]; let n = S[o + 13u];
  for (var k = 0u; k < n; k++) { let e = s + k * 4u; let w = D[P.c.y + prev * P.c.z + S[e]]; if (w != 0.0) { p += s3(e + 1u) * w; } }
  return p;
}
struct Xf { r0: vec4f, r1: vec4f, r2: vec4f };
fn xf(o: u32, prev: u32) -> Xf {
  var x: Xf;
  for (var k = 0u; k < 4u; k++) {
    let sh = (k & 1u) * 16u; let w = f32((S[o + 10u + (k >> 1u)] >> sh) & 0xffffu) / 65535.0; if (w <= 0.0) { continue; }
    let b = (prev * P.c.x + ((S[o + 8u + (k >> 1u)] >> sh) & 0xffffu)) * 12u;
    x.r0 += vec4f(D[b], D[b + 1u], D[b + 2u], D[b + 3u]) * w; x.r1 += vec4f(D[b + 4u], D[b + 5u], D[b + 6u], D[b + 7u]) * w; x.r2 += vec4f(D[b + 8u], D[b + 9u], D[b + 10u], D[b + 11u]) * w;
  }
  return x;
}
fn ap(x: Xf, p: vec3f, w: f32) -> vec3f { let h = vec4f(p, w); return vec3f(dot(x.r0, h), dot(x.r1, h), dot(x.r2, h)); }

@compute @workgroup_size(64) fn cs_pos(@builtin(global_invocation_id) g: vec3u) {
  let v = g.x; let n = P.a.x; if (v >= n) { return; }
  let o = v * ${GV}u; let rest = s3(o); var p = rest; var pp = rest; var nr = unpackN(S[o + 3u]);
  if (P.b.x == 0u) {
    p = d3(P.c.x + v * 3u); pp = toPrev(d3(P.c.y + v * 3u));
    if ((P.b.w & 1u) != 0u) { nr = d3(P.c.z + v * 3u); }
  } else if (P.b.x == 1u) {
    let k = S[o + 7u];
    p = rest + cached(P.d.y, P.c.x, P.c.y, P.d.z, P.f.x, k);
    pp = toPrev(rest + cached(P.d.w, P.c.z, P.c.w, P.e.x, P.f.y, k));
  } else {
    let x = xf(o, 0u); p = ap(x, shaped(o, rest, 0u), 1.0);
    pp = toPrev(ap(xf(o, 1u), shaped(o, rest, 1u), 1.0));
    let m = ap(x, nr, 0.0); let l = dot(m, m); if (l > 1e-20) { nr = m * inverseSqrt(l); }
  }
  W[v] = vec4f(p, 1.0); W[n + v] = vec4f(pp, 0.0); W[2u * n + v] = vec4f(nr, 0.0);
}

@compute @workgroup_size(64) fn cs_out(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= P.a.y) { return; }
  let n = P.a.x; let v = S[P.b.z + i]; let o = v * ${GV}u; let a = W[v].xyz;
  let w = (P.a.z + i) * 3u; oPos[w] = a.x; oPos[w + 1u] = a.y; oPos[w + 2u] = a.z;
  oPrev[P.a.w + i] = W[n + v];
  let at = (P.a.z + i) * 8u;
  if ((P.b.w & 2u) != 0u) { oAttr[at + 3u] = oAttr[at + 7u]; return; }
  var nr = W[2u * n + v].xyz; var mode = P.b.y;
  if (mode == 3u) { mode = select(0u, 2u, (S[o + 14u] & 1u) != 0u && (P.b.w & 8u) != 0u); }
  let cnt = S[o + 6u];
  if (mode != 0u && cnt > 0u) {
    let s = S[o + 5u]; var acc = vec3f(0);
    for (var k = 0u; k < cnt; k++) { acc += cross(W[S[s + k * 2u]].xyz - a, W[S[s + k * 2u + 1u]].xyz - a); }
    let l = dot(acc, acc);
    if (l > 1e-30) {
      let b = acc * inverseSqrt(l);
      if (mode == 2u) { nr = b; } else {
        let r = unpackN(S[o + 4u]); let n0 = unpackN(S[o + 3u]); let d = dot(r, b);
        if (d < -0.95) { nr = select(n0, b, (P.b.w & 16u) != 0u); }
        else if (d > 0.999999) { nr = n0; }
        else { let k = cross(r, b); nr = n0 * d + cross(k, n0) + k * (dot(k, n0) / (1.0 + d)); }
      }
    } else if (mode == 1u) { nr = unpackN(S[o + 3u]); }
  }
  oAttr[at + 3u] = packN(nr);
}
`;

const MODES = { skinned: 0, skin: 0, keep: 0, engine: 1, auto: 1, hybrid: 1, recompute: 2, geometric: 2, shaped: 3 };
const matches = (sel, id) => {
  if (sel == null || sel === false || sel === 0) return false;
  if (sel === true || typeof sel === 'number') return true;
  if (Array.isArray(sel)) return sel.some((s) => matches(s, id));
  if (sel instanceof RegExp) return sel.test(id);
  if (typeof sel === 'string') {
    try {
      return new RegExp(sel).test(id);
    } catch {
      return id.includes(sel);
    }
  }
  if (isObj(sel)) return sel.only != null ? matches(sel.only, id) : true;
  return false;
};
const jointsOf = (g) => g.joints || g.J4 || g.skinIndex || g.idx || g.index || g.indices || g.boneIndices;
const isSkin = (g) => isObj(g) && !!jointsOf(g) && !!weightsOf(g);
const okBake = (b) => b === true || (typeof b === 'number' && b > 0) || isObj(b);
const weightsOf = (g) => g.weights || g.W4 || g.skinWeight || g.wt || g.weight || g.boneWeights;
/*                                                                                */
export function requestOf(d, I, cfg) {
  let r = pick(d);
  if (r === null && d.chItem?.o) r = pick(d.chItem.o);
  const id = String(d.id);
  if (r === false) return null;
  if (isSkin(r) && !d.direct && !d.chItem) return { ...r, mode: 'skin' };
  if (isSkin(r))
    r = {
      ...r,
      joints: null,
      weights: null,
      J4: null,
      W4: null,
      skinIndex: null,
      skinWeight: null,
      idx: null,
      index: null,
      indices: null,
      boneIndices: null,
      bake: r.bake ?? true,
    };
  if (okBake(r?.bake)) return cfg.bake === false ? { ...r, mode: 'live' } : { ...r, mode: 'bake' };
  if (r?.bake !== false && matches(cfg.bake, id) && !d.follows && !d.drive)
    return { ...(r || {}), mode: 'bake', bake: cfg.bake, auto: true };
  if (r) return { ...r, mode: 'live' };
  const live = cfg.live ?? true;
  if (matches(live, id) && !d.follows) return { mode: 'live', auto: true };
  return null;
}
function pick(o) {
  if (!o) return null;
  if (o.chGpu !== undefined) return o.chGpu;
  return ask(o.gpu, o.bake);
}
function ask(g, b) {
  if (g === false || g === 'cpu') return false;
  if (isObj(g)) return b !== undefined && b !== null && g.bake === undefined ? { ...g, bake: b } : g;
  if (g === 'bake') return { bake: okBake(b) ? b : true };
  if (okBake(b)) return { bake: b };
  if (b === false) return { live: true, bake: false };
  if (g === true || g === 'live') return { live: true };
  return null;
}
/*                                                                                                     */
export function stageRequest(it, d0) {
  const f = typeof d0 === 'function' ? d0 : d0?.fn || d0?.apply;
  const own = typeof d0 === 'object' && d0 ? d0 : {};
  const r = ask(f?.gpu ?? own.gpu ?? it.o?.gpu, f?.bake ?? own.bake ?? it.o?.bake);
  return r === null ? {} : { chGpu: r };
}

function skinData(g, G, model) {
  const J = jointsOf(g),
    Wt = weightsOf(g);
  if (!J || !Wt) throw new Error('gpu needs joints and weights');
  const nm = model?.mesh?.positions ? model.mesh.positions.length / 3 : G.n;
  let K = g.influences || 0,
    inModel;
  const fits = (n, k) => k >= 1 && J.length === n * k && Wt.length === n * k;
  const guess = (n) => K || [4, 8, 2, 3, 1, 5, 6, 7].find((k) => fits(n, k)) || 0;
  if (g.order === 'deformer' || !G.src) {
    inModel = false;
    K = guess(G.n);
  } else if (g.order === 'model' || fits(nm, guess(nm))) {
    inModel = true;
    K = guess(nm);
  } else {
    inModel = false;
    K = guess(G.n);
  }
  const n0 = inModel ? nm : G.n;
  if (!fits(n0, K))
    throw new Error(
      `gpu joints and weights hold ${J.length} and ${Wt.length} values for ${nm} model vertices (${G.n} deforming)`,
    );
  const src = (i) => (inModel ? G.src[i] : i);
  const root = g.root || g.weld || null,
    lead = (v) => (g.root ? g.root[v] : v);
  const JJ = new Uint16Array(G.n * 4),
    WW = new Float32Array(G.n * 4);
  let nb = Array.isArray(g.bones) ? g.bones.length : +g.bones || 0;
  const ord = Array.from({ length: K }, (_, i) => i);
  for (let i = 0; i < G.n; i++) {
    const v = lead(src(i)) * K;
    if (K > 4) ord.sort((a, b) => Wt[v + b] - Wt[v + a]);
    let s = 0;
    for (let q = 0; q < Math.min(4, K); q++) {
      const w = Math.max(0, +Wt[v + ord[q]] || 0),
        j = J[v + ord[q]] | 0;
      JJ[i * 4 + q] = w > 0 ? j : 0;
      WW[i * 4 + q] = w;
      s += w;
      if (w > 0 && j >= nb) nb = j + 1;
    }
    if (s > 0) for (let q = 0; q < 4; q++) WW[i * 4 + q] /= s;
    else WW[i * 4] = 1;
  }
  nb = Math.max(1, nb);
  let back = null;
  const users = () => {
    if (back) return back;
    back = new Map();
    for (let i = 0; i < G.n; i++) {
      const v = lead(src(i));
      const u = back.get(v);
      if (u === undefined) back.set(v, i);
      else if (Array.isArray(u)) u.push(i);
      else back.set(v, [u, i]);
    }
    return back;
  };
  let shapesIn = g.shapes || g.correctives || [];
  if (isObj(shapesIn))
    shapesIn = Object.entries(shapesIn).map(([k, v]) => (isObj(v) ? { name: k, ...v } : { name: k, positions: v }));
  const shapes = list(shapesIn).map((s, k) => {
    const dl = s.positions || s.deltas || s.delta || s.del || s.d,
      ix = s.indices || s.idx || s.index;
    if (!dl) throw new Error(`gpu shape ${k} has no positions`);
    const out = [],
      U = users(),
      put = (v, j) => {
        const x = dl[j * 3],
          y = dl[j * 3 + 1],
          z = dl[j * 3 + 2];
        if (!(Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-7)) return;
        const u = U.get(v);
        if (u === undefined) return;
        if (Array.isArray(u)) for (const i of u) out.push(i, x, y, z);
        else out.push(u, x, y, z);
      };
    if (ix) for (let j = 0; j < ix.length; j++) put(ix[j], j);
    else for (let j = 0; j < n0; j++) put(j, j);
    return { name: s.name ?? String(k), e: out, src: s };
  });
  const names = Array.from({ length: nb }, (_, i) => {
    const b = Array.isArray(g.bones) ? g.bones[i] : null;
    return typeof b === 'string' ? b : (b?.name ?? String(i));
  });
  return {
    J: JJ,
    W: WW,
    nb,
    shapes,
    names,
    sIndex: new Map(shapes.map((s, i) => [s.name, i])),
    root:
      root &&
      /*load8*/ (__l8.Int32Array || /*/load8*/ Int32Array) /*load8*/ /*/load8*/
        .from({ length: G.n }, (_, i) => {
          const u = users().get(root[src(i)]);
          return u === undefined ? i : Array.isArray(u) ? u[0] : u;
        }),
  };
}
function put44(o, b, m) {
  for (let r = 0; r < 3; r++) {
    o[b + r * 4] = m[r];
    o[b + r * 4 + 1] = m[4 + r];
    o[b + r * 4 + 2] = m[8 + r];
    o[b + r * 4 + 3] = m[12 + r];
  }
}
function palette(sk, M, o) {
  const nb = sk.nb;
  if (ArrayBuffer.isView(M) || (Array.isArray(M) && typeof M[0] === 'number')) {
    if (sk.rows === undefined)
      sk.rows =
        M.length === nb * 12 ||
        (M.length !== nb * 16 &&
          M.length % 12 === 0 &&
          !(M.length % 16 === 0 && M.length >= nb * 16 && M[3] === 0 && M[7] === 0 && M[11] === 0 && M[15] === 1));
    if (sk.rows) {
      for (let i = 0; i < nb * 12; i++) o[i] = M[i];
      return o;
    }
    if (M.length >= nb * 16) {
      for (let i = 0; i < nb; i++) {
        const a = i * 16,
          b = i * 12;
        for (let r = 0; r < 3; r++) {
          o[b + r * 4] = M[a + r];
          o[b + r * 4 + 1] = M[a + 4 + r];
          o[b + r * 4 + 2] = M[a + 8 + r];
          o[b + r * 4 + 3] = M[a + 12 + r];
        }
      }
      return o;
    }
    for (let i = 0; i < nb * 12; i++) o[i] = M[i];
    return o;
  }
  for (let i = 0; i < nb; i++) {
    let m = Array.isArray(M) ? M[i] : M instanceof Map ? M.get(sk.names[i]) : (M[sk.names[i]] ?? M[i]);
    if (m && m.length !== 16) m = m.matrix || m.m;
    put44(o, i * 12, m?.length === 16 ? m : ID);
  }
  return o;
}
function skinCPU(sk, G, st, i) {
  let x = G.rest[i * 3],
    y = G.rest[i * 3 + 1],
    z = G.rest[i * 3 + 2];
  for (let k = 0; k < sk.shapes.length; k++) {
    const w = st.w[k];
    if (!w) continue;
    const e = sk.shapes[k].e;
    for (let j = 0; j < e.length; j += 4)
      if (e[j] === i) {
        x += e[j + 1] * w;
        y += e[j + 2] * w;
        z += e[j + 3] * w;
      }
  }
  const o = [0, 0, 0];
  for (let q = 0; q < 4; q++) {
    const w = sk.W[i * 4 + q];
    if (!w) continue;
    const b = sk.J[i * 4 + q] * 12,
      M = st.M;
    for (let r = 0; r < 3; r++)
      o[r] += w * (M[b + r * 4] * x + M[b + r * 4 + 1] * y + M[b + r * 4 + 2] * z + M[b + r * 4 + 3]);
  }
  return o;
}

function boxInto(P, n, B, off = 0) {
  /*load8b*/ if (__l8b.box(P, n, B, off)) return B; /*/load8b*/
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = off, e = off + n * 3; i < e; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  B[0] = x0;
  B[1] = y0;
  B[2] = z0;
  B[3] = x1;
  B[4] = y1;
  B[5] = z1;
  return B;
}
const differs = (a, b) => {
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i] && a[i] === a[i]) return true;
  return false;
};
const sameM = (a, b) => {
  if (a === b) return true;
  for (let k = 0; k < 16; k++) if (a[k] !== b[k]) return false;
  return true;
};
function clusters(G, root, exact) {
  if (root) return root;
  if (G.cl && (!G.direct || exact)) return G.cl;
  const n = G.n,
    cl = new Int32Array(n),
    seen = new Map(),
    q = 1 / Math.max(1e-6, G.bounds.radius * 2e-5),
    R = G.rest,
    N = G.nrm;
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      k = `${Math.round(R[o] * q)},${Math.round(R[o + 1] * q)},${Math.round(R[o + 2] * q)}`;
    let L = seen.get(k);
    cl[i] = i;
    if (!L) {
      seen.set(k, [i]);
      continue;
    }
    const j = L.find((j) => N[o] * N[j * 3] + N[o + 1] * N[j * 3 + 1] + N[o + 2] * N[j * 3 + 2] > 0.766);
    if (j !== undefined) cl[i] = j;
    else L.push(i);
  }
  return cl;
}

/*                                                                  */
export function planSoft({ W, film, cfg, device }) {
  globalThis.__charSoft = [];
  if (!globalThis.__charSoftHook || !W.soft?.any || cfg.off || cfg.adopt === false || cfg.deformers === false)
    return null;
  const plan = new Map();
  for (const d of W.deformers) {
    const X = d.X;
    if (!X || X.host == null) continue;
    const I = W.instances.find((I) => I.soft?.includes(X));
    if (!I || !I.moving || I.still) continue;
    if (W.instances.filter((J) => J.soft?.includes(X)).length > 1) continue;
    let r = null;
    try {
      r = requestOf(d, I, cfg);
    } catch (e) {
      console.warn(`characters: ${d.id}: ${e.message}`);
    }
    if (!r) continue;
    if (r.auto && r.mode === 'live' && X.main.n < (cfg.liveMin ?? 2000)) continue;
    if (X.main.n > 65535 * 64) continue;
    plan.set(d.id, { X, I, r });
  }
  if (!plan.size) return null;
  return makeSoft({ W, film, cfg, device, plan });
}
function makeSoft({ W, film, cfg, device, plan }) {
  const BU = GPUBufferUsage,
    Q = device.queue,
    owned = [],
    recs = [],
    stats = (globalThis.__charSoft = []);
  stats.bakeMs = 0;
  stats.bytes = 0;
  const buffer = (label, size, usage, data) => {
    const b = device.createBuffer({
      label: 'chars ' + label,
      size: Math.max(256, Math.ceil(size / 16) * 16),
      usage: usage | BU.COPY_DST,
    });
    owned.push(b);
    if (data) Q.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  let gpu = null,
    todo = [],
    set = null;
  let hold = null;
  const limit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const budget = (cfg.bakeMB ?? 384) * 1048576;
  let want = 0;
  for (const { X, r } of plan.values())
    if (r.mode === 'bake')
      want +=
        X.main.n * 8 * fpsOf(r.bake, X.main.n) * film.shots.reduce((s, q) => s + (X.on.has(q.id) ? q.duration : 0), 0);
  const share = want > budget ? budget / want : 1;
  const trim = (f) => (f.local ?? 0) + (REG.trim?.[f.shot.id] || 0);
  function init() {
    if (gpu) return gpu;
    const mod = device.createShaderModule({ code: CODE, label: 'carried deformers' });
    const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
      rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } });
    const L = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: 4, buffer: {} }, ro(1), ro(2), ro(3), rw(4), rw(5), rw(6), rw(7)],
    });
    const pl = device.createPipelineLayout({ bindGroupLayouts: [L] });
    return (gpu = {
      L,
      pos: device.createComputePipeline({
        label: 'cs_pos',
        layout: pl,
        compute: { module: mod, entryPoint: 'cs_pos' },
      }),
      out: device.createComputePipeline({
        label: 'cs_out',
        layout: pl,
        compute: { module: mod, entryPoint: 'cs_out' },
      }),
      none: buffer('none', 256, BU.STORAGE),
    });
  }
  const shotsOf = (X) => film.shots.map((s, i) => i).filter((i) => X.on.has(film.shots[i].id));
  const frameAt = (si, t) => {
    const s = film.shots[si];
    return W.fAt(s.start + Math.min(Math.max(t, 0), s.duration - 1e-4), si);
  };
  const groupM = (R, st) => st.grp[R.I.index][R.gi];
  function probe(R) {
    const out = [];
    for (const si of shotsOf(R.X))
      for (const u of [0.37, 0.71, 0.05]) {
        const st = W.evaluate(frameAt(si, film.shots[si].duration * u));
        if (!st.vis[R.I.index]) continue;
        const s = W.soft.sample(R.X, st, R.G, 2);
        if (!s) continue;
        out.push({
          st,
          P: /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
            .from(s.P),
          N: s.N
            ? /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
                .from(s.N)
            : null,
          M: /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
            .from(s.M),
          rest: s.P === R.G.rest,
          temp: s.temp,
        });
        if (out.length >= 3) return out;
      }
    return out;
  }
  const slotOf = (R) => {
    let c;
    do c = R.ring[(R.next = (R.next + 1) % R.ring.length)];
    while (c === R.hold);
    return c;
  };
  function skinState(R, f, slot) {
    const sk = R.sk,
      t = trim(f),
      key = f.shotIndex + ':' + t;
    for (const c of R.ring) if (c.key === key) return c.ok ? c : null;
    const c = slotOf(R);
    c.key = key;
    c.ok = false;
    let r;
    try {
      r = R.r.pose(t, f);
    } catch (e) {
      if (!R.warned) {
        R.warned = true;
        console.error(`characters: ${R.X.d.id} gpu.pose failed: ${e?.stack || e}`);
      }
      return null;
    }
    if (r == null || r === false || r.visible === false) return null;
    const obj = isObj(r) && !(r instanceof Map);
    const M = obj ? r.skin || r.matrices || r.palette || r.bones || r.M || r : r;
    palette(sk, M, c.M);
    const v = obj ? r.shapes || r.morphs || r.sig : null;
    c.w.fill(0);
    c.any = false;
    for (let k = 0; k < sk.shapes.length; k++) {
      const s = sk.shapes[k];
      let w = v
        ? isObj(v)
          ? v[s.name]
          : s.src.sig != null && r.sig
            ? v[s.src.sig]
            : v[k]
        : typeof s.src.drive === 'function'
          ? s.src.drive(r, t)
          : s.src.weight;
      w = (+w || 0) * (R.r.gain ?? 1);
      c.w[k] = w;
      if (w > 1e-3) c.any = true;
    }
    c.place =
      obj && r.matrix?.length === 16
        ? /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
            .from(r.matrix)
        : null;
    const B = c.B;
    B[0] = B[1] = B[2] = Infinity;
    B[3] = B[4] = B[5] = -Infinity;
    for (const q of R.reach) {
      const b = q.b * 12,
        m = c.M,
        [x, y, z] = q.c,
        s = Math.hypot(m[b], m[b + 4], m[b + 8]) * q.r + R.pad;
      for (let k = 0; k < 3; k++) {
        const p = m[b + k * 4] * x + m[b + k * 4 + 1] * y + m[b + k * 4 + 2] * z + m[b + k * 4 + 3];
        if (p - s < B[k]) B[k] = p - s;
        if (p + s > B[k + 3]) B[k + 3] = p + s;
      }
    }
    c.ok = true;
    return c;
  }
  function setupSkin(R, model) {
    if (typeof R.r.pose !== 'function') throw new Error('gpu needs pose(t)');
    const sk = (R.sk = skinData(R.r, R.G, model)),
      G = R.G;
    sk.rows =
      R.r.layout === '3x4' || R.r.stride === 12 ? true : R.r.layout === '4x4' || R.r.stride === 16 ? false : undefined;
    R.ring = [0, 1, 2].map(() => ({
      key: '',
      ok: false,
      M: new Float32Array(sk.nb * 12),
      w: new Float32Array(sk.shapes.length),
      B: new Float64Array(6),
    }));
    R.next = 0;
    const acc = new Float64Array(sk.nb * 4);
    for (let i = 0; i < G.n; i++)
      for (let q = 0; q < 4; q++) {
        const w = sk.W[i * 4 + q];
        if (w < 0.2) continue;
        const b = sk.J[i * 4 + q] * 4;
        acc[b] += G.rest[i * 3];
        acc[b + 1] += G.rest[i * 3 + 1];
        acc[b + 2] += G.rest[i * 3 + 2];
        acc[b + 3]++;
      }
    const rad = new Float32Array(sk.nb);
    for (let i = 0; i < G.n; i++)
      for (let q = 0; q < 4; q++) {
        const w = sk.W[i * 4 + q];
        if (w < 0.2) continue;
        const j = sk.J[i * 4 + q],
          b = j * 4,
          c = acc[b + 3];
        const d = Math.hypot(
          G.rest[i * 3] - acc[b] / c,
          G.rest[i * 3 + 1] - acc[b + 1] / c,
          G.rest[i * 3 + 2] - acc[b + 2] / c,
        );
        if (d > rad[j]) rad[j] = d;
      }
    R.reach = [];
    for (let j = 0; j < sk.nb; j++) {
      const b = j * 4,
        c = acc[b + 3];
      if (c) R.reach.push({ b: j, c: [acc[b] / c, acc[b + 1] / c, acc[b + 2] / c], r: rad[j] });
    }
    R.pad = 0.01;
    for (const s of sk.shapes)
      for (let j = 0; j < s.e.length; j += 4) R.pad = Math.max(R.pad, Math.hypot(s.e[j + 1], s.e[j + 2], s.e[j + 3]));
    if (R.r.check !== false && (R.X.d.owner?.deform || R.X.drive || G.direct)) {
      let worst = 0,
        sum = 0,
        cnt = 0,
        given = false;
      for (const p of probe(R).slice(0, 2)) {
        given ||= !!p.N;
        if (p.rest) continue;
        const c = skinState(R, p.st.f);
        if (!c) continue;
        const step = Math.max(1, Math.floor(G.n / 150));
        for (let i = 0; i < G.n; i += step) {
          const o = skinCPU(sk, G, c, i),
            e = Math.hypot(o[0] - p.P[i * 3], o[1] - p.P[i * 3 + 1], o[2] - p.P[i * 3 + 2]);
          worst = Math.max(worst, e);
          sum += e;
          cnt++;
        }
      }
      R.given = given;
      R.err = cnt ? sum / cnt : 0;
      R.worst = worst;
      const tol = Math.max(0.02, G.bounds.radius * 0.03);
      if (cnt && R.err > tol) {
        const msg = `characters: ${R.X.d.id}: gpu skinning differs from the CPU deformer by ${(R.err * 1000).toFixed(0)} mm on average`;
        if (R.r.strict !== false)
          throw new Error(msg + ' (check vertex order and matrices; gpu.check = false skips this)');
        console.warn(msg);
      }
    }
    for (const c of R.ring) c.key = '';
  }
  function fpsOf(b, n = 1e9) {
    const v = typeof b === 'number' ? b : isObj(b) ? b.fps : null;
    return Math.min(120, Math.max(2, v || cfg.bakeFps || (n < 4000 ? 60 : 30)));
  }
  function thinOut(R, spans) {
    const G = R.G,
      n = G.n,
      o = { ...KEYS, ...(isObj(cfg.bakeAdapt) ? cfg.bakeAdapt : {}) },
      out = new Map();
    for (const sp of spans) {
      if (sp.k < 32) return null;
      const shot = film.shots[sp.si];
      const take = (j) => {
        const st = W.evaluate(frameAt(sp.si, j / sp.rate));
        if (!st.vis[R.I.index]) return { ok: false };
        const s = W.soft.sample(R.X, st, G, 2);
        if (!s) return { ok: false };
        const P = /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
          .from(s.P.length === n * 3 ? s.P : s.P.subarray(0, n * 3));
        return {
          ok: true,
          P,
          B: boxInto(P, n, new Float64Array(6)),
          M: /*load8*/ (__l8.Float64Array || /*/load8*/ Float64Array) /*load8*/ /*/load8*/
            .from(groupM(R, st)),
          given: !!s.N,
          temp: s.temp || 0,
        };
      };
      const tol = (j, s) => {
        const B = s.B,
          m = s.M,
          x = (B[0] + B[3]) / 2,
          y = (B[1] + B[4]) / 2,
          z = (B[2] + B[5]) / 2,
          sc = Math.hypot(m[0], m[1], m[2]) || 1;
        const p = [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ];
        return (
          tolerance(
            film.cameraAt(shot.start + Math.min(j / sp.rate, shot.duration - 1e-3)),
            p,
            (Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2) * sc,
            o,
          ) / sc
        );
      };
      let guide = null;
      if (o.guide > 0)
        try {
          guide = jointGuide(R.X.host, shot.id, sp.k, sp.rate, (j) => {
            const st = W.evaluate(frameAt(sp.si, j / sp.rate));
            return st.vis[R.I.index] ? groupM(R, st) : null;
          });
        } catch {}
      if (o.needGuide !== false && !guide) return null;
      let r;
      try {
        r = chooseKeys(sp.k, n, take, tol, o, guide);
      } catch (e) {
        console.warn(`characters: ${R.X.d.id} baked in full: ${e.message}`);
        return null;
      }
      if (!r || r.keys.some((j) => !r.S[j].ok)) return null;
      const j = r.keys[r.keys.length >> 1],
        again = take(j),
        was = r.S[j];
      if (!again.ok) return null;
      for (let i = 0; i < n * 3; i++) if (Math.abs(again.P[i] - was.P[i]) > 0.0005) return null;
      out.set(sp, r);
    }
    return out.size ? out : null;
  }
  function bakeAny(R) {
    const key = __L1.nth('def|' + [...R.X.on].join(',') + ':' + R.X.d.id + ':' + R.G.n);
    R.l1 = key;
    if (__L1.REC) {
      const t0 = performance.now();
      if (/glove/.test(R.X.host)) {
        R.g1 = globalThis.__l1g = { now: 0, from: 0, src: new Int32Array(4096).fill(-2) };
      }
      try {
        bake(R);
      } catch (e) {
        if (e.quiet) __L1.put(key, { quiet: 1 });
        throw e;
      } finally {
        globalThis.__l1g = null;
      }
      const ms = performance.now() - t0;
      const C = R.cache,
        spans = [...C.spans.values()];
      const all = (a) => a.every((v) => v === 1);
      let src = null;
      if (!all(C.have)) {
        src = new Int32Array(C.full);
        const g = C.have.indexOf(1);
        for (const sp of spans) {
          if (sp.empty) {
            src.fill(g, sp.f0, sp.f0 + sp.k);
            continue;
          }
          let last = -1;
          for (let j = 0; j < sp.k; j++)
            if (C.have[sp.f0 + j]) {
              last = sp.f0 + j;
              break;
            }
          for (let j = 0; j < sp.k; j++) {
            const f = sp.f0 + j;
            if (C.have[f]) last = f;
            src[f] = last;
          }
        }
      }
      let boxes = C.boxes;
      if (R.keys) boxes = R.kb0;
      let same = null,
        pre = null,
        reused = 0;
      if (R.g1 && !C.still) {
        const S1 = R.g1.src;
        same = new Int32Array(C.full);
        for (let f = 0; f < C.full; f++) {
          const g = src ? src[f] : f;
          let h = S1[g];
          if (h === -2) h = g;
          if (h !== g) reused++;
          if (h < 0 && !pre) pre = C.out.slice(f * C.np * 2, (f + 1) * C.np * 2);
          same[f] = h;
        }
        if (!reused) same = null;
      }
      let impure = 0;
      if (!R.keys && !C.still && !C.held) {
        const rp = new Int32Array(C.np).fill(-1);
        for (let i = 0; i < C.pt.length; i++) if (rp[C.pt[i]] < 0) rp[C.pt[i]] = i * 3;
        const inv = C.sc.map((v) => 32767 / v),
          R0 = R.G.rest;
        for (const sp of spans)
          for (let q9 = 0; q9 < 24; q9++) {
            const j = (q9 * 7919 + 13) % sp.k,
              f = sp.f0 + j;
            if (!C.have[f]) continue;
            const h = same ? same[f] : f;
            if (h < 0) continue;
            if (R.g1) globalThis.__l1g = { fresh: 1 };
            const st = W.evaluate(frameAt(sp.si, (h - sp.f0) / sp.rate));
            const s = W.soft.sample(R.X, st, R.G, 2);
            globalThis.__l1g = null;
            if (!s) {
              impure = 999;
              continue;
            }
            for (let c = 0; c < C.np; c++) {
              const i = rp[c],
                o = (f * C.np + c) * 2,
                w = [C.out[o] & 0xffff, C.out[o] >>> 16, C.out[o + 1] & 0xffff];
              for (let q = 0; q < 3; q++) {
                const v = Math.round((s.P[i + q] - R0[i + q] - C.mid[q]) * inv[q]) & 0xffff;
                const d = Math.abs(((v - w[q]) << 16) >> 16);
                if (d > impure) impure = d;
              }
            }
          }
      }
      __L1.put(key, {
        n: R.G.n,
        np: C.np,
        pt: C.np === R.G.n ? null : C.pt.slice(),
        mid: C.mid,
        sc: C.sc,
        spans: spans.map((s) => ({ ...s, id: film.shots[s.si].id, keys: R.keys?.[s.si] || null })),
        have: all(C.have) ? null : C.have,
        seen: all(C.seen) ? null : C.seen,
        src: same || src,
        pre,
        glove: !!R.g1,
        boxes,
        mats: C.mats,
        temps: C.temps,
        still: C.still,
        smooth: C.smooth,
        fps: C.fps,
        frames: C.frames,
        taken: C.taken,
        full: C.full,
        given: R.given,
        held: !!C.held,
        err: C.err,
      });
      (__L1.REC.defs ||= []).push({
        key,
        ms: Math.round(ms),
        n: R.G.n,
        np: C.np,
        frames: C.frames,
        taken: C.taken,
        fps: C.fps,
        impure,
        reused,
        pre: !!pre,
        held: !!C.held,
        mats: !!C.mats,
        host: R.X.host,
      });
      return;
    }
    const E = __L1.OPT.nolazy ? null : __L1.get(key);
    if (!E || E.held || E.eager) return bake(R);
    if (E.quiet) throw Object.assign(new Error('the deformer shows nothing to bake'), { quiet: true });
    const t0 = performance.now(),
      G = R.G,
      n = G.n,
      np = E.np,
      full = E.full;
    const spans = E.spans.map((s) => ({ ...s, si: film.shots.findIndex((q) => q.id === s.id) }));
    if (spans.some((s) => s.si < 0) || spans.length !== 1) return bake(R);
    let pt = E.pt;
    if (!pt) {
      pt = new Int32Array(n);
      for (let i = 0; i < n; i++) pt[i] = i;
    }
    let boxes = E.boxes;
    if (spans[0]?.keys) {
      boxes = new Float32Array(full * 6);
      let q0 = 0;
      const B2 = new Float64Array(6);
      for (const sp of spans) {
        const K = sp.keys;
        for (let i = 0; i < K.length; i++, q0 += 6) {
          const a = E.boxes.subarray(q0, q0 + 6),
            b = i + 1 < K.length ? E.boxes.subarray(q0 + 6, q0 + 12) : a;
          boxes.set(a, (sp.f0 + K[i]) * 6);
          if (i + 1 < K.length && K[i + 1] - K[i] > 1) {
            for (let q = 0; q < 3; q++) {
              B2[q] = Math.min(a[q], b[q]) - 0.005;
              B2[q + 3] = Math.max(a[q + 3], b[q + 3]) + 0.005;
            }
            for (let j = K[i] + 1; j < K[i + 1]; j++) boxes.set(B2, (sp.f0 + j) * 6);
          }
        }
      }
    }
    const X = R.X,
      fn = !X.drive && !G.loose && !G.more?.length && !G.direct ? globalThis.__l1dfn?.get(X.d.id) : null;
    const T = __BK.track(
      E,
      spans,
      G,
      fn,
      frameAt,
      (f) => {
        const s = W.soft.sample(X, W.evaluate(f), G, 2);
        return s ? s.P : null;
      },
      device,
    );
    R.given = E.given;
    R.nmode0 = E.nmode;
    R.cache = {
      temps: E.temps,
      held: null,
      out: T.out,
      np,
      pt,
      mid: E.mid,
      sc: E.sc,
      spans: new Map(spans.map((s) => [s.si, s])),
      have: E.have || new Uint8Array(full).fill(1),
      seen: E.seen || new Uint8Array(full).fill(1),
      boxes,
      mats: E.mats,
      still: E.still,
      smooth: E.smooth,
      fps: E.fps,
      frames: E.frames,
      err: E.err || 0,
      taken: E.taken,
      full,
      fill: T.fill,
      T,
      ring: T.out,
    };
    stats.bakeMs += performance.now() - t0;
    stats.bytes += T.bytes;
  }
  let leave = null;
  function bake(R) {
    const G = R.G,
      n = G.n,
      t0 = performance.now(),
      o = isObj(R.r.bake) ? R.r.bake : {};
    const sis = shotsOf(R.X).filter((si) => {
      const I = R.I;
      return !I.lodFor || (I.lods[I.lodFor[si]] || I.model) === R.model || I.assets?.[I.lodFor[si]]?.a === R.asset;
    });
    let fps = fpsOf(R.r.bake, n);
    const total = sis.reduce((s, si) => s + film.shots[si].duration, 0) || 1;
    if (share < 1) fps = Math.max(Math.min(fps, 10), Math.floor(fps * share));
    const cap = Math.min(limit * 0.9, 256 * 1048576);
    if (total * fps * n * 8 > cap) fps = Math.max(5, Math.floor(cap / (total * n * 8)));
    if (stats.bytes > budget * 1.25) throw new Error('the bake budget is used up');
    const spans = [];
    let frames = 0;
    for (const si of sis) {
      const dur = film.shots[si].duration,
        k = Math.max(2, Math.ceil(dur * fps - 1e-6) + 1);
      spans.push({ si, k, f0: frames, rate: (k - 1) / dur });
      frames += k;
    }
    const data = /*load8b*/ __l8b.work(frames * n * 3) || /*/load8b*/ new Float32Array(frames * n * 3),
      have = new Uint8Array(frames),
      seen = new Uint8Array(frames),
      boxes = new Float32Array(frames * 6),
      mats = G.direct ? new Float32Array(frames * 16) : null;
    let given = false,
      any = false;
    const temps = new Float32Array(frames);
    let temp = false;
    const item = R.X.d.chItem,
      held = item ? [] : null;
    const B = new Float64Array(6);
    const thin =
      R.r.auto &&
      cfg.bakeAdapt &&
      !item &&
      !G.direct &&
      n >= 1500 &&
      /astro\./.test(R.X.host) &&
      !/glove[LR]$/.test(R.X.host) &&
      fps >= 30
        ? thinOut(R, spans)
        : null;
    if (thin) {
      R.keys = Object.fromEntries(spans.map((sp) => [sp.si, thin.get(sp).keys]));
      R.kb0 = Float64Array.from(spans.flatMap((sp) => thin.get(sp).keys.flatMap((j) => [...thin.get(sp).S[j].B])));
    }
    if (thin)
      for (const sp of spans) {
        const r = thin.get(sp),
          B2 = new Float64Array(6);
        any = true;
        if (r.S[r.keys[0]].given) given = true;
        expand(r, n, data, sp.f0, (f, v) => {
          have[f] = seen[f] = 1;
          if (v) {
            temp = true;
            temps[f] = v;
          }
        });
        const K = r.keys;
        for (let i = 0; i < K.length; i++) {
          const a = r.S[K[i]].B,
            b = i + 1 < K.length ? r.S[K[i + 1]].B : a;
          boxes.set(a, (sp.f0 + K[i]) * 6);
          if (i + 1 < K.length && K[i + 1] - K[i] > 1) {
            for (let q = 0; q < 3; q++) {
              B2[q] = Math.min(a[q], b[q]) - 0.005;
              B2[q + 3] = Math.max(a[q + 3], b[q + 3]) + 0.005;
            }
            for (let j = K[i] + 1; j < K[i + 1]; j++) boxes.set(B2, (sp.f0 + j) * 6);
          }
        }
        r.S = null;
      }
    for (const sp of spans) {
      for (let j = 0; j < (thin ? 0 : sp.k); j++) {
        const f = sp.f0 + j,
          st = W.evaluate(frameAt(sp.si, j / sp.rate));
        if (item) {
          try {
            const F = item.chFrame?.(trim(st.f));
            if (F) {
              const m = item.at(F),
                b = m ? item.get(F) : null;
              held[f] = { ok: !!(b && b.ok), x: b?.x || null };
            }
          } catch {}
        }
        if (!st.vis[R.I.index]) continue;
        seen[f] = 1;
        if (R.g1) {
          R.g1.now = f;
          R.g1.from = f;
        }
        const s = W.soft.sample(R.X, st, G, 2);
        if (!s) continue;
        if (R.g1) {
          R.g1.src[f] = R.g1.from === undefined ? -1 : R.g1.from;
        }
        have[f] = 1;
        any = true;
        if (s.N) given = true;
        if (s.temp) {
          temp = true;
          temps[f] = s.temp;
        }
        data.set(s.P.length === n * 3 ? s.P : s.P.subarray(0, n * 3), f * n * 3);
        boxes.set(boxInto(s.P, n, B), f * 6);
        if (mats) mats.set(s.M, f * 16);
      }
      let last = -1;
      for (let j = 0; j < sp.k; j++)
        if (have[sp.f0 + j]) {
          last = sp.f0 + j;
          break;
        }
      sp.empty = last < 0;
      if (sp.empty) continue;
      for (let j = 0; j < sp.k; j++) {
        const f = sp.f0 + j;
        if (have[f]) {
          last = f;
          continue;
        }
        data.copyWithin(f * n * 3, last * n * 3, (last + 1) * n * 3);
        temps[f] = temps[last];
        boxes.copyWithin(f * 6, last * 6, last * 6 + 6);
        if (mats) mats.copyWithin(f * 16, last * 16, last * 16 + 16);
      }
    }
    if (!any) throw Object.assign(new Error('the deformer shows nothing to bake'), { quiet: true });
    for (const sp of spans)
      if (sp.empty) {
        const g = have.indexOf(1);
        for (let j = 0; j < sp.k; j++) {
          const f = sp.f0 + j;
          data.copyWithin(f * n * 3, g * n * 3, (g + 1) * n * 3);
          boxes.copyWithin(f * 6, g * 6, g * 6 + 6);
          if (mats) mats.copyWithin(f * 16, g * 16, g * 16 + 16);
        }
      }
    const pt = new Int32Array(n),
      reps = [],
      heads = new Map(),
      R0 = G.rest,
      probes = [0.13, 0.5, 0.87].map((u) => Math.floor(u * (frames - 1)));
    /*load8b*/ if (!__l8b.weld(R0, n, data, probes, pt, reps))
      /*/load8b*/ for (let i = 0; i < n; i++) {
        const k = `${R0[i * 3]},${R0[i * 3 + 1]},${R0[i * 3 + 2]}`;
        let L = heads.get(k),
          hit = -1;
        if (L)
          for (const c of L) {
            const j = reps[c];
            if (
              probes.every((f) => {
                const a = (f * n + i) * 3,
                  b = (f * n + j) * 3;
                return data[a] === data[b] && data[a + 1] === data[b + 1] && data[a + 2] === data[b + 2];
              })
            ) {
              hit = c;
              break;
            }
          }
        else heads.set(k, (L = []));
        if (hit < 0) {
          hit = reps.length;
          reps.push(i);
          L.push(hit);
        }
        pt[i] = hit;
      }
    const np = reps.length,
      lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    const rp = /*load8*/ (__l8.Int32Array || /*/load8*/ Int32Array) /*load8*/ /*/load8*/
      .from(reps, (i) => i * 3);
    /*load8b*/ if (!__l8b.range(data, R0, rp, n, frames, lo, hi)) /*/load8b*/ {
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity;
      for (let f = 0; f < frames; f++) {
        const o3 = f * n * 3;
        for (let c = 0; c < np; c++) {
          const i = rp[c],
            a = o3 + i,
            x = data[a] - R0[i],
            y = data[a + 1] - R0[i + 1],
            z = data[a + 2] - R0[i + 2];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (z < z0) z0 = z;
          if (z > z1) z1 = z;
        }
      }
      lo[0] = x0;
      lo[1] = y0;
      lo[2] = z0;
      hi[0] = x1;
      hi[1] = y1;
      hi[2] = z1;
    }
    const mid = lo.map((v, k) => (v + hi[k]) / 2),
      sc = lo.map((v, k) => Math.max(1e-6, (hi[k] - v) / 2));
    const still = sc.every((v) => v < 1e-5);
    const nf = still ? 1 : frames,
      out = new Uint32Array(nf * np * 2),
      inv = sc.map((v) => 32767 / v);
    {
      const [mx, my, mz] = mid,
        [ix, iy, iz] = inv;
      let o2 = 0;
      for (let f = 0; f < nf; f++) {
        const o3 = f * n * 3;
        for (let c = 0; c < np; c++, o2 += 2) {
          const i = rp[c],
            a = o3 + i;
          const x = Math.round((data[a] - R0[i] - mx) * ix) & 0xffff,
            y = Math.round((data[a + 1] - R0[i + 1] - my) * iy) & 0xffff,
            z = Math.round((data[a + 2] - R0[i + 2] - mz) * iz) & 0xffff;
          out[o2] = (x | (y << 16)) >>> 0;
          out[o2 + 1] = z;
        }
      }
    }
    const smooth = (o.smooth ?? cfg.bakeSmooth ?? true) && fps < 60;
    let err = 0;
    if (!still && (o.check ?? cfg.bakeCheck)) {
      const sp = spans.find((s) => !s.empty);
      for (const u of [0.21, 0.43, 0.67, 0.89]) {
        const j = Math.min(sp.k - 2, Math.floor(u * sp.k)),
          st = W.evaluate(frameAt(sp.si, (j + 0.5) / sp.rate));
        const s = st.vis[R.I.index] && W.soft.sample(R.X, st, G, 2);
        if (!s) continue;
        const F = (q) => (sp.f0 + Math.min(sp.k - 1, Math.max(0, q))) * n * 3,
          a = F(j - 1),
          b = F(j),
          c = F(j + 1),
          d = F(j + 2);
        for (let i = 0; i < n * 3; i += 21) {
          let e = 0;
          for (let k = 0; k < 3; k++) {
            const B1 = data[b + i + k],
              C1 = data[c + i + k];
            let v = (B1 + C1) / 2;
            if (smooth) {
              const m1 = a === b ? C1 - B1 : (C1 - data[a + i + k]) / 2,
                m2 = d === c ? C1 - B1 : (data[d + i + k] - B1) / 2;
              v += (m1 - m2) / 8;
            }
            e += (v - s.P[i + k]) ** 2;
          }
          err = Math.max(err, Math.sqrt(e));
        }
      }
    }
    R.given = given;
    R.cache = {
      temps: temp ? temps : null,
      held,
      out,
      np,
      pt,
      mid,
      sc,
      spans: new Map(spans.map((s) => [s.si, s])),
      have,
      seen,
      boxes,
      mats,
      still,
      smooth,
      fps,
      frames: nf,
      err,
      taken: thin ? [...thin.values()].reduce((s, q) => s + q.n, 0) : 0,
      full: frames,
    };
    stats.bakeMs += performance.now() - t0;
    stats.bytes += out.byteLength;
  }
  function cacheAt(C, f, o) {
    const sp = C.spans.get(f.shotIndex);
    if (!sp) return null;
    const x = Math.min(sp.k - 1, Math.max(0, (f.local || 0) * sp.rate)),
      j = Math.min(sp.k - 2, Math.floor(x)),
      t = x - j,
      b = sp.f0;
    o.near = b + (t < 0.5 ? j : j + 1);
    o.t = o.rt = t;
    o.ra = b + j;
    o.rb = b + j + 1;
    if (C.still) {
      o.a = o.b = o.c = o.d = 0;
      o.t = 0;
      return o;
    }
    o.a = b + Math.max(0, j - 1);
    o.b = b + j;
    o.c = b + j + 1;
    o.d = b + Math.min(sp.k - 1, j + 2);
    return o;
  }
  function cacheM(C, k, out) {
    const M = C.mats,
      a = k.ra * 16,
      b = k.rb * 16,
      t = k.rt;
    for (let i = 0; i < 16; i++) out[i] = M[a + i] + (M[b + i] - M[a + i]) * t;
    return out;
  }
  function liveState(R, st, slot) {
    const key = st.f.shotIndex + ':' + st.f.t + ':' + st.f.local;
    if (!R.impure)
      for (const c of R.ring)
        if (c.key === key) {
          if (slot === 1 && c.ok && !c.rest && ++R.reused % 120 === 3) {
            const s = W.soft.sample(R.X, st, R.G, 1);
            if (!s || differs(s.P, c.P)) {
              R.impure = true;
              c.key = '';
              break;
            }
          }
          return c.ok ? c : null;
        }
    const c = slotOf(R);
    c.key = key;
    c.ok = false;
    c.up = -1;
    c.upN = false;
    const s = W.soft.sample(R.X, st, R.G, slot);
    if (!s) return null;
    c.P.set(s.P.length === c.P.length ? s.P : s.P.subarray(0, c.P.length));
    c.M.set(s.M);
    c.hasN = !!(s.N && s.N.length >= c.P.length);
    if (c.hasN && slot === 0) {
      (c.N ||= new Float32Array(c.P.length)).set(s.N.length === c.P.length ? s.N : s.N.subarray(0, c.P.length));
      c.gotN = true;
    } else c.gotN = false;
    c.rest = s.P === R.G.rest;
    c.temp = s.temp || 0;
    boxInto(c.P, R.G.n, c.B);
    c.ok = true;
    return c;
  }
  function build(R) {
    const G = R.G,
      n = G.n,
      h = R.h,
      sk = R.sk,
      cl = clusters(G, sk?.root, !R.given);
    const I = G.idx;
    const cid = new Int32Array(n),
      first = new Map();
    let nc = 0;
    for (let i = 0; i < n; i++) {
      let c = first.get(cl[i]);
      if (c === undefined) first.set(cl[i], (c = nc++));
      cid[i] = c;
    }
    const start = new Uint32Array(nc + 1);
    for (let t = 0; t < I.length; t++) start[cid[I[t]] + 1]++;
    for (let c = 0; c < nc; c++) start[c + 1] += start[c];
    const aBase = n * GV,
      fill = start.slice(0, nc),
      adj = new Uint32Array(I.length * 2),
      base = new Float32Array(nc * 3),
      P = G.rest;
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
      for (let k = 0; k < 3; k++) {
        const q = cid[I[t + k]],
          o = fill[q]++ * 2;
        adj[o] = I[t + ((k + 1) % 3)];
        adj[o + 1] = I[t + ((k + 2) % 3)];
        base[q * 3] += x;
        base[q * 3 + 1] += y;
        base[q * 3 + 2] += z;
      }
    }
    const sBase = aBase + adj.length;
    let ne = 0;
    const sc = new Uint32Array(n + 1);
    if (sk)
      for (const s of sk.shapes)
        for (let j = 0; j < s.e.length; j += 4) {
          sc[s.e[j] + 1]++;
          ne++;
        }
    for (let i = 0; i < n; i++) sc[i + 1] += sc[i];
    const mBase = sBase + ne * 4,
      buf = new ArrayBuffer((mBase + h.nV) * 4),
      U = new Uint32Array(buf),
      F = new Float32Array(buf);
    U.set(adj, aBase);
    const touched = new Uint8Array(nc);
    if (sk) {
      const sf = sc.slice(0, n);
      sk.shapes.forEach((s, k) => {
        for (let j = 0; j < s.e.length; j += 4) {
          const i = s.e[j],
            o = sBase + sf[i]++ * 4;
          U[o] = k;
          F[o + 1] = s.e[j + 1];
          F[o + 2] = s.e[j + 2];
          F[o + 3] = s.e[j + 3];
          touched[cid[i]] = 1;
        }
      });
    }
    for (let i = 0; i < n; i++) {
      const o = i * GV,
        c = cid[i];
      F[o] = P[i * 3];
      F[o + 1] = P[i * 3 + 1];
      F[o + 2] = P[i * 3 + 2];
      U[o + 3] = oct(G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]);
      U[o + 4] = oct(base[c * 3], base[c * 3 + 1], base[c * 3 + 2]);
      U[o + 5] = aBase + start[c] * 2;
      U[o + 6] = start[c + 1] - start[c];
      U[o + 7] = R.cache ? R.cache.pt[i] : i;
      if (sk) {
        for (let q = 0; q < 4; q++) {
          const b = o + 8 + (q >> 1),
            sh = (q & 1) * 16;
          U[b] |= sk.J[i * 4 + q] << sh;
          U[b + 2] |= Math.round(sk.W[i * 4 + q] * 65535) << sh;
        }
        U[o + 12] = sBase + sc[i] * 4;
        U[o + 13] = sc[i + 1] - sc[i];
        U[o + 14] = touched[c];
      }
    }
    const at = h.soft.at;
    for (let i = 0; i < h.nV; i++) U[mBase + i] = at ? at[i] : i;
    globalThis.__mf?.(adj, cid, start, fill, base, sc, touched);
    R.mBase = mBase;
    return U;
  }
  function chooseNormals(R, samples) {
    const want = MODES[R.r.normalMode ?? R.r.normals];
    if (want !== undefined) return want;
    if (!R.given) return 1;
    const G = R.G,
      s = samples?.find((p) => p.N);
    if (!s) return 2;
    const cl = clusters(G, R.sk?.root),
      I = G.idx,
      P = s.P;
    const A1 = new Float32Array(G.n * 3),
      A0 = new Float32Array(G.n * 3),
      rep = new Map();
    const rp = /*load8*/ (__l8.Int32Array || /*/load8*/ Int32Array) /*load8*/ /*/load8*/
      .from({ length: G.n }, (_, i) => {
        const k = cl[i];
        if (!rep.has(k)) rep.set(k, i);
        return rep.get(k) * 3;
      });
    const sum = (Q, O) => {
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3,
          ux = Q[b] - Q[a],
          uy = Q[b + 1] - Q[a + 1],
          uz = Q[b + 2] - Q[a + 2],
          vx = Q[c] - Q[a],
          vy = Q[c + 1] - Q[a + 1],
          vz = Q[c + 2] - Q[a + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        for (let k = 0; k < 3; k++) {
          const o = rp[I[t + k]];
          O[o] += x;
          O[o + 1] += y;
          O[o + 2] += z;
        }
      }
    };
    sum(P, A1);
    sum(G.rest, A0);
    let e1 = 0,
      e2 = 0;
    const step = Math.max(1, Math.floor(G.n / 600)),
      g3 = (Q, o) => [Q[o], Q[o + 1], Q[o + 2]];
    for (let i = 0; i < G.n; i += step) {
      const o = rp[i];
      if (!A1[o] && !A1[o + 1] && !A1[o + 2]) continue;
      const b = A.norm(g3(A1, o)),
        a = A.norm(g3(A0, o)),
        n0 = g3(G.nrm, i * 3),
        want2 = A.norm(g3(s.N, i * 3)),
        d = A.dot(a, b);
      let m = n0;
      if (d < -0.95) m = b;
      else if (d <= 0.999999) {
        const k = A.cross(a, b);
        m = A.add(A.add(A.mul(n0, d), A.cross(k, n0)), A.mul(k, A.dot(k, n0) / (1 + d)));
      }
      e1 += 1 - A.dot(m, want2);
      e2 += 1 - A.dot(b, want2);
    }
    return e2 <= e1 * 1.05 + 1e-4 ? 2 : 1;
  }
  function release(R) {
    const d = R.X.d;
    if (R.mode === 'live') return;
    try {
      d.carried?.({ mode: R.mode });
    } catch (e) {
      console.warn('characters: ' + e.message);
    }
    const it = d.chItem;
    if (!it || !it.at || !it.get) return;
    const C = R.cache,
      sp = [...C.spans.values()][0];
    if (!sp || !C.held?.some(Boolean)) return;
    const anyX = C.held.some((q) => q?.x);
    it.place = (F) => {
      const m = it.at(F);
      if (!m) return null;
      const x = Math.min(sp.k - 1, Math.max(0, (F.t - (REG.trim?.[film.shots[sp.si].id] || 0)) * sp.rate)),
        j = Math.min(sp.k - 2, Math.floor(x)),
        t = x - j;
      const a = C.held[sp.f0 + j],
        b = C.held[sp.f0 + j + 1],
        q = t < 0.5 ? a : b;
      if (!q) return m;
      if (!q.ok) return null;
      if (!anyX || !q.x) return m;
      const e =
        a?.x && b?.x
          ? /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
              .from(a.x, (v, i) => v + (b.x[i] - v) * t)
          : q.x;
      return A.m4mul(m, e);
    };
  }
  function place(R, m, B) {
    const cx = (B[0] + B[3]) / 2,
      cy = (B[1] + B[4]) / 2,
      cz = (B[2] + B[5]) / 2,
      sc = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    const s = R.h.sphere;
    s[0] = m[0] * cx + m[4] * cy + m[8] * cz + m[12];
    s[1] = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
    s[2] = m[2] * cx + m[6] * cy + m[10] * cz + m[14];
    s[3] = (Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2) * sc + 0.01;
  }
  function show(R, p, I, e, draw, st, pst) {
    const h = R.h,
      X = R.X;
    if (I !== R.I) return false;
    if (X.live && X.live !== h) X.live.visible = false;
    const none = !!R.G.direct;
    const pv = pst !== st && pst.vis[I.index] ? pst : st;
    let M, MP, B;
    if (R.mode === 'skin') {
      const a = skinState(R, st.f);
      if (!a) return none;
      R.hold = a;
      const b = pv === st ? a : skinState(R, pv.f) || a;
      R.hold = null;
      M = a.place || groupM(R, st);
      MP = b === a ? M : b.place || groupM(R, pv);
      B = a.B;
      R.a = a;
      R.b = b;
    } else if (R.mode === 'bake') {
      const C = R.cache,
        a = cacheAt(C, st.f, R.ka);
      if (!a) return false;
      if (C.seen[a.near] && !C.have[a.near]) return none;
      let b = pv === st ? a : cacheAt(C, pv.f, R.kb) || a;
      if (C.seen[b.near] && !C.have[b.near]) b = a;
      M = C.mats ? cacheM(C, a, R.ma) : groupM(R, st);
      MP = b === a ? M : C.mats ? cacheM(C, b, R.mb) : groupM(R, pv);
      B = R.B;
      for (let k = 0; k < 3; k++) {
        B[k] = Math.min(C.boxes[a.ra * 6 + k], C.boxes[a.rb * 6 + k]) - 0.01;
        B[k + 3] = Math.max(C.boxes[a.ra * 6 + k + 3], C.boxes[a.rb * 6 + k + 3]) + 0.01;
      }
      R.a = a;
      R.b = b;
      if (C.temps) h.soft.temp = C.temps[a.ra] + (C.temps[a.rb] - C.temps[a.ra]) * a.rt;
    } else {
      let a = liveState(R, st, 0);
      if (!a) return none;
      if (a.hasN && !a.gotN) {
        a.key = '';
        a = liveState(R, st, 0);
        if (!a) return none;
      }
      R.hold = a;
      const b = pv === st ? a : liveState(R, pv, 1) || a;
      R.hold = null;
      M = a.M;
      MP = b.M;
      B = a.B;
      R.a = a;
      R.b = b;
      h.soft.temp = a.temp;
    }
    const key = R.impure ? Math.random() : st.f.shotIndex + ':' + st.f.t + ':' + pv.f.t;
    R.M.set(M);
    R.MP.set(MP);
    h.soft.M = R.M;
    h.soft.look = draw;
    h.visible = true;
    X.live = h;
    h.castShadow = R.shadow === 'engine' && (X.d.castShadow ?? true) && draw.castShadow !== false;
    place(R, M, B);
    if (R.shadow === 'fine') {
      R.box = { min: [B[0], B[1], B[2]], max: [B[3], B[4], B[5]] };
      set?.caster?.(R);
    }
    if (key !== R.key) {
      R.key = key;
      if (!R.queued) {
        R.queued = true;
        todo.push(R);
      }
    }
    return true;
  }
  function upload(R) {
    const U = R.U,
      F = R.F,
      n = R.G.n,
      h = R.h,
      a = R.a,
      b = R.b;
    U.fill(0);
    U[0] = n;
    U[1] = h.nV;
    U[2] = h.v0;
    U[3] = h.v0 - R.defBase;
    U[6] = R.mBase;
    let fl = R.flip ? 16 : 0,
      mode = R.nmode;
    if (R.mode === 'live') {
      const put = (c) => {
        if (c.up >= 0 && R.slots[c.up] === c) return c.up;
        const s = R.slots[0] === a || R.slots[0] === b ? 1 : 0;
        R.slots[s] = c;
        c.up = s;
        Q.writeBuffer(R.db, s * n * 12, c.P);
        return s;
      };
      U[8] = put(a) * n * 3;
      U[9] = put(b) * n * 3;
      U[10] = n * 6;
      if (a.hasN && R.r.normalMode === undefined) {
        if (!a.upN || R.nUp !== a) {
          Q.writeBuffer(R.db, n * 24, a.N);
          a.upN = true;
          R.nUp = a;
        }
        fl |= 1;
        mode = 0;
      } else if (a.rest && b.rest && !R.G.direct) fl |= 2;
      else if (a.rest) mode = 0;
    } else if (R.mode === 'bake') {
      const C = R.cache;
      U[4] = 1;
      U[8] = a.b;
      U[9] = a.c;
      U[10] = b.b;
      U[11] = b.c;
      U[12] = C.np;
      U[13] = a.a;
      U[14] = a.d;
      U[15] = b.a;
      U[16] = b.d;
      if (C.fill) {
        if (!C.smooth) {
          U[13] = a.b;
          U[14] = a.c;
          U[15] = b.b;
          U[16] = b.c;
        }
        C.T.bind(U);
      }
      F[20] = a.t;
      F[21] = b.t;
      F.set(C.sc, 24);
      F.set(C.mid, 28);
      if (C.smooth) fl |= 4;
    } else {
      const sk = R.sk,
        nb = sk.nb * 12,
        ns = sk.shapes.length;
      U[4] = 2;
      U[8] = sk.nb;
      U[9] = nb * 2;
      U[10] = ns;
      R.D.set(a.M, 0);
      R.D.set(b.M, nb);
      R.D.set(a.w, nb * 2);
      R.D.set(b.w, nb * 2 + ns);
      if (a.any) fl |= 8;
      Q.writeBuffer(R.db, 0, R.D);
    }
    U[5] = mode;
    U[7] = fl;
    const T = sameM(R.M, R.MP) ? ID : A.m4mul(A.m4inv(R.M), R.MP);
    for (let r = 0; r < 3; r++) {
      F[32 + r * 4] = T[r];
      F[33 + r * 4] = T[4 + r];
      F[34 + r * 4] = T[8 + r];
      F[35 + r * 4] = T[12 + r];
    }
    Q.writeBuffer(R.ub, 0, R.pb);
  }
  const shadowOf = (r, X) =>
    r.shadow ??
    (cfg.deformerShadow === undefined
      ? 'engine'
      : (typeof cfg.deformerShadow === 'string' && !['fine', 'engine'].includes(cfg.deformerShadow)) ||
          isObj(cfg.deformerShadow)
        ? matches(cfg.deformerShadow, String(X.d.id))
          ? 'fine'
          : 'engine'
        : cfg.deformerShadow);
  const api = {
    recs,
    fine(sid) {
      let n = 0;
      for (const p of plan.values()) {
        const s = shadowOf(p.r, p.X);
        if (p.X.on.has(sid) && (s === 'fine' || s === true)) n++;
      }
      return n;
    },
    bind(s) {
      set = s;
    },
    /*                                                                                    */
    handle(d, make) {
      const p = plan.get(d.id),
        { G, asset } = d.softGeom;
      if (!p || !asset || !G?.n) return null;
      const { X, I, r } = p;
      let model = null;
      for (const [m, g] of X.geos) if (g === G) model = m;
      for (const e of Object.values(I.assets || {})) if (e.a === asset) model = e.m;
      const R = {
        X,
        I,
        G,
        r,
        asset,
        model: model || I.model,
        mode: r.mode,
        gi: Math.max(0, I.groups.indexOf(G.group)),
        M: new Float32Array(16),
        MP: new Float32Array(16),
        B: new Float64Array(6),
        key: '',
      };
      try {
        if (R.mode === 'skin') {
          try {
            setupSkin(R, R.model);
          } catch (e) {
            console.warn(`characters: ${d.id} keeps its CPU deformer: ${e.message}`);
            R.mode = 'live';
            R.sk = null;
            R.given = false;
            R.r = { mode: 'live', shadow: r.shadow };
          }
        }
        if (R.mode === 'bake') {
          try {
            bakeAny(R);
          } catch (e) {
            if (!(r.auto && e.quiet)) console.warn(`characters: ${d.id} not baked: ${e.message}`);
            R.mode = 'live';
            R.cache = null;
            R.given = false;
          }
        }
        const h = (R.h = make());
        if (!h.nV || !h.indexCount) return null;
        if (R.mode === 'live') {
          R.ring = [0, 1, 2].map(() => ({
            key: '',
            ok: false,
            up: -1,
            P: new Float32Array(G.n * 3),
            M: new Float32Array(16),
            B: new Float64Array(6),
          }));
          R.next = 0;
          R.reused = 0;
          R.slots = [null, null];
          R.nmode = MODES[R.r.normalMode] ?? 1;
          R.D = null;
        } else if (R.mode === 'bake') {
          R.ka = {};
          R.kb = {};
          R.ma = new Float32Array(16);
          R.mb = new Float32Array(16);
          R.nmode =
            R.nmode0 ?? chooseNormals(R, R.given && MODES[R.r.normalMode] === undefined ? probe(R).slice(0, 1) : null);
          if (__L1.REC) __L1.REC.store[R.l1].nmode = R.nmode;
        } else {
          R.nmode = chooseNormals(R, R.given && MODES[R.r.normalMode] === undefined ? probe(R).slice(0, 1) : null);
          R.D = new Float32Array(R.sk.nb * 24 + R.sk.shapes.length * 2 + 4);
        }
        R.flip = !!G.direct || flips() || R.mode !== 'live';
        const sh = shadowOf(R.r, X);
        R.shadow = X.d.castShadow === false || sh === false ? false : sh === true || sh === 'fine' ? 'fine' : 'engine';
        R.S = build(R);
        if (R.shadow === 'fine' && !(set && set.canFine(X))) R.shadow = 'engine';
        const parts = h.soft.parts;
        Object.assign(h, {
          charParts: [],
          pos: h.soft.rest,
          prev: null,
          sphere: [0, 0, 0, 0],
          castShadow: R.shadow === 'engine' && (X.d.castShadow ?? true),
          ch: R,
        });
        h.soft = { G, rest: h.soft.rest, M: ID, look: null, temp: 0 };
        R.C = { owner: parts };
        R.exact = true;
        R.who = 0;
        R.show = (...a) => show(R, ...a);
        release(R);
        recs.push(R);
        stats.push({
          id: d.id,
          mode: R.mode,
          vertices: G.n,
          triangles: h.indexCount / 3,
          normals: ['given', 'engine', 'geometric', 'shaped'][R.nmode],
          shadow: R.shadow,
          ...(R.cache
            ? {
                fps: R.cache.fps,
                frames: R.cache.frames,
                MB: +(R.cache.out.byteLength / 1048576).toFixed(1),
                ...(R.cache.err ? { errMm: +(R.cache.err * 1000).toFixed(2) } : {}),
                ...(R.cache.taken ? { taken: R.cache.taken, full: R.cache.full } : {}),
              }
            : {}),
          ...(R.sk ? { bones: R.sk.nb, shapes: R.sk.shapes.length, errMm: +((R.err || 0) * 1000).toFixed(2) } : {}),
        });
        return h;
      } catch (e) {
        console.warn(`characters: ${d.id} stays on the engine's path: ${e?.message || e}`);
        return null;
      }
    },
    commit(sc) {
      /*load8b*/ __l8b.done();
      /*/load8b*/ if (!recs.length) return;
      const g = init();
      hold =
        globalThis.__loadGuard?.hold?.(
          device,
          recs.reduce((s, R) => s + (R.sb ? 0 : (R.cache?.fill ? 0 : R.cache?.out.byteLength) || 0), 0),
        ) || hold;
      for (const R of recs) {
        const n = R.G.n;
        R.defBase = sc.defBase;
        R.key = '';
        R.queued = false;
        if (!R.sb) {
          R.sb = buffer('deformer', R.S.byteLength, BU.STORAGE, R.S);
          globalThis.__mf?.(R.S);
          R.S = null;
          R.wb = buffer('deformer work', n * 48, BU.STORAGE);
          R.ub = buffer('deformer params', 176, BU.UNIFORM);
          R.pb = new ArrayBuffer(176);
          R.U = new Uint32Array(R.pb);
          R.F = new Float32Array(R.pb);
          R.db =
            R.mode === 'live'
              ? buffer('deformer live', n * 36, BU.STORAGE)
              : R.mode === 'skin'
                ? buffer('deformer pose', R.D.byteLength, BU.STORAGE)
                : g.none;
          R.kb2 = R.cache?.T
            ? R.cache.T.attach(buffer('deformer ring', R.cache.T.bytes, BU.STORAGE))
            : R.cache && hold
              ? hold.put(buffer('deformer cache', R.cache.out.byteLength, BU.STORAGE), R.cache.out)
              : R.cache
                ? buffer('deformer cache', R.cache.out.byteLength, BU.STORAGE, R.cache.out)
                : g.none;
          if (R.cache) R.cache.out = null;
        }
        if (R.slots) {
          R.slots = [null, null];
          R.nUp = null;
        }
        R.bg = device.createBindGroup({
          layout: g.L,
          entries: [R.ub, R.sb, R.db, R.kb2, R.wb, sc.bs[0], sc.bs[1], sc.prev].map((b, binding) => ({
            binding,
            resource: { buffer: b },
          })),
        });
      }
      todo = [];
      leave?.();
      leave = __BK.join({
        film,
        list: recs.filter((R) => R.cache?.T).map((R) => ({ T: R.cache.T, on: () => R.h.visible })),
      });
    },
    get pending() {
      return todo.length > 0;
    },
    flush(enc) {
      if (!todo.length || !gpu) return;
      const L = todo.filter((R) => R.h.visible);
      for (const R of todo) {
        R.queued = false;
        if (!R.h.visible) R.key = '';
      }
      todo = [];
      if (!L.length) return;
      if (hold) {
        hold.now();
        hold = null;
      }
      for (const R of L) upload(R);
      const p = enc.beginComputePass({ label: 'deformers' });
      p.setPipeline(gpu.pos);
      for (const R of L) {
        p.setBindGroup(0, R.bg);
        p.dispatchWorkgroups(Math.ceil(R.G.n / 64));
      }
      p.setPipeline(gpu.out);
      for (const R of L) {
        p.setBindGroup(0, R.bg);
        p.dispatchWorkgroups(Math.ceil(R.h.nV / 64));
      }
      p.end();
    },
    dispose() {
      leave?.();
      leave = null;
      owned.forEach((b) => b.destroy());
      owned.length = 0;
    },
  };
  return api;
}
