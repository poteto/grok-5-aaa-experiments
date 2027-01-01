import { VF, MAT, clamp, smooth, lerp, makeRng, hash1, h3, fbm2 } from './geo.js';
import { PANEL } from './kit.js';
import { call as xCall } from './hooks.js';

export class Atlas {
  constructor(size = 2048) {
    this.size = size;
    this.data = new Uint8Array(size * size * 4);
    this.x = 0;
    this.y = 0;
    this.rowH = 0;
    this.full = false;
  }
  alloc(w, h) {
    if (this.x + w > this.size) {
      this.x = 0;
      this.y += this.rowH;
      this.rowH = 0;
    }
    if (this.y + h > this.size) {
      this.full = true;
      return null;
    }
    const r = [this.x, this.y, w, h];
    this.x += w;
    this.rowH = Math.max(this.rowH, h);
    return r;
  }
}

function vnoise1(x, s) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return lerp(hash1(i, s), hash1(i + 1, s), u);
}

function lattice(xs, ys, z) {
  const k = Math.floor(z);
  let w = z - k;
  w = w * w * (3 - 2 * w);
  const axis = (A) => {
    const I = new Int32Array(A.length),
      U = new Float64Array(A.length),
      lo = Math.floor(A[0]);
    for (let n = 0; n < A.length; n++) {
      const i = Math.floor(A[n]),
        u = A[n] - i;
      I[n] = i - lo;
      U[n] = u * u * (3 - 2 * u);
    }
    return { I, U, lo, n: I[A.length - 1] + 2 };
  };
  const X = axis(xs),
    Y = axis(ys),
    H = new Float64Array(X.n * Y.n * 2);
  for (let j = 0; j < Y.n; j++)
    for (let i = 0; i < X.n; i++) {
      const q = (j * X.n + i) * 2;
      H[q] = h3(X.lo + i, Y.lo + j, k);
      H[q + 1] = h3(X.lo + i, Y.lo + j, k + 1);
    }
  return { X, Y, H, w, st: X.n * 2 };
}

function panelNoise(w, h, sx, sy, s) {
  const xs = new Float64Array(w),
    ys = new Float64Array(h),
    out = new Float64Array(w * h);
  if (!(sx > 0 && sy > 0 && sx < 1e3 && sy < 1e3)) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) out[j * w + i] = fbm2((i + 0.5) * sx * 0.45, (j + 0.5) * sy * 0.6, 3, s);
    return out;
  }
  for (let i = 0; i < w; i++) xs[i] = (i + 0.5) * sx * 0.45;
  for (let j = 0; j < h; j++) ys[j] = (j + 0.5) * sy * 0.6;
  let z = s * 7.31 + 0.5,
    a = 0.5,
    n = 0;
  for (let o = 0; o < 3; o++) {
    const { X, Y, H, w: wz, st } = lattice(xs, ys, z);
    for (let j = 0; j < h; j++) {
      const row = Y.I[j] * st,
        v = Y.U[j];
      for (let i = 0; i < w; i++) {
        const q = row + X.I[i] * 2,
          u = X.U[i];
        const p = H[q] + (H[q + 2] - H[q]) * u,
          c = H[q + st] + (H[q + st + 2] - H[q + st]) * u;
        const r = H[q + 1] + (H[q + 3] - H[q + 1]) * u,
          t = H[q + st + 1] + (H[q + st + 3] - H[q + st + 1]) * u;
        const m = p + (c - p) * v,
          e = r + (t - r) * v;
        out[j * w + i] += a * (m + (e - m) * wz);
      }
    }
    n += a;
    a *= 0.5;
    for (let i = 0; i < w; i++) xs[i] = xs[i] * 2.03 + 17.1;
    for (let j = 0; j < h; j++) ys[j] = ys[j] * 2.03 + 3.7;
    z = z * 2.03 + 9.2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}

