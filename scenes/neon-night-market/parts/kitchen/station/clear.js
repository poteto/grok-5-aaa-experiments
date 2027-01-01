import { VF, MATS } from '../../../core/mesh.js';

const FOOD = MATS.indexOf('food'),
  LEAF = MATS.indexOf('leaf'),
  GROUND = MATS.indexOf('ground');
const MAX = 0.6;

const grow = (q, x, y, z) => {
  if (x < q.x0) q.x0 = x;
  if (x > q.x1) q.x1 = x;
  if (y < q.y0) q.y0 = y;
  if (y > q.y1) q.y1 = y;
  if (z < q.z0) q.z0 = z;
  if (z > q.z1) q.z1 = z;
};
const join = (q, p) => {
  grow(q, p.x0, p.y0, p.z0);
  grow(q, p.x1, p.y1, p.z1);
};
const cx = (q) => (q.x0 + q.x1) / 2,
  cz = (q) => (q.z0 + q.z1) / 2,
  wide = (q) => Math.max(q.x1 - q.x0, q.z1 - q.z0);
const meets = (q, f, e) => q.x0 < f.x1 + e && q.x1 > f.x0 - e && q.z0 < f.z1 + e && q.z1 > f.z0 - e;
const over = (q, f, e) => cx(q) > f.x0 - e && cx(q) < f.x1 + e && cz(q) > f.z0 - e && cz(q) < f.z1 + e;

function pieces(m, c, box) {
  const v = m.v,
    I = m.idx,
    par = new Int32Array(m.nv).fill(-1),
    T = [];
  const X0 = c.x0 - 0.3,
    X1 = c.x1 + 0.3,
    Z0 = c.z0 - 0.3,
    Z1 = c.z1 + 0.3,
    Y0 = c.y - 0.03,
    Y1 = box[4] + 0.3;
  const near = (o) => v[o] > X0 && v[o] < X1 && v[o + 1] > Y0 && v[o + 1] < Y1 && v[o + 2] > Z0 && v[o + 2] < Z1;
  const find = (i) => {
    while (par[i] !== i) {
      par[i] = par[par[i]];
      i = par[i];
    }
    return i;
  };
  for (let i = 0; i < m.ni; i += 3) {
    const a = I[i],
      b = I[i + 1],
      d = I[i + 2];
    if (v[a * VF + 11] === GROUND || !(near(a * VF) || near(b * VF) || near(d * VF))) continue;
    if (par[a] < 0) par[a] = a;
    if (par[b] < 0) par[b] = b;
    if (par[d] < 0) par[d] = d;
    const r = find(a);
    par[find(b)] = r;
    par[find(d)] = r;
    T.push(i);
  }
  const of = new Map(),
    L = [];
  for (const i of T) {
    const r = find(I[i]);
    let q = of.get(r);
    if (!q) {
      const mat = v[I[i] * VF + 11];
      of.set(
        r,
        (q = {
          i0: I[i],
          i1: I[i],
          mat,
          fill: mat === FOOD || mat === LEAF,
          x0: 1e9,
          x1: -1e9,
          y0: 1e9,
          y1: -1e9,
          z0: 1e9,
          z1: -1e9,
          area: 0,
          lost: 0,
          cut: 0,
          T: [],
        }),
      );
      L.push(q);
    }
    for (let k = 0; k < 3; k++) {
      const j = I[i + k],
        o = j * VF;
      if (j < q.i0) q.i0 = j;
      if (j > q.i1) q.i1 = j;
      grow(q, v[o], v[o + 1], v[o + 2]);
    }
    const a = I[i] * VF,
      b = I[i + 1] * VF,
      d = I[i + 2] * VF;
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2],
      wx = v[d] - v[a],
      wy = v[d + 1] - v[a + 1],
      wz = v[d + 2] - v[a + 2];
    const A = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) + 1e-12;
    const x = (v[a] + v[b] + v[d]) / 3,
      y = (v[a + 1] + v[b + 1] + v[d + 1]) / 3,
      z = (v[a + 2] + v[b + 2] + v[d + 2]) / 3;
    q.area += A;
    q.T.push(i);
    if (x > box[0] && x < box[3] && y > box[1] && y < box[4] && z > box[2] && z < box[5]) {
      q.lost += A;
      q.cut++;
    }
  }
  for (const q of L) q.edge = q.x0 <= X0 || q.x1 >= X1 || q.z0 <= Z0 || q.z1 >= Z1 || q.y1 >= Y1;
  return L.sort((p, q) => p.i0 - q.i0);
}

