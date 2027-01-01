export const MAXP = 2;
export const RREF = 0.02;
export const NK = 36;
export const G = [64, 56, 64];
export const LG = [32, 28, 32];
export const GV = 6,
  PV = 9,
  KV = 4;

export const NOISE = /* wgsl */ `
@group(0) @binding(0) var rfxOut: texture_storage_3d<rgba8unorm, write>;
fn rfxH(c: vec3i, per: i32, s: u32) -> vec3f {
  let w = vec3u(((c % per) + per) % per);
  var v = w.x * 1973u + w.y * 9277u + w.z * 26699u + s * 104729u;
  v = (v ^ 61u) ^ (v >> 16u); v *= 9u; v ^= v >> 4u; v *= 0x27d4eb2du; v ^= v >> 15u;
  var a = v * 747796405u + 2891336453u; a = ((a >> ((a >> 28u) + 4u)) ^ a) * 277803737u; a ^= a >> 22u;
  var b = a * 747796405u + 2891336453u; b = ((b >> ((b >> 28u) + 4u)) ^ b) * 277803737u; b ^= b >> 22u;
  return vec3f(f32(v & 0xffffu), f32(a & 0xffffu), f32(b & 0xffffu)) / 65535.0;
}
fn rfxG(p: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var acc = array<f32, 8>();
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    acc[k] = dot(normalize(rfxH(i + o, per, s) * 2.0 - 1.0 + 1e-3), f - vec3f(o));
  }
  return mix(mix(mix(acc[0], acc[1], u.x), mix(acc[2], acc[3], u.x), u.y), mix(mix(acc[4], acc[5], u.x), mix(acc[6], acc[7], u.x), u.y), u.z) * 1.5;
}
fn rfxW(p: vec3f, per: i32, s: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); var d = 9.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z); let c = vec3f(o) + rfxH(i + o, per, s) - f; d = min(d, dot(c, c));
  } } }
  return saturate(1.0 - sqrt(d));
}
fn rfxF(p: vec3f, per: i32, s: u32) -> f32 {
  return rfxG(p, per, s) * 0.57 + rfxG(p * 2.0, per * 2, s + 1u) * 0.29 + rfxG(p * 4.0, per * 4, s + 2u) * 0.14;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = f32(textureDimensions(rfxOut).x);
  let q = (vec3f(id) + 0.5) / n;
  // r billows, g finer billows, b and a smooth warp fields
  let w1 = rfxW(q * 4.0, 4, 3u) * 0.6 + rfxW(q * 8.0, 8, 4u) * 0.28 + rfxW(q * 16.0, 16, 5u) * 0.12;
  let f1 = rfxF(q * 4.0, 4, 11u);
  let r = saturate(0.5 + (w1 - 0.42) * 1.5 + f1 * 0.7);
  let w2 = rfxW(q * 6.0, 6, 21u) * 0.65 + rfxW(q * 12.0, 12, 22u) * 0.35;
  let g = saturate(0.5 + (w2 - 0.42) * 1.6 + rfxF(q * 6.0, 6, 23u) * 0.6);
  let b = saturate(0.5 + rfxF(q * 3.0, 3, 31u) * 1.3);
  let a = saturate(0.5 + rfxF(q * 3.0, 3, 41u) * 1.3);
  textureStore(rfxOut, id, vec4f(r, g, b, a));
}`;

export const HEAD = /* wgsl */ `
struct RfxP {
  lo: vec4f,    // box min, extinction per metre at unit depth
  ex: vec4f,    // box size, segment count
  rect: vec4f,  // screen rect (ndc)
  c: vec4f,     // centre, age (s)
  ax: vec4f,    // flow axis, seed
  k: vec4f,     // ground y, steps, noise scale, size
  k2: vec4f,    // warp, erosion, veil, fine detail
  k3: vec4f,    // drift of the carried detail, flow rate
  k4: vec4f,    // sun direction, self-shadow scale
  P: array<vec4f, ${NK * KV}>,
};
struct RfxU { g: array<vec4f, ${GV}>, p: array<RfxP, ${MAXP}> };
@group(2) @binding(0) var<uniform> rfxU: RfxU;
const RFXG = vec3f(${G.join('.0, ')}.0);
const RFXL = vec3f(${LG.join('.0, ')}.0);
fn rfxLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rfxCell(t: vec3f, n: vec3f, i: u32) -> vec3f {
  return (clamp(t * n, vec3f(0.5), n - 0.5) + vec3f(0.0, 0.0, f32(i) * n.z)) / (n * vec3f(1.0, 1.0, ${MAXP}.0));
}
`;

