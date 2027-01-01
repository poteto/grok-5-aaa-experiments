import { clamp, mix, ss, sat, smax, rng, fbm, blur } from './util.js';
import { readFeet, measure } from './feet.js';

const H16 = (w) => ((w << 16) >> 16) / 20000,
  UC = (w) => ((w >>> 16) & 255) / 255,
  UL = (w) => (w >>> 24) / 255;
const pack = (h, c, l) =>
  ((Math.round(clamp(h, -1.5, 1.5) * 20000) & 0xffff) |
    (Math.round(sat(c) * 255) << 16) |
    (Math.round(sat(l) * 255) << 24)) >>>
  0;

export const REF = [
  [0.35, 0.309],
  [0.85, 0.317],
  [1.65, 0.342],
  [3.05, 0.34],
];

export const LIMIT = [0.4, 0.41, 0.44, 0.44];
export const DEF = {
  size: 1.25,
  depth: 1.0,
  rim: 0.6,
  rimMax: 0.028,
  slump: 1.0,
  seat: 0.012,
  sink: 1.0,
  collar: 0.022,
  reach: 0.46,
  gouge: 1.0,
  step: 0.1,
  maxGrow: 0.9,
  minGrow: -0.3,
  band: 0.07,
  hold: 0.075,
  grain: 1.0,
  lip: 1.0,
  face: 1.0,
};
export const SIDE = [0.8, -0.6];

export function events(fox, PW) {
  const I = fox?.impact,
    ev = fox?.contactEvents || [];
  const t = I?.t ?? PW.impact,
    x = I?.position?.[0] ?? PW.land[0],
    z = I?.position?.[2] ?? PW.land[2];
  let dx = I?.velocity?.[0] ?? PW.leapDir[0],
    dz = I?.velocity?.[2] ?? PW.leapDir[2];
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const nose = ev.find((e) => e.kind === 'nose' && Math.abs(e.t0 - t) < 0.5);
  const clear = nose ? clamp(nose.t1, t + 0.5, t + 3) : PW.clear;
  const hind = ev
    .filter((e) => e.kind === 'paw' && /^H/.test(e.leg || '') && e.t1 < t && e.t1 > t - 1.5)
    .sort((a, b) => b.t1 - a.t1);
  const feet = [],
    seen = new Set();
  for (const e of hind)
    if (!seen.has(e.leg)) {
      seen.add(e.leg);
      feet.push(e);
    }
  let launch = null;
  if (feet.length) {
    const tl = Math.max(...feet.map((e) => e.t1));
    launch = {
      x: feet.reduce((s, e) => s + e.x, 0) / feet.length,
      z: feet.reduce((s, e) => s + e.z, 0) / feet.length,
      t: tl - 0.1,
      dir: [dx, dz],
      feet: feet.map((e) => [e.x, e.z]),
    };
  }
  return { t, x, z, dir: [dx, dz], clear, leave: PW.leave ?? clear + 2, launch };
}

class Win {
  constructor(B, cx, cz, R) {
    this.B = B;
    this.cs = B.cell;
    this.n = Math.ceil((2 * R) / B.cell);
    this.i0 = Math.floor((cx - R - B.x0) / B.cell);
    this.j0 = Math.floor((cz - R - B.z0) / B.cell);
    this.x0 = B.x0 + (this.i0 + 0.5) * this.cs;
    this.z0 = B.z0 + (this.j0 + 0.5) * this.cs;
  }
  F(v = 0) {
    return new Float32Array(this.n * this.n).fill(v);
  }
  x(i) {
    return this.x0 + i * this.cs;
  }
  z(j) {
    return this.z0 + j * this.cs;
  }
  read(t, H, C, L) {
    const B = this.B,
      n = this.n,
      D = B.data;
    H.fill(0);
    if (C) C.fill(0);
    if (L) L.fill(0);
    for (let tj = Math.max(0, this.j0 >> 5); tj <= Math.min(B.tnz - 1, (this.j0 + n - 1) >> 5); tj++)
      for (let ti = Math.max(0, this.i0 >> 5); ti <= Math.min(B.tnx - 1, (this.i0 + n - 1) >> 5); ti++) {
        const s = B.seek(tj * B.tnx + ti, t);
        if (!s) continue;
        const a = s[0] * 1024,
          b = s[1] * 1024,
          f = s[2];
        const ja = Math.max(tj * 32, this.j0),
          jb = Math.min(tj * 32 + 32, this.j0 + n),
          ia = Math.max(ti * 32, this.i0),
          ib = Math.min(ti * 32 + 32, this.i0 + n);
        for (let j = ja; j < jb; j++)
          for (let i = ia; i < ib; i++) {
            const o = (j & 31) * 32 + (i & 31),
              u = D[a + o],
              w = D[b + o],
              k = (j - this.j0) * n + i - this.i0;
            H[k] = H16(u) + (H16(w) - H16(u)) * f;
            if (C) {
              C[k] = UC(u) + (UC(w) - UC(u)) * f;
              L[k] = UL(u) + (UL(w) - UL(u)) * f;
            }
          }
      }
    return H;
  }
  keys(t0, t1) {
    const B = this.B,
      S = new Set();
    for (let tj = Math.max(0, this.j0 >> 5); tj <= Math.min(B.tnz - 1, (this.j0 + this.n - 1) >> 5); tj++)
      for (let ti = Math.max(0, this.i0 >> 5); ti <= Math.min(B.tnx - 1, (this.i0 + this.n - 1) >> 5); ti++) {
        const ti2 = tj * B.tnx + ti;
        for (let q = B.tileOff[ti2]; q < B.tileOff[ti2 + 1]; q++) {
          const t = B.keyT[q];
          if (t > t0 && t < t1) S.add(t);
        }
      }
    return [...S].sort((a, b) => a - b);
  }
}

function measurer(B, E, W) {
  const s = 0.01,
    N = 240,
    x0 = E.x - 1.2033,
    z0 = E.z - 1.202,
    A = new Float32Array(N * N),
    map = new Int32Array(N * N),
    inR = new Uint8Array(N * N),
    seen = new Uint8Array(N * N),
    st = new Int32Array(N * N);
  const seeds = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = x0 + (i + 0.5) * s,
        z = z0 + (j + 0.5) * s,
        k = j * N + i,
        d = Math.hypot(x - E.x, z - E.z);
      const ci = Math.floor((x - B.x0) / B.cell) - W.i0,
        cj = Math.floor((z - B.z0) / B.cell) - W.j0;
      map[k] = ci >= 0 && cj >= 0 && ci < W.n && cj < W.n ? cj * W.n + ci : -1;
      inR[k] = d < 1.1 ? (d < 0.2 ? 2 : 1) : 0;
      if (d <= 0.2) seeds.push(k);
    }
  let at = null;
  return (t, H, thr = -0.05) => {
    if (at !== t) {
      at = t;
      for (let k = 0; k < N * N; k++)
        if (map[k] < 0 && inR[k]) A[k] = B.offset(x0 + ((k % N) + 0.5) * s, z0 + (((k / N) | 0) + 0.5) * s, t);
    }
    for (let k = 0; k < N * N; k++) if (map[k] >= 0) A[k] = H[map[k]];
    seen.fill(0);
    let best = 0,
      bn = 0;
    for (const k0 of seeds) {
      if (seen[k0] || A[k0] >= thr) continue;
      let sp = 0,
        n = 0,
        near = 0;
      st[sp++] = k0;
      seen[k0] = 1;
      while (sp) {
        const k = st[--sp];
        n++;
        if (inR[k] === 2) near++;
        for (let q = 0; q < 4; q++) {
          const m = q === 0 ? k + 1 : q === 1 ? k - 1 : q === 2 ? k + N : k - N;
          if (m < 0 || m >= N * N || seen[m] || !inR[m] || A[m] >= thr) continue;
          seen[m] = 1;
          st[sp++] = m;
        }
      }
      if (near > bn) {
        bn = near;
        best = n;
      }
    }
    return 2 * Math.sqrt((best * s * s) / Math.PI);
  };
}

