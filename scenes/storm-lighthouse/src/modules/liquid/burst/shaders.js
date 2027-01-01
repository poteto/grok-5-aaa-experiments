import { GAIR_WGSL as __GAIR } from '../../../gil/air/slot.js';
export const KNOBS = [
  'body',
  'spray',
  'mist',
  'bright',
  'amb',
  'key',
  'skyPow',
  'floor',
  'thru',
  'fwd',
  'relief',
  'gloss',
  'size',
  'stretch',
  'streak',
  'spread',
  'children',
  'schild',
  'clump',
  'depthK',
  'knee',
  'sat',
  'tint',
  'erode',
  'msize',
  'ssize',
  'sheet',
  'ao',
  'debug',
  'runClear',
  'tear',
  'spill',
  'puff',
  'puffA',
  'range',
  'fallK',
  'grain',
  'soft2',
  'dark',
  'fillK',
  'form',
  'coreK',
  'rim',
  'crisp',
  'expand',
  'finger',
  'sbody',
  'shade',
  'fallS',
  'rootY',
  'sfall',
  'x1',
  'lone',
  'fray',
  'tilt',
  'coh',
  'mcap',
  'mtex',
  'mbright',
  'fallA',
  'xgain',
  'stray',
  'mwind',
  'wide',
  'pour',
  'pourS',
  'pourL',
  'fallG',
  'thin',
  'rag',
  'bristle',
  'hold',
  'merge',
  'tumble',
  'fuse',
  'edge',
  'even',
  'churn',
  'late',
  'mottle',
  'disperse',
  'dispT',
  'mstretch',
  'mglow',
  'driz',
  'drizS',
  'join',
  'mistOff',
  'lump',
  'lumpS',
  'billow',
  'bloom',
  'part',
  'flat',
  'tall',
  'veil',
  'apart',
  'apartL',
  'runOn',
  'lowLift',
  'halo',
  'tieDown',
  'torn2',
  'under',
  'lean',
  'leanS',
  'wisp',
  'armK',
];
const U = /* wgsl */ `
struct Uni { lo: vec4f, tm: vec4f, vw: vec4f, n: vec4u, k: array<vec4f, ${KNOBS.length / 4}> };
${KNOBS.map((k, i) => `fn K_${k}() -> f32 { return u.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Nd { p: vec4f, v: vec4f, c: vec4f, a: vec4f, b: vec4f, d: vec4f };
fn rnd3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 911u))) / 4294967295.0; }
fn pack3(c: f32, x: f32, r: f32) -> f32 { return ((round(saturate(r) * 15.0) * 64.0 + round(saturate(c) * 63.0)) * 64.0 + round(saturate(x) * 63.0)) / 131072.0; }
fn info(n: Nd) -> vec4f {
  if (n.d.w > 0.5) { return vec4f(n.a.xyz, n.d.z); }
  let q = round(n.d.w * 131072.0); let r = floor(q / 4096.0); let c = floor((q - r * 4096.0) / 64.0);
  return vec4f(c / 63.0, (q - r * 4096.0 - c * 64.0) / 63.0, 0.0, r / 15.0);
}
fn runOf(n: Nd) -> vec2f {
  if (n.d.w > 0.5) { return n.b.yz; }
  let q = round(n.a.w); let s = floor(q / 64.0); return vec2f((q - s * 64.0) / 63.0, s / 63.0);
}
`;

export const EVAL =
  '\n// #include gilair\n' +
  U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> H: array<vec4u>;
@group(1) @binding(2) var<storage, read> KEY: array<vec4u>;
@group(1) @binding(3) var<storage, read_write> OUT: array<Nd>;
fn kpos(w: vec4u) -> vec3f { return u.lo.xyz + vec3f(f32(w.x & 4095u), f32((w.x >> 12u) & 4095u), f32((w.x >> 24u) | ((w.y & 15u) << 8u))) * u.lo.w; }
fn kext(w: vec4u) -> vec3f { return vec3f(f32(w.z & 255u) / 63.0, f32((w.z >> 8u) & 255u) / 63.0, f32((w.z >> 16u) & 255u) / 15.0); }
fn katt(w: vec4u) -> vec4f { return vec4f(f32((w.y >> 4u) & 31u) / 31.0, f32((w.y >> 9u) & 31u) / 31.0, f32((w.y >> 14u) & 63u) / 63.0, f32((w.y >> 20u) & 63u) / 63.0); }
struct S { p: vec3f, v: vec3f, at: vec4f, ok: f32, age: f32, ex: vec3f, dp: f32, ho: f32, run: vec2f };
fn krun(w: vec4u) -> vec2f { return vec2f(f32((w.w >> 8u) & 255u) / 31.0, f32((w.w >> 16u) & 255u) / 15.0); }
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
  s.at = mix(katt(A), katt(B), f); s.ok = 1.0; s.age = x * u.tm.y; s.ex = mix(kext(A), kext(B), f); s.dp = mix(f32(A.z >> 24u), f32(B.z >> 24u), f) / 31.0; s.ho = mix(f32(A.w & 255u), f32(B.w & 255u), f) / 31.0; s.run = mix(krun(A), krun(B), f);
  return s;
}
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5); }
fn keyVis(p: vec3f) -> f32 {
  let c = frame.keyShadowMat * vec4f(p + vec3f(0, 0.5, 0), 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || c.z <= 0.0 || c.z >= 1.0) { return sunGate(p); }
  var s = textureSampleCompareLevel(keyShadowMap, sampShadow, uv, c.z + 0.0015);
  if (lookOn()) { s *= lookKeyPool(p); }
  return mix(0.2, 1.0, s) * sunGate(p) * step(0.5, frame.keyDir.w);
}
fn link(i: u32, j: u32, p: vec3f, r0: f32) -> vec3f {
  if (i == j) { return vec3f(0.0); }
  let s = evalT(j); if (s.ok == 0.0) { return vec3f(0.0); }
  var d = s.p - p; let l = length(d);
  //
  let lim = r0 * (3.0 + 3.0 * K_stretch());
  let keep = 1.0 - smoothstep(lim * 0.6, lim * 1.6, l);
  return d * min(1.0, lim / max(l, 1e-3)) * keep;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= u.n.x) { return; }
  var o: Nd;
  let s = evalT(i);
  if (s.ok == 0.0 || s.at.x < 0.01) { OUT[i] = o; return; }
  let h = H[i * 2u]; let g = H[i * 2u + 1u];
  let kind = h.y >> 24u; let clump = bitcast<f32>(g.y); let size = select(bitcast<f32>(g.z), u.tm.z, kind == 0u); let r0 = bitcast<f32>(g.w);
  var p = s.p;
  //
  let open = saturate(s.ex.x * 8.0 / 6.0);
  //
  if (kind == 0u) {
    var cd = unpack4x8unorm(g.z).xyz * 2.0 - 1.0;
    let low = 1.0 - smoothstep(18.0, 34.0, p.y);
    if (cd.x < 0.0) { cd.x *= mix(0.3, 1.0, low); }
    if (cd.x > 0.0) { cd.x *= 0.8; }
    let free0 = 1.0 - max(s.ex.z, s.run.x * saturate(K_runClear()));
    p += cd * vec3f(1.2, mix(0.6, 0.4, low) * K_tall(), 0.8) * (open * 2.2 * K_coh() * mix(0.7, 1.1, low) * free0);
    //
    p.x += (1.0 - low) * open * 2.5 * K_lean() * free0;
  }
  //
  if (u.vw.z > 0.5) { let up = p.y - seamSolvedHeight(p.xz); p.y += (seamPlace(p).y - p.y) * (1.0 - smoothstep(0.5, 5.0, up)); }
  let V = normalize(p - frame.camPos.xyz);
  let sky = s.at.z; let key = s.at.w;
  var amb = ambientDiffuse(vec3f(0, 1, 0));
  if (lookOn()) { amb += lookSkyFill(vec3f(0, 1, 0)) * 0.5; }
  //
  var c: vec3f; var sh = 1.0; let mu = dot(V, frame.keyDir.xyz);
  let gOn = gairLive();
  if (gOn) {
    //
    c = gairSpray(p, amb, luminance(amb) * K_amb() * 1.6);
  } else {
  //
  let lift = K_lowLift() * (1.0 - smoothstep(8.0, 22.0, p.y));
  let occ = K_floor() + (1.0 - K_floor()) * pow(max(sky, (0.3 + 0.4 * clump) * lift), K_skyPow());
  c = amb * occ * K_amb();
  
  sh = keyVis(p);
  let kk = max(key, (0.25 + 0.4 * clump) * lift);
  let ms = mix(0.1, 1.0, kk * kk);
  let ph = min(phaseHG(mu, 0.5), 0.8);
  c += frame.keyColor.rgb * sh * (ms * 0.08 + ph * key * key * 0.25 * K_fwd()) * K_key();
  }
  if (frame.flashPos.w > 0.0) { let fl = flashLight(p); c += frame.flashColor.rgb * (0.25 * min(fl.w, 4.0)) * INV_PI * (0.3 + 0.7 * sky); }
  if (frame.beamOrigin.w > 0.0) { for (var b = 0; b < 2; b++) { let bl = beamLight(b, p); if (bl.w > 0.0) { c += frame.beamColor.rgb * bl.w * INV_PI * 0.4 * (0.3 + 0.7 * sky); } } }
  c = mix(vec3f(luminance(c)), c, K_sat());
  //
  let root = select(0.0, (1.0 - smoothstep(K_rootY(), K_rootY() + 7.0, p.y)) * (1.0 - smoothstep(0.15, 0.6, s.at.y)) * (1.0 - s.ex.z), kind == 0u);
  c *= mix(vec3f(1.0), vec3f(0.7, 0.92, 0.86), root * K_tint()) * mix(1.0, K_dark(), root);
  if (!gOn) { c *= mix(vec3f(0.95, 0.98, 1.0), vec3f(1.0), saturate(sky * 1.2)); }
  c *= K_bright();
  let l = luminance(c); let kn = K_knee(); if (l > kn) { c *= (kn + (l - kn) / (1.0 + (l - kn) / kn)) / l; }
  //
  //
  if (kind == 2u && gOn) {
    let ga = gairAt(p);
    let mc = gairSpray(p, amb, luminance(amb) * K_amb() * 1.6 * 0.9) + frame.keyColor.rgb * ga.z * 0.03 * gairPhase(dot(V, gairKey()), 0.8) * K_key();
    let mn = mix(vec3f(luminance(mc)), mc, K_sat()) * K_bright();
    c = mix(c, mn / (1.0 + luminance(mn) / (2.0 * kn)), 0.7 * K_mglow());
  } else if (kind == 2u) {
    let tauL = (1.0 - key) * 3.0;
    let p0 = mix(hg(mu, 0.8), hg(mu, -0.25), 0.2);
    var sc = p0 / (1.0 + p0 / 5.0) * 1.2 * exp(-tauL); var oa = 0.5; var ob = 0.5; var oc = 0.5;
    for (var o3 = 0; o3 < 3; o3++) { sc += oa * exp(-tauL * ob) * hg(mu, 0.8 * oc); oa *= 0.6; ob *= 0.5; oc *= 0.5; }
    let mc = (amb * K_amb() * (0.45 + 0.45 * sky) + frame.keyColor.rgb * sh * 0.05 * min(sc, 3.0) * K_key()) * K_bright();
    let mn = mix(vec3f(luminance(mc)), mc, K_sat());
    c = mix(c, mn / (1.0 + luminance(mn) / (2.0 * kn)), 0.7 * K_mglow());
  }
  let fg = sceneFog(p); c = c * fg.a + fg.rgb;
  var a = s.at.x * u.vw.w;
  //
  let wq = g.z >> 24u;
  if (kind == 0u && wq > 0u) { a *= f32(wq) / 64.0; }
  //
  let on = saturate(K_disperse());
  a *= 1.0 - s.ho * on;
  if (kind == 1u && h.z == 3u) { a *= on; }
  //
  if (kind == 2u && K_mist() <= 0.0) { a = 0.0; }
  //
  if (kind == 0u) { a *= mix(K_fillK(), 1.0, max(smoothstep(0.1, 0.6, s.at.y), s.ex.z)); }

  //
  let clr = saturate(s.run.x * K_runClear()); let spill = select(s.run.y, 0.0, K_spill() <= 0.0);
  if (clr > 0.98 && spill < 0.03) { a = 0.0; }
  //
  if (K_runOn() < 1.0 && kind < 2u) { a *= 1.0 - (1.0 - saturate(K_runOn())) * saturate(max(s.run.x, s.ex.z * 2.0)); }
  if (kind == 0u) {
    o.a = vec4f(link(i, h.z, s.p, r0), round(clr * 63.0) + 64.0 * round(spill * 63.0)); o.b = vec4f(link(i, h.w, s.p, r0), s.dp); o.d = vec4f(link(i, g.x, s.p, r0), pack3(s.ex.y, open, s.ex.z));
  } else { o.a = vec4f(s.ex.y, open, f32(min(h.z, 3u)), size); o.b = vec4f(s.dp, clr, spill, s.age); o.d = vec4f(key, r0, s.ex.z, f32(kind)); }
  o.p = vec4f(p, a); o.v = vec4f(s.v, s.at.y); o.c = vec4f(c, clump);
  OUT[i] = o;
}`;

