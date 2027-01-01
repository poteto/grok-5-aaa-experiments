import { COMMON_WGSL } from './shaders/common.js';
import { SURFACE_WGSL } from './shaders/surface.js';
import { STANDARD, FOLIAGE, DEFAULT_VERTEX } from './shaders/materials.js';
import { GLASS, WATER } from './shaders/transparent.js';
import { shader } from './gpu.js';
import { PipelineLoader, quietly } from './pipeline-loader.js';
import { rescueDesc } from '../fast/boot/rescue.js';
import { mergeable, mergeMaterials, selfContained } from './shader-merge.js';
import { SSV_DEPTH } from './shadows/index.js';
import { dryDevice } from './pipeline-broker.js';
import { CASTER_HEAD, CASTER_VS, CASTER_FS, PEEL_FS, PEEL_CUT_FS } from './shadows/casters.js';
import { HDR, TARGETS } from './targets.js';
import { VLAYOUT } from './perf/vertex.js';
import { offerDeferred } from './up/defer/defer.js';
import { cutoutPre, cutoutCode, cutoutHead, cutoutCaster } from './perf/cutout.js';

const MERGE_MAX_N = 24,
  MERGE_MAX_ONE = 16000,
  MERGE_MAX_SIZE = 120000;
const KIND_SRC = { standard: STANDARD, foliage: FOLIAGE, glass: GLASS, water: WATER };

export function isTranslucentMaterial(m) {
  if (!m) return false;
  if (m.translucentShadow != null) return !!m.translucentShadow;
  if (m.kind === 'foliage') return true;
  if (m.kind !== 'custom' || !m.wgsl) return false;
  const src = m.wgsl.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return /\.transmission\s*[-+*\/]?=/.test(src);
}

