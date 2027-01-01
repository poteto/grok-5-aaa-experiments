const linMap = (q, a, b, c) => (q < 0 ? b + (b - a) * q : b + (c - b) * q);

export const KNOBS = {
  textures: {
    lo: 1,
    hi: -0.5,
    weight: 1.5,
    cost: {
      default: [
        [-1, -0.05],
        [0, 0],
        [0.5, 0.1],
        [1, 0.2],
      ],
      close: [
        [-1, -0.08],
        [0, 0],
        [0.5, 0.12],
        [1, 0.25],
      ],
    },
  },
};

export const RANK = { geometry: { least: 1.5 }, texture: { most: 1.2 } };

export const PACE = {};

export const streamOf = (E) => E.services.streamTex || globalThis.STREAMTEX || null;

export function textures(E, K = KNOBS.textures) {
  const st = streamOf(E);
  if (!st) return null;
  const own = st.consumer || globalThis.STREAMTEX?.consumer;
  const split = st.consumers || globalThis.STREAMTEX?.consumers;
  if (
    K.split !== false &&
    Array.isArray(split) &&
    split.length > 1 &&
    split.every((c) => c && typeof c.apply === 'function')
  ) {
    const all = split.map((c, i) => ({ c, own: true, name: c.name || 'textures' + i }));
    return { ...all[0], more: all.slice(1), whole: own };
  }
  if (own && typeof own.apply === 'function') return { c: own, own: true, name: own.name || 'textures' };
  if (typeof st.apply === 'function')
    return {
      c: {
        name: 'textures',
        kind: 'texture',
        cost: st.cost || K.cost,
        weight: st.weight ?? K.weight,
        min: st.min ?? -1,
        max: st.max ?? 1,
        apply: (q) => st.apply(q),
      },
      own: true,
      name: 'textures',
    };
  const cfg = st.cfg;
  if (!cfg || typeof cfg.bias !== 'number') return null;
  const b0 = cfg.bias,
    p0 = cfg.perFrame;
  return {
    own: false,
    name: 'textures',
    c: {
      name: 'textures',
      kind: 'texture',
      weight: K.weight,
      min: -1,
      max: 1,
      cost: K.cost,
      apply(q) {
        cfg.bias = q === 0 ? b0 : b0 + linMap(q, K.lo, 0, K.hi);
        if (typeof p0 === 'number') cfg.perFrame = q === 0 ? p0 : Math.max(4, Math.round(p0 * linMap(q, 0.5, 1, 1.5)));
      },
      release() {
        cfg.bias = b0;
        if (typeof p0 === 'number') cfg.perFrame = p0;
      },
    },
  };
}

export const LIGHT = { crag: 0, pier: 0, cove: 0.6, close: 0 };
const isLight = (k, c) => !!c && typeof c.apply === 'function' && (c.kind === 'gi' || c.name === 'gi' || k === 'gi');
export const lightIs = isLight;

export function light(E, G) {
  const g = E.services?.gil || E.gil || null,
    L = E.services?.budgetConsumers;
  const list = L && typeof L === 'object' ? (L instanceof Map ? [...L] : Object.entries(L)) : [];
  const c = [
    g?.consumer,
    ...list.filter(([k, x]) => isLight(k, x)).map(([, x]) => x),
    ...Object.entries(G?.parts || {})
      .filter(([k, x]) => isLight(k, x))
      .map(([, x]) => x),
  ].find((x) => x && typeof x.apply === 'function');
  if (!c) return null;
  const table = c.plan || c.table || c.home || g?.plan || LIGHT;
  const lo = c.min ?? 0,
    hi = c.max ?? 1,
    fit = (v) => Math.max(lo, Math.min(hi, +v || 0));
  return {
    c,
    g,
    lo,
    hi,
    home(id, name, free) {
      return fit(
        free
          ? (c.free ?? g?.free ?? table.close ?? table.free ?? LIGHT.close)
          : (table[id] ?? table[name] ?? table.default ?? 0),
      );
    },
    get pinned() {
      return typeof g?.pinned === 'number' ? g.pinned : null;
    },
    release() {
      if (g && 'driven' in g) delete g.driven;
    },
  };
}
