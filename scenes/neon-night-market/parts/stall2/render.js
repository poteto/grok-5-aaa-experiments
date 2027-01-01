import * as __sh from '../../core/speed-host.js';
import { buf, shader, viewProj, basis, m4, loadBin } from './host.js';
import { trim as spdTrim } from '../speed/trim.js';
import { decode } from './codec.js';
import {
  main,
  foldable,
  DEPTH,
  CASTER,
  BLUR,
  DOWN,
  NLIVE,
  NCAPS,
  NPROBE,
  NEXTRA,
  NMAP,
  NZONE,
  NADD,
  NGRP,
} from './wgsl.js';
import * as RL from './relight.js';
import * as SHADE from '../dense/shade/index.js';
import * as PR from './props.js';
import { MATS, MAT, MATDEF, norm, cross, sub, dot, add, mul } from './geo.js';
import * as SURFSET from './surfset.js';
import * as FINE from '../fine/index.js';

const HDR = 'rgba16float';
export const LOOK = {
  gain: 1.15,
  baked: 1,
  env: 1,
  emit: 1,
  sway: 0.012,
  debug: 0,
  saa: 0.25,
  fireCap: 4,
  fire: 0.8,
  fireIdle: 0.08,
  haze: 0.004,
  hazeFrom: 7,
  hazeCol: [0.01, 0.011, 0.013],
  aoDirect: 0.45,
  refl: 1,
  reflK: 1,
  extra: 0.5,
  live: 1,
  shadow: 1,
  wear: 1,
  grime: 0.9,
  soot: 1,
  wet: 1,
  soft: 1,
  sat: 1,
  print: 0.8,
  relief: 1.15,
  mip: 0.75,
  glass: 0.8,
  glint: 0.7,
  bounceSat: 1,
  aoK: 1.15,
  grimeLoose: 0.9,
  gloss: 0.95,
  hostFog: 0.4,
  lens: 0.6,
  fireBounce: 0.12,
  bakedTint: [1, 1, 1],
  bakedContrast: 1,
  bakedPivot: 1,
  fill: [0, 0, 0],
  envTint: [1, 1, 1],
  fireShared: 1,
  fireTint: [1, 1, 1],
  fireOff: [0, 0, 0],
  fireFloor: 0,
  fireSpread: 1,
  fireAir: 0,
  probeEmit: 0.35,
  puddles: 0,
  spill: 1,
  lamps: 1,
};

export const LIVE = { reflDiv: 2, reflEvery: 2, extra: 0.35 };
const CLS = MATS.map((m) =>
  MATDEF[m].metal
    ? 0
    : m === 'glass'
      ? 5
      : ['plastic', 'enamel', 'tape', 'film'].includes(m)
        ? 6
        : [
              'cloth',
              'tarp',
              'film',
              'sack',
              'rope',
              'paper',
              'card',
              'foam',
              'wood',
              'bamboo',
              'wicker',
              'tape',
              'plastic',
              'rubber',
              'plain',
            ].includes(m)
          ? 2
          : ['concrete', 'plaster', 'brick', 'tile', 'ground'].includes(m)
            ? 3
            : ['label', 'sign'].includes(m)
              ? 4
              : 1,
);

