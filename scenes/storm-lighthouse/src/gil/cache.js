import META from './meta.js';
import { atlasLayout } from './expand.js';

const UNPACK = /* wgsl */ `
@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var<uniform> u: vec4i;
fn dec(q: vec3i, s: i32) -> vec4f {
  let v = textureLoad(src, clamp(q, vec3i(0), vec3i(67, 23, 47)) + vec3i(0, s * 24, 0), 0);
  if (s == 0 || s == 3) { return vec4f(v.rgb * v.rgb * 2.0, v.a); }
  if (s == 1) { return vec4f(v.rgb * 2.0 - 1.0, v.a); }
  return vec4f(v.rgb * v.rgb * 0.5, v.a * 16.0);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let q = vec3i(g); if (any(q >= vec3i(136, 192, 96))) { return; }
  let s = q.y / 48; let l = vec3f(vec3i(q.x, q.y - s * 48, q.z)) * 0.5 - 0.25;
  let i = vec3i(floor(l)); let w = l - floor(l); var o = vec4f(0.0);
  for (var k = 0; k < 8; k++) { let e = vec3i(k & 1, (k >> 1) & 1, k >> 2); let t = mix(1.0 - w, w, vec3f(e)); o += dec(i + e, s) * (t.x * t.y * t.z); }
  textureStore(dst, q + vec3i(0, u.x, 0), o);
}`;

const DEPTH = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(src, vec2i(p.xy), 0).r; }`;

let pre = null;

export function prefetchCache() {
  return (pre ||= new Promise((ok, no) => {
    let w;
    const here = () => import('./worker.js').then((m) => m.unpackAll(META)).then(ok, no);
    try {
      w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch {
      here();
      return;
    }
    w.onmessage = (e) => {
      w.terminate();
      if (e.data.error) no(new Error(e.data.error));
      else ok(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      here();
    };
    w.postMessage(META);
  }));
}

const vol = (d) => d[0] * d[1] * d[2];

export function createCache(E) {
  const g = E.gil;
  if (g.cache) return g.cache;
  const d = E.device,
    T = GPUTextureUsage,
    U = T.TEXTURE_BINDING | T.COPY_DST,
    L = atlasLayout(META);
  const t3 = (label, size, format = 'rgba8unorm') =>
    d.createTexture({ label, size, dimension: '3d', format, usage: U });
  const A = t3('gilA', L.dim),
    B = t3('gilB', L.dimB);
  const sm = d.createTexture({
    label: 'gilKeyDepth',
    size: [...META.sm, 2],
    format: 'depth16unorm',
    usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT,
  });
  const up3 = (t, data, dim, z = 0, bpp = 4) =>
    d.queue.writeTexture(
      { texture: t, origin: [0, 0, z] },
      data,
      { bytesPerRow: dim[0] * bpp, rowsPerImage: dim[1] },
      dim,
    );
  const C = (g.cache = {
    meta: META,
    A: A.createView(),
    B: B.createView(),
    sm: sm.createView({ dimension: '2d-array' }),
    ms: 0,
    bytes: (vol(L.dim) + vol(L.dimB)) * 4 + META.sm[0] * META.sm[1] * 4,
  });
  g.filled = true;
  g.open = META.rigs.map((r) => r.open);
  g.ready = C.ready = prefetchCache().then(async ({ rigs, f, env, vis, sm: depth, ms }) => {
    pre = null;
    const t0 = performance.now(),
      slab = (t, data, z, n) => up3(t, data, [L.dim[0], L.dim[1], n], z);
    slab(A, env, L.env, 8);
    slab(B, vis[0], L.vis[0], L.BY);
    slab(B, vis[1], L.vis[1], L.BY);
    const dm = d.createShaderModule({ code: DEPTH });
    const [pipe, dpipe] = await Promise.all([
      d.createComputePipelineAsync({
        label: 'gilUnpack',
        layout: 'auto',
        compute: { module: d.createShaderModule({ code: UNPACK }), entryPoint: 'main' },
      }),
      d.createRenderPipelineAsync({
        label: 'gilDepth',
        layout: 'auto',
        vertex: { module: dm, entryPoint: 'vs' },
        fragment: { module: dm, entryPoint: 'fs', targets: [] },
        depthStencil: { format: 'depth16unorm', depthWriteEnabled: true, depthCompare: 'always' },
      }),
    ]);
    rigs.forEach((X, i) => {
      slab(A, X.A, L.fine[i], X.depth);
      slab(A, X.cA, L.coarse[i], L.BY);
      slab(B, X.cB, L.dir[i], L.BY);
      slab(B, X.ind, L.ind[i], L.BY);
      const src = t3('gilF8', [68, 96, 48]);
      up3(src, f[i], [68, 96, 48]);
      const ub = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(ub, 0, new Int32Array([i * 192, 0, 0, 0]));
      const e = d.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(
        0,
        d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [src.createView(), g.field.createView(), { buffer: ub }].map((resource, binding) => ({
            binding,
            resource,
          })),
        }),
      );
      c.dispatchWorkgroups(34, 48, 24);
      c.end();
      const st = d.createTexture({ size: META.sm, format: 'r32float', usage: U });
      d.queue.writeTexture({ texture: st }, depth[i], { bytesPerRow: META.sm[0] * 4 }, META.sm);
      const rp = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: sm.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
          depthClearValue: 0,
        },
      });
      rp.setPipeline(dpipe);
      rp.setBindGroup(
        0,
        d.createBindGroup({
          layout: dpipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: st.createView() }],
        }),
      );
      rp.draw(3);
      rp.end();
      d.queue.submit([e.finish()]);
      d.queue.onSubmittedWorkDone().then(() => {
        src.destroy();
        ub.destroy();
        st.destroy();
      });
    });
    C.ms = ms;
    C.upMs = performance.now() - t0;
  });
  return C;
}

const TRIM = { glExp0: 0.7, glExp1: 0.7, glExp2: 0.7, glKspec: 0.25, glSpec: 0.8 };
export function trimLook(E, look, f) {
  if (!E.externalCam?.()) return look;
  const k = META.rigs[E.gil.rig].key,
    c = f.camFwd;
  const a = -(c[0] * k[0] + c[2] * k[2]) / (Math.hypot(c[0], c[2]) * Math.hypot(k[0], k[2]) + 1e-6);
  let t = Math.min(1, Math.max(0, (a + 0.2) / 0.9));
  t = t * t * (3 - 2 * t);
  if (t <= 0) return look;
  const o = Object.create(look);
  for (const n in TRIM) o[n] = look[n] * (1 + (TRIM[n] - 1) * t);
  return o;
}
