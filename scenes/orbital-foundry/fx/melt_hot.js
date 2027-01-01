//
//
import { STRIDE } from './melt_model.js';

export const SPL = 32 * STRIDE; //

//
const GLOW = (P) => /* wgsl */ `
fn edgeF(x: f32, at: f32, g: f32) -> f32 { return smoothstep(at - g, at + g, x); }
fn hotGlow(T: f32) -> vec3f {
  let c = glow(T + ${P.lift}) * vec3f(${P.sat});
  let k = smoothstep(${P.w0}, ${P.w1}, T);
  return mix(c, lum(c) * vec3f(1.5, 0.9, 0.52), k * ${P.white}) * ${P.gain} * (1.0 + k * ${P.boost});
}
`;
const LOOK = (P) =>
  GLOW(P) +
  /* wgsl */ `
var<private> g_loc: vec3f; var<private> g_dir: vec3f;
var<private> g_off: vec3f;
//                                                                                                   
var<private> g_jp: vec3f; var<private> g_seat: f32; var<private> g_clock: f32; var<private> g_jT: f32;
var<private> g_pool: bool; var<private> g_heat: f32; var<private> g_on: f32; var<private> g_rp: f32; var<private> g_jM: mat3x3f;
fn bodyFlow(c: vec3f, m: vec3f, o: vec3f) { g_dir = nsafe(c, vec3f(0.0, 1.0, 0.0)); g_loc = m; g_off = o; }
var<private> g_u: vec3f;
//                                                           
fn streaks(q: vec3f, along: f32, cr: f32, s: SurfIn, a1: f32, a2: f32) -> vec3f {
  let l = lodOf(s.fp, cr * 0.8);
  let g = clamp(s.fp * cr * 20.0, 0.04, 2.0);
  //                           
  let b0 = sn(vec3f(q.x * ${P.broad}, q.yz * 0.13 + vec2f(s.clk * 0.012, s.clk * -0.008)), max(l - 2.0, 0.0));
  let p = q * vec3f(along, cr, cr);
  let wv = sn(vec3f(q.x * 0.1, q.yz * 0.2) + vec3f(0.3, -s.clk * 0.02, 0.6), max(l - 0.8, 0.0));
  g_u = vec3f(wv.x, wv.y, b0.y - b0.x * 0.5);
  //                                                                       
  let pw = p + vec3f(wv.y * 0.3, wv.x, b0.y + wv.y * 0.5) * ${P.warp};
  let m1 = sn(pw + vec3f(0.11, s.clk * 0.03, 0.4), l);
  let m2 = sn(vec3f(pw.x * 1.5, pw.yz * 2.6) + vec3f(0.61, 0.2, -s.clk * 0.05) + vec3f(0.0, m1.x, m1.y) * 0.012, l + 1.0);
  let seg = sn(vec3f(q.x * 0.2, pw.yz * 1.0) + vec3f(0.83, 0.37 + s.clk * 0.02, 0.55), l);
  let a3 = keep(s.fp, 0.09);
  let f3 = sn(vec3f(q.x * 0.15, pw.yz * 4.0) + vec3f(0.37, 0.71 + s.clk * 0.05, 0.05), l + 2.0);
  let brk = smoothstep(-0.7, 0.6, seg.y);
  let brk2 = smoothstep(-0.5, 0.8, -seg.y + m1.x * 0.6);
  let g2 = g * 2.1 + 0.06;
  var dT = (0.7 * clamp(m1.y, -2.0, 2.0) + 0.6 * (edgeF(m1.y + m2.y * 0.3 + f3.x * 0.2, 0.6, g * 1.5 + 0.2) - 0.25) * brk2) * ${P.t1};
  dT += clamp(m2.y, -2.0, 2.0) * ${P.t2} * a2 * (0.4 + 0.6 * brk);
  dT -= edgeF(-m2.x + f3.w * 0.12 + f3.y * 0.3, 0.95 + 0.8 * (1.0 - brk), g2 + 0.08) * ${P.tc} * a2;
  dT += edgeF(m2.x + f3.x * 0.2, 0.8 + 0.7 * (1.0 - brk2), g2 + 0.05) * ${P.th} * (0.4 + 0.6 * a2);
  dT += ((edgeF(f3.y, 0.5, g * 4.0) - 0.25) * (0.3 + 0.7 * brk) + 0.4 * f3.x) * ${P.t3} * a3;
  //                                                                           
  let on = smoothstep(0.0, 0.06, s.crust) * a1;
  let thr = ${P.thr} - (min(s.crust, 0.6) - 0.2) * 1.6 + b0.x * 0.35;
  let fd = seg.x * 0.55 + m1.x * 0.35 + m2.x * 0.7 + f3.w * 0.2 + f3.x * 0.4 - thr;
  let dross = edgeF(fd, 0.0, g * 1.8 + 0.05) * on;
  dT -= edgeF(fd, -0.25, 0.2) * on * 50.0;
  return vec3f(dT * a1, dross, clamp(b0.x * 0.8 + wv.y * 0.4, -1.8, 1.8));
}

//                                                                                              
fn churnSkin(m: vec3f, sc: f32, clk: f32, fp: f32, cr: f32, a1: f32, a2: f32) -> vec3f {
  let p = m * sc;
  let l = lodOf(fp, sc);
  let g = clamp(fp * sc * 24.0, 0.04, 2.0);
  let dr = vec3f(0.011, -0.008, 0.014) * clk;
  let b0 = sn(p * 0.55 + dr, max(l - 0.8, 0.0));
  let w = vec3f(b0.y, b0.x, 0.7 * b0.x - 0.7 * b0.y);
  let p1 = p + w * 0.06 - dr.zxy;
  let m1 = sn(p1, l);
  let c1 = (cz(p1 * 1.3 + vec3f(m1.y, m1.x, -m1.y) * 0.04 + 0.3, l + 0.4).w - 0.5) * 3.6;
  let m2 = sn(p1 * 2.6 + vec3f(m1.x, c1, m1.y) * 0.05 + dr * 2.0, l + 1.4);
  g_u = vec3f(m1.x, m1.y, c1);
  let f = c1 * 0.7 + m1.y * 0.5 + m2.x * 0.3 * a2;
  var dT = (0.55 * clamp(f, -2.0, 2.0) + 0.7 * (edgeF(f + b0.x * 0.5, 0.1, g + 0.2) - 0.45)) * ${P.t1} * 1.3;
  dT += edgeF(m1.x + m2.y * 0.4, 0.7, g * 1.5 + 0.15) * ${P.th} * 0.9 * a2 + m2.x * ${P.t2} * 0.8 * a2;
  let on = smoothstep(0.0, 0.06, cr) * a1;
  let thr = ${P.thrB} - (min(cr, 0.6) - 0.2) * 1.4;
  let fd = -(c1 * 0.6 + m1.x * 0.6 + b0.x * 0.5) + m2.w * 0.3 + m2.y * 0.3 - thr - (1.0 - on) * 3.0;
  dT -= edgeF(fd, -0.35, 0.3) * on * 110.0;
  return vec3f(dT * a1, fd, clamp(b0.x, -1.8, 1.8));
}

fn shadeMelt(s: SurfIn) -> Shaded {
  var o: Shaded;
  let a1 = keep(s.fp, 0.5); let a2 = keep(s.fp, 0.22);
  let ge = clamp(s.fp * 8.0, 0.06, 1.5);
  var dT = 0.0; var dross = 0.0; var broad = 0.0; var pert = vec3f(0.0); var T = s.T; var face = saturate(s.limb);
  // --- impact field shared by column and pool ---
  var jw = 0.0; var jdT = 0.0; var jdross = 0.0; var jbroad = 0.0; var ju = vec3f(0.0); var jadd = 0.0;
  if (g_jT > 0.0) {
    let rad = length(g_jp.yz); let h = g_jp.x - g_seat;
    jw = select(g_on * (1.0 - smoothstep(1.0, 4.2, h)), 1.0, g_pool);
    if (jw > 0.0) {
      //                                                                                       
      //                                              
      let circ = g_jp.yz / sqrt(rad * rad + 0.5);
      let el = saturate(g_heat * 2.5);
      let jq = mix(g_jp, vec3f((rad - h) * 0.4, circ * (1.6 + 0.45 * rad)), el) * 0.24;
      let dirO = normalize(vec3f(mix(-0.4, 0.6, el), g_jp.yz / max(rad, 0.5) * 0.8)) * mix(0.12, 0.24, el);
      let l = lodOf(s.fp, 0.3);
      let ck = g_clock; let ph0 = fract(ck); let ph1 = fract(ck + 0.5); let w0 = 1.0 - abs(2.0 * ph0 - 1.0); let w1 = 1.0 - w0;
      let b0 = sn(g_jp * 0.12 + vec3f(0.02, 0.015, -0.01) * ck, max(l - 1.0, 0.0));
      let wq = jq + vec3f(b0.y, b0.x, b0.x - b0.y) * 0.04;
      let q0 = wq - dirO * (ph0 - 0.5) + vec3f(fract(floor(ck) * 0.371), 0.3, 0.0);
      let q1 = wq - dirO * (ph1 - 0.5) + vec3f(0.41, fract(floor(ck + 0.5) * 0.613), 0.2);
      let nv = inverseSqrt(w0 * w0 + w1 * w1);
      let m1 = (sn(q0, l) * w0 + sn(q1, l) * w1) * nv;
      let off2 = vec3f(m1.x, m1.y, -m1.x) * 0.04;
      let m2 = sn(wq * 2.5 + off2 + vec3f(0.05, 0.03, -0.04) * ck, l + 1.3) * a2;
      ju = g_jM * vec3f(m1.x, m1.y, b0.x);
      let f = m1.x * 0.7 + m2.y * 0.45;
      jbroad = clamp(b0.x + 0.3 * m1.x, -1.8, 1.8);
      let jd = (clamp(-(m1.y * 0.75 + b0.y * 0.5) + m2.w * 0.35 + m2.x * 0.35 - (${P.thrB} - (${P.jc} - 0.2) * 1.4) + (a1 - 1.0) * 3.0, -4.0, 4.0));
      jdT = ((0.55 * clamp(f, -2.0, 2.0) + 0.7 * (edgeF(f + b0.x * 0.4, 0.1, ge + 0.15) - 0.45)) * ${P.t1} * 1.3
        + edgeF(m2.x + m1.y * 0.5, 0.8, ge * 1.5 + 0.1) * ${P.th} - 70.0 * edgeF(jd, -0.35, 0.3)) * a1;
      if (!g_pool) { jw = g_on * (1.0 - smoothstep(1.0, 3.4, h - 0.5 * clamp(jbroad, -1.2, 1.2))); }
      let core = (1.0 - smoothstep(0.8, 2.3 + 1.0 * g_heat, rad + jbroad * 0.6));
      jdT = mix(jdT, max(jdT, -40.0) * 0.7, core * saturate(g_heat * 2.0)); jbroad = mix(jbroad, abs(jbroad) * 0.5, core * saturate(g_heat * 1.5) * 0.7);
      jadd = core * (40.0 + ${P.jhot} * g_heat) - ${P.rim} * smoothstep(g_rp * 0.55, g_rp * 1.15, rad + jbroad * 0.5);
      jdross = smoothstep(-ge, ge, jd - ge - core * saturate(g_heat * 2.0) * 2.0);
    }
  }
  if (jw < 0.999) {
    var sk = vec3f(0.0);
    if (s.el < 1.1) {
      let slack = 1.0 - smoothstep(1.0, 1.3, s.strain);
      let off = vec3f(0.0, g_off.xy);
      if (slack < 0.999) {
        let rr_ = mix(1.0, inverseSqrt(max(dot(g_dir.yz, g_dir.yz), 0.1)), 0.4);
        sk = streaks(vec3f(g_loc.x * 1.4, g_loc.zy * rr_) + off, ${P.alongB}, ${P.across} * 1.3, s, a1 * (1.0 - 0.6 * smoothstep(0.6, 0.95, abs(g_dir.x))), a2);
        dross = sk.y;
      }
      let u0 = g_u;
      if (slack > 0.001) {
        let c = churnSkin(s.q, 0.22, s.clk, s.fp, s.crust, a1, a2);
        sk = mix(sk, c, slack); g_u = mix(u0, g_u, slack);
        dross = mix(dross, smoothstep(-ge, ge, c.y), slack);
      }
    } else if (s.el < 1.9) {
      sk = streaks(s.q, 0.16, ${P.across} * 0.8, s, a1 * 0.85, a2 * 0.8); dross = sk.y;
    } else {
      sk = streaks(s.q, ${P.along}, ${P.across}, s, a1, a2); dross = sk.y;
    }
    dT = sk.x; broad = sk.z; pert = s.toW * g_u;
  }
  dT = mix(dT, jdT, jw); dross = mix(dross, jdross, jw); broad = mix(broad, jbroad, jw);
  pert = mix(pert, ju, jw); T = mix(T, g_jT, jw);
  //                                                                 
  if (g_jT > 0.0 && !g_pool) { //                                                                  
    let up = g_on * saturate(g_heat * 2.0) * (1.0 - smoothstep(1.5, 5.0, g_jp.x - g_seat));
    face = mix(face, max(face, 0.75), up); dT = mix(dT, max(dT, -50.0), up * 0.8); broad = mix(broad, max(broad, 0.0), up * 0.8);
  }
  face = mix(face, ${P.jf} + (0.95 - ${P.jf}) * smoothstep(-0.1, 1.0, dot(s.n, s.v)), jw);
  let n = bend(s.n, pert * ${P.und} * a1);
  let T0 = T + ${P.off} + (pow(face, ${P.formP}) - ${P.formC}) * ${P.form} * (0.4 + 0.6 * a1) + broad * ${P.tBroad} * (0.5 + 0.5 * a1) + jadd * jw;
  let E = mix(hotGlow(T0 + dT), glow(min(T0, 2200.0) - ${P.dDrop} + dT * 1.0) * vec3f(1.1, 0.95, 0.6), dross * 0.9);
  let R = outR(-s.v, n, s.n);
  var e = env(R); e = e / (1.0 + lum(e) / g.sun.w);
  o.emit = E * s.gain * g.sun.w;
  o.refl = (e * 0.25 + g.sunc.rgb * pow(max(dot(R, g.sun.xyz), 0.0), 150.0) * 0.6) * smoothstep(0.05, 0.4, dot(s.n, s.v)) * (1.0 - 0.85 * dross);
  o.n = n;
  o.rough = mix(0.4, 0.7, dross) + (1.0 - a1) * 0.2;
  o.alb = mix(vec3f(${P.alb}), vec3f(0.14, 0.11, 0.09), dross);
  o.metal = 1.0 - 0.85 * dross;
  return o;
}
`;

