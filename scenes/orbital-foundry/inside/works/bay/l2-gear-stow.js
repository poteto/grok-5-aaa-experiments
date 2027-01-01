import { PI, clamp, Z, T, RX, RY, M } from './geo.js';
import { hi, pick, seg, round, rev, rr, loft, cap, faceUV, slab, sweep, lv3 } from './l2-gear-mesh.js';
import {
  HOOK,
  PIECES,
  qturn,
  grille,
  connector,
  jumper,
  lamp,
  front,
  boxCh,
  hard,
  pull,
  toggle,
  knob,
  guardCover,
  button,
} from './l2-gear-parts.js';
const R = (P, r = 0.002) => (hi() ? round(P, r, 2) : P),
  TOY = RX(-PI / 2);
function shellZ(g, mat, w, h, x, y, r, prof, seed, o = {}) {
  const O = rr(w, h, r, pick(2, 4), x, y),
    F = o.F || faceUV(w, h, x, y);
  loft(g, mat, O, prof, { seed, bev: !0 });
  const a = prof[0],
    b = prof[prof.length - 1];
  return (
    o.back !== !1 && cap(g, mat, O, a[0], a[1], { ...F, seed, down: !0, convex: !0 }),
    o.top !== !1 && cap(g, mat, O, b[0], b[1], { ...F, seed, convex: !0 }),
    O
  );
}
((PIECES.enclosure = (g, ctx) => {
  const bx = ctx.ops.find((o) => o.k === 'box');
  if (!bx || !hard(g, bx.a[0])) return;
  const [mat, w, h, d, x = 0, y = 0, z = 0, ch] = bx.a,
    z1 = z + d / 2,
    z0 = z - d / 2,
    c0 = boxCh(w, h, d, ch, bx.mid);
  if (d < 0.04 || Math.min(w, h) < 0.12) return;
  (ctx.home(), (bx.done = !0));
  const lid = Math.min(0.022, d * 0.3),
    r = Math.max(0.012, c0 * 1.5),
    holes = [];
  for (const o of ctx.ops) {
    if (o.k === 'box' && o.a[0] === 'vent') {
      const [, vw, vh, , vx, vy] = o.a;
      ((o.done = !0), (o.vent = [vw, vh, vx, vy]));
    }
    const v = o.vent || (o.k === 'grille' && o.a[5] !== void 0 && Math.abs(o.a[5] - z1) < 0.003 ? o.a : null);
    v &&
      hi() &&
      ((o.sink = 0.012),
      holes.push([v[2] - v[0] / 2 + 0.004, v[3] - v[1] / 2 + 0.004, v[2] + v[0] / 2 - 0.004, v[3] + v[1] / 2 - 0.004]));
  }
  const F = faceUV(w - 2 * c0, h - 2 * c0, x, y),
    zb = z1 - lid;
  (shellZ(
    g,
    mat,
    w,
    h,
    x,
    y,
    r,
    [
      [0.004, z0],
      [0, z0 + 0.004],
      [0, zb - 0.008],
      [0.003, zb - 0.005, 0.7],
    ],
    bx.seed,
    { F, top: !1 },
  ),
    loft(g, 'rubber', rr(w, h, r, pick(2, 4), x, y), [
      [0.005, zb - 0.006, 0.5],
      [0.005, zb + 0.001, 0.5],
    ]),
    front(g, mat, w, h, x, y, z1, lid, c0, bx.seed, { c: Math.max(c0, 0.004), r, holes }));
  for (const o of ctx.ops) o.vent && grille(g, ...o.vent, z1, 'grey', o.sink || 0, o.seed);
  const fins = ctx.ops.filter(
    (o) =>
      (o.k === 'blk' && o.a[0] === 'machD' && o.a[3] === 0.035) ||
      (o.k === 'box' && o.a[0] === 'machD' && o.a[1] < 0.02),
  );
  if (fins.length) {
    let x0 = 1e9,
      x1 = -1e9,
      fy,
      fh;
    for (const o of fins) {
      const isB = o.k === 'blk',
        fx = o.a[4],
        fw = o.a[1];
      ((fh = o.a[2]), (fy = o.a[5]));
      const fd = isB ? 0.035 : 0.04;
      ((o.done = !0), (x0 = Math.min(x0, fx - fw)), (x1 = Math.max(x1, fx + fw)));
      const n = lv3(2, 3, 4);
      for (let i = 0; i < n; i++) {
        const px = fx + (i - (n - 1) / 2) * ((fw * 1.3) / n);
        sweep(
          g,
          'machD',
          [
            [px, fy - fh / 2, z1],
            [px, fy + fh / 2, z1],
          ],
          [
            [-0.003, 0, 0.5],
            [0.003, 0, 0.5],
            [0.0018, fd],
            [-0.0018, fd],
          ],
          { up: Z, seed: o.seed },
        );
      }
    }
    slab(g, 'machD', x1 - x0 + 0.01, fh + 0.012, 0.005, (x0 + x1) / 2, fy, z1, { r: 0.006, c: 0.002 });
  }
  ctx.rest();
}),
  (PIECES.pump = (g, ctx) => {
    const { cx, cy, tr, L } = ctx.args,
      C = ctx.find('cyl'),
      body = C[0];
    if (!body) return;
    const zc = tr + 0.06,
      n = seg(tr);
    for (const o of C) o.done = !0;
    (ctx.home(),
      g.at(M(T(cx, cy, zc), RY(PI / 2)), () => {
        const e = Math.min(tr * 0.35, L * 0.12),
          P = [
            [0, -L / 2],
            [tr * 0.7, -L / 2],
            [tr * 0.93, -L / 2 + e * 0.35],
            [tr, -L / 2 + e],
          ];
        for (const s of [-1, 1]) {
          const q = s * (L / 2 - e - 0.01);
          P.push([tr, q - 0.004], [tr + 0.002, q], [tr, q + 0.004]);
        }
        (P.push([tr, L / 2 - e], [tr * 0.93, L / 2 - e * 0.35], [tr * 0.7, L / 2], [0, L / 2]),
          rev(g, body.a[0], P, n, { seed: body.seed, crease: 0.9 }));
        for (const s of [-1, 1]) {
          const q = s * L * 0.3;
          rev(
            g,
            'anod',
            R([
              [tr, q - 0.017, 0.7],
              [tr + 0.012, q - 0.015],
              [tr + 0.012, q - 0.004],
              [tr + 0.009, q - 0.002, 0.7],
              [tr + 0.009, q + 0.002, 0.7],
              [tr + 0.012, q + 0.004],
              [tr + 0.012, q + 0.015],
              [tr, q + 0.017, 0.7],
            ]),
            n,
            { seed: C[1]?.seed },
          );
        }
      }),
      ctx.rest());
  }),
  (PIECES.jumper = (g, ctx) => {
    const t = ctx.find('tube')[0];
    if (t) {
      ((t.done = !0), ctx.home(), jumper(g, t.a[0], t.a[1], t.a[2], t.seed));
      for (const p of [t.a[1][0], t.a[1][t.a[1].length - 1]]) connector(g, p[0], p[1], 0.045, 0.018);
    }
    ctx.rest();
  }));
