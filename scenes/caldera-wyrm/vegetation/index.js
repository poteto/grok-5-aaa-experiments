import { buildModels } from './model.js';
import { place, bodySize, survey } from './place.js';
import * as VD from './detail.js';
import * as SH from './shaders.js';
import { scheduleForest } from './early.js';
import * as OP from './offpath.js';
import { worldTake } from '../fast/world/pool.js';
import { queueStateJob, takeStateJob } from '../fast/world/start.js';

export const CONFIG = {
  scale: 1.0,
  density: 1.5,
  cover: 0.02,
  spacing: 5.5,
  treeLine: 420,
  maxSlope: 0.85,
  maxTrees: 100000,
  groves: 6,
  heroH: 9,
  stageR: 90,
  offPath: 2600,
  offMax: 40000,
  forestOnly: false,
  nearPx: 60,
  fullPx: 240,
  maxChunks: 900,
  minPx: 2.5,
  sun: 1.25,
  amb: 3.0,
  trans: 0.3,
  warm: 0.9,
  cover0: 0.32,
  wind: 0.006,
  wash: 1.0,
  ao: 0.5,
  shadows: true,
};
export const objects = [{ id: 7, name: 'vegetation', kind: 'static' }];
export const params = {
  'veg.scale': { value: CONFIG.scale, min: 0.25, max: 4 },
  'veg.detail': { value: 1, min: 0, max: 1 },
  'veg.show': { value: 1, min: 0, max: 1 },
  'veg.sun': { value: CONFIG.sun, min: 0, max: 4 },
  'veg.amb': { value: CONFIG.amb, min: 0, max: 6 },
  'veg.trans': { value: CONFIG.trans, min: 0, max: 4 },
  'veg.dyn': { value: 1, min: 0, max: 1 },
  'veg.wash': { value: CONFIG.wash, min: 0, max: 4 },
};

export function withVegetation(film, opts = {}) {
  let real = null,
    veg = null;
  return {
    ...film,
    objects: [...(film.objects || []), ...objects],
    params: { ...(film.params || {}), ...params },
    create(o) {
      real = film.create(o);
      return real;
    },
    async init(E) {
      const h = (film.init ? await film.init(E) : {}) || {};
      const cfg = { ...CONFIG, ...opts };
      if (cfg.forestOnly)
        Object.assign(cfg, {
          groves: 0,
          maxChunks: 0,
          shadows: false,
          stageR: Math.max(cfg.stageR, cfg.clearR || 110),
        });
      const cast = reserveCaster(E, cfg);
      let earlyForest = null;
      if (cfg.forestOnly && !cast && E.lightConfig?.sun) {
        const fTarget = real || E.film,
          fUse = fTarget.planted || fTarget,
          dur = E.duration || 30,
          sun = [...E.lightConfig.sun];
        const fRes = await worldTake('forest', () =>
          buildModels(sun, (S) => (S.kind === 'fir' || S.kind === 'pine' ? 2 : 1), cfg.maxLeaf || 3000),
        );
        const state = stateOf(E, fTarget);
        const views = survey(fUse, state, dur).map(({ proj, ...rest }) => rest);
        const arr3 = (v) => (v && v.length >= 3 && Number.isFinite(v[0]) ? [v[0], v[1], v[2]] : null);
        const perch =
          arr3(fUse.perch?.position) || arr3(E.W.perch?.position) || arr3(E.W.perch) || (views[0]?.P ?? [0, 0, 0]);
        const cr = fRes.cr;
        const pCfg = { ...cfg, sun, duration: dur, seed: (E.seed || 1) + 4 };
        if (cr)
          queueStateJob(
            'vegPlace',
            'vegPlaceAndReplant',
            [views, fRes.models, fRes.extraModels, cr.map, cr.base, cr.ms, pCfg, perch],
            1,
          );
        earlyForest = Promise.resolve(fRes);
      }
      return {
        ...h,
        async ready(...a) {
          if (h.ready) await h.ready(...a);
          try {
            veg = await createVegetation(E, real || E.film, cfg, cast, earlyForest);
            E.vegetation = veg;
          } catch (e) {
            console.error('vegetation failed:', e?.stack || e);
            throw e;
          } finally {
            earlyForest = null;
          }
        },
        update(f) {
          h.update?.(f);
          veg?.update(f);
        },
        stats() {
          return { ...(h.stats ? h.stats() : {}), vegetation: veg?.stats };
        },
        dispose() {
          veg?.dispose();
          h.dispose?.();
        },
      };
    },
  };
}

