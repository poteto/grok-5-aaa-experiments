import * as k from './kit.js';
import { hash } from '../../core/mesh.js';
import { chapter } from './clocks.js';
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
  rim,
  rimXY,
  slabXY,
  box,
  tube,
  lathe,
  prism,
  as,
  tint,
  kids,
  find,
  near,
  XY,
  rod,
  spindle,
  smoothPath,
  resample,
  owner,
  printOf,
} = k;

function handleTool(O, c, kind = 'file') {
  const F = O.fine,
    L = kids(c, 'K.lathe');
  if (L.length < 2) return false;
  const grip = L[0],
    P0 = grip.a[0],
    hl = P0[P0.length - 1][1];
  let hr = 0;
  for (const p of P0) hr = Math.max(hr, p[0]);
  const rAt = (y) => {
    for (let i = 1; i < P0.length; i++)
      if (P0[i][1] >= y) {
        const a = P0[i - 1],
          b = P0[i];
        return mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1)));
      }
    return P0[P0.length - 1][0];
  };
  O.in(grip, () => {
    const rows = [],
      n = F ? 10 : 6;
    for (let i = 0; i <= n; i++) {
      const y = (hl - 9) * (i / n),
        t = i / n;
      if (F && i === 8) {
        rows.push([rAt(y - 1.5), y - 1.5, 0.5, 1, 0], [rAt(y) * 0.9, y, 0, 0.6, 0], [rAt(y + 1.5), y + 1.5, 0.5, 1, 0]);
        continue;
      }
      rows.push([Math.max(0.3, rAt(y)), y, 0.3, 1, sstep(0.08, 0.25, t) * sstep(0.68, 0.5, t)]);
    }
    fluted(O, rows, 8, { depth: hr * 0.12, per: F ? 4 : 3, dark: 0.4 });
  });
  for (const ch of c.kids.slice(1)) {
    if (ch.fn === 'K.lathe') {
      const p = ch.a[0];
      if (p.length === 3 && ch.st.id === 1) continue;
      if (p.length === 4 && near(p[0][1], hl - 9)) {
        const r = p[1][0];
        O.in(ch, () =>
          turn(
            O,
            [
              [r * 0.95, hl - 10, 0, 0.7],
              [r * 1.08, hl - 9, 1],
              [r * 1.08, hl - 7.5, 1],
              [r, hl - 7, 0, 0.7],
              [r, hl - 1],
              [r * 1.06, hl, 1],
              [r * 1.02, hl + 2, 1],
              [r * 0.5, hl + 3],
            ],
            { n: F ? 16 : 8, cav: 0 },
          ),
        );
        continue;
      }
      O.in(ch, () => turn(O, p, { n: F ? 10 : 6, cav: 0 }));
      continue;
    }
    if (ch.fn === 'K.tube' && ch.a[3] && ch.a[3].sec) {
      const [pts, r, , o] = ch.a,
        y0 = pts[0][1],
        y1 = pts[pts.length - 1][1],
        tx = Math.abs(o.sec[0][0]),
        tz = Math.abs(o.sec[0][1]);
      const R =
        typeof r === 'number'
          ? () => r
          : (t) => {
              const q = [0.5, 1, 0.95, 0.7, 0.45],
                f = clamp(t) * 4,
                i = Math.min(3, f | 0);
              return mix(q[i], q[i + 1], f - i);
            };
      O.in(ch, () => {
        const M = k.along([0, 0, 0], [0, 1, 0], [0, 0, 1]);
        const file = kind === 'file',
          n = file && F ? 16 : 4;
        for (const s of [-1, 1]) {
          sheet(
            O,
            2,
            n,
            (i, j) => {
              const t = j / n,
                w = tz * R(t),
                th =
                  kind === 'chisel'
                    ? tx * (t > 0.8 ? mix(1, 0.15, (t - 0.8) / 0.2) : 1)
                    : kind === 'graver'
                      ? (i === 1 ? tx : 0) * (t > 0.85 ? mix(1, 0.3, (t - 0.85) / 0.15) : 1)
                      : tx * Math.max(0.6, R(t));
              const cut = file && F && t > 0.12 ? (j % 2 ? 0.35 : 0) : 0;
              const z = (i - 1) * w * (kind === 'graver' && t > 0.85 ? mix(1, 0.3, (t - 0.85) / 0.15) : 1);
              return k
                .xp2(M, s * (th - cut), mix(y0, y1, t) + (file && F ? (i - 1) * 1.2 : 0), z)
                .concat([cut ? 0.75 : 1, 1, t * 100, z, 0.4]);
            },
            { flip: s > 0 },
          );
          if (kind !== 'graver')
            sheet(
              O,
              1,
              6,
              (i, j) => {
                const t = j / 6,
                  w = tz * R(t),
                  th =
                    kind === 'chisel' ? tx * (t > 0.8 ? mix(1, 0.15, (t - 0.8) / 0.2) : 1) : tx * Math.max(0.6, R(t));
                return k.xp2(M, (i * 2 - 1) * th, mix(y0, y1, t), s * w).concat([0.95, 1, t * 100, i, 0.6]);
              },
              { flip: s < 0 },
            );
        }
      });
      continue;
    }
    O.keep(ch);
  }
  O.dev(2);
}