const LOOKS = {
  surge: {
    lift: '30.0',
    sat: '1.08, 0.99, 0.7',
    w0: '2150.0',
    w1: '2600.0',
    white: '0.35',
    gain: '1.05',
    boost: '0.6',
    broad: '0.04',
    warp: '0.022',
    along: '0.07',
    alongB: '0.1',
    across: '0.5',
    tBroad: '75.0',
    t1: '50.0',
    t2: '55.0',
    t3: '75.0',
    tc: '170.0',
    th: '120.0',
    thr: '1.65',
    thrB: '1.45',
    dDrop: '420.0',
    off: '60.0',
    formP: '0.6',
    formC: '0.8',
    form: '800.0',
    jc: '0.22',
    jf: '0.55',
    jhot: '150.0',
    rim: '200.0',
    und: '0.05',
    alb: '0.25, 0.2, 0.16',
  },
  blaze: {
    lift: '180.0',
    sat: '1.08, 0.98, 0.9',
    w0: '2000.0',
    w1: '2400.0',
    white: '0.7',
    gain: '1.25',
    boost: '1.8',
    broad: '0.1',
    warp: '0.06',
    along: '0.12',
    alongB: '0.16',
    across: '0.36',
    tBroad: '170.0',
    t1: '150.0',
    t2: '130.0',
    t3: '100.0',
    tc: '220.0',
    th: '220.0',
    thr: '9.0',
    thrB: '9.0',
    dDrop: '420.0',
    off: '-60.0',
    formP: '1.2',
    formC: '0.62',
    form: '1100.0',
    jc: '0.08',
    jf: '0.6',
    jhot: '300.0',
    rim: '450.0',
    und: '0.2',
    alb: '0.2, 0.17, 0.14',
  },
};
export const hasHot = (style) => !!LOOKS[style];
export const hotLook = (style) => (LOOKS[style] ? LOOK(LOOKS[style]) : '');
export const hotGlowCode = (style) => GLOW(LOOKS[style]);

