import { MAT_WGSL } from './materials.js';
import { LIGHT_WGSL } from './shade.js';
import { GRID, GRADE } from './look.js';

export const COMMON = /* wgsl */ `
struct F { vp: mat4x4f, eye: vec4f, f: vec4f, r: vec4f, u: vec4f, res: vec4f, cnt: vec4u, k: vec4f, sky: vec4f, k2: vec4f };
//
@group(0) @binding(0) var<uniform> fr: F;
@group(0) @binding(1) var<storage, read> scene: array<vec4f>;
@group(0) @binding(2) var nz: texture_3d<f32>;
@group(0) @binding(3) var nzs: sampler;
@group(0) @binding(4) var atlasT: texture_2d<f32>;
@group(0) @binding(5) var atlasS: sampler;
@group(0) @binding(6) var shelterT: texture_2d<f32>;
@group(0) @binding(7) var simT: texture_3d<f32>;
@group(0) @binding(8) var probeT: texture_3d<f32>;
@group(0) @binding(9) var<storage, read> cells: array<u32>;
@group(0) @binding(10) var shadowT: texture_depth_2d_array;
@group(0) @binding(11) var shadowS: sampler_comparison;
@group(0) @binding(12) var reflT: texture_2d<f32>;
@group(0) @binding(13) var fireT: texture_3d<f32>;
fn fireTex(q: vec3f) -> f32 { return textureSampleLevel(fireT, atlasS, q, 0.0).r; }
fn LT(i: u32, k: u32) -> vec4f { return scene[i * 5u + k]; }
fn VL(i: u32, k: u32) -> vec4f { return scene[480u + i * 3u + k]; }
fn VH(i: u32, j: u32) -> f32 { return scene[1664u + i * 2u + j / 4u][j % 4u]; }
fn HL(i: u32, k: u32) -> vec4f { return scene[528u + i * 5u + k]; }
//
${MAT_WGSL}
${LIGHT_WGSL}
const GMIN = vec3f(${GRID.min.join(',')});
const GCELL = ${GRID.cell};
const GDIM = vec3f(${GRID.dim.join(',')});
fn shelterAt(p: vec3f) -> f32 { return textureSampleLevel(shelterT, atlasS, (p.xz - vec2f(-16.0, -48.0)) / vec2f(32.0, 64.0), 0.0).r; }
fn probeRaw(p: vec3f, slab: f32) -> vec3f {
  let c = clamp((p - GMIN) / (GCELL * GDIM), 0.5 / GDIM, 1.0 - 0.5 / GDIM);
  return textureSampleLevel(probeT, atlasS, vec3f(c.xy, (c.z + slab) / 8.0), 0.0).rgb;
}
fn probe(p: vec3f, slab: f32) -> vec3f { let v = probeRaw(p, slab); return v * v * 8.0; }
fn ambient(p: vec3f, n: vec3f) -> vec3f {
  let q = p + n * 0.3; let w = n * n;
  return probe(q, select(1.0, 0.0, n.x > 0.0)) * w.x + probe(q, select(3.0, 2.0, n.y > 0.0)) * w.y + probe(q, select(5.0, 4.0, n.z > 0.0)) * w.z;
}
fn sky(d: vec3f) -> vec3f { return fr.sky.rgb * mix(1.6, 0.6, sat(d.y)); }
fn fogIn(p: vec3f, d: vec3f) -> vec3f {
  let E = probe(p, 6.0); let dir = probeRaw(p, 7.0) * 2.0 - 1.0; let a = length(dir);
  let ph = mix(1.0 / (4.0 * PI), phase(dot(d, dir / max(a, 1e-3)), fr.k.w), sat(a));
  //
  let shape = mix(0.4, 2.0, smoothstep(0.5, 5.0, lum(E)));
  //
  let far = smoothstep(-12.0, -24.0, p.z) * scene[1721].x;
  let br = mix(1.0, 0.55 + 0.9 * N3(p * vec3f(0.12, 0.2, 0.08) + vec3f(fr.eye.w * 0.012, 0, 0)).a, far);
  let Ef = mix(E, mix(E, vec3f(lum(E)) * vec3f(1.15, 1.0, 0.85), 0.45) * 0.7, far) * br;
  let fg = Ef * ph * fr.k2.x * shape;
  return fg / (1.0 + lum(fg) * scene[1721].w) + fr.sky.rgb;
}
fn applyFog(c: vec3f, o: vec3f, d: vec3f, t: f32) -> vec3f {
  let tm = min(t, 80.0); let sig = fr.k.z; var L = vec3f(0); var T = 1.0;
  let N = 8;
  for (var i = 0; i < N; i++) {
    let a = f32(i) / f32(N); let b = f32(i + 1) / f32(N);
    let t0 = tm * a * a; let t1 = tm * b * b; let p = o + d * (0.5 * (t0 + t1));
    var dens = sig * (0.6 + 0.8 * N3(p * 0.05 + vec3f(fr.eye.w * 0.01, 0, 0)).r) * exp(-max(p.y - 2.0, 0.0) * 0.08);
    let tr = exp(-sig * (t1 - t0));
    L += T * (1.0 - tr) * fogIn(p, d) * (dens / max(sig, 1e-5));
    T *= tr;
  }
  return c * T + L;
}
fn holo(o: vec3f, d: vec3f, tm: f32) -> vec3f { return holoAt(fr.cnt.z, o, d, tm, fr.eye.w, fr.k.z); }
`;

