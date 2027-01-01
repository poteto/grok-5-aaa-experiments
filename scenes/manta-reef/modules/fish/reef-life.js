import { cutOf } from '../../scene/b-cut.js';
import { canopy } from './xtr-canopy.js';
import { bigSchools } from './reef-schools.js';
import { turn, byKey } from './playback.js';
import { CROSS_CASTS, SHOAL_CASTS, oval, overReef, settle, extentOf, bakeShoal } from './reef-shoals.js';

export const KNOBS = {
  total: 6300,
  offView: 0.3,
  crossings: 2,
  crossN: 1.0,
  features: 0,
  station: 150,
  busy: 6,
  schools: {},
  gap: 0.5,
  reach: 4.0,
  lens: 3.5,
  far: 26,
  size: 1.0,
  spread: 1.0,
  loosen: 1.4,
  seed: 7,
  pxMost: 58,
};

const TAU = Math.PI * 2,
  ASP = 16 / 9,
  HZ = 8,
  CH = 10;
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const within = (a, b, R) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2],
    d = x * x + y * y + z * z,
    R2 = R * R;
  return R > 0 && d < R2 * 0.9999 ? true : R > 0 && d > R2 * 1.0001 ? false : Math.hypot(x, y, z) < R;
};
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function rng(seed) {
  let s = Math.imul(seed + 11, 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  return f;
}
const gauss = (r) => cl((r() + r() + r() + r() - 2) * 1.73, -2.4, 2.4);

const KINDS = {
  anthias: {
    sp: [
      [1, 0.9, 0.15, [0.02, 0.5]],
      [2, 0.1, 0.17, [0, 0.9]],
    ],
    n: [40, 100],
    off: [1.0, 1.8],
    ext: [1.6, 1.1, 0.85],
    mode: 'hover',
    share: 0.36,
    view: [4.5, 13],
    wall: 0.4,
    shelter: 0.6,
    wander: 0.2,
  },
  chromis: {
    sp: [[3, 1, 0.13, [0, 0.95]]],
    n: [36, 80],
    off: [0.7, 1.2],
    ext: [1.4, 1.0, 0.6],
    mode: 'hover',
    share: 0.2,
    view: [4.5, 11],
    wall: 0.2,
    shelter: 0.65,
    wander: 0.16,
  },
  damsel: {
    sp: [[6, 1, 0.13, [0.05, 0.45]]],
    n: [20, 44],
    off: [0.6, 1.0],
    ext: [1.3, 1.0, 0.45],
    mode: 'hover',
    share: 0.05,
    view: [4.5, 11],
    wall: 0.25,
    shelter: 0.6,
    wander: 0.18,
  },
  snapper: {
    sp: [[7, 1, 0.24, [0.1, 0.9]]],
    n: [14, 32],
    off: [1.0, 1.8],
    ext: [1.8, 1.3, 0.75],
    mode: 'hover',
    share: 0.06,
    view: [8, 17],
    wall: 0.6,
    shelter: 0.15,
    wander: 0.25,
  },
  fusilier: {
    sp: [[0, 1, 0.24, [0.02, 0.78]]],
    n: [40, 90],
    off: [1.5, 2.4],
    ext: [2.0, 1.1, 0.7],
    mode: 'roam',
    roam: [2.8, 1.4],
    speed: 0.7,
    share: 0.3,
    view: [8, 20],
    wall: 0.6,
    shelter: 0.2,
    wander: 0.25,
  },
  jack: {
    sp: [[4, 1, 0.4, [0.1, 0.95]]],
    n: [6, 12],
    off: [2.6, 3.6],
    ext: [2.0, 1.2, 0.7],
    mode: 'roam',
    roam: [4, 2],
    speed: 0.8,
    share: 0.012,
    view: [13, 24],
    wall: 0.5,
    shelter: 0.1,
    wander: 0.25,
  },
  roamer: {
    sp: [
      [11, 0.5, 0.27, [0, 0.9]],
      [10, 0.3, 0.36, [0, 0.9]],
      [9, 0.2, 0.28, [0, 0.9]],
    ],
    n: [1, 3],
    off: [1.1, 1.6],
    ext: [0.6, 0.5, 0.2],
    mode: 'roam',
    roam: [2.2, 1.0],
    speed: 0.35,
    share: 0.006,
    view: [7, 14],
    wall: 0.3,
    shelter: 0.3,
    wander: 0.15,
    one: true,
  },
  cross: { sp: [[0, 1, 0.3, [0, 1]]], mode: 'roam' },
  shoal: { sp: [[0, 1, 0.3, [0, 1]]], mode: 'roam' },
  head: {
    sp: [
      [1, 0.9, 0.17, [0, 0.3]],
      [2, 0.1, 0.19, [0, 0.9]],
    ],
    ext: [1.4, 1.0, 0.8],
    mode: 'hover',
    shelter: 1,
    wander: 0.16,
  },
  cloud: { sp: [[6, 1, 0.19, [0.6, 0.98]]], mode: 'hover', shelter: 0.25, wander: 0.2 },
};

const PROF = [
  [1, 1.9, 2.5, 0.4, 0.3, 0.9],
  [0, 1.9, 3.0, 0.9, 0.12, 1.2],
  [0, 1.9, 2.6, 0.9, 0.12, 1.2],
  [0, 1.9, 3.2, 0.95, 0.06, 1.2],
  [1, 1.2, 1.5, 0.35, 0.15, 1.0],
  [0, 1.9, 3.5, 1.0, 0.08, 1.2],
  [0, 1.9, 3.0, 0.95, 0.06, 1.2],
  [0, 1.9, 2.0, 0.6, 0.1, 1.0],
  [2, 1.1, 1.3, 0.6, 0.25, 1.0],
  [2, 1.3, 1.8, 0.8, 0.2, 1.1],
  [2, 1.3, 2.4, 1.0, 0.25, 1.1],
  [2, 1.5, 2.6, 0.9, 0.25, 1.1],
];

function viewFrom(c) {
  const d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
    l = Math.hypot(...d) || 1,
    f = d.map((v) => v / l);
  const hl = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / hl, 0, f[0] / hl];
  return {
    p: Array.from(c.position),
    f,
    r,
    u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
    ty: Math.tan(((c.fovY || 52) * Math.PI) / 360),
  };
}
function proj(v, x, y, z, o) {
  const ex = x - v.p[0],
    ey = y - v.p[1],
    ez = z - v.p[2],
    q = ex * v.f[0] + ey * v.f[1] + ez * v.f[2],
    k = 1 / (Math.max(q, 0.05) * v.ty);
  o[0] = (ex * v.r[0] + ey * v.r[1] + ez * v.r[2]) * k;
  o[1] = (ex * v.u[0] + ey * v.u[1] + ez * v.u[2]) * k;
  o[2] = q;
  return o;
}

function survey(ctx) {
  const cut = cutOf(ctx),
    S = ctx.shared,
    T = cut.duration || ctx.layout.DURATION || 36,
    sea = cut.sea ?? 8;
  const C = canopy(ctx),
    land = cut.canyon;
  const inC = (x, z) =>
    x > C.x0 + 0.5 && z > C.z0 + 0.5 && x < C.x0 + C.nx * C.cell - 0.5 && z < C.z0 + C.nz * C.cell - 0.5;
  const rock = land.rock;
  const top = (x, z) => (inC(x, z) ? C.top(x, z) : land.topAt(x, z));
  const soft = (x, z) => (inC(x, z) ? C.soft(x, z) : land.topAt(x, z));
  const free = (x, y, z) => Math.min(rock(x, y, z), y - top(x, z), sea - 1.5 - y);
  const grad = (x, y, z) => {
    const e = 0.6,
      g = [
        free(x + e, y, z) - free(x - e, y, z),
        free(x, y + e, z) - free(x, y - e, z),
        free(x, y, z + e) - free(x, y, z - e),
      ];
    const l = Math.hypot(g[0], g[1], g[2]);
    return l < 1e-4 ? [0, 1, 0] : g.map((v) => v / l);
  };
  const broad = (x, y, z) => {
    const e = 2.2,
      f = (a, b, c) => Math.min(rock(a, b, c), cl(b - soft(a, c), -3, 4));
    let g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
    const sx = soft(x + e, z) - soft(x - e, z),
      sz = soft(x, z + e) - soft(x, z - e);
    if (y - soft(x, z) < rock(x, y, z)) g = [-sx, 2 * e, -sz];
    const l = Math.hypot(g[0], g[1], g[2]);
    return l < 1e-4 ? [0, 1, 0] : g.map((v) => v / l);
  };
  const cast = (o, d, max) => {
    let s = 0.3;
    for (let i = 0; i < 90 && s < max; i++) {
      const x = o[0] + d[0] * s,
        y = o[1] + d[1] * s,
        z = o[2] + d[2] * s;
      if (y > sea - 1) return null;
      const f = Math.min(rock(x, y, z), y - top(x, z));
      if (f < 0.12) return [x, y, z, s];
      s += cl(f * 0.6, 0.15, 1.5);
    }
    return null;
  };
  const hidden = (c, x, y, z) => {
    if (land.blocked(c, [x, y, z])) return true;
    const n = Math.ceil(Math.hypot(x - c[0], z - c[2]) / 0.8);
    for (let i = 1; i < n - 1; i++) {
      const u = i / n;
      if (c[1] + (y - c[1]) * u < top(c[0] + (x - c[0]) * u, c[2] + (z - c[2]) * u) - 0.15) return true;
    }
    return false;
  };
  const BH = 10,
    NB = Math.round(T * BH) + 1,
    tc = (t) => cl(t, 0, T - 0.02);
  const nb = cut.bodies(0).length;
  const bodies = Array.from({ length: nb }, (_, b) => ({
    b,
    span: 3.6,
    P: new Float32Array(NB * 3),
    V: new Float32Array(NB * 3),
    U: new Float32Array(NB * 3),
    F: new Float32Array(NB * 3),
  }));
  for (let k = 0; k < NB; k++) {
    const B = cut.bodies(tc(k / BH));
    for (let b = 0; b < nb; b++) {
      const q = B[b] || B[0],
        o = bodies[b];
      o.span = q.span || 3.6;
      o.P.set(q.pos, k * 3);
      o.U.set(q.up || [0, 1, 0], k * 3);
      o.F.set(q.fwd || [0, 0, -1], k * 3);
      o.V.set(q.vel || [0, 0, 0], k * 3);
    }
  }
  for (const o of bodies)
    for (let k = 0; k < NB; k++) {
      const a = Math.max(0, k - 3) * 3,
        c = Math.min(NB - 1, k + 3) * 3,
        h = (c - a) / 3 / BH;
      const v = [0, 1, 2].map((i) => (o.P[c + i] - o.P[a + i]) / h);
      if (Math.hypot(...v) < 8) o.V.set(v, k * 3);
    }
  const at = (b, t) => {
    const k = cl(Math.round(t * BH), 0, NB - 1) * 3,
      o = bodies[b];
    return {
      p: [o.P[k], o.P[k + 1], o.P[k + 2]],
      v: [o.V[k], o.V[k + 1], o.V[k + 2]],
      u: [o.U[k], o.U[k + 1], o.U[k + 2]],
      f: [o.F[k], o.F[k + 1], o.F[k + 2]],
      span: o.span,
    };
  };
  const shots = (cut.shots && cut.shots.length ? cut.shots : [{ start: 0, end: T }]).map((s, i) => ({
    i,
    t0: s.start,
    t1: s.end,
  }));
  const shotAt = (t) => shots.find((s) => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
  const views = [],
    q = [0, 0, 0];
  for (let i = 0; i < Math.round(T * 4); i++) {
    const t = i / 4 + 0.01,
      v = viewFrom(cut.camera(tc(t)));
    v.t = t;
    v.shot = shotAt(t).i;
    v.m = null;
    v.all = [];
    for (let b = 0; b < nb; b++) {
      const m = at(b, t),
        R = m.span * 0.5,
        c = proj(v, ...m.p, [0, 0, 0]);
      if (c[2] > 1) {
        const l = [
          m.u[1] * m.f[2] - m.u[2] * m.f[1],
          m.u[2] * m.f[0] - m.u[0] * m.f[2],
          m.u[0] * m.f[1] - m.u[1] * m.f[0],
        ];
        let x0 = c[0],
          x1 = c[0],
          y0 = c[1],
          y1 = c[1];
        for (const [a, e, h] of [
          [1, 0, 0],
          [-1, 0, 0],
          [0.7, 0, 0.35],
          [-0.7, 0, 0.35],
          [0.7, 0, -0.35],
          [-0.7, 0, -0.35],
          [0, 0.6, 0],
          [0, -0.6, 0],
          [0, 0, 0.3],
          [0, 0, -0.3],
        ]) {
          proj(
            v,
            m.p[0] + (l[0] * a + m.f[0] * e + m.u[0] * h) * R,
            m.p[1] + (l[1] * a + m.f[1] * e + m.u[1] * h) * R,
            m.p[2] + (l[2] * a + m.f[2] * e + m.u[2] * h) * R,
            q,
          );
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          y0 = Math.min(y0, q[1]);
          y1 = Math.max(y1, q[1]);
        }
        if (Math.abs(c[0]) < ASP + 0.8 && Math.abs(c[1]) < 1.8) {
          const e = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, z: c[2] };
          if (!b) v.m = e;
          else if (c[2] < 30) v.all.push(e);
        }
      }
    }
    views.push(v);
  }
  const view = (t) => views[cl(Math.floor(t * 4), 0, views.length - 1)];
  const lensD = (x, y, z) => {
    let d = 1e9;
    for (const v of views) {
      const e = (x - v.p[0]) ** 2 + (y - v.p[1]) ** 2 + (z - v.p[2]) ** 2;
      if (e < d) d = e;
    }
    return Math.sqrt(d);
  };
  const lensSeen = (x, y, z) => {
    let d = 1e9;
    for (const v of views) {
      const ex = x - v.p[0],
        ey = y - v.p[1],
        ez = z - v.p[2];
      let e = ex * ex + ey * ey + ez * ez;
      if (e >= d) continue;
      if (ex * v.f[0] + ey * v.f[1] + ez * v.f[2] < -1.5) e *= 2.5;
      if (e < d) d = e;
    }
    return Math.sqrt(d);
  };
  const covers = (x, y, z, r, step = 2) => {
    let n = 0;
    for (let i = 0; i < views.length; i += step) {
      const v = views[i],
        m = v.m;
      if (!m) continue;
      proj(v, x, y, z, q);
      if (q[2] < 0.5 || q[2] > m.z - 0.3) continue;
      const rr = r / (q[2] * v.ty);
      if (Math.abs(q[0] - m.x) < m.rx + rr && Math.abs(q[1] - m.y) < m.ry + rr) n += step;
    }
    return n / 4;
  };
  const passD = (x, y, z) => {
    let d = 1e9;
    for (const o of bodies)
      for (let k = 0; k < NB; k += 3) {
        const e = (x - o.P[k * 3]) ** 2 + ((y - o.P[k * 3 + 1]) * 1.5) ** 2 + (z - o.P[k * 3 + 2]) ** 2;
        if (e < d) d = e;
      }
    return Math.sqrt(d);
  };
  let ylo = 1e9,
    yhi = -1e9;
  for (const o of bodies)
    for (let k = 0; k < NB; k += 5) {
      ylo = Math.min(ylo, o.P[k * 3 + 1]);
      yhi = Math.max(yhi, o.P[k * 3 + 1]);
    }
  for (const v of views) {
    ylo = Math.min(ylo, v.p[1]);
    yhi = Math.max(yhi, v.p[1]);
  }
  const cur = cut.current || [0, 0, -0.3],
    cl_ = Math.hypot(cur[0], cur[2]);
  const face = cl_ > 1e-3 ? Math.atan2(-cur[0], -cur[2]) : 0;
  const surge = S.physics && S.physics.surge && S.physics.surge.dispAt ? S.physics.surge : null;
  const stations = stationsOf(cut)
    .filter((e) => Number.isFinite(e.t))
    .map((e) => ({ pos: [e.pos[0], e.pos[1] + 2, e.pos[2]], t0: e.t0 ?? e.t - 3, t1: e.t1 ?? e.t + 3 }));
  return {
    ctx,
    stations,
    cut,
    T,
    sea,
    C,
    top,
    soft,
    free,
    rock,
    grad,
    broad,
    cast,
    hidden,
    bodies,
    BH,
    NB,
    at,
    shots,
    shotAt,
    views,
    view,
    lensD,
    lensSeen,
    covers,
    passD,
    face,
    cur,
    surge,
    ylo,
    yhi,
  };
}

function nearest(W, p, max = 9, n = 12) {
  let best = null;
  const h = p[1] - W.top(p[0], p[2]);
  if (h < max) best = [p[0], p[1] - h, p[2], h];
  for (let i = 0; i < n; i++)
    for (const el of [0, -0.6]) {
      const a = (i / n) * TAU,
        c = Math.cos(el),
        hit = W.cast(p, [Math.cos(a) * c, Math.sin(el), Math.sin(a) * c], best ? best[3] : max);
      if (hit && (!best || hit[3] < best[3])) best = hit;
    }
  return best;
}
const travel = (m) => {
  const sp = Math.hypot(...m.v),
    d = sp > 0.2 ? m.v.map((v) => v / sp) : norm(m.f);
  const l = norm([d[2], 0, -d[0]]);
  return { d, l, u: cross3(d, l) };
};

const stationsOf = (cut) =>
  (cut.events || []).filter((e) => e && /station/.test(e.kind || e.id || '') && e.pos && e.pos.length >= 3);