function wallRow(buf, j, C) {
  const { w, sx, sy, tops, feet, colN2, shelterL, lit, d1, d2, wx, wxK, aoL, colOps, colLeaks } = C,
    y = (j + 0.5) * sy;
  for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * sx,
      below = tops[i] - y,
      up = y - feet[i];
    let stain = 0,
      expo = smooth(0, shelterL, below) * lit,
      damp = (1 - smooth(0.0, d1[i], up)) * 0.9,
      ao = 1;
    if (wx) damp = Math.max(damp * 0.8, (1 - smooth(0.0, d2[i], up)) * wxK);
    ao *= 0.72 + 0.28 * smooth(0, aoL, below);
    ao *= 0.8 + 0.2 * smooth(-0.1, 0.5, up);
    const ops = colOps[i];
    for (let n = 0; n < ops.length; n++) {
      const o = ops[n],
        dx = Math.max(o.x0 - x, x - o.x1),
        cw = o.casing ?? 0.11;
      const dy = Math.max(o.y0 - y, y - o.y1);
      const e = Math.max(dx, dy) - cw;
      if (e < 0.15) ao *= 0.82 + 0.18 * smooth(0, 0.15, e);
      if (o.kind === 'window' || o.kind === 'vent') {
        const d = o.y0 - 0.12 - y;
        if (d > 0 && dx < cw + 0.1) {
          const ends = 1 - smooth(0, 0.14, Math.abs(dx - cw * 0.6));
          const L = (0.3 + 0.9 * colN2[i] + 0.6 * ends) * (1 + 0.6 * wx);
          const k = (1 - smooth(cw - 0.02, cw + 0.08, dx)) * (1 - smooth(L * 0.3, L, d));
          stain = Math.max(stain, k * (0.3 + 0.5 * ends) * (0.5 + colN2[i]) * (1 + 0.5 * wx));
          expo = Math.min(1, expo + k * 0.15);
        }
        if (y > o.y1 && dx < cw) expo *= 0.8 + 0.2 * smooth(0, 0.5, y - o.y1);
      } else if (dx < 0.4 && y < o.y0 + 1.5)
        stain = Math.max(stain, 0.35 * (1 - smooth(0, 0.4, dx)) * smooth(0, 0.4, y - o.y0));
    }
    const leaks = colLeaks[i];
    for (let n = 0; n < leaks.length; n++) {
      const L = leaks[n],
        d = (L[4] ?? tops[i]) - y;
      if (d > 0 && d < L[1]) {
        const q = Math.abs(x - L[0]) / (L[2] * (1 + d));
        if (q < 1.5) stain = Math.max(stain, L[3] * (1 - smooth(0.3, 1.5, q)) * (1 - d / L[1]));
      }
    }
    const k = (j * w + i) * 4;
    buf[k] = stain;
    buf[k + 1] = expo;
    buf[k + 2] = damp;
    buf[k + 3] = ao;
  }
}

function roofRow(buf, j, w, sx, sy, ph, runs, noise, shade, facing, marks) {
  const y = (j + 0.5) * sy,
    down = 1 - y / ph,
    fall = smooth(0.05, 0.8, down);
  for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * sx,
      n = noise[j * w + i];
    let stain = smooth(0.55, 0.9, runs[i]) * fall * 0.7;
    let damp = clamp((n - 0.35) * 1.6 + down * 0.35 + shade * 0.3 - 0.15);
    let ao = 1;
    for (let t = 0; t < marks.length; t++) {
      const m = marks[t],
        dx = x - m.x,
        dy = m.y - y,
        rr = m.r || 0.4;
      const ex = Math.max(Math.abs(dx) - rr, 0),
        ey = Math.max(Math.abs(dy) - rr, 0);
      if (!(ex > 0.6 || ey > 0.6)) ao *= 0.6 + 0.4 * smooth(0, 0.5, Math.hypot(ex, ey));
      if (dy > -rr) {
        const q = Math.abs(dx) / (rr + 0.15 + Math.max(dy, 0) * 0.12);
        if (!(q > 1.4 && (m.k || 0.8) > 0 && (m.len || 2.5) > 0))
          stain = Math.max(
            stain,
            (1 - smooth(0.5, 1.3, q)) * Math.exp(-Math.max(dy, 0) / (m.len || 2.5)) * (0.5 + runs[i]) * (m.k || 0.8),
          );
      }
      if (dy < 0 && dy > -rr - 0.6 && Math.abs(dx) < rr + 0.2) damp = Math.min(1, damp + 0.5);
    }
    const k = (j * w + i) * 4;
    buf[k] = stain;
    buf[k + 1] = 0.4 + 0.6 * facing;
    buf[k + 2] = damp;
    buf[k + 3] = ao;
  }
}

