import { INST } from './bole-inst.js';
import { TOPV } from './bole-util.js';

const keys = Object.keys(INST).map(Number),
  flat = [],
  ranges = [];
for (const k of keys) {
  ranges.push(`case ${k}: { r = vec2u(${flat.length}u, ${INST[k].length}u); }`);
  flat.push(...INST[k]);
}

export const FN = /* wgsl */ `
var<private> boOn: bool = false;
var<private> boW: f32 = 0.0;
var<private> boCls: u32 = 0u;
var<private> boSub: f32 = 0.0;
var<private> boN0: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> boNg: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> boP: vec3f = vec3f(0.0);
var<private> boKick: f32 = 1.0;
var<private> boVis: f32 = 1.0;
var<private> boTrans: f32 = 0.0;
var<private> boCm: f32 = 0.0;
var<private> boRa: f32 = 0.5;
var<private> boRel: f32 = 0.0;
// the side of a trunk that faces the wind in the long-lens shots
const BO_WIND = vec3f(-0.929, 0.0, 0.370);
const BO_I = array<u32, ${flat.length}>(${flat.map((i) => i + 'u').join(',')});
//BOFN
fn boK(v: f32) -> f32 { return select(max(v, 0.0), 1.0, v == 0.0); }
var<private> boIrr: f32 = 1.0;
var<private> boOwn: vec3f = vec3f(1.0);
fn boH(c: vec2f, cols: f32, s: f32) -> vec3f { return hash33(vec3f(c.x - cols * floor(c.x / cols), c.y, s)); }
// periodic noise round the stem: u in turns, f cells per turn, y in cells
fn boN(u: f32, f: f32, y: f32, s: f32) -> f32 {
  let x = u * f; let i = floor(x); let j = floor(y); var t = vec2f(x - i, y - j); t = t * t * (3.0 - 2.0 * t);
  let a = i - f * floor(i / f); let b = (i + 1.0) - f * floor((i + 1.0) / f);
  let o = vec2f(s * 17.0, s * 5.0);
  return mix(mix(hash12(vec2f(a, j) + o), hash12(vec2f(b, j) + o), t.x), mix(hash12(vec2f(a, j + 1.0) + o), hash12(vec2f(b, j + 1.0) + o), t.x), t.y);
}
struct BoBark { col: vec3f, dark: f32, tilt: vec2f, occ: f32 };

// The marks of peelBark at the same mean density, with uneven spacing, length and darkness,
// busier and cleaner stretches, and a habit of its own for every tree.
fn boBark(uv: vec2f, circ: f32, sd: f32, px: f32, age: f32) -> BoBark {
  var o: BoBark; o.col = vec3f(1.0); o.dark = 0.0; o.tilt = vec2f(0.0); o.occ = 1.0;
  let e = max(px, 0.002);
  let s = floor(sd * 997.0);
  let I = boIrr;
  let hb = hash33(vec3f(s, 7.0, 1.0));
  let f1 = max(1.0, round(circ / 0.5));
  let z0 = boN(0.3, 1.0, uv.y / 0.75, s + 41.0);
  let z1 = boN(uv.x, f1, uv.y / 0.5, s + 43.0);
  let z2 = boN(0.7, 1.0, uv.y / 0.6, s + 47.0);
  // 0 clean .. 1 busy
  let busy = smoothstep(0.27, 0.68, z0 * 0.55 + z1 * 0.45);
  let rag = (nz(vec2f(uv.x * 3.0 + sd, uv.y * 1.7)).r - 0.5) * 0.03 + (nz(vec2f(uv.x * 9.0, uv.y * 6.0 + sd)).g - 0.5) * 0.012;
  // rows drift apart and together along the stem
  let wy = uv.y + I * ((z2 - 0.5) * 0.22 + (z1 - 0.5) * 0.04);

  // sheets
  let cols = max(2.0, round(circ / 0.28)); let cw = circ / cols; let ch = 0.11;
  let q = vec2f(uv.x * cols, wy / ch);
  let ci = floor(q);
  var top = -1.0;
  let sheetK = mix(1.0, 0.6 + 0.8 * smoothstep(0.3, 0.7, z1 * 0.5 + z2 * 0.5), saturate(I));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = ci + vec2f(f32(i), f32(j));
    let h = boH(c, cols, s); let h2 = boH(c, cols, s + 31.0);
    if (fract(h.x * 9.17 + h2.z * 3.3) > sheetK) { continue; }
    let d = (q - c - 0.15 - 0.7 * h.xy) * vec2f(cw, ch);
    let hw = cw * (0.45 + 0.5 * h.z);
    let hh = ch * mix(0.3 + 0.45 * h2.x, 0.25 + 0.85 * h2.x * h2.x, saturate(I));
    let ax = d.x / hw;
    if (abs(ax) > 1.0) { continue; }
    let taper = sqrt(max(1.0 - ax * ax, 0.0));
    let dy = d.y + rag + d.x * (h2.y - 0.5) * 0.25;
    let inside = hh * (0.35 + 0.65 * taper) - abs(dy);
    let m = smoothstep(-e, e, min(inside, (1.0 - abs(ax)) * hw));
    let under = -dy - hh * (0.35 + 0.65 * taper);
    let shd = (1.0 - smoothstep(0.0, 0.02 + e, under)) * step(-e, under) * taper * step(0.45, h2.z);
    o.occ = min(o.occ, 1.0 - 0.35 * shd);
    if (m > 0.0 && h2.y > top) {
      top = h2.y;
      var col = vec3f(1.0) * (0.86 + 0.28 * h.z);
      if (h2.z > 0.75) { col = mix(vec3f(1.05, 0.74, 0.56), vec3f(0.98, 0.82, 0.70), h.x); }
      else if (h2.z < 0.22) { col = vec3f(0.72, 0.72, 0.75); }
      let lip = (1.0 - smoothstep(0.0, 0.018 + e, inside)) * step(dy, 0.0) * step(0.45, h2.z);
      o.col = mix(o.col, col * (1.0 + 0.15 * lip), m);
      o.tilt = mix(o.tilt, vec2f((h.x - 0.5) * 0.25, -0.6 * lip + (h.y - 0.5) * 0.2), m);
    }
  } }
  o.col *= boOwn;

  // lenticel bars
  let c2 = max(3.0, round(circ / 0.16)); let w2 = circ / c2; let k2 = mix(0.07, 0.06, saturate(I));
  let q2 = vec2f(uv.x * c2, wy / k2); let b2 = floor(q2);
  let dens = (0.55 + 0.3 * age) * mix(1.0, (0.45 + 0.95 * busy) * (0.88 + 0.24 * hb.x), I);
  let co = mix(1.0, 0.85 + 0.3 * hb.y, I);
  for (var j = -1; j <= 1; j++) {
    let row = b2.y + f32(j);
    let rh = hash33(vec3f(row, s, 3.0));
    let qx = q2.x + rh.x * saturate(I); let cx = floor(qx);
    let rd = dens * mix(1.0, 0.55 + 0.9 * rh.y, I);
    for (var i = -1; i <= 1; i++) {
      let c = vec2f(cx + f32(i), row);
      let h = boH(c, c2, s + 7.0);
      if (h.z > rd) { continue; }
      let d = (vec2f(qx, q2.y) - c - h.xy) * vec2f(w2, k2);
      let r1 = fract(h.z * 13.7); let r2 = fract(h.x * 17.3); let r3 = fract(h.y * 7.1);
      let len = min(mix(0.035 + 0.09 * r1, (0.025 + 0.15 * r1 * r1) * co, saturate(I)), w2 * 0.95);
      let ax = abs(d.x) / len;
      if (ax > 1.0) { continue; }
      let th = mix(0.007 + 0.013 * r2, (0.007 + 0.028 * r2 * r2) * co, saturate(I)) * (1.0 - ax * ax);
      let dy = d.y + rag * 0.3 + d.x * (rh.z - 0.5) * 0.12 * I;
      let w = max(th, e * 0.7);
      let dk = mix(0.55 + 0.45 * r3, 0.3 + 0.7 * smoothstep(0.0, 0.6, r3), saturate(I));
      o.dark = max(o.dark, (1.0 - smoothstep(w - e, w + e, abs(dy))) * saturate(th / w) * dk);
    }
  }
  // branch scars: dark chevrons
  let c3 = max(1.0, round(circ / 0.45)); let w3 = circ / c3; let k3 = 0.55;
  let q3 = vec2f(uv.x * c3, (uv.y + I * (z2 - 0.5) * 0.3) / k3); let b3 = floor(q3);
  let ck = (0.5 + 0.4 * age) * mix(1.0, 0.85 + 0.4 * hb.z, I);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b3 + vec2f(f32(i), f32(j));
    let h = boH(c, c3, s + 19.0);
    if (h.z > ck) { continue; }
    let d = (q3 - c - 0.2 - 0.6 * h.xy) * vec2f(w3, k3);
    let r1 = fract(h.z * 9.3); let r2 = fract(h.x * 5.7 + h.z); let r3 = fract(h.y * 8.3 + h.x);
    let side = mix(1.0, select(0.8 + 0.4 * r2, 1.2 - 0.4 * r2, d.x > 0.0), I);
    let sz = min(mix(0.12 + 0.12 * r1, 0.09 + 0.15 * r1, I), w3 * 0.7) * side;
    let ax = abs(d.x) / sz;
    if (ax > 1.0) { continue; }
    let dy = d.y + sz * mix(0.75, 0.55 + 0.4 * r3, I) * ax + rag * 1.5;
    let th = sz * mix(0.4, 0.32 + 0.16 * r2, I) * (1.0 - ax) * (1.0 - 0.3 * ax);
    let w = max(th, e * 0.7);
    o.dark = max(o.dark, (1.0 - smoothstep(w - e, w + e, abs(dy))) * saturate(th / w + 0.2));
  } }
  return o;
}

// Short broken fissures that climb from the foot, different on every tree.
fn boClimb(uv: vec2f, circ: f32, sd: f32, px: f32, hgt: f32, r0: f32) -> f32 {
  let s = floor(sd * 997.0);
  let hb = hash33(vec3f(s, 3.0, 9.0));
  let H = clamp((r0 - 0.03) * 10.0, 0.25, 1.2) * (0.4 + 0.9 * hb.x);
  if (hgt > H * 1.5) { return 0.0; }
  let e = max(px, 0.003);
  let cols = max(5.0, round(circ / 0.07)); let cw = circ / cols;
  let wob = (nz(vec2f(uv.x * 2.0 + sd, uv.y * 1.3)).g - 0.5) * 0.7;
  let x = uv.x * cols + wob; let ci = floor(x);
  let flank = 0.5 + 0.5 * cos(uv.x * TAU + hb.y * TAU);
  var m = 0.0;
  for (var i = -1; i <= 1; i++) {
    let c = ci + f32(i); let h = boH(vec2f(c, 1.0), cols, s + 67.0);
    let top = H * (0.4 + 0.9 * h.y * h.y) * (0.7 + 0.45 * flank);
    let t = 1.0 - hgt / top; if (t <= 0.0) { continue; }
    // each fissure is a chain of short runs, every run set off sideways
    let seg = 0.16 + 0.14 * h.x; let sy = hgt / seg + h.z * 7.0; let si = floor(sy); let sf = sy - si;
    let g = boH(vec2f(c, si), cols, s + 73.0);
    let keep = smoothstep(0.0, 0.15, g.z + t * 0.9 - 0.35);
    let dx = (x - c - 0.25 - 0.5 * h.x - (g.x - 0.5) * 0.45 - (sf - 0.5) * (g.y - 0.5) * 0.5) * cw;
    let ends = mix(smoothstep(0.0, 0.3, sf) * smoothstep(1.0, 0.65, sf), 1.0, smoothstep(0.55, 0.9, t));
    let w = cw * (0.2 + 0.4 * h.z) * pow(min(t, 1.0), 0.9) * keep * ends * (0.7 + 0.6 * g.y);
    m = max(m, (1.0 - smoothstep(w - e, w + e, abs(dx))) * smoothstep(0.0, e, w));
  }
  return m;
}
//BOEND
// cos, sin of this instance's turn; z = 1 when found
fn boTurn(c: vec4f) -> vec3f {
  var r = vec2u(0u);
  switch i32(c.w + 0.5) { ${ranges.join(' ')} default: {} }
  let n = arrayLength(&insts);
  for (var k = 0u; k < r.y; k++) {
    let id = BO_I[r.x + k];
    if (id < n) { let I = insts[id]; if (I.c.x == c.x && I.c.w == c.w) { return vec3f(I.b.xy, 1.0); } }
  }
  return vec3f(1.0, 0.0, 0.0);
}
`;

