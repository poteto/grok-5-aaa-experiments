import {
  Canvas,
  pfbm,
  pnoise1,
  cells,
  flake,
  lenticel,
  outline,
  pack,
  mixc,
  scalec,
  srgb,
  hash,
  sat,
  mix,
  ss,
} from './bark-core.js';
import { furrows, equalise, lamellae } from './bark-furrow.js';
import { birch, birchLow } from './bark-birch.js';

export const BARKS = ['pine_low', 'pine_high', 'spruce', 'birch', 'birch_low', 'rowan', 'alder', 'dead'];

const MAP = {
  pine: { low: 'pine_low', high: 'pine_high', split: 0.45, blend: 0.2 },
  spruce: { low: 'spruce', high: 'spruce', split: 0.5, blend: 0.1 },
  birch: { low: 'birch_low', high: 'birch', split: 0.08, blend: 0.05 },
  rowan: { low: 'rowan', high: 'rowan', split: 0.5, blend: 0.1 },
  alder: { low: 'alder', high: 'alder', split: 0.5, blend: 0.1 },
  dead: { low: 'dead', high: 'dead', split: 0.5, blend: 0.1 },
};
export function barkFor(species) {
  return { ...(MAP[species] || MAP.alder) };
}

const lo = (C) => Math.min(C.n, 128);
const mid = (C) => Math.min(C.n, 256);

function lichen(C, count, rmin, rmax, col, o = {}) {
  const R = C.R,
    g = o.grain,
    where = o.where;
  for (let i = 0; i < count; i++) {
    const [cx, cy] = o.at ? o.at() : [R() * C.m, R() * C.my],
      r = mix(rmin, rmax, R() * R());
    if (where && R() > where(C.at(cx, cy))) continue;
    const sh = outline(R, 0.35, 11, 0.18),
      a0 = (o.alpha ?? 0.7) * R.r(0.6, 1),
      tone = R.r(0.85, 1.12);
    C.stamp(cx, cy, r * 1.6, r * 1.6, (k, dx, dy) => {
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d > 1.6) return;
      const e = sh(Math.atan2(dy, dx)),
        gr = g ? g[k] : 0.5;
      const t = e - d + (gr - 0.5) * 1.6;
      if (t <= 0) return;
      let a = ss(0, 0.25, t) * a0 * (0.55 + 0.45 * ss(0.35, 0.6, gr));
      if (o.clip) a *= o.clip(k);
      const rim = 1 - ss(0.05, 0.4, t);
      C.paint(k, col, a, tone * (0.8 + 0.35 * gr + rim * 0.15));
      C.h[k] += (o.thick ?? 0.0006) * a * (0.5 + gr);
      C.r[k] = mix(C.r[k], 0.95, a);
    });
  }
}

function grainField(C, nx, ny, seed) {
  return C.field(pfbm(nx, ny, seed, 3), C.n);
}

function plates(C, F, o) {
  const N = C.n * C.n,
    { id, dist, lx, ly } = F;
  for (let k = 0; k < N; k++) {
    const p = id[k],
      t1 = hash(p, 1, C.seed),
      t2 = hash(p, 2, C.seed),
      t3 = hash(p, 3, C.seed);
    const w = o.chip[k] - 0.5;
    const e = dist[k] + w * o.chipA + (o.fine[k] - 0.5) * o.chipA * 0.3;
    const wv = o.wv ? 0.6 + 0.8 * o.wv[k] : 1;
    const wall = sat((e - o.gap * wv) / (o.wall * wv));
    let prof = wall;
    if (o.layers) {
      const q = wall * o.layers + w * 1.2 + t1,
        fl = Math.floor(q);
      prof = mix(wall, sat((fl + ss(0.5, 1, q - fl) - w * 1.2 - t1) / o.layers), o.step ?? 0.6);
    } else prof = wall * wall * (3 - 2 * wall);
    const top = ss(o.topA ?? 0.7, 1, wall);
    const tilt = ((t2 - 0.5) * lx[k] + (t3 - 0.5) * ly[k] * 0.4) * (o.tilt ?? 0.1);
    C.h[k] =
      o.depth * (0.75 + 0.35 * t1) * prof +
      tilt * top +
      (o.fine[k] - 0.5) * o.relief * (0.4 + 0.6 * top) +
      (o.extra ? o.extra(k, top) : 0);
    C.mask[k] = top;
    o.color(k, wall, top, t1, t2, t3, prof);
  }
}

