import * as k from './kit.js';
import { hash } from '../../core/mesh.js';
import { bob, weightCyl, chapter } from './clocks.js';
const {
  TAU,
  D2R,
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
  up,
  metal,
  plainM,
  screw,
} = k;

export function wheel(O, r, n, th, spokes, o = {}) {
  const F = O.fine && !o.lite,
    lite = !!o.lite;
  const N = clamp(Math.round(n), 12, lite ? 24 : F ? 60 : 40);
  const pitch = (TAU * r) / N,
    dep = Math.min(r * 0.11, pitch * 0.8),
    ro = r - dep,
    ri = Math.min(r * 0.8, ro - r * 0.07);
  const bev = F ? Math.min(th * 0.22, pitch * 0.08, 0.8) : 0;
  const tooth = F
    ? [
        [-0.5, 0],
        [-0.27, 0],
        [-0.25, 0.45],
        [-0.2, 0.75],
        [-0.1, 0.95],
        [0, 1],
        [0.1, 0.95],
        [0.2, 0.75],
        [0.25, 0.45],
        [0.27, 0],
      ]
    : lite
      ? [
          [-0.5, 0],
          [-0.25, 0.1],
          [-0.08, 1],
          [0.08, 1],
          [0.25, 0.1],
        ]
      : [
          [-0.5, 0],
          [-0.27, 0],
          [-0.22, 0.6],
          [-0.08, 1],
          [0.08, 1],
          [0.22, 0.6],
          [0.27, 0],
        ];
  const out = [];
  for (let i = 0; i < N; i++)
    for (const [f, d] of tooth) {
      const a = ((i + f + 0.5) / N) * TAU,
        rr = ro + d * dep;
      out.push([Math.cos(a), Math.sin(a), rr, d]);
    }
  const M = out.length;
  const V = (q, rr, y, nx, ny, nz, e, ao) => O.v(q[0] * rr, y, q[1] * rr, nx, ny, nz, q[0] * rr, q[1] * rr + y, e, ao);
  const both = o.both !== false;
  for (const s of both ? [1, -1] : [1]) {
    const y = s > 0 ? th : 0;
    let pa = 0,
      pb = 0;
    for (let i = 0; i <= M; i++) {
      const q = out[i % M];
      const a = V(q, q[2] - bev, y, 0, s, 0, 0.6, 1),
        b = V(q, ri + bev, y, 0, s, 0, 0.5, 1);
      if (i) O.quad(pa, a, b, pb);
      pa = a;
      pb = b;
    }
  }
  const y0 = bev,
    y1 = th - bev;
  let prev = null;
  for (let i = 0; i <= M; i++) {
    const q = out[i % M],
      A = out[(i + M - 1) % M],
      B = out[(i + 1) % M];
    const tx = B[0] * B[2] - A[0] * A[2],
      tz = B[1] * B[2] - A[1] * A[2],
      l = Math.hypot(tx, tz) || 1,
      nx = tz / l,
      nz = -tx / l;
    const ao = 0.6 + 0.4 * q[3];
    const cur = bev
      ? [
          V(q, q[2] - bev, th, nx * 0.6, 0.8, nz * 0.6, 1, 1),
          V(q, q[2], y1, nx, 0.2, nz, 0.8, ao),
          V(q, q[2], y0, nx, -0.2, nz, 0.6, ao),
          V(q, q[2] - bev, 0, nx * 0.6, -0.8, nz * 0.6, 0.6, ao),
        ]
      : [V(q, q[2], th, nx, 0, nz, 0.6, ao), V(q, q[2], 0, nx, 0, nz, 0.5, ao)];
    if (prev) O.strip(prev, cur);
    prev = cur;
  }
  const ni = F ? 64 : 28;
  lathe(
    O,
    bev
      ? [
          [ri + bev, th, 0.8],
          [ri, y1, 0.5],
          [ri, y0, 0.4, 0.85],
          [ri + bev, 0, 0.4, 0.85],
        ]
      : [
          [ri, th, 0.5],
          [ri, 0, 0.3, 0.85],
        ],
    { n: ni, uv: 'flat' },
  );
  const hub = r * 0.18,
    w = Math.max(0.8, r * 0.1) / 2,
    st = th * 0.9,
    sy = (th - st) / 2;
  for (let i = 0; i < spokes; i++)
    O.at(RY((i * 360) / spokes), () => {
      const m = F ? 8 : 3,
        L0 = hub * 0.7,
        L1 = ri + bev + 0.5;
      const half = (t) => w * (mix(1.15, 0.8, t) + 0.9 * Math.pow(1 - t, 5) + 1.1 * Math.pow(t, 6));
      const sec = F
        ? [
            [-1, 0],
            [-1, 0.75],
            [-0.8, 1],
            [0.8, 1],
            [1, 0.75],
            [1, 0],
            [-1, 0],
          ]
        : [
            [-1, 0],
            [-1, 1],
            [1, 1],
            [1, 0],
            [-1, 0],
          ];
      for (let e = 0; e < sec.length - 1; e++) {
        if (!both && e === sec.length - 2) continue;
        const A = sec[e],
          B = sec[e + 1];
        let prev2 = null;
        for (let j = 0; j <= m; j++) {
          const t = j / m,
            x = mix(L0, L1, t),
            hw = half(t);
          const dz = (B[0] - A[0]) * hw,
            dy = (B[1] - A[1]) * st,
            l = Math.hypot(dz, dy) || 1,
            nz = -dy / l,
            ny = dz / l;
          const ao = 0.75 + 0.25 * Math.sin(Math.PI * t);
          const cur = [A, B].map(([a, b]) =>
            O.v(x, sy + b * st, a * hw, 0, ny, nz, x, a * hw, b > 0.5 ? 0.6 : 0.3, ao),
          );
          if (prev2) O.quad(prev2[0], cur[0], cur[1], prev2[1]);
          prev2 = cur;
        }
      }
    });
  const H = th * 1.3;
  turn(
    O,
    F
      ? [
          [0, 0],
          [hub, 0],
          [hub, H - th * 0.15, 0.8],
          [hub * 0.9, H, 1],
          [hub * 0.55, H, 0.5],
          [hub * 0.5, H - th * 0.2, 0, 0.6],
          [0, H - th * 0.2, 0, 0.7],
        ]
      : [
          [hub, 0],
          [hub, H, 0.8],
          [0, H, 0.6],
        ],
    { n: F ? 28 : 12, cav: 0 },
  );
  O.dev(Math.max(2, dep));
}

