//
//
//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { LAND, profAt, RAVINE0 } from '../../world/geo/chasm-land.js';
import { noise, clamp, sat, mix, hash, sstep as ss, blur } from './range/rutil.js';

const X = V.CROSS.land || V.CROSS,
  P = X.chasm;
const N1 = noise(9101),
  N2 = noise(9102),
  N3 = noise(9103);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);
const hyp = (a, b) => Math.sqrt(a * a + b * b);

const F0 = LAND.fall,
  F1 = X === V.CROSS ? LAND.lower : P.falls[1],
  [CX, CZ] = X.at;
export const WIN = { x0: CX - 130, x1: CX + 330, z0: F0.z0 - 190, z1: 330 };

//
const S0 = -120,
  SN = 900;
const PY = new Float32Array(SN),
  RY = new Float32Array(SN),
  HW = new Float32Array(SN),
  PS = new Float32Array(SN),
  PE = new Float32Array(SN);
for (let i = 0; i < SN; i++) {
  const s = S0 + i * 0.5;
  RY[i] = L.trackPos(s)[1];
  PY[i] = RY[i] + profAt(s);
}
for (let i = 0; i < SN; i++) {
  const s = S0 + i * 0.5;
  let dep = 0,
    a = 0,
    c = 0;
  for (let q = -10; q <= 10; q += 2) {
    const j = clamp(i + q, 0, SN - 1);
    dep = Math.max(dep, RY[j] - PY[j]);
  }
  for (let q = -16; q <= 16; q += 2) {
    a += PY[clamp(i + q, 0, SN - 1)];
    c++;
  }
  PS[i] = a / c;
  let hw = clamp(3.5 + 0.19 * dep, 5, 13);
  for (const T of [P.towerW, P.towerE]) if (s > T[0] - 6 && s < T[1] + 6) hw = Math.max(hw, T[3] + 2.5);
  if (s > P.span[0] + 1 && s < P.span[1] - 1) hw = 13;
  HW[i] = hw;
  //
  let e = PY[i];
  if (s > P.span2[0] - 2 && s < P.span2[1] + 2) {
    const a0 = P.span2[0] - 1,
      a1 = P.span2[1] + 1;
    e = Math.max(e, RY[i] + mix(profAt(a0), profAt(a1), (s - a0) / (a1 - a0)));
  }
  PE[i] = e;
}
{
  const t = PE.slice();
  for (let i = 0; i < SN; i++) {
    let a = 0;
    for (let q = -12; q <= 12; q += 3) a += t[clamp(i + q, 0, SN - 1)];
    PE[i] = a / 9;
  }
}
const tab = (A, s) => {
  const f = clamp((s - S0) * 2, 0, SN - 1.01),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};
export const holdAt = (s) => tab(HW, s);
export const deckGround = (s) => tab(PY, s);

const Z0 = WIN.z0 - 60,
  ZN = Math.ceil(WIN.z1 - WIN.z0) + 130;
const RX = new Float32Array(ZN),
  WL = new Float32Array(ZN),
  RH = new Float32Array(ZN),
  CS = new Float32Array(ZN),
  RS = new Float32Array(ZN);
for (let i = 0; i < ZN; i++) {
  const z = Z0 + i;
  RX[i] = V.riverX(z);
  WL[i] = X.riverY(z);
  RH[i] = X.riverHalf(z);
  CS[i] = 1 / Math.hypot(1, (V.axis(z + 40, 1) - V.axis(z - 40, 1)) / 80);
}
for (let i = 0; i < ZN; i++) {
  let a = 0;
  for (let q = -40; q <= 40; q += 8) a += RX[clamp(i + q, 0, ZN - 1)];
  RS[i] = a / 11;
}
const zt = (A, z) => {
  const f = clamp(z - Z0, 0, ZN - 1.01),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};

//
function lipZ(f, d) {
  let z = f.z0;
  for (let i = 0; i < 4; i++) z += f.z0 - X.warp(z, d);
  return z;
}

const LT = P.falls.map((f) => {
  const A = new Float32Array(81);
  for (let i = 0; i < 81; i++) A[i] = lipZ(f, clamp(i - 40, -f.half, f.half));
  return A;
});
const lipT = (i, d) => {
  const A = LT[Math.min(i, LT.length - 1)],
    f = clamp(d + 40, 0, 79.99),
    j = f | 0;
  return A[j] + (A[j + 1] - A[j]) * (f - j);
};

