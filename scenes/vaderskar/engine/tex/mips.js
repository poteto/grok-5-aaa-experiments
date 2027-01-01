export const NSRC = 10;

export const CH = {
  r: 0,
  g: 1,
  b: 2,
  alpha: 3,
  nx: 4,
  ny: 5,
  nz: 6,
  rough: 7,
  ao: 8,
  height: 9,
  mask: 10,
  metal: 11,
  mask2: 12,
  mask3: 13,
  wt: 14,
};
export const NCH = 15;
export const MODE = { mat: 0, color: 1, data: 2, normal: 3, nr: 4 };
export const F_CUT = 1,
  F_DERIVE = 2,
  F_WRAP = 4,
  F_FLIPY = 8,
  F_EXTRA = 16,
  F_KEEPZ = 32,
  F_WEIGHT = 64,
  F_COVER = 128,
  F_MONO = 256,
  F_WT = 512,
  F_PREMUL = 1024,
  F_COMPACT = 2048,
  F_LIN = 4096,
  F_MAX = 8192,
  F_MIN = 16384;

const srcDecl = Array.from(
  { length: NSRC },
  (_, i) => `@group(0) @binding(${i + 10}) var s${i}: texture_2d<f32>;`,
).join('\n');
const srcCase = Array.from(
  { length: NSRC },
  (_, i) => `case ${i}u: { return textureSampleLevel(s${i}, smp, uv, 0.0); }`,
).join(' ');

const COMMON = /*wgsl*/ `
struct In { a: vec4f, r: vec4f };
struct U {
  size: vec4u,
  k: vec4f,
  k2: vec4f,
  ins: array<In, ${NCH}>,
};
struct L { w: u32, h: u32, pw: u32, ph: u32, src: u32, dst: u32, level: u32, pad: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<uniform> l: L;
@group(0) @binding(2) var<storage, read_write> aux: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> hist: array<atomic<u32>>;
@group(0) @binding(4) var o0: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(5) var o1: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var o2: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(8) var o3: texture_storage_2d<rgba8unorm, write>;
fn has(f: u32) -> bool { return (u.size.w & f) != 0u; }
fn dec(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f {
  let x = clamp(c, vec3f(), vec3f(1.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}
struct S { c: vec3f, a: f32, n: vec3f, a2: f32, ao: f32, h: f32, m: vec4f, wt: f32 };
fn swapA(v: vec4f) -> vec4f { var o = v; let k = u32(u.k2.z); if (k < 3u) { o[k] = v.w; o.w = v[k]; } return o; }

fn widen(s: S) -> f32 {
  let len = clamp(length(s.n), 0.05, 1.0);
  let v = min(2.0 * (1.0 - len) / len * u.k.y, 0.5);
  return sqrt(sqrt(min(s.a2 + v, 1.0)));
}
fn unit(n: vec3f) -> vec3f {
  let d = dot(n, n); return select(vec3f(0.0, 0.0, 1.0), n * inverseSqrt(max(d, 1e-12)), d > 1e-10);
}
fn cover(a: f32, p: vec2u) -> f32 {
  if (!has(${F_COVER}u) || l.level == 0u) { return a; }
  let t = bitcast<f32>(atomicLoad(&hist[8192u + l.level]));
  let c = u.k.x;
  if (t <= 0.0) { return a; }
  let hi = c + 0.5 / 255.0 + 0.004;
  var on = a >= t;
  let tie = bitcast<f32>(atomicLoad(&hist[8208u + l.level]));
  if (tie > 0.0 && a >= t && a < t + 1.0 / 511.0) {
    let q = (p.x & 3u) | ((p.y & 3u) << 2u);
    var bay = array<f32, 16>(0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
    on = (bay[q] + 0.5) / 16.0 < tie;
    if (!on) { return max(c - 0.008, 0.0); }
  }
  if (on) { return mix(min(hi, 1.0), 1.0, saturate((a - t) / max(1.0 - t, 1e-3))); }
  return saturate(a / t) * max(c - 0.008, 0.0);
}
fn emit(p: vec2u, s: S) {
  let mode = u.size.z;
  switch mode {
    case 0u: {
      let n = unit(s.n);
      textureStore(o0, p, vec4f(enc(s.c), select(s.h, cover(s.a, p), has(${F_CUT}u))));
      if (has(${F_COMPACT}u)) {
        textureStore(o1, p, vec4f(n.xy * 0.5 + 0.5, widen(s), s.ao));
        textureStore(o2, p, vec4f(s.m));
      } else {
        textureStore(o1, p, vec4f(n.xy * 0.5 + 0.5, 0.0, 1.0));
        textureStore(o2, p, vec4f(widen(s), s.ao, s.m.x, s.m.y));
      }
      if (has(${F_EXTRA}u)) { textureStore(o3, p, vec4f(s.m.z, s.m.w, s.h, 0.0)); }
    }
    case 1u: { let a = cover(s.a, p); textureStore(o0, p, vec4f(enc(select(s.c, s.c * a, has(${F_PREMUL}u))), a)); }
    case 2u: {
      if (has(256u)) { textureStore(o0, p, vec4f(cover(s.a, p))); } else {
        let a = cover(s.a, p); textureStore(o0, p, swapA(vec4f(select(s.c, s.c * a, has(${F_PREMUL}u)), a)));
      }
    }
    case 3u: { textureStore(o0, p, vec4f(unit(s.n) * 0.5 + 0.5, widen(s))); }
    default: { textureStore(o0, p, vec4f(unit(s.n).xy * 0.5 + 0.5, widen(s), s.ao)); }
  }
}
`;