function backdrop(W, v, p) {
  const d = [p[0] - v.p[0], p[1] - v.p[1], p[2] - v.p[2]],
    l = Math.hypot(...d) || 1;
  const e = [d[0] / l, d[1] / l, d[2] / l];
  for (let s = 1; s < 45; s += s < 12 ? 1 : 2.5) {
    const x = p[0] + e[0] * s,
      y = p[1] + e[1] * s,
      z = p[2] + e[2] * s;
    if (y > W.sea) return 1;
    if (y < W.top(x, z) + 0.3 || W.rock(x, y, z) < 0.3) return 0.75 * ss(4, 45, s);
  }
  return 1;
}
const inFrame = (q, m = 0.85) => q[2] > 1 && Math.abs(q[0]) < ASP * m && Math.abs(q[1]) < m;

function fitView(W, K, O, base, NK, L, sp, skip) {
  const small = sp === 1 || sp === 2 || sp === 3 || sp === 6,
    cap = K.pxMost * (small ? 0.62 : sp >= 8 || sp === 4 ? 0.85 : 1.05),
    q = [0, 0, 0];
  let over = 0,
    most = 0,
    second = 0;
  for (let k = 0; k < NK; k += 2) {
    const t = k / HZ,
      v = W.view(t),
      o = base + k * CH;
    proj(v, O[o], O[o + 1], O[o + 2], q);
    if (q[2] < 0.3 || Math.abs(q[0]) > ASP || Math.abs(q[1]) > 1) continue;
    const px = (L * 540) / (q[2] * v.ty);
    if (px > most) {
      second = most;
      most = px;
    } else if (px > second) second = px;
    if (px < 26 || (skip && Math.abs(t - skip.t) < 3)) continue;
    for (const m of v.all)
      if (q[2] < m.z - 1.5 && ((q[0] - m.x) / (m.rx + 0.02)) ** 2 + ((q[1] - m.y) / (m.ry + 0.02)) ** 2 < 0.9) {
        over++;
        break;
      }
  }
  if (over > (sp >= 8 || sp === 4 ? 0 : 2)) return 0;
  if (second <= cap) return L;
  const k = cap / second;
  if (small) return k < 0.55 ? 0 : L * Math.max(k, 0.7);
  return k < (skip ? 0.6 : 0.72) ? 0 : L * Math.max(k, 0.8);
}

function pickCrossings(W, K) {
  const { cut, T, bodies } = W,
    q = [0, 0, 0],
    cand = [];
  const marks = (cut.events || []).filter(
    (e) => e && (e.kind === 'part' || /^part/.test(e.id || '') || /^part/.test(e.kind || '')) && Number.isFinite(e.t),
  );
  const stations = stationsOf(cut);
  for (const ease of [0, 1]) {
    if (cand.length) break;
    for (const o of bodies)
      for (let t = 1.0; t < T - 1.0; t += 0.5) {
        const s = W.shotAt(t),
          len = s.t1 - s.t0;
        if (
          t - s.t0 < Math.min(ease ? 1.5 : 3, len * (ease ? 0.25 : 0.4)) ||
          s.t1 - t < Math.min(ease ? 1 : 2.2, len * 0.28)
        )
          continue;
        const m = W.at(o.b, t),
          sp = Math.hypot(...m.v);
        if (sp < (ease ? 0.3 : 0.6)) continue;
        const v = W.view(t);
        proj(v, ...m.p, q);
        if (
          q[2] < (ease ? 3.5 : 4.5) ||
          q[2] > (ease ? 22 : 15) ||
          Math.abs(q[0]) > (ease ? 1.5 : 1.0) ||
          q[1] > (ease ? 0.8 : 0.5) ||
          q[1] < -0.65
        )
          continue;
        if (W.hidden(v.p, ...m.p)) continue;
        if (
          !ease &&
          stations.some(
            (e) =>
              dist(e.pos, m.p) < 5 || (Number.isFinite(e.t) && t > (e.t0 ?? e.t - 3) - 2 && t < (e.t1 ?? e.t + 3) + 2),
          )
        )
          continue;
        let held = 0;
        for (const dt of [-2, -1, 1, 2]) {
          const w = W.view(t + dt),
            e = proj(w, ...m.p, [0, 0, 0]);
          if (w.shot === v.shot && e[2] > 3.5 && inFrame(e, 0.9)) held++;
        }
        if (held < (ease ? 1 : 3)) continue;
        const n = nearest(W, m.p, 10) || [
          m.p[0],
          W.top(m.p[0], m.p[2]),
          m.p[2],
          Math.max(10, m.p[1] - W.top(m.p[0], m.p[2])),
        ];
        const d = norm([m.p[0] - v.p[0], m.p[1] - v.p[1], m.p[2] - v.p[2]]);
        const side = 1 - Math.abs(dot(d, m.v) / sp);
        let sc =
          -1.5 * (1 - ss(2.0, 3.5, s.t1 - t)) +
          1.5 * (1 - ss(3, 10, n[3])) +
          1.0 * side +
          0.4 * held +
          1.8 * (1 - ss(9, 14, q[2])) -
          2.0 * (1 - ss(4.6, 6, q[2])) +
          (o.b === 0 ? 2.2 : 0) +
          0.5 * ss(0.7, 1.3, sp);
        for (const dy of [-1.3, 0, 1.2]) sc += 0.9 * backdrop(W, v, [m.p[0], m.p[1] + dy, m.p[2]]);
        sc -= (1.5 * Math.abs(q[0])) / ASP + 2.0 * ss(0.15, 0.5, q[1]);
        sc -= 3 * Math.max(0, q[1] + 1.6 / (q[2] * v.ty) - 0.9);
        sc -= 1.5 * (1 - ss(1.2, 2.5, m.p[1] - W.top(m.p[0], m.p[2])));
        let stir = 0;
        for (const b of bodies)
          for (let e = -7; e <= 3; e += 0.5) {
            if (t + e < 0 || t + e > T || (b === o && Math.abs(e) < 3.5)) continue;
            const dd = dist(W.at(b.b, t + e).p, m.p);
            stir = Math.max(stir, (1 - ss(2.5, 5, dd)) * (e < 0 ? 1 : 0.5));
          }
        sc -= 2.5 * stir;
        const here = proj(v, ...m.p, [0, 0, 0]),
          k = here[2] * v.ty;
        let crowd = 0;
        for (const b of bodies)
          if (b !== o) {
            const e = proj(v, ...W.at(b.b, t).p, [0, 0, 0]);
            if (e[2] > 1 && e[2] < here[2] + 8)
              crowd = Math.max(crowd, 1 - ss(1.5, 4, Math.hypot((e[0] - here[0]) * k, (e[1] - here[1]) * k * 1.3)));
          }
        sc -= 2.0 * crowd + 1.5 * ss(0.45, 0.65, d[1]) + 2.0 * (1 - ss(0.15, 0.5, side));
        const a0 = W.at(o.b, t - 2).p,
          a1 = W.at(o.b, t + 2).p;
        sc += 0.8 * ss(0.6, 0.95, dist(a0, a1) / (4 * sp));
        let mark = null;
        for (const e of marks)
          if ((e.body || 0) === o.b && Math.abs(e.t - t) < 2.5) {
            sc += 1.2 * (1 - Math.abs(e.t - t) / 2.5);
            mark = e.id || 'part';
          }
        cand.push({ b: o.b, t, m, n, sc, mark, shot: s.i, v, d });
      }
  }
  cand.sort((a, b) => b.sc - a.sc);
  return cand;
}

function guideCost(W, K, path, t0, body, ext) {
  let cost = 0;
  const q = [0, 0, 0];
  for (let t = 0; t <= W.T; t += 0.75) {
    const p = path(t),
      v = W.view(t),
      dt = Math.abs(t - t0);
    for (const e of W.stations)
      if (t > e.t0 - 4 && t < e.t1 + 2) {
        const dd = dist(p, e.pos);
        if (dd < 7) cost += 7 - dd;
      }
    const fr = W.free(p[0], p[1], p[2]);
    if (fr < ext[1] + 0.6) cost += 6 * (ext[1] + 0.6 - fr) + 1;
    for (let k = 0; k < 4; k++) {
      const x = p[0] + 2.2 * Math.cos(k * 1.571 + 0.4),
        z = p[2] + 2.2 * Math.sin(k * 1.571 + 0.4),
        e = W.free(x, p[1] - 0.3, z);
      if (e < 0.2) cost += 1.5 + Math.min(3, -e);
    }
    const dc = dist(p, v.p),
      keep = Math.max(K.lens + 0.5, 4) + ext[0] * (dt > 3.5 ? 0.5 : 0.2);
    proj(v, ...p, q);
    if (dc < keep) cost += (keep - dc) * (q[2] > 0.5 ? (dt > 3.5 ? 6 : 3) : 1.5) + 0.5;
    if (dt > 3.5) {
      for (const o of W.bodies) {
        const dd = dist(W.at(o.b, t).p, p);
        if (dd < 4) cost += (4 - dd) * 0.8;
      }
      const m = v.m;
      if (m && q[2] > 0.5 && q[2] < m.z) {
        const rr = ext[0] / (q[2] * v.ty);
        if (Math.abs(q[0] - m.x) < m.rx + rr * 0.6 && Math.abs(q[1] - m.y) < m.ry + rr * 0.4) cost += 3;
      }
      if (
        body >= 0 &&
        m &&
        inFrame(q, 1.1) &&
        q[2] < m.z + 20 &&
        Math.hypot((q[0] - m.x) / (m.rx + 0.3), (q[1] - m.y) / (Math.min(m.ry, 0.5) + 0.35)) < 1
      )
        cost += 2;
      if (body >= 0 && inFrame(q, 1.1))
        cost +=
          (q[2] < 9 ? 0.8 : 0.1) +
          (q[1] > 0.5 ? 1.0 : 0) +
          (W.crossAt && q[2] < 14 && W.crossAt.some((c) => Math.abs(c - t) < 3) ? 2.5 : 0);
    } else if (body >= 0)
      for (const o of W.bodies)
        if (o.b !== body) {
          const dd = dist(W.at(o.b, t).p, p);
          if (dd < 3.5) cost += (3.5 - dd) * 1.5;
        }
  }
  return cost * 0.75;
}

function crossGuide(W, K, c, C, ext) {
  const f = norm([c.m.v[0], 0, c.m.v[2]]),
    r = c.v.r,
    away = norm([c.d[0], 0, c.d[2]]),
    at = [c.m.p[0] + away[0] * 0.8, c.m.p[1] + C.dy, c.m.p[2] + away[2] * 0.8],
    q = [0, 0, 0],
    speed = 0.65;
  let best = null;
  const depth = proj(c.v, ...at, q)[2];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      h = [Math.cos(a), 0, Math.sin(a)];
    const cr = (Math.acos(cl(-(h[0] * f[0] + h[2] * f[2]), -1, 1)) * 180) / Math.PI,
      across = Math.abs(h[0] * r[0] + h[2] * r[2]);
    if (across < 0.6) continue;
    const pre =
      6 * (across > 0.92 ? 1 - 30 * (across - 0.92) ** 2 : Math.max(0, 1 - 8 * (across - 0.92) ** 2)) -
      0.2 * Math.abs(cr - C.cross) -
      0.6 * Math.max(0, 45 - cr) -
      0.3 * Math.max(0, cr - 110);
    for (const s of [1, -1])
      for (const [L, R] of [
        [2.2, 2.5],
        [1.5, 2.2],
        [3, 3],
      ]) {
        const path = settle(W, overReef(W, oval(at, h, s, L, R, speed, c.t, -0.5), ext[1] + 0.8), c.t);
        let sc = pre - 8 * Math.abs(path(c.t)[1] - at[1]) - 2 * path.lift + 1.0 * L;
        for (const d of [-2.5, -1.5, 1.5, 2.5]) {
          const w = W.view(c.t + d),
            p = path(c.t + d);
          proj(w, ...p, q);
          sc +=
            w.shot === c.shot && inFrame(q, 0.85)
              ? 3 - 5 * Math.max(0, q[1] - 0.3) - 3 * Math.max(0, depth - 0.5 - q[2])
              : -3;
        }
        for (const d of [-2, -1, -0.5, 0.5, 1, 2]) {
          const w = W.view(c.t + d);
          if (w.shot !== c.shot) continue;
          const zm = proj(w, ...W.at(c.b, c.t + d).p, q)[2];
          sc -= 1.5 * Math.max(0, zm - proj(w, ...path(c.t + d), q)[2]);
        }
        if (best && sc < best.sc) continue;
        sc -= guideCost(W, K, path, c.t, c.b, ext);
        if (!best || sc > best.sc) best = { sc, path, speed, cr };
      }
  }
  return best;
}

function bodyPrint(v, m) {
  const R = m.span * 0.5,
    c = proj(v, ...m.p, [0, 0, 0]),
    l = cross3(m.u, m.f),
    pts = [];
  const put = (a, e, h) =>
    pts.push(
      proj(
        v,
        m.p[0] + (l[0] * a + m.f[0] * e + m.u[0] * h) * R,
        m.p[1] + (l[1] * a + m.f[1] * e + m.u[1] * h) * R,
        m.p[2] + (l[2] * a + m.f[2] * e + m.u[2] * h) * R,
        [0, 0, 0],
      ),
    );
  for (let a = -0.9; a <= 0.91; a += 0.15) {
    const A = Math.abs(a);
    for (let e = -0.4; e <= 0.41; e += 0.2) if (Math.abs(e) <= 0.5 * (1 - A) + 0.08) put(a, e, 0);
    if (A > 0.3) {
      put(a * 0.95, -0.05, 0.3 * A);
      put(a * 0.95, -0.05, -0.18 * A);
    }
  }
  put(0, 0.55, 0);
  put(0.15, 0.5, 0.08);
  put(-0.15, 0.5, 0.08);
  put(0, 0, -0.15);
  put(0, 0.1, 0.15);
  const k = R / (Math.max(c[2], 0.5) * v.ty);
  return { c, pts, rad: 0.15 * k, reach: 1.25 * k };
}

function edgesOf(B) {
  const M = 10;
  let x0 = 1e9,
    x1 = -1e9;
  for (const s of B.pts) {
    x0 = Math.min(x0, s[0]);
    x1 = Math.max(x1, s[0]);
  }
  x0 -= B.rad * 0.6;
  x1 += B.rad * 0.6;
  const wd = Math.max(1e-3, x1 - x0),
    lo = new Float32Array(M).fill(1e9),
    hi = new Float32Array(M).fill(-1e9);
  for (const s of B.pts)
    for (let i = 0; i < M; i++) {
      const x = x0 + ((i + 0.5) / M) * wd;
      if (Math.abs(s[0] - x) < B.rad + wd / M / 2) {
        lo[i] = Math.min(lo[i], s[1] - B.rad);
        hi[i] = Math.max(hi[i], s[1] + B.rad);
      }
    }
  for (let i = 0; i < M; i++)
    if (lo[i] > 1e8) {
      lo[i] = B.c[1];
      hi[i] = B.c[1];
    }
  return { M, x0, wd, lo, hi };
}
const onBody = (B, q) =>
  q[2] > 0.3 &&
  q[2] < B.c[2] + 1.0 &&
  Math.abs(q[0] - B.c[0]) < B.reach &&
  Math.abs(q[1] - B.c[1]) < B.reach &&
  B.pts.some((s) => Math.hypot(s[0] - q[0], s[1] - q[1]) < B.rad);

function sieveCross(W, c, sim) {
  const o = new Float32Array(12),
    q = [0, 0, 0];
  let up = 0,
    seenUp = 0,
    seen = 0,
    near = 0,
    cover = 0,
    lag = 0;
  const ts = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].map((d) => {
    const t = cl(c.t + d, 0, W.T);
    return { d, t, m: W.at(c.b, t), v: W.view(t), x: 0 };
  });
  for (const e of ts) {
    e.B = bodyPrint(e.v, e.m);
    e.q = e.B.c;
  }
  for (let i = 0; i < sim.count; i++) {
    let bd = 1e9,
      bu = 0;
    for (const e of ts) {
      sim.sample(i, e.t, o);
      const x = o[0] - e.m.p[0],
        y = o[1] - e.m.p[1],
        z = o[2] - e.m.p[2],
        dd = Math.hypot(x, y, z);
      if (dd < bd) {
        bd = dd;
        bu = x * e.m.u[0] + y * e.m.u[1] + z * e.m.u[2];
      }
      proj(e.v, o[0], o[1], o[2], q);
      if (onBody(e.B, q)) cover += 0.25;
      if (Math.abs(e.d) <= 1) {
        const gx = (q[0] - e.q[0]) * e.q[2] * e.v.ty,
          gy = (q[1] - e.q[1]) * e.q[2] * e.v.ty;
        e.x += gx / sim.count;
        near += 0.2 * Math.exp(-Math.hypot(gx, gy) / 2.5);
        if (Math.abs(e.d) <= 0.5 && Math.abs(gx) < 3) {
          seen++;
          if (gy > 0) seenUp++;
        }
      }
    }
    if (bu > 0) up++;
  }
  const n = sim.count;
  for (const e of ts) if (Math.abs(e.d) <= 0.5) lag += Math.abs(e.x) / 3;
  const share = seen > n * 0.5 ? 0.4 * (up / n) + 0.6 * (seenUp / seen) : up / n;
  return {
    up: share,
    near: near / n,
    lag,
    merit: 1.5 - 5 * Math.abs(share - 0.5) + 3 * (near / n) - 6 * (cover / n) - 0.5 * Math.max(0, lag - 0.4),
  };
}

