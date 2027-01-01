import { REGION, GSTEP, GNX, GNZ, clamp, sat, mix, sstep, glook, blur, hash3, u01 } from '../terrain/common.js';

const GW = [
  [1.9, 1.0, 0.75, 0.7],
  [0.95, 1.8, 0.85, 0.8],
  [0.8, 1.0, 1.5, 0.9],
  [0.8, 0.9, 1.0, 2.0],
  [1.1, 1.15, 1.0, 1.0],
];
const BRITTLE = [1.0, 0.8, 0.35, 0.55, 0.65];
const SOFT = [0.6, 0.7, 0.9, 1.6, 1.0];

const D8 = Int32Array.from(
  [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ],
  ([a, b]) => a + b * GNX,
);

function byHeight(H, N) {
  const bits = new Int32Array(H.buffer, H.byteOffset, N),
    key = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    const v = H[i];
    if (v !== v) return Array.from({ length: N }, (_, k) => k).sort((a, b) => H[b] - H[a] || a - b);
    const b = v === 0 ? 0 : bits[i];
    key[i] = ~(b < 0 ? ~b : b ^ 0x80000000) >>> 0;
  }
  let src = new Int32Array(N),
    dst = new Int32Array(N);
  for (let i = 0; i < N; i++) src[i] = i;
  const cnt = new Int32Array(2048);
  for (let sh = 0; sh < 32; sh += 11) {
    cnt.fill(0);
    for (let i = 0; i < N; i++) cnt[(key[i] >>> sh) & 2047]++;
    for (let c = 0, s = 0; c < 2048; c++) {
      const n = cnt[c];
      cnt[c] = s;
      s += n;
    }
    for (let i = 0; i < N; i++) {
      const k = src[i];
      dst[cnt[(key[k] >>> sh) & 2047]++] = k;
    }
    const t = src;
    src = dst;
    dst = t;
  }
  return src;
}

export function buildHabitat({ top, sand, open, owner, seam, spurs, seed, keep }) {
  const N = GNX * GNZ;
  const H0 = new Float32Array(top.length);
  for (let k = 0; k < top.length; k++) H0[k] = Math.max(top[k], sand[k]);
  const H = blur(H0, GNX, GNZ, 1, 1);
  const wide = blur(H0, GNX, GNZ, 6, 2),
    near = blur(H0, GNX, GNZ, 3, 1);
  const guild = new Uint8Array(spurs.length),
    vig = new Float32Array(spurs.length),
    tint = new Float32Array(spurs.length);
  spurs.forEach((s, i) => {
    const u = u01(hash3(i, 3, 9, seed)),
      m = s.mixw;
    guild[i] = m[2] > 1.5 ? 0 : m[1] > 1.2 ? (u < 0.55 ? 2 : 1) : m[0] > 1.5 ? (u < 0.4 ? 3 : u < 0.7 ? 0 : 1) : 4;
    vig[i] = sat((s.vigour - 0.35) / 0.9);
    tint[i] = s.tone;
  });
  const prom = new Float32Array(N),
    slope = new Float32Array(N);
  for (let j = 1; j < GNZ - 1; j++)
    for (let i = 1; i < GNX - 1; i++) {
      const k = j * GNX + i;
      prom[k] = clamp((near[k] - wide[k]) * 0.5 + (H[k] - near[k]) * 1.1, -1, 1);
      slope[k] = Math.hypot(H[k + 1] - H[k - 1], H[k + GNX] - H[k - GNX]) / (2 * GSTEP);
    }
  const order = byHeight(H, N);
  const flow = new Float32Array(N),
    grit = new Float32Array(N),
    w = new Float64Array(8),
    q = new Int32Array(8);
  for (let c = 0; c < N; c++) {
    const k = order[c],
      j = (k / GNX) | 0,
      i = k - j * GNX;
    if (i === 0 || j === 0 || i === GNX - 1 || j === GNZ - 1) continue;
    const rise = H0[k] - sand[k],
      o = owner[k];
    if (rise > 0.3) {
      flow[k] += 1;
      grit[k] += o >= 0 ? BRITTLE[guild[o]] : 0.6;
    }
    if (!flow[k]) continue;
    let sum = 0;
    const hk = H[k];
    for (let d = 0; d < 8; d++) {
      const n = k + D8[d],
        s = (hk - H[n]) * (d & 1 ? 0.707 : 1);
      q[d] = n;
      w[d] = s > 1e-4 ? s * s : 0;
      sum += w[d];
    }
    if (!sum) continue;
    const pass = 1 - 0.12 * (1 - sstep(0.2, 0.7, slope[k]));
    for (let d = 0; d < 8; d++)
      if (w[d]) {
        const f = (w[d] / sum) * pass;
        flow[q[d]] += flow[k] * f;
        grit[q[d]] += grit[k] * f;
      }
  }
  const fl = new Float32Array(N),
    fan = new Float32Array(N),
    ga = new Float32Array(N),
    gb = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const v = flow[k];
    fl[k] = v === 0 ? 0 : sat(Math.log2(1 + v) / 6);
    fan[k] = H0[k] - sand[k] < 1.2 ? Math.min(v, 400) : 0;
    ga[k] = Math.min(grit[k], 300);
    gb[k] = Math.min(v, 300);
  }
  const flS = blur(fl, GNX, GNZ, 1, 2),
    fanL = blur(fan, GNX, GNZ, 4, 2);
  const gA = blur(ga, GNX, GNZ, 6, 2),
    gB = blur(gb, GNX, GNZ, 6, 2);
  const gritS = new Float32Array(N);
  for (let k = 0; k < N; k++) gritS[k] = sat(((gA[k] + 0.65 * 5) / (gB[k] + 5) - 0.5) / 0.35);
  const dep = new Float32Array(N),
    apron = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const rise = H0[k] - sand[k],
      gentle = 1 - sstep(0.45, 1.0, slope[k]);
    const hollow = sstep(0.0, -0.4, prom[k]);
    dep[k] = sat(gentle * (sstep(0.28, 0.55, flS[k]) * 1.0 + hollow * 0.5 + 0.35 * open[k]) * (rise > 0.05 ? 1 : 0));
    apron[k] = fanL[k] === 0 ? 0 : sat(Math.log2(1 + fanL[k]) / 3.4);
  }
  const depS = blur(dep, GNX, GNZ, 1, 1);
  if (keep) for (let k = 0; k < N; k++) depS[k] *= keep[k];
  return {
    prom,
    slope,
    flow: flS,
    dep: depS,
    apron,
    grit: gritS,
    owner: Int16Array.from(owner),
    seam,
    guild,
    vig,
    tint,
    top: H0,
  };
}

