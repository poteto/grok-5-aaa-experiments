import * as __L1 from './l1snap.js';
/*lockgeo*/ import { meshCull } from './lockgeo.js';
/*/lockgeo*/
import * as LODC from './lod_core.js';
import { GFORMATS, KIND } from './gbuf.js';
import { primeCompute } from './prime.js';
import { createIface } from './matwrap.js';
import { once, pixelPassesOn } from './preload.js';
import { resolvePass, OUT_ALL } from './resolve1.js';
import { chunkModel, cutChunks } from './chunks.js';
import { fitData, fitNow } from './matfit.js';
import { createCasterCache, trackDepthViews } from './castercache.js';
import { prepareModel, ATTR, ZONE_KINDS } from './mesh_geom.js';
import { commitSoft, uploadSoft } from './soft_draw.js';
import { createDeformer, updateDeformer } from './mesh_deform.js';
import * as CH from './chars_gpu.js';
import { GEO, resolveWgsl, UNPACK, OUT_A, OUT_B } from './mesh_wgsl.js';
import * as LODS from './lod_shared.js';
import * as LSG from './lod_soft_gpu.js';
import './lod_halves.js';
const NONE = 0xffffffff,
  XF = 24,
  INST = 16,
  PART = 16,
  SLOT = 256,
  SLOTS = 64;
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function grow(bytes) {
  const b = new ArrayBuffer(bytes);
  return { b, f: new Float32Array(b), u: new Uint32Array(b) };
}
function putX(f, o, m, k, a) {
  f[o] = m[k];
  f[o + 1] = m[k + 4];
  f[o + 2] = m[k + 8];
  f[o + 3] = m[k + 12] - a[0];
  f[o + 4] = m[k + 1];
  f[o + 5] = m[k + 5];
  f[o + 6] = m[k + 9];
  f[o + 7] = m[k + 13] - a[1];
  f[o + 8] = m[k + 2];
  f[o + 9] = m[k + 6];
  f[o + 10] = m[k + 10];
  f[o + 11] = m[k + 14] - a[2];
}
const det3 = (m, k) =>
  m[k] * (m[k + 5] * m[k + 10] - m[k + 9] * m[k + 6]) -
  m[k + 4] * (m[k + 1] * m[k + 10] - m[k + 9] * m[k + 2]) +
  m[k + 8] * (m[k + 1] * m[k + 6] - m[k + 5] * m[k + 2]);

function pick(ms, g, names, out) {
  if (!ms) {
    out.m = ID;
    out.k = 0;
    return out;
  }
  const e = ms[0];
  if (ms.length === undefined) {
    out.m = ms[names[g]] || ms.root || ID;
    out.k = 0;
  } else if (typeof e === 'number') {
    out.m = ms;
    out.k = ms.length >= (g + 1) * 16 ? g * 16 : 0;
  } else {
    out.m = ms[g] || e || ID;
    out.k = 0;
  }
  return out;
}
function sphereArg(s) {
  if (!s) return null;
  if (s.length >= 4) return s;
  if (s.length === 2) return [...s[0], s[1]];
  if (s.min && s.max)
    return [
      (s.min[0] + s.max[0]) / 2,
      (s.min[1] + s.max[1]) / 2,
      (s.min[2] + s.max[2]) / 2,
      Math.hypot(s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]) / 2,
    ];
  const c = s.center || s.centre || s.c || s.position,
    r = s.radius ?? s.r;
  return c && r != null ? [c[0], c[1], c[2], r] : null;
}

const PL = new Float64Array(24);
function planes(m) {
  let n = 0;
  for (let i = 0; i < 6; i++) {
    const r = i >> 1,
      s = i & 1 ? -1 : 1,
      v = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) v[c] = i === 4 ? m[c * 4 + 2] : m[c * 4 + 3] + s * m[c * 4 + r];
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l < 1e-9 || !Number.isFinite(l)) continue;
    for (let c = 0; c < 4; c++) PL[n * 4 + c] = v[c] / l;
    n++;
  }
  return n;
}
function inside(n, x, y, z, r) {
  for (let i = 0; i < n * 4; i += 4) if (PL[i] * x + PL[i + 1] * y + PL[i + 2] * z + PL[i + 3] < -r) return false;
  return true;
}

