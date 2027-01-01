const FOUNTAIN = { thin: 0.2, volHz: 15, ripHz: 30 };
const CLOSE = 3.5;

export function spare(engine) {
  let on = false,
    near = false,
    opts = null,
    was = {};
  const fountain = () => {
    const O = engine.pourSim?.W?.options;
    if (!O || typeof O !== 'object') return;
    if (O !== opts) {
      opts = O;
      was = {};
      for (const k in FOUNTAIN) if (typeof O[k] === 'number') was[k] = O[k];
    }
    for (const k in was) O[k] = on && !near ? FOUNTAIN[k] : was[k];
  };
  engine.renderer.frameHooks.push((cam) => {
    const p = cam?.position,
      a = engine.pourSim?.top;
    if (!p || !a) return;
    const n = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) < CLOSE;
    if (n !== near || (on && engine.pourSim.W?.options !== opts)) {
      near = n;
      fountain();
    }
  });
  return {
    set(v) {
      on = !!v;
      fountain();
    },
  };
}
