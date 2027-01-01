import { rnd, cl, ss, mix, nz } from '../noise.js';
import { over as lay, gain as mulk, fill, total } from '../compose.js';
import { wall2 } from '../compose2.js';
import { pieces, move, raster, blur, floored } from '../raster.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const band = (x, a, b, s = 0.15) => ss(a - s, a + s, x) * (1 - ss(b - s, b + s, x));
const g3 = (i, k, s) => (rnd(i, k, s) + rnd(i, k + 500, s) + rnd(i, k + 900, s) - 1.5) * 1.15;

function canvas(P, ppm, pad = 0.12) {
  const w = Math.ceil((P.w + 2 * pad) * ppm),
    h = Math.ceil((P.h + 2 * pad) * ppm),
    n = w * h;
  return {
    x0: -pad,
    y0: -pad,
    w,
    h,
    ppm,
    col: new Float32Array(n * 3),
    mul: new Float32Array(n * 3).fill(1),
    add: new Float32Array(n * 3),
    sx: new Float32Array(n),
    sy: new Float32Array(n),
    ao: new Float32Array(n).fill(1),
    sh: new Float32Array(n).fill(1),
    ex: new Float32Array(n),
  };
}

function finish(M, mean, keep, hold = 1, target = mean) {
  const { ID, col, mul, add } = M,
    { s, n } = total(col, ID);
  const avg = s.map((v) => v / Math.max(n, 1)),
    fix = avg.map((v, a) => mix(1, target[a] / Math.max(v, 1e-4), hold));
  for (let a = 0; a < 3; a++) {
    const f = fix[a],
      mu = mean[a];
    for (let k = 0, q = a; k < ID.length; k++, q += 3) {
      if (ID[k] < 0) continue;
      const c = col[q] * f,
        g = Math.min((c * keep) / mu, 2);
      mul[q] = g;
      add[q] = Math.max(c - g * mu, 0);
    }
  }
  M.mean = avg.map((v, a) => v * fix[a]);
  fill(M, 6);
  delete M.col;
  return M;
}

function topAt(P, x) {
  const T = P.topPts;
  if (!T || T.length < 2) return P.h;
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) {
      const a = T[i - 1],
        b = T[i];
      return mix(a[1], b[1], (x - a[0]) / Math.max(b[0] - a[0], 1e-4));
    }
  return T[T.length - 1][1];
}

