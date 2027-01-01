import * as __G from '../../lib/l1gen.js';
import { print as __print } from '../../lib/l1genh.js';
import * as __L1 from '../../lib/l1snap.js';

import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  noise3,
  perp,
  anyPerp,
  toW,
  toL,
  dirW,
  dirL,
  mat,
  mixF,
  TAU,
} from './math.js';
import { Mesh, deformer } from './mesh.js';
import { FACES } from './shape.js';
import { finish, text, STOW, STRAP, LABEL, METAL, ZIP, PLAIN, PLATE } from './fabric.js';
import { baked } from './bagmesh.js';
import { volume } from './press.js';
import * as LP from './lockplan.js';
import { contactPass, HANDLE, SECTION, restU } from './touch.js';
import { giveWay } from './x13clip-out-lock-give.js';
import { asWas as x13clipAsWas } from '../gear/x13clip-f2-suit-lock.js';
import { easeFeet } from './x13clip-f2-lock-feet.js';
const HZ = 30;
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
const bell = (x, w) => Math.exp(-((x / w) ** 2));

/*                                                                                                 */
function shapeOf(h, o = {}) {
  const r = o.round ?? 0.07,
    P = o.pillow ?? 0.03,
    seed = o.seed ?? 1,
    c = h.map((v) => v - P * 0.8);
  const straps = o.straps || [],
    sw = o.strapW ?? 0.05,
    ax = o.strapAxis ?? 0;
  const lump = o.lump ?? 0.012,
    quilt = o.quilt || 0;
  const prof = o.soft
    ? (v, H) => {
        const u = clamp(Math.abs(v) / H);
        return 1 - 0.65 * smooth(0.1, 1, u);
      }
    : (v, H) => Math.sin(Math.PI * clamp((v / H + 1) / 2)) ** 0.6;
  function swell(q) {
    const n = [0, 1, 2].map((i) =>
        o.soft ? (Math.max(0, Math.abs(q[i]) - (c[i] - r)) / r) ** 2 + 1e-6 : (Math.abs(q[i]) / c[i]) ** 8,
      ),
      ws = n[0] + n[1] + n[2] || 1;
    const p = [0, 1, 2].map((i) => prof(q[i], c[i]));
    let hold = 1;
    for (const s of straps) hold = Math.min(hold, 0.25 + 0.75 * smooth(sw * 0.4, sw * 0.5 + 0.07, Math.abs(q[ax] - s)));
    const k = o.gain || [1, 1, 1];
    let s =
      ((n[0] * p[1] * p[2] * k[0] * (ax === 0 ? 1 : hold) +
        n[1] * p[0] * p[2] * k[1] * (ax === 1 ? 1 : hold) +
        n[2] * p[0] * p[1] * k[2] * hold) /
        ws) *
      P;
    const body = smooth(0, P * 0.6, s);
    s += (noise3(q[0] * 6 + seed, q[1] * 6, q[2] * 6 + seed) - 0.5) * 2 * lump * body;
    s += (noise3(q[0] * 13, q[1] * 13 + seed, q[2] * 13) - 0.5) * lump * 0.5 * body;
    if (o.extra)
      s +=
        o.extra(
          q,
          n.map((v) => v / ws),
        ) * body;
    if (quilt) {
      const f = (a, b) => {
        const u = ((a + b) * 0.7071) / quilt,
          v = ((a - b) * 0.7071) / quilt;
        return Math.min(Math.sin(Math.PI * (u - Math.floor(u))), Math.sin(Math.PI * (v - Math.floor(v))));
      };
      s += ((n[0] * f(q[1], q[2]) + n[1] * f(q[0], q[2]) + n[2] * f(q[0], q[1])) / ws) * 0.008 * body * hold;
    }
    return s;
  }
  function at(q, lift = 0) {
    const k = [0, 1, 2].map((i) => clamp(q[i], -(c[i] - r), c[i] - r)),
      n = norm([q[0] - k[0], q[1] - k[1], q[2] - k[2]]);
    const p = mad(k, n, r + swell(q) + lift);
    return { p: o.warp ? o.warp(p) : p, n };
  }
  const box = (F, u, v) => {
    const q = [0, 0, 0];
    q[F.a] = F.s * c[F.a];
    q[F.u] = F.us * u;
    q[F.v] = F.vs * v;
    return q;
  };
  function on(F, u, v, lift = 0) {
    if (o.soft) return softOn(F, u, v, lift);
    const a = at(box(F, u, v), lift),
      e = 0.006,
      cl = (x, k) => clamp(x, -c[k], c[k]);
    const du = sub(at(box(F, cl(u + e, F.u), v)).p, at(box(F, cl(u - e, F.u), v)).p),
      dv = sub(at(box(F, u, cl(v + e, F.v))).p, at(box(F, u, cl(v - e, F.v))).p);
    return { p: a.p, n: norm(cross(du, dv), a.n) };
  }
  function over(q) {
    for (let i = 0; i < 3; i++) {
      const x = Math.abs(q[i]) - c[i];
      if (x > 0) {
        q[i] -= Math.sign(q[i]) * x;
        for (let j = 0; j < 3; j++)
          if (j !== i && Math.abs(q[j]) >= c[j] - 1e-9) {
            q[j] -= Math.sign(q[j]) * x;
            break;
          }
      }
    }
    return q;
  }
  function softOn(F, u, v, lift) {
    const a = at(box(F, u, v), lift),
      e = 0.012,
      g = (du, dv) => at(over(box(F, u + du, v + dv))).p;
    return { p: a.p, n: norm(cross(sub(g(e, 0), g(-e, 0)), sub(g(0, e), g(0, -e))), a.n) };
  }
  return { c, r, at, on, box, h };
}

