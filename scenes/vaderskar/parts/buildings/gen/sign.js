import { RX, RZ, chain, clamp, smooth, makeRng, noise2, scale3, mix3 } from '../core/geo.js';
import { faceN } from '../core/kit.js';
import { C, timber, plank, stone } from './chapel-geo.js';

const num = (v, d) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : d);

export function build(g, spec = {}, ctx = {}) {
  const lod = g.lod,
    R = makeRng(((ctx.seed || 7) | 0) + 11);
  let W = num(spec.w, 1.0),
    H = num(spec.h, 1.5);
  if (spec.id === 'sign6' && W === 1 && H === 1.5 && !spec.exact) {
    W = 0.68;
    H = 0.95;
  }
  W = clamp(W, 0.4, 2.0);
  H = clamp(H, 0.6, 2.4);
  const k = clamp(W, 0.6, 1.4);
  const ground = (x, z) => {
    const v = ctx.ground ? ctx.ground(x, z) : 0;
    return isFinite(v) ? v : 0;
  };
  const red = [0.52, 0.115, 0.072];
  const post = 0.095 * k;
  const bh = clamp(W * 0.72, 0.3, H * 0.65);
  const y1 = H - 0.05 * k,
    y0 = y1 - bh,
    hw = W / 2 - 0.03 * k;
  const gl = Math.min(ground(-hw, 0), 0.3),
    gr = Math.min(ground(hw, 0), 0.3);
  g.push(chain(RZ(0.012), RX(-0.01)));
  const paint = (s = 1) => {
    g.use('siding', scale3(red, s), 0.9);
    g.age = 0.6;
    g.x1 = R();
    g.x2 = 0.08;
    g.ao = 1;
  };
  for (const [s, gy] of [
    [-1, gl],
    [1, gr],
  ]) {
    const x = s * (hw - post / 2);
    paint(0.95);
    const yb = gy - 0.4;
    if (lod === 0) {
      timber(g, [x, yb, 0], [x, y1, 0], post, post, [0, 0, 1], {
        seg: 0.08,
        wob: 0.004,
        bev: 0.01,
        capA: false,
        edgeWear: 0.4,
        fn: (g, q, n, c0) => {
          const hgt = yb + q * (y1 - yb) - gy,
            nz = noise2(hgt * 9 + s * 5, n[0] * 2 + n[1] * 3);
          const bare = 1 - smooth(0.1 * k, 0.6 * k, hgt + (nz - 0.5) * 0.4 * k - (s > 0 ? 0.15 * k : 0));
          g.x2 = 0.15 + 0.85 * bare;
          g.col = mix3(c0, [0.36, 0.27, 0.19], bare * 0.85);
        },
      });
    } else g.bx(x - post / 2, yb, -post / 2, x + post / 2, y1, post / 2, { grain: 1, skip: 'yY' });
  }
  const ix0 = -hw + post,
    ix1 = hw - post;
  const nb = lod === 0 ? Math.max(3, Math.round(6 * k)) : 1,
    bw = (ix1 - ix0) / nb;
  for (let i = 0; i < nb; i++) {
    paint(0.9 + 0.15 * R());
    plank(
      g,
      ix0 + i * bw + (nb > 1 ? 0.002 : 0),
      y0 + 0.02,
      -0.015,
      ix0 + (i + 1) * bw - (nb > 1 ? 0.002 : 0),
      y1,
      0.01,
      { grain: 1, thin: 2, seg: 0.4, bev: 0.004 },
    );
  }
  const rail = 0.11 * k,
    side = 0.08 * k;
  paint(1.05);
  plank(g, ix0, y0, -0.03, ix1, y0 + rail, 0.04, { grain: 0, thin: 2, edgeWear: 0.4 });
  paint(0.85);
  plank(g, ix0, y1 - rail, -0.03, ix1, y1, 0.04, { grain: 0, thin: 2, edgeWear: 0.4 });
  if (lod < 2) {
    paint(0.97);
    plank(g, ix0, y0 + rail, 0.0, ix0 + side, y1 - rail, 0.035, { grain: 1, thin: 2, back: false });
    paint(0.97);
    plank(g, ix1 - side, y0 + rail, 0.0, ix1, y1 - rail, 0.035, { grain: 1, thin: 2, back: false });
  }
  if (lod === 0) {
    paint(0.85);
    for (const y of [y0 + 0.15 * k, y1 - 0.2 * k])
      plank(g, ix0, y, -0.04, ix1, y + 0.07, -0.015, { grain: 0, thin: 2 });
  }
  g.use('wood', [0.27, 0.21, 0.17], 0.9);
  g.age = 0.6;
  g.x1 = R();
  g.x2 = 0;
  timber(
    g,
    [-W / 2 - 0.01, H - 0.02 * k, 0.04],
    [W / 2 + 0.01, H - 0.016 * k, 0.04],
    0.2 * Math.max(k, 0.8),
    0.035 * Math.max(k, 0.8),
    [0, 1, -0.15],
    { seg: 0.15, wob: 0.004, bev: 0.007 },
  );
  g.use('wood', [0.07, 0.04, 0.03], 0.9);
  g.age = 0.4;
  g.ao = 0.5;
  plank(g, -hw, y1 - 0.03 * k, -0.04, hw, y1 + 0.02, 0.05, { grain: 0, thin: 1 });
  g.ao = 1;
  const m = 0.035 * W;
  const sx0 = ix0 + side + m,
    sx1 = ix1 - side - m,
    sy0 = y0 + rail + m,
    sy1 = y1 - rail - m;
  sheet(g, sx0, sy0, sx1, sy1, 0.016, R);
  g.pop();
  if (lod === 0) {
    g.use('stone', C.stone, 0.9);
    g.age = 0.7;
    stone(g, -hw + post / 2 + 0.09, gl, 0.06, 0.09, 0.06, 0.07, R, { ns: 8, nt: 6 });
    stone(g, hw - post / 2 - 0.08, gr, -0.07, 0.08, 0.05, 0.07, R, { ns: 8, nt: 6 });
  }
  g.anchor('sign', [0, (y0 + y1) / 2, 0.05], [0, 0, 1], { w: W });
  return { lodDist: [30, 90], maxDist: 400, noVolume: true };
}

