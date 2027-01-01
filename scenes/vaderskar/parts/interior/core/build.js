import { ROOM, SHELL, SURFACES, surface, onSurface, ceilAt, setWindows, fromShell } from '../room.js';
import { Mesh, STRIDE, unpack, sub, add, mul, dot, cross, norm } from '../geo.js';

export const PAINT_MODULES = ['folk', 'panels'];
export const GEO_MODULES = ['wood', 'fittings', 'details', 'floor'];
export const GROUPS = {
  wood: ['floor', 'pews', 'benches', 'beam', 'ceiling', 'trim'],
  fittings: ['altar', 'hymn', 'organ', 'props', 'windows', 'doors', 'porch'],
};

export function applyWindows(o) {
  if (!o) return ROOM.windows;
  if (Array.isArray(o)) return setWindows(fromShell(o));
  if (Array.isArray(o.windows)) return setWindows(fromShell(o.windows));
  return setWindows(o);
}

export function opening(w) {
  const y = (w.y0 + w.y1) / 2;
  let c, n, r;
  if (w.wall === 'east') {
    c = [w.c, y, -ROOM.hl];
    n = [0, 0, 1];
    r = [1, 0, 0];
  } else if (w.wall === 'west') {
    c = [w.c, y, ROOM.hl];
    n = [0, 0, -1];
    r = [-1, 0, 0];
  } else if (w.wall === 'north') {
    c = [-ROOM.hw, y, w.c];
    n = [1, 0, 0];
    r = [0, 0, -1];
  } else {
    c = [ROOM.hw, y, w.c];
    n = [-1, 0, 0];
    r = [0, 0, 1];
  }
  const hw = w.w / 2,
    hh = (w.y1 - w.y0) / 2;
  const at = (a, b, d = 0) => [c[0] + r[0] * a - n[0] * d, c[1] + b, c[2] + r[2] * a - n[2] * d];
  return { ...w, c0: c, n, r, hw, hh, at };
}
export const openings = () => ROOM.windows.map(opening);

export function outerDoor() {
  const P = ROOM.porch,
    d = P.door,
    c = [d.c, (d.y0 + d.y1) / 2, P.z1],
    n = [0, 0, -1],
    r = [-1, 0, 0];
  return {
    id: 'door',
    wall: 'door',
    c: d.c,
    w: d.w,
    y0: d.y0,
    y1: d.y1,
    c0: c,
    n,
    r,
    hw: d.w / 2,
    hh: (d.y1 - d.y0) / 2,
    depth: 0.13,
    at: (a, b, k = 0) => [c[0] - a, c[1] + b, c[2] + k],
  };
}
export const porchTop = (x) => ROOM.porch.ridge - ROOM.porch.k * Math.abs(x);

export function inside(p, m = 0.05) {
  const [x, y, z] = p,
    P = ROOM.porch;
  if (y < -0.3) return false;
  if (Math.abs(x) < ROOM.hw + m && Math.abs(z) < ROOM.hl + m) return y < ceilAt(x) + m;
  if (Math.abs(x - ROOM.door.c) < ROOM.door.w / 2 + m && z > ROOM.hl - m && z < P.z0 + m && y < ROOM.door.y1 + m)
    return true;
  return Math.abs(x) < P.hw + m && z > P.z0 - m && z < P.z1 + m && y < porchTop(x) + m;
}

export function cutPoly(outline, holes = []) {
  const ys = new Set();
  let lo = Infinity,
    hi = -Infinity;
  for (const p of outline) {
    ys.add(+p[1].toFixed(5));
    lo = Math.min(lo, p[1]);
    hi = Math.max(hi, p[1]);
  }
  for (const h of holes) for (const y of [h[1], h[3]]) if (y > lo && y < hi) ys.add(+y.toFixed(5));
  const Y = [...ys].sort((a, b) => a - b),
    out = [];
  const span = (y0, y1) => {
    const ym = (y0 + y1) / 2;
    let L = null,
      R = null;
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i],
        q = outline[(i + 1) % outline.length];
      if (p[1] <= ym === q[1] <= ym) continue;
      const f = (y) => p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]);
      const e = [f(y0), f(y1), f(ym)];
      if (!L || e[2] < L[2]) L = e;
      if (!R || e[2] > R[2]) R = e;
    }
    return L ? [L, R] : null;
  };
  for (let i = 0; i + 1 < Y.length; i++) {
    const y0 = Y[i],
      y1 = Y[i + 1];
    if (y1 - y0 < 1e-5) continue;
    const s = span(y0, y1);
    if (!s) continue;
    const ym = (y0 + y1) / 2;
    const hs = holes.filter((h) => h[1] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
    let cur = s[0];
    const emit = (A, B) => {
      if (B[0] - A[0] > 1e-5 || B[1] - A[1] > 1e-5)
        out.push([
          [A[0], y0],
          [B[0], y0],
          [B[1], y1],
          [A[1], y1],
        ]);
    };
    for (const h of hs) {
      if (h[2] <= cur[2]) continue;
      if (h[0] >= s[1][2]) break;
      if (h[0] > cur[2]) emit(cur, [h[0], h[0], h[0]]);
      cur = [h[2], h[2], h[2]];
    }
    if (cur[2] < s[1][2]) emit(cur, s[1]);
  }
  return out;
}

