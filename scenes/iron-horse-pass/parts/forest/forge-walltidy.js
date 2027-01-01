//
const AZ = (60 * Math.PI) / 180;
const FR = { az: 60, ox: -110, oz: 80, nx: Math.cos(AZ), nz: Math.sin(AZ), ux: Math.sin(AZ), uz: -Math.cos(AZ) };
const toU = (x, z) => (x - FR.ox) * FR.ux + (z - FR.oz) * FR.uz;
const toD = (x, z) => (x - FR.ox) * FR.nx + (z - FR.oz) * FR.nz;
const bare = (u, y, d) => u > 30 && (u < 80 ? y > -84 : u < 92 && y > -58) && y < -24 && d > -26 && d < 40;
let H = null,
  SEEN = new WeakSet();
export const seenY = (t) => (SEEN.has(t) ? t.ledge4[0] : t.y);
const make = (f, T, mine, fired) => {
  const tidy = () => {
    let n = 0;
    for (const t of T) {
      if (t.ledge4) {
        [t.y, t.height, t.radius] = t.ledge4;
      } else if (
        !t.skip &&
        !t.hero &&
        !t.ledge4 &&
        t.x > -110 &&
        t.x < -20 &&
        t.z > 20 &&
        t.z < 120 &&
        bare(toU(t.x, t.z), t.y, toD(t.x, t.z))
      )
        continue;
      T[n++] = t;
    }
    T.length = n;
  };
  const again = () => {
    const have = new Set(T);
    for (const [t, o] of mine) {
      Object.assign(t, o);
      if (!have.has(t)) T.push(t);
    }
    tidy();
  };
  return { f, T, mine, fired, tidy, again };
};
export function take(ctx, f) {
  H = null;
  SEEN = new WeakSet();
  if (globalThis.__briskGrown?.trees === f.trees) return f;
  const R = ctx.engine?.ctx || ctx,
    d = Object.getOwnPropertyDescriptor(R, 'forest');
  if (!d?.set) return f;
  ctx.forest = f;
  if (ctx.forest !== f) return ctx.forest;
  const ds = Object.getOwnPropertyDescriptor(f, 'stats'),
    dg = Object.getOwnPropertyDescriptor(f, 'p4grove');
  if (!ds?.set || !dg?.set) return f;
  const h = (H = make(
    f,
    f.trees,
    f.trees.filter((t) => t.ledge4).map((t) => [t, { ...t }]),
    false,
  ));
  let st = f.stats;
  Object.defineProperty(f, 'stats', {
    configurable: true,
    enumerable: true,
    get: () => st,
    set: (v) => {
      st = v;
      h.fired = true;
      for (const t of h.T) if (t.ledge4) SEEN.add(t);
    },
  });
  delete f.p4grove;
  return f;
}
export function settle(ctx, trees) {
  const h = H;
  if (!h || h.T !== trees) return 0;
  const f = h.f,
    run = (fn) => {
      try {
        fn();
      } catch (e) {}
    };
  let st = f.stats,
    gv;
  if (h.fired) run(h.tidy);
  Object.defineProperty(f, 'stats', {
    configurable: true,
    enumerable: true,
    get: () => st,
    set: (v) => {
      st = v;
      run(h.tidy);
    },
  });
  Object.defineProperty(f, 'p4grove', {
    configurable: true,
    enumerable: true,
    get: () => gv,
    set: (v) => {
      gv = v;
      run(h.again);
    },
  });
  return 1;
}
export const __bgHeld = {
  key(ctx) {
    return [1];
  },
  save() {
    if (!H) return null;
    const at = new Map();
    H.T.forEach((t, i) => at.set(t, i));
    return {
      fns: [],
      state: { fired: H.fired, mine: H.mine.map(([t, o]) => (at.has(t) ? [at.get(t), o] : [-1, o, t])) },
    };
  },
  load(v, ctx, E, api, trees) {
    H = null;
    if (!v || !ctx.forest) return;
    H = make(
      ctx.forest,
      trees,
      v.mine.map(([i, o, t]) => [i >= 0 ? trees[i] : t, o]),
      v.fired,
    );
  },
};
