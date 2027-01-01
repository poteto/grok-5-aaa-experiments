import * as L from '../../../scene/layout.js';
import { makeRng } from '../../../engine/rng.js';
import { GSTEP, GNX, GNZ, clamp, mix, sstep, glook, blur } from './common.js';
import { gx, gz, gidx, gridNoise } from './spurs.js';
import { surfDist, resurround, bedAt, bedAdd, bedTop, VN, INSET, VMAX } from './bed.js';
import { laneGap as runGap } from './lane.js';
import { STRIDE, MASS, SHELF, SHEET, CLAST, FISSURE, addSkeleton } from './skeleton.js';

const TRAIL = [
  -0.6, -9.9, -9.7, -1.2, -10, -8.6, -1.3, -10.1, -7.6, -1.3, -10.1, -6.6, -1.3, -10.1, -5.5, -1.4, -10, -4.3, -1.5,
  -9.9, -3.1, -1.9, -9.8, -2, -2.4, -9.6, -0.9, -2.9, -9.4, 0.1, -3.3, -9.2, 1.2, -3.2, -8.9, 2.3, -2.7, -8.9, 3.4,
  -1.9, -8.9, 4.2, -0.9, -8.9, 4.8, 0.1, -8.8, 5.3, 1.2, -8.7, 5.7, 2.4, -8.5, 5.7, 3.5, -8.4, 5.4, 4.6, -8.3, 4.8, 5.4,
  -8.3, 3.9, 6, -8.3, 2.8, 6.3, -8.5, 1.7, 6.5, -8.6, 0.6, 6.5, -8.6, -0.5, 6.5, -8.7, -1.6, 6.5, -8.8, -2.7, 6.4, -8.9,
  -3.8, 6.4, -8.9, -5, 6.3, -9, -6.3, 6, -9.1, -7.7, 5.5, -9.1, -9.1, 4.5, -9.2, -10.2, 3.2, -9.3, -10.9, 1.7, -9.5,
  -11.1, 0.3, -9.7, -10.7,
];
function trailAt(t) {
  const n = TRAIL.length / 3,
    f = ((t % 36) + 36) % 36,
    i = Math.floor(f) % n,
    j = (i + 1) % n,
    w = f - Math.floor(f);
  return [0, 1, 2].map((c) => mix(TRAIL[i * 3 + c], TRAIL[j * 3 + c], w));
}

const LANES = [
  [
    [-0.4, -4.0, 1.0],
    [-0.9, -7.0, 1.3],
    [-1.0, -10.5, 2.0],
    [-0.8, -13.8, 1.9],
    [0.6, -17.5, 1.4],
    [0.2, -20.5, 1.0],
  ],
];

const BOMMIES = [
  [3.6, -14.8, 3.2, 3.8, -0.9, 'patch', 1.55],
  [1.5, -10.9, 0.85, 1.1, 0.4, 'nub', 1.2],
  [1.2, -19.6, 1.0, 1.4, 2.6, 'nub', 1.0],
  [-2.3, -16.4, 1.3, 2.1, 2.4, 'stack', 1.1],
  [7.6, -24.6, 2.8, 7.2, -0.5, 'spire', 1.1],
  [-3.4, -28.5, 3.8, 6.5, 0.35, 'ridge', 1.6],
];

const BUTTRESS = [
  [0.155, 0.6, 9.0, 1.6, 1.6, 1.4, 0.85, 1.0],
  [0.08, 0.5, 9.8, 1.3, 1.3, 3.5, 0.6, 0.3],
  [0.12, 0.83, 9.8, 1.5, 1.7, 4.0, 0.7, 0.3],
  [0.06, 0.92, 8.4, 1.3, 1.4, 1.6, 0.45, 0.7],
  [0.2, 0.9, 11.0, 1.4, 1.5, 1.6, 0.9, 0.9],
  [0.23, 1.0, 11.2, 1.3, 1.5, 2.5, 0.8, 0.2],
];

function laneGap(x, z, cap = 99) {
  let best = 99;
  for (const K of LANES)
    for (let s = 0; s < K.length - 1; s++) {
      const A = K[s],
        B = K[s + 1],
        ex = B[0] - A[0],
        ez = B[1] - A[1],
        t = clamp(((x - A[0]) * ex + (z - A[1]) * ez) / (ex * ex + ez * ez), 0, 1);
      const dx = x - A[0] - ex * t,
        dz = z - A[1] - ez * t,
        w = mix(A[2], B[2], t),
        far = Math.min(best, cap) + w + 1e-6;
      if (far > 0 && dx * dx + dz * dz > far * far) continue;
      best = Math.min(best, Math.hypot(dx, dz) - w);
    }
  return best;
}
const HALO = Float64Array.from(
  BOMMIES.filter((b) => b[1] > -22).flatMap(([bx, bz, br, , , , el]) => [
    bx,
    bz,
    br * el,
    br * 0.35,
    br * el + 0.5 + br * 0.35 + 1e-6,
  ]),
);

const KEPTV = {
  10: {
    position: [-2.157719193778936, -12.278546589469029, 7.689095743334282],
    target: [-1.4459744593560508, -8.839250591515285, 2.703541981765336],
    fovY: 52,
    focusDistance: 6.098449297814455,
  },
  11: {
    position: [-2.131180790787437, -12.312596339494881, 8.178547340087263],
    target: [-0.7924246768181191, -8.692576857509948, 3.4427090325259755],
    fovY: 52,
    focusDistance: 6.109416785422784,
  },
  9.2: {
    position: [-2.2041523503267055, -12.257873411946132, 7.297209705642217],
    target: [-1.8794879091627266, -8.932050880513515, 2.0602964929315535],
    fovY: 52,
    focusDistance: 6.212226855758304,
  },
};
const keptcam = (t) => KEPTV[t] || L.cameraAt(t);
const view = (t) => L.STAGING.viewAt(t, keptcam);

