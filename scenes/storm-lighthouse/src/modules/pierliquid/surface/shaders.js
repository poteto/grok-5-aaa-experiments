import { PARCEL_LIGHT } from '../../parcel/light.js';
const KEYLIB = PARCEL_LIGHT.slice(PARCEL_LIGHT.indexOf('fn seaKey('), PARCEL_LIGHT.indexOf('fn foamKnee'));

export const KNOBS = [
  'iso',
  'smooth',
  'edge',
  'fade',
  'aer',
  'aerPow',
  'bubbles',
  'clearAir',
  'absorb',
  'body',
  'tint',
  'refract',
  'refl',
  'rough',
  'roughAir',
  'spec',
  'thru',
  'skyThru',
  'white',
  'key',
  'amb',
  'shadow',
  'ao',
  'carry',
  'detailScale',
  'churn',
  'foam',
  'period',
  'wet',
  'sink',
  'debug',
  'motion',
  'soft',
  'opacity',
  'open',
  'clear',
  'chop',
  'hostFoam',
  'apron',
  'seam',
  'bubGain',
  'deep',
  'nsmooth',
  'relief',
  'thruD',
  'murk',
  'form',
  'frag',
  'ragged',
  'lift',
  'fthru',
  'sheets',
  'scale',
  'settle',
  'wave',
  'mass',
  'flood',
  'lip',
  'face',
  'faceChop',
  'dirX',
  'dirZ',
  'deckY',
  'seaY',
  'lumps',
  'froth',
  'gaps',
  'floodW',
  'glass',
  'boil',
  'lace',
  'patS',
  'swell',
  'rampK',
  'cover',
  'haze',
  'bare',
  'ebb',
  'clearRun',
  'wetK',
  'wetG',
  'runG',
  'runF',
  'runD',
  'crisp',
  'split',
  'pourG',
  'runoff',
  'wetShare',
  'wetPad1',
  'wetPad2',
  'wetPad3',
];

export const NOSEAM = /* wgsl */ `
fn seamActive() -> f32 { return 0.0; }
fn seamCover(xz: vec2f) -> f32 { return 1.0; }
fn seamPlace(p: vec3f) -> vec3f { return p; }
fn seamKeep(xz: vec2f) -> bool { return true; }
fn seamNormal(xz: vec2f) -> vec3f { return vec3f(0.0, 1.0, 0.0); }
fn seamHostFoam(xz: vec2f) -> f32 { return 0.0; }
fn seamFoam(xz: vec2f) -> f32 { return 0.0; }
fn seamHeight(xz: vec2f) -> f32 { return -1000.0; }
fn seamWeight(xz: vec2f) -> f32 { return 1.0; }
fn seamSolvedHeight(xz: vec2f) -> f32 { return -1000.0; }
fn seamDist(xz: vec2f) -> f32 { return 1e5; }
`;

