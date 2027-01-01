//
//
import * as k from './kit.js';
import {
  M,
  P,
  B,
  X,
  surf,
  spline,
  wheel,
  hose,
  flange,
  along,
  nut,
  head,
  latheX,
  latheZ,
  rng,
  lerp,
  clamp,
  norm,
  add,
  xfT,
  xfMul,
  xfRX,
  xfRY,
  xfRZ,
  TAU,
} from './kit.js';
import { TK, TF, collarH, collarOut, heapH } from './map.js';
import { coalLoad, lump } from './coal.js';
import { cullSmall } from '../../model/cull.js';
import { xfS } from '../../model/geo.js';

const { s0, s1, w, y0, y1, r: rc, lap } = TK;
const GATE = 0.5,
  FLOOR = 1.72;

/*                                                                                                      */
function ring(step, arc, front = GATE) {
  const pts = [],
    a = s0 + rc,
    b = s1 - rc,
    c = w - rc;
  const line = (p, q, n) => {
    const m = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let i = 0; i < m; i++) pts.push([lerp(p[0], q[0], i / m), lerp(p[1], q[1], i / m), n[0], n[1]]);
  };
  const turn = (cs, cz, a0, a1, last) => {
    for (let i = 0; i < arc + (last ? 1 : 0); i++) {
      const t = lerp(a0, a1, i / arc),
        ns = Math.cos(t),
        nz = Math.sin(t);
      pts.push([cs + ns * rc, cz + nz * rc, ns, nz]);
    }
  };
  const H = Math.PI / 2;
  line([s0, front], [s0, c], [-1, 0]);
  turn(a, c, 2 * H, H);
  line([a, w], [b, w], [0, 1]);
  turn(b, c, H, 0);
  line([s1, c], [s1, -c], [1, 0]);
  turn(b, -c, 0, -H);
  line([b, -w], [a, -w], [0, -1]);
  turn(a, -c, -H, -2 * H);
  line([s0, -c], [s0, -front], [-1, 0]);
  pts.push([s0, -front, -1, 0]);
  return pts;
}
const at = (q, y, o = 0) => [-(q[0] + q[2] * o), y, q[1] + q[3] * o];

/*                                                              */
function strip(g, R, prof, o = {}) {
  const S = R.map(prof),
    m = S[0].length,
    base = g.nv;
  for (let i = 0; i < R.length; i++)
    for (let j = 0; j < m; j++) {
      const A = S[i][Math.max(0, j - 1)],
        C = S[i][Math.min(m - 1, j + 1)],
        d = [C[0] - A[0], C[1] - A[1]],
        l = Math.hypot(...d) || 1;
      const sg = o.in ? -1 : 1,
        no = (d[1] / l) * sg,
        ny = (-d[0] / l) * sg;
      const p = at(R[i], S[i][j][1], S[i][j][0]);
      g.v(p, norm([-R[i][2] * no, ny, R[i][3] * no]), R[i][0] + R[i][1], p[1]);
    }
  for (let i = 0; i < R.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const q = base + i * m + j;
      g.quad(q, q + m, q + m + 1, q + 1);
    }
}

//
function tank(g) {
  const lod = g.lod,
    R = ring(lod ? 2.2 : 0.6, [6, 4, 2][lod], 0.0005);
  //
  M(g, 'plate', [0.5, 0.5, 0.5]);
  strip(g, R, () => [
    [0, y0],
    [0, lap + 0.02],
  ]);
  //
  const O = 0.022;
  strip(g, R, () => [
    [0, lap - 0.01],
    [O, lap],
    [O, lap + 0.006],
  ]);
  strip(g, R, () =>
    lod
      ? [
          [O, lap],
          [O, y1],
        ]
      : [
          [O, lap],
          [O, (lap + y1) / 2],
          [O, y1],
        ],
  );
  const each = ([a, b, d, f, p], fn) => {
    const n = Math.floor(Math.hypot(d - a, f - b) / p);
    for (let i = 0; i <= n; i++) fn(lerp(a, d, i / n), lerp(b, f, i / n));
  };
  //
  M(g, 'frame');
  g.ao(0.5);
  B(g, s0 + 0.05, s1 - 0.05, y0 - 0.01, y0 + 0.02, -w + 0.05, w - 0.05, 0);
  g.ao(1);
  //
  g.sides(() => {
    const strap = (s, a, b, o) => {
      M(g, 'seam');
      B(g, s - 0.1, s + 0.1, a, b, w + o - 0.005, w + o + 0.016, 0.01);
    };
    if (lod < 2) {
      for (const s of TK.up.slice(1, -1)) strap(s, lap + 0.11, y1 - 0.09, O);
      for (const s of TK.lo.slice(1, -1)) strap(s, y0 + 0.115, lap - 0.012, 0);
      //
      M(g, 'seam');
      B(g, s0 + rc, s1 - rc, y1 - 0.025, y1 + 0.01, w, w + O + 0.02, 0.008);
    }
    //
    M(g, 'seam');
    B(g, s0 + rc, s1 - rc, y0 - 0.01, y0 + 0.045, w - 0.01, w + 0.035, 0.008);
    //
    if (lod < 2) {
      M(g, 'rivet');
      TF.rows.forEach((r, i) => {
        if (lod && i !== 2) return;
        each(r, (s, y) =>
          head(g, P(s, y, w + (y > lap ? O : 0) + (i > 2 ? 0.016 : 0)), [0, 0, 1], 0.02, 0.72, lod ? 4 : 6),
        );
      });
    }
  });
  M(g, 'seam');
  B(g, s1 - 0.01, s1 + 0.035, y0 - 0.01, y0 + 0.045, -w + rc, w - rc, 0.008);
  if (lod === 0) {
    M(g, 'rivet');
    for (const r of TF.endRows) each(r, (z, y) => head(g, P(s1 + (y > lap ? O : 0), y, z), [-1, 0, 0], 0.02, 0.72, 6));
  }
}

