import { T, RY, chain, clamp, lerp, makeRng, scale3, mix3, toCol, hash1 } from '../../core/geo.js';
import { glazing, PAL } from '../../core/kit.js';
import { DM } from './ids.js';
import { poly, sweep, board, alongX, alongY, boardP } from './shape.js';

const FR = 0.05;

function sashP(w, zg, d, fine) {
  if (!fine)
    return [
      [0, zg - 0.01],
      [w, zg - 0.01],
      [w, zg + d * 0.4],
      [w - 0.012, zg + d],
      [0, zg + d],
    ];
  return [
    [0, zg - 0.012],
    [w + 0.004, zg - 0.012],
    [w + 0.004, zg + 0.004],
    [w - 0.006, zg + d * 0.45],
    [w - 0.014, zg + d * 0.62],
    [w - 0.016, zg + d - 0.004],
    [w - 0.02, zg + d],
    [0, zg + d],
  ];
}
function barP(hw, zg, d, fine) {
  return fine
    ? [
        [-hw - 0.003, zg - 0.01],
        [hw + 0.003, zg - 0.01],
        [hw + 0.003, zg + 0.003],
        [hw * 0.55, zg + d * 0.7],
        [hw * 0.4, zg + d],
        [-hw * 0.4, zg + d],
        [-hw * 0.55, zg + d * 0.7],
        [-hw - 0.003, zg + 0.003],
      ]
    : [
        [-hw, zg - 0.01],
        [hw, zg - 0.01],
        [hw * 0.5, zg + d],
        [-hw * 0.5, zg + d],
      ];
}
const mapP = (P, o, s) => P.map((p) => [o + p[0] * s, p[1]]);

function leaf(g, x0, y0, x1, y1, cols, rows, zg, o) {
  const fine = g.lod === 0,
    d = 0.034,
    s = o.s ?? 0.042,
    sb = s * 1.25;
  const P = sashP(s, zg, d, fine),
    PB = sashP(sb, zg, d, fine);
  const back = o.both ? [] : [0];
  const ao = fine ? [0.7, 0.6, 0.75, 0.85, 0.9, 1, 1, 0.7] : [0.7, 0.7, 0.85, 1, 0.7];
  sweep(g, mapP(P, x0, 1), y0, y1, alongY, { skip: back, ao, caps: !!o.both });
  sweep(g, mapP(P, x1, -1), y0, y1, alongY, { skip: back, ao, caps: !!o.both });
  sweep(g, mapP(PB, y0, 1), x0 + s - 0.015, x1 - s + 0.015, alongX, { skip: back, ao, caps: false });
  sweep(g, mapP(P, y1, -1), x0 + s - 0.015, x1 - s + 0.015, alongX, { skip: back, ao, caps: false });
  const gx0 = o.gx0 ?? x0,
    gx1 = o.gx1 ?? x1,
    gy0 = o.gy0 ?? y0,
    gy1 = o.gy1 ?? y1,
    gc = o.gc ?? cols;
  for (let i = 1; i < gc; i++) {
    const x = lerp(gx0, gx1, i / gc);
    if (x < x0 + s || x > x1 - s) continue;
    sweep(g, mapP(barP(o.bar || 0.013, zg, d * 0.7, fine), x, 1), y0 + sb - 0.01, y1 - s + 0.01, alongY, {
      skip: back,
      caps: false,
    });
  }
  for (let j = 1; j < rows; j++) {
    const y = lerp(gy0, gy1, j / rows);
    sweep(g, mapP(barP(0.013, zg, d * 0.68, fine), y, 1), x0 + s - 0.01, x1 - s + 0.01, alongX, {
      skip: back,
      caps: false,
    });
  }
}

function iron(g, R, sash, bare) {
  if (bare) {
    g.use(DM.metal, [0.06, 0.058, 0.055], 1, 0.35);
    g.x2 = 0.15 + 0.3 * g.age * R();
  } else {
    g.use(DM.metal, scale3(toCol(sash), 0.86), 1, 0);
    g.x2 = 0.05 * g.age * R();
  }
  g.x1 = R();
  g.ext = 0;
  g.aux = 0.5;
}

