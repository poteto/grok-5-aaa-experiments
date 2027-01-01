import { SHEET_RES, bakeMips, drawSeg } from '../core/sheet.js';
import { makeRng } from '../../../engine/rng.js';
import { add, mad, mul, norm, cross, perp, mix, TAU } from './util.js';

const CELL = SHEET_RES / 2,
  GUT = 14;

const ROOT_V = 0.16,
  SPAN = 0.64;

export function calmMips(mips, k0, k1 = k0, gain = 1) {
  for (let l = 1; l < mips.length; l++) {
    const k = l < 2 ? k0 : k1;
    const b = mips[l],
      R = SHEET_RES >> l,
      t = new Float32Array(R * R),
      c = 1 - 2 * k;
    for (let j = 0; j < R; j++)
      for (let i = 0, o = j * R; i < R; i++)
        t[o + i] = b[o + i] * c + (b[o + Math.max(i - 1, 0)] + b[o + Math.min(i + 1, R - 1)]) * k;
    for (let j = 0; j < R; j++) {
      const o = j * R,
        u = Math.max(j - 1, 0) * R,
        d = Math.min(j + 1, R - 1) * R;
      for (let i = 0; i < R; i++)
        b[o + i] = Math.round((t[o + i] * c + (t[u + i] + t[d + i]) * k) * (l < 2 ? 1 : gain));
    }
  }
  return mips;
}

let atlas = null,
  fit = null;

function fitCells(cov) {
  return [0, 1, 2, 3].map((cell) => {
    const ox = (cell & 1) * CELL,
      oy = (cell >> 1) * CELL,
      M = 8;
    let x0 = CELL,
      x1 = 0,
      y0 = CELL,
      y1 = 0;
    for (let y = 0; y < CELL; y++)
      for (let x = 0; x < CELL; x++)
        if (cov[(oy + y) * SHEET_RES + ox + x] > 0.02) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return [Math.max(8, x0 - M), Math.min(CELL - 8, x1 + M), Math.max(8, y0 - M), Math.min(CELL - 8, y1 + M)];
  });
}
export function sprayAtlas() {
  if (atlas) return atlas;
  const cov = new Float32Array(SHEET_RES * SHEET_RES);
  const rng = makeRng('dendro.sprays');
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell & 1) * CELL,
      oy = (cell >> 1) * CELL;
    const lim = (v) => Math.min(CELL - GUT, Math.max(GUT, v));
    const seg = (ax, ay, bx, by, ra, rb, a, s = 1.2) =>
      drawSeg(cov, ox + lim(ax), oy + lim(ay), ox + lim(bx), oy + lim(by), ra, rb, a, s);
    const rx = CELL / 2,
      ry = CELL * ROOT_V,
      L = CELL * SPAN;
    const spread = [1.5, 1.7, 1.3, 1.6][cell];
    for (let i = 0; i < 4; i++) {
      const a = rng.range(-1, 1) * spread * 0.7,
        r = L * rng.range(0.25, 0.5);
      const x = rx + Math.sin(a) * r,
        y = ry + Math.cos(a) * r;
      seg(x, y, x + 1, y, 12, 12, 0.12, 16);
    }
    const cluster = (x, y, a, s) => {
      const nP = rng.int(6, 8);
      for (let k = 0; k < nP; k++) {
        const b = a + mix(-2.0, 2.0, (k + rng.range(0.2, 0.8)) / nP),
          l = (k % 2 ? rng.range(8, 12) : rng.range(14, 20)) * s;
        const hx = x + Math.sin(b) * l,
          hy = y + Math.cos(b) * l;
        seg(x, y, hx, hy, 1.7 * s, 1.5 * s, 0.85, 1.4);
        seg(hx, hy, hx + Math.sin(b) * 2.5 * s, hy + Math.cos(b) * 2.5 * s, 3.4 * s, 3.9 * s, 0.95, 1.6);
        for (let t = -2; t <= 2; t++) {
          const c = b + t * 0.55 + rng.range(-0.2, 0.2),
            m = rng.range(8, 13) * s;
          seg(hx, hy, hx + Math.sin(c) * m, hy + Math.cos(c) * m, 1.8 * s, 0.9 * s, 0.75, 1.5);
        }
        if (k % 2 === 0) seg(x, y, hx + Math.sin(b) * 12 * s, hy + Math.cos(b) * 12 * s, 1.6 * s, 0.5 * s, 0.85, 1.4);
      }
    };
    const twig = (x, y, a, l, r, depth) => {
      const bend = rng.range(-0.35, 0.35),
        sd = rng.sign();
      for (let k = 1; k <= 4; k++) {
        const b = a + bend * (k / 4) - a * 0.3 * (1 - k / 4);
        const nx = x + (Math.sin(b) * l) / 4,
          ny = y + (Math.cos(b) * l) / 4;
        seg(x, y, nx, ny, r * (1.15 - k * 0.15), r * (1 - k * 0.15), 0.9, 1.5);
        x = nx;
        y = ny;
        if (depth && k === (sd > 0 ? 2 : 3) && rng.next() < 0.95)
          twig(x, y, b + sd * rng.range(0.5, 0.8), l * 0.36, r * 0.7, 0);
      }
      cluster(x, y, a + bend, depth ? rng.range(1.1, 1.4) : rng.range(0.9, 1.1));
    };
    const nS = [7, 8, 6, 7][cell];
    for (let i = 0; i < nS; i++) {
      const a = mix(-spread, spread, (i + rng.range(0.25, 0.75)) / nS);
      const l = Math.min(L * rng.range(0.62, 0.95) * (i % 2 ? 0.75 : 1), 78 / Math.max(Math.abs(Math.sin(a)), 0.3));
      twig(rx, ry, a, l, 3.8, 1);
    }
  }
  fit = fitCells(cov);
  return (atlas = calmMips(bakeMips(cov), 0.05, 0.12));
}

