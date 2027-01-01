import { layout, bg } from '../../station/surface/util.js';
import { FULLSCREEN_VS } from '../../engine/gpu.js';
import { findFn, close, stripComments, floatLit } from './specialize.js';

export const CACHE = {
  period: 8,
  tile: 32,
  apron: 1,
  tol: 0.01,
  lobe: 0.6,
  part: 0.35,
  maxMove: 6,
  live: [],
  maxStep: 0.05,
  vis: 1,
  ssr: 1,
  debug: 0,
};
const MAXL = 8;

const COMMON =
  FULLSCREEN_VS +
  /* wgsl */ `
// #include globals
// #include math
// #include view
//
//
struct KU { m: array<mat4x4f, ${MAXL}>, a: mat4x4f, g: array<vec4u, ${MAXL}>, k: vec4u, t: vec4f, f: vec4f, s: vec4u };
@group(1) @binding(0) var<uniform> ku: KU;
@group(1) @binding(1) var g0: texture_2d<f32>;
@group(1) @binding(2) var gD: texture_depth_2d;
fn kPack(c: vec3f) -> u32 {
  let mx = clamp(max(c.r, max(c.g, c.b)), 6.2e-5, 65000.0);
  var e = max(-16, i32(floor(log2(mx)))) + 16;
  var s = exp2(f32(24 - e));
  if (floor(mx * s + 0.5) >= 512.0) { e += 1; s *= 0.5; }
  let v = min(vec3u(floor(c * s + 0.5)), vec3u(511));
  return v.x | (v.y << 9u) | (v.z << 18u) | (u32(e) << 27u);
}
fn kUnpack(v: u32) -> vec3f { return vec3f(vec3u(v & 511u, (v >> 9u) & 511u, (v >> 18u) & 511u)) * exp2(f32(i32(v >> 27u) - 24)); }
//
fn kDep(v: u32, tag: u32) -> f32 { return select(0.0, bitcast<f32>(v & 0xfffff000u), (v & 2047u) == tag); }
fn kRel(q: vec2f, z: f32) -> vec3f {
  let uv = q * frame.resolution.zw; let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - frame.jitter.xy;
  let s = ndc * vec2f(frame.camRight.w * frame.camUp.w, frame.camRight.w);
  return (frame.camFwd.xyz + frame.camRight.xyz * s.x + frame.camUp.xyz * s.y) * z;
}
fn kProj(m: mat4x4f, rel: vec3f) -> vec3f { let c = m * vec4f(rel, 1.0); return vec3f((c.xy / max(c.w, 1e-4) * vec2f(0.5, -0.5) + 0.5) * frame.resolution.xy, c.w); }
fn kAge(t: vec2u, M: u32) -> u32 {
  let v = t.x ^ t.y;
  let p = ((v & 1u) << 1u) | (t.y & 1u) | ((v & 2u) << 2u) | ((t.y & 2u) << 1u);
  return (ku.k.x + 1024u - (p % ku.k.y)) % M;
}
//
fn kDue(rel: vec3f) -> u32 {
  let a = kProj(ku.a, rel);
  if (a.z <= 0.0) { return 0u; }
  let M = u32(ku.f.y); let ts = ku.t.x; let ap = a.xy + 65536.0; let tf = floor(ap / ts); let t = vec2u(tf); let f = ap - tf * ts;
  let age = kAge(t, M);
  if (age == 0u) { return 0u; }
  let e = ku.t.y;
  let o = select(select(vec2u(0), vec2u(1), f > vec2f(ts - e)), vec2u(0xffffffffu), f < vec2f(e));
  if (any(o != vec2u(0))) {
    if ((o.x != 0u && kAge(t + vec2u(o.x, 0), M) == 0u) || (o.y != 0u && kAge(t + vec2u(0, o.y), M) == 0u) || (all(o != vec2u(0)) && kAge(t + o, M) == 0u)) { return 0u; }
  }
  return age;
}
fn kTag(gen: u32, id: u32) -> u32 { return gen | (id << 6u); }
const GLOSS = 2048u;
`;