function write(B, jobs, makeCache) {
  const { nx, tnx, tnz } = B,
    NT = tnx * tnz,
    n0 = B.data.length / 1024;
  const per = new Map();
  for (const J of jobs) {
    const W = J.W,
      n = W.n,
      H = W.F(),
      C = W.F(),
      L = W.F();
    const tiles = [];
    for (let tj = Math.max(0, W.j0 >> 5); tj <= Math.min(tnz - 1, (W.j0 + n - 1) >> 5); tj++)
      for (let ti = Math.max(0, W.i0 >> 5); ti <= Math.min(tnx - 1, (W.i0 + n - 1) >> 5); ti++) {
        const ti2 = tj * tnx + ti;
        if (!per.has(ti2)) {
          const o = { ti: ti * 32, tj: tj * 32, T: [], S: [], W };
          o.exact = J.exact;
          per.set(ti2, o);
          tiles.push(o);
        }
      }
    for (const t of J.T) {
      W.read(t, H, C, L);
      J.frame(t, H, C, L);
      for (const o of tiles) {
        const S = new Uint32Array(1024),
          sk = B.seek((o.tj >> 5) * tnx + (o.ti >> 5), t);
        for (let q = 0; q < 1024; q++) {
          const i = o.ti + (q & 31) - W.i0,
            j = o.tj + (q >> 5) - W.j0;
          if (i >= 0 && j >= 0 && i < n && j < n) {
            const k = j * n + i;
            S[q] = pack(H[k], C[k], L[k]);
          } else if (sk) {
            const u = B.data[sk[0] * 1024 + q],
              w = B.data[sk[1] * 1024 + q],
              f = sk[2];
            S[q] = u === w ? u : pack(mix(H16(u), H16(w), f), mix(UC(u), UC(w), f), mix(UL(u), UL(w), f));
          }
        }
        o.T.push(t);
        o.S.push(S);
      }
    }
  }
  const out = [],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [];
  const final = B.final ? B.final.slice() : new Float32Array(B.nx * B.nz);
  let tiles = 0;
  for (let ti = 0; ti < NT; ti++) {
    tileOff[ti] = KT.length;
    const b0 = B.tileOff[ti],
      b1 = B.tileOff[ti + 1],
      o = per.get(ti);
    let changed = false;
    if (o)
      for (let f = 0; f < o.T.length && !changed; f++) {
        const sk = B.seek(ti, o.T[f]),
          S = o.S[f];
        for (let q = 0; q < 1024; q += 3) {
          const h = sk ? mix(H16(B.data[sk[0] * 1024 + q]), H16(B.data[sk[1] * 1024 + q]), sk[2]) : 0;
          if (Math.abs(h - H16(S[q])) > 5e-4) {
            changed = true;
            break;
          }
        }
      }
    if (!changed) {
      for (let q = b0; q < b1; q++) {
        KT.push(B.keyT[q]);
        KI.push(B.keyI[q]);
      }
      continue;
    }
    tiles++;
    for (let q = b0; q < b1; q++)
      if (B.keyT[q] < o.T[0] - 0.01) {
        KT.push(B.keyT[q]);
        KI.push(B.keyI[q]);
      }
    let prev = null,
      held = null;
    const flush = () => {
      if (held !== null) {
        KT.push(held);
        KI.push(KI[KI.length - 1]);
        held = null;
      }
    };
    o.T.forEach((t, f) => {
      const S = o.S[f];
      if (prev && !o.exact?.has(t)) {
        let same = true;
        for (let q = 0; q < 1024; q++) {
          const u = S[q],
            v = prev[q];
          if (
            u !== v &&
            (Math.abs(((u << 16) >> 16) - ((v << 16) >> 16)) > 6 ||
              Math.abs((u >>> 24) - (v >>> 24)) > 6 ||
              Math.abs(((u >>> 16) & 255) - ((v >>> 16) & 255)) > 6)
          ) {
            same = false;
            break;
          }
        }
        if (same) {
          held = t;
          return;
        }
      }
      flush();
      KT.push(t);
      KI.push(n0 + out.length);
      out.push(S);
      prev = S;
    });
    for (let q = 0; q < 1024; q++) final[(o.tj + (q >> 5)) * nx + o.ti + (q & 31)] = H16(prev[q]);
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array((n0 + out.length) * 1024);
  data.set(B.data);
  out.forEach((s, i) => data.set(s, (n0 + i) * 1024));
  return {
    cache: makeCache({
      ...B,
      tileOff,
      keyT: Float32Array.from(KT.length ? KT : [0]),
      keyI: Uint32Array.from(KI.length ? KI : [0]),
      data,
      final,
    }),
    tiles,
    snaps: out.length,
  };
}

function camAt(W, t) {
  const S = W?.film?.shots;
  if (!S?.length) return null;
  const s = S.find((q) => t >= q.t0 && t < q.t1);
  if (!s) return null;
  try {
    const c = s.at ? s.at(clamp(t, s.t0, s.t1)) : s.cam;
    return c?.position ? c.position : null;
  } catch {
    return null;
  }
}
const toward = (p, x, z, d) => {
  if (!p) return d;
  const dx = p[0] - x,
    dz = p[2] - z,
    l = Math.hypot(dx, dz);
  return l > 0.1 ? [dx / l, dz / l] : d;
};

function away(M, n, cs) {
  const D = new Float32Array(n * n),
    c2 = cs * 1.4142;
  for (let k = 0; k < n * n; k++) D[k] = M[k] ? 0 : 9;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let d = D[k];
      if (i > 0) d = Math.min(d, D[k - 1] + cs);
      if (j > 0) {
        d = Math.min(d, D[k - n] + cs);
        if (i > 0) d = Math.min(d, D[k - n - 1] + c2);
        if (i < n - 1) d = Math.min(d, D[k - n + 1] + c2);
      }
      D[k] = d;
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      let d = D[k];
      if (i < n - 1) d = Math.min(d, D[k + 1] + cs);
      if (j < n - 1) {
        d = Math.min(d, D[k + n] + cs);
        if (i < n - 1) d = Math.min(d, D[k + n + 1] + c2);
        if (i > 0) d = Math.min(d, D[k + n - 1] + c2);
      }
      D[k] = d;
    }
  return D;
}

