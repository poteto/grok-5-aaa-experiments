import { loadAsset } from '../engine/util.js';
import { parsePack } from './codec.js';
import { worldJob } from '../fast/world/pool.js';

export const EXT = 7168,
  FARX = 40960,
  CORE_C = [300, 250],
  CORE_S = 2048,
  NEAR_S = 448;
const assetUrl = (n) => new URL(`./assets/${n}.bin`, import.meta.url).href;
const assetLocal = (n) =>
  loadAsset(assetUrl(n)).then(async (b) => {
    await globalThis[Symbol.for('engine.aheadKick')];
    return parsePack(b);
  });
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function gridOf(data, n, cx, cz, size) {
  const ox = cx - size / 2,
    oz = cz - size / 2,
    inv = n / size,
    mx = n - 1.001;
  const at = (x, z) => {
    let u = (x - ox) * inv - 0.5,
      v = (z - oz) * inv - 0.5;
    u = u < 0 ? 0 : u > mx ? mx : u;
    v = v < 0 ? 0 : v > mx ? mx : v;
    const i = u | 0,
      j = v | 0,
      k = j * n + i;
    u -= i;
    v -= j;
    return (data[k] * (1 - u) + data[k + 1] * u) * (1 - v) + (data[k + n] * (1 - u) + data[k + n + 1] * u) * v;
  };
  const hs = size / 2,
    inner = hs * 0.8499,
    outer = hs * 0.9801;
  const w = (x, z) => {
    const d = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    return d < inner ? 1 : d > outer ? 0 : 1 - ss(0.85, 0.98, d / hs);
  };
  return { data, n, cx, cz, size, cell: size / n, at, w };
}
function cubic(G, x, z) {
  const u = (x - G.cx + G.size / 2) / G.cell - 0.5,
    v = (z - G.cz + G.size / 2) / G.cell - 0.5,
    i = Math.floor(u),
    j = Math.floor(v),
    fu = u - i,
    fv = v - j,
    n = G.n,
    d = G.data;
  const c = (a, b, e, f, t) => b + 0.5 * t * (e - a + t * (2 * a - 5 * b + 4 * e - f + t * (3 * (b - e) + f - a)));
  let r = [0, 0, 0, 0];
  for (let q = 0; q < 4; q++) {
    const o = (j + q - 1) * n + i;
    r[q] = c(d[o - 1], d[o], d[o + 1], d[o + 2], fu);
  }
  return c(r[0], r[1], r[2], r[3], fv);
}
const _tgCache = new Map();
function toGrid(A, n) {
  const m = Math.round(Math.sqrt(A.length));
  if (m === n) return A;
  const ck = m * 65536 + n;
  let tab = _tgCache.get(ck);
  if (!tab) {
    const idx = new Int32Array(n),
      fr = new Float64Array(n),
      mx = m - 1.001;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n - 0.5;
      let u = (x - -0.5) * m - 0.5;
      u = u < 0 ? 0 : u > mx ? mx : u;
      const ii = u | 0;
      idx[i] = ii;
      fr[i] = u - ii;
    }
    tab = { idx, fr };
    _tgCache.set(ck, tab);
  }
  const { idx, fr } = tab,
    o = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const row0 = idx[j] * m,
      row1 = row0 + m,
      v = fr[j],
      ov = 1 - v,
      dst = j * n;
    for (let i = 0; i < n; i++) {
      const ii = idx[i],
        u = fr[i],
        ou = 1 - u;
      o[dst + i] = (A[row0 + ii] * ou + A[row0 + ii + 1] * u) * ov + (A[row1 + ii] * ou + A[row1 + ii + 1] * u) * v;
    }
  }
  return o;
}
function half(A, n) {
  const m = n >> 1,
    o = new Float32Array(m * m);
  for (let j = 0; j < m; j++) {
    const r0 = 2 * j * n,
      r1 = r0 + n,
      dm = j * m;
    for (let i = 0; i < m; i++) {
      const k = r0 + 2 * i,
        k1 = r1 + 2 * i;
      o[dm + i] = 0.25 * (A[k] + A[k + 1] + A[k1] + A[k1 + 1]);
    }
  }
  return o;
}
function box(A, n, r) {
  const t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    s = 1 / (2 * r + 1),
    n1 = n - 1;
  for (let j = 0; j < n; j++) {
    let a = 0;
    const b = j * n;
    for (let i = -r; i <= r; i++) a += A[b + (i < 0 ? 0 : i > n1 ? n1 : i)];
    for (let i = 0; i < n; i++) {
      t[b + i] = a * s;
      const p = i + r + 1,
        q = i - r;
      a += A[b + (p > n1 ? n1 : p)] - A[b + (q < 0 ? 0 : q)];
    }
  }
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (let j = -r; j <= r; j++) a += t[(j < 0 ? 0 : j > n1 ? n1 : j) * n + i];
    for (let j = 0; j < n; j++) {
      o[j * n + i] = a * s;
      const p = j + r + 1,
        q = j - r;
      a += t[(p > n1 ? n1 : p) * n + i] - t[(q < 0 ? 0 : q) * n + i];
    }
  }
  return o;
}