const SIDE = [
  { id: '+x', a: 0, s: 1, u: 1, us: 1, v: 2, vs: 1, k: 2 },
  { id: '-x', a: 0, s: -1, u: 1, us: -1, v: 2, vs: 1, k: 2 },
  { id: '+y', a: 1, s: 1, u: 0, us: -1, v: 2, vs: 1, k: 1 },
  { id: '-y', a: 1, s: -1, u: 0, us: 1, v: 2, vs: 1, k: 1 },
  { id: '+z', a: 2, s: 1, u: 0, us: 1, v: 1, vs: 1, k: 0 },
  { id: '-z', a: 2, s: -1, u: 0, us: -1, v: 1, vs: 1, k: 3 },
];
/*                                                                                                                 */
function capEnds(M, name, base, nu, nv) {
  const g = M.g(name),
    at = (i) => [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]];
  let fwd = true;
  for (let i = 0; i < g.I.length; i += 3)
    if (g.I[i] === base) {
      fwd = g.I[i + 1] === base + 1;
      break;
    }
  for (const e of [0, 1]) {
    const row = base + (e ? nv * (nu + 1) : 0),
      nxt = row + (e ? -(nu + 1) : nu + 1);
    let c = [0, 0, 0],
      c2 = [0, 0, 0];
    for (let i = 0; i < nu; i++) {
      c = add(c, mul(at(row + i), 1 / nu));
      c2 = add(c2, mul(at(nxt + i), 1 / nu));
    }
    const n = norm(sub(c, c2)),
      b0 = g.K.length;
    for (let i = 0; i < nu; i++) {
      const k = g.K[row + i];
      M.v(
        g,
        at(row + i),
        n,
        g.U[(row + i) * 2],
        g.U[(row + i) * 2 + 1],
        k && k.sx != null ? { ...k, cap: e ? 1 : -1 } : k,
        g.A[row + i],
      );
    }
    for (let i = 1; i < nu - 1; i++) {
      if (fwd !== !!e) g.I.push(b0, b0 + i + 1, b0 + i);
      else g.I.push(b0, b0 + i, b0 + i + 1);
    }
  }
}
/*                                                                                                                 */
function kit(M, S, pre, o = {}) {
  const c = S.c,
    off = o.off || [0, 0, 0];
  const K = (p, w = 0, x = {}) => ({ p, w, ...x });
  const put = (p, n, u, v, w, ao = 1, x) => [add(p, off), n, u, v, K(p, w, x), ao];
  const wear = o.wear || (() => 0);
  function shell(res, look) {
    const samp = (H, n) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const u = (i / n) * 2 - 1;
        return H * (0.8 * u + 0.2 * Math.sin((u * Math.PI) / 2));
      });
    const G = c.map((H) => samp(H, Math.max(4, Math.round((2 * H) / res))));
    SIDE.forEach((F, i) => {
      const name = pre + F.id;
      M.look(name, look(F, i));
      const su = G[F.u],
        sv = G[F.v];
      M.grid(name, su.length - 1, sv.length - 1, (a, b) => {
        const u = su[a],
          v = sv[b],
          { p, n } = S.on(F, u, v),
          d = Math.min(c[F.u] - Math.abs(u), c[F.v] - Math.abs(v));
        return put(p, n, u, v, wear(p, n, F), (o.ao ?? 0.8) + (1 - (o.ao ?? 0.8)) * smooth(0, 0.05, d), { shell: 1 });
      });
    });
  }
  /*                                                                              */
  function loop(ax, at, n = 64, from = 0, to = 1) {
    const [i, j] = [0, 1, 2].filter((k) => k !== ax),
      A = c[i],
      B = c[j],
      per = 4 * (A + B),
      out = [];
    for (let m = 0; m <= n; m++) {
      let s = ((((from + ((to - from) * m) / n) % 1) + 1) % 1) * per;
      const q = [0, 0, 0];
      q[ax] = at;
      const seg = [
        [A, (t) => [t, -B]],
        [2 * B, (t) => [A, -B + t]],
        [2 * A, (t) => [A - t, B]],
        [2 * B, (t) => [-A, B - t]],
        [A, (t) => [-A + t, -B]],
      ];
      for (const [L, f] of seg) {
        if (s <= L + 1e-9) {
          const [a, b] = f(Math.min(s, L));
          q[i] = a;
          q[j] = b;
          break;
        }
        s -= L;
      }
      out.push(q);
    }
    return out;
  }
  /*                                              */
  function ribbon(name, qs, w, lift = 0.006, o2 = {}) {
    const C = qs.map((q) => S.at(q, lift));
    let s = o2.s0 || 0;
    const L = [s];
    for (let i = 1; i < C.length; i++) L.push((s += dist(C[i].p, C[i - 1].p)));
    const open = [
        [-1, -1.5],
        [-0.9, 0],
        [0, 0],
        [0.9, 0],
        [1, -1.5],
      ],
      th = o2.th ?? 0.004;
    const prof = o.closed ? [...open, [0.9, -2.2], [0, -2.2], [-0.9, -2.2], [-1, -1.5]] : open;
    const base = M.grid(name, prof.length - 1, C.length - 1, (i, j) => {
      const t = norm(sub(C[Math.min(C.length - 1, j + 1)].p, C[Math.max(0, j - 1)].p)),
        n = C[j].n,
        a = norm(cross(t, n));
      const [x, y] = prof[i];
      const q2 = mad(qs[j], a, (x * w) / 2).map((v, k) => clamp(v, -c[k], c[k]));
      const e = S.at(q2, lift),
        p = mad(e.p, e.n, y * th),
        nn = i > 4 ? (i === 8 ? norm(mad(e.n, a, -0.8)) : mul(e.n, -1)) : norm(mad(e.n, a, y < 0 ? x * 0.8 : 0));
      const wr = o2.wear ? o2.wear(p, j / (C.length - 1)) : wear(p, n);
      return o2.zip ? put(p, nn, L[j], x, wr, 1, { n: e.n }) : put(p, nn, (x * w) / 2, L[j], wr, 1, { n: e.n });
    });
    if (o.closed && !o2.loop) capEnds(M, name, base, prof.length - 1, C.length - 1);
    return C;
  }
  /*                                */
  function patch(name, F, cu, cv, w, h, lift = 0.004, n = 6, rot = 0, x) {
    const cs = Math.cos(rot),
      sn = Math.sin(rot);
    M.grid(name, n, n, (i, j) => {
      const a = (i / n - 0.5) * w,
        b = (j / n - 0.5) * h,
        { p, n: nn } = S.on(F, cu + a * cs - b * sn, cv + a * sn + b * cs, lift);
      return put(p, nn, i / n, j / n, wear(p, nn), 1, x);
    });
  }
  /*                                           */
  function fitting(name, q, size, along, lift = 0.008, group) {
    const { p, n } = S.at(q, lift),
      x = norm(perp(along, n), anyPerp(n)),
      y = cross(n, x),
      ctr = mad(p, n, size[2]);
    M.box(name, add(ctr, off), size, x, y, n, K(p, 0, { rigid: 1, group }));
    return { p: ctr, x, y, n };
  }
  /*                             */
  function band(name, pts, across, w, th = 0.004, key) {
    const prof = [
      [-1, 0],
      [-0.7, 1],
      [0.7, 1],
      [1, 0],
      [0.7, -1],
      [-0.7, -1],
      [-1, 0],
    ];
    let s = 0;
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push((s += dist(pts[i], pts[i - 1])));
    M.grid(name, prof.length - 1, pts.length - 1, (i, j) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, j + 1)], pts[Math.max(0, j - 1)])),
        a = norm(perp(across, t), anyPerp(t)),
        n = cross(t, a);
      const [x, y] = prof[i],
        p = mad(mad(pts[j], a, (x * w) / 2), n, y * th),
        u = j / (pts.length - 1);
      return put(
        p,
        norm(add(mul(a, x * (y ? 0.3 : 1)), mul(n, y))),
        (x * w) / 2,
        L[j],
        key?.wear ? key.wear(u) : 0.2,
        1,
        key ? key(u, j, (x * w) / 2, y * th) : {},
      );
    });
  }
  return { shell, loop, ribbon, patch, fitting, band, put };
}
function finishMesh(M, name) {
  const b = M.build(name);
  b.model.mesh.edges = Float32Array.from(b.keys, (k) => clamp(k?.w ?? 0));
  return b;
}

const GAP = LP.RECESS.size[0] / 2,
  WALL = LP.RECESS.wall,
  H = LP.H;
const TUBE = 0.03,
  TX = GAP + TUBE;