const warpM = (C, per, pery, seed, amp, oct = 3) => {
  const f = C.fbm(per, pery, seed, oct, mid(C));
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - 0.5) * amp;
  return f;
};

function pineLow(size) {
  const C = new Canvas(size, 0.6, 1101, 2),
    R = C.R,
    N = size * size;
  const F = furrows(C, {
    cols: 11,
    len: [0.07, 0.24],
    wander: 1.2,
    sway: 1.4,
    waveLen: 0.35,
    cross: 0.75,
    skew: 0.9,
    fork: 0.4,
    closed: 0.15,
    part: 0.3,
    round: 1.5,
    minGap: 0.4,
    fade: 0.7,
    jag: 0.18,
    merge: 0.9,
    mergeLen: 0.4,
    wx: warpM(C, 24, 12, 3, 0.016),
    wy: warpM(C, 20, 20, 4, 0.03),
  });
  const fine = C.fbm(240, 80, 6, 2),
    broad = C.fbm(4, 3, 7, 3, lo(C)),
    chip = C.fbm(70, 36, 8, 3, mid(C)),
    wv = C.fbm(10, 8, 9, 2, lo(C));
  const lam = lamellae(C, {
    per: 40,
    pery: 16,
    layers: 5,
    cover: 0.35,
    step: 0.09,
    rim: 0.05,
    seed: 15,
    res: Math.min(size, 384),
  });
  const grey = srgb(112, 106, 104),
    brown = srgb(104, 88, 82),
    rust = srgb(112, 84, 72),
    dark = srgb(84, 70, 64),
    deep = srgb(66, 56, 52);
  plates(C, F, {
    depth: 0.014,
    gap: 0.0005,
    wall: 0.012,
    wv,
    layers: 4,
    step: 0.4,
    chip,
    chipA: 0.014,
    fine,
    relief: 0.003,
    tilt: 0.12,
    topA: 0.5,
    extra: (k, top) => top * (0.0022 * lam.lev[k] + 0.005 * Math.sin(F.u[k] * 3.14)),
    color: (k, wall, top, t1, t2, t3, prof) => {
      const lv = lam.lev[k] / 5;
      let topc = mixc(brown, grey, sat(t2 * 0.45 + (broad[k] - 0.5) * 1.2 + lv * 0.8 - 0.1));
      topc = mixc(topc, rust, (1 - ss(0.05, 0.4, lv)) * (0.25 + 0.4 * t3));
      const lm = 0.5 + 0.5 * Math.sin(prof * 37);
      const wallc = mixc(dark, rust, sat(wall * 1.3) * (0.85 + 0.15 * lm) * (0.5 + 0.5 * t3));
      const c = mixc(mixc(deep, wallc, ss(0.0, 0.3, wall)), topc, top);
      const g = (0.8 + 0.4 * fine[k]) * (0.78 + 0.4 * lv) * (0.85 + 0.3 * t1) * (1 - 0.2 * top * (1 - lam.edge[k]));
      C.set(k, c[0] * g, c[1] * g, c[2] * g);
      C.r[k] = 0.84 + 0.1 * (1 - top) + (fine[k] - 0.5) * 0.1;
    },
  });
  const clip = (k) => C.mask[k];
  const count = 1400;
  for (let i = 0; i < count; i++) {
    const cx = R() * C.m,
      cy = R() * C.my,
      k = C.at(cx, cy);
    if (C.mask[k] < 0.9) continue;
    const layer = i / count;
    const rx = R.r(0.006, 0.016) * (1.2 - layer * 0.4),
      ry = rx * R.r(1.4, 2.8);
    const under = [C.c[k * 3], C.c[k * 3 + 1], C.c[k * 3 + 2]];
    const pick = R();
    let col = pick < 0.1 ? mixc(under, rust, 0.45) : pick < 0.55 ? mixc(under, grey, 0.5) : mixc(under, brown, 0.4);
    col = scalec(col, R.r(0.85, 1.15) * (0.95 + layer * 0.12));
    const pid = F.id[k];
    flake(C, {
      cx,
      cy,
      rx,
      ry,
      rot: R.r(-0.2, 0.2),
      thick: R.r(0.0006, 0.0014),
      lift: R.r(0.0005, 0.0018),
      liftDir: R() < 0.6 ? -1.57 + R.r(-0.8, 0.8) : R() * 6.28,
      col,
      edgeCol: mixc(col, rust, 0.3),
      edgeW: 0.12,
      rough: 0.86,
      sq: 3,
      irr: 0.3,
      jag: 0.12,
      lobes: 9,
      follow: 0.6,
      clip: (q) => (F.id[q] === pid ? C.mask[q] : 0),
      grain: fine,
      shadow: 0.3,
    });
  }
  lichen(C, 110, 0.005, 0.02, srgb(138, 146, 134), {
    grain: fine,
    clip,
    alpha: 0.6,
    where: (k) => ss(0.45, 0.65, broad[k]),
  });
  const patch = C.fbm(5, 3, 17, 3, lo(C)),
    ord = new Float32Array(N);
  for (let k = 0; k < N; k++)
    ord[k] = patch[k] * 1.2 + hash(F.id[k], 9, 4) * 0.35 + (chip[k] - 0.5) * 0.15 + (1 - C.mask[k]) * 0.08;
  return pack(C, {
    aoR1: 0.004,
    aoR2: 0.025,
    aoS: 0.012,
    bake: 0.2,
    mean: [0.13, 0.106, 0.094],
    meanK: 0.7,
    hmap: equalise(ord).map((v) => mix(v, ss(0.15, 0.85, v), 0.5)),
  });
}