const GATHER =
  COMMON +
  /*wgsl*/ `
@group(0) @binding(7) var smp: sampler;
${srcDecl}
fn tap(i: u32, uv: vec2f) -> vec4f { switch i { ${srcCase} default: { return vec4f(); } } }
fn at(i: u32, uv: vec2f) -> f32 {
  let I = u.ins[i];
  if (I.a.x < 0.0) { return I.a.w; }
  let q = I.r.xy + uv * I.r.zw;
  let n = i32(u.k2.y);
  var v = 0.0;
  if (n <= 1) { v = tap(u32(I.a.x), q)[u32(I.a.y)]; }
  else {
    let px = I.r.zw / vec2f(u.size.xy);
    let lin = i < 3u && u.size.z <= 1u && !has(${F_LIN}u);
    for (var y = 0; y < 4; y++) { if (y >= n) { break; } for (var x = 0; x < 4; x++) { if (x >= n) { break; }
        let o = (vec2f(f32(x), f32(y)) + 0.5) / f32(n) - 0.5;
        let t = tap(u32(I.a.x), q + o * px)[u32(I.a.y)];
        v += select(t, dec(vec3f(t)).x, lin);
      }
    }
    v /= f32(n * n);
    if (lin) { v = enc(vec3f(v)).x; }
  }
  return v * I.a.z + I.a.w;
}
fn edge(uv: vec2f) -> vec2f { return select(clamp(uv, vec2f(), vec2f(1.0)), fract(uv), has(${F_WRAP}u)); }
fn uvOf(p: vec2u) -> vec2f {
  var uv = (vec2f(p) + 0.5) / vec2f(u.size.xy); if (has(${F_FLIPY}u)) { uv.y = 1.0 - uv.y; }
  return uv;
}
var<workgroup> cnt: atomic<u32>;
@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { atomicStore(&cnt, 0u); }
  workgroupBarrier();
  if (g.x < u.size.x && g.y < u.size.y) {
    let uv = uvOf(g.xy);
    var s: S;
    let mode = u.size.z;
    s.c = vec3f(at(0u, uv), at(1u, uv), at(2u, uv));
    if (mode <= 1u && !has(${F_LIN}u)) { s.c = dec(saturate(s.c)); }
    s.a = saturate(at(3u, uv));
    s.wt = s.a;
    if (has(${F_WT}u)) { s.wt = saturate(at(14u, uv)); }
    s.h = saturate(at(9u, uv));
    var n = vec3f(0.0, 0.0, 1.0);
    if (mode != 1u && mode != 2u) {
      if (has(${F_DERIVE}u)) {
        let e = 1.0 / vec2f(u.size.xy);
        let dx = at(9u, edge(uv + vec2f(e.x, 0.0))) - at(9u, edge(uv - vec2f(e.x, 0.0)));
        let dy = at(9u, edge(uv + vec2f(0.0, e.y))) - at(9u, edge(uv - vec2f(0.0, e.y)));
        n = unit(vec3f(-dx * 0.5 * u.k.z, select(dy, -dy, has(8u)) * 0.5 * u.k.w, 1.0));
      } else {
        let xy = vec2f(at(4u, uv), at(5u, uv)) * 2.0 - 1.0;
        var z = sqrt(max(1.0 - dot(xy, xy), 0.0));
        if (has(${F_KEEPZ}u)) { z = at(6u, uv) * 2.0 - 1.0; }
        n = unit(vec3f(xy, max(z, 0.02)));
      }
      if (u.k2.x != 1.0) { n = unit(vec3f(n.xy * u.k2.x, n.z)); }
      let r = saturate(at(7u, uv)); let r2 = r * r; s.a2 = r2 * r2;
      s.ao = saturate(at(8u, uv));
    }
    s.n = n;
    if (mode == 0u) { s.m = saturate(vec4f(at(10u, uv), at(11u, uv), at(12u, uv), at(13u, uv))); }
    if (has(${F_COVER}u) && s.a >= u.k.x) { atomicAdd(&cnt, 1u); }
    emit(g.xy, s);
    if (has(${F_WT}u)) { textureStore(o1, g.xy, vec4f(s.wt)); }
  }
  workgroupBarrier();
  if (li == 0u && has(${F_COVER}u)) { atomicAdd(&hist[8191u], atomicLoad(&cnt)); }
}
`;

