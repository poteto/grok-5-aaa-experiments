import * as __L1 from '../../../lib/l1snap.js';

import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  dist,
  norm,
  lerp,
  clamp,
  smooth,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  xf,
  xinv,
  xmul,
  mat,
  D2R,
} from '../math.js';
import { seatFor, handOn, SEATS } from '../grip.js';
import { SOFT, glide } from './kit.js';
import { layer, handOf, strainOf, bell, boxGap, glovePoints, depthOf, cuffPoints, bearing } from './layer.js';
const opt = async (p) => {
  try {
    return await import(new URL(p, import.meta.url).href);
  } catch {
    return null;
  }
};
const STRAPS = await opt('../../soft/straps.js'),
  SHAPE = await opt('../../soft/shape.js'),
  RAILS = await opt('../../ship/crew.js'),
  UNIT = await opt('../../soft/unit.js'),
  MESH = await opt('../../soft/bagmesh.js');
const val = (v, t) => (typeof v === 'function' ? v(t) : v);

function bagShape(kind) {
  let spec = { h: [0.21, 0.15, 0.13], round: 0.06, pillow: 0.022 };
  try {
    spec = SOFT?.bagSpec?.(kind) || spec;
  } catch {}
  const h = spec.h,
    r = spec.round ?? 0.06,
    P = spec.pillow ?? 0.02;
  let S = null;
  try {
    S = SHAPE?.bagShape?.(spec);
  } catch {}
  return (p) => {
    const g = boxGap(p, h, r);
    if (g > 0.08) return g;
    let sw = P * 0.6;
    if (S) {
      const q = p.map((v, i) => clamp(v, -h[i], h[i])),
        k = [0, 1, 2].sort((a, b) => Math.abs(p[b]) / h[b] - Math.abs(p[a]) / h[a])[0];
      q[k] = Math.sign(p[k] || 1) * h[k];
      sw = Math.max(0, boxGap(S.at(q).p, h, r));
    }
    return g - sw;
  };
}
const meshes = new Map();
function unitMesh(spec) {
  const key = JSON.stringify(spec);
  if (meshes.has(key)) return meshes.get(key);
  let r = null;
  try {
    const B = SOFT.bagSpec('cargo', spec),
      S = UNIT.unitShape(B),
      D = STRAPS.strapDefs(B, S);
    r = { B, D, model: MESH.bagMesh(B, S, D, { lod: 1 }).model };
  } catch {}
  meshes.set(key, r);
  return r;
}
/*                                                                                                                    */
var unitNear__w;
function unitNear(...a) {
  return (unitNear__w ||= __L1.cached('unitNear', unitNear__0))(...a);
}
function unitNear__0(spec, c) {
  const R = unitMesh(spec);
  if (!R) return null;
  const U = R.D.map((d) => d.U).find((u) => u && dist(u.grip, c) < 0.03);
  if (!U) return null;
  const { positions: P, indices: I } = R.model.mesh,
    half = U.half ?? dist(U.posts[0].tip, U.posts[1].tip) / 2,
    reach = half + 0.16;
  const k = U.k,
    sg = U.fn[k],
    u = (k + 1) % 3,
    v = (k + 2) % 3,
    cell = 0.01,
    n = 56,
    o = [c[u] - (n * cell) / 2, c[v] - (n * cell) / 2];
  const top = new Float32Array(n * n).fill(-1),
    seen = new Set(),
    pts = [];
  const put = (x, y, z, high) => {
    const p = [x, y, z],
      a = Math.floor((p[u] - o[0]) / cell),
      b = Math.floor((p[v] - o[1]) / cell);
    if (a < 0 || b < 0 || a >= n || b >= n) return;
    const hh = p[k] * sg - R.B.h[k];
    if (!high) {
      if (hh > top[a * n + b]) top[a * n + b] = hh;
    }
    if (hh < -0.02 || Math.hypot(x - c[0], y - c[1], z - c[2]) > reach) return;
    const key =
      (Math.round(x / 0.008) + 512) * 1048576 + (Math.round(y / 0.008) + 512) * 1024 + Math.round(z / 0.008) + 512;
    if (!seen.has(key)) {
      seen.add(key);
      pts.push(x, y, z);
    }
  };
  for (const part of R.model.parts) {
    const high = /handle|grip/.test(part.name);
    for (let t = part.start; t < part.start + part.count; t += 3) {
      const A = I[t] * 3,
        B = I[t + 1] * 3,
        C = I[t + 2] * 3;
      if (Math.max(P[A + u], P[B + u], P[C + u]) < o[0] || Math.min(P[A + u], P[B + u], P[C + u]) > o[0] + n * cell)
        continue;
      if (Math.max(P[A + v], P[B + v], P[C + v]) < o[1] || Math.min(P[A + v], P[B + v], P[C + v]) > o[1] + n * cell)
        continue;
      if (Math.max(P[A + k] * sg, P[B + k] * sg, P[C + k] * sg) < R.B.h[k] - 0.03) continue;
      const e = Math.max(
        Math.hypot(P[A] - P[B], P[A + 1] - P[B + 1], P[A + 2] - P[B + 2]),
        Math.hypot(P[A] - P[C], P[A + 1] - P[C + 1], P[A + 2] - P[C + 2]),
        Math.hypot(P[B] - P[C], P[B + 1] - P[C + 1], P[B + 2] - P[C + 2]),
      );
      const m = Math.min(40, Math.ceil(e / 0.007));
      for (let i = 0; i <= m; i++)
        for (let j = 0; j <= m - i; j++) {
          const s1 = i / m,
            s2 = j / m,
            f = (q) => P[A + q] + (P[B + q] - P[A + q]) * s1 + (P[C + q] - P[A + q]) * s2,
            hh = f(k) * sg - R.B.h[k];
          put(f(0), f(1), f(2), high || hh > 0.035);
        }
    }
  }
  return {
    U,
    half,
    pts: Float32Array.from(pts),
    body: (p) => {
      const a = Math.floor((p[u] - o[0]) / cell),
        b = Math.floor((p[v] - o[1]) / cell);
      if (a < 0 || b < 0 || a >= n || b >= n) return 0;
      const hh = top[a * n + b];
      return hh < -0.5 ? 0 : Math.max(0, Math.min(0.04, hh - (p[k] * sg - R.B.h[k])));
    },
  };
}

