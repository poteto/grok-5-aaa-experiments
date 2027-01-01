import { morphWGSL, MB } from '../clod/morph.js';
import { ftDense } from '../finetex/shade.js';
import { ftGrow, ftTiers, ftTier, ftDraw } from '../finetex/index.js';
import { frustumPlanes } from '../lib/instancer.js';
import { LAYOUT } from '../corals/mesh.js';
import { SHADOW } from '../corals/shader.js';
import { TUNE, tissueWGSL } from '../material/coral/tissue.js';
import { TUNE_OVER } from '../grown/look.js';
import { packBody } from '../grown/common-look.js';
import { canopyTune } from '../lib/habitat-canopy.js';
import { denseWGSL, GATHER_WGSL, LEVEL_WGSL, KNOBS, KNOB_KEYS, blendWGSL, BLEND_DEPTH_WGSL } from './shade.js';
import * as KS from './adapt.js';
import { prefetcher } from './prefetch.js';
import { cullDense } from '../../geolod/cull/index.js';
import { RANKS } from './dissolve.js';
import { correct } from './correct.js';
import { layRoom } from './room.js';
import * as KP0 from '../clod/pages.js';
const KP = KP0;

export const VIEWS = { lit: 0, clay: 1, levels: 2, cavity: 3, sun: 4, mask: 5 };
const BUFFERS = [
  { arrayStride: 32, attributes: [...LAYOUT.attributes, { shaderLocation: 6, offset: 28, format: 'unorm8x4' }] },
  {
    arrayStride: 16,
    attributes: [
      { shaderLocation: 7, offset: 0, format: 'unorm8x4' },
      { shaderLocation: 8, offset: 4, format: 'snorm8x4' },
      { shaderLocation: 9, offset: 4, format: 'unorm8x4' },
      { shaderLocation: 10, offset: 8, format: 'snorm8x4' },
      { shaderLocation: 11, offset: 12, format: 'uint16x2' },
    ],
  },
];

export async function makePipes(engine, d, P, o, canopy) {
  const c = o.clod || {};
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ...(c.morph !== false
        ? [2, 3].map((binding) => ({
            binding,
            visibility: GPUShaderStage.VERTEX,
            buffer: { type: 'read-only-storage' },
          }))
        : []),
    ],
  });
  let src = ftDense(
    denseWGSL(tissueWGSL({ ...canopyTune(TUNE), ...TUNE_OVER }, c.morph === false, true)),
    c.morph !== false,
    c.morph === false,
  );
  let fsrc =
    c.morph !== false ? ftDense(denseWGSL(tissueWGSL({ ...canopyTune(TUNE), ...TUNE_OVER }, true, true)), true) : null;
  if (fsrc === src) fsrc = null;
  let ftShade = null;
  if (c.shade === 'lean' || c.shade === 'ease') {
    const vs = await import('../../../engine/xtr-vertexshade.js').catch(() => null);
    if (vs?.leanShadowWGSL) {
      const [a, b] = (c.ease || [6, 10]).map((v) => (+v).toFixed(2));
      const ease =
        c.shade === 'lean'
          ? 'return xtrShadow(p, N);'
          : `let t = smoothstep(${a}, ${b}, distance(p, frame.camPos.xyz)); if (t <= 0.0) { return sunShadow(p, N); } if (t >= 1.0) { return xtrShadow(p, N); } return mix(sunShadow(p, N), xtrShadow(p, N), t);`;
      const body = src.replace(/\bsunShadow\(/g, 'lodShadow(');
      src = vs.leanShadowWGSL(6, 0, 2.5, true) + `fn lodShadow(p: vec3f, N: vec3f) -> f32 { ${ease} }\n` + body;
      if (fsrc)
        fsrc =
          vs.leanShadowWGSL(6, 0, 2.5, true) +
          `fn lodShadow(p: vec3f, N: vec3f) -> f32 { ${ease} }\n` +
          fsrc.replace(/\bsunShadow\(/g, 'lodShadow(');
      ftShade = (x) =>
        vs.leanShadowWGSL(6, 0, 2.5, true) +
        `fn lodShadow(p: vec3f, N: vec3f) -> f32 { ${ease} }\n` +
        x.replace(/\bsunShadow\(/g, 'lodShadow(');
    }
  }
  const lean = o.lean === false ? null : await import('../../../engine/xtr-lean.js').catch(() => null);
  const tidy = (s) => {
    if (!lean) return s;
    try {
      return lean.sinkShadow(lean.inlineTables(s), 'fs', /\b(?:sunShadow|xtrShadow|lodShadow)\(/);
    } catch {
      return s;
    }
  };
  let folded = null;
  if (lean && canopy && o.fold !== false)
    try {
      const u = lean.uniformArrays(src).find((u) => u.name === 'tknob');
      const f = u && lean.foldUniform(src, u, packBody(canopy));
      if (f) folded = f;
    } catch {
      folded = null;
    }
  const waits = [];
  let warm = null;
  try {
    warm = (await import('../../../engine/warmup.js')).createWarmer(d);
  } catch {
    warm = null;
  }
  const tried = (desc, ok, what, mod) => {
    const own = Object.prototype.hasOwnProperty.call(d, 'createRenderPipeline'),
      sync = d.createRenderPipeline;
    let raw = null;
    d.createRenderPipeline = (q) => (raw = q);
    try {
      engine.createPipeline(desc);
    } finally {
      if (own) d.createRenderPipeline = sync;
      else delete d.createRenderPipeline;
    }
    if (raw && mod) raw = mod(raw);
    if (raw)
      waits.push(
        d.createRenderPipelineAsync(raw).then(
          (p) => {
            ok(p);
            try {
              warm?.warm(p, raw);
            } catch {}
          },
          (e) => console.warn(`lod: ${what} left out`, String(e?.message || e).slice(0, 400)),
        ),
      );
  };
  const fill = (await import('../../gi/field.js').catch(() => null))?.adaptFill;
  const build = (code) => {
    const near = tidy(code),
      out = {
        near: engine.createPipeline({
          label: 'lod.coral',
          wgsl: c.morph !== false ? morphWGSL(near) : near,
          bindGroupLayouts: [P.bgl, bgl],
          buffers: BUFFERS,
        }),
        blend: null,
      };
    if (c.morph !== false) return out;
    if (engine.sampleCount === 4 && c.band !== 0)
      try {
        const w = blendWGSL(fill ? fill(near) : near);
        if (w)
          tried(
            { label: 'lod.blend', wgsl: w, bindGroupLayouts: [P.bgl, bgl], buffers: BUFFERS },
            (p) => (out.blend = p),
            'blend',
          );
      } catch (e) {
        console.warn('lod: blend left out', e);
      }
    if (engine.sampleCount === 4 && c.band !== 0 && c.prepass !== false) {
      tried(
        {
          label: 'lod.bdepth',
          wgsl: BLEND_DEPTH_WGSL,
          buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
        },
        (p) => (out.bdepth = p),
        'blend depth',
        (r) => ({
          ...r,
          fragment: { ...r.fragment, targets: r.fragment.targets.map((t) => ({ ...t, writeMask: 0 })) },
        }),
      );
      tried(
        {
          label: 'lod.eq',
          wgsl: near,
          bindGroupLayouts: [P.bgl, bgl],
          buffers: BUFFERS,
          depthWrite: false,
          depthCompare: 'equal',
        },
        (p) => (out.eq = p),
        'blend shading',
      );
    }
    return out;
  };
  const pipes = build(folded || src);
  const fine = (fold) => {
    if (!fsrc) return null;
    let f = fsrc;
    if (fold)
      try {
        const u = lean.uniformArrays(fsrc).find((u) => u.name === 'tknob');
        f = (u && lean.foldUniform(fsrc, u, packBody(canopy))) || fsrc;
      } catch {
        f = fsrc;
      }
    return engine.createPipeline({
      label: 'lod.coral.fine',
      wgsl: morphWGSL(tidy(f)),
      bindGroupLayouts: [P.bgl, bgl],
      buffers: BUFFERS,
    });
  };
  pipes.fine = fine(!!folded);
  const tiers = (into, fold) =>
    ftTiers(
      into,
      (k) =>
        k === null
          ? denseWGSL(tissueWGSL({ ...canopyTune(TUNE), ...TUNE_OVER }, null))
          : ftDense(denseWGSL(tissueWGSL({ ...canopyTune(TUNE), ...TUNE_OVER }, false, true)), true, k),
      (label, s0, fold) => {
        const s1 = ftShade ? ftShade(s0) : s0;
        let f = s1;
        if (fold)
          try {
            const u = lean.uniformArrays(s1).find((u) => u.name === 'tknob');
            f = (u && lean.foldUniform(s1, u, packBody(canopy))) || s1;
          } catch {
            f = s1;
          }
        return engine.createPipeline({
          label,
          wgsl: morphWGSL(tidy(f)),
          bindGroupLayouts: [P.bgl, bgl],
          buffers: BUFFERS,
        });
      },
      fold,
    );
  tiers(pipes, !!folded);
  const gather = d.createComputePipeline({
    label: 'lod.gather',
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: GATHER_WGSL }), entryPoint: 'main' },
  });
  const ready = Promise.all(waits).then(() => {
    const w = warm;
    warm = null;
    if (w)
      d.queue.onSubmittedWorkDone().then(
        () => w.dispose(),
        () => {},
      );
  });
  const G = {
    bgl,
    pipes,
    gather,
    ready,
    lv: null,
    folded: !!folded,
    spipe: P.spipe,
    cpipe:
      (c.shadow ?? 'dense') === 'dense' && c.source !== 'stock'
        ? engine.createShadowPipeline({
            label: 'lod.cast',
            wgsl: SHADOW,
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
          })
        : null,
    levels() {
      return (this.lv ||= engine.createPipeline({
        label: 'lod.levels',
        wgsl: LEVEL_WGSL,
        buffers: [
          {
            arrayStride: 32,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
            ],
          },
        ],
      }));
    },
    unfold: () => {
      if (G.folded) {
        G.folded = false;
        G.pipes = build(src);
        G.pipes.fine = fine(false);
        tiers(G.pipes, false);
      }
    },
  };
  return G;
}

