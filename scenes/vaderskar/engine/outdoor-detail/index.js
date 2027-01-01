import { CFG, createPages, createRegions, pageOf } from './pages.js';
import { genWGSL, DERIVE_WGSL, PREP_WGSL, APPLY_WGSL, SCRATCH } from './shaders.js';
import { GROUND_WGSL } from './ground.js';
import { GUIDED_WGSL } from './guided.js';
import { watchGroups, findCharts, chartWGSL, chartData, slotsFor, chartWorld, chartCover, chartAt } from './charts.js';
import { filmViews, viewOf, screenRect } from './view.js';
import { STRENGTH, COST } from './settings.js';

const PARAM = 'outdoor.detail';

export function installOutdoorDetail(E) {
  try {
    watchGroups(E);
    const P = E.host?.params;
    if (P?.add && !(PARAM in P.defs))
      P.add(
        PARAM,
        { value: STRENGTH, min: 0, max: 2, step: 0.05, label: 'Outdoor ground detail' },
        { ...(E.look?.params || {}), ...(E.host.options?.params || {}) },
      );
  } catch {}
  let pipes = null;
  const begin = () => {
    if (!pipes) {
      pipes = buildPipes(E.device);
      pipes.catch(() => {});
    }
    return pipes;
  };
  const go = async () => {
    try {
      await start(E, begin());
    } catch (e) {
      E.outdoorDetail = { error: String(e?.message || e) };
      console.warn('outdoor detail off: ' + (e?.message || e));
    }
  };
  go.label = 'outdoor.detail';
  if (E.loaded) return go();
  (E.lateInit ||= []).push(go);
  if (E.device)
    setTimeout(() => {
      try {
        begin();
      } catch {}
    }, 4000);
}

const lerp = (a, b, t) => a + (b - a) * t;

export function setQuality(K, q) {
  q = +q;
  if (!Number.isFinite(q)) return;
  q = Math.max(-1, Math.min(1, q));
  K.q = q;
  if (q >= 0.5) {
    const t = (q - 0.5) * 2;
    K.bias = lerp(0, -0.5, t);
    K.cap = lerp(4, 8, t);
    K.blend = lerp(0.3, 0, t);
    K.taps = 1;
    K.fade[1] = 0.065;
  } else if (q >= 0) {
    const t = q * 2;
    K.bias = lerp(0.5, 0, t);
    K.cap = lerp(2, 4, t);
    K.blend = lerp(0.6, 0.3, t);
    K.taps = t < 0.5 ? 0 : 1;
    K.fade[1] = 0.065;
  } else {
    const t = -q;
    K.bias = lerp(0.5, 1.5, t);
    K.cap = lerp(2, 0.5, t);
    K.blend = lerp(0.6, 0.95, t);
    K.taps = 0;
    K.fade[1] = 0.065 * (0.005 / 0.065) ** t;
  }
  K.fade[0] = K.fade[1] * 0.54;
  K.pick = K.bias < 0 ? -0.5 : q < -0.5 ? 1 : 0;
}

