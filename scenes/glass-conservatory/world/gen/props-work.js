import { X, add, sub, scale, madd, cross, norm, mix3, anyPerp, makeRng } from './kit.js';
import { noise, fbm, clamp, mix, ss } from '../layout.js';
import {
  Obj,
  TAU,
  cmix,
  ck,
  sc3,
  seat,
  settle,
  lathe,
  ball,
  rod,
  dome,
  surf,
  sheet,
  spline,
  line,
  tube,
  rope,
  timber,
  blk,
  strap,
  clod,
  plate,
  fillet,
  ringPts,
} from './props-geo.js';
import {
  C,
  mk,
  woodCol,
  potShape,
  pot,
  potStack,
  trowel,
  fork,
  dibber,
  secateurs,
  label,
  rota,
  can,
  mug,
  sack,
} from './props-tools.js';
export const flat = (y) => () => y;
export function group(o = new Obj()) {
  const subs = [];
  const put = (name, obj, xf) => {
    subs.push({ name, obj, xf });
    o.add(obj, xf);
    return xf;
  };
  return {
    o,
    subs,
    put,
    on: (name, obj, x, y, z, ry = 0, sc = 1) => put(name, obj, seat(obj, X.trs([x, y, z], ry, sc), flat(y))),
    lie: (name, obj, x, y, z, ry = 0, opt = {}, h = flat(y)) =>
      put(name, obj, settle(obj, X.trs([x, y, z], ry, 1, opt.rx || 0, opt.rz || 0), h, { ax: 0.35, az: 0.6, ...opt })),
  };
}
const nail = (m, p, d, r = 0.004) => dome(m, p, d, r, r * 0.35, 5);
export function heap(o, rng, rx, rz, h, { n = 14, wet = 0.15, shape } = {}) {
  const sd = rng() * 30,
    sm = o.s('soil', C.soil, [0, 0.02, wet, rng()], 1, 0);
  const H = (x, z) => {
    const a = Math.atan2(z, x),
      k = 1 + 0.25 * (noise(Math.cos(a) + sd, Math.sin(a) * 1.2, 4) - 0.5),
      d = Math.hypot(x / rx, z / rz) / k;
    return d >= 1 ? 0 : h * Math.pow(1 - d * d, 1.0) * (0.8 + 0.4 * noise(x * 18 + sd, z * 18, 2));
  };
  const N = Math.round(clamp(rx * 110, 10, 20));
  surf(
    sm,
    N,
    8,
    (u, v) => {
      const a = u * TAU,
        k = (1 - v) * 1.13,
        x = Math.cos(a) * rx * k * 1.02,
        z = Math.sin(a) * rz * k * 1.02;
      return [x, Math.max(-0.001, H(x, z) - 0.004), z, x, z];
    },
    { wrap: true, up: [0, 1, 0], col: (u, v, p, c) => sc3(c, C.soil, 1 + 0.5 * noise(p[0] * 30 + sd, p[2] * 30)) },
  );
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()) * 1.25,
      x = Math.cos(a) * rx * d,
      z = Math.sin(a) * rz * d,
      r = rng.range(0.004, 0.011) * (1.3 - d * 0.5);
    clod(sm, [x, Math.max(0, H(x, z) - 0.003) + r * 0.15, z], r, i + sd, 0.65, 5);
  }
  return H;
}
export function crumbs(o, rng, x, y, z, rx, rz, n, skip) {
  const sm = o.s('soil', C.soil, [0, 0, 0.1, 0.4], 1, 0);
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU,
      d = Math.sqrt(rng()),
      px = x + Math.cos(a) * rx * d,
      pz = z + Math.sin(a) * rz * d,
      r = 0.003 + 0.007 * rng() ** 3;
    if (skip && skip(px, pz)) continue;
    sm.col = ck(C.soil, rng.range(1, 1.6));
    clod(sm, [px, y + r * 0.1, pz], r, i, 0.6, 5);
  }
}
export function tray(rng, { W = 0.38, D = 0.26, H = 0.07, fill = 'bare', q = 0.6, aged } = {}) {
  return mk((o) => {
    const t = 0.011,
      m = () => o.s('wood', C.wood, [0.05, 0.12, fill === 'empty' ? 0 : 0.25, rng()], 1, 0.4),
      wc = woodCol(rng, aged ? [0.08, 0.045, 0.024] : [0.115, 0.08, 0.052], { grey: aged ? 0 : 0.3 });
    m();
    const T = (a, b, w, h, up) => timber(o.get('wood'), a, b, w, h, { col: wc, bev: 0.002, n: 1, eb: 0, up });
    for (const s of [-1, 1]) {
      T([-W / 2, H / 2, s * (D / 2 - t / 2)], [W / 2, H / 2, s * (D / 2 - t / 2)], t, H);
      timber(o.get('wood'), [s * (W / 2 - t / 2), H / 2, -D / 2 + t], [s * (W / 2 - t / 2), H / 2, D / 2 - t], t, H, {
        col: wc,
        bev: 0.002,
        n: 1,
        eb: 0,
        cap: false,
      });
      for (const e of q > 0.5 ? [-1, 1] : []) {
        const cx = s * (W / 2 - t),
          cz = e * (D / 2 - t);
        plate(
          o.R(cx, H / 2, cz, 0, -Math.PI / 2).get('wood'),
          [
            [0, 0],
            [-s * 0.025, 0],
            [0, e * 0.025],
          ],
          H - 0.004,
          0,
        );
      }
    }
    const m2 = o.get('wood');
    for (let i = 0; i < 3; i++) {
      const z = -D / 2 + t + ((i + 0.5) * (D - 2 * t)) / 3;
      if (fill === 'bare' || fill === 'seed') {
        if (i === 1)
          timber(m2, [-W / 2 + t, 0.005, 0], [W / 2 - t, 0.005, 0], D - 2 * t, 0.008, { bev: 0, n: 1, eb: 0 });
      } else
        timber(m2, [-W / 2 + t, 0.005, z], [W / 2 - t, 0.005, z], (D - 2 * t) / 3 - 0.005, 0.008, {
          col: wc,
          bev: 0,
          n: 1,
          eb: 0,
        });
    }
    if (q > 0.5) {
      const im = o.s('iron', C.black, [0.7, 0, 0, 0.3]);
      for (const s of [-1, 1])
        for (const y of [0.02, 0.05]) nail(im, [s * (W / 2 - 0.007), y, D / 2], [0, 0, 1], 0.003);
    }
    const iw = W / 2 - t,
      id = D / 2 - t,
      sd = rng() * 20,
      sh = (x, z) => H - 0.018 + 0.008 * (noise(x * 25 + sd, z * 25, 4) - 0.5);
    if (fill === 'seed' || fill === 'bare') {
      surf(
        o.s('soil', C.soil, [0, 0.03, 0.4, rng()], 1, 0),
        q > 0.5 ? 14 : 6,
        q > 0.5 ? 10 : 4,
        (u, v) => {
          const x = mix(-iw, iw, u),
            z = mix(-id, id, v);
          return [x, sh(x, z), z, x, z];
        },
        {
          up: [0, 1, 0],
          col: (u, v, p, c) => {
            sc3(c, C.soil, 1.1 + 0.4 * noise(p[0] * 20, p[2] * 20));
            c[3] = u === 0 || v === 0 || u === 1 || v === 1 ? 0.7 : 1;
          },
        },
      );
      label(o.R(iw - 0.04, H - 0.03, id - 0.03, rng.range(-0.4, 0.4), -0.15, 0.05), rng, {
        kind: 'tally',
        h: 0.1,
        bury: 0.02,
      });
    }
  });
}
export function crate(rng, { W = 0.5, D = 0.34, H = 0.26, bev = 0.003, aged } = {}) {
  return mk((o) => {
    const m = o.s('wood', C.wood, [0.05, 0.15, 0.1, rng()]),
      post = 0.03,
      t = 0.012;
    const T = (a, b, w, h, up) =>
      timber(m, a, b, w, h, {
        col: woodCol(rng, aged ? [0.08, 0.045, 0.024] : [0.12, 0.085, 0.055], aged ? { grey: 0 } : {}),
        bev,
        n: bev ? 2 : 1,
        eb: 0,
        up,
      });
    for (const s of [-1, 1]) {
      for (const e of [-1, 1])
        T(
          [s * (W / 2 - post / 2), 0, e * (D / 2 - post / 2 - t)],
          [s * (W / 2 - post / 2), H, e * (D / 2 - post / 2 - t)],
          post,
          post,
        );
      for (let i = 0; i < 3; i++) {
        const y = 0.02 + ((i + 0.5) * (H - 0.02)) / 3,
          hh = (H - 0.02) / 3 - 0.018;
        T([-W / 2, y, s * (D / 2 - t / 2)], [W / 2, y, s * (D / 2 - t / 2)], t, hh);
        T([s * (W / 2 - post - t / 2), y, -D / 2 + t], [s * (W / 2 - post - t / 2), y, D / 2 - t], t, hh);
      }
    }
    for (let i = 0; i < 3; i++) {
      const z = ((i - 1) * (D - 2 * t)) / 3;
      T([-W / 2 + post, t / 2 + 0.005, z], [W / 2 - post, t / 2 + 0.005, z], (D - 2 * t) / 3 - 0.01, t);
    }
    return { floor: 0.017 };
  });
}
export function twine(rng, tail = 0.18) {
  return mk((o) => {
    const R = 0.036,
      m = o.s('rope', C.twine, [0.05, 0, 0, rng()], 1, 0.1),
      cy = R * 0.9;
    ball(m, [0, cy, 0], R * 0.95, 12, 0.95, {
      col: (r, y, a, i, c) => {
        sc3(c, C.twine, 0.7);
        c[8] = 0.6;
      },
    });
    for (let b = 0; b < 5; b++) {
      const yy = 0.9 - (b % 5) * 0.4,
        rr = Math.sqrt(1 - yy * yy),
        ax = [rr * Math.cos(b * 2.4), yy, rr * Math.sin(b * 2.4)],
        e1 = anyPerp(ax),
        e2 = cross(ax, e1),
        pts = [],
        r0 = R * (0.97 + b * 0.008);
      for (let i = 0; i <= 33; i++) {
        const a = (i / 11) * TAU,
          off = (i / 33 - 0.5) * 0.45;
        pts.push(
          add(madd(madd(scale(ax, Math.sin(off) * r0), e1, Math.cos(a) * r0), e2, Math.sin(a) * r0), [0, cy, 0]),
        );
      }
      tube(m, pts, 0.0045, 3, { col: (t, d, p, c, i) => sc3(c, C.twine, 0.85 + 0.3 * noise(i * 0.5, b)) });
    }
    if (tail)
      tube(
        m,
        spline(
          [
            [0.03, 0.04, 0],
            [0.045, 0.02, 0.01],
            [0.06, 0.002, 0.02],
            [0.11, 0.002, 0.04],
            [0.14, 0.002, 0.0],
            [0.04 + tail, 0.002, -0.03],
          ],
          0.012,
        ),
        0.002,
        3,
        { cap: true },
      );
    o.edit((d, q) => {
      if (d[q + 1] < 0) d[q + 1] = 0;
    });
  });
}
export function coil(rng, { R = 0.12, n = 6, r = 0.006 } = {}) {
  return mk((o) => {
    const m = o.s('rope', C.twine, [0.05, 0, 0, rng()], 1, 0.1),
      side = rng.range(-0.2, 0.2);
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1),
        len_ = R * rng.range(1.7, 2.5),
        wd = R * rng.range(0.12, 0.42),
        ox = (side + rng.range(-0.35, 0.35)) * R,
        z = k * 0.035,
        ph = rng() * 6;
      m.col = ck(C.twine, rng.range(0.75, 1.1));
      tube(
        m,
        Array.from({ length: 17 }, (_, j) => {
          const a = (j / 16) * TAU,
            t = (1 - Math.cos(a)) / 2;
          return [
            ox * t + Math.sin(a) * wd * (0.25 + 0.9 * t) + 0.008 * Math.sin(a * 3 + ph),
            -t * len_,
            0.012 + z * (0.3 + t) + 0.01 * Math.cos(a * 2 + ph) * t,
          ];
        }),
        r,
        3,
        { closed: true },
      );
    }
    m.col = ck(C.twine, 0.85);
    tube(
      m,
      spline(
        [
          [0.01, -R * 0.5, 0.03],
          [0.03, -R * 1.5, 0.04],
          [0.02, -R * 2.9, 0.025],
        ],
        0.06,
      ),
      r * 0.8,
      3,
      { cap: true },
    );
  });
}
export function basket(rng, { R = 0.2, H = 0.19, hang = 1.0, socket = true, wet = 0.5, slot } = {}) {
  return mk((o) => {
    const sd = rng() * 20,
      moss = [0.065, 0.064, 0.03];
    const rad = (t) => R * Math.sqrt(Math.max(0.04, 1 - (1 - t) ** 2 * 0.93)),
      yAt = (t) => H * t;
    const sm = o.s('soil', moss, [0, 0.7, wet, rng()], 1, 0),
      pr = [[0, 0.004]];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      pr.push([rad(t) * (0.97 + 0.04 * (i % 2)), yAt(t)]);
    }
    pr.push([R * 0.97, H + 0.025], [R * 0.8, H + 0.04], [R * 0.45, H + 0.05], [0, H + 0.052]);
    lathe(sm, pr, 22, {
      crease: -1,
      renorm: true,
      bump: (a, r, y, i) => (noise(Math.cos(a) * 3 + sd, Math.sin(a) * 3 + y * 22, 3) - 0.45) * 0.06,
      dy: (a, r, y, i) =>
        i > 8 && r > 0 ? 0.05 * (noise(Math.cos(a) * r * 30 + sd, Math.sin(a) * r * 30, 5) - 0.5) : 0,
      col: (r, y, a, i, c) => {
        const n = noise(Math.cos(a) * 5 + sd, Math.sin(a) * 5 + y * 40, 8);
        sc3(c, cmix(C.soil, moss, n), 0.7 + 0.9 * n);
        c[3] = 0.6 + (0.4 * y) / H;
        c[5] = 0.4 + 0.6 * n;
      },
    });
    const im = o.s('iron', [0.06, 0.05, 0.042], [0.45, 0.1, 0.2, rng()], 1, 0.4),
      NR = 10,
      wob = (a) => 1 + 0.02 * Math.sin(a * 2 + sd) + 0.012 * Math.sin(a * 3 + sd * 2);
    const P = (a, t, e = 0.008) => {
      const r = (rad(t) + e) * wob(a);
      return [Math.cos(a) * r, yAt(t), -Math.sin(a) * r];
    };
    for (let i = 0; i < NR; i++) {
      const a = ((i + rng.range(-0.12, 0.12)) / NR) * TAU;
      tube(im, [P(a, 0, 0), P(a, 0.2, 0.012), P(a, 0.45, 0.012), P(a, 0.72, 0.012), P(a, 1.02, 0.012)], 0.007, 3, {
        flat: 0.4,
        hint: [Math.sin(a), 0, Math.cos(a)],
      });
    }
    for (const [t, r] of [
      [1.02, 0.009],
      [0.5, 0.006],
      [0.08, 0.006],
    ])
      tube(
        im,
        Array.from({ length: 23 }, (_, i) => P((i / 22) * TAU, t, 0.012)),
        r,
        4,
        { closed: true },
      );
    const apex = H + 0.5,
      cm = o.s('rope', ck(C.twine, 0.7), [0.05, 0.2, 0.3, rng()], 1, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.3,
        p = P(a, 1.02, 0.012),
        q = [p[0] * 0.05, apex, p[2] * 0.05];
      tube(cm, [p, mix3(p, q, 0.5), q], 0.0065, 4, { col: (t, d, pp, c) => sc3(c, C.twine, 0.55 + 0.3 * t) });
      ball(cm, [p[0], p[1] + 0.012, p[2]], 0.016, 6, 1.2);
    }
    tube(im, ringPts([0, apex + 0.025, 0], [0, 0, 1], 0.028, 10), 0.006, 4, { closed: true });
    for (let i = 0; i < 18; i++) {
      const t = rng.range(0.25, 1.0),
        a = rng() * TAU;
      sm.col = ck(cmix(C.soil, [0.08, 0.08, 0.035], rng()), 1.1);
      const p = P(a, t, 0.005);
      clod(sm, p, rng.range(0.018, 0.035), i + sd, 0.9, 6);
    }
    rod(im, [0, apex + 0.05, 0], [0, Math.max(hang, apex + 0.2), 0], 0.004, 4, { open: true });
    if (socket) {
      o.socket([0, H + 0.04, 0], R * 0.85);
      if (slot !== undefined) o.info.sockets[0].slot = slot;
    }
    o.leak([0, 0, 0], 0.15, wet, 'drip');
    return { bake: { flat: false, k: 0.7 } };
  });
}
export function rootball(rng, S) {
  return mk((o) => {
    const H = S.H * 0.78,
      sd = rng() * 20,
      r = (y) => S.inner(y + S.th * 1.4) - 0.006 + 0.003 * Math.sin(y * 60);
    const sm = o.s('soil', [0.065, 0.05, 0.036], [0, 0, 0.5, rng()], 1, 0),
      bump = (a, q, y) => 0.006 * (noise(Math.cos(a) * 3 + sd, y * 50 + Math.sin(a) * 3, 5) - 0.5);
    const pr = [
      [0, 0.002],
      [r(0) * 0.8, 0],
    ];
    for (let i = 1; i <= 7; i++) pr.push([r((H * i) / 7), (H * i) / 7]);
    pr.push([r(H) * 0.6, H + 0.01], [0, H + 0.012]);
    lathe(sm, pr, 20, {
      bump,
      crease: -1,
      renorm: true,
      col: (q, y, a, i, c) =>
        sc3(
          c,
          cmix(
            [0.06, 0.045, 0.033],
            [0.16, 0.12, 0.08],
            ss(0.5, 0.8, noise(Math.cos(a) * 4 + sd, y * 60 + Math.sin(a) * 4, 2)),
          ),
        ),
    });
    const rm = o.s('matte', [0.17, 0.14, 0.1], [0, 0, 0.4, 0.5], 1, 0);
    for (let i = 0; i < 16; i++) {
      let a = rng() * TAU,
        y = H * rng.range(0.3, 0.95);
      const sp = rng.range(-0.5, 0.5),
        pts = [];
      for (let k = 0; k < 7; k++) {
        const q = r(y) + bump(a, 0, y) + 0.0005;
        pts.push([Math.cos(a) * q, y, -Math.sin(a) * q]);
        a += sp * 0.4 + rng.range(-0.1, 0.1);
        y = Math.max(0.004, y - H * 0.11);
      }
      tube(rm, pts, (t) => 0.0016 * (1 - t * 0.5), 3);
    }
  });
}
export function bench(rng, { W = 1.38, D = 0.66, top = 0.9, dressed = true } = {}) {
  const G = group(),
    o = G.o,
    HW = W / 2,
    HD = D / 2,
    leg = 0.075,
    lx = HW - 0.07,
    lz = HD - 0.065,
    tt = 0.032,
    un = top - tt,
    shelfY = 0.2,
    high = 1.714;
  const DEAL = [
      [0.075, 0.04, 0.02],
      [0.055, 0.03, 0.016],
      [0.095, 0.052, 0.026],
      [0.066, 0.033, 0.017],
      [0.082, 0.049, 0.028],
    ],
    MUD = [0.034, 0.022, 0.014];
  const wood = (moss = 0.05, wet = 0.08) => o.s('wood', DEAL[0], [0.05, moss, wet, rng()], 1, 0.1);
  let bi = 0;
  const deal = ({ foot = 0.05, dirt, hand } = {}) => {
    const col = ck(DEAL[bi++ % 5], rng.range(0.9, 1.1)),
      sd = rng() * 50;
    return (t, p, n, c) => {
      const a = noise(p[0] * 4 + sd + p[1] * 3, p[2] * 5 + p[1] * 2.5, 1),
        b = noise(p[0] * 13 + p[2] * 7, p[1] * 17 + p[2] * 11 + sd, 2),
        h = hand ? hand(p, n) : 0;
      const d =
        clamp(
          (dirt ? dirt(p, n) : 0.12 + 0.6 * ss(0.45, 0.8, noise(p[0] * 3 + 7 + sd, p[1] * 5 + p[2] * 3, 12))) *
            (0.5 + a),
          0,
          1,
        ) *
          0.8 +
        (foot !== null ? 0.8 * ss(0.35 + a * 0.15, 0.05, p[1]) : 0);
      sc3(c, cmix(col, MUD, Math.min(0.85, d)), (0.7 + 0.5 * a) * (0.9 + 0.2 * b) + 0.2 * h);
      c[4] = 0.03 + 0.1 * b + 0.08 * Math.max(0, c[7]) + 0.1 * h;
    };
  };
  const T = (a, b, w, t, opt = {}, copt = {}) =>
    timber(wood(copt.moss && copt.moss * 0.5, copt.wet && copt.wet * 0.5), a, b, w, t, {
      col: deal({ ...copt, foot: 'foot' in copt ? null : 0 }),
      bev: 0.007,
      worn: 0.005,
      ...opt,
      n: opt.n ? Math.ceil(opt.n * 0.7) : 4,
    });
  const im = () => o.s('iron', [0.06, 0.052, 0.047], [0.55, 0.05, 0, 0.3]);
  const peg = (p, d) =>
    rod(
      o.s('wood', [0.05, 0.035, 0.024], [0.2, 0, 0, 0.6]),
      p,
      add(p, d),
      [
        [0.0075, -0.001],
        [0.0075, 0.002],
        [0, 0.0028],
      ],
      6,
      { crease: 0.5 },
    );
  for (const s of [-1, 1]) {
    T(
      [s * lx, 0, lz],
      [s * lx, un, lz],
      leg,
      leg,
      { n: 6, soft: 2, bev: 0.01 },
      { moss: 0.15, hand: (p) => 0.5 * ss(0.6, 0.8, p[1]) },
    );
    T(
      [s * lx, 0, -lz],
      [s * lx, high, -lz],
      leg,
      leg,
      { n: 12, soft: 2, bev: 0.012, taper: (u) => [mix(1, 0.8, ss(0.45, 0.5, u)), mix(1, 0.8, ss(0.45, 0.5, u))] },
      { moss: 0.15 },
    );
  }
  const ix = lx - leg / 2,
    iz = lz - leg / 2;
  for (const s of [-1, 1]) {
    T([-ix, un - 0.06, s * (lz + 0.012)], [ix, un - 0.06, s * (lz + 0.012)], 0.028, 0.12, {
      n: 8,
      cap: false,
      eb: 0,
      sw: 0,
      sv: 1,
    });
    T([s * (lx + 0.012), un - 0.06, -iz], [s * (lx + 0.012), un - 0.06, iz], 0.028, 0.12, { n: 3, cap: false, eb: 0 });
    T(
      [-ix, shelfY - 0.055, s * (lz + 0.01)],
      [ix, shelfY - 0.055, s * (lz + 0.01)],
      0.035,
      0.065,
      { n: 6, cap: false, eb: 0 },
      { moss: 0.2 },
    );
    T([s * (lx + 0.01), shelfY - 0.11, -iz], [s * (lx + 0.01), shelfY - 0.11, iz], 0.04, 0.07, {
      n: 3,
      cap: false,
      eb: 0,
    });
    for (const y of [shelfY - 0.11, un - 0.06]) {
      const m = wood();
      blk(m, [s * lx, y, lz + leg / 2 + 0.006], [0.03, 0.055, 0.016], 0.003, { capK: 0.8, col: deal() });
      blk(
        o.s('wood', [0.14, 0.09, 0.052], [0.2, 0, 0, 0.2]),
        [s * lx, y, lz + leg / 2 + 0.012],
        [0.006, 0.06, 0.006],
        0,
      );
    }
    for (const y of [un - 0.06, shelfY - 0.055])
      for (const d of [-0.018, 0.018]) for (const e of [-1, 1]) peg([s * (lx + leg / 2), y + d, e * lz], [s, 0, 0]);
    T([s * (ix - 0.0), un - 0.33, lz + 0.008], [s * (ix - 0.21), un - 0.12, lz + 0.008], 0.03, 0.045, {
      n: 2,
      cap: false,
      eb: 0,
    });
    T([s * (lx + 0.01), un - 0.33, -iz], [s * (lx + 0.01), un - 0.12, -iz + 0.21], 0.03, 0.045, {
      n: 2,
      cap: false,
      eb: 0,
    });
    T([s * (lx + 0.01), un - 0.33, iz], [s * (lx + 0.01), un - 0.12, iz - 0.21], 0.03, 0.045, {
      n: 2,
      cap: false,
      eb: 0,
    });
  }
  {
    const dx = 0.18,
      dw = 0.34,
      out = 0.09,
      zf = lz + 0.026 + out,
      y = un - 0.062;
    blk(o.s('matte', [0.015, 0.012, 0.01], [0, 0, 0, 0], 0.5, 0), [dx, y, lz + 0.0265], [dw + 0.004, 0.086, 0.002], 0);
    T(
      [dx - dw / 2, y, zf],
      [dx + dw / 2, y, zf],
      0.022,
      0.084,
      { n: 3, bev: 0.005 },
      { foot: undefined, hand: (p) => ss(0.1, 0, Math.abs(p[0] - dx)) },
    );
    for (const s of [-1, 1])
      T(
        [dx + s * (dw / 2 - 0.012), y - 0.003, lz + 0.02],
        [dx + s * (dw / 2 - 0.012), y - 0.003, zf - 0.011],
        0.013,
        0.07,
        { n: 1, bev: 0.002, cap: false },
        { foot: undefined },
      );
    T(
      [dx - dw / 2 + 0.018, y - 0.033, (zf + lz + 0.026) / 2 - 0.005],
      [dx + dw / 2 - 0.018, y - 0.033, (zf + lz + 0.026) / 2 - 0.005],
      out - 0.012,
      0.01,
      { n: 1, bev: 0 },
      { foot: undefined },
    );
    o.s('wood', [0.1, 0.05, 0.022], [0.25, 0, 0, 0.5], 1, 0.1);
    rod(
      o.get('wood'),
      [dx, y, zf + 0.01],
      [dx, y, 9],
      [
        [0.014, 0],
        [0.009, 0.008],
        [0.009, 0.014],
        [0.018, 0.022],
        [0.017, 0.03],
        [0.008, 0.034],
        [0, 0.034],
      ],
      12,
    );
    for (let i = 0; i < 2; i++) {
      const l = mk((q) => label(q, rng, { kind: 'tally', h: 0.11, bury: 0 }));
      G.put(
        'dt',
        l,
        seat(
          l,
          X.chain(
            X.translate(dx - 0.13 + i * 0.07, 0, zf - 0.035 - (i % 2) * 0.025),
            X.rotX(-Math.PI / 2),
            X.rotZ(-Math.PI / 2 + (i - 2) * 0.05),
          ),
          flat(y - 0.028 + i * 0.004),
        ),
      );
    }
  }
  const nb = 5,
    bw = D / nb,
    work = [-0.08, 0.02];
  for (let i = 0; i < nb; i++) {
    const z = -HD + bw * (i + 0.5),
      front = i === nb - 1;
    T(
      [-HW, top - tt / 2, z],
      [HW - (front ? 0 : rng.range(0, 0.006)), top - tt / 2, z],
      bw - 0.004,
      tt,
      { n: 14, sw: 2, bev: front ? 0.01 : 0.005 },
      {
        foot: undefined,
        dirt: (p, n) =>
          n[1] > 0.5
            ? Math.max(
                ss(0.6, 0.1, Math.hypot(p[0] - work[0], (p[2] - work[1]) * 1.6)),
                0.6 * ss(-0.1, -0.3, p[2]),
                0.15,
              ) + 0.1
            : 0.25,
        hand: (p, n) => (front && n[2] > 0.3 ? 0.6 * ss(0.6, 0.2, Math.abs(p[0])) : 0),
      },
    );
    for (const x of [-lx, 0, lx]) nail(im(), [x * 0.95, top - 0.0005, z + (i % 2 ? 0.03 : -0.03)], [0, 1, 0], 0.005);
  }
  T([0, un - 0.03, -lz], [0, un - 0.03, lz], 0.04, 0.06, { n: 1, cap: false });
  {
    const k = 10,
      span = 2 * ix - 0.006,
      pitch = span / k;
    for (let i = 0; i < k; i++) {
      const x = -span / 2 + pitch * (i + 0.5);
      T(
        [x, shelfY - 0.011, -HD + 0.02],
        [x, shelfY - 0.011, HD - 0.02 - rng.range(0, 0.01)],
        pitch - 0.016,
        0.022,
        { n: 1, bev: 0.004 },
        { foot: undefined, moss: 0.2, dirt: () => 0.3 },
      );
    }
  }
  const zb = -lz + leg * 0.4;
  for (let i = 0; i < 3; i++)
    T(
      [-HW + 0.005, top + 0.05 + i * 0.102, zb + 0.012],
      [HW - 0.005, top + 0.05 + i * 0.102, zb + 0.012],
      0.022,
      0.1,
      { n: 12, sv: 2, bev: 0.006 },
      {
        foot: undefined,
        wet: 0.25,
        moss: i ? 0.1 : 0.35,
        dirt: (p, n) => 0.2 + 0.8 * ss(top + 0.2, top, p[1]) * ss(0.8, 0, Math.abs(p[0] + 0.15)) + 0.15,
      },
    );
  const zf0 = zb + 0.023;
  for (const s of [-1, 1]) {
    wood();
    const f = o.R(s * (HW - 0.016), top, 0, -Math.PI / 2);
    plate(
      f.get('wood'),
      fillet(
        [
          [zf0, 0, 0],
          [0.24, 0, 0],
          [0.24, 0.05],
          [0.12, 0.075, 0.05],
          [-0.02, 0.2, 0.08],
          [-0.08, 0.24],
          [zf0, 0.25, 0],
        ],
        0.015,
        3,
      ),
      0.024,
      0.005,
      { swap: true, col: (x, y, z, c) => sc3(c, cmix(DEAL[2], MUD, 0.7 * ss(0.1, 0, y)), 1 + 0.1 * Math.max(0, c[7])) },
    );
    for (const [x, y] of [
      [zf0 + 0.03, 0.05],
      [zf0 + 0.03, 0.2],
    ])
      dome(im(), [s * (HW - 0.004), top + y, x], [s, 0, 0], 0.008, 0.004, 6);
  }
  const rack = 1.74,
    rd = 0.2,
    rz0 = zb - leg * 0.8;
  for (let i = 0; i < 3; i++)
    T(
      [-HW + 0.02, rack - 0.013, rz0 + rd / 6 + (i * rd) / 3],
      [HW - 0.02, rack - 0.013, rz0 + rd / 6 + (i * rd) / 3],
      rd / 3 - 0.006,
      0.026,
      { n: 8 },
      { foot: undefined },
    );
  for (const s of [-1, 1])
    wood() &&
      plate(
        o.R(s * lx, rack - 0.026, zb - 0.002, -Math.PI / 2).get('wood'),
        fillet(
          [
            [0, -0.2, 0],
            [0.03, -0.2],
            [0.06, -0.1, 0.04],
            [0.12, -0.035],
            [0.14, 0, 0],
            [0, 0, 0],
          ],
          0.01,
          2,
        ),
        0.03,
        0.004,
        { col: (x, y, z, c) => sc3(c, DEAL[3], 1 + 0.1 * c[7]) },
      );
  T(
    [-lx + 0.03, rack - 0.056, -lz],
    [lx - 0.03, rack - 0.056, -lz],
    0.05,
    0.06,
    { n: 6, cap: false },
    { foot: undefined },
  );
  const railY = 1.6;
  for (const s of [-1, 1])
    T(
      [s * (HW - 0.06), rack - 0.04, rz0],
      [s * (HW - 0.06), rack - 0.04, rz0 + rd],
      0.05,
      0.028,
      { n: 1 },
      { foot: undefined },
    );
  T(
    [-lx + 0.03, railY, -lz + 0.015],
    [lx - 0.03, railY, -lz + 0.015],
    0.03,
    0.09,
    { n: 8, cap: false, eb: 0 },
    { foot: undefined },
  );
  const rz = -lz + 0.03;
  const hook = (x, y = railY) => {
    o.s('wood', [0.11, 0.058, 0.026], [0.2, 0, 0, 0.4], 1, 0.1);
    rod(
      o.get('wood'),
      [x, y, rz - 0.005],
      [x, y + 0.35, rz + 1],
      [
        [0.008, 0],
        [0.007, 0.05],
        [0.011, 0.062],
        [0.01, 0.07],
        [0, 0.075],
      ],
      8,
    );
    return [x, y + 0.02, rz + 0.03];
  };
  o.info.top = top;
  o.info.back = rz0;
  if (!dressed) return o;
  const on = (n, obj, x, z, ry, y = top) => G.on(n, obj, x, y, z, ry);
  const hx = -0.17,
    hz = -0.03,
    ho = new Obj(),
    HH = heap(ho, rng, 0.26, 0.16, 0.14, { n: 22 });
  G.put('heap', ho, X.translate(hx, top, hz));
  const hH = (x, z) => top + Math.max(0, HH(x - hx, z - hz) - 0.006);
  G.put(
    'trowel',
    trowel(rng),
    X.chain(X.translate(hx + 0.06, top + 0.15, hz + 0.06), X.rotY(2.3), X.rotZ(-0.85), X.rotX(0.3)),
  );
  const big = potShape(0.1, 0.18),
    small = potShape(0.072, 0.13);
  on(
    'newpot',
    mk((q) => pot(q, big, rng, { q: 1, soil: 0.45, age: 0.6, chips: 1, chipA: 4.6, seg: 28 })),
    0.2,
    -0.07,
  );
  on('rootball', rootball(rng, small), 0.12, 0.13, 0.7);
  const old = mk((q) => pot(q, small, rng, { q: 1, age: 1, chips: 1, seg: 26 }));
  G.lie('oldpot', old, -0.04, top, 0.22, 0.15, { rz: Math.PI / 2, ax: 0.5, az: 0, com: [0, 0.07, 0] });
  crumbs(
    o,
    rng,
    0.05,
    top,
    0.12,
    0.4,
    0.17,
    36,
    (x, z) =>
      hH(x, z) > top + 0.002 ||
      Math.hypot(x - 0.2, z + 0.07) < 0.08 ||
      Math.hypot(x - 0.12, z - 0.13) < 0.07 ||
      Math.hypot(x + 0.1, z - 0.22) < 0.08,
  );
  on(
    'stack',
    mk((q) => potStack(q, potShape(0.075, 0.14), 3, rng, { seg: 20 })),
    -0.56,
    -0.1,
  );
  on(
    'done',
    mk((q) =>
      pot(q, potShape(0.09, 0.165, { kind: 'roll' }), rng, {
        q: 0.8,
        soil: 0.85,
        age: 1,
        wired: true,
        chips: 1,
        wet: 0.5,
        crackA: 4.5,
      }),
    ),
    0.53,
    -0.09,
    0.2,
  );
  on(
    'p2',
    mk((q) => {
      const S = potShape(0.058, 0.11);
      pot(q, S, rng, { q: 0.8, soil: 0.85, wet: 0.4 });
      label(q.R(0.02, 0.085, 0.03, 0.3, -0.1), rng, { kind: 'tally', h: 0.09, bury: 0.02 });
    }),
    0.37,
    -0.13,
  );
  on('mug', mug(rng), -0.54, 0.1, 2.4);
  on('twine', twine(rng, 0), 0.35, 0.04);
  G.lie('sec', secateurs(rng), 0.27, top, 0.245, 0.25, { az: 0.2 });
  G.lie('dibber', dibber(rng), -0.37, top, 0.22, 0.3, { az: 0.1 });
  on(
    'r1',
    mk((q) => potStack(q, potShape(0.065, 0.12), 3, rng, { seg: 16 })),
    -0.54,
    rz0 + 0.1,
    0,
    rack,
  );
  on('r2', tray(rng, { W: 0.34, D: 0.18, H: 0.06, fill: 'empty', q: 0.4, aged: 1 }), -0.24, rz0 + 0.1, 0.03, rack);
  on(
    'r3',
    tray(rng, { W: 0.34, D: 0.18, H: 0.06, fill: 'empty', q: 0.4, aged: 1 }),
    -0.25,
    rz0 + 0.1,
    -0.04,
    rack + 0.06,
  );
  [
    [0.04, 0.055, 'long'],
    [0.33, 0.075, 'bell'],
    [0.51, 0.07, 'collar'],
  ].forEach(([x, r, kind], i) =>
    on(
      'r',
      mk((q) => pot(q, potShape(r, r * (kind === 'long' ? 2.3 : 1.7), { kind }), rng, { q: 0.4, chips: 1 })),
      x,
      rz0 + 0.1,
      i,
      rack,
    ),
  );
  const hangTool = (obj, x, pivot, rot = {}) => {
    const p = hook(x);
    const R0 = X.chain(X.rotZ(rot.rz ?? -Math.PI / 2), X.rotX(rot.rx ?? 0));
    const b = obj.bounds(R0),
      pv = X.apply(R0, pivot);
    const at = [p[0] - pv[0], p[1] - 0.045 - pv[1], rz + 0.004 - b.mn[2]];
    G.put('hung', obj, X.mul(X.translate(...at), R0));
    const e = add(at, pv),
      m = o.s('rope', ck(C.twine, 0.8), [0.1, 0, 0, 0.3]);
    tube(
      m,
      spline(
        [
          e,
          [x - 0.01, p[1] - 0.02, p[2]],
          [x, p[1] + 0.002, p[2]],
          [x + 0.013, p[1] - 0.022, p[2]],
          add(e, [0, 0, 0.002]),
        ],
        0.012,
      ),
      0.0025,
      3,
    );
  };
  hangTool(fork(rng), -0.5, [-0.165, 0, 0], { rz: -1.62, rx: 0.7 });
  hangTool(trowel(rng, { narrow: true }), -0.4, [-0.165, 0.026, 0], { rz: -1.45, rx: 0.9 });
  hangTool(coil(rng, { R: 0.1 }), 0.46, [0, -0.01, 0.012], { rz: 0 });
  hook(0.36);
  {
    const sx = -0.06,
      sy = 1.39,
      SW = 0.44,
      SH = 0.29;
    for (const d of [-0.12, 0.12])
      T(
        [sx + d, top + 0.2, zb + 0.012],
        [sx + d, railY - 0.04, zb + 0.012],
        0.04,
        0.02,
        { up: [0, 0, 1], n: 1, bev: 0.003 },
        { foot: undefined },
      );
    G.put(
      'slate',
      mk((q) => rota(q, rng, { W: SW, H: SH })),
      X.trs([sx, sy, zb + 0.022], 0, 1, 0, 0.012),
    );
  }
  on(
    'lowstack',
    mk((q) => potStack(q, potShape(0.13, 0.23), 3, rng, { age: 1, seg: 18 })),
    0.4,
    -0.02,
    0,
    shelfY,
  );
  const cr = crate(rng, { W: 0.42, D: 0.32, H: 0.24, aged: 1 });
  for (let i = 0; i < 2; i++)
    potStack(cr.T(-0.085 + i * 0.17, 0.017, 0), potShape(0.075, 0.13), 3 - i, rng, { seg: 12 });
  on('crate', cr, -0.3, 0, 0.06, shelfY);
  G.o.subs = G.subs;
  return G.o;
}
const CACHE = new Map();
export function shared(key, fn) {
  if (!CACHE.has(key)) CACHE.set(key, fn());
  return CACHE.get(key);
}
const store = (R, sd, invert) =>
  shared(`st${R}${sd}${invert}`, () =>
    mk((q) => {
      const S = potShape(R, R * 1.8),
        r = makeRng(sd);
      pot(invert ? q.R(0, S.H, 0, 0, Math.PI) : q, S, r, {
        q: 0.2,
        seg: 12,
        under: true,
        covered: !!invert,
        age: 1,
        damp: 0,
        wet: 0.3,
        chips: 1,
      });
    }),
  );
