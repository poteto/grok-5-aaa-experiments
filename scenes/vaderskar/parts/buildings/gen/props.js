/*boats*/ import { boatBegin, boatHull, boatEnd } from '../boats/record.js';
/*end*/

import {
  MAT,
  VF,
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  chain,
  mul,
  xf,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  hashStr,
  noise2,
  noise3,
  fbm2,
  scale3,
  mix3,
  spline,
} from '../core/geo.js';
import * as K from '../core/kit.js';
import {
  TAU,
  rngFor,
  tint,
  vlerp,
  WOOD,
  ROPE,
  mat,
  face,
  faceAuto,
  beam,
  box,
  log,
  rope,
  sagLine,
  coil,
  torus,
  lathe,
  stone,
  stoneCol,
  cleat,
  ring,
  rubble,
  WX,
  wxSet,
  jettiesOf,
  tiesOf,
} from './jetty-timber.js';
import { fin, fitGround, restFrame, localG, finish, footFn, padStone } from './props-util.js';
import { boatDesign, hullFn, hull, oar } from './props-boat.js';
import * as Y from './props-yard.js';
import { BOAT_LOOKS, BENCH_LOOKS, JETTY_LOOKS } from './jetty-looks.js';
import { dressVillage } from './props-dress.js';
import { cellar } from './props-cellar.js';
import * as Sm from './props-small.js';

const dim = (v, d, lo, hi) => clamp(fin(v, d) > 0 ? fin(v, d) : d, lo, hi);

function boatSize(spec, L0, B0, H0) {
  let L = dim(spec.w, L0, 2.2, 9),
    B = dim(spec.d, B0, 0.9, 3.2);
  if (B > L) [L, B] = [B, L];
  B = clamp(B, L * 0.3, L * 0.45);
  const D = clamp(dim(spec.h, H0, 0.4, 2) * 0.82, L * 0.12, L * 0.17);
  return { L, B, D };
}

function nearestJettyEdge(ctx, maxD = 4, ox = 0, oz = 0) {
  const list = jettiesOf(ctx.layout);
  if (!Array.isArray(list) || !ctx.fromWorld) return null;
  let best = null;
  for (const j of list) {
    const a = ctx.fromWorld([j.x0, 0, j.z0]),
      b = ctx.fromWorld([j.x1, 0, j.z1]);
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dz);
    if (l < 0.1) continue;
    const ux = dx / l,
      uz = dz / l,
      t = clamp((ox - a[0]) * ux + (oz - a[2]) * uz, 0, l);
    const cx = a[0] + ux * t,
      cz = a[2] + uz * t,
      d = Math.hypot(cx - ox, cz - oz),
      hw = (j.w || 2) / 2;
    if (d - hw < maxD && d > hw * 0.8 && (!best || d - hw < best.d))
      best = { d: d - hw, cx, cz, ux, uz, hw, y: fin(j.y, 0.8), a, l, t };
  }
  return best;
}

function hullInfo(g, d, m) {
  const o = xf(m, [0, 0, 0]),
    x = xf(m, [1, 0, 0]),
    y = xf(m, [0, 1, 0]);
  return {
    L: d.L,
    B: d.B,
    D: d.D,
    pitch: (d.B / 2 + d.D * 0.6) / d.strakes,
    o,
    dir: [x[0] - o[0], x[2] - o[2]],
    up: y[1] - o[1],
    wood: d.wood,
    tarp: !!d.tarp,
  };
}
function hullIn(g, d, C) {
  C.hull = hullInfo(g, d, g.m);
}

