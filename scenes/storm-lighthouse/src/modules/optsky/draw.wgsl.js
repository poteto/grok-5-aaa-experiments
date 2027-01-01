import { EV_SKY } from '../../evo/stages.js';
import { PANO } from './bake.wgsl.js';

export const DRAW =
  /* wgsl */ `
// #include common
` +
  PANO +
  EV_SKY +
  /* wgsl */ `
struct U { fwd: vec4f, gain: vec4f, off: vec4f, fl: vec4f, fw: vec4f, rt: vec4f, up: vec4f, scud: vec4f, opt: vec4f, lo: vec4f, hi: vec4f, m3: vec4f };
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var pano: texture_2d<f32>;
@group(1) @binding(2) var panoD: texture_2d<f32>;
@group(1) @binding(3) var flashT: texture_2d_array<f32>;
@group(1) @binding(4) var sp: sampler;
//

//
fn smoothDepth(d: vec3f) -> f32 {
  let uv = panoUV(d, u.fwd);
  var s = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(select(-0.012, 0.012, (i & 1) == 0), select(-0.03, 0.03, i < 2));
    s += max(textureSampleLevel(panoD, sp, vec2f(uv.x + o.x, clamp(uv.y + o.y, 0.02, 0.98)), 0.0).x, 0.06);
  }
  return 4000.0 / s;
}
//
fn reproject(d: vec3f, off: vec3f) -> vec4f {
  var q = d; var t = smoothDepth(d);
  let b = dot(off, d);
  for (var i = 0; i < 2; i++) {
    q = normalize(off + d * t);
    let r = smoothDepth(q);
    t = -b + sqrt(max(b * b - dot(off, off) + r * r, 100.0));
  }
  return vec4f(normalize(off + d * t), t);
}
fn flashAt(q: vec3f) -> f32 {
  if (u.fl.w < 0.5) { return 0.0; }
  let z = dot(q, u.fw.xyz);
  if (z < 0.1) { return 0.0; }
  let s = vec2f(dot(q, u.rt.xyz), dot(q, u.up.xyz)) / (z * u.fw.w);
  if (any(abs(s) > vec2f(1.0))) { return 0.0; }
  return dot(textureSampleLevel(flashT, sampClamp, s * 0.5 + 0.5, i32(u.rt.w), 0.0).rgb, u.fl.rgb);
}
//
fn sharp(uv: vec2f) -> vec4f {
  let sz = vec2f(textureDimensions(pano)); let sp0 = uv * sz; let t1 = floor(sp0 - 0.5) + 0.5; let f = sp0 - t1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t12 = (t1 + w2 / w12) / sz; let t0 = (t1 - 1.0) / sz; let t3 = (t1 + 2.0) / sz;
  let r = textureSampleLevel(pano, sp, vec2f(t12.x, t0.y), 0.0) * (w12.x * w0.y) + textureSampleLevel(pano, sp, vec2f(t0.x, t12.y), 0.0) * (w0.x * w12.y)
    + textureSampleLevel(pano, sp, t12, 0.0) * (w12.x * w12.y) + textureSampleLevel(pano, sp, vec2f(t3.x, t12.y), 0.0) * (w3.x * w12.y)
    + textureSampleLevel(pano, sp, vec2f(t12.x, t3.y), 0.0) * (w12.x * w3.y);
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec4f(0.0));
}
fn grade(c: vec3f) -> vec3f { return c * u.gain.rgb * u.gain.w; }
//
fn strata(p: vec2f) -> f32 {
  var q = p; var a = 0.5; var s = 0.0;
  for (var i = 0; i < 4; i++) { s += a * (texNoise(q).r - 0.5); q = vec2f(q.x * 2.1 + q.y * 0.7, q.y * 2.3 - q.x * 0.5) + 0.37; a *= 0.55; }
  return s;
}
fn mood(c: vec3f, uv: vec2f, d: vec3f, tr: f32, aur: f32) -> vec3f {
  let L = frame.keyDir.xyz; let K = frame.keyColor.rgb;
  let cs = dot(d, L);
  let hd = normalize(d.xz + vec2f(1e-6, 0.0));
  let az = dot(hd, normalize(L.xz));
  let wide = pow(saturate(az * 0.5 + 0.5), 5.0);
  let l = max(luminance(c), 1e-4);
  let lo = textureSampleLevel(pano, sp, uv, 5.0);
  let lm = max(luminance(grade(lo.rgb)), 1e-4);
  let form = pow(clamp(l / lm, 0.3, 3.0), u.m3.y);
  let mass = pow(clamp(lm / 0.06, 0.3, 3.0), u.lo.w * 4.0);
  let lee = smoothstep(0.2, -0.9, az);
  let el = max(d.y, 0.0);
  let deckC = u.hi.rgb * 0.07 * u.hi.w * u.gain.w;
  var deck = deckC * mass * form * (1.0 + u.m3.z * lee * (1.0 - smoothstep(0.0, 0.5, el)));
  let near9 = smoothstep(0.0, 0.5, lo.a);
  let under = exp(-max(el - L.y * 0.8, 0.0) / 0.14) * wide;
  deck += K * 0.02 * u.lo.y * frame.ev1.z * under * form * form * (0.4 + near9);
  let glow = K * (aur * (0.30 * phaseHG(cs, 0.72) + 0.08 * min(phaseHG(cs, 0.92), 10.0)) + 0.02 * wide * exp(-el / 0.12)) * u.lo.x * frame.ev1.z;
  let thin = saturate(tr * 2.0 + smoothstep(1.1, 2.4, l / lm) * 0.2);
  deck += mix(glow, vec3f(luminance(glow)), 0.4) * (0.15 * near9 + 0.25 * thin);
  let clear = mix(vec3f(0.14, 0.16, 0.185), vec3f(0.08, 0.11, 0.15), smoothstep(0.0, 0.3, el));
  var gap = (clear * (0.6 + 0.8 * wide) + glow) * u.lo.z * 2.0;
  let opn = smoothstep(0.0, 0.6, tr);
  if (opn > 0.0) {
    //
    let fp = hd / (el + 0.06);
    let n1 = strata(fp * vec2f(0.02, 0.03) + 0.2);
    let n2 = strata(fp * vec2f(0.11, 0.16) + 0.6);
    let lay = saturate(smoothstep(-0.2, 0.6, n1 * 2.4 + n2 * 1.0 + 0.4 * smoothstep(0.05, 0.25, el) - 0.05) * u.m3.x);
    let layC = deckC * 1.8 * (1.0 + n2) + glow * (0.3 + 0.5 * (1.0 - lay)) + clear * 0.4;
    gap = mix(gap * (1.0 + 0.8 * n2), layC, lay * 0.7);
  }
  var o = mix(deck, gap, mix(opn, smoothstep(0.0, 0.6, lo.a), 0.4));
  if (u.m3.w > 0.0) {
    //
    var w = 0.0;
    for (var i = 0; i < 6; i++) {
      let a = -0.5 + f32(i) * 0.2;
      w += luminance(grade(textureSampleLevel(pano, sp, vec2f(uv.x + a * 0.12, mix(clamp(uv.y, 0.2, 0.8), 0.4, 0.5)), 5.0).rgb));
    }
    w = max(w / 6.0, 1e-4);
    var bk = l * pow(clamp(l / lm, 0.3, 3.0), u.m3.y - 1.0) * mix(1.0, 0.075 / w, 0.5) * u.scud.x;
    if (bk > 0.25) { bk = 0.25 + (bk - 0.25) / (1.0 + (bk - 0.25) / 0.9); }
    let tint9 = mix(vec3f(0.98, 1.0, 1.03), u.hi.rgb / luminance(u.hi.rgb), smoothstep(0.02, 0.35, el));
    let baked = tint9 * bk * (1.0 + u.m3.z * lee * (1.0 - smoothstep(0.02, 0.45, el))) + glow * 0.35 * (0.3 + 0.7 * opn) * (0.6 + 0.4 * form);
    o = mix(o, baked, u.m3.w);
  }
  let haze = deckC * 1.9 + glow * 0.6;
  let hz = exp(-el / 0.045);
  return evSky(mix(o, haze, hz * 0.7), d, l / lm, lm / 0.06, select(0.0, 1.0, aur < 0.5));
}
`;