const BARK = `var pl = BoBark(vec3f(1.0), 0.0, vec2f(0.0), 1.0);
        if (boOn && boW > 0.0) { pl = boBark(i.uv, circ, sd, px, age); pl.dark *= boK(U.ly.y) * (1.0 - 0.4 * boRel); pl.tilt *= 1.0 - 0.7 * boRel;
          if (boW < 1.0) { let o = peelBark(i.uv, circ, sd, px, age); pl = BoBark(mix(o.col, pl.col, boW), mix(o.dark, pl.dark, boW), mix(o.tilt, pl.tilt, boW), mix(o.occ, pl.occ, boW)); } }
        else { let o = peelBark(i.uv, circ, sd, px, age); pl = BoBark(o.col, o.dark, o.tilt, o.occ); }`;
const CRUST = `if (boOn) {
      tn *= 1.0 - 0.6 * boRel;
      let mm = smoothstep(0.5 - aa - 0.1, 0.5 + aa + 0.1, i.m0.w + (rA.a - 0.5) * 0.4 * (1.0 - abs(i.m0.w * 2.0 - 1.0)));
      var bm = mm;
      if (boCls == 0u && bm < 0.99 && hgt < 3.2) { bm = max(bm, boClimb(i.uv, circ, sd, px, hgt, r0) * saturate(boK(U.ly.y))); }
      cm = mix(cm, bm, boW); boCm = cm; boRa = rA.a;
    }`;

