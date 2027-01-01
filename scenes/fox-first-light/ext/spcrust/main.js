import { PLAN, planMatches } from '../spboot/fastload-plan.js';

import { TAP, takeHeld, keepKin, entryOf, resolve, mirror, makeModule, makePipe, makeComp } from './tap.js';
import { blank, fns, reach, layout } from './wgsl.js';
import {
  PROBE,
  SNAP,
  DIFF,
  ACC,
  COVER,
  PACK,
  CHECK,
  PEEK,
  MODES,
  CRISP,
  SEEN,
  SPOT,
  MAXV,
  TW,
  sideWords,
  look,
} from './code.js';
import {
  need,
  clamp,
  sub3,
  dot3,
  len3,
  nrm,
  noop,
  msg,
  mmul,
  minv,
  mlook,
  mproj,
  xform,
  unproj,
  grow,
} from './util.js';
import { splitter, bind, again } from './draws.js';
import { sieve, widen, assign, shares, despeckle } from './plan.js';
import { optional } from './spkeep.js';
import { cellIndices, cellGrid, liftMap, bareSpots, ALLC } from './cells.js';
import { stopwatch } from './clock.js';
import { open as __learn } from './learned.js';
import { lodOf } from './lod.js';

const isActor = (m) =>
  !m.staticShadow &&
  !m.shadowSource &&
  !!(m.hero || m.fx || /fox|fur|vole|prey|rival|snowair|plume|^fx|spray|raven|bird|breath|powder/i.test(m.name || ''));

const compiled = new WeakMap();
export function compile(dev, skipCrisp = false) {
  let c = compiled.get(dev);
  if (!c) {
    const comp = (code, label) =>
      makeComp(dev, {
        label: 'spcrust' + label,
        layout: 'auto',
        compute: { module: makeModule(dev, code, 'spcrust' + label), entryPoint: 'main' },
      });
    c = Promise.all([
      comp(PROBE, 'Probe'),
      comp(SNAP, 'Snap'),
      comp(DIFF, 'Diff'),
      comp(ACC, 'Acc'),
      comp(COVER, 'Cover'),
      comp(PACK, 'Pack'),
      comp(CHECK, 'Check'),
      comp(PEEK, 'Peek'),
      comp(MODES, 'Modes'),
      skipCrisp ? Promise.resolve(null) : comp(CRISP, 'Crisp'),
      comp(SEEN, 'Seen'),
      comp(SPOT, 'Spot'),
    ]);
    c.catch(noop);
    compiled.set(dev, c);
  }
  return c;
}

