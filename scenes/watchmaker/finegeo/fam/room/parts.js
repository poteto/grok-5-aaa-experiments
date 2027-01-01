import * as k from './kit.js';
import { hash } from '../../core/mesh.js';
import { bob, finial, column, leg, weightCyl } from './clocks.js';
import { knob, beadBoard, shelf, stile } from './joinery.js';
import { rope, roll } from './works.js';
import { tie } from './books.js';
const {
  TAU,
  clamp,
  mix,
  sstep,
  T,
  RX,
  RY,
  RZ,
  SC,
  mm,
  chain,
  turn,
  fluted,
  arc,
  curve,
  sheet,
  frame,
  rim,
  box,
  tube,
  lathe,
  prism,
  fillet,
  smoothPath,
  resample,
  as,
  tint,
  near,
  owner,
  up,
  spindle,
  screw,
  XY,
  metal,
} = k;

const SKIP =
  /^(p\.(scatter|screw|spring|tray|toolCup|pinion|crown|bridge|barrel|watchCase|movementPlate|looseDial|paperStack|sheet)|shop\.jarOf|more\.(envelope|lying|ticket|ticketSpike)|ho\.ticket|gen\.shell|gen\.floor)$/;
const skipped = (c) => {
  for (let q = c.up; q; q = q.up) if (SKIP.test(q.fn)) return true;
  return false;
};

function wound(O, r0, r1, rm, y0, y1, pitch = 4) {
  const F = O.fine,
    n = clamp(Math.round((y1 - y0) / (F ? pitch : pitch * 2.5)), 3, 24),
    P = [];
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2),
      base = t < 0.5 ? mix(r0, rm, t * 2) : mix(rm, r1, t * 2 - 1),
      on = i % 2;
    P.push([base + (on ? pitch * 0.18 : -pitch * 0.15), mix(y0, y1, t), on ? 0.4 : 0, on ? 1 : 0.7]);
  }
  turn(O, P, { n: O.n(rm, 12, F ? 32 : 16), cav: 0, uv: 'around' });
  O.dev(2.5);
}