function pineHigh(size) {
  const C = new Canvas(size, 0.6, 1202, 1.5),
    R = C.R,
    N = size * size,
    W = C.m,
    H = C.my;
  const broad = C.fbm(5, 5, 21, 4, lo(C)),
    band = C.fbm(6, 70, 22, 3, mid(C)),
    fine = C.fbm(120, 200, 23, 2),
    vert = C.fbm(60, 8, 24, 2, mid(C));
  const salmon = srgb(186, 124, 92),
    orange = srgb(172, 106, 72),
    pale = srgb(200, 152, 120),
    old = srgb(146, 108, 88),
    greyish = srgb(136, 120, 110);
  const lam = lamellae(C, {
    per: 28,
    pery: 18,
    layers: 4,
    cover: 0.3,
    step: 0.14,
    rim: 0.025,
    seed: 26,
    res: Math.min(size, 384),
  });
  for (let k = 0; k < N; k++) {
    const lv = lam.lev[k] / 4;
    let c = mixc(mixc(orange, pale, 0.35), mixc(salmon, old, ss(0.35, 0.7, broad[k])), ss(0, 0.8, lv));
    c = mixc(c, greyish, ss(0.7, 1, lv) * ss(0.45, 0.65, broad[k]) * 0.5);
    c = mixc(c, pale, ss(0.55, 0.8, band[k]) * 0.3);
    const g = (0.9 + 0.14 * fine[k] + 0.12 * (vert[k] - 0.5)) * (0.85 + 0.15 * lam.edge[k]);
    C.set(k, c[0] * g, c[1] * g, c[2] * g);
    C.h[k] = (broad[k] - 0.5) * 0.002 + (band[k] - 0.5) * 0.0003 + (fine[k] - 0.5) * 0.00015 + lam.lev[k] * 0.0004;
    C.r[k] = 0.52 + lv * 0.15 + (fine[k] - 0.5) * 0.15;
  }
  const clus = C.fbm(8, 7, 25, 3, lo(C));
  const count = 1300;
  for (let i = 0; i < count; i++) {
    const cx = R() * W,
      cy = R() * H,
      k = C.at(cx, cy),
      layer = i / count;
    if (R() > 0.3 + ss(0.35, 0.65, clus[k]) * 0.8) continue;
    const rx = R.r(0.006, 0.02) * (1.25 - 0.5 * layer),
      ry = rx * R.r(1.1, 2.4);
    const age = sat(layer * 0.9 + R.r(-0.3, 0.3));
    let col = mixc(mixc(orange, salmon, R()), old, age * 0.8);
    if (R() < 0.12 * (0.5 + layer)) col = mixc(col, greyish, 0.6);
    col = scalec(col, R.r(0.9, 1.08));
    flake(C, {
      cx,
      cy,
      rx,
      ry,
      rot: R.r(-0.4, 0.4),
      thick: R.r(0.0003, 0.0006),
      lift: R.r(0.0006, 0.0018),
      liftDir: R() * 6.28,
      col,
      edgeCol: mixc(col, pale, 0.4),
      edgeW: 0.12,
      rough: 0.62 + age * 0.15,
      irr: 0.35,
      jag: 0.14,
      lobes: 9,
      sq: 3,
      follow: 0.5,
      grain: fine,
      shadow: 0.3,
    });
  }
  for (let i = 0; i < 26; i++)
    vcheck(C, R() * W, R() * H, R.r(0.04, 0.14), R.r(0.0008, 0.002), 0.0012, srgb(110, 62, 42), 0.7);
  return pack(C, {
    aoR1: 0.002,
    aoR2: 0.01,
    aoS: 0.0025,
    gain: 1.3,
    bake: 0.3,
    aoDeep: 0.1,
    mean: [0.33, 0.165, 0.095],
    meanK: 0.8,
  });
}