function gear(O, c, r, n = 0, th = 0, spokes = 5) {
  n = n || Math.max(12, Math.round(r * 3.2));
  th = th || Math.max(0.5, r * 0.07);
  const R = r * O.sc;
  if (R < 12 || up(c, 'p.scatter') || up(c, 'p.dish')) return false;
  const own = owner(c);
  const hung =
    /more\.hang|more\.leftShelves|goods\.own/.test(c.up.fn) &&
    !up(c, 'p.tray') &&
    !up(c, 'p.clockMovement') &&
    !up(c, 'shop.bank');
  const lite = !hung && (R < 30 || /p\.tray|more\.trayOf|shop\.bank/.test(own));
  if (lite && O.piece.area < 60) return false;
  const ring = kids(c, 'p.ring')[0],
    L = kids(c, 'K.lathe');
  if (!ring) return false;
  O.use(ring);
  const both = Math.abs(c.M[5]) < 0.7 * O.sc;
  wheel(O, r, hung ? clamp(Math.round(r * 0.62), 24, 48) : n, th, spokes, { lite, both });
  const pin = L[L.length - 1];
  if (pin)
    O.in(pin, () => {
      const q = Math.max(0.4, r * 0.06);
      turn(
        O,
        [
          [0, 0],
          [q, 0],
          [q, th * 3.7, 0.6],
          [q * 0.6, th * 4, 1],
          [0, th * 4],
        ],
        { n: O.fine && !lite ? 12 : 6, cav: 0 },
      );
    });
}