export const pipelinesHost = {
  _materialKey(m) {
    return (
      m.kind +
      '|' +
      (m.wgsl || '') +
      '|' +
      (m.alphaTest ?? '') +
      '|' +
      (m.alphaToCoverage === false ? 0 : 1) +
      '|' +
      (m.doubleSided ? 2 : 1) +
      '|' +
      (m.layer || '') +
      '|' +
      (m.translucentShadow ?? '') +
      '|' +
      (m.vertexWgsl || '')
    );
  },
  _pipelineKey(m, layer) {
    return this._materialKey(m) + '|' + layer + '|' + (m.depthWrite ? 'dw' : '') + '|' + (m.cull || '');
  },
  _layerOf(o) {
    return o.layer || (o.material.kind === 'glass' ? 'glass' : o.material.kind === 'water' ? 'water' : 'opaque');
  },
  _srcOf(m) {
    return m.kind === 'custom' || m.wgsl
      ? (m.vertexWgsl || DEFAULT_VERTEX) + '\n' + m.wgsl
      : KIND_SRC[m.kind] || DEFAULT_VERTEX + '\n';
  },
  _a2c(m) {
    return m.alphaTest != null && this.samples > 1 && m.alphaToCoverage !== false;
  },
  beginLoading() {
    this.pipeLoader.on = true;
    this.pipeLoader.beforeFlush = () => this.startPipelines(null, true);
  },
  setSharedGroups(plan) {
    this.sharedGroups = plan && this.opts.mergeMaterials !== false ? plan : null;
  },
  preheatMaterials(list, module) {
    if (!this.broker?.on || !this.pipeLoader.on) return;
    let s = this._scratch;
    if (!s) {
      const device = dryDevice(this.broker),
        pipeLoader = new PipelineLoader(device);
      pipeLoader.on = true;
      s = this._scratch = Object.assign(Object.create(this), {
        device,
        pipeLoader,
        waiting: new Map(),
        objects: [],
        pipelines: new Map(),
        depthOnly: undefined,
        mergeGroups: 0,
      });
    }
    s.building = module;
    for (const o of list) {
      const layer = s._layerOf(o);
      s.objects.push({
        ...o,
        layer,
        pl: s._getPipeline(o.material, layer),
        castShadow: o.castShadow ?? (layer === 'opaque' || layer === 'cutout'),
      });
    }
    s.startPipelines(module);
    s.objects = s.objects.filter((o) => !o.pl.lazy);
  },
  startPipelines(module, all) {
    const until = this.sharedGroups?.until || {};
    for (const [bk, list] of this.waiting) {
      if (!all && bk in until && until[bk] !== module) continue;
      this.waiting.delete(bk);
      const clear = list[0].pl.transparent;
      const size = list.reduce((a, x) => a + x.src.length, 0);
      const n = Math.max(Math.ceil(list.length / MERGE_MAX_N), Math.ceil(size / MERGE_MAX_SIZE));
      const per = Math.ceil(list.length / n);
      for (let i = 0; i < list.length; i += per) {
        const g = list.slice(i, i + per),
          srcs = [...new Set(g.map((x) => x.src))];
        const entries = clear ? ['materialVertex', 'transparentShade'] : ['materialVertex', 'materialSurface'];
        const src = srcs.length > 1 ? mergeMaterials(srcs, 'M.mergedSel.x', entries) : null;
        const group = src && { id: this.mergeGroups++, src, mods: {} };
        for (const x of g) {
          if (group) {
            x.pl.sel[0] = srcs.indexOf(x.src);
            for (const o of this.objects) if (o.pl === x.pl) this.device.queue.writeBuffer(o.mbuf, 128, x.pl.sel);
          }
          this._buildPipelines(x.pl, x.m, x.key, group);
        }
      }
    }
    for (const o of this.objects) {
      const pl = o.pl;
      if (!pl.lazy || !o.castShadow || (this.staticShadows && o.dynamic)) continue;
      void pl.shadowPipe;
      if (pl.translucent) void pl.folPipe;
    }
  },
  _getPipeline(m, layer, vfmt) {
    const key =
      this._pipelineKey(m, layer) +
      (vfmt ? '|' + vfmt.key : '') +
      '|' +
      (m.shadeWgsl || '') +
      (m.alphaTest != null ? '|cut' + cutoutPre(this, m) + (m.alphaWgsl || '') : '');
    if (this.pipelines.has(key)) return this.pipelines.get(key);
    const src = this._srcOf(m);
    const transparent = layer === 'glass' || layer === 'water' || layer === 'particle';
    const pl = {
      pipe: null,
      transparent,
      translucent: !transparent && isTranslucentMaterial(m),
      vfmt,
      id: this.pipelines.size,
      cutout: m.alphaTest != null,
      indexesInstances: /instances\s*\[/.test(src),
      sel: new Float32Array(4),
    };
    for (const k of ['shadowPipe', 'folPipe']) {
      let v = null;
      Object.defineProperty(pl, k, {
        enumerable: true,
        get: () => {
          if (pl.lazy?.[k]) {
            v = pl.lazy[k]();
            pl.lazy[k] = null;
          }
          return v;
        },
        set: (x) => {
          v = x;
        },
      });
    }
    this.pipelines.set(key, pl);
    if (vfmt) offerDeferred(this, pl, m);
    const shared = this.building && this.sharedGroups?.of(this.building, m, transparent);
    const canMerge =
      this.pipeLoader.on &&
      this.opts.mergeMaterials !== false &&
      !m.noMerge &&
      !m.shadeWgsl &&
      src.length < MERGE_MAX_ONE &&
      (transparent || m.alphaTest == null) &&
      (transparent ? !!shared && mergeable(src, 'transparentShade') : mergeable(src));
    if (!canMerge) {
      this._buildPipelines(pl, m, key, null);
      return pl;
    }
    const bk =
      (shared || [m.vertexWgsl || '', m.alphaTest ?? '', this._a2c(m)].join('|')) + (vfmt ? '|' + vfmt.key : '');
    if (!this.waiting.has(bk)) this.waiting.set(bk, []);
    this.waiting.get(bk).push({ pl, m, key, src });
    return pl;
  },
  _buildPipelines(pl, m, key, group) {
    const d = this.device,
      src = this._srcOf(m),
      transparent = pl.transparent;
    const vf = pl.vfmt,
      SURF = vf ? vf.patch(SURFACE_WGSL) : SURFACE_WGSL,
      CVS = vf ? vf.patch(CASTER_VS) : CASTER_VS,
      buffers = vf ? vf.buffers : [VLAYOUT],
      vk = vf ? '|' + vf.key : '';
    const a2c = !transparent && this._a2c(m),
      cut = !transparent && this.opts.prepass !== false && cutoutPre(this, m);
    const assemble = (body) => {
      let code = 'diagnostic(off, derivative_uniformity);\n' + COMMON_WGSL + body;
      if (m.shadeWgsl && !transparent)
        code = code
          .replace('struct FOut', () => m.shadeWgsl + '\nstruct FOut')
          .replace('let c = shade(si, s);', 'let c = xShade(si, s);');
      if (a2c) {
        code = code
          .replace(
            '//__ALPHATEST__',
            `let a2cCov = clamp((s.alpha - ${m.alphaTest.toFixed(4)}) / max(fwidth(s.alpha), 1e-4) + 0.5, 0.0, 1.0);
  if (a2cCov <= 0.0) { discard; }`,
          )
          .replace('//__FRAGOUT__', 'o.color.a = a2cCov;');
      } else if (m.alphaTest != null && !cut)
        code = code.replace('//__ALPHATEST__', `if (s.alpha < ${m.alphaTest.toFixed(4)}) { discard; }`);
      if (transparent) {
        code =
          code.replace(/struct FOut[\s\S]*$/, '') +
          /* wgsl */ `
      struct TOut { @location(0) c: vec4f };
      @fragment fn fsT(i: VOut, @builtin(front_facing) front: bool) -> TOut {
        let si = makeSurfaceIn(i, front);
        var o: TOut; o.c = transparentShade(si); return o;
      }`;
      }
      return code;
    };
    const code = () => assemble(SURF.replace('//__MATERIAL__', () => src));
    if (group && !group.code)
      group.code = assemble(
        SURF.replace(
          'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4> };',
          'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4>, mergedSel: vec4f };',
        ).replace('//__MATERIAL__', () => group.src),
      );
    const layout = (this.mainLayout ||= d.createPipelineLayout({
      bindGroupLayouts: [this.frameLayout, this.matLayout, this.instLayout],
    }));
    const slayout = (this.shadowLayout ||= d.createPipelineLayout({
      bindGroupLayouts: [this.frameLayout, this.matLayout, this.instLayout, this.shadows.passLayout],
    }));
    const blend = transparent
      ? {
          color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        }
      : undefined;
    const keep = { color: { srcFactor: 'zero', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
    const targets = transparent ? [{ format: HDR, blend }] : TARGETS.map((format) => ({ format }));
    const cullMode = m.cull || (m.doubleSided || transparent || m.kind === 'foliage' ? 'none' : 'back');
    const build = (kind, state, tail, make, label) => {
      const own = () => make(shader(d, tail(code()), label));
      const rescue = kind === 'main' ? (x) => rescueDesc(d, x, vf, m) : undefined;
      if (!group) return this.pipeLoader.create(own(), null, null, rescue);
      const mod = (group.mods[kind] ||= quietly(d, () =>
        d.createShaderModule({ code: tail(group.code), label: 'merged:' + kind + ':' + group.id }),
      ));
      return this.pipeLoader.create(make(mod), `${group.id}|${kind}|${state}`, own, rescue);
    };
    const samples = this.samples;
    const pre = !transparent && (m.alphaTest == null || cut) && this.opts.prepass !== false;
    pl.pipe = build(
      'main',
      cullMode,
      (c) => c,
      (module) => ({
        label: key.slice(0, 60),
        layout,
        vertex: { module, entryPoint: 'vs', buffers },
        fragment: { module, entryPoint: transparent ? 'fsT' : 'fs', targets },
        primitive: { topology: 'triangle-list', cullMode },
        depthStencil: {
          format: 'depth32float',
          depthWriteEnabled: (!transparent && !pre) || !!m.depthWrite,
          depthCompare: cut ? 'equal' : pre ? 'greater-equal' : 'greater',
        },
        multisample: { count: samples, alphaToCoverageEnabled: a2c },
      }),
      'mat:' + m.kind + ':' + (m.name || ''),
    );
    if (cut) {
      const mod = shader(d, cutoutCode(m, COMMON_WGSL, SURF, src), 'prepass-cut');
      pl.pre = this.pipeLoader.hold({
        prePipe: this.pipeLoader.create({
          label: 'prepass-cut',
          layout,
          vertex: { module: mod, entryPoint: 'vs', buffers },
          fragment: { module: mod, entryPoint: 'fsCut', targets: [] },
          primitive: { topology: 'triangle-list', cullMode },
          depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
        }),
        cut: true,
        head: () => cutoutHead(m, SURF, src),
      });
    } else if (pre) {
      const vs = m.vertexWgsl || DEFAULT_VERTEX,
        pk = vs + '|' + cullMode + vk;
      this.prePipes ||= new Map();
      if (!this.prePipes.has(pk)) {
        const mod = shader(
          d,
          COMMON_WGSL + SURF.replace('//__MATERIAL__', () => vs).replace(/struct FOut[\s\S]*$/, ''),
          'prepass',
        );
        this.prePipes.set(
          pk,
          this.pipeLoader.hold({
            prePipe: this.pipeLoader.create({
              label: 'prepass',
              layout,
              vertex: { module: mod, entryPoint: 'vs', buffers },
              primitive: { topology: 'triangle-list', cullMode },
              depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
            }),
          }),
        );
      }
      pl.pre = this.prePipes.get(pk);
    }
    const head = (c) =>
      c.replace(/struct FOut[\s\S]*$/, '') +
      CASTER_HEAD +
      `const ALPHA_TEST: f32 = ${(m.alphaTest ?? -1).toFixed(4)};\n`;
    const shadowDesc = (smod, fs) => ({
      label: 'shadow',
      layout: slayout,
      vertex: { module: smod, entryPoint: 'vsShadow', buffers },
      ...(fs ? { fragment: { module: smod, entryPoint: fs, targets: [] } } : {}),
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: SSV_DEPTH,
        depthWriteEnabled: true,
        depthCompare: 'less-equal',
        depthBias: 1,
        depthBiasSlopeScale: 1.0,
      },
    });
    pl.lazy = {};
    if (!transparent && m.alphaTest != null) {
      pl.lazy.shadowPipe = () =>
        build(
          'shadow',
          '',
          (c) => cutoutCaster(m, head(c) + CVS, CASTER_FS),
          (smod) => shadowDesc(smod, 'fsShadow'),
          'shadow:' + m.kind,
        );
    } else if (!transparent) {
      pl.lazy.shadowPipe = () => {
        let vs = m.kind === 'custom' || m.wgsl ? m.vertexWgsl || DEFAULT_VERTEX : DEFAULT_VERTEX;
        if (vs !== DEFAULT_VERTEX && !selfContained(vs, m.wgsl)) vs = src;
        this.depthOnly ||= new Map();
        if (!this.depthOnly.has(vs + vk)) {
          const scode =
            COMMON_WGSL +
            SURF.replace('//__MATERIAL__', () => vs).replace(/struct FOut[\s\S]*$/, '') +
            CASTER_HEAD +
            CVS;
          this.depthOnly.set(
            vs + vk,
            this.pipeLoader.hold({
              shadowPipe: this.pipeLoader.create(shadowDesc(shader(d, scode, 'shadow:' + m.kind), null)),
            }),
          );
        }
        return this.depthOnly.get(vs + vk).shadowPipe;
      };
    }
    if (pl.translucent && m.alphaTest != null) {
      pl.lazy.folPipe = () =>
        build(
          'peel',
          '',
          (c) => cutoutCaster(m, head(c) + CVS, PEEL_CUT_FS),
          (smod) => shadowDesc(smod, 'fsPeel'),
          'peel:' + m.kind,
        );
    } else if (pl.translucent || (!transparent && /bark/.test(m.name || ''))) {
      pl.lazy.folPipe = () => {
        let vs = m.kind === 'custom' || m.wgsl ? m.vertexWgsl || DEFAULT_VERTEX : DEFAULT_VERTEX;
        if (vs !== DEFAULT_VERTEX && !selfContained(vs, m.wgsl)) vs = src;
        this.depthOnly ||= new Map();
        if (!this.depthOnly.has('peel' + vs + vk)) {
          const scode =
            COMMON_WGSL +
            SURF.replace('//__MATERIAL__', () => vs).replace(/struct FOut[\s\S]*$/, '') +
            CASTER_HEAD +
            CVS +
            PEEL_FS;
          this.depthOnly.set(
            'peel' + vs + vk,
            this.pipeLoader.hold({
              shadowPipe: this.pipeLoader.create(shadowDesc(shader(d, scode, 'peel:' + m.kind), 'fsPeel')),
            }),
          );
        }
        return this.depthOnly.get('peel' + vs + vk).shadowPipe;
      };
    }
    this.pipeLoader.hold(pl);
  },
};
