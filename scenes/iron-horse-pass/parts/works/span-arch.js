//
//
//
import { braceRuns } from './span-runs.js';
import { closeGirder } from './span-girder.js';
import { CHEAP, CUT, LOOKS, plane } from './span-kit.js';
import { MAT, add, sub, mul, mad, nrm, clamp, lerp, UP } from './kit.js';

//
/*                                                                                            */
function ribOf(A, o) {
  const R = { A };
  R.lo = (u) => lerp(o.lo[0], o.lo[1], Math.pow(Math.abs(u), 1.2));
  R.hi = (u) => lerp(o.hi[0], o.hi[1], Math.abs(u));
  R.dep = o.dep || ((u) => A.depth(u));
  const raw = (u, r) => A.at(u, r - A.depth(u) / 2 + (o.inn ? -o.inn(u) : 0));
  R.at = raw;
  if (o.facets) {
    const K_ = [];
    for (let i = 0; i <= o.facets; i++) K_.push(i === 0 ? -1 : i === o.facets ? 1 : A.uAt((A.arc * i) / o.facets));
    R.at = (u, r) => {
      let i = 0;
      while (i < o.facets - 1 && K_[i + 1] < u) i++;
      const a = K_[i],
        b = K_[i + 1],
        t = (u - a) / (b - a),
        p = raw(a, r),
        q = raw(b, r);
      return [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
    };
  }
  const tab = [],
    low = [];
  for (let i = 0; i <= 240; i++) {
    const u = -1 + i / 120;
    tab.push(R.at(u, R.dep(u)));
    low.push(R.at(u, 0));
  }
  const look = (T, x) => {
    if (x <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++)
      if (T[i][0] >= x) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / Math.max(1e-6, T[i][0] - T[i - 1][0]));
    return T[T.length - 1][1];
  };
  R.top = (x) => look(tab, x);
  R.bot = (x) => look(low, x);
  R.x0 = tab[0][0];
  R.xAt = (y) => {
    let p = R.x0,
      q = A.mid;
    for (let it = 0; it < 18; it++) {
      const c = (p + q) / 2;
      if (R.top(c) < y) p = c;
      else q = c;
    }
    return p;
  };
  R.U = [];
  for (let j = 0; j <= o.np; j++) R.U.push(j === 0 ? -1 : j === o.np ? 1 : A.uAt((A.arc * j) / o.np));
  return R;
}

