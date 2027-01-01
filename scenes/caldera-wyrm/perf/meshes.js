import { freeArrays } from '../engine/util.js';
import { smoothNormals, sphere, fitMorph, half2, octPack, orient } from './geom.js';
import { buildLods, chunkMesh } from './simplify.js';

const TAN25 = Math.tan((25 * Math.PI) / 180);

const K1 = 540 / TAN25;
const MAXLOD = 6;

const PX_MAX = 1.5,
  PX_P95 = 1;
const ISTRIDE = 20;

const norm = (m) => {
  const positions = m.positions instanceof Float32Array ? m.positions : Float32Array.from(m.positions);
  const indices =
    m.indices instanceof Uint32Array
      ? m.indices
      : m.indices
        ? Uint32Array.from(m.indices)
        : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  const normals = m.normals ? Float32Array.from(m.normals) : smoothNormals(positions, indices);
  if (m.normals)
    return {
      ...m,
      positions,
      indices: orient({ positions, normals, indices }),
      normals,
      attrs: m.attrs ? Float32Array.from(m.attrs) : null,
    };
  return { ...m, positions, indices, normals, attrs: m.attrs ? Float32Array.from(m.attrs) : null };
};

export function lodChain(mesh, opts = {}) {
  return buildLods(norm(mesh), { maxLods: MAXLOD, ratio: 0.35, minTris: 16, lockBorder: false, ...opts });
}

function levelsOf(m, locked) {
  const base = norm(m);
  let L;
  if (m.lods && m.lods.length) {
    const given = m.lods.map(norm);
    const full = given[0].error === 0 && given[0].morphP && given[0].morphError !== undefined;
    L = (full ? given : [base, ...given]).slice(0, MAXLOD);
  } else if (m.autoLod === false || base.indices.length < 3 * 64) L = [base];
  else L = lodChain(base, { lockBorder: locked }).slice(0, MAXLOD);
  if (!L.length || !L[0].indices.length) L = [base];
  let prev = 0;
  for (let i = 0; i < L.length; i++) {
    const l = (L[i] = { ...L[i] }),
      nx = L[i + 1];
    if (!nx) {
      l.morphP = l.positions;
      l.morphN = l.normals;
      l.dist = 1e30;
      break;
    }
    let err = Number.isFinite(l.morphError) && l.morphError > 0 ? l.morphError / PX_MAX : (nx.error || 0) / PX_P95;
    if (!l.morphP) {
      const f = fitMorph(l, nx);
      l.morphP = f.morphP;
      l.morphN = f.morphN;
      err = err || f.error / PX_P95;
    }
    if (!l.morphN) l.morphN = l.normals;
    if (!(err > 0)) {
      let s = 0;
      for (let k = 0; k < l.positions.length; k += 3)
        s = Math.max(
          s,
          Math.hypot(
            l.positions[k] - l.morphP[k],
            l.positions[k + 1] - l.morphP[k + 1],
            l.positions[k + 2] - l.morphP[k + 2],
          ),
        );
      err = s * 0.7;
    }
    const d = m.lodDist && m.lodDist[i] > 0 ? m.lodDist[i] : Math.max(err * K1, 1e-3);
    l.dist = prev = Math.max(d, prev * 1.15);
  }
  return L;
}

function occluder(g, W) {
  const n = 256,
    ext = (W && W.extent) || 7168,
    src = W && W.h,
    sn = (W && W.n) || 0,
    lo = new Float32Array(n * n).fill(1e9),
    out = new Float32Array(n * n).fill(-1e5);
  if (src && sn) {
    for (let j = 0; j < sn; j++)
      for (let i = 0; i < sn; i++) {
        const k = Math.floor((j * n) / sn) * n + Math.floor((i * n) / sn);
        lo[k] = Math.min(lo[k], src[j * sn + i]);
      }
    if (sn < n)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) lo[j * n + i] = src[Math.floor((j * sn) / n) * sn + Math.floor((i * sn) / n)];
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        let m = 1e9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) m = Math.min(m, lo[(j + b) * n + i + a]);
        out[j * n + i] = m - 4;
      }
  }
  const t = g.tex(n, n, 'r32float');
  g.d.queue.writeTexture({ texture: t.t }, out, { bytesPerRow: n * 4 }, [n, n]);
  return { t, ext, n };
}

const UNI = /* wgsl */ `
struct p_MU { eye: vec4f, fwd: vec4f, rt: vec4f, upv: vec4f, a: vec4f, b: vec4f, c: vec4f, mask: vec4f };
@in uniform p_mu: p_MU;
@in ro p_geo: array<vec4u>;`;

