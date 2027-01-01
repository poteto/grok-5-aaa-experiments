import { mix, ss, noise, hash } from '../layout.js';
import {
  PI,
  BL,
  BH,
  rowOf,
  cells,
  rr,
  use,
  fired,
  block,
  brickU,
  arcRun,
  surf,
  revolve,
  range,
  strip,
} from './arch-masonry-geo.js';
export const RAISE = 53 * BH;
export const RAISED_T = [0.64, 0.6, 0.64];
export const INFILL = [0.85, 1.25, 1.25];
export const wall = (t, o = {}) => use('brick', { vary: 0, hue: 0, edge: 0.5, t, ...o });
export const tint = (t, k) => t.map((v) => v * k);
export function headers(F, u0, u1, y, d, o = {}) {
  const r = rowOf(y + 0.001),
    out = o.out ?? 0.04;
  cells(r, u0, u1, (a, b, i) => {
    if (a < u0 - 0.02 || b > u1 + 0.02 || (o.skip && o.skip(a))) return;
    wall(tint([0.72, 0.7, 0.72], 0.94 + 0.1 * hash(i, 0, r)));
    brickU(F, a, a + BL / 2, r * BH, r * BH + BH, d - 0.005, d + out * rr(0.9, 1.05));
  });
}
export function infill(F, us, y0, top, d, t) {
  const a = us[0],
    b = us[us.length - 1],
    c = (a + b) / 2,
    w = (b - a) / 2;
  wall(t);
  strip(F, us, y0, top, d, {
    vstep: 0.4,
    shade: (u, y) => {
      const k = 0.8 * ss(1.25, 0.3, Math.hypot((u - c - w * 0.25) / w, (y - 1.7) / 0.8));
      return [1, 0.1, [1 - 0.1 * k, 1 - 0.25 * k, 1 - 0.33 * k]];
    },
  });
}
export const seep =
  (cu, y0, w = 0.8, h = 1.1) =>
  (u, y) =>
    ss(1.05, 0.2, Math.hypot((u - cu) / w, ((y - y0) / h - 0.25) / 0.8) + (noise(u * 1.2, y * 1.2, 31) - 0.5) * 0.6);
export function damp3(F, a, b, y0, y1, d, E, sh, base) {
  surf(F, 16, 10, (s, t) => {
    const u = mix(a, b, s),
      y = mix(y0, y1, t),
      e = E(u, y) * ss(0, 0.2, Math.min(u - a, b - u, y - y0, y1 - y)),
      hol = ss(0.2, 0.9, e),
      rim = Math.exp(-(((e - 0.25) / 0.15) ** 2)) * 0.4;
    return [
      u,
      y,
      d - 0.04 * hol,
      -hol * 0.5,
      sh(u, y)[1] + hol * 0.3,
      0,
      base.map((v, j) => v * (1 - 0.3 * hol) * (1 + [0.2, 0.4, 0.5][j] * rim)),
    ];
  });
}
export function tiePlate(F, cu, cy, d, cross, R) {
  use('iron', { t: [1.15, 0.85, 0.85], wet: 0.45, wear: 0.7, vary: 0.1, hue: 0.1 });
  if (cross)
    for (let k = 0; k < 4; k++) {
      const a = PI / 4 + (k * PI) / 2,
        c = Math.cos(a) * R * 1.25,
        s = Math.sin(a) * R * 1.25,
        P = (x, y) => [cu + c * x - s * y, cy + s * x + c * y];
      block(
        F,
        [P(0.2, -0.13), P(0.55, -0.08), P(0.85, -0.13), P(1, 0), P(0.85, 0.13), P(0.55, 0.08), P(0.2, 0.13)],
        d - 0.005,
        d + 0.02,
        { b: 0.008, concave: true },
      );
    }
  const r = cross ? 0.08 : R;
  revolve(
    F,
    cu,
    cy,
    [
      [r, d - 0.005],
      [r, d + 0.014],
      [r * 0.93, d + 0.026],
      [r * 0.84, d + 0.018],
      [r * 0.35, d + 0.034],
      [0.001, d + 0.036],
    ],
    cross ? 12 : 24,
  );
  revolve(
    F,
    cu,
    cy,
    [
      [0.032, d + 0.03],
      [0.032, d + 0.062],
      [0.02, d + 0.07],
      [0.012, d + 0.085],
      [0.001, d + 0.085],
    ],
    6,
    { crease: 2 },
  );
}
export function zone(u0, u1, y0, y1, inside, out, emit) {
  for (let r = rowOf(y0 + 0.01); (r + 1) * BH <= y1 + 0.01; r++) {
    const y = r * BH;
    let a = u0,
      on = false;
    const flush = (b) => {
      if (b > a + 1e-3) (on ? emit : out)(a, b, y, y + BH);
    };
    cells(r, u0, u1, (p0, q0) => {
      const p = Math.max(p0, u0),
        q = Math.min(q0, u1);
      if (q - p < 1e-3) return;
      const v = inside((p + q) / 2, y + BH / 2);
      if (v !== on) {
        flush(p);
        a = p;
        on = v;
      }
    });
    flush(u1);
  }
}
export function ringBricks(F, cu, cy, R, th, a0, a1, d0, d1, tone, o = {}) {
  const n = Math.max(3, Math.round(((a1 - a0) * (R + th / 2)) / (o.pitch ?? 0.1))),
    g = 0.005 / (R + th / 2);
  const at = (a, r) => [cu + r * Math.cos(a), cy + r * Math.sin(a)];
  fired([0.09, 0.084, 0.075], { vary: 0, hue: 0 });
  const r0 = o.inner ? 0.006 : 0.012,
    m0 = d0,
    da = 0.004 / R;
  arcRun(
    F,
    range(a0 + da, a1 - da, Math.ceil(n / 3)).map((a) => at(a, R + r0)),
    [
      [0, m0],
      [0, d1 - 0.012],
      [th - r0 - 0.004, d1 - 0.012],
      [th - r0 - 0.004, m0],
    ],
    [cu, cy],
    { cap: !o.inner },
  );
  for (let i = 0; i < n; i++) {
    const a = mix(a0, a1, i / n) + g,
      b = mix(a0, a1, (i + 1) / n) - g,
      c = Math.cos(a),
      s = Math.sin(a);
    fired(tone, { vary: 0.12, hue: 0.04, edge: 0.3 });
    block(F, [at(a, R), at(a, R + th), at(b, R + th), at(b, R)], d0, d1 + rr(-0.004, 0.004), {
      b: 0.008,
      skip: (m) => {
        const k = m[0] * c + m[1] * s;
        return o.inner ? k > -0.7 : Math.abs(k) < 0.7;
      },
    });
  }
}
