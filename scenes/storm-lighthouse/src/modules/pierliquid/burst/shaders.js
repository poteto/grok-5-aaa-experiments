import { GAIR_WGSL as __GAIR } from '../../../gil/air/slot.js';
export const KNOBS = [
  'body',
  'clumpA',
  'grainA',
  'fineA',
  'mid',
  'con',
  'bias',
  'floor',
  'knee',
  'key',
  'fwd',
  'under',
  'size',
  'stretch',
  'streak',
  'spread',
  'children',
  'schild',
  'clump',
  'mist',
  'erode',
  'msize',
  'csize',
  'soft',
  'debug',
  'tear',
  'fill',
  'fillA',
  'fallK',
  'grain',
  'root',
  'tint',
  'grow',
  'strand',
  'gsize',
  'res',
  'minpx',
  'depthK',
  'lift',
  'curve',
  'gopen',
  'gdrop',
  'fsize',
  'self',
  'cut',
  'froth',
  'formR',
  'fray',
  'tilt',
  'gather',
  'tail',
  'hue',
  'lone',
  'stray',
  'sheen',
  'form',
  'veil',
  'glint',
  'crisp',
  'fallA',
  'split',
  'side',
  'swing',
  'lean',
  'adapt',
  'near',
  'thick',
  'halo',
  'gloss',
  'rip',
  'late',
  'dense',
  'thin',
  'thin0',
  'swell',
  'relief',
  'vary',
  'core',
  'bump',
  'coreS',
  'broad',
  'lobeL',
  'keep',
  'shadeK',
  'ending',
  'eStrand',
  'eDrop',
  'eMist',
  'eGlow',
  'eWisp',
  'eSize',
  'eLit',
  'eOpen',
  'flare',
  'flareH',
  'eFront',
  'fallS',
  'eCap',
  'eCut',
  'eCon',
  'eTake',
  'eGap',
  'eLow',
  'eDLit',
  'elong',
  'lobeV',
  'rip2',
  'fing',
  'spillK',
  'eLong',
  'eSoft',
  'eWide',
  'ripS',
  'ripD',
  'eWarp',
  'eTall',
];
const U = /* wgsl */ `
struct Uni { lo: vec4f, tm: vec4f, vw: vec4f, n: vec4u, r: vec4u, L: vec4f, C: vec4f, q: vec4u, W: vec4f, X: vec4f, k: array<vec4f, ${KNOBS.length / 4}> };
${KNOBS.map((k, i) => `fn K_${k}() -> f32 { return u.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Nd { p: vec4f, v: vec4f, c: vec4f, a: vec4f, b: vec4f, d: vec4f, e: vec4f };
fn rnd3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 911u))) / 4294967295.0; }
const FW = 240; const FH = 135;
fn fcell(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); let uv = c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5; return vec3f(uv * vec2f(f32(FW), f32(FH)), c.w); }
`;

export const EVAL =
  '\n// #include gilair\n' +
  U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> H: array<vec4u>;
@group(1) @binding(2) var<storage, read> KEY: array<vec4u>;
@group(1) @binding(3) var<storage, read_write> OUT: array<Nd>;
fn knrm(w: vec4u) -> vec3f { return vec3f(f32(w.z & 255u), f32((w.z >> 8u) & 255u), f32((w.z >> 16u) & 255u)) / 31.0 * 2.0 - 1.0; }
fn kpos(w: vec4u) -> vec3f { return u.lo.xyz + vec3f(f32(w.x & 4095u), f32((w.x >> 12u) & 4095u), f32((w.x >> 24u) | ((w.y & 15u) << 8u))) * u.lo.w; }
fn katt(w: vec4u) -> vec4f { return vec4f(f32((w.y >> 4u) & 31u) / 31.0, f32((w.y >> 9u) & 31u) / 31.0, f32((w.y >> 14u) & 63u) / 63.0, f32((w.y >> 20u) & 63u) / 63.0); }
fn kend(w: vec4u) -> f32 { return f32(w.y >> 26u) / 63.0; }
fn kopen(w: vec4u) -> f32 { return f32(w.z >> 24u) / 31.0; }
struct S { p: vec3f, v: vec3f, at: vec4f, ok: f32, age: f32, left: f32, n: vec3f, e: f32, o: f32 };
fn evalT(i: u32) -> S {
  var s: S; s.ok = 0.0;
  let h = H[i * 2u];
  let k0 = f32(h.y & 4095u); let n = (h.y >> 12u) & 4095u;
  let x = u.tm.x - k0;
  if (x < 0.0 || x >= f32(n - 1u)) { return s; }
  let j = u32(x); let f = x - f32(j);
  let A = KEY[h.x + j]; let B = KEY[h.x + j + 1u];
  let p1 = kpos(A); let p2 = kpos(B);
  let p0 = select(2.0 * p1 - p2, kpos(KEY[h.x + max(j, 1u) - 1u]), j > 0u);
  let p3 = select(2.0 * p2 - p1, kpos(KEY[h.x + min(j + 2u, n - 1u)]), j + 2u < n);
  let m1 = (p2 - p0) * 0.5; let m2 = (p3 - p1) * 0.5; let f2 = f * f; let f3 = f2 * f;
  s.p = (2.0 * f3 - 3.0 * f2 + 1.0) * p1 + (f3 - 2.0 * f2 + f) * m1 + (-2.0 * f3 + 3.0 * f2) * p2 + (f3 - f2) * m2;
  s.v = mix(m1, m2, f) / u.tm.y;
  s.at = mix(katt(A), katt(B), f); s.e = mix(kend(A), kend(B), f); s.o = mix(kopen(A), kopen(B), f); s.n = mix(knrm(A), knrm(B), f); s.ok = 1.0; s.age = x * u.tm.y; s.left = (f32(n - 1u) - x) * u.tm.y;
  return s;
}
fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p + vec3f(0, 0.5, 0), 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p); }
  var s = textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0015);
  if (lookOn()) { s *= lookKeyPool(p); }
  return mix(0.2, 1.0, s) * sunGate(p) * step(0.5, frame.keyDir.w);
}
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5); }
fn link(i: u32, j: u32, p: vec3f, r0: f32) -> vec3f {
  if (i == j) { return vec3f(0.0); }
  let s = evalT(j); if (s.ok == 0.0) { return vec3f(0.0); }
  var d = s.p - p; let l = length(d);
  let lim = r0 * (3.0 + 3.0 * K_stretch());
  let keep = 1.0 - smoothstep(lim * 0.6, lim * 1.6, l);
  return d * min(1.0, lim / max(l, 1e-3)) * keep;
}
@group(1) @binding(6) var<storage, read_write> FRONT: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u.n.x) { return; }
  var o: Nd;
  let on = max(K_ending(), 0.0);
  if (i >= u.q.x && on <= 0.0) { OUT[i] = o; return; }
  var s = evalT(i);
  if (s.ok == 0.0 || s.at.x < 0.01) { OUT[i] = o; return; }
  let h = H[i * 2u]; let g = H[i * 2u + 1u];
  let kind = h.y >> 24u;
  //
  var gone = 0.0;
  let a0 = s.at.x;
  if (kind < 2u && on > 0.0) { gone = min(s.e * on, 0.98); s.at.x *= 1.0 - mix(smoothstep(0.0, 0.95, gone) * mix(0.75, 1.0, gone), min(1.0, gone * 1.25), K_eTake()); if (s.at.x < 0.01) { OUT[i] = o; return; } } let clump = bitcast<f32>(g.y); let size = bitcast<f32>(g.z); let r0 = bitcast<f32>(g.w);
  let sub = select(0u, h.z & 15u, kind == 1u);
  var p = s.p;
  if (u.vw.z > 0.5) { let up = p.y - seamSolvedHeight(p.xz); p.y += clamp(seamPlace(p).y - p.y, -3.0, 3.0) * (1.0 - smoothstep(0.5, 5.0, up)); }
  if (kind == 0u) { p.y += K_lift() * (0.5 + clump); }
  let V = normalize(p - frame.camPos.xyz);
  let lit = s.at.z; let crowd = s.at.w;
  let mu = dot(V, frame.keyDir.xyz);
  var c: vec3f; var sh = 1.0; let gOn = gairLive();
  if (gOn) {
    let gl = gairAt(p); let gk = gairK();
    let ga = luminance(gairAmb(p, gk.z));
    c = vec3f(clamp(log2(max(gl.x * ga, 0.03)) + gk.x, -8.0, 8.0), saturate(gl.z - 0.6), min(s.o * on, 1.5));
    sh = gl.z;
  } else {
  sh = mix(0.5, 1.0, keyVis(p));
  //
  //
  let L = u.L.xyz; let nn = s.n; let conf = length(nn);
  var z = K_under() * (lit - 0.8) * 2.5 + K_form() * dot(nn, L);
  let rel = (p - u.C.xyz) / (u.C.w * 0.7);
  z += K_split() * clamp(dot(rel, L), -1.5, 1.5);
  z += (sh - 0.8) * K_key() + K_fwd() * pow(saturate(mu), 6.0) * lit;
  //
  var sheen = 0.0;
  if (conf > 0.05 && !(kind == 1u && sub > 0u)) {
    let ns = normalize(nn / conf - V * K_lean());
    let d = saturate(dot(ns, normalize(normalize(L - V * 0.6) - V)));
    sheen = (smoothstep(0.86, 0.97, d) + 0.35 * smoothstep(0.7, 0.93, d)) * smoothstep(0.08, 0.4, conf) * (0.5 + 0.5 * lit);
  }
  c = vec3f(clamp(z, -8.0, 8.0), sheen, min(s.o * on, 1.5));
  }
  var code = 0.0;
  if (kind == 0u) {
    o.a = vec4f(link(i, h.z, s.p, r0), size); o.b = vec4f(link(i, h.w, s.p, r0), s.age); o.d = vec4f(link(i, g.x, s.p, r0), 0.0);
  } else if (kind == 1u) {
    let gen = f32((h.z >> 4u) & 15u); let brk = f32((h.z >> 8u) & 1u);
    o.a = vec4f(r0, bitcast<f32>(h.w), bitcast<f32>(g.x), size); o.b = vec4f(gen, brk, s.left, s.age); o.d = vec4f(0, 0, 0, 1.0);
    code = f32(sub);
  } else if (kind >= 3u) {
    //
    o.a = vec4f(r0, bitcast<f32>(h.w), bitcast<f32>(g.x), size); o.b = vec4f(s.e, f32(h.z & 255u) / 255.0, s.left, s.age); o.d = vec4f(0, 0, 0, f32(kind));
    //
    let m = clamp(mu, -1.0, 1.0); let tl = -log(max(lit, 0.05));
    let p0 = mix(hg(m, 0.8), hg(m, -0.25), 0.2);
    var sc = p0 / (1.0 + p0 / 5.0) * 1.2 * exp(-tl); var oa = 0.5; var ob = 0.5; var oc = 0.5;
    for (var k = 0; k < 3; k++) { sc += oa * exp(-tl * ob) * hg(m, 0.8 * oc); oa *= 0.6; ob *= 0.5; oc *= 0.5; }
    c = vec3f(sc / 1.6 * sh, sh, 0.0);
    if (gOn) { let gl = gairAt(p); c = vec3f(gl.x, min(sh, 1.5), 0.0); }
  } else { o.a = vec4f(r0, 0, 0, size); o.b = vec4f(0, 0, 0, s.age); o.d = vec4f(0, 0, 0, f32(kind)); }

  o.p = vec4f(p, s.at.x); o.v = vec4f(s.v, s.at.y); o.c = vec4f(c, clump); o.e = vec4f(crowd, 1.0, lit, code + 0.4 * gone);
  if (kind < 2u) {
    let f = fcell(p);
    if (f.z > 1.0 && f.x >= 0.0 && f.y >= 0.0 && f.x < f32(FW) && f.y < f32(FH)) {
      let m = select(r0, u.vw.y, kind == 0u) * mix(s.at.x, a0, 0.6 * (1.0 - 0.7 * K_eTake()));
      atomicAdd(&FRONT[FW * FH + 4 + i32(f.x) + i32(f.y) * FW], u32(m * 256.0));
    }
  }
  if ((kind == 0u && s.at.x > 0.2 && crowd > 0.35 && clump > 0.3) || (kind == 1u && sub == 0u && s.at.x > 0.3 && crowd > 0.4)) {
    let f = fcell(p);
    if (f.z > 1.0 && f.x >= 1.0 && f.y >= 1.0 && f.x < f32(FW - 1) && f.y < f32(FH - 1)) {
      let code = 0xffffffu - min(u32(f.z * 64.0), 0xfffffeu); let c0 = i32(f.x) + i32(f.y) * FW;
      atomicMax(&FRONT[c0], code); atomicMax(&FRONT[c0 + 1], code); atomicMax(&FRONT[c0 - 1], code); atomicMax(&FRONT[c0 + FW], code); atomicMax(&FRONT[c0 - FW], code); }
  }
  OUT[i] = o;
}`;

