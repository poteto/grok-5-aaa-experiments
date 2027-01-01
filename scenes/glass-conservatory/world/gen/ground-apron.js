import { L, FONT_PTS } from '../layout.js';
import { Mesh, makeRng } from './kit.js';
import { clamp, mix, ss, f3, n3, sf3, prep, shade, FXF, toF } from './ground-util.js';
const PH = toF(FONT_PTS.poolHit[0], FONT_PTS.poolHit[2]);
const SLABS = [
  [-0.58, 0.3, 0.44, 0.79, 0.9, 0.04],
  [0.31, 0.95, 0.44, 0.82, 0.92, 0.085],
  [0.31, 0.85, 0.7, 1.0, 1.04, -0.07],
  [-1.0, -0.59, 0.44, 0.665, 0.715, -0.06],
];
function slab(m, rng, [x0, x1, zb, za, zc, top]) {
  const w = x1 - x0,
    d = Math.max(za, zc) - zb,
    cr = Math.min(0.07, d * 0.3),
    bev = 0.035,
    bot = L.water - 0.1,
    sd = rng() * 40,
    rnd = rng(),
    tone = rng.range(0.94, 1.06),
    tx = rng.range(-0.015, 0.015);
  const O = [],
    seg = (len, f) => {
      const n = Math.max(2, Math.round(len / 0.03));
      for (let i = 0; i < n; i++) O.push(f(i / n));
    };
  const corner = (u, v, a0) => {
    for (let i = 0; i < 6; i++) {
      const a = a0 + (i / 6) * 1.5708,
        c = Math.cos(a),
        s = Math.sin(a);
      O.push([u + c * cr, v + s * cr, c, s]);
    }
  };
  corner(cr, cr, Math.PI);
  seg(w - 2 * cr, (t) => [mix(cr, w - cr, t), 0, 0, -1]);
  corner(w - cr, cr, -1.5708);
  seg(d - 2 * cr, (t) => [w, mix(cr, d - cr, t), 1, 0]);
  corner(w - cr, d - cr, 0);
  seg(w - 2 * cr, (t) => [mix(w - cr, cr, t), d, 0, 1]);
  corner(cr, d - cr, 1.5708);
  seg(d - 2 * cr, (t) => [0, mix(d - cr, cr, t), -1, 0]);
  const R = [],
    H = top - bot;
  for (let k = 0; k < 10; k++) R.push([0, mix(H, bev, k / 10), 1, 0]);
  for (let k = 0; k <= 4; k++) {
    const a = (k / 4) * 1.5708;
    R.push([bev * (1 - Math.cos(a)), bev * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]);
  }
  const ids = [];
  const vert = (u, v, y, nx, ny, nz, edge) => {
    const a = u / w,
      x = x0 + u,
      z = zb + (v / d) * (mix(za, zc, a) - zb);
    const big = f3(x * 2.5, y * 2.5, z * 2.5 + sd, 3),
      mid = n3(x * 12 + sd, y * 12, z * 12),
      up = ss(0.5, 0.9, ny);
    y += tx * (x - x0) - 0.02 * (z - zb) + 0.004 * sf3(x * 5, sd, z * 5, 2) * up;
    const rel = 0.008 * sf3(x * 6 + sd, y * 7, z * 6, 2) * (1 - up);
    const X = x + nx * rel,
      Z = z + nz * rel;
    const yw = y - L.water + (mid - 0.5) * 0.06,
      damp = ss(0.28, 0.0, yw),
      wall = ss(0.7, 0.52, z) * ss(1.1, 0.9, Math.abs(x)),
      joint = ss(0.05, 0, Math.min(u, w - u)) * ss(1.2, 0.9, Math.abs(x));
    const splash = ss(1.5, 0.7, Math.hypot(x - PH.x, z - PH.z)),
      streak = ss(0.5, 0.8, n3((x + z) * 14, y * 1.5 + sd, 3.3)) * (1 - up);
    const moss =
      0.7 *
      clamp(
        Math.max(wall, joint) * ss(0.45, 0.7, mid + 0.3 * (big - 0.5)) +
          0.5 * (1 - ss(0, 0.05, Math.abs(yw - 0.07))) * ss(0.5, 0.65, big),
        0,
        1,
      );
    const k =
      0.46 *
      tone *
      (0.85 + 0.3 * big) *
      (0.94 + 0.12 * mid) *
      (1 - 0.35 * damp) *
      (1 - 0.12 * streak) *
      (1 - 0.2 * Math.max(wall, joint) * (1 - up * 0.5));
    shade(
      m,
      mix(0.27 * k, 0.06, moss * 0.4),
      mix(0.25 * k, 0.085, moss * 0.4),
      mix(0.212 * k, 0.028, moss * 0.4),
      clamp(1 - 0.25 * Math.max(wall, joint) - 0.1 * (1 - up), 0.4, 1),
      0.1 * edge,
      moss,
      mix(0.12 * splash * ss(0.4, 0.7, big), 0.7, 1 - ss(0.02, 0.1, yw)),
      rnd,
    );
    m.wind = [0, edge * 0.5 - joint * 0.3, 0, Math.max(wall, joint) * 0.6];
    return m.v(X, y, Z, nx, ny, nz, X + y * 0.7, Z - y * 0.7);
  };
  for (const [ins, drop, o, upn] of R)
    ids.push(O.map(([u, v, nx, nz]) => vert(u - nx * ins, v - nz * ins, top - drop, nx * o, upn, nz * o, o * upn * 2)));
  const cu = w / 2,
    cw = d / 2;
  for (const t of [0.3, 0.6, 0.85])
    ids.push(O.map(([u, v, nx, nz]) => vert(mix(u - nx * bev, cu, t), mix(v - nz * bev, cw, t), top, 0, 1, 0, 0)));
  const n = O.length;
  for (let j = 0; j < ids.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = ids[j][i],
        b = ids[j][(i + 1) % n],
        c = ids[j + 1][(i + 1) % n],
        e = ids[j + 1][i];
      m.quad(a, e, c, b);
    }
  const mid = vert(cu, cw, top, 0, 1, 0, 0),
    last = ids[ids.length - 1];
  for (let i = 0; i < n; i++) m.tri(last[i], mid, last[(i + 1) % n]);
}
export function buildApron() {
  const m = prep(new Mesh(8000)),
    rng = makeRng(4242);
  for (const s of SLABS) slab(m, rng, s);
  const w = new Mesh(m.n);
  w.add(m, FXF);
  return [{ name: 'ground-apron', mat: 'stone', geometry: w.build() }];
}
