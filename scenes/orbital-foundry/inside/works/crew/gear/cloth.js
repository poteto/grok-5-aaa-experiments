// creasing placed by cause, puckering beside seams, broad tonal drift and wear where the suit rubs.

import { sub, len, norm, cross, dot } from './geo.js';
const f = (x) => (+x).toFixed(4);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;
const v4 = (a) => `vec4f(${a.map((x) => String(+(+x).toFixed(4))).join(',')})`;
const TAU = Math.PI * 2;
function rng(seed) {
  let s = seed * 9301 + 49297;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const RT = 0.16,
  RA = 0.066,
  RL = 0.09;
/*                                                                                                    */
function sheet(R, seed) {
  const r = rng(seed),
    L = [],
    j = (k) => (r() - 0.5) * 2 * k;
  const S = {
    r,
    j,
    add(th0, a0, th1, a1, w = 0.008, amp = 1, bow = 0) {
      L.push({
        x0: th0 * R,
        y0: a0,
        x1: th1 * R,
        y1: a1,
        w,
        amp,
        bow,
        lean: (r() < 0.5 ? -1 : 1) * (0.3 + 0.4 * r()),
        strap: !!S.strap,
      });
      return S;
    },
    stack(th, a, n, pitch, half, w, amp = 1, lean = 0) {
      let y = a - (pitch * (n - 1)) / 2;
      for (let i = 0; i < n; i++) {
        const c = n > 1 ? 1 - Math.abs(i - (n - 1) / 2) / n : 1,
          h = half * (0.6 + 0.5 * c) * (0.8 + 0.4 * r()),
          t = th + j(half * 0.35);
        const k = lean + j(0.025) + (i - (n - 1) / 2) * 0.012;
        S.add(
          t - h,
          y - k * h,
          t + h,
          y + k * h,
          w * (0.8 + 0.45 * r()),
          amp * (0.6 + 0.5 * c) * (0.8 + 0.4 * r()),
          j(0.012) + 0.004,
        );
        if (r() < 0.25)
          S.add(
            t + h * 0.2,
            y + k * h * 0.2,
            t + h * 1.05,
            y + k * h + pitch * 0.7 * (r() < 0.5 ? -1 : 1),
            w * 0.7,
            amp * 0.5,
            j(0.006),
          );
        y += pitch * (0.75 + 0.6 * r());
      }
      return S;
    },
    fan(th, a, dir, spread, n, length, w, amp = 1, from = 0.02) {
      for (let i = 0; i < n; i++) {
        const an = dir + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + j(0.15),
          l = length * (0.75 + 0.5 * r()),
          o = from + r() * 0.015;
        const cx = Math.cos(an),
          cy = Math.sin(an);
        S.add(
          th + (cx * o) / R,
          a + cy * o,
          th + (cx * (o + l)) / R,
          a + cy * (o + l),
          w * (0.8 + 0.4 * r()),
          amp * (0.7 + 0.5 * r()),
          j(0.01),
        );
      }
      return S;
    },
    gather(a, sgn, n, length, w, amp = 1, th0 = -Math.PI, th1 = Math.PI) {
      for (let i = 0; i < n; i++) {
        const t = th0 + ((th1 - th0) * (i + 0.15 + 0.7 * r())) / n,
          l = length * (0.8 + 0.8 * r()),
          k = (j(0.35) * l) / R;
        S.add(t, a + sgn * 0.004, t + k, a + sgn * l, w * (0.8 + 0.4 * r()), amp * (0.6 + 0.6 * r()), j(0.004));
      }
      return S;
    },
    L,
  };
  return S;
}
export function clothLayout(SK) {
  const B = SK.BIND,
    M = SK.MARKS || {};
  const armO = B.armL,
    armD = norm(sub(B.foreL, B.armL)),
    armU = norm(cross([0, 0, 1], armD));
  const la = len(sub(B.foreL, B.armL)),
    lf = len(sub(B.handL, B.foreL)),
    lt = len(sub(B.shinL, B.thighL));
  const belt = (M.tether?.[1]?.[1] ?? 1.0) + 0.012,
    umb = M.umbilical?.[1] || [-0.215, 0.86, 0.03];
  const hip = B.thighL,
    knee = B.shinL;
  const bootTop = Math.min(knee[1] - 0.15, (M.soleL?.[1]?.[1] ?? 0) + 0.37);
  return { armO, armD, armU, la, lf, lt, belt, umb, hip, knee, bootTop };
}
function creases(G) {
  const { la, lf, lt, belt, hip, umb, bootTop } = G;
  const T = sheet(RT, 11),
    up = Math.PI / 2,
    bt = belt + 0.02;
  for (const s of [1, -1]) {
    const pit = s * 1.25;
    T.fan(pit, 1.34, s > 0 ? Math.PI + 0.6 : -0.6, 0.5, 3, 0.16, 0.01, 1.0, 0.02);
    T.fan(s * 1.9, 1.34, s > 0 ? -0.6 : Math.PI + 0.6, 0.5, 2, 0.14, 0.01, 0.8, 0.03);
    T.fan(s * 0.15, bt, up - s * 0.9, 0.4, 2, 0.12, 0.008, 0.7, 0.01);
    T.stack(s * 1.5, 1.15 + s * 0.01, 3, 0.04, 0.32, 0.01, 0.8);
    T.add(s * 0.55, 1.47, s * 0.95, 1.4 + T.j(0.02), 0.01, 0.6, 0.01);
  }
  T.stack(0.1, 1.19, 2, 0.055, 0.5, 0.011, 0.75, 0.02);
  T.stack(Math.PI - 0.1, 1.13, 2, 0.06, 0.6, 0.012, 0.8, -0.02);
  T.add(-0.45, 1.27, 0.1, 1.295, 0.011, 0.55, 0.015);
  T.add(2.7, 1.27, 3.3, 1.25, 0.012, 0.5, -0.01);
  T.gather(bt, 1, 9, 0.055, 0.006, 0.55);
  const arm = (seed) => {
    const A = sheet(RA, seed),
      E = la + lf,
      band = la * 0.52,
      ctl = la + lf * 0.42,
      cuff = E - 0.085;
    A.stack(0.1, la, 4, 0.032, 1.25, 0.008, 1.1);
    A.stack(0.3, 0.07, 2, 0.03, 0.8, 0.008, 0.7, 0.03);
    A.stack(-1.6, 0.08, 2, 0.03, 0.9, 0.008, 0.8);
    A.stack(0.6, band + 0.04, 2, 0.022, 0.9, 0.006, 0.7, 0.02);
    A.stack(-0.2, ctl - 0.035, 1, 0.02, 1.0, 0.007, 0.7, -0.03);
    A.stack(0.5, cuff - 0.03, 2, 0.022, 1.2, 0.006, 0.9);
    A.add(-0.6, la + 0.05, 0.9, la + 0.085, 0.008, 0.6, 0.006);
    A.gather(cuff, -1, 4, 0.035, 0.006, 0.5);
    return A;
  };
  const leg = (seed, right) => {
    const L = sheet(RL, seed),
      strap = 0.215,
      top = hip[1] - bootTop;
    L.add(1.0 + L.j(0.15), 0.04, -0.8, 0.12 + L.j(0.01), 0.011, 0.9, 0.012);
    L.add(0.6 + L.j(0.15), 0.1 + L.j(0.01), -0.6, 0.15, 0.009, 0.65, -0.008);
    L.add(1.3, 0.11, 0.3 + L.j(0.2), 0.165, 0.009, 0.5, 0.01);
    L.stack(Math.PI, 0.1, 2, 0.04, 0.8, 0.011, 0.8);
    L.strap = true;
    L.gather(strap - 0.012, -1, 5, 0.045, 0.007, 0.5);
    L.gather(strap + 0.012, 1, 5, 0.05, 0.007, 0.6);
    L.strap = false;
    L.stack(0.3, strap + 0.07, 1, 0.03, 0.7, 0.01, 0.6, 0.03);
    L.stack(Math.PI, lt, 4, 0.036, 1.1, 0.01, 1.1);
    L.stack(1.5, lt + 0.01, 2, 0.04, 0.35, 0.008, 0.7);
    L.stack(-1.5, lt - 0.01, 2, 0.04, 0.35, 0.008, 0.7);
    L.stack(0.2, top - 0.025, 2, 0.022, 1.1, 0.007, 0.9);
    L.stack(Math.PI + 0.3, top - 0.03, 1, 0.02, 1.0, 0.007, 0.7);
    if (right) {
      const a = hip[1] - umb[1],
        t = Math.atan2(Math.abs(umb[0]) - hip[0], umb[2]);
      L.fan(t - 0.55, a, Math.PI - 0.3, 1.3, 4, 0.09, 0.008, 1.0, 0.01);
      L.fan(t + 0.55, a, 0.3, 1.2, 3, 0.08, 0.008, 0.9, 0.01);
    }
    return L;
  };
  return [T, arm(21), arm(22), leg(31, false), leg(32, true)];
}
export function clothWgsl(SK, O = {}) {
  const G = clothLayout(SK),
    sets = creases(G);
  const K = {
    crease: 1,
    fine: 1,
    seam: 1,
    wear: 1,
    tone: 1,
    shade: 1,
    depth: 1,
    hold: 0.32,
    layered: 0.75,
    layeredLegs: 0.6,
    layeredFine: 0.6,
    ...O,
  };
  const rows = [],
    ranges = [];
  let n = 0;
  for (const S of sets) {
    const L = S.L.filter((c) => !c.strap);
    ranges.push([n, L.length]);
    n += L.length;
    for (const c of L) rows.push(v4([c.x0, c.y0, c.x1, c.y1]), v4([c.w, c.strap ? -c.amp : c.amp, c.bow, c.lean]));
  }
  const { la, lf, lt, belt, hip, knee, umb, bootTop } = G;
  return /* wgsl */ `
const gc_C = array<vec4f, ${rows.length}>(${rows.join(',')});
const gc_S = array<vec2i, 5>(${ranges.map(([a, b]) => `vec2i(${a},${b})`).join(',')});
const gc_AO = ${v3(G.armO)};
const gc_AD = ${v3(G.armD)};
const gc_AU = ${v3(G.armU)};

fn gc_h(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn gc_n(p: vec2f) -> vec3f { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u); let dw = 6.0 * u * (1.0 - u);
  let a = gc_h(i); let b = gc_h(i + vec2f(1, 0)); let c = gc_h(i + vec2f(0, 1)); let d = gc_h(i + vec2f(1, 1)); let k = a - b - c + d;
  return vec3f(a + (b - a) * w.x + (c - a) * w.y + k * w.x * w.y, dw * (vec2f(b - a, c - a) + k * w.yx)); }
fn gc_vis(size: f32, f: f32) -> f32 { return 1.0 - smoothstep(0.25, 0.7, f / size); }
fn gc_ln(x: f32, w: f32, f: f32) -> f32 { let e = max(f, 2e-4); let ww = max(w, e * 0.5); return (1.0 - smoothstep(ww - e * 0.5, ww + e * 0.5, abs(x))) * (w / ww); }
fn gc_g(x: f32, c: f32, w: f32) -> f32 { let d = (x - c) / w; return exp(-d * d); }

//                                                                                                        
fn gc_prof(x: f32, lean: f32) -> vec2f {
  //                                                                                           
  let k = select(1.0, 2.6, x * (lean + 1e-3) > 0.0);
  let v = exp(-x * x * k * 0.8);
  let a = x - 2.0; let b = x + 2.0;
  let ra = exp(-a * a * 0.35) * 0.6 * (1.0 + lean); let rb = exp(-b * b * 0.35) * 0.6 * (1.0 - lean);
  return vec2f(ra + rb - v, 1.6 * k * x * v - 0.7 * a * ra - 0.7 * b * rb);
}
//                                                                                                       
var<private> gc_sun: f32;
const gc_HAS = false;
// Set when crew lays its own folds over these, and when crew's body has no thigh straps.
const gc_LAYERED = false;
const gc_BARE = false;

//                                                                              
fn gc_crease(q: vec2f, A: vec4f, P: vec4f, per: f32, f: f32) -> vec3f {
  var d = q - A.xy; d.x -= per * round((d.x - (A.z - A.x) * 0.5) / per);
  let ab = A.zw - A.xy; let L = max(length(ab), 1e-4); let t = ab / L; let nr = vec2f(-t.y, t.x);
  let u = dot(d, t) / L;
  if (u <= 0.0 || u >= 1.0) { return vec3f(0.0); }
  let e = sin(u * 3.14159); let env = sqrt(e) * smoothstep(0.0, 0.5, e);
  let w0 = P.x * 1.45; let w = max(w0 * (0.4 + 0.6 * e), f * 1.0);
  let off = dot(d, nr) - P.z * 4.0 * u * (1.0 - u);
  let x = off / w;
  if (abs(x) > 5.0) { return vec3f(0.0); }
  let pr = gc_prof(x, P.w);
  let k = P.y * env * min(1.0, w0 / w * 1.2);
  //                               
  let sl = P.z * 4.0 * (1.0 - 2.0 * u) / L;
  let g = (nr - t * sl) * pr.y * k;
  return vec3f(pr.x * k, g);
}

//                                                                          
fn gc_fine(q: vec2f, cell: vec2f, dens: f32, f: f32, seed: f32) -> vec3f {
  var o = vec3f(0.0);
  let c0 = floor(q / cell);
  let cnt = select(9, 0, f > 50.0);
  for (var ij = 0; ij < cnt; ij++) { { let i = ij % 3 - 1; let j = ij / 3 - 1;
    let c = c0 + vec2f(f32(i), f32(j));
    let h = gc_h(c + seed);
    if (h > dens) { continue; }
    let h2 = gc_h(c + seed + 17.3); let h3 = gc_h(c + seed + 41.7);
    let ctr = (c + vec2f(0.2 + 0.6 * h2, 0.2 + 0.6 * h3)) * cell;
    let an = (fract(h * 13.7 + h2 * 3.1) - 0.5) * 0.9;
    let dir = vec2f(cos(an), sin(an)) * cell.x * (0.5 + 0.5 * h3);
    let w = 0.004 + 0.003 * h2;
    o += gc_crease(q, vec4f(ctr - dir, ctr + dir), vec4f(w, 0.5 + 0.6 * fract(h3 * 7.1), (h2 - 0.5) * 0.012, (h - 0.5)), 1e4, f);
  } }
  return o;
}

fn gearCloth(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0;
  let pat = i32(x.extra.x + 0.5); let p = max(x.extra.y, 2e-4); let K = x.extra.z; let onBody = x.extra.w > 0.5;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 2e-5, 1.0);
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + vec3f(1e-6));
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  var uv = i.uv; if ((i.flags & 1u) != 0u) { uv = vec2f(dot(i.pos, T), dot(i.pos, B)); }
  var g = vec2f(0.0); var c = 1.0; var r = 0.0; var cav = 1.0; var sheen = s0.sheen;
  let lum = dot(s0.albedo, vec3f(0.3, 0.6, 0.1));
  let pale = smoothstep(0.15, 0.4, lum);
  gc_sun = 0.0;

  //                                                      
  switch pat {
    case 0: { //                                             
      let v = gc_vis(p, f);
      if (v > 0.0) { let w = uv / p * 6.2832; let ch = sin(w.x) * sin(w.y); g += vec2f(cos(w.x), cos(w.y)) * 0.12 * v; c *= 1.0 + 0.05 * ch * v; }
      let rp = 0.006; let v2 = gc_vis(rp * 0.5, f);
      if (v2 > 0.0) { let q = (fract(uv / rp) - 0.5) * rp; let ln = max(gc_ln(q.x, 0.0004, f), gc_ln(q.y, 0.0004, f)); c *= 1.0 - 0.05 * ln * v2; }
      r += 0.03 * (1.0 - v);
    }
    case 1: { //                                         
      let v = gc_vis(p * 0.6, f);
      let d = vec2f(uv.x + uv.y, uv.x - uv.y) * 0.7071 / p;
      let q = fract(d) - 0.5; let e = abs(q) * 2.0;
      let ln = smoothstep(0.6, 1.0, max(e.x, e.y));
      let sl = -q * 0.22 * v;
      g += vec2f(sl.x + sl.y, sl.x - sl.y) * 0.6;
      c *= mix(1.04, 0.97 + 0.3 * ln, v);
      r += mix(0.0, -0.04 * ln, v);
    }
    case 2: { //         
      let v = gc_vis(p, f); let w = uv / p * 6.2832;
      let st = sin(w.y + abs(fract(w.x / 6.2832) - 0.5) * 3.0);
      g += vec2f(-cos(w.x) * 0.25, cos(w.y) * 0.08) * v; c *= 1.0 + (0.1 * sin(w.x) + 0.06 * st) * v;
    }
    case 3: { //                                
      let v = gc_vis(p, f); let w = uv / p;
      let tw = sin((w.y + abs(fract(w.x / 8.0) - 0.5) * 4.0) * 3.14159);
      g += vec2f(0.1 * cos(w.x * 6.2832), 0.25 * tw) * v;
      c *= 1.0 + 0.14 * tw * v + 0.1 * (gc_n(vec2f(uv.x * 300.0, uv.y * 12.0)).x - 0.5);
      let fuzz = gc_n(uv * vec2f(60.0, 25.0)).x;
      c *= 0.94 + 0.14 * fuzz; r += (fuzz - 0.5) * 0.08;
    }
    case 4: { //               
      let n1 = gc_n(uv / p); let v = gc_vis(p, f);
      g += n1.yz * 0.3 * v; c *= 0.8 + 0.4 * mix(0.5, n1.x, v);
    }
    case 5: { let n1 = gc_n(uv / p); let v = gc_vis(p, f); g += n1.yz * 0.3 * v; r += (n1.x - 0.5) * 0.1; }
    default: {}
  }

  var N3 = T * g.x + B * g.y;
  var col = s0.albedo;

  if (pat <= 2) {
    //                          
    let P = i.pos; let sg = select(-1.0, 1.0, P.x >= 0.0);
    let M = vec3f(abs(P.x), P.y, P.z);
    var q = uv; var ex = T; var ey = B; var rg0 = -1; var R = 0.1; var th = 0.0; var a = 0.0;
    if (onBody) {
      let qa = M - gc_AO; let aa = dot(qa, gc_AD); let ua = dot(qa, gc_AU);
      let mir = vec3f(sg, 1.0, 1.0);
      if (aa > 0.0 && aa < ${f(la + lf + 0.1)} && length(vec2f(ua, qa.z)) < 0.12 && M.x > ${f(G.armO[0] - 0.03)}) {
        rg0 = select(2, 1, sg > 0.0); R = ${f(RA)}; a = aa; th = atan2(ua, qa.z);
        ex = (gc_AU * cos(th) - vec3f(0, 0, sin(th))) * mir; ey = gc_AD * mir;
      } else if (P.y < ${f(hip[1] + 0.005)}) {
        rg0 = select(4, 3, sg > 0.0); R = ${f(RL)}; a = ${f(hip[1])} - P.y;
        let cx = mix(${f(hip[0])}, ${f(knee[0])}, saturate(a / ${f(lt)})) + 0.006;
        th = atan2(M.x - cx, P.z - 0.005);
        ex = vec3f(cos(th) * sg, 0.0, -sin(th)); ey = vec3f(0, -1, 0);
      } else {
        rg0 = 0; R = ${f(RT)}; a = P.y; th = atan2(P.x, P.z);
        ex = vec3f(cos(th), 0.0, -sin(th)); ey = vec3f(0, 1, 0);
      }
      q = vec2f(th * R, a);
    }
    let seed = f32(rg0 + 1) * 7.31 + f32(pat) * 3.17;   //                                                        
    let edge = select(1.0, i.edge, onBody);
    let nearSeam = 1.0 - smoothstep(0.004, 0.035, edge);
    let stiff = smoothstep(0.0, 0.012, edge);           //                          
    let soft = select(1.0, 0.75, pat == 1) * select(1.0, 0.8, pat == 2);

    //                             
    let broad = gc_n(q * 5.0 + seed);
    let mid = gc_n(q * 16.0 + seed + 3.0);
    c *= 1.0 + ((broad.x - 0.5) * 0.12 + (mid.x - 0.5) * 0.05) * ${f(K.tone)};
    r += (broad.x - 0.5) * 0.06;

    var H = vec3f(0.0);
    var busy = 0.25; var rub = 0.0;
    if (rg0 >= 0) {
      let rg = gc_S[rg0]; let per = R * 6.2831853;
      let wob = (gc_n(q * 22.0 + seed).x - 0.5) * 0.008;
      let qw = q + vec2f(wob, wob * 0.7);
      for (var k = 0; k < rg.y; k++) {
        let A = gc_C[(rg.x + k) * 2];
        if (abs(qw.y - (A.y + A.w) * 0.5) > abs(A.w - A.y) * 0.5 + 0.1) { continue; }
        let C = gc_C[(rg.x + k) * 2 + 1];
        H += gc_crease(qw, A, C, per, f);
      }
      H *= ${f(K.crease)};
      if (gc_LAYERED) { H *= select(${f(K.layered)}, ${f(K.layeredLegs)}, rg0 >= 3); }
      let fr = cos(th); let ot = sin(th);
      if (rg0 == 0) {
        busy = 0.15 + 0.6 * gc_g(a, ${f(belt + 0.13)}, 0.09) + 0.5 * gc_g(a, 1.32, 0.06) * smoothstep(0.5, 1.0, abs(ot));
        rub = gc_g(a, ${f(belt + 0.03)}, 0.03) * 0.7 + gc_g(a, ${f(belt + 0.06)}, 0.06) * smoothstep(0.85, 1.0, fr) + gc_g(a, 1.2, 0.1) * smoothstep(0.3, 0.9, fr) * 0.35;
      } else if (rg0 <= 2) {
        busy = 0.2 + 0.7 * gc_g(a, ${f(la)}, 0.08) + 0.5 * gc_g(a, ${f(la + lf - 0.11)}, 0.04) + 0.4 * gc_g(a, 0.07, 0.05);
        rub = gc_g(a, ${f(la)}, 0.06) * smoothstep(0.2, -0.8, fr) + smoothstep(${f(la + lf - 0.2)}, ${f(la + lf - 0.08)}, a) * 0.9 + gc_g(a, ${f(la * 0.52)}, 0.03) * 0.4;
      } else {
        busy = 0.2 + 0.6 * gc_g(a, 0.1, 0.07) + 0.6 * gc_g(a, ${f(lt)}, 0.08) * (1.0 - saturate(fr * 1.5)) + 0.5 * gc_g(a, ${f(hip[1] - bootTop)}, 0.05);
        rub = gc_g(a, ${f(lt + 0.01)}, 0.07) * smoothstep(0.3, 0.9, fr) + gc_g(a, ${f(hip[1] - bootTop)}, 0.04) * 0.6 + select(gc_g(a, 0.215, 0.03) * 0.4, 0.0, gc_BARE);
        if (rg0 == 4) { rub += (1.0 - smoothstep(0.08, 0.16, distance(P, ${v3(umb)}))) * 0.8; }
      }
    } else { busy = 0.5; }

    //                                                               
    let fv = gc_vis(0.012, f);
    if (fv > 0.0) {
      let clump = smoothstep(0.35, 0.7, gc_n(q * 9.0 + seed + 11.0).x);
      let dens = saturate(busy * (0.1 + 0.9 * clump) + nearSeam * 0.4 * ${f(K.seam)}) * 0.55;
      H += gc_fine(q, vec2f(0.06, 0.035), dens, f, seed) * 0.35 * fv * ${f(K.fine)} * select(1.0, ${f(K.layeredFine)}, gc_LAYERED && rg0 >= 0);
    }
    //                               
    if (nearSeam > 0.0) {
      let pk = gc_n(q * vec2f(70.0, 70.0) + seed + 5.0);
      let pv = gc_vis(0.008, f) * nearSeam * ${f(K.seam)};
      H += vec3f((pk.x - 0.5) * 0.5, pk.yz * 0.25) * pv;
      //                                                  
      let ridge = gc_g(edge, 0.006, 0.003);
      c *= 1.0 - (0.10 * gc_g(edge, 0.0115, max(0.002, f * 0.6)) + 0.14 * gc_ln(edge - 0.0025, 0.002, f)) * ${f(K.seam)} * mix(0.6, 1.0, pale);
      c *= 1.0 + 0.10 * ridge * (1.0 - pale);
      cav *= 1.0 - 0.25 * gc_g(edge, 0.0, 0.006);
    }
    H *= soft * mix(0.4, 1.0, stiff);
    H.x = clamp(H.x, -1.2, 1.2);

    //                                               
    let sl = gc_n(q * vec2f(7.0, 11.0) + seed + 31.0);
    H += vec3f(0.0, sl.yz * vec2f(0.16, 0.24)) * ${f(K.crease)};
    let depth = 0.55 * ${f(K.depth)};
    let gq = clamp(H.yz * depth, vec2f(-1.5), vec2f(1.5));
    let g3 = ex * gq.x + ey * gq.y;
    let gt = g3 - i.ng * dot(g3, i.ng);
    N3 -= gt;
    let valley = saturate(-H.x); let roll = saturate(H.x * 1.5);
    cav *= 1.0 - 0.4 * valley;
    sheen *= 1.0 - 0.5 * valley;
    //                                                                                                 
    //                                                                                     
    let Ls = normalize(transpose(x.toWorld) * OF.sun.xyz);
    let nl0 = dot(i.ng, Ls); let nl1 = dot(normalize(i.ng - gt), Ls);
    let turn = max(nl0 - nl1, 0.0);
    let micro = min(saturate((valley * valley * 0.25 + turn * 1.4) * ${f(K.shade)}), 0.5);
    let hold = ${f(K.hold)} * pale;
    c *= 1.0 + (roll * 0.16 * (1.0 - pale) - valley * 0.07) * ${f(K.shade)};
    if (gc_HAS) { gc_sun = saturate(1.0 - (1.0 - hold) * (1.0 - micro)) * K; }
    else { c *= (1.0 - micro * 0.6) * (1.0 - ${f(K.hold)} * 0.6 * pale); }

    // wear where the suit rubs, in broken patches
    if (rub > 0.02) {
      let br = gc_n(q * vec2f(28.0, 40.0) + seed + 23.0).x * 0.65 + gc_n(q * 110.0 + seed).x * 0.35;
      let wr = smoothstep(0.55, 0.8, br * 0.75 + rub * 0.4) * saturate(rub) * ${f(K.wear)};
      col = mix(col, mix(col * 1.7 + vec3f(0.012), col * vec3f(0.80, 0.78, 0.75), pale), wr * 0.8);
      r += 0.05 * wr; sheen *= 1.0 + 0.4 * wr;
    }
  }
  s.albedo = col * mix(1.0, c, K);
  s.rough = clamp(s0.rough + r * K, 0.05, 1.0);
  s.cavity = s0.cavity * mix(1.0, cav, K);
  s.sheen = saturate(sheen);
  s.n = normalize(s0.n + N3 * K);
  return s;
}
`.replace(/\bgc_/g, 'gearCloth_');
}