const FSQ0 = `struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }`;
export const SURF =
  COMMON +
  FSQ0 +
  /* wgsl */ `
@group(1) @binding(0) var<storage, read> V: array<vec4f>;
@group(1) @binding(1) var<storage, read> D: array<f32>;
struct O { @builtin(position) @invariant pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) rp: vec3f, @location(3) uv: vec2f, @location(4) c: vec3f, @location(5) e: vec3f, @location(6) @interpolate(flat) m: i32 };
fn mk(i: u32, w: vec3f, n: vec3f) -> O {
  var o: O; let a = V[i*4u]; let b = V[i*4u+1u]; let c = V[i*4u+2u]; let e = V[i*4u+3u];
  o.pos = fr.vp * vec4f(w, 1.0); o.w = w; o.n = n; o.rp = a.xyz; o.uv = b.zw; o.c = c.rgb; o.e = e.xyz; o.m = i32(c.w + 0.5); return o;
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> O { let a = V[i*4u]; return mk(i, a.xyz, vec3f(a.w, V[i*4u+1u].xy)); }
@vertex fn vd(@builtin(vertex_index) i: u32) -> O { let k = i*6u; return mk(i, vec3f(D[k],D[k+1u],D[k+2u]), vec3f(D[k+3u],D[k+4u],D[k+5u])); }

fn shadow(i: u32, p: vec3f, n: vec3f, soft: bool) -> f32 {
  let info = scene[608u + i];
  if (info.y < 0.5) { return select(0.45, 0.8, info.z < -0.5); }
  let lp = LT(i, 0u).xyz; let dv = p - lp; let dist = length(dv);
  var face = u32(info.x);
  if (info.y > 1.5) {
    let a = abs(dv); var f = 0u;
    if (a.x >= a.y && a.x >= a.z) { f = select(1u, 0u, dv.x > 0.0); } else if (a.y >= a.z) { f = select(3u, 2u, dv.y > 0.0); } else { f = select(5u, 4u, dv.z > 0.0); }
    face += f;
  }
  let b = 1024u + face * 4u; let M = mat4x4f(scene[b], scene[b+1u], scene[b+2u], scene[b+3u]);
  let q = M * vec4f(p + n * (0.01 + dist * 0.006) - dv / dist * 0.01, 1.0);
  let s = q.xyz / q.w; let uv = vec2f(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5);
  if (q.w <= 0.0 || any(uv < vec2f(0)) || any(uv > vec2f(1)) || s.z > 1.0) { return 1.0; }
  let r = (1.0 + LT(i, 0u).w * 6.0) / 512.0;
  if (!soft) { return textureSampleCompareLevel(shadowT, shadowS, uv, face, s.z); }
  var v = textureSampleCompareLevel(shadowT, shadowS, uv + vec2f(r, r * 0.4), face, s.z);
  v += textureSampleCompareLevel(shadowT, shadowS, uv + vec2f(-r * 0.4, r), face, s.z);
  v += textureSampleCompareLevel(shadowT, shadowS, uv + vec2f(-r, -r * 0.4), face, s.z);
  v += textureSampleCompareLevel(shadowT, shadowS, uv + vec2f(r * 0.4, -r), face, s.z);
  return v * 0.25;
}
fn cellOf(p: vec3f) -> u32 {
  let c = vec3u(clamp(floor((p - GMIN) / 1.0), vec3f(0), vec3f(15, 8, 51)));
  return (c.x + 16u * (c.y + 9u * c.z)) * 6u;
}
fn envBRDF(f0: vec3f, r: f32, nv: f32) -> vec3f {
  let c0 = vec4f(-1, -0.0275, -0.572, 0.022); let c1 = vec4f(1, 0.0425, 1.04, -0.04);
  let q = r * c0 + c1; let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; let ab = vec2f(-1.04, 1.04) * a + q.zw;
  return f0 * ab.x + ab.y;
}
var<private> AO: f32 = 1.0;
fn lightSurf(s: Surf, p: vec3f, ng: vec3f, v: vec3f, isGround: bool, suv: vec2f) -> vec3f {
  var o = vec3f(0);
  let cb = cellOf(p + ng * 0.05);
  let refl = fr.k2.w > 0.5;
  let back = select(select(0.0, -0.35 * s.sss, s.sss > 0.0), -2.0, s.trans > 0.0);
  for (var k = 0u; k < select(24u, 6u, refl); k++) {
    let id = (cells[cb + k / 4u] >> ((k % 4u) * 8u)) & 255u;
    if (id == 255u) { break; }
    let A = LT(id, 0u); let B = LT(id, 1u);
    var q = A.xyz;
    if (B.w == 1.0) { //
      let X = LT(id, 3u).xyz; let Y = LT(id, 4u).xyz; let rel = p - A.xyz;
      q += X * clamp(dot(rel, X) / dot(X, X), -0.8, 0.8) + Y * clamp(dot(rel, Y) / dot(Y, Y), -0.8, 0.8);
    }
    let dv = q - p; let d2 = dot(dv, dv); let dist = sqrt(d2); let l = dv / dist;
    if (dot(s.n, l) <= back) { continue; }
    var E = lightFall(id, p, q);
    let el = lum(E); if (el < 0.008) { continue; }
    E *= smoothstep(0.008, 0.035, el);
    E *= scene[3960u + id / 4u][id % 4u]; if (isGround) { E *= scene[3990u + id / 4u][id % 4u]; }
    var f: vec3f;
    if (refl) { f = s.alb * max(dot(s.n, l), 0.0) / PI; }
    else {
      var ss = s;
      if (isGround) { ss.rough = max(s.rough, 0.3); }
      let wd = min(0.5, A.w / (2.0 * dist));
      f = brdf(ss, v, l, wd);
      if (isGround) { let df = s.alb * max(dot(s.n, l), 0.0) / PI; f = df + min(max(f - df, vec3f(0)), vec3f(0.5)) * 0.12 * GGRIT * GGRIT; }
    }
    if (max(f.r, max(f.g, f.b)) <= 0.0) { continue; }
    let sn = select(-ng, ng, dot(l, ng) > 0.0);
    let c = f * E; if (lum(c) < 0.0004) { continue; }
    let sh = shadow(id, p, sn, !refl && k < 6u);
    o += c * sh * mix(1.0, AO, 0.5);
  }
  let nv = max(dot(s.n, v), 1e-3);
  let amb = ambient(p, s.n) * fr.k.x * AO;
  let Fe = envBRDF(specF0(s), s.rough, nv);
  o += s.alb * (1.0 - s.metal) * amb * (1.0 - Fe * (1.0 - s.metal));
  if (s.trans > 0.0) { o += s.alb * s.trans * ambient(p, -s.n) * fr.k.x; }
  if (!refl) {
    let R = reflect(-v, s.n);
    if (isGround) {
      //
      let dist = length(p - fr.eye.xyz);
      var hd = textureSampleLevel(reflT, atlasS, suv, 1.0).a;
      hd = min(hd, textureSampleLevel(reflT, atlasS, suv + vec2f(0, -0.01), 1.0).a);
      let hit = max(hd - dist, 0.0); let hard = mix(1.0, clamp(hit / (hit + dist) * 1.8, 0.25, 1.1), scene[1721].z);
      let off = vec2f(s.n.x, s.n.z) * vec2f(0.1, 0.25) / (1.0 + dist * 0.15) * hard;
      let lod = clamp((0.6 + s.rough * 6.0) * mix(0.5, 1.0, sat(hard)), 0.0, 4.5);
      var rc = vec3f(0); let st = (0.01 + s.rough * 0.25) * scene[1721].y * hard; var ws = 0.0;
      for (var j = -4; j <= 4; j++) { let w = 7.0 - abs(f32(j)) * 1.5; rc += min(textureSampleLevel(reflT, atlasS, suv + off + vec2f(0, f32(j) * st / 4.0), lod + 0.3).rgb, vec3f(10)) * w; ws += w; }
      rc /= ws;
      rc = rc / (1.0 + lum(rc) * 0.3);
      let Fg = F_s(vec3f(s.f0), nv) * mix(1.4, 0.1, sat((s.rough - 0.1) * 2.6)) * mix(0.35 + 2.0 * GGRIT * GGRIT, 0.75 + 0.5 * GGRIT, s.coat);
      o += mix(vec3f(lum(rc)), rc, 0.6) * Fg * (1.1 + 0.6 * smoothstep(0.2, 0.45, nv));
    } else {
      let env = ambient(p + R * 0.5, R) * fr.k.x * AO;
      o += env * Fe * (1.0 + 0.5 * s.metal);
    }
  }
  return o + s.emit;
}
fn evalSurf(i: O) -> vec4f {
  let dv = i.w - fr.eye.xyz; let t = length(dv); let d = dv / t;
  var n = normalize(i.n); if (dot(n, d) > 0.0) { n = -n; }
  let fp = t * fr.f.w * 2.0 * fr.res.w;
  let refl = fr.k2.w > 0.5;
  var s: Surf; let mm = i.m; let g = mm == M_GROUND;
  if (g) { s = ground(i.w, fp / sqrt(max(abs(d.y), 0.08)), fr.eye.w, shelterAt(i.w)); n = vec3f(0, 1, 0); }
  else { s = surface(mm, i.rp, n, i.uv, i.c, i.e.x, i.e.y, i.e.z, fp, refl); }
  let nv = dot(s.n, -d); if (nv < 0.02) { s.n = normalize(s.n - d * (0.02 - nv)); }
  var c = lightSurf(s, i.w, n, -d, g, i.pos.xy * fr.res.zw);
  c = min(c, vec3f(60));
  return vec4f(c, s.alpha + (1.0 - s.alpha) * F_s(vec3f(0.04), sat(dot(s.n, -d))).x);
}
struct GB { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4u };
fn octE(n: vec3f) -> vec2f { let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); let w = (1.0 - abs(p.yx)) * select(vec2f(-1), vec2f(1), p >= vec2f(0)); return select(w, p, n.z >= 0.0); }
fn octD(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
@fragment fn fgb(i: O) -> GB {
  var o: GB;
  o.a = vec4f(sqrt(clamp(i.c, vec3f(0), vec3f(1))), i.e.x);
  o.b = vec4f(octE(normalize(i.n)), i.e.z, i.e.y);
  o.c = vec4f(i.rp - i.w, f32(i.m));
  o.d = vec4u(bitcast<u32>(i.uv.x), bitcast<u32>(i.uv.y), 0u, 0u);
  return o;
}
@group(1) @binding(2) var gA: texture_2d<f32>;
@group(1) @binding(3) var gB: texture_2d<f32>;
@group(1) @binding(4) var gC: texture_2d<f32>;
@group(1) @binding(5) var gD: texture_2d<u32>;
@group(1) @binding(6) var gZ: texture_depth_2d;
fn posAt(px: vec2i) -> vec3f {
  let c = clamp(px, vec2i(0), vec2i(fr.res.xy) - 1);
  let z = max(textureLoad(gZ, c, 0), 1e-6);
  let n = ((vec2f(c) + 0.5) * fr.res.zw) * vec2f(2, -2) + vec2f(-1, 1);
  return fr.eye.xyz + (fr.f.xyz + fr.r.xyz * n.x * fr.f.w * fr.r.w + fr.u.xyz * n.y * fr.f.w) * (0.05 / z);
}
fn ssao(px: vec2i, p: vec3f, n: vec3f, zl: f32) -> f32 {
  let R = 0.45; let rp = min(R / (zl * fr.f.w) * fr.res.y * 0.5, 90.0);
  let rot = fract(52.9829189 * fract(dot(vec2f(px), vec2f(0.06711056, 0.00583715)))) * 6.283;
  var o = 0.0; var dr = vec2f(cos(rot), sin(rot));
  for (var k = 0; k < 8; k++) {
    let r = (f32(k) + 0.7) / 8.0; dr = vec2f(dr.x * -0.7374 - dr.y * 0.6755, dr.x * 0.6755 + dr.y * -0.7374);
    let v = posAt(px + vec2i(dr * (r * r * rp + 2.0))) - p;
    let d = length(v) + 1e-4;
    o += max(dot(v / d, n) - 0.15, 0.0) * (1.0 - smoothstep(R * 0.5, R * 1.5, d));
  }
  return clamp(1.0 - o * 0.35, 0.25, 1.0);
}
@fragment fn flight(q: Q) -> @location(0) vec4f {
  let px = vec2i(q.pos.xy); let z = textureLoad(gZ, px, 0);
  if (z <= 0.0) { return vec4f(sky(vec3f(0, 1, 0)), 1); }
  let n = vec2f(q.uv.x * 2.0 - 1.0, 1.0 - q.uv.y * 2.0);
  let r = fr.f.xyz + fr.r.xyz * n.x * fr.f.w * fr.r.w + fr.u.xyz * n.y * fr.f.w;
  let a = textureLoad(gA, px, 0); let b = textureLoad(gB, px, 0); let c = textureLoad(gC, px, 0); let dd = textureLoad(gD, px, 0);
  var i: O; i.pos = q.pos; i.w = fr.eye.xyz + r * (0.05 / z); i.n = octD(b.xy); i.rp = i.w + c.xyz; i.uv = vec2f(bitcast<f32>(dd.x), bitcast<f32>(dd.y));
  i.c = a.rgb * a.rgb; i.e = vec3f(a.a, b.w, b.z); i.m = i32(c.w + 0.5);
  if (i.m == M_GROUND && r.y < -1e-4) { i.w = fr.eye.xyz + r * (-fr.eye.y / r.y); i.w.y = 0.0; i.rp = i.w; }
  var nn = i.n; if (dot(nn, r) > 0.0) { nn = -nn; }
  AO = ssao(px, i.w, nn, 0.05 / z);
  return vec4f(evalSurf(i).rgb, 1.0);
}
@fragment fn fs(i: O) -> @location(0) vec4f { return vec4f(evalSurf(i).rgb, length(i.w - fr.eye.xyz)); }
@fragment fn fsClear(i: O) -> @location(0) vec4f { let c = evalSurf(i); return vec4f(c.rgb * c.a + vec3f(0), c.a); }
`;