export const BUILD = /* wgsl */ `
@group(2) @binding(1) var rfxN: texture_3d<f32>;
@group(2) @binding(2) var rfxDst: texture_storage_3d<rgba16float, write>;
fn rfxNz(m: vec3f) -> vec4f { return textureSampleLevel(rfxN, repeatSmp, m, 0.0); }
@compute @workgroup_size(4, 4, 4) fn rfxBuild(@builtin(global_invocation_id) id: vec3u) {
  let gz = u32(RFXG.z); let i = id.z / gz;
  let cell = vec3u(id.x, id.y, id.z % gz);
  let t = (vec3f(cell) + 0.5) / RFXG;
  let p0 = rfxU.p[i].lo.xyz + t * rfxU.p[i].ex.xyz;
  let n = min(u32(rfxU.p[i].ex.w), ${NK}u);
  let ns = rfxU.p[i].k.z; let S = rfxU.p[i].k.w; let seed = rfxU.p[i].ax.w;
  let ax = rfxU.p[i].ax.xyz;
  let sd = normalize(cross(ax, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-4, 0.0, 0.0)); let upv = cross(sd, ax);
  let rel = p0 - rfxU.p[i].k3.xyz;
  let m0 = vec3f(dot(rel, ax) * 0.7, dot(rel, upv), dot(rel, sd)) * ns + vec3f(seed, seed * 0.37, seed * 0.71);
  let w1 = rfxNz(m0 * 0.45);
  let w2 = rfxNz(m0 * 0.45 + vec3f(0.31, 0.57, 0.13));
  let wv = clamp((vec3f(w1.b, w1.a, w2.b) - 0.5) * 3.2, vec3f(-1.2), vec3f(1.2));
  let wW = ax * wv.x * 0.6 + upv * wv.y * 0.7 + sd * wv.z;
  let warpA = rfxU.p[i].k2.x;
  let rref = ${RREF} * S;
  var body = 0.0; var env = 0.0; var wisp = 0.0;
  var ws = 0.0; var ag = 0.0; var rad = 0.0; var out_ = vec3f(0.0); var mt = 0.0;
  for (var j = 0u; j < n; j++) {
    let A = rfxU.p[i].P[j * 4u]; let B = rfxU.p[i].P[j * 4u + 1u]; let C = rfxU.p[i].P[j * 4u + 2u]; let D = rfxU.p[i].P[j * 4u + 3u];
    let rm = max(A.w, B.w);
    let ab = B.xyz - A.xyz;
    // the jet leaves clean and wanders more as it ages
    let p = p0 + wW * rm * warpA * (0.15 + 0.8 * smoothstep(0.0, 0.6, C.z));
    let h = saturate(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-10));
    var v = p - (A.xyz + ab * h);
    let r = mix(A.w, B.w, h);
    // wide far parcels do not spill back toward the nostrils
    let back = min(dot(v, ax), 0.0);
    v += ax * back * select(1.2, 0.0, D.x > 0.5);
    let q2 = dot(v, v) / (r * r);
    if (q2 < 5.0) {
      let cut = 1.0 - smoothstep(3.0, 5.0, q2);
      let f = exp(-q2 * 1.6) * cut;
      let c = mix(C.x, C.y, h);
      let sig = f * c * (rref / r);
      if (D.x > 0.5) { wisp = max(wisp, sig); }
      else { body = max(body, sig); env = max(env, f); }
      let m = exp(-q2 * 0.8) * cut * (c + 0.02) * select(1.0, 0.3, D.x > 0.5);
      ws += m; ag += m * mix(C.z, C.w, h); rad += m * r; out_ += m * v / r; mt += m * mix(D.z, D.w, h);
    }
  }
  var o = vec4f(0.0);
  if (ws > 1e-6 && body + wisp > 2e-3) {
    let iw = 1.0 / ws; ag *= iw; rad *= iw; out_ *= iw; mt *= iw;
    let lc = vec3f(dot(out_, ax), dot(out_, upv), dot(out_, sd));
    // detail is tied to the moment the air left, so it flows out along the jet and opens with the cone
    let fl = rfxU.p[i].k3.w;
    let cr2 = lc.yz * mix(0.14, rad * ns * 0.8, 0.5);
    let m = vec3f(-mt * fl, cr2) + m0 * 0.5 + vec3f(seed, seed * 0.37, seed * 0.71) + wv * (0.05 + 0.15 * ag);
    let nz = rfxNz(m);
    let nz2 = rfxNz(m * vec3f(1.7, 2.4, 2.4) + vec3f(0.5, 0.2, 0.7) + wv * 0.1);
    let big = saturate((nz.r - 0.5) * 2.4 + 0.5);
    let fine = saturate((nz2.g - 0.5) * 2.4 + 0.5);
    let det = big * 0.6 + fine * 0.4;
    let face = dot(out_, rfxU.p[i].k4.xyz) * 0.8 + out_.y * 0.5;
    let crisp = saturate((0.4 + face * 0.8) * (1.0 - smoothstep(0.2, 0.8, ag)));
    // subtract detail: the core at the nostrils survives, farther out the jet opens into strands and gaps
    let ero = rfxU.p[i].k2.y * mix(0.2, 1.2, smoothstep(0.08, 0.65, ag));
    let x = env * 1.25 - ero * (1.0 - det) - 0.03;
    let soft = mix(1.1, 0.6, crisp);
    let keep = saturate(x / soft);
    let inner = mix(1.3, mix(0.35, 1.3, det), smoothstep(0.1, 0.4, ag));
    var s = body * keep * inner;
    let veil = rfxU.p[i].k2.z * (1.0 - crisp) * smoothstep(0.35, 0.7, nz.b);
    s = max(s, body * veil * 1.5 * (0.4 + det));
    s += wisp * (1.0 - 0.7 * env) * saturate(1.4 * (fine * 0.5 + big * 0.5) - 0.2 * ag);
    s *= smoothstep(0.0, 0.03, p0.y - rfxU.p[i].k.x);
    let edge = min(t, 1.0 - t);
    s *= smoothstep(0.0, 0.06, min(edge.x, min(edge.y, edge.z)));
    o = vec4f(s * rfxU.p[i].lo.w, ag, crisp, mt);
  }
  textureStore(rfxDst, id, o);
}`;

