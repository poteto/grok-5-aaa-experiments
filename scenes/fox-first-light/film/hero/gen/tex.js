import { rng, clamp, sat, lerp, sstep, ihash } from './core.js';

export const TILE = [0.8, 0.8, 0.8, 1.6, 1.6];
export const LAYERS = 5;

function lattice(seed) {
  const R = rng(seed),
    T = new Float32Array(256 * 256);
  for (let i = 0; i < T.length; i++) T[i] = R();
  return T;
}
const LAT = lattice(99);
function vn(x, y, px, py, o) {
  const fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  let x0 = fx % px;
  if (x0 < 0) x0 += px;
  let y0 = fy % py;
  if (y0 < 0) y0 += py;
  const x1 = x0 + 1 === px ? 0 : x0 + 1,
    y1 = y0 + 1 === py ? 0 : y0 + 1;
  const ox = o * 37,
    oy = o * 91;
  const r0 = ((y0 + oy) & 255) << 8,
    r1 = ((y1 + oy) & 255) << 8,
    c0 = (x0 + ox) & 255,
    c1 = (x1 + ox) & 255;
  const a = LAT[r0 | c0],
    b = LAT[r0 | c1],
    c = LAT[r1 | c0],
    d = LAT[r1 | c1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(u, v, fx, fy, oct, o) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vn(u * fx, v * fy, fx, fy, o + i * 7);
    n += a;
    a *= 0.5;
    fx = Math.min(256, fx * 2);
    fy = Math.min(256, fy * 2);
  }
  return s / n;
}