const CAP_P = 120000,
  CAP_C = 1500;
function reserveCaster(E, cfg) {
  if (!cfg.shadows || !E.caster || !E.g) return null;
  const P = E.g.sbo(CAP_P * 64),
    I = E.g.sbo(CAP_C * 48),
    c = { P, I, n: 0, verts: 0 };
  E.caster({
    name: 'world/vegetation',
    wgsl: SH.CAST,
    bind: { vg_cp: P, vg_ci: I },
    draw(rp) {
      if (c.n) rp.draw(c.verts, c.n);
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
  const pc = film.perch?.position || E.W.perch?.position;
  if (pc && pc.length >= 3)
    for (const g of G) if (Math.hypot(g.p[0] - pc[0], g.p[2] - pc[2]) < g.r * 1.5) g.p = [pc[0], g.p[1], pc[2]];
  return G;
}
const RATE = 20;
function swayTable(trees, G, dur) {
  const n = Math.ceil(dur * RATE) + 2,
    list = [];
  for (const t of trees) {
    if (G.some((g) => Math.hypot(t.x - g.p[0], t.z - g.p[2]) < g.r * 6 && Math.abs(t.y - g.p[1]) < 40)) {
      if (list.length < 1500) {
        t.slot = list.length;
        list.push(t);
      }
    }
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
      zeta = 0.22;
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
        fl += (Math.min(1.3, e * 1.8) - fl) * Math.min(1, dt * (e * 1.8 > fl ? 12 : 1.0));
      }
    }
  });
  return { out, n, count: list.length };
}

function swayTableFromID(ID, VDI, G, dur) {
  const n = Math.ceil(dur * RATE) + 2,
    N = (ID.length / 16) | 0,
    list = [];
  for (let i = 0; i < N; i++) {
    const o = i * 16,
      x = ID[o],
      y = ID[o + 1],
      z = ID[o + 2];
    if (G.some((g) => Math.hypot(x - g.p[0], z - g.p[2]) < g.r * 6 && Math.abs(y - g.p[1]) < 40)) {
      if (list.length < 1500) {
        const slot = list.length;
        ID[o + 15] = slot + 1;
        VDI[o + 15] = slot + 1;
        list.push({ x, y, z, h: ID[o + 3], tint: ID[o + 9] });
      }
    }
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
      zeta = 0.22;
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
        fl += (Math.min(1.3, e * 1.8) - fl) * Math.min(1, dt * (e * 1.8 > fl ? 12 : 1.0));
      }
    }
  });
  return { out, n, count: list.length };
}

