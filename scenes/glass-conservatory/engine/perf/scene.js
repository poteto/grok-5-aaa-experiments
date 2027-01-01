import { buffer } from '../gpu.js';
import { sub, len } from '../math.js';
import { bounds as geoBounds } from '../geometry.js';
import { chunkMesh, makeCull, cullObject, flatPlanes } from '../cull.js';
import { packVertices } from './vertex.js';
import { fastPackOn, scratchPack, fastVarying } from '../spd/load/pack.js';
import { drawCulled } from '../cull.js';
import { GpuScene } from './gpuscene.js';
import { valid } from './prepare.js';
import { PERF } from './config.js';
import { packOn, FORMAT, formatFits, withTail, ID_FORMAT, idFits, ID_INSTANCES, ID_ENTRIES } from './compact.js';
import { compact, dropScratch, varyingExtra } from './compact-pack.js';
import { isTranslucentMaterial } from '../pipelines.js';
import { DEFAULT_VERTEX } from '../shaders/materials.js';
import { SURFACE_WGSL } from '../shaders/surface.js';
import { CASTER_VS } from '../shadows/casters.js';
import { noteDeferred } from '../up/defer/defer.js';
import { bigTab } from '../spd/bigtab.js';

export function drawOne(p, o) {
  if (o.dlod) {
    const n = o.dlod.live(p);
    if (n >= 0) return n;
    if (o.dlodVb2) p.setVertexBuffer(1, o.dlodVb2);
  }
  p.setVertexBuffer(0, o.vb);
  p.setIndexBuffer(o.ib, 'uint32', o.ibOff || 0);
  return drawCulled(p, o);
}
export function drawWhole(p, o) {
  p.setBindGroup(2, o.instBG);
  if (o.dlodVb2) p.setVertexBuffer(1, o.dlodVb2);
  p.setVertexBuffer(0, o.vb);
  p.setIndexBuffer(o.ib, 'uint32', o.ibOff || 0);
  p.drawIndexed(o.indexCount, o.instCount);
}

function guardViews(r) {
  if (r._gsGuard) return;
  r._gsGuard = true;
  const main = r.render,
    alt = r.renderView;
  r.render = function (...a) {
    this._gsMain = true;
    try {
      return main.apply(this, a);
    } finally {
      this._gsMain = false;
    }
  };
  if (alt)
    r.renderView = function (...a) {
      const m = this._gsMain;
      this._gsMain = false;
      try {
        return alt.apply(this, a);
      } finally {
        this._gsMain = m;
      }
    };
}

