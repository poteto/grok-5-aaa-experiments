import {
  T,
  RY,
  RX,
  RZ,
  chain,
  frame,
  xf,
  xfd,
  clamp,
  lerp,
  makeRng,
  scale3,
  toCol,
  norm,
  sub,
  add,
  mad,
  cross,
  len,
  dot,
} from '../../core/geo.js';
import { PAL, deckBoards, railing as kitRailing } from '../../core/kit.js';
import { DM, enc } from './ids.js';
import { poly, sweep, extrude, rectP, alongX, stone } from './shape.js';
import { tint, cbox } from './found.js';

const IRON = [0.045, 0.045, 0.046];
function clean(g) {
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.ext = 0;
  g.ao = 1;
  g.x2 = 0;
  g.uo = 0;
  g.vo = 0;
}
function metal(g, col = IRON, bare = 0.2, wear = 0.2) {
  g.use(DM.metal, col, 1, bare);
  g.x2 = wear;
  g.ext = 0;
  g.aux = 0.5;
}
function wood(g, mat, col) {
  g.use(mat, col, 0.8);
  g.x2 = 0;
  g.aux = 0;
}
const K = { keepUV: true, skip: '' };

export function steps(next, g, x, y, w, groundAt, o = {}) {
  const lod = g.lod;
  if (lod >= 2) return next(g, x, y, w, groundAt, o);
  const st = g.state(),
    R = makeRng((o.seed ?? 9) * 3 + 7),
    fine = lod === 0;
  const H = g.house,
    P = H && H.P;
  clean(g);
  g.age = o.age ?? 0.6;
  const land = o.landing ?? 0.9,
    tread = 0.28;
  let gy = groundAt(x, land + 0.6),
    n = Math.max(1, Math.round((y - gy) / 0.18));
  gy = groundAt(x, land + n * tread);
  n = clamp(Math.round((y - gy) / 0.18), 1, 14);
  const rh = (y - gy) / n,
    hw = w / 2;
  if (o.kind === 'stone') {
    const granite = !o.mat && P && (P.foundKind || P.found) !== 'concrete';
    const col = toCol(o.col || (granite ? [0.2, 0.19, 0.175] : PAL.concrete));
    for (let i = 0; i < n; i++) {
      const z0 = i ? land + (i - 1) * tread - 0.04 : 0,
        z1 = land + i * tread,
        top = y - i * rh,
        gr = Math.min(gy, groundAt(x, z1));
      if (granite) {
        g.use(DM.stone, col, 1, 0);
        g.x2 = 0.3;
        if (top - gr > rh + 0.05) {
          tint(g, scale3(col, 0.85), R);
          g.push(T(x, (gr - 0.3 + top - rh) / 2, (z0 + z1) / 2 - 0.03));
          stone(g, hw - 0.03, (top - rh - gr + 0.3) / 2, (z1 - z0) / 2, R, {
            kind: 'split',
            gnd: -(top - rh - gr - 0.3) / 2 - 0.3,
            top: 2,
          });
          g.pop();
        }
        const parts = i === 0 && w > 1.3 ? 2 : 1,
          cut = x + R.jit(0.15);
        for (let k = 0; k < parts; k++) {
          const a = k ? cut : x - hw,
            b = k < parts - 1 ? cut : x + hw,
            hh = Math.max(rh, 0.16) / 2 + 0.01;
          tint(g, col, R, 0.12);
          g.push(chain(T((a + b) / 2, top - hh + 0.005, (z0 + z1) / 2), RY(R.jit(0.015))));
          stone(g, (b - a) / 2, hh, (z1 - z0) / 2 + 0.02, R, {
            kind: 'slab',
            gnd: gr - (top - hh),
            top: 3,
            back: false,
            deep: 0.7,
          });
          g.pop();
        }
      } else {
        g.use(DM.concrete, col, 1, 0);
        g.x1 = ((o.seed ?? 9) * 0.137) % 1;
        g.x2 = 0.35;
        const base = gr - 0.4;
        cbox(g, x - hw, base, z0, x + hw, top - 0.025, z1 - 0.02, gr, top + 0.1, 'yzY');
        cbox(g, x - hw, top - 0.04, z0, x + hw, top, z1, gr, top + 0.5, 'yz');
        if (fine) {
          g.ao = 0.6;
          cbox(g, x - hw, top - 0.04, z1 - 0.02, x + hw, top - 0.039, z1, gr, top, 'xXzZY');
          g.ao = 1;
        }
      }
    }
    if (o.rail && n > 2) {
      metal(g, IRON, 0.3, 0.35);
      const px = x + hw - 0.08,
        za = Math.max(0.15, land - 0.5),
        zb = land + (n - 1.5) * tread,
        yb = y - (n - 1) * rh;
      g.tube(
        [
          [px, y, za],
          [px, y + 0.9, za],
          [px, y + 0.9, land - 0.1],
          [px, yb + 0.9, zb],
          [px, yb, zb],
        ],
        0.018,
        { seg: fine ? 8 : 5 },
      );
    }
    g.restore(st);
    return { n, run: land + (n - 1) * tread };
  }
  const col = toCol(o.col || (P && P.weather ? [0.14, 0.13, 0.12] : PAL.greyWood));
  const lw = o.landW ? o.landW / 2 : hw;
  g.use('deck', col, 0.85);
  deckBoards(g, x - lw, 0.02, x + lw, land, y, R);
  wood(g, 'wood', scale3(col, 0.85));
  g.x1 = R();
  g.bx(x - lw, y - 0.2, land - 0.045, x + lw, y - 0.03, land, { skip: 'Y' });
  for (const s of [-1, 1]) {
    const px = x + s * (lw - 0.08),
      pz = land - 0.1,
      gr = Math.min(groundAt(px, pz), y);
    g.x1 = R();
    g.bx(px - 0.022, y - 0.2, 0, px + 0.022, y - 0.03, land - 0.04);
    g.x1 = R();
    g.bx(px - 0.05, gr - 0.3, pz - 0.05, px + 0.05, y - 0.03, pz + 0.05, { skip: 'yY' });
    if (y - gr > 0.35) {
      const k = g.state();
      g.use(DM.stone, [0.19, 0.175, 0.16], 1, 1);
      g.x2 = 0.3;
      tint(g, g.col, R);
      g.push(T(px, gr, pz));
      stone(g, 0.16, 0.11, 0.16, R, { kind: 'field', back: true, gnd: 0, top: 2 });
      g.pop();
      g.restore(k);
    }
  }
  if (fine && lw > 0.5)
    for (let i = 1; i < Math.round((lw * 2) / 0.6); i++) {
      const px = lerp(x - lw, x + lw, i / Math.round((lw * 2) / 0.6));
      g.ao = 0.6;
      g.bx(px - 0.02, y - 0.18, 0, px + 0.02, y - 0.03, land - 0.04, { skip: 'YzZ' });
      g.ao = 1;
    }
  const old = clamp((g.age - 0.5) * 2);
  for (let i = 1; i < n; i++) {
    const z = land + (i - 1) * tread,
      t = y - i * rh;
    g.use('deck', scale3(col, 0.92 + 0.16 * R()), 0.85);
    g.push(chain(T(x, t, z), RZ(R.jit(0.012 * old)), RY(R.jit(0.01 * old))));
    const e = R() * 0.015;
    if (fine)
      for (let k = 0; k < 2; k++) {
        g.x1 = R();
        g.bx(-hw + e * k, -0.04, k * 0.15, hw - e * (1 - k), 0, k * 0.15 + 0.14, { grain: 0 });
      }
    else {
      g.x1 = R();
      g.bx(-hw, -0.04, 0, hw, 0, tread + 0.01, { grain: 0 });
    }
    g.pop();
  }
  wood(g, 'wood', scale3(col, 0.8));
  if (n > 1) {
    const zEnd = land + (n - 1) * tread;
    for (const s of [-1, 1]) {
      const sx = x + s * (hw - 0.1);
      g.x1 = R();
      if (fine) {
        const out = [[land - 0.04, y - 0.04]];
        for (let i = 1; i < n; i++) {
          const z = land + (i - 1) * tread,
            t = y - i * rh - 0.04;
          out.push([z + 0.01, t], [z + tread - 0.02, t]);
        }
        out.push([zEnd - 0.02, gy - 0.15], [zEnd - 0.25, gy - 0.15], [land - 0.04, y - 0.3]);
        extrude(g, out, sx - 0.022, sx + 0.022, (a, zz, yy) => [a, yy, zz]);
      } else g.beam([sx, y - 0.14, land - 0.05], [sx, gy - 0.05, land + (n - 0.6) * tread], 0.2, 0.045, [1, 0, 0]);
    }
  }
  if (o.rail) {
    g.use(o.railMat || 'trim', o.railCol || PAL.white, 0.6);
    for (const s of [-1, 1]) {
      const px = x + s * (lw - 0.04);
      kitRailing(g, [px, y, 0.05], [px, y, land - 0.04], 0.9);
      if (lw > hw + 0.2) kitRailing(g, [px, y, land - 0.04], [x + s * hw, y, land - 0.04], 0.9);
    }
    if (n > 3) {
      const px = x + hw - 0.03,
        za = land - 0.02,
        zb = land + (n - 1.5) * tread,
        yb = y - (n - 1) * rh;
      g.x1 = R();
      g.bx(px - 0.035, yb - 0.25, zb - 0.035, px + 0.035, yb + 0.9, zb + 0.035, { skip: 'y' });
      g.x1 = R();
      g.beam([px, y + 0.88, za], [px, yb + 0.88, zb], 0.09, 0.04, [0, 1, 0]);
      if (fine) {
        g.x1 = R();
        g.beam([px, y + 0.45, za], [px, yb + 0.45, zb], 0.07, 0.025, [1, 0, 0]);
      }
    }
  }
  g.restore(st);
  return { n, run: land + (n - 1) * tread };
}

