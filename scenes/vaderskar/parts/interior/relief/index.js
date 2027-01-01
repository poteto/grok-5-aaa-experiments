import { toRoom, dirToRoom } from '../room.js';
import { findFaces, VS } from './faces.js';
import { familyOf, coarsen, sculpted, KIND } from './families.js';
import { sculpt, propsOf, ride } from './sculpt.js';
import { patch, layout as rlLayout, BIND } from './shade.js';
import { findBoards } from './boards.js';
import { contacts } from './footing.js';
import { genCode, bakeCode, profileCode, indexCode, FACE_VEC4, PAD } from './gen.js';

const SIZES = [2, 4, 8, 16, 32, 64];
const AW = 4096,
  AH = 2048,
  MIPS = 5;

let pending = null;

function reshape(src) {
  const props = propsOf(src.filter((g) => g.prop).flatMap((g) => g.list)),
    out = [];
  for (const g of [...src.filter((g) => !g.prop), ...src.filter((g) => g.prop)]) {
    let at = 0;
    const chunks = [],
      rest = [];
    for (const e of g.list) {
      const base = g.IB[at] - e.I[0];
      let r;
      if (g.prop) r = ride(e.V, e.I, base, props);
      else r = sculpt(e.V, e.I, g.M.key, base, props);
      for (let t = 0; t < e.I.length / 3; t++)
        if (!r.taken?.[t]) rest.push(g.IB[at + t * 3], g.IB[at + t * 3 + 1], g.IB[at + t * 3 + 2]);
      at += e.I.length;
      chunks.push(...r.chunks);
    }
    if (chunks.length) out.push({ d: g.d, M: g.M, chunks, rest: Uint32Array.from(rest) });
  }
  return out;
}

export function collect(ctx, scene, draws, byMat, IB) {
  if (!pending) return;
  try {
    const t0 = performance.now(),
      groups = [];
    const src = [];
    for (const d of draws) {
      const M = scene.materials[d.mat],
        prop = /^(details:(books|extras)|fittings:misc)/.test(M.key || '');
      if ((sculpted(M.key) || prop) && !M.repeat)
        src.push({
          d,
          M,
          prop,
          list: byMat.get(d.mat * 2 + d.floor),
          IB: IB.slice(d.range[0], d.range[0] + d.range[1]),
        });
    }
    try {
      pending.solids = reshape(src);
    } catch (e) {
      ctx.warn('relief furniture: ' + (e.stack || e));
      pending.solids = [];
    }
    for (const d of draws) {
      const M = scene.materials[d.mat],
        fam = familyOf(M.key);
      if (!fam || M.repeat || M.kind === 'cutout') continue;
      let at = d.range[0];
      const faces = [],
        rest = [];
      for (const e of byMat.get(d.mat * 2 + d.floor)) {
        const r = findFaces(e.V, e.I, fam);
        for (const f of r.faces) f.src = IB[at + f.src];
        for (let t = 0; t < r.taken.length; t++)
          if (!r.taken[t]) rest.push(IB[at + t * 3], IB[at + t * 3 + 1], IB[at + t * 3 + 2]);
        at += e.I.length;
        faces.push(...r.faces);
      }
      if (faces.length) groups.push({ d, M, fam, faces, rest: Uint32Array.from(rest) });
    }
    try {
      const touch = [];
      for (const d of draws) {
        const M = scene.materials[d.mat];
        if (M.backing || /^(backing|floor:|paint:(wall|ceil|east|west))/.test(M.key || '')) continue;
        for (const e of byMat.get(d.mat * 2 + d.floor)) if (!/^ceiling/.test(e.m?.name || '')) touch.push(e);
      }
      pending.touch = contacts(
        groups.flatMap((g) => g.faces),
        touch,
      );
    } catch (e) {
      ctx.warn('relief contacts: ' + (e.stack || e));
    }
    pending.groups = groups;
    pending.draws = draws;
    pending.collectMs = performance.now() - t0;
  } catch (e) {
    ctx.warn('relief: ' + (e.stack || e));
    pending.groups = null;
  }
}

export const layout = (have = []) => (pending ? rlLayout(have) : have);
export function bind(desc) {
  if (!pending) return desc;
  pending.desc = desc;
  return {
    layout: desc.layout,
    entries: [
      ...desc.entries,
      { binding: BIND, resource: pending.blank.createView() },
      { binding: BIND + 1, resource: { buffer: pending.ubo } },
    ],
  };
}

