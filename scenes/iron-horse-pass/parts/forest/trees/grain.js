import { mulberry } from './grow.js';
export const GN = 128,
  GV = 4,
  GFAM = 10,
  GLAYERS = GFAM * GV,
  GMIPS = 7,
  GCOVER = [0.36, 0.4, 0.38];
const b = (v) => Math.max(0, Math.min(255, Math.round(v)));
let SHAPE = null;
function shape() {
  const M = GN * GN,
    an = new Float64Array(M),
    r3 = new Float64Array(M),
    r2 = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    const x = ((i % GN) + 0.5) / 64 - 1,
      y = ((i >> 7) + 0.5) / 64 - 1;
    an[i] = Math.atan2(y, x);
    r3[i] = Math.pow(Math.pow(Math.abs(x), 3) + Math.pow(Math.abs(y), 3), 1 / 3);
    r2[i] = Math.pow(Math.pow(Math.abs(x), 2.4) + Math.pow(Math.abs(y), 2.4), 1 / 2.4);
  }
  return { an, r3, r2 };
}
export function makeGrain(from = 0, to = GLAYERS) {
  SHAPE ||= shape();
  const N = GN,
    M = N * N,
    mips = [];
  for (let m = 0; m < GMIPS; m++) mips.push(new Uint8Array((N >> m) ** 2 * (to - from) * 4));
  const D = new Float32Array(M),
    Z = new Float32Array(M),
    X = new Float32Array(M),
    Y = new Float32Array(M);
  for (let L = from; L < to; L++) {
    const fam = (L / GV) | 0,
      fine = fam >= 6,
      top = fine ? fam >= 8 : fam >= 3,
      sp = fine ? fam & 1 : fam % 3;
    const R = mulberry(7717 + L * 197),
      rr = (a, b) => a + (b - a) * R(),
      g = () => (R() + R() + R() - 1.5) * 1.2;
    D.fill(0);
    Z.fill(0);
    X.fill(0);
    Y.fill(0);
    let z = 0.5,
      cx = 64,
      cy = 64,
      cr = 20,
      ry = 14;
    const cl = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
    const splat = (c, a, x, y) => {
      const d = D[c],
        t = Math.min(1, a / (d * 0.25 + a));
      D[c] = d + a;
      Z[c] += (z - Z[c]) * t;
      X[c] += (cl((x - cx) / cr) - X[c]) * t;
      Y[c] += (cl((y - cy) / ry) - Y[c]) * t;
    };
    const put = (x, y, w) => {
      if (x < 5 || y < 5 || x >= N - 6 || y >= N - 6) return;
      const i = x | 0,
        k = (y | 0) * N + i,
        fx = x - i;
      splat(k, w * (1.2 - fx), x, y);
      splat(k + 1, w * (0.2 + fx), x, y);
    };
    const seg = (x, y, a, l, w, dz) => {
      const n = Math.max(1, Math.ceil(l * 0.8)),
        z0 = z,
        dx = (Math.cos(a) * l) / n,
        dy = (Math.sin(a) * l) / n;
      for (let i = 1; i <= n; i++) {
        z = z0 + (dz * i) / n;
        put(x + dx * i, y + dy * i, w);
      }
      z = z0;
    };
    const inside = (x, y) => x > 6 && x < 121 && y > 6 && y < 121;
    const larch = (x, y, a, len, depth, z0, s, grav) => {
      const st = 1.8 * s;
      let next = rr(2, 6) * s,
        sd = R() < 0.5 ? 1 : -1;
      const gap = rr(0.1, 0.6),
        gapOn = R() < 0.5;
      for (let d = 0; d < len; d += st) {
        const u = d / len;
        const down = Math.cos(a) >= 0 ? 1.45 : 3.1416 - 1.45;
        a += (down - a) * grav + g() * 0.07;
        x += Math.cos(a) * st;
        y += Math.sin(a) * st;
        if (!inside(x, y)) break;
        if (depth && u > 0.12 && u < 0.9 && (next -= st) < 0) {
          next = rr(5, 11) * s;
          sd = (R() < 0.7 ? 1 : -1) * (Math.cos(a) >= 0 ? 1 : -1);
          larch(
            x,
            y,
            a + sd * rr(0.45, 1.0),
            Math.min(len * 0.6, rr(9, 20) * s) * (1.1 - 0.6 * u),
            0,
            z0 + rr(-0.8, 0.8),
            s,
            grav * 1.3,
          );
        }
        z = z0 - 0.5;
        put(x, y, 0.8);
        if (gapOn && Math.abs(u - gap) < 0.08) continue;
        const r = rr(2.2, 3.6) * s * (1 - 0.5 * u * u),
          zt = z0 + 0.3 * u + rr(-0.35, 0.35);
        for (let n = 0; n < 5; n++) {
          z = zt + rr(-0.1, 0.1);
          seg(x, y, n * 1.26 + R(), r * rr(0.6, 1.3), 1.4, 0.1);
        }
      }
    };
    const fir = (x, y, a, len, depth, z0, s) => {
      const st = 1.5 * Math.max(0.8, s),
        bend = rr(-0.012, 0.012),
        w0 = rr(2.8, 4.0) * s;
      let next = 3 * s,
        sd = R() < 0.5 ? 1 : -1,
        zt = g() * 0.2;
      for (let d = 0; d < len; d += st) {
        const u = d / len;
        a += bend;
        x += Math.cos(a) * st;
        y += Math.sin(a) * st;
        if (!inside(x, y)) break;
        const p = u > 0.6 ? 1.05 - (u - 0.6) * 2.1 : 0.75 + u * 0.5;
        if (depth && u < 0.85 && (next -= st) < 0) {
          next = rr(5, 9) * s;
          sd = R() < 0.8 ? -sd : sd;
          fir(
            x,
            y,
            a + sd * rr(0.5, 1.0),
            len * rr(0.3, 0.5) * (1.15 - 0.8 * u),
            0,
            z0 + rr(-0.7, 0.7) + 0.2 * u,
            s * 0.9,
          );
        }
        if (R() < 0.08) zt = g() * 0.6;
        z = z0 + 0.6 * u + zt;
        for (let q = -1; q <= 1; q += 2) seg(x, y, a + q * rr(0.6, 1.2), w0 * p * rr(0.7, 1.3), 1.9, -0.1 * q);
      }
    };
    const pine = (x, y, a, len, z0, s) => {
      seg(x, y, a, len * 0.6, 1.2, 0);
      x += Math.cos(a) * len * 0.5;
      y += Math.sin(a) * len * 0.5;
      for (let n = 0; n < 50; n++) {
        const t = R() * 0.6 * len;
        z = z0 + rr(-0.3, 0.3);
        seg(x + Math.cos(a) * t, y + Math.sin(a) * t, a + rr(-1.4, 1.4), rr(5, 10) * s, 1.3, 0.2);
      }
    };
    const shoot = (x, y, a, len, z0, s, grav = 0.03) =>
      sp === 0
        ? larch(x, y, a, len, 1, z0, s, grav)
        : sp === 1
          ? fir(x, y, a, len, 1, z0, s)
          : pine(x, y, a, len * 0.7, z0, s);
    const B = [];
    const lean = rr(-0.1, 0.25);
    const twig = (x, y, a, len, z0, w0, bend) => {
      const st = 1.6,
        sd0 = Math.cos(a) >= 0 ? 1 : -1;
      let zt = g() * 0.3;
      for (let d = 0; d < len; d += st) {
        const u = d / len;
        a += bend * sd0 + g() * 0.05;
        x += Math.cos(a) * st;
        y += Math.sin(a) * st;
        if (!inside(x, y)) break;
        if (R() < 0.15) zt = g() * 0.7;
        const p = (1 - 0.75 * u * u) * w0;
        z = z0 + zt + 0.4 * u;
        for (let q = -1; q <= 1; q += 2)
          seg(x, y, a + q * (sp === 0 ? rr(0.5, 1.5) : rr(0.5, 1.1)), p * rr(0.6, 1.4), 1.5, 0.1);
        if (sp === 0 && R() < 0.12) {
          z = z0 + zt - 0.3;
          seg(x, y, 1.57 - sd0 * rr(0.1, 0.8), rr(5, 12) * (1 - 0.6 * u), 1.4, -0.2);
        }
      }
    };
    if (fine && top) {
      const n = 38;
      for (let i = 0; i < n; i++) {
        const u = (i + R()) / n,
          y = 112 - u * 98,
          sd = i & 1 ? 1 : -1,
          len = Math.max(5, Math.pow(1 - u, 0.95) * rr(30, 62) + 4),
          lift = (sp === 1 ? -0.05 - 0.5 * u : -0.3 - 0.5 * u) + g() * 0.15;
        B.push({ x: 64 + g() * 3, y, a: sd > 0 ? lift : Math.PI - lift, len, o: R() });
      }
      for (const b of B.sort((p, q) => p.o - q.o)) {
        cx = b.x + Math.cos(b.a) * b.len * 0.5;
        cy = b.y + Math.sin(b.a) * b.len * 0.5;
        cr = b.len * 0.6;
        ry = 5;
        twig(b.x, b.y, b.a, b.len, -0.6 + 1.2 * b.o, sp === 0 ? 5 : 5.5, 0.006);
        twig(b.x, b.y + 3, b.a + g() * 0.3, b.len * 0.7, -0.6 + 1.2 * b.o, 4.5, 0.006);
      }
    } else if (fine) {
      const n = 22;
      for (let i = 0; i < n; i++) {
        const v = ((i * 0.618034 + R() * 0.1) % 1) * 2 - 1,
          mid = 1 - v * v * 0.6;
        const len = rr(35, 105) * mid,
          x0 = 8 + (1 - mid) * 25 + rr(0, 1) * Math.max(0, 104 - len) * 0.8;
        B.push({
          x: x0,
          y: 62 + v * 46 - lean * 20,
          a: lean * 0.6 + (sp === 0 ? -0.2 : 0.0) + g() * 0.25,
          len,
          o: R(),
        });
      }
      for (const b of B.sort((p, q) => p.o - q.o)) {
        cx = b.x + b.len * 0.5;
        cy = b.y + Math.sin(b.a) * b.len * 0.5 + 2;
        cr = b.len * 0.5;
        ry = 5;
        const z0 = -0.6 + 1.2 * b.o + g() * 0.3;
        twig(b.x, b.y, b.a, b.len, z0, sp === 0 ? 4.5 : 5, 0.008);
        for (let k = 0; k < 2; k++) {
          const t = rr(0.1, 0.7);
          twig(
            b.x + Math.cos(b.a) * b.len * t,
            b.y + Math.sin(b.a) * b.len * t,
            b.a + (k & 1 ? -1 : 1) * rr(0.4, 0.9),
            rr(10, 22),
            z0 + g() * 0.4,
            4,
            0.01,
          );
        }
      }
    } else if (top) {
      const n = 30;
      for (let i = 0; i < n; i++) {
        const u = (i + R()) / n,
          y = 108 - u * 92,
          sd = i & 1 ? 1 : -1,
          len = Math.max(6, Math.pow(1 - u, 1.0) * rr(38, 64) + 5),
          lift = (sp === 1 ? -0.05 - 0.5 * u : -0.45 - 0.4 * u) + g() * 0.15;
        B.push({ x: 64 + g() * 3, y, a: sd > 0 ? lift : Math.PI - lift, len, o: R() });
      }
      for (const b of B.sort((p, q) => p.o - q.o)) {
        cx = b.x + Math.cos(b.a) * b.len * 0.5;
        cy = b.y + Math.sin(b.a) * b.len * 0.5;
        cr = b.len * 0.6;
        ry = 7;
        const z0 = -0.5 + 1.0 * b.o - 0.3 + (110 - b.y) / 250,
          sd = Math.cos(b.a) > 0 ? 1 : -1;
        if (sp !== 2) fir(b.x, b.y, -1.57 + sd * rr(0.1, 0.8), 12, 0, z0 - 0.3, 1);
        if (sp === 0) {
          for (let k = 0; k < 3; k++)
            larch(b.x, b.y + k * 3, b.a + g() * 0.2, b.len * rr(0.8, 1.1), 1, z0 + g() * 0.4, 0.9, 0.02);
        } else {
          shoot(b.x, b.y, b.a, b.len * 1.05, z0, 1.1);
          shoot(b.x, b.y + 4, b.a + g() * 0.2, b.len * 0.8, z0 + 0.1, 1.1);
        }
      }
    } else {
      const rows = 7,
        ph = rr(0, 6);
      for (let i = 0; i < rows; i++) {
        const v = ((i + rr(0.2, 0.8)) / rows) * 2 - 1,
          mid = 1 - v * v * 0.6;
        for (let k = 0; k < 2; k++) {
          const len = rr(50, 90) * mid,
            x0 = 10 + (1 - mid) * 20 + (k ? rr(0.4, 1) : rr(0, 0.5)) * Math.max(0, 92 - len) * 1.1,
            y0 = 62 + v * 40 + (k - 0.5) * 8 - lean * 30;
          B.push({ x: x0, y: y0, a: lean + (sp === 0 ? -0.25 : 0.05) + g() * 0.15, len, o: R() });
        }
      }
      for (const b of B.sort((p, q) => p.o - q.o)) {
        cx = b.x + b.len * 0.55;
        cy = b.y + Math.sin(b.a) * b.len * 0.5 + (sp === 0 ? 8 : 2);
        cr = b.len * 0.5;
        ry = sp === 0 ? 12 : 9;
        const z0 = -0.35 + 0.7 * b.o + g() * 0.3;
        if (sp === 2) {
          for (let k = 0; k < 6; k++) pine(b.x + b.len * k * 0.2, cy + g() * 6, rr(-1.3, 0.2), 20, z0 + g() * 0.6, 1.3);
          continue;
        }
        shoot(b.x, b.y, b.a, b.len, z0, sp === 0 ? 1.0 : 1.2, 0.035);
        const m = sp === 0 ? 10 : 8;
        for (let k = 0; k < m; k++) {
          const t = rr(0.05, 0.8),
            px = b.x + Math.cos(b.a) * b.len * t,
            py = b.y + Math.sin(b.a) * b.len * t;
          if (sp === 0)
            larch(px, py + g() * 4, rr(-0.1, 1.3), rr(12, 26) * (1.1 - 0.5 * t), k & 1, z0 + g() * 0.9, 0.95, 0.04);
          else fir(px, py + g() * 5, b.a + rr(-0.5, 0.8), rr(14, 28) * (1.1 - 0.5 * t), 1, z0 + g() * 0.9, 1.1);
        }
      }
    }
    const want = GCOVER[sp];
    let kf = 1;
    const A = new Float32Array(M),
      E = new Float32Array(M),
      p1 = rr(0, 6),
      p2 = rr(0, 6);
    for (let i = 0; i < M; i++)
      if (D[i]) {
        const an = SHAPE.an[i];
        const lim = 0.9 + 0.05 * Math.sin(an * 3 + p1) + 0.03 * Math.sin(an * 5 + p2);
        if (fine) E[i] = Math.max(0, Math.min(1, (Math.min(lim, 0.9) - (top ? SHAPE.r3[i] : SHAPE.r2[i])) * 3.5));
        else E[i] = Math.max(0, Math.min(1, (Math.min(lim, 0.9) - SHAPE.r3[i]) * 8));
      }
    for (let it = 0; it < 8; it++) {
      let avg = 0;
      for (let i = 0; i < M; i++)
        if (D[i]) {
          const q = D[i] * kf;
          A[i] = Math.min(1, (q / (1 + q)) * (fine ? 1.35 : 1.5)) * E[i];
          avg += A[i];
        }
      if (it < 7) kf *= (want / Math.max(0.02, avg / M)) ** 1.4;
    }
    let mw = 0,
      mz = 0,
      mx = 0,
      my = 0,
      m2 = 0;
    for (let i = 0; i < M; i++) {
      mw += A[i];
      mz += Z[i] * A[i];
      m2 += Z[i] * Z[i] * A[i];
      mx += X[i] * A[i];
      my += Y[i] * A[i];
    }
    mz /= mw;
    mx /= mw;
    my /= mw;
    const sd = Math.sqrt(Math.max(1e-4, m2 / mw - mz * mz));
    let ch = [A, new Float32Array(M), new Float32Array(M), new Float32Array(M)];
    for (let i = 0; i < M; i++)
      if (A[i] > 0) {
        ch[1][i] = (Z[i] - mz) / sd;
        ch[2][i] = X[i] - mx;
        ch[3][i] = Y[i] - my;
      }
    let n = N;
    for (let m = 0; m < GMIPS; m++) {
      if (m) {
        const h = n >> 1,
          nx = ch.map(() => new Float32Array(h * h));
        for (let j = 0; j < h; j++)
          for (let i = 0; i < h; i++) {
            let s = 0;
            const acc = [0, 0, 0, 0];
            for (let q = 0; q < 4; q++) {
              const k = (2 * j + (q >> 1)) * n + 2 * i + (q & 1),
                w = ch[0][k];
              s += w;
              for (let c = 1; c < 4; c++) acc[c] += ch[c][k] * w;
            }
            nx[0][j * h + i] = s / 4;
            for (let c = 1; c < 4; c++) nx[c][j * h + i] = s > 0 ? acc[c] / s : 0;
          }
        ch = nx;
        n = h;
      }
      let C = ch[0];
      if (m >= 1 && m <= 4) {
        C = new Float32Array(n * n);
        let k2 = 1;
        const pw = 1.0 + (fine ? 0.2 : 0.35) * Math.min(m, 3);
        const PW = new Float64Array(n * n);
        for (let i = 0; i < n * n; i++) PW[i] = Math.pow(ch[0][i] / want, pw);
        for (let it = 0; it < 8; it++) {
          let s = 0;
          for (let i = 0; i < n * n; i++) {
            C[i] = Math.min(1, want * k2 * PW[i]);
            s += C[i];
          }
          k2 *= want / Math.max(1e-3, s / (n * n));
        }
      }
      let sw = 0,
        s2 = 0,
        s3 = 0;
      for (let i = 0; i < n * n; i++) {
        const w = ch[0][i];
        sw += w;
        s2 += w * ch[1][i] ** 2;
        s3 += w * (ch[2][i] ** 2 + ch[3][i] ** 2);
      }
      const kz = (1 - 0.07 * m) / Math.sqrt(Math.max(1e-3, s2 / sw)),
        keep = Math.min(3, 0.42 / Math.sqrt(Math.max(1e-3, s3 / sw / 2))),
        o = mips[m];
      for (let i = 0; i < n * n; i++) {
        const k = ((L - from) * n * n + i) * 4;
        o[k] = b(C[i] * 255);
        o[k + 1] = b(127.5 + ch[1][i] * 55 * kz);
        o[k + 2] = b(127.5 + ch[2][i] * 120 * keep);
        o[k + 3] = b(127.5 + ch[3][i] * 120 * keep);
      }
    }
  }
  return mips;
}
