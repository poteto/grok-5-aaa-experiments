import { pieces, hash, clamp } from '../../b/woodA-util.js';
import { TANK, DOOR, STAGE } from '../../../../gen/arch-wing-plan.js';
import { views, seen } from '../../../foliage/j7/geo.js';

export const usable = (p, mat) => {
  const g = p.geometry;
  return (
    p.mat === mat &&
    /^props/.test(p.name || '') &&
    !p.material &&
    !p.instances &&
    !p.rig &&
    !p.skin &&
    g &&
    !g.skin &&
    g.index &&
    g.position &&
    g.normal &&
    g.color &&
    g.extra &&
    g.wind
  );
};

const PLANTED = [1, 3, 4, 0, 1, 3, 2, 4, 0, 1, 3, 6, 4, 7];
const CHIPS = [0.2, 0.8, 0.6, 0.4, 0.7, 1.0, 0.5, 0.8];
const EMPTY = [0, 5, 2, 1, 6, 0, 7, 5];
const DAMP = [4, 1, 3, 4, 7];

export function tagPots(g, all) {
  const P = new Float32Array(g.position),
    E = g.extra,
    W = new Float32Array(g.wind);
  const list = [];
  for (const q of pieces(g)) {
    const sx = q.hi[0] - q.lo[0],
      sy = q.hi[1] - q.lo[1],
      sz = q.hi[2] - q.lo[2];
    if (sy < 0.06 || sx < 0.08 || Math.abs(sx - sz) > 0.25 * sx || q.tris.length < 100) continue;
    let wet = 0,
      moss = 0;
    for (const v of q.verts) {
      wet += E[v * 4 + 2];
      moss += E[v * 4 + 1];
    }
    wet /= q.verts.length;
    moss /= q.verts.length;
    list.push({
      q,
      x: (q.lo[0] + q.hi[0]) / 2,
      z: (q.lo[2] + q.hi[2]) / 2,
      y: q.lo[1],
      H: sy,
      R: (sx + sz) / 4,
      wet,
      moss,
    });
  }
  list.sort((a, b) => a.y - b.y || a.z - b.z);
  const V = (all.V ||= views(1));
  for (const p of list)
    p.vis = seen(V, p.x, p.y + p.H / 2, p.z, p.R * 2, -0.08) * (p.x > STAGE.x0 + 0.35 && p.z < STAGE.z1 ? 0.6 : 1);
  const rankd = list.filter((p) => p.wet > 0.08 && p.y > 0.8 && p.R < 0.26).sort((a, b) => b.vis - a.vis);
  rankd.forEach((p, i) => {
    p.rank = i;
  });
  const order = [...rankd, ...list.filter((p) => p.rank === undefined)];
  for (const p of order) {
    const under = all.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.03 && o.y < p.y && p.y - o.y < 0.4);
    p.nested =
      !!under || list.some((o) => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 0.03 && o.y < p.y && p.y - o.y < 0.4);
    const h = hash(p.x * 3.1 + p.y, p.z * 1.7);
    const near = all.filter((o) => Math.hypot(o.x - p.x, o.z - p.z, o.y - p.y) < 0.6);
    const low = p.y < 0.5,
      urn = p.R > 0.26;
    let set = p.moss > 0.2 || (low && !urn && p.wet > 0.2) ? DAMP : p.wet > 0.08 ? PLANTED : EMPTY;
    if (urn) set = p.x > DOOR.cx ? [1, 2] : [4, 7];
    if (p.z > -15) set = [7, 2, 3];
    if (p.x < -3 && p.x > -4.2 && p.y < 0.1 && p.z > -23) set = [1];
    let k = set === PLANTED && p.rank !== undefined ? p.rank % set.length : Math.floor(h * set.length),
      hist = set[k];
    for (let i = 0; i < set.length && near.some((o) => o.hist === hist); i++) hist = set[(k + i + 1) % set.length];
    let fire = Math.floor(hash(p.z, p.x + 9.1) * 8);
    if (hist === 0) fire = [0, 6, 2][fire % 3];
    if (under) fire = (under.fire + (h < 0.6 ? 0 : 3)) % 8;
    else if (hist !== 0)
      for (let i = 0; i < 8 && near.some((o) => Math.abs(o.fire - fire) < 2); i++) fire = (fire + 3) % 8;
    p.hist = hist;
    p.fire = fire;
    all.push(p);
    const H = p.nested ? Math.max(p.H, p.R * 1.8) : p.H,
      y0 = p.q.hi[1] - H;
    const code = 8 + 4 * (hist * 8 + fire),
      seed = 8 + 4 * Math.floor(hash(p.x, p.y * 7 + p.z) * 64),
      hc = (clamp(Math.round(H * 100), 1, 120) * 64 + clamp(Math.round(p.R * 100), 1, 63)) * 4;
    const chips = [],
      face = p.x > -2.5 ? Math.PI * 0.8 : 0.3;
    for (let i = 0; i < 3; i++)
      if (i < 2 && hash(p.x + i, p.z * 3 + p.y) < CHIPS[hist]) {
        const cw = (0.014 + 0.018 * hash(i, p.x * 5)) * clamp(p.R / 0.12, 0.7, 1.6);
        chips.push([
          i === 0 ? face + (hash(p.z, 3) - 0.5) * 1.6 : hash(i * 7, p.z) * 6.283,
          cw,
          cw * (0.45 + 0.4 * hash(i, 9 + p.y)),
        ]);
      }
    const top = p.q.hi[1];
    for (const v of p.q.verts) {
      const dx = P[v * 3] - p.x,
        dz = P[v * 3 + 2] - p.z,
        t = clamp((P[v * 3 + 1] - y0) / H, 0, 1),
        rad = Math.hypot(dx, dz) || 1e-4;
      let ch = 0;
      if (chips.length && top - P[v * 3 + 1] < 0.08) {
        const a = Math.atan2(dz, dx);
        for (const [ca, cw, cd] of chips) {
          let da = (a - ca) % 6.2832;
          if (da > 3.1416) da -= 6.2832;
          if (da < -3.1416) da += 6.2832;
          const e = Math.hypot((da * p.R) / cw, (top - P[v * 3 + 1]) / (cd * 1.5));
          if (e < 1.5) {
            ch = Math.max(ch, clamp(1.5 - e));
            if (e < 1) {
              const cut = cd * Math.sqrt(1 - e * e) * 0.7,
                inward = cut * 0.35 * clamp((rad / p.R - 0.85) * 6);
              P[v * 3 + 1] -= cut;
              P[v * 3] -= (dx / rad) * inward;
              P[v * 3 + 2] -= (dz / rad) * inward;
            }
          }
        }
      }
      W[v * 4] = -(code + t);
      W[v * 4 + 1] = dx;
      W[v * 4 + 2] = -(seed + dz + 1.5);
      W[v * 4 + 3] = hc + ch;
    }
  }
  return { ...g, position: P, wind: W };
}