function coarse(S, n, fn) {
  const G = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) G[j * n + i] = fn(i / n, j / n);
  const k = n / S;
  return (x, y) => {
    const fx = x * k,
      fy = y * k,
      i = fx | 0,
      j = fy | 0,
      u = fx - i,
      v = fy - j,
      i1 = (i + 1) % n,
      j1 = (j + 1) % n;
    const a = G[j * n + i],
      b = G[j * n + i1],
      c = G[j1 * n + i],
      d = G[j1 * n + i1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function layer(S) {
  const n = S * S;
  return {
    S,
    col: new Float32Array(n * 3),
    h: new Float32Array(n),
    r: new Float32Array(n),
    m: new Float32Array(n),
    ao: new Float32Array(n),
  };
}

function paper(S) {
  const L = layer(S),
    R = rng(4101),
    { col, h, r, m } = L,
    n = S * S;
  const px = TILE[0] / S;
  const broad = coarse(S, 64, (u, v) => fbm(u, v, 3, 6, 3, 1));
  const warm = coarse(S, 64, (u, v) => fbm(u, v, 4, 5, 3, 2));
  const lich = coarse(S, 128, (u, v) => fbm(u, v, 6, 8, 4, 3));
  const tone = new Float32Array(n),
    peel = new Float32Array(n),
    lip = new Float32Array(n),
    age = new Float32Array(n);
  const ns = 70;
  for (let k = 0; k < ns; k++) {
    const cx = R() * S,
      cy = R() * S,
      hw = R.range(0.08, 0.4) / px,
      hh = R.range(0.012, 0.07) / px;
    const tn = R.range(-1, 1),
      pl = R() < 0.22 ? R.range(0.5, 1) : 0,
      ag = R() < 0.35 ? R.range(0.5, 1) : R() * 0.3,
      lift = R();
    const sd = k * 5.3,
      sk = R.gauss() * 0.03,
      lipK = R() < 0.6 ? R.range(0.4, 1) : 0.15,
      side = R() < 0.5;
    const ext = hh * 1.8;
    for (let x = Math.floor(cx - hw); x <= cx + hw; x++) {
      const t = (x - cx) / hw,
        at = Math.abs(t);
      const taper = Math.pow(Math.max(0, 1 - at * at * at), 0.5);
      const e0 =
        (vn(x * 0.02 + sd, sd, 256, 256, 7) - 0.5) * hh * 0.9 + (vn(x * 0.2, sd, 256, 256, 8) - 0.5) * hh * 0.25;
      const e1 =
        (vn(x * 0.025 + sd, sd + 9, 256, 256, 9) - 0.5) * hh * 0.9 + (vn(x * 0.23, sd, 256, 256, 10) - 0.5) * hh * 0.25;
      const yc = cy + sk * (x - cx);
      const y0 = yc - (hh + e0) * taper,
        y1 = yc + (hh + e1) * taper;
      const xi = ((x % S) + S) % S;
      for (let y = Math.floor(y0); y <= y1; y++) {
        const o = (((y % S) + S) % S) * S + xi;
        tone[o] = tn;
        peel[o] = pl;
        age[o] = ag;
        h[o] = lift * 0.3 - pl * 0.25;
        const d = (side ? y - y0 : y1 - y) * px,
          de = (1 - at) * hw * px;
        lip[o] = lipK * Math.max(Math.exp(-d / 0.003), pl ? Math.exp(-de / 0.005) : 0);
      }
    }
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        u = i / S,
        v = j / S;
      const b = broad(i, j),
        w = warm(i, j);
      const stri = vn(u * 12, v * 256, 12, 256, 11) * 0.6 + vn(u * 32, v * 256, 32, 256, 12) * 0.4;
      const band = vn(u * 4, v * 48, 4, 48, 15);
      const fine = vn(u * 128, v * 256, 128, 256, 13);
      const spk = vn(u * 256, v * 256, 256, 256, 14) * 0.6 + vn(u * 96, v * 128, 96, 128, 16) * 0.4;
      const k =
        1.02 + (b - 0.5) * 0.36 + tone[o] * 0.09 + (stri - 0.5) * 0.16 + (fine - 0.5) * 0.07 + (band - 0.5) * 0.14;
      let cr = k,
        cg = k * 0.99,
        cb = k * 0.97;
      const p = peel[o] * (0.55 + 0.45 * sstep(0.35, 0.6, w));
      cr *= lerp(1, 0.95, p);
      cg *= lerp(1, 0.84, p);
      cb *= lerp(1, 0.76, p);
      const ag = age[o] * 0.8;
      cr *= lerp(1, 0.8, ag);
      cg *= lerp(1, 0.8, ag);
      cb *= lerp(1, 0.79, ag);
      const li = sstep(0.55, 0.7, lich(i, j) + (spk - 0.5) * 0.5) * (0.45 + 0.55 * age[o]);
      cr *= lerp(1, 0.72, li);
      cg *= lerp(1, 0.74, li);
      cb *= lerp(1, 0.68, li);
      const lp = lip[o];
      cr *= 1 - lp * 0.38;
      cg *= 1 - lp * 0.42;
      cb *= 1 - lp * 0.46;
      col[o * 3] = cr;
      col[o * 3 + 1] = cg;
      col[o * 3 + 2] = cb;
      h[o] += (stri - 0.5) * 0.25 + lp * 0.6 + li * (spk - 0.3) * 0.3 + (fine - 0.5) * 0.1;
      r[o] = 0.55 + ag * 0.15 + li * 0.3 - p * 0.08 + (stri - 0.5) * 0.1;
    }
  const dens = coarse(S, 32, (u, v) => fbm(u, v, 3, 8, 2, 21));
  for (let q = 0; q < 2200; q++) {
    const cx = R() * S,
      cy = R() * S,
      d = dens(cx | 0, cy | 0);
    if (R() > sstep(0.3, 0.65, d) * 0.9 + 0.12) continue;
    const big = R() < 0.12;
    const L2 = ((big ? R.range(0.02, 0.055) : 0.004 + 0.022 * R() ** 2) / px) * 0.5;
    const T2 = Math.max(0.55, (big ? R.range(0.0014, 0.0028) : R.range(0.0006, 0.0013)) / px);
    const dark = R.range(0.5, 1),
      bend = R.gauss() * 0.04,
      tilt = R.gauss() * 0.03,
      warmL = R();
    for (let x = Math.floor(cx - L2 - 1); x <= Math.ceil(cx + L2 + 1); x++) {
      const t = (x - cx) / L2;
      if (Math.abs(t) >= 1) continue;
      const prof = Math.sqrt(1 - t * t) * (0.7 + 0.6 * vn(x * 0.4, q, 256, 256, 22));
      const yc = cy + tilt * (x - cx) + bend * (x - cx) * t,
        th = T2 * prof;
      for (let yy = Math.floor(yc - th - 1); yy <= Math.ceil(yc + th + 1); yy++) {
        const a = sat(th + 0.5 - Math.abs(yy - yc)) * dark;
        if (a <= 0) continue;
        const o = (((yy % S) + S) % S) * S + (((x % S) + S) % S);
        if (a > m[o]) {
          m[o] = a;
          const z = 1 - a * 0.6;
          col[o * 3] = Math.min(col[o * 3], z * (1 + warmL * 0.6 * a) + 0.05);
          col[o * 3 + 1] = Math.min(col[o * 3 + 1], z * (1 + warmL * 0.2 * a) + 0.03);
          col[o * 3 + 2] = Math.min(col[o * 3 + 2], z * 0.95 + 0.02);
          h[o] += a * 0.35;
          r[o] = lerp(r[o], 0.85, a);
        }
      }
    }
  }
  L.depth = 0.0035;
  return L;
}

function cells(NX, NY, seed, jit = 0.9, stag = 0) {
  const R = rng(seed),
    C = new Float32Array(NX * NY * 6);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = (j * NX + i) * 6;
      C[k] = 0.5 + (R() - 0.5) * jit + (j & 1) * stag;
      C[k + 1] = 0.5 + (R() - 0.5) * jit;
      C[k + 2] = R();
      C[k + 3] = R();
      C[k + 4] = R();
      C[k + 5] = R();
    }
  return { NX, NY, C };
}
const CO = new Float32Array(8);

function cellAt(G, x, y, dia, ry = 1, rx = 1) {
  const { NX, NY, C } = G,
    ci = Math.floor(x),
    cj = Math.floor(y);
  let d1 = 1e9,
    d2 = 1e9,
    k1 = 0,
    k2 = 0,
    ax = 0,
    ay = 0;
  for (let dj = -ry; dj <= ry; dj++) {
    const jj = cj + dj,
      row = (((jj % NY) + NY) % NY) * NX;
    for (let di = -rx; di <= rx; di++) {
      const ii = ci + di,
        k = (row + (((ii % NX) + NX) % NX)) * 6;
      const dx = x - ii - C[k],
        dy = y - jj - C[k + 1],
        ex = dx < 0 ? -dx : dx,
        ey = dy < 0 ? -dy : dy;
      const d = Math.sqrt(dx * dx + dy * dy) * (1 - dia) + (ex + ey) * dia;
      if (d < d1) {
        d2 = d1;
        k2 = k1;
        d1 = d;
        k1 = k;
        ax = dx;
        ay = dy;
      } else if (d < d2) {
        d2 = d;
        k2 = k;
      }
    }
  }
  CO[0] = (d2 - d1) * 0.5;
  CO[1] = k1;
  CO[2] = k2;
  CO[3] = ax;
  CO[4] = ay;
  CO[5] = d1;
}

function crust(S) {
  const L = layer(S),
    { col, h, r, m } = L,
    R = rng(7207);
  const NF = 15;
  const fis = [];
  for (let i = 0; i < NF; i++)
    fis.push({
      x: (i + R.range(-0.3, 0.3)) / NF,
      a1: R.range(0.01, 0.03),
      f1: R.int(1, 3),
      p1: R() * 6.28,
      a2: R.range(0.004, 0.012),
      f2: R.int(3, 7),
      p2: R() * 6.28,
      w: R.range(0.5, 1.4),
      o: i * 3.3,
    });
  const FX = new Float32Array(NF * S),
    FW = new Float32Array(NF * S);
  for (let i = 0; i < NF; i++)
    for (let j = 0; j < S; j++) {
      const F = fis[i],
        v = j / S,
        t = v * 6.2832;
      FX[i * S + j] =
        F.x +
        F.a1 * Math.sin(t * F.f1 + F.p1) +
        F.a2 * Math.sin(t * F.f2 + F.p2) +
        (vn(v * 24, F.o, 24, 256, 71) - 0.5) * 0.014 +
        (vn(v * 96, F.o, 96, 256, 72) - 0.5) * 0.005;
      FW[i * S + j] = F.w * (0.25 + 1.3 * sstep(0.25, 0.75, vn(v * 6, F.o, 6, 256, 73)));
    }
  const G2 = cells(30, 14, 7208, 1, 0.5),
    G3 = cells(80, 56, 7209, 1, 0),
    G1 = cells(12, 5, 7210, 0.9, 0.5);
  const wx = coarse(S, 128, (u, v) => fbm(u, v, 4, 3, 4, 31) - 0.5),
    wy = coarse(S, 128, (u, v) => fbm(u, v, 4, 3, 4, 32) - 0.5);
  const big = coarse(S, 64, (u, v) => fbm(u, v, 3, 2, 3, 33)),
    big2 = coarse(S, 64, (u, v) => fbm(u, v, 5, 4, 3, 38));
  const colTop = fis.map(() => R.range(0.7, 1)),
    colOrd = fis.map(() => R());
  const lens = new Float32Array(S * S).fill(1),
    mk = S - 1,
    Q = rng(7211),
    pm = S / TILE[1];
  for (let k = 0; k < 46; k++) {
    const cx = Q() * S,
      cy = Q() * S,
      hw = Q.range(0.03, 0.075) * pm,
      hh = Math.min(0.25 * pm, hw * Q.range(2.5, 4.5)),
      o0 = Q() * 0.45,
      sk = Q.gauss() * 0.12;
    for (let y = -hh | 0; y <= hh; y++) {
      const t = y / hh,
        w = hw * Math.pow(1 - t * t, 0.8) * (0.8 + 0.4 * vn(y * 0.04 + k * 9, k, 256, 256, 75)),
        xc = cx + sk * y + (vn(y * 0.015, k * 3, 256, 256, 76) - 0.5) * hw;
      const row = (((cy | 0) + y) & mk) * S;
      for (let x = -w | 0; x <= w; x++) {
        const e = Math.hypot(x / (w + 1e-3), t),
          v = o0 + e * e * 0.6,
          o = row + (((xc | 0) + x) & mk);
        if (v < lens[o]) lens[o] = v;
      }
    }
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        u = i / S,
        v = j / S;
      let dl = 9,
        dr = 9,
        il = 0,
        ir = 0;
      const c0 = Math.floor(u * NF);
      for (let q = -3; q <= 3; q++) {
        const k = (c0 + q + NF) % NF;
        let d = u - FX[k * S + j];
        d -= Math.round(d);
        if (d >= 0 && d < dl) {
          dl = d;
          il = k;
        }
        if (d < 0 && -d < dr) {
          dr = -d;
          ir = k;
        }
      }
      const j1 = vn(u * 64, v * 48, 64, 48, 34) - 0.5,
        j2 = vn(u * 192, v * 128, 192, 128, 35) - 0.5;
      const pu = u + wx(i, j) * 0.08 + j1 * 0.01 + j2 * 0.004,
        pv = v + wy(i, j) * 0.1 + j1 * 0.01 + j2 * 0.004;
      const wl = 0.011 * FW[il * S + j],
        wr = 0.011 * FW[ir * S + j];
      const el = (dl + j2 * 0.004) / wl,
        er = (dr + j2 * 0.004) / wr,
        e = Math.min(el, er);
      const across = dl / (dl + dr + 1e-6);
      cellAt(G1, pu * 12, pv * 5, 0.5, 1, 1);
      const e1 = CO[0],
        g1id = G1.C[CO[1] + 2],
        g1b = G1.C[CO[1] + 3];
      cellAt(G2, pu * 30 + il * 3.7, pv * 14 + il * 1.3, 0.55);
      const e2 = CO[0],
        f = G2.C[CO[1] + 2],
        f2 = G2.C[CO[1] + 3],
        fx = CO[3],
        fy = CO[4];
      cellAt(G3, pu * 80 + f * 3, pv * 56, 0.3);
      const e3 = CO[0],
        g = G3.C[CO[1] + 2],
        gx = CO[3];
      const bg = big(i, j),
        bg2 = big2(i, j);
      const wall = sstep(0, 1, e),
        sh = sstep(0.5, 4, e);
      const split = lerp(1, sstep(0, 0.12, e1), sstep(0.4, 0.6, bg) * 0.8);
      let H = wall * (0.6 + 0.4 * sh) * colTop[il] * (0.45 + 0.55 * split);
      H *= 0.85 + 0.15 * Math.sin(across * 3.1416);
      const open2 = f2 > 0.4 ? 1 : 0.2,
        sub = sstep(0, 0.06 + 0.12 * f, e2);
      H += wall * ((f - 0.5) * 0.28 + (fx * (f2 - 0.5) + fy * (f - 0.5)) * 0.3 - (1 - sub) * 0.28 * open2);
      const st = H * 5 + f,
        fl = Math.floor(st);
      H = lerp(H, (fl + sstep(0.55, 1, st - fl) - f) / 5, 0.5);
      const sub3 = sstep(0, 0.15, e3);
      const fib = vn(pu * 256, pv * 40, 256, 40, 36),
        fib2 = vn(pu * 96, pv * 16, 96, 16, 39);
      H +=
        (0.3 + 0.7 * wall) *
        ((g - 0.5) * 0.08 + gx * 0.06 - (1 - sub3) * 0.06 + (fib - 0.5) * 0.08 + (fib2 - 0.5) * 0.14);
      H = sat(H * 0.95 + 0.05);
      h[o] = H;
      const top = sstep(0.25, 0.85, H);
      const tone =
        0.92 +
        (f - 0.5) * 0.5 +
        (g - 0.5) * 0.3 +
        (fib - 0.5) * 0.4 +
        (fib2 - 0.5) * 0.5 +
        (bg2 - 0.5) * 0.9 +
        (g1id - 0.5) * 0.5;
      let cr = lerp(0.04, 0.21, top) * tone,
        cg = lerp(0.036, 0.192, top) * tone,
        cb = lerp(0.033, 0.178, top) * tone;
      const wth = sstep(0.6, 0.9, H) * sstep(0.3, 0.8, f2) * 0.5;
      cr = lerp(cr, 0.27, wth);
      cg = lerp(cg, 0.26, wth);
      cb = lerp(cb, 0.25, wth);
      const rem = sstep(0.86, 0.9, g1id * 0.6 + f * 0.4 + (fib2 - 0.5) * 0.3 + 0.12) * sstep(0.45, 0.7, H) * sub;
      cr = lerp(cr, 0.42, rem * 0.7);
      cg = lerp(cg, 0.41, rem * 0.7);
      cb = lerp(cb, 0.39, rem * 0.7);
      const fresh = (1 - wall) * sstep(0.5, 0.7, bg2) * 0.6;
      cr += fresh * 0.03;
      cg += fresh * 0.016;
      cb += fresh * 0.008;
      const lf = sstep(0.6, 0.72, bg2 + (g - 0.5) * 0.3 + (fib - 0.5) * 0.2) * top;
      cr = lerp(cr, 0.27, lf * 0.5);
      cg = lerp(cg, 0.28, lf * 0.5);
      cb = lerp(cb, 0.25, lf * 0.5);
      col[o * 3] = cr;
      col[o * 3 + 1] = cg;
      col[o * 3 + 2] = cb;
      r[o] = 0.86 + 0.12 * g;
      m[o] = sat(
        0.1 +
          0.5 * Math.min(lens[o], 0.85 + (bg - 0.5) * 0.6) +
          0.25 * sstep(0, 5, e) * (0.5 + 0.8 * (colOrd[il] * 0.5 + g1b * 0.5)) +
          (f - 0.5) * 0.2 +
          (fib2 - 0.5) * 0.15,
      );
    }
  L.depth = 0.03;
  return L;
}

function wood(S) {
  const L = layer(S),
    R = rng(9311),
    { col, h, r, m } = L,
    n = S * S;
  const warp = coarse(S, 64, (u, v) => fbm(u, v, 4, 2, 3, 41) - 0.5);
  const big = coarse(S, 64, (u, v) => fbm(u, v, 4, 3, 4, 42));
  const big2 = coarse(S, 64, (u, v) => fbm(u, v, 6, 3, 3, 43));
  const chk = new Float32Array(n);
  for (let k = 0; k < 60; k++) {
    const x0 = R() * S,
      y0 = R() * S,
      l = R.range(0.1, 0.6) * S,
      w = (R.range(0.002, 0.008) / TILE[2]) * S,
      sd = k * 7.1;
    for (let y = 0; y < l; y++) {
      const t = y / l,
        ww = w * Math.sin(t * Math.PI) * (0.6 + 0.8 * vn(y * 0.05, sd, 256, 256, 47)) + 0.3;
      const xc = x0 + (vn(y * 0.01, sd, 256, 256, 48) - 0.5) * 30 + (vn(y * 0.1, sd, 256, 256, 49) - 0.5) * 3;
      const yi = (((y0 + y) | 0) % S) * S;
      for (let x = Math.floor(xc - ww - 1); x <= xc + ww + 1; x++) {
        const a = sat(1 - Math.abs(x - xc) / (ww + 0.5));
        const o = yi + (((x % S) + S) % S);
        if (a > chk[o]) chk[o] = a;
      }
    }
  }
  const G = cells(28, 16, 9312, 1, 0.5);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        u = i / S,
        v = j / S,
        w = warp(i, j);
      const uu = u + w * 0.035;
      const g1 = vn(uu * 96, v * 12, 96, 12, 44),
        g2 = vn(uu * 256, v * 48, 256, 48, 45),
        g3 = vn(uu * 24, v * 6, 24, 6, 46),
        g4 = vn(u * 128, v * 128, 128, 128, 50) * 0.5 + vn(u * 48, v * 48, 48, 48, 51) * 0.5;
      const grain = g1 * 0.35 + g2 * 0.25 + g3 * 0.25 + g4 * 0.15;
      const c = chk[o];
      cellAt(G, uu * 28 + (g1 - 0.5) * 0.5, v * 16 + (g3 - 0.5) * 0.8, 0.7);
      const id = G.C[CO[1] + 2],
        id2 = G.C[CO[1] + 3];
      const crack = (1 - sstep(0, 0.04 + 0.1 * id2, CO[0])) * (id2 > 0.25 ? 1 : 0.3);
      const bg = big(i, j),
        rot = 0.35 + 0.65 * sstep(0.35, 0.6, big2(i, j) + (g3 - 0.5) * 0.2);
      let H = 0.5 + (grain - 0.5) * 0.6 + (bg - 0.5) * 0.5 - c * 0.4 + (g4 - 0.5) * 0.2;
      H += rot * ((id - 0.5) * 0.25 - crack * 0.22 + (g4 - 0.5) * 0.15 + CO[3] * 0.1);
      h[o] = sat(H);
      const t = 0.45 + 1.1 * grain + (bg - 0.5) * 0.8 + (g3 - 0.5) * 0.3 + (g4 - 0.5) * 0.3;
      let cr = 0.32 * t,
        cg = 0.285 * t,
        cb = 0.245 * t;
      const rr = rot * (0.55 + 0.45 * id);
      cr = lerp(cr, 0.25 * t, rr);
      cg = lerp(cg, 0.19 * t, rr);
      cb = lerp(cb, 0.14 * t, rr);
      const dk = 1 - 0.75 * Math.max(c, crack * rot * 0.7);
      col[o * 3] = cr * dk;
      col[o * 3 + 1] = cg * dk;
      col[o * 3 + 2] = cb * dk;
      r[o] = 0.8 + 0.15 * rot;
      m[o] = sat(0.5 + (grain - 0.5) * 1.2 + (bg - 0.5) * 0.8);
    }
  L.depth = 0.025;
  return L;
}

