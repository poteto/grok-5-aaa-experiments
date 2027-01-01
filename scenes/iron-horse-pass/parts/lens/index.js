//
//
import * as shots from '../../shots.js';
import { shaders, GROUPS } from './shaders.js';
import { scatterShaders } from './scatter.js';
import { lensJoin } from './swift-lens.js';
import { played } from '../../vista/open-cam.js';

export const SENSOR_H = 20.25; //
//
export const LENS = { variant: 1, maxBlur: 40, maxCoc: 16, ca: 0 };
//
const PARAMS = {
  lens: [1, 0, 1, 1],
  lensMB: [1, 0, 4, 0.05],
  lensDOF: [1, 0, 16, 0.1], //
  lensF: [0, 0, 32, 0.1],
  lensShutter: [0, 0, 0.1, 0.001],
  lensFocus: [0, 0, 500, 0.1], //
  lensCA: [LENS.ca, 0, 4, 0.1],
  lensArc: [1, 0, 1, 1],
  lensAuxOn: [1, 0, 1, 1],
  lensFree: [0, 0, 1, 1],
  lensDebug: [0, 0, 2, 1],
  lensVar: [LENS.variant, 0, 1, 1],
};

//
export function optics(fovY, focus, fnum, H) {
  const f = SENSOR_H / 2 / Math.tan((fovY * Math.PI) / 360);
  const S = Math.max(focus * 1000, f * 1.5);
  const k = ((0.5 * ((f * f) / (fnum * (S - f)))) / SENSOR_H) * H;
  return { f, S: S / 1000, k };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[1] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function basis(cam) {
  const f = nrm(sub(cam.target, cam.position));
  let z = [-f[0], -f[1], -f[2]],
    r = cross([0, 1, 0], z);
  if (Math.hypot(...r) < 1e-5) r = cross([0, 0, 1], z);
  r = nrm(r);
  return { f, r, u: cross(z, r) };
}
function viewProj(cam, asp, near, out) {
  const { f, r, u } = basis(cam),
    e = cam.position,
    s = 1 / Math.tan((Math.min(150, Math.max(1, cam.fovY)) * Math.PI) / 360),
    z = [-f[0], -f[1], -f[2]];
  const V = [r[0], u[0], z[0], 0, r[1], u[1], z[1], 0, r[2], u[2], z[2], 0, -dot(r, e), -dot(u, e), -dot(z, e), 1];
  const P = [s / asp, 0, 0, 0, 0, s, 0, 0, 0, 0, 0, -1, 0, 0, near, 0];
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++)
      out[c * 4 + i] = P[i] * V[c * 4] + P[4 + i] * V[c * 4 + 1] + P[8 + i] * V[c * 4 + 2] + P[12 + i] * V[c * 4 + 3];
  return out;
}
//
function camInShot(cam, t, t2, train) {
  const c = camInShot0(cam, t, t2, train);
  return cam.played && !c.played ? played(t2, c, cam.playedAt ?? t) : c;
}
function camInShot0(cam, t, t2, train) {
  if (shots.shotCameraAt) {
    try {
      const c = shots.shotCameraAt(cam.shot, t2, train);
      if (c?.position) return c;
    } catch {}
  }
  const a = shots.shotCamera(t2, train);
  if (a.shot === cam.shot) return a;
  const b = shots.shotCamera(2 * t - t2, train),
    x = (p, q) => [0, 1, 2].map((i) => 2 * p[i] - q[i]);
  return b.shot === cam.shot ? { ...cam, position: x(cam.position, b.position), target: x(cam.target, b.target) } : cam;
}

