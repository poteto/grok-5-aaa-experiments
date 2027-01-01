import { SUN_DIR, SHAFTS } from '../plan/light.js';
import { SITES, SIGHTLINES } from '../plan/timeline.js';
import { SHOTS } from '../shots.js';
import * as F from '../gen/plants-field.js';
import { LEAF_F, SPRAY_F } from './kit.js';

const [sx, sy, sz] = SUN_DIR;

export function sunD(o, x, y, z, r) {
  const dx = x - o[0],
    dy = y - o[1],
    dz = z - o[2],
    t = dx * sx + dy * sy + dz * sz;
  if (t < 0) return Math.hypot(dx, dy, dz) - r;
  return Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) - r;
}
const segD = (a, b, x, y, z, r0, r1) => {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    ez = b[2] - a[2],
    l2 = ex * ex + ey * ey + ez * ez || 1;
  const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / l2));
  return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t, z - a[2] - ez * t) - (r0 + (r1 - r0) * t);
};

const EV = [];
for (const s of SITES) {
  if (!s.center || s.t0 == null || s.t1 == null || s.hidden || s.listed === false || s.hero === false) continue;
  const sh = SHOTS.find((q) => q.sites?.includes(s.id)) || SHOTS[s.shot];
  const c = s.center,
    e = s.eye || sh?.p0;
  if (!e) continue;
  const R = (s.radius || 0.8) + 0.5;
  const d = [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
    l = Math.hypot(...d),
    k = (s.frameWidth || 1.4) / 2 / l;
  const views = [[e, c.map((v, i) => e[i] + (d[i] / l) * 14), 14 * k * 1.25 + 0.3]];
  if (sh)
    for (const [p, q] of [
      [sh.p0, sh.q0],
      [sh.p1, sh.q1],
    ]) {
      const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
        m = Math.hypot(...v);
      views.push([p, p.map((x, i) => x + (v[i] / m) * 14), 14 * (18 / (sh.mm || 35)) * 1.25 + 0.3]);
    }
  const segs = (s.also || [])
    .filter((q) => q.a && q.b)
    .map((q) => [q.a, q.b, q.radius + 0.2, (q.radius1 ?? q.radius) + 0.2]);
  for (const q of SIGHTLINES) if (q.shot === s.shot) segs.push([q.from, q.to, q.r + 0.2, q.r + 0.2]);
  for (const q of [s.from, s.to]) if (q) segs.push([c, q, 0.8, 0.8]);
  if (s.kind === 'contact' || s.kind === 'perch') segs.push([c, [c[0], c[1] + 1.6, c[2]], R + 0.3, R + 0.3]);
  const suns = [
    [c, s.kind === 'perch' ? 0.9 : R + 0.3],
    ...SHAFTS.filter((q) => q.site === s.id).map((q) => [q.at, q.r + 0.4]),
  ];
  EV.push({ c, R, views, segs, suns });
}

export function eventD(x, y, z) {
  let d = 9;
  for (const v of EV) {
    d = Math.min(d, Math.hypot(x - v.c[0], y - v.c[1], z - v.c[2]) - v.R);
    for (const [e, far, r] of v.views) d = Math.min(d, segD(e, far, x, y, z, 0.3, r));
    for (const [o, r] of v.suns) d = Math.min(d, sunD(o, x, y, z, r));
    for (const [a, b, r0, r1] of v.segs) d = Math.min(d, segD(a, b, x, y, z, r0, r1));
  }
  return d;
}

export const lightD = (x, y, z) => Math.min(F.shaftD(x, y, z, true), eventD(x, y, z));

export function prune(K) {
  const A = K.L.a,
    B = K.S.a,
    ns = K.sprays,
    gone = new Uint8Array(ns);
  const inside = (i) => {
    const l = A[i + 3];
    return (
      eventD(A[i], A[i + 1], A[i + 2]) < 0 ||
      eventD(A[i] + A[i + 4] * l, A[i + 1] + A[i + 5] * l, A[i + 2] + A[i + 6] * l) < 0
    );
  };
  let w = 0,
    cut = 0;
  for (let k = 0; k < ns; k++) {
    const b = k * SPRAY_F,
      f = B[b + 8],
      n = B[b + 9],
      par = B[b + 10],
      fixed = B[b + 3] <= 0;
    let drop = par >= 0 && par < k && gone[par] === 1;
    if (!drop && !fixed)
      for (let j = 0; j < n; j++)
        if (inside((f + j) * LEAF_F)) {
          drop = true;
          break;
        }
    gone[k] = drop ? 1 : 0;
    B[b + 8] = w;
    let m = 0;
    if (!drop)
      for (let j = 0; j < n; j++) {
        const i = (f + j) * LEAF_F;
        if (fixed && inside(i)) continue;
        if (w !== f + j) A.copyWithin(w * LEAF_F, i, i + LEAF_F);
        w++;
        m++;
      }
    B[b + 9] = m;
    cut += n - m;
  }
  K.L.n = w * LEAF_F;
  return cut;
}