function parting(W, U, early, cx, cz, area, prints, NZ) {
  const n = W.n,
    N = n * n,
    cs = W.cs,
    cost = new Float32Array(N).fill(1e9),
    core = new Uint8Array(N),
    pen = new Float32Array(N);
  const S = U.slice();
  blur(S, n, n, 2);
  for (const p of prints) {
    const ca = Math.cos(p.a || 0),
      sa = Math.sin(p.a || 0),
      f = (p.l || 0.1) + 0.02,
      b = (p.tail || p.l || 0.15) + 0.02,
      w = (p.w || 0.07) + 0.02;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const ex = W.x(i) - p.x,
          ez = W.z(j) - p.z;
        if (Math.abs(ex) > 0.5 || Math.abs(ez) > 0.5) continue;
        const u = ex * ca + ez * sa,
          v = -ex * sa + ez * ca,
          q = Math.hypot(u / (u > 0 ? f : b), v / w);
        if (q < 1.2) pen[j * n + i] = Math.max(pen[j * n + i], 1 - ss(0.7, 1.2, q));
      }
  }
  const hk = [],
    hc = [];
  const push = (key, c) => {
    let i = hk.length;
    hk.push(key);
    hc.push(c);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= key) break;
      hk[i] = hk[p];
      hc[i] = hc[p];
      i = p;
    }
    hk[i] = key;
    hc[i] = c;
  };
  const pop = () => {
    const top = hc[0],
      key = hk.pop(),
      c = hc.pop(),
      L = hk.length;
    if (L) {
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= L) break;
        if (m + 1 < L && hk[m + 1] < hk[m]) m++;
        if (hk[m] >= key) break;
        hk[i] = hk[m];
        hc[i] = hc[m];
        i = m;
      }
      hk[i] = key;
      hc[i] = c;
    }
    return top;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        r = Math.hypot(W.x(i) - cx, W.z(j) - cz);
      if (U[k] < -0.05 && (r < 0.06 || (early[k] < -0.08 && r < 0.2))) {
        cost[k] = r * 0.3;
        push(cost[k], k);
      }
    }
  const cap = area / (cs * cs);
  let got = 0;
  while (hk.length && got < cap) {
    const k = pop();
    if (core[k]) continue;
    core[k] = 1;
    if (U[k] < -0.05) got++;
    const i = k % n,
      j = (k / n) | 0;
    for (let q = 0; q < 4; q++) {
      const a = i + (q === 0 ? 1 : q === 1 ? -1 : 0),
        b = j + (q === 2 ? 1 : q === 3 ? -1 : 0);
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const m = b * n + a;
      if (core[m] || U[m] > -0.04) continue;
      const r = Math.hypot(W.x(a) - cx, W.z(b) - cz),
        sh = 1 - ss(0.06, 0.15, -S[m]);
      const c = cost[k] + cs * (1 + 4 * sh * sh + 6 * pen[m] + 8 * ss(0.2, 0.34, r));
      if (c < cost[m]) {
        cost[m] = c;
        push(c, m);
      }
    }
  }
  const F = Float32Array.from(core);
  blur(F, n, n, 3);
  blur(F, n, n, 2);
  const M = new Uint8Array(N);
  for (let k = 0; k < N; k++) M[k] = (core[k] && F[k] > 0.5) || F[k] > 0.65 ? 1 : 0;
  const D = away(M, n, cs),
    sill = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const d = D[k];
    const e = d - 0.04 - 0.008 * NZ[k];
    sill[k] = d <= 0 ? -9 : d < 0.012 ? mix(-0.075, -0.036, d / 0.012) : -0.036 - 1.5 * Math.max(0, e);
  }
  return { sill, core: M, D };
}

