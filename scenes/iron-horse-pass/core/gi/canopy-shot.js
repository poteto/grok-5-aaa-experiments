//
//
//
//
//

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const REACH = 22; //

function blur(a, w, h, r) {
  const b = new Float32Array(w * h),
    o = new Float32Array(w * h),
    n = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    let s = 0;
    const row = j * w;
    for (let i = -r; i <= r; i++) s += a[row + Math.min(w - 1, Math.max(0, i))];
    for (let i = 0; i < w; i++) {
      b[row + i] = s * n;
      s += a[row + Math.min(w - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += b[Math.min(h - 1, Math.max(0, j)) * w + i];
    for (let j = 0; j < h; j++) {
      o[j * w + i] = s * n;
      s += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i];
    }
  }
  return o;
}
const spread = (a, w, h, cell, k = 1) => {
  const r = Math.max(1, Math.round((REACH * 0.7 * k) / cell));
  return blur(blur(a, w, h, r), w, h, r);
};

//
export function shotSource(H, src) {
  return H.levels.map((L) => {
    const M = L.w * L.h,
      y = new Float32Array(M),
      g = new Float32Array(M),
      c = new Float32Array(M);
    for (let j = 0; j < L.h; j++)
      for (let i = 0; i < L.w; i++) {
        const o = (j * H.W + L.ox + i) * 4,
          k = j * L.w + i;
        y[k] = (src[o] * 256 + src[o + 1]) / 32 - 400;
        //
        g[k] = src[o + 2] / 255;
        c[k] = (src[o + 3] / 255) * 0.3;
      }
    const all = g.map((v, k) => v + c[k]);
    return { L, y, g, c, all: spread(all, L.w, L.h, L.cell) };
  });
}

//
export function shotShare(H, S, B, t, thru = 0.08) {
  let si = 0;
  B.SHOTS.forEach((s, i) => {
    if (t >= s[0]) si = i;
  });
  const sh = B.SHOTS[si],
    K = { ...B.K, ...B.KO[sh[0]] };
  const mid = (sh[0] + (B.SHOTS[si + 1]?.[0] ?? 35)) / 2,
    dx = 0.8 * (mid - 16),
    dz = 0.3 * (mid - 16);
  const sun = H.sun,
    kx = (sun[0] / Math.max(sun[1], 0.2)) * 0.25,
    kz = (sun[2] / Math.max(sun[1], 0.2)) * 0.25;
  const P = [];
  for (let i = 0; i < 16; i++) {
    const s = B.OVR[sh[0]]?.[i] || B.S[i];
    if (!s || !(s[3] || s[8])) continue;
    const a = (s[6] * Math.PI) / 180,
      R = 1.7 * Math.max(s[4], s[5], s[7]);
    P.push({
      x: s[0],
      y: s[1],
      z: s[2],
      k: s[3],
      ix: 1 / s[4],
      iz: 1 / s[5],
      iy: 1 / s[7],
      co: Math.cos(a),
      si: Math.sin(a),
      R2: R * R,
      b: s[8] || 0,
      e0: 0.55 - (s[9] || 0) * 0.5,
      e1: 1.1 + (s[9] || 0) * 0.4,
    });
  }
  const cover = (K.cover ?? 1) * (K.shade ?? 1) * (sh[2] ?? 1),
    gain = K.sun ?? 1,
    tilt = K.tilt || 0;
  const out = new Uint8Array(H.W * H.H * 4);
  for (const { L, y, g, c, all } of S) {
    const w = L.w,
      h = L.h,
      M = w * h,
      lg = new Float32Array(M),
      lc = new Float32Array(M);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (g[k] + c[k] <= 0) continue;
        const px = L.x0 + (i + 0.5) * L.cell - dx,
          pz = L.z0 + (j + 0.5) * L.cell - dz;
        let o = 0,
          cut = 0,
          boost = 0;
        for (const p of P) {
          const hy = y[k] - p.y,
            hc = Math.min(200, Math.max(-100, hy)),
            qx = px - kx * hc - p.x,
            qz = pz - kz * hc - p.z,
            qy = hy - qx * tilt;
          if (qx * qx + qz * qz + qy * qy > p.R2) continue;
          const l = Math.hypot((qx * p.co + qz * p.si) * p.ix, (qz * p.co - qx * p.si) * p.iz, qy * p.iy);
          if (l > 1.7) continue;
          const e = 1 - ss(p.e0, p.e1, l);
          boost += p.b * e;
          if (p.k < 0) cut = Math.max(cut, -p.k * e);
          else o = Math.max(o, p.k * e);
        }
        const s = Math.min(1, (1 - Math.min(1, o * (1 - cut))) * cover);
        const e = (1 - s * (1 - thru)) * (gain + (1 - gain) * s) * 2 ** Math.min(1.5, Math.max(-2, boost));
        lg[k] = g[k] * e;
        lc[k] = c[k] * e;
      }
    const G = spread(lg, w, h, L.cell),
      C = spread(lc, w, h, L.cell),
      G2 = spread(lg, w, h, L.cell, 2.2),
      st = Math.max(1, Math.round(8 / L.cell));
    const at = (i, j) => {
      const k = Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i));
      return G[k] + C[k];
    };
    for (let j = 0; j < H.H; j++)
      for (let i = 0; i < w; i++) {
        const jj = Math.min(j, h - 1),
          k = jj * w + i,
          o = (j * H.W + L.ox + i) * 4,
          v = G[k] + C[k];
        const r = all[k] > 1e-4 ? v / all[k] : 0;
        const gx = at(i + st, jj) - at(i - st, jj),
          gz = at(i, jj + st) - at(i, jj - st),
          d = 1 / (v * 1.2 + 1e-3);
        out[o] = Math.min(255, Math.round((r / 4) * 255));
        out[o + 1] = Math.min(255, Math.round(Math.sqrt((0.5 * G[k] + 0.9 * G2[k]) / 0.5) * 255));
        out[o + 2] = Math.round(127.5 + 127 * Math.max(-1, Math.min(1, gx * d)));
        out[o + 3] = Math.round(127.5 + 127 * Math.max(-1, Math.min(1, gz * d)));
      }
  }
  return out;
}
