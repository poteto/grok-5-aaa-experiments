// brush: structured winter undergrowth behind the fox.
import { rng, fib, Buf, Mesh, FW, F_TWIG } from '../geo.js';
import { makeNoise } from '../../../engine/noise.js';
import { growClump, sstep } from './brush-grow.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t;
const K = { girth: 1.0, fill: 0.8, area: 0.95, gather: 0.6, per: 3, deep: 0.5, cover: 8000, swap: 0.7 };

const KINDS = [
  ['hazel', 2.4, 5],
  ['hazel', 1.5, 5],
  ['dogwood', 1.6, 7],
  ['dogwood', 1.0, 6],
  ['willow', 2.6, 5],
  ['willow', 1.5, 5],
  ['thorn', 1.8, 3],
  ['thorn', 1.1, 3],
  ['birch', 3.0, 1],
  ['birch', 2.0, 2],
  ['cane', 1.0, 5],
  ['hazel', 3.2, 4],
];
const EDGE = [
  ['thorn', 0.7, 2, 260],
  ['dogwood', 0.6, 4, 260],
  ['hazel', 0.9, 3, 320],
  ['birch', 0.8, 1, 200],
  ['willow', 0.55, 3, 200],
  ['thorn', 0.4, 1, 90],
];

function areaOf(F) {
  let a = 0;
  const f = F.f;
  for (let i = 0; i < F.n; i++) {
    const o = i * FW,
      g = 1 + ((F.u[o + 9] >>> 24) / 255) * 15;
    a += Math.hypot(f[o + 4] - f[o], f[o + 5] - f[o + 1], f[o + 6] - f[o + 2]) * (f[o + 3] + f[o + 7]) * g;
  }
  return a;
}

const AIM = [
  [[-1.1, 0.05], 0.136],
  [[-0.75, 0.2], 0.082],
  [[0.9, -0.35], 0.13],
];
function views(S) {
  return S.cams
    .map((c, i) => {
      const [t, k] = c.aim || AIM[Math.min(i, 2)],
        dx = t[0] - c.p[0],
        dz = t[1] - c.p[2],
        L = Math.hypot(dx, dz),
        ux = dx / L,
        uz = dz / L;
      const V = { i, x: c.p[0], z: c.p[2], ux, uz, L, k, hold: c.hold ?? 0.5, held: (c.hold ?? 0.5) > 0.8 };
      V.see = (x, z) => {
        const px = x - V.x,
          pz = z - V.z,
          a = px * ux + pz * uz;
        return [(-px * uz + pz * ux) / (k * Math.max(a, 0.1)), a - L];
      };
      V.at = (u, b) => {
        const a = L + b,
          s = u * k * a;
        return [V.x + ux * a - uz * s, V.z + uz * a + ux * s];
      };
      const fs = c.f.map((f) => V.see(f[0], f[2])[0]);
      V.lo = Math.min(0, ...fs) - 1;
      V.hi = Math.max(0, ...fs) + 1;
      V.flo = Math.min(...fs);
      V.fhi = Math.max(...fs);
      return V;
    })
    .sort((a, b) => b.hold - a.hold);
}
function routeD(S, x, z) {
  let m = 1e9;
  const r = S.route;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i],
      b = r[i + 1],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return m;
}

function inLane(lanes, x, z, pad = 0) {
  let m = 0;
  for (const l of lanes) {
    const [u, b] = l.v.see(x, z);
    if (b > 0 && b < 20 && Math.abs(u - l.u) < l.w + pad / (l.v.k * (l.v.L + b))) m = Math.max(m, l.v.held ? 1 : 0.6);
  }
  return m;
}

function shadesLane(P, S, x, z, h) {
  const l = P.lanes[0];
  if (!l?.v.held) return false;
  for (let b = 6; b <= 14; b += 2) {
    const [px, pz] = l.v.at(l.u, b),
      dx = x - px,
      dz = z - pz,
      a = dx * S.sun[0] + dz * S.sun[1],
      c = Math.abs(-dx * S.sun[1] + dz * S.sun[0]);
    if (a > 0 && a * S.sunRise < h * 0.8 && c < 0.7) return true;
  }
  return false;
}
function seenAt(V, x, z, b0, b1, m = 0.15) {
  for (const v of V) {
    const [u, b] = v.see(x, z);
    if (b > b0 && b < b1 && u > v.lo - m && u < v.hi + m) return { v, u, b };
  }
  return null;
}
const behindAll = (V, x, z, m) =>
  V.every((v) => {
    const [u, b] = v.see(x, z);
    return b > m || u < v.lo - 0.8 || u > v.hi + 0.8;
  });

