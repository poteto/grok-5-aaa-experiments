import { sat, clamp, mix, ss, rng } from './util.js';

export const SLAB = { stop: [7, 13], keep: [0.4, 0.65], cap: 0.7, stepP: 0.4, crackP: 0.1, step: [0.25, 0.55] };

export function layoutSlabs(L, ctl, grain, rect, opt = {}) {
  const K = { ...SLAB, ...(opt.k || {}) };
  const R = rng(opt.seed || 911),
    rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const sets = [
    [grain, 1.7],
    [grain + 1.35, 1.0],
    [grain + 0.7, 0.35],
    [grain - 0.75, 0.3],
  ];
  const ICE = opt.ice || [0.45, 0.893];
  const { x0, z0, size } = rect;
  const segs = [],
    events = [];
  const H = (x, z) => ctl.at(ctl.H, x, z);
  const weight = opt.weight || (() => 1);
  const busy = opt.busy || (() => 0.5);
  const clear = opt.clear || [];
  const free = (x, z) => {
    for (const c of clear) if ((x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]) return false;
    return true;
  };
  const area = (P) => {
    let a = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
  };
  const clip = (P, nx, nz, c, sg) => {
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      const a = (p[0] * nx + p[1] * nz - c) * sg,
        b = (q[0] * nx + q[1] * nz - c) * sg;
      if (a >= 0) o.push(p);
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    return o;
  };
  const chord = (P, nx, nz, c) => {
    const pts = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      const a = p[0] * nx + p[1] * nz - c,
        b = q[0] * nx + q[1] * nz - c;
      if (a >= 0 !== b >= 0) {
        const t = a / (a - b);
        pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    return pts.length >= 2 ? [pts[0], pts[1]] : null;
  };
  const inside = (P, x, z) => {
    let s = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length];
      const c = (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
      if (c !== 0) {
        if (s && c > 0 !== s > 0) return false;
        s = c;
      }
    }
    return true;
  };
  const fit = (P) => {
    let bx0 = 1e9,
      bz0 = 1e9,
      bx1 = -1e9,
      bz1 = -1e9;
    for (const [x, z] of P) {
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      bz0 = Math.min(bz0, z);
      bz1 = Math.max(bz1, z);
    }
    const pts = [];
    const m = 10;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const x = bx0 + ((i + 0.5) / m) * (bx1 - bx0),
          z = bz0 + ((j + 0.5) / m) * (bz1 - bz0);
        if (inside(P, x, z)) pts.push([x, z, Math.max(H(x, z), -0.5)]);
      }
    if (pts.length < 4) {
      let cx = 0,
        cz = 0;
      for (const p of P) {
        cx += p[0];
        cz += p[1];
      }
      cx /= P.length;
      cz /= P.length;
      return { cx, cz, ch: Math.max(H(cx, cz), -0.5), gx: 0, gz: 0, land: H(cx, cz) > 0 ? 1 : 0 };
    }
    let cx = 0,
      cz = 0,
      ch = 0,
      land = 0;
    for (const p of pts) {
      cx += p[0];
      cz += p[1];
      ch += p[2];
      land += p[2] > 0.2 ? 1 : 0;
    }
    const n = pts.length;
    cx /= n;
    cz /= n;
    ch /= n;
    let sxx = 0,
      sxz = 0,
      szz = 0,
      sxh = 0,
      szh = 0;
    for (const p of pts) {
      const x = p[0] - cx,
        z = p[1] - cz,
        h = p[2] - ch;
      sxx += x * x;
      sxz += x * z;
      szz += z * z;
      sxh += x * h;
      szh += z * h;
    }
    const det = sxx * szz - sxz * sxz + 1e-2;
    let gx = (sxh * szz - szh * sxz) / det,
      gz = (szh * sxx - sxh * sxz) / det;
    const gl = Math.hypot(gx, gz);
    if (gl > 0.35) {
      gx *= 0.35 / gl;
      gz *= 0.35 / gl;
    }
    return { cx, cz, ch, gx, gz, land: land / n };
  };
  const chooseCut = (P, turn, dom, jit) => {
    let best = null,
      bs = -1;
    for (let s = 0; s < sets.length; s++) {
      const a = sets[s][0] + turn + gs() * jit,
        dx = Math.cos(a),
        dz = Math.sin(a),
        nx = -dz,
        nz = dx;
      let lo = 1e9,
        hi = -1e9;
      for (const p of P) {
        const u = p[0] * nx + p[1] * nz;
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
      }
      const w = (s === dom ? 2.0 : 1) * sets[s][1] * (hi - lo) * (0.5 + R());
      if (w > bs) {
        bs = w;
        best = { a, dx, dz, nx, nz, lo, hi, s };
      }
    }
    return best;
  };
  const wander = (len, amp) => {
    const S = [-50],
      O = [0];
    let s = rr(0, 3),
      o = 0;
    S.push(s);
    O.push(o);
    while (s < len) {
      if (R() < 0.25) {
        const j = (R() < 0.5 ? -1 : 1) * rr(0.2, 0.5) * Math.min(1, amp * 1.5);
        s += Math.abs(j) * rr(1.2, 2.2);
        o = clamp(o + j, -amp, amp);
      } else {
        s += rr(1.5, 4);
        o = clamp(o + gs() * amp * 0.35, -amp, amp);
      }
      S.push(s);
      O.push(o);
    }
    S.push(len + 50);
    O.push(o);
    return { S: Float32Array.from(S), O: Float32Array.from(O) };
  };
  const emit = (pts, w, kind, t0 = 1.5, t1 = 1.5, force = false, side = 0) => {
    const acc = [0];
    for (let i = 1; i < pts.length; i++)
      acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = acc[acc.length - 1];
    if (len < 0.6) return;
    t0 = Math.min(t0, len * 0.4);
    t1 = Math.min(t1, len * 0.4);
    let prev = null,
      wv = rr(0.7, 1.2);
    const ok = (x, z) => H(x, z) > -0.2 && (force || (weight(x, z) > 0.4 && free(x, z)));
    for (let i = 0; i < pts.length - 1; i++) {
      const l = acc[i + 1] - acc[i],
        n = Math.max(1, Math.ceil(l / 1.2));
      for (let q = i ? 1 : 0; q <= n; q++) {
        const f = q / n,
          s = acc[i] + l * f;
        wv = clamp(wv + gs() * 0.35, 0.35, 1.6);
        const e = Math.min(t0 > 0 ? sat(s / t0) : 1, t1 > 0 ? sat((len - s) / t1) : 1);
        const x = mix(pts[i][0], pts[i + 1][0], f),
          z = mix(pts[i][1], pts[i + 1][1], f);
        const p = [x, z, ok(x, z) ? w * wv * e : 0];
        if (prev && (prev[2] > 0 || p[2] > 0)) segs.push([prev[0], prev[1], p[0], p[1], prev[2], p[2], kind, side]);
        prev = p;
      }
    }
  };
  const along = (nd, a, b) => {
    const at = (s) => {
      const o = nd.c + wAt(nd.W, s),
        q = nd.s0 + s;
      return [nd.dx * q + nd.nx * o, nd.dz * q + nd.nz * o];
    };
    const pts = [at(a)];
    for (const s of nd.W.S) if (s > a + 0.2 && s < b - 0.2) pts.push(at(s));
    pts.push(at(b));
    return pts;
  };
  const run = (x, z, a, len, P) => {
    const pts = [[x, z]];
    let s = 0,
      an = a;
    while (s < len) {
      const l = Math.min(len - s, rr(1.2, 3.5));
      an += gs() * 0.04 + (a - an) * 0.4;
      if (R() < 0.06) an += (R() < 0.5 ? -1 : 1) * rr(0.2, 0.4);
      const nx = x + Math.cos(an) * l,
        nz = z + Math.sin(an) * l;
      if (P && !inside(P, nx, nz)) break;
      x = nx;
      z = nz;
      s += l;
      pts.push([x, z]);
    }
    return pts;
  };
  const build = (P, depth, ctx) => {
    const sz = Math.sqrt(area(P));
    const F = sz < 80 ? fit(P) : { cx: 0, cz: 0, ch: 1, gx: 0, gz: 0, land: 1 };
    if (sz < 80 && F.land === 0) return { leaf: true, F, flat: 0 };
    if (!ctx.mass && sz < ctx.massAt) {
      const b = busy(F.cx, F.cz);
      ctx = {
        ...ctx,
        mass: true,
        dom: R() < 0.7 ? 0 : 1,
        stop: rr(K.stop[0], K.stop[1]) * mix(1.25, 0.85, b),
        keep: rr(K.keep[0], K.keep[1]),
        busy: b,
        dip: R() < 0.5 ? 1 : -1,
      };
    }
    const stop = ctx.mass ? ctx.stop * Math.exp(gs() * 0.4) : 0;
    const leaf = () => {
      const lf = {
        leaf: true,
        F,
        sz,
        keep: ctx.keep ?? 0.5,
        flat: rr(0.75, 1.0),
        crown: rr(0.02, 0.14),
        tone: gs() * 0.5,
        tx: gs() * 0.01,
        tz: gs() * 0.01,
      };
      if (sz > 6 && R() < 0.05 + 0.2 * (ctx.busy ?? 0.5)) {
        const i = (R() * P.length) | 0,
          p = P[i],
          q = P[(i + 1) % P.length],
          t = rr(0.2, 0.8),
          x = mix(p[0], q[0], t),
          z = mix(p[1], q[1], t);
        let best = 0,
          bd = -2;
        const tx = F.cx - x,
          tz = F.cz - z,
          tl = Math.hypot(tx, tz) || 1;
        for (const [a] of sets)
          for (const sg of [0, Math.PI]) {
            const d = (Math.cos(a + sg + ctx.turn) * tx + Math.sin(a + sg + ctx.turn) * tz) / tl + R() * 0.5;
            if (d > bd) {
              bd = d;
              best = a + sg + ctx.turn;
            }
          }
        const pts = run(x + (tx / tl) * 0.05, z + (tz / tl) * 0.05, best, sz * rr(0.4, 1.1), P);
        if (pts.length > 1) {
          const w = rr(0.008, 0.02);
          emit(pts, w, 0, 1.0, 2.5);
          if (pts.length > 3 && R() < 0.25) {
            const m = pts[(pts.length / 2) | 0];
            emit(run(m[0], m[1], best + (R() < 0.5 ? 1 : -1) * rr(0.9, 1.4), sz * 0.3, P), w * 0.7, 0, 0, 1.5);
          }
        }
      }
      return lf;
    };
    if (sz < stop || sz < 6 || depth > 22) return leaf();
    const C = chooseCut(P, ctx.turn, ctx.mass ? ctx.dom : -1, sz > 40 ? 0.12 : 0.13);
    const c = mix(C.lo, C.hi, sz > 60 ? rr(0.38, 0.62) : rr(0.25, 0.75));
    const PA = clip(P, C.nx, C.nz, c, -1),
      PB = clip(P, C.nx, C.nz, c, 1),
      ch = chord(P, C.nx, C.nz, c);
    if (PA.length < 3 || PB.length < 3 || !ch) return leaf();
    const sub = () => ({
      ...ctx,
      turn: clamp(ctx.turn + gs() * (ctx.mass ? 0.04 : 0.1), -0.3, 0.3),
      massAt: ctx.mass ? 0 : rr(30, 60),
    });
    let s0 = ch[0][0] * C.dx + ch[0][1] * C.dz,
      s1 = ch[1][0] * C.dx + ch[1][1] * C.dz;
    if (s1 < s0) [s0, s1] = [s1, s0];
    const span = C.hi - C.lo,
      len = s1 - s0;
    const nd = { leaf: false, nx: C.nx, nz: C.nz, c, dx: C.dx, dz: C.dz, s0, len, step: 0, hi: 1 };
    nd.soft = Math.min(5, Math.max(2, span * 0.3));
    nd.amp = 0;
    nd.reach = nd.soft;
    nd.W = null;
    if (sz < 50) {
      const b = ctx.busy ?? busy(F.cx, F.cz);
      nd.amp = Math.min(0.9, span * 0.06);
      nd.W = wander(len, nd.amp);
      nd.reach = nd.soft + nd.amp;
      const r = R(),
        pS = K.stepP * (0.4 + 1.2 * b);
      if (r < pS) {
        const gAcross = F.gx * C.nx + F.gz * C.nz,
          al = C.nx * ICE[0] + C.nz * ICE[1];
        let hi = gAcross * 6 - al * 0.5 + gs() * 0.8 > 0 ? 1 : -1;
        if (ctx.mass && C.s === ctx.dom && Math.abs(gAcross) < 0.04) hi = ctx.dip;
        nd.hi = hi;
        nd.step = rr(K.step[0], K.step[1]) * clamp(sz / 16, 0.7, 1.25);
        const act = Math.min(len * rr(0.5, 1.3), rr(4, 10)),
          a0 = rr(-0.15, 1) * Math.max(0, len - act * 0.8);
        nd.a0 = a0;
        nd.a1 = a0 + act;
        nd.tp = Math.min(3, act * 0.35);
        nd.rise = 0.35 + nd.step * 0.6;
        nd.wr = clamp(span * 0.4, nd.soft, 10);
        nd.reach = nd.wr + nd.amp;
        const e0 = Math.max(0, nd.a0 + nd.tp * 0.3),
          e1 = Math.min(len, nd.a1 - nd.tp * 0.3);
        if (e1 - e0 > 1)
          emit(
            along(nd, e0, e1),
            rr(0.012, 0.025),
            1,
            nd.a0 > 0 ? 1.5 : 0.6,
            nd.a1 < len ? 1.5 : 0.6,
            false,
            hi * nd.step,
          );
      } else if (r < pS + K.crackP * (0.5 + b)) {
        const l = Math.min(len, rr(3, 9)),
          a = R() < 0.5 ? 0 : rr(0, Math.max(0, len - l)),
          e = Math.min(len, a + l);
        emit(along(nd, a, e), rr(0.008, 0.022), 0, a > 0 ? 2 : 0.5, e < len ? 2 : 0.5);
      }
    }
    nd.A = build(PA, depth + 1, sub());
    nd.B = build(PB, depth + 1, sub());
    return nd;
  };
  const root = build(
    [
      [x0, z0],
      [x0 + size, z0],
      [x0 + size, z0 + size],
      [x0, z0 + size],
    ],
    0,
    { mass: false, massAt: 45, turn: 0 },
  );
  for (const e of opt.events || []) {
    const pts = e.pts;
    let bx0 = 1e9,
      bz0 = 1e9,
      bx1 = -1e9,
      bz1 = -1e9;
    const acc = [0];
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      bz0 = Math.min(bz0, z);
      bz1 = Math.max(bz1, z);
      if (i) acc.push(acc[i - 1] + Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]));
    }
    emit(pts, e.w || 0.018, e.step ? 1 : 0, e.t0 ?? 1.5, e.t1 ?? 1.5, true, e.step ? (e.side || 1) * e.step : 0);
    if (e.step || e.groove) {
      const reach = e.reach || 6;
      events.push({
        ...e,
        acc,
        len: acc[acc.length - 1],
        reach,
        bb: [bx0 - reach, bz0 - reach, bx1 + reach, bz1 + reach],
      });
    }
  }
  return { root, segs, events, rect, cap: K.cap };
}

