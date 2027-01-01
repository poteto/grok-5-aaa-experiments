import { layout, maps, describe, SIZE } from './fields.js';
import * as rich from './rich.js';
import * as mid from './mid.js';
export const defaults = {
  tint: 1,
  heat: 1,
  reach: 1,
  rust: 1,
  smear: 1,
  scuff: 1,
  deposit: 1,
  shade: 0.5,
  seed: 41,
  macro: 1,
  rich: 1.5,
};
let KIT = null,
  BAKED = null;
export async function setup(env) {
  try {
    KIT = env.cfg?.bake === false ? null : await env.texkit?.();
  } catch {
    KIT = null;
  }
  if (!KIT?.textures) KIT = null;
  if (KIT) {
    rich.register(KIT, env);
    mid.register(KIT, env);
  }
}
/* 
                                                                                                
                                                                                                                                 
 */
export function marks(env) {
  return describe(layout({ ...env, cfg: { ...defaults, ...(env.cfg || {}) } }));
}
const f = (v) => (+v).toFixed(4);
const v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const mixw = (w, a, b, c) => (w < 1 ? a + (b - a) * w : b + (c - b) * (w - 1));
export function wgsl(env) {
  return mid.wrap(wgsl0(env));
}
function wgsl0(env) {
  if (!BAKED) {
    const L = layout(env);
    L.rich = rich.plan(L, env);
    BAKED = { L, on: false };
    if (KIT) {
      try {
        KIT.textures('skin_weathering', maps(L));
        BAKED.on = true;
      } catch (e) {
        console.warn('weathering: no bake', e);
      }
    }
  }
  const on = BAKED.on,
    L = on ? BAKED.L : layout(env);
  const W = on ? L.wear : Math.min(2, Math.max(0, +env.wear || 0)),
    c = { ...defaults, ...env.cfg };
  const K = (a, b, d) => f(mixw(W, a, b, d));
  const flown = W > 0.001,
    pr = L.pr,
    len = pr.x1 - pr.x0;
  const s0 = L.streaks[0];
  const texel = Math.max(len / SIZE[0], (2 * L.hs) / SIZE[1]);
  const fetchers = on
    ? /* wgsl */ `
//                                                                             
fn wx_lod(fp: f32) -> f32 { return max(log2(fp / ${f(texel)}), 0.0); }
fn wx_steelF(h: vec2f, fp: f32) -> vec4f { return tx_lod(TX_skin_weathering_steel, (h - ${v2(pr.x0, -L.hs)}) * vec2f(${(1 / len).toFixed(6)}, ${(0.5 / L.hs).toFixed(6)}), wx_lod(fp)); }
fn wx_suv(h: vec2f) -> vec2f { return (h - ${v2(pr.x0, -L.hb)}) * vec2f(${(1 / len).toFixed(6)}, ${(0.5 / L.hb).toFixed(6)}); }
${flown ? `fn wx_shieldF(h: vec2f, fp: f32) -> vec4f { return tx_lod(TX_skin_weathering_shield, wx_suv(h), wx_lod(fp)); }` : 'fn wx_shieldF(h: vec2f, fp: f32) -> vec4f { return vec4f(0.0); }'}
fn wx_det(uv: vec2f, g: f32) -> vec4f { return tx_lod(TX_skin_weathering_detail, uv, max(log2(g * 512.0), 0.0)); }
`
    : /* wgsl */ `
//                                         
${L.F.wgsl}
fn wx_steelF(h: vec2f, fp: f32) -> vec4f {
  var hand = 0.0;
  if (all(h > wx_HB.xy) && all(h < wx_HB.zw)) { hand = (1.0 - mk_ss(0.05, 0.7, min(sk_open(h), sk_foot(h)))) * mk_ss(0.4, 0.65, mk_vn(h * 2.0, 81u)); }
  let fl = vec2f(-h.x, 3.14159265 * skn_R - abs(h.y) + 0.16 * h.x);
  let n = mk_vn(vec2f(fl.x * 0.12, fl.y * 0.9), 11u); let t = mk_vn(vec2f(fl.x * 0.25, fl.y * 3.0), 13u);
  let pl = mk_ss(0.55, 0.8, n);
  let sk = 1.0 - mk_ss(skn_X0 + 6.0, skn_X0 + 11.0, h.x);
  let u = saturate(1.0 - max(sk_edge(h), 0.0) / ((sk_wear(1.0, 0.5 + 0.6 * pl, 4.5) + 0.6 * sk) * (0.8 + 0.4 * t)));
  var H = max(sk_wear(0.0, 0.15 + 0.6 * pl, 0.7 + 0.5 * pl), sk * sk_wear(0.0, 1.05, 1.35)) * (0.9 + 0.2 * t) * pow(u, 1.1);
  H = max(H, mk_ss(skn_NX, skn_CAPX, h.x) * sk_wear(0.0, 0.35, 0.95) * (0.6 + 0.8 * t));
  H = max(H, sk_wear(0.0, 0.0, 0.16));
  return vec4f(saturate(H / 1.6), t, hand, 0.0);
}
fn wx_shieldF(h: vec2f, fp: f32) -> vec4f {
  var o = vec4f(0.0);
  ${
    s0
      ? `let s = vec4f(${[s0.x, s0.b, s0.k, s0.run].map(f).join(', ')});
  let t = (s.x - h.x) / s.w;
  if (t > 0.0 && t < 1.0 && h.y * s.y > 0.0) {
    let a = (abs(h.y) - abs(s.y) - s.z * (0.6 * t + 0.4 * t * t)) / (0.12 + 0.055 * t * s.w);
    o.r = saturate(exp(-a * a * 1.5) * (1.0 - t) * (0.5 + mk_vn(vec2f(t * 4.0, a * 4.0), 32u)) * ${f(s0.gain)});
  }
  o.b = saturate(1.0 - length(h - s.xy) / 0.56);`
      : ''
  }
  if (h.x > skn_NX) { let fl = wx_fl(h.x, abs(h.y)); o.g = mk_ss(sk_wear(0.9, 0.72, 0.6), 0.9, mk_vn(vec2f(fl.x * 0.25, fl.y * 4.0), 51u)) * mk_ss(skn_NX, skn_NX + 4.0, h.x) * 0.7; }
  return o;
}
fn wx_det(uv: vec2f, g: f32) -> vec4f {
  let a = mk_vn(uv * vec2f(6.0, 80.0), 2u);
  return vec4f(a, mk_vn(uv * vec2f(3.0, 16.0), 5u), mk_ss(0.75, 0.9, a), a);
}
`;
  const X = on && flown && L.rich ? rich.code(L, c) : null;
  const chips = L.chips.slice(0, 24);
  return /* wgsl */ `
const wx_HB = vec4f(${L.handBox.map(f).join(', ')});
${fetchers}
const wx_TINT = ${f(c.tint * mixw(W, 0, 0.8, 0.9))};
const wx_DEP = ${f(c.deposit)}; const wx_SHADE = ${f(c.shade)};
const wx_SCUFF = ${f(c.scuff * mixw(W, 0.3, 0.6, 1.0))};
${flown ? env.arr('wx_chips', chips) : ''}

//                                                                                                                
//                                                                                      
fn wx_ramp(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.0, 0.95, 0.80), saturate((t - 0.03) / 0.17));
  c = mix(c, vec3f(1.0, 0.86, 0.56), saturate((t - 0.20) / 0.20));
  c = mix(c, vec3f(0.94, 0.72, 0.50), saturate((t - 0.40) / 0.16));
  if (t > 0.60) {
    c = mix(c, vec3f(0.86, 0.64, 0.66), saturate((t - 0.60) / 0.08));
    c = mix(c, vec3f(0.66, 0.58, 0.92), saturate((t - 0.68) / 0.08));
    c = mix(c, vec3f(0.42, 0.64, 1.08), saturate((t - 0.76) / 0.10));
    c = mix(c, vec3f(0.62, 0.80, 1.05), saturate((t - 1.03) / 0.10));
    c = mix(c, vec3f(0.60, 0.58, 0.56), saturate((t - 1.18) / 0.16));
  }
  return c;
}
fn wx_rot(g: vec2f, d: vec2f) -> vec2f { return vec2f(dot(g, d), dot(g, vec2f(-d.y, d.x))); }

fn wx_stain(s0: SkSurf, nv: f32, H0: f32, grain: f32) -> SkSurf {
  var s = s0;
  //                                             
  let sl = 1.0 - saturate(nv);
  let H = max(H0 - 0.05 * sl * sl * saturate(H0 * 2.0), 0.0);
  let bare = saturate((s.metal - 0.5) * 2.5);
  s.albedo *= mix(vec3f(1.0), wx_ramp(H), wx_TINT * bare);
  let dull = saturate((H0 - 0.6) / 0.7);
  s.rough += (0.015 * saturate(H0) + 0.04 * dull + 0.012 * grain * saturate(H0 * 2.0)) * bare;
  s.sheen = max(s.sheen, min(0.3, s.sheen + 0.04 * dull * bare));
  return s;
}

${X ? X.head : ''}fn sk_wear_steel(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  //                                                                        
  if (c.hull || (c.kind == SK_OWN_STEEL && c.rad < skn_R + 0.15)) {
${X ? X.site : ''}    ${flown ? '' : 'if (any(c.h < wx_HB.xy) || any(c.h > wx_HB.zw)) { return s; }'}
    let F = wx_steelF(c.h, c.fp);
    ${flown ? (X ? X.early : 'if (F.r < 0.015 && F.b < 0.012 && F.a < 0.01) { return s; }') : ''}
    let hand = ${X ? '0.0' : 'F.b * wx_SCUFF'};
    let near = 1.0 - saturate((c.fp - 0.006) / 0.02);
    ${
      flown
        ? `var H = F.r * 1.6;
    if (H > 0.03) {
      var grain = F.g - 0.5;
      let body = saturate(H * 3.0);
${
  X
    ? X.heat
    : `      if (near > 0.0 && !c.far && H > 0.1) {
        // fine fibres drawn along the body
        let d = vec2f(-0.985, select(-0.17, 0.17, c.h.y < 0.0));
        let D = (wx_det(wx_rot(c.h, d) * vec2f(0.31, 0.62), c.fp * 0.62).rg - 0.5) * near;
        H += (D.x * 0.06 + D.y * 0.04) * body; grain += D.x;
      }`
}
      //                                                              
      let wd = min(abs(s.aux.x), abs(s.aux.y));
      H += (0.04 * saturate(1.0 - wd / 0.12) + (saturate(s.rnd.x) - 0.5) * 0.03) * body;
      s = wx_stain(s, c.V2.z, H, grain);
    }
    if (F.a > 0.01) {
      let d2 = wx_det(c.h * vec2f(0.4, 1.2), c.fp);
      let k = F.a * saturate(d2.b * 1.5 + (d2.r - 0.5));
      s.albedo = mix(s.albedo, s0.albedo * 1.04, k * 0.7); s.rough += 0.06 * k;
    }`
        : ''
    }
    if (hand > 0.01) {
      //                                                                                    
      var k = 0.15; var rub = 0.35;
      if (near > 0.0) {
        let a = wx_det(wx_rot(c.h, vec2f(0.94, 0.34)) * 1.2, c.fp * 1.2);
        k = mix(k, a.b * 1.2, near);
        rub = mix(rub, mk_ss(0.45, 0.75, a.a * 0.6 + a.g * 0.4), near);
      }
      let m = hand * k; let r = hand * rub;
      s.albedo = mix(s.albedo, s0.albedo, 0.6 * m) * (1.0 - 0.12 * m - 0.05 * r);
      s.rough += 0.12 * m + 0.05 * r;
      s.sheen = max(s.sheen, min(0.15, s.sheen + 0.1 * m + 0.06 * r));
    }
${X ? X.apply : ''}    return s;
  }
  ${
    !flown
      ? 'return s;'
      : `//                                                          
  if (c.kind == SK_PSTEEL && c.flapD.z < 8.5) {
    let q = wx_rot(vec2f(-c.pos.x, c.flapD.y), vec2f(0.94, 0.34)) + f32(c.tag) * 3.7;
    let A = wx_det(q * vec2f(0.07, 0.22), c.fp * 0.15);
    let B = wx_det(q * vec2f(0.25, 0.6), c.fp * 0.4);
    let pl = mk_ss(0.35, 0.7, A.g);
    let u = saturate(1.0 - max(c.flapD.x, 0.0) / (${K(1, 1.1, 2.6)} * mix(${K(0.6, 0.3, 0.7)}, 1.3, pl) * ${f(c.reach)}));
    var H = ${K(0, 0.45, 1.15)} * mix(${K(0.7, 0.45, 0.75)}, 1.15, pl) * (0.85 + 0.3 * A.a) * pow(u, 1.2) * (0.9 + 0.2 * B.g) + (B.r - 0.5) * 0.06 * u;
    H = max(H, ${K(0, 0, 0.2)} * (0.6 + 0.8 * A.g)) * ${f(c.heat)};
    return wx_stain(s, c.V2.z, H, B.r - 0.5);
  }
  //                                                                                        
  if (c.kind == SK_OWN_FEATURE_STEEL || (c.kind == SK_PSTEEL && c.extra.y <= 0.0)) { return s; }
  let F = wx_steelF(c.h, 0.2);
  return wx_stain(s, c.V2.z, max(min(F.r * 1.28, ${K(0, 0.9, 1.3)}), saturate(c.heat) * ${K(0, 0.3, 0.8)}), F.g - 0.5);`
  }
}

fn wx_lay(base: vec3f, col: vec3f, k: f32) -> vec3f { let q = col / max(1.0, max(col.r, max(col.g, col.b)) / 0.9); return mix(base, max(q, base), k); }
//                                                                                                        
fn wx_rough(r0: f32, add: f32) -> f32 { return select(r0 + add, min(r0 + add, max(r0, 0.5)), r0 < 0.55); }
fn wx_mx(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }

${
  flown
    ? `fn sk_wear_tiles(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  if (c.kind == SK_WALL || c.kind == SK_FELT || c.kind == SK_OWN_FEATURE || s.metal > 0.5) { return s; }
  let fpm = c.fp * c.scale;
  let hb = vec2f(c.h.x, sk_belly(c.h));
  var F = vec4f(0.0); var fib = 1.0;
  if (c.hull) {
    F = wx_shieldF(hb, fpm);
  } else if (c.flapD.z < ${K(1, 1.6, 2.6)} && c.pos.x > skn_NX - 4.0) {
    //                                                             
    let D = wx_det((wx_rot(vec2f(-c.pos.x, c.flapD.y), vec2f(0.94, 0.34)) + f32(c.tag) * 1.9) * vec2f(0.12, 0.4), fpm * 0.3);
    F.g = mk_ss(${K(0.9, 0.68, 0.55)}, 0.85, D.g) * (1.0 - mk_ss(0.2, ${K(1, 1.6, 2.6)}, c.flapD.z)) * 0.7;
    fib = 0.5 + D.r;
  }
${X ? '  ' + X.smear + '\n' : ''}  let heat = saturate(c.heat);
  let base = s.albedo;
  //                                                                                            
  let lift = clamp(skn_lift, 1.0, 5.0);
  ${
    W > 1
      ? ''
      : `//                                                 
  if (F.r + F.g + F.b + F.a < 0.004 && hb.x > skn_X0 + 1.4) {
    let a0 = ${K(0, 0.25, 1.2)} * (0.45 + 0.75 * heat);
    s.albedo = base * (1.0 + 0.39 * a0) + 0.003 * lift * a0; s.rough = wx_rough(s.rough, 0.05 * a0);
    return s;
  }`
  }

  let lattice = c.kind == SK_SHELL || c.kind == SK_SOLID || c.kind == SK_EDGE || c.kind == SK_PTILES || (c.kind == SK_OWN_TILES && ((c.x.user.x >> 22u) & 1u) != 0u);
  //                                                             
  let told = s.aux.x >= 0.0 && s.aux.x < 0.5 && s.aux.w >= 0.0 && s.aux.w <= 1.0 && any(s.aux != vec4f(0.1, 0.0, 0.0, 1.0));
  //                                                                             
  let wall = c.hull && (dot(c.ng, c.hn) < 0.7 || (s.rough > 0.8 && wx_mx(base) > 0.04));
  var kv = select(0.0, 1.0 - mk_ss(0.05, 0.15, fpm), (lattice || c.kind == SK_OWN_TILES) && !wall);
  if (told) { kv = min(kv, s.aux.w); }
  let gap = select(select(0.0, saturate(s.aux.y), told), 1.0, wall);
  let face = 1.0 - 0.6 * gap;
  var R = vec4f(0.5); var o = vec2f(0.0); var ed = 0.1; var en = vec2f(0.0);
  if (kv > 0.0) {
    if (lattice) {
      let Hx = skn_hex(c.q);
      R = skn_r4(skn_h(skn_wrap(Hx.c, c.wrapN), c.seed + 977u));
      o = vec2f(Hx.o.x, -Hx.o.y) * c.scale;
      ${W > 1 ? 'let E = skn_edge(Hx.o); ed = select(E.x, s.aux.x, told); en = E.zw;' : ''}
    } else if (told && any(s.id != vec2i(0))) {
      //                                                                 
      R = skn_r4(skn_h(s.id, 977u)); ed = s.aux.x;
    } else {
      //                           
      let cell = floor(hb / skn_P);
      R = skn_r4(skn_h(vec2i(cell), 977u)); o = hb - (cell + 0.5) * skn_P;
    }
  }
  let per = mix(1.0, 0.9 + 0.2 * R.x, kv);
  var fresh = 0.0;
  if (c.hull) {
    if (F.b > 0.0 && kv > 0.0) { fresh = step(0.5, wx_shieldF(hb - o, 0.0).b + (R.y - 0.5) * 0.3) * kv; }
    let near = 1.0 - saturate((fpm - 0.01) / 0.03);
${
  X
    ? X.tile
    : `    if (near > 0.0 && F.r + F.g > 0.01) {
      //                                                                            
      let d = select(vec2f(-0.93, 0.37), vec2f(-0.999, 0.05), F.r > F.g);
      let fd = wx_det(wx_rot(vec2f(hb.x, abs(hb.y)), d) * vec2f(0.42, 0.83), fpm * 0.8);
      fib = 1.0 + ((fd.r - 0.5) * 0.9 + (fd.g - 0.5) * 0.6) * near;
    }`
}
  }

  //                                                                         
  let age = ${K(0, 0.25, 1.2)} * (0.45 + 0.75 * heat) * mix(1.0, 0.6 + 0.8 * R.z, kv) * (1.0 - fresh);
  s.albedo = (base * (1.0 + vec3f(0.4, 0.39, 0.37) * age * face) + vec3f(0.003 * lift) * age * face) * (1.0 - 0.08 * fresh * face);
  s.rough = wx_rough(s.rough, 0.05 * age);
  s.keep *= 1.0 - 0.1 * age;
  ${
    W > 1
      ? `//                                                                   
  if (gap > 0.0) { s.albedo *= 1.0 - gap * mk_ss(0.45, 0.8, heat) * mk_ss(0.3, 0.7, R.w) * ${K(0, 0, 0.6)} * (1.0 - fresh) + gap * 0.5 * fresh; }`
      : ''
  }

  //            
  let keepD = (1.0 - fresh) * face;
  let rust = saturate(F.r * per * fib) * keepD;
  let sm = saturate(F.g * per * fib) * keepD;
  var dep = max(rust, sm);
  //                                                          
  let away = (1.0 - mk_ss(0.0, 0.3, dot(c.hn, c.L))) * mix(0.4, 1.0, mk_ss(0.003, 0.009, fpm));
  let dk = lift * wx_DEP * (1.0 + wx_SHADE * away);
  let ds = dk;
  if (dep > 0.003) {
    s.albedo = wx_lay(s.albedo, mix(vec3f(0.14, 0.075, 0.043), vec3f(0.21, 0.105, 0.052), saturate(F.r * 1.3)) * dk, rust * 0.85);
    s.albedo = wx_lay(s.albedo, vec3f(0.14, 0.137, 0.131) * ds, sm * ${K(0, 0.8, 0.72)});
    s.rough = wx_rough(s.rough, 0.14 * dep); s.f0 = mix(s.f0, max(0.035, s.f0 * 0.7), dep); s.keep *= 1.0 - 0.55 * dep;
  }

  //                                                                           
  if (F.a > 0.01) {
    let d2 = wx_det(c.h * vec2f(0.35, 1.4), fpm);
    let k = saturate(F.a * (d2.b * 1.6 + (d2.r - 0.35) * 1.2 + 0.15)) * mix(1.0, 0.5 + R.w, kv) * keepD;
    s.albedo = wx_lay(mix(s.albedo, base, k * 0.5), vec3f(0.12, 0.116, 0.112) * dk, k * 0.7);
    s.rough = wx_rough(s.rough, 0.12 * k); s.keep *= 1.0 - 0.5 * k; dep = max(dep, k);
  }

  //                                                                             
  ${
    W > 1
      ? `if (kv > 0.0 && fresh < 0.5 && fract(R.x * 7.31 + R.w * 3.17) < ${K(0, 0.004, 0.05)} * mk_ss(0.5, 0.9, heat)) {
    let up = select(0.6, saturate(-dot(en, c.flowq) * 1.5), lattice);
    let k = up * (1.0 - mk_ss(0.0, 0.03 + 0.03 * R.y, ed)) * kv;
    s.albedo = wx_lay(s.albedo, vec3f(0.09, 0.065, 0.05) * dk, k * 0.7); s.rough = wx_rough(s.rough, 0.15 * k);
  }`
      : ''
  }
  if (c.hull && hb.x < skn_X0 + 1.4 && fpm < 0.08) {
    for (var i = 0; i < wx_chips_N; i++) {
      let v = wx_chips[i]; let d = hb - v.xy;
      if (max(abs(d.x), abs(d.y)) > 0.07) { continue; }
      let an = atan2(d.y, d.x) + f32(i);
      let r = v.z * (0.8 + 0.2 * sin(an * 3.0) + 0.1 * sin(an * 7.0));
      let k = mk_step(r - length(d * vec2f(1.0, 1.25)), max(fpm, 0.003)) * v.w * (1.0 - mk_ss(0.03, 0.08, fpm));
      s.albedo = wx_lay(s.albedo, vec3f(0.25, 0.24, 0.23) * min(dk, 3.0), k); s.rough = mix(s.rough, 0.9, k); dep = max(dep, k);
    }
  }
  if (dep > 0.003) {
    // a tile module that holds back the sun through selfShadow: let matte deposits take their share
    if (s0.keep >= 1.0) { s.selfShadow *= 1.0 - 0.7 * saturate(dep * 1.5); }
  }
  return s;
}`
    : ''
}
`;
}