const CULL =
  UNI +
  /* wgsl */ `
@in ro p_ins: array<vec4f>;
@in rw p_vis: array<vec2u>;
@in rw p_arg: array<atomic<u32>>;
@in tex p_occ;
fn p_xf(i: u32, p: vec3f) -> vec3f {
  let q = vec4f(p, 1); return vec3f(dot(p_ins[i], q), dot(p_ins[i + 1u], q), dot(p_ins[i + 2u], q));
}
fn p_hidden(top: vec3f, r: f32) -> bool {
  let e = p_mu.eye.xyz; let d = top - e; let L = length(d.xz); let cell = 1.0 / p_mu.c.x * p_mu.c.y;
  if (L < cell * 4.0 + r) { return false; }
  for (var k = 1; k < 40; k++) {
    let f = f32(k) / 40.0; let q = e + d * f;
    if (L * (1.0 - f) < r + cell * 2.0) { break; }
    let uv = vec2i(floor((q.xz * p_mu.c.x + 0.5) * p_mu.c.z));
    if (any(uv < vec2i(0)) || any(uv >= vec2i(i32(p_mu.c.z)))) { continue; }
    if (textureLoad(p_occ, uv, 0).x > q.y) { return true; }
  }
  return false;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 262144u; if (i >= u32(p_mu.b.x)) { return; }
  let o = i * 5u; let info = p_ins[o + 4u]; let g = u32(info.x) * 8u; let s = info.y; if (s <= 1e-6) { return; }
  let bs = bitcast<vec4f>(p_geo[g]); let hd = p_geo[g + 1u];
  let c = p_xf(o, bs.xyz); let r = bs.w * s; let v = c - p_mu.eye.xyz; let d = length(v);
  let z = dot(v, p_mu.fwd.xyz);
  if (z < -r) { return; }
  if ((abs(dot(v, p_mu.rt.xyz)) - z * p_mu.rt.w) * p_mu.c.w > r) { return; }
  if ((abs(dot(v, p_mu.upv.xyz)) - z * p_mu.upv.w) * p_mu.fwd.w > r) { return; }
  var fade = 1.0;
  if (hd.z == 0u) {
    if (p_mu.a.z > 0.0) { fade = smoothstep(p_mu.a.z * 0.75, p_mu.a.z * 1.5, r / (max(d, 1e-3) * p_mu.a.y)); }
    let tele = d * p_mu.eye.w; fade *= 1.0 - smoothstep(p_mu.a.w * 0.8, p_mu.a.w, tele);
    if (fade <= 0.0) { return; }
  }
  if (p_mu.b.y > 0.5 && p_hidden(c + vec3f(0, r * 1.2 + 1.0, 0), r)) { return; }
  let nd = max(d - select(0.0, r, hd.z != 0u), 0.0) * p_mu.a.x / max(s, 1e-6);
  var lv = p_geo[g + 2u]; var k = 0u;
  for (; k < ${MAXLOD - 1}u; k++) { if (k + 1u >= hd.y || nd < bitcast<f32>(lv.x)) { break; } lv = p_geo[g + 3u + k]; }
  let end = bitcast<f32>(lv.x); let st = bitcast<f32>(lv.y);
  let morph = clamp((nd - st) / max(end - st, 1e-6), 0.0, 1.0);
  let slot = hd.x + k; let at = atomicAdd(&p_arg[slot * 5u + 1u], 1u);
  p_vis[lv.z + at] = vec2u(i, pack2x16unorm(vec2f(morph, fade)));
}`;

function vertCommon(geo, ins) {
  return /* wgsl */ `
fn p_xf_(i: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1); return vec3f(dot(${ins}[i], q), dot(${ins}[i + 1u], q), dot(${ins}[i + 2u], q));
}
struct p_V { p: vec3f, n: vec3f, a: vec4f, slot: u32 };
fn p_vert_(vi: u32, k: f32) -> p_V {
  let b = vi; let x = ${geo}[b]; let y = ${geo}[b + 1u]; let z = ${geo}[b + 2u];
  var o: p_V; o.p = mix(bitcast<vec3f>(x.xyz), bitcast<vec3f>(y.xyz), k);
  o.n = mix(p_oct_(unpack2x16snorm(x.w)), p_oct_(unpack2x16snorm(y.w)), k);
  o.a = vec4f(unpack2x16float(z.x), unpack2x16float(z.y)); o.slot = z.z; return o;
}`.replace(
    'struct p_V',
    'fn p_oct_(e: vec2f) -> vec3f { var n = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); let t = max(-n.y, 0.0); n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0); return normalize(n); }\nstruct p_V',
  );
}

