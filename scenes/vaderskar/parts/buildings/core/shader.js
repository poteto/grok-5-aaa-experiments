export const COMMON = /* wgsl */ `
struct BU { k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, vol: vec4f, sh: vec4f, wind: vec4f, xk: array<vec4f, 8> };
struct BP { o: vec4f, u: vec4f, v: vec4f, n: vec4f, prof: vec4f, rect: vec4f, col: vec4f, misc: vec4f };
struct BO {
  o: vec4f, r: vec4f, vlo: vec4f, vn: vec4f, voff: vec4f, s0: vec4f, s1: vec4f, s2: vec4f, st: vec4f, hz0: vec4f, hz1: vec4f, wt0: vec4f, wt1: vec4f, bounce: vec4f, x0: vec4f, x1: vec4f
};
@group(1) @binding(0) var<uniform> bU: BU;
@group(1) @binding(1) var<storage, read> bP: array<BP>;
@group(1) @binding(2) var<storage, read> bO: array<BO>;
@group(1) @binding(3) var bTex: texture_2d_array<f32>;
@group(1) @binding(4) var bRep: sampler;
@group(1) @binding(5) var bAtl: texture_2d<f32>;
@group(1) @binding(6) var bLin: sampler;
@group(1) @binding(7) var bVol: texture_3d<f32>;
@group(1) @binding(8) var bSh: texture_depth_2d;
@group(1) @binding(9) var bCmp: sampler_comparison;

const BPI = 3.14159265;
fn bOff(k: u32) -> bool { return (u32(bU.vol.w) & k) != 0u; }
fn bHu(x: u32) -> u32 {
  var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v;
}
fn bH1(x: f32) -> f32 { return f32(bHu(bitcast<u32>(i32(floor(x * 16.0 + 0.5))) + 7919u) >> 8u) / 16777216.0; }
fn bH2(p: vec2f, s: f32) -> f32 {
  let q = vec2i(floor(p));
  return f32(bHu(bHu(bitcast<u32>(q.x) * 0x9E3779B1u + u32(s * 65535.0)) ^ (bitcast<u32>(q.y) * 0x85EBCA77u)) >> 8u) / 16777216.0;
}
fn bH3(p: vec2f, s: f32) -> vec3f {
  let q = vec2i(floor(p));
  let h = bHu(bHu(bitcast<u32>(q.x) * 0x9E3779B1u + u32(s * 65535.0)) ^ (bitcast<u32>(q.y) * 0x85EBCA77u));
  return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
}
fn bLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn bSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(bLum(c)), c, s), vec3f(0.0)); }
fn bss(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
fn bPulse(x: f32, a: f32, b: f32, w: f32) -> f32 {
  let h = max(w, 1e-5) * 0.5; return clamp((min(x + h, b) - max(x - h, a)) / (2.0 * h), 0.0, 1.0);
}
fn bBand(x: f32, f: f32, w0: f32) -> f32 {
  let w = max(w0, 1e-4); let a = x - w * 0.5; let b = x + w * 0.5;
  return ((floor(b) * f + min(fract(b), f)) - (floor(a) * f + min(fract(a), f))) / w;
}
fn bKeep(size: f32, px: f32) -> f32 { return smoothstep(1.0, 3.0, size / px); }
fn bT(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(bTex, bRep, uv, l, dx, dy); }
fn bL(l: i32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(bTex, bRep, uv, l, lod); }
fn bWet(c: vec3f, w: f32) -> vec3f { return mix(c, c * 0.55 / (1.0 - 0.45 * c), w); }
fn bGGX(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let nl = max(dot(n, l), 0.0); if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a = max(rough * rough, 0.003); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (BPI * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return min(D * V * nl * BPI, 60.0) * F;
}
fn bEnvBRDF(f0: vec3f, rough: f32, nv: f32) -> vec3f {
  let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
`;

