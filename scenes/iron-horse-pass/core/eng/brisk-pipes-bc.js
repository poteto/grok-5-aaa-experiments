//
//
//
//
//
import PLAN from './brisk-pipes-bc-plan.js';
import CODE from './brisk-pipes-bc-enc.js';
import LITE from './brisk-pipes-bc-lite.js';
import CODE2 from './brisk-pipes-bc-enc2.js';
import { mixer, encoder2, build, planes, layerBytes } from './brisk-pipes-bc-mix.js';

const FEAT = 'texture-compression-bc';
const FMT = {
  rgba8unorm: 'bc7-rgba-unorm',
  'rgba8unorm-srgb': 'bc7-rgba-unorm-srgb',
  bgra8unorm: 'bc7-rgba-unorm',
  'bgra8unorm-srgb': 'bc7-rgba-unorm-srgb',
};
const MIN = 5e5,
  ODD = 'texture-compression-unaligned';

if (globalThis.GPUAdapter && (PLAN.t || globalThis.__briskBc)) {
  const rd = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = function (d = {}, ...r) {
    try {
      if (this.features.has(FEAT))
        d = {
          ...d,
          requiredFeatures: [
            ...new Set([...(d.requiredFeatures || []), FEAT, ...[ODD].filter((f) => this.features.has(f))]),
          ],
        };
    } catch {}
    return rd.call(this, d, ...r);
  };
}

//
const TEX = new WeakMap(),
  VIEW = new WeakMap(),
  GRP = new WeakMap();
let hooked = false,
  live = 0;
const N = {};
const of = (r) => (r ? VIEW.get(r)?.t || TEX.get(r) : null);
//
const site = () => {
  for (const m of (new Error().stack || '').matchAll(/\/([^\/\s():]+)\/([^\/\s():]+\.js)/g))
    if (!/^brisk-pipes-bc|^scene\.js$/.test(m[2])) return m[1] + '/' + m[2];
  return '';
};
const where = (n) =>
  (new Error().stack || '')
    .split('\n')
    .slice(n)
    .map((s) => /\/rt\/([^\s)]+)/.exec(s)?.[1])
    .filter(Boolean)
    .slice(0, 3)
    .join(' ');
const touch = (r, why) => {
  const t = of(r);
  if (t && t.D.done) t.D.late(t, why);
};

function sub(g, kind) {
  const G = GRP.get(g);
  if (!G) return g;
  return G.D.bind(G, g, kind);
}
function hook() {
  if (hooked) return;
  hooked = true;
  const T = GPUTexture.prototype,
    E = GPUCommandEncoder.prototype,
    Q = GPUQueue.prototype;
  const wrap = (P, k, f) => {
    const o = P[k];
    if (!o) return;
    N[k] = o;
    P[k] = function (...a) {
      f(a, this);
      return o.apply(this, a);
    };
  };
  const cv = (N.createView = T.createView),
    td = (N.destroy = T.destroy);
  T.createView = function (d) {
    const v = cv.call(this, d);
    const t = TEX.get(this);
    if (t) VIEW.set(v, { t, d: d ? { ...d } : {} });
    return v;
  };
  T.destroy = function () {
    const t = TEX.get(this);
    if (t) t.D.gone(t);
    return td.call(this);
  };
  wrap(Q, 'writeTexture', (a) => touch(a[0]?.texture, 'write'));
  wrap(Q, 'copyExternalImageToTexture', (a) => touch(a[1]?.texture, 'write'));
  wrap(E, 'copyBufferToTexture', (a) => touch(a[1]?.texture, 'copy'));
  wrap(E, 'copyTextureToTexture', (a) => {
    touch(a[0]?.texture, 'read');
    touch(a[1]?.texture, 'copy');
  });
  wrap(E, 'copyTextureToBuffer', (a) => touch(a[0]?.texture, 'read'));
  wrap(E, 'beginRenderPass', (a) => {
    if (live)
      for (const c of a[0]?.colorAttachments || [])
        if (c) {
          touch(c.view, 'render');
          touch(c.resolveTarget, 'render');
        }
  });
  for (const [C, kind] of [
    [GPURenderPassEncoder, 'r'],
    [GPUComputePassEncoder, 'c'],
    [globalThis.GPURenderBundleEncoder, 'b'],
  ]) {
    if (!C) continue;
    const o = C.prototype.setBindGroup;
    C.prototype.setBindGroup = function (i, g, a, b, c) {
      if (g) g = sub(g, kind);
      return a === undefined
        ? o.call(this, i, g)
        : c === undefined
          ? o.call(this, i, g, a)
          : o.call(this, i, g, a, b, c);
    };
  }
}

