//
//
//

import { rand } from './rutil.js';
import { sortByHeight } from './grid.js';

const DI = [1, -1, 0, 0, 1, -1, 1, -1],
  DJ = [0, 0, 1, -1, 1, 1, -1, -1];

export function makeNet(n, cell, seed, jitter = 0.3) {
  const N = n * n,
    R = rand(seed);
  const off = Int32Array.from(DI, (d, q) => d + DJ[q] * n);
  const px = new Float32Array(N),
    pz = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    px[k] = (R() * 2 - 1) * jitter;
    pz[k] = (R() * 2 - 1) * jitter;
  }
  const inv = new Float32Array(N * 8);
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      for (let q = 0; q < 8; q++) {
        const m = k + off[q],
          dx = DI[q] + px[m] - px[k],
          dz = DJ[q] + pz[m] - pz[k];
        inv[k * 8 + q] = 1 / (Math.sqrt(dx * dx + dz * dz) * cell);
      }
    }
  return {
    n,
    N,
    cell,
    off,
    inv,
    rec: new Int32Array(N),
    rinv: new Float32Array(N),
    order: new Int32Array(N),
    fill: new Float32Array(N),
    A: new Float32Array(N),
    cnt: new Int32Array(N + 1),
    don: new Int32Array(N),
    seen: new Uint8Array(N),
  };
}

//
//
export function route(net, h, fixed, B = 4096) {
  const { n, N, off, inv, rec, rinv, order, fill, seen } = net;
  let lo = Infinity,
    hi = -Infinity;
  for (let k = 0; k < N; k++) {
    const v = h[k];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const sc = (B - 1) / Math.max(1e-3, hi - lo);
  const head = net.head && net.head.length === B ? net.head : (net.head = new Int32Array(B));
  const next = net.next || (net.next = new Int32Array(N));
  const tail = net.tail && net.tail.length === B ? net.tail : (net.tail = new Int32Array(B));
  head.fill(-1);
  seen.fill(0);
  let cur = B;
  for (let k = 0; k < N; k++)
    if (fixed[k]) {
      seen[k] = 1;
      fill[k] = h[k];
      rec[k] = k;
      rinv[k] = 0;
      const b = ((h[k] - lo) * sc) | 0;
      next[k] = -1;
      if (head[b] < 0) head[b] = k;
      else next[tail[b]] = k;
      tail[b] = k;
      if (b < cur) cur = b;
    }
  let o = 0;
  while (cur < B) {
    const k = head[cur];
    if (k < 0) {
      cur++;
      continue;
    }
    head[cur] = next[k];
    order[o++] = k;
    const i = k % n,
      j = (k - i) / n,
      fk = fill[k];
    const edge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
    for (let q = 0; q < 8; q++) {
      if (edge) {
        const a = i + DI[q],
          b = j + DJ[q];
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
      }
      const m = k + off[q];
      if (seen[m]) continue;
      seen[m] = 1;
      const hm = h[m];
      const f = hm > fk ? hm : fk;
      fill[m] = f;
      rec[m] = k;
      let b = ((f - lo) * sc) | 0;
      if (b < cur) b = cur;
      next[m] = -1;
      if (head[b] < 0) head[b] = m;
      else next[tail[b]] = m;
      tail[b] = m;
    }
  }
  //
  const eps = 1e-4;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (fixed[k]) continue;
      const hk = h[k];
      let best = 0,
        bq = -1;
      const base = k * 8;
      for (let q = 0; q < 8; q++) {
        const s = (hk - h[k + off[q]]) * inv[base + q];
        if (s > best) {
          best = s;
          bq = q;
        }
      }
      if (bq >= 0 && fill[k] <= hk + eps && h[k + off[bq]] >= fill[k + off[bq]] - eps) {
        rec[k] = k + off[bq];
        rinv[k] = inv[base + bq];
      } else {
        const r = rec[k];
        let v = 1 / net.cell;
        for (let q = 0; q < 8; q++)
          if (k + off[q] === r) {
            v = inv[base + q];
            break;
          }
        rinv[k] = v;
      }
    }
  for (let k = 0; k < N; k++)
    if (!fixed[k]) {
      const i = k % n,
        j = (k - i) / n;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) rinv[k] = 1 / net.cell;
    }
  reorder(net);
}

