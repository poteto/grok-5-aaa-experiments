import { add, sub, mul, madd, norm, cross, dot, mix, clamp, perp, X, Y, Z, TAU } from './kit.js';
import { touches } from './wear.js';
import { seatBody as x13clipSeat } from './x13clip-out-suit-wrist.js';
import { pgt } from './tools.js';
import { reroute, hoseArgs } from './x13clip-out-suit-b-hose.js';
const DN = [0, -1, 0];

/*                                                                 */
function smallHook(k, p, d, n = Z, s = 1) {
  const S = 0.62 * s,
    P = (pts) => pts.map(([x, y]) => [x * S, y * S, 0]);
  k.on(
    p,
    d,
    () => {
      k.m('frameL');
      k.b.sweep(
        P([
          [0, 0.03],
          [-0.03, 0.065],
          [-0.034, 0.12],
          [-0.015, 0.158],
          [0.015, 0.162],
          [0.038, 0.135],
        ]),
        k.rr(0.016 * S, 0.014 * S, 0.004 * S, 1),
        { up: Z, smooth: k.mid ? 3 : 1, crease: 1.0 },
      );
      k.rod('frameL', [0.012 * S, 0.04 * S, 0], [0.036 * S, 0.135 * S, 0], 0.006 * S, 8);
      k.rod('frameD', [0.02 * S, 0.07 * S, 0], [0.03 * S, 0.11 * S, 0], 0.011 * S, 10);
      k.post('frameL', [0, -0.004, 0], Y, 0.014 * S, 0.045 * S, 10);
    },
    n,
  );
}
/*                                                                                    */
function pack(k, w, h, d) {
  const cov = { amp: 0.0012, bulge: 0.003, fs: 18, step: 0.02 };
  k.soft('cloth', [0, -h * 0.08, 0], [w - 0.006, h * 0.84, d - 0.006], 0.012, cov);
  const lh = h * 0.52,
    ly = h / 2 - lh / 2;
  k.soft('cloth3', [0, ly, 0.002], [w + 0.006, lh, d + 0.006], 0.012, { ...cov, bulge: 0.002 });
  const zf = d / 2 + 0.005;
  k.decal('tag', [0, ly + 0.004, zf + 0.0025], Z, w * 0.56, lh * 0.4);
  const ty = ly - lh / 2;
  k.box('webT', [0, ty - 0.022, zf - 0.002], [0.04, 0.06, 0.005], 0.0015);
  k.box('webT', [0, ty - 0.05, zf + 0.004], [0.04, 0.018, 0.012], 0.003);
  k.decal('boxx', [0, ty - 0.022, zf + 0.0006], Z, 0.03, 0.03, Y, 'decalT');
}
/*                                                                              */
function tether(k, P, o = {}) {
  const r = o.r || 0.0085,
    s = o.s || 0.85,
    hl = 0.1 * s,
    n = P.length;
  const a = P[0],
    b = P[n - 1];
  const d0 = norm(sub(P[1], a)),
    d1 = norm(sub(P[n - 2], b));
  const e0 = madd(a, d0, hl),
    e1 = madd(b, d1, hl);
  smallHook(k, e0, mul(d0, -1), Z, s);
  smallHook(k, e1, mul(d1, -1), Z, s);
  const Q = [e0, ...P.slice(1, -1), e1];
  k.tube(...hoseArgs(k, P, Q, d0, d1, r));
  k.rod('frameL', madd(e0, d0, -0.004), madd(e0, d0, 0.02), r + 0.002, 10);
  k.rod('frameL', madd(e1, d1, -0.004), madd(e1, d1, 0.02), r + 0.002, 10);
}
/*                                                                                  */
function stowedTool(k, p, d, up, o) {
  const z = norm(d),
    y = perp(z, up),
    x = cross(y, z);
  const keep = { ...k.attach };
  k.basis(p, x, y, z, () =>
    k.b.with(() => {
      k.b.scale(TS, TS, TS);
      pgt(k, { ext: 0.03, lamp: false, number: o.number, stowed: true });
    }),
  );
  k.attach = keep;
}
const TS = 0.82;

