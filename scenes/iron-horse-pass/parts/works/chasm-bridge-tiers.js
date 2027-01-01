//
//
//
import { SHAPE, sub, nrm, mix, clamp, lerp, UP } from './kit.js';
import { noteRaker } from './span-runs.js';

const CHEAP = { shape: SHAPE.TIE };

/* 
                        
                                     
                                                  
                                                  
                                                                            
                                                                           
                                             
                                                                           
    
 */
export function faceOf(K, G) {
  const { M, J } = K;
  const base = { skip: G.seen ? 0 : 1, ...(G.fine ? {} : CHEAP), ...G.o };
  const g0 = G.o.gain ?? 1;
  const at = (d, x, y) => G.P(d)(x, y);
  const F = { G, tone: 1, tier: {} };
  //
  F.st = (x0, y0, x1, y1, w = 1, d = 0.04, g = 1, o = {}) => {
    if (Math.hypot(x1 - x0, y1 - y0) < 0.7) return null;
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0) * 0.45;
    return M('strut', at(d, x0, y0), at(d, x1, y1), 0.2 * Math.min(1.4, w), G.w * w, G.N, {
      ...base,
      s: G.sOf((x0 + x1) / 2),
      gain: g0 * g * F.tone,
      sec: 1,
      ...(steep ? { cut0: UP, cut1: UP } : {}),
      ...F.tier,
      ...o,
    });
  };
  //
  F.lap = (role, x0, y0, x1, y1, w = 1, d = 0.2, g = 1, e = 0.3, o = {}) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 0.7) return null;
    const ex = ((x1 - x0) / L) * e,
      ey = ((y1 - y0) / L) * e;
    return M(role, at(d, x0 - ex, y0 - ey), at(d, x1 + ex, y1 + ey), 0.15, G.w * w, G.N, {
      ...base,
      flat: 1,
      s: G.sOf((x0 + x1) / 2),
      gain: g0 * g * 0.98 * F.tone,
      sec: 1,
      ...F.tier,
      ...o,
    });
  };
  //
  F.big = (x0, y0, x1, y1, w = 1, d = 0, o = {}) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 2) return null;
    const W_ = Math.min(0.78, (G.big || 0.66) * w),
      a = at(G.out + d, x0, y0),
      b = at(G.out + d, x1, y1);
    const q = { ...base, ...(G.bigO || {}), s: G.sOf((x0 + x1) / 2), gain: (G.bigO?.gain ?? g0) * 1.08, pri: 1, ...o };
    const from = K.W.parts.length;
    const m = J.pack('raker', a, b, G.N, 0.32, W_, {
      ...q,
      nd: W_ > 0.8 ? 3 : 2,
      na: 1,
      gap: 0.05,
      real: G.fine && G.seen,
    });
    if (m && G.fine && G.seen)
      for (const f of [0.25, 0.75]) J.yoke(mix(a, b, f), nrm(sub(b, a)), G.N, 0.32, W_, m, 0.14);
    noteRaker(K, G, x0, y0, x1, y1, W_, d, from);
    return m;
  };
  //
  F.belt = (k, i0, i1, w = 1, o = {}, dy = 0.05) => {
    if (i1 <= i0) return;
    const W_ = Math.min(0.8, (G.belt || 0.68) * w),
      y = G.Y(k) + dy,
      e = 0.5;
    const step = G.curved ? 1 : i1 - i0;
    for (let i = i0; i < i1; i += step) {
      const j = Math.min(i1, i + step),
        a = G.X(i, y) - (i === i0 ? G.hw(i, k) + e : 0),
        b = G.X(j, y) + (j === i1 ? G.hw(j, k) + e : 0);
      const q = {
        ...base,
        ...(G.beltO || {}),
        s: G.sOf((a + b) / 2),
        gain: (G.beltO?.gain ?? g0) * 1.04,
        pri: 1,
        open: (i === i0 ? 1 : 0) | (j === i1 ? 2 : 0),
        ...o,
      };
      const m = J.pack('thrust', at(G.out, a, y), at(G.out, b, y), G.N, 0.36, W_, {
        ...q,
        nd: W_ > 0.8 ? 3 : 2,
        na: 1,
        gap: 0.05,
        real: G.fine && G.seen,
      });
      if (m && G.fine && G.seen && !G.curved)
        for (let c = i0; c <= i1; c++)
          J.strap(at(G.out + 0.19, G.X(c, y), y), UP, G.N, W_ * 0.95, 0.2, null, { shadow: false });
    }
  };
  //
  F.girt = (k, i0, i1, w = 1, dy = 0.16, d = 0.2) => {
    const y = G.Y(k) + dy,
      step = G.curved ? 1 : i1 - i0;
    for (let i = i0; i < i1; i += step) {
      const j = Math.min(i1, i + step);
      F.lap('girt', G.X(i, y) - (i === i0 ? 0.4 : 0), y, G.X(j, y) + (j === i1 ? 0.4 : 0), y, w, d, 1.08, 0);
    }
  };
  return F;
}