const D =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> N: array<Nd>;
fn gain(cl: f32) -> f32 { return mix(1.0, 0.4 + 1.3 * smoothstep(0.2, 0.85, cl), K_clump()); }
fn quad(vi: u32) -> vec2f { return vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0; }
fn vz(p: vec3f) -> f32 { return dot(p - frame.camPos.xyz, frame.camFwd.xyz); }
fn pxm(z: f32) -> f32 { return 2.0 * z * frame.camRight.w * frame.resolution.w; }
//
//
fn partKeep(st: f32, rm: f32, g0: f32, outer: f32) -> f32 {
  let g = clamp(g0, 0.0, 2.0); let h = min(g, 1.0); let e = h * (1.6 - 0.6 * h);
  let th = mix(-1.5, 0.8, e) + 0.6 * max(g - 1.0, 0.0) + 0.6 * outer;
  let kp = smoothstep(th - 0.9, th + 1.0, st + 0.5 * rm);
  let rt = mix(1.8, 0.7, smoothstep(0.1, 0.9, g)) + 0.5 * outer;
  let kr = smoothstep(rt - 0.5, rt + 0.7, rm + 0.4 * st);
  let tau = 2.0;
  let ts = (1.0 - exp(-tau)) * 0.9 * 1.6 * mix(0.25 * (1.0 - 0.6 * saturate(g - 1.0)), 1.0, kp) + 1.6 * kr * tau / 3.0;
  let w = smoothstep(-0.15, 0.55, g0);
  return exp(w * log((min(tau, ts) + 0.15) / (tau + 0.15)));
}
`;

export const FRONT =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let n = N[ii]; if (n.p.w * gain(n.c.w) < 0.35) { return o; }
  let z = vz(n.p.xyz); if (z < 1.0) { return o; }
  let I = info(n);
  let dpF = select(n.b.x, n.b.w * K_dispT(), n.d.w < 0.5) * K_disperse();
  let keep = smoothstep(K_lone(), K_lone() + 0.2, I.x) * (1.0 - max(I.w, runOf(n).x)) * (1.0 - smoothstep(0.4, 0.9, dpF));
  if (keep < 0.1) { return o; }
  let r = max(select(u.tm.z * (2.0 + 2.5 * n.v.w) * K_soft2(), 1.0, n.d.w > 0.5) * K_size(), pxm(z) * 2.0) * (0.4 + 0.6 * keep);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(n.p.xyz + (frame.camRight.xyz * q.x + frame.camUp.xyz * q.y) * r, 1.0);
  o.q = vec4f(q, z + (1.0 - keep) * 2.0, r); return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 > 1.0) { discard; }
  let z = i.q.z - sqrt(1.0 - r2) * i.q.w;
  return vec4f(max(u.vw.x - z, 0.01), 0, 0, 0);
}`;