export function face(m, pts, n, uv) {
  uv ||= [
    [0, 1],
    [1, 1],
    [1, 0],
    [0, 0],
  ];
  let g = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
  if (dot(g, g) < 1e-14) g = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]));
  const k = m.nv;
  for (let i = 0; i < 4; i++) m.vert(pts[i], n, uv[i]);
  if (dot(g, n) >= 0) m.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  else m.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  return m;
}

function plane(m, F, outline, holes, uvScale) {
  for (const q of cutPoly(outline, holes))
    face(
      m,
      q.map(([a, b]) => onSurface(F, a, b)),
      F.n,
      q.map(([a, b]) => [a / uvScale[0], b / uvScale[1]]),
    );
  return m;
}
const rect = (w, h) => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h],
];
function box(m, lo, hi) {
  return m.box(
    [Math.min(lo[0], hi[0]), Math.min(lo[1], hi[1]), Math.min(lo[2], hi[2])],
    [Math.max(lo[0], hi[0]), Math.max(lo[1], hi[1]), Math.max(lo[2], hi[2])],
  );
}

function obox(m, O, a0, b0, d0, a1, b1, d1) {
  return box(m, O.at(a0, b0, d0), O.at(a1, b1, d1));
}
function reveal(m, O, d0, d1, grow = 0, bottom = true) {
  const a = O.hw + grow,
    b = O.hh + grow,
    r = O.r,
    l = mul(r, -1);
  const q = (p, n) =>
    face(
      m,
      p,
      n,
      p.map((v, i) => [[0, 1, 1, 0][i] * (d1 - d0), [0, 0, 1, 1][i] * 2 * b]),
    );
  q([O.at(-a, -b, d0), O.at(-a, -b, d1), O.at(-a, b, d1), O.at(-a, b, d0)], r);
  q([O.at(a, -b, d0), O.at(a, -b, d1), O.at(a, b, d1), O.at(a, b, d0)], l);
  q([O.at(-a, b, d0), O.at(-a, b, d1), O.at(a, b, d1), O.at(a, b, d0)], [0, -1, 0]);
  if (bottom) q([O.at(-a, -b, d0), O.at(-a, -b, d1), O.at(a, -b, d1), O.at(a, -b, d0)], [0, 1, 0]);
}