const DEFAULT = /* wgsl */ `
fn meshSurface(i: MeshFrag) -> SurfaceOut {
  var s = worldPoint(i.p, i.n, i.fp, i.attrs);
  s.id = p_mu.b.w;
  return shadeSurface(s, evalMaterial(s), i.motion);
}`;

const rigidVert = (src) =>
  src
    .replace(
      'let b = vi; let x = p_geo[b]; let y = p_geo[b + 1u]; let z = p_geo[b + 2u];',
      `let b = vi; let L = p_geo[arrayLength(&p_geo) - 1u]; let x = p_geo[b]; let y = p_geo[b + L.x]; let w = p_geo[(b >> L.z) + L.y]; let z = vec4u(select(w.xy, w.zw, (b & L.w) == 1u), w.z & (L.w - 1u), 0u);`,
    )
    .replace(
      'let V = p_vis[p_geo[vi + 2u].z + ii];',
      'let L = p_geo[arrayLength(&p_geo) - 1u]; let V = p_vis[(p_geo[(vi >> L.z) + L.y].z & (L.w - 1u)) + ii];',
    );
export function surfaceShader(shared, d, merge) {
  const dyn = !!d.dynamic,
    custom = !!d.wgsl;
  const code =
    UNI +
    /* wgsl */ `
@in ro p_ins: array<vec4f>;
@in ro p_vis: array<vec2u>;
${vertCommon('p_geo', 'p_ins')}
struct MeshFrag {
  p: vec3f, n: vec3f, local: vec3f, attrs: vec4f, inst: vec4f, origin: vec3f, scale: f32, fp: f32, motion: vec4f };
${custom ? d.wgsl : DEFAULT}
struct p_VO { @builtin(position) p_c: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec4f
  ${custom ? ', @location(3) l: vec3f, @location(4) @interpolate(flat) inst: vec4f, @location(5) @interpolate(flat) org: vec4f' : ''}
  ${dyn ? ', @location(6) cc: vec4f, @location(7) oc: vec4f' : ''} };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> p_VO {
  let V = p_vis[p_geo[vi + 2u].z + ii]; let mf = unpack2x16unorm(V.y); let v = p_vert_(vi, mf.x); let o = V.x * 5u;
  let r0 = p_ins[o]; let r1 = p_ins[o + 1u]; let r2 = p_ins[o + 2u]; let ia = p_ins[o + 3u]; let info = p_ins[o + 4u];
  let q = v.p * mf.y; var w: p_VO;
  w.p = p_xf_(o, q); w.p_c = toClip(w.p);

  let c0 = vec3f(r0.x, r1.x, r2.x); let c1 = vec3f(r0.y, r1.y, r2.y); let c2 = vec3f(r0.z, r1.z, r2.z);
  w.n = normalize(c0 * (v.n.x / dot(c0, c0)) + c1 * (v.n.y / dot(c1, c1)) + c2 * (v.n.z / dot(c2, c2)) + vec3f(0, 1e-9, 0)) * select(-1.0, 1.0, info.z >= 0.0);
  w.a = ${merge};
  ${custom ? 'w.l = v.p; w.inst = ia; w.org = vec4f(r0.w, r1.w, r2.w, info.y);' : ''}
  ${dyn ? 'let op = p_xf_(o + u32(p_mu.b.z), q); w.cc = w.p_c; w.oc = F.pvp * vec4f(op - F.eye.xyz, 1.0);' : ''}
  return w;
}
@fragment fn fs(w: p_VO, @builtin(front_facing) ff: bool) -> SurfaceOut {
  var i: MeshFrag; i.p = w.p; i.n = normalize(select(-w.n, w.n, ff)); i.attrs = w.a;
  i.fp = distance(w.p, F.eye.xyz) * F.prm.y;
  i.motion = ${dyn ? 'clipMotion(w.cc, w.oc)' : 'vec4f(0)'};
  ${custom ? 'i.local = w.l; i.inst = w.inst; i.origin = w.org.xyz; i.scale = w.org.w;' : ''}
  return meshSurface(i);
}`;
  return shared + (d.rigid ? rigidVert(code) : code);
}