export function painted(g, pid, P, C, sun) {
  const Q = C.floor ? { ...P, footAt: (x) => Math.max(P.footAt ? P.footAt(x) : 0, C.floor(x)) } : P;
  const M = wall2(g, pid, Q, C, sun, C.mean);
  const { w, h, ppm, ID, boards: B, foot } = M,
    seed = C.seed;
  const colOf = new Array(w);
  for (let i = 0; i < w; i++) {
    const x = M.x0 + (i + 0.5) / ppm;
    colOf[i] = B.filter((b) => x >= b.x0 && x <= b.x1);
  }
  for (const b of B) {
    const r = (k) => rnd(b.i, k, seed + 300);
    b.rub = [];
    for (const q of C.hands || [])
      if (b.cx > q[0] && b.cx < q[1] && r(1) < 0.75)
        b.rub.push([q[2] + (r(2) - 0.5) * 0.25, q[3] + (r(3) - 0.5) * 0.3, q[4] * (0.5 + 0.7 * r(4))]);
    b.scuff = (0.25 + 0.75 * r(5)) * (0.5 + b.z) * (C.scuff ?? 0.5);
    b.side = r(6) < 0.5;
    b.gap = 0.5 + 0.8 * r(7);
  }
  const tmp = [0, 0, 0];
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (ID[k] < 0) continue;
      const L = colOf[i];
      let b = L[0];
      for (const q of L)
        if (y >= q.y0 && y <= q.y1) {
          b = q;
          break;
        }
      if (!b) continue;
      const x = M.x0 + (i + 0.5) / ppm,
        bw = Math.max(b.x1 - b.x0, 0.03),
        u = cl((x - b.x0) / bw),
        up = y - foot[i];
      const fib = nz(0, x * 16 + b.o, y * 0.9 + b.o2),
        fib2 = nz(1, x * 30 + b.o2, y * 2.2 + b.o),
        slow = nz(2, x * 5 + b.o, y * 1.6 + b.o);
      const f = fib * 0.4 + fib2 * 0.3 + slow * 0.3;
      let wm = 0;
      for (const q of b.rub) {
        const e = band(up, q[0], q[1], 0.12) * q[2] * (0.55 + 0.45 * Math.sin(Math.PI * u));
        if (e > 0.02) {
          const t = 1 - e * 0.6;
          wm = Math.max(wm, ss(t - 0.06, t + 0.12, f) * (C.wearA ?? 0.6));
        }
      }
      const ea = (b.side ? u : 1 - u) * bw;
      if (ea < 0.04 && up < 1.8) {
        const seg = ss(0.5, 0.7, nz(2, b.o * 3, y * 1.8 + 3));
        wm = Math.max(wm, cl(b.scuff) * seg * (1 - ss(0.008, 0.035, ea + (fib2 - 0.5) * 0.02)) * 0.8);
      }
      if (wm > 0) {
        const t = 0.85 + 0.3 * fib2;
        tmp[0] = C.woodC[0] * t;
        tmp[1] = C.woodC[1] * t;
        tmp[2] = C.woodC[2] * t;
        lay(M, k, tmp, wm);
      }
      const run = Math.floor((y + b.o * 3) / 0.9),
        jd = cl(b.gap * (0.6 + 0.8 * rnd(b.i, run, seed + 77)), 0, 1.3);
      const near = 1 - ss(0.0, 0.028, u * bw);
      mulk(M, k, 1 - (C.line ?? 0.2) * near * jd);
      M.ao[k] *= 1 - 0.3 * near * cl(jd);
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  const m = [0, 0, 0],
    d = [0, 0, 0];
  let n = 0;
  for (let k = 0; k < ID.length; k++)
    if (ID[k] >= 0 && M.y0 + (Math.floor(k / w) + 0.5) / ppm - foot[k % w] > 0.8) {
      n++;
      for (let a = 0; a < 3; a++) {
        m[a] += M.mul[k * 3 + a];
        d[a] += M.add[k * 3 + a];
      }
    }
  if (n)
    M.keep = {
      now: { mul: m.map((v) => v / n), add: d.map((v) => v / n) },
      was: { mul: (C.target || C.mean).map((v) => 0), add: C.target || C.mean },
    };
  fill(M);
  delete M.boards;
  delete M.foot;
  return M;
}

