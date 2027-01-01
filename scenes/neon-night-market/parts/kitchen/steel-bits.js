import { steelMaps } from './steel-maps.js';

export function steelResidue(G, F, frame, n = 110) {
  let a0 = 9137;
  const R = () => {
      a0 = (Math.imul(a0, 1664525) + 1013904223) >>> 0;
      return a0 / 4294967296;
    },
    rr = (a, b) => a + (b - a) * R();
  const K = 0.115 / (0.21 * 0.21),
    M = steelMaps(F),
    S = M.size;
  const at = (D, x, z, c) => {
    const i = Math.min(S - 1, Math.max(0, (((x / 0.21) * 0.5 + 0.5) * S) | 0)),
      j = Math.min(S - 1, Math.max(0, (((z / 0.21) * 0.5 + 0.5) * S) | 0));
    return D[(j * S + i) * 4 + c] / 255;
  };
  const cols = [
    [0.3, 0.16, 0.05],
    [0.2, 0.1, 0.035],
    [0.38, 0.25, 0.11],
    [0.11, 0.055, 0.025],
    [0.07, 0.11, 0.03],
    [0.32, 0.27, 0.18],
  ];
  const count = Math.min(200, Math.round(n * 0.45));
  let made = 0,
    cx = 0,
    cz = 0,
    left = 0;
  for (let tries = 0; made < count && tries < count * 80; tries++) {
    if (left <= 0) {
      const a = R() * 6.283,
        r = rr(0.11, 0.19);
      cx = Math.cos(a) * r;
      cz = Math.sin(a) * r;
      if (R() > 0.25 + at(M.wear.data, cx, cz, 0) * 1.5 + at(M.wear.data, cx, cz, 1) * 0.4) continue;
      left = 2 + ((R() * 4) | 0);
    }
    const x = cx + (R() + R() - 1) * 0.022,
      z = cz + (R() + R() - 1) * 0.022,
      r = Math.hypot(x, z);
    left--;
    if (r > 0.198) continue;
    made++;
    const ci = R() < 0.92 ? (R() * 4) | 0 : 4 + ((R() * 2) | 0),
      burn = 1 - 0.55 * Math.max(0, (r - 0.13) / 0.07),
      k = rr(0.55, 0.85) * burn,
      col = cols[ci].map((c) => c * k);
    const flake = R() < 0.3,
      L = flake ? rr(0.004, 0.0065) : rr(0.0018, 0.0042),
      Wd = flake ? L * rr(0.3, 0.5) : L * rr(0.55, 0.9),
      Hh = Math.min(0.0011, Wd * rr(0.3, 0.5));
    const a = Math.atan2(z, x) + 1.5708 + rr(-0.7, 0.7),
      ca = Math.cos(a),
      sa = Math.sin(a),
      wet = rr(0.3, 1) * burn,
      seed = R();
    const nrm = (px, pz) => {
      const nx = -2 * K * px,
        nz = -2 * K * pz,
        l = Math.hypot(nx, 1, nz);
      return [nx / l, 1 / l, nz / l];
    };
    const put = (px, pz, h, tx, tz, c, e) => {
      const N = nrm(px, pz);
      let nx = N[0] + tx,
        ny = N[1],
        nz = N[2] + tz;
      const l = Math.hypot(nx, ny, nz);
      return G.vert(
        px + N[0] * h,
        K * (px * px + pz * pz) + N[1] * h,
        pz + N[2] * h,
        frame,
        nx / l,
        ny / l,
        nz / l,
        frame,
        e,
        0,
        0,
        10,
        c,
        1,
        wet,
        seed,
        0,
        1,
      );
    };
    const NS = 7,
      v0 = put(x, z, Hh + 0.0008, 0, 0, col, 0),
      dark = col.map((c) => c * 0.45),
      jag = Array.from({ length: NS }, () => rr(0.7, 1.25));
    for (let ring = 0; ring < 2; ring++)
      for (let q = 0; q < NS; q++) {
        const t = (q / NS) * 6.283,
          s = (ring ? 1 : 0.6) * jag[q],
          u = Math.cos(t) * L * s,
          w = Math.sin(t) * Wd * s,
          dx = ca * u - sa * w,
          dz = sa * u + ca * w,
          dl = Math.hypot(dx, dz) || 1,
          tilt = ring ? 0.9 : 0.4;
        put(
          x + dx,
          z + dz,
          ring ? -0.0004 : Hh * 0.8 + 0.0006,
          (dx / dl) * tilt,
          (dz / dl) * tilt,
          ring ? dark : col.map((c) => c * 0.85),
          ring ? 1 : 0.5,
        );
      }
    for (let q = 0; q < NS; q++) {
      const q1 = (q + 1) % NS,
        i0 = v0 + 1 + q,
        i1 = v0 + 1 + q1;
      G.tri(v0, i1, i0);
      G.quad(i0, i1, i1 + NS, i0 + NS);
    }
  }
}
