/*holdstore*/ import * as __hs from './holdstore.js';
//
//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qfromto,
  qlog,
  qexp,
  xf,
  xmul,
  xinv,
  D2R,
} from './math.js';
import { DIM, ik2, boneQ, wristAngles, limitWrist } from './rig.js';
import { railField } from './field.js';

/*                                                                     */
//
//
//
//
const COMMON = {
  late: 0.1,
  early: 0.08,
  settle: 0.1,
  unsettle: 0.1,
  pre: 0.6,
  out: 0.35,
  ow: 2,
  w: 2e-4,
  wo: 2e-4,
  h0: 0.12,
  turn: 0.45,
  s0: 0.08,
  s1: 0.55,
};
export const LAYERS = [
  {
    ...COMMON,
    shot: 'work',
    who: 'A',
    hand: 'R',
    span: 1.18,
    lead: 1.1,
    early: 0.09,
    late: 0.12,
    settle: 0.08,
    near: 0.02,
    clear: 0.007,
    pre: 0.8,
    out: 0.5,
    ow: 1,
    w: 3e-4,
    wo: 5e-4,
    h0: 0.17,
    turn: 0.4,
    s0: 0.14,
    s1: 0.59,
    ease: { from: 0.4, to: 0.3, reach: 0.75 },
  },
  {
    ...COMMON,
    shot: 'wide',
    who: 'A',
    hand: 'R',
    span: 0.68,
    lead: 0.66,
    near: 0,
    clear: 0.004,
    pose: { thumb: { swing: 25, lift: -28, flex: -14, tip: -24 }, f: -0.3 },
  },
];
const HZ = 60,
  REACH = 0.568;