export const BODY = /* wgsl */ `
  if (boOn && boW > 0.0 && boCls != 7u) {
    let K = boK(U.lx.z); let Ks = boK(U.lx.w) * K; let Kf = boK(U.ly.x) * K;
    let cls = boCls; let sub = boSub;
    let L = frame.sunDir.xyz;
    let W = boW;
    let far = smoothstep(0.012, 0.03, px);
    // broad frame of the stem
    let tr = boTurn(i.c);
    let th = i.uv.x * TAU;
    let flat0 = normalize(vec3f(ng.x, 0.0, ng.z) + vec3f(1e-4, 0.0, 0.0));
    var n0 = flat0;
    if (tr.z > 0.5) { let lx = cos(th); let lz = sin(th); n0 = vec3f(tr.x * lx - tr.y * lz, 0.0, tr.y * lx + tr.x * lz); }
    let t0 = vec3f(-n0.z, 0.0, n0.x);
    let occ = boM.x; let mask = boM.w;
    var gn = ng;
    // how much of this spot is shaped relief; smooth bark keeps the ordinary light
    let cav = saturate(occ / 0.97);
    let dev = 1.0 - saturate(dot(flat0, n0));
    let loose = cls == 2u || cls == 3u || cls == 4u || cls == 6u || cls >= 8u;
    let rel = select(saturate(max(max(boCm, (1.0 - cav) * 4.0), smoothstep(0.02, 0.12, dev + abs(ng.y) * 0.3))), 1.0, loose || cls == 1u);

    if (cls == 1u) { alb *= mix(1.0, 1.15 + 0.8 * sub, boCm * W); }
    if (cls == 0u) { alb *= mix(1.0, 1.1, boCm * W); }
    if (cls == 5u) {
      // knobby, cracked crown
      let bp = vec2f(i.uv.x * circ * max(i.c.z, 0.3), i.uv.y) / 0.035; let bi = floor(bp); let bf = bp - bi;
      var f1 = 9.0; var f2 = 9.0; var id = 0.0; var bd = vec2f(0.0);
      for (var j = -1; j <= 1; j++) { for (var k = -1; k <= 1; k++) {
        let o = vec2f(f32(k), f32(j)); let h = hash33(vec3f(bi + o, 17.0)); let d = o + h.xy - bf; let l = length(d);
        if (l < f1) { f2 = f1; f1 = l; id = h.z; bd = d; } else if (l < f2) { f2 = l; }
      } }
      let crk = 1.0 - smoothstep(0.03, 0.12 + px * 20.0, f2 - f1);
      var bc = mix(vec3f(0.16, 0.125, 0.10), vec3f(0.52, 0.46, 0.41), smoothstep(0.1, 0.9, boRa * 0.6 + id * 0.5)) * mix(1.1, 0.7, smoothstep(0.8, 1.0, mask)) * U.c.x;
      bc *= (1.0 - 0.65 * crk) * (1.15 - 0.4 * saturate(f1));
      alb = mix(alb, bc, boCm * W);
      n = normalize(mix(n, pert(gn, -bd * 0.9), boCm * W));
    }
    if (loose) {
      let rA = textureSampleGrad(barkA, repeatSmp, ruv, 1, g1, g2);
      let crustC = mix(vec3f(0.06, 0.054, 0.05), vec3f(0.30, 0.28, 0.265), smoothstep(0.05, 0.95, rA.a)) * (0.75 + 0.5 * mid.r);
      var c = alb; var cm = 0.0;
      let pale = vec3f(0.80, 0.78, 0.75) * boOwn;
      if (cls == 2u) {
        // papery curl: chalk outside, tan inside
        if (!boFront) { gn = -ng; }
        let inner = mix(vec3f(0.56, 0.42, 0.33), vec3f(0.60, 0.50, 0.42), sub);
        c = select(inner, pale * 0.95, boFront) * (0.88 + 0.2 * mid.r); rough = mix(rough, 0.8, W);
      } else if (cls == 4u) {
        c = pale * mix(vec3f(1.02, 0.76, 0.60), vec3f(0.98, 0.85, 0.74), saturate(mask * 0.8 + sub * 0.4));
      } else if (cls == 6u) {
        let wood = mix(vec3f(0.20, 0.17, 0.14), vec3f(0.36, 0.32, 0.28), rA.a);
        cm = 1.0 - smoothstep(0.4, 0.6, mask);
        c = mix(wood, crustC * 0.8, cm); rough = mix(rough, 0.9, W);
      } else if (cls == 8u) {
        c = vec3f(0.9, 0.92, 0.95); cm = 1.0; rough = mix(rough, 0.6, W);
      } else if (cls == 9u) {
        c = crustC * 1.3; cm = 1.0; rough = mix(rough, 0.95, W);
      } else {
        c = mix(vec3f(0.16, 0.12, 0.09), vec3f(0.36, 0.29, 0.22), mask * (0.6 + 0.6 * mid.r)); cm = 1.0; rough = mix(rough, 0.9, W);
      }
      alb = mix(alb, c * U.c.x, W); n = normalize(mix(n, gn, W) + vec3f(0.0, 1e-4, 0.0));
      let lk = (1.0 - 0.7 * cm) * mix(1.0, 0.45, smoothstep(35.0, 110.0, length(frame.camPos.xyz - i.wp))) * mix(1.0, 0.25, smoothstep(3.0, 8.0, hgt)) * (0.7 + 0.5 * fract(i.c.x * 5.7));
      lift = mix(lift, mix(vec3f(1.0), U.v.x * vec3f(1.06, 1.0, 0.93), lk), W);
      ao = mix(ao, 0.45 + 0.6 * 0.86, W);
    }

    // fine shadow from the baked horizons, only where relief stands above the smooth stem
    let ln = dot(L, n0); let lt = dot(L, t0);
    let el = atan2(ln, max(abs(lt), 1e-3));
    let hz = mix(boM.z, boM.y, step(0.0, lt)) * 1.6 - 0.2;
    let soft = 0.08 + 0.25 * far;
    var vis = smoothstep(hz - soft - 0.1, hz + soft - 0.1, el);
    vis = mix(1.0, vis, smoothstep(0.0, 0.2, hz));
    vis = mix(1.0, mix(0.5, 1.0, vis), saturate(Ks) * (1.0 - 0.5 * far));
    if (cls == 6u || cls == 3u || cls >= 8u) { vis = 1.0; }

    // directional fill and deeper cavities, centred on the ordinary brightness
    let key = normalize(vec3f(L.x, 0.0, L.z) + vec3f(0.0, 0.9, 0.0) + V * 0.3);
    let dn = dot(gn - n0, key);
    let gain = mix(1.0, clamp(exp2(3.2 * Kf * dn), 0.5, 1.9), rel);
    let deep = mix(1.0, clamp(pow(cav, 1.4) * 1.35, 0.45, 1.35), saturate(K) * rel);
    lift *= mix(1.0, gain * deep, W);
    boVis = mix(1.0, vis, W);
    boN0 = normalize(mix(ng, n0, rel * W));
    boNg = normalize(mix(ng, normalize(n0 + gn * 0.5), rel * W));
    boP = i.wp + (n0 * 0.03 + L * 0.03) * rel * W;
    boKick = mix(1.0, clamp(1.6 + 1.0 * (dot(gn, L) - ln), 1.1, 2.2) * mix(1.0, deep, 0.25), rel * W) * mix(1.0, 1.08, W);
    // snow: modeled lumps, and a dusting caught in the crust on the windward side of every tree
    let Kn = boK(U.ly.w) * saturate(K * 2.0);
    var sn = 0.0;
    if (cls == 8u) { sn = 1.0; }
    else if ((cls <= 1u || cls == 5u) && Kn > 0.0 && hgt < 3.0) {
      let face = dot(n0, BO_WIND);
      let amt = fract(i.c.x * 13.7);
      let pat = nz(vec2f(i.uv.x * 2.0 + sd * 3.0, hgt * 0.35 + sd)).r * 0.65 + mid.g * 0.35;
      let ledge = select(0.0, 0.12, cls == 1u) + 0.25 * saturate(gn.y * 2.0);
      let v = (face - 0.75) * 0.9 + (pat - 0.5) * 1.8 + ledge * 1.3 + (amt - 0.6) * 0.5 + 0.12 * (1.0 - smoothstep(0.2, 1.2, hgt)) - 0.5 * smoothstep(1.6, 3.0, hgt) + (Kn - 1.0) * 0.4;
      sn = smoothstep(0.08, 0.22, v) * mix(0.5, 1.0, boCm) * step(0.01, Kn);
    }
    if (sn > 0.0) {
      sn *= W;
      alb = mix(alb, vec3f(0.9, 0.92, 0.95), sn); snow = max(snow, sn); rough = mix(rough, 0.6, sn);
      lift = mix(lift, vec3f(1.0) * mix(1.0, gain, 0.5), sn);
      if (cls == 8u) { boNg = normalize(gn + n0 * 0.5); boN0 = n0; }
    }
  }
`;

