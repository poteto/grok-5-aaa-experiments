import { BIND, MARKS } from './skel.js';
import { L } from './layout.js';
import { Geo, spline } from './geo.js';
import { AX } from './rig.js';
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  clamp,
  lerp,
  smooth,
  gauss,
  TAU,
  m4,
  qaxis,
  qmul,
  qlook,
  m4mul,
  QI,
  noise,
  qrot,
  qfromto,
  qinv,
  perp,
} from './util.js';
const box = (g, mat, c, h, e = 0.2) => g.blob(mat, c, h, { e, nu: 16, nv: 8 });

export function glove(side, o = {}) {
  const sg = side === 'L' ? 1 : -1,
    W = BIND['hand' + side],
    D = AX['hand' + side];
  const N = norm(cross(D, [0, 0, 1])).map((v) => v * sg);
  const T = [0, 0, 1];
  const lod = o.lod || 0,
    ns = lod ? 6 : 10;
  const at = (a, b, c) => [0, 1, 2].map((k) => W[k] + D[k] * a + T[k] * b + N[k] * c);
  const make = (grip) => {
    const g = new Geo();
    const prof = [
      [-0.045, 0.054, 0.053],
      [-0.01, 0.051, 0.048],
      [0.02, 0.046, 0.034],
      [0.05, 0.048, 0.026],
      [0.08, 0.049, 0.023],
      [0.105, 0.047, 0.02],
      [0.115, 0.03, 0.012],
      [0.118, 0.002, 0.002],
    ];
    g.grid(
      ns * 2,
      prof.length - 1,
      (i, j, u) => {
        const th = u * TAU,
          [a, w, h] = prof[j],
          c = Math.cos(th),
          s = Math.sin(th);
        const sq = j > 2 ? 0.75 : 1,
          f = (v) => Math.sign(v) * Math.pow(Math.abs(v), sq);
        return { p: at(a, f(c) * w, f(s) * h - 0.03 * grip * smooth(0.0, 0.07, a)), u: u * 0.25, v: a };
      },
      (i, j, u) => (j < 2 ? 'glove' : Math.sin(u * TAU) > 0.2 ? 'palm' : 'glove'),
      { flip: dot(cross(N, D), T) < 0 },
    );
    const finger = (base, dir, L3, r, curl, spread) => {
      const pts = [base];
      let p = base,
        d = dir;
      const bendAx = norm(cross(dir, N));
      const seg = 3;
      for (let k = 0; k < 3; k++) {
        const ang = curl[k];
        for (let q = 0; q < seg; q++) {
          const a = ang / seg,
            ca = Math.cos(a),
            sa = Math.sin(a),
            cr = cross(bendAx, d);
          d = norm(add(mul(d, ca), mul(cr, sa)));
          p = mad(p, d, L3[k] / seg);
          pts.push(p);
        }
      }
      const m = pts.length;
      g.tube(
        (u, t) => 'palm',
        pts,
        (t) => r * (1 - 0.25 * t) * (1 + 0.06 * Math.sin(t * 18)),
        ns,
        { cap: 'end', up: N },
      );
    };
    const c0 = lerp(0.25, 1.0, grip);
    const F = [
      [0.033, [0.042, 0.026, 0.022], 0.0115],
      [0.011, [0.046, 0.029, 0.023], 0.0118],
      [-0.011, [0.043, 0.027, 0.022], 0.0113],
      [-0.032, [0.034, 0.022, 0.02], 0.0105],
    ];
    F.forEach(([b, L3, r], k) => {
      const dir = norm(add(D, mul(T, b * lerp(2.5, 0.5, grip))));
      const cc = c0 * (1 + k * 0.08 * (1 - grip));
      finger(at(0.095 + 0.012 * grip, b, -0.03 * grip), dir, L3, r, [1.25 * cc, 1.5 * cc, 0.9 * cc]);
    });
    const td = norm(add(add(mul(D, 0.7), mul(T, lerp(0.6, 0.35, grip))), mul(N, lerp(0.35, 0.7, grip))));
    {
      const pts = [at(0.03, 0.03, 0.008 - 0.012 * grip)];
      let p = pts[0],
        d = td;
      const ax = norm(cross(td, norm(add(N, mul(T, -0.8)))));
      const L3 = [0.04, 0.032, 0.026],
        cu = [0.2, 0.5, 0.6].map((v) => v * lerp(0.4, 1.2, grip));
      for (let k = 0; k < 3; k++)
        for (let q = 0; q < 3; q++) {
          const a = cu[k] / 3;
          d = norm(add(mul(d, Math.cos(a)), mul(cross(ax, d), Math.sin(a))));
          p = mad(p, d, L3[k] / 3);
          pts.push(p);
        }
      g.tube('palm', pts, (t) => lerp(0.017, 0.011, t), ns, { cap: 'end', up: N });
    }
    return g;
  };
  const K = 5,
    lv = Array.from({ length: K }, (_, k) => make(k / (K - 1)).mesh());
  const m = lv[0];
  return {
    ...m,
    positions: m.positions.slice(),
    space: 'local',
    pose(st, out) {
      let gr = clamp(+st.grip || 0);
      if (st.kind === 'flat') gr *= 0.2;
      const x = gr * (K - 1),
        i = Math.min(K - 2, Math.floor(x)),
        t = x - i,
        A = lv[i].positions,
        B = lv[i + 1].positions;
      for (let k = 0; k < out.length; k++) out[k] = A[k] + (B[k] - A[k]) * t;
    },
  };
}

