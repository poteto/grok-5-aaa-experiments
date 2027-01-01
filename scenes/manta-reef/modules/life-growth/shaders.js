export const K = 8;
export const LINKS = 3;
export const MAXC = 16;
export const CW = 4;
export const MAXE = 4;
export const MAXI = 2;
export const NMAT = 24;
export const MW = 7;
export const UH = 7;

export const COMMON = `
struct GU {
  a: vec4f,      //
  b: vec4f,      //
  c: vec4f,      //
  d: vec4f,      //
  e: vec4f,      //
  f: vec4f,      //
  g: vec4f,      //
  mat: array<vec4f, ${NMAT * MW}>,
  con: array<vec4f, ${MAXC * CW}>,   //
  ev: array<vec4f, ${MAXE * 2}>,    //
  h: vec4f,                          //
  im: array<vec4f, ${MAXI * 3}>,    //
};
//
struct GS { r: vec4f, m: vec4f, f: vec4f, n: vec4f, o: vec4f };
`;

const MOTION = `
fn gMotion(drv: u32, t: f32, f: f32) -> vec3f {
  let n = u32(U.a.z);
  let x = fract(t / U.a.y + 1.0) * U.a.z;
  let i0 = min(u32(x), n - 1u); let i1 = (i0 + 1u) % n; let w = x - floor(x);
  let g = clamp(f, 0.0, 1.0) * ${LINKS}.0;
  let l1 = min(u32(g), ${LINKS - 1}u); let q = g - f32(l1);
  let b0 = (drv * n + i0) * ${LINKS}u; let b1 = (drv * n + i1) * ${LINKS}u;
  let hi = mix(MT[b0 + l1].xyz, MT[b1 + l1].xyz, w);
  var lo = vec3f(0.0);
  if (l1 > 0u) { lo = mix(MT[b0 + l1 - 1u].xyz, MT[b1 + l1 - 1u].xyz, w); }
  return mix(lo, hi, q);
}
fn gStretch(drv: u32, t: f32) -> f32 {
  let n = u32(U.a.z);
  let x = fract(t / U.a.y + 1.0) * U.a.z;
  let i0 = min(u32(x), n - 1u); let i1 = (i0 + 1u) % n;
  return clamp(mix(MT[(drv * n + i0) * ${LINKS}u].w, MT[(drv * n + i1) * ${LINKS}u].w, x - floor(x)), -1.0, 1.0);
}
//
fn gBody(drv: u32, t: f32, f: f32) -> vec3f {
  let m = gMotion(drv, t, f);
  let st = gStretch(drv, t) * U.g.w;
  return m * (1.0 + 0.25 * st) + vec3f(0.0, 0.12 * st * f * f, 0.0);
}
//
//
fn gKelvin(r: vec3f, f: vec3f, e: f32) -> vec3f {
  let re = sqrt(dot(r, r) + e * e); let re3 = re * re * re;
  return (f * (1.0 / re + 0.5 * e * e / re3) + r * (dot(f, r) / re3)) * (e / 1.5);
}
//
fn gImpact(a: f32) -> f32 {
  if (a <= 0.0 || a > 3.0) { return 0.0; }
  let rise = 1.0 - exp(-a / 0.06);
  return rise * exp(-1.9 * a) * cos(3.6 * a) * 1.25 * (1.0 - smoothstep(2.2, 3.0, a));
}
//
fn gSquash(p: vec3f) -> vec3f {
  var o = vec3f(0.0);
  let n = min(u32(U.h.x), ${MAXI}u);
  for (var i = 0u; i < n; i++) {
    let A = U.im[i * 3u]; let B = U.im[i * 3u + 1u]; let C = U.im[i * 3u + 2u].xyz;
    //
    let r = p - B.xyz; let lh = length(p - A.xyz);
    if (lh > A.w * 1.3) { continue; }
    let k = gImpact(B.w - 0.15 * lh / A.w) * (1.0 - smoothstep(0.3 * A.w, 1.3 * A.w, lh));
    let h = dot(r, C); let rad = r - C * h;
    o += (rad * 0.12 - C * (clamp(h + 0.4 * A.w, 0.0, 1.2 * A.w) * 0.15)) * k;
  }
  return o;
}
//
fn gWhip(p: vec3f) -> vec3f {
  var o = vec3f(0.0);
  let n = min(u32(U.h.x), ${MAXI}u);
  for (var i = 0u; i < n; i++) {
    let A = U.im[i * 3u]; let B = U.im[i * 3u + 1u]; let C = U.im[i * 3u + 2u].xyz;
    let d = p - A.xyz; let l = length(d);
    if (l > A.w * 1.5) { continue; }
    let k = gImpact(B.w - 0.45 * l / A.w) * (1.0 - smoothstep(0.4 * A.w, 1.5 * A.w, l));
    let rad = d - C * dot(d, C);
    o += normalize(rad + (p - B.xyz) * 0.3 - C * 0.25 * l + vec3f(1e-4, 0.0, 0.0)) * k;
  }
  return o;
}
fn gBodyLoad(p: vec3f) -> vec3f {
  var o = vec3f(0.0);
  let n = min(u32(U.g.z), ${MAXE}u);
  for (var i = 0u; i < n; i++) {
    let A = U.ev[i * 2u]; let B = U.ev[i * 2u + 1u];
    let r = p - A.xyz;
    if (dot(r, r) > 9.0 * A.w * A.w) { continue; }
    o += gKelvin(r, B.xyz, A.w) * (1.0 - smoothstep(1.5 * A.w, 3.0 * A.w, length(r)));
  }
  return o;
}
`;
const FILL = (has) =>
  `fn gFill(p: vec3f, N: vec3f, Ng: vec3f, legacy: vec3f, sun: vec3f) -> vec3f { ${has ? 'return fillIrradiance(p, N, Ng, legacy, sun);' : 'return legacy;'} }\n`;