const FS =
  U +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
`;
export const BLUR = (dx, dy) =>
  FS +
  /* wgsl */ `
@group(2) @binding(1) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let lim = vec2i(textureDimensions(src)) - 1;
  var c = textureLoad(src, ip, 0).x;
  let px = 4.0 * max(u.vw.x - 60.0, 20.0) * frame.camRight.w * frame.resolution.w;
  let st = clamp(0.4 * K_soft2() / px, 0.7, 6.0);
  if (c <= 0.0) { for (var k = -3; k <= 3; k++) { c = max(c, textureLoad(src, clamp(ip + vec2i(round(vec2f(${dx}.0, ${dy}.0) * f32(k) * st * 1.5)), vec2i(0), lim), 0).x); } if (c <= 0.0) { return vec4f(0.0); } }
  var acc = 0.0; var ws = 0.0;
  for (var k = -6; k <= 6; k++) {
    let s = textureLoad(src, clamp(ip + vec2i(round(vec2f(${dx}.0, ${dy}.0) * f32(k) * st)), vec2i(0), lim), 0).x;
    if (s <= 0.0) { continue; }
    let dz = (s - c) / 5.0; let w = exp(-f32(k * k) / 18.0 - dz * dz); acc += s * w; ws += w;
  }
  return vec4f(acc / max(ws, 1e-4), 0, 0, 0);
}`;

export const ACCUM =
  D +
  /* wgsl */ `
