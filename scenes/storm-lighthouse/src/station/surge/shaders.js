import { PARCEL_LIGHT, BODY } from '../../legacy/waterlight.js';
import { TRANSPORT_SWITCH } from '../../legacy/waterlight.js';
import { KEYS, STRIDE } from './parcels.js';

export const FSV = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const UBI = (D, V) =>
  '\n// #include gilair\n' +
  /* wgsl */ `
fn tOff(bit: u32) -> bool { return false; }
${PARCEL_LIGHT.replace(TRANSPORT_SWITCH, '')}
${BODY}
const NX = ${D.nx}; const NZ = ${D.nz}; const CELL = ${D.c.toFixed(4)};
const ORG = vec2f(${D.x0.toFixed(3)}, ${D.z0.toFixed(3)});
const EXT = vec2f(${(D.nx * D.c).toFixed(3)}, ${(D.nz * D.c).toFixed(3)});
const VN = vec3i(${V.n.join(',')}); const VO = vec3f(${V.o.map((v) => v.toFixed(2)).join(',')}); const VS = ${V.s.toFixed(3)};
const WINDV = vec2f(0.9406, 0.3402);
struct Uni { a: vec4f, look: vec4f, look2: vec4f, b: vec4u };
fn guv(xz: vec2f) -> vec2f { return (xz - ORG) / EXT; }
fn vuv(p: vec3f) -> vec3f { return (p - VO) / (vec3f(VN) * VS); }
fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p + vec3f(0, 0.3, 0), 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p); }
  return mix(0.12, 1.0, textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.001)) * sunGate(p) * step(0.5, frame.keyDir.w);
}
fn fLight(p: vec3f, n: vec3f, v: vec3f, thick: f32, occ: f32, sh: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let alb = vec3f(0.74, 0.78, 0.82);
  let dome = normalize(vec3f(L.x, 1.0, L.z));
  let nn = normalize(mix(vec3f(0, 1, 0), n, 0.35 + 0.4 * thick));
  let form = mix(1.0, 0.62 + 0.6 * saturate(dot(n, dome) * 0.7 + 0.4), 0.4 + 0.6 * thick);
  let gsh = gairShore(p, n);
  var c: vec3f;
  if (gairOn()) {
    var fl = vec3f(0.0); if (lookOn()) { fl = lookSkyFill(vec3f(0.0, 1.0, 0.0)) * 0.5 * (0.4 + 0.6 * thick) * 1.6; }
    c = (ambientDiffuse(nn) * 1.25 * 1.12 + fl) * gsh.rgb;
  } else {
  c = ambientDiffuse(nn) * form * 1.25;
  if (lookOn()) { c += lookSkyFill(n) * 0.5 * (0.4 + 0.6 * thick); }
  }
  c *= occ;
  let K = frame.keyColor.rgb * sh * 0.55 * mix(1.0, gsh.w, 0.5);
  let mi = dot(n, L);
  let diff = saturate((mi + 0.1) / 1.1) * INV_PI;
  let thru = min(phaseHG(dot(-v, L), 0.5), 0.5) * 0.5 * (1.0 - 0.6 * thick) + 0.08 * INV_PI;
  c += K * (diff + thru);
  c *= alb;
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); c += alb * frame.flashColor.rgb * (0.25 * min(f.w, 4.0)) * INV_PI * saturate(dot(n, f.xyz) * 0.7 + 0.3) * occ; }
  if (frame.beamOrigin.w > 0.0) { for (var b = 0; b < 2; b++) { let bl = beamLight(b, p); if (bl.w > 0.0) { c += alb * frame.beamColor.rgb * bl.w * INV_PI * 0.4; } } }
  return c;
}
fn waterLight(p: vec3f, n: vec3f, v: vec3f, thick: f32, occ: f32, sh: f32, air: f32, thin: f32) -> vec3f {
  let white = fLight(p, n, v, thick, occ, sh);
  let L = frame.keyDir.xyz;
  let thru = (ambientDiffuse(normalize(vec3f(-v.x, 0.5, -v.z))) + frame.keyColor.rgb * sh * 0.1 * min(phaseHG(dot(-v, L), 0.55), 0.8)) * vec3f(0.3, 0.5, 0.5) * thin;
  let green = white * vec3f(0.42, 0.55, 0.57) + thru * 0.5;
  return mix(green, white, smoothstep(0.1, 0.85, air));
}
`;