export const SURF = /* wgsl */ `
struct BIn {
  @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) c: vec4u, @location(4) a: vec4f, @location(5) b: vec4f, @location(6) id: vec2u
};
struct BV {
  @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec3f,
  @location(4) a: vec4f, @location(5) b: vec4f, @location(6) @interpolate(flat) id: vec4u };
@vertex fn vs(i: BIn) -> BV {
  var o: BV; o.pos = hClip(i.p); o.w = i.p; o.n = i.n.xyz; o.uv = i.uv;
  let c = vec3f(i.c.xyz) / 255.0; o.c = c * c; o.a = i.a; o.b = i.b;
  o.id = vec4u(i.c.w, i.id.x, i.id.y, u32(i.n.w * 127.0 / 32.0 + 0.5));
  return o;
}
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return hShadowClip(p); }

var<private> gW: vec3f; var<private> gN: vec3f; var<private> gV: vec3f; var<private> gUV: vec2f;
var<private> gDx: vec2f; var<private> gDy: vec2f; var<private> gWx: vec3f; var<private> gWy: vec3f;
var<private> gPx: f32; var<private> gT: vec3f; var<private> gB: vec3f;
var<private> gSeed: f32; var<private> gWear: f32; var<private> gPar: f32; var<private> gAge: f32;
var<private> gAux: f32; var<private> gExt: f32;
var<private> gMode: u32; var<private> gKind: u32; var<private> gQ: vec2f; var<private> gQx: vec2f;
var<private> gQy: vec2f;
var<private> gWx4: vec4f;
var<private> gP: BP; var<private> gFine: f32; var<private> gVil: bool; var<private> gRoughIn: f32;
var<private> gOld: f32;

struct BS {
  alb: vec3f, rough: f32, metal: f32, n: vec3f, ao: f32, sh: f32, spec: f32, emit: vec3f, trans: f32, sheen: f32
};
fn bS(c: vec3f, r: f32) -> BS { return BS(c, r, 0.0, gN, 1.0, 1.0, 1.0, vec3f(0.0), 0.0, 0.0); }
fn bTx(l: i32, uv: vec2f, k: vec2f) -> vec4f { return bT(l, uv * k, gDx * k, gDy * k); }
fn bTq(l: i32, uv: vec2f, k: vec2f) -> vec4f { return bT(l, uv * k, gQx * k, gQy * k); }
fn bBump(s: vec2f) -> vec3f { return normalize(gN + gT * s.x + gB * s.y); }
fn bSl(c: vec4f) -> vec2f { return c.gb * 2.0 - 1.0; }
var<private> gPU: vec2f; var<private> gPx2: vec2f; var<private> gPy2: vec2f; var<private> gPT: vec3f;
var<private> gPB: vec3f;
var<private> gOrg: vec3f; var<private> gRot: vec2f;
fn bSetProj() {
  let a = abs(gN);
  if (gAux > 0.5 && gKind == 0u && a.y <= 0.75) { gPT = gT; gPB = gB; gPU = gUV; gPx2 = gDx; gPy2 = gDy; return; }
  let c = gRot.x; let s = gRot.y;
  let X = vec3f(c, 0.0, -s); let Z = vec3f(s, 0.0, c);
  if (a.y > 0.85) { gPT = X; gPB = Z; }
  else {
    let nl = vec2f(dot(gN, X), dot(gN, Z));
    let az = round(atan2(nl.y, nl.x) / (BPI / 4.0)) * (BPI / 4.0);
    let el = round(asin(clamp(gN.y, -1.0, 1.0)) / (BPI / 6.0)) * (BPI / 6.0);
    let h = X * cos(az) + Z * sin(az);
    gPT = vec3f(h.z, 0.0, -h.x);
    gPB = vec3f(0.0, cos(el), 0.0) - h * sin(el);
  }
  let p = gW - gOrg;
  gPU = vec2f(dot(p, gPT), dot(p, gPB)); gPx2 = vec2f(dot(gWx, gPT), dot(gWx, gPB));
  gPy2 = vec2f(dot(gWy, gPT), dot(gWy, gPB));
}
fn bTp(l: i32, k: vec2f, off: vec2f) -> vec4f { return bT(l, gPU * k + off, gPx2 * k, gPy2 * k); }

struct BWood { late: f32, mot: f32, chk: f32, fib: f32, knot: f32, sl: vec2f, drift: f32 };
fn bWood(q: vec2f, dx: vec2f, dy: vec2f, sd: f32) -> BWood {
  let r = bH3(vec2f(sd * 255.0, 3.0), 0.37);
  let v = i32(min(r.x * 3.0, 2.99));
  let k = vec2f(0.25, 1.0) * (0.9 + 0.3 * r.y);
  let uv = (q + vec2f(r.z * 13.0, r.y * 7.0 + sd * 3.0)) * k;
  let a = bT(v * 2, uv, dx * k, dy * k); let b = bT(v * 2 + 1, uv, dx * k, dy * k);
  let dk = vec2f(0.12, 0.9);
  let d = bT(8, q * dk + r.xy * 5.0, dx * dk, dy * dk);
  return BWood(a.r, a.g, a.b, a.a, b.r, bSl(b), d.r);
}

struct BBoard {
  q: vec2f, dx: vec2f, dy: vec2f, sd: f32, edge: f32, cover: f32, gap: f32, ao: f32, sh: f32, bump: vec2f, T: vec3f, B: vec3f, onBat: f32
};
fn bBoards() -> BBoard {
  var o: BBoard;
  o.q = gUV; o.dx = gDx; o.dy = gDy; o.sd = gSeed; o.edge = select(1.0, gExt - abs(gUV.y), gExt > 0.0);
  o.cover = 0.0; o.gap = 0.0; o.ao = 1.0; o.sh = 1.0; o.bump = vec2f(0.0); o.T = gT; o.B = gB; o.onBat = gAux;
  if (gKind != 1u && gKind != 2u && gKind != 9u) { return o; }
  if (VIL && gKind == 1u && gP.misc.x > 0.0) { return vBoards(o); }
  let P = gP; let pitch = P.prof.x; let bw = P.prof.y; let dep = P.prof.z; let sty = i32(P.prof.w + 0.5);
  let horiz = gKind != 1u;
  let across = select(gQ.x, gQ.y, horiz); let along = select(gQ.y, gQ.x, horiz);
  let fa = max(select(abs(gQx.x) + abs(gQy.x), abs(gQx.y) + abs(gQy.y), horiz), 1e-5);
  let keep = bKeep(pitch, fa);
  let L = hSunDir(); let lu = dot(L, P.u.xyz); let lv = dot(L, P.v.xyz); let ln = dot(L, P.n.xyz);
  let la = select(lu, lv, horiz);
  let t = across / pitch;
  var bi = floor(t); var f = fract(t) * pitch;
  if (gKind == 1u) {
    let dj = select(f, f - pitch, f > pitch * 0.5);
    let hw = bw * 0.5;
    let jid = floor(t + 0.5);
    let inner = select(1.0, 0.0, jid < 0.5 || jid * pitch > P.o.w - 0.01);
    let shOff = -la / max(ln, 0.08) * dep;
    if (sty == 2) {
      let gap = bBand(t + hw / pitch, bw / pitch, fa / pitch) * inner;
      o.gap = select(0.0, gap, gMode == 1u);
      if (gMode == 1u) { o.sd = mix(0.5, bH2(vec2f(bi, 1.0), P.n.w), keep); o.edge = min(f, pitch - f) - hw; }
      o.ao = mix(1.0, 0.75 + 0.25 * bss(0.0, 0.03, min(f, pitch - f)), keep * 0.6);
    } else {
      let cov = bBand(t + hw / pitch, bw / pitch, fa / pitch) * inner;
      o.cover = cov;
      if (gMode == 1u) {
        let on = step(abs(dj), hw) * inner;
        o.onBat = on;
        let id = select(bi, jid + 500.0, on > 0.5);
        o.sd = mix(0.5, bH2(vec2f(id, 1.0), P.n.w), keep);
        o.edge = select(min(f, pitch - f) - hw, hw - abs(dj), on > 0.5);
        let near = (1.0 - bss(hw, hw + 0.025, abs(dj))) * (1.0 - on);
        o.ao = mix(1.0 - 0.08, 1.0 - 0.3 * near, keep);
        if (ln > 0.0) {
          let s0 = min(-hw, -hw + shOff); let s1 = max(hw, hw + shOff);
          let sl = clamp((s1 - s0) / pitch, 0.0, 1.0);
          let shade = bBand(t - s0 / pitch, sl, fa / pitch) * inner;
          o.sh = 1.0 - clamp(shade - cov, 0.0, 1.0) * 0.9;
        }
        o.bump = vec2f((bH2(vec2f(bi, 7.0), P.n.w) - 0.5) * 0.06 * keep, 0.0);
      } else if (gAux < 0.5) {
        o.ao = 0.7 + 0.3 * bss(hw, hw + 0.03, abs(dj));
        o.edge = min(f, pitch - f) - hw;
        if (ln > 0.0 && gFine < 0.5) {
          let s0 = min(-hw, -hw + shOff); let s1 = max(hw, hw + shOff);
          o.sh = 1.0 - bPulse(dj, s0, s1, fa) * inner * 0.9;
        }
      }
    }
    if (gMode == 1u) { o.q = vec2f(along, f); o.dx = gQx.yx; o.dy = gQy.yx; o.T = P.v.xyz; o.B = P.u.xyz; }
  } else {
    if (gMode == 1u) {
      o.sd = mix(0.5, bH2(vec2f(bi, 2.0), P.n.w), keep); o.edge = min(f, pitch - f);
      o.q = vec2f(along, f); o.dx = gQx; o.dy = gQy; o.T = P.u.xyz; o.B = P.v.xyz;
      let g = select(0.12, 0.07, gKind == 9u);
      o.gap = bBand(t + select(g, g * 0.5, gKind == 9u), g, fa / pitch);
      if (gKind == 2u) { o.bump = vec2f(0.0, 0.18 * keep); }
    } else if (gKind == 2u) {
      o.ao = 0.65 + 0.35 * bss(0.0, 0.04, pitch - f);
    }
  }
  return o;
}

fn bNails(o: BBoard) -> vec2f {
  if (gKind != 1u || gPx > 0.012) { return vec2f(0.0); }
  let pitch = gP.prof.x; let t = gQ.x / pitch;
  let sty = i32(gP.prof.w + 0.5);
  var cx = select((floor(t + 0.5)) * pitch, (floor(t) + 0.3) * pitch, sty == 2);
  if (vOn) { cx = vNail; }
  let row = floor(gQ.y / 1.1 + 0.6); let ny = row * 1.1 - 0.66 + 0.25;
  let r = bH2(vec2f(floor(t + 0.5), row), gP.n.w);
  let d = vec2f(gQ.x - cx, gQ.y - ny - (r - 0.5) * 0.04);
  let head = 1.0 - bss(0.003, 0.005 + gPx, length(d));
  let run = step(0.55, r) * (1.0 - bss(0.002, 0.008, abs(d.x))) * select(0.0, exp(d.y / (0.04 + 0.1 * r)), d.y < 0.0);
  let k = 1.0 - bss(0.005, 0.012, gPx);
  return vec2f(head, run) * k;
}

fn bSiding(cIn: vec3f, oil: bool) -> BS {
  if (gKind == 1u && !oil && bIsChapel()) { return bChapelBoard(cIn); }
  let o = bBoards();
  let c0 = select(cIn, cIn * vTone, vOn);
  var s = bS(c0, 0.9);
  let W = bWood(o.q, o.dx, o.dy, o.sd);
  let r = bH3(vec2f(o.sd * 255.0, 11.0), 0.71);
  let onWall = gKind == 1u || gKind == 2u;
  let stain = gWx4.x; let expo = gWx4.y; let damp = gWx4.z;
  let age = gAge;
  let near = 1.0 - bss(0.01, 0.04, gPx);
  var broad = 0.5; var runv = vec4f(0.5, 0.5, 0.0, 0.5);
  if (onWall) {
    broad = bTq(8, gQ + gP.n.w * 9.0, vec2f(0.11, 0.09)).r;
    runv = bTq(9, vec2f(gQ.x, -gQ.y) + gP.n.w * 5.0, vec2f(0.35, 0.22));
  }
  else { broad = bL(8, gW.xz * 0.13 + gW.y * 0.07, 3.0).r; }
  let pk = vec2f(0.3, 1.6);
  let pl = bT(11, (o.q + r.xy * 7.0) * pk, o.dx * pk, o.dy * pk);

  var c = c0;

  let fresh = select(0.0, 1.0, onWall && r.z > 0.965 && age > 0.35);
  if (!oil) {
    let lum = bLum(c0);
    var faded = mix(c0, vec3f(lum) * vec3f(1.25, 0.95, 0.85), 0.28) * 1.35 + vec3f(0.012, 0.008, 0.006);
    if (gVil) { faded = mix(c0, vec3f(lum) * vec3f(1.3, 0.95, 0.9), 0.22) * 1.4 + c0 * 0.05; }
    let deep = c0 * vec3f(0.82, 0.72, 0.72);
    let fade = clamp((age * (0.35 + 0.9 * expo)) * 0.9 + (r.x - 0.5) * 0.35 * (0.4 + age) + (broad - 0.5) * 0.7 + (W.drift - 0.5) * 0.4 - fresh, 0.0, 1.0);
    c = mix(mix(deep, c0, bss(0.0, 0.5, expo + 0.25 * (1.0 - age))), faded, fade * 0.75);
    c *= 0.9 + 0.2 * r.y * (0.5 + age) + 0.1 * (1.0 - (0.5 + age)) ;
    c *= 1.0 + (W.mot - 0.5) * 0.35 + (W.fib - 0.5) * 0.22 - W.late * 0.10;
    c *= 1.0 - 0.25 * W.knot * near;
    c *= 1.0 + (runv.x - 0.5) * 0.22 * (0.4 + age);
    var edgeW = (1.0 - bss(0.0, 0.02, o.edge)) * 0.12;
    var wear = (age - 0.35) * 0.75 * (0.4 + expo) + damp * 0.35 * age + stain * 0.2 + gWear * 0.5 + (r.z - 0.5) * 0.25 * age + o.onBat * 0.05 * age - fresh;
    var fld = pl.r * 0.75 + W.late * 0.12 + (W.mot - 0.5) * 0.3 + edgeW + W.chk * 0.2;
    if (VIL && gVil) {
      edgeW = (1.0 - bss(0.0, 0.01, o.edge)) * 0.05;
      wear = (age - 0.45) * 0.6 * (0.4 + expo) + damp * 0.22 * age + stain * 0.12 + gWear * 0.5 + (r.z - 0.55) * 0.3 * age + o.onBat * 0.03 * age - fresh;
      fld = pl.r * 0.62 + (W.drift - 0.5) * 0.35 + W.late * 0.08 + (W.mot - 0.5) * 0.35 + edgeW + W.chk * 0.06 + 0.04;
    }
    let th = 0.86 - wear * 0.6;
    let fw = 0.015 + gPx * 2.0;
    var bare = bss(th, th + fw, fld) * step(0.0, wear + 0.1);
    bare = mix(clamp((wear - select(0.1, 0.2, gVil)) * 0.6, 0.0, 0.5), bare, near);
    var wood = mix(vec3f(0.16, 0.145, 0.13), vec3f(0.11, 0.085, 0.065), r.y) * (0.75 + 0.5 * W.fib);
    var hold = 0.12; var cover = 0.9;
    if (VIL && gVil) {
      wood = mix(vec3f(0.12, 0.105, 0.092), vec3f(0.10, 0.078, 0.062), r.y) * (0.8 + 0.4 * W.fib); hold = 0.3;
      cover = 0.75;
    }
    let thin = bss(th - 0.12, th, fld) * clamp(wear * 3.0, 0.0, 1.0);
    c = mix(c, mix(c, wood, 0.35), thin * 0.7);
    c = mix(c, wood * mix(vec3f(1.0), c0 / max(bLum(c0), 0.02), hold), bare * cover);
    s.rough = 0.92; s.spec = 0.2; s.sheen = 0.3;
    s.n = normalize(gN + o.T * (W.sl.x * 0.5 + o.bump.x) + o.B * (W.sl.y * 0.6 + o.bump.y));
  } else {
    let lum = bLum(c0);
    c = mix(c0, mix(c0, vec3f(lum), 0.3) * vec3f(0.97, 0.95, 0.9), age * (0.4 + 0.6 * pl.a));
    c *= 0.95 + 0.1 * r.y + (W.mot - 0.5) * 0.12 + (broad - 0.5) * 0.1;
    let edgeW = (1.0 - bss(0.0, 0.015, o.edge)) * 0.2;
    let up = bss(0.3, 0.9, gN.y) * 0.15;
    let wear = (age - 0.4) * 0.7 + gWear * 0.5 + up * age + damp * 0.2 + (r.z - 0.5) * 0.15;
    let fld = pl.r + edgeW + (pl.g - 0.5) * 0.15;
    let th = 0.9 - wear * 0.6;
    let fw = 0.01 + gPx * 2.0;
    var bare = bss(th, th + fw, fld);
    bare = mix(clamp((wear - 0.15) * 0.5, 0.0, 0.4), bare, near);
    let rim = bss(th - 0.03, th, fld) * (1.0 - bare) * near;
    let wood = vec3f(0.17, 0.15, 0.125) * (0.7 + 0.6 * W.fib);
    c *= 1.0 - 0.25 * rim - 0.12 * pl.b * bss(0.4, 0.9, age) * near;
    c = mix(c, wood, bare);
    s.rough = mix(mix(0.38, 0.7, age), 0.9, bare); s.spec = 0.9;
    s.n = normalize(gN + o.T * (W.sl.x * 0.2 + o.bump.x) + o.B * (W.sl.y * 0.25 + o.bump.y));
  }
  c *= 1.0 - select(0.45, 0.15, oil) * W.chk * bss(0.3, 0.8, age);
  let st = stain * (0.45 + 0.9 * runv.y) * (0.4 + 0.8 * age);
  c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.58), clamp(st, 0.0, 1.0));
  let grime = clamp(damp * (0.5 + W.drift * 0.8 + (W.fib - 0.5) * 0.5) * (0.35 + 0.8 * age), 0.0, 1.0);
  c = mix(c, c * vec3f(0.55, 0.52, 0.5) + vec3f(0.012, 0.011, 0.008) * select(1.0, 0.4, gVil), grime * 0.75);
  if (onWall) { c *= mix(0.7, 1.0, bss(0.0, 0.06 + 0.08 * r.x, gQ.y)); }
  let nl = bNails(o);
  c = mix(c, vec3f(0.05, 0.03, 0.02), nl.x * 0.6); c = mix(c, c * vec3f(0.6, 0.45, 0.35), nl.y * 0.6 * age);
  c *= 1.0 - select(0.45, 0.75, gKind == 1u) * o.gap;
  s.alb = c; s.ao = o.ao; s.sh = o.sh;
  if (VIL && gVil) { s = vFinish(c0, s, W, o, oil); }
  return s;
}

fn bBareWood(cIn: vec3f, deck: bool) -> BS {
  if (gKind == 8u && bIsChapel()) { return bChapelDoor(cIn); }
  let o = bBoards();
  let c0 = select(cIn, cIn * mix(vec3f(1.0), vTone, 0.5), vOn);
  var s = bS(c0, 0.88);
  let W = bWood(o.q, o.dx, o.dy, o.sd);
  let r = bH3(vec2f(o.sd * 255.0, 5.0), 0.13);
  let age = gAge;
  let lum = bLum(c0);
  let silver = vec3f(lum) * vec3f(1.03, 1.0, 0.96) * 1.15;
  let expo = select(0.75, gWx4.y, gKind != 0u);
  let sv = clamp(age * (0.5 + 0.7 * expo) + (W.drift - 0.5) * 0.6 + (r.x - 0.5) * 0.4 - bss(0.2, 0.8, -gN.y) * 0.4, 0.0, 1.0);
  var c = mix(c0 * vec3f(1.08, 0.97, 0.86), silver, sv * 0.8);
  c *= (0.78 + 0.44 * r.y) * (0.72 + 0.56 * W.mot) * mix(1.05, 0.82, W.late) * (0.82 + 0.36 * W.fib);
  c *= 1.0 - 0.3 * sv * (1.0 - bss(0.25, 0.45, W.mot + (W.fib - 0.5) * 0.4));
  c *= 1.0 - 0.45 * W.knot;
  c *= 1.0 - 0.65 * W.chk * bss(0.15, 0.6, age);
  if (gPar > 0.0) {
    c = mix(c, vec3f(0.035, 0.028, 0.022) * (0.6 + 0.8 * W.mot), gPar * (1.0 - 0.5 * sv * bss(0.4, 0.7, W.drift)));
    s.rough = mix(0.88, 0.6, gPar);
  }
  let lk = vec2f(0.5, 0.8);
  let li = bT(10, (o.q + r.yz) * lk, o.dx * lk, o.dy * lk);
  let grow = bss(0.75, 0.95, li.a * 0.6 + W.drift * 0.4 + age * 0.35 + gWx4.z * 0.3 - 0.15) * select(0.5, 0.8, gN.y > 0.5);
  c = mix(c, vec3f(0.07, 0.075, 0.045), grow * 0.5);
  let lich = bss(0.62 - age * 0.25, 0.66 - age * 0.25, li.r) * bss(0.5, 0.9, age) * step(0.6, r.z);
  c = mix(c, vec3f(0.30, 0.31, 0.25), lich * 0.5);
  c *= 1.0 - 0.35 * gWx4.x;
  if (deck) {
    c *= 1.0 + 0.12 * gWear;
    if (gPx < 0.01 && gExt > 0.0) {
      let jx = (fract(gUV.x / 0.6) - 0.5) * 0.6; let jy = abs(gUV.y) - gExt * 0.55;
      let d = length(vec2f(jx, jy));
      c *= 1.0 - 0.6 * (1.0 - bss(0.003, 0.006, d)) - 0.15 * (1.0 - bss(0.005, 0.02, d));
    }
  }
  c *= 1.0 - 0.25 * (1.0 - bss(0.0, 0.008, o.edge)) * (1.0 - bss(0.004, 0.015, gPx));
  c *= 1.0 - 0.7 * o.gap;
  s.alb = c; s.ao = o.ao; s.sh = o.sh; s.spec = 0.6;
  s.n = normalize(gN + o.T * (W.sl.x * 0.7 + o.bump.x) + o.B * (W.sl.y * 0.9 + o.bump.y));
  if (VIL && gVil && !deck) { s = vFinish(c0, s, W, o, false); }
  if (VIL && gOld > 0.0 && !vOn) { s = vDeckWeather(c0, s, W, o); }
  return s;
}

fn bTileProf(f: f32, waves: f32) -> f32 {
  let t = fract(f * waves);
  if (t < 0.62) { return 0.18 * (1.0 - sin(t / 0.62 * BPI)); }
  return 0.18 + 0.82 * sin((t - 0.62) / 0.38 * BPI);
}
fn bPan(f: f32, waves: f32) -> f32 {
  let d = fract(f * waves - 0.78 + 0.5) - 0.5;
  let a = min(abs(d) / select(0.24, 0.34, d < 0.0), 1.0); let r = 1.0 - a * a;
  return 0.75 * r * r + 0.25 * (0.5 + 0.5 * cos(d * 2.0 * BPI));
}
fn bPanMean(l: vec3f, v: vec3f, k: f32, keep: f32) -> vec2f {
  var sl = array<f32, 8>(-0.90, -0.42, 0.16, 1.26, 3.89, 2.56, -1.80, -4.75);
  var s = 0.0; var w = 0.0; var f = 0.0;
  let lb = 0.08 * l.y + l.z;
  for (var i = 0; i < 8; i++) {
    let d = sl[i] * k;
    let nv = max(-d * v.x + 0.08 * v.y + v.z, 0.0);
    s += nv * max(lb - d * l.x, 0.0) * inverseSqrt(d * d + 1.0064); w += nv;
    let dk = d * keep;
    f += max(lb - dk * l.x, 0.0) * inverseSqrt(dk * dk + 1.0064);
  }
  return vec2f(s / max(w, 1e-4), f / 8.0);
}
fn bClay(c0: vec3f) -> BS {
  var s = bS(c0, 0.8);
  let P = gP; let has = gKind == 3u;
  let age = gAge; let L = hSunDir();
  if (!has) {
    let k = bKeep(0.38, gPx);
    let r = mix(vec3f(0.5), bH3(vec2f(gSeed * 255.0, 4.0), 0.3), k);
    let m = bTx(8, gUV, vec2f(0.3)); let li = bTx(10, gUV + r.xy, vec2f(1.2)); let gr = bTx(12, gUV + r.xy, vec2f(1.3));
    let mt = bTx(13, gUV + r.yz, vec2f(1.1));
    var c = c0 * (1.0 + (r.x - 0.5) * 0.3) * (0.88 + 0.24 * m.r) * (0.88 + 0.24 * gr.r);
    let nearL = 1.0 - bss(0.008, 0.04, gPx);
    let gm = mix(0.3, bss(0.5, 0.62, mt.g + (r.y - 0.5) * 0.3 + abs(gUV.y) * 0.6), nearL) * age;
    c = mix(c * (1.0 + 0.12 * age), bSat(c, 0.6) * 0.6, gm * 0.8);
    let th = 0.75 - age * 0.5 - (r.z - 0.5) * 0.3;
    let lich = mix(clamp(age - 0.25, 0.0, 0.6) * 0.4, bss(th, th + 0.08, li.r) * bss(0.2, 0.6, age), nearL);
    c = mix(c, mix(vec3f(0.34, 0.33, 0.30), c * 1.3, 0.3), lich * 0.7);
    s.alb = c; s.rough = 0.8; s.spec = 0.4;
    s.n = bBump(bSl(gr) * 0.25);
    return s;
  }
  let U = P.u.xyz; let V = P.v.xyz; let N = P.n.xyz;
  let pw = P.prof.x; let ch = P.prof.y; let dep = P.prof.z; let waves = max(P.prof.w, 1.0); let sd = P.n.w;
  let H = P.u.w;
  let q = gQ; let qx = gQx; let qy = gQy;
  let fx = max(abs(qx.x) + abs(qy.x), 1e-5); let fy = max(abs(qx.y) + abs(qy.y), 1e-5);
  let drawn = gMode == 1u;
  let vary = P.misc.w;
  let off = vec2f(sd * 17.0, sd * 5.0);
  let down = 1.0 - clamp(q.y / H, 0.0, 1.0);
  let shadeSide = 1.0 - P.col.w;
  let tx = q.x / pw; let fxx = fract(tx);
  let prof = bPan(fxx, waves);
  var ty = gUV.y / ch;
  if (drawn) { ty = (q.y + select(0.032 * (1.0 - prof) * bKeep(ch, fy), 0.0, gAux > 0.25)) / ch; }
  let cell = floor(vec2f(tx, ty)); let f = vec2f(fxx, fract(ty));
  let keep = bKeep(pw / waves, fx) * bKeep(ch, fy);
  let keepT = bKeep(pw * 1.5, fx) * bKeep(ch * 1.5, fy);
  let nearL = 1.0 - bss(0.006, 0.03, gPx);
  let r = bH3(cell, sd); let r2 = bH3(cell + 71.0, sd + 0.11);
  let colr = bH2(vec2f(cell.x, 9.0), sd);
  let rowr = bH2(vec2f(cell.y, 19.0), sd);

  let m1 = bT(8, q * vec2f(0.10, 0.07) + off, qx * 0.09, qy * 0.09);
  let m2 = bT(8, q * vec2f(0.35, 0.22) + off.yx, qx * 0.3, qy * 0.3);
  let rk = vec2f(0.25, 0.10);
  let rn = bT(9, vec2f(q.x, -q.y) * rk + off, qx * rk, qy * rk);
  let gr = bT(12, q * 1.3 + off, qx * 1.3, qy * 1.3);
  let stain = gWx4.x; let damp = gWx4.z;

  let amp = (0.26 + 0.34 * age) * vary * (1.0 + 0.15 * gOld);
  var c = c0 * (1.0 + (r.x - 0.5) * amp * keepT + (rowr - 0.5) * 0.06 * keepT);
  c *= 0.86 + 0.28 * m1.r;
  c = mix(c, c * vec3f(1.08, 0.95, 0.9), (r.y - 0.4) * 1.3 * keepT * vary);
  let odd = step(0.9 - 0.12 * age, r.z) * keepT;
  c = mix(c, bSat(c, 0.7) * 0.72, odd * 0.8 * min(vary, 1.2));

  let pan = (1.0 - bss(0.05, 0.7, prof)) * keep;
  let panM = mix(0.6, pan, keep);
  let butt = (1.0 - bss(0.0, 0.45, f.y)) * keep;
  let lap = bss(0.7, 1.0, f.y) * keep;
  let drift = m1.g * 0.45 + rn.x * 0.35 + m2.r * 0.2;
  let mk = vec2f(1.1, 0.8);
  let mt = bT(13, q * mk + r2.yz * 3.0 + off, qx * mk, qy * mk);
  let nearM = 1.0 - bss(0.01, 0.04, gPx);
  let gf = drift + (age - 0.5) * 0.45 + (panM - 0.6) * 0.16 + butt * 0.1 + (r2.x - 0.5) * 0.3 * keepT + (colr - 0.5) * 0.1 * keep + down * 0.1 - 0.05;
  let gw = mix(0.17, 0.05, nearM);
  let grime = bss(0.62 - gw, 0.62 + gw, gf + (mt.g - 0.5) * 0.4 * nearM) * (0.3 + 0.7 * age);
  let gcol = bSat(c, 0.6) * vec3f(0.58, 0.56, 0.55);
  c = mix(c * (1.0 + 0.15 * age), gcol, grime * 0.8);
  if (gOld > 0.0) {
    let r3 = mix(vec3f(0.5), bH3(cell + 131.0, sd + 0.37), keepT);
    let wk = vec2f(0.2, 0.12);
    let wm = bT(8, q * wk + off * 0.7, qx * wk, qy * wk);
    let greyF = (wm.g - 0.5) * 2.0 + (r3.x - 0.5) * 0.8 + (rn.x - 0.5) * 1.0 + (colr - 0.5) * 0.3 * keepT + (gOld - 0.8) * 0.5;
    let grey = mix(0.25 * gOld, bss(0.1, 0.6, greyF), keepT);
    let lc0 = bLum(c);
    let g2 = mix(c, vec3f(lc0) * vec3f(1.06, 1.0, 0.93), 0.65) * (0.8 + 0.35 * r3.y);
    c = mix(c * (1.0 + 0.04 * gOld), g2, grey * 0.75 * min(gOld, 1.0));
    let colRun = bss(0.6, 0.95, colr) * keepT * bss(0.4, 0.65, wm.r + down * 0.15);
    let runF = clamp(colRun * 0.8 + bss(0.55, 0.75, rn.x) * 0.7 + (wm.r - 0.55) * 2.0, 0.0, 1.0);
    c *= 1.0 + (0.08 - 0.3 * runF) * gOld;
    let clean = step(0.93, r3.z) * min(gOld, 1.0);
    c = mix(c, bSat(c0, 1.15) * 1.1, clean * 0.5);
  }
  c *= 1.0 + (1.0 - panM) * 0.08 * age - 0.04 * age;

  let lk = 1.4;
  let li = bT(10, q * lk + off + r.xy * 0.37, qx * lk, qy * lk);
  let lAmt = select(bss(0.3, 1.0, age) * 0.8, P.misc.x, P.misc.x >= 0.0);
  let vl = vLichen(q, qx, qy, off, select(bss(0.25, 0.95, age) * 0.85, lAmt, P.misc.x >= 0.0), f, r2, pan, keepT, (0.5 - down) * 0.1 + shadeSide * 0.06);
  let lich = vl.x;
  let lc = mix(vec3f(0.33, 0.315, 0.28), vec3f(0.36, 0.27, 0.14), step(0.9, vl.y)) * (0.8 + 0.4 * gr.r);
  c = mix(c, mix(lc, c * 1.4, 0.35), lich * 0.65);

  let mAmt = select(bss(0.45, 1.0, age) * 0.7, P.misc.y, P.misc.y >= 0.0);
  let mf = damp * 0.45 + mAmt * 0.45 + shadeSide * 0.15 + (m2.r - 0.5) * 0.3;
  let site = mix(0.12, lap * 0.22 + pan * 0.1 + (li.a - 0.5) * 0.35 + (r2.z - 0.5) * 0.15, keep);
  let moss = mix(clamp((mf + 0.12 - 0.62) * 1.5, 0.0, 0.35), bss(0.66, 0.8, mf + site), nearL) * step(0.01, mAmt);
  c = mix(c, mix(vec3f(0.07, 0.07, 0.035), vec3f(0.11, 0.10, 0.05), gr.r), moss * 0.7);

  let rep = step(0.985 - 0.02 * age, r2.z) * step(0.35, age) * keepT;
  c = mix(c, bSat(c0, 1.15) * 1.2, rep * 0.7);
  c *= (0.9 + 0.2 * gr.r) * (1.0 + (mt.a - 0.5) * 0.25);
  c *= 1.0 - 0.3 * stain;
  s.rough = mix(0.78, 0.92, max(lich, moss)); s.spec = 0.4;

  let tilt = (r.xy - 0.5) * (0.08 + 0.08 * age) * keepT;
  let lu = dot(L, U); let lv = dot(L, V); let ln = max(dot(L, N), 0.08);
  let side = bBand(tx + 0.01, 0.05, max(fx / pw, 0.02));
  if (drawn) {
    let e = 0.02 / waves;
    let d = (bPan(fxx + e, waves) - bPan(fxx - e, waves)) / (2.0 * e) * dep / pw;
    s.n = normalize(N - U * (d * keep + tilt.x) + V * (0.08 + tilt.y));
    let lapW = clamp(0.025 * max(lv, 0.0) / ln / ch + 0.05, 0.05, 0.3);
    let lapS = bBand(ty + lapW, lapW, max(fy / ch, 0.06));
    s.sh = 1.0 - 0.55 * lapS;
    let ln0 = dot(L, N);
    if (ln0 > 0.0) {
      let mean = bPanMean(vec3f(lu, lv, ln0), vec3f(dot(gV, U), dot(gV, V), max(dot(gV, N), 0.02)), dep * waves / pw, keep);
      let have = dot(s.n, L);
      if (mean.x > mean.y) {
        let w2 = clamp(have + mean.x - mean.y, -0.99, 0.999);
        let t = normalize(s.n - L * have + vec3f(1e-5));
        s.n = L * w2 + t * sqrt(1.0 - w2 * w2);
      } else { s.sh *= mean.x / max(mean.y, 1e-3); }
    }
    s.ao = mix(0.78, (0.85 + 0.15 * prof) * (1.0 - 0.35 * f.y), keep);
    c *= 1.0 - 0.3 * side;
  } else {
    s.ao = 1.0;
    let lapW = clamp(0.025 * max(lv, 0.0) / ln / ch + 0.05, 0.05, 0.3);
    if (gAux < 0.75) { s.sh = 1.0 - 0.55 * bss(1.0 - lapW - 0.04, 1.0 - lapW + 0.04, f.y); }
    s.n = normalize(gN + U * (bSl(gr).x * 0.25 + tilt.x) + V * (bSl(gr).y * 0.25 + tilt.y));
    c *= 1.0 - 0.3 * side;
    if (gAux > 0.75) { c *= 0.85; }
  }
  s.alb = c;
  return s;
}
fn bRoof(c0: vec3f, mat: u32) -> BS {
  if (mat == 4u && gKind == 3u && bIsChapel()) { return bChapelTile(c0); }
  if (VIL && mat == 4u && ((gKind == 3u && gP.misc.z > 0.5) || (gKind == 0u && gPar > 0.5))) { return bClay(c0); }
  if (VIL && gOld > 0.0 && (gKind == 4u || gKind == 5u) && gPar < 0.5) { return vSheet(c0); }
  var s = bS(c0, 0.8);
  let P = gP; let has = gKind >= 3u && gKind <= 6u;
  var q = gQ; var qx = gQx; var qy = gQy; var U = P.u.xyz; var V = P.v.xyz; var N = P.n.xyz;
  var pw = P.prof.x; var ch = P.prof.y; var dep = P.prof.z; var waves = max(P.prof.w, 1.0); var sd = P.n.w;
  var H = P.u.w;
  if (!has) {
    bSetProj(); q = gPU; qx = gPx2; qy = gPy2; U = gPT; V = gPB; N = gN; pw = 0.25; ch = 0.32; dep = 0.04; waves = 2.0;
    sd = gSeed; H = 4.0;
  }
  let fx = max(abs(qx.x) + abs(qy.x), 1e-5); let fy = max(abs(qx.y) + abs(qy.y), 1e-5);
  let down = select(0.5, 1.0 - clamp(q.y / H, 0.0, 1.0), has);
  let L = hSunDir();
  let shadeSide = select(clamp(0.5 - dot(N.xz, L.xz) * 1.5, 0.0, 1.0), 1.0 - P.col.w, has);
  let age = gAge;
  let off = vec2f(sd * 17.0, sd * 5.0);
  let m1 = bT(8, q * vec2f(0.09, 0.08) + off, qx * 0.09, qy * 0.09);
  let m2 = bT(8, q * vec2f(0.31, 0.27) + off.yx, qx * 0.3, qy * 0.3);
  let rk = vec2f(0.22, 0.12);
  let rn = bT(9, vec2f(q.x, -q.y) * rk + off, qx * rk, qy * rk);
  let gr = bT(12, q * 1.3 + off, qx * 1.3, qy * 1.3);
  let stain = select(0.0, gWx4.x, has); let damp = select(0.4, gWx4.z, has);
  var c = c0; var n = gN; var ao = 1.0; var sh = 1.0;
  let drawn = gMode == 1u;
  let kind = select(select(select(6u, 4u, mat == 5u), 3u, mat == 4u), gKind, has);

  if (kind == 3u) {
    let cell = floor(vec2f(q.x / pw, q.y / ch)); let f = fract(vec2f(q.x / pw, q.y / ch));
    let keep = bKeep(pw, fx) * bKeep(ch, fy); let keep2 = bKeep(pw * 4.0, fx);
    let r = bH3(cell, sd); let grp = bH3(floor(cell / vec2f(4.0, 3.0)), sd + 0.3);
    let colr = bH2(vec2f(cell.x, 9.0), sd);
    let clay = mat == 4u;
    let prof = bTileProf(f.x, waves);
    if (clay) {
      let lum = bLum(c0);
      let tv = (r.x - 0.5) * (0.35 + 0.4 * age) * keep + (grp.x - 0.5) * 0.22 * keep2;
      c *= (1.0 + tv) * (0.85 + 0.3 * m1.r);
      c = mix(c, c * vec3f(1.1, 0.95, 0.85), r.y * keep * 0.6);
      c = mix(c, c * vec3f(0.8, 0.85, 0.95), step(0.8, r.z) * keep * 0.7);
      let dk = bss(0.35, 0.75, m1.g * 0.6 + rn.x * 0.4 + (r.z - 0.5) * 0.3 * keep) * age;
      c = mix(c, bSat(c, 0.75) * 0.6, dk * 0.6);
      c *= 1.0 - (0.25 * bss(0.6, 1.0, colr) * keep + 0.2 * bss(0.5, 0.8, rn.x)) * (0.3 + down) * age;
      let lk = 0.9;
      let li = bT(10, q * lk + off + (r.xy - 0.5) * 0.0, qx * lk, qy * lk);
      let li2 = bT(10, q * 0.37 + off.yx * 1.7, qx * 0.37, qy * 0.37);
      let lAmt = select(age, P.misc.x, has && P.misc.x >= 0.0);
      let gate = clamp(lAmt * 1.1 - 0.25 + (m1.b - 0.5) * 0.5 + (m2.r - 0.5) * 0.8 + (r.y - 0.5) * 0.5 * keep + (1.0 - down) * 0.15, 0.0, 1.2);
      let th = 0.75 - gate * 0.6;
      let nearL = 1.0 - bss(0.01, 0.05, gPx);
      var lich = max(bss(th, th + 0.06, li.r), bss(th + 0.1, th + 0.16, li2.r) * 0.8);
      lich = max(lich, bss(0.75 - gate * 0.35, 0.85 - gate * 0.35, li.b) * 0.6 * gate);
      lich = mix(clamp((gate - 0.15) * 0.5, 0.0, 0.55), lich, nearL) * step(0.02, gate);
      let lc = mix(vec3f(0.36, 0.36, 0.31), vec3f(0.42, 0.30, 0.12), step(0.82, li.g)) * (0.75 + 0.5 * gr.r);
      c = mix(c, mix(lc, c * 1.5, 0.3), lich * 0.75);
      let mAmt = select(age * 0.8, P.misc.y, has && P.misc.y >= 0.0);
      let lap = bss(0.6, 1.0, f.y) * keep;
      let mf = damp * 0.55 + m2.g * 0.35 + li.a * 0.3 + mAmt * 0.5 + shadeSide * 0.15 + (1.0 - prof) * 0.1 * keep + lap * 0.12 - 0.25;
      var moss = bss(0.72, 0.82, mf);
      moss = mix(clamp((mf - 0.6) * 1.5, 0.0, 0.6), moss, nearL) * bss(0.0, 0.05, mAmt);
      c = mix(c, mix(vec3f(0.06, 0.075, 0.025), vec3f(0.11, 0.11, 0.04), gr.r), moss * 0.85);
      let rc = floor(cell / vec2f(6.0, 4.0) + (r.xy - 0.5) * 0.3);
      let rep = step(0.93, bH2(rc, sd + 0.7)) * step(0.45, age) * step(0.2, r.x);
      c = mix(c, c0 * vec3f(1.25, 1.1, 1.0) * (0.9 + 0.2 * r.y), rep * 0.7 * keep2);
      c *= 0.88 + 0.24 * gr.r;
      s.rough = mix(0.8, 0.92, max(lich, moss)); s.spec = 0.45;
    } else {
      c *= (0.9 + 0.2 * m1.r) * (1.0 + (grp.y - 0.5) * 0.06);
      c = mix(c, bSat(c, 0.6) * 1.15, age * 0.4 * m2.r);
      c *= 1.0 - 0.2 * bss(0.5, 0.8, rn.x) * age;
      s.rough = mix(0.4, 0.6, age); s.metal = 0.0;
    }
    c *= 1.0 - 0.4 * stain;
    let cav = (0.72 + 0.28 * bss(0.0, 0.7, prof + 0.25));
    let lapA = 1.0 - 0.45 * bss(0.82, 1.0, f.y);
    if (drawn) {
      let e = 0.04; let d = (bTileProf(f.x + e, waves) - bTileProf(max(f.x - e, 0.0), waves)) / (2.0 * e) * dep / pw;
      let tilt = (r.xy - 0.5) * 0.12 * keep * select(0.0, 1.0, clay);
      n = normalize(N - U * (d * 0.8 * keep + tilt.x) + V * (0.12 * keep + tilt.y));
      let lapS = select(bBand(q.y / ch + 0.12, 0.12, fy / ch), 0.0, gAux > 0.25);
      ao = mix(0.86, cav * lapA, keep) * (1.0 - 0.5 * lapS);
      let lu = dot(L, U); let ln = max(dot(L, N), 0.05);
      let shd = clamp(abs(lu) / ln * 0.5 - 0.15, 0.0, 0.6);
      let side = select(f.x, 1.0 - f.x, lu < 0.0);
      let tt = fract(side * waves);
      sh = 1.0 - mix(shd * 0.4, shd * (1.0 - bss(0.0, 0.6, prof)) * bss(0.0, 0.3, select(tt, 1.0 - tt, lu > 0.0)), keep);
      c *= 1.0 - 0.12 * lapS;
    } else {
      ao = mix(1.0, 0.8 + 0.2 * bss(0.0, 0.5, prof), 0.8);
      n = normalize(gN + U * bSl(gr).x * 0.25 + V * bSl(gr).y * 0.25);
      if (gAux > 0.75) { c *= 0.8; }
    }
  } else if (kind == 4u || kind == 5u) {
    let sheetW = select(pw, pw * 12.0, kind == 5u);
    let si = floor(q.x / sheetW); let keepS = bKeep(sheetW, fx);
    let r = bH3(vec2f(si, floor(q.y / 6.0)), sd);
    let mt = bT(14, q * vec2f(0.5, 0.35) + r.xy, qx * 0.5, qy * 0.35);
    let bare = gPar;
    let f = fract(q.x / pw);
    if (bare > 0.5) {
      c = c0 * (0.8 + 0.3 * m1.r) * (0.9 + 0.2 * (r.x - 0.5) * keepS + 0.1);
      c *= 0.94 + 0.12 * mt.r;
      c = mix(c, vec3f(0.30, 0.30, 0.29), age * 0.5);
      s.metal = mix(0.85, 0.55, age); s.rough = mix(0.38, 0.55, age) + (m2.r - 0.5) * 0.15 + (r.y - 0.5) * 0.08;
    } else {
      let chalk = clamp(age * 0.7 + (m1.r - 0.5) * 0.6 + (r.x - 0.5) * 0.25 * keepS, 0.0, 1.0);
      c = mix(c0, bSat(c0, 0.65) * 1.2 + 0.01, chalk * 0.6);
      c *= 1.0 + (rn.x - 0.5) * 0.18 * (0.3 + age);
      s.metal = 0.0; s.rough = mix(0.45, 0.65, chalk) + (r.y - 0.5) * 0.06; s.spec = 0.6;
    }
    let seamD = min(f, 1.0 - f) * pw;
    let rf = (rn.y * 0.5 + m2.g * 0.5) + age * 0.45 - 0.2 + bss(0.85, 1.0, down) * 0.25 + (1.0 - bss(0.0, 0.05, seamD)) * 0.12 * select(0.0, 1.0, kind == 4u) + stain * 0.3 + gWear;
    let rust = bss(0.78, 0.86, rf) * bss(0.3, 0.7, age);
    c = mix(c, mix(vec3f(0.16, 0.06, 0.025), vec3f(0.09, 0.04, 0.02), gr.r), rust * 0.85);
    s.metal *= 1.0 - rust; s.rough = mix(s.rough, 0.9, rust);
    c *= 1.0 - 0.35 * stain * (0.5 + rn.y);
    c *= 1.0 - 0.15 * rn.z * age;
    var b = bSl(mt) * vec2f(0.10, 0.06);
    if (kind == 5u) {
      let keep = bKeep(pw, fx);
      let a = f * 2.0 * BPI;
      b.x += sin(a) * 0.7 * keep;
      ao = mix(0.92, 0.85 + 0.15 * cos(a), keep);
      s.rough = mix(max(s.rough, 0.5), s.rough, keep);
    } else if (drawn) {
      let sw = 0.03 / pw;
      let seam = bBand(q.x / pw + sw * 0.5, sw, fx / pw);
      let lu = dot(L, U); let ln = max(dot(L, N), 0.1);
      let so = clamp(-lu / ln * dep / pw, -0.4, 0.4);
      let s0 = min(0.0, so) - sw * 0.5;
      sh = 1.0 - 0.8 * clamp(bBand(q.x / pw - s0, abs(so) + sw, fx / pw) - seam, 0.0, 1.0);
      c *= 1.0 + 0.25 * seam; ao = 1.0 - 0.1 * seam;
      b.x += (r.z - 0.5) * 0.03;
    }
    n = normalize(select(gN, N, drawn) + U * b.x + V * b.y);
  } else {
    let bat = P.prof.w > 0.5 && has;
    let row = floor(q.y / ch); let f = fract(q.y / ch);
    let r = bH3(vec2f(row, floor(q.x / 5.0 + row * 0.37)), sd);
    let keep = bKeep(ch, fy);
    c = c0 * (0.8 + 0.4 * gr.r) * (0.85 + 0.3 * m1.r) * (1.0 + (r.x - 0.5) * 0.2 * keep);
    c = mix(c, c * 1.5 + 0.01, age * 0.5 * m2.r);
    let li = bT(10, q * 0.6 + off, qx * 0.6, qy * 0.6);
    let moss = bss(0.7, 0.85, damp * 0.5 + li.a * 0.4 + age * 0.4 + shadeSide * 0.1 - 0.2);
    c = mix(c, vec3f(0.07, 0.08, 0.035), moss * 0.7);
    c *= 1.0 - 0.3 * stain;
    var b = bSl(gr) * 0.3;
    if (has) {
      if (bat) {
        if (drawn) {
          let sm = bBand(q.x / pw + 0.04, 0.08, fx / pw); c *= 1.0 + 0.3 * sm;
          ao = 1.0 - 0.3 * bBand(q.x / pw - 0.04, 0.06, fx / pw);
        }
      }
      else { let lap = bBand(q.y / ch, 0.06, fy / ch); c *= 1.0 - 0.4 * lap; b.y += 0.1 * keep * (1.0 - f); }
    }
    n = normalize(gN + U * b.x + V * b.y);
    s.rough = 0.9; s.spec = 0.7;
  }
  s.alb = c; s.n = n; s.ao = ao; s.sh = sh;
  return s;
}

fn bStone(c0: vec3f) -> BS {
  var s = bS(c0, 0.85);
  bSetProj();
  let off = vec2f(gSeed * 7.1, gSeed * 3.3);
  let a = bTp(6, vec2f(0.9), off); let b = bTp(7, vec2f(0.9), off); let m = bTp(8, vec2f(0.4), off);
  var c = c0 * (0.7 + 0.6 * a.r) * (0.85 + 0.3 * m.r);
  c = mix(c, c * 1.5, bss(0.6, 1.0, b.r) * 0.5); c *= 1.0 - 0.4 * (1.0 - bss(0.0, 0.4, b.r));
  c *= 1.0 - 0.4 * b.b;
  let li = bTp(10, vec2f(1.1), off * 1.3);
  let th = 0.8 - gAge * 0.35 - max(gN.y, 0.0) * 0.15 + (m.g - 0.5) * 0.4;
  let lich = bss(th, th + 0.05, li.r);
  c = mix(c, mix(vec3f(0.33, 0.34, 0.29), vec3f(0.08, 0.08, 0.07), step(0.6, li.g)), lich * 0.6);
  let moss = bss(0.75, 0.9, li.a * 0.5 + m.r * 0.5 + max(gN.y, 0.0) * 0.2 + gAge * 0.2);
  c = mix(c, vec3f(0.07, 0.09, 0.03), moss * 0.7);
  if (VIL && gOld > 0.0) {
    let wm = bTp(8, vec2f(0.9, 0.6), off.yx);
    c *= 1.0 + (wm.g - 0.5) * 1.1 * gOld;
    c = mix(c, vec3f(0.06, 0.058, 0.05), bss(0.58, 0.7, wm.r + (b.g - 0.5) * 0.5) * 0.5 * gOld);
  }
  s.alb = c; s.n = normalize(gN + (gPT * bSl(a).x + gPB * bSl(a).y) * 0.8); s.spec = 0.7;
  return s;
}
fn bMasonry(c0: vec3f, brick: bool) -> BS {
  var s = bS(c0, 0.88);
  let sz = select(vec2f(0.55, 0.28), vec2f(0.25, 0.075), brick);
  var q = gUV;
  let wob = bTx(8, q, vec2f(0.7));
  if (!brick) { q += (wob.gb - 0.5) * 0.08; }
  let row = floor(q.y / sz.y); let rh = bH2(vec2f(row, 7.0), gSeed);
  let len = select(sz.x * (0.7 + 0.7 * rh), sz.x, brick);
  let x = q.x / len + select(rh * 13.0, row * 0.5, brick); let ci = floor(x);
  let f = vec2f(fract(x) * len, fract(q.y / sz.y) * sz.y);
  let e = min(min(f.x, len - f.x), min(f.y, sz.y - f.y));
  let r = bH3(vec2f(ci, row), gSeed);
  let keep = bKeep(sz.y, gPx);
  let jw = select(0.02, 0.007, brick);
  let j = (1.0 - bss(jw, jw + gPx + select(0.02, 0.003, brick), e));
  let g = bTx(12, q + r.xy, vec2f(1.5));
  var c = c0 * (1.0 + (r.x - 0.5) * 0.5 * keep) * (0.85 + 0.3 * g.r) * (0.85 + 0.3 * wob.r);
  if (brick) { c = mix(c, c * vec3f(0.6, 0.55, 0.55), step(0.85, r.y) * keep); }
  else { c = mix(c, c * vec3f(1.12, 0.97, 0.9), r.y * keep); }
  let mortar = select(c0 * 0.35, vec3f(0.24, 0.225, 0.205) * (0.8 + 0.4 * wob.g), brick);
  c = mix(c, mortar, mix(select(0.15, 0.2, brick), j, keep));
  let rn = bT(9, vec2f(q.x, -q.y) * 0.4, gDx * 0.4, gDy * 0.4);
  c *= 1.0 - 0.3 * gAge * bss(0.5, 0.8, rn.x);
  if (brick) {
    c = mix(c, vec3f(0.03), gWear * 0.8);
    c = mix(c, bSat(c, 0.6) * 0.75, gAge * 0.5 * bss(0.4, 0.7, wob.r + (g.r - 0.5) * 0.3));
  }
  s.alb = c; s.ao = 1.0 - 0.4 * j * keep * select(1.0, 0.3, brick);
  let bev = (1.0 - bss(0.0, select(0.06, 0.012, brick), e)) * keep;
  let dir = vec2f(select(0.0, sign(f.x - len * 0.5), min(f.x, len - f.x) < min(f.y, sz.y - f.y)), select(sign(f.y - sz.y * 0.5), 0.0, min(f.x, len - f.x) < min(f.y, sz.y - f.y)));
  s.n = bBump(dir * bev * 0.6 + (r.yz - 0.5) * 0.15 * keep + bSl(g) * 0.4);
  s.spec = 0.7;
  return s;
}
fn bSeaConcrete(c0: vec3f) -> BS {
  var s = bS(c0, 0.9);
  bSetProj();
  let off = vec2f(gSeed * 5.0, gSeed * 2.0);
  let vert = 1.0 - abs(gN.y);
  let wearK = clamp((gPar - 0.6) / 0.4, 0.0, 1.0);
  let big = bTp(8, vec2f(0.25, 0.35), off);
  let mid = bTp(8, vec2f(0.6, 1.2), off * 1.7 + 0.31);
  let fine = bTp(13, vec2f(0.5, 0.75), off.yx);
  let gr = bTp(12, vec2f(0.8), off);
  let rk = vec2f(0.45, 0.3);
  let rn = bT(9, vec2f(gPU.x, -gPU.y) * rk + off, gPx2 * rk, gPy2 * rk);
  let busy = 0.5 + 1.0 * bss(0.35, 0.65, big.r);
  let m = (mid.g - 0.5) * 0.9 + (mid.b - 0.5) * 0.6 + (fine.g - 0.5) * 0.8 + (fine.a - 0.5) * 0.6;
  var k = 1.02 + m * 0.8 * busy;
  k *= 0.85 + 0.3 * gr.r;
  k *= 1.0 - 0.5 * fine.r;
  k *= 1.0 + ((rn.y - 0.5) * 0.4 - 0.3 * rn.z + 0.02) * vert * (1.0 - 0.6 * wearK);
  var c = c0 * max(k, 0.3);
  let pl = bTp(11, vec2f(0.45, 0.8), off * 2.3);
  let f = pl.r * 0.6 + mid.g * 0.4 + (fine.g - 0.5) * 0.35 + (gr.a - 0.5) * 0.5;
  let th = 0.72 - 0.16 * wearK;
  let w = clamp(gPx * 3.0, 0.008, 0.15);
  let flake = bss(th - w, th + w, f);
  let cover = 0.02 + 0.3 * wearK;
  c = mix(c * (1.0 - 0.45 * cover), bSat(c0, 0.75) * (1.35 + 0.5 * pl.g) * (0.8 + 0.4 * gr.r), flake * 0.75);
  let li = bTp(10, vec2f(1.1), off * 3.1);
  let drift = bss(0.52, 0.66, big.g * 0.5 + mid.r * 0.5) * wearK;
  let near = 1.0 - bss(0.008, 0.03, gPx);
  let spk = mix(0.04, bss(0.74, 0.8, li.b), near) * drift;
  c = mix(c, vec3f(0.34, 0.31, 0.27), spk * 0.6);
  c = mix(c, c * vec3f(0.6, 0.62, 0.55), gWear);
  s.alb = c;
  s.rough = 0.93 - 0.08 * flake;
  s.n = normalize(gN + (gPT * bSl(gr).x + gPB * bSl(gr).y) * 0.7);
  s.spec = 0.5;
  return s;
}
fn bConcrete(c0: vec3f, plaster: bool) -> BS {
  if (!VILONLY && gPar > 0.5 && !plaster) { return bSeaConcrete(c0); }
  var s = bS(c0, 0.9);
  bSetProj();
  let off = vec2f(gSeed * 5.0, gSeed * 2.0);
  let g = bTp(12, vec2f(1.2), off); let a = bTp(13, vec2f(0.8), off); let m = bTp(8, vec2f(0.25), off);
  let rn = bT(9, vec2f(gPU.x, -gPU.y) * vec2f(0.4, 0.3) + off, gPx2 * 0.35, gPy2 * 0.35);
  var c = c0 * (0.82 + 0.36 * m.r) * (0.9 + 0.2 * g.r);
  if (plaster) { c *= 0.93 + 0.14 * a.a; }
  else {
    c *= 0.88 + 0.24 * a.g; c *= 1.0 - 0.4 * a.r;
    if (abs(gN.y) < 0.5) {
      let fl = bBand(gW.y / 0.15, 0.05, gPx / 0.15); c *= 1.0 - 0.08 * fl;
      c *= 0.97 + 0.06 * bH2(vec2f(floor(gW.y / 0.15), 1.0), gSeed) * bKeep(0.15, gPx);
    }
  }
  let vert = 1.0 - abs(gN.y);
  c *= 1.0 - (0.35 * bss(0.5, 0.85, rn.x) + 0.3 * rn.z) * gAge * vert;
  c = mix(c, c * vec3f(0.6, 0.62, 0.55), gWear);
  let li = bTp(10, vec2f(0.8), off);
  let th = 0.85 - gAge * 0.3 - max(gN.y, 0.0) * 0.2;
  c = mix(c, vec3f(0.30, 0.30, 0.22), bss(th, th + 0.06, li.r) * 0.5 * select(1.0, 0.3, plaster));
  s.alb = c; s.n = normalize(gN + (gPT * bSl(g).x + gPB * bSl(g).y) * select(0.5, 0.3, plaster)); s.spec = 0.6;
  return s;
}
fn bMetal(c0: vec3f, kind: u32) -> BS {
  var s = bS(c0, 0.5);
  bSetProj();
  let off = vec2f(gSeed * 3.7, gSeed * 9.1);
  let m = bTp(8, vec2f(0.6), off); let mt = bTp(14, vec2f(0.8), off); let g = bTp(13, vec2f(1.5), off);
  let rn = bT(9, vec2f(gPU.x, -gPU.y) * vec2f(0.6, 0.35) + off, gPx2 * 0.5, gPy2 * 0.5);
  let vert = 1.0 - abs(gN.y);
  let rustC = mix(vec3f(0.17, 0.065, 0.028), vec3f(0.08, 0.035, 0.02), g.g);
  var c = c0; var bump = 0.05;
  if (kind == 12u) {
    let rust = bss(0.55, 0.7, m.g * 0.6 + g.g * 0.4 + (gAge - 0.5) * 0.6);
    c = mix(c0 * (0.8 + 0.4 * m.r), rustC, rust); s.metal = 0.5 * (1.0 - rust); s.rough = mix(0.5, 0.9, rust);
    bump = 0.1;
  } else if (kind == 24u) {
    c = c0 * (0.75 + 0.5 * m.r) * (1.0 + (rn.x - 0.5) * 0.5);
    c = mix(c, c * vec3f(0.6, 0.7, 0.65), bss(0.5, 0.8, rn.y) * 0.6);
    c = mix(c, vec3f(0.12, 0.08, 0.05), bss(0.7, 0.8, g.g + (1.0 - gAge) * 0.3) * 0.5);
    s.rough = 0.6; s.metal = 0.1; bump = 0.06;
  } else if (kind == 5u && gPar > 0.5) {
    c = c0 * (0.85 + 0.3 * m.r) * (0.95 + 0.1 * mt.r);
    let rust = bss(0.75, 0.85, m.g * 0.5 + rn.y * 0.5 + (gAge - 0.5) * 0.5 + gWear * 0.4);
    c = mix(c, rustC, rust); s.metal = 0.8 * (1.0 - rust); s.rough = mix(0.42 + (m.b - 0.5) * 0.2, 0.9, rust);
    bump = 0.08;
  } else {
    let chalk = clamp(gAge * 0.6 + (m.r - 0.5) * 0.5, 0.0, 1.0);
    c = mix(c0, bSat(c0, 0.7) * 1.1 + 0.008, chalk * 0.5);
    c *= 1.0 - (0.18 * bss(0.5, 0.85, rn.x) + 0.25 * rn.z) * gAge * vert;
    let pl = bTp(11, vec2f(1.2), off);
    let chip = bss(0.86, 0.88, pl.r + (gAge - 0.6) * 0.4 + gWear * 0.35) * (1.0 - bss(0.01, 0.04, gPx));
    let rr = rn.z * bss(0.55, 0.75, rn.w) * bss(0.4, 0.9, gAge) * vert;
    c = mix(c, rustC * 1.3, rr * 0.35 * select(1.0, 0.5, kind == 17u));
    c = mix(c, select(rustC, vec3f(0.25, 0.24, 0.22), kind == 17u && gPar < 0.5), chip * 0.8);
    s.rough = mix(select(0.4, 0.28, kind == 17u), 0.65, chalk) + (m.g - 0.5) * 0.1;
    if (kind == 17u) { s.rough = max(s.rough, gRoughIn * 0.8); }
    s.rough = mix(s.rough, 0.8, chip);
    bump = select(0.06, 0.025, kind == 17u);
  }
  s.alb = c; s.n = normalize(gN + (gPT * bSl(mt).x + gPB * bSl(mt).y) * bump);
  return s;
}

fn bOther(c0: vec3f, mat: u32) -> BS {
  var s = bS(c0, gRoughIn);
  switch mat {
    case 13u: {
      let f = bTx(15, gUV + gSeed, vec2f(1.5)); let m = bTx(8, gUV + gSeed * 3.0, vec2f(0.8));
      s.alb = c0 * (0.9 + 0.2 * f.r) * (0.9 + 0.2 * f.g) * (0.88 + 0.24 * m.r);
      s.alb = mix(s.alb, bSat(s.alb, 0.6), gAge * 0.5);
      s.rough = 0.95; s.spec = 0.4; s.sheen = 1.0; s.trans = 0.25;
      s.n = bBump((f.ab - 0.5) * 0.3);
    }
    case 14u: {
      let tw = sin((gUV.x * 60.0 + gUV.y * 90.0)) * 0.5 + 0.5; let k = bKeep(0.05, gPx);
      let f = bTx(15, gUV, vec2f(2.0));
      s.alb = c0 * (0.8 + 0.4 * mix(0.5, tw, k)) * (0.85 + 0.3 * f.b); s.rough = 0.95; s.spec = 0.4;
    }
    case 15u: { s.alb = c0; s.rough = 1.0; s.spec = 0.0; s.ao = 0.3; s.sh = 0.0; }
    case 18u: {
      let m = bL(8, gW.xz * 0.7 + gW.y, 2.0);
      s.alb = c0 * (0.7 + 0.6 * m.g) * (0.8 + 0.4 * gSeed); s.rough = 0.6; s.trans = 0.5; s.spec = 0.6;
    }
    case 19u: {
      let q = gUV; var c = vec3f(0.72, 0.71, 0.67);
      let px = gPx * 1.5;
      let head = bPulse(q.y, 0.80, 0.92, px) * bPulse(q.x, 0.06, 0.94, px);
      c = mix(c, c0, head * 0.9);
      let mapR = bPulse(q.x, 0.08, 0.48, px) * bPulse(q.y, 0.14, 0.72, px);
      let mn = bL(8, q * 0.8 + 0.3, 1.0).r;
      c = mix(c, mix(vec3f(0.35, 0.5, 0.62), vec3f(0.55, 0.55, 0.38), step(0.52, mn)), mapR);
      let colm = bPulse(q.x, 0.54, 0.92, px) * bPulse(q.y, 0.12, 0.72, px);
      let ln = floor(q.y * 28.0); let lenL = 0.6 + 0.4 * bH2(vec2f(ln, 3.0), 0.5);
      let txt = bBand(q.y * 28.0, 0.4, px * 28.0) * step((q.x - 0.54) / 0.38, lenL) * step(0.15, bH2(vec2f(ln, 8.0), 0.2));
      c = mix(c, vec3f(0.08), txt * colm * 0.7);
      c *= 0.92 + 0.1 * bL(8, q, 2.0).g;
      s.alb = c; s.rough = 0.5;
    }
    case 20u: {
      let f = bT(9, vec2f(gUV.y * 3.0, gUV.x * 0.8) + gSeed, gDx.yx * 2.0, gDy.yx * 2.0);
      let g = bTx(12, gUV, vec2f(1.0, 3.0));
      s.alb = c0 * (0.5 + 1.0 * f.r) * (0.8 + 0.4 * g.r); s.rough = 0.95; s.spec = 0.5;
      s.n = bBump(vec2f(0.0, (f.g - 0.5) * 1.2));
    }
    case 21u: { // end grain
      let r = length(gUV); let m = bTx(8, gUV + gSeed, vec2f(3.0));
      let ring = 0.5 + 0.5 * sin(r * 900.0 + m.r * 12.0);
      s.alb = c0 * (0.85 + 0.25 * mix(0.5, ring, bKeep(0.007, gPx))) * (0.8 + 0.4 * m.g);
      let a = atan2(gUV.y, gUV.x) * 1.5 + gSeed * 10.0;
      s.alb *= 1.0 - 0.6 * (1.0 - bss(0.0, 0.04, abs(fract(a) - 0.5))) * step(0.5, bH1(floor(a))) * gAge;
      s.rough = 0.9; s.spec = 0.5;
    }
    case 23u: { s.alb = c0; s.rough = 0.9; s.spec = 0.3; s.trans = 0.3; }
    default: {
      bSetProj(); let m = bTp(8, vec2f(0.7), vec2f(gSeed));
      s.alb = c0 * (0.94 + 0.12 * m.r); s.metal = gPar; s.rough = clamp(gRoughIn + (m.g - 0.5) * 0.15, 0.05, 1.0);
    }
  }
  return s;
}
`;
