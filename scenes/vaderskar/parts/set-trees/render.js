import { vkc, vkcFetch } from './vkc.js';

import { makeGpu } from './gpu.js';
import * as S from './shaders.js';
import { CH, CHUNK_W, WOOD_W, LIMB_W, SPECIES_ID, NVAR, unpack } from './format.js';

const LOOK = {
  birch: {
    R: [0.084, 0.125, 0.041],
    T: [0.087, 0.137, 0.025],
    Rb: [0.122, 0.167, 0.072],
    Y: [0.122, 0.169, 0.041],
    rough: 0.55,
    twig: [0.095, 0.06, 0.043],
    hz: 0.465,
    swing: 0.11,
    up: 0.25,
    flutter: 1.0,
    fhz: 6,
    trunk: 0.09,
    bark: 0,
    low: 1,
    split: 0.25,
    thin: 0.014,
  },
  alder: {
    R: [0.064, 0.09, 0.037],
    T: [0.053, 0.081, 0.02],
    Rb: [0.084, 0.116, 0.052],
    Y: [0.093, 0.129, 0.038],
    rough: 0.5,
    twig: [0.1, 0.075, 0.06],
    hz: 0.5,
    swing: 0.08,
    up: 0.3,
    flutter: 0.5,
    fhz: 5,
    trunk: 0.08,
    bark: 2,
    low: 2,
    split: 0,
    thin: 0.02,
  },
  rowan: {
    R: [0.076, 0.109, 0.04],
    T: [0.072, 0.111, 0.025],
    Rb: [0.13, 0.165, 0.09],
    Y: [0.114, 0.158, 0.042],
    rough: 0.65,
    twig: [0.12, 0.09, 0.08],
    hz: 0.55,
    swing: 0.1,
    up: 0.3,
    flutter: 0.8,
    fhz: 5,
    trunk: 0.08,
    bark: 3,
    low: 3,
    split: 0,
    thin: 0.008,
  },
  pine: {
    R: [0.075, 0.095, 0.036],
    T: [0.04, 0.055, 0.012],
    Rb: [0.075, 0.095, 0.038],
    Y: [0.11, 0.135, 0.045],
    rough: 0.6,
    twig: [0.13, 0.085, 0.05],
    hz: 0.8,
    swing: 0.035,
    up: 0.5,
    flutter: 0.15,
    fhz: 4,
    trunk: 0.05,
    bark: 4,
    low: 5,
    split: 2.6,
    thin: 0.012,
  },
  aspen: {
    R: [0.078, 0.112, 0.042],
    T: [0.08, 0.125, 0.02],
    Rb: [0.12, 0.155, 0.08],
    Y: [0.125, 0.165, 0.045],
    rough: 0.6,
    twig: [0.11, 0.09, 0.07],
    hz: 0.6,
    swing: 0.08,
    up: 0.3,
    flutter: 1.2,
    fhz: 5,
    trunk: 0.07,
    bark: 3,
    low: 2,
    split: 1.5,
    thin: 0.012,
  },
  leaflet: {
    R: [0.06, 0.08, 0.036],
    T: [0.055, 0.08, 0.02],
    Rb: [0.08, 0.1, 0.06],
    Y: [0.08, 0.105, 0.04],
    rough: 0.65,
    twig: [0.09, 0.07, 0.06],
    hz: 0.55,
    swing: 0.06,
    up: 0.3,
    flutter: 0.7,
    fhz: 5,
    trunk: 0.05,
    bark: 3,
    low: 3,
    split: 0,
    thin: 0.01,
  },
};
const BASE = {
  gain: [1.15, 1.1, 1.3],
  trans: 1.0,
  sky: 1.0,
  bounce: 1.0,
  skyPow: 1.0,
  spec: 1.0,
  blend: 0.4,
  soft: 0.3,
  mass: 0.7,
  grow: 1.12,
  far: 1,
  top: 0.8,
  farTint: [1, 1, 1],
  sun: 1,
};
const PER = {};
export const CFG = {
  near: 0.009,
  far: 0.07,
  far2: 0.14,
  mid: 0,
  dbg: 0,
  amb: 1,
  sun: 1,
  farSize: 1,
  farSun: 1.3,
  farGain: 1,
  tier: -1,
  hide: 0,
  ground: 0,
  small: 3,
};

const TW = 88;