function boatAfloat(g, spec, ctx, C) {
  const { R, G } = C,
    { L, B, D } = boatSize(spec, 4.2, 1.55, 0.75);
  const LK = BOAT_LOOKS[spec.id] || {};
  const d = boatDesign(R, L, B, D, {
    woodP: 0.35,
    ...LK,
    age: spec.age ?? LK.age,
    wood: spec.wood ?? LK.wood,
    motor: spec.motor ?? LK.motor,
  });
  const wy = ctx.y !== undefined ? -ctx.y : ctx.toWorld ? -ctx.toWorld([0, 0, 0])[1] : 0;
  const draft = D * 0.3;
  let ox = 0,
    oz = 0;
  const JS = jettiesOf(ctx.layout);
  const JL =
    JS && ctx.fromWorld
      ? JS.map((j) => {
          const a = ctx.fromWorld([j.x0, 0, j.z0]),
            b = ctx.fromWorld([j.x1, 0, j.z1]);
          const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
          return {
            cx: (a[0] + b[0]) / 2,
            cz: (a[2] + b[2]) / 2,
            ux: (b[0] - a[0]) / l,
            uz: (b[2] - a[2]) / l,
            hl: l / 2,
            hw: (j.w || 2) / 2,
            y: fin(j.y, 0.8),
            added: !!j.added || !!(JETTY_LOOKS[j.id] && JETTY_LOOKS[j.id].joined),
            ties: tiesOf(ctx.layout, j.id),
          };
        }).filter((j) => Math.hypot(j.cx, j.cz) < j.hl + 10)
      : [];
  const BL =
    ctx.layout && Array.isArray(ctx.layout.buildings) && ctx.fromWorld && ctx.toWorld
      ? ctx.layout.buildings.filter((q) => {
          if (!q.w || !q.d) return false;
          const p = ctx.fromWorld([q.x, 0, q.z]);
          return Math.hypot(p[0], p[2]) < Math.hypot(q.w, q.d) / 2 + 10;
        })
      : [];
  const inHouse = (x, z) => {
    if (!BL.length) return false;
    const p = ctx.toWorld([x, 0, z]);
    return BL.some((q) => {
      const c = Math.cos(q.rotY || 0),
        s = Math.sin(q.rotY || 0),
        dx = p[0] - q.x,
        dz = p[2] - q.z;
      return Math.abs(c * dx - s * dz) < q.w / 2 + 0.2 && Math.abs(s * dx + c * dz) < q.d / 2 + 0.2;
    });
  };
  const hit = (x, z) => {
    for (let i = -2; i <= 2; i++)
      for (const k of [-1, 0, 1]) {
        const hx = x + i * L * 0.22,
          hz = z + k * B * 0.45;
        for (const j of JL) {
          const px = hx - j.cx,
            pz = hz - j.cz;
          if (Math.abs(px * j.ux + pz * j.uz) < j.hl + 0.15 && Math.abs(-px * j.uz + pz * j.ux) < j.hw + 0.15)
            return true;
        }
        if (i % 2 === 0 && inHouse(hx, hz)) return true;
      }
    for (const j of JL)
      if (j.added)
        for (let i = -4; i <= 4; i++)
          for (const k of [-1, 0, 1]) {
            const px = x + i * L * 0.125 - j.cx,
              pz = z + k * B * (Math.abs(i) > 3 ? 0.15 : 0.45) - j.cz;
            if (Math.abs(px * j.ux + pz * j.uz) < j.hl + 0.25 && Math.abs(-px * j.uz + pz * j.ux) < j.hw + 0.25)
              return true;
          }
    return false;
  };
  const bedAt = (x, z) => {
    let m = -1e9;
    for (const i of [-0.3, 0, 0.3]) for (const k of [-0.25, 0.25]) m = Math.max(m, G(x + i * L, z + k * B));
    return m;
  };
  const shoal = (x, z) => Math.max(0, bedAt(x, z) - (wy - draft));
  const hit0 = hit(0, 0),
    sh0 = shoal(0, 0);
  if (hit0 || sh0 > 0.08) {
    let best = hit0 ? 1e9 : sh0 * 5;
    for (let r = 0.5; r <= (hit0 ? 5 : 3.5); r += 0.5)
      for (let a = 0; a < 16; a++) {
        const x = Math.cos((a / 16) * TAU) * r,
          z = Math.sin((a / 16) * TAU) * r;
        const c = r + shoal(x, z) * 5;
        if (c >= best || hit(x, z)) continue;
        best = c;
        ox = x;
        oz = z;
      }
  }
  const gm = bedAt(ox, oz);
  const aground = gm > wy - draft * 0.6;
  const heel0 = R.jit(1),
    trim = R.range(0.0, 0.025) + (d.motor ? -0.015 : 0);
  const fb0 = R() < 0.5 ? Math.PI : 0,
    flipB = LK.bow ? (LK.bow < 0 ? Math.PI : 0) : fb0;
  let m, y0;
  if (aground) {
    const {
      m: rm,
      f,
      g2,
    } = restFrame((x, z) => Math.max(G(x, z), wy - draft), ox, oz, L * 0.35, B * 0.4, flipB, 0.8, 0.2);
    const sx = clamp(f.sx * 0.8, -0.2, 0.2),
      sz = clamp(f.sz * 0.8, -0.2, 0.2),
      under = (x, z) => g2(x, z) - (f.y + sx * x + sz * z);
    const Hf = hullFn(d),
      rot = RX((heel0 < 0 ? -1 : 1) * (0.05 + 0.08 * Math.abs(heel0)));
    let lo = 1e9;
    for (let i = 1; i <= 8; i++)
      for (const s of [0, 0.2, 0.4])
        for (const sd of [1, -1]) {
          const p = xf(rot, Hf(i / 10, s, sd));
          lo = Math.min(lo, p[1] - under(p[0], p[2]));
        }
    m = mul(rm, chain(T(0, -0.03 - lo, 0), rot));
    y0 = f.y - 0.03 - lo;
  } else {
    y0 = wy - draft;
    m = chain(T(ox, y0, oz), RY(flipB), RZ(trim), RX(heel0 * 0.025));
  }
  const J = nearestJettyEdge(ctx, 4, ox, oz);
  let fside = 0;
  if (J && J.d < B + 0.8 && !aground) {
    const p = xf(m, [0, 0, 1]),
      q = xf(m, [0, 0, 0]);
    fside = (p[0] - q[0]) * (J.cx - q[0]) + (p[2] - q[2]) * (J.cz - q[2]) > 0 ? 1 : -1;
  }
  /*boats*/ boatBegin(g, ctx, { m, L, B, D, draft, wy, aground, G });
  /*end*/ g.push(m);
  const H = hull(g, d, rngFor(C.seed, 5), { floor: wy - y0 + 0.06, wl: draft, fenders: fside });
  C.hull = hullInfo(g, d, m);
  g.pop();
  /*boats*/ boatHull(g); /*end*/
  const rc = R.pick([ROPE.white, ROPE.white, ROPE.blue, ROPE.hemp]),
    wantB = R() < 0.7,
    bj = R.jit(0.5),
    bc = R.pick([
      [0.46, 0.15, 0.06],
      [0.46, 0.15, 0.06],
      [0.46, 0.45, 0.41],
      [0.38, 0.08, 0.06],
    ]);
  if (g.lod < 2) {
    const bow = xf(m, add(H(0.97, 1, 1), [0, 0.02, 0])),
      stern = (s) => xf(m, H(0.03, 1, s));
    if (J) {
      const inside = (x, z, m) =>
        JL.some((j) => {
          const px = x - j.cx,
            pz = z - j.cz;
          return Math.abs(px * j.ux + pz * j.uz) < j.hl + m && Math.abs(-px * j.uz + pz * j.ux) < j.hw + m;
        });
      const edges = [];
      for (const j of JL) {
        const put = (u, v, nu, nv) => {
          const x = j.cx + j.ux * u - j.uz * v,
            z = j.cz + j.uz * u + j.ux * v,
            nx = j.ux * nu - j.uz * nv,
            nz = j.uz * nu + j.ux * nv;
          if (!inside(x + nx * 0.4, z + nz * 0.4, 0)) edges.push([x, Math.max(wy + j.y, G(x, z) + 0.14) + 0.03, z]);
        };
        const a = j.hl - 0.15,
          b = j.hw - 0.15;
        let ua = -a,
          ub = a;
        if (j.ties) {
          const al = (w) => {
            const p = ctx.fromWorld(w);
            return (p[0] - j.cx) * j.ux + (p[2] - j.cz) * j.uz;
          };
          const ta = al(j.ties.a),
            tb = al(j.ties.b);
          ua = Math.max(-a, Math.min(ta, tb) + 0.15);
          ub = Math.min(a, Math.max(ta, tb) - 0.15);
          for (const t of j.ties.pts) {
            const p = ctx.fromWorld(t.p);
            p.bias = t.post ? -1.2 : 0.6;
            edges.push(p);
          }
        }
        for (let u = ua; u <= ub; u += 0.3) for (const s of [-1, 1]) put(u, s * b, 0, s);
        for (let v = -b; v <= b; v += 0.3) for (const s of [-1, 1]) put(s < 0 ? ua : ub, v, s, 0);
      }
      const onEdge = (p, lead) => {
        const dl = Math.hypot(p[0] - ox, p[2] - oz) || 1,
          tx = p[0] + ((p[0] - ox) / dl) * lead,
          tz = p[2] + ((p[2] - oz) / dl) * lead;
        let best = null,
          bd = 1e9;
        for (const q of edges) {
          let d = Math.hypot(q[0] - tx, q[2] - tz) + 0.5 * Math.hypot(q[0] - p[0], q[2] - p[2]) + (q.bias || 0);
          if (d >= bd) continue;
          for (const f of [0.3, 0.55, 0.8]) if (inside(lerp(p[0], q[0], f), lerp(p[2], q[2], f), -0.1)) d += 3;
          if (d < bd) {
            bd = d;
            best = q;
          }
        }
        return best;
      };
      const s1 = stern(1),
        s2 = stern(-1),
        e1 = onEdge(s1, 0),
        e2 = onEdge(s2, 0),
        st = e1 && e2 && len(sub(s2, e2)) < len(sub(s1, e1)) ? s2 : s1;
      for (const p of [bow, st]) {
        const q = onEdge(p, 0.7);
        if (q && len(sub(p, q)) < 4.5)
          rope(
            g,
            sagLine(p, q, 0.15, 8, (x, z) => Math.max(wy, G(x, z)) + 0.01),
            0.011,
            rc,
          );
      }
    } else if (!aground && (LK.buoy ?? wantB)) {
      const dir = norm([bow[0] - ox, 0, bow[2] - oz]),
        q = [bow[0] + dir[0] * 1.6, wy, bow[2] + dir[2] * 1.6 + bj];
      if (G(q[0], q[2]) < wy - 0.3) {
        mat(g, 'enamel', bc, { rough: 0.95, age: 0.8 });
        g.tr(q[0], wy, q[2]);
        lathe(
          g,
          [
            [0.1, -0.1],
            [0.17, 0.05],
            [0.14, 0.18],
            [0.04, 0.27],
            [0, 0.3],
          ],
          10,
        );
        g.pop();
        rope(g, sagLine(bow, [q[0], wy + 0.28, q[2]], 0.25, 6), 0.011, rc);
      }
    }
  }
  /*boats*/ boatEnd(g);
  /*end*/ return { lodDist: [34, 150] };
}