export const STATE = /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> cache: array<vec2u>;
@group(1) @binding(2) var<storage, read> cmap: array<vec4i>; //
@group(1) @binding(3) var oA: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var oB: texture_storage_2d<rgba16float, write>;
struct St { h: f32, f: f32, w: f32, v: vec2f, g: f32 };
fn one(c: vec2u) -> St { let d = f32(c.x & 65535u) / 65535.0; return St(d * d * 6.0, f32((c.x >> 16u) & 255u) / 255.0, f32(c.x >> 24u) / 255.0, (vec2f(f32(c.y & 255u), f32((c.y >> 8u) & 255u)) - 128.0) / 10.6, f32((c.y >> 16u) & 255u) / 255.0); }
fn st(i: u32) -> St {
  var a = one(cache[u.b.x + i]); var b = one(cache[u.b.y + i]); let k = u.a.y;
  if (a.h <= 0.0) { a.v = b.v; a.f = b.f; } if (b.h <= 0.0) { b.v = a.v; b.f = a.f; }
  return St(mix(a.h, b.h, k), mix(a.f, b.f, k), mix(a.w, b.w, k), mix(a.v, b.v, k), mix(a.g, b.g, k));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (i32(g.x) >= NX || i32(g.y) >= NZ) { return; }
  let m = cmap[i32(g.y) * NX + i32(g.x)];
  var s = St(0.0, 0.0, 0.0, vec2f(0.0), 0.0);
  if (m.y >= 0) { s = st(u32(m.y)); }
  let own = select(0.0, 1.0, m.x >= 0);
  textureStore(oA, g.xy, vec4f(s.h, s.f, s.v));
  textureStore(oB, g.xy, vec4f(s.w, s.h * own, f32(m.z) / 255.0, f32(m.w) * (1.0 + s.g)));
}`;

export const SMOOTH = /* wgsl */ `
@group(1) @binding(0) var inB: texture_2d<f32>;
@group(1) @binding(1) var inS: texture_2d<f32>;
@group(1) @binding(2) var oC: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var oE: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); if (c.x >= NX || c.y >= NZ) { return; }
  var b0 = textureLoad(inS, c, 0).x;
  if (textureLoad(inB, c, 0).w < 0.5) { textureStore(oC, c, vec4f(0.0)); textureStore(oE, c, vec4f(b0, 1.0, 0, 0)); return; }
  var top = -99.0; var tw = 0.0; var tb = 0.0;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(NX - 1, NZ - 1)); let b = textureLoad(inS, q, 0).x;
    let own = textureLoad(inB, q, 0).y;
    if (b > b0 + 0.8 && own > 0.02 && i * i + j * j <= 4) { tb += b; tw += 1.0; }
  } }
  let selfh = textureLoad(inB, c, 0).y;
  if (tw > 0.0 && selfh < 0.1) { b0 = tb / tw; }
  var hs = 0.0; var ws = 0.0; var wide = 0.0; var ww = 0.0; var gr = vec2f(0.0); var cov = 0.0; var cw = 0.0;
  for (var j = -4; j <= 4; j++) { for (var i = -4; i <= 4; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(NX - 1, NZ - 1));
    let b = textureLoad(inS, q, 0).x;
    let r2 = f32(i * i + j * j); let w = exp(-r2 / 2.2); let w2 = exp(-r2 / 9.0); let w3 = exp(-r2 / 3.0);
    cw += w3; if (b > b0 - 0.7) { cov += w3; }
    if (abs(b - b0) > 0.8) { continue; }
    let h = textureLoad(inB, q, 0).y;
    hs += h * w; ws += w; wide += h * w2; ww += w2;
    gr += vec2f(f32(i), f32(j)) * h * w2;
  } }
  let wf = max(wide, 1e-4);
  let rim = cov / cw;
  textureStore(oC, c, vec4f(max(hs / max(ws, 1e-4), 0.0) * mix(0.6, 1.0, saturate(rim)), wide / max(ww, 1e-3), gr / max(wf, 0.5) * CELL));
  textureStore(oE, c, vec4f(b0, rim, 0, 0));
}`;

const GRID = (grp) => /* wgsl */ `
@group(${grp}) @binding(0) var<uniform> u: Uni;
@group(${grp}) @binding(1) var gA: texture_2d<f32>;   //
@group(${grp}) @binding(2) var gB: texture_2d<f32>;   //
@group(${grp}) @binding(3) var gS: texture_2d<f32>;   //
@group(${grp}) @binding(4) var laceT: texture_2d<f32>;
fn sA(xz: vec2f) -> vec4f { return textureSampleLevel(gA, sampClamp, guv(xz), 0.0); }
fn sB(xz: vec2f) -> vec4f { return textureSampleLevel(gB, sampClamp, guv(xz), 0.0); }
fn sS(xz: vec2f) -> vec4f { return textureSampleLevel(gS, sampClamp, guv(xz), 0.0); }
fn lace(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(laceT, sampRepeat, uv, lod); }
`;

const FLOW = /* wgsl */ `
fn rivulets(u: f32, v: f32, cell: f32, w: f32, px: f32, keep: f32, seed: f32) -> f32 {
  let c = floor(u / cell);
  let h1 = fract(sin(c * 127.1 + seed) * 43758.5453); let h2 = fract(sin(c * 311.7 + seed * 1.7) * 43758.5453);
  if (h1 > keep) { return 0.0; }
  let ph = h2 * 40.0;
  let mid = (c + 0.3 + 0.4 * h2) * cell + (sin(v * 0.45 + ph) * 0.12 + sin(v * 1.4 + ph * 1.7) * 0.03) * cell;
  let seg = sin(v * (0.35 + 0.3 * h2) + ph * 2.1) + 0.5 * sin(v * 1.3 + ph);
  let on = smoothstep(-1.0, -0.2, seg);
  let ww = w * (0.6 + 0.8 * fract(h2 * 7.3)) * (0.4 + 0.6 * on);
  let e = max(ww, px * 0.8);
  return (1.0 - smoothstep(e * 0.5, e * 1.3, abs(u - mid))) * min(1.0, ww / e * 1.3) * on;
}
fn lp(k: f32) -> f32 { return fract(frame.camPos.w / 24.0 * k); }
fn con(v: vec4f, w: f32) -> vec4f { return 0.5 + (v - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w) + 0.05); }
fn flowLite(xz: vec2f, v: vec2f, lod: f32, sc: f32) -> vec4f {
  let p0 = fract(lp(16.0) + lace(xz / 23.0, 3.0).a); let w = 1.0 - abs(2.0 * p0 - 1.0); let vv = v / (1.0 + length(v) / 8.0) * 1.5;
  return con(mix(lace((xz - vv * (fract(p0 + 0.5) - 0.5)) / sc + 0.37, lod), lace((xz - vv * (p0 - 0.5)) / sc, lod), w), w);
}
fn flowTex(xz: vec2f, v: vec2f, lod: f32, sc: f32) -> vec4f {
  let sp = length(v);
  let jit = lace(xz / 23.0, 3.0).a;
  let cyc = 1.5; let p0 = fract(lp(16.0) + jit); let p1 = fract(p0 + 0.5); let w = 1.0 - abs(2.0 * p0 - 1.0);
  let vv = v / (1.0 + sp / 8.0);
  let a = lace((xz - vv * (p0 - 0.5) * cyc) / sc, lod);
  let b = lace((xz - vv * (p1 - 0.5) * cyc) / sc + 0.37, lod);
  var r = con(mix(b, a, w), w);
  let ang = atan2(v.y, v.x + 1e-5) / TAU * 12.0 + 12.0;
  let sec = floor(ang); let fs = smoothstep(0.35, 0.65, fract(ang));
  var st = 0.0;
  for (var k = 0; k < 2; k++) {
    let an = (sec + f32(k)) / 12.0 * TAU; let d = vec2f(cos(an), sin(an)); let q = vec2f(-d.y, d.x);
    let m = vec2f(dot(xz, q) / (sc * 1.1), dot(xz, d) / (sc * 1.8));
    let o = sp / (1.0 + sp / 8.0) * cyc / (sc * 1.8);
    let s0 = lace(m - vec2f(0.0, o * (p0 - 0.5)) + f32(k) * 0.21, lod).g; let s1 = lace(m - vec2f(0.0, o * (p1 - 0.5)) + 0.5, lod).g;
    st += (0.5 + (mix(s1, s0, w) - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w))) * select(1.0 - fs, fs, k == 1);
  }
  r.y = mix(r.z, st, 0.9 * smoothstep(0.2, 1.5, sp));
  return r;
}
`;

export const DECAL =
  GRID(2) +
  FLOW +
  FSV +
  /* wgsl */ `
