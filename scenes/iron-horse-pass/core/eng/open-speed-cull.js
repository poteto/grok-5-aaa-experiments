//
//
let G = null,
  gen = -1,
  src = null;
const memo = new Map();

function lattice(move, hAt, g) {
  if (G && gen === g && src === hAt) return G;
  gen = g;
  src = hAt;
  memo.clear();
  const o = [];
  const N = 56,
    f = (v) => Math.sign(v) * (v / N) ** 2 * 12000;
  for (let i = -N; i <= N; i++)
    for (let j = -N; j <= N; j++) {
      const x = f(i) - 60,
        z = f(j),
        h = hAt(x, z);
      if (!Number.isFinite(h)) continue;
      const r = Math.hypot(x, z);
      for (const up of r < 1200 ? [0, 30] : [0]) {
        const y = h + up,
          d = move(x, y, z);
        o.push(x, y, z, x + d[0], y + d[1], z + d[2]);
      }
    }
  return (G = Float32Array.from(o));
}
//
export function fit(m, key, move, hAt, g, cap = 2.2, more) {
  const L = lattice(move, hAt, g);
  if (key !== undefined && memo.has(key)) return memo.get(key);
  if (more) {
    const all = more().map((q) => fit(q, undefined, move, hAt, g, cap));
    const r = all[0].map((_, i) => Math.max(...all.map((a) => a[i])));
    if (memo.size > 400) memo.clear();
    memo.set(key, r);
    return r;
  }
  const E = [[], [], [], []];
  for (let i = 0; i < L.length; i += 6) {
    const X = L[i + 3],
      Y = L[i + 4],
      Z = L[i + 5],
      w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
    if (w < 2) continue;
    if (
      Math.abs(m[0] * X + m[4] * Y + m[8] * Z + m[12]) > w * 1.08 ||
      Math.abs(m[1] * X + m[5] * Y + m[9] * Z + m[13]) > w * 1.08
    )
      continue;
    const x = L[i],
      y = L[i + 1],
      z = L[i + 2],
      v = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (v < 2) {
      for (const e of E) e.push(cap);
      continue;
    }
    const a = (m[0] * x + m[4] * y + m[8] * z + m[12]) / v,
      b = (m[1] * x + m[5] * y + m[9] * z + m[13]) / v;
    E[0].push(-a);
    E[1].push(a);
    E[2].push(-b);
    E[3].push(b);
  }
  const r = E.map((e) => {
    e.sort((p, q) => p - q);
    const s = e.length ? e[Math.max(0, e.length - 1 - Math.floor(e.length * 0.004))] : 1.3;
    return Math.min(cap, Math.max(1.12, s * 1.12 + 0.06));
  });
  if (key !== undefined) {
    if (memo.size > 400) memo.clear();
    memo.set(key, r);
  }
  return r;
}
//
export function fitM(m, [l, r, b, t]) {
  const o = new Float32Array(16),
    sx = 2 / (l + r),
    cx = (r - l) / (l + r),
    sy = 2 / (b + t),
    cy = (t - b) / (b + t);
  for (let c = 0; c < 16; c += 4) {
    o[c] = m[c] * sx - m[c + 3] * cx;
    o[c + 1] = m[c + 1] * sy - m[c + 3] * cy;
    o[c + 2] = m[c + 2];
    o[c + 3] = m[c + 3];
  }
  return o;
}
