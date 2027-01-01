import { KINDS, K } from './plants.js';
import { SHRUBS, placeShrubs } from './shrubs.js';
import { emit, stratify, bakeAO, VS } from './mesh.js';
import { growEcology, insetGround, fineMask, HMAX } from './ecology.js';
import { buildGusts } from './wind.js';
import { stampTiles, mipTexture, writeMips } from './tiles.js';
import { cullWGSL, drawWGSL, shadowWGSL, KS, REC } from './shaders.js';
import { overridesFor, SWEEPS } from './overrides.js';
import { makeComposition, applyComposition, lightComposition, TUNE } from './compose.js';
import { growHeroes } from './hero.js';
import { loadSlabs } from './slabs.js';
import { createSward, loadSward, swardParams } from './sward.js';
import { vkLoadSward } from './sward-l2.js';
import { growStands } from './stands.js';
import { canopyLight } from './ecology.js';
import { TYPES } from './swardfmt.js';
import { optAt } from './optics.js';

const OV = 22;

function buildTemplates(kinds, sun) {
  const T = [],
    parts = [],
    lit = [];
  let nv = 0,
    ni = 0;
  for (const k of kinds)
    for (let v = 0; v < 4; v++) {
      if (v >= k.nv) {
        for (let l = 0; l < 3; l++) T.push(null);
        continue;
      }
      const P = k.make(100 + k.i * 10 + v, v);
      stratify(P);
      const ms = [0, 1, 2].map((l) =>
        emit(P, { l, keep: l ? k.keep[l] : 1.01, segs: k.segs[l], det: (k.det || [2, 1, -1])[l] }),
      );
      bakeAO(ms[0], k.shrub ? 1.2 : 0.8, k.shrub ? 16 : 12, ms.slice(1), sun, k.shrub ? 0.6 : 2.0);
      const m0 = ms[0],
        floor = k.shrub ? 0.25 : 0.45;
      const norm = () => {
        let mean = 0;
        for (let i = 0; i < m0.sv.length; i++) mean += m0.sv[i];
        mean = Math.max(0.1, mean / Math.max(1, m0.sv.length) / 255);
        for (const m of ms)
          for (let i = 0; i < m.sv.length; i++) {
            const x = m.sv[i] / 255;
            m.sv[i] = Math.min(255, 127.5 * Math.min(1.8, floor + ((1 - floor) * x) / mean));
          }
      };
      if (m0.relight) {
        norm();
        lit.push((s) => {
          m0.relight(s);
          norm();
        });
      }
      let top = 0;
      const rs = [];
      for (let i = 0; i < m0.n; i++) {
        top = Math.max(top, m0.v[i * VS + 1]);
        if (i % 7 === 0) rs.push(Math.hypot(m0.v[i * VS], m0.v[i * VS + 2]));
      }
      rs.sort((a, b) => a - b);
      const dim = { h: top * 0.97 || 1, r: rs[Math.floor(rs.length * 0.93)] || 1 };
      for (let l = 0; l < 3; l++) {
        const m = ms[l];
        let b = 0;
        for (let i = 0; i < m.n; i++) b = Math.max(b, Math.hypot(m.v[i * VS], m.v[i * VS + 1], m.v[i * VS + 2]));
        T.push({ first: ni, count: m.i.length, base: nv, n: m.n, bound: b, l, k, dim });
        parts.push(m);
        nv += m.n;
        ni += m.i.length;
      }
    }
  return { T, parts, nv, ni, lit };
}

export const preload = { textures: 'floor.bin' };

