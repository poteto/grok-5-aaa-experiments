import { farSwitch, farWet, FAR_CULL } from '../../invertfar/far.js';
import { farBodies, farInit, farK, farHook, farEntry, FARROCK_LAYOUT } from '../../streamtex/far.js'; /*farrock*/
import { FAR_WGSL } from '../../invertfar/shade.js';

import { createBuffer, storageBuffer, uniformBuffer } from '../../engine/gpu.js';
import { layout, bg, pipeC, pipeR } from '../../station/surface/util.js';
import { cragConfig } from './config.js';
import { loadCrag, dropCrag, cragTexture } from './data.js';
import { CRAG_SHADE } from './shade.wgsl.js';
import { STK_WGSL, STK_LOOK, stkUniforms, stkTexture } from '../../stonefx/stacks.js';

const GF = ['rgba16float', 'rg32float', 'rgba8unorm', 'rgba8unorm', 'rg16float'];
const VBUF = {
  arrayStride: 24,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'unorm8x4' },
    { shaderLocation: 3, offset: 20, format: 'unorm8x4' },
  ],
};

const CULL = /* wgsl */ `
// #include globals
// #include math
struct Cl { s: vec4f, cone: vec4f, r: vec4u };
struct CU { n: vec4u, k: vec4f, slot: array<vec4u, 8> }; //
@group(1) @binding(0) var<uniform> cu: CU;
@group(1) @binding(1) var<storage, read> cl: array<Cl>;
@group(1) @binding(2) var<storage, read> src: array<u32>;
@group(1) @binding(3) var<storage, read_write> vis: array<u32>;
@group(1) @binding(4) var<storage, read_write> dst: array<u32>;
@group(1) @binding(5) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(6) var<storage, read> inst: array<vec4f>;
@group(1) @binding(7) var<storage, read_write> ilist: array<u32>;

fn inView(c: vec3f, r: f32) -> bool {
  let d = c - frame.camPos.xyz; let z = dot(d, frame.camFwd.xyz);
  if (z < -r) { return false; }
  let ty = frame.camRight.w; let tx = ty * frame.camUp.w;
  let x = abs(dot(d, frame.camRight.xyz)); let y = abs(dot(d, frame.camUp.xyz));
  return x - z * tx < r * sqrt(1.0 + tx * tx) && y - z * ty < r * sqrt(1.0 + ty * ty);
}
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= cu.n.x) { return; }
  let c = cl[g.x]; var on = inView(c.s.xyz, c.s.w);
  if (on && c.cone.w < 1.5) { let d = c.s.xyz - frame.camPos.xyz; if (dot(d, c.cone.xyz) >= c.cone.w * length(d) + c.s.w) { on = false; } }
  ${FAR_CULL}
  vis[g.x * 2u] = select(0u, c.r.y, on);
}
//
var<workgroup> part: array<vec2u, 256>;
@compute @workgroup_size(256) fn scan(@builtin(local_invocation_index) li: u32) {
  let per = (cu.n.x + 255u) / 256u; let a = li * per; let b = min(a + per, cu.n.x);
  var s = vec2u(0u);
  for (var i = a; i < b; i++) { s[cl[i].r.z] += vis[i * 2u]; }
  part[li] = s; workgroupBarrier();
  for (var o = 1u; o < 256u; o <<= 1u) { var v = vec2u(0u); if (li >= o) { v = part[li - o]; } workgroupBarrier(); part[li] += v; workgroupBarrier(); }
  var run = part[li] - s;
  for (var i = a; i < b; i++) { let k = cl[i].r.z; vis[i * 2u + 1u] = run[k] + select(0u, cu.n.z, k == 1u); run[k] += vis[i * 2u]; }
  if (li == 255u) {
    atomicStore(&args[0], part[255].x); atomicStore(&args[1], 1u); atomicStore(&args[5], part[255].y); atomicStore(&args[6], 1u); atomicStore(&args[7], cu.n.z);
    for (var i = 0u; i < 32u; i++) { atomicStore(&args[10u + i * 5u + 1u], 0u); }
  }
}
@compute @workgroup_size(64) fn copy(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = w.x + w.y * 32768u; if (i >= cu.n.x) { return; }
  let n = vis[i * 2u]; if (n == 0u) { return; }
  let s = cl[i].r.x; let d = vis[i * 2u + 1u];
  for (var k = li; k < n; k += 64u) { dst[d + k] = src[s + k]; }
}
@compute @workgroup_size(1) fn reset() { for (var i = 0u; i < 32u; i++) { atomicStore(&args[10u + i * 5u + 1u], 0u); } }
@compute @workgroup_size(64) fn cullI(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= cu.n.y) { return; }
  let a = inst[g.x * 3u]; let b = inst[g.x * 3u + 1u]; let c = inst[g.x * 3u + 2u];
  if (!inView(a.xyz, a.w)) { return; }
  let px = a.w * cu.k.x / max(distance(a.xyz, frame.camPos.xyz), 1.0);
  if (px < cu.k.y) { return; }
  let bucket = u32(c.w) * 16u + u32(b.w) * 2u + select(1u, 0u, px > cu.k.z);
  let slot = atomicAdd(&args[10u + bucket * 5u + 1u], 1u);
  ilist[cu.slot[bucket / 4u][bucket % 4u] + slot] = g.x;
}`;