const FIND =
  COMMON +
  /* wgsl */ `
@group(1) @binding(3) var gV: texture_2d<f32>;
@group(1) @binding(4) var<storage, read> kc: array<vec2u>;
@group(1) @binding(5) var<storage, read> kx: array<vec4u>;   //
var<private> kW: vec4f; var<private> kR: vec3f; var<private> kN: vec2f;
fn kTap(i: u32, tag: u32, z: f32, tol: f32, alt: vec3f, w: f32) -> vec3f { let e = kc[i]; let d = kDep(e.y, tag); return select(alt, kUnpack(e.x), d > 0.0 && abs(d - z) < tol) * w; }
//
fn kLook(age: u32, rel: vec3f, id: u32) -> vec4f {
  let G = ku.g[age].xyz;
  let a = kProj(ku.m[age], rel);
  let sp = a.xy - 0.5; let b = vec2i(floor(sp)); let f = sp - vec2f(b);
  let R = vec2i(frame.resolution.xy);
  if (a.z <= 0.0 || any(b < vec2i(0)) || any(b > R - 2)) { return vec4f(0); }
  let W = u32(R.x); let p0 = u32(b.y) * W + u32(b.x); let i0 = G.y + p0; let tag = kTag(G.x, id); let z = a.z;
  let e00 = kc[i0]; let e10 = kc[i0 + 1u]; let e01 = kc[i0 + W]; let e11 = kc[i0 + W + 1u];
  let d = vec4f(kDep(e00.y, tag), kDep(e10.y, tag), kDep(e01.y, tag), kDep(e11.y, tag));
  let tol = z * ku.t.z;
  let ok = (d > vec4f(0)) & (abs(d - z) < vec4f(tol));
  if (!any(ok)) { return vec4f(0); }
  let c00 = kUnpack(e00.x); let c10 = kUnpack(e10.x); let c01 = kUnpack(e01.x); let c11 = kUnpack(e11.x);
  let bw = select(vec4f(0), vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 1e-4, ok);
  var col: vec3f;
  if (all(ok)) {
    if (any(b < vec2i(1)) || any(b > R - 3)) { col = mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y); }
    else {
      let L = ku.t.w; let g = 1.0 - f; let t2 = tol * 1.5;
      let w0 = L * f * (-1.0 + f * (2.0 - f)); let w1 = 1.0 + f * f * ((L - 3.0) + (2.0 - L) * f);
      let w3 = L * g * (-1.0 + g * (2.0 - g)); let w2 = 1.0 - w0 - w1 - w3;
      var acc = (c00 * w1.x + c10 * w2.x) * w1.y + (c01 * w1.x + c11 * w2.x) * w2.y;
      acc += kTap(i0 - W, tag, z, t2, c00, w1.x * w0.y) + kTap(i0 - W + 1u, tag, z, t2, c10, w2.x * w0.y);
      acc += kTap(i0 + 2u * W, tag, z, t2, c01, w1.x * w3.y) + kTap(i0 + 2u * W + 1u, tag, z, t2, c11, w2.x * w3.y);
      acc += kTap(i0 - 1u, tag, z, t2, c00, w0.x * w1.y) + kTap(i0 + W - 1u, tag, z, t2, c01, w0.x * w2.y);
      acc += kTap(i0 + 2u, tag, z, t2, c10, w3.x * w1.y) + kTap(i0 + W + 2u, tag, z, t2, c11, w3.x * w2.y);
      let ws = (w1.x + w2.x) * (w1.y + w2.y + w0.y + w3.y) + (w0.x + w3.x) * (w1.y + w2.y);
      col = clamp(acc / ws, min(min(c00, c10), min(c01, c11)), max(max(c00, c10), max(c01, c11)));
    }
  } else {
    let ws = dot(bw, vec4f(1));
    if (ws < ku.f.x) { return vec4f(0); }
    col = (c00 * bw.x + c10 * bw.y + c01 * bw.z + c11 * bw.w) / ws;
  }
  kW = vec4f(0, 0, 0, 1); kR = vec3f(0); kN = vec2f(0);
  if (((e00.y | e10.y | e01.y | e11.y) & GLOSS) != 0u) {
    let bm = max(max(bw.x, bw.y), max(bw.z, bw.w));
    var o = W + 1u; var e = e11.y;
    if (bw.x == bm) { o = 0u; e = e00.y; } else if (bw.y == bm) { o = 1u; e = e10.y; } else if (bw.z == bm) { o = W; e = e01.y; }
    if ((e & GLOSS) != 0u) {
      let x = kx[p0 + o];
      if ((x.w & 0xffffu) != (G.x | (G.z << 8u))) { return vec4f(0); }
      kW = vec4f(kUnpack(x.x), f32(x.w >> 16u) / 65535.0); kR = kUnpack(x.y); kN = unpack2x16snorm(x.z);
      col = max(col - kW.rgb * kR, vec3f(0));
    }
  }
  return vec4f(col, 1);
}
struct KO { @location(0) c: vec4f, @location(1) w: vec4f, @location(2) r: vec4f, @location(3) n: vec4f, @builtin(frag_depth) d: f32 };
@fragment fn fs(i: FsOut) -> KO {
  let q = vec2i(i.pos.xy); let d0 = textureLoad(gD, q, 0);
  if (d0 <= 0.0) { discard; }
  let id = u32(textureLoad(g0, q, 0).w) & 31u;
  if (((ku.s.x >> id) & 1u) == 0u) { discard; }
  let rel = kRel(i.pos.xy, linearDepth(d0));
  //
  let dv = (textureLoad(gV, q, 0).xy - cameraVelocity(frame.camPos.xyz + rel)) * frame.resolution.xy;
  if (dot(dv, dv) > 0.25) { discard; }
  var age = kDue(rel);
  if (age == 0u) { discard; }
  let held = ku.k.z;
  age = min(age, held);
  var R = kLook(age, rel, id);
  if (R.w == 0.0 && ku.k.w > 0u) {
    for (var j = 1u; j <= min(held, ${MAXL - 1}u); j++) { if (j != age && R.w == 0.0) { R = kLook(j, rel, id); } }
  }
  if (R.w == 0.0) { discard; }
  var o: KO; o.c = vec4f(select(R.rgb, R.rgb * vec3f(0.5, 1, 0.5), ku.f.z > 0.5), 1.0); o.w = kW; o.r = vec4f(kR, 0); o.n = vec4f(kN, 0, 0); o.d = 1.0;
  return o;
}`;

