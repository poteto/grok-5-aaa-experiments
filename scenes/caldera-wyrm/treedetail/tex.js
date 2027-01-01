const TAU = Math.PI * 2;
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.s = (k = 1) => (f() * 2 - 1) * k;
  f.i = (n) => Math.floor(f() * n);
  return f;
}
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function H2(i, j, s) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, n) => ((i % n) + n) % n;

function vn(x, y, px, py, s) {
  const X = x * px,
    Y = y * py,
    i = Math.floor(X),
    j = Math.floor(Y),
    u = X - i,
    v = Y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const i0 = wrap(i, px),
    i1 = wrap(i + 1, px),
    j0 = wrap(j, py),
    j1 = wrap(j + 1, py);
  return mix(mix(H2(i0, j0, s), H2(i1, j0, s), a), mix(H2(i0, j1, s), H2(i1, j1, s), a), b);
}
function fbm(x, y, px, py, s, o = 4) {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, px, py, s + k);
    n += a;
    a *= 0.5;
    px *= 2;
    py *= 2;
  }
  return t / n;
}

function cells(x, y, px, py, s, jit, out, ax = 1) {
  const X = x * px,
    Y = y * py,
    i = Math.floor(X),
    j = Math.floor(Y);
  let d1 = 9,
    d2 = 9,
    id = 0,
    ox = 0,
    oy = 0,
    bx = 0,
    by = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = wrap(i + a, px),
        cj = wrap(j + b, py);
      const dx = i + a + 0.5 + (H2(ci, cj, s) - 0.5) * jit - X,
        dy = (j + b + 0.5 + (H2(ci, cj, s + 1) - 0.5) * jit - Y) * ax;
      const d = dx * dx + dy * dy;
      if (d < d1) {
        d2 = d1;
        bx = ox;
        by = oy;
        d1 = d;
        ox = dx;
        oy = dy;
        id = H2(ci, cj, s + 2);
      } else if (d < d2) {
        d2 = d;
        bx = dx;
        by = dy;
      }
    }
  const ex = bx - ox,
    ey = by - oy,
    el = Math.sqrt(ex * ex + ey * ey) || 1;
  out[0] = ((ox + bx) * 0.5 * ex + (oy + by) * 0.5 * ey) / el;
  out[1] = id;
  out[2] = ox;
  out[3] = oy;
  out[4] = Math.abs(ey / el);
  return out;
}

export const WS = 512,
  WOOD_M = [1.2, 2.4],
  LAYERS = 4;

