//
//
//
import {
  add,
  sub,
  mad,
  dot,
  cross,
  dist,
  norm,
  mix,
  clamp,
  reject,
  qaxis,
  qmul,
  qrot,
  qslerp,
  xf,
  xinv,
  xmul,
  D2R,
} from '../math.js';
import { GRIP, solve, neutral, wristAngles, handFrom, WRIST } from '../rig.js';
import { inBody } from '../grip.js';
import { forearm, glide } from './kit.js';
import * as PTS from './glovepts.js';

const side = (s) => (s ? 'R' : 'L');
const LEGS = neutral().leg;
const over = (v, m) => (v > m ? v - m : 0),
  sq = (v) => v * v;

/*                                                                                           */
function rearm(P, s, wrist, hq, pole, seat) {
  const A = P.arm[s],
    N = side(s);
  const arm = P.arm.map((a, i) =>
    i === s
      ? {
          wrist,
          handQ: hq,
          pole,
          grip: a.grip,
          locked: !!a.hold?.held,
          exact: true,
          at: seat ? seat.at : a.at,
          rigid: true,
          spread: a.spread,
          hold: seat && a.hold ? { ...a.hold, seat } : a.hold,
          rail: a.rail,
        }
      : { wrist: a.wr, handQ: a.hq, pole: sub(a.el, a.sh), grip: a.grip, exact: true },
  );
  const Q = solve({ pelvisQ: P.B.pelvis.q, arm, leg: LEGS });
  const B = { ...P.B };
  for (const k of ['scye', 'uarm', 'farm', 'cuff', 'hand']) B[k + N] = Q.B[k + N];
  return { ...P, B, arm: P.arm.map((a, i) => (i === s ? { ...a, ...Q.arm[s] } : a)) };
}

/*                                                 */
export function handOf(S, s) {
  const A = S.P.arm[s],
    H = xmul(S.T, S.P.B['hand' + side(s)]),
    st = A.hold?.seat;
  const at = st ? st.at : GRIP;
  return {
    H,
    at,
    p: xf(H, at),
    j: xf(H, GRIP),
    axis: qrot(H.q, st ? st.axis : [s ? 1 : -1, 0, 0]),
    up: qrot(H.q, st ? st.up : [0, 0, 1]),
    fwd: qrot(H.q, st ? st.forward : [0, -1, 0]),
    held: !!A.hold?.held,
    A,
  };
}

/*                                                                                                 */
function moved(S, s, h, m) {
  const I = xinv(S.T),
    A = h.A,
    piv = m.pivot || h.p;
  let q = m.H ? m.H.q : h.H.q,
    w = m.H ? m.H.p : h.H.p;
  if (m.turn) {
    q = qmul(m.turn, q);
    w = add(piv, qrot(m.turn, sub(w, piv)));
  }
  if (m.off) w = add(w, m.off);
  const wl = xf(I, w);
  let ql = qmul(I.q, q);
  let pole = reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh)));
  if (m.swivel) pole = qrot(qaxis(norm(sub(wl, A.sh)), m.swivel * D2R), pole);
  if (m.keep) {
    const a = A.wrist;
    ql = qslerp(ql, handFrom(forearm(s, wl, pole).q2, s, a.flex, a.dev, a.pron), m.keep);
  }
  return { wl, ql, pole };
}

/*                                                                                     */
export function strainOf(S, s, h, m) {
  const { wl, ql, pole } = moved(S, s, h, m),
    { k, q2 } = forearm(s, wl, pole),
    a = wristAngles(q2, ql, s),
    tw = Math.abs(a.pron - WRIST.mid);
  const sh = h.A.sh,
    d1 = norm(sub(k.mid, sh)),
    sg = s ? -1 : 1;
  let pen = 0;
  for (const u of [0.55, 1]) pen = Math.max(pen, inBody(mix(sh, k.mid, u), 0.07));
  for (const u of [0.4, 0.75]) pen = Math.max(pen, inBody(mix(k.mid, k.end, u), 0.06));
  const c =
    4 * sq(a.load) +
    60 * sq(over(a.load, 0.7)) +
    400 * sq(over(a.load, 0.95)) +
    sq((a.pron - 40) / 60) +
    2 * sq(over(tw, 75) / 10) +
    4000 * sq(k.over) +
    4000 * sq(pen) +
    0.5 * sq((m.swivel || 0) / 40) +
    200 * sq(over(d1[0] * -sg, 0.25)) +
    100 * sq(over(d1[1], 0.85));
  return { c, a, H: xmul(S.T, { q: ql, p: k.end }), el: xf(S.T, k.mid) };
}

/* 
                                                                                                                                          
                                                                                                                                                                    
                                                                                  
 */
