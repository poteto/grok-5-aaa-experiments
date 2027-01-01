import { vkc, vkcFetch } from './vkc.js';

import { buildControl, decodeMacro, makeSurface, bakeGrid, gridH, gridC, PARAMS } from './world.js';
import { makeHero } from './hero.js';
import { loadLibrary, fetchJSON, fetchDeflated, texArr, genMips, mem, makeSunBaker, warmPipes } from './gpu.js';
import { terrainWGSL } from './shade.js';
import { wrapFar } from './far.js';
import { loadScan, loadScanCPU, SCAN_PIPES } from './scan.js';
import * as NEAR from './near.js';
import { packSlabs } from './slabs.js';
import { ICE } from './geo.js';
import { makeLod, gridIndices } from './lod.js';
import { EXTRAS } from './extras.js';
import * as FORM from './formation.js';
import { ss, sat, clamp } from './util.js';
import { decodePlanting } from './planting.js';
import { startBands, prepareBands, heroBands } from './bands.js';

const G = (r, g = r, b = r) => [r, g, b];
export const GAINS = {
  lichen: G(1.95, 1.9, 1.8),
  lichenDark: G(1.45, 1.35, 1.42),
  lichenPale: G(1.88, 1.88, 1.93),
  granite: G(1.6, 1.6, 1.55),
  shore: G(1.12, 1.16, 1.0),
  wet: G(1.6),
  moss: G(1.25, 1.2, 1.5),
  stonecrop: G(1.7, 1.45, 1.4),
  litter: G(1.5, 1.8, 1.6),
  grit: G(1.4, 1.4, 1.4),
  turf: G(1.75, 2.15, 1.4),
  dryturf: G(1.45, 1.5, 1.35),
};

