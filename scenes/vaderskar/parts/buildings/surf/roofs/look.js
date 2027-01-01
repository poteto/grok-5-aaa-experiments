const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function hu(x) {
  let v = x >>> 0;
  v ^= v >>> 16;
  v = Math.imul(v, 0x7feb352d);
  v ^= v >>> 15;
  v = Math.imul(v, 0x846ca68b);
  v ^= v >>> 16;
  return v >>> 0;
}
const rnd = (i, j, s, k) =>
  hu(Math.imul(i + 101, 0x9e3779b1) ^ Math.imul(j + 57, 0x85ebca77) ^ Math.imul(s + k * 7919, 0x27d4eb2f)) / 4294967296;
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = rnd(i, j, s, 990),
    b = rnd(i + 1, j, s, 990),
    c = rnd(i, j + 1, s, 990),
    d = rnd(i + 1, j + 1, s, 990);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const wxOf = (o) => {
  const w = o && o.wx != null ? +o.wx : 1;
  return w > 0 ? Math.min(w, 2) : 0;
};

const SKIN = {
  crust: [[1.1, 1.0, 0.84], 0.42, 0.66],
  dark: [[1.07, 1.0, 0.86], 0.45, 0.56],
  green: [[1.06, 1.02, 0.78], 0.45, 0.68],
  damp: [[1.06, 1.01, 0.82], 0.55, 0.64],
  pale: [[1.05, 1.01, 0.88], 0.3, 1.4],
  moss: [[1.05, 1.03, 0.74], 0.45, 0.62],
  batch: [[1.0, 1.0, 1.0], 0.95, 0.88],
};

const BASE = {
  skin: 'crust',
  cover: 0.35,
  floor: 0.12,
  shape: 'low',
  k: 1,
  joint: 0.9,
  pan: 0.8,
  reach: 1,
  runs: 0.8,
  runK: 1,
  loose: 0.05,
  slips: 0.8,
  wander: 0.025,
  odd: 0.04,
  speck: 0.5,
  film: 0.4,
  lich: 0.6,
  repairs: 1,
  group: 1,
  rag: 0.35,
  clean: 1.15,
  fresh: 1,
  moss: 0,
  hold: 1,
};
const KINDS = {
  tidy: {
    skin: 'batch',
    cover: 0.22,
    shape: 'batch',
    k: 0.8,
    joint: 0.6,
    pan: 0.6,
    runs: 0.15,
    runK: 0.6,
    loose: 0.01,
    slips: 0,
    wander: 0.004,
    odd: 0,
    speck: 0.6,
    film: 0.6,
    lich: 0.5,
    repairs: 0,
    group: 0.5,
    rag: 0.1,
    clean: 1.05,
  },
  clean: {
    skin: 'crust',
    cover: 0.14,
    floor: 0.04,
    shape: 'low',
    k: 0.9,
    joint: 0.85,
    pan: 0.75,
    runs: 0.4,
    runK: 0.8,
    loose: 0.03,
    slips: 0.2,
    wander: 0.01,
    odd: 0.015,
    speck: 0.45,
    film: 0.35,
    lich: 0.4,
    repairs: 0,
    group: 0.7,
    clean: 1.1,
  },
  streaked: {
    skin: 'dark',
    cover: 0.24,
    floor: 0.08,
    shape: 'low',
    runs: 1.5,
    runK: 1.15,
    loose: 0.05,
    slips: 0.8,
    wander: 0.025,
  },
  low: { skin: 'green', cover: 0.36, shape: 'low', runs: 0.6, loose: 0.06, slips: 0.8, wander: 0.03, moss: 0.4 },
  side: { skin: 'crust', cover: 0.38, shape: 'side', runs: 0.7, loose: 0.06, slips: 1, wander: 0.03 },
  zoned: {
    skin: 'green',
    cover: 0.42,
    shape: 'zones',
    k: 1.1,
    runs: 0.5,
    loose: 0.04,
    slips: 0.5,
    wander: 0.02,
    clean: 1.2,
  },
  old: {
    skin: 'crust',
    cover: 0.5,
    floor: 0.2,
    shape: 'low',
    joint: 1.05,
    pan: 0.9,
    runs: 0.9,
    loose: 0.09,
    slips: 1.8,
    wander: 0.06,
    odd: 0.06,
    speck: 0.55,
    group: 1.3,
    moss: 0.3,
    clean: 1.2,
  },
  pale: {
    skin: 'pale',
    cover: 0.32,
    floor: 0.08,
    shape: 'zones',
    runs: 0.5,
    loose: 0.05,
    slips: 0.6,
    wander: 0.025,
    clean: 1.1,
  },
};