export async function wrap(ctx, man, start) {
  const opt = ctx.options?.interior?.relief;
  if (opt === false || opt === 0 || ctx.options?.lod === false) return start();
  const dev = ctx.device;
  let comp;
  try {
    comp = compile(dev);
    comp.catch(() => {});
  } catch (e) {
    ctx.warn('relief: ' + e.message);
    return start();
  }
  const st = (pending = {
    groups: null,
    patched: new Map(),
    sets: new Map(),
    draw: null,
    blank: dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 6 }),
    ubo: dev.createBuffer({ size: 16, usage: 72 }),
  });
  dev.queue.writeTexture({ texture: st.blank }, new Uint8Array([128, 128, 0, 0]), {}, [1, 1]);
  const cutout = JSON.stringify(man.geo || {}).includes('"cutout"');
  const pipe0 = ctx.pipeline,
    add0 = ctx.addDraw,
    T0 = ctx.textures;
  ctx.pipeline = (o) => {
    if (o?.label !== 'room' || typeof o.code !== 'string') return pipe0(o);
    const code = patch(o.code, { plain: !cutout });
    if (!code) return pipe0(o);
    return pipe0({ ...o, code, fallbackCode: o.fallbackCode || o.code }).then((r) => {
      if (r?.pipeline) st.patched.set(r.pipeline, o);
      return r;
    });
  };
  ctx.addDraw = (o) => {
    const d = add0(o);
    if (o.label === 'room') st.draw = d;
    return d;
  };
  if (T0)
    ctx.textures = Object.create(T0, {
      loadSet: {
        value: (spec, o) => {
          const p = T0.loadSet(spec, o);
          if (o?.label) st.sets.set(o.label, p);
          return p;
        },
      },
    });
  let api;
  try {
    api = await start();
  } finally {
    ctx.pipeline = pipe0;
    ctx.addDraw = add0;
    if (T0) ctx.textures = T0;
    pending = null;
  }
  if (!api) return api;
  const free = () => {
    st.blank.destroy();
    st.ubo.destroy();
  };
  const dispose0 = api.dispose;
  api.dispose = () => {
    dispose0();
    free();
  };
  if (!st.groups?.length || !st.draw || !st.desc) return api;
  let R = null;
  try {
    await st.draw.ready;
    if (!st.patched.has(st.draw.pipeline)) return api;
    for (const g of st.groups) g.set = await st.sets.get(g.M.key)?.catch(() => null);
    if (st.groups.some((g) => !g.set)) throw new Error('textures missing');
    R = await create(ctx, st, await comp, api, typeof opt === 'object' ? opt : {});
  } catch (e) {
    ctx.warn('relief: ' + (e.stack || e));
    return api;
  }
  st.groups = st.solids = st.touch = null;
  st.sets.clear();
  const up = api.update,
    stats = api.stats,
    dispose = api.dispose;
  api.relief = R;
  api.update = (F, enc) => {
    up(F, enc);
    try {
      R.update(F, enc, st.draw.enabled);
    } catch (e) {
      R.fail(e);
    }
  };
  api.stats = () => ({ ...stats(), relief: R.stats() });
  api.dispose = () => {
    R.dispose();
    dispose();
  };
  return api;
}

async function module(dev, code, label) {
  const m = dev.createShaderModule({ code, label });
  const info = await m.getCompilationInfo(),
    errs = info.messages.filter((x) => x.type === 'error');
  if (errs.length) {
    const L = code.split('\n');
    throw new Error(
      `${label}: ` +
        errs
          .slice(0, 5)
          .map((x) => `${x.lineNum}: ${x.message} > ${(L[x.lineNum - 1] || '').trim().slice(0, 140)}`)
          .join('\n'),
    );
  }
  return m;
}

async function compileBake(dev, L) {
  const m = await module(dev, bakeCode(), 'interior.relief.bake'),
    layout = dev.createPipelineLayout({ bindGroupLayouts: [L.B0, L.L1] });
  const [heights, derive, keep] = await Promise.all(
    ['heights', 'derive', 'keep'].map((entryPoint) =>
      dev.createComputePipelineAsync({
        label: 'interior.relief.' + entryPoint,
        layout,
        compute: { module: m, entryPoint },
      }),
    ),
  );
  return { heights, derive, keep };
}

async function compile(dev) {
  const C = 4,
    b = (binding, type) => ({ binding, visibility: C, buffer: { type } });
  const ro = 'read-only-storage',
    rw = 'storage';
  const L0 = dev.createBindGroupLayout({
    entries: [b(0, ro), b(1, ro), b(2, ro), b(3, ro), b(4, ro), b(5, rw), b(6, 'uniform'), b(8, rw)],
  });
  const B0 = dev.createBindGroupLayout({
    entries: [
      b(0, ro),
      b(1, ro),
      b(3, ro),
      b(4, rw),
      { binding: 5, visibility: C, storageTexture: { access: 'write-only', format: 'rgba8unorm' } },
      b(6, 'uniform'),
      b(7, ro),
      b(8, rw),
    ],
  });
  const tx = (binding) => ({ binding, visibility: C, texture: {} });
  const L1 = dev.createBindGroupLayout({
    entries: [tx(0), tx(1), tx(2), { binding: 3, visibility: C, sampler: {} }, b(4, ro)],
  });
  const one = async (code, label, layout = 'auto', entryPoint = 'main') =>
    dev.createComputePipelineAsync({ label, layout, compute: { module: await module(dev, code, label), entryPoint } });
  const [build, bake, prof, index] = await Promise.all([
    one(genCode(), 'interior.relief.build', dev.createPipelineLayout({ bindGroupLayouts: [L0] }), 'build'),
    compileBake(dev, { B0, L1 }),
    one(profileCode, 'interior.relief.joints'),
    one(indexCode, 'interior.relief.index'),
  ]);
  return { L0, B0, L1, build, bake, prof, index };
}

async function profile(dev, P, set, turned, span, len, smp) {
  const n = Math.min(4096, Math.ceil(span / 0.003)),
    m = Math.max(8, Math.min(256, Math.ceil(len / 0.05)));
  const u = dev.createBuffer({ size: 16, usage: 72 }),
    o = dev.createBuffer({ size: n * m * 4, usage: 132 }),
    r = dev.createBuffer({ size: n * m * 4, usage: 9 });
  const texels = turned ? set.width : set.height;
  dev.queue.writeBuffer(u, 0, new Float32Array([turned ? 1 : 0, n, m, Math.max(0, Math.log2(texels / n) - 0.5)]));
  const g = dev.createBindGroup({
    layout: P.prof.getBindGroupLayout(0),
    entries: [
      [0, set.color.view],
      [2, smp],
      [3, { buffer: u }],
      [4, { buffer: o }],
    ].map(([binding, resource]) => ({ binding, resource })),
  });
  const e = dev.createCommandEncoder(),
    p = e.beginComputePass();
  p.setPipeline(P.prof);
  p.setBindGroup(0, g);
  p.dispatchWorkgroups(Math.ceil(n / 64), m);
  p.end();
  e.copyBufferToBuffer(o, 0, r, 0, n * m * 4);
  dev.queue.submit([e.finish()]);
  await r.mapAsync(1);
  const a = new Float32Array(r.getMappedRange().slice(0));
  r.destroy();
  u.destroy();
  o.destroy();
  return { a, n, m, span, len };
}