export const SKY_FS =
  DRAW +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> SceneOut {
  let d = viewRayJittered(i.uv);
  let dd = normalize(vec3f(d.x, max(d.y, -0.004), d.z));
  let r = reproject(dd, u.off.xyz);
  let uv = panoUV(r.xyz, u.fwd);
  var s: vec4f;
  if (u.off.w < 0.0) { s = sharp(uv); } else { s = textureSampleLevel(pano, sp, uv, u.off.w); }
  if (u.scud.w > 0.0) { let lo = textureSampleLevel(pano, sp, uv, 4.5); s = vec4f(mix(s.rgb, lo.rgb, u.scud.w), s.a); }
  var c = mood(grade(s.rgb), uv, dd, s.a, 1.0);
  if (d.y < -0.004) {
    let k = saturate((-d.y - 0.004) * 30.0);
    c = mix(c, c * 0.5, smoothstep(0.0, 1.0, k));
  }
  let ca = length(d - frame.keyDir.xyz);
  c += frame.keyColor.rgb * u.scud.y * frame.ev1.z * (2.0 * exp(-ca * ca / 0.0002) + 0.5 * exp(-ca / 0.03) + 0.08 * exp(-ca / 0.09)) * smoothstep(0.0, 0.5, s.a) * frame.keyDir.w;
  let fl = flashAt(r.xyz);
  c += frame.flashColor.rgb * fl;
  var o: SceneOut;
  o.color = vec4f(c, 1.0);
  o.velocity = cameraVelocity(frame.camPos.xyz + d * min(r.w, 20000.0));
  return o;
}`;

export const envCS = (CUBE_DIR) =>
  DRAW +
  CUBE_DIR +
  /* wgsl */ `
@group(2) @binding(0) var envO: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = cubeDir(g.z, (vec2f(g.xy) + 0.5) / 256.0);
  let dd = normalize(vec3f(d.x, max(d.y, 0.0), d.z));
  let uv = panoUV(dd, u.fwd); let es = textureSampleLevel(pano, sp, uv, 3.0); var c = mood(grade(es.rgb), uv, dd, es.a, 0.35); c = min(c, vec3f(3.0));
  if (d.y < 0.0) { c = mix(c, vec3f(0.012, 0.014, 0.016) + c * 0.12, smoothstep(0.0, 0.1, -d.y)); }
  textureStore(envO, g.xy, g.z, vec4f(c, 1.0));
}`;
