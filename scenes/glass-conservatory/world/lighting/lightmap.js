import * as LAYOUT from '../layout.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function sunFromAngles(elDeg = 34, azDeg = 60) {
  const e = (elDeg * Math.PI) / 180,
    a = (azDeg * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

export const SHELL = {
  wallT: 0.6,
  wallOver: 0.3,
  wallRise: 0.15,
  plinthIn: 0.1,
  plinthOut: 0.22,
  sill: 0.05,
  wingPlinth: 0.7,
  wingEnd: 1.25,
  partOver: 0.2,
  cap: 0.12,
  reveal: 0.03,
  gutter: 0.28,
  bars: 0.25,
  barsWing: 0.2,
  girder: 0.35,
  blinds: 0,
};

const TAU = Math.PI * 2;
export function hemiDirs(n = 80, twist = 0.3) {
  const d = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = Math.max(0.02, (i + 0.5) / n),
      r = Math.sqrt(1 - y * y),
      a = i * 2.399963229728653 + twist;
    d[i * 3] = r * Math.cos(a);
    d[i * 3 + 1] = y;
    d[i * 3 + 2] = r * Math.sin(a);
  }
  return d;
}

export function makeLightMap(opts = {}) {
  const W = opts.layout || LAYOUT,
    L = W.L;
  const S = { ...SHELL };
  for (const k in S) if (typeof L[k] === 'number') S[k] = L[k];
  if (typeof L.wPlinth === 'number') S.wingPlinth = L.wPlinth;
  if (typeof L.wEnd === 'number') S.wingEnd = L.wEnd;
  Object.assign(S, W.LIGHT_SHELL || {}, opts.shell || {});
  if (opts.bars != null) {
    S.bars = opts.bars;
    S.barsWing = opts.bars;
  }
  if (opts.barsWing != null) S.barsWing = opts.barsWing;
  const blindList = Array.isArray(opts.blinds) ? opts.blinds : null;
  if (opts.blinds != null)
    S.blinds = blindList ? (opts.blindOpacity ?? 0.85) : opts.blinds === true ? 0.85 : +opts.blinds || 0;
  const sunDir = norm(opts.sunDir || W.SUN_DIR || sunFromAngles());
  const [sx, sy, sz] = sunDir;
  const cell = Math.max(0.2, opts.cell ?? 1.0);
  const cosMix = opts.skyCosine ?? 0.5;
  const sunW = opts.sunWeight ?? 0.4,
    gain = opts.gain ?? 1.3,
    bounce = opts.bounce ?? 0.1;
  const leanSun = opts.leanSun ?? 0.35;
  const soft = opts.soft ?? 0,
    softN = soft > 0 ? Math.max(2, opts.softRays ?? 6) : 1;
  const useShafts = opts.shafts ?? true,
    shafts = opts.shaftList || W.SHAFTS || [];
  const defOpacity = opts.opacity ?? 0.9;
  const hasWing = L.wz0 != null && L.wz1 - L.wz0 > 0.1 && L.wx1 - L.wx0 > 0.1;
  const zMid = hasWing ? (L.z0 + L.wz1) / 2 : L.z0;
  const roofAt = W.roofAt || ((x, z) => (hasWing && z < zMid ? W.wingRoof(x) : W.mainRoof(x)));
  const groundH = W.groundH || (() => 0);
  const RN = 256;
  function room(x0, x1, z0, z1, bars) {
    const zc = (z0 + z1) / 2,
      tab = new Float64Array(RN + 1),
      nrm = new Float64Array((RN + 1) * 2),
      dx = (x1 - x0) / RN;
    let top = -1e9;
    for (let i = 0; i <= RN; i++) {
      tab[i] = roofAt(x0 + i * dx, zc);
      top = Math.max(top, tab[i]);
    }
    for (let i = 0; i <= RN; i++) {
      const a = Math.max(0, i - 8),
        b = Math.min(RN, i + 8),
        s = (tab[b] - tab[a]) / ((b - a) * dx),
        l = Math.hypot(1, s);
      nrm[i * 2] = -s / l;
      nrm[i * 2 + 1] = 1 / l;
    }
    const k = -Math.log(Math.max(1e-3, 1 - sat(bars)));
    return {
      x0,
      x1,
      z0,
      z1,
      g0: z0,
      g1: z1,
      inv: 1 / dx,
      tab,
      nrm,
      top,
      k,
      tk: new Float64Array(RN + 1).fill(k),
      wing: false,
    };
  }
  const M0 = room(L.x0, L.x1, L.z0, L.z1, S.bars);
  const M1 = hasWing ? room(L.wx0, L.wx1, L.wz0, L.wz1, S.barsWing) : null;
  if (M1) {
    M0.g0 = zMid;
    M1.g1 = zMid;
    M1.wing = true;
  }
  if (S.girder > 0 && S.bars > 0 && W.COLUMNS?.length)
    for (let i = 0; i <= RN; i++) {
      const x = L.x0 + i / M0.inv;
      let g = 0;
      for (const c of W.COLUMNS) g = Math.max(g, smooth(1.3, 0.3, Math.abs(x - c[0])));
      M0.tk[i] += -Math.log(1 - sat(S.girder)) * g * Math.min(1, S.bars / SHELL.bars);
    }
  const rooms = M1 ? [M0, M1] : [M0];
  const roof = (R, x) => {
    let f = (x - R.x0) * R.inv;
    if (f <= 0) return R.tab[0];
    if (f >= RN) return R.tab[RN];
    const i = f | 0;
    f -= i;
    const t = R.tab;
    return t[i] + (t[i + 1] - t[i]) * f;
  };
  const wallTop = (L.wallTop ?? M0.tab[0]) + S.wallRise;
  const solids = [],
    box = (x0, x1, z0, z1, y1, y0 = -100) => {
      if (x1 > x0 && z1 > z0) solids.push(x0, x1, z0, z1, y1, y0);
    };
  const pi = S.plinthIn,
    po = S.plinthOut,
    hE = (L.plinth ?? 0) + S.sill,
    partTop = L.partBrick ?? (hasWing ? M1.top : hE);
  box(L.x0 - S.wallT, L.x0, (hasWing ? L.wz0 : L.z0) - S.wallOver, L.z1 + S.wallOver, wallTop);
  box(L.x1 - pi, L.x1 + po, L.z0, L.z1 + po, hE);
  box(L.x0, L.x1 + po, L.z1 - pi, L.z1 + po, hE);
  if (S.gutter > 0) box(L.x0, L.x0 + S.gutter, zMid, L.z1, M0.tab[0] + 0.15, M0.tab[0] - 0.1);
  if (M1) {
    if (Math.abs(L.wx0 - L.x0) > 0.05) box(L.wx0 - S.wallT, L.wx0, L.wz0 - S.wallOver, L.wz1, M1.tab[0] + S.wallRise);
    box(L.wx1 - pi, L.wx1 + po, L.wz0 - po, L.wz1, S.wingPlinth + S.sill);
    box(L.wx0, L.wx1 + po, L.wz0 - po, L.wz0 + pi, S.wingEnd + S.sill);
  } else box(L.x0, L.x1 + po, L.z0 - po, L.z0 + pi, partTop);
  for (const b of [...(W.LIGHT_BOXES || []), ...(opts.boxes || [])])
    box(b.min[0], b.max[0], b.min[2], b.max[2], b.max[1], b.min[1]);
  if (opts.fountain && W.FONT) {
    const F = W.FONT,
      r = F.pierR * 0.8,
      back = F.dir ? 0.15 : 0,
      cx = F.pier[0] - back * (F.dir?.[0] || 0),
      cz = F.pier[1] - back * (F.dir?.[1] || 0);
    box(cx - r, cx + r, cz - r, cz + r, F.pierH);
  }
  const sorted = [];
  for (let i = 0; i < solids.length; i += 6) sorted.push(solids.slice(i, i + 6));
  sorted.sort((a, b) => a[4] - b[4]);
  const low = sorted.filter((b) => b[4] < 1.6),
    lowTop = low.length ? low[low.length - 1][4] : -1e9,
    nLow = low.length * 6;
  const B = Float64Array.from(sorted.flat()),
    nB = B.length;
  const cols = Float64Array.from(opts.columns ? (W.COLUMNS || []).flat() : []),
    colR2 = (W.COLUMN_R ?? 0.1) ** 2,
    nC = cols.length;
  const px0 = L.x0 - 0.1,
    px1 = L.x1 + S.partOver,
    pz0 = hasWing ? L.wz1 : 0,
    pz1 = L.z0;
  const ax = L.archX ?? 0,
    ar = L.archHW ?? 0,
    asp = L.archSpring ?? 0;
  const stdArch = (x, y) => {
    const d = x - ax,
      e = y - asp;
    return d > -ar && d < ar && (e < 0 || d * d + e * e < ar * ar);
  };
  let inArch = stdArch;
  if (M1 && W.inArch && ar > 0) {
    const AM = 112,
      w = ar * 1.6,
      m = new Uint8Array(AM * AM);
    let diff = 0;
    for (let j = 0; j < AM; j++)
      for (let i = 0; i < AM; i++) {
        const x = ax - w + ((i + 0.5) / AM) * 2 * w,
          y = ((j + 0.5) / AM) * partTop,
          v = !!W.inArch(x, y, zMid, 0);
        m[j * AM + i] = v ? 1 : 0;
        if (v !== stdArch(x, y)) diff++;
      }
    if (diff > 16)
      inArch = (x, y) => {
        const i = Math.floor(((x - ax + w) / (2 * w)) * AM),
          j = Math.max(0, Math.floor((y / partTop) * AM));
        return i >= 0 && i < AM && j < AM && m[j * AM + i] === 1;
      };
  }
  const custom = opts.transmit || W.lightTransmit || null;
  const SH = Float64Array.from(shafts.flatMap((s) => [s.at[0], s.at[1], s.at[2], s.r])),
    nS = SH.length;
  function shaftD(x, y, z, t0 = 0.3) {
    let best = 99;
    for (let i = 0; i < nS; i += 4) {
      const dx = x - SH[i],
        dy = y - SH[i + 1],
        dz = z - SH[i + 2],
        t = dx * sx + dy * sy + dz * sz;
      const d = Math.max(Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) - SH[i + 3], t0 - t);
      if (d < best) best = d;
    }
    return best;
  }
  const roofShade = opts.roofShade || null;
  let blindX = null,
    nBl = 0;
  if (S.blinds > 0 && L.ridgeX != null) {
    nBl = Math.max(1, Math.round((L.z1 - L.z0) / (L.bay || 3))) * 2;
    blindX = new Float64Array(nBl);
    const drawn = blindList || [0.55, 0.95, 0.4, 0.95, 0.8, 0.9],
      xa = L.ridgeX + 0.4,
      xb = L.x1 - 0.3,
      N = 120,
      arc = [0];
    const xs = (i) => xa + (xb - xa) * Math.sin(((i / N) * Math.PI) / 2) ** (2 / 2.2);
    for (let i = 1; i <= N; i++)
      arc.push(arc[i - 1] + Math.hypot(xs(i) - xs(i - 1), roof(M0, xs(i)) - roof(M0, xs(i - 1))));
    for (let b = 0; b < nBl; b++) {
      const len = drawn[(b >> 1) % drawn.length] * 0.95 * arc[N],
        w = (L.z1 - L.z0) / nBl;
      let i = 0;
      scan: for (; i < N && arc[i] < len; i++)
        for (let q = 0.1; q < 1; q += 0.16)
          if (shaftD(xs(i), roof(M0, xs(i)) - 0.32, L.z0 + (b + q) * w, 0.6) < 0.5) {
            i = Math.max(0, i - 3);
            break scan;
          }
      blindX[b] = arc[i] > 0.4 ? xs(i) : -1e9;
    }
  }
  const shaded = !!(blindX || roofShade);
  let t0 = 0,
    t1 = 0,
    ix = 0,
    iy = 0,
    iz = 0;
  function clip(x, y, z, x0, x1, z0, z1, y1, y0) {
    let a = (x0 - x) * ix,
      b = (x1 - x) * ix,
      lo = a < b ? a : b,
      hi = a < b ? b : a;
    if (hi <= 0) return false;
    a = (z0 - z) * iz;
    b = (z1 - z) * iz;
    let c = a < b ? a : b,
      d = a < b ? b : a;
    if (c > lo) lo = c;
    if (d < hi) hi = d;
    if (hi <= lo) return false;
    hi = Math.min(hi, (y1 - y) * iy);
    lo = Math.max(lo, (y0 - y) * iy);
    t0 = lo;
    t1 = hi;
    return hi > lo && hi > 0;
  }
  const under = (R, t, x, y, dx, dy) => y + dy * t < roof(R, x + dx * t);
  const exitT = (R, a, b, x, y, dx, dy, n) => {
    for (let i = 0; i < n; i++) {
      const m = (a + b) * 0.5;
      if (under(R, m, x, y, dx, dy)) a = m;
      else b = m;
    }
    return a;
  };
  const obl = (c) => 0.35 + 0.65 / Math.max(0.3, Math.abs(c));
  const wallLoss = (R, hx, dx, dz) => R.k * obl(hx > R.x1 - 1e-3 || hx < R.x0 + 1e-3 ? dx : dz);
  const roofLoss = (R, hx, dx, dy) => {
    const i = clamp(((hx - R.x0) * R.inv) | 0, 0, RN);
    return R.tk[i] * obl(R.nrm[i * 2] * dx + R.nrm[i * 2 + 1] * dy);
  };
  function panes(R, x, y, z, dx, dy, dz) {
    if (!clip(x, y, z, R.x0, R.x1, R.g0, R.g1, R.top + 1e-3, -100)) return 1;
    const ta = t0 > 0 ? t0 : 0,
      tb = t1;
    const inA = under(R, ta, x, y, dx, dy),
      inB = under(R, tb, x, y, dx, dy);
    let loss = 0,
      T = 1;
    if (inA) {
      if (ta > 0 && !(R.wing && Math.abs(z + dz * ta - R.g1) < 1e-4)) loss += wallLoss(R, x + dx * ta, dx, dz);
    } else if (inB) loss += roofLoss(R, x + dx * (ta + tb) * 0.5, dx, dy);
    else {
      if (ta <= 0 || y + dy * ta > R.top - 0.05 || Math.abs(dx) * (tb - ta) < 1) return 1;
      let tm = -1;
      for (let i = 1; i < 8; i++) {
        const t = ta + (tb - ta) * i * 0.125;
        if (under(R, t, x, y, dx, dy)) {
          tm = t;
          break;
        }
      }
      return tm < 0 ? 1 : Math.exp(-2 * roofLoss(R, x + dx * tm, dx, dy));
    }
    if (inB) {
      const hx = x + dx * tb;
      if (!(R.wing && Math.abs(z + dz * tb - R.g1) < 1e-4) || hx > M0.x1 || y + dy * tb >= roof(M0, hx))
        loss += wallLoss(R, hx, dx, dz);
    } else {
      const t = exitT(R, ta, tb, x, y, dx, dy, shaded ? 10 : 4),
        hx = x + dx * t;
      loss += roofLoss(R, hx, dx, dy);
      if (shaded && !R.wing) {
        const hz = z + dz * t;
        if (blindX && hx > L.ridgeX + 0.4 && hx < blindX[clamp((((hz - L.z0) / (L.z1 - L.z0)) * nBl) | 0, 0, nBl - 1)])
          T *= 1 - S.blinds;
        if (roofShade) T *= roofShade(hx, hz);
      }
    }
    return T * Math.exp(-loss);
  }
  function trace(x, y, z, dx, dy, dz) {
    if (dy <= 1e-6) return 0;
    ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx);
    iy = 1 / dy;
    iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz);
    for (let o = y > lowTop ? nLow : 0; o < nB; o += 6) {
      if (y >= B[o + 4]) continue;
      if (clip(x, y, z, B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5])) return 0;
    }
    if (M1 && y < partTop && clip(x, y, z, px0, px1, pz0 - S.cap, pz1 + S.cap, partTop, -100)) {
      if (
        y + dy * t1 > partTop - 0.2 &&
        clip(x, y, z, px0, px1, pz0 - S.cap * 0.8, pz1 + S.cap, partTop, partTop - 0.2)
      )
        return 0;
      if (clip(x, y, z, px0, px1, pz0 - S.reveal, pz1 + S.reveal, partTop, -100)) {
        const a = t0 > 0 ? t0 : 0,
          b = t1;
        if (!inArch(x + dx * a, y + dy * a) || !inArch(x + dx * b, y + dy * b)) return 0;
      }
    }
    for (let i = 0; i < nC; i += 2) {
      const cx = cols[i] - x,
        cz = cols[i + 1] - z,
        h = dx * dx + dz * dz,
        t = h > 1e-9 ? Math.max(0, (cx * dx + cz * dz) / h) : 0;
      const ex = cx - dx * t,
        ez = cz - dz * t;
      if (ex * ex + ez * ez < colR2 && y + dy * t < roof(M0, cols[i])) return 0;
    }
    let T = y < M0.top ? panes(M0, x, y, z, dx, dy, dz) : 1;
    if (M1 && y < M1.top) T *= panes(M1, x, y, z, dx, dy, dz);
    return custom ? T * custom(x, y, z, dx, dy, dz) : T;
  }
  const NS = 8,
    STR = 4 + NS;
  for (const R of rooms) {
    R.nx = Math.max(3, Math.round((R.x1 - R.x0) / cell) + 1);
    R.nz = Math.max(3, Math.round((R.z1 - R.z0) / cell) + 1);
    R.ny = Math.max(3, Math.round(R.top / cell) + 1);
    R.cx = (R.x1 - R.x0) / (R.nx - 1);
    R.cz = (R.z1 - R.z0) / (R.nz - 1);
    R.cy = R.top / (R.ny - 1);
    R.lo = R.z0 + (R === M0 && M1 ? S.cap : pi) + 0.03;
    R.hi = R.z1 - (R === M1 ? S.cap : pi) - 0.03;
    R.g = new Float32Array(R.nx * R.nz);
    for (let j = 0; j < R.nz; j++)
      for (let i = 0; i < R.nx; i++) {
        const g = groundH(
          clamp(R.x0 + i * R.cx, R.x0 + 0.05, R.x1 - 0.05),
          clamp(R.z0 + j * R.cz, R.z0 + 0.05, R.z1 - 0.05),
        );
        R.g[j * R.nx + i] = Math.max(Number.isFinite(g) ? g : 0, L.water ?? -1);
      }
  }
  const ground = (R, x, z) => {
    const fx = clamp((x - R.x0) / R.cx, 0, R.nx - 1.001),
      fz = clamp((z - R.z0) / R.cz, 0, R.nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * R.nx + i,
      g = R.g;
    return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + R.nx] * (1 - u) + g[k + R.nx + 1] * u) * v;
  };
  let qx = 0,
    qy = 0,
    qz = 0,
    qR = M0,
    inPass = false;
  function snap(x, y, z) {
    const R = (qR = M1 && z < zMid ? M1 : M0),
      yy = Math.max(y, 0.05);
    inPass = false;
    if (M1 && z < M0.lo && z > M1.hi && inArch(x + 0.05, yy + 0.05) && inArch(x - 0.05, yy + 0.05)) {
      qx = x;
      qy = yy;
      qz = z;
      inPass = true;
      return;
    }
    qx = clamp(x, R.x0 + 0.05, R.x1 - pi - 0.05);
    qz = clamp(z, R.lo, R.hi);
    qy = Math.max(y, ground(R, qx, qz) + 0.1);
    qy = Math.min(qy, roof(R, qx) - 0.1);
  }
  const D = hemiDirs(opts.rays ?? 64),
    nD = D.length / 3,
    wD = new Float64Array(nD),
    bD = new Float64Array(nD),
    sD = new Uint8Array(nD);
  let wSum = 0;
  for (let i = 0; i < nD; i++) {
    const dx = D[i * 3],
      dy = D[i * 3 + 1],
      dz = D[i * 3 + 2],
      mu = Math.max(0, dx * sx + dy * sy + dz * sz);
    wD[i] = 1 - cosMix + cosMix * 2 * dy;
    wSum += wD[i];
    bD[i] = (1 + mu * mu) * (1.3 - 0.8 * dy);
    sD[i] = (((Math.atan2(dz, dx) / TAU + 1) * NS) | 0) % NS;
  }
  for (const R of rooms) {
    const V = (R.v = new Float32Array(R.nx * R.ny * R.nz * STR)),
      ay = R.nx * STR;
    for (let j = 0; j < R.nz; j++)
      for (let i = 0; i < R.nx; i++) {
        const x = clamp(R.x0 + i * R.cx, R.x0 + 0.2, R.x1 - 0.25),
          z = clamp(R.z0 + j * R.cz, R.z0 + 0.25, R.z1 - 0.25);
        const g = R.g[j * R.nx + i] + 0.1,
          top = roof(R, x) - 0.2;
        let last = NaN;
        for (let k = 0; k < R.ny; k++) {
          const o = ((j * R.ny + k) * R.nx + i) * STR,
            y = Math.min(Math.max(k * R.cy, g), top);
          if (y === last) {
            V.copyWithin(o, o - ay, o - ay + STR);
            continue;
          }
          last = y;
          let sum = 0,
            lx = 0,
            ly = 0,
            lz = 0;
          for (let d = 0; d < nD; d++) {
            const dx = D[d * 3],
              dy = D[d * 3 + 1],
              dz = D[d * 3 + 2],
              T = trace(x, y, z, dx, dy, dz);
            if (T <= 0) continue;
            const w = T * wD[d],
              b = T * bD[d];
            sum += w;
            V[o + 4 + sD[d]] += w;
            lx += dx * b;
            ly += dy * b;
            lz += dz * b;
          }
          V[o] = sum / wSum;
          V[o + 1] = lx / nD;
          V[o + 2] = ly / nD;
          V[o + 3] = lz / nD;
          for (let s = 4; s < STR; s++) V[o + s] /= wSum;
        }
      }
  }
  const smp = new Float64Array(STR),
    tmp = new Float64Array(STR);
  function sample(n) {
    if (!inPass) return grid(smp, qR, n);
    grid(smp, M0, n);
    grid(tmp, M1, n);
    const t = sat((qz - M1.hi) / (M0.lo - M1.hi));
    for (let c = 0; c < n; c++) smp[c] = tmp[c] + (smp[c] - tmp[c]) * t;
  }
  function grid(smp, R, n) {
    const V = R.v;
    const fx = clamp((qx - R.x0) / R.cx, 0, R.nx - 1.0001),
      fy = clamp(qy / R.cy, 0, R.ny - 1.0001),
      fz = clamp((qz - R.z0) / R.cz, 0, R.nz - 1.0001);
    const i = fx | 0,
      k = fy | 0,
      j = fz | 0,
      u = fx - i,
      v = fy - k,
      w = fz - j;
    const o = ((j * R.ny + k) * R.nx + i) * STR,
      ay = R.nx * STR,
      p = o + ay * R.ny;
    const w00 = (1 - u) * (1 - v) * (1 - w),
      w10 = u * (1 - v) * (1 - w),
      w01 = (1 - u) * v * (1 - w),
      w11 = u * v * (1 - w);
    const x00 = (1 - u) * (1 - v) * w,
      x10 = u * (1 - v) * w,
      x01 = (1 - u) * v * w,
      x11 = u * v * w;
    for (let c = 0; c < n; c++) {
      const a = o + c,
        b = p + c;
      smp[c] =
        V[a] * w00 +
        V[a + STR] * w10 +
        V[a + ay] * w01 +
        V[a + ay + STR] * w11 +
        V[b] * x00 +
        V[b + STR] * x10 +
        V[b + ay] * x01 +
        V[b + ay + STR] * x11;
    }
  }
  const occ = [],
    OS = 8;
  let O = new Float64Array(OS * 16),
    nO = 0;
  function addOccluder(o) {
    let c,
      r,
      op = defOpacity;
    if (Array.isArray(o) || ArrayBuffer.isView(o)) {
      if (typeof o[0] === 'object' && o.length) return Array.from(o, addOccluder);
      c = [o[0], o[1], o[2]];
      if (o.length >= 6) {
        r = [o[3], o[4], o[5]];
        op = o[6] ?? op;
      } else {
        r = o[3];
        op = o[4] ?? op;
      }
    } else {
      c = o.c || o.center || o.centre || o.p || o.pos || o.at || o.position;
      r = o.r ?? o.radius ?? o.radii ?? o.rad;
      op = o.opacity ?? (o.transmit != null ? 1 - o.transmit : op);
      if (o.rx != null) r = [o.rx, o.ry ?? o.rx, o.rz ?? o.rx];
      if (!c && o.h != null && typeof (r ?? 0) === 'number') {
        r = r ?? o.h * 0.45;
        const ry = Math.min(o.h * 0.35, Math.max(r, o.h * 0.2));
        const off = o.off || [0, 0];
        c = [o.x + off[0], (o.y ?? 0) + o.h - ry, o.z + off[1]];
        r = [r, ry, r];
      } else if (!c) c = [o.x, o.y, o.z];
    }
    const R = typeof r === 'number' ? [r, r, r] : r ? [r[0], r[1], r[2]] : [NaN, 0, 0];
    if (![c[0], c[1], c[2], ...R].every(Number.isFinite) || R.some((v) => !(v > 0)))
      throw new Error('lightmap: bad occluder ' + JSON.stringify(o));
    const rec = { c: [c[0], c[1], c[2]], r: R, opacity: sat(op) };
    occ.push(rec);
    put(nO++, rec);
    return rec;
  }
  function put(i, { c, r, opacity }) {
    if ((i + 1) * OS > O.length) {
      const N = new Float64Array(O.length * 2);
      N.set(O);
      O = N;
    }
    const b = i * OS,
      hard = opacity > 0.995,
      k = hard ? 60 : -Math.log(1 - opacity);
    O[b] = c[0];
    O[b + 1] = c[1];
    O[b + 2] = c[2];
    O[b + 3] = 1 / r[0];
    O[b + 4] = 1 / r[1];
    O[b + 5] = 1 / r[2];
    O[b + 6] = k;
    O[b + 7] = hard ? 1 : k < 1e-4 ? 0 : 1 - (2 / (k * k)) * (1 - (1 + k) * Math.exp(-k));
  }
  const repack = () => {
    occ.forEach((o, i) => put(i, o));
    nO = occ.length;
  };
  function removeOccluder(rec) {
    const i = occ.indexOf(rec);
    if (i < 0) return false;
    occ.splice(i, 1);
    repack();
    return true;
  }
  function clearOccluders() {
    occ.length = 0;
    nO = 0;
  }
  function occRay(x, y, z, dx, dy, dz) {
    let depth = 0;
    for (let b = 0, e = nO * OS; b < e; b += OS) {
      const px = (x - O[b]) * O[b + 3],
        py = (y - O[b + 1]) * O[b + 4],
        pz = (z - O[b + 2]) * O[b + 5];
      const ex = dx * O[b + 3],
        ey = dy * O[b + 4],
        ez = dz * O[b + 5],
        h = px * ex + py * ey + pz * ez,
        cc = px * px + py * py + pz * pz - 1;
      if (h > 0 && cc > 0) continue;
      const A = ex * ex + ey * ey + ez * ez,
        disc = h * h - A * cc;
      if (disc <= 0) continue;
      const q = Math.sqrt(disc),
        a = Math.max(0, (-h - q) / A),
        len = ((-h + q) / A - a) * Math.sqrt(A);
      depth += O[b + 6] * len * 0.5;
    }
    return depth > 0 ? (depth > 20 ? 0 : Math.exp(-depth)) : 1;
  }
  const QN = 16,
    Q = hemiDirs(QN, 1.1),
    qW = new Float64Array(QN),
    qS = new Uint8Array(QN),
    qT = new Float64Array(QN);
  for (let i = 0; i < QN; i++) {
    qW[i] = 1 - cosMix + cosMix * 2 * Q[i * 3 + 1];
    qS[i] = (((Math.atan2(Q[i * 3 + 2], Q[i * 3]) / TAU + 1) * NS) | 0) % NS;
  }
  let shx = 0,
    shy = 0,
    shz = 0;
  function occSky() {
    shx = shy = shz = 0;
    let any = false;
    for (let b = 0, e = nO * OS; b < e; b += OS) {
      const iy0 = O[b + 4],
        px = (qx - O[b]) * O[b + 3],
        py = (qy - O[b + 1]) * iy0,
        pz = (qz - O[b + 2]) * O[b + 5];
      if (py > 1) continue;
      const cc = px * px + py * py + pz * pz - 1;
      if (cc > 150) continue;
      if (!any) {
        qT.fill(0);
        any = true;
      }
      const ax = O[b + 3],
        az = O[b + 5];
      let k = O[b + 6] * 0.5,
        cs = cc;
      let ux = px,
        uy = py,
        uz = pz;
      if (cc > 0) {
        const e2 = 1 + 0.06 * cc,
          e = 1 / Math.sqrt(e2),
          t = sat(cc / 2);
        ux *= e;
        uy *= e;
        uz *= e;
        cs = (cc + 1) / e2 - 1;
        const spread = -0.8 * Math.log(1 - Math.min(0.99, O[b + 7] / e2));
        k = Math.min(k, 6) * (1 - t) + spread * t;
      }
      for (let i = 0; i < QN; i++) {
        const ex = Q[i * 3] * ax,
          ey = Q[i * 3 + 1] * iy0,
          ez = Q[i * 3 + 2] * az,
          h = ux * ex + uy * ey + uz * ez;
        if (h > 0 && cs > 0) continue;
        const A = ex * ex + ey * ey + ez * ez,
          disc = h * h - A * cs;
        if (disc <= 0) continue;
        const q = Math.sqrt(disc),
          a = (-h - q) / A;
        qT[i] += k * ((-h + q) / A - (a > 0 ? a : 0)) * Math.sqrt(A);
      }
    }
    if (!any) return 1;
    let all_ = 0,
      got = 0;
    for (let i = 0; i < QN; i++) {
      const w = qW[i] * (smp[4 + qS[i]] + (0.1 * smp[0]) / NS + 1e-6),
        t = qT[i] > 0 ? Math.exp(-qT[i]) : 1;
      all_ += w;
      got += w * t;
      if (t < 1) {
        const l = ((1 - t) * qW[i] * (smp[4 + qS[i]] * NS + 1e-6)) / QN;
        shx -= Q[i * 3] * l;
        shy -= Q[i * 3 + 1] * l;
        shz -= Q[i * 3 + 2] * l;
      }
    }
    return got / all_;
  }
  let cone = null;
  if (softN > 1) {
    const up = Math.abs(sy) < 0.99 ? [0, 1, 0] : [1, 0, 0],
      u = norm([up[1] * sz - up[2] * sy, up[2] * sx - up[0] * sz, up[0] * sy - up[1] * sx]);
    const v = [sy * u[2] - sz * u[1], sz * u[0] - sx * u[2], sx * u[1] - sy * u[0]];
    cone = new Float64Array(softN * 3);
    for (let i = 0; i < softN; i++) {
      const r = soft * Math.sqrt((i + 0.5) / softN),
        c = Math.cos(i * 2.4) * r,
        s = Math.sin(i * 2.4) * r;
      cone.set(norm([sx + u[0] * c + v[0] * s, sy + u[1] * c + v[1] * s, sz + u[2] * c + v[2] * s]), i * 3);
    }
  }
  function sunAt() {
    let s = 0;
    if (cone) {
      for (let i = 0; i < cone.length; i += 3) s += trace(qx, qy, qz, cone[i], cone[i + 1], cone[i + 2]);
      s /= softN;
    } else s = trace(qx, qy, qz, sx, sy, sz);
    if (!nO || s <= 0) return s;
    let t = occRay(qx, qy, qz, sx, sy, sz);
    if (t < 1 && useShafts && nS) t += (1 - t) * smooth(0.15, -0.15, shaftD(qx, qy, qz, -0.5));
    return s * t;
  }
  function skyAt() {
    if (!nO) {
      sample(1);
      return sat(smp[0]);
    }
    sample(STR);
    return sat(smp[0] * occSky());
  }
  const api = {
    sun(x, y, z) {
      snap(x, y, z);
      return sunAt();
    },
    sky(x, y, z) {
      snap(x, y, z);
      return skyAt();
    },
    daylight(x, y, z) {
      snap(x, y, z);
      const k = skyAt();
      return sat(bounce + gain * ((1 - sunW) * k + (sunW > 0 ? sunW * sunAt() : 0)));
    },
    lean(x, y, z, out = [0, 0, 0]) {
      snap(x, y, z);
      sample(nO ? STR : 4);
      let lx = smp[1],
        ly = smp[2],
        lz = smp[3];
      if (nO) {
        occSky();
        lx += shx * 0.7;
        ly += shy * 0.7;
        lz += shz * 0.7;
      }
      let l = Math.hypot(lx, ly, lz);
      if (!(l > 1e-6)) {
        lx = 0;
        ly = 1;
        lz = 0;
        l = 1;
      }
      lx /= l;
      ly /= l;
      lz /= l;
      if (leanSun > 0) {
        const s = sunAt() * leanSun;
        lx += sx * s;
        ly += sy * s;
        lz += sz * s;
      }
      if (ly < 0.2) ly = 0.2;
      l = Math.hypot(lx, ly, lz);
      out[0] = lx / l;
      out[1] = ly / l;
      out[2] = lz / l;
      return out;
    },
    addOccluder,
    addOccluders: (list) => list.map((o) => addOccluder(o)),
    removeOccluder,
    clearOccluders,
    occluders: occ,
    sunDir,
    shell: S,
    dirs: D,
    weights: Array.from(wD, (w) => w / wSum),
    shaft: (x, y, z) => shaftD(x, y, z),
    visible(x, y, z, dx, dy, dz) {
      snap(x, y, z);
      const t = trace(qx, qy, qz, dx, dy, dz);
      return t > 0 && nO ? t * occRay(qx, qy, qz, dx, dy, dz) : t;
    },
    skyExact(x, y, z) {
      snap(x, y, z);
      let t = 0;
      for (let d = 0; d < nD; d++) {
        const dx = D[d * 3],
          dy = D[d * 3 + 1],
          dz = D[d * 3 + 2];
        let T = trace(qx, qy, qz, dx, dy, dz);
        if (T > 0 && nO) T *= occRay(qx, qy, qz, dx, dy, dz);
        t += T * wD[d];
      }
      return t / wSum;
    },
  };
  if (opts.occluders) for (const o of opts.occluders) addOccluder(o);
  return api;
}
export default makeLightMap;
