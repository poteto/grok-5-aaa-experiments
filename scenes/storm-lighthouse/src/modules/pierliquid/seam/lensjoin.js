const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;

const seg = (z, t) => {
  const q = z - 7 * t;
  return 0.5 + 0.28 * Math.sin(q * 0.21 + 1.3) + 0.16 * Math.sin(q * 0.53 + 4.1) + 0.08 * Math.sin(q * 1.31 + t);
};

function terms(C, o, x, z, tau, out) {
  out[0] = out[1] = out[2] = out[3] = 0;
  let u = x - o.x;
  if (o.k <= 0 || u < -45 || u > 40) return out;
  const g = seg(z, tau),
    grow = ss(-1.2, 0.6, tau);
  u += 1.2 * Math.sin(z * 0.37 + 2.0) + 0.7 * Math.sin(z * 0.91 + tau * 1.5);
  const reach = (2.0 + 3.5 * g) * (0.85 + 0.4 * grow),
    k = o.k * (1 - ss(o.stop - 3, o.stop + 2, x));
  out[0] = k * (0.5 + 0.5 * ss(0.25, 0.7, g)) * ss(-5 - 3 * g, -1.5, u) * (1 - ss(reach * 0.5, reach * 1.15, u));
  out[1] = k * ss(reach * 0.4, reach + 1.5, u) * (1 - ss(C.wf * 1.1, C.wf * 2.2, u));
  const th = (u - reach - 1.5) / 3.5;
  out[2] = k * Math.exp(-th * th);
  out[3] = k * ss(-30, -12, u) * (1 - ss(-7, -2, u));
  return out;
}

const LUT = (() => {
  const a = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const e = (i >> 10) & 31,
      m = i & 1023,
      v = e === 0 ? m * 2 ** -24 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15);
    a[i] = i & 0x8000 ? -v : v;
  }
  return a;
})();
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
const toH = (v) => {
  f32[0] = v;
  const x = u32[0],
    sg = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 0xff) - 112,
    m = (x >>> 13) & 0x3ff;
  return e <= 0 ? sg : e >= 31 ? sg | 0x7bff : sg | (e << 10) | m;
};

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export const LENS = {
  look: { jPre: 0, jHeight: 0.8 },
  tune: { wing: 0, ambient: 0.15, pre: 0.3, crestRoll: 0, tEnd: 4.4, lobes: 260 },
  share: 0.5,
  roll: 0.6,
  trace: 0.035,
  wake: 0.25,
  foam: 0.8,
};

export const CALM = {
  look: {
    jGain: 0.6,
    jFresh: 1.2,
    jLife: 4.5,
    jBoil: 0.35,
    jCarry: 0.3,
    jPlume: 0.45,
    jChop: 0.7,
    jHeight: 0.5,
    jRollGain: 0.8,
  },
  tune: { reflect: 0, wash: 0.1, next: 0, fan: 0, boil: 0.5, reach: 0.6, inside: 0.4, lobes: 120 },
  near: 12,
  far: 34,
  keep: 0.2,
  patch: 0.6,
  churn: 0.65,
  wake: 0.6,
  back: 1.2,
  speed: 3,
  trace: 0.65,
  lobes: 0.8,
};