const VCOMMON = /* wgsl */ `
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f };
struct VO { @location(7) fq: vec4f, @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) a: vec4f, @location(3) b: vec2f, @location(4) e: vec4f };
@group(2) @binding(0) var<storage, read> inst: array<vec4f>;
@group(2) @binding(1) var<storage, read> ilist: array<u32>;
@group(2) @binding(5) var<storage, read> ibase: array<u32>;
fn instAt(v: VI, ii: u32) -> u32 { return ilist[ibase[u32(v.b.y * 255.0 + 0.5)] + ii]; }
fn rotI(v: vec3f, r: vec3f) -> vec3f {
  let cy = cos(r.x); let sy = sin(r.x); var q = vec3f(v.x * cy - v.z * sy, v.y, v.x * sy + v.z * cy);
  let cx = cos(r.y); let sx = sin(r.y); q = vec3f(q.x, q.y * cx - q.z * sx, q.y * sx + q.z * cx);
  let cz = cos(r.z); let sz = sin(r.z); return vec3f(q.x * cz - q.y * sz, q.x * sz + q.y * cz, q.z);
}
fn emit(p: vec3f, n: vec3f, a: vec4f, b: vec2f) -> VO { var o: VO; o.w = p; o.n = n; o.a = a; o.b = b; o.pos = frame.viewProj * vec4f(p, 1.0); return o; }
@vertex fn vs(v: VI) -> VO { var fo = farVs0(v); if (v.n.w > -0.25 && v.b.y > 0.25) { fo.fq = vec4f(v.b.yzw, 1.0); } return fo; }
fn farVs0(v: VI) -> VO { if (v.n.w < -0.5) { var o = emit(v.p, v.n.xyz, v.a, vec2f(v.b.x, 0.0)); o.e = vec4f(v.b.yzw, 1.0); return o; } return emit(v.p, v.n.xyz, v.a, vec2f(v.b.x, v.n.w)); }
fn instPos(v: VI, i: u32) -> vec3f { let a = inst[i * 3u]; let b = inst[i * 3u + 1u]; return a.xyz + rotI(v.p * vec3f(a.w, a.w * 1.1, a.w), b.xyz); }
@vertex fn vsI(v: VI, @builtin(instance_index) ii: u32) -> VO {
  let i = instAt(v, ii); let b = inst[i * 3u + 1u]; let c = inst[i * 3u + 2u];
  return emit(instPos(v, i), rotI(v.n.xyz, b.xyz), vec4f(v.a.x * c.y, v.a.y + 0.1, c.x, c.z), vec2f(0.1, 0.0));
}
@vertex fn vsU(v: VI, @builtin(instance_index) ii: u32) -> VO {
  if (ii == 0u) {
    var fo = farVs0(v);
    if (v.n.w > -0.25 && v.b.y > 0.25) { fo.fq = vec4f(v.b.yzw, 1.0); }
    return fo;
  }
  let i = instAt(v, ii - 1u); let b = inst[i * 3u + 1u]; let c = inst[i * 3u + 2u];
  return emit(instPos(v, i), rotI(v.n.xyz, b.xyz), vec4f(v.a.x * c.y, v.a.y + 0.1, c.x, c.z), vec2f(0.1, 0.0));
}`;

