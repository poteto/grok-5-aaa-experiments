import { MAXW, MAXJ } from './solver/wind.js';
export const MAXK = 24;

export const NORMAL_TUNE = { span: 2.0, gain: 1.15, maxSlope: 2.2 };
const nf = (x) => (+x).toFixed(3);
export const U_FLOATS = 8 + MAXK + MAXW * 16 + MAXJ * 12;

export const CHUNK = /* wgsl */ `
struct ph_U { area: vec4f /**/, wind: vec4f /**/, times: array<vec4f, ${MAXK / 4}>, w: array<vec4f, ${MAXW * 4 + MAXJ * 3}> };
@in uniform ph_u: ph_U;
@in texA ph_def;
fn ph_t(i: i32) -> f32 { return ph_u.times[i / 4][i % 4]; }
fn ph_uv(xz: vec2f) -> vec2f { return (xz - ph_u.area.xy) / ph_u.area.z + 0.5; }
fn ph_in(uv: vec2f) -> bool { return all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)); }
fn ph_key(t: f32) -> vec3f {
  let K = i32(ph_u.area.w); var i = K - 1;
  for (var k = 1; k < ${MAXK}; k++) { if (k >= K) { break; } if (t < ph_t(k)) { i = k - 1; break; } }
  let j = min(i + 1, K - 1);
  return vec3f(f32(i + 1), f32(j + 1), select(0.0, sat((t - ph_t(i)) / max(ph_t(j) - ph_t(i), 1e-4)), j > i));
}
fn physicsDeform(xz: vec2f, t: f32) -> GroundDeform {
  let uv = ph_uv(xz);
  if (ph_u.area.w < 1.0 || !ph_in(uv) || t <= ph_t(0)) { return GroundDeform(0.0, 0.0, 0.0, 0.0); }
  let k = ph_key(t); var d = textureSampleLevel(ph_def, sLin, uv, i32(k.x), 0.0);
  if (k.z > 0.0) { d = mix(d, textureSampleLevel(ph_def, sLin, uv, i32(k.y), 0.0), k.z); }
  return GroundDeform(d.x, d.y, d.z, d.w);
}
fn ph_h(uv: vec2f, k: vec3f) -> f32 {
  let a = textureSampleLevel(ph_def, sLin, uv, i32(k.x), 0.0).x;
  if (k.z <= 0.0) { return a; }
  return mix(a, textureSampleLevel(ph_def, sLin, uv, i32(k.y), 0.0).x, k.z);
}
fn physicsDeformNormal(xz: vec2f, n: vec3f, t: f32) -> vec3f {
  let uv = ph_uv(xz);
  if (ph_u.area.w < 1.0 || !ph_in(uv) || t <= ph_t(0)) { return n; }
  let k = ph_key(t); let e = ${nf(NORMAL_TUNE.span)} / f32(textureDimensions(ph_def).x); let m = ph_u.wind.w * ${nf(0.5 * NORMAL_TUNE.gain)} / (e * ph_u.area.z);
  var g = vec2f(ph_h(uv + vec2f(e, 0), k) - ph_h(uv - vec2f(e, 0), k), ph_h(uv + vec2f(0, e), k) - ph_h(uv - vec2f(0, e), k)) * m;
  g *= inverseSqrt(1.0 + dot(g, g) / ${nf(NORMAL_TUNE.maxSlope ** 2)});
  return normalize(n - vec3f(g.x, 0.0, g.y) * max(n.y, 0.0));
}
fn physicsDeformCover(xz: vec2f) -> f32 { let uv = ph_uv(xz); if (!ph_in(uv)) { return 0.0; } return textureSampleLevel(ph_def, sLin, uv, 0, 0.0).x; }
fn physicsSoftContact(p: vec3f, planePoint: vec3f, n: vec3f, thickness: f32, press: f32) -> vec3f {
  let th = max(thickness, 1e-3); let r = p - planePoint; let h = dot(r, n); let rad = r - n * h;
  let k = th * (0.15 + 0.6 * sat(press));
  let hh = max(h, h * 0.5 + 0.5 * sqrt(h * h + k * k * 0.25) - k * 0.05);
  let sq = hh - h; let l = length(rad);
  let bulge = (0.6 * sq + 0.25 * k * sat(1.0 - abs(h - 0.4 * k) / k)) * min(1.0, l / (0.5 * th));
  return planePoint + rad + rad / max(l, 1e-4) * bulge * 0.8 + n * (hh);
}
//
fn physicsDrape(p: vec3f, base: vec3f, n: vec3f, margin: f32, soft: f32) -> vec3f {
  let r = p - base; let h = dot(r, n) - margin; let k = max(soft, 1e-3);
  if (h >= k) { return p; }
  //
  let q = max(h + k, 0.0); let lift = q * q / (4.0 * k) - h;
  let rad = r - n * (h + margin); let l = length(rad);
  return p + n * lift + rad / max(l, 1e-3) * min(lift * 0.15, 0.5) * min(1.0, l);
}
fn ph_amb(p: vec3f, t: f32) -> vec3f {
  let d = normalize(ph_u.wind.xy); let sp = ph_u.wind.z; let s = dot(p.xz, d) * 0.012;
  let g = 1.0 + 0.22 * sin(t * 0.43 - s * 1.3) + 0.12 * sin(t * 1.1 + p.z * 0.02 - s);
  let c = 0.15 * sp * sin(t * 0.31 + p.x * 0.015 + p.y * 0.01);
  return vec3f(d.x * sp * g - d.y * c, 0.0, d.y * sp * g + d.x * c);
}
fn physicsWash(p: vec3f, t: f32) -> vec4f {
  var a3 = vec3f(0.0); var sc = 0.0;
  for (var i = 0; i < ${MAXW}; i++) {
    let A = ph_u.w[i * 4]; if (A.x > 9e4) { break; }
    let a = t - A.x; let D = A.y; if (a < -0.5 * D || a > A.w + 4.5) { continue; }
    let B = ph_u.w[i * 4 + 1]; let R = B.w; var r = p - B.xyz; if (dot(r.xz, r.xz) > 25.0 * R * R) { continue; }
    let C = ph_u.w[i * 4 + 2]; let H = ph_u.w[i * 4 + 3];
    let s = dot(r, C.xyz); let cs = clamp(s, 0.0, C.w); r -= C.xyz * cs;
    let rr = length(r) / (R * (1.0 - 0.25 * sat(cs / (R * 2.0))));
    let ac = a - min(1.5, cs / max(4.0, A.z)) * 0.6;
    let q = cs / (1.5 * R);
    var col = A.z * smoothstep(-0.5 * D, 0.0, ac) * exp(-max(0.0, ac) / (0.7 * D)) * (1.0 - smoothstep(0.6, 1.3, rr)) / (1.0 + q * q);
    if (s > C.w) { col = 0.0; }
    if (H.w > 0.0) { col *= 1.0 - 0.7 * smoothstep(C.w - 0.6 * R, C.w, s); }
    a3 += C.xyz * col;
    if (H.w <= 0.0) { continue; }
    let o = p - H.xyz; let rl = length(o.xz) + 1e-4; let dn = o.xz / rl; let h = o.y; let aj = a - A.w;
    let front = H.w * 0.9 * max(0.0, aj + 0.3) + 0.5 * R; let th = 0.12 * R + 0.1 * rl;
    let vert = select(exp(-max(0.0, h) / (th * 2.2)) * smoothstep(-6.0, -1.0, h), 0.0, h < -6.0);
    let rad = select(pow(R / max(rl, 1e-3), 1.1), rl / R, rl < R) * (1.0 - smoothstep(front * 0.7, front * 1.15, rl)) * (1.0 - smoothstep(3.2 * R, 5.0 * R, rl));
    let ar = aj - max(0.0, rl - R) / max(4.0, H.w * 0.8);
    let u = H.w * 1.05 * rad * select(1.0, smoothstep(0.0, 0.15, a), A.w > 0.0) * smoothstep(-0.5 * D, 0.1, ar) * exp(-max(0.0, ar) / (1.1 * D)) * (1.0 + 0.5 * dot(dn, C.xz));
    a3 += vec3f(dn.x, 0.25 * smoothstep(front * 0.5, front, rl), dn.y) * u * vert;
    sc += (u + 0.3 * col) * (1.0 - smoothstep(0.0, th * 4.0, h)) / 16.0;
  }
  return vec4f(a3, sat(sc));
}
fn physicsWind(p: vec3f, t: f32) -> vec3f {
  var v = ph_amb(p, t) + physicsWash(p, t).xyz;
  for (var i = 0; i < ${MAXJ}; i++) {
    let b = ${MAXW * 4} + i * 3; let C = ph_u.w[b + 2]; if (t < C.x || t > C.y) { continue; }
    let A = ph_u.w[b]; let B = ph_u.w[b + 1]; var r = p - A.xyz;
    if (C.w > 0.5) { v += B.xyz * (1.0 - smoothstep(0.7 * A.w, A.w, length(r))); continue; }
    let s = dot(r, B.xyz); if (s < 0.0 || s > C.z) { continue; }
    r -= B.xyz * s;
    v += B.xyz * B.w * (1.0 - smoothstep(0.3, 1.2, length(r) / (A.w + 0.12 * s))) * (1.0 - smoothstep(0.5 * C.z, C.z, s)) * (1.0 - 0.5 * s / C.z);
  }
  return v;
}
//
fn ph_ci(a: f32, rise: f32, tau: f32) -> f32 { let u = clamp(a + rise, 0.0, rise); return 0.5 * u * u / rise + tau * (1.0 - exp(-max(a, 0.0) / tau)); }
fn ph_gust(p: vec3f, t0: f32, t1: f32) -> vec3f {
  let d = normalize(ph_u.wind.xy); let sp = ph_u.wind.z; let s = dot(p.xz, d) * 0.012; let c = p.x * 0.015 + p.y * 0.01;
  let g = sp * ((t1 - t0) - 0.22 / 0.43 * (cos(t1 * 0.43 - s * 1.3) - cos(t0 * 0.43 - s * 1.3)) - 0.12 / 1.1 * (cos(t1 * 1.1 + p.z * 0.02 - s) - cos(t0 * 1.1 + p.z * 0.02 - s)));
  let x = -0.15 * sp / 0.31 * (cos(t1 * 0.31 + c) - cos(t0 * 0.31 + c));
  return vec3f(d.x * g - d.y * x, 0.0, d.y * g + d.x * x);
}
fn physicsDrift(p: vec3f, t0: f32, t1: f32) -> vec3f {
  let dt = t1 - t0; if (dt <= 0.0) { return vec3f(0.0); }
  var d = ph_gust(p, t0, t1); var push = vec3f(0.0);
  let mean = vec3f(ph_u.wind.x, 0.0, ph_u.wind.y) * ph_u.wind.z;
  for (var i = 0; i < ${MAXW}; i++) {
    let A = ph_u.w[i * 4]; if (A.x > 9e4 || t1 < A.x - A.y) { break; }
    if (t0 > A.x + A.w + 12.0) { continue; }
    let q0 = p + mean * max(A.x - t0, 0.0) + push;
    let B = ph_u.w[i * 4 + 1]; let R = B.w; var r = q0 - B.xyz; if (dot(r.xz, r.xz) > 36.0 * R * R) { continue; }
    let C = ph_u.w[i * 4 + 2]; let H = ph_u.w[i * 4 + 3]; let D = A.y;
    //
    let s = dot(r, C.xyz); let cs = clamp(s, 0.0, C.w); r -= C.xyz * cs; let q = cs / (1.5 * R);
    let keep = select(1.0 - 0.7 * smoothstep(C.w - 0.6 * R, C.w, s), 1.0, H.w <= 0.0) * smoothstep(-0.2 * R, 0.0, C.w - s);
    let mag = A.z * keep * (1.0 - smoothstep(0.6, 1.3, length(r) / R)) * (1.0 - smoothstep(5.0 * R, 6.0 * R, length(q0.xz - B.xz))) / (1.0 + q * q);
    var turn = 0.0; //
    if (mag > 0.01) {
      let ts = A.x + min(1.5, cs / max(4.0, A.z)) * 0.6;
      let L = mag * (ph_ci(t1 - ts, 0.5 * D, 0.7 * D) - ph_ci(t0 - ts, 0.5 * D, 0.7 * D));
      let room = max(C.w - cs, 0.5) + select(0.0, 30.0, H.w <= 0.0); let Lc = L / (1.0 + L / room);
      push += C.xyz * Lc; turn = 0.6 * (L - Lc);
    }
    if (H.w <= 0.0) { continue; }
    //
    let o = q0 - H.xyz; let rl = length(o.xz) + 0.05; let dn = o.xz / rl;
    let th = 0.12 * R + 0.1 * rl; let vert = exp(-max(0.0, o.y) / (th * 2.2)) * smoothstep(-10.0, -2.0, o.y) * (1.0 - smoothstep(5.0 * R, 6.0 * R, length(q0.xz - B.xz)));
    let re = max(rl, 0.6 * R);
    let rad = pow(R / max(re, R), 1.1) * smoothstep(0.0, 0.6 * R, rl) * (1.0 - smoothstep(3.2 * R, 5.0 * R, rl));
    let sp = H.w * 1.05 * rad * vert * (1.0 + 0.5 * dot(dn, C.xz));
    if (sp < 0.01 && turn <= 0.0) { continue; }
    let ts = A.x + A.w + max(0.0, rl - R) / max(4.0, H.w * 0.8);
    let c0 = max(t0, min(A.x, ts)); let L = sp * (ph_ci(max(t1, c0) - ts, 0.5 * D, 1.1 * D) - ph_ci(c0 - ts, 0.5 * D, 1.1 * D)) + turn * smoothstep(0.0, 0.4 * R, rl);
    //
    let Lm = sqrt(re * re + 2.0 * re * L) - re;
    push += vec3f(dn.x, 0.12, dn.y) * Lm;
  }
  d += push;
  for (var i = 0; i < ${MAXJ}; i++) {
    let b = ${MAXW * 4} + i * 3; let C = ph_u.w[b + 2]; let span = min(t1, C.y) - max(t0, C.x); if (span <= 0.0) { continue; }
    let A = ph_u.w[b]; let B = ph_u.w[b + 1]; var r = p - A.xyz;
    if (C.w > 0.5) { d += B.xyz * span * (1.0 - smoothstep(0.7 * A.w, A.w, length(r))); continue; }
    let s = dot(r, B.xyz); if (s < 0.0 || s > C.z) { continue; }
    r -= B.xyz * s;
    d += B.xyz * min(C.z - s, span * B.w * (1.0 - smoothstep(0.3, 1.2, length(r) / (A.w + 0.12 * s))) * (1.0 - smoothstep(0.5 * C.z, C.z, s)) * (1.0 - 0.5 * s / C.z));
  }
  return d;
}
`;
