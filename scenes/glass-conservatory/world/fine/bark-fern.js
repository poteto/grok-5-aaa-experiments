import { common } from './bark-lib.js';

export const FERN = [0.768, 2.56];
export const FMAP = { w: 384, h: 1280, m: 16, rect: [-0.032, -0.032, 0.8, 2.592] };

const BIAS = -0.08;

export const fernWgsl =
  common(FERN[0], FERN[1]) +
  /* wgsl */ `
fn fnAt(p: vec2f) -> vec2f { return vec2f(p.x - floor(p.x / bkP.x) * bkP.x, clamp(p.y, 0.0, bkP.y)); }
fn fnL(p: vec2f) -> vec4f { return st_map(0u, fnAt(p)); }
fn fnS(p: vec2f) -> vec4f { return st_map(1u, fnAt(p)); }

struct Mat { v: f32, z: f32, h: f32, warm: f32, cov: f32 };

//
fn fnTufts(M: ptr<function, Mat>, p: vec2f, tx: f32, cw: f32, len: f32, wid: f32, shear: f32, dens: f32, depth: f32, s: u32) {
  let k = st_fade(wid * 1.5, tx);
  if (k <= 0.0) { return; }
  let n = max(i32(round(bkP.x / cw)), 1); let w = bkP.x / f32(n);
  let x = p.x + shear * p.y;
  let cx = i32(floor(x / w));
  for (var i = -1; i <= 1; i++) {
    let col = cx + i; let kc = ((col % n) + n) % n;
    let off = st_h1(vec2i(kc, 0), s) * 7.0;
    let cy = i32(floor(p.y / len + off));
    for (var j = -1; j <= 1; j++) {
      let kk = vec2i(kc, cy + j); let h = st_hash(kk, s + 1u);
      if (h.w > dens) { continue; }
      let c = vec2f((f32(col) + 0.5 + (h.x - 0.5) * 0.6) * w, (f32(cy + j) - off + 0.5 + (h.y - 0.5) * 0.5) * len);
      let a = len * (0.45 + 0.45 * h.z);
      let t = (p.y - c.y) / a;   //
      if (abs(t) >= 1.0) { continue; }
      let h2 = st_hash(kk, s + 2u);
      let ax = c.x + (h2.x - 0.5) * w * 0.9 * (t * t - 0.4) + (h2.y - 0.5) * w * 0.8 * t;
      let u = t * 0.5 + 0.5;
      let r = min(wid * (0.7 + 0.6 * h2.z), w * 0.9) * pow(u, 0.45) * sqrt(saturate((1.0 - u) * 3.0));
      let d = (x - ax) / max(r, 1e-5);
      if (abs(d) > 1.3) { continue; }
      let L = fnL(vec2f(c.x - shear * c.y, c.y));
      if (h.w > dens * (0.35 + 1.1 * smoothstep(0.25, 0.7, L.x))) { continue; }
      let z = depth + L.w * 1.2 + h2.w * 0.5 - u * 0.4;
      if (z < (*M).z) { continue; }
      //
      let across = (x - ax) / wid;
      let sw = 0.006;
      let ns = across * wid / sw + h.x * 9.0;
      let si = floor(ns); let sf = ns - si;
      let sh = st_hash(vec2i(i32(si), kk.x * 31 + kk.y), s + 3u);
      let ks = st_fade(sw * 1.8, tx);
      //
      let endT = -1.0 + 0.9 * sh.x * ks;
      let body = saturate((1.0 - abs(d)) * r / tx + 0.5) * saturate((t - endT) * a / max(tx, 0.006)) * mix(1.0, 0.55 + 0.45 * smoothstep(0.0, 0.25, min(sf, 1.0 - sf)), ks * (1.0 - u));
      if (body <= 0.0) { continue; }
      let prof = sqrt(max(1.0 - d * d, 0.0));
      let sp = sqrt(max(1.0 - bkSq(sf * 2.0 - 1.0), 0.0));
      let ns2 = ns * 2.5 + 3.7; let sh2 = st_h1(vec2i(i32(floor(ns2)), kk.x * 31 + kk.y), s + 4u);
      let sp2 = 1.0 - abs(fract(ns2) * 2.0 - 1.0);
      let fine = ((sp - 0.7) * 1.0 + (sh.y - 0.5) * 0.6) * ks + ((sp2 - 0.5) * 0.8 + (sh2 - 0.5) * 0.6) * st_fade(sw * 0.5, tx);
      let lv = (L.x * 2.0 - 1.0) * 0.5 + (fnL(vec2f(ax - shear * p.y, p.y)).x * 2.0 - 1.0) * 0.6 + 0.15;
      let dry = 1.0 - u;
      let v = lv + (h2.w - 0.5) * 0.45 + (prof - 0.7) * 0.9 + (dry - 0.5) * 0.9 + fine;
      let e = body * k;
      (*M).v = mix((*M).v, v, e);
      (*M).h = mix((*M).h, (z + 0.5) * wid * 0.2 + prof * wid * 0.35 + (sp - 0.7) * 0.0015 * ks, e);
      (*M).warm = mix((*M).warm, 0.5 + (h2.y - 0.5) * 0.3 + (dry - 0.45) * 0.2, e);
      (*M).cov = max((*M).cov, e);
      if (body > 0.5) { (*M).z = z; }
    }
  }
}

//
fn fnStrands(M: ptr<function, Mat>, p: vec2f, tx: f32, cw: f32, len: f32, rad: f32, shear: f32, dens: f32, s: u32) {
  let k = st_fade(rad * 2.6, tx);
  if (k <= 0.0) { return; }
  let n = max(i32(round(bkP.x / cw)), 1); let w = bkP.x / f32(n);
  let x = p.x + shear * p.y;
  let cx = i32(floor(x / w));
  for (var i = -1; i <= 1; i++) {
    let col = cx + i; let kc = ((col % n) + n) % n;
    let off = st_h1(vec2i(kc, 0), s) * 7.0;
    let cy = i32(floor(p.y / len + off));
    for (var j = -1; j <= 1; j++) {
      let kk = vec2i(kc, cy + j); let h = st_hash(kk, s + 1u);
      if (h.w > dens) { continue; }
      let c = vec2f((f32(col) + 0.5 + (h.x - 0.5) * 0.5) * w, (f32(cy + j) - off + 0.5 + (h.y - 0.5) * 0.5) * len);
      let a = len * (0.4 + 0.6 * h.z);
      let t = (p.y - c.y) / a;
      if (abs(t) >= 1.0) { continue; }
      let h2 = st_hash(kk, s + 2u);
      let ax = c.x + (h2.x - 0.5) * w * 1.1 * (t * t * 1.6 - 0.5) + (h2.y - 0.5) * w * t;
      let r = rad * (0.6 + 0.8 * h2.z) * sqrt(saturate((1.0 - abs(t)) * 3.0));
      let rr = max(r, tx * 0.5);
      let cv = saturate((rr - abs(x - ax)) / tx + 0.5) * (r / rr);
      if (cv <= 0.0) { continue; }
      let d = (x - ax) / rr;
      let prof = sqrt(max(1.0 - d * d, 0.0));
      (*M).v = mix((*M).v, (h2.w - 0.5) + (prof - 0.65), cv * k);
      (*M).cov = max((*M).cov, cv * k);
    }
  }
}

fn detail(p: vec2f, tx: f32, part: u32) -> Detail {
  var D = detailInit();
  let L = fnL(p);
  let lv0 = L.x * 2.0 - 1.0;
  let wp = fnAt(p);
  let wob = bkNoise(wp, vec2f(0.12, 0.16), 501u) * 0.015 + bkNoise(wp, vec2f(0.04, 0.06), 502u) * 0.004;
  let q = p + vec2f(wob, 0.0); let q2 = p + vec2f(-wob * 0.7, 0.0);
  let kAll = st_fade(0.02, tx);

  var M = Mat(lv0, -1.0, 0.0, 0.5, 0.0);
  if (kAll > 0.0) {
    M.v = mix(lv0, lv0 * 0.9 - 0.45, kAll);
    fnTufts(&M, q2, tx, 0.02, 0.08, 0.009, 0.25, 1.0, -0.4, 511u);
    fnTufts(&M, q, tx, 0.028, 0.12, 0.013, -0.12, 1.0, 0.0, 521u);
    fnTufts(&M, q, tx, 0.04, 0.15, 0.018, 0.08, 0.7, 0.3, 531u);
  }
  var v = M.v; var hgt = M.h; var warm = M.warm; var rgh = 0.0;

  //
  {
    let k = st_fade(0.012, tx);
    if (k > 0.0) {
      let n = bkN(vec2f(0.024, 0.04)); let z = bkP / vec2f(n); let c = vec2i(floor(p / z));
      var best = -1.0;
      for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let kk = vec2i(bkWrap(c + vec2i(i, j), n).x, c.y + j); let h = st_hash(kk, 551u);
        if (h.w > 0.5) { continue; }
        let ctr = (vec2f(c + vec2i(i, j)) + 0.25 + 0.5 * h.xy) * z;
        var d = p - ctr;
        if (abs(d.x) > 0.018 || abs(d.y) > 0.03) { continue; }
        let grp = bkNoise(fnAt(ctr), vec2f(0.1, 0.14), 552u);
        let crown = smoothstep(1.5, 2.4, ctr.y);
        let proud = smoothstep(0.35, 0.6, fnS(ctr).z);
        if (h.w > saturate((grp - 0.4) * 1.0 + crown * 0.2 + proud * 0.1)) { continue; }
        let h2 = st_hash(kk, 553u);
        d = st_rot((h2.x - 0.5) * 0.7 + grp * 0.3) * d;
        let a = 0.016 + 0.012 * h.z; let b = 0.0028 + 0.002 * h2.y;
        let t = d.y / a;
        if (abs(t) >= 1.0) { continue; }
        let u = t * 0.5 + 0.5;
        let wd = b * pow(u, 0.9) * sqrt(saturate((1.0 - u) * 4.0)) * 1.5;
        let dx = d.x - (h2.z - 0.5) * 0.006 * t * t;
        let cv = st_cover(abs(dx) - wd, tx) * k * (1.0 - smoothstep(0.75, 1.0, u) * 0.8);
        if (cv <= 0.0 || h2.w < best) { continue; }
        best = h2.w;
        let rib = st_line(dx, 0.0012, tx);
        let lc = fnL(ctr).x * 2.0 - 1.0;
        let sv = lc * 0.6 + 0.1 + 0.35 * h2.z + 0.4 * (0.6 - u) - 0.3 * rib - 0.3 * abs(dx) / max(wd, 1e-4);
        v = mix(v, sv, cv);
        warm = mix(warm, 0.8, cv);
        hgt = mix(hgt, 0.008 + 0.003 * (1.0 - u) + 0.0005 * rib, cv);
        rgh = mix(rgh, -0.15, cv);
      } }
    }
  }

  //
  {
    let k = st_fade(0.002, tx);
    if (k > 0.0) {
      var H = Mat(0.0, -1.0, 0.0, 0.0, 0.0);
      let c1 = bkNoise(wp, vec2f(0.02, 0.03), 561u) * 0.008 + bkNoise(wp, vec2f(0.008, 0.01), 562u) * 0.002;
      let c2 = bkNoise(wp, vec2f(0.024, 0.03), 563u) * 0.008 + bkNoise(wp, vec2f(0.009, 0.01), 564u) * 0.002;
      fnStrands(&H, p + vec2f(c1, 0.0), tx, 0.008, 0.04, 0.0006, 0.4, 0.25, 571u);
      fnStrands(&H, p + vec2f(c2, 0.0), tx, 0.008, 0.04, 0.0006, -0.5, 0.25, 581u);
      let hc = H.cov * k;
      v = mix(v, 0.85, hc * 0.7); warm = mix(warm, 0.7, hc); hgt += hc * 0.0006;
    }
  }

  //
  var mo = L.y; var cu = L.z;
  {
    let k = st_fade(0.016, tx);
    if (k > 0.0 && L.y < 0.6) {
      let mw = p + vec2f(bkNoise(wp, vec2f(0.012), 590u), bkNoise(wp, vec2f(0.012), 592u)) * 0.004;
      let n = bkN(vec2f(0.02)); let z = bkP / vec2f(n); let c = vec2i(floor(mw / z));
      var best = 1.0; var top = 0.0; var tone = 0.5;
      for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let kk = vec2i(bkWrap(c + vec2i(i, j), n).x, c.y + j); let h = st_hash(kk, 591u);
        let ctr = (vec2f(c + vec2i(i, j)) + 0.2 + 0.6 * h.xy) * z;
        let d = mw - ctr; let R = z.x * (0.6 + 0.2 * h.z);
        let rr = length(d) / R;
        if (rr >= 1.0) { continue; }
        let C = fnL(ctr);
        let o = mix(C.y, L.y, 0.4) + (h.w - 0.5) * 0.08 + rr * rr * 0.06 + 0.01;
        best = min(best, o);
        let ht = sqrt(1.0 - rr * rr) * (0.6 + 0.4 * h.z) * (1.0 - smoothstep(0.22, 0.34, o));
        if (ht > top) { top = ht; tone = 0.4 + 0.5 * C.z + (h.x - 0.5) * 0.35; }
      } }
      var shoot = 0.0;
      let ks = st_fade(0.005, tx);
      if (ks > 0.0 && best < 0.4) {
        let C = bkCells(p, vec2f(0.006), 0.9, 595u, false);
        let ang = atan2(C.o.y, C.o.x + 1e-6) + C.r.x * 6.28;
        let star = 0.55 + 0.45 * abs(cos(ang * 3.0));
        shoot = ((1.0 - smoothstep(0.3, 1.0, C.d / (0.0045 * star))) - 0.45 + (C.r.y - 0.5) * 0.5) * ks;
      }
      mo = mix(L.y, min(best, L.y + 0.07) - shoot * 0.03, k);
      cu = mix(L.z, saturate(0.05 + top * tone * 1.15 + (L.z - 0.5) * 0.4 + shoot * 0.3), k);
      let inm = 1.0 - smoothstep(0.24, 0.28, mo);
      hgt = mix(hgt, 0.004 + top * 0.006 + shoot * 0.0015, inm * k);
      rgh = mix(rgh, 0.0, inm);
    }
  }

  v = v + ${BIAS.toFixed(3)} * kAll;
  D.color = vec3f(clamp(v, -1.0, 1.0) + 1.0, cu * 2.0, warm * 2.0);
  D.height = hgt;
  D.rough = rgh;
  D.metal = saturate(mo);
  return D;
}
`;

