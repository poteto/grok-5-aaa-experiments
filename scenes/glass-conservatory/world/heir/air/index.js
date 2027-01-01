import { shader, tex, buffer } from '../../../engine/gpu.js';
import { toHalf } from '../../../engine/half.js';
import { HEAD } from '../../../engine/frame/base.js';
import { spdSum } from '../../../engine/spd/post/chain.js';
import { SHOTS } from '../../shots.js';
import { AIR } from './layout.js';
import { FIELD, LOOK } from './settings.js';
import { houseMap, mistSources } from './house.js';
import { axes, plan, buildField, rng, TILE, SUB, MAXL } from './field.js';
import * as S from './wgsl.js';
import * as bakes from '../../../fast/bakes/index.js';
import { airLight } from '../../lighting/traced.js';

const HDR = 'rgba16float';

function noise3(d) {
  const N = 32,
    R = rng(91),
    out = new Uint8Array(N * N * N * 4);
  for (let ch = 0; ch < 4; ch++) {
    const acc = new Float32Array(N * N * N);
    for (const [C, amp] of [
      [4, 0.6],
      [8, 0.28],
      [16, 0.12],
    ]) {
      const lat = Float32Array.from({ length: C * C * C }, R),
        at = (x, y, z) => lat[((z % C) * C + (y % C)) * C + (x % C)];
      const L = (p, q, t) => p + (q - p) * t;
      for (let z = 0, i = 0; z < N; z++)
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++, i++) {
            const fx = (x * C) / N,
              fy = (y * C) / N,
              fz = (z * C) / N,
              ix = fx | 0,
              iy = fy | 0,
              iz = fz | 0;
            let u = fx - ix,
              v = fy - iy,
              w = fz - iz;
            u *= u * (3 - 2 * u);
            v *= v * (3 - 2 * v);
            w *= w * (3 - 2 * w);
            acc[i] +=
              amp *
              L(
                L(L(at(ix, iy, iz), at(ix + 1, iy, iz), u), L(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), u), v),
                L(
                  L(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), u),
                  L(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), u),
                  v,
                ),
                w,
              );
          }
    }
    let m = 0,
      s = 0;
    for (const v of acc) m += v;
    m /= acc.length;
    for (const v of acc) s += (v - m) ** 2;
    s = Math.sqrt(s / acc.length);
    for (let i = 0; i < acc.length; i++)
      out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(127.5 + ((acc[i] - m) / s) * 42)));
  }
  return up3(d, [N, N, N], 'rgba8unorm', out, 4);
}
function up3(d, dims, fmt, data, bpp) {
  const t = tex(d, dims[0], dims[1], fmt, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
    depth: dims[2],
    dimension: '3d',
  });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: dims[0] * bpp, rowsPerImage: dims[1] }, dims);
  t.v = t.createView();
  return t;
}
const half = (a) => {
  const o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = toHalf(a[i]);
  return o;
};

