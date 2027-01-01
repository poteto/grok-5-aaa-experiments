import { reflCode } from './refl.js';
import { wearCode, FACE0, DENSE_V } from './wear.js';
import { OPEN } from './form.js';
import { X13HARD_TOOL } from './x13hard-tool.js';
import { x13texhardGear, x13texhardGearCall } from './x13texhard-gear.js';
import { x13helmetCode } from './x13helmet-shade.js';
import { x13packCode } from './x13pack-sewn.js';
import { x13texcoverCode, x13texcoverWear, x13texcoverPack, x13texcoverHelm } from './x13texcover-detail.js';

export const GATE = 47;
export const K = {
  SHELL: 1,
  CLOTH: 2,
  METAL: 3,
  VISOR: 4,
  LENS: 5,
  LAMP: 6,
  WEB: 7,
  DECAL: 8,
  RUBBER: 9,
  KNURL: 10,
  SCREEN: 11,
  GRILLE: 12,
  QUILT: 13,
};
const b8 = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n);
const MEAN = {
  'paint-white': [0.64, 0.61, 0.55],
  'paint-grey': [0.22, 0.22, 0.23],
  'paint-black': [0.04, 0.04, 0.04],
  'mli-cloth': [0.67, 0.64, 0.56],
  anodised: [0.45, 0.47, 0.51],
  'anodised-gold': [0.85, 0.58, 0.24],
  brushed: [0.83, 0.84, 0.84],
  steel: [0.24, 0.25, 0.27],
};
/*                                                                  */
export function F(k, c, r = 0.5, m = 0, o = {}) {
  if (typeof c === 'number') c = [c, c, c];
  return { k, c, r, m, w: o.w ?? 0.3, mode: o.mode ?? 0, x: o.x || [0, 0, 0, 0], e: o.e, fx: o.fx };
}

const visorTag = () =>
  REFLECT.shareVisor || !REFLECT.own || REFLECT.shared === true
    ? { family: 'visor', tint: REFLECT.gold.slice() }
    : false;
const VISORS = new Set();
/*                                                                                          */
export function retag(m) {
  for (const p of m?.parts || [])
    if (p.user && p.user[0] >>> 24 === GATE && (p.user[0] & 63) === K.VISOR) {
      VISORS.add(p);
      p.fxSurface = visorTag();
    }
  return m;
}
/*                                                                                                                 */
function tagOf(f) {
  const color = f.c.map((v) => +v.toFixed(3));
  switch (f.k) {
    case K.VISOR:
      return visorTag();
    case K.CLOTH:
      if (f.mode >= 3) return false;
      return {
        family: 'suit',
        kind: 'fabric',
        color,
        weave: 0.0015,
        sheen: 0.35,
        rough: f.r,
        folds: 0.4,
        wear: f.w * 0.5,
      };
    case K.WEB:
      return { family: 'suit', kind: 'webbing', color, sheen: 0.4, rough: f.r };
    case K.SHELL:
      return { family: 'shell', color, rough: f.r, coat: f.mode === 1 ? 0.3 : 0.1 };
    case K.METAL:
      return f.mode ? false : { family: 'shell', color, rough: f.r, metal: f.m, coat: 0 };
    case K.RUBBER:
      return f.x[0] || color[0] < 0.02 ? false : { family: 'suit', kind: 'rubber', color, rough: f.r };
    default:
      return false;
  }
}

