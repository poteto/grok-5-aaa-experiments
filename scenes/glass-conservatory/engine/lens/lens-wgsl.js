import { U, B } from '../frame/base.js';
import { TONE_WGSL } from '../light/tone-wgsl.js';

const COC = `fn coc(z: f32) -> f32 { return clamp(P.lens.y * (1.0 / P.lens.x - 1.0 / max(z, 0.05)), -P.lens.z, P.lens.z); }`;
export const DOF_PREP =
  U(0) +
  B(['src']) +
  COC +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy) * 2; let m = vec2i(P.outr.xy) - 1;
  var z = 1e9; var c = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let s = textureLoad(src, min(p + vec2i(k & 1, k >> 1), m), 0); z = min(z, s.a); c += min(s.rgb, vec3f(16.0));
  }
  return vec4f(c * 0.25, coc(z) * 0.5);
}`;

export const DOF_TILE_X =
  U(0) +
  B(['src']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let m = vec2i(textureDimensions(src)) - 1; var r = 0.0;
  let y = min(q.y * 2, m.y);
  for (var x = -20; x < 28; x += 2) { r = max(r, -textureLoad(src, vec2i(clamp(q.x * 8 + x, 0, m.x), y), 0).a); }
  return vec4f(r);
}`;
export const DOF_TILE =
  U(0) +
  B(['src']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let my = i32(textureDimensions(src).y) - 1; var r = 0.0;
  for (var y = -10; y < 14; y++) { r = max(r, textureLoad(src, vec2i(q.x, clamp(q.y * 4 + y, 0, my)), 0).r); }
  return vec4f(r);
}`;

export const DOF_LOW =
  B(['src'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy) * 2; let m = vec2i(textureDimensions(src)) - 1;
  var v = array<vec4f, 4>(); var lo = 1e9;
  for (var k = 0; k < 4; k++) { v[k] = textureLoad(src, min(p + vec2i(k & 1, k >> 1), m), 0); lo = min(lo, v[k].a); }
  var c = vec3f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) { let w = saturate(1.0 - (v[k].a - lo) / 2.0) + 1e-3; c += v[k].rgb * w; ws += w; }
  return vec4f(c / ws, lo);
}`;

export const DOF =
  U(0) +
  B(['src', 'low', 'tile', 'sm:s']) +
  /* wgsl */ `
const GOLDEN = mat2x2f(-0.737369, 0.675490, -0.675490, -0.737369);
fn nearW(r: f32) -> f32 { return saturate((-r - 0.5) / 1.5); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src));
  let c0 = textureLoad(src, vec2i(i.pos.xy), 0);
  let nearR = textureSampleLevel(tile, sm, i.uv, 0.0).r;
  if (max(abs(c0.a), nearR) < 0.4) { return vec4f(c0.rgb, 0.0); }
  var o = c0.rgb;
  let cr = max(c0.a, 0.0);
  let hid = c0.a < -0.6;
  let Rb = select(cr, -c0.a, hid);
  if (Rb > 0.4) {
    let N = clamp(i32(Rb * Rb * 3.0), 12, select(48, 32, hid)); let n = 1.0 / f32(N);
    let sp = 1.77 * Rb * sqrt(n); let big = Rb > 7.0 && P.lens.z > 14.0;
    var aw = select(0.5, 0.01, hid); var acc = c0.rgb * aw; var dir = vec2f(0.7648, 0.6442);
    for (var k = 0; k < 48; k++) {
      if (k >= N) { break; }
      let d = sqrt((f32(k) + 0.5) * n) * Rb;
      let uv = i.uv + dir * d * px; var s: vec4f;
      if (big) { s = textureSampleLevel(low, sm, uv, 0.0); } else { s = textureSampleLevel(src, sm, uv, 0.0); }
      dir = GOLDEN * dir;
      var rr = select(max(s.a, 0.0), min(max(s.a, 0.0), cr), s.a > c0.a);
      var w = saturate((rr - d) / sp + 0.5);
      if (hid) { w = saturate((Rb - d) / sp + 0.5) * (1.0 - nearW(s.a)); rr = Rb; }
      if (!hid && s.a < c0.a) {
        w *= saturate(1.0 - (c0.a - s.a - 0.2 * c0.a) / max(0.3 * c0.a, 0.5)); rr = max(rr, cr * 0.8);
      }
      w *= max(Rb, 1.0) / max(rr, 1.0);
      acc += s.rgb * w; aw += w;
    }
    o = acc / aw;
  }
  var V = 0.0;
  if (nearR > 0.6) {
    let N = clamp(i32(nearR * nearR * 3.0), 16, 64); let n = 1.0 / f32(N);
    let sp = max(1.77 * nearR * sqrt(n), 0.7); let gain = nearR * nearR * n;
    var C = vec3f(0.0); var A = 0.0; var dir = vec2f(-0.1288, 0.9917);
    for (var k = 0; k < 64; k++) {
      if (k >= N) { break; }
      let d = sqrt((f32(k) + 0.5) * n) * nearR;
      let s = textureSampleLevel(src, sm, i.uv + dir * d * px, 0.0); dir = GOLDEN * dir;
      let r = max(-s.a, 0.0); let re = max(r, sp);
      let e = saturate((r - d) / sp + 0.5) * nearW(s.a) * gain / (re * re);
      C += s.rgb * e; A += e;
    }
    V = saturate(A * 1.05);
    if (A > 1e-3) { o = mix(o, C / A, V); }
  }
  return vec4f(o, V);
}`;