function bakeCross(W, K, c, C, n, L, seed, tries) {
  const g = c.g,
    o = new Float32Array(12);
  let lead = 0,
    best = null,
    bias = 0,
    lift = 0;
  for (let k = 0; k < tries || (tries > 1 && k < tries + 2 && Math.abs(best.j.up - 0.5) > 0.12); k++) {
    const sh = lead,
      up = lift,
      path = (t) => {
        const p = g.path(t + sh);
        p[1] += up;
        return p;
      };
    const sim = bakeShoal(W, C, {
      n,
      L,
      path,
      speed: g.speed,
      seed: seed + (k >> 1),
      bias,
      first: c.b,
      hz: HZ,
      focus: [[c.t, ...path(c.t)]],
    });
    const j = sieveCross(W, c, sim);
    if (!best || j.merit > best.j.merit) best = { sim, j };
    bias = cl(bias + (0.5 - j.up) * 1.5, -1, 1);
    if (Math.abs(j.up - 0.5) > 0.05) lift = cl(lift + (0.5 - j.up) * 2, -0.4, 0.5);
    if (j.merit > 2.8) break;
    let off = 0,
      cnt = 0;
    for (let d = -6; d <= -1; d += 1) {
      const tb = c.t + d;
      if (tb < 0) continue;
      const ce = [0, 0];
      for (let i = 0; i < n; i++) {
        sim.sample(i, tb, o);
        ce[0] += o[0] / n;
        ce[1] += o[2] / n;
      }
      const a = g.path(tb),
        b = g.path(tb + 0.5),
        e = norm([b[0] - a[0], 0, b[2] - a[2]]);
      off += (ce[0] - a[0]) * e[0] + (ce[1] - a[2]) * e[2];
      cnt++;
    }
    if (cnt) lead = cl(sh - (0.7 * off) / cnt / g.speed, -1.5, 1.5);
  }
  return best;
}

function lost(W, K, sim, t0) {
  const o = new Float32Array(12),
    q = [0, 0, 0];
  let n = 0,
    cnt = 0;
  for (let i = 0; i < sim.count; i += 3, cnt++) {
    let bad = 0;
    for (let t = 0; t < W.T && bad <= 2; t += 0.5) {
      sim.sample(i, t, o);
      const v = W.view(t);
      if (
        Math.hypot(o[0] - v.p[0], o[1] - v.p[1], o[2] - v.p[2]) < K.lens * 0.8 ||
        W.rock(o[0], o[1], o[2]) < 0 ||
        o[1] < W.top(o[0], o[2]) - 0.3
      ) {
        bad = 9;
        break;
      }
      const m = v.m;
      if (!m || Math.abs(t - t0) < 2.5) continue;
      proj(v, o[0], o[1], o[2], q);
      if (
        q[2] > 0.3 &&
        q[2] < m.z - 0.4 &&
        ((q[0] - m.x) / (m.rx + 0.02)) ** 2 + ((q[1] - m.y) / (m.ry + 0.02)) ** 2 < 0.8
      )
        bad++;
    }
    if (bad > 2) n++;
  }
  return n / Math.max(1, cnt);
}

function planCrossings(W, K, add) {
  if (K.crossings <= 0) return;
  const C0 = CROSS_CASTS[0],
    ext0 = extentOf(C0, C0.n, C0.cast[1]),
    tried = [];
  for (const c of pickCrossings(W, K)) {
    if (tried.length >= 8) break;
    if (tried.some((o) => Math.abs(o.t - c.t) < 2.5)) continue;
    c.g = crossGuide(W, K, c, C0, ext0);
    if (!c.g) continue;
    c.rank = c.sc + 0.3 * c.g.sc;
    tried.push(c);
  }
  tried.sort((a, b) => b.rank - a.rank);
  const apart = (a, b) =>
    !(
      Math.abs(a.t - b.t) < Math.min(8, W.T / (K.crossings + 1)) ||
      dist(a.m.p, b.m.p) < 6 ||
      (W.shots.length > 1 && a.shot === b.shot)
    );
  const short = [];
  for (const c of tried) {
    if (short.length >= K.crossings + 2) break;
    if (short.every((o) => apart(o, c))) short.push(c);
  }
  for (const c of short) {
    const b = bakeCross(W, K, c, C0, 50, C0.cast[1], K.seed, 1);
    c.rank += 4 * b.j.merit + (c.mark ? 1 : 0);
  }
  short.sort((a, b) => b.rank - a.rank);
  let made = 0,
    first = null;
  for (const c of short) {
    if (made >= K.crossings) break;
    const C = CROSS_CASTS[made % CROSS_CASTS.length],
      n = Math.round(C.n * K.crossN),
      L = C.cast[1] * K.size;
    if (first && (c.rank < first.rank - 12 || c.g.cr > 125 || c.g.cr < 30)) continue;
    if (first) {
      const e = proj(c.v, ...first.track(c.t), [0, 0, 0]);
      if (!c.mark && inFrame(e, 0.9) && e[2] < 14) continue;
      const g2 = crossGuide(W, K, c, C0, ext0);
      if (g2 && g2.sc > c.g.sc - 8) c.g = g2;
    }
    const best = bakeCross(W, K, c, C, n, L, K.seed * 10 + made * 5, 3);
    if (
      first &&
      (Math.abs(best.j.up - 0.5) > 0.2 || best.j.merit < first.j.merit - 1.2 || lost(W, K, best.sim, c.t) > 0.22)
    )
      continue;
    first ||= { rank: c.rank, j: best.j, track: trackOf(best.sim) };
    made++;
    (W.crossAt ||= []).push(c.t);
    add({
      kind: 'cross',
      n,
      p: c.g.path(c.t),
      cross: c,
      sim: best.sim,
      C,
      sieve: best.j,
      cr: c.g.cr,
      rad: 4,
      shot: c.shot,
      track: trackOf(best.sim),
      stage: stageOf(W, c.t - 1.5, c.t + 1.5, (t) => W.at(c.b, t).p, 5, 0.7),
    });
  }
}

function clutters(W, groups, p, k = 1, ks = Math.max(k, 0.85)) {
  for (const g of groups) {
    if (!g.stage) continue;
    const kk = g.stage.station ? ks : k;
    if (dist(g.p, p) < g.stage.r * kk) return true;
    for (const e of g.stage.at) {
      const b = proj(e.v, ...p, [0, 0, 0]);
      if (b[2] > 1 && b[2] < Math.min(22, e.z + 10) && Math.hypot(e.x - b[0], (e.y - b[1]) * 1.2) < g.stage.s * kk)
        return true;
    }
  }
  return false;
}
function stageOf(W, t0, t1, where, r, s) {
  const at = [];
  for (let t = Math.max(0, t0); t <= Math.min(W.T - 0.1, t1); t += 1) {
    const v = W.view(t),
      q = proj(v, ...where(t), [0, 0, 0]);
    if (inFrame(q, 1.1)) at.push({ v, x: q[0], y: q[1], z: q[2] });
  }
  return { at, r, s };
}

function trackOf(sim) {
  const o = new Float32Array(12),
    T = [];
  for (let t = 0; t <= sim.duration + 1; t++) {
    const c = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < sim.count; i += 4, n++) {
      sim.sample(i, Math.min(t, sim.duration), o);
      c[0] += o[0];
      c[1] += o[1];
      c[2] += o[2];
    }
    T.push(c.map((v) => v / Math.max(1, n)));
  }
  return (t) => T[cl(Math.round(t), 0, T.length - 1)];
}

function ledger(W, K) {
  const vs = W.views.filter((_, i) => i % 4 === 2),
    load = new Float32Array(vs.length),
    held = vs.map(() => []),
    q = [0, 0, 0];
  const cap = vs.map((v) => {
    const c = W.crossAt && W.crossAt.some((t) => Math.abs(t - v.t) < 3);
    return K.busy * (c ? 1.1 : 1) * (0.92 + 0.16 * ((v.shot * 0.618 + 0.3) % 1));
  });
  const foot = (g) => {
    const L = g.L || (g.C ? g.C.cast[1] : g.K.sp[0][2]) * K.size,
      out = [];
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i],
        p = g.track ? g.track(v.t) : g.p;
      proj(v, p[0], p[1], p[2], q);
      if (q[2] < 1) continue;
      const rr = (g.rad || 1.5) / (q[2] * v.ty);
      if (Math.abs(q[0]) > ASP + rr * 0.5 || Math.abs(q[1]) > 1 + rr * 0.5) continue;
      const px = (L * 540) / (q[2] * v.ty);
      if (px <= 6) continue;
      out.push({
        i,
        x: q[0],
        y: q[1],
        z: q[2],
        rr: Math.min(rr, 0.6),
        a: ((g.n * px * px * 0.25 * 100) / (1920 * 1080)) * (L < 0.2 ? 0.5 : 1),
      });
    }
    return out;
  };
  return {
    put(g, big) {
      for (const f of foot(g)) {
        load[f.i] += f.a;
        if (big) held[f.i].push(f);
      }
    },
    test(g, slack = 1) {
      let over = 0,
        stack = 0,
        behind = 0,
        area = 0,
        high = 0;
      const F = foot(g);
      for (const f of F) {
        area += f.a;
        if (f.y > 0.55 && f.z < 18) high++;
        if (load[f.i] + f.a > cap[f.i] * slack) over++;
        for (const h of held[f.i])
          if (Math.hypot(h.x - f.x, h.y - f.y) < (h.rr + f.rr) * 0.8) {
            stack++;
            break;
          }
        const m = vs[f.i].m;
        if (
          m &&
          f.z < m.z + 20 &&
          Math.hypot(
            (f.x - m.x) / (m.rx + f.rr * 0.5 + 0.15),
            (f.y - m.y) / (Math.min(m.ry, 0.5) + f.rr * 0.4 + (f.y < m.y ? 0.3 : 0.15)),
          ) < 1
        )
          behind++;
      }
      return { over, stack, behind, area, high, n: F.length };
    },
    settle() {
      for (let i = 0; i < vs.length; i++) load[i] = Math.min(load[i], 0.5 * cap[i]);
    },
    load,
    vs,
  };
}

const FEATURES = ['fusilier', 'snapper', 'yellowback', 'fusilier', 'jack', 'fusilier'];
function planFeatures(W, K, add, groups, r) {
  const q = [0, 0, 0];
  let turn = 0;
  const placed = [];
  for (const s of W.shots) {
    const len = s.t1 - s.t0,
      vs = W.views.filter((v) => v.shot === s.i && Math.round(v.t * 4) % 3 === 0);
    if (!vs.length) continue;
    const hasCross = groups.some((g) => (g.cross && g.shot === s.i) || (g.station && g.stage && g.stage.shot === s.i));
    const want = Math.max(0, (len > 14 ? Math.round((K.features * len) / 9) : K.features) - (hasCross ? 1 : 0));
    if (!want) continue;
    const cands = [];
    for (const u of [0.3, 0.7]) {
      const v = vs[Math.min(vs.length - 1, Math.floor(u * vs.length))];
      for (let sx = -1.3; sx <= 1.31; sx += 0.26)
        for (let sy = -0.6; sy <= 0.25; sy += 0.12)
          for (const dd of [8.5, 10, 11.5, 13.5, 16]) {
            const jx = sx + (r() - 0.5) * 0.2,
              jy = sy + (r() - 0.5) * 0.1;
            const p = [0, 1, 2].map((c) => v.p[c] + dd * (v.f[c] + (v.r[c] * jx + v.u[c] * jy) * v.ty));
            const fr = W.free(...p);
            if (fr < 1.5) continue;
            let seen = 0,
              mid = 0,
              cov = 0,
              close = 0;
            for (const w of vs) {
              proj(w, ...p, q);
              if (!inFrame(q, 0.8)) continue;
              seen++;
              mid += Math.abs(q[0]) / ASP + Math.max(0, q[1] - 0.1) * 4 + Math.max(0, -0.45 - q[1]) * 3;
              const m = w.m;
              if (m) {
                const rr = 1.6 / (q[2] * w.ty),
                  gap = Math.hypot((q[0] - m.x) / (m.rx + rr), (q[1] - m.y) / (m.ry + rr * 0.6));
                if (gap < 1 && q[2] < m.z + 1) cov++;
                else if (gap < 1) close++;
              }
            }
            const share = seen / vs.length;
            if (share < 0.35 || cov > vs.length * 0.15) continue;
            cands.push({
              p,
              v,
              fr,
              pre:
                4 * share -
                1.5 * (mid / seen) -
                0.5 * Math.max(0, dd - 10) -
                (3 * (cov + close)) / vs.length +
                0.4 * r(),
            });
          }
    }
    cands.sort((a, b) => b.pre - a.pre);
    const merited = [];
    for (const c of cands.slice(0, 160)) {
      if (W.hidden(c.v.p, ...c.p)) continue;
      const n = nearest(W, c.p, 9, 6);
      if (!n) continue;
      const rr = c.v.r;
      let open = 0;
      for (const [a, b] of [
        [0, 0],
        [1.2, 0],
        [-1.2, 0],
        [0, -0.6],
      ])
        open += backdrop(W, c.v, [c.p[0] + rr[0] * a, c.p[1] + b, c.p[2] + rr[2] * a]) / 4;
      c.n = n;
      c.open = open;
      c.sc = c.pre + 6 * open - 0.8 * Math.max(0, n[3] - 4) - 0.5 * W.covers(...c.p, 1.2, 3);
      for (const w of W.views)
        if (w.shot !== s.i && Math.round(w.t * 4) % 6 === 0) {
          proj(w, ...c.p, q);
          if (inFrame(q, 1) && q[2] < 14 && q[1] > 0.55) c.sc -= 0.5;
        }
      merited.push(c);
    }
    merited.sort((a, b) => b.sc - a.sc);
    for (let k = 0; k < want; k++) {
      const name = FEATURES[turn++ % FEATURES.length];
      const still = name === 'snapper';
      const C = still ? null : SHOAL_CASTS.find((e) => e.name === name);
      const n = still ? Math.round(30 + 12 * r()) : C.n,
        L = still ? 0.26 * K.size : C.cast[1] * K.size,
        ext = still ? [2.0, 1.0, 1.3] : extentOf(C, n, L);
      let done = false;
      const list = still ? merited.slice().sort((a, b) => b.sc - 2.5 * b.n[3] - (a.sc - 2.5 * a.n[3])) : merited;
      let fallback = null,
        looked = 0;
      for (const ease of [1, 0.6]) {
        if (done || fallback) break;
        for (const c of list.slice(0, 80)) {
          if (
            placed.some(
              (e) =>
                dist(e.p, c.p) < 4.5 ||
                (e.shot === s.i &&
                  Math.abs(proj(c.v, ...e.p, [0, 0, 0])[0] - proj(c.v, ...c.p, q)[0]) < 0.6 &&
                  dist(e.p, c.p) < 7),
            )
          )
            continue;
          if (clutters(W, groups, c.p, ease * 0.9, ease * 0.9)) continue;
          if (
            ease === 1 &&
            groups.some((g) => {
              if (!g.cloud) return false;
              const a = proj(c.v, ...g.p, [0, 0, 0]),
                b = proj(c.v, ...c.p, [0, 0, 0]);
              return a[2] > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.8;
            })
          )
            continue;
          const tm = s.t0 + len / 2;
          if (still) {
            if (W.passD(...c.p) < 2.6 * ease || W.lensD(...c.p) < 6.5 * ease + 0.5) continue;
            const A = norm([c.v.r[0] + 0.3 * c.v.f[0], 0, c.v.r[2] + 0.3 * c.v.f[2]]);
            add({
              kind: 'snapper',
              feature: true,
              n,
              p: c.p,
              A,
              B: [-A[2], 0, A[0]],
              N: [0, 1, 0],
              home: c.n.slice(0, 3),
              ext: [ext[0], ext[2], ext[1]],
              rad: 2,
              shot: s.i,
              v: c.v,
              L,
            });
            placed.push({ p: c.p, shot: s.i });
            done = true;
            break;
          }
          let best = null;
          const base = Math.atan2(c.v.r[2], c.v.r[0]);
          for (const da of [0.35, -0.35, 0.8, -0.8, Math.PI + 0.35, Math.PI - 0.35, Math.PI + 0.8, Math.PI - 0.8])
            for (const sd of [1, -1]) {
              const h = [Math.cos(base + da), 0, Math.sin(base + da)],
                R = 1.6;
              const at = [c.p[0] + h[2] * sd * R * 0.6, c.p[1], c.p[2] - h[0] * sd * R * 0.6];
              const path = overReef(W, oval(at, h, sd, 0.8, R, C.speed, tm + (r() - 0.5) * 2), ext[1] + 0.9);
              if (path.lift > 2.5) continue;
              let seen = 0;
              for (const w of vs) {
                proj(w, ...path(w.t), q);
                if (inFrame(q, 0.8))
                  seen +=
                    (q[1] > 0.4 ? 0 : 1) *
                    (w.m && Math.abs(q[0] - w.m.x) < w.m.rx && Math.abs(q[1] - w.m.y) < w.m.ry + 0.1 ? 0.3 : 1) *
                    (q[2] > 16 ? 0.6 : 1);
              }
              let sc = (8 * seen) / vs.length - path.lift - Math.abs(Math.sin(da));
              for (const g of groups) if (g.cross && clutters(W, [g], path(g.cross.t), 1.0)) sc -= 10;
              if (best && sc < best.sc) continue;
              sc -= 0.6 * guideCost(W, K, path, -100, -1, ext);
              if (!best || sc > best.sc) best = { sc, path };
            }
          if (!best) continue;
          const tot = best.sc + 1.5 * c.sc;
          if (!fallback || tot > fallback.tot) fallback = { tot, c, path: best.path };
          if (best.sc > -4 || ++looked > 8) break;
        }
      }
      if (fallback) {
        const sim = bakeShoal(W, C, {
          n,
          L,
          path: fallback.path,
          speed: C.speed,
          seed: K.seed * 100 + placed.length,
          hz: HZ,
        });
        add({
          kind: 'shoal',
          feature: true,
          n,
          p: fallback.c.p,
          sim,
          C,
          rad: 3,
          shot: s.i,
          v: fallback.c.v,
          track: trackOf(sim),
        });
        placed.push({ p: fallback.c.p, shot: s.i });
        done = true;
      }
      if (!done) break;
    }
  }
}