export function opening(next, g, I) {
  const { p, C, W } = I;
  if (p.kind === 'vent') return vent(next, g, I);
  if (p.kind !== 'window') return next(g, I);
  const H = g.house,
    P = H && H.P;
  const { x0, x1, y0, y1 } = p,
    lod = g.lod,
    cw = I.cw,
    rec = I.rec;
  const cols = I.cols,
    rows = I.rows,
    sash = I.sash;
  const seed = p.seed ?? C.R();
  const R = makeRng(Math.floor(seed * 1e6) + 101);
  const D = (H && H.dt) || {};
  const cottage = !P || P.kind === 'cottage';
  const mul = p.mullion ?? (cols === 2 || cols === 4 ? 0.035 : 0.014);
  const leaves = p.mullion == null && (cols === 2 || cols === 4) ? cols : 1;
  const z = C.tz + 0.004;
  const age = (I.trim && I.trim.age) ?? C.age;
  let open = 0;
  if (
    D.open &&
    !D.opened &&
    cols === 2 &&
    leaves === 2 &&
    p.curtain == null &&
    p.h > 0.8 &&
    p.w > 0.8 &&
    p.casing == null &&
    !p.shutters &&
    y0 < 1.6 &&
    W.o.main &&
    (D.forceOpen || hash1(Math.floor(seed * 1e5), 7) < 0.5)
  ) {
    D.opened = true;
    open = R() < 0.5 ? 1 : 2;
  }
  const dt = { mul: leaves > 1 ? 0.04 : mul, mode: open, fr: FR };
  I.useT();
  if (lod < 2) {
    g.mode = 2;
    const zo = cw > 0 ? 0.0 : 0.02,
      zi = -rec - 0.01;
    const F = (Q, n, vert) => poly(g, Q, n, (q) => (vert ? [q[1], q[2]] : [q[0], q[2]]), [1, 1, 0.7, 0.7]);
    F(
      [
        [x0, y0, zo],
        [x0, y1, zo],
        [x0, y1, zi],
        [x0, y0, zi],
      ],
      [1, 0, 0],
      true,
    );
    F(
      [
        [x1, y0, zo],
        [x1, y1, zo],
        [x1, y1, zi],
        [x1, y0, zi],
      ],
      [-1, 0, 0],
      true,
    );
    F(
      [
        [x0, y1, zo],
        [x1, y1, zo],
        [x1, y1, zi],
        [x0, y1, zi],
      ],
      [0, -1, 0],
      false,
    );
    g.mode = 3;
  }
  const hh = p.head ?? cw * 1.15;
  const fine = lod === 0;
  if (cw > 0) {
    I.useT();
    const B = (a, b, c, d, za, zb, ch = 0.007) => {
      g.x1 = R();
      if (lod >= 2) {
        const v = d - b > c - a;
        g.ext = (v ? c - a : d - b) / 2;
        I.q4(g, a, b, c, d, Math.max(zb, 0.03), v);
        g.ext = 0;
      } else board(g, a, b, c, d, za, zb, ch);
    };
    const plainC = !cottage || cw < 0.07;
    for (const s of [-1, 1]) {
      const a = s < 0 ? x0 - cw : x1,
        b = a + cw;
      if (fine && !plainC && D.bead) {
        g.x1 = R();
        const inner = s < 0 ? b : a,
          k = s < 0 ? -1 : 1;
        const S = [
          [cw, -0.005],
          [0, -0.005],
          [0, z - 0.012],
          [0.004, z - 0.004],
          [0.012, z - 0.002],
          [0.016, z - 0.008],
          [0.02, z],
          [cw - 0.006, z],
          [cw, z - 0.006],
        ];
        sweep(g, mapP(S, inner, k), y0, y1, alongY, {
          skip: [0],
          caps: false,
          ao: [1, 0.75, 0.9, 0.8, 0.7, 1, 1, 0.85],
        });
      } else B(a, y0, b, y1, -0.005, z);
    }
    B(x0 - cw - 0.01, y1, x1 + cw + 0.01, y1 + hh, -0.005, z + 0.004);
    if (p.cap !== false && lod < 2) {
      g.x1 = R();
      const ca = x0 - cw - 0.035,
        cb = x1 + cw + 0.035,
        cy = y1 + hh;
      const S = fine
        ? [
            [cy, -0.005],
            [cy, z + 0.03],
            [cy + 0.004, z + 0.036],
            [cy + 0.02, z + 0.036],
            [cy + 0.04, -0.005],
          ]
        : [
            [cy, -0.005],
            [cy, z + 0.035],
            [cy + 0.022, z + 0.035],
            [cy + 0.04, -0.005],
          ];
      sweep(g, S, ca, cb, alongX, { skip: [S.length - 1], ao: [0.55, 1, 1, 1, 1] });
    }
    if (p.apron !== false) {
      B(x0 - cw, y0 - 0.04 - cw * 0.8, x1 + cw, y0 - 0.04, -0.005, z - 0.004);
      if (fine && !plainC)
        B(x0 - cw + 0.03, y0 - 0.04 - cw * 0.8 - 0.025, x1 + cw - 0.03, y0 - 0.04 - cw * 0.8, -0.005, z - 0.012, 0.008);
    }
  }
  I.useT();
  g.x1 = R();
  g.x2 = 0.15 * age;
  {
    const e = cw > 0 ? cw + 0.03 : 0.03,
      zo = (cw > 0 ? z : C.tz) + 0.04;
    if (lod >= 2) {
      g.ext = 0.022;
      I.q4(g, x0 - e, y0 - 0.04, x1 + e, y0 + 0.005, zo, false);
      g.ext = 0;
    } else {
      const S = fine
        ? [
            [y0 - 0.045, -rec - 0.01],
            [y0 - 0.045, zo - 0.02],
            [y0 - 0.04, zo - 0.018],
            [y0 - 0.045, zo - 0.012],
            [y0 - 0.045, zo - 0.005],
            [y0 - 0.04, zo],
            [y0 - 0.016, zo],
            [y0 - 0.01, zo - 0.006],
            [y0 + 0.008, -rec + 0.03],
            [y0 + 0.008, -rec - 0.01],
          ]
        : [
            [y0 - 0.045, -rec - 0.01],
            [y0 - 0.045, zo],
            [y0 - 0.014, zo],
            [y0 + 0.008, -rec - 0.01],
          ];
      sweep(g, S, x0 - e, x1 + e, alongX, {
        skip: [S.length - 1],
        ao: fine ? [0.5, 0.5, 0.5, 0.5, 0.9, 1, 1, 1, 0.8] : [0.55, 1, 1],
      });
    }
  }
  g.x2 = 0;
  const zg = lod >= 2 ? 0.02 : -rec;
  const geoSash = lod === 0;
  const go = {
    cols,
    rows,
    sash,
    seed,
    room: p.room ?? 0,
    depth: p.depth ?? C.depth ?? 3.5,
    sill: p.sill ?? Math.min(1.0, Math.max(0.3, y0 % 2.7)),
    drawn: !geoSash,
    recess: rec,
    curtain: p.curtain,
    ...(p.light != null ? { light: p.light } : {}),
    dt,
  };
  glazing(g, x0, y0, x1, y1, zg, go);
  if (geoSash) {
    g.use('trim', sash, 0.45);
    g.age = C.age * 0.8;
    g.x1 = R();
    const f = 0.016,
      zf = zg + 0.045;
    g.ao = 0.85;
    g.bx(x0, y0, zg - 0.01, x0 + f, y1, zf, { skip: 'zx' });
    g.bx(x1 - f, y0, zg - 0.01, x1, y1, zf, { skip: 'zX' });
    g.bx(x0 + f, y1 - f, zg - 0.01, x1 - f, y1, zf, { skip: 'zYxX' });
    g.bx(x0 + f, y0, zg - 0.01, x1 - f, y0 + f, zf - 0.004, { skip: 'zyxX' });
    g.ao = 1;
    const lx0 = x0 + f,
      lx1 = x1 - f,
      ly0 = y0 + f,
      ly1 = y1 - f,
      lw = (lx1 - lx0) / leaves;
    const grid = {
      gx0: x0,
      gx1: x1,
      gy0: y0,
      gy1: y1,
      gc: cols,
      s: FR - f,
      bar: leaves > 1 ? 0.013 : Math.max(mul, 0.012),
    };
    for (let i = 0; i < leaves; i++) {
      g.x1 = R();
      const a = lx0 + i * lw + (i ? 0.002 : 0),
        b = lx0 + (i + 1) * lw - (i < leaves - 1 ? 0.002 : 0);
      if (open && open - 1 === i) continue;
      leaf(g, a, ly0, b, ly1, cols / leaves, rows, zg, grid);
      if (fine && leaves > 1 && i > 0) {
        const m = lx0 + i * lw;
        sweep(
          g,
          [
            [m - 0.012, zg + 0.03],
            [m + 0.012, zg + 0.03],
            [m + 0.008, zg + 0.042],
            [m - 0.008, zg + 0.042],
          ],
          ly0,
          ly1,
          alongY,
          { skip: [0] },
        );
      }
      if (fine && leaves > 1 && p.h > 0.6) {
        const keep = g.state();
        iron(g, R, sash, hash1(Math.floor((P ? P.seed : 3) * 7), 11) < 0.15);
        const left = i < leaves / 2,
          hx = left ? a : b,
          k = left ? 1 : -1,
          zi = zg + 0.034;
        for (const [yy, ky] of [
          [ly0, 1],
          [ly1, -1],
        ]) {
          g.bx(hx + k * 0.008, yy + ky * 0.01, zi, hx + k * 0.026, yy + ky * 0.12, zi + 0.003, {
            skip: 'z',
            keepUV: true,
          });
          g.bx(hx + k * 0.026, yy + ky * 0.01, zi, hx + k * 0.11, yy + ky * 0.028, zi + 0.003, {
            skip: 'z',
            keepUV: true,
          });
          const hy = yy + ky * 0.16;
          g.bx(hx - 0.007, hy - 0.035, zf - 0.012, hx + 0.007, hy + 0.035, zf + 0.004, { skip: 'z', keepUV: true });
        }
        g.restore(keep);
      }
    }
  }
  if (open && lod < 2) {
    const f = 0.016,
      lw = (p.w - 2 * f) / 2,
      left = open === 1,
      hx = left ? x0 + f : x1 - f,
      hz = -rec + 0.04;
    const ang = 0.7 + R() * 0.55;
    g.push(
      chain(T(hx + (left ? 0.03 : -0.03), 0, hz + Math.min(rec, 0.06) * 0.6), RY(left ? -ang : ang), T(-hx, 0, -hz)),
    );
    const keep = g.state();
    g.panel = 0;
    g.mode = 0;
    const a = left ? hx : hx - lw,
      b = a + lw,
      ly0 = y0 + f,
      ly1 = y1 - f;
    g.use('trim', sash, 0.45);
    g.age = C.age * 0.8;
    g.x1 = R();
    leaf(g, a, ly0, b, ly1, 1, rows, -rec, { both: true, s: 0.045, gy0: y0, gy1: y1 });
    const lo = { ...go, cols: 1, drawn: false, recess: 0, dt: { mode: 3, mul: 0.013, fr: 0.045 } };
    glazing(g, a + 0.03, ly0 + 0.03, b - 0.03, ly1 - 0.03, -rec, lo);
    g.push(chain(T(a + b, 0, -2 * rec - 0.004), RY(Math.PI)));
    glazing(g, a + 0.03, ly0 + 0.03, b - 0.03, ly1 - 0.03, -rec, lo);
    g.pop();
    g.restore(keep);
    g.pop();
  }
  if (p.shutters && lod < 2) {
    g.use('trim', p.shutters, 0.6);
    g.age = C.age;
    const sw = p.w / 2;
    for (const a of [x0 - cw - sw - 0.02, x1 + cw + 0.02]) {
      I.box(a, y0, a + sw, y1, C.tz - 0.02, C.tz + 0.01);
      if (lod === 0)
        for (const y of [y0 + 0.15, y1 - 0.23]) I.box(a + 0.02, y, a + sw - 0.02, y + 0.08, C.tz + 0.01, C.tz + 0.03);
    }
  }
}

