import { shaderModule, storageBuffer, uniformBuffer } from '../../engine/gpu.js';
import { adaptPass } from '../gi/adapt.js';
import { FRAME_WGSL } from '../../engine/shaders.js';
import * as M from '../../engine/math.js';
import { cutOf } from '../../scene/b-cut.js';
import { bakeShot, spans, measure, keepOf, levelOf, levelAt, EDGE, BAKE, HZ } from './bake.js';
import * as W from './wgsl.js';
import { hash, fetchKept, loadKept, packKept } from './kept.js';
import { DENSITY, ALT, HIDE_DRIFT, HOST_KEEP, PER_SHOT } from './switch.js';

export const LOOK = {
  gain: 1.9,
  size: 1.0,
  cap: 3.1,
  neutral: 0.55,
  most: 8.5,
  thin: 0.88,
  near: 1.2,
  l0: 2.2,
  l1: 3.8,
  shown: 153,
  shade: 0.66,
  lit: 1.35,
  shadeR: 0.85,
  litR: 1.15,
  level: 0.5,
  cast: 0.72,
  top: 2.5,
  hold: 0.6,
  least: 0.7,
  expo: 0.3,
  fine: 1.2,
  host: HOST_KEEP,
  hostGain: 0.9,
  hostManta: 0.2,
  fleck: 1,
};

const FULL = 1.6;
const UF = 48 + W.NB * 16;

export function preload(ctx) {
  if (ctx.options?.surge !== false && ctx.options?.specks === undefined) fetchKept();
  return null;
}