export const HOUSES = {
  'cottage-east': {
    kind: 'low',
    form: 2,
    shallow: 0.75,
    k: 0.85,
    joint: 0.65,
    pan: 0.65,
    loose: 0.02,
    slips: 0.2,
    wander: 0.012,
    odd: 0.01,
    speck: 0.35,
    group: 0.7,
  },
  'boathouse-h2': {
    kind: 'old',
    face: 1,
    waves: 1,
    farGain: -0.22,
    form: 1,
    skin: 'crust',
    cover: 0.5,
    floor: 0.15,
    shape: 'low',
    side: -1,
    lean: 0.35,
    k: 1.2,
    joint: 1.05,
    pan: 0.8,
    reach: 1.1,
    loose: 0.07,
    slips: 0.8,
    wander: 0.13,
    dip: 0.62,
    odd: 0.03,
    runK: 1.2,
    speck: 0.55,
    film: 0.35,
    lich: 0.5,
    clean: 1.2,
    runs: 0,
    sat: 0.05,
    low: 0.7,
    wash: [
      [0.56, 0.1, 1.05, 1.3],
      [0.8, 0.06, 0.9, 1.1],
      [0.22, 0.1, 1.0, 0.9],
      [0.94, 0.04, 0.6, 0.7],
    ],
    run: [
      [0.55, 0.95, 0.95, 3, 1],
      [0.8, 0.8, 0.8, 2, 0.9],
      [0.24, 0.95, 0.5, 2, 0.8],
    ],
    patch: [[0.6, 0.28, 4, 3]],
    spots: [
      [0.53, 0.5],
      [0.86, 0.35],
    ],
    slip: [
      [0.52, 0.55, 0.13],
      [0.545, 0.55, 0.08],
      [0.52, 0.64, 0.07],
      [0.85, 0.36, 0.13],
      [0.875, 0.27, 0.09],
    ],
    lift: [
      [0.5, 0.45],
      [0.57, 0.45],
      [0.83, 0.45],
      [0.9, 0.36],
    ],
  },
  'boathouse-h1': {
    kind: 'streaked',
    face: -1,
    skin: 'dark',
    cover: 0.34,
    k: 1.3,
    shape: 'low',
    joint: 0.6,
    pan: 0.6,
    group: 0.6,
    runs: 0.8,
    runK: 1.5,
    even: 0.6,
    loose: 0.04,
    slips: 0.6,
    wander: 0.05,
    ridge: 'pale',
    moss: 0.3,
    clean: 1.2,
    repairs: 0,
    bright: 0.02,
    sat: 0.05,
    wash: [
      [0.3, 0.12, 0.95, 1],
      [0.7, 0.08, 0.9, 0.8],
    ],
    run: [
      [0.2, 0.95, 0.95, 4, 1],
      [0.45, 0.9, 0.9, 3, 1],
      [0.68, 0.95, 0.95, 5, 1],
      [0.88, 0.8, 0.8, 3, 1],
    ],
    patch: [[0.55, 0.55, 3, 2]],
    slip: [
      [0.5, 0.4, 0.12],
      [0.78, 0.5, 0.11],
    ],
  },
  'house-big': {
    kind: 'zoned',
    face: 1,
    skin: 'green',
    cover: 0.42,
    floor: 0.1,
    k: 1.25,
    joint: 0.8,
    pan: 0.65,
    even: 0.3,
    bright: 0.06,
    head: 0.3,
    reach: 1.5,
    runs: 0,
    runK: 1.0,
    loose: 0.04,
    slips: 0.4,
    wander: 0.02,
    odd: 0.03,
    speck: 0.5,
    film: 0.3,
    lich: 0.4,
    clean: 1.25,
    rag: 0.3,
    repairs: 0,
    hold: 1.1,
    sat: 0.05,
    wash: [
      [0.38, 0.13, 1.0, 1.2],
      [0.12, 0.05, 0.7, 0.8],
      [0.7, 0.07, 0.8, 0.7],
    ],
    run: [
      [0.33, 0.95, 0.95, 4, 0.9],
      [0.42, 0.9, 0.9, 3, 0.8],
      [0.68, 0.85, 0.85, 3, 0.8],
    ],
    patch: [[0.56, 0.35, 4, 2]],
  },
  'cottage-meadow': {
    kind: 'side',
    face: 1,
    skin: 'damp',
    cover: 0.38,
    floor: 0.1,
    shape: 'side',
    side: 1,
    k: 0.95,
    joint: 0.5,
    pan: 0.45,
    runs: 0.2,
    runK: 1.0,
    loose: 0.06,
    slips: 0.5,
    wander: 0.04,
    odd: 0.03,
    speck: 0.35,
    film: 0.4,
    lich: 0.7,
    clean: 1.1,
    repairs: 0,
    moss: 0.35,
    wash: [
      [0.75, 0.16, 0.8, 1],
      [0.5, 0.07, 0.9, 0.7],
    ],
    run: [
      [0.48, 0.95, 0.95, 3, 1],
      [0.25, 0.9, 0.9, 2, 0.9],
      [0.7, 0.95, 0.95, 2, 0.9],
    ],
    patch: [[0.6, 0.62, 4, 2]],
    slip: [
      [0.66, 0.45, 0.12],
      [0.32, 0.4, 0.11],
    ],
    lift: [
      [0.42, 0.5],
      [0.82, 0.6],
      [0.55, 0.8],
    ],
  },
  'shed-point': {
    kind: 'clean',
    face: 1,
    skin: 'crust',
    cover: 0.18,
    shape: 'low',
    joint: 1.0,
    pan: 0.9,
    runs: 0,
    loose: 0.02,
    slips: 0,
    wander: 0.02,
    speck: 0.35,
    film: 0.3,
    lich: 0.3,
    clean: 1.15,
    ridge: 'wood',
    bright: -0.04,
    sat: 0.05,
    run: [
      [0.62, 0.95, 0.95, 2, 1],
      [0.3, 0.7, 0.7, 1, 0.8],
    ],
    slip: [[0.45, 0.5, 0.12]],
    lift: [[0.75, 0.4]],
  },
  'shed-h3': {
    kind: 'old',
    face: 1,
    skin: 'green',
    cover: 0.62,
    floor: 0.3,
    shape: 'low',
    k: 1.1,
    moss: 0.7,
    ridge: 'wood',
    clean: 1.25,
    patch: [[0.55, 0.6, 5, 2]],
  },
  'shed-h4': {
    kind: 'low',
    face: -1,
    skin: 'moss',
    cover: 0.5,
    floor: 0.2,
    shape: 'side',
    side: -1,
    k: 1.0,
    moss: 0.7,
    reach: 1.3,
    loose: 0.08,
    slips: 1.5,
    wander: 0.05,
    ridge: 'wood',
    clean: 1.25,
  },
  'cottage-e4': {
    kind: 'pale',
    face: 1,
    skin: 'pale',
    cover: 0.36,
    k: 1.2,
    reach: 1.5,
    runs: 0.5,
    hold: 1.1,
    loose: 0.02,
    slips: 0.3,
    wash: [
      [0.35, 0.18, 0.9, 1],
      [0.78, 0.08, 0.7, 0.8],
    ],
    patch: [[0.6, 0.4, 3, 2]],
  },
  'house-hill': {
    kind: 'tidy',
    face: -1,
    cover: 0.25,
    joint: 0.85,
    pan: 0.75,
    reach: 1.4,
    runs: 0.3,
    hold: 1.1,
    patch: [[0.6, 0.4, 3, 2]],
  },
  'house-hill-wing': { kind: 'tidy' },
  'house-upper': { kind: 'tidy', cover: 0.15, k: 0.6, joint: 0.5, pan: 0.5, runs: 0 },
  'house-harbor': { kind: 'tidy' },
  'house-harbor-wing': { kind: 'tidy' },
  'cottage-lawn': { kind: 'tidy', runs: 0.25 },
  'house-main': { kind: 'clean', cover: 0.12, joint: 0.6, pan: 0.6, runs: 0.3, speck: 0.9, film: 0.8, farFlat: 0 },
  'house-main-wing': { kind: 'streaked', cover: 0.18, joint: 0.7, pan: 0.7, runs: 0.8 },
  'shed-long': { kind: 'old', cover: 0.45 },
  'barn-long': { kind: 'streaked' },
  'shed-meadow': { kind: 'low', ridge: 'wood' },
  'shed-mid': { kind: 'clean', cover: 0.06 },
};