function vent(next, g, I) {
  const { p, C } = I,
    { x0, x1, y0, y1 } = p,
    lod = g.lod;
  if (lod >= 2) return next(g, I);
  I.useT();
  I.reveal(0.05);
  g.use('dark', [0.02, 0.02, 0.02]);
  I.q4(g, x0, y0, x1, y1, -0.05);
  I.useT();
  g.ao = 0.8;
  const n = Math.max(2, Math.round(p.h / 0.06)),
    s = p.h / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * s;
    g.x1 = i / n;
    sweep(
      g,
      [
        [y, -0.005],
        [y + s * 1.1, -0.045],
        [y + s * 1.1 + 0.01, -0.04],
        [y + 0.012, 0.0],
      ],
      x0,
      x1,
      alongX,
      { caps: false },
    );
  }
  g.ao = 1;
  if (I.cw > 0) {
    const c = Math.min(I.cw, 0.07);
    board(g, x0 - c, y0 - c, x0, y1 + c, 0, C.tz);
    board(g, x1, y0 - c, x1 + c, y1 + c, 0, C.tz);
    board(g, x0, y1, x1, y1 + c, 0, C.tz);
    board(g, x0, y0 - c, x1, y0, 0, C.tz);
  }
}

export function tagGlazing(next, g, x0, y0, x1, y1, z = 0, o = {}) {
  if (o.dt) return next(g, x0, y0, x1, y1, z, o);
  const roof = Math.abs(g.m[9]) > 0.3;
  return next(g, x0, y0, x1, y1, z, { ...o, dt: { mode: roof ? 5 : 4 } });
}
