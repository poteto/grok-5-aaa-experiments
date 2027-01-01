export const MAX_TILES = 1 << 18;

export const MAX_SPLATS = 1 << 20;
export const MAX_PUFFS = 1 << 15;

export const CORE_COMMON = /* wgsl */ `
struct CoreU {
  res: vec4f,     // w, h, px per meter at 1 m, list capacity
  lens: vec4f,    // focus, cocInf, maxCoc, lod scale
  mode: vec4f,    // x mode (0 flat, 2 two slabs, 3 stochastic reference), y filter width, z slab scale, w debug
  misc: vec4f,    // x puff w, y puff h, z frame, w share of exponential falloff in the coat
  tune: vec4f,    // x front decay, y back decay, z prior strength, w 1 = measure (shared G-buffer for the reference)
};
fn sN(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-14)); }
fn sLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rnd(s: u32) -> f32 { return hashUf(s); }
fn rnd3(s: u32) -> vec3f { let a = hashU(s); let b = hashU(a); let c = hashU(b); return vec3f(f32(a & 0xffffu), f32(b & 0xffffu), f32(c & 0xffffu)) / 65536.0; }

// classes: 0 fur, 1 foliage, 2 wood, 3 snow
const CL_FUR = 0u; const CL_LEAF = 1u; const CL_WOOD = 2u; const CL_SNOW = 3u;

struct Rec { a: vec4u, b: vec4u, c: vec4u };
// a: ax, ay, za, zb (f32 bits)
// b: delta(f16x2), radii px(f16x2), col.rg(f16x2), col.b + tau(f16x2)
// c: vel(f16x2), oct normal, (class 2b | caps 1b | round 5b | amb 8b | piece 4b | pieces-1 4b | log slab 8b), gain at B + prior (f16x2)
fn slabPack(s: f32) -> u32 { return u32(clamp(round((log2(max(s, 1e-4)) + 12.0) * 16.0), 0.0, 255.0)); }
fn slabOf(f: u32) -> f32 { return exp2(f32(f >> 24u) / 16.0 - 12.0); }
fn packN(n: vec3f) -> u32 { return pack2x16snorm(octEncode(n)); }
`;

export const EMIT_WGSL =
  CORE_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> cu: CoreU;
@group(1) @binding(1) var<storage, read_write> counter: array<atomic<u32>>;
@group(1) @binding(2) var<storage, read_write> list: array<Rec>;
@group(1) @binding(3) var<storage, read_write> puffs: array<vec4f>;
@group(1) @binding(4) var sceneZ: texture_depth_2d;

fn toPx(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * cu.res.xy; }
fn mPerPx(z: f32) -> f32 { return max(z, 0.05) / cu.res.z; }
fn defocus(z: f32) -> f32 { return min(cu.lens.z, abs(cu.lens.y * (z - cu.lens.x) / max(z, 1e-3))); }
// effective footprint in meters used to choose detail
fn lodFoot(z: f32) -> f32 { return mPerPx(z) * (1.0 + 0.35 * defocus(z)) * cu.lens.w; }
fn sceneDepthAt(p: vec2f) -> f32 {
  let q = vec2i(clamp(p, vec2f(0.0), cu.res.xy - 1.0));
  return linearDepth(textureLoad(sceneZ, q, 0));
}

struct Splat {
  a: vec3f, b: vec3f, ra: f32, rb: f32,
  col: vec3f, tau: f32,       // radiance, optical depth across the full cross-section
  vel: vec2f, n: vec3f,
  cls: u32, amb: f32, slab: f32, gainB: f32,
  prior: f32,                 // estimated optical depth of coat in front, from the generator
  caps: bool, round: f32,     // caps: extend rounded ends (blobs); round: cross shading of a cylinder
};

