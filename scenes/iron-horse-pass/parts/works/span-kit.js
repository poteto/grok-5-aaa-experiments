//
//
//
import { MAT, SHAPE, CL, sub, mul, mad, cross, nrm, mix, lerp, UP } from './kit.js';

export const CHEAP = { shape: SHAPE.TIE };
export const DOWN = [0, -1, 0];
export const CUT = { cut0: UP, cut1: UP };
export const LOOKS = { pri: 1.04, strut: 0.98, sec: 1.0, back: 0.68, rib: 1.12, web: 0.9, span: 0.96, band: 1.06 };
const TONES = [1.08, 0.9, 1.0, 0.94];

/*                      */
export function ironwork(K) {
  const { W, J } = K;
  const near = { cl: CL.MID, keep: K.KEEP2, shadow: false, vis1: 1, still: 1, quiet: 1 };
  const nut = (c, N, r, host, s) =>
    W.part(SHAPE.HBOLT, MAT.IRON, c, N, Math.abs(N[1]) < 0.9 ? UP : [1, 0, 0], r, r, r, {
      cl: CL.DETAIL,
      keep: K.KEEP,
      hero: 1,
      seed: K.R(),
      s,
      host: host || null,
      shadow: false,
    });
  /*                                                                                     */
  const plate = (c, A, N, l, w, host, s, cols = 2, rows = 2, r = 0.06) => {
    const t = 0.05,
      p = J.box(mad(c, N, t / 2), A, N, l, t, w, { ...near, s, host: host || null });
    const B = nrm(cross(A, N));
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const u = cols > 1 ? (i / (cols - 1) - 0.5) * (l - 2.6 * r) : 0,
          v = rows > 1 ? (j / (rows - 1) - 0.5) * (w - 2.6 * r) : 0;
        nut(mad(mad(mad(c, N, t), A, u), B, v), N, r, host, s);
      }
    return p;
  };
  /*                                                                           */
  const tie = (a, b, r, A, s, fine = 1) => {
    J.rod(a, b, r, { s });
    if (!fine) return;
    const ax = nrm(sub(b, a)),
      m = mix(a, b, 0.36);
    J.rod(mad(m, ax, -0.22), mad(m, ax, 0.22), r * 1.9, { s, cl: CL.MID, keep: K.KEEP2 });
    for (const [e, sg] of [
      [a, -1],
      [b, 1],
    ]) {
      const c = mad(e, ax, -sg * 0.2);
      J.box(c, A, ax, 0.3, 0.08, 0.3, { s, shadow: false, cl: CL.MID, keep: K.KEEP2 });
      W.part(SHAPE.NUT, MAT.IRON, mad(c, ax, sg * 0.04), mul(ax, sg), A, r * 2, r * 1.9, r * 1.9, {
        cl: CL.MID,
        keep: K.KEEP2,
        s,
        seed: K.R(),
      });
    }
  };
  return { nut, plate, tie };
}

