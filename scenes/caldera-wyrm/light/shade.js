import { KL_FIELDS, KL_WGSL } from './keylight.js';

export const FIELDS = [
  ...KL_FIELDS,
  'gain',
  'amb',
  'cs',
  'hz',
  'vd',
  'x0',
  'x1',
  'x2',
  'x3',
  'x4',
  'x5',
  'x6',
  'x7',
  'x8',
  'x9',
  'y0',
  'y1',
  'z0',
  'z1',
  'z2',
];
export const NU = (FIELDS.length + 8) * 4;
export const LIGHT_U = `
//
//
//
//
//
//
//
//
//
struct l_U { ${FIELDS.map((k) => k + ': vec4f').join(', ')}, c0: mat4x4f, c1: mat4x4f };
@in uniform l_u: l_U;
`;

export function shadeWgsl({ pre }) {
  return (
    LIGHT_U +
    pre +
    /* wgsl */ `
@in tex l_tSky; @in smp l_sSky; @in texD l_tCast0; @in texD l_tCast1; @in smpC l_sCmp;
fn l_sky4(dir: vec3f) -> vec4f {
  return textureSampleLevel(l_tSky, l_sSky, vec2f(atan2(dir.z, dir.x) / TAU + 0.5, 0.5 - 0.5 * sign(dir.y) * sqrt(abs(dir.y))), 0.0);
}
fn lightSky(dir: vec3f) -> vec3f { return l_sky4(dir).rgb; }
fn l_hg(mu: f32, g: f32) -> f32 {
  let q = max(1.0 + g * g - 2.0 * g * mu, 1e-3); return (1.0 - g * g) / (4.0 * PI) / (q * sqrt(q));
}
fn l_soft(c: vec3f, k: f32) -> vec3f { return c / (1.0 + luma(c) * k); }

fn l_trim(c: vec3f, th: f32) -> vec3f { let l = luma(c) / max(th, 1e-5); let w = l * l; return c * (w / (w + 1.0)); }
fn l_ltint() -> vec3f { return vec3f(1.0, 1.0 + 0.3 * l_u.x7.w, 0.8 + 0.6 * l_u.x7.w); }
fn l_air(c: vec3f) -> vec3f { return l_soft(l_trim(c * l_ltint() * l_u.x0.x, l_u.x1.w * 3.0), l_u.gain.z); }

fn l_low(p: vec3f, wob: f32) -> f32 {
  let band = smoothstep(l_u.x6.x, l_u.x6.y, p.y - POND.y + wob * 90.0);
  let stg = (1.0 - smoothstep(20.0, 90.0, distance(p.xz, l_STG.xz))) * smoothstep(l_STG.y - 30.0, l_STG.y - 8.0, p.y);
  return mix(mix(l_u.x4.y, max(l_u.x5.w, l_u.x4.y), stg), l_u.x7.y, band); }
fn l_cloud(sh: vec4f) -> f32 { return 1.0 - l_u.x4.w * sh.w; }

struct l_Gd { lv: vec3f, vis: f32, d: vec3f, st: vec3f, n0: vec3f };
fn l_gat(uv: vec2f, L: i32) -> l_Gd {
  let a = textureSampleLevel(l_tG, sLin, uv, L, 0.0); let b = textureSampleLevel(l_tG, sLin, uv, L + 1, 0.0);
  let c = textureSampleLevel(l_tG, sLin, uv, L + 2, 0.0);
  return l_Gd(a.rgb, a.w, b.xyz, c.rgb, vec3f(b.w, sqrt(max(1.0 - b.w * b.w - c.w * c.w, 0.0)), c.w));
}
fn l_gmix(a: l_Gd, b: l_Gd, w: f32) -> l_Gd {
  return l_Gd(mix(a.lv, b.lv, w), mix(a.vis, b.vis, w), mix(a.d, b.d, w), mix(a.st, b.st, w), mix(a.n0, b.n0, w));
}
fn l_ground(p: vec3f) -> l_Gd {
  let u1 = (p.xz - l_G1.xy) * l_G1.z + 0.5; let w1 = l_edge(u1, 0.85); if (w1 >= 1.0) { return l_gat(u1, 3); }
  let u0 = (p.xz - l_G0.xy) * l_G0.z + 0.5; let w0 = l_edge(u0, 0.85);
  var o = l_Gd(vec3f(0), 0.8, vec3f(0), SKYC * 0.12, vec3f(0, 1, 0));
  if (w0 > 0.0) { o = l_gmix(o, l_gat(u0, 0), w0); } if (w1 > 0.0) { o = l_gmix(o, l_gat(u1, 3), w1); }
  return o;
}

const l_PD = array<vec2f, 12>(vec2f(0.20, 0.0), vec2f(-0.26, 0.24), vec2f(0.04, -0.45), vec2f(0.33, 0.43), vec2f(-0.60, -0.11), vec2f(0.57, -0.36), vec2f(-0.19, 0.71), vec2f(-0.36, -0.70), vec2f(0.79, 0.29), vec2f(-0.82, 0.34), vec2f(0.40, -0.85), vec2f(0.28, 0.94));
fn l_depth(i: i32, uv: vec2f) -> f32 {
  let q = vec2i(clamp(uv, vec2f(0), vec2f(0.9999)) * 2048.0); if (i == 1) { return textureLoad(l_tCast1, q, 0); }
  return textureLoad(l_tCast0, q, 0);
}
fn l_cmp(i: i32, uv: vec2f, z: f32) -> f32 {
  if (i == 1) { return textureSampleCompareLevel(l_tCast1, l_sCmp, uv, z); }
  return textureSampleCompareLevel(l_tCast0, l_sCmp, uv, z);
}

fn l_cast(p: vec3f, i: i32, ns: i32) -> f32 {
  let on = select(l_u.cs.x, l_u.cs.w, i == 1); if (on <= 0.0) { return 1.0; }
  var M = l_u.c0; var rng = l_u.cs.y; var R = l_u.cs.z; if (i == 1) { M = l_u.c1; rng = l_u.x2.x; R = l_u.x2.y; }
  let c = (M * vec4f(p, 1.0)).xyz; let e = max(abs(c.x), abs(c.y));
  if (e > 1.0 || c.z > 1.0 || c.z < 0.0) { return 1.0; }
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5; let m = 0.5 / R;
  let rot = fract(h21(vec2i(floor(p.xz * 97.0 + p.y * 61.0))) + F.prm.x * 0.618034) * TAU * select(1.0, 0.0, i == 1);
  let cs = vec2f(cos(rot), sin(rot)); let tex = 1.0 / 2048.0;
  if (i == 1) {
    var w = 0.0; let rr = max(0.06 * m, 1.2 * tex);
    for (var k = 0; k < 4; k++) {
      let o = l_PD[k * 2 + 5]; w += l_cmp(1, uv + vec2f(o.x * cs.x - o.y * cs.y, o.x * cs.y + o.y * cs.x) * rr, c.z);
    }
    return mix(w * 0.25, 1.0, smoothstep(0.92, 1.0, e));
  }
  var gap = 0.0; var hit = 0.0; let sr = max(0.35 * m, 2.0 * tex);
  for (var k = 0; k < 12; k += 3) {
    let o = l_PD[k];
    let d = (l_depth(i, uv + vec2f(o.x * cs.x - o.y * cs.y, o.x * cs.y + o.y * cs.x) * sr * select(1.0, 0.3, k == 0)) - c.z) * rng;
    if (d > 0.0) { gap += d; hit += 1.0; }
  }
  if (hit <= 0.0) { return l_cmp(i, uv, c.z); }
  let rad = clamp(gap / hit * 0.018, 0.02, 0.6) * m; let r2 = max(rad, 1.3 * tex); var v = 0.0;
  for (var k = 0; k < 12; k++) {
    if (k >= ns) { break; } let o = l_PD[select(k, (k * 5) % 12, ns < 12)];
    v += l_cmp(i, uv + vec2f(o.x * cs.x - o.y * cs.y, o.x * cs.y + o.y * cs.x) * r2, c.z);
  }
  return mix(v / f32(ns), 1.0, smoothstep(0.92, 1.0, e));
}

fn l_sunAt(sh: vec4f, y: f32, soft: f32) -> f32 { return l_sunRaw(sh, y, soft); }
fn lightSunVisibility(p: vec3f) -> f32 {
  let sh = l_shadowAt(p.xz); let s = l_sunAt(sh, p.y + 1.0, 1.0); if (s <= 0.0) { return 0.0; }
  return s * l_cast(p, 0, 4) * l_cast(p, 1, 4) * l_extraSun(p) * mix(1.0, l_low(p, 0.0) * l_cloud(sh), 0.7);
}
fn l_vent(p: vec3f) -> vec3f {
  let d = p - (VENT + vec3f(0, 50, 0));
  return l_u.vd.rgb * (l_u.vd.w * lightVent(F.eye.w) * 9000.0 / (9000.0 + dot(d, d))) * exp(-max(d.y - 250.0, 0.0) / 250.0);
}
fn l_ggx(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let h = normalize(v + l + vec3f(0, 1e-5, 0)); let a = r * r; let a2 = a * a; let nh = sat(dot(n, h));
  let nl = sat(dot(n, l)); let nv = max(dot(n, v), 0.05);
  let d = nh * nh * (a2 - 1.0) + 1.0; let k = a * 0.5;
  return a2 / (PI * d * d) * 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) + 1e-4) * nl;
  }

fn l_sdome() -> vec3f { return normalize(vec3f(SUN.x, 0.8, SUN.z)); }
fn l_skyAmb(n: vec3f) -> vec3f { let s = 0.5 + 0.5 * dot(n, l_sdome()); return SKYC * (0.62 + 0.7 * s) * l_u.amb.x; }

fn l_lavaOn(V: l_V, n: vec3f) -> vec3f {
  let a = l_air(V.c); if (a.r < 1e-4) { return vec3f(0); } let l = max(length(V.m), 1e-4);
  let foc = 2.4 * pow(sat(dot(V.m, n) / l * 0.8 + 0.25), 1.5);
  return a * mix(l_lobe(V.m, n), foc, l_u.x0.w * sat(l * 2.0));
}

fn lightIncident(p: vec3f, n: vec3f) -> vec4f {
  let V = l_vol(p); let sky = (0.5 + 0.5 * n.y) * V.vis;
  return vec4f(l_skyAmb(n) * sky + V.st * (0.5 - 0.5 * n.y) + l_lavaOn(V, n), sky);
}
`
  );
}

