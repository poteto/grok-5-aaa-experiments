//
//
//
import { SHAPE, clamp, UP } from './kit.js';
import * as Tiers from './chasm-bridge-tiers.js';

const CHEAP = { shape: SHAPE.TIE };

/* 
                        
                                     
                                                  
                                                  
                                                                            
                                         
                                                                           
                                
    
 */
export function faceOf(K, G) {
  const { M, J } = K;
  const g0 = G.o.gain ?? 1;
  const at = (d, x, y) => G.P(d)(x, y);
  const fine = (y) => G.fine && y > (G.fineTo ?? -1e9);
  //
  const base = (x, y, g, o) => ({
    skip: G.seen ? 0 : 1,
    ...(fine(y) ? {} : CHEAP),
    ...G.o,
    s: G.sOf(x),
    ...o,
    gain: g0 * g * (o.gain ?? 1),
  });
  const F = { G };
  //
  F.lap = (x0, y0, x1, y1, w = 1, d = 0.3, g = 1, o = {}, e = 0.28) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 0.7) return null;
    const ex = ((x1 - x0) / L) * e,
      ey = ((y1 - y0) / L) * e;
    return M(
      'brace',
      at(d, x0 - ex, y0 - ey),
      at(d, x1 + ex, y1 + ey),
      G.t || 0.12,
      G.w * w,
      G.N,
      base((x0 + x1) / 2, y0, g, { flat: 1, sec: 1, ...o }),
    );
  };
  //
  F.st = (x0, y0, x1, y1, w = 1, d = 0.04, g = 1, o = {}) => {
    if (Math.hypot(x1 - x0, y1 - y0) < 0.7) return null;
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0) * 0.45;
    return M(
      G.role || 'strut',
      at(d, x0, y0),
      at(d, x1, y1),
      (G.st || 0.16) * Math.min(1.3, w),
      G.w * w,
      G.N,
      base((x0 + x1) / 2, y0, g, { sec: 1, ...(steep ? { cut0: UP, cut1: UP } : {}), ...o }),
    );
  };
  //
  F.girt = (k, i0, i1, w = 1, o = {}, deep = 0) => {
    const y = G.Y(k) + (G.gy ?? 0.14),
      step = G.curved ? 1 : i1 - i0,
      d = G.gd ?? 0.2,
      e = G.ge ?? 0.4;
    for (let i = i0; i < i1; i += step) {
      const j = Math.min(i1, i + step),
        a = G.X(i, y) - (i === i0 ? e : 0),
        b = G.X(j, y) + (j === i1 ? e : 0);
      const q = base((a + b) / 2, y, 1.04, { open: (i === i0 ? 1 : 0) | (j === i1 ? 2 : 0), ...o });
      if (deep)
        J.pack('thrust', at(d + 0.03, a, y), at(d + 0.03, b, y), G.N, 0.24, G.w * w * (G.belt || 1.6), {
          ...q,
          nd: 2,
          na: 1,
          gap: 0.05,
          real: fine(y),
        });
      else M('girt', at(d, a, y), at(d, b, y), (G.t || 0.12) + 0.02, G.w * w, G.N, { flat: 1, sec: 1, ...q });
    }
  };
  return F;
}

/*                                             */
export function runs(G, i0, i1, k, fn) {
  let a = -1;
  for (let i = i0; i <= i1; i++) {
    const y = i < i1 && G.ok(i, k);
    if (y && a < 0) a = i;
    if (!y && a >= 0) {
      fn(a, i);
      a = -1;
    }
  }
}

/*                                                                                                                            */
export const pick = (sys, i, k) =>
  sys === 'c'
    ? (i + k) % 2
      ? 'C'
      : '/'
    : sys === 'k'
      ? (i + 2 * k) % 3
        ? '/'
        : 'C'
      : sys === 'a'
        ? (i + k) % 2
          ? 'A'
          : 'V'
        : sys;

/* 
                                                                                                           
                                                                                                            
                                                 
 */
