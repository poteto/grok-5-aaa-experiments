//
//
//
//
import * as L from '../../layout.js';
import {
  MAT,
  SHAPE,
  CL,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  nrm,
  mix,
  clamp,
  lerp,
  rng,
  keyOf,
  noise1,
  UP,
} from './kit.js';
import { emitGrid } from './masonry.js';

const code = (t) => 10 + 4 * Math.round(clamp(t, 0.2, 1.6) * 20);
//
function gsH(x) {
  let v = (Math.imul(Math.floor(x * 8), 747796405) + 2891336453) >>> 0;
  v = Math.imul(((v >>> ((v >>> 28) + 4)) ^ v) >>> 0, 277803737) >>> 0;
  return (((v >>> 22) ^ v) >>> 8) / 16777216;
}
export function coolSeed(sd, k = 0.75) {
  if ((sd * 91.7) % 1 > k) return sd;
  for (let i = 0; i < 8; i++) {
    const q = Math.floor(sd * 65535),
      id = q / 65535;
    if ((id * 3.71) % 1 < 0.5 && gsH(Math.floor(q / 4) + 1) < 0.55) return sd;
    sd = (sd * 7.31 + 0.137) % 1;
  }
  return sd;
}

export function masonry(K) {
  const { W, E, D, site } = K;
  const M = W.mesh('bridge', 0, true);
  const water = K.Y(0) + K.wUp(0);
  const sun = nrm(L.SUN_DIR || [-0.65, 0.24, 0.72]);
  const base = D.pierStone ?? 0.56;
  let R = rng(4711);
  const S = {};
  S.seed = (k) => (R = rng(keyOf('stone' + k)));
  S.shade = (p) => {
    let k = 0;
    for (const dy of [0.5, 3])
      for (let d = 5; d < 500; d *= 1.25) {
        const y = p[1] + dy + sun[1] * d;
        if (y > 900) break;
        if (site.gh(p[0] + sun[0] * d, p[2] + sun[2] * d) > y + (d < 14 ? 1.2 : -d * 0.012)) {
          k += 0.5;
          break;
        }
      }
    return k;
  };
  S.toneAt = (p, t = 1) => t * lerp(1, D.pierLift ?? 1.45, S.shade(p));
  //
  const patch = (c, f = 0) =>
    0.86 + 0.34 * noise1(c[0] * 0.23 + c[2] * 0.19 + f) + 0.2 * noise1(c[1] * 0.4 + c[0] * 0.1 + 31);
  /*                                                                  */
  S.block = (c, A, U, O, ln, h, dp, o = {}) => {
    if (ln < 0.15 || h < 0.1) return null;
    let ax = nrm(A);
    if (dot(cross(ax, U), O) < 0) ax = mul(ax, -1);
    const cap = !!o.cap,
      j = cap ? 0.012 : (o.jit ?? 0.045);
    ax = nrm(mad(mad(ax, U, R.s(j * 0.5) / Math.max(ln, 0.7)), O, R.s(j)));
    const gp = cap ? 0.015 : 0.03,
      pr = cap ? R.r(-0.02, 0.03) : R.r(-0.02, o.proud ?? 0.14);
    const cc = mad(c, O, pr - dp / 2);
    const u = R();
    const gnd = (o.g ?? c[1] - 8) + (D.dampUp ?? 1.0),
      low = 1 - clamp((c[1] - gnd) / 5);
    const tone =
      (o.tone ?? 1) *
      base *
      patch(c) *
      (1 - 0.18 * low) *
      (cap ? 0.92 + 0.16 * u : (0.74 + 0.52 * u * (0.5 + 0.5 * u)) * (0.9 + 0.24 * noise1(c[1] * 1.3 + 7)));
    return W.part(
      SHAPE.BLOCK,
      MAT.STONE,
      mad(cc, ax, -(ln / 2 - gp)),
      ax,
      U,
      ln - 2 * gp,
      h / 2 - (cap ? 0.006 : gp * 0.8),
      dp / 2,
      {
        cl: o.cl ?? CL.MAIN,
        keep: o.keep,
        flex: null,
        s: o.s ?? K.s,
        seed: coolSeed(R()),
        gnd,
        water,
        below: (o.head ?? c[1]) + (o.wash ?? 1.2),
        wear: cap ? 0.75 : R.r(0.85, 1),
        rough: cap ? 0 : 1,
        tone,
        gstone: 1,
        coping: false,
        gflag: 1,
        shadow: !!o.shadow,
        out: o.dress ? O : undefined,
      },
    );
  };
  const cuts = (T, len, odd) => {
    const n = Math.max(1, Math.round(T / len)),
      w = [];
    for (let i = 0; i < n + (odd && n > 1 ? 1 : 0); i++)
      w.push(odd && n > 1 && (i === 0 || i === n) ? R.r(0.4, 0.7) : R.r(0.65, 1.5));
    const sum = w.reduce((a, b) => a + b, 0),
      out = [0];
    let x = 0;
    for (const v of w) {
      x += (T * v) / sum;
      out.push(x);
    }
    return out;
  };
  /*                                                                                        */
  S.face = (a, b, c, d, O, o = {}) => {
    const H = Math.hypot(...sub(mix(a, b, 0.5), mix(c, d, 0.5)));
    if (H < 0.2) return;
    const course = o.course || 0.8,
      lim = Math.min(H, o.maxLay ?? 40);
    let y = 0,
      row = o.row || 0;
    const up = nrm(sub(mix(a, b, 0.5), mix(c, d, 0.5)));
    while (y < lim - 0.15) {
      let h = o.cap ? H : course * (1 + 0.35 * clamp(y / 14)) * R.r(0.65, 1.4);
      if (lim - (y + h) < course * 0.45) h = lim - y;
      const t = (y + h / 2) / H,
        p = mix(a, c, t),
        q = mix(b, d, t),
        T = Math.hypot(...sub(q, p)),
        A = nrm(sub(q, p));
      const cs = cuts(T, o.cap ? 2.2 : Math.max(1.0, h * (o.long || 2.0)), !o.cap && row & 1);
      for (let i = 0; i + 1 < cs.length; i++) {
        const m = mad(p, A, (cs[i] + cs[i + 1]) / 2),
          g = site.gh(m[0] + O[0] * 0.4, m[2] + O[2] * 0.4);
        if (!o.cap && m[1] + h / 2 < g - 0.6) continue;
        const edge = i === 0 || i === cs.length - 2;
        if (o.quoin && !edge && R() > (o.fill ?? 0.3)) continue;
        S.block(m, A, up, O, cs[i + 1] - cs[i] + (edge && !o.cap ? 0.08 : 0), h, o.dp || 0.6, {
          ...o,
          g: g - 0.5,
          proud: edge ? 0.14 : o.proud,
        });
      }
      y += h;
      row++;
      if (o.cap) break;
    }
  };
  /*                         */
  S.wall = (a, b, c, d, O, o = {}) => {
    const ln = Math.hypot(...sub(b, a)),
      H = Math.hypot(...sub(c, a));
    const cols = clamp(Math.ceil(ln / 2.5), 1, 10),
      rows = clamp(Math.ceil(H / 2.5), 1, 10);
    const n = nrm(cross(sub(b, a), sub(c, a))),
      N = dot(n, O) < 0 ? mul(n, -1) : n;
    const cd = code((o.tone ?? 1) * base),
      seed = o.seed ?? 0.3,
      head = o.head ?? a[1],
      wash = o.wash ?? 1.0,
      up = D.dampUp ?? 1.0;
    const grid = [],
      gs = [];
    for (let i = 0; i <= cols; i++) {
      const p = mix(c, d, i / cols);
      gs.push(site.gh(p[0], p[2]));
    }
    for (let r = 0; r <= rows; r++)
      for (let i = 0; i <= cols; i++) {
        const p = mix(mix(a, b, i / cols), mix(c, d, i / cols), r / rows),
          hag = p[1] - gs[i];
        //
        const climb = up + 1.6 * noise1(p[0] * 0.31 + p[2] * 0.27 + seed * 9);
        const ao =
          (0.62 + 0.38 * clamp(hag / 2.5)) *
          clamp(0.9 + 0.3 * noise1(p[0] * 0.21 + p[2] * 0.17 + p[1] * 0.13 + 5), 0.7, 1);
        grid.push(
          M.vert(
            p,
            N,
            (o.u0 || 0) + seed * 10 + (ln * i) / cols,
            head - p[1] + wash,
            [MAT.MASONRY, hag - climb, Math.min(60, p[1] - water), o.cap ? -(o.course || 0.7) : o.course || 0.7],
            [seed, ao, (o.back || 0) + cd],
          ),
        );
      }
    emitGrid(M, grid, rows, cols, N);
  };
  S.top = (pts, N, o = {}) => {
    const ax = nrm(sub(pts[1], pts[0])),
      bx = cross(N, ax);
    M.face(
      pts,
      N,
      pts.map((p) => [dot(p, ax), dot(p, bx)]),
      [MAT.MASONRY, 6, Math.min(60, pts[0][1] - water), o.flat === false ? o.course || 0.7 : -(o.course || 0.7)],
      [o.seed ?? 0.3, 1, code((o.tone ?? 1) * base)],
    );
  };
  /* 
                                                                                                                 
   */
  //
  S.body = (F, poly, top, bot, o = {}) => {
    if (o.draw || o.hide) {
      S.record(F, poly, top, bot, o.kind);
      if (o.hide) return null;
      const { poly: p2 = poly, top: t2 = top, bot: b2 = bot, ...q } = o.draw;
      return S.body(F, p2, t2, b2, { ...o, ...q, draw: null, kind: null });
    }
    let ar = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length];
      ar += p[0] * q[1] - q[0] * p[1];
    }
    if (ar < 0) poly = poly.slice().reverse();
    const n = poly.length,
      bat = o.batter ?? 0.08,
      H = top - bot,
      seed = R();
    const cen = poly.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    const en = poly.map((p, i) => {
      const q = poly[(i + 1) % n],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    });
    const off = (d, k = 1) =>
      poly.map((p, i) => {
        const a = en[(i + n - 1) % n],
          b = en[i],
          da = typeof d === 'function' ? d(a) : d,
          db = typeof d === 'function' ? d(b) : d;
        const den = Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
        return [p[0] + ((a[0] * da + b[0] * db) / den) * k, p[1] + ((a[1] * da + b[1] * db) / den) * k];
      });
    const W3 = (p, y) => F.P(p[0], p[1], y),
      dir = (e) => nrm(add(mul(F.H, e[0]), mul(F.R, e[1])));
    const head = F.o[1] + (o.head ?? top),
      s = F.s + cen[0];
    const capH = (o.cap ?? 0.6) * 0.8;
    const ring = (P0, P1, y0, y1, q) => {
      let u0 = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          O = dir(en[i]);
        const a = W3(P0[i], y0),
          b = W3(P0[j], y0),
          c = W3(P1[i], y1),
          d = W3(P1[j], y1);
        const lod = o.lod ? o.lod(en[i], O) : 0;
        S.wall(a, b, c, d, O, { ...q, seed, head, u0, back: lod === 2 ? 1 : 0 });
        if (lod) S.face(a, b, c, d, O, { ...q, head, s, quoin: lod === 1 && !q.cap, maxLay: o.maxLay });
        u0 += Math.hypot(P0[j][0] - P0[i][0], P0[j][1] - P0[i][1]) + 3.1;
      }
    };
    const tone = o.tone ?? 1,
      course = o.course || 0.75;
    if (capH > 0) {
      const cp = off((o.lip ?? 0.15) * 0.6);
      ring(cp, cp, top, top - capH, { tone: tone * 1.02, course, cap: 1, shadow: true });
      S.top(
        cp.map((p) => W3(p, top)),
        UP,
        { tone: tone * 0.9, seed, course },
      );
      S.top(
        cp.map((p) => W3(p, top - capH)),
        [0, -1, 0],
        { tone, seed, course },
      );
    } else if (!o.open)
      S.top(
        poly.map((p) => W3(p, top)),
        UP,
        { tone, seed, course },
      );
    const y0 = top - capH,
      hh = y0 - bot;
    const lo = off(typeof bat === 'function' ? (e) => bat(e) * hh : bat * hh);
    ring(poly, lo, y0 + 0.02, bot, { tone, course, long: o.long });
    if (o.kind !== null) S.record(F, poly, top, bot, o.kind);
    return lo;
  };
  S.record = (F, poly, top, bot, kind) => {
    const us = poly.map((p) => p[0]),
      vs = poly.map((p) => p[1]);
    const u0 = Math.min(...us),
      u1 = Math.max(...us),
      v0 = Math.min(...vs),
      v1 = Math.max(...vs);
    const c = F.P((u0 + u1) / 2, (v0 + v1) / 2, 0);
    W.solidsBoxes.push({
      c: [c[0], F.o[1] + (top + bot) / 2, c[2]],
      U: F.H,
      V: F.R,
      hu: (u1 - u0) / 2,
      hv: (v1 - v0) / 2,
      hh: (top - bot) / 2,
    });
    W.foot.push({ c, U: F.H, V: F.R, hu: (u1 - u0) / 2 + 0.5, hv: (v1 - v0) / 2 + 0.5 });
    E.footings.push({
      kind: kind || 'pier',
      s0: F.s + u0,
      s1: F.s + u1,
      l0: v0,
      l1: v1,
      top: F.o[1] + top,
      bottom: F.o[1] + bot,
    });
  };
  //
  S.round = (u0, u1, v0, v1, ch) => {
    if (u0 > u1) [u0, u1] = [u1, u0];
    if (v0 > v1) [v0, v1] = [v1, v0];
    ch = Math.min(ch, (u1 - u0) * 0.3, (v1 - v0) * 0.3);
    const k = ch * 0.3;
    return [
      [u0 + ch, v0],
      [u1 - ch, v0],
      [u1 - k, v0 + k],
      [u1, v0 + ch],
      [u1, v1 - ch],
      [u1 - k, v1 - k],
      [u1 - ch, v1],
      [u0 + ch, v1],
      [u0 + k, v1 - k],
      [u0, v1 - ch],
      [u0, v0 + ch],
      [u0 + k, v0 + k],
    ];
  };
  S.rect = (u0, u1, v0, v1, ch = 0) => {
    if (u0 > u1) [u0, u1] = [u1, u0];
    if (v0 > v1) [v0, v1] = [v1, v0];
    return ch
      ? [
          [u0 + ch, v0],
          [u1 - ch, v0],
          [u1, v0 + ch],
          [u1, v1 - ch],
          [u1 - ch, v1],
          [u0 + ch, v1],
          [u0, v1 - ch],
          [u0, v0 + ch],
        ]
      : [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ];
  };
  S.ground = (F, u0, u1, v0, v1) => {
    const g = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) g.push(F.g(lerp(u0, u1, i / 6), lerp(v0, v1, j / 8)));
    g.sort((a, b) => a - b);
    return { lo: g[0], hi: g[g.length - 1], med: g[g.length >> 1], q: (f) => g[Math.floor(f * (g.length - 1))] };
  };
  /*                                                                            */
  S.wedge = (F, prof, v0, v1, o = {}) => {
    const n = prof.length,
      seed = R(),
      tone = o.tone ?? 1,
      course = o.course || 0.8;
    const cen = prof.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    const head = F.o[1] + Math.max(...prof.map((p) => p[1]));
    const cd = code(tone * base);
    for (const [v, sg] of [
      [v0, -1],
      [v1, 1],
    ]) {
      const O = mul(F.R, sg),
        pts = prof.map((p) => F.P(p[0], v, p[1]));
      M.face(
        pts,
        O,
        prof.map((p) => [p[0] + seed * 10, head - F.o[1] - p[1] + 1]),
        [MAT.MASONRY, 8, 50, course],
        [seed, 1, cd],
      );
    }
    if (o.sides) {
      //
      const ys = prof.map((p) => p[1]),
        y1 = Math.max(...ys),
        y0 = Math.min(...ys);
      const span = (y) => {
        let a = 1e9,
          b = -1e9;
        for (let i = 0; i < n; i++) {
          const p = prof[i],
            q = prof[(i + 1) % n];
          if ((p[1] - y) * (q[1] - y) > 0 || p[1] === q[1]) continue;
          const x = lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1]));
          a = Math.min(a, x);
          b = Math.max(b, x);
        }
        return [a, b];
      };
      for (let y = y1 - 0.7, row = 0; y > y0 + 0.6; row++) {
        const h = Math.min(course * R.r(0.8, 1.25), y - y0 - 0.4);
        if (h < 0.3) break;
        const [a1, b1] = span(y - 0.05),
          [a2, b2] = span(y - h + 0.05),
          a = Math.max(a1, a2),
          b = Math.min(b1, b2);
        if (b - a > 0.8) {
          const cs = cuts(b - a, h * 2.2, row & 1);
          for (let i = 0; i + 1 < cs.length; i++) {
            if (o.sides === 1 && i && i < cs.length - 2) continue;
            const u = a + (cs[i] + cs[i + 1]) / 2;
            S.block(F.P(u, v1, y - h / 2), F.H, UP, F.R, cs[i + 1] - cs[i], h, 0.6, {
              tone,
              head,
              s: F.s + u,
              g: head - 20,
            });
          }
        }
        y -= h;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = prof[i],
        q = prof[(i + 1) % n];
      let e = [q[1] - p[1], -(q[0] - p[0])];
      const l = Math.hypot(...e);
      e = [e[0] / l, e[1] / l];
      if (e[0] * ((p[0] + q[0]) / 2 - cen[0]) + e[1] * ((p[1] + q[1]) / 2 - cen[1]) < 0) e = [-e[0], -e[1]];
      if (e[1] < -0.9) continue;
      const O = nrm(add(mul(F.H, e[0]), [0, e[1], 0]));
      const [hi, lo] = p[1] >= q[1] ? [p, q] : [q, p];
      const a = F.P(hi[0], v0, hi[1]),
        b = F.P(hi[0], v1, hi[1]),
        c = F.P(lo[0], v0, lo[1]),
        d = F.P(lo[0], v1, lo[1]);
      S.wall(a, b, c, d, O, { tone, seed, head, course, u0: i * 7 });
      if (o.lod && !(o.skip && o.skip(e)))
        S.face(a, b, c, d, O, { tone, head, course, s: F.s + cen[0], long: 1.8, proud: 0.05, jit: 0.012 });
    }
  };
  S.solid = (F, u0, u1, w, top, bot, kind) => {
    if (u0 > u1) [u0, u1] = [u1, u0];
    const c = F.P((u0 + u1) / 2, 0, 0);
    W.solidsBoxes.push({
      c: [c[0], F.o[1] + (top + bot) / 2, c[2]],
      U: F.H,
      V: F.R,
      hu: (u1 - u0) / 2,
      hv: w,
      hh: (top - bot) / 2,
    });
    E.footings.push({ kind, s0: F.s + u0, s1: F.s + u1, l0: -w, l1: w, top: F.o[1] + top, bottom: F.o[1] + bot });
  };
  S.rubble = (F, u, v, r, tone = 0.6) => {
    const g = F.g(u, v);
    if (Math.abs(F.g(u + 1.5, v) - g) > 2.2 || Math.abs(F.g(u, v + 1.5) - g) > 2.2) return;
    const p = F.P(u, v, g - r * 0.2),
      an = R() * 6.283,
      ax = nrm([Math.cos(an), R.s(0.3), Math.sin(an)]),
      ln = r * R.r(1.5, 2.3);
    W.part(SHAPE.CHUNK, MAT.ROCK, mad(p, ax, -ln / 2), ax, [R.s(0.3), 1, R.s(0.3)], ln, r * R.r(0.55, 0.8), r, {
      cl: CL.MAIN,
      flex: null,
      s: F.s + u,
      seed: R(),
      gnd: p[1] - 0.5 - r * 0.5,
      tone: tone * R.r(0.8, 1.2),
      wear: 0.9,
      rubble: 1,
    });
  };
  S.R = () => R;
  return S;
}
