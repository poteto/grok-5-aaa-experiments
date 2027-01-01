import { texture, uniformBuffer } from '../../engine/gpu.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import * as CAM from '../../world/camera.js';
import * as WL from '../../world/layout.js';
import { makePass, B } from '../../modules/post/pass.js';
import { COMMON, COC } from '../../modules/post/common.js';
import { TAA_WGSL } from '../../modules/post/taa.js';
import { remap, taaU } from '../../modules/post/perf_upscale.js';
import { MB_TILE, MB_TILE_WGSL, MB_NEIGH_WGSL, MB_GATHER_WGSL } from '../../modules/post/mblur.js';
import { BLOOM_DOWN_WGSL, BLOOM_UP_WGSL, SUNVIS_WGSL } from '../../modules/post/bloom.js';
import { GRADE as OLDG, wbMatrix } from '../../modules/post/grade.js';
import { DEFAULTS as OLD } from '../../modules/post/index.js';
import {
  LCOC,
  COMP,
  TILE,
  PRE_WGSL,
  MIP_WGSL,
  TILE_WGSL,
  TILED_WGSL,
  steadyTAA,
  gatherWGSL,
  GATHER,
  POST_WGSL,
} from './dof.js';
import { LOOKG, GKEYS, LUTN, GRADE_WGSL, LUT_WGSL } from './grade.js';
import { kernel, ubo, lum, ss, clamp } from './gpu.js';

import { BK, BKEYS, BOLD_WGSL, QROWS, valeGate } from './boldlook.js';
export const CAMK = {
  ...BK,
  ev: 0,
  meter: 0.6,
  key: -0.4,
  hiKey: 1.7,
  hiW: 0.6,
  meterMax: 1.5,
  range: 4.6,
  stretch: 0.45,
  stretchMax: 1.2,
  bloom: 0.03,
  veil: 0.003,
  diffuse: 0.04,
  sharpen: 0.65,
  clarity: 0.35,
  texture: 0.3,
  snowClarity: 1.25,
  vignette: 0.35,
  grain: 0.45,
  aperture: 1.0,
  teleOpen: 1.5,
  exactOpen: 0.7,
  hold: 1.0,
  near: 0.55,
  nearCap: 14,
  maxCoc: 0.028,
  farBlur: 8,
  closeBlur: 24,
  midBlur: 20,
  stalkBlur: 0.55,
  closeFollow: 0.1,
  closeRise: 24,
  closeShape: 0.66,
  closeNear: 0.8,
  shutter: 0.25,
  leapShutter: 0.33,
  mbMax: 6,
  leapMax: 20,
  fastShutter: 0.35,
  fastMax: 20,
  bokeh: 0.25,
  glow: 0.3,
  steady: 1,
  bgSharp: 0.3,
  wideBlur: 0,
  wideSharp: 0.8,
};

const FINAL =
  COMMON +
  COMP +
  LUT_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var dofColor: texture_2d<f32>;