//
export function hotRay(src) {
  const rep = (a, b) => {
    if (!src.includes(a)) throw new Error('melt_hot: missing ' + a);
    src = src.replace(a, () => b);
  };
  rep(
    'fn bodyC(',
    `//                                                                                           
//                                                                         
var<private> LB: vec4f;
fn lobes(d: vec3f) -> f32 {
  let r2 = dot(d.yz, d.yz);
  let u = d.yz * inverseSqrt(max(r2, 1e-6));
  let c2 = vec2f(u.x * u.x - u.y * u.y, 2.0 * u.x * u.y);
  let c4 = vec2f(c2.x * c2.x - c2.y * c2.y, 2.0 * c2.x * c2.y);
  let c5 = vec2f(c4.x * u.x - c4.y * u.y, c4.y * u.x + c4.x * u.y);
  let c8 = vec2f(c4.x * c4.x - c4.y * c4.y, 2.0 * c4.x * c4.y);
  return (dot(c5, LB.xy) + dot(c8, LB.zw)) * r2;
}
fn bodyC(`,
  );
  rep('(l - rho(dir)) / gm', '(l - rho(dir) - lobes(dir)) / gm');
  rep(
    'let R = h0.w;',
    `let R = h0.w;
  if (h5.x < 0.5) { LB = D[id + 16u]; }`,
  );
  rep(
    '  let tE = min(t1, tS);',
    `  if (X.w > 0.5 && H7.x > xa) { //                                       
    let Rn = H7.y + X.z; var n0 = t0; var n1 = t1; var tf0 = t0; var tf1 = t1;
    if (abs(rd.x) < 1e-6) { if (ro.x > H7.x) { n1 = t0 - 1.0; } else { tf1 = t0 - 1.0; } }
    else { let ts = (H7.x - ro.x) / rd.x; if (rd.x > 0.0) { n1 = min(t1, ts); tf0 = max(t0, ts); } else { n0 = max(t0, ts); tf1 = min(t1, ts); } }
    if (A2 > 1e-10) {
      let tcn = -B2 / A2; let pn = ro.yz + rd.yz * tcn; let cn = Rn * Rn - dot(pn, pn);
      if (cn <= 0.0) { n1 = n0 - 1.0; } else { let hn = sqrt(cn / A2); n0 = max(n0, tcn - hn); n1 = min(n1, tcn + hn); }
    } else if (dot(ro.yz, ro.yz) > Rn * Rn) { n1 = n0 - 1.0; }
    if (n1 > n0 && tf1 > tf0) { t0 = min(n0, tf0); t1 = max(n1, tf1); }
    else if (n1 > n0) { t0 = n0; t1 = n1; }
    else if (tf1 > tf0) { t0 = tf0; t1 = tf1; }
    else { return tr; }
  }
  let tE = min(t1, tS);`,
  );
  rep(
    'setFrame(s);',
    `if (h6.w > 0.5) {
    let j = u32(h6.w);
    let j0 = D[j]; let j1 = D[j + 1u]; let j2 = D[j + 2u]; let j3 = D[j + 3u]; let j4 = D[j + 4u]; let j5 = D[j + 5u]; let j7 = D[j + 7u];
    g_jM = mat3x3f(j1.xyz, j2.xyz, j3.xyz);
    g_jp = (transpose(g_jM) * (rdW * t * R - j0.xyz)) / j0.w;
    g_jT = j5.x; g_clock = j7.x; g_seat = j4.y; g_heat = j7.y; g_on = j7.z; g_rp = j4.x; g_pool = X.w < 0.5;
    s.fp = fp * R / j0.w * 1.3;
  }
  setFrame(s);`,
  );
  return src;
}
