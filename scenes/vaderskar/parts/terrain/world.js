import { sat, clamp, mix, ss, vnoise, hash, boxBlur } from './util.js';
import { buildGeology, ICE } from './geo.js';
import { coverField, coverTables } from './cover.js';
import { layoutSlabs, evalSlabs, evalEvents } from './slabs.js';
import { EXTRAS } from './extras.js';
import { makePaths } from './paths.js';
import * as FX from './fixes.js';

export const PARAMS = {
  maxOffset: 1.5,
  zeroBand: 1.5,
  ramp: 0.15,
  grain: -0.62,
  relief: 1.0,
  shelf: 0.45,
  roughDark: 0.2,
  seed: 17,
  slabs: 0.6,
  land: 0.65,
  seams: 0.12,
  shoreSeams: 0.1,
  fixes: 1,
  westLedge: 0.9,
  planMeadow: 1,
  planKeep: 0.4,
};

export function buildControl(L, P = PARAMS) {
  const b = L.bounds,
    size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const n = 512,
    cell = size / n,
    N2 = n * n;
  const H = new Float32Array(N2),
    C = [];
  for (let c = 0; c < 7; c++) C.push(new Float32Array(N2));
  const keys = ['rock', 'grass', 'dry', 'shrub', 'forest', 'path', 'shore'];
  const dryIsShare = !(L.conventions && /dryness/.test(L.conventions.dry || ''));
  const tmp = {};
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = b.minX + (i + 0.5) * cell,
        z = b.minZ + (j + 0.5) * cell,
        k = j * n + i;
      H[k] = L.height(x, z);
      const c = L.cover(x, z, tmp);
      for (let q = 0; q < 7; q++) C[q][k] = c[keys[q]] || 0;
      if (dryIsShare) {
        const g = C[1][k] + C[2][k];
        C[2][k] = g > 1e-3 ? C[2][k] / g : 0.5;
        C[1][k] = g;
      }
    }
  {
    const w = new Float32Array(N2),
      d = new Float32Array(N2);
    for (let k = 0; k < N2; k++) {
      w[k] = C[1][k] + 0.02;
      d[k] = C[2][k] * w[k];
    }
    const wb = boxBlur(w, n, 3),
      db = boxBlur(d, n, 3);
    for (let k = 0; k < N2; k++) C[2][k] = mix(db[k] / wb[k], C[2][k], ss(0.1, 0.4, C[1][k]));
  }
  const lim = new Float32Array(N2).fill(P.maxOffset);
  const stamp = (cx, cz, R, fn) => {
    const i0 = Math.max(0, Math.floor((cx - R - b.minX) / cell)),
      i1 = Math.min(n - 1, Math.ceil((cx + R - b.minX) / cell));
    const j0 = Math.max(0, Math.floor((cz - R - b.minZ) / cell)),
      j1 = Math.min(n - 1, Math.ceil((cz + R - b.minZ) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * n + i,
          v = fn(b.minX + (i + 0.5) * cell, b.minZ + (j + 0.5) * cell);
        if (v < lim[k]) lim[k] = v;
      }
  };
  const reach = P.zeroBand + P.maxOffset / P.ramp + cell;
  for (const B of L.buildings || []) {
    const c = Math.cos(B.rotY || 0),
      s = Math.sin(B.rotY || 0),
      hw = (B.w || 4) / 2,
      hd = (B.d || 4) / 2 + (B.porch ? 0 : 0);
    const ext = B.porch ? B.porch.d || 0 : 0;
    stamp(B.x, B.z, Math.hypot(hw, hd + ext) + reach, (x, z) => {
      const dx = x - B.x,
        dz = z - B.z,
        lx = c * dx - s * dz,
        lz = s * dx + c * dz;
      const q = Math.hypot(Math.max(Math.abs(lx) - hw, 0), Math.max(lz > 0 ? lz - hd - ext : -lz - hd, 0));
      return Math.max(0, (q - P.zeroBand - cell * 0.75) * P.ramp);
    });
  }
  const pin = (x, z, r0, floor = 0, ramp = P.ramp) =>
    stamp(
      x,
      z,
      r0 + P.maxOffset / ramp + cell,
      (px, pz) => floor + Math.max(0, (Math.hypot(px - x, pz - z) - r0 - cell * 0.75) * ramp),
    );
  for (const J of L.jetties || []) {
    pin(J.x0, J.z0, (J.w || 2) / 2 + 1.5);
    pin(mix(J.x0, J.x1, 0.3), mix(J.z0, J.z1, 0.3), (J.w || 2) / 2 + 1);
  }
  for (const p of L.props || [])
    if (!/afloat/.test(p.kind)) pin(p.x, p.z, Math.max(p.w || 0.5, p.d || 0.5) / 2 + 0.3, 0.3, 0.25);
  for (const t of [...(L.trees || []), ...(L.shrubs || [])]) pin(t.x, t.z, 0.5, 0.6, 0.3);
  const limA = Float32Array.from(lim);
  for (const [name, r0, fl, rp] of [
    ['v4', 8, 0.25, 0.08],
    ['v2', 6, 0.2, 0.06],
  ]) {
    const v = L.views && L.views[name];
    if (v) pin(v.position[0], v.position[2], r0, fl, rp);
  }
  const Hs = boxBlur(H, n, 6 / cell, 2),
    Hw = boxBlur(H, n, 20 / cell, 2);
  const moist = new Float32Array(N2),
    expo = new Float32Array(N2);
  const land = new Float32Array(N2);
  for (let k = 0; k < N2; k++) land[k] = H[k] > 0 ? 0 : 1;
  const sea = boxBlur(land, n, 40 / cell, 2);
  for (let k = 0; k < N2; k++) {
    moist[k] = sat(0.5 + (Hs[k] - H[k]) * 1.5 + (Hw[k] - H[k]) * 0.5);
    expo[k] = sat(sea[k] * 1.6);
  }
  const rockS = boxBlur(C[0], n, 3 / cell, 1),
    rockW2 = boxBlur(C[0], n, 4 / cell, 2);
  const seaW = boxBlur(land, n, 80 / cell, 2),
    veg = new Float32Array(N2),
    spray = new Float32Array(N2),
    damp = new Float32Array(N2);
  for (let k = 0; k < N2; k++) veg[k] = H[k] > 0.5 ? Math.min(1, C[1][k] + C[3][k] + C[4][k] * 0.5) : 0;
  const vegW = boxBlur(veg, n, 14 / cell, 2),
    vegN = boxBlur(veg, n, 6 / cell, 2);
  for (let k = 0; k < N2; k++) {
    spray[k] = sat(Math.max(expo[k] * 1.3, ss(0.05, 0.5, seaW[k])));
    damp[k] = sat(ss(0.1, 0.65, vegW[k] * 0.65 + vegN[k] * 0.35) * 0.75 + moist[k] * 0.35);
  }
  const coast = new Float32Array(N2),
    yard = new Float32Array(N2);
  if (L.coastDist)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (H[k] > -4) coast[k] = L.coastDist(b.minX + (i + 0.5) * cell, b.minZ + (j + 0.5) * cell);
      }
  else {
    const w = boxBlur(land, n, 12 / cell, 2);
    for (let k = 0; k < N2; k++) coast[k] = (0.5 - w[k]) * 40;
  }
  for (const B of L.buildings || [])
    if (B.kind !== 'lighthouse') {
      const R = 30,
        ci = (B.x - b.minX) / cell,
        cj = (B.z - b.minZ) / cell,
        r = R / cell;
      for (let j = Math.max(0, (cj - r) | 0); j <= Math.min(n - 1, cj + r); j++)
        for (let i = Math.max(0, (ci - r) | 0); i <= Math.min(n - 1, ci + r); i++) {
          const v = 1 - ss(8, R, Math.hypot(i + 0.5 - ci, j + 0.5 - cj) * cell),
            k = j * n + i;
          if (v > yard[k]) yard[k] = v;
        }
    }
  const at = ctlSampler(b.minX, b.minZ, cell, n);
  return {
    n,
    cell,
    x0: b.minX,
    z0: b.minZ,
    size,
    H,
    Hs,
    Hw,
    C,
    lim,
    limA,
    moist,
    expo,
    spray,
    damp,
    rockS,
    rockW2,
    coast,
    yard,
    at,
    dryIsShare,
  };
}