function buildRib(K, Fr, S, R, o) {
  const { M, J } = K,
    { P, R: Rt, dirv } = Fr,
    A = R.A;
  const { np, cw, sc = 1, fine, tag, ribs = [-1, 0, 1] } = o;
  const g = o.g || ((y) => A.g(y));
  K.env = { hw: (y) => g(y) - 0.2, top: S.TOP, truss: 1, arch: 1 };
  const sOf = (x) => Fr.s0 + x,
    panel = A.arc / np;
  const era = o.era ? { era: o.era } : {};
  const lean = o.lean || 0,
    poly = o.facets || 0;
  for (const r of ribs) {
    const outer = Math.abs(r) === 1,
      seen = r === 1,
      N = nrm(add(mul(Rt, r < 0 ? -1 : 1), [0, outer ? lean : 0, 0]));
    const Q = (p, d = 0) => P(p[0], r * g(p[1]) + (r < 0 ? -d : d), p[1]);
    const q = seen
      ? { gain: LOOKS.rib * (o.gain || 1), ...(fine ? {} : CHEAP), rib: 1, face1: 1, skip: 1, ...era }
      : { ...CHEAP, gain: outer ? 0.8 : 0.75, rib: 1, skip: 1, ...era, ...(outer ? {} : { inner: 1 }) };
    const rw = outer ? cw : cw * 0.75;
    for (const up of [0, 1]) {
      const C = up ? R.hi : R.lo,
        role = up ? 'chord' : 'tie';
      const r0 = (u) => (up ? R.dep(u) - C(u) : 0);
      const ns = poly || np * (seen && fine ? 3 : 2),
        sl = A.arc / ns;
      const nl = seen && fine ? (up ? o.nh || 4 : o.nl || 5) : 1;
      const Rn = K.at(tag + r + 'k' + up, sOf(A.mid));
      const seg = (i, f, d, th, dp, opt) => {
        const a = A.uAt(sl * i),
          b = A.uAt(sl * (i + 1)),
          c = C((a + b) / 2);
        const pa = R.at(a, r0(a) + C(a) * f),
          pb = R.at(b, r0(b) + C(b) * f);
        return M(role, Q(pa, d), Q(pb, d), th, c * dp, N, {
          ...q,
          cut0: dirv(A.tan(a)),
          cut1: dirv(A.tan(b)),
          still: 1,
          s: sOf((pa[0] + pb[0]) / 2),
          ...opt,
        });
      };
      if (nl > 1) {
        const wa = 0.5;
        for (let l = 0; l < nl; l++) {
          const stock = poly ? 1 : 9 + (l % 3) * 3;
          let left = poly ? 1 : 3 + ((l * 5) % 8),
            seed = Rn(),
            gg = Rn.r(0.88, 1.12),
            run = 0;
          const lay = 1 - l / (nl - 1); //
          for (let i = 0; i < ns; i++) {
            seg(i, (l + 0.5) / nl, rw / 2 - wa / 2 + (l % 2) * 0.05, wa, 1 / nl - 0.03, {
              seed,
              gain: q.gain * gg * lerp(1.06, 0.95, lay),
              lam: run * sl + 0.01,
              butt: run === 0 ? 1 : 0,
              arc: [i * sl, panel, lay, up ? 1 : -1],
            });
            run++;
            if (--left <= 0) {
              left = poly ? 1 : stock + Rn.i(4);
              seed = Rn();
              gg = Rn.r(0.9, 1.1);
              run = 0;
            }
          }
        }
        for (let i = 0; i < ns; i++)
          seg(i, 0.5, -wa / 2, rw - wa - 0.02, 0.985, {
            ...CHEAP,
            inner: 1,
            ply: [3, nl],
            gap: 0.04,
            gain: q.gain * 0.8,
            lam: i * sl + 0.01,
            seed: 0.37 + up * 0.1,
          });
      } else {
        const seed = Rn();
        for (let i = 0; i < ns; i++)
          seg(i, 0.5, 0, rw, 1, {
            ply: [3, up ? 3 : 4],
            gap: 0.07,
            seed,
            lam: i * sl + 0.01,
            gain: q.gain * (up ? 1.04 : 1),
          });
      }
      if (seen)
        for (let j = up; j < np; j += 2) {
          const u = A.uAt((A.arc * (j + 0.5)) / np),
            c = C(u),
            p = R.at(u, r0(u) + c / 2);
          J.yoke(Q(p), dirv(A.tan(u)), N, rw + 0.06, c + 0.04, null, 0.22 * sc, { shadow: false, s: sOf(p[0]) });
        }
    }
    //
    for (let j = 0; j < np; j++) {
      const u0 = R.U[j],
        u1 = R.U[j + 1],
        um = (u0 + u1) / 2,
        s = sOf(A.at(um)[0]);
      K.at(tag + r + 'w' + j, s);
      K.detail = 0;
      const ia = (u) => R.at(u, R.lo(u) * 0.9),
        ea = (u) => R.at(u, R.dep(u) - R.hi(u) * 0.9);
      const h = Math.abs(um),
        left = um < 0;
      const ww = lerp(o.web?.[0] ?? 0.55, o.web?.[1] ?? 0.95, h * h) * sc;
      const ins = 0.08 * (u1 - u0),
        ua = u0 + ins,
        ub = u1 - ins;
      const n0 = dirv(A.nrm(u0)),
        n1 = dirv(A.nrm(u1));
      const [p0, p1] = left ? [ia(ua), ea(ub)] : [ia(ub), ea(ua)],
        [p2, p3] = left ? [ea(ua), ia(ub)] : [ea(ub), ia(ua)];
      const c0 = left ? n0 : n1,
        c1 = left ? n1 : n0;
      const wq = { ...q, gain: seen ? q.gain * LOOKS.web : q.gain, cut0: c0, cut1: c1 };
      J.pack('diagonal', Q(p0, seen ? rw / 2 - 0.45 : 0), Q(p1, seen ? rw / 2 - 0.45 : 0), N, 0.4 * sc, ww, {
        ...wq,
        real: seen && fine && ww > 0.65,
        nd: ww > 0.65 ? 2 : 1,
        na: 1,
        gap: 0.05,
      });
      if (outer)
        M('counter', Q(p2, seen ? rw / 2 - 0.9 : -0.15), Q(p3, seen ? rw / 2 - 0.9 : -0.15), 0.32 * sc, ww * 0.8, N, {
          ...wq,
          gain: seen ? Math.max(0.82, q.gain * LOOKS.web * 0.92) : q.gain,
        });
      if (j > 0) {
        const major = o.every && j % o.every === 0;
        const pw_ = lerp(0.45, 0.75, h) * sc * (major ? 1.25 : 1);
        if (seen && major) {
          //
          const pm = J.pack(
            'endpost',
            Q(R.at(u0, 0.05), rw / 2 + 0.14),
            Q(R.at(u0, R.dep(u0) - 0.05), rw / 2 + 0.14),
            N,
            0.3,
            pw_,
            { ...q, nd: 2, na: 1, real: fine, gap: 0.1, gain: q.gain * 0.9, open: 3 },
          );
          for (const [rr, cc] of [
            [R.lo(u0) / 2, R.lo(u0)],
            [R.dep(u0) - R.hi(u0) / 2, R.hi(u0)],
          ])
            J.strap(Q(R.at(u0, rr), rw / 2 + 0.3), dirv(A.tan(u0)), N, pw_ + 0.2, Math.min(0.4, cc * 0.3), pm, {
              shadow: false,
              s,
            });
        } else if (seen)
          J.pack('endpost', Q(ia(u0), rw / 2 - 0.35), Q(ea(u0), rw / 2 - 0.35), N, 0.5, pw_, {
            ...q,
            nd: pw_ > 0.6 ? 2 : 1,
            na: 1,
            real: fine,
            gap: 0.06,
            gain: q.gain * 0.95,
          });
        else M('endpost', Q(ia(u0)), Q(ea(u0)), rw * 0.7, pw_, N, q);
      }
    }
    //
    for (const u of [-1, 1]) {
      const t = A.tan(u),
        tv = dirv(u < 0 ? t : [-t[0], -t[1]]),
        nv = dirv(A.nrm(u)),
        D = R.dep(u),
        c = Q(R.at(u, D / 2)),
        s = sOf(A.at(u)[0]);
      J.box(mad(c, tv, 0.15), nv, tv, D + 0.8, 0.8 * sc, rw + 0.8, { s });
      for (const [rr, cc] of [
        [R.lo(u) / 2, R.lo(u)],
        [D - R.hi(u) / 2, R.hi(u)],
      ])
        J.box(mad(Q(R.at(u, rr)), tv, 1.1 * sc), tv, N, 1.7 * sc, rw + 0.2, cc + 0.16, { s });
    }
  }
  K.at(tag + 'x2', sOf(A.mid));
  K.detail = 0;
  const w = { ...CHEAP, skip: 1, rib: 1, ...era };
  for (let j = 0; j <= np; j++) {
    const u = R.U[j],
      lo = R.at(u, R.lo(u) / 2),
      hi = R.at(u, R.dep(u) - R.hi(u) / 2),
      s = sOf(lo[0]),
      nv = dirv(A.nrm(u)),
      tv = dirv(A.tan(u));
    const gl = g(lo[1]),
      gh = g(hi[1]);
    M('strut', P(lo[0], -gl, lo[1]), P(lo[0], gl, lo[1]), 0.7 * sc, 0.7 * sc, nv, { ...w, s, gain: 0.95 });
    M('strut', P(hi[0], -gh, hi[1]), P(hi[0], gh, hi[1]), 0.55 * sc, 0.55 * sc, nv, { ...w, s });
    if (j === np) break;
    const u1 = R.U[j + 1],
      um = (u + u1) / 2,
      l1 = R.at(u1, R.lo(u1) / 2),
      g1 = g(l1[1]),
      pm = R.at(um, R.lo(um) / 2),
      gm = g(pm[1]);
    M('strut', P(pm[0], -gm, pm[1]), P(pm[0], gm, pm[1]), 0.36 * sc, 0.36 * sc, dirv(A.nrm(um)), {
      ...w,
      s,
      gain: 0.9,
    });
    for (let i = 0; i + 1 < ribs.length; i++) {
      const r0 = ribs[i],
        r1 = ribs[i + 1],
        rm = (r0 + r1) / 2;
      for (const e of [0, 1]) {
        const [ra, rb] = e ? [r1, r0] : [r0, r1];
        M('lateral', P(lo[0], ra * gl, lo[1]), P(l1[0], rb * g1, l1[1]), 0.28, 0.42 * sc, nv, { ...w, s, gain: 0.85 });
      }
      const h1 = R.at(u1, R.dep(u1) - R.hi(u1) / 2),
        gh1 = g(h1[1]);
      for (const e of [0, 1]) {
        const [ra, rb] = e ? [r1, r0] : [r0, r1];
        M('lateral', P(hi[0], ra * gh, hi[1] + e * 0.1), P(h1[0], rb * gh1, h1[1] + e * 0.1), 0.28, 0.42 * sc, nv, {
          ...w,
          s,
          gain: 0.95,
        });
      }
      if (o.soffit)
        M('strut', P(lo[0], rm * gl, lo[1]), P(l1[0], rm * g1, l1[1]), 0.36, 0.34, nv, { ...w, s, gain: 0.92 });
      if (j % 2)
        M('swayframe', P(lo[0], r0 * gl, lo[1]), P(hi[0], r1 * gh, hi[1]), 0.2, 0.36 * sc, tv, { ...w, s, inner: 1 });
    }
  }
}