export const OWN_FINISH = 417;
export function ownFinish(m) {
  for (const p of m.parts) {
    const k = p.user[0] & 63;
    if ((k === K.METAL || k === K.KNURL || k === K.SHELL) && !p.extra[3])
      p.extra = [p.extra[0], p.extra[1], p.extra[2], OWN_FINISH];
  }
  return m;
}
/*                                                                    */
export function fields(f, name) {
  const l = (f.c[0] + f.c[1] + f.c[2]) / 3;
  let fin =
    f.k === K.CLOTH || f.k === K.WEB || f.k === K.QUILT
      ? 'mli-cloth'
      : f.k === K.VISOR
        ? 'anodised-gold'
        : f.m > 0.5
          ? l > 0.65
            ? 'brushed'
            : l > 0.35
              ? 'anodised'
              : 'steel'
          : l > 0.4
            ? 'paint-white'
            : l > 0.1
              ? 'paint-grey'
              : 'paint-black';
  const tint = f.c.map((v, i) => Math.min(6, Math.max(0.02, v / MEAN[fin][i])));
  const p = {
    name: 'gear-' + name,
    finish: fin,
    tint,
    age: 0.15,
    contact: 0.1,
    flags: 10,
    emit: [0, 0, 0],
    role: null,
    gear: name,
    skin: f.k === K.VISOR ? 'visor' : f.k === K.CLOTH || f.k === K.WEB || f.k === K.QUILT ? 'suit' : 'hard',
    user: [
      ((GATE << 24) | f.k | (b8(f.m, 63) << 6) | (b8(f.w, 63) << 12) | ((f.mode & 63) << 18)) >>> 0,
      (b8(f.c[0], 255) | (b8(f.c[1], 255) << 8) | (b8(f.c[2], 255) << 16) | (b8(f.r, 255) << 24)) >>> 0,
    ],
    extra: [0, 1, 2, 3].map((i) => f.x[i] || 0),
  };
  if (f.k === K.LAMP) p.emit = f.c.map((v) => v * (f.e ?? 4));
  p.fxSurface = f.fx !== undefined ? f.fx : REFLECT.shared || f.k === K.VISOR ? tagOf(f) : false;
  return p;
}
/*                                                                              */
export const REFLECT = {
  up: [0, 1, 0],
  dip: 20,
  gain: 0.66,
  grow: 0.08,
  lean: 0.03,
  compose: true,
  limb: 0,
  rim: 0,
  follow: 1,
  inside: {},
  strength: 1,
  relief: 1.2,
  wear: 1,
  white: 0.75,
  satin: 1,
  fov: 1.15,
  bow: 0.9,
  warm: [1.0, 0.75, 0.52],
  sat: 0.75,
  coatGlow: 0.0015,
  bag: true,
  space: 0.002,
  track: true,
  crewMin: 1.8,
  rails: null,
  holes: null,
  gold: [1.0, 0.8, 0.62],
  hull: { on: true, r: 4.5, x0: -26, x1: 26, c: [0, 0] },
  tile: [85, 275],
  body: true,
  shared: false,
  shareVisor: false,
  own: true,
};
function code(R) {
  const sat_ = Math.max(0, Math.min(2.5, +(R.satin ?? 1)));
  return (
    reflCode(R) +
    /* wgsl */ `
const gr_satin0 = ${sat_.toFixed(3)};
//                             
fn gr_digits(q: vec2f, n: f32, seed: u32) -> f32 {
  //                                                  
  let row = floor(q.y * n); let fy = fract(q.y * n);
  let len = 0.45 + 0.55 * mk_h2(vec2i(i32(row), 1), seed);
  let cx = floor(q.x * n * 5.0);
  let on = step(0.25, fy) * step(fy, 0.7) * step(q.x, len) * step(0.22, mk_h2(vec2i(i32(cx), i32(row)), seed + 3u));
  return on * step(0.2, fract(q.x * n * 5.0));
}
fn gr_decal(id: u32, q: vec2f, f: f32) -> vec4f {
  let c = q - 0.5;
  switch id {
    case 0u: { //     
      let st = mk_pulses(q.y * 6.5, 0.5, f * 6.5);
      var col = mix(vec3f(0.8, 0.79, 0.76), vec3f(0.55, 0.04, 0.05), st);
      if (q.x < 0.4 && q.y > 0.46) { let g = fract(vec2f(q.x / 0.4 * 6.0, (q.y - 0.46) / 0.54 * 5.0)) - 0.5; col = mix(vec3f(0.03, 0.05, 0.2), vec3f(0.8), mix(step(length(g), 0.22), 0.12, saturate(f * 20.0))); }
      return vec4f(col, 1.0);
    }
    case 1u: { //                                                                               
      let r = length(c);
      var col = vec3f(0.05, 0.07, 0.10);
      let arc = length(c - vec2f(0.0, -0.62)) - 0.55;
      col = mix(col, vec3f(0.16, 0.24, 0.32), 1.0 - smoothstep(-f, f, arc));
      col = mix(col, vec3f(0.8, 0.78, 0.72), mk_line(arc, 0.018, f));
      col = mix(col, vec3f(0.75, 0.52, 0.12), 1.0 - smoothstep(-f, f, gr_box(c - vec2f(0.0, 0.12), vec2f(0.03, 0.13))));
      col = mix(col, vec3f(0.7, 0.69, 0.65), smoothstep(0.42, 0.43, r));
      return vec4f(col, 1.0 - smoothstep(0.47, 0.49, r));
    }
    case 2u: { //                                       
      let sh = max(abs(c.x) - 0.42, max(-c.y - 0.42 + abs(c.x) * 0.0, length(vec2f(c.x, max(c.y, 0.0))) - 0.42));
      var col = mix(vec3f(0.02, 0.05, 0.22), vec3f(0.05, 0.2, 0.5), smoothstep(0.3, -0.3, c.y));
      col = mix(col, vec3f(0.85), step(length(c - vec2f(0.05, 0.05)), 0.12));
      col = mix(col, vec3f(0.85), mk_line(length((c - vec2f(0.0, -0.1)) / vec2f(1.0, 0.4)) - 0.3, 0.02, f));
      col = mix(col, vec3f(0.75, 0.5, 0.08), smoothstep(-0.07, -0.06, sh));
      col = mix(col, vec3f(0.8), gr_digits(vec2f(q.x * 1.6 - 0.3, (q.y - 0.14) * 10.0), 1.0, 8u) * step(abs(c.x), 0.28) * step(abs(q.y - 0.19), 0.05));
      return vec4f(col, step(sh, 0.0));
    }
    case 3u: { //                                     
      let inner = (q - vec2f(0.08, 0.12)) / vec2f(0.84, 0.76);
      let t = select(0.0, gr_digits(inner, 5.0, 3u), all(inner > vec2f(0.0)) && all(inner < vec2f(1.0)));
      let edge = mk_line(gr_box(c, vec2f(0.47)), 0.012, f);
      return vec4f(mix(vec3f(0.78, 0.77, 0.72), vec3f(0.05), max(mix(t, 0.25, saturate(f * 25.0)), edge)), 1.0);
    }
    case 4u: { //              
      let inner = (q - vec2f(0.1, 0.1)) / vec2f(0.8, 0.55);
      let t = select(0.0, gr_digits(inner, 3.0, 6u), all(inner > vec2f(0.0)) && all(inner < vec2f(1.0)));
      var col = mix(vec3f(0.8, 0.78, 0.7), vec3f(0.05), t);
      if (q.y > 0.72) { col = mix(vec3f(0.7, 0.45, 0.03), vec3f(0.04), mk_pulses((q.x * 3.0 + q.y) * 4.0, 0.5, f * 12.0)); }
      return vec4f(col, 1.0);
    }
    case 5u: { //           
      let r = length(c) * 2.0; let a = atan2(c.x, c.y);
      var col = vec3f(0.82, 0.8, 0.75);
      let tick = mk_pulses(a * 4.0, 0.15, f * 10.0) * step(0.7, r) * step(r, 0.88) * step(abs(a), 2.4);
      col = mix(col, vec3f(0.04), tick);
      col = mix(col, vec3f(0.1, 0.45, 0.15), step(0.6, r) * step(r, 0.7) * step(abs(a - 0.3), 0.8));
      col = mix(col, vec3f(0.7, 0.05, 0.03), step(0.6, r) * step(r, 0.7) * step(abs(a - 1.9), 0.4));
      let nd = vec2f(sin(0.6), cos(0.6)); let along = dot(c, nd);
      col = mix(col, vec3f(0.03), mk_line(dot(c, vec2f(nd.y, -nd.x)), 0.015, f) * step(-0.05, along) * step(along, 0.38));
      col = mix(col, vec3f(0.05), step(r, 0.1));
      return vec4f(col, step(r, 1.0));
    }
    case 6u: { //                       
      let t = mk_pulses(q.x * 20.0, 0.15, f * 20.0) * step(q.y, 0.35 + 0.3 * step(fract(q.x * 4.0), 0.05));
      let lab = gr_digits(vec2f(q.x, (q.y - 0.6) * 3.0), 1.0, 12u) * step(0.6, q.y) * step(q.y, 0.93);
      return vec4f(mix(vec3f(0.8), vec3f(0.04), max(t, lab)), 1.0);
    }
    case 7u: { //                    
      let n = mk_vn(q * 90.0, 3u);
      return vec4f(vec3f(0.62, 0.62, 0.6) * (0.85 + 0.2 * n), 1.0);
    }
    case 10u: { //                                                                                    
      let r = length(c); let a = atan2(c.x, c.y);
      let span = step(-1.3, a) * step(a, 1.3);
      let ring = max(mk_line(r - 0.385, 0.008, f), mk_line(r - 0.48, 0.008, f));
      let tick = mk_pulses(a * 2.6, 0.08, f * 8.0) * step(0.385, r) * step(r, 0.48);
      let gq = vec2f(fract(a * 2.6 + 0.04), (r - 0.405) / 0.055);
      let gl = step(0.35, gq.x) * step(gq.x, 0.65) * step(0.0, gq.y) * step(gq.y, 1.0) * step(0.3, mk_h2(vec2i(i32(floor(a * 2.6 + 0.04) * 3.0 + floor(gq.x * 10.0)), i32(floor(gq.y * 4.0))), 9u));
      return vec4f(vec3f(0.04), span * max(max(ring, tick), mix(gl, 0.2 * step(0.405, r) * step(r, 0.46), saturate(f * 40.0))));
    }
    case 9u: { //                                                                      
      var col = vec3f(0.74, 0.73, 0.69);
      if (q.y > 0.86) { col = mix(vec3f(0.3, 0.31, 0.33), vec3f(0.8), gr_digits(vec2f(q.x * 1.2 - 0.05, (q.y - 0.86) / 0.14), 1.0, 5u)); }
      let row = floor(q.y * 11.0); let fy = fract(q.y * 11.0);
      if (q.y < 0.84 && q.y > 0.04) {
        let bx = gr_box(vec2f(q.x - 0.1, (fy - 0.5) / 11.0), vec2f(0.025));
        col = mix(col, vec3f(0.05), mk_line(bx, 0.006, f));
        let tq = vec2f((q.x - 0.18) / 0.78, q.y);
        let t = select(0.0, gr_digits(tq, 11.0, 23u), tq.x > 0.0 && tq.x < 1.0);
        if (row > 3.5 && row < 5.5) { col = vec3f(0.72, 0.68, 0.58); }
        col = mix(col, vec3f(0.06), mix(t, 0.25 * step(0.18, q.x), saturate(f * 30.0)));
      }
      return vec4f(col, 1.0);
    }
    case 12u: { //                                        
      let inner = (q - vec2f(0.08, 0.15)) / vec2f(0.84, 0.7);
      let t = select(0.0, gr_digits(inner, 3.0, 43u), all(inner > vec2f(0.0)) && all(inner < vec2f(1.0)));
      let edge = mk_line(gr_box(c, vec2f(0.48, 0.46)), 0.015, f);
      return vec4f(mix(vec3f(0.8, 0.78, 0.72) * (1.0 - 0.2 * edge), vec3f(0.12), mix(t, 0.3, saturate(f * 15.0)) * 0.8), 1.0);
    }
    case 13u: { //                                 
      let bx = mk_line(gr_box(c, vec2f(0.42)), 0.03, f);
      let xx = max(mk_line((c.x - c.y) * 0.707, 0.03, f), mk_line((c.x + c.y) * 0.707, 0.03, f)) * step(max(abs(c.x), abs(c.y)), 0.42);
      return vec4f(vec3f(0.5, 0.4, 0.22), max(bx, xx));
    }
    default: { //                 
      let k = step(0.0, c.x * c.y);
      return vec4f(mix(vec3f(0.04), vec3f(0.8), k), step(length(c), 0.5));
    }
  }
}

${x13texcoverWear(wearCode(R))}
${X13HARD_TOOL}
${x13texhardGear}
${x13texcoverHelm(x13helmetCode())}
${x13texcoverPack(x13packCode())}
${x13texcoverCode()}
fn gr_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let u = x.user.x; let kind = u & 63u; let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb; var r = pk.a; var met = f32((u >> 6u) & 63u) / 63.0;
  let wear = f32((u >> 12u) & 63u) / 63.0; let mode = (u >> 18u) & 63u;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 5e-5, 1.0);
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-6) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  var uv = i.uv; var edge = i.edge;
  //                                                        
  let dense = uv.y < ${(DENSE_V / 2).toFixed(1)};
  if (dense) { uv.y -= ${DENSE_V.toFixed(1)}; }
  ${
    R.clay
      ? `if (kind < 64u) { var s0 = mk_default_surf(i.ng); s0.albedo = vec3f(0.42); s0.rough = 0.6; s0.metal = 0.0; s0.f0 = 0.04; s0.n = i.ng; s0.cavity = 1.0;
    var o0: MkOut; o0.s = s0; o0.emit = vec3f(0.0); o0.occl = i.ao; o0.selfShadow = 0.0; return o0; }`
      : ''
  }
  if (uv.x > ${FACE0}.0) {
    //                                         
    let kk = floor(uv) - ${FACE0}.0; let lc = fract(uv) - 0.3; let ln = kk * 0.002;
    let dd = select(vec2f(1.0), max(min(lc, ln - lc), vec2f(0.0)), kk > vec2f(0.5));
    edge = min(dd.x, dd.y); uv = lc + kk * 0.0137;
  }
  let q = uv + vec2f(i.seed * 7.1, i.seed * 3.3);
  var s = mk_default_surf(i.ng); s.anisoDir = T;
  var sl = vec2f(0.0); var cav = 1.0; var em = vec3f(0.0); var selfS = 0.0;
  let Lw = normalize(OF.sun.xyz);
  gr_up = gr_upAt(x.time); gr_dip = gr_dipAt(x.time);
  let WP = x.pos + OF.cam.xyz;
  let ms = 0.9;
  let M = textureSampleGrad(mk_tU, mk_s, q / ms, 1, gx / ms, gy / ms) - 0.5;
  let Wm = textureSampleGrad(mk_tU, mk_s, q / 0.45 + 1.7, 0, gx / 0.45, gy / 0.45);
  let ao = i.ao;
  let Fr = gw_frame(x.color, i.pos, i.ng);
  var tch = vec2f(0.0);
  if (Fr.zone > 0u && kind != ${K.VISOR}u) { tch = gw_touch(Fr); }
  //                                                                              
  let an3 = abs(Fr.n);
  var wq = Fr.p.xy + Fr.p.z * 0.37; var wu = vec3f(1.0, 0.0, 0.0); var wv = vec3f(0.0, 1.0, 0.0);
  if (an3.x > an3.y && an3.x > an3.z) { wq = Fr.p.zy + Fr.p.x * 0.37; wu = vec3f(0.0, 0.0, 1.0); } else if (an3.y > an3.z) { wq = Fr.p.xz + Fr.p.y * 0.37; wv = vec3f(0.0, 0.0, 1.0); }
  //                                     
  if (met < 0.5 && kind != ${K.LAMP}u && kind != ${K.SCREEN}u && kind != ${K.LENS}u) { c *= mix(1.0, gw_white, smoothstep(0.35, 0.6, c.g)); }
  wq += vec2f(f32(Fr.vr) * 0.77, i.seed * 0.31);
  var g3 = vec3f(0.0);
  let gr_satin = select(0.0, gr_satin0, abs(x.extra.w - ${OWN_FINISH}.0) < 0.5);

  if (kind == ${K.VISOR}u) {
    //                                                     
    let ctr = x.extra.xyz;
    let wob = (vec3f(gr_n3(i.pos * 14.0), gr_n3(i.pos * 14.0 + 9.0), gr_n3(i.pos * 14.0 + 17.0)) - 0.5) * 0.006;
    let n = normalize(i.ng + wob);
    let nv = max(dot(n, V), 0.02);
    let Ro = reflect(-V, n); let Rw = normalize(x.toWorld * Ro);
    let blur = clamp(f / 0.15 * 2.0, 0.002, 0.2);
    let smudge = smoothstep(0.55, 0.9, Wm.y) * 0.5 + M.x * 0.3;
    ${
      R.own
        ? `
    gr_rel = i.pos - ctr;
    let mr = gr_mirror(WP, Rw, Ro, Lw, x.toWorld, blur, x.time);
    let env = mr.rgb;
    //                                                   
    let rel = i.pos - ctr;
    let brow = smoothstep(0.15, 0.09, rel.y);
    let F0 = gr_gold * vec3f(${(R.warm || [1, 1, 1]).map((v) => (+v).toFixed(3)).join(', ')}); let k5 = pow(1.0 - nv, 5.0);
    let Fr = F0 + (1.0 - F0) * k5 * 0.2;
    //                                                                                                          
    let lm = mk_lum(env); let muted = mix(vec3f(lm), env, ${(+(R.sat ?? 1)).toFixed(3)} * mix(1.0, 0.5, smoothstep(0.15, 0.5, lm)));
    let lit = muted / (1.0 + max(muted.r, max(muted.g, muted.b)) * 0.6);
    em = lit * Fr * gr_gain * mix(0.5, 1.0, brow) * mix(0.75, 1.0, ao) * (1.0 - 0.08 * smudge);
    //                           
    let sl_ = max(dot(Rw, Lw), 0.0);
    em += F0 * (pow(sl_, 3000.0) * 50.0 + pow(sl_, 200.0) * 0.5) * mr.a * mix(0.2, 1.0, smoothstep(0.4, 0.9, ao));
    //                                                                                      
    s.albedo = vec3f(0.0); s.metal = 0.0; s.rough = 0.9; s.coat = 0.0; s.f0 = 0.0; s.sheen = 0.0;
    var o: MkOut; o.s = s; o.s.n = n; o.emit = em; o.occl = 0.0; o.selfShadow = 0.0;
    return o;`
        : `
    s.albedo = vec3f(1.0, 0.72, 0.32); s.metal = 1.0; s.rough = 0.06; s.coat = 1.0; s.coatRough = 0.05; s.n = n;
    return ofm_out(i, x, s);`
    }
  } else if (kind == ${K.CLOTH}u && mode == 6u) {
    //                                                                                   
    let lip = select(0.0, ${OPEN.lip.toFixed(4)}, x.extra.z > 0.5);
    let a = uv.y - lip; let b = edge;
    let kr = gw_relief * (1.0 - mk_ss(0.005, 0.014, f));
    let rib = sin(uv.x / 0.003 * 6.2832) * (1.0 - mk_ss(0.0008, 0.002, f));
    c *= 1.0 + 0.03 * rib + M.y * 0.04;
    //                                                                                  
    let d1 = select(1.0, a - x.extra.x, lip > 0.0); let d2 = b - x.extra.y;
    let dn = select(d2, d1, abs(d1) < abs(d2)); let sg = select(-1.0, 1.0, abs(d1) < abs(d2));
    let cw = max(0.0013, f * 0.7);
    let ch = exp(-(dn * dn) / (cw * cw));
    let pitch = 0.0065;
    let th = mk_line(dn, 0.0009, f) * mk_pulses(uv.x / pitch + sg * 0.3, 0.7, f / pitch);
    let hole = mk_line(dn, 0.0013, f) * mk_pulses(uv.x / pitch + sg * 0.3 - 0.7, 0.3, f / pitch);
    c *= 1.0 - 0.05 * ch - 0.12 * hole;
    c = mix(c, c * vec3f(0.7, 0.64, 0.55), th * 0.7 * 0.3);
    cav *= 1.0 - 0.18 * ch;
    sl.y += sg * (2.0 * dn / cw) * ch * 0.2 * kr;
    //             
    let e1 = (1.0 - smoothstep(0.0, 0.003, uv.y)); let e2 = (1.0 - smoothstep(0.0, 0.003, b));
    sl.y += (e1 - e2) * 0.35 * kr * select(1.0, 0.4, dense);
    c *= 1.0 - 0.1 * e2;
    if (lip > 0.0) {
      //                                                     
      let fl = exp(-((a + 0.001) * (a + 0.001)) / (cw * cw));
      c *= 1.0 - 0.03 * fl;
    }
    let touch = saturate(select(wear * 0.6, tch.x, Fr.zone > 0u) * gw_wear);
    let sm = gw_smudge(wq, tch.y, touch, f);
    c *= mix(vec3f(1.0), vec3f(0.7, 0.69, 0.67), sm * 0.6);
    selfS = 0.08 * ch;
    s.sheen = 0.3; s.f0 = 0.035; r = 0.8 + gw_rough(wq, 0.1, f, 61u) * 0.1;
  } else if (kind == ${K.CLOTH}u && mode == 7u) {
    c *= 1.0 + M.y * 0.1; cav = 0.6; s.f0 = 0.03; r = 0.9; selfS = 0.4;
  } else if (kind == ${K.CLOTH}u || kind == ${K.QUILT}u) {
    //                                                                                                          
    var C: GwCloth;
    C.q = q; C.tu = gw_in(Fr.cs, T); C.tv = gw_in(Fr.cs, B); C.sd = 1.0; C.sn = vec2f(0.0); C.along = uv.x + uv.y; C.tape = 0.007;
    C.loose = select(0.6, x.extra.y, x.extra.y > 0.0); C.size = select(0.8, x.extra.x, x.extra.x > 0.0);
    C.dir = 0.35 + i.seed * 2.0; C.tack = 0.0; C.tone = floor(i.seed * 20.0); C.lip = 0.0; C.hem = 0.0; C.ridge = 0.4; C.pull = vec3f(0.0); C.pullD = vec2f(1.0, 0.0); C.flat_ = 1.0; C.cg = vec3f(0.0); C.ch = 0.0; C.occ = 0.0; C.fw = f;
    let laid = mode == 3u || mode == 4u;
    if (Fr.zone == 3u && !laid) { C.tone = 60.0; }
    if (laid || (mode == 1u && Fr.zone >= 2u && Fr.zone <= 4u)) { gw_layout(Fr, &C); }
    if (laid) { x13pack_calm(Fr, &C); }
    C.loose *= C.flat_; C.pull.z *= C.flat_;
    let taut = Fr.zone == 1u || Fr.zone == 3u || Fr.zone == 4u;
    if (mode == 1u || mode == 5u) {
      if (edge < C.sd) { C.sd = edge; C.sn = vec2f(0.0); C.along = uv.x + uv.y; C.tape = select(0.006, 0.005, mode == 5u); }
    }
    if (mode == 5u) { C.loose = 0.15; }
    let cq = C.q + vec2f(f32(Fr.vr) * 1.37, f32(Fr.vr) * 0.71);
    //                                                               
    let tq = select(cq, vec2f(Fr.p.x * 0.8 + Fr.p.z * 0.6, Fr.p.y + Fr.p.z * 0.5) + f32(Fr.vr) * 1.37, laid && Fr.zone == 3u);
    let sd = C.sd; let x13k = x13texcover_keep(C, Fr);
    //                                                             
    let gather = smoothstep(0.3, 0.65, mk_vn(cq * 6.0, 21u));
    let tapeK = 1.0 - mk_ss(C.tape, C.tape + 0.008, sd);
    let soft = false;
    var loose = C.loose * (0.3 + 1.0 * gather) * (1.0 - tapeK) * gw_relief * mix(0.25, 1.0, x13k);
    if (dense) { loose *= 0.7; }
    //                                                              
    let kc = gw_relief * (1.0 - mk_ss(0.006, 0.016, f));
    g3 += C.cg * 1.25 * kc * select(1.0, 0.75, dense);
    let cv = saturate(-C.ch / 0.0012) * kc;
    cav *= 1.0 - 0.45 * cv; c *= 1.0 - 0.13 * cv;
    selfS = max(selfS, 0.3 * cv);
    var g2 = vec2f(0.0); var hgt = 0.0;
    let L1 = 0.13 * C.size; let G1 = 0.036 * C.size;
    let k1 = 1.0 - mk_ss(0.25, 0.7, f / G1);
    if (k1 > 0.0 && loose > 0.02) {
      let Rm = gw_rot(C.dir);
      let wob = vec2f((mk_vn(cq * 7.0, 23u) - 0.5) * G1 * 1.5, (mk_vn(cq * 9.0, 22u) - 0.5) * G1 * 2.2);
      //                                                                            
      let own = smoothstep(0.4, 0.6, mk_vn(cq * 5.0 + 1.7, 24u));
      var a = vec3f(0.0); var ab = vec3f(0.0);
      let Rb = gw_rot(C.dir + 0.9);
      if (own < 1.0) { a = gw_creases(Rm * cq + wob, L1 * 1.25, G1 * 1.3, saturate(loose * 0.9), 31u) * (1.0 - own); }
      if (own > 0.0) { ab = gw_creases(Rb * cq + wob.yx + 5.1, L1 * 1.05, G1 * 1.45, saturate(loose * 0.9), 39u) * own; }
      let dep = select(0.0048, 0.003, soft) * C.size * min(loose, 1.3) * k1;
      g2 += (transpose(Rm) * a.yz + transpose(Rb) * ab.yz) * dep; hgt += (a.x + ab.x) * min(loose, 1.0) * k1;
      let k2 = 1.0 - mk_ss(0.2, 0.5, f / (G1 * 0.5));
      if (k2 > 0.0) {
        let R2 = gw_rot(C.dir + 0.55);
        let b = gw_creases(R2 * cq + 3.3, L1 * 0.55, G1 * 0.55, saturate(loose * 0.7), 37u);
        g2 += transpose(R2) * b.yz * dep * 0.35 * k2; hgt += b.x * 0.4 * min(loose, 1.0) * k2;
      }
    }
    if (C.pull.z > 0.0) {
      let G3 = 0.05; let k3 = C.pull.z * (1.0 - mk_ss(0.25, 0.7, f / G3)) * gw_relief;
      if (k3 > 0.0) {
        let sway = (mk_vn(cq * 10.0, 35u) - 0.5) * 0.03;
        let a = gw_pull(max(C.pull.x - 0.008, 0.0), C.pull.y + sway + f32(Fr.vr) * 1.9, G3, select(0.13, 0.16, C.pullD.y != 0.0), 33u);
        let grp = 1.3 * smoothstep(0.35, 0.7, mk_vn(vec2f(C.pull.y * 7.0, 2.0), 34u));
        let t3 = vec2f(abs(C.pullD.y), abs(C.pullD.x));
        g2 += (C.pullD * a.y + t3 * a.z) * 0.0055 * k3 * grp; hgt += a.x * k3 * grp;
      }
    }
    //                                                     
    let ts = 0.6;
    if (dense) {
      //                                                                                                     
      var fu = normalize(vec3f(1.0, 0.2, 0.7)); var fv = normalize(vec3f(-0.3, 1.0, 0.5)); var fq = vec2f(dot(Fr.p, fu), dot(Fr.p, fv));
      if (laid && Fr.zone == 3u) { fq = C.q; fu = C.tu; fv = C.tv; }
      let nq = fq * 28.0 + i.seed * 7.0; let e1 = 0.15;
      let n0 = mk_vn(nq, 25u); let nx = mk_vn(nq + vec2f(e1, 0.0), 25u); let ny = mk_vn(nq + vec2f(0.0, e1), 25u);
      let kk = (0.03 + 0.05 * C.loose) * gw_relief * C.flat_ * (1.0 - mk_ss(0.004, 0.012, f));
      g3 += (fu * (nx - n0) + fv * (ny - n0)) / e1 * kk;
    } else {
      let tb = textureSampleGrad(mk_tB, mk_s, q / ts, 4, gx / ts, gy / ts);
      sl += tb.xy * mk_fin[4].d.w * (select(0.16, 0.08, taut) + 0.16 * C.loose) * gw_relief;
    }
    if (C.tack > 0.0) {
      let kt = C.tack * (1.0 - mk_ss(0.12, 0.3, f / 0.017)) * gw_relief * (0.3 + 0.6 * mk_vn(cq * 20.0, 42u)) ;
      let tk = gw_tacks(C.q, 0.017, 41u);
      g2 += tk.yz * 0.0012 * kt; hgt += tk.x * kt;
    }
    //                                                         
    let g = 0.006; let kg = 1.0 - mk_ss(0.15, 0.4, f / g);
    if (kg > 0.0) {
      let rip = max(mk_pulses(C.q.x / g, 0.15, f / g), mk_pulses(C.q.y / g, 0.15, f / g));
      c *= 1.0 - 0.025 * (rip - 0.28) * kg * C.flat_ * x13k;
    }
    //            
    let ks = 1.0 - mk_ss(0.001, 0.003, f);
    if (ks > 0.0) { c *= 1.0 + (mk_vn(vec2f(tq.x * 300.0, tq.y * 14.0), 67u) + mk_vn(vec2f(tq.x * 14.0, tq.y * 300.0), 68u) - 1.0) * 0.04 * ks; }
    //                                                    
    let ph = mk_h2v(vec2i(i32(C.tone * 2.0), 5), 51u) - 0.5;
    let mot = mk_vn(tq * 22.0, 69u) - 0.5;
    c *= (1.0 + ph.x * 0.05) * mix(vec3f(1.0), vec3f(1.0, 0.99, 0.965), ph.y + 0.5) * (1.0 + M.y * 0.04 + mot * 0.03);
    var rr = 0.82 + gw_rough(tq, 0.12, f, 61u) * 0.14 + ph.y * 0.06;
    if (kind == ${K.QUILT}u) {
      let pp = select(0.03, x.extra.z, x.extra.z > 0.0);
      let pq = fract(uv.x / pp) - 0.5; let kq = 1.0 - mk_ss(0.3, 0.8, f / pp);
      sl.x += -pq * 1.2 * kq;
      c *= 1.0 - 0.3 * mk_line((0.5 - abs(pq)) * pp, 0.0012, f);
    }
    if (sd < 0.08) {
      let tw = C.tape;
      let known = dot(C.sn, C.sn) > 0.5;
      let tdir = vec2f(-C.sn.y, C.sn.x);
      let kr = gw_relief * (1.0 - mk_ss(0.004, 0.012, f)) * select(1.0, 0.5, dense);
      let gw = max(select(0.0015, 0.0024, soft), f * 0.6);
      let ink = select(vec3f(0.74, 0.66, 0.54), vec3f(0.86, 0.81, 0.72), soft);
      let dk = select(1.0, 0.45, soft);
      {
        //                                                       
        let bw = max(select(0.0028, 0.0036, soft), f * 0.8);
        let bt = (sd - bw * 0.8) / bw;
        let bead = exp(-bt * bt);
        g2 += C.sn * (-2.0 * bt * bead) * 0.45 * C.ridge * kr;
        let gt = (sd - bw * 2.4) / gw;
        let gro = exp(-gt * gt);
        g2 += C.sn * (2.0 * gt * gro) * 0.35 * kr * dk;
        let groove = mk_line(sd - select(bw * 2.4, 0.0, C.lip > 0.5 || !known), 0.0014 + 0.002 * C.lip, f);
        c *= 1.0 - (0.22 * dk + 0.3 * C.lip) * groove;
        cav *= 1.0 - 0.25 * dk * gro - 0.3 * C.lip * (1.0 - mk_ss(0.0, 0.02, sd));
        //                                   
        let s1 = gw_stitch(sd - max(tw * 0.9, 0.005), C.along, f) * x13k; let s2 = gw_stitch(sd - max(tw * 1.6, 0.009), C.along + 0.0017, f) * x13k;
        let th = max(s1.x, s2.x * step(0.0065, tw));
        c = mix(c, c * ink, th * 0.85);
        c *= 1.0 - 0.08 * s1.y;
        rr += 0.05 * tapeK;
        //                                       
        let kp = (1.0 - mk_ss(0.003, 0.007, f)) * gw_relief * (0.3 + 0.8 * C.loose) * select(1.0, 0.6, dense);
        if (kp > 0.0 && known) {
          let grp = smoothstep(0.3, 0.7, mk_vn(vec2f(C.along * 14.0, C.tone + 3.0), 71u));
          let pk_ = gw_pucker(C.along + C.tone * 3.1, max(sd - tw, 0.0), 0.012, 0.028, 76u) * grp * kp;
          g2 += tdir * pk_.y * 0.0008;
          cav *= 1.0 - 0.1 * pk_.x;
        }
      }
    }
    //                                                                  
    if (mode == 4u) {
      let lp = Fr.p;
      var sb = 1.0;
      if (abs(Fr.n.x) > abs(Fr.n.z) * 0.8) {
        let zz = clamp(round((lp.z + 0.1) / 0.045), -1.0, 1.0) * 0.045 - 0.1;
        sb = gr_box(vec2f(lp.z - zz, lp.y - 0.3), vec2f(0.012, 0.016));
      }
      let st = 1.0 - mk_ss(-f, f, sb);
      let thr = gw_stitch(sb + 0.003, lp.x + lp.y + lp.z, f).x;
      c = mix(c, vec3f(0.5, 0.035, 0.03) * (0.94 + 0.12 * mk_vn(cq * 120.0, 71u)) * (1.0 - 0.3 * thr), st);
    }
    //                                          
    c *= mix(vec3f(1.0), vec3f(0.99, 0.97, 0.93), saturate(0.5 + M.y * 2.0) * wear);
    //                                                                           
    var touch = tch.x;
    if (Fr.zone == 0u) { touch = wear * 0.8 * (0.4 + 0.6 * (1.0 - mk_ss(0.0, 0.03, sd))); }
    touch = saturate(touch * gw_wear);
    let valley = saturate(-hgt * 2.0); let crest = saturate(hgt * 1.5);
    var dirt = 0.0;
    if (touch > 0.02) {
      let sm = gw_smudge(tq, tch.y, touch, f);
      let halo = touch * touch * 0.35;
      dirt = saturate(sm * (0.75 + 0.5 * crest) + halo * (0.6 + 0.8 * valley));
      c *= mix(vec3f(1.0), vec3f(0.68, 0.67, 0.65), dirt * 0.85);
      let sk = gw_scratch(tq, 0.07, tch.y, 0.7, 0.0016, touch * 0.6, f, 81u) + gw_scratch(tq + 1.7, 0.04, tch.y + 0.4, 0.9, 0.0011, touch * 0.5, f, 82u);
      c *= 1.0 - 0.25 * saturate(sk) * touch * x13k;
      rr -= 0.1 * dirt + 0.05 * touch;
    }
    s.sheen = 0.35 * (1.0 - 0.6 * dirt);
    cav *= 1.0 - 0.6 * C.occ; c *= 1.0 - 0.32 * C.occ; selfS = max(selfS, 0.6 * C.occ);
    cav *= 1.0 - 0.35 * valley;
    c *= 1.0 - 0.06 * valley;
    g3 += C.tu * g2.x + C.tv * g2.y;
    s.f0 = 0.035; r = clamp(rr - 0.04 * crest, 0.6, 1.0);
  } else if (kind == ${K.WEB}u) {
    let touch = saturate(max(tch.x, wear) * gw_wear);
    let rv = gw_rough(q, 0.08, f, 62u);
    if (mode == 1u) {
      //                                                  
      let kf = 1.0 - mk_ss(0.0015, 0.005, f);
      let n1 = mk_vn(q * 350.0, 72u) - 0.5; let n2 = mk_vn(q * 350.0, 73u) - 0.5;
      let mat_ = smoothstep(0.45, 0.7, gr_fbm(q * 60.0, 2));
      sl = vec2f(n1, n2) * 0.3 * kf * (1.0 - 0.6 * mat_);
      c *= 1.0 + n1 * 0.1 * kf - 0.04 * mat_;
      c *= mix(vec3f(1.0), vec3f(0.8, 0.78, 0.74), gw_smudge(q * 1.5, 0.3, touch * 0.6, f));
      s.sheen = 0.4; r = 0.92 + rv * 0.08 - 0.1 * mat_;
    } else if (mode == 2u) {
      //                                                
      let pp = x.extra.x; let k = 1.0 - mk_ss(0.25, 0.7, f / pp);
      let a = (uv.x + uv.y) / pp * 6.2832; let b = (uv.x - uv.y) / pp * 6.2832;
      let chk = step(0.0, sin(a * 0.5) * sin(b * 0.5));
      let w = mix(a, b, chk);
      sl = mix(vec2f(1.0, 1.0), vec2f(1.0, -1.0), chk) * cos(w) * 0.22 * k;
      c *= 1.0 + sin(w) * 0.05 * k + M.y * 0.06;
      c *= mix(vec3f(1.0), vec3f(0.75, 0.73, 0.7), gw_smudge(q, 1.57, touch * 0.7, f) * 0.7);
      s.sheen = 0.35; r += rv * 0.12;
    } else {
      //                                                   
      let pp = 0.0035; let k = 1.0 - mk_ss(0.25, 0.6, f / pp);
      let rib = sin(uv.y / pp * 6.2832);
      sl = vec2f(0.0, rib * 0.22 * k);
      c *= 1.0 + 0.06 * rib * k + M.y * 0.08;
      let st = gw_stitch(edge - 0.004, uv.x + uv.y, f) * select(1.0, 0.3, Fr.zone != 5u && Fr.zone != 7u);
      c *= 1.0 - 0.25 * st.x - 0.1 * st.y;
      let fuzz = mk_vn(q * vec2f(250.0, 80.0), 72u) - 0.5;
      c *= 1.0 + fuzz * 0.08 * (1.0 - mk_ss(0.002, 0.006, f));
      let sm = gw_smudge(q, 1.57, touch, f) * 0.8;
      c *= mix(vec3f(1.0), vec3f(0.72, 0.7, 0.66), sm);
      s.sheen = 0.35; r += rv * 0.12 - 0.08 * sm;
    }
    s.f0 = 0.035;
  } else if (kind == ${K.SHELL}u) {
    //                                      
    let ts = 0.6; let tb = textureSampleGrad(mk_tB, mk_s, wq / ts, 0, gx / ts, gy / ts);
    let gloss = select(0.0, 1.0, mode == 2u);
    sl = tb.xy * mk_fin[0].d.w * 0.2 + M.zw * 0.015;
    //                                                      
    sl += (vec2f(mk_vn(wq * 40.0, 91u), mk_vn(wq * 40.0, 92u)) - 0.5) * (0.02 + 0.05 * gloss);
    r += (tb.z - mk_fin[0].e.y) * 0.2 + gw_rough(wq, 0.1, f, 63u) * 0.16;
    c *= 1.0 + M.y * 0.03;
    let touch = saturate(select(wear * 0.5, tch.x, Fr.zone > 0u) * gw_wear);
    let dark = 1.0 - smoothstep(0.08, 0.3, c.g);
    let sm = gw_smudge(wq * 1.3, tch.y, touch, f);
    //                                                              
    c *= mix(vec3f(1.0), vec3f(0.76, 0.74, 0.71), sm * 0.7 * (1.0 - dark));
    c += vec3f(0.012) * sm * dark;
    r += mix(0.12, -0.12, dark) * sm * (1.0 - gloss) + 0.18 * sm * gloss;
    let k1 = gw_scr(wq, 0.05, tch.y, 1.0, 0.0008, touch * 0.7, f, 83u); let k2 = gw_scr(wq + 0.9, 0.03, tch.y + 1.1, 1.2, 0.0006, touch * 0.5, f, 84u);
    let sk = saturate(k1.x + k2.x);
    c = mix(c, mix(c * 0.72, vec3f(0.16, 0.16, 0.16), dark), sk * 0.7); r += 0.2 * sk;
    g3 += (wu * (k1.y + k2.y) + wv * (k1.z + k2.z)) * 0.3;
    //                                                                  
    let cl = smoothstep(0.45, 0.65, mk_vn(wq * 40.0, 5u)) * touch;
    let jag = mk_vn(wq * 250.0, 6u);
    let cd = edge - (0.001 + 0.0035 * jag) * cl;
    let on = step(0.02, cl);
    let ch = (1.0 - mk_ss(-f * 0.5, f * 0.5, cd)) * on;
    let rim = (1.0 - mk_ss(-f * 0.5, f * 0.5, cd - 0.0012)) * on;
    c = mix(c, mix(vec3f(0.5, 0.48, 0.42), vec3f(0.1), dark), rim * 0.7);
    c = mix(c, mix(vec3f(0.36, 0.35, 0.33), vec3f(0.22), dark), ch * 0.85); r = mix(r, 0.6, ch);
    s.f0 = 0.04;
    if (mode >= 1u) { let gs = min(gr_satin, 1.0) * gloss; s.coat = select(0.3, mix(0.8, 0.35, gs), mode == 2u) * (1.0 - 0.7 * max(ch, sk)); s.coatRough = select(0.25 + 0.1 * min(gr_satin, 1.0), mix(0.12, 0.35, gs), mode == 2u) + 0.2 * sm; r += 0.15 * gs; }
  } else if (kind == ${K.METAL}u || kind == ${K.KNURL}u) {
    let ts = 0.5; let st = vec2f(0.4, 1.0);
    let tb = textureSampleGrad(mk_tB, mk_s, uv * st / ts, 7, gx * st / ts, gy * st / ts);
    //                                                                            
    let sk1 = min(gr_satin, 1.0); let sk2 = max(gr_satin - 1.0, 0.0);
    //                                                                                  
    let r0 = mix(r, max(r, 0.47 + (r - 0.25) * 0.35), sk1) + 0.16 * sk2;
    r = r0 + ((tb.z - mk_fin[7].e.y) * 0.25 + gw_rough(wq, 0.08, f, 64u) * 0.16) * max(1.0 - 0.55 * sk1 - 0.25 * sk2, 0.0); c *= 1.0 + M.y * 0.06;
    let dim = 1.0 - 0.2 * sk1 * smoothstep(0.2, 0.6, c.g) - 0.2 * min(sk2, 1.0) * smoothstep(0.1, 0.4, c.g);
    c *= dim;
    sl = tb.xy * mk_fin[7].d.w * 0.25 * (1.0 - 0.5 * sk1); s.aniso = 0.3 * (1.0 - 0.5 * sk1) * (1.0 - min(sk2, 1.0));
    sl += (vec2f(mk_vn(wq * 35.0, 93u), mk_vn(wq * 35.0, 94u)) - 0.5) * 0.05 * (1.0 - 0.7 * sk1);
    let touch = saturate(select(wear * 0.6, max(tch.x, wear * 0.3), Fr.zone > 0u) * gw_wear);
    //               
    let kb = 1.0 - mk_ss(0.001, 0.003, f);
    if (kb > 0.0) { let br = mk_vn(vec2f(uv.x * 30.0, uv.y * 400.0), 85u) - 0.5; r += br * 0.08 * kb; sl.y += br * 0.05 * kb; }
    //                                             
    let sm = gw_smudge(wq * 1.5, tch.y, touch, f);
    r += 0.14 * sm * (1.0 - 0.5 * sk1); c *= 1.0 - 0.12 * sm * (1.0 - 0.4 * sk1);
    //                             
    let k1 = gw_scr(wq, 0.045, tch.y, 0.8, 0.0007, touch * 0.8, f, 86u); let k2 = gw_scr(wq + 2.1, 0.028, tch.y + 0.9, 1.4, 0.0005, touch * 0.6, f, 87u);
    let sk = saturate(k1.x + k2.x);
    c = mix(c, vec3f(0.85) * dim, sk * 0.6 * (1.0 - 0.4 * sk1)); r = mix(r, mix(0.22, r0 - 0.05, sk1), sk * 0.7); met = max(met, sk * 0.9);
    g3 += (wu * (k1.y + k2.y) + wv * (k1.z + k2.z)) * 0.35;
    //                              
    let cl = smoothstep(0.3, 0.7, mk_vn(wq * 60.0, 8u));
    let ch = (1.0 - mk_ss(0.0, 0.0012 + 0.003 * cl + f * 0.5, edge)) * saturate(touch * 1.3) * (0.3 + 0.7 * cl);
    c = mix(c, vec3f(0.88) * dim, ch * 0.75 * (1.0 - 0.4 * sk1)); r -= ch * 0.12 * (1.0 - 0.6 * sk1); met = max(met, ch);
    if (kind == ${K.KNURL}u && dense) {
      //                                                             
      c *= 0.95; r += 0.04; selfS = saturate((0.9 - ao) * 1.5) * 0.5;
    } else if (kind == ${K.KNURL}u) {
      let pp = select(0.004, x.extra.x, x.extra.x > 0.0); let k = 1.0 - mk_ss(0.3, 0.8, f / pp);
      if (mode == 1u) { //                
        let ph = fract(uv.x / pp) - 0.5; sl.x += ph * 1.4 * k; c *= 1.0 - 0.2 * mk_line((0.5 - abs(ph)) * pp, pp * 0.1, f);
      } else if (mode == 2u) { //             
        let ph = fract(uv.y / pp) - 0.5; sl.y += ph * 1.0 * k; c *= 1.0 - 0.2 * mk_line((0.5 - abs(ph)) * pp, pp * 0.1, f);
      } else if (mode == 4u) { //                                    
        let ph = (fract(uv.x / pp) - 0.5) * pp; let hw = pp * 0.27;
        let along = max(x.extra.y - edge, 0.0);
        let d = length(vec2f(ph, along)) - hw;
        let inside = 1.0 - mk_ss(-f, f, d);
        let wall = (1.0 - mk_ss(0.0, hw * 0.6, -d)) * inside;
        sl.x += ph / max(length(vec2f(ph, along)), 1e-6) * wall * 1.2 * k;
        c *= 1.0 - 0.25 * inside; cav *= 1.0 - 0.45 * inside; r += 0.12 * inside;
        c = mix(c, vec3f(0.85) * dim, (1.0 - inside) * touch * 0.3);
      } else {
        let d = vec2f(uv.x + uv.y, uv.x - uv.y) / pp; let ph = fract(d) - 0.5;
        sl += vec2f(ph.x + ph.y, ph.x - ph.y) * 0.9 * k; c *= 1.0 - 0.2 * (mix(max(abs(ph.x), abs(ph.y)) * 2.0, 0.66, 1.0 - k) - 0.3);
      }
      r += 0.1 * (1.0 - k);
    }
    if (sk1 > 0.0) { r = max(r, mix(0.05, r0 - 0.05, sk1)); }
    if (mode == 3u) { //                           
      let pp = x.extra.x; let d = vec2f(gr_rep(uv.x, pp), gr_rep(uv.y, pp));
      let hole = 1.0 - mk_ss(-f, f, length(d) - x.extra.y);
      let keep = mk_ss(pp * 0.4, pp * 0.6, edge);
      c = mix(c, vec3f(0.02), hole * keep); met *= 1.0 - hole * keep; cav = mix(1.0, 0.3, hole * keep);
    }
  } else if (kind == ${K.RUBBER}u) {
    let n = mk_vn(q * 400.0, 2u) - 0.5; let k = 1.0 - mk_ss(0.001, 0.003, f);
    c *= 1.0 + 0.2 * n * k + M.y * 0.2; r += gw_rough(wq, 0.06, f, 65u) * 0.16; s.f0 = 0.04;
    if (x.extra.x > 0.0) { let pp = x.extra.x; let ph = fract(uv.y / pp) - 0.5; let kk = 1.0 - mk_ss(0.3, 0.8, f / pp); sl.y = ph * 1.2 * kk; c *= 1.0 - 0.3 * mk_line((0.5 - abs(ph)) * pp, pp * 0.12, f); }
    if (wear > 0.0) { let sm = gw_smudge(wq * 1.5, tch.y, saturate(max(tch.x, wear) * gw_wear), f); r -= 0.2 * sm; c += vec3f(0.015) * sm; }
  } else if (kind == ${K.LENS}u && mode == 1u) {
    //                      
    c *= 0.95; met = 1.0; r = 0.08 + gw_rough(wq, 0.05, f, 66u) * 0.05;
  } else if (kind == ${K.LENS}u) {
    //                                                                                          
    let rr = length(uv);
    let ring = mk_line(rr - 0.62, 0.05, 0.05) + mk_line(rr - 0.35, 0.06, 0.05);
    c = mix(vec3f(0.02) + c * 0.06, c * 0.5, saturate(ring));
    met = 0.6; r = 0.22; s.f0 = 0.08; s.coat = 1.0; s.coatRough = 0.05;
  } else if (kind == ${K.LAMP}u) {
    //                                                      
    let rr = length(uv);
    var prof = 1.0;
    if (mode == 0u) { prof = 1.6 * exp(-rr * rr * 5.0) + 0.35 * (1.0 - smoothstep(0.7, 1.0, rr)) * (0.7 + 0.3 * sin(rr * 40.0)); }
    else if (mode == 1u) { let g = fract(uv * 3.0) - 0.5; prof = 0.3 + 1.5 * exp(-dot(g, g) * 18.0); }
    em = x.emit * x.state * prof;
    c = vec3f(0.7); r = 0.15; s.coat = 1.0; s.coatRough = 0.05;
  } else if (kind == ${K.SCREEN}u) {
    let t = gr_digits(vec2f(uv.x, uv.y), 2.0, 17u);
    let seg = mk_pulses(uv.x * 60.0, 0.8, f * 600.0);
    em = c * (0.04 + t * seg * select(1.5, x.extra.x, x.extra.x > 0.0)) * x.state;
    c = vec3f(0.015, 0.02, 0.02); r = 0.25; s.coat = 1.0; s.coatRough = 0.05;
  } else if (kind == ${K.GRILLE}u) {
    let pp = select(0.006, x.extra.x, x.extra.x > 0.0);
    var solid: f32;
    if (mode == 1u) { let d = vec2f(gr_rep(uv.x + floor(uv.y / pp) * pp * 0.5, pp), gr_rep(uv.y, pp)); solid = mix(mk_ss(-f, f, length(d) - pp * 0.32), 0.68, mk_ss(0.3, 0.8, f / pp)); }
    else { solid = mk_pulses(uv.y / pp, 0.55, f / pp); sl.y = (fract(uv.y / pp) - 0.3) * (1.0 - mk_ss(0.3, 0.8, f / pp)); }
    c *= mix(0.08, 1.0, solid); cav = mix(0.3, 1.0, solid); met *= solid;
  } else if (kind == ${K.DECAL}u) {
    let id = u32(floor(uv.x / 2.0)); let dq = vec2f(uv.x - f32(id) * 2.0, uv.y);
    let fd = max(length(gx), length(gy)) * 0.7;
    let d = gr_decal(id, clamp(dq, vec2f(0.0), vec2f(1.0)), fd);
    c = mix(c, d.rgb * mix(1.0, gw_white, smoothstep(0.5, 0.7, d.g)), d.a) * (1.0 + M.y * 0.05);
    r += gw_rough(wq, 0.06, f, 67u) * 0.12;
    if (id >= 10u) { s.sheen = 0.3; s.f0 = 0.035; }
    if (id <= 2u || id == 7u) { //            
      let k = 1.0 - mk_ss(0.0006, 0.002, f);
      let th = sin((dq.x + dq.y) * 500.0); sl = vec2f(th * 0.2 * k); c *= 1.0 + 0.08 * th * k; s.sheen = 0.35; r = 0.7;
    }
  }
  if (Fr.zone == 4u && (kind == ${K.METAL}u || kind == ${K.KNURL}u || kind == ${K.DECAL}u)) { let wl = gw_wells(Fr.p, Fr.n); cav *= 1.0 - 0.5 * wl; c *= 1.0 - 0.25 * wl; selfS = max(selfS, 0.4 * wl); }
  //                            
  c *= mix(vec3f(1.0), vec3f(0.82, 0.8, 0.76), saturate((1.0 - ao) * 1.6) * saturate(wear * 1.5 * gw_wear));
  s.albedo = clamp(c, vec3f(0.0), vec3f(select(0.85, 0.95, met > 0.5)));
  s.rough = clamp(r, 0.05, 1.0); s.metal = saturate(met); s.cavity = cav;
  var gm = gw_out(Fr.cs, g3); gm -= i.ng * dot(gm, i.ng);
  //                                                                     
  let gl = length(gm); let gmax = mix(0.35, 0.8, saturate(dot(i.ng, V) * 1.5)); gm *= gmax / sqrt(gmax * gmax + gl * gl);
  s.n = normalize(i.ng - T * sl.x - B * sl.y - gm);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  var o: MkOut; o.s = s; o.emit = em; o.occl = cav * ao; o.selfShadow = selfS;
  o = x13hard_apply(o, i, V, x, Fr, kind, f);${x13texhardGearCall}
  o = x13helmet_apply(o, i, V, x, Fr, kind, f);
  o = x13pack_apply(o, i, V, x, Fr, kind, f);
  o = x13texcover_apply(o, i, V, x, Fr, kind, f);
  return o;
}
`
  );
}
const isOurs = (p) => p && p.user && p.user[0] >>> 24 === GATE;
export const isGearPart = isOurs;
function prepare(m, out, base) {
  if (!m.parts?.some(isOurs)) return out;
  const shared = REFLECT.shared === true || (REFLECT.shared === 'auto' && !!globalThis.__star?.suit);
  return m.parts.map((p, i) => {
    if (!isOurs(p)) return out ? out[i] : null;
    if (shared && p.fxSurface) return base ? base[i] : null;
    let extra = p.extra;
    if (p.visorOff && p.bounds)
      extra = [...[0, 1, 2].map((a) => (p.bounds.min[a] + p.bounds.max[a]) / 2 + p.visorOff[a]), extra[3]];
    return { user: p.user, extra, color: p.gearFrame || [0, 0, 0, 0] };
  });
}
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';

