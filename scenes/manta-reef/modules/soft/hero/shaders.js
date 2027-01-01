const ORG = `
struct HOrg {
  origin: vec4f,          //
  center: vec4f,          //
  k0: vec4f,              //
  k1: vec4f,              //
  k2: vec4f,              //
  k3: vec4f,              //
  lm: array<mat4x4f, 4>,  //
  pal: array<vec4f, 4>,   //
  ax: vec4f,              //
};
struct HNode { a: vec4u, b: vec4u }; //
`;

export const MAP_WGSL =
  ORG +
  `
@group(0) @binding(0) var<uniform> O: HOrg;
@group(0) @binding(1) var<storage, read> V: array<HNode>;
fn ribbon(m: mat4x4f, t: vec3f, r: f32, c: vec4f, s: f32) -> vec4f {
  let mx = vec3f(m[0].x, m[1].x, m[2].x); let my = vec3f(m[0].y, m[1].y, m[2].y); let k = length(mx);
  var d = vec2f(dot(t, mx), dot(t, my)) / k;
  d = select(vec2f(0.0, 1.0), d / max(length(d), 1e-4), length(d) > 0.05);
  return vec4f(c.xy + vec2f(-d.y, d.x) * s * r * k * c.w, c.zw);
}
@vertex fn vsMap(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let v = V[vi >> 1u]; let p = bitcast<vec4f>(v.a); let m = O.lm[ii];
  return ribbon(m, unpack4x8snorm(v.b.y).xyz, p.w, m * vec4f(p.xyz, 1.0), f32(vi & 1u) * 2.0 - 1.0);
}`;

export const BAKE_WGSL =
  ORG +
  `
@group(0) @binding(0) var<uniform> O: HOrg;
@group(0) @binding(1) var<storage, read_write> B: array<HNode>;
@group(0) @binding(2) var hMap: texture_depth_2d_array;
fn hocc(p: vec3f, k: i32, spread: f32, pen: f32) -> f32 {
  let l = O.lm[k] * vec4f(p, 1.0); let R = O.origin.w; let dim = vec2f(textureDimensions(hMap));
  let u = vec2f(l.x * 0.5 + 0.5, 0.5 - l.y * 0.5);
  var tr = 0.0;
  for (var i = 0; i < 24; i++) {
    let fi = f32(i) + 0.5; let th = fi * 2.39996 + f32(k);
    let off = vec2f(cos(th), sin(th)) * sqrt(fi / 24.0) * spread / (2.0 * R);
    let z = textureLoad(hMap, clamp(vec2i((u + off) * dim), vec2i(0), vec2i(dim) - 1), k, 0);
    let d = max((l.z - z) * 2.0 * R - 0.0015, 0.0);
    tr += exp(-d / pen);
  }
  return tr / 24.0;
}
fn hto(k: i32) -> vec3f { return -normalize(vec3f(O.lm[k][0].z, O.lm[k][1].z, O.lm[k][2].z)); }
@compute @workgroup_size(64) fn csBake(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 262144u;
  if (i >= u32(O.k0.w)) { return; }
  let p = bitcast<vec4f>(B[i].a); let bias = 0.004 + p.w * 0.5;
  let sun = hocc(p.xyz + hto(0) * bias * 2.0, 0, 0.012, 0.03);
  var sky = 0.0;
  for (var k = 1; k < 4; k++) { sky += hocc(p.xyz + hto(k) * (bias + 0.001), k, 0.02, 0.04); }
  sky /= 3.0;
  B[i].b.w = (B[i].b.w & 0xffffu) | (u32(sun * 255.0) << 16u) | (u32(sky * 255.0) << 24u);
}`;

const PN = 5;
export const PROBE_LEN = PN * PN * PN + 3;