export function habitat(M) {
  if (!M)
    return {
      prom: () => 0,
      dep: () => 0,
      apron: () => 0.4,
      grit: () => 0.6,
      slope: () => 0.5,
      weight: () => [1, 1, 1, 1],
      vig: () => 0.5,
      tint: () => 0.5,
      soft: () => 1,
      id: () => -1,
      guild: () => 4,
    };
  const own = (x, z) =>
    M.owner[
      clamp(Math.round((z - REGION.minZ) / GSTEP), 0, GNZ - 1) * GNX +
        clamp(Math.round((x - REGION.minX) / GSTEP), 0, GNX - 1)
    ];
  const out = [1, 1, 1, 1];
  return {
    prom: (x, z) => glook(M.prom, x, z),
    dep: (x, z) => glook(M.dep, x, z),
    apron: (x, z) => glook(M.apron, x, z),
    grit: (x, z) => glook(M.grit, x, z),
    slope: (x, z) => glook(M.slope, x, z),
    id: own,
    guild: (x, z) => {
      const o = own(x, z);
      return o < 0 ? 4 : M.guild[o];
    },
    vig: (x, z) => {
      const o = own(x, z);
      return o < 0 ? 0.5 : M.vig[o];
    },
    tint: (x, z) => {
      const o = own(x, z);
      return o < 0 ? 0.5 : M.tint[o];
    },
    soft: (x, z) => {
      const o = own(x, z);
      return o < 0 ? 1 : SOFT[M.guild[o]];
    },
    weight(x, z, k = 1) {
      const o = own(x, z),
        g = GW[o < 0 ? 4 : M.guild[o]],
        t = k * mix(0.35, 1, sstep(0, 1.5, glook(M.seam, x, z)));
      for (let i = 0; i < 4; i++) out[i] = 1 + (g[i] - 1) * t;
      return out;
    },
  };
}

export function outlineGuard(layout, other = null) {
  const V = [],
    M = [];
  const add = (t, m) => {
    M.push(m);
    const c = layout.cameraAt(t).position,
      dx = m[0] - c[0],
      dy = m[1] - c[1],
      dz = m[2] - c[2],
      d = Math.hypot(dx, dy, dz);
    V.push([c[0], c[1], c[2], dx / d, dy / d, dz / d, d]);
  };
  for (let i = 0; i < 48; i++) {
    const t = ((i + 0.5) / 48) * layout.DURATION;
    add(t, layout.mantaAt(t / layout.DURATION).position);
    if (other) {
      const m = other(t);
      if (m) add(t, m);
    }
  }
  const n = V.length;
  return (x, y, z, r) => {
    let room = 9;
    for (let i = 0; i < n; i++) {
      const v = V[i],
        ex = x - v[0],
        ey = y - v[1],
        ez = z - v[2],
        a = ex * v[3] + ey * v[4] + ez * v[5];
      if (a < 1 || a > v[6] + 30) continue;
      const k = a / v[6],
        qx = ex - v[3] * a,
        qy = ey - v[4] * a,
        qz = ez - v[5] * a;
      if (a > v[6] + 14) continue;
      const side = Math.hypot(qx, qz),
        half = 1.9 * Math.max(k, 0.5) + r * 0.3;
      if (side > half) continue;
      if (qy > 1.5 * k) continue;
      const lim = -(0.85 * k + 0.1) - qy;
      if (lim < room) room = lim;
    }
    for (const m of M) {
      const dx = x - m[0],
        dz = z - m[2],
        h = Math.sqrt(dx * dx + dz * dz) - r * 0.5;
      if (h > 5) continue;
      const lim = m[1] - 1.1 + Math.max(0, h - 2.4) * 1.4 - y;
      if (lim < room) room = lim;
    }
    return room;
  };
}