export class Cards {
  constructor() {
    this.verts = [];
    this.idx = [];
  }
  card(p, d, s, len, cell, flipU, sk, vol, at) {
    const W = len / SPAN,
      h = W / 2;
    const b = mad(p, d, -W * ROOT_V);
    if (!fit) sprayAtlas();
    const F = fit[cell],
      ox = (cell & 1) * CELL,
      oy = (cell >> 1) * CELL,
      i0 = this.verts.length;
    for (let j = 0; j < 4; j++) {
      const sx = j === 1 || j === 2 ? 1 : -1,
        up = j >> 1;
      const tx = F[sx > 0 !== flipU ? 1 : 0],
        ty = F[2 + up],
        g = (ty - 8) / (CELL - 16);
      const q = mad(mad(b, d, (W * ty) / CELL), s, ((flipU ? -1 : 1) * (tx - CELL / 2) * h) / (CELL / 2));
      this.verts.push({
        p: q,
        n: vol(q, sx, up),
        uv: [(ox + tx) / SHEET_RES, (oy + ty) / SHEET_RES],
        node: sk.node,
        node2: sk.node2 ?? sk.node,
        w: sk.w || 0,
        along: mix(0.15, 1, g),
        ao: mix(at.ao[0], at.ao[1], g),
        var: at.var,
        radMM: mix(at.rad[0], at.rad[1], g),
        alpha: at.alpha ?? 1,
      });
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  spray(p, d, len, n, sr, sk, center, at) {
    const x = perp(d),
      z = cross(x, d),
      a0 = sr() * TAU;
    const c = mad(p, d, len * 0.45);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI + (sr() - 0.5) * 0.4;
      const s = add(mul(x, Math.cos(a)), mul(z, Math.sin(a)));
      const vol = (q) =>
        norm(
          add(
            mul(norm([q[0] - c[0], q[1] - c[1] + len * 0.2, q[2] - c[2]]), 0.8),
            mul(norm([q[0] - center[0], q[1] - center[1], q[2] - center[2]]), 1.0),
          ),
        );
      this.card(p, d, s, len * (0.9 + 0.2 * sr()), Math.floor(sr() * 4), sr() < 0.5, sk, vol, at);
    }
  }
  emit(kit, mat, o) {
    if (!this.idx.length) return null;
    return kit.cards(this.verts, this.idx, mat, { mips: sprayAtlas(), edge: 0.3, ...o });
  }
}
