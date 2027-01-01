import { treeSet } from './treemesh.js';
import { place, bodySize } from './place.js';
import * as SH from './shaders.js';
import * as TD from '../lod/trees/index.js';
import { worldJob, worldTake } from '../fast/world/pool.js';
import { woodTextures, needleTexture } from '../treedetail/tex.js';
import { QUALITY as TD_QUALITY } from '../treedetail/quality.js';
import { LOD_SHOTS } from '../lod/shared.js';
import { viewOf } from '../lod/trees/select.js';
import { clamp as ltClamp } from '../lod/trees/util.js';
import LT_CFG from '../lod/trees/config.js';
import { DEFAULTS as LT_DEFAULTS } from '../lod/trees/defaults.js';

export const CONFIG = {
  scale: 1,
  count: 8,
  loneH: 9.5,
  lavaGap: 55,
  spots: null,
  scorch: true,
  home: [
    [-17.5, -9, 9.8, 0, 1],
    [-26, -12, 9.6, 1, 0.85],
    [-24.5, -4, 8.4, 5],
    [-29.5, -7, 8.6, 4, 0.8],
    [-25, -19, 8.8, 2, 0.85],
    [-23.5, -17, 6.4, 3, 0.9],
    [-27, 3, 9, 1, 0.9],
    [-31, -1, 7.5, 3, 0.9],
    [14, -2, 10, 1, 0.9, 1],
    [15, -12, 9, 5, 0.3, 1],
  ],
  leaf: [0.022, 0.032, 0.022],
  leaf2: [0.034, 0.042, 0.028],
  scrub: [0.048, 0.048, 0.034],
  bark: [0.05, 0.039, 0.033],
  dead: [0.085, 0.08, 0.077],
  char: [0.035, 0.032, 0.03],
  sun: 0.85,
  rag: 0.62,
  sat: 1.0,
  wind: 0.006,
  wash: 0.7,
  arm: 1.0,
  decal: 1.0,
  shadows: true,
  grass: 7,
  scrubN: 3,
};
export const objects = [{ id: 7, name: 'vegetation', kind: 'static' }];
export const params = {
  'neartrees.show': { value: 1, min: 0, max: 1 },
  'neartrees.wash': { value: 1, min: 0, max: 4 },
  'neartrees.sun': { value: 1, min: 0, max: 4 },
};

