//
//
//
//
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp,
  clamp,
  sstep,
  perp,
  rotv,
  ap,
  apT,
  mm,
  m4,
  inv4,
  mul4,
  p4,
} from './math.js';

export const WRIST = { flex: 40, dev: 20, twist: 100, prefer: { flex: -5, dev: 5 } };

/*                                                                                                                                  */
export function wristFrom(f) {
  f = norm(f);
  return { flex: Math.atan2(f[1], f[2]) / D2R, dev: Math.asin(clamp(f[0], -1, 1)) / D2R };
}
/*                                                        */
export function wristLoad(w, L = WRIST) {
  const p = L.prefer;
  return Math.hypot((w.flex - p.flex) / L.flex, (w.dev - p.dev) / L.dev);
}

function ik(S, W, l1, l2, pole) {
  const d = sub(W, S),
    L = len(d) || 1e-6,
    dir = mul(d, 1 / L);
  const maxL = (l1 + l2) * 0.998,
    soft = (l1 + l2) * 0.975;
  let Lc = L;
  if (L > soft) {
    const r = maxL - soft;
    Lc = soft + r * (1 - Math.exp(-(L - soft) / r));
  }
  Lc = Math.max(Lc, Math.abs(l1 - l2) + 0.45 * Math.min(l1, l2));
  const x = (l1 * l1 - l2 * l2 + Lc * Lc) / (2 * Lc),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let n = madd(pole, dir, -dot(pole, dir));
  if (len(n) < 1e-5) n = perp(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  n = norm(n);
  return { E: madd(madd(S, dir, x), n, h), W: madd(S, dir, Lc), reach: L / (l1 + l2), n, dir };
}
const rot3 = (m) => [
  [m[0], m[1], m[2]],
  [m[4], m[5], m[6]],
  [m[8], m[9], m[10]],
];
const range = (a, b, s) => {
  const o = [];
  for (let v = a; v <= b + 1e-6; v += s) o.push(v);
  return o;
};
const blur = (a, r) =>
  a.map((_, i) => {
    let s = 0,
      w = 0;
    const R = Math.max(0.5, r);
    for (let k = -Math.ceil(2 * R); k <= Math.ceil(2 * R); k++) {
      const j = clamp(i + k, 0, a.length - 1),
        g = Math.exp(-(k * k) / (R * R));
      s += a[j] * g;
      w += g;
    }
    return s / w;
  });
const hold = (a, r) =>
  a.map((_, i) => {
    let b = a[i];
    for (let k = -r; k <= r; k++) {
      const v = a[clamp(i + k, 0, a.length - 1)];
      if (Math.abs(v) > Math.abs(b)) b = v;
    }
    return b;
  });

/* 
                   
                                                                                                      
                                                                                                                                 
                                                                                 
                              
                                                                                  
                                                                                                   
                                                                                                  
     
 */
export function fitSeat(g, o) {
  const base = o.hold || 'rail',
    left = g.side === 'L';
  const l1 = o.upper ?? 0.3,
    l2 = o.fore ?? 0.275,
    L = { ...WRIST, ...(o.limits || {}) };
  //
  let S;
  if (typeof o.path === 'function') {
    const n = o.samples || clamp(Math.round(((o.t1 ?? 1) - (o.t0 ?? 0)) * 20), 8, 48),
      t0 = o.t0 ?? 0,
      t1 = o.t1 ?? 1;
    S = Array.from({ length: n }, (_, i) => {
      const t = lerp(t0, t1, i / (n - 1)),
        v = o.path(t);
      return { t, ...(Array.isArray(v) ? { shoulder: v } : v) };
    });
  } else
    S = (o.path || [o.shoulder]).map((v, i, a) => ({
      t: lerp(o.t0 ?? 0, o.t1 ?? 1, a.length > 1 ? i / (a.length - 1) : 0),
      ...(Array.isArray(v) ? { shoulder: v } : v),
    }));
  const val = (v, t) => (typeof v === 'function' ? v(t) : v);
  S = S.map((s) => ({
    ...s,
    point: s.point || val(o.point, s.t),
    axis: norm(s.axis || val(o.axis, s.t)),
    up: norm(s.up || val(o.up, s.t) || [0, 1, 0]),
    pole: s.pole || (s.elbow ? sub(s.elbow, s.shoulder) : val(o.pole, s.t)) || null,
  }));
  //
  const fwd = g.info.forward,
    up0 = g.info.up,
    X0 = cross(up0, fwd),
    OUT = [X0, up0, fwd];
  const toC = (v) => {
    const q = apT(OUT, v);
    return [left ? -q[0] : q[0], q[1], q[2]];
  };
  const def = g.seat(base, o.roll != null ? { roll: o.roll } : {});
  const placeOf = (G, s, flip, turn) => {
    const a = flip ? mul(s.axis, -1) : s.axis;
    let u = perp(a, s.up);
    if (turn) u = rotv(u, a, turn * D2R);
    const X = left ? mul(a, -1) : a;
    return mul4(m4([X, u, cross(X, u)], s.point), G.inverse);
  };
  const standoff = o.standoff ?? (o.clearance === false ? null : 0.12);
  const arm = (G, s, flip, turn, swivel) => {
    const W4 = placeOf(G, s, flip, turn),
      W = [W4[12], W4[13], W4[14]],
      R = rot3(W4);
    const hand = ap(R, fwd),
      back = ap(R, up0);
    //
    let pole = s.pole || madd(sub(madd(W, hand, -l2), s.shoulder), s.up, 0.15);
    const dir = norm(sub(W, s.shoulder));
    pole = perp(dir, pole);
    if (swivel) pole = rotv(pole, dir, swivel * D2R);
    const k = ik(s.shoulder, W, l1, l2, pole);
    const f = norm(sub(k.W, k.E)),
      w = wristFrom(toC(apT(R, f)));
    //
    const inside = madd(sub(s.shoulder, k.E), f, -dot(sub(s.shoulder, k.E), f));
    let twist = 0;
    if (len(inside) > 1e-4) {
      const i = norm(inside),
        out = left ? cross(i, f) : cross(f, i),
        d = perp(f, back);
      twist = Math.atan2(dot(d, i), dot(d, out)) / D2R;
    }
    const conf = sstep(0.98, 0.85, k.reach);
    return { W4, W: k.W, E: k.E, pole, w, load: wristLoad(w, L), twist, conf, reach: k.reach };
  };
  const cost = (a, s) => {
    let c = 4 * a.load * a.load + 60 * Math.max(0, a.load - 0.66) ** 2;
    c += 0.5 * ((a.w.flex - L.prefer.flex) / 25) ** 2 + 0.5 * ((a.w.dev - L.prefer.dev) / 12) ** 2;
    const tw = Math.abs(a.twist - (o.twist ?? 20));
    c += a.conf * (2 * (Math.max(0, tw - L.twist * 0.8) / 10) ** 2 + 0.3 * (tw / 60) ** 2);
    c += 2000 * Math.max(0, a.reach - 0.97) ** 2;
    if (standoff != null) {
      const hE = dot(sub(a.E, s.point), s.up) + standoff,
        hW = dot(sub(a.W, s.point), s.up) + standoff;
      const e1 = Math.max(0, 0.09 - hE),
        e2 = Math.max(0, 0.05 - hW);
      c += 4000 * e1 * e1 + 20 * e1 + 4000 * e2 * e2 + 20 * e2;
    }
    if (o.extra) c += o.extra(a, s);
    return c;
  };
  const stride = Math.max(1, Math.floor(S.length / 12)),
    few = S.filter((_, i) => i % stride === 0);
  const seats = new Map();
  const seatOf = (tilt, pitch) => {
    const k = tilt + ',' + pitch;
    let G = seats.get(k);
    if (!G) seats.set(k, (G = g.seat(base, { tilt, pitch, roll: def.roll })));
    return G;
  };
  const turns = o.turns || range(-60, 60, 10),
    swivels = o.swivels || range(-40, 40, 10);
  const tilts = o.tilts || [def.tilt - 10, def.tilt, def.tilt + 10, def.tilt + 20].filter((v) => v >= -10 && v <= 40);
  const pitches = o.pitches || [-6, 0, 6].map((v) => v + def.pitch);
  const merit = (c) => {
    const G = seatOf(c.tilt, c.pitch);
    let sum = 0,
      mx = 0,
      peak = 0;
    for (const s of few) {
      const a = arm(G, s, c.flip, c.turn, c.swivel),
        e = cost(a, s);
      sum += e;
      mx = Math.max(mx, e);
      peak = Math.max(peak, a.load);
    }
    let v =
      sum / few.length +
      0.6 * mx +
      0.5 * (c.swivel / 30) ** 2 +
      0.4 * ((c.turn - (o.turn || 0)) / 30) ** 2 +
      0.3 * ((c.tilt - def.tilt) / 15) ** 2 +
      0.3 * ((c.pitch - def.pitch) / 6) ** 2;
    return { ...c, cost: v, peak };
  };
  let best = null;
  const consider = (c) => {
    const r = merit(c);
    if (!best || r.cost < best.cost) best = r;
  };
  for (const flip of o.flip === false ? [false] : [false, true])
    for (const turn of turns)
      for (const swivel of swivels) consider({ flip, turn, swivel, tilt: def.tilt, pitch: def.pitch });
  //
  {
    const b = best;
    for (const tilt of tilts)
      for (const pitch of pitches)
        for (const dt of [-10, 0, 10])
          consider({ ...b, tilt, pitch, turn: clamp(b.turn + dt, Math.min(...turns), Math.max(...turns)) });
  }
  for (const st of [5, 2.5])
    for (let it = 0; it < 3; it++) {
      const b = best;
      for (const [k, lo, hi] of [
        ['turn', Math.min(...turns), Math.max(...turns)],
        ['swivel', Math.min(...swivels), Math.max(...swivels)],
        ['tilt', Math.min(...tilts), Math.max(...tilts)],
        ['pitch', Math.min(...pitches), Math.max(...pitches)],
      ])
        for (const sg of [-1, 1]) {
          const v = clamp(b[k] + sg * st, lo, hi);
          if (v !== b[k]) consider({ ...b, [k]: v });
        }
      if (best === b) break;
    }
  //
  const name = o.name || (o.fit === false ? base : `${base}@${best.tilt}/${best.pitch}`);
  const G =
    o.fit === false
      ? seatOf(best.tilt, best.pitch)
      : g.fit(name, { base, tilt: best.tilt, pitch: best.pitch, roll: def.roll });
  //
  //
  const span = Math.max(1e-3, S[S.length - 1].t - S[0].t),
    per = S.length / span,
    sway = o.sway ?? 25;
  const slip = o.slip ?? (best.peak > 1 ? 60 : 10),
    tol = slip > 10 ? 40 : 10;
  const dT = S.map((s) => {
    let a = arm(G, s, best.flip, best.turn, best.swivel);
    if (a.load <= 0.66 || !slip) return 0;
    let b = 0,
      bc = cost(a, s);
    for (let d = slip > 10 ? 5 : 2; d <= slip; d += slip > 10 ? 5 : 2)
      for (const sg of [1, -1]) {
        const q = arm(G, s, best.flip, best.turn + sg * d, best.swivel),
          c = cost(q, s) + (d / tol) ** 2 * 0.5;
        if (c < bc) {
          bc = c;
          b = sg * d;
        }
      }
    return b;
  });
  const dS = S.map((s, i) => {
    let b = 0,
      bc = cost(arm(G, s, best.flip, best.turn + dT[i], best.swivel), s);
    for (let d = -sway; d <= sway; d += 5) {
      if (!d) continue;
      const c = cost(arm(G, s, best.flip, best.turn + dT[i], best.swivel + d), s) + 0.4 * (d / 25) ** 2;
      if (c < bc) {
        bc = c;
        b = d;
      }
    }
    return b;
  });
  const sm = (a) => (S.length < 3 ? a : blur(hold(a, Math.round(0.12 * per)), 0.1 * per));
  const T = slip > 10 && S.length > 2 ? blur(dT, 0.15 * per) : sm(dT),
    V = sm(dS);
  const frames = S.map((s, i) => {
    const a = arm(G, s, best.flip, best.turn + T[i], best.swivel + V[i]);
    return {
      t: s.t,
      matrix: a.W4,
      wrist: a.W,
      elbow: a.E,
      pole: a.pole,
      bend: { flex: a.w.flex, dev: a.w.dev },
      load: a.load,
      twist: a.twist,
      turn: best.turn + T[i],
      swivel: best.swivel + V[i],
      reach: a.reach,
    };
  });
  const loads = frames.map((f) => f.load).sort((a, b) => a - b);
  const s0 = S[0],
    axis = best.flip ? mul(s0.axis, -1) : s0.axis;
  const at = (t) => {
    if (frames.length === 1 || t <= frames[0].t) return frames[0];
    const x = clamp((t - frames[0].t) / span) * (frames.length - 1),
      i = Math.min(frames.length - 2, Math.floor(x)),
      u = x - i;
    if (u < 1e-3) return frames[i];
    const s = {
      ...S[i],
      shoulder: add(S[i].shoulder, mul(sub(S[i + 1].shoulder, S[i].shoulder), u)),
      point: add(S[i].point, mul(sub(S[i + 1].point, S[i].point), u)),
    };
    const a = arm(G, s, best.flip, best.turn + lerp(T[i], T[i + 1], u), best.swivel + lerp(V[i], V[i + 1], u));
    return {
      t,
      matrix: a.W4,
      wrist: a.W,
      elbow: a.E,
      pole: a.pole,
      bend: { flex: a.w.flex, dev: a.w.dev },
      load: a.load,
      twist: a.twist,
      turn: best.turn + lerp(T[i], T[i + 1], u),
      swivel: best.swivel + lerp(V[i], V[i + 1], u),
      reach: a.reach,
    };
  };
  return {
    hold: name,
    tilt: best.tilt,
    pitch: best.pitch,
    roll: def.roll,
    turn: best.turn,
    swivel: best.swivel,
    flip: best.flip,
    target: { point: s0.point, axis, up: rotv(perp(axis, s0.up), axis, best.turn * D2R) },
    grip: G,
    frames,
    at,
    load: { median: loads[loads.length >> 1], peak: loads[loads.length - 1] },
    //
    elbowDir: norm(frames.reduce((acc, f) => add(acc, apT(rot3(f.matrix), norm(sub(f.wrist, f.elbow)))), [0, 0, 0])),
  };
}