/* 
                                                                                                             
                                                                                                               
                                                                                                
 */
function buildSpandrel(K, Fr, S, R, o) {
  const { M, J } = K,
    { P, H, R: Rt } = Fr,
    A = R.A;
  const { xs, ys, sc = 1, fine, tag, cw = 2, ch = 2 } = o;
  const g = o.g || ((y) => A.g(y)),
    gT = S.TG,
    yTop = ys[0];
  const sOf = (x) => Fr.s0 + x;
  const foot = (x) => R.top(Math.max(x, R.x0)) - 0.35;
  const cols = xs.map((x, i) => ({ i, x, yb: foot(x), major: i % cw === 0 }));
  const gAt = (c, y) => lerp(gT, g(c.yb), clamp((yTop - y) / Math.max(1, yTop - c.yb)));
  const gU = (x, y) => {
    let i = 0;
    while (i < cols.length - 2 && cols[i + 1].x < x) i++;
    const a = cols[i],
      b = cols[i + 1];
    return lerp(gAt(a, y), gAt(b, y), clamp((x - a.x) / (b.x - a.x)));
  };
  K.env = { hw: (y) => lerp(gT, g(y), 0.6), top: S.TOP, truss: 1 };
  const era = o.era ? { era: o.era } : {};
  const deep = (y) => clamp((yTop - y) / (20 * sc));
  const colW = (c, y) =>
    (c.i === 0 ? 1.1 : c.major ? lerp(o.col?.[0] ?? 0.85, o.col?.[1] ?? 1.15, deep(y)) : lerp(0.38, 0.46, deep(y))) *
    sc;
  const lw = (o.lw ?? 0.34) * sc,
    bw = 0.58 * sc;
  const belt = (k) => k > 0 && k % ch === 0;
  const ok = (i, k) => k + 1 < ys.length && ys[k + 1] > cols[i + 1].yb + 0.9 * sc;
  const drop = o.drop ?? 0;
  for (const side of [0, 1]) {
    const X = (x) => (side ? Fr.Ln - x : x);
    for (const sd of [-1, 1]) {
      const seen = sd > 0,
        N = mul(Rt, sd);
      K.at(tag + 'z' + side + sd, sOf(X(xs[2])));
      K.detail = 0;
      const F = plane(
        K,
        (x, y, d) => P(X(x), sd * (gU(x, y) + d), y),
        N,
        (x) => sOf(X(x)),
        {
          seen,
          fine,
          fineTo: -18,
          gain: LOOKS.span,
          o: seen ? { span1: 1, ...era } : era,
          stick: 0.4 * Math.max(sc, 0.8),
        },
      );
      for (const c of cols) {
        if (!c.i || yTop - c.yb < 0.8) continue;
        if (c.x >= A.mid - 0.01 && side) continue;
        const lv = [...ys.filter((y, k) => y > c.yb + 1.8 && (!k || belt(k))), c.yb];
        for (let k = 0; k + 1 < lv.length; k++) {
          const w = colW(c, (lv[k] + lv[k + 1]) / 2);
          if (c.major) F.big('post', [c.x, lv[k + 1]], [c.x, lv[k]], w, w * 0.85, 0.05, { ...CUT });
          else F.lite('post', [c.x, lv[k + 1]], [c.x, lv[k]], w, w * 0.9, -0.25, { ...CUT, gain: 1.1, main1: 1 }, 0);
        }
        if (seen && c.major) {
          const w = colW(c, c.yb);
          J.box(F.P(c.x, c.yb + 0.6 * sc, 0), H, UP, w + 0.6 * sc, 0.5 * sc, w + 0.3, {
            s: sOf(X(c.x)),
            shadow: false,
          });
        }
      }
      for (let k = 1; k < ys.length; k++) {
        const y = ys[k],
          xe = Math.min(A.mid, R.xAt(y - 0.2));
        if (xe - xs[0] < 2) continue;
        if (belt(k)) F.big('thrust', [xs[0] - 0.5, y], [xe + 0.5, y], bw, 0.36, 0.55 * sc, { nd: 2 });
        else if (seen || k % 2) F.lite('girt', [xs[0], y], [xe + 0.3, y], lw, 0.18, -0.05, { gain: 1.06 }, 0);
      }
      for (let i = 0; i + 1 < cols.length; i++) {
        const a = cols[i],
          b = cols[i + 1];
        let k = 0;
        for (; ok(i, k); k++) {
          const hi = ys[k] - (k ? 0.35 : 0.35 + drop) * sc,
            lo = ys[k + 1] + 0.4 * sc;
          const x0 = a.x + colW(a, hi) / 2 + 0.05,
            x1 = b.x - colW(b, hi) / 2 - 0.05,
            w = lw * (1 + 0.2 * deep(lo));
          if (seen)
            F.cross(
              'strut',
              [x0, lo],
              [x1, hi],
              [x1, lo],
              [x0, hi],
              w,
              0.2,
              -0.5,
              { ...CUT, gain: o.fg ?? 1 },
              0,
              0.85,
            );
          else if ((i + k) % 2 === 0 || k === 0) F.lite('strut', [x0, lo], [x1, hi], w, 0.2, 0, CUT, 0);
        }
        const hi = ys[k] - 0.35 * sc,
          lo = Math.max(a.yb + 0.9 * sc, hi - (b.x - a.x) * 1.6);
        const x0 = a.x + colW(a, hi) / 2 + 0.05,
          x1 = Math.min(b.x - colW(b, hi) / 2 - 0.05, R.xAt(hi) - 0.3);
        if (hi - lo > 1.3 * sc && x1 - x0 > 1.2 * sc) F.lite('strut', [x0, lo], [x1, hi], lw * 1.2, 0.24, -0.2, CUT, 0);
      }
      //
      for (let i = 0; i + cw < cols.length; i += cw)
        for (let k = 0; k + 1 < ys.length; k += ch) {
          const a = cols[i],
            b = cols[i + cw];
          const hi = ys[k] - (k ? bw / 2 : drop * sc);
          if (hi - a.yb < 3 * sc) break;
          let kb = Math.min(ys.length - 1, k + ch),
            lo = ys[kb] + bw / 2;
          const w = lerp(o.gw?.[0] ?? 0.85, o.gw?.[1] ?? 1.15, deep((hi + lo) / 2)) * sc;
          const x0 = a.x + colW(a, hi) / 2 + w * 0.5;
          let x1 = b.x - colW(b, hi) / 2 - w * 0.5,
            chock = 3;
          if (lo < a.yb + 0.8 * sc) {
            lo = a.yb + 0.8 * sc;
            chock = 2;
          }
          if (hi - lo < 2.4 * sc) continue;
          x1 = Math.min(x1, R.xAt(hi) - w * 0.6);
          if (x1 - x0 < 1.8 * sc) continue;
          if (chock === 2) {
            //
            if (a.i === 0)
              F.big(
                'chock',
                [a.x + colW(a, hi) / 2 + 0.25, lo - 1.4 * sc],
                [a.x + colW(a, hi) / 2 + 0.25, lo + 0.1],
                0.7 * sc,
                0.6 * sc,
                0.15,
                { nd: 1, gain: 0.9 },
              );
            else lo = Math.min(lo, R.top(x0) - 0.2);
          }
          F.strut([x0, lo], [x1, hi], w, 0.45 * Math.max(sc, 0.8), 0.2, { chock, n: 2 });
          if (seen && chock === 3 && b.yb < lo - 0.5 && (o.cross ?? 1))
            F.strut([x1, lo], [x0, hi], w * 0.68, 0.4, -0.1, { chock: 0, n: 2, gain: 0.92 });
        }
    }
    K.at(tag + 't' + side, sOf(X(xs[2])));
    for (const c of cols) {
      if (!c.i || yTop - c.yb < 2.5) continue;
      const x = X(c.x),
        s = sOf(x),
        lv = [...ys.filter((y) => y > c.yb + 1.8), c.yb];
      if (c.major)
        for (const r of o.inner || [0])
          M('post', P(x, r * g(c.yb), c.yb), P(x, r * gT, yTop), 0.7 * sc, 0.7 * sc, H, {
            ...CHEAP,
            skip: 1,
            inner: 1,
            s,
          });
      for (let k = 1; k < lv.length; k++) {
        const y = lv[k],
          gg = gAt(c, y) + (c.major ? 0.95 : 0.5) * sc;
        if (k < lv.length - 1 && (c.major || k % 2))
          M('sill', P(x, -gg, y), P(x, gg, y), (c.major ? 0.55 : 0.36) * sc, (c.major ? 0.7 : 0.4) * sc, UP, {
            s,
            open: 3,
            skip: 1,
            ...(c.major ? { ply: [1, 2], gap: 0.06 } : {}),
            ...(fine && y > -18 ? {} : CHEAP),
          });
        const ya = lv[k - 1] - 0.4,
          yz = y + 0.5;
        if (c.major && ya - yz > 1.6)
          for (const e of [-1, 1])
            M(
              'sway',
              P(x + e * 0.6 * sc, e * gAt(c, yz), yz),
              P(x + e * 0.6 * sc, -e * gAt(c, ya), ya),
              0.18,
              0.4 * sc,
              H,
              { ...CHEAP, s, skip: 1, gain: 0.8 },
            );
      }
    }
  }
}