let fits;
function mayPack(r, o, layer, inst, instCount, b) {
  if (
    !packOn(r) ||
    !PERF.gpuScene ||
    r.opts.prepass === false ||
    !r.fineCull ||
    (r.samples || 1) !== 1 ||
    !(r.opts.tune?.gpu ?? 1)
  )
    return false;
  const m = o.material;
  if (
    o.ownPipeline ||
    o.noCull ||
    o.bounds ||
    !m ||
    m.sceneCopy ||
    !o.geometry.normal ||
    instCount <= 0 ||
    instCount * 16 !== inst.length ||
    layer === 'glass' ||
    layer === 'water' ||
    layer === 'particle'
  )
    return false;
  if (!(fits ??= formatFits(SURFACE_WGSL, CASTER_VS))) return false;
  return (
    GpuScene.accepts({
      ...o,
      cull: true,
      visible: true,
      localBounds: b,
      instCount,
      indexCount: o.geometry.index.length,
      dynamic: !!(o.dynamic || o.dynamicShadow),
      pl: { pre: { cut: true } },
    }) && !/instances\s*\[/.test(r._srcOf(m))
  );
}

const packFor = (o, n, r) =>
  n > 1
    ? compact(o.geometry, { maxTable: 4096 }) || bigTab(r, o, isTranslucentMaterial(o.material))
    : compact(o.geometry, {});

let idOk;
function idFormatFor(r, o, C, n, K) {
  const m = o.material;
  if (
    !(r.opts.tune?.ids ?? PERF.pullIds) ||
    m.alphaTest != null ||
    /\bi\.(extra|iparams)\b/.test(m.shadeWgsl || '') ||
    n > ID_INSTANCES ||
    (n + C.tail.length / 16) * 4 >= ID_ENTRIES
  )
    return FORMAT;
  if (!(idOk ??= idFits(SURFACE_WGSL) && !/vExtra/.test(DEFAULT_VERTEX)) || !isTranslucentMaterial(m)) return FORMAT;
  if (!K) return FORMAT;
  let mask;
  if (fastPackOn) {
    mask = fastVarying(o.geometry.extra, K.index, 2);
    if (!(mask & (mask - 1))) mask |= fastVarying(o.geometry.extra, o.geometry.index, 2);
  } else mask = varyingExtra(o.geometry.extra, K.index) | varyingExtra(o.geometry.extra, o.geometry.index);
  if (mask & (mask - 1)) return FORMAT;
  new Float32Array(C.tail.buffer)[C.tail.length - 13] = mask ? 31 - Math.clz32(mask) : 0;
  return ID_FORMAT;
}

const rawGeom = (d, obj, chunked) => (own) => {
  const mk = (a) => {
      const b = buffer(d, a, GPUBufferUsage.STORAGE, obj.name + ':raw');
      own(b);
      return b;
    },
    g = obj.geometry;
  return [
    obj.vtail ? mk((fastPackOn && scratchPack(g)) || packVertices(g)) : obj.vb,
    obj.ibShared ? mk(chunked ? chunkMesh(g, obj.localBounds).index : g.index) : obj.ib,
  ];
};

export const sceneHost = {
  _visible(obj, planes) {
    if (!obj.visible) return false;
    if (obj.noCull) return true;
    const { center: c, radius: r } = obj.worldBounds;
    for (const p of planes) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
    return true;
  },
  visibleSet(planes) {
    const P = flatPlanes(planes);
    if (this._gsMain && this.gs === undefined) {
      this.gs = null;
      dropScratch();
      if (
        PERF.gpuScene &&
        this.opts.prepass !== false &&
        this.fineCull &&
        (this.samples || 1) === 1 &&
        (this.opts.tune?.gpu ?? 1)
      ) {
        try {
          const G = new GpuScene(this);
          if (!G.empty) {
            this.gs = G;
            this.features.unshift(G);
          }
        } catch (e) {
          console.warn('perf: GPU scene unavailable:', e);
          this.gs = null;
        }
      }
    }
    const G = this.gs;
    if (G && !this._gsMain) G.active = false;
    else if (G) {
      G.begin(P);
      if (G.active) {
        const out = [],
          noLeaf = this.skip?.leaf;
        for (const o of this.objects) {
          if (o.instCount <= 0 || !this._visible(o, planes)) continue;
          if (o.gs && o.cull) {
            if (!(noLeaf && o.pl.translucent)) o.gframe = G.frame;
          } else if (!o.cull || cullObject(this, o, P)) out.push(o);
        }
        return out;
      }
    }
    return this.objects.filter(
      (o) => o.instCount > 0 && this._visible(o, planes) && (!o.cull || cullObject(this, o, P)),
    );
  },
  addObject(o) {
    const d = this.device,
      g = o.geometry;
    if (!g.index.length) return null;
    const layer = this._layerOf(o);
    guardViews(this);
    const inst = o.instances || new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    const instCount = o.instanceCount ?? inst.length / 16;
    const prepped = o.perf && valid(o.perf, g, instCount) ? o.perf : null;
    const b = o.bounds || prepped?.bb || geoBounds(g);
    const pk = mayPack(this, o, layer, inst, instCount, b),
      C = pk ? packFor(o, instCount, this) : null;
    const vb = C
      ? buffer(d, C.data, GPUBufferUsage.VERTEX, o.name)
      : buffer(
          d,
          (fastPackOn && scratchPack(g)) || packVertices(g),
          GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | (o.soft ? GPUBufferUsage.COPY_DST : 0),
          o.name,
        );
    const vfmt = C ? idFormatFor(this, o, C, instCount, prepped) : null;
    const pl = o.ownPipeline
      ? {
          pipe: null,
          shadowPipe: null,
          folPipe: null,
          transparent: false,
          translucent: false,
          cutout: false,
          id: -1,
          sel: new Float32Array(4),
        }
      : this._getPipeline(o.material, layer, vfmt);
    const cullable =
      this.fineCull &&
      !o.noCull &&
      !o.bounds &&
      !pl.indexesInstances &&
      instCount * 16 === inst.length &&
      instCount > 0 &&
      layer !== 'particle';
    const chunks = cullable && instCount === 1 && !pl.transparent ? chunkMesh(g, b) : null;
    const ib = buffer(d, chunks ? chunks.index : g.index, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, o.name);
    const instBuf = buffer(
      d,
      C ? withTail(inst, C.tail) : inst,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      o.name + ':inst',
    );
    const mp = new Float32Array(36);
    mp.set(o.material.params || [], 0);
    if (o.material.params2) mp.set(o.material.params2, 16);
    mp.set(pl.sel, 32);
    const mbuf = buffer(d, mp, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const matBG = o.material.sceneCopy
      ? this.sceneCopy.bindGroup(mbuf)
      : d.createBindGroup({
          layout: this.matLayout,
          entries: [
            { binding: 0, resource: { buffer: mbuf } },
            { binding: 1, resource: (o.material.tex0 || this.whiteTex).createView() },
            { binding: 2, resource: (o.material.tex1 || this.whiteTex).createView() },
          ],
        });
    const instBG = d.createBindGroup({
      layout: this.instLayout,
      entries: [{ binding: 0, resource: { buffer: instBuf } }],
    });
    const obj = {
      ...o,
      layer,
      vb,
      ib,
      instBuf,
      instCount,
      instData: inst,
      indexCount: g.index.length,
      mbuf,
      matBG,
      instBG,
      localBounds: b,
      pl,
      castShadow: o.castShadow ?? (layer === 'opaque' || layer === 'cutout'),
      visible: true,
    };
    if (C) {
      obj.vtail = C.tail;
      if (pl.eng) noteDeferred(this, obj);
    }
    if (pk) obj.rawGeom = rawGeom(d, obj, !!chunks);
    obj.worldBounds = this._worldBounds(obj);
    obj.cull = cullable ? makeCull(this, obj, chunks) : null;
    obj.dynamic = !!(o.dynamic || o.dynamicShadow);
    this.objects.push(obj);
    return obj;
  },
  _worldBounds(obj) {
    const { center, radius } = obj.localBounds;
    let mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    const a = obj.instData;
    for (let i = 0; i < obj.instCount; i++) {
      const m = a.subarray(i * 16, i * 16 + 12);
      const c = [0, 1, 2].map(
        (r) => m[r * 4] * center[0] + m[r * 4 + 1] * center[1] + m[r * 4 + 2] * center[2] + m[r * 4 + 3],
      );
      const s = Math.sqrt(
        Math.max(
          m[0] ** 2 + m[4] ** 2 + m[8] ** 2,
          m[1] ** 2 + m[5] ** 2 + m[9] ** 2,
          m[2] ** 2 + m[6] ** 2 + m[10] ** 2,
        ),
      );
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], c[k] - radius * s);
        mx[k] = Math.max(mx[k], c[k] + radius * s);
      }
    }
    const c = mn.map((v, k) => (v + mx[k]) / 2);
    return { center: c, radius: len(sub(mx, c)) + (obj.boundsPad || 0.5) };
  },
  updateInstances(obj, arr, count) {
    obj.dynamic = true;
    obj.cull?.buf?.destroy();
    obj.cull = null;
    this.device.queue.writeBuffer(obj.instBuf, 0, arr, 0, (count ?? arr.length / 16) * 16);
    if (count != null) obj.instCount = count;
  },
  removeAll() {
    this.gs?.dispose(true);
    for (const o of this.objects) {
      o.vb.destroy();
      o.ib.destroy();
      o.instBuf.destroy();
      o.mbuf.destroy();
      o.cull?.buf?.destroy();
    }
    this.objects = [];
    this.shadowDirty = true;
  },
};
