import * as SH from '../../neartrees/shaders.js';
import * as D from '../../treedetail/shade.js';
import { LOD_WGSL, LOD_SHOTS, LOD_MIN_PX } from '../shared.js';
import { buildKit, kitIndex, K, KB } from './kit.js';
import { buildTree, IS } from './build.js';
import { CS, gainAt } from './steady.js';
import { cutMask } from './cut.js';
import { barkSampler, WLEV, WS } from './wood.js';
import * as S from './shade.js';
import {
  FAR,
  BUCKETS,
  NLEV,
  chain,
  folLevel,
  bucketOf,
  needlesOf,
  shootsOf,
  woodLevel,
  footprint,
  inView,
  treeInView,
  schedule,
  lookup,
  onPath,
  solve,
} from './select.js';
import { sstep } from './util.js';

export const LOOK = {
  leaf: 0.97,
  sun: 0.9,
  sky: 1.02,
  fine: 1.2,
  contrast: 1.0,
  nrm: 0.8,
  widen: 0.95,
  cgain: 0.2,
  sgain: 0.22,
  fgain: 1.2,
  fsun: 0.8,
  fao: 0.95,
  g0: 0.35,
  g1: 1.75,
  tip: 0.5,
  trans: 1,
  mottle: 1,
  vary: 0.25,
  skyk: 0.2,
  ccon: 0.6,
  sgrow: 0.42,
  glow: 0.03,
  fb: 0.45,
  ab: 0.15,
};

export const COST = { fol: 1.6, wood: 1.4, fixed: 0.03, base: 0.04 };