export async function build(ctx, K, cfg, R, isOn) {
  const TILE = TW * 4,
    BPT = (TILE / 64) * 1.08;
  const r = ctx.renderer,
    W = ctx.world,
    dev = r.device,
    st = W.light?.state;
  const T0 = performance.now(),
    clock = {};
  let tc = T0;
  const lap = (k) => {
    const t = performance.now();
    clock[k] = (clock[k] || 0) + Math.round(t - tc);
    tc = t;
  };
  const [CAM, WL] = await Promise.all([optional('../../world/camera.js'), optional('../../world/layout.js')]);
  const film = W.film || ctx.film;
  const cam0 = CAM?.authoredCamera || st?.CAM?.authoredCamera || (film?.cameraAt && ((t) => film.cameraAt(t)));
  const shots0 = (Array.isArray(WL?.SHOTS) && WL.SHOTS.length ? WL.SHOTS : film?.shots) || [];
  const cut = WL?.CUT || film?.cut;
  need(cam0 && shots0.length && cut, 'shot list');
  need(r.views?.depth && r.hdr && r.vel && r.normal && r.depth && r.frameBuf && r.setupFrame, 'frame targets');
  const mod = need(
    r.modules.find((m) => m.name === 'terrain' && typeof m.drawOpaque === 'function' && typeof m.update === 'function'),
    'terrain module',
  );
  const dr = mod.drawOpaque;
  const lodOn = !(K.lod <= 0),
    LH = lodOn ? lodOf(mod, 'crust', ctx) : null;
  if (LH?.skip) throw new Error('left live: asked by its detail code');
  const lver = LH?.ver ? LH.ver() : 0;
  const FL = need(layout(blank(r.commonWGSL || ''), 'Frame'), 'frame block'),
    O = {};
  for (const k in FL.at) O[k] = FL.at[k].o;
  for (const k of [
    'view',
    'proj',
    'viewProj',
    'invViewProj',
    'viewProjNJ',
    'prevViewProjNJ',
    'camPos',
    'resolution',
    'jitter',
    'camFwd',
  ])
    need(O[k] !== undefined, 'frame.' + k);
  const camAt = (t) => {
    const c = cam0(t);
    return {
      position: [...c.position],
      target: [...c.target],
      fovY: (c.fovY * Math.PI) / 180,
      up: c.up,
      filmFocus: c.focusDist,
      shotId: c.shotId,
      filmStop: c.fStop,
    };
  };
  const FW = r.width,
    FH = r.height,
    ASP = FW / FH,
    NEAR = r.settings.near || 0.05;
  const __flPlan = planMatches(ctx, FW, FH) ? PLAN.spcrust : null;
  const FMT = [r.hdr.format, r.vel.format, r.normal.format],
    ZF = r.depth.format;
  need(
    FMT[0] === 'rgba16float' && FMT[1] === 'rg16float' && FMT[2] === 'rgba16float' && ZF === 'depth32float',
    'known frame formats',
  );
  const exposure = (() => {
    const e = st?.exposure;
    return Number.isFinite(e) && e > 0 ? e : r.settings.exposure || 1;
  })();
  const trash = [];
  const keep = (x) => (trash.push(x), x);
  const TU = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
  const target = (w, h) => {
    const t = [FMT[0], FMT[1], FMT[2], ZF].map((format) =>
      dev.createTexture({ size: [w, h], format, usage: TU, label: 'spcrust' }),
    );
    return {
      w,
      h,
      t,
      v: t.map((x) => x.createView()),
      free() {
        t.forEach((x) => x.destroy());
      },
    };
  };
  const pass = (enc, T, vel = false) => {
    const p = enc.beginRenderPass({
      colorAttachments: [0, 1, 2].map((i) => ({
        view: T.v[i],
        clearValue: [0, 0, 0, 0],
        loadOp: 'clear',
        storeOp: i === 1 && !vel ? 'discard' : 'store',
      })),
      depthStencilAttachment: { view: T.v[3], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBG);
    return p;
  };
  const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  const sbuf = (n, label = 'spcrustB') =>
    dev.createBuffer({ size: Math.max(16, Math.ceil(n / 16) * 16), usage: SB, label });
  const ubuf = (n = 256) =>
    dev.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: 'spcrustU' });
  const uOf = (a, Type = Float32Array) => {
    const b = keep(ubuf(Math.max(16, a.byteLength || a.length * 4)));
    dev.queue.writeBuffer(b, 0, ArrayBuffer.isView(a) ? a : new Type(a));
    return b;
  };
  const compiling = compile(dev, !!__flPlan);
  compiling.catch(noop);
  const bgOf = (pipe, res) =>
    dev.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: res.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    });
  const run = (enc, pipe, g, x, y = 1) => {
    const c = enc.beginComputePass();
    c.setPipeline(pipe);
    c.setBindGroup(0, g);
    c.dispatchWorkgroups(x, y);
    c.end();
  };
  const read = (buf, bytes, label, off = 0, enc0) => {
    const rd = dev.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      label: 'spcrust.' + label,
    });
    const enc = enc0 || dev.createCommandEncoder();
    enc.copyBufferToBuffer(buf, off, rd, 0, bytes);
    dev.queue.submit([enc.finish()]);
    return rd.mapAsync(GPUMapMode.READ).then(() => {
      const a = rd.getMappedRange().slice(0);
      rd.unmap();
      rd.destroy();
      return a;
    });
  };
  const FS = GPUShaderStage.FRAGMENT;
  const GL = dev.createBindGroupLayout({
    label: 'spcrust',
    entries: [
      { binding: 0, visibility: FS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: FS, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: FS, buffer: { type: 'read-only-storage' } },
    ],
  });
  const info = new Map();
  const ubufs = [],
    nodes = { m: null, S: 0 };
  let S0 = null;
  const empty = r.emptyLayout ? r.emptyLayout() : null;
  const classify = (e) => {
    let I = info.get(e);
    if (I) return I;
    I = { e, kind: null, bad: null };
    info.set(e, I);
    try {
      const d = e.d,
        T = [...(d.fragment.targets || [])],
        z = d.depthStencil;
      need(T.length === 3 && T.every((t, i) => t && !t.blend && t.format === FMT[i]), 'plain opaque targets');
      need(
        z && z.format === ZF && !z.stencilFront && !z.depthBias && (d.multisample?.count || 1) === 1,
        'plain depth state',
      );
      need(!(d.vertex.buffers || []).length, 'pulled vertices');
      const L = need(TAP.layouts.get(d.layout), 'known layout');
      need(L.length >= 2 && L.length <= 4 && L[0] === r.frameLayout && empty && L[1] === empty, 'free bind group');
      const wm = T.map((t) => t.writeMask ?? 15);
      if (wm.every((m) => m === 0) && z.depthWriteEnabled && /^greater/.test(z.depthCompare)) I.kind = 'mark';
      else if (wm.every((m) => m === 15) && z.depthCompare === 'equal' && !z.depthWriteEnabled) I.kind = 'fill';
      else if (wm.every((m) => m === 15) && z.depthWriteEnabled && /^greater/.test(z.depthCompare)) I.kind = 'open';
      else throw new Error('no known pass order');
      I.L = L;
    } catch (err) {
      I.bad = msg(err);
      I.kind = null;
    }
    return I;
  };
  const sameSurface = (I, Q) => {
    if (!I.kind) return false;
    if (S0 && (I.e.d.vertex.module !== S0.vm || I.e.d.layout !== S0.layout)) return false;
    if (Q.n) for (let i = 0; i < 4; i++) if (Q.g[i] !== Q.g0[i]) return false;
    return !Q.n || Q.ib === Q.ib0;
  };
  let onFlush = noop;
  const Q = splitter(
    (p, Q) => {
      const e = entryOf(p);
      if (!e) return null;
      const I = classify(e);
      try {
        return sameSurface(I, Q) ? I : null;
      } catch {
        return null;
      }
    },
    (Q) => onFlush(Q),
  );
  const grab = (f) => {
    Q.begin(null);
    try {
      dr.call(mod, Q.pass, f);
    } finally {
      Q.end();
    }
    return Q;
  };
  let mixed = false;
  const grids = new Map(),
    gridKey = (d) => d.n + ':' + d.f0 + ':' + d.bv;
  const noteGrids = () => {
    if (lodOn)
      for (let j = 0; j < Q.n; j++) {
        const d = Q.list[j];
        if (d.f0 || d.bv || d.n !== S0.count) mixed = true;
        const k = gridKey(d);
        if (!grids.has(k) && grids.size < 8) grids.set(k, { n: d.n, f0: d.f0, bv: d.bv });
      }
  };
  const f0 = r.frameIndex,
    undo = [];
  const hold = (o, k, v = noop) => {
    const f = o?.[k];
    if (typeof f !== 'function') return;
    o[k] = v;
    undo.push(() => {
      if (o[k] === v) o[k] = f;
    });
  };
  const release = () => {
    while (undo.length) undo.pop()();
  };
  let actors = true,
    whole = false,
    hook = null;
  const lean = () => {
    const gate = (o, k) => {
      const f = o?.[k];
      if (typeof f === 'function')
        hold(o, k, function (...a) {
          if (whole) return f.apply(this, a);
        });
    };
    for (const m of r.modules) {
      if (m === mod)
        hold(m, 'drawOpaque', function (p, f) {
          if (hook) return hook(p, f);
        });
      else hold(m, 'drawOpaque');
      if (isActor(m)) hold(m, 'drawSky');
      else gate(m, 'drawSky');
      for (const k of [
        'drawTransparent',
        'drawTransparentDepth',
        'encodeTransparent',
        'encodeSplats',
        'encodeAfterOpaque',
      ])
        hold(m, k);
      if (m.name === 'snowair' && typeof m.drawShadow !== 'function' && !m.hero) hold(m, 'encodePre');
      if (isActor(m) && typeof m.drawShadow === 'function') {
        const f = m.drawShadow;
        hold(m, 'drawShadow', function (...a) {
          if (actors) return f.apply(this, a);
        });
      }
    }
    for (const k in r.stages) gate(r.stages[k], 'encode');
    for (const k in r.exStages || {})
      if (Array.isArray(r.exStages[k])) for (const s of r.exStages[k]) gate(s, 'encode');
  };
  let steps = 0,
    lastStep = null;
  let baking = null;
  const step = (t, cam, act = true) => {
    if (baking) {
      const f1 = baking;
      baking = null;
      LH.select(f1, { bake: false, done: true });
    }
    actors = act;
    steps++;
    W.physics?.sync?.(t);
    r.resetHistory?.();
    r.frameIndex = 0;
    r.render(cam, t, 1 / 60, { skipPost: noop, jitterIdx: 0 });
    lastStep = { t, act, n: steps, f: r.cur };
    return r.cur;
  };
  const stepAt = (t, cam) =>
    lastStep && lastStep.t === t && lastStep.act && lastStep.n === steps && lastStep.f === r.cur ? r.cur : step(t, cam);
  const aim = (V, P, eye, fw, w, h, dens, fi = 0) => {
    const F = r.frameData,
      VP = mmul(P, V);
    F.set(V, O.view);
    F.set(P, O.proj);
    F.set(VP, O.viewProj);
    F.set(minv(VP), O.invViewProj);
    F.set(VP, O.viewProjNJ);
    F.set(VP, O.prevViewProjNJ);
    F.set(eye, O.camPos);
    F.set(fw, O.camFwd);
    F.set([0, 0, 0, 0], O.jitter);
    F.set([w, h, 1 / w, P[5] / (2 * dens)], O.resolution);
    if (O.misc !== undefined) F[O.misc] = fi;
    dev.queue.writeBuffer(r.frameBuf, 0, F, 0, Math.min(F.length, O.camFwd + 4));
    return VP;
  };
  const restore = (F) => {
    r.frameData.set(F);
    dev.queue.writeBuffer(r.frameBuf, 0, r.frameData);
  };
  const lensAt = (c, t) => {
    try {
      return (
        r.stages.post.lens?.({
          cam: c,
          time: t,
          dt: 1 / 60,
          renderer: r,
          aspect: ASP,
          fwd: nrm(sub3(c.target, c.position)),
        }) || null
      );
    } catch {
      return null;
    }
  };
  const blurAt = (l, d) => {
    if (!l || !(l.focus > 0)) return 0;
    const v = l.cocAt ? l.cocAt(d) : Math.min(l.maxCoc || 20, Math.abs(((l.cocInf || 0) * (d - l.focus)) / d));
    return v > 0 ? (v * 1080) / (r.outH || 1080) : 0;
  };
  const stretches = [];
  let used = 0,
    serve = null;
  const __pin =
    !(
      ctx?.options?.spb1 === false ||
      ctx?.options?.spb1 === 0 ||
      (ctx?.options?.tune?.['spb1.on'] !== undefined && !(+ctx.options.tune['spb1.on'] > 0)) ||
      (ctx?.options?.tune?.['spb1.crust'] !== undefined && !(+ctx.options.tune['spb1.crust'] > 0))
    ) && ['hunt', 'catch'].every((id) => shots0.some((s) => s.id === id))
      ? { hunt: 16, catch: 15.8 }
      : null;
  const BUDGET = clamp(__pin && +K.mb === 32 ? 40 : +K.mb || 40, 4, 120) * 1e6;
  const __t2 =
    !!__pin &&
    +W.tex?.K?.on * +W.tex?.K?.snow > 0 &&
    !(
      ctx?.options?.spt2 === false ||
      ctx?.options?.spt2 === 0 ||
      (ctx?.options?.tune?.['spt2.on'] !== undefined && !(+ctx.options.tune['spt2.on'] > 0)) ||
      (ctx?.options?.tune?.['spt2.reach'] !== undefined && !(+ctx.options.tune['spt2.reach'] > 0))
    );
  if (__t2)
    for (const [id, v] of [
      ['stalk', 15.6],
      ['listen', 15.4],
    ])
      if (__pin[id] === undefined && shots0.some((s) => s.id === id)) __pin[id] = v;
  const E = +K.err || 1;
  const GAIN = cfg.force ? -1 : Math.max(0, +K.gain || 0);
  try {
    lean();
    const shots = [];
    for (const s of shots0) {
      const a = Math.max(s.t0, cut.t0),
        b = Math.min(s.t1, cut.t1);
      if (!(b - a > 0.3)) continue;
      if (cfg.skip?.includes?.(s.id)) continue;
      if (__pin && !__pin[s.id]) continue;
      {
        const __o = ctx?.options,
          __t = __o?.tune || {},
          __d = __t['sps1.drop.' + s.id],
          __z = (v) => v !== undefined && !(+v > 0);
        if (
          !(
            __o?.sps1 === false ||
            __o?.sps1 === 0 ||
            __z(__o?.sps1?.trim) ||
            __z(__t['sps1.on']) ||
            __z(__t['sps1.trim'])
          ) &&
          (__d !== undefined ? +__d > 0 : ['exit'].includes(s.id))
        )
          continue;
      }
      if (__flPlan && !__flPlan.keepShots.includes(s.id)) continue;
      const n = clamp(Math.ceil((b - a) * 15), 8, 240),
        smp = [];
      for (let i = 0; i <= n; i++) {
        const t = a + (b - a) * (0.0005 + (0.999 * i) / n),
          c = camAt(t);
        if (c.shotId !== undefined && c.shotId !== s.id) continue;
        smp.push({ t, c, f: nrm(sub3(c.target, c.position)) });
      }
      if (smp.length >= 4) shots.push({ id: s.id, a, b, smp });
    }
    need(shots.length, 'shots');
    let f = step(shots[0].smp[shots[0].smp.length >> 1].t, shots[0].smp[shots[0].smp.length >> 1].c);
    lap('first');
    let seenP = [];
    const spy = {
      setPipeline(p) {
        seenP.push(p);
      },
      setBindGroup: noop,
      setIndexBuffer: noop,
      setVertexBuffer: noop,
      draw: noop,
      drawIndexed: noop,
      drawIndirect: noop,
      drawIndexedIndirect: noop,
      setScissorRect: noop,
      setViewport: noop,
      pushDebugGroup: noop,
      popDebugGroup: noop,
      insertDebugMarker: noop,
      executeBundles: noop,
      setBlendConstant: noop,
      setStencilReference: noop,
    };
    dr.call(mod, spy, f);
    if (!seenP.length) {
      f = step(f.time, f.cam);
      dr.call(mod, spy, f);
    }
    takeHeld(dev);
    await Promise.all(seenP.map(resolve));
    grab(f);
    if (!Q.n) {
      const e = seenP[0] && entryOf(seenP[0]);
      throw new Error(
        e
          ? 'terrain: ' + (classify(e).bad || Q.bad)
          : seenP.length
            ? 'unknown terrain pipeline ' + (seenP[0]?.label || '')
            : 'no terrain draw',
      );
    }
    const I0 = Q.list[0].I,
      d0 = I0.e.d;
    S0 = {
      vm: d0.vertex.module,
      ve: d0.vertex.entryPoint || '',
      layout: d0.layout,
      L: I0.L,
      g: Q.g0.slice(),
      ib: Q.ib0,
      ibf: Q.ibf0,
      ibo: Q.ibo0,
      count: Q.list[0].n,
    };
    noteGrids();
    const opens = Q.list.slice(0, Q.n).filter((d) => d.I.kind === 'open');
    need(opens.length, 'terrain pass that writes depth');
    const dO = opens[0].I.e.d;
    const kin = [...TAP.byDesc.values()]
      .filter((e) => e.d.vertex?.module === S0.vm && e.d.layout === S0.layout)
      .map(classify)
      .filter((I) => I.kind);
    keepKin(kin.map((I) => I.e));
    const texts = [
      ...new Set(
        kin
          .filter((I) => I.kind !== 'mark')
          .map((I) => TAP.code.get(I.e.d.fragment.module))
          .filter(Boolean),
      ),
    ].map(blank);
    need(texts.length, 'shader text');
    const vtext = blank(need(TAP.code.get(S0.vm), 'shader text'));
    const reads = new Set();
    for (const s of texts) {
      const F = fns(s),
        fs = [...F.values()].filter((q) => q.stage === 'fragment');
      const roots = kin
        .filter((I) => I.kind !== 'mark')
        .map((I) => I.e.d.fragment.entryPoint)
        .filter((n) => F.has(n));
      const live = reach(F, roots.length ? roots : fs.map((q) => q.n));
      const W1 = [
        ...s.matchAll(/var\s*(?:<\s*storage\s*,\s*(?:read_write|write)\s*>\s*(\w+)|(\w+)\s*:\s*texture_storage)/g),
      ].map((m) => m[1] || m[2]);
      for (const n of live) {
        const b = F.get(n).body;
        need(!/\bdiscard\b/.test(b), 'opaque shading (cut-outs)');
        need(!W1.some((w) => new RegExp(`(?<![.\\w])${w}\\b`).test(b)), 'read-only shading');
        reads.add(b);
      }
      for (const n of roots)
        need(
          !/frag_depth|sample_mask/.test(
            F.get(n).ret + (new RegExp(`struct\\s+${F.get(n).ret}\\s*\\{[^}]*\\}`).exec(s)?.[0] || ''),
          ),
          'plain outputs',
        );
    }
    const guardI = guards([...reads].join('\n'), texts.join('\n'), FL, r.frameData.length);
    for (let gi = 2; gi < 4; gi++)
      for (const q of TAP.groups.get(S0.g[gi]) || []) {
        if (q.b.usage & 64 && q.size <= 16384 && q.off === 0) ubufs.push(mirror(q.b, 0, q.size));
        else if (q.b.usage & 128 && !nodes.m) {
          const m = new RegExp(
            `@group\\(\\s*${gi}\\s*\\)\\s*@binding\\(\\s*${q.i}\\s*\\)\\s*var\\s*<\\s*storage\\s*(?:,\\s*read\\s*)?>\\s*\\w+\\s*:\\s*array\\s*<\\s*(\\w+)\\s*>`,
          ).exec(vtext);
          const NL = m && layout(vtext, m[1]),
            first = NL && Object.entries(NL.at)[0];
          if (NL && NL.size >= 4 && first && first[1].ty === 'vec4f' && (TAP.groups.get(S0.g[gi]) || []).length === 1) {
            nodes.m = mirror(q.b, q.off, q.size);
            nodes.S = NL.size;
            nodes.gi = gi;
            nodes.i = q.i;
            nodes.size = q.size;
          }
        }
      }
    {
      let sb = 2,
        ubn = 1;
      for (const m of vtext.matchAll(/@group\(\s*(\d+)\s*\)\s*@binding\(\s*\d+\s*\)\s*var\s*<\s*(storage|uniform)/g))
        if (m[1] !== '1') {
          if (m[2] === 'storage') sb++;
          else ubn++;
        }
      need(
        sb <= (dev.limits.maxStorageBuffersPerShaderStage || 8) &&
          ubn <= (dev.limits.maxUniformBuffersPerShaderStage || 12),
        "room for buffers beside the terrain's",
      );
    }
    dev.pushErrorScope?.('validation');
    const PL = dev.createPipelineLayout({ bindGroupLayouts: [S0.L[0], GL, ...S0.L.slice(2)] });
    const badLayout = dev.popErrorScope?.();
    const lookD = (code, label) => ({
      label,
      layout: PL,
      vertex: dO.vertex,
      primitive: dO.primitive,
      depthStencil: dO.depthStencil,
      fragment: { module: makeModule(dev, code, label), entryPoint: 'crFs', targets: [...dO.fragment.targets] },
    });
    const mkLook = (mode, label) => makePipe(dev, lookD(look(1, mode), label));
    const looks = Promise.all([mkLook(1, 'spcrustFill'), mkLook(2, 'spcrustTest')]);
    looks.catch(noop);
    const __pxSrc = look(1, 1),
      __pxA = 'var o: CrO;',
      __pxB = 'let qn = vec2i(';
    const __pxJ =
      !(
        ctx?.options?.spb2 === false ||
        ctx?.options?.spb2 === 0 ||
        (ctx?.options?.tune?.['spb2.on'] !== undefined && !(+ctx.options.tune['spb2.on'] > 0)) ||
        (ctx?.options?.tune?.['spb2.pixel'] !== undefined && !(+ctx.options.tune['spb2.pixel'] > 0))
      ) &&
      dO.depthStencil.depthCompare === 'greater' &&
      /@invariant/.test(vtext) &&
      __pxSrc.split(__pxA).length === 2 &&
      __pxSrc.split(__pxB).length === 2
        ? makePipe(
            dev,
            lookD(
              __pxSrc.replace(__pxA, __pxA + ' if (sl == 0u) { discard; }').replace(__pxB, 'discard; ' + __pxB),
              'spcrustPx',
            ),
          ).catch(() => null)
        : null;
    lap('setup');
    const [probeP, snapP, diffP, accP, coverP, packP, checkP, peekP, modeP, crispP, cmpP, spotP] = await compiling;
    const PW = 480,
      PH = 272,
      BX = PW / 4,
      BY = PH / 4,
      PB = BX * BY;
    const pT = keep(target(PW, PH));
    const hostInto = (enc, T, rows = 0) => {
      const p = pass(enc, T);
      if (rows && rows < T.h) p.setScissorRect(0, 0, T.w, rows);
      if (Q.n) again(p, Q);
      p.end();
    };
    const span = (n) => ({ lo: new Float32Array(n).fill(Infinity), hi: new Float32Array(n).fill(-Infinity) });
    const filmF = span(r.frameData.length),
      filmU = ubufs.map((b) => span(b.f.length));
    const note = (S, X) => {
      for (let i = 0; i < X.length; i++) {
        const x = X[i];
        if (x < S.lo[i]) S.lo[i] = x;
        if (x > S.hi[i]) S.hi[i] = x;
      }
    };
    const watch = (F = r.frameData, U = ubufs.map((b) => b.f)) => {
      note(filmF, F);
      U.forEach((x, j) => note(filmU[j], x));
    };
    watch();
    let np = 0;
    for (const S of shots) {
      let mv = 0,
        cs = 1;
      const q0 = S.smp[0];
      for (const q of S.smp) {
        mv = Math.max(mv, len3(sub3(q.c.position, q0.c.position)));
        cs = Math.min(cs, dot3(q.f, q0.f));
      }
      S.still = mv < 1e-4 && cs > 0.9999999;
      S.np = S.still ? 2 : clamp(Math.round((S.b - S.a) * 1.2), 3, 6);
      np += S.np;
    }
    const pOut = keep(sbuf(PB * 32 * np));
    const probe = (list, buf = pOut) => {
      const at = list.map(([S, k], i) => {
        const q = S.smp[k];
        f = step(q.t, q.c, false);
        watch();
        const inv = minv(f.viewProj);
        grab(f);
        noteGrids();
        const enc = dev.createCommandEncoder();
        hostInto(enc, pT);
        run(
          enc,
          probeP,
          bgOf(probeP, [pT.v[0], pT.v[3], buf, uOf([NEAR, exposure, BX, BY, i * PB, 0, 0, 0])]),
          Math.ceil(BX / 8),
          Math.ceil(BY / 8),
        );
        dev.queue.submit([enc.finish()]);
        return { S, k, inv };
      });
      return read(buf, PB * 32 * list.length, 'probe').then((b) => {
        const PA = new Float32Array(b);
        return at.map((q, i) => {
          const A = PA.subarray(i * PB * 8, (i + 1) * PB * 8),
            pts = [];
          for (let y = 0; y < BY; y++)
            for (let x = 0; x < BX; x++) {
              const o = (y * BX + x) * 8,
                w = A[o + 3];
              if (!(w > 0)) continue;
              const cx = ((x + 0.5) / BX) * 2 - 1,
                cy = 1 - ((y + 0.5) / BY) * 2;
              for (const [ox, oy] of [
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
              ])
                pts.push(...unproj(q.inv, cx + ox / BX, cy + oy / BY, NEAR / (oy > 0 ? A[o + 5] : A[o + 4])));
            }
          return { S: q.S, k: q.k, A, pts: Float32Array.from(pts) };
        });
      });
    };
    const first = [];
    for (const S of shots)
      for (let i = 0; i < S.np; i++) first.push([S, Math.round((i / (S.np - 1)) * (S.smp.length - 1))]);
    const probed = await probe(first);
    for (const S of shots) {
      S.probes = [];
      const zs = [];
      let cov = 0;
      const avg = [0, 0, 0];
      const n = S.np;
      for (const q of probed) {
        if (q.S !== S) continue;
        const A = q.A;
        for (let o = 0; o < PB * 8; o += 8) {
          const w = A[o + 3];
          if (!(w > 0)) continue;
          cov += w;
          zs.push([A[o + 6], w]);
          for (let c = 0; c < 3; c++) avg[c] += A[o + c];
        }
        S.probes.push({ k: q.k, pts: q.pts });
      }
      S.cov = cov / n / (BX * BY);
      if (!zs.length) continue;
      zs.sort((x, y) => x[0] - y[0]);
      const pc = (q) => {
        let s = 0;
        for (const v of zs) {
          s += v[1];
          if (s >= q * cov) return v[0];
        }
        return zs[zs.length - 1][0];
      };
      S.dn = pc(0.1);
      S.dm = pc(0.5);
      S.df = pc(0.95);
      S.avg = avg.map((x) => {
        const l = Math.min(0.95, Math.pow(x / cov, 2.2));
        return l / (1 - l) / exposure;
      });
      const mid = S.smp[S.smp.length >> 1];
      S.lens = lensAt(mid.c, mid.t);
      S.blur = blurAt(S.lens, S.dm);
    }
    lap('survey');
    R.survey = shots.map(
      (S) =>
        `${S.id} ${(S.cov * 100).toFixed(0)}%` +
        (S.dm ? ` ${S.dn.toFixed(1)}-${S.dm.toFixed(1)}-${S.df.toFixed(0)}m b${S.blur.toFixed(1)}` : ''),
    );
    if (nodes.m) {
      const X = nodes.m.f,
        cnt = Math.min(64, Math.floor(nodes.m.len / 4 / nodes.S));
      let ok = cnt > 3;
      for (let i = 0; ok && i < cnt; i++) {
        const o = i * nodes.S,
          z = X[o + 2];
        ok = z > 0.01 && z < 1e5 && [X[o], X[o + 1]].every((c) => Math.abs(c / z - Math.round(c / z)) < 1e-3);
        if (!ok && lodOn && z > 0.01 && z < 0.25)
          ok = [X[o], X[o + 1]].every(
            (c) => Math.abs(c / z - Math.round(c / z)) < Math.max(1e-3, Math.abs(c / z) * 2.5e-7),
          );
      }
      if (!ok) {
        nodes.m = null;
        R.note.push('node list not understood');
      }
    }
    if (nodes.m && typeof W.terrain?.height !== 'function') nodes.m = null;
    need(nodes.m, 'node list of squares on the ground');
    if (mixed) {
      R.note.push('several grid sizes');
      const words = S0.ib.size >> 2;
      if (S0.ib.usage & 128 && S0.ibf === 'uint32' && !S0.ibo && words <= 1 << 20)
        try {
          const fb = keep(sbuf(words * 4)),
            e2 = dev.createCommandEncoder();
          run(e2, peekP, bgOf(peekP, [S0.ib, fb]), Math.ceil(words / 64));
          const A = new Uint32Array(await read(fb, words * 4, 'peek', 0, e2)),
            parts = [];
          let at = 0;
          for (const g of grids.values()) {
            const G = Math.round(Math.sqrt(g.n / 6));
            const CI =
              G * G * 6 === g.n && G % 4 === 0 && G <= 128 && g.f0 + g.n <= words
                ? cellIndices(A.subarray(g.f0, g.f0 + g.n), G)
                : null;
            if (!CI) {
              at = 0;
              break;
            }
            g.at = at;
            at += CI.length;
            parts.push(CI);
          }
          if (at) {
            const CI = new Uint32Array(at);
            let o = 0;
            for (const q of parts) {
              CI.set(q, o);
              o += q.length;
            }
            nodes.cib = dev.createBuffer({
              size: CI.byteLength,
              usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
              label: 'spcrustIdx',
            });
            dev.queue.writeBuffer(nodes.cib, 0, CI);
          }
        } catch {
          nodes.cib = null;
        }
    } else if (S0.ib.usage & 128 && S0.ibf === 'uint32' && !S0.ibo && S0.ib.size >= S0.count * 4)
      try {
        const G = Math.round(Math.sqrt(S0.count / 6)),
          words = S0.ib.size >> 2;
        if (G * G * 6 === S0.count && G % 4 === 0 && G <= 128 && words <= 1 << 20) {
          const fb = keep(sbuf(words * 4)),
            e2 = dev.createCommandEncoder();
          run(e2, peekP, bgOf(peekP, [S0.ib, fb]), Math.ceil(words / 64));
          const CI = cellIndices(new Uint32Array(await read(fb, words * 4, 'peek', 0, e2)), G);
          if (CI) {
            nodes.cib = dev.createBuffer({
              size: CI.byteLength,
              usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
              label: 'spcrustIdx',
            });
            dev.queue.writeBuffer(nodes.cib, 0, CI);
          }
        }
      } catch {
        nodes.cib = null;
      }
    if (!nodes.cib) R.note.push('nodes drawn whole');
    const [pFill, pTest] = await looks.catch((err) => {
      throw new Error('lookup does not fit: ' + msg(err));
    });
    const __px = await __pxJ;
    {
      const err = await badLayout;
      if (err) throw new Error('lookup does not fit: ' + msg(err));
    }
    lap('compile');
    const fit = (smp, i, j) => {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        fs = [0, 0, 0];
      let fov = 9;
      for (let k = i; k <= j; k++) {
        const s = smp[k],
          p = s.c.position;
        fov = Math.min(fov, s.c.fovY);
        for (let c = 0; c < 3; c++) {
          lo[c] = Math.min(lo[c], p[c]);
          hi[c] = Math.max(hi[c], p[c]);
          fs[c] += s.f[c];
        }
      }
      const ctr = lo.map((v, c) => (v + hi[c]) / 2),
        fw = nrm(fs);
      let at = (i + j) >> 1,
        bd = 1e9;
      for (let k = i; k <= j; k++) {
        const d =
          len3(sub3(smp[k].c.position, ctr)) +
          (1e-3 * Math.abs(k - (i + j) / 2)) / (j - i + 1) +
          0.05 * len3(sub3(smp[k].f, fw));
        if (d < bd) {
          bd = d;
          at = k;
        }
      }
      const eye = smp[at].c.position,
        ty = Math.tan(fov / 2);
      let mv = 0,
        cs = 1;
      for (let k = i; k <= j; k++) {
        const o = sub3(smp[k].c.position, eye),
          al = dot3(o, fw),
          d2 = dot3(o, o);
        mv = Math.max(mv, Math.sqrt(Math.max(0, d2 - al * al)) + Math.abs(al) * 0.5);
        cs = Math.min(cs, dot3(smp[k].f, fw));
      }
      const dens = FH / (2 * ty);
      return { i, j, at, eye, fw, fov, dens, k: mv * dens, ang: Math.acos(clamp(cs, -1, 1)) };
    };
    const plans = [];
    const viewOf = (q, e = 1) => {
      const t = Math.tan(q.c.fovY / 2) * e;
      return mmul(mproj(-t * ASP, t * ASP, -t, t, NEAR), mlook(q.c.position, q.f, q.c.up || [0, 1, 0]));
    };
    let peak = 0;
    const PEAK = Math.max(0, +K.peak || 0);
    const counts = (S, g) => {
      g = Math.max(g, 0);
      if (!peak || !S.frame || !PEAK) return g;
      const band = (0.08 * peak) / PEAK,
        top = clamp(S.frame - (peak - band), 0, g);
      return top + 0.3 * (g - top);
    };
    const worth = (v, g, cover, bytes) =>
      (counts(v.S, g) * Math.pow(clamp(v.dur * cover, 0.4, 6), 0.1)) / Math.pow(Math.max(bytes, 2e6) / 16e6, 0.1);
    const res0 = clamp(+K.res || 1.25, 0.5, 2.5);
    const shape = (S, i, j, res, own) => {
      const g = fit(S.smp, i, j),
        V = mlook(g.eye, g.fw, S.smp[g.at].c.up || [0, 1, 0]);
      let P =
        own ||
        S.probes.filter(
          (p, q) =>
            (p.k >= i && p.k <= j) || (p.k < i && S.probes[q + 1]?.k > i) || (p.k > j && S.probes[q - 1]?.k < j),
        );
      const nv = Math.min(j - i + 1, 8),
        seenBy = Array.from({ length: nv }, (_, u) =>
          viewOf(S.smp[Math.round(i + ((j - i) * u) / Math.max(1, nv - 1))], 1.04),
        );
      const inView = (x, y, z) => {
        for (const M of seenBy) {
          const w = M[3] * x + M[7] * y + M[11] * z + M[15];
          if (
            w > 0 &&
            Math.abs(M[0] * x + M[4] * y + M[8] * z + M[12]) <= w &&
            Math.abs(M[1] * x + M[5] * y + M[9] * z + M[13]) <= w
          )
            return true;
        }
        return false;
      };
      P = P.map((p) => {
        if (p.k >= i && p.k <= j) return p;
        const o2 = [];
        for (let o = 0; o < p.pts.length; o += 3)
          if (inView(p.pts[o], p.pts[o + 1], p.pts[o + 2])) o2.push(p.pts[o], p.pts[o + 1], p.pts[o + 2]);
        return { k: p.k, pts: Float32Array.from(o2) };
      });
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (const p of P)
        for (let o = 0; o < p.pts.length; o += 3) {
          const c = xform(V, p.pts[o], p.pts[o + 1], p.pts[o + 2]);
          if (c[2] > -0.05) continue;
          const x = -c[0] / c[2],
            y = -c[1] / c[2];
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      if (!(x1 > x0 && y1 > y0)) return null;
      const ty = Math.tan(g.fov / 2),
        lim = 1.6;
      x0 = Math.max(x0, -lim * ty * ASP * 1.3);
      x1 = Math.min(x1, lim * ty * ASP * 1.3);
      y0 = Math.max(y0, -lim * ty);
      y1 = Math.min(y1, lim * ty);
      const m = Math.max(12 / g.dens, 0.04 * ty);
      x0 -= m;
      x1 += m;
      y0 -= m;
      y1 += m;
      let k = g.dens * res;
      const maxD = Math.min(4096, dev.limits.maxTextureDimension2D || 4096);
      k = Math.min(k, maxD / (x1 - x0), maxD / (y1 - y0), Math.sqrt((3.5 * FW * FH) / ((x1 - x0) * (y1 - y0))));
      const w = Math.ceil(((x1 - x0) * k) / 8) * 8,
        h = Math.ceil(((y1 - y0) * k) / 8) * 8;
      const th = Math.min(maxD, Math.max(h, Math.ceil((2 * ty * k) / 8) * 8));
      const dt = S.smp[j].t - S.smp[i].t;
      return {
        ...g,
        S,
        V,
        P,
        own,
        edge: [1 + Math.min(0.03, (0.6 * m) / (ty * ASP)), 1 + Math.min(0.03, (0.6 * m) / ty)],
        x0,
        x1: x0 + w / k,
        y1,
        y0: y1 - h / k,
        kk: k,
        w,
        h,
        th,
        tx: w / 8,
        ty: h / 8,
        res: k / g.dens,
        dur: dt,
        bytes: w * h * 0.8 * BPT * 1.15,
      };
    };
    for (const S of shots) {
      if (!S.dm || S.cov < 0.05) continue;
      const allow = (((+K.move || 60) * FH) / 972) * (1 + 0.3 * Math.min(S.blur, 4));
      const ok = (i, j) => {
        const g = fit(S.smp, i, j);
        return g.k / Math.max(S.dm, 0.5) <= allow && g.ang < g.fov * ASP * 0.4;
      };
      const N = S.smp.length,
        dt = (S.smp[N - 1].t - S.smp[0].t) / (N - 1),
        least = Math.max(2, Math.ceil((+K.least || 0.7) / dt));
      const runs = [];
      let i = 0;
      while (i < N - 1) {
        let j = i + 1;
        if (!ok(i, j)) {
          i++;
          continue;
        }
        while (j < N - 1 && ok(i, j + 1)) j++;
        if (j - i >= least || (i === 0 && j === N - 1)) runs.push([i, j]);
        i = j;
      }
      const spans = [];
      for (const q of runs) {
        const l = spans[spans.length - 1];
        if (l && l.j === q[0]) {
          l.j = q[1];
          l.n++;
        } else spans.push({ i: q[0], j: q[1], n: 1 });
      }
      for (const sp of spans) {
        let cp = null;
        for (let n = sp.n; n <= sp.n + 2 && !cp; n++) {
          const c = Array.from({ length: n + 1 }, (_, q) => sp.i + Math.round(((sp.j - sp.i) * q) / n));
          if (c.every((v, q) => !q || ok(c[q - 1], v))) cp = c;
        }
        for (const [a, b] of cp
          ? cp.slice(1).map((v, q) => [cp[q], v])
          : runs.filter((q) => q[0] >= sp.i && q[1] <= sp.j)) {
          const v = shape(S, a, b, res0);
          if (!v) continue;
          v.guess = Math.min(S.cov, 0.7) * 3 * clamp(6 / S.dm, 0.5, 2);
          v.val = worth(v, v.guess * 0.35, 1, v.bytes);
          plans.push(v);
        }
      }
    }
    lap('plan');
    R.tried = [];
    const nameOf = (v) => `${v.S.id} ${(v.S.smp[v.i].t - cut.t0).toFixed(2)}-${(v.S.smp[v.j].t - cut.t0).toFixed(2)}`;
    const SW = GAIN > 0 ? stopwatch(dev) : null;
    let full = null;
    const fullT = () => (full ||= keep(target(FW, FH)));
    const projOf = (v, th, jx = 0, jy = 0) => {
      const dx = jx / v.kk,
        dy = jy / v.kk;
      return mproj(v.x0 + dx, v.x1 + dx, v.y1 - th / v.kk + dy, v.y1 + dy, NEAR);
    };
    let held0 = null;
    const fixed = (v, t, act, T, sc, jx = 0, jy = 0, fi = 0, then = null) => {
      let H = held0;
      if (!H || H.v !== v || H.t !== t || H.act !== act || H.n !== steps) {
        const c = camAt(t),
          f = step(t, c, act),
          F = r.frameData.slice(),
          U = ubufs.map((b) => b.f.slice());
        watch(F, U);
        const VP = Float32Array.from(mmul(projOf(v, v.th), v.V));
        const g = {
          ...f,
          cam: {
            ...f.cam,
            position: [v.eye[0] + 1e-7, v.eye[1], v.eye[2]],
            target: v.eye.map((e, i) => e + v.fw[i] * 10),
            fovY: v.fov,
          },
          viewProj: VP,
          viewProjNJ: VP,
          fwd: v.fw,
        };
        if (LH) {
          const P = projOf(v, v.th);
          Object.assign(g, {
            view: Float32Array.from(v.V),
            proj: Float32Array.from(P),
            projNJ: Float32Array.from(P),
            invViewProj: Float32Array.from(minv(mmul(P, v.V))),
            prevViewProjNJ: VP,
          });
          if (typeof LH.select === 'function') {
            baking = f;
            LH.select(g, {
              bake: true,
              views: [v.i, v.j].map((k) => ({
                position: v.S.smp[k].c.position,
                target: v.S.smp[k].c.target,
                fovY: v.S.smp[k].c.fovY,
                time: v.S.smp[k].t,
              })),
            });
          }
        }
        mod.update(g);
        grab(g);
        if (!Q.n) {
          if (baking) {
            baking = null;
            LH.select(f, { bake: false, done: true });
          }
          mod.update(f);
          throw new Error('terrain draw changed: ' + Q.bad);
        }
        H = held0 = { v, t, act, n: steps, F, U };
        if (LH) lastStep = null;
      }
      aim(v.V, projOf(v, v.th, jx, jy), v.eye, v.fw, T.w, T.h, v.dens * sc, fi);
      const enc = dev.createCommandEncoder();
      hostInto(enc, T, Math.ceil((v.h * T.h) / v.th) + 2);
      if (then) then(enc);
      dev.queue.submit([enc.finish()]);
      restore(H.F);
      return { F: H.F, U: H.U };
    };
    const UB = new ArrayBuffer(512),
      UF = new Float32Array(UB),
      UU = new Uint32Array(UB);
    const setU = (buf, L, inv, toV, toP, w, h, k, fill) => {
      UF.set(mmul(L.VP, inv), 0);
      UF.set(toV, 16);
      UF.set(toP, 32);
      UF.set(
        [
          w,
          h,
          1 / w,
          1 / h,
          L.w,
          L.h,
          L.tx,
          L.ty,
          +K.tol || 0.012,
          1.5,
          0,
          1,
          0.3,
          K.debug > 0 ? 1 : 0,
          L.spare?.[0] ?? 0.6,
          L.V,
        ],
        48,
      );
      UU[64] = (1 << (k & 31)) >>> 0;
      UU[65] = k >= 32 ? L.tx * L.ty : 0;
      UU[66] = fill ? 1 : 0;
      UU[67] = 0;
      UF.set([...L.avg, L.spare?.[1] ?? 1], 68);
      dev.queue.writeBuffer(buf, 0, UB);
    };
    const groupFor = (buf, tab, store) =>
      dev.createBindGroup({
        layout: GL,
        entries: [buf, tab, store].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    const ub = ubuf(512),
      ubT = keep(ubuf(512));
    const CW = Math.round(FW / 2 / 4) * 4,
      CH = Math.round(FH / 2 / 4) * 4;
    const cA = keep(target(CW, CH)),
      cB = keep(target(CW, CH));
    const SIDE_T = 0.12 * E,
      SHAPE_T = 0.001 * E,
      GRAIN = 4;
    const dummy = keep(sbuf(16));
    const TH = { drift: (cfg.drift || 3) * E, mean: (cfg.mean || 7) * E, big: 0.25 };
    let D0 = null;
    const drawer = (pFill) =>
      (D0 ||= (() => {
        const S = nodes.S,
          split = !!nodes.cib;
        let CAP = 8192,
          sorted = new Float32Array(CAP * S);
        let sbufN = dev.createBuffer({
          size: sorted.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
          label: 'spcrustNodes',
        });
        let sg = dev.createBindGroup({
          layout: S0.L[nodes.gi],
          entries: [{ binding: nodes.i, resource: { buffer: sbufN } }],
        });
        let cls = new Uint16Array(1024),
          keptN = 0,
          lastL = null,
          lastK = -1,
          lastN = -1,
          lastSig = '';
        let last = new Float32Array((CAP * S) / 4);
        const old = [];
        const room = (n) => {
          if (!lodOn || n > 131072) return false;
          while (CAP < n) CAP *= 2;
          const s2 = new Float32Array(CAP * S);
          s2.set(sorted);
          sorted = s2;
          old.push(sbufN);
          sbufN = dev.createBuffer({
            size: sorted.byteLength,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
            label: 'spcrustNodes',
          });
          sg = dev.createBindGroup({
            layout: S0.L[nodes.gi],
            entries: [{ binding: nodes.i, resource: { buffer: sbufN } }],
          });
          return true;
        };
        const groups = new Map(),
          plan = [];
        let mine = [];
        const per = S0.count / 16;
        const sortNodes = (L, k, Q) => {
          let top = 0,
            sig = '';
          if (mixed)
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              top = Math.max(top, d.i0 + d.c);
              sig += `${d.i0}:${d.c}:${d.n}:${d.f0}:${d.bv}` + (d.I.kind === 'open' ? 'o' : 'm');
            }
          else
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              if (d.f0 || d.bv || d.n !== S0.count) return false;
              top = Math.max(top, d.i0 + d.c);
              sig += d.i0 + ':' + d.c + (d.I.kind === 'open' ? 'o' : 'm');
            }
          if (lodOn && top * S * 4 <= nodes.m.len && top > last.length / S && top <= 16384) {
            last = new Float32Array(top * 2 * S);
            lastL = null;
          }
          if (top * S * 4 > nodes.m.len || top > last.length / S) return false;
          const X = nodes.m.f;
          const G = L.cells;
          if (G === lastL && k === lastK && top === lastN && sig === lastSig) {
            let same = true;
            for (let i = 0; i < top * S; i++)
              if (X[i] !== last[i]) {
                same = false;
                break;
              }
            if (same) return true;
          }
          lastL = null;
          groups.clear();
          plan.length = 0;
          mine = [];
          keptN = 0;
          if (cls.length < top) cls = new Uint16Array(top * 2);
          for (let i = 0; i < top; i++) {
            const m0 = G.ask(X[i * S], X[i * S + 1], X[i * S + 2], k),
              m = split || m0 === ALLC ? m0 : 0;
            cls[i] = m;
            if (m) keptN++;
          }
          if (keptN) {
            let w = 0;
            const put = (j) => {
              for (let q = 0; q < S; q++) sorted[w * S + q] = X[j * S + q];
              w++;
            };
            const gather = (g, list, kept, d) => {
              const want = kept ? ALLC : 0;
              let a = w;
              if (w + list.length > CAP && !room(w + list.length)) return false;
              for (let i = 0; i < list.length; i++) if (cls[list[i]] === want) put(list[i]);
              if (mixed) {
                if (!d) return true;
                const q = split ? grids.get(gridKey(d)) : null;
                if (split && !q) return false;
                const f1 = q ? q.at : d.f0,
                  n1 = d.n / 16;
                if (w > a) g.push({ a, c: w - a, n: d.n, f: f1, bv: d.bv });
                if (q)
                  for (let b = 0; b < 16; b++) {
                    a = w;
                    const bit = 1 << b;
                    if (w + list.length > CAP && !room(w + list.length)) return false;
                    for (let i = 0; i < list.length; i++) {
                      const m = cls[list[i]];
                      if (m !== ALLC && m && (m & bit ? 1 : 0) === kept) put(list[i]);
                    }
                    if (w > a) g.push({ a, c: w - a, n: n1, f: f1 + b * n1, bv: d.bv });
                  }
                return true;
              }
              if (w > a) g.push({ a, c: w - a, n: S0.count, f: 0 });
              if (!split) return true;
              for (let b = 0; b < 16; b++) {
                a = w;
                const bit = 1 << b;
                if (w + list.length > CAP && !room(w + list.length)) return false;
                for (let i = 0; i < list.length; i++) {
                  const m = cls[list[i]];
                  if (m !== ALLC && m && (m & bit ? 1 : 0) === kept) put(list[i]);
                }
                if (w > a) g.push({ a, c: w - a, n: per, f: b * per });
              }
              return true;
            };
            const all = [];
            if (mixed)
              for (let i = 0; i < Q.n; i++) {
                const d = Q.list[i],
                  key = `${d.i0}:${d.c}:${d.n}:${d.f0}:${d.bv}`;
                let g = groups.get(key);
                const list = [];
                for (let j = d.i0; j < d.i0 + d.c; j++) list.push(j);
                if (!g) {
                  g = [];
                  groups.set(key, g);
                  if (!gather(g, list, 0, d)) return false;
                }
                if (d.I.kind === 'open' && !gather(mine, list, 1, d)) return false;
                plan.push(g);
              }
            else
              for (let i = 0; i < Q.n; i++) {
                const d = Q.list[i],
                  key = d.i0 * 65536 + d.c;
                let g = groups.get(key);
                if (!g) {
                  g = [];
                  groups.set(key, g);
                  const list = [];
                  for (let j = d.i0; j < d.i0 + d.c; j++) list.push(j);
                  if (!gather(g, list, 0)) return false;
                }
                if (d.I.kind === 'open') for (let j = d.i0; j < d.i0 + d.c; j++) if (cls[j]) all.push(j);
                plan.push(g);
              }
            if (!gather(mine, all, 1)) return false;
            dev.queue.writeBuffer(sbufN, 0, sorted, 0, w * S);
          }
          last.set(X.subarray(0, top * S));
          lastL = G;
          lastK = k;
          lastN = top;
          lastSig = sig;
          return true;
        };
        const emit = (p, g, pipe) => {
          if (!g.length) return;
          p.setPipeline(pipe);
          for (let j = 0; j < g.length; j++) {
            const e = g[j];
            p.drawIndexed(e.n, e.c, e.f, e.bv || 0, e.a);
          }
        };
        return {
          ready(L, k, Q, f) {
            let anyOpen = false,
              odd = false;
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              if (d.I.kind === 'open') anyOpen = true;
              else if (anyOpen) odd = true;
            }
            if (!anyOpen || odd || Q.ib0 !== S0.ib) return 'draw order';
            if (!sortNodes(L, k, Q)) return 'node list';
            if (!keptN && !__px) return 'nothing kept here';
            const inv = minv(f.viewProj);
            setU(ub, L, inv, mmul(f.viewProjNJ, inv), mmul(f.prevViewProjNJ || f.viewProjNJ, inv), FW, FH, k, 1);
            return '';
          },
          emit(p, L, Q) {
            if (__px && !keptN) {
              bind(p, Q);
              for (let i = 0; i < Q.n; i++) {
                const d = Q.list[i];
                if (d.I.kind !== 'open') {
                  p.setPipeline(d.p);
                  p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
                }
              }
              p.setBindGroup(1, L.g);
              p.setPipeline(__px);
              for (let i = 0; i < Q.n; i++) {
                const d = Q.list[i];
                if (d.I.kind === 'open') p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
              }
              p.setBindGroup(1, Q.g0[1] || r.emptyBG);
              for (let i = 0; i < Q.n; i++) {
                const d = Q.list[i];
                if (d.I.kind === 'open') {
                  p.setPipeline(d.p);
                  p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
                }
              }
              return;
            }
            const kept = () => {
              p.setBindGroup(1, L.g);
              emit(p, mine, pFill);
              if (__px) for (let i = 0; i < Q.n; i++) if (Q.list[i].I.kind === 'open') emit(p, plan[i], __px);
              p.setBindGroup(1, Q.g0[1] || r.emptyBG);
            };
            bind(p, Q);
            p.setBindGroup(nodes.gi, sg);
            if (split) p.setIndexBuffer(nodes.cib, 'uint32');
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              if (d.I.kind !== 'open') emit(p, plan[i], d.p);
            }
            kept();
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              if (d.I.kind === 'open') emit(p, plan[i], d.p);
            }
          },
          cls: () => [keptN, lastN, plan.reduce((s, g) => s + g.length, mine.length)],
          free() {
            sbufN.destroy();
            for (const b of old) b.destroy();
          },
        };
      })());
    let outT = null,
      outF = r.outFormat || r.swapFormat,
      postOk = !!(outF && r.outW && r.outH && typeof r.stages.post.encode === 'function') && K.post > 0,
      tried = false;
    const outView = (i) => {
      outT ||= [0, 1].map(() => {
        const t = keep(dev.createTexture({ size: [r.outW, r.outH], format: outF, usage: TU, label: 'spcrustOut' }));
        return { t, v: t.createView() };
      });
      return outT[i].v;
    };
    const frame = (t, cam, i, fn, n, from = t) => {
      if (!postOk) return false;
      try {
        r.resetHistory?.();
        r.frameIndex = 100;
        actors = true;
        whole = true;
        hook = fn;
        for (let k = 0; k < n; k++) {
          const tt = Math.max(from, t - (n - 1 - k) / 60);
          W.physics?.sync?.(tt);
          steps++;
          r.render(tt === t ? cam : camAt(tt), tt, 1 / 60, { outView: outView(i), jitterIdx: k });
        }
        return true;
      } catch (err) {
        postOk = false;
        R.note.push('post not probed: ' + msg(err));
        return false;
      } finally {
        whole = false;
        hook = null;
        r.resetHistory?.();
      }
    };
    const hostDraw = (p, f) => dr.call(mod, p, f);
    const hostLook = async (t, cam, n, from) => {
      if (tried || !postOk) return postOk && frame(t, cam, 0, hostDraw, n, from);
      tried = true;
      let why = '';
      for (const fm of [...new Set([outF, 'rgba8unorm', 'bgra8unorm'])]) {
        if (fm !== outF) {
          outF = fm;
          outT?.forEach((o) => o.t.destroy());
          outT = null;
        }
        dev.pushErrorScope('validation');
        const ok = frame(t, cam, 0, hostDraw, n, from);
        const err = await dev.popErrorScope();
        if (!ok) return false;
        if (!err) return true;
        why = msg(err);
      }
      postOk = false;
      R.note.push('post not probed: ' + why);
      return false;
    };
    let seenB = null;
    const compare = async (own) => {
      seenB ||= keep(sbuf(64));
      const enc = dev.createCommandEncoder();
      enc.clearBuffer(seenB);
      run(enc, cmpP, bgOf(cmpP, [outView(0), outView(1), own, seenB]), Math.ceil(r.outW / 16), Math.ceil(r.outH / 16));
      const C = new Uint32Array(await read(seenB, 64, 'seen', 0, enc));
      if (C[0] < 1500) return null;
      const flat = !(C[2] > C[0] * 4);
      const part = (a, b) => (a > C[0] * 0.5 ? b / a : 0);
      return {
        n: C[0],
        err: C[1] / 16 / C[0],
        ratio: flat ? 1 : C[3] / C[2],
        flat,
        drift: C[6] ? C[4] / 16 / C[6] : 0,
        blot: C[5] / 16,
        two: flat ? null : [part(C[8], C[9]), part(C[10], C[11])],
        smooth: C[15] ? C[12] / C[15] : 0,
        seam: C[15] ? C[13] / C[15] : 0,
        patch: C[15] ? C[14] / C[15] : 0,
      };
    };
    if (__flPlan) {
      for (const S of shots) if (__flPlan.frame[S.id]) S.frame = __flPlan.frame[S.id];
      peak = Math.max(...Object.values(__flPlan.frame));
      R.frame = { ...__flPlan.frame };
    } else if (__pin) {
      R.frame = {};
      for (const S of shots) S.frame = R.frame[S.id] = __pin[S.id];
      peak = Math.max(...Object.values(__pin));
    } else if (SW && PEAK > 0)
      try {
        const cands = [...new Set(plans.map((v) => v.S))];
        const all = plans.reduce((s, v) => s + v.bytes, 0);
        if (
          cands.length > 1 &&
          all > BUDGET &&
          outF &&
          r.outW &&
          r.outH &&
          typeof r.stages.post.encode === 'function'
        ) {
          const view = outView(0);
          release();
          dev.pushErrorScope?.('validation');
          let badF = null;
          try {
            let first = true;
            for (const S of cands) {
              for (const u of S.b - S.a > 4.5 ? [0.4, 0.8] : [0.6]) {
                const t0 = clamp(S.a + (S.b - S.a) * u, S.a + 0.01, Math.max(S.a + 0.01, S.b - 0.25));
                r.resetHistory?.();
                r.frameIndex = 100;
                const play = (i) => {
                  const t = Math.min(S.b - 0.005, t0 + i / 60);
                  W.physics?.sync?.(t);
                  steps++;
                  r.render(camAt(t), t, 1 / 60, { outView: view, jitterIdx: i });
                };
                const got = await SW.frames(play, first ? 2 : 1);
                first = false;
                if (got.length) S.frame = Math.max(S.frame || 0, Math.min(...got));
              }
            }
          } finally {
            lean();
            r.resetHistory?.();
            held0 = null;
            badF = await dev.popErrorScope?.();
          }
          if (!badF && cands.every((S) => S.frame)) {
            peak = Math.max(...cands.map((S) => S.frame));
            R.frame = Object.fromEntries(cands.map((S) => [S.id, +S.frame.toFixed(2)]));
          }
        }
      } catch (err) {
        peak = 0;
        R.note.push('no frame timing: ' + msg(err));
      }
    lap('frames');
    if (__flPlan) {
      for (const v of plans) if (__flPlan.cost[v.S.id]) v.cost = __flPlan.cost[v.S.id];
      R.cost = { ...__flPlan.cost };
    } else if (SW)
      try {
        const timed = new Map();
        let cands = [...new Set(plans.map((v) => v.S))];
        if (peak)
          cands = cands
            .sort((a, b) => b.frame - a.frame)
            .filter((S, i) => i < 2 || (i < 3 && peak - S.frame < 0.06 * peak));
        for (const S of cands) {
          const mineV = plans.filter((v) => v.S === S),
            v0 = mineV[mineV.length >> 1],
            q = S.smp[v0.at];
          f = step(q.t, q.c);
          grab(f);
          const T = fullT(),
            c = Q.n ? await SW.cost((enc) => hostInto(enc, T)) : null;
          if (!c) continue;
          timed.set(S, c);
          S.timedAt = v0.at;
          for (const v of mineV) v.cost = c;
        }
        if (timed.size) {
          R.cost = Object.fromEntries([...timed].map(([S, c]) => [S.id, +c.toFixed(2)]));
          let sc = 0,
            sg = 0;
          for (const [S, c] of timed) {
            sc += c;
            sg += plans.find((v) => v.S === S).guess;
          }
          for (let i = plans.length - 1; i >= 0; i--) {
            const v = plans[i];
            v.cost ||= (v.guess * sc) / sg;
            if (!__pin && v.cost * 0.67 < GAIN) {
              R.tried.push(`${nameOf(v)}: terrain costs only ${v.cost.toFixed(2)} ms`);
              plans.splice(i, 1);
            }
          }
        }
      } catch (err) {
        R.note.push('no timing: ' + msg(err));
      }
    lap('cost');
    const __L = await __learn(ctx, R, postOk && !cfg.force && (__flPlan || globalThis.__spcrustLearn), {
      CAM,
      WL,
      cut,
      cam: cam0,
      texts: [vtext, ...texts],
      sig: [{ ...K, on: 1, tol: 0, debug: 0 }, cfg, guardI, ubufs.map((b) => b.f.length), r.frameData.length, exposure],
    });
    const bake = async (v, room) => {
      const own = [],
        mine = (x) => (own.push(x), x);
      try {
        const { tx, ty, w, h } = v,
          N = tx * ty;
        const VP = mmul(mproj(v.x0, v.x1, v.y0, v.y1, NEAR), v.V),
          inv = minv(VP);
        const tA = v.S.smp[v.i].t,
          tB = v.S.smp[v.j].t;
        let vis = new Uint8Array(N);
        for (const p of v.P)
          for (let o = 0; o < p.pts.length; o += 3) {
            const c = xform(VP, p.pts[o], p.pts[o + 1], p.pts[o + 2]);
            if (c[3] <= 0) continue;
            const x = Math.floor(((c[0] / c[3]) * 0.5 + 0.5) * tx),
              y = Math.floor((0.5 - (c[1] / c[3]) * 0.5) * ty);
            if (x >= 0 && y >= 0 && x < tx && y < ty) vis[y * tx + x] = 1;
          }
        vis = grow(vis, tx, ty, Math.ceil((v.kk * 2 * Math.tan(v.fov / 2)) / BY / 8) + 2);
        const big = mine(target(w, v.th));
        const tEye = v.S.smp[v.at].t;
        const covB = mine(sbuf(N * 16));
        fixed(v, tEye, false, big, 1, 0, 0, 0, (enc) =>
          run(enc, coverP, bgOf(coverP, [big.v[3], covB, uOf([tx, 0, 0, 0], Uint32Array), big.v[2]]), tx, ty),
        );
        var cov = new Float32Array(await read(covB, N * 16, 'cover'));
        const at = [],
          idx = new Int32Array(N).fill(-1);
        for (let i = 0; i < N; i++)
          if (vis[i] && cov[i * 4] > 0) {
            idx[i] = at.length;
            at.push(i);
          }
        const n = at.length;
        if (n < 50) return { why: 'no ground seen' };
        const code = (i) => (i % tx) | (((i / tx) | 0) << 16);
        const per = n * 96,
          maxS = Math.max(
            6,
            Math.min(
              40,
              Math.floor(
                Math.min(
                  ((v.dur * 5 > 56e6 / (n * 64) - MAXV ? 100e6 : 56e6) * per) / (n * 64),
                  dev.limits.maxStorageBufferBindingSize * 0.8,
                  (dev.limits.maxBufferSize || 256e6) * 0.8,
                ) / per,
              ) - MAXV,
            ),
          );
        const S = clamp(
          Math.round(v.dur * (__px ? 2 * (+K.rate || 8) : +K.rate || 8)),
          Math.min(5, maxS),
          Math.min(maxS, 24),
        );
        const tOf = (k) => tA + ((tB - tA) * (k + 0.5)) / S;
        const tSnap = (k) => (k === 0 ? tA : k === S - 1 ? tB : tOf(k));
        const copies = clamp(Math.round(+K.copies || 1), 1, MAXV);
        const small = mine(target(w / 2, Math.ceil(v.th / 2)));
        const list = mine(sbuf(n * 4));
        dev.queue.writeBuffer(list, 0, Uint32Array.from(at, code));
        const snaps = mine(sbuf(per * (S + MAXV))),
          side0 = n * 16 * (S + MAXV),
          deep0 = side0 + n * 4 * (S + MAXV);
        const across = Math.min(n, 4096);
        const snap = (t, act, slot) => {
          const u = new ArrayBuffer(48);
          new Uint32Array(u, 0, 4).set([n, across, slot * n * 16, side0 + slot * n * 4]);
          new Float32Array(u, 16, 4)[0] = exposure;
          new Uint32Array(u, 32, 4)[0] = deep0 + slot * n * 4;
          return fixed(v, t, act, small, 1, 0, 0, 0, (enc) =>
            run(
              enc,
              snapP,
              bgOf(snapP, [small.v[0], small.v[3], snaps, uOf(new Uint8Array(u)), list, small.v[2]]),
              across,
              Math.ceil(n / across),
            ),
          );
        };
        const seen = [];
        const __id = [v.S.id, v.i, v.j, v.eye.join(), v.fw.join()].join('|'),
          __geo = { geo: [v.x0, v.y1, 8 / v.kk], tx, ty, fh: FH, at, idx };
        let __got = __L.get(__id, n, S, N, v.S.avg, __geo);
        const __put = __L.put(__id, __geo);
        if (!__got) for (let k = 0; k < S; k++) seen.push(snap(tSnap(k), true, k));
        const G = { n, S, tx, ty, at: Int32Array.from(at), idx };
        const nc = Math.min(S, S > 16 ? 4 : 3),
          dOut = mine(sbuf(n * S * 4 * nc));
        let keen = 1;
        const diffU = (ref, c, what = 0) => {
          const u = new ArrayBuffer(48);
          new Uint32Array(u, 0, 4).set([n, ref * n * 16, 0, c * n * S]);
          new Float32Array(u, 16, 4).set([14 * E, SIDE_T, SHAPE_T, keen]);
          new Uint32Array(u, 32, 4).set([side0, deep0, what, 0]);
          return uOf(new Uint8Array(u));
        };
        const report = async (ref, what, rows) => {
          const enc = dev.createCommandEncoder();
          run(enc, diffP, bgOf(diffP, [snaps, dOut, diffU(ref, 0, what)]), Math.ceil(n / 64), rows);
          return new Uint32Array(await read(dOut, n * 4 * rows, 'diff', 0, enc));
        };
        const __probe = async () => sieve(await report(S, 0, 1), TH)[0];
        if (__got) {
          keen = __got.keen;
          const q1 = snap(tSnap(__got.probe), true, 0);
          snap(tSnap(__got.refs[0].k), false, S);
          const near = (G, X) =>
            G.every(([i, lo, hi]) => {
              const x = X[i],
                e = 0.02 * Math.max(Math.abs(lo), Math.abs(hi), 0.05) + 0.25 * (hi - lo);
              return x >= lo - e && x <= hi + e;
            });
          const same = [q1].every((q) => near(__got.g, q.F) && __got.u.every((G, j) => near(G, q.U[j])));
          if (!same) {
            R.learned.missed++;
            R.learned.why = 'light differs from the record';
            __got = null;
          } else if (!__got.agrees(await __probe())) __got = null;
          if (!__got) {
            keen = 1;
            for (let k = 0; k < S; k++) seen.push(snap(tSnap(k), true, k));
          }
        }
        let grain = 0;
        if (__got) {
          grain = __got.grain;
          keen = __got.keen;
        } else {
          const C = await report(S >> 1, 1, 1),
            H = new Uint32Array(170);
          let tot = 0;
          for (let i = 0; i < n; i++)
            if (C[i]) {
              H[Math.min(169, C[i] - 1)]++;
              tot++;
            }
          let acc = 0;
          for (let i = 0; i < 170 && tot; i++) {
            acc += H[i];
            if (acc >= tot / 2) {
              grain = i / 4;
              break;
            }
          }
          if (tot > 50 && GRAIN > 0) keen = clamp(Math.sqrt(GRAIN / Math.max(grain, 0.25)), 1, 1.6);
        }
        const diffs = async (refs) => {
          const enc = dev.createCommandEncoder();
          refs.forEach((ref, c) => run(enc, diffP, bgOf(diffP, [snaps, dOut, diffU(ref, c)]), Math.ceil(n / 64), S));
          const all = new Uint32Array(await read(dOut, n * S * 4 * refs.length, 'diff', 0, enc));
          return refs.map((_, c) => {
            const D = all.subarray(c * n * S, (c + 1) * n * S),
              [B, H] = sieve(D, TH);
            return despeckle(G, B, H);
          });
        };
        const diff = async (ref) => (await diffs([ref]))[0];
        const ck = Array.from({ length: nc }, (_, c) => Math.min(S - 1, Math.floor(((c + 0.5) / nc) * S)));
        const cands = (__got ? [] : await diffs(ck)).map((B, c) => ({ k: ck[c], B }));
        const open = new Uint8Array(n * S).fill(1),
          refs = [];
        let liftJ = null;
        const g = Math.max(0, Math.round(+K.grow || 0));
        const least = Math.max(2, Math.round(S * 0.2));
        for (let c = 0; c < copies; c++) {
          let best = null,
            bs = 0;
          for (const q of cands) {
            if (q.used) continue;
            let s = 0;
            for (let i = 0; i < open.length; i++) if (open[i] && !q.B[i]) s++;
            if (s > bs) {
              bs = s;
              best = q;
            }
          }
          if (!best || (c && bs < n * S * 0.04)) break;
          best.used = true;
          const t = tSnap(best.k);
          snap(t, false, S + c);
          if (!c) liftJ = read(snaps, n * 16, 'lift', (deep0 + S * n * 4) * 4).catch(() => null);
          const B = await diff(S + c);
          for (let i = 0; i < open.length; i++) if (!B[i]) open[i] = 0;
          refs.push({ k: best.k, t, B, W: widen(G, B, __px && g ? g + 1 : g, 1) });
        }
        if (__got) {
          for (const q of __got.refs)
            refs.push({
              k: q.k,
              t: tSnap(q.k),
              B: q.B,
              W: widen(G, q.B, typeof __px !== 'undefined' && __px && g ? g + 1 : g, 1),
            });
          liftJ = read(snaps, n * 16, 'lift', (deep0 + S * n * 4) * 4).catch(() => null);
        } else if (__put && refs.length) {
          const probe = refs[0].k < S / 2 ? S - 1 : 0;
          const __u = new ArrayBuffer(48);
          new Uint32Array(__u, 0, 4).set([n, S * n * 16, probe * n * 16, 0]);
          new Float32Array(__u, 16, 4).set([14 * E, SIDE_T, SHAPE_T, keen]);
          new Uint32Array(__u, 32, 4).set([side0, deep0, 0, 0]);
          const __enc = dev.createCommandEncoder();
          run(__enc, diffP, bgOf(diffP, [snaps, dOut, uOf(new Uint8Array(__u))]), Math.ceil(n / 64), 1);
          __put.learn({
            n,
            S,
            N,
            avg: v.S.avg,
            grain,
            keen,
            probe,
            P: sieve(new Uint32Array(await read(dOut, n * 4, 'diff', 0, __enc)), TH)[0],
            refs,
          });
        }
        if (!refs.length) return { why: 'ground never holds still' };
        lap('learn');
        let A = assign(
          G,
          refs.map((q) => q.W),
          null,
          least,
        );
        if (refs.length > 1) {
          let more = 0;
          for (let i = 0; i < A.pick.length; i++) if (A.pick[i] > 1) more++;
          if (more < n * S * 0.03) {
            refs.length = 1;
            A = assign(G, [refs[0].W], null, least);
          }
        }
        const V = refs.length;
        let total = 0;
        for (const u of A.use) total += u;
        if (!total) return { why: 'ground never holds still' };
        const floorS = cfg.force ? -1 : +K.serve || 0.5;
        {
          const sh = shares(G, A.pick);
          let on = 0,
            top = 0;
          for (const s of sh) {
            if (s >= floorS) on++;
            if (s > top) top = s;
          }
          if (on / S < 0.3) return { why: `only ${(100 * top).toFixed(0)}% holds still` };
        }
        if (total * TILE > room) return { over: total * TILE * 1.1 };
        const modeB = mine(sbuf(N * 4 * V)),
          order = [];
        for (let c = V - 1; c >= 0; c--)
          for (let i = 0; i < n; i++)
            if (A.use[i * V + c]) {
              order.push(c);
              break;
            }
        const avgN = clamp(Math.round(+K.avg || 1), 1, 8),
          rows = Math.min(v.th, h + 2);
        const acc = avgN > 1 ? mine(sbuf(w * rows * 16)) : dummy;
        const gather = (enc, first) =>
          run(
            enc,
            accP,
            bgOf(accP, [big.v[0], acc, uOf([1 / avgN, first ? 1 : 0, rows, 0])]),
            Math.ceil(w / 8),
            Math.ceil(rows / 8),
          );
        const shift = (c, s, first) => {
          const an = s * 2.4,
            rr = s ? 0.45 * Math.sqrt(s / avgN) : 0;
          fixed(v, refs[c].t, false, big, 1, Math.cos(an) * rr, Math.sin(an) * rr, s * 7, (enc) => gather(enc, first));
        };
        const once = order.length === 1 && avgN > 1;
        if (once) for (let u = 0; u < avgN - 1; u++) shift(order[0], avgN - 1 - u, !u);
        for (const c of order)
          fixed(v, refs[c].t, false, big, 1, 0, 0, 0, (enc) => {
            run(enc, modeP, bgOf(modeP, [big.v[2], big.v[3], modeB, uOf([tx, c * N, 0, 0], Uint32Array)]), tx, ty);
            if (once) gather(enc, false);
          });
        order.reverse();
        const modes = new Uint32Array(await read(modeB, N * 4 * V, 'modes'));
        let sideW = 0;
        for (let c = 0; c < V; c++)
          for (let i = 0; i < n; i++) if (A.use[i * V + c]) sideW += sideWords(modes[c * N + at[i]]);
        const bytes = total * TILE + sideW * 4;
        if (bytes > room) return { over: bytes };
        const store = sbuf(bytes, 'spcrustStore');
        const slot = new Uint32Array(n * V),
          lies = new Uint32Array(total);
        let ns = 0,
          sw = total * TW;
        const __recCrisp = __flPlan?.crisp?.[v.S.id];
        const crisp =
          __recCrisp !== undefined
            ? Math.round(__recCrisp * 1000)
            : Math.round(clamp((+K.crisp || 0) * clamp(1 + 3.5 * (1.3 - v.res), 0.5, 2), 0, 3) * 1000);
        const tune = __recCrisp !== undefined ? false : postOk;
        const rawB = tune ? sbuf(total * 64 * 16, 'spcrustRaw') : dummy;
        if (tune) mine(rawB);
        try {
          let fresh = true;
          for (const c of order) {
            const jobs = [];
            for (let i = 0; i < n; i++)
              if (A.use[i * V + c]) {
                const mw = modes[c * N + at[i]],
                  md = mw & 3;
                jobs.push(code(at[i]), ns, ((sw << 2) | md) >>> 0, mw >> 2);
                sw += sideWords(mw);
                lies[ns] = code(at[i]);
                slot[i * V + c] = ++ns;
              }
            const cnt = jobs.length / 4;
            if (avgN > 1) {
              if (!once) for (let u = 0; u < avgN; u++) shift(c, avgN - 1 - u, !u);
            } else if (!fresh) fixed(v, refs[c].t, false, big, 1);
            fresh = false;
            const jb = mine(sbuf(jobs.length * 4));
            dev.queue.writeBuffer(jb, 0, Uint32Array.from(jobs));
            const ac = Math.min(cnt, 4096),
              enc = dev.createCommandEncoder();
            run(
              enc,
              packP,
              bgOf(packP, [
                big.v[0],
                big.v[2],
                big.v[3],
                jb,
                store,
                uOf([cnt, ac, crisp + (tune ? 65536 : 0), avgN > 1 ? 1 : 0], Uint32Array),
                acc,
                rawB,
              ]),
              ac,
              Math.ceil(cnt / ac),
            );
            dev.queue.submit([enc.finish()]);
          }
        } catch (e) {
          store.destroy();
          throw e;
        }
        const spare = [0.6, 1];
        const spareJ = read(store, 4, 'spare', (ns >> 1) * TILE + 16).then(
          (b) => new Uint32Array(b)[0],
          () => 0,
        );
        lap('bake');
        const halves = S > 32 ? 2 : 1,
          tab = new Uint32Array(N * 4 * halves),
          tabB = dev.createBuffer({ size: N * 16 * halves, usage: SB, label: 'spcrustTab' });
        const L = {
          VP,
          inv,
          w,
          h,
          tx,
          ty,
          V,
          avg: v.S.avg,
          tab: tabB,
          store,
          S,
          tA,
          tB,
          bytes: bytes + N * 16 * halves,
          spare,
        };
        L.free = () => {
          tabB.destroy();
          store.destroy();
        };
        L.crisp = crisp / 1000;
        const fillTab = (pick) => {
          tab.fill(0);
          for (let i = 0; i < n; i++)
            for (let c = 0; c < V; c++) {
              const o = at[i] * 4 + c * 2;
              tab[o] = slot[i * V + c];
              if (halves > 1) tab[o + N * 4] = slot[i * V + c];
              for (let k = 0; k < S; k++) if (pick[k * n + i] === c + 1) tab[o + 1 + (k >> 5) * N * 4] |= 1 << (k & 31);
            }
          dev.queue.writeBuffer(tabB, 0, tab);
        };
        try {
          const gT = groupFor(ubT, tabB, store),
            nodeSets = [];
          const cBytes = (N * 8 + 8) * 4,
            cOut = mine(sbuf(cBytes));
          const cG = bgOf(checkP, [
            cA.v[0],
            cA.v[3],
            cB.v[0],
            cB.v[2],
            cOut,
            uOf([tx, ty, exposure, 10 * E]),
            cA.v[2],
            cB.v[1],
          ]);
          const check = (t, k, act) => {
            const f = step(t, camAt(t), act);
            grab(f);
            watch();
            if (nodes.m && nodeSets.length < 12) {
              const c = Math.floor(nodes.m.len / 4 / nodes.S),
                X = new Float32Array(c * 3);
              for (let i = 0; i < c; i++) X.set(nodes.m.f.subarray(i * nodes.S, i * nodes.S + 3), i * 3);
              nodeSets.push(X);
            }
            const iv = minv(f.viewProj),
              I4 = mmul(f.viewProjNJ, iv);
            setU(ubT, L, iv, I4, I4, CW, CH, k, 0);
            const F = r.frameData.slice();
            r.frameData.set([CW, CH, 1 / CW, r.frameData[O.proj + 5] / (2 * v.dens)], O.resolution);
            dev.queue.writeBuffer(r.frameBuf, 0, r.frameData, 0, O.camFwd + 4);
            const enc = dev.createCommandEncoder();
            hostInto(enc, cA);
            const p = pass(enc, cB, true);
            bind(p, Q);
            p.setBindGroup(1, gT);
            p.setPipeline(pTest);
            for (let i = 0; i < Q.n; i++) {
              const d = Q.list[i];
              if (d.I.kind === 'open') p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
            }
            p.end();
            enc.clearBuffer(cOut);
            run(enc, checkP, cG, Math.ceil(CW / 32), Math.ceil(CH / 32));
            const pr = read(cOut, cBytes, 'check', 0, enc);
            restore(F);
            return pr.then((buf) => {
              const C = new Uint32Array(buf),
                o = N * 8;
              return {
                C,
                n: C[o],
                miss: C[o + 1],
                off: C[o + 2],
                big: C[o + 3],
                err: C[o] ? C[o + 4] / C[o] : 0,
                abs: C[o] ? C[o + 5] / C[o] : 0,
              };
            });
          };
          const nck = __px ? clamp(Math.round(v.dur * 3.5), 5, 12) : clamp(Math.round(v.dur * 1.2), 3, 6),
            cks = [];
          for (let c = 0; c < nck; c++) cks.push(Math.round((c / (nck - 1)) * (S - 1)));
          const extra = new Array(S).fill(null);
          fillTab(A.pick);
          const lim = (((cfg.lim || 5) + 1.0 * Math.min(v.S.blur, 4)) * E) / Math.sqrt(keen);
          const marksC = [];
          const ks = [...new Set(cks)],
            CS = __got
              ? []
              : await Promise.all(ks.map((k) => check(k === 0 ? tA : k === S - 1 ? tB : tOf(k), k, true)));
          {
            const u = await spareJ;
            if (u) L.spare = [half(u & 0xffff), half(u >>> 16)];
          }
          if (__got) marksC.push(...__got.marks);
          for (let ci = 0; ci < CS.length; ci++) {
            const k = ks[ci],
              C = CS[ci];
            const m = new Uint8Array(N);
            let hit = 0;
            const X = C.C;
            for (let y = 0; y < ty; y++)
              for (let x = 0; x < tx; x++) {
                const i = y * tx + x,
                  o = i * 8;
                if (!X[o + 7]) continue;
                let cnt = 0,
                  miss = 0,
                  r0 = 0,
                  g0 = 0,
                  b0 = 0,
                  x0 = 0;
                for (let v2 = Math.max(0, y - 1); v2 <= Math.min(ty - 1, y + 1); v2++)
                  for (let u2 = Math.max(0, x - 1); u2 <= Math.min(tx - 1, x + 1); u2++) {
                    const q = (v2 * tx + u2) * 8,
                      b = X[q + 7];
                    if (!b) continue;
                    cnt += X[q];
                    miss += X[q + 5];
                    x0 += X[q + 6];
                    r0 += X[q + 1] - 2048 * b;
                    g0 += X[q + 2] - 2048 * b;
                    b0 += X[q + 3] - 2048 * b;
                  }
                const d = cnt >= 24 ? Math.max(Math.abs(r0), Math.abs(g0), Math.abs(b0)) / cnt : 0;
                const c1 = X[o],
                  b1 = 2048 * X[o + 7],
                  d1 =
                    c1 >= 6
                      ? Math.max(Math.abs(X[o + 1] - b1), Math.abs(X[o + 2] - b1), Math.abs(X[o + 3] - b1)) / c1
                      : 0;
                const xd = cnt >= 24 ? x0 / 100 / cnt : 0,
                  xl = SIDE_T * 2;
                if (
                  d > lim ||
                  d1 > lim * 2.6 ||
                  xd > xl ||
                  (miss >= 12 && miss > 0.3 * (cnt + miss)) ||
                  (X[o + 5] >= 4 && X[o + 5] > 0.4 * (c1 + X[o + 5]))
                ) {
                  m[i] = 1;
                  hit++;
                }
              }
            const gm = grow(m, tx, ty, 1);
            let left = 0,
              gone = 0,
              le = 0;
            for (let i = 0; i < N; i++) {
              const o = i * 8,
                b = X[o + 7];
              if (!b) continue;
              const c1 = X[o] + X[o + 5];
              if (gm[i]) {
                gone += c1;
                continue;
              }
              left += c1;
              le += (Math.abs(X[o + 1] - 2048 * b) + Math.abs(X[o + 2] - 2048 * b) + Math.abs(X[o + 3] - 2048 * b)) / 3;
            }
            marksC.push({ k, m: gm, hit, err: left ? le / left : 0, n: left, off: C.off + gone });
          }
          for (let k = 0; k < S; k++) {
            const m = new Uint8Array(N);
            marksC.forEach((q, c) => {
              const lo = c ? marksC[c - 1].k : -1,
                hi = c < marksC.length - 1 ? marksC[c + 1].k : S;
              if (k > lo && k < hi) for (let i = 0; i < N; i++) m[i] |= q.m[i];
            });
            extra[k] = m;
          }
          A = assign(
            G,
            refs.map((q) => q.W),
            extra,
            1,
          );
          for (let k = 0; k < S; k++)
            for (let i = 0; i < n; i++) {
              const c = A.pick[k * n + i];
              if (c && !slot[i * V + c - 1]) {
                let alt = 0;
                for (let d = 0; d < V; d++)
                  if (slot[i * V + d] && !refs[d].W[k][at[i]]) {
                    alt = d + 1;
                    break;
                  }
                A.pick[k * n + i] = alt;
              }
            }
          const sh = shares(G, A.pick);
          L.on = Uint8Array.from(sh, (s) => (s >= floorS ? 1 : 0));
          for (let k = 0; k < S; k++) if (!L.on[k]) A.pick.fill(0, k * n, k * n + n);
          fillTab(A.pick);
          const live = [];
          for (let k = 0; k < S; k++) if (L.on[k]) live.push(k);
          L.share = live.length ? live.reduce((s, k) => s + sh[k], 0) / live.length : 0;
          L.cover = live.length / S;
          L.refs = refs.map((q) => +(q.t - cut.t0).toFixed(2));
          L.fixed = marksC.reduce((s, q) => s + q.hit, 0);
          if (L.cover < 0.3) {
            L.free();
            return { why: `only ${(100 * Math.max(...sh)).toFixed(0)}% holds still` };
          }
          let err = 0,
            served = 0,
            worstE = 0,
            cnt = 0;
          if (postOk) {
            for (const q of marksC) {
              if (!L.on[q.k]) continue;
              err += q.err;
              worstE = Math.max(worstE, q.err);
              served += q.n / Math.max(1, q.n + q.off);
              cnt++;
            }
            if (!cnt) {
              served = L.share;
              cnt = 1;
            }
          } else {
            const fk = [0.2, 0.5, 0.8].map((u) => live[Math.min(live.length - 1, Math.floor(u * live.length))]);
            const FS2 = await Promise.all(fk.map((k) => check(tA + ((tB - tA) * (k + 0.13)) / S, k, true)));
            for (let fi = 0; fi < fk.length; fi++) {
              const k = fk[fi],
                C = FS2[fi];
              err += C.err;
              worstE = Math.max(worstE, C.err);
              served += (C.n + C.miss) / Math.max(1, C.n + C.miss + C.off);
              cnt++;
            }
          }
          L.grain = grain;
          L.err = err / cnt;
          L.worst = worstE;
          L.served = served / cnt;
          lap('check');
          if (!cfg.force && (worstE > 4 * E || L.served < floorS * 0.8)) {
            L.free();
            return { why: `error ${worstE.toFixed(1)}, ${(L.served * 100).toFixed(0)}% served` };
          }
          const rng = (get, ids) =>
            ids.map((i) => {
              let lo = Infinity,
                hi = -Infinity;
              for (const s of seen) {
                const x = get(s)[i];
                if (x < lo) lo = x;
                if (x > hi) hi = x;
              }
              return [i, lo, hi];
            });
          __put?.check(marksC);
          const held = (q) =>
            Number.isFinite(q[1]) && Number.isFinite(q[2]) && q[2] - q[1] <= 1e-4 * Math.max(1, Math.abs(q[1]));
          const sun = (i) => [O.sunDir, O.sunColor].some((o) => o !== undefined && i >= o && i < o + 3);
          L.guard = rng((s) => s.F, guardI).filter((q) => held(q) || (sun(q[0]) && Number.isFinite(q[1] + q[2])));
          L.uguard = ubufs.map((b, j) => rng((s) => s.U[j], [...b.f.keys()]).filter(held));
          if (__got) {
            L.guard = __got.g.slice();
            L.uguard = __got.u.map((G) => G.slice());
          }
          __put?.guard(
            L.guard.slice(),
            L.uguard.map((G) => G.slice()),
          );
          L.settle = () => {
            const calm = (S, i) => held([i, S.lo[i], S.hi[i]]);
            L.guard = L.guard.filter((q) => sun(q[0]) || calm(filmF, q[0]));
            L.uguard = L.uguard.map((G, j) => G.filter((q) => calm(filmU[j], q[0])));
          };
          {
            const nv = v.S.still ? 1 : clamp(Math.ceil(v.dur * 2), 5, 12);
            const views = Array.from({ length: nv }, (_, u) =>
              viewOf(v.S.smp[Math.round(v.i + ((v.j - v.i) * u) / Math.max(1, nv - 1))]),
            );
            let lift = null;
            try {
              const Z = new Float32Array(need(await liftJ, 'depths')),
                pts = [],
                every = Math.max(1, Math.floor(n / 6000));
              for (let i = 0; i < n; i += every) {
                const t = at[i];
                pts.push(((t % tx) * 4 + 0.5) / (w / 2), (((t / tx) | 0) * 4 + 0.5) / Math.ceil(v.th / 2), Z[i * 4]);
              }
              lift = liftMap(minv(mmul(projOf(v, v.th), v.V)), pts, W.terrain.height, v.eye);
            } catch {
              lift = null;
            }
            let bare = null;
            try {
              const sBytes = Math.ceil(CW / 4) * Math.ceil(CH / 4) * 8,
                sOut = mine(sbuf(sBytes));
              const sG = bgOf(spotP, [cB.v[3], cB.v[2], sOut, uOf([tx, ty, 0, 0])]);
              const nl = v.S.still ? 1 : clamp(Math.ceil(v.dur * 3), 5, 12);
              const looks = [];
              for (let u = 0; u < nl; u++) {
                const t = nl === 1 ? tOf(live[live.length >> 1]) : tA + ((tB - tA) * u) / (nl - 1);
                let k = clamp(Math.floor(((t - tA) / (tB - tA)) * S), 0, S - 1);
                const span = Math.ceil(S / Math.max(1, nl - 1));
                const lo = nl === 1 ? 0 : Math.max(0, k - span),
                  hi = nl === 1 ? S - 1 : Math.min(S - 1, k + span);
                if (!L.on[k]) {
                  let b = -1;
                  for (const q of live) if (q >= lo && q <= hi && (b < 0 || Math.abs(q - k) < Math.abs(b - k))) b = q;
                  if (b < 0) continue;
                  k = b;
                }
                const f = step(t, camAt(t), false);
                grab(f);
                if (!Q.n) continue;
                if (__got && nodes.m && nodeSets.length < 12) {
                  const c = Math.floor(nodes.m.len / 4 / nodes.S),
                    X = new Float32Array(c * 3);
                  for (let i = 0; i < c; i++) X.set(nodes.m.f.subarray(i * nodes.S, i * nodes.S + 3), i * 3);
                  nodeSets.push(X);
                }
                const iv = minv(f.viewProj),
                  I4 = mmul(f.viewProjNJ, iv);
                setU(ubT, L, iv, I4, I4, CW, CH, k, 0);
                const F = r.frameData.slice();
                r.frameData.set([CW, CH, 1 / CW, r.frameData[O.proj + 5] / (2 * v.dens)], O.resolution);
                dev.queue.writeBuffer(r.frameBuf, 0, r.frameData, 0, O.camFwd + 4);
                const enc = dev.createCommandEncoder();
                const p = pass(enc, cB);
                bind(p, Q);
                p.setBindGroup(1, gT);
                p.setPipeline(pTest);
                for (let i = 0; i < Q.n; i++) {
                  const d = Q.list[i];
                  if (d.I.kind === 'open') p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
                }
                p.end();
                run(enc, spotP, sG, Math.ceil(CW / 32), Math.ceil(CH / 32));
                const pr = read(sOut, sBytes, 'spot', 0, enc);
                restore(F);
                looks.push(pr.then((b) => ({ lo, hi, inv: iv, w: CW, h: CH, U: new Uint32Array(b) })));
              }
              bare = bareSpots(await Promise.all(looks), L, idx, A.pick, n, L.on);
            } catch (err) {
              bare = null;
              R.note.push('no look for bare ground: ' + msg(err));
            }
            L.cells = cellGrid(v, L, cov, idx, A.pick, n, W.terrain.height, views, lift, bare);
            for (const X of nodeSets)
              for (let i = 0; i + 2 < X.length; i += 3) L.cells.ask(X[i], X[i + 1], X[i + 2], 0);
            lap('cells');
          }
          L.g = groupFor(ub, tabB, store);
          if (__flPlan && __flPlan.gain[v.S.id] !== undefined) {
            L.gain = __flPlan.gain[v.S.id];
            L.cost = v.cost || 2.2;
          } else if (SW) {
            const D = drawer(pFill);
            const got = [];
            try {
              for (const u of v.dur > 4 ? [0.3, 0.75] : [0.55]) {
                const k = live[Math.min(live.length - 1, Math.floor(u * live.length))],
                  t = tOf(k);
                const f = step(t, camAt(t));
                grab(f);
                if (D.ready(L, k, Q, f)) {
                  got.push({ base: v.cost || 0, saved: 0 });
                  continue;
                }
                const T = fullT(),
                  mineD = (enc) => {
                    const p = pass(enc, T);
                    D.emit(p, L, Q);
                    p.end();
                  };
                const m = await SW.pair((enc) => hostInto(enc, T), mineD, Math.max(GAIN, 0.1), v.cost || 0);
                if (!m) continue;
                got.push(m);
              }
            } catch (err) {
              R.note.push('no timing: ' + msg(err));
            }
            lap('time');
            if (got.length) {
              L.gain = got.reduce((s, m) => s + m.saved, 0) / got.length;
              L.cost = got.reduce((s, m) => s + m.base, 0) / got.length;
              if (__pin) L.gain = Math.max(L.gain, GAIN);
              if (L.gain < GAIN) {
                L.free();
                return {
                  why: `saves only ${L.gain.toFixed(2)} of ${L.cost.toFixed(2)} ms`,
                  gain: L.gain,
                  cost: L.cost,
                };
              }
            }
          }
          if (tune) {
            const ac = Math.min(total, 4096),
              cu = ubuf(16),
              wb = sbuf(total * 4);
            dev.queue.writeBuffer(wb, 0, lies);
            const cg = bgOf(crispP, [rawB, store, cu, wb]);
            const q3 = (a) => Math.round(clamp(a, 0, 3) * 1000);
            const recrisp = (a, b = a) => {
              dev.queue.writeBuffer(cu, 0, new Uint32Array([total, ac, q3(a), q3(b)]));
              const enc = dev.createCommandEncoder();
              run(enc, crispP, cg, ac, Math.ceil(total / ac));
              dev.queue.submit([enc.finish()]);
            };
            mine(cu);
            mine(wb);
            const k = live[live.length >> 1],
              t = tOf(k),
              cam = camAt(t);
            let k0 = k;
            while (k0 > 0 && L.on[k0 - 1]) k0--;
            const from = tA + ((tB - tA) * k0) / S;
            if (postOk) {
              const NF = clamp(Math.round(+K.warm || 6), 2, 16),
                D = drawer(pFill);
              const f = stepAt(t, cam);
              grab(f);
              const iv = minv(f.viewProj),
                I4 = mmul(f.viewProjNJ, iv);
              setU(ubT, L, iv, I4, I4, CW, CH, k, 0);
              {
                const enc = dev.createCommandEncoder(),
                  p = pass(enc, cB);
                bind(p, Q);
                p.setBindGroup(1, gT);
                p.setPipeline(pTest);
                for (let i = 0; i < Q.n; i++) {
                  const d = Q.list[i];
                  if (d.I.kind === 'open') p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
                }
                p.end();
                dev.queue.submit([enc.finish()]);
              }
              const look_ = (p, g) => {
                onFlush = (Q) => {
                  if (D.ready(L, k, Q, g)) again(p, Q);
                  else D.emit(p, L, Q);
                };
                try {
                  dr.call(mod, Q.begin(p), g);
                } finally {
                  Q.end();
                  onFlush = noop;
                }
              };
              const at = async (a, b) => {
                recrisp(a, b);
                return frame(t, cam, 1, look_, NF, from) ? compare(cB.v[2]) : null;
              };
              const aim = +K.aim || 1,
                c0 = L.crisp,
                lo = c0 * 0.65,
                hi = c0 + Math.max(0.2, c0 * 0.45);
              const M = (await hostLook(t, cam, NF, from)) ? await at(lo, hi) : null;
              if (M) {
                L.seen = [M.ratio];
                if (M.two && M.two[0] && M.two[1]) {
                  const [r0, r1] = M.two,
                    sl = (r1 - r0) / (hi - lo);
                  L.seen.push(r0, r1);
                  const mid = (lo + hi) / 2,
                    s2 = clamp(sl, 0.04, 0.3);
                  if (sl > 0.015 || Math.abs(M.ratio - aim) > 0.01) {
                    const d = (aim - M.ratio) / s2;
                    L.crisp = clamp(mid + clamp(d < 0 ? d * 0.8 : d * 1.1, -0.45, 0.5), 0, 1.2);
                  }
                } else if (!M.flat) L.crisp = clamp((lo + hi) / 2 + clamp((aim - M.ratio) / 0.11, -0.4, 0.5), 0, 1.2);
                L.post = M;
              }
              {
                const f0 =
                  !(
                    ctx?.options?.spt2 === false ||
                    ctx?.options?.spt2 === 0 ||
                    (ctx?.options?.tune?.['spt2.on'] !== undefined && !(+ctx.options.tune['spt2.on'] > 0)) ||
                    (ctx?.options?.tune?.['spt2.agree'] !== undefined && !(+ctx.options.tune['spt2.agree'] > 0))
                  ) && stretches.find((q) => q.id === v.S.id);
                if (f0) L.crisp = clamp(L.crisp, Math.max(0, f0.crisp - 0.15), f0.crisp + 0.15);
              }
              recrisp(L.crisp);
              lap('post');
              if (
                M &&
                !cfg.force &&
                (M.err > 4 * E || M.drift > (1.5 * E) / keen || M.seam > 0.01 * E || M.patch > 0.02 * E)
              ) {
                L.free();
                return { why: `differs ${M.err.toFixed(1)} (${M.drift.toFixed(1)} drift) after post` };
              }
            }
          }
          __put?.done();
          return L;
        } catch (e) {
          L.free();
          throw e;
        }
      } finally {
        for (const x of own) x.free ? x.free() : x.destroy();
      }
    };
    const most = clamp(+K.most || 6, 1, 16),
      CAP = (__t2 && +K.mb === 32 ? Math.max(BUDGET, 80e6) : BUDGET) * 1.06;
    let ratio = 1,
      fails = 0,
      sumG = 0,
      sumC = 0;
    const shareOf = new Map();
    const guess = (v) => {
      const c = v.cost || v.guess,
        own = shareOf.get(v.S);
      return c * (own ?? (sumC ? clamp(sumG / sumC, 0.15, 0.8) : 0.4));
    };
    const todo = plans.slice();
    const lean_ = (v) => {
      let s = 0,
        any = false;
      for (const L of stretches)
        if (L.v.S === v.S) {
          any = true;
          if (L.v.j === v.i || L.v.i === v.j) s = Math.max(s, 0.02 + 0.06 * clamp((L.gain ?? 0) / (v.cost || 1), 0, 1));
        }
      return any ? s : v.at === v.S.timedAt ? 0.04 : 0;
    };
    const reshape = (v, res, own = v.own) => {
      const q = shape(v.S, v.i, v.j, res, own);
      return q && Object.assign(q, { val: v.val, cost: v.cost, guess: v.guess });
    };
    const order = () => {
      for (const v of todo) v.val = worth(v, guess(v), 1, v.bytes * ratio) * (1 + lean_(v));
      todo.sort((x, y) => y.val - x.val);
      if (__pin) todo.sort((x, y) => __pin[y.S.id] - __pin[x.S.id]);
    };
    let tStart = performance.now();
    while (todo.length) {
      order();
      let v = todo.shift();
      const name = nameOf(v);
      if (__pin) {
        fails = 0;
        tStart = performance.now();
      }
      if (!__flPlan && (fails >= 3 || (stretches.length && performance.now() - tStart > (+K.spend || 1500)))) {
        R.tried.push(name + ': not tried');
        continue;
      }
      if (
        !__flPlan &&
        peak &&
        stretches.length &&
        v.S.frame &&
        peak - v.S.frame > (0.07 * peak) / PEAK &&
        stretches.some((L) => peak - L.v.S.frame <= (0.05 * peak) / PEAK)
      ) {
        R.tried.push(name + ': frames here are quicker');
        continue;
      }
      const want = v.bytes * ratio * 0.92;
      const room = CAP - used;
      if ((used && want > room) || stretches.length >= most) {
        R.tried.push(name + (stretches.length >= most ? ': enough stretches' : ': no memory left'));
        continue;
      }
      let L = null;
      try {
        if (!v.S.still && v.P.filter((p) => p.k >= v.i && p.k <= v.j).length < 2) {
          const ks = [0.05, 0.5, 0.95].map((u) => Math.round(v.i + (v.j - v.i) * u));
          const own = (await probe([...new Set(ks)].map((k) => [v.S, k]))).map((q) => ({ k: q.k, pts: q.pts }));
          v = reshape(v, v.res, own) || v;
          lap('survey');
        }
        L = await bake(v, room);
        if (L.over) {
          const sc = Math.sqrt(((CAP / 1.06) * 1.03 - used) / L.over) * 0.97;
          const q = sc > 0.92 || (!used && v.res * sc >= 1.0) ? reshape(v, v.res * sc) : null;
          if (q) {
            v = q;
            L = await bake(v, room);
          }
          if (L.over) {
            R.tried.push(name + ': over memory');
            lap('lost');
            continue;
          }
        }
      } catch (e) {
        L = { why: msg(e) };
        R.why.push(`stretch left live: ${v.S.id} (${msg(e)})`);
        console.warn('[spcrust] ' + v.S.id + ' left live:', e?.stack || e);
      }
      if (L.why) {
        R.tried.push(`${name}: ${L.why}`);
        fails++;
        lap('lost');
        if (L.gain !== undefined) shareOf.set(v.S, clamp(L.gain / (v.cost || L.cost || 1), 0.05, 1));
        continue;
      }
      ratio = clamp(L.bytes / v.bytes, 0.6, 1.5);
      if (L.gain !== undefined && L.cost > 0) {
        const c = v.cost || L.cost;
        sumG += Math.max(0, L.gain);
        sumC += c;
        shareOf.set(v.S, clamp(L.gain / c, 0.05, 1));
      }
      const N = v.S.smp.length;
      Object.assign(L, { v, id: v.S.id, t0: v.i === 0 ? v.S.a - 1e-3 : L.tA, t1: v.j === N - 1 ? v.S.b + 1e-3 : L.tB });
      used += L.bytes;
      stretches.push(L);
    }
    for (const L of stretches) {
      const v = L.v;
      R.stretches.push({
        shot: L.id,
        t0: +(L.t0 - cut.t0).toFixed(2),
        t1: +(L.t1 - cut.t0).toFixed(2),
        size: [L.w, L.h],
        res: +v.res.toFixed(2),
        par: Math.round(v.k / v.S.dm),
        mb: +(L.bytes / 1e6).toFixed(1),
        slices: L.S,
        refs: L.refs,
        cover: +L.cover.toFixed(2),
        served: +L.served.toFixed(2),
        err: +L.err.toFixed(2),
        worst: +L.worst.toFixed(2),
        fixed: L.fixed,
        grain: L.grain,
        ...(L.gain !== undefined ? { gain: +L.gain.toFixed(2), cost: +L.cost.toFixed(2) } : {}),
        crisp: +L.crisp.toFixed(2),
        ...(L.post
          ? {
              post: [
                +L.post.err.toFixed(2),
                +L.post.drift.toFixed(2),
                Math.round(L.post.blot),
                ...L.seen.map((m) => +m.toFixed(3)),
              ],
            }
          : {}),
      });
    }
    __L.end(filmF, filmU);
    for (const L of stretches) {
      L.settle();
      delete L.settle;
    }
    R.mb = +(used / 1e6).toFixed(1);
    R.steps = steps;
    R.clock = clock;
    R.state = 'built';
    serve = { drawer, pFill, ub };
    if (!stretches.length) D0?.free();
    try {
      const q = shots[0].smp[0];
      step(q.t, q.c);
    } catch {}
  } finally {
    if (baking)
      try {
        LH.select(baking, { bake: false, done: true });
      } catch {}
    release();
    for (const x of trash)
      try {
        x.free ? x.free() : x.destroy();
      } catch {}
    try {
      r.resetHistory?.();
    } catch {}
    r.frameIndex = f0;
  }
  if (!stretches.length) {
    TAP.watchW = false;
    TAP.mir.clear();
    nodes.cib?.destroy();
    serve.ub.destroy();
    return;
  }
  const { drawer, pFill } = serve;
  const outside = (x, lo, hi) => {
    const e = 0.02 * Math.max(Math.abs(lo), Math.abs(hi), 0.05) + 0.25 * (hi - lo);
    return x < lo - e || x > hi + e;
  };
  let cur = null,
    curK = 0,
    dead = false,
    counted = null;
  const pick = (f) => {
    if (!f || !isOn()) return null;
    const c = f.cam;
    if (
      !c ||
      c.shotId === undefined ||
      f.skipPost ||
      f.reference ||
      r.refSample ||
      r.settings.debugView ||
      st?.metering ||
      globalThis.__spfHooks?.quiet ||
      globalThis.__spfHooks?.mute
    )
      return null;
    let L = null;
    for (const s of stretches)
      if (s.id === c.shotId && f.time >= s.t0 && f.time < s.t1) {
        L = s;
        break;
      }
    if (!L) return null;
    const k = clamp(Math.floor(((f.time - L.tA) / (L.tB - L.tA)) * L.S), 0, L.S - 1);
    if (!L.on[k]) return null;
    if (counted !== f) {
      counted = f;
      R.total++;
    }
    if (r.width !== FW || r.height !== FH) {
      R.miss = 'size';
      return null;
    }
    if (LH?.ver && LH.ver() !== lver) {
      R.miss = 'detail changed';
      return null;
    }
    const a = camAt(f.time);
    if (
      len3(sub3(a.position, c.position)) > 1e-3 ||
      len3(sub3(a.target, c.target)) > 1e-3 ||
      Math.abs(a.fovY - c.fovY) > 1e-4
    ) {
      R.miss = 'camera';
      return null;
    }
    const F = r.frameData;
    for (let i = 0; i < L.guard.length; i++) {
      const q = L.guard[i],
        x = F[q[0]];
      if ((x < q[1] || x > q[2]) && outside(x, q[1], q[2])) {
        R.miss = 'light ' + q[0];
        return null;
      }
    }
    for (let j = 0; j < ubufs.length; j++) {
      const X = ubufs[j].f,
        Gd = L.uguard[j];
      for (let i = 0; i < Gd.length; i++) {
        const q = Gd[i],
          x = X[q[0]];
        if ((x < q[1] || x > q[2]) && outside(x, q[1], q[2])) {
          R.miss = 'uniform ' + q[0];
          return null;
        }
      }
    }
    curK = k;
    return L;
  };
  const D = drawer(pFill);
  onFlush = (Q) => {
    const p = Q.real,
      L = cur;
    if (!p) return;
    let started = false;
    try {
      const no = D.ready(L, curK, Q, r.cur);
      if (no) {
        R.miss = no;
        again(p, Q);
        return;
      }
      started = true;
      D.emit(p, L, Q);
      R.served++;
    } catch (e) {
      dead = true;
      R.off = 'stopped: ' + msg(e);
      console.warn('[spcrust] off:', e?.stack || e);
      if (!started) again(p, Q);
      else {
        p.setBindGroup(1, Q.g0[1] || r.emptyBG);
        again(p, Q);
      }
    }
  };
  mod.drawOpaque = function (p, f) {
    let L = null;
    if (!dead)
      try {
        L = pick(f || r.cur);
      } catch (e) {
        dead = true;
        R.off = 'stopped: ' + msg(e);
      }
    if (!L) return dr.call(this, p, f);
    cur = L;
    const px = Q.begin(p);
    try {
      dr.call(this, px, f);
    } finally {
      Q.end();
    }
    if (!Q.n) R.miss = Q.bad || 'no draw';
  };
  Object.defineProperty(R, 'dev', { value: { stretches, cls: () => D.cls() }, configurable: true });
}

