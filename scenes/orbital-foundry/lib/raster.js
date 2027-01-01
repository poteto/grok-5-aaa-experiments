import { COMMON } from './common.js';
import { MAXV } from './gen.js';

const RAY = /* wgsl */ `
fn viewRay(px: vec2f) -> vec3f { //                                        
  let ndc = vec2f(px.x * F.res.z * 2.0 - 1.0, 1.0 - px.y * F.res.w * 2.0) - F.jit.xy;
  return F.fwd.xyz + F.right.xyz * ndc.x * F.right.w + F.up.xyz * ndc.y * F.up.w;
}`;
export { RAY };

const SWHEAD =
  COMMON +
  RAY +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> vis: array<Solid>;
@group(0) @binding(2) var<storage, read> lists: array<u32>;
@group(0) @binding(3) var<storage, read> cnt: array<u32>;
@group(0) @binding(4) var<storage, read_write> zb: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> ib: array<atomic<u32>>;
fn raster(gi: u32, pass2: bool) {
  if (gi >= min(cnt[2], ${MAXV}u)) { return; }
  let id = lists[${MAXV}u + gi];
  let s = vis[id];
  let e = solidExt(s);
  let ax = qrot(s.q, vec3f(e.x, 0, 0)); let ay = qrot(s.q, vec3f(0, e.y, 0)); let az = qrot(s.q, vec3f(0, 0, e.z));
  let ext = abs(ax) + abs(ay) + abs(az);
  var lo = vec2f(1e9); var hi = vec2f(-1e9);
  let c4 = F.vp * vec4f(s.c, 1.0);
  let X4 = F.vp * vec4f(ax, 0.0); let Y4 = F.vp * vec4f(ay, 0.0); let Z4 = F.vp * vec4f(az, 0.0);
  for (var k = 0u; k < 8u; k++) {
    let sg = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32((k >> 2u) & 1u)) * 2.0 - 1.0;
    let p = c4 + X4 * sg.x + Y4 * sg.y + Z4 * sg.z;
    let n = p.xy / p.w; lo = min(lo, n); hi = max(hi, n);
  }
  let W = F.res.x; let H = F.res.y;
  let a = vec2f((lo.x * 0.5 + 0.5) * W, (0.5 - hi.y * 0.5) * H);
  let b = vec2f((hi.x * 0.5 + 0.5) * W, (0.5 - lo.y * 0.5) * H);
  let p0 = max(vec2i(ceil(a - 0.5)), vec2i(0));
  let p1 = min(min(vec2i(floor(b - 0.5)), vec2i(F.res.xy) - 1), p0 + 63);
  if (p1.x < p0.x || p1.y < p0.y) { return; }
  let iq = qinv(s.q);
  let ro = qrot(iq, -s.c);
  let d0 = qrot(iq, viewRay(vec2f(p0) + 0.5));
  let dx = qrot(iq, F.right.xyz * (2.0 * F.res.z * F.right.w));
  let dy = qrot(iq, -F.up.xyz * (2.0 * F.res.w * F.up.w));
  let Wi = i32(W);
  let zmax = bitcast<u32>(F.fwd.w / max(c4.w - length(e), F.fwd.w));
  for (var y = p0.y; y <= p1.y; y++) {
    let row = d0 + dy * f32(y - p0.y);
    for (var x = p0.x; x <= p1.x; x++) {
      let pix = u32(x + y * Wi);
      let cur = atomicLoad(&zb[pix]);
      if (!pass2 && cur > zmax) { continue; }
      if (pass2 && cur > zmax) { continue; }
      let h = hitSolid(s, ro, row + dx * f32(x - p0.x));
      if (h.t <= 0.0) { continue; }
      let d = tieDepth(s, F.fwd.w / h.t);
      if (pass2 || id == 0xffffffffu) { if (d == cur) { atomicMax(&ib[pix], id + 1u); } }
      else if (d > cur) { atomicMax(&zb[pix], d); }
    }
  }
}
@compute @workgroup_size(64) fn swDepth(@builtin(global_invocation_id) g: vec3u) { raster(g.x + g.y * 65535u * 64u, false); }
@compute @workgroup_size(64) fn swId(@builtin(global_invocation_id) g: vec3u) { raster(g.x + g.y * 65535u * 64u, true); }
`;
export const SW = SWHEAD;

//
export const ARGS = /* wgsl */ `
@group(0) @binding(0) var<storage, read> cnt: array<u32>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
struct P { level: u32, nroots: u32, mode: u32, pad: u32 }
@group(0) @binding(2) var<uniform> L: P;
fn disp(o: u32, n: u32) { let w = (n + 63u) / 64u; args[o] = min(w, 65535u); args[o + 1u] = max((w + 65534u) / 65535u, 1u); args[o + 2u] = 1u; }
@compute @workgroup_size(1) fn argsLevel() { disp(L.level * 4u, min(cnt[4u + L.level], ${MAXV >> 1}u)); }
@compute @workgroup_size(1) fn argsDraw() {
  let o = 128u;
  args[o] = 36u; args[o + 1u] = min(cnt[1], ${MAXV}u); args[o + 2u] = 0u; args[o + 3u] = 0u;
  disp(o + 4u, min(cnt[2], ${MAXV}u));
}`;

export const HW =
  COMMON +
  RAY +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> vis: array<Solid>;
@group(0) @binding(2) var<storage, read> lists: array<u32>;
struct VO { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 }
fn corner(v: u32) -> vec3f {
  var I = array<u32, 36>(0,2,1, 1,2,3,  4,5,6, 5,7,6,  0,1,4, 1,5,4,  2,6,3, 3,6,7,  0,4,2, 2,4,6,  1,3,5, 3,7,5);
  let k = I[v]; return vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32((k >> 2u) & 1u)) * 2.0 - 1.0;
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO {
  let id = lists[i]; let s = vis[id];
  var e = solidExt(s);
  e = e * 1.002 + 0.002;
  var o: VO; o.p = F.vp * vec4f(s.c + qrot(s.q, corner(v) * e), 1.0); o.id = id; return o;
}
struct FO { @location(0) id: u32, @builtin(frag_depth) d: f32 }
@fragment fn fs(v: VO) -> FO {
  let s = vis[v.id]; let iq = qinv(s.q);
  let h = hitSolid(s, qrot(iq, -s.c), qrot(iq, viewRay(v.p.xy)));
  if (h.t <= F.fwd.w) { discard; }
  return FO(v.id + 1u, bitcast<f32>(tieDepth(s, F.fwd.w / h.t)));
}
@fragment fn fsShadow(v: VO) -> @builtin(frag_depth) f32 {
  let s = vis[v.id]; let iq = qinv(s.q);
  let ndc = vec2f(v.p.x * F.res.z * 2.0 - 1.0, 1.0 - v.p.y * F.res.w * 2.0);
  let o = F.right.xyz * ndc.x * F.right.w + F.up.xyz * ndc.y * F.up.w;
  let h = hitSolid(s, qrot(iq, o - s.c), qrot(iq, F.fwd.xyz));
  if (h.t <= 0.0) { discard; }
  return clamp(h.t / F.fwd.w, 0.0, 1.0);
}
`;