export const FRAMES = {
  open: { zb: 0.29, hw: 0.16, wrap: 0.0, yb: 0.185 },
  half: { zb: 0.26, hw: 0.15, wrap: 0.02, yb: 0.185 },
  flat: { zb: 0.222, hw: 0.14, wrap: 0.045, yb: 0.19 },
};
const zAt = (F, x) => F.zb - F.wrap * (x / F.hw) * (x / F.hw);

const belly = (x, y) => {
  const rx = 0.21,
    rz = y > 0.13 ? 0.175 : 0.165;
  return rz * Math.sqrt(Math.max(0.05, 1 - (Math.abs(x) / (rx + 0.02)) ** 2.2)) + 0.008;
};
const clampX = (F) => F.hw * 0.68;
/*                                        */
export function frameShape(name) {
  const F = FRAMES[name],
    out = [];
  for (let i = 0; i < 4; i++) {
    const a = mix(-F.hw, F.hw, i / 4),
      b = mix(-F.hw, F.hw, (i + 1) / 4);
    out.push([[a, F.yb, zAt(F, a)], [b, F.yb, zAt(F, b)], 0.025]);
  }
  out.push([[0, F.yb + 0.03, F.zb], [0, F.yb - 0.06, F.zb], 0.025]);
  return out;
}
function frame(k, F, name) {
  const { zb, hw, yb } = F,
    flat = name === 'flat';
  k.box('frameL', [0, yb + 0.03, 0.172], [0.09, 0.07, 0.04], 0.006);
  k.bar('frameL', [0, yb + 0.03, 0.18], [0, yb + 0.02, zb], 0.036, 0.026, X);
  for (const s of [-1, 1]) {
    const x = s * 0.11,
      z0 = belly(x, yb + 0.02) - 0.01;
    k.box('frameL', [x, yb + 0.02, z0], [0.04, 0.045, 0.04], 0.006);
    k.bar('frameL', [x, yb + 0.02, z0], [s * 0.1, yb, zAt(F, 0.1)], 0.024, 0.02, Y);
  }
  k.bar('frameD', [0, yb + 0.045, zb], [0, yb - 0.03, zb], 0.04, 0.026, Z);
  const arc = Array.from({ length: 13 }, (_, i) => {
    const x = mix(-hw, hw, i / 12);
    return [x, yb, zAt(F, x)];
  });
  k.m('frameD');
  k.b.sweep(arc, k.rr(0.024, 0.034, 0.007, 2), { up: Y, crease: 0.6 });
  const ey = yb - 0.04,
    ez = zb + (flat ? 0.004 : 0.01);
  k.on([-0.05, ey, ez], X, () => {
    k.lathe(
      'frameL',
      [
        [0, 0],
        [0.016, 0],
        [0.022, 0.006],
        [0.022, 0.075],
        [0.018, 0.082],
        [0, 0.082],
      ],
      24,
      { crease: 0.6 },
    );
    k.cyl('frameD', 0.0235, 0.03, 0.046, 24, 0.001);
    k.cyl('knurl', 0.017, 0.082, 0.104, 18, 0.003);
  });
  k.loop('frameL', [0, ey - 0.018, ez + 0.004], X, DN, 0.04, 0.03, 0.005);
  k.point('tether', [0, yb - 0.086, zb + 0.004], DN, Z);
  for (const s of [-1, 1]) {
    const x = s * clampX(F),
      z = zAt(F, x);
    k.box('frameL', [x, yb, z + 0.002], [0.046, 0.05, 0.036], 0.006);
    k.post('frameD', [x, yb, z + 0.018], Z, 0.015, flat ? 0.01 : 0.016, 16, 0.003);
    k.loop('frameL', [x, yb - 0.024, z + 0.004], X, DN, 0.03, 0.026, 0.0045);
    const e = [s * hw, yb, zAt(F, hw)];
    k.post('frameL', add(e, [0, -0.026, 0]), Y, 0.018, 0.052, 16, 0.003);
    k.point(s > 0 ? 'armL' : 'armR', e, norm([s, 0, 1]), Y);
  }
  [-0.13, -0.07, 0.07, 0.13].forEach((x0, i) => {
    const x = (x0 * hw) / 0.16;
    k.point('bay' + (i + 1), [x, yb - 0.042, zAt(F, x) + 0.008], DN, Z);
  });
  k.point('mount', [0, yb + 0.03, 0.178], [0, 0, -1], Y);
}
/* 
                                                                                     
                                                                                                     
 */