function blit(D, S, r, pad, buf, w, h) {
  for (let j = -pad; j < h + pad; j++) {
    const row = clamp(j, 0, h - 1) * w;
    let o = ((r[1] + pad + j) * S + r[0]) * 4;
    for (let i = -pad; i < w + pad; i++, o += 4) {
      const k = (row + (i < 0 ? 0 : i > w - 1 ? w - 1 : i)) * 4;
      D[o] = clamp(buf[k]) * 255;
      D[o + 1] = clamp(buf[k + 1]) * 255;
      D[o + 2] = clamp(buf[k + 2]) * 255;
      D[o + 3] = clamp(buf[k + 3]) * 255;
    }
  }
}

export function paintPanel(A, P, ppm, sunW) {
  if (P.kind === PANEL.WINDOW || P.kind === PANEL.DECK) return;
  const pad = 2;
  const w = clamp(Math.ceil(P.w * ppm), 4, 400),
    h = clamp(Math.ceil(P.h * ppm), 4, 400);
  const r = A.alloc(w + pad * 2, h + pad * 2);
  if (!r) return;
  P.rect = [(r[0] + pad) / A.size, (r[1] + pad) / A.size, w / A.size, h / A.size];
  const S = A.size,
    D = A.data,
    sd = (P.seed * 100000) | 0,
    R = makeRng(sd + 1);
  const buf = new Float32Array(w * h * 4);
  const sx = P.w / w,
    sy = P.h / h;
  const facing = sunW
    ? clamp(0.5 + (0.8 * (P.N[0] * sunW[0] + P.N[2] * sunW[2])) / (Math.hypot(sunW[0], sunW[2]) || 1))
    : 0.5;
  P.facing = facing;
  if (P.wall) {
    const ops = P.ops || [],
      eave = P.eave ?? 0.35,
      shelterL = 0.25 + eave * 2.2;
    const colN = new Float32Array(w),
      colN2 = new Float32Array(w),
      tops = new Float32Array(w);
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * sx;
      colN[i] = vnoise1(x * 1.3, sd);
      colN2[i] = vnoise1(x * 9, sd + 1);
      tops[i] = P.top ? P.top(x) : P.h;
    }
    const leaks = [];
    const nl = Math.floor(R() * (P.w / 4) + (P.age || 0.4) * 1.5);
    for (let k = 0; k < nl; k++) leaks.push([R() * P.w, 0.5 + R() * 1.6, 0.05 + R() * 0.12, 0.3 + R() * 0.5]);
    for (const m of P.marks || []) leaks.push([m.x, m.len || 1.2, m.r || 0.1, m.k || 0.7, m.y]);
    const pitch = P.prof[0],
      wx = P.weather || 0,
      feet = new Float32Array(w);
    if (P.footAt) for (let i = 0; i < w; i++) feet[i] = P.footAt((i + 0.5) * sx);
    if (wx)
      for (let k = 0; k < Math.round((wx * P.w) / 2.5); k++)
        leaks.push([R() * P.w, 0.8 + R() * 1.8, 0.06 + R() * 0.2, (0.25 + R() * 0.4) * wx]);
    const d1 = new Float64Array(w),
      d2 = new Float64Array(w),
      colOps = [],
      colLeaks = [];
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * sx,
        br = hash1(Math.floor(x / pitch), sd);
      d1[i] = 0.35 + 0.5 * colN[i] + 0.25 * br;
      d2[i] = (0.5 + 1.1 * colN[i] + 0.7 * br) * (0.6 + 0.6 * wx);
      colOps.push(ops.filter((o) => !(Math.max(o.x0 - x, x - o.x1) > 0.8)));
      colLeaks.push(leaks.filter((L) => !(L[2] > 0 && Math.abs(x - L[0]) > 1.6 * L[2] * (1 + L[1]))));
    }
    const C = {
      w,
      sx,
      sy,
      tops,
      feet,
      colN2,
      shelterL,
      lit: 0.35 + 0.65 * facing,
      d1,
      d2,
      wx,
      wxK: 0.55 + 0.45 * wx,
      aoL: 0.5 + eave * 1.5,
      colOps,
      colLeaks,
    };
    for (let j = 0; j < h; j++) wallRow(buf, j, C);
  } else {
    const shade = 1 - facing;
    const runs = new Float32Array(w);
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * sx;
      runs[i] = vnoise1(x * 2.2, sd) * 0.6 + vnoise1(x * 7, sd + 3) * 0.4;
    }
    const noise = panelNoise(w, h, sx, sy, sd % 97),
      marks = P.marks || [];
    for (let j = 0; j < h; j++) roofRow(buf, j, w, sx, sy, P.h, runs, noise, shade, facing, marks);
  }
  xCall('paint', P, buf, w, h);
  blit(D, S, r, pad, buf, w, h);
}