const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
};

function packAtlas(items) {
  let k = 1;
  for (let it = 0; it < 20; it++, k *= 1.08) {
    for (const f of items) {
      const q = (m, t) => Math.min(2048, Math.max(16, Math.ceil((m / (t * k * f.coarse) + 2 * PAD) / 8) * 8));
      f.rw = q(f.len, f.tx);
      f.rh = q(f.wid, f.ty);
    }
    const order = [...items].sort((a, b) => b.rh - a.rh || b.rw - a.rw);
    let x = 0,
      y = 0,
      row = 0,
      ok = true;
    for (const f of order) {
      if (x + f.rw > AW) {
        x = 0;
        y += row;
        row = 0;
      }
      if (y + f.rh > AH) {
        ok = false;
        break;
      }
      f.rx = x;
      f.ry = y;
      x += f.rw;
      row = Math.max(row, f.rh);
    }
    if (ok) return k;
  }
  throw new Error('atlas too small');
}

async function create(ctx, st, P, api, opt) {
  const t0 = performance.now(),
    dev = ctx.device,
    owned = [];
  let bytes = 0;
  const buf = (data, usage, label) => {
    const size = Math.max(16, Math.ceil((typeof data === 'number' ? data : data.byteLength) / 16) * 16),
      b = dev.createBuffer({ size, usage: usage | 8, label: 'relief.' + label });
    owned.push(b);
    bytes += size;
    if (typeof data !== 'number' && data.byteLength)
      dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const o = {
    px: 6,
    pool: 220000,
    ms: 1.0,
    strength: 1,
    geo: 1,
    tilt: 1,
    cav: 1,
    shadow: 0.8,
    tone: 1.0,
    reach: 6,
    ...opt,
  };
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const groups = st.groups;
  await Promise.all(
    groups.map(async (g) => {
      g.table = new Float32Array(8);
      g.turned = false;
      if (g.fam.kind !== KIND.panel) return;
      const [W, H] = g.M.size || [1, 1];
      g.size = [W, H];
      const [a, b] = (
        await Promise.all([profile(dev, P, g.set, false, H, W, smp), profile(dev, P, g.set, true, W, H, smp)])
      ).map(findBoards);
      g.turned = b.strength > a.strength * 1.2;
      const r = g.turned ? b : a;
      g.joints = r.joints;
      g.table = r.table;
    }),
  );
  const stream = api.pages?.S;
  let charts = stream?.atlas?.charts || [];
  const all = [];
  let nE = 0,
    nB = 0,
    nR = 0;
  const place = (f, a, b) => {
    let x, y;
    if (f.quad) {
      const [A, B, C, D] = f.quad;
      x = (A[0] + (B[0] - A[0]) * a) * (1 - b) + (C[0] + (D[0] - C[0]) * a) * b;
      y = (A[1] + (B[1] - A[1]) * a) * (1 - b) + (C[1] + (D[1] - C[1]) * a) * b;
    } else {
      x = f.x0 + a * (f.x1 - f.x0);
      const j = Math.round(a * f.NS);
      y = f.lo[j] + (f.hi[j] - f.lo[j]) * b;
    }
    return [0, 1, 2].map((c) => f.O[c] + f.AX[c] * x + f.AY[c] * y);
  };
  for (const g of groups) {
    nR += g.rest.length;
    for (const f of g.faces) {
      f.index = all.length;
      all.push(f);
      f.g = g;
      nE += f.NS + 1;
      nB += f.flat ? 1 : f.gx * f.gy;
      f.len = f.x1 - f.x0;
      f.wid = f.wmax;
      f.mid = place(f, 0.5, 0.5);
      [f.tx, f.ty] = g.turned ? [g.fam.tex[1], g.fam.tex[0]] : g.fam.tex;
      f.coarse = coarsen(g.fam, f.mid, f.n);
      if (g.fam.kind === KIND.floor)
        f.coarse = Math.min(f.coarse, coarsen(g.fam, place(f, 0.1, 0.5), f.n), coarsen(g.fam, place(f, 0.9, 0.5), f.n));
    }
  }
  const scale = packAtlas(all),
    nF = all.length,
    FV = FACE_VEC4 * 4;
  let FR = new Float32Array(nF * FV),
    ED = new Float32Array(nE * 2 + (st.touch?.table.length || 0)),
    BA = new ArrayBuffer(nB * 48),
    BF = new Float32Array(BA),
    BI = new Int16Array(BA),
    BU = new Uint16Array(BA);
  if (st.touch) ED.set(st.touch.table, nE * 2);
  let REST = new Uint32Array(Math.max(nR, 4));
  const half = ctx.toHalf,
    sn = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  const tiles = [];
  let ei = 0,
    bi = 0,
    ri = 0;
  groups.forEach((g, gi) => {
    g.range = [ri, g.rest.length];
    REST.set(g.rest, ri);
    ri += g.rest.length;
    g.rest = null;
    g.vis = [];
    g.ir = [0, 0];
    const fam = g.fam;
    for (const f of g.faces) {
      const texel = Math.sqrt(1 / Math.hypot(...f.uvX) / g.set.width / Math.hypot(...f.uvY) / g.set.height);
      f.flags = (f.quad ? 1 : 0) | (f.flat ? 2 : 0) | (fam.drop ? 16 : 0);
      const seed = fam.kind === KIND.panel ? hash(gi + 7) & 0xffff : hash(f.index * 3 + 11) & 0xffff;
      let ids = api.pages?.ids;
      f.chart = (ids && charts[ids[f.src] - 1]) || null;
      const q = f.quad ? f.quad.flat() : [0, 0, 0, 0, 0, 0, 0, 0];
      FR.set(
        [
          ...f.O,
          seed,
          ...f.AX,
          fam.kind,
          ...f.AY,
          f.flags,
          ...f.n,
          f.chart ? f.chart.gid + 1 : 0,
          f.x0,
          f.x1,
          f.wid,
          f.NS,
          ...f.uv0,
          ...f.uvX,
          ...f.uvY,
          f.gx,
          f.gy,
          ei,
          bi,
          st.touch?.at(f) >= 0 ? nE + st.touch.at(f) + 1 : 0,
          0,
          ...f.LM[0],
          fam.tone || 0,
          ...f.LM[1],
          fam.lift || 0,
          ...f.lmLo,
          ...f.lmHi,
          ...f.tan,
          ...q,
          0,
          texel,
          fam.gain,
          0,
          g.turned ? 1 : 0,
          g.M.depth || 0.004,
          ...(g.size || [1, 1]),
          f.rx,
          f.ry,
          f.rw,
          f.rh,
          fam.tilt,
          fam.cav,
          fam.shadow,
          fam.broad ?? 1,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
        ],
        f.index * FV,
      );
      for (let j = 0; j <= f.NS; j++) {
        ED[ei * 2] = f.lo[j];
        ED[ei * 2 + 1] = f.hi[j];
        ei++;
      }
      const nb = f.flat ? 1 : f.gx * f.gy;
      for (let k = 0; k < nb; k++, bi++) {
        const s = k * 12,
          B = f.base;
        BF[bi * 12] = B[s];
        BF[bi * 12 + 1] = B[s + 1];
        BF[bi * 12 + 2] = B[s + 2];
        BI[bi * 24 + 8] = sn(B[s + 3]);
        BI[bi * 24 + 9] = sn(B[s + 4]);
        BI[bi * 24 + 10] = sn(B[s + 5]);
        for (let c = 0; c < 4; c++) BU[bi * 24 + 12 + c] = half(B[s + 8 + c]);
        BF[bi * 12 + 8] = B[s + 6];
        BF[bi * 12 + 9] = B[s + 7];
      }
      f.base = null;
      const na = Math.max(1, Math.round(f.len / fam.tile[0])),
        nbb = Math.max(1, Math.round(f.wid / fam.tile[1]));
      const aniso = fam.kind === KIND.panel ? (g.turned ? 0.5 : 2) : fam.aniso;
      for (let i = 0; i < na; i++)
        for (let j = 0; j < nbb; j++) {
          const r = [i / na, j / nbb, (i + 1) / na, (j + 1) / nbb];
          const c = place(f, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2),
            cs = [place(f, r[0], r[1]), place(f, r[2], r[1]), place(f, r[0], r[3]), place(f, r[2], r[3])];
          const rad = Math.max(...cs.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
          const tw = Math.hypot(...cs[1].map((v, k) => v - cs[0][k])),
            th = Math.hypot(...cs[2].map((v, k) => v - cs[0][k]));
          const sides = (i === 0 ? 1 : 0) | (i === na - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === nbb - 1 ? 8 : 0);
          const ux = cs[1].map((v, k) => (v - cs[0][k]) / (tw || 1)),
            uy = cs[2].map((v, k) => (v - cs[0][k]) / (th || 1));
          tiles.push({
            g,
            f: f.index,
            r,
            c,
            rad,
            tw,
            th,
            sides,
            ux,
            uy,
            n: f.n,
            flip: f.ccw ? 0 : 1,
            aniso,
            fam,
            key: -1,
            slot: null,
            bunch: nbb === 1 ? fam.bunch || 0 : 0,
            was: f.tris * (r[2] - r[0]) * (r[3] - r[1]),
          });
        }
    }
  });
  const faceB = buf(FR, 128, 'faces'),
    edgeB = buf(ED, 128, 'edges'),
    baseB = buf(new Uint8Array(BA), 128, 'base');
  const restB = buf(REST, 16, 'rest');
  let L = null;
  if (stream && o.link !== false) {
    try {
      const { link } = await import('./link.js');
      L = await link(
        dev,
        stream,
        all.filter((f) => f.chart && f.g.fam.link),
      );
      if (L)
        for (const f of all)
          if (f.chart && f.g.fam.link) {
            const b = f.index * FV,
              m = L.map(f);
            f.flags |= 8;
            FR[b + 11] = f.flags;
            FR.set([...m.o, ...m.ax, ...m.ay], b + 72);
          }
    } catch (e) {
      L = null;
      ctx.warn('relief link: ' + (e.message || e));
    }
  }
  const linked = L ? all.filter((f) => f.flags & 8).length : 0;
  const fieldB = L ? L.field : dev.createBuffer({ size: 16, usage: 128 });
  dev.queue.writeBuffer(faceB, 0, FR);
  FR = ED = BA = BF = BI = BU = REST = null;
  for (const f of all) f.lo = f.hi = f.chart = null;
  charts = null;
  for (const g of groups) {
    g.jb = buf(g.table, 128, 'joints');
    g.bg = dev.createBindGroup({
      layout: P.L1,
      entries: [g.set.color.view, g.set.normal.view, g.set.data.view, smp, { buffer: g.jb }].map(
        (resource, binding) => ({ binding, resource }),
      ),
    });
  }
  const sun = dirToRoom(Array.from(ctx.sun.dir).slice(0, 3));
  const hB = buf(AW * AH, 128 | 4, 'height'),
    guB = buf(64, 64, 'u'),
    GU = new Float32Array(16);
  const writeGU = (k) => {
    GU.set([k, 0, 0, 0, ...sun, 0, 0, o.tone, useIds ? 1 : 0, 0, AW, AH, L ? L.W : 1, L ? L.H : 1]);
    dev.queue.writeBuffer(guB, 0, GU);
  };
  const useIds = !!stream?.idB;
  let atlas = null,
    bakeMs = 0;
  const bg0 = st.draw.bindGroups[0];
  async function bake(K) {
    const tb = performance.now();
    writeGU(1);
    const full = dev.createBuffer({ size: AW * AH * 4, usage: 128, label: 'relief.full' });
    const raw = dev.createTexture({
      size: [AW, AH],
      format: 'rgba8unorm',
      mipLevelCount: MIPS,
      usage: 4 | 8 | 16 | 2 | 1,
      label: 'relief.atlas',
    });
    const view = raw.createView({ mipLevelCount: 1 }),
      tmp = [];
    const e = dev.createCommandEncoder({ label: 'interior.relief.bake' });
    for (const stage of ['heights', 'derive']) {
      const p = e.beginComputePass();
      p.setPipeline(K[stage]);
      for (const g of groups) {
        const fs = [...g.faces].sort((a, b) => a.rw - b.rw);
        for (let i = 0; i < fs.length;) {
          let j = i;
          while (j < fs.length && fs[j].rw <= fs[i].rw * 1.5 && j - i < 64) j++;
          const L = [];
          let mw = 0;
          for (let k = i; k < j; k++) {
            mw = Math.max(mw, fs[k].rw);
            for (let r = 0; r < fs[k].rh; r += 32) L.push(fs[k].index, r);
          }
          const lb = dev.createBuffer({ size: L.length * 4, usage: 136 });
          dev.queue.writeBuffer(lb, 0, Uint32Array.from(L));
          tmp.push(lb);
          p.setBindGroup(
            0,
            dev.createBindGroup({
              layout: P.B0,
              entries: [
                [0, faceB],
                [1, edgeB],
                [3, lb],
                [4, full],
                [5, view],
                [6, guB],
                [7, fieldB],
                [8, hB],
              ].map(([binding, r]) => ({ binding, resource: binding === 5 ? r : { buffer: r } })),
            }),
          );
          p.setBindGroup(1, g.bg);
          p.dispatchWorkgroups(Math.ceil(mw / 8), 4, L.length / 2);
          i = j;
        }
      }
      p.end();
    }
    {
      const lb = dev.createBuffer({ size: 16, usage: 128 });
      tmp.push(lb);
      const p = e.beginComputePass();
      p.setPipeline(K.keep);
      p.setBindGroup(
        0,
        dev.createBindGroup({
          layout: P.B0,
          entries: [
            [0, faceB],
            [1, edgeB],
            [3, lb],
            [4, full],
            [5, view],
            [6, guB],
            [7, fieldB],
            [8, hB],
          ].map(([binding, r]) => ({ binding, resource: binding === 5 ? r : { buffer: r } })),
        }),
      );
      p.setBindGroup(1, groups[0].bg);
      p.dispatchWorkgroups(1024, Math.ceil((AW * AH) / 8 / 65536));
      p.end();
    }
    ctx.genMips(raw, e);
    dev.queue.submit([e.finish()]);
    await dev.queue.onSubmittedWorkDone();
    tmp.forEach((b) => b.destroy());
    full.destroy();
    let tex = raw;
    if (dev.vkBC7 && o.compress !== false) {
      try {
        tex = await dev.vkBC7(raw, 1);
      } catch {
        tex = raw;
      }
    }
    atlas = tex;
    st.draw.bindGroups[0] = dev.createBindGroup({
      layout: st.desc.layout,
      entries: [
        ...st.desc.entries,
        { binding: BIND, resource: tex.createView() },
        { binding: BIND + 1, resource: { buffer: st.ubo } },
      ],
    });
    bakeMs = performance.now() - tb;
  }
  await bake(P.bake);
  fieldB.destroy();
  for (const g of groups) {
    g.jb.destroy();
    g.bg = null;
    g.set = null;
  }
  bytes += AW * AH * (atlas.format.startsWith('bc') ? 1 : 4) * 1.33;
  let solids = st.solids || [],
    nKR = 0,
    kV = null,
    kI = null,
    kIds = null,
    kR = null;
  let ids = api.pages?.ids;
  function loadSolids() {
    let nK = 0,
      nKI = 0;
    nKR = 0;
    for (const g of solids) {
      nKR += g.rest.length;
      for (const c of g.chunks)
        for (const l of c.levels) {
          nK += l.n;
          nKI += l.T.length;
        }
    }
    if (!nK) return;
    const KV = new Float32Array(nK * VS),
      KI = new Uint32Array(nKI),
      KID = new Uint32Array(useIds ? nK : 4),
      KR = new Uint32Array(Math.max(nKR, 4));
    let v = 0,
      i = 0,
      r = 0;
    for (const g of solids) {
      g.range = [r, g.rest.length];
      KR.set(g.rest, r);
      r += g.rest.length;
      g.rest = null;
      for (const c of g.chunks) {
        c.lv = [];
        c.at = 0;
      }
      for (let n = 0; n < 2; n++) {
        for (const c of g.chunks) {
          const l = c.levels[n];
          if (!l) continue;
          KV.set(l.V.subarray(0, l.n * VS), v * VS);
          if (useIds && ids) for (let k = 0; k < l.n; k++) KID[v + k] = ids[l.src[k]];
          for (let k = 0; k < l.T.length; k++) KI[i + k] = l.T[k] + v;
          c.lv.push([i, l.T.length]);
          v += l.n;
          i += l.T.length;
        }
      }
      for (const c of g.chunks) c.levels = null;
    }
    kV = buf(KV, 32, 'solid');
    kI = buf(KI, 16, 'solidi');
    kR = buf(KR, 16, 'solidr');
    kIds = useIds ? buf(KID, 32, 'solidids') : null;
  }
  loadSolids();
  ids = null;
  if (api.pages) api.pages.ids = null;
  let solidTris = 0,
    solidWas = 0;
  function pickSolids(F) {
    const cam = F.cam,
      eye = toRoom(Array.from(cam.position)),
      fw = dirToRoom(Array.from(cam.fwd)),
      rt = dirToRoom(Array.from(cam.right)),
      upv = dirToRoom(Array.from(cam.up));
    const tanY = cam.tanY,
      tanX = cam.tanX ?? (tanY * F.width) / F.height,
      kx = Math.hypot(1, tanX),
      ky = Math.hypot(1, tanY);
    const reach = o.reach * (0.4 + 0.6 * Math.max(0, Math.min(1, q))) * (0.55 / Math.max(cam.tanY, 0.1));
    solidTris = nKR / 3;
    solidWas = 0;
    for (const g of solids)
      for (const c of g.chunks) {
        const dx = c.c[0] - eye[0],
          dy = c.c[1] - eye[1],
          dz = c.c[2] - eye[2];
        const z = dx * fw[0] + dy * fw[1] + dz * fw[2],
          r = c.rad + 0.1;
        c.show =
          z > -r &&
          Math.abs(dx * rt[0] + dy * rt[1] + dz * rt[2]) - z * tanX <= r * kx &&
          Math.abs(dx * upv[0] + dy * upv[1] + dz * upv[2]) - z * tanY <= r * ky;
        if (!c.show) continue;
        let d2 = 0;
        for (let k = 0; k < 3; k++) {
          const e = Math.max(c.lo[k] - eye[k], eye[k] - c.hi[k], 0);
          d2 += e * e;
        }
        const d = Math.sqrt(d2);
        c.at = c.lv.length < 2 || d < reach ? 0 : 1;
        solidTris += c.lv[c.at][1] / 3;
        solidWas += c.was;
      }
  }
  const CAP = o.pool,
    MAXJ = 4096;
  const idxB = buf(CAP * 6 * 4, 128 | 16, 'index'),
    listB = buf(tiles.length * 16, 128, 'list'),
    LIST = new Uint32Array(tiles.length * 4);
  const GI = dev.createBindGroup({
    layout: P.index.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: listB } },
      { binding: 1, resource: { buffer: idxB } },
    ],
  });
  const poolB = buf(CAP * VS * 4, 128 | 32 | 4, 'pool'),
    jobB = buf(MAXJ * 48, 128, 'jobs'),
    idB = buf(useIds ? CAP * 4 : 16, 128 | 32, 'ids');
  const G0 = dev.createBindGroup({
    layout: P.L0,
    entries: [
      [0, faceB],
      [1, edgeB],
      [2, baseB],
      [3, jobB],
      [4, hB],
      [5, poolB],
      [6, guB],
      [8, idB],
    ].map(([binding, buffer]) => ({ binding, resource: { buffer } })),
  });
  const classes = new Map();
  let top = 0,
    clock = 0;
  const alloc = (n) => {
    let C = classes.get(n);
    if (!C) classes.set(n, (C = { n, free: [], used: [] }));
    if (C.free.length) return C.free.pop();
    if (top + n <= CAP) {
      const s = { at: top, C, t: null, seen: 0 };
      top += n;
      C.used.push(s);
      return s;
    }
    let old = null;
    for (const s of C.used) if (s.seen < clock && (!old || s.seen < old.seen)) old = s;
    if (old) {
      if (old.t) {
        old.t.slot = null;
        old.t.key = -1;
      }
      old.t = null;
      return old;
    }
    return null;
  };
  const reset = () => {
    classes.clear();
    top = 0;
    for (const t of tiles) {
      t.slot = null;
      t.key = -1;
    }
  };
  const release = (t) => {
    if (t.slot) {
      t.slot.t = null;
      t.slot.C.free.push(t.slot);
      t.slot = null;
      t.key = -1;
    }
  };
  let q = 1,
    on = true,
    dead = false,
    active = false,
    present = null,
    grace = 0,
    away = 0,
    lastKey = '',
    drawn = 0,
    built = 0,
    shown = 0,
    geoAt = -1,
    pxNow = o.px;
  const jobs = new ArrayBuffer(MAXJ * 48),
    JU = new Uint32Array(jobs),
    JF = new Float32Array(jobs);
  const pick = (len, e) => {
    const want = len / e;
    let k = 0;
    while (k < SIZES.length - 1 && SIZES[k] * 1.4 < want) k++;
    return k;
  };
  const sizeOf = (t) => (SIZES[t.kx] + 3) * (SIZES[t.ky] + 3);
  function select(F) {
    const cam = F.cam,
      eye = toRoom(Array.from(cam.position)),
      fw = dirToRoom(Array.from(cam.fwd)),
      rt = dirToRoom(Array.from(cam.right)),
      upv = dirToRoom(Array.from(cam.up));
    const tanY = cam.tanY,
      tanX = cam.tanX ?? (tanY * F.width) / F.height,
      H = F.height / 1.25;
    const kx = Math.hypot(1, tanX),
      ky = Math.hypot(1, tanY),
      vis = [];
    for (const t of tiles) {
      const dx = t.c[0] - eye[0],
        dy = t.c[1] - eye[1],
        dz = t.c[2] - eye[2],
        r = t.rad + 0.05;
      const z = dx * fw[0] + dy * fw[1] + dz * fw[2];
      if (
        z < -r ||
        Math.abs(dx * rt[0] + dy * rt[1] + dz * rt[2]) - z * tanX > r * kx ||
        Math.abs(dx * upv[0] + dy * upv[1] + dz * upv[2]) - z * tanY > r * ky
      )
        continue;
      if (dx * t.n[0] + dy * t.n[1] + dz * t.n[2] > 0.05) continue;
      const dc = Math.hypot(dx, dy, dz) || 1e-3;
      const fx = (dx * t.ux[0] + dy * t.ux[1] + dz * t.ux[2]) / dc,
        fy = (dx * t.uy[0] + dy * t.uy[1] + dz * t.uy[2]) / dc;
      t.sx = Math.max(0.4, Math.sqrt(Math.max(0, 1 - fx * fx)));
      t.sy = Math.max(0.4, Math.sqrt(Math.max(0, 1 - fy * fy)));
      t.dist = Math.max(0.15, dc - t.rad * 0.5);
      vis.push(t);
    }
    let px = o.px * 2 ** ((1 - Math.max(0, Math.min(1, q))) * 2);
    const mpp = (2 * tanY) / H;
    const budget = o.ms * (0.25 + 0.75 * Math.max(0, Math.min(1, q)));
    const lay = (t, k) => {
      const e = Math.max(t.fam.fine, (t.dist * mpp * k) / t.fam.weight);
      t.kx = pick(t.tw, (t.aniso >= 1 ? e * t.aniso : e) / t.sx);
      t.ky = pick(t.th, (t.aniso >= 1 ? e : e / t.aniso) / t.sy);
      return (SIZES[t.kx] + 2) * (SIZES[t.ky] + 2) * 2;
    };
    for (let it = 0; it < 16; it++) {
      let total = 0,
        fk = px;
      for (let j = 0; j < 12; j++, fk *= 1.15) {
        let ms = 0;
        for (const t of vis) if (t.fam.price) ms += Math.max(0, lay(t, fk) - t.was) * t.fam.price * 1e-5;
        if (ms <= budget) break;
      }
      for (const t of vis) {
        if (!t.fam.price) lay(t, px);
        total += sizeOf(t);
      }
      if (total <= CAP * 0.85) break;
      px *= 1.2;
    }
    pxNow = px;
    return vis;
  }
  function generate(enc, list) {
    if (!list.length) return;
    let mx = 0;
    const n = Math.min(list.length, MAXJ);
    for (let j = 0; j < n; j++) {
      const t = list[j],
        nx = SIZES[t.kx],
        ny = SIZES[t.ky];
      JU[j * 12] = t.f;
      JU[j * 12 + 1] = nx;
      JU[j * 12 + 2] = ny;
      JU[j * 12 + 3] = t.slot.at;
      JF.set(t.r, j * 12 + 4);
      JF[j * 12 + 8] = t.bunch;
      JF[j * 12 + 9] = Math.min(t.tw / nx, t.th / ny);
      JF[j * 12 + 10] = t.sides;
      mx = Math.max(mx, sizeOf(t));
    }
    for (let j = n; j < list.length; j++) release(list[j]);
    built += n;
    dev.queue.writeBuffer(jobB, 0, jobs, 0, n * 48);
    const pass = enc.beginComputePass({ label: 'interior.relief' });
    pass.setPipeline(P.build);
    pass.setBindGroup(0, G0);
    pass.dispatchWorkgroups(Math.ceil(mx / 64), n);
    pass.end();
  }
  const d0 = st.draw.draw,
    mine = new Set([...groups, ...solids].map((g) => g.d)),
    others = st.draws.filter((d) => !mine.has(d));
  const orig = {};
  d0(
    new Proxy(
      {},
      {
        get: (_, k) =>
          ({
            setVertexBuffer: (s, b) => {
              orig['v' + s] = b;
            },
            setIndexBuffer: (b) => {
              orig.i = b;
            },
          })[k] || (() => {}),
      },
    ),
  );
  if (!orig.v0 || !orig.i || (useIds && !orig.v1)) throw new Error('unfamiliar draw');
  const restTris = (nR + others.reduce((s, d) => s + d.range[1], 0)) / 3;
  st.draw.draw = (p, v, F) => {
    if (!active) return d0(p, v, F);
    api.pages?.bind?.(p);
    if (kV) {
      p.setVertexBuffer(0, kV);
      if (useIds) p.setVertexBuffer(1, kIds);
      p.setIndexBuffer(kI, 'uint32');
      for (const g of solids) {
        p.setBindGroup(2, g.d.bg);
        let a = 0,
          n = 0;
        for (const c of g.chunks) {
          if (!c.show) continue;
          const l = c.lv[c.at];
          if (n && a + n === l[0]) n += l[1];
          else {
            if (n) p.drawIndexed(n, 1, a);
            a = l[0];
            n = l[1];
          }
        }
        if (n) p.drawIndexed(n, 1, a);
      }
      p.setVertexBuffer(0, orig.v0);
      if (useIds) p.setVertexBuffer(1, orig.v1);
      p.setIndexBuffer(kR, 'uint32');
      for (const g of solids)
        if (g.range[1]) {
          p.setBindGroup(2, g.d.bg);
          p.drawIndexed(g.range[1], 1, g.range[0]);
        }
    }
    p.setVertexBuffer(0, poolB);
    if (useIds) p.setVertexBuffer(1, idB);
    p.setIndexBuffer(idxB, 'uint32');
    for (const g of groups)
      if (g.ir[1]) {
        p.setBindGroup(2, g.d.bg);
        p.drawIndexed(g.ir[1], 1, g.ir[0]);
      }
    p.setVertexBuffer(0, orig.v0);
    if (useIds) p.setVertexBuffer(1, orig.v1);
    p.setIndexBuffer(restB, 'uint32');
    for (const g of groups)
      if (g.range[1]) {
        p.setBindGroup(2, g.d.bg);
        p.drawIndexed(g.range[1], 1, g.range[0]);
      }
    p.setIndexBuffer(orig.i, 'uint32');
    for (const d of others) {
      p.setBindGroup(2, d.bg);
      p.drawIndexed(d.range[1], 1, d.range[0]);
    }
  };
  const entry = {
    name: 'interior-relief',
    kind: 'geometry',
    device: dev,
    weight: 1.5,
    min: 0,
    max: 1,
    shots: ['interior'],
    cost: [
      [0, 0],
      [0.05, 0.5],
      [0.25, 0.8],
      [0.5, 0.9],
      [1, 1.25],
    ],
    closeCost: [
      [0, 0],
      [0.05, 0.5],
      [0.5, 0.8],
      [1, 1.2],
    ],
    rate: 2,
    apply(v) {
      q = Math.max(-1, Math.min(1, v));
    },
    tris: () => (active ? drawn : 0),
  };
  (globalThis.__vkQuality ||= { list: [] }).list.push(entry);
  const initMs = performance.now() - t0,
    U = new Float32Array(4);
  return {
    o,
    groups,
    faces: all,
    set q(v) {
      q = v;
    },
    get q() {
      return q;
    },
    set on(v) {
      on = v;
    },
    get on() {
      return on;
    },
    update(F, enc, inside) {
      if (dead || !inside || F.bake || !F.cam) {
        if (!inside) {
          active = false;
          present = null;
        }
        return;
      }
      if (present === null || F.reset || F.cut || o.latch === false) {
        present = q > 0.001;
        grace = 3;
      } else if (grace > 0) {
        grace--;
        if (q > 0.001) present = true;
      } else if (F.override) {
        const dt = F.dt > 0 ? Math.min(F.dt, 0.1) : 1 / 60;
        if (present ? q <= 0.001 : q >= 0.3) away += dt;
        else away = 0;
        if (away > (present ? 0.75 : 2)) {
          present = !present;
          away = 0;
          lastKey = '';
        }
      }
      if (F.reset || F.cut) away = 0;
      if (!on || !present) {
        active = false;
        return;
      }
      const k = o.strength,
        gk = k * o.geo;
      U[0] = k;
      U[1] = o.tilt;
      U[2] = o.cav;
      U[3] = o.shadow;
      dev.queue.writeBuffer(st.ubo, 0, U);
      if (gk !== geoAt) {
        geoAt = gk;
        reset();
        lastKey = '';
        writeGU(gk);
      }
      const c = F.cam,
        key = `${c.position[0].toFixed(4)},${c.position[1].toFixed(4)},${c.position[2].toFixed(4)},${c.fwd[0].toFixed(4)},${c.fwd[1].toFixed(4)},${c.fwd[2].toFixed(4)},${c.tanY.toFixed(4)},${F.width},${F.height},${q.toFixed(2)}`;
      if (key === lastKey && active) return;
      lastKey = key;
      clock++;
      const vis = select(F);
      let todo = [];
      pickSolids(F);
      for (const g of groups) g.vis.length = 0;
      for (const t of vis) {
        t.want = t.kx * 8 + t.ky;
        if (t.slot && t.key === t.want) t.slot.seen = clock;
        else {
          release(t);
          todo.push(t);
        }
      }
      const take = (t) => {
        const s = alloc(sizeOf(t));
        if (!s) return false;
        t.slot = s;
        s.t = t;
        s.seen = clock;
        t.key = t.want;
        return true;
      };
      for (const t of todo)
        if (!take(t)) {
          reset();
          todo = vis.filter(take);
          break;
        }
      const own = dev.createCommandEncoder({ label: 'interior.relief' });
      generate(own, todo);
      let missing = false,
        n = 0,
        at = 0,
        mx = 0;
      for (const t of vis) {
        if (!t.slot) missing = true;
        else t.g.vis.push(t);
      }
      for (const g of groups) {
        g.ir[0] = at;
        for (const t of g.vis) {
          const nx = SIZES[t.kx],
            ny = SIZES[t.ky],
            m = (nx + 2) * (ny + 2);
          LIST[n * 4] = t.slot.at;
          LIST[n * 4 + 1] = nx | (ny << 8) | (t.flip << 16);
          LIST[n * 4 + 2] = at;
          at += m * 6;
          n++;
          if (m > mx) mx = m;
        }
        g.ir[1] = at - g.ir[0];
      }
      if (n) {
        dev.queue.writeBuffer(listB, 0, LIST, 0, n * 4);
        const pass = own.beginComputePass({ label: 'interior.relief.index' });
        pass.setPipeline(P.index);
        pass.setBindGroup(0, GI);
        pass.dispatchWorkgroups(Math.ceil(mx / 64), n);
        pass.end();
      }
      dev.queue.submit([own.finish()]);
      drawn = Math.round(restTris + solidTris + at / 3);
      shown = vis.length;
      active = !missing;
      if (missing) lastKey = '';
    },
    fail(e) {
      if (!dead) ctx.warn('relief: ' + (e.stack || e));
      dead = true;
      active = false;
    },
    stats: () => ({
      on: active,
      q,
      faces: nF,
      linked,
      tiles: tiles.length,
      shown,
      tris: active ? drawn : 0,
      dense: active ? groups.reduce((s, g) => s + g.ir[1] / 3, 0) : 0,
      was: active ? Math.round(groups.reduce((s, g) => s + g.vis.reduce((a, t) => a + t.was, 0), 0)) : 0,
      solid: active ? solidTris - nKR / 3 : 0,
      solidWas: active ? solidWas : 0,
      px: +pxNow.toFixed(1),
      built,
      mb: +(bytes / 1e6).toFixed(1),
      atlas: atlas.format,
      atlasScale: +scale.toFixed(2),
      collectMs: Math.round(st.collectMs),
      initMs: Math.round(initMs),
      bakeMs: Math.round(bakeMs),
      joints: Object.fromEntries(
        groups.filter((g) => g.joints).map((g) => [g.M.key, (g.turned ? 'v' : 'h') + g.joints.length]),
      ),
    }),
    dispose() {
      dead = true;
      active = false;
      st.draw.bindGroups[0] = bg0;
      st.draw.draw = d0;
      const L = globalThis.__vkQuality?.list;
      if (L) {
        const i = L.indexOf(entry);
        if (i >= 0) L.splice(i, 1);
      }
      for (const b of owned) b.destroy();
      atlas?.destroy();
    },
  };
}