export function ctlSampler(x0, z0, cell, n) {
  const at = (A, x, z) => {
    let fx = (x - x0) / cell - 0.5,
      fz = (z - z0) / cell - 0.5;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  return at;
}

export function decodeMacro(buf, meta) {
  const n = meta.n,
    u = new Uint8Array(buf);
  for (let r = 0; r < u.length; r += n) for (let i = 1; i < n; i++) u[r + i] = (u[r + i] + u[r + i - 1]) & 255;
  const pl = [];
  for (let p = 0; p < 8; p++) pl.push(u.subarray(p * n * n, (p + 1) * n * n));
  return { n, size: meta.size, range: meta.range, off: meta.off, pl };
}

export function coreRect(L, ctl) {
  const cb = L.coreBounds;
  if (!cb) return null;
  const size = Math.min(ctl.size, Math.max(cb.maxX - cb.minX, cb.maxZ - cb.minZ));
  if (size >= ctl.size * 0.75) return null;
  let cx = (cb.minX + cb.maxX) / 2,
    cz = (cb.minZ + cb.maxZ) / 2;
  const land = (a0, a1, b0, b1) => {
    let s = 0,
      c = 0;
    for (let a = a0; a < a1; a += 4)
      for (let b = b0; b < b1; b += 4) {
        s += L.height(a, b) > 0 ? 1 : 0;
        c++;
      }
    return s / Math.max(c, 1);
  };
  const slide = (lo, hi, f) => {
    let d = 0;
    const m = size * 0.14;
    while (d < m && f(lo + d, lo + d + 8) < 0.03 && f(hi + d, hi + d + 8) > 0.2) d += 8;
    if (d) return d;
    while (d > -m && f(hi + d - 8, hi + d) < 0.03 && f(lo + d - 8, lo + d) > 0.2) d -= 8;
    return d;
  };
  cx += slide(cx - size / 2, cx + size / 2, (a, b) => land(a, b, cb.minZ, cb.maxZ));
  cz += slide(cz - size / 2, cz + size / 2, (a, b) => land(cb.minX, cb.maxX, a, b));
  return { x0: cx - size / 2, z0: cz - size / 2, size };
}

function equalize(A, mask) {
  const st = Math.max(1, (A.length / 40000) | 0),
    E = ranks(picked(A, mask, st, 0));
  if (E) remap(A, E.lut, E.lo, E.sc, E.B);
  return A;
}

export function picked(A, mask, st, from) {
  const S = new Float32Array(Math.ceil(A.length / st) + 1);
  let c = 0;
  for (let k = (st - (from % st)) % st; k < A.length; k += st) if (mask[k]) S[c++] = A[k];
  return S.slice(0, c);
}
export function ranks(S) {
  if (S.length < 16) return null;
  const q = S.slice().sort(),
    lo = q[0],
    hi = q[q.length - 1],
    B = 2048,
    lut = new Float32Array(B + 1),
    sc = B / Math.max(hi - lo, 1e-6);
  let j = 0;
  for (let b = 0; b <= B; b++) {
    const v = lo + b / sc;
    while (j < q.length - 1 && q[j] < v) j++;
    lut[b] = j / (q.length - 1);
  }
  return { lut, lo, sc, B };
}
function remap(A, lut, lo, sc, B) {
  const N = A.length;
  for (let k = 0; k < N; k++) {
    const f = (A[k] - lo) * sc;
    A[k] = f <= 0 ? 0 : f >= B ? 1 : lut[f | 0];
  }
}

export function makeSurface(L, ctl, mac, P = PARAMS, given = null) {
  const ca = Math.cos(P.grain),
    sa = Math.sin(P.grain),
    mn = mac.n,
    mm = mn - 1,
    sc = mn / mac.size;
  const [pR, pS, pH, pL, pM, pD, pO, pV] = mac.pl;
  const { at, C } = ctl;
  const o = {
    h: 0,
    rock: 0,
    tone: 0,
    moss: 0,
    rust: 0,
    dry: 0,
    soil: 0,
    path: 0,
    shore: 0,
    joint: 0,
    lich: 0.2,
    cav: 0.5,
    stain: 0.5,
  };
  const TB = coverTables();
  const geo = buildGeology(L, ctl, P, given && given.geo),
    S = geo.S,
    nz = geo.nz;
  const fix = given ? given.fix : P.fixes && FX.fixesApply(L);
  if (fix && !given)
    for (let j = 0; j < ctl.n; j++)
      for (let i = 0; i < ctl.n; i++)
        S.rockB[j * ctl.n + i] += FX.rockBias(ctl.x0 + (i + 0.5) * ctl.cell, ctl.z0 + (j + 0.5) * ctl.cell);
  const core = given ? given.core : coreRect(L, ctl);
  let coreOut = null;
  const held = (x0, z0, size) => !!coreOut && Math.abs(core.x0 - x0) < 1e-3 && Math.abs(core.size - size) < 1e-3;
  let slabs = null;
  const cams = given
    ? given.cams
    : ['v2', 'v4']
        .map((k) => L.views && L.views[k])
        .filter(Boolean)
        .map((v) => [v.position[0], v.position[2]]);
  const camW = (x, z) => {
    let w = 1;
    for (let i = 0; i < cams.length; i++) {
      const dx = x - cams[i][0],
        dz = z - cams[i][1],
        d2 = dx * dx + dz * dz;
      if (d2 < 484) w = Math.min(w, ss(12, 22, Math.sqrt(d2)));
    }
    return w;
  };
  const slabW = (x, z) =>
    (1 - ss(0.2, 0.6, at(S.ampB, x, z))) *
    (1 - at(S.washed, x, z)) *
    (1 - at(S.calm, x, z)) *
    (at(S.kind, x, z) > 2.5 ? 0 : 1) *
    camW(x, z);
  if (given) slabs = given.slabs;
  else if (core && P.slabs)
    slabs = layoutSlabs(L, ctl, P.grain, core, {
      seed: P.seed * 31 + 7,
      ice: ICE,
      weight: (x, z) =>
        slabW(x, z) *
        ss(0.2, 0.5, at(S.rock, x, z)) *
        ss(0.1, 0.4, at(ctl.limA, x, z)) *
        (1 - ss(0.2, 0.5, at(C[5], x, z))),
      busy: (x, z) => sat(0.45 + nz.fbm(x / 55 + 3, z / 55 - 8, 2) * 1.4 + (at(S.rough, x, z) - 0.5) * 0.5),
      events: geo.A.fractures || [],
      clear: geo.A.clear || [],
    });
  const paths = given ? null : makePaths(L);
  const LD = mac.land || null,
    ln = LD ? LD.land.cpu : 1,
    lm = ln - 1,
    lsc = LD ? ln / LD.land.size : 0,
    lmean = LD ? LD.land.hmean : 0,
    lrange = LD ? LD.land.range : 0;
  const PL = given
    ? mac.planting
    : mac.planting && paths && L.views && L.views.v3 && L.views.v3.name === 'shore'
      ? mac.planting
      : null;
  const extras = given ? [] : EXTRAS.map((m) => m.makeGround && m.makeGround(L)).filter(Boolean);
  const cidx = (x, z) => {
    const c = coreOut,
      i = clamp(((x - c.x0) / c.cell) | 0, 0, c.n - 1),
      j = clamp(((z - c.z0) / c.cell) | 0, 0, c.n - 1);
    return j * c.n + i;
  };
  const baseGrid = (x0, z0, size, n) => {
    const b = new Float32Array(n * n),
      c = size / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) b[j * n + i] = L.height(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c);
    return b;
  };
  const copyTest = () => {
    const m = core ? core.size * 0.08 : 0;
    return core
      ? (x, z) => x > core.x0 + m && z > core.z0 + m && x < core.x0 + core.size - m && z < core.z0 + core.size - m
      : null;
  };
  const plan = (size, n, isCore) => {
    const cell = size / n,
      gn = isCore ? n : cell < 0.9 ? n >> 1 : n;
    return {
      gn,
      cn: isCore ? (LD ? Math.min(n, 512) : cell < 0.3 ? n >> 1 : n) : LD ? Math.min(gn, 512) : gn,
      salt: isCore ? 0 : 5,
    };
  };
  const geoBase = (base, n, gn) => {
    if (gn === n) return base;
    const gb = new Float32Array(gn * gn);
    for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) gb[j * gn + i] = base[j * 2 * n + i * 2];
    return gb;
  };
  const coverBase = (x0, z0, size, n, base, cn, copy) => {
    let cb = base;
    if (cn !== n) {
      const r = n / cn;
      cb = new Float32Array(cn * cn);
      for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) cb[j * cn + i] = base[j * r * n + i * r];
    }
    if (copy) {
      if (cb === base) cb = Float32Array.from(base);
      const c = size / cn;
      for (let j = 0; j < cn; j++)
        for (let i = 0; i < cn; i++) if (copy(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c)) cb[j * cn + i] = -9;
    }
    return cb;
  };
  function compose(x0, z0, size, n, base) {
    const isCore = core && Math.abs(core.x0 - x0) < 1e-3 && Math.abs(core.size - size) < 1e-3;
    if (core && !isCore && !coreOut)
      coreOut = compose(core.x0, core.z0, core.size, n, baseGrid(core.x0, core.z0, core.size, n));
    if (isCore && coreOut) return coreOut;
    const it = steps(x0, z0, size, n, base, null);
    let r = it.next();
    while (!r.done) r = it.next(settle(r.value, n, size / n));
    return r.value;
  }
  function settle(q, n, cell) {
    if (q.OFF) return { OB: boxBlur(q.OFF, n, 3 / cell, 2), OB2: boxBlur(q.OFF, n, 0.8 / cell, 1) };
    equalize(q.AC, q.mask);
    equalize(q.RK, q.mask);
    equalize(q.TN, q.mask);
    return q;
  }
  function* steps(x0, z0, size, n, base, band) {
    const j0 = band ? band.j0 : 0,
      j1 = band ? band.j1 : n;
    const cell = size / n,
      N2 = n * (j1 - j0);
    const isCore = core && Math.abs(core.x0 - x0) < 1e-3 && Math.abs(core.size - size) < 1e-3;
    let G,
      copy = null;
    const row = () => new Float64Array(n),
      live = new Int32Array(n),
      XS = row();
    for (let i = 0; i < n; i++) XS[i] = x0 + (i + 0.5) * cell;
    const gather = (j, z, rest) => {
      let m = 0;
      for (let i = 0, k = (j - j0) * n; i < n; i++, k++) {
        if (base[k] < -3 || (copy && copy(XS[i], z))) {
          if (rest) rest(k, i, z);
        } else live[m++] = i;
      }
      return m;
    };
    const eachRow = (stages, rest) => {
      for (let j = j0; j < j1; j++) {
        const z = z0 + (j + 0.5) * cell,
          m = gather(j, z, rest);
        if (m) for (let s = 0; s < stages.length; s++) stages[s]((j - j0) * n, z, m, j);
      }
    };
    let CF;
    const { gn, cn: cvn, salt } = plan(size, n, isCore);
    const cover = () =>
      band
        ? band.CF
        : coverField(x0, z0, size, cvn, coverBase(x0, z0, size, n, base, cvn, copy), P.grain, { seed: 77 + salt });
    let SW = null,
      SO = null;
    if (isCore) {
      G = band ? band.G : geo.raster(x0, z0, size, n, base);
      CF = cover();
      if (slabs) {
        SW = new Float32Array(N2);
        SO = new Float32Array(N2);
        const bk = band ? band.bk : boxBlur(G.BRK, n, 3 / cell, 1),
          so = { tone: 0, foot: 0, lip: 0 },
          eb = band ? band.edge : null;
        const S4 = cell < 0.3 ? 4 : 1,
          ln4 = Math.ceil(n / S4) + 1,
          LV = new Float32Array(ln4 * ln4 * 5);
        const ev = (i, j, o5, q5) => {
          const ii = i < n ? i : n - 1,
            jj = j < n ? j : n - 1,
            k = (jj - j0) * n + ii,
            b = jj < j1 ? base[k] : eb[ii];
          const x = x0 + (i + 0.5) * cell,
            z = z0 + (j + 0.5) * cell;
          const w = slabW(x, z) * (1 - 0.5 * bk[k] * ss(2.5, 4.5, b)) * P.slabs;
          so.foot = 0;
          so.lip = 0;
          so.tone = 0;
          o5[q5] = w > 0.01 ? evalSlabs(slabs, x, z, Math.max(b, -0.5), so) * w * ss(-1.5, 0.3, b) : 0;
          o5[q5 + 1] = w;
          o5[q5 + 2] = so.tone;
          o5[q5 + 3] = so.foot;
          o5[q5 + 4] = so.lip;
        };
        for (let j = j0 / S4, je = Math.min(ln4, Math.ceil(j1 / S4) + 1); j < je; j++)
          for (let i = 0; i < ln4; i++) {
            const jj = Math.min(j * S4, n - 1),
              ii = Math.min(i * S4, n - 1);
            if ((jj < j1 ? base[(jj - j0) * n + ii] : eb[ii]) < -3) {
              LV[(j * ln4 + i) * 5] = NaN;
              continue;
            }
            ev(i * S4, j * S4, LV, (j * ln4 + i) * 5);
          }
        const t5 = new Float32Array(5),
          evs = slabs.events;
        const fill = (j) => {
          for (let i = 0; i < n; i++) {
            const k = (j - j0) * n + i,
              b = base[k];
            if (b < -2) continue;
            const x = x0 + (i + 0.5) * cell,
              z = z0 + (j + 0.5) * cell;
            const li = (i / S4) | 0,
              lj = (j / S4) | 0,
              a = (lj * ln4 + li) * 5,
              c = a + 5,
              d = a + ln4 * 5,
              e = d + 5;
            const fu = (i - li * S4) / S4,
              fv = (j - lj * S4) / S4;
            if (fu === 0 && fv === 0) {
              for (let m = 0; m < 5; m++) t5[m] = LV[a + m];
            } else {
              const va = LV[a],
                vc = LV[c],
                vd = LV[d],
                ve = LV[e];
              const lo = Math.min(Math.min(va, vc), Math.min(vd, ve)),
                hi = Math.max(Math.max(va, vc), Math.max(vd, ve));
              if (
                hi - lo < 0.08 &&
                !(LV[a + 3] + LV[c + 3] + LV[d + 3] + LV[e + 3] + LV[a + 4] + LV[c + 4] + LV[d + 4] + LV[e + 4] > 0)
              ) {
                for (let m = 0; m < 3; m++) {
                  const p0 = LV[a + m] + (LV[c + m] - LV[a + m]) * fu,
                    p1 = LV[d + m] + (LV[e + m] - LV[d + m]) * fu;
                  t5[m] = p0 + (p1 - p0) * fv;
                }
                t5[3] = 0;
                t5[4] = 0;
              } else ev(i, j, t5, 0);
            }
            let v = t5[0];
            const w = t5[1];
            SW[k] = w;
            G.TONE[k] = mix(G.TONE[k], t5[2], w * 0.7);
            G.FOOT[k] = Math.max(G.FOOT[k] * (1 - w), t5[3] * w);
            G.LIP[k] = Math.max(G.LIP[k] * (1 - w), t5[4] * w);
            G.JD[k] += w * 4;
            G.VEG[k] *= 1 - w;
            if (evs.length) {
              so.foot = 0;
              so.lip = 0;
              v += evalEvents(slabs, x, z, so);
              G.FOOT[k] = Math.max(G.FOOT[k], so.foot);
              G.LIP[k] = Math.max(G.LIP[k], so.lip);
            }
            SO[k] = v;
          }
        };
        for (let j = j0; j < j1; j++) fill(j);
        const reach = 2.0;
        for (const g of slabs.segs) {
          const i0 = Math.max(0, ((Math.min(g[0], g[2]) - reach - x0) / cell) | 0),
            i1 = Math.min(n - 1, ((Math.max(g[0], g[2]) + reach - x0) / cell) | 0);
          const ja = Math.max(j0, ((Math.min(g[1], g[3]) - reach - z0) / cell) | 0),
            jb = Math.min(j1 - 1, ((Math.max(g[1], g[3]) + reach - z0) / cell) | 0);
          const ex = g[2] - g[0],
            ez = g[3] - g[1],
            il = 1 / Math.max(ex * ex + ez * ez, 1e-6);
          for (let j = ja; j <= jb; j++)
            for (let i = i0; i <= i1; i++) {
              const px = x0 + (i + 0.5) * cell - g[0],
                pz = z0 + (j + 0.5) * cell - g[1],
                t = sat((px * ex + pz * ez) * il);
              const w = g[4] + (g[5] - g[4]) * t,
                d = Math.hypot(px - ex * t, pz - ez * t) + (1 - sat(w / 0.02)) * 0.6,
                k = (j - j0) * n + i;
              if (d < G.JD[k]) G.JD[k] = d;
            }
        }
      }
    } else {
      copy = copyTest();
      const g = band ? band.G : geo.raster(x0, z0, size, gn, geoBase(base, n, gn), { salt: 7, skip: copy });
      G = {};
      const cols = gridCols(g, XS),
        tR = row();
      for (const key of GEO_KEYS) G[key] = new Float32Array(N2);
      eachRow(
        [
          (k0, z, m) => {
            for (let c = 0; c < GEO_KEYS.length; c++) {
              const key = GEO_KEYS[c],
                A = G[key];
              gridRow(g, g[key], tR, cols, live, m, z);
              for (let e = 0; e < m; e++) A[k0 + live[e]] = tR[e];
            }
          },
        ],
        copy &&
          !band &&
          ((k, i, z) => {
            if (!(base[k] < -3)) G.O[k] = coreOut.OFF[cidx(XS[i], z)];
          }),
      );
      CF = cover();
    }
    const st = Math.max(1, Math.round(2 / cell)),
      cn = Math.ceil(n / st) + 2;
    const F1 = new Float32Array(cn * cn),
      F2 = new Float32Array(cn * cn),
      F3 = new Float32Array(cn * cn),
      F4 = new Float32Array(cn * cn),
      F5 = new Float32Array(cn * cn),
      F6 = new Float32Array(cn * cn),
      F8 = new Float32Array(cn * cn);
    for (let j = (j0 / st) | 0, je = band ? Math.min(cn, (((j1 - 1) / st) | 0) + 2) : cn; j < je; j++)
      for (let i = 0; i < cn; i++) {
        const x = x0 + i * st * cell,
          z = z0 + j * st * cell,
          c = j * cn + i;
        if (at(ctl.H, x, z) < -8) continue;
        F1[c] = nz.n2(x / 170, z / 170) * 18;
        F2[c] = nz.n2(x / 170 + 50, z / 170) * 18;
        {
          const u = x * ca + z * sa,
            v = -x * sa + z * ca;
          F3[c] = nz.fbm(u / 70 + 11, v / 40 - 7, 3);
        }
        F4[c] = nz.fbm(x / 60 - 90, z / 60 + 33, 2);
        const u = x * ICE[0] + z * ICE[1],
          v = -x * ICE[1] + z * ICE[0];
        F5[c] = nz.fbm(u / 26 + 5, v / 13, 2);
        const gu = x * ca + z * sa,
          gv = -x * sa + z * ca;
        F6[c] = TB.broad(gu * 5 + 300, gv * 9 + 50);
        if (LD)
          F8[c] =
            sat(
              0.55 +
                TB.broad(gu * 4 + 90, gv * 7 + 310) * 0.3 +
                (at(S.rough, x, z) - 0.5) * 0.5 +
                at(S.ampB, x, z) * 0.3,
            ) *
            (0.35 + 0.65 * camW(x, z));
      }
    const PG = PL && LD ? PL.raster(x0, z0, size, n, base, copy, j0, j1) : null;
    const fcols = { I: new Int32Array(n), U: row() };
    for (let i = 0; i < n; i++) {
      const fx = i / st,
        a = fx | 0;
      fcols.I[i] = a;
      fcols.U[i] = fx - a;
    }
    const scols = gridCols(ctl, XS);
    const coarse = (A, R, m, j) => coarseRow(A, R, fcols, live, m, j, st, cn);
    const site = (A, R, m, z) => gridRow(ctl, A, R, scols, live, m, z);
    const OFF = new Float32Array(N2),
      mask = new Uint8Array(N2);
    const CVF = new Float32Array(N2);
    const REL = new Float32Array(n),
      LOCK = new Float32Array(N2),
      MOT = new Float32Array(N2),
      VR = new Float32Array(N2),
      HOL = new Float32Array(N2);
    const LH = new Float32Array(N2),
      LS = new Float32Array(N2),
      lo2 = { face: 0, foot: 0 },
      sw2 = { w: 0 };
    const [f1R, f2R, f3R, f5R, f8R, rsR, calmR, rbR, washedR, liftR, ampR, roR] = Array.from({ length: 12 }, row);
    const AI = new Int32Array(n),
      AJ = new Int32Array(n),
      AU = row(),
      AV = row(),
      tR = row();
    const tile = (A, tn, m) => {
      tileRow(A, tR, tn, AI, AJ, AU, AV, m);
      return tR;
    };
    const store = (D, R, k0, m) => {
      for (let e = 0; e < m; e++) D[k0 + live[e]] = R[e];
    };
    const storeScaled = (D, R, k0, m, mid, gain) => {
      for (let e = 0; e < m; e++) D[k0 + live[e]] = (R[e] - mid) * gain;
    };
    const atlasRow = (k0, z, m, j) => {
      coarse(F1, f1R, m, j);
      coarse(F2, f2R, m, j);
      for (let e = 0; e < m; e++) {
        const gx = XS[live[e]] + f1R[e],
          gz = z + f2R[e];
        const fu = (gx * ca + gz * sa) * sc + 1048576,
          fv = (-gx * sa + gz * ca) * sc + 1048576;
        const iu = fu | 0,
          iv = fv | 0;
        AU[e] = fu - iu;
        AV[e] = fv - iv;
        AI[e] = iu & mm;
        AJ[e] = iv & mm;
        VR[k0 + live[e]] = pV[AJ[e] * mn + AI[e]] / 255;
      }
      storeScaled(REL, tile(pR, mn, m), 0, m, 0.5, mac.range);
      store(LOCK, tile(pL, mn, m), k0, m);
      store(MOT, tile(pM, mn, m), k0, m);
    };
    const cf = CF.n / n,
      cvR = f2R,
      ccols = gridCols(CF, XS),
      LICH = CF.LICH,
      cI = new Int32Array(n);
    for (let i = 0; i < n; i++) cI[i] = (i * cf) | 0;
    const fieldRow = (k0, z, m, j) => {
      const cr0 = ((j * cf) | 0) * CF.n;
      if (cf < 1) gridRow(CF, CF.CV, cvR, ccols, live, m, z);
      for (let e = 0; e < m; e++) {
        const i = live[e];
        CVF[k0 + i] = cf < 1 ? cvR[e] : CF.CV[cr0 + cI[i]];
      }
      if (LD) {
        for (let e = 0; e < m; e++) {
          const x = XS[live[e]],
            lu = (x * ca + z * sa) * lsc - 0.5 + 1048576,
            lv = (-x * sa + z * ca) * lsc - 0.5 + 1048576,
            li = lu | 0,
            lj = lv | 0;
          AI[e] = li & lm;
          AJ[e] = lj & lm;
          AU[e] = lu - li;
          AV[e] = lv - lj;
        }
        storeScaled(LH, tile(LD.H, ln, m), k0, m, lmean, lrange);
        store(LS, tile(LD.S, ln, m), k0, m);
        coarse(F8, f8R, m, j);
      }
      site(ctl.rockS, rsR, m, z);
      site(S.calm, calmR, m, z);
      site(S.rockB, rbR, m, z);
      site(S.lift, liftR, m, z);
      coarse(F5, f5R, m, j);
      for (let e = 0; e < m; e++)
        if (base[k0 + live[e]] < 3) {
          coarse(F3, f3R, m, j);
          site(S.washed, washedR, m, z);
          break;
        }
    };
    const reliefRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          b = base[k],
          calm = calmR[e];
        const shoreZ = 1 - ss(1.2, 3.5, b);
        const amp = Math.max(Math.max(ss(0.15, 0.6, rsR[e]), shoreZ * 0.9), sat(rbR[e] * 2));
        const sw = SW ? SW[k] : 0;
        let ro =
          G.O[k] * (1 - calm) * (1 - mix(0.85, 0.6, ss(2.5, 5, b)) * sw) +
          (REL[live[e]] * 0.3 + f5R[e] * 0.5) * (1 - calm * 0.7) * (1 - 0.85 * sw);
        if (b < 3) {
          const sel = ss(-0.1, 0.35, f3R[e] + G.BIAS[k] * 0.3) * (1 - washedR[e]);
          ro += P.shelf * sel * ss(-1.0, 0.15, b) * (1 - ss(0.8, 2.6, b)) * (1 - calm);
        }
        ampR[e] = amp;
        roR[e] = ro;
      }
    };
    const offsetRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          x = XS[i],
          b = base[k],
          amp = ampR[e];
        let ro = roR[e],
          lo = 0;
        if (LD) {
          ro *= 0.7;
          HOL[k] = f8R[e];
          lo = LH[k] * P.land * (0.4 + 0.9 * HOL[k]) * (0.15 + 0.85 * amp) * (1 - calmR[e]) * ss(-1.2, 0.2, b);
          if (PG) lo *= 1 - 0.6 * PG.S[k];
        }
        let fxo = 0;
        if (fix && P.westLedge && FX.inLedge(x, z)) {
          fxo = FX.ledgeAt(x, z, P.westLedge, (0.5 - LS[k]) * 2.0, lo2);
          if (lo2.face > 0 || lo2.foot > 0) {
            G.LIP[k] = Math.max(G.LIP[k], lo2.face);
            G.BIAS[k] += lo2.face * 3;
            G.FOOT[k] = Math.max(G.FOOT[k], lo2.foot * 0.7);
            HOL[k] = Math.max(HOL[k], lo2.face);
          }
        }
        OFF[k] =
          fxo +
          ro * P.relief * (0.08 + 0.92 * amp) +
          (SO ? SO[k] * (0.25 + 0.75 * amp) : 0) +
          liftR[e] +
          (G.A ? G.A[k] : 0) +
          lo;
        if (b > 0.5) mask[k] = 1;
      }
    };
    eachRow(
      [atlasRow, fieldRow, reliefRow, offsetRow],
      copy &&
        !band &&
        ((k) => {
          if (!(base[k] < -3)) OFF[k] = G.O[k];
        }),
    );
    const { OB, OB2 } = yield { OFF, mask };
    const RK = new Float32Array(N2),
      TN = new Float32Array(N2),
      AC = new Float32Array(N2);
    const f6R = f5R,
      uR = f1R,
      vR = f2R;
    const orderRow = (k0, z, m, j) => {
      coarse(F6, f6R, m, j);
      coarse(F3, f3R, m, j);
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          x = XS[i],
          cvx = OFF[k] - OB[k],
          u = x * ca + z * sa,
          v = -x * sa + z * ca;
        uR[e] = u;
        vR[e] = v;
        if (LD)
          RK[k] =
            (0.5 - LS[k]) * 2.6 +
            CVF[k] * 0.7 +
            clamp(cvx * 1.5, -0.6, 0.6) +
            clamp(OFF[k], -1, 1) * 0.3 +
            G.BIAS[k] * 0.15 -
            G.FOOT[k] * 0.3 +
            G.LIP[k] * 0.3 -
            G.VEG[k] * 0.6;
        else {
          const rag = TB.fine(u * 23 + 200, v * 31 + 90);
          RK[k] =
            CVF[k] * 0.8 +
            rag * 0.06 +
            (LOCK[k] - 0.5) * 0.5 +
            clamp(cvx * 1.8, -0.7, 0.7) +
            clamp(OFF[k], -1, 1) * 0.3 +
            G.BIAS[k] * 0.2 -
            G.FOOT[k] * 0.4 +
            G.LIP[k] * 0.4 -
            G.VEG[k] * 1.2;
        }
        TN[k] =
          f3R[e] * 2.0 +
          f6R[e] * 0.5 +
          clamp(G.TONE[k], -1.5, 1.5) * 0.4 +
          clamp(cvx * 1.2, -0.5, 0.5) +
          (MOT[k] - 0.5) * 0.4;
      }
    };
    const driftRow = (k0, z, m, j) => {
      const cr0 = ((j * cf) | 0) * CF.n;
      for (let e = 0; e < m; e++) {
        const i = live[e],
          u = uR[e],
          v = vR[e];
        AC[k0 + i] =
          TB.broad(u * 14 + 410, v * 24 + 130) * 0.6 +
          TB.fine(u * 5 + 300, v * 8 + 200) * 0.4 +
          LICH[cr0 + cI[i]] * 0.2;
      }
    };
    eachRow([orderRow, driftRow]);
    yield { AC, RK, TN, mask };
    const PT = band ? band.PT : paths ? paths(x0, z0, size, n) : null,
      PV = PT && !PT.none ? PT : null;
    const out = {
      H: new Float32Array(N2),
      M0: new Uint8Array(N2 * 4),
      M1: new Uint8Array(N2 * 4),
      M2: new Uint8Array(N2 * 4),
    };
    const { H, M0, M1, M2 } = out;
    const cN = ctl.n,
      cn1 = cN - 1.001;
    const CI = new Int32Array(n),
      CU = row();
    const [moistR, expoR, forestR, shrubR, pathR, shoreR, sprayR, dampR, lichBR, toneBR, dryR, coastR, yardR] =
      Array.from({ length: 13 }, row);
    const ctlRows = [
      [ctl.moist, moistR],
      [ctl.expo, expoR],
      [C[4], forestR],
      [C[3], shrubR],
      [C[5], pathR],
      [C[6], shoreR],
      [S.rockB, rbR],
      [ctl.spray, sprayR],
      [ctl.damp, dampR],
      [S.lichB, lichBR],
      [S.toneB, toneBR],
      [C[2], dryR],
      [S.washed, washedR],
    ];
    if (LD) ctlRows.push([ctl.coast, coastR], [ctl.yard, yardR]);
    const [
      f4R,
      rcsR,
      fieldR,
      lowR,
      jvR,
      pcR,
      thinR,
      underR,
      inR,
      rockR,
      offR,
      nearR,
      seepR,
      lichR,
      toneR,
      mossR,
      rustR,
      soilR,
      shR,
    ] = Array.from({ length: 19 }, row);
    const rest = (k, i, z) => {
      const q = k * 4,
        b = base[k];
      if (b < -3) {
        H[k] = b;
        M0[q] = 255;
        M0[q + 1] = 128;
        M1[q + 3] = 255;
        M2[q + 2] = 128;
        M2[q + 3] = 128;
        return;
      }
      if (band) return;
      const x = XS[i],
        cq = cidx(x, z) * 4;
      H[k] = gsample(coreOut, coreOut.H, x, z);
      for (let a = 0; a < 4; a++) {
        M0[q + a] = coreOut.M0[cq + a];
        M1[q + a] = coreOut.M1[cq + a];
        M2[q + a] = coreOut.M2[cq + a];
      }
    };
    const varying = ctlRows.filter(([A, R]) => {
      const v = flatValue(A);
      if (v === null) return true;
      R.fill(v);
      return false;
    });
    const sampleRow = (k0, z, m, j) => {
      let cfz = (z - ctl.z0) / ctl.cell - 0.5;
      cfz = cfz < 0 ? 0 : cfz > cn1 ? cn1 : cfz;
      const cj = cfz | 0,
        cv = cfz - cj;
      for (let e = 0; e < m; e++) {
        const i = live[e];
        CU[e] = scols.U[i];
        CI[e] = scols.I[i] + cj * cN;
      }
      for (let r = 0; r < varying.length; r++) lerpRow(varying[r][0], varying[r][1], CI, CU, cv, cN, m);
      coarse(F6, f6R, m, j);
      coarse(F4, f4R, m, j);
    };
    const coverRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          x = XS[i];
        const dsp = clamp(CVF[k], -1.5, 1.5) * 1.8,
          dsp2 = f6R[e] * 1.2;
        const qx = x + ca * dsp - sa * dsp2,
          qz = z + sa * dsp + ca * dsp2;
        rcsR[e] = mix(at(C[0], qx, qz), at(ctl.rockW2, qx, qz), 0.5);
      }
    };
    const rankRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          b = base[k],
          rcs = rcsR[e],
          rb = rbR[e],
          inland = ss(1.0, 3.0, b);
        inR[e] = inland;
        let r, field;
        if (LD) {
          const cd = coastR[e],
            yd = yardR[e],
            washed0 = washedR[e];
          const reach = ss(0.25, 1.0, b + yd * 0.2) * ss(1.5, 7 - yd * 3, cd + (TN[k] - 0.5) * 4) * (1 - washed0);
          lowR[e] = 1 - ss(1.5, 3.5, b);
          const open =
            mix(P.shoreSeams * (0.6 + 0.9 * yd), P.seams, inland) *
            reach *
            (0.5 + 0.5 * camW(XS[i], z)) *
            (PG ? P.planKeep : 1);
          r = mix(rcs, 0.04 + (0.96 - open) * rcs, ss(0.1, 0.35, rcs));
          r = Math.max(r, mix(1.0, 0.96 - open, reach) * (1 - ss(0.8, 1.8, b)));
        } else {
          r = mix(rcs, 0.04 + 0.86 * rcs, ss(0.1, 0.35, rcs) * (0.3 + 0.7 * inland));
          r = Math.max(r, 0.97 * (1 - ss(0.8, 1.8, b)));
        }
        r = sat(r + rb);
        field = r - (0.04 + 0.92 * RK[k]);
        if (rcs + rb < 0.03 && b > 1.8) field = -0.5;
        const vr = VR[k],
          veg0 = G.VEG[k];
        const jv = veg0 * ss(1.2, 2.2, b) * ss(0.3, 0.6, vr + veg0 * 0.3) * (LD ? 0.4 : 1);
        field -= jv * 0.7 + G.FOOT[k] * 0.15 * inland * ss(0.4, 0.7, vr);
        fieldR[e] = field;
        jvR[e] = jv;
      }
    };
    const plantRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          b = base[k],
          path = pathR[e],
          cr2 = rcsR[e] + rbR[e];
        let field = fieldR[e];
        let pc = 0,
          thinS = 0,
          underS = 0;
        if (PG && PG.S[k] > 0.01) {
          pc = PG.C[k] * 0.5 + PG.S[k] * 0.5;
          const pf =
            (0.45 - pc) * 0.6 +
            (0.5 - LS[k]) * 0.4 * (1 - ss(0.8, 1, pc)) +
            (1 - ss(0.02, 0.15, PG.S[k])) * 0.5 +
            (1 - ss(0.2, 0.5, b)) * 0.5;
          if (pf < field) field = pf;
          thinS = ss(0.1, 0.5, PG.S[k]) * ss(0.3, 0.7, cr2);
          if (P.planMeadow) underS = ss(0.04, 0.3, PG.S[k]) * (1 - ss(0.3, 0.7, cr2));
        }
        if (LD) thinS = Math.max(thinS, ss(0.55, 0.85, cr2) * 0.8);
        if (PG && P.planMeadow && path > 0.1) underS = Math.max(underS, ss(0.1, 0.5, path) * (1 - ss(0.3, 0.7, cr2)));
        if (fix && G.LIP[k] > 0 && FX.inLedge(XS[i], z))
          field = Math.max(field, mix(-0.3, 0.15, G.LIP[k]) + (0.5 - LS[k]) * 0.2);
        if (PV && PV.slab[k] > 0) field = Math.max(field, mix(-0.2, 0.25, PV.slab[k]));
        fieldR[e] = field;
        pcR[e] = pc;
        thinR[e] = thinS;
        underR[e] = underS;
      }
    };
    const liftRow = (k0, z, m) => {
      site(ctl.lim, f1R, m, z);
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          b = base[k],
          rockW = ss(-0.2, 0.2, fieldR[e]);
        let off = 0;
        const lim = Math.fround(f1R[e]);
        if (lim > 0.001 && b > -2.5) {
          off = OFF[k] + mix(-0.04 + (VR[k] - 0.5) * 0.06, 0.03, rockW);
          off *= 1 - 0.6 * ss(0.2, 0.8, pathR[e]);
          off *= ss(-2.5, -0.8, b);
          off = softCap(off, lim);
        }
        rockR[e] = rockW;
        offR[e] = off;
      }
    };
    const lichRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          b = base[k],
          cvx = OFF[k] - OB[k],
          spray = sprayR[e],
          damp = dampR[e];
        const nearJ = 1 - ss(0, 1.6, G.JD[k]);
        const shelter = (1 - spray * (1 - 0.6 * ss(3, 9, b))) * ss(0.4, 2.4 + spray * 1.2, b);
        const seep = sat(
          nearJ * 0.5 + G.FOOT[k] * 0.6 + sat(-cvx * 2.5) * 0.6 + (1 - ss(0.0, 0.12, fieldR[e])) * 0.5 * inR[e],
        );
        const wetG = sat(ss(0.2, 0.62, damp) * 0.85 + seep * 0.2);
        const hab = 0.08 + shelter * (0.27 + 0.58 * wetG) + (1 - shelter) * (0.2 + 0.2 * wetG) * ss(0.5, 1.8, b);
        lichR[e] = sat(
          hab +
            (AC[k] - 0.5) * mix(0.4, 0.25, ss(0.5, 0.9, hab)) * ss(0.3, 1.2, b) +
            seep * 0.06 -
            forestR[e] * 0.15 +
            lichBR[e],
        );
        nearR[e] = nearJ;
        seepR[e] = seep;
      }
    };
    const toneRow = (k0, z, m, j) => {
      const cr0 = ((j * cf) | 0) * CF.n;
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          cvx = OFF[k] - OB[k],
          moist = moistR[e],
          rgh = G.RGH[k];
        let tone =
          0.5 +
          (TN[k] - 0.5) * 0.6 -
          (moist - 0.5) * 0.15 -
          nearR[e] * 0.04 -
          G.FOOT[k] * 0.05 +
          G.LIP[k] * 0.05 -
          forestR[e] * 0.06 -
          (rgh - 0.4) * P.roughDark +
          toneBR[e];
        tone +=
          (clamp(cvx * 1.5, -0.5, 0.5) * 0.2 - seepR[e] * 0.05 + LICH[cr0 + cI[live[e]]] * 0.05) * (0.4 + lichR[e]);
        toneR[e] = sat(tone);
      }
    };
    const mossRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          b = base[k],
          vr = VR[k],
          cvx = OFF[k] - OB[k],
          shore = shoreR[e],
          mot = MOT[k];
        const edge = 1 - ss(0.0, 0.06, Math.abs(fieldR[e] + 0.02));
        const veg = LD ? ss(0.5, 1.5, b) * (1 - shore * 0.5) : inR[e] * (1 - shore);
        mossR[e] = sat(
          (ss(0.88, 0.98, vr) * 0.45 +
            nearR[e] * 0.35 * ss(0.4, 0.7, vr) +
            G.FOOT[k] * 0.3 +
            (moistR[e] - 0.65) * 1.0 +
            forestR[e] * 0.25 +
            edge * 0.15 * ss(0.5, 0.75, vr) +
            sat(-cvx * 2) * 0.15) *
            veg,
        );
        rustR[e] =
          sat(edge * 0.8 * ss(0.7, 0.9, 1 - vr + (mot - 0.5) * 0.6) + G.VEG[k] * 0.45 * ss(0.6, 0.85, mot)) * veg;
      }
    };
    const groundRow = (k0, z, m) => {
      for (let e = 0; e < m; e++) {
        const k = k0 + live[e],
          vr = VR[k],
          forest = forestR[e],
          shrub = shrubR[e],
          vg = PV ? PV.verge[k] : 0;
        const thin = 1 - ss(0.0, 0.16, -fieldR[e]);
        let dry = sat(dryR[e] * 0.9 + 0.05 + (vr - 0.5) * 0.2 + thin * 0.22 - (moistR[e] - 0.5) * 0.3 + vg * 0.3);
        if (LD) dry = mix(dry, 0.62 + (vr - 0.5) * 0.3, Math.max(lowR[e] * 0.8, ss(0.6, 0.95, rcsR[e]) * 0.6));
        if (pcR[e] > 0) dry = mix(dry, sat(0.15 + PG.D[k] * 0.85), ss(0.1, 0.6, PG.S[k]));
        dryR[e] = dry;
        const soil = sat(
          Math.max(forest * 0.8, shrub * 0.7) +
            (LOCK[k] - 0.5) * 0.3 * (forest + shrub > 0.05 ? 1 : 0) +
            jvR[e] * 0.5 * ss(0.35, 0.65, vr),
        );
        let so = Math.max(soil * (1 - vg), thinR[e] * 0.2);
        const underS = underR[e];
        if (underS > 0 && so < 0.3) so = Math.max(so, 0.2 + 0.08 * underS);
        soilR[e] = so;
        const h = base[k] + offR[e];
        shR[e] = sat(
          Math.max(
            Math.max(shoreR[e] * 0.7, washedR[e]),
            1 - ss(0.3, 1.3 + expoR[e] * 0.6, h + (vr - 0.5) * 0.4 + (TN[k] - 0.5) * 0.6),
          ),
        );
      }
    };
    const held_ = band ? recorder() : null;
    const writeRow = (k0, z, m) => {
      const near = extras.filter((E) => z > E.bb[1] && z < E.bb[3]),
        crops = geo.A.apply && (!geo.A.touches || geo.A.touches(z));
      if (geo.A.apply && !crops) o.free = 0;
      const later = band ? given.boxes.filter((B) => z >= B[1] && z <= B[3]) : null;
      for (let e = 0; e < m; e++) {
        const i = live[e],
          k = k0 + i,
          q = k * 4,
          b = base[k],
          x = XS[i],
          off = offR[e];
        let h = b + off;
        o.h = h;
        o.rock = fieldR[e];
        o.tone = toneR[e];
        o.moss = mossR[e];
        o.rust = rustR[e];
        o.dry = dryR[e];
        o.soil = soilR[e];
        o.path = PT
          ? PV
            ? PV.val[k] > 0.3
              ? 0.3 + (PV.val[k] - 0.3) * (1 - 0.4 * rockR[e])
              : PV.val[k]
            : 0
          : pathR[e];
        o.shore = shR[e];
        if (LD) o.joint = HOL[k];
        else {
          const sw = SW ? SW[k] : 0;
          o.joint =
            (1 - ss(0, Math.max(0.1, cell * 1.1), G.JD[k])) *
            mix(0.3 + 0.7 * ss(0.35, 0.75, VR[k] + G.VEG[k]), 0.8, sw) *
            1;
        }
        o.lich = lichR[e];
        o.cav = sat(0.5 + (OFF[k] - OB2[k]) * 2.5 + (OFF[k] - OB[k]) * 0.6);
        o.stain = sat(0.5 + clamp(f4R[e] * 1.0, -0.3, 0.4) - washedR[e]);
        if (later) {
          let hit = false;
          for (let a = 0; a < later.length; a++)
            if (x >= later[a][0] && x <= later[a][2]) {
              hit = true;
              break;
            }
          if (hit) {
            held_.push(k, off, LH[k], LS[k], o);
            continue;
          }
        }
        h = finish(x, z, b, off, h, near, crops, LH[k], LS[k], sw2);
        H[k] = h;
        pack8(o, M0, M1, M2, q);
      }
    };
    eachRow([sampleRow, coverRow, rankRow, plantRow, liftRow, lichRow, toneRow, mossRow, groundRow, writeRow], rest);
    if (band) return { ...out, later: held_.done() };
    if (isCore) Object.assign(out, { OFF, x0, z0, n, cell });
    return out;
  }
  function finish(x, z, b, off, h, near, crops, lh, ls, sw2) {
    if (crops) {
      o.free = 0;
      const a2 = geo.A.apply(x, z, b, off, o);
      if (a2 !== off) {
        const la = o.free ? P.maxOffset : at(ctl.limA, x, z);
        h = b + (la > 0.001 ? softCap(a2, la) : 0);
      }
    }
    for (let a = 0; a < near.length; a++) {
      const E = near[a];
      if (x > E.bb[0] && x < E.bb[2]) h = E.apply(x, z, b, h, o);
    }
    if (fix && FX.inShallows(x, z)) {
      h = FX.shallows(x, z, h, lh, LD ? ls : 0.5, sw2);
      const w = sw2.w;
      if (w > 0) {
        const c = ss(0, 0.4, w);
        o.rock = mix(o.rock, 0.4, c);
        o.shore = Math.max(o.shore, c);
        o.soil *= 1 - c;
        o.path *= 1 - c;
        o.moss *= 1 - c;
        o.rust *= 1 - c;
        o.cav = mix(o.cav, sat(0.5 + lh * 2), c);
        o.joint = Math.max(o.joint, 0.8 * c);
      }
    }
    return h;
  }
  const share = () => {
    if ((geo.A.shapes && geo.A.shapes.length) || (geo.A.apply && !geo.A.reach) || (PL && !PL.buf)) return null;
    const boxes = [...(geo.A.apply ? geo.A.reach : []), ...extras.flatMap((E) => E.parts || [E.bb])];
    const { at: _a, Hs: _s, Hw: _w, limA: _l, ...C0 } = ctl,
      { gx, gz, B, B2, corr, rock, ...S0 } = S;
    C0.C = C.map((A, i) => (i === 1 ? null : A));
    return {
      ctl: C0,
      P,
      mac: {
        ...mac,
        pl: mac.pl.map((A, i) => ([0, 3, 4, 7].includes(i) ? A.slice() : null)),
        planting: PL ? PL.buf : null,
      },
      given: { geo: { S: S0, A: { features: geo.A.features } }, fix, core, cams, slabs, boxes },
    };
  };
  function complete(g, x0, z0, size, n, base, isCore, laters) {
    const cell = size / n,
      { H, M0, M1, M2 } = g,
      sw2 = { w: 0 },
      copy = isCore ? null : copyTest();
    if (copy)
      for (let j = 0; j < n; j++) {
        const z = z0 + (j + 0.5) * cell;
        if (!copy(core.x0 + core.size / 2, z)) continue;
        for (let i = 0; i < n; i++) {
          const k = j * n + i,
            x = x0 + (i + 0.5) * cell;
          if (base[k] < -3 || !copy(x, z)) continue;
          const q = k * 4,
            cq = cidx(x, z) * 4;
          H[k] = gsample(coreOut, coreOut.H, x, z);
          for (let a = 0; a < 4; a++) {
            M0[q + a] = coreOut.M0[cq + a];
            M1[q + a] = coreOut.M1[cq + a];
            M2[q + a] = coreOut.M2[cq + a];
          }
        }
      }
    if (geo.A.apply) o.free = 0;
    for (const { j0, K, V } of laters) {
      let row = -1,
        near = null,
        crops = false;
      for (let e = 0; e < K.length; e++) {
        const k = j0 * n + K[e],
          j = (k / n) | 0,
          i = k - j * n,
          x = x0 + (i + 0.5) * cell,
          z = z0 + (j + 0.5) * cell,
          b = base[k],
          v = e * REC;
        if (j !== row) {
          row = j;
          near = extras.filter((E) => z > E.bb[1] && z < E.bb[3]);
          crops = geo.A.apply && (!geo.A.touches || geo.A.touches(z));
        }
        for (let c = 0; c < 13; c++) o[OKEYS[c]] = V[v + 3 + c];
        H[k] = finish(x, z, b, V[v], o.h, near, crops, V[v + 1], V[v + 2], sw2);
        pack8(o, M0, M1, M2, k * 4);
      }
    }
    if (isCore) {
      Object.assign(g, { x0, z0, n, cell });
      coreOut = g;
    }
    return g;
  }
  function fillCopied(OFF, x0, z0, size, n, base, from) {
    const cell = size / n,
      copy = copyTest();
    if (!copy) return;
    coreOut = { OFF: from, x0: core.x0, z0: core.z0, n, cell: core.size / n };
    for (let j = 0; j < n; j++) {
      const z = z0 + (j + 0.5) * cell;
      if (!copy(core.x0 + core.size / 2, z)) continue;
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          x = x0 + (i + 0.5) * cell;
        if (!(base[k] < -3) && copy(x, z)) OFF[k] = coreOut.OFF[cidx(x, z)];
      }
    }
    coreOut = null;
  }
  const spread = { share, plan, geoBase, coverBase, copyTest, paths, steps, complete, fillCopied, hasSlabs: !!slabs };
  return {
    compose,
    held,
    spread,
    o,
    geo,
    core,
    slabs,
    baseGrid,
    planting: PL,
    keepOut: fix ? [[73, -86, 92, -72]] : [],
    release() {
      coreOut = null;
    },
  };
}
export const GEO_KEYS = ['O', 'JD', 'VEG', 'TONE', 'FOOT', 'LIP', 'RGH', 'BIAS', 'A'];
export function applyRanks(A, E) {
  if (E) remap(A, E.lut, E.lo, E.sc, E.B);
}

