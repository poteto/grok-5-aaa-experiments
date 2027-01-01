//
//
import { MAT, SHAPE, CL, sub, mul, mad, dot, nrm, rng, UP } from './kit.js';
import { targetEyes } from './site.js';
import { RAIL_C, RAIL_H } from './dims.js';

const MIN_PX = 3; //
const lift = (p, y) => [p[0], p[1] + y, p[2]];

export function addDetail(W, E, track) {
  const eye = targetEyes(),
    R = rng(1908),
    n = { splits: 0, hardware: 0 };
  const shows = (p, w) => {
    const e = eye(p, 1);
    return e && w / e.m >= MIN_PX ? e : null;
  };
  const base = W.parts.slice(),
    drop = new Set();
  const own = (h) => ({ cl: CL.TINY, s: h.s, track: h.track, flex: h.flex, shadow: false, seed: R() });
  const iron = (h, a, b, w, d, hint, q) => {
    n.hardware++;
    return W.beam(a, b, w, d, hint, { ...own(h), shape: SHAPE.TIE, mat: MAT.IRON, small: 1, ...q });
  };
  const bar = (h, c, ax, len, w, d, hint = UP, q) => iron(h, mad(c, ax, -len / 2), mad(c, ax, len / 2), w, d, hint, q);
  const byS = new Map();
  for (const p of base) {
    if (!p.track || p.mat !== MAT.IRON || (p.shape !== SHAPE.SPIKE && p.shape !== SHAPE.TIE)) continue;
    if (!byS.has(p.s)) byS.set(p.s, []);
    byS.get(p.s).push(p);
  }
  let since = 2;
  for (const [i, t] of track.ties) {
    const p = t.p,
      e = p && shows(p.c, 0.035);
    if (!e) continue;
    p.still = 1; //
    const f = W.site.F(t.s);
    const near = (sd) => dot(mul(f.R, sd), e.eye) >= 0; //
    for (const q of byS.get(p.s) || []) {
      const lat = dot(sub(q.c, f.p), f.R),
        sd = Math.sign(lat);
      if (!near(sd)) continue;
      if (q.shape === SHAPE.SPIKE) {
        //
        drop.add(q);
        n.hardware++;
        const to = mul(f.R, -sd * Math.sign(Math.abs(lat) - RAIL_C));
        const up = nrm(mad(UP, to, -R.r(0, 0.1)));
        const b = lift(q.o, R() < 0.25 ? R.r(0.005, 0.012) : 0);
        W.part(SHAPE.TIE, MAT.IRON, mad(b, up, -0.02), up, to, 0.034, 0.008, 0.008, { ...own(p), small: 1 });
        W.part(
          SHAPE.TIE,
          MAT.IRON,
          mad(mad(b, up, 0.012), to, -0.016),
          nrm(mad(to, up, 0.1)),
          nrm(mad(up, f.H, R.s(0.08))),
          0.042,
          0.0075,
          0.016,
          own(p),
        );
      } else if (i % 3 === 1) {
        //
        const c = mad(mad(q.c, f.R, sd * 0.112), f.H, -0.055);
        W.part(SHAPE.TIE, MAT.IRON, c, UP, f.H, 0.022, 0.014, 0.014, own(p));
        n.hardware++;
      }
    }
    //
    if (i % 4 === 0)
      for (const sd of [-1, 1]) {
        if (!near(sd)) continue;
        const along = dot(sub(p.c, f.p), f.H) + (sd * RAIL_C - t.off) * t.yaw + t.hw + 0.014;
        const c = lift(mad(mad(f.p, f.R, sd * RAIL_C), f.H, along), -RAIL_H - 0.011);
        bar(p, c, f.R, 0.15, 0.022, 0.022);
        bar(p, lift(c, -0.035), f.R, 0.09, 0.06, 0.014);
        for (const io of [-1, 1]) bar(p, lift(mad(c, f.R, io * 0.066), 0.012), f.H, 0.022, 0.03, 0.016);
      }
    //
    const end = dot(p.ax, e.eye) > 0 ? 1 : 0,
      tip = mad(p.o, p.ax, end * p.L),
      g = R.r(0.014, 0.024);
    since++;
    if (p.age > 0.5 && since > 2 && (since > 4 || R() < 0.6) && shows(tip, g)) {
      split(p, end, g);
      since = 0;
    }
  }
  //
  function split(p, end, g) {
    n.splits++;
    const { ax, ay, az, hy, hz, L } = p,
      out = end ? ax : mul(ax, -1);
    const D = R.r(0.35, 0.8),
      z = R.s(0.35) * hz;
    p.split = [end ? 1 : -1, g, D, z];
    const tip = mad(mad(p.o, ax, end * L), az, z),
      inward = mul(out, -1);
    for (let k = 0; k < 4; k++) {
      const len_ = D / 4,
        w = g * (1 - (k + 0.5) / 4);
      const q = W.part(
        SHAPE.TIE,
        MAT.HOLE,
        mad(mad(tip, inward, k * len_), ay, k ? hy - 0.004 : 0),
        inward,
        ay,
        len_,
        k ? 0.006 : hy + 0.002,
        w / 2,
        { ...own(p), traceOnly: 1 },
      );
      q.o = mad(q.o, out, k ? 0 : 0.002);
      q.c = mad(q.o, inward, len_ / 2);
    }
    const at = (d, y, w) => mad(mad(mad(tip, inward, d), ay, y), az, w);
    //
    const s = R() < 0.5 ? -1 : 1;
    if (R() < 0.6)
      W.part(
        SHAPE.TIE,
        MAT.WOOD,
        at(D * 0.45, hy - 0.002, s * (g * 0.3 + 0.006)),
        nrm(mad(out, ay, R.r(0.02, 0.05))),
        ay,
        D * R.r(0.25, 0.4),
        0.004,
        0.005,
        { ...own(p), seed: p.seed, age: p.age, creo: p.creo, soot: p.soot, gnd: p.gnd, still: 1, quiet: 1, small: 1 },
      );
    //
    if (R() < 0.5) {
      const c = at(0.008, hy * 0.35, 0),
        r = 0.03,
        N = 8;
      const S = (k) => {
        const u = (k / N) * 2 - 1;
        return mad(mad(c, ay, Math.sin(u * Math.PI) * r * 0.6), az, u * r * 1.5);
      };
      for (let k = 0; k < N; k++) iron(p, S(k), S(k + 1), 0.007, 0.02, out, { quiet: 1 });
      n.hardware -= N - 1;
    }
  }
  //
  for (const q of base) {
    if (q.shape !== SHAPE.BOLT || q.host?.role !== 'diagonal' || !shows(q.o, 0.13)) continue;
    const e = eye(q.o, 1);
    if (dot(e.eye, q.ax) < 0.2) continue;
    bar(q.host, mad(q.o, q.ax, 0.008), q.host.ax, 0.2, 0.016, 0.13, q.ax, { cast: 1 }); //
    q.o = mad(q.o, q.ax, 0.015);
    q.c = mad(q.c, q.ax, 0.015);
  }
  for (const h of E.plates || []) {
    const e = shows(h.c, h.w);
    if (!e || dot(h.n, e.eye) < 0.15) continue;
    bar(h.host, mad(h.c, h.n, 0.012), h.ax, h.l, 0.024, h.w, h.n, { cast: h.cast });
    for (const k of h.bolts) {
      if (!shows(h.c, 0.07)) break;
      n.hardware++;
      W.part(
        SHAPE.BOLT,
        MAT.IRON,
        mad(mad(h.c, h.ax, k * h.l), h.n, 0.022),
        h.n,
        Math.abs(h.n[1]) < 0.9 ? UP : E.HD,
        0.035,
        0.035,
        0.035,
        own(h.host),
      );
    }
  }
  W.parts = W.parts.filter((p) => !drop.has(p));
  return n;
}