async function compile(dev, label, code) {
  const m = dev.createShaderModule({ label, code });
  const info = await m.getCompilationInfo();
  const errs = info.messages.filter((x) => x.type === 'error');
  if (errs.length)
    throw new Error(
      label +
        ': ' +
        errs
          .slice(0, 5)
          .map((x) => `${x.lineNum}:${x.linePos} ${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
          .join('\n'),
    );
  return m;
}

async function buildPipes(dev) {
  const CS = GPUShaderStage.COMPUTE,
    FS = GPUShaderStage.FRAGMENT;
  const layout = (vis, list) =>
    dev.createBindGroupLayout({
      entries: list
        .map((k, binding) => {
          if (!k) return null;
          const e = { binding, visibility: vis };
          if (k === 'u') e.buffer = { type: 'uniform' };
          else if (k === 'ro') e.buffer = { type: 'read-only-storage' };
          else if (k === 'rw') e.buffer = { type: 'storage' };
          else if (k === 's') e.sampler = { type: 'filtering' };
          else if (k === 't') e.texture = { sampleType: 'float' };
          else if (k === 'it') e.texture = { sampleType: 'uint' };
          else if (k === 'ut') e.texture = { sampleType: 'unfilterable-float' };
          else if (k === 'ta') e.texture = { sampleType: 'float', viewDimension: '2d-array' };
          else if (k === 'd') e.texture = { sampleType: 'depth' };
          else if (k[0] === 'A')
            e.storageTexture = { access: 'write-only', format: k.slice(2), viewDimension: '2d-array' };
          else e.storageTexture = { access: 'write-only', format: k };
          return e;
        })
        .filter(Boolean),
    });
  const group = (l, list) =>
    dev.createBindGroup({
      layout: l,
      entries: list
        .map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }))
        .filter((e) => e.resource),
    });
  const comp = async (label, code, entry, l) =>
    dev.createComputePipelineAsync({
      label,
      layout: dev.createPipelineLayout({ bindGroupLayouts: [l] }),
      compute: { module: await compile(dev, label, code), entryPoint: entry },
    });
  const S = slotsFor(dev.limits.maxSampledTexturesPerShaderStage || 16);
  const lGen = layout(CS, [
    'u',
    'ro',
    'rw',
    'ro',
    't',
    'ut',
    's',
    'it',
    't',
    's',
    's',
    ...Array(S.charts * 3).fill('t'),
    ...Array.from({ length: S.relief }, () => ['t', 't', 'ta', 'ta']).flat(),
  ]);
  const lDer = layout(CS, ['u', 'ro', 'ro', 'A:rgba8unorm']);
  const lPrep = layout(CS, ['u', 'd', 'rgba16float']);
  const lApp = layout(FS, ['u', 'd', 't', 't', 'ta', 's', 'ro']);
  const blend = { color: { srcFactor: 'dst', dstFactor: 'zero' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const [pGen, pDer, pPrep, pApp] = await Promise.all([
    comp('outdoor.gen', genWGSL(GROUND_WGSL + GUIDED_WGSL, chartWGSL(S, 11)), 'gen', lGen),
    comp('outdoor.derive', DERIVE_WGSL, 'derive', lDer),
    comp('outdoor.prep', PREP_WGSL, 'prep', lPrep),
    compile(dev, 'outdoor.apply', APPLY_WGSL).then((m) =>
      dev.createRenderPipelineAsync({
        label: 'outdoor.apply',
        layout: dev.createPipelineLayout({ bindGroupLayouts: [lApp] }),
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend, writeMask: 7 }] },
      }),
    ),
  ]);
  return { S, group, lGen, lDer, lPrep, lApp, pGen, pDer, pPrep, pApp };
}

async function start(E, pipes) {
  const dev = E.device,
    T = E.terrain,
    t0 = performance.now();
  if (!T?.published || !T.coverView || !T.heightView) throw new Error('no terrain');
  if (E.parts?.find((p) => p.slot === 'terrain')?.standin) throw new Error('stand-in terrain');
  const owned = [];
  const own = (r) => (owned.push(r), r);
  const free = () => {
    for (const r of owned.splice(0))
      try {
        r.destroy();
      } catch {}
  };
  try {
    const S0 = slotsFor(dev.limits.maxSampledTexturesPerShaderStage || 16);
    const found = await findCharts(E, S0),
      charts = found.list;
    if (!charts.length) throw new Error('no ground charts');
    const views = filmViews(E, (x, z) => found.heightAt?.(x, z) ?? T.height(x, z));
    for (const c of charts) c.seen = [];
    for (const v of views) {
      const c = chartAt(found, v.x, v.z);
      if (c && v.y > 0.05) c.seen.push(v);
    }
    for (const kind of ['patch', 'form']) {
      let dx = 0,
        dz = 0;
      for (const c of charts)
        if (c.kind === kind)
          for (const v of c.seen) {
            dx += v.dir[0];
            dz += v.dir[1];
          }
      const ang = dx || dz ? -Math.atan2(dz, dx) - 0.45 : 0.6;
      for (const c of charts) if (c.kind === kind) c.ang = ang;
    }
    for (const c of charts) c.seen.sort((p, q) => p.foot - q.foot);
    const { group, lGen, lDer, lPrep, lApp, pGen, pDer, pPrep, pApp } = await pipes;
    dev.pushErrorScope('validation');
    const U_ = GPUBufferUsage,
      X = GPUTextureUsage;
    const side = CFG.side * CFG.slot,
      cap = CFG.side * CFG.side * CFG.layers;
    const atlas = own(
      dev.createTexture({
        label: 'outdoor.atlas',
        size: [side, side, CFG.layers],
        format: 'rgba8unorm',
        usage: X.TEXTURE_BINDING | X.STORAGE_BINDING | X.COPY_SRC,
      }),
    );
    const atlasV = atlas.createView({ dimension: '2d-array' });
    const small = (label, format, w, h, data) => {
      const t = own(dev.createTexture({ label, size: [w, h], format, usage: X.TEXTURE_BINDING | X.COPY_DST }));
      dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: data.byteLength / h }, [w, h]);
      return t.createView();
    };
    const st = found.site || {
      o: [0, 0],
      r: [1, 0],
      f: [0, 1],
      x0: 0,
      f0: 0,
      W: 1,
      D: 1,
      nx: 1,
      ny: 1,
      id: new Uint8Array(1),
      cov: new Uint8Array(1),
      hol: new Uint8Array(1),
    };
    const fm = found.form || { n: 1, cov: new Uint8Array(1), hol: new Uint8Array(1), shel: new Uint8Array(1) };
    const pair = (a, b) => {
      const o = new Uint8Array(a.length * 2);
      for (let i = 0; i < a.length; i++) {
        o[i * 2] = a[i];
        o[i * 2 + 1] = b[i];
      }
      return o;
    };
    const quad = (a, b, c) => {
      const o = new Uint8Array(a.length * 4);
      for (let i = 0; i < a.length; i++) {
        o[i * 4] = a[i];
        o[i * 4 + 1] = b[i];
        o[i * 4 + 2] = c[i];
      }
      return o;
    };
    const site = small('outdoor.site', 'rg8unorm', st.nx, st.ny, pair(st.cov, st.hol)),
      ownV = small('outdoor.owner', 'r8uint', st.nx, st.ny, st.id),
      formV = small('outdoor.form', 'rgba8unorm', fm.n, fm.n, quad(fm.cov, fm.hol, fm.shel));
    const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const csmp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const rsmp = dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    const blankT = own(dev.createTexture({ size: [1, 1, 2], format: 'rgba8unorm', usage: X.TEXTURE_BINDING }));
    const CD = chartData(charts, S0, {
      d2: blankT.createView({ dimension: '2d' }),
      arr: blankT.createView({ dimension: '2d-array' }),
    });
    const chb = own(dev.createBuffer({ size: CD.D.byteLength, usage: U_.STORAGE | U_.COPY_DST }));
    dev.queue.writeBuffer(chb, 0, CD.D);
    const chartV = [rsmp, ...CD.views];
    const regions = createRegions();
    for (const r of found.regions) regions.add(r);
    const pages = createPages({ regions, capacity: cap });
    const GU = new Float32Array(28 + CFG.levels * 4 + 48);
    const gu = own(dev.createBuffer({ size: GU.byteLength, usage: U_.UNIFORM | U_.COPY_DST }));
    const ORG = 44,
      VU = new ArrayBuffer(ORG * 4 + CFG.levels * 8),
      vf = new Float32Array(VU),
      vi = new Int32Array(VU);
    const vu = own(dev.createBuffer({ size: VU.byteLength, usage: U_.UNIFORM | U_.COPY_DST }));
    const tb = own(dev.createBuffer({ size: pages.table.byteLength, usage: U_.STORAGE | U_.COPY_DST }));
    const sb = own(dev.createBuffer({ size: SCRATCH * SCRATCH * 32 * CFG.batch, usage: U_.STORAGE | U_.COPY_SRC }));
    const K = {
      on: true,
      strength: +(E.host?.params?.values?.[PARAM] ?? STRENGTH),
      relief: 1,
      tint: 1,
      debug: 0,
      bump: 1.3,
      bias: 0,
      cap: 4,
      fade: [0.035, 0.065],
      ease: 0.65,
      sunK: 5,
      q: 0.5,
      hold: false,
      blend: 0.3,
      taps: 1,
      pick: 0,
    };
    setQuality(K, 0.5);
    const cal = new Float32Array(48);
    const gains = new Float32Array(CFG.levels * 4);
    for (let l = 0; l < CFG.levels; l++) {
      gains[l * 4] = 1;
      gains[l * 4 + 1] = 1;
    }
    const writeGU = () => {
      const b = T.bounds;
      GU.set([
        b.minX,
        b.minZ,
        1 / T.sizeX,
        1 / T.sizeZ,
        st.o[0],
        st.o[1],
        st.r[0],
        st.r[1],
        st.f[0],
        st.f[1],
        st.x0,
        st.f0,
        1 / st.W,
        1 / st.D,
        found.site ? 1 : 0,
        0,
      ]);
      GU.set([E.sun[0], E.sun[1], E.sun[2], 1, K.bump, 0, K.ease, K.sunK, 0, 0, 0, 0], 16);
      GU.set(gains, 28);
      GU.set(cal, 28 + CFG.levels * 4);
      dev.queue.writeBuffer(gu, 0, GU);
    };
    writeGU();
    const batches = [];
    const STRIDE = 512;
    const jb2 = own(dev.createBuffer({ size: Math.ceil(cap / CFG.batch) * STRIDE, usage: U_.STORAGE | U_.COPY_DST }));
    const J2 = new Int32Array((Math.ceil(cap / CFG.batch) * STRIDE) / 4);
    const batch = (i) =>
      (batches[i] ||= (() => {
        const r = { buffer: jb2, offset: i * STRIDE, size: CFG.batch * 16 };
        return [
          group(lGen, [gu, r, sb, chb, site, T.heightView, smp, ownV, formV, csmp, ...chartV]),
          group(lDer, [gu, r, sb, atlasV]),
        ];
      })());
    const generate = (enc, jobs) => {
      if (!jobs.length) return;
      const nb = Math.ceil(jobs.length / CFG.batch);
      jobs.forEach((j, i) => {
        const o = (Math.floor(i / CFG.batch) * STRIDE) / 4 + (i % CFG.batch) * 4;
        J2[o] = j.x;
        J2[o + 1] = j.y;
        J2[o + 2] = j.l;
        J2[o + 3] = j.slot;
      });
      dev.queue.writeBuffer(jb2, 0, J2, 0, (nb * STRIDE) / 4);
      const cp = enc.beginComputePass({ label: 'outdoor.gen' });
      for (let i = 0; i < nb; i++) {
        const n = Math.min(CFG.batch, jobs.length - i * CFG.batch),
          [g1, g2] = batch(i);
        cp.setPipeline(pGen);
        cp.setBindGroup(0, g1);
        cp.dispatchWorkgroups(Math.ceil(SCRATCH / 8), Math.ceil(SCRATCH / 8), n);
        cp.setPipeline(pDer);
        cp.setBindGroup(0, g2);
        cp.dispatchWorkgroups(CFG.slot / 8, CFG.slot / 8, n);
      }
      cp.end();
    };
    let S = null;
    const DIV = 4;
    const resize = (R) => {
      S?.free();
      S = null;
      const w = Math.ceil(R.w / DIV),
        h = Math.ceil(R.h / DIV);
      const t = dev.createTexture({
          label: 'outdoor.geo',
          size: [w, h],
          format: 'rgba16float',
          usage: X.TEXTURE_BINDING | X.STORAGE_BINDING,
        }),
        gv = t.createView();
      S = {
        R,
        w,
        h,
        free: () => t.destroy(),
        prep: group(lPrep, [vu, R.depth.view, gv]),
        app: group(lApp, [vu, R.depth.view, R.aux.view, gv, atlasV, smp, tb]),
        pass: { label: 'outdoor.apply', colorAttachments: [{ view: R.color.view, loadOp: 'load', storeOp: 'store' }] },
      };
    };
    const err = await dev.popErrorScope();
    if (err) throw new Error(err.message);
    const calibrate = async () => {
      const per = SCRATCH * SCRATCH * 32,
        n = CFG.batch,
        rows = Math.ceil(n / CFG.side) * CFG.slot,
        bytes = rows * side * 4;
      const rd = dev.createBuffer({ size: per * n + bytes, usage: U_.MAP_READ | U_.COPY_DST });
      cal.fill(0);
      writeGU();
      const dec = (v) => 2 ** ((v / 255) * 4 - 2.5);
      for (let ci = 0; ci < charts.length * 2; ci++) {
        const c = charts[ci >> 1],
          close = ci & 1,
          pts = c.seen || [];
        const l0 =
          pts.length > 20
            ? Math.min(5, Math.max(2, Math.round(Math.log2(pts[pts.length >> 1].foot / CFG.texel))))
            : c.kind === 'form'
              ? 4
              : Math.min(5, Math.max(3, Math.round(Math.log2(c.texel / CFG.texel)) - 1));
        if (close && (l0 > 4 || pts.length <= 20)) {
          const o = (c.id - 1) * 8;
          cal.copyWithin(o + 4, o, o + 4);
          continue;
        }
        const l = close ? 1 : l0,
          size = pageOf(l),
          jobs = [],
          used = new Map(),
          most = n * (pts.length > 20 && !close ? 8 : 1);
        const add = (x, z) => {
          const i = Math.floor(x / size),
            j = Math.floor(z / size),
            k = i + ',' + j;
          let o = used.get(k);
          if (!o) {
            if (jobs.length >= most) return;
            o = { x: i, y: j, l, slot: jobs.length, at: [] };
            used.set(k, o);
            jobs.push(o);
          }
          o.at.push([x / size - i, z / size - j]);
        };
        for (let i = 0; i < pts.length; i++) {
          const q = pts[Math.floor(((i * 0.618034 + 0.3) % 1) * pts.length)];
          add(q.x, q.z);
        }
        const seenN = jobs.length;
        for (let i = 0; i < 600 && jobs.length < n; i++) {
          const u = (0.5 + i * 0.618034) % 1,
            v = ((0.5 + i * 0.754878) % 1) * (c.kind === 'form' ? 0.5 : 1);
          if (chartCover(c, u, v) < 250) continue;
          const [x, z] = chartWorld(c, u, v);
          if (c.kind === 'form' && T.height(x, z) < 0.8) continue;
          if (chartAt(found, x, z) !== c) continue;
          add(x, z);
        }
        if (!jobs.length) continue;
        const acc = [[], []];
        for (let b0 = 0; b0 < jobs.length; b0 += n) {
          const part = jobs.slice(b0, b0 + n).map((j, i) => ({ ...j, slot: i }));
          const e = dev.createCommandEncoder();
          generate(e, part);
          e.copyBufferToBuffer(sb, 0, rd, 0, per * part.length);
          e.copyTextureToBuffer({ texture: atlas }, { buffer: rd, offset: per * n, bytesPerRow: side * 4 }, [
            side,
            rows,
            1,
          ]);
          dev.queue.submit([e.finish()]);
          await rd.mapAsync(GPUMapMode.READ);
          const a = new Float32Array(rd.getMappedRange(0, per * part.length)),
            px = new Uint8Array(rd.getMappedRange(per * n, bytes));
          const take = (j, x, y) => {
            const i = ((j * SCRATCH + y + 8) * SCRATCH + x + 8) * 8;
            if (a[i + 3] < 0.99) return;
            const o = ((Math.floor(j / CFG.side) * CFG.slot + y) * side + (j % CFG.side) * CFG.slot + x) * 4;
            const w = 0.25 * 2 ** Math.max(-2.5, Math.min(2, a[i + 6] + 2.6));
            acc[a[i + 7] > 0.5 ? 0 : 1].push(w, dec(px[o]) * (0.3 + 0.7 * dec(px[o + 1])));
          };
          part.forEach((J, j) => {
            if (!close && seenN >= n && pts.length > 100) {
              for (const [u, v] of J.at)
                for (let k = 0; k < 9; k++)
                  take(
                    j,
                    Math.min(CFG.slot - 1, Math.max(0, Math.round(u * CFG.inner) + CFG.border + ((k % 3) - 1) * 4)),
                    Math.min(
                      CFG.slot - 1,
                      Math.max(0, Math.round(v * CFG.inner) + CFG.border + (((k / 3) | 0) - 1) * 4),
                    ),
                  );
            } else
              for (let y = 6; y < CFG.slot - 4; y += 5)
                for (let x = 6 + (y % 3); x < CFG.slot - 4; x += 5) take(j, x, y);
          });
          rd.unmap();
        }
        const g = acc.map((q) => {
          if (q.length < 400) return 0;
          let s = 0,
            n = 0;
          for (let i = 0; i < q.length; i += 2) {
            const w = Math.sqrt(q[i]);
            s += w * Math.log2(q[i + 1]);
            n += w;
          }
          return Math.max(-0.6, Math.min(0.6, (-s / n) * (c.kind === 'form' && !close ? 1.8 : 1)));
        });
        cal.set([g[0], 0, g[1], 0], ((c.id - 1) * 2 + close) * 4);
      }
      rd.destroy();
      writeGU();
    };
    await calibrate();
    for (const c of charts) {
      c.C = null;
      c.seen = { length: c.seen?.length || 0 };
    }
    for (const g of [st, fm]) for (const k in g) if (ArrayBuffer.isView(g[k])) g[k] = null;
    found.heightAt = found.regions = null;
    let latched = -1,
      pickNow = 0,
      credit = 0,
      dead = false,
      sent = -1,
      held = new Map(),
      heldKey = '',
      last = null,
      lastKey = '';
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const forget = () => {
      pages.clear();
      held = new Map();
      last = null;
      lastKey = '';
    };
    const mod = {
      name: 'host.outdoorDetail',
      resize(R) {
        if (dead) return;
        try {
          resize(R);
        } catch (e) {
          dead = true;
          api.error = String(e);
        }
      },
      afterOpaque(f, F) {
        if (dead || !S || !K.on || !(K.strength > 0)) return;
        try {
          run(f, F);
        } catch (e) {
          dead = true;
          api.error = String(e?.message || e);
          console.warn('outdoor detail off: ' + api.error);
        }
      },
      onParam(k, v) {
        if (k === PARAM && Number.isFinite(+v)) K.strength = +v;
      },
      setSun() {
        writeGU();
        forget();
      },
      terrainChanged() {
        batches.length = 0;
        writeGU();
        forget();
        if (S) resize(S.R);
      },
      dispose() {
        dead = true;
        S?.free();
        S = null;
        free();
        const L = globalThis.__vkQuality?.list,
          i = L ? L.indexOf(entry) : -1;
        if (i >= 0) L.splice(i, 1);
      },
    };
    function shotDemand(shot, aspect, outH, pick = K.pick) {
      const hk = `${aspect.toFixed(3)},${outH}`;
      if (hk !== heldKey) {
        held = new Map();
        heldKey = hk;
      }
      const id = shot.index * 100 + Math.round(pick * 4);
      let d = held.get(id);
      if (!d) {
        const views = [];
        if (!/^interior/.test(shot.name || ''))
          for (let i = 0; i <= 4; i++) {
            const c = E.host.camera(shot.t0 + (shot.t1 - shot.t0) * Math.min(0.999, i / 4));
            if (c?.fwd) views.push(viewOf(c, Math.tan(((c.fovY || 40) * Math.PI) / 360), aspect, outH, pick));
          }
        d = views.length ? pages.demand(views) : { list: [] };
        held.set(id, d);
      }
      return d;
    }
    function freeDemand(cam, aspect, outH) {
      const kk = `${cam.position[0].toFixed(3)},${cam.position[1].toFixed(3)},${cam.position[2].toFixed(3)},${cam.fwd[0].toFixed(4)},${cam.fwd[1].toFixed(4)},${cam.fwd[2].toFixed(4)},${cam.tanY},${aspect},${outH},${K.pick}`;
      if (kk !== lastKey) {
        lastKey = kk;
        last = pages.demand([viewOf(cam, cam.tanY, aspect, outH, K.pick)]);
      }
      return last;
    }
    function run(f, F) {
      api.drawn = false;
      if (f.debugView || E.interior?.active) return;
      const cam = F.cam,
        R = S.R,
        outH = R.outH || R.h,
        aspect = cam.tanX / cam.tanY;
      const shot = !F.override && F.shot && E.host.camera ? F.shot : null;
      if (shot && (shot.index !== latched || F.reset || F.cut || f.capture || E.host.capture)) {
        latched = shot.index;
        pickNow = Math.max(0, K.pick);
      }
      const sel = shot ? shotDemand(shot, aspect, outH, pickNow) : freeDemand(cam, aspect, outH);
      if (!sel.list.length) return;
      const capture = !!(f.capture || E.host.capture);
      const exact = capture || (!K.hold && !!(F.reset || F.cut || f.settling));
      credit = K.hold && !capture ? 0 : Math.min(credit + K.cap, Math.max(1, K.cap));
      const room = Math.floor(credit);
      const jobs = pages.update(sel, { exact, cap: room, dt: f.adaptDt || 1 / 60 });
      if (!exact) credit -= jobs.length;
      generate(f.encoder, jobs);
      if (sent !== pages.stats.version) {
        dev.queue.writeBuffer(tb, 0, pages.table);
        sent = pages.stats.version;
      }
      const rect = screenRect(
        cam,
        sel.boxes,
        pageOf,
        R.w,
        R.h,
        K.q < 0 ? (K.fade[1] * outH) / (2 * cam.tanY) : Infinity,
      );
      if (!rect) return;
      const jit = F.main.jitter || [0, 0];
      const sc = E.light.sunColor,
        ac = E.light.skyColor,
        ls = lum(sc) || 1,
        la = lum(ac) || 1;
      const soft = (c, l) => 1 + (c / l - 1) * 0.5;
      vf.set([
        (2 * cam.tanX) / R.w,
        (-2 * cam.tanY) / R.h,
        (-1 - jit[0]) * cam.tanX,
        (1 - jit[1]) * cam.tanY,
        cam.right[0],
        cam.right[1],
        cam.right[2],
        pages.lowest,
        cam.up[0],
        cam.up[1],
        cam.up[2],
        (2 * cam.tanY) / outH,
        cam.fwd[0],
        cam.fwd[1],
        cam.fwd[2],
        F.near || 0.1,
        cam.position[0],
        cam.position[1],
        cam.position[2],
        K.bias + Math.max(0, pages.bias - (shot ? pickNow : K.pick)),
        R.w,
        R.h,
        1 / R.w,
        1 / R.h,
        K.strength,
        K.relief,
        K.tint,
        K.debug,
        K.fade[0],
        K.fade[1],
        DIV,
        K.blend,
        K.taps,
        0,
        0,
        0,
        soft(sc[0], ls),
        soft(sc[1], ls),
        soft(sc[2], ls),
        ls,
        soft(ac[0], la),
        soft(ac[1], la),
        soft(ac[2], la),
        la,
      ]);
      vi.set(pages.origin, ORG);
      dev.queue.writeBuffer(vu, 0, VU);
      const cp = f.encoder.beginComputePass({ label: 'outdoor.prep' });
      cp.setPipeline(pPrep);
      cp.setBindGroup(0, S.prep);
      cp.dispatchWorkgroups(Math.ceil(S.w / 8), Math.ceil(S.h / 8));
      cp.end();
      const rp = f.encoder.beginRenderPass(S.pass);
      rp.setPipeline(pApp);
      rp.setBindGroup(0, S.app);
      rp.setScissorRect(rect[0], rect[1], rect[2], rect[3]);
      rp.draw(3);
      rp.end();
      api.drawn = true;
      api.rect = rect;
    }
    const api = {
      K,
      mod,
      drawn: false,
      rect: null,
      error: null,
      loadMs: 0,
      charts: charts.map((c) => ({ label: c.label, texel: c.texel, seen: c.seen.length, ...c.st, relief: !!c.relief })),
      stats: () => ({
        ...pages.stats,
        levels: pages.stats.levels.slice(),
        drawn: api.drawn,
        strength: K.strength,
        q: K.q,
        hold: K.hold,
        levelBias: K.bias,
        pagesPerFrame: K.cap,
        reach: K.fade[1],
        error: api.error,
        mb: +((side * side * 4 * CFG.layers + sb.size + tb.size + 4e6) / 1e6).toFixed(1),
      }),
      setStrength(v) {
        v = +v;
        if (!Number.isFinite(v)) return K.strength;
        K.strength = Math.max(0, Math.min(2, v));
        E.host?.params?.set?.(PARAM, K.strength);
        return K.strength;
      },
      setMask(on) {
        K.debug = on ? 2 : 0;
      },
      apply(q) {
        setQuality(K, q);
      },
      hold(on) {
        K.hold = !!on;
      },
      clear() {
        forget();
      },
      sampleHeight(x0, z0, size, n = 128) {
        const job = reading.then(() => readHeight(x0, z0, size, n));
        reading = job.catch(() => {});
        return job;
      },
      generate,
      pages,
    };
    let reading = Promise.resolve();
    async function readHeight(x0, z0, size, n) {
      if (dead) throw new Error('outdoor detail is off');
      n = Math.max(1, Math.min(2048, Math.floor(n)));
      const texel = size / n,
        per = SCRATCH * SCRATCH * 32,
        tiles = Math.ceil(n / SCRATCH),
        all = tiles * tiles;
      const height = new Float32Array(n * n),
        cover = new Float32Array(n * n),
        tone = new Float32Array(n * n);
      const jb = dev.createBuffer({ size: CFG.batch * 16, usage: U_.STORAGE | U_.COPY_DST });
      const rd = dev.createBuffer({ size: per * CFG.batch, usage: U_.MAP_READ | U_.COPY_DST });
      const g = group(lGen, [gu, { buffer: jb }, sb, chb, site, T.heightView, smp, ownV, formV, csmp, ...chartV]);
      const J = new ArrayBuffer(CFG.batch * 16),
        jf = new Float32Array(J),
        ji = new Int32Array(J);
      for (let b = 0; b < all; b += CFG.batch) {
        const m = Math.min(CFG.batch, all - b);
        for (let i = 0; i < m; i++) {
          const t = b + i;
          jf.set([x0 + (t % tiles) * SCRATCH * texel, z0 + Math.floor(t / tiles) * SCRATCH * texel, texel], i * 4);
          ji[i * 4 + 3] = -1;
        }
        dev.queue.writeBuffer(jb, 0, J);
        const e = dev.createCommandEncoder(),
          cp = e.beginComputePass();
        cp.setPipeline(pGen);
        cp.setBindGroup(0, g);
        cp.dispatchWorkgroups(Math.ceil(SCRATCH / 8), Math.ceil(SCRATCH / 8), m);
        cp.end();
        e.copyBufferToBuffer(sb, 0, rd, 0, per * m);
        dev.queue.submit([e.finish()]);
        await rd.mapAsync(GPUMapMode.READ, 0, per * m);
        const a = new Float32Array(rd.getMappedRange(0, per * m));
        for (let i = 0; i < m; i++) {
          const t = b + i,
            ox = (t % tiles) * SCRATCH,
            oy = Math.floor(t / tiles) * SCRATCH;
          for (let y = 0; y < SCRATCH && oy + y < n; y++)
            for (let x = 0; x < SCRATCH && ox + x < n; x++) {
              const s = ((i * SCRATCH + y) * SCRATCH + x) * 8,
                o = (oy + y) * n + ox + x;
              tone[o] = a[s];
              height[o] = a[s + 1];
              cover[o] = a[s + 3];
            }
        }
        rd.unmap();
      }
      jb.destroy();
      rd.destroy();
      return { n, texel, height, cover, tone };
    }
    const mean = COST.shore.map(([q, v], i) => [q, +((v + COST.chapel[i][1]) / 2).toFixed(3)]);
    const entry = {
      name: 'ground-textures',
      kind: 'texture',
      weight: 1,
      min: -1,
      max: 1,
      cost: mean,
      costAt: { shore: COST.shore, chapel: COST.chapel },
      shots: ['shore', 'chapel'],
      apply: api.apply,
      hold: api.hold,
      tris: () => 0,
      pages: () => pages.stats.want,
    };
    try {
      const R = E.T,
        w = R?.outW || E.host.width,
        h = R?.outH || E.host.height;
      if (w && h && E.layout?.shotAt && E.host.camera) {
        const e = dev.createCommandEncoder();
        let used = 0;
        const all = [];
        for (const shot of E.layout.shots || []) {
          const d = shotDemand(shot, w / h, h, 0);
          if (!d.list.length || used + d.list.length > cap * 0.9) continue;
          used += d.list.length;
          all.push(...pages.update(d, { exact: true, cap: 0, dt: 0 }));
        }
        generate(e, all);
        dev.queue.submit([e.finish()]);
      }
    } catch {}
    const ci = E.modules.findIndex((m) => m.name === 'host.contact');
    if (E.T) resize(E.T);
    if (ci >= 0) E.modules.splice(ci, 0, mod);
    else E.modules.push(mod);
    (globalThis.__vkQuality ||= { list: [] }).list.push(entry);
    api.loadMs = Math.round(performance.now() - t0);
    E.outdoorDetail = api;
  } catch (e) {
    free();
    throw e;
  }
}