const DENS = /* wgsl */ `
@group(2) @binding(1) var rfxD: texture_3d<f32>;
fn rfxDens(i: u32, t: vec3f) -> vec4f {
  if (any(t < vec3f(0.0)) || any(t > vec3f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(rfxD, linearSmp, rfxCell(t, RFXG, i), 0.0);
}
`;

export const light = (has, rl) =>
  has
    ? /* wgsl */ `
fn rfxVis(p: vec3f) -> f32 { return flSunVisW(p, 0.03); }
fn rfxSun(p: vec3f) -> vec3f {
  var c = flSunColor();
  ${rl ? 'if (flP(92).x > 0.0) { c *= flP(94).rgb * flP(103).y; }' : ''}
  let g = flP(28).rgb; if (g.x > 0.0) { c *= g; }
  return c;
}
fn rfxAmb(p: vec3f, n: vec3f) -> vec3f {
  var c = flAmbient(p, n, 1.0);
  ${rl ? 'if (flP(92).x > 0.0) { c *= flP(95).rgb * flP(103).y; }' : ''}
  let g = flP(29).rgb; if (g.x > 0.0) { c *= g; }
  return c;
}
fn rfxAir(p: vec3f) -> vec4f { let v = p - frame.camPos.xyz; let d = max(length(v), 1e-3); let a = flAirNearAt(frame.camPos.xyz, v / d, d); return vec4f(a.L, a.T.g); }
fn rfxRef() -> f32 { return flP(46).z * 1.25${rl ? ' * select(1.0, flP(103).y, flP(92).x > 0.0)' : ''}; }
fn rfxHue() -> vec4f { return flP(49); }
`
    : /* wgsl */ `
fn rfxVis(p: vec3f) -> f32 { return sunShadowCheap(p); }
fn rfxSun(p: vec3f) -> vec3f { return frame.sunColor.rgb; }
fn rfxAmb(p: vec3f, n: vec3f) -> vec3f { return skyIrradiance(n); }
fn rfxAir(p: vec3f) -> vec4f { let T = fogTransmittance(p); return vec4f(skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T), T); }
fn rfxRef() -> f32 { let y = max(frame.sunDir.y, 0.06); return rfxLum(frame.sunColor.rgb) * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI * 1.06 + rfxLum(skyIrradiance(vec3f(0.0, 1.0, 0.0))) * 1.15; }
fn rfxHue() -> vec4f { return vec4f(1.0, 1.0, 1.0, 0.0); }
`;