function attach(FS, G) {
  if (!FS || FS.gearOn) return FS;
  const f0 = FS.film;
  FS.film = (l) => {
    G.film = l;
    return f0?.call(FS, l);
  };
  if (f0?.vessel) FS.film.vessel = true;
  const desc = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  let get = desc?.get ? () => desc.get.call(FS) : null,
    cur = get ? '' : FS.wgsl || '';
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = get ? get() : cur;
      return (
        w +
        (w.includes('fn fs_vessel') ? '' : '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n') +
        code(REFLECT)
      );
    },
    set: (v) => {
      get = null;
      cur = v;
    },
  });
  const h = FS.hook;
  FS.hook = (src) => {
    const s = h ? h.call(FS, src) : src;
    return s.includes(KEY)
      ? s.replace(
          KEY,
          `${KEY}
  if ((x.user.x >> 24u) == ${GATE}u && !ofm_special(x)) { return gr_eval(i, V, x); }
  return gr_next(i, V, x);
}
fn gr_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
        )
      : s;
  };
  const ids = FS.ids || [FS.id];
  FS.ids = {
    includes: (id) => {
      ids.includes(id);
      return true;
    },
  };
  const p0 = FS.prepare;
  FS.prepare = (m, b) => prepare(m, p0 ? p0.call(FS, m, b) : b, b);
  FS.gearOn = true;
  return FS;
}

export const dullerAsked = (...L) => L.flat().some((a) => /(^|[,\s+])(alt-)?duller($|[,\s+])/i.test(String(a ?? '')));
/*                                                            */
export function installSurfaces(over) {
  if (over) Object.assign(REFLECT, over);
  const C = globalThis.__cfg || {};
  if (C.gearSatin != null) REFLECT.satin = +C.gearSatin;
  else if (dullerAsked(C.alt, C.skinAlt, C.skin?.alt, C.outside?.alt, C.outside?.parts?.skin?.alt)) REFLECT.satin = 2;
  if (globalThis.__cfg?.gearSurf) Object.assign(REFLECT, globalThis.__cfg.gearSurf);
  if (over) for (const p of VISORS) p.fxSurface = visorTag();
  const G = (globalThis.__gearSurf ||= {});
  if (G.on) {
    if (G.inner) attach(globalThis.__forgeSurf, G);
    return true;
  }
  const FS = globalThis.__forgeSurf;
  if (FS && FS.hook) {
    G.on = G.inner = true;
    attach(FS, G);
    const d = Object.getOwnPropertyDescriptor(globalThis, '__forgeSurf');
    if (!d || d.configurable) {
      let cur = FS;
      const get = d?.get || (() => cur),
        set =
          d?.set ||
          ((v) => {
            cur = v;
          });
      Object.defineProperty(globalThis, '__forgeSurf', {
        configurable: true,
        enumerable: true,
        get: () => get(),
        set: (v) => {
          set(v);
          attach(get(), G);
        },
      });
    }
    return true;
  }
  if (!G.wait && globalThis.document) {
    G.wait = true;
    ensureSurfaces();
  }
  return true;
}
/*                                                                            */
export async function ensureSurfaces() {
  if (!globalThis.__forgeSurf) {
    try {
      (await import('../../adopted/fresh/geo-surf.js')).installSurfaces();
    } catch {}
  }
  installSurfaces();
  const G = globalThis.__gearSurf;
  if (G.on) return;
  G.on = true;
  const prev = globalThis.__surfFinish,
    has = !!prev?.wgsl;
  globalThis.__surfFinish = {
    ...(prev || {}),
    roles: !!prev?.roles,
    get wgsl() {
      return (
        code(REFLECT) +
        (has ? String(prev.wgsl).replace(/fn\s+sf_finish\s*\(/, 'fn gr_prev_finish(') : '') +
        `
fn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  if ((x.user.x >> 24u) == ${GATE}u) { return gr_eval(i, V, x); }
  ${has ? 'return gr_prev_finish(o, i, V, x);' : 'return o;'}
}`
      );
    },
    prepare: (m, b) => prepare(m, prev?.prepare ? prev.prepare(m, b) : b, b),
  };
}