export function railing(next, g, a, b, h = 0.9, o = {}) {
  if (g.lod !== 1) return next(g, a, b, h, o);
  const d = sub(b, a),
    L = len(d);
  if (L < 0.1) return;
  const st = g.state();
  const R = makeRng(Math.floor(Math.abs(a[0] * 131 + a[2] * 71 + b[0] * 17) * 10) + 1);
  const X = norm([d[0], 0, d[2]]),
    Z = cross(X, [0, 1, 0]);
  const at = (t, up) => [a[0] + d[0] * t, a[1] + d[1] * t + up, a[2] + d[2] * t];
  g.x1 = R();
  g.beam(at(-0.03 / L, h + 0.02), at(1 + 0.03 / L, h + 0.02), 0.12, 0.045, [0, 1, 0]);
  g.x1 = R();
  g.beam(at(0, 0.12), at(1, 0.12), 0.09, 0.045, Z);
  const np = Math.max(1, Math.round(L / 1.8));
  for (let i = 0; i <= np; i++) {
    const p = at(i / np, 0);
    g.x1 = R();
    g.bx(p[0] - 0.045, p[1], p[2] - 0.045, p[0] + 0.045, p[1] + h, p[2] + 0.045, { skip: 'yY' });
  }
  if (o.balusters !== false) {
    const n = Math.floor(L / 0.16);
    for (let i = 1; i < n; i++) {
      const p = at(i / n, 0.14),
        q = at(i / n, h),
        e = 0.026;
      g.x1 = R();
      g.ext = e;
      const Q = [mad(p, X, -e), mad(p, X, e), mad(q, X, e), mad(q, X, -e)],
        uv = [
          [0, -e],
          [0, e],
          [h, e],
          [h, -e],
        ];
      poly(g, Q, Z, uv);
      poly(g, Q, scale3(Z, -1), uv);
    }
  }
  g.restore(st);
}

