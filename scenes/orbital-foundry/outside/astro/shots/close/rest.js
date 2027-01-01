//
//
//
import {
  add,
  sub,
  mad,
  cross,
  len,
  norm,
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qmul,
  qrot,
  qslerp,
  qlog,
  xf,
  xinv,
  xmul,
  mat,
  D2R,
} from '../../math.js';

const DIG = ['thumb', 'index', 'middle', 'ring', 'little'];
const PALM = 5,
  CUFF = 6,
  HEEL = 7;

/*                                                                       */
export function topOf(meshes, x0, z0, x1, z1, c = 0.0015) {
  const nx = Math.ceil((x1 - x0) / c),
    nz = Math.ceil((z1 - z0) / c),
    H = new Float32Array(nx * nz).fill(-1);
  const put = (i, j, y) => {
    if (i >= 0 && j >= 0 && i < nx && j < nz && y > H[j * nx + i]) H[j * nx + i] = y;
  };
  for (const { P, I, s = 0, n = I.length, off = [0, 0, 0] } of meshes)
    for (let t = s; t < s + n; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      const ay = P[a + 1] + off[1],
        by = P[b + 1] + off[1],
        cy = P[d + 1] + off[1];
      if (ay < 0.12 && by < 0.12 && cy < 0.12) continue;
      const ax = (P[a] + off[0] - x0) / c,
        az = (P[a + 2] + off[2] - z0) / c,
        bx = (P[b] + off[0] - x0) / c,
        bz = (P[b + 2] + off[2] - z0) / c,
        cx = (P[d] + off[0] - x0) / c,
        cz = (P[d + 2] + off[2] - z0) / c;
      const i0 = Math.floor(Math.min(ax, bx, cx)),
        i1 = Math.floor(Math.max(ax, bx, cx)),
        j0 = Math.floor(Math.min(az, bz, cz)),
        j1 = Math.floor(Math.max(az, bz, cz));
      if (i1 < 0 || j1 < 0 || i0 >= nx || j0 >= nz) continue;
      put(Math.floor(ax), Math.floor(az), ay);
      put(Math.floor(bx), Math.floor(bz), by);
      put(Math.floor(cx), Math.floor(cz), cy);
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-9) continue;
      for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
          const px = i + 0.5,
            pz = j + 0.5,
            w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den,
            w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den,
            w2 = 1 - w0 - w1;
          if (w0 < -1e-3 || w1 < -1e-3 || w2 < -1e-3) continue;
          const y = w0 * ay + w1 * by + w2 * cy,
            k = j * nx + i;
          if (y > H[k]) H[k] = y;
        }
    }
  //
  const D = new Float32Array(H.length);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = -1;
      for (let v = Math.max(0, j - 1); v <= Math.min(nz - 1, j + 1); v++)
        for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) if (H[v * nx + u] > m) m = H[v * nx + u];
      D[j * nx + i] = m;
    }
  const at = (F, x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : F[j * nx + i];
  };
  return { raw: (x, z) => at(H, x, z), top: (x, z) => at(D, x, z) };
}

/*                                                                                                    */
export function meshesOf(it, t, dur) {
  const m = [].concat(it.model || [])[0];
  if (!m?.mesh?.positions) return [];
  let P = m.mesh.positions;
  const I = m.mesh.indices;
  const def = [].concat(it.o?.deform || [])[0],
    fn = typeof def === 'function' ? def : def?.fn || def?.apply;
  if (fn)
    try {
      //
      const O = new Float32Array(P.length),
        r = fn(t, O);
      if (r !== false && O.some((v) => v)) {
        const Q = Float32Array.from(P),
          seen = new Uint8Array(P.length / 3);
        let k = 0;
        for (let i = 0; i < I.length; i++) {
          const v = I[i];
          if (seen[v]) continue;
          seen[v] = 1;
          Q[v * 3] = O[k * 3];
          Q[v * 3 + 1] = O[k * 3 + 1];
          Q[v * 3 + 2] = O[k * 3 + 2];
          k++;
        }
        P = Q;
      }
    } catch {}
  let G = null;
  try {
    G = typeof it.o?.groups === 'function' ? it.o.groups(t, t / dur) : it.o?.groups;
  } catch {}
  const out = [];
  for (const p of m.parts || [{ start: 0, count: I.length }]) {
    const g = G?.[p.group],
      off = g ? [g[12], g[13], g[14]] : [0, 0, 0];
    const L = p.dense?.levels;
    if (L?.length)
      for (const l of L) {
        if (l.positions && l.indices) out.push({ P: l.positions, I: l.indices, off });
      }
    else if (p.count) out.push({ P, I, s: p.start, n: p.count, off });
  }
  return out;
}