function lookM(p, f, fov, n, far) {
  const up = Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0],
    r = norm(cross(f, up)),
    u = cross(r, f),
    t = 1 / Math.tan(fov / 2);
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1];
  return m4([t, 0, 0, 0, 0, t, 0, 0, 0, 0, far / (n - far), -1, 0, 0, (n * far) / (n - far), 0], V);
}
const FACES = [
  [
    [1, 0, 0],
    [0, -1, 0],
  ],
  [
    [-1, 0, 0],
    [0, -1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [0, 0, -1],
  ],
  [
    [0, 0, 1],
    [0, -1, 0],
  ],
  [
    [0, 0, -1],
    [0, -1, 0],
  ],
];
function faceM(pos, i) {
  const [f, up] = FACES[i],
    r = cross(
      f,
      up.map((x) => -x),
    ),
    u = up.map((x) => -x),
    X = r.map((v) => -v),
    dt = (a) => dot(a, pos);
  return new Float32Array([
    X[0],
    u[0],
    0,
    f[0],
    X[1],
    u[1],
    0,
    f[1],
    X[2],
    u[2],
    0,
    f[2],
    -dt(X),
    -dt(u),
    0.05,
    -dt(f),
  ]);
}
const v3 = (x) => (typeof x === 'number' ? [x, x, x] : x);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export async function loadScene(name) {
  return decode(await loadBin(new URL(`./${name}.bin`, import.meta.url)));
}

const OFF = { k: 24, sh: 56, L: 72 };
OFF.X = OFF.L + NLIVE * 20;
OFF.pr = OFF.X + NEXTRA * 20;
OFF.caps = OFF.pr + NPROBE * 12;
OFF.k8 = OFF.caps + NCAPS * 8;
OFF.k10 = OFF.k8 + 8;
OFF.k11 = OFF.k10 + 12;
OFF.maps = OFF.k11 + 24;
OFF.zone = OFF.maps + NMAP * 8;
OFF.grp = OFF.zone + NZONE * 16;
OFF.add = OFF.grp + NGRP * 4;
const USZ = OFF.add + NADD * 20;
function putLight(U, o, l, g = 1, kind = 1) {
  if (!l) {
    U.fill(0, o, o + 20);
    return;
  }
  const d = l.dir ? norm(l.dir) : [0, -1, 0],
    co = l.dir ? (l.cone ? Math.cos(l.cone) : -3) : -2,
    ci = l.cone ? Math.cos(l.inner ?? l.cone * 0.5) : -1;
  const ax = l.axis ? norm(l.axis) : [1, 0, 0],
    hl = l.axis && l.size ? l.size[0] / 2 : 0;
  U.set(
    [
      ...l.pos,
      l.r ?? 0.05,
      l.I[0] * g,
      l.I[1] * g,
      l.I[2] * g,
      kind,
      ...d,
      co,
      ci,
      l.reach || 0,
      l.shadow || 0,
      l.free ?? l.occ ?? 0,
      ...ax,
      hl,
    ],
    o,
  );
}

export async function makeShared(d, fold, spdT, ahead) {
  const S = ahead ? await ahead.surf : await SURFSET.load();
  const FN = globalThis.__fine && globalThis.__fine.cur,
    tex0 = ahead && ahead.tex ? ahead.tex : null;
  if (ahead) ahead.tex = null;
  const texP = FN ? FINE.begin(FN, d, tex0 || S.makeTextures(d)) : FINE.spare() || tex0 || S.makeTextures(d);
  const makeAtlas = async () => {
    const mD = await shader(d, DOWN, 's2-down');
    const mkD = (fs, format) =>
      d.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: mD, entryPoint: 'vq' },
        fragment: { module: mD, entryPoint: fs, targets: [{ format }] },
      });
    const [pDown, pMip] = await Promise.all([mkD('fd', HDR), mkD('fm', 'rgba8unorm-srgb')]);
    const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const aniso = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 8,
    });
    const rep = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 8,
    });
    const AS = 4096,
      am = 10,
      cv = new OffscreenCanvas(AS, AS),
      g = cv.getContext('2d');
    g.fillStyle = '#777';
    g.fillRect(0, 0, AS, AS);
    (ahead ? await S.atlas : S.drawAtlas)(g, AS);
    const atlas = FINE.keep(
      d.createTexture({ size: [AS, AS], mipLevelCount: am, format: 'rgba8unorm-srgb', usage: 4 | 2 | 16 }),
    );
    d.queue.copyExternalImageToTexture({ source: cv }, { texture: atlas }, [AS, AS]);
    const e = d.createCommandEncoder();
    for (let m = 1; m < am; m++) {
      const bg = d.createBindGroup({
        layout: pMip.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: atlas.createView({ baseMipLevel: m - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: lin },
        ],
      });
      const p = e.beginRenderPass({
        colorAttachments: [
          { view: atlas.createView({ baseMipLevel: m, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' },
        ],
      });
      p.setPipeline(pMip);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
    }
    d.queue.submit([e.finish()]);
    return { pDown, lin, aniso, rep, atlas };
  };
  let atlasP = null;
  if (!ahead) atlasP = await makeAtlas();
  const tiles = MATS.map((m) => MATDEF[m].tile);
  if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.shared)
    globalThis.__lodstall.shared({ d, fold, DEPTH, shader, code: (o) => main(S.SURF_WGSL, { tiles, cls: CLS, ...o }) });
  const [mS, mC, mZ, mK, mB] = await Promise.all([
    shader(d, main(S.SURF_WGSL, { tiles, cls: CLS, fold }), 's2-main'),
    spdT && spdT.cut
      ? spdT && spdT.cut(shader, d, main(S.SURF_WGSL, { tiles, cls: CLS, cut: 1 }), 's2-cut')
      : shader(d, main(S.SURF_WGSL, { tiles, cls: CLS, cut: 1 }), 's2-cut'),
    shader(d, DEPTH, 's2-z'),
    shader(d, CASTER, 's2-cast'),
    shader(d, BLUR, 's2-blur'),
  ]);
  const lay = (vis, L) =>
    (globalThis.__optics && globalThis.__optics.lay ? ((L = globalThis.__optics.lay(d, vis, L)), 0) : 0) ||
    (globalThis.__gi && vis === 2 && L.length >= 14
      ? d.createBindGroupLayout({ entries: globalThis.__gi.layout('stall', d, L) })
      : d.createBindGroupLayout({ entries: L.map((x, i) => ({ binding: i, visibility: vis, ...x })) }));
  const TA = { texture: { viewDimension: '2d-array' } },
    SA = { sampler: {} };
  const L0 = lay(3, [{ buffer: { type: 'uniform' } }, { buffer: { type: 'read-only-storage' } }]);
  const L1 = lay(2, [
    TA,
    TA,
    TA,
    { texture: {} },
    SA,
    SA,
    { texture: { viewDimension: 'cube-array' } },
    { texture: { sampleType: 'depth' } },
    { sampler: { type: 'comparison' } },
    { texture: {} },
    TA,
    TA,
    TA,
    TA,
  ]);
  const LC = lay(1, [{ buffer: { type: 'uniform' } }, { buffer: { type: 'read-only-storage' } }]);
  const pl = d.createPipelineLayout({ bindGroupLayouts: [L0, L1] });
  const mk = (m, ds) =>
    d.createRenderPipelineAsync({
      layout: pl,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR }] },
      depthStencil: { format: 'depth32float', ...ds },
    });
  const pipes = Promise.all([
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [L0] }),
      vertex: { module: mZ, entryPoint: 'vs' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    mk(mS, { depthWriteEnabled: false, depthCompare: 'greater-equal' }),
    mk(mS, { depthWriteEnabled: true, depthCompare: 'greater' }),
    mk(mC, { depthWriteEnabled: true, depthCompare: 'greater' }),
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [LC] }),
      vertex: { module: mK, entryPoint: 'vs' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: mB, entryPoint: 'vq' },
      fragment: { module: mB, entryPoint: 'fb', targets: [{ format: HDR }] },
    }),
  ]);
  const extra = async (code, spdP) => {
    const one = async (c) => {
      const [a, b] = await Promise.all([
        spdP && spdP.a
          ? spdP && spdP.a(shader, d, main(S.SURF_WGSL, { tiles, cls: CLS, props: c }), 's2-props')
          : shader(d, main(S.SURF_WGSL, { tiles, cls: CLS, props: c }), 's2-props'),
        spdP && spdP.b
          ? spdP && spdP.b(shader, d, main(S.SURF_WGSL, { tiles, cls: CLS, props: c, cut: 1 }), 's2-props-cut')
          : shader(d, main(S.SURF_WGSL, { tiles, cls: CLS, props: c, cut: 1 }), 's2-props-cut'),
      ]);
      const [pS, pS1, pC] = await Promise.all([
        mk(a, { depthWriteEnabled: false, depthCompare: 'greater-equal' }),
        mk(a, { depthWriteEnabled: true, depthCompare: 'greater' }),
        mk(b, { depthWriteEnabled: true, depthCompare: 'greater' }),
      ]);
      return { pS, pS1, pC };
    };
    try {
      return await one(code || '');
    } catch (e) {
      console.error('stall2 props shader: ' + e.message);
      if (code) return one('');
      throw e;
    }
  };
  if (ahead) {
    atlasP = makeAtlas();
    atlasP.catch(() => {});
    if (ahead.extra) ahead.extra(extra);
    if (ahead.pipes) pipes.then(([pZ, pS]) => ahead.pipes({ L0, L1, pZ, pS })).catch(() => {});
  }
  const [pZ, pS, pS1, pC, pK, pB] = await pipes;
  const { pDown, lin, aniso, rep, atlas } = await atlasP;
  const T = await texP;
  const cmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const view = (t, srgb) =>
    t.createView
      ? t.createView({
          dimension: '2d-array',
          ...(srgb && t.format === 'rgba8unorm' ? { format: 'rgba8unorm-srgb' } : {}),
        })
      : t;
  if (spdT) spdT.remake = (m) => mk(m, { depthWriteEnabled: true, depthCompare: 'greater' });
  return {
    extra,
    d,
    L0,
    L1,
    LC,
    pZ,
    pS,
    pS1,
    pC,
    pK,
    pB,
    pDown,
    lin,
    aniso,
    rep,
    cmp,
    A: view(T.A, true),
    B: view(T.B),
    M: view(T.M),
    atlas: atlas.createView(),
  };
}

function thin(A, parts, cell) {
  const out = [],
    v = A.v;
  for (const p of parts) {
    const map = new Map(),
      rep = new Map();
    const get = (i) => {
      let r = rep.get(i);
      if (r !== undefined) return r;
      const o = i * 16,
        k = Math.floor(v[o] / cell) + ',' + Math.floor(v[o + 1] / cell) + ',' + Math.floor(v[o + 2] / cell);
      r = map.get(k);
      if (r === undefined) {
        r = i;
        map.set(k, i);
      }
      rep.set(i, r);
      return r;
    };
    for (let i = p.o0; i < p.o0 + p.on; i += 3) {
      const a = get(A.idx[i]),
        b = get(A.idx[i + 1]),
        c = get(A.idx[i + 2]);
      if (a !== b && b !== c && a !== c) out.push(a, b, c);
    }
  }
  return new Uint32Array(out);
}