export const LIGHT =
  DENS +
  /* wgsl */ `
@group(2) @binding(2) var rfxLDst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn rfxLight(@builtin(global_invocation_id) id: vec3u) {
  let gz = u32(RFXL.z); let i = id.z / gz;
  let cell = vec3u(id.x, id.y, id.z % gz);
  let t = (vec3f(cell) + 0.5) / RFXL;
  let ex = rfxU.p[i].ex.xyz;
  let L = frame.sunDir.xyz / ex;
  var len = rfxU.p[i].k.w * 0.005;
  var od = 0.0; var s = 0.0;
  for (var k = 0; k < 12; k++) {
    od += rfxDens(i, t + L * (s + len * 0.5)).x * len * exp(-s / (rfxU.g[3].z * rfxU.p[i].k.w)); s += len; len *= 1.22;
  }
  var up = 0.0; s = 0.0; len = rfxU.p[i].k.w * 0.008;
  for (var k = 0; k < 5; k++) {
    up += rfxDens(i, t + vec3f(0.0, (s + len * 0.5) / ex.y, 0.0)).x * len; s += len; len *= 1.4;
  }
  let p = rfxU.p[i].lo.xyz + t * ex;
  textureStore(rfxLDst, id, vec4f(min(od, 30.0), min(up, 30.0), rfxVis(p), 0.0));
}`;