export const DEPTH = /* wgsl */ `
@group(0) @binding(0) var<uniform> vp: mat4x4f;
@group(1) @binding(0) var<storage, read> V: array<vec4f>;
@group(1) @binding(1) var<storage, read> D: array<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) @invariant vec4f { return vp * vec4f(V[i*4u].xyz, 1.0); }
@vertex fn vd(@builtin(vertex_index) i: u32) -> @builtin(position) @invariant vec4f { let k = i*6u; return vp * vec4f(D[k],D[k+1u],D[k+2u], 1.0); }
`;

export const FSQ = /* wgsl */ `
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
`;

export const VOL =
  COMMON +
  FSQ +
  /* wgsl */ `
@group(1) @binding(0) var depthT: texture_depth_2d;
fn rayDir(uv: vec2f) -> vec3f { let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0); return normalize(fr.f.xyz + fr.r.xyz * n.x * fr.f.w * fr.r.w + fr.u.xyz * n.y * fr.f.w); }
fn distAt(uv: vec2f, d: vec3f) -> f32 { let z = textureLoad(depthT, vec2i(uv * fr.res.xy), 0); return select(400.0, 0.05 / max(z, 1e-7) / dot(d, fr.f.xyz), z > 0.0); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
//
//
@fragment fn fvol(q: Q) -> @location(0) vec4f {
  let d = rayDir(q.uv); let o = fr.eye.xyz; let tm = distAt(q.uv, d); let inv = 1.0 / select(d, vec3f(1e-6), abs(d) < vec3f(1e-6));
  //
  var L = applyFog(vec3f(0), o, d, tm); var T = exp(-fr.k.z * min(tm, 80.0)); let j = ign(q.pos.xy); let t = fr.eye.w;
  for (var i = 0u; i < min(fr.cnt.y, 16u); i++) {
    let B = VL(i, 1u); if (B.x <= 0.001) { continue; }
    let bx = plumeBox(i); let a = (bx[0] - o) * inv; let b = (bx[1] - o) * inv;
    let lo = min(a, b); let hi = max(a, b); let t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)); let t1 = min(min(hi.x, hi.y), min(hi.z, tm));
    if (t1 <= t0) { continue; }
    let sim = B.z > 2.5; let fire = (B.z > 0.5 && B.z < 1.5) || sim; let N = select(select(select(12, 24, t0 < 8.0 || VL(i, 2u).w > 0.5), 24, fire), 40, sim); let dt = (t1 - t0) / f32(N);
    let alb = select(vec3f(0.9), vec3f(0.45, 0.45, 0.47), B.z > 1.5);
    let mid = o + d * (0.5 * (t0 + t1));
    var ld = probeRaw(mid, 7.0) * 2.0 - 1.0; ld = normalize(ld + vec3f(0, 0.01, 0));
    let extra = scene[960u + i]; //
    let dir = probeRaw(mid, 7.0) * 2.0 - 1.0; let an = sat(length(dir)); let cs = dot(d, ld);
    let p1 = mix(phase(0.0, 0.6), phase(cs, 0.6), an); let p2 = mix(hg(0.0, 0.3), hg(cs, 0.3), an);
    let y0 = VL(i, 0u).y; var od = 0.0; var fresh = false;
    for (var k = 0; k < min(N, 40); k++) {
      let p = o + d * (t0 + (f32(k) + j) * dt); var s: vec2f;
      if (fire) { s = plume(i, p, t); } else { s = plume(i, p, t); }
      if (s.x <= 0.0) { continue; }
      if (sim) { L += T * flareCol(s.y) * dt; continue; }
      if (fire) { L += T * fireCol(s.y) * dt; continue; }
      if (!fresh || t0 < 8.0) { od = plume(i, p + ld * 0.15, t).x * 0.36; } fresh = !fresh;
      let ph = 0.8 * (exp(-od) * p1 + 0.5 * exp(-od * 0.4) * p2 + 0.25 * exp(-od * 0.15) / (4.0 * PI));
      let hh = max(p.y - y0, 0.0);
      let lit = probe(p, 6.0) * ph * 1.2 + extra.rgb / (0.3 + hh * hh * 4.0) + fr.sky.rgb * 2.0;
      let tr = exp(-s.x * dt); L += T * (1.0 - tr) * alb * lit / (1.0 + lum(lit) * 0.35); T *= tr; if (T < 0.03) { break; }
    }
  }
  return vec4f(L, T);
}
`;

