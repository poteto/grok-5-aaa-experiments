import { active, hookState, houseCuts, SLOTS } from './hooks.js';
import { textures, library, rawMaterial, libraryCode, libraryCloth, TX_WGSL } from './shared.js';
import * as hero from '../surf/hero/index.js';
import * as walls from '../surf/walls/index.js';
import * as roofs from '../surf/roofs/index.js';
import * as detail from '../surf/detail/index.js';
import * as chapel from '../surf/chapel/index.js';
import * as marine from '../surf/marine/index.js';
import * as tower from '../surf/tower/index.js';

const MODS = { hero, walls, roofs, detail, chapel, marine, tower };
export const PER = 2;
const TEX = ['A', 'B', 'C', 'E'];

async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`missing ${url} (${r.status})`);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (h[0] === 0x1f && h[1] === 0x8b)
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}
async function fetchImage(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`missing ${url} (${r.status})`);
  const b = await r.blob(),
    o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
    k = {
      'chapel/data/wood-h.webp': [1536, 1280],
      'chapel/data/wood.webp': [1536, 1280],
      'detail/data/col.jpg': [1024, 6144],
      'detail/data/dat.jpg': [1024, 5120],
      'detail/data/hgt.jpg': [1024, 6144],
      'marine/data/planks-w.webp': [1024, 1024],
      'marine/data/planks.webp': [2048, 4096],
      'marine/data/tiles.webp': [1024, 6144],
      'roofs/data/clay.jpg': [1024, 4096],
      'roofs/data/felt.jpg': [1024, 4096],
      'roofs/data/flow.jpg': [1024, 4096],
      'roofs/data/grow.jpg': [1024, 4096],
      'walls/data/b0_c.webp': [1024, 1024],
      'walls/data/b0_e.webp': [1024, 1024],
      'walls/data/b0_f.webp': [1024, 1024],
      'walls/data/b0_h.webp': [1024, 1024],
      'walls/data/b0_t.webp': [1024, 1024],
      'walls/data/b1_e.webp': [1024, 1024],
      'walls/data/b1_f.webp': [1024, 1024],
      'walls/data/b1_h.webp': [1024, 1024],
      'walls/data/b1_t.webp': [1024, 1024],
      'walls/data/b2_e.webp': [1024, 1024],
      'walls/data/b2_f.webp': [1024, 1024],
      'walls/data/b2_h.webp': [1024, 1024],
      'walls/data/b2_t.webp': [1024, 1024],
      'walls/data/d_h.webp': [1024, 1024],
      'walls/data/d_r.webp': [1024, 1024],
      'walls/data/d_t.webp': [1024, 1024],
      'walls/data/m_a.webp': [1024, 1024],
      'walls/data/m_g.webp': [1024, 1024],
      'walls/data/m_r.webp': [1024, 1024],
    }[String(url).split('/surf/').pop()];
  if (!k) return createImageBitmap(b, o);
  return createImageBitmap(b, { ...o, resizeWidth: k[0], resizeHeight: k[1], resizeQuality: 'medium' });
}