//
const HC = V.riverX(F0.z0);
//
function polyField(C, x0, z0, nx, nz) {
  const A = new Float32Array(nx * nz),
    m = C.length;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i,
        z = z0 + j;
      let best = 1e9,
        ins = false;
      for (let q = 0, p = m - 1; q < m; p = q++) {
        const a = C[p],
          b = C[q],
          ex = b[0] - a[0],
          ez = b[1] - a[1];
        if (a[1] > z !== b[1] > z && x < a[0] + (ex * (z - a[1])) / ez) ins = !ins;
        let u = ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const dx = x - a[0] - ex * u,
          dz = z - a[1] - ez * u,
          d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
      A[j * nx + i] = (ins ? -1 : 1) * Math.sqrt(best);
    }
  return (x, z) => {
    const fx = clamp(x - x0, 0, nx - 1.01),
      fz = clamp(z - z0, 0, nz - 1.01),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    const out = Math.max(0, x0 - x, x - x0 - nx + 1, z0 - z);
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v + out;
  };
}
const iW = P.riverS - P.towerW[1],
  iE = P.towerE[0] - P.riverS;
const zDeck = (dd) => CZ + (dd * -0.17493) / 0.98458; //
//
//
const LB = (() => {
  const h = F0.half,
    c = [];
  const zw = zDeck(-iW),
    ze = zDeck(iE),
    lw = lipT(0, -h),
    le = lipT(0, h);
  const wing = (sg, l, b, i, zd, k) => {
    const zf = zd - 19,
      L_ = zf - l;
    return [
      [sg * (h + (b - h) * 0.5), l - 1.5 * k],
      [sg * (b - 3), l + L_ * 0.22],
      [sg * b, l + L_ * 0.55],
      [sg * (b - 5), zf - 4],
      [sg * (i + 6), zf - 1],
      [sg * (i + 1), zf + 4],
      [sg * (i + 1), zd + 200],
    ];
  };
  c.push(...wing(-1, lw, iW + 19, iW, zw, 1).reverse());
  for (const q of [-1, -0.45, 0.1, 0.6, 1]) {
    const d = q * h;
    c.push([d, lipT(0, d) + 1.5]);
  }
  c.push(...wing(1, le, iE + 18, iE, ze, 1.5));
  return c;
})();
const bowl = polyField(LB, -110, F0.z0 - 70, 230, 130);
export const BOWL = LB.map(([d, z]) => [d + HC, z]);
//
const UB = (() => {
  const z0 = F0.z0,
    h = F0.half;
  const pts = [
    [-iW - 14, 300],
    [-iW - 16, zDeck(-iW) - 14],
    [-h - 32, z0 + 14],
    [-h - 31, z0 - 10],
    [-h - 20, z0 - 30],
    [-h - 4, z0 - 44],
    [-4, z0 - 50],
    [10, z0 - 47],
    [h + 8, z0 - 38],
    [h + 24, z0 - 24],
    [h + 32, z0 - 4],
    [h + 32, z0 + 14],
    [iE + 18, zDeck(iE) - 13],
    [iE + 16, 300],
  ];
  return pts;
})();
const ub = polyField(UB, -130, F0.z0 - 130, 270, 190);
function upperBowl(d, z, dr) {
  const a = ub(d, z);
  const uz = F0.z0 - z,
    g = Math.abs(dr) - F0.half - 1 - 1.1 * Math.max(0, uz - 90);
  return uz > 0 ? smin(a, g, 6) : a;
}
const jv0 = (x, z) => N3.n2(x / 11 + 5, z / 11);

//
const RV = X === V.CROSS ? LAND.ravine : RAVINE0;
const rv = { d: 0, y: 0, w: 0, t: 0, side: 0 };
function ravine(x, z) {
  let best = 1e9;
  for (let i = 0; i < RV.length - 1; i++) {
    const a = RV[i],
      b = RV[i + 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2],
      l2 = ex * ex + ez * ez;
    const u = clamp(((x - a[0]) * ex + (z - a[2]) * ez) / l2, 0, 1),
      dx = x - a[0] - ex * u,
      dz = z - a[2] - ez * u,
      d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      rv.y = mix(a[1], b[1], u);
      rv.w = mix(a[3], b[3], u);
      rv.t = i + u;
      rv.side = ex * dz - ez * dx;
    }
  }
  rv.d = Math.sqrt(best);
  return rv;
}
export const ravineAt = ravine;

