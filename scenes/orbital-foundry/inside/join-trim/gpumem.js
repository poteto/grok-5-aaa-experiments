// Counts the GPU memory of live buffers and textures in this realm, for stats().gpuMB.
// Adapted from the exterior's lib/l1mem.js. Idempotent, and counts every device of the realm.
const KEY = '__joinTrimMem';

const bpp = (f) => {
  f = String(f || '');
  if (/^(bc1|bc4|etc2-rgb8|eac-r11)/.test(f)) return 0.5;
  if (/^(bc|etc2|eac|astc)/.test(f)) return 1;
  if (/^rgba32/.test(f)) return 16;
  if (/^(rgba16|rg32|depth32float-stencil8)/.test(f)) return 8;
  if (/^r8/.test(f) || f === 'stencil8') return 1;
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

export function track(win = globalThis) {
  if (win[KEY]) return win[KEY];
  if (!win.GPUDevice || !win.GPUBuffer || !win.GPUTexture) return null;
  const held = new WeakMap(),
    perDev = new Map();
  const m = {
    bytes: 0,
    peak: 0,
    buffers: 0,
    textures: 0,
    mb: () => Math.round(m.bytes / 1048576),
    peakMB: () => Math.round(m.peak / 1048576),
  };
  const add = (dev, o, n, k) => {
    if (!(n >= 0)) return o;
    let d = perDev.get(dev);
    if (!d) {
      d = { buffers: 0, textures: 0, dead: false };
      perDev.set(dev, d);
      try {
        dev.lost?.then(() => drop(dev));
      } catch {}
    }
    if (d.dead) return o;
    held.set(o, [d, n, k]);
    d[k] += n;
    m[k] += n;
    m.bytes += n;
    if (m.bytes > m.peak) m.peak = m.bytes;
    return o;
  };
  const drop = (dev) => {
    const d = perDev.get(dev);
    if (!d || d.dead) return;
    d.dead = true;
    m.buffers -= d.buffers;
    m.textures -= d.textures;
    m.bytes -= d.buffers + d.textures;
    d.buffers = d.textures = 0;
    perDev.delete(dev);
  };
  const D = win.GPUDevice.prototype,
    cb = D.createBuffer,
    ct = D.createTexture,
    dd = D.destroy;
  D.createBuffer = function (d) {
    const o = cb.call(this, d);
    return add(this, o, d?.size, 'buffers');
  };
  D.createTexture = function (d) {
    const o = ct.call(this, d);
    try {
      add(this, o, texBytes(d), 'textures');
    } catch {}
    return o;
  };
  D.destroy = function () {
    drop(this);
    return dd.call(this);
  };
  for (const P of [win.GPUBuffer.prototype, win.GPUTexture.prototype]) {
    const x = P.destroy;
    P.destroy = function () {
      const h = held.get(this);
      if (h) {
        held.delete(this);
        const [d, n, k] = h;
        if (!d.dead) {
          d[k] -= n;
          m[k] -= n;
          m.bytes -= n;
        }
      }
      return x.call(this);
    };
  }
  win[KEY] = m;
  return m;
}

export const gpuMB = () => (globalThis[KEY] || track())?.mb() ?? 0;
track();