function radiator(O, c, n = 14) {
  const F = O.fine,
    B = kids(c, 'K.box'),
    L = kids(c, 'K.lathe');
  if (B.length < 4) return false;
  O.use(B[0], { wear: 0.55, e0: 0.3 });
  const seg = F ? 24 : 12;
  const col = (x, z, front) =>
    O.at(chain(T(x, 0, z), SC(1, 1, 1.35)), () => {
      const P = F
        ? [
            [15, 100, 0.8, 0.8],
            [20, 108, 1],
            [21, 125, 1],
            [21, 148, 1],
            [18.5, 156, 0.8, 0.8],
            [19, 170, 0.85],
            [19.5, 260, 0.85],
            [19.5, 380, 0.85],
            [19.5, 500, 0.85],
            [19, 590, 0.85],
            [18.5, 604, 0.8, 0.8],
            [21, 612, 1],
            [21, 635, 1],
            [20, 652, 1],
            [15, 660, 0.8],
          ]
        : [
            [15, 100, 0.8, 0.8],
            [21, 115, 1],
            [21, 150, 1],
            [19, 160, 0.6, 0.8],
            [19.5, 380, 0.9],
            [19, 600, 0.6, 0.8],
            [21, 610, 1],
            [21, 645, 1],
            [15, 660, 0.8],
          ];
      turn(O, P, { n: front ? seg : seg - 8, cav: 0.2, reach: 20 });
    });
  for (let i = 0; i < n; i++) {
    const x = (i - n / 2) * 60;
    col(x, 50, false);
    col(x, 120, true);
    for (const y of [122, 638])
      O.at(chain(T(x, y, 50), XY, SC(1, 1, 1.2)), () =>
        turn(
          O,
          F
            ? [
                [0, -30],
                ...arc(0, 0, 20.5, -90, 0, 5, 1, 1, 28),
                [21, 20, 1],
                [19.5, 35, 0.6, 0.85],
                [21, 50, 1],
                ...arc(0, 70, 20.5, 0, 90, 5, 1, 1, 28),
              ]
            : [
                [0, -28],
                [16, -18, 1],
                [21, 0, 1],
                [21, 70, 1],
                [16, 88, 1],
                [0, 98, 1],
              ],
          { n: seg, cav: 0 },
        ),
      );
    box(O, x, 380, 85, 8, 480, 40, 0, { ao: 0.7, skip: '+z-z+y-y' });
    if (i < n - 1)
      for (const y of [122, 638])
        O.at(chain(T(x + 10, y, 85), RZ(-90)), () =>
          turn(
            O,
            [
              [15, 0, 0.5, 0.7],
              [13, 20, 0.5, 0.65],
              [15, 40, 0.5, 0.7],
            ],
            { n: F ? 12 : 6, cav: 0 },
          ),
        );
  }
  if (L[0])
    O.in(L[0], () => {
      const l = L[0].a[0][2][1];
      spindle(
        O,
        [0, 0, 0],
        [0, l, 0],
        [
          [14, 0],
          [14, 0.3],
          [17, 0.32, 0.6],
          [17, 0.5, 0.6],
          [14, 0.52, 0, 0.7],
          [14, 1],
        ],
        { n: seg },
      );
    });
  if (L[1])
    O.in(L[1], () => {
      const l = L[1].a[0][2][1];
      spindle(
        O,
        [0, 0, 0],
        [0, l, 0],
        [
          [14, 0],
          [14, 0.85],
          [17, 0.88, 0.6],
          [17, 1],
        ],
        { n: seg },
      );
    });
  if (L[2])
    O.in(L[2], () => {
      turn(
        O,
        [
          [0, 0],
          [17, 0],
          [20, 3, 0.6],
          [20, 14, 0.8],
          [18, 17, 0, 0.7],
          [20, 20, 0.6],
          [20, 34, 0.6],
          [18, 37, 0, 0.7],
          [20, 40, 0.8],
          [20, 47, 0.8],
          [17, 50, 0.6],
          [0, 50],
        ],
        { n: seg },
      );
    });
  O.dev(12);
}