function wAt(W, s) {
  const S = W.S,
    O = W.O,
    last = S.length - 1;
  let i = W.i || 1;
  while (i < last && S[i] < s) i++;
  while (i > 1 && S[i - 1] >= s) i--;
  W.i = i;
  const t = sat((s - S[i - 1]) / (S[i] - S[i - 1]));
  return O[i - 1] + (O[i] - O[i - 1]) * t;
}

function leafOff(lf, x, z, b, cap) {
  if (!lf.flat) return 0;
  const F = lf.F,
    ex = x - F.cx,
    ez = z - F.cz,
    r2 = (ex * ex + ez * ez) / (lf.sz * lf.sz * 0.5);
  const pl = F.ch + (F.gx * ex + F.gz * ez) * lf.keep + lf.tx * ex + lf.tz * ez + lf.crown * (1 - Math.min(r2, 1.5));
  return cap * Math.tanh(((pl - b) * lf.flat) / cap);
}

export function evalSlabs(T, x, z, b, out) {
  out.foot = 0;
  out.lip = 0;
  out.tone = 0;
  return rec(T.root, x, z, b, out, T.cap);
}
function rec(nd, x, z, b, out, cap) {
  let add = 0;
  while (!nd.leaf) {
    let u = x * nd.nx + z * nd.nz - nd.c;
    if (u > nd.reach) {
      nd = nd.B;
      continue;
    }
    if (u < -nd.reach) {
      nd = nd.A;
      continue;
    }
    let fm = 0;
    if (nd.W) {
      const s = x * nd.dx + z * nd.dz - nd.s0;
      u -= wAt(nd.W, s);
      if (nd.step) fm = ss(nd.a0, nd.a0 + nd.tp, s) * ss(nd.a1, nd.a1 - nd.tp, s);
    }
    const au = u < 0 ? -u : u,
      s = u * nd.hi;
    let wv = 0,
      r = 0;
    if (fm > 0) {
      const e = sat(1 - au / nd.wr);
      r = sat((s + nd.rise * 0.3) / nd.rise);
      wv = nd.step * fm * (-0.4 + r) * e * (2 - e);
    }
    if (au > nd.soft) {
      add += wv;
      nd = u < 0 ? nd.A : nd.B;
      continue;
    }
    const a = rec(nd.A, x, z, b, out, cap),
      ta = out.tone,
      c = rec(nd.B, x, z, b, out, cap),
      tc = out.tone;
    let w = ss(-nd.soft, nd.soft, u);
    if (fm > 0) {
      w = mix(w, nd.hi > 0 ? r : 1 - r, fm);
      const k = fm * sat(nd.step * 2.5);
      if (s < 0) out.foot = Math.max(out.foot, k * (1 - ss(0, 1.2, au)));
      else out.lip = Math.max(out.lip, k * (1 - ss(nd.rise, nd.rise + 1.2, au)));
    }
    out.tone = mix(ta, tc, w);
    return add + mix(a, c, w) + wv;
  }
  out.tone = nd.tone || 0;
  return add + leafOff(nd, x, z, b, cap);
}