export const WEIGHT =
  U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read_write> OUT: array<Nd>;
@group(1) @binding(2) var<storage, read_write> FRONT: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u.n.x) { return; }
  let P = OUT[i].p; if (P.w <= 0.0) { return; }
  let f = fcell(P.xyz); let q = vec2i(f.xy);
  var acc = 0.0; var ws = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let r = clamp(q + vec2i(x, y), vec2i(0), vec2i(FW - 1, FH - 1)); let b = atomicLoad(&FRONT[r.x + r.y * FW]);
    if (b > 0u) { let z0 = f32(0xffffffu - b) / 64.0; acc += max(exp(-max(f.z - z0 - 0.5, 0.0) / K_depthK()), 0.02); ws += 1.0; } } }
  let w = (acc + (9.0 - ws)) / 9.0;
  OUT[i].e.y = w;
  //
  if (f.z > 1.0) {
    let cm = 2.0 * f.z * frame.camRight.w / f32(FH);
    //
    let rad = clamp(3.0 / cm, 1.5, 4.0); let ri = i32(ceil(rad));
    var m = 0.0; var wsum = 0.0;
    for (var y = -ri; y <= ri; y++) { for (var x = -ri; x <= ri; x++) {
      let c0 = q + vec2i(x, y); let dd = length(vec2f(c0) + 0.5 - f.xy) / rad;
      if (dd >= 1.0) { continue; }
      let wk = 1.0 - dd * dd; let r = clamp(c0, vec2i(0), vec2i(FW - 1, FH - 1));
      m += wk * f32(atomicLoad(&FRONT[FW * FH + 4 + r.x + r.y * FW])); wsum += wk; } }
    //
    let own = select(OUT[i].a.x, u.vw.y, OUT[i].d.w < 0.5) * P.w * 256.0;
    let th = max(m - own, 0.0) / 256.0 / (max(wsum, 1.0) * cm * cm);
    OUT[i].e.x = mix(OUT[i].e.x, 1.0 - exp(-th / K_thick()), 0.8);
  }
  //
  if (i < u.n.y + u.n.z && ws > 4.0 && w > 0.3 && (i & 1u) == 0u) {
    let z = OUT[i].c.x; let o = FW * FH;
    atomicAdd(&FRONT[o], u32((z + 8.0) * 64.0)); atomicAdd(&FRONT[o + 1], u32(z * z * 16.0)); atomicAdd(&FRONT[o + 2], 1u);
  }
}`;

const TONEF = /* wgsl */ `
fn toneInv(d: f32) -> f32 { let x = clamp(d, 0.01, 0.97); return 0.362 * pow(x, 0.644) / pow(1.0 - x, 0.702); }
fn tone(z0: f32) -> f32 {
  let mid = K_mid();
  let z = z0 * select(1.0, 0.9, z0 > 0.0);
  let lim = select(log2(mid / K_floor()), log2(K_knee() / mid), z > 0.0);
  let x = abs(z) / lim;
  return toneInv(mid * exp2(sign(z) * lim * x / sqrt(1.0 + x * x)));
}
fn shade(z: f32) -> vec3f {
  var amb = ambientDiffuse(vec3f(0, 1, 0));
  if (lookOn()) { amb += lookSkyFill(vec3f(0, 1, 0)) * 0.5; }
  let tint = mix(vec3f(0.975, 1.0, 1.03), vec3f(1.015, 1.0, 0.985), saturate(z * 0.6 + 0.5));
  return mix(vec3f(1.0), amb / max(luminance(amb), 1e-4), K_hue()) * tint * tone(z);
}
`;

export const TONE =
  '\n// #include gilair\n' +
  U +
  TONEF +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read_write> OUT: array<Nd>;
@group(1) @binding(2) var<storage, read> FRONT: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u.n.x) { return; }
  let P = OUT[i].p; if (P.w <= 0.0) { return; }
  let n = OUT[i]; let p = P.xyz; let kind = u32(n.d.w + 0.5); let sub = u32(n.e.w + 0.5); let lit = n.e.z; let clump = n.c.w;
  var extra = 0.0; let gOn = gairLive();
  if (frame.flashPos.w > 0.0) { let fl = flashLight(p); extra += luminance(frame.flashColor.rgb) * (0.25 * min(fl.w, 4.0)) * INV_PI * (0.5 + 0.5 * lit); }
  if (frame.beamOrigin.w > 0.0) { for (var b = 0; b < 2; b++) { let bl = beamLight(b, p); if (bl.w > 0.0) { extra += luminance(frame.beamColor.rgb) * bl.w * INV_PI * 0.4 * (0.5 + 0.5 * lit); } } }
  if (kind >= 3u) {
    var zz = select(K_eDLit(), K_eLit(), kind == 4u) + (lit - 0.7) * 1.8 * select(1.0, K_eCon(), kind == 4u) + K_eGlow() * clamp(log2(max(n.c.x, 0.2)) + 0.8, -1.0, 2.0);
    if (gOn) { zz = select(K_eDLit() - 0.35, K_eLit() + 0.1, kind == 4u) + clamp(log2(max(n.c.x, 0.1)) * 1.3, -1.5, 1.5); }
    var cc = shade(zz) + extra;
    if (kind == 4u) { let fg = sceneFog(p); cc = cc * fg.a + fg.rgb; OUT[i].c = vec4f(cc, clump); return; }
    OUT[i].c = vec4f(clamp(zz, -2.5, 2.5) + 8.0, -0.8 * n.b.x, 0.0, clump); return;
  }
  if (kind == 2u) { let fg = sceneFog(p); OUT[i].c = vec4f((shade(select(0.0, clamp(n.c.x, -1.5, 1.5), gOn)) + extra) * fg.a + fg.rgb, clump); return; }
  let o = FW * FH; let cnt = f32(FRONT[o + 2]);
  let mean = f32(FRONT[o]) / 64.0 / max(cnt, 1.0) - 8.0;
  let sd = sqrt(max(f32(FRONT[o + 1]) / 16.0 / max(cnt, 1.0) - mean * mean, 0.0));
  let ad = smoothstep(20.0, 200.0, cnt);
  var z = n.c.x;
  if (!gOn) {
  z = (n.c.x - mix(0.6, mean, ad)) / mix(1.2, clamp(sd, 0.6, 3.0), ad);
  //
  z = 1.8 * tanh(z / 1.8);
  //
  if (kind == 1u && sub == 2u) { z = mix(z, 0.2 + 0.6 * z, 0.5); }
  if (kind == 1u && sub == 1u) { z = mix(z, 0.1 + 0.75 * z, 0.5); }
  }
  z += 1.5 * min(extra, 2.0);
  //
  var young = 0.0;
  if (kind == 0u) {
    let low = 1.0 - smoothstep(u.L.w, u.L.w + 7.0, p.y + (clump - 0.5) * 6.0);
    let up = smoothstep(-3.0, 4.0, n.v.y);
    young = saturate(low * up * smoothstep(0.7, 0.25, clump));
  }
  if (!gOn) {
  //
  z += K_lobeL() * (clump - 0.5) * 2.0;
  if (kind == 1u && sub == 0u) { z += K_lobeL() * (rnd3(i, 313u).x - 0.5) * 1.6; }
  }
  let shn = n.c.y * smoothstep(0.1, 0.4, n.e.x);
  //
  //
  OUT[i].c = vec4f(z + 8.0, select(young, -n.c.z, n.c.z > 0.01), shn, clump);
}`;

