import { GI_DN, GI_RANGE } from './api.js';

const AX = 32,
  AY = 16;
const BAKED_SUN = 1.6;

const MIX = `
struct P { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(0) var<uniform> u: P;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var oA: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(3) var oB: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(4) var oC: texture_storage_3d<rgba8unorm, write>;
var<workgroup> hi: array<u32, 2048>;
var<workgroup> lo: array<f32, 512>;
fn byteAt(i: u32) -> u32 { return (src[i >> 2u] >> ((i & 3u) * 8u)) & 255u; }
fn loAt(c: u32, p: vec3f) -> f32 {
  let i = min(vec3u(p), vec3u(2u)); let f = p - vec3f(i); let o = c * 64u + (i.z * 4u + i.y) * 4u + i.x;
  let a = mix(mix(lo[o], lo[o + 1u], f.x), mix(lo[o + 4u], lo[o + 5u], f.x), f.y);
  let b = mix(mix(lo[o + 16u], lo[o + 17u], f.x), mix(lo[o + 20u], lo[o + 21u], f.x), f.y);
  return mix(a, b, f.z) / 63.0;
}
fn curve(v: f32, g: f32) -> f32 { return u.b.x * pow(max(v / u.b.x, 1e-4), g); }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let n = u32(u.c.x); let k = min(wg.x + wg.y * nw.x, n - 1u);
  for (var i = li; i < 2048u; i += 64u) { hi[i] = byteAt(((i >> 9u) * n + k) * 512u + (i & 511u)); }
  for (var i = li; i < 512u; i += 64u) { lo[i] = f32(byteAt(n * 2048u + ((i >> 6u) * n + k) * 64u + (i & 63u))); }
  workgroupBarrier();
  if (li < 4u) { let o = li * 512u; for (var z = 1u; z < 8u; z++) { hi[o + z * 64u] = (hi[o + z * 64u] + hi[o + z * 64u - 64u]) & 255u; } }
  else if (li < 12u) { let o = (li - 4u) * 64u; for (var z = 1u; z < 4u; z++) { lo[o + z * 16u] = f32((u32(lo[o + z * 16u]) + u32(lo[o + z * 16u - 16u])) & 255u); } }
  workgroupBarrier();
  if (li < 32u) { let o = li * 64u; for (var y = 1u; y < 8u; y++) { hi[o + y * 8u] = (hi[o + y * 8u] + hi[o + y * 8u - 8u]) & 255u; } }
  else { let o = (li - 32u) * 16u; for (var y = 1u; y < 4u; y++) { lo[o + y * 4u] = f32((u32(lo[o + y * 4u]) + u32(lo[o + y * 4u - 4u])) & 255u); } }
  workgroupBarrier();
  for (var r = li; r < 256u; r += 64u) { let o = r * 8u; for (var x = 1u; x < 8u; x++) { hi[o + x] = (hi[o + x] + hi[o + x - 1u]) & 255u; } }
  for (var r = li; r < 128u; r += 64u) { let o = r * 4u; for (var x = 1u; x < 4u; x++) { lo[o + x] = f32((u32(lo[o + x]) + u32(lo[o + x - 1u])) & 255u); } }
  workgroupBarrier();
  let R = ${GI_RANGE.toFixed(1)};
  let org = vec3u(k % ${AX}u, (k / ${AX}u) % ${AY}u, k / ${AX * AY}u) * 8u;
  for (var i = li; i < 512u; i += 64u) {
    let c = vec3u(i & 7u, (i >> 3u) & 7u, i >> 6u);
    let e = vec3f(f32(hi[i]) / 255.0, f32(hi[i + 512u]) / 127.0, f32(hi[i + 1024u]) / 127.0);
    let g = e * e * R;
    let w = curve((g.x * u.a.x + g.y * u.a.y) * u.c.y, u.b.y);
    let b = curve(g.z * u.a.z, u.b.z);
    let p = vec3f(c) * (3.0 / 7.0);
    let v = vec3f(loAt(0u, p), loAt(1u, p), loAt(2u, p)) * 2.0 - 1.0;
    let l = length(v);
    let ax = select(vec3f(0.0, 1.0, 0.0), v / l, l > 1e-3) * clamp(l * u.b.w, 0.02, 1.0);
    let vb = (vec3f(loAt(3u, p), loAt(4u, p), loAt(5u, p)) * 4.0 - 2.0) * u.c.z;
    let t = (vec2f(loAt(6u, p), loAt(7u, p)) * 2.0 - 1.0) * u.a.w + vec2f(u.c.w, -u.c.w);
    let o = vec3i(org + c);
    textureStore(oA, o, vec4f(sqrt(saturate(vec2f(w, b) / R)), saturate(t * 0.5 + 0.5)));
    textureStore(oB, o, vec4f(ax * 0.5 + 0.5, f32(hi[i + 1536u]) / 31.0));
    textureStore(oC, o, vec4f(saturate(vb * 0.25 + 0.5), 0.0));
  }
}`;

const URL_ = new URL('../../assets/gi/light.bin', import.meta.url);
let pending = null;
async function fetchCache() {
  const r = await fetch(URL_);
  if (!r.ok) throw new Error('gi: light file ' + r.status);
  return r;
}