const OKEYS = ['h', 'rock', 'tone', 'moss', 'rust', 'dry', 'soil', 'path', 'shore', 'joint', 'lich', 'cav', 'stain'],
  REC = 16;
function recorder() {
  let K = new Int32Array(4096),
    V = new Float64Array(4096 * REC),
    c = 0;
  return {
    push(k, off, lh, ls, o) {
      if (c === K.length) {
        const K2 = new Int32Array(c * 2),
          V2 = new Float64Array(c * 2 * REC);
        K2.set(K);
        V2.set(V);
        K = K2;
        V = V2;
      }
      const v = c * REC;
      K[c++] = k;
      V[v] = off;
      V[v + 1] = lh;
      V[v + 2] = ls;
      for (let q = 0; q < 13; q++) V[v + 3 + q] = o[OKEYS[q]];
    },
    done: () => ({ K: K.slice(0, c), V: V.slice(0, c * REC) }),
  };
}
function gsample(g, A, x, z) {
  const n = g.n;
  let fx = (x - g.x0) / g.cell - 0.5,
    fz = (z - g.z0) / g.cell - 0.5;
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * n + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
}

function flatValue(A) {
  const v = A[0];
  if (!Number.isFinite(v) || (1 / v < 0 && v === 0)) return null;
  for (let k = 1; k < A.length; k++) if (A[k] !== v || (v === 0 && 1 / A[k] < 0)) return null;
  return v;
}