@group(1) @binding(1) var dofDepth: texture_depth_2d;
@group(1) @binding(2) var dofFar: texture_2d<f32>;
@group(1) @binding(3) var dofNear: texture_2d<f32>;
@group(1) @binding(4) var bloomTex: texture_2d<f32>;
@group(1) @binding(5) var sunTex: texture_2d<f32>;
@group(1) @binding(6) var<uniform> U: PostU;
@group(1) @binding(8) var<uniform> Q: array<vec4f, ${QROWS}>;   // 0 clarity, vignette, grain, diffuse ; 1 meter slot, texture, glint stretch, glint gain ; 2 glint density, lit snow, view axis
@group(1) @binding(9) var dofGather: sampler;
@group(1) @binding(10) var dofFarS: texture_2d<f32>;
@group(1) @binding(12) var lut: texture_3d<f32>;
@group(1) @binding(13) var<storage, read> MT: array<vec4f>;
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rnd3(p: vec2u, s: u32) -> vec3f { let a = pcg(p.x + pcg(p.y + pcg(s))); let b = pcg(a); let c = pcg(b); return vec3f(f32(a & 0xffffu), f32(b & 0xffffu), f32(c & 0xffffu)) / 65536.0; }
fn tap(uv: vec2f) -> vec3f { let c = textureSampleLevel(dofColor, linearSmp, uv, 0.0).rgb; return c / (1.0 + luma(c) * U.a.x); }
@group(1) @binding(14) var gNorm: texture_2d<f32>;
// Sparse glints of single ice facets, fixed to the ground and drawn after the resolve so they keep their
// brightness. The lattice lies along the view of the shot; each level doubles its cells.
fn glintAt(q: vec2f, cs: vec2f, fp: vec2f, dens: f32, seed: u32, turn: f32) -> f32 {
  let g = q / cs; let cell = floor(g);
  let h = rnd3(bitcast<vec2u>(vec2i(cell)), seed);
  let area = cs.x * cs.y / (fp.x * fp.y);
  if (h.z > min(dens * area, 0.8)) { return 0.0; }
  let inset = min(fp * 1.6 / cs, vec2f(0.45));
  let at = inset + (1.0 - 2.0 * inset) * h.xy;
  let d = (g - cell - at) * cs / fp;
  let r2 = dot(d, d);
  if (r2 > 3.0) { return 0.0; }
  // each facet answers over a narrow turn of the view
  let ph = fract(h.x * 7.31 + h.y * 3.17);
  let tw = saturate(2.2 - abs(fract(ph + turn) - 0.5) * 5.0);
  return exp(-r2 * 1.6) * tw * (0.7 + 0.3 * fract(h.y * 11.3));
}
fn glints(uv: vec2f, zr: f32, c: vec3f, blur: f32) -> f32 {
  let G = Q[2];
  if (G.x <= 0.0 || zr <= 0.0 || blur > 3.0) { return 0.0; }
  let z = linearDepth(zr);
  if (z > 40.0) { return 0.0; }
  // sunlit snow only: bright, and warmer than shade
  let l = luma(c);
  let lit = smoothstep(0.62, 0.85, l / G.y) * smoothstep(0.95, 1.12, c.r / max(c.b, 1e-5));
  if (lit <= 0.0) { return 0.0; }
  let nt = textureLoad(gNorm, lin(vec2i(uv * X.c.xy), textureDimensions(gNorm)), 0);
  if (abs(nt.w - 1.0) > 0.05 || abs(nt.z - 0.6) > 0.02) { return 0.0; }
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let ray = (vec4f(ndc.x / frame.proj[0][0], ndc.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz;
  let wp = frame.camPos.xyz + ray * z;
  let dist = length(ray) * z;
  let v = ray * z / dist;
  let pxw = z * 2.0 * X.c.w / frame.proj[1][1];
  let fade = (1.0 - smoothstep(0.004, 0.007, pxw)) * (1.0 - smoothstep(1.0, 3.0, blur));
  if (fade <= 0.0) { return 0.0; }
  let fw = G.zw; let rt = vec2f(-fw.y, fw.x);
  let q = vec2f(dot(wp.xz, rt), dot(wp.xz, fw));
  // footprint of one pixel on the ground, from the slope of the ground itself
  let gn = octDecode(nt.xy);
  let fp = vec2f(pxw, pxw / clamp(abs(dot(v, normalize(mix(vec3f(0.0, 1.0, 0.0), gn, 0.7)))), 0.03, 1.0));
  // cells about seven to fourteen pixels across; the stretch along the view is fixed per shot
  let lv = log2(max(pxw * 7.0 / 0.004, 1.0)); let l0 = floor(lv); let lf = lv - l0;
  let c0 = vec2f(1.0, Q[1].z) * 0.004 * exp2(l0);
  let patchy = 0.3 + 1.4 * smoothstep(0.38, 0.62, textureSampleLevel(noiseTex, repeatSmp, wp.xz / 9.0, 0.0).r);
  let dens = G.x * patchy;
  let turn = dot(v, vec3f(9.0, 14.0, 11.0));
  var s = glintAt(q, c0, fp, dens * (1.0 - lf), u32(l0) * 7u + 3u, turn);
  if (lf > 0.02) { s += glintAt(q, c0 * 2.0, fp, dens * lf, u32(l0) * 7u + 10u, turn); }
  return s * lit * fade;
}
${BOLD_WGSL}
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let uv = i.uv; let p = vec2i(i.pos.xy); let px = X.c.zw;
  let c4 = textureLoad(dofColor, p, 0);
  let dc = dofComposite(p, uv, c4.rgb, sat1(c4.a), sat1(c4.a - 1.0));
  var c = dc.rgb;
  let zr = lensDepth(dofDepth, lin(p, textureDimensions(dofDepth)));
  let bgw = smoothstep(U.b.x * 1.3 + 3.0, U.b.x * 1.8 + 10.0, select(linearDepth(zr), 1e5, zr <= 0.0));
  var sh = U.c.z * (1.0 - smoothstep(0.5, 2.0, dc.a)) * (1.0 - U.g.y * bgw);
  let vg = valePre(uv, zr);
  sh *= vg.x;
  if (sh > 0.01) {
    // bright neutral snow keeps a gentler hand than bark, rock, fur and twigs
    let lc0 = luma(c) * U.a.x; let mx0 = max(c.r, max(c.g, c.b)); let ch0 = (mx0 - min(c.r, min(c.g, c.b))) / max(mx0, 1e-5);
    let tex = max(1.0 - smoothstep(0.12, 0.3, lc0), smoothstep(0.45, 0.7, (c.r - c.b) / max(mx0, 1e-5)) * smoothstep(0.4, 0.6, ch0));
    sh *= 1.0 + Q[1].y * (tex - 0.2);
    let n = tap(uv - vec2f(0.0, px.y)); let s = tap(uv + vec2f(0.0, px.y)); let e = tap(uv + vec2f(px.x, 0.0)); let w = tap(uv - vec2f(px.x, 0.0));
    let t = c / (1.0 + luma(c) * U.a.x);
    let mn = min(t, min(min(n, s), min(e, w))); let mx = max(t, max(max(n, s), max(e, w)));
    let amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3f(1e-4)), vec3f(0.0), vec3f(1.0)));
    let k = max(-amp * 0.16 * sh, vec3f(-0.22));
    let o = clamp((t + (n + s + e + w) * k) / (1.0 + 4.0 * k), mn, mx);
    c = o / max(1.0 - luma(o) * U.a.x, 1e-3);
  }
  let b4 = textureSampleLevel(bloomTex, linearSmp, uv, 0.0);
  let bl = b4.rgb / max(b4.a, 1e-4); let lb = max(luma(bl), 1e-5);
  // local contrast against a ring of neighbours on the same surface. Small differences grow; large ones
  // level off without reversing, and neighbours across a silhouette do not count.
  let ck = Q[0].x * (1.0 - smoothstep(1.0, 4.0, dc.a));
  if (ck > 0.01) {
    let l0 = log2(max(luma(c4.rgb), 1e-5));
    let rr = px * (5.0 * X.c.y / 1080.0);
    var acc = 0.0; var ws = 0.0;
    var O = array<vec2f, 4>(vec2f(1.1, 0.5), vec2f(-1.1, -0.5), vec2f(-0.5, 1.1), vec2f(0.5, -1.1));
    for (var k = 0; k < 4; k++) {
      let s = log2(max(luma(textureSampleLevel(dofColor, linearSmp, uv + O[k] * rr, 0.0).rgb), 1e-5)) - l0;
      let w = 1.0 / (1.0 + s * s * 1.5);
      acc += s * w; ws += w;
    }
    let d = -acc / max(ws, 1e-3);
    let dl = d / sqrt(1.0 + d * d * 4.0);
    let calmS = mix(1.0, X.a.w, smoothstep(0.1, 0.35, luma(c) * U.a.x));
    vFine = dl * saturate(ws / 1.5);
    c *= exp2(dl * ck * calmS * saturate(ws / 1.5) * vg.y);
  }
  let q = uv - 0.5; let asp = vec2f(X.c.x * px.y, 1.0);
  let sv = textureLoad(sunTex, vec2i(0), 0).x;
  let sd = length((uv - U.e.xy) * asp);
  var add = (bl - c) * U.a.y + U.k.rgb * U.k.w * sv * (exp(-sd / 0.3) * 0.6 + exp(-sd / 1.1) * 0.4);
  let la = max(luma(add), 0.0); let cap = 1.2 * max(luma(c), 0.0) + 0.02 / U.a.x;
  let r = la / cap; add *= 1.0 / sqrt(1.0 + r * r);
  let mt = MT[u32(Q[1].x)]; let ex = U.a.x * exp2(mt.x);
  c = (c + add) * ex;
  let hb = max(lb * ex - 0.5, 0.0);
  c += bl / lb * (hb / (1.0 + hb)) * Q[0].w;
  let rn = length(q * asp) / length(asp * 0.5);
  c *= exp2(-Q[0].y * rn * rn * rn);
  let seed = u32(U.c.w);
  let nz = rnd3(vec2u(p), seed * 2u + 1u);
  if (Q[0].z > 0.0) {
    let g = (nz.x + nz.y + nz.z - 1.5) * 2.0;
    c = max(c + sqrt(max(c, vec3f(0.0)) * 1e-4 + 2e-7) * g * Q[0].z, vec3f(0.0));
  }
  // per-shot range expansion about mid grey
  let le = log2(max(luma(c), 1e-6) / 0.18);
  c *= exp2((mt.y - 1.0) * 3.0 * tanh(le / 3.0));
  c = boldLook(c, uv, zr, ex, bl, dc.a);
  let N = ${LUTN}.0;
  var o = textureSampleLevel(lut, linearSmp, (gEnc(c) * (N - 1.0) + 0.5) / N, 0.0).rgb;
  let gl = glints(uv, zr, c4.rgb, dc.a);
  if (gl > 0.0) { o = mix(o, vec3f(1.0), saturate(gl * Q[1].w)); }
  let dr = rnd3(vec2u(p), 17u + seed * 3u);
  o += (dr.x + dr.y - 1.0) / 255.0;
  return vec4f(clamp(o, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

const BAKE =
  GRADE_WGSL +
  LUT_WGSL +
  /* wgsl */ `
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= vec3u(${LUTN}u))) { return; }
  textureStore(dst, g, vec4f(flGrade(gDec(vec3f(g) / ${LUTN - 1}.0)), 1.0));
}`;

const METER = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<vec4f>;   // x stops, y stretch, z mean, w spread
@group(0) @binding(2) var<uniform> M: array<vec4f, 3>;   // 0 base, key, share, max ; 1 range, stretch, stretchMax, blend
var<workgroup> hist: array<atomic<u32>, 64>;
const LO = -12.0; const SPAN = 16.0;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  if (li < 64u) { atomicStore(&hist[li], 0u); }
  workgroupBarrier();
  let dim = vec2f(textureDimensions(src));
  for (var k = 0u; k < 16u; k++) {
    let q = li * 16u + k; let cell = vec2f(f32((q * 37u) % 64u), f32(q / 64u));
    let uv = (cell + 0.5) / 64.0;
    let c = clamp(textureLoad(src, vec2i(uv * dim), 0).rgb, vec3f(0.0), vec3f(40.0));
    let e = log2(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4));
    let d = uv - 0.5; let w = u32(4.0 * (1.6 - min(1.0, 2.5 * dot(d, d))));
    atomicAdd(&hist[u32(clamp((e - LO) / SPAN * 64.0, 0.0, 63.0))], w);
  }
  workgroupBarrier();
  if (li != 0u) { return; }
  var tot = 0.0; for (var i = 0u; i < 64u; i++) { tot += f32(atomicLoad(&hist[i])); }
  var acc = 0.0; var sum = 0.0; var lo = 0.0; var hi = 0.0; var gl = false; var gh = false;
  for (var i = 0u; i < 64u; i++) {
    let h = f32(atomicLoad(&hist[i])); let e = LO + (f32(i) + 0.5) / 64.0 * SPAN; let bw = SPAN / 64.0;
    sum += h * e;
    if (!gl && acc + h >= tot * 0.05) { lo = e - bw * 0.5 + bw * (tot * 0.05 - acc) / max(h, 1.0); gl = true; }
    if (!gh && acc + h >= tot * 0.97) { hi = e - bw * 0.5 + bw * (tot * 0.97 - acc) / max(h, 1.0); gh = true; }
    acc += h;
  }
  let mean = sum / max(tot, 1.0);
  let st = clamp(1.0 + (M[1].x / max(hi - lo, 1.0) - 1.0) * M[1].y, 0.9, M[1].z);
  let want = mix(M[0].y - (mean + M[0].x), M[2].x / st - (hi + M[0].x), M[2].y);
  let now = vec4f(clamp(want * M[0].z, -M[0].w, M[0].w), st, mean, hi - lo);
  let slot = u32(M[1].w);
  o[slot] = select(mix(o[slot], now, 0.01), now, M[1].w >= 0.0 && fract(M[1].w) < 0.25);
}`;

const METERED = {};

export function createPost(r, ctx, st) {
  const dev = r.device,
    world = ctx?.world;
  if (world) CAM.setCameraWorld?.(world);
  const params = { ...structuredClone(OLD), grade: { ...OLDG } };
  const LL = st.layout?.light || {};
  const K = (st.cam = { ...CAMK, ...(LL.cam || {}), ...(st.layCam || {}), ...(ctx.options.light?.cam || {}) });
  const G = (st.grade = { ...LOOKG, ...(LL.grade || {}), ...(st.layGrade || {}), ...(ctx.options.light?.grade || {}) });
  const asked = LL.cam?.farBlur ?? st.layCam?.farBlur ?? st.layout?.meta?.tune?.['flcam.farBlur'];
  const askedC = LL.cam?.closeBlur ?? st.layCam?.closeBlur ?? st.layout?.meta?.tune?.['flcam.closeBlur'];
  const limK = () => (Number.isFinite(asked) && !Number.isFinite(askedC) && K.farBlur > 24 ? K.farBlur / 24 : 1);
  const SENSOR = (CAM.SENSOR_HEIGHT_MM || 20.25) / 1000;
  const U = ubo(r, 15, 'flPost'),
    X = ubo(r, 8, 'flLens'),
    Q = ubo(r, QROWS, 'flQ'),
    GU = ubo(r, 8, 'flGrade');
  const T = HDR_FORMAT,
    up = r.scale < 1,
    uo = ctx.options.upscale || {};
  const rm = (c) => (up ? remap(c) : c);
  const pass = (l, code, e, t) => {
    const P = makePass(r, 'fl_' + l, code, [...e, B.ubo(7), B.ubo(11)], t);
    return { bind: (res) => P.bind({ ...res, 7: U.buf, 11: X.buf }), run: P.run };
  };
  const taa0 = steadyTAA(TAA_WGSL.replace(COC, LCOC));
  const taaP = makePass(
    r,
    'taa',
    up ? taaU(taa0, 2.0, 1.0) : taa0,
    [B.tex(0), B.tex(1), B.utex(2), B.tex(3), B.depth(4), B.tex(5), B.ubo(6), B.nsmp(7)],
    [T, T],
  );
  const gsmp = dev.createSampler({ magFilter: 'nearest', minFilter: 'nearest' });
  const mbTileP = makePass(r, 'mbTile', rm(MB_TILE_WGSL), [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbNeighP = makePass(r, 'mbNeigh', rm(MB_NEIGH_WGSL), [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbP = makePass(r, 'mbGather', rm(MB_GATHER_WGSL), [B.tex(0), B.tex(1), B.depth(2), B.tex(3), B.ubo(4)], [T]);
  const preP = pass('pre', PRE_WGSL, [B.tex(0), B.depth(1)], [T, T, 'rg16float']);
  const mipP = pass('mip', MIP_WGSL, [B.tex(0), B.tex(1), B.tex(2)], [T, T, 'rg16float']);
  const tileP = pass('tile', TILE_WGSL, [B.tex(0), B.tex(1)], [T]);
  const tileD = pass('tileD', TILED_WGSL, [B.tex(0)], [T]);
  const gatP = pass('gather', gatherWGSL(), [B.tex(0), B.tex(1), B.tex(2), B.tex(3), B.nsmp(4)], [T, T]);
  const postP = pass('post', POST_WGSL, [B.tex(0), B.tex(1)], [T, T]);
  const add = {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  };
  const bD = makePass(r, 'bloomDown', rm(BLOOM_DOWN_WGSL), [B.tex(0), B.ubo(1), B.ubo(2)], [T]);
  const bU = makePass(r, 'bloomUp', rm(BLOOM_UP_WGSL), [B.tex(0), B.ubo(1), B.ubo(2)], [{ format: T, blend: add }]);
  const svP = makePass(r, 'sunVis', rm(SUNVIS_WGSL), [B.depth(0), B.tex(1), B.ubo(2)], [T]);
  const lutT = dev
    .createTexture({
      size: [LUTN, LUTN, LUTN],
      dimension: '3d',
      format: T,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label: 'flLut',
    })
    .createView();
  const bake = kernel(r, 'flLut', BAKE, 'uW', { frame: false }),
    bakeB = bake.bind([GU.buf, lutT]);
  const finP = makePass(
    r,
    'flFinal',
    FINAL,
    [
      B.tex(0),
      B.depth(1),
      B.tex(2),
      B.tex(3),
      B.tex(4),
      B.tex(5),
      B.ubo(6),
      B.ubo(8),
      B.tex(14),
      B.nsmp(9),
      B.tex(10),
      B.ubo(11),
      { binding: 12, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 13, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
    ],
    [r.outFormat || r.swapFormat],
  );
  const NB = 6;
  const lvl = (a, b) => {
    const x = uniformBuffer(dev, 16);
    dev.queue.writeBuffer(x, 0, new Float32Array([a, b, 0, 0]));
    return x;
  };
  const lvB = [...Array(NB)].map((_, k) => lvl(k ? 0 : 1, 0)),
    upB = [1, 1, 0.95, 0.9, 0.85, 0.8].map((w) => lvl(w, 1));
  let drawn = null,
    held = null,
    svDone = false,
    W = 0,
    H = 0,
    V = {},
    cache = new Map(),
    idx = 0,
    valid = false,
    lastG = '',
    lastCam = null;
  const all = [];
  const mk = (n, w, h, fmt = T, mips = 1) => {
    const t = texture(dev, w, h, fmt, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      label: 'fl_' + n,
      mips,
    });
    all.push(t);
    V[n] = t.createView();
    if (mips > 1) for (let m = 0; m < mips; m++) V[n + m] = t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  };
  const bg = (k, fn) => {
    let b = cache.get(k);
    if (!b) cache.set(k, (b = fn()));
    return b;
  };
  function resize(w, h, ow = w, oh = h) {
    if (up) {
      w = ow;
      h = oh;
    }
    W = w;
    H = h;
    all.forEach((t) => t.destroy());
    all.length = 0;
    V = {};
    cache = new Map();
    for (const k of [0, 1]) {
      mk('h' + k, w, h);
      mk('a' + k, w, h);
    }
    mk('mb', w, h);
    mk('mt', Math.ceil(w / MB_TILE), Math.ceil(h / MB_TILE), 'rg16float');
    mk('mn', Math.ceil(w / MB_TILE), Math.ceil(h / MB_TILE), 'rg16float');
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    mk('dF', hw, hh, T, 3);
    mk('dN', hw, hh, T, 3);
    mk('dC', hw, hh, 'rg16float', 3);
    for (const n of ['t0', 't2']) mk(n, Math.ceil(hw / TILE), Math.ceil(hh / TILE));
    for (const n of ['gF', 'gN', 'pF', 'pN']) mk(n, hw, hh);
    let bw = hw,
      bh = hh;
    for (let k = 0; k < NB; k++) {
      mk('b' + k, bw, bh);
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
    }
    mk('sv', 1, 1);
    valid = false;
    svDone = false;
  }
  function lens(f) {
    const cam = f.cam,
      L = st.lensOf(cam, f.time),
      h = H || r.outH || r.height;
    const focal = SENSOR / 2 / Math.tan(cam.fovY / 2);
    let fStop = params.fStopOverride || L.fStop || (focal < 0.05 ? 5.6 : 4);
    const s = Math.max(params.focusOverride || L.focus, focal * 1.5);
    const tele = ss(0.05, 0.12, focal);
    let c =
      ((0.5 * focal * focal) / (fStop * (s - focal)) / SENSOR) *
      h *
      K.aperture *
      (1 + ((L.exact ? K.exactOpen : K.teleOpen) - 1) * tele);
    const c0 = ((0.5 * focal * focal) / (fStop * (s - focal)) / SENSOR) * h;
    const lim = K.farBlur > 0 ? (Math.min(K.farBlur, Number.isFinite(asked) ? 8 : 1e9) * 0.5 * h) / 1080 : 1e9;
    if (c > lim && !params.fStopOverride) {
      fStop *= c / lim;
      c = lim;
    }
    return {
      ...L,
      focal,
      fStop,
      fStop0: params.fStopOverride || L.fStop || 4.5,
      s,
      c,
      c0,
      mx: K.maxCoc * h,
      hold: Math.max(0.01, ((c * K.hold) / s) * tele),
      tele,
    };
  }
  const shape = (L, z) => {
    const m = Math.abs((L.c * (z - L.s)) / Math.max(z, 1e-3)),
      q = m / L.mx;
    return m / Math.sqrt(Math.sqrt(1 + q ** 4));
  };
  function motion(f, L) {
    const dt = f.dt ?? 1 / 60;
    if (!f.prevViewProjNJ || f.historyValid === false || dt <= 0) return 0;
    const m0 = f.viewProjNJ,
      m1 = f.prevViewProjNJ;
    let best = 0;
    const pr = (m, p) => {
      const w = Math.max(m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15], 1e-3);
      return [
        (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
        (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
      ];
    };
    const test = (p, q) => {
      const a = pr(m0, p);
      if (Math.abs(a[0]) > 1.3 || Math.abs(a[1]) > 1.3) return;
      const b = pr(m1, q);
      best = Math.max(best, Math.hypot((a[0] - b[0]) * W * 0.5, (a[1] - b[1]) * H * 0.5));
    };
    const c = f.cam.position,
      fw = f.fwd,
      rl = Math.hypot(fw[0], fw[2]) || 1,
      rx = -fw[2] / rl,
      rz = fw[0] / rl,
      ty = Math.tan(f.cam.fovY / 2),
      tx = (ty * W) / H;
    for (const [sx, sy, k] of [
      [0, 0, 2],
      [-0.8, 0.5, 2],
      [0.8, 0.5, 2],
      [-0.8, -0.8, 0.6],
      [0.8, -0.8, 0.6],
    ]) {
      const d = Math.max(2, L.s) * k,
        p = [c[0] + (fw[0] + rx * sx * tx) * d, c[1] + (fw[1] + sy * ty) * d, c[2] + (fw[2] + rz * sx * tx) * d];
      test(p, p);
    }
    const p0 = CAM.foxMotionPoints?.(f.time),
      p1 = p0 && CAM.foxMotionPoints(f.time - dt);
    if (p0 && p1)
      for (let k = 0; k < p0.length; k += 9) test([p0[k], p0[k + 1], p0[k + 2]], [p1[k], p1[k + 1], p1[k + 2]]);
    return best / 60 / dt;
  }
  const NS = 16,
    mbuf = dev.createBuffer({
      size: NS * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
  dev.queue.writeBuffer(
    mbuf,
    0,
    new Float32Array(NS * 4).map((_, i) => (i % 4 === 1 ? 1 : 0)),
  );
  const mk_ = kernel(r, 'flMeter', METER, 'tbu', { frame: false }),
    MU = ubo(r, 3, 'flMeterU');
  const slots = new Map();
  let live = false;
  const runMeter = (enc, src, slot, snap) => {
    MU.d.set([
      Math.log2(st.exposure / 0.18),
      K.key,
      K.meter,
      K.meterMax,
      K.range,
      K.stretch,
      K.stretchMax,
      slot + (snap ? 0 : 0.5),
      K.hiKey,
      K.hiW,
      0,
      0,
    ]);
    MU.put();
    const cp = enc.beginComputePass();
    mk_.run(cp, mk_.bind([src, mbuf, MU.buf]), 1);
    cp.end();
  };
  const meterKey = () => [K.key, K.meter, K.meterMax, K.range, K.stretch, K.stretchMax, K.hiKey, K.hiW].join();
  let mkey = '';
  async function meter() {
    const S = WL.SHOTS || [],
      C = WL.CUT || { t0: 0, t1: WL.DURATION };
    const list = S.map((s, i) => ({ i, a: Math.max(s.t0, C.t0), b: Math.min(s.t1, C.t1) }))
      .filter((s) => s.b - s.a > 0.05)
      .slice(0, NS - 1);
    const f0 = r.frameIndex;
    mkey = meterKey();
    const cams = list.map((s) => {
      const t = s.a + (s.b - s.a) * 0.5;
      return { t, a: CAM.authoredCamera(t) };
    });
    const key = (st.meterSig = [
      st.sig || '',
      ...cams.map(({ t, a }) => [t, ...a.position, ...a.target, a.fovY].map((v) => (+v).toFixed(1)).join()),
    ].join('|'));
    const kept = ctx.options.light?.metered || (ctx.options.light?.meter !== 'live' && METERED[key]);
    if (
      Array.isArray(kept) &&
      kept.length === list.length &&
      kept.every((m) => Array.isArray(m) && Number.isFinite(m[0]) && m[1] > 0)
    ) {
      const out = new Float32Array(NS * 4).map((_, i) => (i % 4 === 1 ? 1 : 0));
      list.forEach((s, j) => {
        out.set([kept[j][0], kept[j][1], kept[j][2] || 0, kept[j][3] || 0], (j + 1) * 4);
        slots.set(s.i, j + 1);
      });
      dev.queue.writeBuffer(mbuf, 0, out);
      st.meterKept = true;
      return;
    }
    st.metering = true;
    try {
      list.forEach((s, j) => {
        const { t, a } = cams[j],
          cam = { position: a.position, target: a.target, fovY: (a.fovY * Math.PI) / 180, up: a.up };
        world.physics?.sync?.(t);
        r.resetHistory();
        if (!j) r.render(cam, t, 1 / 60, { skipPost: () => {} });
        r.render(cam, t, 1 / 60, { skipPost: (enc, io) => runMeter(enc, io.src(), j + 1, true) });
        slots.set(s.i, j + 1);
      });
    } finally {
      st.metering = false;
    }
    r.resetHistory();
    r.frameIndex = f0;
  }
  st.remeter = meter;
  st.readMeter = async () => {
    const rd = dev.createBuffer({ size: NS * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = dev.createCommandEncoder();
    e.copyBufferToBuffer(mbuf, 0, rd, 0, NS * 16);
    dev.queue.submit([e.finish()]);
    await rd.mapAsync(GPUMapMode.READ);
    const a = Array.from(new Float32Array(rd.getMappedRange()));
    rd.unmap();
    return a.slice(0, 4 * (slots.size + 1)).map((v) => +v.toFixed(2));
  };
  function exposure(L) {
    return st.exposure * 2 ** (K.ev + (L.ev || 0) + (st.atEv || 0)) * (r.settings.exposure ?? 1);
  }
  const api = {
    params,
    get rigExposure() {
      return st.exposure;
    },
    lens(f) {
      if (!params.dof) return null;
      let L = lens(f);
      if (L.authored && f.cam.shotId !== undefined) {
        const key =
          f.cam.shotId +
          '|' +
          H +
          '|' +
          K.farBlur +
          K.aperture +
          K.exactOpen +
          params.fStopOverride +
          params.focusOverride;
        if (held?.key !== key) {
          let M = L;
          const s = WL.shotAt?.(f.time);
          if (s)
            try {
              const t = (Math.max(s.t0, WL.CUT?.t0 ?? 0) + Math.min(s.t1, WL.CUT?.t1 ?? s.t1)) / 2,
                a = CAM.authoredCamera(t);
              M = lens({
                time: t,
                cam: { position: a.position, target: a.target, fovY: (a.fovY * Math.PI) / 180, shotId: f.cam.shotId },
              });
            } catch {}
          const h = H || r.outH || r.height,
            c = Math.max(M.c, Math.min(M.c0, (7 * h) / 1080));
          held = { key, v: { focus: M.s, cocInf: c, maxCoc: M.mx, fStop: M.fStop, cocAt: (z) => shape(M, z) } };
        }
        return held.v;
      }
      return { focus: L.s, cocInf: L.c, maxCoc: L.mx, fStop: L.fStop, cocAt: (z) => shape(L, z) };
    },
    resize,
    resetHistory() {
      valid = false;
      lastCam = null;
      live = false;
    },
    blurAt: (z) => (drawn ? drawn(z) : 0),
    async prepare() {
      try {
        (await import('../../world/camera_cover.js')).armCoverage?.();
      } catch (e) {
        console.warn(e);
      }
      st.ready?.();
      if (ctx.options.light?.meter !== false)
        try {
          await meter();
        } catch (e) {
          console.warn('[light] meter: ' + e);
        }
    },
    encode(enc, f, io, out) {
      if (!W) resize(r.width, r.height, r.outW, r.outH);
      const ref = !!f.reference,
        taaOn = !!r.settings.taa && !ref,
        cam = f.cam,
        t = f.time,
        dt = f.dt ?? 1 / 60,
        s1 = H / 1080;
      if (lastCam && valid) {
        const dp = Math.hypot(
          cam.position[0] - lastCam.p[0],
          cam.position[1] - lastCam.p[1],
          cam.position[2] - lastCam.p[2],
        );
        if (
          cam.shotId !== lastCam.id ||
          cam.fovY / lastCam.fov > 1.25 ||
          lastCam.fov / cam.fovY > 1.25 ||
          dp > Math.max(1, 0.1 * lastCam.s) ||
          f.fwd[0] * lastCam.f[0] + f.fwd[1] * lastCam.f[1] + f.fwd[2] * lastCam.f[2] < 0.97 ||
          Math.abs(t - lastCam.t) > 0.25
        )
          valid = false;
      }
      const hist = valid && f.historyValid !== false && taaOn;
      const L = lens(f);
      lastCam = { p: [...cam.position], f: [...f.fwd], t, s: L.s, id: cam.shotId, fov: cam.fovY };
      const nearZ = Math.max(0.3, Math.min(L.s * 0.25, 1.5));
      const op = L.authored && !params.fStopOverride ? st.open || 0 : 0;
      if (op > 0) L.c *= 1 + (K.wideBlur - 1) * op;
      const cl = L.authored && !params.fStopOverride && K.closeBlur > 0 ? st.close || 0 : 0;
      let rise = 0,
        nearK = 1;
      let R0 = Math.max(K.closeRise, 1),
        P0 = clamp(K.closeShape, 0.3, 2);
      if (cl > 0) {
        const fw = st.closeW || (2 * L.s * Math.tan(cam.fovY / 2) * W) / H,
          id = st.closeId || '';
        const tight = /stalk|walk|approach/i.test(id)
          ? 0.6 * ss(3.2, 2.2, fw)
          : /hunt|pounce|leap/i.test(id)
            ? Math.max(ss(6, 2.6, fw), 0.85)
            : ss(6, 2.6, fw);
        const ease = /hunt|pounce|leap/i.test(id) ? 1 : 1 + (K.stalkBlur - 1) * (1 - tight);
        const aim = Math.max(
          0.5 * ease * (K.midBlur + (K.closeBlur - K.midBlur) * tight) * s1 * limK() * (st.P?.blur ?? 1),
          1e-3,
        );
        const lean = clamp((4.5 / Math.max(L.fStop0 || 4.5, 0.5)) ** K.closeFollow, 0.85, 1.1);
        const want = aim * lean * K.aperture;
        const c1 = Math.max(L.c + (want - L.c) * cl, 1e-3);
        nearK = 1 + (K.closeNear * Math.min(1, (4 * s1) / c1) - 1) * cl;
        L.c = c1;
        L.hold = Math.max(0.01, (c1 * K.hold) / L.s);
        rise = cl;
      }
      if (cl <= 0 && L.authored && !params.fStopOverride && st.rlSoft > 0) {
        L.c = Math.max(0.5 * st.rlSoft * s1 * limK() * K.aperture * (st.P?.blur ?? 1), 1e-3);
        nearK = 0.3;
        L.hold = Math.max(0.01, (L.c * K.hold) / L.s);
        rise = 1;
      }
      const ab = L.authored && !params.fStopOverride && K.closeBlur > 0 ? st.atBlur : null;
      if (ab) {
        const want = Math.max(0.5 * ab[0] * s1 * K.aperture * (st.P?.blur ?? 1), 1e-3);
        L.c = Math.max(L.c + (want - L.c) * ab[3], 1e-3);
        L.hold = Math.max(0.01, (L.c * K.hold) / L.s);
        nearK = K.closeNear * Math.min(1, (4 * s1) / L.c);
        R0 += (ab[1] - R0) * ab[3];
        P0 += (ab[2] - P0) * ab[3];
        rise = Math.max(rise, ab[3]);
      }
      {
        const cc = L.c,
          fs_ = L.s;
        drawn = (z) =>
          rise > 0 ? cc * (1 - Math.exp(-((Math.max(z - fs_ - 1.0, 0) / R0) ** P0))) : Math.abs((cc * (z - fs_)) / z);
      }
      const dof = !!params.dof && (L.c > 0.6 * s1 || ((L.c * (L.s - nearZ)) / nearZ) * K.near > 1.5 * s1);
      const ex = exposure(L);
      st.lastExposure = ex;
      let slot = L.authored && mkey === meterKey() ? slots.get(WL.shotIndex?.(f.time)) || 0 : 0;
      if (!slot) {
        runMeter(enc, io.src(), 0, !live || f.historyValid === false || ref);
        live = true;
      }
      const sd = r.sun.dir,
        m = f.viewProjNJ,
        sp = [0, 1, 2].map((i) => cam.position[i] + sd[i] * 1e4);
      const w = m[3] * sp[0] + m[7] * sp[1] + m[11] * sp[2] + m[15],
        facing = sd[0] * f.fwd[0] + sd[1] * f.fwd[1] + sd[2] * f.fwd[2];
      const sun =
        w > 0 && facing > 0.05
          ? [
              ((m[0] * sp[0] + m[4] * sp[1] + m[8] * sp[2] + m[12]) / w) * 0.5 + 0.5,
              0.5 - ((m[1] * sp[0] + m[5] * sp[1] + m[9] * sp[2] + m[13]) / w) * 0.5,
              ss(0.05, 0.5, facing),
            ]
          : [-10, -10, 0];
      const hn = st.hunt,
        leap = hn?.crisp ? hn.crisp(t) : 0;
      let shutter = K.shutter + (K.leapShutter - K.shutter) * leap,
        mbMax = K.mbMax + (K.leapMax - K.mbMax) * leap;
      const mo = params.motionBlur && !ref && dt > 0 && shutter > 0 ? motion(f, L) : 0;
      const fast = cl * ss(28, 60, mo / s1);
      if (fast > 0) {
        shutter += Math.max(K.fastShutter - shutter, 0) * fast;
        mbMax += Math.max(K.fastMax - mbMax, 0) * fast;
      }
      const mbOn = mo * shutter * 0.5 > (0.8 - 0.3 * leap) * s1;
      st.shutterNow = shutter;
      api.motion = mo;
      api.mbOn = mbOn;
      const c = Math.max(L.c, 1e-3),
        slope = (c * L.s) / (r.settings.near || 0.05),
        hold = L.hold;
      const rawAt = (y) => {
        const m = 1.0 + R0 * (-Math.log(1 - Math.min(y / c, 0.95))) ** (1 / P0);
        return (c * m) / (L.s + m);
      };
      const c0 = rise > 0 ? rawAt(0.5 * s1) : hold * 0.7 + 0.6 * s1,
        c1 = rise > 0 ? Math.max(rawAt(1.6 * s1), c0 + 0.2 * s1) : hold * 0.7 + 3.2 * s1,
        inv = 1 / (c1 - c0);
      const nS = K.near * nearK,
        nCap = K.nearCap * s1;
      const ln = (v) => {
        let x = Math.max(v - hold * ss(0, hold * 2 + 1e-3, v), 0);
        x += (v - x) * ss(hold * 2, hold * 8 + 1e-3, v);
        x *= nS;
        return Math.min(x / Math.sqrt(1 + (x * x) / (nCap * nCap)), L.mx);
      };
      const solve = (y) => {
        if (ln(1e4) < y) return -1;
        let a = 0,
          b = 1e4;
        for (let i = 0; i < 36; i++) {
          const q = (a + b) / 2;
          if (ln(q) < y) a = q;
          else b = q;
        }
        return b;
      };
      const n0 = 0.7 + 0.3 * s1,
        m0 = solve(n0);
      let m1 = solve(n0 * 2.8);
      if (m1 < 0) m1 = m0 * 4;
      const sc = r.sun.color,
        sl = Math.max(...sc, 1e-3),
        hw = Math.ceil(W / 2),
        hh = Math.ceil(H / 2),
        d = U.d;
      d.set([
        ex,
        K.bloom,
        0,
        0,
        L.s,
        c,
        L.mx,
        L.fStop,
        hist ? 1 : 0,
        params.taaBlend,
        K.sharpen * (up ? (uo.sharpen ?? 1.3) : 1),
        ref ? 0 : ((Math.round(t * 60) % 4096) + 4096) % 4096,
        shutter * Math.min(2, 1 / 60 / Math.max(dt, 1e-4)),
        mbMax * s1,
        t,
        ref ? 1 : 0,
        sun[0],
        sun[1],
        sun[2],
        m0 < 0 ? 0 : slope / Math.max(m1 - m0, 1e-3),
        slope * inv,
        (c1 - c) * inv,
        10,
        20,
        K.steady,
        1 - (K.bgSharp + (Math.max(K.wideSharp, K.bgSharp) - K.bgSharp) * op),
        taaOn ? 1 : 0,
        dof ? 1 : 0,
        mbOn ? 1 : 0,
        hold,
        m0 < 0 ? 0 : -(c + m0) / Math.max(m1 - m0, 1e-3),
        0.4,
        hw,
        hh,
        1 / hw,
        1 / hh,
        SENSOR * 1000,
        L.focal * 1000,
        1 - nS,
        nCap,
        sc[0] / sl,
        sc[1] / sl,
        sc[2] / sl,
        sun[2] > 0 ? K.veil * sl : 0,
        slope,
        0.5,
        up ? W : 0,
        up ? H : 0,
      ]);
      const [jx, jy] = f.jitter || [0, 0];
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) d[48 + (y + 1) * 3 + x + 1] = Math.exp(-2.29 * ((x - jx) ** 2 + (y - jy) ** 2));
      if (up) {
        d[58] = jx;
        d[59] = jy;
      }
      U.put();
      const [gt, gn, gb] = GATHER[(st.quality ?? 1) < 0.75 ? 1 : 0];
      X.d.fill(0);
      X.d.set([gt < GATHER[0][0] ? 1 : 0, gt, gn, K.snowClarity, rise, L.s, R0, P0]);
      X.d.set([W, H, 1 / W, 1 / H, K.bokeh, 1, K.glow, 0.5, 0, 0, hold, 0], 8);
      X.d[26] = gb;
      X.d.set([1, 0.4, 0.7, 1], 28);
      X.put();
      const gk_ = (st.P?.glint || 0) * ((st.quality ?? 1) < 0.75 ? 0 : 1),
        ax = st.axis || [f.fwd[0], f.fwd[2]],
        al = Math.hypot(ax[0], ax[1]) || 1;
      Q.d.set([
        K.clarity,
        K.vignette,
        ref ? 0 : K.grain,
        K.diffuse,
        slot,
        K.texture,
        st.stretch || 8,
        1.8,
        0.0075 * gk_,
        st.glintRef || 0.4,
        ax[0] / al,
        ax[1] / al,
        ...BKEYS.map((k) =>
          k === 'vK'
            ? valeGate(K, st, L.authored)
            : st.gi?.on && (k === 'bWood' || k === 'bNear')
              ? K[k] * st.gi.K.wood
              : K[k],
        ),
      ]);
      Q.put();
      const gk = (G.shoulder || 0) + ',' + G.wb + ',' + G.tint + ',' + GKEYS.map((k) => G[k]).join();
      if (gk !== lastG) {
        lastG = gk;
        const M = wbMatrix(G.wb, G.tint);
        GU.d.set([...M[0], G.shoulder || 0, ...M[1], 0, ...M[2], 0, ...GKEYS.map((k) => G[k])]);
        GU.put();
        const cp = enc.beginComputePass();
        bake.run(cp, bakeB, LUTN / 4, LUTN / 4, LUTN / 4);
        cp.end();
      }
      const sk = io.color(),
        src = io.src();
      let ck;
      {
        const hi = idx,
          ho = idx ^ 1;
        taaP.run(
          enc,
          bg(`taa${sk}${hi}`, () =>
            taaP.bind({
              0: src,
              1: V['h' + hi],
              2: V['a' + hi],
              3: r.views.vel,
              4: r.views.depth,
              5: r.views.normal,
              6: U.buf,
              7: gsmp,
            }),
          ),
          [V['h' + ho], V['a' + ho]],
        );
        idx = ho;
        valid = taaOn;
        ck = 'h' + ho;
      }
      if (mbOn) {
        mbTileP.run(
          enc,
          bg('mt', () => mbTileP.bind({ 0: r.views.vel, 1: U.buf })),
          [V.mt],
        );
        mbNeighP.run(
          enc,
          bg('mn', () => mbNeighP.bind({ 0: V.mt, 1: U.buf })),
          [V.mn],
        );
        const k0 = ck;
        mbP.run(
          enc,
          bg('mb' + k0, () => mbP.bind({ 0: V[k0], 1: r.views.vel, 2: r.views.depth, 3: V.mn, 4: U.buf })),
          [V.mb],
        );
        ck = 'mb';
      }
      const cv = V[ck];
      if (dof) {
        preP.run(
          enc,
          bg('pre' + ck, () => preP.bind({ 0: cv, 1: r.views.depth })),
          [V.dF0, V.dN0, V.dC0],
        );
        for (let i = 1; i < 3; i++)
          mipP.run(
            enc,
            bg('mip' + i, () => mipP.bind({ 0: V['dF' + (i - 1)], 1: V['dN' + (i - 1)], 2: V['dC' + (i - 1)] })),
            [V['dF' + i], V['dN' + i], V['dC' + i]],
          );
        tileP.run(
          enc,
          bg('t0', () => tileP.bind({ 0: V.dC2, 1: V.dF2 })),
          [V.t0],
        );
        tileD.run(
          enc,
          bg('t2', () => tileD.bind({ 0: V.t0 })),
          [V.t2],
        );
        gatP.run(
          enc,
          bg('g', () => gatP.bind({ 0: V.dF, 1: V.dN, 2: V.dC, 3: V.t2, 4: gsmp })),
          [V.gF, V.gN],
        );
        postP.run(
          enc,
          bg('p', () => postP.bind({ 0: V.gF, 1: V.gN })),
          [V.pF, V.pN],
        );
      }
      for (let i = 0; i < NB; i++)
        bD.run(
          enc,
          bg(`bd${i}${i ? '' : ck}`, () => bD.bind({ 0: i ? V['b' + (i - 1)] : cv, 1: U.buf, 2: lvB[i] })),
          [V['b' + i]],
        );
      for (let i = NB - 1; i > 0; i--)
        bU.run(
          enc,
          bg('bu' + i, () => bU.bind({ 0: V['b' + i], 1: U.buf, 2: upB[i] })),
          [V['b' + (i - 1)]],
          true,
        );
      if (sun[2] > 0 || !svDone) {
        svP.run(
          enc,
          bg('sv' + sk, () => svP.bind({ 0: r.views.depth, 1: src, 2: U.buf })),
          [V.sv],
        );
        svDone = true;
      }
      finP.run(
        enc,
        bg('f' + ck, () =>
          finP.bind({
            0: cv,
            1: r.views.depth,
            2: V.pF,
            3: V.pN,
            4: V.b0,
            5: V.sv,
            6: U.buf,
            8: Q.buf,
            14: r.views.normal,
            9: gsmp,
            10: V.dF0,
            11: X.buf,
            12: lutT,
            13: mbuf,
          }),
        ),
        [out],
      );
    },
  };
  return api;
}
