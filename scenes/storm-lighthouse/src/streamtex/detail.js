export const DETAIL_WGSL = /* wgsl */ `
//
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32, tilt: vec2f };
fn detailInit() -> Detail { return Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.5, 0.0, vec2f(0.0)); }

fn dH(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn dHu(c: vec2i, s: u32) -> u32 { return dH((bitcast<u32>(c.x) * 0x8da6b343u) ^ dH(bitcast<u32>(c.y) * 0xd8163841u + s * 0xcb1ab31fu)); }
fn dR4(a: u32) -> vec4f { let b = dH(a ^ 0x9e3779b9u); let c = dH(b + 77u); return vec4f(f32(a & 0xffffu), f32(b & 0xffffu), f32(b >> 16u), f32(c & 0xffffu)) / 65535.0; }
fn dHash(c: vec2i, s: u32) -> vec4f { return dR4(dHu(c, s)); }
fn dH1(c: vec2i, s: u32) -> f32 { return f32(dHu(c, s) >> 8u) / 16777215.0; }
fn dGrad(c: vec2i, s: u32) -> vec2f { let a = f32(dHu(c, s) >> 16u) * (6.2831853 / 65536.0); return vec2f(cos(a), sin(a)); }
fn dN(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(dGrad(i, s), f); let b = dot(dGrad(i + vec2i(1, 0), s), f - vec2f(1, 0));
  let c = dot(dGrad(i + vec2i(0, 1), s), f - vec2f(0, 1)); let d = dot(dGrad(i + vec2i(1, 1), s), f - vec2f(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.5;
}
//
fn dZig(x: f32, s: u32) -> f32 { let i = i32(floor(x)); let f = fract(x); return mix(dH1(vec2i(i, 0), s), dH1(vec2i(i + 1, 0), s), f) * 2.0 - 1.0; }
fn dZig2(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p);
  let a = dH1(i, s); let b = dH1(i + vec2i(1, 0), s); let c = dH1(i + vec2i(0, 1), s); let d = dH1(i + vec2i(1, 1), s);
  return select(a + (b - a) * f.x + (c - a) * f.y, d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y), f.x + f.y > 1.0) * 2.0 - 1.0;
}
fn dFade(size: f32, texel: f32) -> f32 { return smoothstep(1.5, 4.0, size / texel); }
fn dFbm(p: vec2f, size: f32, oct: i32, texel: f32, s: u32) -> f32 {
  var q = p / size; var a = 0.6; var r = 0.0; var w = size;
  for (var i = 0; i < oct; i++) {
    let k = dFade(w, texel); if (k <= 0.0) { break; }
    r += a * k * dN(q, s + u32(i)); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 7.3; a *= 0.5; w *= 0.5;
  }
  return r;
}
fn dCover(d: f32, texel: f32) -> f32 { return saturate(0.5 - d / texel); }
fn dLine(d: f32, w: f32, texel: f32) -> f32 { if (w <= 0.0) { return 0.0; } let e = max(w, texel); return saturate((e * 0.5 - abs(d)) / texel + 0.5) * (w / e); }
fn dRot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }

struct Site { d: f32, o: vec2f, r: vec4f, id: u32 };
fn dSite(p: vec2f, s: u32) -> Site {
  let i = vec2i(floor(p)); let f = fract(p);
  var best = 9.0; var bo = vec2f(0); var bh = 0u;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let h = dHu(i + g, s);
    let o = f - (vec2f(g) + 0.15 + vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0 * 0.7);
    let d = dot(o, o); if (d < best) { best = d; bo = o; bh = h; }
  } }
  return Site(sqrt(best), bo, dR4(dH(bh + 101u)), bh);
}

//
fn dPoly(d: vec2f, rad: f32, n: i32, s: u32) -> f32 {
  var m = -1e3; let a0 = f32(s & 1023u) * 0.01;
  for (var i = 0; i < n; i++) {
    let r = dR4(dH(s + u32(i) * 31u));
    let a = a0 + (f32(i) + (r.x - 0.5) * 0.6) * 6.2831853 / f32(n);
    m = max(m, dot(d, vec2f(cos(a), sin(a))) - rad * (0.65 + 0.5 * r.y));
  }
  return m;
}
//
fn dRosette(d: vec2f, rad: f32, tx: f32, s: u32) -> f32 {
  let a = atan2(d.y, d.x + 1e-6); let c = vec2f(cos(a), sin(a));
  let o = vec2f(f32(s & 255u), f32((s >> 8u) & 255u)) * 0.37;
  let lob = dN(c * 1.1 + o, s) * 0.28 + (abs(dN(c * 3.0 + o, s + 1u)) - 0.25) * 0.3 * dFade(rad * 0.35, tx);
  return length(d) - rad * (1.0 + lob) + dN(d / max(rad * 0.3, 0.015), s + 2u) * rad * 0.10 * dFade(rad * 0.3, tx);
}

//
//
fn dPits(p: vec2f, sz: f32, dens: f32, rmax: f32, tx: f32, s: u32) -> vec4f {
  let q = p / sz; let i = vec2i(floor(q)); let f = fract(q); var o = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let id = dHu(i + g, s); let r = dR4(id);
    if (r.w > dens) { continue; }
    let rad = rmax * (0.3 + 0.7 * r.z * r.z);
    let d = (f - (vec2f(g) + r.xy)) / rad;
    let l = length(d * vec2f(1.0, 0.8 + 0.5 * fract(r.z * 17.0)));
    let c = dCover((l - 1.0) * rad * sz, tx);
    if (c > o.x) { o = vec4f(c, d, fract(r.x * 31.0 + r.y)); }
  } }
  return o;
}

fn dPB(i: f32, s: u32) -> f32 { return i + (dH1(vec2i(i32(i), 71), s) - 0.5) * 0.7; }
fn dPart(x: f32, s: u32) -> vec3f {
  let i = floor(x); let b0 = dPB(i - 1.0, s); let b1 = dPB(i, s); let b2 = dPB(i + 1.0, s); let b3 = dPB(i + 2.0, s);
  let lo = x < b1; let hi = x >= b2;
  let a = select(select(b1, b2, hi), b0, lo); let b = select(select(b2, b3, hi), b1, lo);
  return vec3f(i + select(select(0.0, 1.0, hi), -1.0, lo), x - a, b - x);
}
//
//
//
//
//
struct Frac { q: vec2f, hs: vec2f, id: u32, tilt: vec2f, lift: f32, cleft: f32, near: f32, bev: vec2f, chip: f32, under: f32, over: f32, depth: f32, e: f32, hold: f32, wall: f32, tone: f32 };

//
const RK_TILT = 0.7;    //
const RK_ROLL = 0.35;   //
const RK_UNEVEN = 1.0;  //
const RK_GAIN = 1.09;   //

fn dBound(i: f32, y: f32, s: u32) -> f32 {
  let R = dHash(vec2i(i32(i), 17), s);
  //
  return i + (R.x - 0.5) * 0.4 + dZig(y / (1.2 + 1.8 * R.y) + R.z * 40.0, s + u32(i32(i) & 4095)) * 0.2;
}
fn dSplit(x: f32, y: f32, s: u32) -> vec3f {
  let i = floor(x); let b0 = dBound(i - 1.0, y, s); let b1 = dBound(i, y, s); let b2 = dBound(i + 1.0, y, s); let b3 = dBound(i + 2.0, y, s);
  let lo = x < b1; let hi = x >= b2;
  return vec3f(i + select(select(0.0, 1.0, hi), -1.0, lo), select(select(b1, b2, hi), b0, lo), select(select(b2, b3, hi), b1, lo));
}

var<private> gF: Frac; var<private> gTx: f32; var<private> gBusy: f32; var<private> gWear: f32; var<private> gRoll: f32;
//
fn gHold(d: f32, o: f32) -> f32 { return mix(0.5 + 0.5 * smoothstep(0.0, gRoll, d), 1.0, saturate(o * 2.5)); }
//
//
fn gEdge(d: f32, n: vec2f, t: f32, w: f32, o: f32, s: u32, lowSide: f32) {
  if (o <= 0.01 || d > 1.2) { return; }
  let tx = gTx;
  let wob = dZig(t / 0.9, s) * 0.5 + 0.5;
  let hw = w * o * (0.6 + 0.7 * wob);
  let g = saturate(hw / 0.08) * saturate(o * 1.5);
  let u = saturate(d / max(hw, 1e-3));
  let wall = dCover(d - hw, max(tx * 1.5, 0.004 + 0.3 * hw)) * g;
  //
  gF.bev += n * vec2f(0.8, 0.6) * wall * (0.7 + 0.3 * u);
  gF.wall = max(gF.wall, wall);
  gF.cleft = max(gF.cleft, (1.0 - smoothstep(0.0, 0.75, u)) * g);
  gF.depth -= (1.0 - u) * hw * g;
  gF.near = max(gF.near, (1.0 - smoothstep(0.0, 0.05 + 1.5 * hw, d - hw)) * o * 0.6);
  gF.e = min(gF.e, d - hw);
  //
  gF.near = max(gF.near, 0.4 * lowSide * o * (1.0 - smoothstep(0.0, 0.1 + 0.15 * f32((s >> 3u) & 255u) / 255.0, d - hw)));
  gF.under = max(gF.under, saturate(n.y) * (1.0 - smoothstep(0.0, 0.15 + 2.0 * hw, d - hw)) * o);
  gF.over = max(gF.over, saturate(-n.y) * (1.0 - smoothstep(0.0, 0.08 + 1.0 * hw, d - hw)) * o);
  //
  let cl = 0.3 + w * 2.0;
  let cu = t / cl + f32(s & 63u) * 0.37; let cI = i32(floor(cu)); let cR = dHash(vec2i(cI, 1), s);
  let kC = dFade(0.06, tx);
  if (cR.x < 0.15 + 0.35 * gBusy && kC > 0.0) {
    let cf = (fract(cu) - 0.5) * 2.0 / (0.55 + 0.45 * cR.z);
    let sk = cf + (cR.w - 0.5) * 0.8 * (1.0 - abs(cf));
    let prof = saturate(1.25 - abs(sk) * 1.25);
    let bite = hw + (0.12 + 0.3 * cR.y) * cl * prof * (0.9 + 0.1 * dZig(t / 0.06, s + 5u));
    let m = dCover(d - bite, max(tx, 0.04)) * smoothstep(0.0, 0.3, prof) * kC * saturate(o * 2.0);
    let tg = vec2f(-n.y, n.x);
    gF.bev += (n * (0.6 + 0.4 * cR.y) + tg * (cR.w - 0.5) * 0.8) * 0.6 * m * (1.0 - wall);
    gF.chip = max(gF.chip, m);
  }
  //
  gF.bev += n * (1.0 - smoothstep(0.0, max(0.04 + 0.08 * gWear, tx * 1.5), d - hw)) * o * (0.15 + 0.5 * gWear) * (1.0 - wall);
}

var<private> gS: u32; var<private> gRot: vec2f; var<private> gP: vec2f;
//
fn cBusy(q: vec2f) -> f32 {
  let p = vec2f(gRot.x * q.x + gRot.y * q.y, gRot.x * q.y - gRot.y * q.x);
  let W = gWorld + gU * (p.x - gP.x) + gV * (p.y - gP.y);
  return smoothstep(-0.6, 0.5, dN(W.xz / 14.0 + W.y * 0.03, 21u) * 1.1 + 0.4 * dN(p / 3.5, gS + 2u) + (siteAt(W.xz, 1).y - 0.4) * 0.5);
}

fn dFracture(p: vec2f, gap: f32, asp: f32, busy: f32, wear: f32, tx: f32, s: u32) -> Frac {
  gF = Frac(vec2f(0), vec2f(1), 0u, vec2f(0), 0.0, 0.0, 0.0, vec2f(0), 0.0, 0.0, 0.0, 0.0, 9.0, 0.0, 0.0, 0.0);
  gRoll = max(RK_ROLL, tx * 2.0);
  gTx = tx; gBusy = busy; gWear = wear;
  let A = dSplit(p.x / gap, p.y / gap, s);
  let ci = i32(A.x);
  let C = dHash(vec2i(ci, 5), s + 1u);
  var lo = vec2f(A.y * gap, 0.0); var hi = vec2f(A.z * gap, 0.0);
  //
  var holdC = 1.0; var holdP = 1.0; var nbC = 0; var nbP = 0;
  for (var k = 0; k < 2; k++) {
    let ji = ci + k; let js = dHu(vec2i(ji, 9), s + 2u); let J = dR4(js);
    let run = dZig(p.y / (3.0 + 5.0 * J.x) + J.y * 50.0, js);
    let o = smoothstep(-0.1, 0.4, run + (J.z - 0.5) * 1.2 + (busy - 0.5) * 0.8);
    let d = select(p.x - lo.x, hi.x - p.x, k == 1);
    let hd = gHold(d, o); if (hd < holdC) { holdC = hd; nbC = ci + k * 2 - 1; }
    gEdge(d, vec2f(f32(k) * 2.0 - 1.0, 0.0), p.y, 0.18 + 0.2 * J.w, o, js + u32(k) * 7u, 1.0);
  }
  //
  let len = gap * asp * (0.7 + 1.5 * C.x * C.x);
  let sl = (C.y - 0.5) * 1.3;
  let xm = p.x - 0.5 * (lo.x + hi.x);
  let yy = p.y + sl * xm + C.z * 40.0;
  let cs = dHu(vec2i(ci, 1), s + 4u);
  let B = dSplit(yy / len, xm / len, cs);
  lo.y = B.y * len; hi.y = B.z * len;
  let across = saturate((p.x - lo.x) / (hi.x - lo.x));
  let cn = normalize(vec2f(sl, 1.0));
  for (var k = 0; k < 2; k++) {
    let js = dHu(vec2i(i32(B.x) + k, 3), cs); let K = dR4(js);
    let d = select(yy - lo.y, hi.y - yy, k == 1) * cn.y;
    var o = (0.55 + 0.45 * K.y) * smoothstep(-0.08, 0.08, 0.3 + 0.4 * busy - K.x);
    //
    if (K.z < 0.4) { let u = select(across, 1.0 - across, K.w < 0.5); o *= 1.0 - smoothstep(0.25, 0.5 + 0.5 * K.y, u); }
    let hd = gHold(d, o); if (hd < holdP) { holdP = hd; nbP = i32(B.x) + k * 2 - 1; }
    gEdge(d, cn * (f32(k) * 2.0 - 1.0), p.x, 0.11 + 0.12 * K.w, o, js + u32(k) * 7u, f32(k) * 0.8);
  }
  var q = vec2f(p.x, yy);
  var id = dHu(vec2i(ci, i32(B.x)), s + 6u);
  var R = dR4(id);
  //
  //
  let hc = holdC * 2.0 - 1.0; let hp = min(hc, holdP * 2.0 - 1.0);
  var Cm = C; var Rm = R; var tone = dR4(dH(id + 7u)).x - 0.5;
  if (holdC < 1.0) { Cm = mix(dHash(vec2i(nbC, 5), s + 1u), C, holdC); }
  if (holdP < 1.0) { let nb = dHu(vec2i(ci, nbP), s + 6u); Rm = mix(dR4(nb), R, holdP); tone = mix(dR4(dH(nb + 7u)).x - 0.5, tone, holdP); }
  tone *= hc;
  var tilt = ((Cm.zw - 0.5) * vec2f(0.6, 0.2) + (Rm.xy - 0.5) * vec2f(0.7, 0.6) * hc) * RK_TILT;
  var lift = ((Cm.w - 0.5) * 0.1 + (Rm.z - 0.5) * 0.06 * hc) * 0.8;
  var hold = hp;
  //
  //
  let b0 = dBound(B.x, 0.0, cs); let b1 = dBound(B.x + 1.0, 0.0, cs);
  let mid = 0.5 * (b0 + b1) * len - C.z * 40.0;
  let a0 = dBound(A.x, mid / gap, s); let a1 = dBound(A.x + 1.0, mid / gap, s);
  let fw = (a1 - a0) * gap; let fh = (b1 - b0) * len;
  //
  let rb = dR4(id + 99u).x; var broken = rb < 0.3;
  if (!broken && rb < 0.9) { broken = rb < 0.3 + 0.6 * cBusy(vec2f(0.5 * (a0 + a1) * gap, mid)); }
  var prob = select(0.4, 1.0, broken);
  let fu0 = (yy - lo.y) / (hi.y - lo.y);
  q = vec2f(across * fw, fu0 * fh); lo = vec2f(0.0); hi = vec2f(fw, fh);
  for (var k = 0; k < 4; k++) {
    let ext = hi - lo; let mn = min(ext.x, ext.y);
    if (R.w > prob || mn < 0.6) { break; }
    let fade = dFade(mn * 0.6, tx);
    if (fade <= 0.0) { break; }
    let js = dH(id + 31u); let Q = dR4(js); let Q2 = dR4(dH(js + 3u));
    let alongX = select(ext.x > ext.y, ext.y > ext.x, Q.x < 0.3);
    let t = 0.28 + 0.44 * Q.y;
    let sk = (Q.z - 0.5) * 1.4;
    let c = 0.5 * (lo + hi);
    var dd: f32; var n: vec2f; var al: f32; var u: f32;
    let kink = dZig(select(q.x, q.y, alongX) / (mn * 0.5), js) * mn * 0.05;
    if (alongX) { dd = q.x - (lo.x + ext.x * t + sk * (q.y - c.y) + kink); n = normalize(vec2f(1.0, -sk)); al = p.y; u = (q.y - lo.y) / ext.y; }
    else { dd = q.y - (lo.y + ext.y * t + sk * (q.x - c.x) + kink); n = normalize(vec2f(-sk, 1.0)); al = p.x; u = (q.x - lo.x) / ext.x; }
    let up = dd > 0.0;
    let dist = abs(dd) / sqrt(1.0 + sk * sk);
    var o = select(0.0, (0.5 + 0.5 * Q.w) * fade, fract(Q2.w * 7.0) < 0.4);
    let part = Q2.x < 0.25;
    if (part) { o = (0.6 + 0.4 * Q.w) * fade - smoothstep(0.2, 0.45 + 0.5 * Q2.y, select(u, 1.0 - u, Q2.z < 0.5)); }
    gEdge(dist, select(n, -n, up), al, (0.1 + 0.1 * Q2.w) * min(1.0, mn * 0.8), o, js + select(0u, 7u, up), 0.8 * select(1.0, 0.3, part));
    if (alongX) { let m = lo.x + ext.x * t; if (up) { lo.x = m; } else { hi.x = m; } } else { let m = lo.y + ext.y * t; if (up) { lo.y = m; } else { hi.y = m; } }
    let pid = id; let nid = dH(id * 2u + select(1u, 2u, up));
    R = dR4(nid);
    //
    if (!part) {
      id = nid;
      let oid = dH(pid * 2u + select(2u, 1u, up));
      let roll = min(gRoll, mn * 0.35);
      let w = mix(0.5 + 0.5 * smoothstep(0.0, roll, dist), 1.0, saturate(o * 2.5));
      let M = mix(dR4(oid), R, w);
      tilt += (M.xy - 0.5) * 0.9 * fade * RK_TILT * hold; lift += (M.z - 0.5) * 0.04 * fade * hold;
      tone = mix(tone, mix(dR4(dH(oid + 7u)).x - 0.5, dR4(dH(nid + 7u)).x - 0.5, w) * hc, hold * (w * 2.0 - 1.0));
      hold = min(hold, w * 2.0 - 1.0);
    }
    else { break; }
    prob *= 0.6;
  }
  gF.hs = 0.5 * (hi - lo); gF.q = q - 0.5 * (lo + hi); gF.id = id; gF.tilt = tilt; gF.lift = lift; gF.hold = hold; gF.tone = tone;
  return gF;
}

fn cRidge(p: vec2f, s: u32) -> f32 { return 0.5 - abs(dZig2(p, s)); }
//
fn cSwell(p: vec2f, s: u32) -> vec3f {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = dH1(i, s); let b = dH1(i + vec2i(1, 0), s); let c = dH1(i + vec2i(0, 1), s); let d = dH1(i + vec2i(1, 1), s);
  let k = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * vec2f(b - a + k * u.y, c - a + k * u.x)) * 2.0 - vec3f(1.0, 0.0, 0.0);
}

//
fn cFold(p: vec2f, s: u32) -> f32 { let v = cSwell(p, s).x; return 0.55 - sqrt(v * v + 0.03); }

fn dRock(p: vec2f, tx: f32, pr: u32) -> Detail {
  var D = detailInit();
  D.metal = 0.6;
  if (tx > 0.3) { return D; }
  let top = pr == 0u;
  let s = 11u + pr * 977u + gSide * 131u;
  let y = gWorld.y;
  let site = siteAt(gWorld.xz, 1);
  //
  let prov = dN(gWorld.xz / 14.0 + gWorld.y * 0.03, 21u) * 1.1 + 0.4 * dN(p / 3.5, s + 2u) + (site.y - 0.4) * 0.5;
  let busy = smoothstep(-0.6, 0.5, prov);
  let scour = max(1.0 - smoothstep(1.0, 6.0, y), smoothstep(0.4, 0.9, site.x) * 0.7);
  let high = smoothstep(8.0, 15.0, y);

  let ang = select(0.12, 0.5, top);
  //
  let kink = vec2f(dZig2(p / vec2f(1.1, 0.7), s + 3u), dZig2(p / vec2f(0.7, 1.1), s + 5u)) * 0.12 + vec2f(dZig2(p / 0.4, s + 9u), dZig2(p / 0.37, s + 12u)) * 0.035 * dFade(0.2, tx)
           + vec2f(dZig2(p / 0.17, s + 4u), dZig2(p / 0.15, s + 6u)) * 0.012 * dFade(0.1, tx);
  let wq = dRot(p, ang);
  let q = wq + kink + vec2f(dZig(wq.y / 7.0, s + 7u) * 0.9 + 0.6 * sin(wq.x * 0.8 + 1.0), dZig(wq.x / 6.0, s + 8u) * 0.5);
  gS = s; gRot = vec2f(cos(ang), sin(ang)); gP = p;
  let F = dFracture(q, select(2.6, 2.8, top), select(1.6, 1.0, top), busy, scour, tx, s + 10u);
  let R = dR4(dH(F.id + 7u)); let R2 = dR4(dH(F.id + 8u));
  let amp = mix(0.75, 1.0, busy) * mix(1.0, 0.55, scour);

  var tilt = F.tilt * amp;
  var h = 0.0;
  var tone = F.tone * 0.14 * amp;
  var cav = 1.0; var rough = 0.0; var vari = 0.0;

  let sw = cSwell(wq / vec2f(1.3, 1.6), s + 40u);
  //
  let kS = dFade(0.15, tx);
  if (R.y < 0.05 + 0.1 * busy && kS > 0.0 && !top) {
    let dir = normalize(vec2f((R.z - 0.5) * 1.4, 1.0)); let tg = vec2f(dir.y, -dir.x);
    let pitch = max(0.35 + 0.4 * R.w, F.hs.y * 0.5);
    let al = dot(F.q, tg);
    let u = (dot(F.q, dir) + dZig(al / 0.5, F.id) * pitch * 0.3) / pitch;
    let S = dSplit(u, al / pitch, F.id + 1u);
    let fu = (u - S.y) / (S.z - S.y); let wd = (S.z - S.y) * pitch;
    let G = dHash(vec2i(i32(S.x), 2), F.id);
    let reach = (1.0 - smoothstep(0.2, 0.9, abs(al / max(F.hs.x, 0.3) + (G.x - 0.5)))) * kS * amp;
    let lipw = max(0.1 + 0.12 * G.x, tx * 1.5) / wd;
    //
    let lip = smoothstep(-0.04, 0.04, (fu - 1.0 + lipw) * wd) * (1.0 - smoothstep(wd - 0.03, wd, fu * wd));
    tilt += (vec2f((G.y - 0.5) * 0.2, (G.z - 0.5) * 0.16) * smoothstep(0.0, 0.15, fu * wd) - dir * 0.45 * lip) * reach * F.hold;
    let G2 = dHash(vec2i(i32(S.x) - 1, 2), F.id);
    let reach2 = (1.0 - smoothstep(0.2, 0.9, abs(al / max(F.hs.x, 0.3) + (G2.x - 0.5)))) * kS * amp;
    cav *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.06 + 0.08 * G.w, fu * wd)) * reach2;
  } else if (R.y > 0.55 - 0.15 * busy) {
    //
    let kF = dFade(0.2, tx);
    let n1 = dRot(vec2f(1, 0), R.z * 6.28); let n2 = dRot(vec2f(1, 0), R.w * 6.28);
    let rw = clamp(min(F.hs.x, F.hs.y) * 0.4, 0.08, 0.3);
    let bend = sw.x * 0.25;
    let a1 = smoothstep(-rw, rw, dot(F.q, n1) - (R2.w - 0.5) * 0.5 + bend);
    let a2 = smoothstep(-rw, rw, dot(F.q, n2) - (R.x - 0.5) * 0.5 - bend);
    tilt += (n1 * (a1 - 0.5) + n2 * (a2 - 0.5)) * 0.3 * kF * amp * F.hold;
  }
  //
  tilt += clamp(F.q / max(F.hs, vec2f(0.3)), vec2f(-1.2), vec2f(1.2)) * select(0.1, -0.12, R2.x < 0.5) * amp * F.hold;
  //
  var un = sw.yz * 0.07;
  let kU = dFade(0.35, tx);
  if (kU > 0.0) { un += dRot(cSwell(dRot(wq, 0.9) / vec2f(0.6, 0.45), s + 41u).yz, -0.9) * 0.06 * kU; }
  let kU2 = dFade(0.15, tx);
  if (kU2 > 0.0) { un += dRot(cSwell(dRot(wq, 2.1) / 0.24, s + 42u).yz, -2.1) * 0.045 * kU2; }
  tilt += un * RK_UNEVEN * amp;

  //
  tilt = tilt * (1.0 - F.wall) - F.bev * mix(1.0, 0.7, scour);
  let cleft = F.cleft * mix(1.0, 0.7, scour) * select(1.0, 0.6, top);
  tone += F.chip * 0.14;
  cav *= (1.0 - 0.6 * cleft) * (1.0 - 0.4 * F.near * F.near) * (1.0 - 0.25 * F.under * select(1.0, 0.4, top));
  rough += 0.08 * F.chip;

  //
  let band = smoothstep(0.3, 0.65, dN(vec2f(q.x / 2.4, q.y / 1.0), s + 50u) + 0.3 * dN(q / 0.5, s + 53u)) * mix(0.75, select(0.0, 1.0, R2.y < 0.75), F.hold);
  var pit = 0.0;
  let kP = dFade(0.035, tx);
  if (band > 0.01 && kP > 0.0) {
    let vq = vec2f(q.x / 1.5, q.y);
    let V = dPits(vq, 0.07, 0.6 * band, 0.4, tx, s + 51u);
    pit = V.x * kP;
    tilt += V.yz * 0.7 * pit;
    let k2 = dFade(0.02, tx);
    if (k2 > 0.0) { pit = max(pit, dPits(vq, 0.04, 0.6 * band, 0.5, tx, s + 52u).x * k2); }
  }
  let pm = 0.1 * band * (1.0 - kP);
  cav *= 1.0 - 0.4 * pit - 0.3 * pm; tone -= 0.2 * pit + 0.2 * pm;
  vari += 0.03 * band * (1.0 - kP) + 0.04 * (1.0 - dFade(0.3, tx));

  //
  tone += dN(p / 0.7, s + 60u) * 0.07 + dN(p / 0.2, s + 61u) * 0.06 * dFade(0.12, tx);
  //
  var gsz = 0.5; var ga = 0.05;
  let gk = mix(0.5, 1.2, smoothstep(-0.4, 0.5, dN(p / 1.5, s + 62u) + (R2.w - 0.5) * 0.7 * F.hold)) * (1.0 - 0.5 * scour);
  for (var i = 0; i < 6; i++) {
    let k = dFade(gsz * 0.7, tx);
    if (k <= 0.0) { vari += 0.02; break; }
    let gp = dRot(p, f32(i) * 1.1 + 0.3) / gsz * vec2f(1.3, 1.0);
    var gr: f32;
    if (i < 2) { gr = cFold(gp, s + 80u + u32(i)); } else { gr = cRidge(gp, s + 80u + u32(i)); }
    h += gr * ga * k * gk; tone += (gr - 0.17) * 0.22 * k * gk;
    gsz *= 0.5; ga *= 0.55;
  }
  let kG3 = dFade(0.006, tx);
  if (kG3 > 0.0) { let V = dSite(p / 0.007, s + 73u); tone += (select(0.0, 0.3, V.r.x > 0.92) - select(0.0, 0.2, V.r.x < 0.2)) * kG3; }

  var col = vec3f(1.0 + tone) * (1.0 - 0.15 * cleft);
  //
  let relief = saturate(0.6 + F.depth * 1.6 + F.lift * 1.5 + (h - 0.02) * 1.5 - pit * 0.04 - F.near * 0.1);
  rough += (R.z - 0.5) * 0.1;

  //
  let colony = smoothstep(0.2, 0.5, dN(p / 4.0, s + 90u)) * high * step(0.5, R2.z);
  if (colony > 0.01) {
    let k = dFade(0.06, tx);
    var L = 0.0; var och = 0.0;
    if (k > 0.0) {
      let sz = 0.3; let V = dSite(p / sz, s + 91u);
      if (V.r.y < colony * 0.6) { L = dCover(dRosette(V.o * sz, (0.12 + 0.25 * V.r.x) * sz, tx, V.id), tx) * k * smoothstep(0.03, 0.08, F.e); }
      och = step(0.6, V.r.w);
    }
    col = mix(col, mix(vec3f(1.7, 1.72, 1.62), vec3f(1.7, 1.4, 1.0), och), L * 0.75);
    col *= 1.0 + 0.04 * colony * (1.0 - k);
    rough += 0.25 * L;
  }
  D.color = col * RK_GAIN; D.rough = rough; D.height = h; D.cavity = cav; D.metal = relief; D.variance = vari;
  D.tilt = dRot(tilt, -ang);
  return D;
}

//
//
//
//

const TF_WIND = vec2f(0.9404, 0.3401);

fn tfH(c: vec2i, s: u32) -> u32 { var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu); h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; return h ^ (h >> 16u); }
fn tfR(h: u32) -> vec4f { return vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0; }
fn tfH1(c: vec2i, s: u32) -> f32 { return f32(tfH(c, s) & 0xffffu) / 65535.0; }
fn tfN(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tfH1(i, s), tfH1(i + vec2i(1, 0), s), u.x), mix(tfH1(i + vec2i(0, 1), s), tfH1(i + vec2i(1, 1), s), u.x), u.y) * 2.0 - 1.0;
}
fn tfZ(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p);
  let a = tfH1(i, s); let b = tfH1(i + vec2i(1, 0), s); let c = tfH1(i + vec2i(0, 1), s); let d = tfH1(i + vec2i(1, 1), s);
  return select(a + (b - a) * f.x + (c - a) * f.y, d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y), f.x + f.y > 1.0) * 2.0 - 1.0;
}
fn tfF(size: f32, tx: f32) -> f32 { return smoothstep(1.6, 4.0, size / tx); }
fn tfTurn(p: vec2f, d: vec2f) -> vec2f { return vec2f(dot(p, d), d.x * p.y - d.y * p.x); }
fn tfBack(p: vec2f, d: vec2f) -> vec2f { return vec2f(d.x * p.x - d.y * p.y, d.y * p.x + d.x * p.y); }

//
//
fn tfGround(xz: vec2f) -> vec2f {
  let A = siteAt(xz, 0);
  if (A.x < -5.0) { return vec2f(0.0, 0.5); }
  let r = 3.5;
  let a = siteAt(xz + vec2f(r, 0.0), 0); let b = siteAt(xz - vec2f(r, 0.0), 0);
  let c = siteAt(xz + vec2f(0.0, r), 0); let d = siteAt(xz - vec2f(0.0, r), 0);
  let lo = A.x - 3.0; let hi = A.x + 3.0;
  let hm = (clamp(a.x, lo, hi) + clamp(b.x, lo, hi) + clamp(c.x, lo, hi) + clamp(d.x, lo, hi)) * 0.25;
  let ring = (a.y + b.y + c.y + d.y) * 0.25;
  let up = siteAt(xz - TF_WIND * 5.0, 0);
  let lee = clamp((up.x - A.x) / 5.0 + 0.15, -0.6, 0.6);
  let hollow = clamp((hm - A.x + 0.25) * 1.1, -1.0, 1.0);
  let moist = clamp((A.w - 0.22) * 2.5, -0.6, 1.0);
  let open = clamp((A.z - 0.6) * 1.5, -0.6, 0.6);
  let shelter = clamp(hollow * 0.8 + moist * 0.45 + lee * 0.5 - open * 0.15 - 0.05, -1.2, 1.2);
  let edge = 1.0 - smoothstep(0.35, 0.85, ring * 0.7 + A.y * 0.3);
  return vec2f(shelter, edge);
}

//
const TF_PL = -0.48;
const TF_PD = 0.62;
const TF_P0 = -0.02;
const TF_ML = 0.028;
const TF_MD = -0.170;
const TF_RL = 1.6;
const TF_RD = 2.25;
const TF_TC = 0.72;
const TF_S = 6.0;
const TF_HUE = vec3f(0.975, 1.01, 0.995);
const TF_HM = 0.43;
const TF_CM = 0.52;
const TF_SO = 0.71;

//
//
var<private> tfW: vec2f; var<private> tfQ: vec2f; var<private> tfMx: vec2f; var<private> tfMy: vec2f; var<private> tfG: vec2f; var<private> tfWear: f32; var<private> tfF0: vec2f; var<private> tfS0: f32; var<private> tfQw: vec2f;

//
//
fn tfLobe(d: vec2f, R: f32, r: vec4f) -> f32 {
  let a = (r.x - 0.5) * 1.8; let dir = vec2f(cos(a), sin(a));
  let l = tfTurn(d, dir);
  let st = vec2f(1.2 + 0.4 * r.y, 0.85);
  let d1 = (length(l / st) - R) * 0.9;
  let o2 = vec2f((r.z - 0.5) * 2.4, (r.w - 0.5) * 1.8) * R;
  let d2 = length(l - o2) - R * (0.5 + 0.3 * fract(r.y * 7.0));
  let k = 0.5 * R; let hh = saturate(0.5 + 0.5 * (d2 - d1) / k);
  return mix(d2, d1, hh) - k * hh * (1.0 - hh);
}
fn tfStands(w: vec2f, S: f32, ra: f32, rb: f32, s: u32) -> vec2f {
  let q = w / S; let i = vec2i(floor(q)); let f = fract(q);
  var best = vec2f(9.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let r = tfR(tfH(i + g, s)); let r2 = tfR(tfH(i + g, s + 1u)); let r3 = tfR(tfH(i + g, s + 2u));
    let c = vec2f(g) + 0.25 + 0.5 * r.xy;
    let k = 0.8 + 0.4 * r.z;
    let a = 3.14159 + (r.w - 0.5) * 4.0; let dir = vec2f(cos(a), sin(a));
    let d = (f - c) * S;
    let da = tfLobe(d + dir * S * 0.12, ra * k, r2);
    let db = tfLobe(d - dir * S * 0.14, rb * k, r3);
    best = min(best, vec2f(da, db));
  } }
  return best;
}
fn tfWarp(w: vec2f) -> vec2f { return w + vec2f(tfN(w / 2.7, 411u), tfN(w / 2.7 + 31.0, 412u)) * 0.9; }
//
fn tfField(w0: vec2f) -> vec2f {
  let F = tfStands(tfWarp(w0), TF_S, TF_RL * (1.0 + 0.22 * tfG.x), TF_RD * (1.0 - 0.22 * tfG.x), 401u);
  return vec2f(F.x, max(F.y, -F.x + 0.15));
}
fn tfFray(w: vec2f, tx: f32) -> f32 {
  var f = tfZ(w / vec2f(1.8, 0.9), 403u) * 0.35 * tfF(0.9, tx);
  let k2 = tfF(0.35, tx);
  if (k2 > 0.0) { f += tfZ(w / vec2f(0.8, 0.3), 404u) * 0.2 * k2; }
  let k3 = tfF(0.12, tx);
  if (k3 > 0.0) { f += tfZ(w / vec2f(0.3, 0.1), 405u) * 0.1 * k3; }
  return f;
}
fn tfClass(f: vec2f, e: f32) -> vec2f { return 1.0 - smoothstep(vec2f(-e), vec2f(e), f); }
//
fn tfSoil(w: vec2f, cl: vec2f) -> f32 {
  let wear = tfWear + cl.y * 0.25 - cl.x * 0.4;
  let r = vec2f(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8);
  let sf = tfN(w / vec2f(2.6, 2.0), 441u) * 0.75 + 0.4 * tfN(r / vec2f(1.2, 1.0) + 3.0, 442u) + 0.18 * tfZ(w / 0.7, 448u);
  return (TF_SO - 0.4 * wear - sf) * 1.1;
}

//
struct TfT { cov: f32, tone: f32, t: f32, nrm: vec2f, shade: f32, dry: f32, dome: f32, key: f32 };


fn tfS(size: f32, tx: f32) -> f32 { return smoothstep(1.0, 2.4, size / tx); }

//
//
fn tfCrisp(u: f32, t: f32, sw: f32, fill: f32, l0: f32, l1: f32, r0: f32, keep: f32, aa: f32, tx: f32, s: u32) -> vec4f {
  let fi = floor(u); let h = tfH(vec2i(i32(fi), 11), s); let R = tfR(h);
  let Q = tfR((h * 0x9e3779b1u) ^ (h >> 7u));
  if (Q.x > keep) { return vec4f(0.0); }
  let tip = l0 + (l1 - l0) * R.x;
  let root = r0 * Q.y - 0.05;
  let tt = (t - root) / (tip - root);
  if (tt > 1.0 || tt < 0.0) { return vec4f(0.0); }
  let x = ((u - fi) * 2.0 - 1.0 - (R.w - 0.5) * 0.5 * (0.4 + tt * 0.8)) * sw * 0.5;
  let hw = fill * (0.7 + 0.6 * R.z) * sw * 0.5 * (1.0 - tt * tt * (0.4 + 0.6 * tt)) * (0.6 + 0.4 * smoothstep(0.0, 0.12, tt));
  let e = max(hw, tx * 0.5);
  let cov = saturate((e - abs(x)) / (tx * 0.7) + 0.5) * min(1.0, hw * 2.6 / tx) * saturate((tip - t) / aa + 0.5);
  let xr = clamp(x / max(hw, 1e-4), -1.0, 1.0);
  let fold = select(-1.0, 1.0, Q.z > 0.5) * clamp(xr * 3.0, -1.0, 1.0);
  return vec4f(cov, (R.y - 0.5) * 1.0 + 0.35 * fold + (tt - 0.5) * 0.9, Q.w, fold * 0.6 + (Q.z - 0.5));
}
//
fn tfSpray(un: f32, t: f32, W: f32, fan: f32, len: f32, pitch: f32, aa: f32, tx: f32, s: u32) -> vec4f {
  let n = max(3.0, floor(2.0 * W / pitch + 0.5));
  let sw = 2.0 * fan / n;
  let u = (un * 0.5 + 0.5) * n + 64.0;
  let k = len / (2.0 * W / n);
  let gi = floor(u / 3.0); let G = tfR(tfH(vec2i(i32(gi), 9), s));
  let gr = 0.7 + 0.45 * G.x;
  let c1 = (floor(u) + 0.5 - 64.0) / n * 2.0 - 1.0;
  let A = tfCrisp(u, t / ((1.05 - 0.3 * min(c1 * c1, 1.5)) * gr), sw, 0.9, 0.65, 1.15, 0.2, 1.0 - smoothstep(0.75, 1.2, abs(c1)), aa, tx, s);
  let o2 = (t - 0.25) * k * 0.16;
  let u2 = u + o2 + 0.37; let c2 = (floor(u2) + 0.5 - o2 - 0.37 - 64.0) / n * 2.0 - 1.0;
  let B = tfCrisp(u2, t / ((1.05 - 0.25 * min(c2 * c2, 1.5)) * gr), sw, 0.72, 0.6, 1.2, 0.3, 0.8 - smoothstep(0.8, 1.4, abs(c2)) * 0.8, aa, tx, s + 7u);
  let o3 = (t - 0.25) * k * 0.2;
  let u3 = u * 0.9 - o3; let c3 = (floor(u3) + 0.5 + o3 - 57.6) / (n * 0.9) * 2.0 - 1.0;
  let C = tfCrisp(u3, t / (1.1 - 0.2 * min(c3 * c3, 1.5)), sw * 1.1, 0.7, 0.55, 1.2, 0.35, 0.65 - smoothstep(0.8, 1.5, abs(c3)) * 0.6, aa, tx, s + 13u);
  let core = step(abs(un), 0.75 * (1.0 - 0.5 * G.z)) * step(0.05 + 0.1 * G.w, t) * step(t, 0.3 + 0.2 * G.w);
  let cov = max(max(max(A.x, B.x), C.x), core);
  let gt = (G.y - 0.5) * 0.7;
  var tn = mix(-1.5, A.y + gt - 0.85, A.x); tn = mix(tn, B.y + gt * 0.5 + 0.2, B.x); tn = mix(tn, C.y + 0.95, C.x);
  var sd = mix(0.0, A.w, A.x); sd = mix(sd, B.w, B.x); sd = mix(sd, C.w, C.x);
  return vec4f(cov, tn, step(0.9, B.z) * B.x * (1.0 - C.x), sd);
}

//
fn tfClose(off: vec2f, sz: f32, r0: f32, r1: f32, keep: f32, nl: i32, tx: f32, s: u32, o0: TfT, lift: f32) -> TfT {
  var o = o0;
  let q = tfQ + off + tfQw;
  let cs = vec2f(sz * 1.1, sz);
  let g0 = q / cs; let i = vec2i(floor(g0)); let f = fract(g0);
  let cl = tfClass(tfF0, 0.8);
  let lv = clamp(log2(0.24 / (tx * 4.0)) + 0.001, 0.0, 3.0);
  let l0 = floor(lv); let lf = smoothstep(0.25, 0.75, lv - l0);
  let big = nl > 10;
  let kS = 1.0 - smoothstep(0.035, 0.06, tx);
  let pA = 0.24 / exp2(l0); let sA = u32(l0) * 1009u;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let row = i.y + y; let sl = tfH1(vec2i(row, 1), s + 3u);
    let gx = g0.x + sl; let cell = vec2i(i32(floor(gx)) + x, row); let id = tfH(cell, s); let r = tfR(id);
    if (r.w > keep) { continue; }
    let c = vec2f(f32(x), f32(y)) + 0.5 + (r.xy - 0.5) * 0.45;
    let d0 = (vec2f(fract(gx), f.y) - c) * cs;
    let lim = r1 * 1.9;
    if (dot(d0, d0) > lim * lim) { continue; }
    let r2 = tfR(tfH(cell, s + 17u));
    var sdc = tfS0;
    if (sdc < 1.0 + r1) { sdc = tfSoil(tfW + tfMx * (-d0.x) + tfMy * (-d0.y), cl); }
    let live = saturate((sdc + 0.05 + (r.x - 0.5) * 0.3) * 4.0);
    if (live <= 0.0) { continue; }
    let R = mix(r0, r1, r.z) * (1.0 + 0.08 * cl.x - 0.2 * cl.y) * mix(0.55, 1.0, live);
    let a = (r2.x - 0.5) * 0.9; let hd = vec2f(cos(a), sin(a));
    let d = tfTurn(d0, hd);
    let m = d / vec2f(R * 1.15, R);
    let m2 = dot(m, m);
    let dm = saturate(1.0 - m2 / 1.5);
    o.dome = max(o.dome, dm * dm * (0.75 + 0.35 * r.x) * min(lift, 1.0) * min(0.5 + R, 1.2));
    let ms = m;
    o.shade = max(o.shade, (1.0 - smoothstep(0.4, 1.6, dot(ms, ms))) * min(lift, 1.0));
    if (m2 > 2.6) { continue; }
    let key = (1.0 - m2 / 3.0) * (0.8 + 0.4 * r2.w) * lift + 0.05;
    if (key <= o.key && o.cov >= 0.99) { continue; }
    let e0 = d - vec2f(-0.45 * R, 0.0);
    var lc = 0.0; var lt = 0.0; var ln = vec2f(0.0); var dry = 0.0;
    for (var j = 0; j < nl; j++) {
      let fj = f32(j) / f32(nl - 1);
      let lid = id + u32(j) * 131u;
      let J = tfR(tfH(vec2i(j, 77), id));
      //
      let phi = (fract(f32(j) * 0.618 + r2.y) * 2.0 - 1.0) * select(0.95, 1.25, big) + (J.x - 0.5) * 0.6;
      let cp = cos(phi); let sp = sin(phi);
      let len = R * (0.75 + 0.65 * saturate(cp) * saturate(cp)) * (0.7 + 0.5 * J.y);
      let root = vec2f((J.z - 0.4) * 0.5, (fract(J.w * 3.1 + J.x) - 0.5) * select(0.9, 0.7, big) - sp * 0.15) * R;
      let v = e0 - root;
      let t = dot(v, vec2f(cp, sp)) / len;
      if (t < -0.1 || t > 1.5) { continue; }
      var ly = cp * v.y - sp * v.x;
      let tq = max(t, 0.0);
      ly -= (-sp * 0.25 + (J.w - 0.5) * 0.3) * tq * tq * len * 0.5;
      let W = R * (0.22 + 0.12 * J.w) * select(1.0, 0.75, big);
      let fan = W * (0.55 + 0.9 * tq);
      if (abs(ly) > fan * 1.6 + tx) { continue; }
      let aa = tx / len; let un = ly / fan;
      var B = vec4f(0.0);
      if (kS < 1.0) {
        //
        let hw = fan * 0.85 * (1.0 - tq * tq * 1.05) * smoothstep(-0.05, 0.2, t);
        B = vec4f(saturate((hw - abs(ly)) / tx + 0.5) * step(1e-4, hw), (tq - 0.5) * 0.8, 0.0, 0.0);
      }
      if (kS > 0.0) {
        var P = vec4f(0.0);
        if (lf < 1.0) { P = tfSpray(un, t, W, fan, len, pA, aa, tx, lid + sA); }
        if (lf > 0.0) { P = mix(P, tfSpray(un, t, W, fan, len, pA * 0.5, aa, tx, lid + sA + 1009u), lf); }
        B = mix(B, P, kS);
      }
      let cv = B.x;
      if (cv <= 0.0) { continue; }
      let val = B.y + 0.45 + (J.y - 0.5) * 0.8 + (fj - 0.5) * 0.9 + (smoothstep(0.0, 0.6, t) - 0.6) * 0.5;
      lt = select(val, mix(lt, val, cv), lc > 0.0);
      ln = mix(ln, vec2f(-sp, cp) * (B.w + (J.w - 0.5) * 1.2), cv);
      if (cv > 0.5 || lc <= 0.0) { dry = B.z; }
      lc = max(lc, cv);
    }
    lc *= 1.0 - smoothstep(2.3, 2.6, m2);
    if (lc <= 0.0) { continue; }
    let along = saturate(m.x * 0.5 + 0.5);
    let body = (0.9 + 0.15 * saturate(1.0 - m2)) * max(1.0 + lt * mix(0.7, 0.55, smoothstep(0.016, 0.032, tx)), 0.12) * (0.85 + 0.3 * fract(r.y * 3.7)) * mix(0.7, 1.05, saturate((lift - 0.6) / 0.6));
    if (key > o.key) {
      o.tone = select(body, mix(o.tone, body, lc), o.cov > 0.0); o.key = key; o.t = along; o.dry = dry;
      o.nrm = tfBack(m * 0.6 + ln * 0.8, hd);
    } else { o.tone = mix(body, o.tone, o.cov); }
    o.cov = max(o.cov, lc);
  } }
  return o;
}

//
fn tfSward(q: vec2f, pitch: f32, len: f32, spread: f32, tx: f32, s: u32) -> vec2f {
  var o = vec2f(0.0);
  for (var k = 0; k < 3; k++) {
    let sk = (f32(k) - 1.0) * spread * 0.5;
    let cs = cos(sk); let sn = sin(sk);
    var w = vec2f(cs * q.x + sn * q.y, cs * q.y - sn * q.x) / vec2f(len * 0.5, pitch * 1.4) + f32(k) * 13.7;
    let lane = i32(floor(w.y));
    w.x += tfH1(vec2i(lane, k), s) * 7.0;
    let fy = fract(w.y) - 0.5;
    for (var b = 1; b >= 0; b--) {
      let cx = floor(w.x) - f32(b);
      let R = tfR(tfH(vec2i(i32(cx), lane), s + u32(k) * 3u));
      let t = (w.x - cx) * 0.5 / (0.7 + 0.3 * R.x);
      if (t > 1.0) { continue; }
      let y = (fy - (R.y - 0.5) * 0.3 - (R.z - 0.5) * 0.4 * t * t) * pitch * 1.4;
      let hw = pitch * (0.32 + 0.2 * R.w) * (1.0 - t * t) * smoothstep(0.0, 0.3, t);
      let e = max(hw, tx * 0.5);
      let cv = saturate((e - abs(y)) / tx + 0.5) * min(1.0, hw * 2.0 / tx);
      o = vec2f(max(o.x, cv), mix(o.y, (t - 0.45) * 1.2 + (R.z - 0.5) * 0.8, cv));
    }
  }
  return o;
}

//
fn tfLevel(tx: f32) -> vec2f {
  var M = array<vec2f, 9>(vec2f(1.176, 1.135), vec2f(1.158, 1.135), vec2f(1.127, 1.146), vec2f(1.119, 1.069), vec2f(1.024, 1.034), vec2f(0.926, 0.968), vec2f(1.021, 0.974), vec2f(1.021, 0.974), vec2f(1.021, 0.974));
  let l = clamp(log2(tx * 512.0), 0.0, 8.0); let i = min(i32(l), 7);
  return mix(M[i], M[i + 1], l - f32(i));
}

fn dTurf(p: vec2f, tx: f32, pr: u32) -> Detail {
  var D = detailInit();
  let s = 300u + pr * 977u;
  let W3 = vec3f(TF_WIND.x, 0.0, TF_WIND.y);
  var wind = vec2f(dot(W3, sxRU(pr)), dot(W3, sxRV(pr)));
  if (pr > 0u) { wind.y -= select(0.9, 0.35, pr > 4u); }
  wind = normalize(wind + vec2f(1e-3, 0.0));
  let q = tfTurn(p, wind);

  let wall = pr > 0u && pr < 5u;
  let sh = select(vec2f(0.0), vec2f(0.5, -0.5), wall);
  let w = tfTurn(gWorld.xz + sh * (gWorld.y - 16.0), TF_WIND);
  let G = tfGround(gWorld.xz);
  tfW = w; tfQ = q; tfG = G;
  let ux = tfBack(vec2f(1.0, 0.0), wind); let uy = tfBack(vec2f(0.0, 1.0), wind);
  let U3 = sxRU(pr); let V3 = sxRV(pr);
  let X3 = U3 * ux.x + V3 * ux.y; let Y3 = U3 * uy.x + V3 * uy.y;
  tfMx = tfTurn(X3.xz + sh * X3.y, TF_WIND); tfMy = tfTurn(Y3.xz + sh * Y3.y, TF_WIND);
  tfWear = G.y * 0.75 + (1.0 - smoothstep(14.0, 26.0, distance(gWorld.xz, SX_TOWER.xy))) * 0.2;

  let F0 = tfField(w);
  let fr = tfFray(w, tx);
  let F = F0 + vec2f(fr, -fr);
  let e = 0.03 + tx * 0.6;
  let cl0 = tfClass(F, e);
  let csoft = tfClass(F0, 0.5);

  //
  let kR = 1.0 - smoothstep(0.3, 0.7, tx);
  var rim = vec2f(0.0);
  if (abs(F0.x) < 1.4 && kR > 0.0) {
    let er = 0.2 + tx * 0.6; let st = max(0.4, tx);
    let here = 1.0 - smoothstep(-er, er, F0.x);
    let gx = 1.0 - smoothstep(-er, er, tfField(w + vec2f(st, 0.0)).x) - here;
    let gy = 1.0 - smoothstep(-er, er, tfField(w + vec2f(0.0, st)).x) - here;
    rim = vec2f(gx, gy) * (0.4 / st) * kR;
  }

  //
  let k1 = tfF(1.0, tx); let k2 = tfF(0.4, tx); let k3 = tfF(0.13, tx);
  var soilD = tfSoil(w, csoft); tfF0 = F0; tfS0 = soilD;
  if (abs(soilD) < 0.8) {
    if (k2 > 0.0) { soilD += (tfZ(w / vec2f(0.6, 0.4), 443u) * 0.26 + (abs(tfN(w / 0.5, 449u)) - 0.3) * 0.35) * k2; }
    if (k3 > 0.0) { soilD += tfZ(w / vec2f(0.3, 0.1), 444u) * 0.16 * k3 + tfZ(w / vec2f(0.12, 0.04), 445u) * 0.07 * tfF(0.045, tx); }
  }

  //
  let kT = smoothstep(6.5, 11.0, 0.8 / tx);
  var T = TfT(0.0, 1.0, 0.5, vec2f(0.0), 0.0, 0.0, 0.0, 0.0);
  if (kT > 0.0) {
    tfQw = vec2f(tfN(q / 6.0, s + 70u), tfN(q / 6.0 + 17.0, s + 71u)) * 0.5;
    //
    T = tfClose(vec2f(0.3, 0.7), 2.0, 0.75, 1.0, 0.8, 18, tx, s + 80u, T, 1.4);
    T = tfClose(vec2f(0.7, 0.4), 1.3, 0.42, 0.58, 0.4, 12, tx, s + 85u, T, 1.1);
    T = tfClose(vec2f(0.1, 0.2), 0.58, 0.24, 0.38, 1.0, 9, tx, s + 90u, T, 0.8);
  }
  let tc_ = T.cov * kT;
  let kB = smoothstep(1.2, 2.2, 0.07 / tx);
  let lush = cl0.x; let dry = cl0.y;

  //
  let farK = smoothstep(0.03, 0.12, tx);
  let amp = mix(0.3, 1.0, farK);
  var pt = 1.0 + amp * (TF_PL * lush + TF_PD * dry + TF_P0);
  let kC = tfF(0.9, tx);
  var clump = 0.0;
  if (kC > 0.0) {
    let cn = dN(w / vec2f(1.8, 1.3), 451u);
    clump = smoothstep(-0.08 - tx * 0.5, 0.08 + tx * 0.5, cn) * 2.0 - 1.0;
    let inner = (0.6 + 0.6 * lush - 0.5 * dry) * kC * (1.0 - 0.6 * kT);
    pt *= 1.0 + clump * 0.16 * inner;
  }

  var tt = 1.0; var cav = 1.0; var raw = 1.0;
  if (kT > 0.0) {
    var gap = 0.7 - 0.35 * T.shade;
    if (T.cov < 0.99) {
      let gp = max(0.035, 0.035 * exp2(ceil(log2(tx / 0.016) - 0.01)));
      let A = tfSward(q, gp, gp * 11.0, 0.9, tx, s + 61u);
      let B = tfSward(q + 7.3, gp * 1.6, gp * 14.0, 1.2, tx, s + 67u);
      gap = (0.7 - 0.35 * T.shade) * max(0.3, 1.0 + 0.5 * (A.y * A.x + (A.x - 0.75) * 0.6) + 0.4 * (B.y * B.x + (B.x - 0.75) * 0.6));
    }
    raw = mix(gap, T.tone * 1.15, T.cov);
    let mean = tfLevel(tx).x + TF_ML * csoft.x + TF_MD * csoft.y;
    tt = mix(1.0, raw / mean, kT * mix(0.95, TF_TC, smoothstep(0.016, 0.05, tx)) * (1.0 - 0.25 * csoft.y));
    cav = mix(1.0, mix(0.88 - 0.1 * T.shade * kB, 1.0, T.cov), kT);
  }

  var hue = vec3f(1.0) + lush * vec3f(-0.08, 0.03, 0.03) + dry * vec3f(0.08, -0.02, -0.05);
  hue += (tc_ * smoothstep(0.5, 1.0, T.t)) * vec3f(0.04, -0.005, -0.04);
  hue += T.dry * tc_ * vec3f(0.15, -0.02, -0.05);
  let gain = tfLevel(tx).y;
  hue *= TF_HUE;
  var col = hue * max(pt * tt, 0.15) * gain;

  let soil = dCover(soilD, max(tx, 0.008)) * (1.0 - tc_);
  let lip = (1.0 - smoothstep(0.0, 0.06 + tx, soilD)) * (1.0 - soil);
  col *= 1.0 - 0.2 * lip * k2 * (1.0 - tc_);
  if (soil > 0.0) {
    var earth = vec3f(0.9, 0.6, 0.62) * gain;
    let depth = smoothstep(0.0, 0.15, -soilD);
    earth *= 0.75 + 0.3 * depth;
    earth *= 1.0 + 0.18 * tfN(w / 0.8, 446u) * k1;
    let kP = tfS(0.08, tx);
    if (kP > 0.0) {
      //
      let cq = w / vec2f(0.22, 0.17); let c0 = tfN(cq, 447u);
      earth *= 1.0 + 0.2 * c0 * kP;
      let kP2 = tfS(0.03, tx);
      if (kP2 > 0.0) {
        let dq = w / 0.07 + 5.0; let d0 = tfN(dq, 450u);
        earth *= 1.0 + 0.16 * d0 * kP2 + 0.15 * tfZ(w / 0.025, 452u) * tfS(0.012, tx);
        let V = dPits(p, 0.3, 0.15, 0.25, tx, s + 51u);
        earth = mix(earth, vec3f(0.95, 0.78, 1.0) * gain * (0.75 + 0.3 * V.w) * (1.0 - 0.35 * V.y), V.x * kP2 * 0.8);
      }
      //
      let near = 1.0 - smoothstep(0.0, 0.2, -soilD);
      let A = tfSward(q, 0.06, 0.5, 0.9, tx, s + 55u);
      earth = mix(earth, col * (0.85 + 0.3 * A.y), saturate(A.x * 1.2 - (1.0 - near) * 0.6) * kP * 0.85 * near);
      let kA = tfS(0.02, tx);
      if (kA > 0.0) { let B = tfSward(q + 2.0, 0.02, 0.25, 1.2, tx, s + 56u); earth = mix(earth, col * 0.8, B.x * kA * 0.6 * near); }
    }
    col = mix(col, earth, soil);
    cav = mix(cav, 0.85 + 0.15 * depth, soil);
  }

  //
  let base = 0.035 + 0.04 * csoft.x - 0.015 * csoft.y;
  let hgt = min((base + mix(TF_HM, T.dome, kT) * 0.06) * smoothstep(-0.1, 0.3 + tx, tfS0), 0.15);
  let n = tfBack(T.nrm * mix(0.45, 0.55, kB) * tc_, wind);
  let rank = 0.5 + clump * 0.3 * kC * (1.0 - kT) + (lush - dry) * 0.1 + (T.cov - TF_CM + 0.12 * smoothstep(0.032, 0.062, tx)) * 0.6 * kT + 0.01;

  col = select(col, 1.8 + 0.7 * (1.0 - exp(-(col - 1.8) / 0.7)), col > vec3f(1.8));
  D.color = min(col, vec3f(2.5)); D.height = hgt; D.cavity = cav; D.metal = saturate(rank - 0.3 * soil); D.variance = 0.0; D.rough = saturate(soil) * 0.5;
  let rw = tfBack(rim, TF_WIND) * (0.45 * (1.0 - 0.5 * kT)); let r3 = vec3f(rw.x, 0.0, rw.y);
  D.tilt = -n + vec2f(dot(r3, U3), dot(r3, V3));
  return D;
}

//
//
//
//

//
//
const MS_RUN = 0.72;       //
const MS_WET = 0.58;       //
const MS_POOL = 0.45;      //
const MS_TOWER = 1.0;      //
const MS_WALL = 1.15;      //
const MS_SILL = 1.0;       //
const MS_NEAR = 0.6;       //
const MS_METAL = 1.0;      //
const MS_SHADE = 0.45;      //
const MS_LIFT = 1.0;       //
const MS_LIFT_T = 1.4;     //
const MS_LIFT_S = 0.15;    //
const MS_LIFT_B = 0.28;    //
const MS_LIFT_W = 0.4;     //
const MS_LIFT_TIDE = 0.35; //
const MS_LIFT_P = 0.22;    //
const MS_GAIN_T = 0.06;    //
const MS_GAIN_W = 0.05;    //
const MS_GAIN_N = 0.0;     //
const MS_BASE = 7.0;       //
const MS_TIDE = 3.6;       //
const MS_COURSE = 0.7;     //
const MS_BLOCK = 0.1;      //
const MS_CLOSE = 1.0;      //
const MS_SALT = 0.5;       //
const MS_LICHEN = 0.85;    //

const MS_NECK = 52.95;   //
const MS_OFF = 34.7;     //

fn msWrap(d: f32) -> f32 { return d - 48.0 * round(d / 48.0); }
//
fn msRing(u: f32, f: f32, y: f32, s: u32) -> f32 { let a = u * (6.2831853 / 48.0); return dN(vec2f(cos(a), sin(a)) * f + vec2f(y, y * 0.7), s); }
fn msS(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }

//
struct MsB { id: u32, q: vec2f, hs: vec2f, ax: vec2f, kind: u32, c: vec2f, dep: f32, side: u32, sure: f32 };
//
//
fn msBlock(p: vec2f) -> MsB {
  var o = MsB(0u, vec2f(0), vec2f(1), vec2f(1, 0), 0u, p, gDepth, 0u, 1.0);
  var rake = 1e9; var rakeD = 0.0;
  var c = vec2i(floor(p));
  if (gPr == 5u) { c.x = ((c.x % 48) + 48) % 48; }
  let h = bHash(gPr, c, 0); let a = sxBlk[h * 2u]; let n = min(sxBlk[h * 2u + 1u], 128u);
  var best = 1e9;
  for (var i = 0u; i < n; i++) {
    let b = sxBlk[a + i]; let fl = sxBlk[b + 7u];
    if ((fl & 15u) != gPr) { continue; }
    let dep = bf(b + 6u); let dz = abs(dep - gDepth);
    var d = p - vec2f(bf(b), bf(b + 1u));
    if (gPr == 5u) { d.x = msWrap(d.x); }
    let ax = vec2f(bf(b + 4u), bf(b + 5u)); let hs = vec2f(bf(b + 2u), bf(b + 3u));
    let q = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x)));
    let e = abs(q) - hs; let od = max(e.x, e.y);
    if (od > 0.04) { continue; }
    let kind = fl >> 8u;
    var rk = dz + max(od, 0.0) * 20.0 + hs.x * hs.y * 0.05;
    if (gPr != 5u) {
      rk += select(0.3, 0.0, (kind & 2u) != 0u) + select(0.0, 1.0, hs.y > 1.3 && gPr != 0u);
      if (dz > gTol) { rk += 50.0; }
      //
      if (gPr != 0u && kind == 1u && hs.y > 0.5 && hs.x > 0.5 && dz < rake) { rake = dz; rakeD = dep; }
    } else if (dz > gTol) { continue; }
    if (rk < best) { best = rk; o = MsB(sxBlk[b + 8u], q, hs, ax, kind, p - d, dep, (fl >> 4u) & 1u, 1.0); }
  }
  if (o.id != 0u && gPr != 5u && gPr != 0u) {
    if (rake < 1e8 && abs(rakeD - o.dep) < 1.5) { o.sure = 0.0; }
    if (o.hs.y > 0.75 || o.hs.x > 1.9 || ((o.kind & 2u) == 0u && o.hs.y > 0.55)) { o.sure = 0.0; }
  }
  return o;
}

//
//
fn msEnd(x: f32, y: f32, dep: f32, side: u32, dir: f32, reach: f32) -> f32 {
  var end = y; var d = dep;
  let ci = i32(floor(x)); let j0 = i32(floor(y)); let dj = i32(dir);
  let n = i32(ceil(reach)) + 1;
  for (var k = 0; k < n; k++) {
    let j = j0 + k * dj;
    let h = bHash(gPr, vec2i(ci, j), 0); let a = sxBlk[h * 2u]; let cnt = min(sxBlk[h * 2u + 1u], 64u);
    var nb = end; var nd = d;
    for (var i = 0u; i < cnt; i++) {
      let b = sxBlk[a + i]; let fl = sxBlk[b + 7u];
      if ((fl & 31u) != (gPr | (side << 4u))) { continue; }
      if (abs(bf(b) - x) > bf(b + 2u) + 0.06) { continue; }
      let fd = bf(b + 6u); if (abs(fd - d) > 1.5) { continue; }
      let cy = bf(b + 1u); let hy = bf(b + 3u);
      let near = (cy - end) * dir - hy; let far = cy + hy * dir;
      if (near < 0.9 && (far - nb) * dir > 0.0) { nb = far; nd = fd; }
    }
    end = nb; d = nd;
    if ((end - y) * dir > reach) { return y + dir * (reach + 1.0); }
    let edge = select(f32(j), f32(j + 1), dir > 0.0);
    if ((edge - end) * dir > 0.9) { break; }
  }
  return end;
}

//
//
//
fn msRun(dx: f32, fall: f32, len: f32, w: f32, tx: f32, s: u32) -> f32 {
  if (fall < -0.3 || fall > len) { return 0.0; }
  if (abs(dx) > w * 1.9 + tx + 0.2) { return 0.0; }
  let t = saturate(fall / len);
  let o = f32(s & 255u) * 0.73;
  let sway = dN(vec2f(fall / 4.0, o), s) * 0.3 * w * t;
  let x = dx - sway;
  let kr = dFade(0.45, tx);
  let rill = dN(vec2f(x / 0.4 + o, fall / 6.0), s + 2u);
  let fine = dN(vec2f(x / 0.1 + o, fall / 2.0), s + 3u) * dFade(0.12, tx);
  let hw = w * (1.2 - 0.7 * t) * (0.9 + 0.25 * dN(vec2f(fall / 2.0, o + 5.0), s + 1u));
  let soft = max(tx * 1.2, 0.06 + 0.35 * w * (0.35 + t));
  let edge = abs(x) - hw * (1.0 + 0.45 * rill * t * kr);
  let body = saturate(0.5 - edge / soft);
  //
  let core = mix(0.85, 1.0, 1.0 - msS(0.2, 1.0, abs(x) / max(hw, 0.01)));
  let split = mix(1.0, saturate(0.8 + 1.2 * rill), msS(0.25, 0.95, t) * kr);
  let tail = (1.0 - msS(0.5, 1.0, t + rill * 0.3 * kr + fine * 0.1)) * (1.0 - 0.2 * t);
  return saturate(body * core * split * tail * msS(-0.3, 0.0, fall) * (1.05 + 0.3 * fine));
}

//
fn msLedge(p: vec2f, src: f32, n: f32, reach: f32, dens: f32, wid: f32, phase: f32, tx: f32, s: u32) -> vec2f {
  let fall = src - p.y;
  if (fall < -0.3 || fall > reach) { return vec2f(0.0); }
  let cw = 48.0 / n; let g = (p.x - phase) / cw; let i0 = floor(g);
  var m = 0.0; var ex = 0.0;
  for (var k = -2; k <= 2; k++) {
    let i = i0 + f32(k); let iw = i32(((i32(i) % i32(n)) + i32(n)) % i32(n));
    let id = dHu(vec2i(iw, 7), s); let R = dR4(id);
    let cu = (i + 0.5) * cw + phase;
    //
    let grp = msS(-0.35, 0.3, msRing(cu, 2.6, f32(s & 15u), s + 9u));
    if (R.x > dens * (0.45 + 0.75 * grp)) { continue; }
    let len = reach * (0.3 + 0.7 * R.y) * (0.7 + 0.3 * grp);
    let dx = (g - i - 0.5 - (R.z - 0.5) * 0.7) * cw;
    let w = cw * wid * (0.45 + 1.0 * R.w) * (0.8 + 0.4 * grp);
    if (abs(k) < 2 || w > cw * 0.35) { m = max(m, msRun(dx, fall, len, w, tx, id) * (0.8 + 0.2 * fract(R.w * 7.3))); }
    //
    ex += w / cw * 0.5 * max(1.0 - abs(dx) / (2.0 * cw), 0.0) * (1.0 - msS(len * 0.4, len * 1.05, fall));
  }
  //
  ex += dens * wid * 0.5 * (1.0 - msS(reach * 0.25, reach * 0.8, fall));
  return vec2f(m, ex);
}

//
fn msWin(i: i32) -> vec4f {
  var W = array<vec4f, 10>(
  vec4f(34.38, 24.35, 1.73, 3.25),
  vec4f(44.69, 28.05, 1.87, 3.25),
  vec4f(19.10, 29.20, 1.90, 3.25),
  vec4f(5.09, 29.20, 1.90, 3.25),
  vec4f(27.88, 36.75, 2.13, 2.95),
  vec4f(39.34, 40.05, 2.23, 2.95),
  vec4f(2.80, 44.75, 2.38, 2.95),
  vec4f(23.68, 44.75, 2.38, 2.95),
  vec4f(13.37, 40.05, 2.23, 2.95),
  vec4f(33.23, 48.05, 2.47, 2.95));
  return W[i];
}

struct MsW { run: f32, wet: f32, salt: f32, lich: f32, lift: f32, keep: f32, sill: f32, sl: f32 };

fn msTower(p: vec2f, tx: f32, jog: f32) -> MsW {
  var o = MsW(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let a = p.x * (6.2831853 / 48.0);
  let expo = 0.5 - 0.5 * dot(vec2f(cos(a), sin(a)), vec2f(0.94, 0.34));
  let q = vec2f(p.x + jog, p.y);
  var run = 0.0; var lift = 0.0;
  if (p.y < MS_NECK + 0.3) {
    let upper = p.y > MS_OFF;
    let src = select(MS_OFF, MS_NECK, upper);
    let fall = src - p.y;
    var A: vec2f; var Bq: vec2f; var C: vec2f;
    if (upper) {
      //
      A = msLedge(q, src, 12.0, 16.0, 0.85, 0.3, 0.4, tx, 611u);
      Bq = msLedge(q, src, 20.0, 10.0, 0.4, 0.28, 0.0, tx, 617u);
      C = msLedge(q, src, 40.0, 6.0, 0.35, 0.3, 0.6, tx, 623u);
    } else {
      //
      A = msLedge(q, src, 12.0, 12.0, 0.75, 0.3, 0.6667, tx, 631u);
      Bq = msLedge(q, src, 18.0, 8.0, 0.35, 0.28, 0.6667, tx, 637u);
      C = msLedge(q, src, 36.0, 5.0, 0.3, 0.3, 0.6667, tx, 641u);
    }
    run = max(A.x, max(Bq.x * 0.9, C.x * 0.8));
    //
    let fr = 0.8 + 1.2 * (msRing(p.x, 6.0, src, 645u) + 0.5);
    run = max(run, 0.6 * (1.0 - msS(fr * 0.3, fr, fall)));
    lift = (A.y + 0.6 * Bq.y + 0.4 * C.y) * select(0.6, 0.5, upper) + 0.15 * (1.0 - msS(0.0, 2.5, fall));
  }
  //
  var salt = 0.0;
  for (var i = 0; i < 10; i++) {
    let W = msWin(i); let dx = msWrap(q.x - W.x); let fall = W.y - p.y;
    if (abs(dx) > W.z + 3.0 || fall < -W.w - 1.0 || fall > 10.0) { continue; }
    let s = 700u + u32(i) * 13u;
    let reach = select(9.0, min(9.0, W.y - 35.4), W.y > 35.0);
    //
    let arch = (W.w - 0.4) * sqrt(saturate(1.0 - (dx * dx) / (W.z * W.z * 0.9)));
    let inside = (1.0 - msS(W.z * 0.55, W.z * 0.9, abs(dx))) * (1.0 - msS(-0.15, 0.05, fall)) * (1.0 - msS(arch - 0.6, arch + 0.2, -fall));
    o.keep = max(o.keep, inside);
    if (fall > -0.3) {
      let R = dR4(dH(s));
      //
      let sh = abs(dx) / W.z;
      var m = msRun(dx + (R.z - 0.5) * 0.4, fall, reach * 0.55, W.z * 0.55, tx, s) * 0.75 * (1.0 - msS(0.3, 1.0, sh));
      for (var j = 0; j < 3; j++) {
        let Q = dR4(dH(s + 20u + u32(j)));
        let x0 = (f32(j) - 1.0) * W.z * 0.68 + (Q.x - 0.5) * 0.6;
        let lj = select(0.4 + 0.3 * Q.y, 0.85 + 0.15 * Q.y, j == (i * 2) % 3);
        m = max(m, msRun(dx - x0, fall, reach * lj, 0.4 + 0.25 * Q.z, tx, s + 30u + u32(j) * 4u) * (0.8 + 0.2 * Q.w));
      }
      o.sill = max(o.sill, m);
      o.sl = max(o.sl, (1.0 - msS(W.z * 0.3, W.z + 3.0, abs(dx))) * (1.0 - msS(reach * 0.3, reach, fall)) * msS(-0.3, 0.6, fall));
      //
      salt = max(salt, msRun(abs(dx) - W.z - 0.5, fall - 0.2, 4.0, 0.6, tx, s + 5u) * step(0.35, R.w) * 0.8);
    }
  }
  //
  let dd = abs(msWrap(p.x - 13.37));
  let da = 23.6 + 2.2 * sqrt(saturate(1.0 - dd * dd / 5.0));
  o.keep = max(o.keep, (1.0 - msS(1.5, 2.2, dd)) * msS(19.0, 19.5, p.y) * (1.0 - msS(da - 0.6, da + 0.3, p.y)));
  //
  let stop = select(1.0, msS(35.9, 36.6, p.y), p.y > MS_OFF);
  run *= (1.0 - 0.8 * o.keep) * stop; o.sill *= (1.0 - 0.8 * o.keep) * stop;
  //
  let tongue = msRing(p.x, 4.0, 3.0, 651u) * 2.4 + dN(vec2f(p.x / 1.4, 1.5), 652u) * 1.6;
  let wl = 18.0 + MS_BASE + 2.0 * (expo - 0.5) + tongue;
  let wick = dN(vec2f(p.x / 0.5, 4.5), 655u) * 0.8 * dFade(0.5, tx);
  o.wet = (1.0 - msS(wl - 2.0, wl + 1.5, p.y - wick)) * (1.0 - 0.4 * o.keep);
  //
  let sz = msS(-0.1, 0.3, msRing(p.x, 2.2, 7.0, 653u)) * msS(0.3, 0.6, expo);
  o.salt = max(salt, sz * msS(wl - 0.5, wl + 0.8, p.y) * (1.0 - msS(wl + 2.5, wl + 5.0, p.y))) * (1.0 - o.keep);
  //
  let lz = msS(-0.35, 0.1, msRing(p.x, 2.5, 11.0, 654u)) * (1.0 - msS(0.7, 0.95, expo));
  o.lich = lz * max(msS(35.3, 35.8, p.y) * (1.0 - msS(38.5, 41.0, p.y)), msS(wl, wl + 1.5, p.y) * (1.0 - msS(31.0, 33.0, p.y))) * (1.0 - o.keep);
  o.run = run; o.lift = lift;
  return o;
}

fn msWall(p: vec2f, B: MsB, tx: f32, jog: f32, s: u32) -> MsW {
  var o = MsW(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  //
  let tongue = dN(vec2f(p.x / 4.0, 0.5), s + 1u) * 1.0 + dN(vec2f(p.x / 0.9, 2.5), s + 2u) * 0.9;
  let wl = MS_TIDE + tongue;
  var wet = 1.0 - msS(wl - 0.6, wl + 0.4, p.y);
  var salt = msS(-0.05, 0.3, dN(vec2f(p.x / 6.0, 4.5), s + 3u)) * msS(wl - 0.2, wl + 0.5, p.y) * (1.0 - msS(wl + 1.2, wl + 2.4, p.y));
  var lich = 0.0;
  if (B.id != 0u && p.y > 1.0) {
    let reach = 8.0;
    //
    let cw = 4.0; let x = p.x + jog; let i = floor(x / cw);
    let id = dHu(vec2i(i32(i), 11), s + 5u); let R = dR4(id);
    let cx = (i + 0.5) * cw; let dx = x - cx;
    var run = 0.0; var lift = 0.0;
    let top = msEnd(cx, p.y, B.dep, B.side, 1.0, reach);
    if (top - p.y <= reach) {
      let fall = top - 0.45 - p.y;
      let inC = 1.0 - msS(cw * 0.36, cw * 0.5, abs(dx));
      let grp = msS(-0.4, 0.3, dN(vec2f(cx / 9.0, 8.5), s + 6u));
      //
      let fr = 0.5 + 1.2 * (dN(vec2f(p.x / 1.5, 3.3), s + 8u) + 0.5);
      run = 0.55 * (1.0 - msS(fr * 0.2, fr, fall)) * msS(-0.3, 0.0, fall);
      let x1 = (R.z - 0.5) * 1.3;
      if (R.x < 0.75 + 0.25 * grp) {
        let len = (reach - 0.6) * (0.55 + 0.45 * R.y);
        run = max(run, msRun(dx - x1, fall, len, 0.65 + 0.45 * R.w, tx, id));
        lift = (1.0 - msS(len * 0.4, len, fall)) * msS(-0.5, 0.3, fall);
      }
      let R2 = dR4(dH(id + 3u));
      if (R2.x < 0.75) {
        run = max(run, msRun(dx + select(-1.1, 1.1, x1 > 0.0) + (R2.z - 0.5) * 0.4, fall, 2.5 + 3.5 * R2.y, 0.3 + 0.2 * R2.w, tx, id + 9u) * 0.85);
      }
      run *= inC; lift *= 1.0 - msS(0.0, cw * 0.5, abs(dx)) * 0.6;
    }
    o.run = run * (1.0 - 0.6 * wet); o.lift = lift;
    lich = msS(0.0, 0.35, dN(vec2f(p.x / 5.0, p.y / 4.0), s + 7u)) * msS(7.5, 9.5, p.y);
  }
  //
  if (p.y > 16.0 && p.y < 30.0) {
    let ax = sxAxis(gPr);
    let xz = vec2f(ax.x * p.x - ax.z * B.dep, ax.z * p.x + ax.x * B.dep);
    let house = msS(28.0, 29.5, xz.x) * (1.0 - msS(44.5, 46.0, xz.x)) * msS(-23.0, -21.5, xz.y) * (1.0 - msS(-13.0, -12.0, xz.y));
    wet = max(wet, house * 0.7 * (1.0 - msS(17.0, 18.4, p.y - tongue * 0.5)));
    o.run *= 1.0 - 0.3 * house;
  }
  o.wet = wet; o.salt = salt; o.lich = lich * (1.0 - wet);
  return o;
}

//
struct MsG { d1: f32, e: f32, o: vec2f, r: vec4f };
//
fn msGrain(p: vec2f, s: u32) -> MsG {
  let i = vec2i(floor(p)); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var bo = vec2f(0); var bh = 0u;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let h = dHu(i + g, s);
    let o = f - (vec2f(g) + 0.1 + vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0 * 0.8);
    let d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; bo = o; bh = h; } else if (d < d2) { d2 = d; }
  } }
  return MsG(sqrt(d1), sqrt(d2) - sqrt(d1), bo, dR4(dH(bh + 57u)));
}
//
fn msMineral(r: vec4f, cl: f32) -> vec2f {
  let x = r.x + cl;
  if (x < 0.12) { return vec2f(-0.75, 0.0); }                //
  if (x < 0.42) { return vec2f(-0.14 + 0.1 * r.y, -0.7); }   //
  return vec2f(0.14 + 0.12 * r.y, r.z);                      //
}

//
//
fn msPeck(q: vec2f, sz: f32, dir: f32, spread: f32, stretch: f32, dens: f32, s: u32) -> vec3f {
  let g = q / sz; let i = vec2i(floor(g)); let f = fract(g);
  var best = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = vec2i(x, y); let hh = dHu(i + c, s); let R = dR4(hh);
    let R2 = dR4(dH(hh + 5u));
    if (R2.x > dens) { continue; }
    let o = f - (vec2f(c) + R.xy);
    let an = dir + (R.z - 0.5) * spread;
    let ax = vec2f(cos(an), sin(an)); let ay = vec2f(-ax.y, ax.x);
    let L = 0.55 + 0.45 * R.w; let Wd = L / (stretch * (0.8 + 0.4 * R2.z));
    let u = dot(o, ax) / L;
    if (abs(u) >= 1.0) { continue; }
    let t = u * 0.5 + 0.5;                       //
    let wprof = min(1.0, sqrt(t * 4.0)) * (1.0 - t * t);
    let v = dot(o, ay) / (Wd * max(wprof, 0.08));
    if (abs(v) >= 1.0) { continue; }
    let amp = 0.5 + 0.5 * R2.y;
    let dep = (1.0 - t) * min(1.0, t * 5.0) * (1.0 - v * v) * amp * 1.3;
    if (dep > best.x) {
      //
      let fl = select(0.3, -1.0, t < 0.16);
      best = vec3f(min(dep, 1.0), (ay * sign(v) * (0.3 + 0.7 * abs(v)) + ax * fl) * amp * (1.0 - 0.7 * t));
    }
  } }
  return best;
}

//
fn msRose(d: vec2f, rad: f32, tx: f32, s: u32) -> f32 {
  let a = atan2(d.y, d.x + 1e-6); let c = vec2f(cos(a), sin(a));
  let o = vec2f(f32(s & 255u), f32((s >> 8u) & 255u)) * 0.37;
  let k = dFade(rad * 0.25, tx);
  //
  let sc = sqrt(abs(dN(c * 2.6 + o, s + 1u)) + 0.02) - 0.5;
  let lob = dN(c * 1.1 + o, s) * 0.22 + sc * 0.35 * k + dN(c * 6.0 + o, s + 3u) * 0.06 * dFade(rad * 0.1, tx);
  return length(d) - rad * (1.0 + lob);
}
//
fn msHold(size: f32, tx: f32) -> f32 { return msS(1.0, 3.0, size / tx); }

fn dStone(p: vec2f, tx: f32, pr: u32) -> Detail {
  var D = detailInit();
  let B = msBlock(p);
  let top = pr == 0u; let twr = pr == 5u;
  let s = 600u + pr * 977u;
  //
  let farK = msS(-6.0, -3.3, log2(tx));
  let has = B.id != 0u;

  let id = dH(B.id * 7919u + pr);
  let own = B.sure > 0.5 && has;
  let R = select(vec4f(0.5), dR4(id), own); let R2 = select(vec4f(0.5, 0.5, 0.5, 0.5), dR4(dH(id + 1u)), own); let R3 = select(vec4f(0.5), dR4(dH(id + 2u)), own);
  let dressed = (B.kind & 1u) != 0u;
  let held = (B.kind & 2u) != 0u;
  let q = B.q; let hs = B.hs; let mn = min(hs.x, hs.y);
  let ed = hs - abs(q); let e = min(ed.x, ed.y);
  let onX = ed.x < ed.y;
  let sg = select(vec2f(-1.0), vec2f(1.0), q > vec2f(0.0));
  let en = select(vec2f(0.0, sg.y), vec2f(sg.x, 0.0), onX);
  //
  let trim = has && ((!held && (twr || dressed)) || (twr && B.c.y > MS_NECK));
  let plain = select(0.0, 1.0, has && !trim && mn > 0.12) * B.sure;

  //
  var W = MsW(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let jog = select(0.0, (dH1(vec2i(i32(floor(B.c.y * 3.0)), 5), s) - 0.5) * 0.08, own && twr);
  var L = 0.0;      //
  var tint = vec3f(1.0);
  var dep = 0.0; var rough = 0.0; var cav = 1.0; var h = 0.0; var tilt = vec2f(0.0);
  let kw = mix(MS_NEAR, 1.0, farK);
  var dry = 1.0; var dark = 0.0;
  if (twr) {
    W = msTower(p, tx, jog);
    let k = MS_TOWER * kw;
    let ks = MS_TOWER * MS_SILL * mix(max(MS_NEAR, 0.8), 1.0, farK);
    let kb = k * mix(0.6, 1.0, farK);
    let nearB = 1.0 - msS(18.0 + MS_BASE - 3.0, 18.0 + MS_BASE + 9.0, p.y);
    dry += MS_GAIN_T * k + MS_LIFT * (MS_LIFT_T * W.lift * k + MS_LIFT_S * W.sl * ks + MS_LIFT_B * nearB * kb);
    let rr = max(W.run * k, W.sill * ks);
    dark = 1.0 - (1.0 - saturate(MS_RUN * rr)) * (1.0 - saturate(MS_WET * W.wet * kb));
    W.run = max(W.run, W.sill);
  } else if (!top) {
    W = msWall(p, B, tx, jog, s);
    let k = MS_WALL * mix(max(MS_NEAR, 0.75), 1.0, farK);
    let nearT = 1.0 - msS(MS_TIDE - 0.5, MS_TIDE + 3.0, p.y);
    dry += (MS_GAIN_W * msS(1.0, 3.0, p.y) + MS_LIFT * (MS_LIFT_W * W.lift + MS_LIFT_TIDE * nearT)) * k;
    dark = 1.0 - (1.0 - saturate(MS_RUN * W.run * k)) * (1.0 - saturate(MS_WET * W.wet * k));
  } else {
    let y = B.dep;
    W.lich = msS(0.0, 0.35, dN(p / 5.0, s + 7u)) * msS(8.0, 10.0, y) * select(1.0, 0.3, mn > 0.5);
    //
    let low = 1.0 - msS(19.0, 20.0, y);
    W.wet = msS(0.1, 0.3, dN(p / 3.0, s + 8u) + 0.4 * dN(p / 1.1, s + 9u)) * low;
    dry += MS_LIFT * MS_LIFT_P * kw * low;
    dark = saturate(MS_POOL * W.wet * kw);
  }
  //
  let wx = saturate(dark / max(MS_RUN, 0.05));
  let wm = saturate(wx * MS_METAL);
  //
  let left = 1.0 - saturate(MS_SHADE) * wm * mix(1.0, 0.9, farK);
  let gain = dry * min((1.0 - dark) / max(left, 0.2), 1.0);
  L = log2(max(gain, 0.05));
  let damp = max(W.run, W.wet);
  tint *= mix(vec3f(1.0), vec3f(0.97, 1.0, 1.04), damp);
  rough -= 0.12 * damp;

  //
  var Lb = 0.0;
  if (has) {
    //
    Lb += (R.x - 0.5) * MS_BLOCK;
    tint *= mix(vec3f(0.99, 1.0, 1.012), vec3f(1.012, 1.0, 0.985), R.y);
    let v = q.y / hs.y;
    if (!top) {
      //
      let jw = clamp(tx, 0.03, hs.y * 0.45);
      let under = dCover(hs.y + q.y - jw, tx); let over = dCover(hs.y - q.y - jw, tx);
      let sw = min(jw * 0.7, hs.x * 0.4);
      let sideJ = dCover(ed.x - sw, tx);
      let kj = farK * MS_COURSE * plain;
      Lb += (0.5 * over - 0.5 * under - 0.35 * (sideJ - sw / hs.x) + 0.25 * clamp(v, -1.0, 1.0)) * kj;
    } else {
      //
      let jw = clamp(tx * 0.8, 0.03, mn * 0.4);
      let j = dCover(e - jw, tx);
      Lb += -0.4 * (j - (1.0 - (1.0 - jw / hs.x) * (1.0 - jw / hs.y))) * farK * MS_COURSE;
    }
  }

  //
  let near = 1.0 - msS(0.035, 0.08, tx);
  var salt = 0.0; var lich = 0.0; var lcol = vec3f(1.0);
  let saltZ = W.salt * select(0.0, 1.0, has) * B.sure;
  let lichZ = W.lich * select(0.0, 1.0, own);
  //
  let kS = msHold(0.1, tx) * near;
  let saltFar = saltZ * 0.2; let lichFar = lichZ * 0.04;
  if (near > 0.0) {
    let kc = near * MS_CLOSE;
    let kt = select(1.6, 1.0, twr);
    let gq = select(p, q + R2.xy * 37.0, has && B.sure > 0.5);
    //
    let gs = 0.8 + 0.5 * R3.w;
    var gt = 0.0; var gw = 0.0;
    let k0 = msHold(0.06, tx);
    if (k0 > 0.0) {
      //
      let sz = 0.06 * gs;
      let G = msGrain(dRot(gq, R2.z * 3.0) / vec2f(sz * 1.4, sz), s + 20u);
      let aa = max(0.08, tx / sz);
      let ph = step(0.9, G.r.x) * msS(0.25, 0.25 + aa, G.e);
      let mc = step(G.r.x, 0.1) * (1.0 - msS(0.22, 0.22 + aa, G.d1));
      gt += (0.16 * ph - 0.22 * mc - 0.002) * k0; gw += ph * k0;
    }
    let k1 = msHold(0.028, tx);
    if (k1 > 0.0) {
      let sz = 0.028 * gs;
      let G = msGrain(dRot(gq, 1.0 + R2.z) / sz, s + 23u); let M = msMineral(G.r, 0.0);
      gt += M.x * 0.2 * k1; gw += M.y * 0.6 * k1;
    }
    let k2 = msHold(0.011, tx);
    if (k2 > 0.0) {
      let G = msGrain(gq / (0.011 * gs), s + 21u); let M = msMineral(G.r, dN(gq / 0.04, s + 24u) * 0.25);
      gt += M.x * 0.42 * k2; gw += M.y * k2;
      tilt += (G.r.zw - 0.5) * 0.06 * k2;
    }
    let k3 = msHold(0.005, tx);
    if (k3 > 0.0) {
      let G = msGrain(gq / 0.005 + 3.1, s + 22u); let M = msMineral(G.r, 0.0);
      gt += M.x * 0.35 * k3;
    }
    Lb += gt * kc * select(1.0, 0.7, trim);
    tint *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.95), clamp(gw, -1.0, 1.0) * kc);

    if (!top && !twr && plain == 0.0) {
      //
      let k = msHold(0.08, tx) * near * 1.2;
      let P = msPeck(p, 0.1, dN(p / 0.6, s + 42u) * 2.0, 1.6, 2.8, 0.75, s + 43u);
      tilt += P.yz * 0.26 * k;
      Lb += (-0.28 * P.x + 0.03) * k * MS_CLOSE;
      let k4 = msHold(0.025, tx);
      if (k4 > 0.0) {
        let P4 = msPeck(p + 1.7, 0.03, 1.0, 3.0, 2.4, 0.7, s + 44u);
        tilt += P4.yz * 0.2 * k4;
        Lb += (-0.2 * P4.x + 0.025) * k4 * MS_CLOSE;
      }
    }
    if (has) {
      let along = select(q.x, q.y, onX);
      let sideI = select(select(0.0, 1.0, q.y > 0.0), select(2.0, 3.0, q.x > 0.0), onX);
      //
      let wear = 0.3 + 0.7 * R.z;
      let wn = dN(vec2f(along / 0.25, sideI * 7.0 + R.w * 50.0), s + 30u);
      let wn2 = dN(vec2f(along / 0.07, sideI * 7.0 + R.w * 50.0), s + 31u) * dFade(0.05, tx);
      let corner = 1.0 - msS(0.0, 0.2, max(ed.x, ed.y));
      let aw = clamp((0.015 + 0.03 * wear) * (1.0 + 1.0 * wn + 0.4 * wn2) + 0.03 * corner * wear, 0.01, max(0.012, mn * 0.35));
      let awf = max(aw, tx * 1.5);
      let ar = 1.0 - saturate(e / awf);
      let ka = msHold(0.05, tx) * select(1.0, 0.4, trim) * near * B.sure * select(0.7, 1.0, twr);
      tilt += -en * ar * 0.45 * ka;
      h -= ar * ar * aw * 0.2 * ka;
      //
      let rub = 0.35 + 0.65 * msS(-0.3, 0.4, wn + wn2 * 0.5);
      Lb += (0.36 * rub * msS(0.0, 0.6, ar) * (1.0 - 0.6 * msS(0.8, 1.0, ar)) - 0.24 * 0.45 * awf * (hs.x + hs.y) / (2.0 * hs.x * hs.y)) * ka * MS_CLOSE;
      rough -= 0.1 * ar * ka;

      if (plain > 0.0) {
        //
        let stage = dH1(vec2i(i32(floor(B.c.y / 3.0)), 9), s + 40u);
        let pick = fract(stage + select(0.0, 0.37, R2.w > 0.75));
        var kind = 0;
        if (pick > 0.45) { kind = 1; }
        if (pick > 0.8 || (!dressed && twr)) { kind = 2; }
        if (top) { kind = 1; }
        let mw = min(0.045 + 0.03 * R3.x, mn * 0.3);
        let field = msS(mw, mw + max(0.008, tx), e);
        let kf = msHold(0.07, tx) * near;
        let mfr = 1.0 - (1.0 - mw / hs.x) * (1.0 - mw / hs.y);
        //
        Lb += 0.12 * ((1.0 - field) - mfr) * kf * MS_CLOSE;
        rough += mix(-0.06, 0.08, field) * kf;
        let dir = R3.y * 6.283;
        //
        let patchy = 0.55 + 0.45 * msS(-0.5, 0.5, dN(gq / 0.4, s + 41u));
        let sweep = dN(gq / 0.5, s + 42u) * 1.5;
        if (kind == 0) {
          //
          let sz = 0.07 + 0.02 * R3.z; let k = msHold(sz, tx) * field * near * kt;
          if (k > 0.0) {
            let P = msPeck(gq, sz, dir + sweep, 1.3, 3.6, 0.95 * patchy, id + 6u);
            tilt += P.yz * 0.24 * k;
            Lb += (-0.18 * P.x + 0.015) * k * MS_CLOSE; h -= P.x * 0.003 * k;
          }
          let k4 = msHold(0.025, tx) * field;
          if (k4 > 0.0) {
            let P = msPeck(gq + 1.7, 0.03, dir + sweep + 0.8, 2.0, 2.8, 0.7, id + 7u);
            tilt += P.yz * 0.22 * k4;
            Lb += (-0.2 * P.x + 0.025) * k4 * MS_CLOSE;
          }
        } else if (kind == 1) {
          //
          let k = msHold(0.035, tx) * field * near * kt;
          if (k > 0.0) {
            let P = msPeck(gq, 0.04, dir, 6.283, 1.4, 0.9 * patchy, id + 8u);
            tilt += P.yz * 0.25 * k;
            Lb += (-0.25 * P.x + 0.04) * k * MS_CLOSE; h -= P.x * 0.003 * k;
          }
          let k4 = msHold(0.012, tx) * field;
          if (k4 > 0.0) {
            let P = msPeck(gq + 0.3, 0.014, 0.0, 6.283, 1.3, 0.9, id + 9u);
            tilt += P.yz * 0.2 * k4;
            Lb += (-0.16 * P.x + 0.03) * k4 * MS_CLOSE;
          }
          //
          let k5 = msHold(0.1, tx) * field * near * kt;
          let P5 = msPeck(gq + 4.1, 0.13, dir + sweep, 2.0, 2.6, 0.6, id + 12u);
          tilt += P5.yz * 0.12 * k5;
          Lb += (-0.1 * P5.x + 0.009) * k5 * MS_CLOSE;
        } else {
          //
          let k = msHold(0.15, tx) * near;
          let bw = min(0.18, mn * 0.6);
          let rise = saturate((e - mw) / bw);
          let rr = 1.0 - rise;
          h += 0.015 * (1.0 - rr * rr) * k;
          let k4 = msHold(0.09, tx) * field * near * kt;
          if (k4 > 0.0) {
            let P = msPeck(gq, 0.1, dir + sweep, 2.2, 2.4, 0.9 * patchy, id + 11u);
            tilt += P.yz * 0.2 * k4;
            Lb += (-0.15 * P.x + 0.013) * k4 * MS_CLOSE; h -= P.x * 0.003 * k4;
          }
          let k6 = msHold(0.03, tx) * field;
          if (k6 > 0.0) {
            let P = msPeck(gq + 2.3, 0.035, dir, 4.0, 1.6, 0.8, id + 13u);
            tilt += P.yz * 0.2 * k6;
            Lb += (-0.18 * P.x + 0.03) * k6 * MS_CLOSE;
          }
        }
      }

      //
      if (saltZ > 0.02 && kS > 0.0) {
        let nz = dFbm(gq, 0.4, 4, tx, s + 50u);
        let fing = dN(vec2f(q.x / 0.07, q.y / 0.5) + R.xy * 9.0, s + 51u) * dFade(0.07, tx);
        let reach = (0.06 + 0.24 * saltZ) * (0.5 + 1.0 * R3.z);
        //
        let de = min(ed.y * select(0.8, 1.3, q.y > 0.0), ed.x * 1.6);
        let f = (reach - de) / 0.18 + nz * 1.2 + fing * 0.5;
        let gate = msS(0.0, 0.3, saltZ);
        let m = msS(0.0, 0.6, f) * gate;
        let line = (1.0 - msS(0.0, 0.12, abs(f - 0.05))) * gate * dFade(0.03, tx);
        salt = saturate(m * 0.85 + line * 0.45);
      }
      //
      if (lichZ > 0.05 && R2.x < 0.1 + 0.3 * lichZ && kS > 0.0) {
        let c0 = (R3.xy - 0.5) * hs * 1.3;
        let och = step(0.7, dH1(vec2i(floor(B.c / 5.0)), s + 60u));
        var rr0 = 0.0; var lv = 0.0;
        for (var i = 0; i < 9; i++) {
          let lid = dH(id + 40u + u32(i)); let Lr = dR4(lid);
          let c = c0 + (Lr.xy - 0.5) * vec2f(1.4, 0.9) * (0.25 + f32(i) * 0.1);
          let d = q - c; let rad = (0.03 + 0.1 * Lr.z * Lr.z) * (0.7 + 0.5 * lichZ);
          if (dot(d, d) > rad * rad * 2.8) { continue; }
          let sd = msRose(d, rad, tx, lid);
          let m = dCover(sd, tx);
          if (m > lich) { lich = m; rr0 = saturate(-sd / rad); lv = Lr.w; }
        }
        lich *= msS(0.005, 0.03, e);
        if (lich > 0.0) {
          //
          let rimL = 1.0 - msS(0.05, 0.4, rr0);
          var dots = 0.0;
          let kd = msHold(0.012, tx);
          if (kd > 0.0) { let G = dSite(gq / 0.018, s + 61u); dots = (1.0 - msS(0.15, 0.3, G.d)) * kd * msS(0.25, 0.5, rr0); }
          let base = mix(vec3f(1.4, 1.48, 1.36), vec3f(1.5, 1.3, 0.98), och);
          lcol = base * (0.95 + 0.12 * rimL) * (0.9 + 0.2 * lv) * (1.0 - 0.3 * dots);
        }
      }
    }
  }
  salt = mix(saltFar, salt, kS);
  let lfar = mix(vec3f(1.0), vec3f(1.4, 1.42, 1.25), lichFar);
  let lnear = mix(vec3f(1.0), lcol, lich * MS_LICHEN * (1.0 - 0.6 * W.run));
  let lmul = mix(lfar, lnear, kS);
  let lamt = mix(lichFar, lich, kS);
  Lb += MS_SALT * salt;
  tilt *= 1.0 - 0.7 * lich * kS;
  h += lich * 0.002 * kS;
  dep += 0.25 * max(salt, lamt); rough += 0.2 * max(salt, lamt);

  //
  let inside = select(1.0, mix(msS(-0.03, 0.0, e), 1.0, farK), has);
  L += Lb * inside + MS_GAIN_N * (1.0 - farK);
  var col = vec3f(exp2(L)) * tint * mix(vec3f(1.0), lmul, inside);
  D.color = clamp(col, vec3f(0.3), vec3f(2.4));
  D.rough = clamp(rough, -0.4, 0.4);
  D.height = h * inside;
  D.cavity = cav;
  //
  D.metal = 0.5 + 0.5 * select(dep, -wm, wm > 0.01);
  D.variance = 0.01 * farK;
  D.tilt = (B.ax * tilt.x + vec2f(-B.ax.y, B.ax.x) * tilt.y) * inside;
  return D;
}
//
fn dIron(p: vec2f, tx: f32, pr: u32) -> Detail {
  var D = detailInit();
  let s = 900u + pr * 977u;
  let zone = dN(p / 1.1, s + 1u) + 0.5 * dN(p / 0.35, s + 2u);
  let jag = dZig2(p / 0.08, s + 3u) * 0.3 + dZig2(p / 0.025, s + 4u) * 0.15 * dFade(0.02, tx);
  let f = zone * 0.7 + jag; let th = 0.3; let soft = max(tx * 6.0, 0.02);
  let loss = smoothstep(th - soft, th + soft, f);
  let lip = (1.0 - smoothstep(0.0, 0.05 + soft, abs(f - th))) * dFade(0.02, tx);
  let k = dFade(0.02, tx);
  var sc = 0.5;
  if (k > 0.0) { sc = mix(0.5, dSite(p / 0.03, s + 10u).r.x, k); }
  let run = smoothstep(0.3, 0.6, dN(vec2f(p.x / 0.06, p.y / 0.7), s + 13u)) * smoothstep(-0.3, 0.3, zone) * (1.0 - loss);
  var col = mix(vec3f(1.0), vec3f(1.12, 0.86, 0.72), run * 0.7);
  col = mix(col, mix(vec3f(0.8, 0.55, 0.45), vec3f(1.4, 0.95, 0.7), sc), loss) * (1.0 - 0.35 * lip);
  D.color = col * 1.03; D.rough = mix(-0.06, 0.3, loss);
  D.height = (1.0 - loss) * 0.003 + (sc - 0.5) * 0.003 * loss;
  D.cavity = 1.0 - 0.3 * lip; D.metal = loss;
  return D;
}

//
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  let pr = part & 15u;
  switch (part >> 4u) {
    case 0u: { return dRock(p, texel, pr); }
    case 1u: { return dTurf(p, texel, pr); }
    case 2u: { return dStone(p, texel, pr); }
    default: { return dIron(p, texel, pr); }
  }
}
`;
