import { VALE } from './shared.js';
export { VALE };

export const N = 640;
export const ALB = { snow: 0.9, rock: 0.21, wood: 0.12, canopy: 0.18 };

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function lane(mid, S, ahead, n = N) {
  const fx = Math.cos(mid),
    fz = Math.sin(mid),
    rx = -fz,
    rz = fx;
  return {
    S,
    c: S / n,
    ox: fx * (ahead - S / 2) - (rx * S) / 2,
    oz: fz * (ahead - S / 2) - (rz * S) / 2,
    ax: rx,
    az: rz,
    bx: fx,
    bz: fz,
  };
}

export function levels(mid, range) {
  const fx = Math.cos(mid),
    fz = Math.sin(mid);
  const box = (S, ahead) => ({
    S,
    c: S / N,
    ox: fx * ahead - S / 2,
    oz: fz * ahead - S / 2,
    ax: 1,
    az: 0,
    bx: 0,
    bz: 1,
  });
  const L = [lane(mid, 1280, 480), lane(mid, VALE.S, VALE.ahead)];
  if (range) {
    const { F, G } = range.T,
      [ox, oz] = F.toW(G.u0, G.v0);
    L.push({ S: G.S, c: G.S / N, ox, oz, ax: F.rx, az: F.rz, bx: F.fx, bz: F.fz, range: true });
  } else L.push(box(7200, 4900));
  L.push(box(18432, 0));
  return L;
}

export function buildProxy(G, range, planted, mid, meshes = [], floor = null) {
  const L = levels(mid, range),
    M = N * N;
  const E = G.eroded,
    TL = G.S?.tile;
  const stands = [];
  if (planted)
    for (const t of planted.trees) {
      if (t.only === 2) continue;
      if (t.gv?.list) {
        for (const e of t.gv.behind ? t.gv.list.concat(t.gv.behind) : t.gv.list)
          stands.push({
            x: e.x,
            z: e.z,
            r: Math.min(7, Math.max(1.5, e.h * 0.22 * (e.w || 1))),
            h: Math.max(3, e.h),
            w: 0.8,
          });
        continue;
      }
      const A = planted.lib[t.a];
      if (!A) continue;
      const s = t.s || 1,
        g = t.girth || 1;
      const r = Math.max(1.8, (A.stand ? A.stand + 1.5 : A.cr || 2.5) * s * g);
      const h = Math.max(3, (A.th || A.h || 12) * s);
      const fill =
        A.valley && !A.one ? Math.min(1, 0.55 + ((A.stems || 5) * 12) / (Math.PI * (A.stand + 1.5) ** 2)) : 1;
      stands.push({ x: t.x, z: t.z, r, h, w: (A.kind === 'birch' ? 0.25 : 1) * fill });
    }
  const geo = new Float32Array(M * 4 * L.length),
    lit = new Float32Array(M * 4 * L.length);
  const T = range?.T;
  L.forEach((lv, l) => {
    const base = l * M * 4,
      c = lv.c;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) * c,
          v = (j + 0.5) * c;
        const x = lv.ox + lv.ax * u + lv.bx * v,
          z = lv.oz + lv.az * u + lv.bz * v;
        const o = base + (j * N + i) * 4;
        let h = Math.max(Math.abs(x), Math.abs(z)) < 90 || (G.held && l < 2) ? G.hf.height(x, z) : G.farAt(x, z);
        let rock;
        const ti = E && TL ? (((x - E.x0) / E.S) * TL.n) | 0 : -1,
          tj = E && TL ? (((z - E.z0) / E.S) * TL.n) | 0 : -1;
        if (ti >= 0 && tj >= 0 && ti < TL.n && tj < TL.n && Math.max(Math.abs(x), Math.abs(z)) > 200) {
          rock = E.M[(tj * TL.n + ti) * 4] / 255;
        } else rock = G.mask(x, z, 0);
        let fw = 0;
        if (floor && l < 2) {
          fw = sat(floor.get('W', x, z));
          if (fw > 0) rock += (floor.get('RK', x, z) - rock) * fw;
        }
        let alb = ALB.snow + (ALB.rock - ALB.snow) * sm(0.35, 0.65, rock) * 0.75;
        let rd = 0,
          rw = 0;
        if (T) {
          const ru = T.F.rx * x + T.F.rz * z,
            rv = T.F.fx * x + T.F.fz * z;
          const a = Math.floor((ru - T.G.u0) / T.st),
            b = Math.floor((rv - T.G.v0) / T.st);
          if (a >= 0 && b >= 0 && a < T.n && b < T.n) {
            const k = b * T.n + a;
            if ((T.W[k] > 0 && T.H[k] > h - 1) || (T.O[k] > 0.05 && T.W[k] > 0)) {
              h = T.H[k];
              rw = 1;
              rd = range.direct(a, b, x, z);
              alb = ALB.snow + (ALB.rock - ALB.snow) * sm(0.4, 0.6, range.Bm[k * 4] / 255 + (range.P.rock || 0)) * 0.8;
            }
          }
        }
        geo[o] = h;
        geo[o + 1] = alb;
        lit[o] = 1;
        lit[o + 1] = -fw;
        lit[o + 2] = rd;
        lit[o + 3] = rw;
      }
    if (meshes.length && l > 0) {
      const sum = new Float32Array(M),
        cnt = new Uint16Array(M);
      for (const V of meshes) {
        const stride = 5 * Math.max(1, (V.length / 5 / 400000) | 0);
        for (let q = 0; q < V.length; q += stride) {
          const dx = V[q] - lv.ox,
            dz = V[q + 2] - lv.oz,
            i = Math.floor((dx * lv.ax + dz * lv.az) / c),
            j = Math.floor((dx * lv.bx + dz * lv.bz) / c);
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const k = j * N + i;
          if (cnt[k] < 60000) {
            sum[k] += V[q + 1];
            cnt[k]++;
          }
        }
      }
      for (let k = 0; k < M; k++) if (cnt[k] > 2 && lit[base + k * 4 + 3] === 0) geo[base + k * 4] = sum[k] / cnt[k];
    }
    for (const s of stands) {
      const dx = s.x - lv.ox,
        dz = s.z - lv.oz;
      const fi = (dx * lv.ax + dz * lv.az) / c - 0.5,
        fj = (dx * lv.bx + dz * lv.bz) / c - 0.5;
      const rr = s.r / c,
        R = Math.max(rr, 0.8),
        w = s.w * Math.min(1, (rr * rr) / (R * R));
      if (fi < -R || fj < -R || fi > N + R || fj > N + R) continue;
      const iR = 1 / R,
        j0 = Math.max(0, Math.floor(fj - R)),
        j1 = Math.min(N - 1, Math.ceil(fj + R)),
        i0 = Math.max(0, Math.floor(fi - R)),
        i1 = Math.min(N - 1, Math.ceil(fi + R));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const di = (i - fi) * iR,
            dj = (j - fj) * iR,
            d2 = di * di + dj * dj;
          if (d2 >= 1) continue;
          const o = base + (j * N + i) * 4;
          if (lit[o + 3] > 0) continue;
          const a = w * (1 - d2 * Math.sqrt(d2) * 0.6);
          geo[o + 2] = (geo[o + 2] * geo[o + 3] + s.h * a) / (geo[o + 3] + a);
          geo[o + 3] += a;
        }
    }
  });
  return { L, geo, lit, stands: stands.length };
}