fn emit(s: Splat) {
  var pa = s.a; var pb = s.b;
  var ca = frame.viewProj * vec4f(pa, 1.0); var cb = frame.viewProj * vec4f(pb, 1.0);
  let zn = frame.camFwd.w * 2.0;
  if (ca.w < zn && cb.w < zn) { return; }
  if (ca.w < zn) { let t = (zn - ca.w) / (cb.w - ca.w); ca = mix(ca, cb, t); }
  else if (cb.w < zn) { let t = (zn - cb.w) / (ca.w - cb.w); cb = mix(cb, ca, t); }
  var A = toPx(ca); var B = toPx(cb);
  var ra = s.ra * cu.res.z / ca.w; var rb = s.rb * cu.res.z / cb.w;
  let rm = max(ra, rb) + 1.5;
  if (max(A.x, B.x) < -rm || max(A.y, B.y) < -rm || min(A.x, B.x) > cu.res.x + rm || min(A.y, B.y) > cu.res.y + rm) { return; }
  if (!(s.tau > 0.002)) { return; }
  var d = B - A;
  let L = length(d);
  let M = A + d * 0.5;
  let zmin = min(ca.w, cb.w);
  if (rm < 6.0 && L < 40.0) {
    if (zmin > sceneDepthAt(M) && ca.w > sceneDepthAt(A) && cb.w > sceneDepthAt(B)) { return; }
  }
  var tau = s.tau;
  // keep the raster loops bounded: trade width for density past the limit
  let lim = 14.0;
  if (ra > lim) { tau *= mix(1.0, ra / lim, 0.5); ra = lim; }
  if (rb > lim) { rb = lim; }
  var col = clamp(s.col, vec3f(0.0), vec3f(24.0));
  if (col.x != col.x || col.y != col.y) { return; }
  var za = ca.w; var zb = cb.w; var g = s.gainB;
  // one thread rasterizes one record, so long and wide splats are cut into pieces
  let wsum = ra + rb;
  var nseg = u32(clamp(ceil(max((L * (1.0 + max(ra, rb) * 0.5)) / 32.0, select(0.0, L * (wsum + 1.5) / 160.0, wsum > 3.0))), 1.0, 24.0));
  if (s.caps) { nseg = select(1u, u32(clamp(ceil((max(abs(d.x), abs(d.y)) + wsum * 0.85) * (wsum + 1.5) / 128.0), 1.0, 16.0)), wsum > 4.0); }
  let base = atomicAdd(&counter[0], nseg);
  if (base + nseg > ${MAX_SPLATS}u) { return; }
  let flags = s.cls | select(0u, 4u, s.caps) | (u32(saturate(s.round) * 31.0) << 3u) | (u32(saturate(s.amb) * 255.0) << 8u) | (slabPack(s.slab) << 24u);
  let vv = pack2x16float(s.vel); let nn = packN(s.n); let tt = min(tau, 6.0);
  for (var i = 0u; i < 24u; i++) {
    if (i >= nseg) { break; }
    var t0 = f32(i) / f32(nseg); var t1 = f32(i + 1u) / f32(nseg); var fl = flags;
    if (s.caps) { t0 = 0.0; t1 = 1.0; fl |= (i << 16u) | ((nseg - 1u) << 20u); }
    let p0 = A + d * t0;
    var r: Rec;
    r.a = bitcast<vec4u>(vec4f(p0, mix(za, zb, t0), mix(za, zb, t1)));
    let c0 = col * mix(1.0, g, t0);
    r.b = vec4u(pack2x16float(d * (t1 - t0)), pack2x16float(vec2f(mix(ra, rb, t0), mix(ra, rb, t1))), pack2x16float(c0.rg), pack2x16float(vec2f(c0.b, tt)));
    r.c = vec4u(vv, nn, fl, pack2x16float(vec2f(mix(1.0, g, t1) / max(mix(1.0, g, t0), 1e-3), s.prior * cu.tune.z)));
    list[base + i] = r;
  }
}