const ALPHA = /*wgsl*/ `
struct L { w: u32, h: u32, pw: u32, ph: u32, src: u32, dst: u32, level: u32, pad: u32 };
@group(0) @binding(0) var<uniform> l: L;
@group(0) @binding(1) var<storage, read_write> pyr: array<f32>;
@group(0) @binding(2) var<storage, read_write> hist: array<atomic<u32>>;
@group(0) @binding(3) var top: texture_2d<f32>;
@group(0) @binding(4) var<uniform> k: vec4f;
fn fetchT(x: u32, y: u32) -> f32 {
  let c = vec2u(min(x, l.pw - 1u), min(y, l.ph - 1u));
  if (l.level == 1u) { return textureLoad(top, c, 0)[u32(k.w)]; }
  return pyr[l.src + c.y * l.pw + c.x];
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= l.w || g.y >= l.h) { return; }
  let p = g.xy * 2u;
  let a = 0.25 * (fetchT(p.x, p.y) + fetchT(p.x + 1u, p.y) + fetchT(p.x, p.y + 1u) + fetchT(p.x + 1u, p.y + 1u));
  pyr[l.dst + g.y * l.w + g.x] = a;
  atomicAdd(&hist[l.level * 512u + min(u32(a * 511.0 + 0.5), 510u)], 1u);
}
@compute @workgroup_size(16) fn solve(@builtin(global_invocation_id) g: vec3u) {
  let lv = g.x; if (lv == 0u || lv >= u32(k.z)) { return; }
  let target_ = f32(atomicLoad(&hist[8191u])) / k.y;
  var total = 0u; for (var i = 0u; i < 511u; i++) { total += atomicLoad(&hist[lv * 512u + i]); }
  let want = target_ * f32(total);
  var t = 0.0; var tie = 0.0;
  if (target_ > 0.0 && target_ < 1.0) {
    var acc = 0.0; t = 0.5 / 511.0;
    for (var i = 510; i > 0; i--) {
      let c = f32(atomicLoad(&hist[lv * 512u + u32(i)]));
      if (c > 0.0 && acc + c >= want) {
        let share = (want - acc) / c;
        t = (f32(i) - 0.5) / 511.0;
        if (share < 0.97) { if (share > 0.03) { tie = share; } else { t = (f32(i) + 0.5) / 511.0; } }
        break;
      }
      acc += c;
    }
  }
  atomicStore(&hist[8192u + lv], bitcast<u32>(t));
  atomicStore(&hist[8208u + lv], bitcast<u32>(tie));
}
`;