function boatAshore(g, spec, ctx, C, force) {
  const { R, G } = C,
    { L, B, D } = boatSize(spec, 3.9, 1.45, 0.7);
  const LK = BOAT_LOOKS[spec.id] || {};
  const r = R();
  const stored = !!spec.stored || !!(g.obj && /^store-/.test(g.obj.name || ''));
  const pose =
    force || spec.pose || LK.pose || (stored ? 'upright' : r < 0.55 ? 'upturned' : r < 0.85 ? 'upright' : 'cradle');
  const a0 = R.range(0.4, 0.85);
  const d = boatDesign(R, L, B, D, {
    woodP: pose === 'cradle' ? 0.8 : 0.45,
    ...LK,
    age: spec.age ?? LK.age ?? a0,
    wood: spec.wood ?? LK.wood,
    motor: false,
  });
  const fb0 = R() < 0.5 ? Math.PI : 0,
    flipB = LK.bow ? (LK.bow < 0 ? Math.PI : 0) : fb0;
  const follow = pose === 'cradle' ? 0.5 : 1;
  const { m, f, g2 } = restFrame(G, 0, 0, L * 0.35, B * 0.4, flipB, follow, 0.3);
  const H = hullFn(d),
    lod = g.lod;
  const Rb = rngFor(C.seed, 5),
    Rx = rngFor(C.seed, 6);
  const sx = clamp(f.sx * follow, -0.3, 0.3),
    sz = clamp(f.sz * follow, -0.3, 0.3);
  const under = (x, z) => g2(x, z) - (f.y + sx * x + sz * z);
  const timber = (k = 1) =>
    mat(g, 'wood', tint(LK.support || WOOD.grey, k * Rx.range(0.6, 0.85), 0.06), { age: 0.9, seed: Rx() });
  g.push(m);
  if (pose === 'upturned') {
    const ob0 = Rx() < 0.6,
      onBlocks = LK.blocks ?? ob0,
      lift0 = Rx.range(0.16, 0.28),
      lift = onBlocks ? lift0 : -0.02;
    const xs = [-L * 0.28, L * 0.2];
    const sup = xs.map((x) => {
      const t = x / L + 0.5;
      return { x, t, y: H.top(t), w: H.half(t) };
    });
    const gs = sup.map((s) => Math.max(under(s.x, s.w * 0.9), under(s.x, -s.w * 0.9)));
    const pitch = Math.atan2(sup[1].y + gs[1] - (sup[0].y + gs[0]), sup[1].x - sup[0].x);
    const roll = Rx.jit(onBlocks ? 0.03 : 0.06);
    const rot = chain(RZ(pitch), RX(Math.PI + roll));
    const p0 = xf(rot, [sup[0].x, sup[0].y, 0]);
    let dy = gs[0] + lift - p0[1];
    if (!onBlocks)
      for (let i = 0; i <= 10; i++)
        for (const s of [1, -1]) {
          const p = xf(rot, H(i / 10, 1, s));
          dy = Math.max(dy, under(p[0], p[2]) - 0.06 - p[1]);
        }
    const hm = mul(T(0, dy, 0), rot);
    g.push(hm);
    hull(g, d, Rb, { inside: onBlocks && lod < 2, upturned: true, oars: false, motor: false, keel: true });
    hullIn(g, d, C);
    g.pop();
    const kind = Rx();
    if (onBlocks && lod === 2) {
      timber(0.7);
      for (const s of sup) {
        const p = xf(hm, [s.x, s.y, 0]);
        g.bx(p[0] - 0.08, p[1] - 0.4, -s.w, p[0] + 0.08, p[1], s.w, { skip: 'yY' });
      }
    }
    if (onBlocks && lod < 2) {
      for (const s of sup) {
        const p = xf(hm, [s.x, s.y, 0]),
          w = s.w + 0.12;
        timber();
        if (kind < 0.4) {
          beam(g, [p[0], p[1] - 0.05, -w], [p[0], p[1] - 0.05, w], 0.07, 0.1, [0, 1, 0], { bev: 0.008 });
          for (const k of [-1, 1])
            for (const q of lod ? [0] : [-1, 1]) {
              const z = k * (s.w - 0.1),
                x = p[0] + q * 0.16;
              beam(g, [x, under(x, z) - 0.05, z + k * 0.05], [p[0] + q * 0.03, p[1] - 0.06, z], 0.08, 0.04, [0, 0, 1], {
                bev: 0,
                caps: 0,
              });
            }
        } else if (kind < 0.8) {
          const r = clamp(lift / 2 + 0.02, 0.09, 0.12),
            x2 = p[0] + Rx.jit(0.2),
            e = w + Rx.range(0.05, 0.25);
          const yA = under(p[0], -e * 0.8) + r * 0.85,
            yB = under(x2, e * 0.8) + r * 0.85;
          mat(g, 'bark', tint([0.16, 0.13, 0.1], Rx.range(0.8, 1.2)), { age: 0.8, seed: Rx() });
          log(g, [p[0], yA, -e], [x2, yB, e], r, r * 0.88, {
            seg: 9,
            n: 2,
            wob: 0.1,
            bend: 0.01,
            endCol: [0.18, 0.155, 0.125],
          });
          for (const k of [-1, 1]) {
            const z = k * s.w * 0.85,
              f = (z + e) / (2 * e),
              x = lerp(p[0], x2, f),
              y = lerp(yA, yB, f) + r * 0.7,
              top = p[1] + 0.01;
            if (top - y > 0.04) {
              timber();
              beam(g, [x - 0.2, (y + top) / 2, z], [x + 0.2, (y + top) / 2, z], 0.14, top - y, [0, 1, 0], {
                bev: 0.01,
              });
            }
          }
        } else {
          const x2 = p[0] + Rx.jit(0.12);
          log(g, [p[0], p[1] - 0.065, -w], [x2, p[1] - 0.065, w], 0.07, 0.06, { seg: 7, n: 1 });
          for (const k of [-1, 1]) {
            const z = k * s.w * 0.75,
              x = lerp(p[0], x2, (z + w) / (2 * w)),
              gy = under(x, z) - 0.06,
              top = p[1] - 0.12;
            if (top - gy > 0.03)
              beam(g, [x - 0.22, (gy + top) / 2, z], [x + 0.22, (gy + top) / 2, z], 0.16, top - gy, [0, 1, 0], {
                bev: 0.01,
                bottom: false,
              });
          }
        }
      }
    }
    const w8 = Rx(),
      wx = Rx.jit(0.5);
    if (lod < 2 && w8 < 0.25 && !LK.pose && !stored) {
      const t = wx / L + 0.5,
        p = xf(hm, [wx, H.keel(t), 0]);
      timber(0.9);
      log(g, [p[0] - 0.1, p[1] + 0.08, -0.75], [p[0] + 0.1, p[1] + 0.02, 0.75], 0.06, 0.055, {
        seg: 7,
        n: 2,
        bend: 0.015,
      });
    }
  } else if (pose === 'cradle') {
    const xs = [-L * 0.25, L * 0.18],
      lift = 0.32;
    const base = Math.max(...xs.map((x) => under(x, 0)));
    const hm = chain(T(0, base + lift, 0), RX(Rx.jit(0.03)));
    g.push(hm);
    const oars0 = Rx() < 0.5;
    hull(g, d, Rb, { motor: false, oars: LK.oars ?? oars0 });
    hullIn(g, d, C);
    g.pop();
    const cw = B * 0.42;
    for (const x of xs) {
      const y = base + lift - 0.08;
      timber();
      beam(g, [x, y, -cw], [x, y, cw], 0.1, 0.14, [0, 1, 0], { bev: 0.01 });
      for (const s of [-1, 1]) {
        const z = s * (cw - 0.08),
          gy = under(x, z) - 0.08;
        timber(0.9);
        beam(g, [x, gy, z], [x, y, z], 0.1, 0.1, [1, 0, 0], { bev: 0.01, caps: 0 });
        const t = x / L + 0.5,
          q = xf(hm, H(t, 0.5, s));
        if (lod < 2) {
          timber();
          beam(g, [x, y + 0.05, z], [x, q[1] - 0.02, q[2] * 0.97], 0.09, 0.06, [1, 0, 0], { bev: 0.006 });
        }
      }
    }
    if (lod < 2)
      for (const s of [-1, 1]) {
        timber(0.85);
        const z = s * (cw - 0.08);
        beam(
          g,
          [xs[0] - 0.3, base + 0.08, z + s * 0.07],
          [xs[1] + 0.3, base + 0.08, z + s * 0.07],
          0.12,
          0.045,
          [0, 0, 1],
          { bev: 0.005 },
        );
      }
  } else {
    const heel = (Rx() < 0.5 ? -1 : 1) * Rx.range(0.08, 0.2) * (d.wood ? 1 : 0.6) * (stored ? 0.3 : 1);
    const rl0 = Rx() < 0.4,
      rollers = stored || rl0,
      lift = rollers ? 0.1 : -0.03;
    const rot = RX(heel);
    let lo = 1e9;
    for (let i = 1; i <= 8; i++)
      for (const s of [0, 0.2, 0.4])
        for (const sd of [1, -1]) {
          const p = xf(rot, H(i / 10, s, sd));
          lo = Math.min(lo, p[1] - under(p[0], p[2]));
        }
    const hm = chain(T(0, lift - lo, 0), rot);
    g.push(hm);
    hull(g, d, Rb, { motor: false });
    hullIn(g, d, C);
    g.pop();
    if (rollers && lod < 2)
      for (const x of [-L * 0.25, L * 0.15]) {
        timber(0.85);
        const y = under(x, 0) + 0.05,
          rw = stored ? Math.min(0.7, B * 0.45) : 0.7;
        log(g, [x, y, -rw], [x + 0.1, y, rw], 0.065, 0.06, { seg: 7, n: 1 });
      }
    if (lod === 0 && Rx() < 0.75 && !stored) {
      const bow = xf(hm, H(0.98, 1, 1)),
        ex = bow[0] + Rx.range(0.8, 1.8),
        ez = Rx.jit(0.6),
        ey = under(ex, ez);
      mat(g, 'stone', stoneCol(Rx), { age: 0.7, seed: Rx() });
      stone(g, [ex, ey + 0.05, ez], [0.2, 0.14, 0.17], Rx);
      const ph = Rx() * 6,
        amp = Rx.range(0.15, 0.3),
        pts = [];
      for (let i = 0; i <= 16; i++) {
        const f = i / 16,
          p = vlerp(bow, [ex, ey + 0.15, ez], f);
        p[2] += Math.sin(f * 5 + ph) * amp * Math.sin(Math.PI * f);
        const gy = under(p[0], p[2]) + 0.012;
        p[1] = i < 16 ? lerp(bow[1], gy, smooth(0, 0.3, f)) : p[1];
        pts.push(p);
      }
      rope(g, pts, 0.01, Rx.pick([ROPE.white, ROPE.hemp, ROPE.blue]));
    }
  }
  g.pop();
  return { lodDist: [34, 150] };
}