export async function create(E, ctx, opt = {}) {
  const { cfg, X, td, recs } = ctx,
    g = E.g,
    dev = E.device,
    t0 = performance.now();
  const P = D.parts(SH, cfg),
    light = E.wgsl('light'),
    core = E.wgsl(),
    cap = core.includes('i0: vec4f');
  const pipes = Promise.all([
    E.compute('lod-trees/prep', light + S.prep(P, LOD_WGSL, cap)),
    E.surface('lod-trees/tuft', core + S.tuft(cap), { cull: 'none' }),
    E.surface('lod-trees/wood', light + S.wood(D.draw(P, cfg, false, false), LOD_WGSL), { cull: 'none' }),
  ]);
  pipes.catch(() => {});
  const W = E.W;
  const bo = { ...(opt.build || {}) };
  if (opt.shadow === false) bo.shadow = false;
  if (opt.bark === false) bo.relief = 0;
  const look = { ...LOOK, ...(opt.shadow === false ? { fine: 0, fao: 0, glow: 0 } : {}), ...opt.look };
  let stored,
    tc,
    t1,
    sched,
    best,
    trees,
    nT,
    src,
    groups,
    IN,
    CR,
    WV,
    WI,
    cut = null;
  const preLod = !opt.only && !opt.liveCut && !opt.old ? ctx.preLod : null;
  if (preLod) {
    stored = preLod.stored;
    tc = t1 = performance.now();
    sched = preLod.sched;
    best = preLod.best;
    nT = preLod.nT;
    src = preLod.src;
    groups = preLod.groups;
    IN = preLod.IN;
    CR = preLod.CR;
    WV = preLod.WV;
    WI = preLod.WI;
    trees = preLod.treeMeta.map((B, k) => ({ ...B, t: X.trees[k] }));
  } else {
    const env = {
      sun: E.lightConfig.sun,
      CL: td.inner.CL,
      cfg,
      bark: barkSampler(ctx.tex),
      ground: (x, z) => (W.ground || W.height)(x, z),
    };
    const cm = await cutMask(E, cfg, X, td, ctx.cutFile, opt.liveCut);
    cut = cm.cut;
    stored = cm.stored;
    tc = performance.now();
    const camAt = E.ctx?.camera ? (t) => E.ctx.camera(t) : null;
    const objs = X.trees.map((t, k) => {
      const M = recs[k].M,
        R = (M.radius * t.h * t.wid) / Math.max(M.top, 0.9) + 1.3;
      return {
        c: [t.x, t.y + t.h / 2, t.z],
        r: t.h * 0.8,
        near: Math.min(t.r || 2, 2.5),
        cr: R,
        col: [0.15, 0.4, 0.65, 0.9].map((u) => [t.x, t.y + t.h * u, t.z]),
      };
    });
    sched = null;
    if (camAt)
      try {
        sched = schedule(LOD_SHOTS, camAt, objs);
      } catch (e) {
        sched = null;
      }
    best = objs.map((_, k) => {
      let m = 1e9;
      if (sched) for (const s of sched) for (let i = 0; i < s.n; i++) if (s.seen[k][i]) m = Math.min(m, s.raw[k][i]);
      return m;
    });
    trees = recs.map((R, k) => {
      if (opt.only && !opt.only.includes(k)) return null;
      const Q = td.inner.groups[k],
        v0 = td.inner.I[Q.a] - R.M.I[0];
      const o = sched && best[k] > 0.06 && !bo.levels ? { ...bo, levels: [2, 3, 4] } : bo;
      return buildTree(
        R,
        X.trees[k],
        { ...env, kept: (i) => cut[Q.a + i + 1] !== cut[Q.a + i], probeOf: (v) => td.inner.G[(v0 + v) * 24 + 7] },
        o,
      );
    });
    t1 = performance.now();
    nT = 0;
    let nV = 0,
      nI = 0;
    src = 0;
    groups = [];
    trees.forEach((B, k) => {
      if (!B) return;
      const t = X.trees[k];
      Object.assign(B, objs[k], { t0: nT, g0: groups.length, t, k });
      for (const G of B.groups)
        groups.push({ c: [t.x + G.c[0], t.y + G.c[1], t.z + G.c[2]], r: G.r, t0: nT + G.t0, n: G.n, tab: G.tab });
      B.gf = groups.length;
      groups.push({ c: B.c, r: B.r, t0: nT + B.n, n: B.nf });
      nT += B.n + B.nf;
      src += B.n * K;
      for (const w of B.wood)
        if (w) {
          nV += w.V.length / WS;
          nI += w.I.length;
        }
      src += B.wood.find(Boolean).I.length / 3;
    });
    IN = new Float32Array(Math.max(1, nT) * IS);
    CR = new Float32Array(Math.max(1, nT) * CS);
    WV = new Float32Array(Math.max(1, nV) * WS);
    WI = new Uint32Array(Math.max(3, nI));
    let v0 = 0,
      i0 = 0;
    for (const B of trees) {
      if (!B) continue;
      for (let i = 0; i < B.n + B.nf; i++) B.I[i * IS + 25] += B.g0;
      IN.set(B.I, B.t0 * IS);
      CR.set(B.CR, B.t0 * CS);
      B.I = B.CR = null;
      B.lv = B.wood.map((w) => {
        if (!w) return null;
        WV.set(w.V, v0 * WS);
        for (let j = 0; j < w.I.length; j++) WI[i0 + j] = w.I[j] + v0;
        const r = { a: i0, n: w.I.length };
        v0 += w.V.length / WS;
        i0 += w.I.length;
        return r;
      });
      for (let l = B.lv.length - 2; l >= 0; l--) if (!B.lv[l]) B.lv[l] = B.lv[l + 1];
      for (let l = 1; l < B.lv.length; l++) if (!B.lv[l]) B.lv[l] = B.lv[l - 1];
      B.wood = null;
    }
  }
  const own = [];
  let bytes = 0;
  const keep = (r) => (own.push(r), (bytes += r.size || 0), r),
    sbo = (a) => keep(g.sbo(a.byteLength, a));
  const U = new Float32Array(32),
    CLs = new Float32Array(Math.max(1, groups.length) * 8),
    VIS = new Uint32Array(Math.max(4, nT));
  const bind = {
    ...td.inner.bind,
    lt_u: keep(g.ubo(128)),
    lt_in: sbo(IN),
    lt_cr: sbo(CR),
    lt_cl: keep(g.sbo(CLs.byteLength)),
    lt_vis: keep(g.sbo(VIS.byteLength)),
    lt_dyn: keep(g.sbo(Math.max(1, nT) * S.dsOf(cap) * 16)),
    lt_kit: sbo(buildKit(opt.kit)),
  };
  const KI = kitIndex(),
    bKI = keep(g.buf(KI.byteLength, GPUBufferUsage.INDEX, KI)),
    bWI = keep(g.buf(WI.byteLength, GPUBufferUsage.INDEX, WI));
  const t2 = performance.now(),
    [pP, pT, pW] = await pipes,
    t3 = performance.now();
  const gP = pP.bind(bind),
    gT = pT.bind(bind),
    gW = pW.bind({ ...bind, td_g: sbo(WV) });
  let gOld = null,
    bOld = null;
  if (opt.old) {
    gOld = pW.bind(bind);
    bOld = keep(g.buf(td.inner.I.byteLength, GPUBufferUsage.INDEX, cut));
  }
  IN = CR = WV = WI = cut = null;
  const carryK = bo.carry ?? 0.7,
    gn2 = [1, 1];
  const px = opt.nominal || 1.0,
    wk = opt.woodK || 1.0,
    sh = [1, 1];
  const costOf = (B, e) => {
    let c = (B.lv[woodLevel(B.werr, e * wk)].n / 3) * COST.wood * 1e-6;
    if (B.n) {
      if (e >= FAR[1]) c += B.nf * KB * COST.fol * 1e-6;
      else {
        chain(e, sh);
        c += shootsOf(B.n, sh[1]) * needlesOf(bucketOf(sh[0]), K) * COST.fol * 1e-6;
      }
    }
    return c;
  };
  const share = (opt.budget || 0.8) * (opt.margin || 0.9);
  const shotPx = LOD_SHOTS.map((s, si) => {
    if (opt.shotPx) return opt.shotPx[si];
    if (!sched) return px;
    const Q = sched[si],
      cap = share * ((s.ms.trees ?? 0.8) / 0.8);
    return solve(Q, px, cap, (i, tau) => {
      let c = 0,
        any = false;
      for (const B of trees)
        if (B && Q.seen[B.k][i]) {
          any = true;
          c += costOf(B, Q.tab[B.k][i] * tau) - COST.base;
        }
      return any ? c + COST.fixed : 0;
    });
  });
  const st = {
    clay: opt.clay || 0,
    old: false,
    force: -1,
    share: null,
    gs: null,
    far: null,
    px: opt.px ?? null,
    debug: 0,
  };
  const draws = [],
    wd = [],
    order = [];
  let nVis = 0;
  const stats = {
    active: true,
    sourceTris: src,
    tris: 0,
    shadowTris: 0,
    levels: new Array(NLEV).fill(0),
    clusters: 0,
    memMB: +(bytes / 1048576).toFixed(1),
    loadMs: 0,
    overflow: 0,
    shoots: 0,
    scheduled: false,
    cullMs: 0,
    cutStored: stored,
  };
  const lists = BUCKETS.map(() => []),
    farL = [];
  const view = { e: [0, 0, 0], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tx: 1, ty: 1 };
  E.lod.register('trees', {
    px,
    shading: 'map',
    shotPx,
    setPx: opt.setPx || 0,
    debug: opt.debug || 0,
    stats: () => ({ ...stats, levels: stats.levels.slice(), shotPx }),
  });
  function select(f) {
    const cam = f.cam,
      c0 = performance.now();
    view.e = cam.eye;
    view.f = cam.f;
    view.tx = cam.tx;
    view.ty = cam.ty;
    for (let i = 0; i < 3; i++) {
      view.r[i] = cam.r[i] / cam.tx;
      view.u[i] = cam.u[i] / cam.ty;
    }
    const k = E.lod.k(f),
      tau0 = E.lod.px('trees', f),
      tau = st.px ?? tau0,
      ref = tau <= LOD_MIN_PX;
    const Q = sched && sched[E.lod.shot(f)],
      on = !!Q && !st.live && onPath(Q, f.t, cam.eye, cam.ty),
      res = 1080 / (k * 2 * cam.ty);
    stats.scheduled = on;
    draws.length = 0;
    wd.length = 0;
    order.length = 0;
    farL.length = 0;
    nVis = 0;
    stats.tris = 0;
    stats.clusters = 0;
    stats.levels.fill(0);
    for (const L of lists) L.length = 0;
    for (const B of trees)
      if (B && treeInView(view, B)) {
        B.d = Math.hypot(B.c[0] - cam.eye[0], B.c[1] - cam.eye[1], B.c[2] - cam.eye[2]);
        order.push(B);
      }
    order.sort((a, b) => a.d - b.d || a.k - b.k);
    for (const B of order) {
      const live = footprint(B.d - B.near, k),
        fp = on ? lookup(Q, B.k, f.t) * res : live,
        ratio = fp / live,
        e = ref ? 0 : fp * tau;
      let lev = woodLevel(B.werr, e * wk);
      if (st.force >= 0) lev = Math.min(st.force, WLEV.length - 1);
      const w = B.lv[lev];
      wd.push(w);
      stats.tris += w.n / 3;
      stats.levels[lev] += w.n / 3;
      if (!B.n) continue;
      const fade = st.far ?? sstep(FAR[0], FAR[1], e);
      if (fade > 0) {
        const o = B.gf * 8;
        CLs[o + 4] = CLs[o + 5] = 1;
        CLs[o] = 1;
        CLs[o + 1] = 5;
        CLs[o + 2] = 1;
        CLs[o + 3] = Math.sqrt(fade);
        farL.push(groups[B.gf]);
      }
      if (fade >= 1) continue;
      for (let i = B.g0; i < B.gf; i++) {
        const G = groups[i];
        if (!inView(view, G.c, G.r + 1.2)) continue;
        const q =
          footprint(Math.hypot(G.c[0] - cam.eye[0], G.c[1] - cam.eye[1], G.c[2] - cam.eye[2]) - G.r * 0.5, k) * ratio;
        chain(ref ? 0 : q * tau, sh);
        const s = st.share ?? sh[0],
          gs = st.gs ?? sh[1],
          l = folLevel(s, gs),
          o = i * 8;
        if (gs < 1 && !st.nosteady) gainAt(G.tab, gs, gn2);
        else gn2[0] = gn2[1] = 1;
        CLs[o + 4] = gn2[0];
        CLs[o + 5] = gn2[1];
        CLs[o + 6] = st.nosteady ? 0 : carryK;
        CLs[o] = s;
        CLs[o + 1] = l;
        CLs[o + 2] = gs;
        CLs[o + 3] = Math.sqrt(1 - fade);
        const b = bucketOf(s),
          m = shootsOf(G.n, gs);
        G.m = m;
        lists[b].push(G);
        const n = m * needlesOf(b, K);
        stats.tris += n;
        stats.levels[l] += n;
        stats.clusters++;
      }
    }
    lists.forEach((L, b) => {
      if (!L.length) return;
      const a = nVis;
      for (const G of L) for (let j = 0; j < G.m; j++) VIS[nVis++] = G.t0 + j;
      draws.push([needlesOf(b, K) * 3, nVis - a, a]);
    });
    if (farL.length) {
      const a = nVis;
      for (const G of farL) for (let j = 0; j < G.n; j++) VIS[nVis++] = G.t0 + j;
      draws.push([KB * 3, nVis - a, a]);
      const n = (nVis - a) * KB;
      stats.tris += n;
      stats.levels[5] += n;
      stats.clusters += nVis - a;
    }
    stats.shoots = nVis;
    stats.cullMs = +(performance.now() - c0).toFixed(3);
  }
  const passes = [
    E.pass({
      stage: 'pre',
      name: 'lod-trees/prep',
      order: 40,
      run(enc) {
        if (!nVis || st.old) return;
        const p = enc.beginComputePass();
        p.setPipeline(pP.pipe);
        p.setBindGroup(0, gP);
        p.dispatchWorkgroups(Math.ceil(nVis / 64));
        p.end();
      },
    }),
    E.draw({
      stage: 'opaque',
      name: 'lod-trees/draw',
      order: 12,
      draw(rp) {
        if (st.old && gOld) {
          rp.setPipeline(pW.pipe);
          rp.setBindGroup(0, gOld);
          rp.setIndexBuffer(bOld, 'uint32');
          td.inner.groups.forEach((Q, k) => {
            if (trees[k]) rp.drawIndexed(Q.nf, 1, Q.a);
          });
          return;
        }
        if (draws.length && !st.nofol) {
          rp.setPipeline(pT.pipe);
          rp.setBindGroup(0, gT);
          rp.setIndexBuffer(bKI, 'uint32');
          for (const [n, c, a] of draws) rp.drawIndexed(n, c, 0, 0, a);
        }
        if (wd.length && !st.nowood) {
          rp.setPipeline(pW.pipe);
          rp.setBindGroup(0, gW);
          rp.setIndexBuffer(bWI, 'uint32');
          for (const w of wd) rp.drawIndexed(w.n, 1, w.a);
        }
      },
    }),
  ];
  stats.loadMs = Math.round(performance.now() - t0 + (opt.preMs || 0));
  const info = {
    shoots: nT,
    groups: groups.length,
    wood: trees.map((B) => B && B.lv.map((l) => l.n / 3)),
    werr: trees.map((B) => B && B.werr.map((e) => +e.toFixed(3))),
    perTree: trees.map((B) => B && B.n),
    far: trees.map((B) => B && B.nf),
    best: best.map((b) => +b.toFixed(3)),
    shotPx,
    sourceTris: src,
    memMB: stats.memMB,
    buildMs: Math.round(t1 - tc),
    cutMs: Math.round(tc - t0),
    cutStored: stored,
    pipeMs: Math.round(t3 - t2),
    ms: stats.loadMs,
  };
  return {
    look,
    st,
    stats,
    info,
    passes,
    trees,
    sched,
    shotPx,
    hide() {
      nVis = 0;
      draws.length = wd.length = 0;
      stats.tris = stats.clusters = stats.shoots = 0;
      stats.levels.fill(0);
    },
    update(f) {
      select(f);
      const L = look;
      U.set([
        L.leaf,
        L.sun,
        L.sky,
        L.fine,
        L.contrast,
        L.nrm,
        L.widen,
        st.debug || E.lod.debug('trees'),
        nVis,
        L.cgain,
        L.sgain,
        L.fgain,
        L.fao,
        L.g0,
        L.g1,
        L.tip,
        L.trans,
        st.clay,
        L.mottle,
        L.vary,
        L.skyk,
        L.ccon,
        L.sgrow,
        L.glow,
        L.fb,
        L.ab,
        L.fsun,
        0,
      ]);
      dev.queue.writeBuffer(bind.lt_u, 0, U);
      dev.queue.writeBuffer(bind.lt_cl, 0, CLs);
      if (nVis) dev.queue.writeBuffer(bind.lt_vis, 0, VIS, 0, nVis);
    },
    dispose() {
      for (const p of passes) {
        const i = E.passes.indexOf(p);
        if (i >= 0) E.passes.splice(i, 1);
      }
      for (const r of own) r.destroy();
    },
  };
}