export function boards(g, pid, P, C, sun) {
  const S = pieces(g, pid, P, (m, md) => (m === 1 || m === 3) && md === 0);
  const seed = C.seed || 1,
    mean = C.mean,
    L0 = lum(mean);
  const B = [];
  for (const p of S.list) {
    if (p.z1 < -0.08 || p.z0 > 0.1 || p.cx < -0.05 || p.cx > P.w + 0.05 || p.w > 0.6) {
      p.skip = true;
      continue;
    }
    let b = B.find((b) => b.seed === p.seed && Math.abs(b.cx - p.cx) < 0.3);
    if (!b) {
      b = { seed: p.seed, ps: [], x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, cx: p.cx };
      B.push(b);
    }
    b.ps.push(p);
    p.b = b;
    b.x0 = Math.min(b.x0, p.x0);
    b.x1 = Math.max(b.x1, p.x1);
    b.y0 = Math.min(b.y0, p.y0);
    b.y1 = Math.max(b.y1, p.y1);
    b.cx = (b.x0 + b.x1) / 2;
  }
  if (!B.length) return null;
  B.sort((a, b) => a.cx - b.cx);
  const floor = C.floor ?? 0,
    K = C.k ?? 1;
  let grp = 0,
    left = 0;
  B.forEach((b, i) => {
    if (left <= 0) {
      grp++;
      left = 3 + Math.floor(rnd(grp, 1, seed) ** 1.5 * 6);
    }
    left--;
    const r = (k) => rnd(i, k, seed),
      G = (k) => g3(grp, k, seed + 70);
    b.i = i;
    b.bw = Math.max(b.x1 - b.x0, 0.04);
    b.tone = 1 + (G(2) * 0.16 + g3(i, 3, seed) * 0.13) * K;
    b.fade = (G(4) * 0.35 + g3(i, 5, seed) * 0.25) * K;
    b.hue = G(6) * 0.7 + g3(i, 7, seed) * 0.5;
    b.wear = r(8) < 0.5 ? 0.8 + 0.5 * r(24) : 0.15 + 0.3 * r(24);
    b.reach = 0.75 + 0.5 * r(9);
    b.tilt = G(10) * 0.5 + g3(i, 11, seed) * 0.7;
    b.cup = g3(i, 12, seed);
    b.joint = cl(0.4 + 0.7 * r(13));
    b.o = r(14) * 8;
    b.o2 = r(15) * 8;
    b.open = C.open ? C.open(b.cx) : 1;
    b.fix = null;
    for (const f of C.fix || []) if (b.cx > f[0] && b.cx < f[1]) b.fix = f;
    b.rub = [];
    for (const q of C.worn || [])
      if (b.cx > q[0] && b.cx < q[1]) b.rub.push([q[2] + (r(25) - 0.5) * 0.2, q[3] * b.reach, q[4] * b.wear]);
    b.tide = 0.25 * b.reach * (C.damp ?? 1);
    for (const [c, hw, hh] of C.wet || []) {
      const d = Math.abs(b.cx - c) / hw;
      if (d < 1.4) b.tide = Math.max(b.tide, hh * (1 - 0.45 * d * d) * b.reach * (r(26) < 0.15 ? 1.5 : 1));
    }
    b.run = null;
    for (const [x, y, len, amt, cnt = 2] of C.runs || []) {
      const d = (b.cx - x) / b.bw;
      if (d >= -0.5 && d <= cnt - 0.5) b.run = [y, len * (d > 0.5 ? 0.4 + 0.3 * r(27) : 1), amt];
    }
    b.knots = [];
    b.checks = [];
    const H = b.y1 - b.y0;
    for (let q = 0; q < Math.floor(H * 0.8 + r(17)); q++)
      b.knots.push([0.25 + 0.5 * r(100 + q), b.y0 + 0.3 + (H - 0.5) * r(120 + q), 0.014 + 0.016 * r(140 + q)]);
    if (r(18) < 0.45)
      b.checks.push([
        0.25 + 0.5 * r(170),
        r(20) < 0.6 ? Math.max(b.y0, floor) : b.y0 + H * r(160) * 0.6,
        0.3 + 0.6 * r(180),
      ]);
    const tw = g3(i, 23, seed) * 0.04;
    for (const p of b.ps)
      move(
        g,
        P,
        S,
        p,
        (o) => {
          o[2] += (o[0] - b.cx) * tw;
        },
        -tw,
        0,
      );
  });
  const M = canvas(P, C.ppm || 80);
  raster(g, S, M);
  const { w, h, ppm, ID } = M;
  const pale = [L0 * 1.55, L0 * 1.45, L0 * 1.32],
    deep = [mean[0] * 0.85, mean[1] * 0.72, mean[2] * 0.6],
    wood = [L0 * 1.9, L0 * 1.5, L0 * 1.1];
  const c = [0, 0, 0],
    tmp = [0, 0, 0];
  const over = (t, k) => {
    if (k <= 0) return;
    k = Math.min(k, 1);
    c[0] += (t[0] - c[0]) * k;
    c[1] += (t[1] - c[1]) * k;
    c[2] += (t[2] - c[2]) * k;
  };
  const gain = (r, gg = r, bb = r) => {
    c[0] *= r;
    c[1] *= gg;
    c[2] *= bb;
  };
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const b = S.list[id].b,
        x = M.x0 + (i + 0.5) / ppm;
      const u = cl((x - b.x0) / b.bw),
        edge = Math.min(u, 1 - u) * b.bw;
      const up = y - Math.max(floor, b.y0),
        dn = (C.head ?? topAt(P, x)) - y;
      const fib = nz(0, x * 14 + b.o, y * 0.8 + b.o2),
        fib2 = nz(1, x * 26 + b.o2, y * 2.2 + b.o),
        slow = nz(2, x * 4 + b.o, y * 1.1 + b.o),
        finger = nz(1, x * 20 + b.o * 2, b.o2);
      c[0] = mean[0];
      c[1] = mean[1];
      c[2] = mean[2];
      const fixed = b.fix && (b.fix[2] <= 0 || up < b.fix[2]);
      const shelter = 1 - ss(0.1, 0.7, dn + (finger - 0.5) * 0.3);
      let f =
        (C.chalk ?? 0.3) * (0.3 + 1.0 * b.open) * (1 - shelter) -
        0.5 * shelter -
        0.3 * (1 - b.open) +
        b.fade +
        (slow - 0.5) * 0.3 +
        (fib - 0.5) * 0.4;
      if (fixed) f = b.fix[3] > 0 ? -0.5 : 0.7;
      if (f > 0) over(pale, f * 0.8);
      else over(deep, -f * 0.8);
      gain(fixed ? 1 : b.tone);
      const hu = b.hue * 0.1;
      gain(1 + hu * 0.4, 1, 1 - hu);
      if (fixed && b.fix[4]) gain(...b.fix[4]);
      let wa = 0;
      if (!fixed) for (const q of b.rub) wa = Math.max(wa, band(up + (finger - 0.5) * 0.3, q[0], q[1], 0.15) * q[2]);
      if (wa > 0.01) {
        const t = 1 - cl(wa, 0, 0.9) * 0.7,
          wm = ss(t - 0.06, t + 0.12, fib * 0.45 + fib2 * 0.3 + slow * 0.25),
          s = 0.85 + 0.3 * fib2;
        tmp[0] = wood[0] * s;
        tmp[1] = wood[1] * s;
        tmp[2] = wood[2] * s;
        over(tmp, wm * (C.wearA ?? 0.6));
      }
      gain(1 + (fib - 0.5) * 0.55 + (fib2 - 0.5) * 0.3);
      let ao = 1;
      for (const q of b.knots) {
        const dy = (y - q[1]) / (q[2] * 1.3);
        if (Math.abs(dy) > 2.2) continue;
        const d = Math.hypot(((u - q[0]) * b.bw) / q[2], dy);
        if (d < 2.2) gain(1 - 0.4 * (1 - ss(0.6, 1.1, d)) - 0.1 * (1 - ss(1, 2.2, d)));
      }
      for (const q of b.checks) {
        const t = (y - q[1]) / q[2];
        if (t < 0 || t > 1) continue;
        const wd = 0.006 * (1 - t * 0.8),
          ck = 1 - ss(wd * 0.5, wd + 0.01, Math.abs((u - q[0]) * b.bw + (slow - 0.5) * 0.015));
        gain(1 - 0.5 * ck);
        ao *= 1 - 0.4 * ck;
      }
      if (b.run) {
        const d = b.run[0] - y,
          len = b.run[1] * (0.7 + 0.5 * finger);
        if (d > -0.02 && d < len) {
          const st =
            b.run[2] *
            (1 - ss(0, len, d)) *
            ss(-0.02, 0.3, d) *
            (0.5 + 0.5 * Math.sin(Math.PI * u)) *
            (0.55 + 0.7 * fib);
          gain(1 - 0.4 * st, 1 - 0.42 * st, 1 - 0.45 * st);
        }
      }
      const dh = b.tide * (0.8 + 0.4 * finger) * (fixed ? 0.5 : 1);
      const dm = (1 - ss(dh * 0.25, dh, up)) * (0.75 + 0.4 * fib);
      if (dm > 0) gain(1 - 0.45 * dm, 1 - 0.43 * dm, 1 - 0.48 * dm);
      if (b.fix && b.fix[2] > 0) {
        const jt = 1 - ss(0.004, 0.016, Math.abs(up - b.fix[2]));
        gain(1 - 0.4 * jt);
      }
      const run = Math.floor((y + b.o * 3) / (0.7 + 0.8 * rnd(b.i, 40, seed)));
      const jd = cl(b.joint * (0.5 + 0.9 * rnd(b.i, run, seed + 50)), 0, 1.2),
        near = 1 - ss(0.0, 0.025, edge);
      gain(1 - 0.45 * near * jd);
      ao *= 1 - 0.35 * near * jd;
      M.col[k * 3] = c[0];
      M.col[k * 3 + 1] = c[1];
      M.col[k * 3 + 2] = c[2];
      M.sx[k] = cl((b.tilt + (u - 0.5) * 1.2 * b.cup) * 0.08 + (fib - 0.5) * 0.1, -0.45, 0.45);
      M.sy[k] = (nz(0, b.o2 * 3, y * 0.7) - 0.5) * 0.05;
      M.ao[k] = ao;
      M.ex[k] = cl(0.3 + 0.3 * jd);
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  M.kind = 1;
  return finish(M, mean, C.keepMul ?? 0.75, 1, C.target || mean);
}