export const COMP =
  COMMON +
  FSQ +
  /* wgsl */ `
@group(1) @binding(0) var depthT: texture_depth_2d;
@group(1) @binding(1) var colT: texture_2d<f32>;
@group(1) @binding(2) var volT: texture_2d<f32>;
@fragment fn fholoR(q: Q) -> @location(0) vec4f {
  let n = vec2f(q.uv.x * 2.0 - 1.0, 1.0 - q.uv.y * 2.0);
  var d = normalize(fr.f.xyz + fr.r.xyz * n.x * fr.f.w * fr.r.w + fr.u.xyz * n.y * fr.f.w);
  let z = textureLoad(depthT, vec2i(q.pos.xy), 0);
  let t = select(400.0, 0.05 / max(z, 1e-7) / dot(d, fr.f.xyz), z > 0.0);
  d.y = -d.y;
  return vec4f(holo(fr.eye.xyz, d, t) * 0.7, 0.0);
}
@fragment fn fcomp(q: Q) -> @location(0) vec4f {
  let n = vec2f(q.uv.x * 2.0 - 1.0, 1.0 - q.uv.y * 2.0);
  let d = normalize(fr.f.xyz + fr.r.xyz * n.x * fr.f.w * fr.r.w + fr.u.xyz * n.y * fr.f.w);
  let px = vec2i(q.pos.xy); let z = textureLoad(depthT, px, 0);
  let t = select(400.0, 0.05 / max(z, 1e-7) / dot(d, fr.f.xyz), z > 0.0);
  var c = textureLoad(colT, px, 0).rgb; if (z <= 0.0) { c = sky(d); }
  var v = vec4f(0); let o = fr.res.zw * 1.5;
  v += textureSampleLevel(volT, atlasS, q.uv + vec2f(o.x, o.y), 0.0);
  v += textureSampleLevel(volT, atlasS, q.uv + vec2f(-o.x, o.y), 0.0);
  v += textureSampleLevel(volT, atlasS, q.uv + vec2f(o.x, -o.y), 0.0);
  v += textureSampleLevel(volT, atlasS, q.uv - o, 0.0); v *= 0.25;
  c = c * v.a + v.rgb + holo(fr.eye.xyz, d, t);
  //
  let zl = t * dot(d, fr.f.xyz); let fd = fr.u.w;
  let coc = fr.k2.z * (zl - fd) / zl / fd / fr.f.w * fr.res.y * 0.5;
  return vec4f(c, clamp(coc, -24.0, 24.0));
}
`;