function packInstances(out, mats, n, meshOf, attrs) {
  for (let i = 0; i < n; i++) {
    const m = i * 16,
      o = i * ISTRIDE;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = mats[m + c * 4 + r];
    const sc = Math.max(
      Math.hypot(mats[m], mats[m + 1], mats[m + 2]),
      Math.hypot(mats[m + 4], mats[m + 5], mats[m + 6]),
      Math.hypot(mats[m + 8], mats[m + 9], mats[m + 10]),
    );
    if (attrs) for (let c = 0; c < 4; c++) out[o + 12 + c] = attrs[i * 4 + c] || 0;
    else out.fill(0, o + 12, o + 16);
    const det =
      mats[m] * (mats[m + 5] * mats[m + 10] - mats[m + 6] * mats[m + 9]) -
      mats[m + 4] * (mats[m + 1] * mats[m + 10] - mats[m + 2] * mats[m + 9]) +
      mats[m + 8] * (mats[m + 1] * mats[m + 6] - mats[m + 2] * mats[m + 5]);
    out[o + 16] = meshOf(i);
    out[o + 17] = sc;
    out[o + 18] = det < 0 ? -1 : 1;
    out[o + 19] = 0;
  }
}

export function createMeshes(E) {
  const g = E.g,
    dev = g.d;
  let cullP = null,
    occ = null,
    isReady = false,
    outH = 1080,
    globalLod = 1;
  const batches = [],
    cache = new Map();
  const resetP = () => (cullP ||= g.compute('perf/cull', CULL));
  async function addMeshes(d) {
    const t0 = performance.now(),
      name = d.name || 'meshes',
      dyn = !!d.dynamic;
    const mats = d.instances instanceof Float32Array ? d.instances : Float32Array.from(d.instances || []);
    const n0 = Math.floor(mats.length / 16),
      cap = Math.max(1, dyn ? Math.max(d.capacity || 0, n0, d.meshIndex ? d.meshIndex.length : 0) : n0);
    const srcOf = (i) => (d.meshIndex && i < d.meshIndex.length ? Math.min(d.meshes.length - 1, d.meshIndex[i]) : 0);
    const counts = new Array(d.meshes.length).fill(0);
    for (let i = 0; i < (dyn ? cap : n0); i++) counts[srcOf(i)]++;
    const parts = [],
      partsOf = [];
    d.meshes.forEach((m, mi) => {
      partsOf[mi] = [];
      if (!m.positions || !m.positions.length || !counts[mi]) return;
      const chunk =
        !dyn &&
        counts[mi] <= 2 &&
        (m.chunk ?? d.chunk ?? true) &&
        !(m.lods && m.lods.length) &&
        (m.indices ? m.indices.length : m.positions.length / 3) / 3 > 24000;
      const subs = chunk ? chunkMesh(norm(m), 8000) : [m];
      for (const s of subs) {
        const L = levelsOf({ ...s, autoLod: m.autoLod, lodDist: m.lodDist }, chunk),
          bb = sphere(L[0].positions, L[0].indices);
        partsOf[mi].push(parts.length);
        parts.push({ L, bb, chunk, count: dyn && !d.meshIndex ? cap : counts[mi] });
      }
    });
    let nv = 0,
      ni = 0,
      nslot = 0,
      nvis = 0,
      av = 0,
      ai = 0;
    const head = parts.length * 8,
      aside = d.aside && !dyn && !parts.some((p) => p.chunk) ? Math.min(d.aside, parts.length) : 0;
    for (const [pi, p] of parts.entries()) {
      p.slot = nslot;
      p.base = nvis;
      for (const l of p.L) {
        if (pi < aside) {
          av += l.positions.length / 3;
          ai += l.indices.length;
        } else {
          nv += l.positions.length / 3;
          ni += l.indices.length;
        }
        nslot++;
        nvis += p.count;
      }
    }
    const geo = new Uint32Array((head + nv * 3 + (d.rigid ? 1 : 0)) * 4),
      gf = new Float32Array(geo.buffer),
      idx = new Uint32Array(Math.max(4, ni)),
      args = new Uint32Array(Math.max(5, nslot * 5));
    const draws = [];
    let vi = head,
      ii = 0,
      aj = 0;
    const pack = (geo, idx, l, base, vi, ii) => {
      const gf = new Float32Array(geo.buffer),
        cnt = l.positions.length / 3;
      for (let v = 0; v < cnt; v++) {
        const o = (vi + v * 3) * 4,
          a = v * 3,
          A = l.attrs;
        gf[o] = l.positions[a];
        gf[o + 1] = l.positions[a + 1];
        gf[o + 2] = l.positions[a + 2];
        geo[o + 3] = octPack(l.normals[a], l.normals[a + 1], l.normals[a + 2]);
        gf[o + 4] = l.morphP[a];
        gf[o + 5] = l.morphP[a + 1];
        gf[o + 6] = l.morphP[a + 2];
        geo[o + 7] = octPack(l.morphN[a], l.morphN[a + 1], l.morphN[a + 2]);
        if (A) {
          geo[o + 8] = half2(A[v * 4], A[v * 4 + 1]);
          geo[o + 9] = half2(A[v * 4 + 2], A[v * 4 + 3]);
        }
        geo[o + 10] = base;
        geo[o + 11] = 0;
      }
      for (let q = 0; q < l.indices.length; q++) idx[ii + q] = vi + l.indices[q] * 3;
    };
    parts.forEach((p, pi) => {
      const h = pi * 32;
      gf.set([...p.bb.c, p.bb.r * 1.02 + 1e-4], h);
      geo.set([p.slot, p.L.length, p.chunk ? 1 : 0, 0], h + 4);
      p.L.forEach((l, k) => {
        const base = p.base + k * p.count,
          prev = k ? p.L[k - 1].dist : 0;
        gf[h + 8 + k * 4] = Math.min(l.dist, 1e30);
        gf[h + 9 + k * 4] = k + 1 < p.L.length ? Math.max(prev, l.dist * 0.6) : 1e30;
        geo[h + 10 + k * 4] = base;
        const s = p.slot + k,
          off = pi < aside;
        l.first = off ? -1 - aj : ii;
        args.set([l.indices.length, 0, off ? aj : ii, 0, 0], s * 5);
        draws.push({ s, k, count: l.indices.length, off });
        if (off) aj += l.indices.length;
        else {
          pack(geo, idx, l, base, vi, ii);
          ii += l.indices.length;
          vi += l.positions.length;
        }
      });
    });
    const upload = () => {
      const G = new Uint32Array((av * 3 + 1) * 4),
        I = new Uint32Array(Math.max(4, ai));
      let v = 0;
      for (let pi = 0; pi < aside; pi++)
        parts[pi].L.forEach((l, k) => {
          pack(G, I, l, parts[pi].base + k * parts[pi].count, v, -1 - l.first);
          v += l.positions.length;
        });
      G.set([1, 2, 0, 0], av * 12);
      const r = {
        geo: g.sbo(G.byteLength, G),
        idx: g.buf(I.byteLength, GPUBufferUsage.INDEX, I),
        destroy() {
          r.geo.destroy();
          r.idx.destroy();
        },
      };
      return r;
    };
    if (d.rigid) geo.set([1, 2, 0, 0], vi * 4);
    draws.sort((x, y) => x.k - y.k);
    let total = 0;
    const expand = parts.some((p) => p.chunk);
    if (expand) for (let i = 0; i < n0; i++) total += partsOf[srcOf(i)].length;
    else total = cap;
    total = Math.max(total, 1);
    let inst = new Float32Array(total * ISTRIDE * (dyn ? 2 : 1)),
      n = n0;
    const partOf = (i) => partsOf[srcOf(i)]?.[0] ?? 0;
    if (expand) {
      n = 0;
      const tmp = new Float32Array(ISTRIDE);
      for (let i = 0; i < n0; i++)
        for (const pi of partsOf[srcOf(i)]) {
          packInstances(
            tmp,
            mats.subarray(i * 16, i * 16 + 16),
            1,
            () => pi,
            d.instanceAttrs && Array.from(d.instanceAttrs.slice(i * 4, i * 4 + 4)),
          );
          inst.set(tmp, n++ * ISTRIDE);
        }
    } else {
      packInstances(inst, mats, n0, partOf, d.instanceAttrs);
      if (dyn) for (let i = n0; i < cap; i++) inst[i * ISTRIDE + 16] = partOf(i);
      if (dyn) inst.copyWithin(total * ISTRIDE, 0, total * ISTRIDE);
    }
    let mirrored = false;
    for (let i = 0; i < n; i++)
      if (inst[i * ISTRIDE + 18] < 0) {
        mirrored = true;
        break;
      }
    const B = {
      geo: g.sbo(geo.byteLength, geo),
      idx: g.buf(idx.byteLength, GPUBufferUsage.INDEX, idx),
      arg: g.sbo(args.byteLength, args, GPUBufferUsage.INDIRECT),
      tmpl: g.buf(args.byteLength, GPUBufferUsage.COPY_SRC, args),
      ins: g.sbo(inst.byteLength, inst),
      vis: g.sbo(Math.max(1, nvis) * 8),
      u: g.ubo(128),
    };
    const bytes = geo.byteLength + idx.byteLength + args.byteLength + inst.byteLength + nvis * 8;
    freeArrays(geo, idx);
    occ ||= occluder(g, E.W);
    const map = { ...(d.bind || {}), p_mu: B.u, p_geo: B.geo, p_ins: B.ins, p_vis: B.vis };
    let merge = 'v.a';
    if (d.instanceAttrs || (dyn && d.attrMode)) {
      if (d.attrMode === 'add') merge = 'v.a + ia';
      else if (d.attrMode === 'mask' || d.attrMask) merge = 'select(v.a, ia, p_mu.mask > vec4f(0.5))';
      else merge = 'select(v.a, ia, ia != vec4f(0))';
    }
    const fixedLod = !!d.meshes[0]?.lodDist;
    if (!dyn) d = { ...d, meshes: null, instances: null, meshIndex: null };
    const u = new Float32Array(32);
    let pending = null,
      prevIn = null,
      fresh = true,
      attrs = d.instanceAttrs || null,
      lastN = n;
    const batch = {
      name,
      enabled: true,
      parts,
      B,
      draws,
      u,
      map,
      bytes,
      buildMs: 0,
      pipe: null,
      bg: null,
      cbg: null,
      get count() {
        return n;
      },
      setInstances(m, count, ia, prev) {
        if (!dyn) throw new Error(`${name}: setInstances needs dynamic: true`);
        const k = Math.min(cap, count ?? Math.floor(m.length / 16));
        pending = {
          m: Float32Array.prototype.slice.call(m instanceof Float32Array ? m : Float32Array.from(m), 0, k * 16),
          count: k,
          prev: prev && Float32Array.from(prev),
        };
        if (ia) attrs = Float32Array.from(ia);
      },
      resetMotion() {
        fresh = true;
      },
      frame(f) {
        if (dyn) {
          const half_ = total * ISTRIDE;
          if (pending) {
            const wasFresh = fresh;
            prevIn = pending.prev;
            inst.copyWithin(half_, 0, half_);
            lastN = n;
            n = pending.count;
            packInstances(inst, pending.m, n, partOf, attrs);
            pending = null;
            if (wasFresh || !(f.continuous ?? f.historyValid)) inst.copyWithin(half_, 0, half_);
            else inst.copyWithin(half_ + lastN * ISTRIDE, lastN * ISTRIDE, half_);
            const pv = prevIn;
            prevIn = null;
            if (pv && (f.continuous ?? f.historyValid)) packInstances(inst.subarray(half_), pv, n, partOf, attrs);
            dev.queue.writeBuffer(B.ins, 0, inst);
            dirty = true;
            fresh = false;
          } else if (dirty) {
            inst.copyWithin(half_, 0, half_);
            dev.queue.writeBuffer(B.ins, half_ * 4, inst, half_, half_);
            dirty = false;
          }
        }
        const c = f.cam,
          tx = Math.hypot(...c.r),
          ty = Math.hypot(...c.u),
          k = 1.02;
        const resK = 1080 / Math.min(Math.max(outH, 540), 1440);
        u.set([
          ...c.eye,
          ty / TAN25,
          ...c.f,
          1 / Math.hypot(1, ty * k),
          c.r[0] / tx,
          c.r[1] / tx,
          c.r[2] / tx,
          tx * k,
          c.u[0] / ty,
          c.u[1] / ty,
          c.u[2] / ty,
          ty * k,
          (ty / TAN25 / (d.lodBias || 1)) * globalLod * (fixedLod ? 1 : resK),
          (2 * ty) / outH,
          d.minPixels ?? 1,
          Math.min(d.maxDist ?? 1e29, 1e29),
          n,
          d.occlusion === false || batch.noOcc ? 0 : 1,
          total * 5,
          d.id ?? 4,
          1 / occ.ext,
          1 / occ.n,
          occ.n,
          1 / Math.hypot(1, tx * k),
          ...(d.attrMask || [0, 0, 0, 0]),
        ]);
        dev.queue.writeBuffer(B.u, 0, u);
      },
      async stats() {
        const a = new Uint32Array((await g.read(B.arg, args.byteLength)).buffer);
        let visible = 0,
          triangles = 0;
        for (let s = 0; s < nslot; s++) {
          visible += a[s * 5 + 1];
          triangles += (a[s * 5 + 1] * a[s * 5]) / 3;
        }
        return { instances: n, visible, triangles, draws: nslot, bytes, buildMs: batch.buildMs };
      },
      aside: aside ? upload : null,
      showAside(on) {
        if (!aside) return;
        if (on && !batch.pipe) return;
        if (on && !B.ageo) {
          const r = upload();
          B.ageo = r.geo;
          B.aidx = r.idx;
          batch.abg = batch.pipe.bind({ ...map, p_geo: r.geo });
        }
        shown = !!on;
      },
      async compile() {
        const code = surfaceShader(E.wgsl('material', 'light'), d, merge),
          cull = mirrored ? 'none' : d.cull || 'none',
          key = cull + code;
        if (!cache.has(key))
          cache.set(
            key,
            E.shadeCache && name === 'basalt' && !dyn && total < 4000000
              ? E.shadeCache.surface('perf/' + name, code, { cull }, 'mesh')
              : E.surface('perf/' + name, code, { cull }),
          );
        const [cp, sp] = await Promise.all([resetP(), cache.get(key)]);
        batch.cpipe = cp;
        batch.cbg = cp.bind({ ...map, p_arg: B.arg, p_occ: occ.t });
        batch.pipe = sp;
        batch.bg = sp.bind(map);
      },
    };
    let dirty = false,
      shown = false;
    if (!dyn) batch._cpuInst = inst;
    batch.buildMs = Math.round(performance.now() - t0);
    batches.push(batch);
    E.draw({
      stage: 'opaque',
      name,
      order: d.order ?? -1,
      draw(rp) {
        if (!batch.enabled || !batch.pipe || !n) return;
        rp.setPipeline(batch.pipe.pipe);
        rp.setBindGroup(0, batch.bg);
        rp.setIndexBuffer(B.idx, 'uint32');
        let cur = false;
        for (const dr of draws) {
          if (dr.off !== cur) {
            if (dr.off && !shown) continue;
            cur = dr.off;
            rp.setBindGroup(0, cur ? batch.abg : batch.bg);
            rp.setIndexBuffer(cur ? B.aidx : B.idx, 'uint32');
          }
          rp.drawIndexedIndirect(B.arg, dr.s * 20);
        }
      },
    });
    if (d.castShadow !== false && E.caster && parts.length) {
      const gn = 'p_cgeo',
        inn = 'p_cins',
        tn = 'p_ctab';
      const useCasters = buildCaster(
        parts,
        () => inst,
        () => n,
        dyn,
      );
      if (useCasters) {
        const T = g.sbo(useCasters.bytes, useCasters.data);
        B.ct = T;
        const wgsl = /* wgsl */ `
@in ro ${gn}: array<vec4u>;
@in ro ${inn}: array<vec4f>;
@in ro ${tn}: array<u32>;
${vertCommon(gn, inn)}
@vertex fn vsCaster(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { return casterClip(p_xf_(${tn}[ii] * 5u, bitcast<vec3f>(${gn}[vi].xyz))); }`;
        E.caster({
          name,
          wgsl,
          bind: { [gn]: B.geo, [inn]: B.ins, [tn]: T },
          draw(rp, f, view) {
            if (!batch.enabled) return;
            rp.setIndexBuffer(B.idx, 'uint32');
            useCasters.draw(rp, view);
          },
        });
      }
    }
    if (isReady) await batch.compile();
    return batch;
  }
  return {
    addMeshes,
    batches,
    setLodScale(k) {
      globalLod = k;
    },
    async ready() {
      isReady = true;
      await Promise.all(batches.map((b) => b.compile()));
    },
    loaded() {
      for (const b of batches) {
        b._cpuInst = null;
        for (const p of b.parts)
          for (const l of p.L) {
            if (l.first < 0) continue;
            const n = l.indices.length;
            for (const k in l) if (ArrayBuffer.isView(l[k])) l[k] = null;
            l.indices = { length: n };
          }
      }
    },
    resize(T) {
      outH = T.outH || T.h;
    },
    update(f) {
      for (const b of batches) if (b.enabled) b.frame(f);
    },
    cull(enc) {
      const live = batches.filter((b) => b.enabled && b.pipe);
      if (!live.length) return;
      for (const b of live) enc.copyBufferToBuffer(b.B.tmpl, 0, b.B.arg, 0, b.B.tmpl.size);
      const p = enc.beginComputePass();
      p.setPipeline(live[0].cpipe.pipe);
      for (const b of live) {
        const n = b.count;
        if (!n) continue;
        p.setBindGroup(0, b.cbg);
        p.dispatchWorkgroups(Math.min(4096, Math.ceil(n / 64)), Math.ceil(n / 262144));
      }
      p.end();
    },
    dispose() {
      for (const b of batches) for (const x of Object.values(b.B)) x.destroy();
      occ && occ.t.destroy();
      batches.length = 0;
    },
  };
}