export function roof(g, pid, P, C) {
  const S = pieces(g, pid, P, (m, md) => m === 4 && md === 0);
  if (!S.list.length) return null;
  const seed = C.seed || 3,
    [pw, ch] = P.prof,
    nx = Math.round(P.w / pw),
    ny = Math.round(P.h / ch);
  const notch = P.notch,
    footOf = (x) => (notch && x < notch[0] ? notch[1] : 0);
  const st = C.st ?? 1;
  const drift = (x, y) =>
    nz(2, (x / st) * 0.9 + seed * 1.7, y * 0.7 + seed) * 0.6 + nz(0, (x / st) * 2.2 + seed, y * 1.6 + 3) * 0.4;
  const blob = (L, x, y) => {
    let z = 0;
    for (const [a, b, r, k] of L || [])
      z = Math.max(
        z,
        k *
          (1 -
            ss(
              r * 0.3,
              r,
              Math.hypot((x - a * P.w) / st, (y - b * P.h) * 1.1) + (nz(2, x * 1.6, y * 1.6 + 9) - 0.5) * r,
            )),
      );
    return z;
  };
  const chan = new Float32Array(nx),
    ctop = new Float32Array(nx);
  for (let i = 0; i < nx; i++) {
    const u = (i + 0.5) / nx;
    let c = rnd(i, 1, seed) < 0.1 ? 0.25 + 0.25 * rnd(i, 2, seed) : 0,
      top = 0.5 + 0.5 * rnd(i, 5, seed);
    for (const [a, hw, t, k] of C.wash || []) {
      const e = (1 - ss(hw * 0.3, hw, Math.abs(u - a))) * k;
      if (e > c) {
        c = e;
        top = t;
      }
    }
    chan[i] = cl(c * (0.55 + 0.75 * rnd(i, 3, seed)));
    ctop[i] = top - 0.3 * rnd(i, 4, seed) * (1 - c * 0.5);
  }
  const T = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * pw,
        y = (j + 0.5) * ch,
        v = y / P.h,
        r = (k) => rnd(i, j, seed * 31 + k);
      const gi = Math.floor((i + (j >> 1) * 2) / 4),
        gj = j >> 1,
        G = (k) => g3(gi * 31 + gj, k, seed + 60);
      const f0 = footOf(x),
        low =
          1 -
          ss(
            0,
            C.lowH ?? 0.5,
            (y - f0) / (P.h - f0) + (rnd(i, 6, seed) - 0.5) * 0.2 + (nz(0, x * 0.7 + 7, 1.5) - 0.5) * 0.4,
          );
      const wash = chan[i] * (1 - ss(ctop[i] - 0.1, ctop[i] + 0.05, v));
      const z = blob(C.zones, x, y);
      let skin =
        (C.cover ?? 0.2) +
        low * (C.low ?? 0.35) +
        (wash * 0.6 + z * 0.45) * (C.washK ?? 1) +
        (drift(x, y) - 0.5) * (C.drift ?? 0.7) +
        G(1) * 0.1 +
        g3(i, j, seed + 11) * (C.vary ?? 0.2);
      let fresh = r(4) < (C.odd ?? 0.02) ? 1 : 0;
      for (const q of C.patch || []) {
        const dj = j - Math.floor(q[1] * ny),
          di = i - Math.floor(q[0] * nx);
        if (dj >= 0 && dj < q[3]) {
          const a = Math.floor(rnd(dj, 7, seed) * 2),
            bb = q[2] - Math.floor(rnd(dj, 8, seed) * 2);
          if (di >= a && di < bb && r(5) > 0.12) fresh = 0.85;
        }
      }
      if (fresh) skin = skin * 0.1;
      const moss = fresh
        ? 0
        : cl(
            (C.moss ?? 0) * (low * 1.1 + wash * 0.5 + z * 0.4) * (2.2 * nz(1, x * 0.9 + seed, y + 5) - 0.5) -
              0.1 +
              (r(7) - 0.5) * 0.3,
          );
      const loose = r(20) < (C.loose ?? 0.25) * Math.max(z, 0.15);
      T.push({
        i,
        j,
        skin: cl(skin),
        wash,
        fresh,
        moss,
        lich: fresh ? 0.2 : 0.5 + r(21),
        tone: 1 + (G(2) * 0.1 + g3(i, j, seed + 12) * 0.13) * (C.con ?? 1),
        hue: G(3) * 0.6 + g3(i, j, seed + 13) * 0.8,
        o: r(15) * 8,
        o2: r(16) * 8,
        tu: g3(i, j, seed + 17),
        tv: g3(i, j, seed + 18),
        jd: 0.5 + 0.7 * rnd(Math.floor((i + j * 2) / 3), j, seed + 9),
        lift: loose ? 0.01 + 0.015 * r(22) : 0.004 * r(22),
        slip: (r(23) - 0.5) * 0.012 + (loose && r(24) < 0.35 ? 0.03 : 0),
      });
    }
  for (const p of S.list) {
    p.t = T[cl(Math.floor(p.v / ch), 0, ny - 1) * nx + cl(Math.floor(p.u / pw), 0, nx - 1)];
    if (p.aux === 0) p.t.y0 = p.y0;
  }
  const R = C.relief ?? 0.8;
  for (const p of S.list) {
    const t = p.t,
      y0 = t.y0 ?? t.j * ch,
      cx = (t.i + 0.5) * pw,
      lift = t.lift * R,
      slip = (t.j > 0 ? t.slip : Math.min(t.slip, 0.015)) * R,
      tw = t.tu * 0.04 * R;
    move(g, P, S, p, (o) => {
      const f = cl((o[1] - y0) / ch);
      o[2] += lift * (1 - f) + (o[0] - cx) * tw;
      o[1] -= slip * (1 - f * 0.7);
    });
  }
  const M = canvas(P, C.ppm || 88);
  raster(g, S, M);
  const { w, h, ppm, Z, ID } = M;
  const Zf = floored(Z, 0);
  const B1 = blur(Zf, w, h, 0.08 * ppm),
    B2 = blur(Zf, w, h, 0.2 * ppm);
  const { clay, paleC, skinC, skin2, freshC, lichC, lich2, mossC } = C;
  const soft = C.soft ?? 0.05,
    fs = C.fine ?? 1,
    c = [0, 0, 0];
  const over = (t, k, s = 1) => {
    if (k <= 0) return;
    k = Math.min(k, 1);
    c[0] += (t[0] * s - c[0]) * k;
    c[1] += (t[1] * s - c[1]) * k;
    c[2] += (t[2] * s - c[2]) * k;
  };
  const tiltK = C.tilt ?? 0.08;
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const t = S.list[id].t,
        x = M.x0 + (i + 0.5) / ppm,
        qx = x / st;
      const pan = cl(0.5 - (Zf[k] - B1[k]) / 0.035),
        f = cl((y - (t.y0 ?? t.j * ch) + t.slip * R) / ch);
      const n1 = nz(2, qx * 6 * fs + seed + t.o * 0.15, y * 5 * fs + 1.3),
        n2 = nz(1, qx * 13 * fs + 4, y * 12 * fs + t.o),
        n3 = nz(3, qx * 4.5 * fs + 2, y * 4.5 * fs + seed);
      const n4 = nz(1, x * 14 + t.o2, y * 2.5 + t.o);
      const pl = ss(0.3, 0.75, nz(0, qx * 3 + 6, y * 3 + seed) + t.hue * 0.25);
      const tn = t.tone * (0.94 + 0.12 * n2);
      for (let a = 0; a < 3; a++) c[a] = mix(clay[a], paleC[a], pl * 0.7) * tn;
      c[0] *= 1 + 0.06 * t.hue;
      c[1] *= 1 - 0.04 * t.hue;
      c[2] *= 1 - 0.12 * t.hue;
      if (t.fresh) over(freshC, 0.75 * t.fresh, tn);
      const ord =
        0.5 +
        (n1 * 0.45 + n2 * 0.2 + n3 * 0.15 + n4 * 0.2 - 0.5) * 1.8 +
        (C.panK ?? 0.3) * (pan - 0.5) * (1 + t.wash) +
        0.12 * (0.5 - f);
      const th = 1 - t.skin;
      const sk = ss(th - soft, th + soft, ord) * ss(0, 0.08, t.skin);
      const film = ss(th - 0.3, th, ord) * (C.film ?? 0.25) * ss(0, 0.2, t.skin);
      const sp = ss(0.35, 0.65, nz(1, qx * 2 + 8, y * 2)),
        sv = 0.75 + 0.5 * n1;
      const ka = Math.max(sk * (C.skinA ?? 0.88), film);
      for (let a = 0; a < 3; a++) c[a] = mix(c[a], mix(skinC[a], skin2[a], sp) * sv, ka);
      let lc = 0;
      const la = cl((C.lich ?? 0.3) * ((C.lich0 ?? 0.08) + 1.5 * blob(C.patches, x, y)) * t.lich);
      if (la > 0.02) {
        const lf =
          nz(3, qx * 7 * fs + 5, y * 7 * fs + 2) * 0.55 + n1 * 0.15 + nz(0, qx * 10 * fs + 1, y * 10 * fs) * 0.3;
        lc = ss(1 - la - 0.05, 1 - la + 0.07, 0.5 + (lf - 0.5) * 1.7 + 0.08 * (0.5 - pan));
        if (lc > 0)
          over(
            nz(0, qx * 2.5 + 5, y * 2.5) > (C.ochre ?? 0.65) ? lich2 : lichC,
            lc * (C.lichA ?? 0.65),
            0.85 + 0.3 * n2,
          );
      }
      let mo = 0;
      if (t.moss > 0.02) {
        mo =
          ss(1.05 - t.moss * 0.7 - 0.05, 1.05 - t.moss * 0.7 + 0.06, 0.35 * pan + 0.25 * ss(0.4, 1, f) + 0.6 * n3) *
          ss(0, 0.1, t.moss);
        over(mossC, mo * 0.9, 0.7 + 0.6 * n2);
      }
      const rk = C.crisp ?? 0;
      if (rk > 0) {
        const lap = ss(0.72, 0.97, f),
          lip = 1 - ss(0.02, 0.12, f);
        const rel = 1 + rk * (0.16 * (0.5 - pan) * 2 + 0.12 * lip - 0.3 * lap);
        c[0] *= rel;
        c[1] *= rel * (1 - 0.05 * rk * pan);
        c[2] *= rel * (1 - 0.1 * rk * pan);
      }
      M.col[k * 3] = c[0];
      M.col[k * 3 + 1] = c[1];
      M.col[k * 3 + 2] = c[2];
      M.sx[k] = t.tu * tiltK + (n1 - 0.5) * 0.25 * mo;
      M.sy[k] = t.tv * tiltK + (n2 - 0.5) * 0.25 * mo;
      const cav = cl((B2[k] - Zf[k]) / 0.03 + (B1[k] - Zf[k]) / 0.03);
      M.ao[k] = 1 - cl((0.4 * cav + 0.35 * ss(0.7, 1.0, f)) * t.jd * (C.occ ?? 0.6), 0, 0.7);
      if (rk > 0) M.sh[k] = 1 - cl(rk * 0.55 * ss(0.8, 0.98, f) * (0.7 + 0.3 * t.jd));
      M.ex[k] = cl(mo + lc * 0.6 + sk * 0.3);
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  M.kind = 2;
  return finish(M, C.mean, C.keepMul ?? 0.6, 1, C.target || C.mean);
}