export const surfaceWgsl = /* wgsl */ `
fn l_probe(p: vec3f, sh: vec4f) -> LightProbe {
  var L: LightProbe; let V = l_vol(p);
  L.sun = SUNC * mix(l_u.x1.z, l_u.x2.w, smoothstep(40.0, 200.0, p.y - sh.z)); L.sunVis = l_sunAt(sh, p.y, 8.0);
  L.sky = mix(SKYC, l_HOR * 0.5, 0.3) * mix(V.vis * V.vis * 1.15, 1.0, sat((p.y - sh.z) / 500.0)) * 1.15 * l_u.amb.x;
  let up = max(p.y - max(sh.z, POND.y), 0.0); let vg = l_vent(p);
  let b = l_trim(V.c * l_u.gain.w, 0.12) * (1.0 / (1.0 + up * up / 40000.0))
    * mix(1.0, l_u.x8.w, (1.0 - smoothstep(15.0, 60.0, p.y - sh.z)) * smoothstep(80.0, 200.0, distance(p.xz, VENT.xz))) + vg;
  L.bounce = l_soft(b, l_u.amb.z);
  L.bounceDir = normalize(V.m * luma(V.c) * l_u.gain.w + normalize(VENT - p + vec3f(0, 49, 0)) * luma(vg) + vec3f(0, -1e-4, 0));
  return L;
}
fn lightProbe(p: vec3f) -> LightProbe { return l_probe(p, l_shadowAt(p.xz)); }

fn lightMedia(L: LightProbe, rd: vec3f, md: Medium) -> vec3f {
  let mu = dot(rd, SUN); let thick = sat(md.extinction * 150.0);
  let ph1 = mix(l_hg(mu, md.g), l_hg(mu, -0.25), 0.3 * thick);
  let T = sat(md.sunT);
  let ms = md.albedo * thick;
  let direct = L.sun * PI * L.sunVis * (vec3f(ph1 * T) + ms * (1.0 - T) * (0.35 * sqrt(T) * l_hg(mu, md.g * 0.5)) + ms * (1.0 - T) * 0.3 * sqrt(sqrt(T)) / (4.0 * PI));
  let fwd = 0.8 + 0.6 * pow(sat(dot(rd, L.bounceDir) * 0.5 + 0.5), 2.0);
  let gl = L.bounce * md.bounceT * mix(0.12, 1.0, thick) * fwd;
  return (direct + L.sky * md.skyT + gl) * md.albedo + md.emission;
}

const L_GROUND_ONLY = false; const L_CONTACT = true;
fn l_touch(p: vec3f, n: vec3f) -> f32 {
  if (!L_CONTACT || l_u.x0.z <= 0.0) { return 0.0; } let ct = l_contact(p); if (ct.w < -50.0) { return 0.0; }
  return sat((1.0 - sat(ct.y)) * l_contactW(p) * smoothstep(-1.2, -0.5, ct.w) * (1.0 - smoothstep(1.0, 2.5, ct.w)) * smoothstep(-0.3, 0.5, n.y) * l_u.y0.x);
}

fn l_near(p: vec3f, n: vec3f) -> f32 {
  if (!L_CONTACT || l_u.x0.z <= 0.0) { return 1.0; } let ct = l_contact(p); if (ct.w < -50.0) { return 1.0; }
  let fl = smoothstep(0.6, 0.9, n.y); let w0 = l_contactW(p) * smoothstep(-1.2, -0.5, ct.w) * l_u.x0.z;
  let w = w0 * (1.0 - smoothstep(0.6, 2.0, ct.w)) * fl;
  let body = mix(1.0, sat(ct.z), sat(w0 * (1.0 - smoothstep(1.0, 3.0, ct.w)) * smoothstep(-0.2, 0.6, n.y)));
  return mix(1.0, 0.15 + 0.85 * sat(ct.x), sat(w)) * mix(1.0, body, sat(l_u.x9.z));
}

${KL_WGSL}
fn l_creature(s: SurfacePoint, m: Material, sh: vec4f) -> vec4f {
  let p = s.p; let n = m.n; let v = s.v; let nv = clamp(dot(n, v), 0.02, 1.0);
  let g0 = select(s.n, -s.n, dot(s.n, v) < -0.2);
  var sv = l_sunAt(sh, p.y, 6.0);
  if (sv > 0.0) { sv *= l_extraSun(p) * l_cast(p + g0 * 0.04, 1, 4); }
  var svs = sv; if (sv > 0.0) { svs = sv * l_cast(p + g0 * 0.06 + SUN * 0.05, 0, 6); }
  let V = l_vol(p); let occ = m.occ;
  let up = 0.5 + 0.5 * n.y;
  //
  let wing = max(m.trans.r, m.trans.g) > 0.0 && m.rim > 0.0 && m.rim < 0.3;
  let open = select(0.0, smoothstep(0.13, 0.24, m.rim), wing) * l_u.y0.w;
  let fs = select(l_u.y0.y, 0.4 * l_u.y0.y, wing);
  let agl = max(p.y - sh.z, 0.0); let air = smoothstep(10.0, 30.0, agl);
  //
  let gl = sat(l_sunRaw(sh, sh.z + 1.0, 6.0));
  let below = V.st + l_u.amb.x * (SKYC * 0.08) + mix(SUNC, vec3f(luma(SUNC)), 0.2) * 0.013 * mix(0.5, 1.0, gl) * l_u.y0.z;
  let side = 0.5 + 0.5 * dot(n, normalize(vec3f(SUN.x, 0.6, SUN.z)));
  //
  let ns = normalize(mix(g0, n, 0.5) + vec3f(0, 1e-4, 0)); let upd = 0.5 + 0.5 * ns.y;
  let skyTop = mix(0.38 + 0.8 * up, 0.22 + 1.4 * pow(upd, 1.9), fs);
  let skySide = mix(0.55 + 1.0 * side * side, 0.45 + 1.25 * side * side, fs);
  //
  var lowo = 1.0; if (l_u.x0.z > 0.0 && agl < 12.0) { let ct = l_contact(p); if (ct.w > -50.0) { lowo = mix(1.0, mix(0.5, 1.0, smoothstep(0.0, 1.3, ct.w)), l_contactW(p) * sat(l_u.y0.x)); } }
  let skyc = mix(SKYC, vec3f(luma(SKYC)), 0.15);
  //
  let flank = (1.0 - smoothstep(-0.2, 0.9, ns.y)) * fs;
  let fillc = skyc * mix(vec3f(1), vec3f(1.16, 0.93, 1.07), flank);
  let amb = (fillc * l_u.amb.x * skySide * skyTop * mix(0.5, 1.0, V.vis) * lowo + below * (1.0 - up) * 1.4) * l_u.x1.y * mix(0.38, 1.0, occ);
  let nl = dot(n, SUN); let wr = 0.12 + 0.25 * m.wrap;
  let CS = mix(SUNC, vec3f(luma(SUNC)), l_u.z2.z) * l_u.x1.x * l_u.x5.x * mix(1.0, l_cloud(sh), 0.3);
  let memb = select(0.0, 1.0, max(m.trans.r, m.trans.g) > 0.0);
  //
  let dif = sat((nl + wr) / (1.0 + wr));
  let difw = mix(dif, 1.4 * pow(dif, 1.4) / (1.0 + 0.7 * dif), open);
  let sun = CS * mix(vec3f(1), vec3f(1.08, 0.97, 0.92), open) * svs * difw * smoothstep(-0.35, 0.1, dot(g0, SUN)) * m.sunOcc;
  //
  let near = smoothstep(l_u.x3.w, l_u.x3.w * 1.6, luma(V.c));
  let kin = mix(1.0, 1.0 + l_u.x3.x, near);
  let lm = max(length(V.m), 1e-4); let nsm = normalize(n + g0 * 0.6 + vec3f(0, 1e-4, 0));
  let lobe = mix(l_lobe(V.m, n), 2.5 * pow(sat(dot(V.m, nsm) / lm * 0.95 + 0.1), 1.9), mix(l_u.x0.w * sat(lm * 2.0), 0.8, near));
  let ca = l_soft(l_trim(V.c * vec3f(1.0, 1.3, 1.2) * 8.0 * kin, 0.08), 1.1 * mix(1.0, 1.6, near));
  //
  let bd = normalize(V.m / lm - vec3f(0, 0.5, 0));
  let far = l_soft(V.c * vec3f(1.0, 1.2, 1.1) * 40.0 * l_u.y0.z, 4.0) * pow(sat(dot(nsm, bd)), 1.5) * (1.0 - near) * mix(0.5, 1.0, air);
  let lv = (ca * lobe + far) * m.indirect * mix(1.0, occ, mix(0.8, 0.9, near));
  //
  let bv = VENT + vec3f(0, 60, 0) - p; let bd2 = dot(bv, bv); let bl = bv / sqrt(bd2);
  let burst = vec3f(1.0, 0.38, 0.14) * (A_cburst() * l_u.y1.y * l_u.y1.y * 0.5 * 60000.0 / (60000.0 + bd2)) * exp(-sqrt(bd2) / 500.0) * pow(sat(dot(nsm, bl) * 0.9 + 0.1), 1.5) * mix(0.5, 1.0, occ);
  let hide = mix(vec3f(luma(m.albedo)), m.albedo, A_csat());
  var c = hide * (amb + sun * mix(1.0, lowo, 0.4) + lv + burst);
  let r = clamp(m.rough, 0.28, 1.0); let f0 = m.spec * mix(1.0, 0.7, open);
  let fr = f0 + (max(1.0 - r, f0) - f0) * pow(1.0 - nv, 5.0);
  let R = reflect(-v, n);
  c += mix(below, l_skyAmb(R) * 1.3, smoothstep(-0.3, 0.5, R.y)) * fr * 0.7 * occ * (1.0 - 0.5 * r);
  if (svs > 0.0) { c += CS * PI * min(l_ggx(n, v, SUN, r), 8.0) * (f0 + (1.0 - f0) * pow(1.0 - sat(dot(v, normalize(v + SUN))), 5.0)) * svs * 0.8 * mix(1.0, 0.7, open); }
  //
  let ge = normalize(mix(g0, n, 0.5) + vec3f(0, 1e-4, 0)); let edge = pow(1.0 - sat(dot(ge, v)), 3.0) * l_u.x5.y * occ * (1.0 - 0.7 * memb);
  c += edge * (CS * svs * sat(dot(ge, SUN) + 0.25) * 0.1 * mix(vec3f(1), m.albedo * 6.0, 0.5) + SKYC * l_u.amb.x * (0.35 * sat(ge.y * 0.6 + 0.5))
    + ca * (0.5 * sat(dot(ge, V.m / lm) * 1.1 + 0.15)) + burst * 0.6);
  if (max(m.trans.r, m.trans.g) > 0.0) {
    var tb = sv; if (tb > 0.0) { tb *= l_cast(p + SUN * 0.6, 0, 4); }
    let back = sat(dot(-v, SUN)); 
    let ts = mix(CS, SUNC * l_u.x1.x * l_u.x5.x, 0.7) * min(tb, 1.0) * sat(-nl * 0.8 + 0.12) * (0.65 + 1.1 * back * back);
    let tl = l_soft(V.c * vec3f(1.0, 1.2, 1.0) * 3.5, 4.0) * (0.25 + l_lobe(V.m, -n)) * l_u.x6.w * (0.8 + 0.6 * sat(dot(-v, normalize(V.m + vec3f(0, -1e-3, 0))))) * mix(1.0, 0.6, near);
    c += m.trans * l_u.x0.y * l_soft(ts + l_skyAmb(-n) * (1.0 - up) * 0.8 * vec3f(1.0, 0.9, 0.8) + tl, 0.15) * mix(0.5, 1.0, occ);
  }
  //
  { let rim = pow(1.0 - sat(dot(g0, v)), 4.0) * l_u.z1.x * occ * (1.0 - 0.6 * memb);
    c += rim * (SKYC * 0.5 * sat(g0.y * 0.7 + 0.5) + CS * sv * 0.12 * sat(dot(g0, SUN) + 0.4) * (0.4 + 0.6 * sat(-dot(v, SUN) + 0.3))); }
  c = l_klight(c, s, m, hide, amb, g0, wing, open, svs, lowo);
  return vec4f(c * A_cgain() + m.emission * l_u.x2.z, svs);
}

fn lightSurfaceVis(s: SurfacePoint, m: Material) -> vec4f {
  let p = s.p; let isDebris = !L_GROUND_ONLY && s.id > 191.5 && s.id < 195.5;
  let isRock = !L_GROUND_ONLY && (s.kind == SURFACE_ROCK || (s.id > 3.5 && s.id < 5.5) || isDebris);
  if (!L_GROUND_ONLY && s.kind == SURFACE_CREATURE) { return l_creature(s, m, l_shadowAt(p.xz)); }
  var n = m.n; let v = s.v; let occ = m.occ; let n0 = s.n; var indK = m.indirect;

  if (isDebris && m.indirect <= 0.5 && m.emission.r <= 0.0) { n = n0; indK = 1.0; }
  let nv = clamp(dot(n, v), 0.02, 1.0);

  let sh = l_shadowAt(p.xz + n0.xz * (select(0.6, 4.0, s.dist > 600.0) + s.fp));
  let G = l_ground(p);
  var V = l_vol(p + n0 * select(6.0, 10.0, isRock) + vec3f(0, 4, 0));
  let fo = l_touch(p, n0); let near0 = l_near(p, n0); let ao = near0 * (1.0 - 0.8 * fo);

  let up = 0.5 + 0.5 * n.y; let fm = l_formAt(p.xz);

  let sd = normalize(vec3f(fm.x, 0.7, fm.y) + vec3f(SUN.x, 0.0, SUN.z) * 0.6);
  let fk = l_u.x3.y; let rib = tanh(fm.z * 7.5); let mass = tanh(fm.w * 5.0);

  let dn = 1.2 * dot(n - n0, sd) + 1.0 * (dot(n0, sd) - sd.y * 0.8);
  let k = exp2(clamp(select(1.7, 1.4, dn > 0.0) * dn + 0.1, -1.0, 0.75));

  let rc = select(1.0, 0.4, isRock);
  let cav = exp2(fk * rc * (select(0.65, 0.4, rib > 0.0) * rib + select(0.2, 0.25, mass > 0.0) * mass + 0.15));
  var vis = G.vis; var st = G.st * l_u.gain.y;
  let dl = length(G.d); let gd = G.d / max(dl, 1e-4);
  let resp = clamp((0.35 + sat(dot(n, gd))) / (0.35 + sat(dot(normalize(G.n0), gd))), 0.5, 1.5);
  let gl0 = G.lv * V.k * l_ltint();
  var lv = l_soft(l_trim(gl0 * l_u.gain.x, l_u.x1.w), l_u.gain.z) * resp;
  var dir = G.d;
  let wv = select(0.0, max(smoothstep(0.92, 0.6, n0.y), 0.3), isRock);
  if (wv > 0.0) {
    vis = mix(vis, up * mix(0.45, 1.05, V.vis) * mix(0.75, 1.0, G.vis), wv);
    st = mix(st, V.st * (1.0 - up) * 2.0, wv);

    var lvR = vec3f(0);
    let inside = l_sW((p.xz - l_S0.xy) / l_S0.z + 0.5); lvR = l_lavaOn(V, n);
    if (inside > 0.0 && luma(l_air(V.c)) > 0.001) {
      let e = 5.0; let hc = l_sTap((p.xz - l_S0.xy) / l_S0.z + 0.5, 0.0).z;
      let gx = 2.0 * (l_sTap((p.xz + vec2f(e, 0) - l_S0.xy) / l_S0.z + 0.5, 0.0).z - hc);
      let gz = 2.0 * (l_sTap((p.xz + vec2f(0, e) - l_S0.xy) / l_S0.z + 0.5, 0.0).z - hc);
      let mac = normalize(vec3f(-gx, 2.0 * e, -gz) + vec3f(0, 1e-3, 0));
      let nr = normalize(mix(n, mac, 0.55) + vec3f(0, 1e-3, 0));
      let ml = max(length(V.m.xz), 1e-3); let hd = V.m.xz / ml; let sl = V.m.y / ml; var open = 1.0;
      for (var i = 0; i < 3; i++) {
        let t = 5.0 * pow(2.5, f32(i)); let hh = l_shadowAt(p.xz + mac.xz * 4.0 + hd * t).z;
        open = min(open, smoothstep(-0.35, 0.05, (p.y + sl * t + 5.0 - hh) / t));
      }
      lvR = mix(lvR, l_lavaOn(V, nr) * open * l_u.x7.x, inside);
    }
    lv = mix(lv, lvR, wv); dir = mix(dir, V.m, wv);
  }

  let back = clamp(1.0 - 0.5 * fk * dot(n.xz, fm.xy), 0.7, 1.3) * mix(1.0, cav, 0.5);

  let al = luma(m.albedo); let crust = (1.0 - smoothstep(0.2, 0.9, m.ao)) * l_u.x9.w;
  let fillk = mix(1.0, 1.0 + (l_u.x9.x - 1.0 + l_u.x9.y * (1.0 - smoothstep(50.0, 300.0, s.dist))) * (1.0 - 0.6 * smoothstep(0.1, 0.3, al)), 1.0 - crust);
  let amb = (l_skyAmb(n) * vis * cav * mix(1.0, k, min(1.2 * l_u.amb.y * fk, 1.5) * (1.0 - 0.5 * wv)) + st * back * l_u.amb.x) * mix(fillk, min(fillk, 1.0), sat((1.0 - near0) * 1.2) * l_u.y1.x) * occ * ao;

  var bl2 = vec3f(0); let bv = VENT + vec3f(0, 70, 0) - p; let bd2 = dot(bv, bv);
  if (bd2 < 160000.0 && A_burst() > 0.0) { let bl = bv / sqrt(bd2); let fl = l_u.y1.y;
    bl2 = vec3f(1.0, 0.36, 0.12) * (A_burst() * fl * fl * 1.2 * 5000.0 / (5000.0 + bd2)) * sat(dot(n, bl) * 0.85 + 0.15) * (1.0 - smoothstep(250.0, 400.0, sqrt(bd2)));
    }
  let ind = (lv * indK + bl2) * occ * ao;
  let nl = dot(n, SUN); let w = m.wrap * 0.3; let nl0 = dot(n0, SUN);
  let rk = l_u.x3.z * select(1.0, 0.5, isRock);

  let nr = nl + rk * 0.04 * min(rib, 0.0) * smoothstep(0.05, 0.25, nl);
  let dif = sat((nr + w) / (1.0 + w)) * smoothstep(-0.2, 0.12, nl0);
  var sv = 0.0;
  if (dif > 0.0 || m.trans.r > 0.0) {

    let lift = l_u.y1.z * max(sh.y * 1000.0 - 150.0, 0.0) * smoothstep(150.0, 450.0, distance(p.xz, l_STG.xz));
    sv = l_sunAt(sh, p.y - lift + select(0.25, 1.5, isRock) + s.fp * 1.5 + select(1.5, 0.0, distance(p.xz, l_S0.xy) < l_S0.z * 0.45), 0.3 + s.fp);
    if (sv > 0.0) { let q = p + n0 * (0.12 + s.fp) + SUN * 0.1; sv *= l_cast(q, 1, 8); }
    if (sv > 0.0) { sv *= l_cast(p + n0 * 0.05 + SUN * 0.05, 0, 6) * l_extraSun(p); }
  }

  let pale = smoothstep(0.25, 0.6, luma(m.albedo));
  let rsp = mix(dif * 1.25 / (1.0 + dif), 0.95 * pow(dif, 1.05), max(sat(l_u.x3.z), l_u.z2.y) * (1.0 - 0.8 * pale) * select(1.0, 0.5, isRock));

  let fume = 1.0 - l_u.x4.z * smoothstep(0.011, 0.045, luma(V.c)) * (1.0 - smoothstep(25.0, 90.0, p.y - sh.z)) * smoothstep(15.0, 45.0, distance(p.xz, l_STG.xz));

  let farL = smoothstep(550.0, 1100.0, distance(p.xz, vec2f(250.0, 50.0)));
  let lowF = mix(1.0, mix(0.6, 1.08, smoothstep(120.0, 600.0, p.y - POND.y + (fm.x + 0.5 * mass) * 120.0)), farL);
  let gs = lowF * l_u.x1.x * l_u.x4.x * mix(1.0, l_u.y1.w, smoothstep(200.0, 900.0, s.dist)) * l_low(p, fm.x + 0.5 * mass) * l_cloud(sh) * fume;
  let ease = 1.0 / (1.0 + l_u.x8.y * max(luma(m.albedo) - 0.08, 0.0) * (1.0 - 0.5 * smoothstep(0.4, 0.7, luma(m.albedo))));
  sv *= 1.0 - 0.8 * fo * sqrt(fo);
  let sunl = SUNC * gs * ease * mix(1.0, occ, 0.25) * sv * rsp * m.sunOcc * exp2(rk * (1.0 - 0.6 * pale) * (select(0.5, 0.28, rib > 0.0) * rib + 0.22 * mass) * select(1.0 - smoothstep(0.1, 0.6, mass), 1.0, rib > 0.0));
  if (l_u.amb.w > 0.5) { return vec4f((amb + ind + sunl) * select(0.5, 1.0, l_u.amb.w > 1.5), sv); }

  let s2 = 0.5 * m.rough; let oA = 1.0 - 0.5 * s2 / (s2 + 0.33); let oB = 0.45 * s2 / (s2 + 0.09);
  let vt = v - n * dot(n, v); let lt = SUN - n * nl;
  let cphi = dot(vt, lt) * inverseSqrt(max(dot(vt, vt) * dot(lt, lt), 1e-6));
  let cmax = max(sat(nl), nv); let cmin = min(sat(nl), nv);
  let oren = (oA + oB * max(cphi, 0.0) * sqrt(max(1.0 - cmin * cmin, 0.0)) * sqrt(max(1.0 - cmax * cmax, 0.0)) / max(cmax, 0.25)) * 1.12;
  let horn = mix(mix(1.0, 1.0 - 0.1 * pow(sat(dot(v, SUN)), 2.0), m.rough * (1.0 - m.wrap)), clamp(oren, 0.8, 1.35), sat(l_u.z0.w) * (1.0 - m.wrap)) * exp2(l_u.z0.z * rc * mass * smoothstep(150.0, 600.0, s.dist));
  var c = m.albedo * (sunl * horn * mix(vec3f(1), vec3f(1.08, 1.0, 0.88), l_u.z2.x * smoothstep(100.0, 700.0, s.dist)) + mix(amb, vec3f(luma(amb)) * vec3f(1.04, 1.0, 0.95), l_u.z2.w * (1.0 - smoothstep(80.0, 400.0, s.dist))) + ind);
  let r = clamp(m.rough, 0.2, 1.0); let f0 = m.spec; let fr = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0) * (1.0 - r);
  let R = reflect(-v, n);
  var sr = SKYC * l_u.amb.x; if (r < 0.7) { sr = mix(lightSky(normalize(vec3f(R.x, max(R.y, 0.1), R.z))), sr, r); }
  c += sr * fr * vis * occ * ao * 0.6 * (1.0 - r * 0.7) * sat(R.y * 4.0 + 0.5);
  if (sv > 0.0) {
    c += SUNC * gs * PI * min(l_ggx(n, v, SUN, max(r, 0.35)), 6.0) * f0 * sv * m.sunOcc * (1.1 - r * 0.7);
  }
  let kl = length(dir);
  if (kl > 0.05 && ind.r > 0.02) {
    let d = normalize(dir / kl + n0 * 0.2);
    c += min(ind * 0.4 * l_ggx(n, v, d, max(r, 0.45)) * (f0 + 0.1 * pow(1.0 - nv, 5.0)) * kl * (1.1 - r), ind * 0.04);
  }
  if (m.trans.r > 0.0) { c += m.trans * (SUNC * gs * sv * sat(-nl) * 0.5 + SKYC * 0.2); }
  return vec4f(c + m.emission * l_u.x2.z, sv);
}
fn lightSurface(s: SurfacePoint, m: Material) -> vec3f { return lightSurfaceVis(s, m).rgb; }
`;
