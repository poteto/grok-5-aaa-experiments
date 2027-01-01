//
//
//
//
import { COMMON } from '../lib/common.js';
import { RAY } from '../lib/raster.js';
import { MAXV } from '../lib/gen.js';

const BU = GPUBufferUsage;
//
const KNOWN = [
  'var tt = vec2f(-1e30, 1e30); var nn = vec3f(0, 1, 0); let kx = s.tx * h.x;',
  'clipPlane(ro, rd, vec3f(1, 0, -kx), h.x, &tt, &nn);',
  'let kx = (1.0 - s.tx) * h.x / (2.0 * h.y); let dx = 0.5 * (1.0 + s.tx) * h.x;',
  'let m = 0.5 * (1.0 + s.tx); let sl = 0.5 * (1.0 - s.tx) / h.y;',
  'let c = 2.0 - s.tz;',
  'clipPlane(ro, rd, vec3f(1.0 / h.x, sl * c, -1.0 / h.z), m * c, &tt, &nn);',
  'return (bitcast<u32>(z) & 0xffffff00u) | (k & 255u);',
];

const NG = 4,
  SHELL = 8;

function sources(COMMON, RAY, MAXV) {
  const HEAD =
    COMMON +
    RAY +
    /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> vis: array<Solid>;
const MAXV = ${MAXV}u;
`;
  //
  //
  const SORT =
    COMMON +
    `const MAXV = ${MAXV}u; const SPAN = ${Math.ceil(MAXV / 256)}u;` +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> vis: array<Solid>;
@group(0) @binding(1) var<storage, read> lists: array<u32>;
@group(0) @binding(2) var<storage, read> cnt: array<u32>;
@group(0) @binding(3) var<storage, read_write> outL: array<u32>;
@group(0) @binding(4) var<storage, read_write> blk: array<vec4u>;
fn groupOf(s: Solid) -> u32 {
  let k = sKind(s);
  if (min(s.h.x, min(s.h.y, s.h.z)) <= 1e-5 || abs(dot(s.q, s.q) - 1.0) > 1e-3) { return 3u; }
  if (k == 0u) { if ((s.info & (1u << 29u)) != 0u && abs(s.tx) * s.h.z >= 0.999) { return 3u; } return 0u; }
  if (k == 1u) { return select(3u, 0u, s.tx > 1e-3 && s.tz > 1e-3); }
  if (k == 4u) { return select(3u, 1u, s.tx > 1e-3 && s.tz >= 0.0 && s.tz < 0.999); }
  if (k == 2u) { return select(3u, 2u, s.tx > 1e-3); }
  return 3u;
}
fn one(c: u32) -> vec4u { return select(vec4u(0), vec4u(1), vec4u(0, 1, 2, 3) == vec4u(c)); }
fn span() -> u32 { return min(SPAN, ((min(cnt[1], MAXV) + 255u) / 256u + 63u) & ~63u); }
var<workgroup> wa: array<vec4u, 64>;
fn scan(l: u32, v: vec4u) -> vec4u { //          
  wa[l] = v; workgroupBarrier();
  for (var d = 1u; d < 64u; d <<= 1u) { var x = wa[l]; if (l >= d) { x += wa[l - d]; } workgroupBarrier(); wa[l] = x; workgroupBarrier(); }
  let r = wa[l]; workgroupBarrier(); return r;
}
@compute @workgroup_size(64) fn sortCount(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) {
  let m = min(cnt[1], MAXV); let sp = span(); var c = vec4u(0);
  for (var k = l; k < min(sp, SPAN); k += 64u) { let i = w.x * sp + k; if (i >= m) { break; } c += one(groupOf(vis[lists[i]])); }
  let t = scan(l, c); if (l == 63u) { blk[w.x] = t; }
}
@compute @workgroup_size(64) fn sortPut(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) {
  let m = min(cnt[1], MAXV); let sp = span();
  var pre = vec4u(0); for (var k = l; k < w.x; k += 64u) { pre += blk[k]; }
  var o = scan(l, pre); wa[l] = o; workgroupBarrier(); o = wa[63]; workgroupBarrier();
  for (var k = 0u; k < SPAN; k += 64u) {
    let i = w.x * sp + k + l; if (k >= sp || w.x * sp + k >= m) { break; }
    var v = vec4u(0); var c = 0u; var id = 0u;
    if (i < m) { id = lists[i]; c = groupOf(vis[id]); v = one(c); }
    let r = scan(l, v); wa[l] = r; workgroupBarrier(); let t = wa[63]; workgroupBarrier();
    if (i < m) { outL[c * MAXV + (o + r - v)[c]] = id; }
    o += t;
  }
}`;
  const ARGS2 =
    `const NV = vec4u(36u, 84u, ${SHELL * 12 - 12}u, 36u);` +
    /* wgsl */ `
@group(0) @binding(0) var<storage, read> blk: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> args: array<vec4u>;
var<workgroup> wa: array<vec4u, 256>;
@compute @workgroup_size(256) fn args2(@builtin(local_invocation_index) l: u32) {
  wa[l] = blk[l]; workgroupBarrier();
  for (var d = 128u; d > 0u; d >>= 1u) { if (l < d) { wa[l] += wa[l + d]; } workgroupBarrier(); }
  if (l < 4u) { args[l] = vec4u(NV[l], wa[0][l], 0u, 0u); }
}`;
  //
  const MESH =
    HEAD +
    /* wgsl */ `
@group(0) @binding(2) var<storage, read> outL: array<u32>;
struct VX { k: u32, top: f32 }
//                                                           
fn ringVert(v: u32, N: u32) -> VX {
  let side = N * 6u;
  if (v < side) {
    var Q = array<u32, 6>(0u, 2u, 1u, 1u, 2u, 3u);
    let q = Q[v % 6u]; return VX((v / 6u + (q & 1u)) % N, f32(q >> 1u));
  }
  let w = v - side; let cap = (N - 2u) * 3u; let t = w % cap; let j = t % 3u;
  let top = w >= cap;
  var k = select(t / 3u + j, 0u, j == 0u);
  if (top && j > 0u) { k = t / 3u + 3u - j; }
  return VX(k, select(0.0, 1.0, top));
}
struct VO { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 }
const SPREAD = 4.0e-4; //                                                          
fn emitV(s: Solid, l: vec3f, id: u32, pull: bool) -> VO {
  var o: VO; o.p = F.vp * vec4f(s.c + qrot(s.q, l), 1.0); o.id = id;
  if (pull) { o.p.z *= 1.0 + SPREAD * f32(tieDepth(s, 0.5) & 255u) / 255.0; }
  return o;
}
fn poly(v: u32, i: u32, pull: bool) -> VO {
  let id = outL[i]; let s = vis[id]; let r = ringVert(v, 4u);
  var C = array<vec2f, 4>(vec2f(1, 1), vec2f(-1, 1), vec2f(-1, -1), vec2f(1, -1));
  let c = C[r.k]; var sc = vec2f(1);
  if (sKind(s) == 1u) { sc = mix(vec2f(1), vec2f(s.tx, s.tz), r.top); }
  else if ((s.info & (1u << 29u)) != 0u) { sc.x = 1.0 + s.tx * s.h.z * c.y; }
  return emitV(s, vec3f(c.x * sc.x, r.top * 2.0 - 1.0, c.y * sc.y) * s.h, id, pull);
}
fn prism(v: u32, i: u32, pull: bool) -> VO {
  let id = outL[MAXV + i]; let s = vis[id]; let r = ringVert(v, 8u);
  let e = 1.0 - s.tz; let q = r.k >> 1u; let odd = (r.k & 1u) != 0u;
  //                                             
  var c = select(vec2f(1.0, e), vec2f(e, 1.0), odd);
  if (q == 1u) { c = vec2f(-c.y, c.x); } else if (q == 2u) { c = -c; } else if (q == 3u) { c = vec2f(c.y, -c.x); }
  let sc = mix(1.0, s.tx, r.top);
  return emitV(s, vec3f(c.x * sc, r.top * 2.0 - 1.0, c.y * sc) * s.h, id, pull);
}
@vertex fn vsPoly(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO { return poly(v, i, false); }
@vertex fn vsPrism(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO { return prism(v, i, false); }
@vertex fn vsPolyB(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO { return poly(v, i, true); }
@vertex fn vsPrismB(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO { return prism(v, i, true); }
@fragment fn fsMesh(v: VO) -> @location(0) u32 { return v.id + 1u; }
`;
  const RASTER =
    MESH +
    /* wgsl */ `
struct RO { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32, @location(1) @interpolate(flat) tie: u32 }
fn shellV(s: Solid, l: vec3f, id: u32) -> RO {
  var o: RO; o.p = F.vp * vec4f(s.c + qrot(s.q, l), 1.0); o.id = id;
  o.tie = tieDepth(s, 0.5) & 255u; return o;
}
@vertex fn vsRound(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> RO {
  let id = outL[2u * MAXV + i]; let s = vis[id]; let r = ringVert(v, ${SHELL}u);
  let a = (f32(r.k) + 0.5) * ${((2 * Math.PI) / SHELL).toFixed(9)};
  let sc = mix(1.0, s.tx, r.top) * ${(1.002 / Math.cos(Math.PI / SHELL)).toFixed(7)};
  let e = s.h + 0.002;
  return shellV(s, vec3f(cos(a) * sc * e.x, (r.top * 2.0 - 1.0) * (e.y * 1.002), sin(a) * sc * e.z), id);
}
@vertex fn vsOther(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> RO {
  let id = outL[3u * MAXV + i]; let s = vis[id]; let r = ringVert(v, 4u);
  var C = array<vec2f, 4>(vec2f(1, 1), vec2f(-1, 1), vec2f(-1, -1), vec2f(1, -1));
  return shellV(s, vec3f(C[r.k].x, r.top * 2.0 - 1.0, C[r.k].y) * (solidExt(s) * 1.002 + 0.002), id);
}
struct FO { @location(0) id: u32, @builtin(frag_depth) d: f32 }
@fragment fn fsRay(v: RO) -> FO {
  let s = vis[v.id]; let iq = qinv(s.q);
  let h = hitSolid(s, qrot(iq, -s.c), qrot(iq, viewRay(v.p.xy)));
  if (h.t <= F.fwd.w) { discard; }
  return FO(v.id + 1u, bitcast<f32>((bitcast<u32>(F.fwd.w / h.t) & 0xffffff00u) | v.tie));
}
//                                                                             
@fragment fn fsCone(v: RO) -> FO {
  var s = vis[v.id]; let iq = qinv(s.q); s.info = 2u;
  let t = hitSolid(s, qrot(iq, -s.c), qrot(iq, viewRay(v.p.xy))).t;
  if (t <= F.fwd.w) { discard; }
  return FO(v.id + 1u, bitcast<f32>((bitcast<u32>(F.fwd.w / t) & 0xffffff00u) | v.tie));
}`;
  //
  //
  const EXACT = /* wgsl */ `
fn exactDepth(id: u32, rd: vec3f) -> u32 {
  let s = vis[id]; let iq = qinv(s.q);
  let t = hitSolid(s, qrot(iq, -s.c), qrot(iq, rd)).t;
  if (t <= F.fwd.w) { return 0u; }
  return tieDepth(s, F.fwd.w / t);
}`;
  const SETTLE =
    HEAD +
    EXACT +
    /* wgsl */ `
@group(0) @binding(2) var id0: texture_2d<u32>;
@group(0) @binding(3) var id1: texture_2d<u32>;
@group(0) @binding(4) var z0: texture_depth_2d;
@group(0) @binding(5) var<storage, read_write> zb: array<u32>;
@group(0) @binding(6) var<storage, read_write> ib: array<u32>;
@compute @workgroup_size(8, 8) fn settle(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let px = vec2i(g.xy); let b = textureLoad(id1, px, 0).x; if (b == 0u) { return; }
  let a = textureLoad(id0, px, 0).x; if (a == b || a == 0u) { return; }
  let rd = viewRay(vec2f(g.xy) + 0.5); let d = exactDepth(b - 1u, rd); let d0 = exactDepth(a - 1u, rd);
  if (d == 0u || d < d0 || (d == d0 && b > a)) { return; }
  let li = g.x + g.y * u32(F.res.x);
  if (ib[li] != 0u && zb[li] > d) { return; }
  ib[li] = b; zb[li] = max(d, bitcast<u32>(textureLoad(z0, px, 0)) + 1u);
}`;
  return { SORT, ARGS2, RASTER, SETTLE };
}