export function lookOf(name, key, age = 0.5, old = 0, lich = -1) {
  const H = HOUSES[name];
  let kind = H && H.kind;
  if (!kind) {
    const w = age + 0.25 * Math.min(old, 1),
      r = rnd(key & 0xffff, 3, 17, 5);
    if (lich === 0 || w < 0.4) kind = w < 0.4 ? 'tidy' : 'clean';
    else if (w < 0.58) kind = ['clean', 'streaked', 'low', 'clean', 'side'][Math.floor(r * 5)];
    else if (w < 0.78) kind = ['streaked', 'low', 'side', 'zoned', 'pale', 'clean'][Math.floor(r * 6)];
    else kind = ['old', 'low', 'side', 'streaked', 'zoned'][Math.floor(r * 5)];
  }
  const C = { ...BASE, ...KINDS[kind], ...(H || {}), kind };
  if (C.side == null) C.side = rnd(key & 0xffff, 4, 17, 6) < 0.5 ? -1 : 1;
  return C;
}
const isFace = (C, P) => C.face != null && Math.sign((P.lN || P.N || [0, 0, 0])[2]) === C.face;

export function reseat(S, P) {
  const wx = P.rf && P.rf.wx;
  if (!wx) return S;
  const C = P.rf.look,
    { T, nx, ny, pw, ch, s } = S,
    TS = 16,
    n = nx * ny,
    g = Math.min(wx, 1.5),
    g1 = Math.min(g, 1.2);
  const proud = new Float32Array(n),
    slipped = new Float32Array(n);
  const face = isFace(C, P);
  const long = ss(4.5, 7, P.w),
    A = C.wander * g1 * long;
  const dc = C.dip ?? 0.35 + 0.3 * rnd(1, 1, s, 901),
    dw = 0.3 + 0.1 * rnd(1, 2, s, 902),
    tilt = (rnd(1, 3, s, 915) - 0.5) * 0.8;
  const wander = (x, j) => {
    const u = x / P.w,
      v = j / ny,
      e = (u - dc) / dw;
    return -A * (Math.exp(-e * e) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(v, 0.95))) + tilt * (u - 0.5));
  };
  const at = (u, v) => clamp(Math.floor(v * ny), 1, Math.max(1, ny - 2)) * nx + clamp(Math.floor(u * nx), 0, nx - 1);
  let spots = face && C.spots ? C.spots : null;
  if (!spots) {
    spots = [];
    const k = P.w > 6 ? 2 : 1;
    for (let q = 0; q < k; q++) spots.push([(q + 0.2 + 0.6 * rnd(q, 4, s, 916)) / k, 0.25 + 0.5 * rnd(q, 5, s, 917)]);
  }
  const near = (i, j) => {
    let m = 0;
    for (const [u, v] of spots)
      m = Math.max(m, 1 - ss(0.4, 1.3, Math.hypot((i + 0.5) * pw - u * P.w, ((j + 0.5) * ch - v * P.h) * 1.2)));
    return m;
  };
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const w = near(i, j);
      if (rnd(i, j, s, 903) < Math.min(0.6, C.loose * g * (0.08 + 5 * w)))
        proud[j * nx + i] = 0.6 + 0.4 * rnd(i, j, s, 904);
    }
  if (!(face && C.slip)) {
    const ns = Math.floor((n / 100) * C.slips * g + rnd(2, 2, s, 905));
    for (let k = 0; k < ns; k++) {
      const [u, v] = spots[k % spots.length];
      const q = at(
        clamp(u + ((rnd(k, 3, s, 906) - 0.5) * 1.4) / P.w, 0.05, 0.95),
        clamp(v + ((rnd(k, 4, s, 907) - 0.5) * 1.0) / P.h, 0.1, 0.9),
      );
      slipped[q] = 0.07 + 0.06 * rnd(k, 5, s, 908);
      if (rnd(k, 6, s, 909) < 0.4 && q + nx < n - nx) slipped[q + nx] = slipped[q] * 0.6;
    }
  }
  if (face && ny > 2) {
    for (const [u, v, d] of C.slip || []) slipped[at(u, v)] = d;
    for (const [u, v] of C.lift || []) proud[at(u, v)] = 1.1;
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        o = q * TS,
        r = (c) => rnd(i, j, s, 910 + c);
      if (j > 0) {
        const a = wander(i * pw, j),
          b = wander((i + 1) * pw, j);
        T[o] += (a + b) / 2;
        T[o + 3] += b - a;
      }
      if (T[o + 7] > 0 && !slipped[q]) slipped[q] = 0.05;
      else if (slipped[q]) {
        T[o] -= slipped[q] * g1;
        T[o + 1] += 0.01;
        T[o + 3] += (r(1) - 0.5) * 0.07;
        T[o + 4] += (r(2) - 0.5) * 0.04;
        T[o + 7] = 1;
      }
      if (proud[q]) {
        const a = proud[q] * g1;
        T[o + 1] += 0.026 * a;
        T[o + 2] += (r(3) < 0.5 ? -1 : 1) * 0.016 * a;
        T[o + 3] += (r(4) - 0.5) * 0.04 * a;
        T[o] -= 0.015 * a;
      }
      T[o] = clamp(T[o], -0.2, 0.12);
    }
  if (C.shallow) {
    for (let q = 0; q < n; q++) T[q * TS + 5] *= C.shallow;
    S.dep *= C.shallow;
    S.lift *= 0.5 + 0.5 * C.shallow;
  }
  S.proud = proud;
  S.slipped = slipped;
  return S;
}