export const COMMON = /* wgsl */ `
struct U {
  glo: vec4f,
  dim: vec4u,
  cdim: vec4u,
  qlo: vec4f,
  tm: vec4f,
  dlo: vec4f,
  dhi: vec4f,
  rect: vec4f,
  core: vec4f,
  csz: vec4u,
  ${KNOBS.reduce((a, k, i) => (i % 4 === 0 ? a + `  k${i / 4}: vec4f,\n` : a), '')}};
${KNOBS.map((k, i) => `fn K_${k}() -> f32 { return u.k${i >> 2}.${'xyzw'[i & 3]}; }`).join('\n')}
fn fidx(c: vec3i) -> u32 { let d = vec3i(u.dim.xyz); let q = clamp(c, vec3i(0), d - 1); return u32(q.x + d.x * (q.y + d.y * q.z)); }
fn cidx(c: vec3i) -> u32 { let d = vec3i(u.cdim.xyz); let q = clamp(c, vec3i(0), d - 1); return u32(q.x + d.x * (q.y + d.y * q.z)); }
fn gsize() -> vec3f { return vec3f(u.dim.xyz) * u.glo.w; }
fn guv(p: vec3f) -> vec3f { return (p - u.glo.xyz) / gsize(); }
const FIX: f32 = 1024.0;
fn alongW(p: vec3f) -> vec3f { let d = vec2f(K_dirX(), K_dirZ()); return vec3f(dot(p.xz, d), p.y, dot(p.xz, vec2f(-d.y, d.x))); }
fn patQ(p: vec3f, fall: f32) -> vec3f {
  let t = u.dlo.w; let q = alongW(p);
  if (fall > 0.5) { return vec3f(p.x, p.y + t * 7.0, p.z) / K_patS(); }
  return vec3f(q.x - t * 4.5, q.y, q.z) / K_patS();
}
const WM: f32 = 0.48;
fn clearK() -> f32 { return saturate(K_clearRun()) * select(1.0, smoothstep(0.1, 0.8, K_ebb()), K_deckY() > -900.0); }
fn runK() -> f32 { return max(K_runoff(), 0.0); }
fn runOn(bed: f32, top: f32, dk: f32) -> f32 {
  let g = smoothstep(0.0, 1.5, bed - K_seaY()) * (1.0 - smoothstep(5.0, 9.0, top - bed));
  return max(smoothstep(0.2, 0.8, dk), g);
}
fn patS3(q: vec3f, ax: vec3f, m: f32) -> vec3f {
  let s = q * ax / m;
  let a = volNoise(s / 14.0); let b = volNoise(s / 6.5 + 0.37); let c = volNoise(q * mix(vec3f(1.0), ax, 0.4) / (7.0 * m) + 0.71);
  let cl = (a.g - WM) * 2.0 + (a.a - 0.5) * 2.6 + (b.g - WM) * 1.6 + (b.a - 0.5) * 1.6 + (c.g - WM) * 1.2;
  return vec3f(clamp(cl, -1.6, 1.6), (c.g - WM) * 2.2 + (c.b - WM) * 2.0 + (b.b - WM) * 1.2, (a.a - 0.5) * 3.0);
}
fn pat(q: vec3f) -> vec3f { return patS3(q, vec3f(0.4, 1.0, 1.0), 1.5); }
fn patF(q: vec3f) -> vec3f { return patS3(q, vec3f(1.0, 0.4, 1.0), 1.1); }
fn formDir() -> vec3f {
  let L = select(vec3f(-0.2, 0.2, -0.9), frame.keyDir.xyz, frame.keyDir.w > 0.5);
  let lh = normalize(L.xz + vec2f(1e-4, 0.0));
  let toV = -normalize(frame.camFwd.xz + vec2f(1e-4, 0.0));
  let side = vec2f(-toV.y, toV.x) * select(-1.0, 1.0, dot(vec2f(-toV.y, toV.x), lh) >= 0.0);
  let d = normalize(lh * 0.5 + side * 1.0 + toV * 0.1);
  return normalize(vec3f(d.x, 0.75, d.y));
}
`;

export const PLACE = (seam) =>
  seam.includes('fn seamNear')
    ? 'fn lqPlace(p: vec3f) -> vec3f { return seamPlace(p); }\n'
    : /* wgsl */ `
fn lqPlace(p: vec3f) -> vec3f {
  let q = seamPlace(p);
  let up = p.y - seamSolvedHeight(p.xz);
  return vec3f(q.x, mix(q.y, p.y, smoothstep(2.0, 7.0, up)), q.z);
}
`;