export function tagMetal(g) {
  const P = g.position,
    E = g.extra,
    W = new Float32Array(g.wind);
  for (const q of pieces(g)) {
    const s = [0, 1, 2].map((i) => q.hi[i] - q.lo[i]),
      c = [0, 1, 2].map((i) => (q.hi[i] + q.lo[i]) / 2);
    const big = Math.max(...s),
      v0 = q.verts[0];
    const vessel = Math.hypot(c[0] - (TANK.x1 + 0.3), c[2] - (TANK.cz + 0.35)) < 0.3 && c[1] < 0.4;
    const wire = E[v0 * 4] > 0.95 || (big > 0.25 && s[1] < 0.1) || q.tris.length < 40;
    const kind = vessel ? 1 : wire ? 2 : 0;
    const m = [0, 0, 0];
    for (const v of q.verts) for (let i = 0; i < 3; i++) m[i] += P[v * 3 + i] / q.verts.length;
    const C = new Float64Array(9);
    for (const v of q.verts) {
      const d = [0, 1, 2].map((i) => P[v * 3 + i] - m[i]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j];
    }
    const mul = (a) => [0, 1, 2].map((i) => C[i * 3] * a[0] + C[i * 3 + 1] * a[1] + C[i * 3 + 2] * a[2]);
    const nz = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((x) => x / l);
    };
    let A = nz([0.3, 0.9, 0.2]);
    for (let i = 0; i < 20; i++) A = nz(mul(A));
    if (A[1] < 0) A = A.map((x) => -x);
    if (vessel) A = [0, 1, 0];
    let B = nz(Math.abs(A[1]) < 0.9 ? [-A[2], 0, A[0]] : [1, 0, 0.1]);
    for (let i = 0; i < 20; i++) {
      let b = mul(B);
      const d = b[0] * A[0] + b[1] * A[1] + b[2] * A[2];
      b = b.map((x, k) => x - d * A[k]);
      if (Math.hypot(...b) < 1e-12) break;
      B = nz(b);
    }
    const pr = (v, a) => P[v * 3] * a[0] + P[v * 3 + 1] * a[1] + P[v * 3 + 2] * a[2];
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (const v of q.verts) {
      const a = pr(v, A),
        b = pr(v, B);
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
    }
    const seed = 8 + 4 * Math.floor(hash(c[0], c[2] + c[1]) * 64);
    for (const v of q.verts) {
      W[v * 4] = -(8 + 4 * kind + clamp((pr(v, A) - a0) / Math.max(a1 - a0, 1e-4)));
      W[v * 4 + 2] = -(seed + clamp((pr(v, B) - b0) / Math.max(b1 - b0, 1e-4)));
    }
  }
  return { ...g, wind: W };
}
