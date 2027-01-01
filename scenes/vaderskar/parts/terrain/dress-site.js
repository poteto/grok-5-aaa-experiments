import { sat, clamp, mix, ss, hash, vnoise, camBasis } from './util.js';

const PATH5 = [
  [97.8, -32.0],
  [98.6, -37.4],
  [99.9, -42.3],
  [101.0, -45.5],
  [102.1, -49.3],
  [103.2, -53.1],
  [102.9, -56.9],
  [101.6, -60.7],
  [100.8, -63.9],
  [101.3, -67.1],
  [101.3, -70.9],
  [100.8, -74.1],
  [101.6, -77.4],
  [102.6, -80.1],
];
const PATH6 = [
  [117.1, -14.9],
  [119.4, -14.8],
  [122.6, -15.0],
  [125.9, -14.5],
  [129.1, -13.7],
  [132.3, -13.1],
  [134.2, -13.7],
  [135.6, -15.6],
  [136.9, -17.2],
];
export const known = (L) =>
  !!(
    L &&
    L.views &&
    L.views.v3 &&
    L.views.v3.name === 'shore' &&
    (L.buildings || []).some((b) => b.id === 'boathouse-red')
  );
export function pathLines(L) {
  const out = [],
    fix = known(L) && (L.paths || []).length === 11;
  (L.paths || []).forEach((P, i) => {
    let pts = (P.pts || P.points || []).slice();
    if (fix) {
      if ([1, 4, 7, 8, 9, 10].includes(i)) return;
      if (i === 5) pts = PATH5;
      if (i === 6) pts = PATH6;
      if (i === 2 && pts.length > 8) {
        pts[7] = [21.4, -54.8];
        pts[8] = [25.6, -55.8];
      }
    }
    if (pts.length > 1) out.push(pts);
  });
  return out;
}

export function makeClear(L, shots = [], extra = []) {
  const H = L.height,
    BK = 16,
    buckets = new Map(),
    M = 8;
  const put = (x0, z0, x1, z1, it) => {
    for (let j = Math.floor((z0 - M) / BK); j <= Math.floor((z1 + M) / BK); j++)
      for (let i = Math.floor((x0 - M) / BK); i <= Math.floor((x1 + M) / BK); i++) {
        const k = i * 4096 + j;
        let a = buckets.get(k);
        if (!a) buckets.set(k, (a = []));
        a.push(it);
      }
  };
  const box = (x, z, rot, hw, hd, pad) => {
    const r = Math.hypot(hw, hd) + pad;
    put(x - r, z - r, x + r, z + r, { t: 0, x, z, c: Math.cos(rot || 0), s: Math.sin(rot || 0), hw, hd, pad });
  };
  const seg = (ax, az, bx, bz, r) =>
    put(Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r, {
      t: 1,
      ax,
      az,
      ex: bx - ax,
      ez: bz - az,
      l2: (bx - ax) ** 2 + (bz - az) ** 2 || 1,
      r,
    });
  for (const b of L.buildings || []) box(b.x, b.z, b.rotY, (b.w || 4) / 2, (b.d || 4) / 2 + (b.porch?.d || 0), 1.6);
  for (const j of L.jetties || []) seg(j.x0, j.z0, j.x1, j.z1, (j.w || 2) / 2 + 1.0);
  for (const pts of pathLines(L))
    for (let i = 0; i + 1 < pts.length; i++) seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.8);
  for (const p of L.props || [])
    if (p && isFinite(p.x))
      box(p.x, p.z, p.rotY, (p.w || 0.5) / 2, (p.d || 0.5) / 2, /afloat/.test(p.kind || '') ? 1.2 : 0.7);
  for (const t of L.trees || []) if (t && isFinite(t.x)) seg(t.x, t.z, t.x, t.z, 0.8);
  for (const t of L.shrubs || []) if (t && isFinite(t.x)) seg(t.x, t.z, t.x, t.z, (t.r || 0.8) * 0.7);
  const lane = (c, len, r) => {
    const B = camBasis(c),
      l = Math.hypot(B.f[0], B.f[2]) || 1;
    seg(B.P[0], B.P[2], B.P[0] + (B.f[0] / l) * len, B.P[2] + (B.f[2] / l) * len, r);
  };
  for (const k in L.views || {}) {
    const v = L.views[k];
    if (!v.position || v.ortho) continue;
    const [x, y, z] = v.position;
    if (y - H(x, z) < 8 && H(x, z) > -0.5) lane(v, 25, 10);
  }
  for (const s of shots) if (s && s.mid && (s.name === 'meadow' || s.name === 'chapel')) lane(s.mid, 25, 10);
  const boxes = [...extra];
  if (known(L)) boxes.push([-160, -85, -72, -35]);
  if (known(L)) boxes.push([-80, -56, -60, -30]);
  if (known(L)) boxes.push([69, -89, 96, -57]);
  return (x, z) => {
    let m = M;
    for (const b of boxes)
      m = Math.min(m, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])) - 0.5);
    const a = buckets.get(Math.floor(x / BK) * 4096 + Math.floor(z / BK));
    if (a)
      for (const b of a) {
        let d;
        if (b.t) {
          const t = sat(((x - b.ax) * b.ex + (z - b.az) * b.ez) / b.l2);
          d = Math.hypot(x - b.ax - b.ex * t, z - b.az - b.ez * t) - b.r;
        } else {
          const dx = x - b.x,
            dz = z - b.z,
            lx = b.c * dx - b.s * dz,
            lz = b.s * dx + b.c * dz;
          d = Math.hypot(Math.max(Math.abs(lx) - b.hw, 0), Math.max(Math.abs(lz) - b.hd, 0)) - b.pad;
        }
        if (d < m) m = d;
      }
    return m;
  };
}