function lerpRow(A, out, CI, CU, cv, cN, m) {
  for (let e = 0; e < m; e++) {
    const ci = CI[e],
      cu = CU[e],
      a = A[ci] + (A[ci + 1] - A[ci]) * cu,
      c = A[ci + cN] + (A[ci + cN + 1] - A[ci + cN]) * cu;
    out[e] = a + (c - a) * cv;
  }
}

function coarseRow(A, out, { I, U }, live, m, j, st, cn) {
  const fz = j / st,
    b = fz | 0,
    v = fz - b,
    r = b * cn;
  for (let e = 0; e < m; e++) {
    const i = live[e],
      u = U[i],
      c = r + I[i];
    out[e] = (A[c] * (1 - u) + A[c + 1] * u) * (1 - v) + (A[c + cn] * (1 - u) + A[c + cn + 1] * u) * v;
  }
}
function pack8(o, M0, M1, M2, q) {
  M0[q] = e8(0.5 + o.rock * 1.25);
  M0[q + 1] = e8(o.tone);
  M0[q + 2] = e8(o.moss);
  M0[q + 3] = e8(o.rust);
  M1[q] = e8(o.dry);
  M1[q + 1] = e8(o.soil);
  M1[q + 2] = e8(o.path);
  M1[q + 3] = e8(o.shore);
  M2[q] = e8(o.joint);
  M2[q + 1] = e8(o.lich);
  M2[q + 2] = e8(o.cav);
  M2[q + 3] = e8(o.stain);
}

