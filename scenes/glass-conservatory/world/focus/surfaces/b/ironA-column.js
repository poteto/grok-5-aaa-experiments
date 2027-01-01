import {
  Cast,
  Prof,
  turn,
  prism,
  flutes,
  bolt,
  rivet,
  block,
  slab,
  leaf,
  rosette,
  facing,
  panelFace,
  X,
  PI,
  TAU,
  mix,
} from './ironA-cast.js';

const around = (n, f, a0 = 0) => {
  for (let k = 0; k < n; k++) f(a0 + (k / n) * TAU, k);
};
const on = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];

function collar(m, y, r, h, out, n) {
  const q = m.q,
    b = h * 0.22,
    P = new Prof(r * 0.97, y - h / 2, q);
  P.to(r + out * 0.3, y - h / 2 + 0.004)
    .out(out * 0.12)
    .up(0.008)
    .torus(b, out * 0.5, 0, 5)
    .out(-out * 0.2)
    .up(h - 2 * b - 0.024)
    .out(out * 0.2)
    .torus(b, out * 0.5, 0, 5)
    .up(0.008)
    .out(-out * 0.12)
    .to(r * 0.95, y + h / 2);
  turn(m, P, n);
  return r + out * 0.22;
}

function coupling(m, y, r, out, n, bolts, o = {}) {
  const q = m.q,
    t = o.t || 0.022,
    hub = o.hub || 0.05,
    R = r + out;
  const P = new Prof(r * 0.97, y - t - hub, q);
  P.cove(hub, out * 0.3, true, 4)
    .to(R - 0.004, y - t)
    .to(R, y - t + 0.004)
    .to(R, y - 0.004)
    .to(R - 0.006, y)
    .to(R, y + 0.004)
    .to(R, y + t - 0.004)
    .to(R - 0.004, y + t)
    .to(r + out * 0.3, y + t)
    .cove(hub, -out * 0.3 - r * 0.04, false, 4);
  turn(m, P, n);
  const br = Math.min(0.014, out * 0.3),
    rb = r + out * 0.66;
  around(
    bolts,
    (a, k) => {
      bolt(m, on(a, rb, y + t), [0, 1, 0], br, k * 0.7);
      if (m.q > 0.8) bolt(m, on(a, rb, y - t), [0, -1, 0], br, k * 1.3);
    },
    0.2,
  );
}

function attic(m, y, r, n, k = 1) {
  const P = new Prof(r * 1.42, y, m.q),
    s = r * k;
  P.torus(s * 0.42, s * 0.16, -s * 0.1)
    .out(-s * 0.05)
    .up(s * 0.06)
    .out(-s * 0.03)
    .scotia(s * 0.36, s * 0.08, -s * 0.1)
    .out(s * 0.04)
    .up(s * 0.05)
    .torus(s * 0.28, s * 0.1, -s * 0.06)
    .out(-s * 0.04)
    .to(r * 1.04, P.y + s * 0.02)
    .cove(s * 0.3, -r * 0.04 - (P.r - r * 1.04), false, 3);
  turn(m, P, n);
  return P.y;
}

function pedestal(m, y, hw, top, n) {
  const q = m.q,
    ch = 0.016;
  m.with({ cause: 1.6 }, () => {
    const f = hw + 0.055;
    prism(
      m,
      [
        [f, y - 0.01, 1],
        [f, y + 0.026, 1],
        [f - 0.006, y + 0.032, 1],
      ],
      4,
      { chamfer: 0.03, top: true },
    );
    around(4, (a, k) => bolt(m, on(a, (hw + 0.027) * 1.414, y + 0.032), [0, 1, 0], 0.016, k), PI / 4);
  });
  const F = new Prof(hw + 0.026, y + 0.03, q)
    .up(0.06)
    .torus(0.036, 0.011, -0.01, 5)
    .out(-0.005)
    .up(0.01)
    .ogee(0.045, -0.011, 6);
  prism(m, F, 4, { chamfer: ch });
  const d0 = F.y,
    d1 = top - 0.11,
    dh = d1 - d0;
  m.with({ cause: 1.2 }, () => {
    around(4, (a) =>
      m.at(facing(a, hw, d0), () => {
        const pn = panelFace(m, hw - ch, dh, { border: 0.026, depth: 0.014 });
        m.at(X.translate(0, pn.y1 - pn.iw - 0.005, -pn.d), () => rosette(m, pn.iw * 0.74, 6));
        const ry0 = pn.y0 + 0.02,
          ry1 = pn.y1 - pn.iw * 2 - 0.02,
          rr = pn.iw * 0.2;
        if (ry1 - ry0 > 0.06)
          for (const k of [-1, 0, 1])
            m.at(X.translate(k * pn.iw * 0.52, 0, -pn.d), () =>
              turn(
                m,
                [
                  [0, ry0, 1],
                  [rr, ry0 + rr, 0],
                  [rr, ry1 - rr, 0],
                  [0, ry1, 1],
                ],
                q > 0.8 ? 6 : 4,
                { a0: 0, span: PI },
              ),
            );
      }),
    );
    around(
      4,
      (a) => {
        const c = Math.cos(a),
          s = Math.sin(a),
          R = (hw - ch / 2) * 1.4142,
          w = ch * 0.7071;
        m.poly(
          [
            [c * R + s * w, d0, s * R - c * w],
            [c * R - s * w, d0, s * R + c * w],
            [c * R - s * w, d1, s * R + c * w],
            [c * R + s * w, d1, s * R - c * w],
          ],
          [c, 0, s],
          0.9,
          0,
        );
      },
      PI / 4,
    );
  });
  const C = new Prof(hw, d1, q)
    .out(0.005)
    .torus(0.022, 0.009, 0, 4)
    .up(0.01)
    .cove(0.036, 0.02, true, 5)
    .out(0.004)
    .up(0.026)
    .to(hw + 0.023, top - 0.01)
    .to(hw + 0.023, top);
  prism(m, C, 4, { chamfer: ch, top: true });
  return top;
}