export function layer(perf, shot, who, layers, env = {}) {
  const base = perf.sample;
  const take = {
    sample: base,
    perf,
    shot,
    who,
    end: 5,
    ...env,
    hand: (s, t) => handOf(base(t), s),
    hold: (s) => (perf.contacts || []).find((k) => k.hand === s && k.sol),
  };
  const live = [];
  for (const L of layers) {
    if (!L.shots.includes(shot) || L.who !== who) continue;
    let f = null;
    try {
      f = L.fit(take, L.hand);
    } catch (e) {
      console.warn('[crew2] hand layer', L.name, e?.stack || e);
    }
    if (f) live.push({ ...L, f });
  }
  if (!live.length) return perf;
  const cache = new Map();
  const sample = (t) => {
    let r = cache.get(t);
    if (r) return r;
    const S = base(t);
    let P = S.P;
    for (const L of live) {
      const s = L.hand,
        h = handOf(S, s),
        m = L.f.at(t, S, h);
      if (!m) continue;
      const { wl, ql, pole } = moved(S, s, h, m);
      P = rearm(P, s, wl, ql, pole, m.seat);
    }
    r = P === S.P ? S : { ...S, P };
    if (cache.size > 64) cache.clear();
    cache.set(t, r);
    return r;
  };
  perf.beneath = base;
  perf.sample = sample;
  perf.handLayers = live.map((L) => {
    let most = 0,
      when = 0;
    for (let t = 0; t <= take.end + 1e-6; t += 0.1) {
      const d = dist(handOf(base(t), L.hand).H.p, handOf(sample(t), L.hand).H.p);
      if (d > most) {
        most = d;
        when = t;
      }
    }
    return {
      name: L.name,
      who,
      hand: side(L.hand),
      shots: L.shots,
      shiftMm: Math.round(most * 1000),
      at: +when.toFixed(1),
      ...(L.f.info || {}),
    };
  });
  //
  const mine = live.filter((L) => L.f.touch).map((L) => ({ who, hand: side(L.hand), shot, ...L.f.touch }));
  Object.defineProperty(perf, 'touches', {
    configurable: true,
    get: () => {
      const G = globalThis.__handsContact?.[shot];
      return G ? mine.filter((c) => !G.hands?.some((h) => h.hand === `${who}.${c.hand}` && !h.idle)) : mine;
    },
  });
  return perf;
}

/*                                           */
export const bell = (a, b, c, d, t) => glide(a, b, t) * (1 - glide(c, d, t));

/*                                                             */
export function boxGap(p, h, r = 0) {
  const x = Math.abs(p[0]) - h[0] + r,
    y = Math.abs(p[1]) - h[1] + r,
    z = Math.abs(p[2]) - h[2] + r;
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r;
}

const cacheP = {};
/*                                                                   */
export function glovePoints(s, kind) {
  return (cacheP[kind + s] ||= Array.from({ length: PTS[kind].length / 3 }, (_, i) => [
    ((s ? 1 : -1) * PTS[kind][i * 3]) / 1000,
    PTS[kind][i * 3 + 1] / 1000,
    PTS[kind][i * 3 + 2] / 1000,
  ]));
}
const grids = {};
/*                                                    */
export function depthOf(kind) {
  if (grids[kind]) return grids[kind];
  const g = new Uint8Array(20 * 25 * 16);
  let i = 0;
  for (const m of PTS.DEPTH[kind].matchAll(/_(\d+)_|[0-9a-z]/g)) {
    if (m[1]) i += +m[1];
    else g[i++] = parseInt(m[0], 36);
  }
  return (grids[kind] = g);
}
/*                                                                                  */
export function cuffPoints(w, el, r = 0.068) {
  const d = norm(sub(el, w)),
    a = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    b = cross(d, a),
    out = [];
  for (const x of [0, 0.045, 0.088])
    for (let i = 0; i < 10; i++) {
      const u = (i * Math.PI) / 5;
      out.push(mad(mad(mad(w, d, x), a, r * Math.cos(u)), b, r * Math.sin(u)));
    }
  return out;
}
/*                                                                                                                                                  */
export function bearing(s, at, down) {
  const n = { index: 0, middle: 0, ring: 0, little: 0 };
  for (const p of glovePoints(s, 'SHUT')) {
    const d = sub(p, at),
      x = s ? p[0] : -p[0];
    if (d[2] > -0.004 || Math.hypot(d[1], d[2]) > 0.035) continue;
    n[x > 0.03 ? 'index' : x > 0 ? 'middle' : x > -0.028 ? 'ring' : 'little'] +=
      1 + dot(norm([d[0], d[1], d[2]]), down);
  }
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
}