const MIP = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`;
const mipPipes = new WeakMap();
const BPP = {
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  r8unorm: 1,
  rg8unorm: 2,
  rgba16float: 8,
  r16float: 2,
  rg16float: 4,
  rgb10a2unorm: 4,
  rg11b10ufloat: 4,
  r32float: 4,
  rgba32float: 16,
};

export function genMips(dev, tex) {
  let M = mipPipes.get(dev);
  if (!M) {
    M = {
      mod: dev.createShaderModule({ code: MIP }),
      smp: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
      p: {},
    };
    mipPipes.set(dev, M);
  }
  const pipe =
    M.p[tex.format] ||
    (M.p[tex.format] = dev.createRenderPipeline({
      layout: 'auto',
      vertex: { module: M.mod, entryPoint: 'vs' },
      fragment: { module: M.mod, entryPoint: 'fs', targets: [{ format: tex.format }] },
    }));
  const enc = dev.createCommandEncoder();
  for (let l = 0; l < tex.depthOrArrayLayers; l++)
    for (let m = 1; m < tex.mipLevelCount; m++) {
      const v = (k) =>
        tex.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
      const bg = dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: v(m - 1) },
          { binding: 1, resource: M.smp },
        ],
      });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: v(m), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    }
  dev.queue.submit([enc.finish()]);
}

export function makeArray(dev, o) {
  const w = o.width,
    h = o.height || w,
    n = o.layers || (Array.isArray(o.data) ? o.data.length : 1),
    format = o.format || 'rgba8unorm';
  const bc = format.startsWith('bc') || format.startsWith('astc');
  const full = Math.floor(Math.log2(Math.max(w, h))) + 1,
    mips = o.mipData ? o.mipData.length : o.mips === false || bc ? 1 : typeof o.mips === 'number' ? o.mips : full;
  const U = GPUTextureUsage;
  const tex = dev.createTexture({
    label: o.label || 'bld.surf',
    size: [w, h, n],
    format,
    mipLevelCount: mips,
    usage:
      U.TEXTURE_BINDING |
      U.COPY_DST |
      U.COPY_SRC |
      (bc ? 0 : U.RENDER_ATTACHMENT) |
      (o.storage ? U.STORAGE_BINDING : 0),
  });
  const bpp = BPP[format] || 4,
    blk = /^bc[14]/.test(format) ? 8 : 16;
  const lay = (mw, mh) =>
    bc
      ? { bytesPerRow: Math.ceil(mw / 4) * blk, rowsPerImage: Math.ceil(mh / 4) }
      : { bytesPerRow: mw * bpp, rowsPerImage: mh };
  const ext = (mw, mh, k) => (bc ? [Math.ceil(mw / 4) * 4, Math.ceil(mh / 4) * 4, k] : [mw, mh, k]);
  const level = (d, m) => {
    if (!d) return;
    const mw = Math.max(1, w >> m),
      mh = Math.max(1, h >> m);
    if (!Array.isArray(d)) {
      dev.queue.writeTexture({ texture: tex, mipLevel: m }, d, lay(mw, mh), ext(mw, mh, n));
      return;
    }
    d.forEach((x, l) => {
      if (!x) return;
      const dst = { texture: tex, mipLevel: m, origin: [0, 0, l] };
      if (ArrayBuffer.isView(x) || x instanceof ArrayBuffer)
        dev.queue.writeTexture(dst, x, lay(mw, mh), ext(mw, mh, 1));
      else dev.queue.copyExternalImageToTexture({ source: x }, dst, [mw, mh]);
    });
  };
  if (o.mipData) o.mipData.forEach(level);
  else {
    level(o.data, 0);
    if (o.data && mips > 1) genMips(dev, tex);
  }
  return tex;
}

async function compile(dev, code, label) {
  dev.pushErrorScope('validation');
  const module = dev.createShaderModule({ code, label });
  const scope = dev.popErrorScope();
  const info = await module.getCompilationInfo(),
    errs = info.messages.filter((x) => x.type === 'error');
  await scope;
  if (errs.length) {
    const L = code.split('\n');
    throw new Error(
      label +
        ': ' +
        errs
          .slice(0, 6)
          .map((e) => `${e.lineNum}: ${e.message} | ${L[e.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return module;
}
async function compute(dev, code, entry = 'main', label = 'bld.surf') {
  return dev.createComputePipelineAsync({
    label,
    layout: 'auto',
    compute: { module: await compile(dev, code, label), entryPoint: entry },
  });
}
function buffer(dev, data, usage = GPUBufferUsage.STORAGE) {
  const n = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const b = dev.createBuffer({ size: n, usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength));
  b.unmap();
  return b;
}

const HELP = /* wgsl */ `
@group(1) @binding(11) var<storage, read> bX: array<vec4f>;
@group(1) @binding(12) var xRep: sampler;     //
@group(1) @binding(13) var xClamp: sampler;   //
fn xKnob(i: u32) -> vec4f { return bU.xk[min(i, 7u)]; }
fn xTime() -> f32 { return bU.wind.x; }
`;
const HELP2 = /* wgsl */ `
fn xMain() -> bool { return hView() == 0u; }
fn xNoise() -> f32 { return hNoise(gFrag); }
fn xLocal() -> vec3f { return bLocal(gO, gW); }
fn xToLocal(d: vec3f) -> vec3f { return bLocalD(gO, d); }
fn xToWorld(d: vec3f) -> vec3f { return vec3f(d.x * gO.o.w + d.z * gO.r.x, d.y, -d.x * gO.r.x + d.z * gO.o.w); }
fn xToPanel(d: vec3f) -> vec3f { return vec3f(dot(d, gP.u.xyz), dot(d, gP.v.xyz), dot(d, gP.n.xyz)); }
fn xFromPanel(d: vec3f) -> vec3f { return gP.u.xyz * d.x + gP.v.xyz * d.y + gP.n.xyz * d.z; }
fn xSize() -> vec2f { return vec2f(gP.o.w, gP.u.w); }
fn xSun() -> f32 { return min(hSunVis(gW, gN), bFine(gO, gW, gN)); }
fn xSky() -> f32 { return bSkyVis(gO, gW, gN); }
fn xDist() -> f32 { return distance(hCam(), gW); }
fn xT() -> vec3f { return normalize(gT - gN * dot(gN, gT) + 1e-7); }
fn xB() -> vec3f { return normalize(gB - gN * dot(gN, gB) + 1e-7); }
fn xNrm(t: vec3f, b: vec3f, n: vec3f, xy: vec2f) -> vec3f {
  return normalize(t * xy.x + b * xy.y + n * sqrt(max(1.0 - dot(xy, xy), 0.04)));
}
`;
export const HOST_STUB = `
fn hView() -> u32 { return 0u; }
fn hNoise(px: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(floor(px) + bU.wind.y * 5.588238, vec2f(0.06711056, 0.00583715))));
}
`;
const CHECK =
  `diagnostic(off, derivative_uniformity);
fn hClip(p: vec3f) -> vec4f { return vec4f(p, 1.0); } fn hShadowClip(p: vec3f) -> vec4f { return vec4f(p, 1.0); }
fn hCam() -> vec3f { return vec3f(0.0); }
fn hSunDir() -> vec3f { return vec3f(0.0, 1.0, 0.0); }
fn hSunE() -> vec3f { return vec3f(1.0); }
fn hSunVis(p: vec3f, n: vec3f) -> f32 { return 1.0; }
fn hAmb(p: vec3f, n: vec3f) -> vec3f { return vec3f(0.0); }
fn hEnv(p: vec3f, d: vec3f, r: f32) -> vec3f { return vec3f(0.0); }
` + HOST_STUB;

const HERO_PROP_ONLY = `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x <= 3.5 || mat >= 128u) { return s0; }
  var s = s0;
  bSetProj();
  let n = heroN(gPU * 2.0, gPx2 * 2.0, gPy2 * 2.0);
  let k = vec2f(6.0, 0.6); let st = heroN(gPU * k, gPx2 * k, gPy2 * k);
  var col = bSat(s.alb, O.z) * O.y;
  col *= 0.8 + 0.3 * n.x + 0.15 * (st.y - 0.5);
  col = mix(col, col * vec3f(0.75, 0.7, 0.6), bss(0.5, 0.9, st.z) * O.w);
  s.alb = col; s.rough = max(s.rough, 0.6);
  return s;
}`;
const HERO_DETAIL_ONLY = `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  let K = heroK(); let O1 = heroO(1u);
  let needProj = O.x > 3.5
    || (mat == 69u && O.x == 2.0 && gKind0 == 0u && abs(gAux - 0.5) < 0.05)
    || (mat == 69u && bLum(c) > 0.3)
    || (mat == 64u && !(O.x == 1.0 && O.w > 50.0));
  if (needProj) { bSetProj(); }
  if (O.x > 3.5) {
    let n = heroN(gPU * 2.0, gPx2 * 2.0, gPy2 * 2.0);
    let k = vec2f(6.0, 0.6); let st = heroN(gPU * k, gPx2 * k, gPy2 * k);
    var col = bSat(s.alb, O.z) * O.y;
    col *= 0.8 + 0.3 * n.x + 0.15 * (st.y - 0.5);
    col = mix(col, col * vec3f(0.75, 0.7, 0.6), bss(0.5, 0.9, st.z) * O.w);
    s.alb = col; s.rough = max(s.rough, 0.6);
    return s;
  }
  if (mat == 69u && O.x == 2.0 && gKind0 == 0u && abs(gAux - 0.5) < 0.05) {
    let n = heroN(gPU * 1.5, gPx2 * 1.5, gPy2 * 1.5);
    s.alb = select(vec3f(0.2, 0.2, 0.2), vec3f(0.3, 0.3, 0.29), bLum(c) > 0.2) * (0.85 + 0.3 * n.x);
    s.rough = 0.6; s.metal = 0.2; s.spec = 0.6;
  } else if (mat == 64u && O.x == 1.0 && O.w > 50.0) {
    s.alb = bSat(mix(c * 0.95, s.alb, 0.75), 0.85) * O1.y;
    s.n = normalize(mix(gN, s.n, 0.8));
  } else if (mat == 69u) {
    if (bLum(c) > 0.3) {
      let n = heroN(gPU * 1.5 + gSeed * 5.0, gPx2 * 1.5, gPy2 * 1.5);
      let k = vec2f(0.7, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
      var col = s.alb * O1.x * vec3f(1.0, 0.98, 0.94) * (0.86 + 0.2 * n.x);
      col = mix(col, vec3f(0.2, 0.17, 0.14), bss(0.78, 0.9, w.y * 0.55 + n.z * 0.5) * 0.7 * K.x);
      s.alb = col; s.rough = max(s.rough, 0.6);
    }
  } else if (mat == 64u) {
    let n = heroN(gPU * 2.5 + gSeed * 5.0, gPx2 * 2.5, gPy2 * 2.5);
    let f = heroN(gPU * 11.0 + gSeed * 3.0, gPx2 * 11.0, gPy2 * 11.0);
    let kc = select(1.0, 0.5, O.x == 1.0);
    var col = select(s.alb, mix(s.alb, c * 0.9, 0.5), O.x == 1.0) * O1.y * (1.0 + (gSeed - 0.5) * 0.5 * kc) * (1.0 + (n.x - 0.5) * 0.4 * kc);
    col *= mix(vec3f(1.06, 0.98, 0.92), vec3f(0.95, 1.0, 1.05), fract(gSeed * 7.3));
    let li = bss(0.66, 0.78, n.w * 0.65 + f.z * 0.35 + gN.y * 0.1);
    col = mix(col, vec3f(0.34, 0.34, 0.28) * O1.y, li * 0.55 * K.x * kc);
    s.alb = col;
    s.n = normalize(s.n + (gPT * (n.y - 0.5) + gPB * (n.z - 0.5)) * 0.5 * K.y * kc);
  }
  return s;
}`;
const HERO_ROOFS_ONLY = (hasFar) => `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  let K = heroK(); let O1 = heroO(1u);
  let A = heroP(0u); let B = heroP(1u);
  if (O.x <= 3.5) {
${hasFar ? '  if (heroFarTakes(B, mat)) { return heroFar(s, mat, A, B, O, O1); }' : ''}
  if (B.x == 2.0 && mat == 4u) {
    let uv = A.xy + gQ * A.zw;
    let a = textureSampleGrad(heroA, xClamp, uv, 0, gQx * A.zw, gQy * A.zw);
    let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
    let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
    let sl = (r.xy - 0.5) * K.y;
    let N = gP.n.xyz; let L = hSunDir();
    let E = heroD(u32(B.z) + 1u);
    let ek = E.xyz;
    var alb = s.alb;
    if (gMean.w > 0.5) { alb = mix(alb, gMean.rgb, ek.x); }
    let base = alb * O1.w * K.w;
    let full = base * a.rgb * 2.0 + b.rgb * b.rgb * O1.w * K.w;
    let flatc = select(base, base * a.rgb * 2.0 + heroD(u32(B.z)).rgb * O1.w * K.w, B.w > 0.5);
    s.alb = max(mix(flatc, full, K.x), vec3f(0.0)) * B.y * heroD(u32(B.z) + 2u).rgb;
    if (ek.y > 0.0 && gMean.w > 0.5 && dot(N, L) > 0.0) {
      let D = max(dot(s.n, L), 0.0) * s.sh;
      s.n = normalize(mix(s.n, N, ek.y) + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
      heroDirect(&s, mix(D, gMeanL.x * E.w, ek.y), L);
      s.ao = mix(s.ao, gMeanL.y, ek.z);
      gGeo = N; gAOv = mix(gAOv, 1.0, ek.z);
      if (gFine > 0.5) { s.sh *= bFine(gO, gW + L * (0.12 / max(dot(N, L), 0.3)), N); gFine = 0.0; gShOff = 0.3; }
    } else {
      s.n = normalize(s.n + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
      let fl = heroD(u32(B.z) + 2u).w;
      if (fl > 0.0) {
        s.ao = mix(s.ao, 0.95, fl); gAOv = mix(gAOv, 1.0, fl * 0.6); s.n = normalize(mix(s.n, N, fl * 0.4));
        s.spec *= 1.0 - fl;
      }
    }
    s.ao *= clamp(mix(1.0, r.z, K.y), 0.2, 1.0); s.sh *= clamp(mix(1.0, r.w, K.y), 0.0, 1.0);
    s.rough = mix(s.rough, 0.97, a.a);
    return s;
  }
  }
  if (mat == 4u) { s.alb *= O1.w; }
  return s;
}`;
const HERO_SIDING_ONLY = (hasFar) => `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  let K = heroK(); let O1 = heroO(1u);
  let A = heroP(0u); let B = heroP(1u);
  if (O.x <= 3.5) {
${hasFar ? '  if (heroFarTakes(B, mat)) { return heroFar(s, mat, A, B, O, O1); }' : ''}
  if (B.x == 1.0 && mat == 1u && gMode == 0u) {
    let uv = A.xy + gQ * A.zw;
    let a = textureSampleGrad(heroA, xClamp, uv, 0, gQx * A.zw, gQy * A.zw);
    let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
    let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
    let sl = (r.xy - 0.5) * K.y;
    let inside = dot(gW - gP.o.xyz, gP.n.xyz);
    let N = gP.n.xyz; let L = hSunDir();
    var base = bSat(s.alb, O.z) * O.y;
    let E = heroD(u32(B.z) + 1u);
    let ek = E.xyz;
    if (inside > 0.12 || inside < -0.1) { s.alb = base; return s; }
    if (B.w > 0.5) {
      let k = vec2f(0.6, 12.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
      var col = max(mix(heroD(u32(B.z)).rgb, b.rgb * b.rgb, K.x), vec3f(0.0)) * (0.93 + 0.14 * w.x) * O.y * B.y;
      let side = gAux > 0.4 && gAux < 0.75;
      if (side) { col *= 0.85; }
      s.alb = col; s.rough = 1.0; s.spec = 0.15; s.sheen = 0.15;
      s.sh = clamp(mix(1.0, r.w, K.y), 0.0, 1.0); s.ao = clamp(mix(1.0, r.z, K.y), 0.2, 1.0);
      s.n = normalize(gN + gP.u.xyz * sl.x + gP.v.xyz * sl.y + gP.u.xyz * (w.y - 0.5) * 0.06);
      return s;
    }
    let jd = a.a * 2.0;
    if (gMean.w > 0.5) { base = mix(base, bSat(gMean.rgb, O.z) * O.y, ek.x); }
    var col = base * a.rgb * 2.0 + b.rgb * b.rgb;
    if (heroD(u32(B.z)).w > 0.5 && gMean.w > 0.5) {
      let di = u32(B.z); let m0 = bSat(gMean.rgb, O.z) * O.y;
      let now = m0 * heroD(di + 3u).rgb + heroD(di + 6u).rgb; let was = m0 * heroD(di + 4u).rgb + heroD(di + 5u).rgb;
      col *= clamp(was / max(now, vec3f(1e-4)), vec3f(0.6), vec3f(1.6));
    }
    s.alb = max(mix(base, col, K.x), vec3f(0.0)) * B.y * heroD(u32(B.z) + 2u).rgb;
    if (s.sh < 1.0) { s.sh = mix(1.0, s.sh, clamp(jd, 0.0, 1.0)); }
    s.sh = mix(s.sh, 1.0, ek.z) * clamp(mix(1.0, r.w, K.y), 0.0, 1.0);
    s.ao = mix(mix(1.0, s.ao, clamp(jd, 0.3, 1.0)), 1.0, ek.z) * clamp(mix(1.0, r.z, K.y), 0.2, 1.0);
    gAOv = mix(gAOv, 1.0, ek.z);
    s.n = normalize(mix(s.n, N, ek.y) + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
    if (ek.y > 0.0) {
      gGeo = N;
      if (gFine > 0.5 && dot(N, L) > 0.0) { s.sh *= bFine(gO, gW + N * 0.06, N); gFine = 0.0; gShOff = 0.3; }
    }
    s.rough = max(s.rough, 0.9); s.spec = min(s.spec, 0.4);
    return s;
  }
  }
  if (mat == 1u) {
    var col = bSat(s.alb, O.z) * O.y;
    if (O.x == 1.0 && O.w > 50.0 && (gKind0 == 32u || gKind0 == 1u)) {
      col *= O.w - 100.0;
      if (B.x == 1.0 || B.x == 5.0 || B.x == 11.0) {
        let di = u32(B.z); let was = heroD(di + 4u);
        if (was.w > 0.5) { col = col * was.rgb + heroD(di + 5u).rgb; }
      }
    }
    s.alb = col;
  } else if (mat == 2u && bLum(c) > 0.3) {
    bSetProj();
    let n = heroN(gPU * 1.5 + gSeed * 5.0, gPx2 * 1.5, gPy2 * 1.5);
    let k = vec2f(0.7, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    var col = s.alb * O1.x * vec3f(1.0, 0.98, 0.94) * (0.86 + 0.2 * n.x);
    col = mix(col, vec3f(0.2, 0.17, 0.14), bss(0.78, 0.9, w.y * 0.55 + n.z * 0.5) * 0.7 * K.x);
    s.alb = col; s.rough = max(s.rough, 0.6);
  }
  return s;
}`;
const HERO_PIECE_ONLY = (hasFar) => `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  let K = heroK(); let O1 = heroO(1u);
  let A = heroP(0u); let B = heroP(1u);
  if (O.x <= 3.5) {
${hasFar ? '  if (heroFarTakes(B, mat)) { return heroFar(s, mat, A, B, O, O1); }' : ''}
  if (B.x == 1.0 && mat == 1u && gMode == 0u && B.w > 0.5) {
    let uv = A.xy + gQ * A.zw;
    let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
    let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
    let sl = (r.xy - 0.5) * K.y;
    let inside = dot(gW - gP.o.xyz, gP.n.xyz);
    if (inside > 0.12 || inside < -0.1) { s.alb = bSat(s.alb, O.z) * O.y; return s; }
    let k = vec2f(0.6, 12.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    var col = max(mix(heroD(u32(B.z)).rgb, b.rgb * b.rgb, K.x), vec3f(0.0)) * (0.93 + 0.14 * w.x) * O.y * B.y;
    let side = gAux > 0.4 && gAux < 0.75;
    if (side) { col *= 0.85; }
    s.alb = col; s.rough = 1.0; s.spec = 0.15; s.sheen = 0.15;
    s.sh = clamp(mix(1.0, r.w, K.y), 0.0, 1.0); s.ao = clamp(mix(1.0, r.z, K.y), 0.2, 1.0);
    s.n = normalize(gN + gP.u.xyz * sl.x + gP.v.xyz * sl.y + gP.u.xyz * (w.y - 0.5) * 0.06);
    return s;
  }
  }
  if (mat == 1u) {
    var col = bSat(s.alb, O.z) * O.y;
    if (O.x == 1.0 && O.w > 50.0 && (gKind0 == 32u || gKind0 == 1u)) {
      col *= O.w - 100.0;
      if (B.x == 1.0 || B.x == 5.0 || B.x == 11.0) {
        let di = u32(B.z); let was = heroD(di + 4u);
        if (was.w > 0.5) { col = col * was.rgb + heroD(di + 5u).rgb; }
      }
    }
    if (O.x == 3.0) {
      let k = vec2f(0.5, 9.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
      let k2 = vec2f(0.25, 2.0); let w2 = heroN(gUV * k2 + gSeed * 4.0, gDx * k2, gDy * k2);
      let up = bss(0.1, 0.7, gN.y);
      col *= 0.9 + 0.16 * w.x + 0.08 * (w2.y - 0.5);
      col = mix(col, vec3f(0.5, 0.13, 0.075), clamp(0.12 + up * 0.2 + (w2.z - 0.5) * 0.3, 0.0, 0.5) * K.x);
      var e = 0.0; if (gExt > 0.01) { e = 1.0 - bss(0.0, 0.03, gExt - abs(gUV.y)); }
      col = mix(col, vec3f(0.24, 0.13, 0.085), bss(0.8, 0.95, w.y * 0.6 + w2.x * 0.4 + e * 0.2) * 0.5 * K.x);
      s.n = normalize(s.n + xB() * (w.x - 0.5) * 0.15 * K.y);
      s.rough = 0.92;
    }
    s.alb = col;
  } else if (mat == 2u && O.x == 1.0 && O.w > 50.0 && gKind0 == 0u) {
    s = heroBarge(s, c, O1.x);
  } else if (mat == 2u && bLum(c) > 0.3) {
    bSetProj();
    let n = heroN(gPU * 1.5 + gSeed * 5.0, gPx2 * 1.5, gPy2 * 1.5);
    let k = vec2f(0.7, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    var col = s.alb * O1.x * vec3f(1.0, 0.98, 0.94) * (0.86 + 0.2 * n.x);
    col = mix(col, vec3f(0.2, 0.17, 0.14), bss(0.78, 0.9, w.y * 0.55 + n.z * 0.5) * 0.7 * K.x);
    s.alb = col; s.rough = max(s.rough, 0.6);
  }
  return s;
}`;
const replaceHeroPost = (wgsl, body) => {
  const i = wgsl.indexOf('fn heroPost(');
  if (i < 0) return wgsl;
  const open = wgsl.indexOf('{', i);
  if (open < 0) return wgsl;
  let d = 1,
    p = open + 1;
  while (p < wgsl.length && d > 0) {
    if (wgsl[p] === '{') d++;
    else if (wgsl[p] === '}') d--;
    p++;
  }
  return wgsl.slice(0, i) + body + wgsl.slice(p);
};
const HERO_JETTY_ONLY = (hasFar) => `fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  if (O.x > 3.5) {
    bSetProj();
    let n = heroN(gPU * 2.0, gPx2 * 2.0, gPy2 * 2.0);
    let k = vec2f(6.0, 0.6); let st = heroN(gPU * k, gPx2 * k, gPy2 * k);
    var col = bSat(s.alb, O.z) * O.y;
    col *= 0.8 + 0.3 * n.x + 0.15 * (st.y - 0.5);
    col = mix(col, col * vec3f(0.75, 0.7, 0.6), bss(0.5, 0.9, st.z) * O.w);
    s.alb = col; s.rough = max(s.rough, 0.6);
    return s;
  }
${hasFar ? '  let A = heroP(0u); let B = heroP(1u); if (heroFarTakes(B, mat)) { return heroFar(s, mat, A, B, O, heroO(1u)); }' : ''}
  return s;
}`;
const specializeHero = (wgsl, groupName) => {
  if (!wgsl.includes('fn heroPost(')) return wgsl;
  const hasFar = /\bfn\s+heroFarTakes\b/.test(wgsl);
  if (groupName === 'marine-jetty') return replaceHeroPost(wgsl, HERO_JETTY_ONLY(hasFar));
  if (groupName === 'marine-boat' || groupName === 'marine-gear' || groupName === 'cut')
    return replaceHeroPost(wgsl, HERO_PROP_ONLY);
  if (groupName === 'detail') return replaceHeroPost(wgsl, HERO_DETAIL_ONLY);
  if (groupName === 'roofs') return replaceHeroPost(wgsl, HERO_ROOFS_ONLY(hasFar));
  if (groupName === 'walls-siding') return replaceHeroPost(wgsl, HERO_SIDING_ONLY(hasFar));
  if (groupName === 'walls-piece') return replaceHeroPost(wgsl, HERO_PIECE_ONLY(hasFar));
  return wgsl;
};

const hasFn = (src, f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(src);

const baseOf = (n) => new URL(`../surf/${n}/`, import.meta.url);
const wants = (n, options) => {
  const m = MODS[n] && MODS[n].materials;
  return (typeof m === 'function' ? m((options || {})[n] || {}) : m) || [];
};
const usesTx = (src) => /\b(tx[A-Z]\w*|TxSurf)\b/.test(src) && !/struct\s+TxSurf\b/.test(src);

export function warmSurf(dev, ctx, o = {}) {
  const skip = new Set(o.skip === true || o.skip === 'all' ? ['all'] : o.skip || []);
  const names = SLOTS.map((s) => s.name).filter((n) => !skip.has(n) && !skip.has('all'));
  const ids = names.flatMap((n) => {
    try {
      return wants(n, o.options);
    } catch {
      return [];
    }
  });
  const lib = library(dev, ctx, ids, { res: o.libRes });
  lib.catch(() => {});
  const pre = names.filter((n) => MODS[n].preload);
  if (pre.length)
    textures(dev, ctx)
      .then((T) => {
        for (const n of pre) {
          const d = MODS[n].preload,
            A = T.at(baseOf(n).href),
            quiet = (p) => {
              Promise.resolve(p).catch(() => {});
            };
          try {
            if (d.textures) quiet(A.loadAll(d.textures));
            if (d.set) quiet(A.loadSet(d.set, d.setOptions));
          } catch {}
        }
      })
      .catch(() => {});
  return { lib, ids };
}

export async function loadSurf(dev, B, o = {}) {
  const warn = o.warn || hookState.warn,
    t0 = performance.now();
  const X = B.surf || { panels: [], objs: [], np: 1, no: 1 };
  const F = GPUShaderStage.FRAGMENT;
  const warm = o.warm || warmSurf(dev, o.ctx, { skip: [...hookState.skip], options: o.options, libRes: o.libRes });
  let LIB = null,
    libErr = null;
  const libP = warm.lib.then(
    (l) => {
      LIB = l;
    },
    (e) => {
      libErr = e;
      warn(`shared materials failed to load: ${(e && e.message) || e}`);
    },
  );
  let TX = null;
  const tx = async () => TX || (TX = await textures(dev, o.ctx));
  if (o.ctx && o.ctx.textures) TX = o.ctx.textures;
  else if (active().some((s) => MODS[s.name] && MODS[s.name].load)) {
    try {
      await tx();
    } catch (e) {
      warn('texture loader: ' + e);
    }
  }
  const shared = new Set();
  const mods = await Promise.all(
    active()
      .filter((s) => MODS[s.name] && (MODS[s.name].wgsl || MODS[s.name].cloth || MODS[s.name].load))
      .map(async (s) => {
        const M = MODS[s.name],
          base = new URL(`../surf/${s.name}/`, import.meta.url),
          url = (f) => new URL(f, base).href;
        const panelX = new Float32Array(X.np * PER * 4),
          objX = new Float32Array(X.no * PER * 4);
        const env = {
          dev,
          ctx: o.ctx || null,
          slot: s.name,
          mat: s.mat,
          sun: B.sun,
          sunNow: B.sunNow || B.sun,
          layout: B.layout,
          panels: X.panels,
          objs: X.objs,
          options: (o.options || {})[s.name] || {},
          url,
          load: (f) => fetchBytes(url(f)),
          text: async (f) => new TextDecoder().decode(await fetchBytes(url(f))),
          json: async (f) => JSON.parse(new TextDecoder().decode(await fetchBytes(url(f)))),
          image: (f) => fetchImage(url(f)),
          array: (d) => makeArray(dev, { label: 'bld.' + s.name, ...d }),
          mips: (t) => genMips(dev, t),
          compute: (code, entry, label) => compute(dev, code, entry, label || 'bld.' + s.name),
          buffer: (d, u) => buffer(dev, d, u),
          setPanel: (id, v) => panelX.set(v, id * PER * 4),
          setObj: (id, v) => objX.set(v, id * PER * 4),
          readTex: (t, l, m) => readTex(dev, t, l, m),
          readBuf: (b, n) => readBuf(dev, b, n),
          dispatch(pipe, bindings, x, y = 1, z = 1) {
            const bg = dev.createBindGroup({
              layout: pipe.getBindGroupLayout(0),
              entries: bindings
                .map((r, binding) => ({ binding, resource: r && r.mapAsync ? { buffer: r } : r }))
                .filter((e) => e.resource),
            });
            const e = dev.createCommandEncoder(),
              p = e.beginComputePass();
            p.setPipeline(pipe);
            p.setBindGroup(0, bg);
            p.dispatchWorkgroups(x, y, z);
            p.end();
            dev.queue.submit([e.finish()]);
          },
          warn: (m) => warn(`surf/${s.name}: ${m}`),
          textures: TX ? TX.at(base.href) : null,
          lib: null,
          rawMaterial: (id, q) => rawMaterial(o.ctx, id, q),
        };
        const t1 = performance.now();
        try {
          const mine = wants(s.name, o.options);
          if (mine.length) {
            await libP;
            if (!LIB) throw new Error('needs shared materials: ' + (libErr && libErr.message));
            env.lib = LIB.lib;
          }
          if (s.name === 'hero') env.world = B;
          const r = (M.load ? await M.load(env) : {}) || {};
          delete env.world;
          const src = (v) => (typeof v === 'function' ? v(r, env) : v) || '';
          const wgsl = src(M.wgsl),
            cloth = src(M.cloth);
          const handles = [];
          const tex = TEX.map((c) => {
            const t = r[c.toLowerCase()] || r[c];
            if (t && t.texture && t.destroy && !t.createView) {
              shared.add(t.texture);
              handles.push(t);
              return t.texture;
            }
            return !t ? null : t.createView ? t : makeArray(dev, { label: 'bld.' + s.name, ...t });
          });
          const data = r.data
            ? r.data instanceof Float32Array
              ? r.data
              : Float32Array.from(r.data)
            : new Float32Array(4);
          return {
            s,
            M,
            r,
            tex,
            data,
            panelX,
            objX,
            wgsl,
            cloth,
            handles,
            usesLib: mine.length > 0,
            ms: Math.round(performance.now() - t1),
          };
        } catch (e) {
          warn(`surf/${s.name} failed to load: ${(e && e.stack) || e}`);
          return null;
        }
      }),
  );
  let live = mods.filter(Boolean);
  await libP;
  let total = 1,
    k = 14;
  for (const m of live) {
    const n = m.s.name;
    m.base = total;
    m.nData = Math.max(1, Math.ceil(m.data.length / 4));
    total += (X.np + X.no) * PER + m.nData;
    const ob = m.base + X.np * PER,
      db = ob + X.no * PER;
    m.decl = `fn ${n}P(k: u32) -> vec4f { return bX[${m.base}u + gPid * ${PER}u + k]; }\nfn ${n}O(k: u32) -> vec4f { return bX[${ob}u + gOid * ${PER}u + k]; }\nfn ${n}D(i: u32) -> vec4f { return bX[${db}u + i]; }\n`;
    m.cdecl = `fn ${n}D(i: u32) -> vec4f { return bX[${db}u + i]; }\n`;
    const kd = `fn ${n}K() -> vec4f { return bU.xk[${m.s.knob}]; }\n`;
    m.decl += kd;
    m.cdecl += kd;
    m.binds = [];
    TEX.forEach((c, i) => {
      if (!m.tex[i] && !new RegExp(`\\b${n}${c}\\b`).test(m.wgsl + m.cloth)) return;
      const d = `@group(1) @binding(${k}) var ${n}${c}: texture_2d_array<f32>;\n`;
      m.decl += d;
      m.cdecl += d;
      m.binds.push([k++, m.tex[i]]);
    });
  }
  const LB = k;
  k += 5;
  const libSrc = LIB ? libraryCode(LIB.lib, LB) : '',
    libC = LIB ? libraryCloth(LIB.lib, LB) : '';
  const common = (L, key, lib) =>
    (L.some((m) => m.usesLib) ? lib : '') +
    (L.some((m) => usesTx(m[key])) && !L.some((m) => /struct\s+TxSurf\b/.test(m[key])) ? TX_WGSL : '');
  const code = (L, cut = false) => {
    const L0 = L,
      on = (m) => `!bOff(${m.s.off}u)`,
      f = (m, x) => hasFn(m.wgsl, m.s.name + x),
      N = (m, x) => m.s.name + x;
    let src =
      HELP +
      HELP2 +
      common(L, 'wgsl', libSrc) +
      L.map(
        (m) =>
          `\n// ---- surf/${m.s.name}\n${m.decl}${cut && m.s.name === 'hero' ? specializeHero(m.wgsl, 'cut') : m.wgsl}\n`,
      ).join('');
    src += `fn xTake(c: vec3f, mat: u32) -> BS {\n  gTaken = true;\n`;
    for (const m of L)
      if (f(m, 'Takes') && f(m, 'Surf') && (!cut || (m.s.geo.cutout || []).length || /\b23u?\b/.test(m.wgsl)))
        src += `  if (${on(m)} && ${N(m, 'Takes')}(mat)) { return ${N(m, 'Surf')}(c, mat); }\n`;
    src += `  gTaken = false; return bS(c, 0.8);\n}\nfn xPost(s0: BS, c: vec3f, mat: u32) -> BS {\n  var s = s0;\n`;
    for (const m of [...L.filter((m) => m.s.name !== 'hero'), ...L.filter((m) => m.s.name === 'hero')])
      if (f(m, 'Post')) src += `  if (${on(m)}) { s = ${N(m, 'Post')}(s, c, mat); }\n`;
    src += `  return s;\n}\nfn xGlass() -> vec3f {\n  var col: vec3f;\n`;
    if (cut) L = [];
    for (const m of L)
      if (f(m, 'TakesGlass') && f(m, 'Glazing'))
        src += `  if (${on(m)} && ${N(m, 'TakesGlass')}()) { col = ${N(m, 'Glazing')}(); } else\n`;
    src += `  { col = bGlass(gO, gW, gN, gV); }\n`;
    for (const m of L) if (f(m, 'Glass')) src += `  if (${on(m)}) { col = ${N(m, 'Glass')}(col); }\n`;
    src += `  return col;\n}\nfn xCover(mat: u32) -> f32 {\n`;
    for (const m of L0)
      if (f(m, 'Cover'))
        src += `  if (mat >= ${m.s.mat}u && mat < ${m.s.mat + 16}u) { return ${N(m, 'Cover')}(mat); }\n`;
    return src + `  return 1.0;\n}\n`;
  };
  const specialize = (name, wgsl, sub) => {
    if (!sub) return wgsl;
    if (name === 'walls' && sub === 'walls-clad') {
      return wgsl.replace(
        /fn wallsSurf\(c: vec3f, mat: u32\) -> BS \{[\s\S]*?\n\}/,
        'fn wallsSurf(c: vec3f, mat: u32) -> BS { return wallsClad(c, mat); }',
      );
    }
    if (name === 'walls' && sub === 'walls-piece') {
      return wgsl.replace(
        /fn wallsSurf\(c: vec3f, mat: u32\) -> BS \{[\s\S]*?\n\}/,
        'fn wallsSurf(c: vec3f, mat: u32) -> BS {\n  if (mat == 32u) { return wallsIron(c); }\n  return wallsPiece(c, mat);\n}',
      );
    }
    if (name === 'marine' && sub === 'marine-jetty') {
      return wgsl.replace(
        /fn marineSurf\(c: vec3f, mat: u32\) -> BS \{[\s\S]*?\n\}/,
        `fn marineSurf(c: vec3f, mat: u32) -> BS {
  marineO1 = marineO(1u);
  marineP0 = xLocal(); marinePx = xToLocal(gWx); marinePy = xToLocal(gWy);
  let lim = select(0.07, marineK().w, marineK().w > 0.0);
  marineNear = xMain() && gPx < lim;
  marineFade = select(1.0, bss(lim * 0.64, lim, gPx), marineNear);
  gWetK = 0.0;
  marinePc = marinePiece(c);
  var s: BS;
  if ((marinePc.fl & 4u) != 0u) { s = marineEndGrain(c, marinePc.f, marinePc.r.xy); }
  else { s = marineWood(c, mat); }
  if (gW.y < 0.92 + gPx) {
    let tagged = gAux > 0.08 && gAux < 0.19;
    s = marineSea(s, marineBox(), select(0.7, 1.0, tagged), 0.0);
  }
  if (marineO0.x > 1.2 && marineO0.x < 1.3 && marineNear) { s = marineHb(s, c, mat, true); }
  return s;
}`,
      );
    }
    if (name === 'marine' && sub === 'marine-boat') {
      return wgsl.replace(
        /fn marineSurf\(c: vec3f, mat: u32\) -> BS \{[\s\S]*?\n\}/,
        `fn marineSurf(c: vec3f, mat: u32) -> BS {
  marineO1 = marineO(1u);
  marineP0 = xLocal(); marinePx = xToLocal(gWx); marinePy = xToLocal(gWy);
  let lim = select(0.07, marineK().w, marineK().w > 0.0);
  marineNear = xMain() && gPx < lim;
  marineFade = select(1.0, bss(lim * 0.64, lim, gPx), marineNear);
  gWetK = 0.0;
  var s: BS;
  let timber = mat == 3u || mat == 22u || mat == 2u || mat == 1u;
  let hull = gAux > 0.19 && gAux < 0.42 && (mat == 17u || mat == 2u || mat == 3u);
  var wet = 1.0; var dry = false;
  if (timber) { marinePc = marinePiece(c); }
  if (hull) { s = marineHull(c, mat); dry = true; }
  else if (timber && (marinePc.fl & 4u) != 0u) { s = marineEndGrain(c, marinePc.f, marinePc.r.xy); }
  else if (timber) { s = marineWood(c, mat); }
  else { s = marineMetal(c, mat); wet = 0.6; }
  if (!dry && gW.y < 0.92 + gPx) {
    let tagged = gAux > 0.08 && gAux < 0.19;
    s = marineSea(s, marineBox(), wet * select(0.7, 1.0, tagged), 0.0);
  }
  return s;
}`,
      );
    }
    if (name === 'marine' && sub === 'marine-gear') {
      return wgsl.replace(
        /fn marineSurf\(c: vec3f, mat: u32\) -> BS \{[\s\S]*?\n\}/,
        `fn marineSurf(c: vec3f, mat: u32) -> BS {
  marineO1 = marineO(1u);
  marineP0 = xLocal(); marinePx = xToLocal(gWx); marinePy = xToLocal(gWy);
  let lim = select(0.07, marineK().w, marineK().w > 0.0);
  marineNear = xMain() && gPx < lim;
  marineFade = select(1.0, bss(lim * 0.64, lim, gPx), marineNear);
  gWetK = 0.0;
  var s: BS;
  var stony = 0.0; var wet = 1.0; var dry = false;
  if (mat == 21u) { s = marineEndGrain(c, marineF(gUV, gDx, gDy, xT(), xB()), vec2f(gSeed, 0.0)); }
  else {
    switch mat {
      case 7u, 8u, 16u: { s = marineStone(c, mat); stony = select(1.0, 0.5, mat == 8u); }
      case 5u, 12u, 17u: { s = marineMetal(c, mat); wet = 0.6; }
      case 13u: { s = marineCloth(c); dry = true; }
      case 14u: { s = marineRope(c); dry = true; }
      case 20u: {
        let f = marineF(gUV, gDx, gDy, xT(), xB());
        let t = textureSampleGrad(marineA, xRep, f.q * vec2f(0.5, 3.0) + gSeed, 14 + i32(gSeed * 1.99), f.dx * vec2f(0.5, 3.0), f.dy * vec2f(0.5, 3.0));
        let g = marineE1(marineSTONE, f, vec2f(0.6, 2.5), vec2f(gSeed));
        s = bS(c * max(1.0 + (t.r * 2.0 - 1.0) * 2.2, 0.3) * (0.6 + 0.8 * g.r), 0.95); s.spec = 0.5;
        s.n = marineN(f, marineSl(t.gb) * 1.8); s.ao = 0.6 + 0.4 * saturate(t.a * 1.6);
      }
      default: {
        let f = marineBox();
        let m = marineE1(marineMACRO, f, vec2f(0.8), vec2f(gSeed));
        s = bS(c * (0.9 + 0.2 * m.r), clamp(gRoughIn + (m.g - 0.5) * 0.15, 0.05, 1.0)); s.metal = gPar;
        if (marineNear) {
          let sc = marineB1(marineSCUFF, f, vec2f(1.5), vec2f(gSeed)); s.alb += vec3f(0.02) * sc.g * (1.0 - marineFade);
        }
        if (marineO0.x < 1.5 && bLum(c) < 0.05) {
          s.alb = mix(s.alb, vec3f(0.065, 0.063, 0.06), saturate(m.g - 0.3) * 0.5); s.rough = 0.8; s.spec = 0.7;
          wet = 0.35;
          if (gExt > 0.25 && marineNear) {
            let v = gUV.y - 0.2016; let px = max(gPx, 0.001);
            let on = 1.0 - bss(0.055, 0.07, abs(v));
            let circ = bBand(v / 0.03, 0.3, px / 0.03);
            let lug = bBand((gUV.x + abs(v) * 0.8) / 0.045, 0.25, px / 0.045);
            let gr = max(circ, lug * 0.8) * on * (1.0 - marineFade);
            s.alb *= 1.0 - 0.6 * gr; s.ao = 1.0 - 0.6 * gr;
            s.n = normalize(gN + xT() * (lug - 0.25) * on * 0.5);
            let rib = bBand(gUV.y / 0.012, 0.4, px / 0.012) * (1.0 - on);
            s.alb *= 1.0 + (rib - 0.4) * 0.3;
          }
        }
      }
    }
  }
  if (!dry && gW.y < 0.92 + gPx) {
    let tagged = gAux > 0.08 && gAux < 0.19;
    s = marineSea(s, marineBox(), wet * select(0.7, 1.0, tagged), stony);
  }
  if (marineO0.x > 1.2 && marineO0.x < 1.3 && marineNear) { s = marineHb(s, c, mat, false); }
  return s;
}`,
      );
    }
    return wgsl;
  };
  const part = (pipe, G) => {
    const all = pick(pipe),
      f = (m, x) => hasFn(m.wgsl, m.s.name + x),
      N = (m, x) => m.s.name + x;
    const take = G.onlyGlass ? [] : all.filter((m) => G.take.includes(m.s.name));
    const post = G.onlyGlass ? [] : all.filter((m) => G.post.includes(m.s.name));
    const glass = G.glass
      ? all.filter((m) => {
          if (G.sub === 'glass-plain') return f(m, 'Glass');
          if (G.sub === 'glass-detail') return m.s.name === 'detail' || f(m, 'Glass');
          if (G.sub === 'glass-chapel') return m.s.name === 'chapel' || f(m, 'Glass');
          return (f(m, 'TakesGlass') && f(m, 'Glazing')) || f(m, 'Glass');
        })
      : [];
    const need = new Set([...take, ...post, ...glass]);
    for (let grew = true; grew;) {
      grew = false;
      for (const m of all)
        if (!need.has(m) && [...need].some((q) => new RegExp(`\\b${m.s.name}[A-Z]\\w*`).test(q.wgsl))) {
          need.add(m);
          grew = true;
        }
    }
    const L = all.filter((m) => need.has(m));
    let src =
      HELP +
      HELP2 +
      common(L, 'wgsl', libSrc) +
      L.map(
        (m) =>
          `\n// ---- surf/${m.s.name}\n${m.decl}${m.s.name === 'hero' ? specializeHero(m.wgsl, G.name) : specialize(m.s.name, m.wgsl, G.sub)}\n`,
      ).join('');
    src += `fn xTake(c: vec3f, mat: u32) -> BS {\n  gTaken = true;\n`;
    if (G.only && take.length === 1)
      src += `  _ = ${N(take[0], 'Takes')}(mat);\n  return ${N(take[0], 'Surf')}(c, mat);\n`;
    else {
      for (const m of take) src += `  if (${N(m, 'Takes')}(mat)) { return ${N(m, 'Surf')}(c, mat); }\n`;
      src += `  gTaken = false; return bS(c, 0.8);\n`;
    }
    src += `}\nfn xPost(s0: BS, c: vec3f, mat: u32) -> BS {\n  var s = s0;\n`;
    for (const m of [...post.filter((m) => m.s.name !== 'hero'), ...post.filter((m) => m.s.name === 'hero')])
      src += `  s = ${N(m, 'Post')}(s, c, mat);\n`;
    src += `  return s;\n}\nfn xGlass() -> vec3f {\n  var col: vec3f;\n`;
    if (G.sub === 'glass-detail') src += `  col = detailGlazing();\n`;
    else if (G.sub === 'glass-chapel') src += `  col = chapelGlazing();\n`;
    else if (G.sub === 'glass-plain') src += `  col = bGlass(gO, gW, gN, gV);\n`;
    else {
      for (const m of glass)
        if (f(m, 'TakesGlass') && f(m, 'Glazing'))
          src += `  if (${N(m, 'TakesGlass')}()) { col = ${N(m, 'Glazing')}(); } else\n`;
      src += `  { col = bGlass(gO, gW, gN, gV); }\n`;
    }
    for (const m of glass) if (f(m, 'Glass')) src += `  col = ${N(m, 'Glass')}(col);\n`;
    return src + `  return col;\n}\nfn xCover(mat: u32) -> f32 { return 1.0; }\n`;
  };
  const ccode = (L) => {
    let src =
      HELP +
      common(L, 'cloth', libC) +
      L.map((m) => `\n// ---- surf/${m.s.name}\n${m.cdecl}${m.cloth}\n`).join('') +
      `fn xCloth(c0: vec3f, i: COut, A: vec4f, B: vec4f, C: vec4f) -> vec3f {\n  var c = c0;\n`;
    for (const m of L)
      if (hasFn(m.cloth, m.s.name + 'Cloth'))
        src += `  if (!bOff(${m.s.off}u)) { c = ${m.s.name}Cloth(c, i, A, B, C); }\n`;
    return src + `  return c;\n}\n`;
  };
  if (o.check)
    live = (
      await Promise.all(
        live.map(async (m) => {
          if (m.M.hostOnly) return m;
          try {
            if (m.wgsl)
              await compile(dev, CHECK + o.check(m.M.both ? 'both' : m.s.pipe) + code([m]), 'surf/' + m.s.name);
            if (m.cloth) await compile(dev, CHECK + o.checkCloth + ccode([m]), 'surf/' + m.s.name + ' cloth');
            return m;
          } catch (e) {
            warn(`${e.message}`);
            return null;
          }
        }),
      )
    ).filter(Boolean);
  if (o.check && live.length > 1)
    for (const pipe of ['houses', 'other', 'both']) {
      const L = live.filter((m) => m.wgsl && !m.M.hostOnly && (pipe === 'both' || m.s.pipe === pipe || m.M.both));
      if (L.length < 2 || (pipe === 'both' && !houseCuts())) continue;
      try {
        await compile(dev, CHECK + o.check(pipe) + code(L), 'surf/' + pipe);
        continue;
      } catch (e) {
        warn(`${e.message}`);
      }
      const kept = [];
      for (const m of L) {
        try {
          await compile(dev, CHECK + o.check(pipe) + code([...kept, m]), 'surf/' + m.s.name);
          kept.push(m);
        } catch (e) {
          warn(`surf/${m.s.name} clashes with another module and is left out: ${e.message}`);
          live = live.filter((q) => q !== m);
        }
      }
    }
  const inPipe = (m, pipe) =>
    m.wgsl &&
    (pipe === 'both' ||
      m.s.pipe === pipe ||
      m.M.both ||
      (pipe === 'cut' && (m.s.pipe === 'other' || (m.s.geo.cutout || []).length)));
  const libTex = LIB ? LIB.lib.layoutEntries(LB, F).filter((e) => e.texture).length : 0;
  const count = (L) => L.reduce((n, m) => n + m.binds.length, 0) + (L.some((m) => m.usesLib) ? libTex : 0);
  const room = o.texRoom ?? Infinity;
  const members = (pipe) => live.filter((m) => (pipe === 'cloth' ? m.cloth : inPipe(m, pipe) || (o.shared && m.cloth)));
  for (const pipe of o.pipes || ['both']) {
    const kept = [];
    for (const m of members(pipe)) {
      if (count([...kept, m]) > room) {
        warn(`surf/${m.s.name} left out: the ${pipe} pipeline has room for ${room} module textures`);
        live = live.filter((q) => q !== m);
      } else kept.push(m);
    }
  }
  const T = new Float32Array(total * 4);
  for (const m of live) {
    let at = m.base * 4;
    T.set(m.panelX, at);
    at += m.panelX.length;
    T.set(m.objX, at);
    at += m.objX.length;
    T.set(m.data, at);
  }
  const buf = buffer(dev, T);
  const dummy = makeArray(dev, { width: 4, data: [new Uint8Array(64).fill(128)], mips: false });
  const smp = (a) =>
    dev.createSampler({
      addressModeU: a,
      addressModeV: a,
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 16,
    });
  const entries = [
    { binding: 11, visibility: F, buffer: { type: 'read-only-storage' } },
    { binding: 12, visibility: F, sampler: {} },
    { binding: 13, visibility: F, sampler: {} },
  ];
  const binds = [
    { binding: 11, resource: { buffer: buf } },
    { binding: 12, resource: smp('repeat') },
    { binding: 13, resource: smp('clamp-to-edge') },
  ];
  if (dev.vkBC7) {
    for (const m of live) {
      if (m.r.setSun) continue;
      for (let i = 0; i < m.binds.length; i++) {
        const t = m.binds[i][1];
        if (!t || shared.has(t)) continue;
        const c = await dev.vkBC7(t, 1);
        m.binds[i][1] = c;
        const ti = m.tex.indexOf(t);
        if (ti >= 0) m.tex[ti] = c;
      }
    }
  }
  for (const m of live)
    m.views = m.binds.map(([b, t]) => ({ binding: b, resource: (t || dummy).createView({ dimension: '2d-array' }) }));
  const pick = (pipe) => live.filter((m) => inPipe(m, pipe)),
    draped = live.filter((m) => m.cloth);
  const group = (L) => {
    const E = [...entries],
      G = [...binds];
    for (const m of L)
      for (const v of m.views) {
        E.push({ binding: v.binding, visibility: F, texture: { viewDimension: '2d-array' } });
        G.push(v);
      }
    if (LIB && L.some((m) => m.usesLib)) {
      E.push(...LIB.lib.layoutEntries(LB, F));
      G.push(...LIB.lib.bindEntries(LB));
    }
    return { entries: E, binds: G };
  };
  if (live.some((m) => m.s.name === 'hero' && !m.r.setSun && !m.r.attach && !m.r.dispose)) {
    for (const P of X.panels) {
      const M = P.heroMap;
      if (M)
        for (const k of ['mul', 'add', 'sx', 'sy', 'ao', 'sh', 'ex', 'Z', 'ID', 'col'])
          if (ArrayBuffer.isView(M[k])) M[k] = null;
    }
    const r = live.find((m) => m.s.name === 'hero').r;
    for (const c of ['a', 'b']) if (r[c] && Array.isArray(r[c].data)) r[c].data = null;
  }
  const knobs = new Float32Array(32);
  for (const m of live) if (m.M.knobs) knobs.set(m.M.knobs, m.s.knob * 4);
  return {
    table: T,
    group: (pipe) => group(members(pipe)),
    knobs,
    code: (pipe, cut) => code(pick(pipe), cut),
    cloth: ccode(draped),
    part,
    mods: (pipe) =>
      pick(pipe).map((m) => ({ name: m.s.name, wgsl: m.wgsl, panelX: m.panelX, objX: m.objX, data: m.data })),
    ms: Math.round(performance.now() - t0),
    stats: {
      ...Object.fromEntries(live.map((m) => [m.s.name, m.ms])),
      textures: {
        ...Object.fromEntries((o.pipes || ['both']).map((p) => [p, count(members(p))])),
        ...(isFinite(room) ? { room } : {}),
      },
      ...(LIB ? { library: { ids: LIB.lib.ids, ...LIB.lib.stats } } : {}),
    },
    lib: LIB && LIB.lib,
    setSun(dir) {
      return Promise.all(
        live
          .filter((m) => m.r.setSun)
          .map((m) =>
            Promise.resolve()
              .then(() => m.r.setSun(dir))
              .catch((e) => warn(`surf/${m.s.name} setSun: ${e}`)),
          ),
      );
    },
    async attach(ctx, api) {
      for (const m of live)
        if (m.r.attach) {
          try {
            m.att = await m.r.attach(
              ctx,
              m.s.name === 'hero'
                ? { ...api, surf: { buf, table: T, base: m.base, panels: (X.np * PER) / 2, tex: m.tex[0] } }
                : api,
            );
          } catch (e) {
            warn(`surf/${m.s.name} attach: ${(e && e.stack) || e}`);
          }
        }
    },
    update(f) {
      for (const m of live) if (m.att && m.att.update) m.att.update(f);
    },
    dispose() {
      buf.destroy();
      dummy.destroy();
      for (const m of live) {
        if (m.att && m.att.dispose) m.att.dispose();
        if (m.r.dispose) m.r.dispose();
        for (const t of m.tex) t && !shared.has(t) && t.destroy();
        for (const h of m.handles) h.destroy();
      }
      if (LIB && LIB.own) LIB.lib.destroy();
    },
  };
}

export async function readTex(dev, tex, layer = 0, mip = 0) {
  const w = Math.max(1, tex.width >> mip),
    h = Math.max(1, tex.height >> mip),
    bpp = BPP[tex.format] || 4,
    row = w * bpp,
    pad = Math.ceil(row / 256) * 256;
  const b = dev.createBuffer({ size: pad * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = dev.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex, mipLevel: mip, origin: [0, 0, layer] }, { buffer: b, bytesPerRow: pad }, [
    w,
    h,
    1,
  ]);
  dev.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(b.getMappedRange()),
    out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) out.set(src.subarray(y * pad, y * pad + row), y * row);
  b.destroy();
  return out;
}
export async function readBuf(dev, buf, bytes = buf.size) {
  const b = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = dev.createCommandEncoder();
  e.copyBufferToBuffer(buf, 0, b, 0, bytes);
  dev.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const out = b.getMappedRange().slice(0);
  b.destroy();
  return out;
}
export { compute as makeCompute, buffer as makeBuffer };
