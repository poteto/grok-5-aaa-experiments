import { LOD_WGSL } from '../shared.js';
import { NB } from '../../creature/skel.js';
import { buildDense } from './build.js';
import { lattice, slots, seamTris } from './dense.js';
import { POSED } from './poses.js';
import { makeCasters } from './caster.js';
import { OPT } from './opt.js';

export const DRAGON_LOD = {
  px: 0.5,
  shadowPx: 3,
  relief: OPT.relief,
  morph: 0.3,
  proj: 0.85,
  shadow: 0.7,
  cav: 0.4,
  slope: 1.0,
  fill: 1.1,
  carrier: 2,
  show: [0.0228, 0.0207],
  hold: 1.08,
  casterMin: 2,
  casterSun: 1.0,
  casterCon: 1.0,
  face: 1,
  neck: 1,
  tone: 1.4,
  form: 2.5,
  calm: 0.7,
  faceHold: 1.0,
  teeth: 1.0,
  toothGain: 1.45,
  eye: 1.25,
  crease: 1.3,
  wear: 1,
};
export const DRAGON_PARAMS = {
  'dragon.relief': { value: OPT.relief, min: 0, max: 3, label: 'dragon relief depth' },
  'dragon.face': { value: OPT.face ?? 1, min: 0, max: 2, label: 'dragon face' },
  'dragon.neck': { value: OPT.neck ?? 1, min: 0, max: 2, label: 'dragon neck creases' },
};

const MAXP = 16,
  NG = 16,
  ROW = 200,
  TILE = 5;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
const p16 = (a, b) => (h16(a) | (h16(b) << 16)) >>> 0;
const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
const p8 = (a, b, c, d) => (s8(a) | (s8(b) << 8) | (s8(c) << 16) | (s8(d) << 24)) >>> 0;

const LAT = lattice(4);
const UP = LAT.up.map((u, q) => u || [q, q]);

const UNI = `struct dl_U { sun: vec4f, key: vec4f, prm: vec4f, rng: vec4u, sh: vec4f, map: vec4f, fc: vec4f, fd: vec4f, part: array<vec4f, ${MAXP}>, gauge: array<vec4u, ${NG}> };
@in uniform dl_u: dl_U;
`;

const BIND = `@in ro dl_b: array<vec4u>;
fn dl_w(b: vec4u) -> vec3f { let w = unpack2x16unorm(b.w); return vec3f(w, max(1.0 - w.x - w.y, 0.0)); }
`;

const TILES = `@in ro dl_t: array<u32>;
const dl_IJ = array<vec2u, 15>(${LAT.pts.map(([i, j]) => `vec2u(${i}u, ${j}u)`).join(', ')});
fn dl_tile(t: u32) -> vec2u { return vec2u(t % ${ROW}u, t / ${ROW}u) * ${TILE}u; }
`;
const COMPUTE =
  UNI +
  BIND +
  /* wgsl */ `
@in ro c_out: array<vec4f>;
@in rw dl_o: array<vec4f>;
fn dl_rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn dl_hz(h: vec2u, i: u32) -> f32 {
  let w = select(h.x, h.y, i >= 4u); return f32((w >> ((i & 3u) * 8u)) & 255u) / 255.0 * 2.0;
}

fn dl_vis(h: vec2u, n: vec3f, L: vec3f, k: f32) -> f32 {
  let nl = dot(n, L); if (nl < -0.2) { return 1.0; }
  var t = vec3f(-n.z, 0.0, n.x); if (abs(n.y) >= 0.9) { t = vec3f(0.0, n.z, -n.y); } t = normalize(t);
  let b = cross(n, t); let lt = vec2f(dot(L, t), dot(L, b)); let tl = length(lt); if (tl < 1e-3) { return 1.0; }
  let a = (atan2(lt.y, lt.x) / 6.2831853 + 1.0) * 8.0; let i = u32(floor(a)) & 7u;
  let hz = mix(dl_hz(h, i), dl_hz(h, (i + 1u) & 7u), fract(a)) * k;
  let rise = max(nl, 0.05) / max(tl, 0.2);
  return 1.0 - sat((hz - rise) / (0.25 + 0.5 * rise));
}
fn dl_gauge(i: u32) -> f32 {
  let g = dl_u.gauge[i]; return distance(c_out[g.x * 4u].xyz, c_out[g.y * 4u].xyz) / bitcast<f32>(g.z);
}

fn dl_stretch(code: f32) -> f32 { let r = dl_gauge(u32(code + 0.5)); return 1.0 - smoothstep(0.9, 0.99, r); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let i = g.x + g.y * nw.x * 64u; if (i >= dl_u.rng.x) { return; }
  let b2 = dl_b[i * 3u + 2u];
  let S = dl_u.part[b2.z];
  if (S.x <= 0.0) { return; }
  let b0 = dl_b[i * 3u]; let b1 = dl_b[i * 3u + 1u];
  let w = dl_w(b0);
  let pa = c_out[b0.x * 4u]; let pb = c_out[b0.y * 4u]; let pc = c_out[b0.z * 4u];
  let qa = c_out[b0.x * 4u + 1u]; var qb = c_out[b0.y * 4u + 1u]; var qc = c_out[b0.z * 4u + 1u];
  if (dot(qa, qb) < 0.0) { qb = -qb; } if (dot(qa, qc) < 0.0) { qc = -qc; }
  let q = normalize(qa * w.x + qb * w.y + qc * w.z);
  let P = pa * w.x + pb * w.y + pc * w.z;
  let dn = unpack4x8snorm(b1.x); let n = normalize(dn.xyz);
  let hh = unpack2x16float(b1.y); let sg = unpack2x16float(b1.z);
  var k = dl_u.prm.x * S.x;
  if (dn.w > 0.0) { k *= mix(1.0, dl_stretch(sg.y), dn.w); }

  if (dn.w < 0.0) {
    let gq = dl_u.gauge[15];
    k *= smoothstep(0.08, 0.3, distance(c_out[gq.x * 4u].xyz, c_out[gq.y * 4u].xyz) - bitcast<f32>(gq.z));
  }
  let d = dl_rot(q, n) * (mix(hh.y, hh.x, S.z) * k + sg.x * S.x) * S.y;
  var vs = 1.0; var vk = 1.0;
  if ((b2.x | b2.y) != 0u) {
    let qi = vec4f(-q.xyz, q.w);
    vs = dl_vis(b2.xy, n, dl_rot(qi, dl_u.sun.xyz), k);
    vk = vs; if (dl_u.key.w > 0.0) { vk = dl_vis(b2.xy, n, dl_rot(qi, dl_u.key.xyz), k); }
  }
  let o = i * 4u;
  if (S.z <= 0.0 && (b2.w & 1u) == 1u) { dl_o[o + 2u].w = k; dl_o[o + 3u] = vec4f(0, 0, vs, vk); return; }
  let pp = c_out[b0.x * 4u + 2u].xyz * w.x + c_out[b0.y * 4u + 2u].xyz * w.y + c_out[b0.z * 4u + 2u].xyz * w.z;
  let fx = c_out[b0.x * 4u + 3u].xy * w.x + c_out[b0.y * 4u + 3u].xy * w.y + c_out[b0.z * 4u + 3u].xy * w.z;
  dl_o[o] = vec4f(P.xyz + d, P.w); dl_o[o + 1u] = q; dl_o[o + 2u] = vec4f(pp + d, k);
  dl_o[o + 3u] = vec4f(fx, vs, vk);
}`;