//
export function rings(n) {
  const R = Math.max(1, Math.round(Math.sqrt((n * 2) / 7)));
  const pts = [];
  for (let r = 1; r <= R; r++) {
    const m = Math.max(3, Math.round((n * 2 * r) / (R * (R + 1)))),
      ph = r * 2.39996;
    for (let i = 0; i < m; i++) {
      const a = ph + (i / m) * 2 * Math.PI,
        d = (r - 0.35) / (R + 0.15);
      pts.push([Math.cos(a) * d, Math.sin(a) * d]);
    }
  }
  while (pts.length < n) {
    const i = pts.length,
      a = i * 2.39996,
      d = 0.3 / (R + 0.15);
    pts.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  return pts.slice(0, n);
}
function spiral(n) {
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996323,
      d = Math.sqrt((i + 0.5) / n);
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
}

const FMT = 'rgba16float';
const OFF_BODY = 68,
  OFF_K = OFF_BODY + 96,
  UF = OFF_K + 72 * 4;

export default {
  name: 'lens',
  startEarly: 'engine', //
  async init(ctx) {
    const eng = ctx.engine || {},
      q = ctx.query || eng.query;
    const compare = () => eng.mode === 1 || (q?.has?.('cmp') && q.get('cmp') !== '0');
    if (ctx.baking || compare()) return {};
    const dev = ctx.device,
      ref = ctx.quality === 'ref',
      slot = !!ctx.features?.lens;
    const cfg = ref
      ? { ds: 1, mbPairs: 32, taps: 128, small: 8, span: 4, probes: 24, ref }
      : { ds: 2, mbPairs: 7, taps: 28, small: 8, span: 3, probes: 8, ref };
    if (ctx.watch)
      for (const k in PARAMS) {
        const [d, min, max, step] = PARAMS[k];
        ctx.watch(k, d, () => {}, { min, max, step });
      }
    const P = (k, d = PARAMS[k]?.[0] ?? 0) => {
      const v = ctx.param ? +ctx.param(k, d) : d;
      return Number.isFinite(v) ? v : d;
    };
    //
    cfg.sparse = slot && !ref;
    const sparse = cfg.sparse;
    const S = shaders(cfg),
      useB = P('lensVar') === 1;
    const shader = (code, label) => (ctx.shader ? ctx.shader(code, label) : dev.createShaderModule({ code, label }));
    //
    async function pipe(code, label, frag) {
      const vis = frag ? GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX : GPUShaderStage.COMPUTE,
        decl = [];
      for (const m of code.matchAll(/@binding\((\d+)\) var(<[^>]+>)? (\w+): (\w+)/g)) {
        const binding = +m[1],
          ty = m[4],
          e = { binding, visibility: vis };
        if (m[2] === '<uniform>') e.buffer = {};
        else if (m[2]) e.buffer = { type: m[2].includes('write') ? 'storage' : 'read-only-storage' };
        else if (ty === 'sampler') e.sampler = {};
        else if (ty === 'texture_depth_2d') e.texture = { sampleType: 'depth' };
        else if (ty === 'texture_storage_2d') e.storageTexture = { format: FMT, access: 'write-only' };
        else e.texture = {};
        decl.push([m[3], e]);
      }
      const bgl = dev.createBindGroupLayout({ entries: decl.map((d) => d[1]) }),
        layout = dev.createPipelineLayout({ bindGroupLayouts: [bgl] });
      const mod = await shader(code, 'lens-' + label);
      const p = frag
        ? await dev.createRenderPipelineAsync({
            layout,
            vertex: { module: mod, entryPoint: 'vs' },
            fragment: { module: mod, entryPoint: 'fs', targets: [{ format: FMT }] },
            primitive: sparse ? { topology: 'triangle-strip' } : {},
          })
        : await dev.createComputePipelineAsync({ layout, compute: { module: mod, entryPoint: 'main' } });
      return {
        name: label,
        p,
        bind: (r) =>
          dev.createBindGroup({ layout: bgl, entries: decl.map(([n, e]) => ({ binding: e.binding, resource: r[n] })) }),
      };
    }
    const clearSrc = `@group(0) @binding(0) var o: texture_storage_2d<rgba16float, write>; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g: vec3u) { textureStore(o, g.xy, vec4f(0.0)); }`;
    const SB = useB ? scatterShaders(S.comp, ref && (eng.w || 0) * (eng.h || 0) <= 4.2e6, sparse) : null;
    const csrc = useB ? SB.comp : S.comp;
    const B = {};
    const compP = sparse
      ? pipe(csrc + S.tailT, 'comp', true)
      : slot
        ? pipe(csrc + S.tailC, 'comp')
        : pipe(csrc + S.tailF, 'comp', true);
    const swJ = lensJoin(
      ctx,
      dev,
      [
        ...['stat', 'prep', 'dil', 'gather', 'filt'].map((k) => [k, S[k]]),
        ...Object.entries(SB?.src || {}).map(([k, c]) => ['scatter-' + k, c]),
      ],
      shader,
    );
    const swP = (c, l, k = l) => swJ.then((J) => (J ? { ...J[k], name: l } : pipe(c, l)));
    const [stat, prep, dil, gather, filt, comp, clr] = await Promise.all([
      swP(S.stat, 'stat'),
      swP(S.prep, 'prep'),
      swP(S.dil, 'dil'),
      swP(S.gather, 'gather'),
      swP(S.filt, 'filt'),
      compP,
      dev.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: dev.createShaderModule({ code: clearSrc }), entryPoint: 'main' },
      }),
      ...(SB
        ? Object.entries(SB.src).map(async ([k, c]) => {
            B[k] = await swP(c, 'scatter', 'scatter-' + k);
          })
        : []),
    ]);
    const ub = dev.createBuffer({ size: UF * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      U = new Float32Array(UF);
    const samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    (ref ? spiral(cfg.taps) : rings(cfg.taps)).forEach((k, i) => U.set(k, OFF_K + i * 2));
    spiral(cfg.small).forEach((k, i) => U.set(k, OFF_K + 256 + i * 2));
    const USG = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const dummy = dev.createTexture({
        size: [1, 1],
        format: FMT,
        usage: USG | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
      }),
      dummyV = dummy.createView();
    //
    //
    //
    const layers = new Map();
    let order = [];
    let active = false,
      aw = 1,
      ah = 1;
    const OB = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    const makeLayer = (L) => {
      L.texture?.destroy();
      L.texture = dev.createTexture({
        size: [aw, ah],
        format: FMT,
        usage: USG | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
      });
      L.view = L.texture.createView();
      L.width = aw;
      L.height = ah;
      L.cb = dev.createBindGroup({ layout: clr.getBindGroupLayout(0), entries: [{ binding: 0, resource: L.view }] });
    };
    const clearLayer = (c, L) => {
      c.setPipeline(clr);
      c.setBindGroup(0, L.cb);
      c.dispatchWorkgroups(Math.ceil(aw / 8), Math.ceil(ah / 8));
    };
    ctx.lensAux = {
      version: 1,
      format: FMT,
      get active() {
        return active;
      },
      acquire(name, enc, o = {}) {
        if (!active || !(P('lensAuxOn') > 0)) return null;
        let L = layers.get(name);
        if (!L) {
          if (layers.size >= 4) return null;
          L = { id: layers.size, format: FMT, blend: { color: OB, alpha: OB } };
          layers.set(name, L);
          makeLayer(L);
        }
        if (!order.includes(L)) {
          order.push(L);
          const e = enc?.beginComputePass ? enc : enc?.encoder;
          L.dirty = o?.clear !== false && !e?.beginComputePass;
          if (o?.clear !== false && !L.dirty) {
            const c = e.beginComputePass();
            clearLayer(c, L);
            c.end();
          }
        }
        return L;
      },
    };
    let R = null;
    const seen = new WeakSet();
    function alloc(w, h) {
      if (R && R.w === w && R.h === h) return;
      if (R) for (const t of R.all) t.destroy();
      const all = [],
        hw = Math.ceil(w / cfg.ds),
        hh = Math.ceil(h / cfg.ds),
        tw = Math.ceil(hw / S.TG),
        th = Math.ceil(hh / S.TG);
      R = { w, h, hw, hh, tw, th, all, cache: new Map(), v: {} };
      const mk = (n, W, H) => {
        const t = dev.createTexture({ size: [W, H], format: FMT, usage: USG });
        all.push(t);
        R[n] = t;
        R.v[n] = t.createView();
      };
      mk('g', w, h);
      if (slot && !sparse) mk('o', w, h);
      for (const n of ['hc', 'f', 'n', 'f2', 'n2']) mk(n, hw, hh);
      for (const n of ['t', 't2', 't3', 'd', 'd2']) mk(n, tw, th);
      aw = Math.max(1, Math.ceil(w / 2));
      ah = Math.max(1, Math.ceil(h / 2));
      for (const L of layers.values()) makeLayer(L);
      const v = R.v,
        base = { u: { buffer: ub }, sl: samp };
      R.base = base;
      if (sparse) {
        R.wl = dev.createBuffer({
          size: (4 + 3 * tw * th) * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        all.push(R.wl);
        dev.queue.writeBuffer(R.wl, 12, new Uint32Array([tw * th]));
        base.wl = { buffer: R.wl };
      }
      R.dil = dil.bind({ ...base, tT: v.t, tT2: v.t3, oD: v.d, oD2: v.d2 });
      R.gather = gather.bind({ ...base, tH: v.hc, tN: v.d, tG: v.g, oF: v.f, oN: v.n });
      R.filt = filt.bind({ ...base, tF: v.f, tNr: v.n, oF: v.f2, oN: v.n2 });
      if (SB) {
        const sw = Math.ceil(w / SB.SC),
          sh = Math.ceil(h / SB.SC);
        mk('q', sw, sh);
        R.acc = dev.createBuffer({ size: sw * sh * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        all.push(R.acc);
        R.sw = sw;
        R.sh = sh;
      }
    }
    const on = (cam, L) => {
      if (!(P('lens', 1) > 0) || compare() || eng.skip?.has?.('lens')) return false;
      const free =
        L && L.override !== undefined
          ? !!L.override
          : cam.override || cam.shot === undefined || cam.shot === null || cam.shot < 0;
      return !free || P('lensFree', 0) > 0;
    };
    function run(enc, T) {
      const fr = T.fr,
        cam = fr.cam || {},
        L = T.lens || cam;
      if (T.clean || !cam.position || !on(cam, T.lens)) return;
      const w = T.width,
        h = T.height;
      if (!(w >= 16 && h >= 16) || w > 8192 || h > 8192 || !T.depthView || !T.velocityView) return;
      alloc(w, h);
      const sc = h / 1080,
        near = T.near || 0.25,
        asp = w / h;
      const fovY = Math.min(150, Math.max(1, (T.lens && T.lens.fovY) || cam.fovY || 40));
      const pos = Array.from(cam.position),
        tgt = Array.from(cam.target),
        b = basis({ position: pos, target: tgt });
      const focus = P('lensFocus', 0) || L.focusDistance || cam.focusDistance || Math.hypot(...sub(tgt, pos));
      const fnum = Math.max(0.7, P('lensF', 0) || L.aperture || 8);
      const shutter = Math.min(0.1, Math.max(0, P('lensShutter', 0) || L.shutter || 0));
      const mbS = Math.min(4, Math.max(0, P('lensMB', 1))),
        dofS = Math.min(16, Math.max(0, P('lensDOF', 1)));
      const o = optics(fovY, focus, fnum, h),
        K = o.k * dofS;
      const lim = cfg.span * 16 - 2;
      const maxC = Math.min(lim, (ref ? 28 : LENS.maxCoc) * sc),
        maxM = Math.min(lim, (ref ? 60 : LENS.maxBlur) * sc);
      //
      const reachC = K * Math.max(1, o.S / Math.max(near, 0.4) - 1),
        doD = reachC > 0.4,
        doG = reachC > Math.min(S.NEAR0, S.FAR0);
      let dt = T.dt ?? fr.dt,
        synth = 0,
        vp = T.viewProj || fr.viewProj,
        pvp = T.prevViewProj || fr.prevViewProj,
        nb = 0;
      if (!ctx.features?.motion || !pvp) {
        //
        {
          if (!(dt > 1e-5) || fr.reset) dt = 1 / 60;
          if (!(fr.dt > 1e-5) || fr.reset) synth = 1;
          vp = viewProj({ position: pos, target: tgt, fovY }, asp, near, new Float32Array(16));
          pvp = viewProj(
            typeof cam.shot === 'number' ? camInShot(cam, fr.t, fr.t - dt, ctx.train) : cam,
            asp,
            near,
            new Float32Array(16),
          );
        }
        if (!ctx.features?.meshPrev && ctx.train?.bodies && P('lensLegacy', 1) > 0) {
          const A = ctx.train.bodies(fr.t),
            B = ctx.train.bodies(fr.t - dt);
          const idx = A.map((x, i) => [Math.hypot(...sub(x.pos, pos)) - x.halfLen * 0.5, i])
            .sort((x, y) => x[0] - y[0])
            .slice(0, 8);
          for (const [, i] of idx)
            U.set(
              [
                ...A[i].pos,
                A[i].halfLen,
                ...A[i].fwd,
                (ctx.train.vehicles?.[i]?.height || 4.2) + 0.8,
                ...sub(A[i].pos, B[i].pos),
                0,
              ],
              OFF_BODY + nb++ * 12,
            );
        }
      }
      const mbk = dt > 1e-5 && pvp && vp ? 0.5 * Math.min(4, (shutter / dt) * mbS) : 0;
      const dbg = P('lensDebug', 0),
        ca = P('lensCA', 0);
      if (!doD && mbk <= 0 && !dbg && !ca) return;
      const ty = Math.tan((fovY * Math.PI) / 360);
      U.set(
        [
          w,
          h,
          1 / w,
          1 / h,
          R.hw,
          R.hh,
          1 / R.hw,
          1 / R.hh,
          ...pos,
          near,
          ...b.f,
          order.length,
          b.r[0] * ty * asp,
          b.r[1] * ty * asp,
          b.r[2] * ty * asp,
          nb,
          b.u[0] * ty,
          b.u[1] * ty,
          b.u[2] * ty,
          T.exposure || eng.exposure || 1,
          mbk,
          maxM,
          ref ? 0 : 0.3,
          dbg,
          doD ? K * o.S : 0,
          doD ? K : 0,
          maxC,
          sc,
          synth,
          doG ? 1 : 0,
          ca,
          mbk > 0 ? P('lensArc', 1) : 0,
        ],
        0,
      );
      if (vp) U.set(vp, 36);
      if (pvp) U.set(pvp, 52);
      dev.queue.writeBuffer(ub, 0, U);
      const src = T.colorCopyView,
        v = R.v;
      let per = R.cache.get(src);
      if (!per) {
        if (R.cache.size > 8) R.cache.clear();
        per = { m: new Map() };
        R.cache.set(src, per);
      }
      const key = order.map((l) => l.id).join(',');
      let pb = per.m.get(key);
      if (!pb) {
        const a = (i) => order[i]?.view || dummyV;
        pb = prep.bind({
          ...R.base,
          tC: src,
          tD: T.depthView,
          tV: T.velocityView,
          tA0: a(0),
          tA1: a(1),
          tA2: a(2),
          tA3: a(3),
          oG: v.g,
          oH: v.hc,
          oT: v.t,
          oT2: v.t2,
        });
        per.m.set(key, pb);
      }
      const sb = (per.s ??= stat.bind({ ...R.base, tT2: v.t2, tG: v.g, oS: v.t3 }));
      const cb = (per.c ??= comp.bind({
        ...R.base,
        tC: src,
        tG: v.g,
        tF: v.f2,
        tNr: v.n2,
        tN: v.d,
        tN2: v.d2,
        oC: v.o,
        tQ: v.q,
      }));
      const doB = SB && mbk > 0;
      if (sparse) {
        enc.clearBuffer(R.wl, 0, 12);
        //
        if (!inst.bench && T.color && T.colorCopy) {
          if (seen.has(T)) enc.copyTextureToTexture({ texture: T.colorCopy }, { texture: T.color }, [w, h]);
          else seen.add(T);
        }
      } else if (doB) enc.clearBuffer(R.acc);
      const tw = ctx.timing?.('lens');
      const c = enc.beginComputePass(tw ? { timestampWrites: tw } : undefined);
      const go = (pp, bg, x, y, s = 8) => {
        if (inst.only && inst.only !== pp.name) return;
        c.setPipeline(pp.p);
        c.setBindGroup(0, bg);
        c.dispatchWorkgroups(Math.ceil(x / s), Math.ceil(y / s));
      };
      const walk = (pp, bg, x, y) => (sparse ? go(pp, bg, GROUPS * 8, 8) : go(pp, bg, x, y));
      go(prep, pb, R.tw * S.TG, R.th * S.TG, S.TG);
      go(stat, sb, R.tw, R.th);
      go(dil, R.dil, R.tw, R.th);
      if (doB) {
        const r = (per.r ??= { ...R.base, tG: v.g, tC: src, tN: v.d, tN2: v.d2, acc: { buffer: R.acc }, oQ: v.q });
        walk(B.splat, (per.b1 ??= B.splat.bind(r)), R.sw, R.sh);
        walk(B.resolve, (per.b2 ??= B.resolve.bind(r)), R.sw, R.sh);
        if (sparse) walk(B.wipe, (per.b3 ??= B.wipe.bind(r)));
      }
      if (doG) {
        walk(gather, R.gather, R.hw, R.hh);
        walk(filt, R.filt, R.hw, R.hh);
      }
      if (slot && !sparse) go(comp, cb, w, h);
      for (const l of order) if (l.dirty) clearLayer(c, l);
      c.end();
      if (slot && !sparse) return { view: v.o, texture: R.o };
      const ts = sparse ? ctx.timing?.('lens') : undefined;
      const rp = enc.beginRenderPass({
        colorAttachments: [
          { view: T.colorView, loadOp: sparse ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        ],
        ...(ts ? { timestampWrites: ts } : {}),
      });
      if (!inst.only || inst.only === 'comp') {
        rp.setPipeline(comp.p);
        rp.setBindGroup(0, cb);
        if (sparse) rp.draw(4, R.tw * R.th);
        else rp.draw(3);
      }
      rp.end();
    }
    const inst = {
      optics,
      run,
      inplace: sparse,
      get resources() {
        return R;
      },
      update(t, fr) {
        order = [];
        active = !!fr.cam && on(fr.cam, fr.lens);
        const w = fr.outWidth || fr.width || eng.w,
          h = fr.outHeight || fr.height || eng.h;
        if (active && w >= 16 && h >= 16 && w <= 8192 && h <= 8192) alloc(w, h);
      },
      resize(w, h) {
        if (R) R.cache.clear();
        if (w >= 16 && h >= 16 && w <= 8192 && h <= 8192) alloc(w, h);
        order = [];
      },
      dispose() {
        if (R) for (const t of R.all) t.destroy();
        for (const L of layers.values()) L.texture.destroy();
        ub.destroy();
        dummy.destroy();
        active = false;
      },
    };
    if (slot) inst.lens = run;
    else inst.post = run;
    return inst;
  },
};