const KEEP = (I) =>
  COMMON +
  /* wgsl */ `
@group(1) @binding(3) var cT: texture_2d<f32>;
@group(1) @binding(4) var<storage, read_write> kc: array<vec2u>;
@group(1) @binding(5) var<storage, read_write> kx: array<vec4u>;
@group(1) @binding(6) var wT: texture_2d<f32>;
@group(1) @binding(7) var rT: texture_2d<f32>;
@group(1) @binding(8) var nT: texture_2d<f32>;
@group(1) @binding(9) var mk: texture_depth_2d;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let R = vec2u(frame.resolution.xy); if (any(gid.xy >= R)) { return; }
  let q = vec2i(gid.xy);
  if (textureLoad(mk, q, 0) > 0.5) { return; }
  let d0 = textureLoad(gD, q, 0); if (d0 <= 0.0) { return; }
  let id = u32(textureLoad(g0, q, 0).w) & 31u;
  if (((ku.s.x >> id) & 1u) == 0u) { return; }
  let z = linearDepth(d0);
  if (ku.k.z > 0u && kDue(kRel(vec2f(q) + 0.5, z)) != 0u) { return; }
  let G = ku.g[0].xyz; let p = gid.y * R.x + gid.x;
  let c = max(textureLoad(cT, q, 0).rgb, vec3f(0)); let w = max(textureLoad(wT, q, 0), vec4f(0)); let r = max(textureLoad(rT, q, 0).rgb, vec3f(0));
  var tag = (bitcast<u32>(z) & 0xfffff000u) | kTag(G.x, id);
  if (ku.f.w > 0.5 && w.a < ${floatLit(I.rough)} && maxComp(w.rgb) > ${floatLit(I.weight)}) {
    tag |= GLOSS;
    kx[p] = vec4u(kPack(w.rgb), kPack(r), pack2x16snorm(textureLoad(nT, q, 0).xy), G.x | (G.z << 8u) | (u32(saturate(w.a) * 65535.0) << 16u));
  }
  kc[G.y + p] = vec2u(kPack(min(c + w.rgb * r, vec3f(${floatLit(I.top)}))), tag);
}`;