export function withNearTrees(film, opts = {}) {
  let real = null,
    nt = null;
  const has7 = (film.objects || []).some((o) => o.id === 7);
  return {
    ...film,
    objects: [...(film.objects || []), ...(has7 ? [] : objects)],
    params: { ...(film.params || {}), ...params, ...TD.params },
    create(o) {
      real = film.create(o);
      return real;
    },
    async init(E) {
      const h = (film.init ? await film.init(E) : {}) || {};
      const cfg = { ...CONFIG, ...opts };
      const cast = reserveCaster(E, cfg);
      let earlyNT = null;
      const W = E.W,
        D_ = W?._;
      if (W && D_?.gN && D_?.gB && E.lightConfig?.sun) {
        try {
          const fTarget = real || E.film,
            fUse = fTarget.planted || fTarget,
            dur = E.duration || 30;
          const state = stateOf(E, fTarget);
          const P = place(W, fUse, state, { ...cfg, duration: dur, seed: (E.seed || 1) + 4 });
          if (P.trees.length) {
            const woodTex = await worldTake('wood', () => [...woodTextures(), needleTexture()]);
            const lavaD = W.layers && W.layers.lavaDist ? (x, z) => W.sample('lavaDist', x, z) : null;
            const heatAs = P.trees.map((t) => {
              if (!t.burnt) return null;
              let ha = 0;
              if (lavaD) {
                const gx = lavaD(t.x - 8, t.z) - lavaD(t.x + 8, t.z),
                  gz = lavaD(t.x, t.z - 8) - lavaD(t.x, t.z + 8);
                if (Math.hypot(gx, gz) > 1e-3) ha = Math.atan2(gz, gx);
              }
              return ha;
            });
            const gInfo = (G) => ({ data: G.data, n: G.n, cx: G.cx, cz: G.cz, size: G.size });
            const hgPatch = { gN: gInfo(D_.gN), top: D_.top ? gInfo(D_.top) : null, gB: gInfo(D_.gB) };
            const viewsE = (P.views || []).map((v) => v.e);
            const camAt = E.ctx?.camera ? (t) => E.ctx.camera(t) : null;
            const shotViews = camAt
              ? LOD_SHOTS.map((s) => {
                  const n = Math.max(2, Math.ceil((s.end - s.start) * 10) + 1),
                    V = [];
                  for (let i = 0; i < n; i++)
                    V.push(
                      viewOf(
                        camAt(ltClamp(s.start + ((s.end - s.start) * i) / (n - 1), s.start + 0.001, s.end - 0.001)),
                      ),
                    );
                  return { start: s.start, end: s.end, n, V };
                })
              : null;
            const ltO = { ...LT_DEFAULTS, off: [], ...LT_CFG },
              ltOn = (k) => !ltO.off.includes(k);
            const cheap = (cfg.detail || TD_QUALITY) === 'cheap';
            const cached = !cfg.exact;
            const cutUrl = ltO.stored && E.lod ? new URL('../lod/trees/cut.bin.gz', import.meta.url).href : null;
            const lodOpt = E.lod
              ? {
                  shadow: ltOn('shadow'),
                  bark: ltOn('bark'),
                  build: ltOn('twigs') ? {} : { grow: { twigs: 0 }, dead: 0 },
                }
              : null;
            const tdCfg = {
              cfg,
              sun: [...E.lightConfig.sun],
              wind: [...(W.wind || [0.8, 0.6])],
              cutUrl,
              barkMips: woodTex.slice(0, 4),
              cheap,
              lodOpt,
              cached,
            };
            const jobP = worldJob('nearAndLodTrees', [P.trees, viewsE, heatAs, hgPatch, shotViews, tdCfg], {
              prio: 1,
              local: () => null,
            });
            jobP.catch(() => {});
            earlyNT = { P, woodTex, jobP };
          }
        } catch {
          earlyNT = null;
        }
      }
      return {
        ...h,
        async ready(...a) {
          if (h.ready) await h.ready(...a);
          const pre = earlyNT ? await earlyNT.jobP.catch(() => null) : null;
          const ntPre = pre
            ? { P: earlyNT.P, woodTex: earlyNT.woodTex, ...pre }
            : earlyNT
              ? { woodTex: earlyNT.woodTex }
              : null;
          try {
            nt = await createNearTrees(E, real || E.film, cfg, cast, ntPre);
            E.nearTrees = nt;
          } catch (e) {
            console.error('near trees failed:', e?.stack || e);
            if (cfg.strict) throw e;
          }
          if (nt?.inner) {
            const base = nt,
              td = await TD.attach(E, real || E.film, cfg, base.inner);
            base.detail = td;
            base.stats.detail = td.stats;
            if (pre) {
              if (pre.nt) pre.nt.geo = pre.nt.decals = pre.nt.I = pre.nt.cv = pre.nt.CL = null;
              if (pre.td) pre.td.G = pre.td.I = null;
              if (pre.lod) pre.lod.IN = pre.lod.CR = pre.lod.WV = pre.lod.WI = null;
            }
            base.inner._pre = earlyNT = null;
            if (ntPre) for (const k in ntPre) ntPre[k] = null;
            const up = base.update,
              dis = base.dispose;
            base.update = (f) => {
              up(f);
              td.update(f);
            };
            base.dispose = () => {
              td.dispose();
              dis();
            };
          }
        },
        update(f) {
          h.update?.(f);
          nt?.update(f);
        },
        stats() {
          return { ...(h.stats ? h.stats() : {}), nearTrees: nt?.stats };
        },
        dispose() {
          nt?.dispose();
          h.dispose?.();
        },
      };
    },
  };
}

const CAP = 60000;
function reserveCaster(E, cfg) {
  if (!cfg.shadows || !E.caster || !E.g || (E.g.named.b_sh && E.g.named.b_sv)) return null;
  const P = E.g.sbo(CAP * 16),
    c = { P, n: 0 };
  E.caster({
    name: 'world/neartrees',
    wgsl: SH.CAST,
    bind: { nt_cp: P },
    draw(rp) {
      if (c.n) rp.draw(c.n);
    },
  });
  return c;
}
function stateOf(E, film) {
  return (t) => {
    try {
      const s = E.creature?.state?.(t);
      if (s?.position) return s;
    } catch {}
    const q = film.path ? film.path(t) : { position: film.center(t) };
    return { position: q.center || q.position, forward: q.forward, grounded: q.grounded, radius: 12 };
  };
}