function spread(n, cell, src, maxD) {
  const N = n * n,
    d = new Float32Array(N).fill(maxD),
    s = new Int32Array(N).fill(-1),
    dg = cell * Math.SQRT2;
  for (let k = 0; k < N; k++)
    if (src(k)) {
      d[k] = 0;
      s[k] = k;
    }
  for (let j = 1; j < n - 1; j++) {
    const row = j * n;
    for (let i = 1; i < n - 1; i++) {
      const k = row + i;
      let dk = d[k],
        sk = s[k],
        v;
      v = d[k - 1] + cell;
      if (v < dk) {
        dk = v;
        sk = s[k - 1];
      }
      v = d[k - n] + cell;
      if (v < dk) {
        dk = v;
        sk = s[k - n];
      }
      v = d[k - n - 1] + dg;
      if (v < dk) {
        dk = v;
        sk = s[k - n - 1];
      }
      v = d[k - n + 1] + dg;
      if (v < dk) {
        dk = v;
        sk = s[k - n + 1];
      }
      d[k] = dk;
      s[k] = sk;
    }
  }
  for (let j = n - 2; j >= 1; j--) {
    const row = j * n;
    for (let i = n - 2; i >= 1; i--) {
      const k = row + i;
      let dk = d[k],
        sk = s[k],
        v;
      v = d[k + 1] + cell;
      if (v < dk) {
        dk = v;
        sk = s[k + 1];
      }
      v = d[k + n] + cell;
      if (v < dk) {
        dk = v;
        sk = s[k + n];
      }
      v = d[k + n - 1] + dg;
      if (v < dk) {
        dk = v;
        sk = s[k + n - 1];
      }
      v = d[k + n + 1] + dg;
      if (v < dk) {
        dk = v;
        sk = s[k + n + 1];
      }
      d[k] = dk;
      s[k] = sk;
    }
  }
  for (let i = 0; i < n; i++) {
    d[i] = d[n + i];
    s[i] = s[n + i];
    d[N - n + i] = d[N - 2 * n + i];
    s[N - n + i] = s[N - 2 * n + i];
    d[i * n] = d[i * n + 1];
    s[i * n] = s[i * n + 1];
    d[i * n + n - 1] = d[i * n + n - 2];
    s[i * n + n - 1] = s[i * n + n - 2];
  }
  return { d, s };
}

const MAIN_KEYS = [
  'age',
  'scoria',
  'oldFlow',
  'debris',
  'drain',
  'ash',
  'fracture',
  'sulfur',
  'snow',
  'lichen',
  'hardness',
  'erosion',
  'grain',
  'sediment',
  'shelter',
  'lavaThick',
];
export function processMain(pm) {
  const meta = pm.meta,
    F = pm.fields,
    n = 1024;
  const h = half(F.h, 2048),
    layers = {};
  for (const k of MAIN_KEYS) layers[k] = toGrid(F[k], n);
  const so = toGrid(F.strataOff, n),
    strata = new Float32Array(h.length);
  for (let k = 0; k < h.length; k++) strata[k] = h[k] + so[k];
  layers.strata = strata;
  {
    const q = half(h, n),
      a = box(q, 512, 1),
      b = box(box(q, 512, 2), 512, 2),
      c5 = new Float32Array(q.length);
    for (let k = 0; k < q.length; k++) c5[k] = cl(((q[k] - a[k]) / 6) * 0.6 + ((q[k] - b[k]) / 25) * 0.7, -1, 1);
    layers.cavity = toGrid(c5, n);
  }
  return { meta, fields: F, h, layers, so };
}

