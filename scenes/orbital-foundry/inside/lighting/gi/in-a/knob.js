export function giKnob(name, cost) {
  const c = globalThis.__cfg || {},
    B = globalThis.__budget,
    pin = typeof c.giQ === 'number' ? c.giQ : !B?.add && typeof c.q === 'number' ? c.q : null;
  const k = { q: 0.5 },
    set = (q) => {
      k.q = Math.round(Math.min(1, Math.max(0, pin ?? q)) * 2) / 2;
    };
  B?.add?.({ name, kind: 'gi', cost, weight: 1.5, min: 0, max: 1, atCut: true, steps: 3, apply: set });
  set(k.q);
  return k;
}
