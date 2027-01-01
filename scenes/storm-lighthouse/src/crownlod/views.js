import * as CAM from '../camera.js';
import { EDIT, SHOT_LIST } from '../core/edit.js';
import { TEAMS } from '../core/teams.js';
import { WORLD } from '../core/world.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

async function filmEdit() {
  let E = { EDIT, SHOT_LIST },
    alt = null;
  try {
    const src = await (await fetch(new URL('../scene.js', import.meta.url))).text();
    const load = (p) => import(new URL(p, new URL('../', import.meta.url)).href);
    const m = src.match(/import\s*\{[^}]*\bSHOT_LIST\b[^}]*\}\s*from\s*'(\.\/[^']+)'/);
    if (m && m[1] !== './core/edit.js') {
      const X = await load(m[1]);
      if (X.SHOT_LIST?.length) E = { EDIT: X.EDIT || EDIT, SHOT_LIST: X.SHOT_LIST };
    }
    const s = src.match(/const sampler = ([\w$]+)\.sample;/);
    if (s) {
      for (const im of src.matchAll(/import\s*\{\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*\}\s*from\s*'(\.\/[^']+)'/g))
        if ((im[2] || im[1]) === s[1]) alt = (await load(im[3]))[im[1]]?.sample || null;
    }
  } catch (e) {
    console.warn('[crownlod] using the host edit:', e?.message || e);
  }
  return { ...E, alt };
}
export async function filmCameras(ctx, total = 32) {
  const { EDIT, SHOT_LIST, alt } = await filmEdit();
  const rig = CAM;
  const sampler = alt || TEAMS.surge?.sample || (EDIT.rig === 'legacy' ? null : TEAMS.camera?.sample);
  const sensor = EDIT.sensorHeightMm ?? 24,
    impacts = ctx.services.impacts;
  const dur = SHOT_LIST.reduce((s, S) => s + (S.t1 - S.t0), 0) || 1,
    out = [];
  SHOT_LIST.forEach((S, i) => {
    const n = Math.max(3, Math.floor((total * (S.t1 - S.t0)) / dur));
    for (let k = 0; k < n; k++) {
      const t = S.t0 + ((S.t1 - S.t0) * (k + 0.02)) / (n - 1 + 0.04);
      let c;
      if (sampler) {
        c = { ...sampler(S, t, { impacts, world: WORLD, services: ctx.services, shot: S }) };
        c.fovY ??= 2 * Math.atan(sensor / 2 / (c.focalMm || 24));
        if (c.fovY > Math.PI) c.fovY *= Math.PI / 180;
      } else c = rig.authoredCamera(t, impacts);
      out.push(makeView(c.position, c.target, c.up || [0, 1, 0], c.fovY, t, i));
    }
  });
  return out.slice(0, 32);
}

export function makeView(position, target, up, fovY, t = 0, shot = 0) {
  const f = norm(sub(target, position)),
    r = norm(cross(f, up)),
    u = cross(r, f);
  return { t, shot, position: [...position], target: [...target], f, r, u, tan: Math.tan(fovY / 2), aspect: 16 / 9 };
}

function viewProj(v, margin) {
  const { f, r, u, position: p } = v,
    sy = 1 / (v.tan * margin),
    sx = sy / v.aspect,
    n = 1,
    fa = 3000;
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1];
  const Pm = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, fa / (n - fa), -1, 0, 0, (n * fa) / (n - fa), 0];
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let w = 0; w < 4; w++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += Pm[k * 4 + w] * V[c * 4 + k];
      o[c * 4 + w] = s;
    }
  return o;
}

const VIS = /* wgsl */ `
struct VU { m: mat4x4f, bit: vec4u };
@group(0) @binding(0) var<uniform> vu: VU;
@group(0) @binding(1) var<storage, read> pos: array<f32>;
@group(0) @binding(2) var<storage, read> idx: array<u32>;
struct O { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let v = idx[i] * 3u; var o: O; o.p = vu.m * vec4f(pos[v], pos[v + 1u], pos[v + 2u], 1.0); o.id = i / 3u + 1u; return o;
}
@fragment fn fs(i: O) -> @location(0) u32 { return i.id; }
`;
const MARK = /* wgsl */ `
struct VU { m: mat4x4f, bit: vec4u };
@group(0) @binding(0) var<uniform> vu: VU;
@group(0) @binding(1) var ids: texture_2d<u32>;
@group(0) @binding(2) var<storage, read_write> seen: array<atomic<u32>>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = textureDimensions(ids); if (g.x >= s.x || g.y >= s.y) { return; }
  let id = textureLoad(ids, vec2i(g.xy), 0).x; if (id > 0u) { atomicOr(&seen[id - 1u], vu.bit.x); }
}
`;

export async function visibility(d, P, T, views, { width = 1280, margin = 1.12 } = {}) {
  const nt = T.length / 3,
    H = Math.round((width * 9) / 16),
    U = GPUBufferUsage;
  const mk = (a) => {
    const b = d.createBuffer({ size: a.byteLength, usage: U.STORAGE, mappedAtCreation: true });
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    b.unmap();
    return b;
  };
  const pb = mk(P),
    ib = mk(T),
    sb = d.createBuffer({ size: nt * 4, usage: U.STORAGE | U.COPY_SRC }),
    rb = d.createBuffer({ size: nt * 4, usage: U.MAP_READ | U.COPY_DST });
  const ub = d.createBuffer({ size: 256 * views.length, usage: U.UNIFORM | U.COPY_DST });
  const data = new ArrayBuffer(256 * views.length);
  views.forEach((v, i) => {
    new Float32Array(data, i * 256, 16).set(viewProj(v, margin));
    new Uint32Array(data, i * 256 + 64, 1)[0] = (1 << i) >>> 0;
  });
  d.queue.writeBuffer(ub, 0, data);
  const mod = d.createShaderModule({ code: VIS, label: 'clodVis' });
  const [pipe, mark] = await Promise.all([
    d.createRenderPipelineAsync({
      label: 'clodVis',
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    d.createComputePipelineAsync({
      label: 'clodMark',
      layout: 'auto',
      compute: { module: d.createShaderModule({ code: MARK }), entryPoint: 'main' },
    }),
  ]);
  const col = d.createTexture({
    size: [width, H],
    format: 'r32uint',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const dep = d.createTexture({ size: [width, H], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const cv = col.createView(),
    dv = dep.createView(),
    enc = d.createCommandEncoder();
  views.forEach((v, i) => {
    const u = { buffer: ub, offset: i * 256, size: 80 };
    const g = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [u, { buffer: pb }, { buffer: ib }].map((resource, binding) => ({ binding, resource })),
    });
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: dv, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, g);
    p.draw(nt * 3);
    p.end();
    const c = enc.beginComputePass();
    c.setPipeline(mark);
    c.setBindGroup(
      0,
      d.createBindGroup({
        layout: mark.getBindGroupLayout(0),
        entries: [u, cv, { buffer: sb }].map((resource, binding) => ({ binding, resource })),
      }),
    );
    c.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(H / 8));
    c.end();
  });
  enc.copyBufferToBuffer(sb, 0, rb, 0, nt * 4);
  d.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const out = new Uint32Array(rb.getMappedRange().slice(0));
  for (const b of [pb, ib, sb, rb, ub, col, dep]) b.destroy();
  return out;
}
