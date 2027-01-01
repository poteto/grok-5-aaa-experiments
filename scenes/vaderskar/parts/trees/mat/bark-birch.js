import { Canvas, pnoise1, flake, lenticel, pack, mixc, scalec, hash, clamp, sat, mix, ss, wrapi } from './bark-core.js';
import { furrows, equalise } from './bark-furrow.js';

const lo = (C) => Math.min(C.n, 128),
  mid = (C) => Math.min(C.n, 256);
const warpM = (C, per, pery, seed, amp, oct = 3) => {
  const f = C.fbm(per, pery, seed, oct, mid(C));
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - 0.5) * amp;
  return f;
};

function painter(C, gr, gr2) {
  const R = C.R,
    n = C.n,
    px = C.px,
    py = C.py,
    D = new Float32Array(n * n);
  const put = (A, o, v) => {
    if (v > A[o]) A[o] = v;
    else A[o] += v * 0.25 * (1 - A[o]);
  };
  const stroke = (cx, cy, hl, ht, val, slope = 0, bend = 0, rag = 0.5, A = D) => {
    const tap = R.r(0.3, 1.0),
      asym = R.r(-0.4, 0.4),
      pw = 1.5 + tap * 2.5,
      pw2 = 0.6 + tap * 0.5;
    const wn = pnoise1(Math.max(3, hl / 0.004), (R() * 1e5) | 0);
    const i0 = Math.floor((cx - hl) / px),
      i1 = Math.ceil((cx + hl) / px);
    for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * px - cx,
        t = dx / hl,
        e = Math.abs(t + asym * (1 - t * t) * 0.3);
      if (e >= 1) continue;
      const pr = Math.pow(1 - Math.pow(e, pw), pw2),
        th = ht * pr * Math.max(0.15, 1 + (wn(t * 0.5 + 0.5) - 0.5) * 1.4 * rag);
      const yc = cy + slope * dx + bend * t * t,
        col = wrapi(i, n),
        fade = 0.55 + 0.45 * sat(pr * 2.5);
      const j0 = Math.floor((yc - th) / py - 1),
        j1 = Math.ceil((yc + th) / py + 1);
      for (let j = j0; j <= j1; j++) {
        const d = Math.abs((j + 0.5) * py - yc);
        const c = Math.min(sat((th - d) / py + 0.5), sat((2 * th) / py));
        if (c <= 0) continue;
        const o = wrapi(j, n) * n + col;
        put(A, o, c * val * (0.75 + 0.5 * gr2[o]) * fade);
      }
    }
  };
  const swarm = (cx, cy, w, h, cnt, val, chev = 0, tilt = 0, th0 = 0.0022, A = D) => {
    for (let i = 0; i < cnt; i++) {
      const dy = R.g() * h * 0.5,
        q = Math.max(0.15, 1 - Math.abs(dy) / (h * 1.5)),
        dx = R.g() * w * 0.35 * q;
      const L = Math.max(0.004, w * (0.15 + 0.6 * R() * R()) * (0.5 + q));
      stroke(
        cx + dx,
        cy + dy - Math.abs(dx) * chev + dx * tilt,
        L,
        th0 * (0.5 + 1.4 * R() * R()) * (0.5 + q * 0.7),
        val * (0.45 + 0.7 * R()) * (0.5 + 0.6 * q),
        tilt - Math.sign(dx) * chev * 0.8 + R.g() * 0.05,
        0,
        1.0,
        A,
      );
    }
  };
  const core = (cx, cy, w, h, val, chev = 0, tilt = 0, A = D) => {
    const asym = R.r(0.65, 1.45),
      shp = R.r(1.2, 3);
    let l = R.r(0.5, 1),
      r = R.r(0.5, 1),
      off = 0;
    for (let j = -h * 1.2; j <= h * 1.2; j += R.r(0.0024, 0.005)) {
      l = clamp(l + (R() - 0.5) * 0.6, 0.35, 1.4);
      r = clamp(r + (R() - 0.5) * 0.6, 0.35, 1.4);
      off = off * 0.8 + (R() - 0.5) * w * 0.25;
      const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(j) / (h * 1.25), shp)), 0.6),
        a = (w * e * l) / asym,
        b = w * e * r * asym;
      if (R() < 0.08) continue;
      const th = R.r(0.0024, 0.0044),
        v = val * R.r(0.75, 1.1);
      if (chev) {
        stroke(cx - a / 2, cy + j - (a / 2) * chev - (a / 2) * tilt, a / 2 + 0.004, th, v, chev + tilt, 0, 0.8, A);
        stroke(cx + b / 2, cy + j - (b / 2) * chev + (b / 2) * tilt, b / 2 + 0.004, th, v, -chev + tilt, 0, 0.8, A);
      } else {
        const m = off + (b - a) / 2;
        stroke(cx + m, cy + j + m * tilt, (a + b) / 2 + 0.003, th, v, tilt, 0, 0.8, A);
      }
    }
  };
  const mark = (cx, cy, w, h, shape, val, tilt = 0, chev = 0, A = D, brk = R() < 0.5) => {
    const asym = R.r(0.75, 1.3),
      s = (R() * 1e5) | 0,
      o0 = (R() * n * n) | 0,
      rag = R.r(0.5, 1.1),
      rag2 = R.r(0.3, 0.9);
    const m = Math.max(4, w / 0.003),
      nu = pnoise1(m, s),
      nd = pnoise1(m, s + 1),
      nl = pnoise1(5, s + 2);
    const wl = w / asym,
      wr = w * asym;
    const i0 = Math.floor((cx - wl) / px),
      i1 = Math.ceil((cx + wr) / px);
    for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * px - cx,
        t = dx < 0 ? -dx / wl : dx / wr;
      if (t >= 1) continue;
      const u = (dx + wl) / (wl + wr),
        lw = (nl(u * 0.8) - 0.5) * rag2 * 1.6;
      const pr =
        shape === 0 ? Math.pow(1 - t * t, 0.8) : shape === 1 ? Math.pow(1 - t, 0.75) : Math.pow(1 - t * t * t, 0.5);
      const yc = cy + tilt * dx - chev * Math.abs(dx);
      const hu = h * pr * Math.max(0.2, 1 + (nu(u) - 0.5) * rag + lw),
        hd = h * pr * Math.max(0.2, 1 + (nd(u) - 0.5) * rag - lw * 0.5) * (chev ? 1.5 : 1);
      const col = wrapi(i, n),
        j0 = Math.floor((yc - hd) / py - 1),
        j1 = Math.ceil((yc + hu) / py + 1);
      for (let j = j0; j <= j1; j++) {
        const d = (j + 0.5) * py - yc,
          th = d > 0 ? hu : hd,
          ins = th - Math.abs(d);
        const c = Math.min(sat(ins / py + 0.5), sat((2 * th) / py));
        if (c <= 0) continue;
        const o = wrapi(j, n) * n + col,
          g = gr[(o + o0) % (n * n)],
          inner = sat(ins / Math.max(0.003, h));
        const v =
          val *
          c *
          (0.7 + 0.4 * inner) *
          (0.85 + 0.5 * (g - 0.3) + 0.3 * (gr2[o] - 0.5)) *
          (brk ? 1 - 0.7 * sat((g - 0.6) * 5) : 1);
        if (v > A[o]) A[o] = v;
      }
    }
  };
  const brow = (cx, cy, w, val, A = D) => {
    const ch = R.r(0.2, 0.5),
      bh = w * R.r(0.14, 0.22),
      tilt = R.g() * 0.06;
    core(cx, cy, w, bh, val * 1.1, ch, tilt, A);
    mark(cx, cy - bh * 0.3, w * 0.7, bh * 1.1, 1, val * 1.2, tilt, ch, A, false);
    swarm(cx, cy, w * 1.2, bh * 1.4, 16, val * 0.6, ch, tilt, 0.002, A);
    mark(cx + R.g() * 0.004, cy - ch * w * 0.4, w * 0.25, w * 0.2, 0, val, tilt, 0, A, false);
  };
  return { D, stroke, swarm, core, mark, brow };
}