export function sat(o = {}) {
  const S = L.sat || {},
    g = new Geo(),
    [sx, sy, sz] = (S.size || [0.6, 0.7, 0.6]).map((v) => v / 2),
    h = S.handle || [0.36, 0.18, 0];
  const hl = (S.handleLen || 0.16) / 2,
    hr = S.handleR || 0.016,
    tp = S.tether || [0, -0.2, 0.31];
  box(g, 'foil', [0, -0.02, 0], [sx * 0.9, sy * 0.9, sz * 0.9], 0.15);
  box(g, 'satBody', [0, sy * 0.9, 0], [sx * 0.95, 0.03, sz * 0.95]);
  box(g, 'satBody', [0, -sy * 0.9, 0], [sx * 0.95, 0.03, sz * 0.95]);
  for (const a of [1, -1])
    for (const b of [1, -1]) box(g, 'metal', [a * sx * 0.9, 0, b * sz * 0.9], [0.02, sy * 0.9, 0.02], 0.4);
  g.lathe(
    'metal',
    [0, -sy, 0],
    [0, -1, 0],
    [
      [-0.04, 0.2],
      [0, 0.2],
      [0, 0.17],
      [-0.03, 0.17],
    ],
    32,
  );
  g.lathe(
    'satBody',
    [0, sy, 0],
    [0, 1, 0],
    [
      [-0.02, 0.05],
      [0.04, 0.06],
      [0.08, 0.16],
      [0.085, 0.16],
      [0.05, 0.05],
      [0.05, 0],
    ],
    24,
  );
  for (const s of [1, -1]) {
    box(g, 'solar', [s * (sx + 0.005), -0.1, 0], [0.012, 0.2, sz * 0.85], 0.1);
    box(g, 'solar', [s * (sx + 0.03), -0.1, 0], [0.01, 0.19, sz * 0.8], 0.1);
    const x = s * h[0],
      x0 = s * sx * 0.88;
    g.tube(
      'handle',
      [
        [x, h[1], h[2] - hl - 0.01],
        [x, h[1], h[2]],
        [x, h[1], h[2] + hl + 0.01],
      ],
      hr,
      10,
      { cap: true },
    );
    for (const e of [1, -1])
      g.tube(
        'metal',
        [
          [x0, h[1], h[2] + e * (hl + 0.01)],
          [x, h[1], h[2] + e * (hl + 0.01)],
        ],
        hr * 0.8,
        8,
      );
  }
  box(g, 'shellDark', [0, 0.06, sz * 0.9], [0.13, 0.1, 0.03]);
  box(g, 'metal', [0.05, 0.08, sz * 0.9 + 0.03], [0.04, 0.03, 0.01]);
  g.lathe(
    'metal',
    [tp[0], tp[1], tp[2] - 0.04],
    [0, 0, 1],
    [
      [0, 0.025],
      [0.03, 0.025],
      [0.04, 0.012],
      [0.04, 0],
    ],
    12,
  );
  return { ...g.mesh(), space: 'local' };
}
/*                                                                                       */
export function leverRig() {
  const D = L.deployer,
    a = D.lever,
    b = D.leverEnd || add(a, [0, 0, 0.2]),
    ax = norm(D.leverAxis || [1, 0, 0]);
  const ch = sub(b, a),
    mid = mix(a, b, 0.5),
    R = 0.24;
  let n = norm(cross(ax, ch));
  if (n[1] > 0) n = mul(n, -1);
  const piv = mad(mid, n, Math.sqrt(Math.max(0.01, R * R - dot(ch, ch) / 4)));
  const u = norm(sub(a, piv)),
    v = norm(sub(b, piv)),
    ang = Math.atan2(dot(cross(u, v), ax), dot(u, v));
  return {
    piv,
    ax,
    u,
    R: len(sub(a, piv)),
    ang,
    at: (k) => add(piv, qrot(qaxis(ax, ang * k), mul(u, len(sub(a, piv))))),
  };
}