export function evalEvents(T, x, z, out) {
  let v = 0;
  const bb =
    T.ebb ||
    (T.ebb = T.events.reduce(
      (a, e) => [Math.min(a[0], e.bb[0]), Math.min(a[1], e.bb[1]), Math.max(a[2], e.bb[2]), Math.max(a[3], e.bb[3])],
      [1e9, 1e9, -1e9, -1e9],
    ));
  if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) return 0;
  for (const e of T.events) {
    if (x < e.bb[0] || z < e.bb[1] || x > e.bb[2] || z > e.bb[3]) continue;
    const P = e.pts;
    let bd = 1e9,
      bs = 0,
      side = 1;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0],
        az = P[i][1],
        ex = P[i + 1][0] - ax,
        ez = P[i + 1][1] - az,
        l2 = ex * ex + ez * ez;
      const t = sat(((x - ax) * ex + (z - az) * ez) / l2),
        dx = x - ax - ex * t,
        dz = z - az - ez * t,
        d = Math.sqrt(dx * dx + dz * dz);
      if (d < bd) {
        bd = d;
        bs = e.acc[i] + t * (e.acc[i + 1] - e.acc[i]);
        side = ex * (z - az) - ez * (x - ax) > 0 ? 1 : -1;
      }
    }
    if (bd > e.reach) continue;
    const tp = e.tp || 2.5,
      fm = (e.t0 === 0 ? 1 : ss(0, tp, bs)) * (e.t1 === 0 ? 1 : ss(e.len, e.len - tp, bs));
    if (fm <= 0) continue;
    if (e.step) {
      const s = bd * side * (e.side || 1),
        rise = e.rise || 0.25 + e.step * 0.35,
        r = sat((s + rise * 0.3) / rise);
      const rc = s > 0 ? e.reach : e.front || e.reach * 0.6,
        hd = e.hold || 0,
        q = sat(1 - Math.max(0, bd - hd) / Math.max(0.1, rc - hd)),
        lo = e.lo ?? 0.4;
      v += e.step * fm * (-lo + r) * q * (2 - q);
      const k = fm * sat(e.step * 2.5);
      if (s < 0) out.foot = Math.max(out.foot, k * (1 - ss(0, 1.2, bd)));
      else out.lip = Math.max(out.lip, k * (1 - ss(rise, rise + 1.2, bd)));
    }
    if (e.groove) v -= e.groove * fm * (1 - ss(0.05, e.gw || 0.45, bd));
  }
  return v;
}

