import { H, STRIDE } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';
import { hash, noise, Rng, clamp, sat, sstep, mix } from '../corals/util.js';

export const XW = 16;

export const PLAN = { form: 6, habit: 7, wear: 8, fuse: 9, crown: 10, scale: 11, a: 12, b: 13, c: 14, d: 15 };

export function readPlan(X, c) {
  const o = c * XW;
  return {
    H: X[o],
    c: [X[o + 1], X[o + 2], X[o + 3]],
    rad: X[o + 4],
    foot: X[o + 5],
    form: X[o + 6],
    habit: X[o + 7],
    wear: X[o + 8],
    fuse: X[o + 9],
    crown: X[o + 10],
    scale: X[o + 11],
    a: X[o + 12],
    b: X[o + 13],
    c2: X[o + 14],
    d: X[o + 15],
  };
}

export const COMMUNITY = { stand: 2.6, wear: 1.0, scale: 0.0 };

const LOSS = {
  branch: [0.27, 0.8],
  hispid: [0.2, 0.7],
  corymb: [0.1, 0.6],
  bush: [0.1, 0.59],
  column: [0.12, 0.8],
  massive: [0.11, 0.92],
  crust: [0.15, 0.85],
  table: [0.04, 0.71],
  shelf: [0.1, 0.7],
  whorl: [0.1, 0.7],
};

const g_ = (D, i, k) => D[i * STRIDE + H[k]];

export function stands(D, n) {
  const id = new Int32Array(n),
    groups = new Map();
  for (let i = 0; i < n; i++) {
    const cl = g_(D, i, 'clone'),
      key = cl ? cl * 16 + g_(D, i, 'sp') : -1 - i;
    let l = groups.get(key);
    if (!l) groups.set(key, (l = []));
    l.push(i);
  }
  const list = [];
  for (const [key, l] of groups) {
    const order = l.slice().sort((a, b) => g_(D, b, 'R') - g_(D, a, 'R') || a - b),
      seeds = [];
    const reach = COMMUNITY.stand * (0.7 + 0.6 * ((hash(key, 3, 77) & 255) / 255));
    for (const i of order) {
      let best = -1,
        bd = reach * reach;
      for (let q = 0; q < seeds.length; q++) {
        const j = seeds[q],
          d =
            (g_(D, i, 'x') - g_(D, j, 'x')) ** 2 +
            (g_(D, i, 'y') - g_(D, j, 'y')) ** 2 +
            (g_(D, i, 'z') - g_(D, j, 'z')) ** 2;
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      if (best < 0) {
        seeds.push(i);
        best = seeds.length - 1;
        list.push({ seed: i, m: [], key: hash(g_(D, i, 'seed'), 911, 7) });
      }
      const sid = list.length - seeds.length + best;
      id[i] = sid;
      list[sid].m.push(i);
    }
  }
  for (const S of list) {
    let x = 0,
      y = 0,
      z = 0,
      w = 0;
    for (const i of S.m) {
      const a = g_(D, i, 'R') ** 2 + 0.01;
      x += g_(D, i, 'x') * a;
      y += g_(D, i, 'y') * a;
      z += g_(D, i, 'z') * a;
      w += a;
    }
    S.c = [x / w, y / w, z / w];
    S.area = w;
    S.sp = g_(D, S.seed, 'sp');
    S.r = 0.3;
    for (const i of S.m)
      S.r = Math.max(
        S.r,
        Math.hypot(g_(D, i, 'x') - S.c[0], g_(D, i, 'y') - S.c[1], g_(D, i, 'z') - S.c[2]) + g_(D, i, 'R'),
      );
  }
  return { id, list };
}

function grid(D, n, cell) {
  const m = new Map(),
    k = (a, b) => (a + 1024) * 4096 + b + 1024;
  for (let i = 0; i < n; i++) {
    const q = k(Math.floor(g_(D, i, 'x') / cell), Math.floor(g_(D, i, 'z') / cell));
    let l = m.get(q);
    if (!l) m.set(q, (l = []));
    l.push(i);
  }
  return (x, z, fn) => {
    const a = Math.floor(x / cell),
      b = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const l = m.get(k(a + i, b + j));
        if (l) for (const e of l) fn(e);
      }
  };
}