const DEF = {
  jGain: 0.75,
  jFresh: 1.5,
  jLife: 5.5,
  jBoil: 1.1,
  jCarry: 0.6,
  jPlume: 0.7,
  jChop: 1,
  jHeight: 1.15,
  jRollGain: 1,
};
const h2 = (i, k) => {
  let h = Math.imul(i, 374761393) + Math.imul(k, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function n2(x, z) {
  const i = Math.floor(x),
    k = Math.floor(z);
  let u = x - i,
    v = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(h2(i, k), h2(i + 1, k), u), mix(h2(i, k + 1), h2(i + 1, k + 1), u), v);
}

function calmAfter(K, D, Q, g) {
  const { N, CELL, T0, RATE, NF, LAYERS, GROUPS } = D;
  const H = K.half,
    Dr = K.D,
    NN = N * N,
    ST = LAYERS * 4;
  if (!H || !Dr?.info?.origin || H.length < NF * NN * ST) return;
  const [X0, Z0] = Dr.info.origin,
    tHit = Dr.info.tHit ?? 0.2,
    shore = Dr.shore;
  const at = (x, z) => clamp(Math.floor((z - Z0) / CELL), 0, N - 1) * N + clamp(Math.floor((x - X0) / CELL), 0, N - 1);
  const NR = new Float32Array(NN),
    PT = new Float32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        x = X0 + (i + 0.5) * CELL,
        z = Z0 + (k + 0.5) * CELL;
      const a = n2(x / 16 + 3.3, z / 13 + 8.1) * 0.7 + n2(x / 6 + 1.7, z / 6 + 4.4) * 0.3;
      const d = (shore ? shore[q] : 20) + (a - 0.5) * 14;
      NR[q] = 1 - ss(Q.near, Q.far, d);
      PT[q] = mix(1, ss(0.38, 0.62, a), Q.patch * (1 - 0.5 * (1 - ss(2, 8, shore ? shore[q] : 20))));
    }
  const left = (q) => mix(Q.keep, 1, NR[q]) * PT[q];
  const when = (t) => g * ss(tHit - 0.1, tHit + 0.9, t);
  const sc = (p, f) => {
    if (H[p]) H[p] = toH(LUT[H[p]] * f);
  };
  for (let f = 0; f < NF; f++) {
    const w = when(T0 + f / RATE);
    if (w <= 0) continue;
    for (let q = 0; q < NN; q++) {
      const p = (f * NN + q) * ST,
        l = left(q),
        nr = mix(Q.keep, 1, NR[q]);
      let u = LUT[H[p]],
        v = LUT[H[p + 1]];
      if (u || v) {
        let u1 = u < -Q.back ? -Q.back - (1 - Math.exp((u + Q.back) / 4)) * 0.6 : u,
          v1 = v;
        const s = Math.hypot(u1, v1);
        if (s > Q.speed) {
          u1 *= Q.speed / s;
          v1 *= Q.speed / s;
        }
        H[p] = toH(mix(u, u1, w));
        H[p + 1] = toH(mix(v, v1, w));
      }
      sc(p + 2, mix(1, nr, w));
      sc(p + 3, mix(1, Q.churn * l, w));
      sc(p + 4, mix(1, 0.5 * l, w));
      sc(p + 5, mix(1, 0.3 * nr, w));
      sc(p + 6, mix(1, Q.wake * l, w));
      sc(p + 7, mix(1, 0.3 * nr, w));
      sc(p + 8, mix(1, 0.5 * nr, w));
      sc(p + 9, mix(1, 0.5 * nr, w));
    }
  }
  const R = rng(431);
  const B = Dr.births;
  if (B && GROUPS && B.length >= GROUPS * 12)
    for (let n = 0; n < GROUPS; n++) {
      const o = n * 12,
        r = R();
      if (!(B[o + 6] > 0)) continue;
      const w = Math.max(when(B[o + 4]), B[o + 8] > 8.5 ? g : 0);
      if (w <= 0) continue;
      const q = at(B[o], B[o + 1]);
      if (r > mix(1, Q.trace * left(q), w)) {
        B[o + 6] = 0;
        continue;
      }
      const s = Math.hypot(B[o + 2], B[o + 3]),
        c = s > Q.speed ? mix(1, Q.speed / s, w) : 1;
      B[o + 2] *= c;
      B[o + 3] *= c;
      if (B[o + 2] < -Q.back) B[o + 2] = mix(B[o + 2], -Q.back, w);
    }
  if (Dr.clumps && Dr.nClumps) {
    const old = Dr.clumps,
      keep = [],
      fate = new Map();
    for (let i = 0; i < Dr.nClumps; i++) {
      const o = i * 12,
        w = when(old[o + 4] + 0.3),
        id = old[o + 11];
      if (!fate.has(id)) {
        const q = at(old[o], old[o + 1]);
        fate.set(id, old[o + 2] < -3 && w > 0.3 ? false : R() < mix(1, Q.lobes * left(q), w));
      }
      if (fate.get(id)) keep.push(i);
    }
    const RC = new Float32Array(Math.max(1, keep.length) * 12);
    keep.forEach((i, j) => {
      RC.set(old.subarray(i * 12, i * 12 + 12), j * 12);
      const w = when(RC[j * 12 + 4] + 0.3),
        s = Math.hypot(RC[j * 12 + 2], RC[j * 12 + 3]);
      if (s > Q.speed) {
        const c = mix(1, Q.speed / s, w);
        RC[j * 12 + 2] *= c;
        RC[j * 12 + 3] *= c;
      }
    });
    Dr.clumps = RC;
    Dr.nClumps = keep.length;
  }
  Dr.info.seamCalm = g;
}

