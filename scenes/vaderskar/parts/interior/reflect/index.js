import { toRoom, dirToRoom } from '../room.js';
import { upload } from './proxy.js';
import { kernel, sheen, tops, blur, GRID, ROWS, WGRID, TGRID, CH } from './kernel.js';
import { shade, BIND } from './shade.js';
import { NVEC, FIXED, TUNE } from './trace.js';
import { hook } from './hook.js';
import { land, gather, SPILL, POINTS } from './spill.js';

export const PLAN = { interior: 1, free: 1 };

const COST = [
  [0, 0],
  [0.5, 0.1],
  [1, 0.6],
];

const LEVELS = [
  [0, 4, 2, 10, 0.6, 0.5, 0, 6],
  [1, 6, 3, 12, 0.8, 0.75, 0, 8],
  [3, 8, 4, 16, 1, 1, 1, 12],
];
const BAKED = [0.629, 0.2756, 0.7269];
const LOBE = [0.115, 1.7, 0.05, 1.6];
const NAMES = Object.keys(TUNE),
  KEY = NAMES.indexOf('key');

const compile = (ctx, label, code) => ctx.compute({ label, code, shared: false });

export function begin(ctx, code) {
  if (ctx.options?.interior?.reflect === false) return null;
  let hooked;
  try {
    hooked = hook(code, shade());
  } catch (e) {
    ctx.warn(e.message);
    return null;
  }
  const data = Promise.resolve().then(() => ctx.load('reflect/proxy.bin'));
  const pipes = Promise.all(
    [
      ['', kernel()],
      ['-sheen', sheen()],
      ['-tops', tops()],
      ['-spread-x', blur(false)],
      ['-spread-y', blur(true)],
      ['-land', land()],
      ['-gather', gather()],
    ].map(([n, c]) => compile(ctx, 'reflect' + n, c)),
  );
  const ready = Promise.all([data, pipes]);
  ready.catch(() => {});
  return { ready, code: hooked };
}
export const layout = () => {
  const visibility = GPUShaderStage.FRAGMENT;
  return [
    { buffer: { type: 'uniform' } },
    { texture: { viewDimension: '2d-array' } },
    { texture: {} },
    { texture: { viewDimension: '3d' } },
  ].map((e, i) => ({ binding: BIND + i, visibility, ...e }));
};

const arr = (t) => t.createView({ dimension: '2d-array' });

export async function create(ctx, B, visTex, fresh = true, host = null) {
  if (!B) return null;
  const r = await make(ctx, B, visTex, fresh);
  r.entries = r.resources.map((resource, i) => ({ binding: BIND + i, resource }));
  if (host) {
    const { stats, dispose } = host;
    host.stats = () => ({ ...stats(), reflect: r.stats() });
    host.dispose = () => {
      r.dispose();
      dispose();
    };
  }
  return r;
}