export default async function create(ctx) {
  const { engine } = ctx,
    device = ctx.device || engine.device,
    S = ctx.shared?.surge;
  const mod = { name: 'f9-specks' };
  const opt = ctx.options?.specks;
  const SHOTS = S?.SHOTS || S?.shots?.map((q) => q.sh || q);
  const field = typeof S?.ambient === 'function' ? S.ambient : S?.velocity;
  if (!S?.K || !field || !Array.isArray(SHOTS) || opt === false) return mod;
  const K = S.K,
    O = typeof opt === 'object' && opt ? opt : typeof opt === 'number' ? { density: opt } : {};
  const L = { ...LOOK },
    B = { ...BAKE };
  const amp = +(S.amp ?? K.amp ?? ctx.options?.surge?.amp ?? 1);
  if (Number.isFinite(amp)) B.amp = amp;
  for (const k in O) {
    if (k in L) L[k] = O[k];
    if (k in B) B[k] = O[k];
  }
  if (O.density !== undefined) K.specks = +O.density;
  else if (K.specks === undefined) K.specks = DENSITY;
  if (HIDE_DRIFT && O.keepDrift !== true && 'drift' in K && ctx.options?.surge?.k?.drift === undefined) K.drift = 0;
  const cut = cutOf(ctx),
    land = cut.canyon;
  const clear = land?.sdf ? (x, y, z) => land.sdf(x, y, z) : () => 9;
  const mantas = (t) => {
    try {
      return [].concat(cut.bodies?.(t) || []).filter((b) => b?.pos);
    } catch (e) {
      return [];
    }
  };
  const camAt = (t) => {
    const c = S.camera ? S.camera(t) : null;
    return c?.position && c.target ? c : cut.camera(t);
  };
  const sea = land?.surfaceY ?? cut.sea ?? 0;
  let shots = [],
    loaded = null,
    baked = false;
  const stats = { loadMs: 0, amp: B.amp, host: 'none', shots: [] };
  if (S.stats && typeof S.stats === 'object') S.stats.specks = stats;
  const bake = (over) => {
    const t00 = performance.now();
    Object.assign(B, over || {});
    const velocity = (i) => (p, t, o) => {
      const v = field(p, t, o, i);
      if (v && v !== o) {
        o[0] = v[0];
        o[1] = v[1];
        o[2] = v[2];
      }
      return o;
    };
    const own = (x) => (typeof x === 'number' ? { scale: x } : x && typeof x === 'object' ? x : {});
    shots = spans(SHOTS, cut).map((sp) => {
      const id = cut.shots?.find((q) => Math.abs(q.start - sp.t0) < 0.05)?.id;
      const pt = (q) =>
        Array.isArray(q) || ArrayBuffer.isView(q) ? q : q?.c || q?.pos || q?.p || q?.at || q?.o || null;
      const sites = S.shots?.[sp.i]?.sites || [],
        holds = sp.sh.grow?.holds || [];
      const beside = [...(Array.isArray(sites) ? sites : []), ...(Array.isArray(holds) ? holds : [])]
        .map(pt)
        .filter((p) => p && p.length >= 3);
      const per = PER_SHOT.find((q) => Math.abs(q.t0 - sp.t0) < 0.05 && (sp.sh.id ?? q.id) === q.id);
      const OB = { ...B, ...per?.set, ...own(sp.sh.specks) };
      const D = bakeShot(sp, { velocity: velocity(sp.i), camera: camAt, clear, mantas, sea, beside }, OB);
      D.mixed = OB.mixed > 0 ? 1 : 0;
      D.id = sp.sh.id ?? id;
      return D;
    });
    stats.stored = false;
    stats.shots = shots.map((D) => {
      D.measured = measure(D, L.shown, camAt);
      return { id: D.id, baked: D.N, ...D.measured };
    });
    stats.loadMs = Math.round(performance.now() - t00);
    stats.amp = B.amp;
    loaded = null;
    baked = true;
  };
  const r2 = (v) => Math.round(v * 50);
  const keyNow = () =>
    hash(
      JSON.stringify([
        1,
        B,
        PER_SHOT,
        S.flowKey,
        spans(SHOTS, cut).map((sp) => [
          sp.t0,
          sp.t1,
          sp.sh.id,
          sp.sh.specks,
          sp.sh.grow?.holds,
          (S.shots?.[sp.i]?.sites || []).length,
          [0.1, 0.5, 0.9].map((k) => {
            const t = sp.t0 + (sp.t1 - sp.t0) * k,
              c = camAt(t);
            return [...c.position, ...c.target, ...mantas(t).flatMap((m) => Array.from(m.pos))].map(r2);
          }),
        ]),
      ]),
    );
  const api = {
    K: L,
    B,
    alt: ALT,
    stats,
    pack: () =>
      packKept(
        keyNow(),
        shots.map((D) => ({
          ...D,
          most: ((D) => {
            const w = L.shown * FULL;
            let b = 0;
            while (b < D.N && D.show[b] < w) b++;
            return Math.ceil(Math.max(b * 1.5, ...levelOf(D, w))) + EDGE;
          })(D),
        })),
        (D) => D.most,
      ),
    get shots() {
      return shots;
    },
    rebake: (o) => {
      bake(o);
      alloc();
    },
    ctx,
    get loadMs() {
      return stats.loadMs;
    },
  };
  engine.f9specks = api;
  globalThis.f9specks = api;
  ctx.shared.specks = api;
  mod.stats = stats;
  mod.look = [
    {
      name: 'surgeSpecks',
      about: 'floating specks: density',
      min: 0,
      max: FULL,
      default: K.specks,
      set: (v) => {
        K.specks = v;
      },
    },
    {
      name: 'specksGain',
      about: 'floating specks: contrast',
      min: 0,
      max: 3,
      default: L.gain,
      set: (v) => {
        L.gain = v;
      },
    },
  ];
  const C = GPUShaderStage.COMPUTE,
    V = GPUShaderStage.VERTEX,
    F = GPUShaderStage.FRAGMENT;
  const U = new Float32Array(UF),
    ub = uniformBuffer(device, UF * 4, 'f9.u'),
    mapB = storageBuffer(device, (4 + W.MW * W.MH * 2) * 16, 'f9.map');
  const b = (binding, type, visibility = C) => ({ binding, visibility, buffer: { type } });
  const bgl = device.createBindGroupLayout({
    entries: [
      b(0, 'uniform'),
      b(1, 'read-only-storage'),
      b(2, 'read-only-storage'),
      b(3, 'storage'),
      b(4, 'storage'),
      { binding: 5, visibility: C, texture: {} },
      { binding: 6, visibility: C, texture: { sampleType: 'depth' } },
    ],
  });
  const sm = shaderModule(device, engine.sharedWGSL() + adaptPass('f9.sim', W.SIM, engine.sharedWGSL()), 'f9.sim');
  const layout = device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, bgl] });
  const cp = (e) => device.createComputePipeline({ label: 'f9.' + e, layout, compute: { module: sm, entryPoint: e } });
  const pMap = cp('mapMain'),
    pMeter = cp('meterMain'),
    pSim = cp('simMain');
  const dbgl = device.createBindGroupLayout({
    entries: [b(0, 'read-only-storage', V | F), { binding: 1, visibility: F, texture: { sampleType: 'depth' } }],
  });
  const dm = shaderModule(device, FRAME_WGSL + W.DRAW, 'f9.draw');
  const pDraw = device.createRenderPipeline({
    label: 'f9.draw',
    layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, dbgl] }),
    vertex: { module: dm, entryPoint: 'vs' },
    fragment: {
      module: dm,
      entryPoint: 'fs',
      targets: [
        {
          format: 'rgba16float',
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
          },
        },
      ],
    },
    primitive: { topology: 'triangle-strip' },
  });
  let dyn, statB, dynB, sprB, cache;
  const alloc = () => {
    for (const x of [statB, dynB, sprB]) x?.destroy();
    const N = Math.max(1, ...shots.map((s) => s.N));
    dyn = new Float32Array(N * 8);
    statB = storageBuffer(device, N * 32, 'f9.stat');
    dynB = storageBuffer(device, N * 32, 'f9.dyn');
    sprB = storageBuffer(device, N * 64, 'f9.spr');
    cache = new Map();
    loaded = null;
  };
  const groups = (io) => {
    let m = cache.get(io.hdr.view);
    if (!m) cache.set(io.hdr.view, (m = new Map()));
    let g = m.get(io.depthView);
    if (!g) {
      g = {
        sim: device.createBindGroup({
          layout: bgl,
          entries: [
            ...[ub, statB, dynB, sprB, mapB].map((buffer, binding) => ({ binding, resource: { buffer } })),
            { binding: 5, resource: io.hdr.view },
            { binding: 6, resource: io.depthView },
          ],
        }),
        draw: device.createBindGroup({
          layout: dbgl,
          entries: [
            { binding: 0, resource: { buffer: sprB } },
            { binding: 1, resource: io.depthView },
          ],
        }),
      };
      m.set(io.depthView, g);
    }
    return g;
  };
  const active = (t) => (K.on > 0 && K.specks > 0 ? shots.find((d) => t >= d.t0 - 1e-6 && t < d.t1 - 1e-6) : null);
  const fill = (D, t) => {
    const live = K.flow > 0;
    U.set([
      L.gain,
      L.size,
      L.cap,
      L.neutral,
      0,
      live ? t : D.t0,
      L.most,
      L.thin,
      D.g0,
      D.g1,
      L.l0,
      L.l1,
      L.near,
      L.shade,
      L.lit,
      L.shadeR,
    ]);
    const pc =
      engine.cameraIsOverride || !engine.timeline?.cameraNear ? engine.camera : engine.timeline.cameraNear(t, -1 / 60);
    U.set(M.mul(engine.proj, M.lookAt(pc.position, pc.target, pc.up || [0, 1, 0])), 16);
    const w = Math.min(1, K.specks);
    U.set(
      [
        L.litR,
        L.level,
        L.cast,
        0,
        0,
        Math.max(L.top, 0.5),
        L.hold,
        L.least,
        1.09 + (L.host - 1.09) * w,
        1 + (L.hostGain - 1) * w,
        hostN,
        1 + (L.hostManta - 1) * w,
        L.expo,
        L.fine,
        D.mixed || 0,
        L.fleck,
      ],
      32,
    );
    const eye = engine.camera?.position || [0, 0, 0],
      dist = (q) => Math.hypot(q.pos[0] - eye[0], q.pos[1] - eye[1], q.pos[2] - eye[2]);
    let bs = mantas(t);
    if (bs.length > W.NB) bs = bs.slice().sort((x, y) => dist(x) - dist(y));
    for (let k = 0; k < W.NB; k++) {
      const o = 48 + k * 16,
        q = bs[k];
      if (!q || !(B.manta > 0)) {
        U.fill(0, o, o + 16);
        continue;
      }
      const e = keepOf(q, B.manta);
      U.set([e.c[0], e.c[1], e.c[2], 1, ...e.ax[0], 0, ...e.ax[1], 0, ...e.ax[2], 0], o);
    }
  };
  let hostN = 0;
  const adopt = () => {
    const H = engine.modules.find((m) => m.name === 'particles');
    if (!H || typeof H.composite !== 'function') return;
    const buf = H.outBuf,
      n = H.count;
    if (buf && n > 0 && buf.size === n * 96) {
      const tl = device.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'storage')] });
      const pipe = device.createComputePipeline({
        label: 'f9.thin',
        layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, tl] }),
        compute: { module: shaderModule(device, FRAME_WGSL + W.THIN, 'f9.thin'), entryPoint: 'thinMain' },
      });
      const bg = device.createBindGroup({
        layout: tl,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: { buffer: buf } },
        ],
      });
      hostN = n;
      stats.host = 'thinned';
      const run = H.f9run || (H.f9run = H.composite);
      H.composite = function (enc, io, s) {
        run.call(this, enc, io, s);
        const D = active(s.time);
        if (!D || (L.host >= 1 && L.hostGain >= 1 && L.hostManta >= 1)) return;
        fill(D, s.time);
        device.queue.writeBuffer(ub, 0, U);
        const c = enc.beginComputePass({ label: 'f9.thin' });
        c.setPipeline(pipe);
        c.setBindGroup(0, engine.frameBG);
        c.setBindGroup(1, bg);
        c.dispatchWorkgroups(Math.ceil(n / 64));
        c.end();
      };
    } else if (H.params && Number.isFinite(H.params.brightness)) {
      const base = H.f9base ?? (H.f9base = H.params.brightness),
        run = H.f9run || (H.f9run = H.composite);
      stats.host = 'dimmed';
      H.composite = function (enc, io, s) {
        H.params.brightness = active(s.time)
          ? base * (1 + (Math.sqrt(L.host) * L.hostGain - 1) * Math.min(1, K.specks))
          : base;
        return run.call(this, enc, io, s);
      };
    }
  };
  const setup = () => {
    if (baked) return;
    bake();
    alloc();
    adopt();
  };
  const link = () => {
    try {
      setup();
    } catch (e) {
      console.error('f9-specks: bake failed', e);
      shots = [];
      baked = true;
    }
  };
  mod.link = async () => {
    if (!baked && ctx.options?.specks === undefined && S.flowKey) {
      const t00 = performance.now(),
        kept = await loadKept(keyNow());
      if (kept && !baked) {
        shots = kept.map(({ measured, ...D }) => D);
        stats.shots = kept.map((D) => ({ id: D.id, baked: D.all, ...D.measured }));
        stats.loadMs = Math.round(performance.now() - t00);
        stats.stored = true;
        loaded = null;
        baked = true;
        alloc();
        adopt();
        return;
      }
    }
    link();
  };
  mod.afterTransparent = (enc, io, s) => {
    if (!baked) link();
    const t = s.time,
      D = active(t);
    if (!D || api.hidden) return;
    const want = L.shown * Math.min(K.specks, FULL);
    if (D.want !== want) {
      D.want = want;
      D.level = levelOf(D, want);
    }
    const u = t - D.t0,
      lv = levelAt(D, D.level, u),
      n = Math.min(D.N, Math.ceil(lv + EDGE / 2));
    if (n <= 0) return;
    if (loaded !== D) {
      device.queue.writeBuffer(statB, 0, D.stat);
      loaded = D;
    }
    const flow = Math.max(0, +K.flow || 0),
      ff = Math.min(D.NF - 1.0001, Math.max(0, (t - D.t0) * HZ)),
      f = Math.floor(ff),
      w = ff - f;
    const m = D.N * 3,
      o0 = f * m,
      T = D.T,
      vs = HZ * flow,
      st = D.stat;
    if (flow === 1) {
      for (let i = 0; i < n; i++)
        for (let a = 0; a < 3; a++) {
          const A = T[o0 + i * 3 + a],
            d = T[o0 + m + i * 3 + a] - A;
          dyn[i * 8 + a] = A + d * w;
          dyn[i * 8 + 4 + a] = d * vs;
        }
    } else {
      const C = D.lift;
      for (let i = 0; i < n; i++) {
        const r0 = st[i * 8 + 5] * m + i * 3;
        for (let a = 0; a < 3; a++) {
          const j = o0 + i * 3 + a,
            A = T[j],
            d = T[j + m] - A,
            dc = C[j + m] - C[j],
            R = T[r0 + a] + C[j] + dc * w;
          dyn[i * 8 + a] = R + (A + d * w - R) * flow;
          dyn[i * 8 + 4 + a] = (dc + (d - dc) * flow) * HZ;
        }
      }
    }
    for (let i = 0; i < n; i++) dyn[i * 8 + 3] = Math.min(1, Math.max(0, (lv - i) / EDGE + 0.5));
    if (K.specks < 1)
      for (let i = 0; i < Math.min(n, D.strays || 0); i++)
        dyn[i * 8 + 3] *= Math.min(1, Math.max(0, (K.specks * D.strays - i) / 4));
    device.queue.writeBuffer(dynB, 0, dyn, 0, n * 8);
    fill(D, t);
    U[4] = n;
    device.queue.writeBuffer(ub, 0, U);
    const g = groups(io),
      c = enc.beginComputePass({ label: 'f9.sim' });
    c.setBindGroup(0, engine.frameBG);
    c.setBindGroup(1, engine.lightBG);
    c.setBindGroup(2, g.sim);
    c.setPipeline(pMap);
    c.dispatchWorkgroups(Math.ceil(W.MW / 8), Math.ceil(W.MH / 8));
    c.setPipeline(pMeter);
    c.dispatchWorkgroups(1);
    c.setPipeline(pSim);
    c.dispatchWorkgroups(Math.ceil(n / 64));
    c.end();
    const r = enc.beginRenderPass({
      label: 'f9.draw',
      colorAttachments: [{ view: io.hdr.view, loadOp: 'load', storeOp: 'store' }],
    });
    r.setPipeline(pDraw);
    r.setBindGroup(0, engine.frameBG);
    r.setBindGroup(1, g.draw);
    r.draw(4, n);
    r.end();
  };
  return mod;
}
