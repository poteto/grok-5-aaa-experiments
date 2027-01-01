export const SURF_WGSL = `
struct SurfIn { mat: u32, uv: vec2f, col: vec3f, wear: f32, grime: f32, soot: f32, wet: f32, ao: f32, aux: f32, seed: f32, wp: vec3f, wn: vec3f, duv: f32 };
struct Surf { alb: vec3f, f0: vec3f, rough: f32, metal: f32, nts: vec3f, cav: f32, emit: vec3f, trans: f32, sheen: f32, coat: f32, coatRough: f32, aniso: f32, alpha: f32 };
const sf_PLAIN: u32 = 0u;
const sf_STEEL: u32 = 1u;
const sf_ALU: u32 = 2u;
const sf_IRON: u32 = 3u;
const sf_GALV: u32 = 4u;
const sf_BRASS: u32 = 5u;
const sf_PAINT: u32 = 6u;
const sf_ENAMEL: u32 = 7u;
const sf_WOOD: u32 = 8u;
const sf_BAMBOO: u32 = 9u;
const sf_WICKER: u32 = 10u;
const sf_CONCRETE: u32 = 11u;
const sf_PLASTER: u32 = 12u;
const sf_BRICK: u32 = 13u;
const sf_TILE: u32 = 14u;
const sf_GROUND: u32 = 15u;
const sf_PLASTIC: u32 = 16u;
const sf_FILM: u32 = 17u;
const sf_CERAMIC: u32 = 18u;
const sf_RUBBER: u32 = 19u;
const sf_CLOTH: u32 = 20u;
const sf_TARP: u32 = 21u;
const sf_SACK: u32 = 22u;
const sf_ROPE: u32 = 23u;
const sf_PAPER: u32 = 24u;
const sf_CARD: u32 = 25u;
const sf_FOAM: u32 = 26u;
const sf_GLASS: u32 = 27u;
const sf_LIQUID: u32 = 28u;
const sf_FOOD: u32 = 29u;
const sf_PRODUCE: u32 = 30u;
const sf_LEAF: u32 = 31u;
const sf_GRAIN: u32 = 32u;
const sf_EMIT: u32 = 33u;
const sf_LABEL: u32 = 34u;
const sf_SIGN: u32 = 35u;
const sf_LANTERN: u32 = 36u;
const sf_MESH: u32 = 37u;
const sf_TAPE: u32 = 38u;
const sf_TERRY: u32 = 39u;
const sf_BURLAP: u32 = 40u;
const sf_N: u32 = 39u;
//
struct sf_D { p: vec4f, k: vec4u, t: vec2f, s: vec4f };
fn sf_def(id: u32) -> sf_D {
  var r = sf_D(vec4f(0.5, 0.3, 0.5, 0.5), vec4u(0u), vec2f(0), vec4f(1.5, 0.8, 1.0, 1.0));
  switch id {
    case 0u: { r.p = vec4f(0.5, 0.3, 0.5, 0.5); r.k = vec4u(0u, 0u, 0u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(1.0, 0.5, 1.0, 1.0); }
    case 1u: { r.p = vec4f(0.4, 0.0, 0.4, 0.6); r.k = vec4u(1u, 1u, 1u, 1u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 2u: { r.p = vec4f(0.3, 0.0, 0.35, 0.7); r.k = vec4u(1u, 2u, 1u, 1u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 3u: { r.p = vec4f(0.4, 0.1, 0.4, 0.5); r.k = vec4u(2u, 3u, 1u, 1u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.5, 2.5, 0.7, 0.5); }
    case 4u: { r.p = vec4f(0.6, 0.0, 1.0, 0.9); r.k = vec4u(3u, 6u, 1u, 1u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 5u: { r.p = vec4f(0.2, 0.0, 0.2, 0.3); r.k = vec4u(4u, 1u, 1u, 1u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 6u: { r.p = vec4f(0.5, 0.1, 0.5, 0.8); r.k = vec4u(6u, 0u, 2u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 7u: { r.p = vec4f(0.3, 0.0, 0.3, 0.6); r.k = vec4u(7u, 0u, 3u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 8u: { r.p = vec4f(0.5, 0.8, 0.5, 0.5); r.k = vec4u(5u, 4u, 6u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.5, 3.0, 0.7, 0.6); }
    case 9u: { r.p = vec4f(0.3, 0.5, 0.3, 0.4); r.k = vec4u(5u, 4u, 6u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.5, 2.5, 0.7, 0.4); }
    case 10u: { r.p = vec4f(0.2, 0.6, 0.25, 0.3); r.k = vec4u(5u, 4u, 6u, 0u); r.t = vec2f(0.05, 0.0); r.s = vec4f(2.0, 1.0, 0.8, 1.0); }
    case 11u: { r.p = vec4f(1.5, 0.9, 1.5, 1.0); r.k = vec4u(10u, 0u, 9u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.4, 2.0, 0.7, 0.5); }
    case 12u: { r.p = vec4f(1.5, 0.8, 1.5, 1.0); r.k = vec4u(10u, 0u, 8u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.2, 1.5, 0.7, 0.3); }
    case 13u: { r.p = vec4f(1.2, 1.0, 1.2, 1.0); r.k = vec4u(10u, 0u, 9u, 2u); r.t = vec2f(0.0, 0.0); r.s = vec4f(2.0, 0.8, 0.8, 1.0); }
    case 14u: { r.p = vec4f(0.6, 0.05, 0.6, 0.9); r.k = vec4u(7u, 0u, 4u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(1.5, 1.0, 1.0, 1.0); }
    case 15u: { r.p = vec4f(2.0, 0.8, 2.0, 0.0); r.k = vec4u(8u, 0u, 9u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(2.5, 1.2, 0.8, 1.0); }
    case 16u: { r.p = vec4f(0.3, 0.0, 0.3, 0.6); r.k = vec4u(0u, 5u, 5u, 0u); r.t = vec2f(0.05, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 17u: { r.p = vec4f(0.3, 0.0, 0.3, 0.4); r.k = vec4u(0u, 5u, 5u, 0u); r.t = vec2f(0.5, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 18u: { r.p = vec4f(0.3, 0.0, 0.3, 0.6); r.k = vec4u(7u, 0u, 4u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 19u: { r.p = vec4f(0.2, 0.1, 0.2, 0.3); r.k = vec4u(0u, 5u, 5u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(1.5, 1.0, 0.9, 1.0); }
    case 20u: { r.p = vec4f(0.2, 1.0, 0.3, 0.3); r.k = vec4u(5u, 4u, 7u, 0u); r.t = vec2f(0.12, 0.5); r.s = vec4f(0.0, 3.0, 0.7, 0.6); }
    case 21u: { r.p = vec4f(0.5, 0.2, 0.6, 0.8); r.k = vec4u(0u, 5u, 7u, 0u); r.t = vec2f(0.2, 0.1); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 22u: { r.p = vec4f(0.3, 0.5, 0.4, 0.4); r.k = vec4u(5u, 5u, 7u, 0u); r.t = vec2f(0.05, 0.2); r.s = vec4f(0.5, 2.5, 0.7, 0.6); }
    case 23u: { r.p = vec4f(0.05, 1.0, 0.1, 0.2); r.k = vec4u(5u, 4u, 7u, 0u); r.t = vec2f(0.0, 0.3); r.s = vec4f(2.0, 0.8, 0.8, 1.0); }
    case 24u: { r.p = vec4f(0.3, 1.0, 0.3, 0.4); r.k = vec4u(5u, 4u, 7u, 0u); r.t = vec2f(0.3, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 25u: { r.p = vec4f(0.4, 1.0, 0.4, 0.4); r.k = vec4u(5u, 4u, 7u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    case 26u: { r.p = vec4f(0.2, 0.3, 0.25, 0.4); r.k = vec4u(5u, 5u, 7u, 0u); r.t = vec2f(0.1, 0.0); r.s = vec4f(1.5, 1.5, 0.9, 1.0); }
    case 27u: { r.p = vec4f(0.3, 0.0, 0.3, 0.7); r.k = vec4u(0u, 0u, 0u, 0u); r.t = vec2f(0.3, 0.0); r.s = vec4f(0.0, 0.0, 1.0, 1.0); }
    case 28u: { r.p = vec4f(0.3, 0.0, 0.3, 0.0); r.k = vec4u(11u, 0u, 10u, 0u); r.t = vec2f(0.3, 0.0); r.s = vec4f(0.0, 0.0, 1.0, 1.0); }
    case 29u: { r.p = vec4f(0.15, 0.3, 0.15, 0.0); r.k = vec4u(9u, 4u, 10u, 0u); r.t = vec2f(0.1, 0.0); r.s = vec4f(1.5, 0.8, 0.8, 1.0); }
    case 30u: { r.p = vec4f(0.1, 0.1, 0.12, 0.0); r.k = vec4u(9u, 4u, 10u, 0u); r.t = vec2f(0.08, 0.0); r.s = vec4f(1.5, 0.8, 1.0, 1.0); }
    case 31u: { r.p = vec4f(0.15, 0.1, 0.15, 0.0); r.k = vec4u(9u, 4u, 10u, 0u); r.t = vec2f(0.4, 0.0); r.s = vec4f(1.5, 0.8, 0.9, 1.0); }
    case 32u: { r.p = vec4f(0.1, 0.8, 0.12, 0.0); r.k = vec4u(9u, 4u, 10u, 0u); r.t = vec2f(0.05, 0.0); r.s = vec4f(1.5, 0.8, 0.8, 1.0); }
    case 33u: { r.p = vec4f(0.5, 0.0, 0.5, 0.0); r.k = vec4u(11u, 0u, 10u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 0.0, 1.0, 1.0); }
    case 34u: { r.p = vec4f(1.0, 0.6, 0.3, 0.6); r.k = vec4u(5u, 4u, 7u, 2u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 1.5, 0.9, 0.5); }
    case 35u: { r.p = vec4f(1.0, 0.1, 0.8, 0.9); r.k = vec4u(0u, 0u, 0u, 2u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 0.0, 1.0, 1.0); }
    case 36u: { r.p = vec4f(0.3, 0.6, 0.3, 0.4); r.k = vec4u(5u, 4u, 7u, 0u); r.t = vec2f(0.5, 0.0); r.s = vec4f(1.5, 0.8, 1.0, 1.0); }
    case 37u: { r.p = vec4f(0.05, 0.0, 0.1, 0.3); r.k = vec4u(1u, 1u, 1u, 0u); r.t = vec2f(0.0, 0.0); r.s = vec4f(0.0, 0.0, 1.0, 1.0); }
    case 38u: { r.p = vec4f(0.2, 0.3, 0.2, 0.3); r.k = vec4u(5u, 5u, 7u, 0u); r.t = vec2f(0.1, 0.0); r.s = vec4f(0.0, 2.5, 0.7, 0.3); }
    default: {}
  }
  return r;
}

fn sf_sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sf_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sf_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn sf_h(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn sf_h2(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
//
fn sf_cov(a: f32, f: f32, w: f32) -> f32 { let t = mix(1.0 + w, -w, sf_sat(a)); return sf_ss(t - w, t + w, f); }
//
fn sf_rank(a: f32, r: f32) -> f32 { let t = 1.0 - a; return sf_ss(t - 0.03, t + 0.03, r) * sf_ss(0.02, 0.08, r) * sf_ss(0.0, 0.05, a); }
fn sf_n(b: vec2f) -> vec2f { return b * 2.0 - 1.0; }
//
fn sf_gtint(k: vec3f, v: f32) -> vec3f { let m = (k.x + k.y + k.z) / 3.0; return mix(vec3f(m), k, 0.15 + 0.45 * v) * mix(vec3f(1.04, 1.0, 0.95), vec3f(1.0), v); }

//
struct sf_S { alb: vec3f, f0: vec3f, r: f32, m: f32, n: vec2f, cav: f32, por: f32, coat: f32, cr: f32, an: f32 };
//
fn sf_over(s: ptr<function, sf_S>, c: f32, col: vec3f, r: f32) {
  (*s).alb = mix((*s).alb, col, c); (*s).f0 = mix((*s).f0, vec3f(0.04), c); (*s).r = mix((*s).r, r, c);
  (*s).m = (*s).m * (1.0 - c); (*s).coat *= 1.0 - c; (*s).an *= 1.0 - c;
}
fn sf_metal(s: ptr<function, sf_S>, c: f32, f0: vec3f, r: f32) {
  (*s).alb = (*s).alb * (1.0 - c); (*s).f0 = mix((*s).f0, f0, c); (*s).r = mix((*s).r, r, c);
  (*s).m = mix((*s).m, 1.0, c); (*s).coat *= 1.0 - c;
}
fn sf_rust(t: f32, v: f32) -> vec3f {
  //
  let a = mix(vec3f(0.05, 0.038, 0.032), vec3f(0.11, 0.072, 0.052), sf_sat(t));
  return mix(a, vec3f(0.17, 0.10, 0.062), sf_ss(0.8, 1.2, v) * 0.5);
}
fn sf_tint(t: f32) -> vec3f { //
  var c = mix(vec3f(1.0), vec3f(1.0, 0.86, 0.58), sf_ss(0.0, 0.25, t));
  c = mix(c, vec3f(0.85, 0.58, 0.36), sf_ss(0.25, 0.45, t));
  c = mix(c, vec3f(0.62, 0.45, 0.58), sf_ss(0.45, 0.62, t));
  c = mix(c, vec3f(0.45, 0.52, 0.72), sf_ss(0.62, 0.8, t));
  return mix(c, vec3f(0.5, 0.47, 0.45), sf_ss(0.8, 1.0, t));
}

//
fn sf_patch(q: vec2f, cell: vec2f, prob: f32, salt: f32, rough: f32, soft: f32) -> vec3f {
  let c = floor(q / cell); let h = sf_h2(c + salt); let h2 = sf_h2(c + salt + 31.7);
  if (h.x > prob) { return vec3f(0.0, 0.0, h2.x); }
  let half = cell * (0.14 + 0.2 * h2);
  let ctr = (c + 0.5) * cell + (sf_h2(c + salt + 7.1) - 0.5) * (cell - 2.0 * half) * 0.8;
  var d = q - ctr; let an = (h.y - 0.5) * 0.12; d = vec2f(d.x + d.y * an, d.y - d.x * an);
  let e = abs(d) - half; let sd = max(e.x, e.y) + rough;
  return vec3f(1.0 - sf_ss(-soft, soft, sd), 1.0 - sf_ss(0.0, 0.012 + soft, abs(sd)), fract(h.y * 7.3 + h2.x * 3.1));
}

//
fn sf_veil(m: f32, b: f32, k: f32) -> f32 { return clamp(m + (b - 0.5) * k * 4.0 * m * (1.0 - m), 0.0, 1.0); }
fn sf_mixb(a: f32, b: f32, k: f32) -> f32 { return clamp(0.5 + (mix(a, b, k) - 0.5) * inverseSqrt((1.0 - k) * (1.0 - k) + k * k), 0.0, 1.0); }
fn sf_ramp(m: f32, a: f32) -> f32 { return clamp((m - a) / (1.0 - a), 0.0, 1.0); }
fn sf_new() -> Surf { var o: Surf; o.alpha = 1.0; o.coatRough = 0.1; o.cav = 1.0; o.f0 = vec3f(0.04); o.nts = vec3f(0, 0, 1); o.rough = 0.5; return o; }
fn sf_fin(s: Surf, n: vec2f) -> Surf {
  var o = s;
  o.alb = clamp(o.alb, vec3f(0), vec3f(1)); o.f0 = clamp(o.f0, vec3f(0), vec3f(1)); o.rough = clamp(o.rough, 0.04, 1.0);
  o.nts = normalize(vec3f(n, sqrt(max(1.0 - dot(n, n), 0.05))));
  o.cav = sf_sat(o.cav); o.coat = sf_sat(o.coat); o.aniso = sf_sat(o.aniso); o.trans = sf_sat(o.trans); o.sheen = sf_sat(o.sheen); o.metal = sf_sat(o.metal);
  return o;
}
fn sf_lay(s: ptr<function, Surf>, c: f32, col: vec3f, r: f32) {
  (*s).alb = mix((*s).alb, col, c); (*s).f0 = mix((*s).f0, vec3f(0.04), c); (*s).rough = mix((*s).rough, r, c);
  (*s).metal *= 1.0 - c; (*s).coat *= 1.0 - c; (*s).aniso *= 1.0 - c;
}
//
fn sf_temper(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.08, 0.9, 0.58), sf_ss(0.0, 0.22, t));
  c = mix(c, vec3f(1.0, 0.7, 0.36), sf_ss(0.2, 0.4, t));
  c = mix(c, vec3f(0.78, 0.46, 0.36), sf_ss(0.38, 0.54, t));
  c = mix(c, vec3f(0.62, 0.46, 0.62), sf_ss(0.52, 0.66, t));
  c = mix(c, vec3f(0.48, 0.58, 0.8), sf_ss(0.64, 0.8, t));
  return mix(c, vec3f(0.5, 0.52, 0.56), sf_ss(0.82, 1.0, t));
}
//
fn sf_grav(wp: vec3f, wn: vec3f) -> vec2f {
  let a = vec2f(0.9659, 0.2588); let b = vec2f(-0.2588, 0.9659);
  return vec2f(select(dot(wp.xz, a), dot(wp.xz, b), abs(dot(wn.xz, a)) > abs(dot(wn.xz, b))), wp.y);
}
fn sf_off(seed: f32) -> vec2f { return fract(vec2f(seed * 7.31 + 0.13, seed * 3.17 + 0.71) * vec2f(1.0, 1.618)); }

//
fn sf_steel(i: SurfIn) -> Surf {
  var o = sf_new();
  let isAl = i.mat == sf_ALU;
  let tile = select(0.4, 0.3, isAl);
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let ax = sf_sat(i.aux);
  let wall = 1.0 - sf_ss(0.5, 0.85, abs(i.wn.y));
  let far = sf_ss(0.002, 0.012, i.duv);
  let tuv = i.uv / tile + off;
  let A = texA(i.mat, tuv); let B = texB(i.mat, tuv);
  let grain = B.a - 0.5;
  var n = sf_n(B.xy) * (1.0 - 0.5 * far);
  //
  let body = mix(i.col, vec3f(sf_lum(i.col)) * vec3f(0.98, 1.0, 1.03), 0.6) * select(1.12, 1.0, isAl);
  let f00 = min(body * A.rgb * 2.0, vec3f(0.95));
  o.f0 = f00; o.metal = 1.0;
  o.rough = B.b + 0.04 + ax * select(0.2, 0.16, isAl);
  o.aniso = select(0.6, 0.5, isAl) * (1.0 - 0.4 * ax);
  let r0 = o.rough; let n0 = n; let an0 = o.aniso;

  if (wear + grime + soot + wet > 0.001) {
    let ms = select(0.62, 0.45, isAl);
    let K = texM(5u, i.uv / ms + off2);                 //
    let mac = texM(3u, i.uv / 2.3 + off * 1.3);
    var G = vec4f(0.0, 0.5, 0.0, 0.0);
    if (wall > 0.01) { G = texM(10u, sf_grav(i.wp, i.wn) / (ms * 1.1) + off); }
    let occl = 1.0 - sf_sat(i.ao);
    let wipe = K.r * (1.0 - wall * 0.6);
    let scr = K.g * (1.0 - far * 0.7);
    let filmF = sf_mixb(sf_mixb(K.b, mac.x, 0.3), G.g, 0.6 * wall);
    let holdF = sf_mixb(sf_mixb(K.a, mac.y, 0.25), G.g, 0.65 * wall);

    //
    let heat = sf_sat(soot + ((mac.z - 0.5) * 0.12 + (K.b - 0.5) * 0.05 + grain * 0.04) * sf_ss(0.0, 0.2, soot));
    if (soot > 0.001) {
      if (isAl) {
        o.f0 *= mix(vec3f(1), vec3f(0.86, 0.7, 0.48), sf_ss(0.0, 0.45, heat));
        o.f0 *= mix(vec3f(1), vec3f(0.62, 0.55, 0.5), sf_ss(0.4, 0.9, heat));
      } else {
        o.f0 *= mix(vec3f(1), sf_temper((heat - 0.03) * 1.45), 0.85 - 0.4 * wall);
      }
      o.rough += 0.06 * heat;
    }
    let f0t = o.f0;

    //
    let g = sf_sat(grime + occl * 0.15 * grime);
    let film = sf_veil(g * 0.8, filmF - wipe * 0.4, 0.7);
    let run = G.r * wall * sf_ss(0.1, 0.6, g + (G.g - 0.5) * 0.4);
    let amber = select(vec3f(0.22, 0.42, 0.8), vec3f(0.3, 0.42, 0.62), isAl);
    o.f0 *= exp(-amber * (film * 0.9 + run * 1.2));
    o.rough = mix(o.rough, 0.4 + (K.b - 0.5) * 0.1, film * 0.7);
    o.aniso *= 1.0 - 0.5 * film;
    if (isAl) { sf_lay(&o, sf_veil(g, sf_mixb(mac.w, K.b, 0.5), 0.6) * 0.22, vec3f(0.3, 0.29, 0.27), 0.7); }
    //
    let spat = G.a * wall * sf_ss(0.15, 0.7, g) * (1.0 - far);
    let thickA = sf_ramp(g, 0.55) * 0.5;
    let thick = max(sf_cov(thickA, filmF - wipe * 0.3 + grain * 0.1, 0.15 + far * 0.2) * 0.8, max(run * 0.7, spat * 0.6));
    let gc = mix(vec3f(0.08, 0.05, 0.025), vec3f(0.03, 0.022, 0.016), sf_sat(g * 0.8 + heat + (K.a - 0.5)));
    //
    let heavy = sf_ss(0.5, 1.15, g * (0.8 + 0.4 * filmF) + run * 0.2) * wall * select(1.0, 0.6, isAl);
    sf_lay(&o, max(thick * 0.85, heavy * 0.6), mix(gc, vec3f(0.06, 0.052, 0.045), wall * 0.6), 0.45 + 0.15 * K.a);

    //
    var crust = 0.0;
    if (soot > 0.001) {
      //
      let bake = heat + select(0.45, 0.12, isAl) * sf_ss(0.2, 0.8, g) * sf_ss(0.05, 0.25, soot) * wall;
      let ca = sf_ss(0.5, 1.1, bake + (g - 0.6) * 0.2);
      //
      let cf = sf_sat(holdF + (G.r - 0.2) * 0.3 * wall);
      let depth = ca * 1.2 - 0.2 - (1.0 - cf) * 0.6;
      let fringe = sf_ss(-0.2, 0.0, depth) * sf_ss(0.4, 0.6, heat);
      sf_lay(&o, fringe * 0.6, vec3f(0.03, 0.02, 0.013), 0.5);
      let ew = 0.05 + far * 0.2 + wall * 0.08;
      crust = sf_ss(-ew, ew, depth) * sf_ss(0.0, 0.05, ca);
      //
      let veil = sf_ss(select(0.15, 0.4, isAl), select(0.6, 0.85, isAl), bake + (G.g - 0.5) * 0.35 + (G.r - 0.2) * 0.25) * wall;
      sf_lay(&o, veil * 0.85, mix(vec3f(0.075, 0.062, 0.052), vec3f(0.04, 0.036, 0.033), sf_ss(0.5, 1.1, bake)), 0.5);
      if (crust > 0.01) {
        let C = texM(8u, i.uv / (ms * 0.6) + off.yx);
        let glassy = sf_ss(0.6, 0.9, C.a);
        var cc = mix(vec3f(0.007, 0.0065, 0.006), vec3f(0.022, 0.017, 0.013), sf_sat(C.b * 1.3 - 0.3 + (1.0 - ca) * 0.4)) * (1.0 + 1.5 * wall);
        cc = mix(cc, vec3f(0.05, 0.048, 0.046), sf_ss(0.2, 0.05, C.a) * 0.25);
        sf_lay(&o, crust, cc, mix(0.75, 0.42, glassy));
        o.f0 = mix(o.f0, vec3f(mix(0.012, 0.035, glassy)), crust);
        n = mix(n, sf_n(C.xy) * (0.35 + 0.45 * ca) * (1.0 - 0.5 * wall), crust);
        o.cav = mix(o.cav, mix(0.45 + 0.5 * C.b, 0.9, wall), crust);
      }
    }

    //
    let edge = sf_ss(0.65, 0.95, wear + (K.b - 0.5) * 0.15);
    let rub = sf_veil(wear, sf_mixb(1.0 - K.b, mac.w, 0.4) + wipe * 0.4, 0.7);
    let cut = max(max(rub * rub * (0.8 - 0.5 * wall) * (1.0 - 0.8 * crust), scr * sf_ss(0.1, 0.6, wear) * 0.7 * (1.0 - 0.6 * crust)), edge);
    let bright = min(mix(f0t, f00, max(edge, 0.3)) * 1.12 + 0.03, vec3f(0.95));
    o.alb *= 1.0 - cut; o.f0 = mix(o.f0, bright, cut); o.metal = mix(o.metal, 1.0, cut);
    o.rough = mix(o.rough, max(mix(r0 + 0.04, r0 * 0.85, edge) + scr * 0.06, 0.24), cut);
    o.aniso = mix(o.aniso, an0 * (1.0 - 0.5 * scr), cut);
    n = mix(n, n0, cut); o.cav = mix(o.cav, 1.0, cut);
    o.f0 *= 1.0 + scr * 0.15 * o.metal;

    if (wet > 0.001) {
      let w = sf_ss(0.1, 0.7, wet + (K.b - 0.5) * 0.4) * sf_ss(0.0, 0.15, wet);
      o.coat = w * 0.9; o.coatRough = 0.08; o.alb *= 1.0 - 0.3 * w;
      o.rough = mix(o.rough, min(o.rough, 0.2), w * o.metal * 0.6);
    }
  }
  //
  o.rough = max(o.rough, mix(0.375, 0.3, wall));
  return sf_fin(o, n);
}

//
fn sf_cloth(i: SurfIn) -> Surf {
  var o = sf_new();
  let pat = i32(round(i.aux));
  let isTarp = i.mat == sf_TARP; let isSack = i.mat == sf_SACK; let isCloth = i.mat == sf_CLOTH;
  let terry = isCloth && pat == 3;
  var layer = i.mat; var tile = 0.2;
  if (terry) { layer = sf_TERRY; }
  if (isTarp) { tile = 0.5; }
  if (isSack) { tile = 0.3; if (pat == 1) { layer = sf_BURLAP; } }
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let far = sf_ss(0.002, 0.015, i.duv);
  let A = texA(layer, i.uv / tile + off); let B = texB(layer, i.uv / tile + off);
  let mul = A.rgb * 2.0;
  let relief = clamp((0.7 - B.a) * 2.5, -1.0, 1.0);
  var c = i.col * mul;
  var n = sf_n(B.xy) * select(select(1.0, 1.4, terry), 1.2, !isCloth);
  o.rough = B.b; o.cav = mix(1.0, B.a, 0.6);
  o.sheen = select(select(0.6, 0.9, terry), select(0.25, 0.3, isSack), !isCloth);
  o.trans = select(select(0.15, 0.04, terry), select(0.22, 0.06, isSack), !isCloth);

  let q = i.uv + off; let wv = (A.a - 0.5) * 0.004;
  if (isCloth && pat == 1) { let f = fract((q.x + wv) / 0.04); let e = 0.02 + far * 0.2;
    let st = sf_ss(0.1 - e, 0.1 + e, f) * (1.0 - sf_ss(0.5 - e, 0.5 + e, f)); let st2 = sf_ss(0.7 - e, 0.7 + e, f) * (1.0 - sf_ss(0.78 - e, 0.78 + e, f));
    c = mix(c, vec3f(0.6, 0.58, 0.53) * mul, max(st, st2) * 0.9); }
  if (isCloth && pat == 2) {
    let cq = (q + wv) / 0.024; let pw = i.duv / 0.024 + 0.015; let a = abs(fract(cq) - 0.5);
    let k = (mix(sf_ss(0.25 + pw, 0.25 - pw, a.x), 0.5, sf_ss(0.2, 0.5, pw)) + mix(sf_ss(0.25 + pw, 0.25 - pw, a.y), 0.5, sf_ss(0.2, 0.5, pw))) * 0.5;
    let white = mix(vec3f(0.62, 0.6, 0.55), i.col, 0.08);
    c = mix(mix(white, mix(white, i.col, 0.55), sf_sat(k * 2.0)), i.col * 0.85, sf_sat(k * 2.0 - 1.0)) * mul; }
  if (terry) {
    //
    let hv = fract(off * vec2f(5.3, 9.1) + 0.21);
    let t = fract((i.uv.y + wv * 0.5) / 0.36 + hv.y) * 0.36;
    let e = i.duv + 0.001;
    let band = sf_ss(0.0, e, t) * (1.0 - sf_ss(0.036, 0.036 + e, t));
    let ph = t * 1100.0; let rk = 1.0 - sf_ss(0.0015, 0.004, i.duv);
    let rib = sin(ph) * rk;
    let l0 = sf_lum(i.col);
    var dye = select(select(vec3f(0.36, 0.06, 0.05), vec3f(0.06, 0.11, 0.28), hv.y > 0.33), vec3f(0.07, 0.2, 0.11), hv.y > 0.66);
    dye = mix(vec3f(0.5, 0.48, 0.43), dye, sf_ss(0.12, 0.25, l0));
    let s1 = sf_ss(0.008, 0.008 + e, t) * (1.0 - sf_ss(0.017, 0.017 + e, t));
    let s2 = sf_ss(0.023, 0.023 + e, t) * (1.0 - sf_ss(0.027, 0.027 + e, t));
    let flat = i.col * (0.9 + 0.1 * rib);
    let dyed = select(0.0, max(s1, s2) * 0.8, hv.x < 0.5);
    c = mix(c, mix(flat, mix(dye, i.col, 0.3) * (0.95 + 0.08 * rib), dyed), band);
    n = mix(n, vec2f(0.0, cos(ph) * 0.25 * rk), band); o.cav = mix(o.cav, 0.9 + 0.1 * rib, band); o.sheen *= 1.0 - 0.4 * band;
  }
  if (isTarp && pat == 1) { let f = fract((i.uv.x + off.x) / 0.25); let st = sf_ss(0.0, 0.01, f) * (1.0 - sf_ss(0.4, 0.41, f)); let st2 = sf_ss(0.6, 0.61, f) * (1.0 - sf_ss(0.7, 0.71, f));
    c = mix(c, vec3f(0.6, 0.6, 0.58) * mul, max(st, st2 * 0.6)); }

  //
  let fs = select(select(0.7, 1.8, isTarp), 0.8, isSack);
  let F = texM(11u, i.uv / fs + off2);
  let fold = F.b * 2.0 - 1.0;
  let fk = select(select(0.3, 0.8, isTarp), 1.0, isSack);
  n += sf_n(F.xy) * fk;
  c *= 1.0 + fold * select(0.07, 0.12, !isCloth);
  o.cav *= 1.0 - sf_sat(-fold) * 0.25;

  let S = texM(9u, i.uv / select(0.5, 1.3, isTarp) + off * 1.7);
  let M = texM(3u, i.uv / select(1.6, 4.5, isTarp) + off2 * 2.1);
  let mot = sf_mixb(S.b, M.x, 0.4);

  //
  let age = sf_sat(0.1 + wear * 1.1 + grime * 0.15);
  let fd = sf_veil(age, sf_sat(sf_mixb(M.y, S.b, 0.3) + fold * 0.3 - relief * 0.2), 0.7);
  let l = sf_lum(c);
  let faded = mix(vec3f(l), c, 0.6) * 1.25 + 0.004;
  c = mix(c, faded, fd * 0.6);
  //
  let pill = F.a * sf_ss(0.1, 0.6, age + (M.w - 0.5)) * (1.0 - far);
  c = mix(c, c * 1.25 + 0.006, pill * select(0.5, 0.25, isTarp));
  o.rough = mix(o.rough, max(o.rough, 0.7), fd * 0.6);
  o.trans += fd * 0.08;

  //
  let occl = 1.0 - sf_sat(i.ao);
  let g = sf_sat(grime + occl * 0.2);
  let soil = sf_veil(g * 0.8, sf_sat(mot + relief * 0.2 - fold * 0.3), 0.5);
  let on = sf_rank(g * 1.1 + (M.z - 0.5) * 0.4, S.g);
  let stain = S.r * on * (1.0 + relief * 0.4);
  let spot = S.a * sf_ss(0.2, 0.7, g + (M.w - 0.5) * 0.5);
  let hue = fract(off.x * 3.7);
  let tint = mix(vec3f(0.55, 0.72, 1.05), vec3f(0.7, 0.74, 0.8), select(hue * 0.7, 0.8, isTarp));
  c *= exp(-tint * (soil * 0.7 + stain * 1.0 + spot * 0.6));
  let heavy = sf_veil(sf_ramp(g, 0.5), mot, 0.55);
  c = mix(c, c * 0.55 + vec3f(0.008, 0.007, 0.006), heavy * 0.7);
  //
  let dark = 1.0 - sf_ss(0.03, 0.15, l);
  c = mix(c, c + vec3f(0.005, 0.0045, 0.004), dark * sf_sat(stain * 0.6 + soil * 0.3));
  o.rough = mix(o.rough, select(0.8, 0.65, isTarp), sf_sat(stain) * 0.4);
  o.sheen *= 1.0 - 0.5 * sf_sat(soil + stain); o.trans *= 1.0 - 0.5 * soil;

  if (soot > 0.001) {
    let sd = sf_veil(soot, mot, 0.35);
    c = mix(c * mix(vec3f(1), vec3f(0.72, 0.66, 0.6), sf_sat(sd * 2.0)), vec3f(0.03, 0.028, 0.027), sd * sd * 0.9);
    o.sheen *= 1.0 - sd; o.trans *= 1.0 - 0.8 * sd;
  }
  if (wet > 0.001) {
    let w = sf_veil(wet, mot, 0.6);
    if (isTarp || (isSack && pat != 1)) { o.coat = w * 0.6; o.coatRough = 0.2; c *= 1.0 - 0.15 * w; }
    else { c = mix(c, c * 0.5145 / (1.0 - 0.475 * c) * 0.75, w); o.sheen *= 1.0 - 0.7 * w; o.rough = mix(o.rough, 0.6, sf_ss(0.5, 1.0, wet)); o.trans *= 1.0 + w; }
  }
  o.alb = c;
  return sf_fin(o, n);
}

//
fn sf_filmS(i: SurfIn) -> Surf {
  var o = sf_new();
  let off = sf_off(i.seed); let ax = sf_sat(i.aux);
  let A = texA(sf_FILM, i.uv / 0.3 + off); let B = texB(sf_FILM, i.uv / 0.3 + off);
  let cr = B.a - 0.5;
  var c = i.col * A.rgb * 2.0;
  //
  c *= 1.0 - 0.25 * ax * (1.0 - cr);
  o.rough = B.b + 0.08; o.f0 = vec3f(0.04);
  o.coat = 0.35; o.coatRough = 0.2 + 0.06 * (0.5 - cr);
  o.trans = 0.35 + ax * 0.6 + cr * 0.2;
  o.sheen = 0.25;
  let g = sf_sat(i.grime); let wear = sf_sat(i.wear); let soot = sf_sat(i.soot);
  if (g + wear + soot > 0.01) {
    let S = texM(9u, i.uv / 0.45 + off.yx);
    let d = sf_veil(g * 0.8, S.b, 0.7);
    let st = S.r * sf_rank(g, S.g);
    c *= exp(-vec3f(0.4, 0.5, 0.7) * (d * 0.7 + st * 0.8 + S.a * g * 0.6));
    o.coat *= 1.0 - 0.5 * d; o.trans *= 1.0 - 0.4 * d;
    o.rough += 0.2 * sf_veil(wear, S.b, 0.6);
    let sd = sf_veil(soot, S.b, 0.5);
    c = mix(c, vec3f(0.03), sd * sd); o.trans *= 1.0 - sd; o.coat *= 1.0 - sd;
  }
  o.alb = c;
  return sf_fin(o, sf_n(B.xy) * 0.8);
}

//
fn sf_wood(i: SurfIn) -> Surf {
  var o = sf_new();
  let isB = i.mat == sf_BAMBOO;
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let ax = select(sf_sat(i.aux), 0.0, isB);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let tuv = i.uv / select(0.5, 0.3, isB) + off;
  let A = texA(sf_WOOD + select(0u, 1u, isB), tuv); let B = texB(sf_WOOD + select(0u, 1u, isB), tuv);
  let relief = clamp((select(0.62, 0.7, isB) - B.a) * 2.5, -1.0, 1.0);   //
  //
  let l0 = max(sf_lum(i.col), 0.01);
  let lift = select(clamp(pow(0.2 / l0, 0.45), 1.0, 1.7), 1.1, isB);
  let body = i.col * lift;
  var c = body * A.rgb * 2.0;
  var n = sf_n(B.xy) * 1.1;
  o.rough = mix(B.b, 0.4, ax); o.cav = mix(1.0, B.a, 0.6); o.coat = ax * 0.7; o.coatRough = 0.2;
  c = mix(c, c * c / max(sf_lum(c), 0.05) * 0.85, ax * 0.4);
  let raw = 1.0 - ax;
  let W = texA(sf_LABEL, i.uv / select(0.75, 0.45, isB) + off2);   //
  let fresh = c;
  //
  let grey = sf_veil(sf_sat(0.3 + wear * 0.5) * raw, W.b, 0.7) * select(1.0, 0.3, isB);
  c = mix(c, vec3f(sf_lum(c)) * vec3f(1.04, 1.0, 0.94) * 1.3 + 0.006, grey * 0.55);
  o.rough = mix(o.rough, 0.9, grey * 0.6);
  //
  let g = sf_sat(grime + (1.0 - sf_sat(i.ao)) * 0.2);
  let gb = sf_sat(W.r + relief * 0.25);
  let soak = sf_veil(g * 0.85, gb, 0.6);
  c = mix(c, c * 0.5145 / (1.0 - 0.475 * c) * vec3f(1.0, 0.92, 0.82), soak);
  let deep = sf_veil(sf_ramp(g, 0.5), gb, 0.6);
  c = mix(c, c * 0.55 + vec3f(0.008, 0.006, 0.004), deep * 0.8);
  o.rough = mix(o.rough, 0.45 + 0.15 * relief, soak * 0.8);
  o.coat *= 1.0 - 0.5 * soak;
  //
  let pol = sf_veil(wear, sf_sat(W.g - relief * 0.45), 1.0);
  let bare = mix(fresh, vec3f(sf_lum(fresh)), 0.25) * vec3f(1.35, 1.25, 1.12) + vec3f(0.014, 0.011, 0.007);
  c = mix(c, bare, pol * 0.7);
  //
  c *= 1.0 - 0.3 * sf_sat(relief * 1.5) * sf_sat(g * 1.3);
  o.rough = mix(o.rough, 0.38, pol); n *= 1.0 - 0.4 * pol; o.aniso = pol * 0.3; o.coat *= 1.0 - pol * 0.7;
  if (soot > 0.001) {
    let sb = sf_sat(W.a + relief * 0.15);
    let t = sf_veil(sf_sat(soot * 1.4), sb, 0.5);
    c *= mix(vec3f(1), vec3f(0.55, 0.45, 0.38), t);
    let ch = sf_cov(sf_ss(0.35, 1.0, soot), sb, 0.2);
    c = mix(c, vec3f(0.03, 0.027, 0.025) * (1.0 - relief * 0.5), ch * 0.85); o.rough = mix(o.rough, 0.85, ch); o.coat *= 1.0 - ch;
  }
  if (wet > 0.001) {
    let w = sf_veil(wet, gb, 0.6);
    c = mix(c, c * 0.5145 / (1.0 - 0.475 * c) * 0.85, w * (0.3 + 0.7 * raw));
    let sh = sf_ss(0.4, 0.9, wet) * w;
    o.coat = max(o.coat, sh * 0.8); o.coatRough = mix(o.coatRough, 0.1, sh); o.rough = mix(o.rough, 0.4, w);
  }
  o.alb = c;
  return sf_fin(o, n);
}

//
fn sf_ground(i: SurfIn) -> Surf {
  var o = sf_new();
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let far = sf_ss(0.002, 0.02, i.duv);
  let mac = texM(3u, i.wp.xz / 5.3 + off2);
  let tuv = i.uv / 2.0 + off;
  let k = mac.z * 6.0; let ki = floor(k); let kf = k - ki;
  let u1 = tuv + sf_h2(vec2f(ki, 3.1)); let u2 = tuv + sf_h2(vec2f(ki + 1.0, 3.1));
  let A1 = texA(sf_GROUND, u1); let A2 = texA(sf_GROUND, u2);
  let bl = sf_ss(0.35, 0.65, kf + (A2.a - A1.a) * 0.6);
  let A = mix(A1, A2, bl);
  let B = texB(sf_GROUND, select(u1, u2, bl > 0.5));
  let h = A.a;
  let relief = clamp((0.5 - h) * 2.5 + (0.8 - B.a) * 1.2, -1.0, 1.0);
  var c = i.col * A.rgb * 2.0 * (0.85 + 0.3 * mac.x) * (0.92 + 0.16 * mac.w);
  c = mix(c, c * vec3f(1.04, 1.0, 0.96), mac.y);
  var n = sf_n(B.xy); o.rough = B.b + (mac.w - 0.5) * 0.1; o.cav = B.a;
  let rp = sf_patch(i.wp.xz + off * 9.0, vec2f(3.4, 2.8), 0.35, 17.0, (mac.w - 0.5) * 0.15 + (h - 0.5) * 0.1, 0.02);
  c = mix(c, mix(c * 0.8, mix(c, vec3f(sf_lum(c)), 0.6) * 1.25, step(0.6, rp.z)), rp.x * 0.8) * (1.0 - 0.15 * rp.y);
  o.rough = mix(o.rough, o.rough - 0.06, rp.x); n *= 1.0 - 0.4 * rp.x;

  // r basin, g broken shore, b fine shore, a ripples
  let W = texA(sf_MESH, i.uv / 3.2 + off2);
  let g = grime * (1.0 - rp.x * 0.4);
  let oilst = sf_sat(g * (0.5 + (mac.w * 0.5 + W.g * 0.35 + W.b * 0.15)));
  c *= mix(vec3f(1), vec3f(0.59, 0.575, 0.56), oilst); o.rough = mix(o.rough, 0.62, oilst);
  let mud = sf_sat(g * 1.2 * sf_ss(-0.2, 0.9, relief + 0.2 + (W.g - 0.5) * 0.5));
  c = mix(c, vec3f(0.07, 0.067, 0.063), mud * 0.5); o.rough = mix(o.rough, 0.8, mud * 0.5); n *= 1.0 - mud * 0.4;
  let top = wear * sf_sat(0.6 - relief);
  o.rough -= 0.18 * top; n *= 1.0 - 0.4 * top; c *= 1.0 + 0.08 * top;
  if (soot > 0.001) { let sd = sf_veil(soot, W.g, 0.4); c = mix(c, vec3f(0.04), sd * sd * 0.9); }

  if (wet > 0.001) {
    //
    let fld = sf_mixb(sf_mixb(W.r, mac.y, 0.35), W.g, 0.4);
    let shore = fld + (W.b - 0.5) * 0.2 + relief * 0.08;
    let lvl = clamp((wet - 0.5) / 0.4, -0.5, 1.2);
    let depth = lvl - (1.0 - shore);
    let ew = 0.008 + far * 0.03;
    let pool = sf_ss(-ew, ew, depth) * sf_ss(0.55, 0.62, wet);
    //
    let fringe = sf_ss(-0.3, -0.02, depth) * sf_ss(0.45, 0.6, wet);
    let damp = max(sf_sat(wet * 1.5 * (0.7 + 0.6 * fld) + (W.g - 0.5) * 0.2 * sf_ss(0.0, 0.2, wet)), fringe);
    let wd = sf_sat((wet - 0.25) * 1.3);
    let fd = wd - (1.0 - fld) * 0.45 - (h - 0.5) * 1.2 - 0.25;
    let filmc = max(sf_ss(-0.05, 0.2 + far * 0.2, fd) * sf_ss(0.0, 0.1, wd), sf_ss(-0.12, 0.0, depth + relief * 0.05) * fringe);
    c = mix(c, c * 0.5145 / (1.0 - 0.475 * c) * 0.75, max(damp, filmc));
    o.rough = mix(o.rough, min(o.rough, 0.5), damp);
    let fc = mix(filmc, max(sf_sat(wd * 0.7), fringe), 0.25 + far * 0.6);
    o.rough = mix(o.rough, 0.3, fc); n *= 1.0 - 0.5 * fc;
    //
    let deep = sf_ss(0.0, 0.25, depth);
    o.coat = max(fc * 0.7, pool);
    o.coatRough = mix(0.16, mix(0.06, 0.04, deep), pool);
    o.rough = mix(o.rough, 0.06, pool);
    o.f0 = mix(o.f0, vec3f(0.08), pool);
    n = mix(n, vec2f(W.a - 0.5, W.r - 0.5) * 0.03, pool);
    o.cav = mix(o.cav, 1.0, pool);
    c = mix(c, c * mix(vec3f(0.8), vec3f(0.6, 0.6, 0.6), deep), pool);
  }
  o.alb = c;
  return sf_fin(o, n);
}

//
fn sf_tile(i: SurfIn) -> Surf {
  var o = sf_new();
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let wall = 1.0 - sf_ss(0.5, 0.85, abs(i.wn.y));
  let far = sf_ss(0.004, 0.03, i.duv);
  let q = i.uv / 0.1 + floor(off * 6.0); let tq = floor(q); let f = q - tq;
  let r1 = sf_h2(tq); let r2 = sf_h2(tq + 17.0); let r3 = sf_h2(tq + 41.3); let r4 = sf_h2(tq + 73.1);
  let tuv = (floor(r2 * 6.0) + f) / 6.0;
  let A = texA(sf_TILE, tuv); let B = texB(sf_TILE, tuv);
  let gl = sf_ss(0.1, 0.55, B.a);
  let edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  let wuv = select(i.wp.xz, sf_grav(i.wp, i.wn), wall > 0.5);
  let mac = texM(3u, wuv / 2.7 + off2);
  let W = texM(10u, wuv / 1.1 + off);
  //
  let S = texA(sf_SIGN, f * 0.3 + r4 * 7.0);
  let base = i.col * A.rgb * 2.0;
  let lb = sf_lum(base);

  //
  let batch = sf_h(floor((tq + vec2f(3.0, 1.0)) / vec2f(4.0, 3.0)));
  let hue = r3.x;
  var cast3 = mix(vec3f(0.9, 1.0, 1.08), vec3f(1.08, 1.0, 0.84), hue);
  cast3 = mix(cast3, vec3f(0.95, 1.05, 0.96), step(0.8, r3.y));
  let vary = 1.0 - far * 0.7;
  var tc = base * mix(1.0, (0.82 + 0.3 * r1.x) * (0.92 + 0.14 * batch), vary) * mix(vec3f(1), cast3, vary * 0.8) * (0.9 + 0.2 * mac.x);
  //
  let kind = r4.x;
  let isNew = step(0.93, kind) * vary;
  let isOdd = step(kind, 0.07) * vary;
  let oddC = mix(vec3f(lb), base, 0.4) * select(vec3f(0.8, 0.9, 0.88), vec3f(0.86, 0.87, 0.93), r4.y > 0.5);
  tc = mix(tc, oddC, isOdd);
  tc = mix(tc, mix(vec3f(lb), base, 0.3) * 1.12, isNew);
  //
  let grad = dot(f - 0.5, r3 - 0.5) * 2.0;
  tc *= 1.0 + grad * 0.12 * vary;

  let gg = sf_sat((grime + 0.12) * (1.0 - 0.7 * isNew));
  let dirtT = sf_sat(gg * (0.35 + 1.3 * r1.y));
  let smear = sf_veil(dirtT, S.b, 0.9);
  let rim = (1.0 - sf_ss(0.02, 0.12 + 0.15 * S.a, edge)) * sf_sat(gg * 1.4 + r2.x * 0.3);
  let zone = sf_ss(0.3, 0.7, mac.y);
  let run = W.r * wall * zone * sf_ss(0.15, 0.6, gg);
  let wash = sf_veil(gg, sf_mixb(mac.z, W.g, 0.5), 0.8);
  let band = 1.0 - sf_ss(0.0, 0.6, abs(i.wp.y - 1.15 + (mac.w - 0.5) * 0.3));
  let sp = W.a * band * wall * sf_ss(0.25, 0.7, gg);
  tc *= exp(-vec3f(0.3, 0.4, 0.62) * (smear * 0.75 + wash * 0.4 + rim * 0.5 + run * 1.2 + sp * 0.9));
  tc = mix(tc, tc * 0.6 + 0.01, sf_ramp(smear, 0.5) * 0.5);

  let grout = mix(vec3f(0.26, 0.25, 0.23), i.col * 0.5, 0.4) * (0.6 + 0.8 * mac.w);
  var c = mix(mix(grout, vec3f(0.06, 0.055, 0.05), sf_sat(gg * (0.6 + mac.w))), tc, gl);
  var n = sf_n(B.xy) * 1.3 + (r1 - 0.5) * 0.14 * gl * vary;
  o.cav = mix(0.5, 1.0, gl);
  let gloss = mix(0.1, 0.3, r3.y * r3.y);
  o.rough = mix(0.9, gloss + (B.b - 0.14), gl);
  o.coat = 0.6 * gl; o.coatRough = 0.08 + 0.1 * r2.y;
  let dull = sf_sat(smear * 0.8 + wash * 0.4 + rim * 0.5) * gl;
  o.rough = mix(o.rough, 0.42, dull * 0.8); o.coat *= 1.0 - 0.7 * dull;

  //
  let cn = step(vec2f(0.5), r2);
  let dv = abs(f - cn) * (0.7 + 0.8 * r3);
  let dc = mix(length(dv), (dv.x + dv.y) * 0.72, 0.6);
  let cf = 1.0 - dc * (3.0 + 3.0 * r4.y) + (S.r - 0.5) * 0.35 - r1.y * 1.1 - 0.1;
  let chip = sf_cov(0.12 + wear * 0.5, cf, 0.02 + far * 0.1) * gl * (1.0 - isNew);
  c = mix(c, vec3f(0.36, 0.3, 0.24) * (0.8 + 0.4 * S.a) * mix(1.0, 0.7, gg), chip);
  o.rough = mix(o.rough, 0.85, chip); o.coat *= 1.0 - chip; o.cav *= 1.0 - 0.15 * chip;
  o.rough = mix(o.rough, max(o.rough, 0.3), wear * 0.5 * gl);

  let lime = sf_sat(W.b * sf_ss(0.45, 0.8, mac.w * 0.5 + (1.0 - mac.y) * 0.5 + wet * 0.5) * (0.4 + gg));
  c = mix(c, vec3f(0.6, 0.59, 0.56), lime * 0.7); o.rough = mix(o.rough, 0.8, lime); o.coat *= 1.0 - lime;
  if (soot > 0.001) {
    let sd = sf_veil(sf_sat(soot * 1.3), sf_sat(sf_mixb(W.g, mac.z, 0.4) + (1.0 - gl) * 0.3 + (r1.x - 0.5) * 0.2), 0.5);
    c *= exp(-sd * vec3f(0.7, 0.8, 0.95) * 1.2);
    let sa = sf_ss(0.3, 1.0, sd) * 0.9;
    c = mix(c, vec3f(0.04, 0.038, 0.036), sa); o.rough = mix(o.rough, 0.8, sd); o.coat *= 1.0 - sd;
  }
  if (wet > 0.001) {
    let w = sf_veil(wet, W.g, 0.5);
    c = mix(c, c * 0.6, w * (1.0 - gl));
    o.coat = max(o.coat, w * 0.9); o.coatRough = mix(o.coatRough, 0.06, w); o.rough = mix(o.rough, min(o.rough, 0.15), w);
  }
  o.alb = c;
  return sf_fin(o, n);
}

//
fn sf_paint(i: SurfIn) -> Surf {
  var o = sf_new();
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let ax = sf_sat(i.aux);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let wall = 1.0 - sf_ss(0.5, 0.85, abs(i.wn.y));
  let far = sf_ss(0.002, 0.015, i.duv);
  let ew = 0.02 + far * 0.12;
  let tuv = i.uv / 0.5 + off;
  let A = texA(sf_PAINT, tuv); let B = texB(sf_PAINT, tuv);
  let K = texA(sf_SIGN, i.uv / 0.4 + off2);   //
  var G = vec4f(0.0, K.b, 0.0, 0.0);
  if (wall > 0.01) { G = texM(10u, sf_grav(i.wp, i.wn) / 0.6 + off); }
  var c = i.col * A.rgb * 2.0;
  var n = sf_n(B.xy) * 1.2;
  o.rough = mix(0.62, 0.16, ax) + (B.b - 0.42); o.coat = ax * 0.5; o.coatRough = 0.12; o.cav = mix(1.0, B.a, 0.3);

  //
  let age = sf_sat(wear * 0.9 + grime * 0.3);
  let fd = sf_veil(age, sf_mixb(K.g, K.b, 0.4), 0.8);
  let l = sf_lum(c);
  c = mix(c, mix(vec3f(l), c, 0.65) * 1.2 + 0.01, fd * 0.5);
  o.rough = mix(o.rough, max(o.rough, 0.6), fd * 0.6); o.coat *= 1.0 - 0.5 * fd;

  //
  let edgeW = sf_ss(0.55, 0.95, wear + (K.g - 0.5) * 0.2);
  let ca = max(wear - 0.1, 0.0) * 0.1 + edgeW * 0.22 + max(grime - 0.5, 0.0) * 0.04;
  let cf = K.r + (K.g - 0.5) * 0.12;
  let on = sf_ss(0.0, 0.02, ca);
  let chip = sf_cov(ca, cf, ew) * on;
  let rim = max(sf_cov(ca + 0.025, cf, ew) * on, chip);
  let bloom = sf_cov(ca * 1.5 + 0.05, cf * 0.6 + K.g * 0.4, 0.12) * on * sf_sat(grime * 1.2);
  c = mix(c, mix(c, vec3f(0.16, 0.08, 0.04), 0.6), bloom * 0.5);
  o.alb = c;
  sf_lay(&o, rim * 0.7, mix(c, vec3f(0.22, 0.19, 0.16), 0.5), 0.6);
  o.alb *= 1.0 - chip; o.f0 = mix(o.f0, vec3f(0.5, 0.5, 0.49), chip); o.metal = chip;
  o.rough = mix(o.rough, 0.32 + 0.15 * K.a, chip); o.coat *= 1.0 - chip;
  let old = chip * sf_ss(0.35, 0.65, grime * 0.8 + (K.g - 0.5) * 0.8 - edgeW * 0.3);
  sf_lay(&o, old, mix(vec3f(0.07, 0.04, 0.025), vec3f(0.2, 0.09, 0.04), K.a), 0.85);
  o.cav *= 1.0 - 0.2 * (rim - chip);

  //
  let g = sf_sat(grime + (1.0 - sf_sat(i.ao)) * 0.2 * grime);
  let gb = sf_mixb(K.b, G.g, 0.5 * wall);
  let film = sf_veil(g * 0.9, gb, 0.85);
  let run = G.r * wall * sf_ss(0.15, 0.6, g + (G.g - 0.5) * 0.3);
  let sp = G.a * wall * sf_ss(0.3, 0.8, g) * (1.0 - far);
  let tr = exp(-vec3f(0.55, 0.66, 0.9) * (film * 0.85 + run * 0.8 + sp * 0.5));
  o.alb *= tr; o.f0 *= mix(vec3f(1), tr * 0.8, o.metal * 0.8);
  let dark = 1.0 - sf_ss(0.04, 0.2, l);
  o.alb = mix(o.alb, vec3f(0.1, 0.09, 0.08), film * (0.08 + 0.15 * dark) * (1.0 - o.metal));
  o.rough = mix(o.rough, max(o.rough, 0.55), film * 0.8); o.coat *= 1.0 - 0.8 * film;
  let thick = sf_cov(sf_ramp(g, 0.55) * 0.6, gb, 0.2);
  sf_lay(&o, max(thick * 0.6, run * 0.3), vec3f(0.06, 0.05, 0.04), 0.5);

  if (soot > 0.001) {
    let sd = sf_veil(soot, gb, 0.4);
    sf_lay(&o, sd * 0.3, o.alb * 0.6, 0.6);
    sf_lay(&o, sf_ss(0.3, 1.0, sd) * 0.95, vec3f(0.035, 0.033, 0.032), 0.88);
  }
  if (wet > 0.001) {
    let w = sf_ss(0.2, 0.8, wet + (K.b - 0.5) * 0.4) * sf_ss(0.0, 0.2, wet);
    o.alb *= 1.0 - 0.2 * w; o.coat = max(o.coat, w * 0.9); o.coatRough = mix(o.coatRough, 0.08, w); o.rough = mix(o.rough, min(o.rough, 0.2), w);
  }
  return sf_fin(o, n);
}

//
fn sf_print(i: SurfIn) -> Surf {
  var o = sf_new();
  let ax = sf_sat(i.aux);
  let off = sf_off(i.seed); let off2 = fract(off.yx * 5.13 + 0.37);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let ap = i.uv * 4096.0;
  //
  var sub = 0u; var ascale = 1.6;
  if (ap.y < 1536.0) { sub = 6u; ascale = 7.0; if (i.aux >= 0.4) { sub = 7u; } }
  else if (ap.y < 1920.0) { ascale = 4.5; }
  else if (ap.y < 2432.0) {
    let ci = u32(ap.x / 256.0) + select(0u, 16u, ap.y >= 2176.0); ascale = 3.5;
    if (ci < 8u || ci >= 26u) { sub = 5u; } else if (ci < 14u) { sub = 2u; ascale = 8.0; } else if (ci < 20u) { sub = 3u; ascale = 6.0; } else { sub = 4u; ascale = 2.0; }
  } else if (ap.y < 2688.0) { if (ap.x < 2560.0) { sub = 1u; ascale = 3.0; } else { ascale = 1.0; } }
  else if (ap.y < 2816.0 && ap.x >= 3328.0 && ap.x < 3840.0 && i.aux > 0.48) { sub = 4u; ascale = 5.0; }   //
  //
  let ch = select(128.0, 256.0, ap.y < 2688.0);
  let cf = fract(ap / vec2f(256.0, ch));
  let rimd = min(min(cf.x, 1.0 - cf.x) * 256.0 / ch, min(cf.y, 1.0 - cf.y));
  let rimw = select(0.0, 1.0 - sf_ss(0.0, 0.15, rimd), ap.y >= 1920.0);
  let uvm = vec2f(i.uv.x, -i.uv.y) * ascale;
  var sl = sf_LABEL; var stl = 0.3;
  switch sub {
    case 1u: { sl = sf_CERAMIC; } case 2u: { sl = sf_SACK; } case 3u: { sl = sf_CARD; stl = 0.4; }
    case 4u: { sl = sf_PAINT; } case 5u: { sl = sf_FILM; } case 6u: { sl = sf_CLOTH; stl = 0.4; } case 7u: { sl = sf_SIGN; }
    default: {}
  }
  var c = i.col * texAtlas(i.uv).rgb;
  let B = texB(sl, uvm / stl + off);
  var n = sf_n(B.xy) * 1.4;
  let ms = clamp(ascale * 0.12, 0.2, 0.8);
  let K = texA(sf_SIGN, uvm / (ms * 1.3) + off2);
  let far = sf_ss(0.002, 0.015, i.duv);
  o.cav = mix(1.0, B.a, 0.3);
  o.rough = mix(0.7, 0.15, ax) + (B.b - 0.5); o.coat = ax * 0.6; o.coatRough = 0.1;
  var por = 0.6 * (1.0 - ax);
  var under = vec3f(0.62, 0.6, 0.55);
  var hard = 0.0;
  switch sub {
    case 1u: {
      o.rough = B.b; o.coat = 0.6; o.coatRough = 0.05; n *= 0.85;
      let hz = sf_veil(grime, K.b, 0.6) * 0.25;
      c *= exp(-hz * vec3f(0.6, 0.7, 0.9)); o.rough = mix(o.rough, 0.35, hz); o.coat *= 1.0 - hz;
      o.rough = mix(o.rough, max(o.rough, 0.25), wear * 0.3); o.coat *= 1.0 - wear * 0.25;
      let sd = sf_veil(soot, K.b, 0.4) * 0.5; c = mix(c, vec3f(0.05), sd * sd); o.coat *= 1.0 - sd;
      o.coat = max(o.coat, wet * 0.8);
      o.alb = c; return sf_fin(o, n);
    }
    case 2u: { let nf = 1.0 - sf_ss(0.0008, 0.0028, i.duv); o.rough = 0.62; o.coat = 0.0; por = 0.5; c *= 1.0 + 0.3 * (B.a - 0.7) * nf; n *= 0.5 * nf; o.cav = mix(1.0, B.a, 0.4 * nf); o.sheen = 0.2; under = vec3f(0.6, 0.58, 0.52); }
    case 3u: { o.rough = 0.85; o.coat = 0.0; por = 1.0; under = vec3f(0.3, 0.2, 0.11); }
    case 4u: { o.rough = 0.28 + (B.b - 0.42); o.coat = 0.5; por = 0.0; hard = 1.0; }
    case 5u: { o.rough = 0.26 + (B.b - 0.32); o.coat = 0.5; por = 0.0; n *= 0.8; under = vec3f(0.55, 0.55, 0.55); }
    case 6u: { o.rough = 0.85; o.coat = 0.0; por = 0.9; n *= 0.5; o.cav = 1.0; o.sheen = 0.3; o.trans = 0.15; }
    case 7u: { por = 0.1; }
    default: {}
  }
  //
  let age = sf_sat(grime * 1.2);
  let stain = sf_veil(grime, sf_sat(K.b + rimw * 0.25 + (cf.y - 0.5) * 0.3 * step(1920.0, ap.y)), 0.9);
  c *= exp(-(age * 0.08 + stain * 0.2) * vec3f(0.8, 0.9, 1.1));
  o.rough = mix(o.rough, max(o.rough, 0.55), stain * 0.35); o.coat *= 1.0 - 0.3 * stain;
  if (sub == 0u || sub == 3u || sub == 2u) {
    //
    let S = texM(9u, uvm / (ms * 1.5) + off);
    let st = S.r * sf_rank(grime * 0.8, S.g);
    c *= exp(-vec3f(0.35, 0.45, 0.65) * (st * 0.6 + S.a * grime * 0.5));
  }
  //
  let f = sf_veil(wear, K.g, 0.8);
  c = mix(c, mix(vec3f(sf_lum(c)), under, 0.5), f * 0.14);
  o.rough = mix(o.rough, max(o.rough, 0.7), f * 0.5); o.coat *= 1.0 - f * 0.5;
  let wa = select(max(wear - 0.1, 0.0) * 0.06, 0.02 + wear * 0.1, hard > 0.5);
  let sc = sf_cov(wa, K.r + rimw * 0.12 - 0.02, 0.02 + far * 0.1) * sf_ss(0.0, 0.005, wa);
  if (hard > 0.5) {
    let rust = sf_ss(0.45, 0.6, K.g + grime * 0.2) * sc; let mt = sc - rust;
    c = mix(c, vec3f(0.12, 0.06, 0.03), rust);
    o.alb = c * (1.0 - mt); o.f0 = mix(o.f0, vec3f(0.5), mt); o.metal = mt; o.rough = mix(mix(o.rough, 0.35, mt), 0.85, rust); o.coat *= 1.0 - sc;
    c = o.alb;
  } else {
    c = mix(c, under * (0.85 + 0.3 * K.a), sc * 0.55); o.coat *= 1.0 - sc;
  }
  if (soot > 0.001) {
    let sd = sf_veil(soot, K.b, 0.4) * 0.4;
    c *= exp(-sd * vec3f(0.7, 0.78, 0.88) * 1.5);
    c = mix(c, vec3f(0.05), sd * sd * 1.5); o.coat *= 1.0 - sd; o.rough = mix(o.rough, max(o.rough, 0.6), sd);
  }
  if (wet > 0.001) {
    let w = sf_veil(wet, K.b, 0.5);
    c = mix(c, c * 0.5145 / (1.0 - 0.475 * c) * 0.8, w * por);
    let sh = sf_ss(0.3, 0.9, wet) * w;
    o.coat = max(o.coat, sh * mix(1.0, 0.5, por)); o.coatRough = mix(o.coatRough, 0.1, sh); o.rough = mix(o.rough, min(o.rough, mix(0.15, 0.4, por)), sh);
  }
  o.alb = c;
  return sf_fin(o, n);
}

//EXTRA
fn surfEval(i: SurfIn) -> Surf {
  let id = min(i.mat, sf_N - 1u);
  switch id {
    case sf_STEEL, sf_ALU: { return sf_steel(i); }
    case sf_CLOTH, sf_TARP, sf_SACK: { return sf_cloth(i); }
    case sf_FILM: { return sf_filmS(i); }
    case sf_WOOD, sf_BAMBOO: { return sf_wood(i); }
    case sf_PAINT: { return sf_paint(i); }
    case sf_TILE: { return sf_tile(i); }
    case sf_GROUND: { return sf_ground(i); }
    case sf_LABEL: { return sf_print(i); }
    default: {}
  }
  let D = sf_def(id); let P = D.p; let K = D.k; let T = D.t;
  let tile = P.x; var dk = K.x; var hk = K.y; var wk = K.z; var SW = D.s;
  let aux = i.aux; var ax = sf_sat(aux);
  let wear = sf_sat(i.wear); let grime = sf_sat(i.grime); let soot = sf_sat(i.soot); let wet = sf_sat(i.wet);
  let off = fract(vec2f(i.seed * 7.31 + 0.13, i.seed * 3.17 + 0.71) * vec2f(1.0, 1.618));
  let off2 = fract(off.yx * 5.13 + 0.37);
  let up = i.wn.y; let wall = 1.0 - sf_ss(0.5, 0.85, abs(up));
  let far = sf_ss(0.002, 0.02, i.duv);          //
  let ew = 0.025 + 0.2 * far;                    //

  var o: Surf; o.alpha = 1.0; o.coatRough = 0.1; o.cav = 1.0; o.f0 = vec3f(0.04); o.nts = vec3f(0, 0, 1);
  var s: sf_S; s.f0 = vec3f(0.04); s.por = P.y; s.cr = 0.1; s.cav = 1.0;

  //
  let isAtlas = id == sf_LABEL || id == sf_SIGN;
  var uvm = i.uv;
  //
  var sub = 0u; var ascale = 1.6;
  if (isAtlas) {
    let ap = i.uv * 4096.0;
    if (ap.y < 1536.0) { sub = 6u; ascale = 7.0; if (aux >= 0.4) { sub = 7u; } }
    else if (ap.y < 1920.0) { ascale = 4.5; }
    else if (ap.y < 2432.0) {
      let ci = u32(ap.x / 256.0) + select(0u, 16u, ap.y >= 2176.0); ascale = 3.5;
      if (ci < 8u || ci >= 26u) { sub = 5u; } else if (ci < 14u) { sub = 2u; ascale = 8.0; } else if (ci < 20u) { sub = 3u; ascale = 6.0; } else { sub = 4u; ascale = 2.0; }
    } else if (ap.y < 2688.0) { if (ap.x < 2560.0) { sub = 1u; ascale = 3.0; } else { ascale = 1.0; } }
    uvm = vec2f(i.uv.x, -i.uv.y) * ascale;
  }
  //
  let an3 = abs(i.wn);
  var wuv = select(vec2f(i.wp.x, i.wp.y), vec2f(i.wp.z, i.wp.y), an3.x > an3.z);
  if (an3.y > max(an3.x, an3.z)) { wuv = i.wp.xz; }
  let big = tile >= 0.6 && !isAtlas;
  let mscale = P.z;
  //
  let ms = select(clamp(mscale, tile * 0.6, tile * 1.8), clamp(ascale * 0.12, 0.2, 0.8), isAtlas);
  let macroUV = select(uvm, wuv, big) / select(max(ms * 4.0, 1.2), 5.3, big) + off2;
  let mac = texM(3u, macroUV);

  var layer = id;
  var tuv = uvm / tile + off;
  var cellr = vec2f(0.5); var cellEdge = 1.0;
  let pat = i32(round(aux));
  if (id == sf_BRICK) {
    var q = uvm / vec2f(0.24, 0.075) + floor(off * vec2f(5.0, 8.0)) * vec2f(1.0, 2.0);
    let row = floor(q.y); let sh = 0.5 * (row - 2.0 * floor(row * 0.5));
    let x = q.x + sh; let c = vec2f(floor(x), row); let f = vec2f(x - c.x, q.y - row);
    cellr = sf_h2(c);
    let pr = floor(cellr.x * 8.0) * 2.0 + sh * 2.0; let pc = floor(cellr.y * 5.0);
    tuv = vec2f((pc + f.x - sh) / 5.0, (pr + f.y) / 16.0);
    cellEdge = min(min(f.x, 1.0 - f.x) * 3.2, min(f.y, 1.0 - f.y));
  }

  //
  var A: vec4f; var B: vec4f;
  if (isAtlas) {
    var sl = id; var stl = 0.3;
    A = vec4f(texAtlas(i.uv).rgb, 0.5); B = texB(sl, uvm / stl);
  } else {
    if (id == sf_GROUND || id == sf_CONCRETE || id == sf_PLASTER) {
      //
      let k = mac.z * 6.0; let ki = floor(k); let kf = k - ki;
      let o1 = sf_h2(vec2f(ki, 3.1)); let o2 = sf_h2(vec2f(ki + 1.0, 3.1));
      let u1 = tuv + o1; let u2 = tuv + o2;
      let A1 = texA(layer, u1); let A2 = texA(layer, u2);
      let bl = sf_ss(0.35, 0.65, kf + (A2.a - A1.a) * 0.6);
      A = mix(A1, A2, bl);
      B = texB(layer, select(u1, u2, bl > 0.5));
    } else { A = texA(layer, tuv); B = texB(layer, tuv); }
  }
  let h = A.a; let cav0 = B.a;
  var base = select(i.col * A.rgb * 2.0, i.col * A.rgb, K.w == 2u);
  s.n = sf_n(B.xy); s.r = B.b; s.cav = mix(1.0, cav0, SW.w);
  o.trans = T.x; o.sheen = T.y;
  var emitc = vec3f(0);
  var fresh = 0.0; //

  switch id {
    case sf_PLAIN: { s.r = select(0.6, aux, aux > 0.0) + (B.b - 0.6); }
    case sf_IRON: { s.coat = 0.0; }
    case sf_GALV: { base *= 0.92 + 0.16 * mac.x; s.r += (mac.y - 0.5) * 0.1; }
    case sf_ENAMEL: { s.coat = 0.6; s.cr = 0.06; }
    case sf_CONCRETE, sf_PLASTER: {
      base *= 0.92 + 0.16 * mac.x; base *= mix(vec3f(0.98, 1.0, 1.02), vec3f(1.02, 1.0, 0.98), mac.y);
      //
      let rp = sf_patch(wuv + vec2f(off.x * 9.0, -0.5), vec2f(2.6, 1.9), 0.4 * step(0.9, wall), 3.0, (mac.w - 0.5) * 0.12 + (h - 0.5) * 0.05, 0.03);
      let rc = mix(base * vec3f(0.86, 0.87, 0.88), mix(base, vec3f(sf_lum(base)), 0.5) * 1.12, step(0.5, rp.z));
      base = mix(base, rc, rp.x * 0.6); s.r = mix(s.r, s.r - 0.08, rp.x); s.n *= 1.0 - 0.5 * rp.x; fresh = rp.x * 0.4;
    }
    case sf_BRICK: { base *= (0.85 + 0.3 * cellr.x) * (0.9 + 0.2 * mac.x); }
    case sf_PLASTIC: {
      o.trans = 0.04 + ax * 0.7; s.n *= 1.5;
      let S = texM(9u, uvm / 0.45 + off2);
      let fd = sf_veil(sf_sat(wear * 1.3 + 0.1), S.b, 0.8);
      base = mix(base, mix(base, vec3f(sf_lum(base)), 0.4) * 1.25 + 0.02, fd * 0.6);
      s.r += (S.b - 0.5) * 0.15 + fd * 0.15;
      let gp = sf_veil(grime * 0.8, 1.0 - S.b, 0.9) ; let st = S.r * sf_rank(grime, S.g);
      base *= exp(-vec3f(0.5, 0.6, 0.8) * (gp * 0.6 + st * 0.8 + S.a * grime * 0.6));
      base = mix(base, vec3f(0.12, 0.11, 0.1), gp * 0.15);
      s.r = mix(s.r, 0.5, gp * 0.6);
      if (soot + wet < 0.001) { dk = 11u; } else { dk = 12u; }
    }
    case sf_CERAMIC: { let mt = sf_ss(0.1, 1.0, ax); s.r = mix(B.b, 0.78 + (B.b - 0.08) * 2.0, mt); s.coat = 0.6 * (1.0 - sf_sat(mt * 1.5)); s.cr = 0.05; s.por = mt * 0.8; s.n *= 1.2 + mt * 1.3; }
    case sf_GLASS: { base = i.col * A.rgb * 2.0 * mix(0.15, 0.85, ax * ax); o.trans = 0.7 * (1.0 - ax); s.coat = 1.0; s.cr = 0.04; }
    case sf_LIQUID: { s.r = mix(0.04, 0.25, ax); o.trans = 0.5 * (1.0 - ax); s.n *= 0.5; s.coat = 0.8; s.cr = 0.04; }
    case sf_FOOD: { s.r = mix(B.b + 0.1, 0.22, ax); s.coat = ax * 0.8; s.cr = 0.1; }
    case sf_PRODUCE: { s.r = mix(0.55, 0.18, ax) + (B.b - 0.35); s.coat = ax * 0.5; s.cr = 0.1; }
    case sf_LEAF: { s.coat = 0.2; s.cr = 0.25; }
    case sf_EMIT: { emitc = i.col * A.rgb * 2.0 * select(aux, 1.0, aux <= 0.0); base = i.col * 0.2; }
    case sf_SIGN: { emitc = base * max(aux, 0.0) * (0.9 + 0.2 * mac.x); base *= select(1.0, 0.4, aux > 0.0); }
    case sf_LANTERN: { emitc = base * max(aux, 0.0) * (0.85 + 0.3 * mac.y); base *= 0.6; }
    case sf_MESH: {
      //
      let op = select(ax, 0.6, aux <= 0.0);
      let wdt = clamp(1.0 - sqrt(op), 0.12, 0.9);
      let lv = clamp(ceil(log2(max(i.duv * 5.0 / 0.005, 1.0))), 0.0, 4.0);
      let pitch = 0.005 * exp2(lv);
      let q = fract(uvm / pitch) - 0.5; let d = min(abs(q.x), abs(q.y)) * 2.0;
      o.alpha = select(0.0, 1.0, d < max(wdt, 0.2 * step(0.5, lv)) || i.duv > 0.03);
      let prof = select(vec2f(q.x * 2.0 / wdt, 0.0), vec2f(0.0, q.y * 2.0 / wdt), abs(q.y) < abs(q.x));
      s.n = clamp(prof, vec2f(-1), vec2f(1)) * 0.6; s.r = 0.38; s.cav = 1.0;
      base = i.col;
    }
    case sf_TAPE: { s.r = B.b; }
    default: {}
  }
  var isMetal = K.w == 1u;
  if (id == sf_MESH) {
    //
    let mx = max(i.col.r, max(i.col.g, i.col.b)); let mn = min(i.col.r, min(i.col.g, i.col.b));
    let chroma = (mx - mn) / max(mx, 1e-3);
    isMetal = mx > 0.25 && (chroma < 0.2 || (abs(i.col.r - 0.7) + abs(i.col.g - 0.55) + abs(i.col.b - 0.3) < 0.03));
    if (!isMetal) { dk = 0u; hk = 5u; wk = 5u; }
  }
  if (isMetal) { s.alb = vec3f(0); s.f0 = min(base, vec3f(1)); s.m = 1.0; } else { s.alb = base; }
  let s0 = s;

  //
  let rustAux = select(0.0, ax, dk == 2u || dk == 3u || dk == 4u);
  var emitK = 1.0;
  if (wear + grime + soot + wet + rustAux > 0.001 && dk != 11u) {
    let warpM = select(vec2f(0), (mac.zy - 0.5) * 0.1, big);
    let muv = uvm / ms + off2 + warpM;
    //
    let fuv = select(uvm, wuv, big || (!isAtlas && wall > 0.5)) + off * ms;
    let isPrint = isAtlas && sub != 1u;
    let isGrease = dk == 1u || dk == 7u;
    let mk = texM(0u, muv);                                   //
    let cr = texM(2u, uvm / (ms * 0.7) + off.yx);             //
    var fl = vec4f(0.0, 0.5, 0.5, 0.5); var gr = vec4f(0.0, 0.0, 0.5, 0.5);
    if (isGrease) { gr = texM(6u, fuv / (ms * 1.1)); fl = vec4f(gr.a * wall, mix(gr.b, 0.35 + gr.a * 0.8, wall), gr.b, gr.b); }
    else if (dk != 8u) { fl = texM(1u, select(fuv, uvm + off * ms, wk == 6u) / (ms * 1.5)); }
    let near = 1.0 - sf_ss(0.0025, 0.009, i.duv);
    let crn = sf_n(cr.xy) * (1.0 - 0.45 * far); let crh = cr.z;
    let cavI = 1.0 - cav0;
    let occl = 1.0 - sf_sat(i.ao);
    let gate = mac.x - 0.5; let gate2 = mac.y - 0.5;
    let gv = sf_ss(0.2, 0.9, fract(off.x * 3.7) * 0.4 + mac.w * 0.6);
    let strk = P.w * wall;
    let g = grime * (1.0 - fresh);
    let speck = crh - 0.5;
    //
    let relief = clamp((0.5 - h) * SW.x + (SW.z - cav0) * SW.y, -1.0, 1.0);
    //
    let dirF = select(fl.g, fl.b, wk == 6u);
    let dirW = select(0.2 + select(0.6, 0.4, dk == 10u) * strk, 0.85, wk == 6u);
    //
    let broad = sf_sat(0.5 + (mix(mk.a, dirF, dirW) - 0.5) * 0.5 + gate * 0.35 + occl * 0.25);
    //
    let dens = sf_sat(g * (0.6 + 0.8 * broad) * (1.0 + 0.35 * relief));
    //
    let spk = sf_rank(g * 0.4 + gate2 * 0.2 - 0.05, mk.r) * near;
    let drip = sf_ss(0.0, 0.4, fl.r - (1.0 - g) * 0.4) * sf_ss(0.05, 0.3, g) * (0.4 + 0.6 * near);

    //
    if (g + rustAux > 0.001) {
    if (isPrint) {
      //
      let age = sf_sat(g * 1.2);
      let stain = sf_ss(0.3, 1.0, broad + (g - 0.5) * 0.5) * g;
      let tau = age * 0.08 + stain * 0.16;
      s.alb *= exp(-tau * vec3f(0.8, 0.88, 1.02));
      s.r = mix(s.r, max(s.r, 0.6), age * 0.3); s.coat *= 1.0 - 0.3 * age;
      emitK *= 1.0 - 0.12 * stain - 0.04 * age;
    } else {
    switch dk {
      case 1u, 7u: { //
        let isMet = dk == 1u; let isCer = id == sf_CERAMIC || sub == 1u;
        let gk = select(select(0.85, 1.0, isMet), 0.25, isCer);
        let run = gr.a * wall;
        let hz = sf_sat(0.5 + (gr.b - 0.5) * 0.45 + (run - 0.2) * 0.35 * wall + gate * 0.4 + occl * 0.2);
        let haze = sf_sat(g * (0.6 + 0.8 * hz) * (1.0 + 0.12 * relief));
        let amt = g * 0.85 + (hz - 0.5) * 0.6 - 0.05;
        let drop = mix(sf_sat(amt) * 0.05, gr.r * sf_rank(amt, gr.g), near) * sf_ss(0.0, 0.15, g);
        let streak = sf_ss(0.05, 0.65, run - (1.0 - g) * 0.4 + gate2 * 0.2 * sf_ss(0.0, 0.2, run)) * sf_ss(0.15, 0.5, g);
        let heavy = sf_ss(0.45, 1.2, g * (0.8 + 0.4 * hz) + streak * 0.2) * select(1.0, 0.4, isCer);
        let tau = (haze * 0.65 + drop * (0.6 + 1.2 * g) + streak * select(0.25 + 0.7 * g, 0.4 + 1.0 * g, isMet) + heavy * 0.9) * gk;
        let tr = exp(-tau * sf_gtint(vec3f(0.55, 0.82, 1.3), select(gv, 0.15, isCer)));
        if (isMet) {
          let lime = sf_sat(g * (0.7 + 0.6 * mk.a) * (1.0 + 0.2 * relief)) * select(0.08, 0.22, id == sf_ALU);
          sf_over(&s, lime, vec3f(0.36, 0.35, 0.33), 0.65);
          s.f0 *= mix(vec3f(1), tr, 0.7);
          s.r = mix(s.r, max(s.r, 0.42), haze * 0.8); s.an *= 1.0 - haze * 0.5;
          s.r = mix(s.r, 0.3, streak * 0.5);
          sf_over(&s, sf_sat(haze * 0.15 + drop * 0.25 + streak * (0.2 + 0.55 * g) + heavy * 0.55), mix(mix(vec3f(0.075, 0.072, 0.068), vec3f(0.09, 0.072, 0.052), gv), vec3f(0.04, 0.037, 0.034), max(heavy, streak * 0.7)) * (0.9 + 0.2 * crh), 0.4);
          s.n += crn * 0.2 * heavy;
        } else {
          s.alb *= tr;
          s.r = mix(s.r, max(s.r, 0.35), haze * select(1.0, 0.4, isCer)); s.coat *= 1.0 - select(0.7, 0.3, isCer) * haze;
          if (id == sf_TILE) { s.alb = mix(s.alb, vec3f(0.14, 0.135, 0.128), sf_ss(0.45, 0.95, cavI) * sf_sat(g * 1.2) * 0.55); }
        }
      }
      case 2u, 3u: { //
        let isG = dk == 3u;
        if (isG) {
          s.r = mix(s.r, 0.6, sf_sat(dens * 1.3)); s.f0 *= 1.0 - 0.22 * dens;
          sf_over(&s, sf_sat(dens * (0.5 + fl.a)) * 0.18, vec3f(0.28, 0.28, 0.27), 0.85);
          sf_over(&s, dens * 0.25, vec3f(0.092, 0.09, 0.087), 0.7);
        } else {
          sf_over(&s, dens * 0.45, vec3f(0.046, 0.043, 0.041), 0.55);
        }
        let ra = sf_sat(ax * 0.9 + max(g - select(0.25, 0.4, isG), 0.0) * select(0.5, 0.35, isG)) * (1.0 - fresh);
        let on = sf_ss(0.0, 0.1, ra);
        let rf = 0.5 + (cr.a - 0.5) * 0.5 + (mk.a - 0.5) * 0.25 + gate * 0.45 + (mac.w - 0.5) * 0.2 + relief * 0.1 + (fl.g - 0.5) * 0.4 * strk;
        //
        let film = sf_sat(ra * 1.4 * (0.4 + 1.2 * rf)) * on;
        let core = sf_cov(ra * (0.3 + 0.8 * ra), rf + speck * 0.3, 0.12 + ew) * on;
        s.f0 *= mix(vec3f(1), vec3f(0.78, 0.64, 0.55), film);
        sf_over(&s, film * 0.5, vec3f(0.10, 0.07, 0.052), 0.7);
        sf_over(&s, drip * strk * on * 0.3 * sf_sat(ra * 3.0), vec3f(0.12, 0.08, 0.055), 0.7);
        sf_over(&s, core * (0.7 + 0.3 * crh), sf_rust(crh * 0.8 + (cr.a - 0.5) * 0.4, cr.a * 0.5 + mac.w * 0.3 + crh * 0.45), 0.8 + 0.17 * crh);
        s.n = mix(s.n, crn * 0.7, core); s.cav = mix(s.cav, 0.7 + 0.3 * crh, core); s.por = mix(s.por, 0.8, core);
      }
      case 4u: {
        let t = sf_sat((ax + g * 0.6) * (0.6 + 0.8 * broad));
        s.f0 *= mix(vec3f(1), vec3f(0.58, 0.46, 0.36), t); s.r = mix(s.r, 0.5, t);
        sf_over(&s, sf_cov((ax + g * 0.5 - 0.8) * 0.6, cr.a + relief * 0.2, 0.1 + ew) * 0.6, vec3f(0.16, 0.24, 0.2), 0.85);
      }
      case 5u: { //
        let isW = wk == 6u;
        let d = sf_sat(dens * (0.92 + 0.16 * cr.a));
        if (isW) {
          //
          let tau = d * 1.6 + spk * 0.2 * g;
          s.alb *= exp(-tau * vec3f(0.95, 1.0, 1.07));
          s.r = mix(s.r, min(s.r, 0.45 + 0.1 * relief), d * 0.8);
        } else {
          let tau = d * 1.0 + spk * 0.25 * g;
          s.alb *= exp(-tau * 0.85 * sf_gtint(vec3f(0.72, 0.88, 1.15), gv));
        }
        s.coat *= 1.0 - d * 0.6; o.sheen *= 1.0 - 0.5 * d; o.trans *= 1.0 - 0.3 * d;
        emitK *= 1.0 - 0.4 * d;
      }
      case 10u: { //
        let run = sf_ss(0.35, 1.2, fl.g + gate2 * 0.6 + (mac.w - 0.5) * 0.3) * wall * g;
        let tau = dens * (0.88 + 0.14 * cr.a) + run * 0.4 + spk * 0.2 + drip * wall * 0.25;
        s.alb *= exp(-tau * sf_gtint(vec3f(0.88, 0.98, 1.12), gv));
        let low = (1.0 - sf_ss(0.0, 0.5, i.wp.y + gate * 0.3)) * wall;
        s.alb = mix(s.alb, vec3f(0.06, 0.065, 0.045), sf_sat(low * g * (0.7 + 0.6 * cr.a)) * 0.45);
        s.r = mix(s.r, min(s.r, 0.72), dens * 0.6);
      }
      case 12u: {}
      case 9u: { s.alb *= mix(vec3f(1), vec3f(0.72, 0.62, 0.52), dens * 0.7); }
      default: { //
        let top = sf_ss(0.5, 0.9, up);
        let dark = 1.0 - sf_ss(0.04, 0.25, sf_lum(s.alb));
        let dustc = mix(mix(vec3f(0.11, 0.108, 0.105), vec3f(0.125, 0.11, 0.092), gv), vec3f(0.21, 0.205, 0.198), top);
        let soft = id == sf_TARP || id == sf_FILM;
        let isGl = id == sf_GLASS; let isPl = id == sf_PLASTIC;
        let tgt = mix(s.alb * mix(vec3f(0.52, 0.515, 0.51), vec3f(0.56, 0.515, 0.47), gv), dustc, select(0.2 + 0.3 * top + 0.22 * dark, 0.08 + 0.2 * top + 0.1 * dark, soft));
        let dr = max(drip * strk * near, spk);
        if (isGl) {
          //
          s.alb = mix(s.alb, tgt, dens * 0.2 + dr * 0.1);
          s.r = mix(s.r, max(s.r, 0.16), dens * 0.5); s.coat *= 1.0 - 0.12 * dens;
        } else if (isPl) {
          let dp = dens * 0.4;
          sf_over(&s, dp, tgt, max(s.r, 0.55));
          s.alb = mix(s.alb, mix(vec3f(0.1, 0.095, 0.088), dustc, dark), dr * 0.25);
        } else {
          sf_over(&s, select(dens * 0.7, (1.0 - exp(-dens * 1.6)) * 0.5, soft), tgt, max(s.r, 0.66));
          s.alb = mix(s.alb, mix(vec3f(0.1, 0.092, 0.082), dustc, dark), dr * 0.3);
        }
        o.trans *= 1.0 - select(0.4, 0.15, isGl || isPl) * dens;
        emitK *= 1.0 - 0.4 * dens;
      }
    }
    }
    }

    //
    var hold = 0.0; //
    if (soot > 0.001) {
      let isM = hk == 1u || hk == 2u || hk == 3u || hk == 6u;
      var sm = vec4f(mix(mk.a, fl.g, 0.4), mk.a, crh, cr.a);
      if (isM || hk == 4u) { sm = texM(7u, fuv / clamp(ms * 2.2, 0.5, 2.5)); }
      let wob = ((sm.r - 0.5) * 0.07 + (sm.g - 0.5) * 0.03 + gate2 * 0.06) * sf_ss(0.0, 0.3, soot);
      let t = max(soot + wob, 0.0);
      if (isM) {
        let y = sf_ss(0.0, 0.4, t);
        if (hk == 1u) { s.f0 *= mix(vec3f(1), sf_tint(t * 1.8), 0.6 * s.m); }
        if (hk == 3u) { s.f0 *= mix(vec3f(1), sf_tint(t * 1.6) * 1.1, 0.5 * s.m); }
        let isAl = hk == 2u;
        s.f0 *= mix(vec3f(1), select(vec3f(0.58, 0.52, 0.46), vec3f(0.82, 0.74, 0.62), isAl), y * 0.9); s.r += 0.08 * y;
        //
        //
        let bake = t + select(0.45, 0.12, isAl) * sf_ss(0.2, 0.8, g) * sf_ss(0.05, 0.25, soot);
        let c0 = select(0.2, 0.42, isAl);
        let edge = (cr.a - 0.5) * 0.06 * (1.0 - wall) + speck * 0.03 + (gr.a - 0.25) * 0.3 * wall * sf_ss(0.05, 0.25, soot);
        let crust = sf_ss(c0, c0 + 0.36, bake + edge);
        let thick = sf_ss(0.55, 1.25, bake + (cr.a - 0.5) * 0.25);
        let cc = mix(vec3f(0.052, 0.044, 0.038), vec3f(0.029, 0.027, 0.026), thick) * (0.88 + 0.24 * crh);
        //
        let oil = sf_sat(0.3 + 0.6 * g) * (1.0 - 0.6 * thick) * sf_ss(0.3, 0.7, cr.a);
        let crr = mix(0.45, 0.62, thick) + (crh - 0.5) * 0.1 - oil * 0.1;
        sf_over(&s, crust, cc, crr);
        s.coat = crust * oil * 0.3; s.cr = 0.25;
        s.n = mix(s.n, s.n * 0.3 + crn * (0.25 + 0.4 * thick) * (1.0 - 0.5 * wall), crust); s.cav = mix(s.cav, 0.8 + 0.2 * crh, crust);
        hold = crust;
      } else {
        //
        let k = select(select(1.0, 0.5, id == sf_GLASS || id == sf_CERAMIC || sub == 1u), 0.4, isPrint);
        let y = sf_ss(0.0, 0.6, t) * k;
        let warm = select(vec3f(0.7, 0.78, 0.88), vec3f(0.9, 1.1, 1.35), (hk == 4u || hk == 5u) && !isPrint);
        let sr = select(relief, 0.0, dk == 7u);
        s.alb *= exp(-y * warm * (1.0 + 0.2 * sr));
        s.r = mix(s.r, max(s.r, select(0.6, 0.15, id == sf_GLASS)), y); s.coat *= 1.0 - y * select(0.8, 0.2, id == sf_GLASS);
        let sd = max(t - 0.25, 0.0) * (0.96 + 0.08 * sm.g) * (1.0 + 0.1 * sr) * k;
        let sootA = (1.0 - exp(-sd * sd * 5.0 - sd * 0.6)) * 0.95;
        let sc = mix(vec3f(0.072, 0.067, 0.063), vec3f(0.03, 0.029, 0.029), sf_ss(0.1, 0.6, sd));
        sf_over(&s, sootA, sc, select(0.88, 0.3, id == sf_GLASS));
        if (hk == 4u && wk == 6u) { let ch = sf_ss(0.6, 0.95, t); s.n += crn * 0.4 * ch; s.cav *= 1.0 - 0.2 * ch * (1.0 - sm.b); }
        s.n *= 1.0 - 0.3 * sootA; o.trans *= 1.0 - 0.8 * sootA; o.sheen = mix(o.sheen, 0.1, sootA);
        emitK *= 1.0 - 0.7 * sootA;
        hold = sootA * 0.6;
      }
    }

    //
    var dd = vec4f(0.5, 0.5, 0.0, 0.5);
    let needW = wear > 0.001 && wk != 10u;
    if ((needW && !isPrint) || wet > 0.001) { dd = texM(4u, uvm / max(ms * 0.75, 0.1) + off * 1.7); }

    if (needW && isPrint) {
      //
      let f = wear * (0.75 + 0.5 * mk.a) * 0.12;
      s.alb = mix(s.alb, s0.alb, sf_sat(wear) * 0.3);
      s.alb = mix(s.alb, vec3f(0.62, 0.61, 0.58), sf_sat(f));
      s.r = mix(s.r, max(s.r, 0.75), wear * 0.4); s.coat *= 1.0 - wear * 0.4;
    } else if (needW) {
      let ab = dd.a;
      let wf = sf_sat(0.5 + (ab - 0.5) * 0.45 + gate2 * 0.25 - relief * 0.25);
      let rub = sf_sat(wear * (0.6 + 0.8 * wf));
      let scr = sf_rank(wear * 0.8 + gate * 0.2 - 0.05, mk.g) * near;
      let isM = wk == 1u;
      //
      var stripK = select(0.5, 0.7, isM || wk == 2u || wk == 3u || wk == 4u);
      if (wk == 6u) { stripK = 0.25; }
      if (wk == 7u) { stripK = 0.3; }
      //
      let edgeW = sf_ss(0.55, 0.95, wear + (ab - 0.5) * 0.15);
      stripK = mix(stripK, max(stripK, 0.85), edgeW * select(1.0, 0.5, wk == 6u || wk == 7u));
      let strip = rub * stripK * (1.0 - hold * (1.0 - 0.75 * edgeW));
      //
      s.r = mix(s.r, min(s.r, 0.36), hold * rub * 0.5); s.n *= 1.0 - 0.4 * hold * rub;
      s.alb = mix(s.alb, s0.alb, strip); s.f0 = mix(s.f0, s0.f0, strip); s.r = mix(s.r, s0.r, strip); s.m = mix(s.m, s0.m, strip);
      s.n = mix(s.n, s0.n, strip); s.coat = mix(s.coat, s0.coat, strip); s.an = mix(s.an, s0.an, strip); s.por = mix(s.por, s0.por, strip); s.cav = mix(s.cav, s0.cav, strip);
      emitK = mix(emitK, 1.0, strip);
      let cf = 0.5 + (mk.b - 0.5) * 1.0 + gate * 0.15 - relief * 0.05;
      let wearC = wear * (1.0 - fresh);
      switch wk {
        case 1u: {
          if (id == sf_IRON) { let ex = sf_ss(0.5, 1.0, rub + speck * 0.1) * (1.0 - hold * (1.0 - edgeW)); sf_metal(&s, max(ex * 0.8, scr * 0.4 * (1.0 - 0.7 * hold)), max(s0.f0 * 1.5, vec3f(0.26, 0.25, 0.24)), 0.38 + 0.1 * ab); s.n *= 1.0 - 0.5 * ex; }
          else {
            s.r = mix(s.r, clamp(s0.r * mix(0.9, 0.7, edgeW) + (ab - 0.5) * 0.08, 0.15, 0.6), rub * s.m);
            s.r = mix(s.r, 0.25 + 0.2 * fract(mk.g * 7.0), scr * 0.5 * s.m);
            s.an *= 1.0 - 0.3 * rub;
          }
        }
        case 3u: {
          let a = max(wear - 0.2, 0.0) * 0.08 + edgeW * 0.1;
          let chip = sf_cov(a, cf, ew * 0.5);
          let rim = max(sf_cov(a + 0.015, cf, ew * 0.5) * sf_ss(0.12, 0.25, wear), chip);
          sf_over(&s, rim, vec3f(0.08, 0.085, 0.11), 0.3);
          sf_over(&s, chip, mix(vec3f(0.06, 0.055, 0.052), sf_rust(crh * 0.7, ab * 0.8), sf_sat(grime + 0.1)), 0.55 + 0.3 * grime);
          s.n = mix(s.n, crn * 0.3, chip);
        }
        case 4u: {
          var f = cf; var a = max(wear - 0.25, 0.0) * 0.07 + edgeW * 0.08;
          let glaze = 1.0 - select(0.0, sf_ss(0.5, 0.9, ax), id == sf_CERAMIC);
          let chip = sf_cov(a, f, ew * 0.5) * glaze;
          let bis = select(vec3f(0.50, 0.43, 0.35), vec3f(0.40, 0.34, 0.28), id == sf_TILE) * (0.9 + 0.2 * crh) * mix(1.0, 0.75, grime);
          s.r = mix(s.r, max(s.r, 0.25), rub * select(0.6, 0.3, id == sf_CERAMIC || sub == 1u) * glaze); s.coat *= 1.0 - rub * select(0.5, 0.25, id == sf_CERAMIC || sub == 1u);
          sf_over(&s, chip, bis, 0.85); s.por = mix(s.por, 0.8, chip);
          s.n = mix(s.n, crn * 0.3, chip); s.cav = mix(s.cav, 0.85 + 0.15 * crh, chip);
        }
        case 5u: {
          let sc = max(rub * 0.6, scr * 0.6);
          let wh = mix(s.alb, vec3f(sf_lum(s.alb)), 0.12) * 1.1 + 0.02;
          s.alb = mix(s.alb, wh, max(rub * 0.4, scr * 0.6) * 0.6);
          s.r = mix(s.r, max(s.r, 0.58), sc); s.coat *= 1.0 - sc;
        }
        case 6u: {
          //
          let worn = sf_sat(rub * (1.0 - relief * 0.5));
          let fresh = mix(s.alb, s0.alb, 0.5) * 1.15 + 0.005;
          s.alb = mix(s.alb, fresh, worn * 0.5);
          s.r = mix(s.r, mix(0.4, 0.55, ax), worn);
          s.coat *= 1.0 - worn; s.n *= 1.0 - 0.15 * worn; s.por = mix(s.por, 0.7, worn);
          s.alb *= 1.0 - 0.15 * scr;
        }
        case 7u: {
          let pale = mix(s.alb, vec3f(sf_lum(s.alb) * 0.95 + 0.03), 0.2) * 1.05;
          let fr = sf_sat(rub * (1.0 - relief * 0.4));
          s.alb = mix(s.alb, pale, fr * select(0.6, 0.4, id == sf_TARP));
          s.r = mix(s.r, max(s.r, 0.8), fr); o.sheen = min(1.0, o.sheen + fr * T.y * 0.5);
          if (id == sf_CLOTH) { o.trans = min(1.0, o.trans + fr * 0.1); }
        }
        case 8u: {
          let pf = 0.5 + (mk.b - 0.5) * 0.9 + gate * 0.3;
          let a = (wear - 0.5) * 0.08;
          let peel = sf_cov(a, pf, ew);
          s.alb = mix(s.alb, s.alb * 0.95 + 0.008, rub * 0.5);
          sf_over(&s, peel * 0.6, mix(s.alb, vec3f(0.30, 0.285, 0.26), 0.4) * (0.9 + 0.2 * crh), 0.92);
          s.n = mix(s.n, crn * 0.3, peel);
        }
        case 9u: {
          let top = rub * sf_sat(0.6 - relief);
          s.r = mix(s.r, s.r - 0.18, top); s.n *= 1.0 - 0.4 * top; s.alb *= 1.0 + 0.08 * top;
        }
        default: { s.r = mix(s.r, min(1.0, s.r + select(0.1, 0.03, id == sf_GLASS)), rub); }
      }
    }
    //
    if (wet > 0.001) {
      let por = sf_sat(s.por);
      let wa = 0.5145 * s.alb / (1.0 - 0.475 * s.alb);
      {
        let wfld = 0.5 + (mk.a - 0.5) * 0.35 + gate * 0.25 + relief * 0.15;
        let damp = sf_sat(wet * (0.7 + 0.9 * wfld) * 1.1);
        s.alb = mix(s.alb, mix(s.alb, wa * mix(1.0, 0.72, por), por), damp);
        let soft = id == sf_CLOTH || id == sf_ROPE || (id == sf_SACK && pat == 1) || id == sf_PAPER || id == sf_CARD || id == sf_FOAM;
        if (soft) {
          let sat2 = sf_ss(0.55, 1.0, wet) * damp;
          s.r = mix(s.r, min(s.r, 0.62), sat2); o.sheen *= 1.0 - 0.7 * damp;
          o.trans = min(1.0, o.trans * (1.0 + damp));
          if (sat2 > s.coat) { s.coat = 0.2 * sat2; s.cr = 0.3; }
        } else {
          let filmc = sf_ss(0.3, 0.9, wet + (wfld - 0.5) * 0.5) * sf_ss(0.2, 0.4, wet);
          s.r = mix(s.r, mix(s.r, min(s.r, 0.5), por), damp);
          let bead = select(1.0, 0.0, isPrint) * (1.0 - sf_ss(0.3, 0.7, por)) * (1.0 - sf_ss(0.002, 0.008, i.duv));
          let dr = sf_ss(0.02, 0.12, dd.b) * sf_ss(0.05, 0.4, wet - (mk.a - 0.3) * 0.6 - dd.a * 0.3) * bead * (1.0 - filmc * 0.8);
          s.n = mix(s.n, sf_n(dd.xy) * mix(0.35, 0.15, s.m), dr);
          let cv = max(filmc, dr * (1.0 - 0.5 * s.m));
          if (cv > 0.0) { s.cr = mix(select(0.08, s.cr, s.coat > 0.01), 0.07 + 0.12 * hold, cv); s.coat = max(s.coat, cv * mix(1.0, 0.8, por) * (1.0 - 0.4 * hold)); }
          s.r = mix(s.r, min(s.r, mix(0.15, 0.3, por) + 0.1 * hold), filmc * (1.0 - s.m));
          s.r = mix(s.r, min(s.r, 0.1), dr * (1.0 - s.m));
          s.n *= 1.0 - 0.3 * filmc * por;
        }
      }
    }
  }

  o.alb = clamp(s.alb, vec3f(0), vec3f(1)); o.f0 = clamp(s.f0, vec3f(0), vec3f(1));
  o.rough = clamp(s.r, 0.04, 1.0); o.metal = sf_sat(s.m);
  let nxy = s.n; let l2 = dot(nxy, nxy);
  o.nts = normalize(vec3f(nxy, sqrt(max(1.0 - l2, 0.05))));
  o.cav = sf_sat(s.cav); o.coat = sf_sat(s.coat); o.coatRough = clamp(s.cr, 0.03, 1.0); o.aniso = sf_sat(s.an);
  o.emit = emitc * sf_sat(emitK);
  o.trans = sf_sat(o.trans); o.sheen = sf_sat(o.sheen);
  return o;
}
`;
