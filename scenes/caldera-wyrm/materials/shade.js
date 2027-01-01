import { PALETTE, RULES } from './palette.js';
import LOOK from './look.js';
import { debrisWgsl, grainWgsl } from '../world/basalt-look.js';
import { geoWgsl } from './geo.js';

const fx = (x) => (+x).toFixed(2);
const place = (fld) => /* wgsl */ `
const M_EXT = ${fx(fld.ext)}; const M_LC = vec2f(${fx(fld.lc[0])}, ${fx(fld.lc[1])}); const M_LS = ${fx(fld.ls)};
fn m_edge(uv: vec2f) -> f32 { let e = abs(uv - 0.5) * 2.0; return 1.0 - smoothstep(0.9, 0.99, max(e.x, e.y)); }
fn m_farSnow(y: f32, slope: f32) -> f32 { return saturate(0.3 + y / 2200.0 - max(slope - 0.55, 0.0) * 1.3); }

fn m_surge(s: f32, t: f32) -> f32 {
  let surge = 1.0 + 0.35 * cos(0.015708 * s - 0.9 * t) + 0.2 * cos(0.041888 * s - 1.7 * t + 1.3);
  let vent = 1.0 + 0.3 * sin(1.3 * t) + 0.15 * sin(3.1 * t + 1.0);
  return mix(vent, surge, smoothstep(60.0, 200.0, s));
}
`;

export const bakeWgsl = (fld, X = {}) =>
  (
    place(fld) +
    /* wgsl */ `
@in tex m_place; @in tex m_em; @in uniform m_u: array<vec4f, 2>;
fn surfaceAlbedo(xz: vec2f, fp: f32) -> vec3f {
  let uv = xz / M_EXT + 0.5;
  let c = textureSampleLevel(m_place, sLin, uv, clamp(log2(max(fp, 0.01) / (M_EXT / 2048.0)), 0.0, 7.0)).rgb;
  let e = m_edge(uv); if (e >= 1.0) { return c * c; }
  let fs = ${X.farSnow ? 'max(worldLayers(xz).snow, (worldHeightCoarse(xz, max(fp, 40.0)) - 1300.0) / 900.0 + 0.5)' : 'm_farSnow(worldHeightCoarse(xz, max(fp, 40.0)), 0.5)'};
  return mix(mix(vec3f(0.075, 0.074, 0.075), vec3f(0.78, 0.8, 0.84), smoothstep(0.4, 0.6, fs)), c * c, e);
}

fn surfaceEmissionCover(xz: vec2f, fp: f32) -> vec4f {
  let uv = (xz - M_LC) / M_LS + 0.5; if (any(abs(uv - 0.5) > vec2f(0.5))) { return vec4f(0); }
  return textureSampleLevel(m_em, sLin, uv, clamp(log2(max(fp, 0.01) / (M_LS / 1024.0)), 0.0, 7.0));
}

fn surfaceEmissionTrue(xz: vec2f, fp: f32) -> vec3f { return surfaceEmissionCover(xz, fp).rgb; }
fn surfaceEmission(xz: vec2f, fp: f32, t: f32) -> vec3f {
  let e = surfaceEmissionCover(xz, fp); if (e.a <= 0.001) { return vec3f(0); }
  var r = e.rgb; if (m_u[0].y > 0.5) { r /= max(e.a, 0.05); }
  r *= m_u[1].rgb;
  if (m_u[0].x > 0.5) { r *= m_surge(${X.lavaFn ? 'worldLava(xz).z' : 'worldLayers(xz).flowS'}, t); }
  return r;
}
`
  )
    .replace(/\bm_/g, 'm_b')
    .replace(/\bM_/g, 'M_B');

const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(4)).join(',')})`;
const v4 = (a) => `vec4f(${a.map((x) => x.toFixed(4)).join(',')})`;
const NAMES = ['bedrock', 'cliff', 'clinker', 'ropy', 'scree', 'scoria', 'ash', 'snow', 'slope'];

export const shadeWgsl = (fld, X) => {
  const K = {
    ...LOOK,
    ...X.look,
    mat: Object.fromEntries(Object.entries(LOOK.mat).map(([n, m]) => [n, { ...m, ...X.look?.mat?.[n] }])),
  };
  const k = (n) => (+K[n]).toFixed(4);
  const lk = (n) => (+K.lk[n]).toFixed(4);
  const an = Math.atan2(X.wind[1], X.wind[0]);
  const tint = (c, n) => (c && n !== 'snow' ? c.map((v, i) => v * K.gain * K.tint[i]) : c);
  const T = NAMES.map((n) => ({ ...X.meta[n], ...K.mat[n], alb: tint(K.mat[n].alb, n), ox: tint(K.mat[n].ox, n) }));
  return (
    place(fld) +
    PALETTE +
    RULES +
    /* wgsl */ `
const M_SLOPE = 8;

const M_GROUND_ONLY = false; const M_LAVA = true; const M_PARALLAX = true; const M_CONTACT = true;

const M_WIND = vec2f(${Math.sin(an).toFixed(4)}, ${Math.cos(an).toFixed(4)});
const M_ALB = array<vec3f, 9>(${T.map((t) => v3(t.alb)).join(',')});
const M_OX = array<vec3f, 9>(${T.map((t) => v3(t.ox || t.alb)).join(',')});

const M_S0 = array<vec4f, 9>(${T.map((t) => v4([t.tile || t.size, t.depth, t.gain ?? 1, t.con ?? 1])).join(',')});

const M_S1 = array<vec4f, 9>(${T.map((t) => v4([t.rough ?? 0.88, t.cav, t.ao ?? 1, t.am])).join(',')});
const M_CH = array<vec3f, 9>(${T.map((t) => v3(t.ch || [0, 0, 0])).join(',')});
@in texA m_place; @in tex m_tint3; @in texA m_lib; @in tex m_mac; @in tex m_lava;
const M_RC = vec2f(${X.rel.doms[0].c.map(fx).join(',')}); const M_RS = vec2f(${X.rel.doms.map((d) => fx(d.s)).join(',')});
fn m_relief(p: vec2f, fp: f32) -> vec4f {
  let u0 = (p - M_RC) / M_RS.x + 0.5; let w0 = m_edge(u0); var r = vec4f(0);
  if (w0 > 0.0) {
    r += (textureSampleLevel(m_place, sLin, u0, 5, clamp(log2(fp * 2048.0 / M_RS.x), 0.0, 7.0)) - 0.5) * w0;
  }
  if (w0 < 1.0) {
    let u1 = p / M_RS.y + 0.5;
    r += (textureSampleLevel(m_place, sLin, u1, 6, clamp(log2(fp * 2048.0 / M_RS.y), 0.0, 7.0)) - 0.5) * (1.0 - w0) * m_edge(u1);
  }
  return vec4f(r.xy * 3.0, r.zw);
}
fn materialId(s: SurfacePoint, m: Material) -> f32 {
  return select(s.id, 2.0, m.ext.x > 0.5 && s.kind == SURFACE_GROUND);
}