const LV = ['lavaDist', 'flowX', 'flowZ', 'flowS', 'open', 'shear', 'lavaTemp', 'lavaDepth'];
const LOAD_ONLY = [
  'drain',
  'fracture',
  'sulfur',
  'lichen',
  'hardness',
  'erosion',
  'grain',
  'shelter',
  'lavaThick',
  'strata',
  'cavity',
  'flowX',
  'flowZ',
  'flowS',
  'open',
  'shear',
  'lavaTemp',
  'lavaDepth',
];
export function processLava(pl) {
  const n = 1024,
    N = n * n,
    cell = EXT / n,
    LN = 1024,
    [bx, bz, bw, bh] = pl.meta.box,
    core = {};
  for (const k of LV) {
    const o = new Float32Array(LN * LN).fill(k === 'lavaDist' ? 100 : 0),
      A = pl.fields[k];
    for (let j = 0; j < bh; j++) o.set(A.subarray(j * bw, (j + 1) * bw), (j + bz) * LN + bx);
    core[k] = o;
  }
  {
    const S = spread(LN, 2, (k) => core.lavaDist[k] < 99, 1600);
    const fx = core.flowX,
      fz = core.flowZ,
      fs = core.flowS,
      ld = core.lavaDist,
      Sd = S.d,
      Ss = S.s;
    for (let k = 0; k < LN * LN; k++)
      if (ld[k] >= 99) {
        const q = Ss[k];
        ld[k] = Math.min(1500, 99 + Sd[k]);
        if (q >= 0) {
          fx[k] = fx[q];
          fz[k] = fz[q];
          fs[k] = fs[q];
        }
      }
  }
  const cg = Object.fromEntries(LV.map((k) => [k, gridOf(core[k], LN, CORE_C[0], CORE_C[1], CORE_S)]));
  const layers = {};
  for (const k of [...LV, 'lava']) layers[k] = new Float32Array(N);
  const cDist = core.lavaDist,
    cOpen = core.open,
    cFlowS = core.flowS;
  const ox = CORE_C[0] - CORE_S / 2,
    oz = CORE_C[1] - CORE_S / 2,
    inv = LN / CORE_S,
    mx = LN - 1.001;
  const bilC = (data, x, z) => {
    let u = (x - ox) * inv - 0.5,
      v = (z - oz) * inv - 0.5;
    u = u < 0 ? 0 : u > mx ? mx : u;
    v = v < 0 ? 0 : v > mx ? mx : v;
    const i = u | 0,
      j = v | 0,
      q = j * LN + i;
    u -= i;
    v -= j;
    return (data[q] * (1 - u) + data[q + 1] * u) * (1 - v) + (data[q + LN] * (1 - u) + data[q + LN + 1] * u) * v;
  };
  const lDist = layers.lavaDist,
    lLava = layers.lava,
    lOpen = layers.open;
  for (let j = 0; j < n; j++) {
    const z = (j + 0.5) * cell - EXT / 2;
    if (Math.abs(z - CORE_C[1]) > 1000) {
      lDist.fill(1e9, j * n, (j + 1) * n);
      continue;
    }
    const fsz = Math.floor((z - CORE_C[1] + 1024) / 2) * LN;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * cell - EXT / 2,
        k = j * n + i;
      if (Math.abs(x - CORE_C[0]) > 1000) {
        lDist[k] = 1e9;
        continue;
      }
      for (const f of LV)
        if (f !== 'open')
          layers[f][k] = f === 'flowS' ? cFlowS[fsz + Math.floor((x - CORE_C[0] + 1024) / 2)] : cg[f].at(x, z);
      let c = 0,
        op = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const u = x + a * 2.3,
            v = z + b * 2.3;
          if (bilC(cDist, u, v) < 0) {
            c += 1 / 9;
            op += bilC(cOpen, u, v) / 9;
          }
        }
      lLava[k] = c;
      lOpen[k] = c > 0 ? (op / c) * Math.min(1, 0.5 + c) : bilC(cOpen, x, z) * 0.5;
    }
  }
  const S1 = spread(n, cell, (k) => lDist[k] < 0 || lLava[k] > 0, 1500);
  const fx = layers.flowX,
    fz = layers.flowZ,
    fs = layers.flowS,
    S1d = S1.d,
    S1s = S1.s;
  for (let k = 0; k < N; k++)
    if (lDist[k] > 1e8) {
      lDist[k] = S1d[k];
      const s = S1s[k];
      if (s >= 0) {
        fx[k] = fx[s];
        fz[k] = fz[s];
        fs[k] = fs[s];
      }
      const sp = Math.hypot(fx[k], fz[k]);
      if (sp > 0.2) {
        fx[k] *= 0.2 / sp;
        fz[k] *= 0.2 / sp;
      }
    }
  for (let k = 0; k < N; k++) if (lDist[k] > 1000) lDist[k] = 1000;
  return { meta: pl.meta, core, layers };
}