function barkLayer(Hh, Tn, young) {
  const R = rng(young ? 8 : 5),
    c2 = [0, 0, 0, 0, 0],
    nF = young ? 20 : 9;
  const F = [];
  for (let k = 0; k < nF; k++)
    F.push({
      x: (k + R.s(0.3)) / nF,
      p: R() * 6,
      q: R() * 6,
      a: R.r(0.08, 0.25) / nF,
      w: R.r(0.7, 1.3),
      m: 1 + R.i(2),
    });
  const fx = (k, y) => {
    const f = F[wrap(k, nF)];
    return (
      f.x + Math.floor(k / nF) + f.a * Math.sin(y * TAU * f.m + f.p) + f.a * 0.35 * Math.sin(y * TAU * (f.m + 3) + f.q)
    );
  };
  const strips = [];
  for (let k = 0; k < nF; k++) {
    const cuts = [];
    const y0 = R();
    let y = y0;
    while (y < y0 + 0.93) {
      cuts.push({
        y,
        id: R(),
        sk: R.s(0.06),
        open: R.r(0.2, 1),
        fork: R() < 0.4 ? R.r(0.35, 0.65) : -1,
        fl: R.r(0.3, 1),
      });
      y += young ? R.r(0.04, 0.12) : R.r(0.07, 0.24);
    }
    strips.push(cuts);
  }
  const row = new Float32Array(nF + 3);
  for (let j = 0; j < WS; j++) {
    const y = j / WS;
    for (let k = -1; k <= nF + 1; k++) row[k + 1] = fx(k, y);
    for (let i = 0; i < WS; i++) {
      const x = i / WS,
        o = j * WS + i;
      const w2 = fbm(x, y, 16, 16, 21, 2) - 0.5,
        w3 = vn(x, y, 64, 48, 23) - 0.5;
      let X = x + w2 * 0.03 + w3 * 0.006;
      while (X < row[1]) X += 1;
      while (X >= row[nF + 1]) X -= 1;
      let k = 0;
      while (k < nF - 1 && row[k + 2] <= X) k++;
      const x0 = row[k + 1],
        x1 = row[k + 2],
        u = (X - x0) / (x1 - x0);
      const cuts = strips[k];
      let Y = y + w2 * 0.02;
      if (Y < cuts[0].y) Y += 1;
      let m = 0;
      while (m < cuts.length - 1 && cuts[m + 1].y + cuts[m + 1].sk * (u - 0.5) <= Y) m++;
      const C = cuts[m],
        N = cuts[(m + 1) % cuts.length];
      const ya = C.y + C.sk * (u - 0.5),
        yb = (m < cuts.length - 1 ? N.y : N.y + 1) + N.sk * (u - 0.5),
        v = clamp((Y - ya) / (yb - ya));
      const broad = fbm(x, y, 3, 4, 31, 2);
      const side = u < 0.5 ? F[k].w : F[(k + 1) % nF].w;
      const fw = (young ? 0.007 : 0.016) * side * (0.5 + 1.1 * broad);
      const endR = 1 + 1.5 * Math.pow(Math.abs(v * 2 - 1), 4) * C.open;
      let ex = Math.min(X - x0, x1 - X) * 1.2;
      if (C.fork > 0) {
        const d = Math.abs(u - C.fork - 0.05 * Math.sin(v * 8)) * (x1 - x0) * 1.2;
        ex = Math.min(ex, d * 1.8 + (1 - ss(1 - C.fl - 0.2, 1 - C.fl + 0.2, v)) * 0.05);
      }
      const ey = Math.min(Y - ya, yb - Y) * 2.4;
      const open = v < 0.5 ? C.open : N.open;
      const plate = ss(0, fw * 2.2 * endR, ex),
        cross = 1 - open * (1 - ss(0, fw * 1.2, ey));
      cells(x + w2 * 0.02, y, young ? 40 : 30, young ? 40 : 36, 9, 1, c2, 1);
      const fl = ss(0, 0.3, c2[0]),
        fresh = c2[1] > 0.88 ? 1 : 0;
      const grain = vn(x, y, 128, 32, 41);
      const dome = Math.sin(u * Math.PI);
      let h = plate * (0.35 + 0.65 * cross) * (0.72 + 0.18 * C.id + 0.12 * dome);
      h -= plate * (0.09 * (1 - fl) + 0.07 * c2[1] + 0.05 * grain + 0.1 * fresh);
      h += (1 - plate) * 0.12 * grain;
      Hh[o] = clamp(h);
      Tn[o] = clamp(0.2 + 0.55 * C.id + 0.3 * (c2[1] - 0.5) + 0.4 * fresh + 0.2 * (grain - 0.5));
    }
  }
}
function deadLayer(Hh, Tn) {
  const R = rng(77),
    checks = [];
  for (let k = 0; k < 46; k++) {
    const big = k < 9;
    checks.push({
      x: R(),
      y: R(),
      L: big ? R.r(0.25, 0.6) : R.r(0.04, 0.2),
      w: big ? R.r(0.006, 0.013) : R.r(0.002, 0.005),
      d: big ? 1 : R.r(0.3, 0.6),
      p: R() * 6,
    });
  }
  const knots = [];
  for (let k = 0; k < 5; k++) knots.push({ x: R(), y: R(), r: R.r(0.012, 0.035) });
  const C = new Float32Array(WS * WS);
  for (const q of checks) {
    const n = Math.ceil(q.L * WS);
    for (let s = 0; s < n; s++) {
      const t = s / n,
        tp = Math.pow(Math.sin(Math.PI * t), 0.7),
        w = q.w * tp * (0.8 + 0.3 * Math.sin(t * 23 + q.p)) * WS;
      const cx = (q.x + 0.004 * Math.sin(t * 9 + q.p) + 0.002 * Math.sin(t * 31 + q.p)) * WS,
        row = wrap(Math.floor(q.y * WS) + s, WS);
      for (let d = -Math.ceil(w + 1); d <= w + 1; d++) {
        const col = wrap(Math.floor(cx) + d, WS),
          v = (1 - ss(w * 0.3, w + 0.8, Math.abs(d))) * q.d * (0.4 + 0.6 * tp);
        const o = row * WS + col;
        if (v > C[o]) C[o] = v;
      }
    }
  }
  for (let j = 0; j < WS; j++)
    for (let i = 0; i < WS; i++) {
      const x = i / WS,
        y = j / WS,
        o = j * WS + i;
      let X = x,
        kn = 0,
        ring = 0;
      for (const k of knots) {
        let dx = x - k.x,
          dy = y - k.y;
        dx -= Math.round(dx);
        dy -= Math.round(dy);
        dy *= 1.5;
        const d = Math.hypot(dx, dy) / k.r;
        if (d < 5) {
          X += (dx / (Math.abs(dx) + k.r)) * k.r * 1.2 * Math.exp(-d * 0.6);
          kn = Math.max(kn, 1 - ss(0.7, 1.0, d));
          ring = Math.max(ring, Math.exp(-((d - 1.05) ** 2) * 12) * 0.6);
        }
      }
      const w = fbm(x, y, 3, 2, 51, 3) - 0.5;
      const g1 = vn(X + w * 0.06, y, 48, 3, 52),
        g2 = vn(X + w * 0.06, y, 128, 8, 53),
        g3 = fbm(X + w * 0.1, y, 8, 2, 54, 3);
      const ridge = 1 - Math.abs(g1 * 2 - 1);
      let h = 0.62 + 0.22 * ridge + 0.1 * (g2 - 0.5) + 0.2 * (g3 - 0.5) - C[o] * 0.75 - ring * 0.3 + kn * 0.15;
      Hh[o] = clamp(h);
      Tn[o] = clamp(0.5 + 0.7 * (g3 - 0.5) + 0.3 * (g2 - 0.5) + 0.2 * (ridge - 0.5) - kn * 0.6);
    }
}
function charLayer(Hh, Tn) {
  const R = rng(91),
    cols = [];
  let x = 0;
  while (x < 1) {
    const w = R.r(0.04, 0.09);
    cols.push({ x, w });
    x += w;
  }
  for (const c of cols) {
    c.x /= x;
    c.w /= x;
    c.cuts = [];
    let y = R() * 0.05;
    const y0 = y;
    while (y < y0 + 0.97) {
      c.cuts.push({ y, id: R(), sk: R.s(0.5) });
      y += c.w * 0.5 * R.r(0.8, 2.2);
    }
    c.deep = R.r(0.6, 1);
  }
  for (let j = 0; j < WS; j++)
    for (let i = 0; i < WS; i++) {
      const u = i / WS,
        v = j / WS,
        o = j * WS + i;
      let X = u + (vn(u, v, 6, 6, 61) - 0.5) * 0.012 + (vn(u, v, 40, 60, 63) - 0.5) * 0.006;
      X -= Math.floor(X);
      let k = 0;
      while (k < cols.length - 1 && cols[k + 1].x <= X) k++;
      const c = cols[k],
        fx = (X - c.x) / c.w;
      let Y = v + (fx - 0.5) * 0.012 * (c.deep - 0.8) * 5 + (vn(u, v, 40, 40, 64) - 0.5) * 0.004;
      const cuts = c.cuts;
      if (Y < cuts[0].y) Y += 1;
      let m = 0;
      while (m < cuts.length - 1 && cuts[m + 1].y <= Y) m++;
      const y1 = m < cuts.length - 1 ? cuts[m + 1].y : cuts[0].y + 1,
        fy = (Y - cuts[m].y) / (y1 - cuts[m].y),
        id = cuts[m].id;
      const ex = Math.min(fx, 1 - fx) * c.w * 1.2,
        ey = Math.min(fy, 1 - fy) * (y1 - cuts[m].y) * 2.4;
      const e = Math.min(ex, ey * (id > 0.75 ? 4 : 1.0 + id));
      const blk = ss(0.001, 0.012, e);
      const dome = Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI);
      const fine = vn(u, v, 128, 128, 62);
      Hh[o] = clamp(blk * (0.65 + 0.2 * id + 0.12 * dome + 0.08 * (fine - 0.5)) + (1 - c.deep) * 0.2 * (1 - blk));
      Tn[o] = clamp(id * 0.7 + 0.3 * fine);
    }
}

