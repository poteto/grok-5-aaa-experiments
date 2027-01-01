import * as __L1 from '../../../lib/l1snap.js';

import { clamp, lerp, smooth, norm, sub, add, mad, mul, dot, len } from './math.js';
import { readCage, projector, pieces, ribbonGrid } from './cage.js';
import { unfold, Canvas } from './folds.js';
import { lay } from './layout.js';
import { fit as x13fit } from './x13cargo-fit.js';
export const AO0 = 0.1,
  AO1 = 0.8,
  SH0 = -0.5,
  SH1 = 1.0;
export const encode = (s) => AO0 + ((AO1 - AO0) * (clamp(s, SH0, SH1) - SH0)) / (SH1 - SH0);
const GC = 0.025,
  GN = 56,
  GO = 28;
let GH = null;
/*                                                                  */
function cloud(Q) {
  if (!Q.length) {
    const e = (x, y, z, nx, ny, nz, best) => best;
    e.done = () => {};
    return e;
  }
  const H = (GH ||= new Int32Array(GN * GN * GN).fill(-1)),
    n = Q.length / 3,
    next = new Int32Array(n),
    used = new Int32Array(n);
  const ix = (v) => {
    const i = Math.floor(v / GC) + GO;
    return i < 0 ? 0 : i >= GN ? GN - 1 : i;
  };
  const lo = [GN, GN, GN],
    hi = [-1, -1, -1];
  for (let m = 0; m < n; m++) {
    const i = m * 3,
      a = ix(Q[i]),
      b = ix(Q[i + 1]),
      c = ix(Q[i + 2]),
      k = (a * GN + b) * GN + c;
    if (a < lo[0]) lo[0] = a;
    if (a > hi[0]) hi[0] = a;
    if (b < lo[1]) lo[1] = b;
    if (b > hi[1]) hi[1] = b;
    if (c < lo[2]) lo[2] = c;
    if (c > hi[2]) hi[2] = c;
    next[m] = H[k];
    H[k] = m;
    used[m] = k;
  }
  const fn = (x, y, z, nx, ny, nz, best) => {
    const a0 = ix(x),
      b0 = ix(y),
      c0 = ix(z),
      R = Math.ceil(best / GC);
    let b2 = best * best;
    if (a0 + R < lo[0] || a0 - R > hi[0] || b0 + R < lo[1] || b0 - R > hi[1] || c0 + R < lo[2] || c0 - R > hi[2])
      return best;
    const flat = nx === 0 && ny === 0 && nz === 0;
    for (let r = 0; r <= R; r++) {
      const lim = (r - 1) * GC;
      if (r > 1 && lim * lim > b2) break;
      const aL = Math.max(lo[0], a0 - r),
        aH = Math.min(hi[0], a0 + r),
        bL = Math.max(lo[1], b0 - r),
        bH = Math.min(hi[1], b0 + r),
        cL = Math.max(lo[2], c0 - r),
        cH = Math.min(hi[2], c0 + r);
      for (let a = aL; a <= aH; a++)
        for (let b = bL; b <= bH; b++) {
          const rim = !r || a === a0 - r || a === a0 + r || b === b0 - r || b === b0 + r,
            row = (a * GN + b) * GN;
          for (let c = cL; c <= cH; c++) {
            if (!rim && c !== c0 - r && c !== c0 + r) {
              c = c0 + r - 1;
              continue;
            }
            for (let m = H[row + c]; m >= 0; m = next[m]) {
              const i = m * 3,
                dx = Q[i] - x,
                dy = Q[i + 1] - y,
                dz = Q[i + 2] - z;
              let q = dx * dx + dy * dy + dz * dz;
              if (flat) {
                if (q < b2) b2 = q;
                continue;
              }
              if (q > b2 * 2) continue;
              const h = dx * nx + dy * ny + dz * nz;
              if (h < 0) q -= 0.5 * h * h;
              if (q < b2) b2 = q;
            }
          }
        }
    }
    return Math.sqrt(b2);
  };
  fn.done = () => {
    for (let m = 0; m < n; m++) H[used[m]] = -1;
  };
  return fn;
}
function blur(A, W, H, r, passes = 2) {
  let a = Float32Array.from(A),
    b = new Float32Array(A.length);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < H; j++) {
      let s = 0;
      const o = j * W;
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, W - 1)];
      for (let i = 0; i < W; i++) {
        b[o + i] = s / (2 * r + 1);
        s += a[o + Math.min(W - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < W; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[clamp(j, 0, H - 1) * W + i];
      for (let j = 0; j < H; j++) {
        a[j * W + i] = s / (2 * r + 1);
        s += b[Math.min(H - 1, j + r + 1) * W + i] - b[Math.max(0, j - r) * W + i];
      }
    }
  }
  return a;
}
/*                                                                       */
function splat(C, G, UV, chans, fill) {
  const { W, H, n, st } = C,
    out = chans.map(() => new Float32Array(n).fill(NaN)),
    hit = new Uint8Array(n);
  for (const f of G.faces) {
    if (f.key === 5) continue;
    for (let t = 0; t < f.I.length; t += 3) {
      const a = f.I[t],
        b = f.I[t + 1],
        c = f.I[t + 2];
      const ax = (UV[a * 2] - C.x0) / st,
        ay = (UV[a * 2 + 1] - C.y0) / st,
        bx = (UV[b * 2] - C.x0) / st,
        by = (UV[b * 2 + 1] - C.y0) / st,
        cx = (UV[c * 2] - C.x0) / st,
        cy = (UV[c * 2 + 1] - C.y0) / st;
      const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(ar) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        i1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))),
        j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
        j1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          let w1 = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / ar,
            w2 = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / ar,
            w0 = 1 - w1 - w2;
          const e = -0.08;
          if (w0 < e || w1 < e || w2 < e) continue;
          const k = j * W + i,
            inside = w0 >= 0 && w1 >= 0 && w2 >= 0;
          if (hit[k] === 2 || (hit[k] && !inside)) continue;
          w0 = Math.max(0, w0);
          w1 = Math.max(0, w1);
          w2 = Math.max(0, w2);
          const s = w0 + w1 + w2;
          for (let q = 0; q < chans.length; q++) {
            const A = chans[q];
            out[q][k] = (A[a] * w0 + A[b] * w1 + A[c] * w2) / s;
          }
          hit[k] = inside ? 2 : 1;
        }
    }
  }
  for (let p = 0; p < 6; p++) {
    const nh = hit.slice();
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const k = j * W + i;
        if (hit[k]) continue;
        const m = hit[k - 1] ? k - 1 : hit[k + 1] ? k + 1 : hit[k - W] ? k - W : hit[k + W] ? k + W : -1;
        if (m < 0) continue;
        for (const A of out) A[k] = A[m];
        nh[k] = 1;
      }
    hit.set(nh);
  }
  out.forEach((A, q) => {
    for (let k = 0; k < n; k++) if (!hit[k]) A[k] = fill[q];
  });
  return { out, hit };
}
export function driveCurves(S) {
  const n = S.load.length,
    hz = S.hz,
    A = new Float32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, S.press[i]);
  let topL = 0;
  for (let i = 0; i < n; i++) topL = Math.max(topL, S.load[i]);
  if (top < 1e-3 && topL < 1e-3) {
    for (let i = 0; i < n; i++) {
      const t = i / hz;
      let f = S.frames[0];
      for (const g of S.frames) if (Math.abs(g.t - t) < Math.abs(f.t - t)) f = g;
      A[i] = clamp(((f?.temp || 0) / 400) * 1.2);
    }
  } else
    for (let i = 0; i < n; i++) {
      const p = top > 1e-3 ? S.press[i] / top : 0,
        l = topL > 1e-3 ? S.load[i] / topL : 0;
      A[i] = clamp(Math.max(p * 1.25, l * 1.1));
    }
  const B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      w = 0;
    for (let k = -3; k <= 3; k++) {
      const q = clamp(i + k, 0, n - 1),
        ww = 4 - Math.abs(k);
      s += A[q] * ww;
      w += ww;
    }
    B[i] = s / w;
  }
  return curve(B, hz);
}

