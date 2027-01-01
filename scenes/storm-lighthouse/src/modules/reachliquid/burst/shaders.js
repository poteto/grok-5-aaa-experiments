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
  'soft',
  'tear',
  'top',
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
];
const U = /* wgsl */ `
struct Uni { lo: vec4f, tm: vec4f, vw: vec4f, n: vec4u, k: array<vec4f, ${KNOBS.length / 4}> };
${KNOBS.map((k, i) => `fn K_${k}() -> f32 { return u.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Nd { p: vec4f, v: vec4f, c: vec4f, a: vec4f, b: vec4f, d: vec4f };
fn rnd3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 911u))) / 4294967295.0; }
`;

export const EVAL =
  '\n// #include gilair\n' +
  /*stormLandedInc*/ '// #include stacksample\n' +
  /*/stormLandedInc*/ U +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: Uni;
@group(1) @binding(1) var<storage, read> H: array<vec4u>;
@group(1) @binding(2) var<storage, read> KEY: array<vec2u>;
@group(1) @binding(3) var<storage, read_write> OUT: array<Nd>;
@group(1) @binding(6) var<storage, read> HAND: array<vec4f>;
fn kpos(w: vec2u) -> vec3f { return u.lo.xyz + vec3f(f32(w.x & 4095u), f32((w.x >> 12u) & 4095u), f32((w.x >> 24u) | ((w.y & 15u) << 8u))) * u.lo.w; }
fn katt(w: vec2u) -> vec4f { return vec4f(f32((w.y >> 4u) & 31u) / 31.0, f32((w.y >> 9u) & 31u) / 31.0, f32((w.y >> 14u) & 63u) / 63.0, f32((w.y >> 20u) & 63u) / 63.0); }
struct S { p: vec3f, v: vec3f, at: vec4f, ok: f32, age: f32 };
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
  s.at = mix(katt(A), katt(B), f); s.ok = 1.0; s.age = x * u.tm.y;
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
  var s = evalT(i);
  if (s.ok == 0.0 || s.at.x < 0.01) { OUT[i] = o; return; }
  //
  let over = select(0.0, u.tm.w - u.tm.x * u.tm.y, K_x1() > 0.0 && u.tm.w - u.tm.x * u.tm.y > 0.01);
  if (over > 0.0) { s.p += s.v * over - vec3f(0, 4.9 * over * over, 0); s.v.y -= 9.81 * over; s.at.x *= (1.0 - smoothstep(0.5, 1.4, over)) * smoothstep(-3.0, 1.0, s.p.y); if (s.at.x < 0.01) { OUT[i] = o; return; } }
  let h = H[i * 2u]; let g = H[i * 2u + 1u];
  let kind = h.y >> 24u; let clump = bitcast<f32>(g.y); let size = bitcast<f32>(g.z); let r0 = bitcast<f32>(g.w);
  var p = s.p;
  //
  if (u.vw.z > 0.5) { let up = p.y - seamSolvedHeight(p.xz); p.y += (seamPlace(p).y - p.y) * (1.0 - smoothstep(0.5, 5.0, up)); }
  let V = normalize(p - frame.camPos.xyz);
  let sky = s.at.z; let key = s.at.w;
  var amb = ambientDiffuse(vec3f(0, 1, 0));
  if (lookOn()) { amb += lookSkyFill(vec3f(0, 1, 0)) * 0.5; }
  var c: vec3f; var sh = 1.0; let mu = dot(V, frame.keyDir.xyz);
  let gOn = gairLive();
  if (gOn) {
    //
    c = gairSpray(p, amb, luminance(amb) * K_amb() * 1.15);
  } else {
  //
  let occ = K_floor() + (1.0 - K_floor()) * pow(sky, K_skyPow());
  c = amb * occ * K_amb();
  
  sh = keyVis(p);
  let ms = mix(0.1, 1.0, key * key);
  let ph = min(phaseHG(mu, 0.5), 0.8);
  c += frame.keyColor.rgb * sh * (ms * 0.08 + ph * key * key * 0.25 * K_fwd()) * K_key();
  }
  if (frame.flashPos.w > 0.0) { let fl = flashLight(p); c += frame.flashColor.rgb * (0.25 * min(fl.w, 4.0)) * INV_PI * (0.3 + 0.7 * sky); }
  if (frame.beamOrigin.w > 0.0) { for (var b = 0; b < 2; b++) { let bl = beamLight(b, p); if (bl.w > 0.0) { c += frame.beamColor.rgb * bl.w * INV_PI * 0.4 * (0.3 + 0.7 * sky); } } }
  c = mix(vec3f(luminance(c)), c, K_sat());
  //
  let root = select(0.0, (1.0 - smoothstep(K_rootY(), K_rootY() + 7.0, p.y)) * (1.0 - smoothstep(0.15, 0.6, s.at.y)), kind == 0u);
  c *= mix(vec3f(1.0), vec3f(0.7, 0.92, 0.86), root * K_tint()) * mix(1.0, K_dark(), root);
  if (!gOn) { c *= mix(vec3f(0.95, 0.98, 1.0), vec3f(1.0), saturate(sky * 1.2)); }
  c *= K_bright();
  let l = luminance(c); let kn = K_knee(); if (l > kn) { c *= (kn + (l - kn) / (1.0 + (l - kn) / kn)) / l; }
  let fg = sceneFog(p); c = c * fg.a + fg.rgb;
  var a = s.at.x * u.vw.w;
  //
  if (kind == 0u) { a *= mix(K_fillK(), 1.0, smoothstep(0.1, 0.6, s.at.y)); }
  //
  var hand = 0.0; var fray = 0.0;
  if (K_x1() > 0.0) {
    let hd = HAND[i];
    let pr = smoothstep(hd.x, hd.x + hd.y, u.tm.w);
    hand = saturate(pr * hd.z * K_x1());
    a *= 1.0 - hand;
    //
    if (kind == 0u) { a *= 1.0 + 0.5 * smoothstep(hd.x - 1.2, hd.x - 0.2, u.tm.w) * (1.0 - smoothstep(0.3, 0.5, hd.w)) * step(hd.x, 1000.0); }
    //
    fray = smoothstep(hd.x - 0.2, hd.x + 0.6, u.tm.w) * smoothstep(0.45, 0.8, hd.w);
  }
  let code = floor(hand * 63.0 + 0.5) * 0.006 + fray * 0.0055;
  if (kind == 0u) {
    o.a = vec4f(link(i, h.z, s.p, r0), size); o.b = vec4f(link(i, h.w, s.p, r0), s.age); o.d = vec4f(link(i, g.x, s.p, r0), code);
  } else { o.a = vec4f(0, 0, 0, size); o.b = vec4f(0, 0, 0, s.age); o.d = vec4f(key, r0, 0, f32(kind) + code); }
  /*stormLanded:a*/var srW = a;
  let srAmt = saturate(-K_top());
  if (srAmt > 0.0 && kind < 2u) {
    let srJ = fract(sin(f32(gid.x) * 12.9898) * 43758.5453) * 0.6;
    let srLate = smoothstep(4.000 + srJ, 5.200 + srJ, u.tm.x * u.tm.y) * srAmt;
    if (srLate > 0.0) {
      let srG = stackFieldAt(p.xz);
      let srUp = p.y - max(srG.g, 0.0);
      let srLand = max(smoothstep(-1.0, 2.0, srG.g), 1.0 - smoothstep(3.0, 12.0, srG.r));
      let srOn = srLand * (1.0 - smoothstep(1.5, 4.0, srUp)) * (1.0 - smoothstep(2.0, 7.0, s.v.y));
      let srS = smoothstep(0.5, 0.62, volNoise(p * vec3f(0.09, 0.018, 0.09)).a);
      let srK = mix(1.0, mix(0.012, 0.240, srS), srOn);
      srW *= exp2(log2(max(srK, 0.002)) * srLate);
    }
  }
  o.p = vec4f(p, srW); o.v = vec4f(s.v, s.at.y);/*/stormLanded*/ o.c = vec4f(c, clump);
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
`;