struct MFr { p: vec3f, n: vec3f, v: vec3f, dx: vec3f, dy: vec3f, lodf: f32, fp: f32, warp: vec2f };
var<private> m_f: MFr; var<private> m_lo: bool;
fn m_macro(p: vec2f, sc: f32, lsc: f32) -> vec4f {
  return textureSampleLevel(m_mac, sRep, p / sc, clamp(m_f.lodf - lsc, 0.0, 10.0)) - 0.5;
}
fn m_rot(c: vec2f, v: vec2f) -> vec2f { return vec2f(c.x * v.x - c.y * v.y, c.y * v.x + c.x * v.y); }
fn m_unrot(c: vec2f, v: vec2f) -> vec2f { return vec2f(c.x * v.x + c.y * v.y, -c.y * v.x + c.x * v.y); }
fn m_hs(c: vec2f, s: f32) -> vec3f {
  let i = bitcast<vec2u>(vec2i(c)); var h = (i.x * 1597334677u) ^ (i.y * 3812015801u) ^ (u32(s + 4096.0) * 2654435769u);
  h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; h ^= h >> 16u;
  return vec3f(vec3u(h, h >> 10u, h >> 20u) & vec3u(1023u)) / 1023.0;
}

const M_AXU = array<vec3f, 13>(vec3f(0, 0, 1), vec3f(1, 0, 0), vec3f(1, 0, 0), vec3f(1,0,0), vec3f(1,0,0), vec3f(-0.00000, 0, 1.00000), vec3f(-0.70711, 0, 0.70711), vec3f(-1.00000, 0, 0.00000), vec3f(-0.70711, 0, -0.70711), vec3f(-0.00000, 0, -1.00000), vec3f(0.70711, 0, -0.70711), vec3f(1.00000, 0, -0.00000), vec3f(0.70711, 0, 0.70711));
const M_AXV = array<vec3f, 13>(vec3f(0, -1, 0), vec3f(0, 0, 1), vec3f(0, -1, 0), vec3f(0,-1,0), vec3f(0,-1,0), vec3f(0.37461, -0.92718, 0.00000), vec3f(0.26489, -0.92718, 0.26489), vec3f(0.00000, -0.92718, 0.37461), vec3f(-0.26489, -0.92718, 0.26489), vec3f(-0.37461, -0.92718, 0.00000), vec3f(-0.26489, -0.92718, -0.26489), vec3f(-0.00000, -0.92718, -0.37461), vec3f(0.26489, -0.92718, -0.26489));
fn m_axU(ax: i32) -> vec3f { return M_AXU[ax]; }
fn m_axV(ax: i32) -> vec3f { return M_AXV[ax]; }
fn m_pj(ax: i32, p: vec3f) -> vec2f { return vec2f(dot(p, M_AXU[ax]), dot(p, M_AXV[ax])); }

struct MSide { a: i32, b: i32, w: f32 };
fn m_pick(d: vec2f, j: f32) -> MSide {
  let t = atan2(d.y, d.x + 1e-5) / 0.7853982 + j; let i0 = floor(t + 0.5); let f = t - i0;
  let ia = (i32(i0) + 64) & 7; let ib = (i32(i0) + 64 + select(-1, 1, f > 0.0)) & 7;
  return MSide(5 + ia, 5 + ib, saturate((abs(f) - 0.3) * 2.5));
}

struct MTx { g: vec3f, h: f32, t: f32, sh: f32 };
struct MUV { uv: vec2f, r: vec2f, du: vec2f, dv: vec2f, lay: i32, k: f32, ax: i32 };
fn m_mk(lay: i32, ax: i32, q: vec2f, org: vec2f, size: f32, r: vec2f, off: vec2f) -> MUV {
  let k = 1.0 / size;
  return MUV(m_rot(r, (q - org) * k) + off, r, m_rot(r, m_pj(ax, m_f.dx) * k), m_rot(r, m_pj(ax, m_f.dy) * k), lay, k, ax);
}
fn m_raw(u: MUV) -> vec4f { return textureSampleGrad(m_lib, sAniso, u.uv, u.lay, u.du, u.dv); }
fn m_dec(u: MUV, s0: vec4f) -> MTx {
  let S0 = M_S0[u.lay];
  let g = m_unrot(u.r, s0.xy * 4.0 - 2.0) * S0.z;
  return MTx(m_axU(u.ax) * g.x + m_axV(u.ax) * g.y, s0.z - 0.5, max(1.0 + (s0.w * 2.0 - 1.0) * S0.w, 0.3), 1.0);
}
fn m_mix(a: MTx, b: MTx, w: f32) -> MTx {
  return MTx(mix(a.g, b.g, w), mix(a.h, b.h, w), mix(a.t, b.t, w), mix(a.sh, b.sh, w));
}
fn m_zero() -> MTx { return MTx(vec3f(0), 0.0, 1.0, 1.0); }

fn m_hb(w: f32, ha: f32, hb: f32, soft: f32) -> f32 {
  let d = clamp((hb - ha) * 0.9, -0.6, 0.6); return smoothstep(-soft, soft, (w * 2.0 - 1.0) * (0.6 + soft) + d);
}

struct MCell { a: vec2f, b: vec2f, w: f32 };
fn m_cellCentre(c: vec2f, R: f32) -> vec2f { return vec2f(c.x + 0.5 * c.y, c.y * 0.8660254) * R; }
fn m_cell(q: vec2f, R: f32) -> MCell { return m_cellW(q, R, 3.0); }
fn m_cellW(q: vec2f, R: f32, sl: f32) -> MCell {
  let g = q / R; let sk = vec2f(g.x - 0.57735027 * g.y, 1.1547005 * g.y); let b = floor(sk); let f = sk - b;
  let z = 1.0 - f.x - f.y;
  let up = z < 0.0; let sg = select(1.0, -1.0, up); let o1 = select(0.0, 1.0, up);
  let c0 = b + o1; let c1 = b + select(vec2f(1, 0), vec2f(0, 1), up); let c2 = b + select(vec2f(0, 1), vec2f(1, 0), up);
  let w = vec3f(z * sg, f.x * sg + o1, f.y * sg + o1);
  var A = c0; var B = c1; var wa = w.x; var wb = w.y;
  if (w.y > w.x) { A = c1; B = c0; wa = w.y; wb = w.x; }
  if (w.z > wa) { B = A; wb = wa; A = c2; wa = w.z; } else if (w.z > wb) { B = c2; wb = w.z; }
  return MCell(A, B, 0.5 - (wa - wb) * sl);
}
fn m_mode(lay: i32) -> i32 { return select(select(0, 1, lay == M_SNOW), 4, lay == M_CLIFF); }
fn m_cellUV(lay: i32, ax: i32, c: vec2f, R: f32, size: f32, seed: f32) -> MUV {
  let mode = m_mode(lay); let q = m_pj(ax, m_f.p);
  if (mode == 4) {

    return m_mk(lay, ax, q + m_f.warp, vec2f(0), size, vec2f(1, 0), fract(vec2f(0.37, 0.61) * (seed + f32(ax) * 0.7)));
  }
  let h = m_hs(c, seed + f32(lay * 17 + ax * 101));

  let a = select(h.z * 6.2831853, 0.4 + 3.14159 * step(0.5, h.z) + (fract(h.z * 7.0) - 0.5) * 0.5, lay == M_ROCK);
  let r = select(select(vec2f(cos(a), sin(a)), M_WIND, ax == 1 && mode == 1), vec2f(1, 0), ax != 1 && mode == 1);
  return m_mk(lay, ax, q, m_cellCentre(c, R), size, r, h.xy);
}

