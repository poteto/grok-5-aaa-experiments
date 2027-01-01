import { createBuffer, shader } from '../../engine/gpu.js';

export const SKIN_LIGHT = { maxPxPerVert: 8, ring: 2 };

export function splitSkin(mesh, index, n, ring = SKIN_LIGHT.ring) {
  if (mesh.byteLength !== n * 96) return null;
  const f = new Float32Array(mesh),
    u = new Uint32Array(mesh),
    soft = new Uint8Array(n);
  for (let v = 0; v < n; v++) if (Math.round(f[v * 24 + 3]) === 0 && !(u[v * 24 + 15] & 255)) soft[v] = 1;
  const I = index instanceof Uint32Array ? index : new Uint32Array(index);
  for (let k = 0; k < ring; k++) {
    const nx = soft.slice();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      if (!soft[a] || !soft[b] || !soft[c]) nx[a] = nx[b] = nx[c] = 0;
    }
    soft.set(nx);
  }
  const out = new Uint32Array(I.length),
    used = new Uint8Array(n);
  let h = 0,
    e = I.length;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (soft[a] && soft[b] && soft[c]) {
      out[h++] = a;
      out[h++] = b;
      out[h++] = c;
      used[a] = used[b] = used[c] = 1;
    } else {
      e -= 3;
      out[e] = a;
      out[e + 1] = b;
      out[e + 2] = c;
    }
  }
  if (h < I.length * 0.3) return null;
  const list = [];
  for (let v = 0; v < n; v++) if (used[v]) list.push(v);
  let len = 0,
    m = 0;
  for (let t = 0; t < h; t += 3 * 97) {
    const a = out[t] * 24,
      b = out[t + 1] * 24;
    len += Math.hypot(f[a] - f[b], f[a + 1] - f[b + 1], f[a + 2] - f[b + 2]);
    m++;
  }
  return { index: out, nSoft: h, list: new Uint32Array(list), spacing: len / m };
}

export function skinKernels(code, count) {
  const vs = '@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {',
    fs = /@fragment fn fs\(i: VO\) -> MOut \{([\s\S]*?)\n\}/;
  const st = /struct VO \{([\s\S]*?)\};/.exec(code),
    fm = fs.exec(code);
  if (!code.includes(vs) || !st || !fm || !/fn body\(i: VO\) -> vec4f/.test(code)) return null;
  if (/\b(dpdx|dpdy|fwidth|textureSample|front_facing)\b|\bdiscard\b|\bi\.pos\b/.test(code)) return null;
  const plain = code
    .replace(vs, 'fn vs(i: u32) -> VO {')
    .replace(fm[0], `fn skinOut(i: VO) -> MOut {${fm[1]}\n}`)
    .replace(st[0], 'struct VO {' + st[1].replace(/@(builtin|location|interpolate)\([^)]*\)/g, '') + '};');
  const compute =
    plain +
    /* wgsl */ `
@group(3) @binding(3) var<storage, read> skinList: array<u32>;
@group(3) @binding(4) var<storage, read_write> skinLit: array<vec4u>;
@compute @workgroup_size(64) fn skinMain(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${count}u) { return; }
  let v = skinList[g.x];
  let o = skinOut(vs(v));
  skinLit[v] = vec4u(pack2x16float(o.c.xy), pack2x16float(o.c.zw), pack2x16float(o.a.xy), pack2x16float(o.a.zw));
}`;
  const draw = /* wgsl */ `
@group(3) @binding(0) var<storage, read> skin: array<vec4f>;
@group(3) @binding(1) var<storage, read> skinLit: array<vec4u>;
struct KV { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) a: vec4f };
struct KO { @location(0) c: vec4f, @location(1) a: vec4f };
@vertex fn vs(@builtin(vertex_index) v: u32) -> KV {
  let q = skinLit[v];
  return KV(frame.viewProj * vec4f(skin[v * 6u].xyz, 1.0), vec4f(unpack2x16float(q.x), unpack2x16float(q.y)), vec4f(unpack2x16float(q.z), unpack2x16float(q.w)));
}
@fragment fn fs(i: KV) -> KO { return KO(i.c, i.a); }`;
  return { compute, draw };
}

