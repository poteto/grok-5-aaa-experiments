import { LOBE_RECTS, STRIPS } from '../../focus/creature/kit/plants/pa-atlas.js';
import { pieces } from '../mesh.js';
import { add, sub, mul, mad, dot, cross, norm, len, dist } from './perch-mesh.js';

const STRIP_NAMES = ['tube', 'tube2', 'bud', 'bud2', 'spent', 'calyx', 'stem', 'wood', 'bract'];
function classify(u, v) {
  const x = u * 2048,
    y = v * 2048;
  if (y < 960) return { k: 'leaf' };
  if (y < 1408) {
    const i = Math.min(9, Math.floor(x / 204));
    return { k: 'lobe', i, T: LOBE_RECTS[i] };
  }
  if (x < 1728) {
    const i = Math.floor(x / 192);
    return { k: STRIP_NAMES[i], T: STRIPS[STRIP_NAMES[i]] };
  }
  const k = x < 1888 ? (y < 1728 ? 'anther' : 'capsule') : y < 1728 ? 'throat' : 'hair';
  return { k, T: STRIPS[k] };
}

export function index(plant) {
  const g = plant.geometry,
    { id, n } = pieces(g),
    lo = new Int32Array(n).fill(1e9),
    hi = new Int32Array(n).fill(-1),
    tris = Array.from({ length: n }, () => []);
  for (let t = 0; t < g.index.length; t += 3) {
    const p = id[g.index[t]];
    tris[p].push(t);
    for (let j = 0; j < 3; j++) {
      const v = g.index[t + j];
      if (v < lo[p]) lo[p] = v;
      if (v > hi[p]) hi[p] = v;
    }
  }
  const list = [];
  for (let p = 0; p < n; p++)
    list.push({ v0: lo[p], n: hi[p] - lo[p] + 1, tris: tris[p], ...classify(g.uv[lo[p] * 2], g.uv[lo[p] * 2 + 1]) });
  list.sort((a, b) => a.v0 - b.v0);
  return list;
}