const D =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> N: array<Nd>;
fn gain(cl: f32) -> f32 { return max(mix(1.0, 0.15 + 1.9 * smoothstep(0.25, 0.85, cl), K_clump()), 0.05); }
fn quad(vi: u32) -> vec2f { return vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0; }
fn vz(p: vec3f) -> f32 { return dot(p - frame.camPos.xyz, frame.camFwd.xyz); }
fn pxm(z: f32) -> f32 { return 2.0 * z * frame.camRight.w * frame.resolution.w; }
fn sceneZ(fc: vec2f) -> f32 { return linearDepth(textureLoad(sceneDepthCopy, min(vec2i(fc * u.vw.x), vec2i(frame.resolution.xy) - 1), 0)); }
`;
const FS =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
`;

export const ACCUM =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f, @location(3) @interpolate(flat) m: vec4f, @location(4) @interpolate(flat) l: vec4f };
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let ch = u.n.w & 255u; let sc = (u.n.w >> 8u) & 255u; let nb = u32(u.X.y) * ch;
  let body = ii < nb;
  var i = u.r.w + ii / ch; var j = ii % ch;
  if (!body) { i = u.r.x + (ii - nb) / sc; j = (ii - nb) % sc; }
  let P = N[i].p; if (P.w <= 0.0) { return o; }
  let n = N[i];
  let sub = u32(n.e.w + 0.05);
  let gone = saturate((n.e.w - f32(sub)) / 0.4);
  if (!body && sub == 2u && j >= 2u) { return o; }
  let sg = min(sc, 12u); if (!body && sub == 1u && j >= sg) { return o; }
  let h = rnd3(i, j); let h2 = rnd3(i, j + 101u); let h3 = rnd3(i, j % 3u + 707u);
  let age = n.b.w; let crowd = n.e.x;
  var vel = n.v.xyz;
  let sp = length(vel); let dir = vel / max(sp, 0.1);
  let down = smoothstep(1.0, 8.0, -vel.y) * smoothstep(0.1, 0.6, -dir.y);
  let fs2 = K_fallS() * smoothstep(-1.0, 5.0, -vel.y) * smoothstep(0.6, 1.6, age);
  let g = gain(n.c.w) * mix(1.0, 0.35 + 1.2 * smoothstep(0.35, 0.7, n.c.w), fs2);
  let joined = smoothstep(0.1, 0.45, crowd);
  let pack = smoothstep(0.15, 0.8, crowd);
  let thinK = mix(1.0, mix(K_thin0(), 1.0, pack), K_thin());
  let worn = smoothstep(mix(0.35, 0.15, K_eTake()), mix(0.85, 0.7, K_eTake()), gone);
  let lv0 = fract(floor(n.c.w * 9.0) * 0.618 + 0.31);
  let lvar = mix(1.0, 0.3 + 1.15 * smoothstep(0.2, 0.95, mix(n.c.w, lv0, 0.45)), K_lobeV());
  let spl = K_spillK() * smoothstep(2.7, 3.4, u.tm.w) * smoothstep(u.L.w + 3.0, u.L.w - 2.0, n.p.y);
  let sw = K_swell() * smoothstep(0.1, 0.7, crowd) * (1.0 - 0.8 * worn) * (1.0 - 0.3 * fs2) * lvar * (1.0 - 0.8 * spl);
  let elo = K_elong() * (0.55 + 0.45 * smoothstep(2.0, 10.0, sp));
  let outw = normalize(n.p.xyz - u.C.xyz + vec3f(0.0, 10.0, 0.0));
  let sdir = normalize(mix(outw, dir, smoothstep(1.0, 7.0, sp)) * vec3f(0.7, 1.0, 0.7) + vec3f(0.0, 0.45, 0.0));
  let L = u.L.xyz;
  var p = n.p.xyz; var r: f32; var area: f32; var el = 1.0; var col = n.c.rgb; var style = 0.0; var stk = 1.0; var cap = 2.5; var shade = 0.0; var wgt = n.e.y; var haze = 0.0; var tl2 = 0.0; var rag = 1.0;
  let jit = (h + h2 - 1.0);
  let knot = (h3 - 0.5) * 2.0;
  let nearV = K_near() * smoothstep(5.0, 9.0, 1.0 / (pxm(max(vz(n.p.xyz), 1.0)) * u.vw.x));
  if (body) {
    let hs = n.a.w; let brk = n.v.w;
    let A = u.vw.y * mix(mix(10.0, 5.0, K_late()), mix(10.0, 12.0, K_late()), brk) * K_body() * g * n.p.w * mix(K_fray(), 1.0, joined) * mix(1.0, K_fallA(), down) * thinK;
    var l1 = n.a.xyz; var l2 = n.b.xyz;
    let pick = j % 3u; if (pick == 1u) { l1 = n.b.xyz; l2 = n.d.xyz; } if (pick == 2u) { l1 = n.d.xyz; l2 = n.a.xyz; }
    let loose = smoothstep(0.15, 0.9, brk) * K_tear();
    let R = hs * (0.8 + (0.8 + 0.4 * K_late() * min(age, 3.0)) * mix(max(loose, 0.6), loose, K_late()) * K_grow()) * K_spread() * mix(1.0, K_gather(), down) + sw * mix(1.0, 0.8, down);
    let w1 = h.x * 0.8; let w2 = h.y * (1.0 - w1) * 0.8;
    let fa = min(0.85, K_fillA() * mix(1.0, 1.25, down)) * mix(0.6, 1.0, joined) * mix(1.0, 0.75, nearV);
    if (j < 2u) {
      if (fa < 0.02) { return o; }
      let hk = rnd3(i, 555u + j).x;
      let keepF = mix(1.0, K_keep(), smoothstep(0.2, 1.6, sw));
      let kw = saturate((keepF - hk) * 8.0 + select(0.0, 8.0, keepF > 0.999));
      if (kw <= 0.0) { return o; }
      let seen = smoothstep(0.03, 0.12, n.e.y);
      if (seen <= 0.0) { return o; }
      var off = jit * R * 0.7;
      off = mix(off, off * 0.45 + sdir * dot(off, sdir) * 1.0, saturate(elo));
      p += (l1 * w1 + l2 * w2) * 0.7 + off;
      let vs = mix(0.6 + 0.8 * h.z, 0.45 + 1.3 * h.z * h.z, K_vary());
      r = max(hs * 1.0, R * 0.6) * K_fill() * vs * K_size() * (1.0 - 0.5 * worn);
      area = A * fa * 0.5 * seen * (1.0 - 0.5 * worn) * kw / max(keepF - 0.06 * (1.0 - step(0.999, keepF)), 0.05);
      el = 1.2 + mix(0.4, 1.1, K_vary()) * h2.x * h2.x + 0.3 * down + 1.5 * worn; tl2 = (h3.y - 0.5) * 1.6 * K_vary(); rag = mix(1.0, 0.6 + 1.0 * h3.z, K_vary()); style = 1.0; stk = 0.3; cap = mix(1.0, 4.0, joined) / sqrt(keepF); shade = 0.6 * joined; haze = 0.4 * (1.0 - joined);
      col.x += 1.5 * K_self() * 0.8 * dot(off, L) / max(R, 0.1);
      el += elo * (0.8 + 1.6 * h2.z) + 2.5 * spl; r *= (1.0 - 0.42 * saturate(elo)) * (1.0 - 0.4 * spl); tl2 *= 1.0 - 0.85 * saturate(elo);
      let fg = K_fing() * smoothstep(0.55, 0.8, fract(lv0 * 2.7 + 0.4)) * smoothstep(0.1, 0.6, age) * (1.0 - spl);
      let reach = h.z * h.z;
      p += sdir * fg * (reach * 5.0 - 1.5);
      el += fg * 1.5; r *= 1.0 - 0.5 * saturate(fg) * reach;
      area *= mix(1.0, 0.15 + 1.1 * smoothstep(0.45, 0.7, lv0), spl);
      p -= dir * spl * (h.x - 0.3) * 4.0;
    } else {
      var off = (knot * 0.9 + jit * 0.6) * R;
      off -= dir * dot(off, dir) * 0.4;
      p += l1 * w1 + l2 * w2 + off + dir * (h2.y - 0.5) * R * (1.0 + 1.5 * loose) * K_strand() * (1.0 + 0.5 * elo);
      r = min(hs, 0.5) * mix(0.4, 0.2, loose) * mix(0.35, 1.0, joined) * (0.5 + 1.3 * h.z * h.z) * K_size() * K_grain();
      area = A * (1.0 - fa * (1.0 - 0.5 * worn)) / f32(max(ch, 3u) - 2u) * (0.4 + 1.2 * h2.z);
      el = 1.1 + 0.3 * h.y + elo * 1.5; cap = mix(K_stray(), 2.5, joined); stk = mix(0.4, 0.8, joined) * (1.0 + elo);
      col.x += 1.5 * K_self() * 0.6 * dot(off, L) / max(R, 0.1);
    }
  } else if (sub == 0u) {
    let vol = n.a.x; let tot = age + n.a.z; let rem = n.p.w;
    let R = (n.a.w + 0.4 * sw) * K_csize() * pow(max(rem, 0.05), 0.33) * (1.0 + 0.35 * K_late() * (min(tot, 2.0) - 0.6));
    let pre = n.b.y * (1.0 - smoothstep(0.0, 0.3, n.b.z));
    let A = vol * rem * 16.0 * K_clumpA() * mix(1.0, K_fallA(), down) * thinK;
    let npc = max(4u, sc * 2u / 5u);
    let held = smoothstep(0.15, 0.45, crowd);
    let core = mix(0.8, 0.88, down) * mix(K_lone(), 1.0, held) * (1.0 - 0.6 * worn);
    let hc = rnd3(i, 977u); let hc2 = rnd3(i, 978u);
    let cax = normalize(hc2 * 2.0 - 1.0 + dir * 0.8 + vec3f(0.01, 0.0, 0.0));
    let elong = K_vary() * (0.2 + 1.6 * hc.x * hc.x);
    let fork = K_vary() * step(0.6, hc.y) * (0.5 + hc.z);
    let csz = mix(1.0, 0.75 + 0.5 * hc.z, K_vary()) * mix(1.0, 0.5 + 1.2 * hc.z * hc.z * hc.z * 1.3, K_lobeV());
    if (j < npc) {
      let lead = f32(j) / f32(npc - 1u); let many = 4.0 / f32(npc);
      var off = (jit * 1.0 + knot * 0.6) * R * (0.45 + 0.5 * lead) * (1.0 + 1.2 * pre) * mix(1.3, 1.0, many);
      off -= dir * ((lead * 1.1 - 0.3 + 0.4 * h.x) * R * K_tail() * mix(1.0, 0.4 + 1.4 * hc2.x, K_vary()));
      off += cax * R * (elong * (lead * 1.6 - 0.6) + fork * select(-0.7, 0.7, (j & 1u) == 0u));
      off = mix(off, sdir * dot(off, sdir) + (off - sdir * dot(off, sdir)) * 0.6, saturate(elo)); off -= sdir * elo * R * (lead * 2.2 - 0.5) * (0.5 + hc.x);
      p += off;
      r = R * csz * mix(0.95, 0.65, lead) * mix(0.75 + 0.5 * h.z, 0.5 + 1.1 * h.z * h.z, K_vary()) * mix(1.1, 1.0, held) * sqrt(many) * mix(1.0, 0.85, nearV);
      area = A * core * mix(0.34, 0.16, lead) * many;
      el = 1.1 + 0.3 * h2.x + 0.25 * down + 0.7 * elong + 1.2 * worn; tl2 = (hc2.y - 0.5) * 1.8 * K_vary(); rag = mix(1.0, 0.6 + 1.1 * hc.y, K_vary()); style = 1.0; stk = 0.3; cap = mix(0.9, 3.0, held); shade = held; haze = 0.6 * (1.0 - held);
      col.x += 1.5 * K_self() * dot(off, L) / max(R, 0.1);
      el += elo * (0.8 + 1.4 * hc.y) + 2.0 * spl; r *= (1.0 - 0.35 * saturate(elo)) * (1.0 - 0.35 * spl); tl2 *= 1.0 - 0.85 * saturate(elo);
      wgt *= 2.0;
    } else {
      let lag = h.x * h.x;
      var off = (knot * 0.6 + jit * 0.7) * R * (0.9 + 0.8 * lag + pre + 0.8 * (1.0 - held));
      off -= dir * dot(off, dir) * 0.5;
      p += off - dir * lag * R * (1.2 + 2.0 * min(tot, 1.5)) * (1.6 - 0.6 * joined) * K_tail();
      r = (0.03 + 0.07 * h.z * h.z * h.z) * K_gsize() * mix(0.8, 1.5, held);
      area = A * (1.0 - core) / f32(max(sc, 5u) - npc) * (0.4 + 1.2 * h2.z);
      el = 1.1 + 0.3 * h.y; cap = mix(K_stray(), 2.0, held); stk = mix(0.4, 0.8, held);
      col.x += 1.5 * K_self() * 0.7 * dot(off, L) / max(R, 0.1);
    }
  } else if (sub == 1u) {
    let vol = n.a.x; let spr = n.a.y * K_gopen();
    let A = vol * 20.0 * K_grainA() * n.p.w * mix(g, 1.0, 0.4) * mix(0.7, 1.0, joined) * thinK;
    let dv = (knot * 0.8 + jit * 0.8) * spr;
    let kd = 1.2 + 0.8 * h2.z;
    let e = (1.0 - exp(-kd * age)) / kd;
    let dfall = (mix(h2.x, h3.y, 0.6) - 0.5) * 2.0 * K_gdrop();
    let along = (mix(h.y, h3.x, 0.7) - 0.5) * 0.2 * K_strand();
    p += jit * n.a.w + dv * e + vel * along * min(age, 1.2) * 0.5 + vec3f(0, -dfall * max(age - e, 0.0), 0);
    vel += dv * exp(-kd * age) + vec3f(0, -dfall * (1.0 - exp(-kd * age)), 0);
    r = (0.03 + 0.08 * h.z * h.z * h.z) * K_gsize() * mix(0.85, 1.4, joined);
    area = A / f32(sg) * (0.4 + 1.2 * h2.z);
    el = 1.0 + 0.3 * h.y; cap = mix(K_stray(), 1.8, joined); stk = mix(0.4, 0.8, joined);
    let soft = 0.3 * (1.0 - joined);
    if (j < 3u) {
      r = mix(r, 0.5 + 0.4 * h.z + 0.2 * min(age, 2.0), 1.0 - joined);
      area = mix(area, A * soft / 3.0, 1.0 - joined);
      cap = mix(cap, 0.5, 1.0 - joined); haze = 1.0 - joined; el = 1.2 + 0.3 * down;
    } else { area *= 1.0 - soft; }
    let gl = step(0.97, fract(h.x * 7.31 + h2.y * 3.1));
    col.x += (h2.y - 0.5) * 0.4 + 1.5 * gl * K_glint() * n.e.z;
  } else {
    let vol = n.a.x;
    let A = vol * 20.0 * K_fineA() * n.p.w * mix(0.3, 1.0, joined) * thinK;
    let R = n.a.w * (1.0 + 0.6 * K_late() * min(age, 2.0)) * K_fsize();
    p += jit * R * 0.8;
    r = R * (0.8 + 0.4 * h.z);
    area = A * 0.5;
    el = 1.4 + 0.6 * h2.x; style = 2.0; stk = 0.5; cap = 0.4;
  }
  if (K_flare() > 0.0) {
    let lowF = 1.0 - smoothstep(u.L.w - 2.0, u.L.w + K_flareH(), n.p.y + (n.c.w - 0.5) * 6.0);
    var ex = n.p.xyz - u.C.xyz; ex.y = 0.0;
    let el2 = length(ex);
    let side = ex / max(el2, 4.0);
    let irr = 1.6 * smoothstep(0.25, 0.85, fract(n.c.w * 2.3 + 0.37));
    let push = K_flare() * lowF * irr * smoothstep(0.2, 1.4, age);
    p += side * push * min(el2 / 6.0, 1.3) + vec3f(jit.x, 0.0, jit.z) * push * 0.3;
    area *= 1.0 + 0.15 * push;
  }
  col.x += fs2 * ((n.c.w - 0.5) * 2.4 + (h3.z - 0.5) * 0.8);
  shade *= 1.0 + 0.6 * fs2;
  let z = vz(p); if (z < 1.0 || area <= 1e-5) { return o; }
  let pm = pxm(z) * u.vw.x;
  let rr = max(r, pm * K_minpx());
  let vd = normalize(p - frame.camPos.xyz);
  let tp = vel - vd * dot(vel, vd); let tl = length(tp);
  var ax = select(frame.camUp.xyz, tp / max(tl, 1e-4), tl > 0.3);
  let tp2 = sdir - vd * dot(sdir, vd);
  if (elo > 0.0 && length(tp2) > 0.1) { ax = normalize(tp2); }
  let an = ((h3.x - 0.5) * K_tilt() + (h2.x - 0.5) * 0.4) * (1.0 - 0.4 * down) * (1.0 - 0.7 * saturate(elo)) + tl2;
  ax = normalize(ax * cos(an) + cross(vd, ax) * sin(an));
  let sd = cross(vd, ax);
  stk *= mix(0.4, 1.0, smoothstep(0.1, 0.6, age));
  let streak = stk * tl * K_streak() * (0.4 + 1.2 * h2.y * h2.y) / 60.0 * mix(0.6, K_fallK(), down);
  let hl = rr * mix(1.0, el, max(saturate(tl / 6.0) * 0.8 + 0.2 * down, saturate(elo) * smoothstep(0.2, 0.6, length(tp2)))) + min(streak, 0.3 + 0.3 * down);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let tau = min(area / (1.6 * rr * hl), cap);
  o.q = vec4f(q, z, rr);
  o.c = vec4f(col, tau);
  let big = smoothstep(2.0, 5.0, rr / pm);
  o.e = vec4f(h.x * 7.0, h.y * 7.0 + age * 0.12, hl / rr * rag, K_erode() * big * (1.0 - 0.7 * haze));
  o.m = vec4f(wgt, n.c.w, style, select(haze * 0.4, 1.0, style == 2.0));
  o.l = vec4f(dot(L, sd), dot(L, ax), shade * K_self() * big, K_near() * max(nearV, smoothstep(12.0, 24.0, rr / pm)));
  return o;
}
@fragment fn fs(i: V) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = sceneZ(i.pos.xy);
  let vis = saturate((d - i.q.z + 0.2 + K_soft()) / (0.4 + i.q.w * 1.2));
  if (vis <= 0.0) { discard; }
  var f = (1.0 - r2) * (1.0 - r2) * 1.9;
  var c = i.c.rgb;
  let style = i.m.z;
  if (style > 0.5 && i.e.w > 0.01) {
    let tc = vec3f(i.q.x * 0.35 + i.e.x, i.q.y * 0.22 * min(i.e.z, 3.0) + i.e.y, i.e.x * 1.7);
    let nz = volNoise(tc);
    if (style < 1.5) {
      let head = 0.15 * i.q.y;
      var nz2 = vec4f(0.5); if (i.e.w > 0.6) { nz2 = volNoise(vec3f(i.q.x * 0.9 + i.e.y, i.q.y * 0.3 + i.e.x, 3.1)); }
      let e = (nz.r - 0.45) * 3.2 + (nz.g - 0.5) * 2.0 + (nz2.g - 0.5) * 1.6 + (0.5 - r2) * 2.0 + head;
      var hard = smoothstep(-0.1, mix(1.2, 0.5, K_crisp()), e) * (1.0 - r2 * r2);
      if (i.l.w > 0.01) {
        let nz3 = volNoise(vec3f(i.q.x * 2.2 + i.e.x, i.q.y * 1.3 * min(i.e.z, 2.5) + i.e.y, i.e.y));
        let fr = saturate(0.5 + (nz3.g - 0.5) * 3.5 + (nz3.b - 0.5) * 2.5 + (nz3.r - 0.5) * 1.5);
        hard = mix(hard, saturate((1.0 - r2) * 1.6 + (e - 0.5) * 0.4) * saturate(fr * 1.6 - r2 * 0.8) * 1.5, i.l.w);
        c.x += (fr - 0.5) * 0.6 * i.l.w;
      }
      f = mix(f, hard * 1.7, min(i.e.w, 1.0));
      let s = dot(i.q.xy, i.l.xy) + (nz.g - 0.5) * 0.8;
      c.x += 1.5 * i.l.z * s;
    } else {
      f *= mix(1.0, saturate((nz.r - 0.42) * 3.5 + (nz.g - 0.5) * 2.0 + (0.5 - r2)) * 1.8, min(i.e.w, 1.0));
    }
  } else if (style < 0.5) {
    f = mix(saturate((1.0 - r2) * 1.6) * 1.3, f, saturate(i.m.w * 1.7));
  }
  let w = f * i.c.w * vis;
  let k = w * i.m.x;
  return O(vec4f(c * k, k), vec4f(w, k * (i.q.z - u.vw.w) * 0.05, k * (c.x - 8.0) * 0.25, w * i.m.w));
}`;

export const DOWN =
  FS +
  /* wgsl */ `
