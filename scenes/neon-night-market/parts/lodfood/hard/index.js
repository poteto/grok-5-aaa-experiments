import { WORN_ZONES } from '../../kitchen/layout.js';
import { buf, shader, viewProj } from '../../../core/gpu.js';
import * as C from '../lod-contract.js';
import { buildMesh } from './mesh.js';
import { layout, mapVerts, AW, AH_USED } from './layout.js';
import { bakeWGSL, bakeMain, resolveWGSL, mipWGSL } from './relief.js';
import { patch, tables, LOOK, ISL } from './shade.js';

const ERRORS = [0, 0.00042, 0.0006, 0.0018];
const MIPS = 5;

function controls(cfg, S) {
  cfg = cfg || {};
  if (!cfg.c && cfg.err !== undefined && cfg.on !== undefined) cfg = { ...cfg, c: cfg };
  const c = cfg.c || C.cfg(S, 'food');
  const raw = cfg.opts ?? (S.opts && S.opts.lodfood);
  const o = raw && typeof raw === 'object' ? raw : {};
  let pin = cfg.c
    ? c.pin
    : cfg.pin === true
      ? 0
      : typeof cfg.pin === 'number' && cfg.pin >= 0
        ? cfg.pin | 0
        : (c.pin ?? -1);
  if (pin === undefined || pin === null || pin === false) pin = -1;
  const err = +(cfg.c ? c.err : (cfg.tau ?? c.err)) || 1,
    gain = +(cfg.c ? c.gain : (cfg.strength ?? c.gain ?? 1));
  const h = o.hard && typeof o.hard === 'object' ? o.hard : {};
  return {
    on: c.on !== false && o.hard !== 0 && o.hard !== false,
    err,
    pin,
    gain: Math.max(0, Math.min(2, isFinite(gain) ? gain : 1)),
    debug: !!(cfg.c ? c.debug : (cfg.debug ?? c.debug)),
    clay: !!(cfg.clay || o.clay || c.clay),
    o: h,
    shadow: c.shadow ?? 3 * err,
  };
}

export async function makeHard(host, K, ctx, cfg) {
  try {
    return await build(host, K, ctx, cfg);
  } catch (e) {
    console.warn('lodfood hard: ' + ((e && e.stack) || e));
    if (cfg && cfg.opts && cfg.opts.hardThrow) throw e;
    return null;
  }
}

