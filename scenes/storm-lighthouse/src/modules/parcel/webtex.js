export const SEA_LOOK = {
  chopSharp: 0.8,
  chopLong: 0.7,
  chopMid: 1.4,
  chopFine: 1.6,
  chopCross: 0.95,
  macroN: 0.7,
  chopLight: 1.7,
  roughness: 0.16,
  macroAo: 0.65,
  macroTilt: 0.65,
  skyTint: 0.5,
  reflTint: 0.55,
  capCut: 0.7,
  capGain: 0.95,
  restGain: 0.85,
  rowsAmt: 0.35,
  coastReach: 22,
  coastAmt: 1.0,
  foamAmt: 1.0,
  webScale: 0.85,
  laceGain: 1.3,
  mottle: 1.0,
  edgeSoft: 0.15,
  veilAmt: 0.22,
  foamRelief: 1.5,
  seaWhite: 1.45,
  bubOpen: 0.35,
  bubGain: 0.7,
  seaGreen: 0.7,
  bodyGain: 1.5,
  crestGlow: 1.2,
  reflGain: 0.95,
  reflBlur: 0.1,
  reflKnee: 1.1,
  glintGain: 0.8,
  seaParcels: 0.45,
  nearR: 18,
  capSize: 0.8,
  tear: 0.9,
  chopBend: 4,
  chopSize: 1.0,
  capPick: 0.06,
  nearCap: 0.45,
  keyBody: 0.4,
  keyFoam: 0.6,
  filmAmt: 0.8,
  crisp: 1.0,
  rake: 1.0,
};

export const WEB_N = 1024;
export const WEB_BAKE = /* wgsl */ `
fn hsh(c: vec2i, n: i32, s: u32) -> vec3f {
  let w = ((c % n) + n) % n;
  var v = vec3u(u32(w.x), u32(w.y), s * 7919u + 13u) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn gr(c: vec2i, o: vec2i, n: i32, f: vec2f, s: u32) -> f32 { let a = hsh(c + o, n, s).x * 6.2831853; return dot(vec2f(cos(a), sin(a)), f - vec2f(o)); }
fn per(uv: vec2f, n: i32, s: u32) -> f32 {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(gr(c, vec2i(0, 0), n, f, s), gr(c, vec2i(1, 0), n, f, s), u.x), mix(gr(c, vec2i(0, 1), n, f, s), gr(c, vec2i(1, 1), n, f, s), u.x), u.y);
}
fn fbm(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 {
  var a = 0.5; var n = n0; var r = 0.0; var t = 0.0;
  for (var k = 0; k < 7; k++) { if (k >= oct) { break; } r += a * per(uv, n, s + u32(k)); t += a; a *= 0.55; n *= 2; }
  return r / t;
}
fn cells(uv: vec2f, n: i32, s: u32) -> vec3f {
  let p = uv * f32(n); let c = vec2i(floor(p)); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = vec2i(i, j); let h = hsh(c + o, n, s); let d = length(vec2f(o) + 0.1 + 0.8 * h.xy - f);
    if (d < d1) { d2 = d1; d1 = d; id = h.z; } else if (d < d2) { d2 = d; }
  } }
  return vec3f(d1, d2 - d1, id);
}
fn wall(c: vec3f, w: f32) -> f32 { let x = saturate(1.0 - c.y / (w * (0.6 + 0.8 * c.z))); return x * x * (1.5 - 0.5 * x); }
fn billow(c: vec3f) -> f32 { let x = saturate(1.0 - c.x * 1.15); return sqrt(x) * (0.7 + 0.3 * c.z); }
fn turb(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 {
  var a = 0.5; var n = n0; var r = 0.0; var t = 0.0;
  for (var k = 0; k < 6; k++) { if (k >= oct) { break; } r += a * (0.20 - abs(per(uv, n, s + u32(k)))); t += a; a *= 0.6; n *= 2; }
  return r / t;
}
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let uv = i.pos.xy / ${WEB_N}.0;
  let w1 = vec2f(fbm(uv, 5, 4, 1u), fbm(uv, 5, 4, 11u));
  let w2 = vec2f(fbm(uv + w1 * 0.1, 16, 4, 21u), fbm(uv + w1 * 0.1, 16, 4, 31u));
  let q = uv + w1 * 0.09 + w2 * 0.035;
  let patchN = fbm(q, 6, 6, 41u);
  let mid = fbm(q.yx + 0.3, 14, 5, 51u);
  let fineN = fbm(uv + w2 * 0.02, 80, 3, 61u);
  let th = saturate(0.5 + mid * 2.6 + patchN * 2.2);
  let qw = uv + w1 * 0.06 + w2 * 0.05;
  let c1 = cells(qw, 12, 71u); let c2 = cells(qw + 0.17, 26, 72u); let c3 = cells(qw + 0.41, 56, 73u); let c4 = cells(qw + 0.63, 120, 74u);
  let web = 0.22 * wall(c1, 0.3 + 0.5 * th) + 0.36 * wall(c2, 0.3 + 0.6 * th) + 0.34 * wall(c3, 0.35 + 0.6 * th) + 0.28 * wall(c4, 0.75);
  let strands = turb(uv + w1 * 0.08 + w2 * 0.05 + 0.2, 12, 5, 101u);
  let r = 0.5 + (web - 0.30) * 1.25 + strands * 0.9 + (mid + patchN) * 0.75 + fineN * 0.5;
  let g = 0.5 + patchN * 1.9 + mid * 1.1 + strands * 0.8 + fineN * 0.6;
  let d1 = cells(q + 0.5, 8, 82u); let d2 = cells(q + 0.2 + w2.yx * 0.03, 17, 83u); let d3 = cells(q + 0.8, 37, 84u); let d4 = cells(q + 0.1, 80, 85u);
  let bl = billow(d1) * 0.35 + billow(d2) * 0.3 + billow(d3) * 0.22 + billow(d4) * 0.13;
  let b = 0.5 + (bl - 0.5) * 1.3 + fbm(q + 0.5, 8, 5, 81u) * 1.6 + fineN * 0.4;
  let a = 0.5 + fbm(uv + w1 * 0.12 + w2 * 0.02 + 0.7, 4, 5, 91u) * 2.3;
  return saturate(0.5 + (vec4f(r, g, b, a) - vec4f(0.796, 0.514, 0.624, 0.504)) * vec4f(0.568, 0.709, 0.833, 0.800));
}`;