export function items(name, o = {}) {
  const F = FRAMES[name],
    { zb, hw, yb } = F,
    flat = name === 'flat';
  const end = (s) => [s * hw, yb, zAt(F, hw)];
  const ring = (s) => [s * 0.18, 0.105, 0.165];
  const lug = (s) => [s * clampX(F), yb - 0.045, zAt(F, clampX(F)) + 0.006];
  const foot = [0, yb - 0.082, zb + 0.01];
  const out = [];
  const add_ = (id, list) => out.push({ id, list: list.filter(Boolean) });
  const sides = (o.side || 1) > 0 ? [1, -1] : [-1, 1];
  if (o.carry === 'tool' && !o.held && !flat) {
    const tool = (s, tip, p, d, up) => {
      const z = norm(d),
        y = perp(z, up),
        W = (a, b) => madd(madd(p, y, a * TS), z, b * TS);
      return {
        side: s,
        shape: [
          [W(0.125, -0.08), W(0.125, 0.24), 0.036],
          [W(-0.1, 0.01), W(0.1, 0), 0.03],
        ],
        draw: (k) => {
          k.bar('frameD', end(s), tip, 0.024, 0.02, Y);
          k.post('knurl', add(tip, [0, -0.018, 0]), Y, 0.016, 0.036, 12);
          const c = W(0.125, 0.03);
          k.bar('frameL', tip, c, 0.02, 0.018, Z);
          k.on(c, z, () => k.cyl('frameD', 0.036, -0.012, 0.012, 16));
          stowedTool(k, p, z, y, o);
        },
      };
    };
    const s = -1,
      t = add(end(s), [s * 0.06, -0.01, 0.02]),
      t2 = add(end(s), [s * 0.04, -0.01, 0.0]);
    add_('tool', [
      tool(s, t, add(t, [-s * 0.09, -0.1, 0.02]), [-s * 0.05, -1, 0.12], [-s, 0, 0.35]),
      tool(s, t, add(t, [-s * 0.02, -0.12, 0.1]), [0, -1, 0.25], [-s * 0.3, 0.2, 1]),
      tool(s, t2, add(t2, [-s * 0.1, -0.1, 0.03]), [-s * 0.3, -1, 0.2], [-s, 0.3, 0.3]),
      tool(s, t2, add(t2, [-s * 0.12, -0.12, 0.04]), [-s * 0.1, -1, 0.4], [-s, 0.1, 0.2]),
    ]);
  }
  if (o.carry !== 'none') {
    const held = (s, c, w, h, d, yaw = 0, tilt = 0) => {
      const a = ((yaw * Math.PI) / 180) * s,
        x = [Math.cos(a), 0, -Math.sin(a)],
        z0 = [Math.sin(a), 0, Math.cos(a)];
      const b = (tilt * Math.PI) / 180,
        z = norm(add(mul(z0, Math.cos(b)), mul(Y, Math.sin(b)))),
        y = cross(z, x);
      const r = Math.min(d, h) / 2,
        span = w / 2 - r,
        rows = h > d * 1.3 ? [-1, 1] : [0];
      const shape = rows.map((j) => {
        const m = madd(c, y, j * (h / 2 - r));
        return [madd(m, x, -span), madd(m, x, span), r];
      });
      const from = Math.abs(c[0]) > hw ? end(s) : [clamp(c[0], -hw, hw), yb, zAt(F, clamp(c[0], -hw, hw))];
      const to = madd(c, z, -d / 2 + 0.005);
      return {
        side: s,
        shape,
        draw: (k) => {
          if (!k.x13) k.bar('frameL', from, to, 0.03, 0.022, Math.abs(norm(sub(to, from))[1]) > 0.8 ? Z : Y);
          k.basis(c, x, y, z, () => {
            if (k.x13) return k.x13.pack(w, h, d);
            k.box('frameL', [0, 0, -d / 2 - 0.002], [w * 0.5, h * 0.5, 0.012], 0.003);
            pack(k, w, h, d);
          });
        },
      };
    };
    const C = [];
    for (const s of sides) {
      if (!flat) {
        C.push(held(s, [s * 0.14, yb - 0.05, zb + 0.05], 0.17, 0.13, 0.07, 12, 10));
        C.push(held(s, [s * 0.12, yb - 0.1, zb + 0.03], 0.16, 0.12, 0.065, 6, 6));
        C.push(held(s, [s * (hw + 0.07), yb - 0.04, zb + 0.0], 0.15, 0.12, 0.065, 30, 6));
        C.push(held(s, [s * 0.1, yb - 0.09, zb + 0.035], 0.13, 0.1, 0.055, 4, 4));
        C.push(held(s, [s * 0.1, yb - 0.08, zb + 0.01], 0.12, 0.09, 0.045, 4, 0));
      } else {
        C.push(held(s, [s * 0.1, yb - 0.075, zAt(F, 0.1) + 0.035], 0.14, 0.1, 0.045, 18, 0));
        C.push(held(s, [s * (hw + 0.05), yb - 0.05, zAt(F, hw) + 0.02], 0.12, 0.1, 0.045, 40, 0));
        C.push(held(s, [s * 0.09, yb - 0.07, zAt(F, 0.09) + 0.03], 0.11, 0.085, 0.04, 15, 0));
      }
    }
    add_('pack', C);
  }
  const loop = (P, s) => ({
    soft: true,
    side: s,
    shape: P.slice(1).map((p, i) => [P[i], p, 0.014]),
    draw: (k) => tether(k, reroute(P, o.route, o.plain)),
  });
  const T = [];
  for (const s of sides.map((v) => -v)) {
    const zf = flat ? 0.05 : 0.07,
      zo = (x, dz = 0) => Math.max(belly(x, 0.05) + 0.03, zAt(F, clamp(x, -hw, hw))) + zf + dz;
    const A = lug(s),
      B = ring(-s),
      M = (x, y, dz) => [x, y, zo(x, dz)];
    const E = [s * (hw + 0.01), yb - 0.02, zAt(F, hw) + 0.01];
    T.push(loop([E, M(s * 0.19, yb - 0.13, 0.0), M(s * 0.1, yb - 0.22, 0.03), M(-s * 0.08, yb - 0.21, 0.01), B], s));
    T.push(loop([A, M(s * 0.15, yb - 0.17, 0.01), M(s * 0.04, yb - 0.24, 0.02), M(-s * 0.12, yb - 0.22, 0.01), B], s));
    T.push(loop([A, M(s * 0.14, yb - 0.16, 0.0), M(s * 0.02, yb - 0.2, 0.01), M(-s * 0.11, yb - 0.19, 0.0), B], s));
    T.push(loop([ring(s), M(s * 0.17, -0.02, 0.0), M(s * 0.07, -0.04, 0.01), M(s * 0.0, 0.0, 0.01), foot], s));
    T.push(loop([A, M(s * 0.13, yb - 0.17, 0.0), M(s * 0.04, yb - 0.2, 0.01), foot], s));
    T.push(loop([ring(s), M(s * 0.15, 0.03, -0.01), M(s * 0.05, 0.02, 0.0), foot], s));
    T.push(loop([A, M(s * 0.12, yb - 0.14, -0.01), M(s * 0.04, yb - 0.16, -0.01), foot], s));
    T.push(loop([A, M(s * 0.13, yb - 0.13, -0.04), M(s * 0.05, yb - 0.15, -0.04), foot], s));
    T.push(loop([E, M(s * 0.2, yb - 0.12, -0.04), M(s * 0.2, yb - 0.16, -0.06), ring(s)], s));
    T.push(
      loop([A, M(s * 0.1, yb - 0.13, -0.06), M(s * 0.0, yb - 0.15, -0.06), M(-s * 0.1, yb - 0.13, -0.06), lug(-s)], s),
    );
  }
  add_(
    'tether',
    o.free ? T.filter((c) => c.shape.every((q) => q[0][0] * o.free < 0.08 && q[1][0] * o.free < 0.08)) : T,
  );
  return out;
}