fn ldep(px: vec2i) -> f32 { return linearDepth(textureLoad(sceneDepthCopy, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0)); }
fn wpos(px: vec2i) -> vec3f { let q = clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1); return worldFromDepth((vec2f(q) + 0.5) * frame.resolution.zw, textureLoad(sceneDepthCopy, q, 0)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let d = textureLoad(sceneDepthCopy, px, 0);
  if (d <= 0.0) { discard; }
  let P = worldFromDepth(fc.xy * frame.resolution.zw, d);
  let g = guv(P.xz);
  if (P.y > 21.0 || P.y < -6.0 || any(g < vec2f(0.01)) || any(g > vec2f(0.99))) { discard; }
  let B = sB(P.xz);
  var trail = 0.0; var down = vec2f(0.0);
  if (B.z < 0.7 && B.w > 0.0) {
    let e = 4.0;
    let gx = sS(P.xz - vec2f(e, 0)).x - sS(P.xz + vec2f(e, 0)).x; let gz = sS(P.xz - vec2f(0, e)).x - sS(P.xz + vec2f(0, e)).x;
    down = vec2f(gx, gz) / (length(vec2f(gx, gz)) + 0.5);
    let sd = vec2f(-down.y, down.x);
    for (var k = 0; k < 6; k++) {
      let fk = f32(k); let q = P.xz - down * (fk * 1.3 - 0.5) + sd * (select(-1.0, 1.0, (k & 1) == 0) * (1.0 + fk * 0.4));
      let rise = sS(q).x - P.y;
      let wt = smoothstep(15.0, 4.0, rise) * smoothstep(-5.0, -1.5, rise);
      trail += max(sB(q).w - 1.0, 0.0) * wt * (1.25 - fk * 0.1);
    }
    trail /= 4.2;
  }
  if (B.x < 0.02 && trail < 0.02) { discard; }
  let A = sA(P.xz); let S = sS(P.xz);
  let rel = P.y - S.y;
  if (rel > 1.2 && trail < 0.02) { discard; }
  let sea = oceanHeightAt(P.xz); if (P.y < sea - 0.6) { discard; }
  let z = linearDepth(d); let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let V = normalize(frame.camPos.xyz - P);
  let r0 = wpos(px + vec2i(1, 0)) - P; let l0 = P - wpos(px - vec2i(1, 0)); let d0 = wpos(px + vec2i(0, 1)) - P; let u0 = P - wpos(px - vec2i(0, 1));
  var N = normalize(cross(select(u0, d0, dot(d0, d0) < dot(u0, u0)), select(l0, r0, dot(r0, r0) < dot(l0, l0))) + 1e-9);
  if (dot(N, V) < 0.0) { N = -N; }
  let wall = max(smoothstep(0.35, 1.2, -rel), 1.0 - smoothstep(0.3, 0.6, N.y));
  let h = A.x; let sp = length(A.zw);
  let lod = max(log2(pm * 512.0 / 7.0), 0.0);
  var cover = 0.0; var nb = N; var wet = B.x;
  if (wall < 0.99) {
    let T = flowTex(P.xz, select(S.zw * 0.6, A.zw, sp > 0.4), lod, 7.0);
    let T2 = flowTex(P.xz + 3.1, A.zw * 0.8, lod + 1.2, 3.1);
    let pat = 0.5 + (T.x - 0.5) * 0.7 + (T.y - 0.5) * 0.8 + (T2.z - 0.5) * 0.5 + (T.w - 0.5) * 0.6;
    let amt = smoothstep(0.03, 0.3, B.y) * (0.1 + 0.45 * A.y) + 0.05 * B.x * smoothstep(0.5, 1.0, B.x);
    cover = smoothstep(-0.05, 0.3, pat - (1.05 - amt)) * smoothstep(0.0, 0.2, amt);
    let rock = 1.0 - smoothstep(0.3, 0.7, B.z);
    if (rock > 0.0) {
      let d = normalize(S.zw + 1e-3);
      let an = round(atan2(d.y, d.x) / (TAU / 12.0)) * (TAU / 12.0); let fd = vec2f(cos(an), sin(an));
      let m = vec2f(dot(P.xz, vec2f(-fd.y, fd.x)) / 3.0, dot(P.xz, fd) / 9.0 - lp(18.0));
      let rv = lace(m, lod).y * 0.7 + lace(m * vec2f(2.3, 2.0), lod + 1.0).y * 0.3;
      let run = smoothstep(0.04, 0.25, B.y) * smoothstep(0.5, 2.5, sp) * (0.4 + A.y);
      let rc = smoothstep(0.0, 0.12, rv - (0.92 - 0.25 * saturate(run))) * smoothstep(0.05, 0.4, run) * 0.6;
      cover = mix(cover, rc, rock);
    }
    nb = normalize(N + vec3f(T2.z - 0.5, 0.4, T.y - 0.5) * 0.8);
  }
  var wc = 0.0;
  if (wall > 0.01) {
    let falld = max(-rel, 0.0); let tf = sqrt(falld + 0.3) * 1.6;
    let an = round(atan2(S.w, S.z + 1e-5) / (TAU / 16.0)) * (TAU / 16.0);
    let along = dot(P.xz, vec2f(-sin(an), cos(an)));
    let l1 = max(log2(pm * 512.0 / 5.0), 0.0);
    let s1 = lace(vec2f(along / 4.0, tf / 3.0 - lp(20.0)), l1);
    let s2 = lace(vec2f(along / 9.0 + 0.3, tf / 5.0 - lp(12.0)), l1);
    let lane = lace(vec2f(along / 13.0, 0.31), 0.5).y;
    let amt = saturate(h * 6.0 + 0.5 * smoothstep(0.6, 1.0, B.x)) * smoothstep(-12.0, -4.0, rel);
    let pat = s1.y * 0.5 + s2.y * 0.3 + s2.x * 0.3 + (lane - 0.5) * 0.8;
    wc = smoothstep(0.0, 0.35, pat - (1.1 - amt * 0.8)) * 0.75 * smoothstep(0.4, 1.0, amt) * 0.6 * smoothstep(0.55, 0.8, lane);
    nb = normalize(mix(nb, N + vec3f(0.0, (s1.y - 0.5), 0.0) * 0.6 + (s1.xyz - 0.5) * 0.4, wall));
  }
  var a = saturate(mix(cover, wc, wall) * u.look.z) * smoothstep(-0.6, 0.1, P.y - sea) * (1.0 - smoothstep(0.5, 1.2, rel)) * 0.9;
  var rkT = 1.0;
  let rkK = 1.0 - smoothstep(0.3, 0.7, B.z);
  if (trail > 0.02 && rkK > 0.0) {
    let wob = lace(P.xz / 27.0 + P.y / 40.0, 2.0).w - 0.5;
    let ax = vec2f(0.92, 0.39); let az = vec2f(-0.39, 0.92);
    let c1 = dot(P.xz, ax); let c2 = dot(P.xz, az);
    let wob2 = lace(P.zy / 13.0 + P.x / 30.0, 2.0).w - 0.5;
    let u1 = c1 + wob * 6.0 + wob2 * 2.5; let u2 = c2 - wob * 6.0 - wob2 * 2.5;
    let wgt = smoothstep(0.35, 0.65, abs(dot(down, az)) / (abs(dot(down, ax)) + abs(dot(down, az)) + 1e-3));
    let v1 = (P.y + c2 * 0.25) / 40.0; let v2 = (P.y + c1 * 0.25) / 40.0;
    let run = lp(4.0); let l = max(log2(pm * 512.0 / 10.0), 0.0);
    let gul0 = con(mix(lace(vec2f(u2 / 24.0, v2 * 0.6), max(l - 0.5, 0.0)), lace(vec2f(u1 / 24.0, v1 * 0.6), max(l - 0.5, 0.0)), wgt), wgt);
    let gul = vec4f(gul0.x, mix(gul0.y, gul0.z, 0.55), gul0.zw);
    let mv = con(mix(lace(vec2f(u2 / 13.0, v2 * 1.5 + run), l), lace(vec2f(u1 / 13.0 + 0.3, v1 * 1.5 + run), l), wgt), wgt);
    let big = con(mix(lace(vec2f(u2 / 40.0, v2 * 0.4), 1.0), lace(vec2f(u1 / 40.0 + 0.6, v1 * 0.4), 1.0), wgt), wgt);
    let pulse = con(mix(lace(vec2f(u2 / 22.0 + 0.2, v2 * 2.0 + run * 2.0), l), lace(vec2f(u1 / 22.0 + 0.5, v1 * 2.0 + run * 2.0), l), wgt), wgt).w - 0.5;
    let fld = (gul.y - 0.5) * 2.2 + (mv.z - 0.5) * 1.0 + (big.w - 0.5) * 2.4 + pulse * 1.4 + min(trail, 1.0) * 1.0 - 0.98;
    let steepK = mix(0.6, 1.0, smoothstep(0.4, 0.8, length(down))) * mix(0.6, 1.0, 1.0 - smoothstep(0.4, 0.9, N.y));
    let ru = select(u2, u1, wgt > 0.5); let rv2 = select(v2, v1, wgt > 0.5) * 40.0;
    let keepR = saturate(min(trail, 1.0) * 0.9 + (big.w - 0.5) * 1.2) * 0.8;
    let body2 = max(rivulets(ru, rv2, 5.5, 0.45, pm, keepR, 3.7), rivulets(ru + 2.0, rv2 * 1.1, 3.1, 0.25, pm, keepR * 0.6, 8.1) * 0.7) * 0.9 + 0.6 * smoothstep(0.0, 1.0, fld);
    let rkL = saturate(body2 * (0.55 + 0.7 * mv.y) * smoothstep(0.06, 0.4, trail)) * steepK * 0.85 * (1.0 - 0.7 * smoothstep(11.0, 16.0, P.y)) * smoothstep(-0.3, 0.8, P.y - sea);
    rkT = mix(1.0, 0.95 * (0.8 + 0.45 * body2 * mv.y + 0.5 * pulse), rkK);
    a = mix(a, max(a * 0.5, rkL * saturate(u.look.z)), rkK);
  }
  let sh = keyVis(P + N * 0.2);
  let col = foamKnee(fLight(P, nb, V, 0.6, 0.9, sh) * u.look.x * rkT, z);
  let nf = normalize(mix(N, vec3f(0, 1, 0), 0.6 * (1.0 - wall)) + (nb - N) * 0.5);
  let fr = 0.03 + 0.5 * pow(1.0 - saturate(dot(nf, V)), 5.0);
  let rf = reflect(-V, nf);
  let sheen = envRadiance(normalize(vec3f(rf.x, max(rf.y, 0.03), rf.z)), 0.25) * frame.keyColor.w * fr;
  let wa = max(select(wet, 0.0, rel > 1.2), saturate(trail * 2.0) * rkK * 0.4) * (1.0 - a) * mix(0.35, 0.18, wall) * smoothstep(-0.3, 0.3, P.y - sea) * saturate(u.look.z);
  return vec4f(col * a + sheen * wa * 0.8, a + wa);
}`;

export const SURFACE =
  GRID(2) +
  FLOW +
  /* wgsl */ `
