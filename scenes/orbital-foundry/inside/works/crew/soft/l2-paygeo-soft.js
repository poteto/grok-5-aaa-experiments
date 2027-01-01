import * as G from './geo.js';
import { grid } from './l2-paygeo-kit.js';
import { CRADLE, SPRINGS } from './cradle.js';
const { TAU, VS } = G;
function emit(g) {
  const n = g.nv,
    o = {
      positions: new Float32Array(n * 3),
      normals: new Float32Array(n * 3),
      uvs: new Float32Array(n * 2),
      ao: new Float32Array(n),
      edges: new Float32Array(n),
      indices: g.i.slice(0, g.ni),
    };
  for (let i = 0; i < n; i++) {
    const s = i * VS;
    for (let c = 0; c < 3; c++) ((o.positions[i * 3 + c] = g.v[s + c]), (o.normals[i * 3 + c] = g.v[s + 3 + c]));
    ((o.uvs[i * 2] = g.v[s + 6]), (o.uvs[i * 2 + 1] = g.v[s + 7]), (o.ao[i] = g.v[s + 12]));
  }
  return o;
}
function springs(b, per = 24, sides = 10) {
  const C = CRADLE,
    turns = 6,
    n = turns * per,
    R = C.springR,
    r = C.wire,
    L0 = C.springY1 + C.stroke - C.springY0,
    g = new G.Geo(8192),
    sl = (L0 - 2 * r) / (turns * TAU),
    tl = Math.hypot(R, sl);
  let lo = 1e9;
  for (let i = 1; i < b.positions.length; i += 3) lo = Math.min(lo, b.positions[i]);
  if (Math.abs(lo - C.springY0) > 0.01) return null;
  for (const [cx, cz] of SPRINGS) {
    const at = (t, q, rr = r) => {
      const a = t * turns * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        cb = Math.cos(q),
        sb = Math.sin(q),
        nx = ca * cb + ((sa * sl) / tl) * sb,
        ny = (R / tl) * sb,
        nz = sa * cb - ((ca * sl) / tl) * sb;
      return [
        cx + ca * R + nx * rr,
        C.springY0 + r + t * (L0 - 2 * r) + ny * rr,
        cz + sa * R + nz * rr,
        nx,
        ny,
        nz,
        t,
        q * r,
        0.85 + 0.15 * (0.5 + 0.5 * cb),
      ];
    };
    grid(g, sides, n, (i, j) => at(j / n, (i / sides) * TAU));
    for (const t of [0, 1]) {
      const a = t * turns * TAU,
        pts = [];
      for (let i = 0; i < sides; i++) pts.push(at(t, (i / sides) * TAU).slice(0, 3));
      G.poly(g, pts, t ? [-Math.sin(a), 0, Math.cos(a)] : [Math.sin(a), 0, -Math.cos(a)]);
    }
  }
  return emit(g);
}
export { springs };