export async function hookJoin(sea, S) {
  const J = sea.fx?.join,
    C = S.crest;
  if (!J || typeof J.bake !== 'function' || !Array.isArray(J.strikes)) return null;
  let D;
  try {
    D = await import('../../lensfx/drive.js');
  } catch {
    return null;
  }
  const { N, CELL, T0, RATE, NF, LAYERS, MAXR, GROUP, GROUPS } = D;
  if (!N || !CELL || !RATE || !NF || LAYERS !== 4) return null;
  const mine = (K) => K?.src && K.src.owner === S.cfg && !K.src.layerOnly;
  let K0 = null;
  const lineOn = () => !!C && S.cfg.lensLine > 0 && S.cfg.crest > 0;
  const calmG = () => clamp(S.cfg.lensCalm ?? 1);
  const calmQ = () => ({ ...CALM, ...(S.cfg.lensCalmSet || {}) });
  const before = (K) => {
    const src = K.src,
      cfg = S.cfg;
    if (S.bed && src.FR?.toW && typeof K.bedAt === 'function' && cfg.ownShore !== 0) {
      const host = (K.__seamBed ||= K.bedAt);
      K.bedAt = (x, z) => {
        const w = src.FR.toW(x, z),
          g = S.groundAt(w[0], w[1]);
        return g === null ? host(x, z) : g;
      };
    }
    const g = calmG(),
      Q = calmQ(),
      line = lineOn();
    if (!line && !(g > 0) && !K.__seam) return;
    const O = (K.__seam ||= {
      look: src.look,
      tune: src.tune,
      carried: src.carried,
      wave: src.wave,
      span: src.span,
      sample: src.sample,
      origin: src.origin,
      zone: src.zone,
    });
    const blend = (base, add) => {
      const r = { ...base };
      if (g > 0)
        for (const k in add) {
          const d = base[k] ?? D.DRIVE?.[k] ?? DEF[k];
          r[k] = g >= 1 || d === undefined ? add[k] : mix(d, add[k], g);
        }
      return r;
    };
    src.look = { ...blend({ ...O.look, ...(line ? LENS.look : {}) }, Q.look), ...(cfg.lensLook || {}) };
    src.tune = { ...blend({ ...O.tune, ...(line ? LENS.tune : {}) }, Q.tune), ...(cfg.lensTune || {}) };
    if (!line) {
      Object.assign(src, { carried: O.carried, wave: O.wave, span: O.span, sample: O.sample, origin: O.origin });
      return;
    }
    src.wave = { ...O.wave, c: C.M.c };
    src.carried = true;
    src.origin = [-130, -80];
    const s0 = O.span[0],
      lead = Math.min(s0, -1.8),
      c = C.M.c,
      base = O.sample,
      tmp = new Float32Array(8);
    src.span = [lead, O.span[1]];
    src.sample = (x, z, t, o) => {
      if (t >= s0) return base(x, z, t, o);
      const back = (s0 - t) * c;
      base(x + back, z, s0, o);
      if (o[5] < 0.5) {
        base(x, z, s0, tmp);
        for (let i = 0; i < 7; i++) o[i] = mix(tmp[i], o[i], o[5] * 2);
      }
    };
    if (typeof src.ownerSet?.share === 'number')
      src.ownerSet.share = Math.min(src.ownerSet.share, cfg.lensShare ?? LENS.share);
  };
  const after = (K) => {
    const src = K.src,
      cfg = S.cfg,
      H = K.half,
      Dr = K.D;
    if (!C || !(cfg.lensLine > 0) || !(cfg.crest > 0) || !H || !Dr?.info) return;
    const NN = N * N,
      ST = LAYERS * 4;
    if (H.length < NF * NN * ST) return;
    const [X0, Z0] = Dr.info.origin,
      FR = src.FR,
      t0 = src.contact;
    const off = C.toL(FR.at[0], FR.at[1]);
    const gF = (cfg.crestFoam ?? 1) * cfg.lensLine,
      gFace = (cfg.crestFace ?? 1) * cfg.lensLine;
    const o = {},
      T = [0, 0, 0, 0];
    const edge = (x, z) => ss(0, 30, Math.min(x - X0, X0 + N * CELL - x, z - Z0, Z0 + N * CELL - z));
    const shore = Dr.shore;
    const tHit = Dr.info.tHit ?? 0.2;
    for (let f = 0; f < NF; f++) {
      const t = T0 + f / RATE,
        tc = t0 + t,
        tau = tc - C.M.t;
      if (tau > 2.7) break;
      const own = 1 - ss(tHit - 0.1, tHit + 0.8, t);
      for (let k = 0; k < N; k++) {
        const z = Z0 + (k + 0.5) * CELL;
        C.at(z + off[1], tc, o);
        for (let i = 0; i < N; i++) {
          const x = X0 + (i + 0.5) * CELL,
            q = k * N + i,
            p = (f * NN + q) * ST;
          terms(C, o, x + off[0], z + off[1], tau, T);
          if (own <= 0 && T[0] + T[1] + T[3] <= 0) continue;
          const e = edge(x, z) * (shore ? ss(1, 6, shore[q]) : 1),
            keep = 1 - own;
          const u = x + off[0] - o.x;
          const wake =
            o.k > 0 && u < 0
              ? o.k * LENS.wake * (0.4 + 0.9 * seg(z * 1.3 + 17, 0)) * Math.exp(u / (o.v * 1.5)) * ss(0, -6, u)
              : 0;
          H[p + 4] = toH(Math.max(LUT[H[p + 4]] * keep, T[0] * gF * LENS.foam * e));
          H[p + 5] = toH(Math.max(LUT[H[p + 5]] * keep, Math.max(T[1], T[2]) * 0.9 * gFace * e));
          H[p + 6] = toH(Math.max(LUT[H[p + 6]] * mix(1, 0.4, own), wake * gF * e));
          H[p + 7] = toH(Math.max(LUT[H[p + 7]] * keep, T[2] * gFace * e));
          if (own > 0) H[p + 3] = toH(LUT[H[p + 3]] * mix(1, 0.5, own));
        }
      }
    }
    const R = rng(977);
    const zA = C.M.z0,
      zB = C.M.z0 + (C.n - 1) * C.M.dz;
    if (Dr.clumps && MAXR) {
      const old = Dr.clumps,
        list = [];
      for (let i = 0; i < Dr.nClumps; i++) list.push(Array.from(old.subarray(i * 12, i * 12 + 12)));
      const add = [],
        size = 1.05 * (cfg.lensRoll ?? LENS.roll);
      for (let t = -2.2; t < 3 && size > 0; t += 0.3) {
        for (let z = zA + R() * 5; z < zB; z += 5) {
          C.at(z, t0 + t, o);
          const tau = t0 + t - C.M.t,
            lx = o.x - off[0],
            lz = z - off[1];
          const str =
            o.k *
            (0.2 + 0.8 * ss(0.3, 0.7, seg(z, tau))) *
            edge(lx, lz) *
            (1 - ss(o.stop - 16, o.stop - 6, o.x)) *
            (1 - ss(0.2, 1.6, tau) * 0.6);
          if (str < 0.3 || add.length > 1800) continue;
          const heavy = 0.6 + 0.7 * seg(z * 1.7 + 40, tau),
            id = R();
          for (let m = 0; m < 6; m++) {
            const a = ((m + R()) / 6 - 0.5) * 6;
            add.push([
              lx - o.v * 0.3 - 1.5 + (R() - 0.5) * 1.5,
              lz + a,
              o.v,
              0,
              t - 0.3 + R() * 0.2,
              1.2 + 0.6 * R(),
              size * heavy * (0.85 + 0.3 * R()),
              (2 + 1.5 * ss(-1.2, 0.5, tau)) * heavy * (0.8 + 0.4 * R()),
              str * gF,
              0,
              R(),
              id,
            ]);
          }
        }
      }
      const all = list
        .slice(0, Math.max(0, MAXR - add.length))
        .concat(add)
        .sort((a, b) => a[4] - b[4]);
      const RC = new Float32Array(Math.max(1, all.length) * 12);
      all.forEach((c, i) => RC.set(c, i * 12));
      Dr.clumps = RC;
      Dr.nClumps = all.length;
    }
    const B = Dr.births;
    if (B && GROUPS && GROUP && B.length >= GROUPS * 12) {
      const want = Math.floor(GROUPS * (cfg.lensTrace ?? LENS.trace) * clamp(gF));
      for (let n = 0, tries = 0; n < want && tries < want * 6; tries++) {
        const t = -2.4 + R() * 4,
          z = zA + R() * (zB - zA);
        C.at(z, t0 + t, o);
        const tau = t0 + t - C.M.t,
          lx = o.x - off[0] + (R() - 0.6) * 4,
          lz = z - off[1];
        if (R() > o.k * ss(0.35, 0.7, seg(z, tau)) * edge(lx, lz) || o.x > o.stop - 4) continue;
        B.set(
          [lx, lz, o.v, 0, t, 0.15 + 0.4 * R(), 0.6 + 0.5 * R(), 1.2 + 1.2 * R(), 1, R(), 0.5 + 0.4 * R(), R()],
          Math.floor(((n + 0.5) / want) * GROUPS) * 12,
        );
        n++;
      }
    }
    Dr.info.seamLine = { c: C.M.c, top: C.M.top, core: C.M.core };
  };
  const bake = J.bake,
    own = Object.hasOwn(J, 'bake');
  const wrapped = function (opt, K = this.cur) {
    if (!mine(K)) return bake.call(this, opt, K);
    try {
      before(K);
    } catch (e) {
      console.warn('[seam] crest line skipped', e);
    }
    const r = bake.call(this, opt, K);
    this.touch?.(K);
    try {
      const g = calmG();
      if (g > 0) calmAfter(K, D, calmQ(), g);
    } catch (e) {
      console.warn('[seam] aftermath left as it was', e);
    }
    try {
      if (C) {
        after(K);
        K0 = lineOn() ? K : null;
      }
      if (K === this.cur && this.tlb) this.upload();
    } catch (e) {
      console.warn('[seam] crest line skipped', e);
    }
    return r;
  };
  J.bake = wrapped;
  for (const K of J.strikes) if (mine(K)) J.bake({}, K);
  S.lensOn = () => !!K0 && J.cur === K0 && J.on > 0;
  S.lensStrike = () => K0;
  return () => {
    if (J.bake === wrapped) {
      if (own) J.bake = bake;
      else delete J.bake;
    }
    S.lensOn = null;
  };
}