@group(2) @binding(1) var tA: texture_2d<f32>;
@group(2) @binding(2) var tB: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let dim = ceil(frame.resolution.xy / 8.0); let uv = fc.xy / dim; let t = 2.0 / frame.resolution.xy;
  var a = 0.0; var b = vec4f(0.0);
  for (var j = 0; j < 4; j++) { let o = uv + (vec2f(f32(j & 1), f32(j >> 1)) * 2.0 - 1.0) * t; a += textureSampleLevel(tA, sampClamp, o, 0.0).w; b += textureSampleLevel(tB, sampClamp, o, 0.0); }
  return vec4f(3.0 * log(1.0 + b.x * 0.25 / 3.0), b.y * 0.25, b.z * 0.25, a * 0.25);
}`;
export const BLUR = (dx, dy) =>
  FS +
  /* wgsl */ `
@group(2) @binding(1) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let dim = vec2f(textureDimensions(src)); let uv = fc.xy / dim;
  let m2 = vec2f(1.0 / frame.camUp.w, 1.0) / (2.0 * max(u.vw.w, 10.0) * frame.camRight.w);
  let st = max(m2 * 0.6 * K_formR(), 1.0 / dim) * vec2f(${dx}.0, ${dy}.0);
  var a = vec4f(0.0); var ws = 0.0;
  for (var k = -4; k <= 4; k++) { let w = exp(-f32(k * k) / 8.0); a += textureSampleLevel(src, sampClamp, uv + st * f32(k), 0.0) * w; ws += w; }
  return a / ws;
}`;

export const METER =
  U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var tA: texture_2d<f32>;
@group(1) @binding(2) var tB: texture_2d<f32>;
@group(1) @binding(3) var<storage, read_write> OUTM: array<vec4f>;
var<workgroup> acc: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  let dim = vec2f(textureDimensions(tA));
  var s = vec4f(0.0);
  for (var k = 0u; k < 16u; k++) {
    let q = li * 16u + k; let g = vec2f(f32(q % 64u), f32(q / 64u));
    let c = vec2i((g + 0.5) / 64.0 * dim);
    let A = textureLoad(tA, c, 0); let B = textureLoad(tB, c, 0);
    if (A.w > 1e-4 && B.x > 0.3) { let z = A.x / A.w - 8.0; let w = 1.0 - exp(-B.x); s += vec4f(z * w, z * z * w, w, 0.0); }
  }
  acc[li] = s; workgroupBarrier();
  for (var h = 128u; h > 0u; h >>= 1u) { if (li < h) { acc[li] += acc[li + h]; } workgroupBarrier(); }
  if (li == 0u) { let t = acc[0]; let m = t.x / max(t.z, 1e-3); let sd = sqrt(max(t.y / max(t.z, 1e-3) - m * m, 0.0));
    let ad = K_adapt() * smoothstep(10.0, 80.0, t.z);
    OUTM[0] = vec4f(m * ad, mix(1.0, clamp(sd, 0.4, 2.0), ad), t.z, 0.0); }
}`;