function gridCols(g, XS) {
  const I = new Int32Array(XS.length),
    U = new Float64Array(XS.length),
    top = g.n - 1.001;
  for (let i = 0; i < XS.length; i++) {
    let fx = (XS[i] - g.x0) / g.cell - 0.5;
    fx = fx < 0 ? 0 : fx > top ? top : fx;
    const a = fx | 0;
    I[i] = a;
    U[i] = fx - a;
  }
  return { I, U };
}
function gridRow(g, A, out, { I, U }, live, m, z) {
  const n = g.n,
    top = n - 1.001;
  let fz = (z - g.z0) / g.cell - 0.5;
  fz = fz < 0 ? 0 : fz > top ? top : fz;
  const j = fz | 0,
    v = fz - j,
    r = j * n;
  for (let e = 0; e < m; e++) {
    const i = live[e],
      u = U[i],
      k = r + I[i];
    out[e] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  }
}

function tileRow(A, out, n, AI, AJ, AU, AV, m) {
  const mm = n - 1;
  for (let e = 0; e < m; e++) {
    const i = AI[e],
      j = AJ[e],
      u = AU[e],
      v = AV[e],
      i1 = (i + 1) & mm,
      r0 = j * n,
      r1 = ((j + 1) & mm) * n;
    out[e] =
      ((A[r0 + i] * (1 - u) + A[r0 + i1] * u) * (1 - v) + (A[r1 + i] * (1 - u) + A[r1 + i1] * u) * v) * (1 / 255);
  }
}

