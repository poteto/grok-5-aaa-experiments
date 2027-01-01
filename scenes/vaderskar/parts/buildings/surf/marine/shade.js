export const WGSL = /* wgsl */ `
const marinePEEL = 0; const marineSCUFF = 1;
const marineRUN = 0; const marineMACRO = 1; const marineGROW = 2; const marineFOUL = 3; const marineFOULN = 4;
const marineSTONE = 5; const marineSTONEX = 6; const marineCLOTH = 7; const marineEND = 8;

//
struct marineF { q: vec2f, dx: vec2f, dy: vec2f, T: vec3f, B: vec3f };
var<private> marineO0: vec4f; var<private> marineO1: vec4f;
var<private> marineP0: vec3f; var<private> marinePx: vec3f; var<private> marinePy: vec3f;
var<private> marineNear: bool; var<private> marineFade: f32; var<private> marinePc: marineW;

fn marineTakes(mat: u32) -> bool {
  if (gVil) { return false; }
  if (gMode < 2u && !(gMode == 1u && gKind == 9u)) { return false; }
  marineO0 = marineO(0u);
  return marineO0.x > 0.5;
}
fn marineE1(l: i32, f: marineF, k: vec2f, o: vec2f) -> vec4f { return textureSampleGrad(marineE, xRep, f.q * k + o, l, f.dx * k, f.dy * k); }
fn marineB1(l: i32, f: marineF, k: vec2f, o: vec2f) -> vec4f { return textureSampleGrad(marineB, xRep, f.q * k + o, l, f.dx * k, f.dy * k); }
fn marineSwap(f: marineF) -> marineF { return marineF(f.q.yx, f.dx.yx, f.dy.yx, f.B, f.T); }
fn marineFlipY(f: marineF) -> marineF { let s = vec2f(1.0, -1.0); return marineF(f.q * s, f.dx * s, f.dy * s, f.T, -f.B); }
fn marineSl(c: vec2f) -> vec2f { return c * 2.0 - 1.0; }
fn marineN(f: marineF, s: vec2f) -> vec3f { return normalize(gN + f.T * s.x + f.B * s.y); }

//
fn marineCov(m: f32, c: f32, soft: f32, far: f32) -> f32 { let t = 1.0 - c; return mix(smoothstep(t - soft, t + soft, m), c, far) * smoothstep(0.0, 0.04, c); }
fn marineFar(size: f32) -> f32 { return max(smoothstep(0.25, 1.0, gPx / size), marineFade); }
fn marineLine(d: f32, w: f32, px: f32) -> f32 { let ww = max(w, px); return saturate((ww * 0.5 - abs(d)) / px + 0.5) * (w / ww); }
fn marineWetC(c: vec3f, w: f32) -> vec3f { return mix(c, 0.493 * c / (1.0 - 0.472 * c), saturate(w)); }
fn marineRustC(t: f32) -> vec3f { return mix(mix(vec3f(0.07, 0.048, 0.038), vec3f(0.115, 0.070, 0.048), saturate(t * 2.0)), vec3f(0.18, 0.098, 0.055), saturate(t * 2.0 - 1.0)); }
fn marineRnd(i: f32, s: f32) -> vec3f { return bH3(vec2f(i, 17.0), s); }

//
fn marineAx(a: vec3f, b: vec3f) -> marineF {
  return marineF(vec2f(dot(marineP0, a), dot(marineP0, b)), vec2f(dot(marinePx, a), dot(marinePx, b)), vec2f(dot(marinePy, a), dot(marinePy, b)), xToWorld(a), xToWorld(b));
}
//
fn marineBox() -> marineF {
  let n = abs(xToLocal(gN));
  if (n.y > max(n.x, n.z)) { return marineAx(vec3f(1, 0, 0), vec3f(0, 0, 1)); }
  if (n.x > n.z) { return marineAx(vec3f(0, 0, 1), vec3f(0, 1, 0)); }
  return marineAx(vec3f(1, 0, 0), vec3f(0, 1, 0));
}
//
fn marineBroad() -> marineF { return marineAx(vec3f(1.0, 0.35, 0.3), vec3f(0.0, 0.8, 1.0)); }
fn marineOff() -> vec2f { return vec2f(marineO0.w * 7.13, marineO0.w * 3.71); }

//
fn marineDeck() -> vec4f {
  let uv = vec2f((marineP0.x - marineO1.x) * marineO1.y, marineP0.z * marineO1.z + 0.5);
  return textureSampleLevel(marineC, xClamp, uv, i32(marineO0.z), clamp(log2(gPx / 0.04), 0.0, 6.0));
}

//
fn marineSea(s0: BS, f: marineF, amt: f32, stony: f32) -> BS {
  var s = s0;
  //
  let reach = select(0.82 + gPx, 0.92, stony > 0.0);
  if (gW.y > reach) { return s; }
  let o = marineOff();
  let dn = marineFlipY(f);
  let m = marineE1(marineMACRO, f, vec2f(0.3, 0.3), o);
  var rn = vec4f(0.06, 0.05, 0.5, 1.0); var fo = vec4f(0.5, 0.5, 0.15, 1.0);
  if (marineNear) {
    rn = mix(marineE1(marineRUN, dn, vec2f(0.5, 0.5), o), rn, marineFade);
    if (stony > 0.0 || gW.y < 0.5 + gPx) { fo = marineE1(marineFOUL, dn, vec2f(1.25), o); }
  }
  let far = select(1.0, marineFar(0.03), marineNear);
  let h = gW.y + (m.r - 0.5) * 0.16 + (rn.b - 0.5) * 0.16 + rn.r * 0.12;
  let up = bss(0.5, 0.9, gN.y);
  let soft = 0.04 + gPx;
  let damp = (1.0 - bss(0.22, 0.62 + soft, h)) * amt * (1.0 - 0.45 * up);
  var c = marineWetC(s.alb, damp * 0.85);
  //
  if (stony > 0.0) {
    let bc = (1.0 - bss(0.35, 0.75, h)) * 0.55 * stony * amt;
    c = mix(c, vec3f(0.035, 0.034, 0.03), marineCov(fo.g, bc, 0.08, far) * 0.8);
  }
  //
  let ac = saturate(1.0 - bss(0.0, 0.28 + soft, h)) * amt * (0.6 + 0.5 * m.b);
  let alg = marineCov(fo.g, ac * 0.95, 0.06 + gPx, far);
  let acol = mix(vec3f(0.048, 0.052, 0.024), vec3f(0.095, 0.088, 0.045), saturate(m.g * 0.8 + (fo.g - 0.5) * 0.8));
  c = mix(c, acol * (0.75 + 0.5 * fo.b), alg * 0.85);
  //
  let bc = (1.0 - bss(-0.05, 0.1 + soft, h)) * (0.03 + 0.1 * stony) * amt * (0.4 + m.b);
  let bar = marineCov(fo.r, bc, 0.03, far);
  c = mix(c, vec3f(0.26, 0.255, 0.231) * (0.5 + fo.b), bar * 0.7);
  c = mix(c, vec3f(0.035, 0.04, 0.02), (1.0 - bss(-0.25, -0.02, h)) * 0.6 * amt);
  s.alb = c;
  let wet = (1.0 - bss(0.05, 0.35, h)) * amt;
  s.rough = mix(mix(s.rough, 0.45, wet * 0.8), 0.85, bar);
  s.spec = mix(s.spec, 0.8, wet * 0.6);
  if (marineNear && gPx < 0.01 && (bar + alg) > 0.05) {
    let fn_ = marineE1(marineFOULN, dn, vec2f(1.25), o);
    let k = max(bar, alg * 0.4);
    s.n = normalize(s.n + (dn.T * marineSl(fn_.xy).x + dn.B * marineSl(fn_.xy).y) * k);
    s.ao *= 1.0 - fn_.z * 0.5 * k;
  }
  return s;
}

//
struct marineW { f: marineF, len: f32, hw: f32, layer: i32, fl: u32, ph: f32, uv: vec2f, k: vec2f, r: vec3f, edge: f32, end: f32, gap: f32, keep: f32, across: f32, skin: f32 };

fn marineHas(w: marineW, b: u32) -> bool { return (w.fl & b) != 0u; }

fn marinePiece(c: vec3f) -> marineW {
  var w: marineW;
  w.f = marineF(gUV, gDx, gDy, xT(), xB());
  w.len = 100.0; w.hw = 0.08; w.fl = 0u; w.ph = 0.16; w.gap = 0.0; w.keep = 1.0; w.skin = 0.0; w.end = 10.0; w.edge = 1.0;
  var off = vec2f(0.0); var seed = gSeed;
  var sheet = false; var pitch = 0.16;
  if (gMode == 3u) {
    let hi = floor(gUV.y / 8.0);
    let id = u32(hi) * 256u + u32(gSeed * 255.0 + 0.5);
    let at = u32(marineO0.y) + id * 2u;
    let A = marineD(at); let B = marineD(at + 1u);
    w.f.q.y = gUV.y - hi * 8.0 - 4.0;
    w.len = A.x; w.hw = A.y; let code = u32(A.z + 0.5); w.layer = i32(code & 15u); w.fl = code >> 4u; w.ph = A.w;
    off = B.xy; seed = B.z; w.skin = B.w;
    w.r = marineRnd(floor(seed * 4096.0), 0.37);
    sheet = (w.fl & 24u) != 0u; pitch = max(w.ph, 0.03);
  } else if (gMode == 1u) {
    //
    w.f = marineF(gQ, gQx, gQy, gP.u.xyz, gP.v.xyz);
    pitch = gP.prof.x; sheet = true; w.fl = 16u | 1024u; w.layer = 5; seed = gP.n.w;
    w.len = gP.o.w;
  } else {
    w.r = marineRnd(floor(gSeed * 255.0), 0.37); off = w.r.xy; w.layer = 4; sheet = true; w.fl = 8u;
  }
  w.k = vec2f(1.0 / 3.2, 1.0 / 0.16);
  if (sheet) {
    let t = w.f.q.y / pitch; let bi = floor(t); let fr = t - bi;
    let fa = max(abs(w.f.dx.y) + abs(w.f.dy.y), 1e-5);
    var along = w.f.q.x; var seg = 0.0;
    if ((w.fl & 1024u) != 0u) {
      let sl = 3.6; let a = (along + bH2(vec2f(bi, 3.0), seed) * sl) / sl; seg = floor(a);
      w.end = (0.5 - abs(fract(a) - 0.5)) * sl;
    }
    let rr = bH3(vec2f(bi, seg + 5.0), fract(seed + 0.11));
    w.keep = bKeep(pitch, fa);
    let round_ = (w.fl & 8u) != 0u;
    if (!round_) { w.r = mix(vec3f(0.5), rr, w.keep); }
    if (round_) { w.layer = 6 + (w.layer + i32(bi)) % 8; if (w.hw < 0.12) { w.layer = 3 + (w.layer + i32(bi)) % 7; } }
    else if (w.layer < 6 && (w.fl & 256u) != 0u) { w.layer = i32(rr.x * 5.99); }
    else if ((w.fl & 256u) != 0u) { w.layer = 3 + i32(rr.x * 6.99); }
    else { w.layer = 3 + i32(rr.x * 7.99); }
    w.across = fr * 2.0 - 1.0; w.hw = pitch * 0.5;
    w.k.y = 1.0 / pitch;
    w.uv = vec2f((along + rr.y * 3.2 + off.x) / 3.2, clamp(fr, 0.01, 0.99));
    if (!round_) {
      w.edge = (0.5 - abs(fr - 0.5)) * pitch;
      let g = select(select(0.05, 0.08, (w.fl & 1024u) != 0u), 0.035, (w.fl & 256u) != 0u);
      w.gap = bBand(t + g * 0.5, g, fa / pitch);
      if (seg != 0.0 || (w.fl & 1024u) != 0u) { w.gap = max(w.gap, marineLine(w.end, 0.012, max(abs(w.f.dx.x) + abs(w.f.dy.x), 1e-4)) * w.keep); }
    }
  } else {
    w.across = clamp(w.f.q.y / max(w.hw, 1e-3), -1.0, 1.0);
    var v = 0.5 + w.f.q.y / 0.16 + off.y / 0.16;
    if ((w.fl & 1u) != 0u) {
      w.edge = w.hw - abs(w.f.q.y);
      if (w.hw >= 0.05) { v = 0.5 + w.across * 0.5; w.k.y = 0.5 / w.hw; }
    }
    var u = w.f.q.x;
    if (w.r.z > 0.5) { u = -u; w.k.x = -w.k.x; }
    w.uv = vec2f((u + off.x) / 3.2, clamp(v, 0.01, 0.99));
    if ((w.fl & 512u) != 0u) { w.end = min(w.f.q.x, w.len - w.f.q.x); }
    if ((w.fl & 64u) != 0u) {
      let fa = max(abs(w.f.dx.y) + abs(w.f.dy.y), 1e-5);
      w.gap = marineLine(w.edge, 0.014, fa);
      w.gap = max(w.gap, marineLine(w.end, 0.012, max(abs(w.f.dx.x) + abs(w.f.dy.x), 1e-4)));
    }
  }
  return w;
}

fn marinePlank(w: marineW, bank: i32, d: vec2f) -> vec4f {
  return textureSampleGrad(marineA, xRep, w.uv + d, w.layer + bank, w.f.dx * w.k, w.f.dy * w.k);
}

//
fn marineSelf(w: marineW, h: f32) -> f32 {
  let L = hSunDir(); let ln = dot(L, gN);
  if (ln < 0.05) { return 1.0; }
  let lt = vec2f(dot(L, w.f.T), dot(L, w.f.B)) / max(ln, 0.25);
  var occ = 0.0;
  for (var i = 1; i <= 3; i++) {
    let dist = f32(i * i) * 0.0012;
    let h2 = textureSampleLevel(marineA, xRep, w.uv + lt * dist * w.k, w.layer, 0.0).a;
    occ = max(occ, saturate(((h2 - h) * 0.010 - dist * 1.0) / 0.0012));
  }
  return 1.0 - occ * 0.8;
}

fn marineEndGrain(c0: vec3f, f: marineF, r: vec2f) -> BS {
  var s = bS(c0, 0.92);
  let an = r.x * 6.283; let cs = vec2f(cos(an), sin(an));
  let q = vec2f(f.q.x * cs.x - f.q.y * cs.y, f.q.x * cs.y + f.q.y * cs.x);
  let t = textureSampleGrad(marineE, xClamp, q / 0.8 + 0.5, marineEND, f.dx / 0.8, f.dy / 0.8);
  s.alb = c0 * (t.r * 2.0) * (1.0 - 0.5 * t.a * gAge);
  s.spec = 0.4;
  s.n = marineN(f, marineSl(t.gb) * 0.6);
  return s;
}

//
fn marineWood(c0: vec3f, mat: u32) -> BS {
  let K = marineK();
  var s = bS(c0, 0.88);
  let w = marinePc;
  let painted = mat == 2u || mat == 1u;
  let deck = mat == 22u;
  let jetty = marineO0.x < 1.5;
  let tagged = gAux > 0.08;
  let age = gAge; let old = bss(0.25, 0.85, age);
  let up = bss(0.4, 0.85, gN.y);
  let vert = 1.0 - bss(0.5, 0.85, abs(gN.y));
  let r = w.r;
  let drawn = marineHas(w, 1024u);

  let t = marinePlank(w, 0, vec2f(0.0));
  let tone = t.r * 2.0; let h = t.a;
  var sl = marineSl(t.gb) * vec2f(sign(w.k.x), 1.0);
  let groove = saturate((0.6 - h) * 4.0); let ridge = saturate((h - 0.66) * 8.0);
  var warm = 0.5; var cav = groove * 0.5; var broad = tone;
  if (marineNear) { let t2 = marinePlank(w, 16, vec2f(0.0)); warm = mix(t2.r, warm, marineFade); cav = mix(t2.g, cav, marineFade); broad = mix(t2.b * 2.0, broad, marineFade); }

  //
  let bf = marineBroad();
  let m = marineE1(marineMACRO, bf, vec2f(0.125), marineOff());
  var walk = select(0.0, gWear, deck); var damp = 0.25 + (m.g - 0.5) * 0.6; var rust = 0.0; var shade = 0.0;
  if (jetty) {
    let D = marineDeck();
    let onDeck = select(0.0, 1.0, deck || (up > 0.5 && abs(marineP0.y - marineO1.w) < 0.25));
    walk = mix(walk, D.r, 0.75) * onDeck * select(1.0, 0.3, gAge < 0.45);
    damp = mix(damp, D.g, onDeck);
    rust = D.b * onDeck; shade = D.a * onDeck;
  }
  let lichA = select(0.2 * old, gRoughIn, tagged);
  let o2 = r.xy * 5.0;
  //
  var gm = m;
  var gr = vec4f(0.5, 0.5, 0.25, 1.0);
  if (marineNear) {
    gm = mix(marineE1(marineMACRO, w.f, vec2f(0.22, 0.6), o2), m, marineFade);
    if (gPx < 0.018 && !painted) { gr = marineE1(marineGROW, w.f, vec2f(1.5, 1.5), o2.yx); } //
  }
  let farG = select(1.0, marineFar(0.018), marineNear);

  var c = c0;
  var rough = 0.88; var spec = 0.5; var bump = 1.0;
  let edgeN = (1.0 - bss(0.0, 0.02, w.edge)) * w.keep;
  let endN = 1.0 - bss(0.0, 0.12 + 0.1 * r.x, w.end);

  if (drawn || (marineHas(w, 16u))) { c *= 1.0 + (r.y - 0.5) * 0.3; c *= mix(vec3f(1.0), vec3f(1.06, 0.99, 0.92), r.z); }

  if (painted) {
    let lum = bLum(c0);
    var pl = vec4f(0.5, 0.06, 0.5, 1.0);
    if (marineNear) { pl = mix(marineB1(marinePEEL, w.f, vec2f(0.5, 1.0), o2), pl, marineFade); }
    let farP = select(1.0, marineFar(0.03), marineNear);
    let chalk = saturate(age * (0.5 + 0.8 * pl.b) + up * 0.2);
    c = mix(c0, mix(bSat(c0, 0.7) * 1.15 + 0.01, c0 * vec3f(0.95, 0.94, 0.9), bss(0.2, 0.45, lum)), chalk * 0.6);
    c *= 1.0 + (tone - 1.0) * 0.35;
    let cover = saturate((age - 0.35) * 0.45 + gWear * 0.3 + edgeN * 0.25 * age + endN * 0.2 + (r.x - 0.5) * 0.15 + up * 0.06) * K.z;
    let bare = marineCov(pl.r, cover, 0.012 + gPx * 0.5, farP);
    let rim = marineCov(pl.r, cover + 0.05, 0.02, farP) - bare;
    c *= 1.0 - 0.3 * max(rim, 0.0) - 0.25 * pl.g * old;
    let under = vec3f(0.17, 0.15, 0.128) * tone;
    c = mix(c, under, bare);
    rough = mix(mix(0.45, 0.75, chalk), 0.9, bare); spec = select(0.8, 0.3, mat == 1u); bump = mix(0.25, 1.0, bare);
    c *= 1.0 - 0.5 * groove * old;
  } else {
    //
    //
    let worn = bss(0.68, 0.95, age) * (1.0 - 0.5 * walk) * select(0.5, 1.0, deck);
    let clear = marineHas(w, 2048u);
    let con = select(1.1 + 0.4 * old - 0.3 * walk, 1.0, clear);
    let tn = max(1.0 + (tone - 1.0) * con, 0.15);
    let wm = (warm - 0.5) * 1.3 + (r.z - 0.5) * 0.15;
    c *= tn * vec3f(1.0 + wm * 0.22, 1.0, 1.0 - wm * 0.25);
    //
    let silv = vec3f(bLum(c)) * vec3f(1.02, 1.01, 1.0);
    let sv = saturate(walk * 0.8 + (gm.r - 0.5) * 0.8 + ridge * 0.3) * old;
    c = mix(c, silv * 1.1, sv * 0.5);
    //
    let gf = gm.g * 0.5 + m.g * 0.5 + (broad - 1.0) * -0.8 + groove * 0.12;
    let gc = saturate((damp - 0.14) * 0.85 * (0.25 + 0.9 * old) + (r.x - 0.5) * 0.14 * old + endN * 0.2 * old + worn * 0.15) * K.z;
    let grime = marineCov(saturate((gf - 0.5) * 1.5 + 0.5), gc, 0.18, select(1.0, marineFar(0.15), marineNear));
    c *= mix(vec3f(1.0), vec3f(0.72, 0.71, 0.69), grime * 0.8);
    c *= 1.0 + 0.07 * (0.25 + 0.9 * old) * 0.9 + worn * 0.04; //
    //
    if (gPar > 0.0) { c = mix(c, vec3f(0.036, 0.03, 0.026) * (0.5 + tone * 0.5), gPar * (1.0 - 0.5 * sv * ridge - 0.2 * sv)); rough = mix(0.88, 0.62, gPar); }
    //
    let mc = saturate((damp - 0.4) * 1.1 + edgeN * 0.1 + endN * 0.12 + shade * 0.3 + worn * (0.1 + 0.4 * gm.b + (r.z - 0.5) * 0.2)) * old * (1.0 - walk * 0.8) * K.z;
    let mould = marineCov(saturate(gr.g + groove * 0.1), mc * 0.6, 0.05 + 0.08 * worn, farG);
    c = mix(c, c * vec3f(0.55, 0.56, 0.5), mould * 0.7);
    c *= 1.0 + worn * 0.06;
    //
    let drift = saturate((m.b - 0.45 + worn * 0.2) * 2.2 + (gm.b - 0.5) * 0.8 + (r.y - 0.5) * 0.6);
    let lc = select(1.0, 0.0, clear) * saturate(lichA * (1.3 + 0.7 * worn) * drift * (1.0 - walk * 0.8) * (0.35 + 0.65 * up) * old) * (0.45 + 0.2 * worn) * K.z;
    let lich = marineCov(gr.r, lc, 0.04, farG);
    let body = fract(gr.b * 2.0);
    let lcol = mix(vec3f(0.25, 0.19, 0.085), vec3f(0.25, 0.265, 0.22), mix(step(0.5, gr.b), 0.45, farG)) * mix(0.6 + 0.8 * body, 1.0, farG);
    //
    c = mix(c, lcol * mix(1.0, tone, 0.6), lich * 0.6);
    rough = mix(rough, 0.72, walk * 0.7); rough = mix(rough, 0.97, max(lich, mould));
    bump = (1.0 - 0.45 * walk) * (1.0 - 0.5 * lich) * (1.15 + 0.15 * worn) * select(1.0, 0.6, clear);
    spec = mix(0.5, 0.7, walk);
  }

  //
  if (vert > 0.1 && marineNear) {
    let rn = marineE1(marineRUN, marineFlipY(marineBox()), vec2f(0.7, 0.5), marineOff());
    c *= 1.0 + ((0.06 - rn.r) * 0.5 + (0.5 - rn.b) * 0.1) * vert * (0.3 + age) * (1.0 - marineFade);
  }
  //
  if (rust > 0.01) { c = mix(c, c * vec3f(0.62, 0.45, 0.33), saturate(rust * (0.5 + gm.g) * 1.1) * 0.8); }

  var ao = 1.0 - cav * 0.5;
  //
  let ew = (1.0 - bss(0.0, 0.01 + gPx, w.edge)) * w.keep * (1.0 - bss(0.01, 0.04, gPx));
  c *= 1.0 - 0.15 * ew;
  c *= 1.0 - 0.2 * (1.0 - bss(0.0, 0.03 + 0.05 * gm.b, w.end)) * old;

  if (marineNear && gPx < 0.015) {
    let px = max(gPx, 0.0007);
    //
    if (marineHas(w, 512u) && w.end < 0.5 && !painted) {
      let e = select(0.0, 1.0, w.f.q.x > w.len * 0.5);
      let er = marineRnd(e * 7.0 + floor(r.x * 999.0), 0.71);
      let L = (0.08 + 0.35 * er.x) * old;
      let y = (er.y - 0.5) * w.hw * 1.2 + (gm.r - 0.5) * 0.01;
      let ck = marineLine(w.f.q.y - y, 0.004 * saturate(1.0 - w.end / max(L, 1e-3)) + 0.0005, px) * step(w.end, L) * step(0.35, er.z);
      c *= 1.0 - 0.8 * ck; ao *= 1.0 - 0.5 * ck;
    }
    //
    if (marineHas(w, 2u)) {
      let a = (w.f.q.x + w.ph) / 0.6; let ni = floor(a + 0.5);
      var dx = (a - ni) * 0.6;
      let at = w.f.q.x - dx;
      if (at < 0.03 && w.end < 1.0) { dx -= 0.04 - at; } else if (at > w.len - 0.03) { dx += at - (w.len - 0.04); }
      let sd = sign(w.f.q.y);
      let nr = marineRnd(ni * 2.0 + sd + floor(r.y * 777.0), 0.19);
      let d = vec2f(dx + (nr.x - 0.5) * 0.012, abs(w.f.q.y) - w.hw * 0.55 + (nr.y - 0.5) * 0.008);
      let head = 1.0 - bss(0.003, 0.004 + px, length(d));
      let bleed = exp(-length(d * vec2f(0.4, 1.6)) / (0.01 + 0.018 * nr.z)) * (0.3 + 0.7 * nr.z) * (0.4 + old);
      let k = 1.0 - bss(0.008, 0.015, gPx);
      c = mix(c, c * vec3f(0.6, 0.52, 0.46), saturate(bleed) * 0.7 * k);
      c = mix(c, vec3f(0.06, 0.045, 0.038), head * 0.85 * k);
      sl += d / 0.005 * head * 0.3;
    }
    //
    if (marineHas(w, 128u)) {
      let sp = 1.6; let a = (w.f.q.x - 0.25) / sp; let ni = floor(a + 0.5);
      let d = vec2f((a - ni) * sp, w.f.q.y);
      let nr = marineRnd(ni + floor(r.x * 555.0), 0.53);
      let down = -dot(vec3f(0, 1, 0), w.f.B) * d.y - dot(vec3f(0, 1, 0), w.f.T) * d.x;
      let side = abs(dot(vec3f(0, 1, 0), w.f.B)) * d.x + abs(dot(vec3f(0, 1, 0), w.f.T)) * d.y;
      let run = select(0.0, exp(-down / (0.08 + 0.2 * nr.x)), down > 0.0) * (1.0 - bss(0.004, 0.02 + down * 0.05, abs(side)));
      let halo = exp(-length(d) / 0.03);
      let kb = 1.0 - bss(0.01, 0.015, gPx);
      c = mix(c, c * vec3f(0.62, 0.48, 0.38), saturate(run * 0.8 + halo * 0.7) * (0.4 + 0.6 * nr.y) * kb);
      let wash = (1.0 - bss(0.016, 0.016 + px, max(abs(d.x), abs(d.y)))) * kb;
      let head = (1.0 - bss(0.009, 0.009 + px, length(d))) * kb;
      c = mix(c, marineRustC(0.2 + nr.z * 0.5), wash * 0.9);
      c = mix(c, marineRustC(0.5) * 0.8, head);
      sl += d / 0.012 * head * 0.6;
      rough = mix(rough, 0.7, wash);
    }
  }

  c *= 1.0 - 0.7 * w.gap;
  if (marineHas(w, 64u)) { c *= 0.97; }
  s.alb = max(c * K.x, vec3f(0.0));
  s.rough = rough; s.spec = spec;
  s.ao = ao * (1.0 - 0.35 * shade) * (1.0 - 0.4 * w.gap);
  //
  let tilt = (r.yz - 0.5) * 0.05 * old * w.keep;
  let cup = w.across * (r.x - 0.4) * 0.12 * old * w.keep * select(0.0, 1.0, marineHas(w, 1u) || marineHas(w, 16u));
  var nrm = sl * 1.1 * bump * K.y + tilt + vec2f(0.0, cup);
  if (marineHas(w, 16u) || marineHas(w, 64u)) { nrm.y += sign(w.across) * bss(0.75, 1.0, abs(w.across)) * 0.5 * w.keep; }
  s.n = marineN(w.f, nrm);
  if (marineNear && gPx < 0.006 && !painted) { s.sh = mix(marineSelf(w, h), 1.0, bss(0.003, 0.006, gPx)); }
  return s;
}

//
//
fn marineHullF() -> marineF {
  if (marineO0.x < 2.5) { return marineBox(); }
  let X = vec3f(marineO1.z, 0.0, marineO1.w); let Z = vec3f(-X.z, 0.0, X.x);
  let nl = xToLocal(gN);
  let rel = marineP0 - vec3f(marineO1.x, marineO0.z, marineO1.y);
  let zs = select(-1.0, 1.0, dot(rel, Z) >= 0.0);
  var f: marineF;
  if (abs(dot(nl, X)) > 0.8) { f = marineAx(Z, vec3f(0, 1, 0)); f.q.x += 3.1; return f; }
  //
  let girth = select(-0.8, 0.8, marineD(u32(marineO0.y) - 1u).w > 0.0);
  f = marineAx(X, vec3f(0, 1, 0) + Z * zs * girth);
  f.q += vec2f(-dot(vec3f(marineO1.x, 0.0, marineO1.y), X) + zs * 1.7, 0.0);
  return f;
}

fn marineHull(c0: vec3f, mat: u32) -> BS {
  let K = marineK();
  var s = bS(c0, 0.6);
  let woody = mat != 17u; let bare = mat == 3u;
  let inner = gAux > 0.31 && gAux < 0.37; let fit = gAux > 0.37; let ashore = gAux > 0.25 && gAux < 0.31;
  let val = select(gRoughIn, gExt / 0.51, mat == 17u);
  let age = gAge; let wear = gWear;
  let f = marineHullF();
  let dn = marineFlipY(f);
  let o = marineOff();
  let m = marineE1(marineMACRO, f, vec2f(0.22, 0.35), o);
  let up = bss(0.3, 0.9, gN.y); let vert = 1.0 - bss(0.55, 0.9, abs(gN.y));
  let lum = bLum(c0); let pale = bss(0.2, 0.45, lum);
  var rn = vec4f(0.06, 0.05, 0.5, 1.0); var sc = vec4f(0.05, 0.06, 0.5, 1.0);
  if (marineNear) {
    if (vert > 0.0 || (!inner && !fit)) { rn = mix(marineE1(marineRUN, dn, vec2f(0.8, 0.8), o), rn, marineFade); }
    sc = mix(marineB1(marineSCUFF, f, vec2f(0.9, 1.5), o.yx), sc, marineFade);
  }
  var c = c0;
  var rough = 0.5; var spec = 1.0; var ao = 1.0; var nrm = gN;
  //
  let ch = saturate(age * (0.55 + 0.7 * m.r) + up * 0.15);
  let chalked = mix(bSat(c0, 0.72) * 1.15 + vec3f(0.01), c0 * vec3f(0.97, 0.965, 0.94), pale);
  c = mix(c0, chalked, ch * 0.7);
  c *= 1.0 + (m.g - 0.5) * 0.08 * (0.3 + age);

  var w: marineW; var tone = 1.0; var groove = 0.0; var seam = 0.0; var lapUp = 0.0;
  if (woody) {
    w = marinePc;
    let t = marinePlank(w, 0, vec2f(0.0));
    tone = t.r * 2.0; groove = saturate((0.6 - t.a) * 4.0);
    let sl = marineSl(t.gb) * vec2f(sign(w.k.x), 1.0);
    let lapd = marineHas(w, 32u) || (marineHas(w, 256u) && w.skin < 1.5);
    var bump = sl * select(0.3, 1.0, bare) * K.y;
    if (marineHas(w, 16u)) { c *= 1.0 + (w.r.y - 0.5) * 0.2; }
    //
    var lapE = 0.0;
    if (lapd) {
      let top = select(w.across, -w.across, inner);
      lapE = bss(0.7, 1.0, -top) * w.keep;
      let under = bss(0.55, 1.0, top) * w.keep;
      let drawnLap = marineHas(w, 256u) && !inner;
      let lk = select(1.0, 0.5, drawnLap);
      ao *= 1.0 - 0.4 * under * lk; c *= 1.0 - 0.18 * under * lk;
      //
      if (marineHas(w, 256u)) { bump.y += select(0.0, -0.22, inner) * w.keep; }
      if (drawnLap) { w.gap *= 0.5; lapUp = 0.1; }
    }
    seam = w.gap;
    let o2 = w.r.xy * 3.0;
    if (bare) {
      let clear = marineHas(w, 2048u);
      c *= max(1.0 + (tone - 1.0) * select(1.4, 0.7, clear), 0.2);
      if (clear) { bump *= 0.4; }
      c *= vec3f(1.0 + groove * 0.1, 1.0, 1.0 - groove * 0.1);
      let sv = saturate(wear * 0.6 + (m.r - 0.5) + lapE * 0.5) * age;
      c = mix(c, vec3f(bLum(c)) * vec3f(1.3, 1.27, 1.22) + 0.01, sv * 0.45);
      if (gPar > 0.0) { c = mix(c, vec3f(0.04, 0.033, 0.028) * (0.5 + 0.5 * tone), gPar * (1.0 - 0.4 * sv)); }
      c *= 1.0 - 0.3 * sc.g * wear;
      rough = mix(0.82, 0.6, gPar); spec = 0.5;
    } else {
      var pl = vec4f(0.5, 0.06, 0.5, 1.0);
      if (marineNear) { pl = mix(marineB1(marinePEEL, w.f, vec2f(0.5, 1.0), o2), pl, marineFade); }
      let farP = select(1.0, marineFar(0.03), marineNear);
      c *= 1.0 + (tone - 1.0) * 0.4 + (pl.b - 0.5) * 0.12 * age;
      let cover = saturate((age - 0.35) * 0.22 + wear * age * 0.18 + lapE * 0.25 * age + (w.r.x - 0.5) * 0.1 + (m.b - 0.5) * 0.12) * K.z;
      let loss = marineCov(pl.r, cover, 0.01 + gPx * 0.5, farP);
      let rim = max(marineCov(pl.r, cover + 0.04, 0.015, farP) - loss, 0.0);
      c *= 1.0 - 0.35 * rim - 0.3 * pl.g * age;
      let under = mix(vec3f(0.15, 0.13, 0.108), vec3f(0.2, 0.14, 0.09), w.r.z * 0.6) * tone;
      c = mix(c, under, loss);
      c *= 1.0 - 0.45 * groove * age;
      rough = mix(mix(0.35, 0.7, ch), 0.9, loss); spec = mix(1.0, 0.5, loss);
      bump = sl * mix(0.3, 1.0, loss) * K.y + bump * vec2f(0.0, 0.5);
      ao *= 1.0 - 0.3 * rim;
    }
    //
    if (lapd && !inner && marineNear && gPx < 0.008) {
      let d = vec2f((fract(w.f.q.x / 0.11) - 0.5) * 0.11, (w.across + 0.8) * w.hw);
      let rv = 1.0 - bss(0.004, 0.005 + gPx, length(d));
      c = mix(c, vec3f(0.10, 0.09, 0.07), rv * 0.8 * (1.0 - bss(0.004, 0.008, gPx)));
    }
    c *= 1.0 - 0.6 * seam; ao *= 1.0 - 0.4 * seam;
    nrm = normalize(marineN(w.f, bump) + vec3f(0.0, lapUp, 0.0));
  } else {
    //
    rough = mix(0.22, 0.62, ch * ch);
    if (fit) { rough = mix(0.35, 0.7, ch); }
    let where_ = select(select(1.0, 0.35, inner), 0.6, fit);
    let scuff = saturate((sc.g * 1.3 + sc.r * 0.9) * (0.1 + wear * 1.3) * (0.3 + age) * saturate(m.b * 1.6 - 0.2) * where_) * K.z;
    let scc = mix(mix(c, vec3f(0.30, 0.295, 0.28), 0.45), c * vec3f(0.62, 0.61, 0.59), pale);
    c = mix(c, scc, saturate(scuff) * 0.6);
    rough = mix(rough, 0.8, saturate(scuff));
    //
    let chip = marineCov(sc.b, saturate((age - 0.5) * 0.05 * wear * 2.0) * where_, 0.01, select(1.0, marineFar(0.01), marineNear));
    c = mix(c, mix(vec3f(0.3, 0.29, 0.26), vec3f(0.25, 0.24, 0.21), pale), chip * 0.7);
    //
    nrm = normalize(gN + (f.T * (m.r - 0.5) + f.B * (m.b - 0.5)) * 0.05);
  }
  //
  let runA = saturate(rn.r * 2.0 + (rn.b - 0.6) * 0.6) * vert * age * age * 1.2 * select(1.0, 0.5, fit) * K.z * select(1.0, 0.5, !woody);
  c *= mix(vec3f(1.0), vec3f(0.70, 0.68, 0.64), saturate(runA) * 0.6);
  if (!fit && woody) { c = mix(c, c * vec3f(0.75, 0.58, 0.45), saturate(rn.g * 2.0) * vert * age * 0.4); }
  rough = mix(rough, 0.8, saturate(runA) * 0.5);

  if (inner) {
    var gr = vec4f(0.5, 0.5, 0.25, 1.0);
    var gf = f; if (woody) { gf = w.f; }
    if (marineNear && gPx < 0.04) { gr = marineE1(marineGROW, gf, vec2f(0.9), o); }
    let farG = select(1.0, marineFar(0.04), marineNear);
    let d = saturate(val * (0.55 + 0.9 * m.g) + groove * 0.15);
    let dc = mix(vec3f(0.13, 0.115, 0.085), vec3f(0.085, 0.09, 0.06), m.r);
    let film = marineCov(saturate(gr.g * 0.5 + m.b * 0.5), d * 0.7, 0.25, farG);
    c = mix(c, mix(c * vec3f(0.6, 0.57, 0.5), dc, 0.4), saturate(d * 0.5 + film * 0.5));
    rough = mix(max(rough, 0.45), 0.9, d);
    //
    if (!woody && abs(wear - 0.5) < 0.03) {
      rough = max(rough, 0.75);
      if (marineNear && gPx < 0.008) {
        let q = vec2f(marineP0.x + marineP0.z, marineP0.x - marineP0.z) / 0.02;
        let k = 1.0 - bss(0.003, 0.008, gPx);
        let cell = fract(q) * 2.0 - 1.0;
        let gap = bss(0.55, 0.9, max(abs(cell.x), abs(cell.y))) * k;
        c *= 1.0 - 0.18 * gap; ao *= 1.0 - 0.25 * gap;
        nrm = normalize(nrm + xToWorld(vec3f(cell.x + cell.y, 0.0, cell.x - cell.y)) * 0.12 * k);
      }
    }
    //
    if (!woody && val > 0.6) { let pool = bss(0.62, 0.7, val + (m.r - 0.5) * 0.2) * up; c *= 1.0 - 0.3 * pool; rough = mix(rough, 0.12, pool); }
  } else if (!fit) {
    var fo = vec4f(0.5, 0.5, 0.15, 1.0);
    let h0 = val * 1.5 - 0.5;
    if (h0 < 0.4) {
      if (marineNear) { fo = marineE1(marineFOUL, dn, vec2f(1.25), o); }
      let far = select(1.0, marineFar(0.03), marineNear);
      let h = h0 + (m.g - 0.5) * 0.06 + (rn.b - 0.5) * 0.05;
      let soft = 0.015 + gPx;
      let amt = 0.3 + 0.7 * age;
      let scum = (1.0 - bss(0.05, 0.22 + soft, h)) * amt;
      let ac = (1.0 - bss(0.0, 0.12 + soft, h)) * amt;
      let alg = marineCov(fo.g, ac, 0.08, far);
      if (ashore) {
        let pt = 0.4 + 0.6 * m.r;
        c = mix(c, c * vec3f(0.85, 0.82, 0.75), scum * 0.7);
        c = mix(c, mix(c * vec3f(0.74, 0.72, 0.64), vec3f(0.2, 0.19, 0.14), 0.25), alg * pt * 0.7);
      } else {
        let tide = marineLine(h - 0.15, 0.02, soft) * amt;
        c = mix(c, c * vec3f(0.70, 0.64, 0.50), saturate(scum * 0.8 + tide * 0.4));
        let acol = mix(vec3f(0.07, 0.078, 0.03), vec3f(0.13, 0.11, 0.045), saturate(m.b + (fo.g - 0.5)));
        c = mix(c, mix(acol, c * 0.4, 0.2), alg * 0.9);
        rough = mix(rough, 0.45, (1.0 - bss(0.0, 0.06, h0)));
      }
      rough = mix(rough, 0.85, scum * select(0.5, 0.8, ashore));
    }
  }
  if (ashore) {
    var gr = vec4f(0.5, 0.5, 0.25, 1.0);
    if (marineNear && gPx < 0.03) { gr = marineE1(marineGROW, f, vec2f(0.8), o); }
    let farG = select(1.0, marineFar(0.03), marineNear);
    let d = saturate((m.g - 0.4) * 1.5) * age * (0.3 + 0.7 * up);
    c = mix(c, c * vec3f(0.8, 0.79, 0.75), marineCov(gr.g, d * 0.6, 0.15, farG) * 0.7);
    let li = marineCov(gr.r, saturate(age - 0.6) * 0.25 * up * m.b, 0.03, farG);
    c = mix(c, vec3f(0.28, 0.27, 0.2), li * 0.6);
  }
  s.alb = max(c, vec3f(0.0)); s.rough = rough; s.spec = spec; s.ao = ao; s.n = nrm;
  return s;
}

//
fn marineStone(c0: vec3f, mat: u32) -> BS {
  let K = marineK();
  var s = bS(c0, 0.85);
  var f = marineBox();
  let o = vec2f(gSeed * 7.1, gSeed * 3.3);
  let m = marineE1(marineMACRO, marineBroad(), vec2f(0.5), o);
  var c = c0; var joint = 0.0; var bump = vec2f(0.0);
  if (mat == 16u) {
    //
    f = marineF(gUV, gDx, gDy, xT(), xB());
    let sz = vec2f(0.55, 0.28);
    let q = gUV + (m.gb - 0.5) * 0.06;
    let row = floor(q.y / sz.y); let rh = bH2(vec2f(row, 7.0), gSeed);
    let len = sz.x * (0.7 + 0.7 * rh);
    let x = q.x / len + rh * 13.0; let ci = floor(x);
    let fq = vec2f(fract(x) * len, fract(q.y / sz.y) * sz.y);
    let e = min(min(fq.x, len - fq.x), min(fq.y, sz.y - fq.y));
    let r = bH3(vec2f(ci, row), gSeed);
    let keep = bKeep(sz.y, gPx);
    joint = mix(0.15, 1.0 - bss(0.02, 0.04 + gPx, e), keep);
    c *= (1.0 + (r.x - 0.5) * 0.5 * keep) * mix(vec3f(1.0), vec3f(1.12, 0.97, 0.9), r.y * keep);
    let bev = (1.0 - bss(0.0, 0.06, e)) * keep;
    bump = (fq / vec2f(len, sz.y) - 0.5) * 2.0 * bev * 0.6 + (r.yz - 0.5) * 0.15 * keep;
    f.q += r.xy;
  }
  let conc = mat == 8u;
  let k = vec2f(select(1.25, 0.8, conc));
  let t = marineE1(marineSTONE, f, k, o);
  var tone = t.r * 2.0; var feld = 0.5; var cav = 0.0;
  if (marineNear) { let x = marineE1(marineSTONEX, f, k, o); feld = mix(x.r, 0.5, marineFade); cav = x.g * (1.0 - marineFade); }
  var sl = marineSl(t.gb) * K.y;
  if (conc) {
    tone = 1.0 + (tone - 1.0) * 0.5; sl *= 0.4;
    if (abs(gN.y) < 0.5) { c *= 1.0 - 0.1 * bBand(gW.y / 0.15, 0.05, gPx / 0.15); }
    let rn = marineE1(marineRUN, marineFlipY(f), vec2f(0.4, 0.35), o);
    c *= 1.0 - saturate(rn.r * 2.0 + (rn.b - 0.5)) * 0.35 * gAge * (1.0 - abs(gN.y));
    c = mix(c, c * vec3f(0.6, 0.62, 0.55), gWear);
  } else {
    let fd = feld - 0.5;
    c *= vec3f(1.0 + fd * 0.25, 1.0, 1.0 - fd * 0.18);
  }
  c *= tone * (0.85 + 0.3 * m.r);
  //
  var gr = vec4f(0.5, 0.5, 0.25, 1.0);
  if (marineNear && gPx < 0.03) { gr = marineE1(marineGROW, f, vec2f(0.9), o * 1.3); }
  let farG = select(1.0, marineFar(0.03), marineNear);
  let up = max(gN.y, 0.0);
  let dry = select(1.0, bss(0.4, 0.9, gW.y), gAux > 0.08 && gAux < 0.19);
  let lc = saturate((gAge * 0.35 + up * 0.15 - 0.1) * (0.3 + 1.4 * m.b)) * dry * K.z;
  let li = marineCov(gr.r, lc, 0.03, farG);
  let body = mix(0.7 + 0.6 * fract(gr.b * 2.0), 1.0, farG);
  let lcol = mix(mix(vec3f(0.33, 0.34, 0.29), vec3f(0.28, 0.19, 0.09), step(0.65, m.r)), vec3f(0.07, 0.07, 0.065), mix(step(0.5, gr.b), 0.45, farG) * 0.8);
  c = mix(c, lcol * body, li * 0.75);
  let moss = marineCov(saturate(gr.g + cav * 0.2), saturate((m.g - 0.55) * 1.5) * up * gAge * dry, 0.06, farG);
  c = mix(c, vec3f(0.07, 0.085, 0.03) * body, moss * 0.8);
  c = mix(c, c0 * 0.35, joint);
  s.alb = c; s.ao = (1.0 - cav * 0.5) * (1.0 - 0.4 * joint);
  s.n = marineN(f, sl * (1.0 - 0.5 * li) + bump);
  s.rough = mix(0.8, 0.95, max(li, moss)); s.spec = 0.7;
  return s;
}

//
fn marineMetal(c0: vec3f, mat: u32) -> BS {
  var s = bS(c0, 0.5);
  let f = marineBox();
  let o = vec2f(gSeed * 3.7, gSeed * 9.1);
  let m = marineE1(marineMACRO, marineBroad(), vec2f(1.3), o);
  var sc = vec4f(0.05, 0.06, 0.5, 1.0); var rn = vec4f(0.06, 0.05, 0.5, 1.0);
  if (marineNear) { sc = mix(marineB1(marineSCUFF, f, vec2f(1.6), o), sc, marineFade); rn = mix(marineE1(marineRUN, marineFlipY(f), vec2f(0.8, 0.6), o), rn, marineFade); }
  let far = select(1.0, marineFar(0.015), marineNear);
  let vert = 1.0 - abs(gN.y);
  let fld = saturate(sc.b * 0.7 + m.g * 0.3 + rn.g * 0.5);
  let rc = marineRustC(saturate(m.r * 0.8 + (sc.b - 0.5) * 0.8 + sc.g));
  var c = c0; var rust = 0.0;
  if (mat == 12u) {
    rust = marineCov(fld, saturate(0.15 + (gAge - 0.3) * 1.1), 0.06, far);
    c = mix(c0 * (0.8 + 0.4 * m.r) + sc.r * 0.05, rc, rust);
    s.metal = 0.5 * (1.0 - rust); s.rough = mix(0.5, 0.9, rust);
  } else if (mat == 5u && gPar > 0.5) {
    //
    rust = marineCov(fld, saturate((gAge - 0.45) * 0.5 + gWear * 0.4), 0.05, far);
    c = c0 * (0.85 + 0.3 * m.r) * (1.0 + sc.r * 0.3);
    let bloom = saturate((m.b - 0.5) * 2.0) * gAge;
    c = mix(c, vec3f(0.45, 0.45, 0.44), bloom * 0.4);
    c = mix(c, rc, rust);
    s.metal = 0.8 * (1.0 - rust) * (1.0 - bloom * 0.5); s.rough = mix(0.42 + (m.g - 0.5) * 0.2 + bloom * 0.2, 0.9, rust);
  } else {
    let chalk = saturate(gAge * 0.6 + (m.r - 0.5) * 0.5);
    c = mix(c0, bSat(c0, 0.7) * 1.1 + 0.008, chalk * 0.5);
    c *= 1.0 - 0.25 * saturate(rn.r * 2.5) * gAge * vert;
    rust = marineCov(fld, saturate((gAge - 0.5) * 0.4 + gWear * 0.4 + sc.r * 0.3), 0.03, far);
    c = mix(c, rc * 1.2, saturate(rn.g * 2.0) * gAge * vert * 0.5);
    c = mix(c, rc, rust);
    s.rough = mix(mix(select(0.4, 0.3, mat == 17u), 0.65, chalk), 0.85, rust);
  }
  s.alb = c;
  s.n = marineN(f, (vec2f(sc.b, m.g) - 0.5) * (0.1 + 0.4 * rust));
  return s;
}

//
fn marineMesh(q: vec2f, px: f32, cell: f32) -> f32 {
  let m = vec2f(q.x + q.y, q.y - q.x) / cell;
  return max(bBand(m.x, 0.14, px / cell * 1.4), bBand(m.y, 0.14, px / cell * 1.4));
}
fn marineCloth(c0: vec3f) -> BS {
  var s = bS(c0, 0.95);
  let f = marineF(gUV, gDx, gDy, xT(), xB());
  let o = vec2f(gSeed * 3.1, gSeed * 1.7);
  let t = marineE1(marineCLOTH, f, vec2f(0.6), o);
  let m = marineE1(marineMACRO, f, vec2f(0.5), o);
  var c = c0 * (1.0 + (t.r - 0.5) * 1.6) * (0.9 + 0.2 * m.r);
  var sl = marineSl(t.gb);
  c = mix(c, bSat(c, 0.6), gAge * 0.5);
  s.spec = 0.4; s.sheen = 1.0; s.trans = 0.25;
  if (gAux > 0.17 && gAux < 0.19) {
    //
    let q = f.q * vec2f(0.6, 1.3) + (m.rg - 0.5) * 0.5 + (t.r - 0.5) * 0.08;
    let a = marineMesh(q, gPx, 0.035); let b = marineMesh(q.yx * 1.3 + vec2f(0.3, 0.1) + (t.gb - 0.5) * 0.08, gPx, 0.03);
    let k = max(a, b * 0.7);
    c *= 0.62 + 1.1 * k;
    s.ao = 0.6 + 0.4 * k; s.trans = 0.1; sl *= 1.5;
  } else if (gAux > 0.36) {
    //
    c = c0 * (1.0 + (t.r - 0.5) * 0.6) * (0.92 + 0.16 * m.r);
    c = mix(c, c * vec3f(0.78, 0.78, 0.72), saturate((m.g - 0.45) * 1.5 + t.a * 0.3) * 0.5);
    let seam = marineLine((fract(f.q.x / 1.2) - 0.5) * 1.2, 0.025, gPx);
    c *= 1.0 - 0.12 * seam;
    s.rough = 0.6; s.spec = 0.8; s.sheen = 0.3; s.trans = 0.05; sl *= 0.8;
  } else {
    c = mix(c, c * vec3f(0.75, 0.72, 0.66), saturate(t.a - 0.1) * gAge);
  }
  s.alb = c; s.n = marineN(f, sl * 0.8);
  return s;
}
fn marineRope(c0: vec3f) -> BS {
  var s = bS(c0, 0.95);
  let m = textureSampleLevel(marineE, xRep, gW.xz * 0.9 + gW.y * 0.7, marineMACRO, 2.0);
  var c = c0 * (0.85 + 0.3 * m.g);
  s.spec = 0.4; s.sheen = 0.6;
  if (gMode == 3u) {
    //
    let ph = (gUV.x + gUV.y) * 3.0;
    let fw = (abs(gDx.x) + abs(gDy.x) + abs(gDx.y) + abs(gDy.y)) * 3.0;
    let keep = bKeep(1.0, fw);
    let a = fract(ph) * 2.0 - 1.0;
    let prof = sqrt(max(1.0 - a * a, 0.0));
    let yarn = 0.5 + 0.5 * sin((gUV.x * 2.0 - gUV.y * 5.0) * 18.85);
    let ky = bKeep(0.2, fw);
    let sh = mix(0.95, 0.6 + 0.55 * prof, keep) * (1.0 + (yarn - 0.5) * 0.3 * ky);
    c *= sh;
    s.ao = mix(1.0, 0.5 + 0.5 * prof, keep);
    s.n = normalize(gN + normalize(xT() + xB()) * a * 0.9 * keep);
  }
  s.alb = c;
  return s;
}

//
//
fn marineLean(c0: vec3f, mat: u32, timber: bool, hull: bool) -> BS {
  let K = marineK();
  var s = bS(c0, 0.88); s.spec = 0.5;
  var c = c0; let age = gAge; let up = bss(0.4, 0.85, gN.y);
  let pale = bss(0.2, 0.45, bLum(c0));
  let chalked = mix(bSat(c0, 0.72) * 1.15 + vec3f(0.01), c0 * vec3f(0.97, 0.965, 0.94), pale);
  var tone = 1.0; var groove = 0.0;
  let w = marinePc;
  if (timber) {
    let t = marinePlank(w, 0, vec2f(0.0));
    tone = t.r * 2.0; groove = saturate((0.6 - t.a) * 4.0);
    s.n = marineN(w.f, marineSl(t.gb) * vec2f(sign(w.k.x), 1.0) * K.y * select(0.35, 1.0, mat == 3u || mat == 22u));
  }
  var wet = 1.0;
  if (hull) {
    wet = 0.0;
    let woody = mat != 17u; let inner = gAux > 0.31 && gAux < 0.37; let fit = gAux > 0.37;
    let val = select(gRoughIn, gExt / 0.51, mat == 17u);
    let ch = saturate(age * 0.9 + up * 0.15);
    c = mix(c0, chalked, ch * 0.7) * (1.0 - 0.05 * age);
    if (woody) {
      if (marineHas(w, 16u)) { c *= 1.0 + (w.r.y - 0.5) * 0.2; }
      if (mat == 3u) {
        c *= max(1.0 + (tone - 1.0) * 1.4, 0.2);
        c = mix(c, vec3f(bLum(c)) * vec3f(1.3, 1.27, 1.22) + 0.01, saturate(gWear * 0.6) * age * 0.45);
        c = mix(c, vec3f(0.04, 0.033, 0.028) * (0.5 + tone * 0.5), gPar);
        s.rough = 0.8;
      } else {
        let loss = saturate((age - 0.35) * 0.22 + gWear * age * 0.18 + 0.02 * age) * K.z;
        c = mix(c * (1.0 + (tone - 1.0) * 0.4), vec3f(0.17, 0.135, 0.1) * tone, loss) * (1.0 - 0.45 * groove * age);
        s.rough = mix(0.35, 0.7, ch); s.spec = 1.0;
      }
      c *= 1.0 - 0.6 * w.gap; s.ao = 1.0 - 0.4 * w.gap;
    } else { s.rough = mix(0.22, 0.62, ch * ch); s.spec = 1.0; }
    if (inner) {
      let d = saturate(val + groove * 0.15);
      c = mix(c, mix(c * vec3f(0.6, 0.57, 0.5), vec3f(0.11, 0.1, 0.072), 0.4), d * 0.6);
      s.rough = mix(max(s.rough, 0.45), 0.9, d);
    } else if (!fit) {
      let h = val * 1.5 - 0.5; let amt = 0.3 + 0.7 * age;
      let ashore = gAux > 0.25;
      c *= mix(vec3f(1.0), select(vec3f(0.70, 0.64, 0.50), vec3f(0.85, 0.82, 0.75), ashore), (1.0 - bss(0.05, 0.24, h)) * amt * 0.8);
      c = mix(c, select(vec3f(0.1, 0.094, 0.038), c * 0.85, ashore), (1.0 - bss(0.0, 0.14, h)) * amt * 0.8);
    }
  } else if (timber) {
    let deck = mat == 22u; let old = bss(0.25, 0.85, age);
    if (marineHas(w, 16u)) { c *= (1.0 + (w.r.y - 0.5) * 0.3) * mix(vec3f(1.0), vec3f(1.06, 0.99, 0.92), w.r.z); }
    var walk = select(0.0, gWear, deck); var damp = 0.25; var shade = 0.0;
    if (marineO0.x < 1.5) {
      let D = marineDeck();
      let on = select(0.0, 1.0, deck || (up > 0.5 && abs(marineP0.y - marineO1.w) < 0.25));
      walk = mix(walk, D.r, 0.75) * on * select(1.0, 0.3, age < 0.45);
      damp = mix(damp, D.g, on); shade = D.a * on;
      c = mix(c, c * vec3f(0.62, 0.45, 0.33), saturate(D.b * on * 1.1) * 0.8);
    }
    if (mat == 2u || mat == 1u) {
      let ch = saturate(age * 0.9 + up * 0.2);
      let loss = saturate((age - 0.35) * 0.45 + gWear * 0.3 + up * 0.06) * K.z;
      c = mix(mix(c, chalked, ch * 0.6) * (1.0 + (tone - 1.0) * 0.35), vec3f(0.17, 0.15, 0.128) * tone, loss) * (1.0 - 0.5 * groove * old);
      s.rough = mix(0.45, 0.75, ch); s.spec = 0.8;
    } else {
      let worn = bss(0.68, 0.95, age) * (1.0 - 0.5 * walk) * select(0.5, 1.0, deck);
      c *= max(1.0 + (tone - 1.0) * (1.1 + 0.4 * old - 0.3 * walk), 0.15);
      c = mix(c, vec3f(bLum(c)) * 1.1, saturate(walk * 0.8) * old * 0.5);
      let gc = saturate((damp - 0.14) * 0.85 * (0.25 + 0.9 * old) + worn * 0.15) * K.z;
      c *= mix(vec3f(1.0), vec3f(0.72, 0.71, 0.69), gc * 0.8) * (1.0 + 0.063 * (0.25 + 0.9 * old) + worn * 0.1);
      c = mix(c, vec3f(0.036, 0.03, 0.026) * (0.5 + tone * 0.5), gPar);
      let mc = saturate((damp - 0.4) * 1.1 + shade * 0.3 + worn * 0.3) * old * (1.0 - walk * 0.8) * K.z;
      c *= mix(vec3f(1.0), vec3f(0.55, 0.56, 0.5), mc * 0.42);
      let la = select(0.2 * old, gRoughIn, gAux > 0.08);
      let lc = saturate(la * (1.3 + 0.7 * worn) * (0.25 + 0.35 * worn) * (1.0 - walk * 0.8) * (0.35 + 0.65 * up) * old) * (0.45 + 0.2 * worn) * K.z;
      c = mix(c, vec3f(0.25, 0.225, 0.145) * mix(1.0, tone, 0.6), lc * 0.6);
      s.rough = mix(0.88, 0.72, walk * 0.7);
    }
    c *= (1.0 - 0.7 * w.gap) * K.x * (0.98 - 0.05 * old - 0.04 * (1.0 - up)); //
    s.ao = (1.0 - groove * 0.25) * (1.0 - 0.35 * shade) * (1.0 - 0.4 * w.gap);
  } else if (mat == 7u || mat == 8u || mat == 16u) {
    let f = marineBox();
    let t = marineE1(marineSTONE, f, vec2f(1.25), vec2f(gSeed * 7.1));
    c *= t.r * 2.0 * select(1.0, 0.9, mat == 16u);
    s.n = marineN(f, marineSl(t.gb) * K.y); s.spec = 0.7;
  } else if (mat == 12u) {
    let rust = saturate(0.15 + (age - 0.3) * 1.1);
    c = mix(c0, marineRustC(1.0), rust); s.metal = 0.5 * (1.0 - rust); s.rough = mix(0.5, 0.9, rust); s.spec = 1.0; wet = 0.6;
  } else if (mat == 5u || mat == 17u) {
    let galv = mat == 5u && gPar > 0.5;
    s.metal = select(0.0, 0.7, galv); s.rough = 0.5; s.spec = 1.0; wet = 0.6;
  } else if (mat == 13u || mat == 14u) {
    wet = 0.0; s.rough = 0.9; s.spec = 0.4; s.sheen = 0.6;
    if (gAux > 0.17 && gAux < 0.19) { c *= 0.9; s.ao = 0.7; }
  } else if (mat == 20u) { s.ao = 0.85; }
  else { s.rough = clamp(gRoughIn, 0.05, 1.0); s.metal = gPar; s.spec = 1.0; }
  if (wet > 0.0 && gW.y < 0.7) {
    let amt = wet * select(0.7, 1.0, gAux > 0.08 && gAux < 0.19);
    c = marineWetC(c, (1.0 - bss(0.22, 0.66, gW.y)) * amt * 0.85 * (1.0 - 0.45 * up));
    c = mix(c, vec3f(0.06, 0.06, 0.03), (1.0 - bss(0.0, 0.32, gW.y)) * amt * 0.65);
    c = mix(c, vec3f(0.035, 0.04, 0.02), (1.0 - bss(-0.25, -0.02, gW.y)) * 0.6 * amt);
    s.rough = mix(s.rough, 0.45, (1.0 - bss(0.05, 0.35, gW.y)) * amt * 0.8);
  }
  s.alb = max(c, vec3f(0.0));
  return s;
}

fn marineSurf(c: vec3f, mat: u32) -> BS {
  marineO1 = marineO(1u);
  marineP0 = xLocal(); marinePx = xToLocal(gWx); marinePy = xToLocal(gWy);
  //
  //
  let lim = select(0.07, marineK().w, marineK().w > 0.0);
  marineNear = xMain() && gPx < lim;
  marineFade = select(1.0, bss(lim * 0.64, lim, gPx), marineNear);
  gWetK = 0.0;
  var s: BS;
  let timber = mat == 3u || mat == 22u || mat == 2u || mat == 1u;
  let hull = gAux > 0.19 && gAux < 0.42 && (mat == 17u || mat == 2u || mat == 3u);
  var stony = 0.0; var wet = 1.0; var dry = false;
  if (timber) { marinePc = marinePiece(c); }
  if (marineK().w < 0.0) { return marineLean(c, mat, timber, hull); }
  if (hull) { s = marineHull(c, mat); dry = true; }
  else if (mat == 21u || (timber && (marinePc.fl & 4u) != 0u)) {
    var f = marineF(gUV, gDx, gDy, xT(), xB()); var r = vec2f(gSeed, 0.0);
    if (timber) { f = marinePc.f; r = marinePc.r.xy; }
    s = marineEndGrain(c, f, r);
  }
  else if (timber) { s = marineWood(c, mat); }
  else {
    switch mat {
      case 7u, 8u, 16u: { s = marineStone(c, mat); stony = select(1.0, 0.5, mat == 8u); }
      case 5u, 12u, 17u: { s = marineMetal(c, mat); wet = 0.6; }
      case 13u: { s = marineCloth(c); dry = true; }
      case 14u: { s = marineRope(c); dry = true; }
      case 20u: {
        let f = marineF(gUV, gDx, gDy, xT(), xB());
        let t = textureSampleGrad(marineA, xRep, f.q * vec2f(0.5, 3.0) + gSeed, 14 + i32(gSeed * 1.99), f.dx * vec2f(0.5, 3.0), f.dy * vec2f(0.5, 3.0));
        let g = marineE1(marineSTONE, f, vec2f(0.6, 2.5), vec2f(gSeed));
        s = bS(c * max(1.0 + (t.r * 2.0 - 1.0) * 2.2, 0.3) * (0.6 + 0.8 * g.r), 0.95); s.spec = 0.5;
        s.n = marineN(f, marineSl(t.gb) * 1.8); s.ao = 0.6 + 0.4 * saturate(t.a * 1.6);
      }
      default: {
        let f = marineBox();
        let m = marineE1(marineMACRO, f, vec2f(0.8), vec2f(gSeed));
        s = bS(c * (0.9 + 0.2 * m.r), clamp(gRoughIn + (m.g - 0.5) * 0.15, 0.05, 1.0)); s.metal = gPar;
        if (marineNear) { let sc = marineB1(marineSCUFF, f, vec2f(1.5), vec2f(gSeed)); s.alb += vec3f(0.02) * sc.g * (1.0 - marineFade); }
        //
        if (marineO0.x < 1.5 && bLum(c) < 0.05) {
          s.alb = mix(s.alb, vec3f(0.065, 0.063, 0.06), saturate(m.g - 0.3) * 0.5); s.rough = 0.8; s.spec = 0.7; wet = 0.35;
          if (gExt > 0.25 && marineNear) {
            //
            let v = gUV.y - 0.2016; let px = max(gPx, 0.001);
            let on = 1.0 - bss(0.055, 0.07, abs(v));
            let circ = bBand(v / 0.03, 0.3, px / 0.03);
            let lug = bBand((gUV.x + abs(v) * 0.8) / 0.045, 0.25, px / 0.045);
            let gr = max(circ, lug * 0.8) * on * (1.0 - marineFade);
            s.alb *= 1.0 - 0.6 * gr; s.ao = 1.0 - 0.6 * gr;
            s.n = normalize(gN + xT() * (lug - 0.25) * on * 0.5);
            let rib = bBand(gUV.y / 0.012, 0.4, px / 0.012) * (1.0 - on);
            s.alb *= 1.0 + (rib - 0.4) * 0.3;
          }
        }
      }
    }
  }
  if (!dry && gW.y < 0.92 + gPx) {
    let tagged = gAux > 0.08 && gAux < 0.19;
    s = marineSea(s, marineBox(), wet * select(0.7, 1.0, tagged), stony);
  }
  if (marineO0.x > 1.2 && marineO0.x < 1.3 && marineNear && !hull) { s = marineHb(s, c, mat, timber); }
  return s;
}
`;