function segDist(p1, q1, p2, q2) {
  const d1 = sub(q1, p1),
    d2 = sub(q2, p2),
    r = sub(p1, p2),
    a = dot(d1, d1),
    e = dot(d2, d2),
    f = dot(d2, r);
  let s = 0,
    t = 0;
  if (a < 1e-9 && e < 1e-9) return Math.hypot(...r);
  if (a < 1e-9) t = clamp(f / e, 0, 1);
  else {
    const c = dot(d1, r);
    if (e < 1e-9) s = clamp(-c / a, 0, 1);
    else {
      const b = dot(d1, d2),
        den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  return Math.hypot(...sub(madd(p1, d1, s), madd(p2, d2, t)));
}
const gap = (A, B) => {
  let g = 1e9;
  for (const a of A) for (const b of B) g = Math.min(g, segDist(a[0], a[1], b[0], b[1]) - a[2] - b[2]);
  return g;
};
/* 
                                                                                                        
                                                            
 */
export function plan(clear, o = {}) {
  const names = o.frames || ['open', 'half', 'flat'],
    max = Math.min(o.max ?? 2, 2);
  let best = null;
  for (const name of names) {
    const fg = clear(frameShape(name));
    if (fg < (o.frameGap ?? -0.02) && name !== names[names.length - 1]) continue;
    const taken = [],
      pick = {};
    let merit = 0;
    const all = items(name, o);
    for (const it of max < 2 ? all.slice().reverse() : all) {
      if ((o.skip || []).includes(it.id)) continue;
      if (taken.length >= max) break;
      if (it.id === 'pack' && pick.tool != null) continue;
      const order = it.list.map((_, i) => i);
      if (it.id === 'tether' && taken.length)
        order.sort((a, b) => (it.list[a].side === taken[0].side) - (it.list[b].side === taken[0].side) || a - b);
      for (const i of order) {
        const c = it.list[i];
        if (taken.some((t) => gap(c.shape, t.shape) < (c.soft || t.soft ? -0.005 : -0.008))) continue;
        if (o.depth && c.shape.some((q) => Math.max(q[0][2], q[1][2]) + q[2] > o.depth)) continue;
        if (clear(c.shape) < (c.soft ? -0.03 : (o.gap ?? -0.005))) continue;
        pick[it.id] = i;
        taken.push(c);
        merit += 1;
        break;
      }
    }
    merit += (name === 'open' ? 0.6 : name === 'half' ? 0.3 : 0) * (taken.length || !max ? 1 : -1);
    if (!best || merit > best.merit) best = { frame: name, pick, merit, gap: fg };
    if (taken.length >= max) break;
  }
  return best;
}
/*                                                                                               */
export function carry(k, o = {}) {
  const P =
    o.plan ||
    plan(() => 1, { frames: [o.folded ? 'flat' : 'open'], held: o.held, side: o.side, carry: o.piece, free: o.free });
  const F = FRAMES[P.frame];
  k.at(o.shift || [0, 0, 0], () => {
    k.zone('mws', (parseInt(o.number, 10) || 0) % 16);
    if (k.x13) {
      k.x13.frame(F, P.frame);
      if (o.loaded !== false && P.pick.pack != null)
        items(P.frame, { held: o.held, number: o.number, side: o.side, carry: o.piece, free: o.free })
          .find((i) => i.id === 'pack')
          ?.list[P.pick.pack]?.draw(k);
      return;
    }
    frame(k, F, P.frame);
    if (o.loaded === false) return;
    for (const it of items(P.frame, {
      held: o.held,
      number: o.number,
      side: o.side,
      carry: o.piece,
      free: o.free,
      route: P.route,
      plain: P.plain,
    }))
      if (P.pick[it.id] != null) it.list[P.pick[it.id]]?.draw(k);
  });
}

touches(
  'mws',
  [
    { at: [0, 0.17, 0.26], half: [0.17, 0.04, 0.06], r: 0.04 },
    { at: [0, 0.08, 0.26], half: [0.25, 0.1, 0.1], r: 0.05, k: 0.7 },
  ],
  { base: 0.3, dir: 0.1 },
);

function band(k, r, w, m = 'web', clasp = [150, 115]) {
  k.lathe(
    m,
    [
      [r - 0.014, -w / 2],
      [r + 0.002, -w / 2],
      [r + 0.004, -w / 2 + 0.003],
      [r + 0.004, w / 2 - 0.003],
      [r + 0.002, w / 2],
      [r - 0.014, w / 2],
    ],
    36,
    { crease: 0.8 },
  );
  k.rot(Y, clasp[0], () => {
    k.box('aluS', [0, 0, r + 0.006], [0.022, w + 0.006, 0.006], 0.002);
  });
  k.rot(Y, clasp[1], () => k.box('webT', [0, 0, r + 0.006], [0.05, w - 0.004, 0.004], 0.001));
}
/*                               */
export function checklist(k, o = {}) {
  const r = o.r || 0.08,
    w = 0.1,
    h = 0.115;
  band(k, r, 0.04, 'web', o.clasp);
  x13clipSeat(k, 'checklist', r, o, () =>
    k.rot(Z, 90, () => {
      k.box('cloth2', [0, 0, 0.004], [w + 0.012, h + 0.01, 0.01], 0.004);
      for (let i = 0; i < 4; i++)
        k.box(i % 2 ? 'page' : 'page2', [0.002 * (i % 2), 0.001 * i, 0.011 + i * 0.004], [w, h - 0.004, 0.0035], 0.001);
      k.decal('check', [0.004, 0, 0.0252], Z, w - 0.016, h - 0.012, Y, 'decalH');
      ['page2', 'webT', 'page2'].forEach((m, i) =>
        k.box(m, [w / 2 + 0.004, 0.035 - i * 0.03, 0.012 + i * 0.004], [0.012, 0.02, 0.003], 0),
      );
      const n = k.mid ? 9 : 4;
      for (let i = 0; i < n; i++)
        k.on([-w / 2 - 0.002, mix(-h / 2 + 0.01, h / 2 - 0.01, i / (n - 1)), 0.014], Y, () =>
          k.torus('steel', 0.012, 0.0018, 0, 12, 5),
        );
      k.point('face', [0, 0, 0.027], Z, Y);
    }),
  );
}
/*                                  */
export function wristMirror(k, o = {}) {
  const r = o.r || 0.078;
  band(k, r, 0.045, 'web', o.clasp);
  x13clipSeat(k, 'wristMirror', r, o, () => {
    k.ext('clothS', k.rr(0.092, 0.074, 0.014), -0.004, 0.01, 0.003);
    k.m('clothS');
    k.b.hoop(k.rr(0.082, 0.064, 0.01), k.rr(0.068, 0.05, 0.006), 0.008, 0.016);
    k.ext('chrome', k.rr(0.07, 0.052, 0.006), 0.009, 0.0135, 0);
    k.box('webT', [0.052, 0, 0.004], [0.016, 0.024, 0.005], 0.001);
    k.point('face', [0, 0, 0.014], Z, Y);
  });
}