export function rangeDirect(T, A, Bm, P) {
  const { n, st, F, H } = T;
  const dec = (e) => {
    const c = (e / 255) * 2 - 1;
    return c * Math.abs(c) * 4;
  };
  const grad = (i, j, r) => {
    const i0 = Math.max(0, i - r),
      i1 = Math.min(n - 1, i + r),
      j0 = Math.max(0, j - r),
      j1 = Math.min(n - 1, j + r);
    return [(H[j * n + i1] - H[j * n + i0]) / ((i1 - i0) * st), (H[j1 * n + i] - H[j0 * n + i]) / ((j1 - j0) * st)];
  };
  const nrm = (gx, gy) => {
    const x = -(F.rx * gx + F.fx * gy),
      z = -(F.rz * gx + F.fz * gy),
      l = Math.hypot(x, 1, z);
    return [x / l, 1 / l, z / l];
  };
  return (i, j, x, z) => {
    const k = j * n + i,
      y = H[k];
    const nG = nrm(dec(A[k * 4]), dec(A[k * 4 + 1])),
      nB = nrm(...grad(i, j, 6));
    const R = Math.hypot(x, z) || 1,
      vx = x / R,
      vz = z / R;
    let K = [-vz - vx * P.swing, 0.25 + P.lift, vx - vz * P.swing];
    const kl = Math.hypot(...K);
    K = K.map((v) => v / kl);
    const dot = (a) => a[0] * K[0] + a[1] * K[1] + a[2] * K[2];
    const d = dot(nG),
      db = dot(nB);
    const mx = nB[0] * 0.55 + nG[0] * 0.45,
      mz = nB[2] * 0.55 + nG[2] * 0.45,
      kh = Math.hypot(K[0], K[2]);
    const face = (mx * K[0] + mz * K[2]) / kh / Math.max(Math.hypot(mx, mz), 0.25);
    const mass =
      sm(P.split - 0.2, P.split + 0.25, ((Bm[k * 4 + 3] / 255) * 2 - 1) * 0.5 + face * 0.5 + (d - db) * 0.9) *
      (0.55 + 0.45 * sm(100, 700, y));
    const xx = Math.max(d * 0.75 + db * 0.25 + (d - db) + 0.2, 0);
    const vis = 0.4 + (0.6 * A[k * 4 + 2]) / 255;
    return (
      vis *
      sm(-0.3, 0.05, d) *
      (0.05 + 0.95 * mass) *
      1.8 *
      (1 - Math.exp(-2.2 * xx)) *
      (0.75 + 0.5 * sm(300, 1400, y)) *
      P.sun
    );
  };
}