function masks(S) {
  const L = layer(S),
    R = rng(5150);
  const M4 = new Float32Array(S * S * 4);
  const blot = coarse(S, 128, (u, v) => fbm(u, v, 5, 6, 4, 61));
  const vert = coarse(S, 128, (u, v) => fbm(u, v, 12, 3, 4, 62));
  const hor = coarse(S, 128, (u, v) => fbm(u, v, 3, 14, 4, 63));
  const streak = new Float32Array(S * S);
  for (let n = 0; n < 150; n++) {
    const cx = R() * S,
      cy = R() * S,
      sz = R() ** 2.5;
    const hl = ((0.02 + 0.16 * sz) / TILE[3]) * S,
      ht = hl * R.range(0.12, 0.4) + 1.5,
      val = R.range(0.5, 1);
    const sd = n * 3.7;
    for (let x = Math.floor(cx - hl); x <= cx + hl; x++) {
      const t = (x - cx) / hl,
        prof = Math.max(0, 1 - t * t);
      const th = ht * Math.pow(prof, 0.7) * (0.6 + 0.8 * vn(x * 0.15 + sd, sd, 256, 256, 64));
      const yc = cy + (vn(x * 0.03, sd, 256, 256, 65) - 0.5) * ht * 2;
      for (let y = Math.floor(yc - th * 1.6); y <= yc + th * 1.6; y++) {
        const d = Math.abs(y - yc) / (th + 0.5);
        const a = sat(1.3 - d) * val;
        const o = (((y % S) + S) % S) * S + (((x % S) + S) % S);
        if (a > streak[o]) streak[o] = a;
      }
    }
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        u = i / S,
        v = j / S;
      const f = vn(u * 64, v * 256, 64, 256, 66) * 0.5 + vn(u * 128, v * 128, 128, 128, 67) * 0.5;
      const st = sat((hor(i, j) - 0.5) * 2.2 + 0.35 + (f - 0.5) * 0.3);
      M4[o * 4] = Math.max(streak[o] * (0.75 + 0.35 * f), st * 0.75);
      M4[o * 4 + 1] = sat((blot(i, j) - 0.5) * 2.4 + 0.5 + (f - 0.5) * 0.25);
      M4[o * 4 + 2] = sat((vert(i, j) - 0.5) * 2.4 + 0.5 + (vn(u * 256, v * 32, 256, 32, 68) - 0.5) * 0.3);
      M4[o * 4 + 3] = sat((fbm(u, v, 32, 32, 3, 69) - 0.5) * 2 + 0.5);
    }
  L.m4 = M4;
  return L;
}

