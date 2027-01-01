import { Geo, xfBasis } from '../../model/geo.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { K, DOME, barrelR } from '../../hero/locoMap.js';
import { MAT } from '../../model/mats.js';
import { P, set, paint, iron, steel, brass, copper, nut, head, along, union, oilCup } from '../../model/locoKit.js';
export const WK = { fit: 90, valve: 91, patch: 92 };
const code = (h) => Math.max(0, Math.min(63, Math.round(Math.log2(h / 0.01) * 6.5)));
const pack = (o, h) => 1024 + 32 * code(h) + 16 + o;
const SKIP = new Set([
  92,
  K.shell,
  K.fire,
  K.stay,
  K.seam,
  K.letter,
  K.lining,
  K.dome,
  K.door,
  K.ring,
  K.pump,
  K.cool,
  K.tank,
  K.deck,
  K.lube,
  K.band,
]);
const OK = new Set([0, 1, 2, 3, 8, 17, 21]);
function frames(g, v) {
  const { P: X, N, M, B, UV, A2, E } = g,
    I = g.idx.a,
    nv = g.nv;
  const ok = (i) => {
    const m = M[i * 4],
      t = M[i * 4 + 2];
    if (!OK.has(m) || SKIP.has(t) || B[i * 2 + 1]) return false;
    if (v === 0) {
      if (B[i * 2] !== 0) return false;
      if (X[i * 3 + 1] < L.runY - 0.1 && t !== 19 && m !== 1) return false;
      if (m === 0 && M[i * 4 + 1] !== 2) return false;
    }
    return true;
  };
  const par = new Int32Array(nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const area = new Float32Array(nv);
  for (let t = 0; t < g.idx.n; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!ok(a)) continue;
    for (const q of [a, b, c]) if (par[q] < 0) par[q] = q;
    const ra = find(a);
    par[find(b)] = ra;
    par[find(c)] = ra;
  }
  for (let t = 0; t < g.idx.n; t += 3) {
    const a = I[t];
    if (par[a] < 0) continue;
    const b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      o = a * 3;
    const ux = X[b] - X[o],
      uy = X[b + 1] - X[o + 1],
      uz = X[b + 2] - X[o + 2],
      wx = X[c] - X[o],
      wy = X[c + 1] - X[o + 1],
      wz = X[c + 2] - X[o + 2];
    area[find(a)] += 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  const head_ = new Int32Array(nv).fill(-1),
    next = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    if (par[i] < 0) continue;
    const r = find(i);
    next[i] = head_[r];
    head_[r] = i;
  }
  for (let r = 0; r < nv; r++) {
    if (head_[r] < 0 || area[r] < 0.002) continue;
    const i0 = head_[r],
      nx = N[i0 * 3],
      ny = N[i0 * 3 + 1],
      nz = N[i0 * 3 + 2];
    let flat = true,
      cnt = 0;
    for (let i = i0; i >= 0; i = next[i]) {
      cnt++;
      if (N[i * 3] * nx + N[i * 3 + 1] * ny + N[i * 3 + 2] * nz < 0.995) {
        flat = false;
        break;
      }
    }
    if (!flat || cnt < 4) continue;
    let ux, uy, uz;
    if (Math.abs(ny) > 0.9) {
      ux = 1;
      uy = 0;
      uz = 0;
    } else {
      const l = Math.hypot(nx, nz);
      ux = nz / l;
      uy = 0;
      uz = -nx / l;
      if (ux < -0.5) {
        ux = -ux;
        uz = -uz;
      }
    }
    const vx = ny * uz - nz * uy,
      vy = nz * ux - nx * uz,
      vz = nx * uy - ny * ux,
      sg = (Math.abs(ny) > 0.9 ? vz : vy) < 0 ? -1 : 1;
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (let i = i0; i >= 0; i = next[i]) {
      const x = X[i * 3],
        y = X[i * 3 + 1],
        z = X[i * 3 + 2],
        u = x * ux + y * uy + z * uz,
        w = sg * (x * vx + y * vy + z * vz);
      UV[i * 2] = u;
      UV[i * 2 + 1] = w;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (w < v0) v0 = w;
      if (w > v1) v1 = w;
    }
    const hu = (u1 - u0) / 2,
      hv = (v1 - v0) / 2;
    if (hu < 0.012 || hv < 0.012 || area[r] < 0.9 * 4 * hu * hv) continue;
    for (let i = i0; i >= 0; i = next[i]) {
      UV[i * 2] = pack(UV[i * 2] - u0 - hu, hu);
      UV[i * 2 + 1] = pack(UV[i * 2 + 1] - v0 - hv, hv);
    }
  }
}
const onB = (s, a, off = 0) => {
  const r = barrelR(s) + off;
  return [-s, L.boilerY + Math.cos(a) * r, Math.sin(a) * r];
};
const nB = (a) => [0, Math.cos(a), Math.sin(a)];
const onFrame = (g, s, a, off, fn) =>
  g.with(xfBasis([1, 0, 0], nB(a), [0, -Math.sin(a), Math.cos(a)], onB(s, a, off)), fn);
