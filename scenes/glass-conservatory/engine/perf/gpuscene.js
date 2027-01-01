import { buffer, shader, tex } from '../gpu.js';
import { makeCull } from '../cull.js';
import { packOn } from './compact.js';
import { packIndices, chunksOver } from './indexpack.js';
import * as SHADOW from '../shadows/index.js';
import { COMMON_WGSL } from '../shaders/common.js';
import { SURFACE_WGSL } from '../shaders/surface.js';
import { DEFAULT_VERTEX } from '../shaders/materials.js';
import { BREATH_ON } from '../../world/draft/config.js';
import { LEVEL_ERR, NL, BOX, F_SOLID } from './clusters.js';
import { prepFor, valid } from './prepare.js';
import { VLAYOUT } from './vertex.js';
import { PERF } from './config.js';
import { cutoutTest, CUT_DIAG } from './cutout.js';
import { attachDeferred } from '../up/defer/defer.js';

const CW = 32;
const CULL = /* wgsl */ `
struct U { pl: array<vec4f, 6>, cam: vec4f, a: vec4f, b: vec4f, err: vec4f, n: vec4u, trail: array<vec4f, 16> };
//
//
struct C { c: vec4f, e: vec4f, g0: vec3f, b0: u32, g1: vec3f, tpp: u32, r: array<u32, 16> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> cl: array<C>;
@group(0) @binding(2) var<storage, read_write> seen: array<u32>;
@group(0) @binding(3) var<storage, read_write> cnt: array<u32>;
@group(0) @binding(4) var<storage, read> src: array<u32>;
@group(0) @binding(5) var<storage, read_write> dst: array<u32>;
@group(0) @binding(6) var<storage, read_write> list: array<vec4u>;
fn hsh(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
const UNKNOWN = 0x7fffffffu;

//
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 262144u; if (i >= u.n.x) { return; }
  let c = cl[i].c.xyz; let rad = cl[i].c.w; let e = cl[i].e.xyz;
  list[i] = vec4u(0u);
  var edge = false;
  for (var k = 0; k < 5; k++) { let p = u.pl[k]; let sd = dot(p.xyz, c) + p.w;
    if (sd < -dot(abs(p.xyz), e)) { seen[i] = UNKNOWN; return; }
    if (sd < min(rad, 100.0) * u.b.w) { edge = true; } }
  let now = u.n.z;
  if (u.b.x > 0.0) {
    let s = seen[i]; let keep = u32(u.b.x);
    if (edge) { seen[i] = UNKNOWN; }
    else if (s == UNKNOWN) { seen[i] = now - keep + 3u; }   //
    else if (now - min(s, now) > keep) {
      let dist = max(length(max(abs(u.cam.xyz - c) - e, vec3f(0.0))), 0.05);
      if (rad * u.cam.w / dist < u.b.y) {
        //
        let shift = length(u.trail[(now - 4u) & 15u].xyz - u.cam.xyz);
        let P = u32(clamp(u.a.y / max(shift / dist, 1e-6), 1.0, u.b.z));
        if ((hsh(i) + now) % P != 0u) { return; }
      }
    }
  }
  var L = 0u;
  if (u.a.x > 0.0) {
    let dist = max(length(max(abs(u.cam.xyz - cl[i].g0) - cl[i].g1, vec3f(0.0))), 0.05);
    let tol = u.a.x * dist / u.cam.w * cl[i].e.w; var E = u.err;
    for (var k = 0u; k < 4u; k++) { if (E[k] <= tol) { L = k + 1u; } }
  }
  let first = cl[i].r[L * 2u]; let count = cl[i].r[L * 2u + 1u];
  let inst = cl[i].tpp != 0u; var b = cl[i].b0; if (inst && L > 0u) { b = cl[i].r[9u + L]; }
  list[i] = vec4u(first, count, b, 0u);
}
//
var<workgroup> scan: array<u32, 128>;
@compute @workgroup_size(128) fn place(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = w.x; let c0 = cnt[u.n.y * 2u + 4u + b * 2u]; let c1 = c0 + cnt[u.n.y * 2u + 5u + b * 2u];
  var run = cnt[u.n.y + 4u + b];
  let chunk = (c1 - c0 + 127u) / 128u; let s0 = min(c0 + l * chunk, c1); let s1 = min(s0 + chunk, c1);
  var sum = 0u;
  for (var k = 0u; k < 16384u; k++) { let i = s0 + k; if (i >= s1) { break; } let it = list[i]; if (it.z == b) { sum += it.y; } }
  scan[l] = sum; workgroupBarrier();
  for (var d = 1u; d < 128u; d <<= 1u) { var v = 0u; if (l >= d) { v = scan[l - d]; } workgroupBarrier(); scan[l] += v; workgroupBarrier(); }
  run += scan[l] - sum;
  for (var k = 0u; k < 16384u; k++) { let i = s0 + k; if (i >= s1) { break; } let it = list[i]; if (it.z == b && it.y > 0u) { list[i].w = run; run += it.y; } }
  if (l == 127u) { cnt[b] = scan[127]; }
}
@compute @workgroup_size(64) fn fill(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) {
  let i = (w.x + w.y * 32768u) * 4u;
  for (var q = 0u; q < 4u; q++) { let k = i + q; if (k >= u.n.x) { return; } let it = list[k]; if (it.y == 0u) { continue; }
    for (var s = 0u; s < 262144u; s++) { let j = l + s * 64u; if (j >= it.y) { break; } dst[it.w + j] = src[it.x + j]; }
    if (l == 0u && cl[k].tpp != 0u) { dst[u.n.w + it.w / 16u] = k + 1u; } }
}
`;