const makePass = (r, name, code, fmts) => spdSum(makeOne, r, name, code, fmts);
async function makeOne(r, name, code, fmts) {
  const d = r.device,
    g = /@group\(1\)/.test(code) ? 1 : 0,
    ent = [],
    names = [];
  for (const m of code.matchAll(
    new RegExp(`@group\\(${g}\\) @binding\\((\\d+)\\) (var<uniform>|var) (\\w+): ([^;]+);`, 'g'),
  )) {
    const t = m[4],
      e = { binding: +m[1], visibility: GPUShaderStage.FRAGMENT };
    names.push(m[3]);
    if (m[2] !== 'var') e.buffer = { type: 'uniform' };
    else if (t === 'sampler') e.sampler = {};
    else if (t.includes('depth')) e.texture = { sampleType: 'depth' };
    else e.texture = { viewDimension: t.includes('3d') ? '3d' : '2d' };
    ent.push(e);
  }
  const bl = d.createBindGroupLayout({ entries: ent }),
    module = shader(d, code + HEAD, name);
  const pipe = await d.createRenderPipelineAsync({
    label: name,
    layout: d.createPipelineLayout({ bindGroupLayouts: g ? [r.frameLayout, bl] : [bl] }),
    vertex: { module, entryPoint: 'vsFull' },
    fragment: { module, entryPoint: 'fs', targets: [].concat(fmts).map((format) => ({ format })) },
  });
  const cache = new Map(),
    ids = new Map();
  return (enc, target, res) => {
    const list = names.map((n) => {
      const x = res[n];
      if (!x) throw new Error(name + ' missing ' + n);
      return x;
    });
    const key = list
      .map((x) => {
        if (!ids.has(x)) ids.set(x, ids.size);
        return ids.get(x);
      })
      .join();
    let bg = cache.get(key);
    if (!bg) {
      if (cache.size > 16) cache.clear();
      cache.set(
        key,
        (bg = d.createBindGroup({
          layout: bl,
          entries: list.map((x, i) => ({
            binding: ent[i].binding,
            resource: x.createView ? (x.v ||= x.createView()) : x,
          })),
        })),
      );
    }
    const p = enc.beginRenderPass({
      colorAttachments: [].concat(target).map((t) => ({ view: t.v, loadOp: 'clear', storeOp: 'store' })),
    });
    p.setPipeline(pipe);
    if (g) p.setBindGroup(0, r.frameBG);
    p.setBindGroup(g, bg);
    p.draw(3);
    p.end();
  };
}
const STOP_E = [{ buffer: {} }, { buffer: { type: 'storage' } }],
  AMB_E = [{ buffer: {} }, { storageTexture: { access: 'write-only', format: HDR, viewDimension: '3d' } }];
function kernel(r, name, code, entries) {
  const d = r.device,
    C = GPUShaderStage.COMPUTE;
  const bl = d.createBindGroupLayout({ entries: entries.map((e, binding) => ({ binding, visibility: C, ...e })) });
  const job = d
    .createComputePipelineAsync({
      label: name,
      layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, bl] }),
      compute: { module: shader(d, code, name), entryPoint: 'main' },
    })
    .then((pipe) => ({ bl, pipe }));
  job.catch(() => {});
  return job;
}

const early = new WeakMap();
function compiled(r, tune, pre = false) {
  const march = S.MARCH(tune.air_steps || 14);
  let J = early.get(r);
  if (!J || J.march !== march) {
    J = {
      march,
      passes: Promise.all([
        makePass(r, 'hrAirMarch', march, [HDR, HDR, HDR]),
        makePass(r, 'hrAirBG', S.BG, HDR),
        makePass(r, 'hrAirBlur', S.BLUR, HDR),
        makePass(r, 'hrAirComp', S.COMP, HDR),
      ]),
    };
    J.passes.catch(() => {});
    early.set(r, J);
  }
  if (!pre && !J.hrAirStop) {
    J.hrAirStop = kernel(r, 'hrAirStop', S.STOP, STOP_E);
    J.hrAirAmb = kernel(r, 'hrAirAmb', S.AMB, AMB_E);
  }
  return J;
}
async function compute(r, name, res, n, after) {
  const d = r.device,
    { bl, pipe } = await early.get(r)[name];
  const enc = d.createCommandEncoder(),
    p = enc.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, r.frameBG);
  p.setBindGroup(
    1,
    d.createBindGroup({ layout: bl, entries: res.map((resource, binding) => ({ binding, resource })) }),
  );
  p.dispatchWorkgroups(...n);
  p.end();
  after?.(enc);
  d.queue.submit([enc.finish()]);
}
const ubuf = (d, a) => buffer(d, new Float32Array(a), GPUBufferUsage.UNIFORM);