async function makeFastPass(host, st) {
  const d = host.d,
    S = host.S;
  const { runWorker, takeWideDepthPrefetch, fetchBitmapCached, fetchBufCached } =
    await import('../../snap/fast-plates.js');
  const { DEPTH_WGSL, STALL_CUT_WGSL, buildPropsCutWGSL, loadCutoutAlpha } = await import('../../snap/fast-cut.js');
  const snapBase = new URL('../../snap/', import.meta.url);
  const propPack = S.stall2Props;
  const own = st.user.skin === 0 ? [] : [].concat(st.user.skin || st.data.H.skins || []);
  const lay = (vis, L) =>
    d.createBindGroupLayout({ entries: L.map((x, i) => ({ binding: i, visibility: vis, ...x })) });
  const L0 = lay(3, [{ buffer: { type: 'uniform' } }, { buffer: { type: 'read-only-storage' } }]);
  const LCutP = lay(2, [{ texture: { viewDimension: '2d-array' } }, { sampler: {} }]);
  const ENV_UNPACK = /* wgsl */ `
    struct Q { @builtin(position) pos: vec4f };
    @vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); return o; }
    @group(0) @binding(0) var t0: texture_2d<f32>;
    @group(0) @binding(1) var<uniform> P: vec4f;
    @fragment fn fs(q: Q) -> @location(0) vec4f {
      let s = textureLoad(t0, vec2i(i32(q.pos.x), i32(q.pos.y) + i32(P.x) * i32(P.y)), 0).rgb;
      let y = clamp(pow(max(s, vec3f(0.0)), vec3f(2.2)), vec3f(0.0), vec3f(0.996));
      return vec4f((2.5 * y) / max(vec3f(1.0) - y, vec3f(4e-3)), 1.0);
    }
  `;
  const cutP = propPack && propPack.cutoutUrl ? loadCutoutAlpha(d, propPack.cutoutUrl.href, fetchBufCached) : null;
  const [wideR, cutA, envBm, mZ, mCS, mCP, mB, mEU] = await Promise.all([
    takeWideDepthPrefetch(new URL('wide-depth.bin', snapBase).href),
    cutP,
    fetchBitmapCached(new URL('env-probes.webp', snapBase).href).catch(() => null),
    shader(d, DEPTH_WGSL, 's2-z-fast'),
    shader(d, STALL_CUT_WGSL, 's2-cut-fast'),
    propPack
      ? Promise.resolve(cutP).then((c) =>
          shader(d, buildPropsCutWGSL(propPack.wgsl || '', c && c.pack), 's2-props-cut-fast'),
        )
      : null,
    shader(d, BLUR, 's2-blur'),
    shader(d, ENV_UNPACK, 's2-env-unpack'),
  ]);
  const cutTex = cutA && cutA.tex;
  const lEU = lay(2, [{ texture: { sampleType: 'unfilterable-float' } }, { buffer: { type: 'uniform' } }]);
  const [pZ, pCS, pCP, pB, pEU] = await Promise.all([
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [L0] }),
      vertex: { module: mZ, entryPoint: 'vs' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [L0] }),
      vertex: { module: mCS, entryPoint: 'vs' },
      fragment: { module: mCS, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    mCP
      ? d.createRenderPipelineAsync({
          layout: d.createPipelineLayout({ bindGroupLayouts: [L0, LCutP] }),
          vertex: { module: mCP, entryPoint: 'vs' },
          fragment: { module: mCP, entryPoint: 'fs', targets: [] },
          depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
        })
      : null,
    d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: mB, entryPoint: 'vq' },
      fragment: { module: mB, entryPoint: 'fb', targets: [{ format: HDR }] },
    }),
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [lEU] }),
      vertex: { module: mEU, entryPoint: 'vq' },
      fragment: { module: mEU, entryPoint: 'fs', targets: [{ format: HDR }] },
    }),
  ]);
  const PS = 256,
    PM = 7;
  const envT = d.createTexture({ size: [PS, PS, 6 * NPROBE], mipLevelCount: PM, format: HDR, usage: 4 | 16 | 2 | 1 });
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 8,
  });
  if (envBm) {
    const tmpStrip = d.createTexture({ size: [envBm.width, envBm.height], format: 'rgba8unorm', usage: 2 | 4 | 16 });
    d.queue.copyExternalImageToTexture({ source: envBm }, { texture: tmpStrip }, [envBm.width, envBm.height]);
    const nl = Math.min(6 * NPROBE, Math.floor(envBm.height / PS));
    envBm.close();
    const tmpCube = d.createTexture({ size: [PS, PS, 6], mipLevelCount: PM, format: HDR, usage: 4 | 16 | 1 | 2 });
    const tmpBufs = [];
    const e = d.createCommandEncoder();
    for (let i = 0; i < NPROBE && i * 6 < nl; i++) {
      for (let f = 0; f < 6; f++) {
        const b = buf(d, new Float32Array([i * 6 + f, PS, 0, 0]), GPUBufferUsage.UNIFORM);
        tmpBufs.push(b);
        const bg = d.createBindGroup({
          layout: lEU,
          entries: [
            { binding: 0, resource: tmpStrip.createView() },
            { binding: 1, resource: { buffer: b } },
          ],
        });
        const p = e.beginRenderPass({
          colorAttachments: [
            {
              view: tmpCube.createView({
                dimension: '2d',
                baseArrayLayer: f,
                arrayLayerCount: 1,
                baseMipLevel: 0,
                mipLevelCount: 1,
              }),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        });
        p.setPipeline(pEU);
        p.setBindGroup(0, bg);
        p.draw(3);
        p.end();
      }
      for (let m = 1; m < PM; m++) {
        const src = tmpCube.createView({ dimension: 'cube', baseMipLevel: m - 1, mipLevelCount: 1 }),
          n = PS >> m;
        for (let f = 0; f < 6; f++) {
          const b = buf(d, new Float32Array([f, n, (2.4 / n) * 1.3, 20]), GPUBufferUsage.UNIFORM);
          tmpBufs.push(b);
          const bg = d.createBindGroup({
            layout: pB.getBindGroupLayout(0),
            entries: [src, lin, { buffer: b }].map((resource, binding) => ({ binding, resource })),
          });
          const p = e.beginRenderPass({
            colorAttachments: [
              {
                view: tmpCube.createView({
                  dimension: '2d',
                  baseArrayLayer: f,
                  arrayLayerCount: 1,
                  baseMipLevel: m,
                  mipLevelCount: 1,
                }),
                loadOp: 'clear',
                storeOp: 'store',
              },
            ],
          });
          p.setPipeline(pB);
          p.setBindGroup(0, bg);
          p.draw(3);
          p.end();
        }
      }
      for (let m = 0; m < PM; m++)
        e.copyTextureToTexture(
          { texture: tmpCube, mipLevel: m },
          { texture: envT, mipLevel: m, origin: [0, 0, i * 6] },
          [PS >> m, PS >> m, 6],
        );
    }
    d.queue.submit([e.finish()]);
    d.queue.onSubmittedWorkDone().then(() => {
      tmpStrip.destroy();
      tmpCube.destroy();
      tmpBufs.forEach((b) => b.destroy());
    });
  }
  const wD = wideR.D;
  let cfg = st.lightCfg ? st.lightCfg(st.data.H) : {};
  const lk0 = st.user.lamps ?? (cfg.look && cfg.look.lamps) ?? 1;
  if (lk0 !== 1) cfg = RL.join({ lamps: { lane: lk0 } }, cfg);
  const C = RL.resolve(st.data.H, cfg);
  const Hd = {
    ...st.data.H,
    live0: st.data.H.live,
    extra0: st.data.H.extra,
    live: C.live.map((l) => l && { ...l }),
    extra: C.extra,
    look: { ...(st.data.H.look || {}), ...C.look },
  };
  Object.assign(st.look, LOOK, Hd.look || {}, S.opts && S.opts.quality === 'live' ? LIVE : {}, C.look, st.user);
  const U = new Float32Array(USZ),
    ub = buf(d, U, GPUBufferUsage.UNIFORM);
  const sc = {
    H: Hd,
    C,
    wH: wD.H,
    vb: buf(d, wD.U),
    cb: buf(d, wD.C),
    ib: buf(d, wD.I, GPUBufferUsage.INDEX),
    probes: (Hd.probes || []).slice(0, NPROBE),
  };
  const g0 = d.createBindGroup({
    layout: L0,
    entries: [
      { binding: 0, resource: { buffer: ub } },
      { binding: 1, resource: { buffer: sc.vb } },
    ],
  });
  const gC = d.createBindGroup({
    layout: L0,
    entries: [
      { binding: 0, resource: { buffer: ub } },
      { binding: 1, resource: { buffer: sc.cb } },
    ],
  });
  const gCutP =
    cutTex && pCP
      ? d.createBindGroup({
          layout: LCutP,
          entries: [
            { binding: 0, resource: cutTex.createView({ dimension: '2d-array' }) },
            { binding: 1, resource: rep },
          ],
        })
      : null;
  const K = () => st.look;
  function fireAt(t) {
    const k = K(),
      B = sc.H.burner,
      R = S.lightRig;
    if (R && typeof R.fire === 'function') {
      try {
        const F = R.fire(t);
        const f = Array.isArray(F) ? F : F ? [F] : [];
        if (f.length) {
          const I = [0, 0, 0],
            p = [0, 0, 0];
          let w = 0;
          for (const q of f) {
            const l = lum(q.I) + 1e-6;
            w += l;
            for (let c = 0; c < 3; c++) {
              I[c] += q.I[c];
              p[c] += q.pos[c] * l;
            }
          }
          const ft = v3(k.fireTint ?? 1),
            fo = k.fireOff || [0, 0, 0];
          return {
            pos: p.map((x, c) => x / w + fo[c]),
            r: Math.max(0.15, f[0].r || 0.2),
            I: I.map((x, c) => x * (k.fireShared ?? 1) * ft[c]),
            reach: k.fireReach || 3,
          };
        }
      } catch (e) {}
    }
    const fire = S.kitchen && S.kitchen.fire;
    if (!fire) return null;
    const lv = Math.min(1.2, fire.level ? fire.level(t) : fire.power(t)),
      fl = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 9.1);
    const c = fire.centroid ? fire.centroid(t) : [B[0], B[1] + 0.3, B[2]];
    const I = (k.fireIdle * fl + lv * 5) * k.fire,
      col = [1.9, 0.78, 0.24];
    return {
      pos: [B[0] + (c[0] - B[0]) * 0.5, Math.max(B[1] + 0.3, Math.min(c[1], B[1] + 0.6)), B[2] + (c[2] - B[2]) * 0.5],
      r: 0.2,
      I: col.map((x) => x * I),
      reach: k.fireReach || 2.6,
    };
  }
  function lens() {
    const KI = S.kitchen,
      KO = KI && KI.O,
      k = K().lens ?? 1;
    if (!KO || typeof KO.aperture !== 'number' || (KI.user && KI.user.aperture !== undefined)) return;
    if (st.ap0 === undefined) {
      if (k === 1) return;
      st.ap0 = KO.aperture;
    }
    if (KO.aperture === st.ap0 || KO.aperture === st.ap1) {
      st.ap1 = KO.aperture = st.ap0 * k;
    }
  }
  const lk = K();
  if (host.look) {
    st.fog0 ||= { fog: host.look.fog, fogGain: host.look.fogGain };
    host.look.fog = st.fog0.fog * lk.hostFog;
    host.look.fogGain = st.fog0.fogGain * Math.sqrt(lk.hostFog);
  }
  lens();
  st.scene = Hd;
  st.fireAt = fireAt;
  st.envT = envT;
  st.envInfo = { size: PS, mips: PM, format: HDR, probes: () => sc.probes, refresh: () => {} };
  if (st.onScene) st.onScene(Hd);
  st.data = null;
  let W = 0,
    H = 0,
    RT = null;
  function visible(cam) {
    const b = basis(cam),
      th = Math.tan(cam.fovY / 2),
      asp = W / H,
      tx = th * asp,
      kx = Math.hypot(1, tx),
      ky = Math.hypot(1, th),
      E = cam.position;
    const sh = cam.shift ? Math.max(Math.abs(cam.shift[0]), Math.abs(cam.shift[1])) : 0;
    return sc.H.chunks.filter((c) => {
      const cx = (c.o[0] + c.hi[0]) / 2 - E[0],
        cy = (c.o[1] + c.hi[1]) / 2 - E[1],
        cz = (c.o[2] + c.hi[2]) / 2 - E[2];
      const r =
        0.5 * Math.hypot(c.hi[0] - c.o[0], c.hi[1] - c.o[1], c.hi[2] - c.o[2]) + 0.1 + sh * 10 + (sc.C.pad || 0);
      const z = cx * b.f[0] + cy * b.f[1] + cz * b.f[2];
      if (z < -r) return false;
      const x = cx * b.r[0] + cy * b.r[1] + cz * b.r[2];
      if ((Math.abs(x) - z * tx) / kx > r) return false;
      const y = cx * b.u[0] + cy * b.u[1] + cz * b.u[2];
      return (Math.abs(y) - z * th) / ky <= r;
    });
  }
  st.plates = {
    hasShotDepth: (name) => !!(sc.wH.shots && (sc.wH.shots[name] || (sc.wH.union && sc.wH.union.includes(name)))),
    depth(e, t, cam, F, shotName) {
      lens();
      const nm = shotName || st._curPlateShot || 'wide';
      const sm = sc.wH.shots && (sc.wH.shots[nm] || sc.wH.shots.wide);
      if (!sm) return false;
      const vp = F.vp || viewProj(cam, W / H);
      U.fill(0);
      U.set(vp, 0);
      U.set([...cam.position, t, W, H, 0, 1], 16);
      U[OFF.k + 4] = 0;
      U.set([0.6, 0.1, 0.8, 0], OFF.k + 20);
      d.queue.writeBuffer(ub, 0, U);
      const { i0, nz, ncs, ncp } = sm;
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: F.depth || RT.dep,
          depthLoadOp: 'clear',
          depthClearValue: 0,
          depthStoreOp: 'store',
        },
      });
      p.setIndexBuffer(sc.ib, 'uint32');
      p.setBindGroup(0, g0);
      if (nz) {
        p.setPipeline(pZ);
        p.drawIndexed(nz, 1, i0);
      }
      p.setBindGroup(0, gC);
      if (ncs) {
        p.setPipeline(pCS);
        p.drawIndexed(ncs, 1, i0 + nz);
      }
      if (ncp && pCP && gCutP) {
        p.setPipeline(pCP);
        p.setBindGroup(1, gCutP);
        p.drawIndexed(ncp, 1, i0 + nz + ncs);
      }
      p.end();
      return true;
    },
  };
  let fullPass = null,
    fullProm = null;
  st.needsFullLive = () => !fullPass;
  st.ensureFullLive = async () => {
    if (fullPass) return fullPass;
    if (fullProm) return fullProm;
    fullProm = (async () => {
      const ew = __sh.call('entry', d);
      const sceneP = loadScene(st.user.scene || 'scene');
      const ahead = startAhead(d, S, own);
      st.ahead = ahead;
      const fullData = await mended(await sceneP);
      ahead.again = { D: fullData, load: async () => mended(await loadScene(st.user.scene || 'scene')) };
      st.data = fullData;
      if (st.__reapplyLight) {
        st.scene = fullData.H;
        st.__reapplyLight();
      }
      if (S.__deferLod && S.__deferLod.length) {
        for (const fn of S.__deferLod) await fn();
        S.__deferLod.length = 0;
      }
      st.fastBoot = false;
      let fp;
      try {
        fp = await makePass(host, st);
      } finally {
        if (ew) ew();
      }
      if (W > 0 && H > 0 && RT) fp.resize(W, H, RT);
      fullPass = fp;
      return fp;
    })();
    return fullProm;
  };
  return {
    name: 'stall2',
    order: -5,
    studio: false,
    info: () => (fullPass ? fullPass.info() : { nv: sc.H.nv, tris: sc.H.ni / 3, casterTris: 0 }),
    resize(w, h, rt) {
      W = w;
      H = h;
      RT = rt;
      if (fullPass) fullPass.resize(w, h, rt);
    },
    opaque(e, t, cam, F) {
      if (fullPass) return fullPass.opaque(e, t, cam, F);
      if (!fullProm) st.ensureFullLive().catch((err) => console.error('stall2 fullLive:', err));
      e.beginRenderPass({
        colorAttachments: [{ view: F.color || RT.col, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        depthStencilAttachment: {
          view: F.depth || RT.dep,
          depthLoadOp: 'clear',
          depthClearValue: 0,
          depthStoreOp: 'store',
        },
      }).end();
    },
    dispose() {
      if (st.__sv) st.__sv.dispose();
      if (fullPass && fullPass.dispose) fullPass.dispose();
      try {
        sc.vb.destroy();
        sc.cb.destroy();
        sc.ib.destroy();
        ub.destroy();
        envT.destroy();
        if (cutTex) cutTex.destroy();
      } catch {}
    },
  };
}

async function mended(raw) {
  try {
    const { mend } = await import('./mend.js');
    return mend(raw);
  } catch {
    return raw;
  }
}

function parking() {
  const L = [];
  let busy = null;
  return {
    add(D, load) {
      L.push({ D, load, out: false });
    },
    park() {
      for (const q of L) {
        q.D.U = q.D.F = q.D.I = q.D.tail = null;
        q.out = true;
      }
    },
    any: () => L.some((q) => q.out),
    back: () =>
      (busy ||= Promise.all(
        L.filter((q) => q.out).map(async (q) => {
          const N = await q.load();
          if (!N || N.nv !== q.D.nv || N.ni !== q.D.ni || (N.mended || 0) !== (q.D.mended || 0))
            throw new Error('stall2: scene data changed');
          Object.assign(q.D, { U: N.U, F: N.F, I: N.I, tail: N.tail });
          q.out = false;
        }),
      ).finally(() => {
        busy = null;
      })),
  };
}

function startAhead(d, S, own) {
  const quiet = (p) => {
    p.catch(() => {});
    return p;
  };
  const surf = quiet(SURFSET.open()),
    tex = quiet(surf.then((s) => s.makeTextures(d)));
  const bins = new Map(),
    get = (url) => {
      const k = String(url);
      if (!bins.has(k)) bins.set(k, quiet(loadBin(url)));
    };
  for (const n of own) get(new URL(`./${n}.bin`, import.meta.url));
  const P = S.stall2Props;
  if (P && P.url && P.fetchAhead) {
    get(P.url);
    P.fetchAhead();
  }
  return {
    surf,
    tex,
    take: (url) => {
      const k = String(url),
        p = bins.get(k);
      bins.delete(k);
      return p;
    },
  };
}

export async function makePass(host, st) {
  if (st.fastBoot) return makeFastPass(host, st);
  const d = host.d,
    S = host.S;
  const own =
    st.user.skin === 0
      ? []
      : []
          .concat(st.user.skin || st.data.H.skins || [])
          .map((n) => ({ url: new URL(`./${n}.bin`, import.meta.url), bare: false }));
  const ahead = st.ahead || null;
  if (ahead) delete st.ahead;
  const xp = Promise.all(
    [...own, S.stall2Props].filter(Boolean).map((p) =>
      PR.loadProps(p, ahead && p.url ? ahead.take(p.url) : null).catch((e) => {
        console.error('stall2 props: ' + e.message);
        return null;
      }),
    ),
  );
  if (ahead) {
    const L = globalThis.__lodstall;
    if (L && L.on && L.ahead)
      try {
        L.ahead(d);
      } catch (e) {}
  }
  const xs = await xp;
  const F0 =
    own.length &&
    st.user.fold !== 0 &&
    xs[0] &&
    xs[0].D &&
    foldable(xs[0].wgsl) &&
    xs[0].D.H.chunks.every((c) => c.kind === 0)
      ? xs[0]
      : null;
  const spdT = spdTrim(S, st, F0);
  SHADE.arm(S, st);
  const early = new Map();
  if (ahead) {
    const quiet = (p) => {
      p.catch(() => {});
      return p;
    };
    for (const x of xs)
      if (x && x.D && (!x.P.textures || x.P.fetchAhead))
        early.set(x, { tex: quiet((async () => PR.textures(d, x))()) });
    ahead.extra = (extra) => {
      for (const [x, e] of early) if (x !== F0) e.pipe = quiet((async () => extra(x.wgsl, spdT && spdT.pack(x)))());
    };
    if (__sh.SH.on && __sh.SH.hooks.setAhead) ahead.pipes = (G) => __sh.call('setAhead', { d, G });
  }
  {
    const FN = FINE.arm(S, st);
    if (FN) FN.skin = F0;
    globalThis.__fine.cur = FN;
  }
  const G = await FINE.guard(() => makeShared(d, F0 && F0.wgsl, spdT, ahead));
  const XS = [];
  let X = null;
  for (const x of xs) {
    if (!x) continue;
    if (x === F0) {
      x.slot = XS.length;
      x.fold = true;
      x.tex = await (early.has(x) ? early.get(x).tex : PR.textures(d, x));
      XS.push(x);
      continue;
    }
    try {
      x.slot = XS.length;
      if (x.D)
        [x.pipe, x.tex] = await Promise.all(
          early.has(x)
            ? [early.get(x).pipe, early.get(x).tex]
            : [G.extra(x.wgsl, spdT && spdT.pack(x)), PR.textures(d, x)],
        );
      x.maps = PR.maps(d, x, st.data, NMAP);
      XS.push(x);
      if (x.maps) X = x;
    } catch (e) {
      console.error('stall2 props: ' + (e.stack || e));
    }
  }
  st.packs = XS;
  st.fireVol = X && X.maps ? X.maps.fireVol : null;
  const z8 = PR.blank(d),
    z16 = PR.blank(d, null, 'rgba16float'),
    XT = [X?.maps?.A || z16, X?.maps?.B || z8, z8, z8];
  const grp = (layout, res) =>
    (globalThis.__optics && globalThis.__optics.grp ? ((res = globalThis.__optics.grp(layout, res, G)), 0) : 0) ||
    (globalThis.__gi && layout === G.L1
      ? d.createBindGroup({ layout, entries: globalThis.__gi.group('stall', res) })
      : d.createBindGroup({
          layout,
          entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        }));
  const U = new Float32Array(USZ),
    ub = buf(d, U, GPUBufferUsage.UNIFORM),
    rb = buf(d, U, GPUBufferUsage.UNIFORM);
  const SM = 1024,
    shT = d.createTexture({ size: [SM, SM], format: 'depth32float', usage: 20 }),
    shV = shT.createView(),
    shB = buf(d, new Float32Array(16), GPUBufferUsage.UNIFORM);
  const casters = (host.A?.parts || []).filter((p) => p.a.name === 'wok');
  const cIdx = casters.length ? thin(host.A, casters, 0.02) : new Uint32Array(0);
  st.casterTris = cIdx.length / 3;
  const cB = cIdx.length ? buf(d, cIdx, GPUBufferUsage.INDEX) : null,
    gK = cB ? grp(G.LC, [shB, host.ad]) : null;
  const dummy = d.createTexture({ size: [1, 1], format: HDR, usage: 4 }).createView();
  const PS = 256,
    PM = 7;
  const envT = d.createTexture({ size: [PS, PS, 6 * NPROBE], mipLevelCount: PM, format: HDR, usage: 4 | 16 | 2 | 1 });
  const envV = envT.createView({ dimension: 'cube-array' });
  const tmpT = d.createTexture({ size: [PS, PS, 6], mipLevelCount: PM, format: HDR, usage: 4 | 16 | 1 | 2 });
  const pDep = d.createTexture({ size: [PS, PS], format: 'depth32float', usage: 16 }).createView();
  let sc = null,
    W = 0,
    H = 0,
    RT = null,
    RF = null;
  let __ld = null;
  let parked = null,
    dropMerged = null,
    built = false;
  const K = () => st.look;
  function fill(U, vp, eye, t, w, h, F, mode) {
    const k = K(),
      Hd = sc.H;
    U.fill(0);
    U.set(vp, 0);
    U.set([...eye, t, w, h, F ? F.sample : 0, F ? F.samples : 1], 16);
    const gain = S.lightRig && typeof S.lightRig.gain === 'number' && k.followGain !== 0 ? S.lightRig.gain : 1;
    const B = Hd.burner;
    U.set(
      [
        k.gain,
        k.baked * gain,
        mode === 1 && !sc.probed ? 0 : k.env,
        mode === 1 ? k.emit * (k.probeEmit ?? 0.35) : k.emit,
        mode ? 0 : k.sway,
        k.debug,
        F && F.samples > 1 ? k.saa / Math.sqrt(F.samples) : k.saa,
        k.fireCap,
        ...B,
        k.print,
        k.haze,
        k.hazeFrom,
        mode,
        mode === 1 && !sc.probed ? 0 : sc.probes.length,
        ...k.hazeCol,
        mode === 0 && RF && k.refl ? 1 : 0,
        0.6,
        0.1,
        0.8,
        k.aoDirect,
        k.wear,
        k.grime,
        k.soot,
        k.wet,
        k.extra,
        k.reflK,
        k.soft,
        k.sat,
      ],
      OFF.k,
    );
    U.set(sc.shM, OFF.sh);
    U.set(
      [
        k.relief,
        F && F.samples > 1 ? k.mip * 0.8 : k.mip,
        k.glass,
        mode ? 0 : k.glint,
        k.bounceSat,
        k.aoK,
        k.grimeLoose,
        k.gloss,
      ],
      OFF.k8,
    );
    U.set([0, k.fireBounce, +k.puddles || 0, 1], OFF.k10);
    const C = sc.C,
      nz = Math.min(NZONE, C.zones.length),
      na = Math.min(NADD, C.adds.length);
    U.set(
      [
        X && X.maps ? X.maps.L.length : 0,
        nz,
        na,
        C.any && sc.side ? 1 : 0,
        ...v3(k.bakedTint),
        k.bakedContrast,
        ...v3(k.fill),
        k.fireFloor,
        k.fireSpread,
        mode ? 0 : k.fireAir,
        k.bakedPivot,
        0,
        Math.floor(sc.side / 65536),
        sc.side % 65536,
        sc.nside,
        k.lamps ?? 1,
        ...v3(k.envTint),
        0,
      ],
      OFF.k11,
    );
    for (let i = 0; i < nz; i++) {
      const z = C.zones[i];
      U.set([...z.c, z.soft, ...z.ext, z.shape, ...z.col, z.fire, z.live, z.emit, z.fill, z.baked], OFF.zone + i * 16);
    }
    C.grp.forEach((g, i) => U.set([...g, 0], OFF.grp + i * 4));
    for (let i = 0; i < na; i++) {
      const l = C.adds[i];
      putLight(U, OFF.add + i * 20, l, k.live * gain * (l.anim ? l.anim(t) : 1));
    }
    if (X && X.maps) {
      X.maps.L.forEach((M, i) => U.set([...M.c, M.yaw, M.hw, M.hd, i, 0], OFF.maps + i * 8));
    }
    for (let i = 0; i < 3; i++) {
      const l = Hd.live[i];
      putLight(U, OFF.L + i * 20, l, k.live * gain * (l && l.anim ? l.anim(t) : 1) * ((k.lg && k.lg[i]) ?? 1));
    }
    if (mode !== 1) putLight(U, OFF.L + 60, fireAt(t), k.spill ?? 1);
    (Hd.extra || []).slice(0, NEXTRA).forEach((l, i) => putLight(U, OFF.X + i * 20, l, k.live * gain));
    sc.probes.forEach((p, i) => U.set([...p.pos, p.r, ...p.lo, 0, ...p.hi, 0], OFF.pr + i * 12));
    const D = S.kitchen && S.kitchen.drive;
    if (mode === 0 && D) {
      const M = D.wok(t);
      U.set(
        [
          M[3] + M[1] * 0.07,
          M[7] + M[5] * 0.07,
          M[11] + M[9] * 0.07,
          0.16,
          M[3] + M[1] * 0.08,
          M[7] + M[5] * 0.08,
          M[11] + M[9] * 0.08,
          0,
        ],
        OFF.caps,
      );
    }
  }
  function fireAt(t) {
    const k = K(),
      B = sc.H.burner,
      R = S.lightRig;
    if (R && typeof R.fire === 'function') {
      try {
        const F = R.fire(t);
        const f = Array.isArray(F) ? F : F ? [F] : [];
        if (f.length) {
          const I = [0, 0, 0],
            p = [0, 0, 0];
          let w = 0;
          for (const q of f) {
            const l = lum(q.I) + 1e-6;
            w += l;
            for (let c = 0; c < 3; c++) {
              I[c] += q.I[c];
              p[c] += q.pos[c] * l;
            }
          }
          const ft = v3(k.fireTint ?? 1),
            fo = k.fireOff || [0, 0, 0];
          return {
            pos: p.map((x, c) => x / w + fo[c]),
            r: Math.max(0.15, f[0].r || 0.2),
            I: I.map((x, c) => x * (k.fireShared ?? 1) * ft[c]),
            reach: k.fireReach || 3,
          };
        }
      } catch (e) {}
    }
    const fire = S.kitchen && S.kitchen.fire;
    if (!fire) return null;
    const lv = Math.min(1.2, fire.level ? fire.level(t) : fire.power(t)),
      fl = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 9.1);
    const c = fire.centroid ? fire.centroid(t) : [B[0], B[1] + 0.3, B[2]];
    const I = (k.fireIdle * fl + lv * 5) * k.fire,
      col = [1.9, 0.78, 0.24];
    return {
      pos: [B[0] + (c[0] - B[0]) * 0.5, Math.max(B[1] + 0.3, Math.min(c[1], B[1] + 0.6)), B[2] + (c[2] - B[2]) * 0.5],
      r: 0.2,
      I: col.map((x) => x * I),
      reach: k.fireReach || 2.6,
    };
  }
  const g1 = (refl, x) =>
    grp(G.L1, [
      G.A,
      G.B,
      G.M,
      G.atlas,
      G.rep,
      G.aniso,
      envV,
      shV,
      G.cmp,
      refl,
      ...(x ? [XT[0], XT[1], x.tex.C, x.tex.D] : F0 ? [XT[0], XT[1], F0.tex.C, F0.tex.D] : XT),
    ]);
  for (const x of XS) if (x.tex && !x.fold) x.gP = x.g1 = g1(dummy, x);
  function drawAll(p, list, pipe, cutPipe, skipGround) {
    p.setIndexBuffer(sc.ib, 'uint32');
    p.setPipeline(pipe);
    let s0 = 0,
      n0 = 0;
    const flush = () => {
      if (n0) p.drawIndexed(n0, 1, s0);
      n0 = 0;
    };
    for (const c of list) {
      if (c.kind === 1 || c.kind > 2 || (skipGround && c.kind === 2)) continue;
      if (n0 && c.i0 === s0 + n0) n0 += c.ni;
      else {
        flush();
        s0 = c.i0;
        n0 = c.ni;
      }
    }
    flush();
    if (cutPipe) {
      let on = false;
      for (const c of list)
        if (c.kind === 1) {
          if (!on) {
            p.setPipeline(cutPipe);
            on = true;
          }
          p.drawIndexed(c.ni, 1, c.i0);
        }
    }
    for (const x of XS) {
      if (!x.pipe) continue;
      const k0 = 3 + 2 * x.slot,
        pp = pipe === G.pZ ? G.pZ : pipe === G.pS ? x.pipe.pS : x.pipe.pS1,
        bg = pipe === G.pS ? x.g1 : x.gP;
      let on = false;
      for (const c of list)
        if (c.kind === k0) {
          if (!on) {
            p.setPipeline(pp);
            if (pipe !== G.pZ) p.setBindGroup(1, bg);
            on = true;
          }
          p.drawIndexed(c.ni, 1, c.i0);
        }
      if (cutPipe) {
        on = false;
        for (const c of list)
          if (c.kind === k0 + 1) {
            if (!on) {
              p.setPipeline(x.pipe.pC);
              p.setBindGroup(1, bg);
              on = true;
            }
            p.drawIndexed(c.ni, 1, c.i0);
          }
      }
      if (__ld) __ld.inDraw(p, pipe, cutPipe, skipGround);
    }
  }
  function aim(C) {
    const Hd = sc.H;
    sc.C = C;
    Hd.live = C.live.map((l) => l && { ...l });
    Hd.extra = C.extra;
    const key = Hd.live[0];
    const tgt = [-1.6, 0.9, -3.55];
    if (key) {
      const dv = sub(tgt, key.pos),
        dist = Math.hypot(...dv);
      sc.shM = lookM(key.pos, norm(dv), Math.min(2.4, 2 * Math.atan(1.3 / dist)), 0.2, dist + 4);
      key.shadow = K().shadow && cB ? 1 : -1;
    } else sc.shM = new Float32Array(16);
    if (Hd.live[1]) Hd.live[1].shadow = -1;
    d.queue.writeBuffer(shB, 0, sc.shM);
  }
  function probe() {
    const Hd = sc.H;
    sc.probed = false;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < sc.probes.length; i++) {
        const P = sc.probes[i],
          e = d.createCommandEncoder(),
          tmp = [];
        for (let f = 0; f < 6; f++) {
          fill(U, faceM(P.pos, f), P.pos, 0, PS, PS, null, 1);
          const b = buf(d, U, GPUBufferUsage.UNIFORM);
          tmp.push(b);
          const p = e.beginRenderPass({
            colorAttachments: [
              {
                view: tmpT.createView({ dimension: '2d', baseArrayLayer: f, arrayLayerCount: 1, mipLevelCount: 1 }),
                loadOp: 'clear',
                storeOp: 'store',
                clearValue: [...K().hazeCol, 1],
              },
            ],
            depthStencilAttachment: { view: pDep, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
          });
          p.setBindGroup(0, grp(G.L0, [b, sc.vb]));
          p.setBindGroup(1, sc.gP);
          drawAll(
            p,
            Hd.chunks.filter((c) => !c.far || P.far),
            G.pS1,
            null,
          );
          p.end();
        }
        for (let m = 1; m < PM; m++) {
          const src = tmpT.createView({ dimension: 'cube', baseMipLevel: m - 1, mipLevelCount: 1 }),
            n = PS >> m;
          for (let f = 0; f < 6; f++) {
            const b = buf(d, new Float32Array([f, n, (2.4 / n) * 1.3, 20]), GPUBufferUsage.UNIFORM);
            tmp.push(b);
            const bg = d.createBindGroup({
              layout: G.pB.getBindGroupLayout(0),
              entries: [src, G.lin, { buffer: b }].map((resource, binding) => ({ binding, resource })),
            });
            const p = e.beginRenderPass({
              colorAttachments: [
                {
                  view: tmpT.createView({
                    dimension: '2d',
                    baseArrayLayer: f,
                    arrayLayerCount: 1,
                    baseMipLevel: m,
                    mipLevelCount: 1,
                  }),
                  loadOp: 'clear',
                  storeOp: 'store',
                },
              ],
            });
            p.setPipeline(G.pB);
            p.setBindGroup(0, bg);
            p.draw(3);
            p.end();
          }
        }
        for (let m = 0; m < PM; m++)
          e.copyTextureToTexture(
            { texture: tmpT, mipLevel: m },
            { texture: envT, mipLevel: m, origin: [0, 0, i * 6] },
            [PS >> m, PS >> m, 6],
          );
        d.queue.submit([e.finish()]);
        d.queue.onSubmittedWorkDone().then(() => tmp.forEach((b) => b.destroy()));
        if (i === sc.probes.length - 1) sc.probed = true;
      }
  }
  const refresh = () => {
    const M = S.lightRig && S.lightRig.mirror;
    if (M && M.refresh) M.refresh();
  };
  st.relight = async (cfg) => {
    st.over = cfg;
    await setScene(st.src);
    if (S.lightRig && typeof S.lightRig.level === 'function') S.lightRig.level(0);
    return sc.C;
  };
  st.fireAt = (t) => fireAt(t);
  let __shS = null,
    __shD = null;
  async function setScene(D) {
    if (parked && parked.any()) await parked.back();
    if (spdT && sc) await spdT.check(D, G);
    if (sc) {
      sc.vb.destroy();
      sc.ib.destroy();
    }
    st.src = D;
    if (S.gi && S.gi.scene) D = S.gi.scene(D);
    const src0 = D;
    let cfg = st.lightCfg ? st.lightCfg(D.H) : {};
    const lk0 = st.user.lamps ?? (cfg.look && cfg.look.lamps) ?? 1;
    if (lk0 !== 1) cfg = RL.join({ lamps: { lane: lk0 } }, cfg);
    const C = RL.resolve(D.H, cfg);
    if (C.moves.length) {
      const U2 = D.U.slice();
      D = { ...D, U: U2, F: new Float32Array(U2.buffer) };
      RL.fixtures(D, C, MAT.emit);
    }
    const side =
      D.H.side && D.tail
        ? new Uint32Array(
            D.tail.buffer.slice(D.tail.byteOffset + D.H.side.at, D.tail.byteOffset + D.H.side.at + D.H.side.n * 8),
          )
        : null;
    for (const x of XS) {
      D = PR.merge(D, x);
      if (x.P === S.stall2Props) st.removed = x.removed;
    }
    if (globalThis.__optics && globalThis.__optics.scene) {
      try {
        globalThis.__optics.scene(d, D, { C });
      } catch (e) {
        console.warn('optics: ' + (e.stack || e));
      }
      for (const x of XS)
        if (x.tex && !x.fold) {
          x.gP = g1(dummy, x);
          x.g1 = RF ? g1(RF.all, x) : x.gP;
        }
    }
    const Hd = { ...D.H, live0: D.H.live, extra0: D.H.extra, look: { ...(D.H.look || {}), ...C.look } };
    Object.assign(st.look, LOOK, Hd.look || {}, S.opts && S.opts.quality === 'live' ? LIVE : {}, C.look, st.user);
    if (globalThis.__fine.cur) FINE.tag(globalThis.__fine.cur, D);
    let words = D.U,
      at = 0;
    if (side) {
      at = D.nv * 14;
      words = new Uint32Array(at + side.length);
      words.set(D.U.subarray(0, at));
      words.set(side, at);
    }
    if (__sh.SH.on && __sh.SH.hooks.set) __shD = D;
    sc = {
      H: Hd,
      C,
      side: at,
      nside: side ? D.H.side.n : 0,
      vb: buf(d, words),
      ib: buf(d, D.I, GPUBufferUsage.INDEX),
      probes: (Hd.probes || []).slice(0, NPROBE),
      probed: false,
    };
    if (!__shS && !st.__sv && st.ensureFullLive) {
      const l0 = Hd.live,
        x0 = Hd.extra;
      aim(C);
      SHADE.begin({ d, S, host, st, G, U, OFF, XS, fill, scene: () => sc });
      Hd.live = l0;
      Hd.extra = x0;
    }
    if (__ld) {
      __ld.dispose();
      __ld = null;
    }
    if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.make) {
      try {
        __ld = await globalThis.__lodstall.make({
          d,
          S,
          host,
          st,
          G,
          D,
          sc,
          side,
          XS,
          F0,
          ub,
          rb,
          U,
          g1,
          grp,
          dummy,
          rf: () => RF,
          size: () => [W, H],
          rt: () => RT,
          visible: (c, m) => visible(c, m),
        });
      } catch (e) {
        __ld = null;
        console.error('lodstall: ' + (e.stack || e));
      }
    }
    aim(C);
    sc.g0 = grp(G.L0, [ub, sc.vb]);
    sc.gR = grp(G.L0, [rb, sc.vb]);
    sc.gP = g1(dummy);
    sc.g1 = RF ? g1(RF.all) : sc.gP;
    probe();
    refresh();
    if (parked && parked.known && D !== src0 && (!__ld || __ld.dropsMesh)) {
      const M = D;
      dropMerged = () => {
        if (M.U !== src0.U) M.U = M.F = null;
        if (M.I !== src0.I) M.I = null;
        M.tail = null;
      };
    }
    const lk = K();
    if (host.look) {
      st.fog0 ||= { fog: host.look.fog, fogGain: host.look.fogGain };
      host.look.fog = st.fog0.fog * lk.hostFog;
      host.look.fogGain = st.fog0.fogGain * Math.sqrt(lk.hostFog);
    }
    lens();
    st.scene = Hd;
    if (__shS) {
      __shS.scene(__shD, sc);
      __shD = null;
    }
    if (st.onScene) st.onScene(Hd);
    if (built && dropMerged) {
      dropMerged();
      dropMerged = null;
    }
  }
  function lens() {
    const KI = S.kitchen,
      KO = KI && KI.O,
      k = K().lens ?? 1;
    if (!KO || typeof KO.aperture !== 'number' || (KI.user && KI.user.aperture !== undefined)) return;
    if (st.ap0 === undefined) {
      if (k === 1) return;
      st.ap0 = KO.aperture;
    }
    if (KO.aperture === st.ap0 || KO.aperture === st.ap1) {
      st.ap1 = KO.aperture = st.ap0 * k;
    }
  }
  st.setScene = setScene;
  st.envT = envT;
  st.envInfo = {
    size: PS,
    mips: PM,
    format: HDR,
    probes: () => sc.probes,
    refresh: () => {
      probe();
      refresh();
    },
  };
  if (S.gi)
    S.gi.stallCtx = {
      d,
      G,
      U,
      ub,
      g1,
      grp,
      envT,
      sc: () => sc,
      rf: () => RF,
      size: () => [W, H],
      rt: () => RT,
      drawAll,
      visible: (c, m) => visible(c, m),
      XS,
    };
  if (ahead && ahead.again && ahead.again.D === st.data && !st.user.props) {
    parked = parking();
    parked.add(st.data, ahead.again.load);
    const L = globalThis.__lodstall,
      known =
        !L ||
        (L.packs || []).every(
          (q) =>
            (q.name === 'props' && globalThis.__lodprops && q.attach === globalThis.__lodprops.attach) ||
            (q.name === 'produce' && globalThis.__denseProduce && q.attach === globalThis.__denseProduce.attach),
        );
    parked.known = known;
    if (known) for (const x of XS) if (x.D && x.P.url) parked.add(x.D, async () => (await PR.loadProps(x.P)).D);
  }
  await setScene(st.data);
  __shS =
    __sh.SH.on && __shD
      ? (await __sh.call('set', { d, G, U, st, D: __shD, draw: drawAll, scene: () => sc })) || null
      : null;
  __shD = null;
  st.data = null;
  built = true;
  if (dropMerged) {
    dropMerged();
    dropMerged = null;
  }
  if (parked) parked.park();
  await SHADE.make({ d, S, host, st, G, U, OFF, XS, fill, scene: () => sc, set: () => __shS });
  function visible(cam, mirror) {
    if (mirror && __ld && __ld.rlist) return __ld.rlist;
    const b = basis(cam),
      th = Math.tan(cam.fovY / 2),
      asp = W / H,
      tx = th * asp,
      kx = Math.hypot(1, tx),
      ky = Math.hypot(1, th),
      E = cam.position;
    const sh = cam.shift ? Math.max(Math.abs(cam.shift[0]), Math.abs(cam.shift[1])) : 0;
    return sc.H.chunks.filter((c) => {
      const cx = (c.o[0] + c.hi[0]) / 2 - E[0],
        cy0 = (c.o[1] + c.hi[1]) / 2,
        cy = (mirror ? -cy0 : cy0) - E[1],
        cz = (c.o[2] + c.hi[2]) / 2 - E[2];
      const r =
        0.5 * Math.hypot(c.hi[0] - c.o[0], c.hi[1] - c.o[1], c.hi[2] - c.o[2]) + 0.1 + sh * 10 + (sc.C.pad || 0);
      const z = cx * b.f[0] + cy * b.f[1] + cz * b.f[2];
      if (z < -r) return false;
      const x = cx * b.r[0] + cy * b.r[1] + cz * b.r[2];
      if ((Math.abs(x) - z * tx) / kx > r) return false;
      const y = cx * b.u[0] + cy * b.u[1] + cz * b.u[2];
      return (Math.abs(y) - z * th) / ky <= r;
    });
  }
  return {
    name: 'stall2',
    order: -5,
    studio: false,
    info: () => ({ nv: sc.H.nv, tris: sc.H.ni / 3, casterTris: st.casterTris }),
    resize(w, h, rt) {
      W = w;
      H = h;
      RT = rt;
      if (RF) {
        RF.t.destroy();
        RF.dt.destroy();
      }
      const dv = K().reflDiv || 1,
        rw = Math.max(16, w >> dv),
        rh = Math.max(16, h >> dv),
        t = d.createTexture({ size: [rw, rh], mipLevelCount: 6, format: HDR, usage: 20 }),
        dt = d.createTexture({ size: [rw, rh], format: 'depth32float', usage: 16 });
      const mv = [...Array(6)].map((_, i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 }));
      RF = {
        t,
        dt,
        rw,
        rh,
        mv,
        dep: dt.createView(),
        all: t.createView(),
        g: mv.slice(0, 5).map((v) =>
          d.createBindGroup({
            layout: G.pDown.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: v },
              { binding: 1, resource: G.lin },
            ],
          }),
        ),
      };
      if (sc) sc.g1 = g1(RF.all);
      for (const x of XS) if (x.tex) x.g1 = g1(RF.all, x);
    },
    opaque(e, t, cam, F) {
      if (!sc || F.solo) return;
      lens();
      const k = K(),
        list = __ld ? __ld.frame(e, t, cam, F, visible(cam, false), W, H) : visible(cam, false);
      if (cB && k.shadow && sc.H.live[0]) {
        const p = e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: shV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setPipeline(G.pK);
        p.setBindGroup(0, gK);
        p.setIndexBuffer(cB, 'uint32');
        p.drawIndexed(cIdx.length);
        p.end();
      }
      const vp = F.vp || viewProj(cam, W / H);
      const ground = list.some((c) => c.kind === 2);
      const cp = cam.position,
        held =
          RF.cam &&
          Math.abs(RF.cam[0] - cp[0]) +
            Math.abs(RF.cam[1] - cp[1]) +
            Math.abs(RF.cam[2] - cp[2]) +
            Math.abs(RF.cam[3] - cam.target[0]) +
            Math.abs(RF.cam[4] - cam.target[2]) <
            0.01;
      RF.n = (RF.n || 0) + 1;
      if (k.refl && ground && !(k.reflEvery > 1 && held && RF.n % k.reflEvery && !(F.samples > 1))) {
        if (__ld) __ld.refl(RF.rw, RF.rh);
        RF.cam = [cp[0], cp[1], cp[2], cam.target[0], cam.target[2]];
        const M = m4(vp, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        fill(U, M, [cam.position[0], -cam.position[1], cam.position[2]], t, RF.rw, RF.rh, F, 2);
        d.queue.writeBuffer(rb, 0, U);
        const p = e.beginRenderPass({
          colorAttachments: [{ view: RF.mv[0], loadOp: 'clear', storeOp: 'store', clearValue: [...k.hazeCol, 1] }],
          depthStencilAttachment: { view: RF.dep, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        p.setBindGroup(0, sc.gR);
        p.setBindGroup(1, sc.gP);
        {
          const __l = visible(cam, true);
          if (!(__shS && __shS.cull(p, __l, G.pS1, null, true))) drawAll(p, __l, G.pS1, null, true);
        }
        p.end();
        for (let i = 1; i < 6; i++) {
          const q = e.beginRenderPass({ colorAttachments: [{ view: RF.mv[i], loadOp: 'clear', storeOp: 'store' }] });
          q.setPipeline(G.pDown);
          q.setBindGroup(0, RF.g[i - 1]);
          q.draw(3);
          q.end();
        }
      }
      fill(U, vp, cam.position, t, W, H, F, 0);
      if (!ground) U[OFF.k + 19] = 0;
      if (S.gi) S.gi.each('stallDraw', e, t, cam, F, U);
      d.queue.writeBuffer(ub, 0, U);
      if (!(__shS && __shS.main(e, list, RT, W, H, st.clear, t, cam, F))) {
        let p = e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: RT.dep,
            depthLoadOp: st.clear ? 'clear' : 'load',
            depthClearValue: 0,
            depthStoreOp: 'store',
          },
        });
        p.setBindGroup(0, sc.g0);
        drawAll(p, list, G.pZ, null);
        p.end();
        p = e.beginRenderPass({
          colorAttachments: [
            { view: RT.col, loadOp: st.clear ? 'clear' : 'load', clearValue: [0, 0, 0, 1], storeOp: 'store' },
          ],
          depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, sc.g0);
        p.setBindGroup(1, sc.g1);
        drawAll(p, list, G.pS, G.pC);
        p.end();
      }
    },
  };
}