function planHeads(W, K, add, groups, cands, r) {
  const q = [0, 0, 0];
  const clearLine = (v, p) => !W.hidden(v.p, p[0], p[1] - 0.4, p[2]);
  const slots = [];
  for (const s of W.shots) {
    const len = s.t1 - s.t0,
      m = len > 14 ? Math.round(len / 9) : 1;
    for (let i = 0; i < m; i++) slots.push({ i: s.i, t0: s.t0 + (len * i) / m, t1: s.t0 + (len * (i + 1)) / m });
  }
  for (const s of slots) {
    const len = s.t1 - s.t0;
    let best = null;
    if (groups.some((g) => g.cloud && g.tv >= s.t0 && g.tv < s.t1)) continue;
    const vs = [0.15, 0.35, 0.55, 0.75].map((u) => W.view(s.t0 + u * len));
    const sites = cands
      .filter((c) => !c.fixed && !c.used && c.sN.per[s.i] > 0.2)
      .map((c) => ({ h: c.h, N: c.N, prom: c.prom, c }));
    for (const mid of [vs[1], vs[3]])
      for (let k = 0; k < 180; k++) {
        const sx = (r() * 2 - 1) * 1.5,
          sy = -1.1 + r() * 1.3;
        const hit = W.cast(mid.p, norm([0, 1, 2].map((e) => mid.f[e] + (mid.r[e] * sx + mid.u[e] * sy) * mid.ty)), 14);
        if (!hit || hit[3] < 5) continue;
        const N = W.broad(hit[0], hit[1] + 0.6, hit[2]);
        if (N[1] < 0.1) continue;
        sites.push({ h: hit.slice(0, 3), N, prom: 0.5 });
      }
    for (const far of [11, 14]) {
      if (best) break;
      for (const c of sites)
        for (const up of [1.3, 2.0]) {
          const p = [c.h[0] + c.N[0] * up * 0.7, c.h[1] + up, c.h[2] + c.N[2] * up * 0.7];
          let seen = 0,
            v = null,
            bv = 1e9,
            dd = 0;
          for (const w of vs) {
            proj(w, ...p, q);
            if (!inFrame(q, 0.78) || q[2] < 5 || q[2] > far) continue;
            seen++;
            dd += q[2];
            const e = Math.abs(q[0]) * 0.6 + Math.abs(q[1] + 0.3);
            if (e < bv) {
              bv = e;
              v = w;
            }
          }
          if (seen < 2) continue;
          let sc =
            0.6 * seen + 0.3 * c.prom - 0.9 * Math.max(0, dd / seen - 6.5) - 0.8 * bv + 0.3 * r() - 0.4 * (up - 1.3);
          if (best && sc + 8.5 < best.sc) continue;
          if (W.free(...p) < 0.7) continue;
          let bd = 1e9,
            bt = 0;
          for (const o of W.bodies)
            for (let t = s.t0 - 3; t < s.t1; t += 0.5) {
              const d = dist(W.at(o.b, t).p, p);
              if (d < bd) {
                bd = d;
                bt = t;
              }
            }
          if (bd < 3) continue;
          if (bd < 5.5) sc += bt > s.t0 + 2.5 ? 1.2 : -0.8;
          if (best && sc + 7 < best.sc) continue;
          if (groups.some((g) => dist(g.p, p) < (g.head ? 4 : 3)) || clutters(W, groups, p, 0.6)) continue;
          if (!clearLine(v, p) || W.lensD(...p) < 4.5 || W.covers(...p, 0.8, 3) > 0.5) continue;
          {
            const m = v.m;
            proj(v, ...p, q);
            if (m && Math.hypot((q[0] - m.x) / (m.rx + 0.2), (q[1] - m.y) / (Math.min(m.ry, 0.5) + 0.3)) < 1) sc -= 4;
          }
          sc -= 1.5 * Math.max(0, W.free(...p) - 1.8) + 3 * Math.max(0, proj(v, ...p, q)[1] - 0.2);
          for (let i = 0; i < W.views.length; i += 6) {
            const w = W.views[i];
            if (w.shot !== s.i) {
              proj(w, ...p, q);
              if (inFrame(q, 1) && q[2] < 14 && q[1] > 0.55) sc -= 0.6;
            }
          }
          sc += 7 * (0.5 * backdrop(W, v, p) + 0.5 * backdrop(W, v, [p[0], p[1] - 0.4, p[2]]));
          if (!best || sc > best.sc) best = { sc, c, p, v };
        }
    }
    if (!best) continue;
    if (best.c.c) best.c.c.used = true;
    const A = norm([best.v.r[0], 0, best.v.r[2]]);
    add({
      kind: 'head',
      head: true,
      n: 56,
      p: best.p,
      A,
      B: [-A[2], 0, A[0]],
      N: [0, 1, 0],
      home: best.c.h,
      ext: KINDS.head.ext,
      rad: 1.8,
      shot: s.i,
      v: best.v,
    });
  }
}

function frameOf(n, r) {
  let ax = -n[2],
    az = n[0],
    l = Math.hypot(ax, az);
  if (l < 0.25) {
    const a = r() * TAU;
    ax = Math.cos(a);
    az = Math.sin(a);
    l = 1;
  }
  const A = [ax / l, 0, az / l];
  return { A, B: cross3(n, A) };
}

function planStation(W, K, add, e) {
  let top = [e.pos[0], W.top(e.pos[0], e.pos[2]), e.pos[2]];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4,
      d = 0.3 + 1.2 * (i / 16),
      x = e.pos[0] + Math.cos(a) * d,
      z = e.pos[2] + Math.sin(a) * d,
      y = W.top(x, z);
    if (y > top[1] + 0.1 && y < e.pos[1] + 2.5) top = [x, y, z];
  }
  if (Math.abs(top[1] - e.pos[1]) > 6) {
    const n = nearest(W, e.pos, 12);
    if (n) top = n.slice(0, 3);
  }
  const timed = Number.isFinite(e.t),
    t0 = timed ? (e.t0 ?? e.t - 3) : 0,
    t1 = timed ? (e.t1 ?? e.t + 3) : W.T;
  let who = -1,
    tv = timed ? e.t : W.T / 2,
    bd = 1e9;
  for (const o of W.bodies) {
    if (timed && e.body != null && o.b !== e.body && W.bodies[e.body]) continue;
    for (let t = Math.max(0, t0); t <= Math.min(W.T, t1); t += 0.25) {
      const m = W.at(o.b, t).p,
        d = Math.hypot(m[0] - top[0], m[2] - top[2]) + 0.3 * Math.abs(m[1] - top[1]);
      if (d < bd) {
        bd = d;
        tv = t;
        who = o.b;
      }
    }
  }
  const m = who >= 0 ? W.at(who, tv) : null,
    off = m ? Math.hypot(m.p[0] - top[0], m.p[2] - top[2]) : 1e9;
  const visits = off < 5 && m.p[1] > top[1];
  const lean = visits ? Math.min(1, 1.5 / Math.max(off, 1e-3)) * 0.7 : 0;
  const cx = top[0] + (visits ? (m.p[0] - top[0]) * lean : 0),
    cz = top[2] + (visits ? (m.p[2] - top[2]) * lean : 0);
  const H = cl(visits ? m.p[1] - top[1] + 0.3 : 2.4, 2.0, 4.4),
    base = top[1] + 0.3;
  const v = W.view(tv),
    A = norm([v.r[0], 0, v.r[2]]),
    B = [-A[2], 0, A[0]],
    N = [0, 1, 0];
  const p = [cx, base + H / 2, cz];
  const mid = (t) => {
    const q = visits ? W.at(who, t).p : p;
    return dist(q, p) < 6 ? [0, 1, 2].map((k) => (q[k] + p[k]) / 2) : p;
  };
  const stage = stageOf(W, timed ? t0 : tv - 3, timed ? t1 : tv + 3, mid, 5, 0.8);
  stage.shot = v.shot;
  stage.station = true;
  const seenAt = (Math.max(3, proj(v, ...p, [0, 0, 0])[2]) * v.ty) / 0.49,
    close = cl(seenAt / 7, 0.85, 1);
  const n = Math.round(K.station * cl(H / 3.4, 0.85, 1.15) * close),
    wide = cl(3.2 / H, 0.9, 1.4) * close;
  add({
    kind: 'cloud',
    cloud: { base, H, cx, cz, top, t0: W.shotAt(tv).t0, t1: W.shotAt(tv).t1 },
    n,
    p,
    A,
    B,
    N,
    home: top,
    ext: [1.5 * wide, 1.1 * wide * close, H / 2],
    rad: 2.0,
    station: e.pos,
    stage,
    v,
    tv,
    L: KINDS.cloud.sp[0][2] * K.size * mix(1, close, 0.6),
  });
}