export function groupsOf(g) {
  const n = g.positions.length / 3,
    K = new Int8Array(n).fill(-1),
    I = g.indices;
  for (const p of g.parts) {
    let k = DIG.findIndex((d) => p.name.includes(d));
    if (k < 0) k = /cuff|hem|switch|ring|band|gaunt/.test(p.name) ? CUFF : PALM;
    for (let t = p.start; t < p.start + p.count; t++) {
      const v = I[t];
      if (K[v] < 0 || k < 5) K[v] = k;
    }
  }
  return K;
}

//
const OFF = [0, 6, 11, 16, 21],
  LEN = [6, 5, 5, 5, 5];

/* 
                                                                                      
                                                      
 */
export function restLayer(o) {
  const { sample: base, solveArm, side: s, unit, free, grip, contact } = o,
    O = o.opt || {};
  const N = s ? 'R' : 'L',
    BONES = ['scye', 'uarm', 'farm', 'cuff', 'hand'].map((n) => n + N);
  let GAP = O.gap ?? 0.0005;
  let fit = null,
    glove = null,
    busy = false,
    tick = 0;
  const cache = new Map();
  const T = grip - free;
  const handIn = (r, t) => xmul(xinv(unit(t)), xmul(r.T, r.P.B['hand' + N]));
  //
  const keep = (t) => (t <= free ? 1 : 1 - smoother(free + 0.1, grip - 0.3, t));
  //
  const rise = (t) => {
    if (!fit?.rise || t <= free) return 0;
    const u = (t - free) / T;
    return fit.rise * smooth(0, 0.2, u) * (1 - smooth(0.3, 0.85, u));
  };
  const stay = (t) => (t <= free ? 0 : (fit?.stay ?? 0.6) * (1 - smoother(free, free + 0.7 * T, t)));
  const place = (t, r, F, w, up, hold_ = 0) => {
    const U = unit(t),
      H0 = xmul(xinv(U), xmul(r.T, r.P.B['hand' + N]));
    let p0 = H0.p,
      q0 = H0.q;
    if (hold_ > 0 && F.H0) {
      p0 = [lerp(p0[0], F.H0.p[0], hold_), p0[1], lerp(p0[2], F.H0.p[2], hold_)];
      q0 = qslerp(q0, F.H0.q, hold_);
    }
    const H = { q: qmul(qslerp([0, 0, 0, 1], F.dq, w), q0), p: add(p0, [F.d[0] * w, F.d[1] * w + up, F.d[2] * w]) };
    const L = xmul(xinv(r.T), xmul(U, H)),
      A = r.P.arm[s];
    const pole = norm(reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh))));
    return solveArm(s, L.p, L.q, pole, A);
  };
  const sample = (t) => {
    const r = base(t);
    if (!fit || t >= grip) return r;
    const hit = cache.get(t);
    if (hit) return hit;
    const Q = place(t, r, fit, keep(t), rise(t), stay(t));
    const out = { T: r.T, P: { ...r.P, B: { ...r.P.B }, arm: r.P.arm.slice() } };
    for (const n of BONES) out.P.B[n] = Q.B[n];
    out.P.arm[s] = Q.arm[s];
    if (cache.size > 4000) cache.clear();
    cache.set(t, out);
    return out;
  };
  //
  const offsets = (inp, c, w) => {
    const b = glove.solve({ ...inp, fingers: undefined, spread: 0, squeeze: 0 }).controls,
      f = {};
    for (let k = 0; k < 5; k++) {
      const a = [];
      for (let j = 0; j < LEN[k]; j++) a.push((c[OFF[k] + j] - b[OFF[k] + j]) * w);
      f[DIG[k]] = a;
    }
    return f;
  };
  const shape = (inp, c, w = 1) => ({ ...inp, spread: 0, squeeze: 0, fingers: offsets(inp, c, w) });
  //
  const hold = (t) =>
    t <= free ? 1 : 1 - smoother(free + (fit?.lag ?? 0.2), free + (fit?.lag ?? 0.2) + (fit?.give ?? 0.7), t);
  const drive = (t, inp) => {
    if (!fit || busy) return null;
    const w = hold(t);
    if (w <= 0) return null;
    const out = shape(inp, fit.c, w);
    if (w < 1 && inp.fingers)
      for (let k = 0; k < 5; k++) {
        const v = inp.fingers[DIG[k]];
        if (typeof v !== 'number') continue;
        const a = out.fingers[DIG[k]],
          e = v * (1 - w);
        if (k === 0) {
          a[3] += e * 25;
          a[4] += e * 35;
          a[1] += e * 10;
        } else {
          a[1] += e * 35;
          a[2] += e * 40;
          a[3] += e * 25;
        }
      }
    return out;
  };
  const touches = [];
  const report = { on: false };
  function refit(C, body) {
    const t0 = Date.now();
    const W = body?.gloves,
      g = W?.gloves?.[N];
    const it = C?.byId?.get?.('soft.cargo') || C?.items?.find?.((i) => /(^|\/)soft\.cargo$/.test(i.id));
    if (!g?.pose || !g.solve || !g.parts || !it) {
      report.why = 'no glove or unit mesh';
      return;
    }
    fit = null;
    cache.clear();
    glove = g;
    //
    if (O.gap == null && g.info?.dense === 'live') GAP = 0.001;
    const tm = Math.min(1.2, free / 2);
    const flush = () => {
      for (let i = 0; i < 4; i++) body.state(-50 - ++tick);
      g.flush?.();
      cache.clear();
    };
    flush();
    const r0 = base(tm),
      H0 = handIn(r0, tm);
    const top = topOf(meshesOf(it, tm, C.duration || 5), H0.p[0] - 0.3, -0.26, H0.p[0] + 0.32, 0.26);
    if (top.raw(H0.p[0] + 0.05, H0.p[2]) < 0) {
      report.why = 'no surface';
      return;
    }
    busy = true;
    let inp0;
    try {
      inp0 = W.input(tm, N);
    } finally {
      busy = false;
    }
    if (!(inp0.grip > 0.5) || !inp0.hold) {
      report.why = 'hand not resting';
      return;
    }
    const c0 = Array.from(g.solve({ ...inp0, fingers: undefined, spread: 0, squeeze: 0 }).controls);
    const K = groupsOf(g),
      nv = K.length;
    //
    const sets = Array.from({ length: 8 }, () => []);
    const P0 = Float32Array.from(g.pose(shape(inp0, c0)).positions);
    for (let i = 0; i < nv; i++) {
      const k = K[i];
      if (k < 0) continue;
      sets[k].push(i);
      if (k === PALM && -P0[i * 3 + 1] < 0.045) sets[HEEL].push(i);
    }
    const thin = sets.map((S) => {
      const st = Math.max(1, Math.floor(S.length / 260));
      return S.filter((_, i) => i % st === 0);
    });
    //
    const I = g.indices,
      mids = Array.from({ length: 8 }, () => []);
    for (let t = 0; t < I.length; t += 3) {
      const k = K[I[t]];
      if (k >= 0 && k < 6) mids[k].push(t);
    }
    const gapOf = (P, M, k, fine, F = top.top) => {
      let m = 9,
        at = -1;
      const S = fine ? sets[k] : thin[k];
      for (let q = 0; q < S.length; q++) {
        const i = S[q] * 3,
          x = P[i],
          y = P[i + 1],
          z = P[i + 2];
        const X = M[12] + M[0] * x + M[4] * y + M[8] * z,
          Y = M[13] + M[1] * x + M[5] * y + M[9] * z,
          Z = M[14] + M[2] * x + M[6] * y + M[10] * z;
        const d = Y - F(X, Z);
        if (d < m) {
          m = d;
          at = i;
        }
      }
      if (fine && k < 6)
        for (const t of mids[k]) {
          const a = I[t] * 3,
            b = I[t + 1] * 3,
            c = I[t + 2] * 3,
            x = (P[a] + P[b] + P[c]) / 3,
            y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
            z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
          const d =
            M[13] +
            M[1] * x +
            M[5] * y +
            M[9] * z -
            F(M[12] + M[0] * x + M[4] * y + M[8] * z, M[14] + M[2] * x + M[6] * y + M[10] * z);
          if (d < m) {
            m = d;
            at = a;
          }
        }
      return fine === 2
        ? {
            d: m,
            at:
              at < 0
                ? null
                : [
                    M[12] + M[0] * P[at] + M[4] * P[at + 1] + M[8] * P[at + 2],
                    M[13] + M[1] * P[at] + M[5] * P[at + 1] + M[9] * P[at + 2],
                    M[14] + M[2] * P[at] + M[6] * P[at + 1] + M[10] * P[at + 2],
                  ],
          }
        : m;
    };
    const pose = (c, inp = inp0) => g.pose(shape(inp, c)).positions;
    //
    const curl = O.curl ?? 1;
    const rest = () => {
      const c = c0.slice();
      c.splice(0, 6, O.swing ?? 30, 14, 36, 10, 14, 0);
      const sp = [3, 0.5, -2, -5];
      for (let i = 0; i < 4; i++) c.splice(OFF[i + 1], 5, sp[i], 4, 10, 6, 0);
      return c;
    };
    //
    const bend = (c, k, a) => {
      if (k === 0) {
        c[1] = a;
        c[3] = 8 + 0.3 * a;
        c[4] = 12 + 0.3 * a;
      } else {
        const q = OFF[k],
          i = k - 1;
        c[q + 1] = a;
        const e = clamp((a + 16) / 20, 0.3, 1);
        c[q + 2] = (8 + 1.5 * i) * curl * e + 0.5 * Math.max(0, a);
        c[q + 3] = (5 + i) * curl * e + 0.3 * Math.max(0, a);
      }
    };
    const RANGE = [
      [-14, 40],
      [-17, 45],
      [-17, 45],
      [-17, 45],
      [-17, 45],
    ];
    //
    const settle = (c, M, fine, ks = [0, 1, 2, 3, 4], start) => {
      const lo = RANGE.map((r) => r[0]),
        hi = RANGE.map((r) => r[1]);
      if (start)
        for (const k of ks) {
          lo[k] = Math.max(lo[k], start[k] - 6);
          hi[k] = Math.min(hi[k], start[k] + 6);
        }
      const test = (a) => {
        for (const k of ks) bend(c, k, a[k]);
        const P = pose(c);
        return [0, 1, 2, 3, 4].map((k) => (ks.includes(k) ? gapOf(P, M, k, fine) : 9));
      };
      let g0 = test(lo);
      const stuck = g0.map((v) => v < GAP);
      const g1 = test(hi);
      const loose = g1.map((v, k) => v >= GAP && !stuck[k]);
      for (let it = 0; it < (fine ? 8 : 7); it++) {
        const mid = lo.map((v, k) => (v + hi[k]) / 2),
          gm = test(mid);
        for (const k of ks) {
          if (stuck[k] || loose[k]) continue;
          if (gm[k] >= GAP) lo[k] = mid[k];
          else hi[k] = mid[k];
        }
      }
      const a = lo.map((v, k) => (loose[k] ? hi[k] : v));
      for (const k of ks) bend(c, k, a[k]);
      return { a, stuck };
    };
    const fwd = norm(reject(qrot(H0.q, [0, -1, 0]), [0, 1, 0])),
      sideAx = norm(cross(fwd, [0, 1, 0]));
    const pivot = xf(H0, [0, -0.07, -0.02]);
    const cand = (pitch, roll, back, lat = 0, yaw = 0) => {
      //
      const dq = qmul(qaxis([0, 1, 0], yaw * D2R), qmul(qaxis(sideAx, pitch * D2R), qaxis(fwd, roll * D2R)));
      const q = qmul(dq, H0.q),
        p = mad(mad(add(pivot, qrot(dq, sub(H0.p, pivot))), fwd, -back), sideAx, lat);
      return { dq, q, p };
    };
    const ends = [0, tm, free - 0.01].map((t) => [t, base(t)]);
    const loadOf = (F) => Math.max(...ends.map(([t, r]) => place(t, r, F, 1, 0).arm[s].wrist.load));
    let best = null;
    const tried = [];
    const pitches = O.pitch != null ? [O.pitch] : [0, 3, 6, 8, 10, 12, 14];
    for (const pitch of pitches)
      for (const back of O.back != null ? [O.back] : [0])
        for (const roll of O.roll != null ? [O.roll] : [0])
          for (const lat of O.lat != null ? [O.lat] : [0])
            for (const yaw of O.yaw != null ? [O.yaw] : [0]) {
              const C_ = cand(pitch, roll, back, lat, yaw),
                c = rest();
              for (let k = 0; k < 5; k++) bend(c, k, 0);
              let P = pose(c),
                M = mat(C_.q, C_.p);
              //
              let dy = GAP - Math.min(gapOf(P, M, PALM), gapOf(P, M, CUFF) - 0.004);
              const at = () => mat(C_.q, [C_.p[0], C_.p[1] + dy, C_.p[2]]);
              let S = settle(c, at(), false);
              for (let n = 0; n < 10 && S.stuck.some(Boolean); n++) {
                dy += 0.003;
                S = settle(c, at(), false);
              }
              P = pose(c);
              M = at();
              const heel = gapOf(P, M, HEEL),
                gaps = [0, 1, 2, 3, 4].map((k) => gapOf(P, M, k));
              const F = { dq: C_.dq, d: sub([C_.p[0], C_.p[1] + dy, C_.p[2]], H0.p) };
              const load = loadOf(F),
                shift = len(F.d);
              const mean = (S.a[1] + S.a[2] + S.a[3] + S.a[4]) / 4;
              const pg = gapOf(P, M, PALM);
              let cost =
                300 * shift +
                0.1 * pitch +
                0.3 * Math.abs(yaw) +
                (O.heelW ?? 600) * Math.max(0, heel - 0.005) +
                1500 * Math.max(0, pg - 0.002) +
                0.03 * (mean - 2) ** 2 +
                2000 * gaps.reduce((x, v) => x + Math.max(0, v - 0.002), 0);
              cost += 400 * Math.max(0, load - 0.85) ** 2 + 400 * Math.max(0, load - 0.97);
              tried.push({
                pitch,
                yaw,
                pg: +(pg * 1000).toFixed(1),
                cost: +cost.toFixed(2),
                shift: +(shift * 1000).toFixed(1),
                heel: +(heel * 1000).toFixed(1),
                a: S.a.map(Math.round),
                load: +load.toFixed(2),
              });
              if (!best || cost < best.cost) best = { cost, C_, dy, c, a: S.a, pitch, back, roll, lat, yaw };
            }
    if (!best) {
      report.why = 'no fit within wrist range';
      return;
    }
    //
    const { C_, c } = best;
    let dy = best.dy,
      a = best.a;
    const at = () => mat(C_.q, [C_.p[0], C_.p[1] + dy, C_.p[2]]);
    for (let n = 0; n < 3; n++) {
      const P = pose(c),
        M = at();
      const need = GAP - Math.min(gapOf(P, M, PALM, true), gapOf(P, M, CUFF, true) - 0.003);
      dy += n ? Math.max(0, need) : need;
      let S = settle(c, at(), true, undefined, n ? a : null);
      for (let m = 0; m < 15 && S.stuck.some(Boolean); m++) {
        dy += 0.002;
        S = settle(c, at(), true);
      }
      a = S.a;
    }
    const F = {
      dq: C_.dq,
      d: sub([C_.p[0], C_.p[1] + dy, C_.p[2]], H0.p),
      c,
      rise: 0,
      lag: O.lag ?? 0.15,
      give: O.give ?? 0.75,
      H0: handIn(base(free), free),
    };
    fit = F;
    flush();
    //
    const worst = (t, ks = [0, 1, 2, 3, 4, 5, 6]) => {
      const inp = W.input(t, N),
        P = g.pose(inp).positions,
        M = mat(...((h) => [h.q, h.p])(handIn(sample(t), t)));
      return Math.min(...ks.map((k) => gapOf(P, M, k, true)));
    };
    let w = 9;
    for (let t = 0; t < free; t += free / 8) w = Math.min(w, worst(t));
    w = Math.min(w, worst(free - 1e-3));
    if (w < GAP * 0.5) {
      F.d = [F.d[0], F.d[1] + GAP - w, F.d[2]];
      flush();
    }
    //
    const clearOn = (t1 = free + 0.6 * T) => {
      let m = 9,
        mt = 0;
      for (let t = free + 1 / 30; t < t1; t += t < free + 0.3 ? 1 / 30 : 1 / 15) {
        const v = worst(t) + 0.0003 - Math.min(0.004, 0.02 * Math.max(0, t - free - 0.07));
        if (v < m) {
          m = v;
          mt = t;
        }
      }
      return { m, mt };
    };
    F.rise = O.rise ?? 0.015;
    F.stay = O.stay ?? 0.5;
    flush();
    let cl = clearOn();
    for (let n = 0; n < 4 && cl.m < 0; n++) {
      F.lag += 0.08;
      F.give = Math.max(0.5, Math.min(F.give, T - 0.35 - F.lag));
      F.rise += 0.006;
      flush();
      cl = clearOn();
    }
    //
    const inp = W.input(tm, N),
      R = g.pose(inp),
      H = handIn(sample(tm), tm),
      M = mat(H.q, H.p);
    const G = [0, 1, 2, 3, 4, 5].map((k) => ({ k, ...gapOf(R.positions, M, k, 2, top.raw) }));
    const bear = G.slice(1, 5).sort((x, y) => x.d - y.d)[0];
    touches.length = 0;
    touches.push({
      who: 'B',
      hand: N,
      on: 'soft.cargo',
      t0: 0,
      t1: free,
      finger: DIG[bear.k],
      bears: G.filter((x) => x.d < 0.004).map((x) => DIG[x.k] || 'palm'),
      at: bear.at,
      point: (t) => xf(unit(t), bear.at),
      kind: 'rest',
    });
    contact.bears = DIG[bear.k];
    contact.rest = { finger: DIG[bear.k], at: bear.at };
    const A = sample(tm).P.arm[s];
    Object.assign(report, {
      on: true,
      pitch: best.pitch,
      back: best.back,
      lat: best.lat,
      yaw: best.yaw,
      shift: len(F.d),
      d: F.d,
      turn: len(qlog(F.dq)) / D2R,
      bend: a,
      rise: F.rise,
      lag: F.lag,
      clear: cl,
      load: A.wrist.load,
      load0: r0.P.arm[s].wrist.load,
      heel: gapOf(R.positions, M, HEEL, true),
      gaps: G.map((x) => x.d),
      bears: DIG[bear.k],
      tried,
      ms: Date.now() - t0,
    });
  }
  const attach = (ctx, crew) => {
    if (!ctx || !(ctx.later !== undefined || ctx.outside)) return null;
    (ctx.later ||= []).push((q, _, C) => {
      try {
        refit(C || ctx, crew?.[o.who || 'B']);
      } catch (e) {
        fit = null;
        cache.clear();
        report.why = String(e?.stack || e);
        console.warn('[close] rest layer skipped:', e?.message || e);
      }
    });
    return null;
  };
  return { sample, drive, attach, touches, report, refit };
}
