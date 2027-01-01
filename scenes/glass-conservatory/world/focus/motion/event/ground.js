export const KERBS = [
  {
    top: 0.0734,
    q: [
      [-4.0614, -17.8723],
      [-3.2998, -17.7658],
      [-3.2807, -17.8808],
      [-4.0422, -17.988],
    ],
  },
  {
    top: 0.0782,
    q: [
      [-3.5108, -17.1967],
      [-3.3927, -17.1817],
      [-3.3022, -17.7519],
      [-3.42, -17.7683],
    ],
  },
  {
    top: 0.0728,
    q: [
      [-4.0398, -18.0019],
      [-3.922, -17.9853],
      [-3.8321, -18.5271],
      [-3.9501, -18.5428],
    ],
  },
  {
    top: 0.0734,
    q: [
      [-3.948, -18.5555],
      [-3.83, -18.5399],
      [-3.7539, -19.0161],
      [-3.8725, -19.0249],
    ],
  },
  {
    top: 0.0714,
    q: [
      [-3.8707, -19.0362],
      [-3.1037, -18.9805],
      [-3.088, -19.0855],
      [-3.8557, -19.1302],
    ],
  },
  {
    top: 0.045,
    q: [
      [-3.2049, -19.1049],
      [-3.0861, -19.0982],
      [-2.988, -19.8231],
      [-3.107, -19.8231],
    ],
  },
  {
    top: 0.0747,
    q: [
      [-1.8852, -17.934],
      [-1.7674, -17.9175],
      [-1.6702, -18.528],
      [-1.7885, -18.5411],
    ],
  },
  {
    top: 0.0719,
    q: [
      [-1.7863, -18.556],
      [-1.668, -18.543],
      [-1.5787, -19.1887],
      [-1.6976, -19.1932],
    ],
  },
  {
    top: 0.0467,
    q: [
      [-1.6956, -19.2082],
      [-1.5767, -19.2039],
      [-1.501, -19.823],
      [-1.62, -19.823],
    ],
  },
];

export function makeGround(toLocal, soil) {
  const K = KERBS.map((k) => {
    const q = k.q.map(([x, z]) => {
      const p = toLocal([x, 0, z]);
      return [p[0], p[2]];
    });
    let A = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i],
        b = q[(i + 1) % 4];
      A += a[0] * b[1] - b[0] * a[1];
    }
    if (A < 0) q.reverse();
    const E = q.map((a, i) => {
      const b = q[(i + 1) % 4],
        ex = b[0] - a[0],
        ez = b[1] - a[1],
        l = Math.hypot(ex, ez);
      return [a[0], a[1], ez / l, -ex / l];
    });
    const cx = q.reduce((s, p) => s + p[0], 0) / 4,
      cz = q.reduce((s, p) => s + p[1], 0) / 4;
    return { E, top: k.top, cx, cz, R: Math.max(...q.map((p) => Math.hypot(p[0] - cx, p[1] - cz))) + 0.02 };
  });
  const sd = (k, x, z) => {
    let d = -1e9,
      e = null;
    for (const E of k.E) {
      const v = (x - E[0]) * E[2] + (z - E[1]) * E[3];
      if (v > d) {
        d = v;
        e = E;
      }
    }
    return [d, e];
  };
  const height = (x, z) => {
    for (const k of K) if (sd(k, x, z)[0] < 0) return k.top;
    return Math.max(0, soil ? soil(x, z) : 0);
  };
  const out = [0, 0, 1, 0];
  const g = (x, y, z, m = 0) => {
    if (y > 0.3) return null;
    let best = -y,
      nx = 0,
      ny = 1,
      nz = 0;
    if (soil) {
      const s = soil(x, z);
      if (s > 0.005) {
        best = s - y;
        const e = 0.02,
          gx = (soil(x + e, z) - soil(x - e, z)) / (2 * e),
          gz = (soil(x, z + e) - soil(x, z - e)) / (2 * e),
          l = Math.hypot(gx, 1, gz);
        nx = -gx / l;
        ny = 1 / l;
        nz = -gz / l;
      }
    }
    for (const k of K) {
      if (y > k.top + m || (x - k.cx) ** 2 + (z - k.cz) ** 2 > k.R * k.R) continue;
      let d = -1e9,
        e = null;
      for (const E of k.E) {
        const v = (x - E[0]) * E[2] + (z - E[1]) * E[3];
        if (v > d) {
          d = v;
          e = E;
        }
      }
      if (d > m) continue;
      const dt = k.top - y,
        ds = -d;
      if (dt < ds) {
        if (dt > best) {
          best = dt;
          nx = 0;
          ny = 1;
          nz = 0;
        }
      } else if (ds > best) {
        best = ds;
        nx = e[2];
        ny = 0;
        nz = e[3];
      }
    }
    if (best <= -m) return null;
    out[0] = best;
    out[1] = nx;
    out[2] = ny;
    out[3] = nz;
    return out;
  };
  g.height = height;
  g.kerb = (x, z) => Math.min(...K.map((k) => sd(k, x, z)[0]));
  return g;
}