export const PROBE_WGSL = (vis) =>
  ORG +
  (vis ? 'fn hVis(p: vec3f) -> f32 { return reefSunVis(p); }\n' : 'fn hVis(p: vec3f) -> f32 { return 1.0; }\n') +
  `
@group(2) @binding(0) var<uniform> O: HOrg;
@group(2) @binding(1) var<storage, read_write> PR: array<vec4f>;
fn warm(c: vec3f, k: f32) -> vec3f { let l = luminance(c); return mix(c, vec3f(l) * vec3f(1.08, 1.0, 0.92), k); }
@compute @workgroup_size(64) fn csProbe(@builtin(global_invocation_id) g: vec3u) {
  let n = ${PN}u; let i = g.x; let L = frame.sunDir.xyz; let R = O.origin.w;
  let c = O.origin.xyz + O.center.xyz;
  let N = n * n * n;
  if (i < N) {
    let q = vec3f(f32(i % n), f32((i / n) % n), f32(i / (n * n))) / f32(n - 1u) * 2.0 - 1.0;
    let p = c + q * R * 0.8;
    let qs = p + L * max((c.y + R * 0.7 - p.y) / max(L.y, 0.2), 0.0);
    let ext = min(sunShadowSoft(qs, L, 3.0), hVis(p));
    let cau = clamp(causticFactor(p, L), vec3f(0.5), vec3f(2.2));
    PR[i] = vec4f(warm(sunIrradiance(p), O.k0.y) * ext * mix(vec3f(1.0), cau, 0.6), 1.0);
  } else if (i == N) { PR[i] = vec4f(warm(ambientIrradiance(c, vec3f(0.0, 1.0, 0.0)), O.k0.y * 0.6), 1.0); }
  else if (i == N + 1u) { PR[i] = vec4f(warm(ambientIrradiance(c, vec3f(0.0, -1.0, 0.0)), O.k0.y * 0.6), 1.0); }
  else if (i == N + 2u) { PR[i] = vec4f(warm(ambientIrradiance(c, normalize(-frame.camFwd.xyz * 0.8 + vec3f(0.0, 0.5, 0.0))), O.k0.y * 0.6), 1.0); }
}
`;

const COMMON = (g) =>
  ORG +
  `
struct HDrv { r: vec4f, d: vec4f, q: vec4f };
@group(${g}) @binding(0) var<uniform> O: HOrg;
@group(${g}) @binding(1) var<storage, read> V: array<HNode>;
@group(${g}) @binding(2) var<storage, read> D: array<HDrv>;
fn hq(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
struct HSk { p: vec3f, q: vec4f };
fn hskin(id: u32, w: f32, p: vec3f) -> HSk {
  let a = D[id & 0xffffu]; let b = D[id >> 16u];
  var o: HSk;
  o.p = mix(a.r.xyz + a.d.xyz + hq(a.q, p - a.r.xyz), b.r.xyz + b.d.xyz + hq(b.q, p - b.r.xyz), w);
  o.q = normalize(mix(a.q, b.q * select(1.0, -1.0, dot(a.q, b.q) < 0.0), w));
  return o;
}
`;

export const SHADOW_WGSL =
  COMMON(1) +
  `
@vertex fn vsShadow(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let v = V[vi >> 1u]; let p = bitcast<vec4f>(v.a); let t = unpack4x8snorm(v.b.y);
  let s = hskin(v.b.x, t.w, p.xyz); let m = shadowView.viewProj;
  let c = m * vec4f(s.p + O.origin.xyz, 1.0);
  let T = hq(s.q, t.xyz);
  let mx = vec3f(m[0].x, m[1].x, m[2].x); let my = vec3f(m[0].y, m[1].y, m[2].y); let k = length(mx);
  var d = vec2f(dot(T, mx), dot(T, my)) / k;
  d = select(vec2f(0.0, 1.0), d / max(length(d), 1e-4), length(d) > 0.05);
  return vec4f(c.xy + vec2f(-d.y, d.x) * (f32(vi & 1u) * 2.0 - 1.0) * max(p.w, shadowView.cascade.y * 0.5) * k, c.zw);
}`;