fn m_deep(lay: i32, ax: i32, size: f32, seed: f32, par: f32, shd: f32) -> MTx {
  let R = size * 0.62;
  var C = MCell();
  if (lay != M_CLIFF) { C = m_cellW(m_pj(ax, m_f.p), R, mix(3.0, ${k('cellS')}, smoothstep(0.15, 0.5, m_f.fp))); }
  var ua = m_cellUV(lay, ax, C.a, R, size, seed);
  let dep = M_S0[lay].y;
  var lod = 0.0;
  if (par > 0.0 || shd > 0.0) { lod = max(log2(max(m_f.fp * 1024.0 / size, 1e-3)), 0.0); }
  var off = vec2f(0);
  let pk = par * smoothstep(0.12, 0.45, dot(m_f.n, m_f.v));
  if (M_PARALLAX && pk > 0.02) {

    let nv = max(dot(m_f.n, m_f.v), 0.1);
    let tv = m_rot(ua.r, m_pj(ax, m_f.v - m_f.n * dot(m_f.n, m_f.v))) / max(nv, 0.4) * min(dep, 0.08) * pk;
    let pl = lod + 1.0; let o0 = ua.uv + tv * 0.25;
    let ns = i32(clamp(length(tv) / max(length(ua.dv) * 2.5, 1e-5), 4.0, 14.0)); let dt = 1.0 / f32(ns);
    var t0 = 0.0; var d0 = 0.75 - textureSampleLevel(m_lib, sRep, o0, lay, pl).z; var hit = 1.0;
    if (d0 <= 0.0) { hit = 0.0; } else {
      for (var i = 1; i <= 14; i++) {
        if (i > ns) { break; }
        var t1 = f32(i) * dt; var d1 = 0.75 - t1 * 0.5 - textureSampleLevel(m_lib, sRep, o0 - tv * t1 * 0.5, lay, pl).z;
        if (d1 < 0.0) {
          let tm = 0.5 * (t0 + t1);
          let dm = 0.75 - tm * 0.5 - textureSampleLevel(m_lib, sRep, o0 - tv * tm * 0.5, lay, pl).z;
          if (dm < 0.0) { t1 = tm; d1 = dm; } else { t0 = tm; d0 = dm; }
          hit = mix(t0, t1, saturate(d0 / max(d0 - d1, 1e-4))); break;
        }
        t0 = t1; d0 = d1;
      }
    }
    off = m_unrot(ua.r, tv * (0.25 - hit * 0.5));
  }
  ua.uv += m_rot(ua.r, off);
  var sa = m_raw(ua);
  var sh = 1.0;
  let ns = dot(m_f.n, SUN);
  if (shd > 0.0 && ns > 0.0) {
    let ts = m_rot(ua.r, m_pj(ax, SUN - m_f.n * ns)) / max(ns, 0.25) * dep;
    var oc = 0.0; var st = 0.08;
    for (var i = 0; i < 4; i++) {
      let hh = textureSampleLevel(m_lib, sRep, ua.uv + ts * st, lay, lod + 1.0).z;
      oc = max(oc, (hh - sa.z - st) / (0.1 + st)); st *= 2.0;
    }
    sh = 1.0 - shd * saturate(oc);
  }
  var o = m_dec(ua, sa);
  if (C.w > 0.0 && !(m_lo && ${k('cheap')} > 0.0)) {
    var ub = m_cellUV(lay, ax, C.b, R, size, seed); ub.uv += m_rot(ub.r, off); let sb = m_raw(ub);
    o = m_mix(o, m_dec(ub, sb), m_hb(C.w, sa.z, sb.z, 0.25 + 0.3 * ${k('aa')} * smoothstep(0.1, 0.8, m_f.fp)));
  }
  o.sh = sh; return o;
}

fn m_layAt(id: i32, size: f32, ax: i32) -> i32 {
  if (id == M_CLIFF) { return select(M_CLIFF, M_ROCK, size < 14.0 || ax == 1); }

  if (id == M_ROCK && ax == 1 && size > 20.0 && size < 100.0) { return M_TALUS; }
  if (id == M_TALUS && size > 100.0) { return M_ROCK; }
  if (id == M_GRAVEL && size > 30.0) { return M_TALUS; }
  if (id == M_ASH && size > 60.0) { return M_TALUS; }
  if (id == M_ROPY && size > 16.0) { return M_CLINKER; }
  if (id == M_ASH && size > 20.0) { return M_GRAVEL; }
  return id;
}
fn m_side(lay: i32, a0: i32, a1: i32, w1: f32, size: f32, seed: f32, par: f32, shd: f32) -> MTx {
  var o = m_deep(lay, a0, size, seed, par, shd);
  if (w1 > 0.02) { let lo0 = m_lo; m_lo = true; var o1 = m_deep(lay, a1, size, seed, 0.0, 0.0); m_lo = lo0;
    o1.sh = o.sh; o = m_mix(o, o1, m_hb(w1, o.h, o1.h, 0.3));
  }
  return o;
}
${grainWgsl()}

fn m_mat(id: i32, a0: i32, a1: i32, w1: f32, par: f32) -> MTx {
  let wall = id == M_CLIFF;
  let base = select(max(M_S0[id].x * 0.6, 2.5), ${k('wbase')}, wall);
  let x = clamp(log2(m_f.fp * select(sc_k, 1.0, wall) * select(${k('density')}, ${k('cdensity')}, wall) / base) / 1.7, -0.5, select(5.0, ${k('wmax')}, wall));
  let l0 = floor(x) + select(0.0, 1.0, fract(x) > 0.0);
  var o = m_zero(); var ws = 0.0;
  let sw = select(mix(3.0, ${k('octS')}, smoothstep(0.03, 0.15, m_f.fp)), ${k('cheapW')}, m_lo && ${k('cheap')} > 0.0);
  for (var i = 0; i < 2; i++) {
    let l = l0 + f32(i); let d = l - x;
    let w = mix(saturate(d * 2.0) * saturate((2.0 - d) * 2.0), saturate(0.5 + (min(d, 2.0 - d) - 0.5) * sw), saturate((sw - 2.0)));
    if (w <= 0.0) { continue; }
    let size = base * exp2(l * 1.7); let lay = m_layAt(id, size, a0);
    let lead = smoothstep(0.6, 1.0, d);
    let t = m_side(lay, a0, a1, w1, size, l + 3.0, par * smoothstep(0.3, 0.8, d), ${k('shadow')} * lead * (1.0 - smoothstep(0.12, 0.5, m_f.fp) * ${k('aa')}) * mix(1.0, smoothstep(0.0, 0.2, dot(m_f.n, SUN)), ${k('aa')}));
    let kg = w * mix(select(${k('fineK')}, ${k('cfineK')}, wall), 1.0, lead) * select(mix(1.0, ${k('farGain')}, smoothstep(3.5, 6.0, log2(size))), 1.0, wall);
    o.g += t.g * kg; o.h += t.h * w; o.t += (t.t - 1.0) * kg; o.sh *= mix(1.0, t.sh, w); ws += w * w;
  }
  let nr = inverseSqrt(max(ws, 0.8));
  return MTx(o.g * nr, o.h * nr, max(1.0 + (o.t - 1.0) * nr, 0.3), o.sh);
}
fn m_normal(n0: vec3f, g0: vec3f, v: vec3f) -> vec3f {
  var g = g0 - n0 * dot(g0, n0); g *= inverseSqrt(1.0 + dot(g, g) * 0.35);
  var n = normalize(n0 - g);
  let nv = dot(n, v); if (nv < 0.05) { n = normalize(n + v * (0.05 - nv)); }
  return n;
}