async function build(host, K, ctx, cfg) {
  const t0 = performance.now(),
    d = host.d,
    S = host.S || {};
  let cur = controls(cfg, S);
  if (
    (!cur.on && !cur.clay) ||
    !ctx ||
    !ctx.split ||
    !ctx.split.split ||
    !ctx.G ||
    !ctx.L0 ||
    !ctx.L1 ||
    !ctx.ib ||
    !ctx.g0 ||
    !K ||
    !K.drive
  )
    return null;
  let src =
    typeof ctx.src === 'string' ? ctx.src : (ctx.src && ctx.src.hard) || (ctx.ALT && ctx.ALT.src && ctx.ALT.src.hard);
  if (!src) {
    const { surfLive } = await import('../../kitchen/wgsl.js');
    src = surfLive({ ...(K.O && K.O.shade), aoHalf: ctx.aoHalf || 0, part: 'hard' });
  }
  if (!src) return null;
  if (ctx.ALT && ctx.ALT.ok && ctx.ALT.cfg && !src.includes('const ALT0')) {
    const { splice } = await import('../../kitchen/alt/comp.js');
    src = splice(src, ctx.ALT.cfg, 'hard') || src;
  }
  const O = cur.o,
    look = { ...LOOK };
  for (const k in O.look || {}) look[k] = O.look[k];
  const errors = O.errors || ERRORS;
  const code = patch(src, O.wornZones || WORN_ZONES.slice(), K.drive.burner || { x: 0, top: 0, z: 0 });
  const modP = shader(d, code, 'k-surf');
  modP.catch(() => {});
  const M = buildMesh(ctx.G, ctx.split.split, K, { density: O.density });
  if (!M.islands.length) return null;
  const Lo = layout(M.F, M.ext),
    MAP = mapVerts(ctx.G, M, Lo),
    v = ctx.G.v;
  const X = new Float32Array(M.nv * 16);
  const info = new Float32Array(256 + 2 * 16384),
    kc = new Float32Array(256);
  let lipTop = 0.25,
    best = -9;
  for (let i = 0; i < M.nv; i++) {
    const a = i * 8,
      m = i * 12,
      x = i * 16,
      part = M.AX[a + 6];
    if (!part) continue;
    X[x] = M.AX[a];
    X[x + 1] = M.AX[a + 1];
    X[x + 2] = M.AX[a + 2];
    X[x + 3] = MAP[m + 3];
    X[x + 4] = MAP[m];
    X[x + 5] = MAP[m + 1];
    X[x + 6] = MAP[m + 2];
    for (let k = 0; k < 4; k++) {
      X[x + 8 + k] = MAP[m + 4 + k];
      X[x + 12 + k] = MAP[m + 8 + k];
    }
    if (part === 3) {
      const b = Math.floor(MAP[m] * 256) & 255;
      info[b] = Math.max(info[b], v[i * 20 + 17]);
      kc[b] = 1;
    }
    if (part === 12 && MAP[m + 1] < 1 && M.AX[a + 1] > best) {
      best = M.AX[a + 1];
      lipTop = MAP[m + 1];
    }
  }
  for (let b = 0; b < 256; b++)
    if (!kc[b]) {
      let l = 1,
        r = 1;
      while (l < 256 && !kc[(b - l) & 255]) l++;
      while (r < 256 && !kc[(b + r) & 255]) r++;
      if (l < 256) info[b] = info[(b - l) & 255] * (r / (l + r)) + info[(b + r) & 255] * (l / (l + r));
    }
  let maps = null;
  try {
    maps = (await import('../../kitchen/steel-maps.js')).steelMaps(K.food);
  } catch (e) {
    maps = null;
  }
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const r = Math.hypot((i + 0.5) / 64 - 1, (j + 0.5) / 64 - 1);
      let cr = Math.min(1, Math.max(0, (r - 0.82) / 0.15)),
        wo = Math.min(1, Math.max(0, (0.85 - r) / 0.3));
      if (maps && maps.wear && maps.tex) {
        const n = maps.size,
          q = n / 128;
        let a = 0,
          b = 0;
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 4; x++) {
            const o = (Math.floor(j * q + (y * q) / 4) * n + Math.floor(i * q + (x * q) / 4)) * 4 + 2;
            a += maps.wear.data[o];
            b += maps.tex.data[o];
          }
        cr = a / 4080;
        wo = b / 4080;
      }
      info[256 + j * 128 + i] = cr;
      info[256 + 16384 + j * 128 + i] = wo;
    }
  const up = Math.atan2(Lo.g0.e2[1], Lo.g0.e1[1]) / (Math.PI * 2) + 0.5;
  const face = (g, d) =>
    (Math.atan2(g.e2[0] * d[0] + g.e2[1] * d[1] + g.e2[2] * d[2], g.e1[0] * d[0] + g.e1[1] * d[1] + g.e1[2] * d[2]) /
      (Math.PI * 2) +
      1.5) %
    1;
  const owned = [];
  const own = (r) => (owned.push(r), r);
  const cp = async (c, e, l) =>
    d.createComputePipelineAsync({ layout: 'auto', compute: { module: await shader(d, c, l), entryPoint: e } });
  const V_ = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    RO = { buffer: { type: 'read-only-storage' } };
  const L2 = d.createBindGroupLayout({
    entries: [RO, RO, RO, { texture: {} }, { texture: {} }, { sampler: {} }].map((e, i) => ({
      binding: i,
      visibility: V_,
      ...e,
    })),
  });
  const pl = (...b) => d.createPipelineLayout({ bindGroupLayouts: b });
  const pipes = modP.then((mod) =>
    Promise.all([
      d.createRenderPipelineAsync({
        layout: pl(ctx.L0, L2empty(d), L2),
        vertex: { module: mod, entryPoint: 'vpre' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      }),
      d.createRenderPipelineAsync({
        layout: pl(ctx.L0, ctx.L1, L2),
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
      }),
    ]),
  );
  pipes.catch(() => {});
  const bi = { pinU: up, lipTop, face0: face(Lo.g0, [-0.8, 0.6, 0]), face1: face(Lo.g1, [-0.7, 0.7, 0]) };
  const LB = d.createBindGroupLayout({
    entries: [
      RO,
      { storageTexture: { access: 'write-only', format: 'rgba16float' } },
      { buffer: { type: 'uniform' } },
    ].map((e, i) => ({ binding: i, visibility: GPUShaderStage.COMPUTE, ...e })),
  });
  const [cR, cM, cB] = await Promise.all([
    cp(resolveWGSL(Lo), 'resolve', 'lodh-resolve'),
    cp(mipWGSL, 'down', 'lodh-mip'),
    shader(d, bakeWGSL(Lo, M.F, bi) + bakeMain(Lo), 'lodh-bake').then((module) =>
      d.createComputePipelineAsync({ layout: pl(LB), compute: { module, entryPoint: 'bake' } }),
    ),
  ]);
  const bg = (p, r) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: r.map((x, i) => ({ binding: i, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const tmp = d.createTexture({
    size: [AW, AH_USED],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const mkT = () =>
    own(
      d.createTexture({
        size: [AW, AH_USED],
        mipLevelCount: MIPS,
        format: 'rgba8unorm',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      }),
    );
  const T1 = mkT(),
    T2 = mkT(),
    lv = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const ib0 = buf(d, info);
  const jobs = [];
  {
    const e = d.createCommandEncoder(),
      p = e.beginComputePass(),
      run = (c, r, w, h) => {
        p.setPipeline(c);
        p.setBindGroup(0, bg(c, r));
        p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      };
    const tv = tmp.createView();
    p.setPipeline(cB);
    for (const t of Lo.tiles) {
      const jb = buf(d, new Uint32Array([t.id, 0, 0, 0]), GPUBufferUsage.UNIFORM);
      jobs.push(jb);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: LB,
          entries: [{ buffer: ib0 }, tv, { buffer: jb }].map((resource, binding) => ({ binding, resource })),
        }),
      );
      p.dispatchWorkgroups(Math.ceil(t.rect[2] / 8), Math.ceil(t.rect[3] / 8));
    }
    run(cR, [tmp.createView(), lv(T1, 0), lv(T2, 0)], AW, AH_USED);
    for (const T of [T1, T2]) for (let m = 1; m < MIPS; m++) run(cM, [lv(T, m - 1), lv(T, m)], AW >> m, AH_USED >> m);
    p.end();
    d.queue.submit([e.finish()]);
  }
  const total = M.levels.reduce((s, l) => s + l.idx.length, 0) + M.rest.length,
    all = new Uint32Array(total);
  let off = 0;
  for (const l of M.levels) {
    all.set(l.idx, off);
    l.off = off;
    off += l.idx.length;
  }
  all.set(M.rest, off);
  const restOff = off;
  const ib = own(buf(d, all, GPUBufferUsage.INDEX)),
    xb = own(buf(d, X)),
    pb = own(buf(d, M.PT));
  const HF = new Float32Array((ISL + M.islands.length) * 4);
  tables(Lo, look, HF);
  const hb = own(buf(d, HF));
  const g2 = d.createBindGroup({
    layout: L2,
    entries: [
      { buffer: hb },
      { buffer: xb },
      { buffer: pb },
      T1.createView(),
      T2.createView(),
      d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
    ].map((resource, binding) => ({ binding, resource })),
  });
  const [pPre, pSu] = await pipes;
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.destroy();
    ib0.destroy();
    jobs.forEach((j) => j.destroy());
  });
  let expo = null;
  try {
    expo = (await import('../../../core/look.js')).exposureAt;
  } catch (e) {
    /* fixed */
  }
  const bytes = all.byteLength + X.byteLength + M.PT.byteLength + HF.byteLength + Math.round(AW * AH_USED * 8 * 1.333);
  const before = ctx.split.split / 3,
    restT = M.rest.length / 3,
    source = M.levels[0].idx.length / 3 + restT;
  const geoBytes = all.byteLength + X.byteLength + M.PT.byteLength + HF.byteLength;
  const loadMs = performance.now() - t0;
  const draws = new Uint32Array(4096 * 2);
  let nd = 0,
    active = false,
    drawn = before,
    ms = 0;
  const cnt = [0, 0, 0, 0];
  const planes = new Float32Array(20),
    FR = new Float32Array(36);
  FR.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const groups = {};
  for (const s of M.islands) {
    const g = (groups[s.group] ||= { level: 3, levels: 4, source: 0, drawn: 0, errPx: 0, base: 0 });
    g.source += s.tris[0];
    g.base += s.base;
    s.g = g;
  }
  const emit = (a, n) => {
    if (!n) return;
    if (nd && draws[nd * 2 - 2] + draws[nd * 2 - 1] === a) {
      draws[nd * 2 - 1] += n;
      return;
    }
    draws[nd * 2] = a;
    draws[nd * 2 + 1] = n;
    nd++;
  };
  function select(e, t, cam, W, H, c2) {
    const s0 = performance.now();
    if (!cam || !cam.position) {
      active = false;
      return;
    }
    if (c2) cur = controls(c2, S);
    active = false;
    nd = 0;
    drawn = before;
    cnt.fill(0);
    for (const k in groups) {
      const g = groups[k];
      g.level = 3;
      g.drawn = 0;
      g.errPx = 0;
    }
    const flags = (cur.debug && cur.on ? 1 : 0) | (cur.clay ? 2 : 0);
    if ((!cur.on && !cur.clay) || (cur.gain <= 0 && !flags)) {
      cnt[3] = before;
      ms = performance.now() - s0;
      return;
    }
    if (!cam.target || !(cam.fovY > 0)) {
      cnt[3] = before;
      return;
    }
    H = H || 960;
    W = W || H;
    const U = viewProj(cam, W / H),
      k = C.scale(cam.fovY, H),
      eye = cam.position;
    const refK = H > 0 ? (k * 1080) / H : k;
    FR.set(K.drive.wok(t), 12);
    FR.set(K.drive.ladle(t), 24);
    for (let i = 0; i < 4; i++) {
      const r = i >> 1,
        sg = i & 1 ? -1 : 1;
      let l = 0;
      for (let j = 0; j < 4; j++) planes[i * 4 + j] = U[j * 4 + 3] + sg * U[j * 4 + r];
      l = Math.hypot(planes[i * 4], planes[i * 4 + 1], planes[i * 4 + 2]);
      for (let j = 0; j < 4; j++) planes[i * 4 + j] /= l;
    }
    {
      let l = Math.hypot(U[3], U[7], U[11]);
      for (let j = 0; j < 4; j++) planes[16 + j] = U[j * 4 + 3] / l;
    }
    const sel = { err: cur.err, pin: cur.on ? cur.pin : 3 },
      gain = cur.on ? cur.gain : 0;
    let any = false;
    drawn = restT;
    for (const s of M.islands) {
      const o = s.frame * 12;
      let dmin = 1e9;
      for (const c of s.clusters) {
        const [x, y, z] = c.c,
          wx = FR[o] * x + FR[o + 1] * y + FR[o + 2] * z + FR[o + 3],
          wy = FR[o + 4] * x + FR[o + 5] * y + FR[o + 6] * z + FR[o + 7],
          wz = FR[o + 8] * x + FR[o + 9] * y + FR[o + 10] * z + FR[o + 11];
        let vis = true;
        for (let i = 0; i < 20; i += 4)
          if (planes[i] * wx + planes[i + 1] * wy + planes[i + 2] * wz + planes[i + 3] < -c.r) {
            vis = false;
            break;
          }
        c.vis = vis;
        if (!vis) continue;
        const ex = eye[0] - wx,
          ey = eye[1] - wy,
          ez = eye[2] - wz,
          el = Math.hypot(ex, ey, ez),
          dd = Math.max(0, el - c.r);
        if (dd < dmin) dmin = dd;
        if (c.ax && el > c.r * 2) {
          const [ax, ay, az] = c.ax,
            f =
              ((FR[o] * ax + FR[o + 1] * ay + FR[o + 2] * az) * ex +
                (FR[o + 4] * ax + FR[o + 5] * ay + FR[o + 6] * az) * ey +
                (FR[o + 8] * ax + FR[o + 9] * ay + FR[o + 10] * az) * ez) /
              el;
          if (f < -(c.sin + c.r / el + 0.15)) c.vis = false;
        }
      }
      s.d = dmin;
      if (dmin > 1e8) {
        s.l = 3;
        continue;
      }
      let l = C.pick(errors, dmin, k, sel);
      if (refK !== k && sel.pin < 0) l = C.pick(errors, dmin, refK, sel) >= 3 ? 3 : Math.min(l, 2);
      s.l = l;
      if (l < 3) any = true;
      let morph = 0;
      if (sel.pin < 0 && l < 2) {
        const q = C.px(errors[l + 1], dmin, k) / cur.err,
          m = Math.min(1, Math.max(0, (q - 1) / 0.2));
        morph = 1 - m * m * (3 - 2 * m);
        if (morph < 0.02) morph = 0;
      }
      HF[(ISL + s.id) * 4] = l;
      HF[(ISL + s.id) * 4 + 1] = morph;
      const g = s.g;
      g.level = Math.min(g.level, l);
      g.errPx = Math.max(g.errPx, +C.px(errors[l], dmin, k).toFixed(2));
    }
    if (!any && !flags) {
      drawn = before;
      cnt[3] = before;
      for (const k2 in groups) groups[k2].drawn = groups[k2].base;
      ms = performance.now() - s0;
      return;
    }
    active = true;
    cnt[3] += restT;
    for (const s of M.islands) {
      if (s.d > 1e8) continue;
      const L = M.levels[s.l];
      for (const c of s.clusters)
        if (c.vis) {
          const n = L.start[c.p1] - L.start[c.p0];
          emit(L.off + L.start[c.p0], n);
          drawn += n / 3;
          cnt[s.l] += n / 3;
          s.g.drawn += n / 3;
        }
    }
    const ex = expo && host.look ? expo(host.look, t) * (K.O.exposure ?? 1) : 2;
    HF[0] = gain;
    HF[1] = refK / cur.err;
    HF[2] = sel.pin >= 0 ? 1 : 0;
    HF[3] = flags;
    HF[4] = errors[3];
    HF[5] = (O.clayK || 0.4) / Math.max(ex, 1e-3);
    HF[6] = k;
    HF[7] = 0;
    d.queue.writeBuffer(hb, 0, HF);
    ms = performance.now() - s0;
  }
  const run = (p, a, b) => {
    for (let i = a; i < b; i++) p.drawIndexed(draws[i * 2 + 1], 1, draws[i * 2]);
  };
  const go = (p, pipe, back) => {
    if (!active) {
      p.drawIndexed(ctx.split.split);
      return;
    }
    p.setIndexBuffer(ib, 'uint32');
    if (M.rest.length) p.drawIndexed(M.rest.length, 1, restOff);
    p.setPipeline(pipe);
    p.setBindGroup(2, g2);
    run(p, 0, nd);
    if (back) p.setPipeline(back);
    p.setBindGroup(0, ctx.g0);
    p.setIndexBuffer(ctx.ib, 'uint32');
  };
  return {
    select,
    pre(p) {
      go(p, pPre, ctx.pPre);
    },
    draw(p, g1) {
      const g =
        g1 && typeof g1 === 'object' && (typeof GPUBindGroup === 'undefined' || g1 instanceof GPUBindGroup) ? g1 : null;
      go(p, pSu, ctx.pSu);
      if (active && g) p.setBindGroup(1, g);
    },
    info() {
      const parts = {};
      for (const k in groups) {
        const { level, levels, source, drawn, errPx } = groups[k];
        parts[k] = { level, levels, source, drawn, errPx };
      }
      return {
        before,
        base: before,
        source,
        drawn,
        bytes,
        mb: +(bytes / 1048576).toFixed(1),
        geoMb: +(geoBytes / 1048576).toFixed(1),
        ms: +ms.toFixed(3),
        loadMs: Math.round(loadMs),
        levels: cnt.map((n, level) => ({
          level,
          drawn: n,
          source: M.levels[level].idx.length / 3 + restT,
          errMm: errors[level] * 1000,
        })),
        parts,
      };
    },
    set(c) {
      cur = controls(c, S);
    },
    dispose() {
      setTimeout(() => owned.forEach((r) => r.destroy()), 1000);
    },
    dev: {
      T1,
      T2,
      M,
      Lo,
      HF,
      look: (l) => {
        Object.assign(look, l);
        tables(Lo, look, HF);
      },
    },
  };
}
function L2empty(d) {
  return d.createBindGroupLayout({ entries: [] });
}
