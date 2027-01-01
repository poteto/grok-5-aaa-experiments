import { coatPressure, coatCompression } from './soft.js';
import { yieldPressure, ploughPressure } from './ground.js';
import defs from './materials-soft.js';

const opt = (m, k) => m?.[k] ?? defs.fur[k]?.value;

export function bakeTuftContact({
  tufts,
  matrices,
  surface,
  ground,
  fur,
  t0 = 0,
  t1 = 20,
  hz = 15,
  keep = 0.7,
  reloft = 2.2,
  sinkCap = 0.04,
  wall = null,
  release = null,
  spread = 0,
  share = 0.6,
  now = null,
  relative = false,
}) {
  const F = fur || ground.world.materials.get('fur'),
    K = F.pressure,
    cmax = F.maxCompression,
    rec = F.recovery,
    dt = 1 / hz;
  const fast = Math.exp(-dt / (rec * opt(F, 'reboundGain') * 3)),
    slow = Math.exp(-dt / reloft),
    sRec = Math.exp(-dt / (opt(F, 'shearRecovery') * 2.5));
  const sMax = opt(F, 'shearMax'),
    sLen = opt(F, 'shearLength'),
    wallShare = wall ?? opt(F, 'wallShare');
  const N = tufts.n,
    frames = Math.round((t1 - t0) * hz) + 1,
    data = new Uint8Array(frames * N * 4);
  const C = new Float32Array(N),
    St = new Float32Array(N),
    Sh = new Float32Array(3 * N),
    P = new Float32Array(3 * N);
  const cache = new Map();
  let touched = new Uint8Array(N),
    peak = 0,
    sumC = 0,
    cnt = 0;
  const enc = (v) => 128 + Math.round(Math.max(-1, Math.min(1, v)) * 127);
  const S = {},
    hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  const nbones = matrices(t0).length >> 4;
  const BC = new Float64Array(nbones * 6),
    BN = new Float32Array(nbones),
    up = new Uint8Array(nbones),
    Rt = tufts.root;
  for (let i = 0; i < N; i++) {
    const q = tufts.bone[i];
    BN[q]++;
    for (let k = 0; k < 3; k++) BC[6 * q + k] += Rt[3 * i + k];
  }
  for (let q = 0; q < nbones; q++) if (BN[q]) for (let k = 0; k < 3; k++) BC[6 * q + k] /= BN[q];
  for (let i = 0; i < N; i++) {
    const q = 6 * tufts.bone[i];
    BC[q + 3] = Math.max(
      BC[q + 3],
      hyp(Rt[3 * i] - BC[q], Rt[3 * i + 1] - BC[q + 1], Rt[3 * i + 2] - BC[q + 2]) + 1.5 * tufts.loft[i],
    );
  }
  const ref = BN.findIndex((v) => v > 0) * 16;
  let gx0 = Infinity,
    gz0 = Infinity,
    gx1 = -Infinity,
    gz1 = -Infinity;
  if (ref >= 0)
    for (let f = 0; f < frames; f += 4) {
      const M = matrices(t0 + f * dt),
        q = (ref / 16) * 6,
        x = BC[q],
        y = BC[q + 1],
        z = BC[q + 2];
      const X = M[ref] * x + M[ref + 4] * y + M[ref + 8] * z + M[ref + 12],
        Z = M[ref + 2] * x + M[ref + 6] * y + M[ref + 10] * z + M[ref + 14];
      gx0 = Math.min(gx0, X);
      gx1 = Math.max(gx1, X);
      gz0 = Math.min(gz0, Z);
      gz1 = Math.max(gz1, Z);
    }
  else gx0 = gx1 = gz0 = gz1 = 0;
  const GC = 0.04;
  gx0 -= 1.5;
  gz0 -= 1.5;
  const gw = Math.min(1500, Math.ceil((gx1 + 1.5 - gx0) / GC) + 2),
    gd = Math.min(1500, Math.ceil((gz1 + 1.5 - gz0) / GC) + 2);
  const GR = new Float32Array(gw * gd).fill(NaN);
  const node = (k) => {
    const v = GR[k];
    if (v === v) return v;
    const i = k % gw;
    return (GR[k] = ground.height(gx0 + i * GC, gz0 + ((k - i) / gw) * GC));
  };
  const topAt = (x, z) => {
    const u = (x - gx0) / GC,
      v = (z - gz0) / GC,
      i = Math.floor(u),
      j = Math.floor(v);
    if (!(i >= 0 && j >= 0 && i < gw - 1 && j < gd - 1)) return ground.height(x, z);
    const k = j * gw + i,
      a = node(k),
      b = node(k + 1),
      c = node(k + gw),
      d = node(k + gw + 1),
      s = u - i,
      r = v - j;
    return (a + (b - a) * s) * (1 - r) + (c + (d - c) * s) * r;
  };
  let any = false;
  const balance = (D, h, x, z) => {
    ground.matAt(x, z, S);
    let tab = cache.get(S.mat);
    if (!tab) cache.set(S.mat, (tab = new Map()));
    const key = Math.round(D * 400) * 1000 + Math.round(h * 400);
    let r = tab.get(key);
    if (r === undefined) {
      const M = S.mat,
        lim = cmax * h,
        rigid = M.crust > 0;
      let lo = 0,
        hi = rigid ? 0 : Math.min(D, sinkCap);
      if (hi > 0 && coatPressure(Math.min(D / h, cmax), K) > yieldPressure(M, 0, S.gain)) {
        for (let i = 0; i < 12; i++) {
          const s = (lo + hi) / 2;
          if (coatPressure(Math.min((D - s) / h, cmax), K) > yieldPressure(M, s, S.gain)) lo = s;
          else hi = s;
        }
      } else lo = 0;
      r = Math.min(D - lo, lim) / h;
      tab.set(key, r);
    }
    return r;
  };
  let nbs = null,
    nbl = null;
  const Tg = new Float32Array(N);
  if (spread > 0) {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity],
      R = tufts.root,
      Nm = tufts.normal;
    for (let i = 0; i < 3 * N; i++) {
      const k = i % 3;
      if (R[i] < lo[k]) lo[k] = R[i];
      if (R[i] > hi[k]) hi[k] = R[i];
    }
    const [cx, cy, cz] = [0, 1, 2].map((k) => (N ? Math.floor((hi[k] - lo[k]) / spread) + 3 : 3)),
      head = new Int32Array(cx * cy * cz).fill(-1),
      next = new Int32Array(N),
      at = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const k = (at[i] =
        ((Math.floor((R[3 * i] - lo[0]) / spread) + 1) * cy + Math.floor((R[3 * i + 1] - lo[1]) / spread) + 1) * cz +
        Math.floor((R[3 * i + 2] - lo[2]) / spread) +
        1);
      next[i] = head[k];
      head[k] = i;
    }
    let L = new Int32Array(16 * N + 16),
      m = 0;
    nbs = new Int32Array(N + 1);
    for (let i = 0; i < N; i++) {
      nbs[i] = m;
      const x = R[3 * i],
        y = R[3 * i + 1],
        z = R[3 * i + 2],
        u = Nm[3 * i],
        v = Nm[3 * i + 1],
        w = Nm[3 * i + 2];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++)
            for (let o = head[at[i] + (a * cy + b) * cz + c]; o >= 0; o = next[o]) {
              const dx = x - R[3 * o],
                dy = y - R[3 * o + 1],
                dz = z - R[3 * o + 2];
              if (
                o === i ||
                dx * dx + dy * dy + dz * dz >= spread * spread ||
                u * Nm[3 * o] + v * Nm[3 * o + 1] + w * Nm[3 * o + 2] < 0
              )
                continue;
              if (m === L.length) {
                const Q = new Int32Array(2 * m);
                Q.set(L);
                L = Q;
              }
              L[m++] = o;
            }
    }
    nbs[N] = m;
    nbl = L;
  }
  const up2 = new Uint8Array(nbones),
    Pv = new Float32Array(nbones * 16),
    D32 = new Uint32Array(data.buffer),
    ZERO = ((128 << 24) | (128 << 16) | (128 << 8)) >>> 0;
  let Up = up;
  const As = new Float32Array(N),
    Am = new Float32Array(N);
  up.fill(0);
  up2.fill(0);
  for (let f = 0; f < frames; f++) {
    const t = t0 + f * dt,
      M = matrices(t);
    any = false;
    const rel = release ? Math.exp(-dt * release(t)) : slow;
    const PM = Pv,
      was = Up;
    Up = Up === up ? up2 : up;
    for (let q = 0; q < nbones; q++) {
      if (!BN[q]) continue;
      const o = 16 * q,
        k = 6 * q,
        x = BC[k],
        y = BC[k + 1],
        z = BC[k + 2];
      Up[q] =
        M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13] - BC[k + 3] >
        topAt(
          M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12],
          M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14],
        ) +
          0.2
          ? 1
          : 0;
    }
    for (let i = 0; i < N; i++) {
      const B = tufts.bone[i];
      if (Up[B]) {
        Tg[i] = 0;
        continue;
      }
      const g = tufts.gain ? tufts.gain[i] : 1,
        o = B * 16,
        j = 3 * i;
      if (g <= 0) {
        Tg[i] = 0;
        continue;
      }
      const rx = tufts.root[j],
        ry = tufts.root[j + 1],
        rz = tufts.root[j + 2];
      const px = M[o] * rx + M[o + 4] * ry + M[o + 8] * rz + M[o + 12],
        py = M[o + 1] * rx + M[o + 5] * ry + M[o + 9] * rz + M[o + 13],
        pz = M[o + 2] * rx + M[o + 6] * ry + M[o + 10] * rz + M[o + 14];
      if (was[B]) {
        P[j] = PM[o] * rx + PM[o + 4] * ry + PM[o + 8] * rz + PM[o + 12];
        P[j + 1] = PM[o + 1] * rx + PM[o + 5] * ry + PM[o + 9] * rz + PM[o + 13];
        P[j + 2] = PM[o + 2] * rx + PM[o + 6] * ry + PM[o + 10] * rz + PM[o + 14];
      }
      const vx = f ? px - P[j] : 0,
        vy = f ? py - P[j + 1] : 0,
        vz = f ? pz - P[j + 2] : 0;
      P[j] = px;
      P[j + 1] = py;
      P[j + 2] = pz;
      const nx = tufts.normal[j],
        ny = tufts.normal[j + 1],
        nz = tufts.normal[j + 2];
      const ax = M[o] * nx + M[o + 4] * ny + M[o + 8] * nz,
        ay = M[o + 1] * nx + M[o + 5] * ny + M[o + 9] * nz,
        az = M[o + 2] * nx + M[o + 6] * ny + M[o + 10] * nz;
      const h = tufts.loft[i];
      let target = 0;
      const top = topAt(px, pz),
        sh = tufts.shaft ? tufts.shaft[i] : 0,
        own = now && sh > 0;
      if (py - 1.5 * h < top + 0.12) {
        const tx = tufts.tip[j],
          ty = tufts.tip[j + 1],
          tz = tufts.tip[j + 2];
        const qx = M[o] * tx + M[o + 4] * ty + M[o + 8] * tz + M[o + 12],
          qy = M[o + 1] * tx + M[o + 5] * ty + M[o + 9] * tz + M[o + 13],
          qz = M[o + 2] * tx + M[o + 6] * ty + M[o + 10] * tz + M[o + 14];
        const surf = Math.max(
          (own ? now(px, pz, t) : surface(px, pz, t, ax * h, az * h)) + (relative ? top : 0),
          top - 0.3,
        );
        const low = Math.min(qy, py + Math.min(ay, own ? 0 : 0.15) * h * 0.8),
          D = surf - low;
        const v = hyp(vx, vy, vz),
          sp = v / dt;
        if (own) {
          const deep = top - py,
            stir = Math.min(1, Math.max(0, (sp - 0.08) / 0.4));
          if (deep > 0.005 && stir > 0) {
            ground.matAt(px, pz, S);
            const face = Math.max(0, (ax * vx + az * vz) / v),
              inside = Math.min(1, deep / 0.05);
            target =
              Math.min(
                cmax,
                coatCompression(ploughPressure(S.mat, deep * 0.5, sp, S.gain) * (wallShare + 0.7 * face), K),
              ) *
              inside *
              stir *
              sh *
              g;
          }
        } else if (D > 0) {
          target = balance(D * g, h, px, pz);
          if (surf > py) {
            ground.matAt(px, pz, S);
            const face = sp > 1e-3 ? Math.max(0, (ax * vx + ay * vy + az * vz) / v) : 0;
            const pr = ploughPressure(S.mat, surf - py, sp, S.gain) * (wallShare + (1 - wallShare) * face);
            target = Math.max(target, Math.min(cmax, coatCompression(pr, K)) * g);
          }
        } else if (top > py + 0.01 && tufts.shaft && tufts.shaft[i]) {
          ground.matAt(px, pz, S);
          const face = sp > 0.05 ? Math.max(0, (ax * vx + az * vz) / Math.max(v, 1e-6)) : 0;
          const inside = Math.min(1, (top - py) / 0.05);
          target =
            Math.min(
              cmax,
              coatCompression(ploughPressure(S.mat, (top - py) * 0.5, sp, S.gain) * (wallShare + 0.7 * face), K),
            ) *
            inside *
            tufts.shaft[i] *
            g;
        }
        if (target > 0.05 && v > 1e-5) {
          const dn = vx * ax + vy * ay + vz * az,
            kx = -(vx - dn * ax),
            ky = -(vy - dn * ay),
            kz = -(vz - dn * az),
            kl = Math.hypot(kx, ky, kz);
          if (kl > 1e-6) {
            const lx = M[o] * kx + M[o + 1] * ky + M[o + 2] * kz,
              ly = M[o + 4] * kx + M[o + 5] * ky + M[o + 6] * kz,
              lz = M[o + 8] * kx + M[o + 9] * ky + M[o + 10] * kz;
            const add = (kl / (sLen * h + 0.01)) * Math.min(1, target * 2);
            Sh[j] += (lx / kl) * add;
            Sh[j + 1] += (ly / kl) * add;
            Sh[j + 2] += (lz / kl) * add;
            const m = Math.hypot(Sh[j], Sh[j + 1], Sh[j + 2]);
            if (m > sMax) {
              const q = sMax / m;
              Sh[j] *= q;
              Sh[j + 1] *= q;
              Sh[j + 2] *= q;
            }
          }
        }
      }
      Tg[i] = target;
      if (target > 0) any = true;
    }
    Pv.set(M.length === Pv.length ? M : M.subarray ? M.subarray(0, Pv.length) : M.slice(0, Pv.length));
    if (nbs && any) {
      As.fill(0);
      Am.fill(0);
      for (let i = 0; i < N; i++) {
        const v = Tg[i];
        if (v > 0)
          for (let q = nbs[i], b = nbs[i + 1]; q < b; q++) {
            const o = nbl[q];
            As[o] += v;
            if (v > Am[o]) Am[o] = v;
          }
      }
    }
    for (let i = 0; i < N; i++) {
      if (C[i] === 0 && Tg[i] === 0 && !(any && Am[i] > 0)) {
        D32[f * N + i] = ZERO;
        continue;
      }
      const j = 3 * i,
        w = (f * N + i) * 4;
      let target = Tg[i];
      if (tufts.gain && tufts.gain[i] <= 0) {
        data[w + 1] = data[w + 2] = data[w + 3] = 128;
        continue;
      }
      if (any && Am[i] > target)
        target = Math.max(
          target,
          Math.min(1, tufts.gain ? tufts.gain[i] : 1) * share * (0.5 * Am[i] + (0.5 * As[i]) / (nbs[i + 1] - nbs[i])),
        );
      if (target > 0.05) touched[i] = 1;
      St[i] = Math.max(target * (now && tufts.shaft?.[i] > 0 ? 0.4 * keep : keep), St[i] * rel);
      C[i] = target >= C[i] ? target : Math.max(target, St[i], St[i] + (C[i] - St[i]) * fast);
      if (target <= 0.05) {
        Sh[j] *= sRec;
        Sh[j + 1] *= sRec;
        Sh[j + 2] *= sRec;
      }
      if (C[i] < 0.002 && target === 0) {
        C[i] = St[i] = 0;
        Sh[j] = Sh[j + 1] = Sh[j + 2] = 0;
      }
      if (C[i] > 0.05) {
        sumC += C[i];
        cnt++;
        if (C[i] > peak) peak = C[i];
      }
      data[w] = Math.round(C[i] * 255);
      data[w + 1] = enc(Sh[j]);
      data[w + 2] = enc(Sh[j + 1]);
      data[w + 3] = enc(Sh[j + 2]);
    }
  }
  return {
    hz,
    t0,
    frames,
    n: N,
    data,
    stats: { touched: touched.reduce((a, b) => a + b, 0), peak, meanActive: cnt ? sumC / cnt : 0 },
    read(t, out, off = 0) {
      const x = Math.max(0, Math.min(frames - 1.001, (t - t0) * hz)),
        i0 = Math.floor(x),
        u = x - i0,
        M = matrices(t);
      for (let i = 0; i < N; i++) {
        const a = (i0 * N + i) * 4,
          b = a + N * 4,
          q = off + 4 * i;
        const c = (data[a] + (data[b] - data[a]) * u) / 255;
        out[q + 3] = c;
        if (c < 0.004) {
          out[q] = out[q + 1] = out[q + 2] = 0;
          continue;
        }
        const l0 = (data[a + 1] + (data[b + 1] - data[a + 1]) * u - 128) / 127,
          l1 = (data[a + 2] + (data[b + 2] - data[a + 2]) * u - 128) / 127,
          l2 = (data[a + 3] + (data[b + 3] - data[a + 3]) * u - 128) / 127;
        const o = tufts.bone[i] * 16;
        out[q] = M[o] * l0 + M[o + 4] * l1 + M[o + 8] * l2;
        out[q + 1] = M[o + 1] * l0 + M[o + 5] * l1 + M[o + 9] * l2;
        out[q + 2] = M[o + 2] * l0 + M[o + 6] * l1 + M[o + 10] * l2;
      }
      return out;
    },
  };
}