function vcheck(C, cx, cy, len, w, depth, col, alpha = 1, wob = 0.004) {
  const nz = pnoise1(8, Math.floor(C.R() * 1e5)),
    hl = len / 2,
    aa = C.px;
  C.stamp(cx, cy, w * 2 + wob * 1.5 + aa * 2, hl, (k, dx, dy) => {
    const t = dy / hl;
    if (Math.abs(t) >= 1) return;
    const prof = Math.pow(1 - t * t, 0.7),
      x = dx - (nz(t * 0.5 + 0.5) - 0.5) * wob * 2;
    const hw = Math.max(w * prof, aa * 0.4),
      d = Math.abs(x) / hw;
    if (d > 2) return;
    const a = sat(1 - d);
    C.h[k] -= depth * prof * Math.max(0, 1 - d * 0.7);
    C.paint(k, col, sat(a * 1.5) * alpha * Math.min(1, (w * prof) / (aa * 0.5) + 0.2));
  });
}

function spruce(size) {
  const C = new Canvas(size, 0.6, 1303),
    R = C.R,
    n = size;
  const broad = C.field(pfbm(3, 3, 31, 4), lo(C)),
    fine = grainField(C, 120, 90, 32),
    warp = C.field(pfbm(20, 14, 33, 3), mid(C)),
    clus = C.field(pfbm(6, 4, 35, 3), lo(C));
  const under = srgb(112, 76, 60),
    grey = srgb(112, 100, 92),
    brown = srgb(104, 82, 70),
    red = srgb(128, 90, 72);
  const cl = cells(26, 20, 34, 0.9, 1.3);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        w = (warp[k] - 0.5) * 0.02;
      const c = cl((i + 0.5) / n + w, (j + 0.5) / n + w);
      const e = ss(0.0, 0.12, c.edge),
        t = hash(c.id, 1, 3);
      C.h[k] = e * (0.002 + 0.0015 * t - 0.0012 * c.dy) + (fine[k] - 0.5) * 0.0005 + (broad[k] - 0.5) * 0.003;
      const col = mixc(scalec(under, 0.6), mixc(brown, grey, sat(t * 0.7 + broad[k] - 0.4)), e);
      const g = 0.85 + 0.3 * fine[k];
      C.set(k, col[0] * g, col[1] * g, col[2] * g);
      C.r[k] = 0.85;
    }
  const count = 2800,
    S = [];
  for (let i = 0; i < count; i++) S.push([R() * C.m, R() * C.m]);
  S.sort((a, b) => a[1] - b[1]);
  S.forEach(([cx, cy], i) => {
    const k = C.at(cx, cy),
      big = ss(0.35, 0.65, clus[k]);
    const rx = R.r(0.006, 0.014) * (0.8 + 0.5 * big),
      ry = rx * R.r(0.9, 1.4);
    let col = mixc(brown, grey, sat(R() * 0.8 + (broad[k] - 0.5) * 1.5 + 0.1));
    if (R() < 0.2) col = mixc(col, red, 0.7);
    col = scalec(col, R.r(0.85, 1.12));
    flake(C, {
      cx,
      cy,
      rx,
      ry,
      rot: R.r(-0.4, 0.4),
      thick: R.r(0.0005, 0.001),
      lift: R.r(0.0008, 0.002),
      liftDir: -1.57 + R.r(-0.7, 0.7),
      dome: 0.0005,
      base: 0.002,
      col,
      edgeCol: scalec(mixc(col, grey, 0.5), 1.15),
      edgeW: 0.15,
      rough: 0.85,
      irr: 0.2,
      jag: 0.07,
      lobes: 8,
      follow: 0.6,
      grain: fine,
      shadow: 0.4,
    });
  });
  for (let i = 0; i < 5; i++) {
    const cx = R() * C.m,
      cy = R() * C.m,
      L = R.i(4, 9);
    for (let q = 0; q < L; q++) {
      const s = 1 - (q / L) * 0.6;
      flake(C, {
        cx: cx + R.r(-0.002, 0.002),
        cy: cy - q * 0.006,
        rx: 0.003 * s,
        ry: 0.006,
        thick: 0.0008,
        dome: 0.001,
        col: srgb(176, 150, 108),
        rough: 0.4,
        irr: 0.2,
        shadow: 0.1,
      });
    }
  }
  lichen(C, 30, 0.005, 0.025, srgb(140, 148, 128), { grain: fine, alpha: 0.6, where: (k) => ss(0.4, 0.6, broad[k]) });
  return pack(C, { aoR1: 0.003, aoR2: 0.015, aoS: 0.004, bake: 0.3, mean: [0.158, 0.112, 0.08], meanK: 0.6 });
}

