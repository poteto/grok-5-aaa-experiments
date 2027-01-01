export const SHADE_CACHE = {
  period: 8,
  near: 4,
  nearR: 1.8,
  mid: 8,
  midZ: 0,
  tile: 32,
  apron: 1,
  tol: 0.015,
  lobe: 0.9,
  part: 0.35,
  live: 0.99,
  reach: 120,
  maxStep: 0.05,
  debug: 0,
};

const MAXL = 8,
  NCLS = 4,
  MESH = 3;

function cut(src, head) {
  const a = src.indexOf(head);
  if (a < 0) return null;
  let k = src.indexOf('{', a + head.length - 1),
    d = 0;
  const b0 = k;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}' && --d === 0) break;
  }
  return k < src.length ? { pre: src.slice(0, a), body: src.slice(b0 + 1, k), post: src.slice(k + 1) } : null;
}
const FRAG_ONLY = /\b(discard|dpdx|dpdy|fwidth|textureSample|textureSampleBias|textureSampleCompare)\s*[(;]/;
const out = (capture, c, v, id) =>
  capture ? `SurfaceOut(${c}, ${v}, vec4f(0, 1, 0, ${id}), vec4f(0))` : `SurfaceOut(${c}, ${v})`;

export function terrainParts(src, cls, capture) {
  const c = cut(src, '@fragment fn fs(i: WVO) -> SurfaceOut {');
  if (!c || FRAG_ONLY.test(c.body)) return null;
  const vs = cut(c.pre, '@vertex fn vs(');
  if (!vs || !/bed: f32/.test(c.pre)) return null;
  return {
    geo:
      c.pre +
      `@fragment fn fs(i: WVO) -> SurfaceOut { return ${out(capture, 'vec4f(0)', `vec4f(0, 0, 0, select(-${cls + 1}.0, -4.0, i.bed > 0.5))`, '1.0')}; }` +
      c.post,
    shade:
      vs.pre +
      vs.post +
      c.post +
      `\nfn kc_fs(i: WVO) -> SurfaceOut {${c.body}}\nfn kc_shade(w: vec3f, q: vec2i, d: f32, J: u32) -> SurfaceOut { return kc_fs(WVO(vec4f(vec2f(q) + 0.5, d, 1.0), w, f32((J >> 30u) & 1u))); }\n`,
  };
}

export function meshParts(src, capture) {
  const c = cut(src, '@fragment fn fs(w: p_VO, @builtin(front_facing) ff: bool) -> SurfaceOut {');
  if (!c) return null;
  const vs = cut(c.pre, '@vertex fn vs(');
  if (
    !vs ||
    !vs.body.includes('return w;') ||
    !vs.pre.includes('struct p_VO {') ||
    !c.body.includes('i.motion = vec4f(0);') ||
    !c.body.includes('i.origin = w.org.xyz')
  )
    return null;
  const m = cut(vs.pre, 'fn meshSurface(');
  if (!m || /\bi\.(local|motion)\b/.test(m.body) || FRAG_ONLY.test(m.body)) return null;
  return {
    geo:
      vs.pre.replace('struct p_VO {', 'struct p_VO { @location(8) @interpolate(flat) kc_i: u32,') +
      '@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> p_VO {' +
      vs.body.replace('return w;', 'w.kc_i = V.x; return w;') +
      '}' +
      vs.post +
      `@fragment fn fs(w: p_VO, @builtin(front_facing) ff: bool) -> SurfaceOut { let n = octEnc(normalize(select(-w.n, w.n, ff))); return ${out(capture, 'w.a', 'vec4f(n, -f32(w.kc_i & 2047u), -16.0 - f32(w.kc_i >> 11u))', 'p_mu.b.w')}; }` +
      c.post,
    shade:
      vs.pre +
      vs.post +
      c.post +
      `
fn kc_shade(w: vec3f, q: vec2i, d: f32, J: u32) -> SurfaceOut {
  let g1 = textureLoad(kc_v, q, 0); let g0 = kc_c[kc_u.g[0].y + u32(q.y) * u32(F.res.x) + u32(q.x)];
  let o = (u32(-g1.z) + (u32(-g1.w - 16.0) << 11u)) * 5u;
  var i: MeshFrag; i.p = w; i.n = octDec(g1.xy); i.attrs = vec4f(unpack2x16float(g0.x), unpack2x16float(g0.y)); i.fp = distance(w, F.eye.xyz) * F.prm.y; i.motion = vec4f(0);
  i.inst = p_ins[o + 3u]; i.origin = vec3f(p_ins[o].w, p_ins[o + 1u].w, p_ins[o + 2u].w); i.scale = p_ins[o + 4u].y;
  return meshSurface(i);
}\n`,
  };
}

const common = (lean) => /* wgsl */ `
struct kc_U {
  m: array<mat4x4f, ${MAXL}>, a: mat4x4f, g: array<vec4u, ${MAXL}>, k: vec4u, n: vec4f, t: vec4f, f: vec4f, p: vec4u };
@in uniform kc_u: kc_U;
fn kc_rel(q: vec2i, z: f32) -> vec3f {
  let n = (vec2f(q) + 0.5) * F.res.zw * vec2f(2, -2) + vec2f(-1, 1) - F.lens.xy;
  return (F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * z;
}

fn kc_at(cls: u32, i: u32) -> u32 {
  let N = u32(F.res.x) * u32(F.res.y); return ${lean ? '(cls >> 1u) * N + ' : ''}select(i, N - 1u - i, (cls & 1u) == 1u);
}
fn kc_proj(m: mat4x4f, rel: vec3f) -> vec3f {
  let c = m * vec4f(rel, 1.0); return vec3f((c.xy / max(c.w, 1e-4) * vec2f(0.5, -0.5) + 0.5) * F.res.xy, c.w);
}
`;

const PACK = /* wgsl */ `
fn kc_pack(c: vec3f) -> u32 {
  let mx = clamp(max(c.r, max(c.g, c.b)), 6.2e-5, 65000.0);
  var e = max(-16, i32(floor(log2(mx)))) + 16;
  var s = exp2(f32(24 - e));
  if (floor(mx * s + 0.5) >= 512.0) { e += 1; s *= 0.5; }
  let v = min(vec3u(floor(c * s + 0.5)), vec3u(511));
  return v.x | (v.y << 9u) | (v.z << 18u) | (u32(e) << 27u);
}
fn kc_unpack(v: u32) -> vec3f {
  return vec3f(vec3u(v & 511u, (v >> 9u) & 511u, (v >> 18u) & 511u)) * exp2(f32(i32(v >> 27u) - 24));
}
fn kc_dep(v: u32, gen: u32) -> f32 { return select(0.0, bitcast<f32>(v & 0xfffffc00u), (v & 1023u) == gen); }
`;
const INFO = (capture) =>
  capture
    ? /* wgsl */ `
@out tex kc_i0: rgba16float; @out tex kc_i1: rgba8unorm;
fn kc_info(q: vec2i, e: vec2u) {
  textureStore(kc_i0, q, vec4f(octDec(vec2f(vec2u(e.x & 4095u, (e.x >> 12u) & 4095u)) / 2047.0 - 1.0), f32(e.x >> 24u)));
  textureStore(kc_i1, q, unpack4x8unorm(e.y));
}
`
    : '';

const classify = (capture, lean) =>
  common(lean) +
  PACK +
  INFO(capture) +
  /* wgsl */ `
@in texD kc_z; @in tex kc_v;
@in rw kc_c: array<vec2u>;
@in rw kc_jobs: array<u32>;
@in rw kc_cnt: array<atomic<u32>>;
@out tex kc_o: rgba16float;
${capture ? '@in ro kc_x: array<vec2u>;' : ''}

var<workgroup> kc_wn: array<atomic<u32>, 4>;
var<workgroup> kc_wb: array<u32, 4>;
var<private> kc_my: u32; var<private> kc_slot: u32; var<private> kc_J: u32; var<private> kc_hit: u32;

fn kc_tap(i: u32, gen: u32, z: f32, tol: f32, alt: vec3f, w: f32) -> vec3f {
  let e = kc_c[i]; let d = kc_dep(e.y, gen); return select(alt, kc_unpack(e.x), d > 0.0 && abs(d - z) < tol) * w;
}

fn kc_look(age: u32, rel: vec3f) -> vec4f {
  let G = kc_u.g[age].xy;
  let a = kc_proj(kc_u.m[age], rel);
  let sp = a.xy - 0.5; let b = vec2i(floor(sp)); let f = sp - vec2f(b);
  let R = vec2i(F.res.xy);
  if (a.z <= 0.0 || any(b < vec2i(0)) || any(b > R - 2)) { return vec4f(0); }
  let W = u32(R.x); let i0 = G.y + u32(b.y) * W + u32(b.x); let gen = G.x; let z = a.z;
  let e00 = kc_c[i0]; let e10 = kc_c[i0 + 1u]; let e01 = kc_c[i0 + W]; let e11 = kc_c[i0 + W + 1u];
  let d = vec4f(kc_dep(e00.y, gen), kc_dep(e10.y, gen), kc_dep(e01.y, gen), kc_dep(e11.y, gen));
  let tol = z * kc_u.t.z;
  let dd = abs(abs(d) - z);
  if (any((d < vec4f(0)) & (dd < vec4f(tol * 3.0)))) { return vec4f(0, 0, 0, 2); }
  let ok = (d > vec4f(0)) & (dd < vec4f(tol));
  if (!any(ok)) { return vec4f(0); }
  let c00 = kc_unpack(e00.x); let c10 = kc_unpack(e10.x); let c01 = kc_unpack(e01.x); let c11 = kc_unpack(e11.x);
  let bw = select(vec4f(0), vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 1e-4, ok);
  ${capture ? 'let bm = max(max(bw.x, bw.y), max(bw.z, bw.w)); kc_hit = select(select(select(i0 + W + 1u, i0 + W, bw.z == bm), i0 + 1u, bw.y == bm), i0, bw.x == bm);' : ''}
  if (all(ok)) {
    if (any(b < vec2i(1)) || any(b > R - 3)) { return vec4f(mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y), 1); }
    let L = kc_u.t.w; let g = 1.0 - f; let t2 = tol * 1.5;
    let w0 = L * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((L - 3.0) + (2.0 - L) * f);
    let w3 = L * g * (-1.0 + g * (2.0 - g)); let w2 = 1.0 - w0 - w1 - w3;
    var acc = (c00 * w1.x + c10 * w2.x) * w1.y + (c01 * w1.x + c11 * w2.x) * w2.y;
    acc += kc_tap(i0 - W, gen, z, t2, c00, w1.x * w0.y) + kc_tap(i0 - W + 1u, gen, z, t2, c10, w2.x * w0.y);
    acc += kc_tap(i0 + 2u * W, gen, z, t2, c01, w1.x * w3.y) + kc_tap(i0 + 2u * W + 1u, gen, z, t2, c11, w2.x * w3.y);
    acc += kc_tap(i0 - 1u, gen, z, t2, c00, w0.x * w1.y) + kc_tap(i0 + W - 1u, gen, z, t2, c01, w0.x * w2.y);
    acc += kc_tap(i0 + 2u, gen, z, t2, c10, w3.x * w1.y) + kc_tap(i0 + W + 2u, gen, z, t2, c11, w3.x * w2.y);
    let ws = (w1.x + w2.x) * (w1.y + w2.y + w0.y + w3.y) + (w0.x + w3.x) * (w1.y + w2.y);
    return vec4f(clamp(acc / ws, min(min(c00, c10), min(c01, c11)), max(max(c00, c10), max(c01, c11))), 1);
  }
  let ws = dot(bw, vec4f(1));
  if (ws < kc_u.f.x) { return vec4f(0); }
  return vec4f((c00 * bw.x + c10 * bw.y + c01 * bw.z + c11 * bw.w) / ws, 1);
}

fn kc_age(t: vec2u, M: u32) -> u32 {
  let v = t.x ^ t.y;
  let p = ((v & 1u) << 1u) | (t.y & 1u) | ((v & 2u) << 2u) | ((t.y & 2u) << 1u);
  return (kc_u.k.x + 1024u - (p % kc_u.k.y)) % M;
}
fn kc_job(cls: u32, J: u32) { kc_my = cls; kc_slot = atomicAdd(&kc_wn[cls], 1u); kc_J = J; }
const KC_KEEP = 0x80000000u;

fn kc_px(q: vec2i) {
  let w = textureLoad(kc_v, q, 0).w;
  if (w > -0.5) { return; }
  var cls = u32(-w - 1.0); var J = u32(q.x) | (u32(q.y) << 14u);
  if (w < -8.0) { cls = ${MESH}u; } else if (cls == 3u) { cls = 2u; J |= 0x40000000u; }
  let held = kc_u.k.z;
  if (held == 0u) { kc_job(cls, J | KC_KEEP); return; }
  let z = linZ(textureLoad(kc_z, q, 0)); let rel = kc_rel(q, z);
  var M = select(kc_u.p.x, u32(kc_u.n.z), z < kc_u.n.w);

  let s = rel + F.eye.xyz - F.dpos.xyz; let al = dot(s, SUN);
  if (length(s - SUN * clamp(al, -kc_u.f.w, 0.0)) < kc_u.n.y) { M = u32(kc_u.n.x); }
  let a = kc_proj(kc_u.a, rel);
  if (a.z <= 0.0) { kc_job(cls, J | KC_KEEP); return; }
  let ts = kc_u.t.x; let ap = a.xy + 65536.0; let tf = floor(ap / ts); let t = vec2u(tf); let f = ap - tf * ts;
  var age = kc_age(t, M);
  if (age == 0u) { kc_job(cls, J | KC_KEEP); return; }
  let e = kc_u.t.y;
  let o = select(select(vec2u(0), vec2u(1), f > vec2f(ts - e)), vec2u(0xffffffffu), f < vec2f(e));
  if (any(o != vec2u(0))) {
    if ((o.x != 0u && kc_age(t + vec2u(o.x, 0), M) == 0u) || (o.y != 0u && kc_age(t + vec2u(0, o.y), M) == 0u) || (all(o != vec2u(0)) && kc_age(t + o, M) == 0u)) { kc_job(cls, J | KC_KEEP); return; }
  }
  age = min(age, held);
  var R = kc_look(age, rel);
  if (R.w == 0.0 && kc_u.k.w > 0u) {
    for (var i = 1u; i <= held; i++) { if (i != age && R.w == 0.0) { R = kc_look(i, rel); } }
  }
  if (R.w == 1.0) {
    if (cls == ${MESH}u) { kc_c[kc_u.g[0].y + u32(q.y) * u32(F.res.x) + u32(q.x)].y = 0u; }
    textureStore(kc_o, q, vec4f(select(R.rgb, R.rgb * vec3f(0.5, 1, 0.5), kc_u.f.z > 0.5), 1.0));
    ${capture ? 'kc_info(q, kc_x[kc_hit]);' : ''}
    return;
  }
  kc_job(cls, J);
}

@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) li: u32) {
  kc_my = 9u;

  let l = vec2u((li & 1u) | ((li >> 1u) & 6u), ((li >> 1u) & 1u) | ((li >> 3u) & 6u));
  let q = vec2i(wid.xy * 8u + l);
  if (all(q < vec2i(F.res.xy))) { kc_px(q); }
  workgroupBarrier();
  if (li < 4u) { let n = atomicLoad(&kc_wn[li]); if (n > 0u) { kc_wb[li] = atomicAdd(&kc_cnt[li], n); } }
  workgroupBarrier();
  if (kc_my < 4u) { kc_jobs[kc_at(kc_my, kc_wb[kc_my] + kc_slot)] = kc_J; }
}`;

const EXTRACT = /* wgsl */ `
struct kc_X { g: array<vec4u, ${(MAXL + 1) * 4 + 1}> };
@in uniform kc_u: kc_X; @in tex kc_v; @in tex kc_h; @in rw kc_gb: array<vec2u>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(kc_v); if (any(id.xy >= D)) { return; }
  if (textureLoad(kc_v, id.xy, 0).w > -8.0) { return; }
  let g = textureLoad(kc_h, id.xy, 0);
  kc_gb[kc_u.g[${(MAXL + 1) * 4}].y + id.y * D.x + id.x] = vec2u(pack2x16float(g.xy), pack2x16float(g.zw));
}`;

const ARGS = /* wgsl */ `
@in rw kc_cnt: array<u32>;
@compute @workgroup_size(${NCLS}) fn main(@builtin(local_invocation_index) i: u32) {
  let g = (kc_cnt[i] + 63u) / 64u;
  kc_cnt[8u + i * 4u] = min(g, 4096u); kc_cnt[9u + i * 4u] = max((g + 4095u) / 4096u, 1u); kc_cnt[10u + i * 4u] = 1u;
}`;

const shader = (cls, capture, lean) =>
  common(lean) +
  PACK +
  /* wgsl */ `
@in texD kc_z; @in tex kc_v;
@in rw kc_c: array<vec2u>;
@in ro kc_jobs: array<u32>;
@in ro kc_cnt: array<u32>;
@out tex kc_o: rgba16float;
${capture ? '@in rw kc_x: array<vec2u>; @out tex kc_i0: rgba16float; @out tex kc_i1: rgba8unorm;' : ''}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 262144u; if (i >= kc_cnt[${cls}]) { return; }
  let W = u32(F.res.x);
  let J = kc_jobs[kc_at(${cls}u, i)];
  let q = vec2i(i32(J & 0x3fffu), i32((J >> 14u) & 0x3fffu));
  let d = textureLoad(kc_z, q, 0); let z = linZ(d);
  let S = kc_shade(F.eye.xyz + kc_rel(q, z), q, d, J);
  var col = S.c;
  ${capture ? 'textureStore(kc_i0, q, S.i0); textureStore(kc_i1, q, S.i1);' : ''}
  if ((J & 0x80000000u) != 0u) {
    let G = kc_u.g[0].xy; let at = G.y + u32(q.y) * W + u32(q.x);
    let vol = col.w < kc_u.f.y || (J & 0x40000000u) != 0u;
    kc_c[at] = vec2u(kc_pack(clamp(col.rgb, vec3f(0), vec3f(60000))), (bitcast<u32>(select(z, -z, vol)) & 0xfffffc00u) | G.x);
    ${
      capture
        ? `let nn = S.i0.xyz; let oc = vec2u(clamp(octEnc(select(vec3f(0, 1, 0), nn, dot(nn, nn) > 1e-6)) + 1.0, vec2f(0), vec2f(2)) * 2047.0 + 0.5);
    kc_x[at] = vec2u(oc.x | (oc.y << 12u) | ((u32(S.i0.w + 0.5) & 255u) << 24u), pack4x8unorm(S.i1));`
        : ''
    }
  }${cls === MESH ? ' else { kc_c[kc_u.g[0].y + u32(q.y) * W + u32(q.x)].y = 0u; }' : ''}
  if (kc_u.f.z > 0.5) { col = vec4f(col.rgb * vec3f(1.5, 0.5, 0.5), col.w); }
  textureStore(kc_o, q, col);
}`;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function viewProj(c, ref, jx, jy, o, at) {
  for (let i = 0; i < 3; i++) {
    o[at + i * 4] = c.r[i] / (c.tx * c.tx) + c.f[i] * jx;
    o[at + i * 4 + 1] = c.u[i] / (c.ty * c.ty) + c.f[i] * jy;
    o[at + i * 4 + 2] = 0;
    o[at + i * 4 + 3] = c.f[i];
  }
  for (let k = 0; k < 4; k++)
    o[at + 12 + k] =
      o[at + k] * (ref[0] - c.eye[0]) + o[at + 4 + k] * (ref[1] - c.eye[1]) + o[at + 8 + k] * (ref[2] - c.eye[2]);
  o[at + 14] = 0.5;
}

export function createShadeCache(E, opt = {}) {
  const g = E.g,
    C = { ...SHADE_CACHE, ...opt },
    cap = !!E.capture,
    lean = E.ctx?.options?.terrainVariants === true;
  const U = g.ubo(1024),
    u = new Float32Array(256),
    ui = new Uint32Array(u.buffer);
  const cnt = g.sbo(256),
    ind = g.buf(256, GPUBufferUsage.INDIRECT);
  const parts = [];
  let core = null;
  let S = null,
    reset = true,
    frame = 0,
    held = 0,
    scan = 0,
    ring = [],
    anchor = null,
    T0 = null,
    slow = 1;
  const start = () =>
    (core ||= Promise.all([
      g.compute('perf/cacheExtract', EXTRACT),
      g.compute('perf/cacheFind', E.wgsl() + classify(cap, lean)),
      g.compute('perf/cacheArgs', ARGS),
    ]).then(([ex, cl, ar]) => (core.k = { ex, cl, ar, ab: ar.bind({ kc_cnt: cnt }) })));
  const api = {
    cfg: C,
    parts,
    surface(label, code, o, kind, cls = MESH) {
      const P =
        parts.some((p) => p.cls === cls) || (!lean && cls < 2)
          ? null
          : kind === 'mesh'
            ? meshParts(code, cap)
            : terrainParts(code, cls, cap);
      if (!P) return E.surface(label, code, o);
      const part = { cls, bind: null, k: g.compute('perf/cacheShade' + cls, P.shade + shader(cls, cap, lean)) };
      part.k.then((k) => {
        part.pipe = k;
      });
      parts.push(part);
      start();
      return E.surface(label, P.geo, o).then((w) => ({
        get pipe() {
          return w.pipe;
        },
        label: w.label,
        bind(map) {
          part.bind = map;
          return w.bind(map);
        },
      }));
    },
    ready: () => Promise.all([core, ...parts.map((p) => p.k)]),
    resize(T) {
      api.free();
      T0 = T;
      const K = core?.k;
      if (!K || !parts.length || parts.some((p) => !p.pipe || !p.bind)) return;
      const n = T.w * T.h,
        lim = E.device.limits;
      let L = Math.max(1, Math.min(MAXL, C.period | 0));
      while (L > 1 && n * 8 * L > Math.min(lim.maxStorageBufferBindingSize, lim.maxBufferSize)) L >>= 1;
      const used = Math.max(...parts.map((p) => p.cls)) + 1,
        mesh = parts.some((p) => p.cls === MESH);
      const cells = g.sbo(n * 8 * L),
        jobs = g.sbo(n * 4 * (lean ? Math.ceil(used / 2) : 1)),
        x = cap ? g.sbo(n * 8 * L) : null;
      const R = {
        kc_u: U,
        kc_z: T.depth,
        kc_v: T.vel,
        kc_h: T.hdr,
        kc_o: T.hdr,
        kc_c: cells,
        kc_jobs: jobs,
        kc_cnt: cnt,
        kc_gb: cells,
        kc_x: x,
        kc_i0: T.info0,
        kc_i1: T.info1,
      };
      S = {
        T,
        L,
        n,
        K,
        mesh,
        gen: new Uint16Array(L),
        cells,
        own: [cells, jobs, x].filter(Boolean),
        ex: K.ex.bind(R),
        cl: K.cl.bind(R),
        sh: parts.map((p) => p.pipe.bind({ ...p.bind, ...R })),
      };
      api.bytes = S.own.reduce((a, b) => a + b.size, 0);
      reset = true;
    },
    free() {
      if (S) for (const r of S.own) r.destroy();
      S = null;
    },
    reset() {
      reset = true;
    },
    get on() {
      return !!S;
    },
    async count() {
      return Array.from(new Uint32Array((await g.read(cnt, 16)).buffer));
    },
    run(enc, f) {
      if (!S) {
        if (T0 && parts.length) api.resize(T0);
        if (!S) return;
      }
      const { T, L, n, K } = S,
        cam = f.cam;
      if (reset || !f.historyValid) {
        reset = false;
        frame = 0;
        held = 0;
        scan = 0;
        slow = 1;
        ring = [];
        anchor = cam;
      } else {
        frame++;
        held = Math.min(held + 1, L - 1);
        if (scan > 0) scan--;
        const mv = Math.hypot(cam.eye[0] - anchor.eye[0], cam.eye[1] - anchor.eye[1], cam.eye[2] - anchor.eye[2]);
        if (
          dot(cam.f, anchor.f) < 0.85 ||
          mv > 0.5 * Math.max(anchor.dist || 50, 20) ||
          Math.abs(Math.log(cam.ty / anchor.ty)) > 0.4
        ) {
          anchor = cam;
          scan = L;
        }
      }
      const slot = frame % L;
      let gen = S.gen[slot] + 1;
      if (gen > 1023) {
        gen = 1;
        enc.clearBuffer(S.cells, slot * n * 8, n * 8);
      }
      S.gen[slot] = gen;
      ring[slot] = { cam, jx: (f.jitter[0] * 2) / T.w, jy: (-f.jitter[1] * 2) / T.h, gen };
      const G0 = (MAXL + 1) * 16;
      for (let a = 0; a <= held; a++) {
        const s = (slot - a + L) % L,
          r = ring[s];
        if (a) viewProj(r.cam, cam.eye, r.jx, r.jy, u, a * 16);
        ui[G0 + a * 4] = r.gen;
        ui[G0 + a * 4 + 1] = s * n;
      }
      viewProj(anchor, cam.eye, 0, 0, u, MAXL * 16);
      const want = f.dt > C.maxStep ? Math.min(8, 2 ** Math.round(Math.log2(f.dt * 30))) : 1;
      if (want !== slow) {
        slow = want;
        scan = L;
      }
      const per = (p) => {
        let m = Math.max(1, Math.min(L, Math.round(p / slow)));
        while (L % m) m--;
        return m;
      };
      const b = E.creature?.bounds,
        o = G0 + MAXL * 4;
      ui.set([frame % 1024, L, held, scan], o);
      u.set(
        [
          per(C.near),
          b ? b.radius * C.nearR : 0,
          per(C.mid),
          C.midZ,
          C.tile,
          C.apron,
          C.tol,
          C.lobe,
          C.part,
          C.live,
          C.debug,
          C.reach,
        ],
        o + 4,
      );
      ui[o + 16] = per(L);
      g.d.queue.writeBuffer(U, 0, u);
      enc.clearBuffer(cnt, 0, 32);
      let p = enc.beginComputePass();
      if (S.mesh) g.disp(p, K.ex, S.ex, T.w, T.h);
      g.disp(p, K.cl, S.cl, T.w, T.h);
      p.setPipeline(K.ar.pipe);
      p.setBindGroup(0, K.ab);
      p.dispatchWorkgroups(1);
      p.end();
      enc.copyBufferToBuffer(cnt, 0, ind, 0, 256);
      p = enc.beginComputePass();
      parts.forEach((q, i) => {
        p.setPipeline(q.pipe.pipe);
        p.setBindGroup(0, S.sh[i]);
        p.dispatchWorkgroupsIndirect(ind, 32 + q.cls * 16);
      });
      p.end();
    },
    dispose() {
      api.free();
      T0 = null;
      U.destroy();
      cnt.destroy();
      ind.destroy();
    },
  };
  return api;
}
