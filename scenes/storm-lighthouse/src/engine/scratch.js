const pools = new WeakMap();

function take(dev, key, make) {
  let P = pools.get(dev);
  if (!P) pools.set(dev, (P = new Map()));
  let e = P.get(key);
  if (!e) P.set(key, (e = { r: make(), n: 0 }));
  e.n++;
  let mine = true;
  return [
    e.r,
    () => {
      if (!mine) return;
      mine = false;
      if (--e.n === 0) {
        P.delete(key);
        e.r.destroy();
      }
    },
  ];
}

export function scratchTexture(dev, slot, desc) {
  const [t, destroy] = take(dev, [slot, desc.size, desc.format, desc.usage].join(), () => dev.createTexture(desc));
  return { width: t.width, height: t.height, format: t.format, createView: (d) => t.createView(d), destroy };
}

export const scratchBuffer = (dev, slot, size, usage = GPUBufferUsage.STORAGE, room = 0) => {
  size = Math.ceil(Math.max(16, size, room) / 16) * 16;
  if (LOOSE[slot]) return loose(dev, LOOSE[slot], size, usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
  return take(dev, [slot, 'b', size, usage].join(), () => dev.createBuffer({ size, usage }));
};

const LOOSE = { grid0: 'pass', splatMid: 'pass', drift: 'pass', splat: 'splat' };
function loose(dev, kind, size, usage) {
  let P = pools.get(dev);
  if (!P) pools.set(dev, (P = new Map()));
  let key = null,
    e = null;
  for (const [k, q] of P)
    if (q.kind === kind && q.r.size >= size && (q.r.usage & usage) === usage && (!e || q.r.size < e.r.size)) {
      key = k;
      e = q;
    }
  if (!e) {
    key = {};
    if (kind === 'pass') size = Math.max(size, 260000 * 64);
    P.set(key, (e = { kind, r: dev.createBuffer({ size, usage }), n: 0 }));
  }
  e.n++;
  let mine = true;
  return [
    e.r,
    () => {
      if (!mine) return;
      mine = false;
      if (--e.n === 0) {
        P.delete(key);
        e.r.destroy();
      }
    },
  ];
}
