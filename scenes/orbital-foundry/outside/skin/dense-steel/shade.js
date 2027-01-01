//
//
//
import { KINDS, LIP, CROWN } from './weld.js';
import { SECTIONS, around, cycles, thickOf, SPREAD } from './edge.js';
import { TILT } from './features.js';

export const TAG = 0xd500; //
export const T_WELD = TAG + 1,
  T_EDGE = TAG + 2;

const f = (v) => (+v).toFixed(5);
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const table = (name, l) =>
  `const ${name} = array<vec4f, ${Math.max(1, l.length)}>(${l.length ? l.map(v4).join(',\n') : 'vec4f(0.0)'});`;

export function code(o = {}) {
  const K = Object.values(KINDS).sort((a, b) => a.code - b.code),
    st = o.strength ?? 1;
  const ka = K.map((k) => [k.w / 2, (o.crown ?? CROWN) * k.h * st, k.pitch, k.rip]);
  const kb = K.map((k) => [(k.bend * k.w) / 2 / k.pitch, k.toe, k.draw * st, k.reach]);
  const fade = o.fade || [0.004, 0.006],
    efade = o.edgeFade || [0.0056, 0.0078];
  const clean = o.clean || [0.62, 0.62, 0.63],
    cleanR = o.cleanR ?? 0.16;
  //
  const SS = Object.values(SECTIONS).sort((a, b) => a.code - b.code);
  const sa = SS.map((S) => [S.face, S.width, S.chamfer, S.top]);
  const sb = SS.map((S) => [S.bulge * st, S.pitch, S.dab * st, S.wander]);
  const sc = SS.map((S) => [S.reach, S.painted, 0, 0]);
  //
  const FT = [],
    MO = [];
  let W2 = { width: 0.0135, wander: 0.001, drift: 0.16, run: 0.36, ripple: 0.0036, vary: 0.3 };
  for (const q of o.feats || []) {
    const sp = q.spec,
      S = SECTIONS[sp.section],
      P = around(sp.hl, sp.hw, sp.r),
      C = cycles(S, P.L),
      F = sp.F;
    const m0 = MO.length / 2;
    if (sp.W) W2 = sp.W;
    for (const m of q.mouths || []) MO.push([m.u, m.v, m.r, m.k], [m.du, m.dv, m.lip, Math.tan(m.tilt)]);
    FT.push(
      [F.x, F.h[1], F.ku || 1, F.r / (o.R || 4.5)],
      [sp.hl, sp.hw, P.r, q.tone ?? 0.95],
      sp.W ? [sp.a0, 0, 0, 0] : [C.w1, C.w2, C.w3, C.d],
      [P.L, thickOf(S, st), ((sp.seed || 0) % 628) / 100, S.code],
      [m0, (q.mouths || []).length, 0, 0],
      sp.skirt ? [...sp.skirt, 1] : [0, 0, 0, 0],
    );
  }
  //
  const sat = Math.max(0, Math.min(2, +o.satin || 0)),
    zs = Math.min(1, sat * 2);
  const NF = FT.length / 6;
  const kn = (k, d) => f(o[k] ?? d);
  return /* wgsl */ `
${table('ds_ka', ka)}
${table('ds_kb', kb)}
${table('ds_sa', sa)}
${table('ds_sb', sb)}
${table('ds_sc', sc)}
${table('ds_ft', FT)}
${table('ds_mo', MO)}
const ds_NF = ${NF};
const ds_FADE = vec2f(${f(fade[0])}, ${f(fade[1])});
const ds_EFADE = vec2f(${f(efade[0])}, ${f(efade[1])});
const ds_GAIN = ${kn('gain', 1)};
const ds_GREY = ${kn('grey', o.finished ? 0 : 0.8)};
const ds_FIN = ${o.finished ? '1.0' : '0.0'};
const ds_ZS = ${f(zs)};
const ds_W2 = ${v4([W2.width / 2, W2.wander, W2.drift, W2.run])}; const ds_W2B = vec2f(${f(W2.ripple)}, ${f(W2.vary)});
const ds_KINK = ${f((o.kink ?? (o.finished ? 0 : 0.015)) * st)};
const ds_CLEAN = ${v3(clean)}; const ds_CLEANR = ${f(cleanR)};
const ds_PAINTED = ${o.painted ? '1.0' : '0.0'};
const ds_SOFT = ${o.soft ? '0.8' : '0.0'};
const ds_DEBUG = ${o.debug ? 'true' : 'false'};
//                                                                                 
const ds_BEAD = ${kn('bead', 0.72)};        //     
const ds_BEADR = ${kn('beadRough', 0.22)}; //                
const ds_BEADM = ${kn('beadMetal', 0.8 + 0.15 * zs)};  //                       
const ds_CHAM = ${kn('chamfer', 1.3)};
const ds_CHAMR = ${kn('chamferRough', 0.1)};
const ds_FORM = ${f((o.form ?? 1) * Math.min(1.6, 0.4 + 0.6 * st))};
const ds_TILTK = ${kn('tilt', 1 - 0.75 * zs)};   //                                           
const ds_CONTACT = ${kn('contact', 1)};
const ds_TILT = vec2f(${f(Math.sin(TILT))}, ${f(Math.cos(TILT))});
const ds_E2 = ${f((o.edge ?? 1) * Math.min(1.5, Math.max(0.3, 0.4 + 0.6 * st)))};
const ds_DARK = ${kn('dark', 0.7)};      //                                              
const ds_LIFT = ${kn('lift', 0.3)};      //                                    
const ds_LEAN = ${kn('lean', 0.12 * zs + 0.5 * (1 - zs))};
const ds_GLINT = ${kn('glint', 0.32)};   //                                           
const ds_SCORCH = ${f(o.scorch ?? 0.8)};

fn ds_mine(c: SkCtx) -> bool { return c.kind == SK_STEEL && (c.tag & 0xff00u) == ${TAG}u; }
fn ds_ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn ds_lag(e: f32) -> f32 { let q = min(abs(e), 1.0); return (1.0 - sqrt(1.0 - q * q * 0.96)) / 0.8; }
fn ds_rip(ph: f32) -> f32 {
  let k = floor(ph); let t = ph - k; let lip = ${f(LIP)};
  let u = (t - lip) / (1.0 - lip);
  let g = select(1.0 - u * (0.6 + 0.4 * u), ds_ss(0.0, lip, t), t < lip);
  return (g - 0.45) * (0.85 + 0.15 * sin(k * 2.399) + 0.1 * sin(k * 0.731 + 1.3));
}
fn ds_crown(e: f32) -> f32 { return max(1.0 - e * e, 0.0); }
fn ds_temper(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.0, 0.95, 0.86), smoothstep(0.02, 0.3, t));
  c = mix(c, vec3f(0.92, 0.83, 0.74), smoothstep(0.3, 0.6, t));
  c = mix(c, vec3f(0.86, 0.78, 0.76), smoothstep(0.65, 0.85, t));
  return mix(c, vec3f(0.80, 0.80, 0.86), smoothstep(0.85, 1.0, t));
}
//                                                              
struct DsF { t: vec3f, b: vec3f };
fn ds_frame(c: SkCtx, n: vec3f) -> DsF {
  let du = c.i.duvx; let dv = c.i.duvy;
  let r1 = cross(c.dpy, n); let r2 = cross(n, c.dpx);
  var t = r1 * du.x + r2 * dv.x; var b = r1 * du.y + r2 * dv.y;
  let sg = select(1.0, -1.0, dot(cross(c.dpx, c.dpy), n) < 0.0);
  var o: DsF; o.t = normalize(t * sg + c.T * 1e-12); o.b = normalize(b * sg + c.B * 1e-12); return o;
}
//                                                                                       
fn ds_px(c: SkCtx) -> f32 { return max(min(length(c.dpx), length(c.dpy)), 1e-4); }
fn ds_flat(d: vec3f, n: vec3f) -> vec3f { return d - n * dot(d, n); }

//                                                                                                       
//                                                        
fn ds_form(c: SkCtx, n: vec3f) -> f32 {
  let nl0 = dot(c.L, c.hn);
  //                                                                                               
  let lt = ds_flat(c.L, c.hn);
  let key = normalize(lt / max(length(lt), 1e-3) + c.hn * 0.55);
  let d = dot(n, key) - dot(c.hn, key);
  let on = mix(0.55, 1.0, smoothstep(-0.05, 0.15, nl0));
  return clamp(d * 1.8 * ds_FORM * on, -0.65, 0.7);
}

//                                                                                      
fn ds_weld(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  //                                                         
  let fade = select(1.0 - smoothstep(ds_FADE.x, ds_FADE.y, ds_px(c)), 1.0 - smoothstep(0.1, 0.92, c.blend), c.level >= 0.0);
  let hn = c.hn;
  var dev = ds_flat(s.n - c.ng, c.ng);
  if (fade <= 0.0) { s.n = normalize(hn + dev); return s; }
  let cd = floor(c.vedge / 64.0); let e = c.vedge - cd * 64.0 - 32.0;
  let kind = min(u32(max(cd, 0.0)), ${K.length - 1}u);
  let A = ds_ka[kind]; let Bk = ds_kb[kind];
  let m = c.uv.x; let d = c.uv.y;
  let ae = abs(e);
  let hw = select(A.x, clamp(abs(d) / max(ae, 0.05), A.x * 0.6, A.x * 1.8), ae > 0.3);
  let fd = max(abs(c.i.duvx.y) + abs(c.i.duvy.y), 2e-4);
  let hold = clamp(fd * 0.6 / hw, 1.0, 2.5);
  let cov = mk_line(e * hw, hw * hold, fd) * (0.6 + 0.4 / hold);
  let F = ds_frame(c, hn);

  let n1 = mk_vn(vec2f(m * 2.3, f32(kind) * 7.0 + 0.5), 31u); let n2 = mk_vn(vec2f(m * 11.0, 3.5 + f32(kind)), 32u);
  let n3 = mk_vn(vec2f(m * 45.0, e * 0.8), 33u);
  //                                                                                 
  let brk = smoothstep(0.4, 0.6, n1 * 0.5 + n2 * 0.5 + (n3 - 0.5) * 0.15);

  //                                          
  let cw = max(hw, fd);
  var rel = -F.b * (-2.0 * clamp(e * hw / cw, -1.0, 1.0) * A.y / cw * (hw / cw)) * step(ae * hw, cw);
  let fa = (abs(c.i.duvx.x) + abs(c.i.duvy.x)) / A.z;
  let rv = (1.0 - smoothstep(0.3, 0.75, fa)) * (0.35 + 1.1 * smoothstep(0.3, 0.7, mk_vn(vec2f(m * 23.0, 9.5), 34u)));
  var rp = 0.0;
  if (cov > 0.0 && rv > 0.0) {
    let ph = m / A.z - Bk.x * ds_lag(e) + (n3 - 0.5) * 0.15 + (n2 - 0.5) * 0.6;
    rp = ds_rip(ph) * rv;
    let e2 = min(e * e, 1.0); let w = (1.0 - e2 * e2) * A.w * A.y * rv;
    let g = (ds_rip(ph + 0.08) - ds_rip(ph - 0.08)) / 0.16 * w / A.z;
    let ge = -g * A.z * Bk.x * (ds_lag(e + 0.05) - ds_lag(e - 0.05)) / 0.1 / hw;
    rel -= (F.t * g + F.b * ge) * 0.8;
  }
  let t = saturate((abs(d) - A.x) / (Bk.w - A.x));
  let fall = (1.0 - t) * (1.0 - t * 0.6) * (1.0 - smoothstep(0.7, 1.0, t)) * smoothstep(0.0, A.x, abs(d));
  rel -= F.b * (sign(d) * Bk.z * 0.4 * (1.0 - ds_FIN) * fall * (0.6 + 0.8 * n1));
  //                                                 
  let kn = mk_vn(vec2f(m * 0.9, 5.5 + f32(kind)), 35u) - 0.5;
  let sg = select(-1.0, 1.0, kn > 0.0) * (0.6 + 1.6 * abs(kn));
  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y));
  rel += tg * (sign(e) * fall * sg * ds_KINK * select(0.4, 1.0, kind < 2u));
  //                                                           
  let keep = 1.0 - 0.85 * (1.0 - smoothstep(1.0, 1.8, ae)) * fade * (1.0 - 0.7 * ds_FIN);
  let ease = mix(1.0, mix(0.65, 1.15, brk), cov);
  s.n = normalize(hn + rel * fade * ds_GAIN * ease * mix(1.0, 0.35, ds_ZS) * (1.0 - 0.4 * ds_FIN) + dev * keep);

  //                                                     
  let had = saturate(s.aux.z);
  let band = max(cov, 1.0 - smoothstep(1.5, 4.0, ae)) * fade * ds_GREY;
  let lum = dot(s.albedo, vec3f(0.3, 0.59, 0.11));
  let lc = dot(ds_CLEAN, vec3f(0.3, 0.59, 0.11));
  let cl = min(lum / mix(1.0, 0.55, saturate(had * 0.9)), max(lum, lc));
  let tone = mix(0.85, 0.36, brk) * (0.88 + 0.24 * n3);
  let g = vec3f(cl * mix(1.0, tone, cov)) * vec3f(1.0, 0.995, 0.99);
  s.albedo = mix(s.albedo, g, band);
  s.rough = mix(s.rough, ds_CLEANR + mix(0.08, 0.28, brk) + 0.05 * (n3 - 0.5), cov * band);
  s.aniso = max(s.aniso * (1.0 - cov * band * brk), 0.02);
  //                                                       
  let own = select(0.0, 1.0, c.pos.x > skn_NX + 0.06) * ds_SOFT * fade;
  if (own > 0.0) {
    let heat = pow(saturate(1.0 - (ae - 0.8 + (n2 - 0.5) * 0.8) / 2.4), 1.3) * (0.75 + 0.3 * n1);
    let ht = heat * own * 0.5 * (1.0 - 0.6 * saturate(s.aux.w));
    s.albedo *= ds_temper(ht); s.rough += 0.06 * ht;
    s.albedo = mix(s.albedo, s.albedo * vec3f(0.56, 0.53, 0.51), saturate(cov - had) * own * 0.9);
    s.rough = mix(s.rough, max(s.rough, ds_CLEANR + 0.16), cov * own);
    s.aniso = max(s.aniso * (1.0 - cov * own), 0.02);
    s.aux.z = max(s.aux.z, cov * own); s.aux.w = max(s.aux.w, max(ht, cov * own));
  }
  //                                                                
  let own2 = 1.0 - 0.6 * ds_FIN;
  s.albedo *= 1.0 + (0.15 * rp + 0.4 * ds_form(c, normalize(hn + rel))) * cov * fade * own2;
  s.sheen = max(s.sheen, 0.12 * cov * fade * (1.0 - ds_FIN));
  s.rough += smoothstep(0.3, 0.75, fa) * fade * cov * 0.03;

  //                                               
  let nl = dot(c.L, hn);
  if (nl > 0.0 && ae < 6.0) {
    let lb = dot(c.L, F.b); let run = abs(lb);
    if (run > 0.05) {
      let rise = nl / run; let x = e * hw; let sd = sign(lb); let h0 = ds_crown(e) * A.y;
      var occ = 0.0;
      for (var i = 1; i <= 4; i++) {
        let dd = f32(i) * hw * 0.55;
        occ = max(occ, saturate((ds_crown((x + sd * dd) / hw) * A.y - h0 - rise * dd) / max(A.y * 0.35, 1e-5)));
      }
      s.selfShadow = max(s.selfShadow, occ * mix(0.7, 0.3, ds_ZS) * fade);
      s.albedo *= 1.0 - 0.2 * occ * fade * (1.0 - ds_ZS);
    }
  }
  let tw = 0.0006 + A.x * 0.14;
  let tq = (ae - 1.0) * hw / max(tw * 1.8, fd * 0.6); let toe = exp(-tq * tq) * min(1.0, tw * 3.0 / fd);
  let cav = (0.2 * smoothstep(0.6, 1.0, ae) + 0.18 * saturate(-rp * 2.4)) * step(ae, 1.0) + 0.3 * toe;
  s.cavity *= 1.0 - cav * fade;
  s.albedo *= 1.0 - 0.35 * toe * fade * own2;
  if (ds_DEBUG) { s.albedo = vec3f(0.9, 0.8, 0.1); s.metal = 0.0; }
  return s;
}

//                                                                               
//                              
fn ds_swell(a: f32, C: vec4f, sd: f32) -> f32 { return 0.55 * sin(a * C.x + sd) + 0.3 * sin(a * C.y + sd * 2.3 + 1.1 * sin(a * C.x + sd + 2.0)) + 0.15 * sin(a * C.z + sd * 0.7); }
fn ds_phase(a: f32, C: vec4f, sd: f32) -> f32 { return a / 6.2831853 * C.w + 2.5 * sin(a * C.x + sd + 4.0) + 0.9 * sin(a * C.y + sd + 1.0); }
fn ds_dab(ph: f32) -> f32 { let t = fract(ph); let u = (t - 0.3) / 0.7; return select(1.0 - u * (0.7 + 0.3 * u), ds_ss(0.0, 0.3, t), t < 0.3); }
fn ds_fillet(t: f32, top: f32, b: f32) -> f32 { return top * (1.0 - t) * (1.0 - t * 0.35) + b * sin(3.14159265 * min(t, 1.0)) * (1.0 - 0.3 * t); }
fn ds_dlag(t: f32) -> f32 { let e = t * 2.0 - 1.0; return 0.9 * (1.0 - sqrt(max(0.0, 1.0 - e * e * 0.95))); }
fn ds_rr(p: vec2f, hs: vec2f, r: f32) -> vec3f {
  let q = abs(p) - max(hs - r, vec2f(0.0));
  let o = max(q, vec2f(0.0)); let lo = length(o);
  var n = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), q.x > q.y);
  if (q.x > 0.0 && q.y > 0.0) { n = o / max(lo, 1e-6); }
  return vec3f(lo + min(max(q.x, q.y), 0.0) - r, n * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)));
}
fn ds_fh(i: i32) -> f32 {
  var h = bitcast<u32>(i) * 0x9e3779b1u;
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; h = h ^ (h >> 15u);
  return f32(h >> 8u) / 16777216.0;
}
fn ds_fn(x: f32) -> f32 { let i = floor(x); let w = x - i; let k = i32(i); return mix(ds_fh(k), ds_fh(k + 1), w * w * (3.0 - 2.0 * w)); }
//                                                      
fn ds_bead2(a: f32) -> vec4f {
  let v = ds_fn(a * 2.1); let vl = ds_fn(a * 0.9 + 3100.0); let v2 = ds_fn(a * 13.0 + 400.0); let v3 = ds_fn(a * 41.0 + 900.0);
  let str = 0.25 + 0.75 * saturate((v * 0.7 + vl * 0.3 - 0.3) / 0.4);
  let shift = ((v2 - 0.5) * 1.6 + (v3 - 0.5) * 0.4) * ds_W2.y;
  let ri = floor(a / ds_W2.w); let sq = (a - (ri + 0.2 + 0.6 * ds_fh(i32(ri) + 7777)) * ds_W2.w) / (ds_W2.x * 2.2);
  let sw = exp(-sq * sq);
  let hw = ds_W2.x * (1.0 + ((v2 - 0.5) * 1.2 + (ds_fn(a * 7.3 + 1300.0) - 0.5) * 0.8) * ds_W2.z) * (1.0 + 0.18 * sw);
  return vec4f(shift - hw, shift + hw + ${f(SPREAD)}, str + 0.5 * sw, a / ds_W2B.x + (ds_fn(a * 23.0 + 2100.0) - 0.5) * ds_W2B.y * 6.0);
}

//                                                             
var<private> ds_pre: SkSurf;

fn ds_mix(a: SkSurf, b: SkSurf, k: f32) -> SkSurf {
  var s = b;
  s.albedo = mix(a.albedo, b.albedo, k); s.rough = mix(a.rough, b.rough, k); s.n = normalize(mix(a.n, b.n, k));
  s.metal = mix(a.metal, b.metal, k); s.aniso = mix(a.aniso, b.aniso, k); s.cavity = mix(a.cavity, b.cavity, k);
  s.occl = mix(a.occl, b.occl, k); s.selfShadow = mix(a.selfShadow, b.selfShadow, k); s.sheen = mix(a.sheen, b.sheen, k);
  return s;
}
fn ds_fade(c: SkCtx, lvl: i32) -> f32 {
  return select(1.0 - smoothstep(ds_EFADE.x, ds_EFADE.y, ds_px(c)), select(1.0, 1.0 - smoothstep(0.15, 0.92, c.blend), lvl == 2), c.level >= 0.0);
}
//                                                                                       
fn ds_ell(q: vec2f, hs: vec2f) -> vec3f {
  let k0 = length(q / hs); let g = q / (hs * hs); let k1 = max(length(g), 1e-5);
  return vec3f(select(k0 * (k0 - 1.0) / k1, -min(hs.x, hs.y), k0 < 0.5), g / k1);
}

//                                                                                                             
fn ds_platefin(c: SkCtx, s0: SkSurf, p: vec2f, R: vec4f, sd: f32, fp: f32) -> SkSurf {
  var s = s0;
  var k = 0.0; var occ = 0.0;
  for (var i = i32(R.x); i < i32(R.x + R.y); i++) {
    let M = ds_mo[i * 2]; let D = ds_mo[i * 2 + 1];
    let o = p - M.xy; let q = vec2f(dot(o, D.xy), dot(o, vec2f(-D.y, D.x)));
    let hs = vec2f(M.z * M.w, M.z);
    let dd = ds_ell(q, hs).x - D.z;
    let ahead = saturate(q.x / hs.x);
    let wob = 0.75 + 0.5 * mk_vn(p * 28.0 + sd, 51u);
    k = max(k, saturate(1.0 - max(dd, 0.0) / ((0.04 + 0.07 * ahead) * wob)));
    occ = max(occ, exp(-max(dd, 0.0) / max(0.004, fp)));
  }
  let mot = mk_vn(p * 14.0 + sd * 3.0, 52u) * 0.6 + mk_vn(p * vec2f(9.0, 60.0) + sd, 53u) * 0.4;
  s.albedo = s.albedo * (0.8 + 0.12 * (mot - 0.5));
  s.rough = max(s.rough, ds_CLEANR + 0.14) + 0.05 * (mot - 0.5);
  s.aniso = 0.15;
  let kk = saturate(k * ds_SCORCH * 1.1);
  s.albedo *= mix(vec3f(1.0), mix(vec3f(1.0, 0.9, 0.78), vec3f(0.74, 0.66, 0.62), smoothstep(0.3, 0.9, kk)), saturate(kk * 1.6)) * (1.0 - 0.3 * kk * kk);
  s.rough += 0.12 * kk;
  s.albedo *= 1.0 - 0.4 * occ * ds_CONTACT; s.occl *= 1.0 - 0.4 * occ;
  s.aux = vec4f(9.0, 9.0, 0.0, kk);
  return s;
}

//                                             
fn ds_hold(d: f32, w: f32, fp: f32, hold: f32) -> f32 { let ww = max(w, min(fp * 0.6, w * hold)); return mk_line(d, ww, fp) * (0.55 + 0.45 * sqrt(w / ww)); }
//                                                                                                            
fn ds_side(c: SkCtx, B: vec3f) -> f32 {
  let k = dot(c.L, B) + 0.3 * dot(c.V, B);
  return clamp(k * 2.0, -1.0, 1.0);
}

//                                                                                            
fn ds_edge2(c: SkCtx, s0: SkSurf, id: i32, lvl: i32) -> SkSurf {
  let b = id * 6;
  let A = ds_ft[b]; let O = ds_ft[b + 1]; let C = ds_ft[b + 2]; let G = ds_ft[b + 3]; let K = ds_ft[b + 5];
  let si = i32(G.w + 0.5); let S = ds_sa[si]; let S2 = ds_sb[si]; let S3 = ds_sc[si];
  let fade = ds_fade(c, lvl);
  let hn = c.hn;
  let pre = ds_flat(ds_pre.n - c.ng, c.ng);
  let post = ds_flat(s0.n - c.ng, c.ng);
  var base = s0; base.n = normalize(hn + post);
  if (fade <= 0.0) { return base; }
  let m = c.uv.x; let x = c.uv.y;
  let circ = 6.2831853 * skn_R;
  var dh = c.h - A.xy; dh.y -= circ * round(dh.y / circ);
  let p = dh * A.zw;
  let th = G.y; let sd = G.z;
  var s = base;
  //                                                     
  if (K.w > 0.5) {
    let kd = ds_rr(p, K.xy, K.z).x + 0.012 + th * 2.4;
    let cs = saturate(0.45 * exp(-max(kd, 0.0) / 0.01) * ds_CONTACT);
    s.albedo *= 1.0 - cs; s.occl *= 1.0 - 0.5 * cs;
  }
  if (x < -0.07) { return ds_mix(base, s, fade); }

  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y)); let ax = cross(hn, tg);
  let Q = ds_rr(p, O.xy, O.z);
  let B = normalize(ax * Q.y + tg * Q.z); let T = cross(hn, B);
  let fd = max(length(vec2f(dot(c.dpx, B), dot(c.dpy, B))), 2e-4);
  let fs = max(length(vec2f(dot(c.dpx, T), dot(c.dpy, T))), 2e-4);
  let E = ds_bead2(m + C.x);
  let face = E.x; let toe = E.y; let w = toe - face; let top = th * S.w;
  let str = saturate(E.z);
  let pitch = ds_W2B.x;
  let t = saturate((x - face) / w);
  let end = 1.0 - smoothstep(S3.x * 0.55, S3.x * 0.97, x);
  let side = ds_side(c, B);
  let gain = ds_E2;

  //                                                
  let had = saturate(s0.aux.z) * (1.0 - smoothstep(0.012, 0.02, abs(x)));
  let r0 = max(ds_pre.rough, ds_CLEANR);
  s.albedo = min(s.albedo / (1.0 - 0.32 * had), max(s.albedo, ds_CLEAN * 1.05));
  s.sheen *= 1.0 - 0.8 * had;
  s.selfShadow *= 1.0 - (1.0 - smoothstep(0.02, 0.03, abs(x))) * 0.8;
  let onPlate = mk_step(face - x, fd);
  //                                               
  let zone = 1.0 - smoothstep(w * 0.6, w * 1.3, abs(x));
  var dev = mix(post, pre * mix(1.0, 0.25, onPlate), zone);

  //                                                                                                
  let vb = dot(c.V, B); let vn = max(dot(c.V, hn), 0.05);
  let hid = smoothstep(0.3, 1.8, -vb / vn);
  let far_ = smoothstep(0.001, 0.004, fd);

  //                                                        
  let cw = max(S.z * 0.4, min(fd * 0.6, 0.008));
  let cham = mk_line(x - (face - cw - 0.0005), cw, fd) * (0.6 + 0.4 * S.z * 0.4 / cw);
  let bw = max(w * 0.5, min(fd * 0.9, w * 1.3));
  let mid = face + w * 0.5 + (bw - w * 0.5) * (0.6 - 1.2 * hid);
  let bead = mk_line(x - mid, bw, fd) * (0.75 + 0.25 * w * 0.5 / bw);
  let u = clamp((x - mid) / bw, -1.0, 1.0);       //                              

  //                                                                      
  let dv = 1.0 - smoothstep(0.12, 0.32, fs / pitch);
  var rp = 0.0; var gs = 0.0;
  if (dv > 0.0 && bead > 0.0) {
    let show = dv * (0.35 + 0.65 * smoothstep(0.3, 0.8, mk_vn(vec2f(m * 14.0, sd + 7.0), 67u))) * (0.3 + 1.0 * mk_h2(vec2i(i32(floor(E.w)), id), 61u));
    let bow = 0.32 * w * (1.0 - sqrt(max(0.05, 1.0 - u * u))) / pitch;
    let ph = E.w - bow + 0.25 * (mk_vn(vec2f(m * 120.0, u * 1.5), 68u) - 0.5);
    let env = (1.0 - u * u * u * u) * (0.5 + 0.5 * mk_vn(vec2f(m * 60.0, u * 2.0), 69u));
    rp = sin(ph * 6.2831853) * 0.5 * show * env;
    gs = cos(ph * 6.2831853) * 3.14 * S2.z * show * env / pitch;
  }
  let grain = mk_vn(vec2f(m * 35.0, sd + 1.0), 70u) - 0.5;

  //                                                             
  let chL = 1.0 + ds_LIFT * gain * (0.8 + 0.35 * side) * (0.7 + 0.5 * str) + 0.15 * grain;
  let chK = cham * (1.0 - 0.85 * hid);
  s.albedo = mix(s.albedo, min(s.albedo * chL, vec3f(0.95)), chK);
  s.rough = mix(s.rough, max(r0 + 0.12, s.rough), chK);
  s.sheen = mix(s.sheen, max(s.sheen, ds_GLINT * 0.7 * gain * (0.8 + 0.4 * side)), chK);
  s.aniso = mix(s.aniso, 0.1, chK);

  // ---- bead: rough grey weld metal, lighter on the crown and darker down its outer flank
  let cu = u + 0.3 - 0.3 * side;
  let crown = exp(-cu * cu * 4.0);
  let flank = smoothstep(-0.2, 0.9, u);
  let vary = 0.8 + 0.3 * str + 0.3 * grain;
  let near_ = (0.74 + 0.24 * crown * (0.8 + 0.4 * side) - 0.32 * flank * (1.0 - 0.35 * side)) * (1.0 + 0.3 * rp);
  let bt = mix(near_, 0.52, max(far_, hid * 0.8));
  let btone = max(1.0 - (1.0 - bt) * gain * vary, 0.15);
  s.albedo = mix(s.albedo, s.albedo * btone * vec3f(0.99, 1.0, 1.015), bead);
  s.rough = mix(s.rough, max(s.rough, r0 + ds_BEADR), bead);
  s.aniso = mix(s.aniso, 0.05, bead);
  s.sheen = mix(s.sheen, (0.06 + ds_GLINT * 0.6 * crown * (1.0 + 0.6 * rp) * (1.0 - 0.6 * hid)) * min(gain, 1.3), bead);
  s.aux.z = max(s.aux.z, bead);

  //                                                                                 
  let lean = (u * 0.9 + 0.2) * bead + 0.6 * chK;
  let pull = exp(-max(x - toe, 0.0) / 0.02) * step(toe, x) * end * 0.012 * (0.5 + str);
  s.n = normalize(hn + dev - B * (lean * ds_LEAN * min(gain, 1.4) + pull) - T * gs * ds_LEAN);

  //                                                                              
  let crease = ds_hold(x - face - 0.0008, 0.001, fd, 2.5);
  let toeL = ds_hold(x - (mid + bw), 0.0018, fd, 4.0);
  let xo = max(x - (mid + bw), 0.0);
  let sw = max(0.012, min(fd * 1.5, 0.025));
  let soft = exp(-xo / sw) * smoothstep(-fd, 0.0, x - (mid + bw * 0.8)) * end;
  //                                                          
  let rimw = max(0.0035, min(fd * 1.1, 0.016));
  let rimL = mk_line(x - (face - rimw * 0.5), rimw, fd) * hid;
  //                                                                 
  let away = 0.8 - 0.3 * side;
  let cs = saturate((0.45 * crease + 0.9 * toeL * (0.8 + 0.2 * str) + 0.55 * soft * away + 0.9 * rimL * (0.85 + 0.3 * grain)) * ds_DARK * ds_CONTACT * gain);
  s.albedo *= 1.0 - cs * 0.8;
  s.occl *= 1.0 - cs * 0.7;
  s.sheen *= 1.0 - cs;
  //                                                                                         
  let lipw = max(0.0022, min(fd * 0.8, 0.011));
  let lipx = mix(face - lipw, face - rimw * 1.5 - lipw * 1.1, hid);
  let lipK = max(hid, far_ * 0.8) * (0.7 + 0.5 * str + 0.5 * grain) * (0.85 + 0.25 * side);
  let lipL = saturate(mk_line(x - lipx, lipw, fd) * lipK * gain);
  s.albedo = mix(s.albedo, min(max(s.albedo, ds_CLEAN * 0.95) * (1.0 + ds_LIFT * 1.3), vec3f(0.95)), lipL);
  s.occl = mix(s.occl, base.occl, lipL);
  s.rough = mix(s.rough, max(s.rough, r0 + 0.2), lipL);
  s.sheen = max(s.sheen, ds_GLINT * lipL);
  s.n = normalize(s.n - B * lipL * ds_LEAN * 0.8);

  //                                                                       
  let nl0 = dot(c.L, hn); let lb0 = -dot(c.L, B);
  if (nl0 > 0.0 && lb0 > 0.03 && x > face) {
    let run = min(th * lb0 / max(nl0, 0.12), S3.x * 0.7);
    let len = max(run - (w + S.z) * 0.6, 0.002);
    let sh = mk_line(x - (toe + len * 0.5 - 0.002), len * 0.5 + 0.002, max(fd, 0.002 + 0.1 * len)) * end * smoothstep(0.0, 0.08, nl0) * smoothstep(0.0, 0.004, run - w * 0.5);
    s.selfShadow = max(s.selfShadow, sh * mix(0.9, 0.6, ds_ZS) * min(gain, 1.2));
    s.albedo *= 1.0 - 0.4 * sh * (1.0 - ds_ZS);
  }
  if (ds_DEBUG) { s.albedo = select(select(vec3f(0.9, 0.8, 0.1), vec3f(0.9, 0.4, 0.05), lvl == 1), vec3f(0.9, 0.05, 0.05), lvl == 0); s.metal = 0.0; }
  return ds_mix(base, s, fade);
}

fn ds_edge(c: SkCtx, s0: SkSurf) -> SkSurf {
  let cd = i32(floor(c.vedge + 0.5));
  let id = cd / 16; let lvl = cd % 4;
  if (id >= ds_NF) { return s0; }
  if (ds_ft[id * 6 + 3].w > 1.5) { return ds_edge2(c, s0, id, lvl); }
  let b = id * 6;
  let A = ds_ft[b]; let O = ds_ft[b + 1]; let C = ds_ft[b + 2]; let G = ds_ft[b + 3]; let R = ds_ft[b + 4];
  let si = i32(G.w + 0.5); let S = ds_sa[si]; let S2 = ds_sb[si]; let S3 = ds_sc[si];
  let fit = si == 1;      //                       
  let v2 = si >= 2;       //                              
  var fade = 1.0;
  if (!fit) { fade = ds_fade(c, lvl); }
  let hn = c.hn;
  let pre = ds_flat(ds_pre.n - c.ng, c.ng);
  let post = ds_flat(s0.n - c.ng, c.ng);
  var base = s0; base.n = normalize(hn + post);
  if (fade <= 0.0) { return base; }
  let m = c.uv.x; let x = c.uv.y;
  let K = ds_ft[b + 5];
  let circ = 6.2831853 * skn_R;
  var dh = c.h - A.xy; dh.y -= circ * round(dh.y / circ);
  let p = dh * A.zw;

  //                                                     
  let th = G.y; let sd = G.z;
  var foot = 0.0;
  if (K.w > 0.5) { let kd = ds_rr(p, K.xy, K.z).x + 0.012 + th * 2.4; foot = exp(-max(kd, 0.0) / 0.008); }
  if (x < -0.04 && !fit) {
    var s = base; let cs = saturate(0.4 * foot * ds_CONTACT) * fade;
    s.albedo *= 1.0 - cs; s.occl *= 1.0 - 0.6 * cs;
    return s;
  }

  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y)); let ax = cross(hn, tg);
  let Q = ds_rr(p, O.xy, O.z);
  let B = normalize(ax * Q.y + tg * Q.z); let T = cross(hn, B);
  let fd = max(abs(c.i.duvx.y) + abs(c.i.duvy.y), 2e-4);
  let fs = max(abs(c.i.duvx.x) + abs(c.i.duvy.x), 2e-4);
  let top = th * S.w;
  var E: vec4f; var pitch = S2.y;
  if (v2) { E = ds_bead2(m + C.x); pitch = ds_W2B.x; }
  else {
    let a = m / G.x * 6.2831853; let sw = ds_swell(a, C, sd);
    E = vec4f(S.x, S.x + S.y + S2.w * sw + (mk_vn(vec2f(m * 70.0, sd), 66u) - 0.5) * 0.0016, 0.8 + 0.5 * sw, ds_phase(a, C, sd));
  }
  let face = E.x; let toe = E.y; let ch0 = face - S.z; let ph0 = E.w;
  //                                        
  let dv = 1.0 - smoothstep(0.15, 0.4, fs / pitch);
  let dg = 0.3 + 1.1 * mk_h2(vec2i(i32(floor(ph0)), id), 61u);
  let w = toe - face;
  let t = saturate((x - face) / w);
  let bulge = S2.x * (0.6 + 0.5 * E.z);

  //                                                                        
  let cw = max(S.z * 0.5, min(fd * 0.5, S.z));
  let cham = mk_line(x - (ch0 + face) * 0.5, cw, fd) * (0.5 + 0.5 * S.z * 0.5 / cw);
  let bead = mk_line(x - (face + toe) * 0.5, w * 0.5, fd);
  let onPlate = mk_step(face - x, fd);

  var s = base;
  let lc = dot(ds_CLEAN, vec3f(0.3, 0.59, 0.11));
  var zone = 0.0;
  if (!v2) {
    //                           
    zone = (1.0 - smoothstep(S3.y + 0.002, S3.y + 0.007, abs(x))) * ds_PAINTED;
    let pc = saturate(s0.aux.z) * zone;
    s.albedo = min(s.albedo / mix(vec3f(1.0), vec3f(0.56, 0.5, 0.46), pc), max(s.albedo, ds_CLEAN * 1.05));
    s.rough = mix(s.rough, ds_pre.rough + 0.05, pc);
    s.cavity = mix(s.cavity, ds_pre.cavity, zone);
  }
  //                                                 
  let worn = clamp(s.albedo / max(lc, 1e-3), vec3f(0.55), vec3f(1.1));
  let steel = ds_CLEAN * mix(vec3f(1.0), worn, 0.6);
  let r0 = max(ds_pre.rough, ds_CLEANR);
  var dev = post;
  if (!v2) { dev = mix(post, pre, max(zone, (1.0 - smoothstep(0.02, 0.05, abs(x))) * 0.7)) * mix(1.0, 0.4, onPlate); }
  if (fit) {
    var pl = s; pl.albedo = max(ds_pre.albedo, ds_CLEAN * 0.95) * mix(vec3f(1.0), worn, 0.3); pl.rough = ds_CLEANR;
    pl = ds_platefin(c, pl, p, R, sd, fd);
    s = ds_mix(s, pl, onPlate); s.aux = mix(s.aux, pl.aux, onPlate);
  }

  let n1 = mk_vn(vec2f(m * 3.1, sd), 62u); let n2 = mk_vn(vec2f(m * 17.0, sd + 3.0), 63u);
  let n3 = mk_vn(vec2f(m * 90.0, x * 160.0), 64u);
  let brk = smoothstep(0.3, 0.7, n1 * 0.55 + n2 * 0.45);

  //                        
  var gx = 0.0; var gs = 0.0; var rp = 0.0;
  let inB = step(face, x) * step(x, toe);
  if (bead > 0.0) {
    let dt = max(0.06, fd / w * 0.5);
    let t0 = max(t - dt, 0.0); let t1 = min(t + dt, 1.0);
    gx = (ds_fillet(t1, top, bulge) - ds_fillet(t0, top, bulge)) / ((t1 - t0) * w) * inB;
    if (dv > 0.0) {
      //                                                  
      let show = dg * dv * smoothstep(0.3, 0.75, mk_vn(vec2f(m * 9.0, sd + 7.0), 67u));
      let amp = S2.z * show;
      let env = sin(3.14159265 * t);
      let ph = ph0 - ds_dlag(t) * 1.4;
      rp = (ds_dab(ph) - 0.5) * show * env;
      let g = (ds_dab(ph + 0.07) - ds_dab(ph - 0.07)) / 0.14 * amp * env / pitch;
      gs = g;
      gx += -g * pitch * 1.4 * (ds_dlag(t + 0.04) - ds_dlag(t - 0.04)) / (0.08 * w) * inB;
    }
  }
  let gch = (top - th) / S.z;
  let nb = normalize(hn - B * gx - T * gs);
  let nc = normalize(hn - B * gch * 0.6);
  let xo = max(x - toe, 0.0);
  let end = 1.0 - smoothstep(S3.x * 0.6, S3.x * 0.97, x);
  let pull = exp(-xo / 0.015) * step(toe, x) * end * select(0.02, 0.0, v2);
  var n = normalize(hn + dev * (1.0 - max(bead, cham)) - (B * (gx + pull) + T * gs) * ds_TILTK);
  n = normalize(mix(n, normalize(hn - B * gch * 0.6 * ds_TILTK), cham));
  s.n = n;

  if (ds_PAINTED < 0.5) {
    let ht = saturate(1.0 - max(abs(x - 0.002) - 0.008, 0.0) / 0.03) * (0.6 + 0.4 * n1);
    s.albedo *= ds_temper(ht * 0.8); s.rough += 0.05 * ht;
  }

  //                                                                                         
  let grind = mk_vn(vec2f(m * 400.0, x * 60.0), 65u) - 0.5;
  let chA = select(steel, s.albedo, v2) * ds_CHAM * (0.94 + 0.12 * n2 + 0.12 * grind * dv) * (1.0 + ds_form(c, nc));
  s.albedo = mix(s.albedo, chA, cham);
  s.rough = mix(s.rough, max(s.rough, r0 + ds_CHAMR), cham);
  s.metal = mix(s.metal, mix(0.85, 0.97, ds_ZS), cham);
  s.aniso = mix(s.aniso, 0.1, cham);

  //                                                         
  let fb = (1.0 + 0.3 * rp) * (1.0 + ds_form(c, nb));
  if (v2) {
    //                                                   
    let had = saturate(s0.aux.z);
    let fill = saturate(0.75 - had) * bead;
    s.albedo *= mix(1.0, 0.7, fill);
    s.albedo *= mix(1.0, fb, bead);
    s.rough = mix(s.rough, max(s.rough, r0 + ds_BEADR), bead);
    s.aniso = mix(s.aniso, 0.05, bead);
    s.sheen = max(s.sheen, 0.14 * max(bead, cham));
  } else {
    let bA = steel * vec3f(1.0, 0.97, 0.94) * ds_BEAD * mix(1.12, 0.82, brk) * (0.93 + 0.14 * n3) * fb;
    s.albedo = mix(s.albedo, bA, bead);
    s.rough = mix(s.rough, r0 + ds_BEADR + 0.08 * (brk - 0.5) + 0.06 * (1.0 - dv), bead);
    s.metal = mix(s.metal, ds_BEADM, bead);
    s.aniso = mix(s.aniso, 0.05, bead);
    s.sheen = mix(s.sheen, max(s.sheen, 0.15), max(bead, cham));
    s.aux.z = max(s.aux.z * (1.0 - zone), bead); s.aux.w = max(s.aux.w, bead);
  }

  //                                                             
  let lw = max(0.0013, fd * 0.6); let lk = min(1.0, 0.0022 / lw);
  let tq = (x - toe) / lw; let cq = (x - face - 0.0006) / lw;
  let toeL = exp(-tq * tq) * lk;
  let crL = exp(-cq * cq) * lk;
  let soft = exp(-xo / 0.01) * smoothstep(-0.002, 0.001, x - toe) * end;
  let crease = (1.0 - smoothstep(0.0, 0.4, t)) * inB;
  let cs = saturate((0.55 * toeL + 0.6 * crL + 0.3 * soft + 0.25 * crease + 0.4 * foot) * ds_CONTACT);
  s.albedo *= 1.0 - cs * mix(1.0, 0.7, ds_ZS);
  s.occl *= 1.0 - 0.6 * cs;
  s.cavity *= 1.0 - 0.5 * cs;

  //                                                                  
  let nl0 = dot(c.L, hn); let lb0 = -dot(c.L, B);
  if (nl0 > 0.0 && lb0 > 0.03 && x > ch0) {
    let here = select(ds_fillet(t, top, bulge) * inB, mix(th, top, saturate((x - ch0) / S.z)), x < face);
    let ray = th - (x - ch0) * nl0 / lb0;
    let pen = max(0.0012 + 0.04 * (x - ch0), fd * 0.7);
    let sh = saturate((ray - here) / pen + 0.3) * end * smoothstep(0.0, 0.08, nl0) * smoothstep(ch0, face, x);
    s.selfShadow = max(s.selfShadow, sh * mix(0.9, 0.7, ds_ZS));
    s.albedo *= 1.0 - 0.5 * sh * ds_CONTACT * (1.0 - ds_ZS);
  }
  if (ds_DEBUG) { s.albedo = select(select(vec3f(0.9, 0.8, 0.1), vec3f(0.9, 0.4, 0.05), lvl == 1), vec3f(0.9, 0.05, 0.05), lvl == 0); s.metal = 0.0; }
  return ds_mix(base, s, fade);
}

//                                                                                                  
fn ds_port(c: SkCtx, s0: SkSurf) -> SkSurf {
  let cd = i32(floor(c.vedge + 0.5));
  let id = cd / 16; let kind = (cd / 4) % 4; let lvl = cd % 4;
  if (id >= ds_NF) { return s0; }
  let G = ds_ft[id * 6 + 3]; let R = ds_ft[id * 6 + 4];
  let v2 = G.w > 1.5;
  let hn = c.hn; let p = c.uv; let fp = max(c.fp, 3e-4);
  let tg = normalize(vec3f(0.0, -c.pos.z, c.pos.y)); let ax = cross(hn, tg);
  var base = s0; base.n = normalize(hn + ds_flat(s0.n - c.ng, c.ng));
  let fade = select(1.0, ds_fade(c, lvl), v2);
  if (fade <= 0.0) { return base; }
  let lc = dot(ds_CLEAN, vec3f(0.3, 0.59, 0.11));
  let worn = clamp(s0.albedo / max(lc, 1e-3), vec3f(0.55), vec3f(1.1));
  var s = base;
  let steel = max(ds_pre.albedo, ds_CLEAN * 0.95) * mix(vec3f(1.0), worn, 0.3);

  //              
  var best = 1e9; var M = vec4f(0.0, 0.0, 0.05, 2.0); var D = vec4f(0.0, 1.0, 0.008, 2.0); var E3 = vec3f(1.0, 1.0, 0.0);
  for (var i = i32(R.x); i < i32(R.x + R.y); i++) {
    let Mi = ds_mo[i * 2]; let Di = ds_mo[i * 2 + 1]; let o = p - Mi.xy;
    let e = ds_ell(vec2f(dot(o, Di.xy), dot(o, vec2f(-Di.y, Di.x))), vec2f(Mi.z * Mi.w, Mi.z));
    if (e.x < best) { best = e.x; M = Mi; D = Di; E3 = e; }
  }
  let U = ax * D.x + tg * D.y; let W = ax * -D.y + tg * D.x;
  let o = p - M.xy;
  let q = vec2f(dot(o, D.xy), dot(o, vec2f(-D.y, D.x)));

  if (v2) {
    //                                                                                                    
    let occ = exp(-max(E3.x - D.z, 0.0) / max(0.007, fp)) * step(D.z * 0.5, E3.x) * min(ds_E2, 1.4);
    s.albedo *= 1.0 - 0.35 * occ * ds_CONTACT; s.occl *= 1.0 - 0.4 * occ;
    let u = clamp((E3.x - D.z * 0.5) / (D.z * 0.5), -1.0, 1.0);
    let on = mk_line(E3.x - D.z * 0.5, D.z * 0.5, fp);
    let out3 = U * E3.y + W * E3.z;
    let n = normalize(hn + out3 * u * 0.9);
    s.n = normalize(mix(s.n, normalize(hn + out3 * u * ds_LEAN * 1.5), on));
    s.albedo = min(s.albedo * (1.0 + on * (0.4 * (1.0 - u * u) + 0.8 * ds_form(c, n)) * min(ds_E2, 1.4)), max(s.albedo, vec3f(0.95)));
    s.sheen = max(s.sheen, 0.25 * on * (1.0 - u * u));
    let inside = mk_step(-E3.x - D.z * 0.2, fp);
    //                                                  
    let under = inside * exp(min(E3.x, 0.0) / 0.012) * saturate(-E3.y + 0.3);
    s.albedo *= 1.0 - 0.6 * under; s.occl *= 1.0 - 0.6 * under;
    return ds_mix(base, s, fade);
  }

  s.n = normalize(hn + ds_flat(ds_pre.n - c.ng, c.ng) * 0.3);
  s.cavity = 1.0; s.selfShadow = 0.0; s.metal = 1.0;
  if (kind == 1) { s.albedo = steel; s.rough = ds_CLEANR; return ds_platefin(c, s, p, R, G.z, fp); }
  s.aniso = 0.05; s.aux = vec4f(9.0, 9.0, 0.0, 0.6);
  if (kind == 2) {
    let u = clamp((E3.x - D.z * 0.5) / (D.z * 0.5), -1.0, 1.0);
    let n = normalize(hn + (U * E3.y + W * E3.z) * u * 0.9);
    s.n = normalize(mix(hn, n, ds_TILTK));
    let ahead = saturate(q.x / (M.z * M.w) * 0.5 + 0.5);
    let nz = mk_vn(p * 120.0, 71u);
    s.albedo = steel * mix(vec3f(0.95, 0.86, 0.78), vec3f(0.8, 0.72, 0.68), ahead) * (0.92 + 0.16 * nz) * (1.0 + ds_form(c, n)) * (1.0 - 0.35 * u * u);
    s.rough = ds_CLEANR + 0.2; s.metal = mix(0.85, 0.97, ds_ZS); s.sheen = 0.2;
    return s;
  }
  //                                                        
  let qr = q / M.z;
  let Ax = vec3f(ds_TILT.x, 0.0, ds_TILT.y);
  var P = vec3f(qr, 0.0);
  let el = length(vec2f(qr.x * ds_TILT.y, qr.y));
  if (el > 0.995) { P = vec3f(qr * (0.995 / el), 0.0); }
  let V = vec3f(dot(c.V, U), dot(c.V, W), max(dot(c.V, hn), 0.03));
  let Rd = -normalize(V);
  let pp = P - Ax * dot(P, Ax); let rr = Rd - Ax * dot(Rd, Ax);
  let aa = max(dot(rr, rr), 1e-5); let bb = dot(pp, rr); let cc = dot(pp, pp) - 1.0;
  let tt = (-bb + sqrt(max(bb * bb - aa * cc, 0.0))) / aa;
  let H = P + Rd * tt;
  let depth = max(-dot(H, Ax), 0.0);
  let Nw = -normalize(H - Ax * dot(H, Ax));
  let L = vec3f(dot(c.L, U), dot(c.L, W), dot(c.L, hn));
  var lit = 0.0;
  if (L.z > 0.02) {
    let X = H + L * (-H.z / L.z);
    let xl = length(vec2f(X.x * ds_TILT.y, X.y));
    lit = (1.0 - smoothstep(0.85, 1.05, xl)) * saturate(dot(Nw, L) * 1.5) * smoothstep(0.02, 0.15, L.z);
  }
  let deep = exp(-depth / 1.1);
  let open = saturate(1.0 + H.z / 1.2);
  let sky = saturate(Nw.z * 1.3);
  let ang = atan2(Nw.y, dot(Nw, vec3f(ds_TILT.y, 0.0, -ds_TILT.x)));
  let streak = mk_vn(vec2f(ang * 9.0, depth * 1.5), 72u);
  let wall = steel * mix(vec3f(0.95, 0.85, 0.74), vec3f(0.7, 0.66, 0.66), saturate(depth / 2.5)) * (0.85 + 0.3 * streak);
  let amb = 0.02 + 0.75 * deep * (0.15 + 0.85 * sky) * (0.5 + 0.5 * open);
  s.albedo = wall * saturate(amb + 0.6 * lit * (0.4 + 0.6 * deep));
  s.n = normalize(mix(hn, U * Nw.x + W * Nw.y + hn * Nw.z, 0.6) + hn * 0.3);
  s.rough = ds_CLEANR + 0.25; s.metal = 0.7;
  s.occl = saturate(0.05 + 0.95 * deep * (0.3 + 0.7 * sky));
  s.selfShadow = 1.0 - lit;
  return s;
}

fn ds_over(c: SkCtx, s: SkSurf) -> SkSurf {
  if (!ds_mine(c)) { return s; }
  if (c.tag == ${T_WELD}u) { return ds_weld(c, s); }
  ds_pre = s;
  return s;
}
//                              
fn ds_post(c: SkCtx, s: SkSurf) -> SkSurf {
  if (!ds_mine(c) || c.tag != ${T_EDGE}u) { return s; }
  if ((i32(floor(c.vedge + 0.5)) / 4) % 4 == 0) { return ds_edge(c, s); }
  return ds_port(c, s);
}
`;
}
