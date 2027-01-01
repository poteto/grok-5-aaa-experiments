const off = (v) => v === 0 || v === false || v === '0' || v === 'off';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const enabled = (host) => !off(host && host.S && host.S.opts ? host.S.opts.geo : undefined);

export const COST = {
  wokFood: {
    cost: [
      [-1, -0.33],
      [0, 0],
      [0.5, 0.5],
      [1, 0.6],
    ],
    filmCost: {
      steamers: [
        [-1, -0.23],
        [0, 0],
        [0.5, 0.55],
        [1, 0.83],
      ],
      wok: [
        [-1, -0.02],
        [0, 0],
        [0.5, 0.28],
        [1, 0.44],
      ],
      produce: [
        [-1, -0.13],
        [0, 0],
        [0.5, 0.05],
        [1, 0.19],
      ],
      default: [
        [0, 0],
        [1, 0.05],
      ],
    },
    heldCost: [
      [0, 0.27],
      [0.5, 0.4],
      [1, 0.45],
    ],
    heldFilmCost: {
      steamers: [
        [0, 0.48],
        [0.5, 0.61],
        [1, 0.66],
      ],
      wok: [
        [0, 0.25],
        [0.5, 0.35],
        [1, 0.38],
      ],
      produce: [
        [0, 0.02],
        [0.5, 0.08],
        [1, 0.1],
      ],
      default: [
        [0, 0.03],
        [1, 0.05],
      ],
    },
  },
};

export function control(name, weight, tris) {
  const G = (globalThis.__geoQ ||= { list: [], q: {} });
  G.list ||= [];
  G.q ||= {};
  let e = G.list.find((x) => x.name === name);
  if (!e) {
    const h = { q: 0, form: 0, reach: 0, coarse: 0, held: null, tris: () => 0 };
    e = {
      name,
      kind: 'geometry',
      cost: COST[name].cost,
      filmCost: COST[name].filmCost,
      heldCost: COST[name].heldCost,
      heldFilmCost: COST[name].heldFilmCost,
      weight,
      min: -1,
      max: 1,
      onCut: false,
      apply(q) {
        q = Math.min(1, Math.max(e.min, +q || 0));
        h.q = q;
        h.form = ss(0, 0.25, q);
        h.reach = Math.min(1, Math.max(0, (q - 0.1) / 0.9));
        h.coarse = Math.max(0, -q);
      },
      holdForm(v) {
        h.held = v === null || v === undefined || !isFinite(+v) ? null : Math.min(1, Math.max(0, +v));
      },
      tris() {
        return h.tris();
      },
    };
    if (G.hold && G.hold[name] !== undefined) e.holdForm(G.hold[name]);
    Object.defineProperty(e, 'live', { value: h });
    G.list.push(e);
    const q0 = G.q[name];
    e.apply(q0 !== undefined && q0 !== null ? q0 : 1);
  }
  e.live.tris = tris;
  return e.live;
}