function bench(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const L = dim(spec.w, 1.6, 0.8, 3.5),
    D = dim(spec.d, 0.45, 0.3, 0.7),
    Ht = dim(spec.h, 0.82, 0.4, 1.2);
  const BK = BENCH_LOOKS[spec.id] || {};
  const style = spec.style || BK.style || (Ht < 0.6 ? 'plank' : R.pick(['garden', 'garden', 'trestle', 'sofa']));
  const kind =
    spec.finish ||
    BK.finish ||
    (style === 'sofa'
      ? R.pick(['white', 'white', 'green'])
      : style === 'garden'
        ? R.pick(['grey', 'white', 'brown', 'grey'])
        : 'grey');
  const F = finish(g, rngFor(C.seed, 3), kind, { age: spec.age ?? BK.age });
  const f = fitGround(G, L * 0.4, D * 0.4);
  const y0 = lerp(f.y, f.hi, 0.5),
    seat = y0 + 0.44,
    lx = L / 2 - (style === 'plank' || style === 'trestle' ? 0.22 : 0.04),
    sd = Math.min(D, 0.46) / 2;
  const foot = (x, z) => G(x, z) - 0.04;
  const back = style !== 'plank';
  if (lod === 2) {
    F();
    g.bx(-L / 2, seat - 0.05, -sd, L / 2, seat, sd);
    for (const s of [-1, 1]) g.bx(s * lx - 0.04, f.lo - 0.05, -sd, s * lx + 0.04, seat - 0.05, sd, { skip: 'yY' });
    if (back) g.bx(-L / 2, seat + 0.15, -sd - 0.06, L / 2, y0 + Ht, -sd - 0.01, { skip: 'y' });
    return { maxDist: 220, lodDist: [26, 80] };
  }
  const nS = style === 'plank' ? 2 : lod ? 1 : style === 'sofa' ? 5 : 3,
    pw = (2 * sd) / nS;
  for (let i = 0; i < nS; i++) {
    F(1.05, 0.5);
    const z = -sd + (i + 0.5) * pw;
    beam(
      g,
      [-L / 2 + R.jit(0.01), seat - 0.018, z],
      [L / 2 + R.jit(0.01), seat - 0.018 + R.jit(0.003), z],
      pw - 0.012,
      0.036,
      [0, 1, 0],
      { bev: 0.007, n: 3, bow: -0.006 * F.age - 0.002 },
    );
  }
  const lean = 0.22,
    bz = (y) => -sd + 0.02 - (y - seat) * lean;
  for (const s of [-1, 1]) {
    const x = s * lx;
    if (style === 'plank' || style === 'trestle') {
      F(0.9);
      beam(g, [x, seat - 0.08, -sd + 0.03], [x, seat - 0.08, sd - 0.03], 0.05, 0.09, [0, 1, 0], { bev: 0.006 });
      for (const k of [-1, 1]) {
        F(0.9);
        const fx = x + s * 0.1,
          fz = k * (sd + 0.04);
        beam(g, [fx, foot(fx, fz), fz], [x, seat - 0.06, k * (sd - 0.08)], 0.045, 0.09, [0, 0, 1], {
          bev: 0.006,
          caps: 0,
          n: 2,
          fn: footFn(g),
        });
      }
      if (back) {
        F(0.9);
        beam(g, [x, seat - 0.12, bz(seat - 0.12) - 0.03], [x, y0 + Ht, bz(y0 + Ht) - 0.03], 0.045, 0.06, [0, 0, 1], {
          bev: 0.006,
          caps: 1,
        });
      }
    } else {
      F(0.95);
      beam(
        g,
        [x, foot(x, sd - 0.04), sd - 0.04],
        [x, seat + (style === 'sofa' || kind !== 'brown' ? 0.2 : -0.03), sd - 0.04],
        0.05,
        0.06,
        [0, 0, 1],
        { bev: 0.007, caps: 1, n: 2, fn: footFn(g) },
      );
      F(0.95);
      beam(g, [x, foot(x, -sd), -sd - 0.04], [x, seat - 0.02, bz(seat) - 0.03], 0.05, 0.06, [0, 0, 1], {
        bev: 0.007,
        caps: 0,
        n: 2,
        fn: footFn(g),
      });
      beam(g, [x, seat - 0.03, bz(seat) - 0.03], [x, y0 + Ht, bz(y0 + Ht) - 0.03], 0.05, 0.06, [0, 0, 1], {
        bev: 0.007,
        caps: 1,
      });
      beam(g, [x, seat - 0.08, -sd], [x, seat - 0.08, sd - 0.04], 0.04, 0.09, [0, 1, 0], { bev: 0.005, caps: 0 });
      if (!lod) beam(g, [x, seat - 0.3, -sd - 0.02], [x, seat - 0.3, sd - 0.04], 0.035, 0.05, [0, 1, 0], { caps: 0 });
      if (style === 'sofa' || kind !== 'brown') {
        F(1.05, 0.6);
        beam(g, [x, seat + 0.215, bz(seat + 0.2) - 0.02], [x, seat + 0.215, sd + 0.04], 0.07, 0.03, [0, 1, 0], {
          bev: 0.008,
          all: true,
        });
      }
    }
  }
  F(0.9);
  if (style === 'plank' || style === 'trestle')
    beam(g, [-lx - 0.12, seat - 0.24, 0], [lx + 0.12, seat - 0.24, 0], 0.04, 0.1, [0, 1, 0], { bev: 0.006 });
  else {
    beam(g, [-lx, seat - 0.08, sd - 0.04], [lx, seat - 0.08, sd - 0.04], 0.03, 0.09, [0, 1, 0], { caps: 0 });
    beam(g, [-lx, seat - 0.08, -sd + 0.02], [lx, seat - 0.08, -sd + 0.02], 0.03, 0.09, [0, 1, 0], { caps: 0 });
  }
  if (back) {
    const up = norm([0, lean, 1]),
      top = y0 + Ht;
    if (style === 'sofa' && !lod) {
      F();
      for (const y of [seat + 0.1, top - 0.06]) beam(g, [-lx, y, bz(y)], [lx, y, bz(y)], 0.08, 0.03, up, { caps: 0 });
      const n = Math.round((2 * lx) / 0.11);
      for (let i = 0; i < n; i++) {
        const x = lerp(-lx, lx, (i + 0.5) / n);
        F(1, 0.2);
        beam(g, [x, seat + 0.13, bz(seat + 0.13)], [x, top - 0.09, bz(top - 0.09)], 0.06, 0.02, up, {
          caps: 0,
          bev: 0.004,
        });
      }
    } else {
      const n = lod ? 2 : style === 'trestle' ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const y = lerp(seat + 0.16, top - 0.06, i / (n - 1));
        F(1, 0.3);
        const e = style === 'trestle' ? L / 2 - 0.03 : lx + 0.02;
        beam(g, [-e, y + R.jit(0.004), bz(y) + 0.012], [e, y + R.jit(0.004), bz(y) + 0.012], 0.1, 0.025, up, {
          bev: 0.006,
          n: 2,
          bow: 0.004,
        });
      }
    }
  }
  return { maxDist: 220, lodDist: [26, 80] };
}

