import M from './models.js';
import { shader } from './shader.js';
import { plant } from './place.js';
import { loadPlan } from './plan/plan.js';
import { LODS, STEEP, lodVerts, lodIndex } from './cover.js';
import { splitCover } from './split.js';

export const preload = { textures: 'tex.bin' };

const KIND = [
  [0.78, 1.0, 0.6, 0],
  [0.98, 1.0, 0.6, 0],
  [1.0, 1.0, 0.5, 0],
  [0.8, 1.0, 0.5, 0],
  [0.95, 1.0, 0.6, 0],
  [1.0, 1.0, 0.5, 0],
];
const RAMPS = {
  1: [
    [0.09, 0.07, 0.05, 0],
    [0.07, 0.062, 0.028, 0.15],
    [0.058, 0.064, 0.018, 0.3],
    [0.098, 0.098, 0.029, 0.65],
    [0.134, 0.128, 0.038, 1],
  ],
  0: [
    [0.11, 0.075, 0.045, 0],
    [0.085, 0.07, 0.035, 0.2],
    [0.048, 0.058, 0.02, 0.35],
    [0.08, 0.09, 0.026, 0.65],
    [0.135, 0.135, 0.038, 1],
  ],
  3: [
    [0.06, 0.058, 0.02, 0],
    [0.062, 0.074, 0.017, 0.3],
    [0.096, 0.104, 0.023, 0.6],
    [0.118, 0.122, 0.03, 0.8],
    [0.33, 0.3, 0.15, 0.95],
  ],
};
const TRANS = [0.15, 0.4, 0.4, 0.4, 0.4, 0.15];

