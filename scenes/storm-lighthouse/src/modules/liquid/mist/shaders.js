export const KNOBS = [
  'strength',
  'bright',
  'amb',
  'key',
  'fwd',
  'g',
  'shade',
  'floor',
  'wisp',
  'erode',
  'stretch',
  'scale',
  'warp',
  'fine',
  'drops',
  'dropA',
  'dropS',
  'cap',
  'sat',
  'knee',
  'young',
  'steps',
  'lean',
  'glow',
  'front',
  'soft',
  'depthS',
  'rem',
];
const U = /* wgsl */ `
struct Uni { lo: vec4f, dim: vec4f, tm: vec4f, enc: vec4f, wind: vec4f, blo: vec4f, bhi: vec4f, n: vec4u, k: array<vec4f, ${KNOBS.length / 4}> };
${KNOBS.map((k, i) => `fn K_${k}() -> f32 { return u.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
fn toUVW(p: vec3f) -> vec3f { return (p - u.lo.xyz) * u.dim.w / u.dim.xyz; }
`;

export const LIGHT =
  '\n// #include gilair\n' +
  U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> G: array<u32>;
@group(1) @binding(2) var oA: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var oB: texture_storage_3d<rgba16float, write>;
fn cell(c: vec3i) -> vec3f {
  let d = vec3i(u.dim.xyz);
  if (any(c < vec3i(0)) || any(c >= d)) { return vec3f(0.0, -1.0, 0.0); }
  let i = u32(c.x + d.x * (c.y + d.y * c.z)); let nv = u.n.x;
  let a = unpack4x8unorm(G[u.n.y * nv + i]); let b = unpack4x8unorm(G[u.n.z * nv + i]);
  let sa = a.x * a.x; let sb = b.x * b.x;
  let wa = (1.0 - u.tm.x) * (sa + 1e-4 * step(0.001, a.y)); let wb = u.tm.x * (sb + 1e-4 * step(0.001, b.y));
  let age = select(-1.0, (a.y * wa + b.y * wb) / max(wa + wb, 1e-9), wa + wb > 1e-9);
  return vec3f(mix(sa, sb, u.tm.x) * u.enc.x, age, mix(a.z * a.z, b.z * b.z, u.tm.x) * u.enc.y);
}
fn dens(p: vec3f) -> f32 { let c = cell(vec3i(floor((p - u.lo.xyz) * u.dim.w))); return c.x + 0.5 * c.z; }
fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p + vec3f(0, 0.5, 0), 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p) * step(0.5, frame.keyDir.w); }
  var s = textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0015);
  if (lookOn()) { s *= lookKeyPool(p); }
  return mix(0.25, 1.0, s) * sunGate(p) * step(0.5, frame.keyDir.w);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let c = vec3i(gid); if (any(gid >= vec3u(u.dim.xyz))) { return; }
  let s = cell(c);
  let k = K_strength() * u.enc.w;
  //
  let pc = u.lo.xyz + (vec3f(c) + 0.5) * u.lo.w;
  if (any(pc < u.blo.xyz - 2.0 * u.lo.w) || any(pc > u.bhi.xyz + 2.0 * u.lo.w)) { textureStore(oA, c, vec4f(0.0)); textureStore(oB, c, vec4f(0.0)); return; }
  let p = u.lo.xyz + (vec3f(c) + 0.5) * u.lo.w;
  let L = frame.keyDir.xyz;
  var tk = 0.0; var ts = 0.0; var dist = 0.0;
  for (var i = 0; i < 8; i++) { let st = u.lo.w * (1.0 + 0.35 * f32(i)); dist += st; tk += dens(p + L * dist) * st; }
  for (var i = 1; i <= 6; i++) { let st = u.lo.w * 1.6; ts += dens(p + vec3f(0.0, st * f32(i), 0.0)) * st; }
  tk *= k * K_shade(); ts *= k * K_shade();
  let V = normalize(p - frame.camPos.xyz);
  let mu = dot(V, L);
  var amb = ambientDiffuse(vec3f(0, 1, 0));
  if (lookOn()) { amb += lookSkyFill(vec3f(0, 1, 0)) * 0.5; }
  let sky = K_floor() + (1.0 - K_floor()) * exp(-ts);
  var gm = vec2f(1.0); if (gairOn()) { gm = gairMist(p); }
  var col = amb * sky * K_amb() * gm.x;
  //
  var acc = 0.0; var ea = 1.0; var ca = 1.0; var g = K_g();
  for (var o = 0; o < 4; o++) {
    let ph = mix(phaseHG(mu, g), phaseHG(mu, -0.15), 0.15);
    acc += ca * exp(-tk * ea) * (min(ph, 1.2) * K_fwd() + 0.03);
    ea *= 0.5; ca *= 0.6; g *= 0.5;
  }
  col += frame.keyColor.rgb * keyVis(p) * acc * K_key() * gm.y;
  if (frame.flashPos.w > 0.0) { let fl = flashLight(p); col += frame.flashColor.rgb * (0.25 * min(fl.w, 4.0)) * INV_PI * (0.4 + 0.6 * sky); }
  if (frame.beamOrigin.w > 0.0) { for (var b = 0; b < 2; b++) { let bl = beamLight(b, p); if (bl.w > 0.0) { col += frame.beamColor.rgb * bl.w * INV_PI * 0.6; } } }
  col = mix(vec3f(luminance(col)), col, K_sat()) * K_bright();
  let l = luminance(col); let kn = K_knee(); if (l > kn) { col *= (kn + (l - kn) / (1.0 + (l - kn) / kn)) / l; }
  let fg = sceneFog(p); col = col * fg.a + fg.rgb;
  let age = max(s.y, 0.0) * u.enc.z;
  let young = mix(K_young(), 1.0, smoothstep(0.1, 1.0, age));
  textureStore(oA, c, vec4f(col, saturate(age / 3.0)));
  textureStore(oB, c, vec4f(s.x * young * k, s.z * K_drops() * k, exp(-ts), 0.0));
}`;

const FS =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
`;

export const MARCH =
  FS +
  /* wgsl */ `
@group(2) @binding(1) var tA: texture_3d<f32>;
@group(2) @binding(2) var tB: texture_3d<f32>;
fn sn(v: f32) -> f32 { return (v - 0.5) * 11.0; }
fn sw(v: f32) -> f32 { return (v - 0.48) * 8.5; }
fn wispN(p: vec3f, age: f32) -> vec2f {
  let t = u.tm.y;
  let q = p - vec3f(u.wind.x, -1.2, u.wind.y) * t;
  let d = u.wind.zw;
  let a = dot(q.xz, d) - p.y * K_lean(); let b = dot(q.xz, vec2f(-d.y, d.x));
  let sc = K_scale();
  let st = mix(1.2, K_stretch(), smoothstep(0.0, 0.7, age));
  let r = vec3f(a / (sc * st), q.y / sc, b / (sc * K_depthS()));
  let w1 = volNoise(r * 0.55 + vec3f(0.13, 0.71 + t * 0.012, 0.29));
  let wv = vec3f(sn(w1.a), sw(w1.g), sw(w1.b));
  let n1 = volNoise(r + wv * vec3f(0.05, 0.06, 0.05) * K_warp());
  let m1 = sn(n1.a) * 0.9 + sw(n1.g) * 0.4;
  let n2 = volNoise(r * vec3f(2.0, 2.6, 2.0) + vec3f(m1 * 0.03 + 0.31, wv.y * 0.03 + t * 0.015, 0.53));
  let m2 = sn(n2.a) * 0.9 + sw(n2.b) * 0.4;
  return vec2f((m1 + m2 * K_fine() * (1.0 - 0.3 * age)) * 0.85, wv.x);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * u.blo.w * frame.resolution.zw;
  let rd = viewRay(uv); let ro = frame.camPos.xyz;
  let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5));
  let ta = (u.blo.xyz - ro) * inv; let tb = (u.bhi.xyz - ro) * inv;
  let tn = min(ta, tb); let tf = max(ta, tb);
  let ip = min(vec2i(uv * frame.resolution.xy), vec2i(frame.resolution.xy) - 1);
  let zs = linearDepth(textureLoad(sceneDepthCopy, ip, 0)) / max(dot(rd, frame.camFwd.xyz), 0.1);
  let t0 = max(max(tn.x, max(tn.y, tn.z)), 0.0); let t1 = min(min(tf.x, min(tf.y, tf.z)), zs);
  if (t1 <= t0) { return vec4f(0.0); }
  let n = i32(clamp(K_steps(), 8.0, 48.0));
  let dt = max((t1 - t0) / f32(n), 0.8);
  let j = ign(fc.xy, frame.params.x);
  var T = 1.0; var C = vec3f(0.0);
  let t = u.tm.y;
  for (var i = 0; i < 48; i++) {
    if (i >= n || T < 0.04) { break; }
    let tt = t0 + (f32(i) + j) * dt; if (tt > t1) { break; }
    let p = ro + rd * tt; let w = toUVW(p);
    let B = textureSampleLevel(tB, sampClamp, w, 0.0);
    if (B.x + B.y < 0.0008) { continue; }
    let A = textureSampleLevel(tA, sampClamp, w, 0.0);
    let age = saturate(A.w);
    var sig = 0.0; var lit = 1.0;
    if (B.x > 0.0005) {
      let nn = wispN(p, age);
      let rf = u.bhi.w * max(K_strength(), 0.05);
      let d = B.x / rf;
      let edge = 1.0 - smoothstep(0.3, 2.5, d);
      let kv = K_wisp() * (0.7 + 0.6 * edge);
      var v = max(d * exp(clamp(nn.x * kv, -2.5, 1.5) - 0.3 * kv * kv) - K_erode() * (0.6 + 1.2 * age + 0.8 * saturate((t - u.tm.z - 1.3) / 1.4)), 0.0);
      v *= mix(1.0, mix(0.55, 1.4, smoothstep(-1.2, 1.2, nn.y)), K_rem() * age);
      sig = 1.2 * v / (1.0 + 0.15 * v) * rf;
      lit = 1.0 + 0.16 * clamp(nn.x, -1.5, 1.5) * K_glow();
    }
    if (B.y > 0.0005) {
      let q = p - vec3f(u.wind.x * 0.6, -8.0, u.wind.y * 0.6) * t;
      let cn = volNoise(vec3f((q.x + q.y * 0.4) / 22.0, q.y / 90.0, q.z / 22.0));
      let cn2 = volNoise(vec3f((q.x + q.y * 0.4) / 8.0, q.y / 40.0, q.z / 8.0) + 0.4);
      sig += B.y * exp(clamp(sn(cn.a) * 1.0 + sn(cn2.a) * 0.5 - 0.5, -3.0, 1.2));
    }
    sig *= smoothstep(0.0, K_soft(), zs - tt);
    let a = 1.0 - exp(-sig * dt);
    C += T * a * A.rgb * lit;
    T *= 1.0 - a;
  }
  var al = 1.0 - T;
  if (al < 1e-4) { return vec4f(0.0); }
  let cp = min(K_cap(), 0.99); let kn = cp * 0.7;
  let al2 = select(kn + (cp - kn) * (1.0 - exp(-(al - kn) / (cp - kn))), al, al < kn);
  return vec4f(C / al * al2, al2);
}`;

export const COMP = (back) =>
  FS +
  /* wgsl */ `
