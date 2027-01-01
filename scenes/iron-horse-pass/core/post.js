import { COMMON_WGSL } from './common.js';
import { TONEMAP_WGSL } from './tonemap.js';
import { FOG_PASS_WGSL } from './lit/fogpass.js';
import { GRADE_WGSL } from './lit/grade.js';
import { LOOK } from './config.js';
import { SEAM } from './lit/seam.js';
import { packGrade } from './lit/grade.js';
import { makeLitExt } from './lit/ext.js';
import { boldFog, boldFinal, boldExt, boldPre } from './gi/post.js';
const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(4)).join(',')})`;
const FS = `@vertex fn vsF(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }`;
export const TRANS_WGSL = `
@group(2) @binding(0) var tScene: texture_2d<f32>;
@group(2) @binding(1) var tDepth: texture_depth_2d;
fn sceneColor(uv: vec2f) -> vec3f { return textureSampleLevel(tScene, sLin, uv, 0.0).rgb; }
fn worldAt(uv: vec2f, d: f32) -> vec3f { let q = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return q.xyz / q.w; }
fn sceneDist(uv: vec2f) -> f32 { let d = textureLoad(tDepth, clamp(vec2i(uv * frame.res.xy), vec2i(0), vec2i(frame.res.xy) - 1), 0); if (d <= 0.0) { return 1e6; } return distance(worldAt(uv, d), frame.camPos.xyz); }
`;

const FOG0 = FS + COMMON_WGSL + TRANS_WGSL + FOG_PASS_WGSL;
export const FOG_WGSL = boldFog(FOG0);

const PH =
  FS +
  `struct PU { a: vec4f, b: vec4f }; @group(0) @binding(0) var<uniform> pu: PU; @group(0) @binding(1) var sl: sampler;`;
export const TAA_WGSL =
  FS +
  /*wgsl*/ `
struct TU { a: vec4f, res: vec4f, inv: mat4x4f, cur: mat4x4f, prev: mat4x4f };
@group(0) @binding(0) var<uniform> pu: TU;
@group(0) @binding(1) var sl: sampler;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn motion(p: vec3f) -> vec2f { let a = pu.cur * vec4f(p, 1.0); let b = pu.prev * vec4f(p, 1.0); return (a.xy / a.w - b.xy / max(b.w, 1e-4)) * vec2f(0.5, -0.5); }
@group(0) @binding(2) var tC: texture_2d<f32>;
@group(0) @binding(3) var tH: texture_2d<f32>;
@group(0) @binding(4) var tV: texture_2d<f32>;
@group(0) @binding(5) var tD: texture_depth_2d;
fn tm(c: vec3f) -> vec3f { if (pu.a.y > 0.0) { return c; } let l = lum(c) * pu.a.z; return c / (1.0 + l); }
fn itm(c: vec3f) -> vec3f { if (pu.a.y > 0.0) { return c; } return c / max(1.0 - lum(c) * pu.a.z, 0.02); }
fn yc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn catmull(uv: vec2f) -> vec3f {
  let sz = pu.res.xy; let pos = uv * sz; let c = floor(pos - 0.5) + 0.5; let f = pos - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (c - 1.0) / sz; let t3 = (c + 2.0) / sz; let t12 = (c + w2 / w12) / sz;
  var r = textureSampleLevel(tH, sl, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  r += textureSampleLevel(tH, sl, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  r += textureSampleLevel(tH, sl, t12, 0.0).rgb * w12.x * w12.y;
  r += textureSampleLevel(tH, sl, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  r += textureSampleLevel(tH, sl, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec3f(0.0));
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let mx = vec2i(pu.res.xy) - 1; let uv = fc.xy * pu.res.zw;
  let cur = textureLoad(tC, ip, 0).rgb;
  if (pu.a.x <= 0.0) { return vec4f(cur, 1.0); }
  if (pu.a.y > 0.0) { return vec4f(mix(cur, textureLoad(tH, ip, 0).rgb, pu.a.x), 1.0); }
  var m1 = vec3f(0.0); var m2 = vec3f(0.0); var bd = -1.0; var bp = ip;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(ip + vec2i(i, j), vec2i(0), mx); let s = yc(tm(textureLoad(tC, q, 0).rgb)); m1 += s; m2 += s * s;
    let d = textureLoad(tD, q, 0); if (d > bd) { bd = d; bp = q; }
  } }
  var v = textureLoad(tV, bp, 0).xy;
  if (bd <= 0.0) { let w = pu.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1e-4, 1.0); let wp = w.xyz / w.w; v = motion(wp); }
  let puv = uv - v;
  if (any(puv < vec2f(0.0)) || any(puv > vec2f(1.0))) { return vec4f(cur, 1.0); }
  m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0)));
  let sp = length(v * pu.res.xy);
  let g = mix(1.6, 1.1, saturate(sp / 8.0));
  var h = yc(tm(catmull(puv)));
  let dv = h - m1; let e = max(abs(dv) / max(sd * g, vec3f(1e-4)), vec3f(0.0)); let me = max(e.x, max(e.y, e.z)); if (me > 1.0) { h = m1 + dv / me; }
  let a = mix(pu.a.x, 0.8, saturate(sp / 40.0));
  return vec4f(itm(max(mix(tm(cur), rgb(h), a), vec3f(0.0))), 1.0);
}`;

export const BLOOM_WGSL =
  PH +
  /*wgsl*/ `