@group(2) @binding(2) var front: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f };
struct O { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let ch = u.n.w & 255u; let sc = u.n.w >> 8u; let nb = u.n.y * ch;
  let body = ii < nb;
  let i = select(u.n.y + (ii - nb) / sc, ii / ch, body); let j = select((ii - nb) % sc, ii % ch, body);
  if (N[i].p.w <= 0.0) { return o; }
  let n = N[i];
  let h = rnd3(i, j); let h2 = rnd3(i, j + 101u); let h3 = rnd3(i, j % 3u + 707u);
  let brk = n.v.w; let age = n.b.w;
  let driz = !body && n.a.z > 2.5;
  let dp0 = select(n.b.x, n.b.w, body) * (0.4 + 0.6 * K_disperse()) * step(0.001, K_disperse());
  let dp = select(saturate(select(dp0 * (0.4 + 0.4 * n.a.z), dp0 * K_dispT(), body)), 0.0, driz);
  let strand = smoothstep(0.05, 0.3, dp) * (1.0 - smoothstep(0.4, 0.75, dp));
  let fine = smoothstep(0.3, 0.9, dp);
  let sp = length(n.v.xyz);
  var p = n.p.xyz; var r: f32; var area: f32; var ax3 = n.v.xyz; var el = 1.0; var sheet = 0.0; var col = n.c.rgb;
  let jit = (h + h2 - 1.0);
  let down = smoothstep(-1.0, 7.0, -n.v.y);
  let dirv = n.v.xyz / max(sp, 0.5);
  var stK = 1.0; var cap = 2.5;
  let I = info(n); let open = I.y * K_xgain(); let cls = I.z;
  let past = max(smoothstep(2.0, 8.0, -n.v.y), smoothstep(0.1, 0.7, select(n.b.x, n.b.w, body)));
  let apart = select(saturate(smoothstep(1.0, 0.55, I.x) * past * saturate(I.y * 3.0 - 1.1) * K_apart()), 0.0, driz);
  let knob = select(saturate(smoothstep(24.0, 31.0, n.p.y) * smoothstep(0.9, 0.4, I.x) * saturate(I.y * 2.5 - 1.0) * (1.0 - apart) * K_tieDown()), 0.0, driz);
  let g = mix(gain(n.c.w), min(gain(n.c.w), 1.0), max(apart, knob * 0.8));
  let RN = runOf(n); let h5 = rnd3(i, j + 909u);
  let settled = !driz && RN.x > h5.x * 0.96 + 0.02;
  if (settled && RN.y < 0.03) { return o; }
  let joined = smoothstep(0.08, 0.4, I.x);
  let curtain = 0.3 + 0.7 * smoothstep(0.08, 0.45, I.x);
  let rimE = 1.0 - smoothstep(0.4, 0.95, I.x);
  let lobe = mix(1.0, 0.45 + 1.3 * smoothstep(0.25, 0.8, n.c.w), K_rag() * saturate(open * 1.6) * mix(0.6, 1.0, rimE) * (1.0 - 0.2 * down * K_merge()) * (1.0 - max(apart, knob * 0.7)));
  let rip = min(K_rag() * K_edge() * max(rimE, 0.8 * smoothstep(20.0, 30.0, n.p.y) * K_torn2()) * saturate(open * 2.0) * (1.0 - 0.3 * down * K_merge()) * (1.0 - 0.7 * apart), 1.0);
  let mg = down * K_merge() * (1.0 - fine) * joined;
  let even = mix(1.0, mix(1.4, 0.9, smoothstep(0.1, 1.0, I.x)), K_even() * smoothstep(0.05, 0.3, I.x));
  let held = even * mix(mix(K_fray(), 0.4, down), 1.0, joined) * mix(1.0, K_fallA() * (1.0 + K_fallG() * curtain * saturate(open * 1.5)), down * (1.0 - 0.7 * fine) * (1.0 - 0.4 * apart)) * lobe;
  let rise = (1.0 - down) * (1.0 - 0.35 * joined);
  let bk = mix(1.0, K_bristle(), rise) * (1.0 - 0.7 * K_tumble() * down);
  var torn = 0.0;
  let pour = I.w;
  let thin = select(smoothstep(0.5, 0.85, I.x) * K_thin(), 0.0, driz || settled);
  let odd = (j & 1u) == 1u && j > 1u;
  let keepG = select(1.0 + thin, 1.0 - thin, odd);
  if (keepG < 0.02) { return o; }
  let wd = mix(1.2, mix(1.0, K_wide(), 1.0 - smoothstep(18.0, 32.0, n.p.y)), smoothstep(0.2, 0.8, I.y));
  let aniso = vec3f(wd, K_flat() * 1.25 / sqrt(wd), mix(1.0, wd, 0.5));
  let halo = mix(K_halo(), 1.0, smoothstep(0.1, 0.45, I.x));
  let bl = (1.0 + K_bloom() * saturate(open * 1.4)) * mix(0.6, 1.0, halo);
  let young = (1.0 - smoothstep(0.3, 0.65, I.y)) * smoothstep(3.0, 9.0, n.v.y) * K_join();
  let trail = -vec3f(n.v.x * 0.8, min(n.v.y, 20.0), n.v.z * 0.6) * (0.25 * young * h2.x);
  if (driz) {
    let cq = (n.p.xyz - vec3f(5.0, -6.0, 1.8) * u.tm.w) / vec3f(22.0, 70.0, 22.0);
    let cn = volNoise(cq);
    let cur = clamp(1.0 + (cn.a - 0.5) * 5.0 + (cn.g - 0.5) * 2.0, 0.1, 2.2);
    let A = n.d.y * 40.0 * K_driz() * max(K_disperse(), 1.0) * K_spray() * n.p.w * (0.5 + n.c.w) * cur;
    let grow_ = n.a.w * (1.0 + 1.8 * min(age, 2.5)) * K_drizS();
    let h4 = rnd3(i, j + 505u);
    p += ((h + h2 + h4 - 1.5) * vec3f(1.6, 1.6, 1.6)) * grow_ - n.v.xyz * (h4.y - 0.3) * 0.15;
    if (j == 0u) {
      r = min(1.2 + 0.8 * grow_, 3.5); area = A * 0.4 * K_veil(); cap = 0.08; stK = 0.0; torn = 1.0; el = 1.4;
    } else {
      r = 0.04 + 0.06 * h.z * h.z; area = A * 0.6 / f32(max(sc, 2u) - 1u) * (0.5 + h2.z); cap = 0.35; stK = 0.4;
    }
  } else if (settled) {
    let vol = select(n.d.y, u.vw.y, body);
    let nc = f32(select(sc, ch, body));
    let A = vol * 14.0 * K_spill() * n.p.w * RN.y * mix(1.0, g, 0.5);
    var off = ((h3 - 0.5) * 1.2 + jit * 0.25) * K_pourS(); off -= dirv * dot(off, dirv);
    p += off + dirv * (h.x - 0.4) * (0.5 + min(sp, 14.0) * 0.12) * K_pourL() + vec3f(0, 0.2, 0);
    ax3 = n.v.xyz;
    r = (0.05 + 0.12 * h.z * h.z) * K_pourS();
    area = A / nc * (0.2 + 2.0 * h3.y * h3.y) * (0.5 + h2.z);
    el = 1.6 + 1.6 * h.y; stK = 1.0; cap = 0.55;
    col *= 0.85 + 0.2 * h3.z;
  } else if (pour > h2.z * 0.9 + 0.05) {
    let vol = select(n.d.y, u.vw.y, body);
    let nc = f32(select(sc, ch, body));
    let A = vol * 60.0 * K_pour() * n.p.w * mix(1.0, g, 0.8) * smoothstep(0.15, 0.5, -dirv.y);
    var off = ((h3 - 0.5) * 1.4 + jit * 0.7) * 1.2 * K_pourS(); off -= dirv * dot(off, dirv);
    p += off + dirv * (h.x - 0.3) * (0.6 + min(sp, 12.0) * 0.15) * K_pourL() + vec3f(0, 0.3, 0);
    ax3 = n.v.xyz;
    if (j < 2u) { r = (0.5 + 0.4 * h.z) * K_pourS(); area = A * 0.15; el = 1.4; stK = 0.4; torn = 1.0; cap = 0.6; }
    else { r = (0.06 + 0.16 * h.z * h.z) * K_pourS(); area = A * 0.7 / max(nc - 2.0, 1.0) * (0.3 + 1.4 * h2.z) * keepG; el = 1.3 + 1.0 * h.y; stK = 0.8; cap = 0.8; }
    col *= (0.92 + 0.12 * h3.z) * mix(1.0, 0.8 + 0.3 * n.c.w, K_range());
  } else if (body) {
    let hs = u.tm.z;
    let vol = u.vw.y;
    let A = vol * mix(5.0, 16.0, brk) * K_body() * g * n.p.w * held * (1.0 + 0.8 * open) * mix(1.0, 0.2 + 1.3 * smoothstep(0.35, 0.75, n.c.w), rip * (1.0 - 0.6 * knob));
    var l1 = n.a.xyz; var l2 = n.b.xyz;
    let pick = j % 3u; if (pick == 1u) { l1 = n.b.xyz; l2 = n.d.xyz; } if (pick == 2u) { l1 = n.d.xyz; l2 = n.a.xyz; }
    let cutL = (1.0 - 0.7 * rip) * (1.0 - 0.6 * down);
    l1 *= cutL * min(1.0, 2.5 / max(length(l1), 1e-3)); l2 *= cutL * min(1.0, 2.5 / max(length(l2), 1e-3));
    let ll = length(l1);
    let loose = smoothstep(0.15, 0.9, brk) * K_tear();
    let R = min(hs, 0.45) * (0.9 + (0.8 + 3.2 * open) * max(loose, open) * K_expand()) * K_spread() * bl;
    let w1 = h.x * 0.8; let w2 = h.y * (1.0 - w1) * 0.8;
    let core = 1.0 - smoothstep(0.3, 0.8 + 0.3 * K_hold(), brk);
    let tie = 1.0 + 0.5 * K_hold() * joined;
    let along = (h2.y - 0.5) * 2.0 * (0.04 * bk + K_fallS() * down * (1.0 + 1.5 * (1.0 - smoothstep(0.3, 0.8, I.x)))) * (0.3 + loose) * (0.4 + 1.2 * h3.y);
    let fv = mix(n.v.xyz, vec3f(n.v.x * 0.5, min(n.v.y, -4.0), n.v.z * 0.5), down * 0.7 * (1.0 - K_tumble()));
    let solid = smoothstep(0.2, 0.7, I.x);
    let fa = min(K_puffA() * mix(mix(0.5, 0.15, down), 1.0, solid) * (1.0 + 0.2 * mg) * (1.0 - 0.6 * rip), 0.8) * (1.0 - 0.85 * fine) * (1.0 - 0.3 * strand);
    p += trail;
    if (j < 2u) {
      p += (l1 * w1 + l2 * w2) * 0.6 * tie + jit * R * 0.6 * aniso + fv * along * 0.6;
      r = max(min(hs, 0.45) * 1.3, min(R * 0.8 * (1.0 + 0.2 * mg), 1.8 + 0.3 * mg * solid)) * (1.0 - 0.3 * rip) * K_puff() * (0.7 + 0.6 * h.z) * K_size();
      area = A * fa / 2.0;
      cap = mix(mix(1.0, 0.35, down), 1.2, solid);
      sheet = core * K_sheet();
      ax3 = select(fv, l1, ll > hs && down < 0.3); el = 1.2 + min(ll / hs * 0.25, 0.8) * core * bk + 0.8 * down * (1.0 - 0.7 * K_tumble());
      stK = 0.5; torn = 1.0;
    } else {
      let sub = (h3 - 0.5) * 2.0;
      let Rg = mix(R, min(R, 2.2 + 2.4 * joined), 1.0 - 0.5 * K_halo());
      let off = (sub * 0.8 + jit * 0.5) * Rg * aniso;
      let par_ = dirv * dot(off, dirv);
      p += (l1 * w1 + l2 * w2) * tie + ((off - par_) * mix(1.0, mix(1.0, 0.7, bk), loose * rise) + par_ * (1.0 + K_finger() * loose * bk)) * (1.0 + 0.2 * rip) + fv * along * (1.0 + 0.5 * rip);
      ax3 = fv;
      r = min(hs, 0.45) * mix(0.6, 0.3, loose) * (0.6 + 1.0 * h.z * h.z) * K_size() * K_grain() * mix(K_stray(), 1.0, joined) * (1.0 + 0.3 * mg * solid);
      area = A * (1.0 - fa) / f32(max(ch, 3u) - 2u) * (0.5 + 1.0 * h2.z) * keepG * mix(1.0, 0.2 + 1.8 * h3.y * h3.y * 1.5, rise);
      cap = mix(0.12, 1.5, joined);
      if (ll > hs && loose < 0.5) { ax3 = mix(dirv, l1 / ll, 0.5); }
      sheet = 0.3 * core;
    }
    col *= (1.0 + (h3.z - 0.5) * 0.1 * K_churn()) * mix(1.0, 0.62 + 0.7 * n.c.w, K_range());
  } else {
    let vol = n.d.y;
    let spr = n.a.w * (0.7 + 4.0 * open * mix(0.3, 1.0, saturate(age * 3.0))) * K_spread() * K_expand() * bl * (1.0 + 0.2 * mg);
    let off = ((h3 - 0.5) * 1.4 + jit * 0.9) * min(spr, 4.4) * vec3f(mix(1.0, aniso.x, 0.8), aniso.y * 1.1, aniso.z);
    let par_ = dirv * dot(off, dirv);
    let fv = mix(n.v.xyz, vec3f(n.v.x * 0.5, min(n.v.y, -4.0), n.v.z * 0.5), down * 0.7 * (1.0 - K_tumble())); ax3 = fv;
    p += (off - par_) + par_ * (1.0 + K_finger() * bk) + fv * (h.x - 0.5) * (0.06 * bk + K_sfall() * down) * (0.4 + 1.2 * h3.y);
    let A = vol * (18.0 + 7.0 * cls) * K_spray() * n.p.w * mix(1.0, g, 0.5) * held * mix(1.0, 0.4 + 1.1 * smoothstep(0.3, 0.75, n.c.w), rip * 0.7 * K_torn2());
    let solid = smoothstep(0.15, 0.55, I.x);
    let fa = min(K_sbody() * (1.4 - 0.4 * cls) * mix(mix(0.3, 0.15, down), 1.0, solid) * (1.0 + 0.5 * down + 0.6 * mg), 0.85) * (1.0 - 0.9 * fine) * (1.0 - 0.3 * strand);
    p += trail * 0.6;
    if (j == 0u) {
      r = (0.3 + 0.9 * open) * (0.8 + 0.4 * h.z) * K_ssize() * (1.2 - 0.15 * cls) * (1.0 + 0.1 * down * curtain + 0.25 * mg * solid);
      area = A * fa; cap = mix(mix(1.0, 0.35, down), 1.3, solid); el = 1.2 + 1.1 * down * (1.0 - 0.7 * K_tumble()); stK = 0.5; torn = 1.0;
    } else {
      r = (0.05 + 0.13 * h.z * h.z * mix(h.z, 1.0, joined)) * K_ssize() * (1.0 + mix(0.3, 0.8, joined) * open) * mix(K_stray(), 1.0, joined) * (1.15 - 0.15 * cls);
      area = A * (1.0 - fa) / f32(max(sc, 2u) - 1u) * (0.4 + 1.2 * h2.z) * select(keepG, 1.0, j == 1u) * mix(1.0, 0.2 + 1.8 * h3.y * h3.y * 1.5, rise);
      cap = mix(0.12, 1.6, joined);
    }
    col *= (1.0 + (h3.z - 0.5) * 0.1 * K_churn()) * mix(1.0, 0.7 + 0.55 * n.c.w, K_range() * 0.8 * min(K_churn(), 2.0) * 0.5);
  }
  if (!driz && !settled) {
    area *= mix(1.0, mix(K_late(), 1.0, smoothstep(0.05, 0.4, I.x)), max(down, 0.6) * saturate(open * 1.5 - 0.3));
    area *= mix(1.0, halo, saturate(open * 2.0));
    let h7 = rnd3(i, 777u);
    let tq = ((n.c.w - 0.5) * 1.6 + (h7.x - 0.5) * 0.8) * K_torn2() * saturate(open * 1.5) * (1.0 - 0.6 * down) * (1.0 - knob);
    p += vec3f(0.7, 0.6, 0.0) * tq * 2.6;
    let tw = K_torn2() * (1.0 - smoothstep(0.2, 0.8, down)) * saturate(open * 1.5);
    let lean3 = normalize(vec3f(max(n.v.x, 0.0) + 6.0 * K_leanS(), max(n.v.y, 0.0) * 0.7 + 4.0, n.v.z * 0.5) + (h3 - 0.5) * 5.0);
    p += lean3 * (h5.z - 0.5) * (1.0 + 2.5 * h3.x) * min(tw, 1.5);
    ax3 = mix(normalize(ax3 + vec3f(0, 1e-3, 0)), lean3, 0.7 * min(tw, 1.0)) * max(length(ax3), 1.0);
    el += (0.4 + 0.9 * h.y) * min(tw, 1.5) * select(1.0, 0.6, torn > 0.5);
    r *= 1.0 - 0.15 * min(tw, 1.0);
  }
  if (knob > 0.0 && !settled) {
    let h8 = rnd3(i, 5151u);
    let dn = h8.x * 0.7 + h5.z * 0.5;
    p += vec3f(-n.v.x * 0.12, -4.5, -n.v.z * 0.12) * dn * knob;
    area *= mix(1.0, 0.55 + 0.6 * h8.y, knob);
    cap = mix(cap, min(cap, 0.5), knob);
  }
  if (apart > 0.0 && !settled) {
    let h6 = rnd3(i, 4242u);
    let lag = (0.35 - h6.x) * 1.2 - 0.5 * (1.0 - n.c.w) * h6.z + (h5.y - 0.5) * 0.6;
    p += vec3f(n.v.x, min(n.v.y, -6.0), n.v.z) * lag * 0.4 * apart * K_apartL() + (h6 - 0.5) * vec3f(2.5, 1.0, 2.5) * apart * K_apartL();
    area *= mix(1.0, 0.5 + 0.8 * h6.y * h6.y, apart);
    cap = mix(cap, min(cap, 0.45), apart);
    r *= 1.0 - 0.3 * apart;
  }
  let lightW = select(saturate(cls * 0.6), 0.35, body);
  if (!driz && !settled && dp0 > 0.01 && lightW > 0.0 && K_part() > 0.0) {
    let oq = (p - vec3f(6.0, -8.0, 2.0) * u.tm.w) / vec3f(30.0, 45.0, 30.0);
    let o1 = volNoise(oq); let o2 = volNoise(oq * 0.45 + 0.31);
    let st = (o1.a - 0.5) * 6.0 + (o1.g - 0.5) * 2.0; let rm = (o2.a - 0.5) * 6.0 + (n.c.w - 0.5) * 1.5;
    area *= partKeep(st, rm, dp0 * lightW * K_part() * 1.2, 0.6 * rimE);
  }
  if (dp > 0.0 && !settled && pour <= h2.z * 0.9 + 0.05) {
    let h4 = rnd3(i, j + 303u);
    let sd3 = normalize(dirv + (h3 - 0.5) * vec3f(1.2, 0.4, 1.2));
    p += sd3 * (h4.x - 0.5) * (1.0 + 2.0 * h3.y) * strand;
    ax3 = mix(ax3, sd3 * max(length(ax3), 1.0), strand);
    let dsp = (h + h2 + h4 - 1.5) * vec3f(1.6, 1.0, 1.6);
    p += dsp * (0.3 + 2.0 * fine) * dp + vec3f(0.94, 0.0, 0.34) * fine * h2.z * 1.5;
    r *= mix(1.0, 0.7, strand) * mix(1.0, 0.55, fine);
    el = mix(el + (0.5 + 1.0 * h.y) * strand, 1.0, fine);
    stK *= (1.0 + 0.3 * strand) * (1.0 - 0.85 * fine);
    cap = mix(cap, 0.6, fine);
    sheet *= 1.0 - dp;
  }
  if (K_lump() > 0.0 && !driz && !settled) {
    let q0 = p - vec3f(7.0, -2.0, 1.0) * u.tm.w - n.v.xyz * 0.25;
    let q3 = vec3f(q0.x - 0.6 * q0.y, q0.y + 0.3 * q0.x, q0.z) / (K_lumpS() * vec3f(0.9, 1.25, 0.9));
    let nz = volNoise(q3); let nu = volNoise(q3 + vec3f(-0.03, 0.06, 0.0));
    let m3 = (nz.a - 0.5) * 4.0 + (nz.g - 0.5) * 1.5;
    let und = K_under() * (1.0 - smoothstep(12.0, 24.0, n.p.y));
    let lk = K_lump() * (1.0 + 0.6 * und) * (1.0 - 0.6 * pour) * (1.0 - fine);
    area *= max(0.2, 1.0 + m3 * lk);
    col *= clamp(0.97 + ((nz.a - nu.a) * 9.0 + m3 * 0.3) * K_billow() * (1.0 + 0.5 * und) * (1.0 - 0.6 * pour), 0.6, 1.3);
    if (und > 0.01) {
      let nf = volNoise(q3 * 2.3 + 0.41);
      let mf = (nf.a - 0.5) * 5.0 + (nf.g - 0.5) * 2.0;
      area *= max(0.25, 1.0 + mf * 0.8 * und * K_armK());
      col *= clamp(1.0 + (mf * 0.25) * und * K_armK(), 0.72, 1.25);
    }
  }
  let z = vz(p); if (z < 1.0 || area <= 1e-5) { return o; }
  let pm = pxm(z);
  let rr = max(r, pm * 0.75);
  let vd = normalize(p - frame.camPos.xyz);
  let tp = n.v.xyz - vd * dot(n.v.xyz, vd); let tl = length(tp);
  var a3 = ax3 - vd * dot(ax3, vd); let al = length(a3);
  var ax = select(frame.camUp.xyz, a3 / max(al, 1e-4), al > 0.05);
  let pr_ = select(pour, 1.0, settled);
  let an = ((h3.x - 0.5) + (h2.x - 0.5) * 0.6 * rise) * K_tilt() * (1.0 - 0.5 * pr_) * (1.0 + rise) + (h2.x - 0.5) * 2.4 * K_tumble() * max(down, 0.5 * saturate(I.y * 2.0 - 0.6)) * (1.0 - pr_) * (1.0 - 0.6 * strand) * mix(1.0, down, min(K_torn2(), 1.0)) * (0.4 + 0.6 * min(torn * 1.5, 1.0));
  ax = normalize(ax * cos(an) + cross(vd, ax) * sin(an));
  let sd = cross(vd, ax);
  let streak = stK * tl * K_streak() * (0.15 + 1.8 * h.y * h.y * h.y) / 120.0 * (1.0 - 0.6 * sheet) * mix(0.7 * bk, K_fallK(), down);
  let hl = rr * el + min(streak, mix(0.35, 0.9, bk) + 0.8 * down * select(1.0 - 0.6 * K_tumble(), 1.0, settled));
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let tau = min(area / (1.6 * rr * hl), cap);
  let tolK = max(down * 0.6, pr_);
  let colm = col * (1.0 + K_mottle() * 0.6 * clamp(jit.y * 1.5, -1.0, 1.0));
  let nzK = select(0.0, 1.0 + round(torn * K_rag() * 3.0), rr > pm * 3.0);
  o.e = vec4f(sheet, h.x * 7.0, h.y * 7.0, nzK + 8.0 * round(tolK * 4.0));
  o.q = vec4f(q, z, rr);
  o.c = vec4f(colm, tau);

