import { MEMB_FS } from './memb-shade.js';
import { wingDetailTex } from './wing-detail.js';

import { NB } from './skel.js';
import { BONES, BI, SOLE_Y } from './rig.js';
import { PADS } from './secondary.js';
import { bakeHide } from './hide-bake.js';
import { lookData } from './hide-look.js';
import { makeBodyLod } from './body-lod.js';
import { createDragonLod } from '../lod/dragon/index.js';
import { mergeMeshes } from '../fast/creature/merge.js';
import { uploadPrebuiltTex } from '../fast/creature/mip.js';
import { poseUpload } from './pose-upload.js';

const SKIN = /* wgsl */ `
struct c_U { org: vec4f, fl: vec4f, flp: vec4f, ch: vec4f };   //
@in uniform c_u: c_U;
@in ro c_bones: array<vec4f>;
@in ro c_src: array<vec4f>;
@in rw c_out: array<vec4f>;
fn c_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
struct c_R { p: vec3f, q: vec4f };
//
const c_LBS = 0.3;
fn c_dq(p: vec3f, bi: vec4u, w: vec4f, off: u32) -> c_R {
  let r0 = c_bones[off + bi.x * 2u];
  var r = vec4f(0); var d = vec4f(0); var lin = vec3f(0); var sq = vec3f(0);
  let so = ${NB * 5}u + (off / 2u) * 3u; let p4 = vec4f(p, 1.0);
  for (var i = 0u; i < 4u; i++) {
    let b = off + bi[i] * 2u; let qr = c_bones[b]; let qd = c_bones[b + 1u];
    let s = select(w[i], -w[i], dot(qr, r0) < 0.0);
    r += qr * s; d += qd * s;
    //
    let m = so + bi[i] * 3u;
    let e = c_rot(qr, vec3f(dot(c_bones[m], p4), dot(c_bones[m + 1u], p4), dot(c_bones[m + 2u], p4)) - p) * w[i];
    sq += e;
    lin += e + w[i] * (c_rot(qr, p) + 2.0 * (qr.w * qd.xyz - qd.w * qr.xyz + cross(qr.xyz, qd.xyz)));
  }
  let l = max(length(r), 1e-6); r /= l; d /= l;
  let t = 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
  return c_R(mix(c_rot(r, p) + t + sq, lin, c_LBS), r);
}
@in ro c_soft: array<vec4f>;   //
//
fn c_soft1(p0: vec3f, n: vec3f, q: vec4f, code: vec4u, loose: f32, fl: vec3f, o: u32) -> vec3f {
  var p = p0;
  if (loose > 0.0) { let wt = f32(code.y) / 255.0; let wl = f32(code.z) / 255.0; p += (fl * (1.0 - wt - wl) + c_soft[o + 14u].xyz * wt + c_soft[o + 15u].xyz * wl) * loose; }
  if (code.x == 0u && code.w == 0u) { return p; }
  let wn = c_rot(q, n);
  if (code.w > 255u) {   //
    let c = f32(code.w & 255u) / 16.0; let k = min(u32(c), 12u); let pr = mix(c_soft[o + 10u + k / 4u][k % 4u], c_soft[o + 10u + (k + 1u) / 4u][(k + 1u) % 4u], c - f32(k)) * f32(code.w >> 8u) / 255.0;
    let side = 1.0 - smoothstep(0.0, 0.8, abs(wn.y + 0.35)); let r = mix(0.14, 0.03, c / 13.0);
    p += pr * vec3f(wn.x * r * side, -0.6 * r * sat(wn.y) + 0.3 * r * sat(-wn.y - 0.5), wn.z * r * side);
  }
  if (code.x > 0u) { p += c_soft[o + 16u + (code.x & 255u) - 1u].xyz * (f32(code.x >> 16u) / 255.0); }   //
  if (((code.x >> 8u) & 255u) > 0u) {   //
    let k = (code.x & 255u) - 1u; let wt = f32((code.x >> 8u) & 255u) / 255.0; let flat = c_soft[o][k]; let splay = c_soft[o + 1u][k]; let sh = c_soft[o + 2u + k]; let gp = c_soft[o + 6u + k];
    if (gp.w > 0.5) {
      let d = p - gp.xyz; let rr = length(d.xz); let reach = wt * (1.0 - smoothstep(0.0, 0.8, d.y)) * (1.0 - smoothstep(1.3, 2.0, rr));
      p.y -= reach * min(flat, 1.6) * max(d.y, 0.0) * 0.35 + 0.04 * sh.w * reach * smoothstep(0.5, 1.1, rr);
      let grow = (d.xz * 0.1 + wn.xz * 0.07) * min(splay, 1.6) * reach;   //
      p = p + vec3f(grow.x, 0.0, grow.y) + sh.xyz * reach;
    }
  }
  return p;
}
fn c_xf(b: u32, p: vec3f) -> vec3f {
  let r = c_bones[b * 2u]; let d = c_bones[b * 2u + 1u];
  return c_rot(r, p) + 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
}
//
fn c_comp(p: vec3f, bi: vec4u, w: vec4f) -> f32 {
  if (w.y < 0.02) { return 0.0; }
  //
  var acc = 0.0;
  for (var i = 0u; i < 3u; i++) { for (var j = i + 1u; j < 4u; j++) {
    let ww = w[i] * w[j]; if (ww < 0.004) { continue; }
    let A = c_bones[${NB * 4}u + bi[i]]; let B = c_bones[${NB * 4}u + bi[j]];
    var e = B.xyz - A.xyz; let l = length(e); if (l < 0.05 || A.w < 0.0 || B.w < 0.0) { continue; } e /= l;
    let ax = normalize(c_rot(c_bones[bi[i] * 2u], e) + c_rot(c_bones[bi[j] * 2u], e) + vec3f(0, 1e-4, 0));
    acc += ww * dot(c_xf(bi[j], p) - c_xf(bi[i], p), ax) / max(0.5 * (A.w + B.w) * 1.4, 0.5);
  } }
  return clamp(-acc * 6.0, -0.35, 0.35);
}
@in ro c_def: array<vec4f>;     //
@in ro c_flesh: array<vec4f>;   //
//
fn c_swell(p: vec3f, d: vec4f, comp: f32, o: u32) -> f32 {
  var s = 0.0; let g = u32(d.x + 0.5);
  if (g > 0u && g < 5u) { s = c_flesh[o + 3u + u32(d.w + 0.5)][g - 1u] * d.y * select(0.09, 0.14, g == 1u); }
  if (g == 4u || g == 5u) { s += select(0.04, 0.06, g == 4u) * min(c_flesh[o + 7u][u32(d.w + 0.5)], 1.6) * d.y; }   //
  if (g == 6u) { s = c_flesh[o + 5u].x * d.y * 0.06; }
  let c = clamp(comp * 3.0, -1.0, 1.0);
  let fold = 0.5 + 0.5 * sin(p.z * 11.0 + p.y * 4.0 + abs(p.x) * 5.0 + 2.0 * sin(p.y * 3.0 + p.x * 2.0));
  return s + d.z * (0.05 * c + 0.02 * max(c, 0.0) * (fold - 0.3));
}
fn c_hang(code: vec4u, loose: f32, o: u32, side: f32, wn: vec3f) -> vec3f {
  if (loose <= 0.0) { return vec3f(0); }
  let wt = f32(code.y) / 255.0; let wl = f32(code.z) / 255.0;
  let leg = mix(c_flesh[o + 6u], c_flesh[o + 2u], side);
  let fl4 = c_flesh[o] * (1.0 - wt - wl) + c_flesh[o + 1u] * wt + leg * wl;
  //
  let bulge = vec3f(wn.x, 0.0, wn.z) * (0.12 * fl4.w);
  return (fl4.xyz + bulge) * min(1.0, loose * 1.8) - vec3f(0, 0.08 * c_flesh[o + 5u].y * loose * (1.0 - wl), 0);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= u32(c_u.org.w)) { return; }
  let a = c_src[i * 4u]; let b = c_src[i * 4u + 1u]; let c0 = bitcast<vec4u>(c_src[i * 4u + 2u]); let wt = c_src[i * 4u + 3u]; let c = c0 & vec4u(255u); let code = c0 >> vec4u(8u);
  let df = c_def[i]; let cp = c_comp(a.xyz, c, wt); c_out[i * 4u + 3u] = vec4f(df.z, c_swell(a.xyz, df, 0.0, 0u), 0, 0);
  let cur = c_dq(a.xyz + b.xyz * (0.18 * a.w * c_u.fl.w + c_swell(a.xyz, df, cp, 0u)), c, wt, 0u);
  let pc = c_soft1(cur.p, b.xyz, cur.q, code, b.w, c_u.fl.xyz, 0u) + c_hang(code, b.w, 0u, step(0.0, a.x), c_rot(cur.q, b.xyz)) + c_u.org.xyz;
  c_out[i * 4u] = vec4f(pc, cp);
  c_out[i * 4u + 1u] = cur.q;
  if (c_u.flp.w < -1.0) { c_out[i * 4u + 2u] = vec4f(pc, 0); return; }
  let old = c_dq(a.xyz + b.xyz * (0.18 * a.w * c_u.flp.w + c_swell(a.xyz, df, cp, 8u)), c, wt, ${NB * 2}u);
  c_out[i * 4u + 2u] = vec4f(c_soft1(old.p, b.xyz, old.q, code, b.w, c_u.flp.xyz, 20u) + c_hang(code, b.w, 8u, step(0.0, a.x), c_rot(old.q, b.xyz)) + c_u.org.xyz, 0);
}`;