function plan(W, K) {
  const r = rng(K.seed),
    groups = [],
    q = [0, 0, 0];
  let used = 0;
  const add = (g) => {
    g.seed = 1 + Math.floor(rng(K.seed * 977 + groups.length * 31 + Math.round(g.p[0] * 7 + g.p[2] * 13))() * 1e6);
    g.K = KINDS[g.kind];
    groups.push(g);
    used += g.n;
    return g;
  };
  planCrossings(W, K, add);
  W.crossAt = groups.map((g) => g.cross.t);
  for (const e of stationsOf(W.cut)) planStation(W, K, add, e);
  W.schools = null;
  if (K.schools !== false) {
    try {
      const held = groups.map((g, i) => ({ id: 'own' + i, r: 2.2, soft: 1.2, at: g.track || (() => g.p) }));
      W.schools = bigSchools(W.ctx, W, K, held);
      for (const b of W.schools.groups) {
        trimSchool(W, K, b);
        used += b.n;
      }
      W.schools.groups = W.schools.groups.filter((b) => b.n > 0);
      if (W.schools.nearer) W.schools.nearer((b) => trimSchool(W, K, b));
    } catch (e) {
      console.warn('reef schools: ' + ((e && e.stack) || e));
      W.schools = null;
    }
  }
  const cands = [],
    seen = new Set();
  const offer = (hit, src) => {
    if (!hit) return;
    const key = Math.round(hit[0] / 1.2) + ',' + Math.round(hit[1] / 1.2) + ',' + Math.round(hit[2] / 1.2);
    if (seen.has(key)) return;
    seen.add(key);
    if (hit[1] > W.yhi + 3 || hit[1] < W.ylo - 9) return;
    const g = W.grad(hit[0], hit[1] + 0.3, hit[2]);
    let N = W.broad(hit[0] + g[0] * 0.8, hit[1] + g[1] * 0.8 + 0.3, hit[2] + g[2] * 0.8);
    if (N[1] < -0.2) return;
    if (N[1] < 0.3) N = norm([N[0], 0.3, N[2]]);
    let avg = 0;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047;
      avg += Math.min(W.soft(hit[0] + 4 * Math.cos(a), hit[2] + 4 * Math.sin(a)), hit[1] + 5);
    }
    cands.push({
      h: hit.slice(0, 3),
      N,
      prom: cl(hit[1] - avg / 6, -3, 4),
      wall: 1 - ss(0.35, 0.8, N[1]),
      src,
      j: r(),
    });
  };
  const every = Math.max(2, Math.round(W.views.length / 40));
  for (let i = 0; i < W.views.length; i += every) {
    const v = W.views[i];
    for (let k = 0; k < 60; k++) {
      const sx = (r() * 2 - 1) * 1.75,
        sy = -1.15 + r() * 1.9;
      offer(W.cast(v.p, norm([0, 1, 2].map((c) => v.f[c] + (v.r[c] * sx + v.u[c] * sy) * v.ty)), K.far + 3), 0);
    }
  }
  for (const o of W.bodies)
    for (let t = r() * 2; t < W.T; t += o.b ? 5 : 2) {
      const m = W.at(o.b, t);
      if (o.b && dist(m.p, W.at(0, t).p) > 20) continue;
      for (let k = 0; k < 6; k++) {
        const a = r() * TAU,
          el = -1.3 + r() * 1.5,
          c = Math.cos(el);
        offer(W.cast(m.p, [Math.cos(a) * c, Math.sin(el), Math.sin(a) * c], 16), 1);
      }
    }
  const sparse = W.views.filter((_, i) => i % 3 === 0),
    wt = 0.75;
  const sight = (p, lo, hi) => {
    const per = new Float32Array(W.shots.length);
    let open = 0,
      cnt = 0,
      bv = null,
      bw = 0;
    for (const v of sparse) {
      proj(v, p[0], p[1], p[2], q);
      if (q[2] < lo * 0.8 || q[2] > hi * 1.2 || Math.abs(q[0]) > ASP || Math.abs(q[1]) > 1) continue;
      if (W.hidden(v.p, p[0], p[1], p[2])) continue;
      const mid = mix(lo, hi, 0.3);
      const w =
        ss(lo * 0.8, lo * 1.1, q[2]) *
        (1 - 0.75 * ss(mid, hi * 1.2, q[2])) *
        (1 - 0.5 * ss(1.0, 1.75, Math.abs(q[0]))) *
        (1 - 0.5 * ss(0.6, 1, -q[1])) *
        (1 - 0.7 * ss(0.25, 0.75, q[1]));
      per[v.shot] += w * wt;
      if (w > bw) {
        bw = w;
        bv = v;
      }
      if (cnt++ % 3 === 0) open += backdrop(W, v, p);
    }
    return { per, open: cnt ? open / Math.ceil(cnt / 3) : 0, v: bv };
  };
  const spot = (c, off) => {
    const p = [c.h[0] + c.N[0] * off, c.h[1] + Math.max(c.N[1], 0.5) * off + 0.2, c.h[2] + c.N[2] * off];
    for (let i = 0; i < 10 && W.free(...p) < Math.min(off, 1.4) * 0.75; i++) {
      const g = W.grad(...p);
      p[0] += g[0] * 0.3;
      p[1] += g[1] * 0.3 + 0.1;
      p[2] += g[2] * 0.3;
    }
    return p;
  };
  for (const c of cands) {
    c.near = spot(c, 1.4);
    c.far = spot(c, 2.6);
    c.sN = sight(c.near, 4.5, 14);
    c.sF = sight(c.far, 8, Math.min(24, K.far));
    c.pass = W.passD(...c.near);
  }
  const none = { per: new Float32Array(W.shots.length), open: 0, v: null };
  for (let i = 0; i < W.views.length; i += every) {
    const v = W.views[i];
    for (let k = 0; k < 36; k++) {
      const sx = (r() * 2 - 1) * 1.5,
        sy = -0.8 + r() * 1.15,
        dd = 9 + r() * 12;
      const p = [0, 1, 2].map((c) => v.p[c] + dd * (v.f[c] + (v.r[c] * sx + v.u[c] * sy) * v.ty));
      if (W.free(...p) < 1.6 || p[1] > W.yhi + 1.5) continue;
      const key = 'w' + p.map((c) => Math.round(c / 2)).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const n = nearest(W, p, 4.5, 8);
      if (!n || W.hidden(v.p, ...p)) continue;
      const N = norm([p[0] - n[0], p[1] - n[1], p[2] - n[2]]);
      cands.push({
        h: n.slice(0, 3),
        N,
        prom: 1,
        wall: 1 - ss(0.35, 0.8, N[1]),
        src: 0,
        j: r(),
        near: p,
        far: p,
        fixed: true,
        sN: none,
        sF: sight(p, 8, Math.min(24, K.far)),
        pass: W.passD(...p),
      });
    }
  }
  const S_ = (c, D) => (D.view[1] > 14 ? c.sF : c.sN);
  planFeatures(W, K, add, groups, rng(K.seed + 101));
  planHeads(W, K, add, groups, cands, rng(K.seed + 202));
  const book = ledger(W, K),
    small = (k) => k === 'roamer' || k === 'jack',
    large = (g) => !small(g.kind) && (g.C || g.K.sp[0][2] > 0.2);
  for (const g of groups) book.put(g, large(g));
  book.settle();
  W.book = book;
  const all = Math.max(1200, K.total - used);
  const budget = all,
    kinds = Object.keys(KINDS).filter((k) => KINDS[k].share);
  const left = Object.fromEntries(kinds.map((k) => [k, KINDS[k].share * budget]));
  const inView = budget * (1 - K.offView);
  const want = W.shots.map((s) => (inView * (s.t1 - s.t0)) / W.T),
    got = W.shots.map(() => 0);
  const tryPlace = (kind, c, shot, ease) => {
    const D = KINDS[kind],
      u = Math.pow(r(), 1.1) * (kind === 'fusilier' && ease < 1 ? 0.7 : 1),
      n = Math.round(mix(D.n[0], D.n[1], u));
    const sc = (0.75 + 0.5 * u) * K.spread,
      ext = D.ext.map((e) => e * sc * (0.85 + 0.3 * r()));
    const roam = D.roam ? D.roam.map((e) => e * (0.8 + 0.4 * r())) : null;
    const off = mix(D.off[0], D.off[1], r()) + (roam ? (roam[1] + ext[1]) * c.wall * 0.7 : 0.3 * u);
    if (c.fixed && !roam) return null;
    const p = c.fixed ? c.far.slice() : spot(c, off);
    if (W.free(...p) < 0.35) return null;
    const rad = Math.max(ext[0], ext[1]) + (roam ? roam[0] * 0.5 : 0);
    const ld = W.lensSeen(...p),
      need = Math.max(K.lens, D.view[0] * (roam ? 0.65 : 0.8) * (0.6 + 0.4 * ease)) + rad * (roam ? 0.25 : 0.5);
    if (W.lensD(...p) < K.lens + rad * 0.3) return null;
    if (roam && ld < need + roam[0] * 0.5) {
      const k = (ld - need) / (roam[0] * 0.5) + 0.3;
      if (k < 0.45) return null;
      roam[0] *= k;
      roam[1] *= k;
    } else if (ld < need) return null;
    const big0 = D.sp[0][2] > 0.2;
    if (
      groups.some(
        (g) =>
          dist(g.p, p) <
          (Math.min(g.rad, 2.8) + Math.min(rad, 3)) *
            (small(kind) || small(g.kind) ? 0.5 : (big0 !== large(g) ? 0.6 : 0.8) * ease),
      )
    )
      return null;
    const big = !small(kind) && D.sp[0][2] > 0.2;
    if (
      clutters(
        W,
        groups,
        p,
        big || small(kind) ? (ease < 0.6 ? 0.5 : ease < 0.7 ? 0.6 : ease < 1 ? 0.7 : 0.8) + (roam ? 0.05 : 0) : 0.35,
        !big && !small(kind) ? 0.55 : ease < 0.7 ? 0.65 : 0.85,
      )
    )
      return null;
    if (W.covers(...p, rad * 0.4, 2) > (ease < 0.7 ? 2 : ease < 1 ? 1.25 : 0.5)) return null;
    if (D.mode === 'hover' && W.free(...p) > off + (ease < 0.7 ? 2.0 : ease < 1 ? 1.6 : 1.2)) return null;
    if (roam && !c.fixed && W.free(...p) > (ease < 0.7 ? 5.5 : 4.8) && kind !== 'jack') return null;
    if (small(kind) && shot >= 0 && book.test({ n, p, K: D, rad }).high > 3) return null;
    if (!small(kind)) {
      const f = book.test({ n, p, K: D, rad }, (ease < 1 ? 1.05 : 1) * (big ? 1.1 : 1.0));
      if (f.over > (ease < 0.7 ? 3 : 2) || f.high > (big ? (ease < 0.7 ? 6 : 4) : ease < 0.7 ? 8 : 5)) return null;
      if (shot < 0 && f.area > (ease < 0.6 ? 12 : 5)) return null;
      if (
        big &&
        (f.behind > (ease < 0.7 ? 4 : ease < 1 ? 3 : 2) || (ease > 0.7 && f.stack > (ease < 1 ? 0.8 : 0.6) * f.n + 3))
      )
        return null;
      if (!big && ease > 0.7 && f.behind > 6) return null;
    }
    let { A, B } = frameOf(c.N, r);
    const sv = shot >= 0 ? S_(c, D).v : null;
    if (roam && sv && c.wall < 0.5) {
      const a = Math.atan2(sv.r[0], sv.r[2]) + (r() - 0.5) * 0.8;
      A = [Math.sin(a), 0, Math.cos(a)];
      B = [-A[2], 0, A[0]];
    }
    return { kind, n, p, A, B, N: c.N, home: c.h, ext, rad, roam, shot, c, v: shot >= 0 ? S_(c, D).v : null };
  };
  const merit = (kind, c) => {
    const D = KINDS[kind];
    let s = 0.5 * c.j + 0.25 * c.prom + (c.wall > 0.5 ? D.wall : 1 - D.wall) * 0.7;
    s += c.pass < 2.5 ? -0.2 : c.pass < 7 ? 1.0 : 0;
    if (D.mode === 'hover' && c.wall < 0.5) s += 0.2 * c.prom - (c.prom < -0.5 ? 0.6 : 0);
    return s - 0.8 * ss(mix(W.ylo, W.yhi, 0.8), W.yhi + 3, c.h[1]) - (D.roam && c.fixed ? 0.3 : 0);
  };
  const keep = (g) => {
    const c = g.c;
    c.used = true;
    delete g.c;
    add(g);
    left[g.kind] -= g.n;
    if (!small(g.kind)) book.put(g, large(g));
    return c;
  };
  const order = (slack) =>
    kinds
      .filter(
        (k) =>
          left[k] > 0 ||
          (KINDS[k].share >= 0.1 &&
            left[k] >
              -slack * budget * (k === 'snapper' && slack < 0.2 ? 0.1 : k === 'anthias' && slack < 0.2 ? 0.3 : 1)),
      )
      .sort((a, b) => left[b] / KINDS[b].share - left[a] / KINDS[a].share);
  const pull = (k) =>
    left[k] / (KINDS[k].share * budget) + (KINDS[k].sp[0][2] > 0.2 && left[k] > 0 ? (k === 'snapper' ? 0.0 : 0.6) : 0);
  const lead = (ks) => ks.slice().sort((a, b) => pull(b) - pull(a));
  const start = used;
  let bigIn = 0,
    smallIn = 0;
  const got_ = {};
  const isBig = (k) => KINDS[k].sp[0][2] > 0.2;
  for (const ease of [1, 0.75, 0.6, 0.5]) {
    const dead = new Set();
    for (let guard = 0; guard < 300 && used - start < inView; guard++) {
      let shot = -1,
        lag = -1e9;
      for (let i = 0; i < want.length; i++) {
        const l = (want[i] - got[i]) / want[i];
        if (!dead.has(i) && l > lag) {
          lag = l;
          shot = i;
        }
      }
      if (shot < 0) break;
      if (ease < 0.6 && used - start > inView * 0.6) break;
      const wantBig = bigIn < 0.6 * smallIn + 50,
        fill = (k) => ((got_[k] || 0) + 8) / KINDS[k].share;
      const ks = order(ease < 0.7 ? 0.15 : ease < 1 ? 0.08 : 0.03)
        .filter((k) => isBig(k) || smallIn < 0.8 * (bigIn + smallIn) + 100)
        .sort((a, b) => (isBig(b) === wantBig) - (isBig(a) === wantBig) || fill(a) - fill(b));
      if (!groups.some((g) => g.shot === shot && (g.kind === 'fusilier' || g.feature || g.cross))) {
        if (ks.includes('fusilier')) ks.splice(ks.indexOf('fusilier'), 1);
        ks.unshift('fusilier');
      }
      let g = null;
      const len = W.shots[shot].t1 - W.shots[shot].t0;
      for (const kind of ks) {
        const D = KINDS[kind];
        const list = cands
          .filter((c) => !c.used && (D.roam || !c.fixed) && S_(c, D).per[shot] > 0.25 * ease)
          .map((c) => {
            const s = S_(c, D);
            return [merit(kind, c) + 2.5 * Math.min(1, s.per[shot] / (len * 0.5)) + (D.roam ? 1.0 : 0.8) * s.open, c];
          });
        list.sort((a, b) => b[0] - a[0]);
        for (let i = 0; i < Math.min(list.length, ease < 1 ? 320 : 160) && !g; i++)
          g = tryPlace(kind, list[i][1], shot, ease);
        if (g) break;
      }
      if (!g) {
        dead.add(shot);
        continue;
      }
      const c = keep(g),
        s = S_(c, g.K);
      if (isBig(g.kind)) bigIn += g.n;
      else smallIn += g.n;
      got_[g.kind] = (got_[g.kind] || 0) + g.n;
      const wgt = g.n * cl(g.K.sp[0][2] / 0.18, 0.6, 1.3);
      for (let i = 0; i < want.length; i++) {
        const l = W.shots[i].t1 - W.shots[i].t0;
        got[i] += wgt * (i === shot ? 1 : 0.5 * Math.min(1, s.per[i] / (l * 0.5)));
      }
    }
  }
  if (used - start < budget) {
    const r2 = rng(K.seed + 303),
      first = cands.length;
    let cx = 0,
      cz = 0,
      span = 0;
    for (const v of W.views) {
      cx += v.p[0] / W.views.length;
      cz += v.p[2] / W.views.length;
    }
    for (const v of W.views) span = Math.max(span, Math.hypot(v.p[0] - cx, v.p[2] - cz));
    for (let k = 0; k < 700; k++) {
      const a = r2() * TAU,
        d = 6 + r2() * (span + 22),
        o = [cx + Math.cos(a) * d, mix(W.ylo, W.yhi, r2()), cz + Math.sin(a) * d];
      if (W.free(...o) < 1) continue;
      const b = r2() * TAU,
        el = -1.4 + r2() * 1.4,
        ce = Math.cos(el);
      offer(W.cast(o, [Math.cos(b) * ce, Math.sin(el), Math.sin(b) * ce], 14), 1);
    }
    for (const c of cands.slice(first)) {
      c.near = spot(c, 1.4);
      c.far = spot(c, 2.6);
      c.sN = c.sF = none;
      c.pass = W.passD(...c.near);
    }
    const rest = cands.filter((c) => !c.used && !c.fixed && !c.sF.per.some((x) => x > 0.8));
    for (const ease of [1, 0.7, 0.5]) {
      for (let guard = 0; guard < 200 && used - start < budget; guard++) {
        let g = null;
        for (const kind of lead(order(ease < 0.6 ? 1 : ease < 1 ? 0.3 : 0.1))) {
          const list = rest
            .filter((c) => !c.used)
            .map((c) => [merit(kind, c) - 0.05 * c.pass, c])
            .sort((a, b) => b[0] - a[0]);
          for (let i = 0; i < Math.min(list.length, 150) && !g; i++) g = tryPlace(kind, list[i][1], -1, ease);
          if (g) break;
        }
        if (!g) break;
        keep(g);
      }
    }
  }
  return { groups, cands: cands.length };
}

function sightOf(W, NK, where) {
  const az = new Float32Array(NK),
    w = new Float32Array(NK),
    q = [0, 0, 0];
  let a = 0,
    ww = 0,
    first = true,
    shot = -1;
  for (let k = 0; k < NK; k++) {
    const t = k / HZ,
      v = keyView(W, t),
      p = where(t);
    proj(v, p[0], p[1], p[2], q);
    const want =
      q[2] > 1 && q[2] < 26
        ? (1 - ss(1.0, 1.3, Math.max(Math.abs(q[0]) / ASP, Math.abs(q[1])))) * (1 - ss(18, 26, q[2]))
        : 0;
    const b = Math.atan2(p[0] - v.p[0], p[2] - v.p[2]);
    if (first) {
      a = b;
      ww = want;
      first = false;
      shot = v.shot;
    } else {
      if (ww < 0.02) a = b;
      a += cl(wrapA(b - a), -0.25, 0.25);
      ww += (want - ww) * 0.15;
    }
    az[k] = a;
    w[k] = ww;
  }
  return { az, w, cut: () => false };
}
const keyView = (W, t) => {
  const v = W.view(t),
    s = W.shotAt(t);
  return v.shot === s.i ? v : W.view(s.t0 + 0.25);
};

function abeam(yaw, az, least, side) {
  const rel = wrapA(yaw - az),
    ab = Math.abs(rel);
  if (ab >= least && ab <= Math.PI - least) {
    if (side) side.s = 0;
    return yaw;
  }
  const fore = ab < Math.PI / 2;
  let s = rel < 0 ? -1 : 1;
  if (side) {
    const key = fore ? 1 : 2;
    if (side.k === key && side.s && Math.min(ab, Math.PI - ab) < least * 0.6) s = side.s;
    side.s = s;
    side.k = key;
  }
  return az + s * (fore ? least : Math.PI - least);
}

function follow(G, F, O, base) {
  const { W, NK, P, hot, sg, sight, roam, loose, guide, lagG, g3, cx, cz, FS, FC, r } = G,
    dt = 1 / HZ,
    free = W.free;
  const { L, clear, ride, cap, amax, pr, least, side, jy, jp, indiv, trB, kmax } = F;
  let { X, Y, Z, vx, vy, vz, yaw, ph, kick } = F,
    pitch = 0,
    roll = 0,
    bend = 0,
    amp = 0.5,
    yr = 0,
    kv = 0,
    ky = 0;
  const lim = amax * dt,
    cap2 = cap * cap * 0.9999,
    lim2 = lim * lim * 0.9999;
  for (let k = 0; k < NK; k++) {
    const k1 = Math.min(NK - 1, k + 1),
      k0 = Math.max(0, k - 1),
      inv = HZ / Math.max(1, k1 - k0);
    if (k > 0) {
      let wx = (P[k1 * 3] - P[k0 * 3]) * inv + (P[k * 3] - X - vx * dt) * 3,
        wy = (P[k1 * 3 + 1] - P[k0 * 3 + 1]) * inv + (P[k * 3 + 1] - Y - vy * dt) * 3,
        wz = (P[k1 * 3 + 2] - P[k0 * 3 + 2]) * inv + (P[k * 3 + 2] - Z - vz * dt) * 3;
      const fr = free(X, Y, Z);
      if (fr < clear + 0.15) {
        const gr = W.grad(X, Y, Z),
          pu = Math.min(1.5, (clear + 0.15 - fr) * 5);
        wx += gr[0] * pu;
        wy += gr[1] * pu;
        wz += gr[2] * pu;
      }
      wy = cl(wy, -0.9, 0.9);
      if (wx * wx + wy * wy + wz * wz > cap2) {
        const wm = Math.hypot(wx, wy, wz);
        if (wm > cap) {
          wx *= cap / wm;
          wy *= cap / wm;
          wz *= cap / wm;
        }
      }
      let ax = wx - vx,
        ay = wy - vy,
        az = wz - vz;
      if (ax * ax + ay * ay + az * az > lim2) {
        const am = Math.hypot(ax, ay, az);
        if (am > lim) {
          ax *= lim / am;
          ay *= lim / am;
          az *= lim / am;
        }
      }
      vx += ax;
      vy += ay;
      vz += az;
      X += vx * dt;
      Y += vy * dt;
      Z += vz * dt;
    }
    const hh = hot[k];
    kick -= dt * (1 + hh);
    if (kick <= 0) {
      kick = (pr[0] ? 1.0 : 1.3) + r() * 1.6;
      kv = 0.6 + 0.6 * r();
      ky = gauss(r) * (pr[0] === 1 ? 0.12 : 0.22);
    }
    kv *= 0.86;
    const qx = vx - cx - (sg[k1 * 3] - sg[k0 * 3]) * inv * ride,
      qz = vz - cz - (sg[k1 * 3 + 2] - sg[k0 * 3 + 2]) * inv * ride;
    const hs = Math.hypot(qx, qz);
    let hx = qx,
      hz = qz;
    if (!roam) {
      const hold = (0.45 + L) * (1 - 0.6 * ss(0.3, 0.9, hs));
      hx += FS[k] * hold;
      hz += FC[k] * hold;
    } else {
      guide(k / HZ - lagG + 0.5, g3);
      const fx = g3[0],
        fz = g3[2];
      guide(k / HZ - lagG - 0.5, g3);
      const gx = fx - g3[0],
        gz = fz - g3[2],
        gl = Math.hypot(gx, gz) || 1,
        hold = 0.25 + 0.6 * hh;
      hx = hx * (1 - 0.6 * hh) + (gx / gl) * hold + Math.sin(yaw) * 0.08;
      hz = hz * (1 - 0.6 * hh) + (gz / gl) * hold + Math.cos(yaw) * 0.08;
    }
    let aim = Math.atan2(hx, hz) + jy * (1 - 0.6 * hh) + ky;
    if (sight.w[k] > 0.01) {
      const ab = wrapA(abeam(aim, sight.az[k], least, side) - aim) * sight.w[k];
      aim += loose ? cl(ab, -0.5, 0.5) : ab;
    }
    const tr = trB * (1 + 0.5 * hh);
    yr += (cl(wrapA(aim - yaw) * (3 + 2 * hh), -tr, tr) - yr) * 0.4;
    yaw += yr * dt;
    const U = Math.hypot(hs, vy),
      s = U / L,
      pm = (loose ? 0.14 : 0.12) + 0.08 * hh;
    pitch += (cl(Math.atan2(vy, Math.max(hs, 0.6)) * 0.5, -pm, pm) + jp - pitch) * 0.25;
    roll += (cl(-pr[4] * (1 + 0.6 * hh) * Math.tanh(yr * 0.9), -0.5, 0.5) - roll) * 0.3;
    bend += (kmax * Math.tanh(((yr / Math.max(U, 0.8 * L, 0.2)) * 0.7) / kmax) - bend) * 0.35;
    let ta, tf;
    if (pr[0] === 1) {
      tf = Math.min(s / 0.706, 9);
      ta = 0.85 + 0.2 * kv + 0.15 * hh;
      if (tf < pr[1]) {
        ta *= Math.max(0.45, tf / pr[1]);
        tf = pr[1];
      }
    } else if (pr[0] === 2) {
      const th = cl(kv + hh, 0, 1);
      ta = 0.2 + 0.9 * th;
      tf = cl((Math.max(s, 0.8) / 0.706) * (0.6 + 0.7 * th), pr[1], 6);
    } else {
      ta = Math.min(1.1, 0.25 + 0.25 * ss(0.3, 1.8, s) + 0.55 * ss(1.8, 3.5, s) + 0.3 * kv * kv);
      tf = cl(s / 0.706, pr[1], 9);
    }
    amp += (ta - amp) * 0.4;
    ph += tf * indiv * TAU * dt;
    const q = base + k * CH;
    O[q] = X;
    O[q + 1] = Y;
    O[q + 2] = Z;
    O[q + 3] = yaw;
    O[q + 4] = pitch;
    O[q + 5] = roll;
    O[q + 6] = ph;
    O[q + 7] = amp;
    O[q + 8] = bend;
    O[q + 9] = pr[0] === 1 ? pr[3] : pr[3] * (1 - 0.8 * ss(2, 3.5, s));
  }
}

