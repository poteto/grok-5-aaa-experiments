export const LARCH_RAMP = [
  [0.175, 0.162, 0.042],
  [0.23, 0.19, 0.042],
  [0.272, 0.205, 0.042],
  [0.248, 0.16, 0.042],
  [0.212, 0.12, 0.044],
];
export const LARCH_T = [
  [0.125, 0.116, 0.02],
  [0.178, 0.148, 0.02],
  [0.225, 0.168, 0.02],
  [0.178, 0.108, 0.018],
  [0.128, 0.064, 0.018],
];
const ramp = (R, h) => {
  const x = Math.min(1, Math.max(0, h)) * 4,
    i = Math.min(3, Math.floor(x)),
    f = x - i;
  return R[i].map((a, k) => a + (R[i + 1][k] - a) * f);
};
export const larchColor = (h) => ramp(LARCH_RAMP, h);
export const larchTrans = (h) => ramp(LARCH_T, h);
const v3 = (c) => `vec3f(${c.map((x) => x.toFixed(4)).join(',')})`;
const rampW = (n, R) => `fn ${n}(hue: f32) -> vec3f { let x = saturate(hue) * 4.0;
  var c = mix(${v3(R[0])}, ${v3(R[1])}, saturate(x)); c = mix(c, ${v3(R[2])}, saturate(x - 1.0)); c = mix(c, ${v3(R[3])}, saturate(x - 2.0)); return mix(c, ${v3(R[4])}, saturate(x - 3.0)); }`;
const COLS = `
${rampW('matLarch', LARCH_RAMP)}
${rampW('matLarchT', LARCH_T)}
struct MatFol { c: vec3f, t: vec3f, wax: f32 };
// vary: larch hue 0..1; others -1..1 (negative greener or bluer, positive warmer or drier). seed 0..1 per plant.
fn matFoliageCol(id: u32, hue: f32, seed: f32) -> MatFol {
  let sd = fract(seed * 7.31 + 0.13) - 0.5; let sd2 = fract(seed * 13.17) - 0.5;
  var o: MatFol; let v = clamp(hue, -1.0, 1.0);
  switch (id) {
    case MAT_larch: { o = MatFol(matLarch(hue), matLarchT(hue), 0.12); }
    case MAT_spruce: { o = MatFol(MATC_spruce, F_spruce, 1.0); }
    case MAT_fir: { o = MatFol(MATC_fir, F_fir, 0.9); }
    case MAT_pine: { o = MatFol(MATC_pine, F_pine, 0.7); }
    case MAT_grass: { o = MatFol(MATC_grass, F_grass, 0.3); }
    case MAT_scrub: { o = MatFol(MATC_scrub, F_scrub, 0.6); }
    case MAT_fern: { o = MatFol(MATC_fern, F_fern, 0.25); }
    default: { let d = matDef(i32(id)); o = MatFol(d.c, d.t, 0.0); }
  }
  var k = vec3f(1.0 + sd * 0.16);
  if (id != MAT_larch) {
    let warm = v * 0.6 + sd2 * 0.5;
    if (id == MAT_scrub) { // -1 dark evergreen .. +1 muted crimson
      k *= select(mix(vec3f(1.0), vec3f(0.42, 0.92, 0.95), -v), mix(vec3f(1.0), vec3f(1.15, 0.72, 0.95), v), v >= 0.0);
    } else if (id <= MAT_pine) { k *= vec3f(1.0) + vec3f(0.14, 0.04, -0.12) * warm; }
    else if (o.t.g > 0.0) { k *= vec3f(1.0) + vec3f(0.18, -0.06, -0.12) * warm; if (v < 0.0) { k *= mix(vec3f(1.0), vec3f(0.75, 1.0, 0.95), -v); } }
  }
  o.c *= k; o.t *= k; return o;
}
`;
const TR = {
  spruce: [0.03, 0.04, 0.012],
  fir: [0.033, 0.044, 0.013],
  pine: [0.028, 0.037, 0.012],
  grass: [0.15, 0.095, 0.035],
  scrub: [0.13, 0.05, 0.018],
  fern: [0.1, 0.08, 0.025],
};
const colors =
  Object.entries(TR)
    .map(([k, c]) => `const matFT_${k} = ${v3(c)};`)
    .join('\n') + COLS.replace(/F_(\w+)/g, 'matFT_$1');
