import * as __fm from '../../../join-fast/motion/setup.js';

import { L } from '../layout.js';
import { qrot } from '../skel.js';
import {
  TAU,
  clamp,
  mix,
  smooth,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  norm,
  Mesh,
  softMesh,
  noise,
  fbm,
  gauss,
} from './core.js';
import { ALL } from './mats.js';
import { SPEC } from './spec.js';
import { take } from './perf.js';
const B = L.berth || { at: [0, 0, 0], out: [0, 0, 1] };
const CAV = B.cavity || [0.55, 0.58, 0.5];
const BZ = norm(B.out),
  BX = norm(cross([0, 1, 0], BZ)),
  BY = cross(BZ, BX);
const toB = (p) => {
  const d = sub(p, B.at);
  return [dot(d, BX), dot(d, BY), dot(d, BZ)];
};
const dirB = (d) => [dot(d, BX), dot(d, BY), dot(d, BZ)];

const HZ = 60,
  NS = 10;
const CELL = 0.16;
function occupancy(sat) {
  if (!sat?.pos) return null;
  const c = toB(sat.pos);
  if (Math.abs(c[0]) > 1 || Math.abs(c[1]) > 1 || c[2] > 1.3 || c[2] < -1) return null;
  const q = sat.quat || [0, 0, 0, 1],
    A = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((a) => dirB(qrot(q, a)));
  const ext = (h) =>
    [0, 1, 2].map((k) => Math.abs(A[0][k]) * h[0] + Math.abs(A[1][k]) * h[1] + Math.abs(A[2][k]) * h[2]);
  return { c, body: ext([0.32, 0.35, 0.29]), top: ext([0.25, 0.41, 0.25]) };
}

const WALLS = [
  {
    name: 'left',
    k: 0,
    s: -1,
    touch: 0.325,
    give: 0.11,
    u: 2,
    v: 1,
    hu: [-0.48, 0.42],
    hv: [-0.5, 0.12],
    n: [2, 1],
    cells: [2, 3],
    mat: 'linerPad',
  },
  {
    name: 'right',
    k: 0,
    s: 1,
    touch: 0.325,
    give: 0.11,
    u: 2,
    v: 1,
    hu: [-0.48, 0.42],
    hv: [-0.5, 0.12],
    n: [2, 1],
    cells: [2, 3],
    mat: 'linerPad',
  },
  {
    name: 'floor',
    k: 1,
    s: -1,
    touch: 0.35,
    give: 0.11,
    u: 2,
    v: 0,
    hu: [-0.48, 0.42],
    hv: [-0.5, 0.5],
    n: [2, 1],
    cells: [2, 4],
    mat: 'linerPad2',
  },
  {
    name: 'roof',
    k: 1,
    s: 1,
    touch: 0.41,
    give: 0.11,
    u: 2,
    v: 0,
    hu: [-0.48, 0.4],
    hv: [-0.5, 0.5],
    n: [2, 1],
    cells: [2, 4],
    mat: 'linerPad2',
  },
  {
    name: 'back',
    k: 2,
    s: -1,
    touch: 0.3,
    give: 0.09,
    u: 0,
    v: 1,
    hu: [-0.42, 0.42],
    hv: [-0.42, 0.44],
    n: [1, 1],
    cells: [4, 4],
    mat: 'linerPad',
  },
];
function target(W, occ, i) {
  if (!occ) return 0;
  const e = W.name === 'roof' ? occ.top : occ.body;
  const face = (occ.c[W.k] + W.s * e[W.k]) * W.s;
  let d = clamp((face - (W.touch - W.give)) / W.give, 0, 1.3);
  if (W.u === 2) {
    const z = mix(W.hu[0], W.hu[1], (i + 0.5) / NS),
      gap = Math.abs(z - occ.c[2]) - e[2];
    d *= 1 - smooth(-0.06, 0.14, gap);
  } else d *= 1 - smooth(0.5, 0.9, Math.hypot(occ.c[0], occ.c[1]));
  return d;
}
const CACHE = new Map();
function precompute(T) {
  const F = Math.round((T.t1 - T.t0) * HZ) + 1,
    N = WALLS.length * NS,
    tr = new Float32Array(F * N);
  const x = new Float32Array(N),
    v = new Float32Array(N);
  let any = false;
  const h = 1 / HZ / 2;
  for (let f = 0; f < F; f++) {
    const r = T.at(T.t0 + f / HZ),
      occ = occupancy(r.sat);
    if (occ) any = true;
    WALLS.forEach((W, wi) => {
      for (let i = 0; i < NS; i++) {
        const j = wi * NS + i,
          tg = target(W, occ, i);
        const w0 = TAU * (2.6 + 0.5 * Math.sin(i * 1.7 + wi)),
          z = 0.42;
        if (f === 0) {
          x[j] = tg;
          continue;
        }
        for (let s = 0; s < 2; s++) {
          if (tg >= x[j] && tg > 0) {
            v[j] = ((tg - x[j]) / h) * 0.3;
            x[j] = tg;
          } else {
            v[j] += (-w0 * w0 * (x[j] - tg) - 2 * z * w0 * v[j]) * h;
            x[j] += v[j] * h;
          }
        }
      }
    });
    tr.set(x, f * N);
  }
  return { F, N, tr, any };
}