//
function girder(K, Fr, S, o) {
  const { M, J, W } = K,
    { P, H, R } = Fr,
    { TOP, NP, pw, TG, BOT } = S,
    cd = o.cd,
    cw = o.cw;
  const yT = TOP - cd / 2,
    yB = BOT + cd / 2,
    in0 = BOT + cd,
    in1 = TOP - cd,
    half = NP / 2;
  K.env = { hw: () => TG, top: TOP, truss: 1 };
  W.flex = [-1e3, 1];
  for (const sd of [-1, 1]) {
    const seen = sd > 0,
      N = mul(R, sd),
      Q = (x, y, d = 0) => P(x, sd * (TG + d), y);
    const q = seen ? { gain: LOOKS.band, pri: 1, skip: 1, ...CHEAP } : { ...CHEAP, gain: 0.7, skip: 1 };
    K.at(o.tag + 'g' + sd, Fr.s0 + Fr.Ln / 2);
    K.detail = 0;
    for (const [y, role] of [
      [yT, 'chord'],
      [yB, 'tie'],
    ])
      for (let i = 0; i < 4; i++) {
        const a = lerp(-0.8, Fr.Ln + 0.8, i / 4),
          b = lerp(-0.8, Fr.Ln + 0.8, (i + 1) / 4);
        J.pack(role, Q(a, y), Q(b, y), N, cw, cd, { ...q, nd: 3, na: 2, gap: 0.07, s: Fr.s0 + (a + b) / 2 });
      }
    for (let j = 0; j <= NP; j++) {
      const x = j * pw,
        s = Fr.s0 + x;
      if (j % 2 === 0)
        J.pack('endpost', Q(x, BOT - 0.2), Q(x, TOP), N, cw + 0.15, j % NP ? 0.75 : 0.95, { ...q, s, na: 2, nd: 2 });
      else if (seen)
        for (const e of [-0.25, 0.25])
          J.iron(Q(x + e, BOT - 0.3, 0.2), Q(x + e, TOP, 0.2), 0.18, 0.18, H, { s, shadow: false });
    }
    for (let j = 0; j < NP; j++) {
      const left = j < half,
        kk = Math.min(j, NP - 1 - j),
        gr = 1 - kk / Math.max(1, half - 1);
      const ta = j * pw + 0.5,
        tb = (j + 1) * pw - 0.5,
        [x0, x1] = left ? [ta, tb] : [tb, ta],
        s = Fr.s0 + (ta + tb) / 2;
      const sz = lerp(o.dg[0], o.dg[1], gr);
      J.pack('diagonal', Q(x0, in0, 0.2), Q(x1, in1, 0.2), N, 0.45, sz, {
        ...q,
        ...CUT,
        pri: 0,
        main1: 1,
        gain: q.gain * 1.1,
        s,
        nd: 2,
        na: 1,
        gap: 0.06,
      });
      if (seen)
        M('counter', Q(x1, in0, -0.2), Q(x0, in1, -0.2), 0.3, sz * 0.7, N, {
          ...CUT,
          ...CHEAP,
          skip: 1,
          s,
          sec: 1,
          gain: 1.1,
        });
    }
  }
  W.flex = null;
}