const LIGHT = `
//
fn gExt(p: vec3f, L: vec3f) -> f32 {
  let q = p + L * U.f.x;
  return 0.25 * (sunShadowTap(q) + sunShadowTap(q + vec3f(0.12, 0.05, 0.07)) + sunShadowTap(q + vec3f(-0.1, 0.08, 0.09)) + sunShadowTap(q + vec3f(0.0, 0.1, -0.13)));
}
fn gCaus(p: vec3f) -> f32 { let cv = causticFactor(p, vec3f(0.0, 1.0, 0.0)).x - 1.0; return 1.0 + U.d.x * cv / (1.0 + 1.5 * abs(cv)); }
`;

export const POSE = (hasFill) =>
  COMMON +
  FILL(hasFill) +
  `
@group(2) @binding(0) var<uniform> U: GU;
@group(2) @binding(1) var<storage, read> S: array<GS>;
@group(2) @binding(2) var<storage, read> RN: array<vec4u>;
@group(2) @binding(3) var<storage, read> MT: array<vec4f>;
@group(2) @binding(4) var<storage, read> VIS: array<u32>;
@group(2) @binding(5) var<storage, read_write> PN: array<vec4u>;
@group(2) @binding(6) var<storage, read_write> PL: array<vec4f>;
${MOTION}
${LIGHT}
//
//
//
fn gContact(p: vec3f, root: vec3f) -> vec3f {
  var best = vec3f(0.0); var bw = 0.0;
  let n = min(u32(U.b.x), ${MAXC}u);
  for (var i = 0u; i < n; i++) {
    let A = U.con[i * 4u]; let B = U.con[i * 4u + 1u]; let C = U.con[i * 4u + 2u];
    let ab = B.xyz - A.xyz;
    let h = clamp(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    let c = A.xyz + ab * h;
    //
    let Vw = U.con[i * 4u + 3u];
    var d = p - c; let fr = clamp(dot(d, Vw.xyz), 0.0, Vw.w); d -= Vw.xyz * fr;
    let l = length(d);
    if (l < A.w) {
      //
      var dr = root - c; dr -= Vw.xyz * dot(dr, Vw.xyz);
      var side = dr - ab * (dot(dr, ab) / max(dot(ab, ab), 1e-6)); side.y *= 0.25;
      let dir = normalize(side + d * vec3f(0.3, 0.05, 0.3) + vec3f(1e-4, 0.0, 0.0));
      let pen = A.w - l;
      let push = (dir * (pen * 1.3 + 0.15 * A.w) + C.xyz * (pen / A.w)) * B.w;
      let w = dot(push, push);
      if (w > bw) { bw = w; best = push; }
    }
  }
  return best;
}

@compute @workgroup_size(64) fn csPose(@builtin(global_invocation_id) g: vec3u) {
  let vi = g.x; if (vi >= u32(U.a.w)) { return; }
  let si = VIS[vi]; let s = S[si];
  let t = U.a.x; let drv = u32(s.m.x); let drv2 = u32(s.o.z);
  let root = s.r.xyz; let L = frame.sunDir.xyz;
  var rest: array<vec3f, ${K}>; var tgt: array<vec3f, ${K}>; var att: array<u32, ${K}>;
  let gain = U.b.y;
  let ph = s.f.w * 40.0; let w = TAU * t / U.a.y;
  let wander = vec3f(sin(w * 13.0 + ph), sin(w * 11.0 + ph * 1.7) * 0.5, cos(w * 15.0 + ph * 0.6)) * (s.o.x * U.c.z);
  var squash = vec3f(0.0);
  if (U.g.z > 0.5 && s.o.w > 0.9) { squash = gBodyLoad(root) * s.f.x; }
  var whip = vec3f(0.0);
  if (U.h.x > 0.5 && s.o.w > 0.9) { squash += gSquash(root) * s.f.x; whip = gWhip(root + bitcast<vec3f>(RN[si * ${K}u + ${K - 1}u].xyz)); }
  for (var k = 0u; k < ${K}u; k++) {
    let rn = RN[si * ${K}u + k];
    let u = f32(k) / ${K - 1}.0;
    rest[k] = root + bitcast<vec3f>(rn.xyz); att[k] = rn.w;
    var d = vec3f(0.0);
    if (s.m.w > 0.0) { d = gBody(drv, t, mix(s.f.x, s.f.y, u)) * (s.m.w * s.m.z); }
    if (s.o.x > 0.0) { d += gMotion(drv2, t + s.m.y - u * U.g.x, u) * (s.o.x * s.o.y) + wander * (u * u); }
    tgt[k] = rest[k] + d * gain + squash;
  }
  var lenK = 1.0;
  if (s.o.x > 0.0) {
    lenK = 1.0 + 0.12 * gStretch(drv2, t + s.m.y) * U.g.w * gain;
    if (dot(whip, whip) > 1e-6) {
      let sl = length(rest[${K - 1}u] - rest[0]);
      //
      for (var k = 1u; k < ${K}u; k++) { let u = f32(k) / ${K - 1}.0; tgt[k] += whip * (sl * (1.0 * u * u + 0.25 * u)); }
    }
  }
  var touch = 0.0;
  if (U.b.x > 0.5 && s.o.w > 0.9) {
    let c1 = gContact(tgt[${K - 1}u], root); let c2 = gContact(tgt[${K / 2}u], root) * 1.6;
    var c = select(c2, c1, dot(c1, c1) > dot(c2, c2));
    let sl = length(rest[${K - 1}u] - rest[0]);
    let cl = length(c); c *= min(1.0, sl * 1.3 / max(cl, 1e-5)) * s.o.w;
    touch = clamp(cl / max(sl, 0.02), 0.0, 1.0);
    for (var k = 1u; k < ${K}u; k++) { let u = f32(k) / ${K - 1}.0; tgt[k] += c * (u * (1.4 - 0.4 * u)); }
  }
  for (var k = 1u; k < ${K}u; k++) {
    let l = length(rest[k] - rest[k - 1u]) * lenK;
    let e = tgt[k] - tgt[k - 1u];
    tgt[k] = tgt[k - 1u] + e / max(length(e), 1e-6) * l;
  }
  let opened = clamp(max(touch, length(whip)) * 1.2, 0.0, 0.8);
  let Ng = normalize(s.n.xyz + vec3f(0.0, 1e-4, 0.0));
  let pm = tgt[${K - 3}u];
  let sun = sunIrradiance(pm);
  let ext = gExt(pm, L);
  let amb = ambientIrradiance(pm, normalize(Ng + vec3f(0.0, 0.7, 0.0)));
  let fill = gFill(pm, normalize(Ng + vec3f(0.0, 0.4, 0.0)), Ng, sun * 0.12, sun);
  PL[vi * 3u] = vec4f(sun * (mix(U.g.y, 1.0, ext) * gCaus(pm) * U.e.x), touch);
  PL[vi * 3u + 1u] = vec4f(amb * U.d.w, 0.0);
  PL[vi * 3u + 2u] = vec4f(fill * U.d.z, 0.0);
  let T0 = normalize(tgt[1] - tgt[0] + vec3f(0.0, 1e-6, 0.0));
  var sd = normalize(cross(T0, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(T0.y) > 0.9)));
  let ob = vi * ${K * 2}u;
  for (var k = 0u; k < ${K}u; k++) {
    let a = tgt[max(k, 1u) - 1u]; let b = tgt[min(k + 1u, ${K - 1}u)];
    let T = normalize(b - a + vec3f(0.0, 1e-6, 0.0));
    sd = normalize(sd - T * dot(sd, T) + vec3f(1e-5, 2e-5, 0.0));
    var A = unpack4x8unorm(att[k]);
    //
    A.y = mix(A.y, max(A.y, 0.7), opened); A.z = mix(A.z, max(A.z, 0.6), opened);
    PN[ob + k * 2u] = bitcast<vec4u>(vec4f(tgt[k], s.r.w * A.x * 2.0));
    PN[ob + k * 2u + 1u] = vec4u(pack4x8snorm(vec4f(sd, 0.0)), pack4x8snorm(vec4f(T, 0.0)), pack4x8unorm(A), si);
  }
}
`;