/* 
                                                                                                                 
                                                                                                                      
                                                      
 */
function bendWay(take, s, o) {
  const k = take.hold(s);
  if (!k || !take.unit) return null;
  const {
    leave,
    lead = 0,
    rise = 0.3,
    stay = 0.8,
    fall = 1.2,
    least = 0.03,
    most = 0.07,
    from = 0.2,
    to = 0.8,
    room = 1,
  } = o;
  const t0 = leave ? k.t1 : k.t0,
    sg = leave ? 1 : -1;
  if (!(t0 > 0.2 && t0 < take.end - 0.2)) return null;
  const th = t0 - sg * 0.02,
    h0 = take.hand(s, th),
    I0 = xinv(take.unit(th));
  const c = xf(I0, h0.p),
    G = unitNear(take.spec, c);
  if (!G) return null;
  const ax = norm(G.U.axis),
    n = norm(reject(G.U.out || G.U.up, ax));
  const flat = (d) => norm(reject(qrot(I0.q, qrot(h0.H.q, d)), ax));
  const back = flat([0, 1, 0]),
    dors = flat([0, 0, 1]);
  const dir = norm(o.way({ back, dors, n, ax: qrot(I0.q, h0.axis) }));
  const sx = s ? 1 : -1,
    P = G.pts,
    D = roomy(depthOf('open'), room),
    skin = glovePoints(s, 'OPEN');
  const F = [];
  for (let x = from; x <= to + 1e-6; x += 1 / 30) {
    const t = t0 + sg * x;
    if (t < 0 || t > take.end) break;
    const L = xmul(xinv(take.unit(t)), take.hand(s, t).H);
    F.push({ x, M: mat(L.q, L.p), skin: skin.map((p) => xf(L, p)) });
  }
  const hit = (f, q) => {
    const M = f.M,
      ox = M[12] + q[0],
      oy = M[13] + q[1],
      oz = M[14] + q[2];
    let sum = 0;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - ox,
        y = P[i + 1] - oy,
        z = P[i + 2] - oz;
      const a = Math.round((sx * (M[0] * x + M[1] * y + M[2] * z) + 0.072) * 125);
      if (a < 0 || a > 19) continue;
      const b = Math.round((M[4] * x + M[5] * y + M[6] * z + 0.18) * 125);
      if (b < 0 || b > 24) continue;
      const d = Math.round((M[8] * x + M[9] * y + M[10] * z + 0.096) * 125);
      if (d < 0 || d > 15) continue;
      sum += D[(a * 25 + b) * 16 + d];
    }
    for (const p of f.skin) sum += G.body(add(p, q)) * 1000;
    return sum;
  };
  const e = (x) => bell(lead, lead + rise, stay, stay + fall, x);
  const cost = (A) => F.reduce((a, f) => a + hit(f, mul(dir, A * e(f.x))), 0);
  const base = cost(0);
  if (base <= 0) return null;
  let A = least,
    left = cost(A);
  for (let a = least + 0.005; left > 0 && a <= most + 1e-6; a += 0.005) {
    const q = cost(a);
    if (q < left) {
      left = q;
      A = a;
    }
  }
  if (o.pre) {
    const G0 = take.perf.gloves || {},
      was = G0.drive;
    take.perf.gloves = {
      ...G0,
      drive: (t, sd, inp, S) => {
        let q = was ? was(t, sd, inp, S) || inp : inp;
        if (!was && q && q.hold && !(q.grip > 0)) {
          q = { ...q };
          delete q.hold;
        }
        if (sd !== (s ? 'R' : 'L') || !q || !(q.grip > 0) || t <= t0 - o.pre || t > t0 + 1.5) return q;
        const r = { ...q, grip: Math.min(q.grip, 1 - smooth(t0 - o.pre, t0 + o.post, t)) };
        if (!(r.grip > 0)) delete r.hold;
        return r;
      },
    };
  }
  return {
    at: (t, S, h) => {
      const x = (t - t0) * sg;
      if (x <= 0 || h.held) return null;
      const a = A * e(x);
      return a > 1e-5 ? { off: qrot(take.unit(t).q, mul(dir, a)) } : null;
    },
    info: {
      dir: dir.map((v) => +v.toFixed(2)),
      amount: +A.toFixed(3),
      rise,
      base: Math.round(base),
      left: Math.round(left),
    },
  };
}
const ROOMY = new Map();
function roomy(D, r) {
  const key = r;
  let m = ROOMY.get(D);
  if (!m) ROOMY.set(D, (m = {}));
  if (m[key]) return m[key];
  const O = new Float32Array(D.length);
  for (let a = 0; a < 20; a++)
    for (let b = 0; b < 25; b++)
      for (let d = 0; d < 16; d++) {
        const v = D[(a * 25 + b) * 16 + d];
        if (!v) continue;
        for (let i = -r; i <= r; i++)
          for (let j = -r; j <= r; j++)
            for (let l = -r; l <= r; l++) {
              const x = a + i,
                y = b + j,
                z = d + l;
              if (x < 0 || y < 0 || z < 0 || x > 19 || y > 24 || z > 15 || Math.abs(i) + Math.abs(j) + Math.abs(l) > r)
                continue;
              const q = (x * 25 + y) * 16 + z;
              O[q] = Math.max(O[q], i || j || l ? 1 : v);
            }
      }
  return (m[key] = O);
}