//
const MS = LAND.masses.map((m, i) => {
  const r = (m.az * Math.PI) / 180,
    fx = Math.cos(r),
    fz = Math.sin(r);
  //
  const h = (q) => hash(i, q, 21) - 0.5;
  const faces = [
    [0.15 * h(1), m.b],
    [0.6 + 0.4 * h(2), m.b * 0.75 + m.a * 0.4],
    [-0.55 - 0.4 * h(3), m.b * 0.7 + m.a * 0.45],
    [1.45 + 0.4 * h(4), m.a],
    [-1.5 - 0.4 * h(5), m.a * 0.9],
    [3.14, m.b * 3],
    [2.3, m.a * 1.6],
    [-2.3, m.a * 1.6],
  ].map(([t, o]) => [Math.cos(r + t), Math.sin(r + t), o]);
  return {
    ...m,
    west: m.name.startsWith('west'),
    fx,
    fz,
    faces,
    tx: (hash(i, 3) - 0.5) * 0.3,
    ty: 0.15 + 0.2 * hash(i, 4),
    R: Math.max(m.a, m.b) * 3.2 + 40,
    c: 12 + 14 * hash(i, 6),
  };
});
function massAt(m, x, z) {
  const dx = x - m.x,
    dz = z - m.z;
  if (dx > m.R || dx < -m.R || dz > m.R || dz < -m.R) return -1e9;
  let o = -1e9;
  for (const f of m.faces) o = smax(o, dx * f[0] + dz * f[1] - f[2], 3);
  const along = dx * m.fx + dz * m.fz,
    across = -dx * m.fz + dz * m.fx;
  const top = m.y - m.ty * along + m.tx * across;
  if (o <= 0) return top - 1.5 * ss(-2.5, 0, o);
  //
  const c = m.c,
    run = c / m.k;
  return top - 1.5 - (o < run ? o * m.k : c + (o - run) * 0.8);
}

//
//
function cliff(o, tal, riser, tread, steep, ph) {
  if (o <= 0) return 0;
  const tr = tal / 0.8;
  if (o < tr) return o * 0.8;
  let q = o - tr,
    h = tal;
  for (let i = 0; i < 6; i++) {
    const r = riser * (i === 0 ? 1.25 : 0.75 + 0.5 * hash(i, ph | 0, 7)),
      run = r / steep;
    if (q < run) return h + q * steep;
    q -= run;
    h += r;
    const t = tread * (0.5 + hash(i, ph | 0, 8));
    if (q < t) return h + q * 0.25;
    q -= t;
    h += t * 0.25;
  }
  return h + q * steep;
}

//
const JA = [0.94, -0.34],
  JB = [0.42, 0.91];
function joint(x, z, size, seed) {
  const a = (x * JA[0] + z * JA[1]) / size,
    b = (x * JB[0] + z * JB[1]) / (size * 1.6);
  const wa = a + 0.45 * Math.sin(a * 1.3 + seed),
    ia = Math.floor(wa),
    fa = wa - ia;
  const wb = b + hash(ia, seed, 1) * 5,
    ib = Math.floor(wb),
    fb = wb - ib;
  jo.v = hash(ia, ib, seed) * 2 - 1;
  jo.e = Math.min(fa, 1 - fa, fb * 1.6, (1 - fb) * 1.6) * size;
  jo.f = fa;
  return jo;
}
const jo = { v: 0, e: 0, f: 0 };

const info = { k: 0, rock: 0, scree: 0, bed: 0, lock: 0, open: 0, wood: 0 };

const wW = P.towerW,
  wE = P.towerE;
const yW = tab(PY, (wW[0] + wW[1]) / 2),
  yE = tab(PY, (wE[0] + wE[1]) / 2);
//
const inW = P.riverS - wW[1],
  inE = wE[0] - P.riverS;