const SHADE = `
struct GO {
  @builtin(position) clip: vec4f,
  @location(0) w: vec3f,
  @location(1) n: vec3f,
  @location(2) b: vec3f,
  @location(3) alb: vec3f,
  @location(4) sun: vec3f,
  @location(5) amb: vec3f,
  @location(6) fill: vec3f,
  @location(7) @interpolate(perspective, centroid) li: vec4f,  //
  @location(8) ng: vec4f,                      //
  @location(9) tc: vec4f,                      //
  @location(10) @interpolate(flat) mi: u32,
};
fn gShade(i: GO) -> vec4f {
  let mode = i.tc.w;
  var N = normalize(i.n);
  let x = clamp(i.li.w, -1.0, 1.0);
  if (mode > 0.5) { N = normalize(N * sqrt(max(1.0 - x * x, 0.02)) + i.b * x); }
  let toC = frame.camPos.xyz - i.w; let rng = length(toC); let V = toC / rng; let L = frame.sunDir.xyz;
  let Ng = normalize(i.ng.xyz + vec3f(0.0, 1e-4, 0.0));
  var ao = clamp(i.li.x, 0.0, 1.0); var sv = clamp(i.li.y, 0.0, 1.0); var tip = clamp(i.li.z, 0.0, 1.0);
  let m3 = U.mat[i.mi + 3u]; let m4 = U.mat[i.mi + 4u]; let m5 = U.mat[i.mi + 5u];
  //
  let settle = select(0.0, smoothstep(5.0, 10.0, rng), m5.w < 0.3);
  ao = mix(ao, 0.6, settle * 0.6); sv = mix(sv, 0.6, settle * 0.6); tip *= 1.0 - 0.6 * settle;
  let wrap = U.mat[i.mi].w + settle * 0.4; let trans = U.mat[i.mi + 1u].w * U.d.y * (1.0 - 0.5 * settle); let fuzz = m3.y * (1.0 - 0.6 * settle); let kind = m5.x;
  let fw = length(fwidth(i.tc.xyz));
  let fine = (1.0 - smoothstep(0.35, 1.0, fw)) * m3.w;
  var grain = 0.0; var alb = max(i.alb, vec3f(0.0));
  alb = mix(alb, U.mat[i.mi + 1u].rgb * vec3f(1.35, 1.0, 0.6) * 0.95, settle * 0.7);
  if (fine > 0.01) {
    if (kind > 3.5 && kind < 4.5) {
      //
      let c = worley3(i.tc.xyz);
      let dot1 = 1.0 - smoothstep(0.15, 0.55, c.x);
      grain = (dot1 - 0.35) * fine * 1.3;
      alb *= mix(vec3f(1.0), vec3f(0.85, 0.85, 0.8) + 0.3 * hash33(floor(i.tc.xyz)).x, fine);
      
    } else if (kind > 1.5 && kind < 2.5) {
      //
      let st = vnoise3(i.tc.xyz * vec3f(0.5, 2.2, 2.2)) * 0.6 + vnoise3(i.tc.xyz * vec3f(1.5, 5.0, 5.0)) * 0.4;
      grain = (st - 0.5) * fine * 1.4;
      alb = mix(alb, alb * m4.rgb * m4.rgb * 0.75, smoothstep(0.0, 0.3, grain) * 0.8);
    } else { grain = (vnoise3(i.tc.xyz) - 0.5) * fine; }
  }
  alb *= 1.0 + grain * 0.6;
  let nl = dot(N, L); let nv = clamp(dot(N, V), 0.0, 1.0);
  let gz = 1.0 - nv; let graze = gz * gz;
  let own = clamp((nl + wrap) / (1.0 + wrap), 0.0, 1.0);
  let mass = clamp((dot(Ng, L) + 0.5) / 1.5, 0.0, 1.0);
  let tint = m4.rgb;
  let vis = mix(tint * 0.05, vec3f(1.0), sv * sv * (1.5 - 0.5 * sv));
  let occ = mix(U.e.y, 1.0, ao);
  let occC = occ * mix(tint, vec3f(1.0), occ);
  let sky = 0.5 + 0.8 * clamp(mix(N.y, Ng.y, 0.5) * 0.5 + 0.5, 0.0, 1.0);
  let light = i.sun * vis;
  let diff = mix(own, mass, 0.4);
  //
  let path = mix(1.6, 0.6, tip) * mix(1.25, 0.55, gz);
  let T = exp(-path * (vec3f(1.0) - tint * 0.8) * 2.2);
  let thin = trans * select(0.45 + 0.75 * tip, 0.3 + 1.2 * max(tip, smoothstep(0.5, 1.0, clamp(i.ng.w, 0.0, 1.0)) * 0.6), kind > 0.5 && kind < 1.5);
  //
  let soft = kind > 0.5 && kind < 1.5;
  let refl = alb * (1.0 - select(0.3, 0.5, soft) * clamp(thin, 0.0, 1.0) * T);
  var col = refl * (light * (diff * mix(0.6, 1.1, ao)) + i.amb * occC * sky + i.fill * occ);
  let ct = dot(-L, V); let g = 0.55;
  let hg = min((1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * ct, 1.5), 6.0);
  let back = clamp(0.5 - 0.5 * nl, 0.0, 1.0);
  let thru = alb * T * thin * 1.5;
  col += thru * (i.sun * (mix(0.1, 1.0, sv) * back * mix(1.0, hg, 0.35) * 0.8) + (i.amb + i.fill * 0.5) * (occ * occ * select(0.6, 0.9, soft)));
  //
  col += alb * tint * (i.sun * 0.6 + i.amb * 0.6) * (m4.w * U.e.z * 0.7 * (0.15 + 0.85 * sqrt(sv)) * (1.0 - 0.6 * ao));
  col += alb * (light * 0.35 + i.amb) * (fuzz * graze * occ);
  if (m3.z > 0.0) {
    let H = normalize(V + L);
    col += light * (pow(max(dot(N, H), 0.0), 10.0) * m3.z * 0.04 * (1.0 - smoothstep(4.0, 9.0, rng)));
  }
  if (kind > 4.5) {
    //
    let al = clamp(i.ng.w, 0.0, 1.0); let pv = clamp(i.tc.x, 0.0, 1.0); let spine = step(i.tc.y, -0.5);
    let Nf = normalize(N * 0.7 + Ng * 0.8 + vec3f(0.0, 0.35, 0.0));
    let core = mix(0.18, 1.0, smoothstep(0.0, 0.6, al));
    let occF = mix(0.3, 1.0, ao) * core * mix(0.6, 1.1, pv);
    let visF = mix(0.3, 1.0, sv) * mix(0.3, 1.0, smoothstep(0.0, 0.55, al));
    let lam = clamp((dot(Nf, L) + 0.25) / 1.25, 0.0, 1.0);
    let up = clamp(Nf.y * 0.5 + 0.5, 0.0, 1.0);
    let fa = alb * mix(1.0, 0.6, spine) * mix(0.8, 1.1, pv);
    let tr = clamp(0.3 - dot(Nf, L), 0.0, 1.0) * trans * (0.4 + 0.6 * pv) * (1.0 - spine);
    col = fa * (i.sun * visF * (lam * 1.25 + tr * 0.7) * mix(0.7, 1.1, pv) + (i.amb * mix(0.25, 1.3, up * up * (1.5 - 0.5 * up)) + i.fill * mix(0.3, 1.1, up)) * occF);
    col += fa * i.sun * (fuzz * graze * visF * 0.5);
  }
  //
  col *= U.b.z * mix(1.0, 0.8, smoothstep(7.0, 13.0, rng) * m5.w);
  //
  let lref = max(luminance(i.sun + i.amb), 1e-4);
  var lc = luminance(col);
  let kn = U.e.w * lref;
  let over = max(lc - kn, 0.0);
  col *= (min(lc, kn) + over / (1.0 + over / max(kn, 1e-5))) / max(lc, 1e-6);
  //
  lc = luminance(col);
  let chroma = col / max(lc, 1e-5) - 1.0;
  let keep = mix(U.f.w, 1.0, exp(-max(rng - U.f.y, 0.0) / U.f.z));
  col = max(lc * (1.0 + chroma * (U.c.y * mix(1.0, keep, m5.w * U.c.w))), vec3f(0.0));
  if (U.c.x > 0.5) { return vec4f(4.0, 0.0, 4.0, 1.0); }
  return vec4f(applyMedium(col / PI, i.w), 1.0);
}
@fragment fn fs(i: GO) -> @location(0) vec4f { return gShade(i); }
fn gAlbedo(mi: u32, u: f32, tone: f32, seed: f32) -> vec4f {
  let m0 = U.mat[mi]; let m1 = U.mat[mi + 1u]; let m2 = U.mat[mi + 2u];
  var a = mix(m0.rgb, m1.rgb, smoothstep(0.0, 0.65, u));
  let tip = smoothstep(m2.w, min(m2.w + 0.25, 1.0), u + (seed - 0.5) * 0.12);
  a = mix(a, m2.rgb, tip);
  a *= (0.88 + 0.24 * fract(seed * 7.13)) * (0.8 + 0.4 * tone);
  //
  a *= mix(vec3f(1.0), mix(vec3f(0.92, 1.04, 1.0), vec3f(1.12, 0.96, 0.92), tone), U.mat[mi + 6u].w * select(0.0, 1.0, (U.mat[mi + 5u].x > 3.5 && U.mat[mi + 5u].x < 4.5) || U.mat[mi + 6u].z > 2.0));
  return vec4f(a, tip);
}
`;