function capital(m, y, top, r, n, o = {}) {
  const q = m.q,
    H = top - y,
    ab = o.abacus || r * 1.9,
    ah = H * 0.2,
    yb = top - ah;
  const P = new Prof(r * 0.98, y, q);
  P.out(r * 0.08)
    .torus(H * 0.09, r * 0.16, 0, 5)
    .out(-r * 0.06)
    .up(H * 0.02)
    .up(H * 0.14, -r * 0.01);
  const yl = P.y;
  P.cove(yb - yl - H * 0.06, ab * 0.78 - P.r, true, 6)
    .out(ab * 0.06)
    .up(H * 0.06);
  m.with({ occ: 0.35 }, () => turn(m, P, n));
  const nl = o.leaves || 8;
  around(nl, (a) => leaf(m, a, r * 1.02, yl, (yb - yl) * 0.92, ab * 0.82 - r, (TAU * r * 1.5) / nl, { lobes: 3 }));
  if (q > 0.8)
    around(
      nl,
      (a) => leaf(m, a, r * 1.08, yl, (yb - yl) * 0.55, (ab * 0.8 - r) * 0.6, (TAU * r * 1.3) / nl, { nv: 6 }),
      PI / nl,
    );
  const A = new Prof(ab * 0.86, yb, q)
    .ovolo(ah * 0.4, ab * 0.14, false, 4)
    .up(ah * 0.45)
    .to(ab * 0.97, top);
  prism(m, A, 4, { chamfer: 0.012, top: true, bottom: true });
  if (o.bolts !== false) around(4, (a, k) => bolt(m, on(a, ab * 1.2, yb + ah * 0.3), [0, -1, 0], 0.013, k), PI / 4);
}

function impost(m, y, r, n, dirs) {
  const q = m.q;
  const P = new Prof(r * 0.98, y - 0.16, q)
    .out(0.008)
    .torus(0.028, 0.012, 0, 4)
    .out(-0.004)
    .up(0.03)
    .cove(0.06, 0.024, true, 5)
    .out(0.005)
    .up(0.026)
    .up(0.008, -0.008)
    .inTo(r * 0.95, 0.008);
  m.with({ cause: 1.5 }, () => {
    turn(m, P, n);
    for (const a of dirs)
      m.at(facing(a, r * 0.9, y), () => {
        for (const s of [-1, 1])
          m.at(X.mul(X.translate(s * 0.034, 0, 0), X.rotY(PI / 2)), () => {
            slab(
              m,
              [
                [0.01, -0.005],
                [-0.07, -0.005],
                [-0.07, 0.09],
                [-0.06, 0.13],
                [-0.035, 0.155],
                [0.01, 0.17],
              ],
              0.012,
              0.003,
            );
            bolt(m, [-0.045, 0.04, s * 0.006], [0, 0, s], 0.011, s);
            bolt(m, [-0.04, 0.105, s * 0.006], [0, 0, s], 0.011, s * 2);
          });
      });
  });
}