${debrisWgsl()}
fn materialDebris(s: SurfacePoint, kind: f32, temperature: f32) -> Material {
  var m = defaultMaterial(s.n);
  let k = i32(kind + 0.5);

  let sc = clamp(s.fp * 40.0, 0.3, 4.0); let lod = clamp(log2(s.fp * 1024.0 / sc), 0.0, 10.0);
  let t = textureSampleLevel(m_mac, sRep, (s.p.xz + s.p.y * vec2f(0.6, -0.8)) / sc, lod) - 0.5;

  let gq = textureSampleLevel(m_tint3, sLin, s.p.xz / M_EXT + 0.5, 0.0).rgb; let gc = gq * gq;
  let gl = max(dot(gc, vec3f(0.3, 0.59, 0.11)), 0.01); let near = clamp(gl, 0.055, 0.08);
  let cast0 = mix(vec3f(1), clamp(gc / gl, vec3f(0.9), vec3f(1.08)), 0.6);
  let r1 = fract(s.attrs.z); let r2 = fract(s.attrs.z * 7.31 + 0.37); let r3 = fract(s.attrs.z * 13.7 + 0.11);
  var kv = 1.0;
  if (k == 1) { kv = 0.9; } else if (k == 2) { kv = 1.05; } else if (k == 3) { kv = 0.65; } else if (k >= 4) { kv = 0.75; }
  var base = cast0 * mix(vec3f(0.93, 1.0, 1.08), vec3f(1.0, 1.0, 1.0), r3);
  if (r2 > 0.86) { base = vec3f(1.1, 0.97, 0.92); }
  m.albedo = base * near * mix(0.6, 1.35, r1) * kv * (1.0 + t.x * 0.25 + saturate(s.attrs.x) * 0.15);
  m.rough = select(mix(0.9, 1.0, r3), 0.65, k == 3); m.spec = select(0.025, 0.04, k == 3);

${X.grounded ? '' : 'if (k < 3) { m.n = normalize(s.n + vec3f(0, 0.7, 0)); m.indirect = mix(0.25, 0.5, fract(r2 * 5.0 + r1)); }'}
  m.occ = s.occ * mix(0.75, 1.0, r3);
  if (k < 3 && temperature < 780.0 && distance(s.p.xz, vec2f(316.0, 250.0)) < 60.0) { m = b_debris(s, m); }
  if (temperature > 780.0) {

    let crack = mix(saturate(0.5 + t.w * 2.0 - t.y), 0.55, smoothstep(0.05, 0.3, s.fp));
    let open = crack * mix(0.35, 1.3, saturate((temperature - 900.0) / 450.0));
    m.emission = min(lvRadiance(temperature * mix(0.85, 1.03, crack)) * (0.2 + 0.9 * open) + lvRadiance(temperature - 200.0) * 0.3, vec3f(40));
    m.n = s.n; m.ao = 0.3; m.indirect = 0.4;
  }
  return m;
}

${
  X.contact
    ? `//
@in uniform m_ar: vec4f;
@in tex m_con;
struct MBed { col: vec3f, g: vec3f, rough: f32, tone: f32 };
fn m_contact(s: SurfacePoint) -> vec4f {
  if (!M_CONTACT) { return vec4f(0); }
  let A = m_ar; let uv = (s.p.xz - A.xy) / A.z + 0.5;
  if (any(abs(uv - 0.5) > vec2f(0.495)) || abs(s.p.y - A.w) > 25.0) { return vec4f(0); }

  if (!M_GROUND_ONLY && s.kind != SURFACE_GROUND && s.id != 6.0 && s.id != 10.0 && s.id != 196.0) {
    if (s.id == 4.0 || s.id >= 100.0 || abs(s.p.y - worldHeight(s.p.xz)) >= 1.0) { return vec4f(0); }
  }
  let k = textureSampleLevel(m_con, sLin, uv, 0.0);
  return vec4f(k.x, k.yzw * (1.0 - smoothstep(0.25, 0.6, s.fp)));
}
fn m_ctap(id: i32, p: vec2f, sc: f32, o: f32) -> vec4f {
  return textureSampleLevel(m_lib, sRep, p / sc + o, id, clamp(m_f.lodf - log2(sc), 0.0, 10.0)) - 0.5;
}

fn m_bedLook(p: vec2f, K: vec4f) -> MBed {
  let w = m_rot(M_WIND, p);
  let a = m_ctap(M_ASH, w, 9.0, 0.31); let b = m_ctap(M_GRAVEL, w.yx, 3.1, 0.77);
  let n = m_macro(p.yx + 3.0, 6.1, 2.6);
  let d = m_ctap(M_TALUS, p, 6.7, 0.41); let q = m_macro(w * vec2f(0.5, 1.3) + 11.0, 17.0, 3.4);
  let gr = smoothstep(0.2, 0.8, 0.55 + q.x * 3.5 + n.y * 1.5 + d.z * 1.5);
  var g = m_unrot(M_WIND, a.xy * 2.4 * M_S0[M_ASH].z * (1.0 - 0.6 * gr) + b.yx * mix(1.2, 2.4, gr) * ${k('bedGrit')}) + d.xy * mix(1.0, 2.8, gr) + n.yx * 0.3;
  var tone = a.w * 1.2 + b.w * 1.1 + (d.w * 1.3 + d.z * 1.0) * mix(0.4, 1.0, gr);
  let gq = textureSampleLevel(m_tint3, sLin, p / M_EXT + 0.5, 0.0).rgb;
  let base = mix(min(gq * gq, vec3f(0.12)), M_ALB[M_ASH] * 0.95, 0.7) * mix(0.929, 0.791, gr) * (1.0 + clamp(tone, -1.0, 1.2) * 0.65 + n.x * 0.25 + q.y * 0.4);
  var col = base; var rough = 0.95;
  if (K.z > 0.01) {
    let c0 = m_ctap(M_TALUS, p, 4.3, 0.13); let c1 = m_ctap(M_GRAVEL, p.yx, 1.9, 0.57).yxzw;
    let ct = (c0.w + c1.w * 0.8 + c0.z * 0.6) ;
    let z = saturate(K.z + (c0.z + c1.z) * 2.0 * K.z * (1.0 - K.z));
    col = mix(col, base * vec3f(2.6, 2.27, 2.1) * 1.070 * clamp(1.0 + ct * 0.9 + n.y * 0.4, 0.72, 1.35), z);
    g = mix(g, (c0.xy * 1.6 + c1.xy * 1.4), z); tone = mix(tone, ct, z); rough = mix(rough, 1.0, z);
  }
  col *= 1.0 - mix(0.5, 0.7, smoothstep(0.22, 0.7, K.y)) * K.y; g *= 1.0 - 0.8 * K.w; tone *= 1.0 - 0.7 * K.w;
  rough = mix(rough, 0.55, smoothstep(0.3, 1.0, K.y));
  return MBed(col, vec3f(g.x, 0.0, g.y), rough, tone);
}`
    : ''
}