@group(2) @binding(1) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.resolution.zw; let o = 0.75 / vec2f(textureDimensions(src));
  let c = 0.25 * (textureSampleLevel(src, sampClamp, uv + o, 0.0) + textureSampleLevel(src, sampClamp, uv - o, 0.0)
    + textureSampleLevel(src, sampClamp, uv + vec2f(o.x, -o.y), 0.0) + textureSampleLevel(src, sampClamp, uv + vec2f(-o.x, o.y), 0.0));
  if (c.a < 0.002) { discard; }
  let share = clamp(${back ? '(1.0 - K_front())' : 'K_front()'}, 0.0, 1.0);
  let a2 = 1.0 - pow(max(1.0 - c.a, 1e-3), share);
  return c * (a2 / max(c.a, 1e-4));
}`;

export const DROPS =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> D: array<vec4f>;
@group(2) @binding(2) var tA: texture_3d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec3f, @location(1) @interpolate(flat) c: vec4f };
fn rnd3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 4243u))) / 4294967295.0; }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let ch = u.n.w; let i = ii / ch; let j = ii % ch;
  let P = D[i * 3u]; let W = D[i * 3u + 1u]; let E = D[i * 3u + 2u];
  let h = rnd3(i, j); let h2 = rnd3(i, j + 977u);
  let a = u.tm.y - P.w - h.x * 0.35;
  if (a <= 0.0 || a >= W.w) { return o; }
  let tau = E.w * (0.85 + 0.3 * h.y);
  let ex = exp(-a / tau); let e = tau * (1.0 - ex);
  let air = E.xyz * vec3f(1.0, 0.85 + 0.3 * h.y, 1.0);
  var p = P.xyz + air * a + (W.xyz - air) * e;
  let v = air + (W.xyz - air) * ex;
  p += (h2 - 0.5) * vec3f(2.6, 2.4, 2.6) * (0.6 + 0.9 * a) * K_dropS();
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz); if (z < 2.0) { return o; }
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let r = 0.03 + 0.05 * h.z * h.z;
  let rr = max(r, pm * 0.7);
  let vd = normalize(p - frame.camPos.xyz);
  let tv = v - vd * dot(v, vd); let tl = length(tv);
  var ax = select(frame.camUp.xyz, tv / max(tl, 1e-3), tl > 0.1); ax = normalize(ax + cross(vd, ax) * (h.z - 0.5) * 0.4); let sd = cross(vd, ax);
  let hl = rr + tl * (0.006 + 0.016 * h2.x * h2.x);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let A = textureSampleLevel(tA, sampClamp, toUVW(p), 0.0);
  if (A.r + A.g < 1e-3) { o.pos = vec4f(2, 2, 2, 1); return o; }
  let fade = smoothstep(u.tm.z, u.tm.z + u.tm.w, u.tm.y) * smoothstep(0.1, 0.6, a) * (1.0 - smoothstep(W.w * 0.5, W.w, a));
  let cov = (r * r + r * (hl - rr)) / (rr * hl);
  o.c = vec4f(A.rgb * 1.1, min(0.35, cov * 1.2 * K_dropA() * K_strength() * u.enc.w) * fade);
  o.q = vec3f(q, z);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  let f = saturate(1.0 - dot(i.q.xy, i.q.xy)) * saturate((d - i.q.z - 1.0) / 8.0);
  let a = f * i.c.w; if (a < 0.002) { discard; }
  return vec4f(i.c.rgb * a, a);
}`;