const CULL_PACKED = [
  [
    'list[i] = vec4u(first, count, b, 0u);',
    'if (inst) { list[i] = vec4u(first, count, b, 0u); } else { list[i] = vec4u(L, count, b, 0u); }',
  ],
  [
    'for (var s = 0u; s < 262144u; s++) { let j = l + s * 64u; if (j >= it.y) { break; } dst[it.w + j] = src[it.x + j]; }',
    `if (cl[k].tpp != 0u) { for (var s = 0u; s < 262144u; s++) { let j = l + s * 64u; if (j >= it.y) { break; } dst[it.w + j] = src[it.x + j]; } }
    else { let a = cl[k].r[it.x * 2u]; let b = cl[k].r[10u + it.x];
      if (b == 0x80000000u) { for (var s = 0u; s < 262144u; s++) { let j = l + s * 64u; if (j >= it.y) { break; } dst[it.w + j] = src[(a >> 1u) + j]; } }
      else { for (var s = 0u; s < 262144u; s++) { let j = l + s * 64u; if (j >= it.y) { break; } let h = a + j; dst[it.w + j] = b + ((src[h >> 1u] >> ((h & 1u) * 16u)) & 0xffffu); } } }`,
  ],
].reduce((c, [a, b]) => {
  if (!c.includes(a)) throw new Error('perf: shader patch missed');
  return c.replace(a, () => b);
}, CULL);
const ARGS = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> cnt: array<u32>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
@group(0) @binding(2) var<storage, read> info: array<vec4u>;
@compute @workgroup_size(64) fn fin(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= arrayLength(&info)) { return; }
  let o = g.x * 8u; let I = info[g.x]; let c = cnt[g.x];
  if (I.x == 0u) { args[o] = c; args[o + 1u] = 1u; args[o + 2u] = I.z; } else {
    args[o] = I.y; args[o + 1u] = c / 16u; args[o + 2u] = I.w;
  }
  args[o + 3u] = 0u; args[o + 4u] = 0u;
}
`;
const MARK = /* wgsl */ `
@group(0) @binding(0) var ids: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> seen: array<u32>;
@group(0) @binding(2) var<uniform> M: vec4u;
@compute @workgroup_size(8, 8) fn mark(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(ids))) { return; }
  let id = textureLoad(ids, g.xy, 0).x; if (id != 0u && seen[id - 1u] != M.x) { seen[id - 1u] = M.x; } }
`;

function preCode(src, cut) {
  const head = src.replace(/struct FOut[\s\S]*$/, '');
  const m = head.match(/@vertex\s+fn\s+vs\s*\(([\s\S]*?)\)\s*->\s*VOut\s*\{([\s\S]*?)\n\}/);
  if (!m) return null;
  const bare = m[1].replace(/@\w+\(\w+\)\s*/g, ''),
    args = bare
      .split(',')
      .map((a) => a.split(':')[0].trim())
      .filter(Boolean)
      .join(', ');
  if (cut) {
    const st = head.match(/struct VOut \{([\s\S]*?)\};/);
    if (!st) return null;
    const names = [
      ...st[1].replace(/\/\/[^\n]*/g, '').matchAll(/@location\(\d+\)\s*(?:@\w+(?:\([^)]*\))?\s*)*(\w+)\s*:/g),
    ].map((x) => x[1]);
    const fl = ['clip', ...names].map((x) => `o.${x} = b.${x};`).join(' '),
      back = ['clip', ...names].map((x) => `b.${x} = g.${x};`).join(' ');
    if (/@location\(15\)/.test(st[1])) return null;
    return (
      head +
      `
