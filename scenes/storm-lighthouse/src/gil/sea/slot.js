import { HF, TB, L_DIF, L_AZ, LAYERS, decodeHeights, cellOrigins, probes, traceWGSL, resolveWGSL } from './trace.js';

const f = (v) => (+v).toFixed(4);

const TUNE = { bounce: 1.0, tie: 0.85, iso: 0.1, low: 0.15, skyLean: 1.8, skyFocus: 0.2 };

const asset =
  typeof fetch === 'function' && typeof document !== 'undefined'
    ? fetch(new URL('../../../assets/gil/sea/heights.bin', import.meta.url))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
    : null;

const WGSL = /* wgsl */ `
// #include gilfield
@group(0) @binding(12) var gilSeaT: texture_3d<f32>;
var<private> gilSeaK: f32 = 1.0;  //
const GS_LO = vec2f(${f(TB.x0)}, ${f(TB.z0)});
const GS_EXT = vec2f(${f(TB.nx * TB.cell)}, ${f(TB.nz * TB.cell)});
fn gilSeaTap(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(gilSeaT, sampClamp, vec3f(uv, (l + 0.5) * ${(1 / LAYERS).toFixed(8)}), 0.0); }
//
fn gilSeaAt(p: vec3f, n: vec2f) -> vec3f {
  let m = p.xz - GS_LO; let uv = m / GS_EXT;
  if (gilOn() <= 0.0 || any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { return vec3f(1.0, 0.0, 0.0); }
  let a = gilSeaTap(uv, ${f(L_DIF)} + gilRig());
  if (a.w <= 0.0) { return vec3f(1.0, 0.0, 0.0); }
  let ed = min(m, GS_EXT - m);
  //
  let k = clamp(a.x * clamp(1.0 + 3.0 * dot(n, a.yz), 0.7, 1.3), 0.3, max(a.x, 1.0));
  //
  let up = (1.0 - 0.7 * smoothstep(8.0, 32.0, p.y)) * gilOn();
  return vec3f(mix(1.0, k, up), saturate((min(ed.x, ed.y) - 4.0) / 26.0) * gilOn(), a.w);
}
//
//
fn gilSeaKey(sh: f32) -> f32 { return mix(1.0, gilSeaK, mix(1.0, 0.4, saturate((sh - 0.2) * 2.0))); }
fn gilSeaCov(G: vec4f, e: f32, w: f32, dy: f32) -> f32 {
  let h = G.x - dy * G.z * (1.0 - G.x * G.x);
  return saturate(0.5 + (h - e) / (2.0 * (w + G.y))) * saturate(G.x / w);
}
//
//
fn gilSeaRefl(p: vec3f, R: vec3f, Rr: vec3f, rough: f32, at: vec3f) -> vec2f {
  let e = mix(max(R.y, 0.0), Rr.y, 0.15);
  let w = 0.05 + 0.15 * rough;
  if (e - w > at.z + 0.08) { return vec2f(0.0); }
  let uv = (p.xz - GS_LO) / GS_EXT;
  let az = fract(atan2(R.z, R.x + 1e-6) * 0.15915494 + 1.0) * ${f(TB.na)};
  let base = ${f(L_AZ)} + gilRig() * ${f(TB.na + 1)};
  let dy = clamp(p.y - ${f(TB.y0)}, -4.0, 14.0);
  let G = gilSeaTap(uv, base + az);
  var c = gilSeaCov(G, e, w, dy);
  var l = G.w;
  let q = gilQ();
  if (q > 0.0) {
    //
    let a1 = select(az + 1.25, az + 1.25 - ${f(TB.na)}, az + 1.25 >= ${f(TB.na)});
    let a2 = select(az - 1.25, az - 1.25 + ${f(TB.na)}, az < 1.25);
    let G1 = gilSeaTap(uv, base + a1); let G2 = gilSeaTap(uv, base + a2);
    let c1 = gilSeaCov(G1, e, w, dy); let c2 = gilSeaCov(G2, e, w, dy);
    let cs = 0.5 * c + 0.25 * (c1 + c2);
    l = mix(l, (0.5 * c * G.w + 0.25 * (c1 * G1.w + c2 * G2.w) + 1e-4 * G.w) / (cs + 1e-4), q);
    c = mix(c, cs, q);
  }
  return vec2f(l, c * at.y);
}
fn gilSeaMix(sky: vec3f, gs: vec2f, open: f32, knee: f32) -> vec3f {
  let l = gs.x * open;
  let hue = sky / max(luminance(sky), 1e-4);
  return mix(sky, hue * (l / (1.0 + l / knee)), gs.y);
}
//
//
fn gilSeaBody(gs: vec2f) -> f32 { return 1.0 - 0.4 * gs.y * (1.0 - saturate(gs.x)); }
`;

const toHalf = (v) => {
  const F = new Float32Array(1),
    I = new Uint32Array(F.buffer);
  return (x) => {
    F[0] = x;
    const b = I[0],
      s = (b >>> 16) & 0x8000,
      e = ((b >>> 23) & 255) - 112;
    if (e <= 0) return s;
    if (e > 30) return s | 0x7bff;
    return s | ((e << 10) + (((b & 0x7fffff) + 0x1000) >> 13));
  };
};
const half = toHalf();