async function readStop(r, tiles) {
  const d = r.device,
    n = TILE * SUB,
    A = axes(),
    bytes = Math.max(1, tiles.length) * n * n * 4;
  const u = new Float32Array((3 + MAXL) * 4);
  u.set([...A.U, 0, ...A.V, 0, ...A.S, 0]);
  tiles.forEach((t, i) => u.set([...t.at, t.R], 12 + i * 4));
  if (!tiles.length) return [];
  const ub = ubuf(d, u);
  const ob = d.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
    rb = d.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  await compute(
    r,
    'hrAirStop',
    [{ buffer: ub }, { buffer: ob }],
    [Math.ceil(n / 8), Math.ceil(n / 8), tiles.length],
    (e) => e.copyBufferToBuffer(ob, 0, rb, 0, bytes),
  );
  await rb.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(rb.getMappedRange().slice(0));
  rb.destroy();
  ob.destroy();
  ub.destroy();
  return tiles.map((_, i) => out.subarray(i * n * n, (i + 1) * n * n));
}
function up2(d, w, h, data) {
  return up2h(d, w, h, half(data));
}
function up2h(d, w, h, data) {
  const t = tex(d, w, h, HDR, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
  t.v = t.createView();
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: w * 8 }, [w, h]);
  return t;
}

function spans(shots) {
  const out = [];
  const put = (t0, t1, s) => out.push({ t0, t1, v: [s.shafts ?? 1, s.depth ?? 1, s.mist ?? 1, 0] });
  if (Array.isArray(shots)) for (const s of shots) put(s.t0 ?? s.t?.[0], s.t1 ?? s.t?.[1], s);
  else
    for (const [k, s] of Object.entries(shots || {})) {
      const q = SHOTS.find((x) => x?.name === k);
      if (q && q.t0 != null) put(q.t0, q.t1, s);
    }
  return out;
}
const strengthAt = (L, t) =>
  (L.find((s) => t >= s.t0 && t < s.t1) || (L.length && t >= L[L.length - 1].t1 ? L[L.length - 1] : null))?.v || [
    1, 1, 1, 0,
  ];