export function deployer(o = {}) {
  const D = L.deployer;
  if (!D) return null;
  const R = D.rails,
    seat = D.seat,
    axis = norm(D.axis || [0, 1, 0]),
    Q = D.quat || qfromto([0, 1, 0], axis);
  const [x, , z] = seat,
    base = new Geo(),
    top = R.y + 0.2;
  box(base, 'metalDark', [x, top, z - 0.1], [0.75, 0.08, 0.5]);
  const under = mad(seat, axis, -0.12);
  base.tube('metalDark', [[x, top, under[2] - 0.05], [x, top + 0.15, under[2] - 0.05], under], 0.13, 16);
  for (const s of [1, -1]) base.tube('metal', [[x + s * 0.5, top, z - 0.45], add(under, [s * 0.2, 0, 0])], 0.03, 8);
  base.lathe(
    'metal',
    seat,
    axis,
    [
      [-0.16, 0.14],
      [-0.08, 0.3],
      [-0.02, 0.32],
      [0, 0.3],
      [0, 0.21],
      [-0.04, 0.2],
      [-0.04, 0],
    ],
    32,
  );
  const LV = leverRig();
  box(
    base,
    'metalDark',
    [LV.piv[0], (top + LV.piv[1]) / 2, LV.piv[2]],
    [0.04, Math.max(0.03, (LV.piv[1] - top) / 2), 0.06],
  );
  const clampG = new Geo();
  box(clampG, 'handle', [0, 0.05, 0], [0.02, 0.06, 0.04]);
  box(clampG, 'handle', [-0.03, 0.1, 0], [0.04, 0.015, 0.04]);
  const lever = new Geo(),
    tip = mul(LV.u, LV.R);
  lever.tube('metal', [[0, 0, 0], tip], 0.013, 8);
  lever.tube('accent', [mad(tip, LV.ax, -0.07), mad(tip, LV.ax, 0.07)], 0.018, 10, { cap: true });
  const cm = clampG.mesh();
  const movers = [
    { id: 'base', model: base.mesh(), at: () => m4([0, 0, 0], QI) },
    { id: 'lever', model: lever.mesh(), at: (s) => m4(LV.piv, qaxis(LV.ax, LV.ang * clamp(+s.lever || 0))) },
  ];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + 0.78;
    movers.push({
      id: 'c' + k,
      model: cm,
      at: (s) =>
        m4(
          add(seat, qrot(Q, [Math.cos(a) * 0.27, -0.04, Math.sin(a) * 0.27])),
          qmul(Q, qmul(qaxis([0, 1, 0], -a), qaxis([0, 0, 1], lerp(-0.7, 0.05, clamp(+s.clamp || 0))))),
        ),
    });
  }
  return { space: 'local', movers };
}