export function prepareSkin(ctx, P, bodyWGSL, { LL, skinB, restB, boneB, targets, depth }) {
  const o = ctx.options.skinLight ?? SKIN_LIGHT;
  if (!o) return null;
  const opt = { ...SKIN_LIGHT, ...(o === true ? {} : o) },
    r = ctx.renderer,
    dev = r.device;
  const S = splitSkin(P.mesh, P.index, P.n, opt.ring);
  if (!S) return null;
  const K = skinKernels(bodyWGSL, S.list.length);
  if (!K) return null;
  const CS = GPUShaderStage.COMPUTE,
    VS = GPUShaderStage.VERTEX,
    ST = GPUBufferUsage.STORAGE;
  const lay = (vis, t) =>
    dev.createBindGroupLayout({ entries: t.map((type, binding) => ({ binding, visibility: vis, buffer: { type } })) });
  const bg = (layout, b) =>
    dev.createBindGroup({ layout, entries: b.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const LB = lay(CS, ['read-only-storage', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'storage']),
    LD = lay(VS, ['read-only-storage', 'read-only-storage']);
  const lit = dev.createBuffer({ size: P.n * 16, usage: ST, label: 'skinLit' });
  const gB = bg(LB, [skinB, restB, boneB, createBuffer(dev, S.list, ST, 'skinList'), lit]),
    gD = bg(LD, [skinB, lit]);
  const ib = createBuffer(dev, S.index, GPUBufferUsage.INDEX, 'skinIdx');
  const dm = shader(dev, r.commonWGSL + K.draw, 'skinDraw');
  const api = {
    ready: false,
    on: false,
    select(f, pxm, ctr, R, dbg) {
      this.on = this.ready && !dbg;
      if (this.on) {
        const z =
          (ctr[0] - f.cam.position[0]) * f.fwd[0] +
          (ctr[1] - f.cam.position[1]) * f.fwd[1] +
          (ctr[2] - f.cam.position[2]) * f.fwd[2];
        this.on = pxm / Math.max(0.1, z - R * 0.4) < this.maxPpm;
      }
      return this.on;
    },
    maxPpm: opt.maxPxPerVert / Math.max(S.spacing, 1e-4),
    encode(c) {
      c.setPipeline(api.pc);
      c.setBindGroup(3, gB);
      c.dispatchWorkgroups(Math.ceil(S.list.length / 64));
    },
    draw(p, pBody, gLight, gBody) {
      p.setPipeline(api.pd);
      p.setBindGroup(2, gLight);
      p.setBindGroup(3, gD);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(S.nSoft);
      p.setPipeline(pBody);
      p.setBindGroup(3, gBody);
      p.drawIndexed(S.index.length - S.nSoft, 1, S.nSoft);
    },
    done: Promise.all([
      dev.createComputePipelineAsync({
        label: 'skinLight',
        layout: r.pipelineLayout([LL, LB]),
        compute: {
          module: dev.createShaderModule({ code: r.commonWGSL + K.compute, label: 'heroBody' }),
          entryPoint: 'skinMain',
        },
      }),
      dev.createRenderPipelineAsync({
        label: 'skinDraw',
        layout: r.pipelineLayout([LL, LD]),
        vertex: { module: dm, entryPoint: 'vs' },
        fragment: { module: dm, entryPoint: 'fs', targets },
        depthStencil: depth,
        multisample: { count: 4 },
      }),
    ]).then(
      ([a, b]) => {
        api.pc = a;
        api.pd = b;
        api.ready = true;
      },
      (e) => console.warn('[skinLight] off:', e.message),
    ),
  };
  return api;
}
