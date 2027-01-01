import { SHARED_STRUCTS } from './gbuf.js';
import { R, warn } from './lod_in_reg.js';
const BASE =
  SHARED_STRUCTS +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(1) var<storage, read> pos: array<f32>;
@group(0) @binding(2) var<storage, read> idx: array<u32>;
@group(0) @binding(3) var<storage, read> xf: array<vec4f>;
@vertex fn lift_vs(@builtin(vertex_index) k: u32, @builtin(instance_index) n: u32) -> @builtin(position) vec4f {
  let v = idx[k] * 3u; let h = vec4f(pos[v], pos[v + 1u], pos[v + 2u], 1.0);
  return OF.vp * vec4f(dot(xf[n * 3u], h), dot(xf[n * 3u + 1u], h), dot(xf[n * 3u + 2u], h), 1.0);
}`;
/*                                                                             */
export const LIFT = /* wgsl */ `
struct LK { first: u32, on: u32, reach: f32, bias: f32 };
@group(0) @binding(8) var<uniform> lk: LK;
@group(0) @binding(9) var lbase: texture_depth_2d;
fn lifted(px: vec2i, v: vec2u, d: f32) -> f32 {
  if (lk.on == 0u || v.x == 0u || v.y < lk.first) { return d; }
  let h = px / 2; let m = vec2i(textureDimensions(lbase)) - 1; let z0 = textureLoad(lbase, min(h, m), 0);
  if (z0 <= 0.0) { return d; }
  let b = OF.fwd.w / z0; let gap = d - b;
  if (gap > lk.reach || gap < -lk.bias * 4.0) { return d; }
  return max(min(d, b) - lk.bias, OF.fwd.w);
}`;
const FIX =
  SHARED_STRUCTS +
  LIFT +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> OF: OfFrame;
@group(0) @binding(2) var vis: texture_2d<u32>;
@group(0) @binding(4) var depth: texture_storage_2d<r32float, read_write>;
@compute @workgroup_size(8, 8) fn lift_on(@builtin(global_invocation_id) g: vec3u) {
  let sz = textureDimensions(vis); if (g.x >= sz.x || g.y >= sz.y) { return; }
  let px = vec2i(g.xy); if (textureLoad(lbase, min(px / 2, vec2i(textureDimensions(lbase)) - 1), 0) <= 0.0) { return; }
  let d = textureLoad(depth, px).x; let n = lifted(px, textureLoad(vis, px, 0).xy, d);
  if (n != d) { textureStore(depth, px, vec4f(n)); }
}`;
let P = null,
  dev = null,
  ready = null;
export function liftPipes(device) {
  if (dev === device) return ready;
  dev = device;
  P = null;
  const a = device.createShaderModule({ label: 'lod lift base', code: BASE }),
    b = device.createShaderModule({ label: 'lod lift', code: FIX });
  return (ready = Promise.all([
    device.createRenderPipelineAsync({
      label: 'lift_vs',
      layout: 'auto',
      vertex: { module: a, entryPoint: 'lift_vs' },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    device.createComputePipelineAsync({
      label: 'lift_on',
      layout: 'auto',
      compute: { module: b, entryPoint: 'lift_on' },
    }),
  ]).then(
    ([vs, on]) => {
      P = { vs, on };
    },
    (e) => warn('shadow lift unavailable', e),
  ));
}
/*                                                                              */
export function makeLift(device, frameBuf, scene, first) {
  const cfg = R.cfg,
    MAXX = 256,
    X = new Float32Array(MAXX * 12),
    U = GPUBufferUsage;
  const xb = device.createBuffer({ label: 'lod lift x', size: X.byteLength, usage: U.STORAGE | U.COPY_DST });
  const kb = device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
    K = new ArrayBuffer(16),
    KU = new Uint32Array(K),
    KF = new Float32Array(K);
  let calls = [],
    nx = 0,
    T = null,
    vis = null,
    g = null,
    done = false,
    tris = 0;
  const set = (on) => {
    KU[0] = first;
    KU[1] = on;
    KF[2] = cfg.liftReach ?? 0.06;
    KF[3] = cfg.liftBias ?? 0.0015;
    device.queue.writeBuffer(kb, 0, K);
  };
  const L = {
    kb,
    begin() {
      calls = [];
      nx = 0;
      done = false;
      tris = 0;
    },
    get tris() {
      return tris;
    },
    /*                                                                              */
    slot(F, o, ox, oy, oz) {
      if (nx >= MAXX) return -1;
      const s = nx * 12;
      for (let i = 0; i < 12; i++) X[s + i] = F[o + i];
      X[s + 3] += ox;
      X[s + 7] += oy;
      X[s + 11] += oz;
      return nx++;
    },
    add(s, first, n) {
      if (s < 0 || !n) return;
      tris += n / 3;
      const m = calls.length;
      if (m && calls[m - 1] === s && calls[m - 3] + calls[m - 2] === first) calls[m - 2] += n;
      else calls.push(first, n, s);
    },
    target(t, v) {
      T = t;
      vis = v;
      if (!P || !T?.views?.depth || !vis || (g && g.T === T && g.vis === vis)) return;
      g?.z.destroy();
      const z = device.createTexture({
          label: 'lod lift z',
          size: [T.width >> 1, T.height >> 1],
          format: 'depth32float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
        zv = z.createView();
      const bg = (p, e) =>
        device.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: e.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        });
      g = {
        T,
        vis,
        z,
        zv,
        desc: {
          label: 'lod lift',
          colorAttachments: [],
          depthStencilAttachment: { view: zv, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
        },
        a: bg(P.vs, [
          [0, frameBuf],
          [1, scene.bs[0]],
          [2, scene.bs[2]],
          [3, xb],
        ]),
        b: bg(P.on, [
          [0, frameBuf],
          [2, vis],
          [4, T.views.depth],
          [8, kb],
          [9, zv],
        ]),
      };
    },
    view: () => g?.zv,
    /*                                                                     */
    base(enc) {
      if (!P || !g || !calls.length || cfg.lift === false) {
        set(0);
        return false;
      }
      set(1);
      device.queue.writeBuffer(xb, 0, X, 0, nx * 12);
      const rp = enc.beginRenderPass(g.desc);
      rp.setPipeline(P.vs);
      rp.setBindGroup(0, g.a);
      for (let i = 0; i < calls.length; i += 3) rp.draw(calls[i + 1], 1, calls[i], calls[i + 2]);
      rp.end();
      return (done = true);
    },
    on(enc) {
      if (done) return true;
      if (!L.base(enc)) return false;
      const p = enc.beginComputePass({ label: 'lod lift on' });
      p.setPipeline(P.on);
      p.setBindGroup(0, g.b);
      p.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      p.end();
      return true;
    },
    off() {
      return done;
    },
    dispose() {
      g?.z.destroy();
      xb.destroy();
      kb.destroy();
    },
  };
  return L;
}
export const liftOn = (enc) => {
  try {
    return !!R.sys?.lift?.on(enc);
  } catch (e) {
    warn('shadow lift failed', e);
    return false;
  }
};
export const liftOff = (enc) => !!R.sys?.lift?.off(enc);
