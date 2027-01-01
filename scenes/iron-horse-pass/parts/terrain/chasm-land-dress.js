//
//
import { clamp, sat, ss, mix, noise, norm, cross, dot, mad } from './ledge/kit.js';
import { NS, rng } from './ledge/dress-rock.js';
import { CHASM } from '../../world/geo/chasm.js';
import { PLINTHS, plinthFrame } from './chasm-land-map.js';

//
const W = CHASM.towerW || [-14, -2],
  E = CHASM.towerE || [54, 67];
const ZONES = [
  [W[0] - 20, W[1] + 6, 8, 40],
  [E[0] - 6, E[1] + 23, 8, 40],
];

//
function drawn(G, Z) {
  const S = G.site,
    c = 0.5;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const s of [Z[0], Z[1]])
    for (const l of [Z[2] - 6, Z[3] + 6]) {
      const p = S.trackXZ(s, l);
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
  x0 -= 6;
  z0 -= 6;
  x1 += 6;
  z1 += 6;
  const nx = Math.ceil((x1 - x0) / c) + 1,
    nz = Math.ceil((z1 - z0) / c) + 1,
    H = new Float32Array(nx * nz).fill(-1e9);
  const V = new Float32Array(G.mesh.vb),
    I = G.mesh.ib,
    inv = 1 / c,
    U8 = new Uint8Array(G.mesh.vb),
    S8 = new Int8Array(G.mesh.vb);
  //
  const treads = [],
    seen = new Set();
  for (let v = 0; v < V.length; v += 8) {
    const w = v * 4;
    if (U8[w + 24] < 110 || S8[w + 19] >= 70) continue;
    const x = V[v],
      y = V[v + 1],
      z = V[v + 2];
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const key = (Math.floor(x / 1.5) * 512 + Math.floor(y / 1.5)) * 512 + Math.floor(z / 1.5);
    if (seen.has(key)) continue;
    seen.add(key);
    const nx_ = S8[w + 16] / 127,
      nz_ = S8[w + 18] / 127,
      l = Math.hypot(nx_, nz_) || 1;
    treads.push({ x, y, z, ux: -nx_ / l, uz: -nz_ / l, w: U8[w + 24] / 255 });
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 8;
    const ax0 = V[a],
      az0 = V[a + 2];
    if (ax0 < x0 || ax0 > x1 || az0 < z0 || az0 > z1) continue;
    const b = I[t + 1] * 8,
      d = I[t + 2] * 8;
    const ax = (ax0 - x0) * inv,
      az = (az0 - z0) * inv,
      bx = (V[b] - x0) * inv,
      bz = (V[b + 2] - z0) * inv,
      cx = (V[d] - x0) * inv,
      cz = (V[d + 2] - z0) * inv;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx))),
      j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
      j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const w0 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det,
          w1 = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -1e-3 || w1 < -1e-3 || w2 < -1e-3) continue;
        const y = w0 * V[a + 1] + w1 * V[b + 1] + w2 * V[d + 1],
          k = j * nx + i;
        if (y > H[k]) H[k] = y;
      }
  }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (H[k] < -1e8) H[k] = S.at(G.top, x0 + i * c, z0 + j * c);
    }
  const at = (x, z) => {
    const fx = clamp((x - x0) * inv, 0, nx - 1.001),
      fz = clamp((z - z0) * inv, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + nx] * (1 - u) + H[k + nx + 1] * u) * v;
  };
  return { at, H, nx, nz, x0, z0, c, treads };
}