//
export const OCC =
  COMMON +
  RAY +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> occ: array<Solid>;
struct VO { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VO {
  var I = array<u32, 36>(0,2,1, 1,2,3,  4,5,6, 5,7,6,  0,1,4, 1,5,4,  2,6,3, 3,6,7,  0,4,2, 2,4,6,  1,3,5, 3,7,5);
  let k = I[v]; let c = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32((k >> 2u) & 1u)) * 2.0 - 1.0;
  let s = occ[i]; var o: VO; o.p = F.vp * vec4f(s.c - F.cam.xyz + qrot(s.q, c * solidExt(s)), 1.0); o.id = i; return o;
}
@fragment fn fs(v: VO) -> @builtin(frag_depth) f32 {
  var s = occ[v.id]; s.h *= 0.97; let iq = qinv(s.q);
  let h = hitSolid(s, qrot(iq, F.cam.xyz - s.c), qrot(iq, viewRay(v.p.xy * 4.0)));
  if (h.t <= F.fwd.w) { discard; }
  return F.fwd.w / h.t;
}`;
export const OCCHZ =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var src: texture_depth_2d;
@group(0) @binding(2) var dst: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn hz(@builtin(global_invocation_id) g: vec3u) {
  let dim = textureDimensions(dst); if (any(g.xy >= dim)) { return; }
  let sd = vec2i(textureDimensions(src)) - 1; var m = 1e9;
  for (var j = -1; j <= 4; j++) { for (var i = -1; i <= 4; i++) { m = min(m, textureLoad(src, clamp(vec2i(g.xy) * 4 + vec2i(i, j), vec2i(0), sd), 0)); } }
  textureStore(dst, g.xy, vec4f(select(F.fwd.w / max(m, 1e-9), 1e9, m <= 0.0)));
}`;
