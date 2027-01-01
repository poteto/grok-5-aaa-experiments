//
import { carve } from '../range/erode.js';
import { shelfAt, info, BOX, ss, mix, clamp, vn, frame, PLAN, groveAt } from '../../../world/geo/shelf.js';

function each(n, half, fn) {
  const c = (2 * half) / n,
    X = (i) => -half + (i + 0.5) * c,
    I = (v) => Math.min(n - 1, Math.max(1, Math.floor((v + half) / c)));
  for (let j = I(BOX[1]); j < I(BOX[3]); j++) for (let i = I(BOX[0]); i < I(BOX[2]); i++) fn(j * n + i, X(i), X(j));
}

export function shapeShelf(gi, H, V, n, half) {
  if (gi > 1) return;
  const N = n * n,
    F = (V.shelf = {
      w: new Float32Array(N),
      rock: new Float32Array(N),
      scree: new Float32Array(N),
      bed: new Float32Array(N),
      wall: new Float32Array(N),
      drop: new Float32Array(N),
    });
  each(n, half, (k, x, z) => {
    let h0 = H[k],
      h = shelfAt(x, z, h0);
    if (gi === 1) {
      //
      const q = frame(x, z);
      if (q.s > -300 && q.s < -84 && Math.abs(q.lat) < 7) h = Math.min(h, Math.max(h0, q.rail + PLAN.bed));
    }
    if (info.w <= 0 && h === h0) return;
    H[k] = h;
    F.w[k] = info.w;
    F.rock[k] = info.rock;
    F.scree[k] = info.scree;
    F.bed[k] = info.bed;
    F.wall[k] = info.wall;
    F.drop[k] = info.drop;
    const w = info.w;
    V.w[k] = Math.max(V.w[k], w);
    V.floor[k] *= 1 - w;
    V.bed[k] *= 1 - w;
    V.lock[k] *= 1 - w;
    V.wall[k] = Math.max(V.wall[k], Math.max(info.wall, info.drop));
    V.rock[k] = Math.max(V.rock[k], info.rock);
  });
  if (gi === 1) erodeFar(H, F, n, half);
}

//
function erodeFar(H, F, n, half) {
  const c = (2 * half) / n,
    m = 512,
    oi = 8,
    oj = Math.floor((-400 + half) / c);
  const sub = new Float32Array(m * m),
    s0 = new Float32Array(m * m),
    st = new Float32Array(m * m),
    sm = new Float32Array(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = (j + oj) * n + i + oi,
        q = j * m + i,
        x = -half + (i + oi + 0.5) * c,
        z = -half + (j + oj + 0.5) * c;
      sub[q] = s0[q] = H[k];
      const far = ss(260, 380, Math.max(Math.abs(x), Math.abs(z)));
      st[q] = F.w[k] * far * (0.5 + 0.5 * vn(x / 80, z / 80, 99));
      sm[q] = 1.1 + 0.8 * (0.5 + 0.5 * vn(x / 50, z / 50, 98));
    }
  carve(sub, m, c, 311, 8, 0.05, 8, st, sm);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const q = j * m + i;
      if (st[q] > 0) H[(j + oj) * n + i + oi] = s0[q] + Math.max(-30, Math.min(6, sub[q] - s0[q]));
    }
}

export function coverShelf(gi, H, V, I, n, half) {
  const F = V.shelf;
  if (!F) return;
  const c = (2 * half) / n,
    st = Math.max(1, Math.round(1.5 / c));
  each(n, half, (k, x, z) => {
    const w0 = F.w[k];
    if (w0 <= 0) return;
    //
    const w = w0 * (1 - ss(300, 520, Math.hypot(x + 150, z - 30)));
    if (w <= 0) return;
    const sl = Math.hypot(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * c);
    const nz = vn(x / 9, z / 9, 81),
      nb = vn(x / 40, z / 40, 82),
      ng = vn(x / 17 + H[k] / 20, z / 23, 84);
    let r = Math.max(ss(1.3, 2.0, sl + 0.25 * nz), F.rock[k] * ss(0.6, 1.2, sl + 0.2 * nz));
    //
    const grow = ss(0.15, 0.5, ng) * (1 - ss(2.2, 3.2, sl)) * F.drop[k];
    r *= 1 - 0.6 * grow;
    let sc = Math.max(F.scree[k] * (0.6 + 0.5 * nz), I.vscree[k] * 0.8) * (1 - r);
    r *= 1 - 0.6 * F.scree[k] * (1 - ss(1.2, 2, sl));
    sc = Math.max(sc, F.scree[k] * (1 - r));
    const b = F.bed[k];
    let g = 0;
    if (b > 0) {
      const worn = ss(-0.1, 0.5, vn(x / 5, z / 5, 87) + 0.5 * nz);
      r *= 1 - b;
      sc = mix(sc, 0.1 + 0.35 * worn, b);
      g = b * 0.3 * worn;
    }
    const tot = r + sc + g;
    if (tot > 1) {
      r /= tot;
      sc /= tot;
      g /= tot;
    }
    const free = clamp(1 - r - sc - g);
    const clump = 0.75 + 0.25 * ss(-0.6, 0.2, nb + 0.5 * nz);
    I.vrock[k] = mix(I.vrock[k], r, w);
    I.vscree[k] = mix(I.vscree[k], sc, w);
    I.vgrav[k] = mix(I.vgrav[k], g, w);
    I.vfor[k] = mix(I.vfor[k], Math.max(free * clump, 0.7 * grow) * (1 - b) * (1 - ss(1.4, 2.2, sl) * (1 - grow)), w);
    I.vlarch[k] = mix(I.vlarch[k], groveAt(x, z), w);
    I.vstat[k] = mix(I.vstat[k], 0.95 + 0.15 * nz, w);
    I.vmead[k] = mix(I.vmead[k], 0.8 * b * free, w);
    I.vava[k] *= 1 - w;
    I.vledge[k] = mix(I.vledge[k], Math.max(free, grow) * ss(0.3, 0.8, sl), w);
  });
}