function softCap(v, lim) {
  const a = Math.abs(v),
    k = lim * 0.6;
  if (a <= k) return v;
  const r = lim - k,
    e = k + r * Math.tanh((a - k) / r);
  return v < 0 ? -e : e;
}

const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function bakeGrid(L, surf, x0, z0, size, n, parent, hero, sun) {
  const cell = size / n,
    N2 = n * n,
    margin = size * 0.06;
  if (!(hero && parent)) {
    const g =
      (!parent && surf.ready) ||
      surf.compose(x0, z0, size, n, surf.held && surf.held(x0, z0, size) ? null : surf.baseGrid(x0, z0, size, n));
    if (parent)
      for (let j = 0; j < n; j++) {
        const z = z0 + (j + 0.5) * cell,
          ez = Math.min(z - z0, z0 + size - z),
          edge = Math.ceil(margin / cell) + 1;
        for (let i = 0; i < n; i++) {
          if (i === edge && ez >= margin && n - edge > i) i = n - edge;
          const x = x0 + (i + 0.5) * cell,
            e = Math.min(Math.min(x - x0, z - z0), Math.min(x0 + size - x, z0 + size - z));
          if (e < margin) {
            const k = j * n + i;
            g.H[k] = mix(gridH(parent, x, z), g.H[k], ss(cell * 2, margin, e));
          }
        }
      }
    return { x0, z0, size, n, cell, H: g.H, M0: g.M0, M1: g.M1, M2: g.M2 };
  }
  const { hab0, act } = heroPlan(L, x0, z0, size, n, parent, hero);
  return {
    x0,
    z0,
    size,
    n,
    cell,
    ...heroRows(x0, z0, size, n, parent, hero, surf.o, hab0, act, 0, n, (i, j, x, z) => L.height(x, z)),
  };
}

