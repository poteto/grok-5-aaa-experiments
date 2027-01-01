import { FLOW } from '../gale/flow.js';
export const NODES = 5;
export const GRAIN = 512;

export const COMMON = /* wgsl */ `
const NODES: u32 = ${NODES}u;
struct Guide { root: vec4f, vel: vec4f, shore: vec4f, drag: vec4f, misc: vec4f, ext: vec4f, lim: vec4f, ctr: vec4f };
struct Node { p: vec4f, c: vec4f, m: vec4f };
struct U { center: vec4f, range: vec4u, look: vec4f, look2: vec4f, body: vec4f, body2: vec4f, plume: vec4f, plume2: vec4f, tune: vec4f, gale: vec4f, gale2: vec4f };
`;

export const SNAP =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> guides: array<Guide>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&guides)) { return; }
  let g = guides[id.x];
  let o = g.shore.xy;
  let y = clamp(g.root.y + 1.0, -4.0, max(g.lim.w - 1.5, 0.5));
  var s = 0.0;
  for (var k = 0; k < 6; k++) {
    let xz = g.root.xz + o * s;
    s = clamp(s + (0.7 - stackSdfAt(vec3f(xz.x, y, xz.y))), -3.0, 4.0);
  }
  guides[id.x].root = vec4f(g.root.x + o.x * s, g.root.y, g.root.z + o.y * s, g.root.w);
}`;

export const LIVE =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<storage, read> guides: array<Guide>;
@group(1) @binding(1) var<storage, read> clock: array<vec2f>;
@group(1) @binding(2) var<storage, read_write> live: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&guides)) { return; }
  let c = clock[id.x];
  if (c.x < -900.0) { live[id.x] = vec4f(c.x, 0.0, 0.0, 0.0); return; }
  let g = guides[id.x];
  let oq = g.root.xz + g.shore.xy * 1.5;
  live[id.x] = vec4f(c.x, oceanHeightAt(oq), c.y, oceanVelocityAt(oq).y);
}`;

export const GEN =
  '\n// #include gilair\n' +
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> guides: array<Guide>;
@group(1) @binding(2) var<storage, read> live: array<vec4f>;
@group(1) @binding(3) var<storage, read> list: array<u32>;
@group(1) @binding(4) var<storage, read_write> nodes: array<Node>;

` +
  FLOW +
  /* wgsl */ `
var<private> rs: u32;
fn rnd() -> f32 { rs = pcg(rs); return f32(rs >> 8u) / 16777216.0; }
fn rr(a: f32, b: f32) -> f32 { return mix(a, b, rnd()); }
fn gs() -> f32 { return (rnd() + rnd() + rnd() - 1.5) * 1.6; }
fn g3() -> vec3f { return vec3f(gs(), gs(), gs()); }

fn fly(v: vec3f, vt: vec3f, k: vec3f, a: f32) -> vec3f { return vt * a + (v - vt) * (1.0 - exp(-k * a)) / k; }

fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p, 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p); }
  return sunGate(p) * textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0005);
}