function swim(W, K, g, out) {
  const D = g.K,
    r = rng(g.seed),
    T = W.T,
    NK = Math.round(T * HZ) + 1,
    dt = 1 / HZ;
  const roam = D.mode === 'roam',
    lk = g.cloud || g.n < 6 ? 1 : 1 + ((K.loosen ?? 1) - 1) * (roam ? 1 : 0.35);
  const [ex, ez, ey] = [g.ext[0] * lk, g.ext[1] * lk, g.ext[2] * (1 + (lk - 1) * (roam ? 0.9 : 0.5))];
  let A = g.A,
    B = g.B,
    N = g.N;
  if (roam) {
    N = [0, 1, 0];
    B = [-A[2], 0, A[0]];
  } else {
    N = norm([N[0] * 0.8, N[1] + 0.5, N[2] * 0.8]);
    B = cross3(N, A);
  }
  const world = (a, b, c, o) => {
    o[0] = g.p[0] + A[0] * a + B[0] * b + N[0] * c;
    o[1] = g.p[1] + A[1] * a + B[1] * b + N[1] * c;
    o[2] = g.p[2] + A[2] * a + B[2] * b + N[2] * c;
    return o;
  };
  const near = W.bodies.filter((o) => {
    const R = g.rad + K.reach + o.span;
    for (let k = 0; k < W.NB; k += 2)
      if (Math.hypot(o.P[k * 3] - g.p[0], o.P[k * 3 + 1] - g.p[1], o.P[k * 3 + 2] - g.p[2]) < R) return true;
    return false;
  });
  const alarm = new Float32Array(NK);
  {
    let al = -1;
    const up = 1 - Math.exp(-dt / 0.4),
      dn = 1 - Math.exp(-dt / 2.5);
    for (let k = 0; k < NK; k++) {
      let best = 0;
      for (const o of near)
        for (let a = 0; a <= 1.2; a += 0.6) {
          const i = cl(Math.round((k / HZ + a) * W.BH), 0, W.NB - 1) * 3;
          const d = Math.max(
            0,
            Math.hypot(o.P[i] - g.p[0], (o.P[i + 1] - g.p[1]) * 1.2, o.P[i + 2] - g.p[2]) - o.span * 0.4 - g.rad * 0.4,
          );
          best = Math.max(best, 1 - ss(K.reach * 0.2, K.reach, d));
        }
      al = al < 0 ? best : al + (best - al) * (best > al ? up : dn);
      alarm[k] = al;
    }
  }
  g.alarm = 0;
  g.alarmAt = 0;
  for (let k = 0; k < NK; k++)
    if (alarm[k] > g.alarm) {
      g.alarm = alarm[k];
      g.alarmAt = k / HZ;
    }
  const over = [],
    NB_ = 12;
  if (g.cloud)
    for (const o of near) {
      const R = o.span * 0.5,
        row = [];
      for (let k = 0; k < NK; k++) {
        const m = W.at(o.b, k / HZ),
          v = W.view(k / HZ),
          c = proj(v, ...m.p, [0, 0, 0]),
          l = cross3(m.u, m.f);
        const pts = [];
        let x0 = c[0],
          x1 = c[0],
          y1 = c[1];
        for (let a = -0.9; a <= 0.91; a += 0.15)
          for (const e of [-0.5, -0.25, 0, 0.25, 0.55])
            for (const h of [-0.15, 0.15]) {
              const ee = e * (1 - 0.8 * Math.abs(a)),
                hh = h * 0.8;
              const q = proj(
                v,
                m.p[0] + (l[0] * a + m.f[0] * ee + m.u[0] * hh) * R,
                m.p[1] + (l[1] * a + m.f[1] * ee + m.u[1] * hh) * R,
                m.p[2] + (l[2] * a + m.f[2] * ee + m.u[2] * hh) * R,
                [0, 0, 0],
              );
              pts.push(q);
              x0 = Math.min(x0, q[0]);
              x1 = Math.max(x1, q[0]);
              y1 = Math.max(y1, q[1]);
            }
        const low = new Float32Array(NB_).fill(1e9),
          wd = Math.max(1e-3, x1 - x0);
        for (const q of pts) {
          const i = cl(Math.floor(((q[0] - x0) / wd) * NB_), 0, NB_ - 1);
          low[i] = Math.min(low[i], q[1]);
        }
        for (let i = 0; i < NB_; i++) if (low[i] > 1e8) low[i] = i ? low[i - 1] : c[1];
        const sm = low.map(
          (_, i) => 0.5 * low[i] + 0.5 * Math.min(low[i], low[Math.max(0, i - 1)], low[Math.min(NB_ - 1, i + 1)]),
        );
        row.push({ p: m.p, R, v, x0, wd, low: sm, y1, z: c[2] });
      }
      over.push(row);
    }
  const duck = g.cloud ? new Float32Array(NK) : null,
    duck2 = g.cloud ? new Float32Array(NK) : null;
  const sg = new Float32Array(NK * 3),
    tmp = [0, 0, 0];
  if (W.surge)
    for (let k = 0; k < NK; k++) {
      const o = W.surge.dispAt(g.p[0], g.p[1], g.p[2], k / HZ, tmp) || tmp;
      if (Number.isFinite(o[0])) sg.set([cl(o[0], -1, 1), cl(o[1], -1, 1), cl(o[2], -1, 1)], k * 3);
    }
  const lobes = [],
    many = g.n > 45,
    nl = many ? cl(Math.round(g.n / 22) + 1, 4, 7) : 2 + Math.floor(r() * 3),
    loose = roam || g.feature;
  const tilt = many ? (r() < 0.5 ? -1 : 1) * (0.25 + 0.45 * r()) : 0,
    bendA = many ? (r() - 0.5) * 1.2 : 0;
  for (let i = 0; i < nl; i++) {
    const l = {
      a: i ? (r() * 2 - 1) * 0.7 : (r() - 0.5) * 0.3,
      b: (r() * 2 - 1) * 0.55,
      c: (r() * 2 - 1) * 0.45,
      s: 0.28 + 0.2 * r(),
      w: 0.4 + r() * 1.4,
      yaw: gauss(r) * 0.2,
      lag: r() * 0.8,
      ph: r() * TAU,
    };
    if (many) {
      const u = nl > 1 ? (i / (nl - 1)) * 2 - 1 : 0;
      l.a = cl(u * 0.95 + (r() - 0.5) * 0.4, -1.1, 1.1);
      l.b = (r() * 2 - 1) * 0.6;
      l.c = cl(tilt * u + bendA * (u * u - 0.4) + (r() * 2 - 1) * 0.5, -1, 1);
      l.s = (loose ? 0.24 : 0.2) + 0.2 * r();
      l.w = (0.5 + 1.2 * r() * r()) * (1.3 - 0.6 * Math.abs(u));
      l.yaw = gauss(r) * (loose ? 0.16 : 0.22);
      l.lag = r() * 1.5;
    } else if (loose) {
      const side = i % 2 ? 1 : -1;
      if (i) {
        l.a = side * (0.6 + 0.55 * r());
        l.c = (r() * 2 - 1) * 0.8;
        l.s = 0.16 + 0.22 * r();
        l.w = 0.25 + 0.8 * r();
      } else {
        l.s = 0.2 + 0.1 * r();
        l.w = 1.6 + r();
      }
      l.yaw = gauss(r) * 0.12;
      l.lag = r() * 1.4;
    }
    lobes.push(l);
  }
  const wsum = lobes.reduce((s, l) => s + l.w, 0),
    ssum = D.sp.reduce((s, e) => s + e[1], 0);
  const pickSp = () => {
    let x = r() * ssum;
    for (const e of D.sp) {
      x -= e[1];
      if (x <= 0) return e;
    }
    return D.sp[0];
  };
  const only = D.one ? pickSp() : null;
  const alt = g.kind === 'anthias' && r() < 0.2,
    altD = g.kind === 'damsel' && r() < 0.2,
    yb = g.kind === 'fusilier' && r() < 0.15 && W.lensD(...g.p) > 10;
  const gph = r() * TAU;
  let guide = null;
  if (roam) {
    const [ra, rb] = g.roam || D.roam;
    const dir = r() < 0.5 ? 1 : -1,
      speed = D.speed * (0.85 + 0.3 * r());
    const th0 = r() * TAU;
    const mk = (k) => {
      const a = ra * k,
        b = rb * k,
        om = (speed / Math.sqrt((a * a + b * b) / 2)) * dir;
      return (t, o) => {
        const th = th0 + om * t,
          w = 1 + 0.12 * Math.sin(2 * th + gph),
          ca = Math.cos(th) * a * w,
          cb = Math.sin(th) * b * w;
        o[0] = A[0] * ca + B[0] * cb;
        o[1] = 0.25 * k * Math.sin(th + gph);
        o[2] = A[2] * ca + B[2] * cb;
        return o;
      };
    };
    const o = [0, 0, 0];
    for (let k = 1; k > 0.2; k *= 0.75) {
      guide = mk(k);
      let ok = true;
      for (let t = 0; t <= T && ok; t += 1.5) {
        guide(t, o);
        if (W.free(g.p[0] + o[0], g.p[1] + o[1] - ey * 0.5, g.p[2] + o[2]) < 0.4) ok = false;
      }
      if (ok) break;
    }
  }
  let face = W.face + gauss(r) * 0.5;
  if (g.N[1] < 0.7) {
    const ta = Math.atan2(A[0], A[2]);
    face = (Math.abs(wrapA(ta - face)) < Math.PI / 2 ? ta : ta + Math.PI) + gauss(r) * 0.3;
  }
  if (g.v) face = abeam(face, Math.atan2(g.p[0] - g.v.p[0], g.p[2] - g.v.p[2]), 1.1);
  const sight = sightOf(W, NK, () => g.p);
  const FS = new Float64Array(roam ? 0 : NK),
    FC = new Float64Array(roam ? 0 : NK);
  for (let k = 0; k < FS.length; k++) {
    const fa = face + 0.2 * Math.sin(0.2 * k * dt + gph);
    FS[k] = Math.sin(fa);
    FC[k] = Math.cos(fa);
  }
  const homes = [],
    P = new Float64Array(NK * 3),
    hot = new Float32Array(NK),
    o3 = [0, 0, 0],
    g3 = [0, 0, 0];
  const G = {
    W,
    NK,
    P,
    hot,
    sg,
    sight,
    roam,
    loose,
    guide,
    lagG: 0,
    g3,
    cx: W.cur[0] * 0.4,
    cz: W.cur[2] * 0.4,
    FS,
    FC,
    r,
  };
  let made = 0;
  for (let i = 0; i < g.n; i++) {
    const e = only || pickSp(),
      sp = e[0];
    let vr = mix(e[3][0], e[3][1], r());
    if (alt && sp === 1) vr = 0.62 + 0.35 * r();
    if (altD) vr = 0.55 + 0.4 * r();
    if (yb) vr = r() < 0.8 ? 0.82 + 0.16 * r() : 0.5 * r();
    const L = (g.L || e[2] * K.size) * (1 + (loose ? 0.15 : 0.11) * cl(gauss(r), -2, 2));
    let x = r() * wsum,
      lb = lobes[0];
    for (const l of lobes) {
      x -= l.w;
      if (x <= 0) {
        lb = l;
        break;
      }
    }
    const fringe = r() < (loose ? 0.2 : 0.14) ? (loose ? 2.2 : 1.7) : 1;
    const f = {
      L,
      sp,
      seed: r(),
      p1: r() * TAU,
      p2: r() * TAU,
      p3: r() * TAU,
      w1: 0.25 + 0.35 * r(),
      w2: 0.3 + 0.4 * r(),
      w3: 0.2 + 0.3 * r(),
      lag: r() * 0.4,
      bold: 0.75 + 0.5 * r(),
    };
    const clear = 0.12 + L * 0.7,
      wa = D.wander * (roam ? 1 + 1.8 * (lk - 1) : 1) * (0.6 + 0.8 * r());
    let ok = false;
    for (let tries = 0; tries < 10 && !ok; tries++) {
      const a = cl(lb.a + gauss(r) * lb.s * 1.25 * fringe, -1.5, 1.5) * ex,
        b = cl(lb.b + gauss(r) * lb.s * (many ? 1.8 : 1.25) * fringe, -1.5, 1.5) * ez;
      const c =
        (roam || g.feature || g.head
          ? cl(lb.c + gauss(r) * (loose ? lb.s * 1.4 : 0.42) * fringe, -1.4, 1.4)
          : cl(-0.6 + 1.5 * Math.pow(r(), 1.5) * (fringe > 1 ? 1.3 : 1) + lb.c * (many ? 0.6 : 0.4), -1, 1.6)) * ey;
      world(a, b, c, o3);
      if (g.cloud) {
        const u = cl(r() + lb.c * 0.2, 0, 1),
          w = 0.7 + 0.45 * Math.sin(Math.PI * (0.12 + 0.76 * u));
        const aa = cl(lb.a * 0.6 + gauss(r) * 0.45 * (fringe > 1 ? 1.4 : 1), -1.3, 1.3) * ex * w,
          bb = cl(lb.b * 0.6 + gauss(r) * 0.45, -1.3, 1.3) * ez * w;
        const C_ = g.cloud,
          k = ss(0, 0.6, u);
        o3[0] = mix(C_.top[0], C_.cx, k) + A[0] * aa + B[0] * bb;
        o3[2] = mix(C_.top[2], C_.cz, k) + A[2] * aa + B[2] * bb;
        const foot = Math.max(C_.base - 0.8, W.top(o3[0], o3[2])) + clear + 0.15;
        o3[1] = mix(Math.min(foot, C_.base + C_.H * 0.5), C_.base + C_.H, u);
      }
      if (W.free(o3[0], o3[1], o3[2]) < clear + 0.1) continue;
      if (roam && tries < 8) {
        let fine = true;
        for (let t = 0; t < T && fine; t += many ? 6 : 4) {
          guide(t, g3);
          if (W.free(o3[0] + g3[0], o3[1] + g3[1], o3[2] + g3[2]) < clear) fine = false;
        }
        if (!fine) continue;
      }
      const sep = L * 1.3 * lk;
      let clash = false;
      for (let j = Math.max(0, homes.length - 90); j < homes.length; j++)
        if (within(homes[j], o3, sep)) {
          clash = true;
          break;
        }
      if (clash && tries < 6) continue;
      ok = true;
    }
    if (!ok) continue;
    const h = (f.h = o3.slice());
    homes.push(h);
    if (W.lensD(...h) < K.lens * 0.8) continue;
    const lagG = lb.lag * 1.5 + f.lag * 1.5,
      gk = 0.85 + 0.3 * r(),
      br = 0.15,
      least = (g.cloud ? 0.75 : loose ? 0.76 : 0.85) + (loose ? 0.5 : 0.3) * f.seed,
      side = { s: 0, k: 0 };
    const ox = h[0] - g.p[0],
      oy = h[1] - g.p[1],
      oz = h[2] - g.p[2];
    const path = roam
      ? (t, o) => {
          guide(t - lagG - 0.8 * Math.sin(0.35 * t + f.p2), g3);
          const e = br * Math.sin(0.3 * t + lb.ph) + 0.12 * Math.sin(0.22 * t + f.p3);
          o[0] = h[0] + ox * e + g3[0] * gk + wa * Math.sin(f.w1 * t + f.p1);
          o[1] = h[1] + oy * e + g3[1] + 0.5 * wa * Math.sin(f.w2 * t + f.p2);
          o[2] = h[2] + oz * e + g3[2] * gk + wa * Math.cos(f.w3 * t + f.p3);
          return o;
        }
      : (t, o) => {
          o[0] = h[0] + wa * Math.sin(f.w1 * t + f.p1) + 0.4 * wa * Math.sin(f.w3 * 2.3 * t + f.p2);
          o[1] = h[1] + 0.5 * wa * Math.sin(f.w2 * t + f.p2);
          o[2] = h[2] + wa * Math.cos(f.w3 * t + f.p3) + 0.4 * wa * Math.sin(f.w1 * 1.9 * t + f.p1);
          return o;
        };
    let sh = [0, 0, 0];
    if (g.cloud) {
      sh = [
        (g.p[0] - h[0]) * -0.1,
        -Math.min(0.1 * f.bold, Math.max(0, h[1] - W.top(h[0], h[2]) - clear - 0.2)),
        (g.p[2] - h[2]) * -0.1,
      ];
    } else if (D.shelter > 0) {
      const base = roam ? g.p : h,
        gr = W.grad(...base),
        room = Math.max(0, W.free(...base) - clear - 0.1);
      const pull = Math.min(room * 0.85, (0.3 + 0.9 * D.shelter) * f.bold);
      sh = [-gr[0] * pull, -gr[1] * pull, -gr[2] * pull];
      for (let k = 0; k < 3; k++) sh[k] += (g.p[k] - h[k]) * (roam ? 0.2 : 0.3 * D.shelter);
      if (!roam)
        for (let i = 0; i < 4; i++) {
          if ([0.5, 1].every((u) => W.free(h[0] + sh[0] * u, h[1] + sh[1] * u, h[2] + sh[2] * u) >= clear)) break;
          sh = sh.map((v) => (i < 3 ? v * 0.6 : 0));
        }
    }
    let slip = [0, 0, 0];
    if (g.cloud) {
      const room = Math.max(0, h[1] - W.top(h[0], h[2]) - clear - 0.1),
        marg = 0.15 + 0.55 * f.seed * f.seed;
      let any = 0,
        excess = 0;
      for (let k = 0; k < NK; k++) {
        let d = 0;
        for (const row of over) {
          const e = row[k],
            dh = Math.hypot(h[0] - e.p[0], h[2] - e.p[2]);
          if (dh > 6) continue;
          const w3 = 1 - ss(e.R * 0.5, e.R * 1.0, dh);
          if (w3 > 0) d = Math.max(d, w3 * (h[1] - (e.p[1] - e.R * 0.22 - marg)));
          if (e.z > 1) {
            proj(e.v, h[0], h[1], h[2], o3);
            if (o3[2] > 1 && o3[2] < e.z + 2) {
              const sc = o3[2] * e.v.ty,
                u = (o3[0] - e.x0) / e.wd,
                out = Math.max(0, -u, u - 1) * e.wd * sc;
              const ws = (1 - ss(0.05, 0.8, out)) * (1 - ss(e.z + 1, e.z + 2, o3[2]));
              if (ws > 0 && o3[1] < e.y1 + 1.5 / sc)
                d = Math.max(d, ws * ((o3[1] - e.low[cl(Math.floor(u * NB_), 0, NB_ - 1)]) * sc + marg));
            }
          }
        }
        d = Math.max(0, d);
        excess = Math.max(excess, d - room);
        duck[k] = Math.min(room, d);
        any = Math.max(any, duck[k]);
      }
      if (excess > 0.2 && any > 0.05) {
        const s = (h[0] - g.p[0]) * A[0] + (h[2] - g.p[2]) * A[2] < 0 ? -1 : 1,
          m = Math.min(1.5, excess) / any;
        if (W.free(h[0] + A[0] * s * m * any, h[1] - any, h[2] + A[2] * s * m * any) > clear)
          slip = [A[0] * s * m, 0, A[2] * s * m];
      }
      if (any > 0.05) {
        g.dodged = (g.dodged || 0) + 1;
        const lead = Math.round((0.4 + f.lag) * HZ);
        for (let k = 0; k < NK; k++) {
          let m = 0;
          for (let j = -1; j <= lead; j++) m = Math.max(m, duck[cl(k + j, 0, NK - 1)]);
          duck2[k] = m;
        }
        let a = duck2[0];
        for (let k = 0; k < NK; k++) {
          a += (duck2[k] - a) * (duck2[k] > a ? 0.4 : 0.1);
          duck[k] = a;
        }
        a = duck[NK - 1];
        for (let k = NK - 1; k >= 0; k--) {
          a += (duck[k] - a) * (duck[k] > a ? 0.6 : 0.2);
          duck[k] = Math.max(a, duck[k]);
        }
      } else duck.fill(0);
    }
    const passes = [];
    for (const o of g.cloud ? [] : near) {
      const gp = K.gap,
        RA = o.span * 0.5 + gp + L * 0.6,
        RB = o.span * 0.2 + gp + 0.15 + L * 0.5,
        Q = 1.3;
      let bk = -1,
        bd = 1e9;
      const flush = () => {
        if (bk < 0) return;
        const t = bk / W.BH,
          m = W.at(o.b, t),
          pp = path(t, [0, 0, 0]);
        bk = -1;
        bd = 1e9;
        const { d, l, u } = travel(m);
        const rel = [pp[0] - m.p[0], pp[1] - m.p[1], pp[2] - m.p[2]];
        if (Math.abs(dot(rel, d)) > o.span * 0.6 + 1.5) return;
        const a = dot(rel, l) / RA,
          b = dot(rel, u) / RB,
          qq = Math.hypot(a, b);
        if (qq >= Q) return;
        let da, db;
        const w = 1 - ss(0, 0.8, qq);
        da = a + 0.4 * Math.sin(lb.ph) * w;
        db = (b > 0 ? b * 0.6 : b) - 0.4 * w + 0.15 * Math.sin(f.p2) * w;
        if (!roam && !g.feature && b < 0.5) {
          da *= 0.4;
          db = -1;
        }
        const dl = Math.hypot(da, db) || 1;
        da /= dl;
        db /= dl;
        const q2 = (1.05 + (Q - 1.05) * Math.pow(qq / Q, 1.3)) * (0.97 + 0.08 * f.bold);
        const vec = (da, db) => {
          const ea = (da * q2 - a) * RA,
            eb = (db * q2 - b) * RB;
          return [0, 1, 2].map((k) => l[k] * ea + u[k] * eb);
        };
        const fits = (v) => W.free(pp[0] + v[0], pp[1] + v[1], pp[2] + v[2]) > clear;
        let v = vec(da, db);
        if (!roam && !g.feature) for (let i = 0; i < 3 && !fits(v); i++) v = v.map((c) => c * 0.6);
        if (!fits(v))
          v =
            [
              [da, -db],
              [-da, db],
              [-da, -db],
              [Math.sign(da) || 1, 0.3],
              [0, 1],
            ]
              .map(([x, y]) => vec(x, y))
              .find(fits) || v.map((c) => c * 0.4);
        let mag = Math.hypot(...v);
        if (mag < 0.03) return;
        const most = roam || g.feature ? 2.6 : 1.6;
        if (mag > most) {
          v = v.map((c) => (c * most) / mag);
          mag = most;
        }
        passes.push({
          t,
          v,
          mag,
          lead: 0.7 + mag / (1.5 + 2 * L) + f.lag * 0.5,
          hold: 0.5 + 0.5 * f.seed,
          fall: 2.0 + mag * 1.0 + f.lag * 2,
        });
      };
      const lim = RA * Q + 0.5,
        box = lim + (roam ? 6 : 1);
      for (let k = 0; k < W.NB; k += 2) {
        if (Math.abs(o.P[k * 3] - h[0]) > box || Math.abs(o.P[k * 3 + 2] - h[2]) > box) {
          flush();
          continue;
        }
        path(k / W.BH, o3);
        const d = Math.hypot(o.P[k * 3] - o3[0], (o.P[k * 3 + 1] - o3[1]) * 1.6, o.P[k * 3 + 2] - o3[2]);
        if (d < lim) {
          if (d < bd) {
            bd = d;
            bk = k;
          } else if (d > bd + 2.5) flush();
        } else flush();
      }
      flush();
    }
    if (passes.length) g.dodged = (g.dodged || 0) + 1;
    const delay = Math.round((f.lag + dist(h, g.p) / 5) * HZ),
      ride = (roam ? 0.3 : 0.6) * (0.8 + 0.4 * f.seed);
    let dart = [0, 0, 0],
      dnext = r() * 3;
    const dcur = [0, 0, 0];
    for (let k = 0; k < NK; k++) {
      const t = k / HZ;
      path(t, o3);
      const al = alarm[Math.max(0, k - delay)] * Math.min(1, f.bold);
      let px = o3[0] + sh[0] * al,
        py = o3[1] + sh[1] * al,
        pz = o3[2] + sh[2] * al,
        hh = al * 0.4;
      if (duck) {
        const C_ = g.cloud,
          away = Math.max(C_.t0 - t, t - C_.t1, Math.abs(t - g.tv) - 4.5);
        if (away > 0) py -= Math.max(0, Math.max(0, h[1] - C_.base) * 0.5 - duck[k]) * ss(0, 4, away);
      }
      if (duck && duck[k] > 0) {
        py -= duck[k];
        px += (h[0] - g.p[0]) * 0.15 * duck[k] + slip[0] * duck[k];
        pz += (h[2] - g.p[2]) * 0.15 * duck[k] + slip[2] * duck[k];
        hh = Math.max(hh, Math.min(0.7, duck[k]));
      }
      if (!roam) {
        if (t > dnext) {
          dnext = t + 1.2 + r() * 3.5;
          const s = L * (0.8 + 1.8 * r());
          dart = [gauss(r) * s, gauss(r) * s * 0.4, gauss(r) * s];
        }
        for (let c = 0; c < 3; c++) dcur[c] += (dart[c] - dcur[c]) * 0.3;
        px += dcur[0];
        py += dcur[1];
        pz += dcur[2];
      }
      for (const ps of passes) {
        const s = t - ps.t;
        if (s < -ps.lead || s > ps.hold + ps.fall) continue;
        const en = s < 0 ? ss(-ps.lead, -0.1, s) : 1 - ss(ps.hold, ps.hold + ps.fall, s);
        px += ps.v[0] * en;
        py += ps.v[1] * en;
        pz += ps.v[2] * en;
        hh = Math.max(hh, (s < ps.hold ? en : en * 0.5) * Math.min(1, 0.3 + ps.mag));
      }
      P[k * 3] = px + sg[k * 3] * ride;
      P[k * 3 + 1] = py + sg[k * 3 + 1] * ride;
      P[k * 3 + 2] = pz + sg[k * 3 + 2] * ride;
      hot[k] = hh;
    }
    const cap = Math.min(2.0, Math.max(1.2, L * 7)),
      amax = 4 + L * 8;
    let X = P[0],
      Y = P[1],
      Z = P[2],
      vx = (P[3] - P[0]) * HZ,
      vy = cl((P[4] - P[1]) * HZ, -0.9, 0.9),
      vz = (P[5] - P[2]) * HZ;
    {
      const v0 = Math.hypot(vx, vy, vz);
      if (v0 > cap) {
        vx *= cap / v0;
        vy *= cap / v0;
        vz *= cap / v0;
      }
    }
    const pr = PROF[sp],
      base = out.n * NK * CH,
      O = out.D;
    const yaw = roam && Math.hypot(vx, vz) > 0.02 ? Math.atan2(vx, vz) : face,
      ph = r() * TAU;
    const jy = gauss(r) * (roam ? 0.17 : g.cloud ? 0.3 : 0.24) + lb.yaw,
      jp = cl(gauss(r), -1.8, 1.8) * (loose ? 0.055 : 0.045),
      indiv = 0.9 + 0.2 * r();
    const kick = r() * 1.5;
    const trB = (pr[0] === 1 ? 1.8 : 2.6) * (sp >= 8 || sp === 4 ? 0.6 : 1),
      kmax = (pr[5] * 0.7) / L;
    G.lagG = lagG;
    follow(
      G,
      { L, clear, ride, cap, amax, pr, least, side, jy, jp, indiv, trB, kmax, X, Y, Z, vx, vy, vz, yaw, ph, kick },
      O,
      base,
    );
    let bad = 0,
      sunk = 0;
    for (let k = 0; k < NK; k += 4) {
      const v = W.view(k / HZ),
        q = base + k * CH,
        dx = O[q] - v.p[0],
        dy = O[q + 1] - v.p[1],
        dz = O[q + 2] - v.p[2];
      if (dx * dx + dy * dy + dz * dz < (K.lens * 0.75) ** 2) {
        bad = 9;
        break;
      }
      if ((W.rock(O[q], O[q + 1], O[q + 2]) < 0 || O[q + 1] < W.top(O[q], O[q + 2]) - 0.3) && ++sunk > 2) {
        bad = 9;
        break;
      }
      const m = v.m;
      if (!m) continue;
      proj(v, O[q], O[q + 1], O[q + 2], o3);
      if (
        o3[2] > 0.3 &&
        o3[2] < m.z - 0.4 &&
        ((o3[0] - m.x) / (m.rx + 0.02)) ** 2 + ((o3[1] - m.y) / (m.ry + 0.02)) ** 2 < 0.8
      )
        bad++;
    }
    const Lf = bad > (L > 0.3 ? 0 : 2) ? 0 : g.cloud ? L : fitView(W, K, O, base, NK, L, sp);
    if (!Lf) {
      g.dropped = (g.dropped || 0) + 1;
      continue;
    }
    out.sp.push(sp);
    out.L.push(Lf);
    out.vr.push(vr);
    out.seed.push(f.seed);
    out.n++;
    made++;
  }
  g.made = made;
}