@group(0) @binding(2) var tS: texture_2d<f32>;
fn tp(uv: vec2f) -> vec3f { return min(textureSampleLevel(tS, sl, uv, 0.0).rgb, vec3f(40.0)); }
@fragment fn down(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(tS)); let uv = fc.xy / pu.a.xy; let e = 1.0 / sz;
  var c = tp(uv) * 4.0 + tp(uv + e * vec2f(-1.0, -1.0)) + tp(uv + e * vec2f(1.0, -1.0)) + tp(uv + e * vec2f(-1.0, 1.0)) + tp(uv + e);
  return vec4f(c / 8.0, 1.0);
}
@fragment fn up(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(tS)); let uv = fc.xy / pu.a.xy; let e = 1.0 / sz;
  let c = (tp(uv + e * vec2f(1.0, 0.0)) + tp(uv - e * vec2f(1.0, 0.0)) + tp(uv + e * vec2f(0.0, 1.0)) + tp(uv - e * vec2f(0.0, 1.0))) * 0.125
        + (tp(uv + e * 0.5) + tp(uv - e * 0.5) + tp(uv + e * vec2f(0.5, -0.5)) + tp(uv + e * vec2f(-0.5, 0.5))) * 0.125;
  return vec4f(c * pu.a.z, 1.0);
}`;
const PHF = SEAM.postExt ? PH.replace('b: vec4f }', 'b: vec4f, g0: vec4f, g1: vec4f, g2: vec4f }') : PH;
const FINAL0 =
  PHF +
  TONEMAP_WGSL +
  GRADE_WGSL +
  /*wgsl*/ `
@group(0) @binding(2) var tS: texture_2d<f32>;
@group(0) @binding(3) var tB: texture_2d<f32>;
fn gradeU() -> GradeU { return ${SEAM.postExt ? 'GradeU(pu.g0, pu.g1, pu.g2)' : 'GradeU(GRADE_N0, GRADE_N1, GRADE_N2)'}; }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / pu.a.xy; let ip = vec2i(fc.xy); var c = textureLoad(tS, ip, 0).rgb;
  let g = pu.b.y;
  if (g > 0.0) {
    let mx = vec2i(pu.a.xy) - 1; let k = pu.a.z;
    var nb = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
    let lc = L_(c) * k; let ec = lc / (1.0 + lc); var lo = ec; var hi = ec; var av = 0.0;
    for (var i = 0; i < 4; i++) { let l = L_(textureLoad(tS, clamp(ip + nb[i], vec2i(0), mx), 0).rgb) * k; let e = l / (1.0 + l); av += e * 0.25; lo = min(lo, e); hi = max(hi, e); }
    let e2 = clamp(ec + (ec - av) * ${LOOK.sharpen.toFixed(3)}, lo * 0.97, min(hi * 1.03, 0.995));
    c *= clamp((e2 / (1.0 - e2)) / max(lc, 1e-5), 0.75, 1.33);
  }
  c = mix(c, textureSampleLevel(tB, sl, uv, 0.0).rgb * pu.b.w, pu.a.w);
  let q = (uv - 0.5) * vec2f(1.0, 0.8); c *= 1.0 - pu.b.x * smoothstep(0.25, 0.75, length(q) * 1.2);
  c *= pu.a.z;
  var o: vec3f;
  if (g > 0.0) {
    o = gradeLook(c, gradeU());
    var h = vec3u(vec3f(fc.xy, pu.b.z)); h = h * 1664525u + 1013904223u; h.x += h.y * h.z; h.y += h.z * h.x; h.z += h.x * h.y; h ^= h >> vec3u(16u); h.x += h.y * h.z; h.y += h.z * h.x;
    let n = (f32(h.x & 65535u) + f32(h.y & 65535u)) / 65535.0 - 1.0; let l = L_(o);
    o += n * ${LOOK.grain.toFixed(4)} * (1.0 - abs(l * 2.0 - 1.0) * 0.7);
  }
  o += (fract(52.9829189 * fract(dot(fc.xy, vec2f(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  return vec4f(o, 1.0);
}`;
export const FINAL_WGSL = boldFinal(FINAL0);
export const prePost = SEAM.postExt ? boldPre : undefined;
export const makePostExt = SEAM.postExt ? (eng) => boldExt(makeLitExt(eng, { packGrade, LOOK }), eng) : undefined;