//
function panel(G, i, k, k2 = k + 1, i2 = i + 1) {
  const hi = G.Y(k) - (G.top ?? 0.3),
    lo = (k2 === k + 1 && i2 === i + 1 && G.bot ? G.bot(i, k) : G.Y(k2)) + (G.low ?? 0.35);
  const a = (y) => G.X(i, y) + G.hw(i, k) + 0.12,
    b = (y) => G.X(i2, y) - G.hw(i2, k) - 0.12;
  return { hi, lo, a, b, m: (y) => (a(y) + b(y)) / 2, h: hi - lo, w: b(lo) - a(lo) };
}

/*                                                                    */
export function brace(F, sys, i0, i1, k0, k1, o = {}) {
  const G = F.G,
    dir = o.dir ?? G.dir ?? 1,
    w = o.w ?? 1;
  const ok = (i, k) => G.ok(i, k);
  const whole = (i, k, ni, nk) => {
    if (i + ni > i1 || k + nk > k1) return false;
    for (let a = i; a < i + ni; a++) for (let b = k; b < k + nk; b++) if (!ok(a, b)) return false;
    return true;
  };
  const done = new Set();
  const take = (i, k, ni, nk) => {
    for (let a = i; a < i + ni; a++) for (let b = k; b < k + nk; b++) done.add(a * 100 + b);
  };
  //
  const lean = (p, sg = dir) => (sg > 0 ? [p.a(p.lo), p.lo, p.b(p.hi), p.hi] : [p.b(p.lo), p.lo, p.a(p.hi), p.hi]);
  const X = (p, ww = w, back = 0.9) => {
    F.st(...lean(p, 1), ww, 0.08, 1.04);
    if (G.seen) F.st(...lean(p, -1), ww * back, -0.1, 0.9);
  };
  const girtAll = (ww = 1, every = 1) => {
    if (G.noGirt) return;
    if (!G.seen) every = Math.max(every, 2);
    for (let k = k0 + 1; k < k1; k++)
      if ((k - k0) % every === 0) runs(G, i0, i1, k - 1, (a, b) => F.girt(k, a, b, ww * w));
  };
  const each = (fn) => {
    for (let k = k0; k < k1; k++)
      for (let i = i0; i < i1; i++)
        if (ok(i, k) && !done.has(i * 100 + k)) {
          const p = panel(G, i, k);
          if (p.h > 0.8) fn(p, i, k);
        }
  };
  switch (sys) {
    case 'x':
      girtAll();
      each((p) => X(p));
      break;
    case 'one':
      girtAll();
      each((p, i, k) => {
        F.st(...lean(p), w * 1.2);
        if (G.seen && (o.back || (i + k) % 2)) F.st(...lean(p, -dir), w * 0.85, -0.15, 0.85);
      });
      break;
    case 'zig': //
      girtAll(0.9);
      each((p, i, k) => {
        F.st(...lean(p, (i + k) % 2 ? 1 : -1), w * 1.25);
        if (G.seen && o.mid !== 0)
          F.lap(
            'girt',
            G.X(i, (p.hi + p.lo) / 2),
            (p.hi + p.lo) / 2,
            G.X(i + 1, (p.hi + p.lo) / 2),
            (p.hi + p.lo) / 2,
            w * 0.8,
            -0.2,
            0.85,
            0,
          );
      });
      break;
    case 'rake': {
      //
      girtAll(0.85);
      for (let k = k0; k + 1 < k1; k += 2)
        for (let i = i0; i < i1; i++) {
          if (!whole(i, k, 1, 2)) continue;
          take(i, k, 1, 2);
          const yH = G.Y(k) - 0.4,
            yL = G.Y(k + 2) + 0.5;
          const [xa, xb] = dir > 0 ? [G.X(i, yL), G.X(i + 1, yH)] : [G.X(i + 1, yL), G.X(i, yH)];
          F.lap('brace', xa, yL, xb, yH, w * 1.25, 0.34, 1.05, 0.35);
          //
          const p = panel(G, i, k + 1);
          if (G.seen) F.st(...lean(p, -dir), w * 0.8, -0.15, 0.85);
        }
      each((p) => F.st(...lean(p), w * 1.1));
      break;
    }
    case 'long': {
      //
      girtAll(0.85);
      for (let k = k0; k + 1 < k1; k += 2)
        for (let i = i0; i + 1 < i1; i++) {
          if (!whole(i, k, 2, 2)) continue;
          const yH = G.Y(k) - 0.4,
            yL = G.Y(k + 2) + 0.5;
          const [xa, xb] = dir > 0 ? [G.X(i, yL), G.X(i + 2, yH)] : [G.X(i + 2, yL), G.X(i, yH)];
          F.lap('brace', xa, yL, xb, yH, w * 1.3, 0.34 + (i % 2) * 0.13, i % 2 ? 0.95 : 1.06, 0.35);
          take(i, k, 2, 2);
        }
      for (let k = k0; k < k1; k++)
        for (let i = i0; i < i1; i++)
          if (done.has(i * 100 + k) && G.seen && (i + k) % 2 === 0)
            F.st(...lean(panel(G, i, k), -dir), w * 0.8, -0.15, 0.85);
      each((p) => F.st(...lean(p), w * 1.1));
      break;
    }
    case 'chev': //
      girtAll();
      each((p, i, k) => {
        const up = o.alt ? (k - k0) % 2 === 0 : true,
          y0 = up ? p.lo : p.hi,
          y1 = up ? p.hi : p.lo;
        F.st(p.a(y0), y0, p.m(y1) - 0.15, y1, w * 1.05);
        if (G.seen) F.st(p.b(y0), y0, p.m(y1) + 0.15, y1, w * 1.05, 0.04, 0.95);
      });
      break;
    case 'vee': //
      girtAll();
      each((p) => {
        const m = p.m(p.hi),
          q = Math.min(0.7, p.w * 0.16);
        F.st(p.a(p.hi) - 0.1, p.hi + 0.05, p.b(p.hi) + 0.1, p.hi + 0.05, w * 1.3, 0.04, 1, { role: 'strain' });
        F.st(p.a(p.lo), p.lo, m - q, p.hi - 0.15, w * 1.3);
        F.st(p.b(p.lo), p.lo, m + q, p.hi - 0.15, w * 1.3, 0.04, 0.95);
      });
      break;
    case 'knee': //
      girtAll(1.2);
      each((p, i, k) => {
        const r = Math.min(p.w * 0.42, p.h * 0.6),
          y = p.hi - r * 1.1;
        F.st(p.a(y), y, p.a(p.hi) + r, p.hi + 0.1, w * 0.95);
        F.st(p.b(y), y, p.b(p.hi) - r, p.hi + 0.1, w * 0.95, 0.04, 0.95);
        if (o.fill && (i + k) % 2 === 0) F.st(...lean(p), w * 0.85, -0.15, 0.85);
      });
      break;
    case 'grid': //
      girtAll(1.1);
      each((p, i, k) => {
        const ym = (p.hi + p.lo) / 2;
        F.lap('girt', G.X(i, ym), ym, G.X(i + 1, ym), ym, w * 0.9, 0.2, 1.05, 0.1);
        F.st(p.m(p.lo), p.lo - 0.2, p.m(p.hi), p.hi + 0.2, w * 0.9, -0.05, 0.95, { role: 'post' });
        if ((i + k) % 3 === 0 || i === i0)
          F.lap('brace', G.X(dir > 0 ? i : i + 1, p.lo), p.lo, G.X(dir > 0 ? i + 1 : i, p.hi), p.hi, w, 0.34, 1, 0.3);
      });
      break;
    case 'latt': {
      //
      girtAll(0.8, 2);
      for (let k = k0; k + 1 < k1; k += 2) {
        const yH = G.Y(k) - 0.3,
          yL = G.Y(k + 2) + 0.4;
        for (let i = i0; i + 1 < i1; i++)
          if (whole(i, k, 2, 2)) {
            F.lap('brace', G.X(i, yL), yL, G.X(i + 2, yH), yH, w * 0.95, 0.1 + (i % 2) * 0.06, 1.04, 0.25);
            if (G.seen || i % 2 === 0)
              F.lap('brace', G.X(i + 2, yL), yL, G.X(i, yH), yH, w * 0.85, -0.12 - (i % 2) * 0.06, 0.9, 0.25);
            take(i, k, 2, 2);
          }
      }
      each((p) => X(p, w * 0.9));
      break;
    }
    case 'dense': //
      girtAll(1.3);
      each((p, i, k) => {
        const ym = (p.hi + p.lo) / 2;
        if (o.half) {
          F.lap('girt', G.X(i, ym), ym, G.X(i + 1, ym), ym, w * 1.1, 0.2, 1.05, 0.1);
          F.st(p.a(p.lo), p.lo, p.m(ym), ym, w * 1.1);
          F.st(p.b(p.lo), p.lo, p.m(ym), ym, w * 1.1, 0.04, 0.95);
          F.st(...lean({ ...p, lo: ym + 0.15 }, (i + k) % 2 ? 1 : -1), w * 1.1);
        } else {
          F.st(...lean(p, 1), w * 1.45, 0.1, 1.04, { ply: [1, 2], gap: 0.05 });
          if (G.seen) F.st(...lean(p, -1), w * 1.2, -0.12, 0.9);
          if (G.seen) F.lap('girt', G.X(i, ym), ym, G.X(i + 1, ym), ym, w * 0.9, 0.3, 1, 0.1);
        }
      });
      break;
  }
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

/*                                 */
export function carry(F, kind, i0, i1, k0, k1, o = {}) {
  const G = F.G;
  if (!kind || kind === '-') return;
  const dir = o.dir ?? G.dir ?? 1,
    w = o.w ?? 1;
  //
  const col = (i) => {
    let k = k0;
    while (k < k1 && G.ok(i, k)) k++;
    return k;
  };
  let kb = k1;
  for (let i = i0; i < i1; i++) kb = Math.min(kb, col(i));
  if (kb - k0 < Math.min(2, k1 - k0)) {
    //
    let best = null;
    for (let a = i0; a < i1; a++)
      for (let b = a + 1; b <= i1; b++) {
        let m = k1;
        for (let i = a; i < b; i++) m = Math.min(m, col(i));
        if (m - k0 >= 2 && (!best || (b - a) * (m - k0) > best[3])) best = [a, b, m, (b - a) * (m - k0)];
      }
    if (!best) return;
    [i0, i1, kb] = best;
  }
  const yH = G.Y(k0) - 0.55,
    yL = G.Y(kb) + 0.6;
  const xa = (y) => G.X(i0, y) + (o.inset ?? 0.2),
    xb = (y) => G.X(i1, y) - (o.inset ?? 0.2);
  const up = (f0, f1, ww = w, d = 0) => F.big(lerp(xa(yL), xb(yL), f0), yL, lerp(xa(yH), xb(yH), f1), yH, ww, d);
  const mir = (f) => (dir > 0 ? f : 1 - f);
  switch (kind) {
    case 'X':
      up(0, 1);
      up(1, 0, w * 0.9, -0.22);
      break;
    case '/':
      up(mir(0), mir(1), w * 1.1);
      break;
    case '//':
      up(mir(0), mir(0.62));
      up(mir(0.38), mir(1));
      break;
    case 'A':
      up(0, 0.47);
      up(1, 0.53, w, 0);
      break;
  }
}

/*                                                                                                       */
export function tiers(F, list, i0 = 0, i1 = F.G.n, k = 0) {
  const G = F.G;
  for (let t = 0; k < G.m; t++) {
    const [n, sys, pri, o = {}] = list[Math.min(t, list.length - 1)];
    let k1 = Math.min(G.m, k + n);
    if (G.m - k1 === 1) k1 = G.m;
    const lowK = clamp((k - 4) / 8);
    //
    F.tone = 1 + ((o.g ?? 1) - 1) * 1.6;
    F.tier = { ...(o.era ? { era: o.era } : {}), ...(o.sv ? { sv: o.sv } : {}) };
    brace(F, sys, i0, i1, k, k1, { w: 1 + 0.2 * lowK, ...o });
    F.tone = 1;
    F.tier = {};
    if (pri && pri !== '-' && (G.seen || o.both)) {
      const parts = o.split || 1;
      for (let q = 0; q < parts; q++) {
        const a = i0 + Math.round(((i1 - i0) * q) / parts),
          b = i0 + Math.round(((i1 - i0) * (q + 1)) / parts);
        if (b > a)
          carry(F, pri, a, b, k, k1, {
            ...o,
            w: (o.pw || 1) * (1 + 0.2 * lowK),
            dir: o.mirror && q % 2 ? -(o.dir ?? G.dir ?? 1) : o.dir,
          });
      }
    }
    if ((k1 < G.m || o.foot) && G.seen)
      runs(G, i0, i1, k1 - 1, (a, b) => F.belt(k1, a, b, (o.bw || 1) * (1 + 0.15 * lowK)));
    else runs(G, i0, i1, k1 - 1, (a, b) => F.girt(k1, a, b, 1.2));
    k = k1;
  }
}

//
//
//
export const SCHEMES = {
  //
  old: {
    t: [
      [2, 'long', '-', { g: 1.08, sv: 0.15 }],
      [3, 'x', '/', { g: 0.92 }],
    ],
    big: 'brown',
    bigG: 1.0,
  },
  //
  west: {
    t: [
      [3, 'zig', '//', { pw: 1.0, g: 1.08, sv: 0.15 }],
      [2, 'rake', '-', { g: 0.9, sv: -0.15 }],
      [3, 'chev', 'A', { pw: 1.05, g: 1.06, sv: 0.1 }],
      [4, 'dense', '/', { half: 1, g: 0.9 }],
    ],
    big: 'brown',
    bigG: 1.0,
  },
  //
  burnA: {
    g: 0.94,
    t: [
      [1, 'vee', '-', { bw: 0.8 }],
      [4, 'zig', 'A', { pw: 1.1, g: 1.1, sv: 0.15 }],
      [2, 'rake', '-', { g: 0.88, sv: -0.15 }],
      [4, 'one', '//', { pw: 1.1, g: 1.06, sv: 0.15 }],
      [4, 'dense', 'X', { half: 1, g: 0.88 }],
    ],
    big: 'brown',
    bigG: 1.0,
    beltG: 1.0,
  },
  //
  burnB: {
    t: [
      [3, 'grid', 'X', { pw: 1.05, g: 0.9, sv: 0.2 }],
      [3, 'chev', '-', { g: 1.12, sv: 0.1 }],
      [3, 'one', 'A', { split: 2, pw: 1.1, g: 0.94, sv: -0.1 }],
      [2, 'latt', '-', { g: 1.08 }],
      [4, 'dense', '/', { g: 0.88 }],
    ],
    big: 'brown',
    bigG: 1.0,
    beltG: 1.0,
  },
  //
  eastA: {
    t: [
      [2, 'long', '-', { era: 'silver' }],
      [4, 'zig', 'X', { pw: 1.1, g: 1.08 }],
      [3, 'grid', '/', { g: 0.9 }],
      [3, 'dense', '-', { g: 0.92 }],
    ],
    big: 'brown',
    bigG: 1.0,
  },
  eastB: {
    t: [
      [1, 'vee', '-', { bw: 0.8 }],
      [3, 'chev', 'A', { alt: 1, pw: 1.1, era: 'silver' }],
      [2, 'latt', '-', { g: 0.94 }],
      [3, 'dense', '/', { half: 1, g: 0.92 }],
    ],
    big: 'brown',
    bigG: 1.0,
  },
  eastC: {
    t: [
      [2, 'rake', '-', { g: 1.08 }],
      [3, 'x', '/', { era: 'silver' }],
      [3, 'knee', '-', { fill: 1 }],
    ],
    big: 'brown',
    bigG: 1.0,
  },
};

/*                                                                                      */
export function planStretches(K, run) {
  const { units, list, tag } = run;
  const len = (u) => list[u.i1].s - list[u.i0].s;
  const groups = [];
  let cur = [],
    acc = 0;
  const want = tag === 'm' ? 18 : 13;
  //
  const order = tag === 'w' ? [...units].reverse() : units;
  for (const u of order) {
    cur.push(u);
    acc += len(u);
    if (acc >= want) {
      groups.push(cur);
      cur = [];
      acc = 0;
    }
  }
  if (cur.length) {
    if (groups.length && acc < 9) groups[groups.length - 1].push(...cur);
    else groups.push(cur);
  }
  const names = tag === 'w' ? ['west', 'old'] : tag === 'm' ? ['burnA', 'burnB'] : ['eastA', 'eastB', 'eastC'];
  run.stretches = groups.map((g, gi) => {
    const i0 = Math.min(...g.map((u) => u.i0)),
      i1 = Math.max(...g.map((u) => u.i1));
    const name = names[gi % names.length];
    const st = { i0, i1, gi, name, S: SCHEMES[name], dir: tag === 'w' ? -1 : 1, s0: list[i0].s, s1: list[i1].s };
    for (let i = i0; i <= i1; i++) {
      const b = list[i];
      //
      const edge = i === i0 || i === i1,
        mid = i1 - i0 >= 4 && i === Math.round((i0 + i1) / 2);
      if ((edge || mid) && tag !== 'w') b.pri = 1;
      b.stretch ||= st;
    }
    return st;
  });
  return run.stretches;
}

/*                                                                         */
export function braceStretches(K, run, Q) {
  const { list, tag } = run,
    { C } = K;
  for (const st of run.stretches) {
    const sm = (st.s0 + st.s1) / 2,
      n = st.i1 - st.i0,
      close = K.close(sm);
    const qs = Q.slice(st.i0, st.i1);
    const m = Math.max(0, ...qs.map((q) => q.P.length));
    if (!m) continue;
    K.env = { hw: (y) => K.ubAt(sm, y), top: K.CAP_BOT };
    const fresh = tag === 'm',
      hf = K.heft(sm);
    for (const sd of [-1, 1]) {
      const seen = sd > 0;
      const R = K.at('st' + tag + st.gi + sd, sm);
      K.detail = 0;
      const g0 = 1 + R.s(0.04);
      const S = st.S;
      const G = {
        n,
        m,
        curved: 1,
        seen,
        dir: st.dir,
        fine: close && seen && tag === 'w',
        X: (i, y) => list[st.i0 + i].s,
        Y: (k) => K.line(k),
        ok: (i, k) => {
          const p = qs[i]?.P[k];
          return !!p && p.yT - p.yB > K.PITCH * 0.6;
        },
        bot: (i, k) => qs[i].P[k].yB,
        P: (d) => (s, y) => C(s, sd * (K.ubAt(s, y) + d), y),
        N: K.nrmF(sd, sm),
        sOf: (x) => x,
        hw: (i, k) => K.halfAt(list[st.i0 + i], k),
        w: (fresh ? 0.32 : 0.31) * hf,
        out: 0.55,
        big: (fresh ? 0.7 : 0.66) * hf,
        belt: (fresh ? 0.7 : 0.66) * hf,
        top: 0.55,
        low: 0.4,
        o: { gain: seen ? g0 * (S.g || 1) * 0.98 : 0.66 },
        bigO: { era: S.big, gain: S.bigG || 1.1 },
        beltO: { gain: seen ? S.beltG || 1.0 : 0.7, sv: 0.05 },
      };
      const F = faceOf(K, G);
      K.W.flex = null;
      //
      tiers(F, S.t, 0, n, tag === 'w' ? 1 : 0);
      //
      for (let i = 0; i < n; i++)
        for (const p of qs[i].P) {
          if (G.ok(i, p.k) || p.yT - p.yB < 1.4 || (tag === 'w' && p.k === 0)) continue;
          const a = G.X(i),
            b = G.X(i + 1),
            [u, v] = qs[i].A.H > qs[i].B.H ? [a, b] : [b, a];
          F.lap('brace', u, p.yB + 0.3, v, p.yT - 0.2, 1, 0.3, 1, 0.25);
        }
      if (seen)
        for (let k = 1; k < m; k += 3)
          for (let i = 0; i < n; i++)
            if (qs[i].P[k]?.shared && i % 2 === 0)
              K.M(
                'girt',
                C(G.X(i) + 0.3, K.SC, qs[i].P[k].yB + 0.14),
                C(G.X(i + 1) - 0.3, K.SC, qs[i].P[k].yB + 0.14),
                0.28,
                0.2,
                UP,
                { inner: 1, ...CHEAP, s: sm },
              );
    }
  }
  K.W.flex = null;
  K.env = null;
  K.detail = 1;
}