async function install(engine, r) {
  const pc = r.post,
    d = r.device,
    tune = engine.options.tune || {};
  if (!pc?.stage || !r.shadows) return;
  const t00 = performance.now();
  const over = (o) => {
    const k = { ...o };
    for (const n in k) if (typeof tune['air_' + n] === 'number') k[n] = tune['air_' + n];
    return k;
  };
  const div = tune.air_div || 2;
  const passes = compiled(r, tune, bakes.expect(engine, 'air')).passes;
  const nz = noise3(d);
  const A = new Float32Array(S.NU * 4),
    ub = d.createBuffer({ size: A.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const put = (i, ...v) => A.set(v, i * 4);
  const own = {
    buffer: ubuf(
      d,
      [
        1, 1, 1, 1, 0.5, 4.5, 0.6, 2.2, 1, 1, 1, 1, 0.004, 0.03, 0.3, 0, 1, 1, 1, 0, 0, 1, 100, 1, 1, 1, 1, 1, 1, 0.4,
        1, 0,
      ],
    ),
  };
  const api = (engine.hrAir = { on: true, look: {}, field: {}, stats: {}, leaders: [] });
  let Wd = null;
  api.rebuild = async (layout = AIR, extra = {}) => {
    const t0 = performance.now();
    const pick = (o) => Object.fromEntries(Object.entries(layout.look || {}).filter(([k]) => k in o));
    const K = (api.field = over({ ...FIELD, ...pick(FIELD), ...extra }));
    api.look = over({ ...LOOK, ...pick(LOOK) });
    const ot = engine.hrOutside?.tone;
    if (ot)
      for (const [n, v] of Object.entries(ot)) {
        const key = 'out' + n[0].toUpperCase() + n.slice(1);
        if (key in api.look) api.look[key] = v;
      }
    api.spans = spans(layout.shots);
    r._writeFrame({ position: [0, 1.5, 0], target: [0, 1.5, -5], fovY: 1 }, 0);
    r._cachedShadows();
    let P =
      !Wd && layout === AIR && !Object.keys(extra).length && bakes.expect(engine, 'air')
        ? await bakes.get(engine, 'air')
        : null;
    if (
      P &&
      (!r.bakes.graded ||
        !bakes.same(P.meta.K, K) ||
        !bakes.same(P.meta.src, mistSources(engine, layout)) ||
        !bakes.near(P.meta.F.A.S, axes().S) ||
        !bakes.same(
          P.meta.tiles,
          plan(K).map((t) => ({ at: t.at, R: t.R, id: t.id })),
        ) ||
        P.t0?.length !== P.meta.F.AW * P.meta.F.AH * 4 ||
        P.t1?.length !== P.t0.length ||
        P.map?.length !== P.meta.H.nx * P.meta.H.nz * 4 ||
        P.amb?.length !== P.meta.ad[0] * P.meta.ad[1] * P.meta.ad[2] * 4)
    )
      P = null;
    let F, src, H, t1, t2, heirT0, heirT1, heirMap, heirAmb, size, ad;
    if (P) {
      ({ F, src, H, ad } = P.meta);
      t1 = t2 = performance.now();
      heirT0 = up2h(d, F.AW, F.AH, P.t0);
      heirT1 = up2h(d, F.AW, F.AH, P.t1);
      heirMap = up2h(d, H.nx, H.nz, P.map);
      size = H.hi.map((v, i) => v - H.lo[i]);
      heirAmb = bakes.volume(d, ad, r.traced ? airLight(r, P.amb, ad, H.lo, size) : P.amb, 'heir.air.amb');
      heirAmb.v = heirAmb.createView();
      engine.bakes.use('air');
      engine.bakes.drop('air');
    } else {
      if (!Wd) engine.bakes?.refuse('air');
      compiled(r, tune);
      const tiles = plan(K),
        stop = await readStop(r, tiles);
      t1 = performance.now();
      F = buildField(tiles, stop, K);
      src = mistSources(engine, layout);
      H = houseMap(layout, K, src);
      t2 = performance.now();
      if (Wd) for (const t of Wd.own) t.destroy();
      heirT0 = up2(d, F.AW, F.AH, F.t0);
      heirT1 = up2(d, F.AW, F.AH, F.t1);
      heirMap = up2(d, H.nx, H.nz, H.data);
      size = H.hi.map((v, i) => v - H.lo[i]);
      ad = size.map((v) => Math.max(2, Math.ceil(v / 0.75)));
      heirAmb = tex(d, ad[0], ad[1], HDR, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING, {
        depth: ad[2],
        dimension: '3d',
      });
      heirAmb.v = heirAmb.createView();
      const ab = ubuf(d, [...H.lo, 0, ...size, 0]);
      await compute(
        r,
        'hrAirAmb',
        [{ buffer: ab }, heirAmb.v],
        ad.map((v) => Math.ceil(v / 4)),
      );
    }
    put(0, ...F.A.U, 0);
    put(1, ...F.A.V, 0);
    put(2, ...F.A.S, 0);
    put(3, ...H.lo, F.list.length);
    put(4, ...H.hi, src.length);
    put(5, H.x0, H.z0, 1 / (H.nx * H.cell), 1 / (H.nz * H.cell));
    put(6, ...H.lo, 0);
    put(7, ...size.map((v) => 1 / v), 0);
    src.forEach((s, i) => {
      put(S.M0 + 2 * i, ...s.at, s.r);
      put(S.M0 + 2 * i + 1, s.h, s.k, s.dir[0], s.dir[1]);
    });
    F.list.forEach((l, i) => {
      put(S.L0 + 3 * i, ...l.at, l.R);
      put(S.L0 + 3 * i + 1, l.end, l.gain, l.bound, l.seed);
      put(S.L0 + 3 * i + 2, l.low, l.fan, l.ax, l.ay);
    });
    api.layout = layout;
    Wd = { res: { heirT0, heirT1, heirMap, heirAmb }, own: [heirT0, heirT1, heirMap, heirAmb] };
    api.leaders = F.list.map((l) => ({
      id: l.id,
      at: l.at,
      gain: l.gain,
      open: l.open,
      len: l.len,
      strands: l.strands,
    }));
    api.mists = src;
    api.stats = {
      openings: F.list.length,
      strands: F.list.reduce((a, l) => a + l.strands.length, 0),
      readMs: Math.round(t1 - t0),
      buildMs: Math.round(t2 - t1),
      totalMs: Math.round(performance.now() - t0),
      MB: +((F.AW * F.AH * 16 + H.nx * H.nz * 8 + ad[0] * ad[1] * ad[2] * 8) / 1e6).toFixed(1),
    };
  };
  await api.rebuild(AIR);
  const [march, bgp, blur, comp] = await passes;
  let T = null;
  const target = (w, h) => {
    const t = tex(
      d,
      w,
      h,
      HDR,
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    );
    t.v = t.createView();
    return t;
  };
  const resize = () => {
    if (T && T.w === r.w && T.h === r.h) return;
    if (T) for (const t of T.all) t.destroy();
    const w = Math.ceil(r.w / div),
      h = Math.ceil(r.h / div);
    T = { w: r.w, h: r.h, m: [target(w, h), target(w, h), target(w, h)], bg0: target(64, 36), bg: target(64, 36) };
    T.all = [...T.m, T.bg0, T.bg];
  };
  const fill = (cam, t) => {
    const k = api.look,
      s = strengthAt(api.spans, t),
      hz = 1 + ((cam.haze ?? 1) - 1) * k.trim;
    A[11] = t;
    A[3] = cam.position[0];
    A[7] = cam.position[1];
    A[31] = cam.position[2];
    const E = r.sunE || [1, 1, 1],
      y = 0.2126 * E[0] + 0.7152 * E[1] + 0.0722 * E[2];
    const ex = pc.u?.[10] || 0.6;
    const tint = E.map((v, i) => (1 + (v / y - 1) * k.warm) * (i === 1 ? 1 + k.green : 1 - k.green * 0.5));
    put(8, ...tint, Math.pow(ex / 0.8, 1 - k.adapt));
    put(9, s[0] * hz, s[1] * hz, s[2] * hz, 0);
    S.KEYS.forEach((n, i) => {
      A[S.K0 * 4 + i] = k[n];
    });
    d.queue.writeBuffer(ub, 0, A);
  };
  const stage = pc.stage.bind(pc),
    P = { buffer: pc.ub },
    heirA = { buffer: ub };
  let fresh = true;
  pc.stage = (name, E) => {
    if (name !== 'vol' || !api.on || !pc.fogEnabled || r.env.debugView || pc.set.giDebug) return stage(name, E);
    resize();
    fill(pc.cam, pc.t);
    const e = E();
    const G = r.grade?.look?.air && pc.gradeRoute?.vol ? r.grade.uA : own;
    const gainT = pc.meterOn ? pc.meterH[pc.k] : pc.meterOne;
    const res = {
      P,
      heirA,
      sm: r.linSamp,
      gainT,
      cz: pc.cz,
      nz,
      G,
      ...Wd.res,
      src: pc.lit,
      col: pc.lit,
      ta: T.m[0],
      tb: T.m[1],
      tc: T.m[2],
      bgT: T.bg,
      dep: r.depthMS,
    };
    if (!(r.skip || {}).vol || fresh) {
      march(e, T.m, res);
      bgp(e, T.bg0, res);
      blur(e, T.bg, { src: T.bg0, sm: r.linSamp });
      fresh = false;
    }
    comp(e, pc.comb, res);
    for (const x of r.features) x.after_vol?.(e, r, pc);
  };
  api.targets = () => T;
  api.stats.loadMs = Math.round(performance.now() - t00);
  engine.loadLog?.push(`heir.air: ${api.stats.loadMs} ms`);
}

export default {
  setup({ engine, renderer: r }) {
    const tune = engine.options.tune || {};
    if (tune.air_early === 0 || engine.only || !r.post?.stage || !r.shadows) return;
    try {
      const pre = bakes.expect(engine, 'air');
      compiled(r, tune, pre);
      if (pre)
        Promise.all([bakes.get(engine, 'air'), bakes.get(engine, 'gi')])
          .then(([a, g]) => {
            if ((!a || !g) && !engine.bakes.graded) compiled(r, tune);
          })
          .catch(() => {});
    } catch (e) {}
  },
  async afterLoad(engine, r) {
    try {
      await install(engine, r);
    } catch (e) {
      if (engine.options.tune?.hstrict) throw e;
      console.warn('heir air skipped: ' + (e.stack || e));
      if (engine.hrAir) engine.hrAir.on = false;
    }
  },
};
