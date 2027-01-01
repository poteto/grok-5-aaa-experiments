import * as W from './wild-core.js';
import { rng, clamp, lerp, sat, sstep, smin } from './wild-core.js';
import * as P from './storm-plan.js';
import * as Hm from './storm-hero.js';
import * as Mt from './storm-mat.js';
import * as Gr from './storm-grow.js';
import * as Sn from './storm-snow.js';
import * as Lt from './storm-light.js';

const ids = {};
let AX = null,
  BASE = null;
const baseH = (x, z) => (BASE ? BASE(x, z) : W.STATE.H ? W.STATE.H(x, z) : 0);
const axes = () => AX || (AX = Hm.logAxes(baseH));
const bark = (fam, m, lay) => ({ tint: fam * 0.25 + 0.12, mark: 4 + lay * 2 + m, crust: 4 + 0.05 });

export const ext = {
  name: 'storm',
  order: 100,
  knobs: [
    9,
    { stCrust: 0.9, stPaper: 1.15, stMoss: 0.6, stDust: 0.5, stLight: 0.8, stBounce: 0.8, stGain: 1, stAlb: 1.1 },
  ],
  wildMat: Mt.wildMat,
  wildLight: Mt.wildLight,
  wgsl: Mt.patch,
  historyOpts: Sn.OPTS,
  history: Sn.history,
  snowWgsl: (src) => Lt.shade(src),
  catalogue(C) {
    AX = null;
    ids.hero = W.prop(C, { name: 'hero', h: 18, r: P.HERO.r, seed: 901, lod: 0, build: Hm.hero });
    ids.hero2 = W.prop(C, { name: 'hero2', h: 18, r: P.HERO2.r, seed: 902, lod: 0, build: Hm.hero2 });
    ids.logs = P.LOGS.map((l, i) => {
      const cx = (l.a[0] + l.b[0]) / 2,
        cz = (l.a[1] + l.b[1]) / 2;
      const occl = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => ({
        x: lerp(l.a[0], l.b[0], t) - cx,
        z: lerp(l.a[1], l.b[1], t) - cz,
        r: l.r * 1.5,
        h: lerp(l.ya, l.yb, t) + l.r,
      }));
      if (l.plate) occl.push({ x: l.a[0] - cx, z: l.a[1] - cz, r: l.plate * 0.7, h: l.ya + l.plate });
      return W.prop(C, {
        name: 'log' + i,
        world: { x: cx, z: cz },
        h: 1,
        r: 0.05,
        seed: 100 + i,
        occl,
        lod: l.hero ? 0 : undefined,
        build: (B, lod) => Hm.log(B, lod, axes()[i], l.hero ? 1 : 0.7),
      });
    });
    ids.snags = P.SNAGS.map((s) =>
      W.prop(C, {
        name: 'snag' + s.seed,
        h: s.h,
        r: s.r,
        seed: s.seed,
        lod: s.big ? 0 : undefined,
        build: (B, lod) => Hm.snag(B, lod, s),
      }),
    );
  },
  layout(L, S, C, api) {
    const R = rng(8080);
    W.remove(L, C, (t, c) => {
      if (t.far || t.mass) return false;
      const g = P.gap(t.x, t.z);
      if (P.cleared(t.x, t.z, 0.4)) return true;
      if (g < 0.3) return false;
      const small = c.type === 'brush' || c.type === 'shrub' || c.cls === 'young' || c.cls === 'bowed';
      if (small) return Gr.quiet(t.x, t.z) > 0.3 || R() < 0.55;
      return R() < g * 1.1;
    });
    W.remove(L, C, (t, c) => !t.far && !t.mass && (P.taken(t.x, t.z, 0.4) || P.veils(t.x, t.z)));
    Lt.casters(L, C, api, W.remove);
    W.put(api, ids.hero, P.HERO.x, P.HERO.z, { ...bark(1, 1.0, 3), crust: 4 + 12 + 0.45, dark: 0.5, seed: 0.3 });
    W.put(api, ids.hero2, P.HERO2.x, P.HERO2.z, {
      ...bark(0, 1.0, 4),
      crust: 4 + 12 + 0.4,
      dark: 0.5,
      seed: 0.6,
      s: P.HERO2.s,
      rot: P.HERO2.rot,
    });
    P.LOGS.forEach((l, i) =>
      W.put(api, ids.logs[i], C[ids.logs[i]].world.x, C[ids.logs[i]].world.z, {
        ...bark([1, 3, 0, 2][i % 4], 1.1, 2 + (i % 4)),
        dark: 0.6,
      }),
    );
    P.SNAGS.forEach((s, i) =>
      W.put(api, ids.snags[i], s.x, s.z, { ...bark(s.big ? 1 : i % 2 ? 3 : 1, 1.2, 4), dark: 0.6 }),
    );
    const near = (cls, d) =>
      api.by[cls].reduce((b, i) =>
        Math.abs(Math.log(C[i].d / d)) + R() * 0.3 < Math.abs(Math.log(C[b].d / d)) ? i : b,
      );
    for (const [x, z, d, cls, o] of P.TREES || [])
      api.make(x, z, near(cls, d), 1, {
        fixed: 1,
        tx: 0,
        tz: 0,
        ...bark(o?.fam ?? 0, 0.9, (R() * 5) | 0),
        crust: 4 + 4 * (o?.st ?? 2) + 0.4,
        ...(o || {}),
      });
    const young = api.by.young,
      brush = (api.by.brush || []).filter((i) => ['birch', 'willow', 'cane'].includes(C[i].brush));
    for (const [cx, cz, n, h] of P.THICKETS || [])
      for (let i = 0; i < n; i++) {
        const x = cx + R.gauss() * 0.9,
          z = cz + R.gauss() * 1.1;
        if (P.cleared(x, z, 0.2)) continue;
        const lim = W.sunLimit(x, z, 0.5) - P.land(x, z) + 0.4,
          hh = Math.min(h * R.range(0.6, 1.25), lim);
        if (hh < 0.5) continue;
        const pool = R() < 0.6 || !brush.length ? young : brush;
        const a = pool.reduce((b, j) => (Math.abs(C[j].h - hh) < Math.abs(C[b].h - hh) ? j : b));
        api.make(x, z, a, clamp(hh / C[a].h, 0.6, 1.3), { tx: 0, tz: 0 });
      }
    W.remove(L, C, (t, c) => !t.far && !t.mass && !t.wild && !t.fixed && (P.taken(t.x, t.z, 0.2) || P.veils(t.x, t.z)));
  },
  ground(g) {
    const { A, n, ts, h0 } = g;
    const st = 4,
      x0 = -22,
      x1 = 26,
      z0 = -40,
      z1 = 0;
    const i0 = ((x0 + h0) / ts) | 0,
      i1 = ((x1 + h0) / ts) | 0,
      j0 = ((z0 + h0) / ts) | 0,
      j1 = ((z1 + h0) / ts) | 0;
    const mw = Math.ceil((i1 - i0) / st) + 2,
      mh = Math.ceil((j1 - j0) / st) + 2,
      T = new Float32Array(mw * mh),
      Wt = new Float32Array(mw * mh);
    for (let j = 0; j < mh; j++)
      for (let i = 0; i < mw; i++) {
        const x = (i0 + i * st + 0.5) * ts - h0,
          z = (j0 + j * st + 0.5) * ts - h0,
          w = P.zone(x, z) * sstep(x0, x0 + 3, x) * sstep(x1, x1 - 3, x) * sstep(z0, z0 + 3, z);
        Wt[j * mw + i] = w;
        let h = P.land(x, z) + P.mounds(x, z);
        h = smin(h, W.sunLimit(x, z, 1.0) - 0.15, 0.2);
        T[j * mw + i] = h;
      }
    const cs = 32,
      cw = Math.ceil((i1 - i0) / cs) + 2,
      chh = Math.ceil((j1 - j0) / cs) + 2,
      Sm = new Float32Array(cw * chh);
    for (let j = 0; j < chh; j++)
      for (let i = 0; i < cw; i++) {
        let acc = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++)
            acc += A[clamp(j0 + j * cs + b * 12, 0, n - 1) * n + clamp(i0 + i * cs + a * 12, 0, n - 1)];
        Sm[j * cw + i] = acc / 9;
      }
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const fi = (i - i0) / st,
          fj = (j - j0) / st,
          a = fi | 0,
          b = fj | 0,
          u = fi - a,
          v = fj - b,
          q = b * mw + a;
        const bl = (F) => (F[q] * (1 - u) + F[q + 1] * u) * (1 - v) + (F[q + mw] * (1 - u) + F[q + mw + 1] * u) * v;
        const w = bl(Wt);
        if (w <= 0) continue;
        const o = j * n + i,
          gi = (i - i0) / cs,
          gj = (j - j0) / cs,
          ci = gi | 0,
          cj = gj | 0,
          cu = gi - ci,
          cv = gj - cj,
          cq = cj * cw + ci;
        const sm =
          (Sm[cq] * (1 - cu) + Sm[cq + 1] * cu) * (1 - cv) + (Sm[cq + cw] * (1 - cu) + Sm[cq + cw + 1] * cu) * cv;
        A[o] = lerp(A[o], bl(T) + clamp(A[o] - sm, -0.08, 0.08) * 0.65, w);
      }
    const blobH = (x, z, rx, rz, ang, amp) => {
      const c = Math.cos(ang),
        s = Math.sin(ang);
      g.each(x, z, Math.max(rx, rz) * 2.2, (px, pz, o) => {
        const dx = px - x,
          dz = pz - z,
          u = (dx * c + dz * s) / rx,
          v = (-dx * s + dz * c) / rz;
        A[o] += amp * Math.exp(-(u * u + v * v));
      });
    };
    for (const l of P.LOGS)
      if (l.plate) {
        const dx = l.b[0] - l.a[0],
          dz = l.b[1] - l.a[1],
          L = Math.hypot(dx, dz),
          ux = dx / L,
          uz = dz / L,
          ang = Math.atan2(uz, ux);
        blobH(l.a[0] - ux * 0.9, l.a[1] - uz * 0.9, 0.6, l.plate, ang, -0.18);
        blobH(l.a[0] + ux * 0.05, l.a[1] + uz * 0.05, 0.5, l.plate * 0.9, ang, 0.12);
      }
    const B0 = A.slice();
    BASE = (x, z) => {
      const fx = (x + h0) / ts - 0.5,
        fz = (z + h0) / ts - 0.5,
        i = clamp(fx | 0, 0, n - 2),
        j = clamp(fz | 0, 0, n - 2),
        u = fx - i,
        v = fz - j,
        o = j * n + i;
      return (B0[o] * (1 - u) + B0[o + 1] * u) * (1 - v) + (B0[o + n] * (1 - u) + B0[o + n + 1] * u) * v;
    };
    AX = Hm.logAxes(BASE);
    const N = W.makeNoise(55);
    for (const ax of AX) {
      const { pts, l } = ax,
        add = new Map();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i],
          gy = B0[(((p[2] + h0) / ts) | 0) * n + (((p[0] + h0) / ts) | 0)],
          clear = p[1] - p[3] - gy;
        const k = 1 - sstep(0.0, 0.3, clear);
        if (k <= 0) continue;
        const t = i / (pts.length - 1),
          wav = 0.6 + 0.5 * N.simplex2(i * 0.2, l.seed);
        const top = Math.min(p[1] + p[3] * (l.old ? 0.6 : 0.0) * wav, gy + 0.22),
          amp = Math.max(0, top - gy) * k * (0.5 + 0.5 * wav) * Math.sin(Math.PI * clamp(t * 1.1 - 0.05, 0, 1)) ** 0.4;
        const wd = p[3] * 2.6 + 0.15;
        g.each(p[0], p[2], wd * 2, (px, pz, o) => {
          const d = Math.hypot(px - p[0], pz - p[2]) / wd,
            v = amp * Math.exp(-d * d * 1.2);
          if (v > (add.get(o) || 0)) add.set(o, v);
        });
      }
      for (const [o, v] of add) A[o] += v;
      for (let i = 0; i < pts.length; i += 3) W.occlude(g, pts[i][0], pts[i][2], 0.6, 0.35);
    }
    blobH(P.HERO.x - 0.15, P.HERO.z - 0.1, 0.45, 0.4, 0, -0.06);
    W.occlude(g, P.HERO.x, P.HERO.z, 1.3, 0.5);
    for (const s of P.SNAGS) W.occlude(g, s.x, s.z, 0.6, 0.4);
    for (const l of P.LOGS) if (l.plate) W.occlude(g, l.a[0], l.a[1], 1.4, 0.55);
  },
  plants(g, env) {
    return Gr.grow(g, env);
  },
  plantsLate(g, env) {
    for (const set of env.fore || []) {
      const w = set.F.wood,
        D = w.data;
      for (let i = 0; i < w.count; i++) {
        const o = i * 16;
        if (D[o] > 0.3 && D[o + 2] > -1.5) {
          D[o + 3] = 0;
          D[o + 7] = 0;
          D[o + 15] = 0;
        }
      }
    }
    return g;
  },
};