fn lightAt(p: vec3f, n: vec3f, occ: f32, amb: vec3f, fk: f32, kt: f32, ft: f32) -> vec3f {
  let v = normalize(p - frame.camPos.xyz);
  let gsh = gairShore(p, n);
  var L = amb * u.look.x * occ * mix(0.7, 1.1, smoothstep(-0.3, 0.8, dot(v, frame.keyDir.xyz))) * gsh.rgb;
  if (frame.keyDir.w > 0.5) {
    //
    let cs = dot(v, frame.keyDir.xyz);
    var ms = 0.0; var a = 1.0; var b = 1.0; var g = 0.7;
    for (var o = 0; o < 3; o++) { ms += a * exp(-kt * b) * min(phaseHG(cs, g), 0.6); a *= 0.55; b *= 0.4; g *= 0.5; }
    let K = frame.keyColor.rgb * vec3f(1.05, 1.0, 0.95) * mix(0.2, 1.0, keyVis(p)) * ms * (0.7 + 0.3 * dot(n, frame.keyDir.xyz)) * occ * u.look.y * mix(1.0, gsh.w, 0.5);
    L += K / (1.0 + luminance(K) / 3.0);
  }
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(p);
    L += frame.flashColor.rgb * fl.w * (0.6 + 0.4 * dot(n, fl.xyz)) * INV_PI * u.look2.z * occ * fk * (0.35 + 0.9 * exp(-0.5 * ft));
  }
  if (frame.beamOrigin.w > 0.0) {
    for (var i = 0; i < 2; i++) {
      let bl = beamLight(i, p);
      if (bl.w > 0.0) { L += frame.beamColor.rgb * bl.w * beamShadow(i, p) * (0.5 + 6.0 * phaseHG(dot(v, bl.xyz), 0.6)) * INV_PI; }
    }
  }
  return L;
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let slot = id.x;
  if (slot >= u.range.x + u.range.y) { return; }
  let code = list[slot];
  let gi = code >> 14u; let cls = (code >> 10u) & 15u; let j = code & 1023u;
  let g = guides[gi];
  let lv = live[gi];
  var t = lv.x;
  let base = slot * NODES;
  let B = g.misc.x;
  let big = B > 0.5;
  let H = g.misc.w;
  let sc = mix(clamp(H / 20.0, 0.22, 0.6), clamp(H / 42.0, 0.55, 1.05), B);
  let mass = min(g.ext.y, 1.3);

  let drift = cls == 3u || cls == 7u;
  let churn = cls == 6u;
  let web = cls == 5u;
  let inClump = cls != 0u && !drift && !churn;
  rs = pcg(gi * 7919u + select(select(j + 5000u, j / select(4u, 8u, cls == 7u) + 3000u, drift), j / 16u, inClump) * 104729u + 17u);
  var subDir = g3(); let subSpd = rnd(); let subS = rnd(); let subB = rnd(); let subL = rnd();
  subDir = subDir / max(1.0, length(subDir) / 1.3);
  let subSize = 0.55 + 1.3 * sqr(rnd());
  rs = pcg(code * 2654435761u + 99u);

  let gi2 = u32(g.misc.y); let g2 = guides[gi2]; let lv2 = live[gi2];
  //
  var jetOn = false; var jetV = vec3f(0.0); var jetR = vec3f(0.0); var jetT = 0.0; var jetL = 0.5; var jetSh = 0.0;
  let inBody = big && !churn && g.ctr.w > 0.0;
  //
  //
  var fS = 1.0; var fA = vec3f(0.0);
  if (inBody) {
    let Gf = guides[u32(g.ctr.x)];
    fS = frame.ev7.z; fA = Gf.root.xyz;
    let pace = mix(1.1, select(1.12, 1.22, Gf.root.z < -14.0), smoothstep(36.0, 46.0, g.ctr.w)) * sqrt(fS);
    let tc0 = Gf.root.w - 0.4;
    t = tc0 + (t - tc0) / pace;
  }
  var bThin = 0.0; var bHeap = 0.0; var bFan = 0.0; var bCol = 0.5; var bJet = 0.5; var bLobe = 0.0; var bMist = 0.0; var bFall = 1.0; var bSpd = 1.0; var bEdge = 0.0; var bT = vec3f(0.0); var bN = vec3f(0.0); var bX = 0.0; var bCarry = 0.0; var bSmall = 0.0; var bRoot = vec3f(0.0); var bS = 0.0; var bSc = 1.0; var bShade = 0.5; var bOut = vec3f(0.0);
  if (inBody) {
    jetOn = true;
    let keepRs = rs;
    rs = pcg(u32(g.ctr.x) * 2654435761u + 3u);
    let ra = rnd(); let rb = rnd(); let rc = rnd(); let rd = rnd();
    //
    rs = pcg(gi * 131u + (j / 16u) * 7919u + select(77u, 9001u + j * 13u, cls == 0u));
    let c0 = rnd(); let c1 = rnd(); let c2 = rnd(); let c3 = rnd();
    rs = pcg(code * 2246822519u + 12345u);
    let r0 = rnd(); let r1 = rnd(); let r2 = rnd(); let r3 = rnd(); let r4 = rnd(); let r5 = rnd();
    rs = keepRs;
    let Gc = guides[u32(g.ctr.x)];
    let wd = normalize(vec3f(frame.wind.x, 0.0, frame.wind.y));
    let nc = vec3f(Gc.shore.x, 0.0, Gc.shore.y);
    //
    var tc = vec3f(-nc.z, 0.0, nc.x); if (dot(tc, wd) < 0.0) { tc = -tc; }
    tc = normalize(mix(tc, wd, 0.9));
    let dc = vec3f(-tc.z, 0.0, tc.x);
    bT = tc; bN = nc; bRoot = Gc.root.xyz;
    bSmall = 1.0 - smoothstep(36.0, 46.0, g.ctr.w);
    bSc = clamp(g.ctr.w / 48.0, 0.62, 1.15);
    //
    var pickL = c0;
    var L = 5u;
    if (pickL < 0.18) { L = 0u; } else if (pickL < 0.5) { L = 1u; } else if (pickL < 0.68) { L = 2u; } else if (pickL < 0.85) { L = 3u; } else if (pickL < 0.97 || cls == 0u) { L = 4u; }
    let lead = 1.0;
    rs = pcg(u32(g.ctr.x) * 40503u + L * 7919u + 29u);
    let la = rnd() - 0.5; let lb = rnd() - 0.5; let lc = rnd() - 0.5; let ld4 = rnd();
    var hx = array<f32, 6>(-6.0, -4.0, 5.0, -12.0, -4.0, -2.0);
    var hh6 = array<f32, 6>(0.68, 1.12, 0.88, 0.66, 0.4, 0.8);
    var hr = array<f32, 6>(7.0, 9.0, 8.5, 7.0, 11.0, 8.0);
    var ht = array<f32, 6>(0.0, 0.15, 0.5, 0.75, 0.0, 0.3);
    var hl6 = array<f32, 6>(-0.08, 0.0, 0.08, -0.06, 0.02, 0.06);
    if (g.ctr.w > 40.0 && Gc.root.z > -14.0) {
      //
      bHeap = 1.0;
      hx = array<f32, 6>(-8.0, -4.0, 4.0, -13.0, -6.0, -2.0);
      hh6 = array<f32, 6>(0.7, 1.14, 0.92, 0.6, 0.45, 0.95);
      hr = array<f32, 6>(7.0, 8.0, 8.0, 7.0, 11.0, 8.0);
      ht = array<f32, 6>(0.0, 0.3, 0.7, 1.0, 0.0, 0.4);
      hl6 = array<f32, 6>(0.0, 0.04, 0.06, 0.0, 0.04, 0.06);
    } else if (bSmall > 0.5) {
      //
      hh6 = array<f32, 6>(0.75, 1.12, 0.92, 0.68, 0.5, 0.9);
      hr = array<f32, 6>(6.5, 7.5, 7.5, 6.5, 10.0, 8.0);
      ht = array<f32, 6>(0.0, 0.15, 0.4, 0.5, 0.0, 0.3);
      hl6 = array<f32, 6>(0.0, 0.05, 0.08, 0.0, 0.04, 0.1);
    } else {
      //
      bFan = 1.0;
      hx = array<f32, 6>(-7.0, -6.0, 3.0, -15.0, -5.0, 0.0);
      hr = array<f32, 6>(7.0, 8.0, 8.0, 8.5, 11.0, 8.0);
      hh6 = array<f32, 6>(0.7, 1.12, 1.0, 0.76, 0.45, 0.85);
      ht = array<f32, 6>(0.0, 0.05, 0.55, 0.95, 0.0, 0.3);
      hl6 = array<f32, 6>(-0.08, -0.04, 0.06, -0.1, 0.02, 0.06);
    }
    let vary = select(1.0, 0.3, L == 1u);
    let ox = -6.0 + (hx[L] + 4.0 + la * 7.0 * vary) * lead * (0.8 + 0.4 * rb);
    let oz = lc * 12.0;
    let hgt6 = hh6[L] * (1.0 + lb * 0.5 * vary);
    let leanX = hl6[L] + (rc - 0.5) * 0.08 + lb * 0.1 + (ox + 6.0) * 0.006;
    let leanZ = (ld4 - 0.5) * 0.18 + oz * 0.01 + (rd - 0.5) * 0.1;
    //
    let J = u32(c1 * select(5.0, 9.0, frame.ev10.y > 0.25));
    rs = pcg(u32(g.ctr.x) * 9173u + L * 613u + J * 7919u + 5u);
    let j0 = rnd() - 0.5; let j1 = rnd() - 0.5; let j2 = rnd() - 0.5; let j3 = rnd();
    rs = pcg(gi * 131u + (j / 16u) * 7919u + (j % 2u) * 333u + select(77u, 9001u + j * 13u, cls == 0u));
    let m0 = g3(); let m1 = rnd(); let m2 = rnd();
    rs = pcg(code * 3266489917u + 777u);
    let o3 = clamp(m0 * 0.6 + g3() * 0.55, vec3f(-1.6), vec3f(1.6));
    rs = keepRs;
    let sp = mix(0.25, 1.0, pow(mix(m1, r2, 0.55), 0.65));
    bSpd = sp;
    let rad = length(o3.xz);
    bX = clamp((ox + (o3.x + j0) * hr[L]) / 18.0, -1.3, 1.3);
    let wob = vnoise2(vec2f(bX * 3.0 + ra * 20.0, o3.z * 0.8 + sp * 2.5 + rb * 20.0 + f32(L)));
    let wob2 = vnoise2(vec2f(bX * 8.0 + rc * 20.0, sp * 7.0 + o3.z * 1.5 + rd * 20.0));
    bShade = wob * 0.6 + wob2 * 0.4;
    jetL = saturate((wob - 0.5) * 1.8 + 0.5);
    bEdge = saturate(max(smoothstep(0.75, 1.5, rad), smoothstep(0.8, 1.02, sp) * 0.8));
    let cap = 1.0 - 0.1 * min(rad * rad, 2.5);
    let jh = mix(0.66 + 0.54 * j3, 0.55 + 0.62 * j3 * j3 + 0.12 * j3, frame.ev10.y) + 0.1 * (wob2 - 0.5);
    //
    let sA = select(0.0, 1.0, g.ctr.w > 40.0 && Gc.root.z > -14.0);
    let V0 = g.ctr.w * mix(1.15, 0.98, bSmall) * mix(1.0, 0.97, sA) * mix(1.0, 1.05, bSmall);
    let vy = V0 * (0.12 + 0.88 * hgt6 * mix(1.0, jh, 0.9)) * cap * sp * (0.9 + 0.2 * wob);
    bS = saturate(pow(mix(m2, r3, 0.6), mix(1.6, 1.3, max(bHeap, bSmall))));
    bCol = vnoise2(vec2f((ox + o3.x * hr[L]) * 0.45 + ra * 30.0, o3.z * 0.7));
    let rr0 = hr[L] * bSc * (1.0 + lc * 0.4) ;
    let fan = sp * V0;
    let jw = 1.0 + 0.9 * frame.ev10.y; let js = 1.0 - 0.4 * frame.ev10.y * smoothstep(0.5, 0.95, sp);
    jetV = vec3f(0.0, vy, 0.0) + (tc * (leanX + j0 * 0.22 * jw) + dc * (leanZ + j1 * 0.22 * jw)) * fan * hgt6
      + (tc * o3.x + dc * o3.z * 1.4) * rr0 * mix(0.4, 0.7, sp) * js - nc * (1.0 + 3.0 * frame.ev10.z) * bSc;
    jetR = Gc.root.xyz + (tc * (ox * 0.55 + j2 * 3.0 - 5.0 * bSmall) + dc * oz) * bSc + (tc * o3.x + dc * o3.z * 1.4) * rr0 * 0.6 + nc * (0.5 + 4.0 * bSmall - 2.5 * frame.ev10.z * (1.0 - bSmall));
    jetT = Gc.root.w - 0.4 + (ht[L] + lc * 0.3 * vary) * mix(1.0, 0.55, bSmall) + (j3 * 0.15) + 0.1 * r4;
    jetSh = Gc.shore.w + bX * 25.0 + o3.z * 10.0 + f32(L) * 40.0;
    bCarry = saturate(0.15 + 0.4 * smoothstep(-0.6, 1.0, bX) + 0.6 * (jetL - 0.5) + 0.4 * (r5 - 0.5) + 0.3 * sp);
    bJet = j2 + 0.5; bLobe = f32(L); bThin = ht[L] * bFan;
    bFall = 1.0 + 0.5 * jetL + j2 * 0.4 + f32(L == 0u) * 0.3;
    if (L == 5u) { bMist = 0.35 + 0.65 * mix(c2, r5, 0.6); }
    else if (frame.ev11.y > 0.2 && cls != 0u && r5 < 0.15 * frame.ev11.y && sp > 0.55) { bMist = 0.5 + 0.5 * c2; }
    else if (bSmall > 0.5 && cls != 0u) { bMist = 0.7 * smoothstep(0.55, 0.95, bCarry + 0.2 * (c2 - 0.5)) * smoothstep(0.6, 0.9, sp); }
  }
  let nrm = select(vec3f(g.shore.x, 0.0, g.shore.y), bN, inBody);
  let tan = vec3f(-nrm.z, 0.0, nrm.x);
  let spacing = g.ext.w;

  var blend = saturate(mix(rnd(), subB + (rnd() - 0.5) * 0.4, B));
  var spd = mix(mix(0.85, 1.04, 0.5 * subSpd + 0.5 * rnd()), mix(0.4, 1.0, pow(subSpd, 0.7)) + (rnd() - 0.5) * 0.08, B);
  var spread = g.misc.z;
  var len = mix(rr(0.12, 0.4), 0.03 + 0.16 * sqr(rnd()), B);
  var w0 = mix(0.4, 0.14, B); var w1 = mix(0.8, 0.4, B); var tau = mix(0.6, 0.6, B); var life = mix(2.5, 4.2, B); var brk = mix(1.1, 1.2, B);
  var rootR = spacing * 1.5;
  var windK = 1.0;
  var sStart = mix(pow(rnd(), 1.3), saturate(pow(subS, 1.7) + (rnd() - 0.3) * 0.08), B);
  var subW = mix(0.5, 1.0, B);
  var own = mix(0.6, 0.4 * subSize, B);
  var webSpan = 0.0; var webTilt = 0.0;
  var wScale = sc;

  if (cls == 0u) {
    spd = rr(0.35, 0.8); spread *= 0.8; len = rr(0.15, 0.4); sStart = pow(rnd(), 1.3);
    w0 = 1.0; w1 = mix(2.8, 3.4, B); tau = mix(0.3, 0.6, B); life = mix(2.4, 4.6, B); brk = 0.4; rootR = spacing * 3.0; windK = 0.6;
  } else if (cls == 2u) {
    spd += rr(0.0, 0.06); own = 0.7; len = mix(rr(0.01, 0.05), rr(0.015, 0.07), B);
    sStart = mix(pow(rnd(), 2.5), sStart, B); spread *= 1.4;
    w0 = mix(0.2, 0.07, B); w1 = mix(0.22, 0.13, B); tau = mix(1.5, 0.9, B); life = mix(2.8, 3.6, B); brk = 1.8;
    wScale = max(sc, 0.4);
  } else if (drift) {
    spd = mix(0.75, 1.08, sqrt(mix(subS, rnd(), 0.5))); spread *= 0.5; len = rr(0.2, 0.5); sStart = saturate(0.95 * subS + rr(-0.04, 0.04));
    w0 = 1.5; w1 = 3.0; tau = 0.04; life = 6.4; brk = 0.3; wScale = 1.0;
    if (cls == 7u) { w0 = 0.8; w1 = 1.9; tau = 0.24; brk = 1.0; len = rr(0.05, 0.12); own = 0.6; }
  } else if (cls == 9u) {   //
    own = 0.6 * subSize; len = rr(0.08, 0.16); spd += rr(-0.05, 0.03);
    w0 = 1.6; w1 = 4.4 * (0.75 + 0.25 * subSize) * mix(1.2, 0.95, smoothstep(0.65, 1.05, spd)); tau = mix(0.65, 0.4, smoothstep(0.7, 1.02, spd)); life = 5.0; brk = 0.9;
  } else if (cls == 4u) {
    own = 0.0; len = rr(0.12, 0.3);
    w0 = 1.2; w1 = mix(2.6, 5.0, B) * (0.7 + 0.3 * subSize); tau = mix(0.24, 0.6, B) * (1.2 - 0.5 * saturate(length(subDir) / 1.3)); life = mix(2.4, 5.2, B); brk = 0.4;
  } else if (cls == 8u) {   //
    own = 0.4; len = rr(0.05, 0.2);
    w0 = 0.55; w1 = 1.9 * subSize; tau = mix(0.45, 0.7, B); life = mix(2.3, 4.0, B); brk = 0.8;
  } else if (web) {
    spd = mix(0.9, 1.03, rnd()); spread *= 0.3; sStart = pow(rnd(), 1.6);
    w0 = 0.45; w1 = 0.85; tau = 0.42; life = mix(2.2, 3.0, B); brk = 1.2; rootR = 0.3;
    webSpan = rr(1.2, 3.0); webTilt = rr(-0.25, 0.25); len = 0.05;
  }

  if (inBody) {
    spd = bSpd; sStart = bS; wScale = 0.95 * bSc; len = rr(0.12, 0.28);
    let dens0 = mix(0.75, 1.5, smoothstep(0.3, 0.7, bShade));
    if (cls == 9u) { w0 = 1.6; w1 = (2.8 + 2.8 * sqrt(rnd())) * mix(1.3, 1.0, bSpd); tau = 1.3 * dens0 * mix(1.2, 0.5, bEdge); }
    else if (cls == 4u) { w0 = 1.5; w1 = rr(4.0, 5.5); tau = 0.8 * dens0 * mix(1.0, 0.45, bEdge); }
    if (cls == 9u) { let up9 = smoothstep(0.55, 0.95, bSpd); w1 *= 1.0 - 0.3 * frame.ev10.y * up9; tau *= 1.0 + 0.4 * frame.ev10.y * up9; len *= 1.0 + 0.4 * frame.ev10.y * up9 * (1.0 - bHeap); }
    if (cls == 4u) { tau *= 1.0 - 0.6 * frame.ev10.y * smoothstep(0.5, 0.9, bSpd); }
    let lo9 = 1.0 - smoothstep(0.35, 0.75, bSpd);
    tau *= 1.0 + 1.0 * frame.ev10.z * lo9; w1 *= 1.0 + 0.25 * frame.ev10.z * lo9;
    if (bMist > 0.0) { w1 *= 1.2; tau *= mix(0.3, 0.9, max(bSmall, 0.5 * frame.ev11.y)); }
    else if (cls == 0u) { w0 = 1.6; w1 = 4.5; tau = 0.35 * (1.0 - 0.7 * bEdge); }
  }
  var t0 = mix(g.root.w, g2.root.w, blend) + rr(-0.02, 0.04);
  var dur = mix(g.vel.w, g2.vel.w, blend);
  if (churn) {
    //
    let P = 3.0;
    let ph = rnd() * P;
    let cyc = floor((t - ph) / P);
    t0 = ph + cyc * P;
    rs = pcg(rs + u32((cyc + 16.0) % 8.0) * 7919u);
    dur = 0.5; sStart = 0.0; len = rr(0.2, 0.45); life = 2.5;
    wScale = 0.6 + 0.4 * lv.z;
    if (j >= 300u) { w0 = 0.5; w1 = 1.3; tau = 0.24; brk = 0.8; }
    else if (j >= 100u) { w0 = 0.2; w1 = 0.5; tau = 0.4; brk = 1.2; }
    else { w0 = 1.0; w1 = 2.4; tau = 0.25; brk = 0.4; }
  }
  if (jetOn) { t0 = jetT + rr(-0.02, 0.04); dur = select(mix(1.1, 0.85, bSmall), 1.8, drift); }
  let s0 = sStart * 0.95 + select(0.0, 0.06, web);
  let s1 = min(s0 + len / dur, 1.0);
  let ageHead = t - (t0 + s0 * dur);
  let ageTail = t - (t0 + s1 * dur);
  life *= select(rr(0.75, 1.25), rr(0.85, 1.1), drift);
  if (churn) { life = 2.5; }
  if (inBody) { life = 6.5; }
  if (ageHead <= select(0.0, -0.3, web) || ageTail > life) {
    for (var q = 0u; q < NODES; q++) { nodes[base + q] = Node(vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
    return;
  }

  var root = mix(g.root.xyz, g2.root.xyz, blend);
  var sea = mix(lv.y, lv2.y, blend);
  if (inBody) { let lc0 = live[u32(g.ctr.x)]; if (lc0.x > -900.0) { sea = lc0.y; } }
  var gv = mix(g.vel.xyz, g2.vel.xyz, blend);
  var dr = mix(g.drag, g2.drag, blend);
  var shore = mix(g.shore.w, g2.shore.w, blend);
  if (jetOn) { root = jetR; gv = jetV; dr = vec4f(0.85, 7.5, 0.75, 0.22); shore = jetSh; }
  let vmag = length(gv);

  var off = tan * gs() * rootR + nrm * (abs(gs()) * rootR * mix(0.8, 2.0, B) + 1.5 * B);
  var dv = (subDir * subW + g3() * own) * spread * vmag;
  dv -= off * mix(1.0, 0.7, B);
  if (cls != 2u) { dv = mix(tan * dot(dv, tan) * 1.4 + nrm * dot(dv, nrm) * 0.5 + vec3f(0.0, dv.y * 0.5, 0.0), dv, B); }
  dv.y *= mix(0.6, 0.25, B);
  //
  var cv = gv * spd + dv;
  if (jetOn) { let lo = 1.0 - smoothstep(0.3, 0.9, spd); dv = vec3f(0.0); off *= 0.0;
    cv = gv + bT * (bX * 3.0 + 2.0) * lo * bSc;
    root += bT * bX * 5.0 * lo * bSc; cv.y += 7.5 * bMist * 0.0; }
  //
  let lightK = bCarry * (1.0 - 0.4 * bSmall);

  let wind = vec3f(frame.wind.x, 0.0, frame.wind.y) * frame.wind.z * 0.65;
  let kj = select(mix(rr(0.97, 1.03), 0.92 + 0.2 * subL + rr(-0.03, 0.03), B), 0.96 + 0.08 * subL, jetOn);
  var k = vec3f(dr.z, dr.x, dr.z) * kj;
  //
  let into = max(-dot(wind, nrm), 0.0);
  let wallWind = wind + nrm * into * 0.9;
  var vt = wallWind * dr.w * windK * (0.5 + subB + rr(-0.2, 0.2)) - vec3f(0.0, dr.y * mix(rr(0.95, 1.05), 0.85 + 0.3 * subSpd + rr(-0.1, 0.1), B), 0.0);
  var decay = select(g.ext.x, 0.7, inBody);
  if (inBody) { vt = vec3f(0.0, -11.0, 0.0) * (1.15 - 0.25 * lightK) * (1.0 - 0.4 * bMist) * (1.0 - 0.4 * bSmall * smoothstep(0.35, 0.75, bCarry)) + wind * 0.15; k = vec3f(0.75, 0.85, 0.75); }
  //
  var since = -10.0;
  if (big && g.ctr.w > 0.0) { since = t - guides[u32(g.ctr.x)].root.w - 0.95; }
  var chFade = 1.0;
  if (churn) {
    chFade = lv.z * g.ext.y;
    off = tan * gs() * spacing * 2.2 + nrm * (0.3 + abs(gs()) * 2.5);
    let up = rr(2.0, 6.5) * (0.6 + 0.6 * lv.z);
    cv = nrm * rr(1.0, 4.5) + tan * gs() * 4.5 + vec3f(0.0, up, 0.0);
    dv = vec3f(0.0);
    k = vec3f(1.0, 1.1, 1.0);
    vt = wallWind * 0.1 - vec3f(0.0, 3.0, 0.0);
    decay = 0.6;
  }
  //
  //
  let a1 = 0.6 + 0.3 * subL;
  let cpl = saturate(mix(subSpd, rnd(), 0.7));
  let dspan = rr(0.12, 0.2);
  let patchN = vnoise2(vec2f(cpl * 2.5 + sStart * 6.0, jetL * 17.0 + subL * 5.0));
  let lift = mix(-1.0, 1.0, subB) + rr(-0.5, 0.5);
  let sway = tan * (subDir.x * 2.2 + gs() * 0.7);
  let strand = select(1.0, 0.1 + 1.9 * smoothstep(0.3, 0.75, patchN), drift);
  let strong = smoothstep(43.0, 47.0, g.ctr.z);
  if (drift && jetOn) { cv = (gv + nrm * vmag * 0.08 * strong) * (mix(mix(0.5, 0.7, strong), mix(0.9, 0.95, strong), sqrt(cpl)) + 0.12 * (patchN - 0.5)) + (subDir * 0.6 + g3() * 0.5) * 0.05 * vmag; decay = mix(0.6, 0.7, strong); }

  let seed = rnd() * 10.0;
  let wj = mix(0.7 + 1.2 * sqr(rnd()), 0.6 + 1.0 * sqr(rnd()), B) * (0.85 + 0.4 * g.shore.z);
  let tj = rr(0.8, 1.2) * select(mix(0.55, 1.0, saturate(mass)), select(1.0, 0.85, jetOn && !drift), churn || jetOn) * chFade;
  let tilt = g3();
  let tiltA = rr(0.1, 0.7) * wScale * select(mix(1.0, 0.5, B), 0.4, cls == 2u || web || drift);
  let webDir = select(1.0, -1.0, f32(gi) + webSpan + 1.0 >= g.lim.y);
  let sEnd = clamp((t - t0) / dur, s0, s1);
  let amb = ambientDiffuse(vec3f(0.0, 1.0, 0.0)) * 0.55 + ambientDiffuse(normalize(vec3f(nrm.x, 0.35, nrm.z))) * 0.75;
  let R = max(g.ctr.z * 0.45, 6.0);

  //
  //
  var gDelta = vec3f(0.0); var gVel = vec3f(0.0); var gAge = 0.0; var gLand = 0.0; var gOn = 0.0;
  var gK = 0.0; var gVeil = 0.0; var gWin = 0.0;
  if (inBody && g.ctr.w > 40.0 && u.gale.x > 0.0) {
    gOn = 1.0;
    gWin = select(0.0, 1.0, bRoot.z < -14.0);
    gK = saturate(0.3 * bCarry + 0.55 * bJet + 0.25 * (subSpd - 0.5) + 0.3 * (bShade - 0.5) + 0.08);
    gVeil = smoothstep(0.5, 0.85, gK + 0.3 * bMist) * mix(0.45, 1.0, gWin);
    let sm = 0.5 * (s0 + sEnd);
    let am = max(t - (t0 + sm * dur), 0.0);
    let vm = cv * mix(1.0, decay, pow(sm, 0.9));
    let lift2 = mix(0.5, 1.1, smoothstep(0.4, 1.0, spd));
    let lim = 23.0 + 8.0 * bMist;
    let hv = mix(2.4, 2.3, smoothstep(0.65, 1.05, spd)) * (0.85 + 0.3 * jetL + 1.2 * bSmall) * bFall * (1.0 - 0.5 * bMist) * (1.35 - 0.5 * lightK) * u.tune.z;
    let lobeR = fract(bLobe * 0.618 + 0.3 + gWin * 0.4);
    let ah = select(1.2, 1.05, gWin > 0.5) + 0.5 * bJet + 0.4 * lobeR + 0.15 * subL;
    gAge = max(am - ah, 0.0);
    if (gAge > 0.0) {
      var P3: array<vec3f, 3>;
      for (var e = 0; e < 3; e++) {
        let aa = select(select(am, ah, e == 0), ah + 0.05, e == 1);
        let sn = since - (am - aa);
        var dd = fly(vm, vt, k, aa);
        let over = smoothstep(u.body2.x * 0.3, u.body2.x * 1.3, root.y + dd.y);
        let wv = mix(wallWind, wind, 0.85 + 0.15 * over);
        let push = mix(0.1, 0.6, lightK) * lift2 * aa * aa * 17.0 / (1.0 + 0.35 * aa) + bMist * aa * aa * 2.0;
        dd += wv / 17.5 * (lim * push / (lim + push));
        let lt = mix(max(sn, 0.0), max(aa - 0.75, 0.0), 0.6) * 1.35;
        dd.y -= hv * lt * lt / (1.0 + 0.3 * lt);
        P3[e] = dd;
      }
      var gp = root + P3[0];
      var gv2 = (P3[1] - P3[0]) / 0.05;
      let wd3 = vec3f(GW.x, 0.0, GW.y); let cd3 = vec3f(GC.x, 0.0, GC.y);
      //
      let along = dot(gp - bRoot, wd3);
      let spreadV = wd3 * clamp((along - 6.0) * mix(0.35, 0.36, gWin) * (0.4 + 1.2 * lobeR), -7.0, 8.0) * u.gale2.y + cd3 * clamp(dot(gp - bRoot, cd3) * 0.3, -5.0, 5.0) * mix(0.7, 1.0, gWin);
      let NS = 12;
      let hstep = gAge / f32(NS);
      //
      let share = select(mix(-0.2, 0.2, gK) + 0.35 * gVeil, (mix(0.13, 0.28, gK) + 0.22 * gVeil) * u.gale.x, gWin > 0.5);
      let kh = mix(1.0, 1.8, gK);
      let vfall = select(mix(11.0, 7.0, gK), mix(12.0, 3.5, gVeil * 0.7 + gK * 0.3), gWin > 0.5) * (0.6 + 0.8 * saturate((bCol - 0.5) * 1.8 + 0.5)) * u.gale.y * (0.75 + 0.5 * fract(bJet * 7.31 + bLobe * 0.37));
      let kv = mix(1.5, 1.6, gK);
      let eh = 1.0 - exp(-kh * hstep); let ev = 1.0 - exp(-kv * hstep);
      let tw0 = select(0.26, 0.31, gWin > 0.5) + 0.95 + since - gAge;
      let seedN = vec3f(bRoot.x * 0.01, 0.0, bRoot.z * 0.01);
      let bias = select(2.0, 6.0, gWin > 0.5) * u.gale2.z;
      for (var e = 0; e < NS; e++) {
        let tt = (f32(e) + 0.5) * hstep;
        let gnd = max(stackFieldAt(gp.xz).g, -5.0);
        let air = airAt(vec3f(gp.x, max(gp.y + 2.0, gnd + 8.0), gp.z), gWin, tw0 + tt);
        let eq = (gp - air.xyz * tt * 0.5) * 0.035 + seedN;
        let en = volNoise(eq).agb - 0.5;
        let A3 = air.xyz + en * (10.0 + 14.0 * air.w);
        var tgt = vec3f(A3.x, 0.0, A3.z) * share + spreadV + cd3 * bias * (0.5 + gK);
        let tr = gp.xz - vec2f(16.0, -14.0);
        let near = 1.0 - smoothstep(12.0, 34.0, length(tr));
        tgt += cd3 * near * 8.0;
        let hz = mix(gv2.xz, tgt.xz, eh);
        let vy2 = mix(gv2.y, A3.y * 0.6 - vfall, ev);
        gv2 = vec3f(hz.x, vy2, hz.y);
        gp += gv2 * hstep;
        let fl = max(gnd, sea) + 0.5 + 5.0 * subL * bCol + 3.0 * gVeil;
        if (gp.y < fl) {
          gp.y = mix(gp.y, fl, 0.5);
          gv2.y = max(gv2.y, 0.0);
          gLand += hstep;
        }
      }
      gDelta = gp - (root + P3[2]);
      gVel = gv2;
    }
  }

  for (var q = 0u; q < NODES; q++) {
    let f = f32(q) / f32(NODES - 1u);
    var s = mix(s0, sEnd, f);
    var tl = t0 + s * dur;
    var rt = root; var se = sea; var sh = shore; var vel = cv;
    if (web) {
      let gf = clamp(f32(gi) + webDir * webSpan * f, g.lim.x, g.lim.y);
      let ia = u32(floor(gf)); let ib = min(ia + 1u, u32(g.lim.y)); let fr = fract(gf);
      let A = guides[ia]; let C = guides[ib];
      s = clamp(s0 + webTilt * f / dur, 0.0, 1.0);
      tl = mix(A.root.w, C.root.w, fr) + s * mix(A.vel.w, C.vel.w, fr);
      rt = mix(A.root.xyz, C.root.xyz, fr); se = mix(live[ia].y, live[ib].y, fr); sh = mix(A.shore.w, C.shore.w, fr);
      vel = mix(A.vel.xyz, C.vel.xyz, fr) * spd + dv;
    }
    let a = max(t - tl, 0.0);
    let prof = mix(1.0, decay, pow(s, 0.9));
    let dtilt = select(1.0, 1.0 + (0.5 - f) * 0.06, drift);
    let v = vel * prof * dtilt + (dv - vec3f(0.0, dv.y, 0.0)) * (0.6 - s) * select(mix(0.3, 0.8, B), 0.0, jetOn) + nrm * ((0.5 - s) * 0.08 * B * vmag * select(1.0, 0.0, churn || inBody));
    var d = fly(v, vt, k, a);
    var ad = 0.0;
    if (drift) {
      //
      let cq = saturate(cpl + (0.5 - f) * dspan);
      let fall = mix(10.0, 4.5, cq) + lift;
      let dvv = v - vec3f(0.0, (dr.y - fall) * 1.2, 0.0);
      d = fly(dvv, vec3f(0.0, -fall, 0.0), k, a);
      ad = max(a - a1, 0.0);
      let e = 1.0 - exp(-1.1 * ad);
      d += (wind * mix(0.08, 0.65, cq) * mix(0.85, 1.0, strong) + sway) * (ad - e / 1.1);
      d.y += mix(2.5, 4.0, strong) * cq * (0.3 + 1.2 * patchN) * e;
      //
      let settle = max(since - 1.6 - 1.2 * strong, 0.0);
      d.y -= mix(2.8, 1.4, cq) * settle * settle;
      d += tilt * (1.4 * (1.0 - exp(-a * 0.8)) + 0.35 * a) * 1.5;
    }
    //
    let expo = smoothstep(g.lim.w * 0.3, g.lim.w * 0.95, rt.y + d.y);
    if (!drift && !churn) {
      var wv = wind; var ex = expo; var wk = 0.6 + 0.8 * subL;
      if (jetOn) {
        //
        let over = smoothstep(u.body2.x * 0.3, u.body2.x * 1.3, rt.y + d.y);
        wv = mix(wallWind, wind, 0.85 + 0.15 * over); ex = 0.8 + 0.2 * over;
        wk = 0.5 + 0.6 * jetL + 0.4 * smoothstep(0.8, 1.05, spd);
      }
      if (inBody) {
        //
        let lift2 = mix(0.5, 1.1, smoothstep(0.4, 1.0, spd));
        let push = mix(0.1, 0.6, lightK) * lift2 * a * a * 17.0 / (1.0 + 0.35 * a) + bMist * a * a * (2.0 + 5.0 * frame.ev11.y);
        let lim = 23.0 + (8.0 + 22.0 * frame.ev11.y) * bMist;
        d += wv / 17.5 * (lim * push / (lim + push));
        //
        d += bT * bSmall * (1.0 + 2.0 * lightK + 6.0 * bMist) * (1.0 - exp(-0.5 * a)) / 0.5;
      } else { d += wv * (mix(0.2, 0.36, B) * ex * wk * a * a / (1.0 + 0.45 * a)); }
    }
    let mp = select(vec3f(sh * 0.02, s * dur * 0.12, g.ext.z * 0.37 + subB * 0.05 * B), vec3f(sh * 0.011, spd * 0.5 + s * 0.08, 0.3), inBody);
    let nz = volNoise(mp + vec3f(0.0, 0.0, a * select(0.01, 0.06, inBody)));
    let coh = (vec3f(nz.a, nz.g, nz.b) - 0.5) * 2.0;
    d += coh * (a * a * 0.5 + a) * select(mix(0.6, 1.1, B) * clamp(sc * 1.6, 0.6, 1.0), 0.5, churn) * select(1.0, min(1.9 * bSc, 4.5 / max(a, 1.0)), inBody);
    d += tilt * (f - 0.5) * tiltA * select(1.0, 0.3, inBody) * (1.0 - exp(-a * 1.5)) * 2.0;
    if (big && g.ctr.w > 0.0 && !churn && since > -5.0) {
      //
      let late = select(max(since - 0.2, 0.0), mix(max(since, 0.0), max(a - 0.75, 0.0), 0.6) * 1.35, inBody);
      let roll = smoothstep(0.0, 1.6, late);
      let ang6 = late * (0.9 + 0.8 * subB) + subL * 6.283;
      let ro6 = vec3f(subDir.x * cos(ang6) - subDir.y * sin(ang6), subDir.x * sin(ang6) + subDir.y * cos(ang6), subDir.z * cos(ang6 * 0.7));
      d += (ro6 - subDir * vec3f(1.0, 1.0, cos(subL * 4.4))) * roll * select(0.6, 0.5, drift) * u.tune.z;
      let hv = select(mix(2.4, 2.3, smoothstep(0.65, 1.05, spd)) * (0.85 + 0.3 * jetL + mix(0.9, -0.4, smoothstep(0.35, 0.75, bCarry))), mix(1.3, 0.7, cpl) * (0.85 + 0.3 * patchN), drift);
      d += bOut * (late * 2.0);
      d.y -= hv * bFall * (1.0 - 0.5 * bMist) * (1.35 - 0.5 * lightK) * late * late / (1.0 + 0.3 * late) * 1.0 * u.tune.z;
    }

    if (gAge > 0.0) {
      //
      //
      let sv = mix(gVel, vec3f(gVel.x * 0.3, gVel.y * 1.8 - 3.0, gVel.z * 0.3), (0.5 + 0.5 * gWin) * (1.0 - gVeil));
      d += gDelta + sv * (0.5 - f) * (0.1 + 0.25 * gK + 0.2 * (0.5 + 0.5 * gWin) * (1.0 - gVeil)) * smoothstep(0.0, 1.0, gAge);
    }
    var p = rt + off * (0.4 + 0.6 * saturate(a * 2.0)) + d;
    if (churn) { p.y = se - 0.8 + d.y; }
    else { p.y += (se - rt.y - 0.4) * exp(-a * mix(2.5, 1.5, B)); }
    let sd = stackSdfAt(p);
    if (sd < 0.5 && since < -5.0) {
      let e = 1.0;
      let gr = vec3f(stackSdfAt(p + vec3f(e, 0, 0)), stackSdfAt(p + vec3f(0, e, 0)), stackSdfAt(p + vec3f(0, 0, e))) - sd;
      p += normalize(gr + nrm * 0.3 + 1e-4) * (0.5 - sd);
    }

    let an = a / life;
    let grow = 1.0 - exp(-a * mix(2.2, 1.1, B));
    var wg = mix(w0, w1, grow);
    if (drift) { wg = mix(w0, w1, grow) * (1.0 + 0.35 * smoothstep(2.0, 4.5, since)); }
    //
    var thinK = 0.0;
    if (inBody) {
      let up = smoothstep(0.3, 0.85, spd);
      let tS = select(0.5, -0.5, bSmall > 0.5) + 0.8 * bThin + (bShade - 0.5) * 1.2;
      thinK = smoothstep(tS, tS + 1.5, since) * mix(0.55, 1.0, up) * mix(1.0, 0.45, bHeap);
    }
    if (gAge > 0.0) { wg *= 1.0 + (0.1 + 0.5 * gVeil) * smoothstep(0.4, 2.5, gAge); }
    wg *= 1.0 + 0.2 * thinK;
    var w = wg * wScale * mix(wj, 1.0, B);
    let taper = smoothstep(0.0, 0.45, f) * (1.0 - smoothstep(0.5, 1.0, f));
    w *= mix(select(0.2, 1.0, big), 1.0, sqrt(taper));
    var T = tau * tj * pow(w0 / wg, 0.5);
    if (!big && !churn && cls != 2u) { T *= mix(1.25, 0.7, saturate((p.y - se) / max(H, 4.0))); }
    T *= smoothstep(0.0, select(select(0.05, 0.3, big), 0.4, churn), a) * (1.0 - smoothstep(select(0.45, 0.65, drift), 1.0, an)) * taper;
    if (!web) { T *= smoothstep(0.0, 0.5, (sEnd - s0) / max(s1 - s0, 1e-4)); }
    if (!churn && !drift) {
      let hy = p.y - rt.y;
      let tq = select(vec2f(sh * 0.38 + hy * 0.12, hy * 0.45 - (t - t0) * 1.2), vec2f(sh * 0.25, (s * dur - (spd - 0.9) * 1.5) * 4.0), big);
      let tear = vnoise2(tq + 3.1) * 0.65 + vnoise2(tq * 2.3 + 7.7) * 0.35;
      var tearAmt = saturate(an * 1.8) * select(select(0.8, 0.4, big), 0.0, jetOn);
      var thr = tearAmt * 0.5;
      if (!big) { tearAmt = saturate(an * 3.0) * (0.45 + 0.55 * smoothstep(0.5, 6.0, p.y - se)); thr = 0.22 + tearAmt * 0.45; }
      T *= mix(1.0, smoothstep(thr - 0.12, thr + 0.12, tear + 0.1) * 1.5, tearAmt * select(1.0, 0.3, cls == 2u));
    }
    if (drift) {
      //
      let hold = mix(-0.6, 0.6, smoothstep(42.0, 47.0, g.ctr.z));
      let thin = mix(mix(1.1, 1.4, strong), 0.25, smoothstep(1.7 + hold, 3.1 + hold, since)) * (1.0 - smoothstep(min(3.4 + hold * 0.5, 2.6), min(5.0 + hold * 0.5, 3.6), since));
      T *= thin * strand * mix(0.08, 1.0, smoothstep(1.1 + 0.3 * strong, 2.4 + 0.3 * strong, since)) * mix(1.0, smoothstep(-1.0, 6.0, sd), 0.45 * (1.0 - smoothstep(u.body2.x - 4.0, u.body2.x + 6.0, p.y))) * saturate(g.lim.z * select(1.5, 2.5, jetOn)) * mix(0.6, 1.0, smoothstep(38.0, 46.0, g.ctr.z)) * u.look2.w;
    }
    if (!churn) {
      T *= smoothstep(se - 2.5, se + 0.3, p.y);
      //
      T *= mix(1.0, smoothstep(0.0, 3.0, sd), smoothstep(1.2, 2.6, a) * (1.0 - 0.5 * B) * (1.0 - 0.7 * gOn));
      //
      if (!drift) {
        let end = dur + mix(1.8, 4.8, select(g.lim.z, 1.0, inBody));
        T *= 1.0 - smoothstep(end - 1.3, end, t - t0);
        //
        let endS = -1.4 * bSmall - 0.9 * bHeap;
        let ext = gOn * (0.2 + 0.6 * (1.0 - spd) + 2.4 * gVeil + 0.3 + 0.1 * gK + 0.6 * bThin + (fract(bLobe * 0.618 + 0.3) - 0.4) * 0.8 + select(0.4, 0.0, gWin > 0.5)) * u.gale.z + bSmall * (1.8 + 1.0 * bMist);
        let dec = smoothstep(endS + 1.5 + 0.2 * bCarry + ext * 0.7, min(endS + 2.95 + 0.2 * bCarry + 0.2 * bMist + ext, 5.4), since);
        T *= select(1.0 - dec, (1.0 - dec) * (1.0 + 0.3 * dec), cls == 4u) * select(1.0, 1.0 - 0.5 * dec, cls == 9u);
        //
        if (inBody) {
          let inland = dot(p.xz - bRoot.xz, frame.wind.xy) + (jetL - 0.5) * 8.0;
          let over2 = smoothstep(mix(13.0, 5.0, bSmall), mix(30.0, 19.0, bSmall), inland - 5.0 * bHeap);
          let keepIn = gOn * smoothstep(0.0, 0.8, gAge);
          T *= 1.0 - over2 * mix(mix(0.9, 0.78, smoothstep(16.0, 32.0, p.y)), mix(0.5, 0.72, smoothstep(24.0, 40.0, p.y + (bShade - 0.5) * 16.0)), keepIn);
          T *= mix(mix(0.7, 1.0, smoothstep(1.0, 12.0 * bSc, p.y - se + (bShade - 0.5) * 8.0)), 1.0, max(keepIn * 0.6, bHeap)) * mix(1.0, 0.8 + 0.6 * bShade, smoothstep(0.6, 2.0, a)) * (1.0 - smoothstep(2.5 + ext * 0.7, 3.5 + ext * 1.2, a - 0.3 * lightK));
          T *= 1.0 - 0.3 * over2 * smoothstep(1.4, 3.0, since) * (1.0 - keepIn);
          if (gOn > 0.0) {
            //
            let pat = 0.6 * vnoise2(vec2f(bX * 2.0 + bLobe * 7.0 + gWin * 13.0, spd * 2.5 + bJet * 1.5)) + 0.4 * vnoise2(vec2f(bX * 5.0 + gWin * 3.0, spd * 6.0 + bLobe));
            let torn = smoothstep(0.1, 1.6, gAge);
            let colm = mix(pat, 0.75 * bCol + 0.25 * pat, 0.5 + 0.5 * gWin);
            //
            let away = smoothstep(8.0, 34.0, length(p.xz - bRoot.xz) + (pat - 0.5) * 26.0);
            let thr2 = mix(0.3, 0.6, away);
            T *= mix(1.0, (0.1 + 1.6 * smoothstep(thr2 - 0.12, thr2 + 0.12, colm)) * u.gale.w * mix(1.7, 0.4, away), torn);
            if (cls != 9u) { T *= mix(1.0, 0.7 + 0.4 * gVeil, torn); } else { T *= mix(1.0, 0.45, gVeil * torn); }
            T *= mix(1.0, 0.8, gVeil * smoothstep(0.6, 2.6, gAge));
            T *= 1.0 - smoothstep(0.0, 0.6 + 0.8 * pat + gVeil, gLand) * 0.95;
            //
            let td = length(p.xz - vec2f(16.0, -14.0)) + (pat - 0.5) * 18.0;
            T *= mix(1.0, mix(0.1, 1.0, smoothstep(u.gale2.x - 3.0, u.gale2.x + 10.0, td - max(p.y - 22.0, 0.0) * 1.2)), smoothstep(0.0, 1.0, gAge));
            T *= 1.0 - smoothstep(45.0, 75.0, inland + (pat - 0.5) * 14.0);
            //
            let lane = toG(p).z - toG(vec3f(16.0, 0.0, -14.0)).z;
            T *= 1.0 - (1.0 - smoothstep(-14.0, 6.0, lane)) * smoothstep(15.0, 35.0, inland) * keepIn * 0.8;
          }
          T *= 1.0 - 0.35 * bSmall;
          T *= mix(1.0, select(0.8, 0.5, cls == 9u), thinK);
        }
        if (since > -5.0) { T *= smoothstep(-6.0, 1.0, sd) * mix(1.0, smoothstep(-1.0, 6.0, sd), 0.6 * smoothstep(1.4, 3.0, since) * (1.0 - 0.7 * gOn)); }
      }
    }
    T *= u.look2.x;
    if (churn) {
      //
      let climb = smoothstep(-0.5, 3.0, lv.w) ;
      let runC = smoothstep(0.3, 0.7, vnoise2(vec2f(g.shore.w / 14.0, t * 0.35)));
      T *= frame.ev11.x * (0.35 + 1.6 * climb) * (0.3 + 1.2 * runC) * select(1.3, 0.5, j < 100u);
    } else if (!big) { T *= frame.ev11.x * 0.8; }
    if (inBody && !drift && frame.ev10.z > 0.0) {
      //
      let low = 1.0 - smoothstep(2.0, 16.0 * bSc, p.y - se);
      T *= 1.0 + 1.5 * frame.ev10.z * low * (1.0 - smoothstep(0.6, 2.0, since));
    }
    //
    if (cls == 4u || cls == 0u) { T *= 1.0 - select(0.5, 0.0, jetOn) * smoothstep(mix(0.85, 0.7, B), mix(1.05, 0.95, B), spd); }
    //
    if (big && !jetOn && !drift && cls != 0u) { T *= 0.75; }
    //
    var outer = saturate(smoothstep(0.95, 1.08, spd) * 0.5 + saturate(length(subDir) / 1.3 - 0.3) * 0.8 + 0.3 * smoothstep(1.5, 3.0, since));
    if (inBody) { outer = saturate(bEdge * 0.8 + 0.6 * smoothstep(1.4, 3.0, since) + 0.4 * thinK); }
    if (drift) { outer = 2.0; }

    //
    let ln = normalize(nrm + vec3f(0.0, 0.6, 0.0) + subDir * 0.2 + 1e-3);
    let h = saturate((p.y - root.y) / (R * 2.2));
    let facing = dot(ln, normalize(frame.keyDir.xyz + vec3f(0.0, 0.5, 0.0)));
    let footK = select(0.0, (1.0 - smoothstep(1.0, 9.0, p.y - se)) * u.center.z, big && g.ctr.w > 0.0) * select(1.0, 0.0, inBody);
    if (!drift && (cls == 0u || cls == 4u)) { T *= 1.0 + 0.3 * footK * u.tune.w; }
    var occ = mix(mix(0.82, 0.62, B), mix(1.14, 1.2, B), h) * mix(0.95 + 0.1 * subL, 0.94 + 0.12 * subL, B) * (0.94 + 0.12 * facing);
    if (cls == 0u || cls == 4u) { occ *= mix(1.0, 0.92, B); }
    if (jetOn) { occ *= 0.85 + 0.3 * jetL; }
    if (big && g.ctr.w > 0.0 && !drift) {
      //
      let Gc = guides[u32(g.ctr.x)];
      let hh = clamp(g.ctr.w * 0.3, 6.0, 20.0);
      let axis = Gc.root.xyz + vec3f(Gc.shore.x, 0.0, Gc.shore.y) * 3.0 + vec3f(frame.wind.x, 0.0, frame.wind.y) * (max(since + 0.9, 0.0) * 3.0) + vec3f(0.0, hh * 0.9, 0.0) + gDelta * 0.8;
      let ld3 = normalize(vec3f(0.0, 0.6, 0.0) + frame.keyDir.xyz);
      let rr3 = (p - axis) / vec3f(18.0 * bSc, hh, 18.0 * bSc);
      let side = dot(rr3, ld3);
      occ = mix(occ, 0.78 * exp2(1.1 * clamp(side * 0.6 + (spd - 0.7) * 0.8 + 2.2 * (bShade - 0.5) + 0.5 * dot(rr3, normalize(vec3f(frame.keyDir.x, 0.3, frame.keyDir.z))), -0.8, 0.8)) * (0.85 + 0.3 * jetL) * mix(mix(0.62, 0.95, frame.ev10.z), 1.05, smoothstep(0.0, 16.0 * bSc, p.y - se)), 0.9); occ = mix(occ, 0.95, bMist * 0.6);
      occ = mix(occ, max(occ, 0.5 * occ + 0.5), footK * 0.8);
    }
    if (churn) { occ = 0.88 + 0.1 * subL; }
    if (drift) { occ = mix(occ, mix(0.45, 1.35, smoothstep(0.2, 0.9, 0.45 * patchN + 0.3 * cpl + 0.25 * subL + 0.1 * (h - 0.5))), saturate(ad)); }
    //
    var kt = mix(0.9, 1.6, B) * (1.0 - 0.6 * saturate(outer)) * (1.0 - 0.5 * saturate(dot(ln, frame.keyDir.xyz)));
    var ft = 1.2;
    if (big && g.ctr.w > 0.0 && !drift && u.look2.y > 0.5) {
      let Gc = guides[u32(g.ctr.x)];
      let hh = clamp(g.ctr.w * 0.3, 6.0, 20.0);
      let ext3 = vec3f(18.0 * bSc, hh, 18.0 * bSc);
      let rr3 = (p - gDelta * 0.8 - (Gc.root.xyz + vec3f(Gc.shore.x, 0.0, Gc.shore.y) * 5.0 + vec3f(0.0, hh, 0.0))) / ext3;
      let s1 = clamp(dot(rr3, normalize(frame.keyDir.xyz / ext3)), -1.2, 1.2);
      let s2 = clamp(dot(rr3, normalize(frame.flashDir.xyz / ext3)), -1.2, 1.2);
      kt = 1.9 * mix(saturate(0.55 - 0.5 * s1 + 0.12 * (jetL - 0.5)), 0.35, footK * 0.8);
      ft = 2.2 * saturate(0.55 - 0.5 * s2);
    }
    if (inBody && fS != 1.0) { p = fA + (p - fA) * fS; w *= sqrt(fS); }
    let L = lightAt(p, ln, occ, amb, select(1.0, 0.8, drift), kt, ft);
    let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
    let sl = clamp((z - u.center.x) / u.center.y + 1.5, 0.0, 3.0);
    let b = saturate((an * 1.6 + select(0.15, 0.6, cls == 2u)) * brk);
    let along = select(s * dur + f * 0.05, select(0.0, 1.0 + outer, cls == 9u || cls == 7u), cls == 9u || cls == 7u || cls == 8u || cls == 0u || cls == 3u || cls == 4u || (churn && (j < 100u || j >= 300u)));
    nodes[base + q] = Node(vec4f(p, w), vec4f(L, T), vec4f(along, b, seed, sl));
  }
}`;

export const COMP = (fog) =>
  COMMON +
  fog +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var hiA: texture_2d<f32>;
@group(2) @binding(2) var hiB: texture_2d<f32>;
@group(2) @binding(3) var loA: texture_2d<f32>;
@group(2) @binding(4) var loB: texture_2d<f32>;
@group(2) @binding(6) var evGrain: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
fn tot(v: vec4f) -> f32 { return v.x + v.y + v.z + v.w; }
fn coarse(uv: vec2f) -> f32 { return textureSampleLevel(loB, sampClamp, uv, 0.0).a; }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.resolution.zw;
  var A = textureSampleLevel(hiA, sampClamp, uv, 0.0);
  let C = textureSampleLevel(loA, sampClamp, uv, 0.0);
  if (tot(A + C) < 0.002) { discard; }
  let D = textureSampleLevel(loB, sampClamp, uv, 0.0);
  let keep = mix(mix(u.look.w, 1.0, frame.ev10.w), 1.0, smoothstep(0.0, 0.8, D.a));
  A *= keep;
  let all = A + C;
  let sum = tot(all);
  let Bt = textureSampleLevel(hiB, sampClamp, uv, 0.0) * keep;
  let amb = ambientDiffuse(vec3f(0.0, 1.0, 0.0)) * 1.3 * u.look.x;
  let base = (D.rgb + amb * 0.05) / (D.a + 0.05);
  let bl = max(luminance(base), 1e-5);
  let chroma = base / bl;

  let meanS = dot(all, vec4f(0.0, 1.0, 2.0, 3.0)) / max(sum, 1e-4);
  let cz = max(u.center.x + (meanS - 1.5) * u.center.y, 10.0);
  let m2uv = vec2f(1.0 / frame.camUp.w, -1.0) / (2.0 * cz * frame.camRight.w);
  let ld = normalize(vec3f(0.0, 1.0, 0.0) + frame.keyDir.xyz * 0.8);
  var l2 = vec2f(dot(ld, frame.camRight.xyz), dot(ld, frame.camUp.xyz));
  l2 = l2 / max(length(l2), 0.3);
  let r = 14.0;
  var occ = 0.0;
  occ += coarse(uv + l2 * m2uv * r * 0.06) * 0.5;
  occ += coarse(uv + l2 * m2uv * r * 0.16) * 0.35;
  occ += coarse(uv + l2 * m2uv * r * 0.35) * 0.25;

  let perp = vec2f(-l2.y, l2.x) * m2uv * r * 0.1;
  let around = 0.5 * (coarse(uv + perp) + coarse(uv - perp));
  let back = coarse(uv - l2 * m2uv * r * 0.1);
  let relief = clamp(1.0 + log2((back + occ + 0.4) / (occ * 1.8 + 0.4)) * 0.35, 0.65, 1.25);
    let deep = coarse(uv + l2 * m2uv * 8.0) * 0.5 + coarse(uv + l2 * m2uv * 13.0) * 0.35;
  var deepK = 1.0;
  let shade0 = (0.42 + 0.85 * exp(-(occ + deep * deepK * 0.3) * u.look.z)) * relief;
  let thick = exp(-(around * 1.5 + min(D.a * 1.5, 4.0) * 0.3) * 0.3);
  //
  let o1 = l2 * m2uv * 0.7;
  let fa = tot(textureSampleLevel(hiA, sampClamp, uv + o1, 0.0));
  let fb = tot(textureSampleLevel(hiA, sampClamp, uv - o1, 0.0));
    let o2 = l2 * m2uv * 2.0; let ga = tot(textureSampleLevel(hiA, sampClamp, uv + o2, 0.0)); let gb = tot(textureSampleLevel(hiA, sampClamp, uv - o2, 0.0));
  let fk = 1.0 + (frame.ev5.w - 1.0) * 0.6;
  let fine = clamp(1.0 + ((fb - fa) / (0.6 + fa + fb) * 0.7 + (gb - ga) / (0.8 + ga + gb) * 0.6) * fk, max(0.4, 1.0 - 0.3 * fk), 1.0 + 0.2 * fk);

  let ray = viewRay(uv);
  let rz = ray / max(dot(ray, frame.camFwd.xyz), 0.1);
  var shade = shade0 * fine; var ex6 = vec4f(1.0);
  if (u.plume.w > 0.0) {
    let qz = u.plume.z - 3.0;
    let wp = frame.camPos.xyz + rz * qz;
    let ag = u.body2.w;
    let pw = u.plume.w * (1.0 - smoothstep(45.0, 70.0, length(wp.xz - u.plume.xy - frame.wind.xy * ag * 4.0)));
    //
    let late = saturate((ag - 1.2) / 1.8);
    let rise = 22.0 * (1.0 - exp(-ag * 1.1)) - 2.5 * max(ag - 1.2, 0.0) * max(ag - 1.2, 0.0) * u.tune.z;
    let sc6 = vec3f(0.045, 0.03, 0.045);
    let wq = (wp - vec3f(frame.wind.x * ag * 4.0, rise, frame.wind.y * ag * 4.0)) * sc6;
    let sw = volNoise(wq * 0.5 + vec3f(0.05, -0.06, 0.05) * ag).agb - 0.5;
    let q6 = wq + sw * (0.12 + 0.12 * late);
    let o6 = normalize(vec3f(0.0, 1.0, 0.0) + frame.keyDir.xyz * 0.6 - ray * 0.25) * sc6 * 1.3;
    let w6 = vec4f(0.0, 0.7, 0.4, 0.6);
    let rl6 = tanh(dot(volNoise(q6 - o6) - volNoise(q6 + o6), w6) * 4.5);
    //
    let hy6 = wp.y - u.body2.z + sw.x * 5.0;
    let foot = 0.0 * hy6 * pw;
    let root6 = (1.0 - smoothstep(0.0, 13.0, hy6 + sw.y * 6.0)) * pw;
    let soft = ((0.4 + 0.88 * exp(-occ * u.look.z * 0.45)) + 0.28) * mix(1.0, relief, 0.65) * u.body2.y;
    var s6 = mix(shade0, max(shade0, soft * 0.85), 0.15 * pw) * (1.0 - 0.25 * root6 * (1.0 - frame.ev10.z));
    //
    let hot = smoothstep(0.85, 1.2, shade0);
    let over = max(s6 - 0.95, 0.0);
    s6 -= u.tune.x * pw * (1.0 - foot) * (over - over / (1.0 + over * 3.0));
    let dens = smoothstep(0.4, 2.5, sum + D.a);
    let amt6 = u.tune.y * pw * dens * mix(1.0, 0.4, foot) * (mix(0.6, 1.2, hot) + 0.1 * late) * mix(1.0, 0.75, late) * (1.0 - smoothstep(3.2, 4.6, ag) * 0.6);
    let ro7 = m2uv * 4.0;
    let N4 = D + textureSampleLevel(loB, sampClamp, uv + vec2f(ro7.x, 0.0), 0.0) + textureSampleLevel(loB, sampClamp, uv - vec2f(ro7.x, 0.0), 0.0) + textureSampleLevel(loB, sampClamp, uv + vec2f(0.0, ro7.y), 0.0) + textureSampleLevel(loB, sampClamp, uv - vec2f(0.0, ro7.y), 0.0);
    let ml = max(luminance((N4.rgb + amb * 0.25) / (N4.a + 0.25)), 1e-4);
    let lk = max((Bt + C * bl) / max(all, vec4f(1e-4)), vec4f(1e-4));
    let dv6 = log2((lk / (1.0 + lk * 0.2)) / (ml / (1.0 + ml * 0.2)));
    ex6 = exp2(clamp(dv6, vec4f(-0.5), vec4f(0.35)) * u.tune.x * 1.4 * pw * dens * mix(0.5, 1.0, hot) * (1.0 - 0.6 * foot));
    shade = s6 * mix(fine, mix(1.0, fine, 0.75), foot) * exp2((select(rl6, rl6 * 0.6, rl6 > 0.0) - 0.15 * hot) * amt6 * 1.3);
  }
  let sA_ = coarse(uv + l2 * m2uv * 10.0); let sB_ = coarse(uv - l2 * m2uv * 10.0);
  let sideL = 1.0 + 0.16 * clamp(log2((sB_ + 0.8) / (sA_ + 0.8)), -1.0, 1.0);
  var thinG = 1.0; var thinCap = 1e3;
  if (u.gale2.w > 0.0 && u.plume.w > 0.0) {
    //
    let wp2 = frame.camPos.xyz + rz * (u.plume.z - 3.0);
    let ag2 = u.body2.w;
    let pw2 = u.plume.w * (1.0 - smoothstep(70.0, 110.0, length(wp2.xz - u.plume.xy - frame.wind.xy * ag2 * 4.0)));
    let mq = wp2 - vec3f(frame.wind.x * 6.0, -2.0, frame.wind.y * 6.0) * ag2;
    let n2 = volNoise(mq * vec3f(0.03, 0.018, 0.03)).a - 0.5;
    let n5 = volNoise(mq * vec3f(0.07, 0.035, 0.07) + 0.37).r - 0.5;
    let up2 = smoothstep(0.0, 20.0, wp2.y - u.body2.z + n2 * 30.0);
    let k2 = saturate(u.gale2.w * mix(0.8, 1.2, up2) + n2 * 0.8 * u.gale2.w) * pw2;
    //
    let hold2 = smoothstep(-0.12, 0.15, n2 * 1.4 + n5 * 1.2);
    let ceilT = mix(0.5, 1.5, hold2) * mix(1.2, 0.85, up2) * mix(1.0, 0.75, smoothstep(3.2, 4.8, ag2));
    //
    let full = min(sum, 6.0);
    let goal = min(full, ceilT * (1.0 - exp(-sum / 1.2)));
    let tauG = exp(mix(log(full + 1e-3), log(goal + 1e-3), k2));
    thinG = select(1.0, min(tauG / max(sum, 1e-3), 1.0), k2 > 0.001);
    thinCap = select(1e3, tauG * 1.25 / max(sum, 1e-3), k2 > 0.05);
  }
  if (frame.ev8.x > 0.5) {
    //
    let hasP = u.plume.w > 0.0;
    let wq = frame.camPos.xyz + rz * select(cz, u.plume.z - 3.0, hasP);
    let ag = select(frame.camPos.w * 0.5, u.body2.w, hasP);
    let rise = select(-ag * 3.0, 22.0 * (1.0 - exp(-ag * 1.1)) - 2.5 * max(ag - 1.2, 0.0) * max(ag - 1.2, 0.0), hasP);
    let mv = wq - vec3f(frame.wind.x * ag * 4.0, rise, frame.wind.y * ag * 4.0);
    let pwE = select(0.6, u.plume.w, hasP);
    //
    let ax2 = normalize(frame.camRight.xz + 1e-5);
    let pl2 = vec2f(dot(mv.xz, ax2), mv.y);
    let pxm = 2.0 * cz * frame.camRight.w * frame.resolution.w;
    let sc1 = 1.0 / 40.0; let sc2 = 1.0 / 13.0;
    let lod1 = max(log2(pxm * sc1 * 512.0), 0.0); let lod2 = max(log2(pxm * sc2 * 512.0), 0.0);
    let n1 = textureSampleLevel(evGrain, sampRepeat, pl2 * vec2f(1.0, 0.75) * sc1, lod1);
    let q2 = pl2 * sc2 + (n1.ra - 0.5) * 0.25;
    let n2 = textureSampleLevel(evGrain, sampRepeat, q2, lod2);
    var nz = (n1.r - 0.5) * 1.6 + (n1.a - 0.5) * 0.8 + (n2.r - 0.5) * 0.9;
    let nj = textureSampleLevel(evGrain, sampRepeat, pl2 * vec2f(1.0 / 16.0, 1.0 / 60.0) + (n1.a - 0.5) * 0.3 + 0.5, lod1 + 1.0);
    nz += (nj.r - 0.5) * select(1.3, 0.5, u.plume.y > -14.0) * frame.ev10.y;
    let edge = 1.0 - smoothstep(0.8, 5.0, sum);
    let ea = frame.ev5.z + 0.7 * frame.ev10.y * select(0.0, smoothstep(8.0, 25.0, wq.y - u.body2.z), hasP);
    var er = exp2(nz * ea * (0.5 + 2.0 * edge) - frame.ev5.z * 0.8 * edge);
    if (frame.ev5.x > 0.5 && frame.ev5.x < 1.5) { let tt = sum * er; er *= mix(0.5, 1.5, smoothstep(0.2, 1.0, tt)); }
    if (frame.ev5.x > 1.5) { er *= mix(1.0, 0.55 + 1.4 * smoothstep(0.2, 0.7, n2.g * 0.8 + n2.b * 0.5), 0.4 + 0.6 * edge); }
    thinG *= mix(1.0, er, pwE);
    thinG = min(thinG, thinCap);
    let o3 = vec2f(l2.x, l2.y) * 0.025;
    let n3 = textureSampleLevel(evGrain, sampRepeat, q2 + o3, lod2 + 0.7).r;
    let n4 = textureSampleLevel(evGrain, sampRepeat, q2 - o3, lod2 + 0.7).r;
    let gr = clamp((n4 - n3) * 6.0, -1.0, 1.0);
    shade *= exp2(gr * 0.16 * (frame.ev5.w - 0.6) * smoothstep(0.3, 2.0, sum) * pwE);
  }
  if (frame.ev8.w > 0.0) {
    //
    var tf = 0.0; var tb = 0.0;
    for (var j = 0; j < 4; j++) {
      let st = 1.5 * exp2(f32(j) * 1.3);
      tf += coarse(uv + l2 * m2uv * st) * st;
      tb += coarse(uv - l2 * m2uv * st) * st;
    }
    tf = tf * 1.2 + sum * 0.8; tb = tb * 1.2 + sum * 1.5;
    let mu = dot(ray, frame.keyDir.xyz);
    let Dd = exp(-tf); let ff = 0.235 * tf; let bb = 0.235 * tb;
    let Ff = (1.0 + 1.45 * bb) / (1.0 + 1.45 * (ff + bb));
    let hg = min(phaseHG(mu, 0.9 * exp(-ff)), 0.5);
    let Lt = (Dd * min(phaseHG(mu, 0.85), 0.5) + 1.6 * max(Ff - Dd, 0.0) * hg + 5.8 * (1.0 - Dd) * Ff * (1.0 - exp(-0.32 * bb)) / 12.566) * 4.0;
    //
    var ts = 0.0; var td = 0.0;
    for (var j = 0; j < 3; j++) { let st = 3.0 * exp2(f32(j) * 1.4); ts += coarse(uv + vec2f(0.0, 1.0) * m2uv * st) * st; td += coarse(uv - vec2f(0.0, 1.0) * m2uv * st) * st; }
    let fs2 = 0.235 * (ts * 1.2 + sum); let bs2 = 0.235 * (td * 1.2 + sum * 1.5);
    let Ls = (1.0 + 1.45 * bs2) / (1.0 + 1.45 * (fs2 + bs2));
    let tr = clamp(0.6 * Ls / 0.7 + 0.4 * min(Lt, 2.0), 0.4, 1.6);
    shade *= mix(1.0, tr, frame.ev8.w);
  }
  let backK = smoothstep(0.1, 0.8, dot(normalize(ray.xz + 1e-4), normalize(frame.keyDir.xz + 1e-4)));
  shade *= mix(1.0, mix(1.15, 1.02, smoothstep(0.5, 4.0, around + sum * 0.5)), backK);
  var col = vec3f(0.0); var Tr = 1.0;
  for (var k = 0; k < 4; k++) {
    let tk = all[k];
    if (tk < 1e-4) { continue; }
    let lum = (Bt[k] + C[k] * bl) / tk;
    let z = u.center.x + (f32(k) - 1.5) * u.center.y;
    let f = sceneFog(frame.camPos.xyz + rz * max(z, 1.0));
    let tint = mix(vec3f(0.95, 0.98, 1.0), vec3f(1.0), thick);
    var lumC = lum / (1.0 + lum * 0.5) * frame.ev5.y;
    //
    if (frame.ev8.x > 0.5) { let kn = 0.5; if (lumC > kn) { lumC = kn + (lumC - kn) / (1.0 + (lumC - kn) / 0.5); } }
    let L = mix(chroma, vec3f(1.0), 0.5) * sideL * lumC * shade * ex6[k] * (1.0 - 0.05 * f32(k)) * tint * mix(0.88, 1.04, thick);
    let al = 1.0 - exp(-tk * thinG);
    col += Tr * al * (L * f.a + f.rgb);
    Tr *= 1.0 - al;
  }
  return vec4f(col, 1.0 - Tr);
}`;

export const DROPS = 6;

export const DRAW_UBER = (hiScale, loScale) =>
  COMMON +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<storage, read> nodes: array<Node>;
@group(2) @binding(2) var grainT: texture_2d<f32>;
const HI_SCALE: f32 = ${hiScale};
const LO_SCALE: f32 = ${loScale};
struct V {
  @builtin(position) pos: vec4f,
  @location(0) c: vec4f,
  @location(1) m: vec4f,
  @location(2) q: vec4f,
  @location(3) e: vec2f,
  @location(4) lq: vec2f,
  @location(5) @interpolate(flat) mode: u32,
};
struct O { @location(0) a: vec4f, @location(1) b: vec4f };

fn sliceW(s: f32) -> vec4f { return max(vec4f(0.0), 1.0 - abs(vec4f(0.0, 1.0, 2.0, 3.0) - s)); }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V;
  o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let mode = select(select(select(select(4u, 3u, vi < 40u), 2u, vi < 32u), 1u, vi < 24u), 0u, vi < 16u);
  o.mode = mode;
  if (mode == 0u) {
    let k = vi >> 1u; let side = f32(vi & 1u) * 2.0 - 1.0;
    let b = ii * NODES;
    let n = nodes[b + k];
    if (n.p.w <= 0.0) { return o; }
    let pa = nodes[b + max(k, 1u) - 1u].p.xyz; let pb = nodes[b + min(k + 1u, NODES - 1u)].p.xyz;
    let vd = normalize(n.p.xyz - frame.camPos.xyz);
    let whole = nodes[b + NODES - 1u].p.xyz - nodes[b].p.xyz;
    let wmax = nodes[b + NODES / 2u].p.w;
    let stiff = 1.0 - smoothstep(1.0, 5.0, length(whole) / max(wmax, 1e-3));
    let tg = mix(pb - pa, whole * 0.5, stiff);
    var sd = cross(tg, vd);
    let sl = length(sd);
    sd = select(frame.camRight.xyz, sd / max(sl, 1e-6), sl > 1e-5);
    let z = max(dot(n.p.xyz - frame.camPos.xyz, frame.camFwd.xyz), 0.5);
    let px = 2.0 * z * frame.camRight.w * frame.resolution.w * HI_SCALE;
    let w = max(n.p.w, px * 1.1);
    var p = n.p.xyz + sd * side * w;
    let fore = 1.0 - saturate(sl / max(length(tg), 1e-5));
    let ax = cross(vd, sd);
    let f = f32(k) / f32(NODES - 1u);
    p += ax * (f * 2.0 - 1.0) * wmax * (0.7 + 0.8 * fore);
    o.pos = frame.viewProj * vec4f(p, 1.0);
    o.c = vec4f(n.c.rgb, n.c.a * n.p.w / w * smoothstep(4.0, 16.0, z));
    o.m = n.m;
    o.q = vec4f(side, z, w, f);
    return o;
  }
  let lv = vi & 3u;
  if (mode == 4u) {
    let b = (ii / ${DROPS}u) * NODES;
    let n = nodes[b + NODES / 2u];
    if (n.p.w <= 0.0 || n.c.a <= 1e-4 || n.m.x < 0.5 || n.m.x > 2.5) { return o; }
    let hs = u32(n.m.z * 100000.0) + (ii % ${DROPS}u) * 7919u;
    let h = vec3f(pcg3(vec3u(hs, 17u, 3u))) / 4294967295.0;
    let h2 = vec3f(pcg3(vec3u(hs, 91u, 7u))) / 4294967295.0;
    let pa = nodes[b].p.xyz; let pb = nodes[b + NODES - 1u].p.xyz;
    let tg = pb - pa;
    let outD = n.m.x - 1.0;
    var c = mix(pa, pb, h2.x * 1.6 - 0.5) + (h + h2.yzx - 1.0) * n.p.w * (1.2 + 1.2 * outD);
    if (frame.ev10.w > 0.0) {
      let cl = vec3f(pcg3(vec3u(u32(n.m.z * 100000.0) + (ii % 3u) * 131u, 5u, 9u))) / 4294967295.0 - 0.5;
      let dirD = normalize(tg + vec3f(0.0, 0.5, 0.0));
      c += frame.ev10.w * (dirD * (1.0 + 5.0 * h2.x * h2.x) * (0.4 + outD) + cl * n.p.w * 3.0 + (h - 0.5) * 1.5);
    }
    let vd = normalize(c - frame.camPos.xyz);
    let tp = tg - vd * dot(tg, vd);
    let ax = normalize(tp + frame.camUp.xyz * 0.05);
    let sd = cross(vd, ax);
    let z = max(dot(c - frame.camPos.xyz, frame.camFwd.xyz), 0.5);
    let px = 2.0 * z * frame.camRight.w * frame.resolution.w;
    let r0 = (0.025 + 0.04 * h2.y * h2.y) * (1.0 + 3.5 * frame.ev10.w * (0.4 + outD) * (0.5 + h.x));
    let r = max(r0, px * 0.9);
    let q = vec2f(f32(lv & 1u), f32(lv >> 1u)) * 2.0 - 1.0;
    let p = c + sd * q.x * r + ax * q.y * (r * 1.3 + min(length(tp) * 0.03, r * 2.0));
    o.pos = frame.viewProj * vec4f(p, 1.0);
    o.c = vec4f(n.c.rgb * (1.1 + 0.5 * h2.z), min(n.c.a * (2.0 + 6.0 * frame.ev10.w), 1.2 + frame.ev10.w) * min((r0 * r0) / (r * r), 1.0) * 1.5 * smoothstep(4.0, 16.0, z));
    o.q = vec4f(q, z, n.m.w);
    return o;
  }
  let b = ii * NODES;
  let n = nodes[b + NODES / 2u];
  if (n.p.w <= 0.0 || n.c.a <= 1e-4) { return o; }
  let pa = nodes[b].p.xyz; let pb = nodes[b + NODES - 1u].p.xyz;
  let c = 0.5 * (n.p.xyz + 0.5 * (pa + pb));
  let vd = normalize(c - frame.camPos.xyz);
  let tg = pb - pa;
  let tp = tg - vd * dot(tg, vd);
  let tl = length(tp);
  let r = n.p.w * 1.25;
  let gb5 = select(n.m.x > 0.5 && n.m.x < 2.5, true, mode == 2u);
  let ang = n.m.z * 3.0;
  let rnd2 = frame.camRight.xyz * cos(ang) + frame.camUp.xyz * sin(ang);
  var ax = normalize(mix(rnd2 * r * select(0.3, 0.9 - 0.7 * frame.ev10.y, gb5), tp, saturate(tl / r)) + rnd2 * 1e-3);
  ax = normalize(ax - vd * dot(ax, vd));
  let sd = cross(vd, ax);
  let hl = min(tl * 0.5, r * select(3.0, 0.8 + 0.6 * frame.ev10.y * select(0.0, 1.0, gb5), n.m.x > 0.5)) + r;
  let q = vec2f(f32(lv & 1u), f32(lv >> 1u)) * 2.0 - 1.0;
  let p = c + sd * q.x * r + ax * q.y * hl;
  o.pos = frame.viewProj * vec4f(p, 1.0);
  let z = max(dot(c - frame.camPos.xyz, frame.camFwd.xyz), 0.5);
  o.c = vec4f(n.c.rgb, n.c.a * smoothstep(4.0, 16.0, z) * mix(1.0, 0.75, saturate(tl / (r * 6.0))));
  o.m = n.m;
  o.q = vec4f(q, z, r);
  let ldir = normalize(vec3f(0.0, 1.0, 0.0) + frame.keyDir.xyz * 0.8);
  o.e = vec2f(hl / r, dot(ax, ldir));
  o.lq = vec2f(dot(sd, ldir), dot(ax, ldir));
  return o;
}