function coping(g) {
  const lod = g.lod,
    R = ring([0.25, 0.6, 1.2][lod], [6, 4, 2][lod], GATE),
    n = [5, 3, 1][lod];
  const prof = (q, o) => {
    const h = collarH(q[0]),
      out = [];
    for (let i = 0; i <= n; i++) {
      const v = i / n;
      out.push([collarOut(q[0], v) + o, y1 - 0.01 + (h + 0.01) * v]);
    }
    return out;
  };
  M(g, 'collar');
  strip(g, R, (q) => prof(q, 0));
  M(g, 'inside');
  g.ao(0.7);
  strip(g, R, (q) => prof(q, -0.016), { in: true });
  g.ao(1);
  //
  M(g, 'bead');
  g.tube(
    R.map((q) => at(q, y1 + collarH(q[0]), collarOut(q[0], 1) - 0.006)),
    0.04,
    8,
  );
  if (lod < 2) {
    //
    g.sides(() => {
      M(g, 'seam');
      for (const s of [1.4, 2.6, 3.8, 5.0, 6.6, 7.9]) {
        const h = collarH(s),
          pts = [0, 0.5, 1].map((v) => P(s, y1 + h * v, w + collarOut(s, v) + 0.008));
        for (let i = 0; i < 2; i++) g.beam(pts[i], pts[i + 1], 0.13, 0.02, 0.006, { up: [0, 0, 1] });
        if (!lod)
          for (const v of [0.2, 0.5, 0.8])
            for (const e of [-0.035, 0.035])
              head(g, P(s + e, y1 + h * v, w + collarOut(s, v) + 0.02), [0, -0.3, 1], 0.018, 0.7, 5);
      }
      M(g, 'cast');
      for (const s of [6.2, 7.0, 7.8, 8.5])
        g.with(xfMul(xfT(X(s), y1, w - 0.01), xfRY(-Math.PI / 2)), () =>
          g.extrude(
            [
              [0, 0],
              [-0.16, 0],
              [0, collarH(s) * 0.9],
            ],
            -0.008,
            0.008,
            0,
          ),
        );
    });
  }
}

//
function front(g) {
  const lod = g.lod;
  //
  M(g, 'inside');
  g.ao(0.4);
  B(g, s0 - 0.012, s0 + 0.01, FLOOR, y1, -GATE, GATE, 0);
  g.ao(1);
  M(g, 'cast');
  for (const e of [-1, 1]) B(g, s0 - 0.07, s0 + 0.02, FLOOR, y1 + collarH(s0), e * GATE - 0.04, e * GATE + 0.04, 0.008);
  for (let i = 0; i < 4; i++) {
    M(g, 'wood', 0.35 + 0.1 * i);
    B(g, s0 - 0.05, s0 - 0.012, 2.2 + i * 0.2, 2.385 + i * 0.2, -GATE, GATE, 0.008, { grain: 2 });
  }
  M(g, 'bead');
  g.rod(P(s0 - 0.03, y1 + 0.02, -GATE), P(s0 - 0.03, y1 + 0.02, GATE), 0.025, 8);
  //
  M(g, 'deck');
  g.ao(0.8);
  B(g, s0 + 0.02, s0 + 0.5, y1 - 0.03, y1, -w + 0.06, w - 0.06, 0);
  g.ao(1);
  //
  M(g, 'tread');
  B(g, 0.14, s0 + 0.02, FLOOR - 0.04, FLOOR, -0.75, 0.75, 0.006);
  M(g, 'frame');
  g.ao(0.7);
  B(g, 0.24, s0 + 0.02, y0, FLOOR - 0.04, -0.7, 0.7, 0.01);
  g.ao(1);
  if (lod < 2) {
    const r = rng(5);
    for (let i = 0; i < (lod ? 10 : 40); i++) {
      const q = 0.03 + r() * 0.06,
        d = r();
      lump(g, P(s0 - 0.06 - d * 0.2, FLOOR + q * 0.5 + (1 - d) * 0.12, (r() * 2 - 1) * 0.5), q, r);
    }
  }
  g.sides(() => {
    //
    M(g, 'rung');
    g.pipe([P(s0, 1.9, 1.2), P(s0 - 0.08, 1.9, 1.2), P(s0 - 0.08, 2.7, 1.2), P(s0, 2.7, 1.2)], 0.017, 0.05, 8);
    //
    M(g, 'frame');
    for (const s of [0.3, 0.66]) B(g, s - 0.012, s + 0.012, 0.5, 1.25, 1.36, 1.5, 0.004);
    for (const y of [0.55, 0.9]) {
      M(g, 'tread');
      B(g, 0.3, 0.66, y, y + 0.03, 1.22, 1.52, 0.005);
    }
    //
    M(g, 'cast');
    g.at(X(0.75), 0.95, 1.0, () =>
      g.lathe(
        [
          [0, -0.12],
          [0.09, -0.1],
          [0.1, 0],
          [0.08, 0.1],
          [0.12, 0.12, 1],
          [0.12, 0.16, 1],
          [0, 0.16],
        ],
        14,
      ),
    );
    M(g, 'brass');
    along(g, P(0.66, 0.95, 1.0), [1, 0, 0], () =>
      g.lathe(
        [
          [0.06, 0],
          [0.075, 0.03, 1],
          [0.075, 0.08, 1],
          [0.055, 0.1],
          [0.055, 0.16],
        ],
        12,
      ),
    );
    hose(
      g,
      [
        P(0.52, 0.95, 1.0),
        P(0.3, 0.9, 1.02),
        P(0.12, 0.74, 1.06),
        P(-0.06, 0.74, 1.1),
        P(-0.22, 0.92, 1.13),
        P(-0.3, 1.08, 1.15),
      ],
      0.05,
    );
    if (lod < 2) {
      //
      M(g, 'steel');
      g.rod(P(s0 - 0.06, 1.0, 0.95), P(s0 - 0.06, 2.25, 0.95), 0.012, 6);
      M(g, 'iron');
      g.beam(P(0.7, 1.0, 1.0), P(s0 - 0.06, 1.0, 0.95), 0.03, 0.03, 0);
      for (const y of [1.5, 2.0]) B(g, s0 - 0.08, s0, y - 0.02, y + 0.02, 0.92, 0.98, 0);
      wheel(g, P(s0 - 0.06, 2.28, 0.95), [0, 1, 0], 0.1, 'red', 0.05);
    }
  });
  //
  if (lod < 2) {
    M(g, 'steel');
    g.rod(P(s0 - 0.1, 0.9, -0.68), P(s0 - 0.1, 2.55, -0.68), 0.018, 8);
    M(g, 'iron');
    for (const y of [1.4, 2.3]) B(g, s0 - 0.13, s0, y - 0.025, y + 0.025, -0.72, -0.64, 0.005);
    wheel(g, P(s0 - 0.1, 2.58, -0.68), [0, 1, 0], 0.2, 'iron', 0.05);
  }
}