export function galleryColumn(H, spring, dirs, q = 1) {
  const m = new Cast(q),
    n = q > 0.8 ? 32 : 20,
    r = 0.082,
    joints = [];
  m.with({ cause: 1.3 }, () =>
    prism(m, new Prof(0.215, -0.3, q).to(0.215, 0.03).to(0.2, 0.05), 8, { chamfer: 0.01, top: true, a0: 0 }),
  );
  let y = pedestal(m, 0.05, 0.104, 0.72, n);
  joints.push(0.08, 0.7);
  y = attic(m, y, r, n, 0.9);
  const mid = 1.92;
  flutes(m, y - 0.005, mid - 0.06, r, r * 0.985, 12, { depth: 0.15 });
  m.with({ cause: 1.7 }, () => {
    const fr = collar(m, mid, r * 0.985, 0.14, 0.03, n);
    around(10, (a) => rivet(m, on(a, fr - 0.001, mid), on(a, 1, 0), 0.014), PI / 10);
  });
  joints.push(mid);
  flutes(m, mid + 0.06, spring - 0.155, r * 0.975, r * 0.9, 12, { depth: 0.15 });
  impost(m, spring, r * 0.9, n, dirs);
  joints.push(spring - 0.05);
  const yc = H - 0.42;
  turn(
    m,
    [
      [r * 0.92, spring, 1],
      [r * 0.91, mix(spring, yc, 0.5), 0],
      [r * 0.9, yc + 0.005, 1],
    ],
    n,
  );
  capital(m, yc, H, r * 0.88, n, { abacus: 0.145 });
  joints.push(yc + 0.02);
  return { m, joints };
}

export function wingColumn(y0, top, q = 1) {
  const m = new Cast(q),
    n = 32,
    r = 0.088,
    joints = [];
  m.with({ cause: 1.6 }, () => {
    prism(
      m,
      [
        [0.165, y0 - 0.005, 1],
        [0.165, y0 + 0.035, 1],
        [0.158, y0 + 0.042, 1],
      ],
      4,
      { chamfer: 0.02, top: true },
    );
    around(4, (a, k) => bolt(m, on(a, 0.185, y0 + 0.042), [0, 1, 0], 0.016, k), PI / 4);
  });
  const py = Math.max(y0 + 0.55, 1.05);
  const hw = 0.105,
    d0 = y0 + 0.13,
    d1 = py - 0.2;
  prism(
    m,
    new Prof(0.135, y0 + 0.04, q)
      .up(0.03)
      .torus(0.03, 0.01, -0.012, 4)
      .ogee(d0 - y0 - 0.1, hw - 0.123, 5),
    4,
    { chamfer: 0.012 },
  );
  around(4, (a) =>
    m.at(facing(a, hw, d0), () => {
      const pn = panelFace(m, hw - 0.012, d1 - d0, { border: 0.026, depth: 0.014 });
      m.at(X.translate(0, pn.y1 - pn.iw, -pn.d), () => rosette(m, pn.iw * 0.7, 6));
    }),
  );
  around(
    4,
    (a) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        R = (hw - 0.006) * 1.4142,
        w = 0.012 * 0.7071;
      m.poly(
        [
          [c * R + s * w, d0, s * R - c * w],
          [c * R - s * w, d0, s * R + c * w],
          [c * R - s * w, d1, s * R + c * w],
          [c * R + s * w, d1, s * R - c * w],
        ],
        [c, 0, s],
        0.9,
        0,
      );
    },
    PI / 4,
  );
  prism(
    m,
    new Prof(hw, d1, q)
      .out(0.005)
      .torus(0.02, 0.009, 0, 4)
      .cove(0.035, 0.022, true, 4)
      .up(0.025)
      .to(hw + 0.02, d1 + 0.09),
    4,
    { chamfer: 0.012, top: true },
  );
  const y = attic(m, d1 + 0.09, r, n, 0.8);
  joints.push(y0 + 0.04, d1 + 0.05);
  const yc = top - 0.4,
    mid = mix(y, yc, 0.5);
  flutes(m, y - 0.005, mid - 0.06, r, r * 0.98, 14, { depth: 0.16, step: 0.25 });
  m.with({ cause: 1.8 }, () => coupling(m, mid, r * 0.98, 0.036, n, 8, { t: 0.018, hub: 0.045 }));
  joints.push(mid);
  flutes(m, mid + 0.06, yc + 0.005, r * 0.97, r * 0.93, 14, { depth: 0.16, step: 0.25 });
  capital(m, yc, top - 0.03, r * 0.93, n, { abacus: 0.14, bolts: false });
  joints.push(yc + 0.02);
  m.with({ cause: 1.5 }, () => {
    block(m, [0, top, 0], [0.135, 0.03, 0.18], 0.008);
    for (const s of [-1, 1])
      for (const t of [-1, 1]) bolt(m, [s * 0.1, top - 0.03, t * 0.16], [0, -1, 0], 0.012, s + t);
  });
  return { m, joints };
}