function weave(O, R, h, o = {}) {
  const F = O.fine,
    rTop = R(1),
    rows = clamp(Math.round(h / (o.pitch || 13)), 8, 26);
  const stakes = 2 * Math.round((TAU * rTop) / (o.stake || 34) / 2);
  const per = F ? 4 : 2,
    sec = F ? 4 : 2,
    amp = o.amp || 3.2,
    ph = h / rows;
  const nu = stakes * per;
  for (let j = 0; j < rows; j++) {
    const yc = (j + 0.5) * ph,
      tone = 0.92 + 0.14 * hash(j, 7);
    sheet(
      O,
      nu,
      sec,
      (i, s) => {
        const a = (i / nu) * TAU,
          w = Math.cos((i / per + j) * Math.PI);
        const b = mix(-1.35, 1.35, s / sec),
          y = yc + Math.sin(b) * ph * 0.56;
        const rr = R(clamp(y / h)) + amp * w + Math.cos(b) * ph * 0.42 - ph * 0.2;
        return [
          Math.cos(a) * rr,
          y,
          Math.sin(a) * rr,
          (0.75 + 0.25 * Math.cos(b)) * (0.9 + 0.1 * (w * 0.5 + 0.5)),
          tone * (o.gain || 1),
          a * rTop,
          y,
        ];
      },
      { wrap: true, flip: true },
    );
  }
  if (F)
    for (let i = 0; i < stakes; i++) {
      const a = (i / stakes) * TAU,
        pts = [];
      for (let s = 0; s <= 6; s++) {
        const t = s / 6,
          rr = R(t) - 0.5;
        pts.push([Math.cos(a) * rr, t * h, Math.sin(a) * rr]);
      }
      tube(O, pts, 3.4, { n: 5, caps: false });
    }
  const m = F ? 32 : 20,
    P = [];
  for (let s = 0; s <= 6; s++) P.push([R(s / 6) - amp - 3, (s / 6) * h, 0, 0.45]);
  lathe(O, P, { n: m });
  lathe(
    O,
    [
      [R(1) - 6, h, 0, 0.8],
      [R(0.5) - 10, h * 0.5, 0, 0.6],
      [R(0.08) - 10, 20, 0, 0.5],
      [0, 20, 0, 0.5],
    ],
    { n: m },
  );
  braid(O, R(1) - 2, h, o.rim || 9);
  braid(O, R(0.02), 7, 7);
  O.dev(8);
}
function braid(O, R, y, r) {
  const F = O.fine,
    tw = Math.round((TAU * R) / (r * 3.2)),
    n = tw * (F ? 4 : 2),
    m = F ? 8 : 5;
  sheet(
    O,
    n,
    m,
    (i, j) => {
      const a = (i / n) * TAU,
        b = (j / m) * TAU,
        w = Math.sin(a * tw + b * 2),
        rr = r * (1 + 0.16 * w);
      const q = R + Math.cos(b) * rr;
      return [Math.cos(a) * q, y + Math.sin(b) * rr, Math.sin(a) * q, 0.7 + 0.3 * (w * 0.5 + 0.5), 1, a * R, b * r];
    },
    { wrap: true, flip: true },
  );
}

export function roll(O, r, y0, y1, o = {}) {
  const F = O.fine,
    n = F ? 24 : 12,
    ri = r * (o.inner || 0.6);
  turn(
    O,
    [
      [r, y0],
      [r, y1, 0.5],
    ],
    { n, cav: 0 },
  );
  for (const [y, s] of o.one
    ? [[y1, 1]]
    : [
        [y1, 1],
        [y0, -1],
      ]) {
    const turns = F ? 4 : 2,
      m = turns * (F ? 16 : 10);
    sheet(
      O,
      m,
      1,
      (i, j) => {
        const t = i / m,
          a = t * turns * TAU,
          rr = mix(r, ri, t) - j * ((r - ri) / turns) * 0.8;
        return [Math.cos(a) * rr, y - s * (j ? 1.5 : 0) - s * t * 2, Math.sin(a) * rr, j ? 0.6 : 1, 1, t * 100, j * 3];
      },
      { flip: s > 0 },
    );
    const P = [
      [r, y],
      [ri, y - s * 3, 0, 0.6],
      [ri, y - s * 40, 0, 0.35],
    ];
    lathe(O, s > 0 ? P : P.reverse(), { n });
  }
}

function rope(O, pts, r, o = {}) {
  const F = O.fine;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += k.len(k.sub(pts[i], pts[i - 1]));
  const sm = smoothPath(pts, 3, { crease: 120 });
  if (!F) {
    tube(O, resample(sm, Math.max(8, Math.round(L / (r * 4)))), r, { n: 6, caps: false, ...o });
    return;
  }
  const P = resample(sm, Math.min(o.most || 400, Math.round(L / (r * 0.7))));
  tube(O, P, r, {
    n: 9,
    caps: false,
    ...o,
    disp: (t, a, s) => {
      const w = Math.cos(3 * a - (s / r) * 1.3);
      return [0.16 * w, 0.7 + 0.3 * (w * 0.5 + 0.5)];
    },
  });
}

