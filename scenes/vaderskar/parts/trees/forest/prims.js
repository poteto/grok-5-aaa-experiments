export const PSTRIDE = 12;

export const K_LEAF = 0,
  K_NEEDLE = 1,
  K_FRUIT = 2,
  K_TWIG = 3,
  K_WOOD = 4;

const b8 = (v) => (v < 0 ? 0 : v > 1 ? 255 : (v * 255 + 0.5) | 0);
export const p4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
const hsh = (x) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

export function buildPrims(libs, BS = 12, opt = {}) {
  const out = [];
  const table = [];
  let total = 0;
  const maxLeaf = opt.maxLeaf || 96,
    maxNeedle = opt.maxNeedle || 72;
  for (const L of libs) {
    const B = L.blades,
      U = new Uint32Array(B.buffer, B.byteOffset, B.length);
    L.tufts.forEach((t, ti) => {
      const leaves = [],
        needles = [],
        twigs = [];
      for (let k = 0; k < t.n; k++) {
        const o = (t.first + k) * BS,
          kind = U[o + 8] & 15,
          n = U[o + 7],
          e = U[o + 10];
        const ax = B[o + 4],
          ay = B[o + 5],
          az = B[o + 6],
          len = Math.hypot(ax, ay, az);
        if (!(len > 1e-5) || !(B[o + 3] > 0)) continue;
        const rec = {
          x: B[o] + ax / 2,
          y: B[o + 1] + ay / 2,
          z: B[o + 2] + az / 2,
          ax: ax / 2,
          ay: ay / 2,
          az: az / 2,
          len,
          w: B[o + 3],
          nx: (n & 255) / 127.5 - 1,
          ny: ((n >> 8) & 255) / 127.5 - 1,
          nz: ((n >> 16) & 255) / 127.5 - 1,
          tone: (n >>> 24) / 255,
          kind,
          fill: (e >>> 24) / 255 || 0.7,
          h: B[o + 9],
        };
        rec.area = len * rec.w * (kind === 3 ? 1 : rec.fill);
        (kind === 3 ? twigs : kind === 1 ? needles : leaves).push(rec);
      }
      let fol = leaves;
      if (needles.length) {
        const R = Math.max(t.R, 0.05);
        let cell = Math.max(0.02, (R * 2) / Math.cbrt(maxNeedle * 1.6)),
          groups;
        for (let it = 0; it < 6; it++) {
          groups = new Map();
          for (const q of needles) {
            const dx = q.ax / (q.len / 2),
              dy = q.ay / (q.len / 2),
              dz = q.az / (q.len / 2);
            const hd = (dx > 0 ? 1 : 0) | (dz > 0 ? 2 : 0) | (dy > 0.5 ? 4 : 0);
            const key =
              ((Math.floor(q.x / cell) + 64) * 128 + Math.floor(q.y / cell) + 64) * 1024 +
              (Math.floor(q.z / cell) + 64) * 8 +
              hd;
            let g = groups.get(key);
            if (!g)
              groups.set(
                key,
                (g = {
                  x: 0,
                  y: 0,
                  z: 0,
                  ax: 0,
                  ay: 0,
                  az: 0,
                  nx: 0,
                  ny: 0,
                  nz: 0,
                  tone: 0,
                  area: 0,
                  len: 0,
                  n: 0,
                  rep: q,
                }),
              );
            const a = q.area;
            g.x += q.x * a;
            g.y += q.y * a;
            g.z += q.z * a;
            g.ax += dx * a;
            g.ay += dy * a;
            g.az += dz * a;
            g.nx += q.nx * a;
            g.ny += q.ny * a;
            g.nz += q.nz * a;
            g.tone += q.tone * a;
            g.len += q.len * a;
            g.area += a;
            g.n++;
          }
          if (groups.size > maxNeedle * 1.5) cell *= 1.25;
          else if (groups.size < maxNeedle * 0.6 && cell > 0.015) cell *= 0.85;
          else break;
        }
        for (const g of groups.values()) {
          const a = g.area || 1e-9;
          let dx = g.ax,
            dy = g.ay,
            dz = g.az;
          let l = Math.hypot(dx, dy, dz);
          if (l < 1e-12) {
            dx = g.rep.ax;
            dy = g.rep.ay;
            dz = g.rep.az;
            l = Math.hypot(dx, dy, dz) || 1;
          }
          dx /= l;
          dy /= l;
          dz /= l;
          const len = Math.max(g.len / a, Math.min(cell * 1.1, (g.len / a) * 1.8));
          const eff = a * (g.n > 1 ? 0.8 : 1);
          let w = eff / len,
            L2 = len;
          if (w > len * 0.7) {
            L2 = Math.sqrt(eff / 0.7);
            w = eff / L2;
          }
          let nl = Math.hypot(g.nx, g.ny, g.nz) || 1;
          fol.push({
            x: g.x / a,
            y: g.y / a,
            z: g.z / a,
            ax: (dx * L2) / 2,
            ay: (dy * L2) / 2,
            az: (dz * L2) / 2,
            len: L2,
            w,
            area: eff,
            nx: g.nx / nl,
            ny: g.ny / nl,
            nz: g.nz / nl,
            tone: g.tone / a,
            kind: 1,
            fill: 1,
            h: g.rep.h,
          });
        }
      }
      fol.sort((p, q) => p.h - q.h);
      const cap = needles.length ? maxNeedle * 1.5 : maxLeaf;
      if (fol.length > cap) {
        const s = fol.length / cap;
        fol = fol.slice(0, Math.floor(cap));
        const g = Math.sqrt(s);
        for (const q of fol) {
          q.ax *= g;
          q.ay *= g;
          q.az *= g;
          q.w *= g;
          q.len *= g;
          q.area *= s;
        }
      }
      const R = Math.max(t.R, 0.04);
      let area = 0;
      for (const q of fol) area += q.area;
      const G = 6,
        D = new Float32Array(G * G * G),
        cs = (2 * R) / G;
      const ci = (v) => Math.min(G - 1, Math.max(0, Math.floor((v + R) / cs)));
      for (const q of fol) D[(ci(q.y) * G + ci(q.z)) * G + ci(q.x)] += (q.area / (cs * cs)) * 0.5;
      const dirs = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
        [0.7, 0.7, 0],
        [-0.7, 0.7, 0],
        [0, 0.7, 0.7],
        [0, 0.7, -0.7],
        [0.6, -0.6, 0.6],
        [-0.6, -0.6, -0.6],
      ];
      const occ = new Float32Array(D.length);
      for (let j = 0; j < G; j++)
        for (let k = 0; k < G; k++)
          for (let i = 0; i < G; i++) {
            let s = 0;
            for (const d of dirs) {
              let tau = 0;
              for (let m = 1; m < G; m++) {
                const a = Math.round(i + d[0] * m),
                  b = Math.round(j + d[1] * m),
                  c = Math.round(k + d[2] * m);
                if (a < 0 || b < 0 || c < 0 || a >= G || b >= G || c >= G) break;
                tau += D[(b * G + c) * G + a];
              }
              s += Math.exp(-tau);
            }
            occ[(j * G + k) * G + i] = s / dirs.length;
          }
      let mean = 0;
      for (const q of fol) {
        q.open = occ[(ci(q.y) * G + ci(q.z)) * G + ci(q.x)];
        mean += q.open * q.area;
      }
      mean = mean / Math.max(area, 1e-9) || 1;
      for (const q of fol) q.open = Math.min(1.6, Math.max(0.5, q.open / mean));
      twigs.sort((p, q) => q.area - p.area);
      const tw = twigs.slice(0, needles.length ? 10 : 14);
      const list = fol.concat(tw);
      const f = new Float32Array(list.length * PSTRIDE),
        u = new Uint32Array(f.buffer);
      list.forEach((q, i) => {
        const o = i * PSTRIDE;
        const hw =
          q.kind === 0
            ? q.w * 0.5 * Math.min(1.6, Math.max(0.8, q.fill / 0.5))
            : q.kind === 2
              ? q.w * 0.5 * 1.25
              : q.w * 0.5;
        f[o] = q.x;
        f[o + 1] = q.y;
        f[o + 2] = q.z;
        f[o + 3] = hw;
        f[o + 4] = q.ax;
        f[o + 5] = q.ay;
        f[o + 6] = q.az;
        f[o + 7] = q.area;
        u[o + 8] = p4(q.nx * 0.5 + 0.5, q.ny * 0.5 + 0.5, q.nz * 0.5 + 0.5, q.tone);
        u[o + 9] = q.kind;
        f[o + 10] = q.open || 0.8;
        f[o + 11] = hsh(total + i + 17);
      });
      table.push({ first: total, n: fol.length, tn: tw.length, area });
      total += list.length;
      out.push(u);
    });
  }
  const data = new Uint32Array(Math.max(1, total) * PSTRIDE);
  let o = 0;
  for (const u of out) {
    data.set(u, o);
    o += u.length;
  }
  return { data, table, total };
}

export function joinPrims(libs) {
  const parts = libs.map((L) => L.prims || (L.prims = buildPrims([L])));
  let total = 0;
  for (const p of parts) total += p.total;
  const data = new Uint32Array(Math.max(1, total) * PSTRIDE),
    table = [];
  let o = 0;
  for (const p of parts) {
    data.set(p.data.subarray(0, p.total * PSTRIDE), o * PSTRIDE);
    for (const t of p.table) table.push({ ...t, first: t.first + o });
    o += p.total;
  }
  return { data, table, total };
}