export async function buildTerrain({ device, layout: L, sun, base, opts = {}, ctx = null }) {
  const T0 = performance.now(),
    times = {};
  let tl = T0;
  const lap = (k) => {
    const t = performance.now();
    times[k] = Math.round(t - tl);
    tl = t;
  };
  mem.bytes = 0;
  const P = { ...PARAMS, ...(opts.world || {}) };
  const warm = warmPipes(device, SCAN_PIPES);
  const baker = makeSunBaker(device, opts.bakeSun || sun);
  const scanP = loadScanCPU(base);
  const colP = scanP.then((m) => loadScan(device, base, m, baker, P.grain, opts.scan || {}, warm));
  const macP = vkcFetch(base + 'macro.bin');
  const bands = opts.workers === false || (opts.n || 2048) < 1024 ? null : startBands();
  const planP =
    opts.planting === false
      ? null
      : fetchDeflated(base + 'planting.bin')
          .then(decodePlanting)
          .catch(() => null);
  const lib = await fetchJSON(base + 'lib.json');
  const libP = loadLibrary(device, base, lib, baker, warm);
  const mac = decodeMacro(await macP, lib.macro);
  mac.land = await scanP;
  mac.planting = await planP;
  if (EXTRAS.includes(FORM)) await FORM.preload(L, opts);
  const ctl = buildControl(L, P);
  const surf = makeSurface(L, ctl, mac, P);
  const hero = opts.hero === false ? null : makeHero(L, ctl);
  lap('control');
  const n = opts.n || 2048;
  const grids = [];
  const banded = await prepareBands(bands, L, surf, ctl, n, P, !!hero);
  const g0 = bakeGrid(L, surf, ctl.x0, ctl.z0, ctl.size, n, null, null, sun);
  grids.push(g0);
  lap('outer');
  const cr = surf.core;
  if (cr) {
    grids.push(bakeGrid(L, surf, cr.x0, cr.z0, cr.size, n, g0, null, sun));
    lap('core');
  }
  surf.release();
  surf.ready = null;
  if (hero) {
    const size = 40,
      hx = hero.centre[0] - size / 2,
      hz = hero.centre[2] - size / 2,
      up = grids[grids.length - 1];
    grids.push(
      (banded && (await heroBands(bands, L, hero, hx, hz, size, n, up))) ||
        bakeGrid(L, surf, hx, hz, size, n, up, hero.apply, sun),
    );
    lap('hero');
  }
  const pick = (x, z) => {
    for (let l = grids.length - 1; l > 0; l--) {
      const g = grids[l],
        e = g.size * 0.002;
      if (x > g.x0 + e && z > g.z0 + e && x < g.x0 + g.size - e && z < g.z0 + g.size - e) return g;
    }
    return g0;
  };
  const heightAt = (x, z) =>
    x < g0.x0 || z < g0.z0 || x > g0.x0 + g0.size || z > g0.z0 + g0.size ? L.height(x, z) : gridH(pick(x, z), x, z);
  const sample = (x, z) => {
    const g = pick(x, z);
    return {
      rock: gridC(g, g.M0, 0, x, z),
      tone: gridC(g, g.M0, 1, x, z),
      moss: gridC(g, g.M0, 2, x, z),
      rust: gridC(g, g.M0, 3, x, z),
      dry: gridC(g, g.M1, 0, x, z),
      soil: gridC(g, g.M1, 1, x, z),
      path: gridC(g, g.M1, 2, x, z),
      shore: gridC(g, g.M1, 3, x, z),
      joint: (1 - ss(0.25, 0.45, gridC(g, g.M2, 2, x, z))) * gridC(g, g.M2, 0, x, z),
      brk: gridC(g, g.M2, 0, x, z),
      lich: gridC(g, g.M2, 1, x, z),
    };
  };
  let ext = null;
  const env = { device, L, ctl, grids, heightAt, sample, baker, sun, base, lib, opts, ctx, surf };
  const near = NEAR.nearPrepare && opts.near !== false ? await NEAR.nearPrepare(env) : null;
  for (const m of EXTRAS) if (m.prepare && !ext && opts.ext !== false) ext = await m.prepare(env);
  if (ext || near) lap('ext');
  const xb = [...(ext ? ext.bindings || [] : []), ...(near ? near.bindings || [] : [])];
  const L3 = grids.length;
  const tH = texArr(device, n, L3, 'r32float', false),
    tG = texArr(device, n, L3, 'rgba8unorm');
  let tM0 = texArr(device, n, L3, 'rgba8unorm'),
    tM1 = texArr(device, n, L3, 'rgba8unorm');
  grids.forEach((g, l) => {
    for (const [t, d] of [
      [tH, g.H],
      [tM0, g.M0],
      [tM1, g.M1],
    ])
      device.queue.writeTexture({ texture: t, origin: [0, 0, l] }, d, { bytesPerRow: n * 4 }, [n, n, 1]);
  });
  let tM2 = texArr(device, n, L3, 'rgba8unorm');
  grids.forEach((g, l) =>
    device.queue.writeTexture({ texture: tM2, origin: [0, 0, l] }, g.M2, { bytesPerRow: n * 4 }, [n, n, 1]),
  );
  const tx = await libP,
    tC = await colP;
  await warm;
  const FD = surf.slabs ? packSlabs(surf.slabs) : new Float32Array(8);
  const fb = device.createBuffer({ size: FD.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(fb, 0, FD);
  baker.grid(
    tH,
    tG,
    grids.map((g) => [
      g.cell,
      g.cell < 0.1 ? 6 : 30,
      Math.max(g.cell * 6, Math.min(5, g.cell * 30)),
      g.cell < 0.1 ? 1.6 : 1.5,
    ]),
  );
  const enc = device.createCommandEncoder();
  genMips(device, enc, tM0);
  genMips(device, enc, tM1);
  genMips(device, enc, tM2);
  baker.bake(enc);
  device.queue.submit([enc.finish()]);
  if (ctx && ctx.onSun) baker.release();
  if (device.vkBC7) {
    tM0 = await device.vkBC7(tM0, 1);
    tM1 = await device.vkBC7(tM1, 1);
    tM2 = await device.vkBC7(tM2, 1);
  }
  lap('upload');
  const U = new Float32Array(24);
  grids.forEach((g, l) => U.set([g.x0, g.z0, 1 / g.size, g.cell], l * 4));
  U.set([1, 1, +(opts.debug || 0), n], 16);
  U.set([0.9, 1, opts.parallax ?? 0, hero ? 0.7 : 0], 20);
  const ub = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ub, 0, U);
  const sRep = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const sCl = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const arr = (b, st = 'float') => ({
    binding: b,
    visibility: V,
    texture: { sampleType: st, viewDimension: '2d-array' },
  });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, buffer: {} },
      arr(1, 'unfilterable-float'),
      arr(2),
      arr(3),
      arr(4),
      arr(5),
      arr(6),
      { binding: 7, visibility: V, texture: {} },
      { binding: 8, visibility: V, texture: {} },
      { binding: 9, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 10, visibility: V, sampler: {} },
      { binding: 11, visibility: V, sampler: {} },
      arr(12),
      arr(13),
      { binding: 14, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      arr(15),
      ...xb.map((b) => ({ binding: b.binding, visibility: V, ...b.entry })),
    ],
  });
  const av = (t) => t.createView({ dimension: '2d-array' });
  const views = [tH, tG, tM0, tM1, tx.tA, tx.tD]
    .map(av)
    .concat([tx.tS0.createView({ dimension: '2d' }), tx.tS1.createView({ dimension: '2d' })]);
  const idx = gridIndices();
  const ib = device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ib, 0, idx);
  const lod = makeLod(g0, { factor: opts.lod || 4.0 });
  const perView = new Map();
  const viewState = (key) => {
    let s = perView.get(key);
    if (!s) {
      const buf = device.createBuffer({
        size: lod.data.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      const bg = device.createBindGroup({
        layout: bgl,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          ...views.map((v, i) => ({ binding: i + 1, resource: v })),
          { binding: 9, resource: { buffer: buf } },
          { binding: 10, resource: sRep },
          { binding: 11, resource: sCl },
          { binding: 12, resource: av(tM2) },
          { binding: 13, resource: av(tC.tA) },
          { binding: 14, resource: { buffer: fb } },
          { binding: 15, resource: av(tC.tD) },
          ...xb.map((b) => ({ binding: b.binding, resource: b.resource })),
        ],
      });
      perView.set(key, (s = { buf, bg, count: 0 }));
    }
    return s;
  };
  function coverGrid(cn = 2048) {
    const d = new Uint8Array(cn * cn * 8),
      sn = 1024,
      s = new Uint8Array(sn * sn * 4),
      st = cn / sn;
    const fine = hero ? grids[grids.length - 1] : null,
      cell0 = g0.size / cn;
    const RK = new Float64Array(256);
    for (let v = 0; v < 256; v++) RK[v] = ss(0.4, 0.6, v / 255);
    const row = (j) => {
      const z = g0.z0 + ((j + 0.5) / cn) * g0.size;
      for (let i = 0; i < cn; i++) {
        const x = g0.x0 + ((i + 0.5) / cn) * g0.size,
          g = pick(x, z),
          k = j * cn + i;
        const gi = clamp(((x - g.x0) / g.cell) | 0, 0, n - 1),
          gj = clamp(((z - g.z0) / g.cell) | 0, 0, n - 1),
          q = (gj * n + gi) * 4,
          h = g.H[gj * n + gi];
        const o = k * 8;
        if (h < 0) {
          d[o] = 255;
          d[o + 6] = 255;
        } else {
          let rock = RK[g.M0[q]];
          if (g === fine) {
            let r = 0;
            const e = 0.35;
            for (let a = -1; a <= 1; a++)
              for (let b = -1; b <= 1; b++) r += gridC(g, g.M0, 0, x + a * e, z + b * e) > 0.5 ? 1 : 0;
            rock = Math.max(rock, ss(0.5, 3, r));
          }
          let pv = g.M1[q + 2] / 255,
            tr = sat((pv - 0.3) / 0.7);
          if (g.cell < cell0 * 0.7) {
            const e = Math.max(1, (cell0 / g.cell / 3) | 0),
              a = clamp(gi - e, 0, n - 1),
              b = clamp(gi + e, 0, n - 1),
              c = clamp(gj - e, 0, n - 1) * n,
              f = clamp(gj + e, 0, n - 1) * n,
              M = g.M1;
            const t1 = M[(c + a) * 4 + 2] / 255,
              t2 = M[(c + b) * 4 + 2] / 255,
              t3 = M[(f + a) * 4 + 2] / 255,
              t4 = M[(f + b) * 4 + 2] / 255;
            tr =
              (tr + sat((t1 - 0.3) / 0.7) + sat((t2 - 0.3) / 0.7) + sat((t3 - 0.3) / 0.7) + sat((t4 - 0.3) / 0.7)) / 5;
            if (g !== fine) {
              const Q = g.M0;
              rock = (RK[Q[(c + a) * 4]] + RK[Q[(c + b) * 4]] + RK[Q[(f + a) * 4]] + RK[Q[(f + b) * 4]] + rock) / 5;
            }
          }
          const path = Math.max(tr, sat(pv / 0.3) * 0.12) * (1 - rock * 0.3),
            rest = (1 - rock) * (1 - tr);
          const shrub = Math.min(rest, ctl.at(ctl.C[3], x, z));
          d[o] = rock * 255;
          d[o + 1] = (rest - shrub) * 255;
          d[o + 2] = g.M1[q];
          d[o + 3] = shrub * 255;
          d[o + 4] = ctl.at(ctl.C[4], x, z) * 255;
          d[o + 5] = path * 255;
          d[o + 6] = ctl.at(ctl.C[6], x, z) * (1 - 0.75 * (1 - rock)) * 255;
          if (x > -64 && x < -8 && z > -92 && z < -36) FORM.cover(x, z, cell0, d, o);
        }
        if (i % st === 0 && j % st === 0) {
          const m = ((j / st) * sn + i / st) * 4;
          s[m] = (1 - ss(0.1, 0.5, h)) * 255;
          s[m + 1] = g.M0[q + 2];
          const e = Math.max(1, (2 / g.cell) | 0),
            c0 = gj * n + gi,
            H = g.H;
          let occ = 0;
          if (gi >= e && gj >= e && gi < n - e && gj < n - e)
            occ = Math.max(0, (H[c0 - e] + H[c0 + e] + H[c0 - e * n] + H[c0 + e * n]) / 4 - h);
          s[m + 2] = sat(occ * 2) * 255;
        }
      }
    };
    for (let j = 0; j < cn; j++) row(j);
    return { cover: { width: cn, height: cn, data: d }, surface: { width: sn, height: sn, data: s } };
  }
  const sink = FORM.sinkCode();
  let code = wrapFar(
    terrainWGSL(lib, L3, { ...GAINS, ...(opts.gains || {}) }),
    opts.far,
    P.grain,
    ICE,
    ext,
    tC.meta,
    near,
  );
  if (sink)
    code =
      sink + '\n' + code.replace('let w = vec3f(p.x, h, p.y);', 'h -= formSink(p, q);\n  let w = vec3f(p.x, h, p.y);');
  return {
    lib,
    grids,
    hero,
    ctl,
    baker,
    heightAt: sink ? (x, z) => FORM.exact(x, z, heightAt(x, z)) : heightAt,
    rawHeightAt: heightAt,
    sample: sink ? (x, z) => FORM.sample(x, z, sample(x, z)) : sample,
    coverGrid,
    bgl,
    times,
    surf,
    ext,
    near,
    code,
    bindGroup: (key) => viewState(key).bg,
    setEye(e, zoom) {
      if (L3 > 3) return;
      const E = U.subarray(12, 16);
      if (
        E[0] === Math.fround(e[0]) &&
        E[1] === Math.fround(e[1]) &&
        E[2] === Math.fround(e[2]) &&
        E[3] === Math.fround(zoom)
      )
        return;
      E.set([e[0], e[1], e[2], zoom]);
      device.queue.writeBuffer(ub, 48, E);
    },
    select(key, eye, vp, pixAngle) {
      const s = viewState(key);
      s.count = lod.select(eye, vp, pixAngle);
      if (near && near.refine) s.count = near.refine(lod.data, s.count, eye, pixAngle);
      if (s.count) device.queue.writeBuffer(s.buf, 0, lod.data, 0, s.count * 4);
      return s.count;
    },
    draw(pass, key) {
      const s = viewState(key);
      if (!s.count) return;
      pass.setIndexBuffer(ib, 'uint16');
      pass.drawIndexed(idx.length, s.count);
    },
    stats: () => ({
      tiles: viewState('main').count,
      tris: viewState('main').count * 2048,
      gpuMB: Math.round(mem.bytes / 1e6),
      times,
      ext: ext?.stats,
      near: near?.stats,
      grids: grids.map((g) => +g.cell.toFixed(3)),
    }),
    dispose() {
      ext?.dispose?.();
      near?.dispose?.();
      tC.dispose();
      [tH, tG, tM0, tM1, tM2, fb, tx.tA, tx.tD, tx.tS0, tx.tS1, ...tx.keep, ub, ib].forEach((t) => t.destroy());
      baker.dispose();
      for (const s of perView.values()) s.buf.destroy();
    },
  };
}
