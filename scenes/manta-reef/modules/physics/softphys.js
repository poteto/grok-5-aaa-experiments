import { createWorld, STRAND_MATERIALS } from './core/world.js';
import { makeRng } from '../../engine/rng.js';
import { WATER, AXIS, SURGE, SURGE_PERIOD } from './surge.js';
import { shape, fitOrg, stemDelays } from './softfit.js';
import { addWake } from './wake.js';

const ROD = 8;

export const MAT = {
  whip: ['whip', 12, 1.8, 0.6],
  fan: ['fan', 3, 1.0, 0.6],
  colony: ['softCoral', 3, 0.6, 0.4],
  tip: ['coralBranch', 6, 0.12, 0.38],
  tentacle: ['tentacle', 45, 0.12, 1.15],
  bulb: ['bulbTentacle', 30, 0.08, 0.9],
  crinoid: ['crinoid', 5, 0.15, 0.6],
  stiff: ['softCoral', 0.5, 0.3, 0.12],
};

const DEFM = MAT;
export const TARGETS = {
  whip: {
    travel: 0.45,
    most: 0.9,
    range: [1.25, 1.5],
    stems: 0.8,
    lag: 1.2,
    trail: 1.0,
    bend: 1.0,
    cross: 0.2,
    ease: 0.04,
  },
};
const CLASS_MAT = {
  tentacle: 'tentacle',
  anemTentacleL: 'tentacle',
  bulb: 'bulb',
  anemBulb: 'bulb',
  carpet: 'stiff',
  anemCarpet: 'stiff',
  column: 'stiff',
  anemColumn: 'stiff',
  anemColumnL: 'stiff',
  softTrunk: 'colony',
  dendroTrunk: 'colony',
  softTip: 'tip',
  dendroTip: 'tip',
  fan: 'fan',
  seaFan: 'fan',
  whip: 'whip',
  seaWhip: 'whip',
  crinoid: 'crinoid',
  crinoidArm: 'crinoid',
  polyp: 'tip',
};