export const prefetchCache = () =>
  (pending ||= (() => {
    let tell, fail;
    const count = new Promise((a, b) => {
      tell = a;
      fail = b;
    });
    count.catch(() => {});
    const body = (async () => {
      let r;
      try {
        r = await fetchCache();
      } catch {
        r = await fetchCache();
      }
      const rd = r.body.getReader();
      let head = new Uint8Array(0);
      while (head.length < 16) {
        const { done, value } = await rd.read();
        if (done) throw new Error('gi: short light file');
        const h = new Uint8Array(head.length + value.length);
        h.set(head);
        h.set(value, head.length);
        head = h;
      }
      const h = new Uint32Array(head.slice(0, 16).buffer);
      if (h[0] !== 0x32434947) throw new Error('gi: unknown light file');
      tell(h[1]);
      const rest = new ReadableStream({
        start(c) {
          c.enqueue(head.subarray(16));
        },
        async pull(c) {
          const { done, value } = await rd.read();
          if (done) c.close();
          else c.enqueue(value);
        },
      });
      const raw = new Uint8Array(
        await new Response(rest.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
      );
      if (raw.length !== h[2]) throw new Error('gi: damaged light file');
      return raw;
    })();
    body.catch((e) => {
      fail(e);
      pending = null;
    });
    return { count, body };
  })());

export async function loadCache(ctx, o) {
  const d = ctx.device || ctx.engine.device,
    t0 = performance.now();
  const pipeP = d.createComputePipelineAsync({
    label: 'gi.mix',
    layout: 'auto',
    compute: { module: d.createShaderModule({ label: 'gi.mix', code: MIX }), entryPoint: 'main' },
  });
  const P = prefetchCache();
  pending = null;
  const n = await P.count;
  const [X, Y, Z] = GI_DN;
  const T = GPUTextureUsage;
  const it = d.createTexture({
    label: 'gi.index',
    size: GI_DN,
    dimension: '3d',
    format: 'rgba8uint',
    usage: T.TEXTURE_BINDING | T.COPY_DST,
  });
  const dims = [AX * 8, AY * 8, Math.ceil(n / (AX * AY)) * 8];
  const out = [0, 1, 2].map((i) =>
    d.createTexture({
      label: 'gi.atlas' + i,
      size: dims,
      dimension: '3d',
      format: 'rgba8unorm',
      usage: T.TEXTURE_BINDING | T.STORAGE_BINDING,
    }),
  );
  const keep = !!ctx.options?.giTune;
  const stats = { bricks: n, ms: 0, mb: +((dims[0] * dims[1] * dims[2] * 12 + X * Y * Z * 4) / 1e6).toFixed(1) };
  let mix = null,
    sb = null,
    ub = null,
    dead = false;
  const ready = (async () => {
    const raw = await P.body;
    if (dead) return;
    const ind = new Uint8Array(X * Y * Z * 4);
    for (let k = 0; k < n; k++) {
      const x = raw[k * 4],
        y = raw[k * 4 + 1],
        z = raw[k * 4 + 2],
        l = raw[k * 4 + 3],
        s = 1 << l;
      const a = k % AX,
        b = ((k / AX) | 0) % AY,
        c = (k / (AX * AY)) | 0;
      for (let kk = z; kk < z + s; kk++)
        for (let j = y; j < y + s; j++)
          for (let i = x, q = ((kk * Y + j) * X + x) * 4; i < x + s; i++, q += 4) {
            ind[q] = a;
            ind[q + 1] = b;
            ind[q + 2] = c;
            ind[q + 3] = l;
          }
    }
    d.queue.writeTexture({ texture: it }, ind, { bytesPerRow: X * 4, rowsPerImage: Y }, GI_DN);
    const bytes = raw.byteLength - n * 4;
    sb = d.createBuffer({ size: (bytes + 3) & ~3, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true });
    new Uint8Array(sb.getMappedRange()).set(raw.subarray(n * 4));
    sb.unmap();
    ub = d.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const pipe = await pipeP;
    if (dead) return;
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ buffer: ub }, { buffer: sb }, ...out.map((t) => t.createView())].map((resource, binding) => ({
        binding,
        resource,
      })),
    });
    let key = '';
    mix = (o) => {
      const v = [
        o.ws * o.sun,
        o.wk * o.sun,
        ((o.wb * o.sun) / BAKED_SUN) * o.calB,
        o.bsat,
        o.pivot,
        o.gamma,
        o.gammaB,
        o.dirK,
        n,
        o.cal,
        o.leanK,
        o.warm,
      ];
      const kk = v.join();
      if (kk === key) return;
      key = kk;
      d.queue.writeBuffer(ub, 0, new Float32Array(v));
      const e = d.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, bg);
      const gx = Math.min(n, 1024);
      c.dispatchWorkgroups(gx, Math.ceil(n / gx));
      c.end();
      d.queue.submit([e.finish()]);
    };
    mix(o);
    if (!keep) {
      mix = null;
      d.queue.onSubmittedWorkDone().then(() => {
        sb.destroy();
        ub.destroy();
      });
    }
    stats.ms = Math.round(performance.now() - t0);
  })();
  ready.catch(() => {});
  return {
    dims,
    ready,
    update: keep ? (o) => mix?.(o) : null,
    stats,
    entries: [it, ...out].map((t, i) => ({ binding: 15 + i, resource: t.createView() })),
    dispose() {
      dead = true;
      [it, ...out].forEach((t) => t.destroy());
      sb?.destroy();
      ub?.destroy();
    },
  };
}
