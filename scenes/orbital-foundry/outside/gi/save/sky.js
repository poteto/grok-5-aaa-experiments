import * as LG from '../../../lib/lockgeo.js';
import { hiddenSky } from './sky-switch.js';
const G = globalThis;
const st = ((G.__giSave ||= {}).sky = { on: false, why: 'off' });

const ALB = [178, 165, 140, 255];
const nop = () => {};
const pass = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : nop) });
function nullDevice() {
  const obj = () => ({ destroy: nop }),
    pipe = { getBindGroupLayout: obj };
  const enc = {
    beginComputePass: () => pass,
    beginRenderPass: () => pass,
    copyTextureToTexture: nop,
    copyTextureToBuffer: nop,
    finish: obj,
  };
  return {
    giSaveNull: true,
    features: new Set(),
    limits: {},
    queue: { writeBuffer: nop, writeTexture: nop, submit: nop, onSubmittedWorkDone: async () => {} },
    createBuffer: (d) => ({
      size: d.size,
      destroy: nop,
      mapAsync: async () => {},
      unmap: nop,
      getMappedRange: () => {
        const a = new Uint8Array(d.size);
        for (let i = 0; i < a.length; i++) a[i] = ALB[i & 3];
        return a.buffer;
      },
    }),
    createTexture: (d) => {
      const s = d.size;
      return {
        width: s[0],
        height: s[1],
        depthOrArrayLayers: s[2] || 1,
        mipLevelCount: d.mipLevelCount || 1,
        format: d.format,
        usage: d.usage,
        createView: obj,
        destroy: nop,
      };
    },
    createSampler: obj,
    createBindGroupLayout: () => Object.create(GPUBindGroupLayout.prototype),
    createPipelineLayout: obj,
    createBindGroup: obj,
    createShaderModule: obj,
    createComputePipelineAsync: async () => pipe,
    createRenderPipelineAsync: async () => pipe,
    createCommandEncoder: () => enc,
  };
}
/*                                                             */
export const nullWeather = (device) => {
  if (!device?.giSaveNull) return null;
  G.__weatherEarly?.stop();
  G.__weatherEarly = null;
  return { bindLayout: {}, bindGroup: {}, deferred: null, dispose: nop };
};
const _f = new Float32Array(1),
  _i = new Uint32Array(_f.buffer);
const half = (v) => {
  _f[0] = v;
  const x = _i[0],
    e = ((x >>> 23) & 255) - 112;
  return e <= 0 ? 0 : e >= 31 ? 0x7bff : (e << 10) | ((x & 0x7fffff) >> 13);
};
const basis = (x, y, z) => [
  0.282095,
  0.488603 * y,
  0.488603 * z,
  0.488603 * x,
  1.092548 * x * y,
  1.092548 * y * z,
  0.315392 * (3 * z * z - 1),
  1.092548 * x * z,
  0.546274 * (x * x - y * y),
];
const BAND = [Math.PI, 2.0944, 2.0944, 2.0944, 0.7854, 0.7854, 0.7854, 0.7854, 0.7854];
const face = (k, u, v) =>
  [
    [1, -v, -u],
    [-1, -v, u],
    [u, 1, v],
    [u, -1, -v],
    [u, -v, 1],
    [-u, -v, -1],
  ][k];
const FILL = `@group(0) @binding(0) var giSaveDepth: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { if (textureLoad(giSaveDepth, vec2i(p.xy), 0) > 0.0) { discard; } return vec4f(0.0); }`;