//
export function formAt(x, z, g, h0, s, lat, fine) {
  const I = info;
  I.k = I.rock = I.scree = I.bed = I.lock = I.open = I.wood = 0;
  const rx = zt(RX, z),
    rh = zt(RH, z),
    d = (x - rx) * zt(CS, z),
    ad = Math.abs(d),
    e = ad - rh,
    west = d < 0;
  const al = Math.abs(lat),
    down = lat > 0;
  //
  let k =
    ss(WIN.z0, WIN.z0 + 70, z) *
    (1 - ss(WIN.z1 - 110, WIN.z1, z)) *
    (1 - ss(WIN.x1 - 90, WIN.x1, x)) *
    ss(WIN.x0, WIN.x0 + 40, x);
  k *= 1 - ss(P.s1 + 10, P.s1 + 50, s) * (1 - ss(10, 60, al));
  //
  const guard = (1 - ss(-50, -40, x + 0.25 * Math.max(0, z - 40))) * ss(16, 26, z) * (1 - ss(110, 170, z));
  k *= 1 - guard;
  k *= ss(P.s0 - 12, P.s0 - 2, s);
  if (k <= 0) return g;
  const zw = e < 30 ? X.warp(z, clamp(d, -40, 40)) : z;
  const wy = zt(WL, zw);
  const n1 = N1.n2(x / 60, z / 60),
    n2 = N2.n2(x / 23, z / 23),
    n3 = fine ? N3.n2(x / 7, z / 7) : 0;
  //
  const widen =
    z > F0.z1 - 4 && z < F1.z0 ? (4 + 1.0 * n2) * ss(F0.z1 - 4, F0.z1 + 6, z) * (1 - ss(F1.z0 - 22, F1.z0 - 8, z)) : 0;
  if (e < widen) {
    const u = sat((widen - e) / (rh + widen)),
      sq = Math.sqrt(u);
    let dep = 0.3 + (1.4 + 0.07 * rh) * sq;
    for (const f of P.falls) {
      const q = zw - f.z0,
        drop = f.y0 - f.y1,
        len = f.z1 - f.z0;
      if (q > -30 && q < 0) {
        const c1 = (d / f.half - 0.25) / 0.3,
          c2 = (d / f.half + 0.55) / 0.14;
        dep = mix(dep, 0.35 + 0.35 * sq + 1.3 * Math.exp(-c1 * c1) + 0.7 * Math.exp(-c2 * c2), ss(-30, -6, q));
      }
      if (q >= 0 && q < len) {
        const t = q / len,
          fall = drop * t,
          rockDrop = (drop + 1) * ss(0.15, 0.6, t);
        dep = 0.4 + 0.9 * sq + Math.max(0, rockDrop - fall) + 1.5 * sq * ss(0.4, 1, t);
      }
      const r = zw - f.z1;
      if (r >= 0 && r < 60) dep += Math.min(6, drop * 0.2) * sq * (1 - ss(5, 20 + drop, r));
    }
    for (const r of X.runs) {
      const q = zw - r.z;
      if (q > -8 && q < r.len + 10) {
        const b = ss(-8, 2, q) * (1 - ss(r.len - 2, r.len + 10, q)),
          c = (d / rh - r.lane) / 0.3;
        dep = mix(dep, Math.min(dep, 0.4 + 0.5 * sq + 1.1 * Math.exp(-c * c)), b);
      }
    }
    I.k = k;
    I.bed = 1;
    I.lock = 1;
    I.open = 1;
    return mix(g, wy - dep, k);
  }
  const hw = tab(HW, s),
    py = tab(PY, s);
  const onDeck = ss(P.s0 - 8, P.s0 - 3, s) * (1 - ss(P.s1 + 3, P.s1 + 10, s));
  const away = Math.max(0, al - hw);
  const hold = (1 - ss(hw, hw + 2.5, al)) * onDeck;
  const inSpan = ss(P.span[0] + 1.2, P.span[0] + 3, s) * (1 - ss(P.span[1] - 3, P.span[1] - 1.2, s));
  //
  const dh = x - HC;
  //
  const sillZ = lipT(1, d) + (west ? -0.2 : 0.3) * Math.max(0, ad - F1.half) + 3 * n2 * ss(0, 10, e);
  const sillNear = 1 - ss(8, 40, e);
  const sill = ss(-1.2 - 10 * (1 - sillNear), 3 + 50 * (1 - sillNear), z - sillZ);
  const zc = clamp(z, F1.z0 - 60, F1.z0);
  const lowW =
    z < F1.z0 - 60
      ? zt(WL, Math.max(z, F0.z1))
      : z > F1.z1 + 60
        ? zt(WL, z)
        : mix(zt(WL, zc), zt(WL, Math.max(z, F1.z1)), sill);
  //
  const pinch = Math.exp(-(((z - F1.z0 - 1) / 10) ** 2));
  const back = ss(-12, -24, lat);
  let fw;
  if (west) {
    fw = mix(inW - 1, inW + 18, back);
    fw += ss(12, 26, lat) * 16 + ss(22, 44, lat) * 20 + Math.max(0, z - 30) * 0.6;
  } else {
    fw = mix(inE - 1, inE + 17, back);
    fw += ss(12, 26, lat) * 16 + ss(22, 55, lat) * 18 + ss(F1.z0 + 10, F1.z0 + 150, z) * 50;
    fw -= 2 * pinch;
  }
  fw = Math.max(fw, rh + 2.5);
  const ds = x - zt(RS, z);
  const dd = Math.abs(mix(d, ds, ss(10, 50, e)));
  const o = dd - fw + (3 * n1 + 1 * n2) * ss(14, 30, al);
  let floor =
    lowW +
    0.5 +
    0.12 * Math.min(Math.max(0, e - widen), 10) +
    0.12 * Math.max(0, e - 10) +
    1.0 * n2 * ss(4, 14, e) +
    0.3 * n3 * ss(1, 5, e);
  const sillK = (1 - ss(6, 30, e)) * Math.exp(-(((z - sillZ + 4) / 11) ** 2));
  floor += sillK * (3 + 2.5 * n2 + 2 * jv0(x, z)) * ss(0, 5, e);
  let y,
    rock = 0,
    scree = 0,
    wood = 0;
  const J = joint(x + 4 * n2, z + 4 * n1, 18, 11),
    jv = J.v;
  const upper = F0.y0;
  if (!down) {
    //
    const ob = bowl(dh, z) + (1.5 * jv + 0.8 * n2) * ss(0, 6, e);
    const side = Math.abs(dh) - F0.half;
    //
    const rimY = upper + 1.5 + 3 * ss(0, 14, side) + ((west ? yW : yE) - upper - 4.5) * ss(10, 24, side);
    const bowlH = Math.max(10, rimY - floor);
    const wall = floor + cliff(ob + 4, 1 + 2.5 * sat(n2 + 0.5), bowlH * 0.85, 2 + 3 * sat(n1 + 0.5), 8, 3);
    const uz = F0.z0 - z;
    const ua = Math.abs(ds) - rh;
    const ou = upperBowl(dh, z, ds) + 3 * n1 + 3 * jv;
    const shelf = upper + 1.2 + 0.1 * Math.max(0, ua) + 1.5 * n2 * ss(0, 10, ua);
    const ax = ss(0, 40, ua);
    const crest = (west ? mix(upper + 34, -14, ax) : mix(upper + 36, -28, ax)) - 36 * ss(75, 160, uz);
    const rise = Math.max(6, crest - shelf);
    let up = shelf + cliff(ou, 2 + 5 * sat(n2 + 0.5), rise * 0.72, 4 + 5 * sat(n1 + 0.5), 5, west ? 5 : 9);
    up = smin(up, Math.max(crest, shelf + 2) + 5 * n1 + 0.1 * Math.max(0, ou), 5);
    const env = tab(PE, s + (west ? -1 : 1) * Math.min(away, 80) * 0.15);
    let body = Math.min(
      smax(env + (west ? -0.35 : 0.04) * away - 0.3 * Math.max(0, away - 100), g, 8),
      Math.max(g, env + 10),
    );
    let land = mix(up, smax(up, body, 6), ss(12, 50, ou));
    const lead = (1 - ss(0, 14, away)) * (1 - inSpan);
    land = mix(land, env - 0.1 * away, lead * 0.9);
    land = Math.max(land, Math.min(rimY, wall));
    const cap = ob < 0 ? wall : Math.max(wall, rimY + ob * (0.5 + 3 * ss(0, 12, ob)));
    //
    const cut = Math.min(land, cap, Math.max(g, Math.min(py, g + 30 * (1 - ss(0, 12, away)))));
    y = mix(py, cut, Math.max(ss(0, 4, away), inSpan));
    rock = Math.max(0.9 * (1 - ss(20, 70, uz + 25 * n1)), 0.7 * (1 - ss(20, 50, ou)));
    wood = 0.9;
  } else if (west) {
    //
    const env = tab(PS, s);
    const root = sat((wW[0] - 22 - s) / 16);
    const face = Math.max(0, env - floor);
    const a2 = Math.max(0, away - (0.5 + 2 * root) * (0.5 + 0.5 * jv));
    const c1 = face * mix(0.95, 0.6, root);
    let sh = env - Math.min(a2 * 7, c1);
    const a3 = Math.max(0, a2 - c1 / 7 - 1.5 - 1.5 * n2);
    sh -= Math.min(a3 * 5, face * 0.25) + Math.max(0, a3 - face * 0.05) * 1.2;
    y = Math.min(sh, py + 0.5);
    for (let i = 0; i < MS.length; i++)
      if (MS[i].west) y = Math.max(y, Math.min(massAt(MS[i], x + n2, z + n2) - Math.max(0, away - 8) * 2, py));
    const reach = 4 + 10 * root + 4 * N1.n2(s / 14, 3.3);
    const tal = floor + Math.max(0, reach - away) * 0.65 + 1.5 * n2 * ss(reach, reach - 10, away);
    scree = ss(0, 2.5, tal - y);
    y = smax(y, tal, 3);
    const keep = smax(floor, Math.min(h0, floor + Math.max(0, o - 10) * 0.45 + Math.max(0, o - 30) * 1.5), 3);
    y = smax(y, keep, 3);
    y = mix(py, y, ss(0, 1.5, away));
    rock = 1 - scree * 0.7;
    wood = 0.6 * ss(40, 100, away);
  } else {
    //
    const t = sat((s - wE[0]) / (P.s1 - wE[0]));
    const env = Math.min(tab(PE, s - away * 0.08), tab(PE, s));
    const len = 45 + 70 * t + 12 * n1;
    const base = Math.max(floor, Math.min(g, h0, floor + 0.1 * Math.max(0, o) + 0.25 * Math.max(0, o - 60)));
    const H = Math.max(0, env - base);
    const a2 = Math.max(0, away - 0.5 - 1.5 * sat(0.5 + 0.5 * jv));
    const c1 = Math.min(H * 0.6, 18 + 12 * sat(n1 + 0.5));
    let drop = Math.min(a2 * 5, c1);
    const rest = H - c1,
      a3 = Math.max(0, a2 - c1 / 5);
    let q = sat(a3 / len + 0.06 * n2 * ss(0, 20, a3));
    const st = q * 2 + 0.3 * n1,
      si = Math.floor(st),
      sf = st - si;
    q = mix(q, sat((si + ss(0.4, 0.7, sf) * 0.7 + sf * 0.3 - 0.3 * n1) / 2), 0.6);
    drop += rest * Math.pow(q, 0.75);
    y = env - drop;
    let my = -1e9;
    for (let i = 0; i < MS.length; i++)
      if (!MS[i].west) {
        const v = massAt(MS[i], x + 2 * n2 + jv, z + 2 * n2 - jv);
        if (v > my) my = v;
      }
    //
    my = Math.min(my, env - 16 + 0.05 * away);
    const lim = floor + cliff(o + 2 * jv, 2 + 4 * sat(n1 + 0.5), 22, 8, 5, 4);
    y = smin(smax(y, my, 3), lim, 3);
    y = smax(y, base, 4);
    y = Math.min(y, Math.max(g, base) + 200 * (1 - ss(10, 30, away)));
    y = Math.min(y, py);
    y = mix(py, y, ss(0, 1.5, away));
    rock = 1 - 0.5 * ss(0.55, 1, t);
    wood = 0.5 + 0.3 * t;
  }
  //
  if (!west && x > CX + 20) {
    const r = ravine(x + 4 * n2, z + 4 * n2);
    if (r.d < 110) {
      const ro = Math.max(0, r.d - r.w);
      const fl = r.y + 0.12 * r.d + 0.6 * n3;
      const cut =
        fl +
        cliff(ro + 2.5 * jv * ss(0, 5, ro), 5 + 3 * n1 + 1, 16, 6, 2.6, 6) +
        Math.max(0, ro - 30) * 2 +
        (down ? 0 : ro * 0.8);
      const rk = ss(0.5, 3, r.t) * ss(0, 10, away);
      const c2 = smin(y, Math.max(cut, floor), 3);
      if (c2 < y) {
        scree = Math.max(scree, (1 - ss(2, 10, ro)) * rk * 0.8);
        rock = Math.max(rock, rk * (1 - ss(25, 60, ro)));
        y = mix(y, c2, rk);
      }
    }
  }
  //
  let held = py;
  if (inSpan > 0) {
    //
    const lip = west ? yW : yE,
      below = lip - py;
    //
    const into = west ? s - (wW[1] + 2.2) : wE[0] - 2.2 - s;
    const jog = 0.5 * N2.n2(lat / 12, west ? 3.3 : 7.7);
    const sheer = lip - 6 - Math.max(0, into + jog) * 12;
    held = mix(py, Math.min(py, sheer), ss(-0.2, 0.4, into + jog));
    held = Math.max(held, Math.min(py, lowW - 1.5));
    held = mix(held, Math.max(held, Math.min(py, lowW + 0.3)), 1);
  } else held = py + 0.25 * n3;
  const holdK = Math.max(hold, inSpan * (1 - ss(hw, hw + 4, al)));
  y = mix(y, held, holdK);
  if (holdK > 0.5) {
    rock = 1;
    scree = 0;
    wood = 0;
  }
  //
  {
    const cor =
      ss(CX - 26, CX - 14, x) *
      (1 - ss(CX + 36, CX + 50, x)) *
      ss(F1.z0 - 14, F1.z0 - 4, z) *
      (1 - ss(F1.z0 + 105, F1.z0 + 130, z));
    if (cor > 0) y = mix(y, Math.min(y, Math.max(floor, lowW + 6 + 0.15 * Math.max(0, e))), cor);
  }
  //
  const eb = e - widen;
  const bank = wy + 0.35 + 0.12 * Math.min(eb, 10) - Math.max(0, eb - 10) * 0.6;
  if (e < 40) y = Math.max(y, bank);
  //
  if (onDeck > 0 && al < 60) y = Math.min(y, Math.max(py, tab(RY, s) - 3 - 0.1 * away) + 200 * (1 - onDeck));
  I.k = k;
  I.lock = Math.max(hold, 1 - ss(2, 8, e));
  I.bed = (1 - ss(3, 9, e + 3 * n2)) * (1 - ss(1.5, 4, y - wy)) * (1 - sillK);
  I.open = (1 - ss(west ? 45 : 30, west ? 75 : 50, e + 12 * n1)) * (down ? 1 : 0.9 * (1 - ss(50, 110, F0.z0 - z)));
  if (down && !west) I.open = Math.max(I.open, 0.7 * (1 - ss(120, 200, away)) * (1 - ss(P.span2[1], P.s1, s)));
  I.rock = sat(rock);
  I.scree = sat(scree);
  I.wood = wood;
  return mix(g, y, k);
}
export { info as formInfo };