function fbasket(O, c, r = 180, h = 260) {
  const L = kids(c, 'K.lathe');
  if (!L.length) return false;
  O.in(L[0], () => weave(O, (t) => r * (0.8 + 0.2 * t) + 2, h, { pitch: 14, stake: 44, amp: 2.6, gain: 0.85 }));
  for (const l of L.slice(1)) O.in(l, () => roll(O, 22, 0, l.a[0][1][1], { one: true, inner: 0.55 }));
}
function hbasket(O, c, r = 150, h = 200) {
  for (const ch of c.kids) {
    if (ch.fn === 'K.lathe' && ch.a[0].length > 10) {
      O.in(ch, () => weave(O, (t) => r * (0.78 + 0.22 * Math.sin(t * 1.6)) + 1, h, { pitch: 12, stake: 30, rim: 11 }));
      continue;
    }
    if (ch.fn === 'K.lathe' && ch.st.id === 46) continue;
    if (ch.fn === 'K.tube') {
      O.in(ch, () => rope(O, ch.a[0], 8));
      continue;
    }
    O.walk(ch);
  }
}

function bezelRing(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    const p = ch.a[0];
    if (ch.fn === 'K.lathe' && p.length > 4) {
      const R = (p[0][0] + p[2][0]) / 2,
        q = Math.abs(p[0][1]);
      O.in(ch, () =>
        turn(
          O,
          F
            ? [
                [R - q, -q * 0.5, 0, 0.8],
                [R + q, -q * 0.5, 0.5],
                [R + q * 1.1, 0, 1],
                [R + q * 0.6, q * 0.5, 0.8],
                [R + q * 0.4, q * 0.4, 0, 0.6],
                [R, q, 1],
                [R - q * 0.6, q * 0.8, 0.8],
                [R - q, q * 0.2, 0.4],
                [R - q, -q * 0.5, 0, 0.8],
              ]
            : [
                [R - q, -q * 0.5],
                [R + q, -q * 0.5, 0.5],
                [R + q, q * 0.3, 1],
                [R, q, 1],
                [R - q, q * 0.3, 0.5],
                [R - q, -q * 0.5],
              ],
          { n: O.n(R, 24, F ? 64 : 32), cav: 0, uv: 'around' },
        ),
      );
      O.dev(3);
      continue;
    }
    O.keep(ch);
  }
}

function strap(O, c, len = 200, w = 28) {
  const F = O.fine,
    tb = kids(c, 'K.tube')[0];
  if (!tb) return false;
  const B = kids(c, 'K.box');
  O.in(tb, () => {
    O.use(B[0]);
    const hw = w / 2 + 1;
    const loop = [];
    for (const [sx, sy, a0] of [
      [1, 1, 0],
      [-1, 1, 90],
      [-1, -1, 180],
      [1, -1, 270],
    ])
      for (let i = 0; i <= 3; i++) {
        const a = (a0 + i * 30) * D2R;
        loop.push([sx * (hw - 3) + 3 * Math.cos(a), -6 + sy * 5 + 3 * Math.sin(a), 0.5]);
      }
    loop.push(loop[0]);
    tube(O, loop, 2.2, { n: F ? 8 : 4, closed: true, up: [0, 0, 1] });
    rod(O, [0, -14, 2.5], [0, 3, 3.5], 1.3, F ? 6 : 4);
    O.use(tb);
    const pts = tb.a[0],
      P = resample(smoothPath(pts, 4, { crease: 120 }), F ? 24 : 8);
    const sec = F
      ? [
          [-1, 0, 0.8],
          [-0.97, 0.8, 1],
          [-0.86, 1, 1],
          [-0.8, 0.75, 0.7],
          [-0.74, 1.05, 1],
          [0, 1.3, 1],
          [0.74, 1.05, 1],
          [0.8, 0.75, 0.7],
          [0.86, 1, 1],
          [0.97, 0.8, 1],
          [1, 0, 0.8],
          [0.95, -1, 0.8],
          [-0.95, -1, 0.8],
          [-1, 0, 0.8],
        ]
      : [
          [-1, 0, 0.8],
          [-0.9, 1, 1],
          [0, 1.3, 1],
          [0.9, 1, 1],
          [1, 0, 0.8],
          [0.9, -1, 0.8],
          [-0.9, -1, 0.8],
          [-1, 0, 0.8],
        ];
    const N = P.length - 1;
    sheet(
      O,
      sec.length - 1,
      N,
      (i, j) => {
        const t = j / N,
          s =
            mix(1, 0.8, t / 0.85 > 1 ? 1 : t / 0.85) *
            (t > 0.88 ? Math.sqrt(Math.max(0.02, 1 - ((t - 0.88) / 0.12) ** 2)) : 1),
          q = sec[i],
          p = P[j];
        return [
          p[0] + q[0] * (w / 2) * s,
          p[1],
          p[2] + q[1] * 2,
          q[2],
          1,
          t * len,
          q[0] * w,
          Math.abs(q[0]) > 0.9 ? 0.7 : 0.1,
        ];
      },
      { flip: true },
    );
    const at = (t) => P[Math.round(clamp(t) * N)];
    if (B[4]) {
      O.use(B[4]);
      const p = at(16 / len);
      box(O, p[0], -30, p[2] + 0.5, w + 3, 9, 8.5, 2, { seg: F ? 2 : 1, bands: false });
    }
    as(O, plainM(O, [0.02, 0.015, 0.01]), () => {
      for (let i = 0; i < 5; i++) {
        const y = -len * (0.6 + i * 0.065),
          p = at((-14 - y) / (len - 14));
        O.at(mm(T(p[0], y, p[2] + 2.75), XY), () =>
          lathe(
            O,
            [
              [2.3, 0],
              [0, 0.05],
            ],
            { n: F ? 10 : 6 },
          ),
        );
      }
    });
  });
  O.dev(3);
}

