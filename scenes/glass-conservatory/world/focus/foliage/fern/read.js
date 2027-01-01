const CH = ['position', 'normal', 'uv', 'color', 'wind', 'extra', 'index'];
export const usable = (p) => {
  const g = p.geometry;
  return (
    p.mat === 'leaf' &&
    p.gen === 'understory' &&
    !p.rig &&
    !p.skin &&
    !p.far &&
    !p.material &&
    !p.records &&
    !p.bind &&
    g &&
    !g.skin &&
    CH.every((k) => g[k]) &&
    Object.keys(g).length === 7
  );
};

const plantOf = (y) => (y < 0 ? ((-y - 1) >> 10) & 63 : Math.round(y * 4096) & 63);
const same = (a, b) => a === b || ((a < 0 || b < 0) && plantOf(a) === plantOf(b));
const isFern = (z) => z >= 256 && z < 288;

export function readFronds(g, near, cls = isFern) {
  const P = g.position,
    N = g.normal,
    C = g.color,
    E = g.extra,
    W = g.wind,
    I = g.index,
    out = [];
  let t = 0,
    F = null;
  const close = () => {
    if (F && F.blades >= 8 && F.area > 0 && F.col[1] > F.col[0] * 1.1) out.push(finish(g, F));
    F = null;
  };
  while (t < I.length) {
    const a0 = I[t];
    if (!cls(E[a0 * 4 + 2])) {
      close();
      t += 3;
      continue;
    }
    if (near && !F && !near(P[a0 * 3], P[a0 * 3 + 2])) {
      t += 3;
      continue;
    }
    const t0 = t;
    let lo = a0,
      hi = a0,
      area = 0;
    for (; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = Math.min(a, b, c),
        h = Math.max(a, b, c);
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
      const A = a * 3,
        B = b * 3,
        D = c * 3,
        ux = P[B] - P[A],
        uy = P[B + 1] - P[A + 1],
        uz = P[B + 2] - P[A + 2],
        vx = P[D] - P[A],
        vy = P[D + 1] - P[A + 1],
        vz = P[D + 2] - P[A + 2];
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx;
      area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    }
    const o = lo * 4,
      e0 = E[o],
      mode = Math.floor(e0 + 0.005),
      dmg = e0 - mode,
      tr = E[o + 3],
      nv = hi - lo + 1;
    const stem = (mode === 3 && tr < 0.46) || (mode === 0 && tr <= 0.25);
    if (stem) {
      close();
      if (nv >= 5 && dmg < 0.9 && Math.abs(E[o + 1] - 0.1) > 0.01)
        F = {
          s0: lo,
          s1: hi,
          t0,
          t1: t,
          lo,
          hi,
          area: 0,
          blades: 0,
          col: [0, 0, 0],
          ao: 0,
          age: 0,
          tr: 0,
          n: [0, 0, 0],
          wmax: W[hi * 4],
          w4: W[hi * 4 + 3],
          fl: 0,
          tag: Math.floor(E[o + 2] + 1e-4),
          ph: W[o + 1],
          last: -1,
        };
      continue;
    }
    if (!F) continue;
    if (lo - F.hi > 8 || !same(W[o + 1], F.ph) || mode > 1) {
      close();
      continue;
    }
    if (dmg > 0.9) {
      if (nv > 8 || F.blades) {
        close();
        continue;
      }
      F.hi = hi;
      F.t1 = t;
      continue;
    }
    const dx = P[lo * 3] - P[F.s0 * 3],
      dy = P[lo * 3 + 1] - P[F.s0 * 3 + 1],
      dz = P[lo * 3 + 2] - P[F.s0 * 3 + 2];
    if (F.reach === undefined)
      F.reach = Math.hypot(
        P[F.s1 * 3] - P[F.s0 * 3],
        P[F.s1 * 3 + 1] - P[F.s0 * 3 + 1],
        P[F.s1 * 3 + 2] - P[F.s0 * 3 + 2],
      );
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > F.reach * 1.6 + 0.1) {
      close();
      continue;
    }
    if (F.b0 === undefined) F.b0 = lo;
    if (W[o + 1] < 0 && F.code === undefined) F.code = (-W[o + 1] - 1) & 65535;
    F.hi = hi;
    F.t1 = t;
    F.area += area;
    if (E[o + 2] !== F.last) {
      F.blades++;
      F.last = E[o + 2];
    }
    const m = ((lo + hi) >> 1) * 4;
    for (let k = 0; k < 3; k++) {
      F.col[k] += C[m + k] * area;
      F.n[k] += N[(m >> 2) * 3 + k] * area;
    }
    F.ao += C[m + 3] * area;
    F.age += E[o + 1] * area;
    F.tr += tr * area;
    if (W[m] > F.wmax) {
      F.wmax = W[m];
      F.w4 = W[m + 3];
    }
    if (W[m + 2] > F.fl) F.fl = W[m + 2];
  }
  close();
  return out;
}

