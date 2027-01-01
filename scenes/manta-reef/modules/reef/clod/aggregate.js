import { hash01, triArea, sphereOf, closest, BARY } from './geom.js';
import { Simplifier } from './simplify.js';

export const AGGREGATE = {
  side: 1.2,
  bend: 1.0,
  shade: 1.0,
  cone: 1.0,
  prune: 0.8,
  spread: 0.8,
  fade: 0.15,
  pruneErr: 0.6,
  widenErr: 0.5,
  maxWiden: 2.0,
  minKeep: 0.15,
  inherit: 0.5,
  smooth: 0.8,
  fitMin: 0.05,
  scale: 1.3,
  maxPiece: 1500,
  minPieces: 8,
  minSides: 3,
  reuse: 0.04,
  refill: 0.8,
  refillMax: 1.35,
  top: 0.6,
};

const WID = new Float64Array(64),
  SAG = new Float64Array(64);
for (let n = 1; n < 64; n++) {
  WID[n] = (n / Math.PI) * Math.sin(Math.PI / n);
  SAG[n] = 1 - Math.cos(Math.PI / n);
}
const width = (n) => (n > 0 && n < 64 && (n | 0) === n ? WID[n] : (n / Math.PI) * Math.sin(Math.PI / n));
const sag = (n) => (n > 0 && n < 64 && (n | 0) === n ? SAG[n] : 1 - Math.cos(Math.PI / n));
const SIDES = [8, 6, 5, 4, 3];

const OB = { OI: null, SR: null, PT: null };

const picks = new Map(),
  pickT = [];
function pickOf(s, n) {
  const key = s * 64 + n;
  let r = key < 4096 ? pickT[key] : picks.get(key);
  if (r) return r;
  const pick = new Int32Array(n);
  let per = 0,
    gap = 0;
  for (let i = 0; i < n; i++) pick[i] = Math.round((i * s) / n) % s;
  for (let i = 0; i < n; i++) {
    const g = ((i + 1 < n ? pick[i + 1] : s) - pick[i]) / s;
    per += Math.sin(Math.PI * g);
    if (g > gap) gap = g;
  }
  const J0 = new Int32Array(s),
    J1 = new Int32Array(s),
    S0 = new Float64Array(s);
  for (let i = 0; i < s; i++) {
    let j = 0;
    while (j + 1 < n && pick[j + 1] <= i) j++;
    J0[i] = j;
    J1[i] = (j + 1) % n;
    S0[i] = (i - pick[j]) / ((j + 1 < n ? pick[j + 1] : s) - pick[j]);
  }
  r = { pick, w: per / Math.PI, sag: 1 - Math.cos(Math.PI * gap), J0, J1, S0 };
  if (key < 4096) pickT[key] = r;
  else picks.set(key, r);
  return r;
}

function setT(T, SX, a, b, c, u, w) {
  T.a = a;
  T.b = b;
  T.c = c;
  T.u = u;
  T.v = w;
  const w0 = 1 - u - w,
    A = a * 3,
    B = b * 3,
    C = c * 3;
  T.x = SX[A] * w0 + SX[B] * u + SX[C] * w;
  T.y = SX[A + 1] * w0 + SX[B + 1] * u + SX[C + 1] * w;
  T.z = SX[A + 2] * w0 + SX[B + 2] * u + SX[C + 2] * w;
  return T;
}

export function components(M, tris, W) {
  const I = M.I,
    n = tris ? tris.length : M.nt,
    up = new Int32Array(W.count);
  for (let i = 0; i < W.count; i++) up[i] = i;
  const find = (x) => {
    while (up[x] !== x) {
      up[x] = up[up[x]];
      x = up[x];
    }
    return x;
  };
  for (let k = 0; k < n; k++) {
    const t = (tris ? tris[k] : k) * 3;
    let a = find(W.id[I[t]]);
    for (let e = 1; e < 3; e++) {
      const b = find(W.id[I[t + e]]);
      if (a < b) up[b] = a;
      else if (b < a) {
        up[a] = b;
        a = b;
      }
    }
  }
  const id = new Int32Array(W.count).fill(-1),
    of = new Int32Array(n);
  let c = 0;
  for (let k = 0; k < n; k++) {
    const r = find(W.id[I[(tris ? tris[k] : k) * 3]]);
    if (id[r] < 0) id[r] = c++;
    of[k] = id[r];
  }
  return { of, count: c };
}

function ringTube(M, T, o0, nt) {
  const I = M.I,
    t0 = T[o0] * 3;
  if (T[o0 + nt - 1] - T[o0] !== nt - 1) return null;
  let a = I[t0],
    b = a;
  for (let k = 0; k < nt * 3; k++) {
    const v = I[t0 + k];
    if (v < a) a = v;
    if (v > b) b = v;
  }
  const cnt = b - a + 1;
  let s = 0,
    rings = 0,
    cap = false,
    flip = false;
  const i0 = I[t0],
    i1 = I[t0 + 1],
    i2 = I[t0 + 2];
  if (i0 !== a) return null;
  let far = -1;
  if (i1 === a + 1) far = i2;
  else if (i2 === a + 1) {
    far = i1;
    flip = true;
  } else return null;
  if (cnt === 4 && nt === 3 && far === a + 3) return { a, s: 3, rings: 1, cap: true, flip };
  for (let s0 = far - a - 1; s0 <= far - a; s0++) {
    if (s0 < 3 || s0 > 48) continue;
    const rg = Math.floor(cnt / s0),
      ex = cnt - rg * s0;
    if (rg >= 2 && ex <= 1 && nt === (rg - 1) * s0 * 2 + (ex ? s0 : 0)) {
      s = s0;
      rings = rg;
      cap = ex === 1;
      break;
    }
  }
  if (!s) return null;
  for (let k = 0; k < nt; k += Math.max(1, nt >> 4)) {
    const q = t0 + k * 3,
      x = I[q] - a,
      y = I[q + 1] - a,
      z = I[q + 2] - a;
    const lo = Math.floor(Math.min(x, y, z) / s),
      hi = Math.floor(Math.max(x, y, z) / s);
    if (hi - lo !== 1) return null;
  }
  return { a, s, rings, cap, flip };
}