export async function createVegetation(E, film, cfg, cast, earlyForest = null) {
  const g = E.g,
    dev = E.device,
    t0 = performance.now(),
    W = E.W,
    dur = E.duration || 30;
  const sun = E.lightConfig.sun;
  const fRes = earlyForest
    ? await earlyForest
    : await worldTake('forest', () =>
        buildModels(sun, (S) => (S.kind === 'fir' || S.kind === 'pine' ? 2 : 1), cfg.maxLeaf || 3000),
      );
  const { models, data, total } = fRes;
  const t1 = performance.now();
  const state = stateOf(E, film);
  const preVeg = earlyForest ? await takeStateJob('vegPlace') : null;
  let trees,
    N,
    t2,
    G,
    SW,
    VD_C,
    ID,
    VD_I,
    chunks = 0,
    nNear = 0,
    groves = [];
  if (preVeg) {
    N = preVeg.N;
    t2 = performance.now();
    if (!N) return { stats: { trees: 0 }, update() {}, dispose() {} };
    VD_C = fRes.cr ? (models.push(...fRes.extraModels), fRes.cr) : VD.crowns(models, data, total);
    ID = preVeg.ID;
    const O = preVeg.VDI;
    G = gusts(E, film, state, dur);
    SW = swayTableFromID(ID, O, G, dur);
    trees = preVeg.nearPerch || [];
    let cur = 1,
      hold = 0;
    VD_I = {
      data: O,
      stats: preVeg.vdStats,
      trees,
      set(dev_, buf, v) {
        const want = v > 0.5 ? 1 : 0;
        if (want !== cur) {
          cur = want;
          dev_.queue.writeBuffer(buf, 0, want ? O : ID);
          hold = 3;
        }
        if (hold > 0) {
          hold--;
          return true;
        }
        return false;
      },
    };
  } else {
    const P = place(W, film.planted || film, state, models, { ...cfg, sun, duration: dur, seed: (E.seed || 1) + 4 });
    trees = P.trees;
    N = trees.length;
    t2 = performance.now();
    groves = P.groves;
    if (!N) return { stats: { trees: 0 }, update() {}, dispose() {} };
    G = gusts(E, film, state, dur);
    SW = swayTable(trees, G, dur);
    VD_C = fRes.cr ? (models.push(...fRes.extraModels), fRes.cr) : VD.crowns(models, data, total);
    const VD_P = VD.replant(W, P, models, VD_C, { ...cfg, sun, seed: (E.seed || 1) + 4 }, film);
    const yaw = (t) => (t.turn * Math.PI) / 2 + t.jit;
    const cand = [];
    const kv = P.views.filter((v, i) => i % 2 === 0);
    for (const t of trees) {
      if (!t.hero) continue;
      let best = 0;
      const c = [t.x, t.y + t.h * 0.5, t.z];
      for (const v of kv) {
        const q = v.proj(c);
        if (q[2] < 2 || Math.abs(q[0]) > 1.15 || Math.abs(q[1]) > 1.3) continue;
        best = Math.max(best, (t.h / (q[2] * v.ty * 2)) * 1080);
      }
      if (best > cfg.nearPx) cand.push({ t, best: best * (t.kind === 'shrub' ? 0.5 : 1) });
    }
    cand.sort((a, b) => b.best - a.best);
    for (const { t } of cand) {
      const nc = Math.ceil(models[t.m].count / SH.CHUNK);
      if (chunks + nc > cfg.maxChunks) continue;
      chunks += nc;
      t.heroI = ++nNear;
    }
    ID = new Float32Array(N * 16);
    trees.forEach((t, i) => {
      const a = yaw(t);
      ID.set(
        [
          t.x,
          t.y,
          t.z,
          t.h,
          Math.cos(a),
          Math.sin(a),
          t.w,
          t.m,
          t.turn,
          t.tint,
          t.shade,
          t.crowd,
          t.lean[0],
          t.lean[1],
          t.dry,
          (t.slot ?? -1) + 1 + 4096 * (t.heroI || 0),
        ],
        i * 16,
      );
    });
    VD_I = VD.instances(VD_P, ID);
  }
  const { NA, NE, TILE, ELEV } = SH,
    per = NA * NE;
  const MD = new Float32Array(models.length * 20),
    kinds = ['fir', 'pine', 'young', 'krummholz', 'snag', 'shrub'];
  models.forEach((m, i) => {
    const cy = (1 + m.y0) / 2,
      hh = (1 - m.y0) / 2 + 0.02,
      hw = m.radius + 0.02,
      el = ELEV[1];
    m.ext = [hw, Math.max(hh, hh * Math.cos(el) + hw * Math.sin(el) * 0.8), cy, Math.hypot(hw, hh)];
    MD.set(
      [
        m.first,
        m.count,
        m.radius,
        m.look.flex,
        ...m.ext,
        ...m.look.col,
        kinds.indexOf(m.kind),
        ...m.look.bark,
        0,
        ...(m.vd || [0, 0, 0, 0]),
      ],
      i * 20,
    );
  });
  const yaw = (t) => (t.turn * Math.PI) / 2 + t.jit;
  const cols = 32,
    jobs = [];
  models.forEach((m, i) => {
    for (let j = 0; j < per; j++) {
      const az = ((j % NA) / NA) * Math.PI * 2,
        el = ELEV[Math.floor(j / NA)],
        k = i * per + j;
      jobs.push({
        m: i,
        d: [
          Math.cos(el) * Math.cos(az),
          Math.sin(el),
          Math.cos(el) * Math.sin(az),
          i,
          1,
          0,
          1,
          -1,
          -9,
          9,
          k % cols,
          Math.floor(k / cols),
          ...m.ext,
        ],
      });
    }
  });
  const own = [];
  const keep = (r) => (own.push(r), r);
  const bPrim = g.sbo(VD_C.data.byteLength, VD_C.data),
    bMod = keep(g.sbo(MD.byteLength, MD)),
    bIns = keep(g.sbo(ID.byteLength, VD_I.data)),
    bSway = keep(g.sbo(SW.out.byteLength, SW.out));
  keep(bPrim);
  const D = { ...OP.DYN };
  for (const k in D) if (cfg[k] !== undefined) D[k] = cfg[k];
  const cap = Math.max(4, chunks + D.dynChunks);
  const bChk = keep(g.sbo(cap * 8));
  const bVis = keep(g.sbo(N * 144)),
    bLc = keep(g.sbo(N * 48));
  const args = new Uint32Array(OP.HEAD / 4);
  args.set([6, 0, 0, 0, SH.CHUNK * 6, 0, 0, 0]);
  const bArg = keep(g.sbo(OP.argBytes(N), args, GPUBufferUsage.INDIRECT)),
    bArg0 = keep(g.buf(OP.HEAD, GPUBufferUsage.COPY_SRC, args));
  const U = new Float32Array(28),
    bU = keep(g.ubo(112));
  let dynOn = false;
  let tick = 0;
  if (cast && total <= CAP_P) {
    dev.queue.writeBuffer(cast.P, 0, data);
    const pc = film.perch?.position || W.perch?.position || [0, 0, 0],
      L = [];
    const stride = 4;
    let mx = 0;
    for (const t of trees) {
      if (L.length / 12 >= CAP_C) break;
      if (Math.hypot(t.x - pc[0], t.z - pc[2]) > 240 || (t.kind === 'shrub' && t.h < 1)) continue;
      const m = models[t.m],
        a = yaw(t),
        c = Math.floor(m.count / stride);
      mx = Math.max(mx, c);
      L.push(t.x, t.y, t.z, t.h, Math.cos(a), Math.sin(a), t.w, 0, m.first, c, stride, 0);
    }
    if (L.length) {
      dev.queue.writeBuffer(cast.I, 0, new Float32Array(L));
      cast.n = L.length / 12;
      cast.verts = mx * 6;
    }
  }
  const [pSel, pBake, pRes, pCull, pFar, pNear] = await Promise.all([
    g.compute('veg/select', SH.SELECT),
    g.render('veg/bake', SH.BAKE, { targets: ['rgba8unorm', 'rgba8unorm'] }),
    g.compute('veg/resolve', SH.RESOLVE),
    E.compute('veg/cull', E.wgsl('light') + SH.CULL),
    E.surface('veg/far', E.wgsl() + SH.FAR),
    E.surface('veg/near', E.wgsl() + SH.NEAR),
  ]);
  const bake = (list, nc, tile) => {
    const BR = 2,
      rows = Math.max(BR, Math.ceil(list.length / nc / BR) * BR),
      AW = nc * tile,
      AH = rows * tile,
      mips = 7;
    const ta = keep(g.tex(AW, AH, 'rgba8unorm', { mips })),
      tb = keep(g.tex(AW, AH, 'rgba8unorm', { mips }));
    if (!list.length) return [ta, tb];
    const J = new Float32Array(list.length * 16);
    list.forEach((j, i) => J.set(j.d, i * 16));
    const bj = g.sbo(J.byteLength, J),
      S2 = tile * 2;
    const sa = g.tex(AW * 2, BR * S2, 'rgba8unorm', { render: 1 }),
      sb = g.tex(AW * 2, BR * S2, 'rgba8unorm', { render: 1 }),
      sd = g.tex(AW * 2, BR * S2, 'depth32float');
    const tmp = [sa, sb, sd, bj];
    for (let r = 0; r < rows; r += BR) {
      const bu = g.ubo(16),
        ru = g.ubo(16);
      tmp.push(bu, ru);
      dev.queue.writeBuffer(bu, 0, new Float32Array([nc, BR, S2, r]));
      dev.queue.writeBuffer(ru, 0, new Float32Array([r * tile, 0, 0, 0]));
      const bb = pBake.bind({ vg_prim: bPrim, vg_mod: bMod, vg_bu: bu, vg_job: bj }),
        rb = pRes.bind({ sa, sb, da: ta, db: tb, vg_ru: ru });
      g.run((e) => {
        const ca = (t) => ({ view: t.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
        const rp = e.beginRenderPass({
          colorAttachments: [ca(sa), ca(sb)],
          depthStencilAttachment: { view: sd.view, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' },
        });
        rp.setPipeline(pBake.pipe);
        rp.setBindGroup(0, bb);
        const i1 = Math.min(list.length, (r + BR) * nc);
        for (let i = r * nc; i < i1;) {
          let j = i + 1;
          while (j < i1 && list[j].m === list[i].m) j++;
          rp.draw(models[list[i].m].count * 6, j - i, 0, i);
          i = j;
        }
        rp.end();
        const cp = e.beginComputePass();
        g.disp(cp, pRes, rb, AW, BR * tile);
        cp.end();
      });
    }
    g.mips(ta);
    g.mips(tb);
    for (const t of tmp) t.destroy();
    return [ta, tb];
  };
  const [ta, tb] = bake(jobs, cols, TILE);
  const bind = {
    vg_u: bU,
    vg_mod: bMod,
    vg_ins: bIns,
    vg_vis: bVis,
    vg_arg: bArg,
    vg_sway: bSway,
    vg_chk: bChk,
    vg_lc: bLc,
    vg_prim: bPrim,
    vg_ta: ta,
    vg_tb: tb,
  };
  const bC = pCull.bind(bind),
    bF = pFar.bind(bind),
    bN = pNear.bind(bind),
    bS = pSel.bind(bind);
  const wind = W.wind || [0.8, 0.6],
    wl = Math.hypot(wind[0], wind[1]) || 1;
  const cull = E.pass({
    stage: 'light',
    name: 'veg/cull',
    order: 50,
    run(enc) {
      enc.copyBufferToBuffer(bArg0, 0, bArg, 0, dynOn ? OP.HEAD : 32);
      const p = enc.beginComputePass();
      p.setPipeline(pCull.pipe);
      p.setBindGroup(0, bC);
      p.dispatchWorkgroups(Math.ceil(N / 64));
      if (dynOn) {
        p.setPipeline(pSel.pipe);
        p.setBindGroup(0, bS);
        p.dispatchWorkgroups(1);
      }
      p.end();
    },
  });
  const draw = E.draw({
    stage: 'opaque',
    name: 'veg/draw',
    order: 12,
    draw(rp) {
      if (nNear || dynOn) {
        rp.setPipeline(pNear.pipe);
        rp.setBindGroup(0, bN);
        rp.drawIndirect(bArg, 16);
      }
      rp.setPipeline(pFar.pipe);
      rp.setBindGroup(0, bF);
      rp.drawIndirect(bArg, 0);
    },
  });
  const order = scheduleForest(E, cull, draw, [ID, VD_I.data], models);
  let last = -1;
  const stats = {
    trees: N,
    models: models.length,
    prims: total,
    groves: groves.length,
    swaying: SW.count,
    near: nNear,
    growMs: Math.round(t1 - t0),
    placeMs: Math.round(t2 - t1),
    ms: Math.round(performance.now() - t0),
  };
  return {
    cfg,
    dyn: D,
    stats,
    trees,
    groves,
    models,
    bArg,
    bVis,
    sway: SW,
    gusts: G,
    detail: VD_I,
    update(f) {
      const pr = f.params || {},
        q = (k, d) => {
          const v = pr['veg.' + k];
          return v === undefined || v === params['veg.' + k].value ? d : v;
        };
      const show = q('show', 1) > 0.5;
      cull.enabled = show;
      draw.enabled = show;
      const t = f.t,
        pt = f.continuous && last >= 0 ? last : t;
      last = t;
      U.set([
        N,
        cfg.nearPx,
        t,
        pt,
        q('sun', cfg.sun),
        q('amb', cfg.amb),
        q('trans', cfg.trans),
        cfg.cover0,
        SW.n,
        RATE,
        q('wash', cfg.wash),
        cols,
        wind[0] / wl,
        wind[1] / wl,
        cfg.wind,
        cfg.ao,
        cfg.minPx,
        cfg.fullPx,
        q('scale', CONFIG.scale) / CONFIG.scale,
        cfg.warm,
        tick++ % 1024,
        VD_I.set(dev, bIns, q('detail', 1)) || tick < 4 ? 1 : 0,
        0,
        0,
      ]);
      dynOn = OP.frame(D, U, cap, q('dyn', 1) > 0.5 && !D.off);
      order?.update(U[18]);
      dev.queue.writeBuffer(bU, 0, U);
    },
    unrehearse() {
      tick = 0;
      last = -1;
      g.run((e) => e.clearBuffer(bLc));
    },
    dispose() {
      for (const r of own) r.destroy();
    },
  };
}