function scar(C, cx, cy, w, hgt, col, grain, rough = 1, droop = 0) {
  const R = C.R,
    s = Math.floor(R() * 1e5),
    a1 = pnoise1(7, s),
    a2 = pnoise1(7, s + 1),
    a3 = pnoise1(40, s + 2),
    a4 = pnoise1(23, s + 3);
  const skew = R.r(0.7, 1.4);
  C.stamp(cx, cy, w * 1.05, hgt * 2.2 + w * droop, (k, dx, dy) => {
    const t = dx / w;
    if (Math.abs(t) >= 1) return;
    const u = t * 0.5 + 0.5,
      env = Math.pow(1 - Math.abs(t), skew);
    const y = dy - droop * Math.abs(dx) - (a4(u) - 0.5) * hgt * 0.5;
    const up = hgt * env * (0.3 + 1.1 * a1(u)) * (0.7 + 0.6 * a3(u)),
      dn = hgt * env * (0.4 + 1.5 * a2(u)) * (0.6 + 0.8 * a3(u * 0.7 + 0.3));
    const lim = y < 0 ? up : dn,
      g = grain[k];
    const d = (lim - Math.abs(y)) / Math.max(hgt, 1e-4) + (g - 0.5) * 0.8;
    if (d <= 0) return;
    const a = ss(0, 0.15, d) * (0.75 + 0.25 * ss(0.3, 0.6, g));
    C.paint(k, col, a, 0.6 + 1.0 * g);
    C.h[k] += a * rough * ((g - 0.45) * 0.004 - 0.0015 * ss(0.2, 0.8, d));
    C.r[k] = mix(C.r[k], 0.92, a);
  });
}