export async function loadWorld() {
  const [mRes, lRes, pc, pn, pf, rRes] = await Promise.all([
    worldJob('worldMain', [assetUrl('world-main')], {
      prio: 0,
      local: () => assetLocal('world-main').then(processMain),
    }),
    worldJob('worldLava', [assetUrl('world-lava')], {
      prio: 0,
      local: () => assetLocal('world-lava').then(processLava),
    }),
    worldJob('worldPack', [assetUrl('world-core')], { prio: 0, local: () => assetLocal('world-core') }),
    worldJob('worldPack', [assetUrl('world-near')], { prio: 0, local: () => assetLocal('world-near') }),
    worldJob('worldPack', [assetUrl('world-far')], { prio: 0, local: () => assetLocal('world-far') }),
    worldJob('worldRocks', [assetUrl('world-rocks')], {
      prio: 0,
      local: async () => {
        const pk = await assetLocal('world-rocks');
        return { pk, rk: null };
      },
    }),
  ]);
  await globalThis[Symbol.for('engine.aheadKick')];
  const meta = mRes.meta,
    h = mRes.h,
    so = mRes.so,
    pr = rRes.pk;
  let F = mRes.fields;
  if (rRes.rk) pr._rk = rRes.rk;
  const n = 1024,
    N = n * n,
    cell = EXT / n,
    X = (i) => (i + 0.5) * cell - EXT / 2;
  const gM = gridOf(F.h, 2048, 0, 0, EXT),
    cn = Math.round(Math.sqrt(pc.fields.h.length)),
    gC = gridOf(pc.fields.h, cn, CORE_C[0], CORE_C[1], CORE_S);
  let nh = pn.fields.h;
  if (nh && pc.fields.dN) {
    const dd = toGrid(pc.fields.dN, 1024);
    for (let k = 0; k < nh.length; k++) nh[k] += dd[k];
  }
  if (!nh) {
    nh = new Float32Array(1 << 20);
    const [cx, cz] = meta.near;
    for (let j = 0; j < 1024; j++)
      for (let i = 0; i < 1024; i++)
        nh[j * 1024 + i] = cubic(gC, cx + ((i + 0.5) / 1024 - 0.5) * NEAR_S, cz + ((j + 0.5) / 1024 - 0.5) * NEAR_S);
  }
  const gN = gridOf(nh, 1024, meta.near[0], meta.near[1], NEAR_S),
    gF = gridOf(pf.fields.h, 1024, 0, 0, FARX);
  const terrainHeight = (x, z) => {
    const wn = gN.w(x, z);
    if (wn >= 1) return gN.at(x, z);
    const wc = gC.w(x, z);
    let h;
    if (wc >= 1) h = gC.at(x, z);
    else {
      const wm = gM.w(x, z);
      h = wm >= 1 ? gM.at(x, z) : gF.at(x, z) * (1 - wm) + gM.at(x, z) * wm;
      if (wc > 0) h += (gC.at(x, z) - h) * wc;
    }
    return wn > 0 ? h + (gN.at(x, z) - h) * wn : h;
  };
  const layers = { ...mRes.layers, ...lRes.layers };
  const LN = 1024,
    core = lRes.core;
  const cg = Object.fromEntries(LV.map((k) => [k, gridOf(core[k], LN, CORE_C[0], CORE_C[1], CORE_S)]));
  const lg = {};
  for (const k in layers) lg[k] = gridOf(layers[k], n, 0, 0, EXT).at;
  const sample = (name, x, z) => {
    if (cg[name] && Math.abs(x - CORE_C[0]) < 1000 && Math.abs(z - CORE_C[1]) < 1000) return cg[name].at(x, z);
    if (name === 'lava' && Math.abs(x - CORE_C[0]) < 1000 && Math.abs(z - CORE_C[1]) < 1000)
      return cl(0.5 - cg.lavaDist.at(x, z) / 2);
    return lg[name] ? lg[name](x, z) : 0;
  };
  const lwc = [253, 289];
  const P = meta.flow.map((p) => [p[0], p[2], p[1]]);
  const legacy = {
    n,
    cell,
    h,
    P,
    S: P.map((_, i) => i * 6),
    chanW: (s) => meta.flow[Math.min(P.length - 1, Math.round(s / 6))][3] / 2,
    vent: meta.vent,
    pond: meta.pond,
    hero: meta.near,
    lwc,
    lws: 4608,
    dir: [0.174, 0.985],
    cones: meta.cones.map((c) => ({ x: c.position[0], y: c.position[1], z: c.position[2], H: c.height, age: c.age })),
  };
  const occ = pn.fields.top ? gridOf(pn.fields.top, 1024, gN.cx, gN.cz, NEAR_S) : null;
  const [bx0, bz0, BS] = pn.meta.bed,
    b0 = gridOf(pn.fields.bedH, 256, bx0, bz0, BS),
    d0 = gridOf(pn.fields.bedD, 256, bx0, bz0, BS),
    BN = 512;
  const bhA = new Float32Array(BN * BN),
    bdA = new Float32Array(BN * BN);
  for (let j = 0; j < BN; j++) {
    const z = bz0 + ((j + 0.5) / BN - 0.5) * BS,
      row = j * BN;
    for (let i = 0; i < BN; i++) {
      const x = bx0 + ((i + 0.5) / BN - 0.5) * BS;
      bhA[row + i] = pn.meta.bedY + b0.at(x, z);
      bdA[row + i] = d0.at(x, z);
    }
  }
  const gB = gridOf(bhA, BN, bx0, bz0, BS),
    gD = gridOf(bdA, BN, bx0, bz0, BS);
  let gL = gD;
  if (pn.fields.bedM) {
    const m0 = gridOf(pn.fields.bedM, 256, bx0, bz0, BS),
      gLA = new Float32Array(BN * BN);
    for (let j = 0; j < BN; j++) {
      const z = bz0 + ((j + 0.5) / BN - 0.5) * BS,
        row = j * BN;
      for (let i = 0; i < BN; i++) {
        const k = row + i,
          t = m0.at(bx0 + ((i + 0.5) / BN - 0.5) * BS, z);
        gLA[k] = t > 0.3 ? Math.max(bdA[k], 0.06) * Math.min(1, (t - 0.3) / 0.4) : 0;
      }
    }
    gL = gridOf(gLA, BN, bx0, bz0, BS);
  }
  const height = (x, z) => {
    const t = terrainHeight(x, z);
    if (occ) {
      if (Math.abs(x - bx0) < BS / 2 - 0.2 && Math.abs(z - bz0) < BS / 2 - 0.2) return Math.max(t, gB.at(x, z));
      if (gN.w(x, z) > 0) return t + occ.at(x, z);
    }
    return t;
  };
  const groundNormal = (x, z) => {
    const e = 0.6,
      a = (height(x - e, z) - height(x + e, z)) / (2 * e),
      b = (height(x, z - e) - height(x, z + e)) / (2 * e),
      l = Math.hypot(a, 1, b);
    return [a / l, 1 / l, b / l];
  };
  const W = {
    ...meta,
    n,
    extent: EXT,
    h,
    height,
    ground: height,
    terrainHeight,
    groundNormal,
    sample,
    layers,
    core: { center: CORE_C, size: CORE_S, n: LN, layers: core },
    bounds: { min: [-20000, -1000, -20000], max: [20000, 5000, 20000] },
    stage: { min: [-700, 40, -600], max: [1000, 350, 1100] },
    detailAreas: [
      { center: meta.near, size: NEAR_S, cell: NEAR_S / 1024 },
      { center: CORE_C, size: CORE_S, cell: 1 },
      { center: [0, 0], size: EXT, cell: 3.5 },
      { center: [0, 0], size: FARX, cell: 40 },
    ],
    legacy,
  };
  const rawM = occ ? F.h.slice() : F.h;
  if (occ) {
    for (let j = 0; j < 2048; j++) {
      const z = (j + 0.5) * 3.5 - 3584;
      if (Math.abs(z - gN.cz) > 220) continue;
      for (let i = 0; i < 2048; i++) {
        const x = (i + 0.5) * 3.5 - 3584;
        if (Math.abs(x - gN.cx) < 220 && occ.at(x, z) > 0.05)
          rawM[j * 2048 + i] = Math.max(rawM[j * 2048 + i], gN.at(x, z) + occ.at(x, z));
      }
    }
    for (let j = 0; j < n; j++) {
      const z = X(j);
      if (Math.abs(z - gN.cz) > 220) continue;
      for (let i = 0; i < n; i++) {
        const x = X(i);
        if (Math.abs(x - gN.cx) < 220) h[j * n + i] = Math.max(h[j * n + i], height(x, z));
      }
    }
  }
  W.perchBed = { center: [bx0, bz0], size: BS, n: BN, height: bhA, depth: bdA };
  if (F.gCalm) W.groundAux = ['gCalm', 'gTone', 'gOx', 'gYoung'].map((k) => F[k]);
  if (meta.version === 'cw1')
    W.groundKept = (x, z) => Math.hypot(x - 310, z - 250) < 90 || sample('lavaDist', x, z) < 12;
  W.colliders = pr.meta.colliders || [];
  W.looseStones = pr.meta.loose || [];
  W.surfaceClasses = SURF;
  W.surface = (x, z) => surfaceOf(W, x, z, false);
  W.surfaceAt = (x, z) => surfaceOf(W, x, z, true);
  Object.defineProperty(W, '_', {
    enumerable: false,
    value: {
      gM,
      rawM,
      gC,
      gN,
      gF,
      gB,
      gD,
      gL,
      cg,
      toGrid,
      top: occ,
      occF: pn.fields.occ,
      strataOff: so,
      far: pf.fields,
      rocks: pr,
      loaded() {
        F = null;
        for (const k of LOAD_ONLY) {
          delete lg[k];
          delete cg[k];
          delete layers[k];
          delete core[k];
        }
      },
    },
  });
  return W;
}