export function enclosure(grow = 0) {
  const { hw, hl, eave, ceil, fh, k } = ROOM,
    P = ROOM.porch,
    D = ROOM.door;
  const W = hw + grow,
    L = hl + grow,
    E = eave,
    C = ceil + grow,
    F = -grow;
  const list = [];
  const add_ = (id, o, u, v, n, w, h, outline, holes = []) =>
    list.push({ id, o, u, v, n, w, h, outline: outline || rect(w, h), holes });
  const hole = (c, w, y0, y1, top) => [c - w / 2, top - y1, c + w / 2, top - y0];
  const wins = (wall) => ROOM.windows.filter((w) => w.wall === wall);
  const top = (x) => Math.min(C, E + (hw - Math.abs(x)) * k + grow * 1.22);
  const e2 = top(W),
    fh2 = hw - (C - grow * 1.22 - E) / k;
  add_(
    'n',
    [-W, e2, L],
    [0, 0, -1],
    [0, -1, 0],
    [1, 0, 0],
    2 * L,
    e2 - F,
    null,
    wins('north').map((w) => hole(L - w.c, w.w, w.y0, w.y1, e2)),
  );
  add_(
    's',
    [W, e2, -L],
    [0, 0, 1],
    [0, -1, 0],
    [-1, 0, 0],
    2 * L,
    e2 - F,
    null,
    wins('south').map((w) => hole(w.c + L, w.w, w.y0, w.y1, e2)),
  );
  const g = [
    [W - fh2, 0],
    [W + fh2, 0],
    [2 * W, C - e2],
    [2 * W, C - F],
    [0, C - F],
    [0, C - e2],
  ];
  add_(
    'e',
    [-W, C, -L],
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, 1],
    2 * W,
    C - F,
    g,
    wins('east').map((w) => hole(W + w.c, w.w, w.y0, w.y1, C)),
  );
  add_('w', [W, C, L], [-1, 0, 0], [0, -1, 0], [0, 0, -1], 2 * W, C - F, g, [
    hole(W - D.c, D.w, Math.min(D.y0, F + 0.001) - 0.01, D.y1, C),
  ]);
  const run = W - fh2,
    rise = C - e2,
    sl = Math.hypot(run, rise),
    cs = run / sl,
    sn = rise / sl;
  add_('cn', [-fh2, C, L], [0, 0, -1], [-cs, -sn, 0], [sn, -cs, 0], 2 * L, sl);
  add_('cs', [fh2, C, -L], [0, 0, 1], [cs, -sn, 0], [-sn, -cs, 0], 2 * L, sl);
  add_('c', [-fh2, C, -L], [1, 0, 0], [0, 0, 1], [0, -1, 0], 2 * fh2, 2 * L);
  add_('f', [-W, F, -L], [1, 0, 0], [0, 0, 1], [0, 1, 0], 2 * W, 2 * L);
  const pw = P.hw + grow,
    z0 = P.z0 - grow * 0.5,
    z1 = P.z1 + grow,
    R = P.ridge + grow * 0.5,
    pe = R - P.k * pw;
  add_('pn', [-pw, pe, z1], [0, 0, -1], [0, -1, 0], [1, 0, 0], z1 - z0, pe - F);
  add_('ps', [pw, pe, z0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], z1 - z0, pe - F);
  const pg = [
    [pw, 0],
    [2 * pw, R - pe],
    [2 * pw, R - F],
    [0, R - F],
    [0, R - pe],
  ];
  add_('pe', [-pw, R, z0], [1, 0, 0], [0, -1, 0], [0, 0, 1], 2 * pw, R - F, pg, [
    hole(pw + D.c, D.w, F - 0.01, D.y1, R),
  ]);
  add_('pw', [pw, R, z1], [-1, 0, 0], [0, -1, 0], [0, 0, -1], 2 * pw, R - F, pg, [
    hole(pw - P.door.c, P.door.w, P.door.y0, P.door.y1, R),
  ]);
  const pl = Math.hypot(pw, R - pe),
    pc = pw / pl,
    ps = (R - pe) / pl;
  add_('prn', [0, R, z1], [0, 0, -1], [-pc, -ps, 0], [ps, -pc, 0], z1 - z0, pl);
  add_('prs', [0, R, z0], [0, 0, 1], [pc, -ps, 0], [-ps, -pc, 0], z1 - z0, pl);
  add_('pf', [-pw, F, z0], [1, 0, 0], [0, 0, 1], [0, 1, 0], 2 * pw, z1 - z0);
  return list;
}

const STANDIN_MATS = {
  si_floor: { albedo: [0.35, 0.335, 0.315], roughness: 0.55, boards: [0.24, 1] },
  si_ceil: { albedo: [0.4, 0.375, 0.34], roughness: 0.8, boards: [0.16, 0] },
  si_pew: { albedo: [0.4, 0.4, 0.39], roughness: 0.7 },
  si_wood: { albedo: [0.3, 0.24, 0.18], roughness: 0.7 },
  si_trim: { albedo: [0.36, 0.34, 0.31], roughness: 0.7 },
  si_altar: { albedo: [0.26, 0.29, 0.33], roughness: 0.65 },
  si_gold: { albedo: [0.55, 0.4, 0.18], roughness: 0.45, metal: 0.6 },
  si_board: { albedo: [0.03, 0.03, 0.03], roughness: 0.6 },
  si_organ: { albedo: [0.4, 0.33, 0.25], roughness: 0.6 },
  si_white: { albedo: [0.72, 0.72, 0.7], roughness: 0.5 },
  si_glass: { albedo: [1, 1, 1], roughness: 0.05, kind: 'glass' },
  si_door: { albedo: [0.3, 0.25, 0.2], roughness: 0.65 },
  si_porch: { albedo: [0.55, 0.54, 0.51], roughness: 0.85, boards: [0.22, 0] },
  si_dark: { albedo: [0.04, 0.035, 0.03], roughness: 0.8 },
  si_beam: { albedo: [1, 1, 1], roughness: 0.85, surface: 'beam_paint' },
};
export const PAINT_STANDIN = {
  folk: { albedo: [0.5, 0.48, 0.45], roughness: 0.9 },
  panels: { albedo: [0.27, 0.25, 0.23], roughness: 0.8 },
};