const PL = [0.11, 0.082, 0.06];
const FORM = {
  collar: ['collar', 1.85],
  long: ['long', 2.3],
  pan: ['collar', 1.25],
  roll: ['roll', 1.7],
  bell: ['bell', 1.9],
};
export function stockPot(rng, r, form = 'collar', { fat = 1, fine = 0, lime, stand = 0, slot } = {}) {
  return mk((o) => {
    const [kind, hk] = FORM[form],
      R = (r / 0.77) * fat * (form === 'pan' ? 1.08 : 1),
      S = potShape(R, R * hk, { kind });
    let y = 0;
    if (stand) {
      const s = S.rb * 2 + 0.03,
        m = o.s('wood', PL, [0.1, 0.2, 0.15, rng()], 0.9, 0.1);
      blk(m, [0, stand / 2, 0], [s * 1.15, stand, s], 0.004, { col: woodCol(rng, ck(PL, 0.9), { foot: 0 }) });
      y = stand;
    }
    lime = lime ?? (rng() < 0.25 ? rng.range(0.35, 0.6) : rng.range(0, 0.3));
    pot(o.R(0, y, 0, rng() * TAU), S, rng, {
      q: 0.6,
      seg: fine || R > 0.15 ? 36 : 28,
      rows: Math.round(clamp((R * hk) / 0.025, 5, 14)),
      soil: 0.88,
      wet: rng.range(0.2, 0.6),
      chips: rng() < 0.4 ? 1 : 0,
      lime,
      sockR: r,
    });
    if (slot !== undefined) o.info.sockets[0].slot = slot;
  });
}
const want = (o, sp) => {
  for (const s of o.info.sockets || []) s.want = sp;
  return o;
};
export function staging(rng, { L = 5.5, D = 0.8 } = {}) {
  const G = group(),
    o = G.o,
    hx = L / 2,
    hz = D / 2,
    zs = D / 0.8,
    ux = (u) => mix(-hx, hx, u),
    P = [];
  const old = (x) => -L / 2 + ((x - 0.5) / 4.6) * (L - 0.2) + 0.1;
  const wc = (k) => woodCol(rng, ck(PL, k), { foot: 0 });
  const steps = [
    [0, 0.36, 0.2],
    [0.72, 0.92, 0.16],
  ].map(([a, b, h]) => [ux(a) + 0.02, ux(b), h]);
  const sw = 0.38 * zs,
    sf = -hz + 0.02 + sw;
  for (const [a, b, h] of steps) {
    const z = sf - sw / 2,
      m = o.s('wood', PL, [0.1, 0.15, 0.15, rng()], 0.95, 0.1);
    timber(m, [a, h - 0.016, z], [b, h - 0.016, z], sw, 0.032, { n: 6, col: wc(1), bev: 0.004 });
    for (let i = 0; i < 3; i++)
      blk(
        o.s('wood', ck(PL, 0.7), [0.1, 0.2, 0.1, rng()], 0.75, 0),
        [mix(a + 0.1, b - 0.1, i / 2), (h - 0.032) / 2, z],
        [0.08, h - 0.032, sw - 0.04],
        0,
      );
  }
  const lift = (x, z, r) => {
    for (const [a, b, h] of steps) {
      const e = r * 0.8;
      if (x > a - e && x < b + e && z - e < sf) return x >= a + e && x <= b - e && z + e <= sf + 0.015 ? h : -1;
    }
    return 0;
  };
  const fits = (x, z, r) =>
    Math.abs(x) < hx - r &&
    z > -hz + r &&
    z < hz - r * 0.95 &&
    lift(x, z, r) >= 0 &&
    P.every((q) => Math.hypot(q.x - x, q.z - z) > (q.r + r) * 1.02 + 0.008);
  const seatAt = (obj, x0, z0, r, ry = rng() * TAU) => {
    for (let i = 0; i < 700; i++) {
      const d = i * 0.0015,
        a = i * 2.4,
        x = x0 + Math.cos(a) * d * 1.6,
        z = z0 + Math.sin(a) * d;
      if (fits(x, z, r)) {
        P.push({ x, z, r });
        o.add(obj, X.trs([x, lift(x, z, r), z], ry));
        return;
      }
    }
  };
  const foot = (r, form, opt = {}) => (r / 0.77) * (opt.fat || 1) * (form === 'pan' ? 1.08 : 1);
  const put = ([u, z, sp, r, form = 'collar', opt]) =>
    seatAt(want(stockPot(rng, r, form, opt), sp), ux(u), z * zs, foot(r, form, opt));
  const cx = old(3.62),
    cz = -D * 0.26;
  G.on('can', can(rng), cx, 0, cz, 0.1);
  P.push({ x: cx + 0.02, z: cz, r: 0.2 }, { x: cx + 0.2, z: cz - 0.02, r: 0.1 });
  [
    [0.075, -0.2, 'fern', 0.15, 'roll', { slot: 8 }],
    [0.19, -0.2, 'clivia', 0.12, 'bell', { stand: 0.1 }],
    [0.24, -0.19, 'clivia', 0.106, 'long'],
    [0.205, 0.17, 'clivia', 0.098, 'collar'],
    [0.135, -0.21, 'nest', 0.1, 'long', { fat: 1.1 }],
    [0.3, -0.19, 'calathea', 0.1, 'bell', { fat: 1.2 }],
    [0.14, 0.18, 'nest', 0.088, 'pan'],
    [0.265, 0.19, 'calathea', 0.094, 'roll'],
    [0.075, 0.2, 'fern', 0.092, 'pan'],
    [0.025, 0.14, 'calathea', 0.074, 'long'],
    [0.385, 0.1, 'impatiens', 0.07, 'collar'],
    [0.52, -0.18, 'fern', 0.134, 'roll', { slot: 14 }],
    [0.46, -0.22, 'maiden', 0.1, 'long', { stand: 0.12 }],
    [0.5, 0.2, 'impatiens', 0.064, 'collar'],
    [0.775, -0.19, 'fern', 0.142, 'roll', { slot: 19 }],
    [0.86, -0.19, 'nest', 0.1, 'bell', { fat: 1.15, fine: 1, stand: 0.1 }],
    [0.95, -0.15, 'calathea', 0.1, 'long', { fat: 1.15, stand: 0.14 }],
    [0.72, 0.02, 'maiden', 0.1, 'long', { fat: 1.1 }],
    [0.78, 0.2, 'calathea', 0.096, 'collar', { fat: 1.1, fine: 1 }],
    [0.845, 0.2, 'nest', 0.1, 'pan', { fine: 1 }],
    [0.91, 0.18, 'fern', 0.096, 'roll', { fat: 1.1 }],
    [0.965, 0.24, 'maiden', 0.068, 'collar'],
  ].forEach(put);
  const bare = (u, z, R) =>
    seatAt(
      mk((q) => pot(q, potShape(R, R * 1.8), rng, { q: 0.6, seg: 20, rows: 5, soil: 0.88, wet: 0.7, chips: 1 })),
      ux(u),
      z * zs,
      R,
    );
  const stack = (u, z, R, n) =>
    seatAt(
      mk((q) => potStack(q, potShape(R, R * 1.8), n, rng, { seg: 22, age: 0.9 })),
      ux(u),
      z * zs,
      R,
    );
  bare(0.18, 0.3, 0.07);
  stack(0.6, -0.2, 0.1, 4);
  stack(0.62, 0.1, 0.075, 3);
  bare(0.88, 0.3, 0.065);
  o.info.bake = { k: 0.8 };
  return o;
}
export function underStage(rng, { L = 5.5 } = {}) {
  const G = group(),
    bay = (L - 0.4) / 4,
    at = (b, u) => -L / 2 + 0.2 + (b + u) * bay;
  const cr = (key, W, H) => shared(key, () => crate(rng, { W, D: 0.34, H, bev: 0 }));
  for (const [x, z, R, sd] of [
    [0, -0.02, 0.11, 2],
    [0.21, -0.08, 0.085, 1],
    [0.13, 0.12, 0.06, 3],
  ])
    G.on('u', store(R, sd, 1), at(2, 0.55) + x, 0, z, sd * 2.1);
  G.on('u', store(0.09, 1, 1), at(3, 0.72), 0, 0.03, 1);
  G.on('u', cr('c1', 0.52, 0.3), at(3, 0.3), 0, 0.03, 0.06);
  G.on('u', cr('c2', 0.44, 0.26), at(1, 0.35), 0, 0.0, -0.1);
  G.put('u', cr('c2', 0.44, 0.26), X.trs([at(1, 0.74), 0.26, 0.05], 0.12, 1, Math.PI));
  G.on(
    'u',
    mk((q) => potStack(q, potShape(0.1, 0.18), 3, rng, { seg: 12, damp: 1 })),
    at(0, 0.45),
    0,
    0.02,
    0,
  );
  G.on('u', sack(rng, { R: 0.15, H: 0.34 }), at(0, 0.75), 0, 0.02, 0.4);
  G.o.info.bake = { k: 1 };
  G.o.subs = G.subs;
  return G.o;
}
export function urn(rng, { R = 0.32, r = 0.16, lime = 0.6, slot } = {}) {
  return mk((o) => {
    const H = R * 1.72,
      rows = 26,
      base = ck(C.clay, rng.range(0.85, 1)),
      sd = rng() * 50,
      ph = rng() * TAU,
      soil = H * 0.9,
      lipY = H * 0.9;
    const f = (u) => R * (0.6 + 0.4 * Math.pow(Math.sin(Math.min(1, u / 0.92) * 1.75), 0.85)),
      rt = f(1),
      rr = 0.075 * R,
      rin = rt - rr * 0.8;
    const prof = [[f(0) - 0.01, 0]];
    for (let i = 0; i <= rows; i++) prof.push([f(i / rows), i ? (lipY * i) / rows : 0.012]);
    prof.push(
      [rt + rr * 0.3, lipY + 0.004],
      [rt + rr, lipY + rr * 0.7],
      [rt + rr * 1.1, H - rr * 0.7],
      [rt + rr * 0.6, H],
      [rt - rr * 0.5, H],
    );
    const inI = prof.length;
    prof.push([rin, H - 0.015], [rin * 0.98, soil - 0.02]);
    const tide = 0.15 + 0.6 * lime;
    lathe(o.s('clay', base, [0.1, 0.05, 0, rng()], 1, 0.2), prof, 64, {
      crease: 0.55,
      uvr: R,
      bump: (a, q, y) => (q * 0.006 * Math.cos(2 * a + ph) * y) / H,
      col: (q, y, a, i, c) => {
        const u = y / H,
          ca = Math.cos(a),
          sa = Math.sin(a);
        if (i >= inI) {
          sc3(c, cmix(base, C.soil, 0.5));
          c[3] = 0.6;
          c[8] = 0.5;
          return;
        }
        const n1 = fbm(ca * 3 + sd, sa * 3 + u * 3.4, 3, 3),
          n2 = noise(ca * 9 + sd, sa * 9 + u * 11, 7),
          e = tide + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.16;
        const Lk =
          i <= rows + 1
            ? ss(e + 0.12, e - 0.12, u) * lime * mix(0.2, 0.7, ss(0.36, 0.66, n1 + (n2 - 0.5) * 0.4))
            : 0.25 * lime * ss(0.5, 0.7, n2);
        const d = ss(0.3, 0, u + (n1 - 0.5) * 0.3) * 0.6;
        let k = cmix(scale(base, 0.92 + 0.16 * n2), scale([0.32, 0.26, 0.22], 0.85 + 0.2 * n1), Lk);
        k = cmix(cmix(k, [0.075, 0.04, 0.028], d * 0.65), [0.06, 0.07, 0.035], d * ss(0.45, 0.7, n2) * 0.8);
        sc3(c, k);
        c[4] = 0.05 + Lk * 0.3;
        c[5] = d * 0.5;
        c[6] = 0.4 * d;
        c[3] = mix(0.75, 1, ss(0, 0.3, u));
      },
    });
    lathe(
      o.s('soil', C.soil, [0, 0.1, 0.3, rng()], 0.85, 0),
      [
        [rin + 0.01, soil - 0.01],
        [rin * 0.85, soil + 0.004],
        [rin * 0.6, soil + 0.01],
        [rin * 0.3, soil + 0.012],
        [0, soil + 0.015],
      ],
      28,
      { crease: -1, dy: (a, q) => (q ? (noise(Math.cos(a) * q * 20 + sd, Math.sin(a) * q * 20, 4) - 0.5) * 0.025 : 0) },
    );
    o.socket([0, soil, 0], r);
    if (slot !== undefined) o.info.sockets[0].slot = slot;
    return {
      bake: false,
      boxes: [
        [
          [-R, 0, -R],
          [R, H, R],
        ],
      ],
    };
  });
}
export function cluster(rng, { items = [] } = {}) {
  return mk((o) => {
    const boxes = [];
    for (const [x, z, sp, r, form, opt] of items) {
      const p = want(stockPot(rng, r, form, { fine: 1, ...opt }), sp),
        xf = X.trs([x, 0, z], rng() * TAU);
      o.add(p, xf);
      const b = p.bounds(xf);
      boxes.push([b.mn, b.mx]);
    }
    return { bake: false, boxes };
  });
}