/*                                                                                                                                     */
function wall(z, m = 0.004) {
  const R = TUBE + m;
  if (z <= WALL) return TX - R;
  const u = z - WALL,
    ua = R * 0.7;
  if (u <= ua) return TX - Math.sqrt(R * R - u * u);
  const w = u - ua;
  return TX - R * 0.714 + 0.98 * w + 14 * w * w;
}
/*                                                                                                */
function allow(z) {
  const u = z - (WALL - 0.03),
    g = GAP + 0.012;
  if (u <= 0) return g;
  return g + 1.6 * u + 20 * u * u;
}
/*                                                                                                         */
const CARD = { x: 0.07, y: 0.125, w: 0.11, h: 0.066 };
const __inputs = (plan, arms, dur) => {
  const nf = Math.round(dur * HZ) + 1,
    L = [];
  for (let f = 0; f < nf; f++) {
    const t = f / HZ,
      F = plan.at(t);
    L.push({
      F,
      p0: plan.at(t - 0.05).p,
      p1: plan.at(t + 0.05).p,
      dm: [plan.dent(0, t), plan.dent(1, t)],
      sink: plan.sink(t),
      arms: arms(t, F),
      grip: [plan.grip(0, t), plan.grip(1, t)],
    });
  }
  return { dur, T: { ...plan.T }, D: plan.D, L };
};
export function l1run(I) {
  return solve(null, null, I.dur, I);
}
function solve(plan, arms, dur, __q) {
  const nx = 21,
    ny = 13,
    nz = 9,
    G = nx * ny,
    N = G * nz,
    [hx, hy, hz] = H,
    D = 2 * hz;
  const R = new Float32Array(N * 3);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = ((k * ny + j) * nx + i) * 3;
        R[q] = ((i / (nx - 1)) * 2 - 1) * hx;
        R[q + 1] = ((j / (ny - 1)) * 2 - 1) * hy;
        R[q + 2] = ((k / (nz - 1)) * 2 - 1) * hz;
      }
  const id = (i, j, k) => (k * ny + j) * nx + i,
    I = [];
  const quad = (a, b, c, d, f) => (f ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d));
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++) {
      quad(id(i, j, nz - 1), id(i + 1, j, nz - 1), id(i + 1, j + 1, nz - 1), id(i, j + 1, nz - 1), 0);
      quad(id(i, j, 0), id(i + 1, j, 0), id(i + 1, j + 1, 0), id(i, j + 1, 0), 1);
    }
  for (let j = 0; j < ny - 1; j++)
    for (let k = 0; k < nz - 1; k++) {
      quad(id(nx - 1, j, k), id(nx - 1, j + 1, k), id(nx - 1, j + 1, k + 1), id(nx - 1, j, k + 1), 0);
      quad(id(0, j, k), id(0, j + 1, k), id(0, j + 1, k + 1), id(0, j, k + 1), 1);
    }
  for (let i = 0; i < nx - 1; i++)
    for (let k = 0; k < nz - 1; k++) {
      quad(id(i, ny - 1, k), id(i, ny - 1, k + 1), id(i + 1, ny - 1, k + 1), id(i + 1, ny - 1, k), 0);
      quad(id(i, 0, k), id(i, 0, k + 1), id(i + 1, 0, k + 1), id(i + 1, 0, k), 1);
    }
  const PX = [],
    PI = [],
    PB = [];
  {
    const n = 8,
      hh = [hx - 0.005, hy + 0.015, hz],
      rr = 0.12,
      key = new Map();
    const vid = (i, j, k) => {
      const s = i + ',' + j + ',' + k;
      if (key.has(s)) return key.get(s);
      const q = [i, j, k].map((v, a) => ((v / n) * 2 - 1) * hh[a]),
        c = q.map((v, a) => clamp(v, -(hh[a] - rr), hh[a] - rr)),
        d = norm(sub(q, c)),
        p = mad(c, d, rr);
      const g = p.map((v, a) => clamp((v / H[a] + 1) / 2) * ([nx, ny, nz][a] - 1)),
        cc = g.map((v, a) => Math.min([nx, ny, nz][a] - 2, v | 0)),
        w = g.map((v, a) => v - cc[a]);
      for (let m = 0; m < 8; m++) {
        const a = m & 1,
          b = (m >> 1) & 1,
          e = m >> 2;
        PB.push(
          id(cc[0] + a, cc[1] + b, cc[2] + e) * 3,
          (a ? w[0] : 1 - w[0]) * (b ? w[1] : 1 - w[1]) * (e ? w[2] : 1 - w[2]),
        );
      }
      key.set(s, PX.length / 3);
      PX.push(...p);
      return PX.length / 3 - 1;
    };
    for (let a = 0; a < 3; a++)
      for (const s of [0, n])
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            const at = (u, v) => {
              const c = [0, 0, 0];
              c[a] = s;
              c[(a + 1) % 3] = u;
              c[(a + 2) % 3] = v;
              return vid(...c);
            };
            const A0 = at(i, j),
              B0 = at(i + 1, j),
              C0 = at(i + 1, j + 1),
              D0 = at(i, j + 1);
            if (s) PI.push(A0, B0, C0, A0, C0, D0);
            else PI.push(A0, C0, B0, A0, D0, C0);
          }
  }
  const PV = new Float32Array(PX.length),
    V0 = volume(PX, PI);
  const skinVol = (X, clip) => {
    for (let v = 0, q = 0; v < PX.length; v += 3) {
      let x = PX[v],
        y = PX[v + 1],
        z = PX[v + 2];
      for (let m = 0; m < 8; m++, q += 2) {
        const b = PB[q],
          w = PB[q + 1];
        x += (X[b] - R[b]) * w;
        y += (X[b + 1] - R[b + 1]) * w;
        z += (X[b + 2] - R[b + 2]) * w;
      }
      if (clip) x = Math.sign(x) * Math.min(Math.abs(x), wall(z + clip));
      PV[v] = x;
      PV[v + 1] = y;
      PV[v + 2] = z;
    }
    return volume(PV, PI);
  };
  const nf = Math.round(dur * HZ) + 1,
    dt = 1 / HZ,
    T = __q ? __q.T : plan.T,
    pD = __q ? __q.D : plan.D;
  const out = new Float32Array(nf * N * 3),
    X = new Float32Array(N * 3);
  const A = new Float32Array(G),
    S = new Float32Array(G),
    M = new Float32Array(G),
    tmp = new Float32Array(G),
    B = new Float32Array(G);
  const blur = (F, it) => {
    for (let t = 0; t < it; t++) {
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          tmp[k] =
            (F[k] * 2 + F[i ? k - 1 : k] + F[i < nx - 1 ? k + 1 : k] + F[j ? k - nx : k] + F[j < ny - 1 ? k + nx : k]) /
            6;
        }
      F.set(tmp);
    }
  };
  let rec = {
    nf,
    hz: HZ,
    n: [nx, ny, nz],
    D: out,
    depth: new Float32Array(nf),
    squeeze: new Float32Array(nf),
    vol: new Float32Array(nf),
    width: new Float32Array(nf),
    give: new Float32Array(nf),
    press: new Float32Array(nf),
    F: [],
    held: new Float32Array(nf * 2),
    grip: new Float32Array(nf * 6),
  };
  const __run = () => {
    let lag = [0, 0, 0],
      lv = [0, 0, 0];
    const seatF = { ...LP.SEAT, p: LP.RECESS.center };
    for (let f = 0; f < nf; f++) {
      const t = f / HZ,
        Q = __q?.[f],
        F = Q ? Q.F : plan.at(t);
      rec.F.push(F);
      const p0 = Q ? Q.p0 : plan.at(t - 0.05).p,
        p1 = Q ? Q.p1 : plan.at(t + 0.05).p,
        acc = dirL(F, mul(add(sub(p0, F.p), sub(p1, F.p)), 400));
      const held = [0, 1].map((s) => 1 - smooth(T.free[s] + 0.05, T.free[s] + 0.9, t));
      rec.held[f * 2] = held[0];
      rec.held[f * 2 + 1] = held[1];
      const gripOn = Math.max(...held);
      for (let s = 0; s < 4; s++) {
        const h = dt / 4;
        for (let a = 0; a < 3; a++) {
          lv[a] += (-acc[a] * 1.5 * gripOn - 40 * lag[a] - 12 * lv[a]) * h;
          lag[a] += lv[a] * h;
        }
      }
      const ll = len(lag),
        lg = ll > 1e-6 ? mul(lag, (0.03 * Math.tanh(ll / 0.03)) / ll) : lag;
      const dm = Q ? Q.dm : [plan.dent(0, t), plan.dent(1, t)],
        d = (dm[0] + dm[1]) / 2,
        sink = Q ? Q.sink : plan.sink(t);
      const arm = (Q ? Q.arms : arms(t, F)).map(([h, e, w], m) => [LP.GRIPS[m].point, e, w]);
      const grow = smooth(0.1, 1.0, Math.max(dm[0], dm[1]) / pD);
      for (let k = 0; k < G; k++) {
        const x = R[k * 3],
          y = R[k * 3 + 1];
        let a = 0,
          s = 0,
          sum = 0;
        if (d > 1e-4) {
          for (let m = 0; m < 2; m++) {
            const [hnd, elb] = arm[m],
              dd = dm[m];
            let ex = elb[0] - hnd[0],
              ey = elb[1] - hnd[1];
            const L = Math.hypot(ex, ey) || 1;
            const u = clamp(((x - hnd[0]) * ex + (y - hnd[1]) * ey) / (L * L), 0, 0.8);
            const r = Math.hypot(x - hnd[0] - ex * u, y - hnd[1] - ey * u);
            s = Math.max(s, dd * 0.7 * (1 - 0.6 * smooth(0.15, 0.7, u)) * (1 - smooth(0.05, 0.16, r)));
            const dx = x - hnd[0],
              dy = y - hnd[1],
              inward = dx * -Math.sign(hnd[0]) > 0;
            a = Math.max(a, dd * (1 - smooth(0.05, 0.13, Math.hypot(dx * 0.9, dy))));
            const reach = lerp(0.18, 0.26, grow),
              rr = Math.hypot(dx / (inward ? 1.35 : 1.1), dy / (dy > 0 ? 1.45 : 1.1));
            const w = 1 - smooth(0.06, reach, rr);
            s = Math.max(s, dd * w);
            sum += dd * w;
          }
          s = Math.max(s, Math.min(d * 0.97, sum * 0.8), d * 0.1);
        }
        A[k] = a;
        S[k] = Math.max(a, s);
      }
      blur(S, 3);
      let deep = 0;
      for (let k = 0; k < G; k++) {
        M[k] = Math.max(S[k], A[k]);
        deep = Math.max(deep, M[k]);
      }
      for (let k = 0; k < G; k++) {
        const x = R[k * 3] / hx,
          y = R[k * 3 + 1] / hy;
        const rel = deep > 1e-4 ? M[k] / deep : 1;
        const side = lerp(0.15, 1, smooth(-0.7, 0.3, y));
        B[k] =
          side *
          (1 - smooth(0.2, 0.65, rel)) *
          (1 - 0.6 * smooth(0.55, 1, Math.abs(x))) *
          (0.55 + 0.45 * (1 - Math.abs(y) ** 4)) *
          (0.7 + 0.6 * noise3(x * 2 + 5, y * 2, 1));
      }
      blur(B, 3);
      const inSlot = smooth(T.land - 0.7, T.land + 0.2, t);
      const lift = toL(seatF, F.p)[2] - hz;
      const strain = deep / D,
        load = deep / pD;
      let give = 0;
      const pull = gripOn * (1 - smooth(T.land - 0.7, T.land + 0.4, t));
      const bear = inSlot * (1 - smooth(0.0, 0.8, sink));
      const tuck = sink,
        pinch = 1 - (GAP + 0.004) / hx;
      const gather = smooth(T.land - 0.6, T.hit + 0.1, t);
      const near = smooth(T.land - 0.9, T.land - 0.2, t);
      const hang = pull * 0.8,
        drift = 1 - smooth(T.land - 0.7, T.land + 0.3, t);
      const full = sink,
        spill = smooth(0.3, 1, sink);
      const sleeves = arm
        .map(
          ([, e, w], m) =>
            w && {
              w,
              e,
              ex: e[0] - w[0],
              ey: e[1] - w[1],
              L2: Math.max(1e-4, (e[0] - w[0]) ** 2 + (e[1] - w[1]) ** 2),
              on: 1 - smooth(T.free[m], T.free[m] + 0.4, t),
            },
        )
        .filter(Boolean);
      const ceil = (x, y) => {
        let c = 9;
        for (const { w, e, ex, ey, L2, on } of sleeves) {
          const u = clamp(((x - w[0]) * ex + (y - w[1]) * ey) / L2, 0, 1.15),
            uc = Math.min(1, u);
          const r = Math.hypot(x - w[0] - ex * u, y - w[1] - ey * u),
            rad = lerp(0.09, 0.115, uc) * lerp(lerp(1, 0.65, on), 1, smooth(0, 0.25, u));
          const z =
            lerp(w[2], e[2], uc) -
            rad +
            (r < rad ? rad - Math.sqrt(rad * rad - r * r) * 0.8 : rad * 0.8 + (r - rad) * 0.9);
          c = Math.min(c, z);
        }
        return c;
      };
      const shape = (g) => {
        give = 0;
        for (let l = 0; l < nz; l++) {
          const a = l / (nz - 1),
            share = a * 0.5 + 0.5 * a * a;
          const bar = 0.5 + 0.5 * Math.sin(Math.PI * clamp(0.1 + a * 0.85));
          for (let k = 0; k < G; k++) {
            const q = (l * G + k) * 3,
              x = R[q],
              y = R[q + 1],
              z = R[q + 2],
              xn = x / hx,
              yn = y / hy;
            const rel = deep > 1e-4 ? M[k] / deep : 0;
            let Z = z - (M[k] * 1.05 - B[k] * Math.min(0.05, 0.03 + 0.01 * g) * Math.min(1, load * 1.1)) * share;
            let Xn = x,
              Yn = y;
            for (let m = 0; m < 2; m++) {
              const gp = LP.GRIPS[m].point;
              Z += 0.012 * held[m] * pull * bell(Math.hypot((x - gp[0]) * 0.8, y - gp[1]), 0.12) * a * a;
            }
            if (drift > 0) {
              const ends = smooth(0.35, 1, Math.abs(xn));
              Z -= hang * 0.03 * ends * (0.4 + 0.6 * a) + hang * 0.03 * (1 - xn * xn) * (1 - a) * (1 - yn * yn);
              Xn -= x * hang * 0.015 * a;
              Yn += y * hang * 0.04 * (1 - a);
            }
            const free = (1 - a * 0.7) * (0.6 + 0.4 * Math.abs(xn)) * drift;
            Xn += lg[0] * free;
            Yn += lg[1] * free;
            Z += lg[2] * free;
            if (near > 0) {
              const ax = Math.min(1, Math.abs(xn));
              const mid = 1 - smooth(GAP * 0.4, GAP * 1.05, Math.abs(x));
              Z -= bear * 0.05 * mid * (1 - a * 0.8) * (1 - 0.5 * yn * yn);
              Z += bear * 0.02 * smooth(GAP * 0.8, hx, Math.abs(x)) * (1 - a * 0.6);
              const hgt = Z + hz + lift;
              const wedge = 1 - pinch * gather * (1 - smooth(0.0, 0.25, a)) * 0.5;
              const ratio = lerp(1, Math.min(1, allow(hgt) / hx), near * smooth(0, 0.15, sink));
              const drawn = 1 - tuck * pinch * lerp(1, 0.8, smooth(0.45, 0.75, a));
              const comp = 1 - Math.min(wedge, ratio, drawn);
              let Xs = Xn - Math.sign(x) * hx * comp * ax * (0.9 + 0.1 * ax * ax);
              const out = g * 0.14 * bar;
              Yn +=
                y *
                out *
                (y > 0
                  ? 1.25 * (0.9 + 0.3 * bell(xn + 0.3, 0.55) + 0.2 * bell(xn - 0.55, 0.35) - 0.25 * xn * xn)
                  : 0.8 * (1 - 0.25 * xn * xn));
              const dome = Math.max(0, 1 - ax ** 2.2) * (1 - 0.6 * yn * yn);
              Z +=
                Math.min(0.13, g * 0.045) *
                a *
                (0.35 + 0.65 * dome) *
                (1 - 0.85 * rel * Math.min(1, load * 1.3)) *
                lerp(0.6, 1, smooth(-0.8, 0.4, yn));
              if (full > 0) {
                const lobe =
                  x > 0
                    ? 0.75 + 0.45 * bell(yn - 0.3, 0.55)
                    : 0.7 + 0.45 * bell(yn - 0.45, 0.55) + 0.15 * bell(yn + 0.3, 0.35);
                const sh = smooth(0.45, 1.05, ax) ** 1.5;
                Z -= full * 0.045 * sh * smooth(0.5, 1, a);
                Xs -= Math.sign(x) * full * 0.07 * ax ** 2 * smooth(0.7, 1, a) ** 1.2;
                const h2 = Z + hz + lift,
                  lip = smooth(WALL - 0.01, WALL + 0.06, h2) * (1 - 0.7 * smooth(0.75, 1, a));
                Xs += Math.sign(x) * spill * 0.03 * lobe * lip * ax ** 3 * (1 - 0.4 * yn * yn);
              }
              const sl = tuck * smooth(0.3, 1, a);
              if (sl > 0) {
                Z +=
                  sl *
                  (1 - 0.7 * rel) *
                  (0.02 * bell(Math.hypot(xn - 0.45, (yn - 0.45) * 1.2), 0.45) +
                    0.015 * bell(Math.hypot(xn + 0.5, (yn + 0.1) * 1.2), 0.4) -
                    0.015 * bell(Math.hypot(xn + 0.4, (yn - 0.9) * 1.3), 0.4) +
                    0.008 * Math.sin(xn * 5 + yn * 3 + 1));
                Yn += tuck * smooth(0.2, 0.8, a) * smooth(0.3, 1, yn) * 0.015 * Math.sin(xn * 4.2 + 0.8);
              }
              Xn = Xs;
            }
            X[q] = Xn;
            X[q + 1] = Yn;
            X[q + 2] = Z;
          }
        }
        if (sleeves.length)
          for (let k = 0; k < G; k++) {
            const q = ((nz - 1) * G + k) * 3,
              q2 = ((nz - 3) * G + k) * 3;
            const c = Math.min(ceil(X[q], X[q + 1]), ceil(X[q2], X[q2 + 1]) + (X[q + 2] - X[q2 + 2]) * 0.6);
            const drop = Math.min(0.16, X[q + 2] - smin(X[q + 2], c, 0.03));
            if (drop <= 1e-4) continue;
            give = Math.max(give, drop);
            for (let l = 1; l < nz; l++) {
              const a = l / (nz - 1);
              X[(l * G + k) * 3 + 2] -= drop * (a * 0.4 + 0.6 * a * a);
            }
          }
      };
      shape(0);
      const clip = sink > 0 ? lift + hz : 0;
      if (inSlot > 0 && (deep > 1e-4 || sink > 0)) {
        const want = V0 * (1 - 0.045 * sink - 0.015 * clamp(load)),
          v0 = skinVol(X, clip);
        shape(1.5);
        const v1 = skinVol(X, clip);
        let g = clamp((1.5 * (want - v0)) / Math.max(1e-6, v1 - v0), 0, 6);
        shape(g);
        const v2 = skinVol(X, clip);
        if (Math.abs(want - v2) > 0.003 * V0 && g > 0.05) {
          g = clamp((g * (want - v0)) / Math.max(1e-6, v2 - v0), 0, 6);
          shape(g);
        }
      }
      for (let i = 0; i < N * 3; i++) out[f * N * 3 + i] = X[i] - R[i];
      rec.give[f] = give;
      rec.depth[f] = deep;
      rec.squeeze[f] = tuck * pinch * 0.8;
      rec.vol[f] = skinVol(X, clip) / V0;
      rec.press[f] = clamp(strain / 0.3 + 0.35 * sink, 0, 1);
      for (let m = 0; m < 2; m++) rec.grip.set(Q ? Q.grip[m] : plan.grip(m, t), f * 6 + m * 3);
    }
    return rec;
  };
  if (__q) {
    __q = __q.L;
    return __run();
  }
  const __I = __G.active() ? __inputs(plan, arms, dur) : null;
  if (__I) {
    rec = __G.take(
      'stow',
      __print(__I),
      () => __I,
      () => {
        __q = __I.L;
        return __run();
      },
    );
    for (let f = 0; f < nf; f++) rec.F[f] = __I.L[f].F;
  } else rec = __run();
  const out2 = rec.D;
  rec.sample = (f, p, o = [0, 0, 0]) => {
    const g = [0, 1, 2].map((a) => clamp((p[a] / H[a] + 1) / 2) * (rec.n[a] - 1)),
      c = g.map((v, a) => Math.min(rec.n[a] - 2, v | 0)),
      w = g.map((v, a) => v - c[a]);
    const b = f * N * 3 + id(...c) * 3;
    o[0] = o[1] = o[2] = 0;
    for (let m = 0; m < 8; m++) {
      const i = m & 1,
        j = (m >> 1) & 1,
        k = m >> 2,
        ww = (i ? w[0] : 1 - w[0]) * (j ? w[1] : 1 - w[1]) * (k ? w[2] : 1 - w[2]),
        q = b + (i + j * nx + k * G) * 3;
      o[0] += out2[q] * ww;
      o[1] += out2[q + 1] * ww;
      o[2] += out2[q + 2] * ww;
    }
    return o;
  };
  return rec;
}