// [0] = x0, z0, 1/bin, bins per side; then one vec4 per bin (start, count); then two vec4 per segment.
export function packSlabs(T, bin = 4, pad = 0.8) {
  const { x0, z0, size } = T.rect,
    n = Math.ceil(size / bin),
    lists = new Map();
  T.segs.forEach((g, i) => {
    const i0 = Math.max(0, Math.floor((Math.min(g[0], g[2]) - pad - x0) / bin)),
      i1 = Math.min(n - 1, Math.floor((Math.max(g[0], g[2]) + pad - x0) / bin));
    const j0 = Math.max(0, Math.floor((Math.min(g[1], g[3]) - pad - z0) / bin)),
      j1 = Math.min(n - 1, Math.floor((Math.max(g[1], g[3]) + pad - z0) / bin));
    for (let j = j0; j <= j1; j++)
      for (let a = i0; a <= i1; a++) {
        const k = j * n + a;
        let l = lists.get(k);
        if (!l) lists.set(k, (l = []));
        if (l.length < 24) l.push(i);
      }
  });
  let tot = 0;
  for (const l of lists.values()) tot += l.length;
  const D = new Float32Array((1 + n * n + tot * 2) * 4);
  D.set([x0, z0, 1 / bin, n]);
  let o = 1 + n * n;
  for (const [k, l] of lists) {
    D[(1 + k) * 4] = o;
    D[(1 + k) * 4 + 1] = l.length;
    for (const i of l) {
      const g = T.segs[i];
      D.set([g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7] || 0], o * 4);
      o += 2;
    }
  }
  return D;
}
