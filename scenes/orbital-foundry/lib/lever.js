import { COST, RES } from './lever_cfg.js';
const G = globalThis;
const STEPS = [-0.25, -0.5, -0.75, -1],
  SIZES = [1, 0.9, 0.8, 0.7, 0.6];
const stepOf = (q) => Math.max(0, Math.min(4, Math.round(-q * 4)));
const L = (G.__lever = { on: G.__cfg?.lever !== false, q: {}, force: {}, res: 1, size: null, switches: 0 });
export const lv = (n) => {
  const v = L.force[n] ?? L.q[n] ?? 0;
  return L.on && v < 0 ? Math.min(1, -v) : 0;
};
const b = G.__budget;
if (b?.add && L.on) {
  const gated = typeof b.setResolutionGate === 'function';
  for (const n in COST) {
    const c = COST[n];
    b.add({
      name: 'lever.' + n,
      kind: 'shading',
      min: -1,
      max: 0,
      weight: c.weight,
      cost: c.cost,
      apply(v) {
        L.q[n] = v;
      },
    });
  }
  const r = {
    name: 'lever.res',
    kind: 'resolution',
    min: -1,
    max: 0,
    onCut: true,
    apply(v) {
      L.q.res = v;
    },
    stats: () => ({ scale: L.res }),
  };
  if (gated)
    Object.assign(r, {
      steps: STEPS,
      scale: (q, s) => {
        const i = stepOf(q);
        return i ? (RES[s] || RES['*'])[i - 1] : 1;
      },
    });
  else
    Object.assign(r, {
      weight: 0,
      cost: [
        [-1, -4],
        [0, 0],
      ],
    });
  b.add(r);
}
let cur = 1;
/*                                                                                                       */
export function lvSync(resize, w, h, debug) {
  const s = debug ? 1 : SIZES[stepOf(-lv('res'))];
  if (s === cur || !w) return;
  cur = L.res = s;
  L.switches++;
  resize(w, h);
}
export function lvSize(ss, w, h) {
  if (cur === 1) {
    L.size = null;
    return ss;
  }
  const k = ss * cur;
  L.size = [Math.round(w * k), Math.round(h * k)];
  return k;
}

export const lvUp = (ss) => (ss < 0.999 ? 1.02 : Math.max(ss, 1));