const GBUF =
  '// #include common\n' +
  VCOMMON +
  /* wgsl */ `
struct GO { @location(0) a: vec4f, @location(1) b: vec2f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec2f };
@fragment fn fs(i: VO) -> GO {
  var o: GO; o.a = vec4f(normalize(i.n), 0.0); o.b = i.w.xz; o.c = vec4f(0.5, saturate(0.5 - max(i.w.y, 0.0) * 0.03), i.a.y * 0.7, 0.0); o.d = vec4f(vec3f(0.5 * (0.9 + 0.25 * i.a.z + 0.15 * i.a.w)), i.a.x); o.e = cameraVelocity(i.w); return o;
}`;
const SHADOW =
  '// #include globals\n// #include shadowview\n' +
  VCOMMON +
  /* wgsl */ `
@vertex fn vsS(v: VI) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(v.p, 1.0); }
@vertex fn vsSI(v: VI, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(instPos(v, instAt(v, ii)), 1.0); }`;

const FWD = farHook(
  '// #include common\n// #include oceansample\n' +
    VCOMMON +
    /* wgsl */ `
@group(2) @binding(2) var cragT: texture_2d_array<f32>;
@group(2) @binding(3) var<uniform> farTune: array<vec4f, 2>; var<private> tune: vec4f; //
@group(2) @binding(4) var topT: texture_2d<f32>;
` +
    CRAG_SHADE +
    /* wgsl */ `
fn cLobe() -> vec3f {
  let kh = normalize(frame.keyDir.xz + vec2f(1e-4, 0.0)); let cf = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0));
  let s = cf.x * kh.y - cf.y * kh.x; let side = vec2f(-cf.y, cf.x) * clamp(0.6 + 2.5 * s, -1.0, 1.0);
  let h = normalize(kh + side * 0.9 * smoothstep(-0.2, 0.9, dot(kh, cf)) + vec2f(1e-4));
  return normalize(vec3f(h.x, 0.42, h.y));
}
fn cNeutral(c: vec3f) -> vec3f { return mix(c, vec3f(luminance(c)), 0.7); }
fn topAt(xz: vec2f) -> f32 { return textureSampleLevel(topT, sampClamp, (xz + 1536.0) / 3072.0, 0.0).r; }
fn cShadow(p: vec3f, L: vec3f) -> f32 {
  var s = 1.0; var t = 6.0;
  for (var i = 0; i < 10; i++) { let q = p + L * t; s = min(s, saturate((q.y - topAt(q.xz)) / (t * 0.12 + 2.0) + 0.5)); t *= 1.45; if (s <= 0.0) { break; } }
  return s;
}
` +
    STK_WGSL +
    `
` +
    FAR_WGSL +
    `
@fragment fn fs(i: VO) -> SceneOut { tune = farTune[0]; farWetK = farTune[1].x;
  let P = i.w; let N = normalize(i.n); let toC = frame.camPos.xyz - P; let dist = length(toC); let V = toC / dist;
  let dx = dpdx(P); let dy = dpdy(P);
  var C: CragIn; C.P = P; C.N = N; C.dx = dx * 0.7; C.dy = dy * 0.7; C.ao = i.a.x; C.cav = i.a.y; C.tone = i.a.z; C.fresh = i.a.w; C.flow = i.b.x; C.turf = i.b.y; C.wash = 0.0;
  C.fp = dist * 2.0 * frame.camRight.w * frame.resolution.w;
  C.scale = select(2.5, 1.6, length(P.xz) < 300.0);
  let stk = i.e.w > 0.5 && stkU[0].x > 0.5;
  let isFar = i.fq.w > 0.5; if (isFar) { C = farIn(C, i.fq); }
  if (stk) { C = stkIn(C, i.e); }
  var o = cragSurface(C);
  if (stk) { o = stkSurf(o, C, i.a, i.e); }
  if (isFar) { o = farSurf(o, C, i.fq); }
  let n = normalize(o.n + V * max(0.0, 0.05 - dot(o.n, V)));
  let nearK = 1.0 - smoothstep(250.0, 600.0, length(P.xz));
  let wetL = 1.0 - smoothstep(5.0, 13.0, P.y + (o.h - 0.5) * 8.0 + (i.a.z - 0.5) * 4.0);
  let alb = o.alb * tune.x * mix(1.0, 0.75 + 0.55 * i.a.z, 0.8 * (1.0 - o.turf)) * mix(1.0, 0.5, wetL) * mix(1.0, 0.8, smoothstep(0.5, 0.9, N.y));
  let vis = saturate(i.a.x * (1.0 - i.a.y * 0.4)) * o.ao;
  let l1 = cLobe(); let l2 = normalize(vec3f(-l1.x, 0.75, -l1.z));
  let k = frame.misc.x;
  let open = cNeutral(shIrradiance(n) * INV_PI * frame.keyColor.w);
  let a = saturate(dot(n, l1) * 0.85 + 0.15); let b = saturate(dot(n, l2) * 0.9 + 0.1);
  let lobe = vec3f(1.0, 0.98, 0.96) * (a * a * 0.62) * 1.6 * 0.7 + vec3f(0.9, 0.95, 1.03) * (b * b * 0.07);
  let front = lookFront();
  let fr = mix(1.12, 0.72, front);
  let cf2 = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0)); let kh2 = normalize(frame.keyDir.xz + vec2f(1e-4, 0.0));
  let sd2 = vec2f(cf2.y, -cf2.x); let h3 = normalize(-cf2 * 0.45 + sd2 * clamp(0.9 + 3.0 * dot(kh2, sd2), -1.0, 1.0) + vec2f(1e-4));
  let sideK = mix(0.55, 1.6, smoothstep(-0.4, 0.9, dot(n, normalize(vec3f(h3.x, 0.55, h3.y)))));
  let occ = cragBounce(mix(0.15, 1.0, vis), alb);
  var c = alb * (open * 4.0 * mix(1.0, 0.8, saturate(n.y)) + (cNeutral(lookSkyFill(n)) * 0.45 + lobe * k) * 0.7) * fr * occ * sideK;
  c += alb * vec3f(0.95, 0.97, 1.0) * 0.03 * k * (0.45 + 0.55 * vis);
  let L = frame.keyDir.xyz; let nl = dot(n, L);
  if (nl > 0.0 && dot(N, L) > -0.1) {
    let sh = cShadow(P + N * 4.0, L) * sunGate(P) * smoothstep(-0.05, 0.3, dot(N, L));
    let K = frame.keyColor.rgb * 0.7 / 1.2 * lookLandSun(P) * mix(1.1, 0.62, front) * tune.w;
    var d = alb * INV_PI * nl * cragEON(alb, 0.8, n, L, V) * cragMicro(nl, vis) * K * sh;
    d += min(specularGGX(o.nc, V, L, o.filmR, vec3f(0.025)), vec3f(0.8)) * o.film * K * sh * 0.5;
    c += d / (1.0 + luminance(d) / 0.3);
  }
  let R = reflect(-V, o.nc); let nov = max(dot(o.nc, V), 0.02);
  let env = min(envRadiance(normalize(vec3f(R.x, max(R.y, 0.05), R.z)), 0.4) * frame.keyColor.w, vec3f(0.8));
  let spec = env * envBRDFApprox(vec3f(0.025), o.filmR, nov) * (0.1 + o.film + wetL * 0.5) * cragMicro(dot(R, N) + 0.3, vis) * (1.0 - o.turf);
  c += spec / (1.0 + luminance(spec) / 0.1);
  if (frame.flashPos.w > 0.0) { let f = flashLight(P); c += alb * INV_PI * max(dot(n, f.xyz), 0.0) * frame.flashColor.rgb * f.w * 0.8; }

  if (stk) { c = stkLight(c, o, C, V, i.a, i.e); }
  if (isFar) { c = farLight(c, o, C, V, i.fq); }
  if (!(isFar && i.fq.x < 0.75) && P.y < 24.0 && tune.y > 0.0 && stkU[2].w < 0.5) {
    let out2 = normalize(N.xz + vec2f(1e-3, 0.0));
    let sea = oceanDisplaceAt(P.xz + out2 * 6.0);
    let back = oceanDisplaceAt(P.xz + out2 * 6.0 - frame.wind.xy * 18.0);
    let crest = max(sea.y, back.y * 0.8);
    let expo = saturate(0.55 - 0.6 * dot(out2, frame.wind.xy));
    let reach = min((max(crest, 0.0) * (0.6 + 1.0 * expo) + 2.0) * tune.z, select(1e3, 1.0 + i.fq.z * 127.5 * 0.2, isFar));
    let u = (P.x * 0.8 + P.z * 0.6);
    let t = frame.camPos.w / 24.0;
    let g = vec2f(C.fp / 16.0, C.fp / 30.0);
    let f1 = textureSampleGrad(cragT, sampRepeat, vec2f(u / 16.0, -P.y / 30.0 - fract(t * 4.0)), 3, vec2f(g.x, 0), vec2f(0, g.y));
    let f2 = textureSampleGrad(cragT, sampRepeat, vec2f(u / 7.0, -P.y / 9.0 - fract(t * 8.0)), 2, vec2f(g.x * 2.0, 0), vec2f(0, g.y * 3.0)).z;
    let h = P.y - sea.y;
    let body = 1.0 - smoothstep(1.0, 3.5 + reach * 0.5 + dist * 0.004, h + (f1.z - 0.5) * 5.0);
    let drain = (1.0 - smoothstep(reach * 0.2, reach + 1.0, h + (f1.z - 0.5) * 5.0)) * smoothstep(0.35, 0.8, f1.x * 0.7 + C.flow * 0.5 + C.cav * 0.5 + (f2 - 0.5) * 1.5);
    let f = saturate(max(body * (0.8 + f2 * 0.8), drain * 0.7)) * tune.y * (0.8 + 0.2 * expo);
    let amb = ambientDiffuse(normalize(mix(vec3f(0, 1, 0), N, 0.5)));
    var fc = (amb * 1.5 + frame.keyColor.rgb * INV_PI * 0.25 * saturate(dot(N, L) + 0.2)) * vec3f(0.73, 0.76, 0.79) * (0.7 + 0.5 * f2);
    fc /= 1.0 + luminance(fc) / 1.4;
    c = mix(c, fc, f * 0.9);
  }
  var r: SceneOut; r.color = vec4f(c, 1.0); r.velocity = cameraVelocity(P); return r;
}`,
);