//
export function reorder(net) {
  const { N, rec, order, cnt, don } = net;
  cnt.fill(0);
  for (let k = 0; k < N; k++) if (rec[k] !== k) cnt[rec[k] + 1]++;
  for (let k = 0; k < N; k++) cnt[k + 1] += cnt[k];
  const pos = net.pos || (net.pos = new Int32Array(N));
  pos.set(cnt.subarray(0, N));
  for (let k = 0; k < N; k++) if (rec[k] !== k) don[pos[rec[k]]++] = k;
  let o = 0;
  for (let k = 0; k < N; k++)
    if (rec[k] === k && cnt[k + 1] > cnt[k]) {
      let s = o;
      order[o++] = k;
      while (s < o) {
        const c = order[s++];
        for (let d = cnt[c]; d < cnt[c + 1]; d++) order[o++] = don[d];
      }
    }
  net.cnt0 = o; //
}

export function accumulate(net) {
  const { rec, order, A, cell } = net;
  A.fill(cell * cell);
  for (let s = net.cnt0 - 1; s >= 0; s--) {
    const k = order[s],
      r = rec[k];
    if (r !== k) A[r] += A[k];
  }
}

//
//
export function step(net, h, K, U, Smax, dt, ice = null) {
  const { cnt0: N, rec, rinv, order, A } = net;
  for (let s = 0; s < N; s++) {
    const k = order[s],
      r = rec[k];
    if (r === k) continue;
    const hr = h[r],
      iv = rinv[k];
    let a = Math.sqrt(A[k]) * K[k];
    if (ice) {
      const ai = ice.A[k];
      if (ai > 0) a = Math.max(a, Math.sqrt(ai) * ice.K[k]);
    }
    const F = a * iv * dt;
    const h0 = h[k] + U[k];
    if (h0 <= hr) {
      h[k] = h0;
      continue;
    }
    let hn = (h0 + F * hr) / (1 + F);
    const lim = hr + Smax[k] / iv;
    if (hn > lim) hn = lim;
    h[k] = hn;
  }
}

//
export function iceFlux(net, h, ice) {
  const { N, rec, order, cell } = net,
    Ai = ice.A,
    ca = cell * cell,
    inv = 1 / (ice.full - ice.ela);
  for (let k = 0; k < N; k++) {
    let p = (h[k] - ice.ela - (ice.off ? ice.off[k] : 0)) * inv;
    if (p > 1) p = 1;
    Ai[k] = p * ca;
  }
  for (let s = net.cnt0 - 1; s >= 0; s--) {
    const k = order[s],
      r = rec[k];
    if (Ai[k] < 0) Ai[k] = 0;
    else if (r !== k) Ai[r] += Ai[k];
  }
}

//
export function flowMFD(h, n, cell, order, p4 = true, src = null) {
  const N = n * n,
    A = src ? Float32Array.from(src) : new Float32Array(N).fill(cell * cell),
    sh = 31 - Math.clz32(n);
  const D = p4 ? 0.25 : 0.5;
  for (let s = N - 1; s >= 0; s--) {
    const k = order[s],
      i = k & (n - 1),
      j = k >> sh;
    if (i === 0 || j === 0 || i === n - 1 || j === n - 1) continue;
    const hk = h[k];
    let w0 = hk - h[k + 1];
    w0 = w0 > 0 ? w0 * w0 : 0;
    if (p4) w0 *= w0;
    let w1 = hk - h[k + -1];
    w1 = w1 > 0 ? w1 * w1 : 0;
    if (p4) w1 *= w1;
    let w2 = hk - h[k + n];
    w2 = w2 > 0 ? w2 * w2 : 0;
    if (p4) w2 *= w2;
    let w3 = hk - h[k + -n];
    w3 = w3 > 0 ? w3 * w3 : 0;
    if (p4) w3 *= w3;
    let w4 = hk - h[k + n + 1];
    w4 = w4 > 0 ? w4 * w4 : 0;
    if (p4) w4 *= w4;
    w4 *= D;
    let w5 = hk - h[k + n - 1];
    w5 = w5 > 0 ? w5 * w5 : 0;
    if (p4) w5 *= w5;
    w5 *= D;
    let w6 = hk - h[k + 1 - n];
    w6 = w6 > 0 ? w6 * w6 : 0;
    if (p4) w6 *= w6;
    w6 *= D;
    let w7 = hk - h[k + -n - 1];
    w7 = w7 > 0 ? w7 * w7 : 0;
    if (p4) w7 *= w7;
    w7 *= D;
    const tot = w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7;
    if (tot <= 0) continue;
    const a = A[k] / tot;
    if (w0 > 0) A[k + 1] += a * w0;
    if (w1 > 0) A[k + -1] += a * w1;
    if (w2 > 0) A[k + n] += a * w2;
    if (w3 > 0) A[k + -n] += a * w3;
    if (w4 > 0) A[k + n + 1] += a * w4;
    if (w5 > 0) A[k + n - 1] += a * w5;
    if (w6 > 0) A[k + 1 - n] += a * w6;
    if (w7 > 0) A[k + -n - 1] += a * w7;
  }
  return A;
}

