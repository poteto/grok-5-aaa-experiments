const HARD = new Set([
  'iron',
  'brick',
  'stone',
  'pave',
  'rock',
  'soil',
  'wood',
  'clay',
  'metal',
  'matte',
  'glossy',
  'brass',
  'rope',
  'paint',
  'scale',
]);
export function shapeData(parts) {
  const todo = [];
  for (const p of parts) {
    const g = p.geometry;
    if (!HARD.has(p.mat) || p.far || !g?.index?.length || !g.wind) continue;
    let used = false;
    for (let i = 0; i < g.wind.length; i++)
      if (g.wind[i] !== 0) {
        used = true;
        break;
      }
    if (!used) todo.push(p);
  }
  const merged = todo.filter((p) => !p.instances).map((p) => p.geometry);
  if (merged.length) cavity(merged);
  for (const p of todo) {
    curvature(p.geometry);
    if (p.instances) cavity([p.geometry]);
  }
  return parts;
}
const hk = (x, y, z, mask) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) & mask;
const pow2 = (n) => {
  let s = 1024;
  while (s < n * 2) s *= 2;
  return s;
};
function curvature(g) {
  const P = g.position,
    N = g.normal,
    I = g.index,
    W = g.wind,
    n = P.length / 3;
  const mask = pow2(n) - 1,
    tab = new Int32Array(mask + 1).fill(-1),
    id = new Int32Array(n),
    Q = new Int32Array(n * 3);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.round(P[i * 3] * 1000),
      y = Math.round(P[i * 3 + 1] * 1000),
      z = Math.round(P[i * 3 + 2] * 1000);
    let h = hk(x, y, z, mask);
    for (;;) {
      const j = tab[h];
      if (j < 0) {
        tab[h] = m;
        Q[m * 3] = x;
        Q[m * 3 + 1] = y;
        Q[m * 3 + 2] = z;
        id[i] = m++;
        break;
      }
      if (Q[j * 3] === x && Q[j * 3 + 1] === y && Q[j * 3 + 2] === z) {
        id[i] = j;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  const fn = new Float32Array(m * 3);
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const v = I[t + e],
        j = id[v];
      fn[j * 3] += N[v * 3];
      fn[j * 3 + 1] += N[v * 3 + 1];
      fn[j * 3 + 2] += N[v * 3 + 2];
    }
  for (let j = 0; j < m; j++) {
    const l = Math.hypot(fn[j * 3], fn[j * 3 + 1], fn[j * 3 + 2]) || 1;
    fn[j * 3] /= l;
    fn[j * 3 + 1] /= l;
    fn[j * 3 + 2] /= l;
  }
  const acc = new Float32Array(m),
    wt = new Float32Array(m);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const ux = P[b * 3] - P[a * 3],
      uy = P[b * 3 + 1] - P[a * 3 + 1],
      uz = P[b * 3 + 2] - P[a * 3 + 2],
      vx = P[c * 3] - P[a * 3],
      vy = P[c * 3 + 1] - P[a * 3 + 1],
      vz = P[c * 3 + 2] - P[a * 3 + 2];
    let fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx;
    const fl = Math.hypot(fx, fy, fz);
    if (fl < 1e-12) continue;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    const cx = P[a * 3] + (ux + vx) / 3,
      cy = P[a * 3 + 1] + (uy + vy) / 3,
      cz = P[a * 3 + 2] + (uz + vz) / 3;
    for (let e = 0; e < 3; e++) {
      const v = I[t + e],
        j = id[v];
      let dx = P[v * 3] - cx,
        dy = P[v * 3 + 1] - cy,
        dz = P[v * 3 + 2] - cz;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      const k = (fn[j * 3] - fx) * dx + (fn[j * 3 + 1] - fy) * dy + (fn[j * 3 + 2] - fz) * dz;
      acc[j] += k * Math.min(2.5, (0.04 / Math.max(dl, 0.01)) * 0.6 + 0.5);
      wt[j]++;
    }
  }
  for (let i = 0; i < n; i++) {
    const j = id[i];
    const c = wt[j] ? acc[j] / wt[j] : 0;
    W[i * 4 + 1] = Math.max(-1, Math.min(1, c * 3)) || 0;
  }
}
function cavity(list) {
  const cs = 0.06,
    D = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (2 * (i + 0.5)) / 26,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    if (i % 2 === 0) D.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const g of list) {
    const P = g.position;
    for (let i = 0; i < P.length; i += 3)
      for (let k = 0; k < 3; k++) {
        if (P[i + k] < lo[k]) lo[k] = P[i + k];
        if (P[i + k] > hi[k]) hi[k] = P[i + k];
      }
  }
  let c = cs;
  const vol = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
  if (vol / c ** 3 > 2.4e7) c = Math.cbrt(vol / 2.4e7);
  const nx = Math.ceil((hi[0] - lo[0]) / c) + 9,
    ny = Math.ceil((hi[1] - lo[1]) / c) + 9,
    nz = Math.ceil((hi[2] - lo[2]) / c) + 9,
    occ = new Uint8Array(nx * ny * nz),
    ic = 1 / c;
  for (let k = 0; k < 3; k++) lo[k] -= 4 * c;
  const at = (x, y, z) => (((x - lo[0]) * ic) | 0) + nx * ((((y - lo[1]) * ic) | 0) + ny * (((z - lo[2]) * ic) | 0));
  for (const g of list) {
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2];
      const s = Math.min(60, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) * ic * 1.2));
      occ[at(P[a], P[a + 1], P[a + 2])] = 1;
      if (s < 2) continue;
      for (let i = 0; i <= s; i++)
        for (let j = 0; i + j <= s; j++)
          occ[at(P[a] + (ux * i + vx * j) / s, P[a + 1] + (uy * i + vy * j) / s, P[a + 2] + (uz * i + vz * j) / s)] = 1;
    }
  }
  for (const g of list) {
    const P = g.position,
      N = g.normal,
      W = g.wind;
    for (let i = 0; i < P.length; i += 3) {
      const ax = N[i],
        ay = N[i + 1],
        az = N[i + 2],
        ox = P[i] + ax * c * 1.2,
        oy = P[i + 1] + ay * c * 1.2,
        oz = P[i + 2] + az * c * 1.2;
      let hit = 0,
        sum = 0;
      for (const d of D) {
        let w = d[0] * ax + d[1] * ay + d[2] * az;
        let s = 1;
        if (w < 0) {
          w = -w;
          s = -c;
        } else s = c;
        if (w < 0.25) continue;
        sum += w;
        for (let r = 1.5; r <= 5; r += 1.7)
          if (occ[at(ox + d[0] * s * r, oy + d[1] * s * r, oz + d[2] * s * r)]) {
            hit += w * (1.3 - r * 0.15);
            break;
          }
      }
      W[(i / 3) * 4 + 3] = sum ? Math.min(1, (hit / sum) * 1.3) : 0;
    }
  }
}