export const LENS =
  U(0) +
  B(['src', 'dof', 'mv', 'sm:s']) +
  COC +
  /* wgsl */ `
fn soft(z: f32, near: f32) -> f32 { return max(smoothstep(0.7, 2.4, abs(coc(z))), smoothstep(0.0, 0.15, near)); }
fn at(uv: vec2f) -> vec3f {
  let s = textureSampleLevel(src, sm, uv, 0.0); let d = textureSampleLevel(dof, sm, uv, 0.0);
  return mix(s.rgb, d.rgb, soft(s.a, d.a));
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let s = textureLoad(src, vec2i(i.pos.xy), 0);
  let px = P.outr.zw;
  let n = textureSampleLevel(src, sm, i.uv + vec2f(0, -px.y), 0.0).rgb;
  let so = textureSampleLevel(src, sm, i.uv + vec2f(0, px.y), 0.0).rgb;
  let e = textureSampleLevel(src, sm, i.uv + vec2f(px.x, 0), 0.0).rgb;
  let w = textureSampleLevel(src, sm, i.uv + vec2f(-px.x, 0), 0.0).rgb;
  let lo = min(s.rgb, min(min(n, so), min(e, w))); let hi = max(s.rgb, max(max(n, so), max(e, w)));
  var c = clamp(s.rgb + (s.rgb - (n + so + e + w) * 0.25) * P.grade2.y, lo, hi);
  var d = textureSampleLevel(dof, sm, i.uv, 0.0);
  let wide = abs(coc(s.a)); let fw = smoothstep(12.0, 24.0, wide);
  if (fw > 0.0) { let t = px * (wide * 0.12);
    d = mix(d, (textureSampleLevel(dof, sm, i.uv + t, 0.0) + textureSampleLevel(dof, sm, i.uv - t, 0.0) + textureSampleLevel(dof, sm, i.uv + vec2f(t.x, -t.y), 0.0) + textureSampleLevel(dof, sm, i.uv + vec2f(-t.x, t.y), 0.0)) * 0.25, fw);
  }
  c = mix(c, d.rgb, soft(s.a, d.a));
  var v = textureLoad(mv, vec2i(i.uv * P.res.xy), 0).xy * P.lens.w;
  let l = length(v * P.outr.xy);
  if (l > max(1.0, abs(coc(s.a)))) {
    v *= min(1.0, 0.03 * P.outr.y / l); var a = vec3f(0.0);
    for (var q = 0; q < 8; q++) { a += at(i.uv + v * (f32(q) / 8.0 - 0.4375)); }
    c = mix(c, a * 0.125, smoothstep(1.0, 2.0, l));
  }
  return vec4f(c, 1.0);
}`;

export const BDOWN =
  U(0) +
  B(['src', 'sm:s']) +
  /* wgsl */ `
fn S(uv: vec2f) -> vec3f { return textureSampleLevel(src, sm, uv, 0.0).rgb; }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src)); let u = i.uv;
  let a = S(u + t * vec2f(-1, -1)); let b = S(u + t * vec2f(1, -1)); let c = S(u + t * vec2f(-1, 1));
  let d = S(u + t * vec2f(1, 1));
  let e = S(u + t * vec2f(-2, 0)) + S(u + t * vec2f(2, 0)) + S(u + t * vec2f(0, -2)) + S(u + t * vec2f(0, 2));
  return vec4f(min((a + b + c + d) * 0.125 + S(u) * 0.125 + e * (0.375 / 4.0), vec3f(30.0)), 1.0);
}`;
export const BUP =
  U(0) +
  B(['src', 'sm:s', 'K:vec4f']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src)); var c = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      c += textureSampleLevel(src, sm, i.uv + t * vec2f(f32(x), f32(y)), 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y)));
    }
  }
  return vec4f(c / 16.0, K.x);
}`;

export const FILM =
  U(0) +
  B(['src', 'blm', 'wide', 'sm:s']) +
  TONE_WGSL +
  /* wgsl */ `
fn h3(p: vec2f, s: f32) -> f32 {
  var q = fract(vec3f(p, s) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = i.uv - 0.5; let r2 = dot(q, q);
  var c = textureLoad(src, vec2i(i.pos.xy), 0).rgb;
  let b = textureSampleLevel(blm, sm, i.uv, 0.0).rgb;
  c = mix(c, b, P.grade.z);
  let wd = textureSampleLevel(wide, sm, i.uv, 0.0).rgb;
  c = toneExposure(c, wd);
  c *= vec3f(1.0 + P.grade2.w, 1.0, 1.0 - P.grade2.w);
  c *= 1.0 - P.grade.w * smoothstep(0.05, 0.6, r2);
  var o = toneCurve(c);
  let ol = lum(clamp(o, vec3f(0.0), vec3f(1.2)));
  let fr = (floor(P.fr.w * 60.0 + 0.25) % 997.0) * 0.37;
  let g = h3(floor(i.pos.xy * 0.75), fr) + h3(i.pos.xy, fr + 7.1) - 1.0;
  o += g * (P.grade2.x * (0.4 + 1.2 * ol * (1.0 - ol) * 2.0) + 0.002);
  return vec4f(clamp(o, vec3f(0.0), vec3f(1.0)), 1.0);
}`;
