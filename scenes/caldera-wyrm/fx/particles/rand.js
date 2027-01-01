export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function makeRng(seed) {
  let s = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0 || 0x1234567;
  const r = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 8; i++) r();
  r.range = (a, b) => a + (b - a) * r();
  const GT = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) GT[i] = (r() + r() + r() + r() - 2) * 1.2;
  r.gauss = () => GT[(r() * 4096) | 0];
  return r;
}

export function makeNoise(seed) {
  const R = makeRng(seed),
    T = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) T[i] = R() * 2 - 1;
  const at = (i, j) => T[(Math.imul(i, 73) + Math.imul(j, 151) + ((Math.imul(i, j) >> 2) & 255)) & 1023];
  const n2 = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = at(i, j),
      b = at(i + 1, j),
      c = at(i, j + 1),
      d = at(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  return n2;
}