export const TUBE =
  COMMON +
  `
@group(2) @binding(0) var<uniform> U: GU;
@group(2) @binding(1) var<storage, read> S: array<GS>;
@group(2) @binding(2) var<storage, read> PN: array<vec4u>;
@group(2) @binding(3) var<storage, read> PL: array<vec4f>;
${SHADE}
struct GN { c: vec3f, r: f32, T: vec3f, S: vec3f, A: vec4f, sl: f32, slope: f32 };
fn gNode(ii: u32, al: f32) -> GN {
  let k0 = min(u32(al), ${K - 2}u); let f = al - f32(k0);
  let b = (ii * ${K}u + k0) * 2u;
  let p0 = bitcast<vec4f>(PN[b]); let p1 = bitcast<vec4f>(PN[b + 2u]);
  let q0 = PN[b + 1u]; let q1 = PN[b + 3u];
  let t0 = unpack4x8snorm(q0.y).xyz; let t1 = unpack4x8snorm(q1.y).xyz;
  var o: GN;
  o.sl = length(p1.xyz - p0.xyz);
  let m0 = t0 * o.sl; let m1 = t1 * o.sl; let f2 = f * f; let f3 = f2 * f;
  o.c = (2.0 * f3 - 3.0 * f2 + 1.0) * p0.xyz + (f3 - 2.0 * f2 + f) * m0 + (3.0 * f2 - 2.0 * f3) * p1.xyz + (f3 - f2) * m1;
  o.T = normalize(mix(t0, t1, f) + vec3f(0.0, 1e-5, 0.0));
  o.S = mix(unpack4x8snorm(q0.x).xyz, unpack4x8snorm(q1.x).xyz, f);
  o.A = mix(unpack4x8unorm(q0.z), unpack4x8unorm(q1.z), f);
  o.r = mix(p0.w, p1.w, f);
  o.slope = clamp((p0.w - p1.w) / max(o.sl, 1e-4), -1.2, 1.2);
  return o;
}
@vertex fn vs(@location(0) v: vec4f, @location(1) w: vec4f, @builtin(instance_index) ii: u32) -> GO {
  let si = PN[ii * ${K * 2}u + 1u].w;
  let s = S[si]; let mi = u32(s.f.z) * ${MW}u;
  let m3 = U.mat[mi + 3u]; let m5 = U.mat[mi + 5u]; let m6 = U.mat[mi + 6u];
  let mode = w.x;
  var o: GO; o.mi = mi;
  o.sun = PL[ii * 3u].rgb; o.amb = PL[ii * 3u + 1u].rgb; o.fill = PL[ii * 3u + 2u].rgb;
  let pxk = 0.5 * frame.resolution.y * frame.proj[1][1];
  var seed = s.f.w; var u = v.x / ${K - 1}.0; var across = 0.0; var smode = 0.0;
  var A: vec4f; var ng = s.n.xyz;
  o.b = vec3f(0.0);
  if (mode < 1.5) {
    let g = gNode(ii, v.x); A = g.A;
    let toC = frame.camPos.xyz - g.c; let dist = max(length(toC), 0.05); let V = toC / dist;
    //
    let back = (${K - 1}.0 - v.x) * g.sl / max(s.r.w, 1e-4);
    let bq = (back - 0.5) / 1.1; let bk = m3.x * (0.7 + 0.6 * seed);
    let r0 = g.r * (1.0 + bk * exp(-bq * bq));
    let r = max(r0, min(U.b.w * dist / pxk, r0 * 2.5));
    let slope = g.slope - bk * exp(-bq * bq) * (2.0 * bq / 1.1);
    if (mode < 0.5) {
      let B = normalize(cross(g.T, g.S) + vec3f(1e-5, 0.0, 0.0)); let Sx = cross(B, g.T);
      let rd = Sx * v.y + B * v.z; let ca = cos(v.w); let sa = sin(v.w);
      o.w = g.c + rd * (r * ca) + g.T * (r * sa * 1.1);
      o.n = normalize(rd * ca + g.T * (sa + slope * ca) + vec3f(0.0, 1e-5, 0.0));
      o.tc = vec4f(v.x * g.sl / max(s.r.w, 0.004) * 1.5, v.y * 1.6 + seed * 40.0, v.z * 1.6 + seed * 70.0, 0.0);
    } else {
      var B = cross(g.T, V); let bl = length(B);
      B = select(g.S, B / max(bl, 1e-5), bl > 0.02);
      let F = normalize(cross(B, g.T));
      o.w = g.c + B * (r * v.y * v.z) + g.T * (r * v.w) + F * (r * 0.5);
      o.n = normalize(F + g.T * (v.w * 0.8)); o.b = B; across = v.y; smode = 1.0;
      o.tc = vec4f(v.x * g.sl * 110.0, v.y * 1.2 + seed * 50.0, seed * 91.0, 1.0);
      if (m5.x > 4.5) { o.n = select(F, -F, dot(F, V) < 0.0); o.tc = vec4f(0.3, -1.0, 0.0, 1.0); }
    }
  } else if (mode > 4.5) {
    //
    let g = gNode(ii, v.x); A = g.A;
    let B = normalize(cross(g.T, g.S) + vec3f(1e-5, 0.0, 0.0)); let Sx = cross(B, g.T);
    let h = hash33(vec3f(seed * 91.0, w.y, v.w));
    let dir = normalize(Sx * v.w + g.T * 0.75 + B * 0.45 + (h - 0.5) * 0.3);
    let len = g.sl * ${K - 1}.0 * 0.15 * sin(PI * (0.15 + 0.8 * u)) * (0.85 + 0.3 * h.x);
    let c = g.c + dir * (len * v.z);
    let toC = frame.camPos.xyz - c; let dist = max(length(toC), 0.05); let V = toC / dist;
    let Bq = normalize(cross(dir, V) + vec3f(1e-5, 0.0, 0.0));
    let r0 = g.sl * ${K - 1}.0 / w.z * 0.32;
    let r = max(r0, min(U.b.w * 0.8 * dist / pxk, r0 * 2.0)) * mix(1.0, 0.5, v.z);
    o.w = c + Bq * (r * v.y);
    //
    var Fn = normalize(cross(g.T, Sx) + vec3f(0.0, 1e-4, 0.0));
    if (dot(Fn, V) < 0.0) { Fn = -Fn; }
    var Fq = normalize(cross(Bq, dir)); if (dot(Fq, V) < 0.0) { Fq = -Fq; }
    o.n = normalize(Fn * 0.7 + Fq * 0.4 + Sx * (v.w * 0.55) + g.T * 0.15);
    o.b = Bq; across = v.y * 0.45;
    o.tc = vec4f(v.z, 0.0, 0.0, 1.0);
    let armU = u;
    u = clamp(u * 0.75 + v.z * 0.4, 0.0, 1.0);
    o.ng.w = armU;
  } else {
    //
    let h = hash33(vec3f(seed * 113.0, w.y * 1.37, f32(si % 977u) * 0.71));
    let h2 = hash33(vec3f(w.y * 3.1, seed * 57.0, 9.1));
    seed = h.x;
    let cnt = w.z;
    let at = mix(m5.y, 1.0, pow((w.y + h.y) / cnt, 0.7)) * ${K - 1}.0;
    let g = gNode(ii, min(at, ${K - 1}.0)); A = g.A;
    let B = normalize(cross(g.T, g.S) + vec3f(1e-5, 0.0, 0.0)); let Sx = cross(B, g.T);
    let an = w.y * 2.39996 + h.z * 1.5;
    let radial = Sx * cos(an) + B * sin(an);
    let len = g.r * (0.45 + 0.8 * h2.x);
    let dir = normalize(radial * m5.z + g.T * (m6.z + 0.9 * at / ${K - 1}.0) + (h2 - 0.5) * select(0.5, 1.1, m6.z < 2.0));
    let base = g.c + radial * (g.r * m6.y * sqrt(h.z));
    let tipP = base + dir * len;
    let toC = frame.camPos.xyz - tipP; let dist = max(length(toC), 0.05); let V = toC / dist;
    let hr0 = g.r * m6.x * (0.75 + 0.5 * h2.y) * sqrt(12.0 / cnt);
    let hr = max(hr0, min(U.b.w * 1.3 * dist / pxk, hr0 * 3.0));
    ng = normalize(s.n.xyz + dir * 0.6);
    if (mode > 3.5) {
      let tt = (U.a.x / U.a.y) * TAU * 17.0 + h.x * 30.0;
      let sway = (Sx * sin(tt) + B * cos(tt * 0.76)) * (len * 0.25) + (h2 - 0.5) * len * 0.3;
      let c = mix(base, tipP, v.x) + sway * v.x * v.x;
      var Bq = cross(dir, V); Bq = normalize(Bq + vec3f(1e-5, 0.0, 0.0));
      let F = normalize(cross(Bq, dir));
      let r = max(hr * mix(0.7, 1.0, v.x), min(U.b.w * dist / pxk, hr * 2.5));
      o.w = c + Bq * (r * v.y); o.n = normalize(F + dir * 0.6); o.b = Bq * 0.7; across = v.y; u = v.x;
      A.y *= mix(0.55, 1.0, v.x); A.z *= mix(0.5, 1.0, v.x);
    } else if (mode < 2.5) {
      let c = mix(base, tipP, v.x);
      var Bq = cross(dir, V); Bq = normalize(Bq + vec3f(1e-5, 0.0, 0.0));
      let F = normalize(cross(Bq, dir));
      let r = max(hr * m6.w, min(U.b.w * 0.7 * dist / pxk, hr * 0.6)) * mix(1.2, 0.7, v.x);
      o.w = c + Bq * (r * v.y); o.n = normalize(F + dir * 0.5); o.b = Bq * 0.6; across = v.y; u = 0.3 + 0.5 * v.x;
      A.y *= mix(0.6, 1.0, v.x); A.z *= mix(0.6, 1.0, v.x);
    } else {
      let R = normalize(cross(V, vec3f(0.0, 1.0, 0.01))); let Up = cross(R, V);
      let off = R * v.y + Up * v.z;
      o.w = tipP + off * hr + V * (hr * 0.3 * (1.0 - length(v.yz)));
      o.n = normalize(V * 0.8 + off * 1.3); u = 0.75 + 0.25 * h2.z;
      let outw = clamp(dot(dir, s.n.xyz) * 0.5 + 0.5, 0.0, 1.0);
      A.y *= mix(0.6, 1.05, outw); A.z *= mix(0.45, 1.05, clamp(dot(dir, frame.sunDir.xyz) * 0.6 + 0.5, 0.0, 1.0));
    }
    o.tc = vec4f(h * 30.0, 0.0);
    if (mode < 2.5 || mode > 3.5) { o.tc.w = 1.0; }
  }
  let al = gAlbedo(mi, u, s.n.w, seed);
  o.alb = al.rgb;
  o.li = vec4f(A.y, A.z, al.a, across);
  o.ng = vec4f(ng, select(u, o.ng.w, mode > 4.5));
  o.clip = frame.viewProj * vec4f(o.w, 1.0);
  return o;
}
`;