//
function mainSpan(K) {
  const S = K.span,
    Fr = S.Fr,
    A = S.arch,
    D = K.D,
    t = K.great[0];
  const bot = S.BOT - (D.gdown ?? 0.4);
  closeGirder(K, Fr, S, { tag: 'nm', bot, cd: D.gcd ?? 0.9, cw: 1.1, post: 0.9, dg: D.gdg || [0.56, 0.64] });
  const swell = D.swell ?? 1.3,
    facets = D.facets ?? 0,
    np = D.np ?? (facets ? facets * (facets > 12 ? 1 : 2) : 24);
  const inn = D.inn ?? 0.4;
  const R = ribOf(A, {
    lo: D.lo || [1.75, 2.5],
    hi: D.hi || [1.4, 1.95],
    np,
    facets,
    //
    dep: (u) =>
      A.depth(u) +
      (D.crownUp ?? 0.7) * (1 - Math.abs(u)) +
      swell * Math.sin(Math.PI * Math.min(1, Math.abs(u))) ** 1.3 +
      inn * Math.sin(Math.PI * Math.abs(u)),
    inn: (u) => inn * Math.sin(Math.PI * Math.abs(u)),
  });
  const g1 = D.g1 ?? 5.7;
  const g = (y) => lerp(A.g0, g1, clamp((A.yc - y) / A.rise));
  const ribs = [-1, 0, 1];
  buildRib(K, Fr, S, R, {
    np,
    facets,
    cw: 1.6,
    fine: 1,
    tag: 'na',
    web: D.web || [0.45, 0.8],
    g,
    ribs,
    lean: (g1 - A.g0) / A.rise,
    soffit: 1,
    every: D.every ?? 0,
  });
  const xs = [-t.tF0];
  for (let j = 1; j <= S.NP / 2; j++) xs.push(j * S.pw);
  const ys = [bot];
  for (let k = 2; k < 9; k++) ys.push(K.line(k));
  buildSpandrel(K, Fr, S, R, {
    xs,
    ys,
    fine: 1,
    tag: 'na',
    g,
    inner: [0],
    drop: 0.3,
    gw: D.gw || [0.8, 0.95],
    col: [0.8, 1.05],
    lw: D.lw ?? 0.3,
    cross: D.scross ?? 0,
    cw: 2,
    ch: 2,
  });
  K.rib = R;
  K.env = null;
}