const DOWN =
  COMMON +
  /*wgsl*/ `
@group(0) @binding(7) var i0: texture_2d<f32>;
@group(0) @binding(9) var i1: texture_2d<f32>;
@group(0) @binding(10) var i2: texture_2d<f32>;
@group(0) @binding(11) var i3: texture_2d<f32>;
fn nz(xy: vec2f) -> vec3f { return unit(vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)))); }
fn a2of(r: f32) -> f32 { let q = r * r; return q * q; }
fn fetchT(x: u32, y: u32) -> S {
  let c = vec2u(min(x, l.pw - 1u), min(y, l.ph - 1u));
  let t0 = textureLoad(i0, c, 0);
  var s: S; s.n = vec3f(0.0, 0.0, 1.0);
  let mode = u.size.z;
  var len = 1.0;
  switch mode {
    case 0u: {
      let t1 = textureLoad(i1, c, 0); let t2 = textureLoad(i2, c, 0);
      s.c = dec(t0.rgb);
      if (has(${F_CUT}u)) { s.a = t0.a; } else { s.h = t0.a; s.a = 1.0; }
      s.n = nz(t1.xy * 2.0 - 1.0);
      if (has(${F_COMPACT}u)) { s.a2 = a2of(t1.z); s.ao = t1.w; s.m = t2; }
      else { s.a2 = a2of(t2.x); s.ao = t2.y; s.m = vec4f(t2.z, t2.w, 0.0, 0.0); }
      if (has(${F_EXTRA}u)) {
        let t3 = textureLoad(i3, c, 0); if (!has(${F_COMPACT}u)) { s.m = vec4f(t2.z, t2.w, t3.x, t3.y); }
        if (has(${F_CUT}u)) { s.h = t3.z; }
      }
    }
    case 1u: { s.c = dec(t0.rgb); s.a = t0.a; }
    case 2u: { let t = swapA(t0); s.c = t.rgb; s.a = t.a; }
    case 3u: { s.n = unit(t0.xyz * 2.0 - 1.0); s.a2 = a2of(t0.w); s.a = 1.0; }
    default: { s.n = nz(t0.xy * 2.0 - 1.0); s.a2 = a2of(t0.z); s.ao = t0.w; s.a = 1.0; }
  }
  if (has(${F_PREMUL}u)) { s.c = select(vec3f(), min(s.c / max(s.a, 1e-3), vec3f(1.0)), s.a > 0.0); }
  s.wt = s.a;
  if (has(${F_WT}u) && l.level == 1u) { s.wt = textureLoad(i1, c, 0).x; }
  if (l.level > 1u) {
    let q = aux[l.src + c.y * l.pw + c.x]; let A = unpack2x16float(q.x); let B = unpack2x16float(q.y);
    len = 1.0 - A.x; s.a2 = A.y * A.y; s.a = B.x; s.wt = B.y;
  }
  s.n *= len;
  return s;
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= l.w || g.y >= l.h) { return; }
  let p = g.xy * 2u;
  var q = array<S, 4>(fetchT(p.x, p.y), fetchT(p.x + 1u, p.y), fetchT(p.x, p.y + 1u), fetchT(p.x + 1u, p.y + 1u));
  var s: S; var wsum = 0.0;
  for (var i = 0; i < 4; i++) {
    let w = select(1.0, q[i].wt + 0.002, has(${F_WEIGHT | F_WT}u));
    s.c += q[i].c * w; s.n += q[i].n * w; s.a2 += q[i].a2 * w; s.ao += q[i].ao * w; s.h += q[i].h * w;
    s.m += q[i].m * w;
    s.a += q[i].a * select(0.25, w, has(${F_WT}u)); s.wt += q[i].wt * 0.25; wsum += w;
  }
  let iw = 1.0 / wsum;
  s.c *= iw; s.n *= iw; s.a2 *= iw; s.ao *= iw; s.h *= iw; s.m *= iw;
  if (has(${F_WT}u)) { s.a *= iw; }
  if (has(${F_MAX}u)) {
    s.c = max(max(q[0].c, q[1].c), max(q[2].c, q[3].c)); s.a = max(max(q[0].a, q[1].a), max(q[2].a, q[3].a));
  }
  if (has(${F_MIN}u)) {
    s.c = min(min(q[0].c, q[1].c), min(q[2].c, q[3].c)); s.a = min(min(q[0].a, q[1].a), min(q[2].a, q[3].a));
  }
  aux[l.dst + g.y * l.w + g.x] = vec2u(pack2x16float(vec2f(max(1.0 - length(s.n), 0.0), sqrt(s.a2))), pack2x16float(vec2f(s.a, s.wt)));
  emit(g.xy, s);
}
`;

export const mipCount = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
const dim = (n, m) => Math.max(1, n >> m);