const DIRS = [];
{
  const n = 20;
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.3,
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = i * 2.39996;
    DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
}

function occupy(g, occ, L, inv, cell, X, XY) {
  const V = g.v,
    I = g.i,
    lx = L[0],
    ly = L[1],
    lz = L[2],
    least = cell * 0.3,
    R = new Float64Array(121);
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      c = I[t + 2] * VF;
    const m = V[a + 11];
    if (m === MAT.net || m === MAT.rope || m === MAT.leaf) continue;
    const ax = V[a],
      ay = V[a + 1],
      az = V[a + 2],
      ux = V[b] - ax,
      uy = V[b + 1] - ay,
      uz = V[b + 2] - az,
      vx = V[c] - ax,
      vy = V[c + 1] - ay,
      vz = V[c + 2] - az;
    const e = Math.max(
      Math.max(Math.abs(ux) + Math.abs(uy) + Math.abs(uz), Math.abs(vx) + Math.abs(vy) + Math.abs(vz)),
      Math.abs(ux - vx) + Math.abs(uy - vy) + Math.abs(uz - vz),
    );
    if (e < least) continue;
    const n = Math.min(120, Math.ceil(e * inv * 1.2));
    for (let i = 0; i <= n; i++) R[i] = i / n;
    for (let i = 0; i <= n; i++) {
      const s = R[i],
        px = ax + ux * s,
        py = ay + uy * s,
        pz = az + uz * s;
      for (let j = 0; j <= n - i; j++) {
        const r = R[j];
        occ[
          (((px + vx * r - lx) * inv) | 0) +
            (((py + vy * r - ly) * inv) | 0) * X +
            (((pz + vz * r - lz) * inv) | 0) * XY
        ] = 1;
      }
    }
  }
}

function fillSolids(solids, occ, L, inv, X, Y, Z) {
  const XY = X * Y;
  for (const s of solids) {
    const d = [0, 1, 2].map((k) => Math.max(1, Math.ceil((s.hi[k] - s.lo[k]) * inv))),
      m = s.m;
    for (let i = 0; i <= d[0]; i++)
      for (let j = 0; j <= d[1]; j++) {
        const x = lerp(s.lo[0], s.hi[0], i / d[0]),
          y = lerp(s.lo[1], s.hi[1], j / d[1]);
        for (let k = 0; k <= d[2]; k++) {
          const z = lerp(s.lo[2], s.hi[2], k / d[2]);
          const a = ((m[0] * x + m[4] * y + m[8] * z + m[12] - L[0]) * inv) | 0,
            b = ((m[1] * x + m[5] * y + m[9] * z + m[13] - L[1]) * inv) | 0,
            c = ((m[2] * x + m[6] * y + m[10] * z + m[14] - L[2]) * inv) | 0;
          if (a >= 0 && b >= 0 && c >= 0 && a < X && b < Y && c < Z) occ[a + b * X + c * XY] = 1;
        }
      }
  }
}

