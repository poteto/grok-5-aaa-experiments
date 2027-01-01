export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function sfc32(a, b, c, d) {
  return function () {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}
export function createRandom(seed, stream = '') {
  const s =
    (typeof seed === 'string' ? hashString(seed) : seed >>> 0) ^ Math.imul(hashString(String(stream)), 0x9e3779b1);
  let x = s >>> 0;
  const split = () => {
    x = (x + 0x9e3779b9) >>> 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
  const next = sfc32(split(), split(), split(), split());
  for (let i = 0; i < 12; i++) next();
  const rng = () => next();
  rng.range = (a, b) => a + (b - a) * next();
  rng.int = (a, b) => a + Math.floor(next() * (b - a + 1));
  rng.pick = (arr) => arr[Math.floor(next() * arr.length)];
  rng.sign = () => (next() < 0.5 ? -1 : 1);
  rng.bool = (p = 0.5) => next() < p;
  rng.gauss = (mean = 0, sd = 1) => {
    const u = Math.max(next(), 1e-12),
      v = next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  rng.onSphere = () => {
    const z = next() * 2 - 1,
      a = next() * Math.PI * 2,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  };
  rng.inSphere = () => {
    const p = rng.onSphere(),
      r = Math.cbrt(next());
    return [p[0] * r, p[1] * r, p[2] * r];
  };
  rng.inDisc = () => {
    const r = Math.sqrt(next()),
      a = next() * Math.PI * 2;
    return [r * Math.cos(a), r * Math.sin(a)];
  };
  rng.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  rng.fork = (name) => createRandom(s, name);
  return rng;
}
export function noise1(x, seed = 0) {
  const i = Math.floor(x),
    f = x - i;
  const h = (n) => {
    let k = Math.imul(n ^ Math.imul(seed, 0x27d4eb2d), 0x165667b1);
    k = Math.imul(k ^ (k >>> 15), 0x85ebca6b);
    k ^= k >>> 13;
    return ((k >>> 0) / 4294967296) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
export function loopNoise1(x, period, seed = 0) {
  const i = Math.floor(x),
    f = x - i;
  const w = (n) => ((n % period) + period) % period;
  const h = (n) => {
    let k = Math.imul(w(n) ^ Math.imul(seed, 0x27d4eb2d), 0x165667b1);
    k = Math.imul(k ^ (k >>> 15), 0x85ebca6b);
    k ^= k >>> 13;
    return ((k >>> 0) / 4294967296) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