//
function plank(g, a, b, h, t, r, tone) {
  M(g, 'wood', tone);
  g.beam(a, b, t, h, 0.01, { uvOff: r() * 7 });
}
function boards(g) {
  const lod = g.lod,
    D = TK.board,
    zb = w + 0.07;
  g.sides((sd) => {
    const r = rng(sd > 0 ? 31 : 77);
    for (let i = 0; i < 2; i++) {
      const a = D.s0 + i * 0.35 + r() * 0.25,
        b = D.s1 - i * 0.05,
        y = D.y + D.h * (i + 0.5),
        cut = lerp(a, b, 0.4 + r() * 0.25);
      const tilt = () => (r() - 0.5) * 0.025;
      plank(g, P(a, y + tilt(), zb), P(cut - 0.008, y + tilt(), zb), D.h - 0.014, 0.05, r, 0.3 + r() * 0.6);
      plank(g, P(cut + 0.008, y + tilt(), zb), P(b, y + tilt(), zb), D.h - 0.014, 0.05, r, 0.3 + r() * 0.6);
    }
    if (lod < 2)
      for (const s of TF.stakes) {
        const top = D.y + D.h * 2 - 0.03;
        M(g, 'iron');
        g.beam(
          P(s, y1 + 0.12, w + collarOut(s, 0.26) + 0.01),
          P(s, y1 + collarH(s) - 0.02, zb + 0.04),
          0.08,
          0.018,
          0.004,
          { up: [0, 0, 1] },
        );
        B(g, s - 0.04, s + 0.04, y1 + collarH(s) - 0.03, top, zb + 0.025, zb + 0.045, 0.005);
        if (!lod) {
          M(g, 'tool');
          for (const i of [0, 1]) nut(g, P(s, D.y + D.h * (i + 0.5), zb + 0.045), [0, 0, 1], 0.018, { washer: false });
        }
      }
  });
  //
  const e = TK.coalEnd,
    h = collarH(e),
    r = rng(12);
  M(g, 'collar');
  g.with(xfMul(xfT(X(e), y1, 0), xfRY(-Math.PI / 2)), () =>
    g.extrude(
      [
        [-w, -0.01],
        [w, -0.01],
        [w + 0.13, h],
        [-w - 0.13, h],
      ],
      -0.012,
      0.012,
      0,
    ),
  );
  M(g, 'bead');
  g.rod(P(e, y1 + h, -w - 0.13), P(e, y1 + h, w + 0.13), 0.03, 8);
  for (let i = 0; i < 2; i++) {
    const y = D.y + D.h * (i + 0.5);
    plank(
      g,
      P(e - 0.07, y, -zb + 0.03),
      P(e - 0.07, y + (r() - 0.5) * 0.02, zb - 0.03),
      D.h - 0.014,
      0.05,
      r,
      0.35 + r() * 0.5,
    );
  }
  if (lod < 2)
    for (const z of [-1.1, -0.37, 0.37, 1.1]) {
      M(g, 'iron');
      B(g, e - 0.045, e + 0.03, y1 + 0.05, D.y + D.h * 2 - 0.03, z - 0.04, z + 0.04, 0.005);
      g.beam(P(e + 0.02, y1 + 0.35, z), P(e + 0.3, y1, z), 0.05, 0.02, 0.004);
    }
}