export async function createHeroes(ctx, env) {
  const t0 = performance.now();
  const O = env.options || {},
    cfg = { ...CFG, ...(O.hcfg || {}) };
  const dev = ctx.device,
    g = makeGpu(dev);
  const dataP = ctx.load('data.bin');
  const D = {};
  const src = { PREP: S.PREP, LEAF: S.LEAF, NEAR: S.NEAR, WOOD: S.WOOD, CAST: S.CAST };
  for (const k in src) D[k] = g.decl(src[k], 1, k === 'PREP' ? 4 : 3);
  const desc = {
    LEAF: { label: 'settree-leaf', order: 11, reflect: true },
    NEAR: { label: 'settree-near', order: 11 },
    WOOD: { label: 'settree-wood', order: 10 },
    CAST: { label: 'settree-cast', shadow: 'static', shadowOnly: true },
  };
  for (const k in desc)
    desc[k] = {
      code: D[k].src,
      layouts: [D[k].bgl],
      shadow: false,
      reflect: false,
      alpha: 'opaque',
      bake: false,
      contactClass: 'tree',
      ...desc[k],
    };
  const pipesP = Promise.all([
    g.render('settree.smap', S.SMAP, {
      depth: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    g.compute('settree.sunvis', S.SUNVIS),
    g.compute('settree.mips', S.MIPS),
    ctx.compute({ label: 'settree.prep', code: D.PREP.src, entry: 'main', layouts: [D.PREP.bgl] }),
    ...Object.keys(desc).map((k) => ctx.pipeline(desc[k])),
  ]);
  pipesP.catch(() => {});
  const { head, get } = unpack(await vkc(await dataP));
  const list = [];
  for (const b of head.trees) {
    if (ctx.layout.stage?.dropTrees?.[b.id]) continue;
    const [x, y, z] = b.pos;
    const g = ctx.terrain.height(x, z);
    list.push({ h: { id: b.id, x, y: Math.abs(g - y) < 1.5 ? Math.min(y, g) : y, z, h: b.h }, b });
  }
  if (!list.length) {
    g.dispose();
    return null;
  }
  let nL = 0,
    nC = 0,
    nM = 0,
    nW = 0;
  for (const t of list) {
    Object.assign(t, { l0: nL, c0: nC, m0: nM, w0: nW });
    nL += t.b.n;
    nC += t.b.nChunks;
    nM += t.b.nLimbs;
    nW += t.b.nWood;
  }
  const LB = new Uint32Array(nL * 4),
    CB = new Uint32Array(nC * CHUNK_W),
    MB = new Uint32Array(nM * LIMB_W),
    WB = new Uint32Array(nW * WOOD_W),
    WT = new Uint32Array(nW);
  const TD = new Float32Array(list.length * TW),
    TU = new Uint32Array(TD.buffer);
  const grid = Math.ceil(Math.sqrt(list.length)),
    TS = list.length > 9 ? 1024 : 1536,
    AS = grid * TS;
  list.forEach((t, i) => {
    const { b, h } = t;
    LB.set(get(b.leaves), t.l0 * 4);
    const c = get(b.chunks);
    CB.set(c, t.c0 * CHUNK_W);
    for (let k = 0; k < b.nChunks; k++) {
      const o = (t.c0 + k) * CHUNK_W;
      CB[o + 4] += t.l0;
      const w = CB[o + 5];
      CB[o + 5] = ((w & 255) | ((((w >>> 8) & 0xffff) + t.m0) << 8) | (i << 24)) >>> 0;
    }
    MB.set(get(b.limbs), t.m0 * LIMB_W);
    WB.set(get(b.wood), t.w0 * WOOD_W);
    for (let k = 0; k < b.nWood; k++) {
      const o = (t.w0 + k) * WOOD_W + 7;
      WB[o] = (WB[o] + t.m0) >>> 0;
      WT[t.w0 + k] = i;
    }
    const sc = Math.abs(h.h / b.h - 1) > 0.03 ? h.h / b.h : 1;
    t.sc = sc;
    t.org = [h.x, h.y, h.z];
    t.ctr = b.center.map((v, k) => t.org[k] + v * sc);
    t.rad = b.radius * sc;
    t.half = b.ext.map((v) => (v * sc) / 2);
    const P = (t.P = {
      ...LOOK[b.species],
      ...BASE,
      ...(PER[b.id] || {}),
      ...(b.look || {}),
      ...((cfg.per || {})[b.id] || {}),
      ...(cfg.all || {}),
    });
    const gn = (c3) => c3.map((v, k) => v * (Array.isArray(P.gain) ? P.gain[k] : P.gain));
    const sp = SPECIES_ID[b.species],
      bt = head.bark.tiles[P.bark];
    TD.set(
      [
        ...t.org,
        sc,
        ...b.lo,
        b.maxLen,
        ...b.ext,
        b.aspect,
        ...b.center,
        b.radius,
        b.fill,
        b.curl,
        b.fold,
        b.reachMax,
        ...gn(P.R),
        P.rough,
        ...P.T,
        P.trans,
        ...gn(P.Rb),
        sp * NVAR,
        ...gn(P.Y),
        sp,
        ...P.twig,
        b.h,
        P.hz,
        P.swing,
        P.up,
        P.flutter,
        P.fhz,
        P.trunk,
        (i * 0.37 + 0.1) % 1,
        b.r,
        P.sky,
        P.bounce,
        P.skyPow,
        P.spec,
        P.blend,
        P.soft,
        P.bark,
        P.thin,
      ],
      i * TW,
    );
    TD.set([(i % grid) / grid, Math.floor(i / grid) / grid, 1 / grid, (2 * b.radius) / TS], i * TW + 68);
    TU.set([t.l0, t.c0, t.m0, t.w0], i * TW + 72);
    TD.set(
      [bt.meters[0], bt.meters[1], P.low, P.split, P.mass, P.grow, P.far, P.sun, ...P.farTint, P.top],
      i * TW + 76,
    );
  });
  ctx.share?.(
    'canopy.bodies',
    list.map((t) => ({
      x: t.ctr[0],
      y: t.ctr[1],
      z: t.ctr[2],
      r: Math.max(t.half[0], t.half[2]) * 0.8,
      hh: t.half[1] * 0.7,
      depth: 3.2,
      cone: 0,
    })),
  );
  const [pS, pV, pM, pPrep, ...hp] = await pipesP;
  const bT = g.sbo(TD),
    bL = g.sbo(LB),
    bC = g.sbo(CB),
    bM = g.sbo(MB),
    bW = g.sbo(WB),
    bWT = g.sbo(WT),
    bV = g.sbo(nL * 4),
    bF = g.sbo(nC * 64);
  const smTex = g.tex(AS, AS, 'depth32float');
  const mkArr = (size, layers, data, mips, K) => {
    const t = g.tex(size, size, 'rgba8unorm', { layers, mips, store: true });
    dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: size * 4, rowsPerImage: size }, [size, size, layers]);
    g.run((e) => {
      const c = e.beginComputePass();
      c.setPipeline(pM.pipe);
      for (let m = 1; m < mips; m++) {
        const u = g.ubo(16);
        dev.queue.writeBuffer(u, 0, new Float32Array(K(m)));
        c.setBindGroup(0, pM.bind({ src: t.mip(m - 1), dst: t.mip(m), K: u }));
        const s = Math.ceil((size >> m) / 8);
        c.dispatchWorkgroups(s, s, layers);
      }
      c.end();
    });
    return t;
  };
  const leafTex = mkArr(head.leaf.size, head.leaf.n, get(head.leaf.blob, Uint8Array), 7, (m) => [
    m < 3 ? 1.03 : 1.12,
    1,
    m < 3 ? 1.05 : 1.16,
    0,
  ]);
  const barkTex = mkArr(
    head.bark.size,
    head.bark.tiles.length * 2,
    get(head.bark.blob, Uint8Array),
    Math.log2(head.bark.size),
    () => [1, 0, 1, 0],
  );
  const R = {
    trees: bT,
    leaves: bL,
    chunks: bC,
    limbs: bM,
    wood: bW,
    wtree: bWT,
    sunv: bV,
    cf: bF,
    smTex,
    smCmp: g.cmp,
    leafTex,
    barkTex,
    smp: g.lin,
  };
  const bgS = pS.bind(R),
    bgV = pV.bind(R);
  const nrm = (a) => {
    const l = Math.hypot(...a);
    return a.map((x) => x / l);
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let sun = null,
    ground = null;
  function bakeSun(d) {
    sun = nrm([d[0], d[1], d[2]]);
    ground?.setSun(sun);
    const r = nrm(cross(Math.abs(sun[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0], sun)),
      u = cross(sun, r);
    list.forEach((t, i) => {
      const c = t.b.center,
        s = 0.5 / t.b.radius;
      const row = (a, k) => [a[0] * k, a[1] * k, a[2] * k, 0.5 - dot(a, c) * k];
      TD.set([...row(r, s), ...row(u, s), ...row(sun, -s)], i * TW + 56);
    });
    dev.queue.writeBuffer(bT, 0, TD);
    g.run((e) => {
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: smTex.view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' },
      });
      p.setPipeline(pS.pipe);
      p.setBindGroup(0, bgS);
      p.draw(CH * 6, nC);
      p.draw(nW * 6, 1, 1 << 24);
      p.end();
      const c = e.beginComputePass();
      c.setPipeline(pV.pipe);
      c.setBindGroup(0, bgV);
      c.dispatchWorkgroups(Math.ceil((nC * CH) / 64));
      c.end();
    });
  }
  bakeSun(env.sun || ctx.sun.dir);
  let look = { ...env.look };
  const ws = ctx.wind?.speed ?? 5.5;
  const views = {};
  const mkView = () => {
    const V = {
      U: new Float32Array(24),
      bU: g.ubo(96),
      J: new Uint32Array(list.length * 4),
      bJ: g.sbo(list.length * 16),
      bg: {},
      sel: [],
    };
    const RR = { ...R, U: V.bU, jobs: V.bJ, cf: Object.keys(views).length ? g.sbo(nC * 64) : bF };
    for (const k in D) V.bg[k] = D[k].bind(RR);
    return V;
  };
  const inView = (v, t) => {
    if (!v.planes) return true;
    const c = t.ctr,
      e = t.half;
    for (const p of v.planes)
      if (
        p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] <
        -(Math.abs(p[0]) * e[0] + Math.abs(p[1]) * e[1] + Math.abs(p[2]) * e[2] + 0.4)
      )
        return false;
    return true;
  };
  const stats = { trees: list.map((t) => t.b.id), leaves: nL, chunks: nC, wood: nW, drawn: {} };
  function prepare(enc, v, F) {
    if (v.kind !== 'main' && v.kind !== 'reflection') return;
    const V = (views[v.key] ||= mkView());
    const main = v.kind === 'main';
    const e = v.lodEye || F.lodEye || v.camPos;
    const sh = F.shot,
      held =
        sh && sh.mid && sh.lodEye && Math.hypot(e[0] - sh.lodEye[0], e[1] - sh.lodEye[1], e[2] - sh.lodEye[2]) < 1e-3;
    const tanY = held ? Math.tan((sh.mid.fovY * Math.PI) / 360) : v.tanY || Math.tan(((F.fovY || 50) * Math.PI) / 360);
    const pa = (2 * tanY) / 1080;
    V.sel = [];
    let nj = 0,
      mx = 0;
    if (!cfg.hide)
      for (const t of list) {
        if (!inView(v, t)) continue;
        if (t.b.hide || cfg.off?.[t.b.id]) continue;
        const mpp = Math.max(0.5, Math.hypot(t.ctr[0] - e[0], t.ctr[1] - e[1], t.ctr[2] - e[2]) - t.rad * 0.5) * pa;
        let tier = mpp < cfg.near ? 0 : mpp < cfg.far ? 1 : 2;
        if (tier === 0 && t.P.flat) tier = 1;
        if (t.b.tier !== undefined && mpp < 0.05) tier = t.b.tier;
        if (cfg.tier >= 0) tier = cfg.tier;
        if (!main) tier = 2;
        V.sel.push({ t, tier, small: t.b.leaf * t.sc < mpp * cfg.small, fine: main && mpp < cfg.far2 });
        V.J.set([t.c0, t.b.nChunks, 0, tier === 2 ? 1 : 0], nj * 4);
        nj++;
        mx = Math.max(mx, t.b.nChunks);
      }
    if (main) {
      stats.drawn = {};
      for (const s of V.sel) stats.drawn[s.t.b.id] = s.tier;
    }
    if (!nj) return;
    V.J.fill(0, nj * 4);
    const tm = F.t ?? 0,
      pt = F.reset ? tm : (F.prevT ?? tm);
    const tint = look.tint || [1, 1, 1],
      bl = look.broadleaf ?? 1;
    V.U.set([
      v.camPos[0],
      v.camPos[1],
      v.camPos[2],
      tm,
      e[0],
      e[1],
      e[2],
      pt,
      tint[0] * bl,
      tint[1] * bl,
      tint[2] * bl,
      look.trans ?? 1,
      (look.wind ?? 1) * Math.min(1.6, ws / 5.5),
      look.occlusion ?? 1,
      look.contrast ?? 1,
      Math.sqrt(look.fullness ?? 1),
      cfg.dbg,
      cfg.amb,
      cfg.sun,
      0,
      cfg.farSize,
      cfg.farSun,
      cfg.farGain,
      0,
    ]);
    dev.queue.writeBuffer(V.bU, 0, V.U);
    dev.queue.writeBuffer(V.bJ, 0, V.J);
    const c = enc.beginComputePass({ label: 'settree.prep' });
    c.setPipeline(pPrep);
    c.setBindGroup(0, ctx.sharedBindGroup('lit', v.key));
    c.setBindGroup(1, V.bg.PREP);
    c.dispatchWorkgroups(Math.ceil(mx / 64), nj);
    c.end();
  }
  const draws = [];
  const add = (k, fn) => {
    const i = Object.keys(desc).indexOf(k);
    draws.push(
      ctx.addDraw({
        ...desc[k],
        pipelines: hp[i],
        bindGroups: [(v) => views[v.key]?.bg[k]],
        visible: (v) => !!views[v.key]?.sel.some((s) => fn(s, null)),
        draw(rp, v) {
          for (const s of views[v.key].sel) fn(s, rp);
        },
        ...(k === 'LEAF' ? { beforeView: prepare } : {}),
      }),
    );
  };
  add('LEAF', (s, rp) => {
    const { t, tier } = s,
      b = t.b;
    if (tier === 0) return false;
    if (rp) {
      if (tier === 2 && s.fine) rp.draw((CH / 2) * 6, b.nChunks, 4 << 12, t.c0);
      else if (tier === 2) rp.draw((CH / 8) * 6, b.nChunks, 2 << 12, t.c0);
      else if (b.species === 'rowan' || b.species === 'pine' || cfg.mid) rp.draw(CH * 6, b.nChunks, 1 << 12, t.c0);
      else if (s.small) rp.draw(CH * 6, b.nChunks, 3 << 12, t.c0);
      else rp.draw(CH * 12, b.nChunks, 0, t.c0);
    }
    return true;
  });
  add('NEAR', (s, rp) => {
    if (s.tier !== 0) return false;
    rp?.draw(CH * 36, s.t.b.nChunks, 0, s.t.c0);
    return true;
  });
  add('WOOD', (s, rp) => {
    const { t, tier } = s,
      b = t.b;
    if (tier > 1) return false;
    const n = (tier === 0 ? b.nWood : b.nMid) - b.nThick;
    if (rp) {
      if (b.nThick) rp.draw(b.nThick * 48, 1, 0, t.w0);
      if (n > 0) rp.draw(n * 6, 1, 1 << 24, t.w0 + b.nThick);
    }
    return b.nThick > 0 || n > 0;
  });
  const castSel = (v) =>
    cfg.hide
      ? []
      : list.filter((t) => {
          if (cfg.off?.[t.b.id]) return false;
          const m = v.viewProj,
            c = t.ctr;
          const x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12],
            y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
          const r = t.rad * Math.hypot(m[0], m[4], m[8]);
          return Math.abs(x) < 1 + r && Math.abs(y) < 1 + r;
        });
  draws.push(
    ctx.addDraw({
      ...desc.CAST,
      pipelines: hp[3],
      bindGroups: [D.CAST.bind(R)],
      visible: (v) => v.kind === 'shadow',
      draw(rp, v) {
        const far = (v.texel || 0.1) > 0.06;
        for (const t of castSel(v)) {
          if (far) rp.draw(6, t.b.nChunks, 1 << 24, t.c0);
          else rp.draw(CH * 6, t.b.nChunks, 0, t.c0);
          if (t.b.nThick) rp.draw(t.b.nThick * 6, 1, 2 << 24, t.w0);
        }
      },
    }),
  );
  await (globalThis.__vkL2?.later ? globalThis.__vkL2.later(dev.queue) : dev.queue.onSubmittedWorkDone());
  stats.ms = Math.round(performance.now() - t0);
  return {
    ids: list.map((t) => t.b.id),
    cfg,
    list,
    tune(id, o) {
      const i = list.findIndex((t) => t.b.id === id),
        t = list[i],
        P = Object.assign(t.P, o),
        b = t.b,
        sp = SPECIES_ID[b.species];
      const gn = (c3) => c3.map((v, k) => v * (Array.isArray(P.gain) ? P.gain[k] : P.gain));
      TD.set(
        [...gn(P.R), P.rough, ...P.T, P.trans, ...gn(P.Rb), sp * NVAR, ...gn(P.Y), sp, ...P.twig, b.h],
        i * TW + 20,
      );
      TD.set([P.sky, P.bounce, P.skyPow, P.spec, P.blend, P.soft, P.bark, P.thin], i * TW + 48);
      TD.set([P.low, P.split, P.mass, P.grow, P.far, P.sun], i * TW + 78);
      dev.queue.writeBuffer(bT, 0, TD);
    },
    async setSun(d) {
      const n = nrm([d[0], d[1], d[2]]);
      if (dot(n, sun) > 0.99999) return;
      bakeSun(n);
      await dev.queue.onSubmittedWorkDone();
    },
    update() {},
    onLook(l) {
      look = { ...l };
    },
    stats: () => stats,
    dispose() {
      draws.forEach((d) => d.remove());
      ground?.dispose();
      g.dispose();
    },
  };
}
