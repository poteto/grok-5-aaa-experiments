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
  'x1',
  'x2',
  'x3',
  'x4',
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
`;

export const PLACE = /* wgsl */ `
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

export const COLS = (seam) =>
  COMMON +
  seam +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> cin: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> cout: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = u.csz.xy; let i = g.x; if (i >= n.x * n.y) { return; }
  var a = cin[i * 2u]; let b = cin[i * 2u + 1u];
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
}`;

export const SPLAT = (seam) =>
  COMMON +
  seam +
  PLACE +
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
}`;

const pk = /* wgsl */ `
fn unp(v: u32) -> vec2f { return unpack2x16float(v); }
fn kern(i: i32) -> f32 {
  let s = K_smooth(); let x = f32(i);
  return exp(-0.5 * x * x / (s * s));
}`;
export const BLUR = (axis, seam = '') =>
  COMMON +
  pk +
  seam +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> src: array<u32>;
${axis < 2 ? '@group(1) @binding(2) var<storage, read_write> dst: array<u32>;' : '@group(1) @binding(2) var dst: texture_storage_3d<rgba16float, write>;\n@group(1) @binding(3) var<storage, read> coreM: array<vec4f>;' + COREF}
fn fetchV(c: vec3i) -> vec2f {
  let k = fidx(c);
  ${axis === 0 ? 'let nv = u.dim.x * u.dim.y * u.dim.z; return vec2f(f32(src[k]), f32(src[nv + k])) / FIX;' : 'return unp(src[k]);'}
}
@compute @workgroup_size(8, 8, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.dim.xyz)) { return; }
  let c = vec3i(g);
  var e = vec3i(0); e[${axis}] = 1;
  var s = vec2f(0.0); var ws = 0.0;
  for (var i = -3; i <= 3; i++) { let w = kern(i); s += fetchV(c + e * i) * w; ws += w; }
  s /= ws;
  ${
    axis < 2
      ? 'dst[fidx(c)] = pack2x16float(s);'
      : `
  let wp = u.glo.xyz + (vec3f(c) + 0.5) * u.glo.w;
  let cm = coreAt(wp.xz); let kc = cm.x - u.core.w;
  let sg = u.glo.w * sqrt(K_smooth() * K_smooth() + 0.25);
  var fillc = 1.0 / (1.0 + exp(clamp((wp.y - kc) / sg * 1.7, -20.0, 20.0)));
  if (fillc > 0.001) {
    let bed = colAt(wp.xz).y;
    if (bed > -900.0 && bed < kc + 1.0) { fillc *= saturate((wp.y - (bed - 1.5)) / sg); }
  }
  let pa = s.y / max(s.x, 1e-3);
  let ae = mix(cm.w, pa, saturate(s.x / 0.35) * select(0.85, 1.0, u.csz.w == 0u));
  textureStore(dst, c, vec4f(max(s.x, fillc), ae, min(s.x, 4.0), 0.0));`
  }
}`;

export const COARSE =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var fine: texture_3d<f32>;
@group(1) @binding(2) var<storage, read_write> cf: array<vec4f>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.cdim.xyz)) { return; }
  let F = i32(u.cdim.w); let b = vec3i(g) * F;
  var s = 0.0; var a = 0.0; var mx = 0.0; var fd = 0.0;
  for (var z = 0; z < F; z++) { for (var y = 0; y < F; y++) { for (var x = 0; x < F; x++) {
    let v = textureLoad(fine, b + vec3i(x, y, z), 0).xy;
    let d = min(v.x, 1.0); s += d; a += d * v.y; mx = max(mx, v.x);
  } } }
  let inv = 1.0 / f32(F * F * F);
  cf[cidx(vec3i(g))] = vec4f(s * inv, a / max(s, 1e-4), mx, 0.0);
}`;

export const LIGHT =
  '\n// #include gilair\n' +
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<storage, read> cf: array<vec4f>;
@group(1) @binding(2) var<storage, read> cacc: array<i32>;
@group(1) @binding(3) var outA: texture_storage_3d<rgba16float, write>;
@group(1) @binding(4) var outB: texture_storage_3d<rgba16float, write>;
@group(1) @binding(5) var<storage, read> coreM: array<vec4f>;
@group(1) @binding(6) var outC: texture_storage_3d<rgba16float, write>;` +
  COREF +
  `