//
function secondSpan(K, archOf) {
  const S = K.second,
    [ta, tb] = S.towers,
    D = K.D;
  const F0 = K.frameAt(S.s0),
    E1 = K.C(S.s1, 0, 0),
    d = sub(E1, F0.o),
    Ln = S.Ln;
  const hl = Math.hypot(d[0], d[2]),
    H = [d[0] / hl, 0, d[2] / hl],
    Rr = [-H[2], 0, H[0]],
    k = hl / Ln;
  const Fr = {
    F: F0,
    H,
    R: Rr,
    Ln,
    s0: S.s0,
    P: (x, l, y) => [
      F0.o[0] + H[0] * x * k + Rr[0] * l,
      F0.o[1] + (d[1] * x) / Ln + y,
      F0.o[2] + H[2] * x * k + Rr[2] * l,
    ],
    dirv: (v) => nrm([H[0] * v[0], v[1], H[2] * v[0]]),
  };
  girder(K, Fr, S, { tag: 'ns', cd: 0.9, cw: 1.0, dg: [0.55, 0.7] });
  const bk = ta.tF0 + 0.3,
    kMax = Math.min(ta.kf[0], tb.kf[0]);
  let k1 = 2;
  while (k1 < kMax - 2 && K.line(k1) > S.BOT - Ln * (D.rise2 ?? 0.62)) k1++;
  K.k2 = k1;
  const dc = 2.5,
    ds = 4.2,
    y0 = K.line(k1) + 1.0,
    y1 = S.BOT - dc / 2 + 0.1;
  const A = archOf({
    s0: S.s0,
    s1: S.s1,
    inset: -bk,
    ys: y0,
    yc: y1,
    dc,
    ds,
    cc: 1,
    cs: 1.4,
    g0: S.TG + 0.25,
    g1: S.TG + 1.5,
    np: 12,
    pw: 2.1,
    steep: 0.3,
  });
  const facets = D.facets ? 8 : 0,
    np = facets ? 8 : 16;
  const R = ribOf(A, {
    lo: [0.95, 1.4],
    hi: [0.8, 1.1],
    np,
    facets,
    dep: (u) => A.depth(u) + 0.5 * (1 - Math.abs(u)) + 1.0 * Math.sin(Math.PI * Math.abs(u)) ** 1.3,
  });
  buildRib(K, Fr, S, R, {
    np,
    facets,
    cw: 1.3,
    sc: 0.75,
    fine: 0,
    tag: 'nb',
    ribs: [-1, 1],
    era: 'main',
    gain: 0.9,
    web: [0.55, 0.8],
    every: 0,
  });
  const ys = [S.BOT];
  for (let kk = 1; kk < k1; kk++) if (K.line(kk) < S.BOT - 2.4) ys.push(K.line(kk));
  buildSpandrel(K, Fr, S, R, {
    xs: [-ta.tF0, 3.75, 7.5, 11.25, 15],
    ys,
    sc: 0.8,
    fine: 0,
    tag: 'nb',
    era: 'main',
    lw: 0.38,
    inner: [],
    gw: [0.75, 0.9],
    cross: 0,
  });
  K.env = { hw: () => 0.3, top: K.CAP_BOT, tower: 1, face: 1 };
  K.at('nbl', S.s0);
  for (const sd of [-1, 1])
    for (const e of [0, 1]) {
      const t = e ? tb : ta,
        c = A.at(e ? 1 : -1),
        l = sd * A.g(c[1]),
        sg = e ? 1 : -1,
        xb = c[0] + sg * 0.5;
      const o2 = { ...CHEAP, skip: 1, s: S.s0 + xb, era: 'dark', nd: 3, na: 3 };
      K.J.pack('post', Fr.P(xb, l, t.top - (t.sink || 0)), Fr.P(xb, l, y0 + 0.8), mul(Rr, sd), 1.1, 1.1, o2);
      const kb = Math.min(t.kf[0], k1 + 3),
        xr = c[0] + sg * (t.tx(t.nb, K.line(kb)) - t.tF0 + 0.6);
      K.J.pack('raker', Fr.P(xr, l, K.line(kb) + 0.3), Fr.P(xb, l, y0), mul(Rr, sd), 0.8, 1.0, {
        ...o2,
        nd: 2,
        na: 2,
        ...CUT,
      });
    }
  K.env = null;
}

