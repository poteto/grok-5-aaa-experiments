import * as __sh from './speed-host.js';
import { sub, cross, norm, dot, VF, renorm } from './mesh.js';
import { pruneWGSL } from '../snap/wgsl-dce.js';

const _modSrc = new WeakMap();
const _vpreCache = new WeakMap();
let _vpreInstalled = false;
function installVpreDCE() {
  if (_vpreInstalled || typeof GPUDevice === 'undefined' || !GPUDevice.prototype) return;
  _vpreInstalled = true;
  const P = GPUDevice.prototype;
  const origMod = P.createShaderModule;
  P.createShaderModule = function (desc) {
    const m = origMod.call(this, desc);
    if (m && desc && typeof desc.code === 'string') _modSrc.set(m, { code: desc.code, label: desc.label || '' });
    return m;
  };
  const origPipe = P.createRenderPipelineAsync;
  P.createRenderPipelineAsync = function (desc) {
    if (desc && !desc.fragment && desc.vertex && desc.vertex.module && desc.vertex.entryPoint === 'vpre') {
      const src = _modSrc.get(desc.vertex.module);
      if (src && src.code.length > 12000) {
        let pm = _vpreCache.get(desc.vertex.module);
        if (!pm) {
          const pruned = pruneWGSL(src.code, 'vpre');
          pm =
            pruned.length < src.code.length * 0.7
              ? this.createShaderModule({ code: pruned, label: (src.label || 'vpre') + '-vpre' })
              : desc.vertex.module;
          _vpreCache.set(desc.vertex.module, pm);
        }
        return origPipe.call(this, { ...desc, vertex: { ...desc.vertex, module: pm } });
      }
    }
    return origPipe.call(this, desc);
  };
}
installVpreDCE();

export async function getDevice() {
  if (__sh.SH.device) {
    const __d = await __sh.takeDevice(getDevice);
    if (__d) return __d;
  }
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!a) throw new Error('no WebGPU adapter');
  const L = a.limits;
  const base = {
    maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 1 << 30),
    maxBufferSize: Math.min(L.maxBufferSize, 1 << 30),
    maxStorageBuffersPerShaderStage: Math.min(L.maxStorageBuffersPerShaderStage, 10),
  };
  const more = {
    ...base,
    maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 4294967292),
    maxBufferSize: Math.min(L.maxBufferSize, 4294967292),
  };
  for (const [k, cap] of [
    ['maxTextureDimension2D', 16384],
    ['maxTextureArrayLayers', 2048],
    ['maxSampledTexturesPerShaderStage', 32],
    ['maxStorageBuffersPerShaderStage', 16],
    ['maxInterStageShaderVariables', 28],
    ['maxUniformBufferBindingSize', 65536],
    ['maxColorAttachmentBytesPerSample', 64],
    ['maxStorageTexturesPerShaderStage', 8],
    ['maxComputeWorkgroupStorageSize', 32768],
    ['maxComputeInvocationsPerWorkgroup', 1024],
    ['maxComputeWorkgroupSizeX', 1024],
    ['maxComputeWorkgroupSizeY', 1024],
  ])
    if (L[k]) more[k] = Math.min(L[k], cap);
  const feat = [
    'float32-filterable',
    'float32-blendable',
    'rg11b10ufloat-renderable',
    'shader-f16',
    'timestamp-query',
    'indirect-first-instance',
  ].filter((f) => a.features.has(f));
  let d;
  try {
    d = await a.requestDevice({ requiredLimits: more, requiredFeatures: feat });
  } catch (e) {
    d = await (
      await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    ).requestDevice({ requiredLimits: base });
  }
  d.addEventListener('uncapturederror', (e) => console.error('gpu: ' + e.error.message));
  return d;
}