/*                                                        */
function crease(u, v, u0, v0, u1, v1, w) {
  const du = u1 - u0,
    dv = v1 - v0,
    t = clamp(((u - u0) * du + (v - v0) * dv) / (du * du + dv * dv));
  return Math.sin(Math.PI * t) * bell(Math.hypot(u - u0 - du * t, v - v0 - dv * t), w);
}
const LOOK = { cloth: [0.77, 0.755, 0.72], web: [0.6, 0.16, 0.05], trim: [0.16, 0.18, 0.21] };
function bagMesh(rec, plan, cfg = {}) {
  const sx = H[0] * 0.62,
    straps = [-sx, sx],
    sw = 0.045;
  const hollows = [[-0.12, 0.14, 0.09, 0.06, -0.016, -0.6]];
  const S = shapeOf(H, {
    round: 0.1,
    pillow: 0.045,
    lump: 0.012,
    seed: 3.7,
    straps,
    strapW: sw,
    gain: [0.8, 1.1, 1],
    soft: 1,
    warp: (p) => {
      const lo = smooth(0.02, -0.2, p[2]),
        e = smooth(0.1, 0.38, Math.abs(p[0]));
      return [
        p[0] - Math.sign(p[0]) * 0.03 * lo * e,
        p[1] * (1 - 0.05 * lo),
        p[2] +
          0.012 * lo * e +
          smooth(0, 0.2, p[2]) *
            (0.01 * Math.sin(p[0] * 6 + 1) -
              0.01 * smooth(0.15, 0.38, Math.abs(p[0])) -
              0.015 * smooth(0.1, 0.35, -p[0]) * smooth(0, 0.25, p[1])),
      ];
    },
    extra: (q, n) => {
      let e = 0;
      if (q[2] > 0) {
        e -= 0.01 * n[2] * bell(q[1] - LP.crossY(q[0]), 0.08);
        let h = 0;
        for (const [x, y, a, b, d, r] of hollows) {
          const dx = q[0] - x,
            dy = q[1] - y,
            c = Math.cos(r),
            s = Math.sin(r);
          h += d * bell(Math.hypot((dx * c + dy * s) / a, (dy * c - dx * s) / b), 1);
        }
        h -= 0.013 * crease(q[0], q[1], -0.24, 0.17, -0.11, 0.0, 0.03);
        h -= 0.01 * crease(q[0], q[1], 0.24, 0.17, 0.17, 0.06, 0.03);
        e += n[2] * h;
      }
      if (q[1] > 0) {
        e -= n[1] * 0.014 * crease(q[0], q[2], -0.22, -0.1, -0.06, 0.04, 0.035);
        e += n[1] * 0.01 * bell(Math.hypot((q[0] - 0.12) / 0.1, (q[2] + 0.04) / 0.08), 1);
      }
      if (q[0] > 0) e -= n[0] * 0.016 * crease(q[1], q[2], -0.14, 0.1, 0.08, -0.08, 0.035);
      return e;
    },
  });
  const c = S.c,
    M = new Mesh(),
    fittings = [];
  const wear = (p, n) => {
    let w = 0;
    if (p[2] > 0)
      for (const g of LP.GRIPS) {
        const gx = g.point[0],
          gy = g.point[1],
          u = clamp((gy - p[1]) / 0.3),
          r = Math.hypot(p[0] - gx * (1 + u), p[1] - gy + u * 0.3);
        w = Math.max(w, 0.85 * bell(r, 0.1));
      }
    const end = smooth(c[0] - 0.1, c[0] - 0.01, Math.abs(p[0])) * (1 - smooth(0.05, 0.16, p[2]));
    w = Math.max(w, 0.7 * end * (0.6 + 0.4 * bell(p[1], 0.2)));
    const corner = [0, 1, 2].map((i) => smooth(c[i] - 0.14, c[i], Math.abs(p[i]))).sort((a, b) => a - b);
    w = Math.max(w, 0.6 * corner[0] + 0.25 * corner[1]);
    if (p[2] < -c[2] + 0.02) w = Math.max(w, 0.4);
    return w;
  };
  const K = kit(M, S, 'stow', { wear, ao: 0.93, closed: !!cfg.touch });
  M.look('web', finish(STRAP, LOOK.web, { rough: 0.72, a: 5, e: [sw / 2, 0.3, 0, 0] }));
  M.look('handle', finish(STRAP, [0.2, 0.2, 0.21], { rough: 0.7, a: 9, e: [0.018, 0, 0, 0] }));
  M.look('grip', finish(STRAP, [0.09, 0.085, 0.08], { rough: 0.6, a: 11, e: [0.022, 0, 0, 0] }));
  M.look('trim', finish(STRAP, LOOK.trim, { rough: 0.8, a: 13, e: [0.03, 0, 0, 0] }));
  M.look('zip', finish(ZIP, [0.5, 0.48, 0.44], { rough: 0.75 }));
  M.look('metal', finish(METAL, [0.6, 0.6, 0.62], { rough: 0.35 }));
  M.look('dark', finish(PLAIN, [0.07, 0.07, 0.075], { rough: 0.5 }));
  M.look('label', finish(LABEL, [0.1, 0.25, 0.55], { a: text('318'), e: [CARD.w, CARD.h, 0, 0] }));
  M.look('label2', finish(LABEL, [0.75, 0.5, 0.05], { v: 1, a: text('15'), e: [0.1, 0.06, 0, 0] }));
  K.shell(0.018, (F, i) =>
    finish(STOW, LOOK.cloth, { rough: 0.78, v: F.k, a: 23 + i * 37, e: [c[F.u], c[F.v], F.k === 3 ? 0.5 : 0.9, 0] }),
  );
  const top = SIDE[4],
    near = SIDE[3],
    gy = LP.GRIP_AT[1];
  K.ribbon('zip', K.loop(2, c[2] - 0.1, 90, 0.12, 0.88), 0.026, 0.006, { zip: 1, th: 0.002 });
  K.ribbon(
    'trim',
    Array.from({ length: 41 }, (_, i) => [lerp(-c[0] + 0.03, c[0] - 0.03, i / 40), -c[1], c[2] - 0.035]),
    0.06,
    0.005,
    { th: 0.003, wear: () => 0.1 },
  );
  for (const s of straps) {
    K.ribbon('web', K.loop(0, s, 110), sw, 0.01, { loop: 1, wear: (p) => 0.15 + 0.5 * wear(p) });
    const by = s < 0 ? 0.11 : 0.1;
    fittings.push({
      ...K.fitting('metal', [s, by, c[2]], [0.03, 0.03, 0.006], [0, 1, 0], 0.006, 'b' + s),
      size: [0.03, 0.03, 0.006],
      kind: 'buckle',
    });
    fittings.push({
      ...K.fitting('dark', [s, by, c[2]], [0.018, 0.022, 0.004], [0, 1, 0], 0.016, 'b' + s),
      size: [0.018, 0.022, 0.004],
      kind: 'lever',
    });
  }
  K.ribbon(
    'web',
    Array.from({ length: 41 }, (_, i) => {
      const x = lerp(-sx, sx, i / 40);
      return [x, LP.crossY(x), c[2]];
    }),
    sw,
    0.006,
    { wear: (p) => 0.3 + 0.6 * wear(p) },
  );
  M.grid('label', 6, 4, (i, j) => {
    const { p, n } = S.on(top, CARD.x - (i / 6 - 0.5) * CARD.w, CARD.y - (j / 4 - 0.5) * CARD.h, 0.006);
    return K.put(p, n, i / 6, j / 4, 0, 1, { card: 1 });
  });
  K.patch('label2', near, 0.0, -0.03, 0.1, 0.06, 0.006);
  {
    const q = K.loop(2, c[2] - 0.1, 90, 0.12, 0.88)[50];
    fittings.push({
      ...K.fitting('metal', q, [0.015, 0.012, 0.006], [1, 0, 0], 0.006),
      size: [0.015, 0.012, 0.006],
      kind: 'pull',
    });
  }
  const HN = 20,
    span = 0.095;
  const roots = LP.GRIPS.map((g) =>
    [-1, 1].map((s) => {
      const x = clamp(g.point[0] + s * span * g.axis[0], -sx, sx);
      return S.at([x, lerp(g.point[1] + ((x - g.point[0]) * g.axis[1]) / g.axis[0], LP.crossY(x), 0.5), c[2]], 0.008).p;
    }),
  );
  const across = LP.GRIPS.map((g) => [-g.axis[1], g.axis[0], 0]);
  const handlePts = (m, a, b, g, held, t) => {
    const mid = mix(a, b, 0.5),
      flat = smooth(plan.T.free[m], plan.T.free[m] + 0.8, t);
    const fold = plan.fold(t),
      rest = add(mad(mid, across[m], 0.03 + 0.01 * flat), [0, 0, 0.014 + 0.002 * Math.sin(t * 1.5 + m)]);
    const G = mix(rest, g, held),
      pts = [],
      up = held * (1 - fold);
    for (let i = 0; i <= HN; i++) {
      const u = i / HN,
        s = Math.abs(u * 2 - 1),
        base = mix(a, b, u),
        k = 1 - smooth(0.5, 1, s);
      const arch = Math.sin(Math.PI * u),
        o = sub(G, mid),
        w = lerp(arch, k * 0.9 + arch * 0.1, 0.4 + 0.6 * up);
      pts.push(
        add(
          add(base, [o[0] * w, o[1] * w + 0.02 * fold * held * arch * (1 - k), o[2] * lerp(w, k, fold * held)]),
          [0, 0, 0],
        ),
      );
    }
    return pts;
  };
  if (cfg.touch)
    LP.GRIPS.forEach((g, m) => {
      const old = handlePts(m, roots[m][0], roots[m][1], g.point, 1, 0),
        n = HANDLE.n;
      const pts = Array.from({ length: n + 1 }, (_, j) => {
        const x = restU(j) * HN,
          i = Math.min(HN - 1, x | 0);
        return mix(old[i], old[i + 1], x - i);
      });
      const g0 = HANDLE.leg + HANDLE.grip[0],
        g1 = HANDLE.leg + HANDLE.grip[1];
      const tube = (name, j0, j1, w, th, grip, wearOf) => {
        const base = M.grid(name, SECTION.length - 1, j1 - j0, (i, jj) => {
          const j = j0 + jj,
            t = norm(sub(pts[Math.min(n, j + 1)], pts[Math.max(0, j - 1)])),
            a = norm(perp(across[m], t), anyPerp(t)),
            nn = cross(t, a),
            [x, y] = SECTION[i];
          return K.put(
            mad(mad(pts[j], a, x * w), nn, y * th),
            norm(add(mul(a, x * (y ? 0.3 : 1)), mul(nn, y))),
            x * w,
            restU(j) * 0.26,
            wearOf(restU(j)),
            1,
            { h: m, j, sx: x, sy: y, grip },
          );
        });
        capEnds(M, name, base, SECTION.length - 1, j1 - j0);
      };
      tube('handle', 0, n, 0.018, 0.004, false, (u) => 0.3 + 0.7 * bell(u - 0.5, 0.3));
      tube('grip', g0, g1, 0.022, 0.008, true, () => 1);
    });
  else
    LP.GRIPS.forEach((g, m) => {
      const pts = handlePts(m, roots[m][0], roots[m][1], g.point, 1, 0);
      const key = (u, j, x, y) => ({ h: m, j, x, y });
      key.wear = (u) => 0.3 + 0.7 * bell(u - 0.5, 0.3);
      K.band('handle', pts, across[m], 0.036, 0.004, key);
      const key2 = (u, j, x, y) => ({ h: m, j: j + 5, x, y });
      key2.wear = () => 1;
      K.band('grip', pts.slice(5, 16), across[m], 0.044, 0.008, key2);
    });
  const built = finishMesh(M, 'soft-stow');
  const geo = {
    c,
    r: S.r,
    straps,
    sw,
    gy,
    crossY: LP.crossY,
    grips: LP.GRIPS.map((g) => g.point),
    zipZ: c[2] - 0.1,
    labels: [
      { face: 4, u: CARD.x, v: CARD.y, w: CARD.w, h: CARD.h },
      { face: 3, u: 0, v: -0.03, w: 0.1, h: 0.06 },
    ],
  };
  return { ...built, roots, across, handlePts, S, geo, fittings, sx, span };
}
/*                                     */
function poseBag(B, rec, plan) {
  const { model, keys, count } = B,
    R = model.mesh.positions,
    RN = model.mesh.normals,
    I = model.mesh.indices;
  const [nx, ny, nz] = rec.n,
    G = nx * ny,
    N3 = G * nz * 3,
    off = [0, 1, nx, nx + 1, G, G + 1, G + nx, G + nx + 1].map((v) => v * 3);
  const bi = new Int32Array(count),
    bw = new Float32Array(count * 8),
    fold = new Float32Array(count * 3),
    fold2 = new Float32Array(count * 3);
  const weld = new Int32Array(count),
    seen = new Map(),
    kind = new Uint8Array(count),
    stiff = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const k = keys[v];
    if (k.h != null) {
      kind[v] = 2;
      continue;
    }
    if (k.rigid) kind[v] = 1;
    const g = [0, 1, 2].map((a) => clamp((k.p[a] / H[a] + 1) / 2) * (rec.n[a] - 1)),
      c = g.map((x, a) => Math.min(rec.n[a] - 2, x | 0)),
      w = g.map((x, a) => x - c[a]);
    bi[v] = ((c[2] * ny + c[1]) * nx + c[0]) * 3;
    for (let m = 0; m < 8; m++)
      bw[v * 8 + m] = (m & 1 ? w[0] : 1 - w[0]) * (m & 2 ? w[1] : 1 - w[1]) * (m & 4 ? w[2] : 1 - w[2]);
    const [x, y, z] = k.p,
      n = B.S.at(k.p.map((q, a) => clamp(q, -B.S.c[a], B.S.c[a]))).n;
    const n1 = noise3(x * 5 + 2, y * 5, z * 5),
      n2 = noise3(x * 4, y * 4 + 7, z * 4);
    const side = 1 - Math.abs(n[2]),
      topw = smooth(0.5, 0.9, n[2]);
    const onCard =
      1 -
      smooth(
        0,
        0.06,
        Math.hypot(Math.max(0, Math.abs(x - CARD.x) - CARD.w / 2), Math.max(0, Math.abs(y - CARD.y) - CARD.h / 2)),
      );
    stiff[v] = k.card ? 1 : k.shell && z > 0.1 ? onCard : 0;
    const sx = B.sx,
      up = smooth(-0.12, 0.02, z);
    const held = smooth(0.02, 0.07, Math.abs(Math.abs(x) - sx));
    const lid = topw * smooth(0.02, 0.06, Math.abs(y - LP.crossY(x))) * (1 - onCard);
    const flank = side * up * held;
    const zr = z + 0.012 * Math.sin(x * 7 + y * 5 + 1) + (n1 - 0.5) * 0.03;
    let f1 = (0.006 * bell(zr - 0.0, 0.035) - 0.005 * bell(zr - 0.11, 0.025)) * flank * (0.5 + 0.7 * n2);
    let f3 = 0;
    for (const gp of LP.GRIPS) {
      const dx = x - gp.point[0],
        dy = y - gp.point[1],
        r = Math.hypot(dx, dy),
        an = Math.atan2(dy, dx);
      f3 += Math.sin(an * 7 + n1 * 4 + gp.point[0] * 9) * smooth(0.06, 0.12, r) * (1 - smooth(0.15, 0.3, r));
    }
    f1 += f3 * 0.007 * lid;
    const ph2 = (x / 0.2) * TAU + (n2 - 0.5) * 2.5 + z * 4 + y * 3;
    const f2 =
      Math.sin(ph2) *
      (0.005 * Math.abs(n[1]) * flank + 0.009 * lid * smooth(0.05, 0.25, Math.abs(x)) * held) *
      (0.5 + 0.8 * smooth(0.3, 0.7, n1));
    for (let a = 0; a < 3; a++) {
      fold[v * 3 + a] = n[a] * f1;
      fold2[v * 3 + a] = n[a] * f2;
    }
    const key = `${Math.round(R[v * 3] * 3000)},${Math.round(R[v * 3 + 1] * 3000)},${Math.round(R[v * 3 + 2] * 3000)},${k.shell ? 's' : model.mesh.partIds[v]}`;
    const w0 = seen.get(key);
    if (w0 === undefined) {
      seen.set(key, v);
      weld[v] = v;
    } else weld[v] = w0;
  }
  const tri = [];
  for (let i = 0; i < I.length; i += 3)
    if (kind[I[i]] === 0) tri.push(weld[I[i]] * 3, weld[I[i + 1]] * 3, weld[I[i + 2]] * 3);
  const T = Int32Array.from(tri),
    acc = new Float32Array(count * 3);
  const accum = (P) => {
    acc.fill(0);
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i],
        b = T[i + 1],
        c = T[i + 2],
        ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      acc[a] += x;
      acc[a + 1] += y;
      acc[a + 2] += z;
      acc[b] += x;
      acc[b + 1] += y;
      acc[b + 2] += z;
      acc[c] += x;
      acc[c + 1] += y;
      acc[c + 2] += z;
    }
    for (let i = 0; i < acc.length; i += 3) {
      const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1;
      acc[i] /= l;
      acc[i + 1] /= l;
      acc[i + 2] /= l;
    }
  };
  accum(R);
  const base = Float32Array.from(acc);
  for (let v = 0; v < count; v++)
    if (keys[v].shell) {
      const i = v * 3,
        j = weld[v] * 3;
      if (base[j] * RN[i] + base[j + 1] * RN[i + 1] + base[j + 2] * RN[i + 2] > 0.3) {
        RN[i] = base[j];
        RN[i + 1] = base[j + 1];
        RN[i + 2] = base[j + 2];
      }
    }
  const seatF = { ...LP.SEAT, p: LP.RECESS.center };
  const cardZ = B.S.at([CARD.x, CARD.y, B.S.c[2]]).p[2],
    cw = CARD.w / 2,
    ch = CARD.h / 2;
  const pose = (t, P, N) => {
    const f = clamp(Math.round(t * HZ), 0, rec.nf - 1),
      o = f * N3,
      D = rec.D;
    const s1 = clamp(rec.depth[f] / 0.1, 0, 1),
      s2 = clamp(plan.sink(t), 0, 1) * 0.9;
    const F = rec.F[f],
      guard = smooth(plan.T.land - 0.8, plan.T.land - 0.3, t);
    const o0 = toL(seatF, F.p),
      ex = dirL(seatF, F.x),
      ey = dirL(seatF, F.y),
      ez = dirL(seatF, F.z);
    const smp = (a, b) => rec.sample(f, [CARD.x + a, CARD.y + b, cardZ]);
    const c0 = smp(0, 0),
      cxl = smp(-cw, 0),
      cxr = smp(cw, 0),
      cyb = smp(0, -ch),
      cyf = smp(0, ch);
    const cm = [0, 1, 2].map((a) => (c0[a] * 2 + cxl[a] + cxr[a] + cyb[a] + cyf[a]) / 6);
    for (let v = 0; v < count; v++) {
      if (kind[v] === 2) continue;
      let dx = 0,
        dy = 0,
        dz = 0;
      const b = o + bi[v];
      for (let m = 0; m < 8; m++) {
        const q = b + off[m],
          w = bw[v * 8 + m];
        dx += D[q] * w;
        dy += D[q + 1] * w;
        dz += D[q + 2] * w;
      }
      const i = v * 3;
      let x = R[i] + dx + fold[i] * s1 + fold2[i] * s2,
        y = R[i + 1] + dy + fold[i + 1] * s1 + fold2[i + 1] * s2,
        z = R[i + 2] + dz + fold[i + 2] * s1 + fold2[i + 2] * s2;
      const st = stiff[v];
      if (st > 0) {
        x = lerp(x, R[i] + cm[0], st * 0.7);
        y = lerp(y, R[i + 1] + cm[1], st * 0.7);
      }
      if (guard > 0) {
        let lx = o0[0] + ex[0] * x + ey[0] * y + ez[0] * z;
        const ax = Math.abs(lx);
        if (ax > GAP - 0.04) {
          const lz = o0[2] + ex[2] * x + ey[2] * y + ez[2] * z,
            ly = o0[1] + ex[1] * x + ey[1] * y + ez[1] * z;
          const past = Math.max(0, Math.abs(ly) - 0.25);
          const lim = wall(lz) + past * 1.2 + past * past * 10 + (1 - guard) * 0.3;
          if (ax > lim - 0.025) {
            const d = Math.sign(lx) * smin(ax, lim, 0.025) - lx;
            x += ex[0] * d;
            y += ey[0] * d;
            z += ez[0] * d;
          }
        }
      }
      P[i] = x;
      P[i + 1] = y;
      P[i + 2] = z;
      N[i] = RN[i];
      N[i + 1] = RN[i + 1];
      N[i + 2] = RN[i + 2];
    }
    accum(P);
    for (let v = 0; v < count; v++) {
      if (kind[v]) continue;
      const i = v * 3,
        j = weld[v] * 3;
      const x = RN[i] + acc[j] - base[j],
        y = RN[i + 1] + acc[j + 1] - base[j + 1],
        z = RN[i + 2] + acc[j + 2] - base[j + 2],
        l = Math.hypot(x, y, z) || 1;
      N[i] = x / l;
      N[i + 1] = y / l;
      N[i + 2] = z / l;
    }
    if (B.touch) return rec.press[f] * 400;
    const fr = [0, 1].map((m) => {
      const [a, b] = B.roots[m].map((r) => add(r, rec.sample(f, r)));
      const g = Array.from(rec.grip.subarray(f * 6 + m * 3, f * 6 + m * 3 + 3));
      const mid = (a[2] + b[2]) / 2;
      g[2] = Math.max(g[2], mid + 0.008);
      const pts = B.handlePts(m, a, b, g, rec.held[f * 2 + m], t);
      return pts.map((p, j) => {
        const tt = norm(sub(pts[Math.min(pts.length - 1, j + 1)], pts[Math.max(0, j - 1)])),
          ac = norm(perp(B.across[m], tt));
        return { p, a: ac, n: cross(tt, ac) };
      });
    });
    for (let v = 0; v < count; v++) {
      if (kind[v] !== 2) continue;
      const k = keys[v],
        q = fr[k.h][k.j],
        i = v * 3;
      const nx_ = k.y ? k.x * 15 : Math.sign(k.x),
        ny_ = Math.sign(k.y),
        l = Math.hypot(nx_, ny_) || 1;
      for (let a = 0; a < 3; a++) {
        P[i + a] = q.p[a] + q.a[a] * k.x + q.n[a] * k.y;
        N[i + a] = (q.a[a] * nx_ + q.n[a] * ny_) / l;
      }
    }
    return rec.press[f] * 400;
  };
  if (!B.touch) return baked({ pose, count }, { frames: rec.nf, hz: HZ }, HZ);
  const n = count * 3,
    nf = rec.nf,
    P = new Float32Array(nf * n),
    N = new Float32Array(nf * n),
    S = new Float32Array(nf);
  for (let f = 0; f < nf; f++) S[f] = pose(f / HZ, P.subarray(f * n, f * n + n), N.subarray(f * n, f * n + n)) || 0;
  const guard = (f, Q, moved) => {
    const F = rec.F[f],
      g = smooth(plan.T.land - 0.8, plan.T.land - 0.3, f / HZ);
    if (g <= 0) return;
    const o0 = toL(seatF, F.p),
      ex = dirL(seatF, F.x),
      ey = dirL(seatF, F.y),
      ez = dirL(seatF, F.z);
    for (let v = 0; v < count; v++) {
      if (!moved[v]) continue;
      const i = v * 3,
        x = Q[i],
        y = Q[i + 1],
        z = Q[i + 2];
      const lx = o0[0] + ex[0] * x + ey[0] * y + ez[0] * z,
        ax = Math.abs(lx);
      if (ax <= GAP - 0.04) continue;
      const lz = o0[2] + ex[2] * x + ey[2] * y + ez[2] * z,
        ly = o0[1] + ex[1] * x + ey[1] * y + ez[1] * z,
        past = Math.max(0, Math.abs(ly) - 0.25);
      const lim = wall(lz, 0.008) + past * 1.2 + past * past * 10 + (1 - g) * 0.3;
      if (ax > lim - 0.02) {
        const d = (Math.sign(lx) * smin(ax, lim, 0.02) - lx) * moved[v];
        Q[i] += ex[0] * d;
        Q[i + 1] += ey[0] * d;
        Q[i + 2] += ez[0] * d;
      }
    }
  };
  const out = (t, oP, oN) => {
    const x = clamp(t * HZ, 0, nf - 1),
      f = Math.min(nf - 2, x | 0),
      u = x - f,
      a = f * n,
      b = a + n;
    for (let i = 0; i < n; i++) {
      oP[i] = P[a + i] + (P[b + i] - P[a + i]) * u;
      oN[i] = N[a + i] + (N[b + i] - N[a + i]) * u;
    }
    return S[f] + (S[f + 1] - S[f]) * u;
  };
  out.frames = { ...B, P, N, S, kind, weld, rec, plan, guard };
  return out;
}