export const POST =
  FSQ +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> P: vec4f; //
@group(0) @binding(3) var src2: texture_2d<f32>;
@fragment fn fdown(q: Q) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0);
  c += min(textureSampleLevel(src, smp, q.uv + e * vec2f(-1, -1), 0.0).rgb, vec3f(40)); c += min(textureSampleLevel(src, smp, q.uv + e * vec2f(1, -1), 0.0).rgb, vec3f(40));
  c += min(textureSampleLevel(src, smp, q.uv + e * vec2f(-1, 1), 0.0).rgb, vec3f(40)); c += min(textureSampleLevel(src, smp, q.uv + e * vec2f(1, 1), 0.0).rgb, vec3f(40));
  return vec4f(c * 0.25, 1);
}
@fragment fn fup(q: Q) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src2)); var c = vec3f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { c += textureSampleLevel(src2, smp, q.uv + e * vec2f(f32(x), f32(y)), 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))); } }
  return vec4f(mix(textureSampleLevel(src, smp, q.uv, 0.0).rgb, c / 16.0, 0.5), 1);
}
@fragment fn fdof(q: Q) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src)); let c0 = textureSampleLevel(src, smp, q.uv, 0.0);
  let R = abs(c0.a); if (R < 0.6) { return c0; }
  var acc = c0.rgb; var w = 1.0;
  for (var i = 1; i < 24; i++) {
    let r = sqrt(f32(i) / 24.0) * R; let a = f32(i) * 2.39996;
    let s = textureSampleLevel(src, smp, q.uv + vec2f(cos(a), sin(a)) * r * e, 0.0);
    let k = clamp(abs(s.a) - r + 1.0, 0.0, 1.0) + select(0.0, 1.0, s.a > c0.a);
    let kk = min(k, 1.0); acc += s.rgb * kk; w += kk;
  }
  return vec4f(acc / w, c0.a);
}
fn tm(x0: vec3f, satn: f32) -> vec3f {
  let x = 0.06 * pow(max(x0 * vec3f(${GRADE.wb.map((v) => v.toFixed(3)).join(',')}), vec3f(0)) / 0.06, vec3f(${GRADE.contrast.toFixed(3)}));
  let m1 = mat3x3f(0.842479, 0.0423282, 0.0423756, 0.0784336, 0.878468, 0.0784336, 0.0792237, 0.0791661, 0.879142);
  let m2 = mat3x3f(1.19688, -0.0528968, -0.0529716, -0.0980209, 1.15190, -0.0980435, -0.0990297, -0.0989612, 1.15107);
  var v = clamp((log2(max(m1 * max(x, vec3f(0)), vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0), vec3f(1));
  let x2 = v * v; let x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  v = pow(max(v, vec3f(0)), vec3f(1.25));
  v = v + 0.4 * v * v * (1.0 - v);
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  return clamp(m2 * (l + (v - l) * satn * 1.25), vec3f(0), vec3f(1));
}
@fragment fn ffinal(q: Q) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, smp, q.uv, 0.0).rgb;
  let L = vec3f(0.3, 0.6, 0.1);
  let nw = textureSampleLevel(src, smp, q.uv + e * vec2f(-1, -1), 0.0).rgb; let ne = textureSampleLevel(src, smp, q.uv + e * vec2f(1, -1), 0.0).rgb;
  let sw = textureSampleLevel(src, smp, q.uv + e * vec2f(-1, 1), 0.0).rgb; let se = textureSampleLevel(src, smp, q.uv + e * vec2f(1, 1), 0.0).rgb;
  let l0 = dot(c, L); let l1 = dot(nw, L); let l2 = dot(ne, L); let l3 = dot(sw, L); let l4 = dot(se, L);
  let m0 = l0 / (1.0 + l0); let m1 = l1 / (1.0 + l1); let m2 = l2 / (1.0 + l2); let m3 = l3 / (1.0 + l3); let m4 = l4 / (1.0 + l4);
  let mn = min(m0, min(min(m1, m2), min(m3, m4))); let mx = max(m0, max(max(m1, m2), max(m3, m4)));
  if (mx - mn > max(0.04, mx * 0.12)) {
    var dir = vec2f(-((m1 + m2) - (m3 + m4)), (m1 + m3) - (m2 + m4));
    let red = max((m1 + m2 + m3 + m4) * 0.03, 0.008);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2f(-6), vec2f(6)) * e;
    let A = 0.5 * (textureSampleLevel(src, smp, q.uv - dir / 6.0, 0.0).rgb + textureSampleLevel(src, smp, q.uv + dir / 6.0, 0.0).rgb);
    let B = A * 0.5 + 0.25 * (textureSampleLevel(src, smp, q.uv - dir * 0.5, 0.0).rgb + textureSampleLevel(src, smp, q.uv + dir * 0.5, 0.0).rgb);
    let lb = dot(B, L); let mb = lb / (1.0 + lb);
    c = select(B, A, mb < mn || mb > mx);
  }
  let b = textureSampleLevel(src2, smp, q.uv, 0.0).rgb;
  let r = (q.uv - 0.5) * vec2f(1.2, 1.0); let vig = 1.0 - P.z * min(1.0, dot(r, r) * 2.2);
  return vec4f(tm(mix(c, b, P.y) * P.x * vig, P.w), 1);
}
`;

export const RAIN =
  COMMON +
  /* wgsl */ `