const norm = (s) => s.replace(/\s+/g, '');
const uses = (s, w) => (s.match(new RegExp(`(?<![.\\w])${w}\\b`, 'g')) || []).length;

export function readResolve(code) {
  if (!code) return null;
  const s = stripComments(code);
  const head =
    /let c = textureLoad\(cT, q, 0\)\.rgb;\s*let w = textureLoad\(wT, q, 0\);\s*var r = textureLoad\(rT, q, 0\)\.rgb;/.exec(
      s,
    );
  const test = /if\s*\(\s*w\.a\s*<\s*([\d.]+)\s*&&\s*maxComp\(w\.rgb\)\s*>\s*([\d.]+)\s*\)\s*\{/.exec(s);
  const sum = /min\(c \+ w\.rgb \* r, vec3f\(([\d.]+)\)\)/.exec(s);
  if (!head || !test || !sum) return null;
  const b = test.index + test[0].length - 1,
    e = close(s, b);
  if (e < 0 || uses(s, 'wT') !== 2 || uses(s, 'rT') !== 2 || uses(s.slice(0, b) + s.slice(e), 'nT') !== 1) return null;
  const rest = (s.slice(0, test.index) + s.slice(e)).replace(head[0], '').replace(sum[0], '');
  if (uses(rest, 'w') || uses(rest, 'r')) return null;
  const I = { rough: +test[1], weight: +test[2], top: +sum[1] };
  return I.rough > 0 && I.rough <= 1 && I.weight >= 0 && I.top > 0 ? I : null;
}

export const fitsShade = (src) =>
  /structLO\{@location\(0\)c:vec4f,@location\(1\)w:vec4f,@location\(2\)r:vec4f,@location\(3\)n:vec4f,?\}/.test(
    norm(src),
  ) &&
  /var g0: texture_2d<f32>/.test(src) &&
  /\(u32\(g\.w\)|let code = u32\(g\.w\)/.test(src);

export function nearVis(shade) {
  const s = norm(shade);
  return (
    uses(shade, 'visT') === 2 &&
    s.includes(
      norm(
        'var off = array<vec2i, 5>(vec2i(0, 0), vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1), vec2i(-1, -1)); let s = textureLoad(visT, clamp(q + off[k], vec2i(0), vec2i(frame.resolution.xy) - 1), 0);',
      ),
    )
  );
}
const VIS_SPEC = ['u', 't', 'n', 't', 't', 'd', '3', '3', '3', '3'];
export function wrapVis(src, binding) {
  if (
    (src.match(/@group\(1\)/g) || []).length !== binding ||
    !/@group\(1\) @binding\(5\) var gD: texture_depth_2d/.test(src)
  )
    return null;
  const F = findFn(src, 'fs');
  if (!F) return null;
  const head = src.lastIndexOf('@fragment', F.a);
  if (
    head < 0 ||
    !/^@fragment\s+fn\s+fs\s*\(\s*i\s*:\s*FsOut\s*\)\s*->\s*@location\(0\)\s*vec4f\s*$/.test(src.slice(head, F.b))
  )
    return null;
  return (
    src.slice(0, head) +
    'fn kBody(i: FsOut) -> vec4f ' +
    src.slice(F.b) +
    `
@group(1) @binding(${binding}) var kMask: texture_depth_2d;
@fragment fn kFs(i: FsOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let D = vec2i(frame.resolution.xy) - 1;
  var need = false;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let s = clamp(q + vec2i(x, y), vec2i(0), D);
    if (textureLoad(kMask, s, 0) < 0.5 && textureLoad(gD, s, 0) > 0.0) { need = true; }
  } }
  if (!need) { discard; }
  return kBody(i);
}`
  );
}
const KVS = `
@vertex fn kVs(@builtin(vertex_index) i: u32) -> FsOut {
  var o: FsOut; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.5, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}`;

export const wrapShade = (src) => src + KVS;
export const shadeDesc = (module, pl, label, formats) => ({
  label,
  layout: pl,
  vertex: { module, entryPoint: 'kVs' },
  fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format })) },
  depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater' },
});