function upgrade(g, ctx) {
  const { w, h } = ctx.args;
  for (const o of ctx.ops) {
    if (o.done || !o.a) continue;
    const a = o.a;
    if (o.k === 'pipe' && a[0] === 'mach' && a[1].length === 4)
      ((o.done = !0), ctx.home(), pull(g, 'mach', a[1][1], a[1][2], a[1][1][2], a[2]));
    else if (o.k === 'tube' && /^cable/.test(a[0])) ((o.done = !0), ctx.home(), jumper(g, a[0], a[1], a[2], o.seed));
    else if (o.k === 'bar') {
      ((o.done = !0), (g.m = o.m), (g.flip = o.flip));
      const [m, L, bw, bh, x, y, z0] = a;
      for (const q of ctx.ops) q.k === 'blk' && q.m === o.m && (q.done = !0);
      pull(g, m, [x - L / 2 + 0.01, y], [x + L / 2 - 0.01, y], z0 + bh / 2, bw / 2.7);
    } else if (o.k === 'blk' && a[0] === 'red')
      ((o.done = !0), ctx.home(), guardCover(g, a[4], a[5], 0, 0.034, 0.046, 0.022, 'red'));
    else if (o.k === 'lathe' && a[2] === 6 && a[1].length === 4 && a[3]?.exact)
      ((o.done = !0), (g.m = o.m), (g.flip = o.flip), g.at(TOY, () => qturn(g, 0, 0, 0, 0.007, a[0], o.seed * 3)));
    else if (o.k === 'cyl' && a[0] === 'plasticD')
      ((o.done = !0),
        (g.m = o.m),
        (g.flip = o.flip),
        g.at(TOY, () => knob(g, 0, 0, a[2], 0.023, 0.024, 'plasticD', o.seed * 3 - 1.5, !1)));
    else if (o.k === 'cyl' && a[0] === 'chrome' && a[1] === 0.0025) o.done = !0;
    else if (o.k === 'cyl' && a[0] === 'mach' && a[1] === 0.006 && ctx.name === 'unit')
      ((o.done = !0),
        (g.m = o.m),
        (g.flip = o.flip),
        g.at(TOY, () =>
          toggle(g, 0, 0, a[2], o.seed < 0.7 ? 1 : -1, clamp(Math.min(w - 0.14, h * 1.6) / 0.3, 0.55, 1.25)),
        ));
    else if (o.k === 'box') {
      const [m, sx, sy, sz, x, y, z] = a;
      (ctx.home(),
        m === 'vent'
          ? ((o.done = !0), grille(g, sx, sy, x, y, 0, 'anod', o.sink || 0, o.seed))
          : /^led/.test(m) && sx === sy
            ? ((o.done = !0), lamp(g, m, x, y, 0, sx * 0.55))
            : sx === 0.015 && sy === 0.012
              ? ((o.done = !0), button(g, m, sx, sy, x, y, 0))
              : m === 'red' && sx === 0.03
                ? ((o.done = !0), guardCover(g, x, y, 0, 0.034, 0.046, 0.022, 'red'))
                : m === 'chrome' &&
                  sx === 0.006 &&
                  ((o.done = !0),
                  toggle(g, x, y, 0.001, o.seed < 0.7 ? 1 : -1, clamp(Math.min(w - 0.14, h * 1.6) / 0.3, 0.55, 1.25))));
    }
  }
  ctx.home();
}
((HOOK.upgrade = upgrade),
  (PIECES.conn = (g, ctx) => {
    if (ctx.find('connector').length) return;
    for (const o of ctx.ops) o.done = !0;
    const { x, y, z, r } = ctx.args;
    connector(g, x, y, z, r);
  }));
export { upgrade };