function plan(S, trees) {
  const V = views(S),
    R = rng((S.lseed ?? S.seed) * 7 + 2024),
    anchors = [],
    lanes = [];
  const near = V.map((v) =>
    trees
      .map((t) => ({ t, s: v.see(t.x, t.z) }))
      .filter((q) => q.s[1] > 2 && q.s[1] < 24 && q.s[0] > v.lo - 0.3 && q.s[0] < v.hi + 0.3),
  );
  V.forEach((v, vi) => {
    let best = 0,
      bv = 1e9;
    for (let u = -0.6; u <= 0.61; u += 0.05) {
      let c = Math.abs(u) * 0.5;
      for (const q of near[vi]) {
        if (q.s[1] < 5) continue;
        const w = (q.t.r + 0.25) / (v.k * (v.L + q.s[1]));
        c += Math.max(0, 1 - Math.abs(q.s[0] - u) / (w + 0.25)) * (q.s[1] < 16 ? 1.5 : 0.7);
      }
      if (c < bv) {
        bv = c;
        best = u;
      }
    }
    lanes.push({ v, u: best, w: v.held ? 0.36 : 0.25 });
  });
  V.forEach((v, vi) => {
    const lane = lanes[vi],
      span = v.held ? 0.9 : 0.9 + Math.min(0.4, (v.hi - v.lo - 2) * 0.4),
      cand = [];
    for (let u = -span; u <= span + 1e-6; u += 0.1)
      for (let b = v.held ? 7.5 : 6; b <= 17; b += 1) {
        if (Math.abs(u - lane.u) < lane.w + 0.15) continue;
        const [x, z] = v.at(u, b);
        if (inLane(lanes, x, z, 0.3) === 1) continue;
        let dn = 9;
        for (const q of near[vi]) dn = Math.min(dn, Math.hypot(q.t.x - x, q.t.z - z));
        if (dn < 0.35) continue;
        cand.push({ u, b, x, z, sc: Math.abs(dn - 0.8) + R() * 0.8 + (b > 14 ? 0.4 : 0) });
      }
    cand.sort((p, q) => p.sc - q.sc);
    const mine = [];
    for (const c of cand) {
      if (mine.length >= 3) break;
      if (mine.some((m) => (Math.abs(m.u - c.u) < 0.5 && Math.abs(m.b - c.b) < 5) || Math.abs(m.b - c.b) < 2)) continue;
      mine.push(c);
      if (anchors.some((a) => Math.hypot(a.x - c.x, a.z - c.z) < 2.5)) continue;
      anchors.push({ x: c.x, z: c.z, u: c.u, b: c.b, v, sp: anchors.length, r: R.range(0.45, 0.7) });
    }
  });
  return { V, anchors, lanes };
}
let PLAN = null;
const isOld = (c) => (c.type === 'shrub' && c.cls === 'shrub') || (c.type === 'birch' && c.cls === 'young');