export function deck(g, pid, P, C) {
  const S = pieces(g, pid, P, (m, md) => m === 22 && md === 0);
  if (!S.list.length) return null;
  const seed = C.seed || 5,
    B = new Map();
  for (const p of S.list) {
    let b = B.get(p.seed);
    if (!b) {
      b = { i: B.size, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, ps: [] };
      B.set(p.seed, b);
    }
    b.x0 = Math.min(b.x0, p.x0);
    b.x1 = Math.max(b.x1, p.x1);
    b.y0 = Math.min(b.y0, p.y0);
    b.y1 = Math.max(b.y1, p.y1);
    b.ps.push(p);
    p.b = b;
  }
  for (const b of B.values()) {
    const r = (k) => rnd(b.i, k, seed + 900),
      cy = (b.y0 + b.y1) / 2;
    b.cy = cy;
    b.hw = Math.max((b.y1 - b.y0) / 2, 0.03);
    b.len = b.x1 - b.x0;
    b.tone = 1 + g3(b.i, 1, seed) * 0.14 + (nz(0, cy * 1.3 + seed, 3.3) - 0.5) * 0.25;
    b.warm = g3(b.i, 2, seed);
    b.fresh = r(3) < (C.fresh ?? 0.08);
    b.o = r(4) * 8;
    b.o2 = r(5) * 8;
    b.cup = g3(b.i, 6, seed);
    b.tilt = g3(b.i, 7, seed);
    b.damp = g3(b.i, 8, seed) * 0.18;
    b.checks = [];
    for (let q = 0; q < 2; q++)
      if (r(10 + q) < 0.4) {
        const L = 0.2 + 0.6 * r(12 + q),
          e = r(14 + q);
        b.checks.push([
          e < 0.4 ? 0 : e < 0.8 ? b.len - L : r(16 + q) * Math.max(b.len - L, 0),
          L,
          (r(18 + q) - 0.5) * 1.1,
        ]);
      }
    b.knots = [];
    for (let q = 0; q < Math.floor(b.len * 0.6 + r(20)); q++)
      b.knots.push([r(30 + q) * b.len, (r(40 + q) - 0.5) * 1.1, 0.012 + 0.014 * r(50 + q)]);
    const lift = g3(b.i, 21, seed) * 0.005,
      sh = g3(b.i, 22, seed) * 0.015,
      tw = b.cup * 0.05;
    for (const p of b.ps)
      move(g, P, S, p, (o) => {
        o[2] += lift + (o[1] - cy) * tw;
        o[0] += sh;
        o[1] = cy + (o[1] - cy) * 0.95;
      });
    b.x0 += sh;
    b.x1 += sh;
    b.hw *= 0.95;
  }
  const M = canvas(P, C.ppm || 90);
  raster(g, S, M);
  const { w, h, ppm, ID } = M,
    base = C.mean,
    c = [0, 0, 0];
  const nj = Math.max(1, Math.round(P.w / 0.6));
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const b = S.list[id].b,
        x = M.x0 + (i + 0.5) / ppm;
      const a = x - b.x0,
        v = cl((y - b.cy) / b.hw, -1, 1),
        edge = (1 - Math.abs(v)) * b.hw,
        end = Math.min(a, b.len - a);
      const fib = nz(0, a * 0.9 + b.o, y * 16 + b.o2),
        fib2 = nz(1, a * 2.5 + b.o2, y * 30 + b.o),
        slow = nz(2, a * 0.8 + b.o, b.o2 * 2 + v * 0.4);
      const broad = nz(2, x * 0.8 + seed, y * 0.8 + 4);
      const walk = C.walk
        ? C.walk(x / P.w, y / P.h)
        : Math.sin(Math.PI * cl(x / P.w)) * Math.sin(Math.PI * cl(y / P.h));
      const wk = cl(walk + (broad - 0.5) * 0.6);
      const rim = C.rim ? C.rim(x, y, P) : 1 - ss(0, 0.4, Math.min(x, P.w - x, y, P.h - y));
      let t = b.tone * (1 + (fib - 0.5) * 0.45 + (fib2 - 0.5) * 0.3 + (slow - 0.5) * 0.2) * (0.96 + 0.14 * wk);
      const damp = cl(
        rim * 0.7 + (broad - 0.55) * 1.5 + b.damp + (1 - ss(0, 0.08 + 0.2 * fib, end)) * 0.8 - wk * 0.5 + (C.damp ?? 0),
      );
      const wm = b.warm * 0.06 + (b.fresh ? 0.12 : 0);
      c[0] = base[0] * t * (1 + wm) * (1 - 0.4 * damp);
      c[1] = base[1] * t * (1 - 0.39 * damp);
      c[2] = base[2] * t * (1 - wm) * (1 - 0.47 * damp);
      let ao = 1,
        m = 1;
      for (const q of b.checks) {
        const s = (a - q[0]) / q[1];
        if (s < 0 || s > 1) continue;
        const wd = 0.006 * Math.sin(Math.PI * s) + 0.002;
        const ck = 1 - ss(wd * 0.5, wd + 0.01, Math.abs((v - q[2]) * b.hw + (slow - 0.5) * 0.02));
        m *= 1 - 0.45 * ck;
        ao *= 1 - 0.4 * ck;
      }
      for (const q of b.knots) {
        const d = Math.hypot((a - q[0]) / 1.4, (v - q[1]) * b.hw) / q[2];
        if (d < 2) m *= 1 - 0.45 * (1 - ss(0.6, 1.1, d)) - 0.1 * (1 - ss(1, 2, d));
      }
      const ji = cl(Math.round(((x - 0.08) / (P.w - 0.16)) * nj), 0, nj),
        jx = x - (0.08 + (ji * (P.w - 0.16)) / nj),
        jy = (Math.abs(v) - 0.5) * b.hw;
      const nr = rnd(b.i * 64 + ji, v > 0 ? 1 : 2, seed);
      const bleed = Math.exp(-Math.hypot(jx * 0.35, jy * 1.3) / (0.018 + 0.025 * nr)) * 0.6,
        head = 1 - ss(0.006, 0.014, Math.hypot(jx, jy));
      c[0] *= 1 - 0.45 * bleed;
      c[1] *= 1 - 0.52 * bleed;
      c[2] *= 1 - 0.58 * bleed;
      m *= 1 - 0.45 * head;
      const e = 1 - ss(0, 0.02, edge);
      m *= 1 - 0.35 * e;
      ao *= 1 - 0.4 * e;
      for (let q = 0; q < 3; q++) M.col[k * 3 + q] = c[q] * m;
      M.sx[k] = b.tilt * 0.04;
      M.sy[k] = cl(v * b.cup * 0.12 + Math.sign(v) * e * 0.3 + (fib - 0.5) * 0.12, -0.45, 0.45);
      M.ao[k] = ao;
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  M.kind = 1;
  finish(M, base, 0, 1, C.target || base);
  M.mul.fill(0);
  return M;
}
