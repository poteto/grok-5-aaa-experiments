import { linkChains } from './chains.js';
import { bakeTiles } from './tiles.js';
import { GEN, MAXV, MAXC, LEVELS } from './gen.js';
import { SW, HW, ARGS, OCC, OCCHZ } from './raster.js';
import { RESOLVE } from './shade.js';
import { add, mul, dot, norm, cross, rng, QI, qrot } from './math.js';
const BU = GPUBufferUsage,
  TU = GPUTextureUsage;
//
const O = {
  vp: 0,
  pvp: 16,
  right: 32,
  up: 36,
  fwd: 40,
  cam: 44,
  camDelta: 48,
  res: 52,
  jit: 56,
  sun: 60,
  sunCol: 64,
  planet: 68,
  misc: 72,
  lod: 76,
  sh0: 80,
  sh1: 96,
  sh2: 112,
  shInfo: 128,
  volMin: 132,
  volInv: 136,
  vol2Min: 140,
  vol2Inv: 144,
  grp: 148,
  lights: 148 + 256,
  mats: 148 + 256 + 384,
};
O.sh3 = O.mats + 256;
const FSIZE = O.sh3 + 20;

function makeNoise(device) {
  const N = 512,
    R = rng(77),
    img = new Uint8Array(N * N * 4);
  const chan = (base, oct, stretch = 1) => {
    const out = new Float32Array(N * N);
    let amp = 1,
      tot = 0;
    for (let o = 0; o < oct; o++) {
      const gx = base << o,
        gy = Math.max(1, ((base << o) / stretch) | 0);
      const g = new Float32Array(gx * gy).map(() => R());
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * gy,
          iy = fy | 0,
          ty0 = fy - iy,
          ty = ty0 * ty0 * (3 - 2 * ty0),
          y1 = (iy + 1) % gy;
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * gx,
            ix = fx | 0,
            tx0 = fx - ix,
            tx = tx0 * tx0 * (3 - 2 * tx0),
            x1 = (ix + 1) % gx;
          const a = g[iy * gx + ix],
            b = g[iy * gx + x1],
            c = g[y1 * gx + ix],
            d = g[y1 * gx + x1];
          out[y * N + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
        }
      }
      tot += amp;
      amp *= 0.55;
    }
    for (let i = 0; i < N * N; i++) out[i] = Math.min(1, Math.max(0, (out[i] / tot - 0.5) * 2.0 + 0.5));
    return out;
  };
  const cs = [chan(4, 6), chan(8, 5), chan(4, 5, 4), chan(16, 4)];
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) img[i * 4 + c] = cs[c][i] * 255;
  const tex = device.createTexture({
    size: [N, N],
    format: 'rgba8unorm',
    mipLevelCount: 10,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  let cur = img,
    n = N;
  for (let m = 0; m < 10; m++) {
    device.queue.writeTexture({ texture: tex, mipLevel: m }, cur, { bytesPerRow: n * 4 }, [n, n]);
    if (n === 1) break;
    const h = n / 2,
      nx = new Uint8Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let c = 0; c < 4; c++) {
          const i = (y * 2 * n + x * 2) * 4 + c;
          nx[(y * h + x) * 4 + c] = (cur[i] + cur[i + 4] + cur[i + n * 4] + cur[i + n * 4 + 4] + 2) >> 2;
        }
    cur = nx;
    n = h;
  }
  return tex;
}

const SKYENV = /* wgsl */ `
@group(1) @binding(0) var envPre: texture_cube<f32>;
@group(1) @binding(1) var envIrr: texture_cube<f32>;
@group(1) @binding(2) var envS_: sampler;
@group(1) @binding(3) var<uniform> envU: vec4f;
fn skyEnvDiffuse(n: vec3f) -> vec3f { return textureSampleLevel(envIrr, envS_, n, 0.0).rgb * (6.0 / 3.14159265) * envU.x; }
fn skyRadianceBlur(d: vec3f) -> vec3f { return textureSampleLevel(envPre, envS_, d, envU.z).rgb * 6.0 * envU.y; }
`;