export async function createGrass(env) {
  const none = { update() {}, stats: () => ({ instances: 0 }), dispose() {} };
  const dev = env.device,
    L = env.layout;
  const P = (k, d) => +(env.param ? env.param(k, d) : d);
  const onS = P('shrubs', 1) > 0,
    onC = P('cover', 1) > 0;
  const TX = env.textures || env.ctx?.textures?.at?.(import.meta.url);
  if ((!onS && !onC) || !TX) return none;
  const t0 = performance.now(),
    tm = {};
  const pload = loadPlan(env);
  pload.catch(() => {});
  const loading = Promise.all([TX.loadAll('tex.bin'), TX.loadAll('cover.bin')]).then(([a, b]) => ({ ...a, ...b }));
  loading.catch(() => {});
  const K = {
    albedo: [1, 0.3, 2.5],
    coverAlbedo: [1, 0.3, 2.5],
    translucency: [1, 0, 3],
    selfShadow: [1, 0, 1.5],
    contrast: [1, 0.3, 2],
    skyLight: [1, 0, 3],
    sway: [1, 0, 4],
  };
  const knobs = {},
    kv = {};
  for (const k in K) {
    kv[k] = P(k, K[k][0]);
    knobs[k] = { value: kv[k], min: K[k][1], max: K[k][2], step: 0.01 };
  }
  const hid = {
    debug: P('debug', 0),
    push: P('push', 1),
    fade: P('fade', 3),
    boost: P('boost', 0.04),
    detail: P('detail', 1),
    coverHeight: P('coverHeight', 1.2),
  };
  const plan = await pload;
  let wd = env.wind?.dir || L.wind?.dir || [1, 0];
  if (wd.length === 3) wd = [wd[0], wd[2]];
  const S = plant(env, plan, M, {
    shrubs: onS,
    cover: onC,
    coverDensity: P('coverDensity', 1),
    herbDensity: P('herbDensity', 0.6),
    windRot: Math.atan2(wd[1], wd[0]),
  });
  tm.place = Math.round(performance.now() - t0);
  const MS = M.nv + 3,
    tab = new Float32Array(M.models.length * MS * 4);
  M.models.forEach((m, i) => {
    const o = i * MS * 4,
      k = KIND[m.kind];
    tab.set(
      [m.cy, m.rh, m.rv, m.kind, m.h, m.r, m.res, TRANS[m.kind], k[0] * k[1] * P('k' + m.kind, 1), m.sun, k[2], k[3]],
      o,
    );
    for (let v = 0; v < M.nv; v++)
      tab.set([m.at[v * 2], m.at[v * 2 + 1], M.views[v][0], M.views[v][1]], o + 12 + v * 4);
  });
  const rings = [];
  M.views.forEach((v, i) => {
    const l = rings[rings.length - 1];
    if (l && l[2] === v[1]) l[1]++;
    else rings.push([i, 1, v[1]]);
  });
  const ramp = new Float32Array(64 * 8 * 4);
  M.ramps.forEach((R0, k) => {
    const R = RAMPS[k] || R0;
    for (let i = 0; i < 64; i++) {
      const t = i / 63;
      let j = 0;
      while (j < R.length - 2 && t > R[j + 1][3]) j++;
      const u = Math.min(1, Math.max(0, (t - R[j][3]) / (R[j + 1][3] - R[j][3])));
      for (let c = 0; c < 3; c++) ramp[(k * 64 + i) * 4 + c] = R[j][c] + (R[j + 1][c] - R[j][c]) * u;
      ramp[(k * 64 + i) * 4 + 3] = 1;
    }
  });
  const rt = dev.createTexture({ size: [64, 8], format: 'rgba16float', usage: 6 });
  dev.queue.writeTexture({ texture: rt }, toHalf(ramp), { bytesPerRow: 512 }, [64, 8]);
  const buf = (d, usage = 128) => {
    const b = dev.createBuffer({ size: Math.max(256, d.byteLength), usage: usage | 8 });
    dev.queue.writeBuffer(b, 0, d);
    return b;
  };
  const ub = dev.createBuffer({ size: 80, usage: 64 | 8 }),
    mb = buf(tab);
  const tall = [...S.shrubs, ...S.herbs],
    tiles = S.cover,
    nT = tall.length,
    nC = tiles.length;
  const inst = new Float32Array(Math.max(1, nT + nC) * 16);
  tall.forEach((p, i) =>
    inst.set(
      [
        p.x,
        p.y,
        p.z,
        p.s,
        Math.cos(p.rot),
        Math.sin(p.rot),
        p.sy,
        p.m,
        p.tint[0],
        p.tint[1],
        p.tint[2],
        p.ph,
        p.sx,
        p.sz,
        p.sway,
        0,
      ],
      i * 16,
    ),
  );
  tiles.forEach((t, i) => inst.set([t.x, t.y, t.z, t.S, t.sx, t.sz, t.gi, i + 1], (nT + i) * 16));
  const ib = buf(inst);
  const vis = new Uint32Array(nT + nC + 4);
  for (let i = 0; i < nT; i++) vis[i] = (i | (255 << 24)) >>> 0;
  const vb = buf(vis);
  const NB = LODS.length * 2,
    buckets = Array.from({ length: NB }, () => new Uint32Array(nC)),
    bn = new Int32Array(NB),
    bo = new Int32Array(NB);
  const tb = new Float32Array(nC * 6);
  tiles.forEach((t, i) => tb.set([t.x, t.lo - 0.5, t.z, t.x + t.S, t.hi + 1.5, t.z + t.S], i * 6));
  const map = S.map || { W: 4, H: 4, D: new Uint8Array(64), at: [0], gs: [{ x0: 0, z0: 0, cell: 1, w: 4, h: 4 }] };
  const pt = dev.createTexture({ size: [map.W, map.H], format: 'rgba8unorm', usage: 6 });
  dev.queue.writeTexture({ texture: pt }, map.D, { bytesPerRow: map.W * 4 }, [map.W, map.H]);
  const T = await loading;
  tm.wait = Math.round(performance.now() - t0);
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
  const rep = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });
  const tex = (binding, visibility = 2, viewDimension = '2d') => ({ binding, visibility, texture: { viewDimension } });
  const sto = (binding) => ({ binding, visibility: 1, buffer: { type: 'read-only-storage' } });
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
      sto(1),
      sto(2),
      tex(3),
      tex(4),
      tex(5),
      { binding: 6, visibility: 3, sampler: {} },
      tex(7, 3),
      sto(8),
      tex(9, 2, '2d-array'),
      tex(10, 3, '2d-array'),
      { binding: 11, visibility: 3, sampler: {} },
    ],
  });
  const res = [
    { buffer: ub },
    { buffer: ib },
    { buffer: mb },
    T.imp.layerView(0),
    T.dir.layerView(0),
    rt.createView(),
    smp,
    pt.createView(),
    { buffer: vb },
    T.cards.view,
    T.turf.view,
    rep,
  ];
  const bg = dev.createBindGroup({ layout: bgl, entries: res.map((resource, binding) => ({ binding, resource })) });
  const has = (f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(env.commonWGSL || '');
  const SC = {
    nv: M.nv,
    map,
    rings: rings.map((r) => r.map((v) => v.toFixed(4)).join(', ')),
    gust: has('gGust'),
    vis: has('gSunVis1') ? 'gSunVis1' : 'gSunVis',
  };
  const U = new Float32Array(20);
  const writeU = () => {
    U.set([
      kv.albedo,
      kv.translucency,
      kv.selfShadow,
      kv.sway,
      kv.skyLight,
      kv.contrast,
      M.w,
      M.h,
      kv.coverAlbedo,
      hid.debug,
      hid.push,
      hid.fade,
    ]);
    U[16] = hid.boost;
    U[17] = hid.detail;
    U[18] = hid.coverHeight;
    dev.queue.writeBuffer(ub, 0, U);
  };
  U[15] = 0.001;
  writeU();
  const vcount = [...LODS.map((l) => lodVerts(l)), ...LODS.map((l) => lodVerts(l, false))];
  let xb = null;
  if (!P('split', 1)) {
    if (nT + nC)
      env.addDrawable({
        label: 'scrub-shrubs',
        code: shader(SC),
        bindGroupLayout: bgl,
        bindGroup: bg,
        castShadow: nT > 0,
        bake: false,
        contactClass: 'turf',
        order: 0,
        draw: (p) => {
          if (nT) p.draw(6, nT, 0, 0);
          for (let l = 0; l < NB; l++) if (bn[l]) p.draw(vcount[l], bn[l], 0, bo[l]);
        },
        drawShadow: (p) => {
          if (nT) p.draw(6, nT, 0, 0);
        },
      });
  } else {
    if (nT)
      env.addDrawable({
        label: 'scrub-shrubs',
        code: shader({ ...SC, only: 'imp' }),
        bindGroupLayout: bgl,
        bindGroup: bg,
        castShadow: true,
        bake: false,
        contactClass: 'turf',
        order: 0,
        draw: (p) => p.draw(6, nT, 0, 0),
        drawShadow: (p) => p.draw(6, nT, 0, 0),
      });
    if (nC) {
      const first = [],
        all = [];
      for (const cards of [true, false])
        for (const l of LODS) {
          first.push(all.length);
          for (const i of lodIndex(l, cards)) all.push(i);
        }
      xb = buf(new Uint32Array(all), 16);
      const code = shader({ ...SC, only: 'cover' }),
        two = env.hasCoverOut && P('prelit', 1) && !hid.debug ? splitCover(code, SC.vis) : null;
      const cv = {
        label: 'scrub-shrubs',
        bindGroupLayout: bgl,
        bindGroup: bg,
        castShadow: false,
        bake: false,
        contactClass: 'turf',
        order: 0,
      };
      if (two) {
        const nm = vcount.map((_, l) => lodVerts(LODS[l % LODS.length], false));
        env.addDrawable({
          ...cv,
          code: two.mat,
          draw: (p) => {
            p.setIndexBuffer(xb, 'uint32');
            for (let l = 0; l < NB; l++) if (bn[l]) p.drawIndexed(nm[l], bn[l], first[l], 0, bo[l]);
          },
        });
        env.addDrawable({
          ...cv,
          code: two.card,
          draw: (p) => {
            p.setIndexBuffer(xb, 'uint32');
            for (let l = 0; l < NB; l++)
              if (bn[l] && vcount[l] > nm[l]) p.drawIndexed(vcount[l] - nm[l], bn[l], first[l] + nm[l], 0, bo[l]);
          },
        });
      } else
        env.addDrawable({
          ...cv,
          code,
          draw: (p) => {
            p.setIndexBuffer(xb, 'uint32');
            for (let l = 0; l < NB; l++) if (bn[l]) p.drawIndexed(vcount[l], bn[l], first[l], 0, bo[l]);
          },
        });
    }
  }
  const pl = new Float32Array(20);
  function cull(f, e, pa) {
    const m = f.viewProj;
    if (!m || !nC) return;
    for (let j = 0; j < 5; j++) {
      const i = j >> 1,
        sg = j & 1 ? -1 : 1;
      for (let q = 0; q < 4; q++) pl[j * 4 + q] = m[q * 4 + 3] + (j === 4 ? -1 : sg) * m[q * 4 + i];
    }
    bn.fill(0);
    const k = (pa * 1000) / hid.detail;
    for (let t = 0; t < nC; t++) {
      const o = t * 6;
      let out = false;
      for (let j = 0; j < 20; j += 4) {
        const x = pl[j] > 0 ? tb[o + 3] : tb[o],
          y = pl[j + 1] > 0 ? tb[o + 4] : tb[o + 1],
          z = pl[j + 2] > 0 ? tb[o + 5] : tb[o + 2];
        if (pl[j] * x + pl[j + 1] * y + pl[j + 2] * z + pl[j + 3] < -1) {
          out = true;
          break;
        }
      }
      if (out) continue;
      const dx = (tb[o] + tb[o + 3]) / 2 - e[0],
        dy = tiles[t].y - e[1],
        dz = (tb[o + 2] + tb[o + 5]) / 2 - e[2],
        dl = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 0.5),
        R = tiles[t].S * 0.75,
        d = Math.max(dl - R, 0.5) * k;
      let l = 0;
      while (d > LODS[l][2]) l++;
      const b = d > STEEP[0] && -dy / (dl + R) > STEEP[1] ? l + LODS.length : l;
      buckets[b][bn[b]++] = ((nT + t) | (l << 24)) >>> 0;
    }
    let o = nT;
    for (let l = 0; l < NB; l++) {
      bo[l] = o;
      vis.set(buckets[l].subarray(0, bn[l]), o);
      o += bn[l];
    }
    if (o > nT) dev.queue.writeBuffer(vb, nT * 4, vis, nT, o - nT);
  }
  tm.total = Math.round(performance.now() - t0);
  return {
    params: knobs,
    setParams(o) {
      for (const k in o) {
        const v = +(o[k]?.value ?? o[k]);
        if (!isFinite(v)) continue;
        if (k in kv) {
          kv[k] = v;
          knobs[k].value = v;
        } else if (k in hid) hid[k] = v;
      }
      writeU();
    },
    update(t, f) {
      const e = f.lodEye || f.camPos;
      U[12] = e[0];
      U[13] = e[1];
      U[14] = e[2];
      U[15] = f.pixelAngle || (2 * Math.tan(((f.fovY || 50) * Math.PI) / 360)) / (f.height || 1080);
      dev.queue.writeBuffer(ub, 0, U);
      cull(f, e, U[15]);
    },
    liveSun: true,
    setSun() {},
    occluders: S.shrubs.filter((s) => s.h > 0.8).map((s) => ({ x: s.x, y: s.y, z: s.z, h: s.h, r: s.r })),
    stats: () => ({
      instances: nT + nC,
      shrubs: S.shrubs.length,
      herbs: S.herbs.length,
      coverTiles: nC,
      dropped: plan.dropped,
      lods: [...bn],
      triangles: 2 * nT + vcount.reduce((a, v, i) => a + (bn[i] * v) / 3, 0),
      loadMs: tm,
    }),
    dispose() {
      for (const r of [ub, mb, ib, vb, pt, rt]) r.destroy();
      xb?.destroy();
      for (const k in T) T[k].destroy?.();
    },
  };
}

function toHalf(f) {
  const o = new Uint16Array(f.length),
    f32 = new Float32Array(1),
    u32 = new Uint32Array(f32.buffer);
  for (let i = 0; i < f.length; i++) {
    f32[0] = f[i];
    const x = u32[0];
    const e = ((x >> 23) & 255) - 112;
    o[i] = e <= 0 ? 0 : ((x >> 16) & 0x8000) | (e << 10) | ((x >> 13) & 1023);
  }
  return o;
}
