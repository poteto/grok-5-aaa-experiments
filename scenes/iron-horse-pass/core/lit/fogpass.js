//
//
import { CHASM_COMP } from '../x/air/chasm-air-comp.js';
import { CL_WGSL } from '../x/air/chasm-light.js';
export const FOG_PASS_WGSL = /*wgsl*/ `
struct PU { a: vec4f };
@group(1) @binding(0) var<uniform> pu: PU;
@group(1) @binding(1) var tPrev: texture_2d<f32>;
fn rayAt(uv: vec2f, d: f32) -> vec4f { let w = worldAt(uv, max(d, 1e-5)) - frame.camPos.xyz; let l = length(w); let dir = w / l; return vec4f(dir, select(l, MED_FAR, d <= 0.0)); }
${CHASM_COMP}
@fragment fn fsFog(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy) * 2; let d = textureLoad(tDepth, min(ip, vec2i(frame.res.xy) - 1), 0);
  let uv = (vec2f(ip) + 0.5) * frame.res.zw; let r = rayAt(uv, d);
  var F = x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 10, ign(fc.xy)), uv, r, fc.xy);
  let w = frame.camPos.xyz + r.xyz * r.w; let pc = frame.prevViewProj * vec4f(w, 1.0);
  let puv = pc.xy / pc.w * vec2f(0.5, -0.5) + 0.5;
  if (pu.a.x > 0.0 && pc.w > 0.0 && all(puv > vec2f(0.0)) && all(puv < vec2f(1.0))) {
    let h = textureSampleLevel(tPrev, sLin, puv, 0.0);
    let ok = 1.0 - smoothstep(0.015, 0.06, abs(h.a - F.a));
    F = vec4f(mix(F.rgb, h.rgb, pu.a.x * ok), F.a);
  }
  return F;
}
// clear sky is stored at 8 log bits; average over a small offset where the gradient is smooth
fn fgSky(r: vec3f, fc: vec2f) -> vec3f {
  let c = skyRad(r); if (frame.tm.w > 0.5) { return c; }
  let uv = skyUV(r); let a = ign(fc) * 6.2832; let rr = sqrt(fract(a * 3.17 + 0.31));
  let o = vec2f(cos(a), sin(a)) * rr * vec2f(0.006, 0.012);
  let s = textureSampleLevel(tSky, sRep, vec2f(uv.x + o.x, clamp(uv.y + o.y, 0.001, 0.999)), 0.0).rgb;
  let d = abs(s - c) / max(c, vec3f(1e-3)); let w = 1.0 - smoothstep(0.02, 0.05, max(d.x, max(d.y, d.z)));
  return mix(c, s, 0.6 * w);
}
${CL_WGSL}
fn comp(fc: vec2f, F: vec4f) -> vec4f {
  let ip = vec2i(fc); let d = textureLoad(tDepth, ip, 0); let uv = fc * frame.res.zw;
  var c: vec3f;
  let ray = rayAt(uv, d);
  if (d <= 0.0) {
    let r = ray.xyz; c = fgSky(r, fc);
    let cs = dot(r, frame.sunDir.xyz);
    if (cs > 0.999 && frame.tm.z >= 0.5 && frame.tm.w <= 0.5) {
      // limb-darkened disc; chord length is steadier than acos
      let q = length(r - frame.sunDir.xyz) / SUN_RAD; let mu = sqrt(saturate(1.0 - q * q)) + 0.02;
      c += frame.sunE.rgb * 400.0 * pow(vec3f(mu), vec3f(0.4, 0.5, 0.65)) * vec3f(1.2, 1.25, 1.33) * (1.0 - smoothstep(0.85, 1.15, q));
    }
  } else { c = cl_surf(textureLoad(tScene, ip, 0).rgb, uv, ray); }
  return vec4f(fogApply(c, F, frame.camPos.xyz, ray.xyz, ray.w), 1.0);
}
@fragment fn fsComp(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let mx = vec2i(frame.res.xy) - 1; let d = textureLoad(tDepth, ip, 0);
  let hs = vec2i(textureDimensions(tPrev)); let q = (fc.xy - 0.5) * 0.5; let b = vec2i(floor(q)); let fr = fract(q);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), hs - 1);
    let s = textureLoad(tPrev, c, 0); let sd = textureLoad(tDepth, min(c * 2, mx), 0);
    let bw = mix(1.0 - fr, fr, vec2f(o)); let rel = abs(sd - d) / max(max(sd, d), 1e-7);
    let w = (bw.x * bw.y + 0.01) / (0.02 + rel * rel * 20.0);
    acc += s * w; ws += w;
  }
  return comp(fc.xy, acc / ws);
}
@fragment fn fsFull(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let d = textureLoad(tDepth, vec2i(fc.xy), 0); let r = rayAt(fc.xy * frame.res.zw, d);
  return comp(fc.xy, x_ca_sep(fogInt(frame.camPos.xyz, r.xyz, r.w, 24, ign(fc.xy)), fc.xy * frame.res.zw, r, fc.xy));
}`;