/*                                                                               */
function frameMesh() {
  const M = new Mesh(),
    L = LP.RECESS.size[1] / 2 - 0.01,
    r = 0.03,
    X = GAP + r;
  M.look('upright', finish(PLAIN, [0.75, 0.45, 0.03], { rough: 0.42 }));
  M.look('plate', finish(PLAIN, [0.16, 0.17, 0.19], { rough: 0.5 }));
  M.look('rail', finish(PLATE, [0.6, 0.6, 0.62], { rough: 0.4 }));
  M.look('mark', finish(PLAIN, [0.05, 0.05, 0.05], { rough: 0.5 }));
  for (const s of [-1, 1]) {
    const x = s * X,
      c = 0.035,
      pts = [
        [x, -L, 0],
        [x, -L, WALL - c],
      ];
    for (let i = 1; i < 6; i++) {
      const a = ((i / 6) * Math.PI) / 2;
      pts.push([x, -L + c - Math.cos(a) * c, WALL - c + Math.sin(a) * c]);
    }
    pts.push([x, -L + c, WALL], [x, L - c, WALL]);
    for (let i = 1; i < 6; i++) {
      const a = ((i / 6) * Math.PI) / 2;
      pts.push([x, L - c + Math.sin(a) * c, WALL - c + Math.cos(a) * c]);
    }
    pts.push([x, L, WALL - c], [x, L, 0]);
    M.tube('upright', pts, r, 12);
    M.tube(
      'upright',
      [
        [x, 0, 0],
        [x, 0, WALL],
      ],
      r * 0.8,
      10,
    );
    M.box('plate', [x + s * 0.006, 0, WALL * 0.45], [0.008, L - 0.01, WALL * 0.42]);
    M.tube(
      'upright',
      [
        [x + s * 0.01, -L, 0.04],
        [x + s * 0.01, L, WALL - 0.05],
      ],
      0.012,
      8,
    );
    for (const y of [-L, L]) M.box('rail', [x, y, 0.012], [0.04, 0.04, 0.012]);
    for (let i = 0; i < 4; i++) {
      const y = -L + 0.1 + (i * (2 * L - 0.2)) / 3;
      M.tube(
        'mark',
        [
          [x, y - 0.02, WALL],
          [x, y + 0.02, WALL],
        ],
        r + 0.0015,
        12,
      );
    }
  }
  return M.build('soft-stow-frame').model;
}