export const COMP =
  FS +
  __GAIR +
  TONEF +
  /* wgsl */ `
@group(2) @binding(1) var tA: texture_2d<f32>;
@group(2) @binding(2) var tB: texture_2d<f32>;
@group(2) @binding(3) var tM: texture_2d<f32>;
@group(2) @binding(4) var tW: texture_2d<f32>;
@group(2) @binding(5) var<storage, read> MET: array<vec4f>;
@group(2) @binding(7) var tE: texture_2d<f32>;
@group(2) @binding(8) var tF: texture_2d<f32>;
fn bmOpen(tau: f32, st: f32, rm: f32, g0: f32, outer: f32) -> f32 {
  let g = clamp(g0, 0.0, 2.0); let h = min(g, 1.0); let e = h * (1.6 - 0.6 * h);
  let th = mix(-1.5, 0.8, e) + 0.6 * max(g - 1.0, 0.0) + 0.6 * outer;
  let kp = smoothstep(th - 0.9, th + 1.0, st + 0.5 * rm);
  let rt = mix(1.8, 0.7, smoothstep(0.1, 0.9, g)) + 0.5 * outer + 0.6 * max(g - 1.1, 0.0);
  let kr = smoothstep(rt - 0.5, rt + 0.7, rm + 0.4 * st);
  let body = (1.0 - exp(-tau)) * mix(0.6, 1.15, smoothstep(0.4, 3.5, tau));
  let ts = body * 1.6 * mix(0.25 * (1.0 - 0.6 * saturate(g - 1.0)), 1.0, kp) + 1.6 * kr * tau / 3.0;
  let w = smoothstep(-0.15, 0.55, g0); let tb = min(tau, 3.2);
  return select(tb * exp(w * log((min(tb, ts) + 0.15) / (tb + 0.15))), tau, w <= 0.0);
}
fn bmCover(tau: f32, cap: f32) -> f32 {
  let a = 1.0 - exp(-tau); let k = cap * 0.6;
  return select(k + (cap - k) * (1.0 - exp(-(a - k) / (cap - k))), a, a < k);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.resolution.zw;
  let B = textureSampleLevel(tB, sampClamp, uv, 0.0);
  let M = textureSampleLevel(tM, sampClamp, uv, 0.0);
  var E = vec4f(0.0);
  if (K_ending() > 0.0) { E = textureSampleLevel(tE, sampClamp, uv, 0.0); }
  if (B.x < 0.003 && M.w < 0.002 && E.w < 0.002) { discard; }
  var col = vec3f(0.0); var al = 0.0;
  if (B.x >= 0.003) {
    let A = textureSampleLevel(tA, sampClamp, uv, 0.0);
    let fine = min(B.w, B.x); let tau = B.x - fine; let iw = 1.0 / max(A.w, 1e-6);
    let S = A.rgb * iw;
    let Wd = textureSampleLevel(tW, sampClamp, uv, 0.0); let biw = 1.0 / max(Wd.w, 1e-5);
    let det = clamp((B.z * iw - Wd.z * biw) * 4.0, -2.0, 2.0);
    let cut = K_cut();
    let inside = smoothstep(0.2, 1.2, Wd.x / cut);
    let softA = 1.0 - exp(-tau);
    let dz = max(u.vw.w + B.y * iw * 20.0, 1.0);
    let ndc = (uv * 2.0 - 1.0) * vec2f(1.0, -1.0);
    let wp = frame.camPos.xyz + (frame.camFwd.xyz + (frame.camRight.xyz * ndc.x * frame.camUp.w + frame.camUp.xyz * ndc.y) * frame.camRight.w) * dz;
    let ray = frame.camFwd.xyz + (frame.camRight.xyz * ndc.x * frame.camUp.w + frame.camUp.xyz * ndc.y) * frame.camRight.w;
    let pp = frame.camPos.xyz + ray * max(u.vw.w, 10.0) - u.C.xyz;
    let rs = vec3f(0.13, mix(0.085, 0.05, saturate(K_rip2())), 0.13) / K_coreS();
    let wn = volNoise(pp * rs * 0.45 + 0.21);
    let rp = pp * rs + (vec3f(wn.a, wn.r, wn.g) - 0.5) * 0.25;
    let rn = volNoise(rp);
    let rip = (det * 0.6 + (rn.r - 0.5) * 1.6 + (rn.g - 0.5) * 1.2) * K_rip();
    var tt = tau * exp2(clamp(rip, -1.5, 1.5) * (1.0 - smoothstep(0.8, 2.5, Wd.x / cut)));
    var tearK = 0.0; var tearV = 0.0;
    if (K_rip2() > 0.0) {
      let sx = dot(pp, frame.camRight.xyz); let sy = pp.y + 16.0;
      let ang = atan2(sx, max(sy, 2.0)); let rad = length(vec2f(sx, max(sy, 2.0)));
      let tq = vec3f(ang * 16.0, rad * 0.3, 3.0 + u.tm.w * 0.8) * K_ripS() + (vec3f(wn.g, wn.a, wn.r) - 0.5) * 0.12;
      let t1 = volNoise(tq + 0.43); let t2 = volNoise(tq * vec3f(2.7, 1.8, 1.0) + 0.17); let t0 = volNoise(tq * vec3f(0.4, 0.7, 1.0) + 0.71);
      let tr = (t0.a - 0.5) * 5.0 + (t1.a - 0.5) * 5.0 + (t1.g - 0.5) * 3.5 + (t2.g - 0.5) * 3.0 + (t2.a - 0.5) * 2.5;
      tearK = saturate(K_rip2()) * (1.0 - smoothstep(K_ripD() * 0.5, K_ripD(), Wd.x / cut));
      tearV = tr;
      let tb = min(tt, cut * 3.0);
      tt = mix(tt, tb * exp2(clamp(tr * K_rip2() - 0.5 * K_rip2(), -5.0, 2.0)), tearK);
    }
    let opn = max(-S.y, 0.0) * K_eOpen();
    var ow = 0.0;
    if (opn > 0.01) {
      let on1 = volNoise(pp * vec3f(0.03, 0.02, 0.03) + (vec3f(wn.a, wn.g, wn.r) - 0.5) * 0.3 + 0.61);
      let on2 = volNoise(pp * vec3f(0.016, 0.012, 0.016) + 0.13);
      tt = bmOpen(tt, (on1.a - 0.5) * 6.0 + (on1.g - 0.5) * 3.0, (on2.a - 0.5) * 7.0, opn, 1.0 - smoothstep(1.0, 3.0, Wd.x / cut));
      ow = smoothstep(0.0, 0.8, opn);
    }
    let hardA = smoothstep(cut * mix(0.3, 0.55, K_dense()), cut * mix(2.0, 1.1, K_dense()), tt);
    al = mix(softA, max(hardA, softA * mix(0.75, 0.45, K_dense())), K_curve() * mix(inside, 1.0, 0.6 * K_dense()));
    al = mix(al, max(hardA, (1.0 - exp(-tt)) * 0.3), tearK * 0.85);
    al = mix(al, 1.0 - exp(-tt * 1.2), ow * 0.8);
    let wide = 3.0 * (exp(min(Wd.x, 6.0) / 3.0) - 1.0);
    let edge = (1.0 - smoothstep(0.15, 0.7, Wd.x / cut)) * K_halo();
    al = mix(al, mix(softA * 0.7, 1.0 - exp(-wide * 1.3), 0.5), edge);
    let vl = mix(max(K_veil(), 0.05), 0.85, saturate(K_ending()));
    let fa = vl * (1.0 - exp(-fine / vl));
    al = 1.0 - (1.0 - al) * (1.0 - fa);
    let met = MET[0]; let gOn = gairLive();
    var z0 = 0.0; var loc = 0.0; var z = 0.0; var d = 0.0; var bump = 0.0; var cells = 0.0; var rn2 = rn;
    if (gOn) {
      z0 = S.x - 8.0; loc = det;
      let gsc = 1.5 * K_con() / met.y; loc = det * K_con() / met.y; z0 = (z0 - 0.85 * met.x) * gsc;
      z = 1.8 * tanh(clamp(z0 - loc, -3.0, 3.0) / 1.8) + K_bias() + gairK2().z;
      let gk = gairK2().x;
      let gv = normalize(ray);
      z += log2(gairFront(wp - gv * 1.5, gv)) * smoothstep(0.5, 3.0, tau);
      let gm3 = vec2f(1.0 / frame.camUp.w, 1.0) / (2.0 * max(u.vw.w, 10.0) * frame.camRight.w) * 1.6;
      let gL = normalize(gairKey() + vec3f(0.0, 0.5, 0.0));
      let gl2 = normalize(vec2f(dot(gL, frame.camRight.xyz), -dot(gL, frame.camUp.xyz)) + vec2f(0.0, -0.01));
      let gcore = smoothstep(0.4, 1.6, Wd.x / cut);
      let gBa = textureSampleLevel(tB, sampClamp, uv + gl2 * gm3, 0.0); let gAa = textureSampleLevel(tA, sampClamp, uv + gl2 * gm3, 0.0).w;
      let gBb = textureSampleLevel(tB, sampClamp, uv - gl2 * gm3, 0.0); let gAb = textureSampleLevel(tA, sampClamp, uv - gl2 * gm3, 0.0).w;
      let gza = select(B.y * iw, gBa.y / max(gAa, 1e-5), gAa > 0.05) * 20.0; let gzb = select(B.y * iw, gBb.y / max(gAb, 1e-5), gAb > 0.05) * 20.0;
      bump = clamp((gza - gzb) * 0.35, -1.5, 1.5);
      let glo = gL * 0.9 * K_coreS() * rs;
      let grq = volNoise(rp + glo);
      cells = (rn.g - grq.g) * 4.0 + (rn.r - grq.r) * 3.0;
      rn2 = volNoise(rp * 2.3 + 0.37);
      d = tanh((loc * 1.6 + 0.3 * clamp(3.0 * log(1.0 + tau / 3.0) - Wd.x, -1.5, 1.5)) / 1.2) * 0.7 * smoothstep(0.2, 1.2, Wd.x / cut);
      d += gcore * (0.6 * bump + 0.85 * (clamp(cells, -1.5, 1.5) * 0.7 + (rn.g - 0.5) * 1.2 + (rn2.g - 0.5) * 1.0));
      z += gk * 1.5 * tanh(d / 1.5);
    } else {
    z0 = (S.x - 8.0 - met.x) / met.y * K_con();
    loc = det / met.y * K_con();
    z = K_broad() * tanh(clamp(z0 - loc, -2.5, 2.5) / K_broad()) + K_bias();
    let inShade = smoothstep(0.4, -0.8, z);
    d = K_froth() * tanh((loc * 1.6 + 0.3 * clamp(3.0 * log(1.0 + tau / 3.0) - Wd.x, -1.5, 1.5)) / 1.2) * 0.8 * smoothstep(0.2, 1.2, Wd.x / cut);
    let m3 = vec2f(1.0 / frame.camUp.w, 1.0) / (2.0 * max(u.vw.w, 10.0) * frame.camRight.w) * 1.8;
    let l2 = normalize(vec2f(dot(u.L.xyz, frame.camRight.xyz), -dot(u.L.xyz, frame.camUp.xyz)) + vec2f(0.0, -0.3));
    let rel = textureSampleLevel(tW, sampClamp, uv - l2 * m3, 0.0).x - textureSampleLevel(tW, sampClamp, uv + l2 * m3, 0.0).x;
    d += K_relief() * clamp(rel, -1.5, 1.5);
    let core = smoothstep(0.4, 1.6, Wd.x / cut);
    let m4 = m3 * 0.9;
    let Ba = textureSampleLevel(tB, sampClamp, uv + l2 * m4, 0.0); let Aa = textureSampleLevel(tA, sampClamp, uv + l2 * m4, 0.0);
    let Bb = textureSampleLevel(tB, sampClamp, uv - l2 * m4, 0.0); let Ab = textureSampleLevel(tA, sampClamp, uv - l2 * m4, 0.0);
    let za = select(B.y * iw, Ba.y / max(Aa.w, 1e-5), Aa.w > 0.05) * 20.0; let zb = select(B.y * iw, Bb.y / max(Ab.w, 1e-5), Ab.w > 0.05) * 20.0;
    bump = clamp((za - zb) * 0.35, -1.5, 1.5);
    let lo3 = vec3f(frame.camRight.xyz * l2.x - frame.camUp.xyz * l2.y) * 0.9 * K_coreS() * rs;
    let rq = volNoise(rp + lo3);
    cells = (rn.g - rq.g) * 4.0 + (rn.r - rq.r) * 3.0;
    rn2 = volNoise(rp * 2.3 + 0.37);
    let rq2 = volNoise(rp * 2.3 + 0.37 + lo3 * 1.2);
    let cells2 = (rn2.g - rq2.g) * 4.0;
    let gaps = smoothstep(0.45, 0.3, rn.g * 0.7 + rn2.b * 0.3);
    d += core * (K_bump() * bump + K_core() * (clamp(cells, -1.5, 1.5) * 0.7 + clamp(cells2, -1.0, 1.0) * 0.35 + (rn.g - 0.5) * 1.4 + (rn2.g - 0.5) * 1.0 - gaps * 0.4));
    d += inShade * core * K_core() * 0.6 * (clamp(cells, -0.6, 1.5) + 0.4 + (rn2.g - 0.5) * 1.5);
    d += min(K_rip2(), 1.5) * 0.3 * clamp(tearV, -1.5, 1.5) * core;
    z += 1.5 * tanh(d * mix(1.0, K_shadeK(), inShade) / 1.5);
    }
    var c = shade(z);
    let gl = saturate(max(S.y, 0.0) * K_tint()) * smoothstep(0.3, 1.2, Wd.x / cut);
    let glass = saturate(gl * (0.75 + 0.8 * (rn.g - 0.5) * 2.0 - 0.6 * det));
    c = mix(c, c * K_root() * vec3f(0.62, 0.95, 0.92), glass);
    var sp2 = 0.0;
    if (gOn) {
      let gbrk = smoothstep(0.4, 0.62, rn2.g * 0.5 + rn2.b * 0.5 + det * 0.4);
      c += vec3f(1.0, 1.0, 0.98) * toneInv(0.7) * (K_sheen() + 0.5 * K_gloss()) * smoothstep(0.2, 0.8, S.z + 0.3 * d) * mix(0.15, 1.3, gbrk) * (1.0 + 1.5 * glass);
    }
    if (!gOn) {
    let m2 = vec2f(1.0 / frame.camUp.w, 1.0) / (2.0 * max(u.vw.w, 10.0) * frame.camRight.w) * 2.5;
    let gx = textureSampleLevel(tW, sampClamp, uv + vec2f(m2.x, 0.0), 0.0).x - textureSampleLevel(tW, sampClamp, uv - vec2f(m2.x, 0.0), 0.0).x;
    let gy = textureSampleLevel(tW, sampClamp, uv - vec2f(0.0, m2.y), 0.0).x - textureSampleLevel(tW, sampClamp, uv + vec2f(0.0, m2.y), 0.0).x;
    let ns = normalize(vec3f(-gx, -gy, 1.4) + vec3f(det * 0.6 + (rn.g - 0.5) * 1.5, (rn.r - 0.5) * 1.5 + cells * 0.3, 0.0));
    let lv = vec3f(dot(u.L.xyz, frame.camRight.xyz), dot(u.L.xyz, frame.camUp.xyz), -dot(u.L.xyz, frame.camFwd.xyz));
    let hv = normalize(normalize(lv + vec3f(0.0, 0.0, 0.6)) + vec3f(0.0, 0.0, 1.0));
    sp2 = smoothstep(0.86, 0.98, dot(ns, hv)) * smoothstep(0.5, 1.6, Wd.x / cut);
    let brk2 = smoothstep(0.4, 0.62, rn2.g * 0.5 + rn2.b * 0.5 + det * 0.4);
    let spec = (K_sheen() * smoothstep(0.35, 0.9, S.z + 0.3 * d) + K_gloss() * sp2) * mix(0.15, 1.3, brk2) * (1.0 + 1.5 * glass);
    c += vec3f(1.0, 1.0, 0.98) * toneInv(0.7) * spec;
    }
    let fg = sceneFog(wp); c = c * fg.a + fg.rgb;
    if (K_debug() > 0.5 && K_debug() < 1.5) { c = vec3f(tau * 0.25, Wd.x * 0.25, fine * 0.5); }
    if (K_debug() > 1.5 && K_debug() < 2.5) { c = vec3f(S.z, sp2, glass); }
    if (K_debug() > 4.5 && K_debug() < 5.5) { c = vec3f(0.3 + 0.15 * z0); } else if (K_debug() > 3.5) { c = vec3f(0.3 + 0.3 * loc); } else if (K_debug() > 2.5 && K_debug() < 3.5) { c = vec3f(0.5 + 0.3 * bump, 0.5 + 0.3 * cells, rn.g); }
    col = c * al;
  }
  if (M.w >= 0.002) {
    let ma = 0.3 * (1.0 - exp(-M.w / 0.3)); let mc = M.rgb / M.w;
    let fr = 0.3;
    col = mc * ma * fr + col * (1.0 - ma * fr) + mc * ma * (1.0 - fr) * (1.0 - al);
    al = 1.0 - (1.0 - al) * (1.0 - ma);
  }
  if (E.w >= 0.002) {
    let F = textureSampleLevel(tF, sampClamp, uv, 0.0).xy / E.w;
    let age = saturate(F.x); let ez = max(u.vw.w + F.y * 20.0, 5.0);
    let ndc = (uv * 2.0 - 1.0) * vec2f(1.0, -1.0);
    let ray = frame.camFwd.xyz + (frame.camRight.xyz * ndc.x * frame.camUp.w + frame.camUp.xyz * ndc.y) * frame.camRight.w;
    let wd = vec2f(u.W.x, u.W.y);
    let wp = frame.camPos.xyz + ray * mix(max(u.vw.w, 10.0), ez, 0.5);
    let q = vec3f(dot(wp.xz, wd) - u.W.z * u.tm.w, wp.y + 1.2 * u.tm.w, dot(wp.xz, vec2f(-wd.y, wd.x)));
    let sq = vec3f(q.x / (mix(1.2, 2.0, age) * (1.0 + 0.6 * K_eLong())), q.y * 1.3, q.z * 0.8) / 30.0;
    let w1 = volNoise(sq * 0.6 + 0.17);
    let n1 = volNoise(sq + (vec3f(w1.a, w1.g, w1.r) - 0.5) * 0.7 * K_eWarp());
    let n2 = volNoise(sq * 2.3 + (vec3f(n1.a, w1.g, n1.g) - 0.5) * 0.6 * K_eWarp() + 0.4);
    let nz = ((n1.a - 0.5) * 5.0 + (n1.g - 0.5) * 3.5) * 0.8 + ((n2.g - 0.5) * 4.5 + (n2.a - 0.5) * 3.5) * 0.5 * (1.0 - 0.4 * age);
    let d = E.w / 2.0;
    let edge = 1.0 - smoothstep(0.3, 2.5, d);
    var v = max(d * exp(clamp(nz * K_eWisp() * (0.7 + 0.4 * edge), -2.2, 1.3)) - K_eCut() * (0.6 + 0.8 * age), 0.0);
    let rem = smoothstep(0.38, 0.62, volNoise(vec3f(q.x / 90.0, q.y / 56.0, q.z / 120.0) + 0.71).a);
    v *= mix(1.0, mix(0.25, 1.5, rem), saturate(K_eGap() * (0.6 + 0.8 * age)));
    let tau = 2.0 * 1.5 * v / (1.0 + K_eSoft() * v);
    let m3 = vec2f(1.0 / frame.camUp.w, 1.0) / (2.0 * max(u.vw.w, 10.0) * frame.camRight.w);
    let l2 = normalize(vec2f(dot(u.L.xyz, frame.camRight.xyz), -dot(u.L.xyz, frame.camUp.xyz)) + vec2f(0.0, -0.3));
    var eo = 1.0;
    if (!gairLive()) { let occ = textureSampleLevel(tE, sampClamp, uv + l2 * m3 * 3.0, 0.0).w + textureSampleLevel(tE, sampClamp, uv + l2 * m3 * 7.0, 0.0).w; eo = mix(1.25, 0.7, 1.0 - exp(-occ * 0.5)); }
    let ec = E.rgb / E.w * eo * (1.0 + 0.12 * clamp(nz, -1.5, 1.5));
    let lowC = mix(1.0, smoothstep(u.L.w - 3.0, u.L.w + 5.0, wp.y + nz * 1.5), K_eLow());
    let ea2 = bmCover(tau * lowC, K_eCap());
    if (K_debug() > 5.5) { return vec4f(E.w * 0.5, tau * 0.5, 0.0, 1.0); }
    let fr = K_eFront();
    col = ec * ea2 * fr + col * (1.0 - ea2 * fr) + ec * ea2 * (1.0 - fr) * (1.0 - al);
    al = 1.0 - (1.0 - al) * (1.0 - ea2);
  }
  return vec4f(col, al);
}`;
export const MIST =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let i = u.n.y + u.n.z + ii; if (i >= u.r.z) { return o; }
  let n = N[i]; if (n.p.w <= 0.0) { return o; }
  let z = vz(n.p.xyz); if (z < 2.0) { return o; }
  let h = rnd3(i, 5u);
  let r = n.a.w * (1.4 + 1.2 * min(n.b.w, 4.0)) * K_msize();
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(n.p.xyz + frame.camRight.xyz * q.x * r * 1.5 + frame.camUp.xyz * q.y * r * 0.8, 1.0);
  o.q = vec4f(q, z, r);
  o.c = vec4f(n.c.rgb * 0.9, min(0.3 * K_mist() * n.p.w / (r * r), 0.2));
  o.e = vec4f(h * 9.0, n.b.w);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = linearDepth(textureLoad(sceneDepthCopy, min(vec2i(i.pos.xy) * 4, vec2i(frame.resolution.xy) - 1), 0));
  let vis = saturate((d - i.q.z + i.q.w * 0.5) / (i.q.w * 1.5));
  let nz = volNoise(vec3f(i.q.xy * vec2f(0.25, 0.4) + i.e.xy, i.e.z + i.e.w * 0.05));
  let f = (1.0 - r2) * (1.0 - r2) * saturate(0.3 + 2.0 * nz.r * nz.g * 1.6);
  let w = f * i.c.w * vis;
  return vec4f(i.c.rgb * w, w);
}`;

export const DROPS =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f };
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let nc = u.q.w; let i = u.q.y + ii / nc; let j = ii % nc;
  let P = N[i].p; if (P.w <= 0.0) { return o; }
  let n = N[i];
  let h = rnd3(i, j + 31u); let h2 = rnd3(i, j + 211u); let h3 = rnd3(i, j % 3u + 517u);
  let st = n.b.x; let heavy = n.b.y; let age = n.b.w; let ts = n.a.z;
  let vol = n.a.x * P.w * K_ending();
  var vel = n.v.xyz; let sp = length(vel); let dir = vel / max(sp, 0.1);
  let jit = h + h2 - 1.0; let knot = h3 * 2.0 - 1.0;
  let ta = max(age - ts, 0.0);
  let e = (1.0 - exp(-1.5 * ta)) / 1.5;
  let dv = (knot * 0.6 + jit * 1.1) * n.a.y * 1.8;
  let fall = (mix(h2.x, h3.y, 0.5) - 0.5) * 7.0;
  let lag = (h.x - 0.3) * (0.10 + 0.12 * h3.x);
  var p = P.xyz + jit * n.a.w * 0.5 - vel * lag + dv * e + vec3f(0.0, -fall * ta, 0.0);
  vel += dv * exp(-1.5 * ta) * st + vec3f(0.0, -fall * st, 0.0);
  var r: f32; var area: f32; var soft: f32; var len = 0.0; var cap = 1.5;
  let A = vol * 20.0 * mix(0.6, 1.4, n.c.w);
  let thinD = 1.0 / (1.0 + 3.0 * ta * ta);
  if (j < 3u) {
    let w = 1.0 - st;
    if (w < 0.02) { return o; }
    p = P.xyz + (knot * 0.8) * n.a.w * 0.7 - vel * (h.x * 0.08);
    r = (0.12 + 0.14 * h.z) * (0.6 + 0.4 * w);
    len = (0.5 + 1.0 * h2.y) * (0.6 + 0.8 * saturate(age / max(ts, 0.05)));
    area = A * 0.9 * K_eStrand() * w / 3.0; soft = 0.3; cap = 1.8;
  } else if (j < 5u) {
    if (st < 0.02) { return o; }
    p = P.xyz + (knot * 0.6 + jit * 0.4) * (n.a.w + n.a.y * e * 1.5);
    r = 0.8 + 0.6 * h.z + 1.2 * e * n.a.y;
    len = r * (0.8 + 1.2 * heavy) + 1.5 * min(ta, 1.0);
    area = A * 0.3 * K_eDrop() * st * 0.5 * thinD; soft = 1.0; cap = 0.25;
  } else {
    if (st < 0.02) { return o; }
    r = 0.012 + 0.03 * h.z * h.z * (0.5 + heavy);
    len = 0.03 + 0.10 * h2.y * h2.y * heavy;
    area = A * 0.6 * K_eDrop() * st * thinD / f32(nc - 5u) * (0.3 + 1.4 * h2.z); soft = 0.7; cap = 0.6;
  }
  let z = vz(p); if (z < 1.0 || area <= 1e-6) { return o; }
  let pm = pxm(z) * u.vw.x;
  let rr = max(r, pm * 0.6);
  let vd = normalize(p - frame.camPos.xyz);
  let tp = vel - vd * dot(vel, vd); let tl = length(tp);
  var ax = select(frame.camUp.xyz, tp / max(tl, 1e-4), tl > 0.3);
  let an = (h3.z - 0.5) * 0.7 + (h2.x - 0.5) * 0.5;
  ax = normalize(ax * cos(an) + cross(vd, ax) * sin(an));
  let sd = cross(vd, ax);
  let hl = rr + len * saturate(tl / 8.0 + 0.2);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  o.q = vec4f(q, z, rr);
  o.c = vec4f(n.c.rgb + vec3f((h2.y - 0.5) * 0.5, 0.0, 0.0), min(area / (1.6 * rr * hl), cap));
  o.e = vec4f(soft, select(0.0, 1.0, j < 5u && j >= 3u), h.x * 9.0, max(n.e.y, 0.3) * select(0.5, 1.0, j < 3u));
  return o;
}
@fragment fn fs(i: V) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = sceneZ(i.pos.xy);
  let vis = saturate((d - i.q.z + 0.5) / (0.4 + i.q.w * 1.2));
  if (vis <= 0.0) { discard; }
  var f = (1.0 - r2) * (1.0 - r2) * 1.9;
  if (i.e.y > 0.5) { let nz = volNoise(vec3f(i.q.x * 0.5 + i.e.z, i.q.y * 0.2, i.e.z)); f *= saturate(0.2 + 1.8 * nz.g); }
  let w = f * i.c.w * vis; let k = w * i.e.w;
  return O(vec4f(i.c.rgb * k, k), vec4f(w, k * (i.q.z - u.vw.w) * 0.05, k * (i.c.x - 8.0) * 0.25, w * i.e.x));
}`;