function cushion(M, W, wi, hi, hu, hv, nu, nv, seed) {
  const back = CAV[W.k] - 0.005,
    thick = back - (W.touch - W.give);
  const sh = Math.min(0.1, thick * 0.4, (hu[1] - hu[0]) * 0.22, (hv[1] - hv[0]) * 0.22);
  const steps = hi ? [0, 0.1, 0.3, 0.5, 0.7, 0.9] : [0, 0.5];
  const roll = hi ? [1, 0.82, 0.62, 0.42, 0.2] : [1, 0.5];
  const axis = (n) => {
    const o = roll.map((r) => ({ c: 0, r }));
    for (let i = 0; i < n; i++) for (const s of steps) o.push({ c: i + s, r: 0 });
    o.push({ c: n, r: 0 });
    for (const r of roll.slice().reverse()) o.push({ c: n, r });
    return o;
  };
  const U = axis(nu),
    V = axis(nv);
  const nrm = [0, 0, 0];
  nrm[W.k] = -W.s;
  const du = [0, 0, 0];
  du[W.u] = 1;
  const dv = [0, 0, 0];
  dv[W.v] = 1;
  const flip = dot(cross(dv, du), nrm) < 0;
  const depth = 0.05;
  const prof = (c) => {
    const f = c - Math.floor(c);
    return Math.sqrt(Math.max(0, 1 - Math.abs(2 * f - 1) ** 2.5));
  };
  M.grid(
    U.length - 1,
    V.length - 1,
    (i, j) => {
      const a = U[i],
        b = V[j];
      const su = a.c === 0 ? -1 : 1,
        sv = b.c === 0 ? -1 : 1;
      const r = Math.max(a.r, b.r);
      let ou = a.r,
        ov = b.r;
      if (ou && ov) {
        const x = ou / r,
          y = ov / r;
        ou = x * Math.sqrt(1 - (y * y) / 2) * r;
        ov = y * Math.sqrt(1 - (x * x) / 2) * r;
      }
      const th = (Math.min(1, r / 0.7) * Math.PI) / 2,
        drop = smooth(0.7, 1, r);
      const fu = a.c / nu,
        fv = b.c / nv;
      const cu = a.c + su * a.r * 1.0,
        cv = b.c + sv * b.r * 1.0;
      const chan = a.r && b.r ? 0.3 : prof(a.r ? b.c : a.c);
      const q = r ? chan * 0.8 + 0.2 * prof(r) : Math.min(prof(a.c), prof(b.c)) * 0.6 + prof(a.c) * prof(b.c) * 0.4;
      const dome = Math.sqrt(Math.sin(Math.PI * fu) * Math.sin(Math.PI * fv));
      const wob = (noise(cu * 0.8 + seed * 7, cv * 0.8, 3) - 0.5) * 0.025;
      const crown = thick - depth * (1 - q) - 0.04 * (1 - dome) + wob * q;
      const out = Math.sin(th) * sh * (0.8 + 0.3 * chan) - drop * sh * 0.35;
      const pu = mix(hu[0] + sh, hu[1] - sh, fu) + (r ? (su * out * ou) / r : 0);
      const pv = mix(hv[0] + sh, hv[1] - sh, fv) + (r ? (sv * out * ov) / r : 0);
      const hgt = r ? crown * (1 - 0.55 * (1 - Math.cos(th))) * (1 - drop) : crown;
      const p = [0, 0, 0];
      p[W.k] = W.s * (back - hgt);
      p[W.u] = pu;
      p[W.v] = pv;
      const ao = (0.4 + 0.6 * q) * mix(1, 0.5, r);
      const gu = clamp((pu - W.hu[0]) / (W.hu[1] - W.hu[0]));
      return [
        p[0],
        p[1],
        p[2],
        cu * CELL + seed * CELL * 3,
        cv * CELL,
        ao,
        { a: [wi, gu, hgt / thick, r ? 0 : q], b: [fv, Math.sin(th), dome, fu] },
        0,
      ];
    },
    W.mat,
    { flip },
  );
}
export async function liner(o = {}) {
  if (!L.berth) return null;
  const T = await take(o);
  let sim = T.key && CACHE.get(T.key);
  if (!sim) {
    if (__fm.lazy()) {
      let v;
      sim = {
        get any() {
          return (v ||= precompute(T)).any;
        },
        get F() {
          return (v ||= precompute(T)).F;
        },
        get N() {
          return (v ||= precompute(T)).N;
        },
        get tr() {
          return (v ||= precompute(T)).tr;
        },
      };
    } else sim = precompute(T);
    if (T.key) CACHE.set(T.key, sim);
  }
  const M = new Mesh({ a: 4, b: 4 });
  WALLS.forEach((W, wi) => {
    for (let i = 0; i < W.n[0]; i++)
      for (let j = 0; j < W.n[1]; j++) {
        const seg = (h, n, k) => [
          mix(h[0], h[1], k / n) - (k ? 0.01 : 0),
          mix(h[0], h[1], (k + 1) / n) + (k < n - 1 ? 0.01 : 0),
        ];
        cushion(M, W, wi, !o.lod, seg(W.hu, W.n[0], i), seg(W.hv, W.n[1], j), W.cells[0], W.cells[1], wi * 3 + i);
      }
  });
  const mesh = M.build(),
    { a, b } = mesh.at,
    R = mesh.P;
  const cur = new Float32Array(WALLS.length * NS);
  const state = (st) => {
    if (sim.any && st.t != null) {
      const x = clamp((st.t + T.off) * HZ, 0, sim.F - 1),
        i = Math.min(sim.F - 2, Math.floor(x)),
        u = x - i;
      for (let j = 0; j < sim.N; j++) cur[j] = mix(sim.tr[i * sim.N + j], sim.tr[(i + 1) * sim.N + j], u);
    } else cur.fill(clamp(+st.liner || 0));
    return cur;
  };
  return softMesh({
    name: 'liner',
    mesh,
    mats: ALL,
    space: 'local',
    pad: 0.12,
    key: (st) => (sim.any ? st.t : 'l' + (+st.liner || 0).toFixed(3)),
    evaluate: (st, P) => {
      const c = state(st);
      for (let v = 0; v < mesh.n; v++) {
        const wi = a[v * 4],
          W = WALLS[wi],
          u = a[v * 4 + 1],
          h = a[v * 4 + 2],
          q = a[v * 4 + 3];
        const vv = b[v * 4],
          side = b[v * 4 + 1],
          dome = b[v * 4 + 2];
        const x = clamp(u * NS - 0.5, 0, NS - 1),
          i = Math.min(NS - 2, Math.floor(x)),
          d = mix(c[wi * NS + i], c[wi * NS + i + 1], x - i);
        const k = clamp(d),
          load = smooth(0.15, 0.9, h);
        const push = (W.give * d + 0.03 * q * k - 0.02 * dome * k) * load;
        const bulge = 0.025 * d * (0.4 + 0.6 * side) * Math.sin(Math.PI * clamp(h * 0.9));
        P[v * 3] = R[v * 3];
        P[v * 3 + 1] = R[v * 3 + 1];
        P[v * 3 + 2] = R[v * 3 + 2];
        P[v * 3 + W.k] += W.s * push;
        P[v * 3 + W.v] += (vv - 0.5) * 2 * bulge;
        P[v * 3 + W.u] += (b[v * 4 + 3] - 0.5) * 1.2 * bulge + (W.u === 2 ? 0.025 * k * load : 0);
      }
    },
  });
}