export function readHead(plant, all, head) {
  const g = plant.geometry,
    S = plant.skin,
    own = new Set(head.bones);
  const pos = (v) => [g.position[v * 3], g.position[v * 3 + 1], g.position[v * 3 + 2]];
  const att = (v) => ({
    col: [g.color[v * 4], g.color[v * 4 + 1], g.color[v * 4 + 2]],
    ao: g.color[v * 4 + 3],
    rough: g.extra[v * 4],
    tr: g.extra[v * 4 + 1],
    kind: g.extra[v * 4 + 2],
    sheen: g.extra[v * 4 + 3],
    ba: S[v * 4],
    bb: S[v * 4 + 1],
    w: S[v * 4 + 2],
    soft: S[v * 4 + 3],
  });
  const tubeOf = (pc) => {
    let W = 0;
    for (let i = 3; i < Math.min(pc.n, 14); i++)
      if (Math.abs(g.uv[(pc.v0 + i) * 2] - g.uv[pc.v0 * 2]) < 1e-6) {
        W = i;
        break;
      }
    if (!W) return null;
    const rows = Math.floor(pc.n / W),
      rings = [];
    for (let i = 0; i < rows; i++) {
      const v = pc.v0 + i * W;
      let c = [0, 0, 0];
      for (let k = 0; k < W - 1; k++) c = add(c, pos(v + k));
      c = mul(c, 1 / (W - 1));
      let r = 0;
      for (let k = 0; k < W - 1; k++) r += dist(pos(v + k), c) / (W - 1);
      rings.push({ p: c, r, t: 1 - (g.uv[v * 2 + 1] - pc.T.v0) / pc.T.dv, ...att(v) });
    }
    let L = 0;
    rings[0].s = 0;
    for (let i = 1; i < rows; i++) rings[i].s = L += dist(rings[i].p, rings[i - 1].p);
    for (const r of rings) r.s /= L || 1;
    return { rings, T: pc.T, pc, L };
  };
  const lobeOf = (pc) => {
    const C = pc.n === 40 ? 5 : pc.n === 12 ? 3 : 0;
    if (!C) return null;
    const R = pc.n / C,
      rows = [];
    for (let i = 0; i < R; i++) {
      const v = pc.v0 + i * C,
        m = v + (C >> 1),
        a = pos(v),
        b = pos(v + C - 1),
        c = pos(m);
      rows.push({ c, a, b, t: 1 - (g.uv[m * 2 + 1] - pc.T.v0) / pc.T.dv, ...att(m), ea: att(v), eb: att(v + C - 1) });
    }
    let L = 0;
    for (let i = 1; i < R; i++) L += dist(rows[i].c, rows[i - 1].c);
    let W = 0;
    for (const r of rows) W = Math.max(W, dist(r.a, r.b) / 2);
    return { rows, L, W, tile: pc.i, T: pc.T, pc };
  };
  const mine = all.filter((pc) => own.has(S[pc.v0 * 4 + 2] >= 0.5 ? S[pc.v0 * 4] : S[pc.v0 * 4 + 1]));
  const florets = [],
    buds = [],
    keep = [],
    stalks = [];
  for (let i = 0; i < mine.length; i++) {
    const pc = mine[i];
    if (pc.k === 'tube' || pc.k === 'tube2' || pc.k === 'spent') {
      const tube = tubeOf(pc);
      if (!tube) {
        keep.push(pc);
        continue;
      }
      const F = { tube, lobes: [], style: [], sepals: [], spent: pc.k === 'spent', pcs: [pc] };
      let j = i + 1;
      for (; j < mine.length; j++) {
        const q = mine[j];
        if (q.k === 'throat') {
          let c = [0, 0, 0];
          for (let k = 0; k < q.n - 1; k++) c = add(c, pos(q.v0 + k));
          c = mul(c, 1 / (q.n - 1));
          const tip = pos(q.v0 + q.n - 1),
            e0 = sub(pos(q.v0), c),
            e1 = sub(pos(q.v0 + Math.floor((q.n - 1) / 4)), c);
          let ax = norm(cross(e0, e1));
          if (dot(ax, sub(c, tip)) < 0) ax = mul(ax, -1);
          F.throat = { p: c, ax, r: len(e0), x: norm(e0), rim: att(q.v0), deep: att(q.v0 + q.n - 1) };
        } else if (q.k === 'lobe') {
          const l = lobeOf(q);
          if (!l) {
            keep.push(q);
            continue;
          }
          F.lobes.push(l);
        } else if (q.k === 'hair' || q.k === 'anther') {
          const t = tubeOf(q);
          if (t) F.style.push({ ...t, k: q.k });
        } else if (q.k === 'bract' && q.n === 4)
          F.sepals.push({
            a: mul(add(pos(q.v0), pos(q.v0 + 1)), 0.5),
            b: mul(add(pos(q.v0 + 2), pos(q.v0 + 3)), 0.5),
            ...att(q.v0),
          });
        else break;
        F.pcs.push(q);
      }
      i = j - 1;
      if (F.lobes.length < 3) {
        keep.push(...F.pcs);
        continue;
      }
      const top = tube.rings[tube.rings.length - 1].p;
      if (F.throat) {
        F.ax = F.throat.ax;
        F.mouth = mad(F.throat.p, F.ax, -0.0004);
      } else {
        F.mouth = top;
        F.ax = norm(sub(top, tube.rings[tube.rings.length - 2].p));
      }
      F.L = F.lobes.reduce((s, l) => s + l.L, 0) / F.lobes.length;
      florets.push(F);
      continue;
    }
    if (pc.k === 'bud' || pc.k === 'bud2') {
      const tube = tubeOf(pc);
      if (!tube) {
        keep.push(pc);
        continue;
      }
      const B = { tube, sepals: [], pcs: [pc] };
      let j = i + 1;
      for (; j < mine.length && mine[j].k === 'bract' && mine[j].n === 4; j++) {
        const q = mine[j];
        B.sepals.push({
          a: mul(add(pos(q.v0), pos(q.v0 + 1)), 0.5),
          b: mul(add(pos(q.v0 + 2), pos(q.v0 + 3)), 0.5),
          ...att(q.v0),
        });
        B.pcs.push(q);
      }
      i = j - 1;
      buds.push(B);
      continue;
    }
    if (pc.k === 'calyx') {
      const t = tubeOf(pc);
      if (t) {
        stalks.push(t);
        continue;
      }
    }
    keep.push(pc);
  }
  return { florets, buds, keep, stalks };
}