function relVP(V, eye, o, at) {
  const m = V.m;
  for (let i = 0; i < 12; i++) o[at + i] = m[i];
  for (let k = 0; k < 4; k++) o[at + 12 + k] = m[k] * eye[0] + m[4 + k] * eye[1] + m[8 + k] * eye[2] + m[12 + k];
}

export function createCache(ctx, host) {
  const d = ctx.device,
    E = ctx.engine,
    opt = ctx.options?.speedStation?.cache;
  const I = readResolve(host.resolve);
  if (!I || !fitsShade(host.src)) throw new Error('the interface between shading and resolve changed');
  const S0 = ctx.services.station?.surface;
  if (!S0) throw new Error('no surface targets');
  const targets = () => S0.targets();
  const cfg = { ...CACHE, ...(opt && typeof opt === 'object' ? opt : {}) };
  const api = { cfg, on: opt !== false, active: false, resets: 0 };
  const fLay = layout(d, ['u', 't', 'd', 't', 's', 's']),
    kLay = layout(d, ['u', 't', 'd', 't', 'w', 'w', 't', 't', 't', 'd']);
  const pl = (l) => d.createPipelineLayout({ bindGroupLayouts: [ctx.globalLayout, l] });
  const fm = d.createShaderModule({ code: E.lib.resolve(FIND), label: 'spFind' }),
    km = d.createShaderModule({ code: E.lib.resolve(KEEP(I)), label: 'spKeep' });
  let P = null;
  let vLay = null,
    vPipe = null,
    vsrc = '';
  if (host.vis && host.inputs && nearVis(host.src)) {
    vsrc = stripComments(E.lib.resolve(FULLSCREEN_VS + '\n' + host.vis));
    const vcode = wrapVis(vsrc, VIS_SPEC.length);
    if (vcode) {
      vLay = layout(d, [...VIS_SPEC, 'd']);
      const L = host.layouts.slice();
      L[1] = vLay;
      const m = d.createShaderModule({ code: vcode, label: 'spVis' });
      vPipe = d
        .createRenderPipelineAsync({
          label: 'spVis',
          layout: d.createPipelineLayout({ bindGroupLayouts: L }),
          vertex: { module: m, entryPoint: 'vsFull' },
          fragment: { module: m, entryPoint: 'kFs', targets: [{ format: 'rgba16float' }] },
        })
        .catch(() => null);
    }
  }
  api.ready = Promise.all([
    d.createRenderPipelineAsync({
      label: 'spFind',
      layout: pl(fLay),
      vertex: { module: fm, entryPoint: 'vsFull' },
      fragment: { module: fm, entryPoint: 'fs', targets: host.formats.map((format) => ({ format })) },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    }),
    d.createComputePipelineAsync({ label: 'spKeep', layout: pl(kLay), compute: { module: km, entryPoint: 'main' } }),
    vPipe,
  ]).then(
    ([find, keep, vis]) => {
      P = { find, keep, vis };
      api.masksVis = !!vis;
    },
    (e) => {
      api.error = String(e.message || e);
      console.warn('[speed-station] shade cache unavailable:', api.error);
    },
  );
  const NF = (MAXL + 1) * 16 + MAXL * 4 + 16,
    u = new Float32Array(NF),
    ui = new Uint32Array(u.buffer);
  const ub = d.createBuffer({ size: NF * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let T = null,
    frame = 0,
    held = 0,
    scan = 0,
    ring = [],
    anchor = null,
    reset = true,
    last = null,
    sig = null,
    open = false;
  const U0 = host.U ? new Float32Array(host.U.length) : null;
  const layers = () => {
    const t = targets().all[0],
      lim = Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize);
    let L = cfg.period >= 8 ? 8 : cfg.period >= 4 ? 4 : 2;
    while (L > 2 && t.width * t.height * 8 * L > lim) L >>= 1;
    return L;
  };
  function free() {
    if (T) {
      T.own.forEach((x) => x.destroy());
      T = null;
    }
  }
  function alloc(S, L) {
    free();
    const w = S.all[0].width,
      h = S.all[0].height,
      n = w * h;
    const m = d.createTexture({
        label: 'spMask',
        size: [w, h],
        format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
      mv = m.createView();
    const cells = d.createBuffer({ size: n * 8 * L, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const side = d.createBuffer({ size: n * 16, usage: GPUBufferUsage.STORAGE });
    T = {
      src: S,
      L,
      w,
      h,
      n,
      mv,
      cells,
      own: [m, cells, side],
      gen: new Uint8Array(L),
      F: bg(d, fLay, [ub, S.g[0], S.dep, S.g[4], cells, side]),
      K: bg(d, kLay, [ub, S.g[0], S.dep, S.L[0], cells, side, S.L[1], S.L[2], S.L[3], mv]),
      V: vLay && host.inputs().length === VIS_SPEC.length ? bg(d, vLay, [...host.inputs(), mv]) : null,
    };
    api.bytes = n * 8 * L + n * 20;
    reset = true;
  }
  const SKIP = /^(view|proj|inv|prev|cam|resolution|jitter|params|wind|lens|flash|beam(Dir|Shadow))/;
  const WATCH = [
    ...new Set([
      'keyDir',
      'keyColor',
      'fogColor',
      'opt',
      'opt2',
      'opt3',
      ...[...(host.src + vsrc).matchAll(/\bframe\.(\w+)/g)].map((m) => m[1]),
    ]),
  ].filter((k) => !SKIP.test(k));
  const EXTRA = new Set(['viewProjNJ']);
  let pace = [];
  function moved(st, fr) {
    if (!fr.historyValid || !sig) pace = [];
    if (!sig) return false;
    let r = false;
    for (let i = 0; i < st.length; i++) {
      const x = st[i],
        d = x - sig[i],
        big = Math.abs(d) > 1e-3 * Math.max(1, Math.abs(x));
      if (!st.x[i] || cfg.strict) {
        if (big) r = true;
        continue;
      }
      const q = pace[i] || (pace[i] = { d: 0, n: 0 });
      const even = d !== 0 && q.d !== 0 && Math.abs(d - q.d) <= 0.25 * Math.abs(q.d) + 1e-5 * Math.max(1, Math.abs(x));
      q.n = even ? q.n + 1 : 0;
      q.d = d;
      if (big && q.n < 1) r = true;
    }
    return r;
  }
  function lightState(v) {
    const s = [];
    s.x = [];
    for (const k of WATCH) {
      const a = v[k];
      if (a)
        for (let i = 0; i < a.length; i++)
          if (!(i === 1 && (k === 'misc' || k === 'stage'))) {
            if (EXTRA.has(k)) s.x[s.length] = 1;
            s.push(a[i]);
          }
    }
    s.push(ctx.services.transport?.rebakes || 0);
    return s;
  }
  let gi = null;
  const watchBake = () => {
    if (gi || !S0.gi?.bake) return;
    gi = S0.gi;
    const bake = gi.bake;
    gi.bake = function (...a) {
      reset = true;
      return bake.apply(this, a);
    };
  };
  function steady(fr) {
    const v = fr.frame.views,
      tr = ctx.services.transport;
    if (v.flashPos?.[3] > 0 || v.beamOrigin?.[3] > 0 || v.flashDir?.[3] > 0) return false;
    if (E.dynamic?.list?.length || E._hadMoving || tr?.occluders?.length || tr?.busy) return false;
    return true;
  }
  const off = () => {
    reset = true;
    last = null;
    return false;
  };
  const att = (loadOp) => T.src.L.map((view) => ({ view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 0] }));
  api.drop = () => {
    api.active = false;
    open = false;
    reset = true;
    last = null;
  };
  api.begin = (enc, fr, mask, split = true) => {
    api.active = false;
    open = false;
    watchBake();
    if (!api.on || !P || E.off?.has('speedCache') || !steady(fr)) return off();
    const S = targets(),
      L = layers();
    if (!T || T.src !== S || T.L !== L) alloc(S, L);
    const v = fr.frame.views,
      eye = [v.camPos[0], v.camPos[1], v.camPos[2]];
    const cam = {
      m: Float64Array.from(v.viewProj),
      nj: Float64Array.from(v.viewProjNJ),
      eye,
      f: [v.camFwd[0], v.camFwd[1], v.camFwd[2]],
      ty: v.camRight[3],
    };
    const st = lightState(v);
    if (moved(st, fr)) reset = true;
    sig = st;
    if (U0) {
      const U = host.U,
        o = host.nU;
      for (let i = 0; i < U.length; i++)
        if (U[i] !== U0[i] && i !== o && i !== o + 1) {
          reset = true;
          U0.set(U);
          break;
        }
    }
    let fast = false;
    if (last && fr.historyValid) {
      const F = E.shadowFocus?.center || [0, 20, 0];
      const dist = Math.max(20, Math.hypot(eye[0] - F[0], eye[1] - F[1], eye[2] - F[2]));
      const p = [0, 1, 2].map((k) => eye[k] + cam.f[k] * dist);
      const m = last.nj,
        cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      const cx = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / cw,
        cy = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / cw;
      const mv = Math.hypot(cx * T.w * 0.5, cy * T.h * 0.5) * (756 / T.h);
      const along = (Math.abs(cw - dist) / dist) * 0.25 * 756;
      api.move = Math.max(mv, along);
      if (!(cw > 0) || api.move > cfg.maxMove || Math.abs(Math.log(cam.ty / last.ty)) > 0.01) fast = true;
    }
    last = cam;
    if (fast) {
      reset = true;
      return false;
    }
    if (reset || !fr.historyValid) {
      reset = false;
      frame = 0;
      held = 0;
      scan = 0;
      ring = [];
      T.per = 0;
      anchor = { m: cam.nj, eye, f: cam.f, ty: cam.ty };
      api.resets++;
    } else {
      frame++;
      held = Math.min(held + 1, L - 1);
      if (scan > 0) scan--;
      const mv = Math.hypot(eye[0] - anchor.eye[0], eye[1] - anchor.eye[1], eye[2] - anchor.eye[2]);
      const dt = cam.f[0] * anchor.f[0] + cam.f[1] * anchor.f[1] + cam.f[2] * anchor.f[2];
      if (dt < 0.85 || mv > 60 || Math.abs(Math.log(cam.ty / anchor.ty)) > 0.4) {
        anchor = { m: cam.nj, eye, f: cam.f, ty: cam.ty };
        scan = L;
      }
    }
    const slot = frame % L;
    let gen = T.gen[slot] + 1;
    if (gen > 63) {
      gen = 1;
      enc.clearBuffer(T.cells, slot * T.n * 8, T.n * 8);
    }
    T.gen[slot] = gen;
    ring[slot] = { cam, gen };
    const G0 = (MAXL + 1) * 16;
    for (let a = 0; a <= held; a++) {
      const s = (slot - a + L) % L,
        r = ring[s];
      if (a) relVP(r.cam, eye, u, a * 16);
      ui[G0 + a * 4] = r.gen;
      ui[G0 + a * 4 + 1] = s * T.n;
      ui[G0 + a * 4 + 2] = s;
    }
    relVP(anchor, eye, u, MAXL * 16);
    const per = fr.dt > cfg.maxStep ? Math.max(1, L >> Math.min(3, Math.round(Math.log2(fr.dt * 30)))) : L;
    if (per !== T.per) {
      if (T.per) scan = L;
      T.per = per;
    }
    const o = G0 + MAXL * 4;
    ui.set([frame % 1024, L, held, scan], o);
    u.set([cfg.tile, cfg.apron, cfg.tol, cfg.lobe, cfg.part, per, cfg.debug, cfg.ssr], o + 4);
    for (const m of cfg.live || []) mask &= ~(1 << m);
    ui[o + 12] = mask >>> 0;
    d.queue.writeBuffer(ub, 0, u);
    T.split = !!(held && P.vis && T.V && cfg.vis && split);
    if (T.split) {
      const p = enc.beginRenderPass({
        label: 'spFind',
        colorAttachments: att('clear'),
        depthStencilAttachment: { view: T.mv, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 },
      });
      p.setPipeline(P.find);
      p.setBindGroup(0, E.globalBG);
      p.setBindGroup(1, T.F);
      p.draw(3);
      p.end();
    }
    open = true;
    return true;
  };
  api.vis = (enc, view, groups) => {
    if (!open || !T.split) return false;
    const p = enc.beginRenderPass({
      label: 'spVis',
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1000, 1] }],
    });
    p.setPipeline(P.vis);
    groups.forEach((g, i) => p.setBindGroup(i, i === 1 ? T.V : g));
    p.draw(3);
    p.end();
    return true;
  };
  api.plain = (enc, groups, pipes) => {
    const S = targets();
    if (!T || T.src !== S) alloc(S, layers());
    const p = enc.beginRenderPass({
      label: 'spShade',
      colorAttachments: att('clear'),
      depthStencilAttachment: { view: T.mv, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 },
    });
    groups.forEach((g, i) => p.setBindGroup(i, g));
    for (const q of pipes) {
      p.setPipeline(q);
      p.draw(3);
    }
    p.end();
  };
  Object.assign(api, { wrap: wrapShade, desc: shadeDesc });
  api.finish = (enc, groups, pipes) => {
    const ld = T.split ? 'load' : 'clear';
    const p = enc.beginRenderPass({
      label: 'spShade',
      colorAttachments: att(ld),
      depthStencilAttachment: { view: T.mv, depthLoadOp: ld, depthStoreOp: 'store', depthClearValue: 0 },
    });
    if (held && !T.split) {
      p.setPipeline(P.find);
      p.setBindGroup(0, E.globalBG);
      p.setBindGroup(1, T.F);
      p.draw(3);
    }
    groups.forEach((g, i) => p.setBindGroup(i, g));
    for (const q of pipes) {
      p.setPipeline(q);
      p.draw(3);
    }
    p.end();
    const c = enc.beginComputePass({ label: 'spKeep' });
    c.setPipeline(P.keep);
    c.setBindGroup(0, E.globalBG);
    c.setBindGroup(1, T.K);
    c.dispatchWorkgroups(Math.ceil(T.w / 8), Math.ceil(T.h / 8));
    c.end();
    api.active = true;
    open = false;
  };
  return api;
}