function rowan(size) {
  const C = new Canvas(size, 0.6, 1606, 1.5),
    R = C.R,
    N = size * size,
    W = C.m,
    H = C.my;
  const broad = C.fbm(6, 6, 70, 4, lo(C)),
    band = C.fbm(7, 70, 71, 3, mid(C));
  const vert = C.fbm(90, 7, 72, 3, mid(C)),
    fine = C.fbm(220, 300, 73, 2),
    grit = C.fbm(300, 300, 74, 2),
    run = C.fbm(14, 2, 75, 3, mid(C));
  const a = srgb(122, 114, 106),
    b = srgb(102, 92, 84),
    c2 = srgb(140, 136, 130),
    olive = srgb(108, 104, 84);
  for (let k = 0; k < N; k++) {
    let c = mixc(b, a, ss(0.3, 0.7, broad[k]));
    c = mixc(c, c2, ss(0.5, 0.75, band[k] * 0.6 + vert[k] * 0.4) * 0.7);
    const wet = ss(0.52, 0.7, run[k] + (vert[k] - 0.5) * 0.3);
    c = mixc(c, olive, wet * 0.6);
    const g = (0.9 + 0.2 * fine[k]) * (1 - 0.15 * wet);
    C.set(k, c[0] * g, c[1] * g, c[2] * g);
    C.h[k] = (broad[k] - 0.5) * 0.0015 + (vert[k] - 0.5) * 0.0006 + (fine[k] - 0.5) * 0.00012;
    C.r[k] = 0.45 + (band[k] - 0.5) * 0.2 + wet * 0.2;
  }
  const pale = srgb(164, 150, 130),
    dk = srgb(78, 68, 60);
  for (let i = 0; i < 2200; i++) {
    const x = R() * W,
      y = R() * H;
    if (R() > 0.4 + ss(0.35, 0.65, band[C.at(x, y)])) continue;
    const len = R.r(0.004, 0.013) * (R() < 0.1 ? 1.8 : 1);
    lenticel(C, x, y, len, R.r(0.0012, 0.0022), R() < 0.7 ? pale : dk, {
      depth: 0.0005,
      alpha: R.r(0.5, 0.9),
      rough: 0.8,
      tilt: R.r(-0.05, 0.05),
      pw: 0.5,
    });
  }
  for (let i = 0; i < 24; i++) vcheck(C, R() * W, R() * H, R.r(0.03, 0.12), 0.0013, 0.0008, srgb(70, 62, 56), 0.6);
  for (let i = 0; i < 4; i++)
    scar(C, R() * W, R() * H, R.r(0.015, 0.025), R.r(0.006, 0.01), srgb(84, 76, 70), grit, 0.5, -0.15);
  for (let i = 0; i < 7; i++) {
    const cx = R() * W,
      cy = R() * H,
      sp = R.r(0.03, 0.08),
      col = R() < 0.75 ? srgb(150, 156, 142) : srgb(166, 164, 150);
    lichen(C, 14, 0.006, 0.035, col, { grain: grit, alpha: 0.45, at: () => [cx + R.g() * sp, cy + R.g() * sp * 1.4] });
  }
  lichen(C, 25, 0.005, 0.015, srgb(150, 156, 142), { grain: grit, alpha: 0.45 });
  lichen(C, 16, 0.003, 0.01, srgb(160, 140, 80), { grain: grit, alpha: 0.5 });
  return pack(C, {
    aoR1: 0.002,
    aoR2: 0.01,
    aoS: 0.002,
    gain: 1.3,
    bake: 0.2,
    aoDeep: 0.05,
    mean: [0.186, 0.162, 0.13],
    meanK: 0.6,
    pre: 1.02,
  });
}