@group(2) @binding(5) var<storage, read> quads: array<u32>;
@group(2) @binding(6) var gC: texture_2d<f32>;
@group(2) @binding(7) var gE: texture_2d<f32>;
fn bedAt(c: vec2i) -> f32 { return textureLoad(gE, clamp(c, vec2i(0), vec2i(NX - 1, NZ - 1)), 0).x; }
fn hAt(c: vec2i) -> f32 { return textureLoad(gC, clamp(c, vec2i(0), vec2i(NX - 1, NZ - 1)), 0).x; }
fn sC(xz: vec2f) -> vec4f { return textureSampleLevel(gC, sampClamp, guv(xz), 0.0); }
struct BV { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) cur: vec4f, @location(2) prev: vec4f, @location(3) base: f32, @location(4) hh: f32, @location(5) flat_: vec2f };
fn relief(xz: vec2f, v: vec2f, h: f32) -> f32 {
  let sp = length(v); let vv = v / (1.0 + sp / 8.0);
  let p0 = lp(24.0); let p1 = fract(p0 + 0.5); let w = 1.0 - abs(2.0 * p0 - 1.0);
  let a = lace((xz - vv * (p0 - 0.5)) / 9.0, 3.0); let b = lace((xz - vv * (p1 - 0.5)) / 9.0 + 0.41, 3.0);
  let n = con(mix(b, a, w), w);
  return (n.w - 0.5) * 1.6 + (n.z - 0.5) * 0.8;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BV {
  var o: BV; let id = quads[ii]; let c = vec2i(i32(id) % NX, i32(id) / NX);
  var qq = array<vec2i, 6>(vec2i(0, 0), vec2i(1, 0), vec2i(1, 1), vec2i(0, 0), vec2i(1, 1), vec2i(0, 1));
  let sub = vec2i(i32((vi / 6u) & 1u), i32(vi / 6u / 2u)) + qq[vi % 6u];
  let f = vec2f(sub) * 0.5;
  let h00 = hAt(c); let h10 = hAt(c + vec2i(1, 0)); let h01 = hAt(c + vec2i(0, 1)); let h11 = hAt(c + vec2i(1, 1));
  if (max(max(h00, h10), max(h01, h11)) < 0.02) { o.pos = vec4f(2, 2, 2, 1); return o; }
  var bs = array<f32, 4>(bedAt(c), bedAt(c + vec2i(1, 0)), bedAt(c + vec2i(0, 1)), bedAt(c + vec2i(1, 1)));
  var hs = array<f32, 4>(h00, h10, h01, h11);
  var lvl = bs[0]; var best = hs[0];
  for (var k = 1; k < 4; k++) { if (hs[k] > best) { best = hs[k]; lvl = bs[k]; } }
  for (var k = 0; k < 4; k++) { if (bs[k] > lvl + 0.8 && hs[k] > 0.02) { best = -1.0; } }
  if (best < 0.0) { for (var k = 0; k < 4; k++) { if (hs[k] > 0.02 && (hs[k] > best || bs[k] > lvl + 0.8)) { if (best < 0.0 || bs[k] > lvl + 0.8 || (hs[k] > best && abs(bs[k] - lvl) < 0.8)) { best = hs[k]; lvl = bs[k]; } } } }
  var lo = bs[0]; 
  for (var k = 0; k < 4; k++) {
    if (bs[k] < lvl - 0.8) { bs[k] = lvl - 0.1; hs[k] = 0.0; }
    else if (bs[k] > lvl + 0.9) { bs[k] = lvl + best * 0.5; hs[k] = 0.0; }
  }
  let b = mix(mix(bs[0], bs[1], f.x), mix(bs[2], bs[3], f.x), f.y);
  let h = mix(mix(hs[0], hs[1], f.x), mix(hs[2], hs[3], f.x), f.y);
  let xz = ORG + (vec2f(c) + f + 0.5) * CELL;
  let A = sA(xz);
  let lift = 1.3 * (1.0 - exp(-h / 1.5)) * (1.0 + 0.2 * A.y) + relief(xz, A.zw, h) * min(h, 1.0) * (0.1 + 0.25 * A.y) * u.look2.y;
  o.wp = vec3f(xz.x, b + max(lift, h * 0.4) + 0.03 - 0.06 * (1.0 - smoothstep(0.02, 0.1, h)), xz.y);
  let tow = sC(xz).zw;
  let lean = -tow * smoothstep(0.1, 0.8, h) * 0.15 * smoothstep(1.0, 4.0, length(A.zw)) * u.look2.y;
  o.wp += vec3f(lean.x, 0.0, lean.y); o.flat_ = xz;
  o.base = b; o.hh = h;
  o.pos = frame.viewProj * vec4f(o.wp, 1.0);
  o.cur = frame.viewProjNJ * vec4f(o.wp, 1.0);
  o.prev = frame.prevViewProjNJ * vec4f(o.wp - vec3f(A.z, 0.0, A.w) * frame.camFwd.w, 1.0);
  return o;
}
struct BO { @location(0) color: vec4f, @location(1) velocity: vec2f };
fn Dv3(a: vec3f, b: vec3f, w: f32, o: vec3f) -> f32 { let c = con(mix(volNoise(b + o), volNoise(a + o), w), w); return c.g + c.a; }
@fragment fn fs(i: BV) -> BO {
  let px = vec2i(i.pos.xy); let xz = i.flat_;
  let A = sA(xz); let h = mix(A.x, i.hh, 0.6); let S = sS(xz);
  var vel = A.zw; let sp = length(vel);
  let z = linearDepth(i.pos.z); let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let V = normalize(frame.camPos.xyz - i.wp);
  let lod = max(log2(pm * 1024.0 / 8.0) - 0.3, 0.0);
  let dv = normalize(vec2f(S.z, S.w) + 1e-3) * max(sp, 0.5);
  let E = 1.0;
  let hx = (sC(xz + vec2f(E, 0)).x + sC(xz + vec2f(E, 0)).y - sC(xz - vec2f(E, 0)).x - sC(xz - vec2f(E, 0)).y) * 0.6; let hz = (sC(xz + vec2f(0, E)).x + sC(xz + vec2f(0, E)).y - sC(xz - vec2f(0, E)).x - sC(xz - vec2f(0, E)).y) * 0.6;
  let steep = smoothstep(0.35, 1.0, length(vec2f(hx, hz)));
  let q2 = xz;
  var T = flowTex(q2, dv, lod, 8.0);
  let e = clamp(pm * 1.5, 0.08, 0.4);
  var st2 = flowTex(q2 * vec2f(1.0) + 5.3, dv * 1.1, max(lod + 1.0, 0.0), 4.0);
  let Tx = flowLite(q2 + vec2f(e, 0), dv, lod + 1.0, 8.0); let Tz = flowLite(q2 + vec2f(0, e), dv, lod + 1.0, 8.0); let T0 = flowLite(q2, dv, lod + 1.0, 8.0);
  var F = flowTex(q2 + 1.7, dv * 0.9, max(lod + 1.4, 0.0), 3.0);
  var b3 = 0.0; var n3 = vec3f(0.0);
  if (steep > 0.01) {
    let ph = lp(24.0); let ph2 = fract(ph + 0.5); let wt = 1.0 - abs(2.0 * ph - 1.0);
    let v3 = vec3f(vel.x, 0.0, vel.y) / (1.0 + sp / 8.0);
    let pa = (i.wp - v3 * (ph - 0.5)) / 6.0; let pb = (i.wp - v3 * (ph2 - 0.5)) / 6.0 + 0.5;
    let B3 = con(mix(volNoise(pb), volNoise(pa), wt), wt);
    let B4 = con(mix(volNoise(pb * 2.7), volNoise(pa * 2.7), wt), wt);
    let Lu = Dv3(pa, pb, wt, vec3f(0.03, 0.0, 0.0)); let Lu2 = Dv3(pa, pb, wt, vec3f(0.0, 0.03, 0.0)); let Lu3 = Dv3(pa, pb, wt, vec3f(0.0, 0.0, 0.03));
    let m3 = vec4f(B3.b, (B3.g - 0.4) * 1.8 + 0.3, B4.g, B3.a);
    T = mix(T, m3, steep); st2 = mix(st2, m3, steep); F = mix(F, vec4f(B4.b, B4.g, B4.r, B4.a), steep);
    n3 = -(vec3f(Lu, Lu2, Lu3) - (B3.g + B3.a)) * 4.0 * steep;
  }
  let bump0 = T.y * 0.6 + T.w * 0.4 + T.z * 0.5;
  let bq = T0.y * 0.6 + T0.w * 0.4 + T0.z * 0.5; let dx = (Tx.y * 0.6 + Tx.w * 0.4 + Tx.z * 0.5 - bq) / e; let dz = (Tz.y * 0.6 + Tz.w * 0.4 + Tz.z * 0.5 - bq) / e;
  let N0 = normalize(vec3f(-hx / (2.0 * E) * 1.8, 1.0, -hz / (2.0 * E) * 1.8));
  let N = normalize(N0 + clamp(vec3f(-dx, 0.0, -dz) * (0.15 + 0.25 * A.y), vec3f(-0.6), vec3f(0.6)) * (1.0 - steep) + clamp(n3, vec3f(-0.7), vec3f(0.7)));

  let broad = lace(xz / 31.0, 1.0).w;
  let streak = clamp((mix(T.y, st2.y, 0.4) - 0.5) * 1.5, -0.7, 0.7);
  let pat = streak * 0.9 + (T.w - 0.5) * 0.7 + (F.x - 0.5) * 0.4;
  let bare = (broad - 0.5) * 0.5 + pat * 0.16 + (lace(xz / 9.0 + 0.2, 1.0).w - 0.5) * 0.2;
  let rock = 1.0 - smoothstep(0.3, 0.7, sB(xz).z);
  let riv = smoothstep(0.55, 0.8, T.y) * 0.12;
  let he = h - 0.06 - bare * 1.5 * (1.0 - smoothstep(0.6, 1.3, h)) - rock * (0.8 - riv + (broad - 0.5) * 0.4);
  let rimv = textureSampleLevel(gE, sampClamp, guv(xz), 0.0);
  let edge = smoothstep(0.0, mix(0.08, 0.4, rock), he) * smoothstep(0.38, 0.6, rimv.y + pat * 0.12);
  if (edge < 0.02) { discard; }
  let front = saturate(length(vec2f(hx, hz)) * 1.5);
  let mov = smoothstep(0.3, 3.0, sp);
  let foamsrc = max(A.y * 0.85, 0.5 * smoothstep(1.2, 3.5, sp));
  let still = (1.0 - smoothstep(0.8, 3.5, sp)) * (1.0 - 0.4 * smoothstep(0.4, 1.1, h));
  let air = 0.16 - 0.14 * still + 0.14 * mov + foamsrc * (1.0 - 0.5 * u.look2.x) + front * 0.35 * mov + pat * 1.6;
  let foamK = (1.0 - rock * mix(0.8, 0.4, smoothstep(0.5, 1.3, h))) * smoothstep(0.28, 0.68, air + (F.x - 0.5) * 0.35 + (F.y - 0.5) * 0.4);
  let sh = keyVis(i.wp + vec3f(0, 0.2, 0));
  let cav = clamp(0.95 + (bump0 - 0.75) * 0.8 + streak * 0.3, 0.65, 1.3);
  let white = fLight(i.wp, normalize(N + vec3f(0, 0.3, 0)), V, 0.7 + 0.3 * saturate(h * 2.0), 1.0, sh) * cav * u.look.x * mix(1.3, 1.15, still);
  let bg = textureLoad(sceneColorCopy, clamp(px + vec2i(N.xz * 8.0 * saturate(h * 3.0)), vec2i(0), vec2i(frame.resolution.xy) - 1), 0).rgb;
  let R = aeratedR(2.5 + 8.0 * saturate(air), 0.3 + 1.2 * h);
  let amb = ambientDiffuse(vec3f(0, 1, 0));
  let body = mix(R, vec3f(luminance(R)) * vec3f(0.85, 1.02, 1.05), 0.6) * (amb + frame.keyColor.rgb * sh * 0.08) * 1.2 * (0.7 + 0.6 * (0.5 + streak)) * u.look.x * 0.8 + bg * exp(-h * vec3f(7.0, 4.5, 4.8)) * 0.8;
  let F0 = 0.02 + 0.98 * pow(1.0 - saturate(dot(N, V)), 5.0);
  let rf = reflect(-V, N);
  let refl = envRadiance(normalize(vec3f(rf.x, max(rf.y, 0.02), rf.z)), 0.15) * frame.keyColor.w;
  let glint = min(specularGGX(N, V, frame.keyDir.xyz, 0.15, vec3f(0.02)), vec3f(0.3)) * frame.keyColor.rgb * sh;
  let green = mix(body, refl / (1.0 + luminance(refl) * 2.0), F0 * 0.7) + glint;
  let col = mix(green, foamKnee(white, z), foamK);
  let opacity = saturate(edge * mix(saturate(0.45 + he * 3.0), 0.97, foamK) * u.look.y) * mix(1.0, mix(0.4, 0.9, mov) * mix(1.0, 0.45, smoothstep(9.0, 14.0, i.wp.y)), rock);
  var o: BO; o.color = vec4f(col, opacity); o.velocity = velocityFromClip(i.cur, i.prev);
  return o;
}`;

const NK = KEYS;
export const MAXC = 12;
const REC = /* wgsl */ `
const GS = ${STRIDE / 4}u;
struct Ch { p: vec4f, a: vec4f, c: vec4f, m: vec4f };
`;
const SAMPLE = (lod) => /* wgsl */ `
fn guideAt(b: u32, f: f32) -> vec3f {
  let x = clamp(f, 0.0, 1.0) * ${NK - 1}.0; let i = min(u32(x), ${NK - 2}u); let t = x - f32(i);
  let o = b + 3u + i;
  let p1 = G[o].xyz; let p2 = G[o + 1u].xyz;
  var p0 = 2.0 * p1 - p2; if (i > 0u) { p0 = G[o - 1u].xyz; }
  var p3 = 2.0 * p2 - p1; if (i < ${NK - 2}u) { p3 = G[o + 2u].xyz; }
  return 0.5 * (2.0 * p1 + (p2 - p0) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t + (3.0 * p1 - p0 - 3.0 * p2 + p3) * t * t * t);
}
fn ageOf(t0: f32) -> f32 { return fract((u.a.x - t0) / 24.0 + 1.0) * 24.0; }
`;

export const EXPAND = (K) =>
  GRID(1) +
  REC +
  /* wgsl */ `
@group(1) @binding(5) var<storage, read> G: array<vec4f>;
@group(1) @binding(6) var<storage, read> live: array<u32>;
@group(1) @binding(7) var<storage, read_write> C: array<Ch>;
@group(1) @binding(8) var dens: texture_3d<f32>;
@group(1) @binding(9) var<storage, read> skim: array<u32>;` +
  SAMPLE() +
  /* wgsl */ `
const K = ${K}u;
fn D3(p: vec3f) -> vec4f { return textureSampleLevel(dens, sampClamp, vuv(p), 0.0); }
fn rnd3(s: u32) -> vec3f { return vec3f(pcg3(vec3u(s, s * 7919u + 13u, 101u))) / 4294967295.0; }
fn none(i: u32) { C[i].p = vec4f(0.0); }
fn shadeAt(p: vec3f, v: vec3f, air: f32, thick: f32, sh: f32) -> vec4f {
  let e = 1.3;
  let gr = vec3f(D3(p + vec3f(e, 0, 0)).x - D3(p - vec3f(e, 0, 0)).x, D3(p + vec3f(0, e, 0)).x - D3(p - vec3f(0, e, 0)).x, D3(p + vec3f(0, 0, e)).x - D3(p - vec3f(0, 0, e)).x);
  let d = D3(p);
  let n = normalize(-gr / (length(gr) + 0.3) + v * 0.35 + vec3f(0, 0.25, 0));
  let sky = mix(0.6, 1.1, d.z * (0.45 + 0.55 * d.y));
  let ld = normalize(frame.keyDir.xyz + vec3f(0, 0.7, 0));
  let thin = saturate(1.2 - d.x * 0.25);
  let c = waterLight(p, n, v, thick, sky, sh * mix(0.25, 1.0, d.y), air, thin) * u.look.x;
  return vec4f(c, d.x);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let total = u.b.z * K;
  if (g.x >= total + u.b.w) { return; }
  var ch: Ch;
  if (g.x >= total) {
    let i = g.x - total; let id = i32(skim[i / 4u]);
    let r = rnd3(i * 3u + 7u);
    let home = ORG + (vec2f(f32(id % NX), f32(id / NX)) + r.xy) * CELL;
    let A0 = sA(home);
    if (A0.x < 0.08) { none(g.x); return; }
    let life = 0.8; let ph = fract(u.a.x * 1.25 + r.z); let age = ph * life;
    let cyc = floor(u.a.x * 1.25 + r.z); let r2 = rnd3(i * 31u + u32(cyc));
    let xz = home + (r2.xy - 0.5) * 0.8 + A0.zw * (age - life * 0.5);
    let A = sA(xz); let h = sB(xz).y; let S = sS(xz); let S0 = sS(home);
    let sp = length(A.zw);
    if (h < 0.06 || abs(S.x - S0.x) > 1.2) { none(g.x); return; }
    let E = 1.0; let dir = A.zw / max(sp, 0.1);
    let front = saturate((h - sB(xz + dir * 1.8).y) * 2.5);
    let en = smoothstep(1.5, 6.0, sp) * (0.15 + 0.8 * front) * saturate(h * 3.0) * saturate(A.y * 1.6 + 0.1);
    if (en < 0.05) { none(g.x); return; }
    let hop = 4.0 * ph * (1.0 - ph);
    let p = vec3f(xz.x, S.x + h * (1.1 + 0.4 * A.y) + hop * (0.05 + 0.4 * front) * r.x * min(1.0, h * 2.5 + 0.2), xz.y);
    let toC = p - frame.camPos.xyz; let dist = length(toC); let v = -toC / dist;
    let size = (0.08 + 0.14 * r.y + 0.12 * front) * mix(0.7, 1.2, ph);
    ch.p = vec4f(p, size);
    ch.a = vec4f(vec3f(dir.x, 0.0, dir.y) * (0.15 + sp * 0.07), en * hop * 1.0 * u.look.y);
    let n = normalize(vec3f(dir.x * front, 1.0, dir.y * front));
    ch.c = vec4f(fLight(p, n, v, 0.7, 1.05, keyVis(p + vec3f(0, 0.3, 0))) * u.look.x, 0.3);
    ch.m = vec4f(r2.z, 0.5, 5.0, 0.0);
    C[g.x] = ch; return;
  }
  let gi = live[g.x / K]; let k = g.x % K; let b = gi * GS;
  let h0 = G[b]; let h1 = G[b + 1u]; let h2 = G[b + 2u];
  let kind = i32(h1.x); let life = h0.y;
  let seed = bitcast<u32>(h1.y);
  let r = rnd3(seed + k * 101u); let r2 = rnd3(seed + k * 57u + 999u); let r3 = rnd3(seed + k * 11u + 4242u);
  var age = ageOf(h0.x);
  let isDrop = kind != 3 && k >= K - K / 2u;
  let lagS = select(0.10, 0.16, kind == 1 || kind == 2);
  age -= (r.x - 0.3) * lagS * select(1.0, 1.8, isDrop);
  if (age < 0.0 || age >= life || (kind == 3 && k > 0u)) { none(g.x); return; }
  let f = age / life;
  var p = guideAt(b, f);
  let df = 0.03 / life;
  let vel = (guideAt(b, min(f + df, 1.0)) - guideAt(b, max(f - df, 0.0))) / ((min(f + df, 1.0) - max(f - df, 0.0)) * life);
  let sp = length(vel); let dir = vel / max(sp, 0.05);
  let toC = p - frame.camPos.xyz; let dist = length(toC); let v = -toC / dist;
  if (dot(toC, frame.camFwd.xyz) < 2.0) { none(g.x); return; }
  var fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(life - 0.15, life, age));
  let sh = keyVis(p);
  if (kind == 3) {
    let mf = smoothstep(0.0, 0.8, age) * (1.0 - smoothstep(life * 0.3, life, age));
    ch.p = vec4f(p, h0.z * (0.6 + age * 0.45));
    ch.a = vec4f(dir * h0.z * 0.8, mf * h0.w * 0.16 * u.look.w);
    ch.c = vec4f(fLight(p, normalize(v + vec3f(0, 0.8, 0)), v, 0.3, 1.0, sh) * u.look.x, 0.1);
    ch.m = vec4f(r.y, 0.0, 3.0, 0.0); C[g.x] = ch; return;
  }
  let side = vec3f(h2.x, 0.0, h2.y);
  let up2 = normalize(cross(dir, side + vec3f(0.01, 0.02, 0.0)));
  var breakup = saturate(age / 1.6);
  if (kind == 1 || kind == 2) { breakup = saturate(age / 1.5 * (1.3 - 0.5 * saturate(h0.w - 0.4))); }
  if (kind == 4) { breakup = 0.6 + 0.4 * f; }
  let core = k < 2u && kind != 2;
  let rad = h0.z;
  let grow = (0.5 + age * 0.9) * h1.z * (0.4 + rad * 1.3);
  var off = side * (r.y - 0.5) * 2.0 + up2 * (r.z - 0.5) * 1.4;
  off *= grow * select(select(1.0, 0.45, core), 1.2 + 0.8 * breakup, isDrop);
  p += off + (r2 - 0.5) * rad * 0.5;
  if (isDrop) { p += vec3f(WINDV.x, -0.4, WINDV.y) * age * (0.3 + r3.y) - vec3f(0.0, 0.0, 0.0); }
  var size: f32; var tau: f32; var str: f32;
  if (core) { size = rad * (0.6 + 0.4 * r2.z) * (1.0 + 0.3 * age); tau = 1.8 * h0.w * (1.0 - 0.5 * breakup); str = 0.05 + 0.04 * r3.y; }
  else if (!isDrop) { size = rad * (0.18 + 0.45 * r2.z * r2.z) * (1.0 + 0.4 * age); tau = 1.5 * h0.w * (1.0 - 0.1 * breakup); str = 0.05 + 0.06 * r3.y; }
  if (isDrop) { size = 0.012 + 0.03 * r2.z * r2.z; tau = 0.7 * smoothstep(0.3, 0.8, breakup) * saturate(h0.w) * step(0.5, r3.x); str = 0.014; }
  if (kind == 1) { str *= 1.5; if (!isDrop) { tau *= 0.35; size *= 0.6; } } if (kind == 0 && !isDrop) { tau *= select(0.45, 0.0, core); size *= 0.7; } if (kind == 4 && !isDrop) { tau *= 0.6; size *= 0.7; }
  let air = saturate(h1.w * (1.3 - 0.6 * u.look2.x) + select(0.25, 0.0, core) + age * 0.35);
  let L = shadeAt(p, v, select(air, 1.0, isDrop), select(0.6, 1.0, core) * (1.0 - 0.4 * breakup), sh);
  ch.p = vec4f(p, size);
  ch.a = vec4f(vel * str, tau * fade * u.look.y * smoothstep(3.0, 10.0, dist));
  ch.c = vec4f(L.rgb * (0.85 + 0.3 * r3.z), select(0.45, 0.0, isDrop));
  ch.m = vec4f(r.z + h1.y, breakup, select(f32(kind), 9.0, isDrop), select(0.0, 1.0, core));
  C[g.x] = ch;
}`;

const SPRITE =
  REC +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> C: array<Ch>;
@group(2) @binding(2) var grainT: texture_2d<f32>;
struct SV { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) q: vec4f, @location(2) @interpolate(flat) m: vec4f, @location(3) e: vec4f };
//
fn sprite(vi: u32, ii: u32, mistPass: bool) -> SV {
  var o: SV; o.pos = vec4f(2, 2, 2, 1);
  let c = C[ii];
  if (c.p.w <= 0.0 || c.a.w <= 0.002) { return o; }
  let kind = c.m.z;
  if ((kind == 3.0) != mistPass) { return o; }
  let toC = c.p.xyz - frame.camPos.xyz; let z = dot(toC, frame.camFwd.xyz); let vd = normalize(toC);
  let tp = c.a.xyz - vd * dot(c.a.xyz, vd); let tl = length(tp);
  let px = 2.0 * z * frame.camRight.w * frame.resolution.w * select(1.0, 4.0, mistPass);
  var r = c.p.w; var tau = c.a.w;
  let rmin = select(r, max(r, px * 0.9), kind == 9.0);
  tau *= (r * r) / (rmin * rmin) * select(1.0, sqrt(rmin / r), kind == 9.0); r = rmin;
  let an = c.m.x * 40.0; let rv = frame.camRight.xyz * cos(an) + frame.camUp.xyz * sin(an);
  let ax = normalize(tp + rv * (r * 0.35 + 1e-3));
  let ax2 = normalize(ax - vd * dot(ax, vd));
  let sd = cross(vd, ax2);
  let hl = r + min(tl, select(select(min(r * 6.0, 1.5), r * 1.5, kind == 3.0), min(r * 6.0, 0.25), kind == 9.0));
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  o.pos = frame.viewProj * vec4f(c.p.xyz + sd * q.x * r + ax2 * q.y * hl, 1.0);
  let ld = normalize(frame.keyDir.xyz * 0.8 + vec3f(0, 0.8, 0));
  o.c = vec4f(c.c.rgb, tau); o.q = vec4f(q, z, r); o.m = c.m;
  o.e = vec4f(hl / r, dot(sd, ld) * c.c.a, dot(ax2, ld) * c.c.a, 0.0);
  return o;
}
fn shape(i: SV) -> vec3f { //
  let q = i.q.xy; let r2 = dot(q, q);
  if (r2 >= 1.0) { return vec3f(0.0); }
  let kind = i.m.z; let fall = 1.0 - r2;
  let dd = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0)) - i.q.z;
  if (kind == 9.0) { return vec3f(fall * step(0.0, dd + 0.1), 1.0, 0.5); }
  let df = saturate((dd + i.q.w * 0.3) / (0.2 + i.q.w));
  if (df <= 0.0) { return vec3f(0.0); }
  let px = 2.0 * i.q.z * frame.camRight.w * frame.resolution.w;
  let sc = clamp(i.q.w * 0.45, 0.1, 0.4);
  let lod = max(log2(px / i.q.w * 0.5 * sc * 512.0), 0.0);
  //
  let uv = vec2f(q.y * (1.0 + (i.e.x - 1.0) * 0.45), q.x) * sc * 0.6 + vec2f(i.m.x * 3.1, i.m.x * 1.7);
  let n1 = textureSampleLevel(grainT, sampRepeat, uv, lod);
  let n2 = textureSampleLevel(grainT, sampRepeat, uv * 2.7 + 0.3 - vec2f(i.m.y * 0.2, 0.0), lod + 1.4);
  let br = i.m.y;
  let g = n1.r * 0.65 + n2.r * 0.35;
  let fld = fall * 1.25 + (g - 0.5) * (1.5 + br) - 0.32 - 0.25 * br;
  let body = smoothstep(0.0, 0.18 + 0.2 * br, fld);
  let speck = n1.g + n2.b;
  let fringe = smoothstep(-0.45, 0.0, fld) * smoothstep(0.3, 0.9, speck) * (1.0 - body);
  let dens = (body * mix(1.0, 0.5 + speck * 1.4, 0.2 + 0.5 * br) + fringe * 0.6) * smoothstep(0.0, 0.35, fall) * df;
  let sh = 1.0 + dot(q, i.e.yz) * 0.8 + (g - 0.5) * 0.7;
  return vec3f(dens, max(sh, 0.3), g);
}
`;
export const FRONT =
  SPRITE +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  var o = sprite(vi, ii, false); if (o.m.z == 9.0 || o.c.a < 0.5) { o.pos = vec4f(2, 2, 2, 1); } return o;
}
@fragment fn fs(i: SV) -> @location(0) vec4f {
  let s = shape(i); if (s.x * i.c.a < 0.35) { discard; }
  return vec4f(i.q.z, 0, 0, 1);
}`;
export const SPLAT =
  SPRITE +
  /* wgsl */ `