export async function createMipper(dev) {
  const C = 4,
    tex = (binding) => ({ binding, visibility: C, texture: {} }),
    sto = (binding) => ({
      binding,
      visibility: C,
      texture: undefined,
      storageTexture: { access: 'write-only', format: 'rgba8unorm' },
    });
  const uni = (binding, dyn) => ({ binding, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: !!dyn } });
  const buf = (binding) => ({ binding, visibility: C, buffer: { type: 'storage' } });
  const clean = (e) =>
    e.map((x) => {
      const o = { ...x };
      if (!o.texture) delete o.texture;
      return o;
    });
  const common = [uni(0, 1), uni(1, 1), buf(2), buf(3), sto(4), sto(5), sto(6), sto(8)];
  const gL = dev.createBindGroupLayout({
    entries: clean([
      ...common,
      { binding: 7, visibility: C, sampler: {} },
      ...Array.from({ length: NSRC }, (_, i) => tex(i + 10)),
    ]),
  });
  const dL = dev.createBindGroupLayout({ entries: clean([...common, tex(7), tex(9), tex(10), tex(11)]) });
  const aL = dev.createBindGroupLayout({ entries: [uni(0, 1), buf(1), buf(2), tex(3), uni(4, 1)] });
  const mod = (code, label) => dev.createShaderModule({ code, label });
  const pipe = (L, m, entryPoint) =>
    dev.createComputePipelineAsync({
      label: 'tex.' + entryPoint,
      layout: dev.createPipelineLayout({ bindGroupLayouts: [L] }),
      compute: { module: m, entryPoint },
    });
  const am = mod(ALPHA, 'tex.alpha');
  const [pG, pD, pA, pS] = await Promise.all([
    pipe(gL, mod(GATHER, 'tex.gather'), 'gather'),
    pipe(dL, mod(DOWN, 'tex.down'), 'down'),
    pipe(aL, am, 'down'),
    pipe(aL, am, 'solve'),
  ]);
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const USZ = 48 + NCH * 32,
    SLOT = Math.ceil(USZ / 256) * 256,
    JOB = SLOT + 256 * 17,
    NJOB = 32;
  const ub = dev.createBuffer({ size: JOB * NJOB, usage: 64 | 8 });
  const hist = dev.createBuffer({ size: (8192 + 32) * 4, usage: 128 | 8 });
  const dummy = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 4 | 8 | 2 });
  const dummies = [0, 1, 2].map(() => dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 4 | 8 | 2 }));
  const dv = dummy.createView(),
    [dv2, dv3, dv4] = dummies.map((t) => t.createView());
  let job = 0;
  const grow = (o, n) => {
    if (!o.b || o.n < n) {
      if (o.b) retired.push(o.b);
      o.n = Math.max(n, 1024);
      o.b = dev.createBuffer({ size: o.n, usage: 128, label: 'tex.aux' });
    }
    return o.b;
  };
  const retired = [],
    auxB = {},
    pyrB = {};
  const pool = new Map();
  function stage(w, h, mips, planes) {
    const key = `${w}x${h}x${mips}x${planes}`;
    let s = pool.get(key);
    if (!s) {
      if (pool.size >= 2) {
        const [k, v] = pool.entries().next().value;
        retired.push(...v.t);
        pool.delete(k);
      }
      const t = Array.from({ length: planes }, () =>
        dev.createTexture({
          label: 'tex.stage',
          size: [w, h],
          mipLevelCount: mips,
          format: 'rgba8unorm',
          usage: 4 | 8 | 1 | 2,
        }),
      );
      s = {
        t,
        v: t.map((x) => Array.from({ length: mips }, (_, m) => x.createView({ baseMipLevel: m, mipLevelCount: 1 }))),
      };
      pool.set(key, s);
    }
    return s;
  }
  const bg = (layout, list) =>
    dev.createBindGroup({ layout, entries: list.map(([binding, resource]) => ({ binding, resource })) });
  function run(enc, sp) {
    const { w, h, mips, mode } = sp,
      flags = sp.flags || 0;
    const planes = mode === 0 ? (flags & F_EXTRA ? 4 : 3) : flags & F_WT ? 2 : 1;
    const S = stage(w, h, mips, planes);
    const base = (job++ % NJOB) * JOB;
    const ab = new ArrayBuffer(JOB),
      f = new Float32Array(ab),
      u = new Uint32Array(ab);
    u.set([w, h, mode, flags], 0);
    f.set(
      [
        sp.cutoff ?? 0.5,
        sp.gain ?? 1,
        sp.derive?.[0] || 0,
        sp.derive?.[1] || 0,
        sp.strength ?? 1,
        sp.taps || 1,
        sp.swap ?? 3,
        0,
      ],
      4,
    );
    for (let i = 0; i < NCH; i++) {
      const I = sp.ins[i] || [-1, 0, 0, 0];
      f.set([I[0], I[1], I[2], I[3], ...(I[4] || [0, 0, 1, 1])], 12 + i * 8);
    }
    const half = dim(w, 1) * dim(h, 1),
      quarter = dim(w, 2) * dim(h, 2);
    const auxOff = (m) => (m & 1 ? 0 : half);
    let pyr = 0;
    const po = [0];
    for (let m = 0; m < mips; m++) {
      if (m) {
        po[m] = pyr;
        pyr += dim(w, m) * dim(h, m);
      }
      u.set(
        [dim(w, m), dim(h, m), dim(w, Math.max(0, m - 1)), dim(h, Math.max(0, m - 1)), auxOff(m - 1), auxOff(m), m, 0],
        (SLOT + m * 256) / 4,
      );
    }
    f.set([sp.cutoff ?? 0.5, w * h, mips, sp.swap ?? 3], (SLOT + 16 * 256) / 4);
    dev.queue.writeBuffer(ub, base, ab);
    const U0 = { buffer: ub, size: USZ },
      L0 = { buffer: ub, size: 32 },
      lo = (m) => base + SLOT + m * 256;
    const aux = { buffer: grow(auxB, (half + quarter) * 8) },
      H = { buffer: hist };
    const outs = (m) => [
      [4, S.v[0][m]],
      [5, planes > 1 ? S.v[1][m] : dv2],
      [6, planes > 2 ? S.v[2][m] : dv3],
      [8, planes > 3 ? S.v[3][m] : dv4],
    ];
    const cov = flags & F_COVER && mips > 1;
    if (cov) enc.clearBuffer(hist);
    let p = enc.beginComputePass();
    p.setPipeline(pG);
    p.setBindGroup(
      0,
      bg(gL, [
        [0, U0],
        [1, L0],
        [2, aux],
        [3, H],
        ...outs(0),
        [7, smp],
        ...Array.from({ length: NSRC }, (_, i) => [i + 10, sp.views[i] || dv]),
      ]),
      [base, lo(0)],
    );
    p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    p.end();
    if (cov) {
      const lb = new Uint32Array(mips * 64);
      for (let m = 1; m < mips; m++)
        lb.set([dim(w, m), dim(h, m), dim(w, m - 1), dim(h, m - 1), po[m - 1], po[m], m, 0], m * 64);
      const abuf = dev.createBuffer({ size: lb.byteLength, usage: 64 | 8 });
      dev.queue.writeBuffer(abuf, 0, lb);
      retired.push(abuf);
      const g = bg(aL, [
        [0, { buffer: abuf, size: 32 }],
        [1, { buffer: grow(pyrB, pyr * 4) }],
        [2, H],
        [3, S.v[0][0]],
        [4, { buffer: ub, size: 16 }],
      ]);
      p = enc.beginComputePass();
      p.setPipeline(pA);
      for (let m = 1; m < mips; m++) {
        p.setBindGroup(0, g, [m * 256, base + SLOT + 16 * 256]);
        p.dispatchWorkgroups(Math.ceil(dim(w, m) / 8), Math.ceil(dim(h, m) / 8));
      }
      p.setPipeline(pS);
      p.setBindGroup(0, g, [256, base + SLOT + 16 * 256]);
      p.dispatchWorkgroups(1);
      p.end();
    }
    if (mips > 1) {
      p = enc.beginComputePass();
      p.setPipeline(pD);
      for (let m = 1; m < mips; m++) {
        p.setBindGroup(
          0,
          bg(dL, [
            [0, U0],
            [1, L0],
            [2, aux],
            [3, H],
            ...outs(m),
            [7, S.v[0][m - 1]],
            [9, planes > 1 ? S.v[1][m - 1] : dv],
            [10, planes > 2 ? S.v[2][m - 1] : dv],
            [11, planes > 3 ? S.v[3][m - 1] : dv],
          ]),
          [base, lo(m)],
        );
        p.dispatchWorkgroups(Math.ceil(dim(w, m) / 8), Math.ceil(dim(h, m) / 8));
      }
      p.end();
    }
    return S.t;
  }
  const flush = () => retired.splice(0).forEach((b) => b.destroy());
  const release = () => {
    flush();
    for (const s of pool.values()) s.t.forEach((t) => t.destroy());
    pool.clear();
    for (const o of [auxB, pyrB]) {
      o.b?.destroy();
      o.b = null;
      o.n = 0;
    }
  };
  return {
    run,
    flush,
    release,
    dispose() {
      release();
      [ub, hist, dummy, ...dummies].forEach((x) => x.destroy());
    },
  };
}