function meshPipelines(ctx, materials, link, hold = false, lean = false) {
  const { device } = ctx,
    options = ctx.options || {},
    SS = GPUShaderStage;
  const matEntries = (
    (materials.layoutEntries ? materials.layoutEntries({ base: 0, visibility: SS.COMPUTE }) : []) || []
  ).map((e) =>
    lean && !e.storageTexture && e.buffer?.type !== 'storage' ? { ...e, visibility: e.visibility | SS.FRAGMENT } : e,
  );
  const mk =
    link &&
    8 + matEntries.filter((e) => /storage/.test(e.buffer?.type || '')).length <=
      device.limits.maxStorageBuffersPerShaderStage;
  const extra = mk ? link.layout(14) : [];
  const chMat = materials.wgsl({ group: 1, base: 0, stage: 'compute' }),
    chBase = CH.constTables(resolveWgsl(createIface(), chMat, mk ? link.wgsl(2, 14) : '')),
    chMode = CH.resolveMode(),
    chCode = CH.patchResolve(chBase, chMat),
    code = chCode || chBase,
    chL = chCode ? CH.layoutEntries() : [];
  const lodCode = LODC.patchResolve(code);
  const key = 'mesh' + JSON.stringify([matEntries, extra, options.casterCull || 'none']) + lodCode;
  return once(device, key, make, hold);
  async function make() {
    const code = lodCode;
    async function shader(code, label) {
      const m = await (ctx.shader ? ctx.shader(code, label) : device.createShaderModule({ code, label }));
      return m;
    }
    const L = (entries, label) => device.createBindGroupLayout({ label, entries });
    const ro = (binding, visibility) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
    const un = (binding, visibility, dyn = false) => ({
      binding,
      visibility,
      buffer: { type: 'uniform', hasDynamicOffset: dyn },
    });
    const st = (n, binding) => ({
      binding,
      visibility: SS.COMPUTE,
      storageTexture: { access: 'write-only', format: GFORMATS[n] },
    });
    const g0L = L([un(0, SS.VERTEX | SS.COMPUTE | SS.FRAGMENT)], 'mesh frame');
    const sceneEntries = (v) => [0, 1, 2, 3, 4, 5].map((b) => ro(b, v)).concat(un(6, v));
    const vsL = L(sceneEntries(SS.VERTEX), 'mesh scene v');
    const viewL = L([un(0, SS.VERTEX, true), ro(1, SS.VERTEX)], 'mesh view');
    const m1L = L(matEntries, 'mesh materials');
    const visE = (b) => ({ binding: b, visibility: SS.COMPUTE, texture: { sampleType: 'uint' } });
    const rsL = L(
      [
        ...sceneEntries(SS.COMPUTE),
        ...chL,
        visE(7),
        { binding: 8, visibility: SS.COMPUTE, buffer: { type: 'storage' } },
        ...OUT_A.map((n, i) => st(n, 9 + i)),
        un(13, SS.COMPUTE),
        ...extra,
      ],
      'mesh resolve',
    );
    const upL = L([visE(0), ro(1, SS.COMPUTE), ...OUT_B.map((n, i) => st(n, 2 + i))], 'mesh unpack');
    const pl = (ls) => device.createPipelineLayout({ bindGroupLayouts: ls });
    const geoPL = pl([g0L, viewL, vsL]);
    const one =
      lean &&
      !link &&
      ctx.bare &&
      pixelPassesOn(device) &&
      ctx.config?.perfConfig?.onePass !== false &&
      globalThis.__cfg?.perfConfig?.onePass !== false
        ? !matEntries.some((e) => !(e.visibility & SS.FRAGMENT))
          ? resolvePass(device, code, [g0L, m1L], [...sceneEntries(SS.COMPUTE), ...chL, visE(7), un(13, SS.COMPUTE)])
          : null
        : null;
    const [gm, rm, um] = await Promise.all([
      shader(GEO, 'mesh geometry'),
      one ? null : shader(code, 'mesh materials'),
      one ? null : shader(UNPACK, 'mesh unpack'),
    ]);
    const geo = (cullMode) =>
      device.createRenderPipelineAsync({
        label: 'mesh vis ' + cullMode,
        layout: geoPL,
        vertex: { module: gm, entryPoint: 'mr_vs' },
        fragment: { module: gm, entryPoint: 'mr_fs', targets: [{ format: 'rg32uint' }] },
        primitive: { cullMode, frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      });
    const shadow = (c) =>
      device.createRenderPipelineAsync({
        label: 'mesh casters ' + c,
        layout: geoPL,
        vertex: { module: gm, entryPoint: 'mr_vsShadow' },
        primitive: { cullMode: options.casterCull || 'none', frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: c },
      });
    const comp = (layout, module, entryPoint) =>
      device.createComputePipelineAsync({ label: entryPoint, layout: pl(layout), compute: { module, entryPoint } });
    const later = (c) => (lean ? null : shadow(c));
    const pipes = Promise.all([
      geo('back'),
      geo('none'),
      shadow('less'),
      later('less-equal'),
      shadow('greater'),
      later('greater-equal'),
      ...(one
        ? ((q) => [q.then((x) => x[0]), q.then((x) => x[1])])(
            one.then((k) =>
              k
                ? [{ one: k }, null]
                : Promise.all([shader(code, 'mesh materials'), shader(UNPACK, 'mesh unpack')]).then(([a, b]) =>
                    Promise.all([comp([g0L, m1L, rsL], a, 'mr_resolve'), comp([upL], b, 'mr_unpack')]),
                  ),
            ),
          )
        : [comp([g0L, m1L, rsL], rm, 'mr_resolve'), comp([upL], um, 'mr_unpack')]),
    ]);
    pipes.catch(() => {});
    return {
      chMode,
      chOn: chL.length > 0,
      mk,
      g0L,
      vsL,
      viewL,
      m1L,
      rsL,
      upL,
      pipes,
      now: (c) =>
        device.createRenderPipeline({
          label: 'mesh casters ' + c,
          layout: geoPL,
          vertex: { module: gm, entryPoint: 'mr_vsShadow' },
          primitive: { cullMode: options.casterCull || 'none', frontFace: 'ccw' },
          depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: c },
        }),
    };
  }
}
/*                                                                   */
export const precompileMesh = (ctx) => meshPipelines(ctx, ctx.materials, null, true, !!ctx.lean);
export async function createMeshRenderer(ctx) {
  const { device, shared } = ctx,
    options = ctx.options || {};
  const Q = device.queue,
    BU = GPUBufferUsage;
  let materials = ctx.materials,
    ownMat = false;
  if (!materials) {
    materials = await (await import('./mat_simple.js')).createMaterials(ctx);
    ownMat = true;
  }
  const link = ctx.sceneMaterials || globalThis[Symbol.for('of.materialLinks')]?.get(materials) || null;
  const maxDraws = options.maxDraws || 8192;
  const culling = options.cull !== false,
    chunked = culling && !!options.lean && ctx.config?.perfConfig?.chunks !== false;
  const caching = chunked && ctx.config?.perfConfig?.casterCache !== false;
  if (caching) trackDepthViews();
  const cache = caching ? createCasterCache(device) : null;
  const { chMode, chOn, mk, g0L, vsL, viewL, m1L, rsL, upL, pipes, now } = await meshPipelines(
    ctx,
    materials,
    link,
    false,
    !!options.lean,
  );
  let chars = null;
  const chBind = () => (!chOn ? [] : chars ? chars.bind() : CH.emptyBind(device));
  const g0 = device.createBindGroup({ layout: g0L, entries: [{ binding: 0, resource: { buffer: shared.frameBuf } }] });
  const m1 = device.createBindGroup({
    layout: m1L,
    entries: (materials.bindEntries ? materials.bindEntries({ base: 0 }) : []) || [],
  });
  let pBack, pNone, pRes, pUnpack;
  const casters = {};
  const built = pipes.then(([a, b, c, d, e, f, g, h]) => {
    pBack = a;
    pNone = b;
    pRes = g;
    pUnpack = h;
    Object.assign(casters, { less: c, 'less-equal': d, greater: e, 'greater-equal': f });
  });
  if (options.lean && !mk)
    Promise.all([built, materials.ready ?? materials.kit?.ready]).then(
      () => pRes.one || primeCompute(device, pRes, [g0, m1]),
      () => {},
    );
  if (options.deferPipelines) built.catch(() => {});
  else {
    fitNow(device);
    await built;
  }
  const assets = [],
    deformers = [],
    partsTable = [];
  let scene = null,
    batches = [];
  function addModel(model, opts = {}) {
    const g = prepareModel(model, opts || {}, materials, options);
    const a = {
      index: assets.length,
      groups: g.groups,
      parts: g.outParts.map((p) => ({ id: p.id, name: p.name, role: p.role, group: p.group, globalId: 0 })),
      g,
      committed: false,
      triangles: g.ranges.reduce((s, r) => s + (r.count / 3) * r.copies, 0),
    };
    a.asset = a;
    assets.push(a);
    return a;
  }
  function addDeformer(d) {
    const ch0 = d.charHandle || (d.softGeom && CH.softHandle(d, () => createDeformer(d, materials, deformers.length)));
    const h = ch0 ? Object.assign(ch0, { index: deformers.length }) : createDeformer(d, materials, deformers.length);
    Object.assign(h, { committed: false });
    deformers.push(h);
    return h;
  }
  function buf(label, size, usage, data) {
    const lim = usage & BU.STORAGE ? device.limits.maxStorageBufferBindingSize : device.limits.maxBufferSize;
    if (size > lim)
      throw new Error(
        `mesh: ${label} needs ${size} bytes, over the device limit ${lim}; request a higher maxStorageBufferBindingSize`,
      );
    const b = device.createBuffer({
      label: 'mesh ' + label,
      size: Math.max(256, Math.ceil(size / 16) * 16),
      usage: usage | BU.COPY_DST,
      mappedAtCreation: !!data,
    });
    if (data) fitData(device, label, data);
    if (data) {
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      b.unmap();
    }
    return b;
  }
  function commit() {
    if (scene) {
      for (const b of scene.all) b.destroy();
      cache?.clear();
    }
    partsTable.length = 0;
    batches = [];
    const lodR = LODC.reserve(assets);
    let nV = 0,
      nI = 0,
      nP = 0,
      nZ = 0,
      nC = 0,
      nL = 0;
    for (const a of assets) {
      const g = a.g;
      a.v0 = nV;
      a.i0 = nI;
      a.p0 = nP;
      a.z0 = nZ;
      nV += g.nV;
      nI += g.idx.length;
      nP += g.outParts.length;
      nZ += g.zones.length;
      for (const p of g.outParts) nL += p.zones.length;
      for (const r of g.ranges) if (r.set >= 0) nC += r.copies;
    }
    const lodV0 = nV;
    nV += lodR.v;
    const defBase = nV;
    for (const h of deformers) {
      if (h.ch) continue;
      h.v0 = nV;
      h.i0 = nI;
      h.p0 = nP++;
      nV += h.nV;
      nI += h.idx.length;
    }
    const chP0 = nP;
    for (const h of deformers) {
      if (!h.ch) continue;
      h.v0 = nV;
      h.i0 = nI;
      h.p0 = nP;
      nP += h.charParts.length;
      nV += h.nV;
      nI += h.idx.length;
    }
    if (chunked)
      for (const a of assets) {
        if (a.ch === undefined) a.ch = a.g.ch !== undefined ? a.g.ch : chunkModel(a.g);
        if (a.ch) {
          a.c0 = nI;
          nI += a.ch.idx.length;
          for (const c of a.cuts || []) {
            if (c.ch === undefined) c.ch = cutChunks(a.ch, a.g.idx.subarray(0, a.g.ranges[0].count), c.idx);
            if (c.ch) {
              c.c0 = nI;
              nI += c.ch.idx.length;
            }
          }
        }
      }
    const lodI0 = nI;
    nI += lodR.i;
    const lsg = LSG.reserve(device, deformers, nV, nI, defBase, chars);
    nV += lsg.v;
    nI += lsg.i;
    const pos = new Float32Array(nV * 3),
      attr = new Uint32Array(nV * ATTR),
      idx = new Uint32Array(nI);
    const zTab = nP * 4,
      cTab = zTab + nZ * 3,
      lTab = cTab + nC * 3;
    const xTab = lTab + Math.ceil(nL / 4),
      chTab = xTab + nP * 3 + 1,
      T = grow((chTab + (chars ? chars.rows() : 0)) * 16),
      zero = [0, 0, 0];
    if (chars) chars.fill(T, chTab);
    let lc = 0,
      cc = 0;
    const putPart = (p, pi, z0) => {
      const o = pi * PART,
        { f, u } = T;
      f[o] = p.tint[0];
      f[o + 1] = p.tint[1];
      f[o + 2] = p.tint[2];
      u[o + 3] = p.finishId;
      f[o + 4] = p.emit[0];
      f[o + 5] = p.emit[1];
      f[o + 6] = p.emit[2];
      u[o + 7] = (p.roleId & 255) | (p.flags << 8);
      f[o + 8] = p.age;
      f[o + 9] = p.contact;
      f[o + 10] = p.seed;
      u[o + 11] = ((lc << 8) | p.zones.length) >>> 0;
      u[o + 12] = p.local;
      u[o + 13] = p.groupIndex;
      const us = typeof p.user === 'number' ? [p.user, 0] : p.user || [0, 0];
      u[o + 14] = us[0] >>> 0;
      u[o + 15] = us[1] >>> 0;
      const e = (xTab + pi * 3) * 4;
      if (p.color) f.set(p.color, e);
      f[e + 4] = p.layoutScale || 1;
      u[e + 5] = p.batch || 0;
      f[e + 6] = p.batch ? ((Math.imul(p.batch, 2654435761) >>> 8) & 0xffffff) / 16777216 : p.seed;
      if (p.extra) for (let k = 0; k < Math.min(4, p.extra.length); k++) f[e + 8 + k] = p.extra[k];
      for (const z of p.zones) u[lTab * 4 + lc++] = z0 + z;
    };
    const addBatch = (first, count) => {
      batches.push({ first, count });
      return batches.length - 1;
    };
    for (const a of assets) {
      const g = a.g;
      pos.set(g.P, a.v0 * 3);
      attr.set(g.attr, a.v0 * ATTR);
      for (let i = 0; i < g.nV; i++) attr[(a.v0 + i) * ATTR + 4] += a.p0;
      for (let i = 0; i < g.idx.length; i++) idx[a.i0 + i] = g.idx[i] + a.v0;
      if (a.ch)
        for (const c of [a, ...(a.cuts || [])]) {
          if (!c.ch) continue;
          const X = c.ch.idx;
          for (let i = 0; i < X.length; i++) idx[c.c0 + i] = X[i] + a.v0;
        }
      g.outParts.forEach((p, i) => {
        putPart(p, a.p0 + i, a.z0);
        a.parts[i].globalId = a.p0 + i + 1;
        partsTable.push({ asset: a, ...a.parts[i] });
      });
      g.zones.forEach((z, i) => {
        const o = (zTab + (a.z0 + i) * 3) * 4;
        T.f.set([z.center[0], z.center[1], z.center[2], z.radius], o);
        if (z.dir) {
          const l = Math.hypot(...z.dir) || 1;
          T.f.set([z.dir[0] / l, z.dir[1] / l, z.dir[2] / l, z.cone ?? Math.PI], o + 4);
        }
        T.f[o + 8] = z.strength ?? 1;
        T.u[o + 9] = ZONE_KINDS[z.kind];
      });
      a.r = g.ranges.map((r) => {
        const R = { ...r, batch: addBatch(a.i0 + r.start, r.count), c0: NONE, mirror: false };
        if (r.set >= 0) {
          R.c0 = cc;
          for (let c = 0; c < r.copies; c++) {
            putX(T.f, (cTab + cc * 3) * 4, r.matrices, c * 16, zero);
            if (det3(r.matrices, c * 16) < 0) R.mirror = true;
            cc++;
          }
        }
        return R;
      });
      a.committed = true;
    }
    for (const h of deformers) {
      if (h.ch) {
        h.charParts.forEach((p, i) => {
          putPart(p, h.p0 + i, 0);
          partsTable.push({ deformer: h, id: p.id, name: p.id, globalId: h.p0 + i + 1 });
        });
        const pb = h.ch.asset ? h.ch.asset.p0 : h.p0;
        for (let i = 0; i < h.nV; i++) h.au[i * ATTR + 4] = pb + h.ch.C.owner[i];
        attr.set(h.au, h.v0 * ATTR);
        pos.set(h.pos, h.v0 * 3);
        for (let i = 0; i < h.idx.length; i++) idx[h.i0 + i] = h.idx[i] + h.v0;
        h.batch = addBatch(h.i0, h.indexCount);
        h.committed = true;
        continue;
      }
      putPart(h.part, h.p0, 0);
      partsTable.push({ deformer: h, id: h.id, name: h.id, globalId: h.p0 + 1 });
      if (h.soft?.asset) commitSoft(h);
      else for (let i = 0; i < h.nV; i++) h.au[i * ATTR + 4] = h.p0;
      attr.set(h.au, h.v0 * ATTR);
      for (let i = 0; i < h.idx.length; i++) idx[h.i0 + i] = h.idx[i] + h.v0;
      h.gidx = new Uint32Array(h.idx.length);
      h.batch = addBatch(h.i0, 0);
      h.committed = true;
      h.dirty = h.visible;
      h.idirty = h.dirty;
    }
    LODC.fill(pos, attr, idx, lodV0, lodI0, addBatch, batches);
    const S = BU.STORAGE;
    const soft = deformers.some((h) => h.soft);
    const cfg = buf(
      'cfg',
      32,
      BU.UNIFORM,
      new Uint32Array([defBase, zTab, cTab, lTab, xTab, nV - defBase, chars ? chTab : 0, chP0]),
    );
    const bs = [
      buf('pos', pos.byteLength, S, pos),
      buf('attr', attr.byteLength, S, attr),
      buf('idx', idx.byteLength, S | BU.INDEX, idx),
      buf('tables', T.b.byteLength, S, T.u),
    ];
    const prev = buf('prev', (nV - defBase) * (lsg.trim ? 32 : chars ? 64 : soft ? 32 : 16), S);
    for (const h of deformers)
      if (h.soft?.rest) {
        const r = new Float32Array(h.nV * 4);
        {
          const S = h.soft.rest;
          if (S.length >= h.nV * 3)
            for (let i = 0; i < h.nV; i++) {
              r[i * 4] = S[i * 3];
              r[i * 4 + 1] = S[i * 3 + 1];
              r[i * 4 + 2] = S[i * 3 + 2];
            }
          else for (let i = 0; i < h.nV; i++) r.set(S.subarray(i * 3, i * 3 + 3), i * 4);
        }
        if (r.length) Q.writeBuffer(prev, (nV - defBase + h.v0 - defBase) * 16, r);
        globalThis.__mf?.(r);
      }
    scene = { bs, prev, cfg, defBase, all: [...bs, prev, cfg] };
    /*lockgeo*/ lgC?.commit(bs[2], cfg);
    /*/lockgeo*/ if (chars) chars.commit(scene, nV - defBase);
    for (const h of deformers) h.lodBatch = h.lodShadow ? addBatch(h.i0, 0) : -1;
    LODS.LOD.scene = scene;
    LODS.LOD.device = device;
    LSG.commit({ device, scene, deformers, batches, attr, pos, chars: !!chars && !lsg.trim, casts: true });
    globalThis.__mf?.(pos, attr, idx);
    dirty = true;
    dropBinds();
  }
  let list = [],
    frame = null,
    dirty = true,
    anchor = [0, 0, 0];
  let F = grow(Math.max(1 << 20, maxDraws * 400)),
    FR = null;
  let items = 0,
    itInst = new Uint32Array(0),
    itBatch = null,
    itSph = null,
    itFlags = null,
    itRoot = null,
    itCh = [],
    itStill = [],
    sig = new Float64Array(0);
  let retired = [];
  const retire = (b) => {
    if (b) retired.push(b);
  };
  /*lever*/ const __lv = createLever(device, shared, g0L);
  /*/lever*/ function dropBinds() {
    vsG = null;
    rsG = null;
  }
  let vsG = null,
    rsG = null,
    upG = null,
    T = null,
    W = 0,
    H = 0,
    vis = null,
    visV = null,
    tmp = null;
  /*save*/ const svR = ctx.bare ? createReuse(device, ctx.config) : null; /*/save*/
  const offB = buf('off', 16, BU.UNIFORM);
  const need = (words) => {
    if (words * 4 <= F.b.byteLength) return;
    const N = grow(Math.ceil(words * 4 * 1.5));
    N.u.set(F.u);
    F = N;
  };
  const sA = { m: ID, k: 0 },
    sB = { m: ID, k: 0 };
  function build() {
    dirty = false;
    if (!scene) return;
    if (frame)
      anchor = cache
        ? [0, 1, 2].map((k) => Math.round(frame.camera.position[k] / 256) * 256)
        : [frame.camera.position[0], frame.camera.position[1], frame.camera.position[2]];
    let words = 4,
      nIt = 0;
    for (const d of list) {
      const a = d.asset;
      if (!a || !a.committed || assets[a.index] !== a) continue;
      let c = 0;
      for (const r of a.r) c += r.copies;
      nIt += c;
      words += a.groups.length * XF + c * INST + (d.hidden && d.hidden.size !== 0 ? (a.parts.length >> 5) + 8 : 0);
    }
    for (const h of deformers)
      if (h.visible && h.committed) {
        nIt++;
        words += XF + INST;
      }
    need(words + 64 + LODC.tableWords());
    if (itInst.length < nIt) {
      const n = Math.ceil(nIt * 1.5);
      itInst = new Uint32Array(n);
      itBatch = new Uint32Array(n);
      itSph = new Float32Array(n * 4);
      itFlags = new Uint8Array(n);
      itRoot = new Uint32Array(n);
    }
    const f = F.f,
      u = F.u;
    let o = 0,
      root = 0;
    items = 0;
    const sg = [];
    const addItem = (batch, flags, s, ch = null, still = null) => {
      itCh[items] = ch;
      itStill[items] = still;
      itInst[items] = o >> 2;
      itBatch[items] = batch;
      itFlags[items] = flags;
      itRoot[items] = root;
      itSph.set(s, items * 4);
      items++;
    };
    const sph = [0, 0, 0, 0];
    for (const d of list) {
      const a = d.asset;
      if (!a || !a.committed || assets[a.index] !== a || d.visible === false) continue;
      root++;
      const g = a.g,
        ng = a.groups.length,
        xf = o,
        prev = d.prev || d.matrices;
      let mirror = false;
      let x0 = 1e30,
        y0 = 1e30,
        z0 = 1e30,
        x1 = -1e30,
        y1 = -1e30,
        z1 = -1e30;
      for (let k = 0; k < ng; k++) {
        pick(d.matrices, k, a.groups, sA);
        pick(prev, k, a.groups, sB);
        putX(f, o, sA.m, sA.k, anchor);
        putX(f, o + 12, sB.m, sB.k, anchor);
        if (!mirror && det3(sA.m, sA.k) < 0) mirror = true;
        const s = (a.lod ? a.lod.spheres : g.spheres)[k];
        if (s) {
          const x = f[o] * s[0] + f[o + 1] * s[1] + f[o + 2] * s[2] + f[o + 3],
            y = f[o + 4] * s[0] + f[o + 5] * s[1] + f[o + 6] * s[2] + f[o + 7],
            z = f[o + 8] * s[0] + f[o + 9] * s[1] + f[o + 10] * s[2] + f[o + 11];
          const sc = Math.sqrt(
              Math.max(
                f[o] ** 2 + f[o + 4] ** 2 + f[o + 8] ** 2,
                f[o + 1] ** 2 + f[o + 5] ** 2 + f[o + 9] ** 2,
                f[o + 2] ** 2 + f[o + 6] ** 2 + f[o + 10] ** 2,
              ),
            ),
            r = s[3] * sc;
          if (x - r < x0) x0 = x - r;
          if (y - r < y0) y0 = y - r;
          if (z - r < z0) z0 = z - r;
          if (x + r > x1) x1 = x + r;
          if (y + r > y1) y1 = y + r;
          if (z + r > z1) z1 = z + r;
        }
        o += XF;
      }
      sph[0] = (x0 + x1) / 2;
      sph[1] = (y0 + y1) / 2;
      sph[2] = (z0 + z1) / 2;
      sph[3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.01;
      const cs = sphereArg(
        d.sphere || d.cullingSphere || d.cullSphere || d.bounds || (typeof d.cull === 'object' ? d.cull : null),
      );
      if (cs) {
        sph[0] = cs[0] - anchor[0];
        sph[1] = cs[1] - anchor[1];
        sph[2] = cs[2] - anchor[2];
        sph[3] = cs[3];
      }
      let mask = NONE;
      if (d.hidden && (d.hidden.size || d.hidden.length)) {
        const nw = Math.ceil(a.parts.length / 128) * 4;
        u.fill(0, o, o + nw);
        let any = false;
        for (const id of d.hidden) {
          const l = g.byId.get(id);
          if (l !== undefined) {
            u[o + (l >> 5)] |= 1 << (l & 31);
            any = true;
          }
        }
        if (any) {
          mask = o >> 2;
          o += nw;
        }
      }
      const kind = d.kind || KIND.static,
        moving = d.dynamic === undefined || d.dynamic === null ? kind === KIND.moving : !!d.dynamic;
      const tint = d.tint || [1, 1, 1];
      const cha =
        d.lodBatch !== undefined
          ? chunked && !cs && d.lodCh
            ? d.lodCh
            : null
          : !a.ch || cs
            ? null
            : d.cut
              ? d.cut.ch
                ? d.cut
                : null
              : a;
      let still = cache && d.still && !cs && d.castShadow !== false ? d.still : null;
      if (still && !cha && !still.every(Boolean)) still = null;
      if (still) {
        if (d.lodVer) sg.push(d.lodVer);
        sg.push(d.cut ? d.cut.batch : -1, a.index, d.hidden ? d.hidden.size || 0 : -1, still.length);
        if (d.hidden) for (const h of d.hidden) sg.push(typeof h === 'number' ? h : (g.byId.get(h) ?? -1));
        for (let k = 0; k < ng; k++) {
          sg.push(still[k] ? 1 : 0);
          if (still[k]) for (let q = 0; q < 12; q++) sg.push(f[xf + k * XF + q]);
        }
      }
      for (const r of a.r) {
        const two = g.doubleSided || mirror || r.mirror,
          fl = (two ? 1 : 0) | (moving ? 2 : 0) | (d.castShadow === false ? 0 : 4);
        for (let c = 0; c < r.copies; c++) {
          addItem(
            d.lodBatch !== undefined && r.set < 0 ? d.lodBatch : r.batch,
            fl,
            sph,
            cha && r.set < 0 ? { a: cha, xf } : null,
            still,
          );
          u[o] = xf >> 2;
          u[o + 1] = r.c0 === NONE ? NONE : r.c0 + c;
          u[o + 2] = mask;
          u[o + 3] = kind | (two ? 256 : 0);
          u[o + 4] = d.mover || 0;
          u[o + 5] = d.inst || 0;
          f[o + 6] = d.seed || 0;
          f[o + 8] = tint[0];
          f[o + 9] = tint[1];
          f[o + 10] = tint[2];
          f[o + 11] = d.emit ?? 1;
          f[o + 12] = d.kelvin || 0;
          f[o + 13] = d.react || 0;
          f[o + 14] = r.c0 === NONE ? 0 : (c + 1) * 0.7548777;
          f[o + 15] = 0;
          o += INST;
        }
      }
    }
    for (const h of deformers) {
      if (!h.committed || !h.visible) continue;
      if (h.dirty) {
        if (h.soft?.span) uploadSoft(Q, scene, h);
        else {
          Q.writeBuffer(scene.bs[0], h.v0 * 12, h.pos);
          Q.writeBuffer(scene.bs[1], h.v0 * ATTR * 4, h.au);
          Q.writeBuffer(scene.prev, (h.v0 - scene.defBase) * 16, h.prev);
        }
        if (h.idirty) {
          for (let i = 0; i < h.indexCount; i++) h.gidx[i] = h.idx[i] + h.v0;
          Q.writeBuffer(scene.bs[2], h.i0 * 4, h.gidx, 0, h.indexCount);
          h.idirty = false;
        }
        h.dirty = false;
      }
      batches[h.batch].count = h.indexCount;
      if (h.lodBatch >= 0) {
        const q = batches[h.lodBatch];
        q.first = h.lodShadow?.first ?? h.i0;
        q.count = h.lodShadow?.count ?? h.indexCount;
        batches[h.batch].lodAlt = h.lodBatch;
      }
      const sf = h.soft,
        L = sf?.look,
        m = sf ? sf.M : ID.slice();
      if (!sf) {
        m[12] = h.anchor[0];
        m[13] = h.anchor[1];
        m[14] = h.anchor[2];
      }
      const xf = o;
      putX(f, o, m, 0, anchor);
      putX(f, o + 12, m, 0, anchor);
      o += XF;
      root++;
      const d = h.desc,
        two = h.doubleSided;
      addItem(h.batch, (two ? 1 : 0) | 2 | (h.castShadow ? 4 : 0) | (h.ch?.shadow === 'fine' ? 12 : 0), [
        h.sphere[0] - anchor[0],
        h.sphere[1] - anchor[1],
        h.sphere[2] - anchor[2],
        h.sphere[3],
      ]);
      u.fill(0, o, o + INST);
      u[o] = xf >> 2;
      u[o + 1] = NONE;
      u[o + 2] = NONE;
      u[o + 3] = KIND.deform | 512 | (two ? 256 : 0);
      u[o + 4] = d.mover || 0;
      u[o + 5] = d.inst || 0;
      f[o + 8] = f[o + 9] = f[o + 10] = 1;
      f[o + 11] = d.gain ?? 1;
      f[o + 12] = d.kelvin || 0;
      f[o + 13] = h.react || 0;
      if (sf) {
        if (sf.rest) u[o + 3] |= 1024;
        if (h.ch && !h.ch.exact) {
          u[o + 3] |= 2048;
          f[o + 15] = h.ch.who;
        }
        if (sf.temp) f[o + 12] = sf.temp;
        if (L) {
          u[o + 3] = (u[o + 3] & ~255) | L.kind;
          u[o + 4] = L.mover;
          u[o + 5] = L.inst;
          f[o + 6] = L.seed || 0;
          if (L.tint) f.set(L.tint, o + 8);
          f[o + 11] = L.emit ?? 1;
          f[o + 12] = sf.temp || L.kelvin || 0;
        }
      }
      o += INST;
    }
    o = LODC.writeTable(u, o);
    sig = Float64Array.from(sg);
    if (!FR || consumed || FR.size < F.b.byteLength) {
      retire(FR);
      FR = buf('frame', F.b.byteLength, BU.STORAGE);
      dropBinds();
    }
    if (o) Q.writeBuffer(FR, 0, u, 0, o);
    consumed = false;
  }
  let consumed = false;
  let pool = null;
  function newPool() {
    if (pool) {
      retire(pool.u);
      retire(pool.l);
    }
    const cap = Math.max(4096, Math.ceil(items * 8)),
      u = buf('views', SLOT * SLOTS, BU.UNIFORM),
      l = buf('lists', cap * 4, BU.STORAGE);
    pool = {
      u,
      l,
      cap,
      slot: 0,
      used: 0,
      g: device.createBindGroup({
        layout: viewL,
        entries: [
          { binding: 0, resource: { buffer: u, size: 80 } },
          { binding: 1, resource: { buffer: l } },
        ],
      }),
    };
  }
  const count = { arr: new Uint32Array(0) },
    vd = new Float32Array(20);
  let scratch = new Uint32Array(0);
  function collect(vp, origin, which, sel = 0) {
    if (!pool || pool.slot >= SLOTS || pool.used + items > pool.cap) newPool();
    const ox = anchor[0] - origin[0],
      oy = anchor[1] - origin[1],
      oz = anchor[2] - origin[2];
    const np = culling ? planes(vp) : 0,
      nb = batches.length * 2;
    if (count.arr.length < nb * 2) count.arr = new Uint32Array(nb * 2);
    if (scratch.length < items) {
      scratch = new Uint32Array(items * 2);
      keys = new Int32Array(items * 2);
    }
    const C = count.arr;
    C.fill(0, 0, nb);
    let n = 0,
      roots = 0,
      last = -1;
    const part = [];
    for (let i = 0; i < items; i++) {
      const fl = itFlags[i];
      keys[i] = -1;
      if (which && (!(fl & 4) || (which === 1 && fl & 2) || (which === 2 && (!(fl & 2) || fl & 8)))) continue;
      const s = i * 4;
      if (!inside(np, itSph[s] + ox, itSph[s + 1] + oy, itSph[s + 2] + oz, itSph[s + 3])) continue;
      if (sel && !itCh[i] && (sel === 1) !== !!itStill[i]) continue;
      if (which && itCh[i] && (np || sel)) {
        part.push(i);
        n++;
        if (itRoot[i] !== last) {
          roots++;
          last = itRoot[i];
        }
        continue;
      }
      const k =
        (which && batches[itBatch[i]].lodAlt >= 0 ? batches[itBatch[i]].lodAlt : itBatch[i]) +
        (fl & 1 ? batches.length : 0);
      keys[i] = k;
      C[k]++;
      n++;
      if (itRoot[i] !== last) {
        roots++;
        last = itRoot[i];
      }
    }
    const calls = [];
    let at = 0,
      tris = 0;
    for (let side = 0; side < 2; side++)
      for (let b = 0; b < batches.length; b++) {
        const k = b + side * batches.length,
          c = C[k];
        if (!c) continue;
        C[nb + k] = at;
        calls.push({ b: batches[b], first: pool.used + at, n: c, side });
        at += c;
        tris += (batches[b].count / 3) * c;
      }
    for (let i = 0; i < items; i++) if (keys[i] >= 0) scratch[C[nb + keys[i]]++] = itInst[i];
    if (!which) tris += LODC.extraDraws?.(calls) || 0;
    for (const i of part) {
      const { a, xf } = itCh[i],
        f = F.f,
        first = pool.used + at;
      scratch[at++] = itInst[i];
      let run = null;
      for (const c of a.ch.chunks) {
        if (sel && (sel === 1) !== !!itStill[i]?.[c.g]) continue;
        const o = xf + c.g * XF,
          b = c.box,
          cx = (b[0] + b[3]) / 2,
          cy = (b[1] + b[4]) / 2,
          cz = (b[2] + b[5]) / 2,
          hx = (b[3] - b[0]) / 2,
          hy = (b[4] - b[1]) / 2,
          hz = (b[5] - b[2]) / 2;
        const x = f[o] * cx + f[o + 1] * cy + f[o + 2] * cz + f[o + 3] + ox,
          y = f[o + 4] * cx + f[o + 5] * cy + f[o + 6] * cz + f[o + 7] + oy,
          z = f[o + 8] * cx + f[o + 9] * cy + f[o + 10] * cz + f[o + 11] + oz;
        const ex = Math.abs(f[o]) * hx + Math.abs(f[o + 1]) * hy + Math.abs(f[o + 2]) * hz,
          ey = Math.abs(f[o + 4]) * hx + Math.abs(f[o + 5]) * hy + Math.abs(f[o + 6]) * hz,
          ez = Math.abs(f[o + 8]) * hx + Math.abs(f[o + 9]) * hy + Math.abs(f[o + 10]) * hz;
        let vis = true;
        for (let p = 0; p < np * 4; p += 4)
          if (
            PL[p] * x + PL[p + 1] * y + PL[p + 2] * z + PL[p + 3] <
            -(Math.abs(PL[p]) * ex + Math.abs(PL[p + 1]) * ey + Math.abs(PL[p + 2]) * ez) - 0.05
          ) {
            vis = false;
            break;
          }
        if (!vis) continue;
        tris += c.count / 3;
        if (run && run.b.first + run.b.count === a.c0 + c.start) run.b.count += c.count;
        else calls.push((run = { b: { first: a.c0 + c.start, count: c.count }, first, n: 1, side: 1 }));
      }
    }
    const slot = pool.slot++ * SLOT;
    vd.set(vp.length === 16 ? vp : Array.prototype.slice.call(vp, 0, 16));
    vd[16] = ox;
    vd[17] = oy;
    vd[18] = oz;
    Q.writeBuffer(pool.u, slot, vd);
    if (n) Q.writeBuffer(pool.l, pool.used * 4, scratch, 0, n);
    pool.used += n;
    consumed = true;
    /*lockgeo*/ if (lgC && !which) return { calls, g: pool.g, slot, tris, roots, lg0: pool.used - n, lg: null };
    /*/lockgeo*/ return { calls, g: pool.g, slot, tris, roots };
  }
  let keys = new Int32Array(0);
  const sceneBind = () =>
    [...scene.bs, FR, scene.prev]
      .map((b, binding) => ({ binding, resource: { buffer: b } }))
      .concat({ binding: 6, resource: { buffer: scene.cfg } });
  const view = (k) => (T.views && T.views[k]) || (own[k] ||= T[k].createView());
  let own = {};
  let st_ = { triangles: 0, draws: 0, instances: 0 };
  const extra = { casterDraws: 0, casterTriangles: 0 };
  function drawAll(pass, V, pipe, indexed) {
    pass.setBindGroup(0, g0);
    pass.setBindGroup(1, V.g, [V.slot]);
    pass.setBindGroup(2, vsG);
    if (indexed) pass.setIndexBuffer(scene.bs[2], 'uint32');
    let cur = null;
    for (const c of V.calls) {
      if (!c.b.count) continue;
      const p = pipe(c);
      if (p !== cur) {
        pass.setPipeline(p);
        cur = p;
      }
      if (indexed) pass.drawIndexed(c.b.count, c.n, c.b.first, 0, c.first);
      else pass.draw(c.b.count, c.n, c.b.first, c.first);
    }
  }
  function prepare() {
    if (dirty) build();
    if (scene && !vsG) vsG = device.createBindGroup({ layout: vsL, entries: sceneBind() });
  }
  function endCycle() {
    if (!cycleDone) return;
    cycleDone = false;
    if (pool) {
      pool.slot = 0;
      pool.used = 0;
    }
    const old = aged;
    aged = retired;
    retired = [];
    if (old.length)
      Q.onSubmittedWorkDone().then(
        () => old.forEach((b) => b.destroy()),
        () => {},
      );
    consumed = false;
  }
  let cycleDone = false,
    aged = [];
  /*lockgeo*/ let lgC = null;
  /*/lockgeo*/
  const free = () => {
    /*save*/ svR?.dispose();
    /*/save*/ if (vis) vis.destroy();
    if (tmp) tmp.destroy();
    rsG = upG = null;
    own = {};
  };
  /*lockgeo*/ lgC = meshCull(
    {
      device,
      collect: (vp, o) => collect(vp, o, 0),
      draw: (p, V) => drawAll(p, V, (c) => (c.side ? pNone : pBack), false),
      bind: (p, V) => {
        p.setBindGroup(0, g0);
        p.setBindGroup(1, V.g, [V.slot]);
        p.setBindGroup(2, vsG);
      },
      pipe: (side) => (side ? pNone : pBack),
      prepare: (enc) => {
        if (chars && frame) chars.frame(enc, frame.camera.position);
        prepare();
      },
      done: () => {
        cycleDone = true;
      },
      slot: (V, c) => scratch[c.first - V.lg0],
      frame: () => F,
      anchor: () => anchor,
      batches: () => batches,
    },
    ctx.config,
  );
  /*/lockgeo*/ if (link) await link.ready;
  /*dfo*/ if (!(svR && options.deferPipelines)) /*/dfo*/ /*save*/ if (svR) await svR.ready; /*/save*/
  return {
    setChars(c) {
      chars = c;
      c.patched = chOn;
    },
    charMaterials: materials,
    charMode: chMode,
    addModel,
    addDeformer,
    commit: options.deferPipelines
      ? () => {
          commit();
          const w = LSG.pending();
          /*dfo*/ if (svR?.ready) return Promise.all([built, w, svR.ready]).then((r) => r[0]);
          /*/dfo*/ return w ? Promise.all([built, w]).then((r) => r[0]) : built;
        }
      : () => {
          commit();
          return LSG.pending();
        },
    parts: partsTable,
    resize(w, h, targets) {
      /*lever*/ __lv.dispose(); /*/lever*/
      free();
      W = w;
      H = h;
      T = targets;
      link?.resize(targets);
      vis = device.createTexture({
        label: 'mesh vis',
        size: [w, h],
        format: 'rg32uint',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      visV = vis.createView();
      tmp = null;
    },
    setDraws(l) {
      list = l || [];
      dirty = true;
      endCycle();
    },
    setDeformer(h, points, prevPoints, frames, dyn, visible = true) {
      if (typeof h === 'number') h = deformers[h];
      if (typeof dyn === 'boolean' && h) {
        visible = dyn;
        dyn = null;
      }
      if (h) {
        updateDeformer(h, points, prevPoints, frames, dyn, visible);
        dirty = true;
      }
    },
    setFrame(f) {
      endCycle();
      frame = f;
      LODS.setFrame(f);
      if (!T && f.targets) this.resize(f.width, f.height, f.targets);
      const c = f.camera.position;
      if (!consumed) dirty = true;
      else if (Math.hypot(c[0] - anchor[0], c[1] - anchor[1], c[2] - anchor[2]) > 2000) dirty = true;
    },
    encodeGeometry(encoder) {
      if (chars && frame) chars.frame(encoder, frame.camera.position);
      if (!visV) throw new Error('mesh: resize() before encodeGeometry');
      prepare();
      const V =
        scene && frame ? collect(frame.camera.viewProj, frame.camera.position, 0) : { calls: [], tris: 0, roots: 0 };
      /*lockgeo*/ if (lgC && V.calls.length) lgC.apply(V, frame); /*/lockgeo*/
      if (scene && frame && pool) {
        V.lsgX = {
          tableRow: () => LODC.tableRow(),
          F: () => F,
          FR: () => FR,
          pool: () => pool,
          viewL,
          g0,
          vsG: () => vsG,
          pipe: (s) => (s ? pNone : pBack),
          slot: (V, c) => scratch[c.first - (V.lg0 ?? V.lsg0)],
        };
        LSG.encode(encoder, V, frame, V.lsgX);
      }
      st_ = { triangles: V.tris, draws: V.calls.length, instances: V.roots };
      const pass = encoder.beginRenderPass({
        label: 'meshes',
        colorAttachments: [{ view: visV, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
        depthStencilAttachment: {
          view: view('depthZ'),
          depthLoadOp: pRes?.one ? 'clear' : 'load',
          depthClearValue: 0,
          depthStoreOp: 'store',
        },
      });
      /*lockgeo*/ if (V.lg) V.lg(pass, V);
      else /*/lockgeo*/ if (V.calls.length) drawAll(pass, V, (c) => (c.side ? pNone : pBack), false);
      if (V.lsgX) LSG.draw(pass, V, V.lsgX);
      pass.end();
      cycleDone = true;
    },
    cachesCasters: !!cache,
    fillsAll: () => !!pRes?.one && !!scene,
    coverage: () => visV,
    encodeMaterials(encoder) {
      this.encodeMesh(encoder);
      if (link) link.encode(encoder);
    },
    encodeMesh(encoder) {
      cycleDone = true;
      if (!scene || !visV || (!st_.draws && !pRes.one)) return;
      if (pRes.one && !FR) prepare();
      const c = frame.camera.position;
      Q.writeBuffer(offB, 0, new Float32Array([anchor[0] - c[0], anchor[1] - c[1], anchor[2] - c[2], LODC.tableRow()]));
      if (pRes.one) {
        rsG ||= {
          g: device.createBindGroup({
            layout: pRes.one.layout,
            entries: [
              ...sceneBind(),
              ...chBind(),
              { binding: 7, resource: visV },
              { binding: 13, resource: { buffer: offB } },
            ],
          }),
          d: {
            label: 'materials',
            colorAttachments: OUT_ALL.map((n) => ({
              view: view(n),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 0],
            })),
          },
        };
        /*lever*/ if (
          __lv.draw(encoder, {
            f: frame,
            T,
            w: W,
            h: H,
            key: rsG,
            frame: shared.frameBuf,
            scene: () => [...sceneBind(), ...chBind()],
            vis: visV,
            off: offB,
            layout: pRes.one.layout,
            pipe: pRes.one.pipe,
            g0,
            g1: m1,
            g2: rsG.g,
            d: rsG.d,
          })
        )
          return; /*/lever*/
        /*save*/ if (
          svR &&
          svR.draw(encoder, {
            f: frame,
            T,
            w: W,
            h: H,
            key: rsG,
            frame: shared.frameBuf,
            scene: () => [...sceneBind(), ...chBind()],
            vis: visV,
            off: offB,
            layout: pRes.one.layout,
            pipe: pRes.one.pipe,
            g0,
            g1: m1,
            g2: rsG.g,
            d: rsG.d,
          })
        )
          return;
        /*/save*/ const rp = encoder.beginRenderPass(rsG.d);
        rp.setPipeline(pRes.one.pipe);
        rp.setBindGroup(0, g0);
        rp.setBindGroup(1, m1);
        rp.setBindGroup(2, rsG.g);
        rp.draw(3);
        rp.end();
        return;
      }
      tmp ||= buf('tmp', W * H * 16, BU.STORAGE);
      rsG ||= device.createBindGroup({
        layout: rsL,
        entries: [
          ...sceneBind(),
          ...chBind(),
          { binding: 7, resource: visV },
          { binding: 8, resource: { buffer: tmp } },
          ...OUT_A.map((n, i) => ({ binding: 9 + i, resource: view(n) })),
          { binding: 13, resource: { buffer: offB } },
          ...(mk ? link.bind(14) : []),
        ],
      });
      upG ||= device.createBindGroup({
        layout: upL,
        entries: [
          { binding: 0, resource: visV },
          { binding: 1, resource: { buffer: tmp } },
          ...OUT_B.map((n, i) => ({ binding: 2 + i, resource: view(n) })),
        ],
      });
      const pass = encoder.beginComputePass({ label: 'materials' });
      const x = Math.ceil(W / 8),
        y = Math.ceil(H / 8);
      pass.setPipeline(pRes);
      pass.setBindGroup(0, g0);
      pass.setBindGroup(1, m1);
      pass.setBindGroup(2, rsG);
      pass.dispatchWorkgroups(x, y);
      pass.setPipeline(pUnpack);
      pass.setBindGroup(0, upG);
      pass.dispatchWorkgroups(x, y);
      pass.end();
    },
    renderCasters(
      encoder,
      { view: dv, viewProj, origin = [0, 0, 0], which = 'all', compare = 'less', clear = true, fresh = false } = {},
    ) {
      const pipe = casters[compare] || (compare in casters ? (casters[compare] = now(compare)) : null);
      if (!pipe) throw new Error('mesh: unknown compare ' + compare);
      if (dv && dv.createView) dv = dv.createView();
      if (chars) chars.flush(encoder);
      prepare();
      const W8 = which === 'static' ? 1 : which === 'moving' || which === 'dynamic' ? 2 : 3,
        zc = compare.startsWith('greater') ? 0 : 1;
      let hit = null;
      if (cache && scene && (clear || fresh) && W8 > 1 && sig.length && (compare === 'less' || compare === 'greater')) {
        const o = origin || [0, 0, 0];
        hit = cache.lookup(
          dv,
          [...Array.from(viewProj), o[0], o[1], o[2], anchor[0], anchor[1], anchor[2], W8, zc],
          sig,
          encoder,
        );
        if (hit?.fresh) {
          hit.fresh = false;
          const V = collect(viewProj, o, W8, 1),
            p = encoder.beginRenderPass({
              label: 'mesh casters cache',
              colorAttachments: [],
              depthStencilAttachment: {
                view: hit.view,
                depthLoadOp: 'clear',
                depthClearValue: zc,
                depthStoreOp: 'store',
              },
            });
          if (V.calls.length) drawAll(p, V, () => pipe, true);
          p.end();
        }
      }
      const pass = encoder.beginRenderPass({
        label: 'mesh casters',
        colorAttachments: [],
        depthStencilAttachment: {
          view: dv,
          depthLoadOp: clear || hit ? 'clear' : 'load',
          depthClearValue: zc,
          depthStoreOp: 'store',
        },
      });
      if (hit) cache.copy(pass, hit);
      if (scene) {
        const V = collect(viewProj, origin || [0, 0, 0], W8, hit ? 2 : 0);
        if (V.calls.length) {
          const lsc = frame && LSG.cast(V, frame, vd, compare, pool, viewL);
          drawAll(pass, V, () => pipe, true);
          if (lsc) {
            pass.setPipeline(pipe);
            pass.setBindGroup(0, g0);
            pass.setBindGroup(2, vsG);
            pass.setIndexBuffer(scene.bs[2], 'uint32');
            lsc(pass);
          }
        }
        extra.casterDraws = V.calls.length;
        extra.casterTriangles = V.tris;
      }
      pass.end();
    },
    stats() {
      return { ...st_, triangles: st_.triangles + LSG.drawnNow(), ...extra };
    },
    dispose() {
      LSG.dispose();
      chars?.dispose();
      /*lockgeo*/ lgC?.dispose();
      /*/lockgeo*/ cache?.clear();
      link?.dispose();
      free();
      if (scene) scene.all.forEach((b) => b.destroy());
      scene = null;
      [...retired, ...aged, FR, offB, pool && pool.u, pool && pool.l].forEach((b) => b && b.destroy());
      retired = [];
      aged = [];
      FR = pool = null;
      if (ownMat) materials.dispose();
    },
  };
}
/*save*/ import { createReuse } from './save_reuse.js';
/*/save*/
/*lever*/ import { createLever } from './lever_shade.js';
/*/lever*/