function spread(src, X, Y, Z, axis, r) {
  const out = new Uint8Array(src.length),
    n = [X, Y, Z][axis],
    st = [1, X, X * Y][axis];
  const s1 = [X, 1, 1][axis],
    n1 = [Y, X, X][axis],
    s2 = [X * Y, X * Y, X][axis],
    n2 = [Z, Z, Y][axis];
  for (let c = 0; c < n2; c++)
    for (let b = 0; b < n1; b++) {
      const o = c * s2 + b * s1;
      let last = -1e9;
      for (let i = 0; i < n; i++) {
        if (src[o + i * st]) last = i;
        if (i - last <= r) out[o + i * st] = 1;
      }
      last = 1e9;
      for (let i = n - 1; i >= 0; i--) {
        if (src[o + i * st]) last = i;
        if (last - i <= r) out[o + i * st] = 1;
      }
    }
  return out;
}

function markGrid(G, occ, ground, L, cell, X, Y, Z, rim, GX, GXY) {
  for (let k = 0; k < Z; k++)
    for (let i = 0; i < X; i++) {
      const gy = ground ? ground(L[0] + (i + 0.5) * cell, L[2] + (k + 0.5) * cell) : -Infinity;
      let under = 0;
      if (ground) while (under < Y && L[1] + (under + 0.5) * cell < gy) under++;
      for (let j = 0, q = i + k * X * Y, p = i + rim + rim * GX + (k + rim) * GXY; j < Y; j++, q += X, p += GX)
        G[p] = occ[q] ? 1 : j < under ? 2 : 0;
    }
}

function traceSky(out, G, near, X, Y, Z, pad, GX, GXY, off, vis, end, wts, wsum) {
  const nd = wts.length;
  for (let k = 0; k < Z; k++)
    for (let j = 0; j < Y; j++) {
      const q0 = j * X + k * X * Y,
        g0 = pad + (j + pad) * GX + (k + pad) * GXY;
      for (let i = 0; i < X; i++) {
        const q = q0 + i,
          p = g0 + i;
        if (G[p]) continue;
        if (!near[q]) {
          out[q] = 1;
          continue;
        }
        let v = 0;
        for (let d = 0, s = 0; d < nd; d++) {
          const e = end[d];
          let w = 1;
          for (; s < e; s++) {
            const c = G[p + off[s]];
            if (c !== 0) {
              w = c === 1 ? vis[s] : c === 2 ? 0.6 : 1;
              break;
            }
          }
          s = e;
          v += w * wts[d];
        }
        out[q] = v / wsum;
      }
    }
}

function fillHoles(out, X, Y, Z) {
  const XY = X * Y;
  const open = new Int32Array(out.length);
  let left = 0;
  for (let q = 0; q < out.length; q++) if (!(out[q] >= 0)) open[left++] = q;
  const done = new Int32Array(left),
    val = new Float32Array(left);
  for (let pass = 0; pass < 3 && left; pass++) {
    let n0 = 0,
      rest = 0;
    for (let t = 0; t < left; t++) {
      const q = open[t],
        i = q % X,
        r = (q - i) / X,
        j = r % Y,
        k = (r - j) / Y;
      let s = 0,
        n = 0,
        v;
      if (i > 0 && (v = out[q - 1]) >= 0) {
        s += v;
        n++;
      }
      if (i < X - 1 && (v = out[q + 1]) >= 0) {
        s += v;
        n++;
      }
      if (j > 0 && (v = out[q - X]) >= 0) {
        s += v;
        n++;
      }
      if (j < Y - 1 && (v = out[q + X]) >= 0) {
        s += v;
        n++;
      }
      if (k > 0 && (v = out[q - XY]) >= 0) {
        s += v;
        n++;
      }
      if (k < Z - 1 && (v = out[q + XY]) >= 0) {
        s += v;
        n++;
      }
      if (n) {
        done[n0] = q;
        val[n0++] = s / n;
      } else open[rest++] = q;
    }
    for (let t = 0; t < n0; t++) out[done[t]] = val[t];
    left = rest;
  }
}

