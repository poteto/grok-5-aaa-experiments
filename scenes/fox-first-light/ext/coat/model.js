export const PHYS = {
  rho: 100,
  beta: 3,
  kc: 6,
  p0: 900,
  tauFill: 0.08,
  a50: 80,
  aRef: 100,
  adapt: 0.75,
  sigma: 0.7,
  fatigue: 0.5,
  lag: 0.06,
  creep: 0.9,
  hz: 60,
  span: 7.5,
};

const G = 9.81;
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const phi = (z) => 1 / (1 + Math.exp(-1.702 * z));

const HOST = [
  0.0009, 0.0023, 0.0051, 0.0103, 0.019, 0.0325, 0.0516, 0.0769, 0.1082, 0.1452, 0.1874, 0.2338, 0.2837, 0.3361, 0.3908,
  0.4475, 0.5063,
];
export function hostCover(f) {
  if (f <= 0.01) return 0;
  if (f >= 1) return 0.5063 + 0.9 * (f - 1);
  const x = f * 16,
    i = x | 0;
  return HOST[i] + (HOST[i + 1] - HOST[i]) * (x - i);
}

export const groupOf = (b) =>
  /^(ear|eye)/.test(b)
    ? -1
    : /^tail/.test(b)
      ? 5
      : /^[FH][RL]_/.test(b) && !/scap/.test(b)
        ? 1 + ['FR', 'FL', 'HR', 'HL'].indexOf(b.slice(0, 2))
        : 0;

export function neighbours(tufts, R = 0.045) {
  const n = tufts.length,
    grp = tufts.map((q) => groupOf(q.bone)),
    grid = new Map();
  const key = (x, y, z) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256);
  const cell = (q) => q.root.map((v) => Math.floor(v / R));
  tufts.forEach((q, i) => {
    if (grp[i] < 0) return;
    const c = cell(q),
      k = key(c[0], c[1], c[2]);
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  });
  const start = new Int32Array(n + 1),
    idx = [],
    w = [],
    dx = [];
  for (let i = 0; i < n; i++) {
    start[i] = idx.length;
    if (grp[i] < 0) continue;
    const a = tufts[i],
      c = cell(a);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (let s = -1; s <= 1; s++) {
          const l = grid.get(key(c[0] + u, c[1] + v, c[2] + s));
          if (!l) continue;
          for (const j of l) {
            if (j === i) continue;
            const b = tufts[j],
              ga = grp[i],
              gb = grp[j];
            if (ga !== gb && ga !== 0 && gb !== 0) continue;
            if ((ga === 5) !== (gb === 5) && !/pelvis|tail1/.test(a.bone + b.bone)) continue;
            const x = b.root[0] - a.root[0],
              y = b.root[1] - a.root[1],
              z = b.root[2] - a.root[2],
              d2 = x * x + y * y + z * z;
            if (d2 > R * R) continue;
            const nd = a.normal[0] * b.normal[0] + a.normal[1] * b.normal[1] + a.normal[2] * b.normal[2];
            if (nd < -0.1) continue;
            const k = 1 - d2 / (R * R);
            idx.push(j);
            w.push(k * k * (0.4 + 0.6 * Math.max(nd, 0)));
            dx.push(x, y, z);
          }
        }
  }
  start[n] = idx.length;
  return { n, grp, start, idx: Int32Array.from(idx), w: Float32Array.from(w), d: Float32Array.from(dx), R };
}

export function blur(NB, src, dst, amt = 1) {
  const { n, start, idx, w } = NB;
  for (let i = 0; i < n; i++) {
    let s = src[i],
      t = 1;
    for (let e = start[i]; e < start[i + 1]; e++) {
      s += src[idx[e]] * w[e];
      t += w[e];
    }
    dst[i] = src[i] + (s / t - src[i]) * amt;
  }
  return dst;
}