export const COREF = /* wgsl */ `
fn coreAt(xz: vec2f) -> vec4f {
  let q = (xz - u.core.xy) / u.core.z - 0.5;
  let n = vec2i(u.csz.xy);
  if (any(q < vec2f(-1.0)) || any(q > vec2f(n))) { return vec4f(-1000.0, 0.0, 0.0, 0.0); }
  let c = vec2i(floor(q)); let f = fract(q);
  var s = vec4f(0.0); var w = 0.0; var ws = 0.0;
  let kn = clamp(vec2i(floor(q + 0.5)), vec2i(0), n - 1);
  let side = coreM[(kn.x + n.x * kn.y) * 2 + 1].y > K_deckY() - 1.0 && fract(coreM[(kn.x + n.x * kn.y) * 2 + 1].w * 0.5) > 0.47;
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1); let k = clamp(c + o, vec2i(0), n - 1);
    let v = coreM[(k.x + n.x * k.y) * 2];
    let ww0 = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    let ck = coreM[(k.x + n.x * k.y) * 2 + 1];
    if ((ck.y > K_deckY() - 1.0 && fract(ck.w * 0.5) > 0.47) != side) { continue; }
    ws += ww0;
    if (v.x > -900.0) { s += v * ww0; w += ww0; }
  }
  if (w < 1e-4) { return vec4f(-1000.0, 0.0, 0.0, 0.0); }
  s /= w; w /= max(ws, 1e-4);
  if (w < 0.35) { return vec4f(-1000.0, 0.0, 0.0, 0.0); }
  return vec4f(s.x - (1.0 - w) * 2.0, s.yzw);
}
fn footOf(w: f32) -> vec2f { let b = floor(w / 1024.0); return vec2f(floor((w - b * 1024.0) / 32.0) / 20.0, b / 7.0); }
fn footAt(xz: vec2f) -> vec2f {
  let q = (xz - u.core.xy) / u.core.z - 0.5; let n = vec2i(u.csz.xy); let c = vec2i(floor(q)); let f = fract(q);
  var s = vec2f(0.0);
  for (var j = 0; j < 4; j++) { let o = vec2i(j & 1, j >> 1); let k = clamp(c + o, vec2i(0), n - 1);
    s += footOf(coreM[(k.x + n.x * k.y) * 2 + 1].w) * select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1); }
  return s;
}
fn wetAt(xz: vec2f) -> vec4f {
  let n = vec2i(u.csz.xy); let q = (xz - u.core.xy) / u.core.z - 0.5; let c = vec2i(floor(q)); let f = fract(q);
  let b0 = n.x * n.y * 2;
  var s = vec3f(0.0); var hs = 0.0;
  for (var j = 0; j < 4; j++) { let o = vec2i(j & 1, j >> 1); let k = clamp(c + o, vec2i(0), n - 1);
    let ww = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    let v = coreM[b0 + k.x + n.x * k.y];
    let a = v.z * smoothstep(0.0, 0.4, u.dlo.w - v.x);
    s += vec3f(a, v.y, v.w) * ww; hs += select(0.0, ww, v.z > 0.0); }
  return vec4f(s.x, s.y / max(hs, 1e-3), s.z, 1.0);
}
fn colAt(xz: vec2f) -> vec4f {
  let n = vec2i(u.csz.xy); let ci = clamp(vec2i(floor((xz - u.core.xy) / u.core.z)), vec2i(0), n - 1);
  return coreM[(ci.x + n.x * ci.y) * 2 + 1];
}`;

export const COLS = (seam) =>
  COMMON +
  seam +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