export function roofLadder(g, roof, x) {
  const S = roof.slopes[roof.slopes.length - 1];
  if (!S) return;
  const u = S.side > 0 ? x - S.m[12] : S.m[12] - x,
    fine = g.lod === 0;
  const dir = S.side > 0 ? -1 : 1;
  g.in(S.m, () => {
    clean(g);
    g.age = 0.5;
    g.x1 = 0.61;
    metal(g, [0.05, 0.05, 0.052], 0.2, 0.12);
    const z = S.dep + 0.09,
      v0 = 0.25,
      v1 = S.h - 0.55,
      hw = 0.2,
      t = fine ? 0.012 : 0.02;
    for (const s of [-hw, hw]) g.bx(u + s - t, v0, z, u + s + t, v1, z + 0.05, { keepUV: true, skip: 'z' });
    const k = roof.k || 0.6,
      hyp = Math.hypot(1, k),
      up = [0, k / hyp, 1 / hyp],
      out = [0, -1 / hyp, k / hyp];
    const pitch = fine ? 0.28 : 0.4;
    for (let v = v0 + 0.15; v < v1 - 0.05; v += pitch) {
      const c = [u, v, z + 0.03];
      const P = (a, o2, h2) => [u + a, c[1] + out[1] * o2 + up[1] * h2, c[2] + out[2] * o2 + up[2] * h2];
      const T4 = [P(-hw, -0.02, 0), P(hw, -0.02, 0), P(hw, 0.07, 0), P(-hw, 0.07, 0)];
      poly(g, T4, up);
      poly(g, T4, scale3(up, -1));
      poly(g, [P(-hw, 0.07, 0), P(hw, 0.07, 0), P(hw, 0.07, -0.035), P(-hw, 0.07, -0.035)], out);
    }
    if (fine)
      for (let v = v0 + 0.3; v < v1; v += 1.1)
        for (const s of [-hw, hw]) g.bx(u + s - 0.015, v, 0, u + s + 0.015, v + 0.04, z, { keepUV: true, skip: 'zZ' });
    const c = [u, v1, z + 0.05],
      P = (a, o2, h2) => [u + a * dir, c[1] + out[1] * o2 + up[1] * h2, c[2] + out[2] * o2 + up[2] * h2];
    const W4 = [P(-hw, -0.15, 0.05), P(0.55, -0.15, 0.05), P(0.55, 0.2, 0.05), P(-hw, 0.2, 0.05)];
    poly(g, W4, up);
    poly(g, W4, scale3(up, -1));
    poly(g, [P(-hw, 0.2, 0.05), P(0.55, 0.2, 0.05), P(0.55, 0.2, 0), P(-hw, 0.2, 0)], out);
    for (const a of [-hw + 0.03, 0.5]) g.beam(P(a, 0.15, 0.03), [u + a * dir, v1 - 0.25, 0], 0.03, 0.03, [1, 0, 0], K);
    if (fine)
      for (const s of [-hw, hw])
        g.tube(
          [
            [u + s, v1, z + 0.03],
            [u + s, S.h - 0.05, z + 0.08],
            [u + s, S.h + 0.12, z - 0.02],
          ],
          0.012,
          { seg: 5, caps: false },
        );
  });
}