function standins(need) {
  const out = [];
  const M = (group, mat) => {
    const m = new Mesh('standin_' + group + '_' + mat, mat, group);
    m.standin = true;
    out.push(m);
    return m;
  };
  const { hw, hl, fh, ceil, pews: P, beam: B, dais, altar: A, organ: G, porch: Q } = ROOM;
  if (need('floor')) {
    const m = M('floor', 'si_floor');
    face(
      m,
      [
        [-hw, 0, hl],
        [hw, 0, hl],
        [hw, 0, -hl],
        [-hw, 0, -hl],
      ],
      [0, 1, 0],
    );
    box(m, [-dais.hw, 0, dais.z0], [dais.hw, dais.h, A.z - A.d / 2]);
    const D = ROOM.door;
    face(
      m,
      [
        [D.c - D.w / 2, 0, Q.z0],
        [D.c + D.w / 2, 0, Q.z0],
        [D.c + D.w / 2, 0, hl],
        [D.c - D.w / 2, 0, hl],
      ],
      [0, 1, 0],
    );
  }
  if (need('ceiling'))
    face(
      M('ceiling', 'si_ceil'),
      [
        [-fh, ceil, -hl],
        [fh, ceil, -hl],
        [fh, ceil, hl],
        [-fh, ceil, hl],
      ],
      [0, -1, 0],
    );
  if (need('pews')) {
    const m = M('pews', 'si_pew'),
      pitch = (P.back - P.front) / P.rows;
    for (const s of [-1, 1]) {
      const x0 = s * P.aisle,
        x1 = s * (hw - 0.02);
      box(m, [x0, 0, P.front], [x0 + s * 0.07, 0.16, P.back]);
      box(m, [x0, 0.5, P.front], [x1, P.backH, P.front + 0.04]);
      for (let i = 0; i <= 2; i++) {
        const x = x0 + (x1 - x0) * (i / 2) * 0.97;
        box(m, [x, 0, P.front - 0.01], [x + s * 0.1, 0.5, P.front + 0.06]);
      }
      for (let r = 0; r < P.rows; r++) {
        const z = P.front + (r + 1) * pitch - 0.04;
        box(m, [x0, 0.16, z - 0.42], [x0 + s * 0.05, P.backH, z + 0.04]);
        box(m, [x1 - s * 0.05, 0, z - 0.42], [x1, P.backH, z + 0.04]);
        box(m, [x0, P.seatH - 0.04, z - 0.4], [x1, P.seatH, z]);
        box(m, [x0, P.seatH + 0.06, z], [x1, P.backH, z + 0.035]);
      }
    }
  }
  if (need('benches')) {
    const m = M('benches', 'si_pew');
    for (const s of [-1, 1]) {
      box(m, [s * (hw - 0.45), 0.41, -4.0], [s * (hw - 0.03), 0.45, -1.5]);
      box(m, [s * (hw - 0.08), 0.5, -4.0], [s * (hw - 0.04), 0.9, -1.5]);
      for (const z of [-3.95, -2.75, -1.55]) box(m, [s * (hw - 0.43), 0, z - 0.02], [s * (hw - 0.05), 0.41, z + 0.02]);
    }
    box(m, [-2.9, 0.55, -hl + 0.45], [-1.3, 0.6, -hl + 0.5]);
    for (const x of [-2.9, -2.1, -1.35]) box(m, [x, 0, -hl + 0.45], [x + 0.05, 0.6, -hl + 0.5]);
  }
  if (need('beam')) {
    const m = M('beam', 'si_beam'),
      S = surface('beam_paint'),
      U = (x) => (x + hw) / S.w,
      V = (b) => b / S.h;
    const z0 = B.z - B.t / 2,
      z1 = B.z + B.t / 2,
      y0 = B.y0,
      y1 = B.y0 + B.h;
    const xb = hw - Math.max(0, (y0 - ROOM.eave) / ROOM.k) + 0.02,
      xt = hw - (y1 - ROOM.eave) / ROOM.k + 0.02;
    face(
      m,
      [
        [-xb, y0, z1],
        [xb, y0, z1],
        [xt, y1, z1],
        [-xt, y1, z1],
      ],
      [0, 0, 1],
      [
        [U(-xb), V(0.24)],
        [U(xb), V(0.24)],
        [U(xt), V(0)],
        [U(-xt), V(0)],
      ],
    );
    face(
      m,
      [
        [xb, y0, z0],
        [-xb, y0, z0],
        [-xt, y1, z0],
        [xt, y1, z0],
      ],
      [0, 0, -1],
      [
        [U(-xb), V(0.48)],
        [U(xb), V(0.48)],
        [U(xt), V(0.24)],
        [U(-xt), V(0.24)],
      ],
    );
    face(
      m,
      [
        [-xb, y0, z1],
        [xb, y0, z1],
        [xb, y0, z0],
        [-xb, y0, z0],
      ],
      [0, -1, 0],
      [
        [U(-xb), V(0.48)],
        [U(xb), V(0.48)],
        [U(xb), V(0.64)],
        [U(-xb), V(0.64)],
      ],
    );
    face(
      m,
      [
        [-xt, y1, z0],
        [xt, y1, z0],
        [xt, y1, z1],
        [-xt, y1, z1],
      ],
      [0, 1, 0],
      [
        [U(-xt), V(0.48)],
        [U(xt), V(0.48)],
        [U(xt), V(0.64)],
        [U(-xt), V(0.64)],
      ],
    );
    let row = 0;
    const post = (x, t, ya, yb) => {
      const h = t / 2,
        c = [
          [-h, h],
          [h, h],
          [h, -h],
          [-h, -h],
        ],
        ns = [
          [0, 0, 1],
          [1, 0, 0],
          [0, 0, -1],
          [-1, 0, 0],
        ];
      for (let i = 0; i < 4; i++) {
        const a = c[i],
          b = c[(i + 1) % 4],
          v0 = 0.66 + (row % 4) * 0.16,
          u0 = (row * 0.37) % 0.6;
        face(
          m,
          [
            [x + a[0], ya, B.z + a[1]],
            [x + b[0], ya, B.z + b[1]],
            [x + b[0], yb, B.z + b[1]],
            [x + a[0], yb, B.z + a[1]],
          ],
          ns[i],
          [
            [u0, V(v0)],
            [u0, V(v0 + t)],
            [u0 + (yb - ya) / S.w, V(v0 + t)],
            [u0 + (yb - ya) / S.w, V(v0)],
          ],
        );
        row++;
      }
    };
    for (const s of [-1, 1]) {
      post(s * B.postX, B.post, 0, y0);
      for (const x of B.strutX) post(s * x, B.strut, y1, ceilAt(x - B.strut / 2) + 0.01);
    }
  }
  if (need('trim')) {
    const m = M('trim', 'si_trim');
    box(m, [-hw, 0, -hl], [hw, 0.1, -hl + 0.02]);
    box(m, [-hw, 0, -hl], [-hw + 0.02, 0.1, hl]);
    box(m, [hw - 0.02, 0, -hl], [hw, 0.1, hl]);
  }
  if (need('altar')) {
    const m = M('altar', 'si_altar'),
      y = 0;
    box(m, [A.x - A.w / 2, y, A.z - A.d / 2], [A.x + A.w / 2, y + A.h - 0.04, A.z + A.d / 2]);
    box(
      m,
      [A.x - A.w / 2 - 0.03, y + A.h - 0.04, A.z - A.d / 2 - 0.03],
      [A.x + A.w / 2 + 0.03, y + A.h, A.z + A.d / 2 + 0.03],
    );
    const c = M('altar', 'si_white');
    for (const s of [-1, 1])
      box(c, [s * 0.4 - 0.012, y + A.h, A.z - 0.012], [s * 0.4 + 0.012, y + A.h + 0.22, A.z + 0.012]);
  }
  if (need('hymn')) {
    const g = M('hymn', 'si_gold'),
      b = M('hymn', 'si_board');
    for (const h of ROOM.hymn) {
      box(g, [h.x - 0.28, h.y - 0.42, -hl], [h.x + 0.28, h.y + 0.42, -hl + 0.05]);
      box(b, [h.x - 0.18, h.y - 0.28, -hl + 0.05], [h.x + 0.18, h.y + 0.26, -hl + 0.06]);
    }
  }
  if (need('organ')) {
    const m = M('organ', 'si_organ');
    box(m, [G.x - G.w / 2, 0, G.z - G.d / 2], [G.x + G.w / 2, G.h, G.z + G.d / 2]);
  }
  if (need('windows')) {
    const m = M('windows', 'si_white'),
      g = M('windows', 'si_glass'),
      gd = ROOM.glassDepth;
    for (const O of openings()) {
      const { hw: a, hh: b } = O,
        f = 0.045,
        t = 0.08;
      reveal(m, O, 0, gd + 0.02);
      obox(m, O, -a - t, -b, -0.02, -a, b, 0.0);
      obox(m, O, a, -b, -0.02, a + t, b, 0.0);
      obox(
        m,
        O,
        -a - t,
        b,
        -0.02,
        a + t,
        b + Math.min(t, Math.max(0.02, (O.wall === 'east' ? 9 : ROOM.eave) - O.y1)),
        0.0,
      );
      obox(m, O, -a - t - 0.02, -b - 0.03, -0.05, a + t + 0.02, -b, gd);
      const d0 = gd - 0.025,
        d1 = gd + 0.02;
      obox(m, O, -a, -b, d0, -a + f, b, d1);
      obox(m, O, a - f, -b, d0, a, b, d1);
      obox(m, O, -a + f, -b, d0, a - f, -b + f, d1);
      obox(m, O, -a + f, b - f, d0, a - f, b, d1);
      const nc = O.casements || 3,
        cols = O.cols || 2,
        rows = O.rows || 2,
        cw = (2 * a) / nc,
        bar = 0.011;
      for (let i = 0; i < nc; i++) {
        const x0 = -a + i * cw;
        if (i) obox(m, O, x0 - 0.035, -b + f, d0, x0 + 0.035, b - f, d1);
        for (let j = 1; j < cols; j++) {
          const x = x0 + (cw * j) / cols;
          obox(m, O, x - bar, -b + f, gd - 0.012, x + bar, b - f, gd + 0.01);
        }
      }
      for (let j = 1; j < rows; j++) {
        const y = -b + f + ((2 * b - 2 * f) * j) / rows;
        obox(m, O, -a + f, y - bar, gd - 0.012, a - f, y + bar, gd + 0.01);
      }
      face(g, [O.at(-a, -b, gd), O.at(a, -b, gd), O.at(a, b, gd), O.at(-a, b, gd)], O.n);
    }
  }
  if (need('doors')) {
    const m = M('doors', 'si_door'),
      O = opening(ROOM.door);
    reveal(m, O, 0, Q.z0 - hl, 0, false);
    for (const s of [-1, 1]) obox(m, O, s * O.hw, -O.hh, -0.02, s * (O.hw + O.hw), O.hh, -0.06);
    const d = Q.door;
    reveal(m, outerDoor(), 0, 0.13, 0, true);
    box(M('doors', 'si_dark'), [d.c + d.w / 2 - 0.05, d.y0, Q.z1 - d.w], [d.c + d.w / 2, d.y1, Q.z1 - 0.02]);
  }
  if (need('porch')) {
    const m = M('porch', 'si_porch'),
      f = M('porch', 'si_floor'),
      b = M('porch', 'si_wood');
    for (const e of enclosure(0)) if (e.id[0] === 'p') plane(e.id === 'pf' ? f : m, e, e.outline, e.holes, [1, 1]);
    for (const s of [-1, 1]) {
      box(b, [s * (Q.hw - 0.4), 0.41, 5.6], [s * (Q.hw - 0.05), 0.45, 7.6]);
      for (const z of [5.8, 7.4]) box(b, [s * (Q.hw - 0.38), 0, z], [s * (Q.hw - 0.07), 0.41, z + 0.04]);
    }
  }
  return out;
}