//
@group(1) @binding(1) var<storage, read> cin: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> cout: array<vec4f>;
fn cs1(i: u32) -> f32 { return cin[i >> 2u][i & 3u]; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = u.csz.xy; let i = g.x; let cn = n.x * n.y; if (i >= cn) { return; }
  let a0 = cin[i]; let a1 = cin[cn + i];
  let cw = select(u.tm.x, step(0.5, u.tm.x), a0.x < -900.0 || a1.x < -900.0 || abs(a0.x - a1.x) > 6.0);
  let f0 = floor(a0.w * 0.5); let f1 = floor(a1.w * 0.5);
  var a = mix(vec4f(a0.xyz, a0.w - 2.0 * f0), vec4f(a1.xyz, a1.w - 2.0 * f1), cw);
  let rk = runK();
  let foot = mix(f0 - 32.0 * floor(f0 / 32.0), f1 - 32.0 * floor(f1 / 32.0), cw) / 20.0 * rk;
  let boil = min(mix(floor(f0 / 32.0), floor(f1 / 32.0), cw) / 3.0 * rk, 1.0);
  let b = vec4f(cs1(cn * 10u + i), mix(cs1(cn * 8u + i), cs1(cn * 9u + i), cw), 0.0, 0.0);
  let xz = u.core.xy + (vec2f(f32(i % n.x), f32(i / n.x)) + 0.5) * u.core.z;
  var top = select(-1000.0, a.x + b.y, a.x > -900.0);
  var k = 1.0;
  //
  let dk = cs1(cn * 11u + i); let frs = cs1(cn * 12u + i);
  //
  let ck = clearK();
  if (ck > 0.0 && dk > 0.95 && top > -900.0) { let d0 = a.x - K_deckY(); a.x = K_deckY() + mix(d0, d0 * K_runD() - 0.05, ck); top = a.x + b.y * mix(1.0, K_runD(), ck); }
  //
  if (rk > 1.0 && top > -900.0 && b.x > -900.0) {
    let on_ = runOn(b.x, top, dk); let g0 = select(b.x, K_deckY(), dk > 0.95);
    let up_ = max(a.x - g0, 0.0) * min(rk - 1.0, 2.0) * 0.6 * on_; a.x += up_; top += up_;
  }
  var sea = min(dk, 0.99) + 2.0 * round(frs * 15.0);
  //
  if (dk < 0.95) { sea += 32.0 * round(min(foot, 1.5) * 20.0) + 1024.0 * round(boil * 7.0); }
  if (u.csz.z == 1u && dk > 0.95) {
    k = 1.0;
  } else if (u.csz.z == 1u) {
    k = seamCover(xz);
    let joined = seamPlace(vec3f(xz.x, seamSolvedHeight(xz), xz.y)).y;
    let open = seamWeight(xz);
    if (top > -900.0) {
      let pt = seamPlace(vec3f(xz.x, top, xz.y)).y;
      //
      let rim = (1.0 - smoothstep(0.2, 1.0, k)) * smoothstep(0.1, 0.5, open);
      top = mix(pt, joined, rim);
      a.x = top - b.y * (1.0 - rim);
    } else if (k < 1.0 && open > 0.3 && b.x < joined - 1.0) {
      top = joined; a = vec4f(joined, 0.0, 0.0, seamFoam(xz));
    }
  }
  cout[i * 2u] = a; cout[i * 2u + 1u] = vec4f(top, b.x, k, sea);
}`;

export const SPLAT = (seam) =>
  COMMON +
  seam +
  PLACE(seam) +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> parts: array<vec2u>;
@group(1) @binding(2) var<storage, read_write> acc: array<atomic<u32>>;
@group(1) @binding(3) var<storage, read_write> cacc: array<atomic<i32>>;
@group(1) @binding(5) var<storage, read> grainB: array<u32>;
fn P(v: vec2u) -> vec3f { return u.qlo.xyz + vec3f(f32(v.x & 0xffffu), f32(v.x >> 16u), f32(v.y & 0xffffu)) * u.qlo.w; }
fn Wt(v: vec2u) -> f32 { return f32((v.y >> 24u) & 63u) / 15.0; }
fn Ae(v: vec2u) -> f32 { return f32((v.y >> 18u) & 63u) / 63.0; }
fn Bk(v: vec2u) -> f32 { return f32(((v.y >> 16u) & 3u) | ((v.y >> 30u) << 2u)) / 15.0; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; let n = u.dim.w;
  if (i >= n) { return; }
  let b = parts[n + i]; let c = parts[2u * n + i];
  let wb = Wt(b); let wc = Wt(c);
  if (wb <= 0.0 && wc <= 0.0) { return; }
  let a = parts[i]; let d = parts[3u * n + i];
  let t = u.tm.x; let dt = u.tm.y;
  var p1 = P(b); var p2 = P(c); var p0 = P(a); var p3 = P(d);
  let lim = 90.0 * dt;
  let jump = distance(p1, p2) > lim;
  var w = mix(wb, wc, t); var ae = mix(Ae(b), Ae(c), t); let bk = mix(Bk(b), Bk(c), t);
  if (jump) { if (t < 0.5) { p2 = p1; p3 = p1; w = wb * (1.0 - 2.0 * t); ae = Ae(b); } else { p1 = p2; p0 = p2; w = wc * (2.0 * t - 1.0); ae = Ae(c); } }
  if (distance(p0, p1) > lim) { p0 = p1; }
  if (distance(p3, p2) > lim) { p3 = p2; }
  if (w <= 0.01) { return; }
  let m1 = 0.5 * (p2 - p0); let m2 = 0.5 * (p3 - p1);
  let t2 = t * t; let t3 = t2 * t;
  var p = (2.0 * t3 - 3.0 * t2 + 1.0) * p1 + (t3 - 2.0 * t2 + t) * m1 + (3.0 * t2 - 2.0 * t3) * p2 + (t3 - t2) * m2;
  if (u.csz.z == 1u) {
    p = lqPlace(p);
    //
    let k = seamCover(p.xz);
    if (k < 1.0) { w *= mix(smoothstep(0.2, 1.0, k), 1.0, smoothstep(1.5, 4.0, p.y - seamHeight(p.xz))); if (w <= 0.01) { return; } }
  }
  p.y -= u.core.w;
  let vel = ((6.0 * t2 - 6.0 * t) * (p1 - p2) + (3.0 * t2 - 4.0 * t + 1.0) * m1 + (3.0 * t2 - 2.0 * t) * m2) / dt;
  let m = w * u.tm.z * (1.0 - bk * min(K_sheets(), 1.0));
  let q = (p - u.glo.xyz) / u.glo.w - 0.5;
  if (any(q < vec3f(0.0)) || any(q > vec3f(u.dim.xyz) - 1.0)) { return; }
  let nv = u.dim.x * u.dim.y * u.dim.z;
  let c0 = vec3i(floor(q)); let f = fract(q);
  for (var j = 0; j < 8; j++) {
    let o = vec3i(j & 1, (j >> 1) & 1, (j >> 2) & 1);
    let w3 = mix(1.0 - f, f, vec3f(o));
    let v = m * w3.x * w3.y * w3.z * FIX;
    let k = fidx(c0 + o);
    let vi = u32(v + 0.5);
    if (vi > 0u) { atomicAdd(&acc[k], vi); let ai = u32(v * ae + 0.5); if (ai > 0u) { atomicAdd(&acc[nv + k], ai); } }
  }
  let cc = cidx(vec3i(floor((q + 0.5) / f32(u.cdim.w)))) * 6u;
  let vv = vec3i(clamp(vel, vec3f(-80.0), vec3f(80.0)) * 16.0 * min(w, 2.0));
  let cw = min(w, 2.0) * 64.0;
  atomicAdd(&cacc[cc], vv.x); atomicAdd(&cacc[cc + 1u], vv.y); atomicAdd(&cacc[cc + 2u], vv.z); atomicAdd(&cacc[cc + 3u], i32(cw));
  atomicAdd(&cacc[cc + 4u], i32(cw * bk));
  if (m > 0.0) { atomicMax(&cacc[cc + 5u], 1); }
}`;

