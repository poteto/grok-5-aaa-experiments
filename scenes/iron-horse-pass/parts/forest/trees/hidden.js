import * as __stale from '../../../core/lit/stale.js';
//
//
//

export const HIDDEN_ASSET = 'forest-hidden.bin';
export const CELL = 16; //

//
export function treeKey(x, z, hgt) {
  let h =
    Math.imul(Math.round(x * 8) | 0, 0x9e3779b1) ^
    Math.imul(Math.round(z * 8) | 0, 0x85ebca6b) ^
    Math.imul(Math.round(hgt * 4) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

//
export const treeKeys = (F, N, step, up) =>
  Uint32Array.from({ length: N }, (_, i) => treeKey(F[i * step], F[i * step + 2], F[i * step + up]));

const tables = new WeakMap();
function table(ctx) {
  const host = ctx.engine || ctx;
  if (!tables.has(host))
    tables.set(
      host,
      (async () => {
        try {
          const b = await ctx.loadAsset(HIDDEN_ASSET, true);
          return b ? ctx.unpack(b) : null;
        } catch (e) {
          console.warn('trees: hidden table unreadable', e?.message || e);
          return null;
        }
      })(),
    );
  return tables.get(host);
}

//
export async function loadHidden(ctx, own, set = '', probe = null) {
  if (!set) own = treeKeys(own, own.length / 24, 24, 3);
  if (probe) globalThis.__hiddenProbe('s2', { ...probe, keys: own });
  if (globalThis.__hiddenProbe) __stale.hiddenSeen(ctx);
  if (globalThis.__hiddenProbe || ctx.quality === 'ref' || !ctx.loadAsset || !ctx.unpack) return null;
  const D = await table(ctx);
  if (!D?.cells || !D[set + 'bits'] || !D[set + 'keys']) return null;
  if (!__stale.hiddenOk(ctx, D)) return null;
  const cells = D.cells,
    bits = D[set + 'bits'],
    keys = D[set + 'keys'],
    N = own.length,
    M = keys.length,
    stride = (M + 7) >> 3,
    nc = (cells.length / CELL) | 0;
  if (!nc || bits.length < nc * stride) return null;
  //
  const at = new Map();
  for (let j = 0; j < M; j++) at.set(keys[j], at.has(keys[j]) ? -1 : j);
  const map = new Int32Array(N);
  let hit = 0;
  for (let i = 0; i < N; i++) {
    const j = at.get(own[i]);
    map[i] = j ?? -1;
    if (map[i] >= 0) hit++;
  }
  if (hit < 0.9 * Math.max(N, D.meta?.[set + 'least'] ?? M)) return null;
  let on = +(ctx.param?.('fhide', 1) ?? 1) > 0;
  ctx.watch?.(
    'fhide',
    1,
    (v) => {
      on = +v > 0;
    },
    { min: 0, max: 1, step: 1 },
  );
  const out = new Uint8Array(N),
    path = D.path || new Uint16Array(nc),
    pick = new Int32Array(8),
    last = new Int32Array(8).fill(-1);
  let cur = -1,
    np = 0,
    nl = 0;
  const sc = new Float32Array(8);
  const api = {
    cells: nc,
    cell: -1,
    at(fr) {
      api.cell = -1;
      if (!on || ctx.engine?.mode === 1) return null;
      const m = fr.viewProj,
        p = fr.camPos;
      //
      const fx = m[3],
        fy = m[7],
        fz = m[11],
        fl = Math.hypot(fx, fy, fz) || 1;
      const tx = fl / (Math.hypot(m[0], m[4], m[8]) || 1),
        ty = fl / (Math.hypot(m[1], m[5], m[9]) || 1);
      let best = -1,
        bs = 1e9;
      np = 0;
      for (let k = 0; k < nc; k++) {
        const o = k * CELL,
          R = cells[o + 14];
        const ax = cells[o],
          ay = cells[o + 1],
          az = cells[o + 2],
          dx = cells[o + 3] - ax,
          dy = cells[o + 4] - ay,
          dz = cells[o + 5] - az;
        const ex = p[0] - ax,
          ey = p[1] - ay,
          ez = p[2] - az,
          L = dx * dx + dy * dy + dz * dz;
        const u = L > 1e-6 ? Math.min(1, Math.max(0, (ex * dx + ey * dy + ez * dz) / L)) : 0;
        const qx = ex - dx * u,
          qy = ey - dy * u,
          qz = ez - dz * u,
          d = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (d > R || tx > cells[o + 12] || ty > cells[o + 13]) continue;
        //
        const gx = cells[o + 6],
          gy = cells[o + 7],
          gz = cells[o + 8],
          hx = cells[o + 9] - gx,
          hy = cells[o + 10] - gy,
          hz = cells[o + 11] - gz;
        const vx = fx / fl,
          vy = fy / fl,
          vz = fz / fl,
          G = hx * hx + hy * hy + hz * hz;
        const w = G > 1e-10 ? Math.min(1, Math.max(0, ((vx - gx) * hx + (vy - gy) * hy + (vz - gz) * hz) / G)) : 0;
        const nx = gx + hx * w,
          ny = gy + hy * w,
          nz = gz + hz * w,
          c = (vx * nx + vy * ny + vz * nz) / (Math.hypot(nx, ny, nz) || 1);
        if (c < cells[o + 15]) continue;
        const s = d / R + (1 - c) / (1 - cells[o + 15]);
        if (s < bs) {
          bs = s;
          best = k;
        }
        //
        let q = 0;
        while (q < np && path[pick[q]] !== path[k]) q++;
        if (q === np) {
          if (np === 8) return null;
          np++;
          pick[q] = k;
          sc[q] = s;
        } else if (s < sc[q]) {
          pick[q] = k;
          sc[q] = s;
        }
      }
      if (best < 0) return null;
      let same = np === nl;
      for (let q = 0; q < np && same; q++) same = pick[q] === last[q];
      if (!same) {
        //
        cur++;
        nl = np;
        last.set(pick);
        for (let i = 0; i < N; i++) {
          const j = map[i];
          let v = j < 0 ? 0 : 1;
          for (let q = 0; q < np && v; q++) v = (bits[pick[q] * stride + (j >> 3)] >> (j & 7)) & 1;
          out[i] = v;
        }
      }
      api.cell = cur;
      return out;
    },
  };
  return api;
}
