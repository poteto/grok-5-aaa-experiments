import './hard-names.js';
import { LIVE as L2LIVE } from './l2-hard.js';
import { HARD_CACHE as CACHE1 } from './hard-bake.js';
import { MATS } from './mats.js';

export const HARD_CACHE = L2LIVE ? null : CACHE1;

const TRIM = {
  steel: [0.999, -0.024],
  paint: [0.943, 0],
  rail: [0.925, 0.004],
  mach: [0.99, 0],
  deck: [0.928, 0.048],
  hull: [1.072, 0.001],
};

const SHOT = [1.025, 0.965];
const v4 = (a) => `vec4f(${a.map((v) => v.toFixed(3)).join(', ')})`;
const consts = Object.entries(TRIM)
  .map(([k, [a, r]]) => `const hd_k_${k} = vec2f(${a.toFixed(4)}, ${r.toFixed(4)});`)
  .join('\n');
const pm = MATS.get('panelM');
const SIG =
  'fn hardDetail(s0: S, kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S';
const BODY = /* wgsl */ `
${consts}
const hd_BARE = vec3f(0.55, 0.56, 0.57);
fn hd_sw(v: vec2f, b: bool) -> vec2f { return select(v, v.yx, b); }
fn hd_S(l: i32, p: vec2f, tile: vec2f, sw: bool) -> vec4f { return hardCacheG(l, p / tile, hd_sw(gdx, sw) / tile, hd_sw(gdy, sw) / tile); }
fn hd_over(s0: S, c: f32, col: vec3f, metal: f32, r: f32) -> S {
  var s = s0; let k = saturate(c); s.alb = mix(s.alb, col, k); s.metal = mix(s.metal, metal, k); s.rough = mix(s.rough, r, k); return s;
}
fn hd_fill(b: vec2f, L: vec2f) -> f32 { let v = -dot(b, L); return 1.0 + 0.5 * v / sqrt(0.25 + v * v); }
fn hd_band(d: f32, w: f32) -> f32 { let ww = max(w, fp * 0.7); return (1.0 - smoothstep(ww * 0.4, ww * 1.2, abs(d))) * sqrt(w / ww); }

${SIG} {
  let mk = fract(ex); let pad = kind == 4u && mk > 0.2;
  if ((((1u << kind) & 0x009223u) == 0u && !pad) || fp > 0.012) { return s0; }
  var s = s0;
  let q = uv + vec2f(sd * 7.31, fract(sd * 13.7) * 5.17);
  let V = normalize(u.toL[3].xyz - P);
  //                                                               
  let R = mat3x3f(u.toL[0].xyz, u.toL[1].xyz, u.toL[2].xyz);
  let Lf = normalize(normalize(R * OF.sun.xyz) * 0.5 + vec3f(0.0, 0.6, 0.3) + V * 0.3);
  let L = vec2f(dot(Lf, hdT), dot(Lf, hdB));
  let gain = select(${SHOT[0].toFixed(3)}, ${SHOT[1].toFixed(3)}, u.toL[3].z > 2.0);

  if (kind == 9u) { //             
    if (ex < 0.5) { return s; }
    let T5 = 1.0 / vec2f(0.2, 0.17320508);
    let t = hardCacheG(5, uv * T5, gdx * T5, gdy * T5);
    //                                                          
    let bs = (fract(vec3f(uv.x, uv.x * 0.5 + uv.y * 0.866, uv.x * 0.5 - uv.y * 0.866) / 0.9 + 0.5) - 0.5) * 0.9; let ba = abs(bs);
    let bd = min(ba.x, min(ba.y, ba.z));
    let flange = saturate((0.075 - bd) / fp + 0.5);
    let bar = max(t.w, flange);
    let nrm = select(select(vec2f(1.0, 0.0) * sign(bs.x), vec2f(0.5, -0.866) * sign(bs.z), ba.z <= bd), vec2f(0.5, 0.866) * sign(bs.y), ba.y <= bd);
    let b = (t.xy - 0.5) * 3.0 * (1.0 - flange) - nrm * hd_band(bd - 0.07, 0.006);
    //                                                
    let vt = vec2f(dot(V, hdT), dot(V, hdB)) / max(abs(dot(V, cross(hdT, hdB))), 0.3);
    let t2 = hardCacheG(5, (uv - vt * 0.035) * T5, gdx * T5, gdy * T5);
    let wb = (t2.xy - 0.5) * 2.5;
    let tr = smoothstep(0.45, 0.65, textureSampleLevel(tx, sm, q * 0.45, 0, 3.0).y) - 0.35;
    let top = 1.12 * (1.0 + tr * 0.12) * hd_fill(b, L * 1.4) * (1.0 - hd_band(bd - 0.052, 0.004) * 0.5);
    s.alb = c0 * mix(mix(0.18, 0.7 * hd_fill(wb, L * 2.0), t2.w), top, bar) * hd_k_deck.x * gain;
    s.rough = mix(0.8, r0 - tr * 0.12 - min(length(b), 1.0) * 0.08, bar) + hd_k_deck.y;
    s.metal = m0 * (1.0 + tr * 0.4) * bar;
    s.ao = mix(mix(0.4, 0.8, t2.w), 1.0, bar);
    s.bump = mix(wb * 1.5, b, bar);
    return s;
  }
  if (kind == 15u) { //             
    let k = 1.0 - smoothstep(0.0009, 0.0022, fp);
    if (k <= 0.0) { return s; }
    let p = uv / 0.003; let i = floor(p); let f = fract(p);
    let m = (i.x + i.y) - 4.0 * floor((i.x + i.y) / 4.0); let tw = m > 1.5;
    let a = select((m + f.x) * 0.5, (m - 2.0 + f.y) * 0.5, tw) * 3.14159;
    s.alb = mix(s0.alb, c0 * select(0.7, 1.3, tw) * (0.75 + 0.4 * sin(a)), k);
    s.bump = hd_sw(vec2f(-cos(a) * 0.25, (0.5 - hd_sw(f, tw).y) * 0.5), tw) * k;
    return s;
  }

  let rail = kind == 1u && ex > 2.5; let paint = kind == 1u && !rail; let mach = kind == 5u; let steel = kind == 0u; let hull = kind == 12u;
  if (rail && max(ext.x, ext.y) < 0.15) { return s; }
  if (aux > 0.99 && !rail) { s.alb *= select(1.15, 1.18, paint); s.rough -= 0.06; return s; }
  let wk = saturate(u.k2.y);
  let hasE = ext.x > 0.0 && ext.y > 0.0;
  let named = mk > 0.2; let toe = mach && mk > 0.1 && !named; let foot = mach && named && ex > 1.0;
  let ed = select(vec2f(9.0), max(min(uv, ext - uv), vec2f(0.0)), hasE);
  let e = min(ed.x, ed.y);
  let mn = select(1.0, min(ext.x, ext.y), hasE);
  let lum = dot(c0, vec3f(0.3, 0.6, 0.1));
  let site = max(max(1.0 - smoothstep(0.8, 2.6, distance(P, vec3f(3.4, 5.0, 0.4))), 1.0 - smoothstep(1.2, 3.2, distance(P, vec3f(-0.6, 1.4, 2.2)))),
    (1.0 - smoothstep(2.2, 3.4, abs(P.x))) * smoothstep(2.8, 3.8, P.z) * (1.0 - smoothstep(5.4, 6.4, P.y)));

  //                                                                    
  var sw = hasE && ext.y > ext.x;
  if (rail) { sw = ext.y > ext.x * 1.5; } else if (paint && named) { sw = abs(hdB.z) > abs(hdT.z); } else if (mach || steel) { sw = (sw && hdCurv > 2.0) || foot; } else if (hull) { sw = false; }
  let p = hd_sw(uv, sw); let E = hd_sw(ext, sw);
  var w = p + vec2f(sd * 5.0, sd * 3.0);

  //                                                                                              
  let back = paint && ${pm ? `all(abs(vec4f(c0, r0) - ${v4([...pm[1], pm[2]])}) < vec4f(0.002))` : 'false'} && mn > 0.42;
  let panel = hasE && ((paint && ex > 0.5 && ex < 1.5 && mn > 0.18 && aux < 0.5) || (steel && mn > 0.3 && hdCurv < 2.0));
  var fc = vec2f(0.0); var fg = vec2f(1.0); var fk = 0.0; var fmean = 0.945; var bolt = vec3f(0.6, 0.61, 0.63);
  var ft = vec2f(0.8, 0.3);
  var br = 0.5;
  if (hull) {
    let cs = vec2f(u.hull.z / 15.0, u.hull.x * 0.5);
    fc = vec2f(uv.x / cs.x - 0.5, (uv.y - u.hull.y) / cs.y); fg = 1.0 / cs; fk = 1.0; fmean = 0.991; bolt = vec3f(0.72, 0.72, 0.74);
    br = h2(floor(fc)); w = uv + br * 11.0; ft = vec2f(1.6, 0.5);
  } else if (panel) {
    let cs0 = ext / max(round(ext / select(0.5, 0.32, back)), vec2f(1.0));
    let sc = clamp(min(cs0.x, cs0.y) / 0.4, 0.6, 1.0);
    let cs = cs0 / sc; let c = fract(uv / cs0) * cs;
    let C = 0.075; let span = cs - 2.0 * C;
    let per = span / max(round(span / 0.1), vec2f(1.0));
    var t = 0.125 + clamp((fract((c - C) / per) - 0.5) * per, vec2f(-0.05), vec2f(0.05));
    t = select(select(t, c, c < vec2f(C)), 0.45 - (cs - c), c > cs - C);
    fc = t / 0.45; fg = vec2f(1.0 / (0.45 * sc)); fk = select(select(0.8, 1.0, mn > 0.3), 0.9, steel);
    if (steel) { bolt = vec3f(0.8); }
  }
  if (rail) { w = p + vec2f(sd * 3.0, select(0.0, floor(dot(N, vec3f(3.1, 5.3, 7.7)) * 6.0) * 0.0371, E.y < 0.025) + sd * 1.7); ft = vec2f(0.4, 0.12); }
  if (mach) { ft = select(vec2f(0.5, 0.2), vec2f(0.3), named); }
  if (steel) { ft = vec2f(0.8, 0.4); }
  if (pad) { ft = vec2f(0.2); }
  let fin = (hd_S(1, select(w, uv + vec2f(sd * 5.0, sd * 3.0), foot), ft, sw && !foot) - vec4f(0.507, 0.534, 0.506, 0.517)) * 2.0;
  var rel = vec4f(0.0);
  if (rail || pad || (paint && fp < 0.003)) { rel = (hd_S(2, q, vec2f(0.11), false) - 0.5) * 2.0; }

  //                                                     
  var zone = 0.0; var tile = vec2f(0.4); var haze = 0.0; var hr = 0.1;
  var fine = vec4f(0.0); var deep = vec4f(hd_BARE, 1.0); var dm = 1.0; var dr = 0.34;
  var amt = 0.0; var chip = vec4f(hd_BARE, 1.0); var primer = 0.0;
  var K = hd_k_paint;

  if (hull) {
    s.alb = c0 * (0.95 + 0.05 * br) * (1.0 + fin.x * 0.08 + fin.y * 0.12);
    s.rough = r0 + fin.x * 0.05 + fin.y * 0.08;
    s.bump = vec2f(0.0, fin.x * 0.02) + (fract(fc) - 0.5) * (br - 0.5) * 0.05;
    K = hd_k_hull;
  } else if (rail) {
    let base = c0 * (0.96 + 0.07 * sd);
    //                                                      
    let n = max(round(E.x / 0.5), 1.0); let span = E.x / n;
    let j = clamp(floor(p.x / span), 0.0, n - 1.0);
    let h = h2(vec2f(j, floor(sd * 997.0)));
    let gc = select((j + 0.5 + (h - 0.5) * 0.25) * span, 0.3, named);
    let gl = select(min(0.12 + 0.08 * fract(h * 37.7), span * 0.36), 0.2, named);
    let t = (p.x - gc) / gl;
    //                                                          
    let tp = distance(P, vec3f(3.20, 5.48, -0.80)) / 0.18;
    let hot = saturate(1.3 - tp * tp);
    let grip = max(saturate(1.3 - t * t) * select(1.0, 0.0, n > 2.0 && fract(h * 91.3) < 0.12 && !named), hot) * wk;
    let pitch = E.y / max(round(E.y / 0.012), 1.0); let f = fract(p.y / pitch) - 0.5;
    let rub = saturate(grip * (0.75 + fin.w * 0.8));
    s.alb = base * 0.97 * (1.0 + fin.x * 0.04 + fin.y * 0.03 - (hd_band((0.5 - abs(f)) * pitch, pitch * 0.07) - 0.14) * 0.14) * mix(vec3f(1.0), vec3f(0.62, 0.58, 0.54), rub * 0.8);
    s.metal = 0.0; s.rough = r0 + 0.03 + (fin.x + fin.y) * 0.03 - rub * 0.08;
    s.bump += hd_sw(vec2f(0.0, -f * 0.12 * (1.0 - smoothstep(pitch * 0.22, pitch * 0.55, fp))), sw) + rel.xy * 0.025 * (1.0 - grip * 0.6);
    zone = grip; tile = vec2f(0.24, 0.17); haze = -0.12; hr = 0.0;
    fine = vec4f(mix(base, vec3f(0.75, 0.72, 0.65), 0.4), 0.7); deep.w = 1.5;
    amt = saturate(grip * 1.4 - 0.1) * (1.05 - 0.4 * abs(f)) + hot * 0.3; primer = 0.6;
    K = hd_k_rail;
  } else if (paint) {
    let hw = saturate(max(step(1.5, ex), site * 0.7)) * wk;
    let zn = T(0, q + 0.61, 1.6);
    if (panel) {
      s.alb = mix(s0.alb, c0 * (0.90 + 0.07 * sd), 0.75) * (1.0 + fin.y * 0.08 + fin.x * 0.05);
      s.rough = mix(s0.rough, r0 + 0.03, 0.7) + fin.y * 0.06; s.metal = 0.0; s.ao = 1.0;
      s.bump = rel.xy * 0.05;
    } else {
      let a = select(0.0, hd_band(e - 0.004, 0.004), mn > 0.03 && hdCurv < 2.0);
      s.alb *= 1.0 + a * 0.25; s.rough += (zn.z - 0.5) * 0.08 - a * 0.08;
      s.bump += rel.xy * 0.07;
    }
    let near = (1.0 - smoothstep(0.0, min(0.004 + 0.008 * wear + 0.006 * hw, mn * 0.25), e)) * step(0.015, mn);
    let touch = saturate(smoothstep(0.48, 0.66, zn.y) * (0.35 + 0.65 * hw) * saturate(wear * 1.4) + select(0.0, 0.35 * wk, named)) * step(0.012, mn);
    zone = touch * (1.0 - s.metal) * select(1.0, 0.6, panel);
    haze = mix(-0.14, 0.35, 1.0 - smoothstep(0.12, 0.3, lum));
    fine = vec4f(mix(s.alb, vec3f(0.6), 0.4), 0.7); deep = vec4f(mix(c0, hd_BARE, 0.75), 1.0); dm = 0.7; dr = 0.38;
    amt = max(near * saturate(0.3 + wear * 0.6 + hw * 0.4) * wk, select(smoothstep(0.58, 0.72, zn.w) * hw * 0.6, 0.0, panel || touch <= 0.01)); primer = 0.6;
  } else if (mach) {
    let dark = 1.0 - smoothstep(0.2, 0.4, lum);
    let g = select((fin.x + fin.y) * 0.09, fin.z * 0.28 + fin.w * 0.1, named) * select(1.0, 0.5, r0 < 0.2);
    s.alb *= 1.0 + g; s.rough += g * select(0.8, 0.5, named);
    let st = max(site, saturate(ex));
    var rubA = 0.0;
    if (foot) { //                                          
      let bz = 1.0 - smoothstep(0.08, 0.26, abs(abs(uv.x / max(ext.x, 0.01) - 0.5) - 0.23));
      zone = (0.35 + 0.65 * bz) * wk * 1.1; tile = vec2f(0.3); rubA = 0.1 + 0.35 * bz;
    } else if (toe) { zone = wk * 1.1; tile = vec2f(0.2); rubA = 0.75; }
    else if (st > 0.05) { zone = smoothstep(0.5, 0.68, T(0, q + 0.13, 1.8).y) * (0.35 + 0.65 * st) * wk * 0.7; }
    haze = mix(-0.12, 0.3, dark); hr = 0.06;
    let sc = select(min(c0 * 1.15 + 0.05, vec3f(0.95)), vec3f(0.6), dark > 0.5 || foot || toe);
    fine = vec4f(select(sc, c0 * 0.55, foot), 0.6);
    deep = vec4f(select(sc, mix(c0, vec3f(0.82), 0.7), foot || toe), select(0.9, 0.7, foot)); dr = 0.3;
    amt = max(rubA, (1.0 - smoothstep(0.0, 0.006, e)) * dark * step(0.015, mn) * step(0.05, st) * 0.8) * wk;
    chip = vec4f(0.75, 0.76, 0.78, select(0.85, 0.6, foot));
    K = hd_k_mach;
  } else if (steel) {
    s.alb = mix(s0.alb, c0 * (0.93 + 0.08 * sd), 0.65) * (1.0 + fin.x * 0.10 + fin.y * 0.12);
    s.rough = mix(s0.rough, r0 + 0.03, 0.6) + fin.x * 0.05 + fin.y * 0.07;
    s.bump = hd_sw(vec2f(0.0, fin.x * 0.03), sw);
    if (!panel && mn > 0.04) { //             
      let b = -select(vec2f(0.0, sign(uv.y - ext.y * 0.5)), vec2f(sign(uv.x - ext.x * 0.5), 0.0), ed.x < ed.y) * hd_band(e - 0.004, 0.005) * 0.8;
      s.alb *= (1.0 + hd_band(e - 0.003, 0.004) * 0.2) * hd_fill(b, L * 1.2); s.bump += b;
    }
    zone = smoothstep(0.55, 0.7, T(0, q + 0.4, 1.5).y) * (0.3 + 0.7 * site) * wk * saturate(wear * 1.5);
    tile = vec2f(0.45); haze = -0.05; hr = 0.04; fine = vec4f(s.alb * 1.1, 1.0); deep = vec4f(s.alb * 1.2, 1.0); dm = s.metal; dr = s.rough;
    K = hd_k_steel;
  } else { //                           
    s.alb = vec3f(0.085, 0.082, 0.078) * (1.0 + (rel.z + rel.w) * 0.25 + fin.w * 0.3);
    s.rough = 0.85; s.metal = 0.0; s.bump = rel.zw * 0.35;
    w = p + 0.3; zone = 1.0; tile = vec2f(0.3); haze = 0.8; hr = -0.2;
    fine = vec4f(0.17, 0.16, 0.145, 0.5); deep = vec4f(0.24, 0.23, 0.21, 0.7); dm = 0.0; dr = 0.75;
    K = vec2f(1.0, 0.0);
  }

  if (fk > 0.0) {
    let t = hardCacheG(select(4, 3, hull), fc, gdx * fg, gdy * fg);
    let b = (t.xy - 0.5) * 2.5 * fk;
    let tone = mix(1.0, t.z * 1.25 / fmean, fk);
    let lnd = saturate(t.w * 2.0);
    s = hd_over(s, select(0.0, lnd * 0.85, back), vec3f(0.46, 0.47, 0.49), 0.5, 0.36);
    s = hd_over(s, t.w * 2.0 - 1.0, bolt, 1.0, 0.32);
    s.alb *= tone * hd_fill(b, L * 1.6);
    s.rough += (0.4 - lnd) * 0.1 * fk;
    s.ao *= mix(1.0, saturate(tone + 0.1), 0.8);
    s.bump += b;
  }
  if (zone > 0.02 || amt > 0.02) {
    let wr = hd_S(0, w, tile, sw);
    s.alb *= 1.0 + wr.z * zone * haze; s.rough += wr.z * zone * hr;
    s = hd_over(s, wr.y * zone * fine.w, fine.rgb, select(s.metal, dm, mach), select(0.58, 0.4, mach || steel));
    s = hd_over(s, wr.x * zone * deep.w, deep.rgb, dm, dr);
    if (amt > 0.02) {
      let th = 0.80 - amt * 0.25; let cw = clamp(fp / tile.y * 6.0, 0.012, 0.3); let on = smoothstep(0.0, 0.15, amt);
      s = hd_over(s, smoothstep(th - 0.025 - cw, th - 0.025 + cw, wr.w) * primer, mix(s.alb, vec3f(0.32, 0.30, 0.19), 0.6), 0.0, 0.6);
      s = hd_over(s, smoothstep(th - cw, th + cw, wr.w) * on * chip.w, chip.rgb, 1.0, 0.35);
    }
  }
  s.alb *= K.x * gain; s.rough += K.y;
  return s;
}
`;

export const HARD_WGSL = `${SIG} { return s0; }`;
export { trim } from './l2-hard.js';

export function hardWgsl({ frame, cache, stream } = {}) {
  return (
    `fn hd_skip(kind: u32, ex: f32, aux: f32, ext: vec2f) -> bool { return ${L2LIVE && frame && stream ? 'lh_own(kind, ex, aux, ext)' : 'false'}; }\n` +
    (frame && cache ? BODY : HARD_WGSL)
  );
}
