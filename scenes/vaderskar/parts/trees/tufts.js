import { LEAF, TWIG, hash, sat, cross, norm } from './gen/util.js';

export const TV = (() => {
  const o = [
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      e = i % 2 ? -0.42 : 0.42;
    o.push([Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]);
  }
  return o;
})();
export const NV = TV.length;
export const TB = TV.map((d) => {
  const ref = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  const r = norm(cross(ref, d));
  return { d, r, u: cross(d, r) };
});
export const TS = 64;

export const SH = 128;

export function shapeTiles(kit) {
  return kit.shapes.map((s) => {
    const t = new Float32Array(SH * SH * 4);
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < SH; x++) {
        let c = 0,
          h = 0,
          vn = 0,
          tn = 0;
        for (let k = 0; k < 4; k++) {
          const u = ((x + 0.25 + 0.5 * (k & 1)) / SH) * 2 - 1,
            v = (y + 0.25 + 0.5 * (k >> 1)) / SH;
          let r;
          if (s.kind === 'leaf' && s.texel) r = s.texel(u, v);
          else if (s.kind === 'needle') r = Math.abs(u) < 1 - v * v * 0.8 ? [0.5, 0, 0.5] : null;
          else r = u * u + (v * 2 - 1) ** 2 < 1 ? [0.5 + 0.5 * (1 - u * u), 0, 0.5] : null;
          if (r) {
            c++;
            h += r[0];
            vn += r[1];
            tn += r[2];
          }
        }
        const o = (y * SH + x) * 4;
        if (c) {
          t[o] = h / c;
          t[o + 1] = vn / c;
          t[o + 2] = tn / c;
          t[o + 3] = c / 4;
        } else {
          t[o] = 0.5;
          t[o + 2] = 0.5;
        }
      }
    return t;
  });
}

export function splitModule(kit, mod, target = 0.3, maxT = 6) {
  const L = mod.leaves,
    n = L.length / LEAF,
    T = mod.twigs,
    nt = T.length / TWIG;
  const C = new Float32Array(n * 3),
    A = new Float32Array(n);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const o = i * LEAF;
    for (let k = 0; k < 3; k++) C[i * 3 + k] = L[o + k] + L[o + 3 + k] * 0.5;
    const s = kit.shapes[L[o + 10]] || kit.shapes[0];
    A[i] = Math.hypot(L[o + 3], L[o + 4], L[o + 5]) * L[o + 9] * (s.fill ?? 0.7);
    area += A[i];
  }
  let groups = [Array.from({ length: n }, (_, i) => i)];
  const ext = (g) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const i of g)
      for (let k = 0; k < 3; k++) {
        const v = C[i * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  };
  if (n)
    for (;;) {
      if (groups.length >= maxT) break;
      let bi = -1,
        bs = target,
        be;
      groups.forEach((g, i) => {
        const e = ext(g),
          m = Math.max(...e);
        if (m > bs && g.length > 8) {
          bs = m;
          bi = i;
          be = e;
        }
      });
      if (bi < 0) break;
      const ax = be.indexOf(bs),
        g = groups[bi].sort((a, b) => C[a * 3 + ax] - C[b * 3 + ax]),
        h = g.length >> 1;
      groups.splice(bi, 1, g.slice(0, h), g.slice(h));
    }
  else groups = [];
  const tufts = groups.map((g) => {
    let c = [0, 0, 0],
      w = 0,
      tone = 0;
    for (const i of g) {
      const a = A[i] + 1e-9;
      w += a;
      for (let k = 0; k < 3; k++) c[k] += C[i * 3 + k] * a;
      tone += L[i * LEAF + 11] * a;
    }
    c = c.map((v) => v / w);
    const ds = g
      .map((i) => {
        const o = i * LEAF;
        return Math.max(
          Math.hypot(L[o] - c[0], L[o + 1] - c[1], L[o + 2] - c[2]),
          Math.hypot(L[o] + L[o + 3] - c[0], L[o + 1] + L[o + 4] - c[1], L[o + 2] + L[o + 5] - c[2]),
        );
      })
      .sort((a, b) => a - b);
    const r = Math.max(0.03, ds[Math.floor(ds.length * 0.97)] || 0.05);
    const seq = g.slice().sort((a, b) => a - b);
    g.sort((a, b) => hash(a, 7) - hash(b, 7));
    return { c, r, idx: g, seq, area: w, tone: tone / w, twigs: [] };
  });
  for (let i = 0; i < nt; i++) {
    const o = i * TWIG,
      m = [(T[o] + T[o + 4]) / 2, (T[o + 1] + T[o + 5]) / 2, (T[o + 2] + T[o + 6]) / 2];
    let b = null,
      bd = 1e9;
    for (const t of tufts) {
      const d = Math.hypot(m[0] - t.c[0], m[1] - t.c[1], m[2] - t.c[2]);
      if (d < bd) {
        bd = d;
        b = t;
      }
    }
    if (b) b.twigs.push(i);
  }
  return { tufts, area };
}