export function cell(F, kind, i, k, dir = 1, w = 1, o = {}) {
  const G = F.G;
  if (!kind) return;
  const hi = G.Y(k) - (G.top ?? 0.42),
    lo = (G.bot ? G.bot(i, k) : G.Y(k + 1)) + (G.low ?? 0.38);
  if (hi - lo < 0.8) return;
  const ins = G.framed ? 0.1 : -0.1;
  const a = (y) => G.X(i, y) + (G.hw ? G.hw(i, k) : 0.2) + ins,
    b = (y) => G.X(i + 1, y) - (G.hw ? G.hw(i + 1, k) : 0.2) - ins;
  const ww = w * (1 + 0.15 * clamp((k - 4) / 8));
  const put = (x0, y0, x1, y1, wt, front, g, q = o) =>
    G.framed
      ? F.st(x0, y0, x1, y1, wt, front ? 0.08 : -0.1, g, q)
      : F.lap(x0, y0, x1, y1, wt, (G.gd ?? 0.2) + (front ? 0.14 : -0.12), g, q);
  const lean = (sg, wt, front, g, q) =>
    sg > 0 ? put(a(lo), lo, b(hi), hi, wt, front, g, q) : put(b(lo), lo, a(hi), hi, wt, front, g, q);
  const ym = (hi + lo) / 2;
  const half = () =>
    F.lap(
      G.X(i, ym),
      ym,
      G.X(i + 1, ym),
      ym,
      ww * 0.8,
      G.framed ? -0.24 : (G.gd ?? 0.2) - 0.26,
      0.9,
      { ...o, role: 'girt' },
      0.1,
    );
  if (kind === 'X') {
    lean(dir, ww, 1, 1.04);
    lean(-dir, ww * 0.9, 0, 0.9);
  } else if (kind === 'C') {
    lean(dir, ww * 1.12, 1, 1.04);
    lean(-dir, ww * 0.75, 0, 0.86);
  } else if (kind === 'D') {
    lean(dir, ww * 1.3, 1, 1.04, { ...o, ply: [1, 2], gap: 0.04 });
    lean(-dir, ww * 1.1, 0, 0.9);
    half();
  } else if (kind === 'H') {
    lean(dir, ww * 1.25, 1, 1.04);
    half();
  } else if (kind === 'A' || kind === 'V') {
    const [y0, y1] = kind === 'A' ? [lo, hi] : [hi, lo],
      m = (a(y1) + b(y1)) / 2;
    put(a(y0), y0, m - 0.12, y1, ww * 1.05, 1, 1.02);
    put(b(y0), y0, m + 0.12, y1, ww * 1.05, 1, 0.95);
  } else lean(dir, ww * 1.15, 1, 1.02);
}

//
const PLANS = { w: [[1, 'C', '/']], w2: [[1, 'A', 'Z']] };

/*                                                                             */
export function planStretches(K, run) {
  const { units, list } = run;
  const groups = [];
  for (const u of units) {
    //
    if (u.u === 'N')
      groups.push({ i0: u.i0, i1: u.i0 + 1, braced: 0, u: u.u }, { i0: u.i0 + 1, i1: u.i1, braced: 1, u: u.u });
    else groups.push({ i0: u.i0, i1: u.i1, braced: u.u === 'T' || u.u === 'G' ? 1 : 0, u: u.u });
  }
  groups.forEach((g, gi) => {
    g.gi = gi;
    if (g.braced && run.tag === 'w') {
      list[g.i0].pri = list[g.i1].pri = 1;
      list[g.i0].lead = 1;
      list[g.i1].lead = 2;
    }
  });
  run.groups = groups;
  Tiers.planStretches(K, run);
  return groups;
}