function handFan(O, c) {
  for (const ch of c.kids) {
    const ex = find(ch, 'K.extrude')[0];
    if (!ex) {
      O.keep(ch);
      continue;
    }
    O.in(ex, () =>
      prism(O, smoothPath(ex.a[0], O.fine ? 3 : 2, { closed: true, crease: 70 }), 0, 2.5, 0.8, {
        k: 1,
        bottom: true,
        capE: 0.4,
      }),
    );
  }
  O.dev(3);
}

function coneWeight(O, c, r = 24, h = 150) {
  const F = O.fine,
    rows = [];
  const tiers = 9;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers,
      R = (t) => r * 1.05 * Math.sin(Math.PI * Math.pow(clamp(t, 0.02, 0.99), 1.4) * 0.95 + 0.1);
    const a = R(t0),
      b = R(t0 + 1 / tiers);
    rows.push(
      [a * 0.75, h * t0, 0, 0.55, 0.6],
      [Math.max(a, b) * 1.05, h * (t0 + 0.35 / tiers), 0.8, 1, 1],
      [b * 0.85, h * (t0 + 0.9 / tiers), 0.3, 0.8, 0.8],
    );
  }
  for (let i = 0; i < tiers; i++)
    O.at(RY((i % 2) * 22.5), () =>
      fluted(O, rows.slice(i * 3, i * 3 + 3), 8, { kind: 'reed', depth: r * 0.18, per: F ? 4 : 3 }),
    );
  turn(
    O,
    [
      [0, -4],
      [r * 0.3, 2],
      [r * 0.3, 6],
    ],
    { n: 10, cav: 0 },
  );
  turn(
    O,
    [
      [r * 0.5, h - 6],
      [r * 0.3, h + 2, 0.6],
      [0, h + 4],
    ],
    { n: 12, cav: 0 },
  );
  O.dev(5);
}

function chains(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (ch.fn !== 'K.tube') {
      O.walk(ch);
      continue;
    }
    O.in(ch, () => {
      const sm = smoothPath(ch.a[0], 4, { crease: 150 });
      let L = 0;
      for (let i = 1; i < sm.length; i++) L += k.len(k.sub(sm[i], sm[i - 1]));
      const n = Math.round(L / 13),
        P = resample(sm, n);
      for (let i = 0; i < n; i++) {
        const a = P[i],
          b = P[i + 1],
          m = k.mul(k.add(a, b), 0.5);
        O.at(chain(k.along(m, b, [0, 0, 1]), RY(i % 2 ? 90 : 0), XY, SC(0.75, 1, 1.5)), () =>
          lathe(O, arc(6, 0, 1.8, -90, 270, F ? 5 : 3, 0.5), { n: F ? 10 : 6 }),
        );
      }
    });
  }
  O.dev(4);
}

export const works = {
  'p.gear': gear,
  'r.radiator': radiator,
  'f.basket': fbasket,
  'ho.basket': hbasket,
  'more.bezelRing': bezelRing,
  'more.strap': strap,
  'more.handFan': handFan,
  'more.coneWeight': coneWeight,
  'ho.chains': chains,
};
export { rope, braid };