function scars(S) {
  const R = rng(6161),
    M = new Float32Array(S * S),
    mk = S - 1,
    px = S / TILE[3];
  const blob = (cx, cy, hl, ht, ang, pw, sd) => {
    const c = Math.cos(ang),
      s = Math.sin(ang),
      e = hl + ht + 2;
    for (let y = Math.floor(cy - e * 0.8); y <= cy + e * 0.8; y++)
      for (let x = Math.floor(cx - e); x <= cx + e; x++) {
        const dx = x - cx,
          dy = y - cy,
          u = (dx * c + dy * s) / hl;
        if (u < -1.1 || u > 1.1) continue;
        const v = (dy * c - dx * s) / ht,
          rag = 0.55 + 0.9 * vn(x * 0.09 + sd, y * 0.25, 256, 256, 64);
        const tear = (vn(x * 0.05 + sd, y * 0.9, 256, 256, 65) - 0.5) * 0.7;
        const q = Math.pow(Math.abs(u) ** pw + Math.abs(v / rag) ** pw, 1 / pw) + tear,
          a = sat((1 - q) * ht * 0.6 + 0.5),
          o = (y & mk) * S + (x & mk);
        if (a > M[o]) M[o] = a;
      }
  };
  let cover = 0;
  for (let k = 0; k < 60 && cover < 0.085; k++) {
    const ox = (((k % 4) + R()) / 4) * S,
      oy = ((((k >> 2) % 2) + R() * 0.6 + (k % 2) * 0.4) / 2) * S;
    for (let i = R.int(4, 8); i > 0; i--) {
      const cx = ox + R.gauss() * 0.12 * px,
        cy = oy + R.gauss() * 0.09 * px,
        t = R(),
        sd = R() * 90;
      let hl, ht;
      if (t < 0.5) {
        hl = R.range(0.025, 0.08) * px;
        ht = R.range(0.005, 0.012) * px;
        blob(cx, cy, hl, ht, R.gauss() * 0.04, 2.2, sd);
      } else if (t < 0.8) {
        hl = R.range(0.025, 0.055) * px;
        ht = hl * R.range(0.3, 0.5);
        blob(cx, cy, hl, ht, R.gauss() * 0.08, 1.6, sd);
      } else {
        hl = R.range(0.035, 0.07) * px;
        ht = R.range(0.008, 0.014) * px;
        const a = R.range(0.35, 0.6);
        for (const sg of [1, -1]) {
          const l = hl * R.range(0.5, 0.7);
          blob(cx + sg * l * 0.7, cy - l * a * 0.7, l, ht, -sg * a, 1.7, sd);
        }
        blob(cx, cy, ht * 1.3, ht, 0, 2, sd);
      }
      cover += (hl * ht * 3) / (S * S);
    }
  }
  return M;
}

