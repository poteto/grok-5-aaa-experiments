//
import { clamp, sat, ss, mix, vn } from '../snoise.js';

export const GW = 160,
  GH = 90;

//
export function landView(v, H, far = 2600) {
  const D = new Float32Array(GW * GH).fill(1e9),
    tw = (v.th * 16) / 9;
  const hl = Math.hypot(v.d[0], v.d[2]) || 1,
    fx = v.d[0] / hl,
    fz = v.d[2] / hl,
    pitch = Math.asin(clamp(v.d[1], -1, 1));
  const rowEl = new Float32Array(GH);
  for (let j = 0; j < GH; j++) rowEl[j] = Math.tan(pitch + Math.atan((1 - ((j + 0.5) / GH) * 2) * v.th));
  for (let i = 0; i < GW; i++) {
    const sx = (((i + 0.5) / GW) * 2 - 1) * tw,
      dx = fx + v.rx[0] * sx,
      dz = fz + v.rx[2] * sx;
    let j = GH - 1;
    for (let r = 8; r < far && j >= 0; r += 2 + r * 0.025) {
      const el = (H(v.p[0] + dx * r, v.p[2] + dz * r) - v.p[1]) / r;
      while (j >= 0 && rowEl[j] <= el) {
        D[j * GW + i] = r * (hl + rowEl[j] * v.d[1]);
        j--;
      }
    }
  }
  return { v, D, tw };
}

export const cellOf = (q) => {
  const i = ((q.x + 1) * 0.5 * GW) | 0,
    j = ((1 - q.y) * 0.5 * GH) | 0;
  return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i;
};

//
export function crownCells(L, x, y, z, h, r, fn) {
  const a = L.v.proj(x, y + h, z),
    b = L.v.proj(x, y + h * 0.15, z);
  if (!a || !b) return 0;
  const X = (a.x + 1) * 0.5 * GW,
    Y0 = (1 - a.y) * 0.5 * GH,
    Y1 = (1 - b.y) * 0.5 * GH,
    hw = (r / (a.w * L.tw)) * GW * 0.5;
  if (X + hw < 0 || X - hw > GW || Y1 < 0 || Y0 > GH) return 0;
  let n = 0;
  const span = Math.max(1, Y1 - Y0);
  const j0 = Math.max(0, Math.floor(Y0 + 0.3)),
    j1 = Math.min(GH - 1, Math.max(j0, Math.floor(Y1)));
  for (let j = j0; j <= j1; j++) {
    const w = Math.max(0.35, hw * Math.min(1, 0.25 + ((j + 0.5 - Y0) / span) * 1.1)),
      i0 = Math.max(0, Math.floor(X - w + 0.5)),
      i1 = Math.min(GW - 1, Math.max(i0, Math.floor(X + w - 0.5)));
    for (let i = i0; i <= i1; i++) {
      const k = j * GW + i;
      if (L.D[k] > a.w - 4) {
        n++;
        fn(k, a.w);
      }
    }
  }
  return n;
}

//
//
export function corridor(L, path, width, train) {
  const W = new Float32Array(GW * GH),
    pts = [];
  for (const p of path) {
    const q = L.v.proj(p[0], p[1], p[2]);
    if (q) pts.push([(q.x + 1) * 0.5 * GW, (1 - q.y) * 0.5 * GH, q.w]);
  }
  L.path = pts;
  //
  const roof = new Float32Array(GW).fill(GH * 2);
  for (const p of train) {
    const q = L.v.proj(p[0], p[1], p[2]);
    if (!q) continue;
    const i = ((q.x + 1) * 0.5 * GW) | 0,
      j = (1 - q.y) * 0.5 * GH;
    for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < GW) roof[k] = Math.min(roof[k], j);
  }
  L.roof = roof;
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const k = j * GW + i,
        d = L.D[k];
      if (d > 1e8 || j > roof[i] + 1) continue;
      let best = 0;
      for (const p of pts) {
        const wpx = width * GW * (0.6 + 0.6 * ss(1500, 200, p[2]));
        const e = Math.hypot((i - p[0]) / wpx, (j - p[1]) / (wpx * 0.75));
        if (e < 1.6) best = Math.max(best, 1 - ss(0.45, 1.6, e));
      }
      W[k] = best * ss(120, 300, d);
    }
  L.W = W;
  L.used = new Float32Array(GW * GH);
  return L;
}