function finish(g, F) {
  const P = g.position,
    I = g.index,
    C = g.color,
    n = F.s1 - F.s0 + 1;
  for (let k = 0; k < 3; k++) F.col[k] /= F.area;
  F.ao /= F.area;
  F.age /= F.area;
  F.tr /= F.area;
  F.stem = [C[F.s0 * 4], C[F.s0 * 4 + 1], C[F.s0 * 4 + 2]];
  let w = 1e9;
  for (let t = F.t0; t < Math.min(F.t1, F.t0 + 30); t += 3)
    for (let k = 0; k < 3; k++) {
      const d = Math.abs(I[t + k] - I[t + ((k + 1) % 3)]);
      if (d >= 2 && d < w) w = d;
    }
  if (w > 12) w = 2;
  const rows = Math.floor(n / w),
    S = [];
  for (let r = 0; r < rows; r++) {
    const q = [0, 0, 0],
      i0 = F.s0 + r * w,
      i1 = i0 + w - 1;
    const m =
      w > 2 &&
      Math.abs(P[i0 * 3] - P[i1 * 3]) +
        Math.abs(P[i0 * 3 + 1] - P[i1 * 3 + 1]) +
        Math.abs(P[i0 * 3 + 2] - P[i1 * 3 + 2]) <
        1e-6
        ? w - 1
        : w;
    for (let k = 0; k < m; k++) for (let j = 0; j < 3; j++) q[j] += P[(i0 + k) * 3 + j] / m;
    S.push(q);
  }
  if (n % w === 1 || S.length < 2) S.push([P[F.s1 * 3], P[F.s1 * 3 + 1], P[F.s1 * 3 + 2]]);
  F.spine = S;
  F.tris = (F.t1 - F.t0) / 3;
  return F;
}

export function depthMaps(parts, views, Wd = 96, Ht = 54) {
  for (const V of views) {
    V.W = Wd;
    V.H = Ht;
    V.D = new Float32Array(Wd * Ht).fill(1e9);
    V.sx = Wd / 2 / ((V.tv * 16) / 9);
    V.sy = Ht / 2 / V.tv;
  }
  const splat = (V, x, y, z) => {
    const dx = x - V.e[0],
      dy = y - V.e[1],
      dz = z - V.e[2],
      d = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
    if (d < 0.3) return;
    const i = (Wd / 2 + ((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / d) * V.sx) | 0,
      j = (Ht / 2 - ((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / d) * V.sy) | 0;
    if (i < 0 || j < 0 || i >= Wd || j >= Ht) return;
    const k = j * Wd + i;
    if (d < V.D[k]) V.D[k] = d;
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.position || p.far || !(p.gen === 'understory' || p.gen === 'canopy' || p.gen === 'act')) continue;
    const P = g.position,
      n = P.length / 3,
      I = p.instances,
      st = Math.max(1, (n / (I ? 120 : 30000)) | 0);
    if (!I) {
      for (const V of views) for (let i = 0; i < n; i += st) splat(V, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      continue;
    }
    for (let o = 0; o < I.length; o += 16)
      for (const V of views) {
        const dx = I[o + 3] - V.e[0],
          dy = I[o + 7] - V.e[1],
          dz = I[o + 11] - V.e[2],
          d = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
        if (d < -1 || d > V.far + 1.5) continue;
        for (let i = 0; i < n; i += st) {
          const x = P[i * 3],
            y = P[i * 3 + 1],
            z = P[i * 3 + 2];
          splat(
            V,
            I[o] * x + I[o + 1] * y + I[o + 2] * z + I[o + 3],
            I[o + 4] * x + I[o + 5] * y + I[o + 6] * z + I[o + 7],
            I[o + 8] * x + I[o + 9] * y + I[o + 10] * z + I[o + 11],
          );
        }
      }
  }
}
export function open(V, p, slack) {
  const dx = p[0] - V.e[0],
    dy = p[1] - V.e[1],
    dz = p[2] - V.e[2],
    d = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
  if (d < 0.4) return 0;
  const fi = V.W / 2 + ((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / d) * V.sx,
    fj = V.H / 2 - ((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / d) * V.sy;
  if (fi < 0 || fj < 0 || fi >= V.W || fj >= V.H) return 0;
  return d < V.D[(fj | 0) * V.W + (fi | 0)] + slack ? d : 0;
}