  return o;
}
@fragment fn fs(i: V) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let ip = vec2i(i.pos.xy);
  let d = linearDepth(textureLoad(sceneDepthCopy, ip, 0));
  let tol = floor(i.e.w / 8.0); let nzK = i.e.w - tol * 8.0;
  let vis = saturate((d - i.q.z + 0.3 + tol * 0.4) / (0.5 + i.q.w * 1.5));
  if (vis <= 0.0) { discard; }
  var f = (1.0 - r2) * (1.0 - r2) * 1.9;
  if (nzK > 0.5) {
    let nz = volNoise(vec3f(i.q.xy * 0.3 + i.e.yz, i.e.y));
    let soft = saturate(1.0 + ((nz.r - 0.5) * 2.2 + (nz.g - 0.5) * 1.2) * K_erode() * (0.5 + r2));
    let tornF = saturate(0.5 + (nz.a - 0.5) * 4.0 + (nz.g - 0.5) * 2.5 + (0.45 - r2) * 1.4) * 1.4;
    f *= mix(soft, tornF, (nzK - 1.0) / 3.0 * 0.8);
  }
  let w = f * i.c.w * vis;
  let fr = textureLoad(front, ip / 2, 0).x;
  let behind = select(0.0, max(i.q.z - (u.vw.x - fr), 0.0), fr > 0.0);
  let k = exp(-behind / K_depthK()) + 0.01;
  return O(vec4f(i.c.rgb * w * k, w * k), vec4f(w, w * i.e.x, w * k * behind, 0.0), vec4f(i.c.rgb * w, w));
}`;

export const MIST =
  D +
  /* wgsl */ `