//
export async function prepareRaster(device) {
  if (!KNOWN.every((k) => COMMON.includes(k)) || COMMON.split('clipPlane(ro').length - 1 !== 23) return null;
  const { SORT, ARGS2, RASTER, SETTLE } = sources(COMMON, RAY, MAXV);
  const mod = (code, label) => device.createShaderModule({ code, label });
  const cp = (m, e) =>
    device.createComputePipelineAsync({ label: e, layout: 'auto', compute: { module: m, entryPoint: e } });
  const sm = mod(SORT, 'raster2.sort'),
    m = mod(RASTER, 'raster2');
  const rp = (vs, fs, cullMode) =>
    device.createRenderPipelineAsync({
      label: vs,
      layout: 'auto',
      vertex: { module: m, entryPoint: vs },
      fragment: { module: m, entryPoint: fs, targets: [{ format: 'r32uint' }] },
      primitive: { cullMode },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    });
  const [sort, put, args2, settle, ...P] = await Promise.all([
    cp(sm, 'sortCount'),
    cp(sm, 'sortPut'),
    cp(mod(ARGS2, 'args2'), 'args2'),
    cp(mod(SETTLE, 'settle'), 'settle'),
    rp('vsPoly', 'fsMesh', 'back'),
    rp('vsPrism', 'fsMesh', 'back'),
    rp('vsRound', 'fsCone', 'front'),
    rp('vsOther', 'fsRay', 'front'),
    rp('vsPolyB', 'fsMesh', 'back'),
    rp('vsPrismB', 'fsMesh', 'back'),
  ]);
  const bg = (p, l) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: l.flatMap((r, binding) =>
        r ? [{ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }] : [],
      ),
    });
  const open = (enc, idV, zV, keep) =>
    enc.beginRenderPass({
      label: keep ? 'raster:large' : 'raster:ties',
      colorAttachments: [{ view: idV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: {
        view: zV,
        depthClearValue: 0,
        depthLoadOp: 'clear',
        depthStoreOp: keep ? 'store' : 'discard',
      },
    });
  return (G, frameBuf) => {
    const mk = (size, usage = BU.STORAGE) => device.createBuffer({ size, usage });
    const outL = mk(NG * MAXV * 4),
      n = mk(4096),
      args = mk(64, BU.STORAGE | BU.INDIRECT);
    const sG = bg(sort, [G.vis, G.lists, G.cnt, null, n]),
      pG = bg(put, [G.vis, G.lists, G.cnt, outL, n]),
      aG = bg(args2, [n, args]),
      B = P.map((p) => bg(p, [frameBuf, G.vis, outL]));
    const draw = (p, i, k = i) => {
      p.setPipeline(P[k]);
      p.setBindGroup(0, B[k]);
      p.drawIndirect(args, i * 16);
    };
    let T = null;
    return (enc, t) => {
      if (T?.idV !== t.idV) {
        T?.own.forEach((x) => x.destroy());
        const TU = GPUTextureUsage,
          tex = (format, u = 0) => device.createTexture({ size: [t.w, t.h], format, usage: TU.RENDER_ATTACHMENT | u });
        const own = [tex('r32uint', TU.TEXTURE_BINDING), tex('depth32float')],
          [iv, zv] = own.map((x) => x.createView());
        T = { idV: t.idV, own, iv, zv, s: bg(settle, [frameBuf, G.vis, t.idV, iv, t.zV, t.zb, t.ib]) };
      }
      let c = enc.beginComputePass({ label: 'raster:sort' });
      c.setPipeline(sort);
      c.setBindGroup(0, sG);
      c.dispatchWorkgroups(256);
      c.setPipeline(put);
      c.setBindGroup(0, pG);
      c.dispatchWorkgroups(256);
      c.setPipeline(args2);
      c.setBindGroup(0, aG);
      c.dispatchWorkgroups(1);
      c.end();
      let p = open(enc, t.idV, t.zV, true);
      for (let i = 0; i < NG; i++) draw(p, i);
      p.end();
      p = open(enc, T.iv, T.zv, false);
      draw(p, 0, 4);
      draw(p, 1, 5);
      p.end();
      c = enc.beginComputePass({ label: 'raster:ties' });
      c.setPipeline(settle);
      c.setBindGroup(0, T.s);
      c.dispatchWorkgroups(Math.ceil(t.w / 8), Math.ceil(t.h / 8));
      c.end();
    };
  };
}
