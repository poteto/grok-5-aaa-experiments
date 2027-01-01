const SCOPE = /\/parts\/interior\//;
const LIMIT = { data: 0.4, normal: 0.36 };
const CHANS = { data: ['rough', 'ao', 'metal', 'mask', 'mask2', 'mask3'], normal: ['nx', 'ny', 'height'] };

export const trims = (base) => SCOPE.test(String(base || ''));

export function trimPlanes(planes, layers, w, h, unaligned) {
  if (layers.length !== 1 || w * h < 1 << 20) return planes;
  const L = layers[0];
  if (!unaligned && ((w >> 1) & 3 || (h >> 1) & 3)) return planes;
  return planes.map((p) => {
    if (!p || !LIMIT[p.name] || p.skip) return p;
    let a = 0;
    for (const k of CHANS[p.name]) {
      const c = L.ch[k];
      if (Array.isArray(c)) {
        const s = L.srcs[c[0]];
        if (!s?.w) return p;
        a = Math.max(a, s.w * s.h);
      }
    }
    return a > 0 && a / (w * h) <= LIMIT[p.name] ? { ...p, skip: 1, loose: true } : p;
  });
}