fn m_colour(id: i32, t: MTx, A: vec4f, B: vec4f, C: vec4f, jit: f32) -> vec3f {
  let ox = saturate(C.z * 0.9 + jit + 0.1);
  var c = mix(M_ALB[id], M_OX[id], ox) * max(1.0 + (t.t - 1.0) * ${k('toneK')}, 0.3);

  c *= mix(vec3f(1), clamp(1.0 + M_CH[id] * (t.t - 1.0), vec3f(0.75), vec3f(1.35)), ${k('chroma')});
  switch id {
    case 0, 1: { c *= mix(vec3f(0.8, 0.83, 0.88), vec3f(${k('rockVar')}) * vec3f(1.04, 1.0, 0.95), C.w); }
    case 2, 3: { c *= mix(vec3f(1), vec3f(1.3, 1.3, 1.32), smoothstep(0.1, 0.9, B.y)); }
    case 5: { c = mix(M_ALB[M_TALUS] * 0.92 * t.t, c, saturate(A.y * 1.6)) * (1.0 + 0.3 * B.y * saturate(A.y * 1.6)); }
    default: { c *= 0.9 + 0.3 * C.w; }
  }
  return c;
}
fn m_hash1(x: f32) -> f32 {
  var s = bitcast<u32>(i32(floor(x))) * 747796405u + 2891336453u; s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32(((s >> 22u) ^ s) & 65535u) / 65535.0;
}
${fld.soff ? `fn m_soff(uv: vec2f) -> f32 { let e = textureSampleLevel(m_place, sLin, uv, 4, 0.0); let c = e.x * ${(fld.soff.span / fld.soff.per).toFixed(5)}; let a = atan2(e.z - 0.5, e.y - 0.5 + 1e-5) / 6.2831853; return ${fx(fld.soff.lo)} + (c + fract(a - c + 0.5) - 0.5) * ${fld.soff.per.toFixed(4)}; }` : ''}
${geoWgsl(X.beds)}
fn m_warpY(s: f32) -> f32 { return s + 0.4 * sin(s * 0.83) + 0.18 * sin(s * 2.1 + 1.0); }
fn m_over(c: f32, h: f32, soft: f32) -> f32 {
  return smoothstep(0.5 - soft, 0.5 + soft, c + h * (1.0 - abs(c * 2.0 - 1.0) * 0.6) * 1.5);
}