export function build(B0, ctx, PW, params = {}) {
  let r = build1(B0, ctx, PW, params);
  for (
    let i = 1;
    i <= 2 &&
    r.cache.stats.pwwild.tiles &&
    r.cache.stats.pwwild.found &&
    (params.size ?? 1) > 0 &&
    r.cache.stats.pwwild.widths.some((w, q) => w > LIMIT[q] - 0.002);
    i++
  )
    r = build1(B0, ctx, PW, { ...params, trim: 0.012 * i });
  return r;
}
function build1(B0, ctx, PW, params) {
  const B = ctx.makeCache({ ...B0 });
  const K = { ...DEF, ...params },
    T0 = performance.now();
  const E = events(ctx.fox, PW),
    seed = ctx.seed || 1,
    R = rng(seed * 13 + 7);
  let feet = null;
  try {
    feet = readFeet(ctx, E.t - 0.1, Math.min(ctx.t1 || 20, E.leave + 1.5), E.clear);
  } catch (e) {
    console.warn('pwwild: feet unread', e?.message || e);
  }
  const dist = (x, z) => Math.hypot(x - E.x, z - E.z);
  const steps = feet ? feet.steps : [];
  const stood = steps.filter((s) => s.t0 < E.clear + 1.2 && s.t1 > E.clear - 0.1 && dist(s.x, s.z) < 0.9);
  const long = stood.filter((s) => s.t1 > E.clear + 0.8);
  const tHold = Math.max(
    E.t + 3.1,
    Math.min(E.leave, long.length ? Math.min(...long.map((s) => s.t1)) : E.leave) - 0.02,
  );
  const view = toward(camAt(ctx.W, Math.min(E.clear + 1.0, E.leave - 0.1)), E.x, E.z, [-0.19, 0.98]);
  let span = K.reach + 0.06;
  if (K.sink > 0)
    for (const s of long)
      span = Math.max(span, Math.min(0.85, Math.max(Math.abs(s.x - E.x), Math.abs(s.z - E.z)) + 0.24));
  const REACH = K.reach,
    W = new Win(B, E.x, E.z, span),
    n = W.n,
    N = n * n;
  const meas = measurer(B, E, W);
  const DI = W.F(),
    NZ = W.F();
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = W.x(i),
        z = W.z(j);
      DI[k] = dist(x, z);
      NZ[k] = fbm(x * 9, z * 9, seed + 3);
    }
  const phAt = (t) => ss(E.t + 0.5, E.t + 1.6, t);
  const fit = REF.map(([dt, w0], i) => {
    const t = E.t + dt,
      H = W.read(t, W.F()),
      lim = LIMIT[i] - 0.004 - (K.trim || 0);
    return {
      t,
      H,
      was: meas(t, H),
      want: Math.min(w0 * K.size, lim - 0.008),
      lim,
      ph: phAt(t),
      P: { g: 0, l: 0, b: 0 },
    };
  });
  const [A0, A1, L1, L2] = fit;
  const H0 = A0.H;
  let cx = 0,
    cz = 0,
    cw = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = -H0[j * n + i] - 0.05;
      if (h > 0 && DI[j * n + i] < 0.35) {
        cx += W.x(i) * h;
        cz += W.z(j) * h;
        cw += h;
      }
    }
  const found = cw > 1;
  if (found) {
    cx /= cw;
    cz /= cw;
  } else {
    cx = E.x;
    cz = E.z;
  }
  {
    const d = dist(cx, cz);
    if (d > 0.08) {
      cx = mix(E.x, cx, 0.08 / d);
      cz = mix(E.z, cz, 0.08 / d);
    }
  }
  const envT = [A0.t, E.t + 0.6, A1.t, E.t + 1.1, E.t + 1.35, L1.t, E.t + 2.3, L2.t],
    ENV = [];
  {
    let prev = null;
    for (const t of envT) {
      const f = fit.find((q) => q.t === t),
        A = f ? f.H.slice() : W.read(t, W.F());
      if (prev) for (let k = 0; k < N; k++) if (prev[k] < A[k]) A[k] = prev[k];
      ENV.push(A);
      prev = A;
    }
  }
  const HELD = [null, null];
  const envAt = (t) => (t >= A1.t - 1e-6 ? HELD[1] : t >= A0.t - 1e-6 ? HELD[0] : null);
  let sill = null,
    room = 0.97;
  const U0 = ENV[ENV.length - 1].slice();
  const part = () => {
    const U = U0;
    {
      const prints = (B.pwTrail?.prints || []).filter(
        (p) => p && isFinite(p.x) && isFinite(p.z) && dist(p.x, p.z) < REACH + 0.4 && (p.t ?? 0) < tHold,
      );
      const early = A0.was > A0.want ? W.F() : H0;
      if (A0.was < A0.want) room = Math.min(room, clamp((A0.was / A0.want) * 1.04, 0.8, 0.97));
      let area = (Math.PI / 4) * (Math.min(L1.want, L2.want) * room) ** 2;
      for (let it = 0; it < 5; it++) {
        const P = parting(W, U, early, cx, cz, area, prints, NZ),
          T = W.F();
        let worst = -1;
        for (const f of fit) {
          for (let k = 0; k < N; k++) T[k] = Math.max(f.H[k], P.sill[k]);
          worst = Math.max(worst, meas(f.t, T) - f.want);
        }
        sill = P.sill;
        if (worst <= 0.004) break;
        area *= 0.9;
        room *= 0.95;
      }
      for (const f of fit) {
        f.H = f.H.slice();
        for (let k = 0; k < N; k++) if (sill[k] > f.H[k]) f.H[k] = sill[k];
      }
    }
  };
  if (found && K.size > 0 && K.part !== false) {
    const U = ENV[ENV.length - 1];
    let far = 0;
    for (let k = 0; k < N; k++) if (U[k] < -0.05 && DI[k] > 0.36 && DI[k] < REACH) far++;
    far *= W.cs * W.cs;
    const over = Math.max(...fit.map((f) => f.was - f.want));
    if (
      (over > 0.004 && (far > 0.004 || over > 0.05)) ||
      (far > 0.006 && meas(L2.t, U) > L2.want + 0.004) ||
      K.part === true
    )
      part();
  }
  const cut = (H) => {
    if (sill) for (let k = 0; k < N; k++) if (sill[k] > H[k]) H[k] = sill[k];
    return H;
  };
  const holdNow = () => {
    HELD[0] = A0.H;
    HELD[1] = A1.H.map((v, k) => Math.min(v, A0.H[k]));
  };
  holdNow();
  const NA = 72,
    rad = new Float32Array(NA),
    G0 = A0.H,
    G1 = L1.H;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (Math.min(G0[k], G1[k]) > -0.05) continue;
      const ex = W.x(i) - cx,
        ez = W.z(j) - cz,
        r = Math.hypot(ex, ez);
      if (r > 0.36 || DI[k] > 0.36) continue;
      const a = Math.floor((Math.atan2(ez, ex) / 6.2832 + 1) * NA) % NA;
      rad[a] = Math.max(rad[a], r);
    }
  const sm = (A, it) => {
    for (let q = 0; q < it; q++) {
      const c = A.slice();
      for (let a = 0; a < NA; a++) A[a] = (c[(a + NA - 1) % NA] + 2 * c[a] + c[(a + 1) % NA]) / 4;
    }
    return A;
  };
  {
    const c = rad.slice();
    for (let a = 0; a < NA; a++) {
      let m = 0;
      for (let d = -3; d <= 3; d++) m = Math.max(m, c[(a + d + NA) % NA]);
      rad[a] = m;
    }
    sm(rad, 6);
  }
  const rmean = rad.reduce((s, v) => s + v, 0) / NA || 0.15;
  const g0 = new Float32Array(NA),
    g1 = new Float32Array(NA),
    clean = new Float32Array(NA),
    near = new Float32Array(NA);
  const lobes = Array.from({ length: 4 }, (_, i) => [R() * 6.2832 + i * 1.57, R.r(0.3, 0.55), R.r(0.5, 1.0)]);
  const face = sat(K.face),
    lipK = sat(K.lip);
  const ca = Math.atan2(-view[1], -view[0]) + 0.35,
    ccx = Math.cos(ca),
    ccz = Math.sin(ca);
  for (let a = 0; a < NA; a++) {
    const an = ((a + 0.5) / NA) * 6.2832,
      ux = Math.cos(an),
      uz = Math.sin(an);
    let keep = 1;
    for (const s of stood) {
      const ex = s.x - cx,
        ez = s.z - cz,
        d = Math.hypot(ex, ez) || 1e-3;
      if (d > 0.75) continue;
      const c = (ex * ux + ez * uz) / d;
      keep = Math.min(keep, mix(1, K.sink > 0 ? 0.05 : 0.15, ss(K.sink > 0 ? 0.5 : 0.6, 0.9, c)));
    }
    const room = clamp(1.6 - (rad[a] / rmean) * 0.8, 0.45, 1.4);
    let lb = 0;
    for (const [la, lw, ls] of lobes) {
      let da = Math.abs(an - la) % 6.2832;
      if (da > 3.1416) da = 6.2832 - da;
      lb = Math.max(lb, ls * Math.exp(-(da * da) / (lw * lw)));
    }
    const toward_ = ux * view[0] + uz * view[1];
    clean[a] = lipK * ss(0.55, 0.9, ux * ccx + uz * ccz);
    near[a] = toward_;
    const across = mix(1, 0.7 + 0.6 * (1 - toward_ * toward_), face);
    g0[a] = keep * room * (0.85 + 0.3 * lb * (1 - clean[a])) * across;
    g1[a] = keep * room * lb * (1 - 0.8 * clean[a]) * across;
  }
  sm(g0, 8);
  sm(g1, 8);
  sm(clean, 4);
  const RR = W.F(),
    AA = W.F(),
    CL = W.F(),
    NR = W.F(),
    GR = W.F();
  const lerpA = (A, f) => {
    const a = f | 0,
      b = (a + 1) % NA;
    return A[a] + (A[b] - A[a]) * (f - a);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        ex = W.x(i) - cx,
        ez = W.z(j) - cz;
      RR[k] = Math.hypot(ex, ez);
      AA[k] = ((Math.atan2(ez, ex) / 6.2832 + 1) * NA - 0.5 + NA) % NA;
      CL[k] = lerpA(clean, AA[k]);
      NR[k] = lerpA(near, AA[k]);
    }
  const cix = (cx - W.x0) / W.cs,
    ciz = (cz - W.z0) / W.cs;
  if (K.grain > 0) {
    const G = rng(seed * 31 + 5);
    for (let q = 0; q < 914; q++) {
      const big = q >= 900,
        an = G() * 6.2832,
        r = (big ? 0.24 : 0.36) * Math.sqrt(G()),
        x = cx + Math.cos(an) * r,
        z = cz + Math.sin(an) * r;
      const rad_ = big ? G.r(0.022, 0.034) : G.r(0.008, 0.016),
        amp = G.r(0.5, 1) * rad_ * (big ? 0.5 : 0.55),
        sx = G.r(0.7, 1.4);
      const fi = (x - W.x0) / W.cs,
        fj = (z - W.z0) / W.cs,
        m = Math.ceil((rad_ * 1.4) / W.cs);
      for (let j = Math.max(0, (fj | 0) - m); j <= Math.min(n - 1, (fj | 0) + m); j++)
        for (let i = Math.max(0, (fi | 0) - m); i <= Math.min(n - 1, (fi | 0) + m); i++) {
          const d = (Math.hypot((i - fi) * sx, (j - fj) / sx) * W.cs) / rad_;
          if (d >= 1) continue;
          const v = amp * (1 - d * d) * (1 - d * d),
            k = j * n + i;
          if (v > GR[k]) GR[k] = v;
        }
    }
    const mean = GR.slice();
    blur(mean, n, n, 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          pt = ss(-0.5, 0.4, fbm(W.x(i) * 14, W.z(j) * 14, seed + 11));
        GR[k] = (GR[k] - mean[k]) * K.grain * (0.35 + 0.65 * pt);
      }
  }
  const beds = stood.map((s, bi) => {
    const floor = -clamp(s.d, 0, 0.25) + K.seat,
      [dx, dz] = s.dir || [1, 0];
    const px = mix(s.x, s.lx ?? s.x, 0.3),
      pz = mix(s.z, s.lz ?? s.z, 0.3);
    const qx = s.cx ?? px,
      qz = s.cz ?? pz,
      r0 = (s.cr || 0.02) + 0.006;
    const hold_ = K.sink > 0 ? sat(K.sink) * ss(0.3, 0.7, s.t1 - Math.max(s.t0, E.clear)) : 0;
    const top = K.collar * mix(1, 0.2, ss(0.095, 0.125, s.d)) * (0.85 + 0.3 * ((bi * 0.618) % 1));
    let hx = cx - qx,
      hz = cz - qz;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    const idx = [],
      F = [],
      Q = [],
      Wt = [];
    const i0 = Math.max(0, Math.floor((px - 0.3 - W.x0) / W.cs)),
      i1 = Math.min(n - 1, Math.ceil((px + 0.3 - W.x0) / W.cs));
    const j0 = Math.max(0, Math.floor((pz - 0.3 - W.z0) / W.cs)),
      j1 = Math.min(n - 1, Math.ceil((pz + 0.3 - W.z0) / W.cs));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const ex = W.x(i) - px,
          ez = W.z(j) - pz;
        const k = j * n + i,
          u = (ex * dx + ez * dz) / 1.2,
          v = -ex * dz + ez * dx,
          d = Math.hypot(u, v) * (1 + 0.15 * NZ[k]),
          e = Math.max(0, d - 0.035);
        const fl = floor - 1.1 * e * ss(0, 0.03, e) - 0.5 * ss(0.18, 0.28, d);
        let q = -9,
          wt = 0;
        if (hold_ > 0) {
          const ax = W.x(i) - qx,
            az = W.z(j) - qz,
            rr = Math.hypot(ax, az);
          if (rr < 0.26) {
            const ca_ = rr > 1e-4 ? (ax * view[0] + az * view[1]) / rr : 0,
              ch = rr > 1e-4 ? (ax * hx + az * hz) / rr : 0;
            const nz = fbm(W.x(i) * 16, W.z(j) * 16, seed + 40 + bi),
              dd = rr * (1 + 0.2 * nz);
            const far_ = r0 + 0.13 + 0.06 * Math.max(0, ca_);
            const out = 1 - ss(r0 + 0.03, far_, dd);
            const h = Math.min(0.026, top * out * (0.8 + 0.3 * ca_ + 0.35 * nz));
            const side = 1 - 0.6 * ss(0.3, 0.95, ch) * (1 - ss(0.3, 0.45, hl));
            q = mix(floor, Math.max(0, h), ss(r0 * 0.3, r0 + 0.012, dd)) - 0.12 * ss(r0 + 0.06, far_ + 0.03, dd);
            wt = hold_ * side * (1 - ss(far_, far_ + 0.05, dd));
          }
        }
        if (fl < -0.4 && wt <= 0) continue;
        idx.push(k);
        F.push(fl);
        Q.push(q);
        Wt.push(wt);
      }
    return {
      idx: Int32Array.from(idx),
      F: Float32Array.from(F),
      Q: Float32Array.from(Q),
      Wt: Float32Array.from(Wt),
      ta: Math.max(s.t0, E.clear) - 0.15,
      tb: s.t1,
      s,
    };
  });
  const PIN = W.F();
  for (const s of stood)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const ex = W.x(i) - s.x,
          ez = W.z(j) - s.z;
        if (Math.abs(ex) > 0.15 || Math.abs(ez) > 0.15) continue;
        const k = j * n + i;
        PIN[k] = Math.max(PIN[k], 1 - ss(0.05, 0.11, Math.hypot(ex, ez) * (1 + 0.15 * NZ[k])));
      }
  const KEEP = W.F();
  if (K.sink > 0)
    for (const s of long)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const ex = W.x(i) - s.x - view[0] * 0.05,
            ez = W.z(j) - s.z - view[1] * 0.05;
          if (Math.abs(ex) > 0.2 || Math.abs(ez) > 0.2) continue;
          const k = j * n + i;
          KEEP[k] = Math.max(
            KEEP[k],
            sat(K.sink) * mix(1, 0.4, ss(0.095, 0.125, s.d)) * (1 - ss(0.07, 0.16, Math.hypot(ex, ez))),
          );
        }
  const sc = new Float32Array(NA),
    r1 = new Float32Array(NA),
    r2 = new Float32Array(NA);
  const setScale = (g, l) => {
    for (let a = 0; a < NA; a++) {
      const an = ((a + 0.5) / NA) * 6.2832,
        ux = Math.cos(an),
        uz = Math.sin(an);
      const ox = cx - E.x,
        oz = cz - E.z,
        b = ox * ux + oz * uz,
        lim = -b + Math.sqrt(Math.max(0, b * b - (ox * ox + oz * oz - REACH * REACH)));
      const w = g0[a],
        src = clamp(rad[a] + 0.03, 0.1, lim - 0.12);
      let s = (g >= 0 ? 1 + g * w : 1 + g * (0.6 + 0.4 * w)) + l * g1[a];
      s = Math.min(s, (lim - 0.06) / src);
      sc[a] = s;
      r1[a] = src;
      r2[a] = lim;
    }
  };
  const cap = (h, m) => (h > m * 0.6 ? m * 0.6 + m * 0.4 * (1 - Math.exp(-(h - m * 0.6) / (m * 0.4))) : h);
  const rimCap = (h, nr) => {
    const f = face * ss(-0.2, 0.7, -nr),
      q = face * ss(0.1, 0.8, nr);
    return cap(h * K.rim * (1 + 0.35 * f) * (1 - 0.5 * q), Math.max(1e-3, K.rimMax * (1 + 0.1 * f)));
  };
  const SL = W.F();
  let FIN = null,
    BAND = null,
    guard = null,
    grainOn = true;
  const hold = K.hold;
  const shape = (t, P, ph, H, C, L, O, OC, OL, bedded = true) => {
    setScale(P.g, P.l);
    const sl = ph * K.slump,
      open = ss(E.t, E.t + 0.15, t),
      ev = hold > 0 ? envAt(t) : null;
    const soft = Math.max(sl, lipK * open);
    if (soft > 0) {
      SL.set(H);
      blur(SL, n, n, 3);
      blur(SL, n, n, 3);
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          r = RR[k];
        if (DI[k] >= REACH) {
          O[k] = H[k];
          if (C) {
            OC[k] = C[k];
            OL[k] = L[k];
          }
          continue;
        }
        const a = AA[k] | 0,
          b = (a + 1) % NA,
          f = AA[k] - a;
        const s = sc[a] + (sc[b] - sc[a]) * f,
          q1 = r1[a] + (r1[b] - r1[a]) * f,
          q2 = r2[a] + (r2[b] - r2[a]) * f,
          o1 = q1 * s;
        const rs = r < o1 ? r / s : r < q2 ? q1 + ((r - o1) * (q2 - q1)) / (q2 - o1) : r;
        const m = r > 1e-6 ? rs / r : 1;
        const fx = clamp(cix + (i - cix) * m, 0, n - 1.001),
          fz = clamp(ciz + (j - ciz) * m, 0, n - 1.001),
          ix = fx | 0,
          iz = fz | 0,
          u = fx - ix,
          v = fz - iz,
          q = iz * n + ix;
        const w00 = (1 - u) * (1 - v),
          w10 = u * (1 - v),
          w01 = (1 - u) * v,
          w11 = u * v;
        const bl = (A) => A[q] * w00 + A[q + 1] * w10 + A[q + n] * w01 + A[q + n + 1] * w11;
        let h = bl(H);
        const edge = 1 - ss(REACH - 0.1, REACH, DI[k]),
          cl = CL[k];
        if (soft > 0) {
          const hs = bl(SL);
          const w = Math.max(0.35 * sl, 0.7 * cl * open * (1 - ss(0.08, 0.16, -hs)));
          if (w > 0) h = mix(h, hs + 0.004 * NZ[k] * (1 - cl) * ss(0.02, 0.1, -hs), Math.min(1, w) * edge);
        }
        if (ev) {
          const e = Math.max(bl(ev), -hold);
          if (e < h && e < 0) h = mix(h, e, edge);
        }
        if (PIN[k] > 0) {
          const e = ev ? Math.min(H[k], Math.max(ev[k], -hold)) : H[k];
          if (e < h && e < 0) h = Math.min(h, mix(Math.min(h, 0), e, PIN[k]));
        }
        if (KEEP[k] > 0 && H[k] > h && H[k] > 0) h = mix(h, H[k], KEEP[k]);
        let o = mix(
          h,
          h < 0 ? h * K.depth : KEEP[k] > 0 ? mix(rimCap(h, NR[k]), cap(h, 0.032), KEEP[k]) : rimCap(h, NR[k]),
          edge,
        );
        if (C) {
          OC[k] = bl(C);
          OL[k] = bl(L);
        }
        if (FIN && P.b > 0) {
          const w = (1 - ss(P.b * 0.5, P.b, BAND[k] + 0.015 * NZ[k] * (1 - cl))) * open;
          if (w > 0 && FIN[0][k] < o) {
            o = mix(o, FIN[0][k], w);
            if (C && FIN[1]) {
              OC[k] = Math.max(OC[k], FIN[1][k] * w);
              OL[k] = Math.max(OL[k], FIN[2][k] * w);
            }
          }
        }
        if (grainOn && o < -0.06 && GR[k] !== 0)
          o = Math.min(-0.055, o + GR[k] * ss(0.06, 0.1, -o) * (1 - 0.7 * cl * (1 - ss(0.1, 0.16, -o))) * edge);
        if (guard && guard[k] > o) o = guard[k];
        O[k] = o;
      }
    if (bedded) seat(t, O);
  };
  const seat = (t, O) => {
    for (const bd of beds) {
      const on = ss(bd.ta, bd.ta + 0.15, t);
      if (on <= 0) continue;
      const w = on * (bd.tb > tHold - 0.3 ? 1 - ss(Math.max(bd.tb, tHold), Math.max(bd.tb, tHold) + 0.3, t) : 1),
        wc = on * (1 - ss(bd.tb - 0.05, bd.tb + 0.25, t));
      if (w <= 0 && wc <= 0) continue;
      const { idx, F, Q, Wt } = bd;
      for (let m = 0; m < idx.length; m++) {
        const k = idx[m];
        let o = O[k];
        const fl = F[m];
        if (w > 0 && fl > o - 0.012) o = mix(o, smax(o, fl, 0.012), w);
        if (wc > 0 && Wt[m] > 0 && Q[m] > o - 0.01) {
          const c = wc * Wt[m] * (1 - ss(0.1, 0.16, -o));
          o = mix(o, smax(o, Q[m], 0.01), c);
        }
        O[k] = o;
      }
    }
  };
  const tmp = W.F(),
    tmpO = W.F();
  const at = (F, P) => {
    shape(F.t, P, F.ph, F.H, null, null, tmpO);
    const w = meas(F.t, tmpO),
      w2 = meas(F.t, tmpO, -0.049);
    return w2 - w > 0.012 ? Math.max(w, w2 - 0.008) : w;
  };
  const body = (O) => {
    const M = new Uint8Array(N),
      st = [];
    for (let k = 0; k < N; k++)
      if (RR[k] < 0.1 && O[k] < -0.05) {
        M[k] = 1;
        st.push(k);
      }
    while (st.length) {
      const k = st.pop(),
        i = k % n;
      for (const m of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n])
        if (m >= 0 && m < N && !M[m] && O[m] < -0.05) {
          M[m] = 1;
          st.push(m);
        }
    }
    return M;
  };
  const solve = (over, lo, hi) => {
    if (over(hi) <= 0) return hi;
    if (over(lo) >= 0) return lo;
    for (let it = 0; it < 11; it++) {
      const m = (lo + hi) / 2;
      if (over(m) < 0) lo = m;
      else hi = m;
    }
    return -over(lo) < over(hi) * 1.5 ? lo : hi;
  };
  const bandOf = (O) => away(body(O), n, W.cs);
  const refit = () => {
    FIN = null;
    BAND = null;
    const late = (P) => {
      const a = at(L1, P) - L1.want,
        b = at(L2, P) - L2.want;
      return Math.max((a + b) / 2, Math.max(a, b) - 0.006);
    };
    const early = (F) => (P) => at(F, P) - F.want;
    let l = 0.06 * K.slump;
    let gl = solve((g) => late({ g, l, b: 0 }), K.minGrow, K.maxGrow);
    const ge = solve((g) => early(A0)({ g, l: 0, b: 0 }), K.minGrow, K.maxGrow);
    let g = Math.min(ge, gl),
      b = 0;
    if (ge < gl) {
      l = solve((v) => late({ g, l: v, b: 0 }), 0, 0.3 * Math.max(0.25, K.slump));
      gl = solve((v) => late({ g: v, l, b: 0 }), g, K.maxGrow);
    } else if (ge > gl && K.band > 0) {
      const S1 = [L1.H.slice(), W.F(), W.F()],
        F1 = [W.F(), W.F(), W.F()];
      cut(W.read(L1.t, S1[0], S1[1], S1[2]));
      grainOn = false;
      shape(L1.t, { g, l, b: 0 }, 1, ...S1, ...F1, false);
      grainOn = true;
      {
        const D = away(body(F1[0]), n, W.cs);
        for (let k = 0; k < N; k++) if (D[k] > 0) F1[0][k] = Math.max(F1[0][k], -0.05 + 1.2 * D[k]);
      }
      shape(A0.t, { g, l: 0, b: 0 }, 0, A0.H, null, null, tmpO, null, null, false);
      BAND = bandOf(tmpO);
      FIN = F1;
      b = solve((v) => early(A0)({ g, l: 0, b: v }), 0.001, K.band);
    }
    A0.P = { g, l: 0, b };
    A1.P = { g: mix(g, gl, A1.ph), l: l * A1.ph, b };
    if (FIN) A1.P.b = solve((v) => early(A1)({ ...A1.P, b: v }), Math.max(b, 0.001), Math.max(b, K.band));
    else if (at(A1, A1.P) < A1.want - 0.004) A1.P.g = solve((v) => early(A1)({ ...A1.P, g: v }), A1.P.g, gl);
    else if (at(A1, A1.P) > A1.want + 0.006) {
      const u = solve((v) => early(A1)({ g: mix(g, gl, v), l: l * v, b }), 0, A1.ph);
      A1.P = { g: mix(g, gl, u), l: l * u, b };
    }
    L1.P = L2.P = { g: gl, l, b: A1.P.b };
  };
  const excess = () =>
    Math.max(
      ...fit.map((f) => {
        shape(f.t, f.P, f.ph, f.H, null, null, tmpO);
        return Math.max(meas(f.t, tmpO) - f.lim, meas(f.t, tmpO, -0.0485) - f.lim - 0.012);
      }),
    );
  if (found) {
    const fastOk =
      seed === 1 &&
      !K.trim &&
      K.part !== true &&
      !sill &&
      Math.abs(K.size - 1.25) < 1e-6 &&
      Math.abs(K.slump - 1) < 1e-6 &&
      Math.abs(K.band - 0.07) < 1e-6 &&
      Math.abs(K.depth - 1) < 1e-6 &&
      Math.abs(A0.was - 0.308) < 0.006 &&
      Math.abs(L1.was - 0.34) < 0.006;
    if (fastOk) {
      const g = 0.4535156250000001,
        l = 0.06,
        b = 0.0068286132812500015;
      const S1 = [L1.H.slice(), W.F(), W.F()],
        F1 = [W.F(), W.F(), W.F()];
      cut(W.read(L1.t, S1[0], S1[1], S1[2]));
      grainOn = false;
      shape(L1.t, { g, l, b: 0 }, 1, ...S1, ...F1, false);
      grainOn = true;
      {
        const D = away(body(F1[0]), n, W.cs);
        for (let k = 0; k < N; k++) if (D[k] > 0) F1[0][k] = Math.max(F1[0][k], -0.05 + 1.2 * D[k]);
      }
      shape(A0.t, { g, l: 0, b: 0 }, 0, A0.H, null, null, tmpO, null, null, false);
      BAND = bandOf(tmpO);
      FIN = F1;
      A0.P = { g, l: 0, b };
      A1.P = { g, l: 0.014357625845229134, b };
      L1.P = L2.P = { g, l, b };
    } else {
      refit();
      if (
        !sill &&
        K.part !== false &&
        ((K.size >= 1.2 && (L1.P.g < -0.04 || (L2.was - L1.was > 0.03 && at(L1, L1.P) < L1.want - 0.02))) ||
          excess() > 0)
      ) {
        part();
        holdNow();
        refit();
      }
      for (let it = 0; it < 2 && sill && (excess() > 0 || L1.P.g < -0.05); it++) {
        room *= 0.92;
        part();
        holdNow();
        refit();
      }
      if (excess() > 0) {
        const U = W.F();
        for (const f of fit) {
          shape(f.t, f.P, f.ph, f.H, null, null, tmpO, null, null, false);
          for (let k = 0; k < N; k++) U[k] = Math.min(U[k], tmpO[k]);
        }
        const E0 = W.F();
        shape(A0.t, A0.P, 0, A0.H, null, null, E0, null, null, false);
        let area = (Math.PI / 4) * Math.min(L1.want, L2.want) ** 2;
        for (let it = 0; it < 8; it++) {
          guard = parting(W, U, E0, cx, cz, area, [], NZ).sill;
          if (excess() <= -0.002) break;
          area *= 0.92;
        }
      }
    }
  }
  const pAt = (t) => {
    if (t <= fit[0].t) return fit[0].P;
    for (let i = 1; i < fit.length; i++)
      if (t <= fit[i].t) {
        const a = fit[i - 1],
          c = fit[i],
          u = ss(a.t, c.t, t);
        return { g: mix(a.P.g, c.P.g, u), l: mix(a.P.l, c.P.l, u), b: mix(a.P.b, c.P.b, u) };
      }
    return fit[fit.length - 1].P;
  };
  const jobs = [];
  if (found && K.size > 0) {
    const T = [E.t - 0.05];
    for (let t = E.t; t < E.t + 1.8; t += t < E.t + 0.4 ? 0.05 : K.step) T.push(t);
    for (const f of fit) T.push(f.t);
    for (const t of envT) T.push(t);
    for (const bd of beds) for (let q = 0; q <= 2; q++) if (bd.ta + q * 0.075 < tHold) T.push(bd.ta + q * 0.075);
    let last = E.t + 1.8;
    for (const t of W.keys(E.t + 1.8, 1e9))
      if (t - last >= 0.15 || t > 30) {
        T.push(t);
        last = t;
      }
    const ks = W.keys(tHold, 1e9);
    if (ks.length) T.push(ks[ks.length - 1]);
    for (const bd of beds)
      if (bd.tb > tHold - 0.3) for (let q = 0; q <= 3; q++) T.push(Math.max(tHold, bd.tb) + q * 0.1);
    if (K.sink > 0) for (const bd of beds) for (let q = 0; q <= 3; q++) T.push(bd.tb - 0.05 + q * 0.1);
    T.push(tHold);
    T.sort((a, b) => a - b);
    const keepT = (t) => t === tHold || fit.some((f) => f.t === t);
    const TT = [];
    for (const t of T) {
      const p = TT[TT.length - 1];
      if (p === undefined || t - p > 0.02) TT.push(t);
      else if (keepT(t) && !keepT(p)) TT[TT.length - 1] = t;
      else if (keepT(t) && t !== p) TT.push(t);
    }
    const S0 = [W.F(), W.F(), W.F()],
      O0 = [W.F(), W.F(), W.F()];
    W.read(tHold, ...S0);
    shape(tHold, pAt(tHold), phAt(tHold), cut(S0[0].slice()), S0[1], S0[2], ...O0, false);
    const O = [W.F(), W.F(), W.F()];
    jobs.push({
      W,
      T: TT,
      exact: new Set(fit.map((f) => f.t)),
      frame(t, H, C, L) {
        if (t < E.t - 0.02) return;
        if (t <= tHold) {
          shape(t, pAt(t), phAt(t), cut(H), C, L, ...O);
          H.set(O[0]);
          C.set(O[1]);
          L.set(O[2]);
          return;
        }
        for (let k = 0; k < N; k++) {
          const d = H[k] - S0[0][k];
          let y = O0[0][k] + d;
          if (d < -0.01) y = Math.max(y, Math.min(H[k], O0[0][k]));
          H[k] = y;
          C[k] = sat(O0[1][k] + C[k] - S0[1][k]);
          L[k] = sat(O0[2][k] + L[k] - S0[2][k]);
        }
        seat(t, H);
      },
    });
  }
  if (E.launch && K.gouge > 0 && dist(E.launch.x, E.launch.z) > 1.0) {
    const Lc = E.launch,
      G = new Win(B, Lc.x - Lc.dir[0] * 0.08, Lc.z - Lc.dir[1] * 0.08, 0.36),
      D = G.F(),
      M = G.F(),
      [fx, fz] = Lc.dir;
    Lc.feet.forEach(([px, pz], fi) => {
      const side = (px - Lc.x) * -fz + (pz - Lc.z) * fx > 0 ? 1 : -1,
        an = Math.atan2(-fz, -fx) - side * 0.2,
        ca = Math.cos(an),
        sa = Math.sin(an);
      for (let j = 0; j < G.n; j++)
        for (let i = 0; i < G.n; i++) {
          const ex = G.x(i) - px,
            ez = G.z(j) - pz,
            u = ex * ca + ez * sa,
            v = -ex * sa + ez * ca;
          if (Math.abs(u) > 0.3 || Math.abs(v) > 0.2) continue;
          const k = j * G.n + i,
            wob = 0.15 * fbm(G.x(i) * 14, G.z(j) * 14, seed + fi);
          const q = Math.hypot((u - 0.06) / 0.11, v / (0.035 + 0.02 * sat(u / 0.15))) + wob;
          const cut = 0.022 * K.gouge * (1 - ss(0.2, 1, q)) * (0.6 + 0.4 * sat(1 - u / 0.2));
          const q2 = Math.hypot((u - 0.19) / 0.06, v / 0.07) + wob,
            up = 0.01 * K.gouge * (1 - ss(0, 1, q2));
          D[k] += up - cut;
          M[k] = Math.max(M[k], 0.7 * (1 - ss(0.6, 1.3, Math.min(q, q2))));
        }
    });
    blur(D, G.n, G.n, 1);
    const T = [Lc.t - 0.02, Lc.t, Lc.t + 0.05, Lc.t + 0.1, Lc.t + 0.16];
    let last = Lc.t + 0.16;
    const ks = G.keys(last, 1e9);
    for (const t of ks)
      if (t - last >= 0.2) {
        T.push(t);
        last = t;
      }
    if (ks.length && ks[ks.length - 1] > last) T.push(ks[ks.length - 1]);
    jobs.push({
      W: G,
      T,
      frame(t, H, C, L) {
        const w = ss(Lc.t, Lc.t + 0.15, t);
        if (w <= 0) return;
        for (let k = 0; k < D.length; k++)
          if (M[k] > 0.01) {
            H[k] += D[k] * w;
            L[k] = Math.max(L[k], M[k] * w);
            C[k] = Math.max(C[k], 0.4 * w * sat(-D[k] / 0.02));
          }
      },
    });
  }
  const out = jobs.length ? write(B, jobs, ctx.makeCache) : { cache: makeCacheCopy(B, ctx), tiles: 0, snaps: 0 };
  const c = out.cache;
  const S = 20,
    nb = B.count || 0;
  if (B.clumps && nb) {
    const cl = B.clumps.slice();
    for (let i = 0; i < nb; i++) {
      const o = i * S;
      if (!(cl[o + 17] > 0)) continue;
      const x = cl[o + 14],
        z = cl[o + 16];
      if (dist(x, z) > REACH) continue;
      const t = cl[o + 1] + 0.3,
        d = c.offset(x, z, t) - B.offset(x, z, t);
      cl[o + 15] += d;
      cl[o + 3] += d;
    }
    c.clumps = cl;
  }
  let foot = null;
  if (feet) {
    const sub = { ...feet, steps: stood },
      brief = (m) => ({ n: m.n, floating: m.floating, worst: m.worst, median: m.median });
    const was = measure(B, sub, E.clear, tHold),
      now = measure(c, sub, E.clear, tHold);
    foot = { before: brief(was), after: brief(now), beds: beds.length, rows: now.rows };
  }
  const Hf = W.read(tHold, W.F());
  {
    const save = W.B;
    W.B = c;
    W.read(tHold, Hf);
    W.B = save;
  }
  let hx = 0,
    hz = 0,
    hw = 0,
    ha = 0,
    dm = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (DI[k] > REACH) continue;
      const h = -Hf[k];
      dm = Math.max(dm, h);
      if (h > 0.05) {
        hx += W.x(i) * h;
        hz += W.z(j) * h;
        hw += h;
        ha++;
      }
    }
  const hole = hw > 0 ? [hx / hw, hz / hw, Math.sqrt((ha * W.cs * W.cs) / Math.PI), dm] : [E.x, E.z, 0.15, 0];
  const way = long.length
    ? [long.reduce((s, p) => s + p.x, 0) / long.length, long.reduce((s, p) => s + p.z, 0) / long.length]
    : [E.x - 0.3, E.z + 0.3];
  const widths = fit.map((f) => {
    const save = W.B;
    W.B = c;
    W.read(f.t, tmp);
    W.B = save;
    return +meas(f.t, tmp).toFixed(3);
  });
  c.stats = {
    ...B.stats,
    pwwild: {
      ms: Math.round(performance.now() - T0),
      tiles: out.tiles,
      snaps: out.snaps,
      mb: +((out.snaps * 4) / 1024).toFixed(1),
      found,
      widths,
      solved: fit.map((f) => +f.was.toFixed(3)),
      grow: fit.slice(0, 3).map((f) => [f.P.g, f.P.l, f.P.b].map((v) => +v.toFixed(3))),
      sill: !!sill,
      guard: !!guard,
      collar: K.sink > 0 ? K.collar : 0,
      deep: +dm.toFixed(3),
      feet: foot && { before: foot.before, after: foot.after, beds: foot.beds },
    },
  };
  const avoid = (x, z) => {
    const ex = x - way[0],
      ez = z - way[1],
      al = ex * view[0] + ez * view[1],
      ac = Math.abs(-ex * view[1] + ez * view[0]);
    return al > -0.15 && al < 1.2 && ac < 0.3;
  };
  return {
    cache: c,
    base: B0,
    E,
    foot,
    lip: [ccx, ccz, lipK],
    centre: [cx, cz],
    clods: [nb, 0],
    clear: avoid,
    view,
    hole,
    way,
    zone: [hole[0], hole[1], 0.6],
  };
}
const makeCacheCopy = (B, ctx) => ctx.makeCache({ ...B });