function shelf() {
  const M = new Mesh(),
    L = GAP + LP.RECESS.side + 0.01,
    W = LP.RECESS.size[1] / 2;
  M.look('deck', finish(PLAIN, [0.32, 0.33, 0.35], { rough: 0.55 }));
  M.look('rail', finish(PLATE, [0.6, 0.6, 0.62], { rough: 0.4 }));
  M.look('slot', finish(PLAIN, [0.08, 0.08, 0.09], { rough: 0.6 }));
  M.box('deck', [0, 0, -0.015], [L, W, 0.015]);
  for (let i = -3; i <= 3; i++) M.box('slot', [i * 0.06, 0, 0.0005], [0.012, W - 0.06, 0.001]);
  for (const s of [-1, 1]) M.box('rail', [0, s * W, -0.01], [L + 0.01, 0.012, 0.025]);
  M.tube(
    'rail',
    [
      [-L, W + 0.01, 0.1],
      [L, W + 0.01, 0.1],
    ],
    0.012,
    10,
  );
  for (const s of [-1, 0, 1])
    M.tube(
      'rail',
      [
        [s * L, W + 0.01, 0],
        [s * L, W + 0.01, 0.1],
      ],
      0.01,
      8,
    );
  const F = { ...LP.SEAT, p: LP.RECESS.center },
    down = dirL(F, [0, -1, 0]);
  for (const [x, y] of [
    [-L + 0.08, W - 0.08],
    [L - 0.08, W - 0.08],
    [L - 0.08, -W + 0.08],
    [-L + 0.08, -W + 0.08],
  ])
    M.tube('rail', [[x, y, -0.03], mad([x, y, -0.03], down, 2.0)], 0.018, 8);
  return M.build('soft-stow-shelf').model;
}
function footPlate() {
  const M = new Mesh();
  M.look('deck', finish(PLAIN, [0.32, 0.33, 0.35], { rough: 0.55 }));
  M.look('rail', finish(PLATE, [0.6, 0.6, 0.62], { rough: 0.4 }));
  M.look('loop', finish(STRAP, [0.1, 0.1, 0.11], { rough: 0.7, e: [0.02, 0, 0, 0] }));
  M.box('deck', [0, 0, -0.015], [0.26, 0.18, 0.015]);
  for (const s of [-1, 1])
    M.tube(
      'loop',
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI;
        return [s * 0.15 + Math.cos(a) * 0.08, 0.08, Math.sin(a) * 0.13];
      }),
      0.012,
      6,
    );
  M.tube(
    'rail',
    [
      [0, 0, -0.03],
      [0, 0, -1.4],
    ],
    0.025,
    10,
  );
  return M.build('soft-stow-foot').model;
}
/*                                    */
export function buildLock(ctx, crew, cfg = {}) {
  const raw = ctx.crew?.raw || ctx.built?.astro || {};
  const info = raw.lock || crew?.src?.lock || crew?.outer?.lock || null;
  const E = info?.energy ?? cfg.energy ?? 1,
    plan = LP.lockPlan(E, info?.o || cfg.lock || {});
  const dur = ctx.duration ?? ctx.dur ?? LP.DUR;
  const L = ctx.layout?.L || ctx.layout,
    W = LP.hatchFrame(L, ctx.layout?.hull);
  const who = crew?.ids?.includes('C') ? 'C' : crew?.ids?.[0];
  const arms = (t, F) => {
    const FW = LP.frameW(W, F);
    if (info?.arms)
      return info.arms(t).map(([w, e]) => {
        const a = toL(FW, w);
        return [a, toL(FW, e), a];
      });
    const J = who ? crew.at(who, t) : null;
    return [0, 1].map((s) => {
      const g = plan.grip(s, t),
        k = s ? 'R' : 'L';
      if (!J) return [g, [g[0] * 2.2, -0.3, g[2] + 0.05]];
      const h = toL(FW, J['hand' + k]),
        e = toL(FW, J['elbow' + k]);
      return [h, e, mad(h, norm(sub(e, h)), 0.08)];
    });
  };
  const rec = solve(plan, arms, dur);
  const matrix = (t) => mat(LP.frameW(W, plan.at(t)));
  const body = raw.crew?.[who],
    gloved =
      cfg.touch !== false &&
      body?.gloves?.gloves &&
      ['L', 'R'].every((s) => raw.movers?.some((m) => m?.id === `astro.${who}.glove${s}` && m.deform));
  let B = bagMesh(rec, plan, { ...cfg, touch: !!gloved });
  B.touch = !!gloved;
  let pose = poseBag(B, rec, plan),
    touch = null;
  if (gloved) {
    try {
      const H = ctx.mods?.hands,
        bind = H?.bindGloves || H?.default?.bindGloves || ctx.built?.hands?.bindGloves;
      if (bind)
        bind(raw, {
          shot: 'lock',
          energy: ctx.cfg?.energy ?? E,
          duration: dur,
          events: raw.events,
          route: ctx.route,
          soft: { rec, plan, bag: (t) => ({ matrix: matrix(t) }) },
        });
      touch = x13clipAsWas(raw.movers, () =>
        contactPass(
          pose.frames,
          { raw, body, who, info, matrix },
          globalThis.__touchRecord
            ? { ...(cfg.touchOpts || {}), record: globalThis.__touchRecord }
            : cfg.touchOpts || {},
        ),
      );
    } catch (e) {
      console.warn('[soft] contact pass failed:', e?.stack || e);
    }
    if (!touch) {
      info?.layer?.set(0, null);
      info?.layer?.set(1, null);
      info?.layer?.loosen?.(0, 0);
      info?.layer?.loosen?.(1, 0);
      B = bagMesh(rec, plan, { ...cfg, touch: false });
      pose = poseBag(B, rec, plan);
    }
  }
  if (touch) touch.give = giveWay(pose.frames, cfg.chestGive);
  if (touch) touch.feet = easeFeet(body, info, W, cfg.feetEase);
  const movers = [{ id: 'soft.stow', model: B.model, at: matrix, deform: deformer(B.model, pose) }];
  const seat = mat(LP.frameW(W, { ...LP.SEAT, p: LP.RECESS.center }));
  movers.push({ id: 'soft.stow.frame', model: frameMesh(), at: () => seat });
  const ship = ctx.built?.ship,
    place = LP.stowage(plan);
  try {
    ship?.stowage?.set?.(place);
  } catch (e) {
    /*            */
  }
  const built = ship?.airlockSpace?.recess;
  const fits = built?.center && dist(built.center, LP.RECESS.center) < 0.05;
  if (!fits && cfg.shelf !== false) {
    movers.push({ id: 'soft.stow.shelf', model: shelf(), at: () => seat });
    const { normal: n, forward: f } = LP.footAxes(),
      fm = mat(LP.frameW(W, { p: LP.FOOT.center, x: cross(f, n), y: f, z: n }));
    movers.push({ id: 'soft.stow.foot', model: footPlate(), at: () => fm });
  }
  const fi = (t) => clamp(Math.round(t * HZ), 0, rec.nf - 1);
  const skin = () => {
    const { positions, indices, partIds } = B.model.mesh,
      ids = new Set(B.model.parts.filter((p) => /stow[+-]/.test(p.name)).map((p) => p.id)),
      I = [];
    for (let i = 0; i < indices.length; i += 3)
      if (ids.has(partIds[indices[i]])) I.push(indices[i], indices[i + 1], indices[i + 2]);
    const o = new Float32Array(positions.length),
      at = (f) => {
        movers[0].deform.fn(f / HZ, o);
        let lo = 9,
          hi = -9;
        for (const i of I) {
          lo = Math.min(lo, o[i * 3]);
          hi = Math.max(hi, o[i * 3]);
        }
        rec.width[f] = hi - lo;
        return Math.abs(volume(o, I));
      },
      v0 = at(0);
    return Array.from({ length: rec.nf }, (_, f) => at(f) / v0);
  };
  const trace = () => {
    const vol = skin();
    return {
      shot: 'lock',
      energy: E,
      hz: HZ,
      beats: plan.T,
      size: LP.STOW.size,
      gap: LP.RECESS.size[0],
      frames: Array.from({ length: rec.nf }, (_, f) => ({
        t: +(f / HZ).toFixed(3),
        p: toW(W, rec.F[f].p).map((v) => +v.toFixed(4)),
        load: +plan.load(f / HZ).toFixed(4),
        depth: +rec.depth[f].toFixed(4),
        sink: +plan.sink(f / HZ).toFixed(3),
        squeeze: +(1 - rec.width[f] / rec.width[0]).toFixed(3),
        width: +rec.width[f].toFixed(3),
        volume: +vol[f].toFixed(3),
        give: +rec.give[f].toFixed(4),
        ...(touch
          ? { hollow: +touch.drop[f].toFixed(4), lift: [0, 1].map((s) => +touch.lift(s, f / HZ).toFixed(4)) }
          : {}),
      })),
    };
  };
  return {
    statics: [],
    movers,
    rec,
    plan,
    trace,
    touch,
    ...place,
    focus: { center: toW(W, [0.15, -0.35, 0]), radius: 2.5 },
    softContact: { t0: plan.T.land, t1: plan.T.off },
    bag: (t) => {
      const f = fi(t);
      return {
        position: toW(W, plan.at(t).p),
        matrix: matrix(t),
        squash: rec.depth[f] / LP.STOW.size[2],
        depth: rec.depth[f],
        squeeze: rec.squeeze[f],
      };
    },
    events: [
      { t: plan.T.land, what: 'bag comes to rest on the lips', bag: 'stow' },
      { t: plan.T.hit, what: 'press', bag: 'stow' },
      { t: plan.T.off, what: 'release', bag: 'stow' },
    ],
  };
}