struct RO { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) uv: vec2f };
fn h1(n: u32) -> f32 {
  var s = n * 747796405u + 2891336453u; s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32(((s >> 22u) ^ s) >> 8u) / 16777216.0;
}
@vertex fn vrain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RO {
  var o: RO; let t = fr.eye.w;
  let corner = array<vec2f, 6>(vec2f(-1, 0), vec2f(1, 0), vec2f(1, 1), vec2f(-1, 0), vec2f(1, 1), vec2f(-1, 1))[vi];
  let r = vec3f(h1(ii * 3u), h1(ii * 3u + 1u), h1(ii * 3u + 2u));
  var p: vec3f; var vel: vec3f; var amt = 1.0; var len = 0.016 + 0.012 * r.z; var rad = 0.0012 + 0.0008 * r.y;
  if (ii < 5000u) {
    let box = vec3f(14.0, 8.0, 14.0);
    vel = vec3f(0.5 + 0.3 * r.z, -6.5 - r.x * 2.5, 0.7 + 0.3 * r.y);
    let ctr = fr.eye.xyz + vec3f(fr.f.x, 0, fr.f.z) * 6.0;
    p = r * box + vel * t;
    p = (fract((p - ctr) / box) - 0.5) * box + ctr; p.y = fract(r.y + vel.y * t / box.y) * box.y;
    //
    vel.x *= 0.4 + 0.9 * fr.sky.w; vel.z *= 0.4 + 0.9 * fr.sky.w;
    let sheet = N3(vec3f(p.x * 0.12 - t * 0.08, t * 0.05, p.z * 0.12 - t * 0.1)).r;
    amt = (1.0 - shelterAt(p)) * (0.35 + 1.3 * sheet) * (0.7 + 0.4 * fr.sky.w) * fr.k.y;
  } else { //
    let k = (ii - 5384u) / 16u; let A = scene[1728u + k * 2u]; let B = scene[1729u + k * 2u];
    let src = mix(A.xyz, B.xyz, floor(r.x * 7.0) / 6.0 + 0.03 * r.y);
    let fall = sqrt(2.0 * max(src.y, 0.1) / 9.81); let per = fall + (0.2 + 1.2 * r.z) / max(A.w, 0.3);
    let u = fract(t / per + r.y * 7.0) * per;
    p = src - vec3f(0, 4.905 * u * u, 0); vel = vec3f(0.02, -max(9.81 * u, 0.5), 0.02);
    amt = select(0.0, 0.35, u < fall); len = 0.014; rad = 0.0022;
  }
  let dist = length(p - fr.eye.xyz);
  let wdt = max(rad, dist * fr.f.w * fr.res.w * 1.2);
  let side = normalize(cross(vel, p - fr.eye.xyz));
  let w = p + side * corner.x * wdt - vel * corner.y * len;
  o.pos = fr.vp * vec4f(w, 1); o.uv = corner;
  if (amt <= 0.0) { o.pos = vec4f(2, 2, 2, 1); }
  let E = probe(p, 6.0);
  let cov = rad / wdt * amt * smoothstep(0.8, 2.5, dist) * (1.0 - smoothstep(10.0, 14.0, dist));
  let ld = probeRaw(p, 7.0) * 2.0 - 1.0; let an = length(ld);
  let ph = mix(1.0, clamp(phase(dot((p - fr.eye.xyz) / dist, ld / max(an, 1e-3)), 0.6) * 4.0 * PI, 0.3, 3.0), sat(an));
  o.c = (E * 0.08 * ph + fr.sky.rgb) * cov;
  return o;
}
@fragment fn frain(i: RO) -> @location(0) vec4f { return vec4f(i.c * (1.0 - abs(i.uv.x)) * sin(i.uv.y * PI), 0); }
`;
