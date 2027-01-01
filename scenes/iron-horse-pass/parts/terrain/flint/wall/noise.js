export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const G = new Float32Array(512);
for (let i = 0; i < 256; i++) {
  G[i * 2] = Math.cos(i * 2.39996);
  G[i * 2 + 1] = Math.sin(i * 2.39996);
}
const PM = new Uint8Array(512);
{
  const r = rng(7);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PM[i] = p[i & 255];
}
export function gn(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    X = xi & 255,
    Y = yi & 255;
  const a = PM[PM[X] + Y] * 2,
    b = PM[PM[X + 1] + Y] * 2,
    c = PM[PM[X] + Y + 1] * 2,
    d = PM[PM[X + 1] + Y + 1] * 2;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const n0 = G[a] * fx + G[a + 1] * fy,
    n1 = G[b] * (fx - 1) + G[b + 1] * fy,
    n2 = G[c] * fx + G[c + 1] * (fy - 1),
    n3 = G[d] * (fx - 1) + G[d + 1] * (fy - 1);
  return 1.5 * ((n0 + (n1 - n0) * u) * (1 - v) + (n2 + (n3 - n2) * u) * v);
}
export function fbm(x, y, o = 4, g = 0.55) {
  let s = 0,
    a = 1,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * gn(x, y);
    n += a;
    a *= g;
    const t = x * 1.6 - y * 1.2;
    y = x * 1.2 + y * 1.6 + 3.1;
    x = t + 1.7;
  }
  return (s / n) * 1.6;
}
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ss = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
export function blur(A, w, h, r, it = 2) {
  r = Math.max(1, Math.round(r));
  let a = Float32Array.from(A),
    b = new Float32Array(A.length);
  const k = 1 / (2 * r + 1),
    acc = new Float64Array(w);
  for (let n = 0; n < it; n++) {
    for (let j = 0; j < h; j++) {
      const o = j * w;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
      for (let i = 0; i < w; i++) {
        b[o + i] = s * k;
        s += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    acc.fill(0);
    for (let j = -r; j <= r; j++) {
      const o = Math.min(h - 1, Math.max(0, j)) * w;
      for (let i = 0; i < w; i++) acc[i] += b[o + i];
    }
    for (let j = 0; j < h; j++) {
      const o = j * w,
        p = Math.min(h - 1, j + r + 1) * w,
        m = Math.max(0, j - r) * w;
      for (let i = 0; i < w; i++) {
        a[o + i] = acc[i] * k;
        acc[i] += b[p + i] - b[m + i];
      }
    }
  }
  return a;
}