export function skyVolume(g, ground, o = {}) {
  const { lo, hi } = g.bounds();
  if (!g.nv) return null;
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const cell = o.cell || clamp(ext / 40, 0.2, 0.6),
    reach = o.reach || 3.0;
  const pad = cell * 3;
  const L = [lo[0] - pad, lo[1] - pad, lo[2] - pad];
  const X = Math.ceil((hi[0] - lo[0] + 2 * pad) / cell),
    Y = Math.ceil((hi[1] - lo[1] + 2 * pad) / cell),
    Z = Math.ceil((hi[2] - lo[2] + 2 * pad) / cell);
  const N = X * Y * Z;
  if (N > 400000) return null;
  const occ = new Uint8Array(N),
    inv = 1 / cell,
    XY = X * Y;
  occupy(g, occ, L, inv, cell, X, XY);
  fillSolids(g.solids, occ, L, inv, X, Y, Z);
  const near = spread(spread(spread(occ, X, Y, Z, 0, 2), X, Y, Z, 1, 2), X, Y, Z, 2, 2);
  const steps = [];
  for (let s = 1; s * cell <= reach; s += s < 4 ? 1 : 1.6) steps.push(s);
  let rim = 1;
  for (let s = 1; s < steps.length; s++) rim = Math.max(rim, Math.ceil(steps[s] - steps[s - 1]) + 1);
  const GX = X + 2 * rim,
    GXY = GX * (Y + 2 * rim);
  const G = new Uint8Array(GXY * (Z + 2 * rim)).fill(3);
  markGrid(G, occ, ground, L, cell, X, Y, Z, rim, GX, GXY);
  const off = [],
    vis = [],
    end = [];
  for (const d of DIRS) {
    const first = off.length;
    let prev = 0;
    for (const s of steps) {
      const o = Math.round(d[0] * s) + Math.round(d[1] * s) * GX + Math.round(d[2] * s) * GXY;
      if (o === prev && off.length > first) continue;
      off.push(o);
      vis.push(1 - (1 - 0.6 * ((s * cell) / reach)));
      prev = o;
    }
    end.push(off.length);
  }
  const wts = Float64Array.from(DIRS.map((d) => 0.4 + Math.max(d[1], 0)));
  const wsum = wts.reduce((a, b) => a + b, 0);
  const out = new Float32Array(N).fill(-1);
  traceSky(
    out,
    G,
    near,
    X,
    Y,
    Z,
    rim,
    GX,
    GXY,
    Int32Array.from(off),
    Float64Array.from(vis),
    Int32Array.from(end),
    wts,
    wsum,
  );
  fillHoles(out, X, Y, Z);
  const data = new Uint8Array(N);
  for (let q = 0; q < N; q++) data[q] = out[q] < 0 ? 60 : clamp(out[q]) * 255;
  return { lo: L, cell, n: [X, Y, Z], data };
}

export const VSTRIDE = 40;
export const VLAYOUT = [
  {
    arrayStride: VSTRIDE,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
      { shaderLocation: 2, offset: 16, format: 'float32x2' },
      { shaderLocation: 3, offset: 24, format: 'uint8x4' },
      { shaderLocation: 4, offset: 28, format: 'unorm8x4' },
      { shaderLocation: 5, offset: 32, format: 'unorm8x4' },
      { shaderLocation: 6, offset: 36, format: 'uint16x2' },
    ],
  },
];
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round(v < -1 ? -127 : v > 1 ? 127 : v * 127) & 255;