export function shareDevice(dev) {
  const made = [];
  const track = (name) => (desc) => {
    const o = dev[name](desc);
    made.push(o);
    return o;
  };
  const own = {
    createBuffer: track('createBuffer'),
    createTexture: track('createTexture'),
    destroy: () => {
      made.forEach((o) => o.destroy());
      made.length = 0;
    },
  };
  return new Proxy(dev, {
    get: (o, k) => {
      if (k in own) return own[k];
      const v = o[k];
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
}
export function buf(d, data, usage = GPUBufferUsage.STORAGE) {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const b = d.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
}
export async function readBuf(d, b, size = b.size) {
  const r = d.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const e = d.createCommandEncoder();
  e.copyBufferToBuffer(b, 0, r, 0, size);
  d.queue.submit([e.finish()]);
  await r.mapAsync(GPUMapMode.READ);
  const o = r.getMappedRange().slice(0);
  r.destroy();
  return o;
}
export async function shader(d, code, label = 'shader') {
  const m = d.createShaderModule({ code, label });
  const info = await m.getCompilationInfo();
  const err = info.messages.filter((x) => x.type === 'error');
  if (err.length)
    throw new Error(
      label +
        ': ' +
        err
          .slice(0, 6)
          .map((x) => `${x.lineNum}: ${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
          .join('\n'),
    );
  return m;
}
export function basis(cam) {
  const f = norm(sub(cam.target, cam.position));
  if (cam.up || cam.roll) {
    let r = norm(cross(f, cam.up || (Math.abs(f[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0]))),
      u = cross(r, f);
    if (cam.roll) {
      const c = Math.cos(cam.roll),
        s = Math.sin(cam.roll),
        r2 = [0, 1, 2].map((k) => r[k] * c + u[k] * s);
      u = [0, 1, 2].map((k) => u[k] * c - r[k] * s);
      r = r2;
    }
    return { f, r, u };
  }
  const r = norm(cross(f, Math.abs(f[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0]));
  return { f, r, u: cross(r, f) };
}

export function viewProj(cam, aspect, near = 0.05) {
  const { f, r, u } = basis(cam),
    p = cam.position,
    t = 1 / Math.tan(cam.fovY / 2);
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1];
  const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, 0, -1, 0, 0, near, 0];
  if (cam.shift) {
    P[8] = -cam.shift[0];
    P[9] = -cam.shift[1];
  }
  return m4(P, V);
}
export function m4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

export function packMovers(movers) {
  let nv = 0,
    ni = 0;
  for (const a of movers) {
    nv += a.mesh.nv;
    ni += a.mesh.ni;
  }
  const v = new Float32Array(Math.max(1, nv) * VF),
    idx = new Uint32Array(Math.max(3, ni)),
    out = new Float32Array(Math.max(1, nv) * 6);
  const parts = [];
  let ov = 0,
    oi = 0;
  for (const a of movers) {
    const d = a.mesh.data();
    v.set(d.v, ov * VF);
    for (let i = 0; i < d.ni; i++) idx[oi + i] = d.idx[i] + ov;
    parts.push({ a, ov, oi, ni: d.ni, nv: d.nv, tmp: new Float32Array(d.nv * 6) });
    ov += d.nv;
    oi += d.ni;
  }
  const place = (t, o = out) => {
    for (const p of parts) {
      p.a.place(t, p.tmp);
      o.set(p.tmp, p.ov * 6);
    }
    return o;
  };
  const bounds = (o = out) => {
    for (const p of parts) {
      if (!p.nv) continue;
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9;
      const st = Math.max(1, p.nv >> 6) * 6;
      for (let w = p.ov * 6, e = (p.ov + p.nv) * 6; w < e; w += st) {
        const x = o[w],
          y = o[w + 1],
          z = o[w + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      const m = p.a.pad ?? 0.6;
      p.lo = [x0 - m, y0 - m, z0 - m];
      p.hi = [x1 + m, y1 + m, z1 + m];
    }
  };
  return { v, idx, nv, ni, place, parts, bounds };
}
export function atlasTexture(d, S) {
  const n = S.atlas ? S.atlas.size : 4;
  const t = d.createTexture({
    size: [n, n],
    format: 'rgba8unorm-srgb',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  if (S.atlas) d.queue.copyExternalImageToTexture({ source: S.atlas.canvas }, { texture: t }, [n, n]);
  return t;
}
__sh.SH.has.device = 1;