const FILL =
  UNI +
  TILES +
  /* wgsl */ `
@in ro dl_b: array<vec4u>;
@in ro dl_o: array<vec4f>;
@out tex dl_w1: rgba8unorm;
const dl_UP = array<vec2u, 15>(${UP.map(([a, b]) => `vec2u(${a}u, ${b}u)`).join(', ')});
fn dl_at(v: u32) -> vec4f {
  let x = dl_o[v * 4u + 3u]; return vec4f(x.z, x.w, dl_o[v * 4u + 2u].w * 0.25, f32(dl_b[v * 3u + 2u].w >> 8u) / 255.0);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let i = g.x + g.y * nw.x * 64u; let t = i >> 4u; let l = i & 15u; if (t >= dl_u.rng.y || l > 14u) { return; }
  let v = dl_t[i]; var c: vec4f;
  if (v != 0xffffffffu) { if (dl_u.part[dl_b[v * 3u + 2u].z].x <= 0.0) { return; } c = dl_at(v); }
  else {
    let a = dl_t[t * 16u + dl_UP[l].x]; if (dl_u.part[dl_b[a * 3u + 2u].z].x <= 0.0) { return; }
    c = 0.5 * (dl_at(a) + dl_at(dl_t[t * 16u + dl_UP[l].y]));
  }
  let ij = dl_IJ[l]; let o = dl_tile(t) + ij;
  textureStore(dl_w1, o, c);
  if (ij.x + ij.y == 4u && ij.x < 4u) { textureStore(dl_w1, o + vec2u(1u, 0u), c); }
}`;