async function make(ctx, B, visTex, fresh) {
  const own = [];
  try {
    if (!fresh) throw new Error('needs the baked light');
    return await build(ctx, B, visTex, own);
  } catch (e) {
    ctx.warn('reflections: ' + (e.message || e));
    for (const t of own) t.destroy();
    const ubo = ctx.buffer(new Float32Array(NVEC * 4), 'uniform');
    const t = ctx.device.createTexture({
      size: [1, 1, 2],
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    const t3 = ctx.device.createTexture({
      size: [1, 1, 1],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    return {
      sheen: arr(visTex),
      resources: [{ buffer: ubo }, arr(t), t.createView({ dimension: '2d' }), t3.createView()],
      update() {},
      off() {},
      stats: () => null,
      dispose() {
        ubo.destroy();
        t.destroy();
        t3.destroy();
      },
    };
  }
}

async function build(ctx, B, visTex, own) {
  const dev = ctx.device,
    t0 = performance.now();
  const [buf, [pipe, spipe, tpipe, bx, by, lpipe, gpipe]] = await B.ready;
  const t1 = performance.now();
  const P = upload(dev, buf);
  own.push(...P.all);
  const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const tex = (label, size) => {
    const t = dev.createTexture({ label, size, format: 'rgba16float', usage });
    own.push(t);
    return t;
  };
  const cache = tex('interior.rfSheen', [WGRID[0], WGRID[1], 3]);
  const room = [0, 1].map(() => tex('interior.rfRoom', [GRID[0], ROWS, CH]));
  const top = tex('interior.rfTop', TGRID);
  const view = arr(cache),
    rv = room.map(arr),
    tv = top.createView();
  const U = new Float32Array(NVEC * 4),
    ubo = ctx.buffer(U.byteLength, 'uniform');
  own.push(ubo);
  U[44] = 1;
  const group = (p, list) =>
    dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: list.map((resource, binding) => resource && { binding, resource }).filter(Boolean),
    });
  const prox = [{ buffer: ubo }, P.col.createView(), P.dep.createView(), arr(P.card), smp],
    tab = { buffer: P.tab };
  const bg = group(pipe, [...prox, rv[0], null, tab]);
  const sbg = group(spipe, [...prox, view, arr(visTex), tab]);
  const tbg = group(tpipe, [...prox, tv, P.top.createView(), tab]);
  const gxb = group(bx, [{ buffer: ubo }, rv[0], rv[1], smp]),
    gyb = group(by, [{ buffer: ubo }, rv[1], rv[0], smp]);
  let q = 1,
    driven = false,
    fixed = null;
  const clampQ = (v) => Math.min(1, Math.max(0, +v || 0));
  try {
    const s = new URLSearchParams(globalThis.location?.search || '').get('giq');
    if (s !== null && s !== '' && Number.isFinite(+s)) fixed = clampQ(s);
  } catch {}
  const consumer = {
    name: 'gi',
    kind: 'gi',
    cost: COST,
    weight: 1,
    min: 0,
    max: 1,
    shots: ['interior'],
    apply(v) {
      if (fixed !== null) return;
      driven = true;
      q = clampQ(v);
    },
  };
  if (fixed !== null) q = fixed;
  globalThis.__vkGI = consumer;
  const reg = (globalThis.__vkQuality ||= { list: [] });
  if (!Array.isArray(reg.list)) reg.list = [];
  reg.list.push(consumer);
  const K = { ...TUNE };
  const run = (c, p, g, x, y) => {
    c.setPipeline(p);
    c.setBindGroup(0, g);
    c.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8));
  };
  const vol = dev.createTexture({
    label: 'interior.rfSpill',
    size: SPILL,
    dimension: '3d',
    format: 'rgba16float',
    usage,
  });
  own.push(vol);
  const pts = dev.createBuffer({ size: POINTS * 16, usage: GPUBufferUsage.STORAGE });
  own.push(pts);
  const vv = vol.createView(),
    lbg = group(lpipe, [...prox, { buffer: pts }, null, tab]),
    gbg = group(gpipe, [...prox, vv, { buffer: pts }, tab]);
  let sunKey = '',
    sunMatches = true,
    frames = 0;
  let next = null;
  const pass = ctx.addPass({
    stage: 'pre',
    label: 'reflect',
    enabled: false,
    run(enc) {
      let again = false;
      if (next) {
        again = fill(...next);
        next = null;
      }
      frames++;
      const c = enc.beginComputePass({ label: 'interior/reflect' });
      if (again) {
        c.setPipeline(lpipe);
        c.setBindGroup(0, lbg);
        c.dispatchWorkgroups(1);
        c.setPipeline(gpipe);
        c.setBindGroup(0, gbg);
        c.dispatchWorkgroups(Math.ceil(SPILL[0] / 4), Math.ceil(SPILL[1] / 2), Math.ceil(SPILL[2] / 4));
      }
      run(c, tpipe, tbg, U[24], U[25]);
      const rows = U[17] - U[19];
      if (rows > 0) {
        run(c, spipe, sbg, U[20], U[21] - U[23]);
        run(c, pipe, bg, U[16], rows);
        run(c, bx, gxb, U[16], rows);
        run(c, by, gyb, U[16], rows);
      }
      c.end();
    },
  });
  const bytes =
    P.bytes +
    U.byteLength +
    (WGRID[0] * WGRID[1] * 3 + GRID[0] * ROWS * CH * 2 + TGRID[0] * TGRID[1] + SPILL[0] * SPILL[1] * SPILL[2]) * 8;
  const loadMs = Math.round(performance.now() - t1),
    waitMs = Math.round(t1 - t0);
  return {
    K,
    consumer,
    U,
    ubo,
    sheen: view,
    resources: [{ buffer: ubo }, rv[0], tv, vv],
    update(F, S, core) {
      next = [F, S, core];
      pass.enabled = true;
    },
    off() {
      pass.enabled = false;
      next = null;
    },
    stats: () => ({ q, frames, sunMatches, mb: +(bytes / 1048576).toFixed(2), loadMs, waitMs }),
    dispose() {
      pass.enabled = false;
      next = null;
      for (const t of own) t.destroy();
      if (globalThis.__vkGI === consumer) delete globalThis.__vkGI;
      const i = reg.list.indexOf(consumer);
      if (i >= 0) reg.list.splice(i, 1);
    },
  };
  function fill(F, S, core) {
    if (!driven) q = fixed ?? (F.shot ? (PLAN[F.shot.name] ?? 0) : PLAN.free);
    const cam = F.cam,
      eye = toRoom(cam.position),
      fw = dirToRoom(cam.fwd),
      rt = dirToRoom(cam.right),
      up = dirToRoom(cam.up);
    const L = LEVELS[q < 0.25 ? 0 : q < 0.75 ? 1 : 2];
    let hz = 1;
    for (let sx = -1; sx <= 1; sx++) {
      const a = fw[1] + rt[1] * sx * cam.tanX + 0.03,
        b = up[1] * cam.tanY;
      const y = Math.abs(b) < 1e-4 ? (a < 0 ? 1 : -1) : -a / b;
      hz = Math.min(hz, b > 0 || Math.abs(b) < 1e-4 ? Math.max(0, 0.5 - 0.5 * y) : 0);
    }
    let sc = 0.45 + 0.55 * q;
    if ((1 - hz) * GRID[1] * sc > ROWS - 4) sc = (ROWS - 4) / ((1 - hz) * GRID[1]);
    const gx = Math.round(GRID[0] * sc),
      gy = Math.round(GRID[1] * sc);
    const wx = Math.round(WGRID[0] * L[4]),
      wy = Math.round(WGRID[1] * L[4]);
    U.set(eye, 0);
    U[3] = q;
    U.set(fw, 4);
    U[7] = cam.tanX;
    U.set(rt, 8);
    U[11] = cam.tanY;
    U.set(up, 12);
    U.set([gx, gy, 0, hz >= 1 ? gy : Math.max(0, Math.floor(hz * gy) - 3, gy - ROWS)], 16);
    U.set([wx, wy, 0, hz >= 1 ? wy : Math.max(0, Math.floor(hz * wy) - 2)], 20);
    U.set([Math.round(TGRID[0] * L[5]), Math.round(TGRID[1] * L[5]), L[6], 0], 24);
    U.set([L[0], L[1], L[2], L[3]], 28);
    U.set(core.subarray(152, 156), 32);
    U.set(LOBE, 36);
    U.set([...P.mean, L[7]], 40);
    U.set(core.subarray(32, 80), 48);
    for (let i = 0; i < NAMES.length; i++) U[FIXED * 4 + i] = S['rf_' + NAMES[i]] ?? K[NAMES[i]];
    for (let k = 0; k < 4; k++)
      for (let c = 0; c < 3; c++)
        U[96 + k * 4 + c] = core[96 + k * 4 + c] * core[80 + k * 4 + 3] * U[FIXED * 4 + KEY + k];
    let kw = 2,
      best = 0;
    for (let k = 0; k < 3; k++) {
      const o = 40 + k * 12,
        d = core[o] * core[16] + core[o + 1] * core[17] + core[o + 2] * core[18];
      if (-d > best) {
        best = -d;
        kw = k;
      }
    }
    U.set([core[16], core[17], core[18], kw], 112);
    sunMatches = core[16] * BAKED[0] + core[17] * BAKED[1] + core[18] * BAKED[2] >= 0.999;
    dev.queue.writeBuffer(ubo, 0, U);
    const key = U.subarray(112, 116).join();
    if (key === sunKey || core[19] < 0.5) return false;
    sunKey = key;
    return true;
  }
}