function findImpact(H, world, ground, dur) {
  const nose = (t) => {
    const s = H.state(t);
    return s.nose || s.head;
  };
  const dips = (t) => {
    for (let d = -0.1; d <= 0.4; d += 0.05) {
      const p = nose(t + d);
      if (p && p[1] - ground(p[0], p[2]) < 0.12) return true;
    }
    return false;
  };
  let leap = null;
  try {
    leap = world.film?.leap;
  } catch {}
  const named = [H.body?.impact?.t, world.fox?.impact?.t, world.fxEvents?.impacts?.[0]?.t, leap?.impact].filter(
    (t) => isFinite(t) && t > 0,
  );
  for (const t of named) if (dips(t)) return t;
  let best = 0,
    at = -1,
    prev = null;
  for (let t = 0; t < dur; t += 1 / 30) {
    const p = nose(t);
    if (!p) break;
    if (prev) {
      const v = (prev[1] - p[1]) * 30;
      if (v > best && p[1] - ground(p[0], p[2]) < 0.15) {
        best = v;
        at = t;
      }
    }
    prev = p;
  }
  return best > 1.2 ? at : (named[0] ?? -1);
}

function findShake(H, world, tI, t1) {
  const ev = world.fxEvents?.shakes || [];
  const q = ev.find((q) => q[1] > q[0] && q[0] > tI && q[0] < t1);
  if (q) return [q[0], q[1]];
  let a = -1,
    b = -1;
  for (let t = tI; t < t1; t += 1 / 30)
    if ((H.state(t).shake || 0) > 0.05) {
      if (a < 0) a = t;
      b = t;
    } else if (a >= 0 && t - b > 0.25) break;
  if (a >= 0) return [a, b];
  let mo = null;
  try {
    mo = world.film?.moments || H.body?.beats?.moments;
  } catch {}
  if (mo && isFinite(mo.shakeStart) && mo.shakeStart > tI)
    return [mo.shakeStart, mo.shakeStop ?? mo.shakeEnd ?? mo.shakeStart + 0.9];
  let ls = null;
  try {
    ls = world.film?.leap?.shake;
  } catch {}
  if (Array.isArray(ls) && ls[0] > tI && ls[1] > ls[0]) return [ls[0], ls[1]];
  const hz = 60,
    P = [];
  for (let t = tI + 0.4; t < t1; t += 1 / hz) {
    const s = H.state(t),
      p = s.nose || s.head,
      c = s.com || [0, 0, 0];
    if (!p) return null;
    P.push([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  }
  const acc = P.map((p, i) =>
    i < 2 || i >= P.length - 2 ? [0, 0, 0] : p.map((v, k) => ((P[i + 2][k] - 2 * v + P[i - 2][k]) * hz * hz) / 4),
  );
  let flips = [],
    last = null,
    s0 = -1,
    s1 = -1;
  for (let i = 0; i < acc.length; i++) {
    const v = acc[i],
      m = Math.hypot(...v),
      t = tI + 0.4 + i / hz;
    if (m > 40 && (!last || v[0] * last[0] + v[1] * last[1] + v[2] * last[2] < 0)) {
      flips.push(t);
      last = v;
    }
    flips = flips.filter((x) => t - x < 0.4);
    if (flips.length >= 3) {
      if (s0 < 0) s0 = flips[0] - 0.05;
      s1 = t;
    } else if (s0 >= 0 && t - s1 > 0.3) break;
  }
  return s0 >= 0 && s1 - s0 > 0.15 ? [s0, s1] : null;
}

export function bake(H, world, tufts, host, opt = {}) {
  const P = { ...PHYS, ...opt },
    t00 = performance.now();
  const ground = (x, z) => (world.terrain?.height ? world.terrain.height(x, z) : 0);
  const dur = world.fxEvents?.duration || world.motion?.duration || 20;
  const tI = findImpact(H, world, ground, dur);
  const n = tufts.length,
    NB = neighbours(tufts);
  const bone = Int32Array.from(tufts, (q) => Math.max(0, H.bones.indexOf(q.bone)));
  const out = { NB, n, tI, ok: false, press: new Float32Array(n), fill: new Float32Array(n), bone };
  if (tI < 0) return out;
  const hz = P.hz,
    t0 = tI - 0.3,
    t1 = Math.min(Math.max(dur, tI + 3), tI + P.span),
    N = Math.ceil((t1 - t0) * hz),
    dt = 1 / hz;
  const shake = findShake(H, world, tI, t1);
  const nb = H.bones.length,
    M = new Float32Array(N * nb * 16);
  for (let k = 0; k < N; k++) M.set(H.boneMatrices(t0 + k * dt).subarray(0, nb * 16), k * nb * 16);
  const NM = new Float32Array(N * nb * 9);
  let maxScale = 0;
  for (let q = 0; q < N * nb; q++) {
    const o = q * 16,
      w = q * 9;
    const ax = M[o],
      ay = M[o + 1],
      az = M[o + 2],
      bx = M[o + 4],
      by = M[o + 5],
      bz = M[o + 6],
      cx = M[o + 8],
      cy = M[o + 9],
      cz = M[o + 10];
    NM[w] = by * cz - bz * cy;
    NM[w + 1] = bz * cx - bx * cz;
    NM[w + 2] = bx * cy - by * cx;
    NM[w + 3] = cy * az - cz * ay;
    NM[w + 4] = cz * ax - cx * az;
    NM[w + 5] = cx * ay - cy * ax;
    NM[w + 6] = ay * bz - az * by;
    NM[w + 7] = az * bx - ax * bz;
    NM[w + 8] = ax * by - ay * bx;
    if (ax * NM[w] + ay * NM[w + 1] + az * NM[w + 2] < 0) for (let e = 0; e < 9; e++) NM[w + e] = -NM[w + e];
    if (q % 7 === 0)
      maxScale = Math.max(
        maxScale,
        Math.abs(Math.hypot(ax, ay, az) - 1),
        Math.abs(Math.hypot(bx, by, bz) - 1),
        Math.abs(Math.hypot(cx, cy, cz) - 1),
      );
  }
  const hh = 20,
    HN = Math.ceil((t1 - t0) * hh) + 1,
    HL = new Float32Array(HN * n),
    tmp = new Float32Array(n);
  for (let k = 0; k < HN; k++) {
    tmp.fill(0);
    host(t0 + k / hh, tmp);
    HL.set(tmp, k * n);
  }
  const hpk = new Float32Array(n),
    tot = new Float32Array(HN);
  for (let k = 0; k < HN; k++)
    for (let i = 0; i < n; i++) {
      const v = HL[k * n + i];
      if (v > hpk[i]) hpk[i] = v;
      if (NB.grp[i] === 0) tot[k] += hostCover(v);
    }
  const gc = new Map(),
    gAt = (x, z) => {
      const k = (Math.round(x * 20) + 4096) * 8192 + Math.round(z * 20) + 4096;
      let g = gc.get(k);
      if (g === undefined) {
        g = ground(x, z);
        gc.set(k, g);
      }
      return g;
    };
  const X = new Float32Array(N * 6),
    act = [];
  for (let i = 0; i < n; i++) if (NB.grp[i] >= 0 && hpk[i] > 0.02) act.push(i);
  const slot = new Int32Array(n).fill(-1);
  act.forEach((i, j) => (slot[i] = j));
  const A = act.length,
    CS = 2,
    CN = Math.ceil(N / CS);
  const surv = new Float32Array(A * CN),
    loose = new Float32Array(A * CN),
    acc = new Float32Array(N);
  const tOut = new Float32Array(n).fill(-1),
    peakA = new Float32Array(n),
    shakeA = new Float32Array(n);
  const kS0 = shake ? cl(Math.round((shake[0] - t0) * hz), 0, N) : N,
    kS1 = shake ? Math.min(N - 1, Math.round((shake[1] - t0) * hz)) : N;
  const LD = new Float32Array(A * N),
    CR = new Float32Array(A * N);
  const kFill = 1 - Math.exp(-dt / P.tauFill);
  for (let j = 0; j < A; j++) {
    const i = act[j],
      q = tufts[i],
      bi = bone[i],
      b = bi * 16;
    const px = (q.root[0] + q.tip[0]) / 2,
      py = (q.root[1] + q.tip[1]) / 2,
      pz = (q.root[2] + q.tip[2]) / 2,
      [nx, ny, nz] = q.normal;
    for (let k = 0; k < N; k++) {
      const o = k * nb * 16 + b,
        w = k * 6;
      X[w] = M[o] * px + M[o + 4] * py + M[o + 8] * pz + M[o + 12];
      X[w + 1] = M[o + 1] * px + M[o + 5] * py + M[o + 9] * pz + M[o + 13];
      X[w + 2] = M[o + 2] * px + M[o + 6] * py + M[o + 10] * pz + M[o + 14];
      const e = (k * nb + bi) * 9;
      const ux = NM[e] * nx + NM[e + 3] * ny + NM[e + 6] * nz,
        uy = NM[e + 1] * nx + NM[e + 4] * ny + NM[e + 7] * nz,
        uz = NM[e + 2] * nx + NM[e + 5] * ny + NM[e + 8] * nz;
      const ul = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1);
      X[w + 3] = ux * ul;
      X[w + 4] = uy * ul;
      X[w + 5] = uz * ul;
    }
    let F = 0,
      pm = 0,
      vmem = 0,
      inside = false,
      left = -1;
    const leg = NB.grp[i] >= 1 && NB.grp[i] <= 4;
    for (let k = 2; k < N - 2; k++) {
      const w = k * 6,
        dep = gAt(X[w], X[w + 2]) - X[w + 1],
        c = j * N + k;
      const vx = ((X[w + 6] - X[w - 6]) * hz) / 2,
        vy = ((X[w + 7] - X[w - 5]) * hz) / 2,
        vz = ((X[w + 8] - X[w - 4]) * hz) / 2;
      const under = dep > (leg ? 0.01 : 0.0);
      vmem = Math.max(Math.max(0, vx * X[w + 3] + vy * X[w + 4] + vz * X[w + 5]), vmem * 0.8);
      const fresh = k < kS0 && (!leg || k < 0.9 * hz);
      if (under && (fresh || !leg)) {
        const p =
          0.5 * P.beta * P.rho * vmem * vmem +
          P.kc * P.rho * G * Math.min(dep, 0.4) * (0.6 + 0.4 * Math.max(0, -X[w + 4]));
        const tgt = p / (p + P.p0);
        if (tgt > F) F += (tgt - F) * kFill;
        if (p > pm && k < kS0) pm = p;
        if (k < kS0) {
          inside = true;
          left = -1;
          LD[c] = -1;
          continue;
        }
      }
      if (left < 0 && inside) left = k;
      if (!inside && !leg && k < kS0 && k < 1.5 * hz) {
        LD[c] = -1;
        continue;
      }
      const cc = (hz * hz) / 4;
      const ax = (X[w + 12] - 2 * X[w] + X[w - 12]) * cc,
        ay = (X[w + 13] - 2 * X[w + 1] + X[w - 11]) * cc,
        az = (X[w + 14] - 2 * X[w + 2] + X[w - 10]) * cc;
      const fx = -ax,
        fy = -G - ay,
        fz = -az;
      const fn = fx * X[w + 3] + fy * X[w + 4] + fz * X[w + 5],
        f2 = fx * fx + fy * fy + fz * fz;
      const ft = Math.sqrt(Math.max(0, f2 - fn * fn));
      // pulling away and shearing both break bonds; pressing in does not. Friction 0.53 (Theile et al. 2020).
      const load = Math.min(600, Math.max(0, fn) + Math.max(0, ft - 0.53 * Math.max(0, -fn)));
      const hang = 1 - ss(-0.8, 0.5, X[w + 4]);
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      LD[c] = load;
      CR[c] = 0.6 + 0.8 * hang + 0.8 * Math.min(sp, 1.5) + 0.08 * Math.min(60, Math.max(0, load - G));
      if (load > peakA[i]) peakA[i] = load;
      if (k >= kS0 && k <= kS1 && load > shakeA[i]) shakeA[i] = load;
      if (!leg) acc[k] += load;
    }
    out.fill[i] = F;
    out.press[i] = pm;
    tOut[i] = left < 0 ? -1 : t0 + left * dt;
  }
  const sv = act
    .filter((i) => NB.grp[i] === 0 && shakeA[i] > 0)
    .map((i) => shakeA[i])
    .sort((a, b) => a - b);
  const aRef = sv.length ? sv[sv.length >> 1] : P.aRef;
  const a50g = P.a50 * cl(Math.pow(Math.max(aRef, 1) / P.aRef, P.adapt), 0.5, 4);
  const outs = act
    .filter((i) => NB.grp[i] === 0 && tOut[i] > 0)
    .map((i) => tOut[i])
    .sort((a, b) => a - b);
  const tClear = outs.length ? outs[outs.length >> 1] : tI + 1.2;
  const kLeg = Math.round((tClear - 0.3 - t0) * hz);
  const show = shake ? Math.max(0.2, shake[0] - tClear) : 1.5;
  const creep = P.creep * cl(1.4 / show, 0.8, 2);
  const kLag = 1 - Math.exp(-dt / P.lag);
  for (let j = 0; j < A; j++) {
    const i = act[j],
      a50 = a50g * (0.75 + 0.5 * out.fill[i]),
      leg = NB.grp[i] >= 1 && NB.grp[i] <= 4;
    let S = 1,
      Sf = 1,
      L = 1,
      amax = 0,
      dmg = 0;
    for (let k = 0; k < N; k++) {
      const c = j * N + k,
        load = LD[c];
      if (load < 0 || (leg && k < kLeg)) {
        S = 1;
        Sf = 1;
        L = 1;
        amax = 0;
        dmg = 0;
      } else if (CR[c] > 0) {
        const ld = k < kS0 - 3 && shake ? Math.min(load, 0.45 * a50) : load;
        if (ld > 0.3 * a50) dmg += dt * (ld / a50) ** 2.5;
        const eff = ld * (1 + P.fatigue * Math.min(dmg * 6, 2.5));
        if (eff > amax) {
          amax = eff;
          S = Math.min(S, 1 - phi(Math.log(Math.max(amax - 0.7 * G, 1) / a50) / P.sigma));
        }
        Sf += (S - Sf) * kLag;
        L *= Math.exp(-dt * creep * CR[c]);
      }
      if (k % CS === 0) {
        surv[j * CN + k / CS] = Sf;
        loose[j * CN + k / CS] = L;
      }
    }
  }
  const vals = act
    .filter((i) => NB.grp[i] === 0 && out.press[i] > 0)
    .map((i) => out.press[i])
    .sort((a, b) => a - b);
  const q = (u) => (vals.length ? vals[Math.min(vals.length - 1, (u * vals.length) | 0)] : 1);
  const pLo = q(0.1),
    pHi = Math.max(q(0.95), pLo + 1);
  const pack = new Float32Array(n),
    pack2 = new Float32Array(n);
  for (const i of act)
    pack[i] = out.press[i] > 0 ? cl(Math.log(Math.max(out.press[i], 1) / pLo) / Math.log(pHi / pLo), 0, 1.2) : 0.3;
  for (const i of act) if (NB.grp[i] > 0) pack[i] = 0.5 + 0.5 * (Math.min(pack[i], 1) - 0.5);
  blur(NB, pack, pack2, 1);
  let kRef = 0;
  if (shake) kRef = cl(Math.floor((shake[0] - Math.min(0.15, 0.25 * show) - t0) * hh), 0, HN - 1);
  else for (let k = 0; k < HN; k++) if (tot[k] > tot[kRef]) kRef = k;
  const tRef = t0 + kRef / hh;
  Object.assign(out, {
    ok: true,
    P,
    t0,
    t1,
    hz,
    N,
    M,
    nb,
    act,
    slot,
    surv,
    loose,
    CN,
    chz: hz / CS,
    tOut,
    peakA,
    shakeA,
    pack: pack2,
    shake,
    tRef,
    tClear,
    show,
    acc,
    HL,
    HN,
    hh,
    hpk,
    tot,
    stats: {
      tI,
      tClear: +tClear.toFixed(2),
      tRef: +tRef.toFixed(2),
      shake,
      show: +show.toFixed(2),
      tufts: A,
      pLo: Math.round(pLo),
      pHi: Math.round(pHi),
      boneScale: +maxScale.toFixed(3),
      aRef: Math.round(aRef),
      a50: Math.round(a50g),
      ms: Math.round(performance.now() - t00),
    },
  });
  return out;
}

export function curveAt(B, C, i, t) {
  const j = B.slot[i];
  if (j < 0) return 1;
  const f = cl((t - B.t0) * B.chz, 0, B.CN - 1.001),
    k = f | 0,
    o = j * B.CN + k;
  return C[o] + (C[o + 1] - C[o]) * (f - k);
}
