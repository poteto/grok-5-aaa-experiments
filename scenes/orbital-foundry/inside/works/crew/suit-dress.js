import { TEX } from './suit-tex.js';
import { RAD } from './folds.js';
import { GLOVE_WGSL } from './soft/glove-dress.js';
const PI = Math.PI,
  F4 = (v) => {
    const s = String(+(+v).toFixed(4));
    return /[.e]/.test(s) ? s : s + '.';
  },
  v4 = (a) => `vec4f(${a.map(F4).join(',')})`;
export const DRESS = {
  k: 1,
  fill: 1.0,
  sun: 1.15,
  gain: 1.05,
  crease: 1.0,
  light: 1,
  form: 0.5,
  occ: 0.38,
  ...(globalThis.__cfg?.crew?.dress || {}),
};
/*                                                       */
export const ROLE = {
  body: 1,
  lead: 2,
  finger: 10,
  palm: 11,
  back: 12,
  cuff: 13,
  web: 20,
  cover: 21,
  ring: 24,
  print: 25,
};

const K = { seam: 0, flap: 1, pocket: 2, quilt: 3, tape: 4, tab: 5, label: 6, stripe: 7, patch: 8 };
const TX = 1.45;
const ALL = 9;
function layout() {
  const L = [[], [], []];
  const mk = (g, side = 0) => {
    const R = RAD[[0, 1, 3][g]];
    const put = (k, th, s, hx, hy, a = 0, b = 0) => L[g].push([th * R, s, hx, hy, K[k] + side * 16, a, b, 0]);
    return {
      put,
      ring: (s, w) => put('seam', 0, s + w / 2, ALL, w / 2),
      line: (th, s0, s1, w) => put('seam', th, (s0 + s1) / 2, w / 2, (s1 - s0) / 2),
      tabs: (th, s, hx, hy, nx, ny) => put('tab', th, s, hx, hy, 0, nx + ny * 8),
      wrap: (s, w) => put('tape', 0, s, ALL, w, 1),
    };
  };
  {
    const { put, line, tabs } = mk(0);
    put('flap', 0, 1.15, 0.085, 0.05);
    put('label', 0.0, 1.165, 0.035, 0.012, 1);
    put('label', 0.18, 1.228, 0.04, 0.011, 0);
    put('tab', -0.22, 1.228, 0.03, 0.011, 1);
    put('tab', -0.2, 1.372, 0.03, 0.01, 2);
    put('tab', 0.2, 1.372, 0.03, 0.01, 0);
    for (const k of [-1, 1]) {
      tabs(k * 0.84, 1.19, 0.035, 0.06, 1, 3);
      put('tape', k * 0.82 + PI, 1.29, 0.012, 0.06);
      line(k * 0.95, 1.36, 1.47, 0.012);
      tabs(k * 1.62, 1.24, 0.028, 0.04, 1, 2);
      tabs(PI + k * 0.78, 1.38, 0.025, 0.02, 1, 1);
    }
    put('flap', PI, 1.3, 0.08, 0.075);
    put('label', PI, 1.345, 0.05, 0.016, 2);
    tabs(PI, 1.275, 0.06, 0.03, 2, 2);
    put('tape', PI, 1.455, 0.07, 0.011);
  }
  {
    const { put, ring, line } = mk(1),
      l = mk(1, 1).put,
      r = mk(1, 2).put;
    l('patch', PI / 2 - 0.15, 0.085, 0.033, 0.033, 0);
    r('patch', 1.5, 0.085, 0.033, 0.0205, 1);
    ring(0.2, 0.014);
    line(2.95, 0.215, 0.445, 0.012);
    put('quilt', 2.35, 0.3, 0.035, 0.06, 0.04);
    r('label', 2.4, 0.405, 0.024, 0.012, 2);
    r('tab', 1.2, 0.405, 0.018, 0.012, 0);
    l('tab', 2.35, 0.23, 0.016, 0.01, 0);
    put('tab', -0.2, 0.06, 0.02, 0.012, 0);
  }
  {
    const { put, line, wrap } = mk(2),
      l = mk(2, 1),
      r = mk(2, 2);
    put('stripe', 0, 0.31, ALL, 0.016);
    wrap(0.345, 0.013);
    wrap(0.515, 0.013);
    put('quilt', 0.1, 0.43, 0.055, 0.06, 0.04);
    put('tape', 1.1, 0.43, 0.012, 0.07);
    put('tape', -1.4, 0.43, 0.012, 0.075);
    line(-0.9, 0.13, 0.29, 0.014);
    l.put('pocket', 0.0, 0.205, 0.045, 0.055);
    l.put('label', 0.0, 0.22, 0.026, 0.011, 2);
    l.tabs(1.65, 0.18, 0.025, 0.04, 1, 2);
    l.tabs(-2.2, 0.2, 0.03, 0.04, 1, 2);
    r.put('tape', -0.3, 0.2, 0.012, 0.055);
    r.tabs(0.35, 0.22, 0.02, 0.04, 1, 2);
    r.put('label', -2.3, 0.2, 0.03, 0.012, 1);
  }
  return L;
}
let cache = null;
export function dressWgsl() {
  if (cache) return cache;
  const rows = [],
    idx = [];
  for (const l of layout()) {
    idx.push(`vec2u(${rows.length}u,${rows.length + l.length}u)`);
    for (const q of l) rows.push(q);
  }
  const par = (q) => {
    const k = q[4] & 15;
    return k === 3 ? Math.round(q[5] * 1000) : k === 5 ? q[6] || q[5] + 64 * (q[5] > 0) : q[5];
  };
  const geo = rows.map((q) => v4(q.slice(0, 4))).join(','),
    meta = rows.map((q) => `${q[4] + par(q) * 64}u`).join(',');
  const D = DRESS;
  cache =
    TEX +
    /* wgsl */ `
const sd_ix = array<vec2u, 3>(${idx.join(',')});
const sd_ft = array<vec4f, ${rows.length}>(${geo});
const sd_fm = array<u32, ${rows.length}>(${meta});

// state of the surface being dressed
var<private> sdg: vec2f; var<private> sdc: vec3f; var<private> sdcov: f32; var<private> sdtone: f32; var<private> sdcav: f32;
var<private> sdst: vec3f; var<private> sdsn: vec2f; var<private> sdlay: u32; var<private> sduv: vec2f; var<private> sdax: vec2f;
var<private> sdstiff: f32; var<private> sdhard: f32; var<private> sdmet: f32; var<private> sdrough: f32; var<private> sdsh: f32; var<private> sddk: f32; var<private> sdpitch: f32;
var<private> sdtq: vec4f; var<private> sdtr: vec4f; var<private> sdti: vec4f; //                                                               

fn sd_init(uv: vec2f) { sdg = vec2f(0); sdc = vec3f(0); sdcov = 0.0; sdcav = 0.0; sdlay = 0u; sdstiff = 0.0; sdhard = 0.0; sdmet = 0.0; sdsh = 0.0; sdtr = vec4f(0); sdtone = 1.0; sdst = vec3f(0.0, 1.0, 0.0); sdsn = vec2f(0, 1); sduv = uv; sdax = vec2f(1, 0); sdrough = 0.9; sddk = 1.0; sdpitch = 0.0042; }
fn sd_in(d: f32, f: f32) -> f32 { return saturate(d / max(f * 1.4, 1e-5) + 0.5); }
fn sd_bell(x: f32, w: f32) -> f32 { let t = x / w; return exp(-t * t); }
fn sd_box(q: vec2f, h: vec2f, r: f32) -> vec4f {
  let e = abs(q) - h + r; let sg = select(vec2f(-1), vec2f(1), q > vec2f(0));
  let o = max(e, vec2f(0)); let l = length(o);
  var n = select(vec2f(0, 1), vec2f(1, 0), e.x > e.y);
  if (l > 1e-6) { n = o / l; }
  return vec4f(l + min(max(e.x, e.y), 0.0) - r, n * sg, select(q.x + h.y, q.y + h.x, e.x > e.y));
}
fn sd_row(a: f32, d: f32, nx: vec2f, k: f32) { if (k > 0.05 && abs(d) < abs(sdst.y)) { sdst = vec3f(a, d, k); sdsn = nx; } }
fn sd_over(c: vec3f, m: f32) { let t = m + sdcov * (1.0 - m); sdc = (sdc * sdcov * (1.0 - m) + c * m) / max(t, 1e-4); sdcov = t; }
//                                                                    
fn sd_lift(d: f32, n: vec2f, H: f32, f: f32) {
  let w = max(0.007, f * 3.5); let t = saturate(0.5 - d / w);
  sdg -= n * (6.0 * t * (1.0 - t)) * H / w;
  let o = max(d, 0.0);
  let sh = (1.0 - sd_in(-d, f)) * (0.65 * exp(-o / max(0.004, f)) + 0.35 * exp(-o / 0.014)) * saturate(H / 0.004);
  sdcav = max(sdcav, sh); sdsh = max(sdsh, sh);
}
// Charcoal panels turned to white sewn cloth: shoulder shields and the flank band. Collar and cuffs stay dark.
fn sd_lighten(at: vec3f) -> f32 {
  if (at.z < 0.0) { return -1.0; }
  return select(select(1.0, 0.3 - at.y, at.z < 2.5), 1.4 - at.y, at.z < 0.5);
}
// Form of the body in work2: (falloff toward the shaded side, occlusion under the arms and at the waist), both 0..1.
fn sd_form(at: vec3f, nl: f32) -> f32 {
  let r = u32(at.z); let sn = sin(at.x / cw_rg[r].z); let v = at.y;
  var fall = 1.0 - smoothstep(0.0, 0.65, nl); var o: f32;
  if (r == 0u) {
    o = max(max(sd_bell(v - 1.31, 0.09) * smoothstep(0.8, 1.0, abs(sn)), 0.8 * sd_bell(v - 1.02, 0.05)), 0.7 * (1.0 - smoothstep(0.9, 0.97, v)));
  } else if (r <= 2u) {
    o = (1.0 - smoothstep(0.0, 0.16, v)) * smoothstep(0.3, -0.7, sn); fall *= 0.45;
  } else {
    o = max(0.8 * (1.0 - smoothstep(0.05, 0.2, v)) * mix(1.0, 0.5, saturate(sn)), 0.7 * smoothstep(-0.2, -0.9, sn) * (1.0 - smoothstep(0.2, 0.45, v))); fall *= 0.8;
  }
  return (1.0 - ${F4(D.form)} * fall) * (1.0 - ${F4(D.occ)} * o);
}

fn sd_body(at: vec3f, base: vec3f, pale: f32, f: f32, lead: f32, bend: f32, free: f32) {
  let r = u32(at.z); let C = cw_rg[r].z * 6.2831853; let uv = at.xy;
  let X = sd_ix[(r + 1u) / 2u]; let side = select(1u, 2u, r == 2u || r == 4u);
  let M = select(vec2f(select(1.0, -1.0, side == 2u), -1.0), vec2f(${F4(TX)}, 1.0), r == 0u);
  sduv = uv + vec2f(at.z * 0.071 + lead * 0.05, at.z * 0.043);
  if (pale < 0.5) { sdlay = 5u; }
  var pq = vec4f(0); var pb = vec4f(0); var pk = -1.0;
  for (var i = X.x; i < X.y; i++) {
    let A = sd_ft[i]; let dy = uv.y - A.y;
    if (abs(dy) > A.w + 0.03) { continue; }
    let kk = sd_fm[i]; let k = kk & 15u; let sd = (kk >> 4u) & 3u; let pm = f32(kk >> 6u);
    if ((sd != 0u && sd != side) || (k == 7u && lead < 0.5)) { continue; }
    var dx = uv.x - A.x; dx -= C * round(dx / C);
    var q = vec2f(dx, dy) * M; var h = A.zw;
    if (abs(q.x) > h.x + 0.03) { continue; }
    var rad = min(0.008, min(h.x, h.y) * 0.5);
    if (k == 8u && pm < 0.5) { rad = h.x; }
    if (k == 5u && pm > 7.0 && pm < 64.0) {
      //                              
      let n = vec2f(pm % 8.0, floor(pm / 8.0)); let cell = h * 2.0 / n;
      q = q + h - (clamp(floor((q + h) / cell), vec2f(0), n - 1.0) + 0.5) * cell; h = cell * 0.5 - vec2f(0.005, 0.006); rad = 0.003;
    }
    let b = sd_box(q, h, rad); var d = b.x; var n = b.yz * M; let ins = sd_in(-d, f);
    if (k == 0u) {
      //                                                                         
      let vert = h.y > h.x; let w = 2.0 * min(h.x, h.y);
      let fd = select(q.y, q.x, vert) + w * 0.5; let fn_ = select(vec2f(0, 1), vec2f(1, 0), vert) * M;
      let gw = max(0.0028, f * 1.2); let fk = select(1.0, 1.0 - smoothstep(h.y - 0.015, h.y, abs(dy)), vert);
      let z = fd / gw; let e = exp(-z * z) * fk; let z2 = (fd - w) / (gw * 1.6); let e2 = exp(-z2 * z2) * fk;
      sdg += fn_ * (2.2 * z * e + 1.2 * z2 * e2) * min(1.0, 0.004 / gw);
      sdcav = max(sdcav, max(e * 0.9, e2 * 0.55) * min(1.0, 0.007 / gw));
      sdtone *= 1.0 - 0.05 * ins * fk; sdstiff = max(sdstiff, ins * 0.6);
      let r1 = fd - w * 0.28; let r2 = fd - w * 0.78;
      sd_row(select(uv.x, uv.y, vert), select(r2, r1, abs(r1) < abs(r2)), fn_, fk);
      continue;
    }
    var H = 0.003; var col = vec3f(0); var cov = ins; var ra = b.w; var rd = d + 0.006; var rk = 1.0; var stf = ins;
    if (k <= 3u) {
      H = select(0.0045, 0.005 * (0.4 + 0.6 * saturate(0.5 - q.y / (2.0 * h.y))), k == 1u);
      cov = 0.0; stf = ins * 0.7; sdtone *= 1.0 + 0.04 * ins;
      if (k >= 2u && d < 0.0) {
        //                                    
        let P = select(pm * 0.001, 1.0, k == 2u);
        let u = select(fract((q.y + h.y) / P) - 0.5, q.y - h.y * 0.3 + 0.5, k == 2u);
        let cd = (0.5 - abs(u)) * P * -sign(u);
        let v = sd_in(-d - 0.008, f);
        sdg.y += M.y * select(-sin(u * 6.2832) * 0.4, -q.y / h.y * 0.35, k == 2u) * v;
        sdcav = max(sdcav, sd_bell(cd, max(0.005, f)) * 0.6 * v);
        sdtone *= 1.0 + 0.08 * v;
        if (abs(cd) < abs(rd) && v > 0.05) { ra = q.x; rd = cd; n = vec2f(0, M.y); rk = v; }
      }
    } else if (k == 4u || k == 7u) {
      //                                                  
      let vert = h.y > h.x; let tq = select(q, q.yx, vert); let th = select(h, h.yx, vert);
      let tax = select(vec2f(1, 0), vec2f(0, 1), vert) * M;
      let v = sd_vis(0.0045, f) * select(1.0, 0.0, k == 7u); let ph = tq.x / 0.0045 * 6.2832;
      col = mix(base * 1.5 + 0.01, base * select(vec3f(0.84, 0.80, 0.72), vec3f(0.88, 0.86, 0.81), pm > 0.5), pale) * (1.0 + 0.08 * sin(ph) * v);
      if (k == 7u) { col = vec3f(0.42, 0.04, 0.03); H = 0.002; }
      if (pm > 0.5) { H = 0.0045; }
      sdg += tax * cos(ph) * 0.2 * v * ins;
      sdcav = max(sdcav, 0.6 * mk_line(abs(tq.x) - th.x + 0.01, 0.0012, f) * ins);
      if (ins > 0.5) { sdlay = 5u; }
      ra = tq.x; rd = abs(tq.y) - th.y + 0.004;
    } else if (k == 5u) {
      col = mix(vec3f(0.10, 0.10, 0.105), vec3f(0.40, 0.385, 0.35), pale);
      if (pm > 64.0) { col = select(vec3f(0.04, 0.10, 0.36), vec3f(0.40, 0.04, 0.03), pm < 65.5); }
      sdhard = max(sdhard, ins * 0.5);
      if (ins > 0.5) { sddk = 1.5; sdlay = 4u; }
      rd = d + 0.003; rk = 0.7;
    } else if (k == 6u) {
      H = 0.0015; rk = 0.0;
      let dark = pm < 0.5; let red = pm > 1.5; let lq = q + h; let sz = h * 2.0;
      let pad = vec2f(select(0.005, 0.014, red), sz.y * 0.2);
      col = select(vec3f(0.56, 0.55, 0.51), vec3f(0.04, 0.06, 0.16), dark);
      if (red) { col = mix(col, vec3f(0.42, 0.04, 0.03), sd_in(0.01 - lq.x, f)); }
      col *= 1.0 - 0.35 * mk_line(d + 0.0015, 0.0008, f);
      if (ins > 0.0) { sdtq = vec4f(lq - pad, sz - pad - vec2f(0.005, pad.y)); sdtr = vec4f(select(3.0, 1.0, dark), f, f32(i), ins); sdti = vec4f(select(vec3f(0.03), vec3f(0.55), dark), 0); }
      sdhard = max(sdhard, ins); sdrough = 0.7;
      if (ins > 0.5) { sddk = 0.3; sdst.z = 0.0; }
    } else {
      //                                                                        
      pq = vec4f(q, h); pb = b; pk = pm;
      d -= 0.003; H = 0.0018; cov = sd_in(-d, f); col = vec3f(0.44, 0.435, 0.42); stf = cov * 0.8;
      rd = d + 0.0014; rk = 0.5;
      sdg += n * exp(-max(d, 0.0) / 0.01) * (1.0 - cov) * 0.25;
    }
    sd_lift(d, b.yz * M, H, f);
    sd_over(col, cov);
    sdstiff = max(sdstiff, stf);
    sd_row(ra, rd, n, rk);
  }
  if (pk >= 0.0) {
    let q = pq.xy; let h = pq.zw; let ins = sd_in(-pb.x, f);
    if (ins > 0.0) {
      let white = vec3f(0.54, 0.53, 0.50); let p = q + h; let fr = sign(M);
      var c: vec3f; var dir = vec2f(0.857, 0.514); var g = vec2f(0); var bw = 0.0026; var sp: vec2f; var sr: f32; var sm: f32; var avg = 0.0;
      if (pk > 0.5) {
        let sh = h.y * 2.0 / 13.0; let sy = p.y / sh;
        c = mix(white, vec3f(0.33, 0.03, 0.03), mk_pulses(sy * 0.5, 0.5, f / (2.0 * sh)));
        let cw = h.x * 0.84; let ch = sh * 7.0; let cq = p - vec2f(0, h.y * 2.0 - ch);
        sm = sd_in(-max(cq.x - cw, -cq.y), f);
        g.y = cos(fract(sy) * 3.14159) * 0.3 * sd_vis(sh, f) * (1.0 - sm);
        if (sm < 0.5) { dir = vec2f(0.243, 0.970); }
        c = mix(c, vec3f(0.02, 0.03, 0.13), sm);
        let gs = vec2f(cw / 12.0, ch / 10.0);
        let row = clamp(round(cq.y / gs.y), 1.0, 9.0); let odd = row % 2.0;
        let col = clamp(round((cq.x / gs.x - odd) / 2.0), 1.0 - odd, 5.0) * 2.0 + odd;
        sp = cq - vec2f(col, row) * gs; sr = gs.y * 0.6; avg = 0.14;
      } else {
        let u = q / h.x; let fu = f / h.x; bw = h.x * 0.16;
        let hz = length(u - vec2f(0.0, -1.25)) - 1.0;
        c = mix(vec3f(0.035, 0.06, 0.17), vec3f(0.15, 0.28, 0.47), sd_in(-hz, fu));
        let dch = max((abs(u.y - 0.35 + abs(u.x) * 1.1) - 0.08) / 1.487, abs(u.x) - 0.4);
        let w = max(sd_in(0.035 - abs(hz), fu), sd_in(-dch, fu));
        c = mix(c, white, w); g.y = 0.25 * w * sd_vis(0.004, f);
        let cs = p / 0.012; let hh = sd_h(floor(cs));
        sp = (fract(cs) - 0.5) * 0.012; sr = 0.002 + 0.0015 * fract(hh * 7.0);
        sm = f32(hh < 0.5 && length(u) < 0.74 && hz > 0.12 && dch > 0.15);
      }
      let sa = abs(fract(atan2(sp.x, sp.y) * 0.795775 + 0.5) - 0.5) * 2.0;
      c = mix(c, white, mix(avg, sd_in(sr * mix(1.0, 0.45, sa) - length(sp), f), sd_vis(sr * 2.0, f)) * sm);
      //                  
      let bm = sd_in(bw + pb.x, f); let bu = saturate(-pb.x / bw) * 3.14159; let bv = min(1.0, bw / (f * 1.5));
      c = mix(c, vec3f(0.46, 0.31, 0.09) * (1.0 - 0.2 * (1.0 - sin(bu)) * bv), bm);
      g = mix(g, -pb.yz * cos(bu) * 0.8 * bv, bm);
      if (bm > 0.5) { dir = normalize(pb.yz + vec2f(-pb.z, pb.y) * 0.35); }
      //                                                             
      let wv = sd_n(p / vec2f(0.04, 0.018)) - 0.5;
      g += vec2f(-q.x / h.x * 0.25, wv * 0.3);
      sd_over(c * (1.0 + wv * 0.12), ins);
      sdg += g * fr * ins; sdhard = max(sdhard, ins * 0.6); sdrough = 0.7;
      if (ins > 0.5) { sdlay = 2u; sduv = vec2f(dot(p, dir), dot(p, vec2f(-dir.y, dir.x))); sdax = dir * fr; sdst.z = 0.0; sddk = 1.3; }
    }
  }
  // a few broad, soft folds, one to a cell at most, with calm cloth between
  let vis = sd_vis(0.02, f) * ${F4(D.crease)} * (0.3 + 0.8 * bend) * free * (1.0 - sdstiff);
  let cp = (uv + at.z * 3.1) / vec2f(0.2, 0.13); let cc = floor(cp);
  let h1 = sd_h(cc); let h2 = fract(h1 * 37.0); let h3 = fract(h1 * 91.0);
  if (vis > 0.02 && h1 < 0.5) {
    let dir = normalize(vec2f(1.0, (h2 - 0.5) * 0.6)); let nrm = vec2f(-dir.y, dir.x);
    let fc = fract(cp) - 0.5; let rr = fc * vec2f(0.2, 0.13);
    let X2 = dot(rr, dir); let Y = dot(rr, nrm) - (h3 - 0.5) * 8.0 * X2 * X2;
    let x = X2 / (0.05 + 0.03 * h3); let env = saturate(1.0 - x * x);
    let z = Y / max(0.011, f * 1.5); let e = exp(-z * z); let z2 = (z - 1.8) * 0.7;
    let a = env * env * vis * (0.7 + 0.5 * h2) * (1.0 - smoothstep(0.36, 0.5, max(abs(fc.x), abs(fc.y))));
    sdg += nrm * (2.0 * z * e - 0.7 * z2 * exp(-z2 * z2)) * 0.32 * a; sdcav = max(sdcav, e * a * 0.35);
  }
}

${GLOVE_WGSL}

// Fittings and trim of the suit.
fn sd_fit(role: u32, uv: vec2f, edge: f32, f: f32, E: vec4f) {
  sddk = 0.0;
  let v = sd_vis(0.004, f); let ph = uv.y / 0.004 * 6.2832;
  if (role == 20u) {
    //                                                                                
    sdlay = 5u; sddk = 0.8;
    sdg.y = cos(ph) * 0.3 * v; sdtone = 1.0 + 0.12 * sin(ph) * v;
    if (E.y > 0.0) {
      let c = uv.x - E.x;
      sd_row(uv.y, abs(c) - E.y, vec2f(sign(c), 0), 1.0);
      sdtone *= 1.0 - 0.25 * smoothstep(E.y + 0.002, E.y + 0.005, abs(c));
      let e = vec2f((fract(uv.y / 0.16) - 0.5) * 0.16, c);
      sdcav = E.z * mk_line(abs(abs(e.x) - abs(e.y) * 1.3) * 0.6, 0.0012, f) * step(abs(e.x), 0.016) * step(abs(c), E.y);
    }
  } else if (role == 21u) {
    sddk = 1.0; sd_row(uv.x + uv.y, edge - 0.007, vec2f(0.707, -0.707), 1.0); sdcav = (1.0 - smoothstep(0.0, 0.005, edge)) * 0.6;
  } else if (role == 25u) {
    //                                     
    let fw = f / E.y; let q = uv * 0.5 + 0.5; let asp = vec2f(E.z, 1.0); let tag = E.x > 0.5;
    sdtq = vec4f((q - 0.12) * asp, vec2f(0.78, 0.76) * asp); sdtr = vec4f(select(6.0, 3.0, tag), fw * 0.5, 4.0, 1.0); sdti = vec4f(vec3f(0.03), 0);
    sdc = select(vec3f(0.55, 0.36, 0.04), vec3f(0.42, 0.04, 0.03), tag);
    sdcov = select(0.6 * sd_in(0.06 - abs(q.y - 0.82), fw), sd_in(0.09 - q.x, fw), tag);
    sdtone = 1.0 - 0.3 * sd_in(max(abs(uv.x), abs(uv.y)) - 0.93, fw);
  } else {
    //                                               
    let band = sd_in(uv.x - E.x, f) * sd_in(E.y - uv.x, f);
    sdg.y = cos(ph) * 0.6 * v * band;
    sdtone = 1.0 - band * (0.15 + 0.2 * sin(ph) * v);
    sdc = vec3f(0.04); sdcov = 0.8 * mk_line((fract(uv.y / 0.03) - 0.5) * 0.03, 0.0015, f) * sd_in(0.0025 - abs(uv.x - E.y - 0.0025), f);
  }
}

// One evaluation of print, fine detail and stitching for every surface of the suit.
fn sd_finish(s0: MkSurf, i: MkIn, V: vec3f, Ls: vec3f, T: vec3f, B: vec3f, f: f32, pale: f32, shade: f32) -> MkSurf {
  var s = s0; var g = sdg; var tone = sdtone; var cav = sdcav;
  var col = mix(s.albedo, sdc * shade, sdcov);
  if (sdtr.w > 0.0 && all(sdtq.xy > vec2f(0)) && all(sdtq.xy < sdtq.zw)) {
    let rh = sdtq.w / sdtr.x; let t = sdtq.xy / vec2f(rh * 0.7, rh); let c = floor(t) + sdtr.z; let gq = fract(t);
    let len = 0.5 + 0.5 * sd_h(vec2f(c.y, 3.0));
    let word = mix(0.8, step(0.2, sd_h(vec2f(floor(c.x / 3.0), c.y))), sd_vis(rh * 2.0, sdtr.y));
    let bit = step(0.4, sd_h(floor(t * vec2f(4.0, 6.0)) + sdtr.z)) * step(gq.x, 0.75) * step(abs(gq.y - 0.5), 0.33);
    col = mix(col, sdti.rgb * shade, 0.9 * sdtr.w * mix(0.3, bit, sd_vis(rh * 0.5, sdtr.y)) * word * step(sdtq.x, sdtq.z * len));
  }
  let dk = sddk * (1.0 - smoothstep(0.0012, 0.0022, f));
  if (dk > 0.0) {
    let d = sdx_detail(sduv, f, sdlay) * dk;
    g += sdax * d.x + vec2f(-sdax.y, sdax.x) * d.y;
    tone *= 1.0 + d.z * mix(1.8, 1.3, pale);
    cav += d.w * 0.6;
  }
  //                                                                          
  if (sdst.z > 0.0 && abs(sdst.y) < 0.022) {
    let P = sdpitch;
    var th = mk_line(sdst.y, 0.0007, max(f, 0.0004) * 1.5) * mix(0.7, mk_pulses(sdst.x / P, 0.7, f / P), sd_vis(P * 0.7, f));
    cav += sd_bell(sdst.y, max(0.002, f * 0.8)) * min(1.0, 0.003 / f) * 0.35 * sdst.z;
    let near = sd_vis(P * 0.7, f);
    if (near > 0.0) {
      let r = sdx_stitch(sdst.xy, f, P);
      g += (vec2f(-sdsn.y, sdsn.x) * r.x + sdsn * r.y) * sdst.z * near;
      cav += r.w * sdst.z * near; th = mix(th, r.z, near);
    }
    let thc = mix(col * 1.8 + vec3f(0.035), col * vec3f(0.62, 0.57, 0.48), smoothstep(0.1, 0.3, mk_lum(col)));
    col = mix(col, thc, saturate(th * sdst.z) * mix(0.9, 0.5, smoothstep(0.001, 0.0025, f)));
  }
  g = g / (1.0 + length(g) / 1.2) * ${F4(D.k)} * mix(1.0, 0.7, smoothstep(0.0012, 0.003, f));
  let n1 = normalize(s.n - (T * g.x + B * g.y));
  //                                                                                       
  let Lf = normalize(T * 0.45 + B * 0.8 + i.ng * 0.6 + V * 0.3);
  let dn = n1 - s.n;
  let sl0 = mix(dot(dn, Lf) * ${F4(D.fill)}, dot(dn, Ls) * ${F4(D.sun)}, smoothstep(-0.1, 0.3, dot(i.ng, Ls)));
  let sl = 0.8 * sl0 / sqrt(0.64 + sl0 * sl0);
  s.albedo = min(col * tone * exp2(sl - clamp(cav, -0.3, 1.0) * mix(0.45, 0.6, pale)), vec3f(1.0));
  s.n = n1; s.cavity *= 1.0 - 0.35 * saturate(cav);
  s.rough = mix(s.rough, sdrough, sdhard); s.metal = max(s.metal, sdmet);
  s.sheen *= 1.0 - 0.6 * sdhard; s.f0 = mix(s.f0, 0.035, sdhard);
  sdsh = 1.0 - 0.35 * saturate(sdsh) - 0.15 * saturate(cav);
  return s;
}
`;
  return cache;
}