function latheH(O, c, prof, n, o = {}) {
  const m = prof.length;
  if (m < 2 || skipped(c)) return false;
  const F = O.fine,
    id = O.s.id,
    sc = O.sc;
  let rmax = 0,
    y0 = 1e9,
    y1 = -1e9;
  for (const p of prof) {
    rmax = Math.max(rmax, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  const R = rmax * sc,
    H = y1 - y0,
    own = owner(c),
    last = prof[m - 1];
  const N0 = n ? Math.max(5, Math.round(n * clamp(c.lod, 0.5, 1.3))) : 16;
  const seg = (lo = 10, hi = 64) => Math.max(Math.min(N0, 32), O.n(rmax, F ? lo : 8, F ? hi : Math.max(12, hi >> 1)));
  const uv = o.axial !== false ? 'axial' : 'around';
  if (o.uvr) {
    if (R < 10) return false;
    lathe(
      O,
      prof.map((p) => [p[0] + 0.2, p[1]]),
      { n: F ? 16 : 8, a0: o.a0, a1: o.a1, uvr: o.uvr },
    );
    O.dev(1.5);
    return;
  }
  if (o.wob || (o.a1 !== undefined && o.a1 !== 360)) return false;
  if (R < 3.5 || O.piece.area < 24) return false;
  if (m === 16 && near(prof[0][0], 14) && near(last[1], 100)) return finial(O, sc);
  if (m === 13 && prof[0][0] === 0 && last[0] === 0 && near(prof[0][1], -last[1] / 1.7, 0.05)) {
    const r = last[1] / 0.17;
    return bob(O, r);
  }
  if (m > 14 && prof[1][2] === 1 && near(prof[1][1], last[1] * 0.04) && near(prof[2][0], prof[0][0] * 0.7))
    return prof[0][0] > 22 ? leg(O, last[1], prof[0][0]) : column(O, last[1], prof[0][0]);
  if (m === 6 && last[0] === 0 && near(last[1], prof[3][0] * 1.9) && near(prof[0][0], prof[3][0] * 0.9))
    return knob(O, prof[3][0]);
  if (o.lobes) {
    const P = smoothPath(
      prof.map((p) => [p[0], p[1], p[2] || 0, p[3] ?? 1]),
      F ? 2 : 1,
      { crease: 60 },
    );
    const amp = o.amp || 0.1;
    lathe(O, P, {
      n: o.lobes * (F ? 6 : 3),
      uv,
      disp: (t, i, r) => {
        const w = Math.cos(o.lobes * t);
        return [r * amp * w, 0, 0.75 + 0.25 * (w * 0.5 + 0.5)];
      },
    });
    O.dev(rmax * amp);
    return;
  }
  if (
    m >= 4 &&
    m <= 10 &&
    near(prof[0][0], last[0]) &&
    near(prof[0][1], last[1]) &&
    prof[0][1] < 0 &&
    near(prof[0][0], prof[0][0]) &&
    Math.abs(prof[0][1] + last[1]) > 0
  ) {
    const rr = -prof[0][1],
      RR = prof[0][0];
    if (own === 'ho.coil' || own === 'ho.twine') {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * TAU;
        pts.push([Math.cos(a) * RR, 0, Math.sin(a) * RR]);
      }
      rope(O, pts, rr, { most: 160 });
      O.dev(rr * 0.6);
      return;
    }
    lathe(O, arc(RR, 0, rr, -90, 270, F ? 10 : 6, 0.3), { n: seg(16, 56), uv: 'around' });
    O.dev(Math.max(rr * 0.5, RR * 0.04));
    return;
  }
  if (/spool|twine/.test(own) && (m === 3 || m === 5) && prof[0][0] > 0) {
    const a = m === 5 ? prof[1] : prof[0],
      b = m === 5 ? prof[3] : prof[2],
      mid = prof[m >> 1];
    wound(O, a[0], b[0], mid[0], a[1], b[1], id === 2 ? 3 : 5);
    return;
  }
  if (/twine/.test(own) && prof[0][0] === 0 && last[0] === 0 && y0 < 0) {
    const sy = y1 / rmax,
      P = [];
    const q = F ? 28 : 12;
    for (let i = 0; i <= q; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / q;
      P.push([Math.max(0.01, rmax * Math.cos(a)), rmax * sy * Math.sin(a)]);
    }
    lathe(O, P, {
      n: F ? 40 : 16,
      uv: 'around',
      disp: (t, i, r, y) => {
        const w = Math.sin(t * 9 + y * 0.25) * 0.5 + Math.sin(t * 7 - y * 0.3) * 0.5;
        return [r * 0.04 * w, 0, 0.75 + 0.25 * (w * 0.5 + 0.5)];
      },
    });
    O.dev(rmax * 0.06);
    return;
  }
  if (/rolls/.test(own) && id === 5) {
    roll(O, rmax, y0, y1, { inner: 0.55 });
    O.dev(3);
    return;
  }
  if (/tin|Tin|hatBox/.test(own)) {
    const e = clamp(rmax * 0.05, 1, 3);
    if (last[0] === 0 && m === 3) {
      turn(
        O,
        F
          ? [
              [rmax - e, y0, 0, 0.6],
              [rmax + e * 0.4, y0 + e * 0.5, 0.8],
              [rmax + e * 0.4, y0 + e * 1.3, 0.8],
              [rmax, y0 + e * 1.8, 0, 0.8],
              [rmax, y1 - e, 0.6],
              [rmax - e * 0.4, y1 - e * 0.2, 1],
              [rmax - e * 1.2, y1, 0.8],
              [rmax * 0.82, y1, 0.3],
              [rmax * 0.78, y1 - e * 0.8, 0, 0.7],
              [rmax * 0.6, y1 - e * 0.8, 0, 0.85],
              [rmax * 0.56, y1 - e * 0.2, 0.5],
              [0, y1 - e * 0.2],
            ]
          : [
              [rmax, y0, 0.5, 0.7],
              [rmax + e * 0.4, y0 + e, 0.8],
              [rmax, y1 - e, 0.8],
              [rmax - e, y1, 0.8],
              [rmax * 0.8, y1 - e * 0.6, 0, 0.8],
              [0, y1 - e * 0.4],
            ],
        { n: seg(16, 48), cav: 0 },
      );
      O.dev(e * 1.5);
      return;
    }
    if (near(prof[0][1], 0) && last[0] === rmax && m <= 3) {
      turn(
        O,
        [
          [rmax - e, 0, 0, 0.7],
          [rmax + e * 0.3, e * 0.6, 0.8],
          [rmax + e * 0.3, e * 1.4, 0.8],
          [rmax - 0.2, e * 2, 0, 0.8],
          [rmax - 0.2, y1 - e * 2, 0, 1],
          [rmax - 0.2, y1, 0, 0.6],
        ],
        { n: seg(16, 48), cav: 0 },
      );
      O.dev(e * 1.5);
      return;
    }
  }
  if (own === 'lt.cans' && m === 5) {
    const e = rmax * 0.05;
    turn(
      O,
      [
        [rmax - e, 0],
        [rmax + e * 0.4, e, 0.8],
        [rmax, e * 2, 0, 0.8],
        [rmax, y1 * 0.12],
        [rmax + e * 0.5, y1 * 0.14, 0.6],
        [rmax, y1 * 0.16],
        [rmax, y1 * 0.82],
        [rmax + e * 0.5, y1 * 0.84, 0.6],
        [rmax, y1 * 0.86],
        [rmax, y1 - e * 2],
        [rmax + e * 0.5, y1 - e, 1],
        [rmax, y1, 1],
        [rmax - e * 1.5, y1, 0.6],
        [rmax - e * 2, y1 - e * 1.5, 0, 0.6],
        [rmax * 0.7, y1 - e * 1.5, 0, 0.8],
        [rmax * 0.65, y1 - e * 0.7, 0.5],
        [0, y1 - e * 0.7],
      ],
      { n: seg(16, 48), cav: 0 },
    );
    O.dev(e * 1.5);
    return;
  }
  if (/ottle/.test(own) && id === 8 && m >= 4 && m <= 8 && y0 < 1) {
    const P = prof.filter((p, i) => !(i === 0 && p[0] === 0));
    const neck = P.reduce((a, p) => (p[0] > 0 && p[1] > y1 * 0.6 && p[0] < a ? p[0] : a), rmax);
    const sh = P.find((p) => p[0] < rmax * 0.99 && p[1] > 1) || [rmax, y1 * 0.7],
      st = P.filter((p) => near(p[0], rmax)).pop() || [rmax, y1 * 0.55];
    const nk = P.find((p) => near(p[0], neck)) || [neck, y1 * 0.8];
    const top = last[0] === 0;
    const Q = [
      [rmax * 0.9, 0, 0, 0.8],
      [rmax, rmax * 0.12],
      [rmax, st[1]],
      ...curve(
        [
          [rmax, st[1] + 0.1],
          [mix(rmax, neck, 0.25), mix(st[1], nk[1], 0.5)],
          [mix(rmax, neck, 0.8), mix(st[1], nk[1], 0.85)],
          [neck, nk[1]],
        ],
        F ? 3 : 1,
      ),
    ];
    if (top)
      Q.push(
        [neck, y1 - rmax * 0.25, 0, 0.8],
        [neck * 1.25, y1 - rmax * 0.2, 0.6],
        [neck * 1.25, y1 - rmax * 0.05, 0.6],
        [neck, y1],
        [0, y1],
      );
    else Q.push([neck, y1]);
    void sh;
    turn(O, Q, { n: seg(14, 40), cav: 0 });
    O.dev(rmax * 0.12);
    return;
  }
  if (/ottle/.test(own) && id !== 10 && R < 20) {
    const rows = F ? 4 : 2,
      P = [];
    for (let i = 0; i <= rows; i++)
      P.push([rmax, mix(y0, mix(y0, y1, 0.75), i / rows), 0.4, 1, i === 0 || i === rows ? 0.2 : 1]);
    if (F && m === 4 && own === 'more.oilBottle') {
      fluted(
        O,
        [
          [rmax, y0, 0, 0.8, 0.5],
          [rmax, prof[1][1], 0.5, 1, 1],
          [rmax * 0.9, prof[1][1] + 1, 0.5, 1, 0],
        ],
        14,
        { kind: 'reed', depth: rmax * 0.08, per: 3 },
      );
      turn(
        O,
        [
          [rmax * 0.9, prof[1][1] + 1],
          [prof[2][0], prof[2][1]],
          [0, y1],
        ],
        { n: 16, cav: 0 },
      );
    } else
      turn(
        O,
        m === 4 && prof[0][0] === 0
          ? [
              [rmax * 0.9, y0],
              [rmax, y1 - 2],
              [rmax * 0.85, y1],
              [0, y1],
            ]
          : prof,
        { n: seg(10, 20), cav: 0 },
      );
    void P;
    O.dev(1.5);
    return;
  }
  if (/oil[cC]an/.test(own) && m >= 6 && rmax > 30) {
    const yb = prof.find((p) => p[0] >= rmax * 0.9 && p[1] > 20)?.[1] || y1 * 0.5,
      nk = prof.find((p) => p[0] > 0 && p[0] < rmax * 0.4) || [rmax * 0.3, y1 * 0.9];
    turn(
      O,
      [
        [rmax * 0.95, 0],
        [rmax * 1.04, 2, 1],
        [rmax * 1.04, 5, 1],
        [rmax, 7, 0, 0.7],
        [rmax, yb - 6],
        [rmax * 1.03, yb - 4, 1],
        [rmax * 1.03, yb - 1, 1],
        [rmax * 0.97, yb + 1, 0, 0.7],
        ...curve(
          [
            [rmax * 0.95, yb + 2],
            [mix(rmax, nk[0], 0.5) * 1.05, mix(yb, nk[1], 0.55)],
            [nk[0], nk[1]],
          ],
          F ? 4 : 2,
        ),
        [nk[0] * 1.15, nk[1] + 1, 0.8, 0.8],
      ],
      { n: seg(20, 56), cav: 0.2 },
    );
    fluted(
      O,
      [
        [nk[0] * 1.15, nk[1] + 1, 0.5, 1, 1],
        [nk[0] * 1.15, y1 - 2, 0.8, 1, 1],
        [nk[0], y1, 0.5, 1, 0],
      ],
      16,
      { kind: 'reed', depth: 1.2, per: F ? 4 : 3 },
    );
    turn(
      O,
      [
        [nk[0], y1],
        [0, y1 + 2],
      ],
      { n: 16, cav: 0 },
    );
    O.dev(4);
    return;
  }
  if (/ho\.(weight|cradle)/.test(own) && m === 6) {
    const r = rmax,
      h = prof[2][1],
      g = (y) => [
        [r, y - 3, 0.3],
        [r - 1.3, y - 1.5, 0, 0.6],
        [r - 1.3, y + 1.5, 0, 0.6],
        [r, y + 3, 0.6],
      ];
    turn(
      O,
      [
        [0, 0],
        [r - 3, 0],
        [r, 3, 1],
        ...g(12),
        ...g(h - 10),
        [r, h, 0.8],
        [r * 0.8, h + 3, 0.5],
        [prof[3][0], prof[3][1], 0.8],
        [prof[4][0], prof[4][1]],
        [0, y1],
      ],
      { n: seg(16, 36), cav: 0.2 },
    );
    O.dev(3);
    return;
  }
  if (own === 'lt.rail') {
    turn(
      O,
      [
        [9.5, 0, 0, 0.7],
        [9.5, 4, 0.8],
        [8, 7, 0, 0.7],
        [7, 14],
        ...curve(
          [
            [7, 15],
            [7.5, 32],
            [11, 46, 0.8],
            [10, 52, 0.8],
            [0, 57],
          ],
          F ? 3 : 1,
        ),
      ],
      { n: F ? 20 : 10 },
    );
    O.dev(4);
    return;
  }
  if (m >= 5 && m <= 6 && last[0] === 0 && last[1] > y0 + 1 && prof[m - 3][1] >= y1 - 0.01 && prof[m - 3][0] < rmax) {
    const lip = prof.find((p) => near(p[1], y1)),
      inn = prof[m - 3],
      w = Math.max(2, lip[0] - inn[0]),
      rb = prof[0][0] === 0 ? prof[1][0] : prof[0][0];
    turn(
      O,
      [
        [rb * 0.92, y0, 0, 0.8],
        [rb, y0 + 3, 0.5],
        [rb + 0.8, y0 + 6, 0.6],
        [rb + 0.3, y0 + 9],
        [mix(rb, lip[0], 0.85), y1 - 10],
        [lip[0] + 1, y1 - 7, 0.6],
        ...arc(lip[0] - w / 2 + 0.5, y1 - w / 2, w / 2 + 0.8, -20, 180, F ? 6 : 3, 0.8),
        [prof[m - 2][0], prof[m - 2][1], 0, 0.5],
        [0, last[1], 0, 0.4],
      ],
      { n: seg(16, 48), cav: 0.2 },
    );
    O.dev(3);
    return;
  }
  const isCyl =
    (m === 4 && prof[0][0] === 0 && last[0] === 0) ||
    (m === 6 && prof[0][0] === 0 && last[0] === 0 && near(prof[2][0], prof[3][0]) && prof[1][1] === prof[0][1]);
  const isRod = m === 2 && near(prof[0][0], prof[1][0]);
  if (isCyl || isRod) {
    const ra = isRod ? prof[0][0] : m === 4 ? prof[1][0] : rmax,
      rb = isRod ? prof[1][0] : m === 4 ? prof[2][0] : rmax;
    if (R < 6 && !/lathe/.test(own)) return false;
    if (n && n <= 6 && /p\./.test(own)) return false;
    const b = Math.min(Math.max(ra, rb) * 0.15, H * 0.2, 3);
    if (id === 2 && H > rmax * 1.5 && H < rmax * 12 && rmax > 14) {
      weightCyl(O, rmax, H);
      return;
    }
    const P = isRod
      ? [
          [ra, y0],
          [rb, y1],
        ]
      : F
        ? [
            [0, y0],
            [ra - b, y0],
            [ra - b * 0.3, y0 + b * 0.3, 0.8],
            [ra, y0 + b, 0.6],
            [rb, y1 - b, 0.6],
            [rb - b * 0.3, y1 - b * 0.3, 0.8],
            [rb - b, y1, 0.3],
            [0, y1],
          ]
        : [
            [0, y0],
            [ra - b, y0],
            [ra, y0 + b, 0.8],
            [rb, y1 - b, 0.8],
            [rb - b, y1, 0.4],
            [0, y1],
          ];
    turn(O, P, { n: seg(10, 48), cav: 0, uv });
    O.dev(Math.max(1.5, rmax * 0.08));
    return;
  }
  if (R < 12 || O.piece.area < 80 || (n && n <= 6 && /p\./.test(own))) return false;
  let P = prof.map((p) => [p[0], p[1], p[2] ?? 0, p[3] ?? 1]);
  if (F) {
    P = smoothPath(P, 3, { crease: Math.max(o.crease ?? 42, 50) }).map((p) => [Math.max(0, p[0]), p[1], p[2], p[3]]);
    P = fillet(P, Math.min(rmax * 0.06, 2.5), 2).map((p) => [p[0], p[1], p[2] || 0, p[3]]);
  } else P = smoothPath(P, 2, { crease: 50 }).map((p) => [Math.max(0, p[0]), p[1], p[2], p[3]]);
  turn(O, P, { n: seg(12, 56), cav: 0.35, uv });
  O.dev(Math.max(1.5, rmax * 0.08));
}

function boxH(O, c, cx, cy, cz, sx, sy, sz, bev = 1, o = {}) {
  if (o.pull || o.skip || O.s.W) return false;
  const id = O.s.id,
    own = owner(c),
    F = O.fine,
    sc = O.sc;
  const dims = [sx, sy, sz].sort((a, b) => a - b),
    [d0, d1, d2] = dims.map((v) => v * sc);
  if (id === 42 || id === 10 || (id === 0 && O.s.c[0] < 0.06)) return false;
  if ((id === 0 || id === 44) && dims[0] <= 6.5 && dims[1] > 30 && dims[2] > 30) return tie(O, c);
  if (skipped(c) && own !== 'p.tray' && !(own === 'gen.shell' && id === 40)) return false;
  if (d2 < 30 || O.piece.area < 40) return false;
  const wood = id === 40 || id === 1 || id === 41;
  const upright = c.M[5] > 0.95 * sc;
  if (wood && upright) {
    if (sz <= 20 && sx > 60 && sx < 220 && sy > 180) return beadBoard(O, cx, cy, cz, sx, sy, sz);
    if (
      sy >= 14 &&
      sy <= 34 &&
      sx > 150 &&
      sz > 60 &&
      sz < 400 &&
      /more\.|lt\.|goods|shop/.test(own + (c.up ? c.up.fn : ''))
    )
      return shelf(O, cx, cy, cz, sx, sy, sz);
    if (sx >= 20 && sx <= 34 && sy > 400 && sz > 100 && /more\.steppedWall|join\.carcass/.test(own))
      return stile(O, cx, cy, cz, sx, sy, sz, { n: 2 });
    if (own === 'lt.rail') {
      box(O, cx, cy, cz, sx, sy, sz, 3, { seg: F ? 2 : 1, skip: '-z', grain: 0 });
      frame(
        O,
        cx - sx / 2 + 6,
        cy - sy / 2 + 6,
        cx + sx / 2 - 6,
        cy + sy / 2 - 6,
        cz + sz / 2,
        [
          [0, 0, 0, 0.7],
          [2, 2.5, 1],
          [4, 2.5, 1],
          [6, 0, 0, 0.7],
        ],
        { step: 200 },
      );
      O.dev(3);
      return;
    }
  }
  if (own === 'lt.prices' && wood) {
    const z = cz - sz / 2;
    box(O, cx, cy, cz - 1, sx, sy, sz - 2, 0, { skip: '-z' });
    frame(
      O,
      cx - sx / 2,
      cy - sy / 2,
      cx + sx / 2,
      cy + sy / 2,
      z,
      F
        ? [
            [0, 0, 0, 0.7],
            [0, sz, 0.6],
            [1.5, sz + 3, 1],
            [4, sz + 4, 1],
            [6, sz + 2, 0, 0.7],
            [8, sz + 2.5, 0.6],
            [10.5, sz + 0.5, 0, 0.6],
          ]
        : [
            [0, 0],
            [0, sz + 1, 0.6],
            [3, sz + 4, 1],
            [10.5, sz + 0.5, 0, 0.6],
          ],
    );
    O.dev(4);
    return;
  }
  if (id === 5 && /carton|stockBox|parcel/.test(own) && d0 > 25) {
    if (own === 'more.carton') {
      const lid = Math.min(sy * 0.28, 24),
        y1 = cy + sy / 2;
      box(O, cx, cy - lid / 2, cz - 0.5, sx, sy - lid, sz - 1, 2, { seg: 1, bands: false, skip: '+y' });
      box(O, cx, y1 - lid / 2 + 0.3, cz, sx + 3, lid, sz + 3, 2.5, { seg: F ? 2 : 1, bands: false });
      as(O, { ...O.s, c: tint(O.s.c, 0.6) }, () =>
        box(O, cx, y1 - lid - 1.5, cz, sx + 0.6, 3, sz + 1.2, 0, { skip: '+y-y', ao: 0.6 }),
      );
      O.dev(3);
      return;
    }
    if (own === 'ho.parcel') {
      box(O, cx, cy, cz, sx, sy, sz, 10, {
        seg: F ? 3 : 1,
        cut: F ? 40 : 0,
        most: 6,
        disp: F
          ? (p, n) => {
              const q = [
                Math.abs(p[0] - cx) / (sx / 2),
                Math.abs(p[1] - cy) / (sy / 2),
                Math.abs(p[2] - cz) / (sz / 2),
              ].sort((a, b) => a - b);
              const pinch =
                Math.exp(-(((p[0] - cx - sx * 0.15) / 10) ** 2)) + Math.exp(-(((p[1] - cy - sy * 0.05) / 10) ** 2));
              return 2.5 * (1 - q[1] * q[1]) - 3 * Math.min(1, pinch);
            }
          : null,
      });
      O.dev(4);
      return;
    }
  }
  if (id === 7 && /[cC]ase/.test(own) && d0 > 20) {
    box(O, cx, cy, cz, sx, sy, sz, Math.max(bev, 8), { seg: F ? 4 : 2, cut: F ? 80 : 0, most: 5 });
    const y = cy + sy / 2 - 9,
      r = 9,
      hw = sx / 2 - r + 0.5,
      hd = sz / 2 - r + 0.5,
      pts = [];
    for (const [a, b, a0] of [
      [1, 1, 0],
      [-1, 1, 90],
      [-1, -1, 180],
      [1, -1, 270],
    ])
      for (let i = 0; i <= 3; i++) {
        const t = ((a0 + i * 30) * Math.PI) / 180;
        pts.push([cx + a * hw + r * Math.cos(t), y, cz + b * hd + r * Math.sin(t)]);
      }
    pts.push(pts[0]);
    as(O, { ...O.s, c: tint(O.s.c, 0.7) }, () => tube(O, pts, 2.2, { n: F ? 6 : 4, closed: true }));
    O.dev(4);
    return;
  }
  if (wood && /ho\.(crate|packingBox|tote|workStool)/.test(own)) {
    box(O, cx, cy, cz, sx, sy, sz, Math.min(3, dims[0] * 0.25), { seg: F ? 2 : 1, grain: o.grain, bands: F });
    if (F && /crate|packingBox/.test(own) && sz <= 16 && sx > 30 && sy > 25)
      as(O, metal(O, [0.2, 0.19, 0.18], 0.5), () => {
        const long = sx > sy,
          L = (long ? sx : sy) / 2 - 14,
          W = (long ? sy : sx) * 0.25;
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            screw(O, cx + (long ? a * L : b * W), cy + (long ? b * W : a * L), cz + sz / 2 - 0.3, 3, { n: 6 });
      });
    O.dev(3);
    return;
  }
  if (d1 < 10 || d2 < 90 || O.piece.area < 150) return false;
  if (own === 'p.tray' && d2 < 100) return false;
  const b = Math.min(Math.max(bev * 1.3, (d0 * 0.08) / sc, 1.2), dims[0] * 0.3, 6);
  box(O, cx, cy, cz, sx, sy, sz, b, {
    ...o,
    seg: F ? (b * sc > 2.5 ? 3 : 2) : 1,
    bands: F && d1 > 40,
    cut: F && d2 > 300 && O.s.field ? 150 : 0,
    most: 6,
  });
  O.dev(Math.max(1.5, b * 0.6));
}

function tubeH(O, c, pts, r, n = 8, o = {}) {
  if (o.sec || pts.length < 2 || skipped(c)) return false;
  const F = O.fine,
    R = typeof r === 'number' ? r : r(0.5),
    own = owner(c),
    id = O.s.id;
  if (R * O.sc < 2.2) return false;
  if ((id === 0 || id === 44) && R >= 4 && /coil/i.test(own)) {
    rope(O, pts, R, { most: 500 });
    O.dev(R * 0.6);
    return;
  }
  if (typeof r === 'number' && R < 3 && pts.length > 20) return false;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += k.len(k.sub(pts[i], pts[i - 1]));
  const sm = pts.length > 2 ? smoothPath(pts, 3, { crease: 110 }) : pts;
  const P =
    pts.length > 2
      ? resample(sm, clamp(Math.round(L / (F ? Math.max(4, R * 1.5) : Math.max(10, R * 4))), 4, F ? 200 : 80))
      : pts;
  let rad = r;
  if (/more\.hang/.test(c.up.fn) || own === 'more.hang')
    rad = (t) => {
      const b = typeof r === 'number' ? r : r(t);
      return b * (1 + 0.5 * Math.exp(-(((t - 0.5) * 25) ** 2)) + 0.35 * Math.exp(-(((t - 0.08) * 30) ** 2)));
    };
  tube(O, P, rad, { ...o, n: clamp(O.n(R, 6, 16, 2), F ? 8 : 6, F ? 16 : 8) });
  O.dev(Math.max(1.5, R * 0.5));
}

function extrudeH(O, c, poly, h, bev = 0, o = {}) {
  if (o.tris || poly.length > 200 || skipped(c) || O.piece.size < 40) return false;
  const F = O.fine,
    y0 = o.y0 || 0,
    b = Math.max(bev, Math.min(h * 0.12, 2));
  const P = poly.length > 8 ? smoothPath(poly, F ? 3 : 1, { closed: true, crease: 45 }) : poly;
  prism(O, P, y0, y0 + h, b, {
    k: F ? 3 : 1,
    both: o.both,
    bottom: o.bottom !== false,
    swap: o.swap,
    uvf: o.uvf,
    crease: o.crease ?? 40,
    capE: o.capE,
    e0: 0.3,
  });
  O.dev(Math.max(1.5, b * 0.6));
}

export const parts = { 'K.lathe': latheH, 'K.box': boxH, 'K.tube': tubeH, 'K.extrude': extrudeH };

function carryCase(O, c, w = 380, h = 130, d = 260) {
  const F = O.fine,
    B = k.kids(c, 'K.box');
  if (B.length < 8) return false;
  const body = O.surf(B[0]),
    lid = O.surf(B[1]),
    br = O.surf(B[2]);
  const r = 10,
    seg = F ? 3 : 2;
  O.s = body;
  box(O, 0, h * 0.34, 0, w, h * 0.68, d, r, { seg, cut: F ? 140 : 0, most: 3 });
  O.s = lid;
  box(O, 0, h * 0.83, 0, w + 4, h * 0.34, d + 4, r, { seg, cut: F ? 140 : 0, most: 3 });
  const loop = (hw, hd, y, rr) => {
    const pts = [];
    for (const [a, b, a0] of [
      [1, 1, 0],
      [-1, 1, 90],
      [-1, -1, 180],
      [1, -1, 270],
    ])
      for (let i = 0; i <= 3; i++) {
        const t = ((a0 + i * 30) * Math.PI) / 180;
        pts.push([a * (hw - rr) + rr * Math.cos(t), y, b * (hd - rr) + rr * Math.sin(t)]);
      }
    pts.push(pts[0]);
    return pts;
  };
  as(O, { ...body, c: tint(body.c, 0.65), e0: 0.2 }, () => {
    tube(O, loop(w / 2 + 2, d / 2 + 2, h * 0.66 + 6, r), 2.6, { n: F ? 6 : 4, closed: true });
    tube(O, loop(w / 2 - 1, d / 2 - 1, h - 7, r), 2.2, { n: F ? 6 : 4, closed: true });
  });
  O.s = br;
  for (const sx of [-1, 1])
    for (const sz of [1])
      for (const top of [0, 1]) {
        const e = top ? 2 : 0,
          X = sx * (w / 2 + e),
          Z = sz * (d / 2 + e),
          Y = top ? h : 0,
          sy = top ? -1 : 1,
          L = 30;
        const n = F ? 6 : 3;
        sheet(
          O,
          n * 3,
          F ? 5 : 2,
          (i, j) => {
            const v = j / (F ? 5 : 2),
              t = i / (n * 3);
            let px, pz, nx, nz, along;
            if (t < 1 / 3) {
              const q = t * 3;
              along = (1 - q) * (L - r);
              px = -r - along;
              pz = 0;
              nx = 0;
              nz = 1;
            } else if (t < 2 / 3) {
              const a = ((t * 3 - 1) * Math.PI) / 2;
              along = 0;
              nx = Math.sin(a);
              nz = Math.cos(a);
              px = -r + nx * r;
              pz = -r + nz * r;
            } else {
              const q = t * 3 - 2;
              along = q * (L - r);
              px = 0;
              pz = -r - along;
              nx = 1;
              nz = 0;
            }
            const ext = L * (1 - 0.55 * (along / (L - r)) ** 1.5),
              off = 1.6 * (v < 1 ? 1 : 0.2);
            return [
              X + sx * (px + nx * off),
              Y + sy * (r * 0.5 + v * (ext - r * 0.5)),
              Z + sz * (pz + nz * off),
              1,
              1,
              t * 60,
              v * 30,
              0.8,
            ];
          },
          { flip: sx * sz * sy < 0 },
        );
        if (F)
          for (const q of [0, 1]) {
            const p = q ? [X + sx * 1.5, Y + sy * 14, Z - sz * 20] : [X - sx * 20, Y + sy * 14, Z + sz * 1.5];
            O.at(chain(T(...p), q ? RY(sx * 90) : RY(sz > 0 ? 0 : 180)), () => screw(O, 0, 0, 0, 2.4, { n: 6 }));
          }
      }
  for (const s of [-1, 1]) {
    const x = s * w * 0.3,
      y = h * 0.66,
      z = d / 2 + 1;
    const plate = (hw, y0, y1, z0, dd) =>
      k.rimXY(
        O,
        [
          [x - hw, y0 + 4],
          [x - hw + 4, y0],
          [x + hw - 4, y0],
          [x + hw, y0 + 4],
          [x + hw, y1 - 4],
          [x + hw - 4, y1],
          [x - hw + 4, y1],
          [x - hw, y1 - 4],
        ],
        z0,
        [
          [0, 0, 0.3, 0.7],
          [0, dd - 1.5, 0.7],
          [1.5, dd, 1],
        ],
        { fill: true },
      );
    plate(12, y - 18, y + 18, z - 2, 5);
    plate(6, y - 12, y + 14, z + 3, 4);
    k.rod(O, [x - 8, y + 8, z + 6], [x + 8, y + 8, z + 6], 2.5, F ? 8 : 5);
    if (F) for (const q of [-1, 1]) screw(O, x + q * 9, y - 12, z + 3, 1.8, { n: 6 });
  }
  const tb = k.kids(c, 'K.tube')[0];
  if (tb) {
    O.use(tb);
    const P = resample(
      smoothPath(
        [
          [-50, h * 0.45, d / 2 + 4],
          [-46, h * 0.43, d / 2 + 14],
          [-34, h * 0.4, d / 2 + 22],
          [34, h * 0.4, d / 2 + 22],
          [46, h * 0.43, d / 2 + 14],
          [50, h * 0.45, d / 2 + 4],
        ],
        4,
        { crease: 120 },
      ),
      F ? 30 : 10,
    );
    tube(O, P, (t) => 5 + 3.5 * Math.sin(Math.PI * t) ** 0.7, {
      n: F ? 12 : 6,
      up: [0, 1, 0],
      disp: F ? (t, a) => (Math.abs(Math.sin(a)) > 0.97 ? [-0.08, 0.7] : 0) : null,
    });
  }
  for (const ch of c.kids) if (ch.fn !== 'K.box' && ch.fn !== 'K.tube') O.keep(ch);
  O.dev(6);
}
parts['ho.carryingCase'] = carryCase;

function woodBox(O, c, w, h, d, name, o = {}) {
  if (o.open) return false;
  const F = O.fine,
    B = k.kids(c, 'K.box');
  if (B.length < 2) return false;
  const body = O.surf(B[0]),
    lid = O.surf(B[1]);
  const rect = (e) => [
    [-w / 2 - e, -d / 2 - e],
    [w / 2 + e, -d / 2 - e],
    [w / 2 + e, d / 2 + e],
    [-w / 2 - e, d / 2 + e],
  ];
  O.s = body;
  rim(
    O,
    rect(0),
    [
      [0, 0, 0.3, 0.8],
      [0, 6, 0.6],
      [1, 8, 0.3, 0.8],
      [0, 9, 0.2, 0.7],
      [0, h - 13, 0.2],
      [1.5, h - 12, 0, 0.5],
      [1.5, h - 10, 0, 0.5],
    ],
    { uv: (x, z) => [x + z, 0], side: true },
  );
  O.s = lid;
  const m = Math.min(w, d) * 0.14;
  rim(
    O,
    rect(1.5),
    F
      ? [
          [0, h - 11, 0.3, 0.7],
          [-1, h - 9, 0.8],
          [-1, h - 6, 0.8],
          [1, h - 3, 1],
          [4, h - 0.5, 0.8],
          [m, h - 0.5, 0.2],
          [m + 1.5, h - 2.5, 0, 0.55],
          [m + 4, h - 2.5, 0, 0.6],
          [m * 1.8, h + 1, 0.6],
          [m * 1.8 + 2, h + 1.5, 0.8],
        ]
      : [
          [0, h - 11, 0.3, 0.7],
          [-1, h - 7, 0.8],
          [3, h - 0.5, 0.9],
          [m, h - 0.5, 0.2],
          [m + 3, h - 2.5, 0, 0.55],
          [m * 1.8, h + 1.5, 0.7],
        ],
    { fill: true },
  );
  if (B[2])
    as(O, O.surf(B[2]), () => {
      k.rimXY(
        O,
        [
          [-10, h - 26],
          [0, h - 30],
          [10, h - 26],
          [10, h - 14],
          [-10, h - 14],
        ],
        d / 2,
        [
          [0, 0, 0.3, 0.7],
          [0, 1.5, 0.8],
          [1.2, 2.5, 1],
        ],
        { fill: true },
      );
      k.rimXY(
        O,
        [
          [-5, h - 22],
          [5, h - 22],
          [6, h - 4],
          [-6, h - 4],
        ],
        d / 2 + 2.5,
        [
          [0, 0, 0.3, 0.7],
          [0, 1.5, 0.8],
          [1, 2.5, 1],
        ],
        { fill: true },
      );
    });
  for (const ch of c.kids) if (ch.fn !== 'K.box') O.keep(ch);
  O.dev(4);
}
parts['goods.woodBox'] = woodBox;