const REG = {
  boat: { f: boatAshore, w: 4, d: 1.5, h: 0.7 },
  'boat-afloat': { f: boatAfloat, w: 4.5, d: 1.7, h: 0.8 },
  'boat-upturned': { f: (g, s, c, C) => boatAshore(g, s, c, C, 'upturned'), w: 4, d: 1.5, h: 0.7 },
  bench: { f: bench, w: 1.6, d: 0.5, h: 0.8 },
  cellar: { f: cellar, w: 5, d: 4.5, h: 2.2 },
  ...Y.REG,
  ...Sm.REG,
};
export const KINDS = Object.keys(REG);
export const INFO = Object.fromEntries(KINDS.map((k) => [k, { w: REG[k].w, d: REG[k].d, h: REG[k].h }]));

const A = {
  boat: 'rowboat rowing-boat rowingboat row-boat dinghy skiff eka roddbat roddbåt boat-ashore boat-land boat-on-land beached-boat boat-beached jolle boat-shore shore-boat pulled-up-boat small-boat boats',
  'boat-afloat':
    'rowboat-afloat boat-floating floating-boat afloat-boat moored-boat boat-moored boat-water boat-in-water rowboat-floating dinghy-afloat boat-sea motorboat boat-motor',
  'boat-upturned':
    'upturned-boat overturned-boat boat-overturned upside-down-boat boat-upside-down inverted-boat rowboat-upturned',
  bench: 'benches garden-bench park-bench seat bank bänk garden-sofa sofa wooden-bench',
  cellar: 'earth-cellar root-cellar jordkallare jordkällare kallare källare cellar-earth',
  ...Y.ALIASES,
  ...Sm.ALIASES,
};
const normK = (k) =>
  String(k ?? '')
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[\s_.]+/g, '-');
export const ALIASES = {};
for (const [k, list] of Object.entries(A)) {
  for (const a of list.split(' '))
    if (a) {
      ALIASES[a] = k;
      if (a.includes('-')) ALIASES[a.replace(/-/g, '_')] = k;
    }
  if (k.includes('-')) ALIASES[k.replace(/-/g, '_')] = k;
}
export function resolve(kind) {
  if (REG[kind]) return kind;
  if (ALIASES[kind]) return ALIASES[kind];
  const n = normK(kind);
  return REG[n] ? n : ALIASES[n] || null;
}