//
function deck(g) {
  const lod = g.lod,
    e = TK.coalEnd,
    hs = TK.hatch,
    L = TK.hatchL,
    W = TK.hatchW,
    r = rng(8);
  M(g, 'deck');
  surf(
    g,
    lod ? 2 : 12,
    lod ? 2 : 10,
    (u, v) => P(lerp(e, s1 - 0.03, u), y1 + 0.01 * Math.sin(v * Math.PI), (v * 2 - 1) * (w - 0.03)),
    [0, 1, 0],
    { ao: (u, v, p) => 0.6 + 0.4 * clamp(Math.min(-p[0] - e, s1 + p[0], w - Math.abs(p[2])) / 0.3, 0, 1) },
  );
  //
  const y = y1 + 0.005;
  M(g, 'seam');
  B(g, hs - L - 0.08, hs + L + 0.08, y - 0.01, y + 0.015, -W - 0.08, W + 0.08, 0.006);
  M(g, 'cast');
  const ch = 0.2,
    t = 0.025;
  B(g, hs - L, hs - L + t, y, y + ch, -W, W, 0.005);
  B(g, hs + L - t, hs + L, y, y + ch, -W, W, 0.005);
  B(g, hs - L, hs + L, y, y + ch, -W, -W + t, 0.005);
  B(g, hs - L, hs + L, y, y + ch, W - t, W, 0.005);
  M(g, 'bead');
  for (const q of [-1, 1]) {
    g.rod(P(hs + q * L, y + ch, -W), P(hs + q * L, y + ch, W), 0.02, 6);
    g.rod(P(hs - L, y + ch, q * W), P(hs + L, y + ch, q * W), 0.02, 6);
  }
  M(g, 'water');
  g.ao(0.6);
  B(g, hs - L + t, hs + L - t, y + 0.08, y + 0.1, -W + t, W - t, 0);
  g.ao(1);
  if (!lod) {
    M(g, 'rivet');
    for (let z = -W; z <= W + 0.01; z += 0.17)
      for (const q of [-1, 1]) head(g, P(hs + q * (L + 0.045), y + 0.015, z), [0, 1, 0], 0.016, 0.8, 6);
  }
  g.with(xfMul(xfT(X(hs + L + 0.02), y + ch + 0.03, 0), xfRZ(0.3)), () => {
    const l = 2 * L + 0.06;
    M(g, 'paint');
    B(g, -l, 0, 0, 0.03, -W - 0.03, W + 0.03, 0.01);
    B(g, -l + 0.1, -0.1, 0.03, 0.06, -W + 0.1, W - 0.1, 0.02);
    M(g, 'iron');
    for (const z of [-0.55, 0, 0.55]) {
      B(g, -l * 0.75, 0.02, 0.03, 0.075, z - 0.035, z + 0.035, 0.006);
      g.rod([0, 0.01, z - 0.08], [0, 0.01, z + 0.08], 0.025, 8);
    }
    M(g, 'rung');
    g.pipe(
      [
        [l - 0.12, 0.03, -0.16],
        [l - 0.12, 0.13, -0.16],
        [l - 0.12, 0.13, 0.16],
        [l - 0.12, 0.03, 0.16],
      ],
      0.014,
      0.04,
      6,
    );
  });
  if (lod < 2) {
    M(g, 'iron');
    g.rod(P(hs - L + 0.02, y + ch, 0.5), P(hs - L + 0.06, y + ch + 0.27, 0.5), 0.012, 6);
  }
  //
  const locker = (s, z, l, d, h) => {
    M(g, 'paint');
    g.box(P(s, y + h / 2, z), [l, h, d], 0.015);
    M(g, 'cast');
    g.box(P(s, y + h + 0.02, z), [l + 0.05, 0.05, d + 0.05], 0.012);
    if (lod) return;
    const f = Math.sign(z);
    M(g, 'brass');
    g.box(P(s, y + h - 0.06, z + f * (d / 2 + 0.015)), [0.06, 0.1, 0.02], 0.005);
    M(g, 'iron');
    for (const q of [-0.3, 0.3]) g.box(P(s + q * l, y + h / 2, z), [0.05, h + 0.01, d + 0.015], 0.004);
  };
  locker(6.4, 1.08, 0.95, 0.5, 0.36);
  locker(8.45, -0.95, 0.6, 0.6, 0.32);
  if (lod < 2) {
    //
    for (const [s, z, h, q] of [
      [6.15, -1.15, 0.42, 'galv'],
      [6.5, -1.2, 0.34, 'red'],
      [6.3, -0.85, 0.3, 'copper'],
    ])
      g.at(X(s), y, z, () => {
        M(g, q);
        g.lathe(
          [
            [0.13, 0],
            [0.135, 0.02, 1],
            [0.13, h, 1],
            [0.05, h + 0.1],
            [0.035, h + 0.15, 1],
            [0, h + 0.15],
          ],
          14,
        );
        M(g, 'iron');
        g.pipe(
          [
            [-0.13, h - 0.02, 0],
            [-0.08, h + 0.22, 0],
            [0.08, h + 0.22, 0],
            [0.13, h - 0.02, 0],
          ],
          0.008,
          0.05,
          5,
        );
      });
    g.at(X(8.4), y, -0.25, () => {
      M(g, 'galv');
      g.lathe(
        [
          [0.12, 0],
          [0.16, 0.3, 1],
          [0.165, 0.31, 1],
          [0.15, 0.31, 1],
          [0.11, 0.03],
          [0, 0.03],
        ],
        16,
      );
      M(g, 'iron');
      g.tube(
        spline(
          [
            [0.16, 0.27, 0],
            [0.1, 0.2, 0.17],
            [-0.1, 0.2, 0.17],
            [-0.16, 0.27, 0],
          ],
          4,
        ),
        0.007,
        5,
      );
    });
    //
    const coil = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU * 3.2,
        q = 0.2 + 0.03 * Math.sin(i * 0.7);
      coil.push(P(6.55 + Math.cos(a) * q, y + 0.03 + i * 0.0028, 0.3 + Math.sin(a) * q));
    }
    M(g, 'rubber');
    g.tube(coil, 0.022, 6);
    M(g, 'brass');
    g.rod(coil[40], add(coil[40], [0.12, 0.01, 0.1]), 0.025, 8);
    //
    for (let i = 0; i < (lod ? 25 : 110); i++) {
      const q = 0.025 + r() * r() * 0.07,
        d = r() * r() * 1.2;
      lump(g, P(e + 0.08 + d, y + q * 0.4 + Math.max(0, 0.1 - d * 0.3), (r() * 2 - 1) * 1.4), q, r, [0, 1, 0], false);
    }
  }
  //
  g.at(X(8.65), y, 0.45, () => {
    M(g, 'cast');
    g.box([0, 0.15, 0], [0.1, 0.3, 0.1], 0.01);
    g.box([0, 0.01, 0], [0.24, 0.02, 0.24], 0.005);
    g.at(0, 0.46, 0, () =>
      g.with(xfRY(Math.PI), () => {
        latheX(
          g,
          [
            [0, -0.2],
            [0.1, -0.19],
            [0.15, -0.12],
            [0.16, 0.1, 1],
            [0.17, 0.11, 1],
            [0.17, 0.14, 1],
            [0.13, 0.14, 1],
            [0.13, 0.12],
          ],
          20,
        );
        M(g, 'brass');
        latheX(
          g,
          [
            [0.172, 0.1],
            [0.178, 0.12],
            [0.172, 0.145, 1],
            [0.13, 0.148, 1],
          ],
          20,
        );
        g.m(k.MAT.LAMP, 0);
        g.mat[2] = 0;
        g.tint(1, 1, 1);
        const b = g.v([0.135, 0, 0], [1, 0, 0], 0, 0);
        for (let i = 0; i <= 16; i++) {
          const a = (i / 16) * TAU;
          g.v([0.125, Math.cos(a) * 0.13, Math.sin(a) * 0.13], [1, 0, 0], Math.cos(a), Math.sin(a));
          if (i) g.tri(b, b + i, b + i + 1);
        }
      }),
    );
  });
  //
  M(g, 'rung');
  g.pipe([P(8.85, y, -1.25), P(8.85, y + 0.8, -1.25), P(8.85, y + 0.8, 0.1), P(8.85, y, 0.1)], 0.02, 0.1, 8);
  g.pipe([P(8.85, y + 0.8, -1.15), P(8.85, y + 0.8, -1.38), P(8.0, y + 0.8, -1.38), P(8.0, y, -1.38)], 0.02, 0.1, 8);
  if (lod < 2) g.rod(P(8.85, y + 0.3, -0.6), P(8.85, y + 0.8, -0.6), 0.018, 6);
}