const hf = new Float32Array(1),
  hu = new Uint32Array(hf.buffer);
function toHalf(v) {
  hf[0] = v;
  const b = hu[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  return e <= 0 ? s : s | (e << 10) | (m >> 13);
}

export class CragModule {
  static id = 'crag';
  static needs = ['stack', 'ocean'];
  order = 6;
  async init(ctx) {
    const cfg = (this.cfg = cragConfig(ctx.options));
    this.ctx = ctx;
    if (!cfg.hero && !cfg.coast && !cfg.debris) return;
    const d = (this.d = ctx.device),
      D = await loadCrag(),
      tex = await cragTexture(ctx);
    this.look = { gain: 0.65, wash: 1.0, sun: 0.8, ...STK_LOOK };
    const kit = D.heads.slice(0, 16),
      hero = D.heads[16],
      coast = D.heads.slice(17);
    kit.forEach((h, k) => {
      for (let i = 0; i < h.nv; i++) D.vb[(h.v0 + i) * 24 + 21] = k;
    });
    const frb = farBodies(D);
    this.vb = createBuffer(d, D.vb, GPUBufferUsage.VERTEX, 'cragV');
    this.ib = createBuffer(d, D.I, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, 'cragI');
    dropCrag();
    const use = [...(cfg.hero ? [hero] : []), ...(cfg.coast ? coast : [])];
    const nc = use.reduce((s, h) => s + h.nc, 0),
      CL = new Uint32Array(Math.max(1, nc) * 12);
    let at = 0;
    for (const h of use) {
      CL.set(D.CU.subarray(h.c0 * 12, (h.c0 + h.nc) * 12), at * 12);
      at += h.nc;
    }
    const heroIdx = cfg.hero ? hero.nt * 3 : 0,
      coastIdx = cfg.coast ? coast.reduce((s, h) => s + h.nt * 3, 0) : 0;
    const list = [];
    if (cfg.debris) {
      if (cfg.coast) for (let i = 0; i < D.coastInst.length; i += 12) list.push([D.coastInst, i, 1]);
    }
    const IN = new Float32Array(Math.max(1, list.length) * 12),
      cnt = new Uint32Array(32);
    list.forEach(([A, i, g], k) => {
      IN.set(
        [A[i], A[i + 1], A[i + 2], A[i + 3], A[i + 4], A[i + 5], A[i + 6], A[i + 7], A[i + 8], A[i + 9], A[i + 10], g],
        k * 12,
      );
      const b = g * 16 + A[i + 7] * 2;
      cnt[b]++;
      cnt[b + 1]++;
    });
    const slots = new Uint32Array(128),
      args = new Uint32Array(10 + 32 * 5);
    let tot = 0;
    this.buckets = [];
    for (let b = 0; b < 32; b++) {
      slots[b * 4] = tot;
      const h = kit[b % 16];
      args.set([h.nt * 3, 0, h.t0 * 3, 0, b >= 16 ? 1 : 0], 10 + b * 5);
      if (cnt[b]) this.buckets.push(b);
      tot += cnt[b];
    }
    this.nc = nc;
    this.ni = list.length;
    this.hero = hero;
    this.heroIdx = heroIdx;
    this.coastIdx = coastIdx;
    this.stats = ctx.services.crag = {
      tris: (heroIdx + coastIdx) / 3,
      heroTris: heroIdx / 3,
      coastTris: coastIdx / 3,
      clusters: nc,
      instances: list.length,
      instTris: list.reduce((s, [A, i]) => s + kit[A[i + 7] * 2].nt, 0),
      height: D.height,
      cfg,
      module: this,
    };
    const cu = new ArrayBuffer(160);
    new Uint32Array(cu, 32).set(Array.from({ length: 32 }, (_, b) => slots[b * 4]));
    new Uint32Array(cu).set([nc, list.length, heroIdx, 0]);
    this.cu = new Float32Array(cu);
    this.cu[5] = 1.5;
    this.cu[6] = 16;
    this.cub = createBuffer(d, this.cu, GPUBufferUsage.UNIFORM);
    this.dst = storageBuffer(d, (heroIdx + coastIdx) * 4, 'cragDst', GPUBufferUsage.INDEX);
    this.args = createBuffer(d, args, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC);
    const inb = createBuffer(d, IN, GPUBufferUsage.STORAGE),
      il = storageBuffer(d, tot * 4);
    const cl = layout(d, ['u', 's', 's', 'w', 'w', 'w', 's', 'w']);
    this.cbg = bg(d, cl, [
      this.cub,
      createBuffer(d, CL, GPUBufferUsage.STORAGE),
      this.ib,
      storageBuffer(d, nc * 8),
      this.dst,
      this.args,
      inb,
      il,
    ]);
    const base = [0, 1].map((g) =>
      createBuffer(
        d,
        Uint32Array.from({ length: 16 }, (_, k) => slots[(g * 16 + k) * 4]),
        GPUBufferUsage.STORAGE,
      ),
    );
    const gl = d.createBindGroupLayout({
      entries: [0, 1, 5].map((binding) => ({
        binding,
        visibility: GPUShaderStage.VERTEX,
        buffer: { type: 'read-only-storage' },
      })),
    });
    const gmk = (l) =>
      d.createBindGroup({
        layout: gl,
        entries: [
          [0, inb],
          [1, l],
          [5, base[0]],
        ].map(([binding, buffer]) => ({ binding, resource: { buffer } })),
      });
    this.gbg = gmk(il);
    const sl = new Uint32Array(Math.max(1, tot));
    const fill = new Uint32Array(32);
    list.forEach(([A, i, g], k) => {
      if (g) return;
      const b = A[i + 7] * 2 + 1;
      sl[slots[b * 4] + fill[b]++] = k;
    });
    this.shadowI = [];
    for (let b = 1; b < 16; b += 2) if (cnt[b]) this.shadowI.push([kit[b].nt * 3, cnt[b], kit[b].t0 * 3, 0, 0]);
    this.sbg = gmk(createBuffer(d, sl, GPUBufferUsage.STORAGE));
    const fl = layout(d, ['s', 's', 'a', 'u', 't', 's', 'u', 'a', ...FARROCK_LAYOUT]);
    this.farRock = await farInit(ctx, frb);
    this.stkU = uniformBuffer(d, 64);
    const stkV = await stkTexture(ctx);
    const th = new Uint16Array(512 * 512);
    for (let i = 0; i < th.length; i++) th[i] = toHalf(D.top[i]);
    const tt = d.createTexture({
      size: [512, 512],
      format: 'r16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    d.queue.writeTexture({ texture: tt }, th, { bytesPerRow: 1024 }, [512, 512]);
    this.tub = uniformBuffer(d, 32);
    this.fbg = bg(d, fl, [inb, il, tex.view, this.tub, tt.createView(), base[1], this.stkU, stkV, ...this.farRock.res]);
    const mk = (code, label, lay, targets, ds, cull = 'back', e = ['vs', 'vsI']) => {
      const m = ctx.shader(code, label);
      return e.map((entryPoint) =>
        entryPoint
          ? pipeR(d, {
              label,
              layout: lay,
              vertex: { module: m, entryPoint, buffers: [VBUF] },
              ...(targets ? { fragment: { module: m, entryPoint: 'fs', targets } } : {}),
              primitive: { cullMode: cull },
              depthStencil: ds,
            })
          : Promise.resolve(null),
      );
    };
    const ds = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
    const hasDebris0 = this.buckets.some((b) => b < 16);
    const [cp, gp, sp, fpOne] = await Promise.all([
      Promise.all(
        ['cull', 'scan', 'copy', 'cullI'].map((e) => pipeC(ctx, CULL, 'crag.' + e, [ctx.globalLayout, cl], e)),
      ),
      Promise.all(
        mk(
          GBUF,
          'cragG',
          ctx.pipelineLayout(null, gl),
          GF.map((format) => ({ format })),
          ds,
          'back',
          [heroIdx ? 'vs' : null, hasDebris0 ? 'vsI' : null],
        ),
      ),
      Promise.all(
        mk(SHADOW, 'cragS', ctx.pipelineLayout(ctx.viewLayout, gl), null, ds, 'none', [
          heroIdx ? 'vsS' : null,
          this.shadowI.length ? 'vsSI' : null,
        ]),
      ),
      Promise.all(
        mk(FWD, 'cragF', ctx.pipelineLayout(null, fl, true), ctx.sceneTargets(), ctx.sceneDepth(), 'back', [
          farEntry(),
        ]),
      ),
    ]);
    const fp = [fpOne[0], fpOne[0]];
    Object.assign(this, { cp, gp, sp, fp, ready: true });
    if (cfg.hero || cfg.debris) ctx.addGBufferDraw('crag', (p) => this.draw(p, this.gp, this.gbg, 0));
  }
  prepare(enc, fr) {
    const sv = this.ctx.services;
    if (sv.cragLook) {
      Object.assign(sv.station.look, sv.cragLook);
      sv.cragLook = null;
    }
    if (!this.ready) return;
    const f = fr.frame.views;
    this.cu[4] = fr.height / (2 * f.camRight[3]);
    this.cu[7] = farSwitch(this.ctx.engine);
    this.d.queue.writeBuffer(this.cub, 0, this.cu);
    this.d.queue.writeBuffer(this.stkU, 0, stkUniforms(this.look));
    this.d.queue.writeBuffer(
      this.tub,
      0,
      Float32Array.of(
        this.look.gain,
        this.look.wash,
        this.cfg.waveScale,
        this.look.sun,
        farWet(this.ctx.engine),
        farK(this.ctx.engine),
        0,
        0,
      ),
    );
    const p = enc.beginComputePass({ label: 'cragCull' });
    p.setBindGroup(0, this.ctx.engine.globalBG);
    p.setBindGroup(1, this.cbg);
    const [cull, scan, copy, cullI] = this.cp;
    if (this.nc) {
      p.setPipeline(cull);
      p.dispatchWorkgroups(Math.ceil(this.nc / 64));
      p.setPipeline(scan);
      p.dispatchWorkgroups(1);
      p.setPipeline(copy);
      p.dispatchWorkgroups(Math.min(this.nc, 32768), Math.ceil(this.nc / 32768));
    }
    if (this.ni) {
      p.setPipeline(cullI);
      p.dispatchWorkgroups(Math.ceil(this.ni / 64));
    }
    p.end();
  }
  draw(p, pipes, group, g) {
    const n = g ? this.coastIdx : this.heroIdx;
    if (this.off || (g && !n)) return;
    p.setBindGroup(2, group);
    p.setVertexBuffer(0, this.vb);
    if (n && pipes[0]) {
      p.setPipeline(pipes[0]);
      p.setIndexBuffer(this.dst, 'uint32');
      p.drawIndexedIndirect(this.args, g * 20);
    }
    if (pipes[1] && this.buckets.length && !this.noDebris) {
      p.setPipeline(pipes[1]);
      p.setIndexBuffer(this.ib, 'uint32');
      for (const b of this.buckets) if (b >> 4 === g) p.drawIndexedIndirect(this.args, 40 + b * 20);
    }
  }
  dispose() {
    this.farRock?.dispose();
  }
  drawOpaque(p) {
    if (this.ready) this.draw(p, this.fp, this.fbg, 1);
  }
  drawShadow(p, fr, i) {
    if (!this.ready || i > 0 || (!this.heroIdx && !this.shadowI.length)) return;
    p.setBindGroup(2, this.sbg);
    p.setVertexBuffer(0, this.vb);
    p.setIndexBuffer(this.ib, 'uint32');
    if (this.heroIdx && this.sp[0]) {
      p.setPipeline(this.sp[0]);
      p.drawIndexed(this.hero.nt * 3, 1, this.hero.t0 * 3);
    }
    if (this.shadowI.length && this.sp[1]) {
      p.setPipeline(this.sp[1]);
      for (const a of this.shadowI) p.drawIndexed(...a);
    }
  }
}