const HEAD = /* wgsl */ `
struct c_U { org: vec4f, fl: vec4f, flp: vec4f, ch: vec4f };
@in uniform c_u: c_U;
@in ro c_out: array<vec4f>;
fn c_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
`;

export const CASTER = /* wgsl */ `
@in ro c_out: array<vec4f>;
@vertex fn vsCaster(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return casterClip(c_out[vi * 4u].xyz); }
`;

const RESP = (L) =>
  (/fn l_cast\(/.test(L) && /l_u\.key/.test(L)
    ? `fn c_key() -> vec3f { return l_u.key.xyz; } fn c_keyC() -> vec3f { return l_u.keyC.rgb * l_u.key.w; } fn c_bdir() -> vec3f { return l_u.bdir.xyz; } fn c_vis(p: vec3f) -> f32 { return l_castN(p + l_u.key.xyz * 0.3, 0, 0.3, 3); } const c_SKY = SKYC; const c_DIRECT = false; fn c_under() -> vec3f { return vec3f(0.5, 0.16, 0.04); }`
    : `const c_DIRECT = true; const c_SKY = SKYC; fn c_key() -> vec3f { return SUN; } fn c_keyC() -> vec3f { return SUNC * 0.3; } fn c_bdir() -> vec3f { return vec3f(0, -1, 0); } fn c_under() -> vec3f { return SKYC * 0.5; } fn c_vis(p: vec3f) -> f32 { return ${/fn lightSunVisibility\(/.test(L) ? 'lightSunVisibility(p + SUN * 0.3)' : 'lightProbe(p).sunVis'}; }`) +
  /* wgsl */ `
fn c_h(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn c_vn(p: vec3f) -> f32 { let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(c_h(i), c_h(i + vec3f(1, 0, 0)), w.x), mix(c_h(i + vec3f(0, 1, 0)), c_h(i + vec3f(1, 1, 0)), w.x), w.y);
  let j = i + vec3f(0, 0, 1);
  let b = mix(mix(c_h(j), c_h(j + vec3f(1, 0, 0)), w.x), mix(c_h(j + vec3f(0, 1, 0)), c_h(j + vec3f(1, 1, 0)), w.x), w.y);
  return mix(a, b, w.z); }
fn c_broad(p: vec3f) -> f32 { return smoothstep(0.25, 0.75, c_vn(p) * 0.65 + c_vn(p * 2.3 + 7.1) * 0.35) - 0.5; }
fn c_relief(n: vec3f, g: vec3f, d: vec3f, k: f32) -> f32 {
  let a = sat(dot(n, d) * 0.75 + 0.3); let b = sat(dot(g, d) * 0.75 + 0.3);
  return clamp(1.0 + k * (a - b), 0.45, 1.7);
}
fn c_sharp(mat: Material, p: vec3f, g: vec3f, v: vec3f, k: f32) -> Material {
  var m = mat;
  let up = normalize(c_key() + vec3f(0, 0.5, 0));
  m.albedo *= c_relief(m.n, g, up, k) * (1.0 + 0.25 * k * (dot(m.n, v) - dot(g, v)));
  m.indirect *= c_relief(m.n, g, c_bdir(), k);

  let wet = smoothstep(0.32, 0.12, m.rough);
  if (wet > 0.0) {
    let R = reflect(-v, m.n); let fr = m.spec + (1.0 - m.spec) * pow(1.0 - sat(dot(m.n, v)), 5.0);
    let h = normalize(c_key() + v + vec3f(0, 0.35, 0)); let h2 = normalize(c_bdir() + v + vec3f(0, 1e-3, 0));
    let eye = pow(sat(dot(m.n, normalize(h + F.right.xyz * 0.25))), 160.0) * 1.6 + pow(sat(dot(m.n, h2)), 60.0) * 0.5;
    let mir = mix(c_under(), c_SKY * 2.2, smoothstep(-0.3, 0.4, R.y));
    m.emission += wet * m.occ * mix(0.5, 1.0, c_vis(p)) * (mir * fr * 0.8 + (c_keyC() * 0.6 + vec3f(0.6, 0.55, 0.5) * luma(c_SKY)) * eye * (0.4 + 8.0 * m.spec));
  }
  return m;
}
`;

const CSUN = (L) => {
  const f = /fn l_creature\([^)]*\)[^]*?return vec4f/.exec(L)?.[0] || '',
    e = /let CS = ([^;]+);/.exec(f)?.[1];
  if (!e || !/c \+= CS \* PI/.test(f) || !/l_creature\(s, m, l_shadowAt\(p\.xz\)\)/.test(L)) return '';
  const ok = e.replace(/\bl_u\.[\w.]+|\b\d[\w.]*/g, ' ').match(/[A-Za-z_]\w*/g) || [];
  return ok.every(
    (t) =>
      /^(SUNC|SUN|p|sh|mix|max|min|sat|sat3|clamp|smoothstep|luma|vec3f|f32)$/.test(t) ||
      (t.startsWith('l_') && L.includes(`fn ${t}(`)),
  )
    ? e
    : '';
};
const OWN = (L) =>
  /fn shadeSurface\(s: SurfacePoint, m: Material, motion: vec4f\) -> SurfaceOut \{\s*let r = lightSurfaceVis\(s, m\);\s*return surfaceOut\(r\.rgb, m\.ao, motion, [^,]+(?:\(s, m\))?, m\.n, m\.albedo, r\.a\);/.test(
    L,
  ) &&
  /fn l_creature\(/.test(L) &&
  /return vec4f\(c (?:\* A_cgain\(\) )?\+ m\.emission \* l_u\.x2\.z, svs\)/.test(L) &&
  /\* \(f0 \+ \(1\.0 - f0\) \* pow\(1\.0 - sat\(dot\(v, normalize\(v \+ SUN\)\)\), 5\.0\)\) \* svs/.test(L) &&
  /fn l_skyAmb\(/.test(L) &&
  (/SUNC \* l_u\.x1\.x \* svs/.test(L) || !!CSUN(L)) &&
  /struct l_V \{[^}]*\bm: vec3f/.test(L);

const DIFF = (L) =>
  L.includes('let wr = 0.12 + 0.25 * m.wrap;') &&
  L.includes('let sun = CS * svs * sat((nl + wr) / (1.0 + wr)) * smoothstep(-0.35, 0.1, dot(g0, SUN)) * m.sunOcc;') &&
  L.includes('var c = m.albedo * (amb + sun + lv);');
const BODY = (skin, L) =>
  HEAD +
  skin +
  /* wgsl */ `
@in ro c_att: array<vec4f>;
struct c_VO {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) rr: vec4f, @location(2) rn: vec3f,
  @location(3) ex: vec3f, @location(4) ey: vec3f, @location(5) ez: vec3f,
  @location(6) a0: vec4f, @location(7) a1: vec4f, @location(8) a2: vec4f, @location(9) c0: vec4f,
  @location(10) c1: vec4f, @location(11) @interpolate(flat) kind: f32, @location(12) a3: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> c_VO {
  var o: c_VO; let p = c_out[vi * 4u].xyz; let q = c_out[vi * 4u + 1u]; let pp = c_out[vi * 4u + 2u].xyz;
  o.pos = toClip(p); o.p = p; o.c0 = o.pos; o.c1 = F.pvp * vec4f(pp - F.eye.xyz, 1.0);
  o.rr = vec4f(c_att[vi * 5u].xyz, c_out[vi * 4u].w); o.rn = c_att[vi * 5u + 1u].xyz; o.kind = c_att[vi * 5u + 2u].w;
  o.a3 = vec4f(c_att[vi * 5u].w, c_att[vi * 5u + 1u].w, c_out[vi * 4u + 3u].xy); o.a0 = c_att[vi * 5u + 2u]; o.a1 = c_att[vi * 5u + 3u]; o.a2 = c_att[vi * 5u + 4u];
  o.ex = c_rot(q, vec3f(1, 0, 0)); o.ey = c_rot(q, vec3f(0, 1, 0)); o.ez = c_rot(q, vec3f(0, 0, 1)); return o;
}
fn c_ggx(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let h = normalize(v + l + vec3f(0, 1e-5, 0)); let a = r * r; let a2 = a * a; let nh = sat(dot(n, h));
  let nl = sat(dot(n, l)); let nv = max(dot(n, v), 0.05);
  let d = nh * nh * (a2 - 1.0) + 1.0; let k = a * 0.5;
  return a2 / (d * d) * 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) + 1e-4) * nl;
  }
${OWN(L) ? `fn c_sun(p: vec3f, sh: vec4f) -> vec3f { return ${CSUN(L) || 'SUNC * l_u.x1.x'}; }` : ''}
@fragment fn fs(i: c_VO) -> SurfaceOut {
  let du = dpdx(i.a0.xy); let dv = dpdy(i.a0.xy); g_dx = dpdx(i.rr.xyz); g_dy = dpdy(i.rr.xyz); g_x = i.a3;
  let q = mat3x3f(i.ex, i.ey, i.ez); let rn = normalize(i.rn);
  let dist = length(i.p - F.eye.xyz); let fp = dist * F.prm.y;
  let kd = ${OWN(L) ? 'SUN' : 'c_key()'};
  let k = hideMat(i.rr.xyz, rn, i.a0, i.a1, i.a2, i.kind, fp, du, dv, normalize(transpose(q) * kd), i.rr.w);
  let g = normalize(q * rn);
  let gx = dpdx(g); let gy = dpdy(g); let gvar = min(0.5 * (dot(gx, gx) + dot(gy, gy)), 0.18);
  var w = surfacePoint(i.p, g, 3.0, SURFACE_CREATURE);
  w.fp = fp; w.px = i.pos.xy; let v = w.v;
  var n = normalize(q * normalize(rn + k.dn * lk_normal()));

  let nv0 = dot(n, v); if (nv0 < 0.05) { n = normalize(n + v * (0.05 - nv0)); }
  var m = defaultMaterial(n);
  let r0 = clamp(k.rough + lk_roughBias() * (1.0 - k.wet), 0.1, 1.0);
  let rough = sqrt(sqrt(min(1.0, r0 * r0 * r0 * r0 + gvar)));
  let mo = sat(k.macroOcc); let cav = sat(k.occ);
  let thin = smoothstep(0.35, 0.9, k.thin);
  let eye = select(0.0, k.fillK, i.kind > 12.5 && i.kind < 13.5);
  m.albedo = grade(k.alb); m.wrap = 0.06 + 0.3 * k.thin; m.ao = 1.0;
  let skyd = normalize(vec3f(kd.x, 0.8, kd.z));
  let rel = clamp(1.0 + 1.6 * lk_shadeRelief() * (dot(n, skyd) - dot(g, skyd)), 0.5, 1.5);
  if (thin > 0.02) { m.trans = vec3f(0.05, 0.024, 0.012) * thin * (0.5 + 0.5 * cav); }
${
  OWN(L)
    ? /* wgsl */ `
  let nl = dot(n, SUN); let gl = dot(g, SUN);
  let trim = mix(mix(lk_sunTrim(), lk_dorsalSun(), k.dorsal), 1.0, eye);
  m.sunOcc = trim * k.sunK * k.shadow * mix(1.0, cav, 0.6 * sat(lk_microShadow())) * mix(1.0, mo, 0.6);

  let V_ = l_vol(i.p); let lm = length(V_.m);

  let rich = pow(max(m.albedo, vec3f(1e-3)) / max(max(m.albedo.r, m.albedo.g), max(m.albedo.b, 1e-3)), vec3f(0.7 * (1.0 - cav)));
  m.albedo *= rich * mix(1.0, rel, 0.6);
  let lift = mix(max(lk_shadeFill(), 0.05) * (1.0 + lk_underFill() * k.fillK * smoothstep(0.1, -0.9, g.y)), 1.2, eye);
  m.albedo *= lift; m.sunOcc /= lift;
  m.occ = sat(mo * mix(1.0, cav, 0.85) * rel * 0.92);
  m.occ = mix(m.occ, 1.0, eye);
  let lrel = select(1.0, clamp(1.0 + 1.6 * lk_shadeRelief() * (dot(n, V_.m / max(lm, 1e-3)) - dot(g, V_.m / max(lm, 1e-3))), 0.5, 1.6), lm > 0.05);
  m.indirect = lrel * mix(lk_bounce(), 0.45, eye) / lift;
  m.rough = 1.0; m.spec = 0.0;
  if (i.kind > 19.0) { m.rim = 2.0; }
  let res = lightSurfaceVis(w, m);
  let sun = c_sun(i.p, ${CSUN(L) ? 'l_shadowAt(i.p.xz)' : 'vec4f(1)'}) * res.a;
  let nv = clamp(dot(n, v), 0.02, 1.0); let hv = sat(dot(v, normalize(v + SUN)));

  let cr = sat(k.crown + eye); let ks = k.spec * lk_specular();
  let f0 = 0.036 * ks;
  let f90 = max(f0, mix(0.2, 0.6, cr) * min(ks, 1.1));
  let fr = f0 + (f90 - f0) * pow(1.0 - hv, 5.0);
  let rr_ = clamp(rough, 0.28, 1.0);
  let pk = mix(6.0, 4.0, smoothstep(0.01, 0.05, fp));

  let gt = max(lk_glint(), 0.0) * k.glint * (1.0 - eye);
  let rt = max(rough * 0.72, 0.3);
  var lb = 0.0; var lt = 0.0; var ld = 0.0; let wr = 0.12 + 0.25 * m.wrap;
  if (k.rk > 0.0) {
    if (res.a > 0.0) {
      for (var j = 0; j < 4; j++) {
        var nt = normalize(q * normalize(rn + hideTap(j, i.a0.xy, du, dv, i.a2.z, k.rk * lk_normal())));
        let nvt = dot(nt, v); if (nvt < 0.05) { nt = normalize(nt + v * (0.05 - nvt)); }
        lb += 0.25 * min(c_ggx(nt, v, SUN, rr_), pk);
        ld += 0.25 * sat((dot(nt, SUN) + wr) / (1.0 + wr));
        if (gt > 0.0) { lt += 0.25 * min(c_ggx(nt, v, SUN, rt), 10.0); }
      }
    }
  } else { lb = min(c_ggx(n, v, SUN, rr_), pk); lt = min(c_ggx(n, v, SUN, rt), 10.0); }
  let sp0 = lb * fr * 2.2;
  var sp = mix(sp0 * 0.16 / (0.16 + sp0) * 1.3, sp0, eye);
  sp += lt * (fr + 0.04 * ks) * 6.0 * gt;
  let vis = mix(0.5, 1.0, k.shadow) * mix(0.3, 1.0, cav) * mix(0.6, 1.0, mo);
  var lit = res.rgb;
  ${DIFF(L) ? `if (k.rk > 0.0 && res.a > 0.0 && dot(g, v) >= -0.2) { lit = max(lit + m.albedo * sun * m.sunOcc * smoothstep(-0.35, 0.1, gl) * 0.8 * (ld - sat((nl + wr) / (1.0 + wr))), vec3f(0)); }` : ''}
  var c = lit + sun * sp * vis * mix(vec3f(1.0), m.albedo / max(max(m.albedo.r, m.albedo.g), max(m.albedo.b, 1e-3)), 0.12 * (1.0 - eye));
  if (gt > 0.01) { let Lb = select(skyd, normalize(V_.m / max(lm, 1e-3) + vec3f(0, 0.5, 0)), lm > 0.05);
    c += (l_skyAmb(reflect(-v, n)) * 0.25 + V_.st * 0.6) * pow(sat(dot(n, normalize(v + Lb))), 60.0) * 3.0 * gt * min(ks, 1.5) * cav * mo;
    }

  {
    let band = smoothstep(-0.45, 0.0, gl) * (1.0 - smoothstep(0.0, 0.35, gl));
    c += (m.albedo / lift) * sun * vec3f(0.30, 0.10, 0.05) * band * (0.4 + k.thin) * lk_scatter() * mix(0.5, 1.0, mo) * (1.0 - eye);
  }

  let H_ = normalize(v + SUN); let sh = 1.0 - sat(dot(n, H_));
  let sheen = 0.08 * sh * sh * sh * sh * sat(nl + 0.1) * lk_sheen() * k.sheen;
  c += sun * sheen * (0.5 + 4.0 * m.albedo / lift) * cav * mix(0.5, 1.0, k.shadow) * 0.35;
  let R = reflect(-v, n);
  let below = V_.st + l_u.amb.x * (c_SKY * 0.08);
  let env = mix(below, l_skyAmb(R) * 1.3, smoothstep(-0.3, 0.5, R.y));
  let fe = f0 + (max((1.0 - rr_) * mix(0.3, 0.7, cr) * min(ks, 1.1), f0) - f0) * pow(1.0 - nv, 5.0);
  c += env * fe * 0.75 * m.occ * (1.0 - 0.5 * rr_);
  let sky = l_skyAmb(R); let ls = luma(l_skyAmb(vec3f(0, 1, 0)));
  c += k.wet * (1.0 - eye) * sky * 0.05 * smoothstep(0.0, 0.5, R.y) * mo;
  if (eye > 0.5) {

    let up_ = vec3f(0, 1, 0); let hl = normalize(v * 1.0 + up_ * 0.7 + F.right.xyz * 0.35);
    let gl1 = pow(sat(dot(n, hl)), mix(220.0, 90.0, smoothstep(0.004, 0.02, fp)));
    let gl2 = pow(sat(dot(R, normalize(SUN + v * 0.8))), 200.0);
    c += sky * (0.10 + 0.8 * pow(1.0 - nv, 4.0)) * k.wet * smoothstep(-0.4, 0.5, R.y + 0.3);
    c += (max(gl1 * 0.5, k.glint) * (3.0 * ls + 0.2) + gl2 * 0.5 * res.a) * mix(vec3f(1.0), SUNC / max(luma(SUNC), 1e-3), 0.4);
    c += k.alb * (1.0 * ls + 0.03);
  }

  {
    let rk_ = lk_roll();
    if (rk_ > 0.0) {
      let l_ = max(luma(c), 1e-5); let o_ = max(l_ - rk_, 0.0);
      c *= mix(1.0, (min(l_, rk_) + o_ / (1.0 + o_ / (rk_ * 1.5))) / l_, (1.0 - eye) * mix(0.35, 1.0, smoothstep(0.015, 0.04, fp)));
    }
  }
  let dbg = lk_debug(); if (dbg > 0.5) { c = k.alb * 4.0; } if (dbg > 1.5) { c = vec3f(cav * 0.5); }
  if (dbg > 2.5) { c = vec3f(k.shadow * 0.5); } if (dbg > 3.5) { c = (k.dn + 0.5) * 0.6; }
  if (dbg > 4.5) { c = vec3f(0.0, 4.0, 0.0); } if (dbg > 5.5) { c = vec3f(k.dorsal, 1.0 - k.dorsal, 0.2) * 0.5; }
  return surfaceOut(c, m.ao, clipMotion(i.c0, i.c1), w.id, m.n, m.albedo, res.a);`
    : /* wgsl */ `
  m.albedo *= 1.15 * rel;
  m.rough = max(rough, 0.4 * (1.0 - k.wet)); m.spec = 0.04 * k.spec * lk_specular() * cav; m.rim = 0.6;
  m.occ = sat(mo * cav); m.sunOcc = k.shadow; m.indirect = c_relief(n, g, c_bdir(), lk_shadeRelief());
  m.sunOcc *= min(1.0, mix(lk_sunTrim(), lk_dorsalSun(), k.dorsal));
  if (k.wet > 0.0) {
    var mm = c_sharp(m, i.p, g, v, 0.0); m.emission = mm.emission * 0.6 * k.wet + vec3f(0.8 * k.glint * eye);
  }
  return shadeSurface(w, m, clipMotion(i.c0, i.c1));`
}
}`;

const MEMB = (nb) =>
  HEAD +
  /* wgsl */ `
@in ro c_mst: array<vec4f>;
@in texA c_tis; @in smp skinSampClamp;
struct c_MO {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) s0: vec4f,
  @location(3) s1: vec4f, @location(4) ex: vec2f, @location(5) c0: vec4f, @location(6) c1: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> c_MO {
  var o: c_MO; let b = (${nb}u + vi) * 4u;
  let a = c_out[b]; let n = c_out[b + 1u]; let pp = c_out[b + 2u].xyz;
  o.p = a.xyz; o.n = n.xyz; o.ex = vec2f(a.w, n.w);
  o.pos = toClip(o.p); o.c0 = o.pos; o.c1 = F.pvp * vec4f(pp - F.eye.xyz, 1.0);
  o.s0 = c_mst[vi * 2u]; o.s1 = c_mst[vi * 2u + 1u]; return o;
}
${MEMB_FS}`;

function closed(m) {
  let bad = 0,
    n = 0;
  const P = m.pos,
    N = m.nrm;
  for (let i = 0; i < m.index.length; i += 21) {
    const a = m.index[i] * 3,
      b = m.index[i + 1] * 3,
      c = m.index[i + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    if ((uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2] < 0) bad++;
    n++;
  }
  return bad < n * 0.05;
}

function makeTex(dev, w, h, layers, format) {
  const mips = Math.floor(Math.log2(Math.max(w, h))) + 1;
  const t = dev.createTexture({
    size: [w, h, layers.length],
    format,
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  layers.forEach((d0, L) => {
    let d = d0,
      W = w,
      H = h;
    for (let m = 0; m < mips; m++) {
      dev.queue.writeTexture(
        { texture: t, mipLevel: m, origin: [0, 0, L] },
        d,
        { bytesPerRow: W * 4, rowsPerImage: H },
        [W, H, 1],
      );
      if (m === mips - 1) break;
      const q = new Uint32Array(
        d.byteOffset % 4 ? d.slice().buffer : d.buffer,
        d.byteOffset % 4 ? 0 : d.byteOffset,
        W * H,
      );
      const w2 = Math.max(1, W >> 1),
        h2 = Math.max(1, H >> 1),
        o = new Uint32Array(w2 * h2);
      for (let y = 0; y < h2; y++) {
        const y0 = Math.min(H - 1, y * 2) * W,
          y1 = Math.min(H - 1, y * 2 + 1) * W;
        for (let x = 0; x < w2; x++) {
          const x0 = Math.min(W - 1, x * 2),
            x1 = Math.min(W - 1, x0 + 1),
            a = q[y0 + x0],
            b = q[y0 + x1],
            c = q[y1 + x0],
            e = q[y1 + x1];
          o[y * w2 + x] =
            ((((a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (e & 0xff00ff)) >>> 2) & 0xff00ff) |
            ((((((a >>> 8) & 0xff00ff) + ((b >>> 8) & 0xff00ff) + ((c >>> 8) & 0xff00ff) + ((e >>> 8) & 0xff00ff)) >>>
              2) &
              0xff00ff) <<
              8);
        }
      }
      d = new Uint8Array(o.buffer);
      W = w2;
      H = h2;
    }
  });
  return { t, view: t.createView({ dimension: layers.length > 1 ? '2d-array' : '2d' }) };
}

export function fallbackTissue() {
  const w = 256,
    h = 160,
    mk = (f) => {
      const d = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) d.set(f(i % w, (i / w) | 0), i * 4);
      return d;
    };
  const a = mk(() => [70, 30, 128, 255]),
    b = mk(() => [128, 128, 0, 128]);
  return { w, h, layers: [a, a, b, b, b, b] };
}

export function createRenderer(E, body, spars, mem, tissue, skinCode, origin, pre) {
  const g = E.g,
    dev = E.device,
    tr0 = performance.now();
  let M = pre?.M || mergeMeshes(body.meshes);
  const nV = M.n,
    nI = M.idx.length;
  const LOD = makeBodyLod(E, body.meshes[0], M.idx, pre?.lodCpu);
  const tr1 = performance.now();
  const DL = createDragonLod(E, body, M, LOD, origin, mem, pre?.dragonPack);
  const tr2 = performance.now();
  let baking = bakeHide(E, body.bake);
  baking.catch(() => {});
  E.geo?.body?.attach(body, M, LOD, DL, origin, pre?.dragonPack, mem, baking);
  const tr3 = performance.now();
  const det = pre?.detMips
    ? uploadPrebuiltTex(dev, 512, 512, body.tex, pre.detMips, 'rgba8unorm')
    : makeTex(dev, 512, 512, body.tex, 'rgba8unorm');
  const tis = pre?.tisMips
    ? uploadPrebuiltTex(dev, tissue.w, tissue.h, tissue.layers, pre.tisMips, 'rgba8unorm')
    : makeTex(dev, tissue.w, tissue.h, tissue.layers, 'rgba8unorm');
  const aniso = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 8,
  });
  const clampS = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const out = g.sbo((M.n + mem.count) * 64);
  const allIdx = new Uint32Array(M.idx.length + mem.index.length);
  allIdx.set(M.idx);
  for (let i = 0; i < mem.index.length; i++) allIdx[M.idx.length + i] = mem.index[i] + M.n;
  const wdet =
    pre?.wdetMips && tissue.detail
      ? uploadPrebuiltTex(dev, tissue.detail.w, tissue.detail.h, tissue.detail.layers, pre.wdetMips, 'rgba8unorm')
      : wingDetailTex(makeTex, dev, tissue);
  const tr4 = performance.now();
  (globalThis.__x ||= {}).renderSub = {
    lod: Math.round(tr1 - tr0),
    dl: Math.round(tr2 - tr1),
    bake: Math.round(tr3 - tr2),
    tex: Math.round(tr4 - tr3),
  };
  if (pre) {
    pre.detMips = pre.tisMips = pre.wdetMips = pre.dragonPack = null;
  }
  const R = {
    c_u: g.ubo(64),
    c_soft: g.sbo(640),
    c_bones: g.sbo(NB * 176),
    c_src: g.sbo(M.src.byteLength, M.src),
    c_att: g.sbo(M.att.byteLength, M.att),
    c_out: out,
    c_mst: g.sbo(mem.stat.byteLength, mem.stat),
    c_tis: tis,
    c_wdet: wdet,
    skinSamp: aniso,
    skinSampClamp: clampS,
    c_ax: g.sbo(body.bake.axes.byteLength, body.bake.axes),
    c_det: det,
    c_def: g.sbo(M.def.byteLength, M.def),
    c_flesh: g.sbo(256),
    c_look: g.ubo(lookData().byteLength),
  };
  E.geo?.wings?.attach?.({ body, spars, mem, tissue, origin, M, LOD, DL, R });
  const mib = g.buf(mem.index.byteLength, GPUBufferUsage.INDEX, mem.index),
    cib = g.buf(allIdx.byteLength, GPUBufferUsage.INDEX, allIdx);
  dev.queue.writeBuffer(
    R.c_bones,
    NB * 64,
    new Float32Array(
      BONES.flatMap((b) =>
        [0, 1, 2].map((k) => (b.head[k] + b.tail[k]) / 2).concat(/^(belly|throat|eye)/.test(b.name) ? -1 : b.r[0]),
      ),
    ),
  );
  const bones = new Float32Array(NB * 16),
    U = new Float32Array(16),
    SB = new Float32Array(160),
    PU = poseUpload(E, out, nV, mem.count, origin);
  const toDQ = (X, off) => {
    for (let i = 0; i < NB; i++) {
      const j = i * 8,
        x = X[j],
        y = X[j + 1],
        z = X[j + 2],
        w = X[j + 3],
        a = X[j + 4],
        b = X[j + 5],
        c = X[j + 6],
        o = off + j;
      bones[o] = x;
      bones[o + 1] = y;
      bones[o + 2] = z;
      bones[o + 3] = w;
      bones[o + 4] = 0.5 * (a * w + b * z - c * y);
      bones[o + 5] = 0.5 * (-a * z + b * w + c * x);
      bones[o + 6] = 0.5 * (a * y - b * x + c * w);
      bones[o + 7] = -0.5 * (a * x + b * y + c * z);
    }
  };
  const st = {
    gain: 1,
    stats: {
      tris: allIdx.length / 3,
      scales: body.nScales,
      texPerM: Math.round(body.texPerM),
      lodTris: LOD.levels.map((l) => l.tris),
      lodMs: LOD.ms,
    },
  };
  st.look = (o) => {
    DL?.look(o);
    dev.queue.writeBuffer(R.c_look, 0, lookData(o));
  };
  st.look();
  st.caster = {
    name: 'dragon',
    wgsl: CASTER,
    bind: { c_out: out },
    draw(rp, f, view) {
      if (DL && DL.cast(rp, f, view)) return;
      rp.setIndexBuffer(cib, 'uint32');
      rp.drawIndexed(nI + (mem.liveIndex ?? mem.index.length));
    },
  };
  E.fine?.creature(body, mem, R, origin, baking);
  st.ready = async () => {
    const L = E.wgsl('light');
    st.stats.ownSpec = OWN(L);
    const bodyCode = E.fine ? E.fine.body(L + RESP(L) + BODY(skinCode, L)) : L + RESP(L) + BODY(skinCode, L);
    const [cs, bs, ms, hb] = await Promise.all([
      E.compute('skin', SKIN),
      E.surface('body', bodyCode, { cull: closed(body.meshes[0]) ? 'back' : 'none' }),
      E.surface('membrane', E.fine ? E.fine.membrane(L + RESP(L) + MEMB(M.n)) : L + RESP(L) + MEMB(M.n), {
        cull: 'none',
      }),
      baking,
    ]);
    await E.fine?.ready();
    R.c_hideA = hb.A;
    R.c_hideN = hb.N;
    if (DL) await DL.ready(L, E.fine?.used?.(bodyCode) ?? bodyCode, R, closed(body.meshes[0]) ? 'back' : 'none');
    const cb = cs.bind(R),
      bb = bs.bind(R),
      mb = ms.bind(R);
    await E.geo?.wings?.ready?.({ bs, ms, bb, mb, mib });
    await PU.ready();
    E.pass({
      stage: 'pre',
      name: 'skin',
      order: -10,
      run(enc) {
        const p = enc.beginComputePass({ label: 'creature/skin' });
        p.setPipeline(cs.pipe);
        p.setBindGroup(0, cb);
        p.dispatchWorkgroups(Math.ceil(nV / 64));
        PU.run(p);
        p.end();
      },
    });
    E.draw({
      stage: 'opaque',
      name: 'dragon',
      order: 10,
      draw(rp, f) {
        const lv = LOD.pick(f);
        rp.setPipeline(bs.pipe);
        rp.setBindGroup(0, bb);
        if (!DL || !DL.draw(rp, f, bs.pipe, bb, lv)) {
          rp.setIndexBuffer(lv.buf || cib, 'uint32');
          rp.drawIndexed(lv.n);
        }
        if (E.geo?.wings?.draw?.(rp, f, lv)) return;
        rp.setPipeline(ms.pipe);
        rp.setBindGroup(0, mb);
        rp.setIndexBuffer(mib, 'uint32');
        rp.drawIndexed(mem.liveIndex ?? mem.index.length);
      },
    });
    body = spars = tissue = pre = M = baking = null;
    for (const l of LOD.levels) l.idx = null;
  };
  const FB = new Float32Array(64),
    SQ = new Float32Array(NB * 24);
  for (let i = 0; i < NB * 2; i++) {
    SQ[i * 12] = SQ[i * 12 + 5] = SQ[i * 12 + 10] = 1;
  }
  dev.queue.writeBuffer(R.c_bones, NB * 80, SQ);
  st.upload = (X, Xp, ch, chp, cur, prev, pd, pdp, fc, fp, idc, idp) => {
    E.fine?.pose(X, ch, cur);
    DL?.upload(X, ch, cur);
    E.geo?.wings?.pose?.(X, ch, cur);
    FB.set(fc, 0);
    FB.set(fp, 32);
    dev.queue.writeBuffer(R.c_flesh, 0, FB);
    const same = cur === prev;
    SB.set(pd, 0);
    SB.set(pdp, 80);
    dev.queue.writeBuffer(R.c_soft, 0, SB);
    toDQ(X, 0);
    if (!same) toDQ(Xp, NB * 8);
    if (X.length >= NB * 20) {
      SQ.set(X.subarray(NB * 8, NB * 20), 0);
      SQ.set((same ? X : Xp).subarray(NB * 8, NB * 20), NB * 12);
      dev.queue.writeBuffer(R.c_bones, NB * 80, SQ);
    }
    U.set([
      origin[0],
      origin[1],
      origin[2],
      nV,
      ch[5],
      ch[6],
      ch[7],
      ch[4],
      chp[5],
      chp[6],
      chp[7],
      same ? -2 : chp[4],
      ch[15],
      ch[3],
      1,
      st.gain,
    ]);
    PU.send(cur, prev, mem.live ?? mem.count, idc, idp);
    dev.queue.writeBuffer(R.c_u, 0, U);
    dev.queue.writeBuffer(R.c_bones, 0, bones);
  };
  st.dispose = () => {
    for (const v of Object.values(R)) (v.t || v).destroy?.();
    for (const b of [mib, cib]) b.destroy();
    LOD.dispose();
    DL?.dispose();
    PU.dispose();
  };
  return st;
}