export const ext = {
  name: 'brush',
  order: 20,
  catalogue(C, S, F) {
    const olds = C.map((c, i) => (isOld(c) && c.cls === 'shrub' ? i : -1)).filter((i) => i >= 0);
    KINDS.forEach(([sp, h, n], k) => {
      const ref = olds.reduce((b, i) => (Math.abs(C[i].h - h) < Math.abs(C[b].h - h) ? i : b), olds[0]);
      C.push({
        type: 'brush',
        cls: 'brush',
        seed: 7100 + k * 37,
        brush: sp,
        h,
        n,
        ref: ref != null ? { ...C[ref] } : null,
      });
    });
    EDGE.forEach(([sp, h, n, bud], k) =>
      C.push({ type: 'brush', cls: 'brushEdge', seed: 8100 + k * 41, brush: sp, h, n, bud }),
    );
  },
  grow(c, F, next, Gr) {
    if (c.type !== 'brush') return;
    let ref,
      budget = c.bud;
    if (c.ref) {
      const O = Gr.growShrub(c.ref, F),
        q = (c.h / c.ref.h) ** 1.5;
      ref = [0, 1, 2].map((l) => {
        const M = new Mesh(512),
          B = new Buf(FW, 4096);
        Gr.meshTree(M, B, O, l, F);
        let a = areaOf(B);
        if (l === 0) for (const s of O.stems) if (s.r[0] > 0.008) a += s.L * s.r[0] * 1.1;
        return { n: B.n * q, a: a * q };
      });
      budget = clamp(Math.round(ref[0].n * K.fill), 300, 2600);
    }
    const R = rng(c.seed);
    const G = growClump(R, {
      sp: c.brush,
      h: c.h,
      stems: c.n,
      budget,
      seg: 0.07 + c.h * 0.04,
      girthK: K.girth,
      depth: 3,
    });
    let a = 0;
    for (const b of G.out) for (let i = 0; i < b.n; i++) a += (b.L / b.n) * (b.p[i * 4 + 3] + b.p[i * 4 + 7]);
    const rk = ref ? clamp((ref[0].a * K.area) / a, 0.85, 1.3) : 1;
    if (!ref) ref = [{ n: G.used }, { n: G.used * 0.25 }, { n: G.used * 0.08 }];
    const T = { limbs: [], stems: [], bumps: [], spec: c, h: c.h, cr: c.h * 0.4, shrub: true, brush: G, ref, rk };
    const cy = c.h * 0.5;
    for (const b of G.out) {
      const l = Gr.limb(b.n + 1, b.lvl + 1, 4);
      l.ao = new Float32Array(b.n + 1);
      l.keep = b.keep;
      l.col = R();
      l.low = 1;
      l.b = b;
      for (let i = 0; i <= b.n; i++) {
        const q = i * 4,
          x = b.p[q],
          y = b.p[q + 1],
          z = b.p[q + 2];
        Gr.push(l, x, y, z, b.p[q + 3], 0.4 * clamp(y / c.h, 0, 1) ** 1.5 * (0.6 + b.lvl * 0.2));
        const d = Math.hypot(x / G.coreR, (y - cy) / (c.h * 0.55), z / G.coreR);
        l.ao[i] = 0.74 + 0.26 * sstep(0.2, 1.3, d);
      }
      T.limbs.push(l);
      if (b.lvl === 0) T.stems.push(l);
    }
    return T;
  },
  mesh(M, Fb, T, lod, F, next, Gr) {
    if (!T.brush) return;
    const ref = T.ref[lod],
      stride = [1, 2, 3][lod];
    let total = 0,
      fixed = 0;
    for (const l of T.limbs) {
      const n = Math.ceil((l.n - 1) / stride);
      if (l.keep < 0) fixed += n;
      else total += n;
    }
    const pk = lod === 0 ? 1 : clamp((ref.n * (T.spec.ref ? K.fill : 1) - fixed) / Math.max(1, total), 0.08, 1);
    const gain = Math.min(6, 1 / pk);
    for (const l of T.limbs) {
      if (l.keep > pk) continue;
      const b = l.b,
        P = l.p,
        g = l.keep < 0 ? 1 : gain,
        rk = b.lvl === 0 ? 1 : T.rk * (lod ? 1.15 : 1);
      for (let i = 0; i < l.n - 1; i += stride) {
        const j = Math.min(l.n - 1, i + stride),
          t = (i + j) / 2 / (l.n - 1),
          A = i * 3,
          B = j * 3;
        let ex = 0,
          ey = 0,
          ez = 0;
        if (l.r[j] > 0.004 && j < l.n - 1) {
          const e = (l.r[j] * 0.6) / (Math.hypot(P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]) || 1);
          ex = (P[B] - P[A]) * e;
          ey = (P[B + 1] - P[A + 1]) * e;
          ez = (P[B + 2] - P[A + 2]) * e;
        }
        fib(
          Fb,
          P[A],
          P[A + 1],
          P[A + 2],
          l.r[i] * rk,
          P[B] + ex,
          P[B + 1] + ey,
          P[B + 2] + ez,
          l.r[j] * rk,
          lerp(b.c0[0], b.c1[0], t),
          lerp(b.c0[1], b.c1[1], t),
          lerp(b.c0[2], b.c1[2], t),
          l.ao[j],
          F_TWIG,
          l.w[i],
          l.w[j],
          g,
        );
      }
    }
    return true;
  },
  arch(A, T) {
    if (T.brush) A.small = true;
  },
  layout(L, S, C, api) {
    const R = rng((S.lseed ?? S.seed) * 13 + 77);
    const kinds = api.by.brush || [],
      edges = api.by.brushEdge || [];
    if (!kinds.length) return;
    const trees = L.items.filter(
      (t) =>
        !t.far &&
        !t.mass &&
        !t.log &&
        !isOld(C[t.a]) &&
        C[t.a].cls !== 'stump' &&
        t.r > 0.03 &&
        Math.hypot(t.x, t.z) < 40,
    );
    const P = (PLAN = plan(S, trees));
    const clear = (x, z, h, m = 4) =>
      behindAll(P.V, x, z, m) &&
      api.routeD(x, z) > 2.0 &&
      !api.inWedge(x, z, 0.2) &&
      !api.interfere(x, z, 0.3).front &&
      !api.shadesFox(x, z, h, 0.4) &&
      !trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.15);
    const pickK = (list, sp, h) => {
      let best = list[0],
        bv = 1e9;
      for (const i of list) {
        const v = Math.abs(Math.log(C[i].h / h)) * 1.5 + (C[i].brush === sp ? 0 : 0.7) + R() * 0.2;
        if (v < bv) {
          bv = v;
          best = i;
        }
      }
      return best;
    };
    const order = ['dogwood', 'hazel', 'willow', 'thorn', 'hazel', 'dogwood', 'willow', 'birch'];
    const set = (t, i, h) => {
      t.a = i;
      t.s = clamp(h / C[i].h, 0.75, 1.3);
      t.h = C[i].h * t.s;
    };
    const place = (t, a, n) => {
      const sp = n === 0 || R() < 0.6 ? order[a.sp % order.length] : order[(R() * order.length) | 0];
      for (let k = 0; k < 10; k++) {
        const d = n === 0 ? k * 0.08 : Math.abs(R.gauss()) * a.r + 0.25,
          th = R() * 6.283,
          x = a.x + Math.cos(th) * d,
          z = a.z + Math.sin(th) * d * 1.5;
        let h = clamp((a.b < 10 ? 1.5 : 2.2) * (n === 0 ? 1.15 : 0.8) * R.range(0.8, 1.2), 0.8, 3.2);
        if (shadesLane(P, S, x, z, h)) h = Math.min(h, 1.0);
        if (!clear(x, z, h) || inLane(P.lanes, x, z, 0.2) === 1) continue;
        t.x = x;
        t.z = z;
        set(t, pickK(kinds, sp, h), h);
        t.tx = t.tz = 0;
        t.rot = R() * 6.283;
        t.brushTag = n === 0 ? 1 : 2;
        return true;
      }
      return false;
    };
    const load = new Map(P.anchors.map((a) => [a, 0]));
    const nearA = (x, z) => {
      let best = null,
        bv = 1e9;
      for (const a of P.anchors) {
        if (load.get(a) >= K.per) continue;
        const v = Math.hypot(a.x - x, a.z - z) + load.get(a) * 3;
        if (v < bv) {
          bv = v;
          best = a;
        }
      }
      return best;
    };
    const spare = [],
      N = makeNoise(77);
    const spAt = (x, z) =>
      order[clamp(Math.floor((N.simplex2(x * 0.12, z * 0.12) * 0.7 + 0.5) * order.length), 0, order.length - 1)];
    for (const t of L.items) {
      if (!isOld(C[t.a]) || t.fixed || t.log) continue;
      const s = seenAt(P.V, t.x, t.z, 1, 40, 0.3);
      if (!s) {
        if (!t.screen && !seenAt(P.V, t.x, t.z, -30, 80, 1.5) && t.z > 5) spare.push(t);
        continue;
      }
      if (!behindAll(P.V, t.x, t.z, 2)) continue;
      if (s.b < 19 && !t.screen) {
        const ln = inLane(P.lanes, t.x, t.z) === 1;
        if (ln || R() < K.gather) {
          const a = nearA(t.x, t.z);
          if (a && place(t, a, load.get(a))) {
            load.set(a, load.get(a) + 1);
            continue;
          }
          if (ln) {
            t.s *= 0.6;
            t.h *= 0.6;
            continue;
          }
        }
        set(t, pickK(kinds, spAt(t.x, t.z), t.h), t.h);
      } else if (R() < K.deep) set(t, pickK(kinds, spAt(t.x, t.z), t.h), t.h);
    }
    for (const a of P.anchors) for (let n = load.get(a); n < K.per && spare.length; n++) place(spare.pop(), a, n);
    for (const v of P.V) {
      const lane = P.lanes.find((l) => l.v === v);
      const sides = v.held
        ? [
            [-0.85, 3.2],
            [1.0, 3.6],
          ]
        : [
            [v.lo + 0.25, 3.0],
            [v.hi - 0.35, 3.0],
            [lane.u > 0 ? -0.7 : 0.75, 4.2],
          ];
      for (const [u0, b0] of sides) {
        if (Math.abs(u0 - lane.u) < lane.w) continue;
        const sp = order[(R() * 6) | 0],
          drift = R.gauss() * 0.2;
        for (let k = 0; k < 5; k++) {
          const f = k / 4,
            b = lerp(b0 + 3.2, b0, f) + R.gauss() * 0.3,
            [x, z] = v.at(u0 + drift * f + R.gauss() * 0.1, b);
          const h = lerp(0.95, 0.35, f) * R.range(0.8, 1.2);
          if (!clear(x, z, h, 2.8) || inLane(P.lanes, x, z) === 1) continue;
          const hv = P.V[0];
          if (hv.held) {
            const [hu, hb] = hv.see(x, z);
            if (hb < 7 && hu > -0.7 && hu < 0.6) continue;
          }
          const i = pickK(edges, sp, h);
          api.make(x, z, i, clamp(h / C[i].h, 0.7, 1.3), { tx: 0, tz: 0, r: 0.02, brushTag: 3 });
        }
      }
    }
  },
  init(ctx, mod) {
    const P = mod.params;
    P.brushSize = 1;
    P.brushEdge = 1;
    P.brushFill = 1;
    let last = '1,1,1';
    const up = mod.update;
    mod.update = function (f) {
      const key = `${P.brushSize},${P.brushEdge},${P.brushFill}`;
      if (key !== last) {
        last = key;
        for (const t of mod.items) {
          if (!t.brushTag) continue;
          if (t.s0 == null) {
            t.s0 = t.s;
            t.y0 = t.y;
          }
          const k = t.brushTag === 3 ? P.brushEdge : P.brushSize * (t.brushTag === 2 ? P.brushFill : 1);
          const s = Math.max(0.01, t.s0 * k),
            y = k < 0.05 ? t.y0 - 50 : t.y0;
          t.s = s;
          t.y = y;
          t.cy = y + ((t.A.lo + t.A.hi) / 2) * s;
          t.rad = Math.hypot(t.A.rr, (t.A.hi - t.A.lo) / 2) * s + 0.3;
          t.rec[1] = y;
          t.rec[3] = s;
        }
      }
      return up.call(this, f);
    };
  },
  plants(g, env) {
    const S = env.S,
      H = env.H;
    if (!S?.cams) return g;
    const P =
      PLAN ||
      plan(
        S,
        env.trees.filter((t) => t.r > 0.03),
      );
    const R = rng(5150),
      N = makeNoise(811),
      D = g.data;
    const keep = new Uint8Array(g.count).fill(1);
    let freed = 0;
    const spots = [];
    for (let i = 0; i < g.count;) {
      let j = i,
        top = -1e9;
      const o = i * 16;
      while (j < g.count && D[j * 16 + 14] === D[o + 14]) {
        top = Math.max(top, D[j * 16 + 5]);
        j++;
      }
      if (D[o + 12] === 1 && D[o + 29] > 0) {
        const x = D[o],
          z = D[o + 2],
          h = top - D[o + 1];
        if (h > 0.3 && seenAt(P.V, x, z, 1.0, 26, 0.3)) {
          const lane = inLane(P.lanes, x, z);
          if (R() < (lane === 1 ? 0.85 : K.swap)) {
            keep.fill(0, i, j);
            freed += j - i;
            if (!lane) spots.push([x, z, h]);
          }
        }
      }
      i = j;
    }
    const E = new Float32Array((g.count - freed) * 16);
    let n = 0;
    for (let i = 0; i < g.count; i++) if (keep[i]) E.set(D.subarray(i * 16, i * 16 + 16), n++ * 16);
    Object.assign(g, { data: E, count: n });
    const sk = env.sink(freed + K.cover + 2000),
      cap = freed + K.cover;
    const emit = (x, z, sp, h, budget, o = {}) => {
      const G = growClump(R, { sp, h, budget, seg: 0.07 + h * 0.05, depth: h > 0.7 ? 3 : 2, girthK: K.girth, ...o });
      const y0 = H(x, z);
      for (const b of G.out) {
        if (b.lvl === 0) sk.plant();
        const Q = b.p;
        for (let i = 0; i < b.n; i++) {
          const a = i * 4,
            c = a + 4,
            t = (i + 0.5) / b.n;
          const col = [lerp(b.c0[0], b.c1[0], t), lerp(b.c0[1], b.c1[1], t), lerp(b.c0[2], b.c1[2], t)];
          const d = Math.hypot(Q[c] / G.coreR, (Q[c + 1] - h * 0.5) / (h * 0.6), Q[c + 2] / G.coreR);
          sk.put(
            x + Q[a],
            y0 + Q[a + 1],
            z + Q[a + 2],
            x + Q[c],
            y0 + Q[c + 1],
            z + Q[c + 2],
            Q[a + 3],
            Q[c + 3],
            col,
            0.9,
            0.75 + 0.25 * sstep(0.2, 1.3, d),
            1,
            0.006 * Math.max(0, Q[a + 1]),
          );
        }
      }
    };
    const pal = env.P?.pal || [[0.36, 0.29, 0.2]];
    const tuft = (x, z, h) => {
      sk.plant();
      const y = H(x, z) - 0.02,
        c = pal[(R() * pal.length) | 0],
        lean = R() * 6.28;
      for (let i = 0; i < 14; i++) {
        let px = x + R.gauss() * 0.08,
          pz = z + R.gauss() * 0.08,
          py = y;
        const L = h * R.range(0.5, 1.2),
          az = lean + R.gauss() * 1.2,
          k = R.range(0.7, 1.2);
        let th = R.range(0.1, 0.6);
        for (let s = 0; s < 4; s++) {
          const st = L / 4,
            nx = px + Math.cos(az) * Math.sin(th) * st,
            ny = py + Math.cos(th) * st,
            nz = pz + Math.sin(az) * Math.sin(th) * st;
          sk.put(
            px,
            py,
            pz,
            nx,
            ny,
            nz,
            0.0026 * (1 - s * 0.2),
            0.0026 * (0.8 - s * 0.2),
            c,
            k,
            0.7 + s * 0.1,
            0,
            (0.01 * s) / 4,
          );
          px = nx;
          py = ny;
          pz = nz;
          th += 0.18;
        }
      }
    };
    for (const a of P.anchors)
      if (a.b < 14)
        for (let k = 0; k < 5; k++) {
          const [x, z] = a.v.at(a.u + R.gauss() * 0.15, a.b - R.range(0.2, 1.4));
          if (behindAll(P.V, x, z, 3)) tuft(x, z, R.range(0.25, 0.45));
        }
    const sps = ['hazel', 'dogwood', 'thorn', 'willow', 'cane', 'birch'];
    const spAt = (x, z) =>
      sps[clamp(Math.floor((N.simplex2(x * 0.18, z * 0.18) * 0.75 + 0.5) * sps.length), 0, sps.length - 1)];
    for (let i = spots.length - 1; i > 0; i--) {
      const k = (R() * (i + 1)) | 0;
      [spots[i], spots[k]] = [spots[k], spots[i]];
    }
    const done = [];
    for (const [x, z, h0] of spots) {
      if (sk.count > cap) break;
      if (!behindAll(P.V, x, z, 3)) continue;
      if (N.simplex2(x * 0.35 + 40, z * 0.25) < -0.1) continue;
      if (done.some((d) => Math.hypot(d[0] - x, d[1] - z) < 1.2)) continue;
      done.push([x, z]);
      const s = seenAt(P.V, x, z, 0, 30, 0.5),
        far = s ? s.b : 10;
      const h = clamp(h0 * R.range(0.9, 1.4), 0.35, far < 5 ? 0.7 : 1.4);
      emit(x, z, spAt(x, z), h, Math.round((80 + h * 260) * (far > 14 ? 0.6 : 1)), far > 14 ? { seg: 0.2 } : {});
    }
    return sk.into(g);
  },
};
