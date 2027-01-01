const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const sc = (a, k) => [a[0] * k, a[1] * k];
const div = (a, b) => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const csqrt = (a) => {
  const m = Math.hypot(a[0], a[1]);
  const r = [Math.sqrt(Math.max(0.5 * (m + a[0]), 0)), Math.sqrt(Math.max(0.5 * (m - a[0]), 0))];
  if (a[1] < 0) r[1] = -r[1];
  return r;
};
const airy = (r12, r23, e) => {
  const t = mul(r23, e),
    n = add(r12, t),
    d = add([1, 0], mul(r12, t));
  return (n[0] ** 2 + n[1] ** 2) / (d[0] ** 2 + d[1] ** 2);
};
function filmR(mu, l, nf, d, ns) {
  const s2 = [1 - mu * mu, 0],
    q0 = [mu, 0],
    nf2 = mul(nf, nf),
    ns2 = mul(ns, ns);
  const q1 = csqrt(sub(nf2, s2)),
    q2 = csqrt(sub(ns2, s2));
  const rs12 = div(sub(q0, q1), add(q0, q1)),
    rs23 = div(sub(q1, q2), add(q1, q2));
  const a = sc(nf2, mu),
    rp12 = div(sub(a, q1), add(a, q1));
  const b = mul(ns2, q1),
    c = mul(nf2, q2),
    rp23 = div(sub(b, c), add(b, c));
  const ph = sc(q1, (4 * Math.PI * d) / l),
    k = Math.exp(-ph[1]);
  const e = [k * Math.cos(ph[0]), k * Math.sin(ph[0])];
  return 0.5 * (airy(rs12, rs23, e) + airy(rp12, rp23, e));
}
const lobe = (l, m, s1, s2) => {
  const t = (l - m) * (l < m ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};
const cie = (l) => [
  1.056 * lobe(l, 599.8, 0.0264, 0.0323) +
    0.362 * lobe(l, 442.0, 0.0624, 0.0374) -
    0.065 * lobe(l, 501.1, 0.049, 0.0382),
  0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
  1.217 * lobe(l, 437.0, 0.0845, 0.0278) + 0.681 * lobe(l, 459.0, 0.0385, 0.0725),
];
const cl = (x) => Math.min(Math.max(x, 0), 1);
const toRgb = ([x, y, z]) => [
  3.2406 * x - 1.5372 * y - 0.4986 * z,
  -0.9689 * x + 1.8758 * y + 0.0415 * z,
  0.0557 * x - 0.204 * y + 1.057 * z,
];
const N = [2.86, 2.86, 2.51],
  K = [3.07, 2.93, 2.74];
const cache = new Map();
export function bluedReflectance(mu, nm) {
  const key = mu + ':' + nm;
  if (cache.has(key)) return cache.get(key);
  const X = [0, 0, 0],
    W = [0, 0, 0];
  for (let i = 0; i < 80; i++) {
    const l = 382.5 + i * 5;
    const [i0, i1, u] = l < 550 ? [2, 1, cl((l - 450) / 100)] : [1, 0, cl((l - 550) / 100)];
    const r = filmR(Math.max(mu, 0.01), l, [2.4, 0.3], nm, [N[i0] + (N[i1] - N[i0]) * u, K[i0] + (K[i1] - K[i0]) * u]);
    cie(l).forEach((c, j) => {
      X[j] += c * r;
      W[j] += c;
    });
  }
  const w = toRgb(W);
  const out = toRgb(X).map((v, j) => cl(v / w[j]));
  cache.set(key, out);
  return out;
}
const tempered = new Map();
export function temperedReflectance(mu, nm, spread = 0) {
  const key = `${mu}:${nm}:${spread}`;
  if (tempered.has(key)) return tempered.get(key);
  const X = [0, 0, 0],
    W = [0, 0, 0];
  const taps =
    spread > 0
      ? [
          [-1.5, 0.12],
          [-0.75, 0.23],
          [0, 0.3],
          [0.75, 0.23],
          [1.5, 0.12],
        ]
      : [[0, 1]];
  for (let i = 0; i < 60; i++) {
    const l = 385 + i * 6;
    let r = 0;
    for (const [o, w] of taps) r += w * filmR(Math.max(mu, 0.01), l, [2.9, 0], nm + o * spread, [2.7, 2.8]);
    cie(l).forEach((c, j) => {
      X[j] += c * r;
      W[j] += c;
    });
  }
  const w = toRgb(W);
  const out = toRgb(X).map((v, j) => cl(v / w[j]));
  tempered.set(key, out);
  return out;
}