let DET = null;
function detail(S) {
  if (DET && DET.S === S) return DET;
  const n = S * S,
    R = rng(8803),
    px = TILE[3] / S,
    mk = S - 1;
  const F = () => new Float32Array(n);
  const at = (x, y) => ((y | 0) & mk) * S + ((x | 0) & mk);
  const put = (A, o, v) => {
    if (v > A[o]) A[o] = v;
  };
  const M = (m) => m / px;
  const L1 = F(),
    L2 = F(),
    PL = F(),
    PG = F(),
    LI = F(),
    LG = F(),
    CR = F(),
    CG = F(),
    TN = F().fill(0.5),
    H = F(),
    SH = F();
  const GD = new Map([
    [PG, F().fill(1e9)],
    [LG, F().fill(1e9)],
    [CG, F().fill(1e9)],
  ]);
  const gate = (G, o, d, v) => {
    const D = GD.get(G);
    if (d < D[o]) {
      D[o] = d;
      G[o] = v;
    }
  };
  const fillGate = (G, seed) => {
    const D = GD.get(G),
      z = coarse(S, 32, (u, v) => fbm(u, v, 4, 4, 2, seed));
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const o = j * S + i;
        if (D[o] > 1e8) G[o] = sat((z(i, j) - 0.5) * 3 + 0.5);
      }
  };
  const zone = coarse(S, 64, (u, v) => fbm(u, v, 3, 9, 3, 81)),
    zone2 = coarse(S, 64, (u, v) => fbm(u, v, 5, 4, 2, 93));
  const lent = (A, cx, cy, hl, ht, val, sd) => {
    const tilt = R.gauss() * 0.02,
      bend = R.gauss() * 0.025,
      gaps = R() < 0.35;
    for (let x = Math.floor(cx - hl); x <= cx + hl; x++) {
      const t = (x - cx) / hl;
      if (Math.abs(t) >= 1) continue;
      const rag = 0.7 + 0.6 * vn(x * 0.3 + sd, sd, 256, 256, 82);
      const th = Math.max(0.55, ht * Math.pow(1 - t * t, 0.55) * rag);
      const yc = cy + tilt * (x - cx) + bend * (x - cx) * t;
      const gap = gaps ? 0.35 + 0.65 * sstep(0.2, 0.35, vn(x * 0.15 + sd, sd + 3, 256, 256, 83)) : 1;
      for (let y = Math.floor(yc - th - 1); y <= yc + th + 1; y++) {
        const a = sat(th + 0.5 - Math.abs(y - yc)) * val * gap;
        if (a > 0) {
          const o = at(x, y);
          put(A, o, a);
          H[o] += a * 0.12;
        }
      }
    }
  };
  const zAt = (x, y) => sstep(0.43, 0.58, zone(x | 0, y | 0) * 0.7 + zone2(x | 0, y | 0) * 0.3);
  for (let q = 0; q < 3000; q++) {
    const cx = R() * S,
      cy = R() * S,
      z = zAt(cx, cy);
    if (R() > 0.6 + 0.4 * z) continue;
    const big = R() ** 1.5,
      hl = M(0.007 + 0.026 * big),
      ht = M(0.0008 + 0.0011 * big * R.range(0.6, 1.3)),
      val = R.range(0.7, 1);
    lent(L1, cx, cy, hl, ht, val, q * 1.37);
    if (R() < 0.3) {
      const l2 = hl * R.range(0.4, 0.8);
      lent(L1, cx + hl + l2 + M(R.range(0.004, 0.015)), cy + R.gauss(), l2, ht * 0.85, val * 0.9, q + 7.1);
    }
  }
  for (let q = 0; q < 30; q++) {
    const cx = R() * S,
      cy = R() * S;
    if (zAt(cx, cy) < 0.3 && R() < 0.7) continue;
    lent(L1, cx, cy, M(R.range(0.035, 0.07)), M(R.range(0.003, 0.0055)), 1, 900 + q);
  }
  for (let q = 0; q < 5200; q++) {
    const cx = R() * S,
      cy = R() * S,
      z = zAt(cx, cy);
    if (R() > 0.12 + 0.88 * z) continue;
    const big = R() ** 1.3,
      hl = M(0.008 + 0.028 * big),
      ht = M(0.0011 + 0.0014 * big + 0.0005 * R());
    lent(L2, cx, cy, hl, ht, R.range(0.75, 1), q * 2.11);
  }
  const pz = coarse(S, 64, (u, v) => fbm(u, v, 3, 4, 3, 86));
  const peelPatch = (cx, cy, hw, hh, rank, sd, tone) => {
    const nf = clamp(Math.round((hh * px) / 0.007), 2, 9),
      fl = [],
      fr = [];
    for (let b = 0; b <= nf; b++) {
      const mid = 1 - Math.abs((b / nf) * 2 - 1) ** 2;
      fl.push(hw * (0.45 + 0.55 * mid) * R.range(0.7, 1.15));
      fr.push(hw * (0.45 + 0.55 * mid) * R.range(0.7, 1.15));
    }
    const pad = M(0.03),
      sk = R.gauss() * 0.03,
      lipSide = R() < 0.5 ? 1 : -1;
    for (let x = Math.floor(cx - hw * 1.2 - pad); x <= cx + hw * 1.2 + pad; x++) {
      const dx = x - cx,
        t = dx / hw;
      const wob = (vn(x * 0.025 + sd, sd, 256, 256, 87) - 0.5) * hh * 0.7 + sk * dx;
      const taper = 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - t * t));
      const top = hh * taper * (0.8 + 0.4 * vn(x * 0.06, sd, 256, 256, 88)) + (vn(x * 0.4, sd, 256, 256, 94) - 0.5) * 2;
      const bot =
        hh * taper * (0.8 + 0.4 * vn(x * 0.06, sd + 5, 256, 256, 88)) + (vn(x * 0.4, sd + 5, 256, 256, 94) - 0.5) * 2;
      for (let y = Math.floor(cy - hh * 1.6 - pad); y <= cy + hh * 1.6 + pad; y++) {
        const dy = y - cy - wob,
          v = clamp((dy / hh + 1) * 0.5, 0, 1) * nf,
          b = Math.min(nf - 1, v | 0),
          fv = v - b;
        const e = fv * fv * (3 - 2 * fv),
          jag = (vn(y * 0.5, sd, 256, 256, 89) - 0.5) * 6;
        const ex = (dx < 0 ? lerp(fl[b], fl[b + 1], e) + dx : lerp(fr[b], fr[b + 1], e) - dx) + jag,
          ey = dy < 0 ? top + dy : bot - dy;
        const d = Math.min(ex, ey),
          o = at(x, y);
        if (d > -pad) gate(PG, o, -d, rank);
        const a = sat(d + 0.5);
        if (a > 0 && a >= PL[o]) {
          PL[o] = a;
          const st = vn(x * 0.05 + sd, y * 0.7, 256, 256, 95);
          const lipD = lipSide > 0 ? ey : ex;
          const sh = Math.exp(-Math.max(0, lipD) / M(0.006));
          TN[o] = sat(tone + (st - 0.5) * 0.35);
          SH[o] = Math.max(SH[o], sh * 0.55);
          H[o] -= 0.35 * sat(d / 2);
        } else if (d > -M(0.008) && PL[o] === 0) {
          const lip = Math.exp(-(((d + M(0.003)) / M(0.0025)) ** 2)) * (ex < ey ? 1 : 0.6);
          H[o] += lip * 0.5;
        }
      }
    }
  };
  for (let k = 0; k < 60; k++) {
    const cx = R() * S,
      cy = R() * S,
      z = sstep(0.4, 0.6, pz(cx | 0, cy | 0));
    if (R() > 0.3 + 0.7 * z) continue;
    const sz = R() ** 1.7,
      rank = clamp(0.15 + 0.7 * (0.55 * z + 0.45 * R()), 0.1, 0.85);
    peelPatch(
      cx,
      cy,
      M(0.03 + 0.11 * sz),
      M(0.006 + 0.022 * sz * R.range(0.6, 1.3)),
      rank,
      k * 2.71,
      R.range(0.3, 0.7),
    );
  }
  for (let c = 0; c < 110; c++) {
    const ox = R() * S,
      oy = R() * S,
      sp = M(R.range(0.03, 0.08)),
      rank = R.range(0.55, 0.95),
      t0 = R() < 0.6 ? 0.3 : 0.95;
    for (let k = R.int(15, 45); k > 0; k--) {
      const cx = ox + R.gauss() * sp * 1.5,
        cy = oy + R.gauss() * sp * 0.7;
      const hw = M(0.0015 + 0.005 * R() ** 1.5),
        hh = Math.max(0.8, hw * R.range(0.35, 0.7)),
        tn = sat(t0 + R.gauss() * 0.12);
      for (let y = Math.floor(cy - hh - 3); y <= cy + hh + 3; y++)
        for (let x = Math.floor(cx - hw - 3); x <= cx + hw + 3; x++) {
          const q = Math.hypot((x - cx) / hw, (y - cy) / hh),
            d = (1 - q) * hh,
            o = at(x, y);
          gate(PG, o, -d, rank);
          const a = sat(d + 0.6) * 0.85;
          if (a > PL[o]) {
            PL[o] = a;
            TN[o] = tn;
          }
        }
    }
  }
  const lobe = (cx, cy, rad, rank, tone, core) => {
    const pad = 5;
    for (let y = Math.floor(cy - rad - pad); y <= cy + rad + pad; y++)
      for (let x = Math.floor(cx - rad - pad); x <= cx + rad + pad; x++) {
        let d = rad - Math.hypot(x - cx, y - cy);
        const o = at(x, y);
        if (d < -pad) continue;
        gate(LG, o, -d, rank);
        d += (vn(x * 0.18, y * 0.18, 256, 256, 85) - 0.5) * Math.min(8, rad * 0.9);
        const hole = core > 0.3 ? sstep(0.62, 0.7, vn(x * 0.12, y * 0.12, 256, 256, 98)) * sstep(0.3, 0.7, core) : 0;
        const a = sat(d / 1.2 + 0.5) * (1 - hole);
        if (a > 0) {
          const dome = Math.sqrt(sat(d / rad));
          const wr = vn(x * 0.3, y * 0.3, 256, 256, 84) * 0.6 + vn(x * 0.1, y * 0.1, 256, 256, 99) * 0.4;
          const tv = sat(tone * (1 - 0.55 * core) * (0.7 + 0.4 * (1 - dome)) + (wr - 0.5) * 0.6);
          if (a >= LI[o] || LI[o] < 0.5) {
            TN[o] = lerp(TN[o], tv, a);
          }
          LI[o] = Math.max(LI[o], a);
          H[o] = Math.max(H[o], 0.25 + 0.35 * dome + 0.2 * wr);
          SH[o] = lerp(SH[o], (1 - sstep(0, 2, d)) * 0.25 * core, a);
        } else if (LI[o] < 0.5) SH[o] = Math.max(SH[o], 0.35 * Math.exp(d / 2.5));
      }
  };
  const rosette = (cx, cy, rad, rank, tone) => {
    const arms = rad < 8 ? 7 : R.int(9, 13),
      a0 = R() * 6.28,
      pts = [[cx, cy, rad * 0.5, 1]],
      ph = R() * 6.28;
    for (let i = 0; i < arms; i++) {
      const a = a0 + ((i + R.range(-0.3, 0.3)) / arms) * 6.283,
        reach = rad * (0.75 + 0.2 * Math.sin(a * 2 + ph) + R.range(-0.12, 0.15));
      for (let t = 0.35; t < 1; t += 0.22) {
        const b = a + R.gauss() * 0.1,
          d = reach * t,
          lr = rad * lerp(0.3, 0.2, t) * R.range(0.8, 1.2);
        pts.push([cx + Math.cos(b) * d, cy + Math.sin(b) * d, lr, 1 - t]);
      }
      for (const sg of [-1, 1]) {
        const b = a + sg * 0.16,
          d = reach * R.range(0.9, 1.08);
        pts.push([cx + Math.cos(b) * d, cy + Math.sin(b) * d, rad * R.range(0.11, 0.17), 0]);
      }
    }
    pts.sort((p, q) => p[3] - q[3]);
    for (const [x, y, r, c] of pts) lobe(x, y, Math.max(1.6, r), rank, tone, c);
  };
  for (let c = 0; c < 22; c++) {
    const cx = R() * S,
      cy = R() * S,
      spread = M(R.range(0.05, 0.12)),
      k = R.int(8, 18),
      rk = R.range(0.45, 0.95),
      tone = R.range(0.75, 1);
    for (let i = 0; i < k; i++) {
      const ox = R.gauss() * spread,
        oy = R.gauss() * spread * 1.2,
        far = sat(Math.hypot(ox, oy) / (spread * 2));
      rosette(
        cx + ox,
        cy + oy,
        M(lerp(0.032, 0.009, far) * R.range(0.7, 1.3)),
        clamp(rk - far * 0.35 + R.gauss() * 0.06, 0.1, 0.95),
        tone * R.range(0.9, 1.05),
      );
    }
  }
  for (let i = 0; i < 160; i++)
    rosette(R() * S, R() * S, M(R.range(0.006, 0.014)), R.range(0.3, 0.9), R.range(0.75, 1));
  const crack = (x0, y0, l, w, rank, sd, lean) => {
    let x = x0,
      jog = 0;
    const pad = 12;
    for (let y = 0; y < l; y++) {
      const t = y / l,
        ww = w * Math.pow(Math.sin(t * Math.PI), 0.9) * (0.3 + 1.3 * vn(y * 0.07, sd, 256, 256, 90)) + 0.3;
      if (R() < 0.03) jog = R.gauss() * 4;
      x +=
        lean + (vn(y * 0.02, sd, 256, 256, 91) - 0.5) * 0.5 + (vn(y * 0.25, sd, 256, 256, 92) - 0.5) * 0.7 + jog * 0.3;
      jog *= 0.7;
      const wl = ww * (0.7 + 0.6 * vn(y * 0.2, sd + 1, 256, 256, 97)),
        wr = ww * (0.7 + 0.6 * vn(y * 0.2, sd + 2, 256, 256, 97));
      for (let i = Math.floor(x - wl - pad); i <= x + wr + pad; i++) {
        const e = i - x,
          d = (e < 0 ? wl : wr) - Math.abs(e),
          o = at(i, Math.floor(y0 + y));
        gate(CG, o, -d, rank);
        const a = sat(d + 0.5);
        if (a > CR[o]) {
          CR[o] = a;
          H[o] -= 0.8 * sat(d / 2 + 0.3);
        } else if (d < 0 && w > 1.5) {
          const m = Math.exp(d / (w * 0.8 + 1.5));
          SH[o] = Math.max(SH[o], m * 0.35);
        }
      }
      if (R() < 0.01 && w > 1.8) {
        const dir = R.sign(),
          l2 = M(R.range(0.015, 0.05)),
          sl = R.gauss() * 0.15;
        for (let i = 0; i < l2; i++) {
          const w2 = ww * 0.45 * (1 - i / l2) + 0.4,
            yy = y0 + y + i * sl;
          for (let j = Math.floor(yy - w2 - 4); j <= yy + w2 + 4; j++) {
            const o = at(Math.floor(x + dir * i), j),
              d = w2 - Math.abs(j - yy);
            gate(CG, o, -d, rank);
            put(CR, o, sat(d + 0.5) * 0.9);
          }
        }
      }
    }
  };
  for (let c = 0; c < 40; c++) {
    const cx = R() * S,
      cy = R() * S,
      rank = R.range(0.3, 0.95),
      l = M(R.range(0.08, 0.3));
    crack(cx, cy, l, M(R.range(0.004, 0.011)), rank, c * 5.3, R.gauss() * 0.08);
    for (let i = R.int(1, 5); i > 0; i--)
      crack(
        cx + R.gauss() * M(0.05),
        cy + R.range(-0.1, 0.9) * l,
        l * R.range(0.15, 0.5),
        M(R.range(0.0012, 0.003)),
        clamp(rank - R.range(0.05, 0.25), 0.1, 0.95),
        c * 5.3 + i,
        R.gauss() * 0.06,
      );
  }
  for (let i = 0; i < 110; i++)
    crack(
      R() * S,
      R() * S,
      M(R.range(0.03, 0.12)),
      M(R.range(0.001, 0.0022)),
      R.range(0.1, 0.55),
      300 + i,
      R.gauss() * 0.08,
    );
  fillGate(PG, 101);
  fillGate(LG, 102);
  fillGate(CG, 103);
  const blur = (A, r) => {
    const t = F(),
      b = F(),
      w = 1 / (2 * r + 1);
    for (let j = 0; j < S; j++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += A[j * S + (k & mk)];
      for (let i = 0; i < S; i++) {
        t[j * S + i] = s * w;
        s += A[j * S + ((i + r + 1) & mk)] - A[j * S + ((i - r) & mk)];
      }
    }
    for (let i = 0; i < S; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[(k & mk) * S + i];
      for (let j = 0; j < S; j++) {
        b[j * S + i] = s * w;
        s += t[((j + r + 1) & mk) * S + i] - t[((j - r) & mk) * S + i];
      }
    }
    return b;
  };
  const Hb = blur(H, 1),
    PGs = blur(PG, 2),
    LGs = blur(LG, 2),
    CGs = blur(CG, 2);
  const D = new Float32Array(n * 4),
    A = new Float32Array(n * 4),
    N = new Float32Array(n * 4),
    k = (2.2 * S) / 1024;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        q = o * 4;
      D[q] = L1[o];
      D[q + 1] = L2[o];
      D[q + 2] = PL[o];
      D[q + 3] = PGs[o];
      A[q] = LI[o];
      A[q + 1] = LGs[o];
      A[q + 2] = CR[o];
      A[q + 3] = CGs[o];
      const dx = (Hb[j * S + ((i + 1) & mk)] - Hb[j * S + ((i - 1) & mk)]) * k,
        dy = (Hb[((j + 1) & mk) * S + i] - Hb[((j - 1) & mk) * S + i]) * k,
        il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      N[q] = 0.5 - 0.5 * dx * il;
      N[q + 1] = 0.5 - 0.5 * dy * il;
      N[q + 2] = TN[o];
      N[q + 3] = 1 - sat(SH[o]);
    }
  return (DET = { S, D, A, N });
}