function watchCase(O, c, r = 24, open = true) {
  if (open) return false;
  const F = O.fine;
  c.kids.forEach((ch, i) => {
    if (i === 0) {
      O.in(ch, () =>
        turn(
          O,
          F
            ? [
                [0, 0],
                [r * 0.7, 0.5],
                [r * 0.95, 2.5, 0.6],
                [r * 1.03, 4, 1],
                [r * 0.99, 5, 0, 0.7],
                [r * 1.03, 6, 1],
                [r * 1.02, 8, 0.8],
                [r * 0.98, 9.8, 1],
                [r * 0.93, 10, 1],
                [r * 0.89, 8.6, 0.3, 0.7],
              ]
            : [
                [0, 0],
                [r * 0.8, 1],
                [r * 1.03, 5, 1],
                [r, 9, 1],
                [r * 0.94, 10, 1],
                [r * 0.89, 8.6, 0.3, 0.7],
              ],
          { n: F ? 40 : 20, cav: 0 },
        ),
      );
      return;
    }
    if (ch.fn === 'K.lathe' && ch.a[2] && ch.a[2].lobes) {
      O.in(ch, () =>
        fluted(
          O,
          [
            [1, 0, 0, 0.8, 0],
            [4, 1, 0.5, 1, 1],
            [4.5, 3, 1, 1, 1],
            [3.6, 5, 0.8, 1, 0.8],
            [0.5, 5.6, 0.5, 1, 0],
          ],
          12,
          { kind: 'reed', depth: 0.7, per: 3 },
        ),
      );
      return;
    }
    if (ch.fn === 'K.lathe' && ch.a[0].length === 7) {
      O.in(ch, () => lathe(O, arc(8, 0, 1.4, -90, 270, F ? 8 : 4, 0.5), { n: F ? 24 : 12 }));
      return;
    }
    O.keep(ch);
  });
  O.dev(2);
}

function keys(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (ch.fn === 'K.lathe') {
      const p = ch.a[0];
      if (p.length === 4 && p[0][1] < 0) {
        const R = p[0][0],
          r = -p[0][1];
        O.in(ch, () => lathe(O, arc(R, 0, r, -90, 270, F ? 8 : 5, 0.6), { n: F ? 24 : 12 }));
        continue;
      }
      if (p.length === 2) {
        const r = p[0][0],
          L = p[1][1];
        O.in(ch, () =>
          spindle(
            O,
            [0, 0, 0],
            [0, L, 0],
            [
              [r * 0.8, 0],
              [r * 1.3, 0.06, 1],
              [r * 1.3, 0.12, 1],
              [r * 0.9, 0.16, 0, 0.7],
              [r * 0.9, 0.3],
              [r * 1.2, 0.34, 1],
              [r, 0.38, 0, 0.8],
              [r, 0.97, 0.5],
              [r * 0.6, 1, 0, 0.5],
              [0, 0.98, 0, 0.4],
            ],
            { n: F ? 12 : 6, cav: 0 },
          ),
        );
        continue;
      }
    }
    if (ch.fn === 'K.box') {
      const [cx, cy, , sx, sy, sz] = ch.a,
        x0 = cx - sx / 2,
        x1 = cx + sx / 2,
        y0 = cy - sy / 2,
        y1 = cy + sy / 2;
      O.in(ch, () =>
        slabXY(
          O,
          [
            [x0, y0],
            [x1, y0],
            [x1, y0 + sy * 0.3],
            [x1 - 5, y0 + sy * 0.3],
            [x1 - 5, y0 + sy * 0.45],
            [x1 - 1, y0 + sy * 0.45],
            [x1 - 1, y0 + sy * 0.65],
            [x1 - 6, y0 + sy * 0.65],
            [x1 - 6, y0 + sy * 0.78],
            [x1, y0 + sy * 0.78],
            [x1, y1],
            [x0, y1],
          ],
          -sz / 2,
          sz,
          0.6,
          { k: 1, bottom: true },
        ),
      );
      continue;
    }
    O.walk(ch);
  }
  O.dev(3);
}