export const FRONT =
  D +
  /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let n = N[ii]; if (n.p.w * gain(n.c.w) < 0.35) { return o; }
  let z = vz(n.p.xyz); if (z < 1.0) { return o; }
  let r = max(select(n.a.w * (2.0 + 2.5 * n.v.w) * K_soft2(), 1.0, n.d.w > 0.5) * K_size(), pxm(z) * 2.0);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(n.p.xyz + (frame.camRight.xyz * q.x + frame.camUp.xyz * q.y) * r, 1.0);
  o.q = vec4f(q, z, r); return o;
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
  let n = N[i]; if (n.p.w <= 0.0) { return o; }
  let h = rnd3(i, j); let h2 = rnd3(i, j + 101u); let h3 = rnd3(i, j % 3u + 707u);
  let g = gain(n.c.w); let brk = n.v.w; let age = n.b.w;
  let sp = length(n.v.xyz);
  var p = n.p.xyz; var r: f32; var area: f32; var ax3 = n.v.xyz; var el = 1.0; var sheet = 0.0; var col = n.c.rgb;
  let jit = (h + h2 - 1.0);
  let down = smoothstep(-1.0, 7.0, -n.v.y);
  let dirv = n.v.xyz / max(sp, 0.5);
  var stK = 1.0;
  let code = fract(n.d.w) / 0.006 + 0.02;
  let hand = floor(code) / 63.0;
  let late = saturate((fract(code) - 0.02) * 0.006 / 0.0055);
  if (body) {
    let hs = n.a.w;
    let vol = u.vw.y;
    let A = vol * mix(5.0, 16.0, brk) * K_body() * g * n.p.w;
    var l1 = n.a.xyz; var l2 = n.b.xyz;
    let pick = j % 3u; if (pick == 1u) { l1 = n.b.xyz; l2 = n.d.xyz; } if (pick == 2u) { l1 = n.d.xyz; l2 = n.a.xyz; }
    let ll = length(l1);
    let loose = smoothstep(0.15, 0.9, brk) * K_tear();
    let grow = min(age, 3.0);
    let R = hs * (0.9 + (0.8 + 0.8 * grow) * loose * K_expand()) * K_spread();
    let w1 = h.x * 0.8; let w2 = h.y * (1.0 - w1) * 0.8;
    let core = 1.0 - smoothstep(0.3, 0.8, brk);
    let along = (h2.y - 0.5) * 2.0 * (0.04 + K_fallS() * down * (1.0 - 0.4 * late)) * (0.3 + loose);
    let fv = mix(n.v.xyz, vec3f(n.v.x * 0.5, min(n.v.y, -4.0), n.v.z * 0.5), down * 0.7);
    if (j < 2u) {
      p += (l1 * w1 + l2 * w2) * 0.6 + jit * R * 0.6 + fv * along * 0.6;
      r = max(hs * 1.3, min(R * 0.8, 1.6)) * K_puff() * (0.75 + 0.5 * h.z) * K_size();
      area = A * K_puffA() / 2.0;
      sheet = core * K_sheet();
      ax3 = select(fv, l1, ll > hs && down < 0.3); el = 1.2 + min(ll / hs * 0.25, 0.8) * core + 0.8 * down;
      stK = 0.5;
    } else {
      let sub = (h3 - 0.5) * 2.0;
      let off = (sub * 0.9 + jit * 0.6) * R;
      let par_ = dirv * dot(off, dirv);
      p += l1 * w1 + l2 * w2 + (off - par_) * mix(1.0, 0.7, loose) + par_ * (1.0 + K_finger() * loose) + fv * along;
      ax3 = fv;
      r = hs * mix(0.6, 0.3, loose) * (0.6 + 1.0 * h.z * h.z) * K_size() * K_grain();
      area = A * (1.0 - K_puffA()) / f32(max(ch, 3u) - 2u) * (0.5 + 1.0 * h2.z);
      if (ll > hs && loose < 0.5) { ax3 = mix(dirv, l1 / ll, 0.5); }
      sheet = 0.3 * core;
    }
    if (hand > 0.0) {
      let gone = smoothstep(h2.x * 0.7, h2.x * 0.7 + 0.3, hand * (0.8 + 0.4 * h.z));
      area *= mix(1.0, (1.0 - gone) / max(1.0 - hand, 0.15), 0.6);
      if (j >= 2u) { r *= 1.0 - 0.4 * hand; p += (h2 - 0.5) * hand * 1.8; } else { area *= 1.0 - 0.7 * hand; }
    }
    col *= (0.95 + 0.1 * h3.z) * mix(1.0, 0.7 + 0.6 * n.c.w, K_range());
  } else {
    let vol = n.d.y;
    let spr = n.a.w * (0.7 + 1.6 * min(age, 2.5)) * K_spread() * K_expand();
    let off = ((h3 - 0.5) * 1.4 + jit * 0.9) * spr;
    let par_ = dirv * dot(off, dirv);
    let fv = mix(n.v.xyz, vec3f(n.v.x * 0.5, min(n.v.y, -4.0), n.v.z * 0.5), down * 0.7); ax3 = fv;
    p += (off - par_) + par_ * (1.0 + K_finger()) + fv * (h.x - 0.5) * (0.06 + K_sfall() * down * (1.0 - 0.5 * late));
    let A = vol * 24.0 * K_spray() * n.p.w * mix(1.0, g, 0.5);
    if (j == 0u) {
      r = (0.3 + 0.4 * min(age, 2.0)) * (0.8 + 0.4 * h.z) * K_ssize();
      area = A * K_sbody(); el = 1.4 + 0.8 * down; stK = 0.5;
    } else {
      r = (0.05 + 0.12 * h.z * h.z) * K_ssize() * (1.0 + 0.4 * min(age, 2.0));
      area = A * (1.0 - K_sbody()) / f32(max(sc, 2u) - 1u) * (0.4 + 1.2 * h2.z);
    }
    col *= 0.95 + 0.1 * h3.z;
    if (late > 0.0) { r *= 1.0 - 0.45 * late; p += (h2 - 0.5) * vec3f(1.6, 0.8, 1.6) * late; if (j == 0u) { area *= 1.0 - 0.8 * late; } }
  }
  stK *= 1.0 - late * (0.1 + 0.4 * h3.x);
  let z = vz(p); if (z < 1.0 || area <= 1e-5) { return o; }
  let pm = pxm(z);
  let rr = max(r, pm * 0.75);
  let vd = normalize(p - frame.camPos.xyz);
  let tp = n.v.xyz - vd * dot(n.v.xyz, vd); let tl = length(tp);
  var a3 = ax3 - vd * dot(ax3, vd); let al = length(a3);
  let ax = select(frame.camUp.xyz, a3 / max(al, 1e-4), al > 0.05);
  let sd = cross(vd, ax);
  let streak = stK * tl * K_streak() * (0.15 + 1.8 * h.y * h.y * h.y) / 120.0 * (1.0 - 0.6 * sheet) * mix(1.0, K_fallK(), down);
  let hl = rr * el + min(streak, 2.2);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let tau = min(area / (1.6 * rr * hl), 2.5 - 1.2 * max(hand, late * 0.6));
  o.q = vec4f(q, z, rr);
  o.c = vec4f(col, tau);
  o.e = vec4f(sheet, h.x * 7.0, h.y * 7.0, select(0.0, 1.0, rr > pm * 3.0));
  return o;
}
@fragment fn fs(i: V) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let ip = vec2i(i.pos.xy);
  let d = linearDepth(textureLoad(sceneDepthCopy, ip, 0));
  let vis = saturate((d - i.q.z + 0.3) / (0.5 + i.q.w * 1.5));
  if (vis <= 0.0) { discard; }
  var f = (1.0 - r2) * (1.0 - r2) * 1.9;
  if (i.e.w > 0.5) { let nz = volNoise(vec3f(i.q.xy * 0.3 + i.e.yz, i.e.y)); f *= saturate(1.0 + ((nz.r - 0.5) * 2.2 + (nz.g - 0.5) * 1.2) * K_erode() * (0.5 + r2)); }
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
struct V { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 2, 1);
  let i = u.n.y + u.n.z + ii; if (i >= u.n.x) { return o; }
  let n = N[i]; if (n.p.w <= 0.0) { return o; }
  let z = vz(n.p.xyz); if (z < 2.0) { return o; }
  let h = rnd3(i, 5u);
  let r = n.a.w * (1.2 + 1.0 * min(n.b.w, 4.0)) * K_msize();
  let an = h.x * 6.283 + n.b.w * (h.y - 0.5) * 0.6;
  let ax = frame.camRight.xyz * cos(an) + frame.camUp.xyz * sin(an); let ay = cross(frame.camFwd.xyz, ax);
  let q = quad(vi);
  o.pos = frame.viewProj * vec4f(n.p.xyz + (ax * q.x + ay * q.y) * r, 1.0);
  o.q = vec4f(q, z, r);
  let late = 1.0;
  o.c = vec4f(n.c.rgb * 0.85, min(0.22 * K_mist() * late * n.p.w / (r * r), 0.3));
  o.e = vec4f(h * 9.0, n.b.w);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 >= 1.0) { discard; }
  let ip = vec2i(i.pos.xy) * 2;
  let d = linearDepth(textureLoad(sceneDepthCopy, min(ip, vec2i(frame.resolution.xy) - 1), 0));
  let vis = saturate((d - i.q.z + i.q.w * 0.5) / (i.q.w * 1.5));
  let nz = volNoise(vec3f(i.q.xy * 0.3 + i.e.xy, i.e.z + i.e.w * 0.05));
  let f = (1.0 - r2) * (1.0 - r2) * saturate(0.2 + 2.4 * nz.r * nz.g * 1.6);
  let w = f * i.c.w * vis;
  return vec4f(i.c.rgb * w, w);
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
@group(2) @binding(6) var tE: texture_2d<f32>;
@group(2) @binding(7) var tD: texture_2d<f32>;
fn fz(uv: vec2f) -> f32 { return textureSampleLevel(tF, sampClamp, uv, 0.0).x; }
fn tz(uv: vec2f) -> f32 { return 3.0 * log(1.0 + textureSampleLevel(tB, sampClamp, uv, 0.0).x); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ip = vec2i(fc.xy); let uv = fc.xy * frame.resolution.zw;
  let A = textureLoad(tA, ip, 0); let B = textureLoad(tB, ip, 0); let C = textureLoad(tC, ip, 0);
  var M = textureSampleLevel(tM, sampClamp, uv, 0.0);
  var Dr = vec4f(0.0);
  var Ev = vec4f(0.0);
  if (K_x1() > 0.0) { Ev = textureSampleLevel(tE, sampClamp, uv, 0.0); Dr = textureLoad(tD, ip, 0); }
  if (B.x < 0.002 && M.w < 0.002 && Dr.w < 0.002 && Ev.w < 0.002) { discard; }
  var col = vec3f(0.0); var al = 0.0;
  if (B.x >= 0.002) {
    let tau = B.x;
    var c = select(C.rgb / max(C.w, 1e-6), A.rgb / max(A.w, 1e-6), A.w > 1e-4);
    let sheet = B.y / tau;
    al = 1.0 - exp(-tau);
    al = mix(al, smoothstep(0.1, 1.4, tau), K_crisp());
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
      c *= mix(1.0, lam, K_relief() * dense) * mix(1.0, clamp(1.0 - cav * 0.25, 0.72, 1.2), K_ao() * dense);
      let V = -normalize(viewRay(uv));
      let nov = max(dot(n, V), 0.05);
      var rf = reflect(-V, n); rf.y = abs(rf.y) * 0.8 + 0.05;
      let env = envRadiance(normalize(rf), 0.25) * frame.keyColor.w;
      let gl = K_gloss() * dense * (0.15 + 0.85 * saturate(sheet * 2.0));
      c += env * F_Schlick1(0.03, nov) * gl;
      let L2 = normalize(frame.keyDir.xyz + vec3f(0, 0.6, 0) + V * 0.8);
      c += min(specularGGX(n, V, L2, 0.3, vec3f(0.04)) * frame.keyColor.rgb, vec3f(2.0)) * gl * 0.5;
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
        let d = 1.2 + 1.2 * f32(k) * (1.0 + 0.3 * f32(k));
        let j2 = s2 * (f32(k % 2) * 2.0 - 1.0) * d * 0.4;
        up += tz(uv + (l2 * d + j2) * m2); dn += tz(uv - (l2 * d - j2) * m2);
        around += tz(uv + j2 * 2.5 * m2);
      }
      up /= 5.0; dn /= 5.0; around = (around + up * 5.0 + dn * 5.0) / 15.0;
      let form = clamp(1.0 + (dn - up) * 0.16 * K_form(), K_shade(), 1.25);
      let core = smoothstep(1.0, 6.0, around);
      c *= form * mix(1.0, K_coreK(), core) * mix(1.0 + K_rim(), 1.0, smoothstep(0.2, 2.5, around));
      c *= mix(vec3f(1.0), vec3f(0.97, 0.99, 1.0), core);
    }
    if (K_debug() > 1.5) { c = vec3f(tau * 0.2, sheet, 0.0); }
    col = c * al;
  }
  if (Dr.w >= 0.002) {
    let da = 0.4 * (1.0 - exp(-Dr.w / 0.4));
    col = col + Dr.rgb / Dr.w * da * (1.0 - al); al = 1.0 - (1.0 - al) * (1.0 - da);
  }
  if (Ev.w >= 0.002) {
    let ea = (1.0 - exp(-Ev.w)) * (1.0 - 0.7 * smoothstep(0.1, 1.0, B.x));
    col = col + Ev.rgb / Ev.w * ea * (1.0 - al); al = 1.0 - (1.0 - al) * (1.0 - ea);
  }
  if (M.w >= 0.002) {
    let ma = 1.0 - exp(-M.w); let mc = M.rgb / M.w;
    let fr = 0.5;
    col = mc * ma * fr + col * (1.0 - ma * fr) + mc * ma * (1.0 - fr) * (1.0 - al);
    al = 1.0 - (1.0 - al) * (1.0 - ma);
  }
  return vec4f(col, al);
}`;