function gusts(E, film, state, dur) {
  let W = (E.physics?.washes || []).filter((w) => w && (w.hit || w.position));
  let G = W.map((w) => {
    const p = w.hit || w.position;
    const sp = w.hitSpeed ?? (w.speed || 10) * 0.5;
    return {
      t: w.t + Math.min(w.delay || 0, 0.4) * 0.5,
      d: w.duration || 0.8,
      p: Array.from(p),
      s: sp,
      r: w.radius || 12,
    };
  });
  if (!G.length) {
    let on = false;
    for (let t = 0; t < dur; t += 0.05) {
      const s = state(t),
        k = typeof s.downwash === 'number' ? s.downwash : s.downwash?.strength || s.wash?.strength || 0;
      if (k > 0.5 && !on) {
        const p = s.position,
          g = E.W.height(p[0], p[2]),
          R = bodySize(s);
        G.push({ t: t + 0.2, d: 0.8, p: [p[0], g, p[2]], s: 20 * k * Math.max(0, 1 - (p[1] - g) / (R * 4)), r: R });
      }
      on = k > 0.5;
    }
  }
  const td = film.touchdown ?? E.creature?.touchdown;
  if (typeof td === 'number') {
    const s = state(td),
      p = s.position;
    G.push({ t: td, d: 1.0, p: [p[0], E.W.height(p[0], p[2]), p[2]], s: 20, r: bodySize(s) });
  }
  G = G.filter((g) => g.s > 3);
  const pc = E.W.perch?.position || film.perch?.position;
  if (pc && pc.length >= 3)
    for (const g of G) if (Math.hypot(g.p[0] - pc[0], g.p[2] - pc[2]) < g.r * 1.5) g.p = [pc[0], g.p[1], pc[2]];
  return G;
}
const RATE = 20;
function swayTable(trees, G, dur) {
  const n = Math.ceil(dur * RATE) + 2,
    list = [];
  for (const t of trees) {
    t.slot = list.length;
    list.push(t);
  }
  const out = new Float32Array(Math.max(1, list.length) * n * 4),
    sub = 3,
    dt = 1 / (RATE * sub);
  list.forEach((t, i) => {
    const mine = G.map((g) => {
      const dx = t.x - g.p[0],
        dz = t.z - g.p[2],
        d = Math.hypot(dx, dz) || 1;
      const k = (g.s / 16) * Math.exp(-Math.max(0, d - g.r) / (g.r * 2.2));
      return { t: g.t + Math.max(0, d - g.r) / 60, d: g.d + 0.3, k, x: dx / d, z: dz / d };
    }).filter((g) => g.k > 0.03);
    const hz = Math.min(1.6, Math.max(0.65, 7.5 / Math.max(t.h, 2))) * (0.9 + 0.2 * t.tint),
      w = hz * 6.283,
      zeta = 0.26;
    let x = 0,
      z = 0,
      vx = 0,
      vz = 0,
      fl = 0;
    for (let s = 0; s < n; s++) {
      out.set([x, -0.25 * Math.hypot(x, z), z, fl], (i * n + s) * 4);
      for (let q = 0; q < sub; q++) {
        const tt = s / RATE + q * dt;
        let fx = 0,
          fz = 0,
          e = 0;
        for (const g of mine) {
          const u = tt - g.t;
          if (u < 0 || u > g.d * 3) continue;
          const env = Math.min(1, u / 0.2) * Math.exp(-Math.max(0, u - g.d * 0.6) / (g.d * 0.5));
          const a = g.k * env;
          fx += g.x * a;
          fz += g.z * a;
          e += a;
        }
        const A = 0.14,
          fm = Math.hypot(fx, fz) || 1,
          fk = (Math.tanh(fm * 1.3) * A) / fm;
        const tx = fx * fk,
          tz = fz * fk;
        vx += (w * w * (tx - x) - 2 * zeta * w * vx) * dt;
        vz += (w * w * (tz - z) - 2 * zeta * w * vz) * dt;
        x += vx * dt;
        z += vz * dt;
        fl += (Math.min(1.3, e * 1.8) - fl) * Math.min(1, dt * (e * 1.8 > fl ? 6 : 1.3));
      }
    }
  });
  return { out, n, count: list.length };
}

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function cluster(geo, idx, nv, cell) {
  const map = new Map(),
    acc = [],
    id = new Int32Array(nv).fill(-1);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 16,
      b = idx[k + 1] * 16,
      c = idx[k + 2] * 16;
    const x = (geo[a] + geo[b] + geo[c]) / 3,
      y = (geo[a + 1] + geo[b + 1] + geo[c + 1]) / 3,
      z = (geo[a + 2] + geo[b + 2] + geo[c + 2]) / 3;
    let nx = geo[a + 4] + geo[b + 4] + geo[c + 4],
      ny = geo[a + 5] + geo[b + 5] + geo[c + 5],
      nz = geo[a + 6] + geo[b + 6] + geo[c + 6];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const leaf = geo[a + 9],
      wrap = leaf === 1 ? 0.6 : leaf === 3 ? 0.3 : 0;
    const bin = (Math.floor((Math.atan2(nz, nx) / 6.2832 + 1) * 6) % 6) + 6 * (ny > 0.6 ? 2 : ny < -0.3 ? 0 : 1);
    const key =
      ((((geo[a + 3] * 64 + Math.floor(x / cell) + 32) * 64 + Math.floor(y / cell) + 8) * 64 +
        Math.floor(z / cell) +
        32) *
        32 +
        bin) *
        4 +
      leaf;
    let q = map.get(key);
    if (q === undefined) {
      q = acc.length / 9;
      map.set(key, q);
      acc.push(0, 0, 0, geo[a + 3], 0, 0, 0, wrap, 0);
    }
    const o = q * 9;
    acc[o] += x;
    acc[o + 1] += y;
    acc[o + 2] += z;
    acc[o + 4] += nx;
    acc[o + 5] += ny;
    acc[o + 6] += nz;
    acc[o + 8]++;
    for (let j = 0; j < 3; j++) if (id[idx[k + j]] < 0) id[idx[k + j]] = q;
  }
  const n = acc.length / 9,
    out = new Float32Array(n * 8);
  for (let q = 0; q < n; q++) {
    const o = q * 9,
      w = acc[o + 8],
      l = Math.hypot(acc[o + 4], acc[o + 5], acc[o + 6]) || 1;
    out.set(
      [
        acc[o] / w,
        acc[o + 1] / w,
        acc[o + 2] / w,
        acc[o + 3],
        acc[o + 4] / l,
        acc[o + 5] / l,
        acc[o + 6] / l,
        acc[o + 7],
      ],
      q * 8,
    );
  }
  for (let v = 0; v < nv; v++) geo[v * 16 + 7] = Math.max(0, id[v]);
  return out;
}