//
/*                                                                            */
function shovel(g) {
  const lod = g.lod;
  M(g, 'tool', 0.9);
  const f = (u, v) => {
    const a = u * 2 - 1,
      hw = lerp(0.17, 0.19, v) * (v > 0.85 ? 1 - (v - 0.85) * 2.5 : 1);
    return [a * hw, v * 0.42, 0.06 * a * a * (0.4 + 0.6 * v) + 0.05 * Math.max(0, v - 0.8) * 5];
  };
  surf(g, lod ? 2 : 8, lod ? 2 : 6, f, [0, 0, 1], { uv: (u, v) => [v, u] });
  surf(g, lod ? 2 : 6, lod ? 2 : 4, (u, v) => add(f(u, v), [0, 0, -0.008]), [0, 0, -1], { uv: (u, v) => [v, u] });
  M(g, 'iron');
  g.lathe(
    [
      [0.03, 0.38],
      [0.024, 0.56, 1],
    ],
    8,
  );
  M(g, 'handle');
  g.cyl(0.028, 0.55, 1.0, 8, { caps: false });
  g.pipe(
    [
      [0, 0.98, 0],
      [-0.07, 1.08, 0],
      [-0.07, 1.16, 0],
    ],
    0.02,
    0.04,
    6,
  );
  g.pipe(
    [
      [0, 0.98, 0],
      [0.07, 1.08, 0],
      [0.07, 1.16, 0],
    ],
    0.02,
    0.04,
    6,
  );
  M(g, 'handle');
  g.rod([-0.09, 1.16, 0], [0.09, 1.16, 0], 0.028, 8);
}
/*                                                       */
function pick(g) {
  M(g, 'handle');
  g.lathe(
    [
      [0, 0],
      [0.032, 0.005],
      [0.027, 0.1],
      [0.026, 0.6],
      [0.032, 0.85],
      [0.032, 0.93],
      [0, 0.93],
    ],
    8,
  );
  M(g, 'handle');
  g.cyl(0.033, 0.04, 0.3, 8);
  M(g, 'tool', 0.7);
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = (i / 10) * 2 - 1;
    pts.push([t * 0.3, 0.89 - 0.08 * t * t, 0]);
  }
  g.tube(pts, (t) => 0.01 + 0.04 * Math.sin(Math.PI * t) ** 0.8, 6);
  g.box([0, 0.89, 0], [0.1, 0.11, 0.09], 0.012);
}
function tools(g) {
  const lod = g.lod,
    z = w + 0.11;
  g.sides((sd) => {
    //
    if (lod < 2)
      for (const s of TF.hooks) {
        M(g, 'iron');
        B(g, s - 0.045, s + 0.045, TK.rake.y - 0.1, TK.hook.y + 0.09, w, w + 0.02, 0.005);
        for (const y of [TK.rake.y, TK.hook.y])
          g.pipe([P(s, y - 0.045, w), P(s, y - 0.045, z + 0.05), P(s, y + 0.03, z + 0.06)], 0.016, 0.02, 6);
        if (!lod)
          for (const y of [TK.rake.y - 0.075, TK.hook.y + 0.055])
            nut(g, P(s, y, w + 0.015), [0, 0, 1], 0.014, { washer: false });
      }
    //
    const A = TK.rake,
      C = TK.hook,
      mid = lerp(A.s0, A.s1, 0.75);
    M(g, 'tool', 0.8);
    g.rod(P(A.s0, A.y, z), P(mid, A.y, z), 0.03, 8);
    M(g, 'burnt');
    g.rod(P(mid, A.y, z), P(A.s1, A.y, z), 0.03, 8);
    g.with(xfMul(xfT(X(A.s1), A.y, z), xfRY(1.0)), () => {
      g.box([0, 0, 0], [0.03, 0.2, 0.26], 0.006);
      g.box([0.04, 0, 0], [0.1, 0.08, 0.08], 0.012);
    });
    M(g, 'handle');
    g.rod(P(A.s0, A.y, z), P(A.s0 + 0.7, A.y, z), 0.04, 8);
    M(g, 'tool', 0.8);
    g.rod(P(A.s0, A.y - 0.12, z), P(A.s0, A.y + 0.12, z), 0.028, 8);
    //
    const m2 = lerp(C.s0, C.s1, 0.72);
    M(g, 'tool', 0.8);
    g.rod(P(C.s0, C.y, z + 0.005), P(m2, C.y, z + 0.005), 0.027, 8);
    M(g, 'burnt');
    g.pipe([P(m2, C.y, z + 0.005), P(C.s1, C.y, z + 0.005), P(C.s1 + 0.04, C.y - 0.2, z + 0.005)], 0.027, 0.04, 8);
    if (lod < 2) {
      M(g, 'tool', 0.8);
      const ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ring.push(P(C.s0 - 0.11 + Math.cos(a) * 0.11, C.y + Math.sin(a) * 0.07, z + 0.005));
      }
      g.tube(ring, 0.02, 6, { closed: true });
    }
    //
    const s = TK.tools;
    g.with(xfMul(xfMul(xfT(X(s - 0.13), 1.42, w + 0.07), xfRZ(0.05)), xfS(1.12)), () => shovel(g));
    g.with(xfMul(xfMul(xfT(X(s + 0.22), 1.7, w + 0.09), xfRZ(-0.08)), xfS(1.08)), () => pick(g));
    if (lod < 2) {
      M(g, 'iron');
      for (const [q, y] of [
        [s - 0.09, 2.3],
        [s + 0.15, 2.55],
        [s + 0.19, 2.1],
      ]) {
        B(g, q - 0.06, q + 0.06, y - 0.04, y + 0.04, w, w + 0.03, 0.004);
        B(g, q - 0.045, q + 0.045, y - 0.025, y + 0.025, w, w + 0.13, 0.005);
      }
    }
  });
  //
  if (lod < 2)
    g.with(xfMul(xfMul(xfT(X(2.3), heapH(2.3, 0.5) - 0.15, 0.5), xfRY(0.5)), xfMul(xfRZ(-0.95), xfS(1.1))), () =>
      shovel(g),
    );
}

