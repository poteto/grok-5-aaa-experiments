import { MAT } from '../mats.js';
import { xfT, xfRY, xfMul, roundPath } from '../geo.js';
import { latheZ } from '../parts.js';
import { M, bx, nut, rivet, bar, rng, shade, PI, chain } from './kit.js';
import { covers } from './covers.js';
import * as C from './coverSpec.js';
const F = C.DECK;
const WOOD = [0.78, 0.68, 0.56],
  OLD = [0.6, 0.55, 0.5],
  NEW = [0.95, 0.84, 0.68];
const grainOf = (a, b, c) => (a > b ? (a > c ? 0 : 2) : b > c ? 1 : 2);
function wood(g, R, a, b, c, d, e, h, t = WOOD, bev = 0.005, sub = 1) {
  M.bare(g, shade(t, 0.8 + R() * 0.3), sub, Math.floor(R() * 250));
  bx(g, a, b, c, d, e, h, bev, { grain: grainOf(d - a, e - b, h - c) });
}
const iron = (g, c = 0.9, sub = 3) => {
  g.m(MAT.IRON, sub).tint(c, c * 0.97, c * 0.95);
};
export function crate(g, R, xa, xb, ya, yb, za, zb, o = {}) {
  const tone = o.tone || shade(WOOD, 0.85 + R() * 0.3),
    lod = g.lod,
    t = 0.022,
    faces = o.faces ?? 'xXzZ';
  M.bare(g, shade(tone, 0.55), 0, Math.floor(R() * 250));
  bx(g, xa + 0.03, ya, za + 0.03, xb - 0.03, yb - 0.01, zb - 0.03, 0);
  if (lod === 2 || o.core) {
    M.bare(g, tone, 0, 7);
    bx(g, xa + 0.01, ya, za + 0.01, xb - 0.01, yb, zb - 0.01, 0);
    return;
  }
  const H = yb - ya,
    n = Math.max(2, Math.round(H / (o.bw || 0.16))),
    bh = H / n,
    gap = o.gap ?? 0.006;
  const face = (key, L, xf) => {
    g.push(xf);
    const det = faces.includes(key) && lod === 0;
    if (det)
      for (let i = 0; i < n; i++)
        wood(
          g,
          R,
          0,
          ya + i * bh + gap / 2,
          -t - 0.02,
          L,
          ya + (i + 1) * bh - gap / 2,
          (o.flush ? -0.006 : -0.02) + (R() - 0.5) * 0.004,
          tone,
          0.004,
          0,
        );
    else wood(g, R, 0, ya, -t - 0.02, L, yb, o.flush ? -0.006 : -0.02, tone, 0, 0);
    if (faces.includes(key)) {
      const bw = Math.min(0.1, L / 5),
        bt = shade(tone, 0.88);
      wood(g, R, 0, ya, -0.02, bw, yb, 0, bt);
      wood(g, R, L - bw, ya, -0.02, L, yb, 0, bt);
      wood(g, R, bw, ya, -0.02, L - bw, ya + bw, 0, bt);
      wood(g, R, bw, yb - bw, -0.02, L - bw, yb, 0, bt);
      if (L > 1.3) wood(g, R, L / 2 - bw / 2, ya + bw, -0.02, L / 2 + bw / 2, yb - bw, 0, bt);
      if (det && o.brace !== false && H > 0.4) {
        const e = L > 1.3 ? L / 2 - bw / 2 : L - bw;
        M.bare(g, shade(bt, 0.95), 1, 31);
        bar(g, [bw + 0.03, ya + bw + 0.03, -0.011], [e - 0.03, yb - bw - 0.03, -0.011], 0.08, 0.018, [0, 0, 1]);
      }
      if (det && !o.flush) {
        iron(g, 0.8);
        for (const [u, s] of [
          [0, 1],
          [L, -1],
        ])
          for (const [y, v] of [
            [ya, 1],
            [yb, -1],
          ]) {
            bx(g, u, y, 0, u + s * 0.13, y + v * 0.035, 0.004, 0);
            bx(g, u, y, 0, u + s * 0.035, y + v * 0.13, 0.004, 0);
          }
        for (const u of [bw / 2, L - bw / 2])
          for (let i = 0; i < n; i += 1) nut(g, [u, ya + (i + 0.5) * bh, 0.001], [0, 0, 1], 0.007, false);
      }
    }
    g.pop();
  };
  face('Z', xb - xa, xfT(xa, 0, zb));
  face('z', xb - xa, xfMul(xfT(xb, 0, za), xfRY(PI)));
  face('X', zb - za, xfMul(xfT(xb, 0, zb), xfRY(PI / 2)));
  face('x', zb - za, xfMul(xfT(xa, 0, za), xfRY(-PI / 2)));
  if (lod === 0 && o.top !== false) {
    const m = Math.max(2, Math.round((zb - za) / 0.18));
    for (let i = 0; i < m; i++)
      wood(
        g,
        R,
        xa,
        yb - 0.025,
        za + (i * (zb - za)) / m + 0.003,
        xb,
        yb,
        za + ((i + 1) * (zb - za)) / m - 0.003,
        tone,
        0.003,
        0,
      );
  } else wood(g, R, xa, yb - 0.03, za, xb, yb, zb, tone, 0, 0);
}
function skids(g, R, xa, xb, y, zs, h = 0.1) {
  for (const z of zs) wood(g, R, xa, y, z - 0.06, xb, y + h, z + 0.06, OLD, 0.008);
}
function barrel(g, x, y, z, r, h, R) {
  const lod = g.lod,
    prof = [];
  const N = lod ? 4 : 8;
  const rad = (t) => r * (0.84 + 0.16 * Math.sin(PI * t));
  for (let i = 0; i <= N; i++) prof.push([rad(i / N), (h * i) / N]);
  g.at(x, y, z, () => {
    M.bare(g, shade([0.7, 0.58, 0.46], 0.8 + R() * 0.3), 1, Math.floor(R() * 200));
    g.lathe([...prof, [rad(1) - 0.02, h, 1], [rad(1) - 0.025, h - 0.03, 1], [0, h - 0.03]], 20);
    if (lod < 2) {
      iron(g, 0.85);
      for (const t of [0.08, 0.28, 0.72, 0.92])
        g.lathe(
          [
            [rad(t - 0.025) + 0.006, h * (t - 0.025)],
            [rad(t + 0.025) + 0.006, h * (t + 0.025)],
          ],
          20,
        );
    }
  });
}
function core(g, p, R) {
  if (p.t === 0 && p.lo) {
    M.bare(g, shade(OLD, 0.8), 0, 11);
    const e = 0.18;
    bx(g, p.lo[0] + e, p.lo[1], p.lo[2] + e, p.hi[0] - e, p.hi[1] - e, p.hi[2] - e, 0);
  }
}
function crib(g, R, xa, xb, w, h = C.CRIB) {
  if (g.lod === 2) {
    M.bare(g, OLD, 1, 3);
    bx(g, xa + 0.1, F, -w + 0.1, xb - 0.1, F + h, w - 0.1, 0);
    return;
  }
  const n = Math.max(2, Math.round((xb - xa) / 1.1)),
    t = h / 2;
  for (const z of [-w + 0.2, 0, w - 0.2])
    wood(g, R, xa + 0.02, F + t, z - 0.08, xb - 0.02, F + h, z + 0.08, [0.7, 0.6, 0.5], 0.01);
  for (let i = 0; i < n; i++) {
    const x = xa + 0.3 + (i * (xb - xa - 0.6)) / (n - 1);
    for (const d of [-0.11, 0.11])
      wood(
        g,
        R,
        x + d - 0.09,
        F,
        -w - 0.04,
        x + d + 0.09,
        F + t - 0.004,
        w + 0.04,
        i % 2 ? [0.7, 0.62, 0.52] : [0.62, 0.55, 0.48],
        0.01,
      );
  }
}
function machineBed(g, R, Mc) {
  const [xa, ya, za] = Mc[0].lo,
    [xb, yb, zb] = Mc[0].hi,
    lod = g.lod,
    e = 0.12;
  crib(g, R, xa, xb, zb);
  g.m(MAT.PAINT, 5, 12).tint(0.26, 0.27, 0.26);
  bx(g, xa + e, ya, za + e, xb - e, yb - 0.1, zb - e, 0.01);
  if (lod < 2) {
    iron(g, 0.9, 4);
    for (const s of [-1, 1]) {
      const z = s * (zb - e);
      bx(g, xa + e, ya, z - 0.03, xb - e, ya + 0.05, z + 0.03, 0.004);
      for (let x = xa + 0.3; x < xb - 0.2; x += 0.5) {
        bx(g, x - 0.03, ya + 0.05, z - 0.02, x + 0.03, yb - 0.12, z + 0.02, 0.004);
        if (!lod)
          for (const y of [0.12, 0.24]) for (const d of [0.15, 0.3]) rivet(g, [x + d, ya + y, z], [0, 0, s], 0.014);
      }
    }
    bx(g, xa + e - 0.03, ya, za + e, xa + e, ya + 0.05, zb - e, 0.004);
  }
  for (const p of Mc.slice(1)) core(g, p, R);
}
function frontLoad(g, R) {
  const lod = g.lod,
    xa = -3.05,
    xb = -1.75,
    y0 = F + 0.12,
    y1 = F + 1.3,
    w = 1.15;
  skids(g, R, xa - 0.05, xb + 0.05, F, [-0.9, 0, 0.9], 0.12);
  const cx = (xa + xb) / 2;
  g.m(MAT.PAINT, 5, 21).tint(0.2, 0.22, 0.21);
  bx(g, xa + 0.1, y0, -1.0, xb - 0.1, y0 + 0.14, 1.0, 0.01);
  M.paint(g, [0.22, 0.27, 0.24], 0, 5);
  g.at(cx, y0 + 0.6, 0.45, () => {
    latheZ(
      g,
      [
        [0, -0.2],
        [0.3, -0.2],
        [0.42, -0.1],
        [0.44, 0],
        [0.42, 0.1],
        [0.3, 0.2],
        [0.16, 0.24, 1],
        [0.16, 0.4, 1],
        [0.22, 0.4, 1],
        [0.22, 0.45, 1],
        [0, 0.45],
      ],
      28,
    );
    g.at(0.3, 0, 0, () =>
      g.lathe(
        [
          [0.13, 0],
          [0.13, 0.5, 1],
          [0.19, 0.5, 1],
          [0.19, 0.55, 1],
          [0, 0.55],
        ],
        18,
      ),
    );
  });
  bx(g, cx - 0.3, y0 + 0.14, 0.3, cx + 0.3, y0 + 0.4, 0.6, 0.02);
  M.paint(g, [0.3, 0.16, 0.12], 0, 6);
  g.at(cx, y0 + 0.6, -0.45, () => {
    latheZ(
      g,
      [
        [0, -0.45],
        [0.25, -0.45],
        [0.33, -0.38, 1],
        [0.33, 0.3, 1],
        [0.25, 0.38],
        [0.08, 0.4, 1],
        [0.08, 0.75],
        [0, 0.75],
      ],
      24,
    );
    if (!lod)
      for (let i = 0; i < 6; i++)
        latheZ(
          g,
          [
            [0.33, -0.3 + i * 0.1],
            [0.36, -0.29 + i * 0.1],
            [0.36, -0.27 + i * 0.1],
            [0.33, -0.26 + i * 0.1],
          ],
          24,
        );
  });
  bx(g, cx - 0.28, y0 + 0.14, -0.75, cx + 0.28, y0 + 0.35, -0.2, 0.02);
  const t = 0.025,
    tone = [0.9, 0.8, 0.66];
  if (lod === 2) {
    M.bare(g, shade(tone, 0.7), 0, 3);
    bx(g, xa, y0, -w, xb, y1, w, 0);
  } else {
    for (let y = y0; y < y1 - 0.05; y += 0.24) {
      for (const z of [-w, w - t]) wood(g, R, xa, y, z, xb, y + 0.13, z + t, tone, 0.004, 0);
      for (const x of [xa, xb - t]) wood(g, R, x, y, -w + t, x + t, y + 0.13, w - t, tone, 0.004, 0);
    }
    for (let x = xa; x < xb - 0.05; x += 0.26) wood(g, R, x, y1 - t, -w, x + 0.15, y1, w, tone, 0.004, 0);
    for (const s of [-1, 1]) {
      const z = s > 0 ? w : -w - t;
      for (const x of [xa, xb - 0.1]) wood(g, R, x, y0, z, x + 0.1, y1, z + t, shade(tone, 0.85));
      M.bare(g, shade(tone, 0.85), 1, 44);
      bar(g, [xa + 0.12, y0 + 0.1, z + t / 2], [xb - 0.12, y1 - 0.1, z + t / 2], 0.09, t, [0, 0, 1]);
    }
    for (const z of [-w, w - 0.1]) wood(g, R, xa - t, y0, z, xa, y1, z + 0.1, shade(tone, 0.85));
  }
  M.iron(g, 1, [0.8, 0.75, 0.7]);
  for (const x of [xa + 0.3, xb - 0.3])
    chain(
      g,
      [
        [x, F - 0.1, -1.46],
        [x, y1 + 0.015, -w - 0.02],
        [x, y1 + 0.015, w + 0.02],
        [x, F - 0.1, 1.46],
      ],
      0.09,
      0.01,
    );
  for (const [x, z, h] of [
    [-1.2, 0.85, 0.9],
    [-1.15, 0.2, 0.95],
    [-1.25, -0.5, 0.85],
    [-0.85, -1.0, 0.8],
  ])
    barrel(g, x, F, z, 0.3, h, R);
  wood(g, R, -0.85, F, -0.1, -0.75, F + 0.1, 1.2, OLD);
  if (lod < 2) {
    g.m(MAT.CLOTH, 5, 3).tint(0.42, 0.38, 0.34);
    g.tube(
      roundPath(
        [
          [-1.2, F - 0.07, -1.47],
          [-1.2, F + 0.6, -1.3],
          [-0.86, F + 0.6, -0.4],
          [-0.84, F + 0.6, 0.3],
          [-0.9, F + 0.6, 1.0],
          [-1.2, F + 0.6, 1.2],
          [-1.2, F - 0.07, 1.47],
        ],
        0.15,
        3,
      ),
      0.012,
      5,
    );
  }
}
function sillIron(g, c) {
  if (g.lod) return;
  const bay = (i) => (c.stakeX[i] + c.stakeX[i + 1]) / 2,
    clear = (x) => Math.abs(x - bay(0)) > 0.65 && Math.abs(x - bay(4)) > 0.65;
  for (const s of [-1, 1]) {
    const z = s * (c.hw + 0.03),
      Z = (d) => [Math.min(z, z + s * d), Math.max(z, z + s * d)];
    M.iron(g, 1, [0.75, 0.68, 0.62]);
    for (let x = c.x1 + 0.3; x < c.x0 - 0.2; x += 0.42)
      if (clear(x) && c.stakeX.every((k) => Math.abs(k - x) > 0.15)) {
        nut(g, [x, F - 0.16, z], [0, 0, s], 0.016);
        nut(g, [x + 0.21, F - 0.28, z], [0, 0, s], 0.014);
      }
    for (const x of [bay(1), bay(2), bay(3)]) {
      const [a, b] = Z(0.01);
      bx(g, x - 0.2, F - 0.26, a, x + 0.2, F - 0.17, b, 0.003);
      for (const d of [-0.14, -0.05, 0.05, 0.14])
        for (const y of [0.215]) nut(g, [x + d, F - y, z + s * 0.01], [0, 0, s], 0.014);
    }
    for (const [x, d] of [
      [c.x1, 1],
      [c.x0, -1],
    ]) {
      const [a, b] = Z(0.012);
      bx(g, x, F - 0.34, a, x + d * 0.12, F - 0.09, b, 0.003);
      for (const y of [0.14, 0.29]) nut(g, [x + d * 0.07, F - y, z + s * 0.012], [0, 0, s], 0.016);
    }
  }
}
export function heroMachinery(g, c) {
  const R = rng(88);
  sillIron(g, c);
  frontLoad(g, R);
  machineBed(g, R, C.MACHINE);
  crib(g, R, C.REAR[0].lo[0] + 0.22, C.REAR[2].hi[0] - 0.1, 0.86);
  {
    let ghost = null;
    const R2 = rng(311),
      FIT = [
        { n: 0, lo: [-11.297, 1.55, -0.154], hi: [-9.755, 1.958, 1.115] },
        { n: 1, lo: [-10.958, 1.55, -1.028], hi: [-9.825, 2.383, -0.205] },
        { n: 3, lo: [-10.557, 2, -0.764], hi: [-9.828, 2.756, 0.345] },
        { n: 4, lo: [-10.945, 2, 0.305], hi: [-10.305, 2.395, 0.845] },
        { n: 0, skid: 1, lo: [-11.32, 1.27, 0.94], hi: [-9.8, 1.55, 1.115] },
        { n: 0, skid: 1, lo: [-11.345, 1.27, -0.2], hi: [-11.17, 1.55, 0.94] },
      ];
    C.REAR.forEach((p, n) => {
      if (!p.lo || n > 2) return;
      const e = n === 2 ? 0.16 : n ? 0.08 : 0.05,
        sink = n === 2 ? g : (ghost ||= new g.constructor(g.lod));
      crate(
        sink,
        R,
        p.lo[0] + e,
        p.hi[0] - (n === 2 ? e : 0.15),
        p.lo[1],
        p.hi[1] - e - 0.06,
        p.lo[2] + (n ? 0.15 : 0),
        p.hi[2] - (n === 1 ? 0 : e),
        { faces: n === 2 ? 'ZX' : 'xZ', tone: n ? WOOD : [0.86, 0.74, 0.58], top: false },
      );
    });
    core(g, C.REAR[5], R);
    for (const f of FIT) {
      const [xa, ya, za] = f.lo,
        [xb, yb, zb] = f.hi;
      if (f.skid) {
        const hm = (ya + yb) / 2,
          alongX = xb - xa > zb - za,
          len = alongX ? xb - xa : zb - za,
          cnt = Math.max(1, Math.round(len / 0.5));
        wood(g, R2, xa, hm, za, xb, yb, zb, [0.56, 0.49, 0.41], 0.01);
        for (let i = 0; i < cnt; i++) {
          const c = (alongX ? xa : za) + ((i + 0.5) * len) / cnt,
            hw = Math.min(0.16, len / cnt / 2 - 0.03);
          if (alongX) wood(g, R2, c - hw, ya, za, c + hw, hm - 0.004, zb, [0.5, 0.45, 0.4], 0.01);
          else wood(g, R2, xa, ya, c - hw, xb, hm - 0.004, c + hw, [0.5, 0.45, 0.4], 0.01);
        }
        continue;
      }
      crate(g, R2, xa, xb, ya, yb, za, zb, {
        faces: 'xZ',
        tone: f.n ? [0.6, 0.52, 0.43] : [0.68, 0.58, 0.46],
        top: true,
        brace: yb - ya > 0.42,
        flush: true,
      });
    }
  }
  M.bare(g, shade(OLD, 0.75), 0, 9);
  bx(g, C.REAR[0].hi[0] - 0.3, C.REAR[0].lo[1], -0.9, C.REAR[2].hi[0] - 0.1, C.REAR[0].lo[1] + 0.3, 1.0, 0);
  covers(g, 2);
  (g.deck ||= []).push([-6.1, -3.4, 1.05], [-11.2, -8.3, 1.1], [-3.05, -0.7, 1.15]);
}
export function heroSacks(g, c, sack) {
  sillIron(g, c);
  const R = rng(31),
    col = [1, 0.95, 0.88];
  for (const S of [C.SACKS_A, C.SACKS_B]) {
    const p = S[0];
    g.m(MAT.CLOTH, 4, 1).tint(0.5, 0.48, 0.45);
    bx(g, p.lo[0] + 0.15, F, p.lo[2] + 0.2, p.hi[0] - 0.15, p.hi[1] - 0.2, p.hi[2] - 0.2, 0);
    if (g.lod < 2)
      for (const s of [-1, 1])
        for (let r = 0; r < 3; r++)
          for (let x = p.lo[0] + 0.45 + (r % 2) * 0.3; x < p.hi[0] - 0.3; x += 0.8)
            sack(g, [x, F + 0.12 + r * 0.23, s * (p.hi[2] - 0.12)], 0.4, 0.13, 0.22, (R() - 0.5) * 0.1, R, col, 1);
    if (g.lod < 2)
      for (const x of [p.lo[0] + 0.2, p.hi[0] - 0.2])
        for (let r = 0; r < 3; r++)
          for (let z = -0.45; z <= 0.5; z += 0.9)
            sack(g, [x, F + 0.12 + r * 0.23, z], 0.4, 0.13, 0.22, PI / 2, R, col, 1);
    core(g, S[S.length - 1], R);
    (g.deck ||= []).push([p.lo[0], p.hi[0], 1.1]);
  }
  covers(g, 7);
  (g.deck ||= []).push([-11.7, -10.8, 1.25]);
  if (g.lod < 2)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < (r < 3 ? 5 : 3); k++)
        sack(
          g,
          [
            -11.25 + (r % 2) * 0.05 + (R() - 0.5) * 0.1,
            F + 0.11 + r * 0.225,
            (k - (r < 3 ? 2 : 1)) * 0.52 + (R() - 0.5) * 0.05,
          ],
          0.42,
          0.14,
          0.26,
          (R() - 0.5) * 0.25,
          R,
          col,
          1 - r / 3,
        );
  else {
    g.m(MAT.CLOTH, 4, 2).tint(col);
    bx(g, -11.65, F, -1.25, -10.85, F + 0.8, 1.25, 0);
  }
  g.m(MAT.CLOTH, 5, 3).tint(0.42, 0.38, 0.34);
  for (const x of [-11.45, -11.05])
    g.tube(
      roundPath(
        [
          [x, F - 0.07, -1.47],
          [x, F + 0.66, -1.33],
          [x, F + 0.92, -0.74],
          [x, F + 0.92, 0.74],
          [x, F + 0.66, 1.33],
          [x, F - 0.07, 1.47],
        ],
        0.1,
        3,
      ),
      0.013,
      5,
    );
}