@group(2) @binding(3) var frontT: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV { return sprite(vi, ii, false); }
struct SO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: SV) -> SO {
  let s = shape(i);
  let T = min(s.x * i.c.a, 6.0); if (T < 0.003) { discard; }
  let z0 = textureLoad(frontT, vec2i(i.pos.xy), 0).x;
  let w = T * (0.1 + exp(-max(i.q.z - z0, 0.0) / 1.2));
  return SO(vec4f(min(i.c.rgb * s.y, vec3f(8.0)) * w, T), vec4f(w, i.q.z * w * 0.01, 0.0, 0.0));
}`;
export const MISTS =
  SPRITE +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV { return sprite(vi, ii, true); }
@fragment fn fs(i: SV) -> @location(0) vec4f {
  let q = i.q.xy; let r2 = dot(q, q); if (r2 >= 1.0) { discard; }
  let dd = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy * 4.0), 0)) - i.q.z;
  let n = textureSampleLevel(grainT, sampRepeat, vec2f(q.y * 0.7, q.x * 1.3) * 0.25 + i.m.x * 5.0, 2.0);
  let f = (1.0 - r2); let d = saturate(f * f * (0.2 + 1.8 * n.a * n.a + (n.r - 0.5))) * smoothstep(-1.0, 4.0, dd);
  let T = d * i.c.a;
  return vec4f(i.c.rgb * T, T);
}`;
export const COMP = (fog) =>
  fog +
  FSV +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var aT: texture_2d<f32>;
