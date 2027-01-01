const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const DROP = 0.018,
  FWD = 0.7,
  AT = 0.84,
  FROM = 0.95,
  FULL = 1.03;
export function hipFix(fig) {
  if (!fig.extras.some((e) => /-belt-/.test(e.mesh.name || ''))) return fig;
  const sk = fig.skinned,
    P = sk.P;
  const isF = new Uint8Array(sk.m);
  if (sk.F) for (const v of sk.F.v) isF[v / 3] = 1;
  const V = [],
    D = [];
  let probe = -1,
    near = 1;
  for (let k = 0; k < sk.m; k++) {
    if (isF[k]) continue;
    const x = P[k * 3],
      y = P[k * 3 + 1],
      z = P[k * 3 + 2];
    const n = Math.hypot(x - 0.1, y - AT, z - 0.1);
    if (n < near) {
      near = n;
      probe = k * 3 + 1;
    }
    const u = (y - AT) / (y > AT ? 0.1 : 0.16);
    const w = Math.exp(-u * u) * ss(0.95, 0.88, y) * ss(-0.03, 0.08, z) * ss(-0.04, 0.04, x);
    if (w > 0.01) {
      V.push(k * 3 + 1);
      D.push(DROP * w);
    }
  }
  if (probe < 0) return fig;
  const prev = sk.post;
  sk.post = (O, st) => {
    if (prev) prev(O, st);
    const g = Math.min(1, (O[probe] - FROM) / (FULL - FROM));
    if (g <= 0) return;
    for (let j = 0; j < V.length; j++) {
      const d = D[j] * g;
      O[V[j]] -= d;
      O[V[j] + 1] += d * FWD;
    }
  };
  return fig;
}