export const MARCH =
  DENS +
  /* wgsl */ `
@group(2) @binding(2) var rfxL: texture_3d<f32>;
@group(2) @binding(3) var rfxZ: texture_depth_2d;
@group(2) @binding(4) var rfxN: texture_3d<f32>;
struct RfxV {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) id: u32,
  @location(1) @interpolate(flat) sun: vec4f,
  @location(2) @interpolate(flat) sky: vec4f,
  @location(3) @interpolate(flat) gnd: vec4f,
  @location(4) @interpolate(flat) air: vec4f,
  @location(5) @interpolate(flat) ph: vec4f,
};
// droplets: a forward lobe over a broad shoulder, with a little back scatter
fn rfxPhase(c: f32, g: f32) -> f32 { return 0.5 * phaseHG(c, g) + 0.38 * phaseHG(c, g * 0.45) + 0.12 * phaseHG(c, -0.3 * g / 0.7); }
@vertex fn rfxVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RfxV {
  var o: RfxV;
  let r = rfxU.p[ii].rect;
  o.pos = vec4f(mix(r.xy, r.zw, vec2f(f32(vi & 1u), f32(vi >> 1u))), 0.5, 1.0); o.id = ii;
  let c = rfxU.p[ii].c.xyz;
  let cs = dot(normalize(c - frame.camPos.xyz), frame.sunDir.xyz);
  let g = rfxU.g[1].x; let ms = rfxU.g[1].z;
  let E = rfxSun(c);
  let el = max(rfxLum(E), 1e-4);
  let ref_ = max(rfxRef(), 1e-3);
  var ph = vec4f(rfxPhase(cs, g), rfxPhase(cs, g * 0.5), rfxPhase(cs, g * 0.25), rfxPhase(cs, g * 0.12)) * el / ref_ * rfxU.g[4].x;
  // hold the forward peak below the range where highlights flatten
  let pk = ph.x + ms * (ph.y + ms * (ph.z + ms * ph.w)); let cap = rfxU.g[1].w;
  ph *= 1.0 / sqrt(1.0 + (pk / cap) * (pk / cap));
  o.ph = ph * ref_ * rfxU.g[0].y;
  // the sun's own hue, eased toward the hue sunlit snow takes in this scene
  var hue = E / el;
  let H = rfxHue();
  hue = mix(hue, select(vec3f(1.0), H.rgb, H.w > 0.0), rfxU.g[4].y);
  o.sun = vec4f(max(hue, vec3f(0.0)), ref_);
  o.sky = vec4f(rfxAmb(c, vec3f(0.0, 1.0, 0.0)) * rfxU.g[0].z, 0.0);
  o.gnd = vec4f(rfxAmb(c, vec3f(0.0, -1.0, 0.0)) * rfxU.g[0].z, 0.0);
  o.air = rfxAir(c);
  return o;
}
@fragment fn rfxFs(i: RfxV) -> @location(0) vec4f {
  let id = i.id;
  let uv = i.pos.xy * rfxU.g[2].zw;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let ray = (vec4f(ndc.x / frame.proj[0][0], ndc.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz;
  let rl = length(ray); let rd = ray / rl; let ro = frame.camPos.xyz;
  let dim = vec2i(textureDimensions(rfxZ));
  let z = linearDepth(textureLoad(rfxZ, clamp(vec2i(uv * vec2f(dim)), vec2i(0), dim - 1), 0));
  let sceneT = z * rl;
  let lo = rfxU.p[id].lo.xyz; let ex = rfxU.p[id].ex.xyz;
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (lo - ro) * inv; let tb = (lo + ex - ro) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); let t1 = min(min(tf.x, min(tf.y, tf.z)), sceneT + 0.006);
  if (t1 <= t0) { discard; }
  let n = i32(clamp(rfxU.p[id].k.y, 4.0, 64.0));
  let dt = (t1 - t0) / f32(n);
  let j = 0.5 + (ign(i.pos.xy) - 0.5) * rfxU.g[3].x;
  let shK = rfxU.g[0].w; let ms = rfxU.g[1].z; let S = rfxU.p[id].k.w; let soft = 0.012 * S;
  let unit = max(rfxU.p[id].lo.w, 1e-3);
  let ax = rfxU.p[id].ax.xyz; let sd = normalize(cross(ax, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-4, 0.0, 0.0)); let upv = cross(sd, ax);
  let seed = rfxU.p[id].ax.w; let fineK = rfxU.p[id].k2.w; let ns = rfxU.p[id].k.z * 3.1;
  let near = frame.sunDir.xyz * 0.008 * S / ex;
  let amb0 = mix(i.gnd.rgb, i.sky.rgb, rfxU.g[4].z);
  var T = 1.0; var acc = vec3f(0.0);
  for (var s = 0; s < n; s++) {
    let t = t0 + (f32(s) + j) * dt;
    let p = ro + rd * t;
    let q = (p - lo) / ex;
    let D = textureSampleLevel(rfxD, linearSmp, rfxCell(q, RFXG, id), 0.0);
    var sig = D.x * saturate((sceneT + 0.006 - t) / soft);
    if (sig < 0.03) { continue; }
    let thick = saturate(D.x / unit * 1.5);
    if (fineK > 0.0) {
      // strands finer than the grid, carried with the flow; they tear the fringe and only texture the core
      let rel = p - rfxU.p[id].k3.xyz;
      let m = vec3f(dot(rel, ax) * 0.55, dot(rel, upv), dot(rel, sd)) * ns + vec3f(seed * 1.3, seed * 0.7, seed * 0.3);
      let nz = textureSampleLevel(rfxN, repeatSmp, m, 0.0);
      let f = saturate((nz.g * 0.6 + nz.r * 0.4 - 0.5) * 2.6 + 0.5);
      let k = fineK * mix(1.0, 0.6, thick) * (0.35 + 1.0 * saturate(D.y * 1.6));
      sig *= max(mix(1.0, 0.15 + 1.7 * f, k), 0.0);
    }
    let Lt = textureSampleLevel(rfxL, linearSmp, rfxCell(q, RFXL, id), 0.0);
    let od = (Lt.x + rfxDens(id, q + near).x * 0.008 * S * rfxU.g[4].w) * shK * rfxU.p[id].k4.w;
    // multiple scattering octaves; later ones count more where the vapour is thick
    let m1 = ms * (0.3 + 0.7 * thick);
    let sc = i.ph.x * exp(-od) + m1 * (i.ph.y * exp(-od * 0.6) + ms * (i.ph.z * exp(-od * 0.35) + ms * i.ph.w * exp(-od * 0.2)));
    let vis = mix(rfxU.g[1].y, 1.0, Lt.z);
    let ao = mix(0.7, 1.0, exp(-Lt.y * 1.2));
    let L = (i.sun.rgb * sc * vis + amb0 * ao) * 0.98;
    let a = 1.0 - exp(-sig * dt);
    acc += T * a * L; T *= 1.0 - a;
    if (T < 0.02) { break; }
  }
  let al = 1.0 - T;
  if (al < 0.002) { discard; }
  // long sight lines through the stream roll off, so the vapour never turns solid
  let kn = rfxU.g[3].y;
  let tau = -log(max(T, 0.02));
  let tau2 = select(tau, kn + (tau - kn) / (1.0 + (tau - kn) / (kn * 0.8)), tau > kn);
  let a2 = 1.0 - exp(-tau2);
  return vec4f((acc / al * i.air.a + i.air.rgb) * a2, a2);
}`;

export const OVER = /* wgsl */ `
@group(0) @binding(0) var rfxT: texture_2d<f32>;
@group(0) @binding(1) var rfxS: sampler;
struct RfxO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn rfxOvs(@builtin(vertex_index) i: u32) -> RfxO {
  var o: RfxO; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
struct RfxF { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn rfxOfs(i: RfxO) -> RfxF { var o: RfxF; o.c = textureSampleLevel(rfxT, rfxS, i.uv, 0.0); o.v = vec2f(0.0); return o; }
`;
