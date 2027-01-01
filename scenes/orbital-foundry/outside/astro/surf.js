import { RING_CODE, RING_APPLY } from './x13fabric-rings.js';
import { x13texhardRingApply } from './x13texhard-astro.js';
const GATE = 0x5a;
export const K = {
  cloth: 0,
  paint: 1,
  metal: 2,
  visor: 3,
  rubber: 4,
  web: 5,
  decal: 6,
  lamp: 7,
  hull: 8,
  panel: 9,
  glove: 10,
  limb: 11,
  cover: 12,
};
const b8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const BASE = {
  0: 'mli-cloth',
  1: 'paint-white',
  2: 'anodised',
  3: 'anodised-gold',
  4: 'carbon',
  5: 'mli-cloth',
  6: 'mli-cloth',
  7: 'paint-white',
  8: 'brushed',
  9: 'paint-grey',
  10: 'mli-cloth',
  11: 'mli-cloth',
  12: 'mli-cloth',
};
/*                                                                                                */
export function fin(kind, color, rough = 0.6, v = 0, extra = [0, 0, 0, 0]) {
  const k = K[kind];
  const c = color.map(Math.sqrt);
  const tag =
    k === 3
      ? { family: 'visor', tint: 'gold' }
      : [0, 10, 11, 12].includes(k)
        ? { family: 'suit', kind: 'fabric', color, folds: 0.3 }
        : k === 5
          ? { family: 'suit', kind: 'webbing', color }
          : k === 4
            ? { family: 'suit', kind: 'rubber', color }
            : k === 1 && !v
              ? { family: 'shell', color, rough }
              : k === 2
                ? { family: 'shell', color, rough, metal: 1 }
                : k === 8
                  ? { family: 'steel', kind: 'hull' }
                  : false;
  return {
    finish: BASE[k],
    tint: [1, 1, 1],
    fxSurface: tag,
    user: [
      ((GATE << 24) | (v << 8) | k) >>> 0,
      (b8(c[0]) | (b8(c[1]) << 8) | (b8(c[2]) << 16) | (b8(rough) << 24)) >>> 0,
    ],
    extra: [...extra, 0, 0, 0, 0].slice(0, 4),
  };
}
const W = [0.76, 0.75, 0.72];
export const FINISHES = {
  cloth: fin('cloth', W, 0.85, 0, [0, 0, 0, 0.25]),
  cover: fin('cover', [0.77, 0.76, 0.73], 0.8, 0, [0.16, 0.22, 0, 0.2]),
  cover2: fin('cover', [0.74, 0.73, 0.7], 0.8, 0, [0.3, 0.26, 0, 0.6]),
  red: fin('cloth', [0.45, 0.03, 0.025], 0.8, 1, [0, 0, 0, 0.2]),
  shell: fin('paint', [0.75, 0.74, 0.71], 0.42),
  shellGrey: fin('paint', [0.42, 0.42, 0.41], 0.45),
  cream: fin('paint', [0.72, 0.69, 0.6], 0.5),
  black: fin('paint', [0.025, 0.025, 0.027], 0.45),
  alu: fin('metal', [0.72, 0.72, 0.73], 0.32),
  steel: fin('metal', [0.6, 0.6, 0.61], 0.24),
  darkMetal: fin('metal', [0.16, 0.16, 0.17], 0.38),
  blue: fin('metal', [0.12, 0.25, 0.7], 0.3),
  redMetal: fin('metal', [0.7, 0.1, 0.07], 0.3),
  gold: fin('metal', [0.85, 0.62, 0.25], 0.3),
  chrome: fin('metal', [0.9, 0.9, 0.92], 0.08),
  visor: fin('visor', [1.0, 0.8, 0.62], 0.05),
  rubber: fin('rubber', [0.36, 0.35, 0.33], 0.7),
  sole: fin('rubber', [0.6, 0.58, 0.54], 0.75, 1),
  glove: fin('glove', [0.74, 0.73, 0.7], 0.8),
  web: fin('web', [0.5, 0.48, 0.44], 0.85),
  webGrey: fin('web', [0.3, 0.3, 0.3], 0.85),
  velcro: fin('web', [0.5, 0.5, 0.49], 0.95, 1),
  flag: fin('decal', W, 0.8, 0),
  patch: fin('decal', W, 0.8, 1),
  patch2: fin('decal', W, 0.8, 2),
  num: fin('decal', [0.72, 0.69, 0.6], 0.5, 3),
  num2: fin('decal', [0.72, 0.69, 0.6], 0.5, 4),
  label: fin('decal', W, 0.6, 5),
  lamp: fin('lamp', [1, 0.95, 0.88], 0.2, 0, [5, 0, 0, 0]),
  led: fin('lamp', [0.3, 1, 0.3], 0.2, 0, [2, 0, 0, 0]),
  lens: fin('paint', [0.01, 0.012, 0.016], 0.08, 1),
  panel: fin('panel', [0.6, 0.6, 0.58], 0.5),
  display: fin('panel', [0.05, 0.07, 0.05], 0.2, 1),
  bag: fin('cover', [0.2, 0.2, 0.21], 0.85, 1, [0.2, 0.2, 0, 0.8]),
  hull: fin('hull', [0.55, 0.55, 0.56], 0.3),
  rail: fin('metal', [0.8, 0.6, 0.28], 0.35),
};
const v3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(4)).join(',')})`;
const nz = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const dipOf = (e) => e.dip ?? (e.radiusDeg ? -Math.sin(((90 - e.radiusDeg) * Math.PI) / 180) : -0.34);
function envCode(env, shots) {
  const one = (e) =>
    `AsEnv(${v3(nz(e.sun || [0.5, 0.6, 0.6]))}, ${v3(nz(e.up || [0, 1, 0]))}, ${(+dipOf(e)).toFixed(4)})`;
  const cases = (shots || []).map((e, i) => (e ? `if (k == ${i}) { return ${one(e)}; }` : '')).join(' ');
  return `struct AsEnv { sun: vec3f, up: vec3f, dip: f32 }
