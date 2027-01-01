import { clamp, horizons, blur } from './kit.js';

export const SLOPE = 1.6;
export const ALB = 0.25;

export class Sheet {
  constructor(W, H) {
    Object.assign(this, { W, H });
    const n = W * H;
    this.P = new Float32Array(n * 3);
    this.h = new Float32Array(n);
    this.C = new Float32Array(n * 3);
    this.R = new Float32Array(n).fill(0.8);
    this.O = new Float32Array(n).fill(1);
    this.dx = new Float32Array(H);
    this.dy = 0.001;
  }
  frame(sign = 1) {
    const { W, H, P } = this,
      N = (this.N = new Float32Array(W * H * 3)),
      T = (this.T = new Float32Array(W * H * 3));
    for (let j = 0; j < H; j++) {
      const j0 = Math.max(0, j - 1),
        j1 = Math.min(H - 1, j + 1);
      let circ = 0;
      for (let i = 0; i < W; i++) {
        const a = (j * W + ((i + W - 1) % W)) * 3,
          b = (j * W + ((i + 1) % W)) * 3,
          c = (j0 * W + i) * 3,
          d = (j1 * W + i) * 3,
          o = (j * W + i) * 3;
        let tx = P[b] - P[a],
          ty = P[b + 1] - P[a + 1],
          tz = P[b + 2] - P[a + 2];
        const tl = Math.hypot(tx, ty, tz) || 1e-12;
        circ += tl / 2;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const bx = P[d] - P[c],
          by = P[d + 1] - P[c + 1],
          bz = P[d + 2] - P[c + 2];
        let nx = (ty * bz - tz * by) * sign,
          ny = (tz * bx - tx * bz) * sign,
          nz = (tx * by - ty * bx) * sign;
        const nl = Math.hypot(nx, ny, nz) || 1;
        N[o] = nx / nl;
        N[o + 1] = ny / nl;
        N[o + 2] = nz / nl;
        T[o] = tx;
        T[o + 1] = ty;
        T[o + 2] = tz;
      }
      this.dx[j] = Math.max(circ / W, 2e-5);
    }
    this.sign = sign;
    return this;
  }
  bake({ range = 0.0015, reach = 14, occ = 1, soft = 6 } = {}) {
    const { W, H, h, C, R, O } = this,
      n = W * H;
    const low = blur(h, W, H, soft * 2, soft * 2),
      rel = new Float32Array(n);
    for (let i = 0; i < n; i++) rel[i] = h[i] - low[i];
    const w2 = W >> 1,
      h2 = H >> 1,
      hh = new Float32Array(w2 * h2);
    for (let j = 0; j < h2; j++)
      for (let i = 0; i < w2; i++) {
        const k = j * 2 * W + i * 2;
        hh[j * w2 + i] = 0.25 * (h[k] + h[k + 1] + h[k + W] + h[k + W + 1]);
      }
    const v2 = horizons(hh, w2, h2, (j) => this.dx[j * 2] * 2, this.dy * 2, Math.ceil(reach / 2), 8),
      vis = (this.vis = new Float32Array(n));
    for (let j = 0; j < H; j++) {
      const y = clamp((j - 0.5) / 2, 0, h2 - 1),
        j0 = Math.min(h2 - 2, y | 0),
        fy = y - j0;
      for (let i = 0; i < W; i++) {
        const x = (i - 0.5) / 2 + w2,
          i0 = Math.floor(x),
          fx = x - i0,
          a = i0 % w2,
          b = (i0 + 1) % w2,
          r0 = j0 * w2,
          r1 = r0 + w2;
        vis[j * W + i] =
          (v2[r0 + a] * (1 - fx) + v2[r0 + b] * fx) * (1 - fy) + (v2[r1 + a] * (1 - fx) + v2[r1 + b] * fx) * fy;
      }
    }
    const A = new Uint8Array(n * 4),
      B = new Uint8Array(n * 4),
      q = (x) => clamp(Math.round(x * 255), 0, 255),
      e = (x) => q(Math.sqrt(clamp(x / ALB)));
    let mean = 0;
    for (let j = 0; j < H; j++) {
      const j0 = Math.max(0, j - 1),
        j1 = Math.min(H - 1, j + 1),
        cx = this.dx[j];
      for (let i = 0; i < W; i++) {
        const k = j * W + i,
          o = k * 4;
        const su = (h[j * W + ((i + 1) % W)] - h[j * W + ((i + W - 1) % W)]) / (2 * cx),
          sv = (h[j1 * W + i] - h[j0 * W + i]) / ((j1 - j0) * this.dy);
        const v = clamp((1 - (1 - vis[k]) * occ) * O[k]);
        mean += v;
        A[o] = e(C[k * 3]);
        A[o + 1] = e(C[k * 3 + 1]);
        A[o + 2] = e(C[k * 3 + 2]);
        A[o + 3] = q(R[k]);
        B[o] = q(0.5 + 0.5 * clamp(su / SLOPE, -1, 1));
        B[o + 1] = q(0.5 + 0.5 * clamp(sv / SLOPE, -1, 1));
        B[o + 2] = q(v);
        B[o + 3] = q(0.5 + 0.5 * clamp(rel[k] / range, -1, 1));
      }
    }
    this.meanVis = mean / n;
    return (this.maps = { W, H, a: mips(A, W, H), b: mips(B, W, H), range });
  }
  emit(M, kind, steps, bind, extra = [0, 0, 0]) {
    const { W, H, P, N, T, h } = this,
      base = M.n,
      Q = new Float32Array(W * H * 3);
    for (let k = 0; k < W * H; k++) for (let c = 0; c < 3; c++) Q[k * 3 + c] = P[k * 3 + c] + N[k * 3 + c] * h[k];
    const [bu, bv] = steps[0],
      rows = [];
    for (let j = 0; j < H - 1; j += bv) rows.push(j);
    rows.push(H - 1);
    for (const j of rows)
      for (let i = 0; i <= W; i += bu) {
        const k = (j * W + (i % W)) * 3,
          p = [Q[k], Q[k + 1], Q[k + 2]];
        M.bind = bind(p, j / (H - 1));
        M.v(
          p,
          [N[k], N[k + 1], N[k + 2]],
          (i + 0.5) / W,
          (j + 0.5) / H,
          [T[k], T[k + 1], T[k + 2]],
          1,
          kind,
          extra[0],
          extra[1],
          this.sign,
        );
      }
    const flip = this.sign < 0,
      err = [];
    steps.forEach(([su, sv], l) => {
      M.gridIdx(base, W / bu, rows.length - 1, l, su / bu, sv / bv, flip);
      if (!l) {
        err.push(0);
        return;
      }
      const E = [];
      for (let j = 0; j < H - 1; j += sv)
        for (let i = 0; i < W; i += su) {
          const j1 = Math.min(H - 1, j + sv);
          for (let b = 0; b < j1 - j; b += Math.max(1, sv >> 2))
            for (let a = b & 1; a < su; a += Math.max(1, su >> 2)) {
              if (!a && !b) continue;
              const u = a / su,
                v = b / (j1 - j),
                at = (x, y) => (y * W + (x % W)) * 3,
                A = at(i, j),
                B = at(i + su, j),
                C = at(i + su, j1),
                D = at(i, j1),
                S = at(i + a, j + b);
              let d = 0;
              for (let c = 0; c < 3; c++) {
                const w =
                  u >= v
                    ? Q[A + c] + (Q[B + c] - Q[A + c]) * u + (Q[C + c] - Q[B + c]) * v
                    : Q[A + c] + (Q[C + c] - Q[D + c]) * u + (Q[D + c] - Q[A + c]) * v;
                d += (w - Q[S + c]) ** 2;
              }
              E.push(Math.sqrt(d));
            }
        }
      E.sort((x, y) => x - y);
      err.push(Math.max(err[l - 1] || 0, E[Math.floor(E.length * 0.9)] || 0));
    });
    this.Q = Q;
    return err;
  }
}

export function mips(A, W, H) {
  const out = [A];
  while (W > 1 || H > 1) {
    const w = Math.max(1, W >> 1),
      h = Math.max(1, H >> 1),
      B = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const a = (Math.min(H - 1, j * 2) * W + i * 2) * 4,
          b = (Math.min(H - 1, j * 2) * W + Math.min(W - 1, i * 2 + 1)) * 4,
          c = (Math.min(H - 1, j * 2 + 1) * W + i * 2) * 4,
          d = (Math.min(H - 1, j * 2 + 1) * W + Math.min(W - 1, i * 2 + 1)) * 4;
        for (let k = 0; k < 4; k++) B[(j * w + i) * 4 + k] = (A[a + k] + A[b + k] + A[c + k] + A[d + k] + 2) >> 2;
      }
    out.push(B);
    A = B;
    W = w;
    H = h;
  }
  return out;
}