export async function createNearTrees(E, film, cfg, cast, pre = null) {
  const g = E.g,
    dev = E.device,
    t0 = performance.now(),
    W = E.W,
    dur = E.duration || 30;
  const state = stateOf(E, film);
  const light = E.wgsl('light'),
    cached = !cfg.exact && SH.canCache(light);
  let P,
    trees,
    t1,
    items,
    groups,
    bGeo,
    bT,
    bS,
    bG,
    I,
    bI,
    CL,
    NC,
    C,
    N,
    Gs,
    SW,
    own = [];
  const keep = (r) => (own.push(r), r),
    sbo = (a) => keep(g.sbo(a.byteLength, a));
  if (pre?.nt && cached) {
    P = pre.P;
    trees = pre.trees;
    t1 = performance.now();
    if (!trees.length) return { stats: { trees: 0 }, trees, update() {}, dispose() {} };
    items = pre.nt.items;
    groups = pre.nt.groups;
    CL = pre.nt.CL;
    NC = CL.length / 8;
    N = items.length;
    const TD = new Float32Array(N * 12);
    Gs = gusts(E, film, state, dur);
    SW = swayTable(items, Gs, dur);
    items.forEach((t, i) =>
      TD.set([t.x, t.y, t.z, t.h, t.R, t.flex, t.kind, t.tone, t.scorch, t.tint, t.arm, 0], i * 12),
    );
    bGeo = sbo(pre.nt.geo);
    bT = sbo(TD);
    bS = sbo(SW.out);
    bG = sbo(pre.nt.decals);
    I = pre.nt.I;
    bI = keep(g.buf(I.byteLength, GPUBufferUsage.INDEX, I));
    C = pre.nt.cv;
  } else {
    P = place(W, film.planted || film, state, { ...cfg, duration: dur, seed: (E.seed || 1) + 4 });
    trees = P.trees;
    t1 = performance.now();
    if (!trees.length) return { stats: { trees: 0 }, trees, update() {}, dispose() {} };
    const set = treeSet();
    const Hg = W.ground ? (x, z) => W.ground(x, z) : (x, z) => W.height(x, z);
    const R = rng(77),
      decals = [],
      geo = [],
      idx = [],
      cv = [];
    items = [];
    groups = [];
    const both = (a) => {
      const e = idx.length;
      for (let k = a; k < e; k += 3) idx.push(idx[k], idx[k + 2], idx[k + 1]);
    };
    let nv = 0;
    const vert = (x, y, z, i, nx, ny, nz, a, b, c, d, rx = 0, rz = 0) => {
      geo.push(x, y, z, i, nx, ny, nz, 0, a, b, c, d, rx, rz, 0, 0);
      return nv++;
    };
    const put = (it, M, lod = 0) => {
      const i = items.length;
      items.push(it);
      const L = M.levels[lod],
        p = L.positions,
        n = L.normals,
        A = L.attrs,
        c = Math.cos(it.yaw),
        s = Math.sin(it.yaw),
        w = it.h * it.wid,
        base = nv;
      for (let v = 0, k = p.length / 3; v < k; v++) {
        const x = p[v * 3],
          y = p[v * 3 + 1],
          z = p[v * 3 + 2],
          ax = M.axis[Math.max(0, Math.min(10, Math.round(y * 10)))];
        let X = (c * x - s * z) * w,
          Y = y * it.h,
          Z = (s * x + c * z) * w;
        const rx = x - ax[0],
          rz = z - ax[1];
        if (it.grip && y < 0.07) {
          const q = Math.min(1, Math.hypot(x, z) / 0.07) * Math.min(1, (0.07 - y) / 0.06);
          Y += Math.max(-1.2, Math.min(1.2, Hg(it.x + X, it.z + Z) - it.y - 0.1)) * q;
        }
        const a = n[v * 3] / it.wid,
          b = n[v * 3 + 2] / it.wid;
        vert(
          X,
          Y,
          Z,
          i,
          c * a - s * b,
          n[v * 3 + 1],
          s * a + c * b,
          A[v * 4],
          A[v * 4 + 1],
          A[v * 4 + 2],
          A[v * 4 + 3],
          (c * rx - s * rz) * it.wid,
          (s * rx + c * rz) * it.wid,
        );
      }
      for (let k = 0; k < L.indices.length; k++) idx.push(base + L.indices[k]);
      if (it.grip) {
        const S = M.levels[1];
        for (let k = 0; k < S.indices.length; k++) {
          const v = S.indices[k] * 3,
            x = S.positions[v],
            z = S.positions[v + 2];
          cv.push(it.x + (c * x - s * z) * w, it.y + S.positions[v + 1] * it.h, it.z + (s * x + c * z) * w, 1);
        }
      }
      return i;
    };
    for (const t of trees) {
      const M = set[t.sp],
        e = 0.6,
        g0 = idx.length;
      t.y =
        Math.min(Hg(t.x, t.z), (Hg(t.x + e, t.z) + Hg(t.x - e, t.z) + Hg(t.x, t.z + e) + Hg(t.x, t.z - e)) / 4) - 0.1;
      const dead = M.kind === 'snag',
        burnt = !!t.burnt;
      t.kind = M.kind;
      t.r = M.radius * t.h * t.wid * 0.8;
      put(
        {
          x: t.x,
          y: t.y,
          z: t.z,
          h: t.h,
          yaw: t.yaw,
          wid: t.wid,
          tint: t.tint,
          R: M.radius * t.wid * 0.8,
          flex: dead ? 0.25 : t.flex,
          kind: dead ? 1 : 0,
          tone: t.tint,
          scorch: burnt && !dead ? 0.9 : dead ? 0.3 : 0.08,
          arm: cfg.arm,
          grip: true,
          src: t,
        },
        M,
      );
      t.slot = items.length - 1;
      t.cut = idx.length - g0;
      const tr = M.trunk * t.h * t.wid,
        sx = (Hg(t.x + 2, t.z) - Hg(t.x - 2, t.z)) / 4,
        sz = (Hg(t.x, t.z + 2) - Hg(t.x, t.z - 2)) / 4;
      decals.push(t.x, t.y + 0.1, t.z, Math.max(2.4, Math.min(3.8, t.r * 1.6)), sx, sz, tr, dead ? 0.4 : 1);
      const gi = items.length;
      items.push({ x: t.x, y: t.y, z: t.z, h: 1, tint: R(), R: 1, flex: 0, kind: 3, tone: 0.5, scorch: 0, arm: 0 });
      const NA = 14,
        NR = 4,
        mr = 1.1 + t.h * 0.08,
        ph = R() * 6,
        b0 = nv,
        o0 = idx.length;
      for (let j = 0; j <= NR; j++)
        for (let k = 0; k < NA; k++) {
          const a = (k / NA) * 6.2832,
            u = j / NR,
            rr =
              (tr * 0.7 + (mr - tr * 0.7) * u) *
              (1 + u * (0.25 * Math.sin(a * 3 + ph) + 0.15 * Math.sin(a * 5 + ph * 2)));
          const X = Math.cos(a) * rr,
            Z = Math.sin(a) * rr,
            lift = 0.32 * (1 - u) * (1 - u) - 0.12 * u * u;
          const Y = Math.max(-1, Math.min(1, Hg(t.x + X, t.z + Z) - t.y)) + lift;
          vert(
            X,
            Y,
            Z,
            gi,
            Math.cos(a) * 0.5 * (1 - u * 0.5) - sx,
            1,
            Math.sin(a) * 0.5 * (1 - u * 0.5) - sz,
            0.25 + 0.6 * u,
            2,
            dead ? 0.3 : 1,
            0,
          );
        }
      for (let j = 0; j < NR; j++)
        for (let k = 0; k < NA; k++) {
          const a = b0 + j * NA + k,
            b = b0 + j * NA + ((k + 1) % NA);
          idx.push(a, b, a + NA, b, b + NA, a + NA);
        }
      for (let k = 0; k < 14; k++) {
        const a = R() * 6.283,
          d = 0.5 + R() * 2.2,
          X = Math.cos(a) * d,
          Z = Math.sin(a) * d,
          bb = R() * 6.283,
          l = 0.3 + R() * 0.7,
          w = 0.025 + R() * 0.03;
        const dx = Math.cos(bb) * l,
          dz = Math.sin(bb) * l,
          y1 = Hg(t.x + X, t.z + Z) - t.y + 0.08,
          y2 = Hg(t.x + X + dx, t.z + Z + dz) - t.y + 0.08,
          ox = (-dz / l) * w,
          oz = (dx / l) * w;
        const q0 = vert(X + ox, y1, Z + oz, gi, ox / w, 0.3, oz / w, 0.6, 0, 0.5, 0.5),
          q1 = vert(X - ox, y1, Z - oz, gi, -ox / w, 0.3, -oz / w, 0.6, 0, 0.5, 0.5),
          q2 = vert(X, y1 + w * 1.5, Z, gi, 0, 1, 0, 0.8, 0, 0.5, 0.5),
          q3 = vert(X + dx, y2, Z + dz, gi, 0, 1, 0, 0.7, 0, 0.5, 0.5);
        idx.push(q0, q2, q3, q2, q1, q3, q1, q0, q3);
      }
      both(o0);
      const close = () =>
        groups.push({
          x: t.x,
          y: t.y + t.h * 0.5,
          z: t.z,
          r: Math.max(t.h * 0.8, 9),
          h: t.h,
          a: g0,
          n: idx.length - g0,
          d: 0,
          px: 0,
          a0: g0,
          n0: idx.length - g0,
          cut: t.cut,
        });
      if (burnt) {
        close();
        continue;
      }
      for (let k = 0; k < (dead ? 3 : cfg.grass); k++) {
        const a = R() * 6.283,
          d = 0.7 + R() * 2.6,
          x = t.x + Math.cos(a) * d,
          z = t.z + Math.sin(a) * d,
          h = 0.25 + R() * 0.3,
          i = items.length;
        items.push({
          x,
          y: Hg(x, z) - 0.05,
          z,
          h,
          tint: R(),
          R: 1,
          flex: 1.0,
          kind: 4,
          tone: 0.5,
          scorch: 0,
          arm: 0.3,
        });
        for (let q = 0; q < 22; q++) {
          const aa = R() * 6.283,
            o = 0.5 + R() * 1.0,
            l = h * (0.5 + 0.6 * R()),
            c = Math.cos(aa),
            s = Math.sin(aa),
            w = 0.025,
            r0 = R() * 0.15 * h * 2,
            tn = R();
          const v0 = vert(c * r0 - s * w, 0, s * r0 + c * w, i, c, 1, s, 0.4, 3, tn, 0),
            v1 = vert(c * r0 + s * w, 0, s * r0 - c * w, i, c, 1, s, 0.4, 3, tn, 0),
            v2 = vert(c * (r0 + o * l), l, s * (r0 + o * l), i, c, 1, s, 1, 3, tn, 1);
          idx.push(v0, v1, v2, v0, v2, v1);
        }
      }
      if (!dead)
        for (let k = 0; k < cfg.scrubN; k++) {
          const a = R() * 6.283,
            d = 1.2 + R() * 2.8,
            x = t.x + Math.cos(a) * d,
            z = t.z + Math.sin(a) * d;
          put(
            {
              x,
              y: Hg(x, z) - 0.08,
              z,
              h: 0.4 + R() * 0.45,
              yaw: R() * 6.283,
              wid: 1,
              tint: R(),
              R: 1,
              flex: 0.8,
              kind: 2,
              tone: R(),
              scorch: 0.1,
              arm: 0.3,
            },
            set[6 + (k % 2)],
            1,
          );
        }
      close();
    }
    N = items.length;
    const TD = new Float32Array(N * 12);
    Gs = gusts(E, film, state, dur);
    SW = swayTable(items, Gs, dur);
    items.forEach((t, i) =>
      TD.set([t.x, t.y, t.z, t.h, t.R, t.flex, t.kind, t.tone, t.scorch, t.tint, t.arm, 0], i * 12),
    );
    CL = cached ? cluster(geo, idx, nv, cfg.cell || 0.8) : new Float32Array(8);
    NC = CL.length / 8;
    bGeo = sbo(Float32Array.from(geo));
    bT = sbo(TD);
    bS = sbo(SW.out);
    bG = sbo(Float32Array.from(decals));
    I = Uint32Array.from(idx);
    bI = keep(g.buf(I.byteLength, GPUBufferUsage.INDEX, I));
    C = Float32Array.from(cv);
  }
  const decalsLen = (bG.size / 4) | 0;
  const U = new Float32Array(16),
    bU = keep(g.ubo(64));
  const bind = { nt_u: bU, nt_t: bT, nt_geo: bGeo, nt_sway: bS, nt_g: bG };
  let pC = null,
    gC = null,
    pK = null,
    gK = null,
    bK = null;
  if (cached) {
    bind.nt_cl = sbo(CL);
    bind.nt_lo = keep(g.sbo(NC * 64));
    pC = await E.compute('neartrees/probe', light + SH.probe(cfg));
    gC = pC.bind(bind);
    bK = keep(g.sbo(I.byteLength, I, GPUBufferUsage.INDEX));
    const [pk, pb] = await Promise.all([
      E.surface('neartrees/close', light + SH.fast(cfg, true), { cull: 'back' }),
      E.compute('neartrees/cut', E.wgsl() + SH.bake(cfg, I.length / 3)),
    ]);
    pK = pk;
    gK = pk.bind(bind);
    g.dispatch(pb, { ...bind, nt_ix: bK }, Math.ceil(I.length / 3 / 64));
  }
  const mul = { srcFactor: 'zero', dstFactor: 'src' },
    keepA = { srcFactor: 'zero', dstFactor: 'one' };
  const sh = g.named.b_sh,
    sv = g.named.b_sv;
  const [pN, pD, pS] = await Promise.all([
    E.surface('neartrees/draw', light + (cached ? SH.fast(cfg, false) : SH.mesh(cfg)), { cull: 'back' }),
    E.render('neartrees/soil', E.wgsl() + SH.DECAL, {
      depth: false,
      targets: [{ format: 'rgba16float', blend: { color: mul, alpha: keepA } }],
    }),
    cfg.shadows && sh && sv ? g.render('neartrees/shadow', SH.CAST2, { targets: null }) : null,
  ]);
  if (pS) {
    const bC = g.sbo(C.byteLength, C),
      bg = pS.bind({ nt_sv: sv, nt_cp: bC });
    g.run((e) => {
      const rp = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: sh.view, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      rp.setPipeline(pS.pipe);
      rp.setBindGroup(0, bg);
      rp.draw(C.length / 4);
      rp.end();
    });
  } else if (cast) {
    const n = Math.min(CAP, C.length / 4);
    dev.queue.writeBuffer(cast.P, 0, C, 0, n * 4);
    cast.n = n;
  }
  const gN = pN.bind(bind);
  const vis = [];
  const pick = (cam) => {
    vis.length = 0;
    if (!cam) {
      vis.push(...groups);
      return;
    }
    const kx = Math.hypot(1, cam.tx),
      ky = Math.hypot(1, cam.ty);
    for (const G of groups) {
      const x = G.x - cam.eye[0],
        y = G.y - cam.eye[1],
        z = G.z - cam.eye[2],
        d = x * cam.f[0] + y * cam.f[1] + z * cam.f[2];
      if (d < -G.r) continue;
      const sx = Math.abs(x * cam.r[0] + y * cam.r[1] + z * cam.r[2]) / cam.tx,
        sy = Math.abs(x * cam.u[0] + y * cam.u[1] + z * cam.u[2]) / cam.ty;
      if (sx - d * cam.tx > G.r * kx || sy - d * cam.ty > G.r * ky) continue;
      G.d = d;
      G.px = (G.h / Math.max(d, 0.1) / cam.ty) * ((E.T?.h || 1080) * 0.5);
      vis.push(G);
    }
    vis.sort((a, b) => a.d - b.d);
  };
  const wind = W.wind || [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]) || 1;
  let gD = null,
    bound = null;
  const passes = [
    E.pass({
      stage: 'light',
      name: 'neartrees/probe',
      order: 60,
      run(enc, f) {
        pick(f?.cam);
        if (!pC || !vis.length) return;
        const p = enc.beginComputePass();
        p.setPipeline(pC.pipe);
        p.setBindGroup(0, gC);
        p.dispatchWorkgroups(Math.ceil(NC / 64));
        p.end();
      },
    }),
    E.draw({
      stage: 'opaque',
      name: 'neartrees/draw',
      order: 12,
      draw(rp) {
        if (!vis.length) return;
        rp.setPipeline(pN.pipe);
        rp.setBindGroup(0, gN);
        rp.setIndexBuffer(bK || bI, 'uint32');
        if (!bK) {
          for (const G of vis) rp.drawIndexed(G.n, 1, G.a);
          return;
        }
        const far = 95,
          near = cfg.closePx || 700;
        let any = false,
          low = false;
        for (const G of vis) {
          if (G.px > near) any = true;
          else if (G.px < far) low = true;
          else rp.drawIndexed(G.n, 1, G.a);
        }
        if (low) {
          rp.setIndexBuffer(bI, 'uint32');
          for (const G of vis) if (G.px < far) rp.drawIndexed(G.n, 1, G.a);
        }
        if (any) {
          rp.setPipeline(pK.pipe);
          rp.setBindGroup(0, gK);
          rp.setIndexBuffer(bI, 'uint32');
          for (const G of vis) if (G.px > near) rp.drawIndexed(G.n, 1, G.a);
        }
      },
    }),
    E.pass({
      stage: 'postOpaque',
      name: 'neartrees/soil',
      order: 0,
      run(enc) {
        const T = E.T;
        if (!T?.hdr || !T.depth || cfg.decal <= 0) return;
        if (bound !== T.depth) {
          gD = pD.bind({ ...bind, nt_z: T.depth });
          bound = T.depth;
        }
        const rp = enc.beginRenderPass({ colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }] });
        rp.setPipeline(pD.pipe);
        rp.setBindGroup(0, gD);
        rp.draw(6, trees.length);
        rp.end();
      },
    }),
  ];
  let last = -1;
  const stats = {
    trees: trees.length,
    tris: I.length / 3,
    probes: cached ? NC : 0,
    placeMs: Math.round(t1 - t0),
    ms: Math.round(performance.now() - t0),
  };
  I = C = CL = null;
  return {
    inner: {
      trees,
      views: P.views,
      bind,
      U,
      _pre: pre,
      skip(on) {
        for (const G of groups) {
          const c = on ? G.cut : 0;
          G.a = G.a0 + c;
          G.n = G.n0 - c;
        }
      },
    },
    cfg,
    stats,
    trees,
    cands: P.cands,
    sway: SW,
    gusts: Gs,
    passes,
    update(f) {
      const pr = f.params || {},
        q = (k) => pr['neartrees.' + k] ?? 1;
      for (const p of passes) p.enabled = q('show') > 0.5;
      const t = f.t,
        pt = f.continuous && last >= 0 ? last : t;
      last = t;
      U.set([
        N,
        t,
        pt,
        cfg.wash * q('wash'),
        cfg.sun * q('sun'),
        SW.n,
        RATE,
        cfg.rag,
        wind[0] / wl,
        wind[1] / wl,
        cfg.wind,
        NC,
        0,
        cfg.decal,
        cfg.sat,
        0,
      ]);
      dev.queue.writeBuffer(bU, 0, U);
    },
    dispose() {
      for (const r of own) r.destroy();
    },
  };
}