export async function bendCurves({ samples = 288, segments = 12, span = 36, materials = MAT, info = {} } = {}) {
  const MAT = materials,
    SEG = segments;
  const names = Object.keys(MAT),
    cycles = Math.round(span / SURGE_PERIOD),
    M = Math.max(8, Math.round(samples / Math.max(1, cycles)));
  const W = Math.max(6, names.length - 2);
  const w = await createWorld({
    bounds: { min: [-6, -16.5, -W], max: [6, -4, W] },
    duration: 2 * SURGE_PERIOD,
    loop: true,
    dt: 1 / 20,
    warmup: 18,
    recordHz: 16,
    seed: 5,
    yield: false,
  });
  w.setWater({ ...WATER, turbulence: 0, current: [0, 0, 0] });
  const H = names.map((n, i) => {
    const [preset, cauchy, L] = MAT[n],
      z = (i - 4) * 1.0;
    return {
      z,
      h: w.addStrands({
        segments: ROD,
        variation: 0,
        material: { preset, cauchy, collide: false },
        roots: [
          {
            points: [
              [0, -11.5, z],
              [0, -11.5 + L, z],
            ],
            ...(preset === 'fan' ? { normal: [AXIS[0], 0, AXIS[1]] } : {}),
          },
        ],
      }),
    };
  });
  await w.finalize();
  const raw = names.map(() => new Float64Array(M * ROD));
  for (let j = 0; j < M; j++) {
    const S = w.sample(SURGE_PERIOD + (j / M) * SURGE_PERIOD).strands;
    H.forEach(({ h }, i) => {
      for (let l = 0; l < ROD; l++) {
        const a = (h.first + l) * 4,
          dx = S[a + 4] - S[a],
          dy = S[a + 5] - S[a + 1],
          dz = S[a + 6] - S[a + 2],
          r = Math.hypot(dx, dz);
        raw[i][l * M + j] = r > 1e-9 ? (Math.atan2(r, dy) * (dx * AXIS[0] + dz * AXIS[1])) / r : 0;
      }
    });
  }
  const NH = 4,
    om = SURGE.om,
    ph0 = SURGE.waves[0].ph,
    cyc = names.map(() => new Float32Array(M * SEG));
  info.bend = {};
  names.forEach((n, i) => {
    const C = [];
    for (let l = 0; l < ROD; l++) {
      const c = [];
      for (let q = 1; q <= NH; q++) {
        let re = 0,
          im = 0;
        for (let j = 0; j < M; j++) {
          const a = (q * 2 * Math.PI * j) / M,
            v = raw[i][l * M + j];
          re += (2 * v * Math.cos(a)) / M;
          im += (2 * v * Math.sin(a)) / M;
        }
        c.push([re, im]);
      }
      C.push(c);
    }
    const shift = ph0 - SURGE.k * H[i].z * AXIS[1];
    let lag = ((Math.atan2(C[ROD - 1][0][1], C[ROD - 1][0][0]) + shift + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    lag /= om;
    const adv = lag - (0.5 + 0.45 * (lag - 0.5)) * 0.9 + SURGE.travel(0, H[i].z);
    const ev = (l, t) => {
      let v = 0;
      for (let q = 1; q <= NH; q++) {
        const a = q * om * t;
        v += C[l][q - 1][0] * Math.cos(a) + C[l][q - 1][1] * Math.sin(a);
      }
      return v;
    };
    let pk = 0;
    const o = cyc[i];
    for (let j = 0; j < M; j++) {
      const t = (j / M) * SURGE_PERIOD + adv,
        L = [];
      for (let l = 0; l < ROD; l++) L.push(ev(l, t));
      for (let k = 0; k < SEG; k++) {
        const s = k / (SEG - 1),
          f = s * ROD - 0.5;
        let v;
        if (f < 0) v = L[0] * s * ROD * 2;
        else {
          const a = Math.min(Math.floor(f), ROD - 1),
            b = Math.min(a + 1, ROD - 1);
          v = L[a] + (L[b] - L[a]) * (f - a);
        }
        o[j * SEG + k] = v;
        pk = Math.max(pk, Math.abs(v));
      }
    }
    const g = pk > MAT[n][3] ? MAT[n][3] / pk : 1;
    for (let q = 0; q < o.length; q++) o[q] *= g;
    info.bend[n] = [
      +pk.toFixed(2),
      +(pk * g).toFixed(2),
      +lag.toFixed(2),
      +(lag - adv + SURGE.travel(0, H[i].z)).toFixed(2),
    ];
    const T = MAT[n] === DEFM.whip ? TARGETS.whip : null;
    if (T) {
      shape(o, M, SEG, T, MAT[n][3], T.ease);
      info.bend[n][1] = MAT[n][3];
      info.bend[n][3] = T.lag;
    }
  });
  const at = (name, t, s = 1) => {
    const o = cyc[names.indexOf(name)];
    if (!o) return 0;
    const u = ((((t / SURGE_PERIOD) % 1) + 1) % 1) * M,
      j = Math.min(M - 1, Math.floor(u)),
      w = u - j,
      k = Math.min(SEG - 1.0001, Math.max(0, s * (SEG - 1))),
      a = Math.floor(k),
      v = k - a;
    const row = (r) => o[(r % M) * SEG + a] * (1 - v) + o[(r % M) * SEG + a + 1] * v;
    return row(j) * (1 - w) + row(j + 1) * w;
  };
  return {
    names,
    M,
    segments,
    period: SURGE_PERIOD,
    dir: [AXIS[0], 0, AXIS[1]],
    curves: Object.fromEntries(names.map((n, i) => [n, cyc[i]])),
    cyc,
    angleAt: at,
  };
}

export async function bakeSoft(kit, nT, span, CLASS_NAMES, SEG, info = {}) {
  const t0 = performance.now();
  const { names, cyc, M } = await bendCurves({ samples: nT, segments: SEG, span, info });
  const src = Array.from({ length: nT }, (_, j) => Math.round((j / nT) * (span / SURGE_PERIOD) * M) % M);
  const table = new Float32Array(names.length * nT * SEG * 4);
  names.forEach((n, i) => {
    for (let j = 0; j < nT; j++)
      for (let k = 0; k < SEG; k++) {
        const v = cyc[i][src[j] * SEG + k],
          o = ((i * nT + j) * SEG + k) * 4;
        const c = n === 'whip' ? TARGETS.whip.cross * cyc[i][((src[j] - Math.round(M / 4) + M) % M) * SEG + k] : 0;
        table[o] = AXIS[0] * v - AXIS[1] * c;
        table[o + 2] = AXIS[1] * v + AXIS[0] * c;
        table[o + 3] = Math.hypot(v, c);
      }
  });
  const nC = CLASS_NAMES.length,
    slot = new Int32Array(Math.max(kit.probes.length, 1) * nC);
  for (let i = 0; i < slot.length; i++) slot[i] = names.indexOf(CLASS_MAT[CLASS_NAMES[i % nC]] || 'stiff');
  const N = kit.skel.nodes,
    rng = makeRng(321);
  const W0 = cyc[0];
  let j0 = 0;
  for (let j = 0; j < M; j++) if (W0[j * SEG + SEG - 1] > W0[j0 * SEG + SEG - 1]) j0 = j;
  const rows = [-0.04, 0, 0.04].flatMap((x) => [x, x + 0.5]).map((x) => (j0 + M + Math.round(x * M)) % M),
    over = cyc.map((c) => rows.map((j) => c.subarray(j * SEG, j * SEG + SEG)));
  const overOf = (n) => over[slot[n.cls]],
    T = TARGETS.whip;
  for (const org of kit.orgs) {
    const a = org.nodeStart,
      b = a + org.nodeCount;
    if (b <= a) continue;
    const d0 = N[Math.min(b - 1, a + 1)].delay || 0,
      base = SURGE.travel(org.pos[0], org.pos[2]) + rng.range(-0.12, 0.12);
    const own = org.kind === 'whip' ? stemDelays(N, org, T.stems) : null;
    if (own && !org.disabled) fitOrg(N, org, T.travel, overOf, SEG, false, true, T.most, T.range);
    for (let i = a; i < b; i++) {
      const n = N[i];
      n.delay = own ? base + own(i) : base + 0.35 * Math.max(-0.8, Math.min(0.8, (n.delay || 0) - d0));
      n.autoAmp *= org.kind === 'anemone' ? 0.5 : 0.25;
    }
  }
  const out = info.noWake ? { table, slot, nC } : addWake(kit, { table, slot, nC }, nT, SEG, span, names, info);
  info.softMs = Math.round(performance.now() - t0);
  return out;
}

export async function publicBake(o = {}, span = o.span || o.duration || 36) {
  const byName = (n) =>
    MAT[n] ||
    MAT[CLASS_MAT[n]] ||
    Object.values(MAT).find((m) => m[0] === n) ||
    (STRAND_MATERIALS[n] ? [n, STRAND_MATERIALS[n].cauchy, 0.6, 0.8] : MAT.colony);
  const list = Array.isArray(o.materials) ? o.materials : o.materials ? null : o.material ? [o.material] : null;
  const materials = list ? Object.fromEntries(list.map((n) => [n, byName(n)])) : o.materials || MAT,
    key = JSON.stringify([materials, span]);
  const B = await (CACHE.get(key) ||
    CACHE.set(
      key,
      bendCurves({ samples: Math.max(288, o.samples || 0), segments: o.segments || 12, span, materials }),
    ).get(key));
  const nT = o.nT || o.frames || o.samples || 288,
    seg = B.segments,
    SEG = seg;
  const curve = (name, lag = 0) => {
    const sample = (t, s = 1) => {
      const a = B.angleAt(name, t - lag, s);
      return [AXIS[0] * a, 0, AXIS[1] * a];
    };
    let data = null;
    return {
      nT,
      frames: nT,
      seg,
      segments: seg,
      stride: 3,
      duration: span,
      sample,
      angleAt: (t, s) => B.angleAt(name, t - lag, s),
      get data() {
        if (!data) {
          data = new Float32Array(nT * seg * 3);
          const c = B.curves[name];
          for (let j = 0; j < nT; j++) {
            const r = Math.floor((((j / nT) * span - lag) / B.period) * B.M + 0.5);
            const q = ((r % B.M) + B.M) % B.M;
            for (let k = 0; k < SEG; k++) {
              const v = c[q * SEG + k],
                i = (j * seg + k) * 3;
              data[i] = AXIS[0] * v;
              data[i + 2] = AXIS[1] * v;
            }
          }
        }
        return data;
      },
    };
  };
  const pts = o.sites || o.points || o.probes || [];
  const sites = pts.map((q) => {
    const p = q.p || q.pos || q;
    return curve(q.material in materials ? q.material : B.names[0], SURGE.travel(p[0], p[2]));
  });
  return {
    names: B.names,
    segments: seg,
    period: B.period,
    dir: B.dir,
    angleAt: B.angleAt,
    sites,
    curves: Object.fromEntries(B.names.map((n) => [n, curve(n)])),
  };
}
const CACHE = new Map();

export function probeSurge(probes, nT, span) {
  const P = probes.length ? probes.map((q) => q.p || q) : [[0, -10, 0]],
    nP = P.length,
    data = new Float32Array(nT * nP * 3),
    v = [0, 0, 0];
  for (let j = 0; j < nT; j++)
    for (let i = 0; i < nP; i++) data.set(SURGE.velAt(P[i][0], P[i][1], P[i][2], (j / nT) * span, v), (j * nP + i) * 3);
  return { nT, nP, data, source: 'physics' };
}