fn freeD(j: u32) -> f32 { let F = f32(u.cdim.w); return min(f32(cacc[j * 6u + 4u]) / 64.0 * u.tm.z / (F * F * F) * 1.6 * min(K_sheets(), 1.0), 1.0); }
fn C(c: vec3i) -> vec4f { if (any(c < vec3i(0)) || any(c >= vec3i(u.cdim.xyz))) { return vec4f(0.0); } let j = cidx(c); let v = cf[j]; return vec4f(v.x + freeD(j), v.yzw); }
fn Cl(p: vec3f) -> vec2f {
  let q = p - 0.5; let c = vec3i(floor(q)); let f = fract(q);
  return mix(mix(mix(C(c).xy, C(c + vec3i(1, 0, 0)).xy, f.x), mix(C(c + vec3i(0, 1, 0)).xy, C(c + vec3i(1, 1, 0)).xy, f.x), f.y),
             mix(mix(C(c + vec3i(0, 0, 1)).xy, C(c + vec3i(1, 0, 1)).xy, f.x), mix(C(c + vec3i(0, 1, 1)).xy, C(c + vec3i(1, 1, 1)).xy, f.x), f.y), f.z);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= u.cdim.xyz)) { return; }
  let c = vec3i(g); let k = cidx(c);
  let cs = u.glo.w * f32(u.cdim.w);
  let me = C(c);
  var mx = 0.0; var fd = 0.0; var vel = vec3f(0.0); var vw = 0.0; var sm = vec2f(0.0); var sw = 0.0;
  for (var z = -2; z <= 2; z++) { for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let o = c + vec3i(x, y, z);
    if (any(o < vec3i(0)) || any(o >= vec3i(u.cdim.xyz))) { continue; }
    let j = cidx(o);
    if (max(max(abs(x), abs(y)), abs(z)) <= 1) { mx = max(mx, cf[j].z); fd = max(fd, freeD(j)); }
    let wgt = exp(-0.4 * f32(x * x + y * y + z * z));
    let o6 = j * 6u; vel += vec3f(f32(cacc[o6]), f32(cacc[o6 + 1u]), f32(cacc[o6 + 2u])) * wgt; vw += f32(cacc[o6 + 3u]) * wgt;
    let w2 = wgt * wgt; sm += vec2f(cf[j].x, f32(cacc[o6 + 4u])) * w2; sw += w2;
  } } }
  vel = vel / 16.0 / max(vw / 64.0, 1e-3);
  let wpc = u.glo.xyz + (vec3f(c) + 0.5) * cs;
  let cm = coreAt(wpc.xz);
  if (u.csz.w == 1u && cm.x > -900.0) { vel = mix(vec3f(cm.y, 0.0, cm.z), vel, saturate(vw / 64.0 / 6.0)); }
  var path = 0.0; var sky = 1.0;
  if (mx > 0.0 || fd > 0.0) {
  if (gairOn()) {
    let gs = gairSurf(wpc);
    sky = clamp(0.72 + 0.6 * (gs.x - 1.0), 0.3, 1.0);
    path = -log(max(gs.y, 0.03)) / 0.6;
  } else {
    let pc = vec3f(c) + 0.5;
    let L = select(vec3f(0.0, 1.0, 0.0), frame.keyDir.xyz, frame.keyDir.w > 0.5);
    var d = 0.5; var st = 0.75;
    st = 1.1; for (var i = 0; i < 9; i++) { path += Cl(pc + L * (d + st * 0.5)).x * st * cs; d += st; st *= 1.3; }
    sky = 0.0;
    for (var a = 0; a < 6; a++) {
      var dir = vec3f(0.0, 1.0, 0.0);
      if (a == 1) { dir = vec3f(0.85, 0.53, 0.0); } if (a == 2) { dir = vec3f(-0.85, 0.53, 0.0); } if (a == 3) { dir = vec3f(0.0, 0.53, 0.85); } if (a == 4) { dir = vec3f(0.0, 0.53, -0.85); } if (a == 5) { dir = normalize(vec3f(L.x, 0.6, L.z)); }
      var t = 0.0; d = 0.6; st = 1.1;
      for (var i = 0; i < 5; i++) { t += Cl(pc + dir * (d + st * 0.5)).x * st * cs; d += st; st *= 1.45; }
      sky += (0.25 * exp(-t * 1.5) + 0.75 / (1.0 + t * 0.35)) * select(0.15, 0.25, a == 0);
    }
  }
  }
  textureStore(outA, c, vec4f(me.x, min(path, 200.0), sky, mx));
  textureStore(outB, c, vec4f(vel, me.y));
  let F = f32(u.cdim.w);
  let fr2 = sm.y / max(sw, 1e-4) / 64.0 * u.tm.z / (F * F * F) * 1.6;
  textureStore(outC, c, vec4f(sm.x / max(sw, 1e-4) + fr2, fr2, 0.0, 0.0));
}`;