function under(v, x, z, y0, y1, line) {
  const gap = (y) => {
    const p = v.project([x, y, z]);
    return p && p[2] > 1.5 ? (1 - p[1]) / 2 - line((p[0] + 1) / 2) : 1;
  };
  if (gap(y1) >= 0) return y1;
  let a = y0,
    b = y1;
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    if (gap(m) >= 0) a = m;
    else b = m;
  }
  return a;
}

const RING = Array.from({ length: 36 }, (_, t) => L.mantaAt(t / 36).position);
function openRoof() {
  const V = [];
  const add = (c, m, half, drop) => {
    const dx = m[0] - c[0],
      dz = m[2] - c[2],
      d = Math.hypot(dx, dz);
    V.push([c[0], c[1], c[2], dx / d, dz / d, d, (m[1] - drop - c[1]) / d, half / d]);
  };
  for (let t = 0.2; t < L.DURATION; t += 0.5) {
    const c = L.cameraAt(t).position;
    add(c, L.mantaAt(t / L.DURATION).position, 2.2, 1.5);
    add(c, trailAt(t), 1.4, 1.2);
  }
  const along = [];
  for (let t = 0; t < 36; t += 1.5) along.push(L.mantaAt(t / 36).position, trailAt(t));
  return (x, z) => {
    let lim = 40;
    for (const v of V) {
      const ex = x - v[0],
        ez = z - v[2],
        a = ex * v[3] + ez * v[4];
      if (a < 1 || a > 50) continue;
      const side = Math.abs(ez * v[3] - ex * v[4]) - a * v[7] - 0.3;
      const y = v[1] + v[6] * a + Math.max(0, side) * 1.0 + Math.max(0, a - 26) * 0.25;
      if (y < lim) lim = y;
    }
    for (const m of along) {
      const d = Math.hypot(x - m[0], z - m[2]);
      lim = Math.min(lim, m[1] - 2.5 + Math.max(0, d - 2.5) * 1.0);
    }
    for (const m of RING) {
      const d = Math.hypot(x - m[0], z - m[2]);
      lim = Math.min(lim, m[1] - 2.3 + Math.max(0, d - 11) * 0.7);
    }
    return lim;
  };
}