export function woodTextures() {
  const N = WS * WS,
    out = [];
  const gens = [(h, t) => barkLayer(h, t, false), (h, t) => barkLayer(h, t, true), deadLayer, charLayer];
  const relief = [0.035, 0.015, 0.02, 0.014];
  gens.forEach((g, L) => {
    const Hh = new Float32Array(N),
      Tn = new Float32Array(N);
    g(Hh, Tn);
    const D = new Uint8Array(N * 4),
      kx = (relief[L] / (WOOD_M[0] / WS)) * 0.5,
      ky = (relief[L] / (WOOD_M[1] / WS)) * 0.5;
    for (let j = 0; j < WS; j++)
      for (let i = 0; i < WS; i++) {
        const o = j * WS + i,
          l = Hh[j * WS + ((i + WS - 1) % WS)],
          r = Hh[j * WS + ((i + 1) % WS)],
          u = Hh[((j + WS - 1) % WS) * WS + i],
          d = Hh[((j + 1) % WS) * WS + i];
        const sx = -(r - l) * kx,
          sy = -(d - u) * ky,
          il = 1 / Math.sqrt(sx * sx + sy * sy + 1);
        D[o * 4] = 127.5 + 127.5 * sx * il;
        D[o * 4 + 1] = 127.5 + 127.5 * sy * il;
        D[o * 4 + 2] = Hh[o] * 255;
        D[o * 4 + 3] = Tn[o] * 255;
      }
    out.push(mips(D, WS, WS, 10));
  });
  return out;
}
function mips(D, w, h, n) {
  const L = [D];
  for (let m = 1; m < n; m++) {
    const W2 = Math.max(1, w >> 1),
      H2_ = Math.max(1, h >> 1),
      O = new Uint8Array(W2 * H2_ * 4);
    for (let j = 0; j < H2_; j++)
      for (let i = 0; i < W2; i++)
        for (let c = 0; c < 4; c++) {
          const a = (j * 2 * w + i * 2) * 4 + c,
            b = a + w * 4;
          O[(j * W2 + i) * 4 + c] = (D[a] + D[a + 4] + D[b] + D[b + 4] + 2) >> 2;
        }
    L.push(O);
    D = O;
    w = W2;
    h = H2_;
  }
  return L;
}