export const XS = 8;

function rank(A) {
  const idx = Array.from(A.keys()).sort((a, b) => A[a] - A[b]),
    o = new Float32Array(A.length),
    n = Math.max(1, A.length - 1);
  idx.forEach((i, k) => {
    o[i] = k / n;
  });
  return o;
}

export function dress(W, P, tg, layout) {
  const wx = P.rf.wx,
    C = P.rf.look,
    { T, nx, ny, pw, ch, s } = W,
    TS = 16,
    n = nx * ny;
  const X = new Float32Array(n * XS),
    face = isFace(C, P),
    g = Math.min(wx, 1),
    G = wx;
  const R = (i, j, k) => rnd(i, j, s, 950 + k);
  const notch = P.notch;
  const foot = (i) => (notch && (i + 0.5) * pw < notch[0] ? notch[1] : 0);
  const live = (q) => (Math.floor(q / nx) + 0.5) * ch >= foot(q % nx);
  const marks = (P.marks || []).filter((m) => m && m.x != null && m.y != null);
  const runs = face && C.run ? C.run.slice() : [];
  const nr = Math.floor(P.w * C.runs * (face && C.run ? 0.5 : 1) + R(0, 20, 11));
  let cu = R(0, 21, 11);
  for (let k = 0; k < nr; k++) {
    if (R(k, 22, 11) < 0.55) cu = R(k, 23, 11);
    const u = clamp(cu + (R(k, 24, 11) - 0.5) * 0.12, 0.03, 0.97),
      top = 0.55 + 0.45 * R(k, 25, 11);
    runs.push([u, top, top, 1 + Math.floor(R(k, 26, 11) * 2.6), 0.6 + 0.4 * R(k, 27, 11)]);
  }
  for (const m of marks) runs.push([m.x / P.w, m.y / P.h, 1, 3, 1]);
  const run = new Float32Array(n);
  runs.forEach(([u, top, len, wd, w], k) => {
    const i0 = Math.floor(u * nx) - (wd >> 1);
    for (let c = 0; c < wd; c++) {
      const i = i0 + c;
      if (i < 0 || i >= nx) continue;
      const mid = wd > 1 ? 1 - Math.abs((c + 0.5) / wd - 0.5) * 1.2 : 1;
      const t0 = Math.min(top, 0.93) - R(k, c, 12) * 0.18,
        l0 = len * (0.7 + 0.5 * R(k, c, 13));
      for (let j = 0; j < ny; j++) {
        const v = (j + 0.5) / ny,
          t = (t0 - v) / Math.max(l0, 0.1);
        if (t < 0 || t > 1.15) continue;
        const a = w * mid * ss(0, 0.25, t + 0.08) * (1 - ss(0.85, 1.15, t)) * (0.75 + 0.25 * R(i, j, 14));
        run[j * nx + i] = Math.max(run[j * nx + i], a);
      }
    }
  });
  let wash = face && C.wash ? C.wash : null;
  if (!wash) {
    wash = [];
    const nw = C.shape === 'zones' ? 3 : C.shape === 'batch' ? 0 : 2,
      u0 = 0.2 + 0.6 * R(0, 0, 1);
    for (let k = 0; k < nw; k++) {
      const u = k ? (u0 + (k === 1 ? 0.35 : 0.68) + 0.1 * R(k, 0, 1)) % 1 : u0;
      const hw = clamp((k ? 0.35 + 0.4 * R(k, 2, 3) : 0.9 + 0.8 * R(k, 2, 3)) / P.w, 0.05, 0.3);
      wash.push([
        clamp(u, 0.08, 0.92),
        hw,
        k ? 0.55 + 0.35 * R(k, 1, 2) : 0.85 + 0.15 * R(k, 1, 2),
        (k ? 0.7 : 1.1) * (C.shape === 'zones' ? 1 : 0.6),
      ]);
    }
  }
  const colN = new Float32Array(nx);
  for (let i = 0; i < nx; i++) colN[i] = vn(i * pw * 1.4, 3.3, s + 40) * 0.6 + R(i, 0, 5) * 0.4;
  const batches = [];
  if (C.shape === 'batch')
    for (let k = 0; k < 2; k++)
      batches.push([R(k, 7, 6) * 0.7, R(k, 8, 6) * 0.7, 0.2 + 0.25 * R(k, 9, 6), 0.25 + 0.3 * R(k, 10, 6)]);
  const F = new Float32Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        x = (i + 0.5) * pw,
        y = (j + 0.5) * ch,
        u = x / P.w,
        v = y / P.h;
      const down = 1 - clamp((y - foot(i)) / (P.h - foot(i))),
        end = C.side > 0 ? u : 1 - u;
      if (C.shape === 'batch') {
        let f = 0;
        for (const [a, b, c, d] of batches) if (u > a && u < a + c && v > b && v < b + d) f = 1;
        F[q] = live(q) ? f + colN[i] * 0.1 : -9;
        continue;
      }
      let f =
        C.shape === 'low'
          ? down * (C.low ?? 1.1) + end * (C.lean || 0.15)
          : C.shape === 'side'
            ? end * 1.0 + down * 0.7
            : down * 0.5;
      for (const [wu, hw, top, w] of wash) {
        const t0 = top - colN[i] * 0.3,
          t = (t0 - v) / Math.max(t0, 0.2);
        if (t < -0.1) continue;
        const wid = hw * (0.55 + 0.7 * clamp(t));
        f += w * 1.3 * (1 - ss(0.3, 1.5, Math.abs(u - wu) / wid)) * ss(-0.1, 0.35, t);
      }
      for (const m of marks) if (y < m.y && Math.abs(x - m.x) < (m.r || 0.35) + 0.5) f += 0.4;
      const streak = R(i, Math.floor((j + R(i, 0, 21) * 3) / 3), 22) - 0.5;
      f +=
        (colN[i] - 0.5) * 0.6 +
        (vn(x * 1.3, y * 0.5, s + 41) - 0.5) * 0.5 +
        run[q] * 0.3 +
        (streak * 0.5 + (R(i, j, 7) - 0.5) * 0.6) * (0.5 + C.rag);
      F[q] = live(q) ? f : -9;
    }
  let nl = 0;
  for (let q = 0; q < n; q++) if (live(q)) nl++;
  const K = rank(F),
    dead = (n - nl) / n;
  const cover = clamp(C.cover * (0.85 + 0.3 * W.A.shade), 0, 0.8);
  const rep = new Float32Array(n);
  const list = face && C.patch ? C.patch.slice() : [];
  if (!list.length)
    for (let k = 0; k < C.repairs; k++)
      if (R(k, 11, 8) < 0.75 && n > 60)
        list.push([
          0.15 + 0.6 * R(k, 12, 8),
          0.2 + 0.5 * R(k, 13, 8),
          2 + Math.floor(R(k, 14, 8) * 4),
          1 + Math.floor(R(k, 15, 8) * 3),
        ]);
  list.forEach(([u, v, a, b], k) => {
    const i0 = Math.floor(u * nx),
      j0 = Math.floor(v * ny),
      rows = Math.max(b, 2);
    let l = 0,
      r = Math.max(1, a - 2);
    for (let b2 = 0; b2 < rows; b2++) {
      l += Math.round((R(k, b2, 9) - 0.5) * 3.4);
      r = Math.max(l + 1, r + Math.round((R(k, b2, 10) - 0.4) * 3.4));
      if (b2 === rows - 1) {
        l += 1;
        r = Math.max(l, r - 1);
      }
      for (let a2 = l; a2 <= r; a2++) {
        const i = i0 + a2,
          j = j0 + b2;
        if (i < 0 || i >= nx || j < 0 || j >= ny) continue;
        rep[j * nx + i] = a2 > l && a2 < r && R(i, j, 26) < 0.2 ? 3 : 1;
      }
      if (R(k, b2, 27) < 0.6 && i0 + r + 2 < nx && j0 + b2 < ny) rep[(j0 + b2) * nx + i0 + r + 2] = 1;
    }
  });
  const sun = (layout && layout.sun && layout.sun.dir) || [-0.75, 0.62, 0.24],
    dt = (a) => sun[0] * a[0] + sun[1] * a[1] + sun[2] * a[2];
  const ls = [dt(P.U), dt(P.V), dt(P.N)],
    head = C.head ?? ss(0.7, 0.85, ls[2]) * (1 - ss(0.0, 0.3, ls[1]));
  const side = ls[0] > 0 ? -1 : 1,
    calmK = 0.4 + 0.6 * head;
  const top = 0.9,
    lo = Math.min(C.floor, cover),
    span = 0.7;
  const knee = 1 - (cover - lo) / (top - lo);
  let zsum = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        o = q * TS,
        e = q * XS;
      const rk = clamp((K[q] - dead) / Math.max(1 - dead, 1e-3));
      let z = lo + (top - lo) * clamp((rk - knee) / span + 0.5);
      if (C.shape === 'batch') z = rk > 1 - cover ? 1 : 0;
      let rn = run[q],
        gr = 0,
        rp = rep[q];
      if (C.moss && z > 0.55 && R(i, j, 16) < C.moss * 0.8) gr = 0.5 + 0.5 * R(i, j, 17);
      if (!rp && R(i, j, 23) < C.odd) rp = R(i, j, 24) < 0.3 ? 3 : 2;
      if (rp === 1) {
        z = 0.1 + 0.25 * R(i, j, 25);
        rn *= 0.3;
        gr = 0;
      }
      if (rp === 3) {
        z *= 0.3;
        rn *= 0.4;
        gr = 0;
      }
      if (live(q)) zsum += z;
      const gi = Math.floor((i + Math.floor(R(j, 0, 28) * 4)) / (3 + Math.floor(R(j, 1, 28) * 3)));
      const grp = (R(gi, j, 29) - 0.5) * 0.7 + (vn(i / 5 + 21, j / 2 + 7, s + 43) - 0.5) * 0.6;
      const gj = Math.floor(j / 2),
        gk = Math.floor((i + (gj % 2) * 2) / 4);
      const grp2 = (R(gk, gj, 30) - 0.5) * 0.8 + (vn(i / 6 + 3, j / 3 + 17, s + 44) - 0.5) * 0.5;
      const pr = W.proud ? W.proud[q] : 0,
        sl = W.slipped ? W.slipped[q] : 0;
      X[e] = z;
      X[e + 1] = rn;
      X[e + 2] = rp;
      X[e + 3] = gr;
      X[e + 4] =
        clamp(
          (1 + grp * 0.9 * C.group + (R(i, j, 18) - 0.5) * 0.3) *
            (C.shape === 'batch' ? 1 : 1 - 0.45 * calmK + 0.9 * calmK * z),
          0.35,
          1.6,
        ) * (rp === 1 ? 0.85 : 1);
      X[e + 5] = Math.max(pr, sl ? 0.8 : 0);
      X[e + 6] = grp2 * 0.2 * C.group + (R(i, j, 19) - 0.5) * 0.1;
      const nbI = i - side;
      X[e + 7] = nbI >= 0 && nbI < nx && W.proud ? Math.min(W.proud[j * nx + nbI], 1) : 0;
      const cls = Math.floor((T[o + 9] + 5) / 10),
        hue = T[o + 9] - cls * 10;
      const keep = 1 + (C.speck - 1) * g;
      T[o + 8] *= keep;
      T[o + 9] = hue * keep + (cls && R(i, j, 20) < keep ? cls * 10 : 0);
      T[o + 10] *= 1 + (C.film - 1) * g;
      const lk = C.skin === 'pale' ? 0.5 : C.skin === 'green' || C.skin === 'damp' ? 0.25 : 0.1;
      T[o + 11] = clamp(T[o + 11] * (1 + (C.lich - 1) * g) + (C.shape === 'batch' ? 0 : ss(0.4, 0.95, z) * lk * g));
      if (gr) T[o + 12] = Math.max(T[o + 12], gr * g);
      if (rp === 1) {
        T[o + 10] *= 1 - g;
        T[o + 11] *= 1 - g;
        T[o + 12] *= 1 - g;
        T[o + 13] *= 1 - g;
        if (g > 0.5) T[o + 15] = 0;
      }
    }
  const y = lum(tg),
    [tint, sat, br] = SKIN[C.skin] || SKIN.crust;
  const satc = (c, k) => c.map((v) => Math.max(0.004, y + (v - y) * k));
  const G1 = Math.max(G, 1),
    kk = C.k * G1;
  const skin = satc(tg, sat).map((v, i) => v * tint[i] * br);
  const skinC = tg.map((v, i) => Math.max(0.004, v + (skin[i] - v) * Math.min(kk, 1.5)));
  const eff = clamp((zsum / Math.max(nl, 1)) * (C.shape === 'batch' ? 1 : 0.8), 0.03, 0.6);
  const cleanC = satc(tg, 1 + (C.clean - 1) * G1 * 0.5).map((v, i) =>
    clamp(v + ((tg[i] - skinC[i]) * eff) / (1 - eff), tg[i] * 0.75, tg[i] * 1.4),
  );
  const freshC = satc(tg, 1.15).map((v, i) => Math.max(v * [1.3, 1.24, 1.16][i], cleanC[i] * 1.06) * C.fresh);
  const hi = ss(0.55, 0.9, ls[2]);
  const amt = clamp(cover * C.k * 1.6 + 0.25 * C.joint, 0, 1.3) * g * (C.skin === 'batch' ? 0.3 : 1) * (0.2 + 0.8 * hi);
  const hold = [0.08 * amt + (C.sat || 0) * g, 1 + 0.03 * amt + (C.bright || 0) * g];
  return {
    X,
    skinC,
    cleanC,
    freshC,
    hold,
    cut: notch || [0, 0],
    head,
    side,
    far: [C.farFlat ?? 1, 0, 1 + (C.farGain || 0) * g, 0],
    k: [wx, C.joint * G, C.pan * G, C.reach],
    even: C.even || 0,
    k2: [C.runK * G1, g, C.hold, C.skin === 'pale' ? 1 : C.skin === 'batch' ? 2 : 0],
  };
}