export const LAYERS = [
  {
    name: 'hold back on the way to the handle',
    shots: ['work-2'],
    who: 'A',
    hand: 0,
    fit: (take, s) =>
      bendWay(take, s, {
        leave: false,
        rise: 0.3,
        stay: 0.8,
        fall: 0.8,
        least: 0.06,
        most: 0.07,
        from: 0.25,
        to: 0.9,
        way: (g) => mad(g.dors, g.n, 0.57),
      }),
  },
  {
    name: 'draw off the side handle',
    shots: ['work-2'],
    who: 'B',
    hand: 0,
    fit: (take, s) =>
      bendWay(take, s, {
        leave: true,
        pre: 0.2,
        post: 0.05,
        lead: 0.03,
        rise: 0.45,
        stay: 0.7,
        fall: 1.4,
        least: 0.08,
        most: 0.08,
        from: 0.25,
        to: 0.7,
        way: (g) => add(g.ax, mad(mul(g.n, 0.17), g.back, 0.46)),
      }),
  },
  {
    name: 'lift off the top handle',
    shots: ['work-2'],
    who: 'B',
    hand: 1,
    fit: (take, s) =>
      bendWay(take, s, {
        leave: true,
        pre: 0.2,
        post: 0.1,
        lead: 0.05,
        rise: 0.35,
        stay: 0.8,
        fall: 1.4,
        least: 0.05,
        most: 0.06,
        from: 0.3,
        to: 0.8,
        way: (g) => mad(mad(mul(g.n, 0.76), g.back, 0.4), g.ax, -0.4),
      }),
  },
  {
    name: 'ease clear of the bag',
    shots: ['wide'],
    who: 'C',
    hand: 0,
    fit(take, s) {
      if (!take.bag) return null;
      const pts = glovePoints(s, 'OPEN');
      let spec = { h: [0.21, 0.15, 0.13], round: 0.06 };
      try {
        spec = SOFT?.bagSpec?.('tool') || spec;
      } catch {}
      let worst = null;
      for (let t = 0; t <= take.end + 1e-6; t += 0.1) {
        const L = xmul(xinv(take.bag(t)), take.hand(s, t).H);
        let g = 9;
        for (const p of pts) g = Math.min(g, boxGap(xf(L, p), spec.h, spec.round ?? 0.06));
        if (!worst || g < worst.g) worst = { g, t, m: xf(L, [0, -0.1, 0]) };
      }
      if (worst.g > 0.06) return null;
      const ax = [0, 1, 2].sort((a, b) => Math.abs(worst.m[b]) / spec.h[b] - Math.abs(worst.m[a]) / spec.h[a])[0],
        dir = [0, 0, 0];
      dir[ax] = Math.sign(worst.m[ax]);
      const A = 0.025;
      return {
        at: (t) => {
          const e = glide(worst.t - 2.8, worst.t - 1.5, t);
          return e > 1e-4 ? { off: qrot(take.bag(t).q, mul(dir, A * e)) } : null;
        },
        info: { dir, near: +worst.t.toFixed(1) },
      };
    },
  },
  {
    name: 'turn about the handle to the open side',
    shots: ['wide'],
    who: 'C',
    hand: 1,
    fit(take, s) {
      const k = take.hold(s);
      if (!k || !take.bag) return null;
      const gap = bagShape('tool'),
        pts = glovePoints(s, 'SHUT');
      const F = [0.05, 0.4, 0.7, 0.85, 1].map((u) => {
        const t = u * take.end,
          S = take.sample(t);
        return { S, h: handOf(S, s), I: xinv(take.bag(t)) };
      });
      const sink = (f, H, el) => {
        let d = 0;
        const L = xmul(f.I, H);
        for (const p of pts) d = Math.max(d, -gap(xf(L, p)));
        for (const p of cuffPoints(H.p, el, 0.068)) d = Math.max(d, -gap(xf(f.I, p)));
        return d;
      };
      const was = Math.max(...F.map((f) => sink(f, f.h.H, xf(f.S.T, f.h.A.el))));
      if (was < 0.01) return null;
      const own = k.sol.seat,
        kind = own.kind,
        top = (SEATS[kind] || SEATS.strap).tilt + 38;
      const seats = [own];
      if (SEATS[kind])
        for (const d of [10, 20]) if (own.tilt + d <= top) seats.push(seatFor(kind, s, own.tilt + d, own.pitch, true));
      const move = (h, deg, sw, seat) => {
        const turn = qaxis(h.axis, deg * D2R);
        if (seat === own) return { turn, swivel: sw };
        const q = handOn(seat, s, h.axis, qrot(turn, h.up));
        return { H: { q, p: sub(h.p, qrot(q, seat.at)) }, seat, swivel: sw };
      };
      let best = null;
      const rate = (deg, sw, seat) => {
        let c = 0.3 * (deg / 30) ** 2 + 0.4 * ((seat.tilt - own.tilt) / 10) ** 2,
          d = 0,
          load = 0;
        for (const f of F) {
          const e = strainOf(f.S, s, f.h, move(f.h, deg, sw, seat));
          c += e.c / F.length;
          if (best && c > best.c) return;
          load = Math.max(load, e.a.load);
          d = Math.max(d, sink(f, e.H, e.el));
        }
        c += 40000 * d * d + 600 * d;
        if (!best || c < best.c) best = { c, deg, sw, seat, d, load };
      };
      for (const seat of seats)
        for (let deg = -120; deg <= 120; deg += 5) if (deg) for (let sw = -60; sw <= 60; sw += 15) rate(deg, sw, seat);
      const b = best;
      for (const a of [-2.5, 0, 2.5]) for (const q of [-7.5, 0, 7.5]) rate(b.deg + a, b.sw + q, b.seat);
      if (best.seat !== own) k.sol = { ...k.sol, seat: best.seat };
      const f = F[1],
        down = qrot(qinv(qmul(qaxis(f.h.axis, best.deg * D2R), f.h.H.q)), qrot(take.bag(0).q, [0, -1, 0]));
      return {
        at: (t, S, h) => move(h, best.deg, best.sw, best.seat),
        info: {
          turnDeg: best.deg,
          swivel: best.sw,
          tilt: best.seat.tilt,
          load: +best.load.toFixed(2),
          leftMm: Math.round(best.d * 1000),
        },
        touch: { on: 'soft.tool', t0: 0, t1: take.end, finger: bearing(s, f.h.at, down) },
      };
    },
  },
  {
    name: 'land on the rail clear of the standoff',
    shots: ['work-2'],
    who: 'C',
    hand: 1,
    fit(take, s) {
      const k = take.hold(s);
      if (!k || !take.rail || !(k.t0 > 1)) return null;
      const p = val(k.p, k.t0);
      let posts = [],
        a = take.rail.a,
        b = take.rail.b;
      try {
        const q = RAILS?.railPlan?.(take.L).find((q) => q.r.run === k.on && q.mids);
        if (q) {
          a = q.a;
          b = q.b;
          posts = q.mids.map((m) => m.x);
        }
      } catch {}
      const L = dist(a, b),
        ax = norm(sub(b, a)),
        x0 = dot(sub(p, a), ax),
        room = 0.13;
      const free = (x) => x > 0.16 && x < L - 0.16 && posts.every((q) => Math.abs(q - x) >= room - 1e-6);
      const F = [0.1, 0.5, 1].map((u) => {
          const S = take.sample(lerp(k.t0, take.end, u));
          return { S, h: handOf(S, s) };
        }),
        h = F[1].h;
      let best = free(x0) ? { c: 0, d: 0, sw: 0, rl: 0 } : null;
      if (!best)
        for (let d = 0.01; d <= 0.4; d += 0.01)
          for (const sg of [-1, 1]) {
            if (!free(x0 + sg * d)) continue;
            for (const sw of [-30, -15, 0, 15, 30])
              for (const rl of [-15, 0, 15]) {
                const m = { off: mul(ax, sg * d), swivel: sw, turn: qaxis(ax, rl * D2R) };
                const c = d * 20 + (rl / 15) ** 2 + F.reduce((a, f) => a + strainOf(f.S, s, f.h, m).c, 0) / 3;
                if (!best || c < best.c) best = { c, d: sg * d, sw, rl };
              }
          }
      best ||= { d: 0, sw: 0, rl: 0 };
      const off = mul(ax, best.d),
        r0 = k.t0 - (k.reach ?? 1),
        up = norm([0, p[1], p[2]]);
      if (best.d) k.p = add(p, off);
      const h1 = take.hand(s, k.t0 + 0.01),
        Q = { land: 0.1, c0: -0.15, shut: 0.4, sw: 25, li: -28, fl: -14, tip: -24, lift: 0.03, rel: 0.3 },
        land = k.t0 - Q.land,
        shut = Q.shut,
        c0 = k.t0 + Q.c0;
      take.perf.gloves = {
        ...(take.perf.gloves || {}),
        drive: (t, sd, inp) => {
          if (sd !== (s ? 'R' : 'L') || t < land - 0.8 || t > c0 + shut) return inp;
          const o = bell(land - 0.8, land - 0.4, c0, c0 + Q.rel, t);
          return {
            ...inp,
            ...(inp.hold ? { grip: smooth(c0, c0 + shut, t) } : {}),
            fingers: {
              ...(inp.fingers || {}),
              thumb: { swing: Q.sw * o, lift: Q.li * o, flex: Q.fl * o, tip: Q.tip * o },
            },
          };
        },
      };
      return {
        at: (t, S, g) => {
          const e = glide(r0, land, t);
          if (e <= 0) return null;
          let H = g.H;
          if (t < k.t0) {
            const u = glide(land - 1.2, land - 0.3, t),
              v = glide(land - 1.0, land, t),
              d = sub(g.H.p, h1.H.p),
              hi = dot(d, up);
            H = {
              q: qslerp(g.H.q, h1.H.q, u),
              p: mad(
                mad(h1.H.p, reject(d, up), 1 - u),
                up,
                hi * (1 - v) + Q.lift * bell(land - 1.2, land - 0.8, land - 0.8, land, t),
              ),
            };
          }
          const turn = qaxis(ax, best.rl * e * D2R),
            piv = xf(H, h1.at);
          return {
            H: { q: qmul(turn, H.q), p: add(add(piv, qrot(turn, sub(H.p, piv))), mul(off, e)) },
            swivel: best.sw * e,
          };
        },
        info: { slide: +best.d.toFixed(2), swivel: best.sw, turnDeg: best.rl, land: +land.toFixed(2) },
        touch: {
          on: `ship-rails-${k.on}-0`,
          t0: k.t0,
          t1: take.end,
          finger: bearing(s, h.at, qrot(qinv(h.H.q), mul(up, -1))),
        },
      };
    },
  },
];
/*                                                      */
export const repair = (perf, shot, who, env) => layer(perf, shot, who, LAYERS, env);