function peel(C, cx, cy, len, hgt, inner, grain, alpha = 0.85) {
  const R = C.R,
    hl = len / 2,
    s = Math.floor(R() * 1e5),
    top = pnoise1(10, s),
    bot = pnoise1(10, s + 1),
    jag = pnoise1(60, s + 2),
    steps = pnoise1(7, s + 3);
  const lipSide = R() < 0.5 ? 1 : -1,
    lipW = R.r(0.003, 0.007),
    tilt = R.r(-0.03, 0.03),
    aa = C.py;
  const curl = [0.6, 0.48, 0.4];
  C.stamp(cx, cy, hl + 0.004, hgt * 1.2 + lipW * 3 + Math.abs(tilt) * hl, (k, dx, dy) => {
    const t = dx / hl;
    if (Math.abs(t) >= 1) return;
    const u = t * 0.5 + 0.5,
      env = Math.pow(1 - t * t, 0.4);
    const y = (dy - tilt * dx) * lipSide,
      st = Math.round(steps(u) * 4) / 4;
    const y0 = -hgt * 0.5 * env * (0.5 + st) - (jag(u) - 0.5) * 0.004 * env;
    const y1 = hgt * 0.5 * env * (0.5 + bot(u)) + (jag(u + 0.37) - 0.5) * 0.003 * env;
    const d = Math.min(y - y0, y1 - y);
    if (d > -aa) {
      const a = sat(d / aa + 0.5);
      C.paint(k, inner, a * alpha, 0.85 + 0.3 * grain[k]);
      C.h[k] -= 0.0005 * a;
      C.r[k] = mix(C.r[k], 0.62, a);
      C.occ[k] = Math.min(C.occ[k], 1 - 0.4 * (1 - ss(0, lipW * 1.5, y1 - y)) * env);
    }
    const lw = lipW * env * (0.4 + 1.2 * top(u + 0.5)),
      q = (y - y1 + lw * 0.3) / Math.max(lw, 1e-5);
    if (q > 0 && q < 1) {
      C.h[k] += 0.0035 * Math.sin(Math.PI * q) * env;
      C.paint(k, mixc(curl, [0.78, 0.75, 0.7], ss(0.3, 0.8, q)), 0.85, 0.9 + 0.2 * grain[k]);
      C.r[k] = 0.6;
      C.occ[k] = 1;
    } else if (q >= 1 && q < 2.2) C.occ[k] = Math.min(C.occ[k], 1 - 0.3 * (1 - (q - 1) / 1.2) * env);
  });
}