export const DRAW_WGSL =
  COMMON(2) +
  `
@group(2) @binding(3) var<storage, read> PR: array<vec4f>;
const PN = ${PN};
const PT = ${PN * PN * PN};
fn probe(p: vec3f) -> vec3f {
  let q = clamp(((p - O.center.xyz) / (O.origin.w * 0.8)) * 0.5 + 0.5, vec3f(0.0), vec3f(0.999)) * f32(PN - 1);
  let i = vec3i(q); let f = fract(q); let o = i.x + i.y * PN + i.z * PN * PN;
  let x0 = mix(mix(PR[o].rgb, PR[o + 1].rgb, f.x), mix(PR[o + PN].rgb, PR[o + PN + 1].rgb, f.x), f.y);
  let o2 = o + PN * PN;
  let x1 = mix(mix(PR[o2].rgb, PR[o2 + 1].rgb, f.x), mix(PR[o2 + PN].rgb, PR[o2 + PN + 1].rgb, f.x), f.y);
  return mix(x0, x1, f.z);
}
fn amb(n: vec3f) -> vec3f { return mix(PR[PT + 1].rgb, PR[PT].rgb, n.y * 0.5 + 0.5); }
fn hwrap(nl: f32, wr: vec3f) -> vec3f { let w = clamp((vec3f(nl) + wr) / (1.0 + wr), vec3f(0.0), vec3f(1.0)); return w * w * (1.15 + wr); }
fn hback(nl: f32) -> f32 { return clamp(0.55 - 0.45 * nl, 0.0, 1.0); }

struct HOut { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) @interpolate(linear) e: vec3f };
@vertex fn vsStrand(@builtin(vertex_index) vi: u32) -> HOut {
  let v = V[vi >> 1u]; let sg = f32(vi & 1u) * 2.0 - 1.0;
  let P = bitcast<vec4f>(v.a); let t4 = unpack4x8snorm(v.b.y); let m4 = unpack4x8snorm(v.b.z); let g = unpack4x8unorm(v.b.w);
  let s = hskin(v.b.x, t4.w, P.xyz);
  let wp = s.p + O.origin.xyz;
  let toC = frame.camPos.xyz - wp; let dist = max(length(toC), 0.05); let Vd = toC / dist;
  let T = normalize(hq(s.q, t4.xyz)); let M = normalize(hq(s.q, m4.xyz)); let L = frame.sunDir.xyz;
  var Sd = cross(T, Vd); let sl = length(Sd);
  Sd = select(frame.invView[0].xyz, Sd / max(sl, 1e-4), sl > 0.02);
  let F = cross(Sd, T);
  let c0 = frame.viewProj * vec4f(wp, 1.0);
  let spm = 0.5 * frame.resolution.y * frame.proj[1][1] / max(c0.w, 0.05);
  let face = abs(dot(mix(M, O.ax.xyz * sign(dot(M, O.ax.xyz) + 1e-4), 0.3), Vd));
  let Ma = M * (smoothstep(-0.4, 0.4, dot(M, Vd)) * 2.0 - 1.0);
  //
  let gap = O.center.w * spm * max(face, 0.35);
  let r0 = P.w * spm;
  let r = max(mix(r0 * O.k1.w, r0, smoothstep(0.8, 2.5, r0)), 0.05);
  let fw = O.k1.y * (1.0 + 0.3 * smoothstep(0.4, 0.95, 1.0 - face)) * (1.0 + O.k1.z * (1.0 - smoothstep(1.5, 4.0, gap)));
  let ext = r + fw;
  let c1 = frame.viewProj * vec4f(wp + Sd * (0.02 / spm) * 20.0, 1.0);
  var sd = (c1.xy / c1.w - c0.xy / c0.w) * frame.resolution.xy;
  sd = sd / max(length(sd), 1e-8);
  var o: HOut;
  o.pos = vec4f(c0.xy + sd * ext * sg * 2.0 * frame.resolution.zw * c0.w, c0.zw);
  o.e = vec3f(ext * sg, r, fw);

  // mean light over the visible half of a round branch; branches several pixels wide show their lit flank
  let sh = O.k2.z * (normalize(Ma * 0.8 + F * 0.2 + vec3f(0.0, 0.6, 0.0)));
  let n0 = normalize(F + sh);
  let n1 = normalize(F * 0.5 + Sd * sg * 0.866 + sh); let n2 = normalize(F * 0.5 - Sd * sg * 0.866 + sh);
  let cone = smoothstep(0.6, 2.2, r) * O.k2.x;
  let w = mix(vec3f(0.5, 0.25, 0.25), vec3f(0.3, 0.7, 0.0), cone);
  let q = vec3f(dot(n0, L), dot(n1, L), dot(n2, L));

  let tv = g.y - 0.5; let age = g.x + tv * 0.5;
  var alb = mix(O.pal[0].rgb, O.pal[1].rgb, smoothstep(0.05, 0.55, age));
  alb = mix(alb, O.pal[2].rgb, smoothstep(0.7, 1.05, age) * 0.8) * (0.97 + tv * O.k2.y);
  let thin = 1.0 - smoothstep(0.0015, 0.008, P.w * select(1.0, min(1.0, 0.013 / max(O.center.w, 1e-3)), O.k3.z > 0.5));
  //
  let keep = 1.0 - O.k1.x * smoothstep(3.0, 13.0, dist);
  let tint = mix(vec3f(luminance(O.pal[3].rgb)), O.pal[3].rgb, keep);
  let trans = mix(0.15, 0.9, thin);
  let dense = mix(1.0, 0.6, thin);
  let wr = (0.2 + 0.5 * trans) * (0.5 + tint * 0.7);
  let wd = hwrap(q.x, wr) * w.x + hwrap(q.y, wr) * w.y + hwrap(q.z, wr) * w.z;
  let ab = amb(n0) * w.x + amb(n1) * w.y + amb(n2) * w.z;
  let bk = dot(vec3f(hback(q.x), hback(q.y), hback(q.z)), w);
  let direct = mix(1.0, g.z, O.k2.w);
  let ao = mix(1.0, clamp(g.w * 1.15, 0.0, 1.0), 0.6) * m4.w;
  let Es = probe(s.p);
  let A = ab * ao * mix(tint, vec3f(1.0), 0.6 + 0.4 * ao);
  let gain = O.k0.x / PI * mix(1.0, O.k3.x, smoothstep(6.0, 14.0, dist));
  let pig = mix(vec3f(luminance(alb)), alb, keep);
  let light = pig * (Es * direct * mix(tint * 0.9, vec3f(1.0), smoothstep(0.2, 1.0, direct)) * wd * 1.1 + A) * gain * 0.93;
  let path = (1.0 - exp(-dense * 1.9)) * 2.0 + 0.2;
  let tr = exp(-(vec3f(1.15) - tint) * path * 1.6) * exp(-path * 0.45);
  let hg = min(0.6975 / pow(1.3025 - 1.1 * dot(-L, Vd), 1.5), 6.0);
  let peak = max(max(pig.r, max(pig.g, pig.b)), 0.03);
  let tc = tr * mix(vec3f(1.0), pig / peak, 0.5) * (0.25 + 0.9 * peak) * trans * O.k0.z * gain;
  let col = light + tc * (Es * mix(direct, 1.0, 0.15) * mix(tint, vec3f(1.0), 0.5) * bk * (0.55 + 0.45 * hg) + PR[PT + 2].rgb * (0.15 + 0.85 * ao) * 0.75);
  o.c = applyMediumForward(max(col, vec3f(0.0)), mix(wp, frame.camPos.xyz, O.k3.y));
  return o;
}
//
fn hcdf(x: f32, h: f32) -> f32 { let u = clamp(x / h, -1.0, 1.0); let t = 1.0 - abs(u); return select(0.5 * t * t, 1.0 - 0.5 * t * t, u > 0.0); }
@fragment fn fsStrand(i: HOut) -> @location(0) vec4f {
  let a = hcdf(i.e.y - i.e.x, i.e.z) - hcdf(-i.e.y - i.e.x, i.e.z);
  return vec4f(i.c * a, a);
}`;