const OCC = Int8Array.from({ length: 24 }, (_, i) => {
  const k = i >> 1,
    a = k * 2.4,
    d = ((k < 6 ? 2.5 : 6) * TS) / 64;
  return Math.round((i & 1 ? Math.sin(a) : Math.cos(a)) * d);
});

export function bakeTuft(kit, mod, tiles, tuft, outA, outB, SS = 2, fat = 1) {
  const L = mod.leaves,
    T = mod.twigs,
    S = TS * SS,
    N = S * S;
  const zb = new Float32Array(N),
    g0 = new Float32Array(N * 3),
    g1 = new Float32Array(N * 4);
  const { c, r } = tuft,
    R = r * 1.05,
    zt = new Float32Array(TS * TS),
    ct = new Uint8Array(TS * TS);
  let covSum = 0;
  for (let v = 0; v < NV; v++) {
    const { d, r: rt, u: up } = TB[v];
    zb.fill(-1e9);
    const px = (x, y, z) => (((x * rt[0] + y * rt[1] + z * rt[2]) / R) * 0.5 + 0.5) * S;
    const py = (x, y, z) => (0.5 - ((x * up[0] + y * up[1] + z * up[2]) / R) * 0.5) * S;
    const pz = (x, y, z) => (x * d[0] + y * d[1] + z * d[2]) / R;
    const put = (x, y, z, nx, ny, nz, tone, wood, fruit) => {
      if (x < 0 || y < 0 || x >= S || y >= S) return;
      const i = y * S + x;
      if (z <= zb[i]) return;
      zb[i] = z;
      g0[i * 3] = nx;
      g0[i * 3 + 1] = ny;
      g0[i * 3 + 2] = nz;
      g1[i * 4] = tone;
      g1[i * 4 + 2] = wood;
      g1[i * 4 + 3] = fruit;
    };
    for (const i of tuft.idx) {
      const o = i * LEAF,
        bx = L[o] - c[0],
        by = L[o + 1] - c[1],
        bz = L[o + 2] - c[2],
        ax = L[o + 3],
        ay = L[o + 4],
        az = L[o + 5];
      let nx = L[o + 6],
        ny = L[o + 7],
        nz = L[o + 8];
      const w = L[o + 9] * fat,
        si = L[o + 10] | 0,
        tone = L[o + 11];
      const sh = kit.shapes[si] || kit.shapes[0];
      const x0 = px(bx, by, bz),
        y0 = py(bx, by, bz),
        z0 = pz(bx, by, bz);
      const ex = bx + ax * fat,
        ey = by + ay * fat,
        ez = bz + az * fat,
        x1 = px(ex, ey, ez),
        y1 = py(ex, ey, ez),
        z1 = pz(ex, ey, ez);
      const facing = nx * d[0] + ny * d[1] + nz * d[2];
      if (sh.kind === 'needle') {
        let mx = nx + d[0] * 0.3,
          my = ny + d[1] * 0.3,
          mz = nz + d[2] * 0.3;
        const ml = Math.hypot(mx, my, mz) || 1;
        mx /= ml;
        my /= ml;
        mz /= ml;
        const len = Math.hypot(x1 - x0, y1 - y0),
          steps = Math.max(1, Math.ceil(len));
        const wpx = (w / (2 * R)) * S;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          if (wpx < 1 && hash(i, s, v) > wpx * 1.3) continue;
          if (wpx > 1.5)
            put(((x0 + (x1 - x0) * t) | 0) + 1, (y0 + (y1 - y0) * t) | 0, z0 + (z1 - z0) * t, mx, my, mz, tone, 0, 0);
          put(
            (x0 + (x1 - x0) * t) | 0,
            (y0 + (y1 - y0) * t) | 0,
            z0 + (z1 - z0) * t,
            mx,
            my,
            mz,
            sat(tone + (t - 0.5) * 0.3),
            0,
            0,
          );
        }
        continue;
      }
      if (facing < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      let sx = ay * L[o + 8] - az * L[o + 7],
        sy = az * L[o + 6] - ax * L[o + 8],
        sz = ax * L[o + 7] - ay * L[o + 6];
      const sl = (Math.hypot(sx, sy, sz) || 1) / (w * 0.5);
      sx /= sl;
      sy /= sl;
      sz /= sl;
      let ux = px(bx + sx, by + sy, bz + sz) - x0,
        uy = py(bx + sx, by + sy, bz + sz) - y0;
      const uz = pz(bx + sx, by + sy, bz + sz) - z0;
      const vx = x1 - x0,
        vy = y1 - y0,
        vz = z1 - z0;
      const fruit = sh.kind === 'fruit' ? 1 : 0;
      if (fruit) {
        const l = Math.hypot(vx, vy) || 1;
        const hw = (w / (2 * R)) * S * 0.5;
        ux = (-vy / l) * hw;
        uy = (vx / l) * hw;
      }
      let det = ux * vy - uy * vx;
      const minw = 1.0;
      if (Math.abs(det) < minw * Math.hypot(vx, vy)) {
        const l = Math.hypot(vx, vy) || 1;
        ux = (-vy / l) * minw;
        uy = (vx / l) * minw;
        det = ux * vy - uy * vx;
      }
      if (Math.abs(det) < 1e-6) continue;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1) - Math.abs(ux))),
        xb = Math.min(S - 1, Math.ceil(Math.max(x0, x1) + Math.abs(ux)));
      const ya = Math.max(0, Math.floor(Math.min(y0, y1) - Math.abs(uy))),
        yb = Math.min(S - 1, Math.ceil(Math.max(y0, y1) + Math.abs(uy)));
      const tile = tiles[si] || tiles[0],
        id = 1 / det;
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const qx = x + 0.5 - x0,
            qy = y + 0.5 - y0;
          const a = (qx * vy - qy * vx) * id,
            b = (ux * qy - uy * qx) * id;
          if (a <= -1 || a >= 1 || b < 0 || b >= 1) continue;
          const ti = (((b * SH) | 0) * SH + (((a * 0.5 + 0.5) * SH) | 0)) * 4;
          if (tile[ti + 3] < 0.5) continue;
          const f = ((sh.fold || 0.1) * 2 * a) / (w * 0.5);
          let mx = nx - sx * f,
            my = ny - sy * f,
            mz = nz - sz * f;
          const ml = Math.hypot(mx, my, mz) || 1;
          put(x, y, z0 + uz * a + vz * b, mx / ml, my / ml, mz / ml, sat(tone + (tile[ti + 2] - 0.5) * 0.5), 0, fruit);
        }
    }
    for (const i of tuft.twigs) {
      const o = i * TWIG,
        bx = T[o] - c[0],
        by = T[o + 1] - c[1],
        bz = T[o + 2] - c[2],
        ex = T[o + 4] - c[0],
        ey = T[o + 5] - c[1],
        ez = T[o + 6] - c[2];
      const x0 = px(bx, by, bz),
        y0 = py(bx, by, bz),
        x1 = px(ex, ey, ez),
        y1 = py(ex, ey, ez),
        z0 = pz(bx, by, bz),
        z1 = pz(ex, ey, ez);
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0))),
        wpx = ((T[o + 3] + T[o + 7]) / (2 * R)) * S;
      for (let s = 0; s <= steps; s++) {
        if (wpx < 1 && hash(i, s, v + 50) > wpx) continue;
        const t = s / steps;
        put(
          Math.floor(x0 + (x1 - x0) * t),
          Math.floor(y0 + (y1 - y0) * t),
          z0 + (z1 - z0) * t,
          d[0],
          d[1],
          d[2],
          0.5,
          1,
          0,
        );
      }
    }
    const base = v * TS * TS * 4,
      M = TS * TS;
    for (let y = 0; y < TS; y++)
      for (let x = 0; x < TS; x++) {
        let n = 0,
          zz = 0;
        for (let k = 0; k < SS * SS; k++) {
          const z = zb[(y * SS + ((k / SS) | 0)) * S + x * SS + (k % SS)];
          if (z > -1e8) {
            n++;
            zz += z;
          }
        }
        zt[y * TS + x] = n ? zz / n : -9;
        ct[y * TS + x] = n;
      }
    for (let y = 0; y < TS; y++)
      for (let x = 0; x < TS; x++) {
        let n = 0,
          a0 = 0,
          a1 = 0,
          a2 = 0,
          b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0;
        const ti = y * TS + x;
        if (!ct[ti]) continue;
        const z0 = zt[ti];
        let occ = 0;
        for (let k = 0; k < 12; k++) {
          const xx = x + OCC[k * 2],
            yy = y + OCC[k * 2 + 1];
          if (xx < 0 || yy < 0 || xx >= TS || yy >= TS) continue;
          const q = yy * TS + xx;
          if (ct[q]) occ += (sat((zt[q] - z0) * 5) * ct[q]) / (SS * SS);
        }
        const open = sat(0.8 + 0.35 * z0 - (occ / 12) * 1.5);
        for (let k = 0; k < SS * SS; k++) {
          const i = (y * SS + ((k / SS) | 0)) * S + x * SS + (k % SS),
            z = zb[i];
          if (z < -1e8) continue;
          n++;
          a0 += g0[i * 3];
          a1 += g0[i * 3 + 1];
          a2 += g0[i * 3 + 2];
          b0 += g1[i * 4];
          b1 += open;
          b2 += g1[i * 4 + 2];
          b3 += g1[i * 4 + 3];
        }
        const o = base + (y * TS + x) * 4,
          q = 1 / (SS * SS);
        if (n) {
          const l = Math.hypot(a0, a1, a2) || 1,
            cv = n * q;
          outA[o] = ((a0 / l) * 0.5 + 0.5) * cv;
          outA[o + 1] = ((a1 / l) * 0.5 + 0.5) * cv;
          outA[o + 2] = ((a2 / l) * 0.5 + 0.5) * cv;
          outA[o + 3] = cv;
          outB[o] = b0 * q;
          outB[o + 1] = b1 * q;
          outB[o + 2] = b2 * q;
          outB[o + 3] = b3 * q;
          covSum += cv;
        }
      }
  }
  tuft.cover = covSum / (NV * TS * TS);
  tuft.sil = tuft.cover * 4 * R * R;
  tuft.R = R;
}