function props(L, c) {
  const out = [];
  let cur = null,
    foot = null,
    last = null;
  for (const q of L) {
    const ok = !q.edge && wide(q) <= MAX && q.y0 > c.y - 0.02 && q.y1 < 1.7 && q.y1 > c.y + 0.001;
    if (!ok) {
      cur = foot = last = null;
      continue;
    }
    const next = last && q.i0 - last.i1 < 64;
    last = q;
    if (cur && next) {
      const fits =
        Math.max(cur.x1, q.x1) - Math.min(cur.x0, q.x0) <= MAX &&
        Math.max(cur.z1, q.z1) - Math.min(cur.z0, q.z0) <= MAX;
      const touch = q.y0 < cur.y1 + 0.03 && q.y1 > cur.y0 - 0.03;
      let same = false;
      if (foot) {
        const loose = q.fill && q.y1 < c.y + 0.02 && q.y0 < c.y + 0.015 && !over(q, foot, -0.01);
        const held = q.y0 > c.y + 0.025;
        if (q.fill) same = !loose && over(q, foot, 0.03);
        else if (held) same = over(q, cur, 0.04);
        else
          same =
            (over(q, foot, 0.01) &&
              Math.hypot(cx(q) - cx(foot), cz(q) - cz(foot)) < Math.max(0.05, 0.3 * wide(foot))) ||
            (q.mat === foot.mat && wide(q) < 0.45 && meets(q, foot, 0.01) && Math.min(q.x1 - q.x0, q.z1 - q.z0) < 0.06);
      } else if (cur.y1 > c.y + 0.02)
        same = q.fill
          ? meets(q, cur, 0.01)
          : over(cur, q, 0) &&
            cur.x0 > q.x0 - 0.01 &&
            cur.x1 < q.x1 + 0.01 &&
            cur.z0 > q.z0 - 0.01 &&
            cur.z1 < q.z1 + 0.01;
      if (same && fits && touch) {
        join(cur, q);
        cur.parts.push(q);
        cur.area += q.area;
        cur.lost += q.lost;
        cur.cut += q.cut;
        cur.n += q.T.length;
        if (!q.fill) {
          if (foot) join(foot, q);
          else foot = { ...q };
        }
        continue;
      }
    }
    cur = { ...q, parts: [q], n: q.T.length };
    foot = q.fill ? null : { ...q };
    out.push(cur);
  }
  return out;
}

export function clearCounter(S, c, box, share = 0.1) {
  const m = S.mesh;
  if (!m || !m.v || !m.idx || !(m.ni > 0)) {
    S.carve(...box);
    return [];
  }
  const fate = new Uint8Array(m.ni / 3),
    done = [];
  for (const p of props(pieces(m, c, box), c)) {
    if (!p.cut || p.cut === p.n) continue;
    const deep = Math.min(p.x1 - box[0], box[3] - p.x0, p.z1 - box[2], box[5] - p.z0);
    const k = p.lost / p.area,
      drop = k >= share || deep > 0.08;
    for (const q of p.parts) for (const i of q.T) fate[i / 3] = drop ? 2 : 1;
    done.push({ share: k, removed: drop, parts: p.parts.length, lo: [p.x0, p.y0, p.z0], hi: [p.x1, p.y1, p.z1] });
  }
  const v = m.v,
    I = m.idx;
  let n = 0;
  for (let i = 0; i < m.ni; i += 3) {
    const f = fate[i / 3];
    if (f === 2) continue;
    if (!f) {
      const a = I[i] * VF,
        b = I[i + 1] * VF,
        d = I[i + 2] * VF;
      const x = (v[a] + v[b] + v[d]) / 3,
        y = (v[a + 1] + v[b + 1] + v[d + 1]) / 3,
        z = (v[a + 2] + v[b + 2] + v[d + 2]) / 3;
      if (x > box[0] && x < box[3] && y > box[1] && y < box[4] && z > box[2] && z < box[5] && v[a + 11] !== GROUND)
        continue;
    }
    I[n++] = I[i];
    I[n++] = I[i + 1];
    I[n++] = I[i + 2];
  }
  m.ni = n;
  return done;
}