struct GCV { ${st[1]}
  @location(15) @interpolate(flat) gid: u32 };
fn gcBody(${bare}) -> VOut {${m[2]}
}
@vertex fn vsGC(${m[1]}, @location(15) gid: u32) -> GCV { let b = gcBody(${args}); var o: GCV; ${fl} o.gid = gid; return o; }
@fragment fn fsGC(g: GCV, @builtin(front_facing) front: bool) -> @location(0) u32 { var b: VOut; ${back} let i = b; ${cut} return g.gid; }
`
    );
  }
  return (
    head +
    `
struct GCV { @builtin(position) @invariant clip: vec4f, @location(0) @interpolate(flat) id: u32 };
fn gcBody(${bare}) -> VOut {${m[2]}\n}
@vertex fn vsGC(${m[1]}, @location(15) gid: u32) -> GCV { return GCV(gcBody(${args}).clip, gid); }
@fragment fn fsGC(i: GCV) -> @location(0) u32 { return i.id; }
`
  );
}

const key = ({ frameData: F, camFwd: f }) => [F[136], F[137], F[138], f[0], f[1], f[2], F[21]];
const cullOf = (m) => m.cull || (m.doubleSided || m.kind === 'foliage' ? 'none' : 'back');
const scaleOf = (m, q) =>
  Math.sqrt(
    Math.max(
      m[q] ** 2 + m[q + 4] ** 2 + m[q + 8] ** 2,
      m[q + 1] ** 2 + m[q + 5] ** 2 + m[q + 9] ** 2,
      m[q + 2] ** 2 + m[q + 6] ** 2 + m[q + 10] ** 2,
    ),
  ) || 1;

function sway(K, W) {
  if (!W) return;
  const I = K.index,
    R = K.ranges,
    B = K.boxes;
  const S = swayOf(W);
  for (let c = 0; c < K.n; c++) {
    let m = 0;
    const a = R[c * NL * 2],
      e = a + R[c * NL * 2 + 1];
    if (S)
      for (let i = a; i < e; i++) {
        const w = S[I[i]];
        if (w > m) m = w;
      }
    else
      for (let i = a; i < e; i++) {
        const v = I[i] * 4;
        if (W[v] > m) m = W[v];
        if (W[v + 2] > 0 && m < 0.01) m = 0.01;
      }
    B[c * BOX + 6] = m;
  }
}
function fillIds(ids, I, a, e, id) {
  for (let j = a; j < e; j++) ids[I[j]] = id;
}

function swayOf(W) {
  if (!(W instanceof Float32Array) || W.length % 4) return null;
  const n = W.length / 4,
    S = new Float64Array(n);
  for (let v = 0, q = 0; v < n; v++, q += 4) {
    let m = W[q] > 0 ? W[q] : 0;
    if (W[q + 2] > 0 && m < 0.01) m = 0.01;
    S[v] = m;
  }
  return S;
}

export class GpuScene {
  static accepts(o) {
    return !!(
      o.cull &&
      o.visible !== undefined &&
      !o.pl.transparent &&
      o.pl.pre &&
      !o.dynamic &&
      !o.soft &&
      !o.skin &&
      !o.dynShadow &&
      (o.inertRig || (!o.noLod && !o.rig && !o.geometry.skin)) &&
      !o.material.vertexWgsl &&
      !o.vertexWgsl &&
      !o.material.depthWrite &&
      (o.material.alphaTest == null || o.pl.pre.cut) &&
      o.localBounds.min &&
      (o.instCount > 1 || o.indexCount >= PERF.minTris * 3) &&
      o.instCount <= 1000000 &&
      o.indexCount < 10000000
    );
  }
  constructor(r) {
    this.r = r;
    this.d = r.device;
    this.on = true;
    this.bufs = [];
    const t = r.opts.tune || {};
    this.cfg = {
      px: t.lod ?? PERF.lodPx,
      hard: t.hard ?? PERF.hardBias,
      keep: t.vis ?? PERF.visKeep,
      big: t.visBig ?? PERF.visBig,
      per: t.visPer ?? PERF.visPeriod,
      edge: 0.3,
      warm: 3,
      par: t.visPar ?? PERF.visParallax,
    };
    this.now = 1000;
    this.fresh = true;
    this.seeds = [];
    this.warm = this.cfg.warm;
    const objs = preCode(SURFACE_WGSL) ? r.objects.filter((o) => GpuScene.accepts(o)) : [];
    if (!objs.length) {
      this.on = false;
      this.empty = true;
      return;
    }
    this.packed = packOn(r);
    this.shared = [];
    try {
      this._build(objs, !!t.draft);
      this._pipes();
    } catch (e) {
      this.dispose();
      throw e;
    }
    try {
      this.eng = attachDeferred(this, this.first);
    } catch (e) {
      console.warn('deferred foliage off:', e);
      this.eng = null;
      for (const D of this.draws) D.eng = null;
    }
    this.first = null;
    for (const S of this.shared) {
      S.o.ib.destroy();
      S.o.ib = this.src;
      S.o.ibOff = S.at * 4;
      S.o.ibShared = this;
      if (S.chunks) S.o.cull = makeCull(r, S.o, S.chunks);
      S.chunks = null;
      S.live = true;
    }
  }
  _own(b) {
    this.bufs.push(b);
    return b;
  }
  _build(objs, draft) {
    const d = this.d,
      r = this.r,
      BU = GPUBufferUsage,
      T0 = performance.now();
    for (const o of objs) {
      if (!valid(o.perf, o.geometry, o.instCount, o)) o.perf = prepFor(o, draft);
      sway(o.perf, o.geometry.wind);
    }
    const nC = objs.reduce((a, o) => a + (o.instCount > 1 ? o.instCount : o.perf.n), 0);
    this.first = new Map();
    const U = new Uint32Array(nC * CW),
      span = [],
      F = new Float32Array(U.buffer),
      info = [],
      copies = [];
    this.draws = [];
    let n = 0,
      dcap = 0,
      scap = 0;
    const W8 = new Float32Array(6),
      G6 = new Float32Array(6);
    const xbox = (s, k, m, q, out) => {
      for (let a = 0; a < 3; a++) {
        const A = m[q + a * 4],
          B = m[q + a * 4 + 1],
          D = m[q + a * 4 + 2];
        out[a] = A * s[k] + B * s[k + 1] + D * s[k + 2] + m[q + a * 4 + 3];
        out[3 + a] = Math.abs(A) * s[k + 3] + Math.abs(B) * s[k + 4] + Math.abs(D) * s[k + 5];
      }
      return out;
    };
    const rec = (o, s, k, q, grp, cache) => {
      const m = o.instData,
        w = n * CW,
        sw = s[k + 6],
        pad =
          o.boundsPad ??
          (sw > 0 ? (BREATH_ON ? Math.min(0.45, 0.2 + sw * 0.6) : Math.min(0.4, 0.1 + sw * 0.37)) : 0.01);
      xbox(s, k, m, q, W8);
      const gb = grp ? xbox(grp, 0, m, 0, G6) : W8;
      const lpad = BREATH_ON && o.boundsPad == null && sw > 0 ? Math.min(0.4, 0.1 + sw * 0.37) : pad;
      for (let a = 0; a < 3; a++) {
        F[w + a] = W8[a];
        F[w + 4 + a] = W8[3 + a] + pad;
        F[w + 8 + a] = gb[a];
        F[w + 12 + a] = gb[3 + a] + lpad;
      }
      F[w + 3] = cache ? Math.hypot(W8[3], W8[4], W8[5]) : 1e9;
      F[w + 7] = ((o.lodBias || 1) / scaleOf(m, q)) * (o.perf.hard ? this.cfg.hard : 1);
      n++;
      return w;
    };
    const draw = (o, inst, count, base, first, size = 0) => {
      const D = { o, inst, base, size, i: this.draws.length };
      info.push(inst, count, base, first);
      this.draws.push(D);
      (o.gdraws ||= []).push(D);
      return D.i;
    };
    for (const o of objs)
      if (o.instCount > 1) {
        this.first.set(o, [n, o.instCount]);
        const K = o.perf,
          n0 = n,
          b0 = this.draws.length,
          map = [],
          s0 = scap,
          len = o.instCount * 16,
          room = len + (o.vtail ? o.vtail.length : 0);
        let lastN = 0;
        for (let L = 0; L < NL; L++) {
          const cn = K.ranges[L * 2 + 1];
          if (L && (cn > lastN * 0.7 || cn === 0)) {
            map[L] = map[L - 1];
            continue;
          }
          lastN = cn;
          map[L] = draw(o, 1, cn, dcap, s0 + K.ranges[L * 2], room);
          dcap = (dcap + room + 63) & ~63;
        }
        copies.push([s0, K.index]);
        scap += K.index.length;
        copies.push([scap, new Uint32Array(o.instData.buffer, o.instData.byteOffset, len)]);
        for (let i = 0; i < o.instCount; i++) {
          const q = i * 16,
            w = rec(o, K.boxes, 0, q, null, true);
          U[w + 11] = map[0];
          U[w + 15] = Math.max(1, K.count0 / 3);
          for (let L = 0; L < NL; L++) {
            U[w + 16 + L * 2] = scap + q;
            U[w + 17 + L * 2] = 16;
            if (L) U[w + 25 + L] = map[L];
          }
        }
        scap += len;
        for (let k = b0; k < this.draws.length; k++) span.push(n0, o.instCount);
      }
    const shared = this.packed && !!SHADOW.IB_OFFSET;
    this.idBase = dcap;
    dcap += Math.ceil(dcap / 16) + 4;
    for (const o of objs)
      if (o.instCount === 1) {
        this.first.set(o, [n, o.perf.n]);
        span.push(n, o.perf.n);
        const K = o.perf,
          b = draw(o, 0, 0, dcap, 0),
          ids = new Uint32Array(o.geometry.position.length / 3),
          B = K.boxes;
        const Q = this.packed ? packIndices(K) : null;
        if (Q && shared) this.shared.push({ o, at: scap, chunks: o.cull.kind === 'chunks' ? chunksOver(K) : null });
        const groups = new Map();
        for (let c = 0; c < K.n; c++) {
          if (!B[c * BOX + 7]) continue;
          const l = K.link[c],
            k = c * BOX;
          let G = groups.get(l);
          if (!G)
            groups.set(
              l,
              (G = [0, 1, 2].map((a) => B[k + a] - B[k + 3 + a]).concat([0, 1, 2].map((a) => B[k + a] + B[k + 3 + a]))),
            );
          else
            for (let a = 0; a < 3; a++) {
              G[a] = Math.min(G[a], B[k + a] - B[k + 3 + a]);
              G[a + 3] = Math.max(G[a + 3], B[k + a] + B[k + 3 + a]);
            }
        }
        for (const [l, G] of groups)
          groups.set(
            l,
            [0, 1, 2].map((a) => (G[a] + G[a + 3]) / 2).concat([0, 1, 2].map((a) => (G[a + 3] - G[a]) / 2)),
          );
        for (let c = 0; c < K.n; c++) {
          const id = n + 1,
            k = c * NL * 2,
            fl = B[c * BOX + 7];
          const w = rec(o, B, c * BOX, 0, fl ? groups.get(K.link[c]) : null, !(fl & F_SOLID));
          U[w + 11] = b;
          for (let L = 0; L < NL; L++) {
            U[w + 16 + L * 2] = Q ? Q.at[c * NL + L] + scap * 2 : K.ranges[k + L * 2] + scap;
            U[w + 17 + L * 2] = K.ranges[k + L * 2 + 1];
            if (Q) U[w + 26 + L] = Q.base[c * NL + L];
          }
          fillIds(ids, K.index, K.ranges[k], K.ranges[k] + K.ranges[k + 1], id);
        }
        o.gidb = this._own(buffer(d, ids, BU.VERTEX, 'perf-ids'));
        const Wd = Q ? Q.words : K.index;
        copies.push([scap, Wd]);
        scap += Wd.length;
        dcap += K.count0;
      }
    const lim = Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize);
    if (Math.max(scap, dcap, nC * CW) * 4 > lim || this.draws.length > 60000)
      throw new Error('scene exceeds buffer limits');
    const src = new Uint32Array(scap);
    for (const [o, a] of copies) src.set(a, o);
    copies.length = 0;
    this.draws.sort((a, b) => (a.o.pl.translucent ? 1 : 0) - (b.o.pl.translucent ? 1 : 0));
    const nB = (this.nB = this.draws.length);
    this.nC = nC;
    this.objs = objs;
    const mk = (k, u = 0) =>
      this._own(d.createBuffer({ size: Math.max(64, k * 4), usage: BU.STORAGE | BU.COPY_DST | u, label: 'perf' }));
    this.src = this._own(buffer(d, src, BU.STORAGE | BU.INDEX, 'perf-src'));
    this.cl = this._own(buffer(d, U, BU.STORAGE, 'perf-clusters'));
    this.dst = mk(dcap, BU.INDEX | BU.VERTEX);
    for (const D of this.draws)
      if (D.inst && D.o.vtail) d.queue.writeBuffer(this.dst, (D.base + D.size - D.o.vtail.length) * 4, D.o.vtail);
    for (const D of this.draws)
      if (D.inst)
        D.bg = d.createBindGroup({
          layout: r.instLayout,
          entries: [{ binding: 0, resource: { buffer: this.dst, offset: D.base * 4, size: D.size * 4 } }],
        });
    this.seen = mk(nC, BU.COPY_SRC);
    this.blank = new Uint32Array(nC).fill(500);
    this.cnt = mk(nB * 4 + 4, BU.COPY_SRC);
    this.list = mk(nC * 4);
    this.args = mk(nB * 8, BU.INDIRECT);
    const I = Uint32Array.from(info);
    this.infoA = I;
    this.info = this._own(buffer(d, I, BU.STORAGE));
    d.queue.writeBuffer(this.cnt, (nB * 2 + 4) * 4, Uint32Array.from(span));
    d.queue.writeBuffer(
      this.cnt,
      (nB + 4) * 4,
      Uint32Array.from({ length: nB }, (_, i) => info[i * 4 + 2]),
    );
    this.uf = new Float32Array(108);
    this.uu = new Uint32Array(this.uf.buffer);
    this.ub = this._own(d.createBuffer({ size: 432, usage: BU.UNIFORM | BU.COPY_DST }));
    this.mub = this._own(d.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST }));
    this.bytes = this.bufs.reduce((a, b) => a + b.size, 0);
    for (const o of objs) {
      o.gs = this;
      o.perf = null;
    }
    this.buildMs = performance.now() - T0;
  }
  _pipes() {
    const d = this.d,
      r = this.r;
    d.pushErrorScope('validation');
    const comp = (desc, set) => set(d.createComputePipeline(desc));
    const C = (code, kinds, bufs, names) => {
      const L = d.createBindGroupLayout({
        entries: [...kinds].map((k, binding) => ({
          binding,
          visibility: 4,
          buffer: { type: { u: 'uniform', r: 'read-only-storage', w: 'storage' }[k] },
        })),
      });
      const layout = d.createPipelineLayout({ bindGroupLayouts: [L] }),
        module = shader(d, code, 'perf-' + names[0]);
      for (const n of names) comp({ layout, compute: { module, entryPoint: n } }, (p) => (this['p_' + n] = p));
      return d.createBindGroup({
        layout: L,
        entries: bufs.map((b, binding) => ({ binding, resource: { buffer: b } })),
      });
    };
    this.bgC = C(
      this.packed ? CULL_PACKED : CULL,
      'urwwrww',
      [this.ub, this.cl, this.seen, this.cnt, this.src, this.dst, this.list],
      ['cull', 'place', 'fill'],
    );
    this.bgA = C(ARGS, 'wwr', [this.cnt, this.args, this.info], ['fin']);
    const ML = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 4, texture: { sampleType: 'uint' } },
        { binding: 1, visibility: 4, buffer: { type: 'storage' } },
        { binding: 2, visibility: 4, buffer: {} },
      ],
    });
    this.ML = ML;
    comp(
      {
        layout: d.createPipelineLayout({ bindGroupLayouts: [ML] }),
        compute: { module: shader(d, MARK, 'perf-mark'), entryPoint: 'mark' },
      },
      (p) => (this.p_mark = p),
    );
    this.pre = {};
    const mods = {};
    for (const D of this.draws) {
      const vf = D.o.pl.vfmt,
        cm = cullOf(D.o.material),
        cut = D.o.pl.pre.cut,
        vk = (vf ? vf.base || vf.key : '') + (cut ? '#cut' + D.o.pl.id : '');
      D.key = `${cm}|${D.inst}|${vk}`;
      if (this.pre[D.key]) continue;
      if (!mods[vk] && cut)
        mods[vk] = shader(
          d,
          CUT_DIAG + COMMON_WGSL + preCode(D.o.pl.pre.head(), cutoutTest(D.o.material)),
          'perf-pre-cut',
        );
      if (!mods[vk]) {
        const S0 = (vf ? vf.patch(SURFACE_WGSL) : SURFACE_WGSL).replace('//__MATERIAL__', () => DEFAULT_VERTEX);
        mods[vk] = shader(d, COMMON_WGSL + preCode(S0), 'perf-pre');
      }
      const module = mods[vk];
      this.pre[D.key] = d.createRenderPipeline({
        label: 'perf-pre',
        layout: r.mainLayout,
        vertex: {
          module,
          entryPoint: 'vsGC',
          buffers: [
            ...(vf ? vf.buffers : [VLAYOUT]),
            {
              arrayStride: 4,
              stepMode: D.inst ? 'instance' : 'vertex',
              attributes: [{ shaderLocation: 15, offset: 0, format: 'uint32' }],
            },
          ],
        },
        fragment: { module, entryPoint: 'fsGC', targets: [{ format: 'r32uint' }] },
        primitive: { cullMode: cm },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      });
    }
    d.popErrorScope().then((e) => {
      if (e) {
        console.error('perf: GPU scene failed:', e.message);
        this.on = false;
      }
    });
    this.frame = 0;
  }
  addSeed(t0, span, cams, draw) {
    const d = this.d,
      r = this.r,
      keys = [],
      off = new Set();
    this.recording = true;
    this.fresh = true;
    try {
      cams.forEach(({ cam, t }, k) => {
        draw(cam, t, k);
        keys.push(key(r));
        for (const o of this.objs) if (!o.visible) off.add(o);
      });
    } finally {
      this.recording = false;
      this.fresh = true;
    }
    const buf = this._own(
      d.createBuffer({
        size: this.seen.size,
        usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
        label: 'perf-seed',
      }),
    );
    const e = d.createCommandEncoder();
    e.copyBufferToBuffer(this.seen, 0, buf, 0, buf.size);
    d.queue.submit([e.finish()]);
    this.seeds.push({ t0, span, buf, w: r.w, h: r.h, off: [...off], K0: keys[0], K1: keys[keys.length - 1] });
    this.bytes += buf.size;
  }
  _seedFor() {
    const r = this.r;
    if (!this.seeds.length || !(this.cfg.keep > 0)) return null;
    for (const S of this.seeds) {
      const dt = r.time - S.t0;
      if (dt < -1e-6 || dt > S.span || S.w !== r.w || S.h !== r.h) continue;
      const K = key(r),
        a = S.K0,
        b = S.K1,
        gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
        cos = (p, q) => p[3] * q[3] + p[4] * q[4] + p[5] * q[5];
      if (gap(a, K) + gap(b, K) > gap(a, b) + 0.03) continue;
      if (K[6] < Math.min(a[6], b[6]) * 0.99 || K[6] > Math.max(a[6], b[6]) * 1.01) continue;
      if (cos(a, K) + cos(b, K) < 1 + cos(a, b) - 0.0003) continue;
      if (S.off.some((o) => o.visible)) continue;
      return S;
    }
    return null;
  }
  begin(P) {
    this.active = this.on;
    this.frame++;
    this.planes = P;
    if (!this.on) this.fresh = true;
  }
  cull(enc) {
    if (!this.active) return;
    const r = this.r,
      d = this.d,
      c = this.cfg,
      f = this.uf,
      T = r.temporal;
    if (!this.ids || this.ids.width !== r.w || this.ids.height !== r.h) {
      this.ids?.destroy();
      this.ids = tex(d, r.w, r.h, 'r32uint', 20);
      this.idv = this.ids.createView();
      this.fresh = true;
      this.bgM = d.createBindGroup({
        layout: this.ML,
        entries: [
          { binding: 0, resource: this.idv },
          { binding: 1, resource: { buffer: this.seen } },
          { binding: 2, resource: { buffer: this.mub } },
        ],
      });
    }
    const cam = r.frameData.subarray(136, 139);
    if (T.reset || this.fresh) {
      const S = this.fresh ? null : this._seedFor();
      this.seeded = !!S;
      this.now = 1000;
      this.fresh = false;
      for (let k = 0; k < 16; k++) f.set(cam, 44 + k * 4);
      this.warm = S ? 0 : this.recording ? 1e9 : c.warm;
      if (S) {
        this.now = 1004;
        enc.copyBufferToBuffer(S.buf, 0, this.seen, 0, this.seen.size);
      } else d.queue.writeBuffer(this.seen, 0, this.blank);
    }
    this.now++;
    this.marking = c.keep > 0;
    f.set(this.planes, 0);
    f.set(
      [
        r.frameData[136],
        r.frameData[137],
        r.frameData[138],
        (r.h * r.frameData[21]) / 2,
        c.px,
        c.par,
        0,
        0,
        this.marking && this.now - 1000 > this.warm ? Math.max(4, c.keep) : 0,
        c.big,
        Math.max(1, c.per),
        c.edge,
        ...LEVEL_ERR,
      ],
      24,
    );
    f.set(cam, 44 + (this.now & 15) * 4);
    this.uu.set([this.nC, this.nB, this.now, this.idBase], 40);
    d.queue.writeBuffer(this.ub, 0, f);
    const p = enc.beginComputePass(),
      g = Math.ceil(this.nC / 64),
      gb = Math.ceil((this.nB + 4) / 64);
    p.setPipeline(this.p_cull);
    p.setBindGroup(0, this.bgC);
    p.dispatchWorkgroups(Math.min(g, 4096), Math.ceil(g / 4096));
    p.setPipeline(this.p_place);
    p.dispatchWorkgroups(this.nB);
    const fg = Math.ceil(this.nC / 4);
    p.setPipeline(this.p_fill);
    p.dispatchWorkgroups(Math.min(fg, 32768), Math.ceil(fg / 32768));
    p.setPipeline(this.p_fin);
    p.setBindGroup(0, this.bgA);
    p.dispatchWorkgroups(gb);
    p.end();
  }
  drawOpaque(p) {
    if (!this.active) return;
    let last = null;
    const X = this.engOn ? this.eng : null;
    for (const D of this.draws) {
      const o = D.o;
      if (o.gframe !== this.frame || (X && D.eng)) continue;
      if (o !== last) {
        p.setPipeline(o.pl.pipe);
        p.setBindGroup(1, o.matBG);
        p.setVertexBuffer(0, o.vb);
        last = o;
      }
      this._draw(p, D);
      this.r.stats.drawCalls++;
    }
    if (X) X.resolve(p);
    this.r.stats.triangles += this.tris || 0;
    if (!this.polling && (this.frame & 31) === 8) {
      this.polling = true;
      setTimeout(
        () =>
          this.stats().then(
            (s) => {
              this.tris = s.tris;
              this.polling = false;
            },
            () => {},
          ),
        0,
      );
    }
  }
  _draw(p, D) {
    if (D.inst) {
      p.setBindGroup(2, D.bg);
      p.setIndexBuffer(this.src, 'uint32');
    } else {
      p.setBindGroup(2, D.o.instBG);
      p.setIndexBuffer(this.dst, 'uint32');
    }
    p.drawIndexedIndirect(this.args, D.i * 32);
  }
  postPrepass(enc) {
    if (!this.active) return;
    this.cull(enc);
    const X = (this.engOn = !!(this.eng && this.eng.on));
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: this.idv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: this.r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, this.r.frameBG);
    for (const D of this.draws) {
      const o = D.o;
      if (o.gframe !== this.frame || (X && D.eng && !D.engCut)) continue;
      p.setPipeline(this.pre[D.key]);
      p.setBindGroup(1, o.matBG);
      p.setVertexBuffer(0, o.vb);
      if (D.inst) p.setVertexBuffer(1, this.dst, (this.idBase + D.base / 16) * 4);
      else p.setVertexBuffer(1, o.gidb);
      this._draw(p, D);
    }
    p.end();
    if (X) {
      this.eng.raster(enc);
      if (this.marking) {
        this.d.queue.writeBuffer(this.mub, 0, new Uint32Array([this.now, 0, 0, 0]));
        this.eng.mark(enc);
      }
      return;
    }
    if (this.marking) {
      this.d.queue.writeBuffer(this.mub, 0, new Uint32Array([this.now, 0, 0, 0]));
      const q = enc.beginComputePass();
      q.setPipeline(this.p_mark);
      q.setBindGroup(0, this.bgM);
      q.dispatchWorkgroups(Math.ceil(this.r.w / 8), Math.ceil(this.r.h / 8));
      q.end();
    }
  }
  engCover(enc) {
    if (this.active && this.engOn && this.r.features.some((f) => f !== this && f.drawVis)) this.eng.cover(enc);
  }
  async stats() {
    const b = this.d.createBuffer({ size: this.cnt.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      e = this.d.createCommandEncoder();
    e.copyBufferToBuffer(this.cnt, 0, b, 0, b.size);
    this.d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const a = new Uint32Array(b.getMappedRange().slice(0));
    b.destroy();
    let tris = 0;
    const per = new Map();
    for (const D of this.draws) {
      if (D.o.gframe !== this.frame) continue;
      const t = D.inst ? ((a[D.i] / 16) * this.infoA[D.i * 4 + 1]) / 3 : a[D.i] / 3;
      tris += t;
      per.set(D.o, (per.get(D.o) || 0) + t);
    }
    return { tris, per };
  }
  dispose(all) {
    if (all !== true)
      for (const S of this.shared || [])
        if (S.live) {
          S.o.ib = buffer(this.d, S.o.geometry.index, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, S.o.name);
          S.o.ibOff = 0;
          S.o.ibShared = null;
          if (S.o.cull?.kind === 'chunks') S.o.cull = makeCull(this.r, S.o, null);
        }
    this.eng?.dispose();
    this.shared = [];
    for (const b of this.bufs) b.destroy();
    this.ids?.destroy();
    for (const o of this.objs || []) o.gs = null;
    this.on = this.active = false;
  }
}