export function packVerts(g, m, buf, at, panelBase, obj) {
  const F = new Float32Array(buf),
    U = new Uint8Array(buf),
    H = new Uint16Array(buf),
    V = g.v,
    nv = g.nv;
  const m0 = m[0],
    m1 = m[1],
    m2 = m[2],
    m4 = m[4],
    m5 = m[5],
    m6 = m[6],
    m8 = m[8],
    m9 = m[9],
    m10 = m[10],
    m12 = m[12],
    m13 = m[13],
    m14 = m[14];
  let cr = NaN,
    cg = NaN,
    cb = NaN,
    pr = 0,
    pg = 0,
    pb = 0;
  for (let k = 0; k < nv; k++) {
    const o = k * VF,
      f = (at + k) * 10,
      b = f * 4;
    const x = V[o],
      y = V[o + 1],
      z = V[o + 2];
    F[f] = m0 * x + m4 * y + m8 * z + m12;
    F[f + 1] = m1 * x + m5 * y + m9 * z + m13;
    F[f + 2] = m2 * x + m6 * y + m10 * z + m14;
    const a = V[o + 3],
      c = V[o + 4],
      d = V[o + 5];
    U[b + 12] = s8(m0 * a + m4 * c + m8 * d);
    U[b + 13] = s8(m1 * a + m5 * c + m9 * d);
    U[b + 14] = s8(m2 * a + m6 * c + m10 * d);
    U[b + 15] = V[o + 20] * 32;
    F[f + 4] = V[o + 9];
    F[f + 5] = V[o + 10];
    if (V[o + 6] !== cr || V[o + 7] !== cg || V[o + 8] !== cb) {
      cr = V[o + 6];
      cg = V[o + 7];
      cb = V[o + 8];
      pr = u8(Math.sqrt(Math.max(cr, 0)));
      pg = u8(Math.sqrt(Math.max(cg, 0)));
      pb = u8(Math.sqrt(Math.max(cb, 0)));
    }
    U[b + 24] = pr;
    U[b + 25] = pg;
    U[b + 26] = pb;
    U[b + 27] = V[o + 11];
    const sd = V[o + 13];
    U[b + 28] = u8(sd - Math.floor(sd) || (sd >= 1 ? 0.999 : 0));
    U[b + 29] = u8(V[o + 14]);
    U[b + 30] = u8(V[o + 15]);
    U[b + 31] = u8(V[o + 12]);
    U[b + 32] = u8(V[o + 16]);
    U[b + 33] = u8(V[o + 17]);
    U[b + 34] = u8(V[o + 21]);
    U[b + 35] = u8(V[o + 19] / 0.51);
    H[(b + 36) >> 1] = V[o + 18] > 0 ? V[o + 18] + panelBase : 0;
    H[(b + 38) >> 1] = obj;
  }
}
export const PSTRIDE = 32;
export function packPanel(P, out, at) {
  const o = at * PSTRIDE,
    c = P.col || [0.5, 0.5, 0.5],
    r = P.rect || [0, 0, 0, 0],
    mi = P.misc || [0, 0, 0, 0],
    pr = P.prof || [1, 1, 0, 0];
  out.set(
    [
      P.o[0],
      P.o[1],
      P.o[2],
      P.w,
      P.U[0],
      P.U[1],
      P.U[2],
      P.h,
      P.V[0],
      P.V[1],
      P.V[2],
      P.kind,
      P.N[0],
      P.N[1],
      P.N[2],
      P.seed || 0,
      pr[0],
      pr[1],
      pr[2],
      pr[3],
      r[0],
      r[1],
      r[2],
      r[3],
      c[0],
      c[1],
      c[2],
      P.facing ?? 0.5,
      mi[0],
      mi[1],
      mi[2],
      mi[3],
    ],
    o,
  );
}