export { DI, DJ };

//
export function routeFast(net, h, fixed) {
  const { n, N, off, inv, rec, rinv } = net;
  const o0 = off[0],
    o1 = off[1],
    o2 = off[2],
    o3 = off[3],
    o4 = off[4],
    o5 = off[5],
    o6 = off[6],
    o7 = off[7];
  let pits = 0;
  for (let i = 0; i < n; i++) {
    rec[i] = i;
    rec[N - 1 - i] = N - 1 - i;
    rec[i * n] = i * n;
    rec[i * n + n - 1] = i * n + n - 1;
  }
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (fixed[k]) {
        rec[k] = k;
        continue;
      }
      const hk = h[k],
        base = k * 8;
      let best = 0,
        bq = -1;
      let s;
      s = (hk - h[k + o0]) * inv[base + 0];
      if (s > best) {
        best = s;
        bq = 0;
      }
      s = (hk - h[k + o1]) * inv[base + 1];
      if (s > best) {
        best = s;
        bq = 1;
      }
      s = (hk - h[k + o2]) * inv[base + 2];
      if (s > best) {
        best = s;
        bq = 2;
      }
      s = (hk - h[k + o3]) * inv[base + 3];
      if (s > best) {
        best = s;
        bq = 3;
      }
      s = (hk - h[k + o4]) * inv[base + 4];
      if (s > best) {
        best = s;
        bq = 4;
      }
      s = (hk - h[k + o5]) * inv[base + 5];
      if (s > best) {
        best = s;
        bq = 5;
      }
      s = (hk - h[k + o6]) * inv[base + 6];
      if (s > best) {
        best = s;
        bq = 6;
      }
      s = (hk - h[k + o7]) * inv[base + 7];
      if (s > best) {
        best = s;
        bq = 7;
      }
      if (bq < 0) {
        rec[k] = k;
        pits++;
      } else {
        rec[k] = k + off[bq];
        rinv[k] = inv[base + bq];
      }
    }
  reorder(net);
  return pits;
}

//
//
export function incise(h, n, cell, iters, amt, hard, amax = 400, seed = 1, mask = null) {
  const N = n * n,
    sh = 31 - Math.clz32(n),
    off = Int32Array.from(DI, (d, q) => d + DJ[q] * n);
  const A = new Float32Array(N),
    rec = new Int32Array(N),
    sc = new Float32Array(N);
  const jit = new Float32Array(N);
  let rs = (seed * 2654435761) | 1;
  for (let k = 0; k < N; k++) {
    rs ^= rs << 13;
    rs ^= rs >>> 17;
    rs ^= rs << 5;
    jit[k] = 0.65 + 0.7 * ((rs >>> 8) / 16777216);
  }
  const lut = new Float32Array(amax + 1),
    act = new Int32Array(N);
  let na = 0;
  for (let a = 0; a <= amax; a++) lut[a] = amt * Math.pow(a, 0.6);
  const Kf = new Float32Array(N);
  for (let k = 0; k < N; k++) Kf[k] = (1 - 0.8 * hard[k]) * (mask ? mask[k] : 1);
  const o0 = off[0],
    o1 = off[1],
    o2 = off[2],
    o3 = off[3],
    o4 = off[4],
    o5 = off[5],
    o6 = off[6],
    o7 = off[7];
  let order;
  for (let it = 0; it < iters; it++) {
    if (it % 2 === 0) {
      order = sortByHeight(h);
      A.fill(1);
      na = 0;
      for (let s = N - 1; s >= 0; s--) {
        const k = order[s];
        if (Kf[k] <= 0) continue;
        const i = k & (n - 1),
          j = k >> sh;
        if (i === 0 || j === 0 || i === n - 1 || j === n - 1) continue;
        const hk = h[k];
        let b1 = 0,
          m1 = -1,
          b2 = 0,
          m2 = -1,
          f1 = 1,
          m,
          d;
        m = k + o0;
        d = (hk - h[m]) * jit[m];
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 1;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o1;
        d = (hk - h[m]) * jit[m];
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 1;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o2;
        d = (hk - h[m]) * jit[m];
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 1;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o3;
        d = (hk - h[m]) * jit[m];
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 1;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o4;
        d = (hk - h[m]) * jit[m] * 0.7071;
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 0.7071;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o5;
        d = (hk - h[m]) * jit[m] * 0.7071;
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 0.7071;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o6;
        d = (hk - h[m]) * jit[m] * 0.7071;
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 0.7071;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        m = k + o7;
        d = (hk - h[m]) * jit[m] * 0.7071;
        if (d > b1) {
          b2 = b1;
          m2 = m1;
          b1 = d;
          m1 = m;
          f1 = 0.7071;
        } else if (d > b2) {
          b2 = d;
          m2 = m;
        }
        if (m1 < 0) continue;
        rec[k] = m1;
        sc[k] = f1 * Kf[k];
        act[na++] = k;
        const w1 = b1 * b1 * b1,
          w2 = b2 * b2 * b2,
          a = A[k] / (w1 + w2);
        A[m1] += a * w1;
        if (m2 >= 0) A[m2] += a * w2;
      }
    }
    for (let s = na - 1; s >= 0; s--) {
      const k = act[s],
        m = rec[k];
      const hr = h[m],
        hk = h[k];
      if (hr >= hk) continue;
      const a = A[k] < amax ? A[k] | 0 : amax;
      const F = lut[a] * sc[k];
      h[k] = (hk + F * hr) / (1 + F);
    }
  }
  return { A, order };
}