const pk = /* wgsl */ `
fn unp(v: u32) -> vec2f { return unpack2x16float(v); }
fn kern(i: i32) -> f32 {
  let s = K_smooth(); let x = f32(i);
  return exp(-0.5 * x * x / (s * s));
}`;

export const MARK =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> cacc: array<i32>;
@group(1) @binding(2) var<storage, read_write> mark: array<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.cdim.xyz)) { return; }
  let c = vec3i(g); var m = 0u;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    if (cacc[cidx(c + vec3i(x, y, z)) * 6u + 5u] > 0) { m = 1u; }
  } } }
  mark[cidx(c)] = m;
}`;

export const BLUR = (axis) =>
  COMMON +
  pk +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> src: array<u32>;
@group(1) @binding(2) var<storage, read_write> dst: array<u32>;
@group(1) @binding(3) var<storage, read> mark: array<u32>;
fn fetchV(c: vec3i) -> vec2f {
  let k = fidx(c);
  ${axis === 0 ? 'let nv = u.dim.x * u.dim.y * u.dim.z; return vec2f(f32(src[k]), f32(src[nv + k])) / FIX;' : 'return unp(src[k]);'}
}
@compute @workgroup_size(8, 8, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.dim.xyz)) { return; }
  let c = vec3i(g);
  if (mark[cidx(c / 4)] == 0u) { dst[fidx(c)] = 0u; return; }
  var e = vec3i(0); e[${axis}] = 1;
  let w1 = kern(1); let w2 = kern(2); let w3 = kern(3);
  let s = (fetchV(c) + (fetchV(c + e) + fetchV(c - e)) * w1 + (fetchV(c + e * 2) + fetchV(c - e * 2)) * w2 + (fetchV(c + e * 3) + fetchV(c - e * 3)) * w3) / (1.0 + 2.0 * (w1 + w2 + w3));
  dst[fidx(c)] = pack2x16float(s);
}`;