//
const OPEN = { thumb: { swing: 12, lift: 14, flex: -18, tip: -18 }, f: -0.4 };
function armAt(A, s, wrist) {
  const pole = reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh)));
  const k = ik2(A.sh, wrist, DIM.upper, DIM.fore, pole, 0.12);
  const d1 = norm(sub(k.mid, A.sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  return { k, d1, q1, q2 };
}
/*                                                                                              */
export function repose(P, s, wrist, hq) {
  const A = P.arm[s],
    N = s ? 'R' : 'L',
    sg = A.sg;
  const { k, d1, q1, q2 } = armAt(A, s, wrist);
  const wa = wristAngles(q2, hq, s),
    tw = clamp(-sg * (wa.pron - 60) * D2R, -2.2, 2.2),
    qf = qmul(q2, qaxis([0, 1, 0], tw * 0.7));
  const B = {
    ...P.B,
    ['scye' + N]: { q: qaxis(norm([sg, -0.25, 0.1]), -sg * Math.atan2(d1[2], -d1[1]) * 0.8), p: A.sh },
    ['uarm' + N]: { q: q1, p: A.sh },
    ['farm' + N]: { q: q2, p: k.mid },
    ['cuff' + N]: { q: qf, p: k.mid },
    ['hand' + N]: { q: hq, p: k.end },
  };
  const arm = P.arm.slice();
  arm[s] = { ...A, el: k.mid, wr: k.end, bend: k.bend, twist: tw, q1, q2, qf, hq, over: k.over, wrist: wa };
  return { ...P, B, arm };
}

let CTX = null;
export const noteContext = (ctx) => {
  CTX = ctx;
};
const owned = (body, o) => {
  const ctx = CTX,
    shot = o.shot || body.env?.shot;
  const top = globalThis.__cfg || {};
  if ((top.holdLayer ?? top.outside?.holdLayer ?? ctx?.cfg?.holdLayer ?? ctx?.cfg?.astro?.holdLayer) === false)
    return [];
  if (!ctx?.built?.ship || !body.layer || !body.perf?.contacts) return [];
  if ((ctx.cfg?.energy ?? ctx.energy ?? 1) < 0.75) return [];
  return LAYERS.filter((L) => L.shot === shot && L.who === o.who);
};
/*                                                                  */
export function layerOptions(body, o) {
  if (!owned(body, o).length || o.drive) return o;
  return { ...o, drive: (t, side, inp) => body.layer.shape?.[side]?.(t, inp) || inp };
}
function fieldOf(ctx) {
  const sh = ctx?.built?.ship;
  if (!sh?.handrails?.length) return null;
  const ms = (sh.statics || []).filter((s) => /^ship-rails/.test(s.id || '') && s.model?.mesh).map((s) => s.model.mesh);
  return ms.length ? __hs.field(railField)(sh.handrails, ms) : null;
}
/*                                 */
export function fitLayers(body, o) {
  for (const L of owned(body, o)) {
    if (!body.gloves?.input) return;
    try {
      const F = fieldOf(CTX);
      if (F) fit(body, L, F, CTX.duration || CTX.dur || 7);
    } catch (e) {
      console.warn('[astro] hold layer skipped:', e?.message || e);
      body.layer.shape = null;
      body.layer.set(body.layer.base);
    }
  }
}

function fit(body, L, F, dur) {
  const __S = __hs.session('00e148089053a6e5', [
    'axis',
    'filter',
    'hand',
    'map',
    'p',
    'q2',
    'sh',
    'slice',
    'sol',
    't0',
    't1',
    'wrist',
  ]);
  const s = L.hand === 'R' ? 1 : 0,
    N = L.hand,
    base = __S.base(body.layer.base),
    W = body.gloves,
    g = W.gloves[N];
  const K = body.perf.contacts
    .filter(
      (k) =>
        k.hand === s &&
        k.sol?.seat &&
        Array.isArray(k.p) &&
        Array.isArray(k.axis) &&
        (k.sol.seat.kind || 'rail') === 'rail',
    )
    .sort((a, b) => a.t0 - b.t0);
  if (!K.length) return;
  const CLEAR = L.clear ?? 0.005,
    OP = { ...OPEN, ...(L.pose || {}) };
  const idx = [];
  {
    const seen = new Set();
    for (const p of g.parts)
      if (/thumb|index|middle|ring|little|palm|back/.test(p.name))
        for (let i = p.start; i < p.start + p.count; i++) seen.add(g.indices[i]);
    const all = [...seen],
      st = Math.max(1, Math.floor(all.length / 1500));
    for (let i = 0; i < all.length; i += st) idx.push(all[i]);
  }
  const cloud = (t) => {
    const P = g.pose(__S.input(W, t, N)).positions;
    return idx.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  };
  const handAt = (t) => {
    const r = base(t);
    return { r, H: xmul(r.T, r.P.B['hand' + N]), sh: xf(r.T, r.P.arm[s].sh) };
  };
  const shape = (t, inp) => shaped(t, inp, null);
  const shaped = (t, inp, E) => {
    if (!inp || typeof inp !== 'object') return inp;
    let w = 0,
      keep = 1,
      own = null;
    for (const k of K) {
      if (E && k.t1 < dur && t > k.t1 - E.from && t < k.t1 + 1.2) {
        const x = t - k.t1,
          u = clamp((x + E.from) / (E.from + E.to));
        w = Math.max(w, E.reach * smooth(0, 1, u) * (1 - smoother(0.4, 1.0, x)));
        own = 1 - smooth(0, 1, u);
        continue;
      }
      if (t < k.t0 && t > k.t0 - 1.2) {
        const x = k.t0 - t;
        w = Math.max(w, 1 - smoother(0.5, 1.1, x));
        keep = Math.min(keep, lerp(L.pre, 0, smoother(0, 0.14, x)));
      } else if (t >= k.t0 && t < k.t0 + 0.4 && k.t0 > 0.05) {
        const e = smooth(0, 0.32, t - k.t0);
        w = Math.max(w, 1 - e);
        keep = Math.min(keep, lerp(L.pre, 1, e));
      }
      if (t > k.t1 - 0.3 && t <= k.t1 && k.t1 < dur) {
        const e = smooth(0, 0.22, k.t1 - t);
        w = Math.max(w, 1 - e);
        keep = Math.min(keep, lerp(L.out, 1, e));
      } else if (t > k.t1 && t < k.t1 + 1.2) {
        const x = t - k.t1;
        w = Math.max(w, 1 - smoother(0.4, 1.0, x));
        keep = Math.min(keep, L.out * (1 - smoother(0, 0.12, x)));
      }
    }
    if (w <= 1e-3) return inp;
    const o = { ...inp },
      f0 = inp.fingers || {},
      F2 = { ...f0 };
    const th = typeof f0.thumb === 'number' ? f0.thumb : 0;
    const tw = w * (1 - smooth(0.25, 0.75, own ?? (o.grip || 0) * keep));
    F2.thumb = {
      swing: OP.thumb.swing * tw,
      lift: OP.thumb.lift * tw + th * 10,
      flex: OP.thumb.flex * tw + th * 25,
      tip: OP.thumb.tip * tw + th * 35,
    };
    for (const d of ['index', 'middle', 'ring', 'little']) F2[d] = (typeof f0[d] === 'number' ? f0[d] : 0) + OP.f * w;
    o.fingers = F2;
    if (o.curl != null) o.curl = lerp(o.curl, Math.min(o.curl, 0.05), w);
    if (o.grip > 0) o.grip = own != null ? own : o.grip * keep;
    return o;
  };
  const i0 = -90,
    n = Math.ceil(dur * HZ) + 60 - i0;
  const __set = () => {
    body.layer.shape = { [N]: shape };
  };
  let { shift, off, rot, on, report } =
    __S.find({ body, L, F, dur, more: [], K, s, N, base, W, g, idx: idx, setShape: __set }) || __S.keep(__search());
  __set();
  body.layer.set((t) => {
    const r = base(t),
      u = t * HZ - i0;
    if (u < 0 || u >= n - 1) return r;
    const i = Math.floor(u),
      f = u - i;
    if (!on[i] && !on[i + 1]) return r;
    const d = mix(off[i], off[i + 1], f),
      I = [0, 0, 0, 1],
      dq = qslerp(rot[i] || I, rot[i + 1] || I, f);
    if (len(d) < 1e-6 && Math.abs(dq[3]) > 1 - 1e-10) return r;
    const H = r.P.B['hand' + N],
      iq = qinv(r.T.q);
    return { T: r.T, P: repose(r.P, s, add(H.p, qrot(iq, d)), qmul(qmul(qmul(iq, dq), r.T.q), H.q)) };
  });
  for (const k of K) {
    const d = shift.get(k);
    if (len(d) > 0) {
      k.was = k.p;
      k.p = add(k.p, d);
    }
  }
  body.holdLayer = { hand: N, shot: L.shot, report };
  if (L.ease) body.layer.shape = { [N]: (t, inp) => shaped(t, inp, L.ease) };
  g.flush?.();
  __S.done();
  function __search() {
    const shift = new Map(),
      roll = new Map();
    for (const k of K) {
      shift.set(k, [0, 0, 0]);
      if (k.t1 < 0 || k.t0 > dur) continue;
      const r = F.near(k.p),
        others = F.R.filter((q) => q !== r);
      const S = [0.1, 0.5, 0.9].map((u) => {
        const t = lerp(Math.max(k.t0, 0), Math.min(k.t1, dur), u),
          { H, sh } = handAt(t);
        return { H, sh, c: cloud(t).map((v) => xf(H, v)) };
      });
      const hit = (d) => {
        let m = -1;
        for (const q of S) for (const v of q.c) m = Math.max(m, -F.dist(add(v, d), others));
        return m;
      };
      if (hit([0, 0, 0]) < 0.006) {
        //
        if (k.t0 > 0.3 && L.near !== 0) {
          const E0 = handAt(k.t0 + 0.01),
            pre = handAt(k.t0 - (L.early + 0.04)),
            back = Math.sign(dot(sub(xf(handAt(k.t0 - 0.4).H, k.sol.seat.at), k.p), r.X)) || -1;
          const lim = Math.max(REACH, dist(E0.H.p, E0.sh)) + 0.002,
            lift = norm(reject(sub(pre.sh, k.p), r.X));
          let a = 0;
          while (a < (L.near ?? 0.06) && dist(mad(mad(E0.H.p, r.X, back * a), lift, 0.012), pre.sh) > lim) a += 0.005;
          if (a > 0) {
            shift.set(k, mul(r.X, back * a));
            roll.set(k, [0, 0, 0, 1]);
          }
        }
        continue;
      }
      let best = null;
      for (let a = 0.01; a <= 0.25 && !best; a += 0.01)
        for (const sg of [-1, 1]) {
          const d = mul(r.X, a * sg),
            u = F.loc(r, add(k.p, d))[0];
          if (u < 0.08 || u > r.L - 0.08) continue;
          const reach = Math.max(...S.map((q) => dist(add(q.H.p, d), q.sh)));
          if (reach > REACH || hit(d) > -0.006) continue;
          if (!best || reach < best.reach) best = { d, reach };
        }
      if (best) {
        shift.set(k, best.d);
        //
        const ts = [];
        for (let t = Math.max(k.t0, 0) + 0.01; t < Math.min(k.t1, dur); t += 0.1) ts.push(base(t));
        ts.push(base(Math.min(k.t1, dur) - 0.01));
        let pick = { a: 0, c: 1e9 };
        for (let a = -30; a <= 30; a += 5) {
          const dq = qaxis(r.X, a * D2R);
          let worst = 0;
          for (const st of ts) {
            const H = xmul(st.T, st.P.B['hand' + N]),
              g0 = xf(H, k.sol.seat.at),
              hq = qmul(dq, H.q),
              iq = qinv(st.T.q);
            const wr = qrot(iq, sub(sub(add(g0, best.d), qrot(hq, k.sol.seat.at)), st.T.p));
            worst = Math.max(worst, wristAngles(armAt(st.P.arm[s], s, wr).q2, qmul(iq, hq), s).load);
          }
          const c = Math.max(worst, 0.8) + Math.abs(a) * 0.004;
          if (c < pick.c) pick = { a, c };
        }
        roll.set(k, qaxis(r.X, pick.a * D2R));
      }
    }
    __set();
    __S.shaped();
    const off = Array.from({ length: n }, () => [0, 0, 0]),
      rot = new Array(n).fill(null),
      on = new Uint8Array(n);
    const iOf = (t) => clamp(Math.round(t * HZ) - i0, 0, n - 1);
    const moved = (k, H) => {
      const dq = roll.get(k),
        at = k.sol.seat.at;
      if (!dq) return H;
      const q = qmul(dq, H.q);
      return { q, p: sub(add(xf(H, at), shift.get(k)), qrot(q, at)) };
    };
    for (const k of K) {
      const d = shift.get(k);
      if (len(d) > 0)
        for (let i = iOf(k.t0); i <= iOf(k.t1); i++) {
          const { H } = handAt(clamp((i + i0) / HZ, k.t0, k.t1 - 1e-3)),
            M = moved(k, H);
          off[i] = sub(M.p, H.p);
          rot[i] = roll.get(k);
          on[i] = 1;
        }
    }
    const report = [];
    for (let j = -1; j < K.length; j++) {
      const ka = K[j],
        kb = K[j + 1];
      const ta = ka ? ka.t1 : kb.t0 - 1.5,
        tb = kb ? kb.t0 : ka.t1 + 1.5;
      if (tb < 0 || ta > dur || tb - ta < 0.8) continue;
      const span = Math.min(L.span, (tb - ta) / 2 - 0.02),
        ends = [];
      if (ka) ends.push({ k: ka, dir: 1, t: ta, at: ta - 1 / 120 });
      if (kb) ends.push({ k: kb, dir: -1, t: tb, at: tb + 1 / 120 });
      for (const E of ends) {
        const k = E.k,
          seat = k.sol.seat,
          d0 = shift.get(k),
          r = F.near(k.p),
          X = r.X,
          into = E.dir < 0;
        const E0 = { H: moved(k, handAt(E.at).H) },
          G0 = xf(E0.H, seat.at),
          dq0 = roll.get(k) || [0, 0, 0, 1];
        const m = Math.round(span * HZ),
          T = m / HZ,
          f0 = Math.round(E.t * HZ);
        const S = [];
        for (let i = 0; i <= m; i++) {
          const x = i / HZ,
            t = (f0 + E.dir * i) / HZ,
            { r: st, H, sh } = handAt(t);
          const cw8 = 1 - smoother(0, T, x),
            v = sub(add(xf(H, seat.at), mul(d0, cw8)), G0),
            al = dot(v, X);
          S.push({
            st,
            x,
            t,
            f: f0 + E.dir * i,
            H,
            hq: qmul(qslerp([0, 0, 0, 1], dq0, cw8), H.q),
            sh,
            al,
            rad: mad(v, X, -al),
            c: i % 3 === 0 ? cloud(t) : null,
          });
        }
        for (let i = 0; i <= m; i++) if (!S[i].c) S[i].c = S[i - 1].c;
        const near = F.R.filter((q) => {
          const l = F.loc(q, G0);
          return Math.hypot(Math.max(0, -l[0], l[0] - q.L), l[1], l[2]) < 1.2;
        });
        const early = into ? L.early : L.late,
          lead = Math.min(T, L.lead);
        //
        const AL = (() => {
          const ie = Math.min(m - 4, Math.round(early * HZ)),
            il = Math.min(m, Math.round(lead * HZ)),
            sg = Math.sign(S[il].al) || 1;
          const ref = [],
            low = [],
            w = [];
          for (let i = ie; i <= il; i++) {
            const u = (i - ie) / (il - ie);
            ref.push(sg * S[i].al);
            low.push(u < 0.5 ? 0 : -9);
            w.push(lerp(1e-4, 0.02, smoother(0.3, 1, u)));
          }
          const c = solveCurve(ref, low, w);
          return S.map((q, i) => (i <= ie ? 0 : i >= il ? q.al : sg * c[i - ie]));
        })();
        let __last = 0;
        const __q = [0, 0, 0]; //
        const clearAt = (cw, p, stop) => {
          let mn = 1;
          const n3 = cw.length;
          for (let c = 0, q = __last < n3 ? __last : 0; c < n3; c++, q = q + 1 < n3 ? q + 1 : 0) {
            const v = cw[q];
            __q[0] = p[0] + v[0];
            __q[1] = p[1] + v[1];
            __q[2] = p[2] + v[2];
            const d = F.dist(__q, near);
            if (d < mn) {
              mn = d;
              if (mn < stop) {
                __last = q;
                return mn;
              }
            }
          }
          return mn;
        };
        const need = (cw, p0, D, cap) => {
          if (clearAt(cw, p0, CLEAR) >= CLEAR) return 0;
          let h = 0.002;
          while (h < cap && clearAt(cw, mad(p0, D, h), CLEAR) < CLEAR) h += 0.002;
          return h;
        };
        //
        const up = norm(reject(qrot(E0.H.q, [0, 0, 1]), X));
        const probes = [3, 9, 15].map((i) =>
          S[Math.min(m, i)].c.filter((_, q) => q % 3 === 0).map((v) => qrot(E0.H.q, sub(v, seat.at))),
        );
        const old = norm(reject(S[Math.min(m, 24)].rad, X));
        const cand = [];
        for (let a = -90; a <= 90; a += 5) {
          const D = qrot(qaxis(X, a * D2R), up);
          if (dot(D, r.Y) < -0.35) {
            cand.push(null);
            continue;
          }
          let sw = 0,
            h = 0;
          for (const pr of probes)
            for (let e = 0.004; e <= 0.1; e += 0.006) {
              const p = mad(G0, D, e);
              for (const v of pr) {
                const d = F.dist(add(p, v), near);
                if (d < 0.003) {
                  sw += 0.003 - d;
                  if (e > h) h = e;
                }
              }
            }
          cand.push({ D, a, c: (sw / probes[0].length) * 2000 + h * 40 });
        }
        //
        let best = null;
        cand.forEach((q, i) => {
          if (!q) return;
          let c = q.c;
          for (const d of [-2, -1, 1, 2]) {
            const o = cand[i + d];
            c += 0.3 * Math.min(3, o ? Math.max(0, o.c - q.c) : 3);
          }
          const cost = c + L.ow * (1 - dot(q.D, old));
          if (!best || cost < best.cost) best = { D: q.D, cost, a: q.a };
        });
        const D = best.D,
          Z = norm(cross(X, D));
        const s0 = L.s0,
          s1 = Math.min(T * 0.95, L.s1);
        const parts = S.map((q, i) => ({ a: dot(q.rad, D), al: AL[i], side: dot(q.rad, Z) * smoother(s0, s1, q.x) }));
        const base0 = parts.map((q) => mad(mad(G0, X, q.al), Z, q.side));
        //
        const load0 = (() => {
          const st = handAt(E.at).r,
            iq = qinv(st.T.q);
          return wristAngles(armAt(st.P.arm[s], s, xf(xinv(st.T), E0.H.p)).q2, qmul(iq, E0.H.q), s).load;
        })();
        const spin = mul(qlog(qmul(E0.H.q, qinv(moved(k, handAt(E.at - E.dir * 0.1).H).q))), 10),
          tau = into ? 0.1 : 0.03;
        const held = (x) => qmul(qexp(mul(spin, tau * (1 - Math.exp(-x / tau)))), E0.H.q);
        const h0 = into ? L.h0 : 0.03,
          h1 = Math.min(T * 0.95, h0 + L.turn);
        const hold = (q) => 1 - smoother(h0, h1, q.x);
        const orient = (q, p) => {
          const iq = qinv(q.st.T.q),
            A = q.st.P.arm[s],
            w0 = sub(p, qrot(q.H.q, seat.at));
          const { q2 } = armAt(A, s, xf(xinv(q.st.T), w0));
          const free = qmul(q.st.T.q, qmul(q2, qmul(qinv(A.q2), qmul(iq, q.hq))));
          let hq = qslerp(free, held(q.x), hold(q));
          const cap = Math.max(0.9, A.wrist.load, Math.min(1, load0));
          const lim = qmul(q.st.T.q, limitWrist(q2, qmul(iq, hq), s, cap * 1.05));
          hq = qslerp(hq, lim, smoother(0, 0.15, q.x));
          return qslerp(q.hq, hq, 1 - smoother(T * 0.6, T, q.x));
        };
        const calm = (Q) => {
          for (let it = 0; it < 8; it++)
            Q = Q.map((v, i) => (i === 0 || i === m ? v : qslerp(v, qslerp(Q[i - 1], Q[i + 1], 0.5), 0.6)));
          return Q;
        };
        //
        const ns = Math.round((into ? L.settle : L.unsettle) * HZ);
        const ic = Math.max(1, Math.round(early * HZ));
        let cur = parts.map((q) => Math.max(q.a, 0.02 * smooth(0, 0.25, q.x))),
          Q = S.map((q) => q.H.q),
          top = 0,
          pre = [];
        for (let pass = 0; pass < 2; pass++) {
          Q = calm(S.map((q, i) => orient(q, mad(base0[i], D, cur[i]))));
          const raw = S.map((q, i) => {
            if (i < ic || (i % 2 && i !== ic)) return null;
            const cw = q.c.map((v) => qrot(Q[i], sub(v, seat.at))),
              a0 = parts[i].a,
              cap = 0.12;
            const free = (h) => clearAt(cw, mad(base0[i], D, h), CLEAR) >= CLEAR;
            if (!free(a0)) return a0 + need(cw, mad(base0[i], D, a0), D, cap);
            //
            let h = a0;
            for (let k = 0; k < 8 && free(h - 0.004); k++) h -= 0.004;
            return h <= a0 - 0.031 ? -1 : h;
          });
          for (let i = 0; i <= m; i++)
            if (raw[i] == null) raw[i] = i < ic ? -1 : Math.max(raw[i - 1], raw[i + 1] ?? -1);
          const lo = raw.map((v, i) => {
            if (i < ic) return -1;
            let r2 = -1;
            for (let d = -3; d <= 3; d++) {
              const o = raw[i + d];
              if (o != null && o > -1 && i + d >= ic) r2 = Math.max(r2, o - parts[i + d].a);
            }
            return r2 > -1 ? Math.max(v, parts[i].a + r2) : -1;
          });
          top = Math.max(0, lo[ic]);
          const ref = [],
            low = [],
            w = [];
          for (let j = -ns; j <= m; j++) {
            const i = Math.max(0, j),
              x = j / HZ;
            ref.push(j <= 0 ? 0 : parts[i].a);
            low.push(j < ic ? (j <= 0 ? 0 : -1) : lo[i]);
            const far = smoother(T * 0.55, T, x);
            w.push(lerp(into ? L.w : L.wo, 0.05, far) * (x < 0.3 ? 0.3 : 1));
          }
          for (let j = 1; j <= m; j++) low[j + ns] = Math.max(low[j + ns], Math.min(parts[j].a, 0));
          const sol = solveCurve(ref, low, w);
          pre = sol.slice(0, ns);
          cur = sol.slice(ns);
        }
        Q = calm(S.map((q, i) => orient(q, mad(base0[i], D, cur[i]))));
        for (let j = 1; j < ns; j++) {
          const f = f0 - E.dir * j,
            ii = f - i0;
          if (ii < 0 || ii >= n) continue;
          off[ii] = mad(off[ii], D, pre[ns - j]);
          on[ii] = 1;
        }
        let most = 0;
        S.forEach((q, i) => {
          const ii = q.f - i0;
          if (ii < 0 || ii >= n) return;
          if (i === 0) {
            if (ns) {
              off[ii] = mad(off[ii], D, cur[0]);
              on[ii] = 1;
            }
            return;
          }
          const fade = 1 - smoother(T * 0.85, T, q.x),
            hq = Q[i];
          const wr = sub(mad(base0[i], D, cur[i]), qrot(hq, seat.at));
          off[ii] = mul(sub(wr, q.H.p), fade);
          rot[ii] = qslerp([0, 0, 0, 1], qmul(hq, qinv(q.H.q)), fade);
          on[ii] = 1;
          most = Math.max(most, len(off[ii]));
        });
        report.push({
          t: E.t,
          kind: into ? 'in' : 'out',
          rail: r.id,
          way: best.a,
          up: +dot(D, r.Y).toFixed(2),
          lift: +top.toFixed(3),
          reseat: +len(d0).toFixed(3),
          most: +most.toFixed(3),
        });
      }
    }
    return { shift, off, rot, on, report };
  }
}

//
function solveCurve(ref, lo, w, iters = 60) {
  const n = ref.length - 1; //
  const fixed = new Map();
  const solve = () => {
    //
    const N = n - 1,
      A0 = new Float64Array(N),
      A1 = new Float64Array(N),
      A2 = new Float64Array(N),
      b = new Float64Array(N);
    const isFix = (i) => i <= 0 || i >= n || fixed.has(i);
    const fv = (i) => (i <= 0 ? 0 : i >= n ? ref[n] + (ref[n] - ref[n - 1]) * (i - n) : fixed.get(i));
    const addE = (i, j, v) => {
      if (j < i) [i, j] = [j, i];
      const d = j - i;
      (d === 0 ? A0 : d === 1 ? A1 : A2)[i - 1] += v;
    };
    for (let i = 0; i <= n; i++) {
      const idx = [i - 1, i, i + 1],
        c = [1, -2, 1];
      for (let p = 0; p < 3; p++) {
        if (isFix(idx[p])) continue;
        for (let q = 0; q < 3; q++) {
          const v = c[p] * c[q];
          if (isFix(idx[q])) b[idx[p] - 1] -= v * fv(idx[q]);
          else if (idx[q] >= idx[p]) addE(idx[p], idx[q], v);
        }
      }
    }
    for (let i = 1; i < n; i++) {
      if (fixed.has(i)) {
        A0[i - 1] = 1;
        b[i - 1] = fixed.get(i);
      } else {
        A0[i - 1] += w[i];
        b[i - 1] += w[i] * ref[i];
      }
    }
    //
    const L0 = new Float64Array(N),
      L1 = new Float64Array(N),
      L2 = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let s = A0[i];
      if (i >= 1) s -= L1[i - 1] ** 2;
      if (i >= 2) s -= L2[i - 2] ** 2;
      L0[i] = Math.sqrt(Math.max(s, 1e-12));
      if (i + 1 < N) L1[i] = (A1[i] - (i >= 1 ? L1[i - 1] * L2[i - 1] : 0)) / L0[i];
      if (i + 2 < N) L2[i] = A2[i] / L0[i];
    }
    const y = new Float64Array(N);
    for (let i = 0; i < N; i++)
      y[i] = (b[i] - (i >= 1 ? L1[i - 1] * y[i - 1] : 0) - (i >= 2 ? L2[i - 2] * y[i - 2] : 0)) / L0[i];
    for (let i = N - 1; i >= 0; i--)
      y[i] = (y[i] - (i + 1 < N ? L1[i] * y[i + 1] : 0) - (i + 2 < N ? L2[i] * y[i + 2] : 0)) / L0[i];
    const out = [0];
    for (let i = 0; i < N; i++) out.push(y[i]);
    out.push(ref[n]);
    return out;
  };
  let h = solve();
  for (let it = 0; it < iters; it++) {
    //
    let any = false;
    for (let i = 1; i < n; i++) {
      if (h[i] < lo[i] - 1e-5 && !fixed.has(i)) {
        let k = i,
          j = i;
        while (j < n && h[j] < lo[j] - 1e-5) {
          if (lo[j] - h[j] > lo[k] - h[k]) k = j;
          j++;
        }
        fixed.set(k, lo[k]);
        any = true;
        i = j;
      }
    }
    if (!any) break;
    h = solve();
  }
  return h;
}