const rep = (s, a, b) => {
  if (!s.includes(a)) {
    console.warn('[bole] shade anchor missing: ' + a);
    return s;
  }
  return s.replace(a, b);
};
export const patch = (code) => {
  let s = code;
  s = rep(
    s,
    '@fragment fn fs(i: VO) -> GOut {',
    `@fragment fn fs(boIn: VO, @builtin(front_facing) boFront: bool) -> GOut {
  var i = boIn; let boTag = u32(i.m1.x * 255.0 + 0.5); let boM = i.m0; boP = i.wp;
  if (boTag >= 176u) {
    boCls = (boTag - 176u) / 8u; boSub = f32((boTag - 176u) % 8u) / 7.0;
    i.m1.x = 0.0; boOn = U.lx.y > 0.5;
    let K0 = boK(U.lx.z);
    boW = select(0.0, saturate(K0 * 4.0), boOn);
    if (boCls == 7u) { boW *= 1.0 - smoothstep(${(TOPV + 2).toFixed(2)}, ${(TOPV + 4).toFixed(2)}, i.uv.y); }
    boIrr = boK(U.ly.z) * min(K0, 1.5);
    // tone from tree to tree, centred on the ordinary one
    let tt = hash33(vec3f(floor(i.c.x * 4099.0), 5.0, 2.0));
    var own = mix(vec3f(0.99, 1.01, 1.04), vec3f(1.03, 1.0, 0.95), tt.x);
    own = mix(own, vec3f(1.04, 0.97, 0.95), smoothstep(0.8, 1.0, tt.z));
    boOwn = mix(vec3f(1.0), own * (0.93 + 0.2 * tt.y), saturate(boIrr));
    let stemLike = boCls <= 1u || boCls == 5u || boCls == 7u;
    if (boCls == 0u || boCls == 5u) { boRel = boW * saturate(max((0.93 - boM.x) * 5.0, select(0.0, 1.0, boCls == 5u))); }
    i.m0 = vec4f(select(0.9 * mix(0.8, 1.0, smoothstep(-0.1, 0.6, i.lp.x)), boM.y, boCls == 7u), 1.0, 0.0, select(0.0, boM.w, stemLike));
  }`,
  );
  s = rep(s, 'var n = normalize(i.n); let ng = n;', 'var n = normalize(i.n); let ng = n; boNg = ng; boN0 = ng;');
  s = rep(s, 'let pl = peelBark(i.uv, circ, sd, px, age);', BARK);
  s = rep(s, '    // grey weathering above the crust', '    ' + CRUST + '\n    // grey weathering above the crust');
  s = rep(
    s,
    'let hold = smoothstep(0.55, 0.85, ng.y + (mid.r - 0.5) * 0.5) * step(0.8, hgt) * U.d.x;',
    'let hold = smoothstep(0.55, 0.85, ng.y + (mid.r - 0.5) * 0.5) * step(0.8, hgt) * U.d.x * select(1.0, 0.0, boOn && boCls != 7u);',
  );
  s = rep(
    s,
    'var s = flSurf(i.wp, n, alb); s.ng = ng; s.rough = rough; s.ao = ao; s.snow = snow; s.wrap = 0.25 + 0.25 * saturate(U.d.z);',
    'var s = flSurf(boP, n, alb); s.ng = boNg; s.rough = rough; s.ao = ao; s.snow = snow; s.wrap = 0.25 + 0.25 * saturate(U.d.z); s.trans = boTrans;',
  );
  s = rep(s, 'let o = flLight(s, i.pos.xy);', 'var o = flLight(s, i.pos.xy); o.direct *= boVis;');
  s = rep(
    s,
    'let fl = saturate(dot(normalize(vec3f(ng.x, 0.0, ng.z) + 1e-5),',
    'let fl = saturate(dot(normalize(vec3f(boN0.x, 0.0, boN0.z) + 1e-5),',
  );
  s = rep(s, '* s.vis * ao; }', '* s.vis * ao * boKick * mix(1.0, boVis, 0.2); }');
  return s;
};