export const FINECOL =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> coreM: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> fcol: array<vec4f>;` +
  COREF +
  `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.dim.x || g.y >= u.dim.z) { return; }
  let xz = u.glo.xz + (vec2f(g.xy) + 0.5) * u.glo.w;
  var cm = coreAt(xz);
  let cl = colAt(xz);
  if (K_deckY() > -900.0 && cm.x > -900.0 && cl.y > K_deckY() - 1.0 && fract(cl.w * 0.5) > 0.47) {
    let n = vec2i(u.csz.xy); let q = (xz - u.core.xy) / u.core.z - 0.5; let c0 = vec2i(floor(q));
    var cov = 0.0; var ws = 0.0;
    for (var j = -1; j <= 2; j++) { for (var i = -1; i <= 2; i++) {
      let k = clamp(c0 + vec2i(i, j), vec2i(0), n - 1); let o = (k.x + n.x * k.y) * 2;
      let dd = vec2f(c0 + vec2i(i, j)) - q; let w = max(1.0 - dot(dd, dd) / 5.0, 0.0);
      let ck = coreM[o + 1]; let cv = coreM[o];
      ws += w;
      let onD = ck.y > K_deckY() - 1.0 && fract(ck.w * 0.5) > 0.47;
      if (onD || cv.x > K_deckY() - 1.0) { cov += w; }
    } }
    cov /= max(ws, 1e-4);
    if (cov < 0.99) {
      let dep = max(cm.x - K_deckY(), 0.0);
      cm.x = K_deckY() - 1.0 + (dep + 1.0) * smoothstep(0.4, 0.97, cov);
    }
  }
  fcol[g.x + u.dim.x * g.y] = vec4f(cm.x - u.core.w, cm.w, cl.y, cl.w);
}`;

export const BLURZ =
  COMMON +
  pk +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> src: array<u32>;
@group(1) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var<storage, read> fcol: array<vec4f>;
@group(1) @binding(4) var<storage, read> mark: array<u32>;
@group(1) @binding(5) var<storage, read_write> cf: array<vec4f>;
@group(1) @binding(6) var<storage, read> cacc: array<i32>;
@group(1) @binding(7) var cD: texture_storage_3d<rgba16float, write>;
var<workgroup> red: array<vec4f, 64>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let c = vec3i(g); let ci = cidx(vec3i(wg));
  var s = vec2f(0.0);
  if (mark[ci] != 0u) {
    let e = vec3i(0, 0, 1);
    let w1 = kern(1); let w2 = kern(2); let w3 = kern(3);
    s = (unp(src[fidx(c)]) + (unp(src[fidx(c + e)]) + unp(src[fidx(c - e)])) * w1 + (unp(src[fidx(c + e * 2)]) + unp(src[fidx(c - e * 2)])) * w2 + (unp(src[fidx(c + e * 3)]) + unp(src[fidx(c - e * 3)])) * w3) / (1.0 + 2.0 * (w1 + w2 + w3));
  }
  let wy = u.glo.y + (f32(c.y) + 0.5) * u.glo.w;
  let cm = fcol[g.x + u.dim.x * g.z]; let kc = cm.x;
  //
  let sg = u.glo.w * sqrt(K_smooth() * K_smooth() + 0.25);
  var fillc = 0.0;
  if (wy - kc < sg * 5.0) {
    fillc = 1.0 / (1.0 + exp(clamp((wy - kc) / sg * 1.7, -20.0, 20.0)));
    if (fillc > 0.001 && cm.z > -900.0 && cm.z < kc + 1.0) { fillc *= saturate((wy - (cm.z - 1.5)) / sg); }
  }
  let pa = s.y / max(s.x, 1e-3);
  let hiw = floor(cm.w / 32.0); let low_ = cm.w - 32.0 * hiw; let boil = floor(cm.w / 1024.0) / 7.0;
  let frs = floor(low_ * 0.5); let dk = low_ - 2.0 * frs;
  let ae = mix(cm.y, pa, saturate(s.x / 0.35) * select(mix(0.85, 0.5, dk), 1.0, u.csz.w == 0u));
  var d = max(s.x, fillc);
  let fresh = frs / 15.0;
  let over = wy - K_deckY();
  let fl = dk * (1.0 - smoothstep(13.0, 17.0, over)) * smoothstep(-3.0, -0.5, over);
  if (fl > 0.01 && d > 0.02 && d < 1.2) {
    //
    let wp = u.glo.xyz + (vec3f(c) + 0.5) * u.glo.w;
    let l = pat(patQ(wp, 0.0)).x;
    d = max(d + l * (0.09 + 0.12 * smoothstep(2.5, 5.0, over)) * K_lumps() * (1.0 - 0.6 * clearK()) * smoothstep(0.9, 1.0, dk) * fl * (1.0 - 0.3 * fresh) * smoothstep(0.02, 0.2, d), 0.0);
  }
  //
  let pile = K_swell() * smoothstep(2.0, 6.0, wy - K_seaY()) * (1.0 - fl) * select(0.0, 1.0, K_deckY() > -900.0);
  if (pile > 0.01 && d > 0.02 && d < 1.2) {
    let wp = u.glo.xyz + (vec3f(c) + 0.5) * u.glo.w;
    let q = alongW(wp) - vec3f(u.dlo.w * 6.0, 0.0, 0.0);
    let n1 = volNoise(q / 30.0); let n2 = volNoise(q / 13.0 + 0.3);
    d = max(d + ((n1.g - WM) * 1.0 + (n1.a - 0.5) * 0.8 + (n2.g - WM) * 0.6) * 0.35 * pile * smoothstep(0.02, 0.2, d), 0.0);
  }
  if (boil > 0.01 && d > 0.02 && d < 1.2) {
    //
    let wp = u.glo.xyz + (vec3f(c) + 0.5) * u.glo.w;
    let n1 = volNoise((wp - vec3f(0.0, u.dlo.w * 2.0, 0.0)) / 9.0);
    d = max(d + (n1.g - 0.45) * 0.6 * boil * K_boil() * smoothstep(0.02, 0.2, d), 0.0);
  }
  //
  let rk = runK();
  if (rk < 0.5 && d > 0.0 && cm.z > -900.0) {
    let on_ = runOn(cm.z, max(kc, wy), dk) * smoothstep(-3.0, -1.0, wy - cm.z);
    d *= mix(1.0, smoothstep(0.1, 0.5, rk), on_);
  }
  //
  textureStore(dst, c, vec4f(d, ae, min(s.x, 4.0), fl * (1.0 + fresh)));
  let d1 = min(d, 1.0);
  red[li] = vec4f(d1, d1 * ae, d, 0.0);
  workgroupBarrier();
  if (li < 8u) { var r = red[li * 8u]; for (var k = 1u; k < 8u; k++) { let v = red[li * 8u + k]; r = vec4f(r.xy + v.xy, max(r.z, v.z), 0.0); } red[li * 8u] = r; }
  workgroupBarrier();
  if (li == 0u) {
    var r = red[0]; for (var k = 1u; k < 8u; k++) { let v = red[k * 8u]; r = vec4f(r.xy + v.xy, max(r.z, v.z), 0.0); }
    let mean = r.x / 64.0;
    //
    let fd = min(f32(cacc[ci * 6u + 4u]) / 64.0 * u.tm.z / 64.0 * 1.6 * min(K_sheets(), 1.0) * min(rk, 1.0), 1.0);
    cf[ci] = vec4f(mean, r.y / max(r.x, 1e-4), r.z, fd);
    textureStore(cD, vec3i(wg), vec4f(mean + fd, 0.0, 0.0, 0.0));
  }
}`;

