const CELL = 0.2,
  HOLD = 0.22,
  FADE = 0.4,
  REACH = HOLD + FADE;
const key = (i, j, k) => ((i + 2048) * 4096 + (j + 2048)) * 4096 + (k + 2048);
const fitting = (m) => (m >= 4 && m <= 7) || (m >= 11 && m <= 14);

export class Fittings {
  constructor() {
    this.cells = new Map();
    this.top = 56;
  }
  add(x, y, z) {
    if (y > this.top || y < -3) return;
    const k = key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));
    let c = this.cells.get(k);
    if (!c) {
      this.cells.set(k, [x, y, z, x, y, z]);
      return;
    }
    if (x < c[0]) c[0] = x;
    else if (x > c[3]) c[3] = x;
    if (y < c[1]) c[1] = y;
    else if (y > c[4]) c[4] = y;
    if (z < c[2]) c[2] = z;
    else if (z > c[5]) c[5] = z;
  }
  mesh(f, b, idx, n, M = null) {
    const P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let t = 0; t < n; t += 3) {
      if (!fitting(b[idx[t] * 32 + 24] & 31)) continue;
      for (let k = 0; k < 3; k++) {
        const o = idx[t + k] * 8,
          x = f[o],
          y = f[o + 1],
          z = f[o + 2];
        if (M) {
          P[k * 3] = M[0] * x + M[1] * y + M[2] * z + M[3];
          P[k * 3 + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
          P[k * 3 + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
        } else {
          P[k * 3] = x;
          P[k * 3 + 1] = y;
          P[k * 3 + 2] = z;
        }
      }
      if (P[1] > this.top + 2) continue;
      const ux = P[3] - P[0],
        uy = P[4] - P[1],
        uz = P[5] - P[2],
        vx = P[6] - P[0],
        vy = P[7] - P[1],
        vz = P[8] - P[2];
      const l = Math.sqrt(
        Math.max(
          ux * ux + uy * uy + uz * uz,
          vx * vx + vy * vy + vz * vz,
          (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2,
        ),
      );
      const s = Math.min(80, Math.max(1, Math.ceil(l / (CELL * 0.75))));
      if (s === 1) {
        this.add(P[0], P[1], P[2]);
        continue;
      }
      for (let i = 0; i <= s; i++)
        for (let j = 0; j <= s - i; j++) {
          const u = i / s,
            v = j / s;
          this.add(P[0] + ux * u + vx * v, P[1] + uy * u + vy * v, P[2] + uz * u + vz * v);
        }
    }
  }
  near(box) {
    if (!this.list) {
      this.list = [...this.cells.values()];
      this.cells = null;
    }
    const out = [];
    for (const c of this.list)
      if (
        c[0] < box[3] + REACH &&
        c[3] > box[0] - REACH &&
        c[1] < box[4] + REACH &&
        c[4] > box[1] - REACH &&
        c[2] < box[5] + REACH &&
        c[5] > box[2] - REACH
      )
        out.push(c[0], c[1], c[2], c[3], c[4], c[5]);
    return out.length ? Float32Array.from(out) : null;
  }
}

export function holdOf(B) {
  const G = new Map(),
    S = 1,
    R = REACH;
  for (let o = 0; o < B.length; o += 6)
    for (let i = Math.floor((B[o] - R) / S); i <= Math.floor((B[o + 3] + R) / S); i++)
      for (let j = Math.floor((B[o + 1] - R) / S); j <= Math.floor((B[o + 4] + R) / S); j++)
        for (let k = Math.floor((B[o + 2] - R) / S); k <= Math.floor((B[o + 5] + R) / S); k++) {
          const q = key(i, j, k);
          let g = G.get(q);
          if (!g) G.set(q, (g = []));
          g.push(o);
        }
  return (x, y, z) => {
    const g = G.get(key(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S)));
    if (!g) return 1;
    let best = REACH ** 2;
    for (const o of g) {
      const dx = Math.max(B[o] - x, 0, x - B[o + 3]),
        dy = Math.max(B[o + 1] - y, 0, y - B[o + 4]),
        dz = Math.max(B[o + 2] - z, 0, z - B[o + 5]),
        d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    const t = (Math.sqrt(best) - HOLD) / FADE;
    return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  };
}