//
export function shapeLand(gi, H, H0, F, n, half) {
  if (!P) return;
  const cell = (2 * half) / n,
    Xc = (i) => -half + (i + 0.5) * cell;
  const i0 = Math.max(0, Math.floor((WIN.x0 + half) / cell)),
    i1 = Math.min(n, Math.ceil((WIN.x1 + half) / cell));
  const j0 = Math.max(0, Math.floor((WIN.z0 + half) / cell)),
    j1 = Math.min(n, Math.ceil((WIN.z1 + half) / cell));
  //
  const st = gi === 0 ? 8 : 1,
    cx = Math.ceil((i1 - i0) / st) + 2,
    cz = Math.ceil((j1 - j0) / st) + 2;
  const LS = new Float32Array(cx * cz),
    LL = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const q = L.trackProject(Xc(i0 + i * st), Xc(j0 + j * st));
      LS[j * cx + i] = q[0];
      LL[j * cx + i] = q[1];
    }
  const Wd = (F.xwood = new Float32Array(n * n)),
    Lk = (F.xland = new Float32Array(n * n));
  const fr = (i, j) => {
    const fi = (i - i0) / st,
      fj = (j - j0) / st,
      a = fi | 0,
      b = fj | 0,
      u = fi - a,
      v = fj - b,
      c = b * cx + a;
    q2[0] = (LS[c] * (1 - u) + LS[c + 1] * u) * (1 - v) + (LS[c + cx] * (1 - u) + LS[c + cx + 1] * u) * v;
    q2[1] = (LL[c] * (1 - u) + LL[c + 1] * u) * (1 - v) + (LL[c + cx] * (1 - u) + LL[c + cx + 1] * u) * v;
    return q2;
  };
  const q2 = [0, 0],
    I = info;
  const put = (k, y) => {
    const w = I.k;
    if (w <= 0) return;
    H[k] = y;
    Lk[k] = w;
    Wd[k] = I.wood;
    F.xk[k] = Math.max(F.xk[k], w);
    F.xrock[k] = mix(F.xrock[k], I.rock, w);
    F.xscree[k] = mix(F.xscree[k], I.scree, w);
    F.xopen[k] = mix(F.xopen[k], I.open, w);
    F.w[k] = Math.max(F.w[k], w);
    F.floor[k] *= 1 - w;
    F.wall[k] = Math.max(F.wall[k], w * 0.6);
    F.rock[k] = mix(F.rock[k], I.rock, w);
    F.bed[k] = mix(F.bed[k], I.bed, w);
    F.lock[k] = mix(F.lock[k], I.lock, w);
  };
  if (gi > 0) {
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const k = j * n + i,
          q = fr(i, j);
        put(k, formAt(Xc(i), Xc(j), H[k], H0[k], q[0], q[1], false));
      }
    return;
  }
  //
  const G = H.slice(),
    mx = ((i1 - i0) >> 1) + 2,
    mz = ((j1 - j0) >> 1) + 2,
    C = new Float32Array(mx * mz),
    A = new Float32Array(mx * mz * 7);
  for (let b = 0; b < mz; b++)
    for (let a = 0; a < mx; a++) {
      const i = Math.min(n - 1, i0 + a * 2),
        j = Math.min(n - 1, j0 + b * 2),
        k = j * n + i,
        q = fr(i, j),
        c = b * mx + a;
      C[c] = formAt(Xc(i), Xc(j), G[k], H0[k], q[0], q[1], true) - G[k];
      A.set([I.k, I.rock, I.scree, I.bed, I.lock, I.open, I.wood], c * 7);
    }
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const a = (i - i0) >> 1,
        b = (j - j0) >> 1,
        u = ((i - i0) & 1) * 0.5,
        v = ((j - j0) & 1) * 0.5,
        c = b * mx + a,
        k = j * n + i,
        o = c * 7;
      if (A[o] <= 0 && A[o + 7] <= 0 && A[o + mx * 7] <= 0) continue;
      const x = Xc(i),
        z = Xc(j);
      if (u || v) {
        const q = fr(i, j),
          e = Math.abs(x - zt(RX, z)) - zt(RH, z);
        if ((Math.abs(q[1]) < 22 && q[0] > P.s0 - 10 && q[0] < P.s1 + 10) || e < 6) {
          put(k, formAt(x, z, G[k], H0[k], q[0], q[1], true));
          continue;
        }
      }
      I.k = A[o];
      I.rock = A[o + 1];
      I.scree = A[o + 2];
      I.bed = A[o + 3];
      I.lock = A[o + 4];
      I.open = A[o + 5];
      I.wood = A[o + 6];
      put(k, G[k] + (C[c] * (1 - u) + C[c + 1] * u) * (1 - v) + (C[c + mx] * (1 - u) + C[c + mx + 1] * u) * v);
    }
}

