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
  'spent',
  'lip',
  'face',
  'root',
  'gaps',
  'knee',
  'lean',
  'rootDark',
  'sea',
  'hw',
  'dirx',
  'dirz',
  'runWhite',
  'runSize',
  'runLift',
  'crest',
  'surge',
  'surgeWhite',
  'surgeForm',
  'runFlow',
  'runDark',
  'runLong',
  'solvedBed',
  'runSoft',
  'runClear',
  'runGloss',
  'runThread',
  'onRock',
  'runoff',
  'settles',
  'pad2',
  'pad3',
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
//
fn coreAt(xz: vec2f) -> vec4f {
  let q = (xz - u.core.xy) / u.core.z - 0.5;
  let n = vec2i(u.csz.xy);
  if (any(q < vec2f(-1.0)) || any(q > vec2f(n))) { return vec4f(-1000.0, 0.0, 0.0, 0.0); }
  let c = vec2i(floor(q)); let f = fract(q);
  var s = vec4f(0.0); var w = 0.0;
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1); let k = clamp(c + o, vec2i(0), n - 1);
    let v = coreM[(k.x + n.x * k.y) * 2];
    let ww = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    if (v.x > -900.0) { s += v * ww; w += ww; }
  }
  if (w < 0.35) { return vec4f(-1000.0, 0.0, 0.0, 0.0); }
  s /= w;
  return vec4f(s.x - (1.0 - w) * 2.0, s.yzw);
}
fn colAt(xz: vec2f) -> vec4f {
  let n = vec2i(u.csz.xy); let ci = clamp(vec2i(floor((xz - u.core.xy) / u.core.z)), vec2i(0), n - 1);
  return coreM[(ci.x + n.x * ci.y) * 2 + 1];
}`;

export const STATEF = /* wgsl */ `
fn stateAt(xz: vec2f) -> vec4f {
  let q = (xz - u.core.xy) / u.core.z - 0.5; let n = vec2i(u.csz.xy);
  let c = vec2i(floor(q)); let f = fract(q); let b = n.x * n.y * 2;
  let c0 = clamp(c, vec2i(0), n - 1); let c1 = clamp(c + 1, vec2i(0), n - 1);
  return mix(mix(coreM[b + c0.x + n.x * c0.y], coreM[b + c1.x + n.x * c0.y], f.x), mix(coreM[b + c0.x + n.x * c1.y], coreM[b + c1.x + n.x * c1.y], f.x), f.y);
}
fn bedAt(xz: vec2f) -> vec4f {
  let q = (xz - u.core.xy) / u.core.z - 0.5; let n = vec2i(u.csz.xy);
  let c = vec2i(floor(q)); let f = fract(q); let b = n.x * n.y * 3;
  let c0 = clamp(c, vec2i(0), n - 1); let c1 = clamp(c + 1, vec2i(0), n - 1);
  return mix(mix(coreM[b + c0.x + n.x * c0.y], coreM[b + c1.x + n.x * c0.y], f.x), mix(coreM[b + c0.x + n.x * c1.y], coreM[b + c1.x + n.x * c1.y], f.x), f.y);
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
  var a = mix(a0, a1, cw);
  let b = vec4f(cs1(cn * 10u + i), mix(cs1(cn * 8u + i), cs1(cn * 9u + i), cw), 0.0, 0.0);
  let xz = u.core.xy + (vec2f(f32(i % n.x), f32(i / n.x)) + 0.5) * u.core.z;
  var top = select(-1000.0, a.x + b.y, a.x > -900.0);
  var k = 1.0; var sea = 0.0;
  if (u.csz.z == 1u) {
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
  let s0 = (cn * 11u + 3u) / 4u + i; cout[cn * 2u + i] = mix(cin[s0], cin[s0 + cn], u.tm.x);
  let e0 = ((cn * 11u + 3u) / 4u + cn * 3u) * 4u + i;
  cout[cn * 3u + i] = vec4f(cin[s0 + cn * 2u].xyz, mix(cs1(e0), cs1(e0 + cn), u.tm.x));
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
  let cm = coreAt(xz);
  fcol[g.x + u.dim.x * g.y] = vec4f(cm.x - u.core.w, cm.w, colAt(xz).y, 0.0);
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
  let ae = mix(cm.y, pa, saturate(s.x / 0.35) * select(0.85, 1.0, u.csz.w == 0u));
  let d = max(s.x, fillc);
  textureStore(dst, c, vec4f(d, ae, min(s.x, 4.0), 0.0));
  let d1 = min(d, 1.0);
  red[li] = vec4f(d1, d1 * ae, d, 0.0);
  workgroupBarrier();
  if (li < 8u) { var r = red[li * 8u]; for (var k = 1u; k < 8u; k++) { let v = red[li * 8u + k]; r = vec4f(r.xy + v.xy, max(r.z, v.z), 0.0); } red[li * 8u] = r; }
  workgroupBarrier();
  if (li == 0u) {
    var r = red[0]; for (var k = 1u; k < 8u; k++) { let v = red[k * 8u]; r = vec4f(r.xy + v.xy, max(r.z, v.z), 0.0); }
    let mean = r.x / 64.0;
    //
    let fd = min(f32(cacc[ci * 6u + 4u]) / 64.0 * u.tm.z / 64.0 * 1.6 * min(K_sheets(), 1.0), 1.0);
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
    var d = 0.5; var st = 0.75;
    for (var i = 0; i < 14; i++) { path += Cl(pc + L * (d + st * 0.5)) * st * cs; d += st; st *= 1.18; }
    let FD = formDir(); d = 0.8; st = 0.8;
    for (var i = 0; i < 9; i++) { fp += Cl(pc + FD * (d + st * 0.5)) * st * cs; d += st; st *= 1.25; }
    sky = 0.0;
    for (var a = 0; a < 6; a++) {
      var dir = vec3f(0.0, 1.0, 0.0);
      if (a == 1) { dir = vec3f(0.85, 0.53, 0.0); } if (a == 2) { dir = vec3f(-0.85, 0.53, 0.0); } if (a == 3) { dir = vec3f(0.0, 0.53, 0.85); } if (a == 4) { dir = vec3f(0.0, 0.53, -0.85); } if (a == 5) { dir = normalize(vec3f(L.x, 0.6, L.z)); }
      var t = 0.0; d = 0.6; st = 0.8;
      for (var i = 0; i < 7; i++) { t += Cl(pc + dir * (d + st * 0.5)) * st * cs; d += st; st *= 1.3; }
      sky += (0.25 * exp(-t * 1.5) + 0.75 / (1.0 + t * 0.35)) * select(0.15, 0.25, a == 0);
    }
  }
  }
  textureStore(outA, c, vec4f(me.x + me.w, min(path, 200.0), sky, select(mx, 0.0, mx <= 1e-3)));
  textureStore(outB, c, vec4f(vel, me.y));
  let fr2 = sm.y / max(sm.z, 1e-4) / 64.0 * u.tm.z / 64.0 * 1.6;
  textureStore(outC, c, vec4f(sm.x / max(sm.z, 1e-4) + fr2, fr2, key, min(fp, 100.0)));
}`;

export const CLUMP = /* wgsl */ `
fn clump1(q: vec3f, size: f32) -> vec4f {
  let m = q * vec3f(1.0, 0.62, 1.0) / (size * 6.0);
  let w = volNoise(m * 0.43 + vec3f(0.31, 0.17, 0.53));
  let r = m + (w.a - 0.5) * vec3f(0.12, 0.2, -0.12);
  let a = volNoise(r);
  let b = volNoise(r * 2.3 + vec3f(0.7, 0.1, 0.4));
  let broad = (w.a - 0.5) * 5.0;
  let fine = (b.g - 0.5) * 4.0 + (b.a - 0.5) * 2.0;
  let bil = (a.g - 0.5) * 4.5;
  return vec4f(clamp((a.a - 0.5) * 4.0 + bil * 0.6 + fine * 0.45 + broad * 0.6, -2.0, 2.0), fine, broad, bil);
}
fn clumpAt(p: vec3f, v: vec3f, size: f32) -> vec4f {
  let per = 0.7; let t = u.dlo.w / per + volNoise(p / 60.0).a * 1.5;
  let a = fract(t); let b = fract(t + 0.5);
  let w = smoothstep(0.25, 0.75, 1.0 - abs(2.0 * a - 1.0));
  let oa = fract(floor(t) * vec3f(0.371, 0.713, 0.529)) * 50.0; let ob = fract(floor(t + 0.5) * vec3f(0.613, 0.291, 0.877)) * 50.0 + 17.0;
  if (w > 0.95) { return clump1(p - v * (a - 0.5) * per + oa, size); }
  if (w < 0.05) { return clump1(p - v * (b - 0.5) * per + ob, size); }
  return mix(clump1(p - v * (b - 0.5) * per + ob, size), clump1(p - v * (a - 0.5) * per + oa, size), w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn froth(tex: f32, white: f32, crisp: f32) -> vec2f {
  let th = (0.5 - white) * 2.6;
  return vec2f(smoothstep(th - crisp, th + crisp, tex), smoothstep(th, th + 1.2, tex));
}
fn softTop(c: vec3f, k: f32) -> vec3f {
  let l = luminance(c); let k0 = k * 0.6;
  if (l <= k0) { return c; }
  let x = (l - k0) / (k - k0);
  return c * ((k0 + (k - k0) * x / (1.0 + x)) / l);
}
`;

export const FLOWF = /* wgsl */ `
fn flow1(q: vec2f, size: f32, long_: f32, o: f32) -> vec4f {
  let m = vec2f(q.x / (size * 8.0), q.y / (size * 8.0 * long_)) + vec2f(o, o * 0.37);
  let w = texNoise(m * vec2f(0.37, 0.8) + vec2f(0.17, 0.61)).r - 0.5;
  let r = m + vec2f(w * 0.05, w * 0.08);
  let a = texNoise(r);
  let b = texNoise(vec2f(r.x * 2.3, r.y * 2.0) + vec2f(0.43, 0.29));
  let c = texNoise(vec2f(q.x / (size * 7.0), q.y / (size * 7.0 * 1.5)) + vec2f(w * 0.1, o));
  let broad = w * 4.0;
  let fine = (b.r - 0.5) * 4.0;
  let lace = 1.0 - smoothstep(0.0, 0.5, c.b);
  let churn = (0.45 - a.g) * 3.0;
  return vec4f(clamp((a.r - 0.5) * 4.5 + churn * 0.4 + broad * 0.45 + fine * 0.35, -2.0, 2.0), fine, broad, lace);
}
fn flowAt2(p: vec3f, dir: vec2f, fall: f32, speed: f32, size: f32, long_: f32) -> vec4f {
  let ang = atan2(dir.y, dir.x) * 1.2732395;
  let i0 = floor(ang); let fr = smoothstep(0.3, 0.7, ang - i0);
  let t = u.dlo.w * speed;
  var s = vec4f(0.0); var n = 0.0;
  for (var k = 0; k < 2; k++) {
    let w = select(1.0 - fr, fr, k == 1);
    if (w < 0.02) { continue; }
    let id = i0 + f32(k); let a = id * 0.7853982;
    let d = vec2f(cos(a), sin(a));
    let q = vec2f(dot(p.xz, vec2f(-d.y, d.x)), dot(p.xz, d) - p.y * fall - t);
    s += flow1(q, size, long_, fract(id * 0.618 + 8.0) * 3.0) * w; n += w * w;
  }
  let g = inverseSqrt(max(n, 1e-3));
  return vec4f(s.xyz * g, s.w);
}
`;

export const RUNF = /* wgsl */ `
fn runFlow(p: vec3f, dir: vec2f, size: f32) -> vec4f {
  let d = select(vec2f(-K_dirx(), -K_dirz()), dir, dot(dir, dir) > 0.01);
  return flowAt2(p, d, 0.8, 4.5 * K_runFlow(), size, 2.8 * K_runLong());
}
fn runFroth(f: vec4f, churn: f32, inner: f32) -> vec2f {
  let c = saturate(churn);
  let tex = f.x + (f.w - 0.4) * 0.5;
  let soft = 0.3 * K_runSoft();
  let th = mix(2.2, -0.35, c) + (1.0 - inner) * 0.7;
  let white = smoothstep(th - soft, th + soft, tex) * smoothstep(0.05, 0.3, c);
  let dens = smoothstep(th - 0.2, th + 1.2, tex);
  let thr = (1.0 - smoothstep(0.04, 0.16 + 0.1 * c, abs(f.y * 0.9 + f.x * 0.25 - 0.15))) * smoothstep(-0.3, 0.6, f.z + f.x * 0.6);
  let lace = smoothstep(0.55, 0.9, f.w) * smoothstep(0.2, 1.0, f.x) * 0.5;
  let threads = max(thr * 0.75, lace) * K_runThread() * smoothstep(0.1, 0.6, inner);
  return vec2f(saturate(max(white * (0.75 + 0.25 * dens), threads)), max(dens * white, thr * 0.3));
}
`;
