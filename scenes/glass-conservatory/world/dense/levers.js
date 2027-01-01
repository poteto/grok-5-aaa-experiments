import { PLAN } from './plan.js';

export function before(engine, r, D) {
  const S = PLAN.still;
  if (!S || D.query.get('still') === '0') return;
  D.stillShots = S.shots;
  D.stillOver = { mb: S.mb || 360, ...(S.over || {}) };
  D.stillOn = true;
  D.still = () => D.stillOn;
  if (D.query.get('q') == null) engine.fineBakeQ ??= S.texQ ?? 1;
}

export function consumers(engine, r, D, ctx) {
  const L = [],
    C = PLAN.cost || {};
  const G = (r.giConsumers || []).find((c) => c.name === 'gi');
  if (G && D.query.get('q') == null) {
    const M = r.engMove?.cones;
    const put = (q) => {
      if (q <= -0.5) G.apply(0);
      else if (M) M.set = null;
      else G.apply(1);
    };
    L.push({
      name: 'gi',
      kind: 'gi',
      cost: C.gi || [
        [-1, -0.1],
        [-0.5, -0.1],
        [-0.49, 0],
        [0, 0],
      ],
      weight: 3,
      min: -1,
      max: 0,
      onCut: true,
      apply: put,
    });
    D.ownsGi = true;
  }
  const s0 = r.scale;
  L.push({
    name: 'resolution',
    kind: 'resolution',
    steps: [-0.33, -0.67, -1],
    cost: C.resolution || [
      [-1, -2.8],
      [-0.67, -1.9],
      [-0.33, -1],
      [0, 0],
    ],
    weight: 1,
    min: -1,
    max: 0,
    onCut: true,
    apply: (q) => ctx.scale(s0 * (q > -0.16 ? 1 : q > -0.5 ? 0.9 : q > -0.83 ? 0.8 : 0.7)),
  });
  return L;
}

export function release(engine, r) {
  const T = engine.fine || r.fine;
  if (T?.held != null && T.apply) {
    T.apply(T.held);
    T.held = null;
  }
}