export const HAZE =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) f: vec2f };
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let nc = 2u; let i = u.q.z + ii / nc; let j = ii % nc;
  let P = N[i].p; if (P.w <= 0.0) { return o; }
  let n = N[i];
  let h = rnd3(i, j + 71u); let h2 = rnd3(i, j + 171u);
  let age = n.b.x * 4.0; let life = n.v.w;
  let wd = vec3f(u.W.x, 0.0, u.W.y);
  let R = (n.a.w + n.a.y * (mix(1.1, 0.7, K_eWide()) * age + mix(1.0, 1.5, K_eWide()) * sqrt(age))) * K_eSize();
  let p = P.xyz + (h + h2 - 1.0) * R * vec3f(0.9, 0.6 * K_eTall(), 0.9) + wd * (h2.x - 0.3) * R * (0.4 + 0.6 * age) * (1.0 + K_eLong());
  let z = vz(p); if (z < 2.0) { return o; }
  let r = R * (0.85 + 0.4 * h.z);
  let vd = normalize(p - frame.camPos.xyz);
  let vel = n.v.xyz + wd * 2.0 - vec3f(0.0, 1.0 + 2.0 * h.x, 0.0);
  let tp = vel - vd * dot(vel, vd); let tl = length(tp);
  var ax = select(frame.camRight.xyz, tp / max(tl, 1e-4), tl > 0.2);
  let an = (h.y - 0.5) * 0.9;
  ax = normalize(ax * cos(an) + cross(vd, ax) * sin(an));
  let sd = cross(vd, ax);
  let hl = r * mix(1.2, 1.9, smoothstep(0.0, 0.5, life)) * (0.85 + 0.3 * h2.y) * (1.0 + K_eLong() * smoothstep(0.0, 0.8, age));
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(p + sd * q.x * r * K_eTall() + ax * q.y * hl, 1.0);
  o.q = vec4f(q, z, r);
  let A = n.a.x * u.X.x * 1.3 * K_eMist() * K_ending() * P.w * mix(0.5, 1.5, n.c.w) / f32(nc);
  o.c = vec4f(n.c.rgb, min(A / (1.6 * r * hl), 1.5));
  o.f = vec2f(life, (z - u.vw.w) * 0.05);
  return o;
}
@fragment fn fs(i: V) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let d = linearDepth(textureLoad(sceneDepthCopy, min(vec2i(i.pos.xy * u.W.w), vec2i(frame.resolution.xy) - 1), 0));
  let vis = saturate((d - i.q.z + i.q.w * 0.5) / (i.q.w * 1.5));
  let w = (1.0 - r2) * (1.0 - r2) * 1.9 * i.c.w * vis;
  return O(vec4f(i.c.rgb * w, w), vec4f(i.f * w, 0.0, w));
}`;