function hungDial(O, c, name, r) {
  const L = c.up.kids,
    i = L.indexOf(c),
    disc = L[i - 1];
  if (!disc || disc.fn !== 'K.lathe') return false;
  const F = O.fine,
    R = disc.a[0][2][0];
  O.in(disc, () =>
    turn(
      O,
      F
        ? [
            [0, 0],
            [R, 0],
            [R + 1.5, 1, 0.8],
            [R + 2, 3, 1],
            [R + 1, 5, 1],
            [R - 0.5, 5.5, 1],
            [R * 0.975, 4.5, 0.4, 0.7],
            [R * 0.97, 3, 0, 0.7],
            [0, 3],
          ]
        : [
            [0, 0],
            [R + 1, 0],
            [R + 2, 3.5, 1],
            [R, 5.5, 1],
            [R * 0.97, 3, 0.2, 0.7],
            [0, 3],
          ],
      { n: F ? 64 : 32, cav: 0 },
    ),
  );
  chapter(O, name, r, 1.2);
  O.dev(3);
}

function cardFace(O, x0, y0, x1, y1, z, bow, o = {}) {
  const F = O.fine,
    nu = F ? 6 : 2,
    nv = F ? 4 : 2,
    hw = (x1 - x0) / 2,
    hh = (y1 - y0) / 2,
    cx = x0 + hw,
    cy = y0 + hh,
    b0 = O.b.n;
  sheet(O, nu, nv, (i, j) => {
    const u = i / nu,
      v = j / nv;
    return [
      mix(x0, x1, u),
      mix(y0, y1, v),
      z + bow * Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
      o.ao ? o.ao(u, v) : 1,
      1,
      0,
      0,
    ];
  });
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = (b0 + j * (nu + 1) + i) * 4;
      O.b.W[q] = ((i / nu) * 2 - 1) * hw;
      O.b.W[q + 1] = ((j / nv) * 2 - 1) * hh;
      O.b.W[q + 2] = hw;
      O.b.W[q + 3] = hh;
    }
  void cx;
  void cy;
}

function carton(O, c, w, h, d) {
  const F = O.fine,
    [bx, cd, ...rest] = c.kids;
  if (!cd || cd.fn !== 'join.card') return false;
  const body = O.surf(bx),
    card = O.surf(cd);
  let lid = clamp(h * 0.26, 10, 24);
  for (const ch of rest)
    if (ch.fn === 'p.printQuad') {
      const f = find(ch, 'K.face')[0];
      if (f) lid = Math.min(lid, h - (O.rel(f)[7] + printOf(O, f).h / 2) - 3);
    }
  if (lid < 5) return false;
  const e = 1.8,
    yb = h - lid;
  const rect = (q) => [
    [-w / 2 - q, -d / 2 - q],
    [w / 2 + q, -d / 2 - q],
    [w / 2 + q, d / 2 + q],
    [-w / 2 - q, d / 2 + q],
  ];
  O.s = body;
  box(O, 0, yb / 2, 0, w, yb, d, 1.5, { seg: 1, bands: false, skip: '+y+z-y' });
  rim(
    O,
    rect(0.2),
    [
      [0, yb - 4, 0, 1],
      [0, yb, 0, 0.5],
    ],
    { side: true },
  );
  as(O, { ...body, c: tint(body.c, 1.06) }, () =>
    rim(
      O,
      rect(e),
      F
        ? [
            [e, yb, 0, 0.5],
            [0.3, yb, 0.5, 0.8],
            [0, yb + 1, 0.8],
            [0, h - 2.5, 0.5],
            [0.8, h - 0.7, 1],
            [2.5, h, 0.7],
          ]
        : [
            [e, yb, 0, 0.5],
            [0, yb, 0.7],
            [0, h - 2, 0.7],
            [2, h, 0.9],
          ],
      { fill: true, side: true },
    ),
  );
  O.s = card;
  cardFace(O, -w / 2, 0, w / 2, yb, d / 2 + 0.3, 0.4, { ao: (u, v) => (v > 0.99 ? 0.7 : 1) });
  for (const ch of rest) {
    if (ch.fn === 'K.box' && ch.st.id === 0) {
      tie(O, ch);
      continue;
    }
    O.keep(ch);
  }
  O.dev(3);
}

export const extras = { 'p.handleTool': handleTool, 'p.watchCase': watchCase, 'lt.keys': keys, 'more.carton': carton };
export const extraRoutes = {
  'goods.own': (c, set) => {
    if (!c.up || c.up.fn !== 'more.hang') return;
    const L = c.kids;
    for (let i = 1; i < L.length; i++)
      if (
        L[i].fn === 'p.printDisc' &&
        L[i - 1].fn === 'K.lathe' &&
        L[i - 1].a[0].length === 6 &&
        near(L[i - 1].a[0][5][1], 3)
      ) {
        const disc = L[i - 1],
          pr = L[i];
        set(
          disc,
          (O) => {
            O.M = pr.M;
            O.c = pr;
            O.use(pr);
            return hungDial(O, pr, ...pr.a);
          },
          [pr],
        );
      }
  },
};