const dims = (s) =>
  s[Symbol.iterator]
    ? ((a) => [a[0], a[1] ?? 1, a[2] ?? 1])([...s])
    : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];
function bytes(w, h, l, m, bc) {
  let b = 0;
  for (let i = 0; i < m; i++) {
    b += bc ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 * l : w * h * 4 * l;
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  return b;
}

function aside(q, o) {
  if (globalThis.__swiftRecPipes) return 'recording';
  if (q.get('brisk.bc') === '0' || q.get('brisk') === '0') return 'off';
  if (o.baking) return 'baking';
  if (o.quality === 'ref' || q.get('q') === 'ref') return 'ref';
  if (o.isolate || o.debug || q.has('isolate')) return 'isolate';
  return '';
}

export function briskBc(dev, query, options = {}) {
  const X = globalThis.__briskBc,
    P = X?.plan || PLAN;
  const S = ((globalThis.__briskStats ||= {}).bc = { on: 0, n: 0, savedMB: 0, ms: 0 });
  const why = aside(query, options || {}) || (!P.t && !X ? 'no plan' : !dev.features.has(FEAT) ? 'no bc' : '');
  if (why) {
    S.why = why;
    return;
  }
  try {
    attach(dev, query, P, X, S);
  } catch (e) {
    S.on = 0;
    S.why = String(e);
  }
}

function attach(dev, query, P, X, S) {
  hook();
  const nat = {};
  for (const k of [
    'createTexture',
    'createBindGroupLayout',
    'createBindGroup',
    'createBuffer',
    'createShaderModule',
    'createComputePipeline',
    'createComputePipelineAsync',
    'createCommandEncoder',
    'pushErrorScope',
    'popErrorScope',
    'createPipelineLayout',
    'createRenderPipeline',
    'createRenderPipelineAsync',
    'createComputePipeline',
  ])
    nat[k] = dev[k].bind(dev);
  const Q = dev.queue,
    submit = (c) => Q.submit([c]);
  const lite = LITE > 0 && query.get('brisk.bclite') !== '0';
  const lv = +(query.get('brisk.bc') || (lite ? LITE : P.lv) || 1);
  if (lite) globalThis.__briskStats.bclite = { on: 1, lv };
  const all = [],
    LAY = new WeakMap(),
    seen = new Map();
  const D = { done: false, all, S, gen: 0, dev, nat };
  S.on = 1;
  S.lv = lv;
  const odd = dev.features.has(ODD);
  let MX = null,
    E2 = null;
  if (!X && P.x?.t && query.get('brisk.bc.mix') !== '0') {
    try {
      MX = mixer(dev, nat, P.x, S);
      E2 = encoder2(nat, Q, CODE2);
      E2.ready().catch(() => {
        E2.bad = 1;
      });
    } catch (e) {
      MX = null;
      S.mixWhy = String(e);
    }
  }
  D.enc2 = () => (E2 ||= encoder2(nat, Q, CODE2));
  dev.createTexture = (d) => {
    let t = null;
    try {
      const m = d.mipLevelCount || 1;
      if (
        FMT[d.format] &&
        (d.dimension || '2d') === '2d' &&
        (d.sampleCount || 1) === 1 &&
        d.usage & 4 &&
        !D.done &&
        (m >= 2 || !(d.usage & 24))
      ) {
        const [w, h, l] = dims(d.size),
          b = bytes(w, h, l, m);
        if (b >= (X?.min || MIN) && (!((w | h) & 3) || odd)) {
          let k0 = `${d.label || ''}|${w}x${h}x${l}|${m}|${d.format}|${d.usage}`;
          if (X) t = { site: site() };
          else if (P.d?.includes(k0)) k0 += '|' + site();
          const i = seen.get(k0) || 0;
          seen.set(k0, i + 1);
          const key = k0 + '#' + i,
            e = P.t?.[key],
            mx = MX?.T[key];
          if (!X && !mx && !(e && e <= lv)) t = null;
          else
            t = {
              ...t,
              D,
              key,
              k0,
              w,
              h,
              l,
              m,
              b,
              fmt: d.format,
              usage: d.usage,
              i: all.length,
              vf: d.viewFormats ? [...d.viewFormats] : [],
              e,
              mix: mx,
            };
        }
      }
    } catch {
      t = null;
    }
    if (!t) return nat.createTexture(d);
    let x = d;
    if (X) x = { ...d, usage: d.usage | 1 };
    if (/srgb/.test(d.format)) x = { ...d, viewFormats: [...new Set([...t.vf, d.format.replace('-srgb', '')])] };
    t.tex = nat.createTexture(x);
    TEX.set(t.tex, t);
    all.push(t);
    if (X) {
      t.at = where(2);
      const lim = Error.stackTraceLimit;
      Error.stackTraceLimit = 24;
      t.own = (new Error().stack || '')
        .split('\n')
        .map((s) => /\/rt\/([^\s):]+)/.exec(s)?.[1])
        .filter((f) => f && !/^core\/eng\/brisk-|^scene\.js$/.test(f))
        .slice(0, 6)
        .join(' ');
      Error.stackTraceLimit = lim;
    }
    return t.tex;
  };
  dev.createBindGroupLayout = (d) => {
    const l = MX?.layout(d) || nat.createBindGroupLayout(d);
    try {
      const w = new Set();
      for (const e of d.entries) if (e.storageTexture) w.add(e.binding);
      LAY.set(l, w);
    } catch {}
    return l;
  };
  const full = (r, t) => {
    const d = VIEW.get(r)?.d || {};
    return (
      !d.baseMipLevel &&
      !d.baseArrayLayer &&
      (d.mipLevelCount ?? t.m) === t.m &&
      (d.arrayLayerCount ?? t.l) === t.l &&
      (!d.format || d.format === t.fmt)
    );
  };
  dev.createBindGroup = (d) => {
    const g = nat.createBindGroup(MX?.has(d.layout) ? { ...d, entries: MX.fill(d.layout, d.entries) } : d);
    try {
      let ts = null,
        wr = null;
      const L = LAY.get(d.layout);
      for (const e of d.entries) {
        const t = of(e.resource);
        if (!t) continue;
        (ts ||= []).push(t);
        if (t.mix) (t.gs ||= []).push({ l: d.layout, b: e.binding, full: full(e.resource, t) });
        //
        if (L ? L.has(e.binding) : t.usage & 8 && oneLevel(e.resource, t)) (wr ||= []).push(t);
      }
      if (ts)
        GRP.set(g, {
          D,
          ts,
          wr,
          layout: d.layout,
          label: d.label,
          e: Array.from(d.entries, (e) => ({
            binding: e.binding,
            resource: e.resource?.buffer ? { ...e.resource } : e.resource,
          })),
        });
    } catch {}
    return g;
  };
  const oneLevel = (r, t) => {
    const d = VIEW.get(r)?.d || {};
    return (d.mipLevelCount ?? t.m - (d.baseMipLevel || 0)) === 1;
  };
  const view = (r) => {
    const v = VIEW.get(r),
      t = v ? v.t : TEX.get(r);
    if (!t || !t.on) return r;
    if (t.mx) return t.mx.views[0];
    if (!v) return t.bc;
    if (!v.bc || v.of !== t.bc) {
      v.of = t.bc;
      const d = { ...v.d };
      delete d.usage;
      if (d.format) d.format = FMT[d.format] || d.format;
      v.bc = N.createView.call(t.bc, d);
    }
    return v.bc;
  };
  D.bind = (G, g, kind) => {
    if (!D.done) {
      if (kind === 'b') for (const t of G.ts) t.bundled = 1;
      return g;
    }
    if (G.wr) for (const t of G.wr) D.late(t, 'store');
    if (X) for (const t of G.ts) if (!(t.used ||= '').includes(kind)) t.used += kind;
    if (G.gen !== D.gen) {
      G.gen = D.gen;
      G.s = g;
      if (!G.wr && G.ts.some((t) => t.on))
        G.s = nat.createBindGroup({
          label: G.label,
          layout: G.layout,
          entries: MX?.has(G.layout)
            ? MX.swap(
                G.layout,
                G.e,
                (r) => {
                  const t = of(r);
                  return t && { t, full: full(r, t) };
                },
                view,
              )
            : G.e.map((e) => ({ binding: e.binding, resource: view(e.resource) })),
        });
    }
    return G.s;
  };
  D.late = (t, why) => {
    if (!t.late) {
      t.late = why;
      if (X) t.lateAt = where(3);
    }
    if (t.on && !X) {
      S.late = (S.late || 0) + 1;
    }
  };
  D.gone = (t) => {
    t.dead = 1;
    if (t.bc && !X) {
      N.destroy.call(t.bc);
    }
    if (t.mx && !X) for (const x of t.mx.tex) x.destroy();
  };
  //
  let pipe = null,
    pipeP = null,
    bgl = null;
  const desc = () => {
    bgl ||= nat.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 4, texture: { viewDimension: '2d-array' } },
        { binding: 1, visibility: 4, buffer: { type: 'storage' } },
        { binding: 2, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
        { binding: 3, visibility: 4, buffer: { type: 'storage' } },
      ],
    });
    return {
      label: 'brisk-bc',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      compute: { module: nat.createShaderModule({ code: X?.code || CODE, label: 'brisk-bc' }), entryPoint: 'main' },
    };
  };
  const flags = X?.flags ?? P.flags ?? 3,
    skip = X?.skip ?? P.skip ?? 200;
  let failed = false;
  if (!X)
    pipeP = nat.createComputePipelineAsync(desc()).then(
      (p) => (pipe = p),
      (e) => {
        failed = true;
        S.why = 'encoder: ' + e.message;
      },
    );
  const CAP = 32 << 20;
  //
  D.encode = (list, { step = 1, measure = false, f = flags, sk = skip, mips = 99, parts } = {}) => {
    pipe ||= nat.createComputePipeline(desc());
    const jobs = [];
    for (const p of parts || []) {
      const w = Math.max(1, p.src.width >> p.sm),
        h = Math.max(1, p.src.height >> p.sm),
        bw = Math.ceil(w / 4),
        bh = Math.ceil(h / 4),
        stride = Math.ceil(bw / 16) * 16;
      const per = stride * bh * 16,
        n = Math.max(1, Math.min(p.n, Math.floor(CAP / per)));
      for (let z = 0; z < p.n; z += n)
        jobs.push({
          t: { tex: p.src, bc: p.dst, fmt: 'rgba8unorm' },
          k: 0,
          m: p.sm,
          dm: p.dm,
          dz: p.dz + z,
          w,
          h,
          bw,
          bh,
          stride,
          z: p.sz + z,
          n: Math.min(n, p.n - z),
          per,
        });
    }
    if (!parts)
      list.forEach((t, k) => {
        if (step === 1 && !t.bc)
          t.bc = nat.createTexture({
            label: 'bc ' + t.key,
            size: [t.w, t.h, t.l],
            mipLevelCount: t.m,
            format: FMT[t.fmt],
            usage: 6,
            viewFormats: t.vf.map((v) => FMT[v] || v),
          });
        for (let m = 0; m < Math.min(t.m, mips); m++) {
          const w = Math.max(1, t.w >> m),
            h = Math.max(1, t.h >> m),
            bw = Math.ceil(w / 4),
            bh = Math.ceil(h / 4),
            stride = Math.ceil(bw / 16) * 16;
          const per = stride * bh * 16,
            n = step > 1 ? t.l : Math.max(1, Math.min(t.l, Math.floor(CAP / per)));
          for (let z = 0; z < t.l; z += n)
            jobs.push({ t, k, m, w, h, bw, bh, stride, z, n: Math.min(n, t.l - z), per });
        }
      });
    const big = step > 1 ? 256 : Math.max(256, ...jobs.map((j) => j.per * j.n));
    if (!D.out || D.out.size < big) {
      D.out?.destroy();
      D.out = nat.createBuffer({ size: step > 1 ? big : Math.max(big, CAP), usage: 128 | 4 });
    }
    const out = D.out;
    const ub = nat.createBuffer({ size: Math.max(1, jobs.length) * 256, usage: 64, mappedAtCreation: true });
    const A = ub.getMappedRange();
    jobs.forEach((j, i) => {
      new Uint32Array(A, i * 256, 10).set([
        j.bw,
        j.bh,
        j.stride,
        j.z,
        j.w,
        j.h,
        j.k * 16,
        f | (step > 1 ? 4 : 0),
        step,
        0,
      ]);
      new Float32Array(A, i * 256 + 40, 2).set([64 * 100, sk]);
    });
    ub.unmap();
    const st = nat.createBuffer({ size: Math.max(1, list.length) * 64, usage: 128 | 4 });
    let e = nat.createCommandEncoder(),
      used = 0;
    jobs.forEach((j, i) => {
      const t = j.t;
      const v = N.createView.call(t.tex, {
        format: t.fmt.replace('-srgb', ''),
        dimension: '2d-array',
        baseMipLevel: j.m,
        mipLevelCount: 1,
        baseArrayLayer: j.z,
        arrayLayerCount: j.n,
      });
      const g = nat.createBindGroup({
        layout: bgl,
        entries: [v, { buffer: out }, { buffer: ub, size: 48 }, { buffer: st }].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
      const p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, g, [i * 256]);
      p.dispatchWorkgroups(Math.ceil(Math.ceil(j.bw / step) / 8), Math.ceil(Math.ceil(j.bh / step) / 8), j.n);
      p.end();
      if (step === 1) {
        e.copyBufferToTexture(
          { buffer: out, bytesPerRow: j.stride * 16, rowsPerImage: j.bh },
          { texture: t.bc, mipLevel: j.dm ?? j.m, origin: [0, 0, j.dz ?? j.z] },
          [j.bw * 4, j.bh * 4, j.n],
        );
        used += j.per * j.n;
        if (used > 4 * CAP) {
          submit(e.finish());
          e = nat.createCommandEncoder();
          used = 0;
        }
      }
    });
    let rb = null;
    if (measure) {
      rb = nat.createBuffer({ size: st.size, usage: 9 });
      e.copyBufferToBuffer(st, 0, rb, 0, st.size);
    }
    submit(e.finish());
    ub.destroy();
    st.destroy();
    if (!measure) return null;
    return rb.mapAsync(1).then(() => {
      const a = new Uint32Array(rb.getMappedRange());
      const r = list.map((t, k) => {
        const o = k * 16,
          L = (i) => a[o + i] + a[o + i + 1] * 65536;
        return {
          se: [L(0), L(2), L(4), L(6)],
          busy: a[o + 8],
          v: L(9) * 64,
          bad: a[o + 11],
          mx: a[o + 12],
          n: a[o + 13],
          sum: L(14),
        };
      });
      rb.destroy();
      return r;
    });
  };
  D.free = () => {
    D.out?.destroy();
    D.out = null;
    E2?.free();
  };
  D.build = (t, codes, arr) => build(nat, D.enc2(), (parts) => D.encode([t], { parts }), t, codes, arr);
  D.saves = (t) => t.b - bytes(t.w, t.h, t.l, t.m, 1);
  D.use = (pick) => {
    for (const t of all) t.on = !!(t.bc && pick(t));
    D.gen++;
  };
  D.ready = () => (pipeP ||= nat.createComputePipelineAsync(desc()).then((p) => (pipe = p)));
  D.finish = () => {
    if (D.done) return;
    D.done = true;
    live++;
    if (X) {
      X.D = D;
      return;
    }
    const t0 = performance.now();
    try {
      const L = all.filter((t) => !t.dead && !t.bundled);
      if (!L.length || failed) return;
      pipe ||= nat.createComputePipeline(desc());
      nat.pushErrorScope('validation');
      for (const t of L) {
        if (t.mix) {
          const { codes, arr } = t.mix;
          let ok = false;
          try {
            ok = !E2.bad && (planes(codes, arr).plain || MX.safe(t));
          } catch {}
          if (ok) {
            const B = D.build(t, codes, arr);
            if (planes(codes, arr).plain) t.bc = B.tex[0];
            else t.mx = B;
            N.destroy.call(t.tex);
            t.on = 1;
            S.n++;
            const s = (t.b - codes.reduce((a, c) => a + layerBytes(t.w, t.h, t.m, c), 0)) / 1e6;
            S.savedMB += s;
            S.mix = (S.mix || 0) + 1;
            S.mixMB = (S.mixMB || 0) + s - (t.e && t.e <= lv ? D.saves(t) / 1e6 : 0);
            continue;
          }
          S.mixOff = (S.mixOff || 0) + 1;
          if (!(t.e && t.e <= lv)) continue;
        }
        D.encode([t]);
        N.destroy.call(t.tex);
        t.on = 1;
        S.n++;
        S.savedMB += D.saves(t) / 1e6;
      }
      MX?.done();
      if (S.mixMB) S.mixMB = Math.round(S.mixMB);
      D.free();
      D.gen++;
      nat.popErrorScope().then((e) => {
        if (e) S.err = e.message.slice(0, 200);
      });
      S.savedMB = Math.round(S.savedMB);
    } catch (e) {
      S.why = String(e);
    }
    S.ms = Math.round(performance.now() - t0);
    Q.onSubmittedWorkDone().then(() => {
      S.gpuMs = Math.round(performance.now() - t0);
    });
  };
  FIN.set(dev, D);
}
const FIN = new WeakMap();
//
export function briskBcEnd(dev, h) {
  const D = FIN.get(dev);
  if (!D || !h) return h;
  const d0 = h.done;
  h.done = function (...a) {
    const r = d0.apply(this, a);
    D.finish();
    return r;
  };
  return h;
}