export function birch(size) {
  const C = new Canvas(size, 0.6, 1404, 3),
    R = C.R,
    N = size * size,
    W = C.m,
    H = C.my;
  const broad = C.fbm(4, 4, 40, 4, lo(C)),
    band = C.fbm(3, 30, 41, 3, mid(C)),
    streak = C.fbm(10, 160, 42, 2),
    fine = C.fbm(160, 120, 43, 2);
  const gr = C.fbm(24, 80, 44, 3, mid(C)),
    gr2 = C.fbm(130, 100, 45, 2),
    dens = C.fbm(3, 6, 46, 3, lo(C)),
    grey = C.fbm(5, 10, 47, 3, lo(C));
  const white = [0.76, 0.74, 0.7],
    cream = [0.72, 0.65, 0.56],
    ash = [0.46, 0.45, 0.43],
    pink = [0.7, 0.54, 0.46];
  for (let k = 0; k < N; k++) {
    let c = mixc(white, cream, ss(0.4, 0.7, band[k]));
    c = mixc(c, ash, ss(0.42, 0.68, grey[k] * 0.6 + gr[k] * 0.4) * 0.8);
    c = mixc(c, pink, ss(0.62, 0.8, 1 - band[k] + (broad[k] - 0.5) * 0.5) * 0.45);
    const g = 0.9 + 0.14 * streak[k] + 0.06 * (fine[k] - 0.5);
    C.set(k, c[0] * g, c[1] * g, c[2] * g);
    C.h[k] = (broad[k] - 0.5) * 0.002 + (streak[k] - 0.5) * 0.0003;
    C.r[k] = 0.55 + (streak[k] - 0.5) * 0.2 + (broad[k] - 0.5) * 0.1;
  }
  for (let i = 0; i < 100; i++)
    lenticel(
      C,
      R() * W,
      R() * H,
      R.r(0.08, 0.3),
      R.r(0.003, 0.008),
      R() < 0.5 ? [0.55, 0.5, 0.45] : [0.82, 0.8, 0.76],
      { alpha: 0.35, depth: 0.0003, rough: 0.55, wob: 0.001, tilt: R.r(-0.02, 0.02) },
    );
  for (let i = 0; i < 16; i++)
    peel(
      C,
      R() * W,
      R() * H,
      R.r(0.06, 0.2),
      R.r(0.01, 0.035),
      mixc([0.6, 0.43, 0.33], [0.64, 0.54, 0.46], R()),
      streak,
      R.r(0.5, 0.85),
    );
  const P = painter(C, gr, gr2),
    dn = (k) => sat((dens[k] - 0.36) * 3);
  const rows = Math.round(H / 0.011);
  for (let i = 0; i < 3800; i++) {
    const x = R() * W,
      y = ((Math.floor(R() * rows) + R.r(0.2, 0.8)) / rows) * H;
    if (R() > 0.3 + dn(C.at(x, y))) continue;
    const L = 0.003 + 0.022 * R() ** 3;
    P.stroke(x, y, L, 0.0007 + R() * 0.0007 + L * 0.03, 0.3 + 0.6 * R(), R.g() * 0.03, 0, 0.3);
  }
  const zones = Array.from({ length: 5 }, (_, i) => [
    R() * W,
    ((i + R.r(0.1, 0.9)) / 5) * H,
    R.r(0.05, 0.14),
    R.r(0.1, 0.25),
  ]);
  const spot = () => {
    if (R() < 0.7) {
      const z = zones[(R() * zones.length) | 0];
      return [z[0] + R.g() * z[3], z[1] + R.g() * z[2]];
    }
    return [R() * W, R() * H];
  };
  for (let i = 0; i < 26; i++) {
    const [x, y] = spot(),
      w = 0.028 + 0.06 * R() ** 1.6,
      h = 0.006 + 0.014 * R() * R() * (0.6 + w / 0.08);
    P.swarm(x, y, w, h, Math.round(w * h * 25000) + 6, R.r(0.4, 0.85), 0, R.g() * 0.04, 0.002 + h * 0.07);
  }
  for (let i = 0; i < 70; i++) {
    const [x, y] = spot();
    P.mark(
      x,
      y,
      0.015 + 0.05 * R() ** 1.5,
      0.004 + 0.012 * R() ** 1.5,
      (R() * 3) | 0,
      R.r(0.25, 0.55),
      R.g() * 0.05,
      0,
      P.D,
      true,
    );
  }
  for (let i = 0; i < 44; i++) {
    const [x, y] = spot();
    P.mark(
      x,
      y,
      0.02 + 0.055 * R() ** 1.5,
      0.0035 + 0.007 * R() ** 1.5,
      R() < 0.5 ? 0 : 2,
      R.r(0.8, 1.4),
      R.g() * 0.04,
    );
  }
  for (let i = 0; i < 18; i++) {
    const [x, y] = spot(),
      w = 0.016 + 0.034 * R() ** 1.4,
      h = clamp(w * R.r(0.45, 0.7), 0.01, 0.028),
      tilt = R.g() * 0.1,
      val = R.r(1.0, 1.4);
    if (R() < 0.5) P.core(x, y, w * 1.1, h * 0.7, val * 0.9, 0, tilt);
    else P.mark(x, y, w * 1.15, h * 0.7, 0, val, tilt);
    if (R() < 0.4) P.mark(x + R.g() * w * 0.8, y + R.g() * h * 0.8, w * R.r(0.8, 1.5), h * 0.3, 0, val * 0.7, tilt);
    P.swarm(x, y, w * 1.6, h, Math.round(w * 400), val * 0.7, 0, tilt, 0.0018);
  }
  const b0 = R() * W;
  for (let i = 0; i < 4; i++)
    P.brow(
      b0 + (i * 0.38 + R.r(-0.05, 0.05)) * W,
      ((i + R.r(0.1, 0.9)) / 4) * H,
      [0.055, 0.04, 0.048, 0.04][i],
      R.r(0.8, 1.05),
    );
  const dark = [0.045, 0.04, 0.037],
    hmap = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const d = sat(P.D[k] * 1.15);
    if (d > 0) {
      C.paint(k, dark, d, 0.7 + 0.9 * gr2[k]);
      C.h[k] += d * ((gr2[k] - 0.5) * 0.003 - 0.0008);
      C.r[k] = mix(C.r[k], 0.92, d);
    }
    hmap[k] = 0.55 + (streak[k] - 0.5) * 0.3 + (gr[k] - 0.5) * 0.3 - d * 0.25;
  }
  return pack(C, {
    aoR1: 0.002,
    aoR2: 0.01,
    aoS: 0.003,
    gain: 1.2,
    bake: 0.2,
    aoDeep: 0.05,
    mean: [0.5, 0.48, 0.44],
    meanK: 0.7,
    pre: 1.02,
    hmap,
  });
}