/*                                                        */
export function braceStretches(K, run, Q) {
  const { list, tag, groups } = run,
    { C, D } = K;
  Tiers.braceStretches(K, run, Q);
  if (tag !== 'w') return;
  const mid = (list[0].s + list[list.length - 1].s) / 2;
  for (const g of groups)
    for (const sd of [-1, 1]) {
      const { i0, i1 } = g,
        s0 = list[i0].s,
        s1 = list[i1].s,
        sm = (s0 + s1) / 2,
        n = i1 - i0,
        close = K.close(sm),
        seen = sd > 0;
      const qs = Q.slice(i0, i1),
        m = Math.min(1, Math.max(0, ...qs.map((q) => q.P.length)));
      if (!m) continue;
      //
      const dir = tag === 'w' || (tag === 'm' && sm > mid) ? -1 : 1;
      K.env = { hw: (y) => K.ubAt(sm, y), top: K.CAP_BOT };
      const hf = K.heft(sm);
      const R = K.at('st' + tag + g.gi + sd, sm);
      K.detail = 0;
      K.W.flex = null;
      //
      const inner = tag === 'w' && seen;
      const F = faceOf(K, {
        n,
        m,
        curved: 1,
        seen,
        fine: close && seen && tag === 'w',
        fineTo: K.line(6) - 1,
        framed: inner,
        X: (i) => list[i0 + i].s,
        Y: (k) => K.line(k),
        ok: (i, k) => {
          const p = qs[i]?.P[k];
          return !!p && p.yT - p.yB > K.PITCH * 0.6;
        },
        bot: (i, k) => qs[i].P[k].yB,
        hw: (i, k) => K.halfAt(list[i0 + i], k),
        P: (d) => (s, y) => C(s, sd * (K.ubAt(s, y) + d), y),
        N: K.nrmF(sd, sm),
        sOf: (x) => x,
        w: (D.fw ?? 0.3) * (g.u === 'N' ? 1.06 : tag === 'w' ? 1.05 : 0.95) * hf,
        gd: 0.24,
        o: { gain: seen ? 1.04 + R.s(0.03) : 0.74 },
      });
      const G = F.G,
        last = g.i1 === list.length - 1;
      const shift = (g.u === 'N' ? g.gi >> 2 : g.gi >> 1) % 2,
        plan = PLANS[tag + (shift ? '2' : '')] || PLANS.e;
      for (let k = 0, z = 0; k < m; z++) {
        const [len, strong, light] = plan[Math.min(z, plan.length - 1)];
        const k2 = Math.min(m, k + len);
        //
        const tone = [1.12, 0.86, 1.06, 0.84][(z + shift) % 4] * (g.braced ? 1.04 : 0.96),
          sv = [0.1, -0.1, 0.05, -0.05][(z + 2 * shift) % 4];
        for (; k < k2; k++) {
          const end = seen && k === k2 - 1 && k < m - 1 && g.braced;
          if (seen || k % 2 || tag === 'w')
            runs(G, 0, n, k, (a, b) =>
              F.girt(k + 1, a, b, g.braced ? 1.05 : 0.95, seen ? { gain: tone } : {}, end ? 1 : 0),
            );
          for (let i = 0; i < n; i++) {
            if (!G.ok(i, k)) continue;
            const gi = i0 + i;
            let kind;
            if (g.braced) kind = seen ? pick(strong, gi, k) : k % 2 === 0 || tag === 'w' ? '/' : '';
            else if (g.u === 'B') kind = seen ? 'Z' : '';
            else kind = seen ? pick(light, gi, k) : k % 2 || tag === 'w' ? '/' : '';
            cell(
              F,
              kind,
              i,
              k,
              kind === 'Z' ? ((gi + k) % 2 ? 1 : -1) : dir,
              g.braced ? 1.05 : 1.0,
              seen ? { gain: tone, sv, ...(g.braced ? { main1: 1 } : {}) } : {},
            );
          }
        }
      }
      //
      if (inner && last && G.ok(n - 1, 0))
        F.lap(G.X(n - 1), G.Y(1) + 0.45, G.X(n), G.Y(0) - 0.3, 1.1, 0.3, 1, {}, 0.35);
      //
      if (seen)
        for (let i = 0; i < n; i++)
          for (const p of qs[i].P) {
            if (p.k > 0 || G.ok(i, p.k) || p.yT - p.yB < 1.4) continue;
            const a = G.X(i),
              b = G.X(i + 1),
              [u, v] = qs[i].A.H > qs[i].B.H ? [a, b] : [b, a];
            if (inner) F.st(u + (v > u ? 0.3 : -0.3), p.yB + 0.3, v - (v > u ? 0.3 : -0.3), p.yT - 0.25, 1, 0.05);
            else F.lap(u, p.yB + 0.3, v, p.yT - 0.25, 1, 0.36, 1, {}, 0.25);
          }
    }
  K.W.flex = null;
  K.env = null;
  K.detail = 1;
}