const FC = 1.35,
  FR = 0.9,
  FG = 0.06;

const PRE = /* wgsl */ `
var fnS = ftNone(); var fnE = 0.0; var fnC = vec3f(0.0, 0.5, 0.5);
if (!loose) {
  let fnF = ftFoot(u1, u2);
  fnS = ftSample(FT_barkFern, q, ftBkHold(FT_barkFern, fnF, 4.0));
  if (fnS.k > 0.0) {
    fnE = fnS.k * (1.0 - smoothstep(0.008, 0.012, fnF));
    let raw = (fnS.color - 1.0) / max(fnS.k, 0.05);
    fnC = vec3f(raw.x, saturate(raw.y * 0.5 + 0.5), saturate(raw.z * 0.5 + 0.5));
  }
}
`;

const CALM = /* wgsl */ `
if (fnE > 0.0) {
  let cA = textureSampleLevel(matTex0, linSamp, pa, max(lod + 1.0, 2.5)).rgb;
  let r0 = max(luma(A.rgb * A.rgb * 0.5), 1e-4); let r1 = max(luma(cA * cA * 0.5), 1e-4);
  col *= mix(1.0, clamp(r1 / r0, 0.4, 2.5), 0.5 * fnE * (1.0 - smoothstep(0.0008, 0.002, ftFoot(u1, u2))));
}
`;
const FIB = /* wgsl */ `
if (fnE > 0.0) {
  hFib = mix(hFib, fnC.x * max(1.0 + ftK(13), 0.0) * ${FC.toFixed(2)}, fnE);
  let wm = fnC.z - 0.5;
  col *= mix(vec3f(1.0), vec3f(1.0 + 0.2 * wm, 1.0 + 0.05 * wm, 1.0 - 0.2 * wm), fnE);
}
`;
const MO = 'let o = mix(hB.g + (clamp(rl, 0.4, 2.5) - 1.0) * 0.04, fnS.extra / max(fnS.k, 1e-3), fnE);';
const CU = 'let cu = mix(hB.b, fnC.y, fnE);';
const NRM = /* wgsl */ `
if (fnE > 0.0) {
  let oB = (textureSampleLevel(matTex1, linSamp, pa, max(lod + 1.0, 2.5)).xy * 2.0 - 1.0) * con * mix(0.6, 1.0, fine) * (1.0 - 0.4 * damp);
  tn = mix(tn, oB * 0.8 + vec2f(-hSl.x, hSl.y) * 0.45 * hkF + hSl2 - fnS.slope * ${FR} * max(1.0 + ftK(14), 0.0), fnE * (1.0 - 0.4 * hMoss));
}
`;
const POST = /* wgsl */ `
if (fnE > 0.0) {
  s.albedo *= 1.0 + (${FG.toFixed(3)} + ftK(15)) * fnE;
  s.roughness = clamp(s.roughness + fnS.rough, 0.4, 1.0);
  srfNaveBarkQ.x *= mix(1.0, clamp(fnS.cavity / max(mix(1.0, 0.8, fnS.k), 0.3), 0.7, 1.25), fnE);
  srfNaveBarkT.w = mix(srfNaveBarkT.w, max(srfNaveBarkT.w, 0.6 * (1.0 - hMoss)), fnE);
}
`;

export function patchFern(code, H) {
  if (!code.includes('fn heirBarkAt(') || !code.includes('let hkF')) return code;
  const n0 = H.miss.length;
  let c = H.before(code, 'let hkF', PRE + CALM);
  c = H.after(c, 'hFib = hB.r * 2.0 - 1.0;', FIB);
  c = H.sub(c, 'let o = hB.g + (clamp(rl, 0.4, 2.5) - 1.0) * 0.04;', MO);
  c = H.sub(c, 'let cu = hB.b;', CU);
  c = H.before(c, 'let tl = length(tn);', NRM);
  c = H.before(c, 's.model = vec4f(0.0, 0.0, -0.7, 6.0);', POST);
  return H.miss.length > n0 ? code : c;
}