export function birchLow(size) {
  const C = new Canvas(size, 0.6, 1505, 1.5),
    R = C.R,
    N = size * size,
    W = C.m,
    H = C.my;
  const F = furrows(C, {
    cols: 14,
    len: [0.08, 0.2],
    wander: 1.0,
    sway: 1.2,
    waveLen: 0.3,
    zig: 0.55,
    zigLen: 0.22,
    cross: 0.5,
    skew: 1.2,
    fork: 0.4,
    closed: 0.4,
    part: 0.3,
    round: 1.0,
    minGap: 0.1,
    fade: 0.6,
    jag: 0.3,
    even: 0.7,
    merge: 0.6,
    mergeLen: 0.4,
    wx: warpM(C, 20, 10, 55, 0.025),
    wy: warpM(C, 30, 30, 56, 0.02),
  });
  const F2 = furrows(C, {
    cols: 40,
    len: [0.02, 0.06],
    wander: 1,
    sway: 1,
    waveLen: 0.12,
    cross: 0.7,
    skew: 0.8,
    fork: 0.2,
    closed: 0.3,
    round: 0.6,
    jag: 0.3,
    wx: warpM(C, 60, 30, 61, 0.006),
  });
  const grit = C.fbm(260, 80, 58, 2),
    grit2 = C.fbm(300, 260, 59, 2),
    chip = C.fbm(70, 36, 63, 3, mid(C)),
    cover = C.fbm(5, 4, 57, 3, lo(C)),
    wv = C.fbm(8, 8, 64, 2, lo(C));
  const gr = C.fbm(24, 80, 65, 3, mid(C)),
    streak = C.fbm(10, 300, 66, 2);
  const black = [0.028, 0.025, 0.022],
    char = [0.075, 0.066, 0.058],
    ash = [0.17, 0.155, 0.14];
  const skin = new Float32Array(N),
    ridge = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const t1 = hash(F.id[k], 1, 7),
      t3 = hash(F.id[k], 3, 7),
      sub = hash(F2.id[k], 7, 3);
    const w = 0.6 + 0.8 * wv[k],
      e = F.dist[k] + (chip[k] - 0.5) * 0.012 + (grit[k] - 0.5) * 0.004;
    const wall = sat((e - 0.0015 * w) / (0.014 * w)),
      top = ss(0.55, 1, wall);
    const q = wall * 4 + (chip[k] - 0.5) * 1.5,
      prof = mix(wall, sat((Math.floor(q) + ss(0.4, 1, q - Math.floor(q))) / 4), 0.5);
    const blk = ss(0, 0.004, F2.dist[k] + (grit[k] - 0.5) * 0.003);
    C.h[k] =
      0.022 * (0.75 + 0.35 * t1) * prof +
      top * 0.005 * blk * (0.4 + sub) +
      (grit[k] - 0.5) * 0.006 * (0.4 + 0.6 * top) +
      (grit2[k] - 0.5) * 0.0015;
    let c = mixc(black, char, sat(wall * 1.1));
    c = mixc(c, ash, top * blk * sat(sub * 0.8 + (grit[k] - 0.5)) * 0.8);
    const g = 0.65 + 0.7 * grit2[k];
    C.set(k, c[0] * g, c[1] * g, c[2] * g);
    C.r[k] = 0.93;
    C.mask[k] = top;
    ridge[k] = wall;
    const keep = t3 * 0.5 + cover[k] * 0.9 - 0.86 + (gr[k] - 0.5) * 0.5 + (chip[k] - 0.5) * 0.3 - (1 - top) * 0.8;
    const a = ss(0, 0.03, keep);
    if (a > 0) {
      const grime = (0.2 + 0.16 * ss(0, 0.15, keep)) * (0.85 + 0.3 * streak[k]);
      C.paint(k, [grime, grime * 0.95, grime * 0.88], a);
      C.h[k] = mix(C.h[k], 0.022 * (0.75 + 0.35 * t1) + 0.004, a * 0.8);
      C.r[k] = mix(C.r[k], 0.65, a);
      C.mask[k] *= 1 - a;
      skin[k] = a;
    }
  }
  const clip = (k) => C.mask[k];
  for (let i = 0; i < 1200; i++) {
    const cx = R() * W,
      cy = R() * H,
      k = C.at(cx, cy);
    if (C.mask[k] < 0.8) continue;
    const rx = R.r(0.003, 0.008);
    flake(C, {
      cx,
      cy,
      rx,
      ry: rx * R.r(1.5, 3.2),
      rot: R.r(-0.3, 0.3),
      thick: R.r(0.001, 0.0025),
      lift: 0.0015,
      liftDir: R() * 6.28,
      col: scalec(mixc(char, ash, R() * 0.7), R.r(0.6, 1.2)),
      rough: 0.93,
      irr: 0.35,
      jag: 0.15,
      sq: 3,
      clip,
      grain: grit2,
      shadow: 0.4,
      follow: 0.5,
    });
  }
  const P = painter(C, gr, grit2),
    U = P.D;
  for (let i = 0; i < 240; i++)
    P.mark(
      R() * W,
      R() * H,
      0.02 + 0.06 * R() ** 1.3,
      0.006 + 0.022 * R() ** 1.5,
      (R() * 3) | 0,
      0.4 + 0.8 * R(),
      R.g() * 0.08,
      R() < 0.15 ? 0.5 : 0,
      U,
      false,
    );
  for (let i = 0; i < 4; i++) P.brow(R() * W, R() * H, R.r(0.05, 0.09), 1.3, U);
  const patch = equalise(C.fbm(8, 4, 67, 3, mid(C))),
    ord = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const split = (1 - ss(0, 0.5, ridge[k])) * ss(0.45, 0.6, cover[k]);
    ord[k] =
      patch[k] * 0.8 +
      hash(F.id[k], 11, 2) * 0.25 -
      sat(U[k]) * 0.7 -
      split * 0.35 +
      skin[k] * 0.4 +
      (chip[k] - 0.5) * 0.25;
  }
  const hm = equalise(ord);
  for (let k = 0; k < N; k++) hm[k] = mix(hm[k], ss(0.2, 0.8, hm[k]), 0.6);
  return pack(C, { aoR1: 0.004, aoR2: 0.02, aoS: 0.012, bake: 0.3, mean: [0.069, 0.06, 0.052], meanK: 0.7, hmap: hm });
}