//
function ladder(g, h, flare) {
  //
  const hw = TF.hw,
    o = 0.11;
  M(g, 'iron');
  for (const e of [-1, 1]) {
    g.pipe(
      [
        [e * hw, -0.02, 0],
        [e * hw, 0.04, o],
        [e * hw, h - 0.1, o],
        [e * hw, h + flare[1], o + flare[0]],
        [e * hw, h + flare[1] + 0.32, o + flare[0]],
        [e * hw, h + flare[1] + 0.4, flare[0] - 0.12],
        [e * hw, h + flare[1] - 0.05, flare[0] - 0.16],
      ],
      0.026,
      0.09,
      8,
    );
    if (g.lod < 2)
      for (const y of [0.04, 0.75, h - 0.12]) {
        g.box([e * hw, y, 0.008], [0.08, 0.08, 0.016], 0.004);
        g.rod([e * hw, y, 0], [e * hw, y, o], 0.014, 6);
      }
  }
  M(g, 'rung');
  for (const y of TF.rungs) g.rod([-hw, y - y0, o], [hw, y - y0, o], 0.024, 8);
}
function fittings(g) {
  const lod = g.lod;
  g.sides(() => {
    for (const s of [TK.ladderF, TK.ladderR])
      g.with(xfT(X(s), y0, w + 0.01), () => ladder(g, y1 - y0, [collarOut(s, 1), collarH(s)]));
    //
    const s = TK.ladderR + 0.3;
    M(g, 'frame');
    g.pipe(
      [P(s - 0.18, 1.05, 1.44), P(s - 0.18, 0.55, 1.5), P(s + 0.18, 0.55, 1.5), P(s + 0.18, 1.05, 1.44)],
      0.016,
      0.04,
      6,
    );
    M(g, 'tread');
    B(g, s - 0.18, s + 0.18, 0.54, 0.565, 1.38, 1.54, 0.004);
    //
    if (lod < 2) {
      const G = TF.gauge;
      g.with(xfMul(xfT(X(G.s + 0.05), G.y, w + 0.02), xfS(1.1)), () => {
        M(g, 'brass');
        latheZ(
          g,
          [
            [0.13, 0],
            [0.13, 0.03, 1],
            [0.115, 0.05, 1],
            [0.1, 0.05, 1],
            [0.1, 0.035],
          ],
          20,
        );
        M(g, 'lens');
        latheZ(
          g,
          [
            [0.1, 0.036],
            [0, 0.04],
          ],
          20,
        );
        M(g, 'soot');
        g.with(xfRZ(0.7), () => g.box([0, 0.035, 0.045], [0.014, 0.09, 0.006], 0));
        if (!lod) {
          M(g, 'iron');
          for (let i = 0; i < 4; i++) {
            const a = i * 1.5708 + 0.78;
            nut(g, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0], [0, 0, 1], 0.014, { washer: false });
          }
        }
      });
      //
      for (let i = 0; i < 3; i++) {
        const p = P(G.s - 0.25, 1.98 + i * 0.3, w + 0.01);
        M(g, 'brass');
        along(g, p, [0, 0, 1], () =>
          g.lathe(
            [
              [0.045, 0],
              [0.045, 0.03, 1],
              [0.024, 0.035, 1],
              [0.024, 0.1, 1],
              [0, 0.105],
            ],
            8,
          ),
        );
        g.rod(add(p, [0, 0, 0.09]), add(p, [0, -0.08, 0.1]), 0.016, 6);
      }
    }
  });
  //
  g.with(xfMul(xfT(X(s1 + 0.01), y0, TF.rearLadder), xfRY(-Math.PI / 2)), () =>
    ladder(g, y1 - y0, [collarOut(s1, 1), collarH(s1)]),
  );
  M(g, 'iron');
  g.pipe(
    [
      P(s1 - 0.15, y1, -1.2),
      P(s1 - 0.15, y1 + 0.3, -1.2),
      P(s1 + 0.14, y1 + 0.3, -1.2),
      P(s1 + 0.1, y1 - 0.1, -1.2),
      P(s1 + 0.1, 1.25, -1.2),
      P(s1 + 0.16, 1.15, -1.2),
    ],
    0.035,
    0.08,
    10,
  );
  if (lod < 2) {
    flange(g, P(s1 + 0.1, 2.2, -1.2), [0, 1, 0], 0.035);
    for (const y of [1.6, 2.6]) B(g, s1, s1 + 0.14, y - 0.02, y + 0.02, -1.25, -1.15, 0.004);
  }
  M(g, 'rung');
  g.pipe([P(s1, 1.6, -0.95), P(s1 + 0.08, 1.6, -0.95), P(s1 + 0.08, 1.6, -0.35), P(s1, 1.6, -0.35)], 0.017, 0.04, 8);
  g.pipe([P(s1, 1.6, 0.1), P(s1 + 0.08, 1.6, 0.1), P(s1 + 0.08, 1.6, 0.6), P(s1, 1.6, 0.6)], 0.017, 0.04, 8);
  //
  if (lod < 2)
    g.sides(() =>
      g.at(X(s1 + 0.1), 2.62, 1.36, () => {
        M(g, 'iron');
        g.box([0.06, -0.12, -0.04], [0.12, 0.03, 0.03], 0.004);
        g.lathe(
          [
            [0, -0.12],
            [0.05, -0.11],
            [0.07, -0.07],
            [0.07, 0.07, 1],
            [0.08, 0.08, 1],
            [0.04, 0.13, 1],
            [0, 0.16],
          ],
          12,
        );
        for (const d of [
          [-1, 0, 0],
          [0, 0, 1],
        ])
          along(g, [0, 0, 0], d, () => {
            M(g, 'brass');
            g.lathe(
              [
                [0.05, 0.05],
                [0.055, 0.1, 1],
                [0.045, 0.1],
              ],
              12,
            );
            g.m(k.MAT.LAMP, 1);
            g.mat[2] = 0;
            g.tint(1, 1, 1);
            g.lathe(
              [
                [0.046, 0.095],
                [0, 0.105],
              ],
              12,
            );
          });
      }),
    );
}