export const curve = (B, hz) => {
  const n = B.length;
  const f = (t) => {
    const x = clamp(t * hz, 0, n - 1),
      i = Math.min(n - 2, x | 0);
    return n < 2 ? 1 : lerp(B[i], B[i + 1], x - i);
  };
  f.B = B;
  f.hz = hz;
  return f;
};
/*                                                                                          */
export function strength(o = {}) {
  const s = clamp(+(o.strength ?? globalThis.__cfg?.formStrength ?? 1) || 1, 0, 2),
    x = s - 1,
    g = (k) => Math.max(0, 1 + x * k);
  return {
    ...o,
    strength: s,
    amp: (o.amp ?? 1) * g(0.9),
    fine: (o.fine ?? 1) * g(0.6),
    lumps: (o.lumps ?? 0.8) * g(0.8),
    rim: (o.rim ?? 0.9) * g(0.7),
    sh: (o.sh ?? 0.3) * g(0.3),
    normals: (o.normals ?? 1.3) * g(0),
    raise: (o.raise ?? 0.003) * g(0.8),
    buckle: (o.buckle ?? 1) * g(1),
  };
}
export function buildBag(model, S, lib, o = {}) {
  o = strength(o);
  const T0 = performance.now(),
    tm = {};
  let tl = T0;
  const lap = (k) => {
    const t = performance.now();
    tm[k] = Math.round(t - tl);
    tl = t;
  };
  const G = readCage(model);
  if (!G || !S?.frames?.length) return null;
  const { M, nv, c } = G,
    P = M.positions,
    N = M.normals;
  const proj = projector(G, lib.locator),
    U = unfold(c);
  const drive = driveCurves(S),
    MIN = o.min ?? 0.3;
  let ref = S.frames[0];
  {
    const T = S.T,
      at = o.at ?? (T && T.hit != null && T.off != null ? lerp(T.hit, T.off, 0.65) : null);
    let best = -1e9;
    for (const f of S.frames) {
      const sc = at != null ? -Math.abs(f.t - at) : drive(f.t);
      if (sc > best + 1e-6) {
        best = sc;
        ref = f;
      }
    }
  }
  const sun = ref.sun;
  const UV = new Float32Array(nv * 2),
    tmp = [0, 0];
  const shellV = [];
  for (const f of G.faces)
    for (const v of f.V) {
      shellV.push(v);
      U.to(G.Q[v * 3], G.Q[v * 3 + 1], G.Q[v * 3 + 2], tmp);
      UV[v * 2] = tmp[0];
      UV[v * 2 + 1] = tmp[1];
    }
  let grips = S.grips.map((g) => {
    const r = proj(g.p[0], g.p[1], c[2] + 0.02);
    return [r.q[0], r.q[1]];
  });
  if (grips.length < 2)
    grips = [
      [-0.39 * c[0], 0.05 * c[1]],
      [0.45 * c[0], -0.23 * c[1]],
    ];
  const C = new Canvas(U.ext, o.cell ?? 0.0035);
  const pin = new Float32Array(C.n),
    obst = new Float32Array(C.n),
    soft = new Float32Array(C.n);
  const stamp = (A, x, y, r, val = 1) => {
    const i0 = Math.max(0, Math.floor((x - r - C.x0) / C.st)),
      i1 = Math.min(C.W - 1, Math.ceil((x + r - C.x0) / C.st)),
      j0 = Math.max(0, Math.floor((y - r - C.y0) / C.st)),
      j1 = Math.min(C.H - 1, Math.ceil((y + r - C.y0) / C.st));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        if (Math.hypot(C.x0 + i * C.st - x, C.y0 + j * C.st - y) <= r) {
          const k = j * C.W + i;
          if (val > A[k]) A[k] = val;
        }
  };
  const stampTri = (I, A, r, val, ob) => {
    const cache = new Map(),
      at = (v) => {
        let q = cache.get(v);
        if (q === undefined) {
          const pr = proj(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          q =
            pr.f.key === 5
              ? null
              : [...U.to(...pr.q), N[v * 3] * pr.n[0] + N[v * 3 + 1] * pr.n[1] + N[v * 3 + 2] * pr.n[2]];
          cache.set(v, q);
        }
        return q;
      };
    for (let t = 0; t < I.length; t += 3) {
      const a0 = at(I[t]);
      if (a0 && a0[2] < -0.3) continue;
      const a = at(I[t]),
        b = at(I[t + 1]),
        d = at(I[t + 2]);
      if (!a || !b || !d) continue;
      const l = Math.max(
        Math.hypot(a[0] - b[0], a[1] - b[1]),
        Math.hypot(a[0] - d[0], a[1] - d[1]),
        Math.hypot(b[0] - d[0], b[1] - d[1]),
      );
      if (l > 0.3) continue;
      const n = Math.max(1, Math.ceil(l / 0.006));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n,
            v = j / n,
            x = a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v,
            y = a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v;
          stamp(A, x, y, r, val);
          if (ob) stamp(obst, x, y, 0.004, ob);
        }
    }
  };
  const ribbons = [],
    straps = [];
  for (const O of G.others) {
    if (O.role === 'web' || O.role === 'zip') {
      for (const pc of pieces(O.I, nv)) {
        const g = ribbonGrid(G, pc, O.role === 'zip');
        const R = { O, pc, g, mode: 'ride' };
        if (g) {
          const mid = g.mid;
          R.pr = [];
          for (let j = 0; j < g.rows; j++) {
            const v = g.base + j * g.cols + mid;
            R.pr.push(proj(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
          }
          const xs = R.pr.map((r) => r.q[0]),
            ys = R.pr.map((r) => r.q[1]),
            zs = R.pr.map((r) => r.q[2]);
          const span = (A) => Math.max(...A) - Math.min(...A),
            far = Math.max(...R.pr.map((r) => r.d));
          if (far > 0.04) R.mode = 'keep';
          else if (O.role === 'web' && span(xs) < 0.03 && span(zs) > c[2]) {
            R.mode = 'girth';
            straps.push(xs.reduce((a, b) => a + b, 0) / xs.length);
          } else if (
            O.role === 'web' &&
            span(xs) > c[0] &&
            span(zs) < 0.02 &&
            zs[0] > c[2] - 0.01 &&
            Math.max(...ys.map(Math.abs)) < c[1] - 0.03
          )
            R.mode = 'cross';
          void ys;
        }
        ribbons.push(R);
        if (!g && pc.I.length < 120) {
          R.mode = 'cap';
          continue;
        }
        if (R.mode === 'girth') stampTri(pc.I, pin, 0.005, 1, 0.004);
        else if (R.mode === 'cross') stampTri(pc.I, soft, 0.005, 0.35, 0.003);
        else if (R.mode === 'ride' && !g) stampTri(pc.I, pin, 0.005, 1, 0.004);
        else if (R.mode === 'ride') stampTri(pc.I, soft, 0.005, 0.4, 0.002);
      }
    } else if (O.role === 'label') stampTri(O.I, pin, 0.012, 1, 0.002);
    else if (O.role === 'fixed') {
      const seen = new Set();
      for (const v of O.I) {
        const k = `${Math.round(P[v * 3] / 0.015)},${Math.round(P[v * 3 + 1] / 0.015)},${Math.round(P[v * 3 + 2] / 0.015)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const pr = proj(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        if (pr.f.key === 5 || pr.d > 0.05) continue;
        const q = U.to(...pr.q);
        stamp(pin, q[0], q[1], 0.012, 1);
        stamp(obst, q[0], q[1], 0.008, 0.004);
      }
    }
  }
  lap('cover');
  {
    const id = new Int32Array(nv).fill(-1),
      key = new Map(),
      rep = [];
    for (const v of shellV) {
      const k = `${Math.round(G.Q[v * 3] * 5000)},${Math.round(G.Q[v * 3 + 1] * 5000)},${Math.round(G.Q[v * 3 + 2] * 5000)}`;
      let g = key.get(k);
      if (g === undefined) {
        key.set(k, (g = rep.length));
        rep.push(v);
      }
      id[v] = g;
    }
    const nb = rep.map(() => new Set());
    for (const f of G.faces)
      for (let t = 0; t < f.I.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const a = id[f.I[t + k]],
            b = id[f.I[t + ((k + 1) % 3)]];
          nb[a].add(b);
          nb[b].add(a);
        }
    G.weld = id;
    G.rep = rep;
    G.NB = nb.map((s) => [...s]);
  }
  const FAR = 0.08,
    touch = new Float32Array(nv).fill(FAR),
    room = new Float32Array(nv).fill(FAR),
    roomD = new Float32Array(nv).fill(FAR);
  const reps = G.rep.filter((v) => G.Q[v * 3 + 2] > -c[2] + 1e-5);
  const freeV = [];
  for (const O of G.others)
    if (O.role === 'free') {
      const s = new Set(O.I);
      let q = 0;
      for (const v of s) if (q++ % 3 === 0) freeV.push(v);
    }
  const hand = new Float32Array(nv).fill(FAR);
  const anyBody = S.frames.some((f) => f.glove.length + f.arm.length > 0);
  const hp = new Float32Array(freeV.length * 3),
    upper = reps.filter((v) => P[v * 3 + 2] > -0.08);
  S.frames.forEach((f, fi) => {
    const w = MIN + (1 - MIN) * drive(f.t),
      mg = f.fast ? 0.01 : 0.004;
    const body = new Float32Array(f.glove.length + f.arm.length);
    body.set(f.glove);
    body.set(f.arm, f.glove.length);
    let D = cloud(body);
    for (const v of upper) {
      if (touch[v] < 0.005) continue;
      const i = v * 3,
        x = f.P[i],
        y = f.P[i + 1],
        z = f.P[i + 2];
      let d = D(x, y, z, f.N[i], f.N[i + 1], f.N[i + 2], Math.min(FAR, touch[v] + mg));
      if (!anyBody && f.arms)
        for (const [a, b] of f.arms) {
          const ab = sub(b, a),
            u = clamp(dot(sub([x, y, z], a), ab) / (dot(ab, ab) || 1));
          d = Math.min(d, Math.max(0, len(sub([x, y, z], mad(a, ab, u))) - 0.08));
        }
      if (d < FAR) {
        d = Math.max(0, d - mg);
        if (d < touch[v]) touch[v] = d;
      }
    }
    D.done();
    if (fi % 5 === 2 && freeV.length) {
      freeV.forEach((v, i) => {
        hp[i * 3] = f.P[v * 3];
        hp[i * 3 + 1] = f.P[v * 3 + 1];
        hp[i * 3 + 2] = f.P[v * 3 + 2];
      });
      D = cloud(hp);
      for (const v of upper) {
        const i = v * 3;
        if (f.P[i + 2] < 0.05) continue;
        const h = D(f.P[i], f.P[i + 1], f.P[i + 2], 0, 0, 1, Math.min(0.05, hand[v]));
        if (h < 0.05 && h < hand[v]) hand[v] = h;
      }
      D.done();
    }
  });
  {
    const lastE = new Float32Array(nv).fill(-1),
      lastP = new Float32Array(nv * 3),
      lastI = new Int32Array(nv),
      SW = S.swing || S.frames;
    const moved = (A, B) => {
      let m = 0;
      for (let k = 0; k < 12; k += 3)
        m = Math.max(m, Math.hypot(A[k] - B[k], A[k + 1] - B[k + 1], A[k + 2] - B[k + 2]));
      return m * 1.6;
    };
    SW.forEach((f, fi) => {
      const w = MIN + (1 - MIN) * drive(f.t),
        F = f.frame;
      let D = null,
        lo = 1e9;
      for (let i = 0; i < F.length; i += 3) lo = Math.min(lo, Math.abs(F[i]));
      const mvs = new Map();
      for (const v of reps) {
        const i = v * 3,
          x = f.P[i],
          y = f.P[i + 1],
          z = f.P[i + 2];
        if (Math.abs(x) < lo - FAR) continue;
        const lim = Math.min(FAR, Math.max(room[v], roomD[v] * w + 0.014));
        if (f.ref && lastE[i] >= 0) {
          const j = lastI[i];
          let m = mvs.get(j);
          if (m === undefined) mvs.set(j, (m = moved(f.ref, SW[j].ref)));
          if (lastE[i] - m - Math.hypot(x - lastP[i], y - lastP[i + 1], z - lastP[i + 2]) >= lim) continue;
        }
        D ||= cloud(F);
        const e = D(x, y, z, 0, 0, 0, FAR);
        lastE[i] = e;
        lastI[i] = fi;
        lastP[i] = x;
        lastP[i + 1] = y;
        lastP[i + 2] = z;
        if (e >= FAR) continue;
        if (e < room[v]) room[v] = e;
        const ee = Math.max(0, e - 0.014) / w;
        if (ee < roomD[v]) roomD[v] = ee;
      }
      if (D) D.done();
    });
  }
  {
    const { weld: id, rep } = G;
    for (const [A, slack] of [
      [touch, 0.006],
      [room, 0.003],
      [roomD, 0.003],
      [hand, 1],
    ]) {
      const m = Float32Array.from(rep, (v) => A[v]);
      const m2 = Float32Array.from(m, (x, g) => {
        for (const h of G.NB[g]) x = Math.min(x, m[h] + slack);
        return x;
      });
      for (const v of shellV) A[v] = m2[id[v]];
    }
  }
  GH = null;
  lap('clear');
  const calm = new Float32Array(nv);
  {
    const { weld: id, rep, NB } = G,
      disp = new Float32Array(rep.length * 3);
    rep.forEach((v, g) => {
      for (let k = 0; k < 3; k++) disp[g * 3 + k] = ref.P[v * 3 + k] - P[v * 3 + k];
    });
    let A = disp.slice();
    for (let it = 0; it < 16; it++) {
      const B = new Float32Array(A.length);
      for (let g = 0; g < rep.length; g++)
        for (let k = 0; k < 3; k++) {
          let s = A[g * 3 + k];
          for (const h of NB[g]) s += A[h * 3 + k];
          B[g * 3 + k] = s / (NB[g].length + 1);
        }
      A = B;
    }
    const wr = Math.max(0.5, MIN + (1 - MIN) * drive(ref.t));
    for (const v of shellV) {
      const g = id[v] * 3,
        i = v * 3;
      calm[v] = clamp(
        -(
          (disp[g] - A[g]) * ref.N[i] +
          (disp[g + 1] - A[g + 1]) * ref.N[i + 1] +
          (disp[g + 2] - A[g + 2]) * ref.N[i + 2]
        ) / wr,
        -0.008,
        0.008,
      );
    }
  }
  const ch = [touch, room, roomD, calm, hand];
  const geo = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(nv));
  for (const v of shellV)
    for (let k = 0; k < 3; k++) {
      geo[k][v] = ref.P[v * 3 + k];
      geo[3 + k][v] = ref.N[v * 3 + k];
    }
  const K = new Canvas(U.ext, 0.008);
  const spl = splat(K, G, UV, [...ch, ...geo], [FAR, FAR, FAR, 0, FAR, 0, 0, 0, 0, 0, 1]),
    sp = spl.out;
  const [kT, kF, kFD, kC, kH] = sp;
  const kN = blur(
    Float32Array.from(kF, (v) => smooth(0.014, 0.05, v)),
    K.W,
    K.H,
    2,
    2,
  );
  const kG = sp.slice(5).map((A) => blur(A, K.W, K.H, 1, 1));
  lap('splat');
  lay(C, U, { c, grips, straps, sun }, o);
  const F0 = C.height(0),
    D0 = C.height(1),
    E0 = C.height(2, 0.4);
  lap('lay');
  const pinB = blur(pin, C.W, C.H, Math.round(0.016 / C.st), 2),
    softB = blur(soft, C.W, C.H, Math.round(0.016 / C.st), 2);
  const F = new Float32Array(C.n),
    D = new Float32Array(C.n),
    E = new Float32Array(C.n),
    Hm = new Float32Array(C.n),
    hold = new Float32Array(C.n);
  const calmK = o.calm ?? 0.5,
    g0 = o.gap ?? 0.015,
    g1 = o.gapOut ?? 0.05,
    lim = 0.035 * Math.max(1, o.strength),
    eGeo = o.fineGeo ?? 0.5;
  const part = { lid: 1.1, front: 1.0, end: 0.9, far: 0.7, back: 0.8, ...(o.part || {}) },
    camX = ref.cam ? Math.sign(ref.cam.pos[0]) || 1 : 1;
  const soft1 = (v, m) => {
    if (v <= 0 || m >= 0.06) return v;
    if (m <= 0) return 0;
    const k = m * 0.5;
    return v <= k ? v : k + k * (1 - Math.exp(-(v - k) / k));
  };
  const kIdx = new Int32Array(C.n);
  for (let j = 0; j < C.H; j++)
    for (let i = 0; i < C.W; i++)
      kIdx[j * C.W + i] =
        clamp(Math.round((C.y0 + j * C.st - K.y0) / K.st), 0, K.H - 1) * K.W +
        clamp(Math.round((C.x0 + i * C.st - K.x0) / K.st), 0, K.W - 1);
  for (let j = 0; j < C.H; j++)
    for (let i = 0; i < C.W; i++) {
      const k = j * C.W + i,
        x = C.x0 + i * C.st,
        y = C.y0 + j * C.st;
      if (!spl.hit[kIdx[k]]) continue;
      const ox = Math.max(0, Math.abs(x) - c[0]),
        oy = Math.max(0, Math.abs(y) - c[1]),
        drop = Math.hypot(ox, oy);
      const low = 1 - smooth(2 * c[2] - 0.12, 2 * c[2] - 0.02, drop);
      const side =
        drop > 0
          ? ((x * camX > 0 ? part.end : part.far) * ox + (y > 0 ? part.front : part.back) * oy) / (ox + oy)
          : part.lid;
      const pk = lerp(part.lid, side, smooth(0, 0.08, drop));
      const m = (1 - smooth(0.02, 0.55, pinB[k])) * (1 - softB[k]) * low;
      const tc = K.at(kT, x, y),
        tF = smooth(g0, g1, tc) * Math.min(K.at(kN, x, y), smooth(0.012, 0.025, K.at(kF, x, y)));
      let f = F0[k] * m * tF * pk,
        d = (D0[k] * pk + calmK * K.at(kC, x, y)) * m * tF,
        e = E0[k] * m * tF * pk;
      const hc = K.at(kH, x, y),
        fc = K.at(kF, x, y),
        fdc = K.at(kFD, x, y);
      const up = Math.min(
        tc > FAR - 0.004 ? 1 : Math.max(0, (tc - g0) * 1.0),
        hc > 0.045 ? 1 : Math.max(0, (hc - 0.006) * 1.2),
      );
      const rF = Math.min(up, fc > FAR - 0.004 ? 1 : Math.max(0, (fc - 0.012) * 0.9)),
        rD = Math.min(up, fdc > FAR - 0.004 ? 1 : fdc * 0.9);
      f = soft1(f, rF);
      d = soft1(d, rD >= 1 ? 1 : Math.max(0, rD - Math.max(0, f)));
      if (e > 0 && Math.min(rF, rD) < 1) e = soft1(e, Math.max(0, Math.min(rF, rD) - Math.max(0, f) - Math.max(0, d)));
      f = clamp(f, -lim, lim);
      d = clamp(d, -lim, lim);
      const tot = f + d;
      if (Math.abs(tot) > lim * 1.15) {
        const s = (lim * 1.15) / Math.abs(tot);
        f *= s;
        d *= s;
      }
      F[k] = f;
      D[k] = d;
      E[k] = e;
      hold[k] = m * tF;
      Hm[k] = f + d + e;
    }
  lap('mask');
  const occ = new Float32Array(C.n),
    shd = new Float32Array(C.n),
    gain = new Float32Array(C.n),
    lit = new Float32Array(C.n);
  const HL = new Float32Array(C.n);
  for (let k = 0; k < C.n; k++) HL[k] = Hm[k] + obst[k];
  {
    const kn = K.n,
      kS = [0, 1, 2, 3, 4, 5, 6].map(() => new Float32Array(kn));
    for (let kj = 1; kj < K.H - 1; kj++)
      for (let ki = 1; ki < K.W - 1; ki++) {
        const kk = kj * K.W + ki;
        const tu = [0, 1, 2].map((a) => (kG[a][kk + 1] - kG[a][kk - 1]) / (2 * K.st)),
          tv = [0, 1, 2].map((a) => (kG[a][kk + K.W] - kG[a][kk - K.W]) / (2 * K.st));
        const lu = clamp(len(tu), 0.4, 2),
          lv = clamp(len(tv), 0.4, 2);
        const n = norm([kG[3][kk], kG[4][kk], kG[5][kk]], [0, 0, 1]),
          Tu = norm(tu, [1, 0, 0]),
          Tv = norm(tv, [0, 1, 0]),
          nl = dot(n, sun);
        const su = dot(Tu, sun),
          sv = dot(Tv, sun),
          sl = Math.hypot(su, sv) || 1e-6;
        kS[0][kk] = su / sl / lu;
        kS[1][kk] = sv / sl / lv;
        kS[2][kk] = nl / sl;
        kS[3][kk] = nl;
        const rk = Math.max(1, 0.6 / sl);
        kS[4][kk] = (su / lu) * rk;
        kS[5][kk] = (sv / lv) * rk;
      }
    const { W, H, st } = C,
      ND = 6,
      dirs = Array.from({ length: ND }, (_, d) => [Math.cos(d * 1.0472 + 0.3), Math.sin(d * 1.0472 + 0.3)]);
    const rad = [0.005, 0.01, 0.018, 0.03, 0.048];
    const offs = dirs.map(([a, b]) =>
      rad.map((r) => [
        Math.round((a * r) / st) + Math.round((b * r) / st) * W,
        Math.hypot(Math.round((a * r) / st), Math.round((b * r) / st)) * st,
      ]),
    );
    const pad = Math.ceil(0.06 / st);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i,
          x = C.x0 + i * st,
          y = C.y0 + j * st,
          h0 = HL[k];
        if (!spl.hit[kIdx[k]]) continue;
        let s = 0;
        const inner = i > pad && j > pad && i < W - pad && j < H - pad;
        for (let d = 0; d < ND; d++) {
          let hz = 0;
          const O = offs[d];
          for (let r = 0; r < 5; r++) {
            const q = k + O[r][0];
            if (!inner && (q < 0 || q >= C.n)) break;
            const rr = O[r][1],
              sl = ((HL[q] - h0) / rr) * (1 - rr / 0.08);
            if (sl > hz) hz = sl;
          }
          s += hz / Math.sqrt(1 + hz * hz);
        }
        occ[k] = s / ND;
        const nl = K.at(kS[3], x, y);
        lit[k] = smooth(0.0, 0.3, nl);
        if (nl < 0.02) continue;
        const e = st * 1.5,
          gu = (C.at(Hm, x + e, y) - C.at(Hm, x - e, y)) / (2 * e),
          gv = (C.at(Hm, x, y + e) - C.at(Hm, x, y - e)) / (2 * e);
        gain[k] = -(gu * K.at(kS[4], x, y) + gv * K.at(kS[5], x, y)) * lit[k];
        const mu = K.at(kS[0], x, y),
          mv = K.at(kS[1], x, y),
          tanE = K.at(kS[2], x, y);
        let hz = -1;
        for (let r = 0.005; r < 0.07; r += r < 0.025 ? 0.005 : 0.01) {
          const q = (C.at(HL, x + mu * r, y + mv * r) - h0) / r;
          if (q > hz) hz = q;
        }
        shd[k] = clamp(0.5 + (hz - tanE) / 0.35) * smooth(0.02, 0.2, nl);
      }
  }
  const aoK = o.ao ?? 0.6,
    shK = o.sh,
    gK = o.gain ?? 2.2,
    lK = o.line ?? 0.2;
  const SH = new Float32Array(C.n);
  for (let k = 0; k < C.n; k++) {
    const L = 0.3 + 0.7 * lit[k],
      v =
        Math.max(aoK * occ[k] * L, shK * shd[k]) * 0.8 + lK * C.line[k] * hold[k] * L - gK * clamp(gain[k], -0.4, 0.4);
    SH[k] = v > 0 ? 0.65 * Math.tanh(v / 0.65) : -0.5 * Math.tanh(-v / 0.5);
  }
  lap('light');
  const MAXV = 260000,
    MAXI = 3 * 400000;
  const out = {
    P: new Float32Array(MAXV * 3),
    N: new Float32Array(MAXV * 3),
    U: new Float32Array(MAXV * 2),
    E: new Float32Array(MAXV),
    A: new Float32Array(MAXV),
    I: new Uint32Array(MAXI),
    BT: new Uint32Array(MAXV * 3),
    BW: new Float32Array(MAXV * 3),
    DO: new Float32Array(MAXV * 3),
    DN: new Float32Array(MAXV * 3),
    own: new Uint32Array(MAXV),
  };
  let nV = 0,
    nI = 0;
  const Z3 = [0, 0, 0];
  const vert = (p, n, u, v, e, a, own, t, w, d = Z3, dn = Z3) => {
    const i = nV++,
      i3 = i * 3;
    for (let k = 0; k < 3; k++) {
      out.P[i3 + k] = p[k];
      out.N[i3 + k] = n[k];
      out.BT[i3 + k] = t[k];
      out.BW[i3 + k] = w[k];
      out.DO[i3 + k] = d[k];
      out.DN[i3 + k] = dn[k];
    }
    out.U[i * 2] = u;
    out.U[i * 2 + 1] = v;
    out.E[i] = e;
    out.A[i] = a;
    out.own[i] = own;
    return i;
  };
  const enc = o.plain ? (s) => clamp(1 - 0.5 * Math.max(0, s), 0.5, 1) : encode;
  const g3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
  const edgeOf = (v) => (M.edges ? M.edges[v] : 100),
    aoOf = (v) => (M.ao ? M.ao[v] : 1);
  const seen = new Float32Array(nv),
    graze = new Float32Array(nv);
  const cams = S.frames.filter((f, i) => f.cam && i % 4 === 0);
  for (const v of shellV) {
    let b = 0,
      gz = 0;
    for (const f of cams) {
      const i = v * 3,
        d = norm([f.cam.pos[0] - f.P[i], f.cam.pos[1] - f.P[i + 1], f.cam.pos[2] - f.P[i + 2]]);
      const c0 = d[0] * f.N[i] + d[1] * f.N[i + 1] + d[2] * f.N[i + 2],
        w = (drive(f.t) > 0.5 ? 1 : 0.6) * c0;
      if (w > b) b = w;
      gz = Math.max(gz, 1 - smooth(0.1, 0.5, Math.abs(c0 - 0.1)));
    }
    seen[v] = cams.length ? b : 1;
    graze[v] = gz;
  }
  const map = new Int32Array(nv).fill(-1),
    src = Int32Array.from(shellV),
    nb = src.length;
  src.forEach((v, i) => (map[v] = i));
  const bP = new Float32Array(nb * 3),
    bN = new Float32Array(nb * 3),
    bU = new Float32Array(nb * 2),
    bE = new Float32Array(nb);
  const busyB = blur(C.busy, C.W, C.H, Math.round(0.01 / C.st), 1);
  const fine = o.edge ?? 0.0026,
    mid = o.mid ?? 0.0045,
    coarse = 0.02;
  src.forEach((v, i) => {
    for (let k = 0; k < 3; k++) {
      bP[i * 3 + k] = P[v * 3 + k];
      bN[i * 3 + k] = N[v * 3 + k];
    }
    const x = UV[v * 2],
      y = UV[v * 2 + 1],
      bottom = G.faceOfV[v] === 5;
    bU[i * 2] = x;
    bU[i * 2 + 1] = bottom ? y + 10 : y;
    let b = 0,
      hd = 0;
    for (let a = 0; a < 7; a++) {
      const px = x + (a ? Math.cos(a) * 0.012 : 0),
        py = y + (a ? Math.sin(a) * 0.012 : 0),
        h = C.at(hold, px, py);
      hd = Math.max(hd, h);
      b = Math.max(b, C.at(busyB, px, py) * h);
    }
    const vis = smooth(-0.1, 0.25, seen[v]);
    const want = Math.max(smooth(0.03, 0.35, b), graze[v] * 0.6 * hd);
    bE[i] = bottom ? 1 : hd < 0.03 ? 0.02 : lerp(coarse, lerp(mid, fine, want), vis);
  });
  const bI = [],
    slot = [];
  for (const f of G.faces)
    for (let t = 0; t < f.I.length; t += 3) {
      bI.push(map[f.I[t]], map[f.I[t + 1]], map[f.I[t + 2]]);
      slot.push(f.pi);
    }
  const relief = (x, y) => (y > 5 ? 0 : C.at(Hm, x, y) + 0.004 * C.at(SH, x, y));
  const R = lib.refine(
    { positions: bP, normals: bN, uvs: bU, indices: Uint32Array.from(bI) },
    {
      edge: bE,
      cap: Math.min(160000, o.cap ?? 150000),
      smooth: 0,
      relief,
      tol: o.tol ?? 0.0001,
      coarse: 2.2,
      maxPasses: 6,
    },
  );
  const rn = R.positions.length / 3;
  lap('refine');
  const rT = new Int32Array(rn).fill(-1);
  for (let t = 0; t < R.indices.length; t += 3)
    for (let k = 0; k < 3; k++) if (rT[R.indices[t + k]] < 0) rT[R.indices[t + k]] = R.from[t / 3];
  const bary = (A, B, Cc, p) => {
    const v0 = sub(B, A),
      v1 = sub(Cc, A),
      v2 = sub(p, A),
      d00 = dot(v0, v0),
      d01 = dot(v0, v1),
      d11 = dot(v1, v1),
      d20 = dot(v2, v0),
      d21 = dot(v2, v1),
      den = d00 * d11 - d01 * d01;
    if (Math.abs(den) < 1e-20) return [1, 0, 0];
    let b = clamp((d11 * d20 - d01 * d21) / den),
      c2 = clamp((d00 * d21 - d01 * d20) / den);
    if (b + c2 > 1) {
      const s = b + c2;
      b /= s;
      c2 /= s;
    }
    return [Math.max(0, 1 - b - c2), b, c2];
  };
  const nw = R.weld.count,
    gH = new Float32Array(nw * 4),
    gDone = new Uint8Array(nw),
    gN = new Float32Array(nw * 3),
    gC = new Float32Array(nw * 3),
    gFree = new Float32Array(nw);
  const BT = new Int32Array(rn * 3),
    BW = new Float32Array(rn * 3);
  const seamK = o.seam ?? 0.6;
  for (let i = 0; i < rn; i++) {
    const t = rT[i];
    if (t < 0) continue;
    const a = bI[t * 3],
      b = bI[t * 3 + 1],
      cc = bI[t * 3 + 2],
      p = g3(R.positions, i);
    const w = i < nb ? [1, 0, 0] : bary(g3(bP, a), g3(bP, b), g3(bP, cc), p);
    const T3 = i < nb ? [src[i], src[i], src[i]] : [src[a], src[b], src[cc]];
    BT.set(T3, i * 3);
    BW.set(w, i * 3);
    const g = R.weld.id[i];
    for (let k = 0; k < 3; k++) gN[g * 3 + k] += R.normals[i * 3 + k];
    if (gDone[g]) continue;
    gDone[g] = 1;
    gC.set(p, g * 3);
    const q = [0, 0, 0];
    let tc = 0,
      rc = 0;
    for (let k = 0; k < 3; k++) {
      for (let m = 0; m < 3; m++) q[m] += G.Q[T3[k] * 3 + m] * w[k];
      tc += touch[T3[k]] * w[k];
      rc += room[T3[k]] * w[k];
    }
    if (q[2] <= -c[2] + 1e-5) {
      gH[g * 4 + 3] = -1;
      continue;
    }
    U.to(q[0], q[1], q[2], tmp);
    const still = smooth(g0 * 0.8, g0 * 1.3, tc);
    const ds = [c[0] - Math.abs(q[0]), c[1] - Math.abs(q[1]), c[2] - Math.abs(q[2])].sort((a, b) => a - b),
      d = ds[1];
    const free =
      (1 - smooth(0.02, 0.55, C.at(pinB, tmp[0], tmp[1]))) *
      smooth(g0, g1, tc) *
      smooth(0.012, 0.03, rc) *
      smooth(0.006, 0.02, K.at(kH, tmp[0], tmp[1]));
    gFree[g] = free;
    const seam =
      seamK * free * (0.0028 * (1 - smooth(0.02, 0.025, d)) - 0.0016 * Math.max(0, 1 - Math.abs(d - 0.029) / 0.005));
    const e = C.at(E, tmp[0], tmp[1]);
    gH[g * 4] = (C.at(F, tmp[0], tmp[1]) + e * eGeo * 0.6) * still + seam;
    gH[g * 4 + 1] = (C.at(D, tmp[0], tmp[1]) + e * eGeo * 0.4) * still;
    gH[g * 4 + 2] = C.at(SH, tmp[0], tmp[1]) + 0.1 * free * Math.max(0, 1 - Math.abs(d - 0.028) / 0.006);
    gH[g * 4 + 3] = e * (1 - eGeo) * still;
  }
  for (let g = 0; g < nw; g++) {
    const l = Math.hypot(gN[g * 3], gN[g * 3 + 1], gN[g * 3 + 2]) || 1;
    gN[g * 3] /= l;
    gN[g * 3 + 1] /= l;
    gN[g * 3 + 2] /= l;
  }
  let agree = 0;
  const accN = (kf, kd, ke) => {
    const X = new Float32Array(nw * 3);
    for (let g = 0; g < nw; g++) {
      const h = gH[g * 4] * kf + gH[g * 4 + 1] * kd + Math.max(-1, gH[g * 4 + 3] === -1 ? 0 : gH[g * 4 + 3]) * ke;
      for (let k = 0; k < 3; k++) X[g * 3 + k] = gC[g * 3 + k] + gN[g * 3 + k] * h;
    }
    const A = new Float32Array(nw * 3),
      I = R.indices,
      id = R.weld.id;
    for (let t = 0; t < I.length; t += 3) {
      const a = id[I[t]] * 3,
        b = id[I[t + 1]] * 3,
        d = id[I[t + 2]] * 3;
      const ux = X[b] - X[a],
        uy = X[b + 1] - X[a + 1],
        uz = X[b + 2] - X[a + 2],
        vx = X[d] - X[a],
        vy = X[d + 1] - X[a + 1],
        vz = X[d + 2] - X[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      A[a] += x;
      A[a + 1] += y;
      A[a + 2] += z;
      A[b] += x;
      A[b + 1] += y;
      A[b + 2] += z;
      A[d] += x;
      A[d + 1] += y;
      A[d + 2] += z;
    }
    if (!agree) {
      let ag = 0;
      for (let i = 0; i < nw * 3; i += 21) ag += A[i] * gN[i] + A[i + 1] * gN[i + 1] + A[i + 2] * gN[i + 2];
      agree = ag < 0 ? -1 : 1;
    }
    for (let i = 0; i < A.length; i += 3) {
      const l = (Math.hypot(A[i], A[i + 1], A[i + 2]) || 1) * agree;
      A[i] /= l;
      A[i + 1] /= l;
      A[i + 2] /= l;
    }
    return A;
  };
  const nG = o.normals,
    nE = o.fineN ?? 1.3;
  const A0 = accN(0, 0, 0),
    A1 = accN(nG, 0, nE * 0.6),
    A2 = accN(nG, nG, nE);
  const rmap = new Int32Array(rn).fill(-1);
  for (let i = 0; i < rn; i++) {
    if (rT[i] < 0) continue;
    const g = R.weld.id[i],
      n = g3(gN, g),
      n0 = g3(R.normals, i),
      t = g3(BT, i),
      w = g3(BW, i);
    let u = 0,
      v = 0,
      e = 0,
      a = 0;
    const p = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      u += M.uvs[t[k] * 2] * w[k];
      v += M.uvs[t[k] * 2 + 1] * w[k];
      e += edgeOf(t[k]) * w[k];
      a += aoOf(t[k]) * w[k];
      for (let m = 0; m < 3; m++) p[m] += P[t[k] * 3 + m] * w[k];
    }
    const own = slot[rT[i]];
    if (gH[g * 4 + 3] === -1) {
      rmap[i] = vert(p, n0, u, v, e, enc((1 - a) * 1.5), own, t, w);
      continue;
    }
    const n1 = norm([0, 1, 2].map((k) => n0[k] + A1[g * 3 + k] - A0[g * 3 + k]));
    const dn = [0, 1, 2].map((k) => A2[g * 3 + k] - A1[g * 3 + k]);
    rmap[i] = vert(
      mad(p, n, gH[g * 4]),
      n1,
      u,
      v,
      e,
      enc(gH[g * 4 + 2] + (1 - a)),
      own,
      t,
      w,
      mul(n, gH[g * 4 + 1]),
      dn,
    );
  }
  for (let t = 0; t < R.indices.length; t++) out.I[nI++] = rmap[R.indices[t]];
  const shellI = nI;
  lap('shell');
  const copy = (O, I) => {
    const m = new Map();
    for (let q = 0; q < I.length; q++) {
      const v = I[q];
      if (x13drop.has(I[q - (q % 3)])) continue;
      let w = m.get(v);
      if (w === undefined)
        m.set(
          v,
          (w = vert(
            g3(P, v),
            g3(N, v),
            M.uvs[v * 2],
            M.uvs[v * 2 + 1],
            edgeOf(v),
            aoOf(v),
            O.pi,
            [v, v, v],
            [1, 0, 0],
          )),
        );
      out.I[nI++] = w;
    }
  };
  const clearAt = (pr) => {
    let tc = 0,
      rc = 0,
      rd = 0;
    for (let k = 0; k < 3; k++) {
      tc += touch[pr.tri[k]] * pr.w[k];
      rc += room[pr.tri[k]] * pr.w[k];
      rd += roomD[pr.tri[k]] * pr.w[k];
    }
    return [tc, rc, rd];
  };
  const under = (q) => {
    if (q[2] <= -c[2] + 1e-5) return [0, 0, 0];
    const [x, y] = U.to(q[0], q[1], q[2]);
    return [C.at(F, x, y), C.at(D, x, y), C.at(occ, x, y)];
  };
  const rOff = new Map();
  const keyOf = (v) =>
    `${Math.round(P[v * 3] * 1e4)},${Math.round(P[v * 3 + 1] * 1e4)},${Math.round(P[v * 3 + 2] * 1e4)}`;
  const moved = new Map();
  for (const Rb of ribbons) {
    const { O, g, mode } = Rb;
    if (!g || mode === 'keep' || o.web === false) continue;
    const zip = O.role === 'zip',
      at = (j, i) => g.base + j * g.cols + i,
      seg = Math.max(1e-3, Math.abs(g.L[g.rows - 1] - g.L[0]) / (g.rows - 1)),
      rad = Math.max(1, Math.round(0.02 / seg));
    const H0 = Rb.pr.map((pr, j) => {
      const cl = clearAt(pr);
      for (const i of [0, g.cols - 1]) {
        const v = at(j, i),
          e = clearAt(proj(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
        for (let k = 0; k < 3; k++) cl[k] = Math.min(cl[k], e[k]);
      }
      return [...under(pr.q), ...cl];
    });
    const top = Math.max(...Rb.pr.map((pr) => pr.lift)),
      closed = len(sub(Rb.pr[0].p, Rb.pr[g.rows - 1].p)) < 0.01,
      total = seg * (g.rows - 1);
    const raise = zip ? 0.0012 : o.raise;
    for (let j = 0; j < g.rows; j++) {
      let a = 0,
        d = 0,
        w = 0,
        tc = FAR,
        rc = FAR,
        rd = FAR;
      for (let m = -rad; m <= rad; m++) {
        const h = H0[clamp(j + m, 0, g.rows - 1)];
        a += h[0];
        d += h[1];
        w++;
        tc = Math.min(tc, h[3]);
        rc = Math.min(rc, h[4]);
        rd = Math.min(rd, h[5]);
      }
      a /= w;
      d /= w;
      const s01 = j / (g.rows - 1),
        ends = closed ? 1 : smooth(0, 0.03, Math.min(s01, 1 - s01) * total);
      const free = smooth(g0, g1, tc),
        still = smooth(g0 * 0.8, g0 * 1.3, tc),
        up = Math.min(
          tc > FAR - 0.004 ? 1 : Math.max(0, (tc - g0) * 0.9),
          rc > FAR - 0.004 ? 1 : Math.max(0, (rc - 0.012) * 0.8),
        );
      if (mode === 'girth') {
        a = 0;
        d = 0;
      }
      if (mode === 'cross') {
        const kink = (c0, w0, hh) => hh * Math.max(0, 1 - Math.abs(s01 - c0) / w0);
        d += (kink(0.47, 0.07, 0.008) + kink(0.6, 0.045, 0.005)) * o.buckle * free;
      }
      a = soft1(a, up) * still;
      d = soft1(d, Math.max(0, Math.min(up, rd > FAR - 0.004 ? 1 : rd * 0.8) - Math.max(0, a))) * still;
      const lift = Math.min(raise, up) * free * ends;
      const pr = Rb.pr[j];
      for (let i = 0; i < g.cols; i++) {
        const v = at(j, i),
          pv = g3(P, v),
          h = dot(sub(pv, pr.p), pr.n),
          upper = smooth(top - 0.006, top - 0.001, h);
        const rec = {
          n: pr.n,
          f: a + lift * upper * (0.8 + 0.4 * Math.abs(g.x[i])),
          d,
          ao: clamp(1 - 0.5 * H0[j][2], 0.7, 1),
          sq: upper * free * Math.sign(g.x[i]) * (Math.abs(g.x[i]) > 0.8 ? 1 : 0),
        };
        rOff.set(v, rec);
        moved.set(keyOf(v), rec);
      }
    }
  }
  let x13drop = new Set();
  if (o.web !== false && !o.plain)
    try {
      x13drop = x13fit({
        G,
        M,
        P,
        N,
        ribbons,
        proj,
        clearAt,
        under,
        rOff,
        vert,
        shell: { P: out.P, DO: out.DO, n: nV, w: Math.max(0.5, MIN + (1 - MIN) * drive(ref.t)) },
        tri: (a, b, c) => {
          out.I[nI++] = a;
          out.I[nI++] = b;
          out.I[nI++] = c;
        },
      });
    } catch (e) {
      console.warn('[outside] x13cargo fit: ' + (e?.stack || e));
    }
  for (const O of G.others) {
    if ((O.role !== 'web' && O.role !== 'zip') || o.web === false) {
      copy(O, O.I);
      continue;
    }
    const mine = ribbons.filter((r) => r.O === O),
      I = [],
      keep = [];
    for (const r of mine) {
      if (r.g && r.mode !== 'keep') for (const v of r.pc.I) I.push(v);
      else if (r.mode === 'cap' && r.pc.V.every((v) => moved.has(keyOf(v)))) {
        for (const v of r.pc.V) rOff.set(v, moved.get(keyOf(v)));
        for (const v of r.pc.I) I.push(v);
      } else for (const v of r.pc.I) keep.push(v);
    }
    copy(O, keep);
    if (!I.length) continue;
    const vs = [...new Set(I)],
      ix = new Map(vs.map((v, i) => [v, i])),
      n0 = vs.length;
    const wP = new Float32Array(n0 * 3),
      wN = new Float32Array(n0 * 3),
      wE = new Float32Array(n0);
    vs.forEach((v, i) => {
      for (let k = 0; k < 3; k++) {
        wP[i * 3 + k] = P[v * 3 + k];
        wN[i * 3 + k] = N[v * 3 + k];
      }
      wE[i] = O.role === 'zip' || P[v * 3 + 2] < -c[2] * 0.3 || P[v * 3 + 1] < -c[1] * 0.9 ? 1 : (o.webEdge ?? 0.014);
    });
    const wI = Uint32Array.from(I, (v) => ix.get(v));
    const Q = lib.refine(
      { positions: wP, normals: wN, uvs: null, indices: wI },
      { edge: wE, cap: 30000, smooth: 0, maxPasses: 2 },
    );
    const qn = Q.positions.length / 3,
      qT = new Int32Array(qn).fill(-1);
    for (let t = 0; t < Q.indices.length; t += 3)
      for (let k = 0; k < 3; k++) if (qT[Q.indices[t + k]] < 0) qT[Q.indices[t + k]] = Q.from[t / 3];
    const qm = new Int32Array(qn);
    for (let i = 0; i < qn; i++) {
      const t = qT[i];
      if (t < 0) continue;
      const a = wI[t * 3],
        b = wI[t * 3 + 1],
        cc = wI[t * 3 + 2];
      const w = i < n0 ? [1, 0, 0] : bary(g3(wP, a), g3(wP, b), g3(wP, cc), g3(Q.positions, i)),
        T3 = i < n0 ? [vs[i], vs[i], vs[i]] : [vs[a], vs[b], vs[cc]];
      const p = [0, 0, 0],
        f = [0, 0, 0],
        d = [0, 0, 0];
      let u = 0,
        v = 0,
        e = 0,
        ao = 0;
      for (let k = 0; k < 3; k++) {
        const s = T3[k],
          r = rOff.get(s);
        u += M.uvs[s * 2] * w[k];
        v += M.uvs[s * 2 + 1] * w[k];
        e += edgeOf(s) * w[k];
        ao += r.ao * aoOf(s) * w[k];
        for (let m = 0; m < 3; m++) {
          p[m] += P[s * 3 + m] * w[k];
          f[m] += r.n[m] * r.f * w[k];
          d[m] += r.n[m] * r.d * w[k];
        }
      }
      qm[i] = vert(add(p, f), g3(Q.normals, i), u, v, e, ao, O.pi, T3, w, d);
    }
    for (let t = 0; t < Q.indices.length; t++) out.I[nI++] = qm[Q.indices[t]];
  }
  lap('web');
  const cut = (A, k = 1) => A.slice(0, nV * k);
  const mesh = {
    positions: cut(out.P, 3),
    normals: cut(out.N, 3),
    uvs: cut(out.U, 2),
    edges: cut(out.E),
    ao: cut(out.A),
    indices: out.I.slice(0, nI),
    bind: { tri: cut(out.BT, 3), bary: cut(out.BW, 3) },
    driven: [{ drive: { value: drive, min: MIN }, off: cut(out.DO, 3), normals: cut(out.DN, 3) }],
    error: 0,
  };
  const own = cut(out.own);
  const levels = [mesh];
  if (o.levels !== false) {
    const id = R.weld.id,
      par = R.parents,
      hv = (g) => gH[g * 4] + gH[g * 4 + 1];
    const to = new Int32Array(nw).fill(-1),
      pa = new Int32Array(nw * 2).fill(-1),
      dev = new Float32Array(nw);
    for (let i = nb; i < rn; i++) {
      const g = id[i];
      if (pa[g * 2] >= 0) continue;
      const p = id[par[i * 2]],
        q = id[par[i * 2 + 1]];
      pa[g * 2] = p;
      pa[g * 2 + 1] = q;
      dev[g] = Math.abs(hv(g) - 0.5 * (hv(p) + hv(q)));
    }
    const g0 = Math.floor(nw * (o.keep ?? 0.4)),
      kids = new Uint8Array(nw);
    for (let g = nw - 1; g >= g0; g--) {
      const p = pa[g * 2],
        q = pa[g * 2 + 1];
      if (p < 0) continue;
      const t = g & 1 ? p : q;
      if (kids[g] || dev[g] > 0.0015 || ((hv(g) === 0) !== (hv(t) === 0) && Math.abs(hv(g) - hv(t)) > 0.0005)) {
        kids[p] = kids[q] = 1;
        continue;
      }
      to[g] = g & 1 ? p : q;
    }
    const dst = new Int32Array(rn);
    for (let i = 0; i < rn; i++) {
      const g = id[i],
        t = to[g];
      dst[i] = i < nb || t < 0 ? i : dst[id[par[i * 2]] === t ? par[i * 2] : par[i * 2 + 1]];
    }
    const I = new Uint32Array(nI);
    let n = 0;
    for (let t = 0; t < R.indices.length; t += 3) {
      const x = dst[R.indices[t]],
        y = dst[R.indices[t + 1]],
        z = dst[R.indices[t + 2]];
      if (id[x] === id[y] || id[y] === id[z] || id[x] === id[z]) continue;
      I[n++] = rmap[x];
      I[n++] = rmap[y];
      I[n++] = rmap[z];
    }
    I.set(mesh.indices.subarray(shellI), n);
    n += nI - shellI;
    if (n < nI * 0.85) levels.push({ ...mesh, indices: I.slice(0, n), error: o.errors?.[0] ?? 0.0028 });
  }
  lap('levels');
  const count = {};
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const nm = model.parts[own[mesh.indices[t]]].name;
    count[nm] = (count[nm] || 0) + 1;
  }
  let hi = 0,
    lo = 0;
  for (let k = 0; k < C.n; k++) {
    hi = Math.max(hi, Hm[k]);
    lo = Math.min(lo, Hm[k]);
  }
  const stats = {
    ms: Math.round(performance.now() - T0),
    tm,
    strength: o.strength,
    tris: levels.map((l) => l.indices.length / 3),
    errors: levels.map((l) => +l.error.toFixed(5)),
    base: M.indices.length / 3,
    parts: count,
    at: +ref.t.toFixed(2),
    range: [+lo.toFixed(4), +hi.toFixed(4)],
    ribbons: ribbons.filter((r) => r.mode !== 'cap').map((r) => r.O.name + ':' + r.mode + (r.g ? '' : '?')),
    scale: R.edgeScale,
  };
  return {
    levels,
    own,
    stats,
    G,
    touch,
    debug: o.debug ? { C, Hm, SH, hold, ref, K, kT, kF, pinB, softB, F0, D0, kH, kFD, shd } : null,
    ref,
  };
}
