import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, COREF } from './shaders.js';

export const WET = (seam) =>
  '// #include oceansample\n// #include stacksample\n' +
  COMMON +
  seam +
  SEA +
  PARCEL_LIGHT.replace(/fn tOff[^\n]*\n/, 'fn tOff(bit: u32) -> bool { return false; }\n') +
  SURFACE_TRANSPORT +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> coreM: array<vec4f>;
@group(2) @binding(2) var webT: texture_2d<f32>;
` +
  COREF +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  return vec4f(mix(u.rect.xy, u.rect.zw, q), 0.5, 1.0);
}
fn wpos(c: vec2i) -> vec3f {
  let k = clamp(c, vec2i(0), vec2i(frame.resolution.xy) - 1);
  let d = textureLoad(sceneDepthCopy, k, 0);
  return worldFromDepth((vec2f(k) + 0.5) * frame.resolution.zw, max(d, 1e-7));
}
fn wnorm(c: vec2i, p: vec3f, s: i32) -> vec3f {
  let r = wpos(c + vec2i(s, 0)) - p; let l = p - wpos(c - vec2i(s, 0));
  let d = wpos(c + vec2i(0, s)) - p; let t = p - wpos(c - vec2i(0, s));
  let a = select(l, r, dot(r, r) < dot(l, l)); let b = select(t, d, dot(d, d) < dot(t, t));
  let n = cross(a, b); return n / max(length(n), 1e-12);
}
fn wunit(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let c = vec2i(fc.xy);
  let sd = textureLoad(sceneDepthCopy, c, 0);
  if (sd <= 0.0) { discard; }
  let uv = fc.xy * frame.resolution.zw;
  let p = worldFromDepth(uv, sd);
  if (p.y < K_seaY() - 1.0) { discard; }
  let q = (p.xz - u.core.xy) / u.core.z;
  let n = vec2f(u.csz.xy);
  let rim = min(min(q.x, q.y), min(n.x - q.x, n.y - q.y)) * u.core.z;
  if (rim <= 0.0) { discard; }
  let ro = frame.camPos.xyz; let dist = length(p - ro); let rd = (p - ro) / dist; let V = -rd;
  let w0 = wetAt(p.xz); let w1 = wetAt(p.xz - wunit(vec3f(rd.x, 0.0, rd.z)).xz * 1.2);
  var w = vec4f(max(w0.x, w1.x), max(select(-100.0, w0.y, w0.x > 0.01), select(-100.0, w1.y, w1.x > 0.01)), max(w0.z, w1.z * 0.7), 1.0);
  if (w.x < 0.02) { discard; }
  let pxm = 2.0 * dist * frame.camRight.w * frame.resolution.w;
  if (p.y - w.y > 3.3) { discard; }
  let nz = volNoise(p / 16.0);
  var k = w.x * (1.0 - smoothstep(-0.5, 2.0, p.y - w.y + (nz.a - 0.5) * 2.5)) * smoothstep(0.0, 6.0, rim);
  if (k < 0.01) { discard; }
  var Nf = wnorm(c, p, 1);
  var Nb = wnorm(c, p, i32(clamp(0.9 / pxm, 3.0, 14.0)));
  if (dot(Nf, V) < 0.0) { Nf = -Nf; } if (dot(Nb, V) < 0.0) { Nb = -Nb; }
  let N = wunit(mix(Nb, Nf, 0.35));
  let base = textureLoad(sceneColorCopy, c, 0).rgb;
  let turf = smoothstep(0.08, 0.3, (base.g - max(base.r, base.b)) / max(base.g, 1e-4));
  k *= (1.0 - 0.85 * turf) * max(K_wetK(), 0.0) * saturate(K_clearRun());
  if (K_wetShare() < 1.0) {
    var built = 0.0;
    if (K_deckY() > -900.0) {
      for (var i = 0; i < 9; i++) {
        let an = f32(i) * 0.7854; let o = select(vec2f(cos(an), sin(an)) * 2.5, vec2f(0.0), i == 8);
        built = max(built, fract(colAt(p.xz + o).w * 0.5) * 2.0);
      }
    }
    k *= mix(K_wetShare(), 1.0, smoothstep(0.3, 0.7, built));
  }
  let more = clamp(K_wetK() - 1.0, 0.0, 2.0);
  k = saturate(k);
  if (k < 0.01) { discard; }
  let flat_ = smoothstep(0.55, 0.9, N.y);
  let aw = alongW(p);
  let qs = vec2f(p.x * 0.8 + p.z * 0.6, p.y);
  let qf = vec2f(aw.z, aw.x);
  let isF = step(0.5, flat_);
  let qq = mix(qs, qf, isF);
  let lod = clamp(log2(max(pxm * 1024.0 / 14.0, 1.0)), 0.0, 8.0);
  let st = textureSampleLevel(webT, sampRepeat, qq / vec2f(10.0, 60.0), lod + 1.0) - 0.5;
  let mv = textureSampleLevel(webT, sampRepeat, (qq + vec2f(0.3, u.dlo.w * mix(1.4, -1.0, isF))) / vec2f(10.0, 40.0), lod + 0.5) - 0.5;
  let nz2 = volNoise(p / 7.0 + 0.4);
  let puddle = flat_ * smoothstep(0.28, 0.5, (nz.a - 0.5) * 2.2 + (nz2.a - 0.5) * 1.6 + (nz.g - 0.48) * 1.0 + w.z * 0.3 - 0.05);
  let riv = smoothstep(0.02, 0.3, st.g * 1.6 + st.b * 0.6 + w.z * 0.15) * (1.0 - flat_ * 0.7);
  let film = saturate(0.1 + 0.9 * max(puddle, max(riv, w.z * 0.3)));
  let lum = luminance(base);
  let amb0 = ambientDiffuse(vec3f(0.0, 1.0, 0.0));
  let keepH = 0.35 * smoothstep(1.0, 2.4, lum / max(luminance(amb0) * 0.5, 1e-3));
  let dark = max(mix(vec3f(lum), base, 1.3), vec3f(0.0)) * mix(mix(mix(0.5, 0.34, flat_), 0.26, film) * (1.0 - 0.1 * more), 0.7, keepH);
  let Nr = wunit(mix(N, vec3f(0.0, 1.0, 0.0), 0.7 * puddle) + vec3f(mv.b, 0.0, mv.g) * 0.12 * (0.5 + riv));
  let mu = max(dot(Nr, V), 0.05);
  let F = clamp((0.02 + 0.98 * pow(1.0 - mu, 5.0)) * mix(1.0, 2.6, film), 0.0, 0.75);
  let R = reflect(rd, Nr);
  var refl = skyAt(normalize(vec3f(R.x, max(R.y, 0.06), R.z)), mix(0.35, 0.12, film));
  refl /= 1.0 + luminance(refl) / 3.0;
  refl = mix(vec3f(luminance(refl)), refl, 0.6);
  let upF = mix(0.35, 1.0, smoothstep(-0.1, 0.5, R.y) * smoothstep(0.1, 0.6, Nr.y + 0.25));
  let FD = formDir();
  let wk = wunit(vec3f(FD.x, 0.0, FD.z) * 0.9 + vec3f(0.0, 1.0, 0.0) + V * 0.6);
  let hs = saturate(dot(Nr, wunit(wk + V)));
  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5);
  let sheen = (pow(hs, 20.0) * 0.08 + pow(hs, 50.0) * 1.0) * film * film;
  let run_ = (1.0 - flat_) * riv * (0.6 + 0.4 * smoothstep(-0.2, 0.3, mv.g + mv.b)) * 0.7;
  let streak = smoothstep(0.15, 0.4, mv.r + mv.g * 0.5) * riv * 0.2 + run_ * 0.16;
  let Fr = min(F * upF * mix(0.04, 0.8, film), 0.7);
  var col = dark * (1.0 - Fr) + (refl * Fr + amb * (sheen + streak)) * K_wetG() * (0.75 + 0.2 * more);
  if (i32(K_debug() + 0.5) == 13) { return vec4f(vec3f(k, w.z, puddle) * 0.5, 1.0); }
  return vec4f(col * k, k);
}`;
