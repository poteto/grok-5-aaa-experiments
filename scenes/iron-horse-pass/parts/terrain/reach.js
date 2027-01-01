//
//
import * as L from '../../world/layout0.js';
import * as site from '../../world/geo/site0.js';
import { riv, across, warpZ, TB } from './form.js';
import { tileAt, ss } from './range/grid.js';
import { clamp, rand, mix } from './range/rutil.js';

const Q = L.trackAt((site.TRUSS.s0 + site.TRUSS.s1) / 2, 0),
  QL = L.trackAt((site.TRUSS.s0 + site.TRUSS.s1) / 2, 1);
const spanZ = Q[2]; //
const latAt = (x, z) => (x - Q[0]) * (QL[0] - Q[0]) + (z - Q[2]) * (QL[2] - Q[2]);
const nb = (a, b, m) => tileAt(TB, a / m + 61, b / m + 410);

//
const thalweg = (u) => 0.42 * Math.sin(u / 11 + 0.8 * Math.sin(u / 23 + 1)) + 0.15 * nb(200, u * 3, 1);

//
function bedDelta(u, q, dx) {
  const t = thalweg(u),
    a = (q - t) / 0.45;
  //
  let d = 0.6 * Math.exp(-a * a) - 0.3;
  d += 0.3 * nb(q * 12, u * 1.2, 0.6) + 0.25 * nb(u, 300 + q, 0.25);
  d += 0.12 * nb(dx * 2, u, 0.4);
  //
  const r = (u + 3 * q * q + 2.2 * q) / 7.3 + 0.5 * nb(500, u, 0.8);
  const fr = r - Math.floor(r),
    gate = ss(-0.6, 0.6, nb(Math.floor(r) * 97, q * 40, 1));
  const even = 0.35 * gate * ss(0.2, 0.8, fr) * (1 - ss(0.85, 1, fr));
  //
  const lobe = nb(900 + q * 5 + 0.8 * nb(u, 700, 1.5), u * 0.35, 0.35),
    hole = nb(1300 + q * 4, u * 0.5, 0.6);
  const irr = 0.55 * ss(0.5, 1.4, lobe) - 0.2 * ss(0.3, 1.5, -hole);
  d -= mix(even, irr, ss(-14, -24, u));
  return d * (1 - ss(0.65, 0.95, Math.abs(q)));
}

export function shapeBed(H, n, half, cell) {
  const X = (i) => -half + (i + 0.5) * cell;
  const u0 = -112,
    u1 = 32;
  for (let j = Math.floor((spanZ + u0 + half) / cell); X(j) < spanZ + u1; j++) {
    const z = X(j),
      u = z - spanZ,
      w = ss(u0, -95, u) * (1 - ss(25, u1, u));
    if (w <= 0) continue;
    const rx = riv(z, 0),
      hw = riv(z, 2),
      wx = hw / across(z, 1);
    for (let i = Math.floor((rx - wx + half) / cell); X(i) < rx + wx; i++) {
      const x = X(i),
        dx = across(z, x - rx),
        k = j * n + i,
        ry = riv(warpZ(z, dx), 1),
        dep = ry - H[k];
      if (dep <= 0.15) continue;
      let d = bedDelta(u, dx / hw, dx) * w * ss(0.15, 0.6, dep);
      //
      const c = Math.abs(latAt(x, z)),
        lim = 0.3 + 1.5 * ss(7.5, 11, c);
      d = clamp(d, -lim, lim);
      //
      if (d < 0) {
        const room = Math.max(0, dep - 0.3) + 1e-3;
        d = -room * Math.tanh(-d / room);
      }
      H[k] -= d;
    }
  }
}

//
//
export function reachBoulders(old) {
  const R = rand(6607),
    out = [];
  const taken = old.map((b) => {
    const z = b.pos[2];
    return [z, across(z, b.pos[0] - riv(z, 0)), b.r];
  });
  const tryPut = (u, q, r, up, gap) => {
    const z = spanZ + u,
      hw = riv(z, 2),
      o = clamp(q, -0.92, 0.92) * hw,
      x = riv(z, 0) + o / across(z, 1);
    if (Math.abs(latAt(x, z)) < 8 + r * 1.5) return false;
    if (taken.some(([tz, to, tr]) => Math.hypot(tz - z, to - o) < tr + r + gap)) return false;
    taken.push([z, o, r]);
    out.push([z, o, r, up]);
    return true;
  };
  let u = -100;
  const st = [];
  while (u < -34) {
    st.push(u);
    if (R() < 0.5) st.push(u + 4);
    u += 6 + 22 * R() * R() + 3;
  }
  st.push(-30 + 3 * R(), -17 + 2 * R(), 15 + 2 * R(), 24);
  for (u of st) {
    const side = -Math.sign(thalweg(u)) || 1,
      s = R() < 0.3 ? -side : side,
      q0 = s * (0.15 + 0.45 * R()),
      r0 = 1.2 + 0.9 * R();
    const top = -0.15 - 0.2 * R();
    if (tryPut(u, q0, r0, top, 2) && R() < 0.6)
      tryPut(u + r0 + 2 + 2 * R(), q0 + (R() - 0.5) * 0.5, 0.9 + 0.4 * R(), top - 0.15, 0.5);
  }
  for (const [u, q, r] of [
    [-62, 0.2, 1.8],
    [-52, -0.35, 1.5],
    [-47, 0.4, 1.4],
    [-37, -0.1, 1.9],
    [-33, 0.35, 1.3],
    [-25, -0.4, 1.7],
    [-21, 0.15, 1.5],
  ])
    tryPut(u, q, r, -0.12, 0.8);
  return out;
}