function alder(size) {
  const C = new Canvas(size, 0.6, 1707, 1.5),
    R = C.R;
  const F = furrows(C, {
    cols: 15,
    len: [0.03, 0.12],
    wander: 1.3,
    sway: 1.8,
    waveLen: 0.25,
    cross: 0.7,
    skew: 0.8,
    fork: 0.4,
    closed: 0.3,
    round: 1.2,
    minGap: 0.35,
    jag: 0.25,
    fade: 1.0,
    part: 0.4,
    merge: 0.7,
    mergeLen: 0.3,
    even: 0.4,
    wx: warpM(C, 30, 20, 83, 0.012),
    wy: warpM(C, 30, 30, 84, 0.014),
  });
  const fine = C.fbm(280, 200, 81, 2),
    broad = C.fbm(5, 4, 82, 4, lo(C)),
    chip = C.fbm(100, 70, 80, 3, mid(C)),
    wv = C.fbm(10, 8, 85, 2, lo(C));
  const rough = C.fbm(6, 5, 86, 3, lo(C));
  for (let k = 0; k < F.dist.length; k++) F.dist[k] *= 0.7 + 1.3 * ss(0.45, 0.7, rough[k]);
  const top1 = srgb(96, 88, 80),
    top2 = srgb(80, 72, 65),
    top3 = srgb(112, 106, 98),
    fis = srgb(54, 45, 39);
  plates(C, F, {
    depth: 0.008,
    gap: 0.0008,
    wall: 0.007,
    wv,
    layers: 3,
    step: 0.4,
    chip,
    chipA: 0.005,
    fine,
    relief: 0.0012,
    tilt: 0.1,
    topA: 0.5,
    color: (k, wall, top, t1, t2, t3) => {
      let c = mixc(top2, top1, t2 * 0.8);
      c = mixc(c, top3, ss(0.45, 0.7, broad[k] + (t3 - 0.5) * 0.2) * 0.8);
      c = mixc(fis, c, ss(0.0, 0.75, wall));
      const g = 0.82 + 0.36 * fine[k];
      C.set(k, c[0] * g, c[1] * g, c[2] * g);
      C.r[k] = 0.8 + 0.15 * (1 - top);
    },
  });
  const clip = (k) => C.mask[k];
  for (let i = 0; i < 1600; i++) {
    const cx = R() * C.m,
      cy = R() * C.my,
      k = C.at(cx, cy);
    if (C.mask[k] < 0.9) continue;
    const rx = R.r(0.004, 0.011),
      col = scalec(mixc(top2, top3, R()), R.r(0.85, 1.12));
    flake(C, {
      cx,
      cy,
      rx,
      ry: rx * R.r(1, 2),
      thick: 0.0007,
      lift: 0.001,
      liftDir: R() * 6.28,
      col,
      rough: 0.85,
      sq: 3,
      irr: 0.3,
      jag: 0.12,
      clip,
      grain: fine,
      shadow: 0.25,
      follow: 0.4,
    });
  }
  lichen(C, 40, 0.006, 0.03, srgb(128, 134, 120), {
    grain: fine,
    alpha: 0.45,
    clip: (k) => 0.3 + 0.7 * C.mask[k],
    where: (k) => ss(0.4, 0.6, broad[k]),
  });
  lichen(C, 20, 0.01, 0.04, srgb(80, 88, 54), {
    grain: fine,
    alpha: 0.5,
    thick: 0.002,
    where: (k) => ss(0.55, 0.4, broad[k]),
  });
  return pack(C, { aoR1: 0.003, aoR2: 0.015, aoS: 0.006, bake: 0.25, mean: [0.094, 0.08, 0.066], meanK: 0.8 });
}

