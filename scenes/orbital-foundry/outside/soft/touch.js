//
//
//
//
//
//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  ease,
  perp,
  anyPerp,
  fromMat,
  toW,
  toL,
  dirW,
  dirL,
} from './math.js';
import { voxels, tunnel, columns, clearZ } from './tunnel.js';
import * as LP from './lockplan.js';
import { printer, find, stored } from './stored.js';
import { STEP, over, solid, bounds, within, capped, under as beneath, probe } from './faces.js';

const HZ = 30;
//
const CS = 0.01,
  X0 = -0.5,
  Y0 = -0.4,
  NX = 101,
  NY = 81,
  NC = NX * NY;
const NONE = -9,
  HIGH = 9;
const GAP = 0.0025; //
const ROOM = 0.0008; //

/*                                                      */
function reader(m) {
  const mesh = m.model.mesh,
    I = mesh.indices,
    nv = mesh.positions.length / 3;
  const seen = new Uint8Array(nv),
    order = [];
  for (let i = 0; i < I.length; i++)
    if (!seen[I[i]]) {
      seen[I[i]] = 1;
      order.push(I[i]);
    }
  const fn = typeof m.deform === 'function' ? m.deform : m.deform?.fn,
    tmp = new Float32Array(nv * 3);
  return (t) => {
    const P = new Float32Array(nv * 3);
    if (!fn) {
      P.set(mesh.positions);
      return P;
    }
    fn(t, tmp, mesh.positions);
    for (let i = 0; i < order.length; i++) {
      const v = order[i] * 3;
      P[v] = tmp[i * 3];
      P[v + 1] = tmp[i * 3 + 1];
      P[v + 2] = tmp[i * 3 + 2];
    }
    return P;
  };
}
/*                                       */
const rel = (F, A) => {
  const G = fromMat(A);
  return { p: toL(F, G.p), x: dirL(F, G.x), y: dirL(F, G.y), z: dirL(F, G.z) };
};
function carry(P, F, out = new Float32Array(P.length)) {
  const [a, b, c] = F.x,
    [d, e, f] = F.y,
    [g, h, i] = F.z,
    [x, y, z] = F.p;
  for (let k = 0; k < P.length; k += 3) {
    const u = P[k],
      v = P[k + 1],
      w = P[k + 2];
    out[k] = x + a * u + d * v + g * w;
    out[k + 1] = y + b * u + e * v + h * w;
    out[k + 2] = z + c * u + f * v + i * w;
  }
  return out;
}

/*                                                                                       */
function raster(H, P, I, low, zmax = 9) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      za = P[a + 2],
      zb = P[b + 2],
      zc = P[c + 2];
    if (za > zmax && zb > zmax && zc > zmax) continue;
    const ax = (P[a] - X0) / CS,
      ay = (P[a + 1] - Y0) / CS,
      bx = (P[b] - X0) / CS,
      by = (P[b + 1] - Y0) / CS,
      cx = (P[c] - X0) / CS,
      cy = (P[c + 1] - Y0) / CS;
    if (low)
      for (let q = 0; q < 3; q++) {
        const v = I[t + q] * 3,
          i = Math.round((P[v] - X0) / CS),
          j = Math.round((P[v + 1] - Y0) / CS);
        if (i >= 0 && j >= 0 && i < NX && j < NY && P[v + 2] < H[j * NX + i]) H[j * NX + i] = P[v + 2];
      }
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, cx)));
    if (i1 < i0) continue;
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      j1 = Math.min(NY - 1, Math.floor(Math.max(ay, by, cy)));
    if (j1 < j0) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const u = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / det,
          v = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const z = za + u * (zb - za) + v * (zc - za),
          k = j * NX + i;
        if (low ? z < H[k] : z > H[k]) H[k] = z;
      }
  }
  return H;
}
const field = (v) => new Float32Array(NC).fill(v);
function look(H, x, y) {
  const fx = clamp((x - X0) / CS, 0, NX - 1.001),
    fy = clamp((y - Y0) / CS, 0, NY - 1.001),
    i = fx | 0,
    j = fy | 0,
    u = fx - i,
    v = fy - j,
    k = j * NX + i;
  return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + NX] * (1 - u) + H[k + NX + 1] * u) * v;
}
/*                                */
function dilate(A, r, W = NX, Hh = NY) {
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length);
  for (let j = 0; j < Hh; j++)
    for (let i = 0; i < W; i++) {
      let m = -1e9;
      for (let d = -r; d <= r; d++) {
        const q = i + d;
        if (q >= 0 && q < W && A[j * W + q] > m) m = A[j * W + q];
      }
      T[j * W + i] = m;
    }
  for (let j = 0; j < Hh; j++)
    for (let i = 0; i < W; i++) {
      let m = -1e9;
      for (let d = -r; d <= r; d++) {
        const q = j + d;
        if (q >= 0 && q < Hh && T[q * W + i] > m) m = T[q * W + i];
      }
      O[j * W + i] = m;
    }
  return O;
}
function blur(A, it, W = NX, Hh = NY) {
  const T = new Float32Array(A.length);
  for (let n = 0; n < it; n++) {
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        T[k] = (2 * A[k] + A[i ? k - 1 : k] + A[i < W - 1 ? k + 1 : k]) / 4;
      }
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        A[k] = (2 * T[k] + T[j ? k - W : k] + T[j < Hh - 1 ? k + W : k]) / 4;
      }
  }
  return A;
}

//
const Q = 2,
  MX = 51,
  MY = 41,
  MC = MX * MY,
  QS = CS * Q;
function coarse(A) {
  const O = new Float32Array(MC);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const v = A[j * NX + i];
      if (v <= 0) continue;
      const a = i >> 1,
        b = j >> 1;
      for (const [p, q] of [
        [a, b],
        [a + (i & 1), b],
        [a, b + (j & 1)],
        [a + (i & 1), b + (j & 1)],
      ]) {
        const k = q * MX + p;
        if (v > O[k]) O[k] = v;
      }
    }
  return O;
}
function fine(C) {
  const O = new Float32Array(NC);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = Math.min(MX - 2, i >> 1),
        b = Math.min(MY - 2, j >> 1),
        u = i / 2 - a,
        v = j / 2 - b,
        k = b * MX + a;
      O[j * NX + i] = (C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + MX] * (1 - u) + C[k + MX + 1] * u) * v;
    }
  return O;
}
/*                                                                              */
function spread(C, reach) {
  const O = new Float32Array(MC),
    R = Math.ceil(reach / QS);
  for (let j = 0; j < MY; j++)
    for (let i = 0; i < MX; i++) {
      const k = j * MX + i,
        v = C[k];
      if (v < 5e-4) continue;
      //
      if (
        i > 0 &&
        j > 0 &&
        i < MX - 1 &&
        j < MY - 1 &&
        C[k - 1] >= v &&
        C[k + 1] >= v &&
        C[k - MX] >= v &&
        C[k + MX] >= v
      ) {
        if (v > O[k]) O[k] = v;
        continue;
      }
      const L = reach * (0.45 + 0.55 * smooth(0, 0.06, v));
      for (let b = Math.max(0, j - R); b <= Math.min(MY - 1, j + R); b++)
        for (let a = Math.max(0, i - R); a <= Math.min(MX - 1, i + R); a++) {
          const d = Math.hypot(a - i, b - j) * QS;
          if (d >= L) continue;
          const u = d / L,
            w = v * (1 - u) * (1 - u) * (1 + 2 * u),
            q = b * MX + a;
          if (w > O[q]) O[q] = w;
        }
    }
  return O;
}