export function roofVent(g, roof, x, z) {
  const fine = g.lod === 0,
    y = roof.yAt(x, z),
    seg = fine ? 10 : 6;
  g.in(T(x, 0, z), () => {
    clean(g);
    g.age = 0.5;
    g.x1 = 0.3;
    metal(g, [0.05, 0.048, 0.047], 0.1, 0.1);
    g.lathe(
      [
        [0.17, y - 0.2],
        [0.13, y + 0.06],
        [0.07, y + 0.14],
        [0.07, y + 0.42],
      ],
      seg,
    );
    g.lathe(
      [
        [0, y + 0.45],
        [0.11, y + 0.45],
        [0.11, y + 0.48],
        [0.04, y + 0.54],
        [0, y + 0.55],
      ],
      seg,
    );
    g.lathe(
      [
        [0.07, y + 0.4],
        [0.07, y + 0.46],
      ],
      seg,
    );
  });
}

function lamp(g, x, y, style) {
  const fine = g.lod === 0,
    seg = fine ? 10 : 6;
  g.in(T(x, y, 0.02), () => {
    metal(g, IRON, 0.2, 0.2);
    g.bx(-0.05, -0.08, 0, 0.05, 0.08, 0.03, { keepUV: true, skip: 'z' });
    if (style === 0) {
      const arm = fine
        ? [
            [0, 0, 0.02],
            [0, 0.06, 0.08],
            [0, 0.1, 0.16],
            [0, 0.08, 0.24],
            [0, 0.02, 0.27],
          ]
        : [
            [0, 0, 0.02],
            [0, 0.09, 0.15],
            [0, 0.02, 0.27],
          ];
      g.tube(arm, 0.012, { seg: 5, caps: false });
      g.in(T(0, -0.08, 0.27), () => {
        metal(g, [0.05, 0.08, 0.065], 0.05, 0.15);
        g.lathe(
          [
            [0.13, 0],
            [0.1, 0.03],
            [0.05, 0.07],
            [0.025, 0.11],
            [0, 0.12],
          ],
          seg,
        );
        g.use('plain', [0.6, 0.6, 0.57], 0.4);
        g.lathe(
          [
            [0, 0.08],
            [0.125, 0.002],
          ],
          seg,
        );
      });
    } else {
      g.bx(-0.012, -0.012, 0.02, 0.012, 0.012, 0.14, K);
      g.in(T(0, -0.12, 0.2), () => {
        g.lathe(
          [
            [0, 0],
            [0.05, 0.02],
            [0.06, 0.04],
          ],
          4,
        );
        g.lathe(
          [
            [0, 0.22],
            [0.1, 0.22],
            [0.1, 0.235],
            [0.02, 0.31],
            [0, 0.33],
          ],
          4,
        );
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          g.beam(
            [Math.cos(a) * 0.058, 0.03, -Math.sin(a) * 0.058],
            [Math.cos(a) * 0.08, 0.23, -Math.sin(a) * 0.08],
            0.012,
            0.012,
            [0, 0, 1],
            K,
          );
        }
        g.use('plain', [0.32, 0.31, 0.28], 0.15);
        g.lathe(
          [
            [0.055, 0.04],
            [0.077, 0.22],
          ],
          4,
        );
      });
    }
  });
}
function cable(g, pts, z = 0.04) {
  g.use('plain', [0.025, 0.025, 0.025], 0.5);
  const P = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(L / 0.8));
    for (let k = 0; k < n; k++)
      for (let j = 0; j < 3; j++) {
        const t = (k + j / 3) / n,
          sag = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? Math.sin((j / 3) * Math.PI) * 0.018 : 0;
        P.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag, z]);
      }
  }
  const e = pts[pts.length - 1];
  P.push([e[0], e[1], z]);
  g.tube(P, 0.008, { seg: 4, caps: false, up: [0, 0, 1] });
}
function grille(g, x, y, s, col) {
  g.use(DM.void, [0.03, 0.03, 0.03], 1, 0);
  poly(
    g,
    [
      [x - s, y - s, 0.035],
      [x + s, y - s, 0.035],
      [x + s, y + s, 0.035],
      [x - s, y + s, 0.035],
    ],
    [0, 0, 1],
  );
  metal(g, col, 0.1, 0.15);
  const f = 0.02;
  g.bx(x - s - f, y - s - f, 0.02, x + s + f, y - s, 0.045, { keepUV: true, skip: 'z' });
  g.bx(x - s - f, y + s, 0.02, x + s + f, y + s + f, 0.045, { keepUV: true, skip: 'z' });
  g.bx(x - s - f, y - s, 0.02, x - s, y + s, 0.045, { keepUV: true, skip: 'z' });
  g.bx(x + s, y - s, 0.02, x + s + f, y + s, 0.045, { keepUV: true, skip: 'z' });
  const n = g.lod ? 3 : 5;
  for (let i = 0; i < n; i++) {
    const a = y - s + ((i + 0.2) * 2 * s) / n;
    sweep(
      g,
      [
        [a, 0.05],
        [a + (s / n) * 1.3, 0.036],
        [a + (s / n) * 1.3 + 0.006, 0.04],
        [a + 0.006, 0.054],
      ],
      x - s,
      x + s,
      alongX,
      { caps: false, uv: true },
    );
  }
}