export const BODY = (hasFill) =>
  COMMON +
  FILL(hasFill) +
  `
@group(2) @binding(0) var<uniform> U: GU;
@group(2) @binding(1) var<storage, read> BV: array<vec4f>;
@group(2) @binding(2) var<storage, read> MT: array<vec4f>;
${MOTION}
${LIGHT}
${SHADE}
@vertex fn vs(@builtin(vertex_index) vi: u32) -> GO {
  let b = vi * 4u;
  let p = BV[b]; let n = BV[b + 1u]; let a = BV[b + 2u]; let d = BV[b + 3u];
  var w = p.xyz;
  if (d.z > 0.0) {
    w += gBody(u32(d.x), U.a.x, d.y) * (d.z * U.b.y);
    let kd = U.mat[u32(p.w) * ${MW}u + 5u].w;
    if (U.g.z > 0.5 && kd > 0.9) { w += gBodyLoad(p.xyz) * d.y; }
    if (U.h.x > 0.5 && kd > 0.9) { w += gSquash(p.xyz) * d.y; }
  }
  let N = normalize(n.xyz);
  let L = frame.sunDir.xyz;
  let sun = sunIrradiance(w);
  let mi = u32(p.w) * ${MW}u;
  var o: GO; o.mi = mi;
  o.w = w; o.n = N; o.b = vec3f(0.0); o.clip = frame.viewProj * vec4f(w, 1.0);
  let al = gAlbedo(mi, n.w, a.z, a.w);
  o.alb = al.rgb;
  o.sun = sun * (mix(U.g.y, 1.0, gExt(w + N * 0.1, L)) * gCaus(w) * U.e.x);
  o.amb = ambientIrradiance(w, N) * U.d.w;
  o.fill = gFill(w, N, N, sun * 0.12, sun) * U.d.z;
  o.li = vec4f(a.x, a.y, al.a, 0.0);
  o.ng = vec4f(N, n.w);
  o.tc = vec4f(p.xyz * 130.0, 0.0);
  return o;
}
`;

export const SHADOW = `
@group(1) @binding(0) var<storage, read> BV: array<vec4f>;
@vertex fn vsShadow(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(BV[vi * 4u].xyz, 1.0); }
`;