@group(2) @binding(2) var front: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f, @location(3) w: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let i = u.n.y + u.n.z + ii; if (i >= u.n.x) { return o; }
  let n = N[i]; if (n.p.w <= 0.0 || K_mist() <= 0.0) { return o; }
  let z = vz(n.p.xyz); if (z < 2.0) { return o; }
  let h = rnd3(i, 5u);
  let age = n.b.w; let old = n.b.x;
  let r = n.a.w * (1.5 + 3.6 * (0.35 * (1.0 - exp(-age / 0.4)) + 0.65 * sqrt(saturate(old)))) * K_msize();
  let vd = normalize(n.p.xyz - frame.camPos.xyz);
  var a3 = n.v.xyz + vec3f(0.94, 0.0, 0.34) * 4.0; a3 -= vd * dot(a3, vd);
  let al = length(a3);
  var ax = select(frame.camRight.xyz, a3 / max(al, 1e-3), al > 0.05);
  let an = (h.x - 0.5) * 0.6; ax = normalize(ax * cos(an) + cross(vd, ax) * sin(an));
  let ay = cross(vd, ax);
  let el = 1.0 + K_mstretch() * mix(0.1, 0.7, smoothstep(0.05, 0.6, old)) * (0.7 + 0.6 * h.y);
  let ra = r * el; let rb = r / sqrt(el);
  let q = quad(vi);
  let P = n.p.xyz + ax * q.x * ra + ay * q.y * rb;
  o.pos = frame.viewProj * vec4f(P, 1.0);
  o.q = vec4f(q, z, r);
  let A = n.d.y * 60.0 * K_mist() * mix(K_mistOff(), K_disperse(), saturate(K_disperse() * 4.0)) * n.p.w * (0.6 + 0.8 * n.c.w);
  o.c = vec4f(n.c.rgb * K_mbright(), min(A / (1.0472 * ra * rb), 0.3));
  o.e = vec4f(h.z * 9.0, h.y * 9.0, old, age);
  o.w = P;
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let ip = vec2i(i.pos.xy) * 2;
  let d = linearDepth(textureLoad(sceneDepthCopy, min(ip, vec2i(frame.resolution.xy) - 1), 0));
  let vis = saturate((d - i.q.z + i.q.w * 0.5) / (i.q.w * 1.5));
  if (vis <= 0.0) { discard; }
  let f = (1.0 - r2) * (1.0 - r2);
  let wd = vec2f(0.94, 0.34);
  let a = vec3f(dot(i.w.xz, wd) - K_mwind() * u.tm.w, i.w.y + u.tm.w * 1.0, dot(i.w.xz, vec2f(-wd.y, wd.x)));
  let fa = saturate(i.e.z);
  let wp = a / vec3f(mix(44.0, 80.0, fa), mix(34.0, 28.0, fa), 60.0);
  let w0 = volNoise(wp * 0.6 + 0.21);
  let s1 = volNoise(wp + (w0.arg - 0.5) * 0.25);
  let s2 = volNoise(wp * 2.4 + (s1.rga - 0.5) * 0.2 + 0.37);
  let bil = (s1.a - 0.5) * 4.0 + (s1.g - 0.5) * 2.0 + ((s2.a - 0.5) * 2.5 + (s2.g - 0.5) * 1.2) * (1.0 - 0.4 * fa);
  let k = K_mtex();
  let fm = max(1.0 + k * bil * 1.6 - 0.35 * (0.6 + (1.2 + 1.2 * K_wisp()) * fa) * k, 0.0);
  let rem = mix(1.0, mix(0.25, 1.5, smoothstep(-0.1, 0.12, w0.a - 0.5)), min(1.0, (0.5 + 0.8 * fa) * k * K_wisp()));
  let tex = mix(fm, smoothstep(0.0, 1.6, fm) * 1.6, 0.6 * min(k, 1.0)) * mix(1.0, 1.4, min(k, 1.0)) * rem;
  let w = f * tex * i.c.w * vis;
  return vec4f(i.c.rgb * mix(1.0, 1.0 + 0.12 * clamp(bil, -1.0, 1.0), min(k, 1.0)) * w, w);
}`;

export const COMP =
  FS +
  __GAIR +
  /* wgsl */ `