/*                                                      */
export function plane(K, P, N, sOf, o = {}) {
  const { M, J } = K,
    seen = o.seen ?? 1,
    base = o.o || {};
  const g0 = seen ? (o.gain ?? 1) : LOOKS.back;
  const fine = (y) => !!(seen && o.fine && y > (o.fineTo ?? -1e9));
  const F = { P, N, seen, sOf, fine };
  const opt = (x, y, q) => ({ skip: 1, ...(fine(y) ? {} : CHEAP), ...base, s: sOf(x), ...q });
  const ext = (a, b, e0, e1 = e0) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    return [[a[0] - (dx / l) * e0, a[1] - (dy / l) * e0], [b[0] + (dx / l) * e1, b[1] + (dy / l) * e1], l];
  };
  const lift = (v) => (seen ? Math.max(0.82, v) : v);
  const W3 = (p, d) => P(p[0], p[1], d);
  F.ext = ext;
  //
  F.big = (role, a, b, w, t = w * 0.7, d = 0, q = {}, e = 0) => {
    const [p, r, l] = ext(a, b, e);
    if (l < 0.5) return null;
    const y = (a[1] + b[1]) / 2,
      nd = q.nd ?? Math.max(1, Math.round(w / (o.stick || 0.4)));
    const long = l > 9 && fine(y) ? Math.ceil(l / 8) : 1;
    let m = null;
    for (let i = 0; i < long; i++) {
      const u = [lerp(p[0], r[0], i / long), lerp(p[1], r[1], i / long)],
        v = [lerp(p[0], r[0], (i + 1) / long), lerp(p[1], r[1], (i + 1) / long)];
      const qq = { ...q };
      if (i) delete qq.cut0;
      if (i < long - 1) delete qq.cut1;
      m =
        J.pack(role, W3(u, d), W3(v, d), N, t, w, {
          ...opt((a[0] + b[0]) / 2, y, { pri: 1, ...qq, gain: lift(g0 * LOOKS.pri * (q.gain ?? 1)) }),
          real: fine(y) && q.real !== 0,
          nd,
          na: Math.max(1, Math.round(t / 0.45)),
          gap: q.gap ?? 0.08,
        }) || m;
    }
    return m;
  };
  //
  F.lite = (role, a, b, w = 0.34, t = 0.18, d = 0, q = {}, e = 0.25) => {
    const [p, r, l] = ext(a, b, e);
    if (l < 0.6) return null;
    return M(
      role,
      W3(p, d),
      W3(r, d),
      t,
      w,
      N,
      opt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, {
        sec: 1,
        ...(t < w * 0.7 ? { flat: 1 } : {}),
        ...q,
        gain: lift(g0 * (seen ? LOOKS.sec : 1) * (q.gain ?? 1)),
      }),
    );
  };
  F.cross = (role, a, b, c, dd, w, t, d, q = {}, e = 0.25, k = 0.9) => {
    F.lite(role, a, b, w, t, d + t * 0.5, { ...q, gain: (q.gain ?? 1) * 1.04 }, e);
    F.lite(role, c, dd, w * k, t, d - t * 0.5, { ...q, gain: (q.gain ?? 1) * 0.92 }, e);
  };
  /* 
                                                                                                               
                                                                                 
   */
  F.strut = (a, b, w, t = 0.5, d = 0.1, q = {}) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy);
    if (l < 1.2) return null;
    const ux = dx / l,
      uy = dy / l,
      y = (a[1] + b[1]) / 2,
      x = (a[0] + b[0]) / 2,
      g = lift(g0 * LOOKS.strut * (q.gain ?? 1));
    const { chock = 3, n: n0, ...rest } = q;
    const o2 = { pri: 1, ...CUT, ...rest };
    if (!seen)
      return J.pack('raker', W3(a, d), W3(b, d), N, t, w, {
        ...opt(x, y, { ...o2, gain: g }),
        nd: 2,
        na: 1,
        gap: 0.08,
      });
    const n = n0 || (w > 1.15 ? 3 : 2),
      gap = Math.min(0.11, w * 0.12),
      sw = (w - gap * (n - 1)) / n;
    //
    const sh = Math.abs(uy) > 0.35 ? 1 / uy : 0;
    let m = null;
    //
    //
    const whole = !fine(y) && K.D.whole !== 0;
    if (whole) {
      const qq = opt(x, y, { ...o2, gain: g, ply: [1, n], gap });
      if (!sh) {
        delete qq.cut0;
        delete qq.cut1;
      }
      m = M('raker', W3(a, d), W3(b, d), t, w, N, qq);
    }
    for (let i = 0; i < (whole ? 0 : n); i++) {
      const off = (i - (n - 1) / 2) * (sw + gap);
      const ox = sh ? off * sh : -uy * off,
        oy = sh ? 0 : ux * off;
      const qq = opt(x, y, { ...o2, gain: lift(g * TONES[i % 4]) });
      if (!sh) {
        delete qq.cut0;
        delete qq.cut1;
      }
      m = M('raker', P(a[0] + ox, a[1] + oy, d), P(b[0] + ox, b[1] + oy, d), t, sw, N, qq) || m;
    }
    //
    const nb = Math.max(1, Math.round(l / 4.2) - 1),
      A3 = W3(a, d),
      B3 = W3(b, d),
      ax = nrm(sub(B3, A3)),
      ac = nrm(cross(N, ax));
    for (let i = 1; i <= nb; i++) {
      const c = mix(A3, B3, i / (nb + 1));
      if (whole) {
        M(
          'block',
          mad(mad(c, N, t / 2), ac, -w / 2 - 0.06),
          mad(mad(c, N, t / 2), ac, w / 2 + 0.06),
          0.14,
          0.34,
          N,
          opt(x, y, { ...CHEAP, gain: lift(g * 0.84), sec: 1 }),
        );
        continue;
      }
      //
      M(
        'block',
        mad(c, ac, -w / 2 + 0.08),
        mad(c, ac, w / 2 - 0.08),
        t - 0.06,
        0.6,
        N,
        opt(x, y, { ...CHEAP, gain: lift(g * 0.86), sec: 1 }),
      );
      if (fine(y)) J.strap(mad(c, N, t / 2), ac, N, w + 0.04, 0.12, m, { shadow: false });
    }
    if (chock && sh) {
      const foot = Math.min(w * Math.abs(sh), w * 2) + 0.4,
        ch = Math.min(0.36, w * 0.38);
      for (const [p, sg] of [
        [a, 1],
        [b, -1],
      ]) {
        if (!(chock & (sg > 0 ? 1 : 2))) continue;
        const cy = p[1] + (sg * ch) / 2,
          cx = p[0] + (((sg * ch) / 2) * ux) / uy;
        M(
          'chock',
          P(cx - foot / 2, cy, d),
          P(cx + foot / 2, cy, d),
          t + 0.16,
          ch,
          N,
          opt(p[0], cy, { gain: lift(g * 0.84), open: 3, main1: 1, sec: 1, ...(fine(cy) ? {} : CHEAP) }),
        );
      }
    }
    return m;
  };
  F.plate = (x, y, d, w, h, host = null) => {
    if (!seen) return;
    const c = P(x, y, d),
      ax = nrm(sub(P(x + 1, y, d), c));
    if (fine(y)) return (K.iron9 ||= ironwork(K)).plate(c, ax, N, w, h, host, sOf(x), w > 0.7 ? 3 : 2, h > 0.5 ? 2 : 1);
  };
  return F;
}
