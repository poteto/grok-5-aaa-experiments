import { cl, ss, mix, gs, layer, followNormals, ones, hash } from './util.js';
import { PAW } from './params.js';

export const LEGS = ['FR', 'FL', 'HR', 'HL'];

export function measureLegs(X) {
  const { B, BI, n, P } = X;
  return LEGS.map((nm, li) => {
    const F = nm[0] === 'F',
      up = B[BI[nm + (F ? '_rad' : '_tib')]],
      lo = B[BI[nm + (F ? '_mc' : '_mt')]],
      toe = B[BI[nm + '_toe']];
    const w = X.weight(new RegExp('^' + nm + '_(rad|tib|mc|mt|toe)'));
    const L = {
      nm,
      li,
      F,
      w,
      sg: Math.sign(toe.head[2]),
      top: up.head,
      jnt: lo.head,
      ball: toe.head,
      tip: toe.tail,
      x1: 0,
      hw: 0,
      y0: 1,
      zc: 0,
    };
    let zl = 1,
      zh = -1;
    for (let v = 0; v < n; v++) {
      if (w[v] < 0.5 || P[3 * v + 1] > 0.035) continue;
      const x = P[3 * v] - toe.head[0];
      L.y0 = Math.min(L.y0, P[3 * v + 1]);
      if (x > 0.005) {
        L.x1 = Math.max(L.x1, x);
        zl = Math.min(zl, P[3 * v + 2]);
        zh = Math.max(zh, P[3 * v + 2]);
      }
    }
    L.zc = (zl + zh) / 2;
    L.hw = (zh - zl) / 2;
    return L;
  });
}

export const crown = (w) => ss(0.1, 0.8, 0.5 - 0.5 * Math.cos(cl(w, -1, 1) * Math.PI * 4));

export function pawLayer(X, legs) {
  const { n, P, nc, K, C } = X,
    L = layer(X, 'lkPaw'),
    Q = PAW;
  L.sW = ones(nc);
  const field = (G, x, y, z, o) => {
    const t = (x - G.ball[0]) / G.x1,
      h = y - G.y0,
      w = (z - G.zc) / G.hw,
      aw = Math.abs(w),
      k = G.F ? 1 : Q.hind;
    const foot = 1 - ss(0.022, 0.058, h);
    const fore = cl((t + 0.05) / 1.05, 0, 1.3);
    let dx = Q.len * k * fore * foot * (1 - 0.35 * ss(0.35, 1.0, aw));
    dx += Q.step * k * gs(t, 0.35, 0.3) * gs(h, 0.03, 0.012);
    let dy = Q.rise * k * gs(t, 0.55, 0.45) * ss(0.004, 0.02, h) * (1 - ss(0.03, 0.06, h));
    dx -= Q.heel * k * gs(t, -0.25, 0.3) * gs(h, 0.016, 0.012);
    const spread = Q.wide * k * ss(-0.5, 0.55, t) * (1 - ss(0.02, 0.05, h));
    let dz = (z - G.zc) * spread;
    const T = Q.toes * ss(0.45, 0.85, t) * (1 - ss(0.024, 0.036, h)),
      g = T * (1 - crown(w)) * (1 - ss(0.85, 1.05, aw));
    dx -= 0.006 * g;
    dy -= 0.004 * g * ss(0.006, 0.016, h);
    const jy = G.jnt[1],
      jx = x - G.jnt[0];
    if (G.F) dx -= Q.joint * gs(y, jy + 0.004, 0.012) * ss(0, -0.015, jx);
    else dx -= Q.joint * 1.3 * gs(y, jy + 0.004, 0.014) * ss(0, -0.018, jx);
    o[0] = dx;
    o[1] = dy;
    o[2] = dz;
    return o;
  };
  const o = [0, 0, 0],
    o2 = [0, 0, 0];
  for (const G of legs) {
    for (let v = 0; v < n; v++) {
      if (G.w[v] < 0.3 || P[3 * v + 1] > G.jnt[1] + 0.04) continue;
      field(G, P[3 * v], P[3 * v + 1], P[3 * v + 2], o);
      const k = ss(0.3, 0.7, G.w[v]);
      for (let c = 0; c < 3; c++) L.D[3 * v + c] = o[c] * k;
    }
    for (let s = 0; s < nc; s++) {
      const v = X.sv[s];
      if (G.w[v] < 0.3) continue;
      const r = 3 * K * s,
        x = C.pos[r],
        y = C.pos[r + 1],
        z = C.pos[r + 2];
      if (y > 0.07) continue;
      field(G, x, y, z, o);
      const t = (x - G.ball[0]) / G.x1,
        h = y - G.y0;
      const flat = Q.flat * ss(0.0, 0.5, t) * (1 - ss(0.03, 0.05, h));
      const nx = C.nrm[3 * s],
        ny = C.nrm[3 * s + 1],
        nz = C.nrm[3 * s + 2];
      const e = r + 3 * (K - 1);
      field(G, C.pos[e], C.pos[e + 1], C.pos[e + 2], o2);
      for (let i = 1; i < K; i++) {
        const q = r + 3 * i,
          u = i / (K - 1);
        let px = C.pos[q] - x,
          py = C.pos[q + 1] - y,
          pz = C.pos[q + 2] - z;
        const hh = px * nx + py * ny + pz * nz;
        L.sD[q] = (o2[0] - o[0]) * u - nx * hh * flat;
        L.sD[q + 1] = (o2[1] - o[1]) * u - ny * hh * flat;
        L.sD[q + 2] = (o2[2] - o[2]) * u - nz * hh * flat;
      }
      L.sW[s] = 1 + 0.25 * ss(0, 0.6, t) * (1 - ss(0.03, 0.05, h));
    }
  }
  followNormals(X, L);
  return L;
}