fn evalMaterial(s: SurfacePoint) -> Material {
  m_lo = false; var m = defaultMaterial(s.n);
  if (!M_GROUND_ONLY && s.kind > SURFACE_ROCK) { return m; }
  let p = s.p; let n0 = s.n; let fp = max(s.fp, 0.0008);
  let rock = !M_GROUND_ONLY && s.kind == SURFACE_ROCK;

  var lv: LvOut; var lcov = 0.0;
  if (M_LAVA && !rock && s.lavaDist < 4.0 + fp) {
    let lu = (p.xz - M_LC) / M_LS + 0.5;
    if (all(abs(lu - 0.5) < vec2f(0.5))) {
      let l0 = textureSampleLevel(m_lava, sLin, lu, 0.0);
      var li: LvIn; li.p = p; li.v = s.v; li.n = n0; li.fp = fp;
      var r = cross(s.v, n0); r = select(vec3f(1, 0, 0), normalize(r + vec3f(1e-5, 0, 0)), dot(r, r) > 1e-6);
      li.dx = r.xz * fp; li.dy = cross(n0, r).xz * fp / max(abs(dot(n0, s.v)), 0.2);
      li.t = F.eye.w; li.depth = -s.lavaDist;
      li.open = saturate(l0.w); li.s = l0.z; li.vel = l0.xy; li.gain = m_surge(l0.z, F.eye.w);
      lv = lvShade(li); lcov = lv.cover;
      if (lcov > 0.995) { return m_lv(m, lv, 1.0); }
    }
  }

  m_f.lodf = log2(max(fp, 0.0025) * 1024.0);
  ${
    X.contact
      ? `{ let K = m_contact(s);
    if (K.x > 0.97) {
      let bed = m_bedLook(p.xz, K);
      m.albedo = bed.col;
      m.n = m_normal(normalize(vec3f(n0.x * (1.0 + 0.5 * K.w), n0.y, n0.z * (1.0 + 0.5 * K.w))), bed.g, s.v);
      m.rough = clamp(bed.rough + 0.15 * smoothstep(0.02, 0.5, fp), 0.25, 1.0);
      m.occ = s.occ * clamp(1.0 + bed.tone * 0.5, 0.6, 1.15) * (1.0 - 0.45 * K.y * select(1.0, 0.75, s.id == 6.0)) * (1.0 + 0.15 * K.z);
      m.sunOcc = clamp(0.97 + bed.tone * 0.55, 0.5, 1.0); m.spec = 0.03;
      return m_lv(m, lv, lcov);
    }
  }`
      : ''
  }
  let slope = length(n0.xz) / max(n0.y, 0.05);
  let uv = p.xz / M_EXT + 0.5; let inside = m_edge(uv);
  let lod = clamp(log2(fp / (M_EXT / 2048.0)), 0.0, 7.0);
  let q2 = vec2f(p.x + p.y * 0.83, p.z - p.y * 0.71);
  let mB = m_macro(q2 + 50.0, 410.0, 8.7); let mC = m_macro(q2.yx, 57.0, 5.8); let mD = m_macro(q2 + 7.0, 9.3, 3.2);
  let soft = clamp(fp * 0.12, 0.05, 0.4);

  var A = textureSampleLevel(m_place, sLin, uv, 0, lod); var B = textureSampleLevel(m_place, sLin, uv, 1, lod);
  var C = textureSampleLevel(m_place, sLin, uv, 2, lod);
  let E4 = mix(vec4f(0.5, 0.5, 0.25, 0.5), textureSampleLevel(m_place, sLin, uv, 4, max(lod, 1.0)), inside);
  if (inside < 1.0) {
    ${
      X.farSnow
        ? `//
    let y = worldHeightCoarse(p.xz, 300.0); let wl = worldLayers(p.xz);
    let fs = max(select(s.snow, wl.snow, rock), (p.y - 1300.0) / 900.0 + 0.5 + clamp((y - p.y) / 150.0, -0.4, 0.4) - max(slope - 1.0, 0.0) * 0.6) + mB.x * 0.3;
    A = mix(vec4f(0.0, 0.0, wl.debris * 0.8, 0.0), A, inside); B = mix(vec4f(saturate(fs), 1.0, 0.0, 0.0), B, inside);`
        : `let y = worldHeightCoarse(p.xz, 300.0);
    let fs = m_farSnow(p.y, slope) + (y - p.y) / 120.0 + mB.x * 0.5;
    A *= inside; B = mix(vec4f(saturate(fs), 1.0, 0.0, 0.0), B, inside);`
    } C = mix(vec4f(0.0, 0.5, 0.15, 0.4), C, inside);
  }

  m_f.p = p; m_f.n = n0; m_f.v = s.v; m_f.fp = fp;
  var rt = cross(s.v, n0); rt = select(vec3f(1, 0, 0), normalize(rt), dot(rt, rt) > 1e-6);
  let nv0 = abs(dot(n0, s.v));
  let bs = ${k('bias')} * (1.0 + 0.5 * ${k('aa')} * smoothstep(0.1, 0.6, fp));
  m_f.dx = rt * fp * bs; m_f.dy = cross(n0, rt) * fp * bs / max(nv0, 0.25);

  let drain = (E4.z - 0.25) * inside; let curv = (E4.w - 0.5) * 2.0 * inside;
  var sub: MSub; var occ0 = s.occ; var boulder = false; var po = p;
  var snowP = B.x - (smoothstep(0.9, 1.9, slope) * ${X.rockV0 ? '0.2' : '0.3'} + smoothstep(1.6, 2.8, slope) * 0.5)${X.farSnow ? ' * mix(0.3, 1.0, inside)' : ''};
  if (rock) {
    ${X.rockV0 ? 'occ0 *= select(1.0, mix(0.4, 1.0, smoothstep(-0.2, 0.4, s.attrs.x)), s.attrs.w > 0.0);' + (X.shared ? '' : ' m.ext.y = s.attrs.w;') : ''}
    let has = (s.id == 4.0 || s.id == 5.0) && any(s.attrs != vec4f(0));
    ${X.rockV1 || X.rockV0 ? 'if (has) { B.y = clamp(s.attrs.y, 0.0, 1.0); }' : ''}
    B.w *= 0.6;
    boulder = ${X.rockV1 ? 's.id != 5.0 && s.attrs.w < 0.5' : 'true'};
    if (boulder) {
      po = p + vec3f(37.0, 11.0, 53.0) * fract(s.attrs.z); C.w = saturate(C.w + (fract(s.attrs.z) - 0.5) * 0.6);
    }
    let young = B.y < 0.3 && A.x > 0.4 && boulder;
    if (young) { sub = MSub(M_CLINKER, M_CLINKER, 0.0); } else if (boulder) { sub = MSub(M_ROCK, M_ROCK, 0.0); C.w = saturate(0.25 + C.w * 0.6); }
    else { sub = MSub(M_ROCK, M_ROCK, 0.0); B.z *= 0.5; C.w = saturate(0.35 + C.w * 0.5); }
    A = vec4f(A.xyz, A.w * 0.4); snowP = min(snowP, ${X.rockV1 ? 'max(s.snow, 0.0) + 0.15' : '1.0'}) - (1.0 - smoothstep(0.6, 0.85, n0.y)) * 0.6;
  } else {
    let e2v = (E4.xy * 2.0 - 1.0) * 1.6;

    let sl = mix(slope, max(length(e2v) * ${k('broadK')}, slope * 0.55), 0.7 * inside);
    sub = m_substrate(m_expose(A, B.y, sl), C, sl, mB.y * 0.4 + mC.x * 0.2);
    if (slope > 2.5) { sub = MSub(M_CLIFF, M_CLIFF, 0.0); }

    else if (sub.id != M_CLIFF && sub.id2 != M_CLIFF && slope > 1.0) { sub = MSub(select(sub.id, sub.id2, sub.mixw > 0.5), M_CLIFF, smoothstep(1.0, 1.6, slope)); }
  }
  m_f.p = po;
  {
    let hzn = (p.x + p.z * 0.7) * 0.004;
    m_f.warp = vec2f(sin(p.y * 0.011 + hzn) * 14.0, sin(hzn * 1.3 + sin(hzn * 0.7) * 2.0) * ${k('warpY')});
  }

  let ev = E4.xy * 2.0 - 1.0; let broad = length(ev) * 1.6;
  let an3 = abs(n0);

  var sp = MSide(7, 7, 0.0);
  if (!rock && (sub.id == M_CLIFF || sub.id2 == M_CLIFF || slope > 1.5)) {
    sp = m_pick(n0.xz, mB.x * 0.4);
    if (inside > 0.0) {
      let PR = 110.0;
      let pc = m_cellW(p.xz + sin(vec2f(p.y, p.x + p.z) * 0.11) * 3.0 + sin(vec2f(p.y * 0.37, p.x * 0.31 - p.z * 0.2)) * 1.2, PR, 0.9);
      let ha = (textureSampleLevel(m_place, sLin, m_cellCentre(pc.a, PR) / M_EXT + 0.5, 4, 4.5).xy * 2.0 - 1.0);

      let own = dot(normalize(ha + vec2f(1e-4, 0)), normalize(n0.xz + vec2f(1e-4, 0))) + mC.x * 0.3 < 0.6 && slope > 0.8;
      if (!own) { sp = m_pick(ha, 0.0); sp.b = sp.a; sp.w = 0.0; }
      if (pc.w > 0.0 && !own) {
        let hb = (textureSampleLevel(m_place, sLin, m_cellCentre(pc.b, PR) / M_EXT + 0.5, 4, 4.5).xy * 2.0 - 1.0);
        sp.b = m_pick(hb, 0.0).a; if (sp.b != sp.a) { sp.w = saturate(pc.w * ${k('sideW')} - ${k('sideW')} * 0.5 + 0.5); }
      }
    }
  }
  let sAx = sp.a; let sAx1 = sp.b; let sw1 = sp.w;
  var a0 = 1; var a1 = 0; var w1 = 0.0;
  if (rock) {
    let w = an3 + vec3f(mD.x, mD.y, -mD.x) * 0.2 + vec3f(0, 0.08, 0);
    if (w.x > w.y) { a0 = 0; a1 = 1; }
    if (w.z > w[a0]) { a1 = a0; a0 = 2; } else if (w.z > w[a1]) { a1 = 2; }
    w1 = saturate(0.5 - (w[a0] - w[a1]) * 10.0);
  } else if (sub.id == M_CLIFF || sub.id2 == M_CLIFF) {
    var cw = select(sub.mixw, 1.0 - sub.mixw, sub.id == M_CLIFF);
    let other = select(sub.id, sub.id2, sub.id == M_CLIFF);
    cw = smoothstep(0.4, 0.6, cw + mB.y * 0.1);
    sub = MSub(other, M_CLIFF, cw);
  } else {
    sub.mixw = smoothstep(0.32, 0.5, sub.mixw) * 0.5;
  }

  let rk = select(1.0, 0.0, rock || s.id == 6.0) * ${k('macro')};
  let cliffW = select(select(0.0, sub.mixw, sub.id2 == M_CLIFF), 0.0, rock);
  var RL = vec4f(0); if (rk > 0.0) { RL = m_relief(p.xz, fp); }
  let Rg = vec3f(RL.x, 0.0, RL.y);
  let steepK = smoothstep(0.04, 0.3, max(broad, slope * 0.6));
  let rK = rk * mix(0.6, 1.0, steepK) * mix(0.3, 1.0, smoothstep(0.03, 0.3, fp));
  let hold = RL.w * 1.4 * (1.0 - 0.7 * cliffW);

  let snowW = snowP + mC.z * 0.15 + ${k('snowB')} + ${lk('snow')};

  let lw = ${lk('on')} * mix(${lk('near')}, 1.0, smoothstep(0.06, 0.3, fp)) * select(1.0, 0.6, rock);
  let luv = uv + (mC.xy * 10.0 + mB.xy * 14.0) / M_EXT;
  let LD = mix(vec4f(0.35, 0.5 + mB.x * 0.6, 0.0, 0.0), textureSampleLevel(m_place, sLin, luv, 7, lod), inside);
  let Dm = textureSampleLevel(m_place, sLin, uv, 3, lod); let ashS = Dm.a * inside;
  let LG = (Dm - 0.5) * inside * select(1.0, 0.0, rock);
  let lstr = (LD.y - 0.5) * 2.0;
  let near = 1.0 - smoothstep(0.025, 0.06, fp);
  var rk2 = 1.0;
  var T = m_zero(); var col = M_ALB[0]; var rough = 0.88; var id = sub.id;
  let snowHi = snowW + hold * 0.35 * saturate(snowW * 4.0) * rK;
  if (snowHi < ${k('snowCut')}) {
    var sel = sub.mixw; var ia = sub.id; var ib = sub.id2;
    if (sel > 0.0 && sel < 1.0 && ib != M_CLIFF) {
      sel = saturate(sel + (mC.y * 0.9 + mD.x * 0.6 + hold * 0.5) * sel * 2.0);
    }
    if (sel >= 1.0) { ia = ib; sel = 0.0; }
    let ashP = A.w * (1.0 - smoothstep(0.6, 1.0, slope)) * ${k('ash')} * (1.0 - cliffW);
    let ashC = smoothstep(0.3, 0.8, ashP + hold * 0.3 * smoothstep(0.05, 0.3, ashP));
    if (ashC > 0.0 && ia != M_ASH) {
      if (sel > 0.5) { ia = ib; } ib = M_ASH; sel = ashC; if (sel >= 1.0) { ia = M_ASH; sel = 0.0; }
    }
    id = ia;
    let wa = !rock && ia == M_CLIFF; sc_k = sc_grain(p);
    T = m_mat(ia, select(a0, sAx, wa), select(a1, sAx1, wa), select(w1, sw1, wa), near * ${k('parallax')});
    col = m_colour(ia, T, A, B, C, mC.x * 0.4); rough = M_S1[ia].x + select(0.0, -T.h * 0.3, ia == M_ROPY);
    if (sel > 0.0) {
      let wb = ib == M_CLIFF;
      m_lo = sel < 0.75; var T2 = m_mat(ib, select(a0, sAx, wb), select(a1, sAx1, wb), 0.0, 0.0);

      let w2 = select(m_hb(sel, T.h * 0.6, T2.h * 0.6, 0.2 + soft * (0.6 + 0.8 * ${k('aa')})), m_over(sel * 0.85, -T.h * 2.4 + T2.h * 0.5, 0.12 + soft * (1.0 + ${k('aa')})), ib == M_ASH);
      m_lo = false; col = mix(col, m_colour(ib, T2, A, B, C, mC.x * 0.4), w2); rough = mix(rough, M_S1[ib].x, w2);
      T2.sh = T.sh; T = m_mix(T, T2, w2); if (w2 > 0.5) { id = ib; }
    }
    sc_k = 1.0; let bedK = select(0.0, 1.0, id <= M_CLIFF);

    if (!rock) {
      let pv = m_macro(q2 + 300.0, 1700.0, 10.7);
      let fd = smoothstep(0.2, 0.7, fp) * smoothstep(300.0, 600.0, distance(p.xz, vec2f(200.0, -100.0)));
      let vk = mix(1.0, ${k('grainF')} * clamp(1.0 + pv.x * 2.0 + pv.y * 0.8, 0.6, 1.4), fd); T.g *= vk;
      T.t = 1.0 + (T.t - 1.0) * vk; T.h *= mix(1.0, vk, 0.7);
    }
    if (rock) { T.g *= ${k('rockGain')}; } else if (id >= M_CLINKER) {
      T.g *= clamp(1.0 + ((mC.x + mB.y * 1.4) * 1.2 + RL.z) * ${k('calmV')}, 0.3, 1.5);
    }

    let amt = saturate(bedK * smoothstep(0.35, 0.9, slope) * select(1.0, 0.0, boulder) * select(1.0, 0.5, rock)) * mix(1.0, 1.0 - 0.6 * smoothstep(0.3, 0.8, LD.x + lstr * 0.3), lw);
    if (amt > 0.0) {
      let sy = ${X.strata ? `p.y + ${fld.soff ? 'm_soff(uv)' : 'worldLayers(p.xz).strata - worldHeight(p.xz)'} + mB.x * 14.0` : 'p.y + 0.05 * p.x + 0.03 * p.z + mB.x * 40.0'} + mC.x * 6.0 + T.h * 6.0;
      let gb = m_bed(sy - mB.x * 10.0); let wy2 = m_warpY(sy / 13.0 + 7.0);
      let b1 = (gb.x * 0.35 + (0.5 - gb.y) * 0.6); let aa = saturate(fp / 30.0); let fy = gb.z;
      let b2 = (m_hash1(wy2 + 300.0) - 0.5) * (1.0 - smoothstep(1.5, 5.0, fp));

      let lat = smoothstep(-0.25, 0.2, m_macro(p.xz + gb.x * 900.0, 1400.0, 10.4).x + gb.x * 0.2);
      let ks = ${k('strata')} * amt * mix(0.15, 1.0, lat);

      let foot = (1.0 - smoothstep(0.12, 0.2 + aa, fy)) * (1.0 - 0.6 * aa);

      let wy3 = m_warpY(sy / 4.5 + mD.x * 0.3 + 31.0);
      let b3 = (m_hash1(wy3 + 900.0) - 0.5) * (1.0 - smoothstep(0.6, 1.8, fp)) * ${k('thin')};
      let val = 1.0 + (b1 * 0.9 + b2 * 0.45) * ks + b3 * 0.6 * amt;
      let rusty = (1.0 - smoothstep(0.3, 0.55, gb.y + mB.y * 0.3)) * 0.8 + smoothstep(0.3, 0.45, b2);
      col *= max(val, 0.5) * mix(vec3f(1), vec3f(1.12, 0.97, 0.9), saturate(rusty + foot * 0.4) * ks * 0.7) * mix(vec3f(1), vec3f(1.15, 0.97, 0.9), saturate(b3 * 2.5) * amt);
      T.g *= mix(1.1, 0.8, gb.y * saturate(ks)); T.g.y -= (foot - 0.15) * 0.5 * ks;
      rk2 *= 1.0 - 0.25 * ks * (1.0 - smoothstep(0.0, 0.08 + aa * 0.3, 1.0 - fy));
    }

    let dr = ${k('drainK')};

    let dk = mix(${k('wallK')}, 1.0, select(1.0 - cliffW, 1.0 - amt, rock)) * mix(1.0, ${k('farK')}, smoothstep(0.1, 0.6, fp) * select(1.0, 0.5, rock));
    col *= max(1.0 + (mB.x + mC.y * 0.5) * ${k('broadV')}, 0.3) * mix(dk, 1.0, 0.45); T.sh *= pow(dk, 0.45);
    col *= 1.0 + dr * (clamp(drain, -0.25, 0.4) * 0.5 - curv * 0.12 + RL.w * 0.25 * rK * (1.0 - cliffW));
    ${X.rockV1 ? 'if (rock) { col *= 1.0 + saturate(s.attrs.x) * 0.25; }' : ''}
    if (B.w > 0.03) {
      let lich = m_over(saturate(B.w * 0.5 + (mC.z + mD.z) * 0.5) * smoothstep(0.0, 0.2, B.w), -T.h, soft);
      col = mix(col, mix(vec3f(0.08, 0.09, 0.06), vec3f(0.12, 0.125, 0.1), saturate(0.5 + mD.x * 2.0)) * T.t, lich * 0.5);
      rough = mix(rough, 0.95, lich);
    }
    if (B.z > 0.03) {
      let al = B.z * 1.1 + (mC.y * 0.4 + mD.x * 0.3 + T.h * 0.25) * smoothstep(0.03, 0.3, B.z); let gr = T.t;
      col = mix(col, vec3f(0.17, 0.155, 0.135) * gr, smoothstep(0.35, 0.8, al) * ${k('alt')} * 0.4);
      col = mix(col, vec3f(0.19, 0.13, 0.075) * gr, smoothstep(0.75, 0.95, al) * ${k('alt')} * 0.3);
      col = mix(col, vec3f(0.36, 0.30, 0.13) * gr, smoothstep(1.05, 1.2, al) * ${k('alt')} * 0.45);
    }
    if (!rock && s.lavaDist < 30.0) {

      let nr = 1.0 - smoothstep(0.0, 18.0, s.lavaDist + mC.x * 16.0);
      col = mix(col, vec3f(0.034, 0.033, 0.033) * ${k('levee')} * T.t, nr * ${k('scorch')});
    }
    let gk = rK * (1.0 - ${(1 - K.gulW).toFixed(3)} * cliffW);
    var calm = 0.0;
    if (lw > 0.0) {
      calm = smoothstep(0.3, 0.7, LD.x + (mC.y * 0.5 - T.h * 0.6 - LG.z * 0.3) * saturate(LD.x * 4.0)) * lw * (1.0 - 0.75 * smoothstep(0.7, 1.5, max(broad, slope * 0.7)));
      let grain = mix(T.t, 1.0, 0.6 * calm);
      var c2 = col * exp2(lstr * ${lk('tone')} * lw);
      c2 = mix(c2, c2 * vec3f(0.95, 0.98, 1.05) * ${lk('young')}, LD.w * lw);
      c2 = mix(c2, vec3f(0.050, 0.049, 0.049) * ${lk('ash')} * grain * exp2(lstr * ${lk('tone')}), calm * 0.7);
      let oxw = smoothstep(0.1, 0.8, LD.z + mC.x * 0.3) * ${lk('ox')} * lw;
      c2 = mix(c2, dot(c2, vec3f(0.3, 0.59, 0.11)) * vec3f(1.32, 0.93, 0.76), oxw);
      col = c2;
      let ck = (1.0 - ${lk('calm')} * calm) * mix(1.0, ${lk('farK')}, smoothstep(0.2, 0.8, fp));
      T.g *= ck * (1.0 + 0.25 * LD.w * lw); T.h *= mix(1.0, ck, 0.7); T.t = 1.0 + (T.t - 1.0) * ck;
      T.sh = mix(T.sh, max(T.sh, 0.8), calm * 0.5);
      rough = mix(rough, 0.95, calm);
    }
    col *= mix(select(${k('nearL')}, ${k('nearL')} * ${k('rockL')}, rock), 1.0, smoothstep(0.08, 0.4, fp));
    let gk2 = gk * (1.0 - 0.6 * calm);
    T.g = T.g * mix(1.0, ${k('underMacro')}, saturate(gk2) * smoothstep(0.1, 0.5, fp)) + Rg * gk2 + vec3f(LG.x, 0.0, LG.y) * 3.0 * ${lk('gully')} * lw * (1.0 - smoothstep(0.8, 1.6, broad));
    rk2 *= clamp(1.0 + RL.z * 0.6 * gk2, 0.7, 1.25) * clamp(1.0 + LG.z * ${lk('gcav')} * lw, 0.65, 1.2);
  } else { T.g = Rg * rK; T.h = RL.z; }
    var cv = 1.0 + (T.h * 0.3 + (T.t - 1.0) * 0.3) * ${k('occK')};
  col *= max(1.0 + T.h * ${k('hTone')}, 0.4); T.g *= ${k('bump')};
  var g = T.g; var hh = T.h; var tone = T.t - 1.0;
  cv *= rk2; var shd = T.sh;

  var snow = 0.0;
  if (snowHi > 0.2) {

    let sax = select(select(1, sAx, slope > 1.5), a0, rock);
    let aaS = ${k('aa')} * smoothstep(0.08, 0.8, fp / max(nv0, 0.3) * 0.4);
    let field = snowHi - 0.5 - T.h * 0.3 * (1.0 - 0.75 * aaS) + mD.z * 0.25;
    let edgeW = 0.02 + fp * 0.03 + soft * 0.2 + 0.16 * aaS;
    snow = smoothstep(-edgeW, edgeW, field);
    col *= 1.0 - 0.35 * (1.0 - 0.6 * aaS) * smoothstep(-0.12 - edgeW, 0.0, field);
    if (snow > 0.0) {
      m_lo = true; let ts = m_mat(M_SNOW, sax, sax, 0.0, 0.0); m_lo = false;
      let thick = saturate(field * 5.0);

      let under = g * mix(0.75, ${k('snowUnder')}, thick);
      let lip = (1.0 - thick) * 0.6;
      let sg = under + ts.g * mix(0.4, 1.0, thick) - T.g * lip * 0.5;
      let mm = ashS * ashS * 1.2 * saturate(1.0 + ts.h * 2.0 + mC.x) + (1.0 - thick) * 0.12;
      let sc = mix(vec3f(0.12, 0.115, 0.11), M_ALB[M_SNOW], exp(-mm)) * mix(1.0, ts.t, 0.5);
      col = mix(col, sc, snow); g = mix(g, sg, snow); rough = mix(rough, M_S1[M_SNOW].x, snow);
      cv = mix(cv, clamp(1.0 + RL.z * 0.35, 0.8, 1.15) * mix(0.85, 1.0, thick), snow); shd = mix(shd, 1.0, snow * 0.8);
    }
  }
  ${
    X.contact
      ? `{ let K = m_contact(s);

    let w1 = max(K.z, K.y * K.w * 0.7) * (1.0 - snow);
    if (w1 > 0.01) {
      let wear = smoothstep(0.2, 0.7, w1 + hh * 1.2 + mD.x * 1.2) * saturate(w1 * 5.0);
      col = mix(col, vec3f(0.14, 0.134, 0.128) * (1.0 + tone * 0.6), wear * 0.5); g *= 1.0 - 0.4 * wear;
      rough = mix(rough, 0.88, wear);
    }
    col *= 1.0 - 0.12 * saturate(K.y * 4.5) * (1.0 - snow);
    if (K.x > 0.0) {

      let bed = m_bedLook(p.xz, K);
      let edge = max(m_over(K.x, (bed.tone * 0.5 - hh * 2.6 + mD.y) * K.x * (1.0 - K.x) * 3.5, 0.14), smoothstep(0.85, 0.97, K.x));
      cv = mix(cv, clamp(1.0 + bed.tone * 0.5, 0.6, 1.15), edge);
      shd = mix(shd, clamp(0.97 + bed.tone * 0.15, 0.8, 1.0), edge);
      col = mix(col, bed.col, edge); g = mix(g, bed.g, edge); rough = mix(rough, bed.rough, edge);
      tone = mix(tone, bed.tone * 0.8, edge);
      hh *= 1.0 - edge; snow *= 1.0 - edge; occ0 *= 1.0 - 0.45 * K.y * edge;
    } }`
      : ''
  }
  m.albedo = clamp(col, vec3f(0.008), vec3f(0.95)); m.n = m_normal(n0, g, s.v);
  m.rough = clamp(rough + 0.15 * smoothstep(0.05, 0.8, fp), 0.5, 1.0);
  m.occ = occ0 * clamp(cv, 0.4, 1.2);
  m.sunOcc = clamp(shd * (1.0 + (cv - 1.0) * ${k('sunCav')} + tone * ${k('sunTone')} * (1.0 - snow)), 0.25, 1.0);
  if (!rock) { m.indirect *= mix(${k('bankI')}, 1.0, smoothstep(0.0, 25.0, s.lavaDist)); }
  m.wrap = snow * 0.7; m.spec = mix(select(${k('spec')}, 0.035, id == M_ROPY), 0.02, snow);
  return m_lv(m, lv, lcov);
}
fn m_lv(m0: Material, l: LvOut, c: f32) -> Material {
  if (c <= 0.0) { return m0; }
  var m = m0; m.albedo = mix(m.albedo, l.albedo, c); m.n = normalize(mix(m.n, l.n, c));
  m.rough = mix(m.rough, l.rough, c); m.occ = mix(m.occ, l.occ, c);
  m.emission = min(l.emit, vec3f(80)) * c; m.indirect = mix(m.indirect, 0.25, c); m.ao = 1.0 - c; m.wrap *= 1.0 - c;
  m.sunOcc = mix(m.sunOcc, 1.0, c); m.ext.x = c;
  return m;
}
`
  );
};
