import { hsh, clamp, ss } from './kit.js';
export const STAND = {
  up: 0.22,
  dn: 0.25,
  w: 1.0,
  wk: 0.5,
  tp: 0.18,
  cap: 500,
  gap: 0.33,
  gw: 0.15,
  cup: 0.18,
  cdn: 0.2,
  late: 0.93,
  lateC: 0.97,
  knee: 22,
};
export function standOf(S, V) {
  if (!S.late) return S.t0 <= 10 && S.t1 > 10 ? 1 : 0;
  if (!V) return 0;
  const d = Array.from(V.dist)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  return d.length && d[d.length >> 1] > 250 ? 2 : 0;
}
export function compose(S, all, k = 1) {
  const P = STAND,
    C = [0, 1, 2, 3, 4, 5, 6].map((j) => S.cams[Math.round((j * (S.cams.length - 1)) / 6)]),
    A = [];
  const out = all.map((L) => new Float32Array(L.trees.length * 4));
  all.forEach((L, li) =>
    L.trees.forEach((t, i) => {
      const o = i * 24,
        F = L.F,
        H = F[o + 3];
      let mx = 0;
      const v = C.map((c) => {
        const x = F[o] - c.p[0],
          y = F[o + 1] + H / 2 - c.p[1],
          z = F[o + 2] - c.p[2],
          d = x * c.f[0] + y * c.f[1] + z * c.f[2];
        if (d < 2) return null;
        const sx = (x * c.r[0] + z * c.r[2]) / (d * c.th),
          sy = (x * c.u[0] + y * c.u[1] + z * c.u[2]) / (d * c.th),
          h = H / (d * c.th);
        if (Math.abs(sx) > 1.9 || Math.abs(sy) > 1.3) return null;
        mx = Math.max(mx, h);
        return { x: sx, h };
      });
      if (mx > 0 && !t.hero && !t.framing && !t.seat)
        A.push({ li, i, v, mx, lar: L.lar, id: (t.id ?? i) | 0, x: F[o], z: F[o + 2], slim: L.slim?.(i) });
    }),
  );
  A.sort((a, b) => b.mx - a.mx || a.id - b.id);
  const G = [
    [1, 1.5],
    [3, 1.25],
    [3, -1.45],
    [5, 1.05],
    [6, 0.55],
  ];
  const mid = C[3].p,
    B = new Map(),
    bk = (a) => Math.floor(Math.atan2(a.z - mid[2], a.x - mid[0]) / 0.12);
  for (const a of A) {
    const r = hsh(a.id * 11 + 5),
      r2 = hsh(a.id * 11 + 6),
      px = a.mx * 540,
      g = ss(60, 140, px) * k;
    let push = 0,
      ws = 0;
    const q0 = bk(a);
    for (let w = -1; w <= 1; w++)
      for (const b of B.get(q0 + w) || []) {
        let e = 0;
        for (let j = 0; j < 7; j++) {
          const p = a.v[j],
            q = b.v[j];
          if (p && q) e = Math.max(e, 1 - Math.abs(p.x - q.x) / ((p.h + q.h) * 0.16));
        }
        if (e > 0) {
          push += b.s * e;
          ws += e;
        }
      }
    let s = ws > 0.3 ? clamp((-push / ws) * 1.2 + (r * 2 - 1) * 0.8, -1, 1) : 0.5 + 0.5 * r;
    s = (s < 0 ? -1 : 1) * Math.max(Math.abs(s), 0.4 + 0.4 * r2);
    let gap = 0;
    if (px < 450)
      for (const [j, x] of G) {
        const p = a.v[j];
        if (p) gap = Math.max(gap, 1 - Math.abs(p.x - x) / P.gw);
      }
    let hk,
      wk,
      tp = 0;
    if (gap > 0) {
      s = -1;
      hk = 1 - P.gap * Math.min(1, gap * 2) * g;
      wk = 1 + (1 - hk) * 0.3;
      tp = 0.1 * g;
    } else if (a.lar) {
      hk = 1 + g * (s > 0 ? s * P.up : s * P.dn);
      if (hk > 1) hk = Math.min(hk, Math.max(1, P.cap / px));
      wk = 1 + g * (P.w - 1) - (hk - 1) * (hk > 1 ? P.wk : 0.3);
      tp = g * P.tp * (0.3 + 1.4 * r2);
      if (a.slim) {
        wk = 1 + (wk - 1) * 0.4;
        tp *= 0.3;
      }
    } else {
      hk = 1 + g * (s > 0 ? s * P.cup : s * P.cdn);
      wk = 1 - (hk - 1) * 0.4;
    }
    a.s = s;
    if (!B.has(q0)) B.set(q0, []);
    B.get(q0).push(a);
    out[a.li].set([hk - 1, wk - 1, tp, 0], a.i * 4);
  }
  return out;
}
export function farScale(H, lar, k = 1) {
  const P = STAND,
    f = (lar ? P.late : P.lateC) * (H > P.knee ? (P.knee + (H - P.knee) * 0.7) / H : 1);
  return (f - 1) * k;
}