export function liner(o = {}) {
  if (!L.berth) return null;
  const g = new Geo(),
    [sx, sy, sz] = L.sat.size.map((v) => v / 2 + 0.01),
    cav = L.berth.cavity || [sx + 0.2, sy + 0.2, sz + 0.2],
    info = [];
  const pads = [
    [[1, 0, 0], [0, 0, 1], [0, 1, 0], sx + 0.06, sz, sy],
    [[-1, 0, 0], [0, 0, -1], [0, 1, 0], sx + 0.06, sz, sy],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1], sy + 0.06, sx, sz],
    [[0, -1, 0], [-1, 0, 0], [0, 0, 1], sy + 0.06, sx, sz],
  ];
  const n = o.lod ? 6 : 14;
  for (const [N, U, V, d, hu, hv] of pads) {
    g.grid(
      n,
      n,
      (i, j, u, v) => {
        const a = u * 2 - 1,
          b = v * 2 - 1,
          bulge = Math.pow(Math.max(0, (1 - a ** 4) * (1 - b ** 4)), 0.5);
        const p = add(add(mul(N, d + 0.08 - 0.1 * bulge), mul(U, a * hu)), mul(V, b * hv)).map((c, k) =>
          clamp(c, -cav[k] + 0.01, cav[k] - 0.01),
        );
        info.push([N, bulge, a, b]);
        return { p, u: a * hu, v: b * hv, ao: 0.6 + 0.4 * bulge };
      },
      'liner',
      { wrap: false, flip: dot(cross(U, V), N) > 0 },
    );
  }
  const m = g.mesh(),
    R = m.positions.slice();
  return {
    ...m,
    space: 'local',
    pose(st, out) {
      const k = clamp(+st.liner || 0);
      for (let i = 0; i < info.length; i++) {
        const [N, b] = info[i],
          d = 0.05 * k * b;
        out[i * 3] = R[i * 3] + N[0] * d;
        out[i * 3 + 1] = R[i * 3 + 1] + N[1] * d;
        out[i * 3 + 2] = R[i * 3 + 2] + N[2] * d;
      }
    },
  };
}

function curve(c, n, P) {
  const pts = spline(c, n - 1);
  for (let i = 0; i < n; i++) P.set(pts[i], i * 3);
}
export function lines(o = {}) {
  const out = [],
    maxL = L.umbilical?.len || 4.2;
  for (const w of ['a', 'b']) {
    const sock = o.fixtures?.umbilical?.[w] || L.umbilical?.[w];
    if (!sock) continue;
    const n = o.lod ? 16 : 40;
    out.push({
      tube: { count: n, radius: 0.016, mat: 'line' },
      path(st, P) {
        const S = st[w];
        if (!S) return false;
        const p0 = S.point('thighR', [-0.27, 0.86, 0.044]),
          d0 = norm(sub(S.point('thighR', [-1.215, 0.86, 0.28]), S.at('umbilical')));
        const dist = len(sub(sock, p0)),
          d1 = norm([-sock[0], 0.2, -sock[2]]);
        const spare = Math.max(0, maxL - dist),
          bow = Math.min(0.9, Math.sqrt(spare * Math.max(dist, 0.5)) * 0.45);
        const ax = norm(sub(sock, p0));
        let side = perp(add(d0, [0.1, -0.4, 0.1]), ax);
        side = len(side) < 1e-3 ? norm(cross(ax, [0, 1, 0.1])) : norm(side);
        const side2 = cross(ax, side);
        curve(
          [
            p0,
            mad(p0, d0, 0.2),
            mad(mad(mix(p0, sock, 0.3), side, bow), side2, bow * 0.3),
            mad(mad(mix(p0, sock, 0.65), side, bow * 0.7), side2, -bow * 0.4),
            mad(sock, d1, 0.25),
            sock,
          ],
          n,
          P,
        );
      },
    });
  }
  if (L.sat?.tether) {
    const n = o.lod ? 8 : 16;
    out.push({
      tube: { count: n, radius: 0.006, mat: 'tether', length: 1.2 },
      path(st, P) {
        if (!st.a || !st.sat) return false;
        const p0 = st.a.at('tether'),
          p1 = add(st.sat.pos, qrot(st.sat.quat || QI, L.sat.tether)),
          d = len(sub(p1, p0));
        const held = (st.contacts || []).some((c) => c && String(c.who).toLowerCase() === 'a' && c.on === 'sat');
        const own = st.sat.tether;
        if (own !== undefined ? ![].concat(own || []).includes('a') && own !== true : !held) return false;
        if (d > 2) return false;
        const f = norm(sub(st.a.point('pelvis', [0, 1, 1.16]), p0)),
          dn = norm(sub(st.a.point('pelvis', [0, 0, 0.16]), p0));
        curve([p0, mad(p0, f, 0.12), mad(mix(p0, p1, 0.5), dn, Math.max(0.05, 0.5 - d * 0.3)), p1], n, P);
      },
    });
  }
  return out;
}
