import { dot, sub, norm, smooth, clamp, hash } from './util.js';
const UP = [0, 1, 0];
export const PUFF = {
  kick: 0.8,
  kickT: 0.3,
  settle: 0.15,
  air: 0.3,
  airT: 0.3,
  wake: 0.3,
  wakeT: 0.8,
  growT: 0.7,
  tau: 0.18,
};
export const puffDrop = (k, t) => k * PUFF.kickT * (1 - Math.exp(-t / PUFF.kickT)) + PUFF.settle * t;
export const puffDrift = (P, t) => {
  const k = t - PUFF.airT * (1 - Math.exp(-t / PUFF.airT));
  return [P.ax * k + P.wk * PUFF.wakeT * (1 - Math.exp(-t / PUFF.wakeT)), P.az * k];
};
export const puffGrow = (t) => 1 - Math.exp(-t / PUFF.growT);
export function makePuffs(ctx, W, events) {
  const tr = ctx.train,
    loco = tr.vehicles?.[0] || ctx.physics.desc?.train?.vehicles?.[0] || {};
  const ax = (loco.axles || []).filter((a) => a.driven).map((a) => a.station);
  ax.sort((a, b) => a - b);
  const lead = ax.length ? ax[0] : 5.2,
    mid = ax.length ? ax[0] + 0.4 * (ax[ax.length - 1] - ax[0]) : 7;
  let held = 0;
  for (const e of events) {
    const r = (k) => hash(e.id, 400 + k),
      T = e.truss;
    const sp = W.spanAt(e.s);
    let off = Math.max(lead + 0.5, mid + (r(1) - 0.5) * 2.4);
    const lo = sp ? sp.s0 + 1.0 : W.s1 > W.s0 ? W.s0 + 0.5 : -1e9,
      hi = sp ? sp.s1 - 1.0 : W.s1 > W.s0 ? W.s1 - 0.5 : 1e9;
    let t0 = e.t;
    if (tr.frontS(t0) - off < lo) {
      off = lead + 0.3 + 0.5 * r(1);
      const at = lo + 2.5 * held++;
      while (t0 < e.t + 2.5 && tr.frontS(t0) - off < at) t0 += 0.05;
    }
    const s = Math.min(clamp(tr.frontS(t0) - off, lo, hi), tr.frontS(t0) - lead);
    const f = W.frame(s),
      X = norm([f.f[0], 0, f.f[2]]),
      Z = [-X[2], 0, X[0]];
    const lat = e.l - (Math.sign(e.l) || 1) * 0.5;
    const o = W.at(s, lat, -e.d);
    const out = Math.sign(dot(sub(o, W.at(s, 0, -e.d)), Z)) || 1;
    const v = clamp(tr.state(e.t).speed || 5, -9, 9),
      sc = T ? 1.5 : 1.3;
    const P = {
      t: t0,
      s,
      o,
      X,
      Z,
      sc,
      kick: PUFF.kick * (0.85 + 0.3 * r(2)) * (T ? 1.2 : 1),
      ax: (e.fx / 0.85) * PUFF.air,
      az: (e.fz / 0.85) * PUFF.air,
      wk: v * PUFF.wake * (0.8 + 0.4 * r(3)),
      life: clamp(e.life * (T ? 0.8 : 1.1), 1.6, 2.8),
      r0: [0.8 * sc, 0.25 * sc, 0.5 * sc],
      r1: [(1.7 + 0.6 * r(4)) * sc * (T ? 1.2 : 1), (0.6 + 0.15 * r(5)) * sc, 0.9 * sc],
      w: clamp(1.3 * (e.w0 ?? e.k) - 0.2, 0.25, 1.3) * (T ? 1.0 : 1.8),
      room: Math.max(1, o[1] - W.terr(o[0], o[2])),
    };
    e.puff = P;
  }
  return {
    emit(t, out, fr0) {
      const gain = ctx.param('fx.dust', 1) * ctx.param('fx.puff', 1);
      if (gain <= 0) return;
      for (const e of events) {
        if (t < e.t) break;
        const P = e.puff,
          a = t - P.t;
        if (a < 0 || a > P.life) continue;
        const g = puffGrow(a),
          R = P.r0.map((x, i) => x + (P.r1[i] - x) * g + (i === 1 ? 0.05 : 0.12) * a * P.sc);
        const dm = puffDrift(P, a),
          c = [dm[0], -puffDrop(P.kick, a) - 0.2 * R[1], dm[1]];
        const dil = Math.pow((P.r0[0] * P.r0[1]) / (R[0] * R[1]), 0.35);
        const tau = PUFF.tau * P.w * dil * 1.6 * smooth(0, 0.3, a) * smooth(P.life, P.life * 0.35, a);
        const ext = [R[0] * 1.7, R[1] * 1.8, R[2] * 1.7];
        out.push({
          kind: 6,
          o: P.o,
          x: P.X,
          y: UP,
          z: P.Z,
          seed: e.seed,
          age: a,
          fr0,
          k: gain,
          lo: [c[0] - ext[0], Math.max(c[1] - ext[1], -P.room), c[2] - ext[2]],
          hi: [c[0] + ext[0], Math.min(c[1] + ext[1], 0.9), c[2] + ext[2]],
          A: [...c, a / P.life],
          B: [...R, tau / (1.6 * R[2])],
        });
      }
      if (out.length > 40) out.splice(0, out.length - 40);
    },
  };
}