function backing() {
  const m = new Mesh('backing', 'backing', 'backing'),
    g = 0.07;
  for (const e of enclosure(g)) {
    const holes = e.holes.map(([a, b, c, d]) => [a - 0.03, b - 0.03, c + 0.03, d + 0.03]);
    plane(m, e, e.outline, holes, [1, 1]);
  }
  for (const O of openings()) {
    reveal(m, O, -0.01 + 0.0, ROOM.wall + 0.02, 0.03);
  }
  reveal(m, opening(ROOM.door), g - 0.005, ROOM.porch.z0 - ROOM.hl, 0.03, true);
  reveal(m, outerDoor(), g - 0.005, 0.16, 0.03, true);
  return m;
}

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const rgb = (v, d) =>
  Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map(Number) : typeof v === 'number' ? [v, v, v] : d;

export function assemble(input) {
  const opt = input.options || {},
    means = input.means || {};
  const materials = [],
    matIndex = new Map(),
    meshes = [],
    missing = [],
    warnings = [];
  const paint = {};
  for (const mod of PAINT_MODULES) {
    const P = input.paint?.[mod];
    if (!P) continue;
    for (const [id, e] of Object.entries(P.surfaces || P))
      if (e && typeof e === 'object' && surface(id)) paint[id] = { ...e, mod };
  }
  const file = (mod, f) =>
    typeof f === 'string' && f
      ? f.startsWith('/')
        ? f.slice(1)
        : f.startsWith('../')
          ? f.slice(3)
          : `${mod}/${f.replace(/^\.\//, '')}`
      : null;
  const addMat = (key, m) => {
    if (!matIndex.has(key)) {
      matIndex.set(key, materials.length);
      materials.push({ key, ...m });
    }
    return matIndex.get(key);
  };
  const paintMat = (id, over = {}, suffix = '') => {
    const s = surface(id),
      e = paint[id],
      si = PAINT_STANDIN[s.owner] || PAINT_STANDIN.folk;
    const tint = rgb(over.albedo, [1, 1, 1]);
    if (!e || !e.albedo) {
      if (!missing.includes(id)) missing.push(id);
      return addMat('paint:' + id + suffix, {
        kind: 'opaque',
        albedo: si.albedo.map((v, i) => v * tint[i]),
        mean: si.albedo,
        roughness: si.roughness,
        metal: 0,
        repeat: false,
        boards: id.startsWith('ceil') ? [0.2, 2] : id === 'beam_paint' ? null : [0.22, 1],
        surface: id,
        painted: false,
        size: [s.w, s.h],
      });
    }
    const color = file(e.mod, e.albedo),
      height = file(e.mod, e.height),
      orm = file(e.mod, e.orm),
      normal = file(e.mod, e.normal);
    const mean = rgb(e.mean, means[color] || si.albedo);
    return addMat('paint:' + id + suffix, {
      kind: 'opaque',
      albedo: tint,
      mean: mean.map((v, i) => v * tint[i]),
      color,
      height,
      orm,
      normal,
      depth: num(e.depth, 0.006),
      size: [s.w, s.h],
      roughness: num(over.roughness, num(e.roughness, si.roughness)),
      metal: 0,
      repeat: false,
      normalStrength: num(over.normalStrength, num(e.normalStrength, 1)),
      sheen: num(over.sheen, num(e.sheen, 0)),
      specular: num(over.specular, num(e.specular, 0.04)),
      surface: id,
      painted: true,
      doubleSided: !!over.doubleSided,
    });
  };
  const push = (m, mat, module, extra = {}) =>
    meshes.push({
      name: m.name,
      group: m.group,
      module,
      mat,
      V: Float32Array.from(m.v),
      I: Uint32Array.from(m.i),
      standin: !!m.standin,
      ...extra,
    });
  for (const s of SURFACES) {
    if (!s.o) continue;
    const m = new Mesh(s.id, s.id, 'walls');
    plane(m, s, s.outline, s.holes, [s.w, s.h]);
    push(m, paintMat(s.id), 'core');
  }
  const have = new Set(),
    skip = new Set(opt.skip || []);
  const over = {};
  for (const mod of GEO_MODULES) for (const g of input.geo?.[mod]?.json?.overrides || []) over[g] = mod;
  for (const mod of GEO_MODULES) {
    const G = input.geo?.[mod];
    if (!G) continue;
    let S;
    try {
      const j = { ...G.json };
      j.nv ??= Math.max(0, ...j.meshes.map((m) => m.v0 + m.nv));
      j.ni ??= Math.max(0, ...j.meshes.map((m) => m.i0 + m.ni));
      if (j.stride && j.stride !== STRIDE) throw new Error('stride ' + j.stride);
      S = unpack(j, G.bin);
    } catch (e) {
      warnings.push(`${mod}: cannot read geometry: ${e.message}`);
      continue;
    }
    for (const g of S.replaces || []) skip.add(g);
    for (const me of S.meshes) {
      const group = me.group || '';
      if (over[group] && over[group] !== mod) continue;
      have.add(group || mod + ':*');
      if (!me.ni || !me.nv) continue;
      const src = S.materials?.[me.material] || {};
      if (!S.materials?.[me.material]) warnings.push(`${mod}: mesh ${me.name} names unknown material ${me.material}`);
      const key = `${mod}:${me.material}`;
      let mat = matIndex.get(key);
      const V = S.V.slice(me.v0 * STRIDE, (me.v0 + me.nv) * STRIDE),
        I = new Uint32Array(me.ni);
      let mn = Infinity;
      for (let i = 0; i < me.ni; i++) mn = Math.min(mn, S.I[me.i0 + i]);
      const base = me.v0 > 0 && mn < me.v0 ? 0 : me.v0;
      for (let i = 0; i < me.ni; i++) I[i] = Math.min(me.nv - 1, S.I[me.i0 + i] - base);
      if (mat === undefined) {
        if (src.surface && surface(src.surface)) mat = paintMat(src.surface, src, ':' + key);
        else {
          const color = file(mod, src.color || (typeof src.albedo === 'string' ? src.albedo : null)),
            normal = file(mod, src.normal),
            orm = file(mod, src.orm),
            height = file(mod, src.height);
          const kind = src.kind === 'glass' || src.kind === 'cutout' ? src.kind : 'opaque';
          const albedo = rgb(src.albedo, color ? [1, 1, 1] : [0.5, 0.5, 0.5]);
          let repeat = src.repeat;
          if (repeat === undefined) {
            repeat = false;
            for (let i = 0; i < V.length; i += STRIDE)
              if (V[i + 6] < -0.01 || V[i + 6] > 1.01 || V[i + 7] < -0.01 || V[i + 7] > 1.01) {
                repeat = true;
                break;
              }
          }
          let size = src.size || src.sizeM;
          if (typeof size === 'number') size = [size, size];
          if (!size && height && !normal) size = uvMetres(V, I);
          const tm = color ? rgb(src.mean, means[color] || [0.4, 0.4, 0.4]) : [1, 1, 1];
          mat = addMat(key, {
            kind,
            albedo,
            mean: albedo.map((v, i) => v * tm[i]),
            color,
            normal,
            orm,
            height,
            alphaMap: file(mod, src.alpha),
            depth: num(src.depth, num(src.depthM, 0.004)),
            size: size || [1, 1],
            roughness: num(src.roughness, 0.7),
            roughScale: num(src.roughness, 1),
            meanRoughness: num(src.meanRoughness, 0),
            metal: num(src.metal, num(src.metalness, 0)),
            repeat: !!repeat,
            normalStrength: num(src.normalStrength, 1),
            sheen: num(src.sheen, 0),
            specular: num(src.specular, 0.04),
            lighting: src.lighting,
            doubleSided: src.doubleSided ?? kind === 'cutout',
            cutoff: num(src.cutoff, 0.5),
            opacity: num(src.opacity, 1),
            floor: typeof src.floor === 'boolean' ? src.floor : undefined,
            transmission: src.transmission,
            emission: src.emission,
            flipGreen: !!src.flipGreen,
            noShadow: src.castShadow === false,
            group,
          });
        }
      }
      meshes.push({
        name: me.name,
        group,
        module: mod,
        mat,
        V,
        I,
        standin: false,
        lighting: me.lighting || materials[mat].lighting,
        noShadow: me.castShadow === false || materials[mat].noShadow,
      });
    }
  }
  {
    const d = ROOM.porch.door,
      z = ROOM.porch.z1;
    let cover = 0;
    const hits = [];
    const inDoor = (V, I, i) => {
      let x = 0,
        y = 0,
        zz = 0;
      for (let k = 0; k < 3; k++) {
        const a = I[i + k] * STRIDE;
        x += V[a] / 3;
        y += V[a + 1] / 3;
        zz += V[a + 2] / 3;
      }
      return zz > z - 0.12 && Math.abs(x - d.c) < d.w / 2 - 0.04 && y > d.y0 + 0.04 && y < d.y1 - 0.04;
    };
    for (const m of meshes) {
      if (m.module === 'core') continue;
      const { V, I } = m;
      let any = false;
      for (let i = 0; i < I.length; i += 3)
        if (V[I[i] * STRIDE + 2] > z - 0.3 && inDoor(V, I, i)) {
          any = true;
          const a = I[i] * STRIDE,
            b = I[i + 1] * STRIDE,
            c = I[i + 2] * STRIDE;
          cover += Math.abs((V[b] - V[a]) * (V[c + 1] - V[a + 1]) - (V[c] - V[a]) * (V[b + 1] - V[a + 1])) / 2;
        }
      if (any) hits.push(m);
    }
    if (cover > d.w * (d.y1 - d.y0) * 0.8) {
      warnings.push('outer door leaf is shut; leaving it out');
      for (const m of hits) {
        const keep = [];
        for (let i = 0; i < m.I.length; i += 3) if (!inDoor(m.V, m.I, i)) keep.push(m.I[i], m.I[i + 1], m.I[i + 2]);
        m.I = Uint32Array.from(keep);
      }
    }
  }
  const need = (g) => {
    if (opt.standins === false || have.has(g) || skip.has(g)) return false;
    const owner = GROUPS.wood.includes(g) ? 'wood' : 'fittings';
    if (have.has(owner + ':*')) return false;
    missing.push(g);
    return true;
  };
  for (const m of standins(need)) {
    const src = STANDIN_MATS[m.material];
    const mat = src.surface
      ? paintMat(src.surface, {}, ':standin')
      : addMat(m.material, {
          kind: 'opaque',
          metal: 0,
          repeat: true,
          normalStrength: 1,
          sheen: 0,
          specular: 0.04,
          mean: src.albedo,
          ...src,
        });
    push(m, mat, 'standin');
  }
  push(
    backing(),
    addMat('backing', {
      kind: 'opaque',
      albedo: [0.06, 0.05, 0.04],
      mean: [0.06, 0.05, 0.04],
      roughness: 1,
      metal: 0,
      backing: true,
    }),
    'core',
    { backing: true },
  );
  return { materials, meshes, missing, warnings, windows: ROOM.windows.map((w) => ({ ...w })) };
}

function uvMetres(V, I) {
  let A = 0,
    B = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * STRIDE,
      b = I[i + 1] * STRIDE,
      c = I[i + 2] * STRIDE;
    const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]],
      e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    A += Math.hypot(...cross(e1, e2));
    B += Math.abs((V[b + 6] - V[a + 6]) * (V[c + 7] - V[a + 7]) - (V[c + 6] - V[a + 6]) * (V[b + 7] - V[a + 7]));
  }
  const s = B > 1e-9 ? Math.sqrt(A / B) : 1;
  return [s, s];
}

export function fingerprint(scene) {
  let h = 2166136261 >>> 0;
  const mix = (v) => {
    h = Math.imul(h ^ (v | 0), 16777619) >>> 0;
  };
  for (const m of scene.meshes) {
    mix(m.V.length);
    mix(m.I.length);
    mix(scene.materials[m.mat].kind.length);
    const step = Math.max(1, Math.floor(m.V.length / STRIDE / 64)) * STRIDE;
    for (let i = 0; i < m.V.length; i += step) {
      mix(Math.round(m.V[i] * 500));
      mix(Math.round(m.V[i + 1] * 500));
      mix(Math.round(m.V[i + 2] * 500));
    }
  }
  return h.toString(16);
}
