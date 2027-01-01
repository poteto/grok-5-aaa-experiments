import { makeRng, hashStr, clamp } from '../../core/geo.js';

const LIVING = [0, 1, 2, 3, 4, 5, 6, 7, 8, 14, 0, 6, 2, 15, 9, 13];
const KITCHEN = [12, 12, 0, 1, 8, 14, 11];

const FRONT = [0, 1, 1, 2, 3, 4, 4, 5];
const STORE = [11, 11, -1, -1, 13, -1];

export function compose(env, data) {
  const shared = new Map();
  for (const P of env.panels) {
    const plan = P.obj && P.obj.spec && P.obj.spec.plan;
    if (P.kind === 7 && P.win) {
      const o = P.win,
        d = o.dt || {};
      const R = makeRng(Math.floor((P.seed || 0.5) * 1e6) + 17);
      const room = o.room || 0;
      const layer =
        room === 2
          ? 6 + Math.floor(R() * 3)
          : room === 3
            ? 9 + Math.floor(R() * 3)
            : room === 1 && plan && plan.kind === 'cottage'
              ? Math.floor(R() * 9)
              : R.pick(FRONT);
      const list = room === 3 ? STORE : layer >= 6 && layer < 9 ? KITCHEN : LIVING;
      const has = room === 3 ? true : R() < 0.8;
      const a = has ? R.pick(list) : -1;
      const b = room !== 3 && P.w > 0.85 && R() < 0.45 ? R.pick(list) : -1;
      const dirt = clamp((d.dirt ?? (plan ? plan.age * 0.6 + (plan.kind === 'cottage' ? 0 : 0.3) : 0.4)) + R.jit(0.15));
      env.setPanel(P.id, [layer, a, d.mul || 0, d.mode || 0, 0, dirt, b === a ? -1 : b, d.fr || 0]);
    } else if (P.wall && P.top) {
      let at = shared.get(P.key);
      if (at === undefined) {
        at = data.length / 4;
        const ops = (P.ops || []).filter((o) => o.kind !== 'hole').slice(0, 10);
        const S = 12,
          top = [],
          foot = [];
        for (let i = 0; i < S; i++) {
          const x = (P.w * i) / (S - 1);
          top.push(P.top(x));
          foot.push(P.footAt ? P.footAt(x) : 0);
        }
        data.push(...top, ...foot);
        for (const o of ops) {
          const win = o.kind === 'window';
          const cw = o.casing ?? (o.trim === null ? 0.08 : (o.trim && o.trim.w) || (P.trim && P.trim.w) || 0.1);
          data.push(
            o.x0 - cw,
            o.y0 - (win ? 0.05 : 0),
            o.x1 + cw,
            o.y1 + (o.head ?? cw * 1.15) + (win && o.cap !== false ? 0.03 : 0),
          );
          data.push(o.x0, o.y0, o.x1, o.y1);
        }
        shared.set(P.key, at);
        at = [at, ops.length];
        shared.set(P.key, at);
      }
      const D = P.dt || {};
      const gable = P.topPts && P.topPts.length > 2 ? 1 : 0;
      env.setPanel(P.id, [at[0], at[1], P.eave ?? 0.35, 1, D.k ?? (gable ? 0 : 0.6), D.drop ?? 0, D.gnd ?? 0.2, gable]);
    }
  }
  for (const b of env.objs) {
    const plan = b.spec && b.spec.plan;
    if (plan)
      env.setObj(b.index, [
        (hashStr(plan.id || b.name) % 997) / 997,
        plan.lift || 0,
        plan.age,
        plan.kind === 'cottage' ? 1 : 0,
      ]);
  }
}
