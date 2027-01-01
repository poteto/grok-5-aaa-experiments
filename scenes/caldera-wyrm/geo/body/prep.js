import { SOLE_Y, BONES, BI } from '../../creature/rig.js';
import { roomLookup, putRoom } from './clear.js';

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function prepBody(KS, M, rest, taken, soft = []) {
  const t0 = performance.now();
  const H = KS.meshes[0],
    B = KS.bake;
  if (!H || !B?.A?.src || !B.scales || !B.V || !B.cells) return null;
  const V = B.V,
    src = B.A.src,
    nS = V.length / 40,
    nH = H.count,
    A = M.att,
    n = M.n;
  const DF = B.detail?.F,
    DS = B.detail?.SF;
  const weld = new Int32Array(n),
    first = new Int32Array(nS).fill(-1);
  for (let i = 0; i < nH; i++) {
    const s = src[i];
    if (first[s] < 0) first[s] = i;
    weld[i] = first[s];
  }
  const isKer = (i) => i >= nH && (A[i * 20 + 11] === 17 || A[i * 20 + 11] === 18) && A[i * 20 + 10] > 3.5;
  {
    const at = new Map();
    for (let i = nH; i < n; i++) {
      weld[i] = i;
      if (!isKer(i)) continue;
      const k = `${Math.round(A[i * 20] * 4000)},${Math.round(A[i * 20 + 1] * 4000)},${Math.round(A[i * 20 + 2] * 4000)}`;
      const j = at.get(k);
      if (j === undefined) at.set(k, i);
      else weld[i] = j;
    }
  }
  const keep = new Float32Array(nS),
    room = new Float32Array(nS).fill(1),
    foldK = new Float32Array(nS).fill(1);
  const P1 = new Float32Array(nS * 3);
  for (let s = 0; s < nS; s++) {
    const i = first[s];
    if (i >= 0) {
      P1[s * 3] = A[i * 20];
      P1[s * 3 + 1] = A[i * 20 + 1];
      P1[s * 3 + 2] = A[i * 20 + 2];
    }
  }
  const wrist = [BONES[BI.wristL].head, BONES[BI.wristR].head];
  for (let s = 0; s < nS; s++) {
    const o = s * 40,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2],
      ax = Math.abs(x),
      ny = V[o + 5];
    const arm = DF ? DF[s * 8 + 6] : V[o + 27],
      leg = DF ? DF[s * 8 + 7] : 0;
    const head = Math.max(V[o + 21], V[o + 37] * 1.3);
    let k = (1 - ss(0.1, 0.5, head)) * ss(-7.7, -7.0, z + 20 * (ax > 2.5 ? 1 : 0)) * (1 - ss(0.05, 0.3, V[o + 7]));
    const X = P1[s * 3],
      Y = P1[s * 3 + 1],
      Z = P1[s * 3 + 2];
    if (Math.abs(X) < 4 && Z < 4) k *= ss(SOLE_Y + 0.08, SOLE_Y + 0.4, Y);
    for (const w of wrist) k *= ss(0.5, 1.1, Math.hypot(X - w[0], Y - w[1], Z - w[2]));
    k *= 1 - 0.6 * ss(12, 15, z);
    k *= 1 - 0.5 * ss(4.5, 7, ax) * sat(arm);
    keep[s] = k;
    const trunk = 1 - sat(arm + leg);
    let r = 1 - 0.8 * trunk * ss(1.5, 3.5, z) * ss(-0.2, -0.7, ny);
    r *= 1 - 0.6 * trunk * ss(-3.5, -2.5, z) * ss(3, 2, z) * ss(0.9, 0.5, V[o + 24]) * ss(-0.9, -0.5, V[o + 24]);
    r *= 1 - 0.5 * sat(arm);
    room[s] = r;
    foldK[s] = 0.55 + 0.45 * sat(V[o + 17]);
  }
  const mine = [],
    other = [];
  const lock = new Uint8Array(n);
  for (let t = 0; t < taken.length; t++) lock[weld[taken[t]]] = 1;
  const nt = rest.length / 3,
    own = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = rest[t * 3],
      b = rest[t * 3 + 1],
      c = rest[t * 3 + 2];
    if (a < nH) own[t] = Math.max(keep[src[a]], keep[src[b]], keep[src[c]]) > 0.01 ? 1 : 0;
    else own[t] = isKer(a) ? 1 : 0;
    if (!own[t]) lock[weld[a]] = lock[weld[b]] = lock[weld[c]] = 1;
  }
  for (let t = 0; t < nt; t++) (own[t] ? mine : other).push(rest[t * 3], rest[t * 3 + 1], rest[t * 3 + 2]);
  const T = mine.length / 3;
  if (!T) return null;
  const fade = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) if (lock[i]) fade[i] = 0;
  for (let it = 0; it < 4; it++) {
    const nx = fade.slice();
    for (let t = 0; t < T; t++)
      for (let e = 0; e < 3; e++) {
        const a = weld[mine[t * 3 + e]],
          b = weld[mine[t * 3 + ((e + 1) % 3)]];
        if (a >= nH) break;
        if (fade[a] + 0.25 < nx[b]) nx[b] = fade[a] + 0.25;
        if (fade[b] + 0.25 < nx[a]) nx[a] = fade[b] + 0.25;
      }
    fade.set(nx);
  }
  const fs_ = new Float32Array(nS).fill(-1);
  for (let t = 0; t < T * 3; t++) {
    const i = mine[t];
    if (i < nH) fs_[src[i]] = fade[weld[i]];
  }
  for (let t = 0; t < taken.length; t++) if (taken[t] < nH) fs_[src[taken[t]]] = 0;
  for (let t = 0; t < soft.length; t++) if (soft[t] < nH) fs_[src[soft[t]]] = 1;
  for (let t = 0; t < other.length; t++) if (other[t] < nH) fs_[src[other[t]]] = 0;
  const FI = H.index;
  for (let it = 0; it < 12; it++) {
    let left = 0;
    for (let t = 0; t < FI.length; t += 3) {
      const a = src[FI[t]],
        b = src[FI[t + 1]],
        c = src[FI[t + 2]];
      const va = fs_[a],
        vb = fs_[b],
        vc = fs_[c];
      if (va >= 0 && vb >= 0 && vc >= 0) continue;
      let sum = 0,
        cnt = 0;
      if (va >= 0) {
        sum += va;
        cnt++;
      }
      if (vb >= 0) {
        sum += vb;
        cnt++;
      }
      if (vc >= 0) {
        sum += vc;
        cnt++;
      }
      if (!cnt) {
        left++;
        continue;
      }
      const m = sum / cnt;
      if (va < 0) fs_[a] = m;
      if (vb < 0) fs_[b] = m;
      if (vc < 0) fs_[c] = m;
    }
    if (!left) break;
  }
  const masks = new Float32Array(nS * 8);
  for (let s = 0; s < nS; s++) {
    const o = s * 40,
      x = Math.abs(V[o]),
      y = V[o + 1],
      z = V[o + 2];
    const arm = DF ? DF[s * 8 + 6] : V[o + 27],
      leg = DF ? DF[s * 8 + 7] : 0;
    const neck = ss(-7.9, -7.0, z) * ss(-2.4, -3.6, z) * ss(0.9, 0.2, V[o + 24]);
    const fm = Math.max(
      neck,
      V[o + 36] * 1.5,
      0.8 * V[o + 22],
      0.7 * leg * ss(-2.6, -1.6, y) * ss(-0.2, -1.0, y),
      0.6 * arm * ss(4.6, 3.8, x) * ss(2.6, 3.4, x),
    );
    const q = s * 8;
    masks[q] = keep[s] * Math.max(fs_[s], 0);
    masks[q + 1] = sat(sat(Math.max(fm, 0.6 * V[o + 22])) + 0.5 * sat(V[o + 11]));
    masks[q + 2] = DF ? DF[s * 8 + 5] : 0.6;
    masks[q + 3] = room[s];
    masks[q + 4] = arm > 0.5 ? 1 : leg > 0.5 ? 0.5 : 0;
    masks[q + 5] = foldK[s];
    masks[q + 6] = sat(arm);
    masks[q + 7] = sat(leg);
  }
  const PROF = 72,
    prof = new Float32Array(PROF * 4);
  {
    const lo = new Float32Array(PROF).fill(9),
      hi = new Float32Array(PROF).fill(-9),
      wd = new Float32Array(PROF);
    for (let i = 0; i < nS; i++) {
      const o = i * 40,
        ax = Math.abs(V[o]);
      if (ax > 2.6 || (DF ? DF[i * 8 + 6] + DF[i * 8 + 7] > 0.05 : V[o + 27] > 0.05)) continue;
      const k = Math.floor(((V[o + 2] + 11) / 27) * PROF);
      if (k < 0 || k >= PROF) continue;
      if (ax < 0.4) {
        lo[k] = Math.min(lo[k], V[o + 1]);
        hi[k] = Math.max(hi[k], V[o + 1]);
      }
      wd[k] = Math.max(wd[k], ax);
    }
    const fill = (A, bad) => {
      let last = -1;
      for (let k = 0; k < PROF; k++) {
        if (bad(A[k])) continue;
        if (last < 0) A.fill(A[k], 0, k);
        else for (let j = last + 1; j < k; j++) A[j] = A[last] + ((A[k] - A[last]) * (j - last)) / (k - last);
        last = k;
      }
      if (last < 0) A.fill(0);
      else A.fill(A[last], last);
      return A;
    };
    fill(lo, (v) => v > 8);
    fill(hi, (v) => v < -8);
    fill(wd, (v) => v <= 0);
    for (let k = 0; k < PROF; k++) {
      let l = 0,
        h = 0,
        w = 0,
        m = 0;
      for (let d = -2; d <= 2; d++) {
        const q = Math.min(PROF - 1, Math.max(0, k + d)),
          g = 3 - Math.abs(d);
        l += lo[q] * g;
        h += hi[q] * g;
        w += wd[q] * g;
        m += g;
      }
      prof.set([(l + h) / 2 / m, Math.max(0.1, (h - l) / 2 / m), Math.max(0.1, w / m), 0], k * 4);
    }
  }
  const scales = B.scales.slice();
  for (let i = 0; i < scales.length / 20; i++) scales[i * 20 + 18] = DS ? DS[i * 4] : 0;
  const ek = (a, b) => (a < b ? a * n + b : b * n + a);
  const edges = new Map(),
    adj = new Int32Array(T * 3).fill(-1);
  for (let t = 0; t < T; t++)
    for (let e = 0; e < 3; e++) {
      const k = ek(weld[mine[t * 3 + e]], weld[mine[t * 3 + ((e + 1) % 3)]]),
        o = edges.get(k);
      if (o === undefined) edges.set(k, t * 3 + e);
      else if (o >= 0) {
        adj[t * 3 + e] = (o / 3) | 0;
        adj[o] = t;
        edges.set(k, -1);
      }
    }
  const wid = new Int32Array(n).fill(-1),
    seen = new Uint8Array(n);
  let nW = 0;
  const wsrc = [];
  for (let t = 0; t < T * 3; t++) {
    const w = weld[mine[t]];
    if (wid[w] < 0) {
      wid[w] = nW++;
      wsrc.push(w);
    }
  }
  const Dn = new Float32Array(nW * 3),
    EL = new Float32Array(nW),
    EC = new Float32Array(nW);
  for (let t = 0; t < T * 3; t++) {
    const i = mine[t],
      w = wid[weld[i]],
      j = mine[t - (t % 3) + ((t + 1) % 3)],
      w2 = wid[weld[j]];
    if (!seen[i]) {
      seen[i] = 1;
      for (let k = 0; k < 3; k++) Dn[w * 3 + k] += A[i * 20 + 4 + k];
    }
    const l = Math.hypot(A[i * 20] - A[j * 20], A[i * 20 + 1] - A[j * 20 + 1], A[i * 20 + 2] - A[j * 20 + 2]);
    EL[w] += l;
    EC[w]++;
    EL[w2] += l;
    EC[w2]++;
  }
  const norm = (w) => {
    const l = Math.hypot(Dn[w * 3], Dn[w * 3 + 1], Dn[w * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) Dn[w * 3 + k] /= l;
  };
  for (let w = 0; w < nW; w++) {
    norm(w);
    EL[w] /= EC[w] || 1;
  }
  const TW = Int32Array.from(mine, (i) => wid[weld[i]]);
  for (let it = 0; it < 4; it++) {
    const acc = Dn.slice(),
      ea = EL.slice(),
      ec = new Float32Array(nW).fill(1);
    for (let t = 0; t < T; t++)
      for (let e = 0; e < 3; e++) {
        const a = TW[t * 3 + e],
          b = TW[t * 3 + ((e + 1) % 3)];
        ea[a] += EL[b];
        ea[b] += EL[a];
        ec[a]++;
        ec[b]++;
        if (wsrc[a] < nH && it < 3)
          for (let k = 0; k < 3; k++) {
            acc[a * 3 + k] += Dn[b * 3 + k];
            acc[b * 3 + k] += Dn[a * 3 + k];
          }
      }
    Dn.set(acc);
    for (let w = 0; w < nW; w++) {
      norm(w);
      EL[w] = ea[w] / ec[w];
    }
  }
  const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
  const uv16 = (i) => (Math.round(sat(A[i * 20 + 8]) * 65535) | (Math.round(sat(A[i * 20 + 9]) * 65535) << 16)) >>> 0;
  const W = new Uint32Array(nW * 8),
    WF = new Float32Array(W.buffer),
    WB = new Uint8Array(W.buffer),
    look = roomLookup();
  for (let w = 0; w < nW; w++) {
    const i = wsrc[w],
      o = w * 8,
      ker = i >= nH;
    W[o] = i;
    W[o + 1] = (s8(Dn[w * 3]) | (s8(Dn[w * 3 + 1]) << 8) | (s8(Dn[w * 3 + 2]) << 16)) >>> 0;
    W[o + 2] = (Math.round(sat(ker ? 1 : keep[src[i]] * fade[i]) * 65535) | ((ker ? 1 : 0) << 16)) >>> 0;
    W[o + 3] = ker ? 0 : uv16(i);
    WF[o + 4] = EL[w];
    putRoom(look, WB, (o + 5) * 4, A[i * 20], A[i * 20 + 1], A[i * 20 + 2]);
  }
  const TR = new Uint32Array(T * 16);
  for (let t = 0; t < T; t++) {
    const o = t * 16;
    let bits = 0;
    for (let e = 0; e < 3; e++) {
      TR[o + e] = mine[t * 3 + e];
      TR[o + 4 + e] = TW[t * 3 + e];
    }
    if (mine[t * 3] < nH)
      for (let e = 0; e < 3; e++) {
        const a = mine[t * 3 + e],
          b = mine[t * 3 + ((e + 1) % 3)],
          nb = adj[t * 3 + e];
        let ca = a,
          cb = b;
        if (nb >= 0)
          for (let f = 0; f < 3; f++) {
            const x = mine[nb * 3 + f],
              y = mine[nb * 3 + ((f + 1) % 3)];
            if (weld[x] === weld[b] && weld[y] === weld[a] && (x !== b || y !== a)) {
              bits |= 1 << e;
              if (nb < t) {
                ca = y;
                cb = x;
              }
            }
          }
        TR[o + 8 + e * 2] = uv16(ca);
        TR[o + 9 + e * 2] = uv16(cb);
      }
    TR[o + 7] = bits | (mine[t * 3] >= nH ? 8 : 0);
  }
  const groups = new Map();
  for (let t = 0; t < other.length; t += 3) {
    const k = other[t] < nH ? 0 : A[other[t] * 20 + 11];
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(other[t], other[t + 1], other[t + 2]);
  }
  const oth = new Uint32Array(other.length),
    kinds = [];
  let at = 0;
  for (const [k, g] of groups) {
    oth.set(g, at);
    kinds.push([k, at, g.length]);
    at += g.length;
  }
  return {
    masks,
    scales,
    prof,
    W,
    TR,
    nW,
    nT: T,
    other: oth,
    kinds,
    taken: Uint32Array.from(taken),
    ms: performance.now() - t0,
  };
}

export function prepPack(KS, M, pk) {
  const I = pk.ibData,
    tk = new Uint32Array(pk.parts.reduce((a, p) => a + p.rc.n, 0));
  let o = 0;
  for (const p of pk.parts) {
    tk.set(I.subarray(p.rc.first, p.rc.first + p.rc.n), o);
    o += p.rc.n;
  }
  const th = pk.parts.find((p) => p.name === 'throat');
  return prepBody(
    KS,
    M,
    I.subarray(pk.R0.first, pk.R0.first + pk.R0.n),
    tk,
    th ? I.subarray(th.rc.first, th.rc.first + th.rc.n) : [],
  );
}