/*                                                                  */
function hold(series, n, before, after) {
  const nf = series.length,
    E = series.map((s) => Float32Array.from(s));
  for (let c = 0; c < n; c++) {
    let any = false;
    for (let f = 0; f < nf; f++)
      if (series[f][c] > 0) {
        any = true;
        break;
      }
    if (!any) continue;
    for (let f = 0; f < nf; f++) {
      let m = series[f][c];
      for (let d = 1; d <= before && f + d < nf; d++) {
        const v = series[f + d][c];
        if (v > m) m = v;
      }
      for (let d = 1; d <= after && f - d >= 0; d++) {
        const v = series[f - d][c];
        if (v > m) m = v;
      }
      E[f][c] = m;
    }
  }
  const r = Math.min(before, after),
    K = [];
  let ks = 0;
  for (let d = -r; d <= r; d++) {
    const w = Math.exp(-(d * d) / (r * r * 0.5));
    K.push(w);
    ks += w;
  }
  const O = series.map(() => new Float32Array(n));
  for (let f = 0; f < nf; f++)
    for (let d = -r; d <= r; d++) {
      const S = E[clamp(f + d, 0, nf - 1)],
        w = K[d + r] / ks,
        o = O[f];
      for (let c = 0; c < n; c++) o[c] += S[c] * w;
    }
  return O;
}

/* 
                                                                                                      
                                                             
 */
function liftCurve(need, t0, end, o = {}) {
  const nf = need.length,
    settle = Math.min(o.settle ?? 0.85, (end - t0) * 0.8),
    most = o.most ?? 0.08;
  const span = o.span ?? 1.3,
    g = LP.glide(t0, t0 + span, span * 0.5, span * 0.6);
  let A = 0;
  for (let f = 0; f < nf; f++) {
    const t = f / HZ;
    if (t < t0 + settle || need[f] <= 0) continue;
    A = Math.max(A, (need[f] + 0.008) / g(t));
  }
  A = Math.min(most, A);
  return { A, settle, at: (t) => A * g(t), scale: (k) => ({ A: A * k, settle, at: (t) => A * k * g(t) }) };
}
/*                                     */
function riseOf(A, t0, o = {}) {
  const span = o.span ?? 1.3,
    g = LP.glide(t0, t0 + span, span * 0.5, span * 0.6);
  return (t) => A * g(t);
}
/*                                                                                                      */
const liftOf = (curves) => (s, t) => (curves[s] ? curves[s](t) : 0);

//
export const HANDLE = { leg: 10, core: 24, half: 0.072, grip: [-4, 28] };
HANDLE.n = HANDLE.leg * 2 + HANDLE.core; //
/*                                                          */
export const SECTION = [
  [-1, 0],
  [-0.7, 1],
  [0.7, 1],
  [1, 0],
  [0.7, -1],
  [-0.7, -1],
  [-1, 0],
];
const C0 = HANDLE.leg,
  C1 = HANDLE.leg + HANDLE.core,
  NH = HANDLE.n;
/*                                                       */
export const restU = (j) =>
  j <= C0 ? (0.2 * j) / C0 : j >= C1 ? 1 - (0.2 * (NH - j)) / C0 : 0.2 + (0.6 * (j - C0)) / HANDLE.core;
export const inGrip = (j) => j >= C0 + HANDLE.grip[0] && j <= C0 + HANDLE.grip[1];
const invOf = (F) => ({
  p: [-dot(F.p, F.x), -dot(F.p, F.y), -dot(F.p, F.z)],
  x: [F.x[0], F.y[0], F.z[0]],
  y: [F.x[1], F.y[1], F.z[1]],
  z: [F.x[2], F.y[2], F.z[2]],
});

/*                                                                         */
function fitCore(poses, I, G, cap) {
  const F = { p: G.origin, x: G.axis, y: G.up, z: G.forward },
    V = voxels({ hx: 0.003, X: 0.09 }),
    inv = invOf(F);
  const local = poses.map((P) => carry(P, inv));
  for (const P of local) V.add(P, I);
  const T = tunnel(V),
    n = HANDLE.core,
    pts = [];
  const on = (x) => {
    const f = clamp((x + V.X) / V.hx, 0, V.nx - 1.001),
      i = f | 0,
      u = f - i;
    return [lerp(T.path[i].y, T.path[i + 1].y, u), lerp(T.path[i].z, T.path[i + 1].z, u)];
  };
  const room = (x, y, z) => {
    let m = 1;
    for (let d = -0.003; d <= 0.0031; d += 0.0015) m = Math.min(m, T.at(x + d, y, z));
    return m;
  };
  for (let i = 0; i <= n; i++) {
    const x = lerp(-HANDLE.half, HANDLE.half, i / n),
      [y, z] = on(x);
    pts.push([x, y, z]);
  }
  for (let it = 0; it < 6; it++)
    for (let i = 1; i < n; i++) {
      const p = pts[i],
        y = (pts[i - 1][1] + pts[i + 1][1] + 2 * p[1]) / 4,
        z = (pts[i - 1][2] + pts[i + 1][2] + 2 * p[2]) / 4;
      if (room(p[0], y, z) >= Math.min(0.006, room(p[0], p[1], p[2]))) {
        p[1] = y;
        p[2] = z;
      }
    }
  //
  const box = { lo: [-0.1, -0.04, -0.04], hi: [0.1, 0.04, 0.04] };
  const S = [0, local.length >> 1, local.length - 1].map((i) => solid(cap.fill(local[i]), cap.I, box));
  const clear = (x, y, z, m) => {
    let d = m;
    for (const q of S) {
      if (q.inside(x, y, z)) return -q.dist(x, y, z, 0.02);
      d = Math.min(d, q.dist(x, y, z, d));
    }
    return d;
  };
  const sec = pts.map(([x, y, z]) => {
    const fits = (w, t) =>
      SECTION.every(([a, b]) => room(x, y + b * t, z + a * w) >= 0.0008) &&
      room(x, y, z + w * 0.5) >= 0.0008 &&
      room(x, y, z - w * 0.5) >= 0.0008;
    for (let k = 24; k > 1; k--) {
      const W = 0.0005 * k,
        Th = Math.min(0.006, Math.max(0.0006, W * 0.6));
      if (fits(W, Th)) return [W, Th];
    }
    return [0.0008, 0.0006];
  });
  const sm = sec.map((_, i) =>
    [0, 1].map((c) => {
      let m = 1;
      for (let d = -1; d <= 1; d++) m = Math.min(m, sec[clamp(i + d, 0, n)][c]);
      return m;
    }),
  );
  //
  const ring = (i, q) => {
    const [x, y, z] = pts[i],
      [w, t] = sm[i],
      [a, b] = SECTION[q];
    return [x, y + b * t, z + a * w];
  };
  const T3 = new Float32Array(12);
  const runClear = (i, m) => {
    let d = m;
    for (let q = 0; q < 6; q++) {
      [ring(i, q), ring(i, q + 1), ring(i + 1, q), ring(i + 1, q + 1)].forEach((p, r) => T3.set(p, r * 3));
      const fn = (x, y, z) => {
        if (d >= ROOM) d = clear(x, y, z, d);
      };
      over(T3, 0, 3, 6, STEP, fn);
      over(T3, 3, 9, 6, STEP, fn);
      if (d < ROOM) return d;
    }
    return d;
  };
  for (let it = 0; it < 12; it++) {
    let any = false;
    for (let i = 0; i < n; i++)
      if (runClear(i, ROOM + 0.001) < ROOM)
        for (const j of [i, i + 1])
          if (sm[j][0] > 0.0012) {
            sm[j] = [Math.max(0.0012, sm[j][0] * 0.88), Math.max(0.0007, sm[j][1] * 0.9)];
            any = true;
          }
    if (!any) break;
  }
  let least = 1;
  for (let i = 0; i < n; i++) least = Math.min(least, clear(...pts[i], 0.02));
  return { F, inv, pts, sec: sm, least };
}