// soft participating-medium blob, drawn at reduced resolution
fn emitPuff(p: vec3f, radius: f32, col: vec3f, tau: f32) { putPuff(p, radius, col, tau, 1.0); }
// vapor: same medium, but its summed opacity saturates early so overlapping puffs never turn solid
fn emitVapor(p: vec3f, radius: f32, col: vec3f, tau: f32) { putPuff(p, radius, col, tau, -1.0); }
fn putPuff(p: vec3f, radius: f32, col: vec3f, tau: f32, kind: f32) {
  let c = frame.viewProj * vec4f(p, 1.0);
  if (c.w < 0.1 || !(tau > 0.0005)) { return; }
  let P = toPx(c); let r = radius * cu.res.z / c.w;
  if (P.x < -r || P.y < -r || P.x > cu.res.x + r || P.y > cu.res.y + r) { return; }
  if (c.w - radius > sceneDepthAt(P) && r < 8.0) { return; }
  let i = atomicAdd(&counter[1], 1u);
  if (i >= ${MAX_PUFFS}u) { return; }
  puffs[i * 2u] = vec4f(P, c.w, r * kind);
  puffs[i * 2u + 1u] = vec4f(min(col, vec3f(20.0)), tau);
}

fn velOf(p: vec3f, q: vec3f) -> vec2f { return velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(q, 1.0)); }
`;

const ZKEY = `// 12-bit reversed depth key: half of the codes go to a window around the focal plane, the rest are logarithmic.
fn zwin() -> vec2f { let f = max(cu.lens.x, 0.5); let w = clamp(f * 0.5, 0.4, 2.0); return vec2f(max(f - w, 0.1), f + w); }
fn zcode(z: f32) -> f32 {
  let w = zwin(); let zz = clamp(z, 0.05, 400.0);
  if (zz < w.x) { return log2(zz / 0.05) / log2(w.x / 0.05) * 1024.0; }
  if (zz < w.y) { return 1024.0 + (zz - w.x) / (w.y - w.x) * 2048.0; }
  return 3072.0 + log2(zz / w.y) / log2(400.0 / w.y) * 1022.0;
}
fn zkey(z: f32) -> u32 { return 4095u - u32(clamp(zcode(z), 0.0, 4094.0)); }
fn zval(k: u32) -> f32 {
  let w = zwin(); let c = 4095.0 - f32(k) + 0.5;
  if (c < 1024.0) { return 0.05 * pow(w.x / 0.05, c / 1024.0); }
  if (c < 3072.0) { return w.x + (c - 1024.0) / 2048.0 * (w.y - w.x); }
  return w.y * pow(400.0 / w.y, (c - 3072.0) / 1022.0);
}
`;
export const RASTER_WGSL =
  CORE_COMMON +
  ZKEY +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> cu: CoreU;
@group(1) @binding(1) var<storage, read> cnt: array<u32>;
@group(1) @binding(2) var<storage, read> list: array<Rec>;
@group(1) @binding(3) var<storage, read_write> anchor: array<atomic<u32>>;
@group(1) @binding(4) var<storage, read_write> acc: array<atomic<u32>>;
@group(1) @binding(5) var sceneZ: texture_depth_2d;

const WSC = 4096.0; const CSC = 2048.0;

fn NPX() -> u32 { return u32(cu.res.x) * u32(cu.res.y) * 8u; }
fn markTile(px: vec2i, W: u32) { let tm = NPX() / 8u * 10u + (u32(px.y) >> 3u) * ((W + 7u) / 8u) + (u32(px.x) >> 3u); if (atomicLoad(&acc[tm]) == 0u) { atomicStore(&acc[tm], 1u); } }
fn raster(id: u32, phase: u32) {
  let r = list[id];
  let a = bitcast<vec4f>(r.a);
  var d = unpack2x16float(r.b.x); let rad = unpack2x16float(r.b.y);
  let bt = unpack2x16float(r.b.w); let col = vec3f(unpack2x16float(r.b.z), bt.x); let tau = bt.y;
  let flags = r.c.z; let caps = (flags & 4u) != 0u; let rnd_s = f32((flags >> 3u) & 31u) / 31.0;
  let gB = unpack2x16float(r.c.w).x; let prior = unpack2x16float(r.c.w).y;
  var A = a.xy;
  let sw = abs(d.y) > abs(d.x);
  if (sw) { A = A.yx; d = d.yx; }
  var z0 = a.z; var z1 = a.w; var r0 = rad.x; var r1 = rad.y; var g0 = 1.0; var g1 = gB;
  if (d.x < 0.0) { A += d; d = -d; z0 = a.w; z1 = a.z; r0 = rad.y; r1 = rad.x; g0 = gB; g1 = 1.0; }
  var cover = tau;
  let sg = select(-1.0, select(-1.0, 1.0, (frame.view * vec4f(frame.sunDir.xyz, 0.0)).x > 0.0), sw);
  var dm = max(d.x, 1e-4);
  var slope = clamp(d.y / dm, -1.0, 1.0);
  if (caps || d.x < 0.75) {
    // a blob: stretch the span by the radii and keep total extinction
    let rm = 0.5 * (r0 + r1);
    let L = length(d);
    let eff = d.x;
    if (d.x < 1e-3) { slope = 0.0; }
    let add_ = max(rm * 0.85, 0.5 - eff * 0.5);
    let e = select(max(0.5 - eff * 0.5, 0.0), add_, caps);
    let span = eff + 2.0 * e;
    let want = select(eff, L / sqrt(1.0 + slope * slope) + 1.5708 * rm, caps);
    cover *= want / max(span, 1e-3);
    slope = clamp(slope, -1.0, 1.0);
    A -= vec2f(e, e * slope);
    dm = span;
  }
  let k = sqrt(1.0 + slope * slope);   // cross-section stretch on the minor axis
  let res = select(cu.res.xy, cu.res.yx, sw);
  let W = u32(cu.res.x); let near = frame.camFwd.w;
  var i0 = i32(floor(A.x)); var i1 = i32(floor(A.x + dm));
  let npc = i32((flags >> 20u) & 15u) + 1;
  if (npc > 1) { let pc = i32((flags >> 16u) & 15u); let tot = min(i1 - i0 + 1, 320); i1 = i0 + (tot * (pc + 1)) / npc - 1; i0 += (tot * pc) / npc; }
  i0 = max(i0, 0); i1 = min(i1, i32(res.x) - 1);
  let fw = cu.mode.y;
  let mode = cu.mode.x;
  let rmean = 0.5 * (r0 + r1); 
  let peak = 1.0 - exp(-cover);
  let myslab = slabOf(flags); let zw = zwin();
  let frameSeed = u32(cu.misc.z) * 104729u;
  let nI = min(i1 - i0 + 1, 200);
  let sh = hashU(r.a.x ^ (r.a.y * 31u) ^ r.b.z);
  for (var ii = 0; ii < nI; ii++) {
    let x = i0 + ii; let fx = f32(x);
    let along = min(fx + 1.0, A.x + dm) - max(fx, A.x);
    if (along <= 0.0) { continue; }
    let t = saturate((fx + 0.5 - A.x) / dm);
    let yc = A.y + (t * dm) * slope;
    var h = mix(r0, r1, t) * k;
    if (caps) { let u = t * 2.0 - 1.0; let cap = saturate(rmean * 0.85 / max(dm * 0.5, 1e-3)); let q = saturate((abs(u) - (1.0 - cap)) / max(cap, 1e-3)); h *= sqrt(max(1.0 - q * q, 0.15)) ; }
    let z = mix(z0, z1, t);
    if (phase == 0u) {
      let key = (zkey(z) << 20u) | id; let rz = near / z;
      // the core of the fiber anchors pixels; edges outside it fall to the tail
      let ha = max(h - 0.4, 0.0);
      let j0 = max(i32(floor(yc - ha)), 0); let j1 = min(i32(floor(yc + ha)), i32(res.y) - 1);
      for (var j = j0; j < j0 + 40; j++) {
        if (j > j1) { break; }
        let px = select(vec2i(x, j), vec2i(j, x), sw);
        if (rz < textureLoad(sceneZ, px, 0)) { continue; }
        let o = u32(px.y) * W + u32(px.x);
        if (atomicLoad(&anchor[o]) < key) { atomicMax(&anchor[o], key); }
      }
      continue;
    }
    // profile: box of half width h filtered by a tent-like kernel of half width fw
    let cg = col * mix(g0, g1, t); let rz = near / z;
    let slabz = myslab * cu.mode.z + z * 0.0002 + select(0.004 * z, 0.0, z > zw.x && z < zw.y);
    let j0 = max(i32(floor(yc - h - fw)), 0); let j1 = min(i32(floor(yc + h + fw)), i32(res.y) - 1);
    for (var j = j0; j < j0 + 44; j++) {
      if (j > j1) { break; }
      let off = f32(j) + 0.5 - yc;
      // overlap of the filtered pixel footprint with the slab
      let ov = min(off + fw, h) - max(off - fw, -h);
      if (ov <= 0.0) { continue; }
      let cv = ov / (2.0 * fw);
      let w = select(cv * cover, -log(1.0 - min(cv * peak, 0.995)), cover > 1.2) * along;
      if (w < 0.004) { continue; }
      let px = select(vec2i(x, j), vec2i(j, x), sw);
      if (rz < textureLoad(sceneZ, px, 0)) { continue; }
      let o = u32(px.y) * W + u32(px.x);
      var c = cg;
      if (rnd_s > 0.0 && h > 0.8) {
        let s = clamp(off / h, -1.0, 1.0) * sg;
        c *= 1.0 + rnd_s * (0.45 * s - 0.25 * s * s) * saturate(h - 0.8);
      }
      var dz = 0.0; var slab = 1.0;
      var anchored = false;
      if (mode < 2.5) {
        let key = atomicLoad(&anchor[o]);
        anchored = key != 0u;
        if (anchored) { dz = max(z - zval(key >> 20u), 0.0); slab = slabz; }
      }
      let q0 = o * 8u;
      let dith = rnd(o * 7919u + sh);
      if (mode > 2.5) {
        // reference: stochastic visibility with exact 32-bit depth, resolved in two further passes
        let uu = rnd(o * 7919u + sh * 31u + frameSeed);
        if (uu > exp(-w)) {
          let zk = ~bitcast<u32>(z * (1.0 + (rnd(sh) - 0.5) * 1e-5));
          if (phase == 1u) { atomicMax(&acc[q0], zk); markTile(px, W); }
          else if (atomicLoad(&acc[q0]) == zk) {
            if (phase == 3u) { atomicMax(&acc[q0 + 1u], id + 1u); }
            else if (atomicLoad(&acc[q0 + 1u]) == id + 1u) {
              atomicStore(&acc[q0 + 2u], pack2x16float(c.rg)); atomicStore(&acc[q0 + 3u], pack2x16float(vec2f(c.b, 1.0))); atomicStore(&acc[q0 + 4u], bitcast<u32>(z));
            }
          }
        }
        continue;
      }
      let wt = min(w, 6.0);
      if (!anchored) { markTile(px, W); }
      var kk = (1.0 - exp(-wt)) / wt; var back = false;
      if (mode > 1.5) {
        if (!anchored) { back = true; }
        else {
          // hidden: deep behind the anchor over nearby opaque surface, and buried by the generator's estimate
          if (prior > 2.5 && dz > slab && near / max(textureLoad(sceneZ, px, 0), 1e-9) - z < 0.4) { continue; }
          kk *= max(exp(-prior), 0.05);
          if (dz > slab) { back = true; kk *= max(exp(-cu.tune.y * (dz - slab) / slab), 0.02); }
          else { kk *= exp(-cu.tune.x * dz / slab); }
        }
      }
      let q = select(q0, q0 + 4u, back);
      let ww = wt * kk;
      atomicAdd(&acc[q], u32(c.r * ww * CSC + dith));
      atomicAdd(&acc[q + 1u], u32(c.g * ww * CSC + dith));
      atomicAdd(&acc[q + 2u], u32(c.b * ww * CSC + dith));
      atomicAdd(&acc[q + 3u], u32(ww * WSC + dith));
      atomicAdd(&acc[NPX() + select(0u, NPX() / 8u, back) + o], u32(wt * WSC + dith));
    }
  }
}

@compute @workgroup_size(64) fn depthPass(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let id = g.x + g.y * nw.x * 64u;
  if (id >= min(cnt[0], ${MAX_SPLATS}u)) { return; }
  raster(id, 0u);
}
@compute @workgroup_size(64) fn refPass2(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) { let id = g.x + g.y * nw.x * 64u; if (id < min(cnt[0], ${MAX_SPLATS}u)) { raster(id, 3u); } }
@compute @workgroup_size(64) fn refPass3(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) { let id = g.x + g.y * nw.x * 64u; if (id < min(cnt[0], ${MAX_SPLATS}u)) { raster(id, 4u); } }
@compute @workgroup_size(64) fn accumPass(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let id = g.x + g.y * nw.x * 64u;
  if (id >= min(cnt[0], ${MAX_SPLATS}u)) { return; }
  raster(id, 1u);
}
`;