export async function createGrass(env) {
  const dev = env.device,
    G = env.ground,
    L = env.layout,
    seed = env.seed | 0 || 1;
  const layers = env.layers || { ground: true, shrubs: true };
  const P = (n, d) => +(env.param ? env.param(n, d) : d);
  const t0 = performance.now(),
    timing = {};
  const lap = (n, s) => {
    timing[n] = Math.round(performance.now() - s);
    return performance.now();
  };
  const unit = (d) => {
    const v = [+d[0], +d[1], +d[2]],
      l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  const sun = unit(env.sun?.dir || L.sun?.dir || [0.4, 0.7, 0.5]);
  const elev = (x) => Math.min(x[1] / (Math.hypot(x[0], x[2]) || 1), 2.5);
  let bakedElev = elev(sun);
  const sun0 = unit([-0.8236391035463319, 0.4999999999999999, 0.2676165673298176]);
  const W = env.wind || L.wind || { dir: [1, 0], speed: 4 };
  let wd = Array.from(W.dir);
  if (wd.length === 3) wd = [wd[0], wd[2]];
  {
    const l = Math.hypot(wd[0], wd[1]) || 1;
    wd = [wd[0] / l, wd[1] / l];
  }
  const ov = overridesFor(L, G.heightAt);
  const KNOBS = {
    density: [1, 0.3, 2, 'Grass density'],
    height: [1, 0.5, 1.8, 'Grass height'],
    dryness: [0, -0.4, 0.4, 'Dryness shift'],
    translucency: [1, 0, 2.5, 'Translucency'],
    selfShadow: [1, 0, 1.5, 'Self-shadowing'],
    sway: [1, 0, 2.5, 'Wind sway'],
    contrast: [1, 0.3, 1.8, 'Canopy contrast'],
    detail: [1, 0.4, 1.6, 'Detail distance'],
  };
  const knobs = {},
    K_ = {};
  for (const [k, [v, min, max, label]] of Object.entries(KNOBS)) {
    K_[k] = P(k, v);
    knobs[k] = { value: K_[k], min, max, step: 0.01, label };
  }
  K_.patchiness = P('patchiness', 1);
  const params = {
    gain: P('gain', 1),
    ao: P('ao', 1),
    sheen: P('sheen', 1),
    debug: P('debug', 0),
    lift: P('lift', 0.25),
    top: P('top', 0.56),
    d0: P('d0', 12),
    d1: P('d1', 6.2),
    range: P('range', 70),
    spacing: P('spacing', 0.4),
    sd1: P('sd1', 14),
    under: P('under', 0.75),
    fdepth: P('fdepth', 0.54),
    clump: P('clump', 1),
    parallax: P('parallax', 0.6),
    cshadow: P('cshadow', 1),
    mix: P('mix', 0.6),
    gap: P('gap', 0.58),
    thin: P('thin', 0.45),
    crisp: P('crisp', 1),
    lsp: P('lsp', 0.8),
    ld0: P('ld0', 26),
    lrange: P('lrange', 150),
    lstart: P('lstart', 6),
    lwide: P('lwide', 1),
    ldepth: P('ldepth', 0.9),
    brange: P('brange', 30),
    fibre: P('fibre', 1.2),
    core: P('core', 1),
  };
  Object.assign(params, swardParams(P));
  let s = performance.now();
  const loading = layers.ground ? vkLoadSward(env, sun) : null;
  const herbs = !!layers.ground && layers.herbs !== false && !!P('herbs', 1);
  const eopt = { cover: P('cover', 1), light: sun, noLight: !!layers.ground };
  const refined = !!G.refined;
  const FC =
    G.fineCover && G.fineCover.data ? G.fineCover : { n: G.n, minX: G.minX, minZ: G.minZ, size: G.size, data: G.cover };
  const FM = refined && layers.ground ? fineMask(FC, eopt.cover, ov.patches, seed) : null;
  const E = growEcology(G, L, sun0, wd, seed, ov.patches, eopt);
  let I = null;
  const ST = L.stage || G.stage || globalThis.__vkStage;
  if (P('dev', 0) && globalThis.__grassTune) Object.assign(TUNE, globalThis.__grassTune);
  const cover = (x, z) => {
    if (!FM) return 1;
    const a = Math.min(FC.n - 1, Math.max(0, (((x - G.minX) / G.size) * FC.n) | 0)),
      b = Math.min(FC.n - 1, Math.max(0, (((z - G.minZ) / G.size) * FC.n) | 0));
    return FM[(b * FC.n + a) * 2] / 255;
  };
  const slabs = ST && layers.ground && (ST.zones || []).some((q) => q.fromGround) ? await loadSlabs(env) : null;
  const comp =
    layers.ground && ov.real && P('compose', 1) && P('only', -1) < 0
      ? makeComposition(ST, SWEEPS, G, wd, FM && G.coverAt ? cover : null, slabs)
      : null;
  const inset = comp ? [84, 18, 128] : ov.inset;
  if (ov.inset && G.size / G.n > 0.5 && P('inset', 1)) {
    const GI = insetGround(G, inset[0], inset[1], inset[2], refined ? 512 : 768);
    I = growEcology(GI, L, sun0, wd, seed, ov.patches, { ...eopt, hsig: E.hsig });
  }
  const only = P('only', -1);
  for (const X of [E, I])
    if (X && layers.ground) {
      X.st = growStands(
        X,
        seed,
        !!ov.real,
        herbs,
        only,
        G.nearAt,
        G.narrowPaths || P('tracks', 0) ? G.trackAt : null,
        ov.real ? G.chapel : null,
      );
      if (comp && P('dev', 0))
        X.st0 = { S0: X.st.S0.slice(), S1: X.st.S1.slice(), S2: X.st.S2.slice(), H: X.st.H.slice() };
      applyComposition(X, comp, G);
      const cell = X.size / X.n;
      const relight = (d) => {
        const l = canopyLight(X.st.H, X.Hc, X.cov, X.n, cell, d);
        for (const k of X.live) {
          X.D[k * 4] = Math.min(255, l.ceil[k] * 255);
          X.D[k * 4 + 1] = 127.5 + 127.5 * l.face[k];
        }
        lightComposition(X, X.comp || comp, d);
      };
      X.relight = relight;
      relight(sun);
    }
  s = lap('ecology', s);
  const kinds = [...KINDS, ...SHRUBS].map((k, i) => ({ ...k, i }));
  const HERB = new Set(['herb', 'weed', 'rosette', 'heather', 'stonecrop', 'yellow', 'white', 'pink']);
  const use = kinds.filter((k) => (k.shrub ? layers.shrubs : herbs && HERB.has(k.name)));
  const tmpl = buildTemplates(use, sun);
  s = lap('templates', s);
  const dims = SHRUBS.map(() => []);
  tmpl.T.forEach((T, j) => {
    if (T && T.k.shrub && T.l === 0) dims[T.k.i - KINDS.length][(j % 12) / 3] = T.dim;
  });
  let shrubs = layers.shrubs ? placeShrubs(G, E, L, KINDS.length, seed, ov, dims) : new Float32Array(0);
  if (shrubs.length && G.underCrown && G.crowns && G.crowns.length) {
    const hero = G.heroes || L.shrubs || [],
      keep = [];
    for (let i = 0; i < shrubs.length; i += 12) {
      const x = shrubs[i],
        z = shrubs[i + 2];
      if (G.underCrown(x, z, shrubs[i + 3]) && !hero.some((h) => Math.hypot(h.x - x, h.z - z) < (h.r || 1) + 0.5))
        continue;
      keep.push(i);
    }
    const out = new Float32Array(keep.length * 12);
    keep.forEach((i, j) => out.set(shrubs.subarray(i, i + 12), j * 12));
    shrubs = out;
  }
  const nShrub = shrubs.length / 12;
  const placed = layers.ground ? (ov.plants || []).filter((o) => K[o.kind] !== undefined) : [];
  const all = new Float32Array(shrubs.length + placed.length * 12);
  all.set(shrubs);
  placed.forEach((o, i) => {
    const k = KINDS[K[o.kind]],
      sc = o.s || 1;
    all.set(
      [
        o.x,
        G.heightAt(o.x, o.z) - 0.02,
        o.z,
        sc,
        o.yaw || 0,
        sc,
        (i * 0.618) % 1,
        k.i * 4 + ((o.v || 0) % k.nv),
        0,
        0,
        o.dry ?? 0.5,
        0,
      ],
      shrubs.length + i * 12,
    );
  });
  shrubs = all;
  const nPlaced = shrubs.length / 12;
  s = lap('shrubs', s);
  const shots = Array.isArray(env.shots) ? env.shots : Array.isArray(L.shots) ? L.shots : [];
  const gust = buildGusts(wd, W.speed ?? 4, 11 + seed);
  const tiles = stampTiles(seed),
    tileL = tiles.relight(sun);
  s = lap('wind+tiles', s);
  const C = {
    lamPow: P('lamp', 1.4),
    keepPow: P('keepp', 1.55),
    keepMin: 0.1,
    growMax: P('growmax', 3),
    levels: 4,
    hmax: HMAX,
    sunK: 0.62,
    nShrub: nPlaced,
    tileN: 16,
    tileK: P('tilek', 2.2),
    tileMin: 4.5,
    locks: false,
    cores: false,
    herbsOnly: true,
    refined: !!FM,
    lit: !!env.hasLit && !!P('lit', 1),
    vout: !!env.hasLit && !!P('lit', 1) && !!env.hasVertOut && !!P('vout', 1),
    vis1: /\bfn\s+gSunVis1\s*\(/.test(env.commonWGSL || '') ? 'gSunVis1' : 'gSunVis',
  };
  const owned = [];
  const own = (r) => (owned.push(r), r);
  const buf = (data, usage = 128) => {
    const b = own(dev.createBuffer({ size: Math.max(256, (data.byteLength + 3) & ~3), usage: usage | 8 }));
    dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
    return b;
  };
  const raw = (size, usage) => own(dev.createBuffer({ size: Math.max(256, size), usage }));
  const NT = kinds.length * 12,
    tab = new Float32Array(NT * 4),
    args = new Uint32Array(NT * 5);
  const va = new Float32Array(tmpl.nv * OV),
    vb8 = new Uint8Array(va.buffer),
    ia = new Uint32Array(Math.max(4, tmpl.ni));
  let total = 0,
    pi = 0;
  const draws = [[], [], []],
    ldraws = [];
  const shrubCount = new Uint32Array(NT / 3);
  for (let i = 0; i < nPlaced; i++) shrubCount[shrubs[i * 12 + 7]]++;
  tmpl.T.forEach((T, j) => {
    if (!T) return;
    const m = tmpl.parts[pi++],
      g = T.k.i * 12 + (j % 12),
      k = T.k;
    let cap;
    if (k.shrub) cap = Math.min(shrubCount[(g / 3) | 0], [400, 2500, 20000][T.l]);
    else {
      const sh = Math.max(E.share[k.name] || 0.02, I ? I.share[k.name] || 0 : 0);
      const share = k.over || k.name === 'stonecrop' ? 0.3 : Math.min(1, sh * 3 + 0.25);
      cap = Math.ceil(([3000, 8000, 20000][T.l] * share) / Math.sqrt(k.nv));
      if (k.core) cap = C.cores ? [3000, 6000, 8000][T.l] : 0;
      else if (k.locks) cap = C.locks ? [6000, 12000, 12000][T.l] : 0;
      else if (k.grass && C.locks && T.l === 2 && k.i <= K.fescue) cap = Math.ceil(cap * 0.5);
    }
    tab.set([total, cap, k.keep[T.l], T.bound], g * 4);
    args.set([T.count, 0, T.first, T.base, 0], g * 5);
    for (let i = 0; i < m.n; i++) {
      const o = (T.base + i) * OV,
        q = i * VS;
      for (let c = 0; c < 16; c++) va[o + c] = m.v[q + c];
      va[o + 16] = total;
      va[o + 17] = m.tag ? m.tag[i * 2] : 0;
      va[o + 18] = m.tag ? m.tag[i * 2 + 1] : 0;
      for (let c = 0; c < 8; c++) vb8[(o + 20) * 4 + c] = m.sv[i * 8 + c];
    }
    ia.set(m.i, T.first);
    total += cap;
    if (cap && T.count) (k.locks ? ldraws : draws[T.l]).push(g);
  });
  const ktab = new Float32Array(kinds.length * KS * 4);
  kinds.forEach((k, i) => {
    const o = i * KS * 4;
    k.pal.forEach((c, j) => ktab.set([...c, j === 0 ? k.gloss || 0 : 0], o + j * 4));
    ktab.set(
      [
        k.flex,
        k.drape,
        k.cls,
        k.h,
        k.tr,
        k.form,
        k.widen,
        k.solid || 0,
        k.keep[0],
        k.keep[1],
        k.keep[2],
        k.r,
        k.nv,
        k.comb,
        k.far,
        k.shrub ? 1 : 0.5,
        k.spread || 0,
        k.shrub ? 1 : 0,
        k.shrub ? 1 : (k.self ?? (k.over ? 0.4 : k.locks ? 0.6 : 1.0)),
        k.crisp || 0,
      ],
      o + 32,
    );
  });
  const vb = buf(va, 32),
    ib = buf(ia, 16),
    kb = buf(ktab),
    tb = buf(tab),
    gb = buf(gust),
    sb = buf(shrubs.length ? shrubs : new Float32Array(12));
  const ob = raw(total * REC * 16, 128),
    ab = buf(args, 128 | 256 | 4),
    ub = raw(512, 64 | 8);
  const ecoTex = (X) => {
    const t = (X.tex = own(dev.createTexture({ size: [X.n, X.n, 10], format: 'rgba8unorm', usage: 6 })));
    [X.A, X.B, X.C, X.D, X.E, ...(X.st ? [X.st.S0, X.st.S1, X.st.S2, X.st.S3, X.st.S4] : [])].forEach((a, l) =>
      dev.queue.writeTexture({ texture: t, origin: [0, 0, l] }, a, { bytesPerRow: X.n * 4 }, [X.n, X.n, 1]),
    );
    return t.createView({ dimension: '2d-array' });
  };
  const ecoV = ecoTex(E),
    insV = I ? ecoTex(I) : ecoV;
  const tileT = own(mipTexture(dev, tileL)),
    tileV = tileT.createView({ dimension: '2d-array' });
  const fn_ = FM ? FC.n : 2,
    ftex = own(dev.createTexture({ size: [fn_, fn_], format: 'rg8unorm', usage: 6 }));
  dev.queue.writeTexture({ texture: ftex }, FM || new Uint8Array(8).fill(255), { bytesPerRow: fn_ * 2 }, [fn_, fn_]);
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const rep = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const group = (list, vis) => {
    const bgl = dev.createBindGroupLayout({
      entries: list.map(([binding, type]) => ({
        binding,
        visibility: vis,
        ...(type === 'tex'
          ? { texture: { viewDimension: '2d-array' } }
          : type === 'tex2'
            ? { texture: {} }
            : type === 'smp'
              ? { sampler: {} }
              : { buffer: { type } }),
      })),
    });
    const bg = dev.createBindGroup({
      layout: bgl,
      entries: list.map(([binding, type, r]) => ({
        binding,
        resource: type === 'tex' || type === 'tex2' || type === 'smp' ? r : { buffer: r },
      })),
    });
    return { bindGroupLayout: bgl, bindGroup: bg };
  };
  const base = [
    [0, 'uniform', ub],
    [1, 'read-only-storage', kb],
    [2, 'tex', ecoV],
    [3, 'smp', smp],
    [4, 'tex', tileV],
    [5, 'smp', rep],
    [6, 'read-only-storage', gb],
    [11, 'tex', insV],
    [13, 'tex2', ftex.createView()],
  ];
  const cg = group(
    [...base, [7, 'read-only-storage', tb], [8, 'storage', ob], [9, 'storage', ab], [10, 'read-only-storage', sb]],
    4,
  );
  let pcG = null,
    pcS = null;
  if (total) {
    const cmod = dev.createShaderModule({ code: env.commonWGSL + '\n' + cullWGSL(C), label: 'blades-cull' });
    const cl = dev.createPipelineLayout({ bindGroupLayouts: [env.frameBGL, cg.bindGroupLayout] });
    const mk = (e) => dev.createComputePipelineAsync({ layout: cl, compute: { module: cmod, entryPoint: e } });
    [pcG, pcS] = await Promise.all([herbs ? mk('cullGround') : null, nPlaced ? mk('cullShrubs') : null]);
  }
  const vbl = [
    {
      arrayStride: OV * 4,
      attributes: [
        ...[0, 1, 2, 3, 4].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
        { shaderLocation: 5, offset: 80, format: 'unorm8x4' },
        { shaderLocation: 6, offset: 84, format: 'unorm8x4' },
      ],
    },
  ];
  const handles = [];
  if (total)
    handles.push(
      env.addDrawable({
        label: 'blades-plants',
        code: drawWGSL(C),
        vertexBuffers: vbl,
        ...group([...base, [8, 'read-only-storage', ob]], 1),
        order: 0,
        draw(pass) {
          pass.setVertexBuffer(0, vb);
          pass.setIndexBuffer(ib, 'uint32');
          for (const d of draws) for (const g of d) pass.drawIndexedIndirect(ab, g * 20);
        },
      }),
    );
  if (nShrub) {
    const order = [...Array(nShrub).keys()].sort((a, b) => shrubs[a * 12 + 7] - shrubs[b * 12 + 7]);
    const rec = new Float32Array(nShrub * 12),
      runs = [];
    order.forEach((i, j) => {
      rec.set(shrubs.subarray(i * 12, i * 12 + 12), j * 12);
      const kv = shrubs[i * 12 + 7];
      let r = runs.at(-1);
      if (!r || r.kv !== kv) runs.push((r = { kv, s: j, n: 0 }));
      r.n++;
    });
    const shb = buf(rec);
    handles.push(
      env.addDrawable({
        label: 'blades-shrub-shadow',
        code: shadowWGSL(),
        vertexBuffers: vbl,
        ...group([[0, 'read-only-storage', shb]], 1),
        castShadow: true,
        draw() {},
        drawShadow(pass, fr) {
          pass.setVertexBuffer(0, vb);
          pass.setIndexBuffer(ib, 'uint32');
          const l = fr?.shadow && fr.shadow.radius < 100 ? 1 : 2;
          for (const r of runs) {
            const g = r.kv * 3 + l;
            pass.drawIndexed(args[g * 5], r.n, args[g * 5 + 2], args[g * 5 + 3], r.s);
          }
        },
      }),
    );
  }
  let canopy;
  if (FM && P('canopy', 1)) {
    const d = new Uint8Array(E.n * E.n * 4),
      cg = P('cgain', 1.0),
      ca = P('calpha', 0.5);
    for (let k = 0; k < E.n * E.n; k++) {
      const o = k * 4;
      for (let c = 0; c < 3; c++) d[o + c] = Math.min(255, (E.E[o + c] / 1.5) * cg);
      d[o + 3] = Math.max(0, Math.min(255, (E.A[o] - 160) * 2.7)) * ca;
    }
    canopy = { width: E.n, height: E.n, data: d };
  }
  const TN_ = C.tileN,
    MAXT = 2048,
    RU = new Float32Array(MAXT * 4),
    RC = new Float32Array(MAXT * 4);
  let nTiles = 0,
    nCut = 0;
  const rb = raw(MAXT * 16, 128 | 8),
    rcb = raw(MAXT * 16, 128 | 8);
  const OB = 256,
    obc = G.size / OB,
    occ = new Uint8Array(OB * OB),
    olo = new Float32Array(OB * OB).fill(1e9),
    ohi = new Float32Array(OB * OB).fill(-1e9);
  {
    const per = G.n / OB;
    for (let j = 0; j < G.n; j++)
      for (let i = 0; i < G.n; i++) {
        const k = j * G.n + i,
          b = ((j / per) | 0) * OB + ((i / per) | 0),
          h = G.height[k];
        if (!FM && (E.A[k * 4] > 6 || E.C[k * 4 + 3] > 10)) occ[b] = 1;
        if (h < olo[b]) olo[b] = h;
        if (h > ohi[b]) ohi[b] = h;
      }
    if (FM) {
      const n = FC.n,
        q = n / OB,
        split = P('split', 1);
      for (let bj = 0; bj < OB; bj++)
        for (let bi = 0; bi < OB; bi++) {
          let any = 0,
            all = 1;
          const i0 = Math.max(0, Math.floor(bi * q) - 1),
            i1 = Math.min(n - 1, Math.ceil((bi + 1) * q)),
            j0 = Math.max(0, Math.floor(bj * q) - 1),
            j1 = Math.min(n - 1, Math.ceil((bj + 1) * q));
          for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
              const c = FM[(j * n + i) * 2];
              if (c > 60) any = 1;
              if (c < 230) all = 0;
            }
          occ[bj * OB + bi] = all && split ? 2 : any;
        }
    }
  }
  const pyr = [{ n: OB, occ, lo: olo, hi: ohi }];
  while (pyr.at(-1).n > 1) {
    const p = pyr.at(-1),
      n = p.n / 2,
      q = {
        n,
        occ: new Uint8Array(n * n),
        lo: new Float32Array(n * n).fill(1e9),
        hi: new Float32Array(n * n).fill(-1e9),
      };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const b = j * n + i,
          a = j * 2 * p.n + i * 2,
          c = [a, a + 1, a + p.n, a + p.n + 1];
        let any = 0,
          all = 1;
        for (const e of c) {
          if (p.occ[e]) any = 1;
          if (p.occ[e] !== 2) all = 0;
          q.lo[b] = Math.min(q.lo[b], p.lo[e]);
          q.hi[b] = Math.max(q.hi[b], p.hi[e]);
        }
        q.occ[b] = all ? 2 : any;
      }
    pyr.push(q);
  }
  let sw = null;
  if (layers.ground) {
    const idx = [];
    for (let j = 0; j < TN_; j++)
      for (let i = 0; i < TN_; i++) {
        const a = j * (TN_ + 1) + i,
          b = a + 1,
          c = a + TN_ + 1,
          d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const dib = buf(new Uint32Array(idx), 16);
    let hero = null;
    if (comp && P('hero', 1) > 0) {
      const th = performance.now(),
        X = I || E,
        o = {};
      const stand = (x, z) => {
        const i = Math.min(X.n - 1, Math.max(0, (((x - X.minX) / X.size) * X.n) | 0)),
          j = Math.min(X.n - 1, Math.max(0, (((z - X.minZ) / X.size) * X.n) | 0)),
          k = j * X.n + i;
        o.h = X.st.H[k] * (1 - (0.4 * X.st.S3[k * 4 + 2]) / 255);
        o.dBuilt = X.dBuilt[k];
        o.dRock = X.dRock[k];
        o.dPath = X.dPath ? X.dPath[k] : 50;
        return o;
      };
      hero = growHeroes(comp, { ground: G.heightAt, cover, stand, sun, seed, amount: P('hero', 1) });
      lap('hero', th);
    }
    sw = await createSward(env, {
      dev,
      own,
      buf,
      raw,
      group,
      base,
      C,
      P,
      sun,
      rb,
      rcb,
      dib,
      nIdx: idx.length,
      draw: { full: () => nTiles, cut: () => nCut },
      params,
      loading,
      hero,
    });
    timing.sward = sw.ms;
  }
  params.nodrape = P('nodrape', 0);
  params.noplants = P('noplants', 0);
  await Promise.all(handles.map((h) => h.ready));
  lap('gpu', s);
  timing.total = Math.round(performance.now() - t0);
  if (layers.ground && !P('dev', 0))
    for (const X of [E, I])
      if (X) {
        for (const k in X) if (ArrayBuffer.isView(X[k]) && !['A', 'D', 'Hc', 'cov'].includes(k)) X[k] = null;
        X.st.S2 = null;
        X.live = Int32Array.from(X.live);
      }
  const U = new Float32Array(128);
  let wins = [],
    wins2 = [];
  const rbuf = raw(args.byteLength, 1 | 8);
  let counts = { instances: 0, triangles: 0 },
    busy = false,
    want = false,
    frameN = 0;
  function prepare(enc) {
    if (sw) sw.prepare(enc);
    dev.queue.writeBuffer(ab, 0, args);
    if (params.noplants || !total) return;
    const p = enc.beginComputePass({ label: 'blades-cull' });
    p.setBindGroup(0, env.frameBG);
    p.setBindGroup(1, cg.bindGroup);
    if (pcG) {
      p.setPipeline(pcG);
      const ww = [...wins, ...wins2],
        mx = Math.max(...ww.map((w) => w[0])),
        mz = Math.max(...ww.map((w) => w[1]));
      if (mx && mz) p.dispatchWorkgroups(Math.ceil(mx / 8), Math.ceil(mz / 8), wins2.length ? 12 : 8);
    }
    if (pcS) {
      p.setPipeline(pcS);
      p.dispatchWorkgroups(Math.ceil(nPlaced / 64));
    }
    p.end();
    if (!busy && frameN++ % 8 === 1) {
      enc.copyBufferToBuffer(ab, 0, rbuf, 0, args.byteLength);
      busy = true;
      setTimeout(
        () =>
          rbuf
            .mapAsync(1)
            .then(() => {
              const a = new Uint32Array(rbuf.getMappedRange());
              let n = 0,
                tr = 0;
              const per = [0, 0, 0];
              let st = 0,
                full = 0;
              for (let g = 0; g < NT; g++) {
                const c = a[g * 5 + 1];
                n += c;
                tr += (c * a[g * 5]) / 3;
                per[g % 3] += c;
                if (g >= KINDS.length * 12) st += (c * a[g * 5]) / 3;
                if (c && c >= tab[g * 4 + 1]) full++;
              }
              counts = { instances: n, triangles: tr, shrubTris: st, perLod: per, full };
              rbuf.unmap();
              busy = false;
            })
            .catch(() => {
              busy = false;
            }),
        0,
      );
    }
  }
  return {
    params: knobs,
    setParams(o) {
      for (const k in o) {
        const v = +(o[k] && typeof o[k] === 'object' ? o[k].value : o[k]);
        if (!isFinite(v)) continue;
        if (k in K_) {
          K_[k] = v;
          knobs[k].value = v;
        } else if (k in params) params[k] = v;
      }
    },
    update(t, fr) {
      const m = fr.viewProj,
        row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
        R3 = row(3);
      [
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [2, -1],
      ].forEach(([i, sg], j) => {
        const r = row(i),
          p = R3.map((v, q) => v + sg * r[q]),
          l = Math.hypot(p[0], p[1], p[2]) || 1;
        U.set(
          p.map((v) => v / l),
          j * 4,
        );
      });
      const fs = Math.hypot(m[1], m[5], m[9]) || 2.14,
        th = 1 / fs;
      let fsc = Math.min(2, Math.max(0.15, fr.lodScale || th / 0.4663));
      if (fsc < 1) fsc = Math.pow(fsc, 0.75);
      fsc /= K_.detail;
      const cam = fr.camPos;
      const eye = fr.lodEye && fr.lodEye.length >= 3 ? fr.lodEye : cam;
      U.set([cam[0], cam[1], cam[2], fsc], 24);
      U.set([eye[0], eye[1], eye[2], 0], 20);
      U.set([t, fr.cut || fr.reset ? t : (fr.prevT ?? t), fr.pixelAngle || (2 * th) / fr.height, seed], 28);
      U.set([G.minX, G.minZ, 1 / G.size, G.n], 32);
      U.set([params.d0, params.d1, params.range, params.spacing], 36);
      let hx = 0,
        hz = 0;
      const sh =
        fr.shot &&
        (typeof fr.shot === 'object' ? fr.shot : shots.find((q) => q.name === fr.shot) || shots[fr.shotIndex]);
      if (sh && sh.from && sh.to && sh.from.position && sh.to.position) {
        hx = (sh.to.position[0] - sh.from.position[0]) / 2;
        hz = (sh.to.position[2] - sh.from.position[2]) / 2;
        const hl = Math.hypot(hx, hz);
        if (hl > 8) {
          hx *= 8 / hl;
          hz *= 8 / hl;
        }
      }
      U.set([hx, params.sd1, 2000, hz], 40);
      U.set([params.gain, K_.translucency, K_.selfShadow, K_.sway], 44);
      U.set([params.ms ?? 1, K_.contrast, params.ao, params.sheen], 48);
      U.set([params.debug, params.lift, params.top, params.fdepth], 52);
      U.set([params.under, params.clump * K_.patchiness, params.parallax, params.cshadow], 56);
      U.set(I ? [I.minX, I.minZ, 1 / I.size, I.n] : [0, 0, 0, 1], 76);
      U.set([K_.patchiness, K_.height, K_.dryness, K_.density], 80);
      U.set([params.mix, params.gap, params.thin, params.crisp], 84);
      U.set([params.lsp, params.ld0, params.lrange, params.lstart], 88);
      U.set([params.lwide, params.ldepth, params.brange, params.fibre], 92);
      U.set([params.core, 0, 0, 0], 112);
      const above = Math.max(0, eye[1] - G.heightAt(eye[0], eye[2]));
      const fl = Math.hypot(R3[0], R3[1], R3[2]) || 1,
        fw = [R3[0] / fl, R3[1] / fl, R3[2] / fl];
      const r0 = row(0),
        r1 = row(1),
        l0 = Math.hypot(r0[0], r0[1], r0[2]) || 1,
        l1 = Math.hypot(r1[0], r1[1], r1[2]) || 1;
      const windows = (sp, d0, pw, range, at) => {
        const out = [];
        for (let l = 0; l < C.levels; l++) {
          const bs = sp * (1 << l);
          let dmax = l < C.levels - 1 ? d0 * Math.pow(4 ** (l + 1), 1 / pw) : range;
          dmax = Math.min(dmax, range) / fsc + 2 + Math.hypot(hx, hz);
          const rad = dmax > above - 5 ? Math.sqrt(Math.max(0, dmax * dmax - Math.max(0, above - 15) ** 2)) : 0;
          let x0 = eye[0] - rad,
            x1 = eye[0] + rad,
            z0 = eye[2] - rad,
            z1 = eye[2] + rad;
          const reach = dmax + Math.hypot(eye[0] - cam[0], eye[2] - cam[2]);
          let bx0 = cam[0],
            bx1 = cam[0],
            bz0 = cam[2],
            bz1 = cam[2];
          for (const [a, b] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
            [0, 0],
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const d = [0, 1, 2].map((i) => fw[i] + ((a * r0[i]) / (l0 * l0)) * fl + ((b * r1[i]) / (l1 * l1)) * fl),
              dl = Math.hypot(...d);
            const ex = cam[0] + (d[0] / dl) * reach,
              ez = cam[2] + (d[2] / dl) * reach;
            bx0 = Math.min(bx0, ex);
            bx1 = Math.max(bx1, ex);
            bz0 = Math.min(bz0, ez);
            bz1 = Math.max(bz1, ez);
          }
          const mg = 3 + dmax * 0.05;
          x0 = Math.max(x0, bx0 - mg, G.minX);
          x1 = Math.min(x1, bx1 + mg, G.minX + G.size);
          z0 = Math.max(z0, bz0 - mg, G.minZ);
          z1 = Math.min(z1, bz1 + mg, G.minZ + G.size);
          const i0 = Math.floor(x0 / bs),
            j0 = Math.floor(z0 / bs);
          let nx = rad > 0 && x1 > x0 ? Math.ceil(x1 / bs) - i0 : 0,
            nz = rad > 0 && z1 > z0 ? Math.ceil(z1 / bs) - j0 : 0;
          nx = Math.min(nx, 1024);
          nz = Math.min(nz, 1024);
          U.set([i0, j0, nx, nz], at + l * 4);
          out.push([nx, nz]);
        }
        return out;
      };
      wins = windows(params.spacing, params.d0, C.lamPow, params.range, 60);
      wins2 = C.locks ? windows(params.lsp, params.ld0 * Math.pow(2.5, 1 / 1.35), 1.35, params.lrange, 96) : [];
      dev.queue.writeBuffer(ub, 0, U);
      sw?.vis?.frame(t, fr, U);
      if (sw)
        sw.update(eye, cam, fsc, Math.hypot(hx, hz), (reach) => {
          let bx0 = cam[0],
            bx1 = cam[0],
            bz0 = cam[2],
            bz1 = cam[2];
          for (const [a, b] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
            [0, 0],
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const d = [0, 1, 2].map((i) => fw[i] + ((a * r0[i]) / (l0 * l0)) * fl + ((b * r1[i]) / (l1 * l1)) * fl),
              dl = Math.hypot(...d);
            const ex = cam[0] + (d[0] / dl) * reach,
              ez = cam[2] + (d[2] / dl) * reach;
            bx0 = Math.min(bx0, ex);
            bx1 = Math.max(bx1, ex);
            bz0 = Math.min(bz0, ez);
            bz1 = Math.max(bz1, ez);
          }
          const mg = 3 + reach * 0.05;
          return [
            Math.max(bx0 - mg, G.minX),
            Math.min(bx1 + mg, G.minX + G.size),
            Math.max(bz0 - mg, G.minZ),
            Math.min(bz1 + mg, G.minZ + G.size),
          ];
        });
      nTiles = 0;
      nCut = 0;
      if (layers.ground) {
        const K = C.tileK / fsc,
          leaves = [],
          level = new Map();
        const visit = (lv, i, j) => {
          const size = obc * 2 ** lv,
            x = G.minX + i * size,
            z = G.minZ + j * size;
          const p = pyr[lv],
            b = j * p.n + i,
            o_ = p.occ[b];
          if (!o_) return;
          const lo = p.lo[b] - 2,
            hi = p.hi[b] + 3;
          for (let q = 0; q < 5; q++) {
            const o = q * 4,
              px = U[o] > 0 ? x + size : x,
              py = U[o + 1] > 0 ? hi : lo,
              pz = U[o + 2] > 0 ? z + size : z;
            if (U[o] * px + U[o + 1] * py + U[o + 2] * pz + U[o + 3] < 0) return;
          }
          const dx = Math.max(x - eye[0], 0, eye[0] - x - size),
            dz = Math.max(z - eye[2], 0, eye[2] - z - size),
            dy = Math.max(lo - eye[1], 0, eye[1] - hi);
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (lv > 0 && size > C.tileMin && dist < size * K) {
            level.set(lv * 1e6 + j * 1000 + i, 1);
            for (let c = 0; c < 4; c++) visit(lv - 1, i * 2 + (c & 1), j * 2 + (c >> 1));
            return;
          }
          leaves.push(lv, i, j, o_);
        };
        visit(pyr.length - 1, 0, 0);
        const coarser = (lv, i, j) => {
          const n = OB >> lv;
          return i >= 0 && j >= 0 && i < n && j < n && !level.has((lv + 1) * 1e6 + (j >> 1) * 1000 + (i >> 1));
        };
        for (let t = 0; t < leaves.length; t += 4) {
          const lv = leaves[t],
            i = leaves[t + 1],
            j = leaves[t + 2],
            size = obc * 2 ** lv;
          const bits =
            (coarser(lv, i, j - 1) ? 1 : 0) |
            (coarser(lv, i, j + 1) ? 2 : 0) |
            (coarser(lv, i - 1, j) ? 4 : 0) |
            (coarser(lv, i + 1, j) ? 8 : 0);
          let R, o;
          if (leaves[t + 3] === 2) {
            if (nTiles >= MAXT) continue;
            R = RU;
            o = nTiles++ * 4;
          } else {
            if (nCut >= MAXT) continue;
            R = RC;
            o = nCut++ * 4;
          }
          R[o] = G.minX + i * size;
          R[o + 1] = G.minZ + j * size;
          R[o + 2] = size / TN_;
          R[o + 3] = bits;
        }
        if (nTiles) dev.queue.writeBuffer(rb, 0, RU, 0, nTiles * 4);
        if (nCut) dev.queue.writeBuffer(rcb, 0, RC, 0, nCut * 4);
      }
    },
    prepare,
    prepareStage: 'afterCull',
    setSun(dir, s) {
      const d = unit(dir && dir.length >= 3 ? dir : (s || dir).dir),
        t1 = performance.now();
      if (layers.ground) {
        for (const X of [E, I])
          if (X) {
            X.relight(d);
            dev.queue.writeTexture({ texture: X.tex, origin: [0, 0, 3] }, X.D, { bytesPerRow: X.n * 4 }, [X.n, X.n, 1]);
          }
        writeMips(dev, tileT, tiles.relight(d), undefined, 0);
        if (sw) sw.setSun(d);
      }
      if (total && Math.abs(elev(d) - bakedElev) > 0.03) {
        bakedElev = elev(d);
        for (const f of tmpl.lit) f(d);
        let q = 0;
        for (const T of tmpl.T) {
          if (!T) continue;
          const m = tmpl.parts[q++];
          for (let i = 0; i < m.n; i++) {
            const o = ((T.base + i) * OV + 20) * 4;
            for (let c = 0; c < 8; c++) vb8[o + c] = m.sv[i * 8 + c];
          }
        }
        dev.queue.writeBuffer(vb, 0, va.buffer, 0, va.byteLength);
      }
      timing.sun = Math.round(performance.now() - t1);
    },
    canopy,
    swardAt(x, z) {
      let X = E;
      if (I) {
        const u = (x - I.minX) / I.size,
          v = (z - I.minZ) / I.size;
        if (u > 0.02 && v > 0.02 && u < 0.98 && v < 0.98) X = I;
      }
      if (!X.st) return null;
      const i = Math.min(X.n - 1, Math.max(0, (((x - X.minX) / X.size) * X.n) | 0)),
        j = Math.min(X.n - 1, Math.max(0, (((z - X.minZ) / X.size) * X.n) | 0)),
        k = j * X.n + i;
      let cover = X.A[k * 4] / 255;
      if (FM) {
        const a = Math.min(FC.n - 1, Math.max(0, (((x - G.minX) / G.size) * FC.n) | 0)),
          b = Math.min(FC.n - 1, Math.max(0, (((z - G.minZ) / G.size) * FC.n) | 0));
        cover = FM[(b * FC.n + a) * 2] / 255;
      }
      const T = TYPES[X.st.S0[k * 4]];
      return {
        h: X.st.H[k] * K_.height,
        dry: Math.min(1, Math.max(0, X.st.S1[k * 4 + 1] / 255 + K_.dryness)),
        cover,
        type: T.as || T.name,
      };
    },
    dev: P('dev', 0)
      ? {
          E,
          I,
          sw,
          params,
          K_,
          comp,
          G,
          L,
          wd,
          sun,
          cover,
          slabs,
          recompose(c2) {
            for (const X of [E, I])
              if (X && X.st0) {
                X.st = { S0: X.st0.S0.slice(), S1: X.st0.S1.slice(), S2: X.st0.S2.slice(), H: X.st0.H.slice() };
                X.comp = c2;
                applyComposition(X, c2, G);
                X.relight(sun);
                [X.D, X.st.S0, X.st.S1, X.st.S2, X.st.S3, X.st.S4].forEach((a, l) =>
                  dev.queue.writeTexture(
                    { texture: X.tex, origin: [0, 0, [3, 5, 6, 7, 8, 9][l]] },
                    a,
                    { bytesPerRow: X.n * 4 },
                    [X.n, X.n, 1],
                  ),
                );
              }
          },
        }
      : undefined,
    stats: () => ({
      ...counts,
      sward: sw && sw.stats(),
      tiles: nTiles,
      cutTiles: nCut,
      shrubs: nShrub,
      loadMs: timing,
      share: E.share,
    }),
    dispose() {
      for (const r of owned) r.destroy();
    },
  };
}