//
function frame(g) {
  const lod = g.lod,
    [b0, b1] = TF.sill;
  //
  M(g, 'frame');
  g.ao(0.55);
  B(g, s0, s1, 0.86, b1, -0.3, 0.3, 0.01);
  g.ao(0.8);
  //
  for (const s of [2.0, 7.4]) {
    B(g, s - 0.18, s + 0.18, 0.84, b1, -1.25, 1.25, 0.01);
    g.at(X(s), 0.78, 0, () => g.cyl(0.18, 0, 0.1, 12));
  }
  for (const s of [3.6, 4.7, 5.8]) B(g, s - 0.06, s + 0.06, 1.08, b1, -1.4, 1.4, 0.005);
  g.ao(1);
  g.sides(() => {
    //
    M(g, 'frame');
    B(g, s0, s1, b0, b1, 1.36, 1.4, 0.005);
    B(g, s0, s1, b1 - 0.035, b1, 1.36, 1.5, 0.006);
    B(g, s0, s1, b0, b0 + 0.035, 1.36, 1.5, 0.006);
    if (lod < 2) {
      //
      M(g, 'cast');
      for (const s of [2.0, 3.6, 4.7, 5.8, 7.4]) {
        g.extrude(
          [
            [X(s - 0.28), b1 - 0.03],
            [X(s + 0.28), b1 - 0.03],
            [X(s + 0.14), b0 + 0.03],
            [X(s - 0.14), b0 + 0.03],
          ],
          1.4,
          1.42,
          0,
        );
        if (!lod) {
          M(g, 'rivet');
          for (const [a, y] of [
            [-0.18, 1.22],
            [0, 1.22],
            [0.18, 1.22],
            [-0.08, 1.09],
            [0.08, 1.09],
          ])
            head(g, P(s + a, y, 1.42), [0, 0, 1], 0.018, 0.8, 6);
          M(g, 'cast');
        }
      }
      if (!lod) {
        M(g, 'rivet');
        for (let s = s0 + 0.2; s < s1 - 0.1; s += 0.2) head(g, P(s, 1.15, 1.4), [0, 0, 1], 0.016, 0.8, 5);
      }
    }
    //
    M(g, 'iron');
    g.rod(P(0.5, 0.97, 1.25), P(8.9, 0.97, 1.25), 0.02, 6);
  });
  //
  M(g, 'frame');
  B(g, s1 - 0.12, s1 + 0.1, 0.98, b1, -1.5, 1.5, 0.012);
  B(g, s0 - 0.12, s0 + 0.15, 0.98, b1, -1.3, 1.3, 0.012);
  B(g, s0 - 0.12, s0 + 0.15, 0.78, 0.98, -0.35, 0.35, 0.012);
  M(g, 'cast');
  B(g, s1 - 0.1, s1 + 0.1, 0.98, 1.06, -0.3, 0.3, 0.008);
  for (const e of [-1, 1]) {
    B(g, s1 + 0.08, s1 + 0.16, 0.76, 1.06, e * 0.2 - 0.04, e * 0.2 + 0.04, 0.008);
    g.at(X(s1 + 0.1), 1.14, e * 1.2, () =>
      latheX(
        g,
        [
          [0, -0.04],
          [0.05, -0.06],
          [0.1, -0.06, 1],
          [0.11, 0, 1],
        ],
        14,
      ),
    );
  }
  B(g, s1 + 0.08, s1 + 0.16, 1.0, 1.07, -0.25, 0.25, 0.008);
  //
  M(g, 'steel');
  g.pipe(
    [P(s1 + 0.14, 1.0, -1.45), P(s1 + 0.15, 1.24, -1.42), P(s1 + 0.15, 1.24, -0.3), P(s1 + 0.25, 1.08, -0.05)],
    0.013,
    0.05,
    6,
  );
  M(g, 'iron');
  g.box(P(s1 + 0.1, 0.97, 0.35), [0.07, 0.06, 0.06], 0.01);
  g.rod(P(s1 + 0.1, 0.97, 0.35), P(s1 - 0.2, 0.97, 0.35), 0.02, 6);
  M(g, 'red');
  g.box([X(s1 + 0.1) + 0.04, 1.01, 0.35], [0.1, 0.015, 0.02], 0.003);
  //
  const m = 4.7;
  //
  g.at(X(m - 0.3), 0.86, 1.0, () => {
    M(g, 'paint');
    latheX(
      g,
      [
        [0, -0.72],
        [0.12, -0.7],
        [0.19, -0.64],
        [0.2, -0.58, 1],
        [0.2, 0.58, 1],
        [0.19, 0.64],
        [0.12, 0.7],
        [0, 0.72],
      ],
      20,
      { crease: 60 },
    );
    M(g, 'iron');
    for (const x of [-0.38, 0.38]) {
      latheX(
        g,
        [
          [0.2, x - 0.03],
          [0.212, x - 0.03, 1],
          [0.212, x + 0.03, 1],
          [0.2, x + 0.03],
        ],
        20,
      );
      g.box([x, 0.3, 0], [0.06, 0.3, 0.3], 0.005);
    }
    if (!lod) {
      M(g, 'brass');
      g.cyl(0.02, -0.28, -0.19, 6);
    }
  });
  //
  const cyl = (s, z) =>
    g.at(X(s), 0.84, z, () => {
      M(g, 'cast');
      latheX(
        g,
        [
          [0, -0.3],
          [0.12, -0.28],
          [0.17, -0.24, 1],
          [0.17, -0.2, 1],
          [0.15, -0.2, 1],
          [0.15, 0.18, 1],
          [0.17, 0.18, 1],
          [0.17, 0.22, 1],
          [0.07, 0.3, 1],
          [0.05, 0.45, 1],
          [0, 0.45],
        ],
        18,
      );
      M(g, 'steel');
      g.rod([0.4, 0, 0], [0.75, 0, 0], 0.025, 8);
      M(g, 'iron');
      g.box([0.75, 0, 0], [0.1, 0.07, 0.08], 0.01);
      g.box([0, 0.3, 0], [0.2, 0.32, 0.2], 0.01);
      if (!lod)
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          head(g, [0.22, Math.cos(a) * 0.155, Math.sin(a) * 0.155], [1, 0, 0], 0.014, 0.9, 5);
        }
    });
  cyl(m, -0.75);
  cyl(5.75, 0.62);
  //
  M(g, 'iron');
  const lv = (a, b) => g.beam(a, b, 0.07, 0.03, 0.006);
  lv(P(m - 0.75, 0.84, -0.8), P(m - 0.6, 0.84, 0.45));
  lv(P(5.0, 0.84, 0.68), P(5.15, 0.84, -0.45));
  g.rod(P(m - 0.62, 0.84, 0.35), P(2.9, 0.62, 0.3), 0.018, 6);
  g.rod(P(5.13, 0.84, -0.35), P(6.5, 0.62, -0.3), 0.018, 6);
  g.rod(P(m - 0.68, 0.84, -0.2), P(5.07, 0.84, 0.1), 0.018, 6);
  if (lod < 2) {
    for (const [s, z] of [
      [m - 0.62, 0.35],
      [5.13, -0.35],
      [m - 0.68, -0.2],
      [5.07, 0.1],
    ])
      g.at(X(s), 0.8, z, () => g.cyl(0.025, 0, 0.08, 6));
    //
    for (const [s, z] of [
      [3.4, 0.32],
      [6.0, -0.32],
    ])
      g.pipe([P(s, 1.0, z - 0.12), P(s, 0.66, z - 0.1), P(s, 0.66, z + 0.1), P(s, 1.0, z + 0.12)], 0.012, 0.03, 5);
    //
    g.at(X(m + 0.75), 0.95, 1.05, () => {
      M(g, 'cast');
      g.box([0, 0, 0], [0.22, 0.2, 0.18], 0.02);
      M(g, 'brass');
      latheX(
        g,
        [
          [0.07, 0.1],
          [0.07, 0.2, 1],
          [0.04, 0.24, 1],
          [0, 0.24],
        ],
        12,
      );
    });
    M(g, 'copper');
    g.pipe(
      [P(m + 0.4, 0.86, 1.0), P(m + 0.55, 0.86, 1.0), P(m + 0.55, 0.95, 1.05), P(m + 0.65, 0.95, 1.05)],
      0.014,
      0.05,
      6,
    );
    g.pipe([P(m + 0.75, 0.86, 1.05), P(m + 0.75, 0.72, 1.05), P(6.1, 0.72, 0.62), P(6.05, 0.84, 0.62)], 0.014, 0.06, 6);
    g.pipe([P(m + 0.8, 1.04, 1.1), P(m + 0.8, 1.1, 1.25), P(m + 0.8, 0.97, 1.25)], 0.014, 0.04, 6);
    g.pipe([P(m + 0.75, 0.9, 0.96), P(m + 0.75, 0.8, -0.6), P(m + 0.3, 0.84, -0.75)], 0.014, 0.06, 6);
  }
}

export function buildTender(g) {
  k.reseed(11);
  g.setBone(0);
  g.ao(1);
  g.wear = 0;
  if (g.lod === 2) cullSmall(g, { size: 0.45, thin: 0.1 });
  tank(g);
  coping(g);
  front(g);
  boards(g);
  coalLoad(g);
  deck(g);
  tools(g);
  fittings(g);
  frame(g);
  g.ao(1);
}