const S = (friction, restitution, density, loose, depth) => ({
  friction,
  restitution,
  density,
  loose,
  typicalDepth: depth,
});
const SURF = {
  rock: S(0.7, 0.35, 2700, 0, 0),
  lava: S(0.9, 0, 2600, 0, 0),
  clinker: S(0.8, 0.15, 1500, 0.5, 0.3),
  talus: S(0.75, 0.2, 1900, 0.6, 0.5),
  scoria: S(0.7, 0.1, 1100, 0.9, 0.4),
  cinder: S(0.65, 0.1, 1000, 1, 0.3),
  ash: S(0.6, 0.05, 1200, 1, 0.3),
  snow: S(0.3, 0.05, 400, 0.8, 0.4),
  sediment: S(0.65, 0.1, 1700, 0.7, 0.3),
};
function surfaceOf(W, x, z, ext) {
  const D = W._,
    q = (k) => W.sample(k, x, z);
  let cls = 'rock',
    dep = -1;
  if (Math.abs(x - D.gD.cx) < D.gD.size / 2 && Math.abs(z - D.gD.cz) < D.gD.size / 2) {
    dep = D.gD.at(x, z);
    if (dep > 0.02) cls = 'cinder';
    else dep = 0;
  } else if (D.top && D.top.w(x, z) > 0 && D.top.at(x, z) > 0.3) dep = 0;
  else if (Math.abs(x) > EXT / 2 || Math.abs(z) > EXT / 2) cls = q('snow') > 0.5 ? 'snow' : 'rock';
  else if (q('lavaDist') < 0) cls = 'lava';
  else if (q('snow') > 0.55) cls = 'snow';
  else if (q('ash') > 0.6) cls = 'ash';
  else if (q('scoria') > 0.5) cls = 'scoria';
  else if (q('debris') > 0.4) cls = 'talus';
  else if (q('oldFlow') > 0.5 && q('age') < 0.5) cls = 'clinker';
  else if (q('sediment') > 0.5) cls = 'sediment';
  const c = SURF[cls];
  if (dep < 0) {
    dep = c.typicalDepth;
    if (cls === 'ash') dep = 0.5 * q('ash');
    else if (cls === 'rock' || cls === 'clinker') {
      const a = q('ash');
      if (a > 0.25) dep += 0.2 * a;
    }
  }
  return ext
    ? {
        cls,
        kind: cls,
        friction: c.friction,
        restitution: c.restitution,
        density: c.density,
        loose: c.loose,
        depth: dep,
      }
    : { kind: cls, friction: c.friction, restitution: c.restitution, density: c.density, loose: dep };
}