export const SHEETS = {
  'boathouse-red': {
    face: 1,
    fade: [0.2, -0.5, 0.55, -0.15, 0.7, -0.4],
    rough: 0.54,
    runs: [
      [0.5, 2.7, 2.2, 1, 0.11, 1],
      [0.72, 3, 1.0, 0.9, 0.07],
      [0.3, 1, 0.45, 0.4, 0.06],
    ],
    dirt: [
      [0.42, 4, 1.5],
      [0.7, 3, 1.1],
      [0.15, 3, 1.0],
    ],
    scuff: [
      [0.58, 0.42, 0.55, 0.5],
      [0.3, 0.2, 0.4, -0.3],
    ],
    gain: [1, 1, 1],
  },
};
export const CAPW = 0.2;

export function sheetPlan(w, h, pw) {
  const per = Math.max(3, Math.round(1.0 / pw)),
    rows = Math.max(2, Math.round(h / 0.95));
  return { per, sw: per * pw, rows, y0: 0.12, dy: (h - CAPW - 0.3) / rows };
}

export function sheetMarks(W, P, tg, rib) {
  const S = P.rf.sheets,
    wx = P.rf.wx,
    X = new Float32Array(W.nx * W.ny * XS),
    pw = rib[0];
  const L = sheetPlan(P.w, P.h, pw),
    s = W.s,
    R = (i, k) => rnd(i, 7, s, 990 + k);
  const face = isFace(S, P);
  const ns = Math.min(16, Math.ceil(P.w / L.sw - 0.01));
  for (let i = 0; i < ns; i++) {
    const f = face && S.fade[i] != null ? S.fade[i] : R(i, 1) * 1.4 - 0.7;
    X.set(
      [f, (R(i, 2) - 0.5) * 2, (R(i, 3) - 0.5) * 2, R(i, 4) * 6.28, 1.5 + 2 * R(i, 5), (R(i, 6) - 0.5) * 2, 0, 0],
      i * XS,
    );
  }
  const rowY = (r) => (r >= L.rows ? P.h - CAPW : L.y0 + r * L.dy);
  const trough = (u) => (Math.floor((u * P.w) / pw) + 0.5) * pw;
  const runs = face
    ? S.runs
    : [
        [0.3, 2.5, 1.8, 1, 0.08, 1],
        [0.7, 2, 0.7, 0.6, 0.06],
      ];
  runs.slice(0, 8).forEach(([u, r, len, rust, w = 0.06, lap = 0], k) => {
    const x = lap
      ? Math.max(1, Math.round((u * P.w) / L.sw)) * L.sw + pw * 0.5
      : (Math.floor((u * P.w) / pw / 3) * 3 + (Math.round(r) % 3) + 0.5) * pw;
    X.set([x, rowY(r), len, rust, 1, R(k, 11), w, lap], (16 + k) * XS);
  });
  const dirt = face ? S.dirt : [0, 1, 2].map((k) => [0.1 + 0.8 * R(k, 12), 3, 1 + 0.5 * R(k, 13)]);
  dirt.slice(0, 4).forEach(([u, c, len], k) => X.set([trough(u), c, len, 1], (24 + k) * XS));
  const scuff = face ? S.scuff : [[0.3 + 0.4 * R(0, 14), 0.3, 0.5, 0.4]];
  scuff.slice(0, 2).forEach(([u, v, len, a], k) => X.set([u * P.w, v * P.h, len, a, 1], (28 + k) * XS));
  const rg = (P.obj && P.obj.info && P.obj.info.roofGain) || [1, 1, 1],
    seen = lum(tg.map((v, i) => v * rg[i]));
  const rust = [2.8, 0.58, 0.32].map((v, i) => Math.min(0.9, (v * seen * 0.45) / rg[i]));
  return {
    X,
    gain: S.gain,
    ext: [
      wx,
      1,
      1,
      CAPW,
      1,
      Math.min(wx, 1),
      S.rough,
      0,
      ...rust,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      L.per,
      L.y0,
      L.dy,
      L.rows,
    ],
    rt: [Math.min(wx, 1), 1, CAPW, L.sw],
  };
}