function clearOn(W, x0, y0, x1, y1, m = 0.18) {
  if (x0 < 0.25 || x1 > W.w - 0.25) return false;
  const foot = W.footAt ? Math.max(W.footAt(x0), W.footAt(x1)) : 0;
  if (y0 < foot + 0.1 || y1 > Math.min(W.top(x0), W.top(x1)) - 0.2) return false;
  return !W.ops.some((o) => x1 > o.x0 - m && x0 < o.x1 + m && y1 > o.y0 - m && y0 < o.y1 + m);
}

export function fittings(g, H, D) {
  const P = H.P,
    lod = g.lod;
  if (lod >= 2) return;
  const R = makeRng(P.seed * 13 + 5),
    r = Array.from({ length: 10 }, () => R());
  const st = g.state();
  clean(g);
  g.age = 0.4 + P.age * 0.4;
  g.x1 = r[0];
  const cottage = P.kind === 'cottage';
  const walls = H.walls.map((w) => ({ ...w, P: g.panels[w.id - 1] })).filter((w) => w.P && w.P.wall);
  const on = (w, fn) =>
    g.in(null, () => {
      g.m = w.m;
      g._nm();
      fn(w.P);
    });
  const open = (W, u) => {
    const p = xf(W.m, [u, 0, 0.8]);
    return !(H.ctx.joined && H.ctx.joined(p[0], p[2]));
  };
  if (D.lamp) {
    let done = false;
    for (const w of walls) {
      if (done) break;
      const W = w.P,
        d = W.ops.find(
          (o) => (o.kind === 'door' || (!cottage && o.kind === 'gate')) && o.y0 < (W.footAt ? W.footAt(o.x) : 0) + 1.3,
        );
      if (!d || !open(w, d.x)) continue;
      const y = Math.min(d.y1 - 0.15, d.y0 + 1.95, Math.min(W.hEave ?? W.h, W.top(d.x)) - 0.55),
        s0 = r[1] < 0.5 ? 1 : -1;
      for (const s of [s0, -s0]) {
        const x = s > 0 ? d.x1 + 0.32 : d.x0 - 0.32;
        if (!clearOn(W, x - 0.1, y - 0.15, x + 0.1, y + 0.15, 0.14)) continue;
        done = true;
        on(w, () => {
          lamp(g, x, y, cottage ? (r[2] < 0.5 ? 0 : 1) : 0);
          if (lod === 0) {
            const top = Math.min(W.hEave ?? W.h, W.top(x)) - 0.3;
            if (top > y + 0.3 && clearOn(W, x - 0.02, y + 0.1, x + 0.02, top, 0.1)) {
              const end = s > 0 ? W.w - 0.35 : 0.35,
                run =
                  Math.abs(end - x) > 0.6 &&
                  clearOn(W, Math.min(x, end), top - 0.05, Math.max(x, end), top + 0.05, 0.08);
              cable(
                g,
                run
                  ? [
                      [x, y + 0.08],
                      [x, top],
                      [end, top],
                    ]
                  : [
                      [x, y + 0.08],
                      [x, top],
                    ],
              );
              g.use('plain', [0.3, 0.3, 0.29], 0.5);
              const jx = run ? end : x;
              g.bx(jx - 0.045, top - 0.045, 0.02, jx + 0.045, top + 0.045, 0.08, { skip: 'z' });
            }
          }
        });
        break;
      }
    }
  }
  if (D.cable && lod === 0) {
    const w = walls.find((w) => w.o.main && w.o.side === (H.doorSide === 'N' ? 'S' : 'N'));
    if (w) {
      const W = w.P;
      for (const x of r[3] < 0.5 ? [0.5, W.w - 0.5] : [W.w - 0.5, 0.5]) {
        const f = W.footAt ? W.footAt(x) : 0,
          top = Math.min(W.hEave ?? W.h, W.top(x)) - 0.35;
        if (!open(w, x) || !clearOn(W, x - 0.18, f + 0.15, x + 0.18, top, 0.15) || top < f + 1.8) continue;
        on(w, () => {
          metal(g, [0.32, 0.32, 0.3], 0, 0.08);
          g.bx(x - 0.16, f + 1.1, 0.02, x + 0.16, f + 1.55, 0.14, { keepUV: true, skip: 'z' });
          g.bx(x - 0.175, f + 1.55, 0.02, x + 0.175, f + 1.57, 0.16, { keepUV: true, skip: 'z' });
          metal(g, IRON);
          g.bx(x + 0.1, f + 1.3, 0.14, x + 0.12, f + 1.36, 0.155, K);
          cable(g, [
            [x, f - 0.1],
            [x, f + 1.1],
          ]);
          cable(g, [
            [x + 0.06, f + 1.57],
            [x + 0.06, top + 0.3],
          ]);
        });
        break;
      }
    }
  }
  if (D.vent) {
    const gs = walls.filter((w) => w.o.main && w.P.topPts.length === 3 && !w.P.ops.some((o) => o.kind === 'vent'));
    for (const w of gs) {
      const W = w.P,
        x = W.w / 2,
        y = W.top(x) - 0.75;
      if (!open(w, x) || !clearOn(W, x - 0.12, y - 0.12, x + 0.12, y + 0.12, 0.2)) continue;
      on(w, () => grille(g, x, y, 0.1, H.trim ? scale3(toCol(P.trimCol), 0.8) : [0.06, 0.055, 0.05]));
    }
  }
  const B = H.bodies[0];
  if (B && B.roof && B.roof.yAt && g.m === B.m) {
    if (P.dtVent && B.roof.slopes[0]) {
      const S = B.roof.slopes[0],
        p = xf(S.m, [S.w * P.dtVent[0], S.h * P.dtVent[1], 0]);
      roofVent(g, B.roof, p[0], p[2]);
    } else if (D.roofVent) {
      const x = lerp(B.a, B.c2, r[4] < 0.5 ? 0.3 : 0.7),
        z = lerp(B.b, B.d2, r[5] < 0.5 ? 0.38 : 0.62);
      if (!H.E.joined(x, z)) roofVent(g, B.roof, x, z);
    }
  }
  g.restore(st);
}
