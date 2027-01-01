import { frameOf } from './chart.js';
import { HERO } from './comp.js';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const CHARTS = [
  {
    name: 'fallsW',
    seed: 7,
    az: 142,
    tilt: 24,
    cell: 1,
    cs: 4,
    box: [370, -1330, 800, -780],
    seg: [
      [420, -1110],
      [640, -960],
    ],
    o: [584, 162, -1076],
    u: [-318, 258],
    v: [-280, 280],
    d: [-270, 170],
    vm: 220,
    hand: 1,
    fine: 2,
    sun: 1.15,
    det: 0.55,
  },
  {
    name: 'fallsE',
    seed: 8,
    az: 170,
    tilt: 26,
    cell: 1,
    cs: 4,
    box: [540, -960, 1000, -380],
    seg: [
      [700, -820],
      [710, -520],
    ],
    o: [743, 162, -651],
    u: [-303, 273],
    v: [-286, 242],
    d: [-240, 183],
    vm: 250,
    hand: 1,
    fine: 2,
  },
  {
    name: 'slope',
    slope: 1,
    geo: 0,
    seed: 5,
    az: 90,
    tilt: 90,
    cell: 2,
    cs: 4,
    box: [380, -1700, 1150, -420],
    o: [0, 300, 0],
    u: [380, 1148],
    v: [420, 1700],
    d: [-250, 400],
    dscale: 1.5,
  },
];
const FADE = 30;
const segD = (s, x, z) => {
  const [a, b] = s,
    ex = b[0] - a[0],
    ez = b[1] - a[1],
    t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
};
export function owner(list) {
  const raw = (S, x, z) => {
    const b = S.box,
      f = 50;
    return ss(b[0], b[0] + f, x) * ss(b[2], b[2] - f, x) * ss(b[1], b[1] + f, z) * ss(b[3], b[3] - f, z);
  };
  return (n, x, z) => {
    const S = list[n],
      r = raw(S, x, z);
    if (r <= 0) return 0;
    if (S.slope) return r;
    const d = segD(S.seg, x, z);
    let o = 1e9;
    for (let m = 0; m < list.length; m++)
      if (m !== n && !list[m].slope && raw(list[m], x, z) > 0) o = Math.min(o, segD(list[m].seg, x, z));
    return r * ss(-FADE, FADE, (o - d) / 2);
  };
}
export function layout(api, pre, ctx, seen) {
  const only = ctx?.query?.get?.('rkonly');
  const list = (pre?.charts || CHARTS)
    .filter((c) => !only || only.split(',').includes(c.name))
    .map((c) => {
      const d = CHARTS.find((q) => q.name === c.name) || {};
      return { ...c, ...d, o: c.o, u: c.u, v: c.v, d: c.d, cell: c.cell };
    });
  const own = owner(list);
  list.forEach((S, n) => {
    S.inside = (x, z) => own(n, x, z);
    if (HERO[S.name]) S.hero = HERO[S.name];
    if (S.o && S.u && S.v && S.d) return;
    const b = S.box,
      pts = [];
    let cx = 0,
      cy = 0,
      cz = 0,
      W = 0;
    for (let z = b[1]; z < b[3]; z += 12)
      for (let x = b[0]; x < b[2]; x += 12) {
        if (S.inside(x, z) <= 0.02 || api.zone(x, z) <= 0) continue;
        if (seen && S.band && !seen(x, z)) continue;
        const q = api.cover(x, z),
          w = q.rock + q.scree;
        if (w < 0.35) continue;
        const y = api.H(x, z);
        pts.push([x, y, z]);
        cx += x * w;
        cy += y * w;
        cz += z * w;
        W += w;
      }
    S.o = S.o || [cx / W, cy / W, cz / W];
    const Fr = frameOf(S),
      ax = [Fr.U, Fr.V, Fr.N].map((A) =>
        pts.map((p) => (p[0] - S.o[0]) * A[0] + (p[1] - S.o[1]) * A[1] + (p[2] - S.o[2]) * A[2]).sort((p, q) => p - q),
      );
    const pc = (A, t) => A[Math.min(A.length - 1, Math.floor(A.length * t))];
    const m = S.margin ?? 40;
    S.u = S.u || [pc(ax[0], 0.02) - m, pc(ax[0], 0.98) + m];
    S.v = S.v || [pc(ax[1], 0.03) - m * 1.2, pc(ax[1], 0.97) + m];
    S.d = S.d || [pc(ax[2], 0.01) - 60, pc(ax[2], 0.99) + 60];
    if (S.band) {
      S.edge = 60;
      while (((S.u[1] - S.u[0]) * (S.v[1] - S.v[0])) / (S.cell * S.cell) > 420000) S.cell *= 1.1;
    }
  });
  return list;
}