function kindSet(list) {
  const s = new Set(list);
  for (const [a, k] of Object.entries(ALIASES)) if (list.includes(k)) s.add(a);
  s.includes = (k) => s.has(k);
  return s;
}
export const AFLOAT = kindSet(['boat-afloat', ...(Y.AFLOAT || [])]);
export const AGAINST_WALL = kindSet([...(Y.AGAINST_WALL || []), ...Sm.AGAINST_WALL]);

export const GROUPS = Sm.GROUPS,
  CLUSTERS = Sm.CLUSTERS;
export function cluster(name, seed = 1, all = false, extra = null) {
  const c = CLUSTERS[name];
  if (!c) return [];
  const R = rngFor(Math.abs(Math.floor(seed)), 21),
    accent = R.pick(c.shore ? Sm.ACCENTS.slice(0, 3) : Sm.ACCENTS.slice(1));
  const out = [];
  c.items.forEach(([kind, x, z, rotY, p, ex], i) => {
    const keep = R() < p || all || i === 0 || !!(extra && extra[kind]),
      jx = R.jit(0.15),
      jz = R.jit(0.1),
      jr = R.jit(0.3),
      s = Math.floor(R() * 1e5);
    const vary = {};
    if (kind === 'woodpile') {
      vary.w = R.range(1.6, 2.6);
      vary.h = R.range(0.9, 1.3);
    }
    if (kind === 'table') {
      vary.style = R() < 0.55 ? 'picnic' : 'chairs';
      vary.w = vary.style === 'picnic' ? 1.8 : 1.5;
      vary.d = vary.style === 'picnic' ? 1.6 : 2.1;
    }
    if (!keep) return;
    const fixed = c.wall && (AGAINST_WALL.has(kind) || z < 0.6);
    out.push({
      kind,
      x: i ? x + jx : x,
      z: fixed || !i ? z : z + jz,
      rotY: fixed ? rotY : rotY + (i ? jr : 0),
      ...INFO[kind],
      ...vary,
      accent,
      seed: s,
      ...(ex || {}),
      ...((extra && extra[kind]) || {}),
    });
  });
  return out;
}