/*                                                                                                */
function leg(a, d, b, n) {
  const L = dist(a, b),
    c1 = mad(a, d, clamp(0.012 + 0.5 * Math.max(0, dot(sub(b, a), d)), 0.012, 0.04)),
    flat = [a[0] - b[0], a[1] - b[1], 0];
  const c2 = add(mad(b, flat, 0.4), [0, 0, clamp(L * 0.25, 0.005, 0.03)]),
    out = [];
  for (let i = 1; i <= n; i++) {
    const u = i / n,
      v = 1 - u;
    out.push([0, 1, 2].map((k) => v * v * v * a[k] + 3 * v * v * u * c1[k] + 3 * v * u * u * c2[k] + u * u * u * b[k]));
  }
  return out;
}
const smooth1 = (A, r) =>
  A.map((_, i) => {
    let s = 0,
      w = 0;
    for (let d = -r; d <= r; d++) {
      const k = r + 1 - Math.abs(d);
      s += A[clamp(i + d, 0, A.length - 1)] * k;
      w += k;
    }
    return s / w;
  });

//
/* 
                                                                                                           
                                            
 */
export function contactPass(bag, crew, o = {}) {
  const { record, store, ...opts } = o;
  o = opts;
  const t00 = performance.now();
  const { raw, body, who, info, matrix } = crew,
    { model, keys, count, rec, plan, kind, weld } = bag;
  const nf = rec.nf,
    n3 = count * 3,
    I = model.mesh.indices;
  const movers = ['L', 'R'].map((s) => (raw.movers || []).find((m) => m?.id === `astro.${who}.glove${s}`));
  if (!movers.every((m) => m?.model?.mesh && m.deform)) return null;
  const G = movers.map((m, s) => ({
    m,
    read: reader(m),
    I: m.model.mesh.indices,
    cap: capped(m.model.mesh.positions, m.model.mesh.indices),
    side: s ? 'R' : 'L',
    frames: [],
    at: [],
  }));
  for (const [s, g] of G.entries()) {
    try {
      g.grip = body.gloves.gloves[g.side].solve(body.gloves.input(Math.min(2, plan.T.free[s] / 2), g.side)).grip;
    } catch {}
    if (!g.grip) return null;
  }
  const frames = Array.from({ length: nf }, (_, f) => fromMat(matrix(f / HZ)));
  const Pf = (f) => bag.P.subarray(f * n3, f * n3 + n3),
    Nf = (f) => bag.N.subarray(f * n3, f * n3 + n3);
  //
  const shareOf = (z) => smooth(-0.14, 0.06, z);
  const share = new Float32Array(count),
    rigid = new Map();
  for (let v = 0; v < count; v++) {
    if (kind[v] === 2) continue;
    const k = keys[v];
    share[v] = shareOf(k.p[2]);
    if (kind[v] === 1) {
      const id = k.group ?? k;
      if (!rigid.has(id)) rigid.set(id, []);
      rigid.get(id).push(v);
    }
  }
  const top = [];
  for (let i = 0; i < I.length; i += 3) {
    if (kind[I[i]] !== 2 && (share[I[i]] > 0 || share[I[i + 1]] > 0 || share[I[i + 2]] > 0))
      top.push(I[i], I[i + 1], I[i + 2]);
  }
  const TOP = Uint32Array.from(top);
  //
  const soft = body.suit?.soft,
    sleeves = [0, 1].map((s) => {
      const seg = soft?.segs?.find((q) => q.f === 'arm' && q.piece === 'arm' + (s ? 'R' : 'L'));
      if (!seg || !soft.idx) return null;
      let r0 = 0;
      while (r0 < seg.rows - 1 && seg.S[r0] < 0.27) r0++;
      const a = seg.base + r0 * seg.W,
        b = seg.base + seg.rows * seg.W,
        T = [];
      for (let i = 0; i < soft.idx.length; i += 3)
        if ([0, 1, 2].every((q) => soft.idx[i + q] >= a && soft.idx[i + q] < b))
          T.push(soft.idx[i] - a, soft.idx[i + 1] - a, soft.idx[i + 2] - a);
      return { seg, a, b, I: Uint32Array.from(T) };
    });
  const gear = ['L', 'R'].map((s) =>
    (raw.movers || []).filter(
      (m) =>
        m?.model?.mesh && String(m.id).startsWith(`astro.${who}.`) && new RegExp(`(forearm|wrist|arm)${s}$`).test(m.id),
    ),
  );
  const sbuf = soft ? new Float32Array(soft.P.length) : null;
  const sample = (s, f) => {
    const g = G[s],
      t = f / HZ;
    g.frames[f] = g.read(t);
    g.at[f] = rel(frames[f], (g.m.pose || g.m.at)(t));
  };
  const under = (s, f) => {
    const g = G[s],
      H = raster(field(HIGH), carry(g.frames[f], g.at[f]), g.I, true, 0.45),
      t = f / HZ,
      sl = sleeves[s];
    if (sl) {
      soft.pose(sl.seg, body.state(t).P, sbuf);
      raster(H, carry(sbuf.subarray(sl.a * 3, sl.b * 3), rel(frames[f], body.pose(t))), sl.I, true, 0.45);
    }
    for (const m of gear[s])
      raster(H, carry(m.model.mesh.positions, rel(frames[f], (m.pose || m.at)(t))), m.model.mesh.indices, true, 0.45);
    return H;
  };
  const needOf = (H, L, out = field(0)) => {
    for (let c = 0; c < NC; c++)
      if (H[c] < HIGH && L[c] > NONE) {
        const d = L[c] - H[c] + GAP;
        if (d > out[c]) out[c] = d;
      }
    return out;
  };
  const peak = (A) => {
    let m = 0;
    for (let c = 0; c < A.length; c++) if (A[c] > m) m = A[c];
    return m;
  };
  let flushes = 0;
  const flush = () => {
    for (let i = 0; i < 4; i++) body.state(-0.2 - (flushes++ % 50) * 0.003);
    for (const g of G) g.m.deform.flush?.();
  };
  const base = new Float32Array(n3);
  //
  const flank = new Float32Array(count);
  for (let v = 0; v < count; v++)
    if (kind[v] !== 2) {
      const [x, y, z] = keys[v].p;
      flank[v] =
        smooth(0.05, 0.22, y) *
        (1 - smooth(0.02, 0.17, z)) *
        smooth(-0.2, -0.05, z) *
        (1 - smooth(0.05, 0.3, Math.abs(x)));
    }
  let swell;
  const moved = new Float32Array(count),
    orig = Float32Array.from(bag.P);
  const apply = (f, D, final) => {
    const P = Pf(f),
      N = Nf(f);
    base.set(orig.subarray(f * n3, f * n3 + n3));
    for (let v = 0; v < count; v++) if (flank[v] > 0) base[v * 3 + 1] += flank[v] * swell[f];
    for (let v = 0; v < count; v++) {
      if (kind[v] !== 0) continue;
      const i = v * 3,
        d = share[v] > 0 ? look(D, base[i], base[i + 1]) * share[v] : 0;
      P[i] = base[i];
      P[i + 1] = base[i + 1];
      P[i + 2] = base[i + 2] - d;
      moved[v] = Math.min(1, Math.abs(d) / 0.01);
    }
    //
    for (const L of rigid.values()) {
      let x = 0,
        y = 0;
      for (const v of L) {
        x += base[v * 3];
        y += base[v * 3 + 1];
      }
      x /= L.length;
      y /= L.length;
      const w = share[L[0]],
        e = 0.025,
        at = (a, b) => look(D, a, b) * w;
      const gx = clamp((at(x + e, y) - at(x - e, y)) / (2 * e), -0.8, 0.8),
        gy = clamp((at(x, y + e) - at(x, y - e)) / (2 * e), -0.8, 0.8);
      let d = at(x, y);
      for (const v of L) {
        const i = v * 3,
          q = at(base[i], base[i + 1]) - gx * (base[i] - x) - gy * (base[i + 1] - y);
        d = Math.max(d, q - 0.002);
      }
      for (const v of L) {
        const i = v * 3;
        P[i] = base[i];
        P[i + 1] = base[i + 1];
        P[i + 2] = base[i + 2] - d - gx * (base[i] - x) - gy * (base[i + 1] - y);
        moved[v] = Math.min(1, Math.abs(d) / 0.01);
        if (final && (gx || gy)) {
          const a = N[i] + gx * N[i + 2],
            b = N[i + 1] + gy * N[i + 2],
            l = Math.hypot(a, b, N[i + 2]) || 1;
          N[i] = a / l;
          N[i + 1] = b / l;
          N[i + 2] /= l;
        }
      }
    }
    if (bag.guard) bag.guard(f, P, moved);
  };
  const shade = (fields) => {
    //
    const tri = [];
    for (let i = 0; i < I.length; i += 3)
      if (kind[I[i]] === 0) tri.push(weld[I[i]] * 3, weld[I[i + 1]] * 3, weld[I[i + 2]] * 3);
    const acc = new Float32Array(n3);
    for (let f = 0; f < nf; f++) {
      const P = Pf(f),
        N = Nf(f),
        D = fields[f];
      acc.fill(0);
      for (let i = 0; i < tri.length; i += 3) {
        const a = tri[i],
          b = tri[i + 1],
          c = tri[i + 2],
          ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        acc[a] += x;
        acc[a + 1] += y;
        acc[a + 2] += z;
        acc[b] += x;
        acc[b + 1] += y;
        acc[b + 2] += z;
        acc[c] += x;
        acc[c + 1] += y;
        acc[c + 2] += z;
      }
      for (let v = 0; v < count; v++) {
        if (kind[v] !== 0 || share[v] <= 0) continue;
        const i = v * 3,
          j = weld[v] * 3;
        const gx = look(D, P[i] + 0.015, P[i + 1]) - look(D, P[i] - 0.015, P[i + 1]),
          gy = look(D, P[i], P[i + 1] + 0.015) - look(D, P[i], P[i + 1] - 0.015);
        const w = smooth(0, 0.006, Math.hypot(gx, gy)) * share[v];
        if (w <= 0) continue;
        const l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1;
        if ((acc[j] * N[i] + acc[j + 1] * N[i + 1] + acc[j + 2] * N[i + 2]) / l < 0) continue;
        const x = lerp(N[i], acc[j] / l, w),
          y = lerp(N[i + 1], acc[j + 1] / l, w),
          z = lerp(N[i + 2], acc[j + 2] / l, w),
          m = Math.hypot(x, y, z) || 1;
        N[i] = x / m;
        N[i + 1] = y / m;
        N[i + 2] = z / m;
      }
    }
  };
  const edge = (j) => (j < C0 ? C0 - j : j > C1 ? j - C1 : 0);
  const hv = [[], []];
  for (let v = 0; v < count; v++) if (kind[v] === 2) hv[keys[v].h].push(v);
  /*                                         */
  const skin = (s, f, path, sec, acr, ac, ax) => {
    const P = Pf(f),
      N = Nf(f);
    //
    const run = mul(norm(sub(path[NH], path[0]), ax), 0.03);
    const T_ = path.map((p, j) => {
        const e = edge(j),
          r = e ? 3 : 1,
          v = sub(path[Math.min(NH, j + r)], path[Math.max(0, j - r)]);
        return norm(e ? mad(v, run, smooth(0, 4, e)) : v, ax);
      }),
      fr = new Array(NH + 1);
    const setF = (j, a) => {
      const t = T_[j];
      a = norm(perp(a, t), anyPerp(t));
      fr[j] = { p: path[j], a, n: cross(t, a), t };
    };
    for (let j = C0; j <= C1; j++) setF(j, acr);
    //
    for (const [j0, st] of [
      [C0, -1],
      [C1, 1],
    ])
      for (let e = 1; e <= HANDLE.leg; e++) {
        const j = j0 + st * e,
          prev = fr[j - st].a,
          want = perp(ac, T_[j]),
          l = len(want);
        setF(j, mix(norm(perp(prev, T_[j]), prev), want, 0.4 * smooth(0, 0.8, l)));
      }
    for (const v of hv[s]) {
      const k = keys[v],
        q = fr[k.j],
        i = v * 3,
        [w, th] = sec[k.j];
      const kw = k.grip || !inGrip(k.j) ? w : w * 0.8,
        kt = k.grip || !inGrip(k.j) ? th : th * 0.55;
      const nx_ = k.sy ? k.sx * 0.4 : Math.sign(k.sx),
        ny_ = k.sy,
        l = Math.hypot(nx_, ny_) || 1;
      for (let a = 0; a < 3; a++) {
        P[i + a] = q.p[a] + q.a[a] * k.sx * kw + q.n[a] * k.sy * kt;
        N[i + a] = k.cap ? k.cap * q.t[a] : (q.a[a] * nx_ + q.n[a] * ny_) / l;
      }
    }
  };
  //
  const pr = printer();
  pr.str(JSON.stringify([o, plan.T.free, nf, count, I.length, !!info?.layer?.set, !!info?.layer?.loosen, !!bag.guard]));
  for (let i = 0; i < I.length; i += 97) pr.int(I[i]);
  pr.arr(bag.P, 600);
  for (let s = 0; s < 2; s++) {
    const g = G[s];
    pr.int(g.I.length);
    pr.int(g.m.model.mesh.positions.length);
    for (let i = 0; i < g.I.length; i += 61) pr.int(g.I[i]);
    pr.arr(g.m.model.mesh.positions, 60);
    pr.arr([...g.grip.origin, ...g.grip.axis, ...g.grip.up, ...g.grip.forward]);
    pr.int(sleeves[s] ? sleeves[s].I.length : -1);
    for (const m of gear[s]) {
      pr.str(m.id);
      pr.int(m.model.mesh.indices.length);
      pr.arr(m.model.mesh.positions, 30);
    }
    const fo = Math.round(plan.T.free[s] * HZ);
    for (const f of [0, 15, 30, 50, 70, 90, 110, 125, fo - 3, fo, fo + 4, fo + 9, fo + 15, fo + 25, nf - 1].map((f) =>
      clamp(f, 0, nf - 1),
    )) {
      const t = f / HZ,
        A = rel(frames[f], (g.m.pose || g.m.at)(t));
      pr.arr([...A.p, ...A.x, ...A.z]);
      pr.arr(g.read(t), 150);
      const sl = sleeves[s];
      if ((sl && f % 2 === 0) || (sl && f === fo)) {
        soft.pose(sl.seg, body.state(t).P, sbuf);
        pr.arr(carry(sbuf.subarray(sl.a * 3, sl.b * 3), rel(frames[f], body.pose(t))), 45);
      }
      for (const m of gear[s]) pr.arr(rel(frames[f], (m.pose || m.at)(t)).p);
    }
  }
  const key = pr.done(),
    hit = !record && store !== false && stored().length ? find(key) : null;
  if (hit && hit.head.nf === nf && hit.head.nc === NC) {
    const { head, data } = hit;
    let at = 0;
    const take = (n) => Array.from(data.subarray(at, (at += n)));
    head.cores.forEach((c, s) => {
      if (c.loose) info.layer.loosen(s, c.loose);
    });
    const curves = head.lifts.map((A, s) => (A > 0 ? riseOf(A, plan.T.free[s], o.liftOpts) : null));
    curves.forEach((c, s) => {
      if (c) info.layer.set(s, c);
    });
    flush();
    swell = take(nf);
    const drop = Float32Array.from(take(nf)),
      need = [take(nf), take(nf)],
      fields = hit.fields();
    for (let f = 0; f < nf; f++) apply(f, fields[f], true);
    shade(fields);
    head.handles.forEach((k, s) => {
      for (let f = 0; f < nf; f++) {
        const acr = take(3),
          path = [],
          sec = [];
        for (let j = 0; j <= NH; j++) {
          path.push(take(3));
          sec.push(take(2));
        }
        skin(s, f, path, sec, acr, k.ac, k.ax);
      }
    });
    return {
      lifts: head.lifts.slice(),
      lift: liftOf(curves),
      need,
      drop,
      cores: head.cores.map((c) => ({ ...c })),
      faces: { ...head.faces },
      stored: true,
      key: key.hash,
      ms: performance.now() - t00,
    };
  }
  const lid = Array.from({ length: nf }, (_, f) => raster(field(NONE), Pf(f), TOP, false));
  //
  const cores = G.map((g, s) => {
    const f1 = Math.min(nf - 1, Math.floor(plan.T.free[s] * HZ)),
      at = [0.05, 0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 0.96, 0.99].map((u) => Math.round(u * f1));
    const fit = () =>
      fitCore(
        at.map((f) => g.read(f / HZ)),
        g.I,
        g.grip,
        g.cap,
      );
    let core = fit(),
      k = 0;
    if (info?.layer?.loosen && o.loosen !== false)
      for (const q of [1, 1.5]) {
        if (core.least >= (o.room ?? (q > 1 ? 0.004 : 0.005))) break;
        info.layer.loosen(s, q);
        flush();
        const c2 = fit();
        if (c2.least > core.least + 0.0004) {
          core = c2;
          k = q;
        } else {
          info.layer.loosen(s, k);
          flush();
        }
      }
    return { ...core, loose: k };
  });
  for (let s = 0; s < 2; s++) for (let f = 0; f < nf; f++) sample(s, f);
  const U = [0, 1].map((s) => Array.from({ length: nf }, (_, f) => under(s, f)));
  //
  const lifts = [0, 1].map((s) => {
    const t0 = plan.T.free[s],
      end = (nf - 1) / HZ,
      f0 = Math.floor(t0 * HZ);
    const need = U[s].map((H, f) => (f > f0 ? peak(needOf(H, lid[f])) : 0));
    if (!info?.layer?.set || o.lift === false) return { A: 0, at: () => 0, need };
    const C0_ = liftCurve(need, t0, end, o.liftOpts);
    let C = C0_;
    if (C.A <= 0) return { ...C, need };
    for (let it = 0; it < 3; it++) {
      info.layer.set(s, C.at);
      flush();
      let more = 0;
      for (let f = f0; f < nf; f++) {
        sample(s, f);
        U[s][f] = under(s, f);
        const t = f / HZ;
        if (t >= t0 + C.settle) more = Math.max(more, peak(needOf(U[s][f], lid[f])) / Math.max(0.5, C.at(t) / C.A));
      }
      if (more < 0.004 || C.A >= 0.085 || it === 2) break;
      C = C0_.scale(Math.min(0.085, C.A + more + 0.004) / C0_.A);
    }
    return { ...C, need };
  });
  const cols = [];
  const colsAt = (f) =>
    (cols[f] ||= G.map((g) => {
      const Q = carry(g.frames[f], g.at[f]),
        lo = [9, 9],
        hi = [-9, -9];
      for (let i = 0; i < Q.length; i += 3)
        for (let k = 0; k < 2; k++) {
          lo[k] = Math.min(lo[k], Q[i + k]);
          hi[k] = Math.max(hi[k], Q[i + k]);
        }
      return columns(Q, g.I, lo, hi);
    }));
  //
  const full = (j) => (inGrip(j) ? [0.021, 0.0075] : [0.018, 0.004]);
  const H_ = [0, 1].map((s) => {
    const g = G[s],
      t1 = plan.T.free[s],
      f1 = Math.min(nf - 1, Math.floor(t1 * HZ));
    const core = cores[s];
    const flip = dot(dirW(g.at[0], core.F.x), sub(bag.roots[s][1], bag.roots[s][0])) < 0;
    const cp = flip ? core.pts.slice().reverse() : core.pts,
      cs = flip ? core.sec.slice().reverse() : core.sec;
    const held = Array.from({ length: NH + 1 }, (_, j) => {
      const cap = (q) => [Math.min(q[0], 0.012), Math.min(q[1], 0.006)];
      if (j >= C0 && j <= C1) return cap(cs[j - C0]);
      const e = cap(j < C0 ? cs[0] : cs[cs.length - 1]),
        u = smooth(0, 5, j < C0 ? C0 - j : j - C1),
        F = full(j);
      return [lerp(e[0], F[0], u), lerp(e[1], F[1], u)];
    });
    const bar = (f) => {
      const A = g.at[f];
      return {
        pts: cp.map((p) => toW(A, toW(core.F, p))),
        ax: mul(dirW(A, core.F.x), flip ? -1 : 1),
        across: dirW(A, core.F.z),
      };
    };
    const fo = Math.min(nf - 1, Math.round((t1 + (o.leave ?? -0.03)) * HZ)),
      last = bar(fo);
    return { core, held, bar, fo, last };
  });
  //
  const hard = [],
    wide = [];
  for (let f = 0; f < nf; f++) {
    const N = needOf(U[1][f], lid[f], needOf(U[0][f], lid[f]));
    //
    const D = dilate(N, 2);
    hard.push(D);
    wide.push(blur(spread(coarse(D), o.reach ?? 0.13), 2, MX, MY));
  }
  const slow = hold(wide, MC, 5, 8);
  for (let f = 1; f < nf; f++)
    for (let c = 0; c < MC; c++) {
      const v = slow[f - 1][c] * Math.exp(-1 / HZ / 0.35);
      if (v > slow[f][c]) slow[f][c] = v;
    }
  const hardSlow = hold(hard.map(coarse), MC, 3, 3);
  const drop = new Float32Array(nf),
    fields = [],
    lost = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    const C = new Float32Array(MC);
    let deep = 0;
    for (let c = 0; c < MC; c++) {
      C[c] = Math.max(slow[f][c], hardSlow[f][c]);
      deep = Math.max(deep, C[c]);
    }
    drop[f] = deep;
    const far = blur(dilate(C, 4, MX, MY), 8, MX, MY),
      rim = new Float32Array(MC);
    for (let c = 0; c < MC; c++) rim[c] = Math.min(0.006, 0.12 * far[c]) * (1 - smooth(0, 0.012, C[c]));
    blur(rim, 4, MX, MY);
    const D = fine(C.map((v, c) => v - rim[c])),
      H = hard[f];
    for (let c = 0; c < NC; c++) {
      if (H[c] > 0 && D[c] < H[c]) D[c] = H[c];
      if (lid[f][c] > NONE) lost[f] += D[c] * CS * CS;
    }
    fields.push(D);
  }
  swell = smooth1(
    Array.from(lost, (v) => Math.min(0.03, ((o.keep ?? 0.6) * v) / 0.09)),
    6,
  );
  //
  const bodies = [],
    faces = { step: STEP, points: 0, fixed: 0, left: 0 };
  const bodiesAt = (f) =>
    (bodies[f] ||= G.flatMap((g, s) => {
      const L = [{ P: carry(g.frames[f], g.at[f]), I: g.I }],
        t = f / HZ,
        sl = sleeves[s];
      if (sl) {
        soft.pose(sl.seg, body.state(t).P, sbuf);
        L.push({ P: carry(sbuf.subarray(sl.a * 3, sl.b * 3), rel(frames[f], body.pose(t))), I: sl.I });
      }
      for (const m of gear[s])
        L.push({ P: carry(m.model.mesh.positions, rel(frames[f], (m.pose || m.at)(t))), I: m.model.mesh.indices });
      return L;
    }));
  const left = (f) => {
    const out = field(0),
      P = Pf(f);
    for (const b of bodiesAt(f))
      faces.points += beneath(P, TOP, b.P, b.I, GAP, (x, y, d) => {
        const i = clamp(Math.round((x - X0) / CS), 0, NX - 1),
          j = clamp(Math.round((y - Y0) / CS), 0, NY - 1),
          c = j * NX + i;
        if (d > out[c]) out[c] = d;
      });
    return out;
  };
  //
  const extra = [];
  for (let f = 0; f < nf; f++) {
    const D = Float32Array.from(fields[f]),
      X = field(0);
    apply(f, D);
    for (let it = 0; it < 3; it++) {
      const Nd = left(f);
      if (peak(Nd) < 0.0006) break;
      const E = dilate(Nd, 3);
      for (let c = 0; c < NC; c++)
        if (E[c] > 0) {
          D[c] += E[c] + 0.0005;
          X[c] += E[c] + 0.0005;
        }
      apply(f, D);
    }
    extra.push(blur(dilate(coarse(X), 1, MX, MY), 1, MX, MY));
  }
  const extraS = hold(extra, MC, 6, 6);
  for (let f = 0; f < nf; f++) {
    const D = fields[f],
      X = fine(extraS[f]);
    for (let c = 0; c < NC; c++) D[c] += X[c];
    apply(f, D);
    for (let it = 0; it < 5; it++) {
      const Nd = left(f),
        m = peak(Nd);
      if (m < 0.0008) break;
      if (it === 4) {
        faces.left = Math.max(faces.left, m);
        break;
      }
      faces.fixed++;
      const E = dilate(Nd, 2);
      for (let c = 0; c < NC; c++) if (E[c] > 0) D[c] += E[c] + 0.0004;
      apply(f, D);
    }
    apply(f, D, true);
  }
  shade(fields);
  //
  //
  const hI = [[], []],
    hG = [[], []];
  for (let t = 0; t < I.length; t += 3) {
    const k = keys[I[t]];
    if (kind[I[t]] !== 2) continue;
    (k.grip ? hG : hI)[k.h].push(I[t], I[t + 1], I[t + 2]);
  }
  const solids = [],
    solidAt = (f, s) => {
      const L = (solids[f] ||= []);
      if (!L[s]) {
        const g = G[s],
          Q = bodiesAt(f)[s * (bodiesAt(f).length / 2)].P;
        L[s] = { Q, I: g.I, S: solid(g.cap.fill(Q), g.cap.I), box: bounds(Q, g.I, 0.004) };
      }
      return L[s];
    };
  faces.handle = 0;
  faces.handleLeft = 0;
  const after = Array.from({ length: nf }, (_, f) => raster(field(NONE), Pf(f), TOP, false));
  const near = (H, x, y, r, low) => {
    let m = low ? HIGH : NONE;
    const i = Math.round((x - X0) / CS),
      j = Math.round((y - Y0) / CS);
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) {
        const p = i + a,
          q = j + b;
        if (p >= 0 && q >= 0 && p < NX && q < NY) {
          const v = H[q * NX + p];
          if (low ? v < m : v > m) m = v;
        }
      }
    return m;
  };
  const kept = [];
  for (let s = 0; s < 2; s++) {
    const h = H_[s];
    const rootAt = (f, r) => {
      const p = add(r, rec.sample(f, r));
      p[2] -= look(fields[f], p[0], p[1]) * shareOf(r[2]);
      return p;
    };
    const lay = (f, b) => {
      const A = rootAt(f, bag.roots[s][0]),
        B = rootAt(f, bag.roots[s][1]);
      return [
        ...leg(b.pts[0], mul(b.ax, -1), A, HANDLE.leg).reverse(),
        ...b.pts,
        ...leg(b.pts[b.pts.length - 1], b.ax, B, HANDLE.leg),
      ];
    };
    const restAt = (f) => {
      const a = rootAt(f, bag.roots[s][0]),
        b = rootAt(f, bag.roots[s][1]),
        old = bag.handlePts(s, a, b, a, 0, f / HZ);
      const pts = Array.from({ length: NH + 1 }, (_, j) => {
        const x = restU(j) * (old.length - 1),
          i = Math.min(old.length - 2, x | 0);
        return mix(old[i], old[i + 1], x - i);
      });
      const up = pts.map((p, j) => {
        const z = near(after[f], p[0], p[1], 2, false);
        return z > NONE ? Math.max(0, z + 0.01 - p[2]) : 0;
      });
      const us = smooth1(
        up.map((_, j) => Math.max(...up.slice(Math.max(0, j - 4), j + 5))),
        4,
      );
      return pts.map((p, j) => [p[0], p[1], p[2] + us[j] * smooth(0, 6, Math.min(j, NH - j))]);
    };
    const ac = dot(h.last.across, bag.across[s]) < 0 ? mul(bag.across[s], -1) : bag.across[s];
    const to = h.fo / HZ,
      fall = o.fall ?? 0.6,
      mid = h.last.pts[HANDLE.core >> 1];
    const paths = [],
      secs = [],
      acr = [];
    //
    const ride = new Array(nf).fill(0),
      h0 = mid[2] - near(after[h.fo], mid[0], mid[1], 2, false);
    for (let f = h.fo + 1; f < nf; f++) {
      const t = f / HZ,
        fl = near(after[f], mid[0], mid[1], 2, false);
      ride[f] = fl + lerp(h0, 0.012, ease(to + 0.05, to + 0.6, t)) - mid[2];
    }
    const rs = smooth1(ride, 4);
    for (let f = 0; f < nf; f++) {
      const t = f / HZ,
        grow = ease(to + 0.35, to + 0.4 + fall, t);
      secs.push(
        h.held.map((q, j) => {
          const F = full(j);
          return grow > 0 ? [lerp(q[0], F[0], grow), lerp(q[1], F[1], grow)] : q;
        }),
      );
      if (f <= h.fo) {
        const b = h.bar(f);
        paths.push(lay(f, b));
        acr.push(b.across);
        continue;
      }
      const u = ease(to + 0.2, to + 0.2 + fall, t),
        rest = restAt(f),
        dz = rs[f] * smooth(h.fo, h.fo + 5, f);
      const now = lay(f, { ...h.last, pts: h.last.pts.map((p) => [p[0], p[1], p[2] + dz]) });
      paths.push(now.map((p, j) => mix(p, rest[j], u)));
      acr.push(norm(mix(h.last.across, ac, u)));
    }
    //
    const free = (f, j) => f > h.fo || j < C0 || j > C1;
    const spansAt = (f, p, r) => {
      const S = [];
      for (const c of colsAt(f)) {
        const q = c.at(p[0], p[1], r);
        for (let k = 0; k < q.length; k++) S.push(q[k]);
      }
      return S;
    };
    const off = paths.map(() => new Float32Array(NH + 1)),
      SP = paths.map(() => []);
    const pad = (f, j) => lerp(0.001, 0.003, Math.max(smooth(0, 4, edge(j)), smooth(h.fo + 4, h.fo + 14, f)));
    for (let f = 0; f < nf; f++)
      for (let j = 1; j < NH; j++) {
        if (!free(f, j)) continue;
        const p = paths[f][j],
          [w, th] = secs[f][j],
          m = pad(f, j);
        const S = (SP[f][j] = spansAt(f, p, w * 0.7 + m));
        if (!S.length) continue;
        off[f][j] = Math.max(0, p[2] - clearZ(S, p[2], th + m, 1e9));
      }
    //
    const wideP = off.map((O, f) =>
      O.map((_, j) => {
        let d = 0;
        for (let e = -6; e <= 6; e++) d = Math.max(d, O[clamp(j + e, 0, NH)] * (1 - (e / 8) ** 2));
        return d;
      }),
    );
    const dn = hold(wideP, NH + 1, 6, 6),
      sec_ = (f, j) => secs[f][j][1];
    const D = paths.map((path, f) => {
      const out = new Float32Array(NH + 1);
      for (let j = 1; j < NH; j++) {
        if (!free(f, j)) continue;
        let d =
          dn[f][j] * Math.max(smooth(0, 4, edge(j)), smooth(h.fo, h.fo + 10, f)) * smooth(0, 3, Math.min(j, NH - j));
        const S = SP[f][j],
          p = path[j];
        let z = p[2] - d;
        if (S && S.length) {
          const q = clearZ(S, z, sec_(f, j) + 0.0005, 1.5);
          if (Math.abs(q - z) < 0.006) z = q;
        }
        out[j] = z - p[2];
      }
      return out;
    });
    const K = paths.map(() => new Float32Array(NH + 1).fill(1));
    const pathOf = (f) => paths[f].map((p, j) => [p[0], p[1], p[2] + D[f][j]]),
      secOf = (f) => secs[f].map(([w, th], j) => [w * K[f][j], th * Math.max(0.5, K[f][j])]);
    const emit = (f) => skin(s, f, pathOf(f), secOf(f), acr[f], ac, h.last.ax);
    //
    const measure = (f, least) => {
      const P = Pf(f),
        hit = new Float32Array(NH + 1),
        up = new Float32Array(NH + 1);
      let worst = 0;
      //
      const mark = (j0, j1, d, x, y, z) => {
        const S = spansAt(f, [x, y], 0.004);
        for (const j of [j0, j1]) {
          const c = paths[f][j][2] + D[f][j],
            r = sec_(f, j) + 0.003;
          const dz = Math.max(d + 0.002, S.length ? c - clearZ(S, Math.min(c, z), r, 1e9) : 0);
          if (d > hit[j]) hit[j] = d;
          if (dz > up[j]) up[j] = dz;
        }
        if (d > worst) worst = d;
      };
      for (let g = 0; g < 2; g++) {
        const B = solidAt(f, g);
        for (const T of [hG[s], hI[s]]) {
          const L = within(P, T, B.box);
          if (!L.length) continue;
          probe(P, L, B.S, least, (x, y, z, d, t, M) => mark(keys[M[t]].j, keys[M[t + 2]].j, d, x, y, z));
          const H = solid(P, T, B.box, 0.004);
          if (H.none) continue;
          probe(B.Q, B.I, H, least, (x, y, z, d) => {
            const t = H.out.hit;
            if (t >= 0) mark(keys[T[t]].j, keys[T[t + 2]].j, d, x, y, z);
          });
        }
      }
      return { hit, up, worst };
    };
    for (let f = 0; f < nf; f++) emit(f);
    //
    const down = paths.map(() => new Float32Array(NH + 1)),
      thin = paths.map(() => new Float32Array(NH + 1));
    const movable = (f, j) => j > 1 && j < NH - 1 && (f > h.fo + 1 || edge(j) > 1);
    let any = false;
    for (let f = 0; f < nf; f++) {
      const M = measure(f, 0.0012);
      if (!M.worst) continue;
      any = true;
      faces.handle = Math.max(faces.handle, M.worst);
      for (let j = 0; j <= NH; j++) {
        if (!M.hit[j]) continue;
        for (let e = -4; e <= 4; e++) {
          const q = clamp(j + e, 0, NH),
            w = 1 - (e / 6) ** 2;
          if (movable(f, j) && M.hit[j] > 0.0016) down[f][q] = Math.max(down[f][q], Math.min(0.06, M.up[j]) * w);
          else if (Math.abs(e) <= 2) thin[f][q] = Math.max(thin[f][q], 0.4 * w);
        }
      }
    }
    if (any) {
      const dn2 = hold(down, NH + 1, 5, 5),
        th2 = hold(thin, NH + 1, 6, 6);
      for (let f = 0; f < nf; f++) {
        for (let j = 0; j <= NH; j++) {
          const w = Math.max(smooth(1, 4, edge(j)), smooth(h.fo, h.fo + 6, f)) * smooth(0, 3, Math.min(j, NH - j));
          D[f][j] -= dn2[f][j] * w;
          K[f][j] = 1 - th2[f][j];
        }
        emit(f);
      }
      //
      for (let f = 0; f < nf; f++)
        for (let it = 0; it < 6; it++) {
          const M = measure(f, 0.0012);
          if (!M.worst) break;
          if (it === 5) {
            let w = M.worst;
            if (w > 0.0015) {
              //
              const W = M.hit.map((_, j) => {
                let m = 0;
                for (let e = -5; e <= 5; e++)
                  if (M.hit[clamp(j + e, 0, NH)]) m = Math.max(m, 1 - Math.max(0, Math.abs(e) - 1) / 5);
                return movable(f, j) ? m : 0;
              });
              const D0 = D[f].slice(),
                P0 = paths[f],
                side = norm([h.last.across[0], h.last.across[1], 0]);
              const put = (a, b) => {
                paths[f] = P0.map((p, j) => mad(p, side, a * W[j]));
                for (let j = 0; j <= NH; j++) D[f][j] = D0[j] + b * W[j];
                emit(f);
              };
              let best = [0, 0];
              search: for (const r of [0.006, 0.012, 0.02, 0.03, 0.045])
                for (const [a, b] of [
                  [0, -1],
                  [1, 0],
                  [-1, 0],
                  [0.7, -0.7],
                  [-0.7, -0.7],
                  [0, 1],
                ]) {
                  put(a * r, b * r);
                  const q = measure(f, 0.0012).worst;
                  if (q < w) {
                    w = q;
                    best = [a * r, b * r];
                  }
                  if (w <= 0.0012) break search;
                }
              put(...best);
            }
            faces.handleLeft = Math.max(faces.handleLeft, w);
            break;
          }
          const add_ = new Float32Array(NH + 1);
          for (let j = 0; j <= NH; j++) {
            if (!M.hit[j]) continue;
            const go = movable(f, j) && it < 4 && (M.hit[j] > 0.0016 || it > 1);
            if (go)
              for (let e = -3; e <= 3; e++) {
                const q = clamp(j + e, 0, NH),
                  v = Math.min(0.04, M.up[j]) * [1, 1, 0.7, 0.4][Math.abs(e)];
                if (movable(f, q) && v > add_[q]) add_[q] = v;
              }
            for (let e = -1; e <= 1; e++) {
              const q = clamp(j + e, 0, NH);
              K[f][q] = Math.max(0.25, K[f][q] * (go ? 0.85 : 0.65));
            }
          }
          for (let j = 0; j <= NH; j++) D[f][j] -= add_[j];
          emit(f);
        }
    }
    kept.push({ pathOf, secOf, acr, ac, ax: h.last.ax });
  }
  const liftsA = lifts.map((l) => l.A),
    coreInfo = H_.map((h) => ({ least: h.core.least, loose: h.core.loose })),
    need = lifts.map((l) => l.need);
  if (record) {
    const data = [...swell, ...drop, ...need[0], ...need[1]];
    for (const k of kept)
      for (let f = 0; f < nf; f++) {
        data.push(...k.acr[f]);
        for (let j = 0; j <= NH; j++) data.push(...k.pathOf(f)[j], ...k.secOf(f)[j]);
      }
    record({
      head: {
        hash: key.hash,
        digest: key.digest,
        nf,
        nc: NC,
        lifts: liftsA,
        cores: coreInfo,
        faces: { ...faces },
        handles: kept.map((k) => ({ ac: k.ac, ax: k.ax })),
      },
      sig: key.sig,
      fields,
      nc: NC,
      data: Float32Array.from(data),
    });
  }
  return {
    lifts: liftsA,
    lift: liftOf(liftsA.map((A, s) => (A > 0 ? riseOf(A, plan.T.free[s], o.liftOpts) : null))),
    need,
    drop,
    cores: coreInfo,
    faces,
    stored: false,
    key: key.hash,
    ms: performance.now() - t00,
  };
}