function dead(size) {
  const C = new Canvas(size, 0.6, 1808, 2),
    R = C.R,
    n = size,
    W = C.m,
    H = C.my;
  const warp = pfbm(3, 4, 90, 3),
    broad = pfbm(6, 4, 91, 4),
    fib = pfbm(200, 10, 92, 2),
    fib2 = pfbm(60, 6, 93, 2),
    fine = C.fbm(250, 150, 94, 2);
  const knots = Array.from({ length: 4 }, (_, i) => ({
    x: (i * 0.37 + R() * 0.2) % 1,
    y: (i + R.r(0.2, 0.8)) / 4,
    r: R.r(0.012, 0.03),
  }));
  const silver = srgb(154, 150, 143),
    grey = srgb(114, 109, 102),
    warm = srgb(128, 112, 96),
    knot = srgb(92, 80, 70);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        u = (i + 0.5) / n,
        v = (j + 0.5) / n;
      let X = u,
        kn = 0,
        ring = 0;
      for (const q of knots) {
        let dx = u - q.x,
          dy = v - q.y;
        dx -= Math.round(dx);
        dy -= Math.round(dy);
        dx *= W;
        dy *= H * 0.6;
        const d = Math.hypot(dx, dy) / q.r;
        if (d < 6) {
          X -= ((dx / (Math.abs(dx) + q.r)) * q.r * 1.3 * Math.exp(-d * 0.6)) / W;
          const dd = d + (fine[k] - 0.5) * 0.3;
          kn = Math.max(kn, 1 - ss(0.6, 1.05, dd));
          ring = Math.max(ring, Math.exp(-((dd - 1.05) ** 2) * 20) * 0.5);
        }
      }
      X += (warp(u, v) - 0.5) * 0.06;
      const f1 = fib(X, v),
        f2 = fib2(X, v),
        b = broad(X, v),
        ridge = 1 - Math.abs(f2 * 2 - 1);
      let c = mixc(grey, silver, ss(0.3, 0.7, b + (f2 - 0.5) * 0.6));
      c = mixc(c, warm, ss(0.55, 0.75, 1 - b) * 0.6);
      c = mixc(c, knot, kn * 0.55);
      const g = (0.78 + 0.3 * f1 + 0.12 * ridge) * (1 - 0.4 * ring);
      C.set(k, c[0] * g, c[1] * g, c[2] * g);
      C.h[k] = (f1 - 0.5) * 0.0012 + ridge * 0.0025 + (b - 0.5) * 0.003 - ring * 0.003 + kn * 0.002;
      C.r[k] = 0.8 + (f1 - 0.5) * 0.2 - kn * 0.15;
    }
  for (let i = 0; i < 60; i++) {
    const big = i < 10;
    vcheck(
      C,
      R() * W,
      R() * H,
      big ? R.r(0.25, 0.6) : R.r(0.05, 0.22),
      big ? R.r(0.0025, 0.005) : R.r(0.0008, 0.0018),
      big ? 0.008 : 0.002,
      srgb(50, 44, 40),
      0.9,
      0.004,
    );
  }
  const bc = srgb(90, 76, 62);
  for (let i = 0; i < 4; i++) {
    let x = R() * W,
      y = R() * H,
      a = R() * 6.28;
    for (let s = 0; s < 60; s++) {
      a += R.g() * 0.3;
      x += Math.cos(a) * 0.0015;
      y += Math.sin(a) * 0.0015;
      C.stamp(x, y, 0.0015, 0.002, (k, dx, dy) => {
        if (dx * dx + dy * dy < 3e-6) {
          C.h[k] = Math.min(C.h[k], -0.001);
          C.paint(k, bc, 0.5);
        }
      });
    }
  }
  lichen(C, 30, 0.005, 0.02, srgb(150, 156, 130), { grain: fine, alpha: 0.5 });
  return pack(C, {
    aoR1: 0.002,
    aoR2: 0.012,
    aoS: 0.004,
    bake: 0.3,
    aoDeep: 0.1,
    mean: [0.25, 0.235, 0.215],
    meanK: 0.7,
  });
}

const GEN = { pine_low: pineLow, pine_high: pineHigh, spruce, birch, birch_low: birchLow, rowan, alder, dead };
export function barkTile(name, size = 512) {
  const g = GEN[name];
  if (!g) throw new Error('unknown bark ' + name);
  return g(size);
}