export function bakeGroupedContact(o, cell = 0.02) {
  const T = o.tufts,
    N = T.n,
    of = new Int32Array(N),
    rep = [],
    map = new Map();
  for (let i = 0; i < N; i++) {
    const j = 3 * i,
      x = T.normal[j],
      y = T.normal[j + 1],
      z = T.normal[j + 2],
      ax = Math.abs(x),
      ay = Math.abs(y),
      az = Math.abs(z);
    const face = ax > ay && ax > az ? (x > 0 ? 0 : 1) : ay > az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5;
    const on = T.gain && T.gain[i] <= 0 ? 0 : T.shaft && T.shaft[i] > 0 ? 2 : 1;
    const k = on
      ? ((((T.bone[i] * 6 + face) * 2 + on) * 256 + Math.floor(T.root[j] / cell) + 128) * 256 +
          Math.floor(T.root[j + 1] / cell) +
          128) *
          256 +
        Math.floor(T.root[j + 2] / cell) +
        128
      : -1;
    let g = map.get(k);
    if (g === undefined) {
      map.set(k, (g = rep.length));
      rep.push(i);
    }
    of[i] = g;
  }
  const n = rep.length,
    pick = (A, w) => {
      if (!A) return A;
      const B = new A.constructor(n * w);
      for (let g = 0; g < n; g++) for (let k = 0; k < w; k++) B[g * w + k] = A[rep[g] * w + k];
      return B;
    };
  const sub = bakeTuftContact({
    ...o,
    tufts: {
      n,
      root: pick(T.root, 3),
      tip: pick(T.tip, 3),
      normal: pick(T.normal, 3),
      loft: pick(T.loft, 1),
      bone: pick(T.bone, 1),
      gain: pick(T.gain, 1),
      shaft: pick(T.shaft, 1),
    },
  });
  const buf = new Float32Array(4 * n);
  let touched = 0;
  if (n < N) {
    const seen = new Uint8Array(n);
    for (let q = 0; q < sub.data.length; q += 4) if (sub.data[q] > 13) seen[(q >> 2) % n] = 1;
    for (let i = 0; i < N; i++) touched += seen[of[i]];
  }
  return {
    n: N,
    groups: n,
    hz: sub.hz,
    t0: sub.t0,
    frames: sub.frames,
    data: sub.data,
    stats: { ...sub.stats, touched: n < N ? touched : sub.stats.touched, groups: n },
    read(t, out, off = 0) {
      if (n === N) return sub.read(t, out, off);
      sub.read(t, buf);
      for (let i = 0; i < N; i++) {
        const a = 4 * of[i],
          q = off + 4 * i;
        out[q] = buf[a];
        out[q + 1] = buf[a + 1];
        out[q + 2] = buf[a + 2];
        out[q + 3] = buf[a + 3];
      }
      return out;
    },
  };
}