//
const TUNE = { cbGain: 1.0, ordPri: 1.14, ordSec: 0.84, ordRib: 1.14, rakeK: 1, shadeK: 0.25, ownK: 1.25 };

export function rebuild(K, archOf) {
  const { W, E, D } = K,
    mk = K.marks;
  if (D.span9 === 0) return;
  Object.assign(LOOKS, D.looks || {});
  for (const k in TUNE) if (D[k] === undefined) D[k] = TUNE[k];
  const drop = new Set();
  const timber = (p) => p.mat === MAT.WOOD || p.mat === MAT.IRON;
  const keepFloor = (p) => p.lot === 'mf' || p.lot === 'sf';
  for (let i = mk.main; i < mk.towers; i++) {
    const p = W.parts[i];
    if (timber(p) && !keepFloor(p) && !(p.mat === MAT.IRON && p.host && keepFloor(p.host))) drop.add(p);
  }
  if (K.second)
    for (let i = mk.second; i < mk.runs; i++) {
      const p = W.parts[i];
      if (!timber(p)) continue;
      const l = p.lot || '';
      if (/^g[tls]/.test(l) || l.startsWith('gf')) continue;
      if (l === 'sf' && p.s > K.second.s0 - 5) {
        if (p.role === 'strain' || p.role === 'lateral' || p.role === 'swayframe') continue;
      }
      drop.add(p);
    }
  for (const r of K.rakers || []) for (const p of r.parts) drop.add(p);
  W.parts = W.parts.filter((p) => !drop.has(p) && !drop.has(p.host) && !drop.has(p.of));
  const at = W.R.at(),
    kr = [K.R, K.lot, K.s, K.camp],
    m2 = E.members.length,
    s2 = E.solids.length,
    l2 = E.ledges.length;
  W.flex = null;
  mainSpan(K);
  if (K.second) secondSpan(K, archOf);
  braceRuns(K);
  K.rakers = null;
  W.R.at(at);
  [K.R, K.lot, K.s, K.camp] = kr;
  E.members.length = m2;
  E.solids.length = s2;
  E.ledges.length = l2;
  W.flex = null;
  K.env = null;
  K.detail = 1;
}