export function coverLand(gi, H, F, I, n, half) {
  if (!F.xland) return;
  const cell = (2 * half) / n,
    st = Math.max(1, Math.round(2.5 / cell)),
    sb = Math.max(2, Math.round(9 / cell));
  for (let j = sb; j < n - sb; j++)
    for (let i = sb; i < n - sb; i++) {
      const k = j * n + i,
        w = F.xland[k];
      if (w <= 0) continue;
      const x = -half + (i + 0.5) * cell,
        z = -half + (j + 0.5) * cell;
      const sl = hyp(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * cell);
      const broad = hyp(H[k + sb] - H[k - sb], H[k + sb * n] - H[k - sb * n]) / (2 * sb * cell);
      const nz = N2.n2(x / 18, z / 18),
        nb = N1.n2(x / 45 + 9, z / 45);
      const lock = F.lock[k] * (1 - F.bed[k]);
      let r = Math.max(
        ss(0.95, 1.5, sl + 0.2 * nz),
        F.xrock[k] * ss(0.35, 0.8, broad + 0.25 * nb + 0.3 * (F.xrock[k] - 0.7)),
        lock * 0.9 * F.xrock[k],
      );
      //
      r *= 1 - 0.6 * (1 - ss(0.3, 0.6, sl)) * ss(-0.1, 0.3, nz) * (1 - lock);
      const sc = sat(F.xscree[k]) * (1 - r);
      const bed = F.bed[k];
      I.vrock[k] = mix(I.vrock[k], sat(r) * (1 - bed), w);
      I.vscree[k] = mix(I.vscree[k], sc * (1 - bed), w);
      I.vgrav[k] = mix(I.vgrav[k], bed, w);
      const clump = ss(-0.35, 0.1, N3.n2(x / 26, z / 26) + 0.5 * nb);
      const f =
        sat(1.3 * F.xwood[k] * clump) * (1 - sat(r * 1.2 + sc)) * (1 - bed) * (1 - 0.95 * F.xopen[k]) * (1 - lock);
      I.vfor[k] = mix(I.vfor[k], f, w);
      I.vstat[k] = mix(I.vstat[k], Math.min(I.vstat[k] || 0.7, 0.75), w);
    }
}