export function dressTowers(G, Q, B, kit, K) {
  const S = G.site,
    L = G.light,
    R = rng(8123),
    N1 = noise(8124),
    out = (B.more = { plants: [], blocks: 0, groups: 0 });
  const amount = K.towers ?? 1;
  const power = (lo, hi, b = 2) => Math.pow(mix(Math.pow(lo, -b), Math.pow(hi, -b), R()), -1 / b);
  const trees = (G.ctx?.forest?.trees || []).filter((t) => !t.skip && S.inside(t.x, t.z));
  const foot = G.ctx?.works?.footprintAt;
  const grids = [];
  for (const Z of ZONES) {
    const D = drawn(G, Z);
    grids.push(D);
    const at = D.at;
    const near = trees.filter(
      (t) => t.x > D.x0 - 5 && t.z > D.z0 - 5 && t.x < D.x0 + D.nx * D.c + 5 && t.z < D.z0 + D.nz * D.c + 5,
    );
    const byTree = (x, z, r) => near.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < r * r);
    const ok = (x, z, y, r) => {
      const k = S.k(x, z);
      if (!G.has[k] || S.E[k] < 1.5 + r || y - S.WY[k] < 1.2) return false;
      if (Q.fd(x, z) < r + 1.5 || (foot && foot(x, z) > 0.1)) return false;
      return true;
    };
    //
    const feet = [],
      shelves = [];
    for (let s = Z[0]; s < Z[1]; s += 0.8)
      for (let l = Z[2]; l < Z[3]; l += 0.8) {
        const p = S.trackXZ(s + R() - 0.5, l + R() - 0.5),
          x = p[0],
          z = p[2],
          k = S.k(x, z);
        if (!G.has[k] || (S.Hold[k] > 0.6 && Math.abs(l) < 14)) continue;
        const y = at(x, z),
          lip = S.profAt(s < 26 ? Math.min(s, -3) : Math.max(s, 57));
        if (lip - y < 5 || y > -52) continue;
        const gx = (at(x + 0.75, z) - at(x - 0.75, z)) / 1.5,
          gz = (at(x, z + 0.75) - at(x, z - 0.75)) / 1.5,
          sl = Math.hypot(gx, gz);
        if (sl > 1.6) continue;
        let bx = at(x + 5, z) - at(x - 5, z),
          bz = at(x, z + 5) - at(x, z - 5);
        const bl = Math.hypot(bx, bz);
        if (bl < 2) continue;
        bx /= bl;
        bz /= bl;
        let rise = 0,
          back = 12;
        for (let d = 1; d <= 12; d += 1) {
          const h = at(x + bx * d, z + bz * d) - y;
          if (h > 2 && back === 12) back = d;
          if (h > rise) rise = h;
        }
        if (rise < 5) continue;
        let fall = 0,
          front = 10;
        for (let d = 1; d <= 8; d += 1) {
          const h = y - at(x - bx * d, z - bz * d);
          if (h > 1.5 && front === 10) front = d;
          if (h > fall) fall = h;
        }
        if (!ok(x, z, y, 0.5)) continue;
        const c = { x, y, z, gx, gz, sl, ux: bx, uz: bz, rise, fall, back, front, s, l };
        if (fall > 3 && front <= 5) {
          if (back <= 5) shelves.push(c);
        } else if (back <= 11 && rise > 10 && sl < 1.1) feet.push(c);
      }
    const put = (x, z, len, o = {}) => {
      const r = len / 2,
        y = at(x, z);
      if (!ok(x, z, y, r * 0.6) || byTree(x, z, r + 0.8)) return null;
      const e = Math.max(0.6, r * 0.8),
        gx = (at(x + e, z) - at(x - e, z)) / (2 * e),
        gz = (at(x, z + e) - at(x, z - e)) / (2 * e);
      if (Math.hypot(gx, gz) > (o.sl || 1.2)) return null;
      //
      let lo = y;
      for (let q = 0; q < 4; q++) {
        const a = q * 1.5708 + 0.6;
        lo = Math.min(lo, at(x + Math.cos(a) * r * 0.7, z + Math.sin(a) * r * 0.7));
      }
      if (y - lo > r * (o.hang || 1.1) + 0.3) return null;
      const k = S.k(x, z);
      if (B.pile[k] > y + r * 0.8) return null;
      const m = len > 3.2 ? NS + ((R() * (kit.length - NS)) | 0) : (R() * NS) | 0,
        M = kit[m];
      const sc = [r * R.r(0.9, 1.1), r * R.r(0.85, 1.2), r * R.r(0.9, 1.15)];
      const yaw = R() * 6.283,
        tum = 0.35;
      const up = norm([-gx * 0.6 + R.g() * tum, 1, -gz * 0.6 + R.g() * tum]);
      let ax = [Math.cos(yaw), 0, Math.sin(yaw)];
      ax = norm(mad(ax, up, -dot(ax, up)));
      const hh = M.ext[1] * sc[1] * 0.9,
        g = mix(y, lo, 0.4);
      const b = {
        x,
        y: g + hh * R.r(0.15, 0.5),
        z,
        r,
        m,
        sc,
        ax,
        up,
        az: cross(ax, up),
        g,
        gx,
        gz,
        hh,
        fresh: R() < 0.3 ? R.r(0.4, 0.8) : 0.1,
        seed: R(),
        tone: sat(0.15 + 0.6 * R()),
        grit: len < 1.3 ? 1 : 0,
        dmg: R.r(0.3, 0.7),
        near: len > 2 ? 1 : 0,
      };
      B.list.push(b);
      out.blocks++;
      const n = Math.ceil(r / S.cell);
      for (let j = -n; j <= n; j++)
        for (let i = -n; i <= n; i++)
          if (i * i + j * j <= n * n) {
            const kk = k + j * S.nx + i;
            if (kk >= 0 && kk < S.N) B.pile[kk] = Math.max(B.pile[kk], b.y + hh);
          }
      return b;
    };
    //
    const fans = [];
    const merit = (c) => c.rise * (0.6 + N1.n2(c.x / 14, c.z / 14)) * (c.back < 7 ? 1 : 0.6);
    const cand = feet.map((c) => [merit(c) + 4 * R(), c]).sort((a, b) => b[0] - a[0]);
    for (const [, c] of cand) {
      if (fans.length >= 7) break;
      if (c.back > 6 || fans.some((f) => Math.hypot(f.x - c.x, f.z - c.z) < 7)) continue;
      fans.push(c);
    }
    for (const f of fans) {
      const ax = f.x + f.ux * (f.back - 0.5),
        az = f.z + f.uz * (f.back - 0.5),
        reach = clamp(f.rise * 0.4, 6, 12),
        wide = R.r(4, 8);
      const spot = (u) => {
        const d = u * reach,
          w = R.g() * wide * (0.5 + 0.8 * u);
        return [ax - f.ux * d - f.uz * w, az - f.uz * d + f.ux * w];
      };
      const todo = [];
      for (let i = 0; i < 1 + ((R() * 3) | 0); i++) todo.push([R.r(0.5, 0.95), R.r(2.2, 3.4)]);
      for (let i = 0; i < 60 * amount; i++) {
        const len = power(0.6, 2.4, 1.8);
        todo.push([mix(R() * R(), 0.4 + 0.6 * R(), sat((len - 1) / 1.6)), len]);
      }
      for (const [u, len] of todo)
        for (let t = 0; t < 3; t++) {
          const [x, z] = spot(u);
          if (Math.abs(at(x, z) - f.y) < 6 && put(x, z, len)) break;
        }
    }
    //
    const used = [];
    const sh = shelves
      .map((c) => [R() + 0.5 * N1.n2(c.x / 9 + 30, c.y / 9) + 0.04 * Math.min(c.rise, 15), c])
      .sort((a, b) => b[0] - a[0]);
    for (const [, c] of sh) {
      if (used.length >= 10 * amount) break;
      if (used.some((q) => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < 6)) continue;
      used.push(c);
      const n = 5 + ((R() * 7) | 0),
        big = clamp((c.back + c.front) * 0.6, 1.5, 2.6);
      for (let i = 0, m = 0; i < n * 4 && m < n; i++) {
        const a = i ? R.g() * 2.5 : 0,
          b = i ? mix(-c.front * 0.4, c.back, 0.3 + 0.6 * R()) : 0,
          x = c.x - c.uz * a + c.ux * b,
          z = c.z + c.ux * a + c.uz * b;
        if (Math.abs(at(x, z) - c.y) < 1.5 && put(x, z, m ? power(0.6, big, 1.6) : big, { sl: 1.8, hang: 1.6 })) m++;
      }
    }
    //
    const tr = D.treads
      .filter((c) => {
        const k = S.k(c.x, c.z);
        return (
          S.S[k] > Z[0] &&
          S.S[k] < Z[1] &&
          S.Lat[k] > Z[2] &&
          c.y < -58 &&
          ok(c.x, c.z, c.y, 0.5) &&
          !byTree(c.x, c.z, 2.5)
        );
      })
      .map((c) => [c.w + 0.8 * N1.n2(c.x / 10 + 20, c.y / 8 + c.z / 10) + 0.5 * R(), c])
      .sort((a, b) => b[0] - a[0]);
    const held = [];
    const plant = (x, y, z, s, shrub, c, hue) =>
      out.plants.push({
        x,
        y: y - 0.12 * s,
        z,
        s,
        kind: shrub ? 0 : 1,
        hue: sat(hue + R.g() * 0.2),
        lx: -c.ux * 0.2,
        lz: -c.uz * 0.2,
        seed: R(),
        sun: L.sun(x - c.ux, y + s, z - c.uz),
        sky: sat(L.sky(x, z) * 1.3 + 0.1),
        ao: 0.7 + 0.3 * L.ao(x, y + 0.5, z, 0, 1, 0),
        bn: L.broad(x, z),
      });
    for (const [, c] of tr) {
      if (held.length >= 8 * amount) break;
      if (held.some((q) => Math.hypot(q.x - c.x, (q.y - c.y) * 1.5, q.z - c.z) < 8)) continue;
      held.push(c);
      const along = tr
        .filter(([, q]) => Math.abs(q.y - c.y) < 1.6 && Math.hypot(q.x - c.x, q.z - c.z) < 3.5)
        .map((q) => q[1]);
      const green = held.length % 2 !== 0,
        hue = sat(0.35 + 0.3 * L.sun(c.x - c.ux, c.y + 1, c.z - c.uz) + R.g() * 0.15);
      const n = green ? 7 + ((R() * 5) | 0) : 4 + ((R() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const q = along[(R() * along.length) | 0],
          a = R.g() * 0.8,
          x = q.x - q.uz * a,
          z = q.z + q.ux * a;
        if (green) {
          const shrub = i < 6;
          plant(x - q.ux * 0.1, q.y, z - q.uz * 0.1, shrub ? R.r(0.55, 0.95) : R.r(0.45, 0.7), shrub, q, hue);
          continue;
        }
        const r = 0.5 * (i ? power(0.7, 1.7, 1.5) : R.r(1.5, 2.2)),
          m = [2, 3, 6, 7, 9][(R() * 5) | 0],
          M = kit[m];
        const sc = [r * R.r(0.9, 1.2), r * R.r(0.9, 1.2), r * R.r(0.9, 1.1)],
          yaw = Math.atan2(q.ux, -q.uz) + R.g() * 0.5;
        const up = norm([-q.ux * 0.25 + R.g() * 0.3, 1, -q.uz * 0.25 + R.g() * 0.3]);
        let ax = [Math.cos(yaw), 0, Math.sin(yaw)];
        ax = norm(mad(ax, up, -dot(ax, up)));
        const hh = M.ext[1] * sc[1] * 0.9;
        B.list.push({
          x: x - q.ux * r * 0.25,
          y: q.y + hh * 0.1,
          z: z - q.uz * r * 0.25,
          r,
          m,
          sc,
          ax,
          up,
          az: cross(ax, up),
          g: q.y,
          gx: 0,
          gz: 0,
          hh,
          fresh: 0,
          seed: R(),
          tone: sat(0.05 + 0.4 * R()),
          dmg: R.r(0.3, 0.7),
          near: 0,
          grit: 0,
        });
        out.blocks++;
      }
      if (green) out.groups++;
    }
    //
    const clumps = [];
    const rank = (L2) =>
      L2.map((c) => [
        N1.n2(c.x / 11 + 70, c.z / 11 + c.y / 13) + 0.6 * R() - (c.y - S.WY[S.k(c.x, c.z)] < 2.5 ? 0.6 : 0),
        c,
      ]).sort((a, b) => b[0] - a[0]);
    for (const [gc, most] of [
      [rank(feet.filter((c) => c.back > 1 && c.back < 10)), 4],
      [rank(shelves), 6],
    ])
      for (const [, c] of gc) {
        if (clumps.length >= most * amount) break;
        if (clumps.some((q) => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < 7) || byTree(c.x, c.z, 3)) continue;
        clumps.push(c);
        const sun = L.sun(c.x, c.y + 1.5, c.z),
          hue = sat(0.35 + 0.3 * sun + R.g() * 0.15),
          nb = 5 + ((R() * 4) | 0),
          nt = nb + 4 + ((R() * 5) | 0);
        for (let i = 0, n = 0; i < nt * 4 && n < nt; i++) {
          const shrub = n < nb,
            a = R.g() * (shrub ? 2.2 : 3.2),
            b = mix(-Math.min(c.front, 3) * 0.6, Math.min(c.back, 4), 0.3 + 0.7 * R());
          const x = c.x - c.uz * a + c.ux * b,
            z = c.z + c.ux * a + c.uz * b,
            y = at(x, z);
          if (Math.abs(y - c.y) > 1.8 || !ok(x, z, y, 0.4) || B.pile[S.k(x, z)] > y + 0.5) continue;
          if (Math.hypot(at(x + 0.5, z) - at(x - 0.5, z), at(x, z + 0.5) - at(x, z - 0.5)) > 2.4) continue;
          const s = shrub ? (n ? R.r(0.55, 1.0) : R.r(0.9, 1.15)) : R.r(0.45, 0.75);
          out.plants.push({
            x,
            y: y - 0.12 * s,
            z,
            s,
            kind: shrub ? 0 : 1,
            hue: sat(hue + R.g() * 0.2),
            lx: -c.ux * 0.3,
            lz: -c.uz * 0.3,
            seed: R(),
            sun: L.sun(x - c.ux, y + s, z - c.uz),
            sky: sat(L.sky(x, z) * 1.3 + 0.1),
            ao: 0.7 + 0.3 * L.ao(x, y + 0.5, z, 0, 1, 0),
            bn: L.broad(x, z),
          });
          n++;
        }
      }
    out.groups += clumps.length;
    //
    for (const [s0, s1, hb, g, top, dir] of PLINTHS) {
      const F = plinthFrame(S, s0, s1, dir);
      if (F.sc < Z[0] - 10 || F.sc > Z[1] + 10) continue;
      const W2 = (a, b) => [F.c[0] + a * F.ux + b * F.vx, F.c[2] + a * F.uz + b * F.vz];
      //
      const lf = 2 * F.ha,
        lr = hb + 8,
        per = lf + lr;
      for (let t = 0; t < per; t += 0.7) {
        const tt = t + R() * 0.7,
          onF = tt < lf;
        let a = onF ? -F.ha + tt : F.ha,
          b = onF ? hb : hb - (tt - lf),
          na = onF ? 0 : 1,
          nb = onF ? 1 : 0;
        const ca = a - (F.ha - 3),
          cb = b - (hb - 3);
        if (ca > 0 && cb > 0) {
          const l = Math.hypot(ca, cb);
          na = ca / l;
          nb = cb / l;
          a = F.ha - 3 + na * 3.4;
          b = hb - 3 + nb * 3.4;
        }
        const drift = N1.n2(tt / 6 + F.sc, 5.5) + 0.4 * N1.n2(tt / 2 + F.sc, 9.1);
        if (drift < -0.25 && R() < 0.8) continue;
        const ox = na * F.ux + nb * F.vx,
          oz = na * F.uz + nb * F.vz;
        for (let q = 0; q < 2; q++) {
          const d = 0.5 + 4.5 * R() * R(),
            [x, z] = W2(a + na * d, b + nb * d),
            y = at(x, z),
            k = S.k(x, z);
          if (!G.has[k] || y < g - 7 || y > top + 1.2) continue;
          const gx = (at(x + 0.6, z) - at(x - 0.6, z)) / 1.2,
            gz = (at(x, z + 0.6) - at(x, z - 0.6)) / 1.2,
            sl = Math.hypot(gx, gz);
          if (sl > 2.6) continue;
          if (q === 0 && R() < 0.7) {
            const len = power(0.6, d < 2 ? 2.6 : 1.9, 1.6),
              r = len / 2;
            if (B.pile[k] > y + r * 0.5) continue;
            const lo = Math.min(y, at(x + ox * r * 0.7, z + oz * r * 0.7));
            if (y - lo > r * 1.8 + 0.4) continue;
            const m = (R() * NS) | 0,
              M = kit[m],
              sc = [r * R.r(1.0, 1.3), r * R.r(0.8, 1.1), r * R.r(0.8, 1.0)];
            const yaw = Math.atan2(ox, -oz) + R.g() * 0.5,
              up = norm([-gx * 0.5 + R.g() * 0.2, 1, -gz * 0.5 + R.g() * 0.2]);
            let ax = [Math.cos(yaw), 0, Math.sin(yaw)];
            ax = norm(mad(ax, up, -dot(ax, up)));
            const hh = M.ext[1] * sc[1] * 0.9,
              gy = mix(y, lo, 0.4);
            B.list.push({
              x,
              y: gy + hh * R.r(0.05, 0.35),
              z,
              r,
              m,
              sc,
              ax,
              up,
              az: cross(ax, up),
              g: gy,
              gx: gx * 0.5,
              gz: gz * 0.5,
              hh,
              fresh: 0,
              seed: R(),
              tone: sat(0.05 + 0.4 * R()),
              dmg: R.r(0.3, 0.7),
              near: 0,
              grit: 0,
            });
            out.blocks++;
            B.pile[k] = Math.max(B.pile[k], gy + hh);
          } else if (drift > -0.1) {
            const shrub = R() < 0.65,
              s = shrub ? R.r(0.6, 1.05) : R.r(0.5, 0.8),
              sun = L.sun(x + ox, y + s, z + oz);
            out.plants.push({
              x,
              y: y - 0.15 * s,
              z,
              s,
              kind: shrub ? 0 : 1,
              hue: sat(0.35 + 0.3 * sun + R.g() * 0.15),
              lx: ox * 0.2,
              lz: oz * 0.2,
              seed: R(),
              sun,
              sky: sat(L.sky(x, z) * 1.3 + 0.1),
              ao: 0.8,
              bn: L.broad(x, z),
            });
          }
        }
      }
      out.groups++;
    }
  }
  //
  for (let i = 0; i < B.list.length - out.blocks; i++) {
    const b = B.list[i];
    for (const D of grids)
      if (b.x > D.x0 + 2 && b.z > D.z0 + 2 && b.x < D.x0 + D.nx * D.c - 2 && b.z < D.z0 + D.nz * D.c - 2) {
        const d = D.at(b.x, b.z) - S.at(G.top, b.x, b.z);
        if (Math.abs(d) < 24 && Q.fd(b.x, b.z) > 3) {
          b.y += d;
          b.g += d;
        }
        break;
      }
  }
  //
  if (G.p4gorge) for (const p of out.plants) if (p.x > 30) p.hue *= 0.35;
  for (const [cx, cy, cz, r] of G.p4gorge?.grow || []) {
    const bn = L.broad(cx, cz),
      l = Math.hypot(bn[0], bn[2]) || 1,
      ox = bn[0] / l,
      oz = bn[2] / l,
      sun = 0.6 * L.sun(cx + ox, cy + 1.5, cz + oz),
      hue = sat(0.12 + R.g() * 0.1);
    for (let i = 0; i < 12; i++) {
      const shrub = i < 5,
        a = R.g() * r * 1.1,
        b = R.g() * r * 0.4,
        x = cx - oz * a + ox * b,
        z = cz + ox * a + oz * b;
      const g = S.at(G.top, x, z),
        y = Math.abs(g - cy) < 1.5 ? g : cy;
      if (Math.abs(g - cy) > 2.5 && i) continue;
      const fall = 1 - 0.45 * sat(Math.abs(a) / (r * 1.5)),
        s = (shrub ? (i ? R.r(0.9, 1.4) : R.r(1.4, 1.8)) : R.r(0.7, 1.1)) * fall;
      out.plants.push({
        x,
        y: y - 0.2 * s,
        z,
        s,
        kind: shrub ? 0 : 1,
        hue: sat(hue + R.g() * 0.12),
        lx: ox * 0.25,
        lz: oz * 0.25,
        seed: R(),
        sun,
        sky: sat(L.sky(x, z) * 1.3 + 0.1),
        ao: 0.7,
        bn,
      });
    }
    out.groups++;
  }
  return out;
}