function sheet(g, x0, y0, x1, y1, z, R) {
  const lod = g.lod,
    w = x1 - x0,
    h = y1 - y0;
  g.use('plain', [0.86, 0.86, 0.85], 0.55);
  g.x1 = 0.3;
  g.x2 = 0;
  g.age = 0.3;
  const curl = (u, v) => z + 0.01 * smooth(0.8, 1, u) * (1 - smooth(0, 0.2, v));
  const Q = (u0, v0, u1, v1, dz = 0.0015) => {
    const P = (u, v) => [x0 + u * w, y0 + v * h, curl(u, v) + dz];
    faceN(g, [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], [0, 0, 1]);
  };
  if (lod >= 1) {
    g.col = [0.85, 0.85, 0.84];
    faceN(
      g,
      [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ],
      [0, 0, 1],
    );
    return;
  }
  const n = 8,
    b = g.nv;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        v = j / n,
        e = Math.min(u, 1 - u, v, 1 - v);
      g.col = mix3([0.78, 0.77, 0.74], [0.88, 0.88, 0.88], smooth(0, 0.15, e));
      g.vert(x0 + u * w, y0 + v * h, curl(u, v), 0, 0, 1, u, v);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = b + j * (n + 1) + i;
      g.quadI(a, a + 1, a + n + 2, a + n + 1);
    }
  const ink = (c) => {
    g.col = c;
  };
  ink([0.55, 0.4, 0.37]);
  let u = 0.1;
  while (u < 0.62) {
    const nL = 3 + Math.floor(R() * 6);
    for (let i = 0; i < nL; i++) {
      Q(u, 0.84, u + 0.012, 0.885 - (R() < 0.6 ? 0.012 : 0));
      u += 0.018;
    }
    u += 0.025;
  }
  ink([0.64, 0.64, 0.63]);
  for (const [c0, c1, top] of [
    [0.08, 0.47, 0.74],
    [0.55, 0.9, 0.4],
  ]) {
    for (let v = top, i = 0; v > (c0 > 0.5 ? 0.22 : 0.1); v -= 0.045, i++) {
      if (i % 6 === 5) continue;
      const end = i % 6 === 4 ? c0 + (c1 - c0) * (0.3 + 0.5 * R()) : c1 - R() * 0.03;
      let a = c0;
      while (a < end - 0.02) {
        const l = Math.min(0.02 + R() * 0.06, end - a);
        Q(a, v, a + l, v + 0.016);
        a += l + 0.012;
      }
    }
  }
  ink([0.68, 0.73, 0.76]);
  Q(0.55, 0.47, 0.92, 0.76, 0.0012);
  ink([0.7, 0.7, 0.6]);
  const cx = 0.735,
    cy = 0.615,
    K = 14,
    c = g.vert(x0 + cx * w, y0 + cy * h, curl(cx, cy) + 0.002, 0, 0, 1);
  for (let i = 0; i <= K; i++) {
    const a = ((i % K) / K) * Math.PI * 2,
      r = 0.6 + 0.6 * noise2(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5);
    const uu = cx + Math.cos(a) * 0.13 * r,
      vv = cy + Math.sin(a) * 0.09 * r;
    g.vert(x0 + uu * w, y0 + vv * h, curl(uu, vv) + 0.002, 0, 0, 1);
  }
  for (let i = 0; i < K; i++) g.tri(c, c + 1 + i, c + 2 + i);
  g.use('iron', [0.3, 0.3, 0.3], 0.4);
  g.age = 0.2;
  for (const [uu, vv] of [
    [0.04, 0.95],
    [0.96, 0.95],
    [0.04, 0.05],
  ])
    g.bx(x0 + uu * w - 0.006, y0 + vv * h - 0.006, z, x0 + uu * w + 0.006, y0 + vv * h + 0.006, z + 0.008, {
      skip: 'z',
    });
}