export function needleTexture() {
  const N = WS * WS,
    R = rng(321),
    Z = new Float32Array(N).fill(-1),
    C = new Float32Array(N * 4);
  for (let k = 0; k < 70; k++) {
    const cx = R() * WS,
      cy = R() * WS,
      ax = R.s(0.9),
      z0 = R(),
      tone = R.r(0.7, 1.1);
    for (let n = 0; n < 60; n++) {
      const t = R(),
        a = ax + R.s(1.1) * (1 - t * 0.6),
        L = R.r(50, 95),
        dx = Math.sin(a),
        dy = -Math.cos(a);
      const x0 = cx + Math.sin(ax) * t * 40,
        y0 = cy - Math.cos(ax) * t * 40,
        z = z0 + R() * 0.2,
        v = tone * R.r(0.7, 1.2);
      for (let s = 0; s < L; s++) {
        const u = s / L,
          w = 3.2 * (1 - u * 0.7);
        for (let o = -w; o <= w; o += 0.8) {
          const i = (Math.floor(x0 + dx * s - dy * o) + WS * 4) % WS,
            j = (Math.floor(y0 + dy * s + dx * o) + WS * 4) % WS,
            q = j * WS + i;
          if (z < Z[q]) continue;
          Z[q] = z;
          C[q * 4] = clamp((0.25 + 0.6 * u + 0.2 * z0) * v);
          C[q * 4 + 1] = 0.5 + dx * 0.5;
          C[q * 4 + 2] = 0.5 + (v - 0.9);
          C[q * 4 + 3] = 1;
        }
      }
    }
  }
  const D = new Uint8Array(N * 4);
  for (let q = 0; q < N; q++) {
    const on = C[q * 4 + 3] > 0;
    D[q * 4] = on ? C[q * 4] * 255 : 40;
    D[q * 4 + 1] = on ? C[q * 4 + 1] * 255 : 128;
    D[q * 4 + 2] = on ? clamp(C[q * 4 + 2]) * 255 : 128;
    D[q * 4 + 3] = on ? 255 : 0;
  }
  return mips(D, WS, WS, 10);
}