const collar = (g, p, d, r, w = 0.02) =>
  along(g, p, d, () =>
    g.lathe(
      [
        [r, -w],
        [r + 0.008, -w + 0.003, 1],
        [r + 0.008, w - 0.003, 1],
        [r, w],
      ],
      12,
    ),
  );
function handwheel(g, p, d, r) {
  along(g, p, d, () => {
    steel(g, 1, K.key);
    g.cyl(0.01, 0, 0.08, 6);
    iron(g, WK.valve);
    g.lathe(
      [
        [r - 0.012, 0.075],
        [r, 0.075, 1],
        [r + 0.004, 0.083],
        [r, 0.091, 1],
        [r - 0.012, 0.091, 1],
        [r - 0.012, 0.075],
      ],
      18,
    );
    g.box([0, 0.083, 0], [r * 2, 0.01, 0.012], 0);
    g.box([0, 0.083, 0], [0.012, 0.01, r * 2], 0);
    brass(g);
    g.cyl(0.016, 0.07, 0.1, 6, { minSeg: 6 });
  });
}
function globe(g, p, d, r, wd = [0, 0, 1]) {
  brass(g);
  along(g, p, d, () => {
    g.lathe(
      [
        [r * 0.6, -r * 1.5],
        [r * 0.9, -r * 1.4, 1],
        [r * 0.9, -r, 1],
        [r * 0.7, -r * 0.9],
        [r * 1.15, 0],
        [r * 0.7, r * 0.9],
        [r * 0.9, r, 1],
        [r * 0.9, r * 1.4, 1],
        [r * 0.6, r * 1.5],
      ],
      12,
    );
  });
  along(g, p, wd, () => {
    g.cyl(r * 0.6, 0, r * 1.5, 8);
    g.cyl(r * 0.75, r * 1.4, r * 1.9, 6, { minSeg: 6 });
  });
  handwheel(g, [p[0] + wd[0] * r * 1.8, p[1] + wd[1] * r * 1.8, p[2] + wd[2] * r * 1.8], wd, r * 1.6);
}
function clip(g, s, y, z, r) {
  const R = barrelR(s),
    zs = Math.sqrt(Math.max(R * R - (y - L.boilerY) ** 2, 0.01));
  iron(g, WK.fit);
  collar(g, [-s, y, z], [1, 0, 0], r, 0.018);
  g.boxMM([-s - 0.018, y - 0.012, zs - 0.02], [-s + 0.018, y + 0.012, z], 0.003);
  g.boxMM([-s - 0.04, y - 0.05, zs - 0.02], [-s + 0.04, y + 0.05, zs + 0.012], 0.004);
  iron(g, K.nut);
  for (const e of [-1, 1]) head(g, [-s, y + e * 0.032, zs + 0.012], [0, 0, 1], 0.011, 0.8, 6);
}
function sheetOn(g, s0, s1, a0, a1, off, mat, k, pitch = 0.08) {
  const at = (u, v, o = off) => onB(s0 + (s1 - s0) * u, a0 + (a1 - a0) * v, o);
  set(g, mat, 0, k);
  g.grid(4, 6, (u, v) => at(u, v), { uv: (u, v) => [u, v] });
  const rim = (f, n, out) => {
    for (let i = 0; i < n; i++) {
      const [u0, v0] = f(i / n),
        [u1, v1] = f((i + 1) / n);
      g.face(at(u0, v0), at(u1, v1), at(u1, v1, -0.01), at(u0, v0, -0.01), out(a0 + ((a1 - a0) * (v0 + v1)) / 2));
    }
  };
  rim(
    (t) => [0, t],
    6,
    () => [1, 0, 0],
  );
  rim(
    (t) => [1, t],
    6,
    () => [-1, 0, 0],
  );
  rim(
    (t) => [t, 0],
    2,
    (a) => [0, Math.sin(a), -Math.cos(a)],
  );
  rim(
    (t) => [t, 1],
    2,
    (a) => [0, -Math.sin(a), Math.cos(a)],
  );
  iron(g, K.nut);
  const m = 0.025,
    nu = Math.max(1, Math.round((s1 - s0 - 2 * m) / pitch)),
    nv = Math.max(1, Math.round((a1 - a0 - 2 * m) / pitch));
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      if (i && j && i < nu && j < nv) continue;
      const s = s0 + m + ((s1 - s0 - 2 * m) * i) / nu,
        a = a0 + m + ((a1 - a0 - 2 * m) * j) / nv;
      head(g, onB(s, a, off), nB(a), 0.011, 0.7, 6);
    }
}
function fittings(g) {
  sheetOn(g, 6.84, 7.12, 1.2, 1.54, 0.014, MAT.JACKET, WK.patch);
  sheetOn(g, 8.1, 8.5, 1.42, 1.74, 0.014, MAT.JACKET, WK.patch);
  sheetOn(g, 3.25, 3.8, 1.38, 1.62, 0.01, MAT.SMOKEBOX, WK.patch, 0.09);
  {
    const x = -(L.sbFront + 0.75),
      z = L.smokeboxR,
      y = 2.98,
      w = 0.19,
      h = 0.1;
    iron(g, WK.fit);
    for (const e of [-1, 1]) {
      g.boxMM([x - w, y + e * h - 0.008, z - 0.02], [x + w, y + e * h + 0.008, z + 0.012], 0.003);
      g.boxMM([x + e * w - 0.008, y - h, z - 0.02], [x + e * w + 0.008, y + h, z + 0.012], 0.003);
    }
  }
  const y = L.runY + 0.012,
    zo = 1.426;
  for (let s = 4.7; s < 12; s += 2.4) {
    set(g, MAT.PAINT, 1, 19);
    g.boxMM([-s - 0.09, y - 0.095, zo - 0.004], [-s + 0.09, y - 0.01, zo + 0.008], 0.003);
    iron(g, K.nut);
    for (const a of [-0.055, 0.055])
      for (const b of [0.032, 0.072]) head(g, [-s + a, y - b, zo + 0.008], [0, 0, 1], 0.012, 0.7, 6);
  }
  for (let s = L.sbFront + 0.5; s < L.cabFront - 0.1; s += 1.2) {
    iron(g, K.nut);
    for (const e of [-0.04, 0.04]) nut(g, [-s + e, y - 0.05, zo], [0, 0, 1], 0.014);
  }
  for (let s = L.sbFront + 0.4; s < L.barrelBack; s += 1.05) {
    const R = barrelR(s),
      zb = Math.sqrt(R * R - 0.09);
    iron(g, WK.fit);
    along(g, [-s, 3.28, zb - 0.01], [0, 0, 1], () =>
      g.lathe(
        [
          [0.045, 0],
          [0.045, 0.018, 1],
          [0.022, 0.035],
          [0.014, 0.06],
        ],
        12,
      ),
    );
  }
  for (const s of [5.45, 6.95, 8.1, 9.4]) {
    onFrame(g, s, 1.0, 0, () => {
      iron(g, WK.fit);
      g.box([0, 0.02, 0], [0.04, 0.05, 0.03], 0.004);
      g.box([0, 0.006, 0], [0.06, 0.014, 0.14], 0.003);
      collar(g, [0, 0.06, 0], [1, 0, 0], 0.028);
      iron(g, K.nut);
      for (const e of [-1, 1]) head(g, [0, 0.013, e * 0.05], [0, 1, 0], 0.011, 0.8, 6);
    });
    const z = s < L.cone0 ? 0.92 : s < L.cone1 ? 0.92 + (0.06 * (s - L.cone0)) / (L.cone1 - L.cone0) : 0.98,
      r = barrelR(s + 0.3),
      zs = Math.sqrt(r * r - 0.54 * 0.54);
    iron(g, WK.fit);
    g.boxMM([-s - 0.315, 3.478, zs - 0.02], [-s - 0.285, 3.557, z + 0.02], 0.004);
    iron(g, K.nut);
    nut(g, [-s - 0.3, 3.517, z + 0.02], [0, 0, 1], 0.011, { washer: false });
  }
  for (const [s, z] of [
    [5.95, 1.01],
    [7.0, 1.037],
    [7.7, 1.055],
    [8.15, 1.06],
    [9.75, 1.06],
  ])
    clip(g, s, 2.6, z, 0.022);
  brass(g);
  union(g, P(7.55, 2.6, 1.05), [1, 0, 0], 0.022);
  union(g, P(8.35, 2.6, 1.06), [1, 0, 0], 0.022);
  globe(g, onB(6.45, 1.0, 0.06), [1, 0, 0], 0.042, nB(1.25));
  globe(g, P(6.75, 2.6, 1.03), [1, 0, 0], 0.036);
  iron(g, K.clamp);
  for (const yy of [2.4, 2.8, 3.1]) collar(g, P(11.85, yy, 1.115), [0, 1, 0], 0.045, 0.014);
  {
    const x = -(L.cyl - 0.05);
    iron(g, K.flange);
    along(g, [x, 2.5, 0.86], [0, -0.15, 1], () => {
      g.lathe(
        [
          [0.12, -0.06],
          [0.19, -0.05, 1],
          [0.19, 0.0, 1],
          [0.12, 0.03],
        ],
        20,
      );
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 6.283;
        head(g, [Math.cos(a) * 0.165, 0, Math.sin(a) * 0.165], [0, 1, 0], 0.014, 0.9, 6);
      }
    });
    iron(g, K.clamp);
    collar(g, [x, 2.27, 1.08], [0, 1, -0.15], 0.12, 0.018);
  }
  copper(g);
  for (let k = 0; k < 2; k++) {
    const o = k * 0.045;
    g.pipe(
      [
        P(4.62, 2.3 + o, 1.2),
        P(4.5, 2.3 + o, 1.06),
        P(3.5 - o, 2.3 + o, 1.06),
        P(3.4 - o, 2.3 + o, 1.3),
        P(3.4 - o, 2.1, 1.3),
      ],
      0.011,
      0.06,
      6,
    );
  }
  iron(g, WK.fit);
  for (const s of [3.6, 4.3]) {
    g.boxMM([-s - 0.015, 2.28, 0.75], [-s + 0.015, 2.37, 1.08], 0.004);
  }
  {
    const x = -L.sandDome,
      t = L.boilerY + L.boilerR + DOME.h;
    iron(g, WK.fit);
    g.pipe(
      [
        [x - 0.3, t - 0.06, 0.1],
        [x - 0.3, t + 0.06, 0.1],
        [x - 0.12, t + 0.1, 0.1],
        [x - 0.12, t - 0.01, 0.1],
      ],
      0.013,
      0.04,
      6,
    );
  }
  for (let i = 0; i < 4; i++) {
    const s = 5.75 + 0.16 - i * 0.105;
    brass(g);
    union(g, [-s, L.runY + 0.3, 1.32], [0, 1, 0], 0.014);
  }
  {
    const py = L.runY + 0.36,
      pz = 1.26;
    oilCup(g, P(9.1, py + 0.115, pz), 0.025);
    iron(g, K.nut);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      head(g, [-8.94, py + Math.cos(a) * 0.1, pz + Math.sin(a) * 0.1], [1, 0, 0], 0.013, 0.9, 6);
    }
  }
}
export function finish(g, v, l) {
  if (globalThis.WEAR_BAKE || globalThis.HERO_BAKE || l > 1) return;
  if (v === 0 && l === 0) {
    const f = new Geo(l);
    f.setBone(0);
    f.ao(0.8);
    fittings(f);
    g.append(f);
  }
  frames(g, v);
}