//
export function orthoOf(m, origin = [0, 0, 0]) {
  const row = (i) => [m[i], m[4 + i], m[8 + i]],
    mag = (v) => Math.hypot(...v);
  const X = row(0),
    Y = row(1),
    Z = row(2),
    sx = mag(X),
    sy = mag(Y),
    sz = mag(Z);
  const r = mul(X, 1 / sx),
    u = mul(Y, 1 / sy),
    f = mul(Z, 1 / sz);
  const eye = add(add(add(origin, mul(r, -m[12] / sx)), mul(u, -m[13] / sy)), mul(f, -m[14] / sz));
  return { r, u, f, hx: 1 / sx, hy: 1 / sy, depth: 1 / sz, eye };
}
export function orthoBox(center, half, sunDir, depthR) {
  const f = mul(sunDir, -1),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
    u = cross(r, f),
    eye = add(center, mul(sunDir, depthR / 2));
  const vp = new Float32Array(16),
    sm = new Float32Array(16);
  for (let k = 0; k < 3; k++) {
    vp[k * 4] = r[k] / half;
    vp[k * 4 + 1] = u[k] / half;
    vp[k * 4 + 2] = f[k] / depthR;
    sm[k * 4] = (0.5 * r[k]) / half;
    sm[k * 4 + 1] = (-0.5 * u[k]) / half;
    sm[k * 4 + 2] = f[k] / depthR;
  }
  vp[15] = sm[15] = 1;
  sm[12] = 0.5 - (0.5 * dot(r, eye)) / half;
  sm[13] = 0.5 + (0.5 * dot(u, eye)) / half;
  sm[14] = -dot(f, eye) / depthR;
  return { vp, sm, eye };
}