@group(2) @binding(1) var tA: texture_2d<f32>;
@group(2) @binding(2) var tB: texture_2d<f32>;
@group(2) @binding(3) var tC: texture_2d<f32>;
@group(2) @binding(4) var tF: texture_2d<f32>;
@group(2) @binding(5) var tM: texture_2d<f32>;
fn fz(uv: vec2f) -> f32 { return textureSampleLevel(tF, sampClamp, uv, 0.0).x; }
fn tz(uv: vec2f) -> f32 { return 3.0 * log(1.0 + textureSampleLevel(tB, sampClamp, uv, 0.0).x); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let uv = fc.xy * frame.resolution.zw;
  let A = textureLoad(tA, ip, 0); let B = textureLoad(tB, ip, 0); let C = textureLoad(tC, ip, 0);
  let M = textureSampleLevel(tM, sampClamp, uv, 0.0);
  if (B.x < 0.002 && M.w < 0.002) { discard; }
  var col = vec3f(0.0); var al = 0.0;
  if (B.x >= 0.002) {
    let tau = B.x;
    var c = select(C.rgb / max(C.w, 1e-6), A.rgb / max(A.w, 1e-6), A.w > 1e-4);
    let sheet = B.y / tau;
    al = 1.0 - exp(-tau);
    al = mix(al, smoothstep(0.1, 1.4, tau), K_crisp());
    al = mix(al, 1.0 - exp(-tau * 1.6), K_fuse() * smoothstep(0.6, 2.5, tau));
    let gOn = gairLive();
    let f0 = fz(uv);
    if (gOn && f0 > 0.0) { let gr = viewRay(uv); let gz = u.vw.x - f0; let gd = smoothstep(0.5, 3.0, tau); c *= mix(1.0, gairFront(frame.camPos.xyz + gr * (gz / dot(gr, frame.camFwd.xyz)), gr), gd);
      let gk = gairK2().x; let ge = 1.6; let go = ge * vec2f(1.0 / frame.camUp.w, -1.0) / (2.0 * gz * frame.camRight.w);
      let g1 = fz(uv + vec2f(go.x, 0)); let g2 = fz(uv - vec2f(go.x, 0)); let g3 = fz(uv + vec2f(0, go.y)); let g4 = fz(uv - vec2f(0, go.y));
      let gx = (select(f0 - 1.0, g1, g1 > 0.0) - select(f0 - 1.0, g2, g2 > 0.0)) / (2.0 * ge); let gy = (select(f0 - 1.0, g3, g3 > 0.0) - select(f0 - 1.0, g4, g4 > 0.0)) / (2.0 * ge);
      let gn = normalize(-frame.camFwd.xyz - frame.camRight.xyz * clamp(gx, -3.0, 3.0) - frame.camUp.xyz * clamp(gy, -3.0, 3.0));
      let gL = normalize(gairKey() + vec3f(0, 0.5, 0));
      c *= 1.0 + gk * gd * 0.6 * (dot(gn, gL) + dot(frame.camFwd.xyz, gL) * 0.8); }
    if (f0 > 0.0 && !gOn) {
      let z = u.vw.x - f0;
      let m2uv = vec2f(1.0 / frame.camUp.w, -1.0) / (2.0 * z * frame.camRight.w);
      let e = 1.4 * K_soft2(); let o = e * m2uv;
      let xr = fz(uv + vec2f(o.x, 0)); let xl = fz(uv - vec2f(o.x, 0)); let yu = fz(uv + vec2f(0, o.y)); let yd = fz(uv - vec2f(0, o.y));
      let gx = (select(f0 - 1.0, xr, xr > 0.0) - select(f0 - 1.0, xl, xl > 0.0)) / (2.0 * e);
      let gy = (select(f0 - 1.0, yu, yu > 0.0) - select(f0 - 1.0, yd, yd > 0.0)) / (2.0 * e);
      let R = frame.camRight.xyz; let Up = frame.camUp.xyz; let Fw = frame.camFwd.xyz;
      let n = normalize(-Fw - R * clamp(gx, -3.0, 3.0) - Up * clamp(gy, -3.0, 3.0));
      var cav = 0.0;
      for (var k = 0; k < 6; k++) { let an = f32(k) * 1.047 + 0.3; let s = fz(uv + vec2f(cos(an), sin(an)) * o * 3.0); cav += clamp(select(-1.0, s - f0, s > 0.0), -2.0, 3.0); }
      cav /= 6.0;
      let dense = smoothstep(0.3, 2.5, tau);
      let lam = 0.85 + 0.4 * dot(n, normalize(frame.keyDir.xyz * 0.6 + vec3f(0, 1, 0)));
      c *= max(mix(1.0, lam, K_relief() * dense), 0.7) * max(mix(1.0, clamp(1.0 - cav * 0.25, 0.8, 1.2), K_ao() * dense), 0.8);
      let V = -normalize(viewRay(uv));
      let nov = max(dot(n, V), 0.05);
      var rf = reflect(-V, n); rf.y = abs(rf.y) * 0.8 + 0.05;
      let env = envRadiance(normalize(rf), 0.25) * frame.keyColor.w;
      let gl = K_gloss() * dense * (0.15 + 0.85 * saturate(sheet * 2.0));
      c += env * F_Schlick1(0.03, nov) * gl;
      let L2 = normalize(frame.keyDir.xyz + vec3f(0, 0.6, 0) + V * 0.8);
      c += min(specularGGX(n, V, L2, 0.3, vec3f(0.04)) * frame.keyColor.rgb, vec3f(2.0)) * gl * 0.5;
      if (K_x1() > 0.0) {
        let wk = normalize(R * 0.75 * sign(dot(frame.keyDir.xyz, R) + 0.01) + Up * 0.5 - Fw * 0.6);
        let nh = saturate(dot(n, normalize(wk + V)));
        let around2 = 0.25 * (tz(uv + vec2f(o.x, 0.0)) + tz(uv - vec2f(o.x, 0.0)) + tz(uv + vec2f(0.0, o.y)) + tz(uv - vec2f(0.0, o.y)));
        let brk = saturate(0.5 + (tz(uv) - around2) * 1.5);
        let wet = (pow(nh, 10.0) * 0.10 + pow(nh, 40.0) * 0.6) * brk * dense * K_x1();
        c += (c * 0.6 + envRadiance(vec3f(0.0, 1.0, 0.0), 0.5) * frame.keyColor.w) * wet;
      }
      if (K_debug() > 0.5) { c = n * 0.5 + 0.5; }
    }
    let thin = exp(-tau * 0.8);
    c *= mix(1.0, mix(0.85, 1.25, thin), K_thru());
    if (!gOn) {
      let z = select(max(u.vw.x - 60.0, 20.0), u.vw.x - f0, f0 > 0.0);
      let m2 = vec2f(1.0 / frame.camUp.w, -1.0) / (2.0 * z * frame.camRight.w);
      let L = frame.keyDir.xyz;
      let l2 = normalize(vec2f(dot(L, frame.camRight.xyz), dot(L, frame.camUp.xyz)) + vec2f(0.0, 0.6));
      let s2 = vec2f(-l2.y, l2.x);
      var up = 0.0; var dn = 0.0; var around = 0.0;
      for (var k = 0; k < 5; k++) {
        let d = 1.0 + 1.0 * f32(k) * (1.0 + 0.25 * f32(k));
        let j2 = s2 * (f32(k % 2) * 2.0 - 1.0) * d * 0.4;
        up += tz(uv + (l2 * d + j2) * m2); dn += tz(uv - (l2 * d - j2) * m2);
        around += tz(uv + j2 * 2.5 * m2);
      }
      up /= 5.0; dn /= 5.0; around = (around + up * 5.0 + dn * 5.0) / 15.0;
      let fd = (dn - up) * 0.16 * K_form(); let room = max(1.0 - K_shade(), 0.01);
      let form = select(1.0 - room * (1.0 - exp(1.6 * fd / room)), min(1.0 + fd, 1.25), fd > 0.0);
      let core = smoothstep(1.0, 6.0, around);
      c *= form * mix(1.0, K_coreK(), core) * mix(1.0 + K_rim(), 1.0, smoothstep(0.2, 2.5, around));
      c *= mix(vec3f(1.0), vec3f(0.97, 0.99, 1.0), core);
    }
    if (K_debug() > 1.5) { c = vec3f(tau * 0.2, sheet, 0.0); }
    col = c * al;
  }
  if (M.w >= 0.002) {
    let mcap = clamp(mix(0.25, K_mcap(), saturate(K_disperse())), 0.05, 0.95);
    let a0 = 1.0 - exp(-M.w); let k0 = mcap * 0.6;
    let ma = select(k0 + (mcap - k0) * (1.0 - exp(-(a0 - k0) / (mcap - k0))), a0, a0 < k0); let mc = M.rgb / M.w;
    let fr = mix(0.5, 0.25, saturate(K_disperse()));
    col = mc * ma * fr + col * (1.0 - ma * fr) + mc * ma * (1.0 - fr) * (1.0 - al);
    al = 1.0 - (1.0 - al) * (1.0 - ma);
  }
  return vec4f(col, al);
}`;