export function build(g, spec, ctx) {
  spec = spec || {};
  ctx = ctx || {};
  const kind = resolve(spec.kind);
  if (!kind) return {};
  const seed = Math.abs(Math.floor(fin(+ctx.seed, hashStr(spec.id || kind) % 100000)));
  const G = (x, z) => fin(ctx.ground ? ctx.ground(x, z) : 0, 0);
  const C = { seed, R: rngFor(seed, 1), G, kind };
  const st = g.state();
  const k0 = g.nv;
  const r = REG[kind].f(g, spec, ctx, C) || {};
  g.restore(st);
  if (g.obj && g.obj.ctx && kind !== 'cellar' && kind !== 'woodpile') {
    const X = g.obj.ctx;
    if (!X.marine) X.marine = { kind: 'prop' };
    if (C.hull && ctx === X) {
      X.marine.kind = 'boat';
      X.marine.hull = C.hull;
    }
    (g.marine || (g.marine = [])).push({
      a: k0,
      b: g.nv,
      k: kind === 'net-pile' || kind === 'net-rack' ? 2 : C.hull && C.hull.tarp ? 3 : 1,
    });
  }
  if (kind !== 'cellar' && kind !== 'woodpile')
    for (let k = k0; k < g.nv; k++) {
      const o = k * VF,
        m = g.v[o + 11];
      if (g.v[o + 21] !== 0 || g.v[o + 18] !== 0) continue;
      if (m === MAT.wood || m === MAT.deck) {
        wxSet(g, k, WX.dry, 0.15);
        g.v[o + 14] = 0;
      } else if (m === MAT.enamel && g.v[o + 15] < 0.5) {
        wxSet(g, k, WX.fit, 0);
        g.v[o + 14] = 0.25;
        g.v[o + 16] = Math.max(g.v[o + 16], 0.65);
      }
    }
  return r;
}

export function dress(world, layout, h) {
  return dressVillage(world, layout, h, build, { INFO, CLUSTERS, cluster, AGAINST_WALL });
}