const LIGHT = `
// Ross phase kernel for randomly tilted leaves; c = dot(v, l)
fn matFK2(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
// Cheap aggregate foliage light, energy bounded. albedo and trans at shoot scale. n: crown normal.
// sun: visibility from outside the crown. amb: irradiance/pi. ao: crown openness (1 outer shell .. 0 deep interior).
// wax: 0 matte open crown .. 1 waxy dense conifer. Same units as shadeSurf.
fn matFoliageLight(albedo: vec3f, trans: vec3f, n: vec3f, p: vec3f, sun: f32, amb: vec3f, ao: f32, wax: f32) -> vec3f {
  let c = matFLight0(albedo, trans, n, p, sun, amb, ao, wax);
  if (!x_leaf_on() || wax >= 0.2) { return c; }
  let a = matFLight0(albedo, trans, n, p, 0.0, amb, ao, wax);
  let o = x_leaf_crown(max(c - a, vec3f(0.0)), a, albedo, p, n.xz * ao, normalize(frame.camPos.xyz - p), 0.5, ao * 2.0 - 1.0, 0.0, 0.5, sun, 1.0, 1.0);
  return o.d + o.a;
}
fn matFLight0(albedo: vec3f, trans: vec3f, n: vec3f, p: vec3f, sun: f32, amb: vec3f, ao: f32, wax: f32) -> vec3f {
  let v = normalize(frame.camPos.xyz - p); let l = frame.sunDir.xyz;
  let c = dot(v, l); let nl = dot(n, l); let o = saturate(ao); let occ = 1.0 - o;
  let R = albedo; let T = min(trans, max(1.0 - R, vec3f(0.0)));
  // recollision fill
  let w = min(R + T, vec3f(0.95)); let pc = mix(0.45, 0.6, wax);
  var col = (R + T * 0.8) * amb * o;
  if (sun > 0.0) {
    let xi = sqrt(max(2.0 - 2.0 * c, 0.0)); let hot = 1.0 + 0.4 / (1.0 + xi * 8.0);
    let wrapL = saturate((nl + 0.5) / 1.5);
    // optical depth from crown openness and how far round the crown the point lies
    let tau = occ * (2.2 + 1.5 * wax) + (1.0 - wrapL) * (1.3 + 1.2 * wax);
    let vis = exp(-tau);
    let single = R * mix(matFK2(c) * hot, wrapL * 0.6, 0.3) + T * matFK2(-c);
    let multi = ((1.0 - pc) * pc * 0.25) * w * w / (1.0 - pc * w) * mix(0.5, 1.5, exp(-0.4 * tau));
    let h = normalize(v + l); let nh = saturate(dot(n, h)); let sp = nh * nh; let sp4 = sp * sp; let spec = sp4 * sp4;
    col += frame.sunE.rgb * sun * (single * vis + multi * mix(0.6, 1.0, wrapL) + vec3f(spec * 0.03 * wax * vis));
  }
  let fr = 1.0 - saturate(dot(n, v));
  return col + amb * (wax * o * (0.008 + 0.02 * fr * fr * fr));
}
fn matFoliageShade(s: Surf, p: vec3f, sun: f32, amb: vec3f) -> vec3f {
  if (s.trans.g <= 0.0 || frame.tm.w > 0.5) { return shadeSurf(s, p, sun, amb); }
  return matFoliageLight(s.albedo, s.trans, s.n, p, sun * s.shade, amb * mix(1.0, s.sky, 0.7), s.ao, saturate((s.f0.g - 0.012) / 0.03));
}
`;
const tiles = {
  spray: {
    size: 0.5,
    depth: 0.04,
    slope: 2.5,
    gen: `fn matGen(uv: vec2f) -> MatTexel {
    let f = 10.0; let per = vec2f(f); let p = uv * f; let i = floor(p); let t = p - i;
    var best = -1.0; var id = 0.0; var tip = 0.0; var cl = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2f(f32(x), f32(y)); let c = mgW(i + o, per, 4.0); let a = matH2v(c); let b = matH2v(c + 300.0);
      let hgt = b.x; if (hgt < best) { continue; }
      let d = t - (o + 0.2 + 0.6 * a.xy); let an = a.z * 6.283; let ax = vec2f(cos(an), sin(an));
      let u = dot(d, ax); let v = abs(dot(d, vec2f(-ax.y, ax.x)));
      let s = (u + v * 1.1) * 14.0 + b.y; let si = floor(s); let r = matH2(vec2f(si, c.x + c.y * 37.0));
      let len = (0.75 - 0.35 * abs(u)) * (0.6 + 0.5 * r);
      if (abs(u + v * 0.6) < 1.0 && v < len && abs(fract(s) - 0.5) < 0.36 * (1.0 - v / len * 0.6)) { best = hgt; id = r; tip = v / len; cl = b.z; }
    } }
    let n = mgF(uv, vec2f(4, 4), 4, 0.5, 9.0);
    if (best < 0.0) { return MatTexel(vec3f(0.45), 0.1 + n * 0.05, 0.4); }
    let k = (0.6 + 0.75 * best) * (0.85 + 0.3 * id) * (0.9 + 0.3 * tip);
    return MatTexel(vec3f(k) * mix(vec3f(0.95, 1.0, 1.05), vec3f(1.05, 1.0, 0.95), cl), 0.3 + 0.7 * best, tip * 0.6 + id * 0.4);
  }`,
  },
};
const SPRAY_FIX = [1.13, 1.12, 1.12];
const body = ({ tex }) =>
  colors +
  LIGHT +
  `
fn matFN(p: vec3f, per: f32) -> vec4f { return (noise3(p / per) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn matFK(px: f32, s: f32) -> f32 { return saturate(s / (px * 3.0) - 0.6); }

fn matFBark(id: u32, m: MatIn) -> Surf {
  var s = matBase(id, m); let base = s.albedo;
  // along and around the stem
  var u = m.q.y; var r = m.q.xz; var A = vec3f(0, 1, 0); var U = vec3f(1, 0, 0); var V = vec3f(0, 0, 1);
  if (m.framed > 0.5) { u = m.q.x; r = m.q.yz; A = vec3f(1, 0, 0); U = vec3f(0, 1, 0); V = vec3f(0, 0, 1); }
  let off = m.seed * 50.0; let mature = smoothstep(0.2, 0.7, m.age);
  let big = matFN(vec3f(r * 3.0, u) + off, 4.0) * matFK(m.px, 0.3);
  var c = base * (1.0 + big.x * 0.18 + big.y * 0.1); var g = vec3f(0.0); var ao = 1.0; var hgt = 0.5;
  if (id != MAT_twig) {
    let larch = id == MAT_larchBark;
    // around coordinate without a seam problem on the dominant side
    let nq = abs(vec2f(dot(m.qn, U), dot(m.qn, V))); let side = nq.x > nq.y; let acr = select(r.x, r.y, side); let T = select(U, V, side);
    let sc = select(vec2f(0.06, 0.07), vec2f(0.07, 0.32), larch);
    let k = saturate(sc.x / m.px / 2.0 - 0.5);
    if (k > 0.0) {
      let w = matFN(vec3f(acr, u * 0.4, off), 1.6);
      var P = vec2f(acr, u) / sc + w.xy * vec2f(0.5, 0.4) + off;
      let cell = matCell(P, 0.9); let e = (cell.y - cell.x);
      let fw = m.px / sc.x; let fis = (1.0 - smoothstep(0.02, select(0.18, 0.28, larch) * (0.4 + 0.6 * mature) + fw, e)) * k;
      let plate = (cell.z - 0.5) * k;
      let rim = (1.0 - smoothstep(0.1, 0.6, e)) * k;
      c *= (1.0 + plate * 0.35 + 0.12 * k) * (1.0 - fis * select(0.4, 0.55, larch));
      if (larch) { c *= mix(vec3f(1.0), vec3f(1.35, 0.85, 0.7), saturate(rim - fis * 0.5) * 0.8 * mature); c *= mix(vec3f(1.0), vec3f(0.95, 1.02, 1.1), saturate(cell.w) * k); }
      ao = 1.0 - fis * 0.5 - rim * 0.15; hgt = 0.7 - rim * 0.4 - fis * 0.3;
      g = (T * (cell.z - 0.5) + A * (cell.w - 0.5)) * 0.6 * k + (T * w.z + A * w.w * 0.5) * 0.4 * k * rim;
    }
    // young bark smoother, greyer and darker
    c = mix(matSat(base, 0.6) * (0.95 + big.x * 0.15), c, 0.4 + 0.6 * mature);
    let lic = smoothstep(0.55, 0.8, big.z + big.w * 0.6 + matFN(vec3f(r, u) + off, 0.5).x * 0.6 * matFK(m.px, 0.1) + (hgt - 0.5)) * mature * (1.0 - m.soot);
    c = mix(c, select(vec3f(0.2, 0.21, 0.17), vec3f(0.24, 0.23, 0.09), larch && big.w > 0.0), lic * 0.6);
  }
  c *= 1.0 - 0.25 * clamp(m.vary, -1.0, 1.0);
  s.albedo = max(c, vec3f(0.0)); s.n = matBump(m, g * 0.8); s.ao = m.ao * ao * (1.0 - m.ext.x * 0.7); s.tang = matW(m, A);
  s = matWet(s, m.wet, 0.8); s = matSoot(s, m.soot * 0.9);
  s.albedo = mix(s.albedo, MATP_frost, saturate(m.ext.w) * saturate(m.n.y) * hgt * 0.8);
  return s;
}

fn matFolS(id: u32, m: MatIn) -> Surf {
  if (id >= MAT_larchBark && id <= MAT_twig) { return matFBark(id, m); }
  let occ = saturate(max(1.0 - m.ao, m.ext.x));
  var hue = m.vary;
  let q = m.q + m.seed * vec3f(37.0, 11.0, 23.0);
  let tree = id <= MAT_pine;
  let bs = select(0.4, 1.5, tree);               // branch scale
  var br = matFN(q, bs * 4.0); br = br * vec4f(matFK(m.px, bs), matFK(m.px, bs * 0.5), matFK(m.px, bs * 0.25), matFK(m.px, bs * 0.5));
  if (id == MAT_larch) { if (m.vary == 0.0 && m.seed == 0.5) { hue = 0.5; } hue += br.x * 0.07 + m.ext.y * 0.12 - occ * 0.06 + m.ext.z * 0.04; }
  else { hue += br.x * 0.2 + m.ext.y * 0.4; }
  let F = matFoliageCol(id, hue, m.seed);
  var c = F.c; var t = F.t;
  if (dot(m.col, m.col) > 0.0) { let d = matDef(i32(id)); c = m.col; t = m.col * d.t / max(d.c, vec3f(0.01)); }
  c *= m.tint; t *= m.tint;
  var s = surf(c, 0.7, 0.0, m.n); s.sky = m.sky;
  // clump value and shoot detail
  var val = 1.0 + br.y * 0.16 + br.w * 0.18; var g = (br.yzw) * 0.25;
  var cav = saturate(0.5 + br.w * 0.5);
  ${
    tex
      ? `let tk = saturate((0.08 - m.px) / 0.04);
  if (tk > 0.0 && tree) { let Fc = matFFace(m, q, br.z); let S = matS(MAT_T_foliage_spray, Fc.uv / 1.5, m);
    val *= mix(1.0, matL(S.col * ${v3(SPRAY_FIX)}) * 0.6 + 0.4, tk); g += (Fc.u * S.g.x + Fc.v * S.g.y) * 0.25 * tk; }`
      : `let tk = matFK(m.px, 0.12);
  if (tk > 0.0) { let sh = matFN(q.zxy * vec3f(1.0, 1.0, 0.7) + 5.0, 0.9) * tk; val *= 1.0 + sh.x * 0.14 + sh.w * 0.14; g += sh.xyz * 0.3; cav = saturate(cav + sh.w * 0.3); }`
  }
  let tip = saturate(m.ext.z);
  if (tree && id != MAT_larch) { val *= 1.0 + tip * 0.3; }
  if (id == MAT_grass || id == MAT_fern || id == MAT_scrub) { val *= 1.0 + tip * 0.15; }
  s.albedo = max(c * val, vec3f(0.0));
  // deeper interior passes less light
  s.trans = t * (0.85 + 0.3 * cav);
  let ao = clamp((1.0 - occ * 0.85) * (0.85 + 0.15 * cav) / 0.925, 0.05, 1.0);
  s.ao = ao; s.wrap = select(0.6, 0.5, tree);
  s.n = matBump(m, g); s.tang = m.ax;
  s.f0 = vec3f(0.012 + 0.03 * F.wax); s.rough = matRough(mix(0.85, 0.73, F.wax), 0.2 * saturate(m.px * 5.0));
  if (id == MAT_grass) { s.fuzz = 0.3; }
  if (m.wet > 0.0) { let w = saturate(m.wet); s.albedo *= 1.0 - 0.2 * w; s.rough = mix(s.rough, 0.4, w * 0.7); s.f0 = min(s.f0 + 0.012 * w, vec3f(0.045)); s.coat = 0.4 * w; s.coatR = 0.25; }
  if (m.soot > 0.0) { s = matSoot(s, m.soot * 0.7); }
  if (m.ext.w > 0.0) { let f = saturate(m.ext.w * (0.6 + br.z * 0.6 + tip * 0.5) * saturate(m.n.y + 0.6)); s.albedo = mix(s.albedo, MATP_frost, f * 0.5); s.trans *= 1.0 - 0.5 * f; s.fuzz = max(s.fuzz, 0.3 * f); }
  return s;
}
`;
const pre = `fn matFFace(m: MatIn, q: vec3f, j: f32) -> MatFace { let a = abs(m.qn) + vec3f(j, -j, 0.0) * 0.3;
  if (a.y >= a.x && a.y >= a.z) { return MatFace(q.xz, vec3f(1, 0, 0), vec3f(0, 0, 1), 0.0); }
  if (a.x > a.z) { return MatFace(q.zy, vec3f(0, 0, 1), vec3f(0, 1, 0), 1.0); } return MatFace(q.xy, vec3f(1, 0, 0), vec3f(0, 1, 0), 0.0); }\n`;
const means = { larch: { c: LARCH_RAMP[2], t: LARCH_T[2] } };
for (const [k, t] of Object.entries(TR)) means[k] = { t };
means.spruce.c = [0.058, 0.08, 0.04];
means.fir.c = [0.06, 0.086, 0.044];
means.pine.c = [0.066, 0.082, 0.04];
means.scrub = { c: [0.17, 0.09, 0.05], t: TR.scrub };
means.grass.c = [0.25, 0.19, 0.1];
export default {
  name: 'foliage',
  needs: [],
  means,
  tiles,
  entries: { '*': 'matFolS' },
  flatStubs:
    colors +
    `fn matFoliageLight(albedo: vec3f, trans: vec3f, n: vec3f, p: vec3f, sun: f32, amb: vec3f, ao: f32, wax: f32) -> vec3f { return albedo * (frame.sunE.rgb * saturate(dot(n, frame.sunDir.xyz)) * sun + amb * ao); }
fn matFoliageShade(s: Surf, p: vec3f, sun: f32, amb: vec3f) -> vec3f { return s.albedo * (frame.sunE.rgb * saturate(dot(s.n, frame.sunDir.xyz)) * sun + amb * s.ao); }\n`,
  wgsl: (o) => pre + body(o),
};