//
export function refine(h, n, cell, seed, iters, stiff, Smax, dt, up) {
  const net = makeNet(n, cell, seed, 0.3),
    N = n * n,
    fixed = new Uint8Array(N),
    K = new Float32Array(N),
    U = new Float32Array(N).fill(up);
  for (let k = 0; k < N; k++) K[k] = 1 / stiff[k];
  for (let it = 0; it < iters; it++) {
    if (it % 2 === 0) {
      routeFast(net, h, fixed);
      accumulate(net);
    }
    const { rec, rinv, order, A, cnt0 } = net;
    for (let s = 0; s < cnt0; s++) {
      const k = order[s],
        r = rec[k];
      if (r === k) continue;
      const hr = h[r],
        iv = rinv[k],
        F = Math.sqrt(Math.min(A[k], 4e5)) * K[k] * iv * dt;
      let hn = (h[k] + U[k] + F * hr) / (1 + F);
      const lim = hr + Smax[k] / iv;
      if (hn > lim) hn = lim + (hn - lim) * 0.5;
      h[k] = hn;
    }
  }
  return net;
}

//
//
export function carve(h, n, cell, seed, iters, amt, a0, stiff, Smax, net = makeNet(n, cell, seed, 0.35)) {
  const N = n * n,
    fixed = new Uint8Array(N);
  const { rec, rinv, order, A } = net,
    ca = cell * cell;
  for (let it = 0; it < iters; it++) {
    if (it % 2 === 0) {
      routeFast(net, h, fixed);
      accumulate(net);
    }
    for (let s = 0; s < net.cnt0; s++) {
      const k = order[s],
        r = rec[k];
      if (r === k || stiff[k] <= 0) continue;
      const hr = h[r],
        iv = rinv[k],
        a = A[k] / ca - a0;
      const F = a > 0 ? amt * stiff[k] * Math.sqrt(a < 3000 ? a : 3000) : 0;
      let hn = (h[k] + F * hr) / (1 + F);
      const lim = hr + Smax[k] / iv;
      if (hn > lim) hn = lim + (hn - lim) * 0.6;
      h[k] = hn;
    }
  }
}

//
//
export function dissect(h, n, cell, net, iters, K, Smax, w, up) {
  const N = n * n,
    fixed = new Uint8Array(N),
    { rec, rinv, order, A } = net,
    ca = 1 / (cell * cell);
  for (let k = 0; k < N; k++) fixed[k] = w[k] > 0 ? 0 : 1;
  for (let it = 0; it < iters; it++) {
    if (it % 2 === 0) {
      routeFast(net, h, fixed);
      accumulate(net);
    }
    for (let s = 0; s < net.cnt0; s++) {
      const k = order[s],
        r = rec[k];
      if (r === k) continue;
      const hr = h[r],
        iv = rinv[k],
        a = A[k] * ca;
      const F = K[k] * Math.sqrt(a < 600 ? a : 600) * iv * cell;
      let hn = (h[k] + up * w[k] + F * hr) / (1 + F);
      const lim = hr + Smax[k] / iv;
      if (hn > lim) hn = lim + (hn - lim) * (1 - 0.7 * w[k]);
      h[k] = hn;
    }
  }
}
