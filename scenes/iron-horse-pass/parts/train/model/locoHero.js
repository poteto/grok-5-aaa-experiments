import { MAT } from './mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfS, xfMul, xfBasis, xfAlongY, roundPath, lerp, norm } from './geo.js';
import { latheX, latheZ, hull2, RAIL_C } from './parts.js';
import { LOCO as L } from './locoSpec.js';
import { strap, castNumber } from './locoFront.js';
import { TAG } from './locoWheel.js';
import { K, BANDS, LAPS, SHEETS, FIRE, PUMP, COOL, DOME, barrelR } from '../hero/locoMap.js';
import {
  TAU,
  P,
  set,
  paint,
  iron,
  steel,
  brass,
  copper,
  castSlab,
  fillet,
  loft,
  nut,
  head,
  along,
  flange,
  union,
  run,
  lagged,
  oilCup,
  rng,
} from './locoKit.js';
const X = (s) => -s,
  BY = L.boilerY;
const onB = (s, a, off = 0, sd = 1) => {
  const r = barrelR(s) + off;
  return [X(s), BY + Math.cos(a) * r, sd * Math.sin(a) * r];
};
const nB = (a, sd = 1) => [0, Math.cos(a), sd * Math.sin(a)];
export function sheetOff(c, s, a) {
  const u = (s - BANDS[c]) / (BANDS[c + 1] - BANDS[c]),
    [, tilt, ph, gain] = SHEETS[c];
  const hold = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  return 0.003 * Math.cos(2 * a + ph) * hold + 0.004 * hold + gain * hold * 0.0012 * Math.sin(s * 3.5 + a * 2 + ph);
}
export function jacket(g) {
  const segs = g.lod === 0 ? 72 : g.lod === 1 ? 40 : 24;
  for (let c = 0; c < BANDS.length - 1; c++) {
    const s0 = c ? BANDS[c] : L.sbBack,
      s1 = c === BANDS.length - 2 ? L.barrelBack + 0.02 : BANDS[c + 1];
    const nu = g.lod === 0 ? 10 : g.lod === 1 ? 3 : 1;
    set(g, MAT.JACKET, 0, K.shell);
    g.mat[3] = c;
    for (const sd of [1, -1]) {
      const lap = LAPS[c][0];
      for (const [a0, a1, up] of [
        [0, lap + 0.01, 1],
        [lap - 0.02, Math.PI, 0],
      ]) {
        const nv = Math.max(4, Math.round(((segs / 2) * (a1 - a0)) / Math.PI));
        const f = (u, v) => {
          const s = lerp(s0, s1, u),
            a = lerp(a0, a1, v);
          const lift = up ? 0.011 * Math.max(0, 1 - (a1 - a) / 0.5) : 0;
          return onB(s, a, (g.lod < 2 ? sheetOff(c, s, a) : 0) + lift, sd);
        };
        g.grid(nu, nv, f, { flip: sd < 0, uv: (u, v) => [u, v] });
      }
      if (g.lod < 2) {
        const pts = [],
          ns = [];
        for (let i = 0; i <= 6; i++) {
          const s = lerp(s0, s1, i / 6);
          pts.push(onB(s, lap, sheetOff(c, s, lap) + 0.004, sd));
          ns.push(nB(lap, sd));
        }
        strap(g, pts, ns, 0.022, 0.012, { bev: 0.005 });
        if (!g.lod) {
          iron(g, K.nut);
          for (let s = s0 + 0.12; s < s1 - 0.08; s += 0.16)
            head(g, onB(s, lap - 0.005, sheetOff(c, s, lap) + 0.016, sd), nB(lap, sd), 0.011, 0.6, 5);
          set(g, MAT.JACKET, 0, K.shell);
        }
      }
    }
  }
  g.mat[3] = 0;
  for (const [i, s] of BANDS.entries()) {
    const r = barrelR(s) + 0.004,
      x = X(s),
      hw = 0.042,
      t = 0.016;
    steel(g, 1, K.band);
    g.at(0, BY, 0, () =>
      latheX(
        g,
        g.lod === 2
          ? [
              [r, x - hw],
              [r + t, x - hw, 1],
              [r + t, x + hw, 1],
              [r, x + hw],
            ]
          : [
              [r - 0.01, x - hw, 1],
              [r + t - 0.005, x - hw, 1],
              [r + t, x - hw + 0.007, 1, 1],
              [r + t + 0.002, x],
              [r + t, x + hw - 0.007, 1, 1],
              [r + t - 0.005, x + hw, 1],
              [r - 0.01, x + hw],
            ],
        segs,
        { rRef: r },
      ),
    );
    if (g.lod === 2) continue;
    for (const sd of [1, -1]) {
      const a = 2.12 + (i % 2) * 0.06;
      g.push(xfBasis([1, 0, 0], nB(a, sd), [0, -Math.sin(a), Math.cos(a) * sd], onB(s, a, t, sd)));
      iron(g, K.clamp);
      for (const e of [-1, 1]) g.box([0, 0.03, e * 0.075], [0.1, 0.07, 0.035], 0.008);
      steel(g, 1, K.key);
      for (const o of [-0.025, 0.025]) {
        g.rod([o, 0.04, -0.13], [o, 0.04, 0.13], 0.011, 6);
        nut(g, [o, 0.04, 0.093], [0, 0, 1], 0.02, { washer: false });
        nut(g, [o, 0.04, -0.093], [0, 0, -1], 0.02, { washer: false });
      }
      g.pop();
    }
  }
  set(g, MAT.JACKET, 0, 0);
}
export function smokeSeams(g) {
  const R = L.smokeboxR,
    s0 = L.sbFront,
    s1 = L.sbBack;
  set(g, MAT.SMOKEBOX, 0, K.shell);
  g.at(0, BY, 0, () => {
    latheX(
      g,
      [
        [R, X(s1)],
        [R, X(s0) - 0.05, 1],
      ],
      96,
      { rRef: 1 },
    );
    for (const [a, b] of [
      [X(s1) - 0.005, X(s1) + 0.2],
      [X(s0) - 0.26, X(s0) - 0.06],
    ])
      latheX(
        g,
        [
          [R - 0.01, a, 1],
          [R + 0.014, a + 0.006, 1, 1],
          [R + 0.014, b - 0.006, 1, 1],
          [R - 0.01, b, 1],
        ],
        96,
        { rRef: R },
      );
  });
  const seam = 1.72;
  for (const sd of [1, -1]) {
    set(g, MAT.SMOKEBOX, 0, K.seam);
    const pts = [s0 + 0.26, s1 - 0.2].map((s) => onB(s, seam, 0, sd));
    strap(g, pts, [nB(seam, sd), nB(seam, sd)], 0.075, 0.014, { bev: 0.006 });
  }
  if (g.lod === 0) {
    set(g, MAT.SMOKEBOX, 0, K.stay);
    const nr = 64;
    for (const [s, o] of [
      [s1 - 0.06, 0],
      [s1 - 0.14, 0.5],
      [s0 + 0.12, 0],
      [s0 + 0.2, 0.5],
    ])
      for (let i = 0; i < nr; i++) {
        const a = ((i + o) / nr) * TAU;
        head(g, onB(s, a, 0.013), nB(a), 0.019, 0.7);
      }
    for (const sd of [1, -1])
      for (let s = s0 + 0.32, i = 0; s < s1 - 0.24; s += 0.1, i++)
        for (const d of [-1, 1]) {
          const a = seam + d * 0.04;
          head(g, onB(s + (d > 0 ? 0.05 : 0), a, 0.013, sd), nB(a, sd), 0.018, 0.7);
        }
  }
  for (const sd of [1, -1])
    for (const [s, a, r] of [
      [s0 + 0.75, 2.08, 0.16],
      [s1 - 0.62, 0.95, 0.13],
    ]) {
      along(g, onB(s, a, -0.015, sd), nB(a, sd), () => {
        set(g, MAT.SMOKEBOX, 4, K.cover);
        g.lathe(
          [
            [r + 0.03, 0, 1],
            [r + 0.03, 0.035, 1, 1],
            [r, 0.045, 1],
            [r * 0.8, 0.05],
            [r * 0.6, 0.07],
            [0, 0.08],
          ],
          28,
        );
        g.box([0, 0.09, 0], [r * 0.9, 0.03, 0.03], 0.008);
        iron(g, K.nut);
        for (let i = 0; i < 8; i++) {
          const b = (i / 8) * TAU;
          nut(g, [Math.cos(b) * (r + 0.012), 0.036, Math.sin(b) * (r + 0.012)], [0, 1, 0], 0.014, { washer: false });
        }
      });
    }
}
export function firebox(g) {
  const x0 = X(L.fireboxBack),
    x1 = X(L.barrelBack),
    w = FIRE.w,
    mud = L.mud,
    ry = L.boilerR + 0.16;
  const n = g.lod === 0 ? 28 : 10,
    sec = [
      [w, mud],
      [w, FIRE.top],
    ];
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI;
    sec.push([Math.cos(a) * w, FIRE.top + Math.sin(a) * ry]);
  }
  sec.push([-w, FIRE.top], [-w, mud]);
  set(g, MAT.JACKET, 0, K.shell);
  g.sweep(
    [
      [x1 + 0.02, 0, 0],
      [x0, 0, 0],
    ],
    sec.map((p) => [-p[0], p[1]]),
    { closedSec: true, up: [0, 1, 0], crease: 35 },
  );
  const R0 = L.boilerR + 0.06,
    nT = 16;
  for (let i = 0; i < nT; i++) {
    const za = (-w + (2 * w * i) / nT) * 0.97,
      zb = (-w + (2 * w * (i + 1)) / nT) * 0.97;
    const yb = (z) =>
      Math.max(mud, Math.min(BY - 0.45, Math.abs(z) < R0 ? BY - Math.sqrt(R0 * R0 - z * z) + 0.05 : BY - 0.1));
    const pa = [x1 + 0.02, mud, za],
      pb = [x1 + 0.02, mud, zb],
      pc = [x1 + 0.3, yb(zb), zb * 0.9],
      pd = [x1 + 0.3, yb(za), za * 0.9];
    if (i === 0) g.face(pa, [x1 + 0.03, mud, -w], [x1 + 0.03, yb(zb), -w], pd, [0.5, 0, -1]);
    if (i === nT - 1) g.face(pb, [x1 + 0.03, mud, w], [x1 + 0.03, yb(za), w], pc, [0.5, 0, 1]);
    g.face(pa, pb, pc, pd, [0.8, -0.6, 0]);
  }
  steel(g, 1, K.band);
  const arc = sec.slice(1, -1);
  g.sweep(
    [
      [X(11.15) + 0.04, 0, 0],
      [X(11.15) - 0.04, 0, 0],
    ],
    arc
      .filter((p) => p[1] > FIRE.bare)
      .map((p) => [-p[0] * 1.016, FIRE.top + (p[1] - FIRE.top) * 1.016])
      .reverse(),
    { up: [0, 1, 0], crease: 35 },
  );
  for (const sd of [1, -1])
    g.with(xfS(1, 1, sd), () => {
      const xa = X(L.cabFront),
        xb = x1 + 0.02,
        z = w + 0.012;
      set(g, MAT.SMOKEBOX, 5, K.fire);
      g.boxMM([xa, mud, w - 0.01], [xb, FIRE.bare, z], 0.004);
      iron(g, K.clamp);
      g.boxMM([xa, FIRE.bare - 0.01, w], [xb + 0.01, FIRE.bare + 0.06, z + 0.016], 0.008);
      set(g, MAT.SMOKEBOX, 5, K.seam);
      g.boxMM([xb - 0.16, mud, z - 0.005], [xb + 0.005, FIRE.bare, z + 0.014], 0.006);
      g.boxMM([xa, mud, z - 0.005], [xb + 0.005, mud + 0.13, z + 0.016], 0.006);
      iron(g, K.clamp);
      g.boxMM([x0, mud - 0.05, w - 0.04], [x1 + 0.02, mud + 0.02, w + 0.04], 0.01);
      if (g.lod === 0) {
        set(g, MAT.SMOKEBOX, 5, K.stay);
        const p = FIRE.pitch;
        for (let s = L.barrelBack + 0.26, i = 0; s < L.cabFront - 0.06; s += p, i++)
          for (let y = mud + 0.22, j = 0; y < FIRE.bare - 0.06; y += p, j++) {
            if (Math.abs(y - L.runY) < 0.05) continue;
            if (j >= 5 && (i + j) % 2 === 0)
              g.with(xfAlongY([0, 0, 1], [X(s), y, z]), () =>
                g.lathe(
                  [
                    [0.034, 0],
                    [0.03, 0.02],
                    [0.016, 0.034],
                    [0, 0.036],
                  ],
                  8,
                ),
              );
            else head(g, [X(s), y, z], [0, 0, 1], 0.024, 0.75);
          }
        for (let y = mud + 0.05; y < FIRE.bare - 0.03; y += 0.075)
          for (const o of [0.045, 0.115])
            head(g, [xb - o, y + (o > 0.1 ? 0.037 : 0), z + 0.014], [0, 0, 1], 0.018, 0.7, 5);
        for (let x = xa + 0.05; x < xb - 0.18; x += 0.08)
          for (const o of [0.04, 0.095]) head(g, [x + o * 0.5, mud + o, z + 0.016], [0, 0, 1], 0.017, 0.7, 5);
      }
      if (g.lod < 2)
        for (const [s, y] of [
          [10.5, mud + 0.2],
          [11.3, mud + 0.2],
          [11.9, mud + 0.2],
          [11.45, 2.6],
          [10.95, 2.62],
        ])
          along(g, [X(s), y, z], [0, 0, 1], () => {
            iron(g, K.cover);
            g.lathe(
              [
                [0.06, 0],
                [0.06, 0.02, 1],
                [0.045, 0.03],
              ],
              12,
            );
            brass(g);
            g.lathe(
              [
                [0.036, 0.02],
                [0.036, 0.06, 1],
                [0.026, 0.07, 1],
                [0, 0.07],
              ],
              6,
              { minSeg: 6, crease: 20 },
            );
          });
    });
  set(g, MAT.JACKET, 0, 0);
}
function cover(g, ex, e, r, nb, o = {}) {
  g.with(xfMul(xfT(ex, 0, 0), xfS(e, 1, 1)), () => {
    const f = r + 0.045,
      q = o.dish ?? 0.07;
    paint(g, K.cover);
    latheX(
      g,
      g.lod === 2
        ? [
            [f, -0.08, 1],
            [f, 0, 1],
            [r * 0.7, q * 0.6],
            [0, q],
          ]
        : [
            [r - 0.01, -0.1, 1],
            [f - 0.008, -0.09, 1],
            [f, -0.08, 1, 1],
            [f, -0.05, 1],
            [f - 0.008, -0.045, 1],
            [f, -0.04, 1],
            [f, -0.008, 1, 1],
            [f - 0.008, 0, 1],
            [r * 0.84, 0, 1],
            [r * 0.8, 0.012],
            [r * 0.76, q * 0.55],
            [r * 0.68, q * 0.85],
            [r * 0.56, q],
            [r * 0.34, q, 1],
            [r * 0.3, q + 0.02, 1],
            [0, q + 0.025],
          ],
      40,
      { rRef: r, crease: 50 },
    );
    if (g.lod < 2) {
      steel(g, 1, K.machined);
      latheX(
        g,
        [
          [r * 0.845, 0.002],
          [r * 0.83, 0.012, 1],
          [r * 0.8, 0.016],
        ],
        40,
      );
      iron(g, K.nut);
      const rb = (f + r * 0.84) / 2 + 0.004;
      for (let i = 0; i < nb; i++) {
        const a = ((i + 0.5) / nb) * TAU;
        nut(g, [0, Math.cos(a) * rb, Math.sin(a) * rb], [1, 0, 0], r * 0.062, { stud: true, maxLod: 1, washer: false });
      }
    }
  });
}
function lagging(g, r, hl, sd) {
  set(g, MAT.JACKET, 0, K.lag);
  latheX(
    g,
    [
      [r - 0.02, -hl + 0.08, 1],
      [r, -hl + 0.1],
      [r + 0.004, 0],
      [r, hl - 0.1],
      [r - 0.02, hl - 0.08, 1],
    ],
    40,
    { rRef: r },
  );
  if (g.lod === 2) return;
  const a = -0.35,
    n = [0, -Math.sin(a), sd * Math.cos(a)],
    at = (x, o = 0) => [x, n[1] * (r + o), n[2] * (r + o)];
  set(g, MAT.JACKET, 0, K.seam);
  strap(g, [at(-hl + 0.1), at(hl - 0.1)], [n, n], 0.02, 0.008, { bev: 0.004 });
  if (!g.lod) {
    iron(g, K.nut);
    for (let x = -hl + 0.26; x < hl - 0.2; x += 0.16) head(g, at(x, 0.008), n, 0.01, 0.6, 5);
  }
  steel(g, 1, K.band);
  for (const bx of [-hl + 0.16, hl - 0.16])
    latheX(
      g,
      [
        [r, bx - 0.028, 1],
        [r + 0.012, bx - 0.022, 1, 1],
        [r + 0.012, bx + 0.022, 1, 1],
        [r, bx + 0.028, 1],
      ],
      40,
      { rRef: r },
    );
}
export function cylinder(g, sd) {
  const cx = X(L.cyl),
    cy = L.R,
    z = sd * L.cylZ,
    cr = L.cylR,
    hl = L.cylLen / 2;
  g.at(cx, cy, z, () => {
    lagging(g, cr, hl, sd);
    cover(g, hl, 1, cr, 16);
    cover(g, -hl, -1, cr, 16);
    steel(g, 1, K.machined);
    latheX(
      g,
      [
        [0.12, hl + 0.08, 1],
        [0.115, hl + 0.11, 1, 1],
        [0.09, hl + 0.125],
        [0, hl + 0.135],
      ],
      24,
    );
    brass(g);
    latheX(
      g,
      [
        [0.06, -hl - 0.2],
        [0.09, -hl - 0.2, 1],
        [0.1, -hl - 0.18, 1],
        [0.1, -hl - 0.08, 1],
      ],
      18,
    );
    latheX(
      g,
      [
        [0.1, -hl - 0.17],
        [0.125, -hl - 0.165, 1],
        [0.125, -hl - 0.13, 1],
        [0.1, -hl - 0.125],
      ],
      6,
      { crease: 20, minSeg: 6 },
    );
    if (!g.lod) {
      steel(g, 1, K.key);
      for (const e of [-1, 1]) {
        g.rod([-hl - 0.08, 0, e * 0.15], [-hl - 0.2, 0, e * 0.15], 0.012, 6);
        nut(g, [-hl - 0.16, 0, e * 0.15], [-1, 0, 0], 0.022);
      }
    }
  });
  const vy = cy + 0.58,
    vz = sd * (L.cylZ - 0.02),
    vr = 0.24,
    vl = hl - 0.02;
  g.at(cx, vy, vz, () => {
    lagging(g, vr, vl, sd);
    cover(g, vl, 1, vr, 10, { dish: 0.05 });
    cover(g, -vl, -1, vr, 10, { dish: 0.05 });
    brass(g);
    latheX(
      g,
      [
        [0, -vl - 0.15],
        [0.05, -vl - 0.15, 1],
        [0.06, -vl - 0.13, 1],
        [0.06, -vl - 0.06, 1],
      ],
      12,
    );
    steel(g, 1, K.machined);
    latheX(
      g,
      [
        [0.07, vl + 0.06, 1],
        [0.065, vl + 0.1, 1],
        [0, vl + 0.11],
      ],
      16,
    );
    if (g.lod === 2) return;
    paint(g, K.cast);
    g.at(0, -0.02, sd * (vr + 0.03), () => {
      latheX(
        g,
        [
          [0, -0.36],
          [0.06, -0.36, 1],
          [0.075, -0.34, 1],
          [0.075, -0.26, 1],
          [0.05, -0.24],
          [0.05, 0.24],
          [0.075, 0.26, 1],
          [0.075, 0.34, 1],
          [0.06, 0.36, 1],
          [0, 0.36],
        ],
        16,
      );
      for (const e of [-1, 1]) g.box([e * 0.3, 0, -sd * 0.06], [0.1, 0.1, 0.12], 0.02);
      brass(g);
      for (const e of [-1, 1])
        g.with(xfS(e, 1, 1), () =>
          latheX(
            g,
            [
              [0.04, 0.355],
              [0.04, 0.39, 1],
              [0, 0.4],
            ],
            6,
            { minSeg: 6, crease: 20 },
          ),
        );
    });
    for (const e of [-1, 1])
      g.at(e * 0.3, vr - 0.02, sd * 0.06, () => {
        paint(g, K.cast);
        g.lathe(
          [
            [0.07, -0.03],
            [0.07, 0.04, 1],
            [0.04, 0.05, 1],
            [0.04, 0.09],
          ],
          14,
        );
        brass(g, 1);
        g.lathe(
          [
            [0.04, 0.08],
            [0.065, 0.1, 1],
            [0.065, 0.17, 1],
            [0.085, 0.18, 1],
            [0.085, 0.2, 1],
            [0.05, 0.24],
            [0.02, 0.25, 1],
            [0.02, 0.29, 1],
            [0, 0.29],
          ],
          16,
        );
        if (!g.lod) {
          set(g, MAT.SOOT, 0, 0);
          for (let i = 0; i < 6; i++)
            g.with(xfRY((i / 6) * TAU), () => g.box([0.064, 0.135, 0], [0.006, 0.04, 0.025], 0));
        }
      });
    brass(g);
    for (const e of [-1, 1])
      along(g, [e * 0.36, cy - vy + 0.12, sd * (cr - 0.02)], [0, 0.3, sd], () =>
        g.lathe(
          [
            [0.03, 0],
            [0.03, 0.05, 1],
            [0.02, 0.06, 1],
            [0, 0.06],
          ],
          6,
          { minSeg: 6, crease: 20 },
        ),
      );
  });
}
export function compressor(g) {
  const { s, y, z, h } = PUMP;
  g.at(X(s), y, z, () => {
    const cyls = [
      [-0.17, 0.17, 0.13],
      [0.17, 0.13, 0.17],
    ];
    const seg = 24;
    paint(g, K.cast);
    for (const yy of [0.5, 0.95]) g.boxMM([-0.3, yy - 0.05, -0.3], [0.3, yy + 0.05, -0.05], 0.01);
    g.boxMM([-0.36, 0.45, -0.3], [0.36, 1.05, -0.26], 0.01);
    for (const [x, ra, rs] of cyls)
      g.at(x, 0, 0, () => {
        paint(g, K.pump);
        g.lathe(
          [
            [0, -0.02],
            [ra * 0.7, -0.015],
            [ra + 0.025, 0, 1],
            [ra + 0.025, 0.05, 1],
            [ra, 0.055, 1],
            [ra, 0.5, 1],
            [ra + 0.025, 0.505, 1],
            [ra + 0.025, 0.56, 1],
            [ra * 0.6, 0.58],
          ],
          seg,
        );
        if (g.lod < 2)
          for (let i = 0; i < 8; i++) {
            const f = 0.09 + i * 0.05;
            g.lathe(
              [
                [ra, f],
                [ra + 0.03, f + 0.006, 1],
                [ra + 0.03, f + 0.024, 1],
                [ra, f + 0.03],
              ],
              seg,
            );
          }
        steel(g, 2, K.slide);
        g.cyl(0.028, 0.56, 0.8, 10);
        paint(g, K.pump);
        for (const a of [0.6, 2.5, 4.4]) g.with(xfRY(a), () => g.box([0.1, 0.68, 0], [0.035, 0.24, 0.05], 0.008));
        brass(g);
        g.cyl(0.05, 0.57, 0.61, 6, { minSeg: 6 });
        g.cyl(0.05, 0.75, 0.79, 6, { minSeg: 6 });
        paint(g, K.pump);
        g.lathe(
          [
            [0.05, 0.77],
            [rs + 0.025, 0.78, 1],
            [rs + 0.025, 0.83, 1],
            [rs, 0.835],
          ],
          seg,
        );
        set(g, MAT.JACKET, 0, K.lag);
        g.lathe(
          [
            [rs, 0.83],
            [rs + 0.005, 1.02],
            [rs, 1.22],
          ],
          seg,
        );
        if (g.lod < 2) {
          steel(g, 1, K.band);
          for (const b of [0.88, 1.17])
            g.lathe(
              [
                [rs, b - 0.02],
                [rs + 0.01, b - 0.016, 1],
                [rs + 0.01, b + 0.016, 1],
                [rs, b + 0.02],
              ],
              seg,
            );
        }
        paint(g, K.pump);
        g.lathe(
          [
            [rs, 1.21],
            [rs + 0.025, 1.215, 1],
            [rs + 0.025, 1.27, 1],
            [rs * 0.7, 1.3],
            [0, 1.32],
          ],
          seg,
        );
        iron(g, K.nut);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          nut(g, [Math.cos(a) * (rs + 0.008), 1.27, Math.sin(a) * (rs + 0.008)], [0, 1, 0], 0.014, { washer: false });
          nut(g, [Math.cos(a) * (ra + 0.008), 0.56, Math.sin(a) * (ra + 0.008)], [0, 1, 0], 0.013, { washer: false });
        }
        if (g.lod < 2) {
          brass(g);
          for (const yy of [0.12, 0.44])
            along(g, [0, yy, ra + 0.02], [0, 0, 1], () =>
              g.lathe(
                [
                  [0.04, -0.03],
                  [0.04, 0.03, 1],
                  [0.03, 0.04, 1],
                  [0, 0.04],
                ],
                6,
                { minSeg: 6, crease: 20 },
              ),
            );
        }
      });
    paint(g, K.pump);
    g.box([0.17, h - 0.02, 0], [0.2, 0.1, 0.18], 0.02);
    g.box([0, 1.02, -0.02], [0.2, 0.3, 0.16], 0.02);
    g.box([0, 0.28, -0.02], [0.2, 0.36, 0.16], 0.02);
    g.at(0.17, h + 0.03, 0, () => g.cyl(0.05, 0, 0.06, 12));
    if (g.lod < 2)
      g.at(-0.17, 0.3, 0.2, () =>
        along(g, [0, 0, 0], [0, 0, 1], () => {
          iron(g, K.cover);
          g.lathe(
            [
              [0.05, -0.03],
              [0.05, 0.04, 1],
              [0.08, 0.05, 1],
              [0.08, 0.1, 1],
              [0.06, 0.12],
              [0, 0.125],
            ],
            16,
          );
        }),
      );
    oilCup(g, [-0.17, 1.31, 0.02], 0.03);
  });
  const top = y + h;
  lagged(
    g,
    [P(L.cabFront + 0.05, 3.62, 0.98), P(s + 0.1, 3.55, 1.02), P(s - 0.17, 3.4, 1.2), P(s - 0.17, top + 0.05, z)],
    0.045,
    { bend: 0.14 },
  );
  brass(g);
  g.at(X(s - 0.17), top + 0.2, z - 0.06, () =>
    g.lathe(
      [
        [0, -0.07],
        [0.06, -0.05],
        [0.07, 0],
        [0.06, 0.05],
        [0.03, 0.08, 1],
        [0.03, 0.14, 1],
        [0, 0.15],
      ],
      12,
    ),
  );
  lagged(
    g,
    [
      P(s + 0.2, y + 1.05, z + 0.05),
      P(s + 0.5, y + 1.05, 1.16),
      P(s + 0.6, 2.5, 1.12),
      P(s - 0.3, 2.36, 1.14),
      P(5.2, 2.36, 1.1),
      P(4.55, 2.45, 1.05),
      P(4.45, 2.62, 0.88),
    ],
    0.048,
    { bend: 0.16 },
  );
  iron(g, K.flange);
  flange(g, onB(4.45, 1.95, 0.02), nB(1.95), 0.06);
  for (const q of [6.0, 7.6, 9.2]) {
    paint(g, K.cast);
    g.boxMM([X(q) - 0.025, L.runY, 1.08], [X(q) + 0.025, 2.33, 1.14], 0.005);
    g.boxMM([X(q) - 0.06, L.runY, 1.04], [X(q) + 0.06, L.runY + 0.04, 1.18], 0.005);
  }
  set(g, MAT.IRON, 0, K.cool);
  run(g, [P(s - 0.25, y + 0.4, z), P(COOL.s1 + 0.12, y + 0.4, COOL.z), P(COOL.s1, COOL.y1, COOL.z)], 0.03);
}
export function coolingBank(g, sd, C = COOL) {
  const { s0, s1, y0, y1, z, n } = C,
    dy = (y1 - y0) / (n - 1),
    pts = [];
  for (let k = 0; k < n; k++) {
    const yy = y1 - k * dy,
      a = k % 2 ? s0 : s1,
      b = k % 2 ? s1 : s0;
    pts.push(P(a, yy, sd * z), P(b, yy, sd * z));
  }
  set(g, MAT.IRON, 0, K.cool);
  if (g.lod === 2) {
    for (let k = 0; k < n; k += 2)
      g.boxMM([X(s1), y1 - k * dy - 0.05, sd * z - 0.035], [X(s0), y1 - k * dy + 0.05, sd * z + 0.035], 0);
    return;
  }
  g.tube(roundPath(pts, dy * 0.5, g.lod ? 2 : 5), 0.027, 10, { caps: false });
  if (!g.lod)
    for (let k = 0; k < n - 1; k++) {
      const e = k % 2 ? s1 : s0,
        d = k % 2 ? -1 : 1;
      for (const o of [0, 1])
        along(g, P(e + d * 0.08, y1 - (k + o) * dy, sd * z), [1, 0, 0], () => g.cyl(0.035, -0.03, 0.03, 10));
    }
  for (let i = 0; i < 3; i++) {
    const s = lerp(s0 + 0.3, s1 - 0.3, i / 2);
    paint(g, K.cast);
    g.boxMM([X(s) - 0.035, y0 - 0.05, sd * (z + 0.028)], [X(s) + 0.035, L.runY, sd * (z + 0.045)], 0.005);
    g.boxMM([X(s) - 0.035, y0 - 0.05, sd * (z - 0.045)], [X(s) + 0.035, L.runY, sd * (z - 0.028)], 0.005);
    g.boxMM([X(s) - 0.035, L.runY - 0.05, sd * (z - 0.2)], [X(s) + 0.035, L.runY - 0.01, sd * (z + 0.045)], 0.005);
    iron(g, K.nut);
    for (const yy of [y0 + dy * 0.5, (y0 + y1) / 2 + dy * 0.5, y1 - dy * 0.5])
      nut(g, P(s, yy, sd * (z + 0.045)), [0, 0, sd], 0.018, { washer: false });
  }
  set(g, MAT.IRON, 0, K.cool);
  const end = pts[pts.length - 1];
  run(
    g,
    [end, [end[0] + (n % 2 ? 0.1 : -0.1), end[1], end[2]], [end[0] + (n % 2 ? 0.15 : -0.15), end[1] + 0.1, sd * 1.15]],
    0.027,
  );
}
export function sandDome(g) {
  const x = X(L.sandDome),
    y = BY + L.boilerR,
    { r, h } = DOME;
  set(g, MAT.JACKET, 0, K.dome);
  const prof = [
    [r + 0.2, -0.2],
    [r + 0.1, -0.04],
    [r + 0.03, 0.03],
    [r, 0.09],
    [r, h - 0.16],
  ];
  for (let i = 1; i <= 6; i++) {
    const a = ((i / 6) * Math.PI) / 2;
    prof.push([i === 6 ? 0 : r * Math.cos(a), h - 0.16 + 0.16 * Math.sin(a)]);
  }
  g.at(x, y, 0, () => {
    g.lathe(prof, 48, { crease: 50 });
    iron(g, K.clamp);
    g.lathe(
      [
        [r, h - 0.19],
        [r + 0.012, h - 0.185, 1],
        [r + 0.012, h - 0.16, 1],
        [r, h - 0.155],
      ],
      48,
    );
    brass(g);
    g.lathe(
      [
        [0.14, h - 0.02],
        [0.14, h + 0.03, 1],
        [0.1, h + 0.05],
        [0.03, h + 0.06, 1],
        [0.03, h + 0.1, 1],
        [0, h + 0.1],
      ],
      20,
    );
  });
}
export function domeDecal(dg, r, col) {
  const x = X(L.sandDome),
    y = BY + L.boilerR + (DOME.y0 + DOME.y1) / 2,
    R = DOME.r + 0.006,
    hh = (DOME.y1 - DOME.y0) / 2,
    span = (hh * 2 * 1.7) / R;
  dg.col[0] = col[0] * 255;
  dg.col[1] = col[1] * 255;
  dg.col[2] = col[2] * 255;
  for (const sd of [1, -1]) {
    const base = dg.nv,
      n = 12;
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        a = (u - 0.5) * span + sd * 0.6,
        nx = sd * Math.sin(a),
        nz = sd * Math.cos(a);
      dg.v([x + nx * R, y - hh, nz * R], [nx, 0, nz], lerp(r.u0, r.u1, u), r.v1);
      dg.v([x + nx * R, y + hh, nz * R], [nx, 0, nz], lerp(r.u0, r.u1, u), r.v0);
    }
    for (let i = 0; i < n; i++) {
      const b = base + i * 2;
      dg.quad(b, b + 2, b + 3, b + 1);
    }
  }
}
export function numberBoards(g) {
  const x = X(L.sbFront) + 0.05 - 0.02,
    y = BY + L.smokeboxR + 0.02 + 0.3;
  for (const sd of [1, -1])
    g.with(xfMul(xfT(x, y, sd * 0.36), xfRY(Math.PI / 2 - sd * 0.55)), () => {
      paint(g, K.cast);
      g.box([0, 0, 0], [0.36, 0.2, 0.06], 0.012);
      set(g, MAT.PAINT, 2, K.red);
      g.box([0, 0, 0.03], [0.32, 0.16, 0.01], 0.003);
      set(g, MAT.PAINT, 2, K.letter);
      g.at(0, 0, 0.036, () => castNumber(g, '487', 0.11, 0.006, 0.09));
      paint(g, K.cast);
      g.box([-sd * 0.2, -0.04, -0.02], [0.12, 0.05, 0.04], 0.005);
    });
}
export function cabDetail(g, wins) {
  const x0 = X(L.cabBack),
    x1 = X(L.cabFront),
    w = 1.5,
    sill = 2.75,
    wtop = 3.6,
    fy = 1.72;
  for (const sd of [1, -1])
    g.with(xfS(1, 1, sd), () => {
      wins.forEach(([a, b], i) => {
        set(g, MAT.JACKET, 2, K.trim);
        const t = 0.045,
          z = w + 0.02;
        g.boxMM([a - t, wtop, z - 0.01], [b + t, wtop + t, z + 0.02], 0.008);
        for (const q of [a - t, b]) g.boxMM([q, sill, z - 0.01], [q + t, wtop, z + 0.02], 0.008);
        const sa = i ? a + (b - a) * 0.45 : a,
          sb = i ? b + 0.0 : b,
          zs = w - 0.03 - i * 0.03;
        set(g, MAT.PAINT, 2, K.sashwood);
        const f = 0.05;
        g.boxMM([sa, sill, zs - 0.02], [sb, sill + f, zs + 0.02], 0.006);
        g.boxMM([sa, wtop - f, zs - 0.02], [sb, wtop, zs + 0.02], 0.006);
        g.boxMM([sa, sill, zs - 0.02], [sa + f, wtop, zs + 0.02], 0.006);
        g.boxMM([sb - f, sill, zs - 0.02], [sb, wtop, zs + 0.02], 0.006);
        g.boxMM([sa, (sill + wtop) / 2 + 0.05, zs - 0.015], [sb, (sill + wtop) / 2 + 0.085, zs + 0.015], 0.005);
        if (!i) {
          g.boxMM([(sa + sb) / 2 - 0.016, sill, zs - 0.015], [(sa + sb) / 2 + 0.016, wtop, zs + 0.015], 0.005);
          set(g, MAT.GLASS, 1, K.sash);
          g.face([sa, sill, zs], [sb, sill, zs], [sb, wtop, zs], [sa, wtop, zs], [0, 0, 1]);
        }
        set(g, MAT.CLOTH, 1, 0);
        g.boxMM([a - 0.02, sill - 0.01, w - 0.04], [b + 0.02, sill + 0.05, w + 0.1], 0.02);
      });
      const [a, b] = wins[1],
        ya = wtop + 0.12,
        out = 0.5;
      set(g, MAT.PAINT, 0, K.awning);
      const A = [a - 0.08, ya, w + 0.02],
        B = [b + 0.08, ya, w + 0.02],
        C = [b + 0.08, ya - 0.2, w + out],
        D = [a - 0.08, ya - 0.2, w + out];
      const nn = norm([0, out, 0.2]);
      g.face(A, B, C, D, nn);
      g.face(
        A,
        B,
        C,
        D,
        nn.map((v) => -v),
      );
      const dn = (p) => [p[0], p[1] - 0.07, p[2]];
      g.face(D, C, dn(C), dn(D), [0, 0, 1]);
      g.face(D, C, dn(C), dn(D), [0, 0, -1]);
      for (const [p, q, s] of [
        [A, D, -1],
        [B, C, 1],
      ])
        for (const k of [1, -1]) g.poly3([p, q, [p[0], p[1] - 0.3, p[2]]], [s * k, 0, 0]);
      iron(g, 0);
      if (g.lod < 2)
        for (const q of [a - 0.04, b + 0.04]) g.rod([q, ya - 0.6, w + 0.02], [q, ya - 0.2, w + out - 0.02], 0.012, 6);
      set(g, MAT.JACKET, 2, K.trim);
      g.boxMM([x1 - 0.07, fy, w], [x1 + 0.03, 3.95, w + 0.035], 0.01);
      g.boxMM([x0 + 0.55, sill - 0.09, w], [x1, sill - 0.04, w + 0.04], 0.01);
      g.boxMM([x0 + 0.55, fy - 0.02, w], [x1, fy + 0.06, w + 0.04], 0.01);
      set(g, MAT.PAINT, 2, K.lining);
      const la = x0 + 0.68,
        lb = x1 - 0.16,
        lc = fy + 0.16,
        ld = sill - 0.18,
        lw = 0.022,
        lz = w + 0.024;
      for (const [p, q, r, s] of [
        [la, lc, lb, lc + lw],
        [la, ld - lw, lb, ld],
        [la, lc, la + lw, ld],
        [lb - lw, lc, lb, ld],
      ])
        g.face([p, q, lz], [r, q, lz], [r, s, lz], [p, s, lz], [0, 0, 1]);
      if (!g.lod) {
        iron(g, K.nut);
        for (let y = fy + 0.15; y < 3.9; y += 0.14) head(g, [x1 - 0.025, y, w + 0.035], [0, 0, 1], 0.013, 0.6, 5);
      }
      set(g, MAT.PAINT, 2, K.sashwood);
      for (const [y0, y1, z0, z1] of [
        [3.03, 3.08, 1.06, 1.44],
        [3.52, 3.57, 1.06, 1.44],
        [3.03, 3.57, 1.06, 1.11],
        [3.03, 3.57, 1.39, 1.44],
      ])
        g.boxMM([x1, y0, z0], [x1 + 0.045, y1, z1], 0.006);
      set(g, MAT.GLASS, 1, K.sash);
      g.face([x1, 3.05, 1.08], [x1, 3.05, 1.42], [x1, 3.55, 1.42], [x1, 3.55, 1.08], [1, 0, 0]);
      set(g, MAT.PAINT, 2, K.roof);
      g.boxMM([x0 - 0.25, 3.9, 1.58], [x1 + 0.15, 3.98, 1.63], 0.012);
      if (g.lod < 2) {
        set(g, MAT.INTERIOR, 0, K.inside);
        g.boxMM([X(L.fireboxBack), 1.75, 1.0], [x1 - 0.02, 2.9, 1.04], 0.01);
        copper(g);
        for (let k = 0; k < 3; k++)
          run(
            g,
            [
              [x1 - 0.1 - k * 0.07, 3.9, 0.9],
              [x1 - 0.1 - k * 0.07, 3.3, 1.12],
              [x1 - 0.1 - k * 0.07, 2.2, 1.12],
            ],
            0.016,
            { fit: false, seg: 6 },
          );
        brass(g, 0);
        g.at(X(L.fireboxBack) - 0.15, 2.9, 0.95, () => {
          g.box([0, 0, 0], [0.16, 0.24, 0.14], 0.02);
          g.cyl(0.03, 0.1, 0.3, 8);
        });
      }
    });
  set(g, MAT.PAINT, 2, K.roof);
  if (g.lod < 2)
    for (let x = x0; x < x1 + 0.1; x += 0.5) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 5 - 1;
        pts.push([x, 3.955 + 0.37 * (1 - u * u), u * 1.6]);
      }
      g.tube(pts, 0.014, 5);
    }
  set(g, MAT.JACKET, 2, 0);
  const gab = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 5 - 1,
      zz = u * 1.5;
    gab.push([zz, 3.93 + 0.37 * (1 - (zz / 1.6) ** 2)]);
  }
  g.with(xfMul(xfT(x1, 0, 0), xfRY(Math.PI / 2)), () =>
    g.extrude([[-1.5, 3.9], [1.5, 3.9], ...gab.reverse()], -0.02, 0.02, 0),
  );
  set(g, MAT.JACKET, 0, 0);
}
export function brakeGear(g) {
  if (g.lod === 2) return;
  for (const sd of [1, -1])
    g.with(xfS(1, 1, sd), () => {
      for (let i = 0; i < 4; i++) {
        const cx = X(L.drivers[i]),
          gx = cx - L.pitch / 2;
        paint(g, K.cast);
        g.boxMM([gx - 0.07, 1.2, 0.58], [gx + 0.07, 1.36, 0.7], 0.012);
        iron(g, TAG.hanger);
        const top = [gx, 1.28],
          mid = [cx - 0.8, 0.62],
          low = [cx - (L.R + 0.12) * Math.cos(0.62), L.R - (L.R + 0.12) * Math.sin(0.62)];
        castSlab(
          g,
          hull2(
            [
              [...top, 0.055],
              [...mid, 0.04],
            ],
            10,
          ),
          0.64,
          0.67,
          0.006,
          { steps: 1 },
        );
        castSlab(
          g,
          hull2(
            [
              [...mid, 0.04],
              [...low, 0.05],
            ],
            10,
          ),
          0.64,
          0.67,
          0.006,
          { steps: 1 },
        );
        iron(g, K.nut);
        for (const p of [top, mid]) nut(g, [p[0], p[1], 0.67], [0, 0, 1], 0.028, { washer: false });
      }
      iron(g, TAG.hanger);
      g.rod([X(L.d1) - 0.7, 0.3, 0.6], [X(L.drivers[3]) - 0.7, 0.3, 0.6], 0.025, 8);
      for (let i = 0; i < 3; i++)
        g.at(X(L.drivers[i]) - 0.2, 0.3, 0.6, () =>
          latheX(
            g,
            [
              [0.025, -0.15],
              [0.045, -0.12, 1],
              [0.045, 0.12, 1],
              [0.025, 0.15],
            ],
            8,
          ),
        );
    });
}