const VS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> c_VO {
  var o: c_VO; let v = dl_t[vi]; let b0 = dl_b[v * 3u]; let w = dl_w(b0); let A = b0.x * 5u; let B = b0.y * 5u; let C = b0.z * 5u; let O = v * 4u;
  let p = dl_o[O]; let q = dl_o[O + 1u]; let pp = dl_o[O + 2u]; let x = dl_o[O + 3u];
  let t0 = c_att[A] * w.x + c_att[B] * w.y + c_att[C] * w.z; let t1 = c_att[A + 1u] * w.x + c_att[B + 1u] * w.y + c_att[C + 1u] * w.z;
  o.pos = toClip(p.xyz); o.p = p.xyz; o.c0 = o.pos; o.c1 = F.pvp * vec4f(pp.xyz - F.eye.xyz, 1.0);
  o.rr = vec4f(t0.xyz, p.w); o.rn = t1.xyz; o.kind = c_att[A + 2u].w;
  o.a3 = vec4f(t0.w, t1.w, x.xy);
  o.a0 = c_att[A + 2u] * w.x + c_att[B + 2u] * w.y + c_att[C + 2u] * w.z;
  o.a1 = c_att[A + 3u] * w.x + c_att[B + 3u] * w.y + c_att[C + 3u] * w.z;
  o.a2 = c_att[A + 4u] * w.x + c_att[B + 4u] * w.y + c_att[C + 4u] * w.z;
  if (o.kind < 0.5) { o.a2.z = c_att[A + 4u].z; }
  o.ex = c_rot(q, vec3f(1, 0, 0)); o.ey = c_rot(q, vec3f(0, 1, 0)); o.ez = c_rot(q, vec3f(0, 0, 1));
  let S = dl_u.part[dl_b[v * 3u + 2u].z];
  let lk = floor(S.w / 256.0); let sw = S.w - lk * 256.0;
  o.dl0 = vec4f((vec2f(dl_tile(vi >> 4u) + dl_IJ[vi & 15u]) + 0.5) * dl_u.map.xy, floor(sw / 4.0) / 8.0, sw - 4.0 * floor(sw / 4.0));
  o.dl1 = vec4f(lk, bitcast<f32>(dl_b[v * 3u + 1u].w), 0, 0);
  return o;
}`;

const PLAIN = (hasKey) => /* wgsl */ `
fn dl_plain(p: vec3f, n: vec3f, vis: f32, cav: f32, lv: f32, mode: f32) -> vec3f {
  let v = normalize(F.eye.xyz - p);
  if (mode > 1.5) { return lodColor(lv) * (0.55 + 0.45 * sat(dot(n, v))); }
  let L = ${hasKey ? 'select(SUN, l_u.kl0.xyz, l_u.kl3.w > 0.0)' : 'SUN'};
  let d = sat(dot(n, L)) * vis; let amb = 0.10 + 0.08 * n.y;
  return vec3f(0.5, 0.48, 0.46) * (amb * (1.0 + 0.5 * min(cav, 0.0)) + 0.9 * d) * dl_u.sun.w;
}`;

function edit(src, list) {
  for (const [a, b] of list) {
    if (src.split(a).length !== 2) throw new Error('lod-dragon: shader anchor missing: ' + a.slice(0, 50));
    src = src.replace(a, () => b);
  }
  return src;
}

const LOOK = /* wgsl */ `
var<private> dl_lip: f32; var<private> dl_on: f32;
fn dl_s(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn dl_look(m: HideM, look: f32, on: f32, calm: f32, tone: f32, a1: vec4f, a2: vec4f) -> HideM {
  var k = m;
  if (look < 1.5) {

    let c = calm * on * dl_u.fc.z;
    k.dn *= 1.0 - c; k.rk *= 1.0 - c; k.occ = mix(k.occ, 0.95, c * 0.7); k.shadow = mix(k.shadow, 1.0, c * 0.7);
    k.glint *= 1.0 - c;
    k.glint *= 1.0 - sat(-tone) * 0.8;
  } else if (look > 2.5 && look < 3.5) {

    let t = sat(a1.x); let ex = a1.y; let big = dl_s(0.19, 0.26, g_x.y); let low = step(0.0, a2.y);
    let w = on * dl_u.fd.x;
    let crown = dl_s(0.4, 0.65, t) * (0.6 + 0.4 * dl_s(-0.4, 0.7, ex));
    let lift = w * crown * (mix(0.6, 1.0, big) + 0.4 * low);
    let l = max(luma(k.alb), 1e-3);

    k.alb *= mix(1.0, clamp(0.5 / l, 1.15, 2.4), sat(lift));
    k.alb = mix(k.alb, k.alb * vec3f(1.0, 1.03, 1.08), sat(lift));
    k.fillK *= 1.0 + 0.8 * lift; k.sunK *= 1.0 + 0.3 * lift; k.macroOcc = mix(k.macroOcc, 1.0, sat(lift));
  } else if (look > 3.5 && look < 4.5) {

    let w = on * dl_u.fd.w * dl_s(0.5, 0.85, a1.x + 0.06 * sin(a1.w * 3.0 + a1.y * 2.0));
    k.dn *= 1.0 - 0.6 * w; k.rough = mix(k.rough, 0.4, w); k.spec = mix(k.spec, max(k.spec, 0.8), w);
    k.crown = mix(k.crown, 0.8, w);
    k.shadow = mix(k.shadow, 1.0, w * 0.7); k.occ = mix(k.occ, 1.0, w * 0.6);
    k.alb = mix(k.alb, k.alb * 1.06 + vec3f(0.004, 0.003, 0.002), w);
  } else if (look > 4.5) {
    k.alb *= mix(1.0, dl_u.fd.y, on);
  }
  return k;
}
`;

function denseShader(code, hasKey) {
  const vs = /@vertex fn vs\(@builtin\(vertex_index\) vi: u32\) -> c_VO \{[^]*?return o;\n\}/.exec(code);
  if (!vs) throw new Error('lod-dragon: vertex shader not found');
  let s = code.replace(vs[0], () => VS.trim());
  const own = s.includes('return surfaceOut(c, m.ao, clipMotion(i.c0, i.c1), w.id, m.n, m.albedo, res.a);');
  const E = [
    ['@location(12) a3: vec4f };', '@location(12) a3: vec4f, @location(13) dl0: vec4f, @location(14) dl1: vec4f };'],
    [
      '@in ro c_att: array<vec4f>;',
      '@in ro c_att: array<vec4f>;\n' +
        UNI +
        BIND +
        TILES +
        '@in ro dl_o: array<vec4f>;\n@in tex dl_m0; @in tex dl_m1; @in smp sLin;\n' +
        LOD_WGSL +
        PLAIN(hasKey),
    ],
    [
      'let q = mat3x3f(i.ex, i.ey, i.ez); let rn = normalize(i.rn);',
      `let q = mat3x3f(i.ex, i.ey, i.ez); let dl_r0 = normalize(i.rn);
  let dl_a = (textureSampleLevel(dl_m0, sLin, i.dl0.xy, 0.0) * 255.0 - 128.0) / 127.0; let dl_c = textureSampleLevel(dl_m1, sLin, i.dl0.xy, 0.0);
  let dl_k = dl_c.z * 4.0 * i.dl0.z; let dl_cv = clamp(dl_a.w * dl_k, -1.5, 1.5); let dl_lk = i.dl1.x;
  let rn = normalize(dl_r0 + dl_a.xyz * 1.4 * dl_k * dl_u.prm.w);
  dl_on = select(0.0, sat(dl_k), dl_lk > 0.5 && dl_lk < 1.5); dl_lip = 0.03 * dl_on;`,
    ],
    [
      'let k = hideMat(i.rr.xyz, rn,',
      'let dl_hol = sat(-dl_cv); let dl_cr = sat(dl_cv);\n  if (dl_u.prm.z > 0.5 && dl_u.prm.z < 2.5) { let gn = normalize(q * rn); return surfaceOut(dl_plain(i.p, gn, mix(1.0, dl_c.y, dl_u.prm.y) * select(1.0, 1.0 - 0.5 * dl_hol, dl_lk > 0.5 && dl_lk < 1.5), dl_cv, i.dl0.w, dl_u.prm.z), 1.0, clipMotion(i.c0, i.c1), 3.0, gn, vec3f(0.5), 1.0); }\n  var k = hideMat(i.rr.xyz, dl_r0,',
    ],
    [
      'let g = normalize(q * rn);',
      `if (dl_lk > 0.5) { k = dl_look(k, dl_lk, sat(dl_c.z * 4.0), i.dl1.y, dl_cv, i.a1, i.a2); }
  k.shadow *= mix(1.0, dl_c.x, dl_u.prm.y);
  k.occ *= 1.0 - dl_u.sh.x * dl_hol;
  let g = normalize(q * rn);
  //
  let dl_g0 = normalize(q * dl_r0);
  let dl_L = normalize(${hasKey ? 'select(SUN, l_u.kl0.xyz, l_u.kl3.w > 0.0)' : 'SUN'} + vec3f(0, 0.3, 0));
  let dl_dl = dot(g, dl_L) - dot(dl_g0, dl_L);
  let dl_sh = mix(1.0, 0.55 + 0.45 * dl_c.y, dl_u.prm.y);
  var dl_gain = clamp(1.0 + dl_u.sh.y * dl_dl, 0.55, 1.6) * (1.0 - 0.2 * dl_hol + 0.14 * dl_cr) * dl_sh * mix(1.0, dl_u.map.z, sat(dl_c.z * 4.0) * dl_c.w);
  if (dl_lk > 0.5 && dl_lk < 1.5) {
    //
    //
    let up = g.y - dl_g0.y; let sd = dot(g, SUN) - dot(dl_g0, SUN);
    let l0 = dl_u.fc.y * (sd + 0.7 * up); let lit = select(max(l0, -1.3), 0.85 * (1.0 - exp(-l0 / 0.85)), l0 > 0.0);
    dl_gain = exp2(lit + dl_u.fc.x * dl_cv) * mix(1.0, 0.8 + 0.2 * dl_c.x, dl_u.prm.y) * mix(1.0, dl_u.fc.w, sat(dl_c.z * 4.0) * dl_c.w);
  } else if (dl_lk > 1.5 && dl_lk < 2.5) {
    dl_gain = exp2(clamp(1.3 * (dot(g, SUN) - dot(dl_g0, SUN) + 0.6 * dl_dl + 0.4 * (g.y - dl_g0.y)), -0.75, 0.6) + dl_u.fd.z * dl_cv) * mix(1.0, 1.1, sat(dl_c.z * 4.0) * dl_c.w);
  } else if (dl_lk > 2.5 && dl_lk < 3.5) { dl_gain = mix(1.0, dl_u.map.w * select(1.0, 1.15, i.a2.y > 0.0), sat(dl_c.z * 4.0) * dl_u.fd.x * dl_s(0.4, 0.7, i.a1.x) * mix(0.6, 1.0, max(dl_s(0.19, 0.26, i.a3.y), step(0.0, i.a2.y)))); } else if (dl_lk > 4.5) { dl_gain = 1.0 - 0.55 * sat(-dl_cv); }`,
    ],
  ];
  s = edit(s, E);
  s = s.replace('@fragment fn fs(i: c_VO)', () => LOOK + '@fragment fn fs(i: c_VO)');
  s = s.replace('let dy = r.y - lipY(r.z)', 'let dy = r.y - lipY(r.z) - dl_lip');
  s = s.replace(
    'let sock = fcG(ld, 0.12, 0.07) * near * mix(0.15, 1.0, fcS(-0.08, 0.1, fe.y))',
    'let sock = fcG(ld, 0.12, 0.07) * near * mix(1.0, 0.6, dl_on) * mix(0.15, 1.0, fcS(-0.08, 0.1, fe.y))',
  );
  s = s.replace(
    'let marg = (1.0 - smoothstep(wd * 0.5, wd * 1.5, ld)) * near;',
    'let marg = (1.0 - smoothstep(wd * 0.5, wd * 1.5, ld)) * near * mix(1.0, mix(0.55, 0.85, fcS(-0.03, 0.03, fe.y)), dl_on);',
  );
  if (own)
    s = edit(s, [
      [
        'return surfaceOut(c, m.ao,',
        `c *= dl_gain; if (dl_u.prm.z > 2.5) { c = vec3f(dl_c.x, dl_c.y, 0.5 + 0.5 * dl_cv) * 0.5; }\n  return surfaceOut(c, m.ao,`,
      ],
    ]);
  return s;
}
const E_HEAD = `@in ro c_out: array<vec4f>; @in ro c_att: array<vec4f>;
fn dl_rot2(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
`;
function plainShader(hasKey) {
  return (
    E_HEAD +
    UNI +
    LOD_WGSL +
    PLAIN(hasKey) +
    /* wgsl */ `
struct dl_PO {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c0: vec4f,
  @location(3) c1: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> dl_PO {
  var o: dl_PO; let p = c_out[vi * 4u].xyz; o.pos = toClip(p); o.p = p; o.c0 = o.pos;
  o.c1 = F.pvp * vec4f(c_out[vi * 4u + 2u].xyz - F.eye.xyz, 1.0);
  o.n = dl_rot2(c_out[vi * 4u + 1u], c_att[vi * 5u + 1u].xyz); return o; }
@fragment fn fs(i: dl_PO) -> SurfaceOut { let n = normalize(i.n); return surfaceOut(dl_plain(i.p, n, 1.0, 0.0, dl_u.sh.w, dl_u.prm.z), 1.0, clipMotion(i.c0, i.c1), 3.0, n, vec3f(0.5), 1.0); }`
  );
}

export function createDragonLod(E, body, M, LOD, origin, mem, prePack) {
  if (!E.lod || !E.device || !body?.bake?.A || !body.meshes?.[1]) return null;
  const t0 = performance.now();
  const carrier = LOD.levels[Math.min(DRAGON_LOD.carrier, LOD.levels.length - 1)];
  const g = E.g,
    dev = E.device;
  let bytes = 0;
  const bufs = [];
  const sb = (size, data, extra) => {
    const b = g.sbo(size, data, extra);
    bytes += size;
    bufs.push(b);
    return b;
  };
  let gbAll = null;
  let n,
    nT,
    MW,
    MH,
    nt,
    parts,
    gauges,
    gape,
    R0,
    source,
    dl_b,
    dl_o,
    dl_t,
    dl_m0,
    dl_m1,
    ib,
    casterPieces = null;
  if (prePack) {
    if (prePack.empty) {
      E.lod.register('dragon', {
        px: DRAGON_LOD.px,
        stats: () => ({
          active: false,
          sourceTris: 0,
          tris: 0,
          shadowTris: 0,
          levels: [],
          memMB: 0,
          loadMs: 0,
          overflow: 0,
        }),
      });
      return null;
    }
    ({ n, nT, MW, MH, nt, parts, gauges, gape, R0, source, casterPieces } = prePack);
    gbAll = prePack.ibData;
    dl_b = sb(prePack.bb.byteLength, prePack.bb);
    dl_o = sb(n * 64);
    dl_t = sb(prePack.tiles.byteLength, prePack.tiles);
    dl_m0 = g.upload(MW, MH, prePack.map0, 'rgba8unorm');
    dl_m1 = g.tex(MW, MH, 'rgba8unorm');
    bytes += MW * MH * 8;
    bufs.push(dl_m0, dl_m1);
    ib = g.buf(prePack.ibData.byteLength, GPUBufferUsage.INDEX, prePack.ibData);
    bytes += prePack.ibData.byteLength;
    bufs.push(ib);
  } else {
    let B;
    try {
      if (!carrier.idx) throw new Error('the hide has no coarser levels to build on');
      B = buildDense(body, M, { carrier: carrier.idx, off: OPT.off, sides: OPT.both ? 'both' : 'right' });
    } catch (e) {
      console.warn('lod-dragon: off:', e.message);
      E.lod.register('dragon', {
        px: DRAGON_LOD.px,
        stats: () => ({
          active: false,
          error: e.message,
          sourceTris: 0,
          tris: 0,
          shadowTris: 0,
          levels: [],
          memMB: 0,
          loadMs: 0,
          overflow: 0,
        }),
      });
      return null;
    }
    let D, partOf;
    ({ D, parts, partOf, gauges, gape } = B);
    n = D.n;
    if (!n || parts.length > MAXP) {
      E.lod.register('dragon', {
        px: DRAGON_LOD.px,
        stats: () => ({
          active: false,
          sourceTris: 0,
          tris: 0,
          shadowTris: 0,
          levels: [],
          memMB: 0,
          loadMs: 0,
          overflow: 0,
        }),
      });
      return null;
    }
    const bb = new Uint32Array(n * 12);
    for (const p of parts)
      for (let v = p.S.first; v < p.S.first + p.S.count; v++) {
        const o = v * 12,
          i = v * 3;
        bb[o] = D.par[i];
        bb[o + 1] = D.par[i + 1];
        bb[o + 2] = D.par[i + 2];
        bb[o + 3] = (Math.round(D.w[i] * 65535) | (Math.round(D.w[i + 1] * 65535) << 16)) >>> 0;
        bb[o + 4] = p8(D.nrm[i], D.nrm[i + 1], D.nrm[i + 2], D.cv[v * 2 + 1]);
        bb[o + 5] = p16(D.h[v * 2], D.h[v * 2 + 1]);
        bb[o + 6] = p16(D.s[v], D.ga[v]);
        F32[0] = D.tn[v * 2 + 1];
        bb[o + 7] = U32[0];
        bb[o + 8] = D.hz[v * 2];
        bb[o + 9] = D.hz[v * 2 + 1];
        bb[o + 10] = p.id;
      }
    for (const p of parts) {
      p.sl = slots(p.S);
      if (p.cap) continue;
      for (let t = 0; t < p.S.ntri; t++) for (let q = 0; q < 15; q++) if (LAT.up[q]) bb[p.sl[t * 15 + q] * 12 + 11] = 1;
    }
    for (let v = 0; v < n; v++) {
      const c = Math.min(
        1,
        Math.abs(D.cv[v * 2]) * 4 +
          Math.hypot(D.sl[v * 3], D.sl[v * 3 + 1], D.sl[v * 3 + 2]) * 4 +
          Math.abs(D.h[v * 2]) * 100,
      );
      bb[v * 12 + 11] |= Math.round(c * 255) << 8;
    }
    dl_b = sb(bb.byteLength, bb);
    dl_o = sb(n * 64);
    nT = 0;
    for (const p of parts) {
      p.t0 = nT;
      nT += p.S.ntri;
    }
    MW = ROW * TILE;
    MH = Math.ceil(nT / ROW) * TILE;
    const map0 = new Uint8Array(MW * MH * 4).fill(128),
      tiles = new Uint32Array(nT * 16);
    const raw = (v, k) => (k < 3 ? D.sl[v * 3 + k] / 1.4 : D.cv[v * 2]);
    for (const p of parts)
      for (let t = 0; t < p.S.ntri; t++) {
        const T = p.t0 + t,
          ox = (T % ROW) * TILE,
          oy = Math.floor(T / ROW) * TILE,
          S = p.sl.subarray(t * 15, t * 15 + 15);
        const val = (i, j, k) => {
          const q = LAT.id[j][i];
          return S[q] >= 0 ? raw(S[q], k) : 0.5 * (raw(S[UP[q][0]], k) + raw(S[UP[q][1]], k));
        };
        for (let q = 0; q < 15; q++) tiles[T * 16 + q] = S[q] >>> 0;
        for (let j = 0; j <= 4; j++)
          for (let i = 0; i <= 4; i++) {
            if (i + j > 5) continue;
            const o = ((oy + j) * MW + ox + i) * 4;
            for (let k = 0; k < 4; k++) {
              const x = i + j <= 4 ? val(i, j, k) : val(i - 1, j, k) + val(i, j - 1, k) - val(i - 1, j - 1, k);
              map0[o + k] = 128 + Math.round(Math.max(-1, Math.min(1, x)) * 127);
            }
          }
      }
    dl_t = sb(tiles.byteLength, tiles);
    dl_m0 = g.upload(MW, MH, map0, 'rgba8unorm');
    dl_m1 = g.tex(MW, MH, 'rgba8unorm');
    bytes += MW * MH * 8;
    bufs.push(dl_m0, dl_m1);
    const I = B.I,
      LV = [LAT.t0, LAT.t1, LAT.t2];
    nt = I.length / 3;
    const all = new Uint32Array(I.length + nT * (48 + 12 + 3));
    let at = 0;
    const put = (A) => {
      const r = { first: at, n: A.length };
      all.set(A, at);
      at += A.length;
      return r;
    };
    const rest = [];
    const coarse = parts.map(() => []);
    for (let t = 0; t < nt; t++) (partOf[t] < 0 ? rest : coarse[partOf[t]]).push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    R0 = put(rest);
    source = rest.length / 3;
    for (const p of parts) {
      p.r = LV.map((L0, l) => {
        if (l < (p.cap || 0)) return null;
        const r = { first: at, n: 0 };
        for (let t = 0; t < p.S.ntri; t++) {
          const L = p.seam[t] ? seamTris(1 << l, p.seam[t]) : L0;
          for (let q = 0; q < L.length; q++) all[at++] = (p.t0 + t) * 16 + L[q];
        }
        r.n = at - r.first;
        return r;
      });
      p.rc = put(coarse[p.id]);
      p.dense = p.r[p.cap || 0].n / 3;
      source += p.dense;
      const pk = POSED[p.name] || [DRAGON_LOD.proj, DRAGON_LOD.proj],
        e2 = p.err.e2b * pk[1];
      p.e = [0, Math.min(e2, p.err.e1b * pk[0]), e2];
      p.lv = 3;
      p.w = [0, 0, 0];
      p.S = { first: p.S.first, count: p.S.count };
      p.sl = p.seam = null;
      p.tris = p.tris.length;
    }
    ib = g.buf(at * 4, GPUBufferUsage.INDEX, all.subarray(0, at));
    gbAll = all;
    bytes += at * 4;
    bufs.push(ib);
  }
  const U0 = 32,
    G0 = U0 + MAXP * 4,
    U = new Float32Array(G0 + NG * 4),
    UU = new Uint32Array(U.buffer),
    dl_u = g.ubo(U.byteLength);
  bufs.push(dl_u);
  gauges.forEach((q, i) => {
    UU[G0 + i * 4] = q.a;
    UU[G0 + i * 4 + 1] = q.b;
    U[G0 + i * 4 + 2] = q.len;
  });
  if (gape) {
    const o = G0 + 15 * 4;
    UU[o] = gape.a;
    UU[o + 1] = gape.b;
    U[o + 2] = gape.len;
  }
  const sun = E.lightConfig?.sun || [0, 1, 0];
  let casters = null;
  if (!OPT.off.includes('casters'))
    try {
      casters = makeCasters(E, body, M, LOD, mem, DRAGON_LOD, casterPieces);
      if (casters) bytes += casters.bytes;
    } catch (e) {
      console.warn('lod-dragon: stock casters:', e.message);
    }
  const memTris = mem ? mem.index.length / 3 : 0,
    fullTris = M.idx.length / 3 + memTris;
  const live = { relief: null, mode: 0, off: false, force: -1, px: 0 };
  const st = {
    active: true,
    sourceTris: source + memTris,
    tris: nt + memTris,
    shadowTris: fullTris,
    levels: [0, 0, 0, 0, 0, 0, 0],
    clusters: 0,
    memMB: +(bytes / 1048576).toFixed(1),
    loadMs: 0,
    overflow: 0,
    relief: DRAGON_LOD.relief,
    casters: casters ? 'coarse' : 'stock',
    parts: {},
  };
  let X = null,
    shut = false,
    ready = false,
    any = false,
    mode = 0,
    cs,
    fs,
    ds,
    ps,
    cb,
    fb,
    db,
    pb,
    keyf = null,
    pass = null,
    castK = 1;
  const api = { parts, stats: st, live, cfg: DRAGON_LOD, casters };
  api.hook = { R0, any: () => ready && any };
  if (E.geo?.body && !prePack?.geoBody) {
    api.hook.rest = gbAll.slice(R0.first, R0.first + R0.n);
    const tk = [];
    for (const p of parts) for (let i = 0; i < p.rc.n; i++) tk.push(gbAll[p.rc.first + i]);
    api.hook.taken = Uint32Array.from(tk);
    const th = parts.find((p) => p.name === 'throat');
    api.hook.soft = th ? gbAll.slice(th.rc.first, th.rc.first + th.rc.n) : [];
  }
  gbAll = null;
  const knob = (nm) => {
    const v = live[nm] ?? E.ctx?.params?.values?.['dragon.' + nm] ?? OPT[nm] ?? DRAGON_LOD[nm];
    return Math.min(2, Math.max(0, +v || 0));
  };
  const relief = () => {
    const v = live.relief ?? E.ctx?.params?.values?.['dragon.relief'] ?? DRAGON_LOD.relief;
    return Math.max(0, +v || 0);
  };
  function select(f) {
    any = false;
    mode = 0;
    st.shadowTris = 0;
    const cam = f?.cam;
    if (!cam || !X) return;
    const tau = live.px > 0 ? live.px : E.lod.px('dragon', f),
      k = E.lod.k(f),
      rel = relief(),
      face = knob('face'),
      neck = knob('neck');
    mode = live.mode || (E.lod.debug('dragon') ? 2 : 0);
    const e = cam.eye,
      fw = cam.f,
      rl = Math.hypot(cam.r[0], cam.r[1], cam.r[2]),
      ul = Math.hypot(cam.u[0], cam.u[1], cam.u[2]);
    const lv = st.levels;
    lv.fill(0);
    st.clusters = 0;
    st.relief = rel;
    const sc = Math.min(1, rel),
      m = 1 / (1 - DRAGON_LOD.morph);
    castK = E.lod.shadowPx ? Math.min(1, E.lod.shadowPx('dragon', f) / DRAGON_LOD.shadowPx) : 1;
    for (const p of parts) {
      let dmin = 1e9,
        vis = false;
      for (const q of p.probes) {
        let x, y, z;
        {
          const j = q.b * 8;
          x = q.x;
          y = q.y;
          z = q.z;
          if (X.length >= NB * 20) {
            const s = NB * 8 + q.b * 12;
            const a = X[s] * x + X[s + 1] * y + X[s + 2] * z + X[s + 3],
              b = X[s + 4] * x + X[s + 5] * y + X[s + 6] * z + X[s + 7],
              c = X[s + 8] * x + X[s + 9] * y + X[s + 10] * z + X[s + 11];
            x = a;
            y = b;
            z = c;
          }
          const qx = X[j],
            qy = X[j + 1],
            qz = X[j + 2],
            qw = X[j + 3],
            tx = 2 * (qy * z - qz * y),
            ty = 2 * (qz * x - qx * z),
            tz = 2 * (qx * y - qy * x);
          x += qw * tx + qy * tz - qz * ty + X[j + 4] + origin[0];
          y += qw * ty + qz * tx - qx * tz + X[j + 5] + origin[1];
          z += qw * tz + qx * ty - qy * tx + X[j + 6] + origin[2];
        }
        x -= e[0];
        y -= e[1];
        z -= e[2];
        const d = x * fw[0] + y * fw[1] + z * fw[2];
        const sx = (x * cam.r[0] + y * cam.r[1] + z * cam.r[2]) / rl,
          sy = (x * cam.u[0] + y * cam.u[1] + z * cam.u[2]) / ul;
        if (d > -1 && Math.abs(sx) < d * cam.tx + 0.8 && Math.abs(sy) < d * cam.ty + 0.8) vis = true;
        if (d < dmin) dmin = d;
      }
      const d = Math.max(dmin, 0.5),
        T = tau * p.bias,
        ppm = k / d;
      let w0 = 0,
        w1 = 0,
        w2 = 0;
      const sw = p.look === 2 ? neck : p.look === 1 || p.look === 3 || p.look === 5 ? face : 1;
      if (!live.off && vis && sc > 0 && sw > 0) {
        w0 = ss(
          DRAGON_LOD.show[0],
          DRAGON_LOD.show[1],
          ((p.far || 1) / ppm) * ((f.T?.outH || E.T?.outH || f.height) / 1080),
        );
        w1 = ss(1, m, (p.e[2] * sc * ppm) / T);
        w2 = p.cap ? 0 : Math.min(w1, ss(1, m, (p.e[1] * sc * ppm) / T));
        if (live.force >= 0) {
          w0 = live.force < 3 ? 1 : 0;
          w1 = live.force < 2 ? 1 : 0;
          w2 = live.force < 1 && !p.cap ? 1 : 0;
        }
      }
      p.lv = w0 <= 0 ? 3 : w2 > 0 ? 0 : w1 > 0 ? 1 : 2;
      p.w[0] = w0;
      p.w[1] = w1;
      p.w[2] = w2;
      p.ppm = ppm;
      const o = U0 + p.id * 4;
      U[o] = w0;
      U[o + 1] = w1;
      U[o + 2] = w2;
      U[o + 3] = Math.min(p.lv, 3) + 4 * Math.round((p.shade || 1) * 8 * sw) + 256 * (p.look || 0);
      if (p.lv < 3) {
        any = true;
        st.clusters++;
        lv[p.lv] += p.r[p.lv].n / 3;
      } else lv[3] += p.rc.n / 3;
    }
    lv[3] += R0.n / 3 + memTris;
    st.tris = lv[0] + lv[1] + lv[2] + lv[3];
    let key = null;
    if (keyf && any) {
      const K = {};
      keyf(f, (nm, a, b, c, d) => {
        K[nm] = [a, b, c, d];
      });
      if (K.kl3 && K.kl3[3] > 0) key = K.kl0;
    }
    U[0] = sun[0];
    U[1] = sun[1];
    U[2] = sun[2];
    U[3] = live.clayGain || 1;
    if (key) {
      U[4] = key[0];
      U[5] = key[1];
      U[6] = key[2];
      U[7] = 1;
    } else U[7] = 0;
    U[8] = rel;
    U[9] = DRAGON_LOD.shadow;
    U[10] = mode;
    U[11] = DRAGON_LOD.slope;
    UU[12] = n;
    UU[13] = nT;
    U[16] = DRAGON_LOD.cav;
    U[17] = DRAGON_LOD.fill;
    U[19] = 3 + Math.max(0, LOD.levels.indexOf(any ? carrier : LOD.pick(f)) - DRAGON_LOD.carrier);
    U[20] = 1 / MW;
    U[21] = 1 / MH;
    U[22] = DRAGON_LOD.hold;
    U[23] = DRAGON_LOD.toothGain;
    const C = DRAGON_LOD;
    U[24] = C.tone;
    U[25] = C.form;
    U[26] = C.calm;
    U[27] = C.faceHold;
    U[28] = C.teeth;
    U[29] = C.eye;
    U[30] = C.crease;
    U[31] = C.wear;
    if (any || mode) dev.queue.writeBuffer(dl_u, 0, U);
  }
  api.upload = (Xf, ch) => {
    X = Xf;
    shut = !!ch && ch[3] > 0.1;
  };
  api.look = (o = {}) => {
    live.relief = o.dlRelief ?? null;
    live.face = o.dlFace ?? null;
    live.neck = o.dlNeck ?? null;
    live.mode = o.dlMode || 0;
    live.off = !!o.dlOff;
    live.force = o.dlForce ?? -1;
    live.px = o.dlPx || 0;
    live.clayGain = o.dlClay;
    live.stockCast = !!o.dlStockCast;
    if (o.dlCfg) Object.assign(DRAGON_LOD, o.dlCfg);
  };
  let loadMs = performance.now() - t0;
  api.ready = async (L, code, R, cull) => {
    const t1 = performance.now();
    const hasKey = /kl0: vec4f/.test(L);
    try {
      if (hasKey) {
        try {
          const K = await import('../../light/keylight.js');
          keyf = K.makeKeylight(E, sun, E.lightConfig.sunColor || [1, 1, 1]);
        } catch {
          keyf = null;
        }
      }
      [cs, fs, ds, ps] = await Promise.all([
        E.compute('lod-dragon/place', COMPUTE),
        E.compute('lod-dragon/fill', FILL),
        E.surface(
          'lod-dragon/body',
          api.hook.shade ? api.hook.shade(denseShader(code, hasKey)) : denseShader(code, hasKey),
          { cull },
        ),
        E.surface('lod-dragon/plain', L + plainShader(hasKey), { cull }),
      ]);
      const map = { ...R, ...api.hook.bind, dl_b, dl_o, dl_u, dl_t, dl_m0, dl_m1, dl_w1: dl_m1 };
      cb = cs.bind(map);
      fb = fs.bind(map);
      db = ds.bind(map);
      pb = ps.bind(map);
    } catch (e) {
      console.warn('lod-dragon: off:', e.message);
      st.active = false;
      st.error = e.message;
      E.ctx?.warn?.('lod-dragon: ' + e.message);
      return;
    }
    const run = (c, s, b, cnt) => {
      c.setPipeline(s.pipe);
      c.setBindGroup(0, b);
      const wg = Math.ceil(cnt / 64),
        x = Math.min(wg, 32768);
      c.dispatchWorkgroups(x, Math.ceil(wg / x));
    };
    U[U0] = 1;
    UU[12] = Math.min(n, 64);
    UU[13] = Math.min(nT, 4);
    dev.queue.writeBuffer(dl_u, 0, U);
    g.run((enc) => {
      const c = enc.beginComputePass({ label: 'lod-dragon/warm' });
      run(c, cs, cb, UU[12]);
      run(c, fs, fb, UU[13] * 16);
      c.end();
    });
    pass = E.pass({
      stage: 'pre',
      name: 'lod-dragon/place',
      order: -8,
      run(enc, f) {
        if (!ready) return;
        select(f);
        if (!any) return;
        const c = enc.beginComputePass({ label: 'lod-dragon/place' });
        run(c, cs, cb, UU[12]);
        run(c, fs, fb, UU[13] * 16);
        c.end();
      },
    });
    ready = true;
    loadMs += performance.now() - t1;
    st.loadMs = Math.round(loadMs);
    for (const p of parts)
      st.parts[p.name] = { coarse: p.tris, dense: p.dense, errCm: p.e.map((v) => +(v * 100).toFixed(2)) };
  };
  api.draw = (rp, f, stockPipe, stockBind, lv) => {
    if (!ready) return false;
    if (!any) {
      const i = Math.max(0, LOD.levels.indexOf(lv) - DRAGON_LOD.carrier);
      st.levels.fill(0);
      st.levels[3 + i] = lv.n / 3 + memTris;
      st.tris = lv.n / 3 + memTris;
      if (!mode || mode > 2) return false;
      rp.setPipeline(ps.pipe);
      rp.setBindGroup(0, pb);
      return false;
    }
    rp.setIndexBuffer(ib, 'uint32');
    if (mode === 1 || mode === 2) {
      rp.setPipeline(ps.pipe);
      rp.setBindGroup(0, pb);
    } else {
      rp.setPipeline(stockPipe);
      rp.setBindGroup(0, stockBind);
    }
    if (!api.hook.skip) rp.drawIndexed(R0.n, 1, R0.first);
    for (const p of parts) if (p.lv === 3) rp.drawIndexed(p.rc.n, 1, p.rc.first);
    rp.setPipeline(ds.pipe);
    rp.setBindGroup(0, db);
    for (const p of parts) if (p.lv < 3) rp.drawIndexed(p.r[p.lv].n, 1, p.r[p.lv].first);
    return true;
  };
  api.cast = (rp, f, view) => {
    if (!ready) return false;
    if (!casters || live.off || live.stockCast || !view) {
      st.shadowTris += fullTris;
      return false;
    }
    st.shadowTris += casters.draw(rp, view, shut, castK);
    return true;
  };
  api.dispose = () => {
    ready = false;
    if (pass) pass.enabled = false;
    casters?.dispose();
    bufs.forEach((b) => b.destroy());
  };
  E.lod.register('dragon', {
    px: DRAGON_LOD.px,
    shading: 'map',
    shadowPx: DRAGON_LOD.shadowPx,
    setPx: OPT.px,
    debug: OPT.debug,
    stats: () => ({
      ...st,
      levels: st.levels.slice(),
      now: Object.fromEntries(parts.map((p) => [p.name, p.lv + ':' + (p.ppm ? (100 / p.ppm).toFixed(2) : '-')])),
    }),
  });
  return api;
}
