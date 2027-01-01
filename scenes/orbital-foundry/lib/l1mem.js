//
let bytes = 0,
  on = false;
const held = new WeakMap();
const bpp = (f) => {
  if (/^(bc1|bc4)/.test(f)) return 0.5;
  if (/^bc/.test(f)) return 1;
  if (/^rgba32/.test(f)) return 16;
  if (/^(rgba16|rg32|depth32float-stencil8)/.test(f)) return 8;
  if (/^(r8)/.test(f) || f === 'stencil8') return 1;
  if (/^(rg8|r16|depth16)/.test(f)) return 2;
  return 4;
};
function texBytes(d) {
  const s = d.size,
    w = s.width ?? s[0],
    h = s.height ?? s[1] ?? 1,
    z = s.depthOrArrayLayers ?? s[2] ?? 1,
    b = bpp(d.format);
  let n = 0;
  for (let i = 0; i < (d.mipLevelCount || 1); i++)
    n += Math.max(1, w >> i) * Math.max(1, h >> i) * (d.dimension === '3d' ? Math.max(1, z >> i) : z);
  return n * b * (d.sampleCount || 1);
}
let dev = null;
export function track(device) {
  dev = device;
  bytes = 0;
  if (on) return;
  on = true;
  const D = GPUDevice.prototype,
    cb = D.createBuffer,
    ct = D.createTexture;
  const add = (o, n) => {
    held.set(o, n);
    bytes += n;
    return o;
  };
  D.createBuffer = function (d) {
    const o = cb.call(this, d);
    return this === dev ? add(o, d.size) : o;
  };
  D.createTexture = function (d) {
    const o = ct.call(this, d);
    if (this !== dev) return o;
    try {
      add(o, texBytes(d));
    } catch {}
    return o;
  };
  for (const P of [GPUBuffer.prototype, GPUTexture.prototype]) {
    const x = P.destroy;
    P.destroy = function () {
      const n = held.get(this);
      if (n !== undefined) {
        bytes -= n;
        held.delete(this);
      }
      return x.call(this);
    };
  }
}
export const gpuMB = (globalThis.__l1mem = () => Math.round(bytes / 1048576));
