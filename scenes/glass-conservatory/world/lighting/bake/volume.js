import { VCH } from './voxelize.js';

export const VOX_WGSL = /* wgsl */ `
struct VoxU {
  vmin: vec4f,
  dims: vec4u,
  p0: vec4f,
  p1: vec4f,
};

@group(0) @binding(0) var<uniform> VU: VoxU;
`;

export const RESOLVE_WGSL =
  VOX_WGSL +
  /* wgsl */ `
@group(0) @binding(1) var<storage, read> vacc: array<u32>;
@group(0) @binding(2) var<storage, read_write> vox: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> brick: array<atomic<u32>>;

fn acc(vi: u32, c: u32) -> f32 { return f32(vacc[vi * ${VCH}u + c]) / VU.p0.x; }

fn mask(vi: u32, a: u32) -> vec2u { return vec2u(vacc[vi * ${VCH}u + 24u + a * 2u], vacc[vi * ${VCH}u + 25u + a * 2u]); }
fn mcount(m: vec2u) -> f32 { return f32(countOneBits(m.x) + countOneBits(m.y)) / 64.0; }
fn vidx(q: vec3i) -> u32 { return u32(q.x) + VU.dims.x * (u32(q.y) + VU.dims.y * u32(q.z)); }
fn hasMask(q: vec3i, a: u32) -> bool {
  if (any(q < vec3i(0)) || any(q >= vec3i(VU.dims.xyz))) { return false; }
  return any(mask(vidx(q), a) != vec2u(0u));
}

fn oneSide(vi: u32, a: u32) -> f32 {
  let fa = VU.vmin.w * VU.vmin.w; return max(acc(vi, a * 2u), acc(vi, a * 2u + 1u)) / fa;
}

fn runTau(g: vec3i, a: u32, own: vec2u) -> f32 {
  let vi0 = vidx(g);
  var u = own; var sum = mcount(own);
  var area = min(oneSide(vi0, a), mcount(own)); var solid = oneSide(vi0, a) > 0.97;
  for (var s = -1; s <= 1; s += 2) {
    var q = g; var gap = 0;
    for (var k = 0; k < 6; k++) {
      q[a] += s;
      if (!hasMask(q, a)) { gap++; if (gap > 1) { break; } continue; }
      gap = 0;
      let qi = vidx(q);
      let m = mask(qi, a);
      u |= m; sum += mcount(m);
      area += min(oneSide(qi, a), mcount(m)); solid = solid || oneSide(qi, a) > 0.97;
    }
  }
  let fill = select(clamp(area / max(sum, 1e-6), 0.0, 1.0), 1.0, solid);
  let cu = mcount(u) * fill;
  return covToTau(cu) * mcount(own) / max(sum, 1e-6);
}

fn covToTau(c: f32) -> f32 {
  if (c >= 0.97) { return 60.0; }
  return min(-log(1.0 - c), 60.0);
}

@compute @workgroup_size(4, 4, 4) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= VU.dims.xyz)) { return; }
  let vi = g.x + VU.dims.x * (g.y + VU.dims.y * g.z);
  let fa = VU.vmin.w * VU.vmin.w;
  var eop: vec3f; var nsum: vec3f; var otot = 0.0;
  for (var a = 0u; a < 3u; a++) {
    let p = acc(vi, a * 2u) / fa; let n = acc(vi, a * 2u + 1u) / fa;
    let c = max(p, n) + 0.25 * min(p, n);
    eop[a] = covToTau(c);
    let m = mask(vi, a);
    if (any(m != vec2u(0u))) {
      eop[a] = min(runTau(vec3i(g), a, m), eop[a]);
    }
    nsum[a] = p - n;
    otot += p + n;
  }
  let ef = vec3f(acc(vi, 6u), acc(vi, 7u), acc(vi, 8u)) / fa;
  let w = acc(vi, 12u);
  let alb = select(vec3f(0.0), vec3f(acc(vi, 9u), acc(vi, 10u), acc(vi, 11u)) / w, w > 0.0);
  let fw = acc(vi, 16u);
  let ftr = select(vec3f(0.0), vec3f(acc(vi, 13u), acc(vi, 14u), acc(vi, 15u)) / fw, fw > 0.0);
  let gw = acc(vi, 23u);
  let gax = min(vec3f(acc(vi, 17u), acc(vi, 18u), acc(vi, 19u)) / fa, vec3f(8.0));
  let gsum = (gax.x + gax.y + gax.z);
  let gtint = select(vec3f(1.0), vec3f(acc(vi, 20u), acc(vi, 21u), acc(vi, 22u)) / gw, gw > 0.0);
  let nl = length(nsum);
  let coh = select(0.0, clamp(nl / max(otot, 1e-6), 0.0, 1.0), otot > 0.0);
  let nrm = select(vec3f(0.0, 1.0, 0.0), nsum / nl, nl > 1e-6);
  let ffrac = select(0.0, fw / max(w, 1e-9), w > 0.0);
  var o0: vec4u; var o1: vec4u;
  let efc = min(ef, vec3f(30.0));
  o0.x = pack2x16float(eop.xy);
  o0.y = pack2x16float(vec2f(eop.z, efc.x));
  o0.z = pack2x16float(efc.yz);
  o0.w = pack2x16float(gax.xy);
  o1.x = pack4x8unorm(vec4f(alb, coh));
  o1.y = pack4x8snorm(vec4f(nrm, ffrac * 2.0 - 1.0));
  o1.z = pack4x8unorm(vec4f(ftr, gtint.g));
  o1.w = pack4x8unorm(vec4f(gtint.r, gtint.b, sqrt(gax.z / 8.0), 0.0));
  let occupied = (eop.x + eop.y + eop.z + efc.x + efc.y + efc.z + gsum) > 1e-5;
  if (!occupied) { o0 = vec4u(0u); o1 = vec4u(0u); }
  vox[vi * 2u] = o0; vox[vi * 2u + 1u] = o1;
  if (occupied) {
    let b = g / ${4}u;
    let bd = (VU.dims.xyz + 3u) / 4u;
    atomicOr(&brick[b.x + bd.x * (b.y + bd.y * b.z)], 1u);
  }
}
`;