export function spread(list, count, weight, salt) {
  const pick = new Int32Array(list.length).fill(-1),
    order = list.map((_, i) => i).sort((a, b) => list[b].area - list[a].area || a - b);
  const cell = 4,
    m = new Map(),
    k = (a, b) => (a + 1024) * 4096 + b + 1024;
  const used = new Float64Array(count);
  for (const i of order) {
    const S = list[i],
      rng = new Rng(S.key ^ salt),
      pen = new Float64Array(count),
      a = Math.floor(S.c[0] / cell),
      b = Math.floor(S.c[2] / cell);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (const j of m.get(k(a + u, b + v)) || []) {
          const T = list[j],
            d = Math.hypot(S.c[0] - T.c[0], S.c[1] - T.c[1], S.c[2] - T.c[2]);
          pen[pick[j]] += (1 - sstep(0.5, S.r + T.r + 1.5, d)) * Math.min(2, 0.5 + T.area);
        }
    let tot = 0;
    const w = [];
    for (let c = 0; c < count; c++) {
      const x = weight(c, S) / (1 + 3 * pen[c]);
      w.push(x);
      tot += x;
    }
    let r = rng.next() * tot,
      c = 0;
    while (c < count - 1 && (r -= w[c]) > 0) c++;
    pick[i] = c;
    used[c] += S.area;
    const q = k(a, b);
    let l = m.get(q);
    if (!l) m.set(q, (l = []));
    l.push(i);
  }
  return pick;
}

export function plan(D, n, X, ctx, terrain) {
  const { id, list } = stands(D, n);
  const NH = 8,
    habit = spread(list, NH, () => 1, 0x51ab);
  const near = grid(D, n, 1.5);
  for (let i = 0; i < n; i++) {
    const x = i * XW,
      S = list[id[i]],
      F = SPECIES[g_(D, i, 'sp')],
      rng = new Rng(g_(D, i, 'seed') + 6007);
    const px = g_(D, i, 'x'),
      py = g_(D, i, 'y'),
      pz = g_(D, i, 'z'),
      R = g_(D, i, 'R');
    let same = 0,
      other = 0,
      cw = 0,
      ch = 0;
    near(px, pz, (j) => {
      const d = Math.hypot(g_(D, j, 'x') - px, g_(D, j, 'y') - py, g_(D, j, 'z') - pz),
        lim = (R + g_(D, j, 'R')) * 1.25 + 0.1;
      if (d > lim) return;
      const w = 1 - d / lim;
      if (id[j] === id[i]) {
        if (j !== i) same += w;
        const hj = X[j * XW];
        if (hj > 0) {
          cw += w;
          ch += w * (g_(D, j, 'y') + hj * g_(D, j, 'ay'));
        }
      } else other += w;
    });
    X[x + PLAN.form] = -1;
    X[x + PLAN.habit] = (habit[id[i]] + 0.15 + (0.7 * ((S.key >>> 8) & 255)) / 255) / NH;
    const [loss, share] = LOSS[F.form] || [0.1, 0.7];
    const field = 0.6 + 0.8 * sat(0.5 + 1.3 * noise(px * 0.3 + 7, py * 0.3, pz * 0.3));
    const age = mix(0.6, 1.4, sat(g_(D, i, 'life')));
    const hurt = rng.next() < share;
    const amt = hurt ? ((loss * -Math.log(1 - rng.next() * 0.98)) / share) * field * age : 0;
    X[x + PLAN.wear] = sat(
      mix(sat(0.5 + 1.4 * noise(px * 0.35 + 7, py * 0.35, pz * 0.35)), sat(amt * 3.2), 0.4) * COMMUNITY.wear,
    );
    X[x + PLAN.fuse] = g_(D, i, 'clone') ? (S.m.length > 1 ? 1 : 0.6) : 0;
    X[x + PLAN.crown] = cw > 0 && S.m.length > 2 ? ch / cw : 0;
    const edge = S.m.length > 2 ? sat(Math.hypot(px - S.c[0], py - S.c[1], pz - S.c[2]) / S.r) : 0.5;
    X[x + PLAN.scale] = 1 + COMMUNITY.scale * (0.5 - edge);
    X[x + PLAN.a] = id[i] + 1;
    X[x + PLAN.b] = edge;
    X[x + PLAN.c] = other / (same + other + 1e-3);
  }
  return { id, list };
}