export function heroPlan(L, x0, z0, size, n, parent, hero) {
  const cell = size / n;
  let hab0 = 0;
  if (parent.M2) {
    for (let i = 0; i < 16; i++)
      hab0 +=
        gridC(
          parent,
          parent.M2,
          1,
          x0 + size / 2 + Math.cos(i * 2.4) * (1 + i * 0.3),
          z0 + size / 2 + Math.sin(i * 2.4) * (1 + i * 0.3),
        ) / 16;
  }
  const TS = 64,
    tn = Math.ceil(n / TS),
    act = new Uint8Array(tn * tn),
    pr = {};
  const KEYS = ['h', 'rock', 'tone', 'moss', 'rust', 'dry', 'soil', 'path', 'shore', 'joint', 'lich', 'cav', 'stain'],
    before = new Float64Array(KEYS.length);
  const probe = (x, z) => {
    inherit(pr, parent, x, z);
    for (let c = 0; c < KEYS.length; c++) before[c] = pr[KEYS[c]];
    hero(x, z, pr, L.height(x, z));
    for (let c = 0; c < KEYS.length; c++) if (pr[KEYS[c]] !== before[c]) return true;
    return false;
  };
  for (let tj = 0; tj < tn; tj++)
    for (let ti = 0; ti < tn; ti++) {
      let on = false;
      for (let b = 0; b < 3 && !on; b++)
        for (let a = 0; a < 3 && !on; a++) on = probe(x0 + (ti + a / 2) * TS * cell, z0 + (tj + b / 2) * TS * cell);
      if (on)
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const u = ti + a,
              v = tj + b;
            if (u >= 0 && v >= 0 && u < tn && v < tn) act[v * tn + u] = 1;
          }
    }
  return { hab0, act };
}

