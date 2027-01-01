import * as S from './site.js';

class Volume {
  constructor(c, y0, y1) {
    this.c = c;
    this.x0 = -6;
    this.y0 = y0;
    this.z0 = -9.5;
    this.nx = Math.ceil(12 / c);
    this.ny = Math.ceil((y1 - y0) / c);
    this.nz = Math.ceil(19 / c);
    this.A = new Float32Array(this.nx * this.ny * this.nz);
  }
  at(x, y, z) {
    const i = Math.floor((x - this.x0) / this.c),
      j = Math.floor((y - this.y0) / this.c),
      k = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz
      ? -1
      : (k * this.ny + j) * this.nx + i;
  }
  add(x, y, z, a) {
    const q = this.at(x, y, z);
    if (q >= 0) this.A[q] += a;
  }
  get(x, y, z) {
    const q = this.at(x, y, z);
    return q < 0 ? 0 : this.A[q];
  }
}

export function survey(G) {
  const D = new Volume(0.25, -0.5, 12.5),
    c3 = 0.25 ** 3;
  for (const r of G.recs || []) {
    const A = r?.leaves,
      B = r?.sprays;
    if (!A || !B) continue;
    for (let b = 0; b < B.length; b += 16) {
      if (B[b + 2] < -10 && B[b + 6] < -10) continue;
      for (let i = B[b + 8] * 16, e = (B[b + 8] + B[b + 9]) * 16; i < e; i += 32)
        D.add(A[i], A[i + 1], A[i + 2], A[i + 3] * A[i + 7] * 1.3);
    }
  }
  const standing = [],
    trunks = [];
  const areaOf = (p) => {
    const n = p.s.pts.length / 3 || 1,
      vol = Math.PI * Math.min(p.radius, 2.5) ** 2;
    return ((p.kind === 'lily' || p.s.patch ? 0.2 : p.kind === 'cover' ? 0.4 : 1.1) * vol) / n;
  };
  const mark = (p, k) => {
    const A = G.pts(p),
      w = areaOf(p) * k;
    for (let i = 0; i < A.length; i += 3) D.add(A[i], A[i + 1], A[i + 2], w);
  };
  for (const p of G.plants) {
    if (p.dead || p.s.litter || p.root[2] < -10.5) continue;
    standing.push(p);
    if (!p.s.nSpray) mark(p, 1);
    if ((p.kind === 'tree' || p.kind === 'palm' || p.kind === 'treefern') && !p.host)
      trunks.push([p.root[0], p.root[2], p.kind === 'tree' ? 0.6 : p.kind === 'treefern' ? 0.3 : 0.18, p]);
  }
  const sun = (x, y, z, from = 0.35) => {
    let s = 0;
    for (let t = from; t < 16; t += 0.2) {
      const X = x + S.SUN[0] * t,
        Y = y + S.SUN[1] * t,
        Z = z + S.SUN[2] * t;
      if (X > 5.9 || Y > 12.4) break;
      s += D.get(X, Y, Z);
      if (s > 1.2) break;
    }
    return Math.exp((-s / c3) * 0.2 * 0.5);
  };
  const mass = (x, z, y0, y1, r = 0.3) => {
    let s = 0,
      n = 0;
    for (let a = -r; a <= r + 1e-6; a += 0.25)
      for (let b = -r; b <= r + 1e-6; b += 0.25) {
        n++;
        for (let y = y0; y <= y1; y += 0.25) s += D.get(x + a, y, z + b);
      }
    return s / (n * 0.0625);
  };
  const C = 0.1,
    NX = 120,
    NZ = 190,
    top = new Float32Array(NX * NZ).fill(-9),
    bot = new Float32Array(NX * NZ).fill(9);
  const cell = (x, z) => {
    const i = Math.floor((x + 6) / C),
      k = Math.floor((z + 9.5) / C);
    return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i;
  };
  const put = (x, y, z) => {
    if (y > 2.6 || y < -0.3) return;
    const q = cell(x, z);
    if (q < 0) return;
    if (y > top[q]) top[q] = y;
    if (y < bot[q]) bot[q] = y;
  };
  const clumps = new Map();
  const clump = (x, y, z) => {
    const k = Math.floor(x / 0.5) * 1000 + Math.floor(z / 0.5);
    let c = clumps.get(k);
    if (!c) clumps.set(k, (c = [0, 0, 0, -9]));
    c[0] += x;
    c[1] += z;
    c[2]++;
    if (y > c[3]) c[3] = y;
  };
  for (const p of [...G.parts, ...(G.extraParts || [])]) {
    const n = p.name || '',
      g = p.gen || '',
      geo = p.geometry;
    if (!geo?.position || p.far || /^hrplant|^hrbeds/i.test(n)) continue;
    const other = /^hr/i.test(n) || /^hr/i.test(g);
    if (!(other || g === 'props' || /^props-/.test(n) || g === 'veil' || /^veil-/.test(n))) continue;
    if (/water|glass|soil/i.test(String(p.mat || '')) || (!other && /leaf/.test(String(p.mat || '')))) continue;
    const flower = other && (/bloom|flower/i.test(n + ' ' + p.mat) || !!p.bkTag);
    const A = geo.position,
      M = p.instances,
      I = geo.index,
      st = Math.max(1, Math.floor(A.length / 3 / 80000));
    for (let o = 0; o < (M ? M.length : 16); o += 16) {
      if (M && (M[o + 11] < -10 || M[o + 7] > 4)) continue;
      const X = (i) =>
        M
          ? [
              M[o] * A[i] + M[o + 1] * A[i + 1] + M[o + 2] * A[i + 2] + M[o + 3],
              M[o + 4] * A[i] + M[o + 5] * A[i + 1] + M[o + 6] * A[i + 2] + M[o + 7],
              M[o + 8] * A[i] + M[o + 9] * A[i + 1] + M[o + 10] * A[i + 2] + M[o + 11],
            ]
          : null;
      if (M) {
        for (let i = 0; i < A.length; i += 3 * Math.max(st, 4)) put(...X(i));
        continue;
      }
      for (let i = 0; i < A.length; i += 3 * st)
        if (A[i + 2] > -9.5) {
          put(A[i], A[i + 1], A[i + 2]);
          if (flower) clump(A[i], A[i + 1], A[i + 2]);
        }
      if (I && !other)
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t] * 3,
            b = I[t + 1] * 3;
          if (A[a + 2] < -9.5 || A[a + 1] > 2.6) continue;
          const l = Math.hypot(A[b] - A[a], A[b + 2] - A[a + 2]);
          if (l < 0.15 || l > 4) continue;
          const m = Math.ceil(l / 0.1);
          for (let k = 1; k < m; k++)
            put(
              A[a] + ((A[b] - A[a]) * k) / m,
              A[a + 1] + ((A[b + 1] - A[a + 1]) * k) / m,
              A[a + 2] + ((A[b + 2] - A[a + 2]) * k) / m,
            );
        }
    }
  }
  const propD = (x, y, z) => {
    let d = 0.4;
    const i0 = Math.floor((x + 6) / C),
      k0 = Math.floor((z + 9.5) / C);
    for (let k = Math.max(0, k0 - 4); k <= Math.min(NZ - 1, k0 + 4); k++)
      for (let i = Math.max(0, i0 - 4); i <= Math.min(NX - 1, i0 + 4); i++) {
        const q = k * NX + i;
        if (top[q] < -8) continue;
        const dx = Math.max(0, Math.abs(x - (i * C - 6 + C / 2)) - C / 2),
          dz = Math.max(0, Math.abs(z - (k * C - 9.5 + C / 2)) - C / 2),
          dy = Math.max(0, y - top[q], bot[q] - y - 0.3);
        const e = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (e < d) d = e;
      }
    return d - 0.03;
  };
  const sites = (Array.isArray(G.engine?.hrDressSites) ? G.engine.hrDressSites : []).filter(
    (s) => s && s.length >= 5 && s[1] > -10,
  );
  const siteD = (x, y, z) => {
    let d = 9;
    for (const s of sites) {
      const q = Math.max(Math.hypot(x - s[0], z - s[1]) - s[2], s[3] - y, y - s[4]);
      if (q < d) d = q;
    }
    return d;
  };
  const flowers = [...clumps.values()].filter((c) => c[2] > 20).map((c) => [c[0] / c[2], c[1] / c[2], 0.3, c[3]]);
  return {
    D,
    sun,
    mass,
    standing,
    trunks,
    propD,
    siteD,
    sites,
    flowers,
    forget: (p) => {
      if (!p.s.nSpray) mark(p, -1);
      const i = trunks.findIndex((t) => t[3] === p);
      if (i >= 0) trunks.splice(i, 1);
    },
  };
}
