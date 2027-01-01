//
import { SX, SY, BD, AW, AH, T0, ASP, NL, TAB, PROBE, FADE0, FADE1, FAC0, LB, BL0, BL1 } from './layout.js';
const f = (v) => (Number.isInteger(v) ? v + '.' : String(v));

export const STUB = /* wgsl */ `
fn t2wPre(mi: f32, face: u32, p: vec2f, ray: vec3f, n: vec3f) {}
fn t2wOld(x: f32) -> f32 { return x; }
fn t2wOld2(x: vec2f) -> vec2f { return x; }
fn t2wRust(x: f32) -> f32 { return x; }
fn t2wDet(d: f32, cut: f32) -> f32 { return d; }
fn t2wField(x: f32) -> f32 { return x; }
fn t2wCrisp(x: f32) -> f32 { return x; }
fn t2wCover(fe: f32) {}
fn t2wApply(I: WoodIn, o: WoodOut, W: vec4f, det: f32) -> WoodOut { return o; }
fn t2wBolt(I: WoodIn, c: vec3f, iron: f32, nut: f32) -> vec3f { return c; }
fn t2wIron(v: wkV2F, P: wkPart, N: vec3f, s: wkSurface, r: f32, sd: f32, ft: f32) -> wkSurface { return s; }
`;