export function heroCrop(parent, z0, size) {
  const n = parent.n,
    at = (z) => clamp((z - parent.z0) / parent.cell - 0.5, 0, n - 1.001) | 0,
    a = at(z0),
    b = Math.min(n, at(z0 + size) + 3);
  const cut = (A, w) => A.slice(a * n * w, b * n * w);
  return {
    x0: parent.x0,
    z0: parent.z0,
    n,
    cell: parent.cell,
    off: a * n,
    H: cut(parent.H, 1),
    M0: cut(parent.M0, 4),
    M1: cut(parent.M1, 4),
    M2: cut(parent.M2, 4),
  };
}

export function heroRows(x0, z0, size, n, parent, hero, O, hab0, act, j0, j1, height) {
  const cell = size / n,
    N2 = n * (j1 - j0),
    margin = size * 0.06,
    tn = Math.ceil(n / 64),
    off = parent.off || 0;
  const H = new Float32Array(N2),
    M0 = new Uint8Array(N2 * 4),
    M1 = new Uint8Array(N2 * 4),
    M2 = new Uint8Array(N2 * 4);
  const pn = parent.n,
    PH = parent.H,
    XS = new Float64Array(n);
  for (let i = 0; i < n; i++) XS[i] = x0 + (i + 0.5) * cell;
  const cols = gridCols(parent, XS);
  const top = pn - 1.001,
    r4 = pn * 4;
  const fillRow = (j) => {
    const z = z0 + (j + 0.5) * cell;
    let fz = (z - parent.z0) / parent.cell - 0.5;
    fz = fz < 0 ? 0 : fz > top ? top : fz;
    const b = fz | 0,
      v = fz - b;
    for (let i = 0; i < n; i++) {
      const k = (j - j0) * n + i,
        q = k * 4;
      if (act[(j >> 6) * tn + (i >> 6)]) {
        heroCell(i, j, z, k);
        continue;
      }
      const u = cols.U[i],
        c = b * pn + cols.I[i] - off;
      H[k] = (PH[c] * (1 - u) + PH[c + 1] * u) * (1 - v) + (PH[c + pn] * (1 - u) + PH[c + pn + 1] * u) * v;
      const c4 = c * 4,
        w0 = (1 - u) * (1 - v),
        w1 = u * (1 - v),
        w2 = (1 - u) * v,
        w3 = u * v;
      up4(parent.M0, M0, c4, r4, q, w0, w1, w2, w3);
      up4(parent.M1, M1, c4, r4, q, w0, w1, w2, w3);
      up4(parent.M2, M2, c4, r4, q, w0, w1, w2, w3);
    }
  };
  const heroCell = (i, j, z, k) => {
    const x = XS[i],
      q = k * 4;
    const base = height(i, j, x, z);
    if (base < -3) {
      H[k] = base;
      M0[q] = 255;
      M0[q + 1] = 128;
      M1[q + 3] = 255;
      M2[q + 2] = 128;
      M2[q + 3] = 128;
      return;
    }
    const o = inherit(O, parent, x, z);
    const t0 = o.tone,
      r0 = o.rock;
    hero(x, z, o, base);
    if (o.tone !== t0 || o.rock !== r0) {
      o.joint = 0;
      o.cav = 0.5;
      o.lich = Math.max(o.lich, hab0);
    }
    let h = o.h;
    const e = Math.min(Math.min(x - x0, z - z0), Math.min(x0 + size - x, z0 + size - z)),
      w = ss(cell * 2, margin, e);
    if (w < 1) h = mix(gridH(parent, x, z), h, w);
    H[k] = h;
    pack8(o, M0, M1, M2, q);
  };
  for (let j = j0; j < j1; j++) fillRow(j);
  return { H, M0, M1, M2 };
}

function up4(S, D, c4, r4, q, w0, w1, w2, w3) {
  for (let e = 0; e < 4; e++) {
    const s = c4 + e;
    D[q + e] = (S[s] * w0 + S[s + 4] * w1 + S[s + r4] * w2 + S[s + r4 + 4] * w3 + 0.5) | 0;
  }
}
const INH = new Float64Array(12);
function taps(A, at, k, r, w0, w1, w2, w3) {
  for (let c = 0; c < 4; c++) {
    const s = k + c;
    INH[at + c] = A[s] * w0 + A[s + 4] * w1 + A[s + r] * w2 + A[s + r + 4] * w3;
  }
}
function inherit(o, g, x, z) {
  const n = g.n;
  let fx = clamp((x - g.x0) / g.cell - 0.5, 0, n - 1.001),
    fz = clamp((z - g.z0) / g.cell - 0.5, 0, n - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = (j * n + i - (g.off || 0)) * 4,
    r = n * 4;
  const w0 = ((1 - u) * (1 - v)) / 255,
    w1 = (u * (1 - v)) / 255,
    w2 = ((1 - u) * v) / 255,
    w3 = (u * v) / 255;
  const f = INH;
  taps(g.M0, 0, k, r, w0, w1, w2, w3);
  taps(g.M1, 4, k, r, w0, w1, w2, w3);
  o.h = gridH(g, x, z);
  o.rock = (f[0] - 0.5) / 1.25;
  o.tone = f[1];
  o.moss = f[2];
  o.rust = f[3];
  o.dry = f[4];
  o.soil = f[5];
  o.path = f[6];
  o.shore = f[7];
  if (g.M2) {
    taps(g.M2, 8, k, r, w0, w1, w2, w3);
    o.joint = f[8];
    o.lich = f[9];
    o.cav = f[10];
    o.stain = f[11];
  }
  return o;
}
export function gridH(g, x, z) {
  const n = g.n;
  let fx = (x - g.x0) / g.cell - 0.5,
    fz = (z - g.z0) / g.cell - 0.5;
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * n + i - (g.off || 0),
    H = g.H;
  return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
}
export function gridC(g, A, c, x, z) {
  const n = g.n;
  const i = clamp(((x - g.x0) / g.cell) | 0, 0, n - 1),
    j = clamp(((z - g.z0) / g.cell) | 0, 0, n - 1);
  return A[(j * n + i) * 4 + c] / 255;
}