function knotsOf(sim, t, r) {
  const n = sim.count,
    o = new Float32Array(12),
    P = [],
    c = [0, 0, 0],
    h = [0, 0];
  for (let i = 0; i < n; i++) {
    sim.sample(i, t, o);
    P.push([o[0], o[1], o[2]]);
    for (let k = 0; k < 3; k++) c[k] += o[k] / n;
    h[0] += o[3];
    h[1] += o[5];
  }
  const hl = Math.hypot(h[0], h[1]) || 1,
    fx = h[0] / hl,
    fz = h[1] / hl;
  const Q = P.map((p) => {
    const x = p[0] - c[0],
      z = p[2] - c[2];
    return [x * fx + z * fz, p[1] - c[1], -x * fz + z * fx];
  });
  const sd = [0, 1, 2].map((k) => Math.sqrt(Q.reduce((s, q) => s + q[k] * q[k], 0) / Math.max(1, n)) || 0.5);
  const nk = cl(Math.round(n / 18), 2, 7),
    K_ = [];
  for (let i = 0; i < nk; i++) {
    const a = i ? (i % 2 ? 1 : -1) * (0.7 + 0.9 * r()) : (r() - 0.5) * 0.6,
      b = i ? (i % 4 < 2 ? 1 : -1) * (0.3 + 0.8 * r()) : (r() - 0.5) * 0.5;
    K_.push({
      at: [a * sd[0], b * sd[1], (r() * 2 - 1) * 0.8 * sd[2]],
      w: i ? 0.5 + 0.8 * r() : 1.8,
      pull: (i ? 0.4 + 0.3 * r() : 0.6) * (n > 80 ? 0.7 : 1),
      yaw: gauss(r) * 0.12,
    });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const q = Q[i];
    if (r() < 0.14) {
      const s = q[1] < 0 ? -1 : 1;
      out.push({
        d: [
          -(0.6 + 1.4 * r()) * sd[0] * (r() < 0.75 ? 1 : -0.8),
          s * (0.2 + 0.6 * r()) * sd[1] * (s > 0 ? 0.4 : 0.8),
          (r() * 2 - 1) * sd[2],
        ],
        yaw: gauss(r) * 0.2,
      });
      continue;
    }
    let best = K_[0],
      bd = 1e9;
    for (const k of K_) {
      const d =
        Math.hypot((q[0] - k.at[0]) / sd[0], (q[1] - k.at[1]) / sd[1], (q[2] - k.at[2]) / sd[2]) / Math.sqrt(k.w) +
        0.5 * r();
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    const p = best.pull * (0.6 + 0.7 * r());
    out.push({
      d: [0, 1, 2].map((k) => cl((best.at[k] * 1.25 - q[k]) * p, -1.8, 1.8)),
      yaw: best.yaw + gauss(r) * 0.16,
    });
  }
  const m = [0, 1, 2].map((k) => out.reduce((s, e) => s + e.d[k], 0) / Math.max(1, n));
  for (const e of out) for (let k = 0; k < 3; k++) e.d[k] -= m[k];
  return out;
}

function writeShoal(W, K, g, out) {
  const sim = g.sim,
    r = rng(g.seed),
    NK = Math.round(W.T * HZ) + 1,
    dt = 1 / HZ,
    [sp, , v0, v1] = g.C.cast,
    pr = PROF[sp];
  const o = new Float32Array(12),
    q3 = [0, 0, 0],
    Y = new Float64Array(NK),
    U = new Float64Array(NK),
    Dr = new Float64Array(NK),
    R = new Float64Array(NK);
  let made = 0;
  const prints = [];
  if (g.cross)
    for (let d = -3; d <= 3; d += 0.25) {
      const t = g.cross.t + d;
      if (t < 0 || t > W.T) continue;
      const v = W.view(t);
      prints.push({ k: Math.round(t * HZ), v, B: bodyPrint(v, W.at(g.cross.b, t)) });
    }
  const edges = [];
  if (g.cross) {
    const s = W.shotAt(g.cross.t),
      k0 = Math.ceil(Math.max(s.t0, g.cross.t - 6) * HZ),
      k1 = Math.min(NK - 1, Math.floor(Math.min(s.t1 - 0.05, g.cross.t + 6) * HZ));
    for (const b of W.bodies) {
      let any = b.b === g.cross.b;
      for (let k = k0; k <= k1 && !any; k += 4) if (dist(W.at(b.b, k / HZ).p, g.track(k / HZ)) < 8) any = true;
      if (!any) continue;
      const row = [];
      for (let k = k0; k <= k1; k++) {
        const v = keyView(W, k / HZ),
          B = bodyPrint(v, W.at(b.b, k / HZ));
        row.push(B.c[2] > 1.5 ? { v, B, E: edgesOf(B) } : null);
      }
      edges.push({ k0, row });
    }
  }
  const push = new Float32Array(NK),
    push2 = new Float32Array(NK),
    acc = new Float32Array(NK);
  const sight = sightOf(W, NK, g.track || (() => g.p)),
    cutK = Uint8Array.from({ length: NK }, (_, k) => (sight.cut(k) ? 1 : 0));
  const knots = knotsOf(sim, g.cross ? cl(g.cross.t + (g.cross.t > 6 ? -5 : 5), 0, W.T) : W.T / 2, r);
  const HD = new Float32Array(NK * 3),
    CE = new Float32Array(NK * 3);
  {
    let hx = 0,
      hz = 0;
    for (let k = 0; k < NK; k++) {
      const t = Math.min(k / HZ, sim.duration);
      let ax = 0,
        az = 0,
        cx = 0,
        cy = 0,
        cz = 0,
        m = 0;
      for (let i = 0; i < sim.count; i += 3, m++) {
        sim.sample(i, t, o);
        ax += o[3];
        az += o[5];
        cx += o[0];
        cy += o[1];
        cz += o[2];
      }
      const l = Math.hypot(ax, az) || 1;
      ax /= l;
      az /= l;
      if (!k) {
        hx = ax;
        hz = az;
      } else {
        hx += (ax - hx) * 0.08;
        hz += (az - hz) * 0.08;
        const e = Math.hypot(hx, hz) || 1;
        hx /= e;
        hz /= e;
      }
      HD[k * 3] = hx;
      HD[k * 3 + 1] = hz;
      HD[k * 3 + 2] = g.cross ? 0.5 + 0.5 * ss(1, 4, Math.abs(t - g.cross.t)) : 1;
      m = Math.max(1, m);
      CE[k * 3] = cx / m;
      CE[k * 3 + 1] = cy / m;
      CE[k * 3 + 2] = cz / m;
    }
  }
  let frame = null;
  if (g.cross) {
    const c = g.cross,
      v = c.v,
      b = proj(v, ...c.m.p, [0, 0, 0]),
      k = (b[2] * v.ty) / Math.max(0.7, v.u[1]);
    const aw = norm([c.d[0], 0, c.d[2]]);
    frame = {
      rx: v.r[0],
      rz: v.r[2],
      ax: aw[0],
      az: aw[2],
      y: c.m.p[1],
      roof: c.m.p[1] + Math.max(0.9, (0.85 - b[1]) * k),
      at: c.t,
    };
  }
  for (let i = 0; i < sim.count; i++) {
    const L = sim.lengths[i] * (1 + 0.1 * cl(gauss(r), -2, 1.3)),
      base = out.n * NK * CH,
      O = out.D,
      least = 0.75 + 0.45 * r(),
      side = { s: 0, k: 0 };
    const kn = knots[i],
      jp = gauss(r) * 0.05,
      ph2 = r() * TAU;
    let give = 1;
    for (let k = 0; k < NK; k += 12) {
      sim.sample(i, Math.min(k / HZ, sim.duration), o);
      const hx = HD[k * 3],
        hz = HD[k * 3 + 1];
      while (
        give > 0.2 &&
        W.free(
          o[0] + (kn.d[0] * hx - kn.d[2] * hz) * give,
          o[1] + kn.d[1] * give,
          o[2] + (kn.d[0] * hz + kn.d[2] * hx) * give,
        ) < 0.4
      )
        give *= 0.6;
    }
    for (let k = 0; k < NK; k++) {
      sim.sample(i, Math.min(k / HZ, sim.duration), o);
      const q = base + k * CH,
        hx = HD[k * 3],
        hz = HD[k * 3 + 1],
        s = give * HD[k * 3 + 2] * (0.85 + 0.15 * Math.sin(k * 0.05 + ph2));
      O[q] = o[0] + (kn.d[0] * hx - kn.d[2] * hz) * s;
      O[q + 1] = o[1] + kn.d[1] * s * (g.cross ? 0.5 : 1);
      O[q + 2] = o[2] + (kn.d[0] * hz + kn.d[2] * hx) * s;
      if (frame) {
        const w = 1 - ss(3, 7, Math.abs(k / HZ - frame.at));
        if (w > 0) {
          const ex = O[q] - CE[k * 3],
            ez = O[q + 2] - CE[k * 3 + 2];
          const a = cl((ex * frame.rx + ez * frame.rz) * 0.35, -0.8, 0.8) * w,
            b = -cl((ex * frame.ax + ez * frame.az) * 0.3, -0.6, 0.6) * w;
          O[q] += a * frame.rx + b * frame.ax;
          O[q + 2] += a * frame.rz + b * frame.az;
          const h = O[q + 1] - frame.y,
            room = frame.roof - frame.y;
          if (h > 0) O[q + 1] -= w * Math.min(1.2, h - room * Math.tanh((h * 0.9) / room));
        }
      }
      let y = Math.atan2(o[3], o[5]) + kn.yaw + 0.08 * Math.sin(k * 0.09 + ph2);
      if (sight.w[k] > 0.01) y += cl(wrapA(abeam(y, sight.az[k], least, side) - y) * sight.w[k], -0.5, 0.5);
      Y[k] = k ? Y[k - 1] + (cutK[k] ? wrapA(y - Y[k - 1]) : cl(wrapA(y - Y[k - 1]), -0.6, 0.6)) : y;
      O[q + 3] = Y[k];
      O[q + 4] = cl(0.22 * Math.tanh(Math.asin(cl(o[4], -0.6, 0.6)) / 0.3) + jp, -0.27, 0.27);
      U[k] = o[11];
      Dr[k] = cl((o[10] - 0.5) * 2, 0, 1);
    }
    let bad = 0,
      inside = 0;
    for (let k = 1; k < NK; k++) {
      const q = base + k * CH;
      if (Math.hypot(O[q] - O[q - CH], O[q + 1] - O[q - CH + 1], O[q + 2] - O[q - CH + 2]) * HZ > 3.5) {
        bad = 9;
        break;
      }
      if (
        k % 4 === 0 &&
        (W.rock(O[q], O[q + 1], O[q + 2]) < 0 || O[q + 1] < W.top(O[q], O[q + 2]) - 0.3) &&
        ++inside > 2
      ) {
        bad = 9;
        break;
      }
    }
    if (bad <= 2 && edges.length) {
      acc.fill(0);
      const marg = 0.12 + 1.0 * r() * r();
      for (const { k0, row } of edges) {
        push.fill(0);
        let cu = 0,
          cd = 0;
        const hits = [];
        for (let j = 0; j < row.length; j++) {
          const e = row[j];
          if (!e) continue;
          const k = k0 + j,
            q = base + k * CH;
          proj(e.v, O[q], O[q + 1] + acc[k], O[q + 2], q3);
          if (q3[2] < 1 || q3[2] > e.B.c[2] + 1.2) continue;
          const E = e.E,
            sc = q3[2] * e.v.ty,
            u = (q3[0] - E.x0) / E.wd,
            out = Math.max(0, -u, u - 1) * E.wd * sc;
          const w = (1 - ss(0, 0.9, out)) * (1 - ss(e.B.c[2] + 0.6, e.B.c[2] + 1.2, q3[2]));
          if (w <= 0) continue;
          const c = cl(Math.floor(u * E.M), 0, E.M - 1),
            up = (E.hi[c] - q3[1]) * sc + marg,
            dn = (q3[1] - E.lo[c]) * sc + marg;
          if (up <= 0 || dn <= 0) continue;
          const f = 1 / Math.max(0.7, e.v.u[1]);
          hits.push(k, up * f, dn * f, w);
          cu += up * w;
          cd += dn * w;
        }
        if (!hits.length) continue;
        const side = cu * (frame ? 1 + 0.8 * (1 - ss(1.2, 2.4, frame.roof - frame.y)) : 1) < cd ? 1 : -1;
        for (let j = 0; j < hits.length; j += 4)
          push[hits[j]] = side * hits[j + 3] * Math.min(2.6, hits[j + (side > 0 ? 1 : 2)]);
        for (let k = 0; k < NK; k++) {
          let m = 0;
          for (let j = -2; j <= 3; j++) m = Math.max(m, side * push[cl(k + j, 0, NK - 1)]);
          push2[k] = m;
        }
        let a = 0;
        for (let k = 0; k < NK; k++) {
          a = Math.max(push2[k], a - 0.1);
          push[k] = a;
        }
        a = 0;
        for (let k = NK - 1; k >= 0; k--) {
          a = Math.max(push[k], a - 0.13);
          push[k] = a;
          acc[k] += side * a;
        }
      }
      for (let k = 0; k < NK; k++) {
        if (!acc[k]) continue;
        const q = base + k * CH,
          room = acc[k] < 0 ? Math.max(0, O[q + 1] - W.top(O[q], O[q + 2]) - 0.4) : 9;
        O[q + 1] += Math.max(acc[k], -room);
      }
    }
    let on = 0;
    for (const e of prints) {
      if (bad > 2) break;
      const q = base + Math.min(NK - 1, e.k) * CH;
      if (onBody(e.B, proj(e.v, O[q], O[q + 1], O[q + 2], q3)) && ++on > 1) bad = 9;
    }
    for (let k = 0; k < NK && bad < 9; k += 4) {
      const v = W.view(k / HZ),
        q = base + k * CH;
      if (Math.hypot(O[q] - v.p[0], O[q + 1] - v.p[1], O[q + 2] - v.p[2]) < K.lens * 0.8) {
        bad = 9;
        break;
      }
      const m = v.m;
      if (!m || (g.cross && Math.abs(k / HZ - g.cross.t) < 5.5)) continue;
      proj(v, O[q], O[q + 1], O[q + 2], q3);
      if (
        q3[2] > 0.3 &&
        q3[2] < m.z - 0.4 &&
        ((q3[0] - m.x) / (m.rx + 0.02)) ** 2 + ((q3[1] - m.y) / (m.ry + 0.02)) ** 2 < 0.8
      )
        bad++;
    }
    const Lf = bad > 2 ? 0 : fitView(W, K, O, base, NK, L, sp, g.cross);
    if (!Lf) {
      g.dropped = (g.dropped || 0) + 1;
      continue;
    }
    for (let k = 0; k < NK; k++) {
      let a = Math.max(0, k - 2),
        b = Math.min(NK - 1, k + 2);
      for (let j = a + 1; j <= b; j++)
        if (cutK[j]) {
          if (j <= k) a = j;
          else {
            b = j - 1;
            break;
          }
        }
      R[k] = b > a ? (Y[b] - Y[a]) / ((b - a) * dt) : 0;
    }
    const kmax = pr[5] / L,
      indiv = 0.92 + 0.16 * r();
    let ph = r() * TAU;
    for (let k = 0; k < NK; k++) {
      const q = base + k * CH,
        s = U[k] / L;
      let amp = 1.0 + Dr[k] * 0.15,
        f = Math.min(s / 0.706, 12);
      if (f < pr[1]) {
        amp *= Math.max(0.35, f / pr[1]);
        f = pr[1];
      }
      ph += f * indiv * TAU * dt;
      O[q + 5] = cl(-pr[4] * Math.tanh(R[k] * Math.min(1, 0.4 + s * 0.3) * 0.9), -0.85, 0.85);
      O[q + 6] = ph;
      O[q + 7] = amp;
      O[q + 8] = kmax * Math.tanh(R[k] / Math.max(U[k], 0.8 * L, 0.15) / kmax);
      O[q + 9] = pr[3] + 0.5 * (1 - ss(0.6, 1.8, s));
    }
    out.sp.push(sp);
    out.L.push(Lf);
    out.vr.push(mix(v0, v1, r()));
    out.seed.push(r());
    out.n++;
    made++;
  }
  g.made = made;
  g.alarm = g.cross ? 1 : 0;
  g.alarmAt = g.cross ? g.cross.t : 0;
  delete g.sim;
}

function trimOne(W, K, D, src, NK, L, views, q3, cap) {
  const C = 8,
    lens = K.lens,
    lens2 = lens * lens * 1.0001;
  let bad = 0,
    inside = 0,
    most = 0,
    second = 0;
  for (let k = 0; k < NK; k += 2) {
    const a = src + k * C,
      v = views[k >> 1],
      x = D[a],
      y = D[a + 1],
      z = D[a + 2];
    const ex = x - v.p[0],
      ey = y - v.p[1],
      ez = z - v.p[2];
    if (!(ex * ex + ey * ey + ez * ez > lens2) && Math.hypot(ex, ey, ez) < lens) return -1;
    if (k) {
      const jx = x - D[a - 2 * C],
        jy = y - D[a + 1 - 2 * C],
        jz = z - D[a + 2 - 2 * C];
      if (jx * jx + jy * jy + jz * jz > 0.63 && Math.hypot(jx, jy, jz) * 4 > 3.2) return -1;
    }
    proj(v, x, y, z, q3);
    if (q3[2] < 0.3 || Math.abs(q3[0]) > ASP * 1.1 || Math.abs(q3[1]) > 1.1) continue;
    if (k % 4 === 0 && q3[2] < 30 && (W.rock(x, y, z) < 0 || y < W.top(x, z) - 0.4) && ++inside > 2) return -1;
    const px = (L * 540) / (q3[2] * v.ty);
    if (px > most) {
      second = most;
      most = px;
    } else if (px > second) second = px;
    const m = v.m;
    if (m && q3[2] < m.z - 0.4 && ((q3[0] - m.x) / (m.rx + 0.02)) ** 2 + ((q3[1] - m.y) / (m.ry + 0.02)) ** 2 < 0.8)
      bad++;
  }
  const fit = second > cap ? cap / second : 1;
  return bad > 4 || fit < 0.6 ? -1 : L * Math.max(fit, 0.78);
}
function trimSchool(W, K, b) {
  const C = 8,
    NK = b.K,
    q3 = [0, 0, 0],
    cap = K.pxMost * 1.1;
  let n = 0;
  const views = [];
  for (let k = 0; k < NK; k += 2) views.push(W.view(k / 8));
  for (let i = 0; i < b.n; i++) {
    const src = i * NK * C,
      L = trimOne(W, K, b.D, src, NK, b.L[i], views, q3, cap);
    if (L < 0) continue;
    if (n !== i) {
      b.D.copyWithin(n * NK * C, src, src + NK * C);
      for (const f of ['form', 'seed', 'shade', 'hz']) b[f][n] = b[f][i];
    }
    b.L[n++] = L;
  }
  b.dropped = b.n - n;
  b.n = n;
  for (const f of ['form', 'seed', 'shade', 'hz', 'L']) b[f] = b[f].subarray(0, n);
}

export async function reefLife(ctx) {
  const t0 = performance.now(),
    K = { ...KNOBS, ...((ctx.options && ctx.options.reefLife) || {}) };
  const W = survey(ctx),
    t1 = performance.now();
  const { groups, cands } = plan(W, K),
    t2 = performance.now();
  const NK = Math.round(W.T * HZ) + 1,
    cap = groups.reduce((s, g) => s + g.n, 0);
  const out = { D: new Float32Array(Math.max(1, cap) * NK * CH), n: 0, sp: [], L: [], vr: [], seed: [] };
  const list = [];
  for (const g of groups) {
    const start = out.n;
    (g.sim ? writeShoal : swim)(W, K, g, out);
    g.start = start;
    if (g.made) list.push({ id: g.kind + list.length, kind: g.kind, start, count: g.made });
  }
  const n = out.n,
    D = byKey(out.D, n, NK, CH),
    L = Float32Array.from(out.L),
    VR = Float32Array.from(out.vr),
    SD = Float32Array.from(out.seed);
  const PF = Float32Array.from(out.sp, (s, i) => PROF[s][2] * (0.85 + 0.3 * SD[i]) * TAU);
  const r1 = (v) => Math.round(v * 10) / 10;
  const cutT = new Float32Array(NK).fill(-1);
  const info = {
    loadMs: Math.round(performance.now() - t0),
    surveyMs: Math.round(t1 - t0),
    planMs: Math.round(t2 - t1),
    count: n,
    cands,
    captured: W.C.captured,
    crossings: groups
      .filter((g) => g.cross)
      .map((g) => ({
        body: g.cross.b,
        t: g.cross.t,
        mark: g.cross.mark,
        reef: r1(g.cross.n[3]),
        n: g.made,
        dropped: g.dropped || 0,
        at: g.p.map(r1),
        cast: g.C.name,
        up: r1(g.sieve.up),
        near: r1(g.sieve.near),
        angle: Math.round(g.cr),
      })),
    stations: groups
      .filter((g) => g.cloud)
      .map((g) => ({ t: g.tv, n: g.made, height: r1(g.cloud.H), at: g.p.map(r1) })),
    schools: W.schools ? W.schools.groups.map((b) => `${b.id}:${b.n}`) : [],
    total: n + (W.schools ? W.schools.groups.reduce((s, b) => s + b.n, 0) : 0),
    features: groups
      .filter((g) => g.feature || g.head)
      .map((g) => `${g.shot}:${g.C ? g.C.name : g.kind}:${g.made}@${g.p.map(r1).join(',')}`),
    groups: groups.map(
      (g) =>
        `${g.kind}:${g.made}/${g.n}@${g.p.map(r1).join(',')} s${g.shot ?? '-'} al${g.alarm.toFixed(1)}@${g.alarmAt} dg${g.dodged || 0} dr${g.dropped || 0}`,
    ),
  };
  return {
    count: n,
    species: Uint8Array.from(out.sp),
    groups: list,
    info,
    plan: groups,
    world: W,
    big: W.schools,
    evaluate(t, o) {
      const x = cl(t * HZ, 0, NK - 1.0001),
        k = x | 0,
        u = x - k;
      for (let i = 0, a = k * n * CH; i < n; i++, a += CH) {
        const b = a + n * CH,
          q = i * 16;
        o[q] = D[a] + (D[b] - D[a]) * u;
        o[q + 1] = D[a + 1] + (D[b + 1] - D[a + 1]) * u;
        o[q + 2] = D[a + 2] + (D[b + 2] - D[a + 2]) * u;
        o[q + 3] = L[i];
        const uy = cutT[k] < 0 ? u : t < cutT[k] ? 0 : 1;
        const y = D[a + 3] + (D[b + 3] - D[a + 3]) * uy,
          p = D[a + 4] + (D[b + 4] - D[a + 4]) * u,
          cp = Math.cos(p);
        o[q + 4] = Math.sin(y) * cp;
        o[q + 5] = Math.sin(p);
        o[q + 6] = Math.cos(y) * cp;
        o[q + 7] = D[a + 5] + (D[b + 5] - D[a + 5]) * u;
        o[q + 8] = turn(D[a + 6] + (D[b + 6] - D[a + 6]) * u);
        o[q + 9] = D[a + 7] + (D[b + 7] - D[a + 7]) * u;
        o[q + 10] = D[a + 8] + (D[b + 8] - D[a + 8]) * u;
        o[q + 11] = turn(t * PF[i] + SD[i] * 40);
        o[q + 12] = D[a + 9] + (D[b + 9] - D[a + 9]) * u;
        o[q + 13] = 0.55;
        o[q + 14] = VR[i];
        o[q + 15] = SD[i];
      }
    },
  };
}