export function createDrawer(engine, d, G, mat, o, api, host) {
  const stats = api.stats,
    C = o.clod || {};
  const stock = C.source === 'stock';
  const ub = d.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const cast = (C.shadow ?? 'dense') === 'dense';
  const knobs = {
      ...KNOBS,
      ...(o.calm != null ? { calm: +o.calm || 0 } : {}),
      ...(cast ? { lift: C.lift ?? 0.0 } : {}),
      ...(stock ? { form: 0, calm: 0, lift: 0 } : {}),
      ...o.knobs,
    },
    KU = new Float32Array(24);
  let shown = -1;
  const upload = () => {
    shown = VIEWS[api.view] ?? 0;
    knobs.view = shown === 2 || shown === 5 ? 0 : shown;
    KNOB_KEYS.forEach((n, i) => (KU[i] = knobs[n]));
    d.queue.writeBuffer(ub, 0, KU);
  };
  upload();
  api.knobs = (m) => {
    Object.assign(knobs, m || {});
    upload();
    return { ...knobs };
  };
  let on = api.on !== false;
  Object.defineProperty(api, 'on', {
    configurable: true,
    enumerable: true,
    get: () => on,
    set: (v) => {
      if (!!v !== !!on && caster) engine.invalidateStaticShadows?.();
      on = v;
    },
  });
  const MORPH = C.morph !== false;
  api.morph = MORPH;
  api.lead = C.morphLead ?? 0;
  let MW = null;
  const lead = () => (MORPH && api.morph && api.band > 0 ? 1 + api.lead * api.band : 1);
  api.band = MORPH ? (C.morphBand ?? 0.5) : (C.band ?? 0.2);
  api.blend = C.blend || 'pieces';
  api.soft = C.soft ?? 4;
  api.prepass = C.prepass !== false;
  api.near = false;
  api.hold = null;
  api.hide = false;
  api.stream = !!C.stream;
  const sets = [],
    chunks = [];
  let A = null,
    bg3 = null,
    sbuf = null,
    stream = null,
    sampler = null,
    frameState = null,
    caster = null;
  const BU = GPUBufferUsage;
  const mk = (size, usage, label) =>
    d.createBuffer({ label, size: Math.max(16, Math.ceil(size / 4) * 4), usage: usage | BU.COPY_DST });
  const NONE = 0xffffffff;
  function add(list) {
    gc?.before(list);
    list = list.filter((it) => it.r.H);
    let rootV = 0,
      rootI = 0,
      allV = 0,
      allI = 0,
      most = 0,
      nFine = 0,
      PV = 0,
      PI = 0,
      logical = 0,
      clusters = 0,
      maxC = 0;
    list.forEach((it, id) => {
      const { c, r, ch } = it,
        H = r.H;
      H.u32 = new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
      const s = {
        id,
        gen: r.gen,
        c: { id: c.id, form: c.form, kind: c.kind, cam: c.cam, dist: c.dist, tris: c.tris || 0, c: c.c },
        ch,
        H,
        pages: r.P.pages,
        groupPage: r.P.groupPage,
        cpage: r.P.cpage,
        coff: r.P.coff,
        box: r.box.slice(),
        amax: r.amax,
        cast: r.cast,
        dis: r.dis || null,
        hosts: it.hosts || [],
        add: !!r.add,
        res: null,
      };
      if (c.box)
        for (let k = 0; k < 3; k++) {
          s.box[k] = Math.min(s.box[k], c.box[k]);
          s.box[k + 3] = Math.max(s.box[k + 3], c.box[k + 3]);
        }
      s.vat = new Int32Array(s.pages.length).fill(-1);
      s.iat = new Int32Array(s.pages.length);
      s.lat = new Uint32Array(s.pages.length);
      s.pages.forEach((p, i) => {
        const H16 = new Uint16Array(p.x);
        for (let v = 6; v < p.nv * 8; v += 8) H16[v] = id;
        s.lat[i] = logical;
        logical += p.i.length / 3;
        allV += p.nv;
        allI += p.i.length;
        if (i === 0) {
          rootV += p.nv;
          rootI += p.i.length;
        } else {
          nFine++;
          PV = Math.max(PV, p.nv);
          PI = Math.max(PI, p.i.length);
        }
      });
      let leaf = 0;
      for (let k = 0; k < H.count; k++) if (H.group[k] < 0) leaf += H.u32[k * 16 + 15];
      most += Math.max(leaf, H.sourceTriangles * 3);
      clusters += H.count;
      maxC = Math.max(maxC, H.count);
      sets.push(s);
    });
    api.tune();
    Object.assign(stats, { clusters, pages: nFine + sets.length, resident: nFine + sets.length });
    const U = new Float32Array(Math.max(1, sets.length) * 4);
    let ng = 0;
    for (const s of sets) {
      U[s.id * 4 + 1] = stock ? 0 : 1;
      U[s.id * 4 + 3] = s.amax;
      if (MORPH) {
        s.g0 = ng;
        U[s.id * 4] = ng;
        U[s.id * 4 + 2] = s.H.loose ? 1 : 0;
        ng += s.H.groups;
      }
    }
    sbuf = mk(U.byteLength, BU.STORAGE, 'lod.units');
    d.queue.writeBuffer(sbuf, 0, U);
    if (!MORPH)
      bg3 = d.createBindGroup({
        layout: G.bgl,
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: { buffer: sbuf } },
        ],
      });
    if (!sets.length) return;
    if (cast && !stock && G.cpipe) {
      let n = 0,
        nv = 0;
      for (const s of sets)
        if (s.cast && !s.ch?.mon) {
          n += s.cast.idx.length;
          nv += s.cast.pos.length / 3;
        }
      if (n) {
        const b = d.createBuffer({
            label: 'lod.cast',
            size: Math.max(16, nv * 12),
            usage: BU.VERTEX,
            mappedAtCreation: true,
          }),
          ib = d.createBuffer({ label: 'lod.cast.i', size: n * 4, usage: BU.INDEX, mappedAtCreation: true });
        const pos = new Float32Array(b.getMappedRange()),
          idx = new Uint32Array(ib.getMappedRange()),
          ranges = [];
        let w = 0,
          q = 0;
        for (const s of sets) {
          if (!s.cast || s.ch?.mon) continue;
          const I = s.cast.idx;
          pos.set(s.cast.pos, q * 3);
          for (let e = 0; e < I.length; e++) idx[w + e] = I[e] + q;
          ranges.push({ s, f: w, n: I.length });
          w += I.length;
          q += s.cast.pos.length / 3;
        }
        b.unmap();
        ib.unmap();
        caster = { b, ib, ranges, tris: n / 3, bytes: nv * 12 + n * 4 };
      }
    }
    for (const s of sets) s.cast = null;
    const VB2 = 48 + (MORPH ? MB : 0),
      slotBytes = PV * VB2 + PI * 4;
    let slots = 0;
    if (C.stream && nFine) slots = Math.max(8, Math.min(nFine, Math.floor(((C.poolMB ?? 256) * 1e6) / slotBytes)));
    let RV = null,
      RI = null;
    if (slots) {
      const sv = [],
        si = [];
      for (const s of sets) {
        s.rk = sv.length - 1;
        for (let i = 1; i < s.pages.length; i++) {
          sv.push(s.pages[i].nv);
          si.push(s.pages[i].i.length);
        }
      }
      RV = layRoom(sv, slots);
      RI = layRoom(si, slots);
    }
    const nvA = slots ? rootV + RV.total : allV,
      niA = slots ? rootI + RI.total : allI;
    const mp = (size, usage, label) =>
      d.createBuffer({
        label,
        size: Math.max(16, Math.ceil(size / 4) * 4),
        usage: usage | BU.COPY_DST,
        mappedAtCreation: true,
      });
    A = {
      direct: MORPH && !sets.some((s) => s.dis),
      vb: mp(nvA * 32, BU.VERTEX | BU.STORAGE, 'lod.v'),
      xb: mp(nvA * 16, BU.VERTEX, 'lod.x'),
      ib: mp(niA * 4, BU.STORAGE | BU.INDEX, 'lod.i'),
      logical,
      most,
    };
    if (MORPH) {
      MW = new Float32Array(Math.max(4, ng));
      A.wb = mk(MW.byteLength, BU.STORAGE, 'lod.morphw');
      A.mb = mp(nvA * MB, BU.STORAGE, 'lod.morph');
      for (const s of sets) s.mw = MW.subarray(s.g0, s.g0 + s.H.groups);
    }
    const tmpI = new Uint32Array(Math.max(PI, ...sets.map((s) => s.pages[0].i.length), 16));
    const place = (s, i, v, x) => {
      ftGrow(s, i, MORPH && !stock);
      const p = s.pages[i];
      s.vat[i] = v;
      s.iat[i] = x;
      if (p.nv) {
        d.queue.writeBuffer(A.vb, v * 32, p.v);
        d.queue.writeBuffer(A.xb, v * 16, p.x);
        if (MORPH) d.queue.writeBuffer(A.mb, v * MB, p.m);
      }
      const m = p.i.length;
      for (let e = 0; e < m; e++) tmpI[e] = p.i[e] + v;
      if (m) d.queue.writeBuffer(A.ib, x * 4, tmpI, 0, m);
    };
    {
      const W = (b) => new Uint32Array(b.getMappedRange()),
        GV = W(A.vb),
        GX = W(A.xb),
        GI = W(A.ib),
        GM = MORPH ? W(A.mb) : null;
      let v = 0,
        x = 0;
      for (const s of sets) for (let i = 0; i < (slots ? 1 : s.pages.length); i++) ftGrow(s, i, MORPH && !stock);
      for (const s of sets)
        for (let i = 0; i < (slots ? 1 : s.pages.length); i++) {
          const p = s.pages[i];
          s.vat[i] = v;
          s.iat[i] = x;
          if (p.nv) {
            GV.set(new Uint32Array(p.v, 0, p.nv * 8), v * 8);
            GX.set(new Uint32Array(p.x, 0, p.nv * 4), v * 4);
            if (GM) GM.set(new Uint32Array(p.m, 0, (p.nv * MB) >> 2), (v * MB) >> 2);
          }
          const I = p.i;
          for (let e = 0; e < I.length; e++) GI[x + e] = I[e] + v;
          v += p.nv;
          x += I.length;
        }
      for (const b of [A.vb, A.xb, A.ib, A.mb]) b?.unmap();
    }
    if (MORPH)
      bg3 = d.createBindGroup({
        layout: G.bgl,
        entries: [ub, sbuf, A.mb, A.wb].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    if (slots) {
      stream = KP.makeStream(
        sets,
        {
          install: (s, i) => place(s, i, rootV + RV.take(s.rk + i), rootI + RI.take(s.rk + i)),
          evict: (s, i) => {
            s.vat[i] = -1;
            RV.give(s.rk + i);
            RI.give(s.rk + i);
          },
        },
        { slots, perFrame: C.perFrame ?? 48, delay: C.delay ?? 0 },
      );
      stats.stream = stream.stats;
      stats.pool = {
        slots,
        fine: nFine,
        slotKB: Math.round(slotBytes / 1e3),
        mb: +((RV.total * VB2 + RI.total * 4) / 1e6).toFixed(1),
        live: 0,
        synced: 0,
      };
    }
    A.room = Math.max(1024, Math.ceil(slots ? Math.min(most * 1.3, 3e6 * 3) : most * 1.3));
    A.out = d.createBuffer({ label: 'lod.cut', size: A.room * 4, usage: BU.STORAGE | BU.INDEX });
    A.bits = mk(16, BU.STORAGE, 'lod.bits');
    grow(16384);
    sel = new Uint32Array(maxC);
    wt = new Float32Array(maxC);
    stats.gpuMB = stats.mb = +((nvA * VB2 + niA * 4 + A.room * 4 + (caster ? caster.bytes : 0)) / 1e6).toFixed(1);
    stats.allMB = +((allV * VB2 + allI * 4) / 1e6).toFixed(1);
    stats.castTris = caster ? caster.tris : 0;
    stats.castMB = caster ? +(caster.bytes / 1e6).toFixed(1) : 0;
    api.items = sets.map((s) => ({
      id: s.c.id,
      form: s.c.form,
      c: s.c.c,
      dist: s.c.dist,
      cam: s.c.cam,
      tris: s.H.sourceTriangles,
      base: s.c.tris,
      clusters: s.H.count,
      pages: s.pages.length,
    }));
    if (C.cull !== false && o.cull !== false && engine.save && !o.times) offer();
    if (!offered) keepStreamed();
  }
  let offered = false;
  function keepStreamed() {
    for (const s of sets)
      s.pages.forEach((p, i) => {
        if (!stream || i === 0) p.v = p.x = p.i = p.src = p.m = null;
        else if (p.i && p.nv <= 65536 && p.i.BYTES_PER_ELEMENT === 4) {
          const I = p.i,
            N = new Uint16Array(I.length);
          for (let e = 0; e < I.length; e++) N[e] = I[e];
          p.i = N;
        }
      });
  }
  let sel = null,
    wt = null;
  function grow(n) {
    A.jb?.destroy();
    A.cap = n;
    A.J = new Uint32Array(n * 4);
    A.jb = mk(n * 16, BU.STORAGE, 'lod.jobs');
    bind();
  }
  function bind() {
    A.gbg = d.createBindGroup({
      layout: G.gather.getBindGroupLayout(0),
      entries: [A.ib, A.jb, A.out, A.bits].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  }
  function offer() {
    let nv = 0,
      ni = 0;
    const leafOf = [];
    for (const s of sets) {
      const H = s.H,
        L = [];
      for (let k = 0; k < H.count; k++)
        if (H.group[k] < 0) {
          L.push(k);
          ni += H.u32[k * 16 + 15];
        }
      s.leaves = L;
      for (const p of s.pages) nv += p.nv;
    }
    const limit = Math.min(d.limits.maxBufferSize, d.limits.maxStorageBufferBindingSize);
    if (nv * 32 > limit || ni * 4 > limit) {
      stats.cull = { skipped: 'too large' };
      return;
    }
    let vb = null,
      ib = null,
      map = null;
    {
      let io = 0;
      for (const s of sets) {
        s.sf = io;
        for (const k of s.leaves) io += s.H.u32[k * 16 + 15];
        s.sn = io - s.sf;
      }
    }
    const fill = () => {
      if (vb) return;
      vb = d.createBuffer({
        label: 'lod.seen.v',
        size: Math.max(32, nv * 32),
        usage: BU.STORAGE,
        mappedAtCreation: true,
      });
      ib = d.createBuffer({
        label: 'lod.seen.i',
        size: Math.max(16, ni * 4),
        usage: BU.STORAGE,
        mappedAtCreation: true,
      });
      const V = new Uint8Array(vb.getMappedRange()),
        I = new Uint32Array(ib.getMappedRange());
      map = new Uint32Array(ni / 3);
      let vo = 0,
        io = 0;
      for (const s of sets) {
        const base = s.pages.map((p) => {
          const b = vo;
          V.set(new Uint8Array(p.v), vo * 32);
          vo += p.nv;
          return b;
        });
        s.sf = io;
        for (const k of s.leaves) {
          const pg = s.cpage[k],
            p = s.pages[pg],
            f = s.coff[k],
            m = s.H.u32[k * 16 + 15];
          for (let e = f; e < f + m; e++) I[io++] = p.i[e] + base[pg];
          map.set(p.src.subarray(f / 3, (f + m) / 3), (io - m) / 3);
        }
        s.sn = io - s.sf;
        leafOf.push(s);
      }
      vb.unmap();
      ib.unmap();
    };
    const P6 = new Float32Array(24),
      g0 = C.cullGrow ?? 4,
      gl = C.cullLimb ?? 0,
      st = (stats.cull = { kept: 0, all: 0, sets: 0 });
    const words = (A.logical + 31) >> 5,
      outs = [];
    let pages = null,
      scratch = new Uint32Array(1 << 16);
    const widen = (s, pre, n, B, less) => {
      const K = new Uint16Array(s.H.count),
        H = s.H;
      for (let k = 0; k < H.count; k++) {
        const pg = s.cpage[k],
          p = s.pages[pg],
          src = p.src,
          f = s.coff[k] / 3,
          m = H.u32[k * 16 + 15] / 3,
          L = H.level[k],
          g1 = L ? Math.round(g0 * Math.pow(2, Math.min(L, 7))) : g0,
          g = (H.kind && H.kind[k] ? Math.max(g1, gl) : g1) - less,
          base = s.lat[pg];
        let q = 0;
        for (let t = f; t < f + m; t++) {
          const r = src[t],
            lo = r > g ? r - g : 0,
            hi = r + g + 1 < n ? r + g + 1 : n;
          if (pre[hi] !== pre[lo]) {
            const b = base + t;
            B[b >>> 5] |= 1 << (b & 31);
            q++;
          }
        }
        K[k] = q;
        if (!L) {
          st.kept += q;
          st.all += m;
        }
      }
      return K;
    };
    offered = true;
    engine.lodSeen = {
      get pages() {
        fill();
        return (pages ||= [{ vb, ib, at: 0 }]);
      },
      tris: ni / 3,
      pageOf: () => 0,
      grow: g0,
      key() {
        let h = 0x811c9dc5;
        const mx = (v) => {
          h = Math.imul(h ^ (v | 0), 0x01000193);
        };
        mx(g0);
        mx(gl);
        mx(A.logical);
        mx(sets.length);
        for (const s of sets) {
          mx(s.c.id);
          mx(s.sn);
          mx(s.H.count);
          mx(s.H.sourceTriangles);
          mx(s.pages.length);
          for (let k = 0; k < s.H.count; k += 7) {
            const p = s.pages[s.cpage[k]],
              f = s.coff[k] / 3;
            mx(s.H.u32[k * 16 + 15]);
            mx(s.H.level[k]);
            mx(p.src[f]);
            mx(p.src[f + s.H.u32[k * 16 + 15] / 3 - 1]);
          }
          const p0 = s.pages[0];
          if (p0.nv) {
            const W = new Uint32Array(p0.v, 0, p0.nv * 8);
            for (let i = 0; i < W.length; i += 8 * 97) {
              mx(W[i]);
              mx(W[i + 1]);
              mx(W[i + 2]);
            }
          }
        }
        return h >>> 0;
      },
      replay(ids, runs) {
        const B = new Uint32Array(words),
          cnt = new Map();
        for (const id of ids) {
          const s = sets[id],
            n = s.H.sourceTriangles;
          if (scratch.length < n + 1) scratch = new Uint32Array(n * 2 + 1);
          const pre = scratch;
          let at = 0,
            acc = 0;
          runs(n, (a, e) => {
            for (; at < a; at++) pre[at + 1] = acc;
            for (; at < e; at++) pre[at + 1] = ++acc;
          });
          for (; at < n; at++) pre[at + 1] = acc;
          cnt.set(s, widen(s, pre, n, B, g0));
        }
        outs.push(B);
        st.sets++;
        return { at: (outs.length - 1) * words * 32, cnt };
      },
      undo() {
        outs.length = 0;
        st.kept = st.all = st.sets = 0;
      },
      select(t, cam, vp) {
        fill();
        frustumPlanes(vp, P6);
        const hide = new Set(),
          list = [];
        for (const s of sets) {
          if (!inView(s.box, P6)) continue;
          for (const g of s.hosts) if (g.count) hide.add(g.first);
          if (s.sn) list.push(s.sf, s.sn);
        }
        return { hide, list };
      },
      keep(bits, ranges) {
        const B = new Uint32Array(words),
          cnt = new Map();
        for (const s of sets) {
          if (!ranges.has(s.sf) || !s.sn) continue;
          const n = s.H.sourceTriangles,
            pre = new Uint32Array(n + 1),
            hit = new Uint8Array(n);
          for (let t = s.sf / 3, z = (s.sf + s.sn) / 3; t < z; t++)
            if ((bits[t >>> 5] >>> (t & 31)) & 1) hit[map[t]] = 1;
          for (let t = 0; t < n; t++) pre[t + 1] = pre[t] + hit[t];
          cnt.set(s, widen(s, pre, n, B, 0));
        }
        outs.push(B);
        st.sets++;
        return { at: (outs.length - 1) * words * 32, cnt };
      },
      done(a) {
        if (outs.length) {
          A.bits.destroy();
          A.bits = d.createBuffer({
            label: 'lod.bits',
            size: words * 4 * outs.length,
            usage: BU.STORAGE,
            mappedAtCreation: true,
          });
          const W = new Uint32Array(A.bits.getMappedRange());
          outs.forEach((b, i) => W.set(b, i * words));
          A.bits.unmap();
          bind();
          stats.gpuMB = stats.mb = +(stats.mb + (words * 4 * outs.length) / 1e6).toFixed(1);
        }
        st.share = +(st.kept / Math.max(1, st.all)).toFixed(3);
        sampler = a;
      },
      fail() {
        sampler = null;
        stats.cull = { failed: true };
      },
      release() {
        vb?.destroy();
        ib?.destroy();
        vb = ib = map = pages = null;
        scratch = new Uint32Array(0);
        outs.length = 0;
        for (const s of sets) {
          s.leaves = null;
          for (const p of s.pages) p.src = null;
        }
        keepStreamed();
      },
    };
  }
  const inView = (b, pl) => {
    for (let k = 0; k < 20; k += 4) {
      const x = pl[k] > 0 ? b[3] : b[0],
        y = pl[k + 1] > 0 ? b[4] : b[1],
        z = pl[k + 2] > 0 ? b[5] : b[2];
      if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -0.05) return false;
    }
    return true;
  };
  const ppuOf = (cam) => {
    const fov = cam.fovY == null ? (50 * Math.PI) / 180 : cam.fovY < Math.PI ? cam.fovY : (cam.fovY * Math.PI) / 180;
    return engine.height / (2 * Math.tan(fov / 2));
  };
  const pl = new Float32Array(24),
    pl4 = new Float32Array(20);
  const view = { eye: [0, 0, 0], ppu: 1000, tau: 1, planes: pl4, pad: 0.05, band: 0 };
  const per = (stats.perLevel = new Array(10).fill(0));
  const NB = 128 + 16;
  const buckets = Array.from({ length: NB }, () => []);
  let draws = [];
  let last = null,
    lastT = -1,
    held = null,
    ensured = '';
  function request(cam, ahead, planes, only, spare = 0) {
    const v = {
      eye: cam.position,
      ppu: ppuOf(cam),
      tau: api.full ? 1e-9 : Math.max(0.01, api.tau) * lead() * ahead * KS.reach(api.band),
    };
    stream.begin();
    for (const s of sets) {
      if (s.pages.length < 2) continue;
      const b = s.box,
        e = cam.position;
      const dx = Math.max(b[0] - e[0], 0, e[0] - b[3]),
        dy = Math.max(b[1] - e[1], 0, e[1] - b[4]),
        dz = Math.max(b[2] - e[2], 0, e[2] - b[5]);
      if (dx * dx + dy * dy + dz * dz > 3600) continue;
      const seen = !planes || inView(b, planes);
      if (!seen && (only || api.full)) continue;
      const k = seen ? 1 : 1e-3,
        vt = v.tau;
      if (s.k && s.k !== 1 && !api.full) v.tau = vt / s.k;
      KS.wanted(s.H, v, (g, r) =>
        stream.want(s, g, seen ? (r < spare ? 120 + r * 10 : r + 1e3) : Math.min(r, 1e5) * k),
      );
      v.tau = vt;
    }
  }
  const collect = (cam, planes, want) => {
    const real = stream;
    stream = { begin() {}, want };
    try {
      request(cam, 1, planes, true);
    } finally {
      stream = real;
    }
  };
  const nextShot = prefetcher(engine, C.prefetch ?? 1, collect);
  const nextShown = prefetcher(engine, C.prefetch ?? 1, collect, true);
  function withNext(cam, nx) {
    const real = stream,
      mine = new Set(),
      asked = [];
    let total = 0,
      fresh = 0;
    const take = (s, i, count) => {
      if (!(i > 0)) return;
      const k = s.id * 65536 + i;
      if (mine.has(k)) return;
      mine.add(k);
      total++;
      if (count && s.vat[i] < 0) fresh++;
      for (const q of s.pages[i].deps) take(s, q, count);
    };
    real.begin();
    stream = {
      begin() {},
      want: (s, g, r) => {
        real.want(s, g, r);
        take(s, s.groupPage[g], false);
      },
    };
    try {
      request(cam, 1, pl, true);
    } finally {
      stream = real;
    }
    const room = Math.floor(stats.pool.slots * 0.95);
    for (let i = 0; i < nx.list.length && fresh < 6; i++) {
      const q = nx.list[i];
      take(q.s, q.s.groupPage[q.g], true);
      if (total > room) break;
      asked.push(q);
    }
    for (const q of asked) real.want(q.s, q.g, 1 + Math.min(500, Math.max(0, q.r - 1e3)));
    real.ensure();
  }
  function update(enc, state) {
    const t0 = performance.now();
    if ((VIEWS[api.view] ?? 0) !== shown) upload();
    draws = [];
    frameState = state;
    per.fill(0);
    stats.drawn = stats.extra = stats.culled = stats.baseDrawn = stats.draws = stats.units = stats.fading = 0;
    if (!A || !api.on || api.hide) return;
    const cam = api.hold || state.camera;
    frustumPlanes(engine.viewProj, pl);
    pl4.set(pl.subarray(0, 20));
    const full = !!api.full,
      dbg = shown === 2 || shown === 5,
      P = G.pipes;
    view.eye = cam.position;
    view.ppu = ppuOf(cam);
    view.tau = full ? 1e-9 : Math.max(0.01, api.tau);
    view.band = full || dbg || (MORPH ? !api.morph : !P.blend) ? 0 : api.band;
    if (MORPH) {
      MW.fill(0);
      if (!full) view.tau *= lead();
    }
    stats.tau = api.tau;
    stats.fade = view.band > 0;
    if (stream) {
      const e = cam.position,
        jump =
          !last ||
          Math.hypot(e[0] - last[0], e[1] - last[1], e[2] - last[2]) > 1 ||
          Math.abs(state.time - lastT) > 0.25 ||
          state.time < lastT ||
          !(state.dt > 0);
      if ((jump || api.sync || C.sync || !engine.clodLive) && !api.async) {
        const key = [e[0], e[1], e[2], view.ppu, view.tau, api.band, ...pl4].join();
        if (key !== ensured) {
          const nx =
            !jump && !api.hold && !full && api.prefetch !== false && stream.kit
              ? nextShown(state.time, api.tau + '|' + api.band + '|' + engine.width + '|' + engine.height)
              : null;
          if (nx) withNext(cam, nx);
          else {
            request(cam, 1, pl, true);
            stream.ensure();
          }
          ensured = key;
          stats.pool.synced++;
        }
      } else {
        ensured = '';
        const a = C.ahead ?? 0.7,
          nx =
            !api.hold && !full && api.prefetch !== false
              ? nextShot(state.time, api.tau + '|' + api.band + '|' + engine.width + '|' + engine.height)
              : null;
        request(cam, a, pl, false, nx ? 0.9 / a : 0);
        if (nx)
          for (let i = 0; i < nx.n; i++) {
            const q = nx.list[i];
            stream.want(q.s, q.g, 200 + Math.min(600, (q.r - 1e3) * 10));
          }
        stream.end();
        stats.pool.live++;
      }
      last = [e[0], e[1], e[2]];
      lastT = state.time;
      stats.resident = sets.length + stream.stats.used;
    }
    let cut = null;
    if (sampler && api.cull !== false && !dbg && (!full || api.cullFull)) {
      const S = engine.save;
      if (!S || (S.on && S.parts?.seen?.on !== false)) cut = sampler.pick(state)?.x || null;
    }
    for (const b of buckets) b.length = 0;
    const steps = C.steps ?? 16,
      dis = api.blend !== 'mask',
      soft = Math.max(0, api.soft ?? 4);
    const direct = A.direct && !dbg;
    let dj = 0,
      dat = 0,
      J0 = A.J;
    for (const s of sets) {
      if (s.skip || !inView(s.box, pl)) continue;
      const H = s.H,
        U = H.u32,
        K = cut ? cut.cnt.get(s) : null;
      const t1 = view.tau,
        b1 = view.band,
        fg = api.fullGen && api.fullGen === s.gen;
      if (fg) {
        view.tau = 1e-9;
        view.band = 0;
      }
      if (!full && !fg) {
        const k = s.k || 1;
        if (k !== 1) view.tau = t1 / k;
        if (s.kb && view.band) view.band = b1 * s.kb;
      }
      if (MORPH) view.morph = s.mw;
      const n = KS.select(H, view, sel, held ? held.get(s) : s.res, view.band ? wt : null);
      let m0 = 0;
      const fb = ftTier(P, mat.ft, s.box, state.camera.position);
      if (direct && !fb) {
        if ((dj >> 2) + n > A.cap) {
          const was = J0;
          grow(((dj >> 2) + n) * 2);
          J0 = A.J;
          J0.set(was.subarray(0, dj));
        }
        const cpage = s.cpage,
          coff = s.coff,
          iat = s.iat,
          lat = s.lat,
          lev = H.level,
          band = view.band;
        for (let i = 0; i < n; i++) {
          const k = sel[i],
            pg = cpage[k],
            f = coff[k],
            m = U[k * 16 + 15];
          let out = m,
            bit = NONE;
          if (K) {
            out = K[k] * 3;
            stats.culled += (m - out) / 3;
            if (!out) continue;
            if (out < m) bit = cut.at + lat[pg] + f / 3;
          }
          if (band && wt[i] > 0) stats.fading++;
          J0[dj] = iat[pg] + f;
          J0[dj + 1] = dat;
          J0[dj + 2] = m;
          J0[dj + 3] = bit;
          dj += 4;
          dat += out;
          stats.drawn += out / 3;
          per[Math.min(9, lev[k])] += out / 3;
          m0 += m;
          stats.units++;
        }
      } else
        for (let i = 0; i < n; i++) {
          const k = sel[i],
            pg = s.cpage[k],
            f = s.coff[k],
            m = U[k * 16 + 15],
            L = H.level[k];
          let out = m,
            bit = NONE;
          if (K) {
            out = K[k] * 3;
            stats.culled += (m - out) / 3;
            if (!out) continue;
            if (out < m) bit = cut.at + s.lat[pg] + f / 3;
          }
          let b = 0;
          if (dbg) b = 128 + (shown === 5 ? 15 : Math.min(7, L));
          else if (
            view.band &&
            wt[i] !== 0 &&
            dis &&
            s.dis &&
            s.dis.at[k] >= 0 &&
            !s.dis.bad[wt[i] > 0 ? H.pgroup[k] : H.group[k]]
          ) {
            const w = wt[i],
              kid = w > 0,
              x = (kid ? w : -w) * (RANKS + soft),
              D = s.dis.cdf,
              o = s.dis.at[k],
              base = s.iat[pg] + f,
              b0 = bit === NONE ? NONE : bit;
            const upto = (r) => (r <= 0 ? 0 : D[o + Math.min(RANKS, r) - 1]);
            const run = (a, z, bk) => {
              if (z <= a) return;
              const cnt = (z - a) * 3;
              buckets[bk].push(base + a * 3, cnt, b0 === NONE ? NONE : ((b0 + a) | 0x80000000) >>> 0, cnt);
              stats.drawn += z - a;
              per[Math.min(9, L)] += z - a;
            };
            const r0 = Math.max(0, Math.min(RANKS, Math.floor(x - soft) + 1)),
              r1 = Math.max(r0, Math.min(RANKS, Math.ceil(x)));
            if (kid) run(0, upto(r0), 0);
            else run(upto(r1), m / 3, 0);
            if (r1 > r0) {
              const mid = r1 - r0 > 2 ? (r0 + r1) >> 1 : r1;
              for (let q = 0; q < 2; q++) {
                const a = q ? mid : r0,
                  z = q ? r1 : mid;
                if (z <= a) continue;
                const share = Math.min(1, Math.max(0, (x - (a + z - 1) / 2) / soft)),
                  code = Math.min(60, Math.max(4, Math.round(share * 8) * 8));
                run(upto(a), upto(z), kid ? code : 64 + code);
              }
            }
            stats.fading++;
            m0 += m;
            stats.units++;
            continue;
          } else if (MORPH) {
            if (view.band && wt[i] > 0) stats.fading++;
          } else if (view.band && wt[i] !== 0) {
            const q = Math.min(63, Math.max(1, Math.round(((Math.floor(Math.abs(wt[i]) * steps) + 0.5) * 64) / steps)));
            b = wt[i] > 0 ? q : 64 + q;
            stats.fading++;
          }
          buckets[b || fb].push(s.iat[pg] + f, m, bit, out);
          stats.drawn += out / 3;
          per[Math.min(9, L)] += out / 3;
          m0 += m;
          stats.units++;
        }
      if (api.track) s.now = m0 / 3;
      view.tau = t1;
      view.band = b1;
      stats.baseDrawn += s.c.tris;
      stats.extra += Math.max(0, m0 / 3 - s.c.tris);
    }
    let nj = dj >> 2,
      tot = dat;
    for (const b of buckets) {
      nj += b.length / 4;
      for (let i = 3; i < b.length; i += 4) tot += b[i];
    }
    if (nj > A.cap) {
      const was = A.J;
      grow(nj * 2);
      if (dj) A.J.set(was.subarray(0, dj));
    }
    if (tot > A.room) {
      A.out.destroy();
      A.room = Math.ceil(tot * 1.25);
      A.out = d.createBuffer({ label: 'lod.cut', size: A.room * 4, usage: BU.STORAGE | BU.INDEX });
      bind();
    }
    const J = A.J;
    let j = dj,
      at = dat;
    if (dj) draws.push(0, 0, dat);
    if (!dj || buckets[1].length || buckets[2].length || buckets[3].length)
      for (let b = 0; b < NB; b++) {
        const L = buckets[b];
        if (!L.length) continue;
        const a0 = at;
        for (let i = 0; i < L.length; i += 4) {
          J[j] = L[i];
          J[j + 1] = at;
          J[j + 2] = L[i + 1];
          J[j + 3] = L[i + 2];
          at += L[i + 3];
          j += 4;
        }
        draws.push(b, a0, at - a0);
      }
    if (MORPH) d.queue.writeBuffer(A.wb, 0, MW);
    if (j) {
      d.queue.writeBuffer(A.jb, 0, J, 0, j);
      const cp = enc.beginComputePass({ label: 'lod.gather' });
      cp.setPipeline(G.gather);
      cp.setBindGroup(0, A.gbg);
      const nx = Math.min(nj, 32768);
      cp.dispatchWorkgroups(nx, Math.ceil(nj / nx));
      cp.end();
    }
    stats.selectMs = +(performance.now() - t0).toFixed(2);
  }
  function draw(pass) {
    if (!draws.length) return;
    const P = G.pipes;
    pass.setVertexBuffer(0, A.vb);
    pass.setIndexBuffer(A.out, 'uint32');
    if (draws[0] >= 128) {
      pass.setPipeline(G.levels());
      for (let i = 0; i < draws.length; i += 3) {
        pass.drawIndexed(draws[i + 2], 1, draws[i + 1], 0, draws[i] === 143 ? 100 : draws[i] - 128);
        stats.draws++;
      }
      return;
    }
    pass.setVertexBuffer(1, A.xb);
    pass.setBindGroup(2, mat.bg);
    pass.setBindGroup(3, bg3);
    let i = 0;
    if (P.fine) {
      ftDraw(pass, P, draws, stats);
      return;
    }
    if (draws[0] === 0) {
      pass.setPipeline(P.near);
      pass.drawIndexed(draws[2], 1, draws[1]);
      stats.draws++;
      i = 3;
    }
    if (i >= draws.length) return;
    if (api.prepass && P.bdepth && P.eq) {
      pass.setPipeline(P.bdepth);
      for (let j = i; j < draws.length; j += 3) {
        pass.drawIndexed(draws[j + 2], 1, draws[j + 1], 0, draws[j]);
        stats.draws++;
      }
      const z = draws.length - 3;
      pass.setPipeline(P.eq);
      pass.setBindGroup(2, mat.bg);
      pass.setBindGroup(3, bg3);
      pass.drawIndexed(draws[z + 1] + draws[z + 2] - draws[i + 1], 1, draws[i + 1]);
      stats.draws++;
      return;
    }
    pass.setPipeline(P.blend);
    for (; i < draws.length; i += 3) {
      pass.drawIndexed(draws[i + 2], 1, draws[i + 1], 0, draws[i]);
      stats.draws++;
    }
  }
  function drawShadow(pass, planes) {
    if (!caster || !api.on) return false;
    pass.setPipeline(G.cpipe);
    pass.setVertexBuffer(0, caster.b);
    pass.setIndexBuffer(caster.ib, 'uint32');
    for (const r of caster.ranges) if (r.n && inView(r.s.box, planes)) pass.drawIndexed(r.n, 1, r.f);
    return true;
  }
  const EMPTY = [];
  function hostChunk(H) {
    for (const S of [H, H.l, H.m])
      if (S) {
        S.rest = S.count ? [S.first, S.count] : EMPTY;
        S.all = S.rest.slice();
        for (const g of S.groups) if (g.count) S.all.push(g.first, g.count);
      }
    H.draw = (state) => {
      const ch = H.ch;
      let S = H;
      if (ch.mc && ch.d > ch.md) S = H.m || H;
      else if (ch.lc && ch.d > ch.ld) S = H.l || H;
      if (state !== frameState) return S.all;
      if (api.on && api.dropped) {
        if (S.dk !== api.dropped) {
          S.dk = api.dropped;
          S.dr = S.rest.slice();
          for (const g of S.groups) if (g.count && api.dropped.has(g.id)) S.dr.push(g.first, g.count);
        }
        return S.dr;
      }
      return api.on ? S.rest : S.all;
    };
    H.ch.lod = H;
    chunks.push(H);
    return H;
  }
  api.withhold = (share = 0.5) => {
    if (!share) {
      held = null;
      stats.resident = stats.pages;
      return stats.resident;
    }
    held = new Map();
    let h = 12345,
      n = 0;
    for (const s of sets) {
      const has = new Uint8Array(s.pages.length);
      s.pages.forEach((p, i) => {
        h = (Math.imul(h, 1103515245) + 12345) >>> 0;
        has[i] = i === 0 || ((h >>> 8) / 16777216 >= share && p.deps.every((q) => has[q]) && s.vat[i] >= 0) ? 1 : 0;
        n += has[i];
      });
      held.set(s, KP.residency(s.groupPage, has));
    }
    stats.resident = n;
    return n;
  };
  api.need = (ahead = 1) => {
    if (!stream || !frameState) return null;
    const real = stream,
      got = new Set();
    let need = 0,
      miss = 0;
    const take = (s, i) => {
      if (i <= 0) return;
      const k = s.id * 65536 + i;
      if (got.has(k)) return;
      got.add(k);
      need++;
      if (s.vat[i] < 0) miss++;
      for (const q of s.pages[i].deps) take(s, q);
    };
    stream = { begin() {}, want: (s, g) => take(s, s.groupPage[g]) };
    try {
      request(api.hold || frameState.camera, ahead, pl, true);
    } finally {
      stream = real;
    }
    return { need, miss };
  };
  api.warmCuts = () => {
    if (!stream?.kit) return;
    const tl = engine.timeline,
      key = api.tau + '|' + api.band + '|' + engine.width + '|' + engine.height;
    for (const c of [...(tl?.cuts || (tl?.shots || []).slice(1).map((s) => s.start)), tl?.duration])
      if (c > 0) nextShown(c - 0.5, key);
  };
  api.ensure = (cam) => {
    ensured = '';
    if (stream) {
      request(cam || engine.camera, 1);
      stream.ensure();
    }
  };
  api.sets = sets;
  api.tune = (byKind = C.errK || {}, fix = C.fix || {}) => {
    for (const s of sets) {
      const f = fix[s.c.id];
      s.k = (byKind[s.c.kind] ?? 1) * (typeof f === 'number' ? f : (f?.k ?? 1));
      s.kb = (f && f.band) || (C.bandK || {})[s.c.kind] || 1;
    }
  };
  if (C.debug)
    api.dropLive = (ids) => {
      api.dropped = ids && ids.length ? new Set(ids) : null;
      for (const s of sets) s.skip = !!api.dropped?.has(s.c.id);
    };
  if (C.debug)
    api.recorrect = (K, keep, cap, tau = api.tau) => {
      ensured = '';
      for (const s of sets) {
        const R = s.H.raw;
        if (!R) continue;
        s.H.data.set(R.data);
        if (R.gtab) s.H.gtab.set(R.gtab);
        correct(s.H, R.src, K, R.space, keep, cap, tau);
        delete s.H._t;
      }
    };
  if (C.debug && !stock) {
    let tau = api.tau,
      baked = o.tau;
    Object.defineProperty(api, 'tau', {
      configurable: true,
      enumerable: true,
      get: () => tau,
      set: (t) => {
        tau = t;
        if (api.exact !== false && t > 0.05 && t !== baked) {
          baked = t;
          api.recorrect(C.correct, C.keep, C.cap, t);
        }
      },
    });
  }
  const hostFrame = (t) => {
    const vs = engine.vshade?.stats;
    const h = vs && vs.far + vs.near > 0 ? (vs.far + vs.near) / 3 : t;
    stats.stockDrawn = Math.round(h);
    stats.share = +(stats.drawn / Math.max(1, stats.drawn + h)).toFixed(3);
  };
  const gc = cullDense(engine, api, C, {
    sets,
    A: () => A,
    draws: () => draws,
    caster: () => caster,
    state: () => frameState,
    reset: () => {
      ensured = '';
    },
    update,
    draw,
  });
  return {
    add,
    update: gc ? gc.update : update,
    draw: gc ? gc.draw : draw,
    hostFrame,
    drawShadow,
    casts: () => !!caster && api.on,
    hostChunk,
    solve() {},
    dispose() {
      if (A) for (const b of [A.vb, A.xb, A.ib, A.out, A.jb, A.bits, A.mb, A.wb]) b?.destroy();
      caster?.b.destroy();
      caster?.ib.destroy();
      engine.lodSeen = null;
      sampler = null;
      sbuf?.destroy();
      ub.destroy();
    },
  };
}