export const ARGS_WGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> cnt: array<u32>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
@compute @workgroup_size(1) fn args0() {
  let n = min(cnt[0], ${MAX_SPLATS}u); let g = (n + 63u) / 64u;
  args[0] = min(g, 4096u); args[1] = (g + 4095u) / 4096u; args[2] = 1u;
  args[4] = 6u; args[5] = min(cnt[1], ${MAX_PUFFS}u); args[6] = 0u; args[7] = 0u;
}
@compute @workgroup_size(1) fn args1() { args[8] = 6u; args[9] = min(cnt[2], ${MAX_TILES}u); args[10] = 0u; args[11] = 0u; }`;

export const RESOLVE_WGSL =
  CORE_COMMON +
  ZKEY +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> cu: CoreU;
@group(1) @binding(1) var<storage, read_write> cnt: array<atomic<u32>>;
@group(1) @binding(2) var<storage, read> list: array<Rec>;
@group(1) @binding(3) var<storage, read_write> anchor: array<u32>;
@group(1) @binding(4) var<storage, read_write> acc: array<u32>;
@group(1) @binding(5) var<storage, read_write> tiles: array<u32>;
@group(1) @binding(6) var outC: texture_storage_2d<rgba16float, write>;
@group(1) @binding(7) var outA: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var outN: texture_storage_2d<rgba16float, write>;
@group(1) @binding(9) var outZ: texture_storage_2d<r32float, write>;
const WSC = 4096.0; const CSC = 2048.0;
var<workgroup> any1: atomic<u32>;
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let inside = f32(g.x) < cu.res.x && f32(g.y) < cu.res.y;
  let W = u32(cu.res.x); let near = frame.camFwd.w; let o = g.y * W + g.x;
  var key = 0u;
  if (inside) { key = anchor[o]; }
  let tm = W * u32(cu.res.y) * 10u + wg.y * ((W + 7u) / 8u) + wg.x;
  if (key != 0u) { atomicStore(&any1, 1u); }
  if (li == 0u && acc[tm] != 0u) { acc[tm] = 0u; atomicStore(&any1, 1u); }
  workgroupBarrier();
  if (atomicLoad(&any1) == 0u) { return; }
  if (li == 0u) { let t = atomicAdd(&cnt[2], 1u); if (t < ${MAX_TILES}u) { tiles[t] = wg.x | (wg.y << 16u); } }
  if (!inside) { return; }
  let q = o * 8u; let qi = W * u32(cu.res.y) * 8u + o;
  if (key != 0u) { anchor[o] = 0u; }
  var c: vec3f; var a: f32;
  if (cu.mode.x > 2.5) {
    let k2 = acc[q];
    if (k2 == 0u) { textureStore(outC, g.xy, vec4f(0.0)); return; }
    let zr = bitcast<f32>(acc[q + 4u]); let k3 = (zkey(zr) << 20u) | (acc[q + 1u] - 1u);
    c = vec3f(unpack2x16float(acc[q + 2u]), unpack2x16float(acc[q + 3u]).x); a = 1.0;
    if (cu.tune.w > 0.5) { if (key == 0u) { key = k3; } } else { key = k3; }
    for (var i = 0u; i < 5u; i++) { acc[q + i] = 0u; }
  } else {
    var v: array<f32, 8>;
    for (var i = 0u; i < 8u; i++) { let x = acc[q + i]; v[i] = f32(x); if (x != 0u) { acc[q + i] = 0u; } }
    let ti = acc[qi]; if (ti != 0u) { acc[qi] = 0u; }
    let tj = acc[qi + W * u32(cu.res.y)]; if (tj != 0u) { acc[qi + W * u32(cu.res.y)] = 0u; }
    let tf = f32(ti) / WSC; let tb = f32(tj) / WSC;
    if (tf + tb <= 0.0) { textureStore(outC, g.xy, vec4f(0.0)); return; }
    let cf = vec3f(v[0], v[1], v[2]) / (max(v[3], 1.0) / WSC * CSC);
    let cb = vec3f(v[4], v[5], v[6]) / (max(v[7], 1.0) / WSC * CSC);
    let af = 1.0 - exp(-tf); let ab = 1.0 - exp(-tb);
    a = af + (1.0 - af) * ab;
    c = (cf * af + cb * (1.0 - af) * ab) / max(a, 1e-5);
    // dense coat closes like a surface: blend in the linear falloff of non-exponential transmittance
    if (key != 0u && (list[key & 0xfffffu].c.z & 3u) == CL_FUR && cu.misc.w < 1.0) {
      let tt = tf + tb; a = 1.0 - mix(max(0.0, 1.0 - tt * 0.5), 1.0 - a, cu.misc.w);
    }
    if (cu.mode.w > 0.5) { c = vec3f(af, ab, tb * 0.2); }
  }
  let r = list[key & 0xfffffu];
  let f = r.c.z; let cls = f & 3u;
  let za = bitcast<f32>(r.a.z); let zb = bitcast<f32>(r.a.w);
  let z = clamp(zval(key >> 20u), min(za, zb), max(za, zb));
  if (key == 0u) { textureStore(outC, g.xy, vec4f(c, min(a, 0.32))); textureStore(outA, g.xy, vec4f(0.0, 0.0, 0.0, 0.5)); return; }
  textureStore(outC, g.xy, vec4f(c, a));
  textureStore(outZ, g.xy, vec4f(frame.camFwd.w / max(z, frame.camFwd.w)));
  textureStore(outA, g.xy, vec4f(unpack2x16float(r.c.x), 0.0, f32((f >> 8u) & 255u) / 255.0));
  var mc = 2.0; if (cls == 1u || cls == 2u) { mc = 0.6; } else if (cls == 3u) { mc = 1.0; }
  textureStore(outN, g.xy, vec4f(unpack2x16snorm(r.c.y), select(0.7, 0.8, cls == 0u), mc));
}`;

