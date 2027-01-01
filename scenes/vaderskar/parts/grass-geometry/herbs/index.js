import { loadBin, loadJSON, loadAtlas, loadImages, unpack } from './gpu.js';
import { shader, prep, SHADOW_WGSL, GRIDS } from './shader.js';
import { place } from './place.js';

export const layers = { ground: false, shrubs: false, herbs: true };
const NLOD = 4;

const LOD_PX = [70, 22, 7],
  LOD_PX2 = [45, 14, 5];

export async function createGrass(env) {
  const none = { update() {}, stats: () => ({ instances: 0 }), dispose() {}, liveSun: true };
  if (env.layers && env.layers.herbs === false) return none;
  const { device: dev, ground: G, layout: L } = env;
  if (G.stage) G.stage.herbEnv = { swardAt: env.swardAt, ground: G, team: env.team };
  const P = (k, d) => (env.param ? +env.param(k, d) : d);
  const t0 = performance.now(),
    tm = {};
  const lap = (k) => {
    tm[k] = Math.round(performance.now() - t0);
  };
  const K = {
    density: [1, 0, 1.5, 'Herb density'],
    sway: [1, 0, 3, 'Wind sway'],
    translucency: [1, 0, 3, 'Leaf translucency'],
    gloss: [1, 0, 3, 'Leaf gloss'],
    selfShadow: [1, 0, 2, 'Self-shadowing'],
    flowers: [1, 0, 1, 'Flowers'],
    age: [1, 0, 2, 'Leaf ageing'],
    albedo: [1, 0.5, 2, 'Albedo'],
    detail: [1, 0.3, 3, 'Detail distance'],
  };
  const params = { relief: 1, debug: 0, sky: 1, swardOcc: 1, bedShadow: 1 },
    knobs = { debug: 0 };
  for (const k in K) {
    params[k] = K[k][0];
    knobs[k] = { value: K[k][0], min: K[k][1], max: K[k][2], step: 0.01, label: K[k][3] };
  }
  for (const k in params) params[k] = P(k, params[k]);
  const [meta, raw, imgs] = await Promise.all([
    loadJSON(env, 'plants.json'),
    loadBin(env, 'plants.bin'),
    loadImages(env),
  ]);
  const bin = unpack(raw, meta),
    atlas = await loadAtlas(env, meta.atlas, imgs);
  lap('load');
  const OF = new Float32Array(bin),
    OU = new Uint32Array(bin),
    W = meta.words;
  const models = meta.models;
  for (const m of models) {
    let s = 0,
      wsum = 0;
    for (let i = m.first; i < m.first + m.n; i++) {
      const mode = (OU[i * W + 8] >> 8) & 7;
      if (mode === 1) continue;
      const sz = mode === 2 || mode === 3 ? OF[i * W + 4] * 2 : Math.max(OF[i * W + 3], OF[i * W + 4] * 2);
      s += sz * sz;
      wsum += sz;
    }
    m.organ = wsum ? s / wsum : 0.05;
    m.size = Math.max(m.top, m.rad * 1.6);
  }
  const inst = [];
  const Y = G.chapel;
  let bed = null;
  if (Y && P('bed', 1)) {
    const B = meta.bed,
      kx = (Y.halfW - Y.porch.halfW) / (B.halfW - B.pw),
      kz = (Y.porch.front - Y.halfD) / (B.front - B.halfD);
    const map = (x, z) => [(Y.porch.halfW + (x - B.pw) * kx) * Y.side, Y.halfD + (z - B.halfD) * kz];
    const capAt = G.capAt || Y.capAt || (() => 99);
    let lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const m of models) {
      if (!m.bed) continue;
      const [cx, cz] = Y.toWorld(...map(m.at[0], m.at[1])),
        cy = G.heightAt(cx, cz);
      for (let i = m.first; i < m.first + m.n; i++) {
        const b = i * W,
          [lx, lz] = map(m.at[0] + OF[b], m.at[1] + OF[b + 2]),
          [wx, wz] = Y.toWorld(lx, lz);
        const dx = wx - cx,
          dz = wz - cz,
          c = Math.cos(Y.rotY),
          s = Math.sin(Y.rotY);
        OF[b] = c * dx - s * dz;
        OF[b + 2] = s * dx + c * dz;
        if (Y.side < 0) {
          for (const o of [5, 6]) {
            const v = OU[b + o];
            OU[b + o] = ((v & ~255) | (-((v << 24) >> 24) & 255)) >>> 0;
          }
        }
        const g = G.heightAt(wx, wz),
          cap = capAt(wx, wz);
        if (OF[b + 1] > cap) OF[b + 1] = Math.max(0, cap - 0.03);
        OF[b + 15] = g - cy;
        lo = [Math.min(lo[0], wx), Math.min(lo[1], g), Math.min(lo[2], wz)];
        hi = [Math.max(hi[0], wx), Math.max(hi[1], g + 0.6), Math.max(hi[2], wz)];
      }
      inst.push({
        m,
        x: cx,
        y: cy,
        z: cz,
        rot: Y.rotY,
        sy: 1,
        sx: 1,
        sward: 0,
        tint: [1, 1, 1],
        ph: 0,
        cap: 9,
        drape: 0,
        flags: 1,
        rank: 0,
        bias: 2.2,
      });
    }
    if (lo[0] < hi[0])
      bed = {
        c: lo.map((v, i) => (v + hi[i]) / 2),
        r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.2,
      };
  }
  const lib = {};
  for (const m of models) if (!m.bed) (lib[m.name] ||= []).push(m);
  let placed = {};
  if (P('scatter', 1) && Object.keys(lib).length) {
    const pl = place(env, lib, P);
    placed = pl.info || {};
    for (const p of pl) inst.push(p);
  }
  lap('place');
  const N = inst.length;
  if (!N) return none;
  const CELL = 16;
  for (const p of inst) p.cell = Math.floor(p.x / CELL) * 4096 + Math.floor(p.z / CELL);
  inst.sort((a, b) => a.cell - b.cell);
  const I = new Float32Array(N * 16),
    cells = [];
  inst.forEach((p, i) => {
    I.set(
      [
        p.x,
        p.y,
        p.z,
        p.sy,
        Math.cos(p.rot),
        Math.sin(p.rot),
        p.sx,
        p.sward,
        ...p.tint,
        p.ph,
        p.cap,
        p.drape,
        p.flags,
        p.lift || 0,
      ],
      i * 16,
    );
    p.i = i;
    p.r = Math.hypot(p.m.rad * p.sx, p.m.top * p.sy + (p.lift || 0)) + 0.1;
    p.cy = p.y + (p.m.top * p.sy + (p.lift || 0)) * 0.5;
    let c = cells[cells.length - 1];
    if (!c || c.key !== p.cell)
      cells.push((c = { key: p.cell, a: i, b: i, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    c.b = i + 1;
    [p.x, p.cy, p.z].forEach((v, k) => {
      c.lo[k] = Math.min(c.lo[k], v - p.r);
      c.hi[k] = Math.max(c.hi[k], v + p.r);
    });
  });
  for (const c of cells) {
    c.c = c.lo.map((v, k) => (v + c.hi[k]) / 2);
    c.r = Math.hypot(...c.lo.map((v, k) => c.hi[k] - v)) / 2;
  }
  const BU = GPUBufferUsage,
    SS = GPUShaderStage;
  const mk = (data, usage) => {
    const b = dev.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | BU.COPY_DST });
    dev.queue.writeBuffer(b, 0, data.buffer || data, data.byteOffset || 0, data.byteLength);
    return b;
  };
  const obuf = mk(new Uint8Array(bin), BU.STORAGE),
    ibuf = mk(I, BU.STORAGE);
  const tiles = new Float32Array(meta.atlas.tiles.length * 12);
  meta.atlas.tiles.forEach((t, i) => {
    for (let k = 0; k < 8; k++) {
      const f = (k / 7) * 8,
        j = Math.min(7, f | 0);
      tiles[i * 12 + k] = Math.max(0.15, t.env[j] + (t.env[j + 1] - t.env[j]) * (f - j));
    }
    tiles.set([t.under, t.mat, t.cov, 1], i * 12 + 8);
  });
  const tbuf = mk(tiles, BU.STORAGE);
  const maxO = Math.max(...models.map((m) => m.n));
  const grids = [];
  let total = 0;
  for (const [nu, nv] of GRIDS) {
    grids.push({ first: total, per: nu * nv * 6 });
    total += nu * nv * 6 * maxO;
  }
  const idx = new Uint32Array(total);
  let w = 0;
  for (const [nu, nv] of GRIDS)
    for (let o = 0; o < maxO; o++) {
      const b = o * (nu + 1) * (nv + 1);
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = b + j * (nu + 1) + i,
            c = a + nu + 1;
          idx[w++] = a;
          idx[w++] = c;
          idx[w++] = a + 1;
          idx[w++] = a + 1;
          idx[w++] = c;
          idx[w++] = c + 1;
        }
    }
  const idxb = mk(idx, BU.INDEX);
  const bits = (f) => (Math.round(f * 4096) << 16) >>> 0;
  const BEDK = [
    [1, 1],
    [0.85, 1.03],
    [0.6, 1.08],
    [0.4, 1.15],
  ];
  const lodOf = (m, l) => (m.bed ? [Math.max(1, Math.round(m.n * BEDK[l][0])), BEDK[l][1]] : m.keep[l]);
  const casters = inst.filter((p) => p.flags & 1 || p.cast);
  const MAXV = N * 2 + 16;
  const vbuf = dev.createBuffer({ size: (MAXV + casters.length + 1) * 16, usage: BU.STORAGE | BU.COPY_DST });
  const fixed = new Uint32Array(Math.max(1, casters.length) * 4);
  casters.forEach((p, i) => {
    const [n, g] = lodOf(p.m, 2);
    fixed.set([p.i, p.m.first, (2 | bits(g)) >>> 0, 0], i * 4);
    p.castN = n;
    p.castI = MAXV + i;
  });
  dev.queue.writeBuffer(vbuf, MAXV * 16, fixed);
  const U = new Float32Array(44),
    ubuf = dev.createBuffer({ size: 176, usage: BU.UNIFORM | BU.COPY_DST });
  let pixA = 0.001;
  {
    const Wm = meta.wind,
      Wd = env.wind || { dir: [0.8, -0.6], speed: 5.5 };
    let d = Array.from(Wd.dir || [1, 0]);
    if (d.length === 3) d = [d[0], d[2]];
    const l = Math.hypot(d[0], d[1]) || 1,
      sp = Wd.speed ?? 4,
      r = sp / Wm.speed;
    U.set(
      [
        d[0] / l,
        d[1] / l,
        Wm.c * Math.min(1.3, Math.max(0.6, 0.5 + 0.5 * r)),
        0.6 * Math.min(1.6, r ** 1.3),
        Wm.len,
        Wm.wid,
        Wm.buff,
        Wm.mean,
      ],
      36,
    );
  }
  const writeU = () => {
    U.set(
      [
        params.albedo,
        params.translucency,
        params.selfShadow,
        params.sway,
        params.gloss,
        params.relief,
        params.age,
        params.debug,
        params.flowers,
        params.sky,
        bed ? params.bedShadow : 0,
        params.swardOcc,
      ],
      0,
    );
    U[15] = pixA;
    dev.queue.writeBuffer(ubuf, 0, U);
  };
  writeU();
  const samp = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });
  const SM = bed ? 2048 : 4;
  const dtex = dev.createTexture({
    size: [SM, SM],
    format: 'depth32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const dcmp = dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
  const VF = SS.VERTEX | SS.FRAGMENT;
  const ents = [
    { buffer: { type: 'uniform' } },
    ...[0, 1, 2, 3].map(() => ({ buffer: { type: 'read-only-storage' } })),
    { texture: { viewDimension: '2d-array' } },
    { texture: { viewDimension: '2d-array' } },
    { sampler: {} },
  ];
  const res = [
    { buffer: ubuf },
    { buffer: obuf },
    { buffer: ibuf },
    { buffer: vbuf },
    { buffer: tbuf },
    atlas.C.createView({ dimension: '2d-array' }),
    atlas.N.createView({ dimension: '2d-array' }),
    samp,
  ];
  const layout = (e, visibility = VF) =>
    dev.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, visibility, ...x })) });
  const group = (l, r) =>
    dev.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource })) });
  const MAXO = 160000,
    MAXJ = 8192;
  const pbuf = dev.createBuffer({ size: MAXO * 32, usage: BU.STORAGE }),
    jbuf = dev.createBuffer({ size: MAXJ * 16, usage: BU.STORAGE | BU.COPY_DST });
  const wbuf = mk(new Uint8Array(raw.slice(meta.count * meta.cw)), BU.STORAGE);
  const bgl = layout([
    ...ents,
    { texture: { sampleType: 'depth' } },
    { sampler: { type: 'comparison' } },
    { buffer: { type: 'read-only-storage' } },
  ]);
  const bg = group(bgl, [...res, dtex.createView(), dcmp, { buffer: pbuf }]);
  const has = (fn) => new RegExp(`fn\\s+${fn}\\s*\\(`).test(env.commonWGSL || '');
  const feats = { vis1: has('gSunVis1'), outA: has('gOutA'), lit: !!env.hasLit };
  const cgl = dev.createBindGroupLayout({
    entries: [
      ...[0, 1, 2, 3].map((binding) => ({ binding, visibility: SS.COMPUTE, ...ents[binding] })),
      { binding: 10, visibility: SS.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 11, visibility: SS.COMPUTE, buffer: { type: 'storage' } },
      { binding: 12, visibility: SS.COMPUTE, buffer: { type: 'read-only-storage' } },
    ],
  });
  const cbg = dev.createBindGroup({
    layout: cgl,
    entries: [
      ...[0, 1, 2, 3].map((binding) => ({ binding, resource: res[binding] })),
      { binding: 10, resource: { buffer: jbuf } },
      { binding: 11, resource: { buffer: pbuf } },
      { binding: 12, resource: { buffer: wbuf } },
    ],
  });
  const cmod = dev.createShaderModule({ code: env.commonWGSL + '\n' + prep(feats) });
  const cpipeP = dev.createComputePipelineAsync({
    layout: dev.createPipelineLayout({ bindGroupLayouts: [env.frameBGL, cgl] }),
    compute: { module: cmod, entryPoint: 'main' },
  });
  cpipeP.catch(async () => {
    const i = await cmod.getCompilationInfo();
    console.error(
      i.messages
        .filter((m) => m.type === 'error')
        .map((m) => m.lineNum + ' ' + m.message)
        .join('\n'),
    );
  });
  let shadowPipe = null,
    sbg = null;
  const bedI = casters.filter((p) => p.flags & 1);
  if (bed) {
    const sl = layout(ents);
    sbg = group(sl, res);
    const mod = dev.createShaderModule({ code: SHADOW_WGSL });
    shadowPipe = await dev.createRenderPipelineAsync({
      layout: dev.createPipelineLayout({ bindGroupLayouts: [dev.createBindGroupLayout({ entries: [] }), sl] }),
      vertex: { module: mod, entryPoint: 'vsS' },
      fragment: { module: mod, entryPoint: 'fsS', targets: [] },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
  }
  let sList = null;
  if (bed) {
    sList = dev.createBuffer({ size: bedI.length * 16, usage: BU.STORAGE | BU.COPY_DST });
    const a = new Uint32Array(bedI.length * 4);
    bedI.forEach((p, i) => a.set([p.i, p.m.first, 1, bits(1)], i * 4));
    dev.queue.writeBuffer(sList, 0, a);
    sbg = group(
      shadowPipe.getBindGroupLayout(1),
      res.map((r, i) => (i === 3 ? { buffer: sList } : r)),
    );
  }
  const norm = (d) => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function bakeShadow(dir) {
    if (!bed) return;
    const s = norm(dir),
      r = norm(cross(Math.abs(s[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], s)),
      u = cross(s, r),
      R = bed.r,
      c = bed.c;
    U.set(
      [
        r[0] / R,
        r[1] / R,
        r[2] / R,
        -dot(r, c) / R,
        u[0] / R,
        u[1] / R,
        u[2] / R,
        -dot(u, c) / R,
        -s[0] / (2 * R),
        -s[1] / (2 * R),
        -s[2] / (2 * R),
        0.5 + dot(s, c) / (2 * R),
      ],
      16,
    );
    U.set([1 / SM, 2 * R, 1, 0, s[0], s[1], s[2], 0], 28);
    writeU();
    const enc = dev.createCommandEncoder(),
      p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: dtex.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
    p.setPipeline(shadowPipe);
    p.setBindGroup(1, sbg);
    p.setIndexBuffer(idxb, 'uint32');
    bedI.forEach((b, i) => p.drawIndexed(b.m.n * grids[1].per, 1, grids[1].first, 0, i));
    p.end();
    dev.queue.submit([enc.finish()]);
  }
  bakeShadow(Array.from(env.sun.dir));
  const vis = new Uint32Array(MAXV * 4),
    pl = new Float32Array(16),
    last = new Float32Array(16).fill(NaN);
  const buckets = new Map();
  models.forEach((m, i) => {
    m.id = i;
  });
  const jobs = new Uint32Array(MAXJ * 4);
  let njobs = 0;
  let cmds = [],
    stats = { visible: 0, triangles: 0, organs: 0 },
    dirty = true;
  const force = P('forceLod', -1),
    minPx = P('minPx', 5);
  const lists = new Array(models.length * NLOD);
  function cull(f) {
    const M = f.viewProj;
    if (!M) return;
    const held = !!f.shot && !!f.lodEye;
    let pa = f.pixelAngle || (2 * Math.tan(((f.fovY || 50) * Math.PI) / 360)) / (f.height || 1080);
    const fov = held && f.shot.mid?.fovY;
    if (fov) pa = (2 * Math.tan((fov * Math.PI) / 360)) / (f.height || 1080);
    const base = f.main?.lodScale;
    if (base > 0 && f.lodScale > 0) pa *= f.lodScale / base;
    let same = !dirty && pa === pixA;
    for (let i = 0; i < 16 && same; i++) if (M[i] !== last[i]) same = false;
    if (same) return;
    last.set(M);
    dirty = false;
    const eye = f.lodEye || f.camPos;
    pixA = pa;
    U.set([eye[0], eye[1], eye[2]], 12);
    writeU();
    for (let k = 0; k < 4; k++) {
      const a = k >> 1,
        sg = k & 1 ? -1 : 1;
      const x = M[3] + sg * M[a],
        y = M[7] + sg * M[4 + a],
        z = M[11] + sg * M[8 + a],
        ww = M[15] + sg * M[12 + a],
        l = Math.hypot(x, y, z) || 1;
      pl.set([x / l, y / l, z / l, ww / l], k * 4);
    }
    const inside = (x, y, z, r) => {
      for (let k = 0; k < 16; k += 4) if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -r) return false;
      return true;
    };
    for (const b of buckets.values()) b.length = 0;
    const q = params.detail / pa,
      dens = params.density;
    const put = (p, l, fade) => {
      const key = p.m.id * NLOD + l;
      let b = lists[key];
      if (!b) {
        b = lists[key] = [];
        buckets.set(key, b);
      }
      b.push(p.i, fade);
    };
    for (const c of cells) {
      if (!inside(c.c[0], c.c[1], c.c[2], c.r)) continue;
      for (let i = c.a; i < c.b; i++) {
        const p = inst[i];
        if (p.rank > dens && !(p.flags & 1)) continue;
        if (!inside(p.x, p.cy, p.z, p.r)) continue;
        const d = Math.max(0.3, Math.hypot(p.x - eye[0], p.cy - eye[1], p.z - eye[2]));
        const sc = (p.sx + p.sy) * 0.5,
          bias = p.bias || 1;
        const px = ((p.m.organ * sc * q) / d) * bias;
        const whole = (p.m.size * sc) / pa / d;
        const lim = (p.m.far || minPx) * (0.7 + 0.6 * ((p.ph * 7.13) % 1));
        if (!(p.flags & 1) && whole < lim) continue;
        if (p.flags & 1 && whole < 3) continue;
        const T = p.flags & 1 ? LOD_PX : LOD_PX2;
        const l = force >= 0 ? force : px > T[0] ? 0 : px > T[1] ? 1 : px > T[2] ? 2 : 3;
        let fade = 0;
        if (!(p.flags & 1) && whole < lim * 1.25) fade = Math.max(1, Math.round((255 * (whole / lim - 1)) / 0.25));
        else if (!held && force < 0 && l < 3 && px < T[l] * 1.2) {
          fade = Math.max(1, Math.round((255 * (px / T[l] - 1)) / 0.2));
          put(p, l + 1, fade | 256);
        }
        put(p, l, fade);
      }
    }
    cmds = [];
    let n = 0,
      tris = 0,
      org = 0;
    njobs = 0;
    for (let l = 0; l < NLOD; l++)
      for (const [key, b] of buckets) {
        if (!b.length || key % NLOD !== l) continue;
        const m = models[(key / NLOD) | 0];
        let [cnt, g] = lodOf(m, l);
        if (m.bed && dens < 1) {
          cnt = Math.max(1, Math.round(cnt * (0.3 + 0.7 * dens)));
        }
        const gb = bits(g),
          s = n;
        for (let i = 0; i < b.length && n < MAXV; i += 2) {
          if (org + cnt > MAXO || njobs + (cnt >> 6) + 1 >= MAXJ) break;
          vis[n * 4] = b[i];
          vis[n * 4 + 1] = m.first;
          vis[n * 4 + 2] = (l | (b[i + 1] << 2) | gb) >>> 0;
          vis[n * 4 + 3] = org;
          for (let k = 0; k < cnt; k += 64) {
            const j = njobs++ * 4;
            jobs[j] = n;
            jobs[j + 1] = k;
            jobs[j + 2] = Math.min(64, cnt - k);
          }
          org += cnt;
          n++;
        }
        if (n === s) continue;
        cmds.push(cnt * grids[l].per, n - s, grids[l].first, s);
        tris += ((cnt * grids[l].per) / 3) * (n - s);
      }
    if (n) {
      jobs.fill(0, njobs * 4, Math.ceil(njobs / 1024) * 4096);
      dev.queue.writeBuffer(vbuf, 0, vis, 0, n * 4);
      dev.queue.writeBuffer(jbuf, 0, jobs, 0, Math.min(MAXJ, Math.ceil(njobs / 1024) * 1024) * 4);
    }
    stats = { visible: n, triangles: tris, organs: org, draws: cmds.length / 4 };
  }
  const cpipe = await cpipeP;
  const handle = env.addDrawable({
    label: 'herbs',
    code: shader(feats),
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'none',
    castShadow: casters.length > 0 && P('cast', 1) > 0,
    maxCascade: 1,
    bake: false,
    draw: (p, f) => {
      if (!cmds.length) return;
      p.setIndexBuffer(idxb, 'uint32');
      for (let i = 0; i < cmds.length; i += 4) p.drawIndexed(cmds[i], cmds[i + 1], cmds[i + 2], 0, cmds[i + 3]);
    },
    drawShadow: (p, f) => {
      const sh = f.shadow || { center: f.camPos, radius: 40 },
        R = (sh.radius || 40) + 5,
        c = sh.center;
      p.setIndexBuffer(idxb, 'uint32');
      for (const o of casters)
        if (Math.abs(o.x - c[0]) < R && Math.abs(o.z - c[2]) < R)
          p.drawIndexed(o.castN * grids[2].per, 1, grids[2].first, 0, o.castI);
    },
  });
  lap('total');
  return {
    update(t, f) {
      cull(f);
    },
    prepareStage: 'afterCull',
    prepare(enc, f) {
      cull(f);
      if (!njobs || handle.hidden) return;
      const p = enc.beginComputePass({ label: 'herbs-prep' });
      p.setPipeline(cpipe);
      p.setBindGroup(0, env.frameBG);
      p.setBindGroup(1, cbg);
      p.dispatchWorkgroups(Math.min(njobs, 1024), Math.ceil(njobs / 1024));
      p.end();
    },
    setSun(dir, s) {
      bakeShadow(Array.from(dir?.dir || s?.dir || dir));
    },
    params: knobs,
    setParams(o) {
      for (const k in o) if (k in params) params[k] = +o[k];
      dirty = true;
      writeU();
    },
    stats: () => ({ instances: N, models: models.length, ...stats, ms: tm, ...placed }),
    dispose() {
      handle.hidden = true;
      for (const b of [pbuf, jbuf, wbuf, obuf, ibuf, tbuf, idxb, vbuf, ubuf, dtex, atlas.C, atlas.N, sList])
        b?.destroy();
    },
  };
}