export const GATHER = (axis) =>
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> src: array<${axis === 0 ? 'i32' : 'vec4f'}>;
@group(1) @binding(2) var<storage, read> cf: array<vec4f>;
@group(1) @binding(3) var<storage, read_write> dst: array<vec4f>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.cdim.xyz)) { return; }
  let c = vec3i(g); var e = vec3i(0); e[${axis}] = 1;
  var v = vec4f(0.0); var s = vec4f(0.0); var mx = 0.0;
  for (var i = -2; i <= 2; i++) {
    let o = c + e * i;
    if (any(o < vec3i(0)) || any(o >= vec3i(u.cdim.xyz))) { continue; }
    let j = cidx(o); let w = exp(-0.4 * f32(i * i)); let w2 = w * w;
    ${
      axis === 0
        ? `let o6 = j * 6u;
    v += vec4f(f32(src[o6]), f32(src[o6 + 1u]), f32(src[o6 + 2u]), f32(src[o6 + 3u])) * w;
    s += vec4f(cf[j].x, f32(src[o6 + 4u]), 1.0, 0.0) * w2;
    if (abs(i) <= 1) { mx = max(mx, max(cf[j].z, select(0.0, 1e-3, cf[j].w > 0.0))); }`
        : `v += src[j * 2u] * w; let q = src[j * 2u + 1u]; s += vec4f(q.xyz, 0.0) * w2;
    if (abs(i) <= 1) { mx = max(mx, q.w); }`
    }
  }
  let k = cidx(c) * 2u; dst[k] = v; dst[k + 1u] = vec4f(s.xyz, mx);
}`;

export const LIGHT =
  '\n// #include gilair\n' +
  COMMON +
  KEYLIB +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> cf: array<vec4f>;
@group(1) @binding(2) var<storage, read> src: array<vec4f>;
@group(1) @binding(3) var outA: texture_storage_3d<rgba16float, write>;
@group(1) @binding(4) var outB: texture_storage_3d<rgba16float, write>;
@group(1) @binding(5) var<storage, read> coreM: array<vec4f>;
@group(1) @binding(6) var outC: texture_storage_3d<rgba16float, write>;
@group(1) @binding(7) var cD: texture_3d<f32>;` +
  COREF +
  `
fn Cl(p: vec3f) -> f32 { let q = p / vec3f(u.cdim.xyz); if (any(q < vec3f(0.0)) || any(q > vec3f(1.0))) { return 0.0; } return textureSampleLevel(cD, sampClamp, q, 0.0).x; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.cdim.xyz)) { return; }
  let c = vec3i(g); let k = cidx(c);
  let cs = u.glo.w * f32(u.cdim.w);
  let me = cf[k];
  var v = vec4f(0.0); var sm = vec3f(0.0); var mx = 0.0;
  for (var i = -2; i <= 2; i++) {
    let o = c + vec3i(0, 0, i);
    if (o.z < 0 || o.z >= i32(u.cdim.z)) { continue; }
    let j = cidx(o) * 2u; let w = exp(-0.4 * f32(i * i));
    v += src[j] * w; let q = src[j + 1u]; sm += q.xyz * w * w;
    if (abs(i) <= 1) { mx = max(mx, q.w); }
  }
  var vel = v.xyz / 16.0 / max(v.w / 64.0, 1e-3);
  let wpc = u.glo.xyz + (vec3f(c) + 0.5) * cs;
  let cm = coreAt(wpc.xz);
  if (u.csz.w == 1u && cm.x > -900.0) { vel = mix(vec3f(cm.y, 0.0, cm.z), vel, saturate(v.w / 64.0 / 6.0)); }
  var path = 0.0; var sky = 1.0; var key = 1.0; var fp = 0.0;
  if (mx > 0.0) {
  if (gairOn()) {
    key = seaKeySoft(wpc + vec3f(0.0, 0.8, 0.0));
    let gs = gairSurf(wpc);
    sky = clamp(0.72 + 0.6 * (gs.x - 1.0), 0.3, 1.0);
    path = -log(max(gs.y, 0.03)) / 0.6;
    fp = -log(clamp(0.5 + 0.75 * (gs.x - 0.75), 0.08, 1.0)) / 0.6 * K_wave();
  } else {
    key = seaKeySoft(wpc + vec3f(0.0, 0.8, 0.0));
    let pc = vec3f(c) + 0.5;
    let L = select(vec3f(0.0, 1.0, 0.0), frame.keyDir.xyz, frame.keyDir.w > 0.5);
    var d = 0.5; var st = 1.1;
    for (var i = 0; i < 9; i++) { path += Cl(pc + L * (d + st * 0.5)) * st * cs; d += st; st *= 1.3; }
    let FD = formDir(); d = 0.8; st = 1.2;
    for (var i = 0; i < 6; i++) { fp += Cl(pc + FD * (d + st * 0.5)) * st * cs; d += st; st *= 1.4; }
    sky = 0.0;
    for (var a = 0; a < 6; a++) {
      var dir = vec3f(0.0, 1.0, 0.0);
      if (a == 1) { dir = vec3f(0.85, 0.53, 0.0); } if (a == 2) { dir = vec3f(-0.85, 0.53, 0.0); } if (a == 3) { dir = vec3f(0.0, 0.53, 0.85); } if (a == 4) { dir = vec3f(0.0, 0.53, -0.85); } if (a == 5) { dir = normalize(vec3f(L.x, 0.6, L.z)); }
      var t = 0.0; d = 0.6; st = 1.2;
      for (var i = 0; i < 4; i++) { t += Cl(pc + dir * (d + st * 0.5)) * st * cs; d += st; st *= 1.6; }
      sky += (0.25 * exp(-t * 1.5) + 0.75 / (1.0 + t * 0.35)) * select(0.15, 0.25, a == 0);
    }
  }
  }
  textureStore(outA, c, vec4f(me.x + me.w, min(path, 200.0), sky, select(mx, 0.0, mx <= 1e-3)));
  textureStore(outB, c, vec4f(vel, me.y));
  let fr2 = sm.y / max(sm.z, 1e-4) / 64.0 * u.tm.z / 64.0 * 1.6 * min(runK(), 1.0);
  textureStore(outC, c, vec4f(sm.x / max(sm.z, 1e-4) + fr2, fr2, key, min(fp, 100.0)));
}`;