@fragment fn fs(i: V) -> O {
  if (i.mode == 0u) {
    let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy * HI_SCALE), 0));
    let df = saturate((d - i.q.y) / (0.6 + i.q.z * 1.5));
    if (df <= 0.0) { discard; }
    let x = i.q.x; let br = i.m.y; let sd = i.m.z;
    let fl = 0.15 + fract(sd * 7.13) * 0.25;
    let px = 2.0 * i.q.y * frame.camRight.w * frame.resolution.w * HI_SCALE;
    let lod = max(log2(px / i.q.z * 0.08 * ${GRAIN}.0), 0.0);
    let uv = vec2f(i.q.w * fl + sd, sd * 0.37 + x * 0.08);
    let n1 = textureSampleLevel(grainT, sampRepeat, uv, lod);
    let n2 = textureSampleLevel(grainT, sampRepeat, vec2f(i.q.w * fl * 2.1 + sd * 1.7, sd * 0.71 + x * 0.16), lod + 1.0);
    let gap = smoothstep(br * 0.6 - 0.25, br * 0.6 + 0.25, n1.a + 0.15);
    let along = mix(1.0, gap * 1.25, br);
    let edge = saturate(1.0 - abs(x + (n1.r - 0.5) * 0.6));
    let grain = n1.r * 0.6 + n2.r * 0.4;
    let body = saturate((edge * 1.4 - (1.0 - grain) * 1.1) * 1.3) * (1.0 - x * x);
    let speck = mix(1.0, 0.3 + 2.3 * (n1.g * 0.6 + n2.b * 0.6), 0.4 + 0.6 * br);
    let T = i.c.a * body * (0.5 + n2.r) * speck * along * df * 2.6;
    let w = sliceW(i.m.w) * T;
    return O(w, w * luminance(i.c.rgb));
  }
  if (i.mode == 4u) {
    let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
    let T = i.c.a * saturate(1.0 - dot(i.q.xy, i.q.xy)) * saturate((d - i.q.z) / 0.5);
    let w = sliceW(i.q.w) * T;
    return O(w, w * luminance(i.c.rgb));
  }
  let q = i.q.xy; let sd = i.m.z;
  let r2 = dot(q, q);
  if (r2 >= 1.0) { discard; }
  let fall = 1.0 - r2;
  if (i.mode == 3u) {
    let n = textureSampleLevel(grainT, sampRepeat, vec2f(q.x, q.y * i.e.x * 0.7) * 0.14 + vec2f(sd, sd * 0.37), 2.0);
    let prof = smoothstep(0.0, 1.0, fall * 1.2 + (n.a - 0.5) * 0.8 - 0.15) * fall;
    let T0 = i.c.a * prof * (0.5 + n.r) * 1.6;
    let d = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy * LO_SCALE), 0));
    let T = T0 * saturate((d - i.q.z) / (0.8 + i.q.w * 1.2));
    return O(sliceW(i.m.w) * T, vec4f(i.c.rgb * T0, T0));
  }
  let br = i.m.y;
  let dd = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy * HI_SCALE), 0)) - i.q.z;
  let px = 2.0 * i.q.z * frame.camRight.w * frame.resolution.w * HI_SCALE;
  var T: f32; var lit: f32;
  if (i.mode == 1u && i.m.x < 0.5) {
    let df = saturate(dd / (0.8 + i.q.w * 1.2));
    if (df <= 0.0) { discard; }
    let lod = max(log2(px / i.q.w * 0.16 * ${GRAIN}.0), 0.0);
    let uv = vec2f(q.x, q.y * i.e.x * 0.7) * 0.16 + vec2f(sd, sd * 0.61);
    let n1 = textureSampleLevel(grainT, sampRepeat, uv, lod);
    let n2 = textureSampleLevel(grainT, sampRepeat, uv * 2.3 + 0.37, lod + 1.2);
    let f = fall * 0.9 + (n1.r - 0.5) * 1.3 + (n2.r - 0.5) * 0.6 - 0.25 - br * 0.25;
    let body = smoothstep(0.0, 0.6, f) * fall;
    let sp = n1.g * 0.7 + n2.b * 0.7;
    let fringe = smoothstep(-0.35, 0.05, f) * (1.0 - smoothstep(0.05, 0.4, f)) * smoothstep(0.25, 0.7, sp) * fall;
    T = i.c.a * (body * mix(1.0, 0.5 + 1.6 * sp, 0.25 + 0.5 * br) + fringe * 0.8) * df * 1.8;
    lit = 1.0 + 0.18 * q.y * i.e.y + (n1.r - 0.5) * 0.2;
  } else {
    if (dd <= select(-3.0, -1.75, i.mode == 2u)) { discard; }
    let muv = vec2f(q.x, q.y * i.e.x * 0.5) * 0.17 + vec2f(sd * 0.7, sd * 1.9);
    let mlod = max(log2(px / i.q.w * 0.2 * ${GRAIN}.0), 0.0);
    let m1 = textureSampleLevel(grainT, sampRepeat, muv, mlod);
    let guv = vec2f(q.x, q.y * i.e.x * 0.6) * i.q.w * 0.25 + vec2f(sd * 1.3, sd * 0.29);
    let glod = max(log2(px * 0.25 * ${GRAIN}.0) - 0.5, 0.0);
    let g1 = textureSampleLevel(grainT, sampRepeat, guv, glod);
    let df2 = smoothstep(-1.0, 6.0, dd + (m1.r - 0.5) * 1.5);
    if (i.mode == 1u && i.m.x > 2.5) {
      let nzv = saturate(((m1.r * 0.65 + g1.r * 0.35) - 0.5) * 1.8 + 0.5);
      let fv = fall * 1.2 + (nzv - 0.5) * 1.3 + (m1.a - 0.5) * 0.6 - 0.45;
      let dv2 = g1.g * 1.2 + g1.b * 1.0;
      T = i.c.a * (smoothstep(-0.4, 1.1, fv) * (0.6 + 1.3 * dv2) + smoothstep(-0.45, 0.2, fv) * (1.0 - smoothstep(0.3, 0.8, fv)) * dv2 * 0.8) * fall * 1.6 * df2;
      lit = 1.0 + 0.2 * dot(q, i.lq) + (nzv - 0.5) * 0.15;
    } else {
      let outer = i.m.x - 1.0;
      let m2 = textureSampleLevel(grainT, sampRepeat, muv + i.lq * 0.03, mlod + 1.0);
      let fld = fall * 1.4 + (m1.r - 0.5) * 1.9 + (m1.a - 0.5) * 0.8 + (g1.r - 0.5) * 0.7 - 0.3 - 0.15 * br - 0.25 * outer;
      let fldE = fld + (g1.r - 0.5) * 1.0 * frame.ev5.z + (g1.g - 0.3) * 0.5 * frame.ev5.z - 0.15 * frame.ev5.z;
      let crispE = select(select(0.9, 0.5, frame.ev5.x > 0.5), 0.7, frame.ev5.x > 1.5);
      let core = smoothstep(-0.1, crispE, fldE) * select(1.0, 0.55 + 1.3 * smoothstep(0.15, 0.7, g1.g + g1.b * 0.6 + 0.25 * saturate(fldE)), frame.ev5.x > 1.5);
      let rim = smoothstep(-0.35, 0.5, fld);
      let th = 0.75 - rim * 0.5;
      let drops = smoothstep(th, th + 0.3, g1.g * 0.6 + g1.b * 0.8) * rim;
      T = i.c.a * (core * 1.5 + drops * 0.6 + rim * rim * 0.4) * fall * mix(1.0, fall, 0.3) * 1.8 * df2;
      lit = 1.0 + 0.15 * dot(q, i.lq) + clamp((m1.r - m2.r) * 2.5, -0.25, 0.2) * min(frame.ev5.w, 2.0) + (g1.r - 0.5) * 0.3 * (frame.ev5.w - 1.0);
    }
  }
  let w = sliceW(i.m.w) * T;
  return O(w, w * luminance(i.c.rgb) * lit);
}`;