function cavity(L, rad) {
  const { S, h, ao } = L,
    t = new Float32Array(S * S),
    b = new Float32Array(S * S),
    m = S - 1;
  for (let j = 0; j < S; j++) {
    let s = 0;
    for (let k = -rad; k <= rad; k++) s += h[j * S + (k & m)];
    for (let i = 0; i < S; i++) {
      t[j * S + i] = s / (2 * rad + 1);
      s += h[j * S + ((i + rad + 1) & m)] - h[j * S + ((i - rad) & m)];
    }
  }
  for (let i = 0; i < S; i++) {
    let s = 0;
    for (let k = -rad; k <= rad; k++) s += t[(k & m) * S + i];
    for (let j = 0; j < S; j++) {
      b[j * S + i] = s / (2 * rad + 1);
      s += t[((j + rad + 1) & m) * S + i] - t[((j - rad) & m) * S + i];
    }
  }
  for (let i = 0; i < S * S; i++) ao[i] = clamp(1 + (h[i] - b[i]) * 2.2, 0.35, 1);
}

export const CSCALE = [2, 0.6, 0.8, 1, 1];
const c8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

export function buildLayer(l, S = 1024, mask = null) {
  const n = S * S,
    A = new Uint8Array(n * 4),
    N = new Uint8Array(n * 4);
  if (l === 3) {
    const M4 = masks(S).m4,
      K = scars(S);
    for (let i = 0; i < n * 4; i++) A[i] = c8(M4[i]);
    for (let i = 0; i < n; i++) N[i * 4] = c8(K[i]);
    return { A, N };
  }
  if (l === 4) {
    const d = detail(S),
      D = new Uint8Array(n * 4);
    for (let i = 0; i < n * 4; i++) {
      A[i] = c8(d.A[i]);
      N[i] = c8(d.N[i]);
      D[i] = c8(d.D[i]);
    }
    DET = null;
    return { A, N, D };
  }
  const L = [paper, crust, wood][l](S);
  if (l > 0) {
    if (!mask) mask = buildLayer(3, S).A;
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const o = j * S + i,
          o2 = ((j >> 1) * S + (i >> 1)) * 4;
        L.m[o] =
          l === 1 ? sat(L.m[o] * 0.8 + (1 - mask[o2] / 255) * 0.2) : sat(L.m[o] * 0.5 + (mask[o2 + 1] / 255) * 0.5);
      }
    if (l === 1) {
      const C = [
          0, 0.14, 0.18, 0.22, 0.24, 0.26, 0.29, 0.31, 0.34, 0.36, 0.38, 0.41, 0.44, 0.47, 0.5, 0.54, 0.58, 0.62, 0.67,
          0.73, 0.97,
        ],
        H = new Float32Array(512);
      for (let i = 0; i < n; i++) H[(L.m[i] * 511) | 0]++;
      let acc = 0;
      for (let i = 0; i < 512; i++) {
        const c = H[i],
          q = ((acc + c / 2) / n) * 20,
          k = Math.min(19, q | 0);
        acc += c;
        H[i] = lerp(C[k], C[k + 1], q - k);
      }
      for (let i = 0; i < n; i++) L.m[i] = H[(L.m[i] * 511) | 0];
    }
  } else {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < n; i++) {
      if (L.h[i] < lo) lo = L.h[i];
      if (L.h[i] > hi) hi = L.h[i];
    }
    for (let i = 0; i < n; i++) L.h[i] = (L.h[i] - lo) / (hi - lo);
  }
  cavity(L, Math.max(2, (S / (l === 0 ? 128 : 48)) | 0));
  const k = (L.depth / (TILE[l] / S)) * 0.5 * (l === 0 ? 1.6 : 1),
    sc = 1 / CSCALE[l],
    mk = S - 1;
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const o = j * S + i,
        q = o * 4;
      const dx = (L.h[j * S + ((i + 1) & mk)] - L.h[j * S + ((i - 1) & mk)]) * k,
        dy = (L.h[((j + 1) & mk) * S + i] - L.h[((j - 1) & mk) * S + i]) * k;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1),
        ao = (l === 0 ? 1 : 0.55 + 0.45 * L.ao[o]) * sc;
      A[q] = c8(Math.sqrt(L.col[o * 3] * ao));
      A[q + 1] = c8(Math.sqrt(L.col[o * 3 + 1] * ao));
      A[q + 2] = c8(Math.sqrt(L.col[o * 3 + 2] * ao));
      A[q + 3] = c8(L.h[o]);
      N[q] = c8(0.5 - 0.5 * dx * il);
      N[q + 1] = c8(0.5 - 0.5 * dy * il);
      N[q + 2] = c8(L.r[o]);
      N[q + 3] = c8(L.m[o]);
    }
  return { A, N };
}
let CACHE = null;
export function assemble(S, parts) {
  const n = S * S * 4,
    albedo = new Uint8Array(n * LAYERS),
    normal = new Uint8Array(n * LAYERS);
  parts.forEach((p, l) => {
    albedo.set(p.A, l * n);
    normal.set(p.N, l * n);
  });
  if (parts[4]?.D) normal.set(parts[4].D, 3 * n);
  return setTextures({ size: S, albedo, normal });
}
export function setTextures(t) {
  CACHE = { count: LAYERS, tile: TILE, scale: CSCALE, ...t };
  return CACHE;
}

export function textures(S = 1024) {
  if (CACHE && CACHE.size === S) return CACHE;
  const m = buildLayer(3, S);
  return assemble(S, [buildLayer(0, S), buildLayer(1, S, m.A), buildLayer(2, S, m.A), m, buildLayer(4, S)]);
}

export function samp(F, S, u, v) {
  const x = (u - Math.floor(u)) * S,
    y = (v - Math.floor(v)) * S,
    i = x | 0,
    j = y | 0,
    fx = x - i,
    fy = y - j,
    m = S - 1;
  const i0 = i & m,
    i1 = (i + 1) & m,
    j0 = (j & m) * S,
    j1 = ((j + 1) & m) * S;
  const a = F[j0 + i0],
    b = F[j0 + i1],
    c = F[j1 + i0],
    d = F[j1 + i1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