export function prepareAggregateLean(M, S, W, opt = {}) {
  return prepare(M, S, W, opt, true);
}

function prepare(M, S, W, opt, lean) {
  const o = { ...AGGREGATE, ...opt },
    X = M.X,
    I = M.I,
    na = M.na,
    A = M.A,
    AW = M.aw;
  const { of, count } = components(M, null, W);
  const size = new Int32Array(count + 1);
  for (let t = 0; t < M.nt; t++) size[of[t] + 1]++;
  for (let c = 0; c < count; c++) size[c + 1] += size[c];
  const list = new Uint32Array(M.nt),
    fill = size.slice(0, count);
  for (let t = 0; t < M.nt; t++) list[fill[of[t]]++] = t;
  const take = new Uint8Array(count),
    tubes = new Array(count).fill(null);
  let taken = 0,
    takenT = 0;
  for (let c = 0; c < count; c++) {
    const c0 = size[c],
      nt = size[c + 1] - c0;
    let ok;
    if (o.mask) ok = !!(o.maskPerTri ? o.mask[list[c0]] : o.mask[I[list[c0] * 3]]);
    else ok = nt <= o.maxPiece;
    if (ok && nt >= 3) tubes[c] = ringTube(M, list, c0, nt);
    if (ok && o.tubesOnly && !tubes[c]) ok = false;
    if (ok && !o.mask && !tubes[c] && nt > (o.maxLump || 400)) ok = false;
    if (ok) {
      take[c] = 1;
      taken++;
      takenT += nt;
    }
  }
  if (!o.mask && (taken < o.minPieces || takenT < M.nt * 0.1)) {
    take.fill(0);
    taken = 0;
    takenT = 0;
  }
  let rest = null;
  if (lean) {
    if (!taken) return { n: 0 };
  } else {
    rest = new Uint32Array(M.nt - takenT);
    let rn = 0;
    for (let t = 0; t < M.nt; t++) if (!take[of[t]]) rest[rn++] = t;
  }
  const P = [];
  const shadeOf = (v, out, at, w) => {
    const b = v * na;
    for (let k = 0; k < na; k++) out[at + k] += A[b + k] * w;
  };
  const MEAN = new Float64Array(Math.max(1, taken * na));
  let lumpSimp = null;
  for (let c = 0; c < count; c++) {
    if (!take[c]) continue;
    const T = list.subarray(size[c], size[c + 1]),
      nt = T.length,
      tb = tubes[c];
    let J,
      area = 0;
    if (tb && lean) J = I.subarray ? I.subarray(T[0] * 3, (T[0] + nt) * 3) : I.slice(T[0] * 3, (T[0] + nt) * 3);
    else {
      J = new Uint32Array(nt * 3);
      for (let k = 0; k < nt; k++) {
        const t = T[k] * 3;
        J[k * 3] = I[t];
        J[k * 3 + 1] = I[t + 1];
        J[k * 3 + 2] = I[t + 2];
        area += triArea(X, I[t], I[t + 1], I[t + 2]);
      }
    }
    const box = sphereOf(X, J);
    const mo = P.length * na,
      mean = lean ? null : new Float64Array(na);
    if (na) {
      const w = 1 / J.length;
      for (let k = 0; k < J.length; k++) {
        const b = J[k] * na;
        for (let j = 0; j < na; j++) MEAN[mo + j] += A[b + j] * w;
      }
      if (mean) for (let j = 0; j < na; j++) mean[j] = MEAN[mo + j];
    }
    const p = lean
      ? {
          id: P.length,
          T,
          J,
          nt,
          box,
          area,
          mean,
          tube: null,
          h: hash01(T[0] * 31 + 7 + (o.seed || 0)),
          steps: null,
          len: 0,
          rm: 0,
          rmax: 0,
          proj: 0,
          root: null,
          size: 0,
          key: 0,
          hold: false,
        }
      : { id: P.length, T, J, nt, box, area, mean, tube: null, h: hash01(T[0] * 31 + 7 + (o.seed || 0)) };
    if (tb) buildTube(p, tb);
    else buildLump(p);
    p.size = Math.sqrt(Math.max(p.proj, 1e-12)) * 0.35 + p.rm;
    p.key = p.size * o.prune * (1 - o.spread / 2 + o.spread * p.h);
    P.push(p);
  }
  let total = 0;
  for (const p of P) total += p.proj;
  const byKey = P.slice().sort((a, b) => b.key - a.key);
  let held = 0;
  for (const p of byKey) {
    if (held >= total * o.minKeep) break;
    p.hold = true;
    held += p.proj;
  }
  function buildTube(p, tb) {
    const { a, s, rings, cap } = tb,
      nn = rings + (cap ? 1 : 0),
      C = new Float64Array(nn * 4),
      L = new Float64Array(nn * Math.max(na, 1));
    let rmax = 0,
      len = 0,
      proj = 0;
    for (let k = 0; k < rings; k++) {
      let x = 0,
        y = 0,
        z = 0,
        r = 0;
      for (let i = 0; i < s; i++) {
        const v = a + k * s + i;
        x += X[v * 3];
        y += X[v * 3 + 1];
        z += X[v * 3 + 2];
        if (na) shadeOf(v, L, k * na, 1 / s);
      }
      x /= s;
      y /= s;
      z /= s;
      for (let i = 0; i < s; i++) {
        const v = (a + k * s + i) * 3;
        r += Math.hypot(X[v] - x, X[v + 1] - y, X[v + 2] - z);
      }
      r /= s;
      C[k * 4] = x;
      C[k * 4 + 1] = y;
      C[k * 4 + 2] = z;
      C[k * 4 + 3] = r;
      if (r > rmax) rmax = r;
    }
    if (cap) {
      const v = a + rings * s;
      C[rings * 4] = X[v * 3];
      C[rings * 4 + 1] = X[v * 3 + 1];
      C[rings * 4 + 2] = X[v * 3 + 2];
      if (na) shadeOf(v, L, rings * na, 1);
    }
    const wd = width(s),
      arc = new Float64Array(nn);
    for (let k = 1; k < nn; k++) {
      const c = k * 4,
        d = Math.hypot(C[c] - C[c - 4], C[c + 1] - C[c - 3], C[c + 2] - C[c - 2]);
      len += d;
      arc[k] = len;
      proj += d * (C[c + 3] + C[c - 1]) * wd;
    }
    const rm = len > 0 ? proj / (2 * len * wd) : rmax;
    proj += Math.PI * rm * rm * 0.5;
    const imp = new Float64Array(nn).fill(Infinity);
    const inner = [];
    if (nn > 2) {
      const bend = o.bend,
        shade = o.shade;
      const dev = (i0, i1) => {
        const q0 = i0 * 4,
          q1 = i1 * 4,
          ex = C[q1] - C[q0],
          ey = C[q1 + 1] - C[q0 + 1],
          ez = C[q1 + 2] - C[q0 + 2],
          L2 = ex * ex + ey * ey + ez * ez || 1e-20;
        const l0 = i0 * na,
          l1 = i1 * na;
        let w = 0;
        for (let m = i0 + 1; m < i1; m++) {
          const c = m * 4;
          let u = ((C[c] - C[q0]) * ex + (C[c + 1] - C[q0 + 1]) * ey + (C[c + 2] - C[q0 + 2]) * ez) / L2;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          const d = Math.hypot(C[c] - C[q0] - ex * u, C[c + 1] - C[q0 + 1] - ey * u, C[c + 2] - C[q0 + 2] - ez * u);
          const dr = Math.abs(C[c + 3] - (C[q0 + 3] + (C[q1 + 3] - C[q0 + 3]) * u)) * wd;
          let e = (d + dr) * bend;
          if (cap && i1 === nn - 1 && m === rings - 1) e = Math.max(e * 0.8, 0);
          if (na) {
            let sh = 0;
            const lm = m * na,
              u0 = 1 - u;
            for (let j = 0; j < na; j++) {
              const x = (L[lm + j] - (L[l0 + j] * u0 + L[l1 + j] * u)) * AW[j];
              sh += x * x;
            }
            e = Math.max(e, Math.sqrt(sh) * shade * rm);
          }
          if (e > w) w = e;
        }
        return w;
      };
      if (nn === 3) imp[1] = Math.max(0, dev(0, 2));
      else {
        const prv = new Int32Array(nn),
          nxt = new Int32Array(nn),
          E = new Float64Array(nn);
        for (let k = 0; k < nn; k++) {
          prv[k] = k - 1;
          nxt[k] = k + 1;
        }
        for (let k = 1; k < nn - 1; k++) E[k] = dev(k - 1, k + 1);
        let run = 0;
        for (let left = nn; left > 2; left--) {
          let bi = nxt[0],
            be = Infinity;
          for (let j = nxt[0]; j < nn - 1; j = nxt[j]) {
            const e = E[j];
            if (e < be) {
              be = e;
              bi = j;
            }
          }
          run = Math.max(run, be);
          imp[bi] = run;
          const a0 = prv[bi],
            a1 = nxt[bi];
          nxt[a0] = a1;
          prv[a1] = a0;
          if (left > 3) {
            if (a0 > 0) E[a0] = dev(prv[a0], a1);
            if (a1 < nn - 1) E[a1] = dev(a0, nxt[a1]);
          }
        }
      }
      for (let k = 1; k < nn - 1; k++) inner.push(k);
      if (inner.length > 1) inner.sort((x, y) => imp[x] - imp[y]);
    }
    const sides = [s];
    for (const n of SIDES) if (n < s && n >= o.minSides && n <= sides[sides.length - 1] * 0.8 + 0.01) sides.push(n);
    const rr = 0.5 * (rm + rmax);
    const sideErr = (n) => (n === s ? 0 : Math.max(0, 0.5 * (sag(n) + pickOf(s, n).sag) - sag(s)) * rr * o.side);
    const triCount = (n, kept) => (cap ? (kept * 2 + 1) * n : (kept + 1) * 2 * n);
    const cuts = [0];
    let lastE = 0;
    for (let j = 1; j < inner.length; j++) {
      const e = imp[inner[j - 1]];
      if (e >= lastE * 1.35 && imp[inner[j]] > e) {
        cuts.push(j);
        lastE = Math.max(e, rm * 0.01);
      }
    }
    if (inner.length) cuts.push(inner.length);
    const cand = [];
    const fill = cuts.map((j) => {
      if (!j || !(o.refill > 0)) return 1;
      const tol = imp[inner[j - 1]];
      let full = 0,
        part = 0,
        prev = 0;
      for (let k = 1; k < nn; k++) {
        full += (arc[k] - arc[k - 1]) * (C[k * 4 + 3] + C[k * 4 - 1]);
        if (imp[k] > tol) {
          part += (arc[k] - arc[prev]) * (C[k * 4 + 3] + C[prev * 4 + 3]);
          prev = k;
        }
      }
      return part > 0 ? Math.min(o.refillMax, Math.max(0.85, 1 + (full / part - 1) * o.refill)) : 1;
    });
    for (const n of sides) {
      const se = sideErr(n);
      for (let q = 0; q < cuts.length; q++) {
        const j = cuts[q];
        if (n === s && !j) continue;
        const tol = j ? imp[inner[j - 1]] : 0,
          kept = inner.length - j;
        let e = Math.max(se, tol) + 0.3 * Math.min(se, tol);
        if (cap && kept === 0 && rings > 1) e = Math.max(e, o.cone * rm * 0.5);
        cand.push(
          lean
            ? {
                n,
                tol: j ? tol : -1,
                tr: triCount(n, kept),
                e: Math.max(e, 1e-7),
                fill: fill[q],
                keep: null,
                fit: undefined,
                at: null,
              }
            : { n, tol: j ? tol : -1, tr: triCount(n, kept), e: Math.max(e, 1e-7), fill: fill[q] },
        );
      }
    }
    cand.sort((x, y) => x.e - y.e || x.tr - y.tr);
    const steps = [];
    let best = p.nt;
    for (const c of cand)
      if (c.tr < best) {
        steps.push(c);
        best = c.tr;
      }
    if (lean) {
      tb.nn = nn;
      tb.C = C;
      tb.L = L;
      tb.imp = imp;
      tb.arc = arc;
      tb.t0 = p.T[0];
      p.tube = tb;
    } else p.tube = { ...tb, nn, C, L, imp, arc, t0: p.T[0] };
    p.steps = steps;
    p.len = len;
    p.rm = rm;
    p.rmax = rmax;
    p.proj = Math.max(proj, 1e-12);
    if (!lean) p.root = [C[0], C[1], C[2]];
  }
  function buildLump(p) {
    const J = p.J;
    let cx = 0,
      cy = 0,
      cz = 0;
    const n = J.length;
    for (let k = 0; k < n; k++) {
      const v = J[k] * 3;
      cx += X[v];
      cy += X[v + 1];
      cz += X[v + 2];
    }
    cx /= n;
    cy /= n;
    cz /= n;
    let xx = 0,
      xy = 0,
      xz = 0,
      yy = 0,
      yz = 0,
      zz = 0;
    for (let k = 0; k < n; k++) {
      const v = J[k] * 3,
        x = X[v] - cx,
        y = X[v + 1] - cy,
        z = X[v + 2] - cz;
      xx += x * x;
      xy += x * y;
      xz += x * z;
      yy += y * y;
      yz += y * z;
      zz += z * z;
    }
    let ax = 0.57,
      ay = 0.61,
      az = 0.55;
    for (let i = 0; i < 12; i++) {
      const x = xx * ax + xy * ay + xz * az,
        y = xy * ax + yy * ay + yz * az,
        z = xz * ax + yz * ay + zz * az,
        l = Math.hypot(x, y, z) || 1;
      ax = x / l;
      ay = y / l;
      az = z / l;
    }
    let lo = Infinity,
      hi = -Infinity,
      r2 = 0;
    for (let k = 0; k < n; k++) {
      const v = J[k] * 3,
        x = X[v] - cx,
        y = X[v + 1] - cy,
        z = X[v + 2] - cz,
        t = x * ax + y * ay + z * az;
      if (t < lo) lo = t;
      if (t > hi) hi = t;
      r2 += Math.max(0, x * x + y * y + z * z - t * t);
    }
    const len = hi - lo,
      rm = Math.sqrt(r2 / n);
    p.c = [cx, cy, cz];
    p.ax = [ax, ay, az];
    p.long = len > rm * 5;
    p.len = len;
    p.rm = Math.max(rm, 1e-9);
    p.proj = Math.max(p.area * 0.3, 1e-12);
    p.root = p.long ? [cx + ax * lo, cy + ay * lo, cz + az * lo] : p.c;
    p.steps = null;
  }
  function lumpSteps(p) {
    if (p.steps) return p.steps;
    p.steps = [];
    if (p.nt < 12) return p.steps;
    lumpSimp ||= new Simplifier(S, W.count, M.aw, { filter: 0, shadeError: 0.3 });
    const smp = [];
    const st = Math.max(1, Math.floor(p.J.length / 48));
    for (let k = 0; k < p.J.length; k += st) smp.push(p.J[k]);
    let cur = p.J,
      src = p.T,
      e = 0,
      tgt = p.nt;
    while (tgt > 8) {
      tgt = Math.max(6, Math.floor(tgt / 2));
      let r = lumpSimp.run(cur, tgt, null);
      if (r.idx.length / 3 > (cur.length / 3) * 0.8) r = lumpSimp.run(cur, tgt, null, true);
      if (!r.idx.length || r.idx.length / 3 > (cur.length / 3) * 0.85) break;
      const s2 = new Uint32Array(r.kept.length);
      for (let k = 0; k < s2.length; k++) s2[k] = src[r.kept[k]];
      cur = r.idx;
      src = s2;
      e = Math.max(e * 1.01, lumpSimp.measure(smp, cur, r.L).err, 1e-7);
      let ar = 0;
      for (let k = 0; k < cur.length; k += 3) ar += triArea(X, cur[k], cur[k + 1], cur[k + 2]);
      p.steps.push({
        tr: cur.length / 3,
        e,
        idx: cur,
        src,
        fill: ar > 0 && o.refill > 0 ? Math.min(o.refillMax, Math.max(1, 1 + (p.area / ar - 1) * o.refill)) : 1,
      });
      tgt = cur.length / 3;
    }
    return p.steps;
  }
  const n = P.length,
    info = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const p = P[i],
      q = i * 8,
      b = p.box;
    info[q] = b[0];
    info[q + 1] = b[1];
    info[q + 2] = b[2];
    info[q + 3] = b[3];
    info[q + 4] = p.nt;
    info[q + 5] = M.sep ? M.sep[p.J[0]] : 0;
    info[q + 6] = p.key;
    info[q + 7] = p.proj;
  }
  const stepAt = (p, tol) => {
    const st = p.steps || lumpSteps(p);
    let r = null;
    for (let i = 0; i < st.length; i++) {
      if (st[i].e <= tol) r = st[i];
      else break;
    }
    return r;
  };
  const life = (p, tol, keep) => {
    if (keep || p.hold) return 1;
    if (tol >= p.key) return 0;
    const f = o.fade > 0 ? (p.key - tol) / (p.key * o.fade) : 1;
    return f >= 1 ? 1 : f;
  };
  const gone = (l) => l < 0.35;
  let rc = 0,
    rcs = 0,
    cKey,
    cFade,
    cKeep,
    cOff,
    cE,
    cT,
    cSafe;
  const fade = o.fade,
    fading = fade > 0;
  const gm = new Float64Array(na),
    shiftB = new Float64Array(na);
  let OI = null,
    SR = null,
    PT = null,
    oi = 0,
    opid = 0,
    oflip = false;
  const tri = (x, y, z, s, pid) => {
    SR[oi] = s;
    PT[oi] = pid;
    OI[oi * 3] = x;
    OI[oi * 3 + 1] = y;
    OI[oi * 3 + 2] = z;
    oi++;
  };
  const T3 = (x, y, z, s) => {
    SR[oi] = s;
    PT[oi] = opid;
    const q = oi * 3;
    OI[q] = x;
    if (oflip) {
      OI[q + 1] = z;
      OI[q + 2] = y;
    } else {
      OI[q + 1] = y;
      OI[q + 2] = z;
    }
    oi++;
  };
  const stateOf = lean ? new Array(n).fill(null) : null;
  let prevP = [];
  function reduce(ids, target, prevErr = 0, prevTol = 0) {
    const m = ids.length;
    if (!m) return null;
    const ps = new Array(m);
    for (let i = 0; i < m; i++) ps[i] = P[ids[i]];
    let A0 = 0,
      hi = 0,
      last = ps[0],
      nst = 0;
    for (let i = 0; i < m; i++) {
      const p = ps[i];
      A0 += p.proj;
      const st = p.steps || lumpSteps(p);
      nst += st.length + 1;
      if (st.length) hi = Math.max(hi, st[st.length - 1].e);
      if (!p.hold) hi = Math.max(hi, p.key);
      if ((p.hold && !last.hold) || (!!p.hold === !!last.hold && p.key > last.key)) last = p;
    }
    if (m + 1 > rc) {
      rc = Math.max(m + 1, rc * 2, 256);
      cKey = new Float64Array(rc);
      cFade = new Float64Array(rc);
      cKeep = new Uint8Array(rc);
      cOff = new Int32Array(rc);
      cSafe = new Float64Array(rc);
    }
    if (nst > rcs) {
      rcs = Math.max(nst, rcs * 2, 1024);
      cE = new Float64Array(rcs);
      cT = new Float64Array(rcs);
    }
    for (let i = 0, q = 0; i < m; i++) {
      const p = ps[i],
        st = p.steps;
      cKey[i] = p.key;
      cFade[i] = p.key * fade;
      cKeep[i] = p === last || p.hold ? 1 : 0;
      cSafe[i] = fading ? p.key - p.key * fade * 0.5 : p.key;
      if (fading && !(p.key > 1e-100 && p.key < 1e100 && fade > 1e-6 && fade < 1e6)) cSafe[i] = -Infinity;
      cOff[i] = q;
      cT[q++] = p.nt;
      for (let j = 0; j < st.length; j++) {
        cE[q] = st[j].e;
        cT[q++] = st[j].tr;
      }
      cOff[i + 1] = q;
    }
    const countAt = (tol) => {
      let c = 0;
      for (let i = 0; i < m; i++) {
        if (!(tol < cSafe[i]) && !cKeep[i]) {
          const key = cKey[i];
          if (tol >= key) continue;
          const f = fading ? (key - tol) / cFade[i] : 1;
          if ((f >= 1 ? 1 : f) < 0.35) continue;
        }
        let q = cOff[i];
        const e = cOff[i + 1] - 1;
        while (q < e && cE[q + 1] <= tol) q++;
        c += cT[q];
      }
      return c;
    };
    hi = Math.max(hi, prevTol, 1e-9);
    let tol = hi;
    if (countAt(hi) <= target) {
      let lo = prevTol;
      if (countAt(lo) <= target) tol = lo;
      else {
        lo = Math.max(lo, hi * 1e-4);
        for (let it = 0; it < 16; it++) {
          const mid = Math.sqrt(lo * hi);
          if (countAt(mid) > target) lo = mid;
          else hi = mid;
        }
        tol = hi;
      }
    }
    const planP = [],
      planS = [],
      planL = [];
    let A1 = 0,
      lost = 0,
      ds = 0,
      dw = 0;
    gm.fill(0);
    for (let i = 0; i < m; i++) {
      const p = ps[i],
        mo = p.id * na,
        pr = p.proj;
      for (let k = 0; k < na; k++) gm[k] += (MEAN[mo + k] * pr) / A0;
      const l = life(p, tol, p === last);
      if (gone(l)) {
        lost += pr;
        ds += p.size * pr;
        dw += pr;
        continue;
      }
      const st = stepAt(p, tol),
        part = 1 - l;
      if (part > 0) {
        lost += pr * part;
        ds += p.size * pr * part;
        dw += pr * part;
      }
      A1 += pr * l;
      planP.push(p);
      planS.push(st);
      planL.push(l);
    }
    const np = planP.length;
    const fat = Math.min(ps[0].tube ? o.maxWiden : o.maxWiden * o.maxWiden, A0 / Math.max(A1, 1e-20));
    const lostShare = lost / A0;
    let se = 0,
      sw = 0,
      top = 0,
      ntMax = 0;
    for (let i = 0; i < np; i++) {
      const p = planP[i],
        st = planS[i],
        d = (st ? st.e : 0) + (fat - 1) * p.rm * o.widenErr;
      se += d * d * p.proj;
      sw += p.proj;
      if (st && st.e > top) top = st.e;
      ntMax += st ? st.tr : p.nt;
    }
    let err = Math.sqrt(se / (sw || 1));
    err = Math.max(err, top * o.top);
    if (dw > 0) err = Math.max(err, (ds / dw) * o.pruneErr * Math.min(1.5, 0.5 + lostShare * 2));
    const inh = o.inherit * Math.min(1, lostShare * 2);
    if (lean) {
      if (!OB.OI || OB.OI.length < ntMax * 3) {
        const c = Math.max(ntMax * 2, 4096);
        OB.OI = new Uint32Array(c * 3);
        OB.SR = new Uint32Array(c);
        OB.PT = new Uint32Array(c);
      }
      OI = OB.OI;
      SR = OB.SR;
      PT = OB.PT;
    } else {
      OI = new Uint32Array(ntMax * 3);
      SR = new Uint32Array(ntMax);
      PT = new Uint32Array(ntMax);
    }
    oi = 0;
    let state;
    if (lean) {
      for (let i = 0; i < prevP.length; i++) stateOf[prevP[i].id] = null;
      state = stateOf;
      prevP = planP;
    } else state = new Map();
    const shifting = na && inh > 0.02;
    for (let i = 0; i < np; i++) {
      const p = planP[i],
        st = planS[i],
        l = planL[i],
        f = fat * l * (!p.tube && st ? st.fill : 1);
      let shift = null;
      if (shifting) {
        const mo = p.id * na;
        shift = shiftB;
        for (let k = 0; k < na; k++) shift[k] = (gm[k] - MEAN[mo + k]) * inh;
      }
      const S0 = { f, l, st, keep: null, out: null, pk: null, n: 0, tip: -1, at: null, map: null };
      if (lean) state[p.id] = S0;
      else state.set(p.id, S0);
      if (p.tube) emitTube(p, st, f, l, shift, S0);
      else emitLump(p, st, f, l, shift, tri, S0);
    }
    if (!oi) return null;
    return {
      indices: OI.subarray(0, oi * 3),
      src: SR.subarray(0, oi),
      part: PT.subarray(0, oi),
      err: err * o.scale,
      tol,
      state,
      internal: true,
    };
  }
  function emitTube(p, st, f, l, shift, rec) {
    const tb = p.tube,
      a = tb.a,
      s = tb.s,
      rings = tb.rings,
      cap = tb.cap,
      C = tb.C,
      imp = tb.imp,
      t0 = tb.t0;
    if (!st && f === 1 && !shift) {
      const J = p.J,
        T = p.T,
        id = p.id;
      for (let k = 0; k < p.nt; k++) {
        SR[oi] = T[k];
        PT[oi] = id;
        OI[oi * 3] = J[k * 3];
        OI[oi * 3 + 1] = J[k * 3 + 1];
        OI[oi * 3 + 2] = J[k * 3 + 2];
        oi++;
      }
      return;
    }
    oflip = tb.flip;
    opid = p.id;
    const n = st ? st.n : s,
      tol = st ? st.tol : -1;
    let keep = lean && st ? st.keep : null;
    if (!keep) {
      keep = [];
      for (let k = 0; k < rings; k++) if (imp[k] > tol) keep.push(k);
      if (lean && st) st.keep = keep;
    }
    const nk = keep.length;
    const pk = pickOf(s, n),
      pick = pk.pick;
    let comp = (n === s ? 1 : width(s) / pk.w) * (st ? st.fill : 1);
    if (comp - 1 < o.reuse) comp = 1;
    const rad = f * comp,
      lenK = l < 1 ? 0.5 + 0.5 * l : 1;
    let fit = null;
    if (na && o.smooth > 0 && nk < rings) {
      if (lean && st) {
        fit = st.fit;
        if (fit === undefined) fit = st.fit = fitShade(tb, keep);
      } else fit = fitShade(tb, keep);
    }
    const same = Math.abs(rad - 1) < 0.01 && !shift && lenK === 1 && !fit;
    const shrink = lenK < 1;
    const out = new Uint32Array(nk * n);
    const rx = C[0],
      ry = C[1],
      rz = C[2];
    if (!same && S.n + nk * n + 1 > S.cap) while (S.n + nk * n + 1 > S.cap) S.grow();
    const SX = S.X,
      SA = S.A,
      SC = S.scale;
    for (let q = 0; q < nk; q++) {
      const k = keep[q],
        c = k * 4,
        c0 = C[c],
        c1 = C[c + 1],
        c2 = C[c + 2];
      const cx = shrink ? rx + (c0 - rx) * lenK : c0,
        cy = shrink ? ry + (c1 - ry) * lenK : c1,
        cz = shrink ? rz + (c2 - rz) * lenK : c2;
      const base = a + k * s,
        fq = q * na;
      for (let i = 0; i < n; i++) {
        const sv = base + pick[i];
        if (same) {
          out[q * n + i] = sv;
          continue;
        }
        const v = na ? S.addBare(sv) : S.add(sv);
        SX[v * 3] = cx + (X[sv * 3] - c0) * rad;
        SX[v * 3 + 1] = cy + (X[sv * 3 + 1] - c1) * rad;
        SX[v * 3 + 2] = cz + (X[sv * 3 + 2] - c2) * rad;
        SC[v] = f;
        if (na) {
          const d = v * na,
            b = sv * na;
          if (fit) {
            if (shift) for (let j = 0; j < na; j++) SA[d + j] = A[b + j] + fit[fq + j] + shift[j];
            else for (let j = 0; j < na; j++) SA[d + j] = A[b + j] + fit[fq + j] + 0;
          } else if (shift) for (let j = 0; j < na; j++) SA[d + j] = A[b + j] + 0 + shift[j];
          else for (let j = 0; j < na; j++) SA[d + j] = A[b + j] + 0 + 0;
        }
        out[q * n + i] = v;
      }
    }
    rec.keep = keep;
    rec.out = out;
    rec.pk = pk;
    rec.n = n;
    rec.tip = -1;
    if (!lean) rec.pick = pick;
    let at = lean && st ? st.at : null;
    if (!at) {
      at = new Int32Array(rings);
      for (let k = 0, r = 0; k < rings; k++) {
        while (r + 1 < nk && keep[r + 1] <= k) r++;
        at[k] = r;
      }
      if (lean && st) st.at = at;
    }
    rec.at = at;
    const lastT = t0 + p.nt - 1;
    for (let q = 0; q + 1 < nk; q++) {
      const r0 = q * n,
        r1 = r0 + n,
        sb = t0 + keep[q] * 2 * s;
      for (let i = 0; i < n; i++) {
        const i1 = i + 1 < n ? i + 1 : 0,
          x = out[r0 + i],
          y = out[r0 + i1],
          x2 = out[r1 + i],
          y2 = out[r1 + i1];
        const sr = Math.min(lastT, sb + pick[i] * 2);
        T3(x, y, y2, sr);
        T3(x, y2, x2, Math.min(lastT, sr + 1));
      }
    }
    if (cap) {
      const sv = a + rings * s;
      let tp = sv;
      if (!same && (shrink || shift || fit)) {
        tp = S.add(sv);
        const c = rings * 4;
        S.X[tp * 3] = rx + (C[c] - rx) * lenK;
        S.X[tp * 3 + 1] = ry + (C[c + 1] - ry) * lenK;
        S.X[tp * 3 + 2] = rz + (C[c + 2] - rz) * lenK;
        const fq = nk * na;
        if (na)
          for (let j = 0; j < na; j++)
            S.A[tp * na + j] = A[sv * na + j] + (fit ? fit[fq + j] : 0) + (shift ? shift[j] : 0);
      }
      rec.tip = tp;
      const q = nk - 1,
        k = keep[q];
      for (let i = 0; i < n; i++) {
        const sr = Math.min(lastT, k === rings - 1 ? t0 + k * 2 * s + pick[i] : t0 + k * 2 * s + pick[i] * 2);
        T3(out[q * n + i], out[q * n + ((i + 1) % n)], tp, sr);
      }
    }
  }
  function fitShade(tb, keep) {
    const { L, nn, rings } = tb,
      m = keep.length,
      str = o.smooth * Math.min(1, Math.max(0, (1 - m / rings - 0.3) / 0.5));
    let big = 0;
    if (str <= 0) return null;
    const acc = new Float64Array((m + 1) * na);
    for (let q = 0; q < m; q++) {
      const k = keep[q],
        k0 = q ? (keep[q - 1] + k) >> 1 : 0,
        k1 = q + 1 < m ? (keep[q + 1] + k) >> 1 : nn - 1;
      if (k1 === k0) continue;
      const cnt = k1 - k0 + 1;
      for (let j = 0; j < na; j++) {
        let s = 0;
        for (let r = k0 * na + j, e = k1 * na + j; r <= e; r += na) s += L[r];
        const d = (s / cnt - L[k * na + j]) * str;
        acc[q * na + j] = d;
        const ad = Math.abs(d);
        if (ad > big) big = ad;
      }
    }
    return big > o.fitMin ? acc : null;
  }
  function lumpPoint(p, x, y, z, f, l, out, at) {
    const c = p.c,
      ax = p.ax;
    if (p.long) {
      const r = p.root,
        dx = x - r[0],
        dy = y - r[1],
        dz = z - r[2],
        t = dx * ax[0] + dy * ax[1] + dz * ax[2],
        lenK = l < 1 ? 0.5 + 0.5 * l : 1;
      out[at] = r[0] + ax[0] * t * lenK + (dx - ax[0] * t) * f;
      out[at + 1] = r[1] + ax[1] * t * lenK + (dy - ax[1] * t) * f;
      out[at + 2] = r[2] + ax[2] * t * lenK + (dz - ax[2] * t) * f;
    } else {
      const g = Math.sqrt(f);
      out[at] = c[0] + (x - c[0]) * g;
      out[at + 1] = c[1] + (y - c[1]) * g;
      out[at + 2] = c[2] + (z - c[2]) * g;
    }
  }
  function emitLump(p, st, f, l, shift, tri, rec) {
    const J = st ? st.idx : p.J,
      src = st ? st.src : p.T;
    if (Math.abs(f - 1) < 0.01 && !shift) {
      for (let k = 0; k < src.length; k++) tri(J[k * 3], J[k * 3 + 1], J[k * 3 + 2], src[k], p.id);
      return;
    }
    const map = new Map();
    rec.map = map;
    const get = (sv) => {
      let v = map.get(sv);
      if (v !== undefined) return v;
      v = S.add(sv);
      lumpPoint(p, X[sv * 3], X[sv * 3 + 1], X[sv * 3 + 2], f, l, S.X, v * 3);
      S.scale[v] = f;
      if (shift) for (let j = 0; j < na; j++) S.A[v * na + j] = A[sv * na + j] + shift[j];
      map.set(sv, v);
      return v;
    };
    for (let k = 0; k < src.length; k++) tri(get(J[k * 3]), get(J[k * 3 + 1]), get(J[k * 3 + 2]), src[k], p.id);
  }
  function morph(id, v, state, T) {
    const p = P[id],
      sv = S.from[v],
      q = lean ? state[id] : state.get(id),
      SX = S.X,
      tb = p.tube;
    if (!lean) {
      T.a = T.b = T.c = v;
      T.u = T.v = 0;
    }
    if (tb) {
      const a = tb.a,
        s = tb.s,
        nn = tb.nn,
        k = Math.min(nn - 1, Math.floor((sv - a) / s));
      if (!q) {
        const C = tb.C,
          c = k * 4;
        T.a = T.b = T.c = v;
        T.u = T.v = 0;
        T.x = C[0] + (C[c] - C[0]) * 0.3;
        T.y = C[1] + (C[c + 1] - C[1]) * 0.3;
        T.z = C[2] + (C[c + 2] - C[2]) * 0.3;
        return T;
      }
      const out = q.out;
      if (!out) return setT(T, SX, sv, sv, sv, 0, 0);
      if (k === tb.rings) {
        const tip = q.tip;
        return setT(T, SX, tip, tip, tip, 0, 0);
      }
      const keep = q.keep,
        n = q.n,
        m = keep.length,
        pk = q.pk,
        i = (sv - a) % s;
      let j, j1, s0, r;
      if (k >= 0) {
        j = pk.J0[i];
        j1 = pk.J1[i];
        s0 = pk.S0[i];
        r = q.at[k];
      } else {
        const pick = pk.pick;
        j = 0;
        while (j + 1 < n && pick[j + 1] <= i) j++;
        j1 = (j + 1) % n;
        s0 = (i - pick[j]) / ((j + 1 < n ? pick[j + 1] : s) - pick[j]);
        r = 0;
        while (r + 1 < m && keep[r + 1] <= k) r++;
      }
      const x = out[r * n + j],
        y = out[r * n + j1],
        k0 = keep[r];
      if (k === k0) return setT(T, SX, x, y, y, s0, 0);
      const arc = tb.arc;
      if (r + 1 < m) {
        const k1 = keep[r + 1],
          t = (arc[k] - arc[k0]) / (arc[k1] - arc[k0] || 1),
          x2 = out[(r + 1) * n + j],
          y2 = out[(r + 1) * n + j1];
        return s0 >= t ? setT(T, SX, x, y, y2, s0 - t, t) : setT(T, SX, x, y2, x2, s0, t - s0);
      }
      const t = (arc[k] - arc[k0]) / (arc[nn - 1] - arc[k0] || 1);
      return setT(T, SX, x, y, q.tip, s0 * (1 - t), t);
    }
    T.a = T.b = T.c = v;
    T.u = T.v = 0;
    const set = (a, b, c, u, w) => setT(T, SX, a, b, c, u, w);
    if (!q) {
      T.x = p.root[0];
      T.y = p.root[1];
      T.z = p.root[2];
      return T;
    }
    const J = q.st ? q.st.idx : p.J,
      get = (w) => (q.map ? q.map.get(w) : w);
    const o3 = lumpTmp;
    lumpPoint(p, X[sv * 3], X[sv * 3 + 1], X[sv * 3 + 2], q.f, q.l, o3, 0);
    let best = Infinity,
      bt = 0,
      bu = 0,
      bv = 0;
    for (let t = 0; t < J.length; t += 3) {
      if (J[t] === sv) {
        const w = get(sv);
        set(w, w, w, 0, 0);
        return T;
      }
      const d = closest(SX, get(J[t]) * 3, get(J[t + 1]) * 3, get(J[t + 2]) * 3, o3[0], o3[1], o3[2]);
      if (d < best) {
        best = d;
        bt = t;
        bu = BARY[0];
        bv = BARY[1];
      }
    }
    set(get(J[bt]), get(J[bt + 1]), get(J[bt + 2]), bu, bv);
    return T;
  }
  const lumpTmp = new Float64Array(3);
  return { rest, n, info, tris: (i) => P[i].T, reduce, morph, pieces: P, internal: true };
}