export async function createHidden(create, device, o) {
  const t0 = performance.now();
  let cpu, pipe;
  try {
    const m = device.createShaderModule({ label: 'gi-save-sky', code: FILL });
    [cpu, pipe] = await Promise.all([
      create(nullDevice(), {
        ...o,
        config: { ...o.config, together: true, flow: true, detailResolution: 512, detailTile: 0 },
      }),
      device.createRenderPipelineAsync({
        label: 'gi-save-sky',
        layout: 'auto',
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      }),
    ]);
  } catch (e) {
    st.why = 'full sky: ' + (e?.message || e);
    return create(device, o);
  }
  const N = 16,
    M = 3,
    TU = GPUTextureUsage,
    use = TU.TEXTURE_BINDING | TU.COPY_DST | TU.COPY_SRC;
  const pre = device.createTexture({
    label: 'gi-save-env',
    size: [N, N, 6],
    format: 'rgba16float',
    mipLevelCount: M,
    usage: use,
  });
  const irr = device.createTexture({ label: 'gi-save-irr', size: [N, N, 6], format: 'rgba16float', usage: use });
  const env = {
    prefiltered: pre.createView({ dimension: 'cube' }),
    prefilteredTexture: pre,
    mipCount: M,
    irradiance: irr.createView({ dimension: 'cube' }),
    irradianceTexture: irr,
  };
  const gain = cpu.encoding?.exposureScale ?? 1,
    cache = new Map();
  let rot = '',
    key = null;
  const fillCube = (sun) => {
    const k = rot + '|' + Array.from(sun).join();
    if (k === key) return;
    key = k;
    let c = cache.get(k);
    if (!c) {
      const sh = cpu.irradianceSH(sun),
        a = new Uint16Array(N * N * 4 * 6),
        b = new Uint16Array(a.length);
      for (let f = 0, i = 0; f < 6; f++)
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++, i += 4) {
            const d = face(f, ((x + 0.5) / N) * 2 - 1, ((y + 0.5) / N) * 2 - 1),
              l = Math.hypot(d[0], d[1], d[2]),
              B = basis(d[0] / l, d[1] / l, d[2] / l);
            for (let j = 0; j < 3; j++) {
              let r = 0,
                e = 0;
              for (let q = 0; q < 9; q++) {
                const w = sh[q][j] * B[q];
                e += w;
                r += w / BAND[q];
              }
              a[i + j] = half(Math.max(0, r) * 1.4 * gain);
              b[i + j] = half(Math.max(0, e) * gain);
            }
            a[i + 3] = b[i + 3] = 0x3c00;
          }
      const mips = [];
      for (let m = 1; m < M; m++) {
        const n = N >> m,
          o = new Uint16Array(n * n * 24);
        for (let i = 0; i < n * n * 6; i++) {
          const x = i % n,
            y = (i / n) | 0,
            j = ((y << m) * N + (x << m)) * 4;
          o.set(a.subarray(j, j + 4), i * 4);
        }
        mips.push(o);
      }
      c = { a, b, m: mips };
      if (cache.size > 32) cache.clear();
      cache.set(k, c);
    }
    device.queue.writeTexture({ texture: pre }, c.a, { bytesPerRow: N * 8, rowsPerImage: N }, [N, N, 6]);
    device.queue.writeTexture({ texture: irr }, c.b, { bytesPerRow: N * 8, rowsPerImage: N }, [N, N, 6]);
    for (let m = 1; m < M; m++) {
      const n = N >> m;
      device.queue.writeTexture({ texture: pre, mipLevel: m }, c.m[m - 1], { bytesPerRow: n * 8, rowsPerImage: n }, [
        n,
        n,
        6,
      ]);
    }
  };
  const groups = new WeakMap(),
    desc = {
      label: 'sky',
      colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    };
  const fill = (enc, view, g) => {
    desc.colorAttachments[0].view = view;
    const q = enc.beginRenderPass(desc);
    q.setBindGroup(0, g);
    q.setPipeline(pipe);
    q.draw(3);
    q.end();
    desc.colorAttachments[0].view = null;
  };
  st.on = true;
  st.why = '';
  const ms = performance.now() - t0;
  const sky = {
    ...cpu,
    giSaveFull: () => {
      sky.dispose();
      st.on = false;
      st.why = 'a shot shows the sky';
      return create(device, o);
    },
    setRotation(r) {
      rot = r ? String(Array.from(r).flat()) : '';
      cpu.setRotation(r);
    },
    updateEnvironment(sun) {
      fillCube(sun);
      return { ...env };
    },
    render(f) {
      const dp = f.depth;
      if (!dp?.texture || dp.mode !== 'reversed' || dp.texture.format === 'r32float' || (dp.clear ?? 0) !== 0)
        return false;
      const k = dp.view || dp.texture;
      let g = groups.get(k);
      if (!g)
        groups.set(
          k,
          (g = device.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: dp.view || dp.texture.createView({ aspect: 'depth-only' }) }],
          })),
        );
      const enc = f.encoder || device.createCommandEncoder(),
        view = f.targetView || f.target.createView();
      if (f.encoder && f.loadOp === 'load' && !f.timestampWrites && LG.deferFill?.(enc, fill, view, g)) return true;
      fill(enc, view, g);
      if (!f.encoder) device.queue.submit([enc.finish()]);
      return true;
    },
    settle: async () => {},
    reset: nop,
    ready: async () => true,
    stats: () => ({ skyLoadMs: ms, skyBakeMs: 0, hidden: true }),
    dispose() {
      pre.destroy();
      irr.destroy();
    },
  };
  return Object.defineProperty(sky, 'centerDirection', { enumerable: true, get: () => cpu.centerDirection });
}
/*                                                                       */
export async function checkHidden(sky, ctx) {
  if (!sky?.giSaveFull) return sky;
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 1),
    shots = ctx?.film?.shots;
  const dark = (s) => {
    const l = (s.look && typeof s.look.sky === 'object' && s.look.sky) || {};
    return num(s.sky) * num(s.look?.sky) * num(l.gain) === 0 && !s.look?.skyStage;
  };
  if (shots?.length && shots.every(dark) && !ctx.config?.skyStage) return sky;
  const full = await sky.giSaveFull();
  await full.ready?.('reversed');
  return full;
}
/*                            */
export const wrapSky =
  (create) =>
  (device, o = {}) =>
    hiddenSky(o.config || {}) ? createHidden(create, device, o) : create(device, o);