const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return s * (e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15));
};

function guards(body, text, FL, len) {
  const out = new Set(),
    add = (o, n = 4) => {
      for (let i = 0; i < n; i++) if (o + i < len) out.add(o + i);
    };
  for (const k of ['sunDir', 'sunColor']) if (FL.at[k]) add(FL.at[k].o, 3);
  for (const k of ['params', 'params2', 'params3'])
    if (FL.at[k] && new RegExp(`frame\\.${k}\\b`).test(body)) add(FL.at[k].o);
  const C = 'xyzw';
  for (const m of body.matchAll(/frame\.(\w+)\[(\d+)u?\](?:\.([xyzwrgba]+))?/g)) {
    const a = FL.at[m[1]];
    if (!a || !/^array<vec4f/.test(a.ty) || +m[2] * 4 >= a.n || a.n > 128) continue;
    if (m[3]) for (const ch of m[3]) add(a.o + +m[2] * 4 + Math.max(C.indexOf(ch), 'rgba'.indexOf(ch)), 1);
    else add(a.o + +m[2] * 4);
  }
  const acc = new Map();
  for (const m of text.matchAll(
    /fn\s+(\w+)\s*\(\s*(\w+)\s*:\s*[iu]32\s*\)\s*->\s*vec4f\s*\{\s*return\s+frame\.(\w+)\[\s*(\d+)[iu]?\s*\+\s*clamp\(\s*\2\s*,\s*0[iu]?\s*,\s*(\d+)[iu]?\s*\)\s*\]\s*;?\s*\}/g,
  )) {
    const a = FL.at[m[3]];
    if (a && +m[5] < 16) acc.set(m[1], { o: a.o + +m[4] * 4, n: +m[5] + 1, end: a.o + a.n });
  }
  for (const [n, A] of acc)
    for (const m of body.matchAll(new RegExp(`(?<![.\\w])${n}\\(\\s*(\\d+)[iu]?\\s*\\)(?:\\.([xyzwrgba]+))?`, 'g'))) {
      const o = A.o + Math.min(+m[1], A.n - 1) * 4;
      if (o + 4 > A.end) continue;
      if (m[2]) for (const ch of m[2]) add(o + Math.max(C.indexOf(ch), 'rgba'.indexOf(ch)), 1);
      else add(o);
    }
  return [...out];
}
