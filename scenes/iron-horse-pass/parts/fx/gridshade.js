import { fields } from './fields.js';
export const HDR = `
struct Dom { o: vec4f, ax: vec4f, ay: vec4f, az: vec4f, size: vec4f, dims: vec4f, cam: vec4f, alb: vec4f, flow: vec4f, tune: vec4f, invVP: mat4x4f, res: vec4f, misc: vec4f, k: vec4f, k2: vec4f, vp: mat4x4f, pvp: mat4x4f, vel: vec4f };
// o.w count; ax.w kind(0 steam 1 dust); size.w scale; dims.w ; cam.w pixel angle; flow.xyz offset w freq; tune: amb, sun, jitter, steps
fn dens(v: vec4f) -> f32 { return v.y * max(v.x, 0.0); }
fn toW(g: Dom, l: vec3f) -> vec3f { return g.o.xyz + g.ax.xyz * l.x + g.ay.xyz * l.y + g.az.xyz * l.z; }
fn toL(g: Dom, v: vec3f) -> vec3f { return vec3f(dot(v, g.ax.xyz), dot(v, g.ay.xyz), dot(v, g.az.xyz)); }
`;
export const CULL =
  HDR +
  `
@group(0) @binding(0) var<uniform> G: Dom;
@group(0) @binding(1) var<storage, read> P: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> MK: array<vec2u>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let bd = vec3u(G.dims.xyz) / 8u; if (any(id >= bd)) { return; }
  let bs = G.size.xyz / vec3f(bd); let c = (vec3f(id) + 0.5) * bs; let h = bs * 0.5;
  var m = vec2u(0u); let n = min(u32(G.o.w), 64u);
  for (var i = 0u; i < 64u; i++) {
    if (i >= n) { break; }
    let b = i * 16u; let o = P[b].xyz; let X = P[b + 1u].xyz; let Y = P[b + 2u].xyz; let Z = P[b + 3u].xyz;
    let r = c - o; let l = vec3f(dot(r, X), dot(r, Y), dot(r, Z));
    let e = vec3f(dot(abs(X), h), dot(abs(Y), h), dot(abs(Z), h));
    if (all(l + e > P[b + 4u].xyz) && all(l - e < P[b + 5u].xyz)) { if (i < 32u) { m.x |= 1u << i; } else { m.y |= 1u << (i - 32u); } }
  }
  MK[(id.z * bd.y + id.y) * bd.x + id.x] = m;
}`;
export const fill = () =>
  HDR +
  `
@group(0) @binding(0) var<uniform> G: Dom;
@group(0) @binding(1) var<storage, read> P: array<vec4f>;
@group(0) @binding(2) var<storage, read> MK: array<vec2u>;
@group(0) @binding(3) var NZ: texture_3d<f32>;
@group(0) @binding(4) var SR: sampler;
@group(0) @binding(5) var OUT: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var SIMT: texture_3d<f32>;
@group(0) @binding(7) var SLN: sampler;
${fields()}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dm = vec3u(G.dims.xyz); let bd = dm / 8u; let bi = id / 8u;
  var m = MK[(bi.z * bd.y + bi.y) * bd.x + bi.x];
  var acc = vec4f(-0.3, 0.0, 0.0, 0.0);
  if ((m.x | m.y) != 0u) {
    let vs = G.size.xyz / G.dims.xyz; VX = max(vs.x, max(vs.y, vs.z));
    let l = (vec3f(id) + 0.5) * vs;
    var ws = 0.0; var gsum = 0.0; var zsum = 0.0; var sm = 0.0; var pos = 0.0;
    for (var it = 0; it < 24; it++) {
      var i: u32;
      if (m.x != 0u) { i = firstTrailingBit(m.x); m.x &= m.x - 1u; } else if (m.y != 0u) { i = 32u + firstTrailingBit(m.y); m.y &= m.y - 1u; } else { break; }
      BASE = i * 16u;
      let o = P[BASE]; let X = P[BASE + 1u]; let Y = P[BASE + 2u]; let Z = P[BASE + 3u].xyz;
      let r = l - o.xyz; let p = vec3f(dot(r, X.xyz), dot(r, Y.xyz), dot(r, Z));
      let lo = P[BASE + 4u]; let hi = P[BASE + 5u].xyz;
      if (any(p < lo.xyz) || any(p > hi)) { continue; }
      SD = X.w; AGE = Y.w; A = P[BASE + 6u]; B = P[BASE + 7u]; C = P[BASE + 8u]; D = P[BASE + 9u]; E = P[BASE + 10u]; F = P[BASE + 11u];
      var v: vec4f;
      v = evalF(i32(o.w), p);
      let ed = min(p - lo.xyz, hi - p) / (hi - lo.xyz);
      v.x = mix(min(v.x, -0.3), v.x, smoothstep(0.0, 0.06, min(ed.x, min(ed.y, ed.z))));
      v.y *= lo.w;
      let w = exp2(clamp(v.x, -0.3, 1.5) * 5.0);
      ws += w; gsum += w * v.y; zsum += w * v.z;
      acc.x = max(acc.x, v.x); pos += max(v.x, 0.0);
      sm += v.w;
    }
    if (ws > 0.0) { let c = select(acc.x, acc.x + 0.5 * (pos - acc.x), acc.x > 0.0); acc = vec4f(c, max(gsum / ws, 0.01), zsum / ws, min(sm, 2.0)); }
    let edge = min(vec3f(id), G.dims.xyz - 1.0 - vec3f(id));
    acc.x -= (1.0 - saturate(min(edge.x, min(edge.y, edge.z)) / 2.0)) * 2.0;
  }
  textureStore(OUT, id, acc);
}`;
export const LIGHT = (hasApply) =>
  HDR +
  `
@group(1) @binding(0) var<uniform> fxG: Dom;
@group(1) @binding(1) var fxV: texture_3d<f32>;
@group(1) @binding(2) var fxO: texture_storage_3d<rgba16float, write>;
fn fxD(uvw: vec3f) -> vec4f { if (any(uvw < vec3f(0.0)) || any(uvw > vec3f(1.0))) { return vec4f(0.0); } return textureSampleLevel(fxV, sLin, uvw, 0.0); }
fn fxHG(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.566 * k * sqrt(k)); }
@compute @workgroup_size(4, 4, 4) fn fxMain(@builtin(global_invocation_id) id: vec3u) {
  let dm = vec3f(textureDimensions(fxO));
  // a 2x1x1 target takes the fog at the centre of the domain
  if (dm.y < 1.5) {
  if (id.x > 1u || id.y > 0u || id.z > 0u) { return; }
  let w = toW(fxG, fxG.size.xyz * 0.5); let dv = w - frame.camPos.xyz; let t = max(length(dv), 1e-3);
  let o = frame.camPos.xyz; let d = dv / t; let F = fogInt(o, d, t, 4, 0.5);
  let tr = ${hasApply ? 'fogApply(vec3f(1.0), F, o, d, t) - F.rgb' : 'vec3f(F.a)'};
  textureStore(fxO, vec3u(id.x, 0u, 0u), vec4f(select(F.rgb, tr, id.x == 1u), 1.0));
  return;
  }
  let uvw = (vec3f(id) + 0.5) / dm;
  let v = fxD(uvw);
  if (v.y <= 0.0) { textureStore(fxO, id, vec4f(0.0)); return; }
  let inv = 1.0 / fxG.size.xyz; let w = toW(fxG, uvw * fxG.size.xyz);
  let ls = toL(fxG, frame.sunDir.xyz) * inv; let lu = vec3f(0.0, inv.y, 0.0);
  let sc = fxG.misc.y;
  var tau = 0.0; var ds = 0.1 * sc; var s = 0.0;
  for (var i = 0; i < 6; i++) {
    s += ds * 1.15; let q = fxD(uvw + ls * (s - ds * 0.57)); tau += dens(q) * ds * 1.15; ds *= 1.7;
  }
  var up = 0.0; s = 0.0; ds = 0.15 * sc;
  for (var i = 0; i < 3; i++) { s += ds; let q = fxD(uvw + lu * s); up += dens(q) * ds; ds *= 2.2; }
  var vis = sunVisVolume(w);
  if (fxG.alb.w < -0.5 && fxG.alb.w > -1.5) {
    // dust puffs: blur the comb of shadows cast by the timbers
    let o1 = fxG.ax.xyz * 0.9; let o2 = fxG.az.xyz * 0.9;
    vis = (vis + sunVisVolume(w + o1) + sunVisVolume(w - o1) + sunVisVolume(w + o2) + sunVisVolume(w - o2) + sunVisVolume(w + o1 * 0.5 + vec3f(0.0, 0.6, 0.0))) / 6.0;
  }
  vis *= sunAtt(w);
  let F = field(w + vec3f(0.0, 0.3, 0.0));
  let ambU = fieldE(F, vec3f(0, 1, 0)); let ambM = fieldM(F);
  let rd = normalize(w - fxG.cam.xyz); let cs = dot(rd, frame.sunDir.xyz);
  let E = frame.sunE.rgb * vis * fxG.tune.y;
  let ph = mix(fxHG(cs, 0.5), fxHG(cs, -0.3), 0.4);
  let t1 = exp(-tau * 0.8);
  let L = fxG.alb.rgb * (E * 3.1416 * (ph * t1 + 0.05 * exp(-tau * 0.3)) + (mix(ambM, ambU, 0.4)) * exp(-up * 0.3) * fxG.tune.x);
  textureStore(fxO, id, vec4f(L, tau));
}
`;
export const march = (cap) =>
  HDR +
  `
@group(0) @binding(0) var<uniform> G: Dom;
@group(0) @binding(1) var VF: texture_3d<f32>;
@group(0) @binding(2) var VL: texture_3d<f32>;
@group(0) @binding(3) var NZ: texture_3d<f32>;
@group(0) @binding(4) var SR: sampler;
@group(0) @binding(5) var SL: sampler;
@group(0) @binding(6) var DP: texture_depth_2d;
@group(0) @binding(7) var FG: texture_3d<f32>;
@group(0) @binding(8) var<storage, read> MK: array<vec2u>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
struct MO { @location(0) c: vec4f, @location(1) aux: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> MO {
  let dsz = vec2i(textureDimensions(DP)); let fip = min(vec2i(fc.xy) * i32(G.size.w), dsz - 1);
  let fuv = (vec2f(fip) + 0.5) / vec2f(dsz); let dep = textureLoad(DP, fip, 0);
  let wq = G.invVP * vec4f(fuv.x * 2.0 - 1.0, 1.0 - fuv.y * 2.0, max(dep, 1e-6), 1.0);
  let wv = wq.xyz / wq.w - G.cam.xyz; let wl = length(wv); let rd = wv / wl;
  let ro = toL(G, G.cam.xyz - G.o.xyz); let lr = toL(G, rd);
  let inv = 1.0 / select(lr, vec3f(1e-6), abs(lr) < vec3f(1e-6));
  let a0 = -ro * inv; let a1 = (G.size.xyz - ro) * inv; let tn = min(a0, a1); let tf = max(a0, a1);
  let ta = max(max(tn.x, tn.y), max(tn.z, 0.1)); let tb = min(min(tf.x, tf.y), min(tf.z, select(1e6, wl, dep > 0.0)));
  if (tb <= ta) { discard; }
  let jq = fc.xy + 5.588238 * (G.tune.z % 64.0);
  let jit = fract(52.9829189 * fract(dot(jq, vec2f(0.06711056, 0.00583715))));
  let isz = 1.0 / G.size.xyz; let bd = vec3i(G.dims.xyz) / 8; let bsz = G.dims.xyz / 8.0;
  var dt = max(G.misc.x, ta * G.cam.w);
  dt = max(dt, (tb - ta) / G.tune.w);
  var t = ta + dt * jit; var acc = vec3f(0.0); var T = 1.0; var tw = 0.0;
  let lsun = vec3f(G.ay.w, G.dims.w, G.res.w) * isz;
  let mres = ta * G.cam.w / G.size.w * 2.0; // same detail in live and reference renders
  let fa = G.misc.z * (1.0 - smoothstep(0.02, 0.08, ta * G.cam.w * G.flow.w * 2.0) * 0.8);
  for (var k = 0; k < ${cap}; k++) {
    if (t >= tb) { break; }
    let l = ro + lr * t; let uvw = l * isz;
    let b = clamp(vec3i(uvw * bsz), vec3i(0), bd - 1); let m = MK[(b.z * bd.y + b.y) * bd.x + b.x];
    if ((m.x | m.y) == 0u) { t += dt * 2.0; continue; }
    let v = textureSampleLevel(VF, SL, uvw, 0.0);
    if (v.x > -0.2 && v.y > 0.0) {
      var fq = l + G.flow.xyz;
      // falling dust: fibres lean along the mean path
      if (G.alb.w > 0.5) { fq = vec3f(fq.x + (G.alb.w - 11.0) * fq.y, fq.y, fq.z + G.vel.w * fq.y); }
      let n = textureSampleLevel(NZ, SR, fq * G.flow.w * G.res.xyz, 0.0);
      let fine = mix(n.g * 0.9 + n.r * 0.6, n.b * 0.9 + n.r * 0.6, v.z) - 0.75;
      var c = v.x + fine * fa * (0.7 + 0.5 * v.z) * saturate(1.0 + (v.x - 0.0) * 3.0) - 0.03;
      c *= max(0.0, 1.0 + fine * fa * 2.5);
      var sg = dens(vec4f(c, v.y, 0.0, 0.0));
      var lf = fine;
      if (G.alb.w < -0.5) {
        // dust puffs: gentle, even breakup
        let pf = ((n.r - 0.5) * 1.4 + (n.g - 0.5) * 0.6) * G.misc.z * (1.0 - smoothstep(0.08, 0.3, mres * G.flow.w));
        sg = dens(v) * exp2(clamp(pf * 3.0, -1.5, 1.0)); lf = pf * 0.3;
      } else if (G.alb.w > 0.5) { let fib = ((n.r - 0.5) * 2.2 + (n.b - 0.45) * 1.4) * G.misc.z * (1.0 - 0.7 * smoothstep(0.1, 0.4, mres * G.flow.w)); sg = dens(v) * exp2(clamp(fib * 2.2, -1.8, 1.2)) * (1.0 - 0.05 * G.misc.z); } else if (G.ax.w > 0.5) { sg = dens(v) * max(0.0, 1.0 + ((n.r - 0.5) * 1.2 + (n.g - 0.5) * 0.8) * G.misc.z * 4.0 * (1.0 - smoothstep(0.1, 0.4, ta * G.cam.w * G.flow.w))); }
      if (sg > 1e-3) {
        let Lt = textureSampleLevel(VL, SL, uvw, 0.0);
        // one short tap toward the sun restores crease detail lost in the coarse light grid
        var rel = 1.0;
        if (G.misc.w > 0.0) { let sd = dens(textureSampleLevel(VF, SL, uvw + lsun, 0.0)); rel = clamp(1.0 + G.misc.w * (dens(v) - sd) / (0.5 + v.y * 0.3), 0.6, 1.4); }
        let al = 1.0 - exp(-sg * dt * saturate((tb - t) / (dt * 2.5)));
        acc += T * al * Lt.rgb * rel * (1.0 + 0.3 * lf); tw += T * al * t; T *= 1.0 - al;
        if (T < 0.015) { break; }
      }
    }
    t += dt;
  }
  let alpha = 1.0 - T; if (alpha < 0.002) { discard; }
  let fog = textureLoad(FG, vec3u(0u), 0).rgb; let ftr = textureLoad(FG, vec3u(1u, 0u, 0u), 0).rgb;
  // depth and motion for the lens, premultiplied by opacity
  let wp = G.cam.xyz + rd * (tw / alpha); let ca = G.vp * vec4f(wp, 1.0); let cb = G.pvp * vec4f(wp - G.vel.xyz, 1.0);
  let mv = clamp((ca.xy / max(ca.w, 1e-3) - cb.xy / max(cb.w, 1e-3)) * vec2f(0.5, -0.5), vec2f(-0.5), vec2f(0.5));
  return MO(vec4f(min(acc * ftr + fog * alpha, vec3f(60.0)), alpha), vec4f(mv * alpha, alpha / clamp(ca.w, 0.25, 20000.0), alpha));
}`;
export const AUX_WGSL = `
@group(0) @binding(0) var AX: texture_2d<f32>;
@group(0) @binding(1) var<uniform> K: vec4f;
struct AO { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> AO { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return AO(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@fragment fn fs(i: AO) -> @location(0) vec4f { let s = vec2i(textureDimensions(AX)); return textureLoad(AX, clamp(vec2i(i.uv * K.xy / K.z), vec2i(0), s - 1), 0); }`;
export const COMP_WGSL = `
@group(0) @binding(0) var LO: texture_2d<f32>;
@group(0) @binding(1) var DP: texture_depth_2d;
@group(0) @binding(2) var<uniform> K: vec4f;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let sc = i32(K.x);
  if (sc == 1) { return textureLoad(LO, ip, 0); }
  let mx = vec2i(textureDimensions(DP)) - 1; let hs = vec2i(textureDimensions(LO)) - 1;
  let d = textureLoad(DP, ip, 0);
  let q = (fc.xy - 0.5) / K.x; let b = vec2i(floor(q)); let f = fract(q);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), hs);
    let s = textureLoad(LO, c, 0); let sd = textureLoad(DP, min(c * sc, mx), 0);
    let bw = mix(1.0 - f, f, vec2f(o)); let rel = abs(sd - d) / max(max(sd, d), 1e-7);
    let w = (bw.x * bw.y + 0.01) / (0.005 + rel * rel * 20.0);
    acc += s * w; ws += w;
  }
  return acc / ws;
}`;
export const HOLD_WGSL = `
struct Hold { vp: mat4x4f, pvp: mat4x4f, inv: mat4x4f, cam: vec4f, mv: vec4f, res: vec4f, s: array<vec4f, 8> };
@group(0) @binding(0) var<uniform> U: Hold;
@group(0) @binding(1) var DP: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / U.res.xy; let ds = vec2f(textureDimensions(DP)); let dep = textureLoad(DP, vec2i(uv * ds), 0);
  let wq = U.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(dep, 1e-6), 1.0);
  let wv = wq.xyz / wq.w - U.cam.xyz; let wl = length(wv); let rd = wv / wl;
  var a = 0.0; var c = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    if (i >= i32(U.cam.w)) { break; }
    let A = U.s[i * 2]; let B = U.s[i * 2 + 1];
    let e = B.xyz - A.xyz; let o = A.xyz - U.cam.xyz; let ee = dot(e, e); let be = dot(rd, e);
    let den = max(ee - be * be, 1e-8);
    let u = saturate((dot(rd, o) * be - dot(e, o)) / den);
    let p = o + e * u; let t = dot(p, rd); let r = mix(A.w, B.w, u);
    let k = (1.0 - smoothstep(0.6 * r, r, length(p - rd * t))) * select(1.0, smoothstep(-0.1, -0.04, wl - t), dep > 0.0);
    if (k > a && t > 0.3) { a = k; c = U.cam.xyz + p; }
  }
  a *= U.mv.w; if (a < 0.01) { discard; }
  let ca = U.vp * vec4f(c, 1.0); let cb = U.pvp * vec4f(c - U.mv.xyz, 1.0);
  let mv = clamp((ca.xy / max(ca.w, 1e-3) - cb.xy / max(cb.w, 1e-3)) * vec2f(0.5, -0.5), vec2f(-0.5), vec2f(0.5));
  return vec4f(mv * a, a / max(ca.w, 0.25), a);
}`;