var<private> AS_SUN: vec3f;
var<private> AS_UP: vec3f;
var<private> AS_DIP: f32;
//as_env
fn as_pick(k: i32) -> AsEnv { ${cases} return ${one(env)}; }
//as_end
`;
}
function code(env, shots) {
  return /* wgsl */ `
${envCode(env, shots)}
const AS_GAIN = ${(env.gain ?? 1.1).toFixed(3)};
const AS_HULL = ${(env.hull ?? 4.5).toFixed(3)};
fn as_h(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn as_n(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(as_h(i), as_h(i + vec2f(1, 0)), u.x), mix(as_h(i + vec2f(0, 1)), as_h(i + vec2f(1, 1)), u.x), u.y); }
fn as_fbm(p0: vec2f) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var k = 0; k < 4; k++) { s += a * as_n(p); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
fn as_aa(x: f32, w: f32, f: f32) -> f32 { return 1.0 - smoothstep(w - f, w + f, abs(x)); }
fn as_fade(size: f32, f: f32) -> f32 { return 1.0 - smoothstep(size * 0.25, size * 0.9, f); }
//                                              
fn as_crease(p: vec2f, amt: f32) -> f32 {
  let w = as_n(p * vec2f(9.0, 14.0)) - 0.5;
  let q = vec2f(p.x * 11.0 + w * 1.5, p.y * 48.0 + w * 3.0 + p.x * 6.0);
  let a = as_n(q); let r = 1.0 - abs(a * 2.0 - 1.0);
  let q2 = vec2f(p.x * 23.0 - w, p.y * 95.0 + w * 5.0 - p.x * 14.0);
  let b = as_n(q2 + 3.7); let r2 = 1.0 - abs(b * 2.0 - 1.0);
  let m = smoothstep(0.3, 0.7, as_n(p * 7.0 + 11.0));
  return (r * r * 0.0022 * (0.4 + m) + r2 * r2 * 0.0008) * amt;
}
fn h01(R: vec3f) -> f32 { return 0.5 + 0.5 * sin(R.x * 3.0 + R.y * 2.0); }
fn as_bump(i: MkIn, du: f32, dv: f32) -> vec3f { return normalize(i.ng - i.tangent * du - i.btan * dv); }

//                                                                         
fn as_env(R: vec3f, P: vec3f) -> vec3f {
  let h = dot(R, AS_UP);
  let dip = AS_DIP;
  var t1 = normalize(cross(AS_UP, vec3f(0.31, 0.12, 0.94))); let t2 = cross(AS_UP, t1);
  var c = vec3f(0.012, 0.012, 0.014);
  if (h < dip) {
    let d = max(dip - h, 0.0);
    let g = vec2f(dot(R, t1), dot(R, t2)) / (d + 0.12);
    let cl = as_fbm(g * 1.6 + vec2f(3.0, 1.0));
    let cl2 = as_fbm(g * 5.0);
    let cloud = smoothstep(0.42, 0.68, cl * 0.75 + cl2 * 0.3);
    let sea = vec3f(0.04, 0.08, 0.16);
    var e = mix(sea, vec3f(0.8, 0.82, 0.85), cloud);
    let gl = pow(max(dot(reflect(R, AS_UP), AS_SUN), 0.0), 30.0);
    e += vec3f(1.0, 0.9, 0.75) * gl * 1.5;
    c = mix(vec3f(0.35, 0.55, 1.0) * 0.8, e, smoothstep(0.0, 0.25, d));
  } else {
    let a = exp(-(h - dip) * 45.0);
    c += vec3f(0.2, 0.45, 1.0) * a * 0.9;
  }
  let sd = max(dot(R, AS_SUN), 0.0);
  c += vec3f(1.0, 0.95, 0.88) * (smoothstep(0.9993, 0.9997, sd) * 60.0 + pow(sd, 400.0) * 1.5);
  //                                
  if (AS_HULL > 0.0) {
    let o = P.yz; let d = R.yz; let A = dot(d, d); let B = dot(o, d); let C = dot(o, o) - AS_HULL * AS_HULL;
    let disc = B * B - A * C;
    if (disc > 0.0 && A > 1e-5 && C > 0.0) {
      let t = (-B - sqrt(disc)) / A;
      let X = P.x + R.x * t;
      if (t > 0.0 && abs(X) < 26.0) {
        let n = vec3f(0.0, normalize(o + d * t));
        let rr = reflect(R, n);
        let ang = atan2(n.z, n.y);
        let ring = abs(fract(X / 1.83) - 0.5);
        let seam = smoothstep(0.47, 0.5, ring);
        let lit = max(dot(n, AS_SUN), 0.0);
        let hr = dot(rr, AS_UP);
        var s = mix(vec3f(0.25, 0.32, 0.45), vec3f(0.03), smoothstep(dip - 0.06, dip + 0.09, hr));
        s += vec3f(0.5, 0.5, 0.52) * lit * (0.7 + 0.3 * as_n(vec2f(X * 2.0, ang * 12.0)));
        s += vec3f(1.0, 0.95, 0.9) * pow(max(dot(rr, AS_SUN), 0.0), 20.0) * 4.0;
        if (n.y < 0.08) { s = vec3f(0.02) + vec3f(0.05) * lit; }
        c = s * (1.0 - 0.5 * seam);
      }
    }
  }
  return c;
}

fn as_seg(p: vec2f, d: i32) -> f32 {
  //                                  
  var m = 0u;
  switch d { case 0: { m = 63u; } case 1: { m = 6u; } case 2: { m = 91u; } case 3: { m = 79u; } case 4: { m = 102u; } case 5: { m = 109u; } case 6: { m = 125u; } case 7: { m = 7u; } case 8: { m = 127u; } default: { m = 111u; } }
  let w = 0.09; var r = 0.0;
  let inx = step(0.1, p.x) * step(p.x, 0.9);
  if ((m & 1u) != 0u && abs(p.y - 0.92) < w * 0.7) { r = max(r, inx); }
  if ((m & 64u) != 0u && abs(p.y - 0.5) < w * 0.7) { r = max(r, inx); }
  if ((m & 8u) != 0u && abs(p.y - 0.08) < w * 0.7) { r = max(r, inx); }
  let hi = step(0.5, p.y) * step(p.y, 0.95); let lo = step(0.05, p.y) * step(p.y, 0.5);
  let L = step(abs(p.x - 0.15), w); let R = step(abs(p.x - 0.85), w);
  if ((m & 2u) != 0u) { r = max(r, R * hi); } if ((m & 4u) != 0u) { r = max(r, R * lo); }
  if ((m & 16u) != 0u) { r = max(r, L * lo); } if ((m & 32u) != 0u) { r = max(r, L * hi); }
  return r;
}

fn as_decal(uv: vec2f, v: u32, base: vec3f, f: f32) -> vec3f {
  let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  if (v == 0u) {
    var c = select(vec3f(0.8, 0.78, 0.75), vec3f(0.5, 0.03, 0.04), (i32(floor(uv.y * 13.0)) & 1) == 0);
    if (uv.x < 0.42 && uv.y > 0.46) {
      let g = fract(vec2f(uv.x / 0.42 * 6.0, (uv.y - 0.46) / 0.54 * 5.0)) - 0.5;
      c = mix(vec3f(0.03, 0.05, 0.2), vec3f(0.8), 1.0 - smoothstep(0.12, 0.22, length(g)));
    }
    return mix(vec3f(0.7, 0.55, 0.2), c, step(0.03, e));
  }
  if (v == 1u || v == 2u) {
    //                                                        
    let p = uv * 2.0 - 1.0; let r = length(p);
    var c = select(vec3f(0.04, 0.07, 0.16), vec3f(0.06, 0.06, 0.07), v == 2u);
    let hz = length(p - vec2f(0.0, -1.25));
    c = mix(c, vec3f(0.16, 0.3, 0.5), 1.0 - smoothstep(0.98, 1.0, hz));
    c = mix(c, vec3f(0.75, 0.75, 0.72), 1.0 - smoothstep(0.02, 0.04, abs(hz - 1.0)));
    let ch = abs(p.y - 0.35 + abs(p.x) * 1.1);
    c = mix(c, vec3f(0.78, 0.76, 0.7), (1.0 - smoothstep(0.06, 0.08, ch)) * step(abs(p.x), 0.38));
    return mix(c, select(vec3f(0.7, 0.52, 0.12), vec3f(0.6, 0.6, 0.6), v == 2u), step(0.84, r));
  }
  if (v == 3u || v == 4u) {
    let q = (uv - vec2f(0.2, 0.12)) / vec2f(0.6, 0.76);
    var k = 0.0; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { k = as_seg(q, select(5, 6, v == 4u)); }
    return mix(base, vec3f(0.02), k);
  }
  //              
  let row = floor(uv.y * 6.0); let col = floor(uv.x * 28.0);
  let ink = step(0.45, as_h(vec2f(col, row))) * step(0.3, fract(uv.y * 6.0)) * step(fract(uv.y * 6.0), 0.75) * step(0.08, e);
  return mix(base, vec3f(0.05), ink * 0.8);
}

${RING_CODE}
fn as_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  var o: MkOut; var s = mk_default_surf(i.ng);
  let ev = as_pick(sf_shot(x.time)); AS_SUN = ev.sun; AS_UP = ev.up; AS_DIP = ev.dip;
  let kind = x.user.x & 255u; let vr = (x.user.x >> 8u) & 255u;
  let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb * pk.rgb; var r = pk.a;
  let uv = i.uv; let f = clamp(max(length(i.duvx), length(i.duvy)) * 0.7, 1e-5, 1.0);
  let E = x.extra; let sd = i.seed * 37.0;
  var cav = 1.0; var em = vec3f(0.0);
  s.anisoDir = i.tangent;
  switch kind {
    case 0u, 10u, 11u, 12u: {
      //             
      let p = uv + sd;
      var amt = E.w; if (kind == 10u) { amt = 0.25; }
      if (kind == 11u) { amt *= 0.25 + 1.2 * saturate(i.edge * 2.0) * select(0.0, 1.0, i.edge < 50.0); }
      let sc = select(1.0, 2.6, kind == 10u);
      let fd = as_fade(0.012 / sc, f);
      var du = 0.0; var dv = 0.0;
      if (fd > 0.0 && amt > 0.0) {
        let e = max(f, 0.0008);
        let h0 = as_crease(p * sc, amt); let h1 = as_crease((p + vec2f(e, 0)) * sc, amt); let h2 = as_crease((p + vec2f(0, e)) * sc, amt);
        du = (h1 - h0) / e * fd / sc * 1.3; dv = (h2 - h0) / e * fd / sc * 1.3;
        cav *= 1.0 - 0.10 * fd * amt * (1.0 - saturate(h0 / 0.0015));
      }
      //             
      let g = 0.006; let gf = as_fade(g, f);
      if (gf > 0.0) {
        let q = fract(uv / g) - 0.5; let ln = max(as_aa(q.x, 0.06, f / g), as_aa(q.y, 0.06, f / g));
        c *= 1.0 - 0.04 * ln * gf; du += (q.x) * 0.04 * gf; dv += (q.y) * 0.04 * gf;
      }
      let wv = as_fade(0.0012, f);
      if (wv > 0.0) { let q = uv / 0.0012 * 6.283; du += sin(q.x) * 0.05 * wv; dv += sin(q.y) * 0.05 * wv; }
      let mot = as_fbm(p * 5.0);
      c *= 0.96 + 0.07 * mot;
      //                                 
      let gr = smoothstep(0.5, 0.85, as_fbm(p * 9.0 + 4.0)) * (i.edge * 0.6 * select(0.0, 1.0, i.edge < 50.0) + select(0.0, 0.35, kind == 10u));
      c = mix(c, c * vec3f(0.62, 0.6, 0.57), saturate(gr));
      if (kind == 11u && vr == 1u) { let bd = as_aa(uv.y - 0.27, 0.0125, f); c = mix(c, vec3f(0.45, 0.03, 0.025) * (0.9 + 0.15 * mot), bd); }
      //      
      var sdist = 1.0; var along = uv.y; var across = true;
      if (kind == 11u) {
        //                                                                   
        let C = max(E.x, 0.05);
        let a = abs(fract(uv.x / C * 2.0 + 0.5) - 0.5) * C * 0.5;
        sdist = a;
        let b1 = abs(uv.y - E.y); let b2 = abs(uv.y - E.z);
        let b = min(b1, b2); if (b < sdist) { sdist = b; along = uv.x; across = false; }
      } else if (kind == 12u) {
        let q = abs(fract(uv / E.xy + 0.5) - 0.5) * E.xy;
        sdist = min(q.x, q.y); if (q.y < q.x) { along = uv.x; across = false; }
      } else if (kind == 10u && E.x > 0.0) {
        sdist = abs(fract(uv.x / E.x * 2.0 + 0.5) - 0.5) * E.x * 0.5;
      }
      if (sdist < 0.02) {
        let sf = max(as_fade(0.006, f), 0.25);
        let groove = as_aa(sdist, 0.0012, f);
        let st = as_aa(sdist - 0.006, 0.0006, f) * step(0.35, fract(along / 0.004)) ;
        let stf = mix(as_aa(sdist - 0.006, 0.0008, f) * 0.5, st, as_fade(0.004, f));
        c *= 1.0 - (0.16 * groove + 0.12 * stf) * sf;
        let bump = (smoothstep(0.0, 0.004, sdist) - smoothstep(0.008, 0.016, sdist)) * 0.25 * sf;
        if (across) { du += bump; } else { dv += bump; }
        cav *= 1.0 - 0.15 * groove;
      }
      if (kind == 10u && vr == 1u) {
        //                        
        let q = fract(uv / 0.004) - 0.5; let df = as_fade(0.004, f);
        let dt = (1.0 - smoothstep(0.25, 0.35, length(q))) * df;
        c = mix(c, c * 0.55, mix(0.3, dt, df)); du += q.x * dt; dv += q.y * dt; r = 0.6;
      }
      s.n = as_bump(i, du, dv);
      s.sheen = 0.35; s.f0 = 0.03;
      //                                                                         
      r = r + (mot - 0.47) * 0.12 + (as_n(p * 38.0 + 2.0) - 0.5) * 0.08 * as_fade(0.02, f) - 0.08 * saturate(gr) + (as_n(p * 400.0) - 0.5) * 0.06 * as_fade(0.003, f);
    }
    case 1u: {
      let m = as_fbm(uv * 30.0 + sd);
      c *= 0.96 + 0.07 * m; r = r + (m - 0.5) * 0.12;
      if (vr == 1u) { s.coat = 1.0; s.coatRough = 0.05; s.f0 = 0.08; }
      else { s.coat = 0.15; s.coatRough = 0.3; }
    }
    case 2u: {
      let m = as_n(vec2f(uv.x * 20.0, uv.y * 900.0) + sd);
      let m2 = as_fbm(uv * 40.0 + sd);
      s.metal = 1.0; r = r * (0.8 + 0.4 * m2) + (m - 0.5) * 0.06 * as_fade(0.002, f);
      c *= 0.9 + 0.15 * m2;
      if (r > 0.15) { s.aniso = 0.3; }${RING_APPLY}${x13texhardRingApply}
    }
    case 3u: {
      let n = normalize(x.toWorld * i.ng); let Vw = normalize(x.toWorld * V);
      let R = reflect(-Vw, n);
      let fr = pow(1.0 - saturate(dot(n, Vw)), 5.0);
      let tint = mix(c, vec3f(1.0, 0.9, 0.7), fr * 0.5);
      var env = as_env(R, x.wpos);
      //                                                                  
      let Rl = reflect(-V, i.ng);
      let body = (1.0 - smoothstep(-0.78, -0.7, Rl.y + 0.25 * Rl.x * Rl.x)) ;
      let sl = saturate(dot(normalize(x.toWorld * vec3f(0.0, 0.5, 0.8)), AS_SUN) * 0.6 + 0.4);
      let det = as_n(Rl.xz * 18.0) * 0.5 + step(0.5, fract(Rl.x * 9.0)) * 0.2;
      let own = vec3f(0.6, 0.58, 0.55) * (0.08 + 0.45 * sl) * (0.55 + 0.6 * det);
      env = mix(env, own, body);
      let dust = as_fbm(uv * 25.0);
      em = env * tint * AS_GAIN * (0.92 + 0.12 * dust);
      em += c * (0.01 + 0.02 * saturate(h01(R)));
      //                                                                       
      c = vec3f(0.002); s.metal = 0.0; s.f0 = 0.0; r = 0.9;
    }
    case 4u: {
      let m = as_n(uv * 400.0); c *= 0.9 + 0.2 * m;
      if (vr == 1u) { let q = abs(fract(uv.y / 0.015) - 0.5); let fd = as_fade(0.015, f); c *= 1.0 - 0.3 * as_aa(q, 0.12, f / 0.015) * fd; s.n = as_bump(i, 0.0, (fract(uv.y / 0.015) - 0.5) * fd); }
    }
    case 5u: {
      let fd = as_fade(0.002, f);
      let w = sin(uv.y / 0.002 * 6.283) * 0.5 + 0.5;
      let w2 = as_n(uv * 600.0);
      c *= mix(1.0, 0.85 + 0.25 * select(w, w2, vr == 1u), fd) * (0.92 + 0.12 * as_n(uv * 20.0 + sd));
      s.n = as_bump(i, 0.0, (w - 0.5) * 0.5 * fd); s.sheen = 0.4;
    }
    case 6u: {
      c = as_decal(uv, vr, c, f);
      if (vr < 3u) { let fd = as_fade(0.01, f); let w = sin((uv.x + uv.y) * 400.0); c *= 0.92 + 0.1 * w * fd; s.n = as_bump(i, w * 0.15 * fd, 0.0); s.sheen = 0.5; }
    }
    case 7u: { em = c * E.x * max(x.state, 0.0); c *= 0.5; }
    case 8u: {
      let ring = abs(fract(uv.x / 1.83 + 0.5) - 0.5) * 1.83;
      let cell = vec2f(floor(uv.x / 1.83), floor(uv.y / 3.5));
      let hh = as_h(cell);
      let e = 0.02; let q = uv * vec2f(1.3, 0.8);
      let h0 = as_n(q); let h1 = as_n(q + vec2f(e, 0)); let h2 = as_n(q + vec2f(0, e));
      let weld = as_aa(ring, 0.006, f);
      let tintz = 1.0 - smoothstep(0.0, 0.08, ring);
      c = mix(c * (0.92 + 0.12 * hh), c * vec3f(1.0, 0.85, 0.7), tintz * 0.5) * (1.0 - 0.5 * weld);
      r = r + (hh - 0.5) * 0.08 + (as_fbm(uv * 2.0) - 0.5) * 0.1;
      s.metal = 0.8; s.aniso = 0.3;
      s.n = as_bump(i, (h1 - h0) / e * 0.006, (h2 - h0) / e * 0.006);
    }
    case 9u: {
      if (vr == 1u) {
        let row = floor(uv.y * 4.0); let col = floor(uv.x * 16.0);
        let on = step(0.4, as_h(vec2f(col, row))) * step(0.25, fract(uv.y * 4.0)) * step(0.2, fract(uv.x * 16.0));
        em = vec3f(0.5, 0.9, 0.4) * on * 0.8; s.coat = 1.0;
      } else {
        let g = uv * vec2f(6.0, 4.0); let q = fract(g); let hh = as_h(floor(g));
        let ink = step(0.15, q.x) * step(q.x, 0.85) * step(0.1, q.y) * step(q.y, 0.18) + step(0.3, q.x) * step(q.x, 0.3 + hh * 0.5) * step(0.8, q.y) * step(q.y, 0.88);
        c = mix(c, vec3f(0.05), saturate(ink));
        if (hh > 0.8) { c = mix(c, vec3f(0.6, 0.1, 0.05), step(0.3, q.x) * step(q.x, 0.7) * step(0.35, q.y) * step(q.y, 0.65)); }
      }
    }
    default: {}
  }
  s.albedo = c * i.tint; s.rough = clamp(r, 0.03, 1.0); s.cavity = cav;
  o.s = s; o.emit = em; o.occl = cav * i.ao; o.selfShadow = 0.0;
  return o;
}
`;
}
let ENV = {};
const SHOTS = new Map();
const ST = (globalThis.__astroSurf ||= { film: null, on: false, mine: new WeakSet() });
/*                                                                     */
export function setShotEnv(id, env) {
  SHOTS.set(id, { ...(SHOTS.get(id) || {}), ...env });
  installSurfaces();
  return SHOTS.get(id);
}
export const shotEnv = (id) => ({ ...ENV, ...(SHOTS.get(id) || {}) });
function envNow() {
  const O = globalThis.__outside || {};
  const ids = ST.film || [...SHOTS.keys()];
  return envCode(
    ENV,
    ids.map((id) => {
      const e = SHOTS.get(id),
        C = O[id];
      if (e) return { ...ENV, ...e };
      return C?.earth?.up && C.sun
        ? { ...ENV, sun: C.sun.dir || C.sun, up: C.earth.up, radiusDeg: C.earth.radiusDeg }
        : null;
    }),
  );
}
const fresh = (w) =>
  w.replace(
    /\/\/as_env[\s\S]*?\/\/as_end/,
    () => '//as_env' + envNow().split('//as_env')[1].split('//as_end')[0] + '//as_end',
  );
/*                                                                                         */
export function installSurfaces(env = {}) {
  ENV = { ...ENV, ...env };
  const F = globalThis.__forgeSurf;
  if (F && !ST.hooked) {
    ST.hooked = true;
    const f0 = F.film;
    F.film = (l) => {
      ST.film = (l || []).map((q) => q.id);
      return f0?.call(F, l);
    };
    if (f0?.vessel) F.film.vessel = true;
  }
  if (ST.on) return;
  ST.on = true;
  const head = 'if ((x.user.x >> 24u) == ' + GATE + 'u) { return as_eval(i, V, x); }';
  const ours = (p) =>
    p.user && p.user[0] >>> 24 === GATE && !((ENV.shared ?? !!globalThis.__star?.suit) && p.fxSurface);
  const wrap = (prev) => {
    if (prev && ST.mine.has(prev)) prev = prev.astroPrev;
    const has = !!prev?.wgsl,
      copied = has && String(prev.wgsl).includes('fn as_eval(');
    const w = {
      ...(prev || {}),
      astro: true,
      astroPrev: prev || null,
      roles: prev?.roles || false,
      get wgsl() {
        const below = has ? String(prev.wgsl) : '';
        if (copied) return fresh(below);
        const mine = fresh(code(ENV));
        return has
          ? below.replace(/fn\s+sf_finish\s*\(/, 'fn as_prev(') +
              mine +
              `fn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut { ${head} return as_prev(o, i, V, x); }`
          : mine + `fn sf_finish(o: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut { ${head} return o; }`;
      },
      prepare(m, base) {
        const b = prev?.prepare ? prev.prepare(m, base) : base;
        if (copied || !m.parts?.some(ours)) return b;
        return m.parts.map((p, i) => (ours(p) ? { user: p.user, extra: p.extra, tint: [1, 1, 1], flags: 2 } : b?.[i]));
      },
    };
    ST.mine.add(w);
    return w;
  };
  const d = Object.getOwnPropertyDescriptor(globalThis, '__surfFinish');
  if (d && !d.configurable) {
    globalThis.__surfFinish = wrap(globalThis.__surfFinish);
    return;
  }
  let cur = wrap(d ? globalThis.__surfFinish : null);
  Object.defineProperty(globalThis, '__surfFinish', {
    configurable: true,
    enumerable: true,
    get: () => cur,
    set: (v) => {
      if (d?.set) {
        d.set(v);
        cur = wrap(d.get());
      } else cur = wrap(v);
    },
  });
}