@group(2) @binding(2) var bT: texture_2d<f32>;
@group(2) @binding(3) var mT: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy); let uv = fc.xy * frame.resolution.zw;
  let A = textureLoad(aT, px, 0); let M = textureSampleLevel(mT, sampClamp, uv, 0.0);
  let sz = min(linearDepth(textureLoad(sceneDepthCopy, px, 0)), 3000.0);
  if (A.a < 0.002 && M.a < 0.002) { discard; }
  let ray = viewRay(uv); let rz = ray / max(dot(ray, frame.camFwd.xyz), 0.1);
  var z = min(sz, 120.0);
  var col = vec3f(0.0); var al = 0.0;
  if (A.a >= 0.002) {
    let B = textureLoad(bT, px, 0); let w = max(B.x, 1e-6);
    z = B.y / w * 100.0;
    col = foamKnee(A.rgb / w, z) * max(1.0 + B.z / w, 0.3);
    al = 1.0 - exp(-A.a);
  }
  let fg = sceneFog(frame.camPos.xyz + rz * max(z, 1.0));
  var c = (col * fg.a + fg.rgb) * al;
  var a = al;
  let ma = 1.0 - exp(-M.a); let mc = foamKnee(M.rgb / max(M.a, 1e-5), z);
  c = c + (mc * fg.a + fg.rgb) * ma * (1.0 - a);
  a = a + ma * (1.0 - a);
  return vec4f(c, a);
}`;