//
//
const SRC = new WeakMap();
export async function compile(device, code, label) {
  const m = device.createShaderModule({ code, label });
  SRC.set(m, code);
  return m;
}
export async function explain(m) {
  const code = SRC.get(m) || '',
    lines = code.split('\n');
  const errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  return errs.length
    ? (m.label || 'shader') +
        ': ' +
        errs
          .slice(0, 6)
          .map((e) => `${e.lineNum}: ${e.message} | ${lines[e.lineNum - 1]}`)
          .join('\n')
    : '';
}
export function explainPipelineErrors(device) {
  for (const k of ['createComputePipelineAsync', 'createRenderPipelineAsync']) {
    const f = device[k].bind(device);
    device[k] = async (d) => {
      try {
        return await f(d);
      } catch (e) {
        const m = (d.compute || d.vertex).module;
        const x = await explain(m).catch(() => '');
        if (x) throw new Error(x);
        throw e;
      }
    };
  }
}
export const mkBuf = (device, size, usage, data) => {
  const b = device.createBuffer({
    size: Math.max(16, Math.ceil(size / 16) * 16),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  if (data && data.byteLength) device.queue.writeBuffer(b, 0, data);
  return b;
};
export const bindList = (device, p, list, g = 0, layout) =>
  device.createBindGroup({
    layout: layout || p.getBindGroupLayout(g),
    entries: list.map((r, binding) => ({
      binding,
      resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
    })),
  });

//
export async function createGrains(device, world, opts = {}) {
  if (opts.none) return createEmpty(device);
  const buf = (...a) => mkBuf(device, ...a),
    bg = (...a) => bindList(device, ...a),
    mod = (c, l) => compile(device, c, l);
  const cp = (m, e) =>
    device.createComputePipelineAsync({ label: e, layout: 'auto', compute: { module: m, entryPoint: e } });
  const cov = opts.resolveCover?.(RESOLVE); //
  const prepP = opts.prepareGenerator
    ? Promise.resolve(
        opts.prepareGenerator({
          device,
          code: { GEN, ARGS },
          consts: { MAXV, MAXC, LEVELS },
          ...(opts.genContext || {}),
        }),
      ).catch((e) => {
        console.warn('custom generator failed', e);
        return null;
      })
    : null;
  const [mGen, mSw, mHw, mArgs, mRes, mOcc, mHz] = await Promise.all([
    mod(GEN, 'gen'),
    mod(SW, 'sw'),
    mod(HW, 'hw'),
    mod(ARGS, 'args'),
    mod(cov ? cov.source : RESOLVE, 'resolve'),
    mod(OCC, 'occ'),
    mod(OCCHZ, 'hz'),
  ]);
  const ent = [
    [mGen, 'cullRoots'],
    [mGen, 'expand'],
    [mSw, 'swDepth'],
    [mSw, 'swId'],
    [mArgs, 'argsLevel'],
    [mArgs, 'argsDraw'],
    [mRes, 'resolve'],
    [mHz, 'hz'],
  ];
  const rp = (d) => device.createRenderPipelineAsync({ layout: 'auto', ...d });
  const genPipe = async ([m, e]) => {
    if (prepP && m === mGen && (await prepP)) return null;
    return cp(m, e);
  };
  const [pipes, hwPipe, shPipe, occPipe] = await Promise.all([
    Promise.all(ent.map(genPipe)),
    rp({
      vertex: { module: mHw, entryPoint: 'vs' },
      fragment: { module: mHw, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
      primitive: { cullMode: 'front' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    rp({
      vertex: { module: mHw, entryPoint: 'vs' },
      fragment: { module: mHw, entryPoint: 'fsShadow', targets: [] },
      primitive: { cullMode: 'front' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    rp({
      vertex: { module: mOcc, entryPoint: 'vs' },
      fragment: { module: mOcc, entryPoint: 'fs', targets: [] },
      primitive: { cullMode: 'front' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
  ]);
  const prep = await prepP;
  const P = Object.fromEntries(ent.map(([, e], i) => [e, pipes[i]])),
    covOn = !!cov;
  return { build: (world) => instantiate(device, world, opts, { P, hwPipe, shPipe, occPipe, buf, bg, prep, covOn }) };
}

/*                                                                                 */
function createEmpty(device) {
  return {
    build(world) {
      const F = new Float32Array(FSIZE),
        frameBuf = mkBuf(device, FSIZE * 4, BU.UNIFORM),
        bodyBuf = mkBuf(device, 64, BU.STORAGE);
      (world.materials || [])
        .slice(0, 32)
        .forEach((m, i) => F.set([m[0], m[1], m[2], m[3], ...(m[5] || [0, 0, 0]), m[4]], O.mats + i * 8));
      for (let i = 0; i < 16; i++) {
        F.set(QI, O.grp + i * 16);
        F.set(QI, O.grp + i * 16 + 8);
      }
      F[O.sunCol + 3] = 1;
      let desc = null;
      const clr = (enc, view, v) =>
        enc
          .beginRenderPass({
            colorAttachments: [],
            depthStencilAttachment: { view, depthClearValue: v, depthLoadOp: 'clear', depthStoreOp: 'store' },
          })
          .end();
      return {
        expandRegion: async () => new Uint32Array(0),
        world: { ...world, solids: new Uint32Array(0), count: 0, staticCount: 0 },
        count: 0,
        movers: 0,
        frameBuf,
        bodyBuf,
        F,
        resize(w, h, T) {
          desc = {
            colorAttachments: [
              { view: T.views.depth, loadOp: 'clear', storeOp: 'store', clearValue: [1e9, 0, 0, 0] },
              { view: T.views.id, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
            ],
            depthStencilAttachment: {
              view: T.views.depthZ,
              depthClearValue: 0,
              depthLoadOp: 'clear',
              depthStoreOp: 'store',
            },
          };
        },
        setFrame(f) {
          fillFrame(F, f);
          F[O.misc] = f.lightCount;
          F[O.misc + 1] = 1;
          F[O.misc + 2] = f.height / 2 / f.camera.tanHalfY;
          device.queue.writeBuffer(frameBuf, 0, F);
        },
        generate() {},
        covers: () => true,
        empty: true,
        raster(enc, drawCover) {
          enc.beginRenderPass(desc).end();
          drawCover?.(enc);
        },
        casters(enc, a) {
          if (a.clear) clr(enc, a.view, 1);
        },
        async bakeCasters(a) {
          if (a.clear) {
            const e = device.createCommandEncoder();
            clr(e, a.view, 1);
            device.queue.submit([e.finish()]);
          }
        },
        counters: async () => ({ visible: 0, hw: 0, compute: 0 }),
      };
    },
  };
}

function instantiate(device, world, opts, { P, hwPipe, shPipe, occPipe, buf, bg, prep, covOn }) {
  const repS = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 8,
  });
  const noise = makeNoise(device);
  const [tA, tB] = bakeTiles(device).map((t) => t.createView({ dimension: '2d-array' }));
  const nR = world.statics.length / 16,
    linked = nR && world.smoothChains !== false ? linkChains(world.statics) : Uint32Array.from(world.statics);
  const movers = world.moving || [],
    nB = movers.length,
    nS = movers.reduce((s, m) => s + m.solids.length / 16, 0),
    nAll = nR + nS;
  const L0 = linked.length / 16,
    bodyBase = L0 + nS + 1;
  const all = new Uint32Array((bodyBase + Math.max(nB, 1)) * 16),
    af = new Float32Array(all.buffer);
  all.set(linked.subarray(0, nR * 16));
  all.set(linked.subarray(nR * 16), nAll * 16);
  for (let i = 0; i < nR; i++) {
    if (all[i * 16 + 3] & (1 << 28)) all[i * 16 + 11] += nS;
    all[i * 16 + 3] = (all[i * 16 + 3] & ~(0x3f << 9)) >>> 0;
  }
  let o = nR;
  movers.forEach((m, b) => {
    const n = m.solids.length / 16;
    all.set(m.solids, o * 16);
    for (let i = 0; i < n; i++, o++) {
      const k = o * 16;
      all[k + 3] = ((all[k + 3] & ~(0x3f << 9) & ~(31 << 15) & 0x3ffffff) | (1 << 30)) >>> 0;
      af[k + 15] = b;
    }
  });
  world = { ...world, solids: all.subarray(0, nAll * 16), count: nAll, staticCount: nR };
  const roots = buf(all.byteLength, BU.STORAGE, all);
  const poseRoot = new Float32Array(Math.max(nB, 1) * 16),
    poseTaa = new Float32Array(Math.max(nB, 1) * 16);
  const bodyBuf = buf(poseTaa.byteLength, BU.STORAGE);
  const G0 = {
    vis: buf(MAXV * 64, BU.STORAGE | BU.COPY_SRC),
    lists: buf(MAXV * 8, BU.STORAGE),
    cnt: buf(256, BU.STORAGE | BU.COPY_SRC),
    cells: [buf(MAXC * 48, BU.STORAGE), buf(MAXC * 48, BU.STORAGE)],
    args: buf(1024, BU.STORAGE | BU.INDIRECT),
  };
  const F = new Float32Array(FSIZE),
    mkGen = prep?.create ? (a) => prep.create(a) : opts.createGenerator;
  const custom =
    mkGen?.({
      device,
      F,
      code: { GEN, ARGS },
      consts: { MAXV, MAXC, LEVELS },
      roots,
      solids: all,
      count: nAll,
      staticCount: nR,
      bodyBase,
      state: G0,
      frameLayout: { ...O, size: FSIZE },
      pipelines: P,
      ...(opts.genContext || {}),
    }) || null;
  const G = {
    ...G0,
    ...(custom
      ? Object.fromEntries(['vis', 'lists', 'cnt', 'args'].filter((k) => custom[k]).map((k) => [k, custom[k]]))
      : {}),
  };
  const frameBuf = buf(FSIZE * 4, BU.UNIFORM);
  (world.materials || [])
    .slice(0, 32)
    .forEach((m, i) => F.set([m[0], m[1], m[2], m[3], ...(m[5] || [0, 0, 0]), m[4]], O.mats + i * 8));
  for (let i = 0; i < 16; i++) {
    F.set(QI, O.grp + i * 16);
    F.set(QI, O.grp + i * 16 + 8);
  }
  F[O.sunCol + 3] = bodyBase;
  const dummyOcc = device.createTexture({ size: [1, 1], format: 'r32float', usage: TU.TEXTURE_BINDING });
  const occList = pickOccluders(world, 500),
    occBuf = buf(Math.max(64, occList.byteLength), BU.STORAGE, occList),
    occG = bg(occPipe, [frameBuf, occBuf]),
    nOcc = opts.noOcc ? 0 : occList.length / 16;
  const lv = (first, n) =>
    Array.from({ length: LEVELS }, (_, i) =>
      buf(16, BU.UNIFORM, new Uint32Array([i, n, ...(i ? [first[0], first[1]] : first)])),
    );
  const lvlBufs = Array.from({ length: LEVELS }, (_, i) =>
    buf(16, BU.UNIFORM, new Uint32Array([i, nAll, nOcc ? 1 : 0, 0])),
  );
  const genGroups = (fb, L, oc = dummyOcc, meta = {}) =>
    !P.cullRoots
      ? {
          desc: { frameBuf: fb, occlusion: oc === dummyOcc ? null : oc, ...meta },
          draw: bg(P.argsDraw, [G.cnt, G.args]),
        }
      : {
          desc: { frameBuf: fb, occlusion: oc === dummyOcc ? null : oc, ...meta },
          cull: bg(P.cullRoots, [fb, roots, G.vis, G.lists, G.cnt, G.cells[1], G.cells[0], L[0], oc]),
          exp: L.map((l, i) =>
            bg(P.expand, [fb, roots, G.vis, G.lists, G.cnt, G.cells[i & 1], G.cells[(i + 1) & 1], l, oc]),
          ),
          arg: L.map((l) => bg(P.argsLevel, [G.cnt, G.args, l])),
          draw: bg(P.argsDraw, [G.cnt, G.args]),
        };
  const cp1 = (enc, pipe, g, x, y = 1) => {
    const p = enc.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    p.dispatchWorkgroups(x, y);
    p.end();
  };
  let curFrame = null;
  function encodeGen(enc, gg, n, levels = LEVELS) {
    if (custom?.encode) {
      custom.encode(enc, { levels, n, frame: curFrame, F: gg.frame || F, ...gg.desc });
      return;
    }
    enc.clearBuffer(G.cnt);
    cp1(enc, P.cullRoots, gg.cull, Math.min(65535, Math.ceil(n / 64)), Math.max(1, Math.ceil(n / 64 / 65535)));
    for (let i = 0; i < levels; i++) {
      cp1(enc, P.argsLevel, gg.arg[i], 1);
      const p = enc.beginComputePass();
      p.setPipeline(P.expand);
      p.setBindGroup(0, gg.exp[i]);
      p.dispatchWorkgroupsIndirect(G.args, i * 16);
      p.end();
    }
    cp1(enc, P.argsDraw, gg.draw, 1);
  }
  const hwG = bg(hwPipe, [frameBuf, G.vis, G.lists]),
    fastRaster = custom?.createRaster?.(G, frameBuf);
  const under = !!(covOn && fastRaster),
    noCov = covOn && device.createTexture({ size: [1, 1], format: 'rg32uint', usage: TU.TEXTURE_BINDING }).createView();
  //
  const pool = [];
  let used = 0,
    poolKey = null;
  const restL = Array.from({ length: LEVELS }, (_, i) => buf(16, BU.UNIFORM, new Uint32Array([i, nR, 0, 0])));
  const movL = Array.from({ length: LEVELS }, (_, i) => buf(16, BU.UNIFORM, new Uint32Array([i, nAll, 4, nR])));
  const slot = () => {
    if (used >= pool.length) {
      const b = buf(FSIZE * 4, BU.UNIFORM);
      pool.push({
        b,
        mov: genGroups(b, movL, undefined, { kind: 'casters', range: [nR, nAll] }),
        all: genGroups(
          b,
          lvlBufs.map((_, i) => buf(16, BU.UNIFORM, new Uint32Array([i, nAll, 0, 0]))),
          undefined,
          { kind: 'casters', range: [0, nAll] },
        ),
        st: genGroups(b, restL, undefined, { kind: 'casters', range: [0, nR] }),
        ch: [],
        draw: bg(shPipe, [b, G.vis, G.lists]),
      });
    }
    return pool[used++];
  };
  function casterFrame({ viewProj, origin, texel = 0.25, size = 2048, cut = 4 }) {
    const q = orthoOf(viewProj, origin),
      B = F.slice();
    B.set(viewProj, 0);
    B.set([...q.r, q.hx], O.right);
    B.set([...q.u, q.hy], O.up);
    B.set([...q.f, q.depth], O.fwd);
    B.set([...q.eye, 0], O.cam);
    B.set([size, size, 1 / size, 1 / size], O.res);
    B.set([0, 0, 1000, 0], O.misc);
    B.set([cut, 1.5, 1, 1 / texel], O.lod);
    B.set([0, 0, 0, 0], O.jit);
    return B;
  }
  const drawCasters = (enc, view, s, clear) => {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view,
        depthClearValue: 1,
        depthLoadOp: clear ? 'clear' : 'load',
        depthStoreOp: 'store',
      },
    });
    p.setPipeline(shPipe);
    p.setBindGroup(0, s.draw);
    p.drawIndirect(G.args, 512);
    p.end();
  };
  function casters(enc, a) {
    if (poolKey !== a.frameKey) {
      used = 0;
      poolKey = a.frameKey;
    }
    const which = a.which || 'all',
      n = which === 'moving' ? nS : which === 'static' ? nR : nAll;
    if (!n) {
      if (a.clear)
        enc
          .beginRenderPass({
            colorAttachments: [],
            depthStencilAttachment: { view: a.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
          })
          .end();
      return;
    }
    const s = slot(),
      B = casterFrame(a),
      gg = which === 'moving' ? s.mov : which === 'static' ? s.st : s.all;
    gg.frame = B;
    device.queue.writeBuffer(s.b, 0, B);
    encodeGen(enc, gg, n, which === 'moving' ? 0 : (a.levels ?? LEVELS));
    drawCasters(enc, a.view, s, a.clear);
  }
  let bakeSlot = null;
  async function bakeCasters(a) {
    const NCH = a.chunks || (nR > 1500 ? 8 : 2);
    if (!nR) {
      if (a.clear) {
        const e = device.createCommandEncoder();
        e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: a.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        }).end();
        device.queue.submit([e.finish()]);
      }
      return;
    }
    if (!bakeSlot || bakeSlot.ch.length !== NCH) {
      const b = buf(FSIZE * 4, BU.UNIFORM);
      bakeSlot = {
        b,
        draw: bg(shPipe, [b, G.vis, G.lists]),
        ch: Array.from({ length: NCH }, (_, c) =>
          genGroups(
            b,
            [buf(16, BU.UNIFORM, new Uint32Array([0, nR, 0, (NCH << 16) | c])), ...restL.slice(1)],
            undefined,
            { kind: 'bake', range: [0, nR], chunk: c, chunks: NCH },
          ),
        ),
      };
    }
    const B = casterFrame(a);
    device.queue.writeBuffer(bakeSlot.b, 0, B);
    for (const c of bakeSlot.ch) c.frame = B;
    for (let c = 0; c < NCH; c++) {
      const enc = device.createCommandEncoder();
      encodeGen(enc, bakeSlot.ch[c], Math.max(1, Math.ceil(nR / NCH)));
      drawCasters(enc, a.view, bakeSlot, a.clear && c === 0);
      device.queue.submit([enc.finish()]);
      if (a.sync) await device.queue.onSubmittedWorkDone();
    }
  }
  let RT = null;
  function resize(w, h, T, cover) {
    RT?.own.forEach((x) => x.destroy());
    const zb = buf(w * h * 4, BU.STORAGE),
      ib = buf(w * h * 4, BU.STORAGE);
    const id = device.createTexture({
      size: [w, h],
      format: 'r32uint',
      usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
    });
    const z =
      under && cover
        ? T.depthZ
        : device.createTexture({
            size: [w, h],
            format: 'depth32float',
            usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
          });
    const oZ = device.createTexture({
      size: [Math.ceil(w / 4), Math.ceil(h / 4)],
      format: 'depth32float',
      usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
    });
    const oH = device.createTexture({
      size: [Math.ceil(w / 16), Math.ceil(h / 16)],
      format: 'r32float',
      usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
    });
    RT = {
      w,
      h,
      zb,
      ib,
      cover: under && !!cover,
      own: [zb, ib, id, ...(z === T.depthZ ? [] : [z]), oZ, oH],
      oH,
      oZV: oZ.createView(),
      idV: id.createView(),
      zV: z.createView(),
      hzG: bg(P.hz, [frameBuf, oZ, oH]),
      genG: genGroups(frameBuf, lvlBufs, nOcc ? oH : dummyOcc, { kind: 'main', range: [0, nAll] }),
      sw1: bg(P.swDepth, [frameBuf, G.vis, G.lists, G.cnt, zb, ib]),
      sw2: bg(P.swId, [frameBuf, G.vis, G.lists, G.cnt, zb, ib]),
      res: bg(P.resolve, [
        frameBuf,
        G.vis,
        zb,
        ib,
        id,
        z,
        T.views.normal,
        T.views.albedo,
        T.views.emission,
        T.views.depth,
        T.views.id,
        noise,
        repS,
        tA,
        tB,
        roots,
        ...(covOn ? [under && cover ? cover : noCov] : []),
      ]),
    };
  }
  function setFrame(f, cur, prev) {
    curFrame = f;
    fillFrame(F, f);
    const { lod = [3, 2.5] } = opts;
    F.set([(lod[0] * f.height) / 1080, lod[1], 0, 0], O.lod);
    F[O.misc] = f.lightCount;
    F[O.misc + 1] = opts.ssr ?? 1;
    F[O.misc + 2] = f.height / 2 / f.camera.tanHalfY;
    F[O.misc + 3] = opts.swMax ?? 20;
    device.queue.writeBuffer(frameBuf, 0, F);
    if (nB) {
      for (let i = 0; i < nB; i++) {
        const c = cur[i],
          p = prev[i] || c;
        poseRoot.set(c.position, i * 16);
        poseRoot.set(c.quat, i * 16 + 4);
        poseTaa.set(c.quat, i * 16);
        poseTaa.set(c.position, i * 16 + 4);
        poseTaa.set(p.quat, i * 16 + 8);
        poseTaa.set(p.position, i * 16 + 12);
      }
      device.queue.writeBuffer(roots, bodyBase * 64, poseRoot);
      device.queue.writeBuffer(bodyBuf, 0, poseTaa);
    }
  }
  function generate(enc) {
    if (!nAll) {
      enc.clearBuffer(G.cnt);
      const p = enc.beginComputePass();
      p.setPipeline(P.argsDraw);
      p.setBindGroup(0, RT.genG.draw);
      p.dispatchWorkgroups(1);
      p.end();
      return;
    }
    if (nOcc) {
      const op = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: RT.oZV, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      op.setPipeline(occPipe);
      op.setBindGroup(0, occG);
      op.draw(36, nOcc);
      op.end();
      cp1(enc, P.hz, RT.hzG, Math.ceil(RT.oH.width / 8), Math.ceil(RT.oH.height / 8));
    }
    encodeGen(enc, RT.genG, nAll, opts.levels ?? LEVELS);
  }
  //
  function raster(enc, drawCover) {
    enc.clearBuffer(RT.zb);
    enc.clearBuffer(RT.ib);
    let p = enc.beginComputePass();
    p.setPipeline(P.swDepth);
    p.setBindGroup(0, RT.sw1);
    p.dispatchWorkgroupsIndirect(G.args, 528);
    p.setPipeline(P.swId);
    p.setBindGroup(0, RT.sw2);
    p.dispatchWorkgroupsIndirect(G.args, 528);
    p.end();
    if (fastRaster) fastRaster(enc, RT);
    else {
      p = enc.beginRenderPass({
        colorAttachments: [{ view: RT.idV, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: RT.zV, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setPipeline(hwPipe);
      p.setBindGroup(0, hwG);
      p.drawIndirect(G.args, 512);
      p.end();
    }
    if (drawCover) drawCover(enc);
    cp1(enc, P.resolve, RT.res, Math.ceil(RT.w / 8), Math.ceil(RT.h / 8));
  }
  async function counters() {
    const rb = device.createBuffer({ size: 256, usage: BU.MAP_READ | BU.COPY_DST });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(G.cnt, 0, rb, 0, 256);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const a = Array.from(new Uint32Array(rb.getMappedRange()).slice(0, 4));
    rb.unmap();
    rb.destroy();
    return { visible: a[0], hw: a[1], compute: a[2] };
  }
  //
  async function expandRegion({ center, half, texel = 1, levels = 4, max = 60000 }) {
    const res = [];
    if (!nR) return new Uint32Array(0);
    const s = ((used = 0), slot());
    for (const d of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const b = orthoBox(center, half, d, 4 * half + 2),
        B = casterFrame({ viewProj: b.vp, origin: b.eye, texel });
      s.st.frame = B;
      device.queue.writeBuffer(s.b, 0, B);
      const enc = device.createCommandEncoder();
      encodeGen(enc, s.st, nR, Math.min(LEVELS, levels));
      const n = Math.min(MAXV, Math.ceil(max / 3)),
        rb = device.createBuffer({ size: n * 64 + 256, usage: BU.MAP_READ | BU.COPY_DST });
      enc.copyBufferToBuffer(G.cnt, 0, rb, 0, 256);
      enc.copyBufferToBuffer(G.vis, 0, rb, 256, n * 64);
      device.queue.submit([enc.finish()]);
      await rb.mapAsync(GPUMapMode.READ);
      const u = new Uint32Array(rb.getMappedRange()),
        k = Math.min(n, u[0]),
        out = u.slice(64, 64 + k * 16),
        f = new Float32Array(out.buffer);
      rb.unmap();
      rb.destroy();
      for (let i = 0; i < k; i++) for (let a = 0; a < 3; a++) f[i * 16 + a] += b.eye[a];
      res.push(out);
    }
    used = 0;
    const tot = new Uint32Array(res.reduce((a, r) => a + r.length, 0));
    let q = 0;
    for (const r of res) {
      tot.set(r, q);
      q += r.length;
    }
    return tot;
  }
  const inner = () => ({
    0: frameBuf,
    1: G.vis,
    2: RT.zb,
    3: RT.ib,
    4: RT.idV,
    5: RT.zV,
    11: noise.createView(),
    12: repS,
    13: tA,
    14: tB,
    15: roots,
  });
  return {
    inner,
    expandRegion,
    world,
    count: nAll,
    movers: nB,
    frameBuf,
    bodyBuf,
    F,
    resize,
    setFrame,
    generate,
    raster,
    covers: () => RT.cover,
    casters,
    bakeCasters,
    counters,
  };
}

export function fillFrame(F, f) {
  const c = f.camera;
  F.set(c.viewProj, O.vp);
  F.set(c.prevViewProj, O.pvp);
  F.set([...c.right, c.tanHalfY * c.aspect], O.right);
  F.set([...c.up, c.tanHalfY], O.up);
  F.set([...c.forward, c.near], O.fwd);
  F.set([...c.position, f.t], O.cam);
  F.set([...c.camDelta, f.reset ? 1 : 0], O.camDelta);
  F.set([f.width, f.height, 1 / f.width, 1 / f.height], O.res);
  F.set([(-c.jitter[0] * 2) / f.width, (c.jitter[1] * 2) / f.height, f.frameIndex % 64, f.exposure], O.jit);
  F[O.volInv + 3] = f.still ? 1 : 0;
}
export { O as FRAME_O, FSIZE, voxelize };
function voxelize(world, V, vox, extra) {
  const [nx, ny, nz] = V.dim,
    acc = new Float32Array(nx * ny * nz * 4);
  const u = world.solids,
    f = new Float32Array(u.buffer, u.byteOffset, u.length);
  for (let s = 0; s < world.staticCount; s++) {
    const i = s * 16,
      c = [f[i], f[i + 1], f[i + 2]],
      q = [f[i + 4], f[i + 5], f[i + 6], f[i + 7]],
      h = [f[i + 8], f[i + 9], f[i + 10]];
    const kind = u[i + 3] & 7,
      m = world.materials[(u[i + 3] >> 3) & 63] || [0.3, 0.3, 0.3];
    if (h[0] + h[1] + h[2] < vox * 0.25) continue;
    const ext = h[0] + h[1] + h[2];
    if ([0, 1, 2].some((a) => c[a] + ext < V.min[a] || c[a] - ext > V.min[a] + V.size[a])) continue;
    const ax = qrot(q, [1, 0, 0]),
      ay = qrot(q, [0, 1, 0]),
      az = qrot(q, [0, 0, 1]);
    //
    const hh = h.map((x) => Math.max(x, vox * 0.5)),
      wext = [0, 1, 2].map((k) => Math.abs(ax[k]) * hh[0] + Math.abs(ay[k]) * hh[1] + Math.abs(az[k]) * hh[2]);
    const alb = m[4] > 0.5 ? 0.5 : 0.9,
      D = [nx, ny, nz];
    const i0 = [0, 1, 2].map((k) => Math.max(0, Math.floor((c[k] - wext[k] - V.min[k]) / vox))),
      i1 = [0, 1, 2].map((k) => Math.min(D[k] - 1, Math.floor((c[k] + wext[k] - V.min[k]) / vox)));
    const thin = (8 * h[0] * h[1] * h[2]) / (8 * hh[0] * hh[1] * hh[2]),
      cover = Math.min(1, Math.sqrt(thin) * 1.5);
    const inv = hh.map((x) => 1 / Math.max(x, 1e-6)),
      J = [
        [-0.25, -0.2, -0.15],
        [0.2, 0.25, -0.2],
        [-0.2, 0.15, 0.25],
        [0.25, -0.2, 0.2],
      ];
    for (let z = i0[2]; z <= i1[2]; z++)
      for (let y = i0[1]; y <= i1[1]; y++)
        for (let x = i0[0]; x <= i1[0]; x++) {
          const dx = V.min[0] + (x + 0.5) * vox - c[0],
            dy = V.min[1] + (y + 0.5) * vox - c[1],
            dz = V.min[2] + (z + 0.5) * vox - c[2];
          let w = 0;
          for (let j = 0; j < 4; j++) {
            const X = dx + J[j][0] * vox,
              Y = dy + J[j][1] * vox,
              Z = dz + J[j][2] * vox;
            const lx = (X * ax[0] + Y * ax[1] + Z * ax[2]) * inv[0],
              ly = (X * ay[0] + Y * ay[1] + Z * ay[2]) * inv[1],
              lz = (X * az[0] + Y * az[1] + Z * az[2]) * inv[2];
            if (Math.abs(lx) > 1 || Math.abs(ly) > 1 || Math.abs(lz) > 1) continue;
            if (kind === 2 && lx * lx + lz * lz > 1.1) continue;
            if (kind === 3 && lx * lx + ly * ly + lz * lz > 1.2) continue;
            w += 0.25 * cover;
          }
          if (w > 0) {
            const o = ((z * ny + y) * nx + x) * 4;
            acc[o] += m[0] * alb * w;
            acc[o + 1] += m[1] * alb * w;
            acc[o + 2] += m[2] * alb * w;
            acc[o + 3] += w;
          }
        }
  }
  if (extra) {
    //
    const P = extra.positions,
      C = extra.albedo,
      X = extra.indices,
      hi = V.min.map((v, i) => v + V.size[i]);
    for (let i = 0; i < X.length; i += 3) {
      const a = X[i] * 3,
        b = X[i + 1] * 3,
        c = X[i + 2] * 3;
      if (
        P[a] < V.min[0] ||
        P[a] > hi[0] ||
        P[a + 1] < V.min[1] ||
        P[a + 1] > hi[1] ||
        P[a + 2] < V.min[2] ||
        P[a + 2] > hi[2]
      )
        continue;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx),
        n = Math.min(32, Math.max(1, Math.ceil(Math.sqrt(area * 2) / vox)));
      const w = (area * 2.5) / (vox * vox) / ((n * (n + 1)) / 2);
      for (let i1 = 0; i1 < n; i1++)
        for (let j1 = 0; j1 < n - i1; j1++) {
          const s1 = (i1 + 0.33) / n,
            s2 = (j1 + 0.33) / n;
          const x = Math.floor((P[a] + ux * s1 + vx * s2 - V.min[0]) / vox),
            y = Math.floor((P[a + 1] + uy * s1 + vy * s2 - V.min[1]) / vox),
            z = Math.floor((P[a + 2] + uz * s1 + vz * s2 - V.min[2]) / vox);
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
          const o = ((z * ny + y) * nx + x) * 4;
          acc[o] += C[a] * 0.7 * w;
          acc[o + 1] += C[a + 1] * 0.7 * w;
          acc[o + 2] += C[a + 2] * 0.7 * w;
          acc[o + 3] += w;
        }
    }
  }
  const out = new Uint8Array(acc.length);
  for (let i = 0; i < acc.length; i += 4) {
    const a = acc[i + 3];
    if (a <= 0) continue;
    const al = Math.min(1, a * 1.5);
    for (let k = 0; k < 3; k++) out[i + k] = Math.min(255, (acc[i + k] / a) * al * 255);
    out[i + 3] = Math.max(1, al * 255);
  }
  return out;
}

function pickOccluders(world, max) {
  const u = world.solids,
    f = new Float32Array(u.buffer, u.byteOffset, u.length),
    c = [];
  for (let i = 0; i < world.staticCount; i++) {
    const o = i * 16 + 8;
    const [a, b] = [f[o], f[o + 1], f[o + 2]].sort((x, y) => y - x);
    c.push([Math.sqrt(a * b) * 0.5 + b, i]);
  }
  c.sort((x, y) => y[0] - x[0]);
  const n = Math.min(max, c.length),
    out = new Uint32Array(n * 16);
  for (let i = 0; i < n; i++) out.set(u.subarray(c[i][1] * 16, c[i][1] * 16 + 16), i * 16);
  return out;
}
