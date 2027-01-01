export const KNOBS = {
  'set-lod.error': { lo: 1.6, weight: 0.8, saved: { shore: 1.1, chapel: 0.8 } },
  'trees.lod': { lo: 1.4, weight: 1.3, onCut: true, step: 0.5, saved: { meadow: 0.45, chapel: 0.4 } },
};

export function createKnobs(E, eng, tris, table) {
  table = { ...KNOBS, ...(table || {}) };
  const P = E.host.params.values;
  const part = (n) => E.parts.find((p) => (p.name === n || p.slot === n) && !p.standin);
  const bias = {},
    out = [];
  const add = (name, kind, apply, owner) => {
    const K = table[name];
    if (!K || K.off || !K.saved) return;
    const cost = Object.fromEntries(
      Object.entries(K.saved).map(([s, v]) => [
        s,
        [
          [-1, -v],
          [0, 0],
        ],
      ]),
    );
    const qz = (q) => (K.step ? Math.round(q / K.step) * K.step : q);
    out.push({
      name,
      kind,
      own: true,
      weight: K.weight ?? 1,
      min: -1,
      max: 0,
      shots: Object.keys(cost),
      costAt: cost,
      onCut: !!K.onCut,
      apply: (q) => {
        q = Math.min(0, qz(q));
        apply(q === 0 ? 1 : Math.pow(K.lo ?? 1, -q));
      },
      tris: () => tris()?.parts?.[owner] || 0,
    });
  };
  const sl = part('set-lod');
  if (sl && typeof P[sl.prefix + '.error'] === 'number') {
    const k = sl.prefix + '.error',
      v0 = P[k];
    add(
      'set-lod.error',
      'geometry',
      (x) => {
        P[k] = v0 * x;
      },
      'set-lod',
    );
  }
  for (const slot of ['trees']) {
    const p = part(slot);
    if (p)
      add(
        slot + '.lod',
        'geometry',
        (x) => {
          bias[p.slot] = x;
        },
        p.name,
      );
  }
  return {
    list: out,
    bias,
    frame(F) {
      const m = F.main;
      if (!m) return;
      for (const s in bias) {
        const x = bias[s];
        if (x === 1) continue;
        const b = (m.biased ||= {}),
          o = b[s] || m;
        b[s] = { ...o, biased: null, lodScale: o.lodScale * x };
      }
    },
  };
}