function buildCaster(parts, getI, getN, dyn) {
  const pick = (p, view) => {
    const tol = view && view.radius ? (view.radius / 300) * K1 : 0;
    let k = 0;
    while (k + 1 < p.L.length && p.L[k].dist <= tol * (p.avg || 1)) k++;
    return p.L[k];
  };
  const CELL = 96;
  if (dyn) {
    const cap = getI().length / ISTRIDE / 2,
      lists = parts.map(() => []);
    for (let i = 0; i < cap; i++) lists[getI()[i * ISTRIDE + 16]]?.push(i);
    const data = new Uint32Array(Math.max(4, cap)),
      runs = [];
    let at = 0;
    lists.forEach((l, pi) => {
      if (l.length) {
        data.set(l, at);
        runs.push({ pi, first: at, l });
        at += l.length;
      }
    });
    return {
      data,
      bytes: data.byteLength,
      draw(rp, view) {
        for (const r of runs) {
          const c = r.l.filter((i) => i < getN()).length;
          if (c) {
            const l = pick(parts[r.pi], view);
            rp.drawIndexed(l.indices.length, c, l.first, 0, r.first);
          }
        }
      },
    };
  }
  const I = getI(),
    cells = new Map(),
    scaleSum = parts.map(() => [0, 0]);
  for (let i = 0; i < getN(); i++) {
    const o = i * ISTRIDE,
      pi = I[o + 16],
      p = parts[pi],
      c = p.bb.c,
      s = I[o + 17];
    const w = [0, 4, 8].map((r) => I[o + r] * c[0] + I[o + r + 1] * c[1] + I[o + r + 2] * c[2] + I[o + r + 3]);
    const key = pi + ':' + Math.floor(w[0] / CELL) + ':' + Math.floor(w[2] / CELL);
    let e = cells.get(key);
    if (!e) cells.set(key, (e = { pi, list: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    e.list.push(i);
    const r = p.bb.r * s;
    for (let a = 0; a < 3; a++) {
      e.lo[a] = Math.min(e.lo[a], w[a] - r);
      e.hi[a] = Math.max(e.hi[a], w[a] + r);
    }
    scaleSum[pi][0] += s;
    scaleSum[pi][1]++;
  }
  parts.forEach((p, i) => (p.avg = 1 / (scaleSum[i][0] / Math.max(1, scaleSum[i][1]) || 1)));
  const groups = [...cells.values()].sort((a, b) => a.pi - b.pi),
    data = new Uint32Array(Math.max(4, getN()));
  let at = 0;
  for (const e of groups) {
    e.first = at;
    data.set(e.list, at);
    at += e.list.length;
    e.n = e.list.length;
    e.c = e.lo.map((v, a) => (v + e.hi[a]) / 2);
    e.r = Math.hypot(...e.lo.map((v, a) => (e.hi[a] - v) / 2));
    delete e.list;
  }
  return {
    data,
    bytes: data.byteLength,
    draw(rp, view) {
      let cur = null,
        start = 0,
        cnt = 0;
      const flush = () => {
        if (cnt) {
          const l = pick(parts[cur], view);
          rp.drawIndexed(l.indices.length, cnt, l.first, 0, start);
        }
        cnt = 0;
      };
      for (const e of groups) {
        if (view && view.center && view.radius) {
          let x = e.c[0] - view.center[0],
            y = e.c[1] - view.center[1],
            z = e.c[2] - view.center[2];
          if (view.dir) {
            const a = x * view.dir[0] + y * view.dir[1] + z * view.dir[2];
            x -= a * view.dir[0];
            y -= a * view.dir[1];
            z -= a * view.dir[2];
          }
          if (Math.hypot(x, y, z) > view.radius * 1.42 + e.r) continue;
        }
        if (cnt && cur === e.pi && start + cnt === e.first) cnt += e.n;
        else {
          flush();
          cur = e.pi;
          start = e.first;
          cnt = e.n;
        }
      }
      flush();
    },
  };
}