export const LIVE = /* wgsl */ `
struct T2wU { a: vec4f };  // strength, level offset, footprint scale, step back under pool pressure
@group(1) @binding(10) var<uniform> t2wU: T2wU;
@group(1) @binding(11) var t2wTab: texture_2d<u32>;
@group(1) @binding(12) var t2wPg: texture_2d_array<f32>;
struct T2wS { a: vec4f, w: f32, q: f32, f: f32, lv: f32, fe: f32 };  // lv: level before any step back, fe: iron over the wood
var<private> t2wG: T2wS;
fn t2wFind(k: u32) -> vec2u {
  var h = (k ^ (k >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; h = (h ^ (h >> 16u)) & ${TAB - 1}u;
  for (var i = 0; i < ${PROBE}; i++) {
    let e = textureLoad(t2wTab, vec2u(h & 127u, h >> 7u), 0);
    if (e.z == 0u) { return vec2u(0u); }
    if (e.x == k) { return e.yz; }
    h = (h + 1u) & ${TAB - 1}u;
  }
  return vec2u(0u);
}
fn t2wGet(mf: u32, l: u32, p: vec2f) -> T2wS {
  var r: T2wS;
  let q = p / (vec2f(${f(T0 * ASP)}, ${f(T0)}) * exp2(f32(l)));
  let sz = vec2f(${f(SX)}, ${f(SY)}); let c = floor(q / sz);
  if (c.x > 255. || c.y > 31.) { return r; }
  let e = t2wFind(((mf * 8u + l) * 256u + u32(c.x)) * 32u + u32(c.y));
  if (e.y == 0u) { return r; }
  let uv = (vec2f(f32((e.x & 65535u) + ${BD}u), f32((e.x >> 16u) + ${BD}u)) + q - c * sz) / vec2f(${f(AW)}, ${f(AH)});
  r.a = textureSampleLevel(t2wPg, wSmp, uv, 0, 0.);
  r.w = f32(e.y) / 255.;
  return r;
}
// Looks the pages up once and sets how far the old coarse detail gives way.
// Level from the pixel footprint on the face: metres per pixel, widened where the face turns away.
//                                                                                         
fn t2wPre(mi0: f32, face: u32, p0: vec2f, ray: vec3f, n: vec3f) {
  t2wG.w = 0.; t2wG.q = 0.; t2wG.fe = 0.;
  if (t2wU.a.x <= 0.) { return; }
  let dist = max(length(ray), 1e-3);
  let fac = clamp(abs(dot(ray, n)) / dist, ${f(FAC0)}, 1.);
  let lv = log2(dist / sqrt(fac) * t2wU.a.z) + t2wU.a.y;
  let far = 1. - smoothstep(${f(FADE0)}, ${f(FADE1)}, lv);
  if (far <= 0.) { return; }
  let mi = u32(mi0 + .5); let mf = mi * 4u + face;
  let di = ${TAB}u + (mi >> 2u);
  let mask = (textureLoad(t2wTab, vec2u(di & 127u, di >> 7u), 0)[mi & 3u] >> (face * 8u)) & 255u;
  if (mask == 0u) { return; }
  let p = max(p0, vec2f(0.));
  let lc = clamp(lv + ${f(LB)} + t2wU.a.w, 0., ${f(NL - 1)});
  let fr = smoothstep(${f(BL0)}, ${f(BL1)}, fract(lc));
  let l0 = min(u32(lc) + select(0u, 1u, fr >= 1.), ${NL - 1}u);
  let up = mask & (255u << l0);
  var l = select(firstLeadingBit(mask), firstTrailingBit(up), up != 0u);
  var A = t2wGet(mf, l, p);
  let up2 = mask & (254u << l);
  if (A.w <= 0. && up2 != 0u) { l = firstTrailingBit(up2); A = t2wGet(mf, l, p); }
  if (A.w <= 0.) { return; }
  let t = max(select(0., select(fr, 0., fr >= 1.), l == l0), 1. - A.w);
  if (t > .01 && (mask & (2u << l)) != 0u) {
    let B = t2wGet(mf, l + 1u, p);
    if (B.w > 0.) { A.a = mix(A.a, B.a, t); A.w = mix(A.w, B.w, t); }
  }
  A.w *= far * min(t2wU.a.x, 1.);
  t2wG = A; t2wG.lv = clamp(lv - t2wU.a.y + ${f(LB)}, 0., ${f(NL - 1)});
  t2wG.q = A.w * .9 * mix(1., .55, smoothstep(2.3, 3.8, lv - t2wU.a.y));
  t2wG.f = A.a.w * 2. - 1.;
}
// the old coarse checks, relief and shading give way up close
fn t2wOld(x: f32) -> f32 { if (t2wG.q <= 0.) { return x; } return x * (1. - .9 * t2wG.q); }
fn t2wOld2(x: vec2f) -> vec2f { if (t2wG.q <= 0.) { return x; } return x * (1. - .75 * t2wG.q); }
// stains are re-cut only where the fibres resolve
fn t2wNear() -> f32 { return t2wG.q * (1. - smoothstep(2.5, 3.8, t2wG.lv)); }
fn t2wRust(x: f32) -> f32 {
  let q = t2wNear(); if (q <= 0.) { return x; }
  // strong near the iron, breaking into separate streaks as it thins
  let v = smoothstep(.35, .6, x * .8 + t2wG.f * .3) * smoothstep(.08, .3, x);
  return mix(x, v * (.6 + .6 * saturate(x)), q);
}
fn t2wCrisp(x: f32) -> f32 {
  let q = t2wNear(); if (q <= 0.) { return x; }
  let e = smoothstep(.2, .5, x + t2wG.f * .25) * smoothstep(.03, .15, x) * clamp(x * 1.2 + .1, 0., 1.);
  return mix(x, mix(x, e, .6), q);
}
fn t2wField(x: f32) -> f32 { let q = t2wNear(); if (q <= 0.) { return x; } return mix(x, t2wG.f * .8, q); }
fn t2wDet(d: f32, cut: f32) -> f32 {
  if (t2wG.q <= 0.) { return d; }
  let keep = smoothstep(.3, .8, cut);
  let mid = .54 + .05 * min(t2wG.lv, 4.);
  return mix(d, mix(mid * pow(clamp(d, .2, 2.) / mid, .5), d, keep), t2wG.q);
}
// iron set over the wood hides it
fn t2wCover(fe: f32) { t2wG.fe = saturate(fe * 2.); t2wG.q *= 1. - t2wG.fe; }
fn t2wApply(I: WoodIn, o0: WoodOut, W: vec4f, det: f32) -> WoodOut {
  var o = o0;
  if (I.face >= 4u || t2wG.w <= 0.) { return o; }
  let A = t2wG; let k = A.w * (1. - A.fe); t2wG.w = 0.; t2wG.q = 0.;
  if (k <= 0.) { return o; }
  let tone = A.a.x * 2.;
  let sl = (A.a.yz * 2. - 1.) * 1.5 * 1.3;
  let cav = saturate((.4 - tone) * 3.2);
  let cover = 1. - .5 * W.z;
  // further off the light flattens albedo, so part of the structure rides on the light itself
  let farK = smoothstep(1.5, 3.5, A.lv);
  var c = o.c * max(mix(1., tone, k * mix(cover, 1., cav) * (1. + .5 * farK)), .04);
  // fresh wood in chips leans to this member's own core colour
  let lm = vec3f(.3, .6, .1);
  let hc = I.core / max(dot(I.core, lm), 1e-3); let hg = I.grey / max(dot(I.grey, lm), 1e-3);
  let hs = clamp(hc / max(mix(hc, hg, .6), vec3f(1e-3)), vec3f(.85), vec3f(1.2));
  c *= mix(vec3f(1.), hs, saturate((tone - 1.1) * 3.) * k);
  let gm = 4. * W.z * (1. - W.z);
  c = mix(c, c * vec3f(.86, 1.02, .78), saturate(-A.f) * gm * .6 * k * (1. - farK));
  let cv = cav * k;
  let sky = vec2f(I.ax.y, I.tdir.y);
  c *= 1. + clamp(dot(sl, sky), -.6, .6) * .35 * k;
  // hold the mean: fine levels lose more to checks, middle levels gain from the calmed base
  let lv_ = min(A.lv, 4.);
  c *= mix(1., .98 * (1. + .1 - .12 * smoothstep(.3, 1.8, lv_) + .14 * smoothstep(2.6, 3.6, lv_) - .15 * smoothstep(1.5, 3.5, A.lv)), k);
  o.sl += sl * k * cover;
  o.ao *= 1. - (.75 * cv + .15 * saturate(1. - tone) * k);
  o.sh *= 1. - min(.9, .95 * cv * .8);
  let dk = clamp(tone - 1., -.6, .8) * farK * k * (1. - cav);
  o.sh *= 1. + .5 * dk; o.ao *= 1. + .3 * dk;
  o.rough = mix(o.rough, clamp(o.rough - (tone - 1.) * .25 + cav * .08, .55, 1.), k);
  o.spec = mix(o.spec, max(o.spec * (1. + (tone - 1.) * .8), 0.) * (1. - cav), k);
  o.c = c;
  return o;
}
// rust scale on iron: overlapping flakes with lifted rims and pits
fn t2wH(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.xyx) * vec3f(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
fn t2wN(p: vec2f) -> f32 {
  let i = floor(p); let t = p - i; let w = t * t * (3. - 2. * t);
  return mix(mix(t2wH(i).x, t2wH(i + vec2f(1., 0.)).x, w.x), mix(t2wH(i + vec2f(0., 1.)).x, t2wH(i + vec2f(1., 1.)).x, w.x), w.y);
}
// x: flake id, y: distance to its rim, zw: offset from its centre
fn t2wCell(p: vec2f) -> vec4f {
  let i = floor(p); let t = p - i; var d1 = 9.; var d2 = 9.; var id = 0.; var o = vec2f(0.);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let h = t2wH(i + g); let r = g + .15 + .7 * h.xy - t; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h.z; o = r; } else if (d < d2) { d2 = d; }
  } }
  return vec4f(id, sqrt(d2) - sqrt(d1), o);
}
struct T2wFe { c: vec3f, sl: vec2f, rust: f32 };
fn t2wScale(p: vec2f, c0: vec3f, r: f32, ft: f32) -> T2wFe {
  let n1 = t2wN(p * 9.); let n2 = t2wN(p * 31. + 7.); let n3 = t2wN(p * 110. + 3.);
  let fine = 1. - smoothstep(.002, .006, ft);
  let w = p + (vec2f(n2, n3) - .5) * .012;
  let A = t2wCell(w / vec2f(.04, .035));
  let B = t2wCell(w / .012 + 5.);
  let bloom = n1 * .65 + n2 * .35 + r * .35 + (A.x - .5) * .2;
  let rust = smoothstep(.66, .74, bloom);
  let rimA = (1. - smoothstep(.0, .12 + ft * 20., A.y)) * rust;
  let pit = (1. - smoothstep(.1, .24, length(B.zw))) * step(.7, B.x) * fine;
  let lm = dot(c0, vec3f(.3, .6, .1));
  let rc = mix(vec3f(.04, .024, .017), vec3f(.075, .042, .028), saturate(A.x * .7 + B.x * .4 * fine));
  var c = c0 * (.85 + .3 * n2) * (1. + (B.x - .5) * .25 * fine);
  c = mix(c, rc * clamp(lm / .035, .6, 1.3), rust * .6);
  c *= 1. - .35 * rimA - .35 * pit;
  var o: T2wFe; o.c = c; o.rust = rust;
  o.sl = (A.zw * .35 * rust + B.zw * .2 * fine * (.3 + rust));
  return o;
}
fn t2wFeK(ft: f32) -> f32 { return min(t2wU.a.x, 1.) * (1. - smoothstep(.012, .024, ft * exp2(t2wU.a.y))); }
fn t2wBolt(I: WoodIn, c: vec3f, iron: f32, nut: f32) -> vec3f {
  if (iron <= .01) { return c; }
  let k = t2wFeK(I.foot) * iron; if (k <= 0.) { return c; }
  let F = t2wScale(vec2f(I.lp.x, I.across) * 1.6 + I.seed * 9., c, .5, I.foot * 1.6);
  return mix(c, F.c * (1. + F.sl.y * .5), k);
}
fn t2wIron(v: wkV2F, P: wkPart, N: vec3f, s0: wkSurface, r: f32, sd: f32, ft: f32) -> wkSurface {
  var s = s0; let k = t2wFeK(ft); if (k <= 0.) { return s; }
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let an = abs(vec3f(dot(N, ax), dot(N, ay), dot(N, az)));
  var T = ax; var B = ay; var p = v.ext.xy;
  if (an.x > an.y && an.x > an.z) { T = ay; B = az; p = v.ext.yz; } else if (an.y > an.z) { B = az; p = v.ext.xz; }
  let F = t2wScale(p + sd * 13., s.albedo, r, ft);
  s.albedo = mix(s.albedo, F.c, k);
  s.normal = normalize(s.normal + (T * F.sl.x + B * F.sl.y) * k);
  s.roughness = mix(s.roughness, .95, F.rust * k);
  s.spec = mix(s.spec, .1, F.rust * k);
  return s;
}
`;