export function reshapeSlope({
  seed,
  noise,
  B,
  O,
  site,
  envS,
  RE,
  RM,
  top,
  apron,
  used,
  gully,
  grooveS,
  owner,
  seam,
  counts,
  bed,
}) {
  const { sand, ceil, broad, macro, rise, anchors, seatGap, spurs, dist } = site,
    N = GNX * GNZ;
  let rng = makeRng(seed * 4447 + 1907);
  const R = (a, b) => rng.range(a, b),
    U = () => rng.next(),
    lobed = () => (U() * 12) | 0,
    broken = () => 12 + ((U() * 6) | 0);
  const each = (x, z, r, f) => {
    const m = Math.ceil(r / GSTEP) + 1,
      c = gidx(x, z),
      ci = c % GNX,
      cj = (c / GNX) | 0;
    for (let j = Math.max(1, cj - m); j <= Math.min(GNZ - 2, cj + m); j++)
      for (let i = Math.max(1, ci - m); i <= Math.min(GNX - 2, ci + m); i++) {
        const X = gx(i),
          Z = gz(j),
          d = Math.hypot(X - x, Z - z);
        if (d <= r) f(j * GNX + i, X, Z, d);
      }
  };
  const T0 = new Float32Array(N);
  for (let k = 0; k < N; k++) T0[k] = Math.max(top[k], sand[k]);
  const S1 = blur(T0, GNX, GNZ, 1, 1),
    Sm = blur(T0, GNX, GNZ, 3, 2);
  const covers = (L.STAGING?.events || []).filter((e) => e.kind === 'cover');
  const coverGap = (x, z, cap) => {
    let m = 99;
    for (let q = 0; q < covers.length; q++) {
      const e = covers[q],
        dx = x - e.position[0],
        dz = z - e.position[2],
        r = e.radius || 0.8,
        far = Math.min(m, cap) + r + 1e-6;
      if (far > 0 && dx * dx + dz * dz > far * far) continue;
      m = Math.min(m, Math.hypot(dx, dz) - r);
    }
    return m;
  };
  const frames = [
    [9.2, 0.7],
    [10, 0],
    [11, 0.4],
  ].map(([t, give]) => {
    const v = view(t),
      q = v.project(trailAt(t));
    return { v, u: (q[0] + 1) / 2, w: (1 - q[1]) / 2 - give * 0.12 };
  });
  const clearAt = (x, z, y1) => {
    let y = y1;
    for (const { v, u, w } of frames)
      y = Math.min(
        y,
        under(
          v,
          x,
          z,
          glook(sand, x, z) + 1.2,
          y1,
          (s) => w + 0.48 - Math.max(0, u - s - 0.23) * 6 - Math.max(0, u - s - 0.35) * 1.2,
        ),
      );
    return y;
  };
  let D = new Float32Array(N);
  const open = new Float32Array(N);
  const NA = gridNoise(noise, 0.35, 21),
    NB = gridNoise(noise, 1.1, 5);
  for (let k = 0; k < N; k++) {
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0);
    if (x < -18 || x > 16 || z < -30 || z > 10) continue;
    const h = mix(Sm[k], S1[k], 0.5);
    const inside = sstep(-16, -12, x) * sstep(-11, -6, z) * sstep(8, 5, z) * sstep(-3.2, -4.4, x);
    let d = 0;
    if (inside > 0) {
      const n = noise.noise3(x * 0.3, 3, z * 0.3);
      const back = -5.2 - x - 0.3 * Math.max(0, z - 0.5) + 0.35 * Math.max(0, -z - 2.5) + 0.4 * n;
      const r0 = -12.2 + 1.9 * back,
        st = 1.6,
        f = r0 / st + 0.3 * n,
        i = Math.floor(f);
      let lim = mix(r0 - 0.4, (i + sstep(0.4, 0.8, f - i) - 0.25) * st - 0.4, 0.6);
      const cl = clearAt(x, z, Math.max(h, T0[k]) + 1);
      lim = Math.max(Math.min(lim, cl - 0.2 + 0.25 * n), Math.min(h, sand[k] + 2.2));
      d = clamp(lim - h, -4.5, 0) * inside * sstep(-8, -4.5, z);
      d -= sstep(-3.5, -6.5, z) * inside * 0.5 * sstep(-11.5, -8.5, h);
      for (const a of anchors) {
        if (a.x > 0 || a.z > 0) continue;
        const e = Math.hypot(x - a.x, z - a.z);
        if (e < 3) d = Math.min(d, clamp(a.h + 0.4 + Math.max(0, e - 0.5) * 1.3 - h, -1.6, 0) * (1 - sstep(1.8, 3, e)));
      }
      d = Math.max(d, Math.min(0, sand[k] + 0.8 - h));
    }
    let g = laneGap(x, z, 6);
    for (let q = 0; q < HALO.length; q += 5) {
      const dx = x - HALO[q],
        dz = z - HALO[q + 1],
        far = Math.min(g, 6) + HALO[q + 4];
      if (far > 0 && dx * dx + dz * dz > far * far) continue;
      g = Math.min(g, Math.hypot(dx, dz) - HALO[q + 2] - 0.5 - HALO[q + 3]);
    }
    g += 0.7 * NA[k] + 0.2 * NB[k];
    if (g < 4) g = Math.max(g, 0.8 - coverGap(x, z, 0.8 - g), 2.2 - seatGap(x, z));
    if (g < 4) {
      const low = (1 - sstep(2.6, 4.2, Sm[k] - sand[k])) * (1 - sstep(7, 8.5, x) * sstep(-15, -12, z));
      const roof = sand[k] - 0.7 + Math.max(0, g) * 1.8;
      d = Math.min(d, Math.min(0, roof - h) * low);
      open[k] = (1 - sstep(-0.6, 0.5, g)) * low;
    }
    D[k] = d;
  }
  D = blur(D, GNX, GNZ, 1, 2);
  for (let k = 0; k < N; k++) if (D[k] > -0.01) D[k] = 0;
  const mask = new Float32Array(N);
  for (let k = 0; k < N; k++) mask[k] = D[k] ? 1 : 0;
  const near = blur(mask, GNX, GNZ, 5, 1);
  for (let k = 0; k < N; k++) mask[k] = near[k] ? 1 : 0;
  const reachOut = blur(mask, GNX, GNZ, 12, 1);
  for (let o = 0; o < B.length; o += STRIDE) {
    const x = B[o],
      z = B[o + 2],
      k = gidx(x, z);
    if (!near[k] || B[o + 18] < 0) continue;
    const kind = B[o + 3],
      r = Math.max(B[o + 4], B[o + 5]);
    if (kind !== CLAST && !D[k] && !open[k] && r < 1.2) continue;
    if (kind === CLAST) {
      const op = glook(open, x, z);
      if (op > 0.05 && (U() < op * 0.8 || top[k] > sand[k] + 0.3)) B[o + 18] = -1;
      continue;
    }
    if (anchors.some((a) => Math.hypot(a.x - x, a.z - z) < 2.4 && B[o + 1] < a.h + 0.2)) continue;
    if (open[k] > 0.5) {
      B[o + 18] = -1;
      continue;
    }
    let d = glook(D, x, z);
    for (let q = 0; q < 4; q++)
      d = Math.min(
        d,
        mix(glook(D, x, z), glook(D, x + Math.cos(q * 1.57) * r * 0.7, z + Math.sin(q * 1.57) * r * 0.7), 0.5),
      );
    B[o + 1] += d;
    if (open[k] > 0.05) {
      const s = 1 - open[k];
      B[o + 4] *= s;
      B[o + 5] *= s;
      B[o + 19] *= s;
    }
    if (r < 0.45 || (!d && !glook(D, x + r, z) && !glook(D, x - r, z) && !glook(D, x, z + r) && !glook(D, x, z - r)))
      continue;
    const e = Math.max(0.6, r),
      c = B[o + 6],
      s = B[o + 7];
    B[o + 10] += clamp((0.8 * (glook(D, x + c * e, z + s * e) - glook(D, x - c * e, z - s * e))) / (2 * e), -0.8, 0.8);
    B[o + 11] += clamp((0.6 * (glook(D, x - s * e, z + c * e) - glook(D, x + s * e, z - c * e))) / (2 * e), -0.6, 0.6);
  }
  const roof = openRoof();
  const made = BOMMIES.map(([x, z, r, up, yaw, kind, el]) => {
    const fl = glook(sand, x, z);
    const crest = Math.min(fl + up, ceil[gidx(x, z)] - 0.4, roof(x, z));
    return {
      x,
      z,
      r,
      yaw,
      kind,
      el,
      fl,
      crest: Math.max(crest, fl + 1.0),
      ph: R(0, 6.28),
      c: Math.cos(yaw),
      s: Math.sin(yaw),
    };
  });
  const body = (m, x, z) => {
    const dx = x - m.x,
      dz = z - m.z,
      c = m.c,
      s = m.s;
    const a = (dx * c + dz * s) / m.el,
      b = dz * c - dx * s,
      an = Math.atan2(b, a);
    return Math.hypot(a, b) / (m.r * (1 + 0.14 * Math.sin(2 * an + m.ph) + 0.08 * Math.sin(3 * an - m.ph)));
  };
  const lift = new Float32Array(N).fill(-99),
    foot = new Float32Array(N),
    moved = new Uint8Array(N);
  for (const m of made)
    each(m.x, m.z, m.r * m.el * 1.4 + 3, (k, x, z) => {
      const u = body(m, x, z);
      near[k] = 1;
      foot[k] = Math.max(foot[k], 1 - sstep(0.8, 1.3, u));
      lift[k] = Math.max(
        lift[k],
        m.fl - 0.5 + (m.crest - m.fl + 0.3) * 0.8 * (1 - clamp((u - 0.2) / 0.6, 0, 1) ** 1.3),
      );
    });
  const F = bed.fill.F;
  for (let k = 0; k < N; k++) {
    if (!near[k]) continue;
    const d = D[k],
      b = k * VN;
    if (d) {
      envS[k] += d;
      macro[k] = Math.max(sand[k], macro[k] + d * (open[k] > 0 ? 1 : 0.6));
      const src = F.slice(b, b + VN),
        sh = -d / GSTEP;
      for (let y = 0; y < VN; y++) {
        const f = y + sh,
          i = clamp(Math.floor(f), 0, VN - 2);
        F[b + y] = f >= VN - 1 ? src[VN - 1] : Math.round(mix(src[i], src[i + 1], f - i));
      }
    }
    if (open[k] > 0) {
      envS[k] = mix(envS[k], Math.min(envS[k], sand[k] - 1.3), sstep(0.3, 0.9, open[k]));
      const cut = Math.round(open[k] * 120);
      for (let y = 0; y < VN; y++) if (bed.y0[k] + y * GSTEP > sand[k] - 0.8) F[b + y] = Math.min(127, F[b + y] + cut);
      apron[k] = Math.max(-1.2, apron[k] - 1.0 * open[k]);
      gully[k] *= 1 - open[k];
      grooveS[k] *= 1 - open[k];
    }
    if (lift[k] > sand[k] - 0.4) {
      macro[k] = Math.max(macro[k], lift[k]);
      rise[k] = macro[k] - sand[k];
      used[k] = 1;
      envS[k] = Math.max(envS[k], mix(sand[k] - 1, lift[k] - 0.5, sstep(-0.2, 0.6, lift[k] - sand[k])));
      gully[k] *= 1 - foot[k];
      grooveS[k] *= 1 - foot[k];
    }
  }
  resurround(envS, RE);
  const C = new Float32Array(10),
    dirty = [];
  for (let k = 0; k < N; k++) {
    if (!near[k]) continue;
    dirty.push(k);
    for (let q = 0; q < 10; q++) C[q] = RE[k * 10 + q];
    let t0 = envS[k],
      b0 = t0;
    for (let q = 1; q < 5; q++) {
      t0 = Math.max(t0, C[q]);
      b0 = Math.min(b0, C[q + 5]);
    }
    const b = k * VN;
    for (let y = 0; y < VN; y++) {
      const wy = bed.y0[k] + y * GSTEP,
        c =
          wy > t0 + VMAX ? VMAX : wy < b0 - VMAX - INSET ? -VMAX : clamp(surfDist(C, envS[k], wy) + INSET, -VMAX, VMAX);
      bed.F[b + y] = Math.min(c, F[b + y] / 40);
    }
    bed.hi[k] = VN - 1;
  }
  for (let o = 0; o < B.length; o += STRIDE) {
    if (B[o + 3] >= SHEET || B[o + 18] < 0 || !(reachOut[gidx(B[o], B[o + 2])] || near[gidx(B[o], B[o + 2])])) continue;
    if (Math.max(B[o + 4], B[o + 5]) >= 0.5 && B[o + 8] + B[o + 9] > 0.5) bedAdd(bed, B, o, O);
  }
  const top0 = top.slice();
  const refresh = () => {
    for (const k of dirty) {
      const t = bedTop(bed, gx(k % GNX), gz((k / GNX) | 0));
      top[k] = D[k] < -0.05 || lift[k] > sand[k] - 0.5 ? t : Math.max(top0[k], t > T0[k] + 0.3 && moved[k] ? t : -99);
    }
  };
  refresh();
  const add = (kind, x, y, z, ru, rv, yaw, H, K, o) => {
    const at = addSkeleton(B, kind, x, y, z, ru, rv, yaw, H, K, { stage: 2, ol: lobed(), ...o });
    bedAdd(bed, B, at, O);
    each(x, z, Math.max(ru, rv) * 1.4 + 0.4, (k) => {
      if (!near[k]) {
        near[k] = 1;
        dirty.push(k);
      }
      moved[k] = 1;
    });
    return at;
  };
  const cut = (x, y, z, ru, rv, yaw, H, K, o) =>
    addSkeleton(B, FISSURE, x, y, z, ru, rv, yaw, H, K, { stage: 2, ol: lobed(), ...o });
  const probe = (x, y, z, ox, oz, from, to) => {
    let t = from;
    for (let it = 0; it < 24 && t > to; it++) {
      const d = bedAt(bed, x + ox * t, y, z + oz * t);
      if (d < 0.05) return it ? t : NaN;
      t -= clamp(d, 0.08, 0.6);
    }
    return NaN;
  };
  const crag = (x, y, z, ru, rv, yaw, H, K, tag, o = {}) => {
    const a = R(0, 6.283);
    return add(MASS, x, y - H, z, ru, rv, yaw, H, K, {
      ol: U() < 0.6 ? broken() : lobed(),
      dome: R(0.3, 0.5),
      bevel: R(0.28, 0.4),
      taper: R(0.2, 0.4),
      lean: R(0.2, 0.45),
      relief: Math.min(0.14, 0.07 * ru),
      tu: R(-0.16, 0.1),
      tv: R(-0.14, 0.14),
      cement: R(0.18, 0.32),
      tag,
      ca: Math.cos(a) / 0.9,
      cb: Math.sin(a) / 0.9,
      cc: R(0.75, 1.0),
      ...o,
    });
  };
  const recess = (x, y, z, yaw, len, w, tall) =>
    cut(x, y, z, len * 0.8, tall ? w : len, yaw, tall ? len : w, tall ? len : w * 1.2, {
      ol: broken(),
      tv: R(-0.3, 0.3) * (tall ? 1.6 : 1),
      tu: R(-0.15, 0.15),
    });
  const plateOut = (x, y, z, yaw, r, tag) => {
    const ox = Math.cos(yaw),
      oz = Math.sin(yaw),
      e = r * R(0.55, 0.85) - r;
    recess(x + ox * 0.1, y - r * 0.75, z + oz * 0.1, yaw, r * 1.1, Math.max(0.3, r * 0.4), false);
    add(
      SHELF,
      x + ox * e,
      y,
      z + oz * e,
      r,
      r * R(1.1, 1.6),
      yaw + R(-0.3, 0.3),
      Math.max(0.14, r * 0.2),
      r * R(0.55, 0.8),
      {
        ol: U() < 0.5 ? 18 + ((U() * 6) | 0) : broken(),
        dome: R(-0.08, 0.1),
        taper: R(0.45, 0.6),
        bevel: 0.1,
        relief: 0.05 * r,
        tu: R(-0.15, 0.08),
        tv: R(-0.15, 0.15),
        cement: 0.12,
        tag,
        rough: 0.7,
      },
    );
  };
  const onFace = (x, y, z, a, from) => {
    const t = probe(x, y, z, Math.cos(a), Math.sin(a), from, 0.1);
    return t === t ? [x + Math.cos(a) * t, z + Math.sin(a) * t] : null;
  };
  const grown = B.length;
  rng = makeRng(seed * 811 + 4421);
  for (const m of made) {
    const { x, z, r, yaw, fl, crest, kind: form } = m,
      up = crest - fl,
      tag = U(),
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const dc = glook(dist, x, z),
      thin = dc > 24 ? 0.6 : dc > 12 ? 0.3 : 0.2;
    const same = () => (U() < 0.7 ? tag : (tag + R(0.05, 0.2)) % 1);
    const at = (f, l) => [x + c * f - s * l, z + s * f + c * l];
    const foot0 = (y, hh) => y - fl - hh + 0.8;
    const lobes = {
      patch: [
        [0, 0, 0.85, 0.62, 0.9],
        [-0.3, -0.05, 0.45, 0.4, 1.02],
        [0.95, 0.1, 0.55, 0.5, 0.74],
        [1.5, -0.15, 0.35, 0.36, 0.45],
        [0.35, 0.6, 0.4, 0.3, 0.5],
        [-0.8, 0.3, 0.32, 0.36, 0.7],
      ],
      stack: [
        [0, 0, 0.95, 0.85, 0.62],
        [-0.1, 0.05, 1.05, 0.9, 0.92],
        [-0.35, 0.2, 0.5, 0.45, 1.05],
        [0.8, -0.2, 0.5, 0.55, 0.4],
      ],
      nub: [
        [0, 0, 1.0, 0.8, 1.0],
        [0.7, 0.3, 0.6, 0.55, 0.55],
      ],
      ridge: [
        [0, 0, 1.0, 0.65, 0.8],
        [0.35, 0.1, 0.5, 0.45, 1.0],
        [1.05, 0.1, 0.6, 0.5, 0.7],
        [-0.8, -0.2, 0.55, 0.45, 0.88],
        [-0.6, 0.1, 0.25, 0.3, 0.97],
      ],
      spire: [
        [0, 0, 1.1, 0.9, 0.5],
        [0.1, 0, 0.8, 0.7, 0.8],
        [0.25, -0.1, 0.5, 0.45, 1.0],
        [0.9, 0.3, 0.55, 0.5, 0.6],
      ],
    }[form];
    lobes.forEach(([f, l, a, b, h], i) => {
      const [px, pz] = at(r * f, r * l),
        y = fl + up * h * (i ? R(0.94, 1.03) : 1),
        ru = r * a,
        rv = r * b;
      const hh = Math.min(up * 0.3, Math.min(ru, rv) * 0.6),
        over = (form === 'stack' && i === 1) || (form === 'spire' && i === 2) || (form === 'patch' && i === 5);
      const K = over ? Math.min(foot0(y, hh), up * 0.45) : foot0(y, hh);
      crag(px, y, pz, ru, rv, yaw + (over ? Math.PI : R(-0.4, 0.4)), hh, K, same(), {
        taper: over ? 0.45 : i ? R(-0.25, 0.15) : -0.2,
        lean: over ? 0.5 : R(0, 0.2),
        cement: over ? 0.25 : R(0.25, 0.45),
        dome: form === 'nub' ? 0.55 : R(0.35, 0.55),
        ...(i ? {} : { cc: 9 }),
      });
    });
    if (form !== 'nub') {
      const far = R(0, 6.283),
        n = form === 'patch' ? 5 : form === 'ridge' || form === 'spire' ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i % 3 === 2 ? far : yaw + Math.PI * 0.85 + (i % 2) * 1.3) + R(-0.45, 0.45),
          y = fl + up * R(0.4, 0.75);
        const p = onFace(x, y, z, a, r * 2.4);
        if (!p) continue;
        plateOut(p[0], y, p[1], a, clamp(r * (i ? R(0.2, 0.38) : 0.48), Math.max(0.55, thin * 1.4), 1.7), tag);
      }
      for (let i = 0; i < 5 + r * 6; i++) {
        const a = R(0, 6.283),
          q = Math.max(thin, r * (0.1 + 0.28 * U() ** 2)),
          y = fl + up * R(0.2, 0.85);
        const p = onFace(x, y, z, a, r * 2.4);
        if (!p) continue;
        const ox = Math.cos(a),
          oz = Math.sin(a);
        crag(
          p[0] - ox * q * 0.45,
          y + q * 0.3,
          p[1] - oz * q * 0.45,
          q,
          q * R(1.0, 1.7),
          a + R(-0.5, 0.5),
          q * 0.4,
          q * R(0.8, 1.8),
          same(),
          { ol: lobed(), cc: 9, dome: R(0.45, 0.7), bevel: 0.4, lean: 0.5, taper: R(0.2, 0.5), cement: 0.3 },
        );
      }
      const gaps =
        form === 'patch'
          ? [
              [0.62, 0.1, 1.45],
              [1.25, 0.0, 1.8],
              [0.05, 0.45, 0.4],
            ]
          : form === 'ridge'
            ? [
                [0.7, 0.1, 1.6],
                [-0.35, -0.2, 1.2],
              ]
            : [[0.5, -0.15, 1.6]];
      for (const [f, l, a] of gaps) {
        const [px, pz] = at(r * f, r * l),
          w = clamp(r * 0.12, 0.28, 0.5);
        cut(px, fl + up * 0.6, pz, r * 0.6, w, yaw + a + R(-0.25, 0.25), up * 0.4, up * 0.4, {
          ol: broken(),
          tv: R(-0.4, 0.4),
        });
      }
      for (let i = 0; i < 1 + r; i++) {
        const a = far + i * 1.9 + R(-0.5, 0.5),
          y = fl + up * R(0.25, 0.55),
          p = onFace(x, y, z, a, r * 2.4);
        if (!p) continue;
        const len = clamp(r * R(0.25, 0.45), 0.6, 1.5);
        recess(p[0], y, p[1], a, len, clamp(len * 0.35, 0.25, 0.5), U() < 0.5);
      }
    }
    each(x, z, r * 1.6 + 2.5, (k, X, Z) => {
      const g = (body(m, X, Z) - 0.95) * r,
        lee = 0.5 + 0.5 * Math.cos(Math.atan2(Z - z, X - x) - yaw);
      apron[k] = Math.max(
        apron[k],
        0.3 + 0.2 * lee - Math.max(0, g) * (0.9 - 0.5 * lee) + 0.3 * noise.noise3(X * 0.6, 3.3, Z * 0.6),
      );
    });
    for (let i = 0; i < 8 * r; i++) {
      const a = yaw + R(-1.3, 1.3) + (i % 4 ? 0 : 3),
        e = r * R(0.9, 1.7) + 0.4,
        px = x + Math.cos(a) * e * (m.el > 1.2 ? 1.15 : 1),
        pz = z + Math.sin(a) * e;
      const f = glook(sand, px, pz);
      if (bedTop(bed, px, pz) > f + 0.2) continue;
      const q = Math.max(thin * 0.7, 0.12 + 0.4 * U() ** 3);
      addSkeleton(
        B,
        CLAST,
        px,
        f + Math.max(0.05, glook(apron, px, pz)) + q * 0.2,
        pz,
        q * 1.3,
        q,
        R(0, 6.28),
        q * 0.55,
        q * 0.7,
        {
          ol: broken(),
          ol2: broken(),
          tu: R(-0.4, 0.4),
          tv: R(-0.4, 0.4),
          tag: 2 + R(0.2, 0.9),
          stage: 3,
          cement: 0.04,
          rough: 0.6,
          dome: 0.35,
          bevel: 0.3,
          taper: 0.2,
        },
      );
    }
  }
  rng = makeRng(seed * 271 + 99);
  const v10 = frames[1].v,
    eye = keptcam(10).position;
  let steps = 0;
  const seat = (u, w, dist, lean) => {
    const e = v10.unproject(u * 2 - 1, 1 - w * 2, 1),
      dl = Math.hypot(e[0] - eye[0], e[1] - eye[1], e[2] - eye[2]);
    const p = [0, 1, 2].map((i) => eye[i] + ((e[i] - eye[i]) * dist) / dl);
    return { p, yaw: Math.atan2(eye[2] - p[2], eye[0] - p[0]) - lean };
  };
  for (const [u, w, dist, ru, rv, K, turn, over] of BUTTRESS) {
    const { p, yaw } = seat(u, w, dist, turn),
      ox = Math.cos(yaw),
      oz = Math.sin(yaw);
    const cx = p[0] - ox * ru * 0.9,
      cz = p[2] - oz * ru * 0.9,
      tag = U();
    if (seatGap(cx, cz) < 1.2) continue;
    const H = 0.45 * ru,
      y = Math.min(p[1], glook(ceil, cx, cz) - 0.4);
    const at = (f, l) => [p[0] - ox * f - oz * l, p[2] - oz * f + ox * l];
    crag(
      cx,
      y,
      cz,
      ru,
      rv,
      yaw,
      H,
      K,
      tag,
      over > 0.6
        ? {
            ol: lobed(),
            taper: 0.45,
            lean: 0.8,
            cc: 9,
            cement: 0.35,
            tu: -0.12,
            tv: R(-0.1, 0.1),
            dome: 0.55,
            bevel: 0.4,
          }
        : {
            ol: lobed(),
            taper: -0.3,
            lean: 0.5,
            cc: 9,
            cement: 0.4,
            tu: -0.15,
            tv: R(-0.1, 0.1),
            dome: 0.6,
            bevel: 0.4,
          },
    );
    add(MASS, cx - ox * ru * 1.1, y - H - 0.2, cz - oz * ru * 1.1, ru * 1.2, rv, yaw, H, K + 2, {
      dome: 0.6,
      bevel: 0.45,
      taper: -0.3,
      lean: 0.3,
      cement: 0.45,
      relief: 0.12,
      tu: -0.2,
      tag,
    });
    if (over > 0.6) {
      const [hx, hz] = at(0.7, R(-0.4, 0.4) * rv);
      recess(hx, y - H - K * 0.75 - 0.3, hz, yaw + 0.3, rv * 0.95, 0.4 + 0.12 * ru, false);
    }
    for (let i = 0; i < 8; i++) {
      const q = i < 2 ? R(0.65, 0.9) : 0.3 + 0.4 * U() ** 1.5,
        a2 = R(-1.7, 1.7),
        e = i < 2 ? 0.55 : R(0.7, 1.0);
      const [qx, qz] = at(ru * (0.9 - e * Math.cos(a2)), rv * e * Math.sin(a2));
      const drop = i < 2 ? R(-0.25, 0.1) : R(0.2, H + K * 0.5);
      add(MASS, qx, y - drop - q * 0.4, qz, q * 1.1, q * R(1.1, 1.6), yaw - a2 * 0.6, q * 0.55, q * R(0.9, 1.4), {
        dome: R(0.5, 0.75),
        bevel: 0.4,
        taper: 0.4,
        lean: 0.6,
        tu: -0.15,
        cement: 0.3,
        relief: 0.06,
        tag: U() < 0.8 ? tag : U(),
      });
    }
    steps++;
  }
  for (const [u, w, dist, r, turn] of [
    [0.1, 0.86, 9.4, 0.8, 0.6],
    [0.04, 0.72, 8.4, 1.0, 0.2],
  ]) {
    const { p, yaw } = seat(u, w, dist, turn),
      ox = Math.cos(yaw),
      oz = Math.sin(yaw);
    const t = probe(p[0], p[1], p[2], ox, oz, 1.5, -3);
    if (t !== t) continue;
    plateOut(p[0] + ox * (t - 0.3), p[1], p[2] + oz * (t - 0.3), yaw, r, U());
  }
  for (const [u, w, dist, len] of [
    [0.08, 0.68, 8.6, 1.2],
    [0.1, 0.95, 9.2, 1.2],
  ]) {
    const { p, yaw } = seat(u, w, dist, 0.4),
      ox = Math.cos(yaw),
      oz = Math.sin(yaw);
    const t = probe(p[0], p[1], p[2], ox, oz, 1.5, -3);
    if (t !== t) continue;
    recess(p[0] + ox * t, p[1], p[2] + oz * t, yaw, len, 0.3, true);
  }
  refresh();
  for (const k of dirty) {
    if (moved[k] || lift[k] > sand[k] - 0.5) macro[k] = Math.max(macro[k], top[k]);
  }
  resurround(macro, RM);
  const nb = blur(macro, GNX, GNZ, 2, 2);
  for (const k of dirty) if (D[k] < -0.05 || lift[k] > sand[k] - 0.5 || moved[k]) broad[k] = nb[k];
  const donor = spurs.map((s, i) => i).filter((i) => spurs[i].vigour > 1.0);
  for (const m of made) {
    const id = donor.length ? donor[(U() * donor.length) | 0] : spurs.length - 1;
    each(m.x, m.z, m.r * m.el * 2.2, (k, x, z) => {
      const u = body(m, x, z);
      if (u < 1.5) {
        owner[k] = id;
        seam[k] = Math.max(seam[k], (1.6 - u) * m.r);
      }
    });
  }
  let w = 0;
  for (let o = 0; o < B.length; o += STRIDE)
    if (B[o + 18] >= 0) {
      if (w !== o) for (let i = 0; i < STRIDE; i++) B[w + i] = B[o + i];
      w += STRIDE;
    }
  B.length = w;
  Object.assign(counts, { bommies: made.length, slopeLedges: steps });
  const run = new Float32Array(N),
    runD = new Float32Array(N),
    runK = [];
  for (let k = 0; k < N; k++) {
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0),
      ext = Math.max(sstep(-18.5, -21, z), sstep(10, 13, z));
    if (ext <= 0 || x < -12 || x > 20) continue;
    let g = runGap(x, z);
    if (g > 5) continue;
    g += 0.5 * NA[k] + 0.15 * NB[k];
    if (g > 3) continue;
    g = Math.max(g, 0.8 - coverGap(x, z, 0.8 - g), 2.4 - seatGap(x, z));
    if (g > 3) continue;
    let hold = 1;
    for (const m of made) {
      const dx = x - m.x,
        dz = z - m.z,
        far = m.r * Math.max(1, m.el) * 1.23;
      if (dx * dx + dz * dz > far * far) continue;
      hold = Math.min(hold, sstep(0.7, 1.0, body(m, x, z)));
    }
    const low = (1 - sstep(5.5, 7.5, Sm[k] - sand[k])) * ext * hold * (1 - sstep(2, 3, g));
    const h = mix(Sm[k], S1[k], 0.5);
    runD[k] = Math.min(0, sand[k] - 0.7 + Math.max(0, g) * 1.7 - h) * low;
    run[k] = (1 - sstep(-0.7, 0.6, g)) * low;
    if (runD[k] < -0.01 || run[k] > 0) runK.push(k);
  }
  for (let o = 0; o < B.length; o += STRIDE) {
    const x = B[o],
      z = B[o + 2];
    if (x < -14 || x > 22 || (z > -16 && z < 8)) continue;
    const k = gidx(x, z),
      op = run[k],
      kind = B[o + 3];
    if (kind === CLAST) {
      if (op > 0.3) B[o + 18] = -1;
      continue;
    }
    if (o >= grown) continue;
    const r = Math.max(B[o + 4], B[o + 5]);
    if (op > 0.5 || (op > 0.15 && r > 1.5)) {
      B[o + 18] = -1;
      continue;
    }
    let d = runD[k];
    if (r > 0.8)
      for (let q = 0; q < 6; q++) {
        const kq = gidx(x + Math.cos(q * 1.047) * r * 0.8, z + Math.sin(q * 1.047) * r * 0.8);
        d = Math.min(d, runD[kq] * 0.6);
      }
    B[o + 1] += d;
    if (op > 0.05) {
      const s = 1 - op;
      B[o + 4] *= s;
      B[o + 5] *= s;
      B[o + 19] *= s;
    }
  }
  for (const k of runK) {
    const d = runD[k],
      op = run[k],
      b = k * VN;
    envS[k] += d;
    macro[k] = Math.max(sand[k], macro[k] + d);
    if (d) {
      const src = F.slice(b, b + VN),
        sh = -d / GSTEP;
      for (let y = 0; y < VN; y++) {
        const f = y + sh,
          i = clamp(Math.floor(f), 0, VN - 2);
        F[b + y] = f >= VN - 1 ? src[VN - 1] : Math.round(mix(src[i], src[i + 1], f - i));
      }
    }
    if (op > 0) {
      envS[k] = mix(envS[k], Math.min(envS[k], sand[k] - 1.3), sstep(0.3, 0.9, op));
      const c = Math.round(op * 120);
      for (let y = 0; y < VN; y++) if (bed.y0[k] + y * GSTEP > sand[k] - 0.8) F[b + y] = Math.min(127, F[b + y] + c);
      apron[k] = Math.max(-1.2, apron[k] - 1.4 * op);
      gully[k] *= 1 - op;
      grooveS[k] *= 1 - op;
    }
  }
  resurround(envS, RE);
  for (const k of runK) {
    for (let q = 0; q < 10; q++) C[q] = RE[k * 10 + q];
    let t0 = envS[k],
      b0 = t0;
    for (let q = 1; q < 5; q++) {
      t0 = Math.max(t0, C[q]);
      b0 = Math.min(b0, C[q + 5]);
    }
    const b = k * VN;
    for (let y = 0; y < VN; y++) {
      const wy = bed.y0[k] + y * GSTEP,
        c =
          wy > t0 + VMAX ? VMAX : wy < b0 - VMAX - INSET ? -VMAX : clamp(surfDist(C, envS[k], wy) + INSET, -VMAX, VMAX);
      bed.F[b + y] = Math.min(c, F[b + y] / 40);
    }
    bed.hi[k] = VN - 1;
  }
  const only = new Uint8Array(N);
  for (const k of runK) only[k] = 1;
  if (runK.length)
    for (let o = 0; o < B.length; o += STRIDE) {
      if (B[o + 3] >= SHEET || B[o + 18] < 0 || B[o] < -18 || B[o] > 26 || (B[o + 2] > -12 && B[o + 2] < 4)) continue;
      if (Math.max(B[o + 4], B[o + 5]) >= 0.5 && B[o + 8] + B[o + 9] > 0.5) bedAdd(bed, B, o, O, only);
    }
  resurround(macro, RM);
  const nb2 = blur(macro, GNX, GNZ, 2, 2);
  for (const k of runK) {
    top[k] = bedTop(bed, gx(k % GNX), gz((k / GNX) | 0));
    broad[k] = nb2[k];
  }
  w = 0;
  for (let o = 0; o < B.length; o += STRIDE)
    if (B[o + 18] >= 0) {
      if (w !== o) for (let i = 0; i < STRIDE; i++) B[w + i] = B[o + i];
      w += STRIDE;
    }
  B.length = w;
  return (hab) => {
    for (const k of dirty) {
      const g = foot[k];
      const gd = D[k] < -0.3 && !open[k] ? 0.8 : g;
      if (g > 0 || gd > 0) {
        hab.dep[k] *= 1 - gd;
        if (owner[k] >= 0) hab.vig[owner[k]] = Math.max(hab.vig[owner[k]], 0.9);
      } else if (open[k] > 0) {
        const X = gx(k % GNX),
          Z = gz((k / GNX) | 0),
          keep = sstep(0.0, 0.4, noise.noise3(X * 0.4, 71, Z * 0.4));
        hab.apron[k] = mix(hab.apron[k], mix(-0.35, 0.4, keep), open[k]);
      }
    }
    for (const k of runK) {
      if (run[k] > 0) hab.apron[k] = mix(hab.apron[k], -0.5, run[k]);
      else hab.dep[k] *= 0.4;
    }
  };
}