async function build(E, g, h, F, tune, keep) {
  const d = E.device,
    B = GPUBufferUsage;
  const org = cellOrigins(h),
    pr = probes(h, F);
  const mk = (data, usage) => {
    const b = d.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | B.COPY_DST });
    d.queue.writeBuffer(b, 0, data);
    return b;
  };
  const ub = mk(
    new Float32Array([
      tune.bounce,
      tune.tie,
      tune.iso,
      tune.low,
      tune.skyLean,
      tune.skyFocus,
      pr.open.length,
      pr.wall.length,
      -0.81,
      0.09,
      0,
      0,
      -0.36,
      -0.74,
      0,
      0,
      g.open?.[0] ?? 0.3,
      g.open?.[1] ?? 0.3,
      0,
      0,
    ]),
    B.UNIFORM,
  );
  const ob = mk(org, B.STORAGE),
    pb = mk(new Float32Array([...pr.open, ...pr.wall].flat()), B.STORAGE);
  const n3 = TB.nx * TB.nz * TB.na * 16;
  const sb = (size) => d.createBuffer({ size, usage: B.STORAGE });
  const geo = sb(n3),
    rad = sb(n3),
    dif = sb(n3),
    cal = sb(176);
  const hh = new Uint16Array(h.length);
  for (let i = 0; i < h.length; i++) hh[i] = half(h[i]);
  const hT = d.createTexture({
    size: [HF.nx, HF.nz],
    format: 'r16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  d.queue.writeTexture({ texture: hT }, hh, { bytesPerRow: HF.nx * 2 }, [HF.nx, HF.nz]);
  const ro = { buffer: { type: 'read-only-storage' } },
    rw = { buffer: { type: 'storage' } };
  const ent = [
    { buffer: {} },
    { texture: { viewDimension: '3d' } },
    { texture: {} },
    { sampler: {} },
    ro,
    rw,
    rw,
    rw,
    { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
    rw,
    ro,
  ];
  const lay = d.createBindGroupLayout({
    entries: ent.map((e, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...e })),
  });
  const layout = d.createPipelineLayout({ bindGroupLayouts: [lay] });
  const res = [
    { buffer: ub },
    g.field.createView(),
    hT.createView(),
    E.samplers.clamp,
    { buffer: ob },
    { buffer: geo },
    { buffer: rad },
    { buffer: dif },
    g.sea.createView(),
    { buffer: cal },
    { buffer: pb },
  ];
  const bg = d.createBindGroup({ layout: lay, entries: res.map((resource, binding) => ({ binding, resource })) });
  const m1 = d.createShaderModule({ label: 'gilSeaTrace', code: traceWGSL(F) }),
    m2 = d.createShaderModule({ label: 'gilSeaResolve', code: resolveWGSL(F) });
  const pipe = (module, entryPoint) =>
    d.createComputePipelineAsync({ label: 'gilSea-' + entryPoint, layout, compute: { module, entryPoint } });
  const [p0, p1, p2, p3] = await Promise.all([
    pipe(m1, 'calibrate'),
    pipe(m1, 'trace'),
    pipe(m2, 'resolve'),
    pipe(m2, 'gather'),
  ]);
  const e = d.createCommandEncoder(),
    c = e.beginComputePass();
  c.setBindGroup(0, bg);
  const X = Math.ceil(TB.nx / 8),
    Z = Math.ceil(TB.nz / 8);
  c.setPipeline(p0);
  c.dispatchWorkgroups(1);
  c.setPipeline(p1);
  c.dispatchWorkgroups(X, Z, TB.na);
  c.setPipeline(p2);
  c.dispatchWorkgroups(X, Z, TB.na);
  c.setPipeline(p3);
  c.dispatchWorkgroups(X, Z, 1);
  c.end();
  e.copyTextureToTexture({ texture: g.sea }, { texture: keep }, [TB.nx, TB.nz, 2]);
  d.queue.submit([e.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    for (const r of [ub, ob, pb, geo, rad, dif, cal, hT]) r.destroy();
  });
}

export default {
  size: [TB.nx, TB.nz, LAYERS],
  format: 'rgba16float',
  wgsl: WGSL,
  async load(E, g) {
    const part = (g.parts.sea = { on: false, set() {} });
    try {
      const t0 = performance.now();
      const buf = await asset;
      if (!buf) return;
      const [{ unpackU8 }, { FIELD }] = await Promise.all([import('../../engine/zstd.js'), import('../field.js')]);
      const h = decodeHeights(await unpackU8(buf));
      const d = E.device;
      const keep = d.createTexture({
        label: 'gilSeaKeep',
        size: [TB.nx, TB.nz, 2],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      });
      await build(E, g, h, FIELD, TUNE, keep);
      let zero = null;
      part.on = true;
      part.ms = performance.now() - t0;
      part.set = (on) => {
        on = !!on;
        if (on === part.on) return;
        part.on = on;
        if (on) {
          const e = d.createCommandEncoder();
          e.copyTextureToTexture({ texture: keep }, { texture: g.sea }, [TB.nx, TB.nz, 2]);
          d.queue.submit([e.finish()]);
        } else {
          zero ||= new Uint16Array(TB.nx * TB.nz * 8);
          d.queue.writeTexture({ texture: g.sea }, zero, { bytesPerRow: TB.nx * 8, rowsPerImage: TB.nz }, [
            TB.nx,
            TB.nz,
            2,
          ]);
        }
      };
    } catch (e) {
      console.warn('[gil sea] off:', e);
    }
  },
};