export const COMP_WGSL = (dual) =>
  (dual ? 'enable dual_source_blending;\n' : '') +
  CORE_COMMON +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> cu: CoreU;
@group(2) @binding(1) var tC: texture_2d<f32>;
@group(2) @binding(2) var tA: texture_2d<f32>;
@group(2) @binding(3) var tN: texture_2d<f32>;
@group(2) @binding(4) var tZ: texture_2d<f32>;
@group(2) @binding(5) var<storage, read> tiles: array<u32>;
// only the 8x8 tiles that hold splats are drawn
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let t = tiles[i];
  let k = vec2f(f32((0x32u >> v) & 1u), f32((0x2cu >> v) & 1u));
  let p = (vec2f(f32(t & 0xffffu), f32(t >> 16u)) + k) * 8.0 / cu.res.xy;
  return vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
${dual ? 'struct CO { @location(0) @blend_src(0) c: vec4f, @location(0) @blend_src(1) m: vec4f }; fn mkCO(c: vec4f, a: f32) -> CO { return CO(c, vec4f(a)); }' : 'struct CO { @location(0) c: vec4f }; fn mkCO(c: vec4f, a: f32) -> CO { return CO(vec4f(c.rgb, a)); }'}
@fragment fn fsCol(@builtin(position) fc: vec4f) -> CO {
  let p = vec2i(fc.xy); let c = textureLoad(tC, p, 0);
  if (c.a < 0.004) { discard; }
  let am = 0.02 + 0.96 * textureLoad(tA, p, 0).w;
  return mkCO(vec4f(c.rgb * c.a, am * c.a), c.a);
}
struct ZO { @location(0) v: vec2f, @location(1) n: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fsZ(@builtin(position) fc: vec4f) -> ZO {
  let p = vec2i(fc.xy);
  if (textureLoad(tC, p, 0).a < 0.33) { discard; }
  var o: ZO; o.v = textureLoad(tA, p, 0).xy; o.n = textureLoad(tN, p, 0); o.z = textureLoad(tZ, p, 0).x;
  return o;
}`;

export const PUFF_WGSL =
  CORE_COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> cu: CoreU;
@group(1) @binding(1) var<storage, read> puffs: array<vec4f>;
@group(1) @binding(2) var sceneZ: texture_depth_2d;
struct PO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) z: vec3f };
@vertex fn vsP(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> PO {
  var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1)); let k = q[min(v, 5u)];
  let p = puffs[i * 2u];
  var o: PO; let pr = abs(p.w); let s = p.xy + k * pr;
  o.pos = vec4f(s / cu.res.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  o.uv = k; o.c = puffs[i * 2u + 1u]; o.z = vec3f(p.z, pr / cu.res.z * p.z, step(p.w, 0.0));
  return o;
}
struct PF { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fsP(i: PO) -> PF {
  let r2 = dot(i.uv, i.uv);
  if (r2 >= 1.0) { discard; }
  let px = vec2i(min(i.pos.xy * (cu.res.xy / cu.misc.xy), cu.res.xy - 1.0));
  let sz = linearDepth(textureLoad(sceneZ, px, 0));
  let soft = saturate((sz - i.z.x) / max(i.z.y, 0.01) + 0.3);
  var g = (exp(-4.0 * r2) - 0.0183) * 1.0187;
  let tau = i.c.a * g * soft;
  var o: PF; o.a = vec4f(i.c.rgb * tau, tau); o.b = vec4f(tau * i.z.x * 0.05, tau * i.z.z, 0.0, 0.0);
  return o;
}`;

export const PUFFC_WGSL =
  CORE_COMMON +
  /* wgsl */ `
@group(2) @binding(1) var tP: texture_2d<f32>;
@group(2) @binding(2) var tZ: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.resolution.zw;
  let p = textureSampleLevel(tP, linearSmp, uv, 0.0);
  let zz = textureSampleLevel(tZ, linearSmp, uv, 0.0).xy;
  if (p.a < 1e-4) { discard; }
  let z = zz.x / p.a * 20.0;
  // faint edges pass nearly unchanged, dense overlaps level off
  let tv = min(zz.y, p.a); let tm = p.a - tv + 0.8 * (1.0 - exp(-tv * 1.25));
  let w = worldFromDepth(uv, frame.camFwd.w / max(z, 0.1));
  let a = (1.0 - exp(-tm)) * fogTransmittance(w);
  return vec4f(p.rgb / p.a * a, a);
}`;
