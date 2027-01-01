const bpp = (f) =>
  /rgba32/.test(f)
    ? 16
    : /rgba16|rg32/.test(f)
      ? 8
      : /^(r8|bc|etc|astc)/.test(f)
        ? 1
        : /^(rg8|r16|depth16)/.test(f)
          ? 2
          : 4;
const held = new WeakMap();
let hooked = false;

export function countMemory(d) {
  const M = { bytes: 0 };
  if (!hooked) {
    hooked = true;
    for (const C of [GPUBuffer, GPUTexture]) {
      const f = C.prototype.destroy;
      C.prototype.destroy = function () {
        const h = held.get(this);
        if (h) {
          h[0].bytes -= h[1];
          held.delete(this);
        }
        return f.call(this);
      };
    }
  }
  const cb = d.createBuffer,
    ct = d.createTexture;
  const note = (o, n) => {
    M.bytes += n;
    held.set(o, [M, n]);
    return o;
  };
  d.createBuffer = function (x) {
    return note(cb.call(d, x), x.size);
  };
  d.createTexture = function (x) {
    const t = ct.call(d, x),
      z = x.size,
      w = z.width ?? z[0],
      h = z.height ?? z[1] ?? 1,
      l = z.depthOrArrayLayers ?? z[2] ?? 1;
    return note(t, w * h * l * bpp(x.format) * (x.sampleCount || 1) * ((x.mipLevelCount || 1) > 1 ? 1.333 : 1));
  };
  return M;
}
